'use strict';
// Closed-loop economy, phase 1: the state's budget and debt.
//
// The state pays from cash. A deficit is funded by someone: domestic savers
// (the owners' investment pool, so borrowing crowds out private investment
// when it would have been used), banks (which create deposits, so it is
// partly inflationary), foreign lenders (other nations' investment pools),
// or the printing press (money.js). Interest goes to whoever holds the debt.
// If lenders won't lend enough, the bills go unpaid: arrears to state
// workers and suppliers, and next month the state can only spend what it
// can fund. That is a sovereign debt crisis: forced austerity, printing,
// or default, which hits the holders: savers' wealth, bank capital (which
// can start a banking crisis), and foreign lenders (who resent it).
//
// c.debt { savers, banks, arrears, foreign: { id: $B }, yield, trust, payFrac,
//          crisis (months), defaulted (months since), last: { savers, banks, foreign, printed, shortfall, repaid } }
// All holdings are in the national currency, $B. Their sum is the state's debt, -treasury.

const FISCAL = {
  SAVERS_TAKE: 0.25, // share of the idle investment pool savers will put into bonds each month
  BANK_LIMIT: 0.35, // banks hold bonds up to this share of the money stock (deposits)
  BANK_STATE_LIMIT: 0.7, // state banks lend to the state more freely
  FOREIGN_TAKE: 0.03, // share of a foreign nation's investment pool on offer each month
  BANK_MONEY: 1, // bank-bought debt becomes new deposits one for one (money)
  HAIRCUT: 0.5,
  WAR_BONDS: 0.03, // share of the people's savings a war-bond drive raises each month, at full patriotism
};

function debtTotal(D) {
  let s = D.savers + D.banks + D.arrears + (D.people || 0);
  for (const k in D.foreign) s += D.foreign[k];
  return s;
}

function ensureDebt(c) {
  if (c.debt && c.debt.foreign) return c.debt;
  const owed = Math.max(0, -c.treasury);
  const own = typeof ownersAllowed === 'function' && c.econ ? ownersAllowed(c) : true;
  c.debt = { savers: own ? owed * 0.65 : 0, banks: own ? owed * 0.35 : owed, arrears: 0, foreign: {}, yield: 0.045, trust: 1, payFrac: 1, crisis: 0, defaulted: 0, last: {} };
  return c.debt;
}

// How far lenders trust the state: debt, a record of default, war and inflation.
function debtTrust(game, c) {
  const D = ensureDebt(c);
  const debtR = Math.max(0, -c.treasury) / Math.max(1e-6, c.gdpNom || c.gdp);
  const infl = typeof inflationYoY === 'function' && c.econ && c.econ.pl != null ? Math.max(0, inflationYoY(c)) : 0;
  const parts = [
    ['Base', 1.2],
    ['Debt', -debtR * 0.55],
    ['A recent default', D.defaulted > 0 ? -0.5 * Math.min(1, D.defaulted / 60) : 0],
    ['At war', isAtWar(game, c.id) ? -0.2 : 0],
    ['Inflation', -Math.min(0.5, infl * 1.5)],
    ['Unpaid bills', D.arrears > 0 ? -0.08 : 0],
  ];
  return { value: clamp(parts.reduce((s, p) => s + p[1], 0), 0.05, 1.2), parts };
}

// The yield the state pays: the policy rate plus a premium that rises as trust falls.
function debtYield(c, trust) {
  const base = c.econ && c.econ.rate != null ? c.econ.rate : 0.045;
  return clamp(base + 0.005 + 0.03 * (1.2 / Math.max(0.05, trust) - 1), 0.005, 0.3);
}

// Monthly interest, paid to the holders (arrears earn nothing).
function debtInterest(c) {
  const D = ensureDebt(c);
  return perYear((debtTotal(D) - D.arrears) * D.yield);
}

function econOf(c) { return c.econ || {}; }
const toEcon = (c, x) => x * 1e6 / ((c.econ && c.econ.pl) || 1); // $B → output units
const toMoney = (c, x) => x * ((c.econ && c.econ.pl) || 1) / 1e6;

// Who is willing to lend this month, in $B.
function lendingOffers(game, c) {
  const D = ensureDebt(c), E = econOf(c), T = D.trust;
  // On the day of a default no lender buys fresh bonds; immediate emergency costs (e.g. bank recapitalization) go to arrears.
  if (D.defaulted > 0 && D.defaulted <= 1) return { savers: 0, banks: 0, foreign: [], total: 0 };
  const own = ownersAllowed(c);
  const law = c.laws && c.laws.banking;
  // Savers: in a slump the idle pool flees to safe bonds; in a boom firms bid for it.
  const safety = clamp(1.6 - (E.conf == null ? 1 : E.conf), 0.4, 1.4);
  const yieldF = clamp(0.7 + (D.yield - (E.rate || 0.04)) * 15, 0.5, 1.6);
  const savers = own ? toMoney(c, Math.max(0, E.investPool || 0)) * smooth(FISCAL.SAVERS_TAKE) * Math.min(1, T) * safety * yieldF : 0;
  // Banks: up to a share of their deposits (the money stock), less in a banking crisis.
  const lim = law === 'state' ? FISCAL.BANK_STATE_LIMIT : FISCAL.BANK_LIMIT;
  const deposits = E.money != null ? E.money / 1e6 : toMoney(c, (E.gdpRealM || E.gdpM || 0) * 8);
  const banks = Math.max(0, deposits * lim - D.banks) * smooth(0.2) * (law === 'state' ? 1 : Math.min(1, T)) * (E.bankCrisis > 0 ? 0.3 : 1);
  // Foreign lenders: other nations at peace with us, by how they regard us.
  const foreign = [];
  if (T > 0.3) for (const l of game.countries) {
    if (!l.alive || l.id === c.id || !l.econ || atWarWith(game, c.id, l.id)) continue;
    const rel = relation(game, c.id, l.id);
    if (rel < -20) continue;
    const pool = ownersAllowed(l) ? l.econ.investPool : l.econ.statePool;
    // Real value moves across the border: the lender's output units, in our currency.
    // Lent out of the lenders' savings, in their own currency: what they lend beyond the foreign currency their
    // nation holds is new money of theirs, which we hold as foreign currency (how a reserve currency is born:
    // bondReserves). It is real credit, granted by real savers; nothing is paid in currency that does not exist.
    const offer = Math.max(0, pool || 0) * smooth(FISCAL.FOREIGN_TAKE) * (T - 0.3) * clamp(0.6 + rel / 100, 0.2, 1.3) * ((c.econ && c.econ.pl) || 1) / 1e6;
    if (offer > 1e-7) foreign.push([l.id, offer]);
  }
  // War bonds: at war, the state appeals to every class to lend it their savings, and they answer
  // as far as they trust the government and the cause (its legitimacy; more in a world war).
  const people = warBondOffer(game, c, T);
  return { savers, banks, foreign, people, total: savers + banks + people + foreign.reduce((s, f) => s + f[1], 0) };
}

// The people's savings (every class's, per head in each province: economy.js), in output units.
function peopleSavings(c) {
  let w = 0;
  for (const p of c._provs || []) if (p.wealth) for (const t of POP_KEYS) w += Math.max(0, p.wealth[t] || 0) * (p.pops[t] || 0);
  return w;
}
function warBondOffer(game, c, trust) {
  if (!isAtWar(game, c.id)) return 0;
  const patriotism = clamp((c.legitimacy == null ? 50 : c.legitimacy) / 60, 0.3, 1.3) * (typeof worldWarOf === 'function' && worldWarOf(game, c.id) ? 1.5 : 1);
  return toMoney(c, peopleSavings(c)) * smooth(FISCAL.WAR_BONDS) * patriotism * Math.min(1, trust);
}

// State debt held abroad is paid for in foreign currency: $B of the borrower's money moves world money between
// the lenders (their nation's reserves) and the state's own foreign-currency account (E.stateFx, payments.js), as
// reparations do. The state pays its foreign holders out of its own account, topped up with foreign currency the
// treasury buys at home (the owner's decision: the state answers for its own obligations, and private importers
// are not made to pay them); what it cannot pay is its own arrears (D.fxArrears), and a year of them is a
// sovereign default (tickFxArrears). Returns the share paid.
function bondReserves(game, c, payerId, receiverId, amt) {
  const P = game.countries[payerId], R = game.countries[receiverId];
  if (!P || !R || !P.econ || !R.econ || P.econ.reserves == null || R.econ.reserves == null) return 1;
  const b = amt / ((c.econ && c.econ.pl) || 1);
  // The state pays: a coupon (it is the payer) or a repayment (it receives a negative amount).
  const pays = payerId === c.id && b > 0 ? b : receiverId === c.id && b < 0 ? -b : 0;
  if (pays > 0) {
    const O = payerId === c.id ? R : P;
    const paid = statePaysFx(c, pays);
    O.econ.reserves += paid;
    if (pays - paid > 0) {
      // What the state cannot find in foreign currency, holders who still trust it lend it (it is added to what the
      // state owes them: a real credit, granted by them); only once trust is gone is it arrears, and a year of
      // them a default. The treasury gets nothing: a coupon rolled over was charged in the budget like any other
      // (the claim grows instead of being paid), and a repayment not paid simply did not happen.
      const D = ensureDebt(c), short = (pays - paid) * ((c.econ && c.econ.pl) || 1);
      if (D.trust >= FX_ROLL_TRUST && D.foreign[O.id] != null) { D.foreign[O.id] += short; D.fxRolled = (D.fxRolled || 0) + short; }
      else D.fxArrears = (D.fxArrears || 0) + short;
    }
    return paid / pays;
  }
  // The state borrows: the lender's foreign currency goes into the state's own account.
  // Beyond the foreign currency the lender's nation holds, the lenders pay in their own new money (fiscal.js,
  // lendingOffers): it adds to the world's foreign currency (addWorldMoney counts it, and adds less while it lasts).
  if (receiverId === c.id) {
    const fromRes = Math.min(b, Math.max(0, P.econ.reserves));
    P.econ.reserves -= fromRes;
    if (b > fromRes) game.worldMoneyAdded = (game.worldMoneyAdded || 0) + (b - fromRes);
    c.econ.stateFx = (c.econ.stateFx || 0) + b; return 1;
  }
  P.econ.reserves -= b; R.econ.reserves += b;
  return 1;
}

// The state's unpaid payments to its foreign bondholders: once they have gone unpaid for FX_ARREARS months, the
// state defaults (defaultOnDebt: every holder takes the haircut, foreign lenders turn hostile). For the AI and
// the player alike; the Economy tab counts the months.
const FX_ARREARS = 12, FX_ARREARS_MIN = 0.005, FX_ROLL_TRUST = 0.5;
function tickFxArrears(game, c) {
  const D = c.debt;
  if (!D) return;
  if (!(D.fxArrears > 1e-6)) { D.fxArrears = 0; D.fxArrearsSince = null; return; }
  // Small arrears (under FX_ARREARS_MIN of output) are a late payment, not a default in the making.
  if (D.fxArrears < FX_ARREARS_MIN * (c.gdpNom || c.gdp)) D.fxArrearsSince = null;
  else if (D.fxArrearsSince == null) D.fxArrearsSince = game.month;
  // Paid off once the state can find foreign currency again (its own account, then what the treasury can buy).
  const E = c.econ, pl = (E && E.pl) || 1;
  // Arrears owed to no living holder (all repaid or gone) are owed to no one: nothing is paid, nothing vanishes.
  if (!foreignHoldersOf(game, c)) { D.fxArrears = 0; D.fxArrearsSince = null; return; }
  if (E) { const pay = statePaysFx(c, D.fxArrears / pl); D.fxArrears -= pay * pl; spreadToForeign(game, c, pay); }
  if (D.fxArrears <= 1e-6) { D.fxArrears = 0; D.fxArrearsSince = null; return; }
  // One default at a time: within five years of the last, lenders are already counting their losses.
  const recent = D.fxDefaulted != null && game.month - D.fxDefaulted < 60;
  if (D.fxArrearsSince != null && !recent && game.month - D.fxArrearsSince >= FX_ARREARS) {
    D.fxDefaulted = game.month;
    const owed = D.fxArrears;
    D.fxArrears = 0; D.fxArrearsSince = null;
    logNews(game, `${c.name} cannot pay its foreign bondholders after a year in arrears ($${owed.toFixed(1)}B), and defaults on its debts.`, 'econ', [c.id]);
    if (isPlayer(game, c)) notify(game, 'The State Defaults', `For a year we could not find the foreign currency to pay our bondholders abroad ($${owed.toFixed(1)}B unpaid). The state defaults on its debts: every holder takes a loss, and foreign lenders will not forget.`);
    defaultOnDebt(game, c);
  }
}
// Arrears paid late go to the foreign holders in proportion to what they hold.
function foreignHoldersOf(game, c) {
  const D = c.debt; let tot = 0;
  for (const id in D.foreign) { const L = game.countries[id]; if (L && L.alive && L.econ) tot += D.foreign[id]; }
  return tot;
}
function spreadToForeign(game, c, amt) {
  const D = c.debt, tot = foreignHoldersOf(game, c);
  if (!(tot > 0)) return;
  for (const id in D.foreign) { const L = game.countries[id]; if (L && L.alive && L.econ) L.econ.reserves += amt * D.foreign[id] / tot; }
}

// Move $B of claims; positive = new lending to the state, negative = repayment.
function borrowFrom(game, c, kind, amt, lenderId) {
  const D = c.debt, E = econOf(c);
  if (kind === 'savers') { D.savers += amt; E.investPool = Math.max(0, (E.investPool || 0) - toEcon(c, amt)); }
  else if (kind === 'banks') { D.banks += amt; if (amt > 0 && E.money != null) E.money += amt * 1e6 * FISCAL.BANK_MONEY; }
  else if (kind === 'people') peopleLend(c, amt);
  else if (kind === 'foreign') {
    const l = game.countries[lenderId];
    D.foreign[lenderId] = (D.foreign[lenderId] || 0) + amt;
    if (l && l.econ) {
      // The lender pays in reserves when it lends; we pay back in reserves. A repayment the state cannot find the
      // foreign currency for is rolled over or left in arrears: the lender's savings get back only what was paid.
      const units = amt * 1e6 / ((c.econ && c.econ.pl) || 1) * bondReserves(game, c, l.id, c.id, amt);
      if (ownersAllowed(l)) l.econ.investPool = Math.max(0, (l.econ.investPool || 0) - units);
      else l.econ.statePool = Math.max(0, (l.econ.statePool || 0) - units);
    }
    if (D.foreign[lenderId] < 1e-9) delete D.foreign[lenderId];
  } else if (kind === 'arrears') D.arrears += amt;
}

// War bonds bought (amt > 0, $B) come out of each class's savings in proportion to what it holds,
// and are recorded by class (D.peopleBy); repaid (amt < 0) or paid interest on, they go back to the
// classes that hold them, shared per head across the provinces.
function peopleLend(c, amt) {
  const D = c.debt;
  D.people = D.people || 0; D.peopleBy = D.peopleBy || {};
  if (amt > 0) {
    const total = peopleSavings(c), units = Math.min(total, toEcon(c, amt));
    if (!(total > 0) || !(units > 0)) return;
    const f = units / total, by = {};
    for (const p of c._provs || []) if (p.wealth) for (const t of POP_KEYS) {
      const w = Math.max(0, p.wealth[t] || 0), n = p.pops[t] || 0;
      if (!(w > 0) || !(n > 0)) continue;
      by[t] = (by[t] || 0) + w * n * f;
      p.wealth[t] = w * (1 - f);
    }
    for (const t in by) D.peopleBy[t] = (D.peopleBy[t] || 0) + toMoney(c, by[t]);
    D.people += toMoney(c, units);
  } else if (amt < 0 && D.people > 0) {
    const f = Math.min(1, -amt / D.people);
    for (const t in D.peopleBy) { const back = D.peopleBy[t] * f; D.peopleBy[t] -= back; toPeople(c, t, back); }
    D.people *= 1 - f;
  }
}
// $B paid to a class's bondholders: shared per head across the nation's provinces.
function toPeople(c, t, amt) {
  if (!(amt > 0)) return;
  let n = 0;
  for (const p of c._provs || []) n += p.pops[t] || 0;
  if (!(n > 0)) return;
  const per = toEcon(c, amt) / n;
  for (const p of c._provs) if (p.wealth && (p.pops[t] || 0) > 0) p.wealth[t] = (p.wealth[t] || 0) + per;
}

// Pay interest to whoever holds the debt. Called before the treasury moves.
function payInterest(game, c, interest) {
  const D = c.debt, E = econOf(c);
  const held = debtTotal(D) - D.arrears;
  if (!(held > 0) || !(interest > 0)) { E.bondIncome = 0; return; }
  const f = interest / held;
  // Savers' interest is income for the owning classes, paid next month (economy.js): a monthly rate.
  E.bondIncome = rateOf(toEcon(c, D.savers * f));
  // War bonds pay their coupons into the savings of the classes that bought them.
  if (D.people > 0 && D.peopleBy) for (const t in D.peopleBy) toPeople(c, t, D.peopleBy[t] * f);
  if (E.bankCap != null) E.bankCap += toEcon(c, D.banks * f);
  for (const id in D.foreign) {
    const l = game.countries[id];
    if (!l || !l.econ) continue;
    const units = D.foreign[id] * f * 1e6 / ((c.econ && c.econ.pl) || 1);
    // Coupons to foreign holders are paid in reserves.
    const paidShare = bondReserves(game, c, c.id, +id, D.foreign[id] * f);
    if (ownersAllowed(l)) l.econ.investPool = (l.econ.investPool || 0) + units * paidShare;
    else l.econ.statePool = (l.econ.statePool || 0) + units * paidShare;
  }
}

// Each month, after the budget: fund the change in debt from real lenders.
function reconcileDebtHolders(game, c) {
  if (!c || !c.alive) return { kind: 'unchanged', short: 0 };
  const D = ensureDebt(c);
  if (!D.last) D.last = { savers: 0, banks: 0, foreign: 0, printed: 0, shortfall: 0, repaid: 0 };
  const owed = Math.max(0, -c.treasury), held = debtTotal(D);
  const change = owed - held;
  if (change < -1e-9) {
    // A surplus repays lenders: unpaid bills first, then everyone pro rata.
    let rep = -change;
    D.last.repaid = (D.last.repaid || 0) + rep;
    const a = Math.min(D.arrears, rep); D.arrears -= a; rep -= a;
    const tot = debtTotal(D);
    if (tot > 0 && rep > 0) {
      const f = Math.min(1, rep / tot);
      borrowFrom(game, c, 'savers', -D.savers * f);
      if (D.people > 0) borrowFrom(game, c, 'people', -D.people * f);
      D.banks -= D.banks * f;
      for (const id of Object.keys(D.foreign)) borrowFrom(game, c, 'foreign', -D.foreign[id] * f, +id);
    }
    return { kind: 'repaid', short: 0 };
  }
  if (change <= 1e-9) return { kind: 'unchanged', short: 0 };
  // New borrowing.
  const off = lendingOffers(game, c);
  const take = Math.min(1, change / Math.max(1e-12, off.total));
  if (off.savers > 0) { borrowFrom(game, c, 'savers', off.savers * take); D.last.savers = (D.last.savers || 0) + off.savers * take; }
  if (off.banks > 0) { borrowFrom(game, c, 'banks', off.banks * take); D.last.banks = (D.last.banks || 0) + off.banks * take; }
  if (off.people > 0) { borrowFrom(game, c, 'people', off.people * take); D.last.people = (D.last.people || 0) + off.people * take; warBondNews(game, c); }
  for (const [id, amt] of off.foreign) { borrowFrom(game, c, 'foreign', amt * take, id); D.last.foreign = (D.last.foreign || 0) + amt * take; }
  const short = change - off.total * take;
  if (short > 1e-9) {
    // Nobody will lend the rest: the state owes its workers and suppliers.
    borrowFrom(game, c, 'arrears', short);
    D.last.shortfall = (D.last.shortfall || 0) + short;
    return { kind: 'short', short };
  }
  return { kind: 'borrowed', short: 0 };
}

// Mutate a nation's treasury outside the budget step and sync debt holders immediately
// so debtTotal(c.debt) stays equal to Math.max(0, -c.treasury).
function adjustTreasury(game, c, delta, opts) {
  if (!c || !Number.isFinite(delta) || !delta) return 0;
  c.treasury = (c.treasury || 0) + delta;
  if (game && c.alive && !(opts && opts.skipDebtSync)) reconcileDebtHolders(game, c);
  return delta;
}

function financeBudget(game, c) {
  const D = ensureDebt(c);
  const E = econOf(c);
  D.last = { savers: 0, banks: 0, foreign: 0, printed: E.printed || 0, shortfall: 0, repaid: 0 };
  // Claims of nations that no longer exist are gone.
  for (const id in D.foreign) if (!game.countries[id] || !game.countries[id].alive) { c.treasury += D.foreign[id]; delete D.foreign[id]; }
  // No private owners left: their bonds were nationalized with the banks.
  if (!ownersAllowed(c) && D.savers > 0) { D.banks += D.savers; D.savers = 0; }
  if (D.defaulted > 0) D.defaulted += TIME.STEP_MONTHS;
  if (D.bondLoss) { D.bondLoss.share *= decay(BOND_LOSS_FADE); if (D.bondLoss.share < 1e-4) D.bondLoss = null; }
  if (D.defaulted > 240) D.defaulted = 0;
  const tr = debtTrust(game, c);
  D.trust = tr.value;
  D.yield = debtYield(c, D.trust);

  const res = reconcileDebtHolders(game, c);
  if (res.kind === 'repaid' || res.kind === 'unchanged') {
    D.payFrac += (1 - D.payFrac) * smooth(0.3);
    calmMonth(D);
    return;
  }
  if (res.kind === 'short') {
    const spendM = c.budget ? c.budget.spend : 0;
    const minPay = D.arrears > (c.gdpNom || c.gdp) ? 0.25 : 0.55;
    D.payFrac = clamp(D.payFrac - (spendM > 0 ? res.short / spendM : 0.1), minPay, 1);
    D.calm = 0;
    if (!D.crisis) {
      D.began = game.month;
      logNews(game, `Lenders refuse ${c.name} credit: the state cannot pay its bills.`, 'econ', [c.id]);
      // The player chooses (dilemmas.js): cut, print or default.
      if (isPlayer(game, c) && !game.pending.some(p => p.type === 'debtCrisis')) game.pending.push({ type: 'debtCrisis' });
    }
    D.crisis = (D.crisis || 0) + TIME.STEP_MONTHS;
  } else {
    D.payFrac += (1 - D.payFrac) * smooth(0.15);
    calmMonth(D);
  }
}

// A debt crisis ends after six months in which lenders covered every bill.
function calmMonth(D) {
  if (!(D.crisis > 0)) return;
  D.calm = (D.calm || 0) + TIME.STEP_MONTHS;
  if (D.calm >= 6) { D.crisis = 0; D.calm = 0; }
  else D.crisis += TIME.STEP_MONTHS;
}

// The deficit lenders will tolerate, as a share of GDP: more in a slump stimulus, less as trust fades.
function deficitRoom(c, stance) {
  const T = c.debt ? c.debt.trust : 1;
  const room = (stance === 'stimulus' ? 0.06 : 0.04) * clamp(T - 0.1, 0, 1);
  // A loan's budget condition (loanterms.js) is a ceiling of its own.
  return c.loanCap != null ? Math.min(room, c.loanCap) : room;
}

// Default: holders take a haircut. Savers lose wealth, banks lose capital
// (perhaps starting a banking crisis), foreign lenders turn hostile.
function defaultOnDebt(game, c, haircut) {
  const D = ensureDebt(c), E = econOf(c);
  const h = haircut == null ? FISCAL.HAIRCUT : haircut;
  const before = debtTotal(D) - D.arrears;
  if (!(before > 0)) return 0;
  const lossSavers = D.savers * h, lossBanks = D.banks * h, lossPeople = (D.people || 0) * h;
  D.savers -= lossSavers; D.banks -= lossBanks;
  // War bonds are written down with the rest: the classes that bought them lose that share of their claim.
  if (lossPeople > 0) {
    // Who lost it, as shares of the loss by interest group (BOND_LOSS_IG); the grievance (pain.js) fades over the years.
    const by = {}, tot = Object.values(D.peopleBy || {}).reduce((s, v) => s + v, 0) || 1;
    for (const t in D.peopleBy || {}) { const f = BOND_LOSS_IG[t]; if (f) by[f] = (by[f] || 0) + D.peopleBy[t] / tot; }
    const prev = D.bondLoss && D.bondLoss.share > 0 ? D.bondLoss.share : 0;
    D.bondLoss = { share: prev + lossPeople / Math.max(1e-6, c.gdpNom || c.gdp), by };
    D.people -= lossPeople; for (const t in D.peopleBy || {}) D.peopleBy[t] *= 1 - h;
  }
  // Bondholders are the owning classes: their wealth falls with the write-down.
  let left = toEcon(c, lossSavers), ownersN = 0;
  for (const p of c._provs || []) ownersN += (p.pops.capitalists || 0) + (p.pops.landowners || 0);
  if (ownersN > 0) for (const p of c._provs) for (const t of ['capitalists', 'landowners']) {
    const n = p.pops[t] || 0; if (n < 1) continue;
    const cut = Math.min(p.wealth[t], left / ownersN * 0.5);
    p.wealth[t] -= cut;
  }
  let lossF = 0;
  for (const id of Object.keys(D.foreign)) {
    const l = D.foreign[id] * h; lossF += l; D.foreign[id] -= l;
    addRel(game, c.id, +id, -25);
  }
  const lossArr = (D.arrears || 0) * h;
  D.arrears = Math.max(0, (D.arrears || 0) - lossArr);
  const written = lossSavers + lossBanks + lossPeople + lossF + lossArr;
  c.treasury += written;
  D.defaulted = 1; D.crisis = 0; D.payFrac = Math.max(D.payFrac, 0.85);
  if (E.bankCap != null) {
    E.bankCap = Math.max(0, E.bankCap - toEcon(c, lossBanks));
    const ready = !(E.bankCrisis > 0) && (E.lastCrisis == null || game.month - E.lastCrisis >= CREDIT.CRISIS_MONTHS + 12);
    if (E.credit > 0 && E.bankCap < E.credit * CREDIT.CAP_MIN && ready) bankingCrisis(game, c, c.laws.banking || 'regulated');
  }
  adjust(c, { stability: -12, approval: -6, business: -10 - 30 * (lossSavers / before) });
  addMod(c, 'growth', -0.0015, 12, 'Debt default');
  chronicle(game, 'default', [c.id, ...Object.keys(D.foreign).map(Number)], h, { haircut: h });
  logNews(game, `${c.name} defaults on its debt: holders lose ${Math.round(h * 100)}%.`, 'econ', [c.id, ...Object.keys(D.foreign).map(Number)]);
  return written;
}

// The player's choice in a debt crisis.
// Defaulting costs no political capital (stage 5): it costs the bondholders, the banks, foreign
// lenders' trust and a year of growth (defaultOnDebt). Kept at 0 for the dialogs that read it.
const DEFAULT_PC = 0;
function playerDefault(game) {
  const c = game.countries[game.player];
  const D = ensureDebt(c);
  if (debtTotal(D) - D.arrears <= 0) return { ok: false, msg: 'We owe nothing to default on.' };
  const w = defaultOnDebt(game, c);
  return { ok: true, msg: `We default. ${fmtMoney(w)} of debt is written off. Bondholders are furious, and lenders will not trust us for years.` };
}


// AI: in a debt crisis, governments cut, and the deeply indebted may default.
function aiDebt(game, c) {
  const D = ensureDebt(c);
  if (!(D.crisis > 0)) return;
  // First the government answers the crisis by its politics (dilemmas.js): cut, print or default.
  if (typeof aiDebtAnswer === 'function' && aiDebtAnswer(game, c)) return;
  const debt = Math.max(0, debtTotal(D) - (D.arrears || 0)) / Math.max(1e-6, c.gdpNom || c.gdp);
  const lean = typeof econLean === 'function' ? econLean(c) : 0;
  // Populists default sooner; orthodox governments squeeze harder first.
  const burden = c.budget && c.budget.revenue > 0 ? c.budget.interest / c.budget.revenue : 0;
  // A government is slower to default on its own people: the more of the debt they hold in war bonds.
  const people = (D.people || 0) / Math.max(1e-9, debtTotal(D) - D.arrears);
  if (D.crisis > 3 && (debt > 0.5 || burden > 0.25) && game.rng.chance(perStepChance((0.08 + Math.max(0, -lean) * 0.08 + Math.max(0, burden - 0.25) * 0.5) * (1 - 0.6 * clamp(people, 0, 1))))) defaultOnDebt(game, c);
}

// For the interface: who holds the debt.
function debtHolders(game, c) {
  const D = ensureDebt(c);
  const rows = [['Domestic savers', D.savers], ['Banks', D.banks], ['War bonds (the people)', D.people || 0]];
  for (const id in D.foreign) rows.push([game.countries[id] ? game.countries[id].name : 'Abroad', D.foreign[id], +id]);
  if (D.arrears > 0) rows.push(['Unpaid wages and suppliers', D.arrears]);
  return rows.filter(r => r[1] > 1e-9).sort((a, b) => b[1] - a[1]);
}

// Which interest group speaks for each class that bought war bonds.
const BOND_LOSS_IG = { workers: 'workers', artisans: 'workers', laborers: 'workers', peasants: 'workers', clerks: 'intelligentsia', officials: 'intelligentsia', soldiers: 'military', clergy: 'clergy', capitalists: 'business', landowners: 'business' };
// A default on war bonds is remembered: the grievance halves about every two years.
const BOND_LOSS_FADE = 0.972;

// The first month of a war in which the people lend, the news says so (once per war).
function warBondNews(game, c) {
  const D = c.debt, w = game.wars.find(x => x.a.includes(c.id) || x.b.includes(c.id));
  if (!w || D.bondWar === w.id) return;
  D.bondWar = w.id;
  logNews(game, `${c.name} sells war bonds: its people lend their savings to pay for the ${w.name}.`, 'econ', [c.id]);
}
