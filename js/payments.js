'use strict';
// Closed-loop economy, phase 2 (first layer): every import is paid for.
//
// Each nation holds foreign reserves. Exports earn them and imports spend
// them (world trade balances, so reserves only move between nations).
// Reparations are paid out of them. Capital that owners send abroad is not
// lost: it is lent to nations running short of reserves, which owe it to the
// lenders and pay interest out of their reserves. A nation that can neither
// pay nor borrow has to cut its imports: shortages and dearer goods at home,
// fewer sales for the exporters abroad. Long before that, the currency falls,
// which makes imports dearer at home and pays exporters more at home.
//
// Reserves are held in world money. Each currency has an exchange rate
// (c.econ.fx) that falls as reserves drain: imports grow dearer at home and the
// nation buys less abroad, while exporters earn more at home.
//
// Layer 2, pegs and currency crises: a nation on the gold standard holds its
// currency at a parity. It adjusts through gold flowing in and out (the money
// supply follows its reserves, money.js), not through the exchange rate. When
// its reserves run out, speculators attack the parity: owners send their
// capital to safe havens, interest rates are raised to defend it, and the
// government either rides it out or leaves gold and lets the currency fall.
// A floating currency that falls fast has a currency crisis: foreign lenders
// stop lending and capital flees for a while.
//
// Layer 3, banks lend abroad: banks in nations with reserves to spare lend part
// of them abroad, as far as their capital allows. Borrowers pay a market rate
// (a base plus premiums for their debt, war and empty reserves) and borrow less
// when it is high. Foreign loans are paid down over about ten years. A foreign
// default hits the lending banks' capital, so it can bring on a banking crisis
// at home (credit.js).
//
// Trade credit (step 3 of "every import is paid for by whoever buys it"): the only way to import before paying.
// Exporters and their banks sell on credit to buyers abroad who are short of foreign currency, out of their own
// savings and their nation's spare reserves. Each loan is recorded with its lender, its banks' part and its rate
// (c.tradeCredit), repaid with interest over about half a year out of the buyers' money at home and the nation's
// foreign currency; buyers who stop paying default, and the suppliers (and their banks) take the loss.
//
// Still to come: pegs to another currency, lending with conditions.
//
// c.econ.reserves (billions, world money) · c.econ.fx (0.3-1.6) · c.extDebt = { lenderId: billions }
// c.econ.importSqueeze (0-0.6) · c.extDefaulted (month of the last foreign default)
// c.econ.fx is the real exchange rate (what trade responds to: the currency's value times prices at
// home over prices abroad); c.econ.fxNom is the rate in currency. A floating rate moves the
// nominal rate; a gold parity fixes it, so only prices at home can move the real rate.
// c.econ.parity (gold nations, nominal) · c.econ.goldFlow (share of the money supply, last month)
// c.econ.bankAbroad (billions our banks have lent abroad) · c.econ.rateAbroad (the market rate we pay)
// c.econ.attack { since, flight } · c.econ.fxCrisis (months left) · c.econ.fxHist (last 13 rates)

const PAY = {
  RESERVE_MONTHS: 3, LEND_LIMIT: 0.25, BASE_RATE: 0.04, FX_MIN: 0.3, FX_MAX: 1.6, DEFAULT_MEMORY: 60,
  ATTACK_AT: -0.08,     // reserves (share of GDP) at which speculators attack a gold parity
  ATTACK_OVER: -0.03,   // ... and above which the attack is beaten off
  FLIGHT: 0.02,         // share of owners' capital that flees each month in an attack
  DEFEND_PREMIUM: 0.04, // interest-rate premium a defended parity costs (money.js)
  FX_CRISIS_DROP: 0.2,  // a floating currency down this much in a year is in crisis
  FX_CRISIS_MONTHS: 6,
  HOT_MONEY: 3,         // a defended parity draws this many times more foreign capital (the premium)
  BANK_LEND: 0.05,      // share of their surplus reserves banks offer abroad each month
  REPAY: 1 / 120,       // foreign loans are paid down over about ten years
  RATE_CUT: 8,          // borrowing falls by this much per point of rate above the base plus 2%
  SHORT_FX: 0.3,        // how far a floating currency falls when none of the imports wanted can be paid for
  WORLD_MONEY: 0.05,    // share of the gap to its old ratio to world output that new world money closes each month
  DEBT_EXPORTS: 1.5,
  RESERVE_DRAW: 6,      // months over which a nation's reserves may be drawn down to pay for imports
  STATE_FX_BUFFER: 3,   // months of its own payments abroad the state keeps in foreign currency
  STATE_FX_SELL: 0.1,   // share of its foreign currency beyond twice that buffer the state sells at home each month
  PRIVATE_DEFAULT: 12,  // months of unpaid interest before the borrowers default on their loans from abroad
  PRIVATE_LOSS: 0.5,    // share of the loans the lenders lose in a private default
};
function onGold(c) { return !!(c.laws && c.laws.monetary === 'gold'); }

// Trade credit (see the header). c.tradeCredit = { lenderId: { owed, bank, rate } } (billions, world money; bank is
// the part the lender's banks carry; rate yearly). E.tcPlan = { lenderId: billions } is the credit the suppliers will
// grant on next week's imports, E.tcBankShare their banks' part of it, E.tcOwn what the buyers could pay that week
// from their own means, E.tcRate the rate agreed. The lender keeps E.tcBank (its banks' claims) and E.tcLost.
const TRADE_CREDIT = {
  FINANCE: 0.5,     // share of what an exporter sells in a step that it and its banks will sell on credit
  LENT_MONTHS: 3,   // an exporter's credit outstanding: at most this many months of its export earnings
  LINE_MONTHS: 3,   // a buyer's credit outstanding: at most this many months of its export earnings (what repays it)
  KEEP: 0.5,        // suppliers lend only the foreign currency they hold beyond this share of their reserve target
  OWNER_LEND: 0.5,  // share of their capital at hand a month the exporting owners will tie up in credit to buyers
  BANK: 0.8,        // share of the credit the exporters' banks carry when they are healthy (bankHealth 1)
  TERM: 6,          // months over which trade credit is repaid
  DEFAULT: 6,       // months of instalments left unpaid before the buyers default
  LOSS: 0.5,        // share of the credit the suppliers lose in a default
  MEMORY: 24,       // months after a default in which no supplier sells to the nation's buyers on credit
};
function tcOwedOf(c) { let d = 0; for (const k in c.tradeCredit || {}) d += c.tradeCredit[k].owed; return d; }
function tcLentOf(game, L) { let a = 0; for (const o of game.countries) if (o.alive && o.tradeCredit && o.tradeCredit[L.id]) a += o.tradeCredit[L.id].owed; return a; }
// Interest and instalments due on trade credit, a monthly rate (counted before imports, as all debt service is).
function tcServiceM(c) { let s = 0; for (const k in c.tradeCredit || {}) { const t = c.tradeCredit[k]; s += t.owed * (monthlyOf(t.rate) + 1 / TRADE_CREDIT.TERM); } return s; }
function tcPlanned(c) { let t = 0; const p = c.econ && c.econ.tcPlan; for (const k in p || {}) t += p[k]; return t; }
// Where the exporters' money is kept: the owners' capital, or the state's fund where there are no private owners.
function tcPoolKey(c) { return ownersAllowed(c) ? 'investPool' : 'statePool'; }

// The suppliers and their banks lose a share of a claim (a default, or a buyer nation that is gone).
function tcLoss(game, c, k, share, why) {
  const t = c.tradeCredit[k], L = game.countries[k], loss = t.owed * share, bankLoss = t.bank * share;
  if (L && L.alive && L.econ) {
    L.econ.tcBank = Math.max(0, (L.econ.tcBank || 0) - bankLoss);
    if (bankLoss > 0 && L.econ.bankCap != null) L.econ.bankCap = Math.max(0, L.econ.bankCap - bankLoss * 1e6);
    L.econ.tcLost = (L.econ.tcLost || 0) + loss;
    if (isPlayer(game, L) && loss > L.gdp * 0.001) notify(game, 'Our Exporters Lose Abroad', `${why}: our exporters lose $${loss.toFixed(2)}B they sold on credit${bankLoss > 0 ? `, $${bankLoss.toFixed(2)}B of it carried by our banks` : ''}.`);
  }
  t.owed -= loss; t.bank -= bankLoss;
  if (!(t.owed > 1e-9)) delete c.tradeCredit[k];
  return loss;
}

// Each step the buyers pay interest and an instalment on what they bought on credit: out of their money at home and the
// nation's foreign currency, as for any private debt abroad (payAtHome). What they cannot pay is left unpaid; half a
// year of it is a default.
function serviceTradeCredit(game, c) {
  const E = c.econ, T = c.tradeCredit;
  E.tcPaid = 0;
  if (!T) return;
  let due = 0, unpaid = 0;
  for (const k in T) {
    const t = T[k], L = game.countries[k];
    if (!L || !L.alive || !L.econ) { delete T[k]; continue; }
    const interest = t.owed * perYear(t.rate), principal = Math.min(t.owed, perStep(t.owed / TRADE_CREDIT.TERM));
    const owe = interest + principal;
    const paid = payAtHome(c, Math.min(owe, Math.max(0, E.reserves)));
    E.reserves -= paid; L.econ.reserves += paid;
    // Interest first, as income for the lenders; then the instalment, the banks' part back to the banks.
    const pi = Math.min(paid, interest), pp = paid - pi;
    L.econ[tcPoolKey(L)] += pi * 1e6;
    if (pp > 0) {
      const bankPart = t.owed > 0 ? pp * t.bank / t.owed : 0;
      t.bank -= bankPart; t.owed -= pp;
      L.econ.tcBank = Math.max(0, (L.econ.tcBank || 0) - bankPart);
      L.econ[tcPoolKey(L)] += (pp - bankPart) * 1e6;
    }
    E.tcPaid += paid; due += owe; unpaid += owe - paid;
    if (!(t.owed > 1e-9)) delete T[k];
  }
  if (unpaid > due * 0.01 + 1e-9) { if (E.tcUnpaidSince == null) E.tcUnpaidSince = game.month; }
  else E.tcUnpaidSince = null;
  if (E.tcUnpaidSince != null && game.month - E.tcUnpaidSince >= TRADE_CREDIT.DEFAULT) tradeCreditDefault(game, c);
  if (c.tradeCredit && !Object.keys(c.tradeCredit).length) c.tradeCredit = null;
}

// Buyers who have not paid their suppliers for half a year default: the suppliers lose LOSS of the credit, their banks
// their part of it, and no one sells to the nation's buyers on credit for a while. The state is not involved.
function tradeCreditDefault(game, c) {
  const E = c.econ, ids = Object.keys(c.tradeCredit || {}).map(Number);
  let total = 0;
  for (const k of ids) total += tcLoss(game, c, k, TRADE_CREDIT.LOSS, `Buyers in ${c.name} default on what they bought on credit`);
  E.tcUnpaidSince = null; E.tcDefaulted = game.month;
  E.tcDefaults = (E.tcDefaults || 0) + 1;
  if (c.tradeCredit && !Object.keys(c.tradeCredit).length) c.tradeCredit = null;
  if (total > 0) logNews(game, `Importers in ${c.name} default on $${total.toFixed(1)}B of suppliers' credit; the exporters abroad and their banks take the loss.`, 'econ', [c.id, ...ids]);
  if (isPlayer(game, c) && total > 0) notify(game, 'Our Importers Default', `Our importers could not pay their suppliers abroad for half a year, because we earned too little foreign currency. They default on $${total.toFixed(1)}B of trade credit, and no supplier abroad will sell to us on credit for two years. This is their default, not the state's: our bonds and our standing are untouched.`);
}

// The suppliers lend what they granted, as far as the imports bought this week needed it: the buyers' own means pay
// first, the rest is credit. Foreign currency moves from the lender to the buyer (who pays for the goods with it), out of
// the exporters' savings and their banks; the buyers owe it at the rate agreed when it was granted.
function drawTradeCredit(game, c, billM) {
  const E = c.econ, plan = E.tcPlan;
  E.tcDrawn = 0;
  if (!plan) return;
  const total = tcPlanned(c);
  const drawn = clamp(perStep(billM) - Math.max(0, E.tcOwn || 0), 0, total);
  if (drawn > 0 && total > 0) for (const k in plan) {
    const L = game.countries[k];
    if (!L || !L.alive || !L.econ || L.id === c.id) continue;
    const LE = L.econ, want = drawn * plan[k] / total;
    // The banks' part leaves the nation's reserves as bank credit; the exporters' part also leaves their savings.
    const bf = clamp(E.tcBankShare && E.tcBankShare[k] != null ? E.tcBankShare[k] : 0, 0, 1);
    const pool = Math.max(0, LE[tcPoolKey(L)]) / 1e6;
    let x = Math.min(want, Math.max(0, LE.reserves));
    if (bf < 1) x = Math.min(x, pool / (1 - bf));
    if (!(x > 1e-12)) continue;
    const bankPart = x * bf;
    LE.reserves -= x; LE[tcPoolKey(L)] -= (x - bankPart) * 1e6;
    LE.tcBank = (LE.tcBank || 0) + bankPart;
    E.reserves += x;
    // The buyers at home have the goods and owe the money; as with foreign capital, it lands in their funds and
    // leaves them again as they repay.
    E[tcPoolKey(c)] += x * 1e6;
    c.tradeCredit = c.tradeCredit || {};
    const t = c.tradeCredit[k] || (c.tradeCredit[k] = { owed: 0, bank: 0, rate: E.tcRate || 0 });
    t.rate = (t.rate * t.owed + (E.tcRate || 0) * x) / (t.owed + x);
    t.owed += x; t.bank += bankPart;
    E.tcDrawn += x;
  }
  E.tcPlan = null; E.tcBankShare = null;
}

// Who will sell on credit next week, and to whom. The suppliers are the world's exporters: each offers credit on part
// of what it sells, as far as its owners' savings, its banks and its foreign currency to spare allow. Buyers ask for the
// part of the imports they want that their own means do not cover, as far as their export earnings can repay it and as
// long as they are paying their debts abroad (the causes the lenders abroad read: unpaid interest, a currency in crisis,
// a recent default; a state's own debt crisis does not stop suppliers selling to private buyers). The rate is the
// market rate the nation pays abroad. ownStep and wantStep: each buyer's own means and wants this step (the import cap).
function planTradeCredit(game, alive, ownStep, wantStep) {
  const TC = TRADE_CREDIT, supply = {}, bankShare = {}, lent = {};
  let totalSupply = 0;
  for (const c of alive) for (const k in c.tradeCredit || {}) lent[k] = (lent[k] || 0) + c.tradeCredit[k].owed;
  for (const L of alive) {
    const E = L.econ, exM = Math.max(0, E.exportEarn || 0);
    let s = 0;
    if (exM > 0) {
      const room = TC.LENT_MONTHS * exM - (lent[L.id] || 0);
      const spare = Math.max(0, E.reserves - reserveTarget(L) * TC.KEEP);
      const bf = clamp(bankHealth(L), 0, 1) * TC.BANK;
      const pool = Math.max(0, E[tcPoolKey(L)]) / 1e6 * smooth(TC.OWNER_LEND);
      s = Math.max(0, Math.min(perStep(exM) * TC.FINANCE, room, spare, pool / (1 - bf)));
      bankShare[L.id] = bf;
    }
    supply[L.id] = s; totalSupply += s;
  }
  const ask = {};
  for (const c of alive) {
    const E = c.econ;
    E.tcPlan = null; E.tcBankShare = null; E.tcOwn = ownStep[c.id];
    const gap = (wantStep[c.id] || 0) - Math.max(0, ownStep[c.id] || 0);
    if (!(gap > 1e-9) || !(totalSupply > 0)) continue;
    const trusted = !(E.tcDefaulted != null && game.month - E.tcDefaulted < TC.MEMORY) && E.tcUnpaidSince == null &&
      !(c.extDefaulted != null && game.month - c.extDefaulted < PAY.DEFAULT_MEMORY) && !(E.fxCrisis > 0) &&
      !(E.unpaidSince != null && game.month - E.unpaidSince >= 3);
    if (!trusted) continue;
    const room = TC.LINE_MONTHS * Math.max(0, E.exportEarn || 0) - tcOwedOf(c);
    // Buyers buy less on credit when the rate is high.
    const a = Math.max(0, Math.min(gap, room)) * clamp(1 - (extRate(c, game) - PAY.BASE_RATE - 0.02) * PAY.RATE_CUT, 0.2, 1);
    if (a > 1e-9) ask[c.id] = a;
  }
  // Each buyer's credit is spread over the suppliers not at war with it, by what they offer; a supplier asked for more
  // than it offers grants each buyer its share of what it has.
  const load = {}, part = {};
  for (const id in ask) {
    const b = +id, from = alive.filter(L => L.id !== b && supply[L.id] > 0 && !atWarWith(game, L.id, b));
    let s = 0; for (const L of from) s += supply[L.id];
    if (!(s > 0)) continue;
    const k = Math.min(1, s / ask[id]);
    part[id] = {};
    for (const L of from) { const x = ask[id] * k * supply[L.id] / s; part[id][L.id] = x; load[L.id] = (load[L.id] || 0) + x; }
  }
  for (const id in part) {
    const E = game.countries[id].econ, plan = {}, bs = {};
    let tot = 0;
    for (const lid in part[id]) {
      const x = part[id][lid] * (load[lid] > supply[lid] ? supply[lid] / load[lid] : 1);
      if (x > 1e-12) { plan[lid] = x; bs[lid] = bankShare[lid] || 0; tot += x; }
    }
    if (tot > 0) { E.tcPlan = plan; E.tcBankShare = bs; E.tcRate = extRate(game.countries[id], game); }
  }
}

// The exchange rate: a currency falls as reserves run short and rises as they pile up.
// A weak currency makes imports dearer, so the nation buys less abroad; a strong one
// buys more. Exporters earn more at home when it is weak (economy.js), so export
// industries grow over time, but no nation's sales are taken from the others directly.
// Exports answer the currency too (direction 1 of the arrears trap): a weak currency sends more of what the nation
// has to spare abroad, a strong one keeps more of it home (never more than the surplus, economy.js).
// Trade answers a currency's value against the others' (E.fxRel, below): when every currency falls together, none
// grows cheaper for the rest, and nobody's imports shrink for it.
function fxWeights(c) { const f = tradeFx(c); return [1 / f, f * f]; }
function tradeFx(c) { const E = c.econ; return (E && (E.fxRel || E.fx)) || 1; }

function importBill(game, c) {
  const E = c.econ, W = game.worldMarket;
  let v = 0;
  for (const g of GOOD_KEYS) v += (E.imports[g] || 0) * W.prices[g];
  return v / 1e6;
}

// avgBill is the import bill, a monthly rate; the target is three months of it (the same on any step).
function reserveTarget(c) { return Math.max(c.econ.avgBill * PAY.RESERVE_MONTHS, c.gdp * 0.02); }
function extDebtOf(c) { let d = 0; for (const k in c.extDebt || {}) d += c.extDebt[k]; return d; }
function extAssetsOf(game, c) { let a = 0; for (const o of game.countries) if (o.alive && o.extDebt && o.extDebt[c.id]) a += o.extDebt[c.id]; return a; }
// The market rate a nation pays abroad, and why.
function extRateParts(game, c) {
  const E = c.econ, G = Math.max(0.01, c.gdp);
  return [
    ['Base rate', PAY.BASE_RATE + 0.02],
    ['Debt abroad', (extDebtOf(c) + tcOwedOf(c)) / G * 0.2],
    ['At war', game && isAtWar(game, c.id) ? 0.02 : 0],
    ['Reserves short', E.reserves != null && reservePosition(c) < 0 ? Math.min(0.06, -reservePosition(c) / G * 0.3) : 0],
  ];
}
// Reserves less a year of the imports the nation wants but cannot pay for: how short of foreign currency it
// is. Reserves no longer go below zero (imports are capped by what can be paid), so the pressure on the
// currency, the lenders' premium and the speculators read the unpaid demand instead.
// The state's own foreign currency counts too: the currency is defended with all of it.
function reservePosition(c) { const E = c.econ; return nationFx(c) - yearlyOf((E.importWant || 0) * (E.sqAvg || 0)); }
function nationFx(c) { const E = c.econ; return (E.reserves || 0) + (E.stateFx || 0); }

// The state's own foreign-currency account (step 2 of the arrears trap; the owner's decision: every import and
// every debt abroad is paid by whoever owes it, and the state answers for its own through its treasury).
// E.stateFx holds what the state has borrowed abroad or received (reparations), in world money. Its coupons and
// repayments to foreign bondholders, its reparations and its arrears are paid from it. When it runs short, the
// treasury buys foreign currency at home with its own money, out of what the nation has (E.reserves): the state's
// obligations are met before importers buy theirs, and importers have what is left. The private side never pays
// for the state, and the state never pays for private borrowers: their interest abroad, their imports and their
// defaults are their own (tickPayments, privateDefault).
function statePaysFx(c, amt) {
  const E = c.econ;
  if (!E || !(amt > 0)) return 0;
  const own = Math.min(amt, Math.max(0, E.stateFx || 0));
  E.stateFx = (E.stateFx || 0) - own;
  const bought = Math.min(amt - own, Math.max(0, E.reserves || 0));
  E.reserves -= bought;
  return own + bought;
}
// What the state owes abroad each month, in world money: coupons on its bonds held abroad, reparations, and its arrears.
function stateFxDue(game, c) {
  const E = c.econ, D = c.debt, pl = E.pl || 1;
  let due = 0;
  if (D && D.foreign && c.budget && c.budget.interest > 0) {
    let f = 0; for (const id in D.foreign) f += D.foreign[id];
    const held = debtTotal(D) - (D.arrears || 0);
    if (held > 0) due += c.budget.interest * f / held / pl;
  }
  for (const r of game.reparations || []) if (r.from === c.id && r.months > 0) due += r.amount / pl;
  return due;
}
// Each step: the treasury keeps a few months of its payments abroad in hand, buying them at home before importers
// buy theirs; beyond twice that, it sells what it borrowed abroad at home, where it spends it.
function tickStateFx(game, c) {
  const E = c.econ;
  E.stateFx = E.stateFx || 0;
  const due = stateFxDue(game, c), keep = due * PAY.STATE_FX_BUFFER + ((c.debt && c.debt.fxArrears) || 0) / (E.pl || 1);
  if (E.stateFx < keep) { const buy = Math.min(keep - E.stateFx, Math.max(0, E.reserves)); E.reserves -= buy; E.stateFx += buy; }
  else if (E.stateFx > keep * 2) { const sell = (E.stateFx - keep * 2) * smooth(PAY.STATE_FX_SELL); E.stateFx -= sell; E.reserves += sell; }
}
function extRate(c, game) { return extRateParts(game, c).reduce((s, p) => s + p[1], 0); }
// A bank's share of what a nation is owed abroad: its losses and repayments go to the banks, not the owners.
function bankShareOf(game, L) { const a = extAssetsOf(game, L); return a > 0 ? clamp((L.econ.bankAbroad || 0) / a, 0, 1) : 0; }
// How much its banks can lend abroad: none in a crisis, more when well capitalized; state banks lend as directed (less).
function bankHealth(c) {
  const E = c.econ;
  if (!E.credit || E.bankCrisis > 0) return 0;
  const capF = clamp((E.bankCap / Math.max(1, E.credit) - CREDIT.CAP_MIN) / (CREDIT.CAP_TARGET - CREDIT.CAP_MIN), 0, 1);
  const law = c.laws && c.laws.banking;
  return capF * (law === 'unregulated' ? 1.2 : law === 'state' ? 0.5 : 1);
}

function tickPayments(game) {
  // A nation that no longer exists pays no one: its lenders lose what it owed them.
  for (const o of game.countries) if (!o.alive && o.extDebt) o.extDebt = null;
  // ... and its suppliers lose what its buyers owed them on credit.
  for (const o of game.countries) if (!o.alive && o.tradeCredit) { for (const k of Object.keys(o.tradeCredit)) tcLoss(game, o, +k, 1, `${o.name} is gone`); o.tradeCredit = null; }
  const alive = game.countries.filter(c => c.alive && c.econ);
  const bill = {};
  // 1. Trade settles in reserves; interest on foreign debt is paid to the lenders.
  for (const c of alive) {
    const E = c.econ;
    bill[c.id] = Math.max(1e-4, importBill(game, c));
    E.avgBill = E.avgBill == null ? bill[c.id] : E.avgBill * (1 - smooth(0.1)) + bill[c.id] * smooth(0.1);
    if (E.reserves == null) E.reserves = c.gdp * 0.03;
    E.res0 = nationFx(c);
    // The trade balance is a monthly rate; this step's share of it settles in reserves.
    E.reserves += perStep(E.tradeBalance || 0);
    // Imports bought on suppliers' credit are paid by the suppliers, and owed to them (trade credit, above).
    drawTradeCredit(game, c, bill[c.id]);
    // Export earnings (a monthly rate, smoothed): what pays for imports and repays lenders abroad.
    const exM = Math.max(0, (E.tradeBalance || 0) + bill[c.id]);
    E.exportEarn = E.exportEarn == null ? exM : E.exportEarn + (exM - E.exportEarn) * smooth(0.1);
    E.interestOut = 0; E.interestUnpaid = 0;
    E.rateAbroad = extRate(c, game);
    const rate = perYear(E.rateAbroad);
    for (const k in c.extDebt || {}) {
      const L = game.countries[k], due = c.extDebt[k] * rate;
      if (!L || !L.alive) { delete c.extDebt[k]; continue; }
      // Paid by the borrowers at home, in reserves to the lenders, as income for the lending owners. Only out of
      // foreign currency the nation has (the owner's decision: no payment on credit that no one granted); what
      // the borrowers cannot pay, the lenders do not get, and a year of it is a private default (below).
      // They need both the foreign currency and the money at home to buy it with (payAtHome).
      const paid = payAtHome(c, Math.min(due, Math.max(0, E.reserves)));
      E.reserves -= paid; L.econ.reserves += paid; E.interestOut += paid; E.interestUnpaid += due - paid;
      L.econ.investPool += paid * 1e6;
    }
    if (E.interestUnpaid > 1e-9) { if (E.unpaidSince == null) E.unpaidSince = game.month; }
    else E.unpaidSince = null;
    if (E.unpaidSince != null && game.month - E.unpaidSince >= PAY.PRIVATE_DEFAULT) privateDefault(game, c);
    // Interest and instalments on trade credit: the buyers' own, like any private debt abroad.
    serviceTradeCredit(game, c);
    // Loans are paid down over time, out of reserves when there are any; the banks' share goes back to the banks.
    const debt0 = extDebtOf(c);
    if (debt0 > 0 && E.reserves > 0) {
      const pay = payAtHome(c, Math.min(E.reserves, perStep(debt0 * PAY.REPAY)));
      for (const k in c.extDebt) repayTo(game, c, k, pay * c.extDebt[k] / debt0);
      E.reserves -= pay;
    }
  }
  // 2. Owners' capital looking abroad is lent to nations short of reserves.
  const need = {}, offer = {}, bankOffer = {};
  let totalNeed = 0, totalOffer = 0;
  for (const c of alive) {
    const E = c.econ;
    const target = reserveTarget(c);
    // Lenders lend against what can repay them in foreign currency: the nation's export earnings, not its output.
    const room = Math.min(c.gdp * PAY.LEND_LIMIT, yearlyOf(E.exportEarn || 0) * PAY.DEBT_EXPORTS) - extDebtOf(c);
    // No one lends to a state in a debt crisis, or to one that defaulted abroad in the last five years.
    // Nor to a falling floating currency: lenders wait to see where it settles.
    // A gold parity defended with high interest rates is another matter: the premium draws capital in.
    // Nor to borrowers who are not paying the interest on what they owe already.
    const trusted = !(c.debt && c.debt.crisis > 0) && !(c.extDefaulted != null && game.month - c.extDefaulted < PAY.DEFAULT_MEMORY) && !(E.fxCrisis > 0) && !(E.unpaidSince != null && game.month - E.unpaidSince >= 3);
    need[c.id] = E.reserves < target && room > 0 && trusted ? Math.min(target - E.reserves, room) : 0;
    // Capital goes abroad only from nations with reserves to spare: a nation short of them keeps its savings home.
    offer[c.id] = Math.max(0, (E.capitalOffer || 0) / 1e6) * clamp((E.reserves - target) / Math.max(1e-6, target), 0, 1);
    // Banks lend part of the reserves to spare, as far as their capital allows.
    bankOffer[c.id] = Math.max(0, E.reserves - target) * smooth(PAY.BANK_LEND) * bankHealth(c);
    offer[c.id] += bankOffer[c.id];
    // Borrowers borrow less when the market rate is high.
    need[c.id] *= clamp(1 - (extRate(c, game) - PAY.BASE_RATE - 0.02) * PAY.RATE_CUT, 0.2, 1);
    totalNeed += need[c.id]; totalOffer += offer[c.id];
  }
  // Hot money: while a parity is defended, owners abroad lend more to earn its premium, and the defenders are served first.
  const defending = alive.filter(c => c.econ.attack && need[c.id] > 0);
  if (defending.length) {
    let firstCall = 0; for (const c of defending) firstCall += need[c.id];
    // The premium draws up to HOT_MONEY times the usual capital, but only as much more as the defenders need.
    const extra = Math.min(totalOffer * (PAY.HOT_MONEY - 1), firstCall), k0 = totalOffer > 0 ? (totalOffer + extra) / totalOffer : 1;
    totalOffer = 0;
    for (const c of alive) { offer[c.id] *= k0; bankOffer[c.id] *= k0; totalOffer += offer[c.id]; }
    // Others' needs are scaled down so that the defenders' are met first from what is offered.
    const left = Math.max(0, totalOffer - firstCall), others = totalNeed - firstCall;
    if (others > 0 && left < others) {
      const k = left / others; totalNeed = firstCall;
      for (const c of alive) if (!c.econ.attack) { need[c.id] *= k; totalNeed += need[c.id]; }
    }
  }
  const lentShare = totalOffer > 0 ? Math.min(1, totalNeed / totalOffer) : 0;
  const filled = totalNeed > 0 ? Math.min(1, totalOffer / totalNeed) : 0;
  for (const c of alive) {
    const E = c.econ;
    // Lenders: what was lent leaves, as reserves paid over and a claim on the borrowers.
    // The banks' part is lent out of reserves; the owners' part out of their capital too.
    const out = offer[c.id] * lentShare, bankPart = offer[c.id] > 0 ? out * bankOffer[c.id] / offer[c.id] : 0;
    E.investPool -= (out - bankPart) * 1e6; E.reserves -= out; E.lentOut = out;
    E.bankAbroad = (E.bankAbroad || 0) + bankPart;
    E.borrowed = need[c.id] * filled;
    E.reserves += E.borrowed;
    // Foreign capital funds investment at home (the state's fund where there are no private owners).
    if (ownersAllowed(c)) E.investPool += E.borrowed * 1e6; else E.statePool += E.borrowed * 1e6;
  }
  if (totalNeed > 0 && totalOffer > 0) for (const c of alive) {
    if (!need[c.id]) continue;
    c.extDebt = c.extDebt || {};
    for (const L of alive) { const share = offer[L.id] * lentShare / Math.max(1e-9, totalOffer * lentShare); if (share > 0 && L.id !== c.id) c.extDebt[L.id] = (c.extDebt[L.id] || 0) + need[c.id] * filled * share; }
  }
  // 3. Surpluses repay old debts; nations that cannot pay must cut imports.
  // Prices abroad: the world's price level, weighted by the size of each economy.
  let wplN = 0, wplD = 0;
  for (const c of alive) { wplN += (c.econ.pl || 1) * c.gdp; wplD += c.gdp; }
  const wpl = wplD > 0 ? wplN / wplD : 1;
  // Suppliers abroad decide what they will sell on credit next week, against what each buyer can pay for itself.
  const ownStep = {}, wantStep = {};
  for (const c of alive) { ownStep[c.id] = ownMeansStep(c, bill[c.id]); wantStep[c.id] = perStep(c.econ.importWant || 0); }
  planTradeCredit(game, alive, ownStep, wantStep);
  for (const c of alive) {
    const E = c.econ, target = reserveTarget(c);
    const debt = extDebtOf(c);
    if (debt > 0 && E.reserves > target * 2) {
      const pay = payAtHome(c, Math.min(debt, (E.reserves - target * 2) * smooth(0.1)));
      for (const k in c.extDebt) repayTo(game, c, k, pay * c.extDebt[k] / debt);
      E.reserves -= pay;
    }
    // One default at a time: a nation that defaulted in the last five years is not counted as defaulting again.
    if (debt > c.gdp * 1.2 && !(c.extDefaulted != null && game.month - c.extDefaulted < PAY.DEFAULT_MEMORY)) foreignDefault(game, c);
    // The state buys the foreign currency for its own payments abroad first (its own account, above).
    tickStateFx(game, c);
    // The state's own unpaid payments abroad: paid when foreign currency comes in, a default after a year (fiscal.js).
    if (typeof tickFxArrears === 'function') tickFxArrears(game, c);
    // No import arrives that no one can pay for (the owner's decision, December 2026). Next week the nation
    // can buy abroad only what its foreign currency covers: its reserves and this month's export earnings,
    // after its debt service. A shortfall left by this week's settlement (reserves just below zero) is paid
    // back first. What it wants beyond that is simply not bought: rationing, not unpaid bills.
    // Beyond that, only what suppliers abroad will sell on credit (trade credit, planned above).
    const own = ownMeansStep(c, bill[c.id]), want = wantStep[c.id];
    if (E.tcPlan) E.tcOwn = own;
    const availStep = own + tcPlanned(c);
    const sq = want > 1e-9 ? 1 - clamp(availStep / want, 0, 1) : 0;
    E.importSqueeze = sq < 0.005 ? 0 : sq;
    E.fxShort = (E.importWant || 0) * E.importSqueeze;
    // The squeeze as it is felt over months (a week's export earnings come and go): what the currency, the
    // speculators and the news read, so a bad week is not a crisis.
    E.sqAvg = (E.sqAvg || 0) + (E.importSqueeze - (E.sqAvg || 0)) * smooth(0.3);
    // Reserves are judged against the size of the economy: trade is small, but reparations and debts are not.
    const r = (reservePosition(c) - target) / Math.max(0.01, c.gdp);
    tickCurrency(game, c, r, wpl);
    // A new crisis is news only if the last one ended more than five years ago; before that it is the same one.
    if (E.sqAvg > 0.4 && !E.payCrisis && E.payCrisisEnd != null && game.month - E.payCrisisEnd < 60) E.payCrisis = E.payCrisisEnd;
    if (E.sqAvg > 0.4 && !E.payCrisis) { E.payCrisis = game.month; logNews(game, `${c.name} runs out of foreign currency and must cut its imports.`, 'econ', [c.id]); if (isPlayer(game, c) && !game.pending.some(p => p.type === 'payCrisis')) game.pending.push({ type: 'payCrisis' }); }
    if (E.sqAvg < 0.02 && E.payCrisis && E.reserves > target) { E.payCrisis = null; E.payCrisisEnd = game.month; }
  }
  // Gold leaves with the deficit (and with fleeing capital) and comes in with the surplus (and with capital
  // fleeing to it); the money supply follows it (money.js). Measured once every nation has paid and fled.
  for (const c of alive) if (onGold(c)) measureGoldFlow(c);
  addWorldMoney(game, alive);
  // Each currency against the world's (weighted by output): what buyers abroad and at home compare (fxWeights).
  let lf = 0, wsum = 0;
  for (const c of alive) { lf += Math.log(c.econ.fx || 1) * c.gdp; wsum += c.gdp; }
  const wfx = wsum > 0 ? Math.exp(lf / wsum) : 1;
  for (const c of alive) c.econ.fxRel = clamp((c.econ.fx || 1) / wfx, PAY.FX_MIN, PAY.FX_MAX);
}

// What a nation can pay for abroad this step from its own means: its reserves (drawn down over about RESERVE_DRAW
// months, not spent in a week, so a buffer is left for debts) and this month's export earnings (counted in full), after
// its debt service abroad, trade credit included. The state's own arrears are its own.
function ownMeansStep(c, billM) {
  const E = c.econ;
  const exportsM = Math.max(0, (E.tradeBalance || 0) + billM);
  const serviceM = monthlyOf(extDebtOf(c) * (E.rateAbroad || 0)) + extDebtOf(c) * PAY.REPAY + tcServiceM(c);
  return (E.reserves > 0 ? E.reserves * Math.min(1, TIME.STEP_MONTHS / PAY.RESERVE_DRAW) : E.reserves) + perStep(exportsM) - perStep(serviceM);
}

// The world's stock of foreign currency grows with the world economy (the owner's decision, December 2026: as in
// history, where gold was mined and, later, reserve currencies issued). It keeps the ratio to world output it had at
// the start: each month new world money closes part of the gap. First pass: it is shared in proportion to each
// economy, as a stand-in for gold found anywhere (the IMF's drawing rights were shared the same way); gold mines
// and a reserve currency issued by the leading economy are the next steps (ROADMAP 4d).
function addWorldMoney(game, alive) {
  let stock = 0, gdp = 0;
  for (const c of alive) { stock += nationFx(c); gdp += Math.max(0, c.gdp); }
  if (!(gdp > 0)) return;
  if (game.fxRatio0 == null) { game.fxRatio0 = Math.max(0, stock) / gdp; return; }
  const add = Math.max(0, game.fxRatio0 * gdp - stock) * smooth(PAY.WORLD_MONEY);
  if (!(add > 0)) return;
  for (const c of alive) c.econ.reserves += add * Math.max(0, c.gdp) / gdp;
  game.worldMoneyAdded = (game.worldMoneyAdded || 0) + add;
}

// The month's gold flow as a share of the money supply.
function measureGoldFlow(c) {
  const E = c.econ, moneyB = Math.max(1e-6, (E.money || 0) / 1e6 / (E.pl || 1));
  E.goldFlow = clamp((nationFx(c) - (E.res0 || 0)) / moneyB, -0.01, 0.01);
}

// The currency: a gold parity held (and attacked), or a floating rate (and its crises).
function tickCurrency(game, c, r, wpl) {
  const E = c.econ;
  E.flightOut = 0;
  if (onGold(c)) {
    // A nation joining gold fixes its parity at today's rate. The parity holds the currency;
    // the real rate then moves only with prices: deflation at home makes its goods cheaper than imports.
    const rel = (E.pl || 1) / Math.max(1e-6, wpl || 1);
    if (E.parity == null) E.parity = (E.fx || 1) / rel;
    E.fxNom = E.parity;
    E.fx = clamp(E.parity * rel, PAY.FX_MIN, PAY.FX_MAX);
    // Gold leaves with the deficit and comes in with the surplus; the money supply follows it (money.js).
    measureGoldFlow(c); // measured again once all capital flight is done (tickPayments)
    // A crisis from the floating days runs out on gold as well (lenders stay away until it does).
    if (E.fxCrisis > 0) E.fxCrisis = Math.max(0, countdown(E.fxCrisis));
    const res = reservePosition(c) / Math.max(0.01, c.gdp);
    // After a parity has been defended, speculators wait two years, unless the reserves fall to a new low.
    const rested = !(E.defended && game.month - E.defended.month < 24 && E.reserves > E.defended.low);
    // Speculators attack when reserves run low, or when the nation cannot pay for half the imports it wants.
    if (!E.attack && (res < PAY.ATTACK_AT || (E.sqAvg || 0) > 0.5) && rested) {
      E.attack = { since: game.month, flight: 0, low: E.reserves };
      logNews(game, `Speculators attack the ${c.name} gold parity; capital flees the country.`, 'econ', [c.id]);
      // The player chooses (dilemmas.js): defend the parity or leave gold.
      if (isPlayer(game, c) && !game.pending.some(p => p.type === 'currencyRun')) game.pending.push({ type: 'currencyRun' });
    }
    if (E.attack) {
      flee(game, c, smooth(PAY.FLIGHT));
      // Speculators give up once the drain is clearly reversing, or the reserves are rebuilt.
      E.attack.rising = nationFx(c) > (E.res0 || 0) ? (E.attack.rising || 0) + TIME.STEP_MONTHS : 0;
      E.attack.low = Math.min(E.attack.low, E.reserves);
      if ((res > PAY.ATTACK_OVER && (E.sqAvg || 0) < 0.2) || E.attack.rising >= 4) {
        logNews(game, `${c.name} defends its gold parity; the speculators retreat.`, 'econ', [c.id]);
        E.defended = { month: game.month, low: E.attack.low };
        E.attack = null;
      } else if (!isPlayer(game, c) && aiLeavesGold(game, c, res)) leaveGold(game, c);
    }
  } else {
    E.parity = null; E.goldFlow = 0; E.attack = null;
    // A floating currency keeps falling while reserves drain: imports grow dearer at home and exporters earn more.
    // Just after leaving gold it falls fast: the devaluation.
    // Imports wanted but not paid for push it down too (the share of them that cannot be bought): it falls until
    // imports are dear enough that the nation wants only what it can pay for.
    const fxT = clamp((1 + r * 4) * (1 - PAY.SHORT_FX * (E.sqAvg || 0)), PAY.FX_MIN, PAY.FX_MAX);
    const speed = smooth(E.leftGold != null && game.month - E.leftGold < 6 ? 0.25 : 0.04);
    E.fx = (E.fx || 1) + (fxT - (E.fx || 1)) * speed;
    // In currency, a floating rate also falls with inflation at home beyond inflation abroad.
    E.fxNom = E.fx * (wpl || 1) / Math.max(1e-6, E.pl || 1);
    if (E.fxCrisis > 0) { E.fxCrisis = countdown(E.fxCrisis); flee(game, c, smooth(PAY.FLIGHT * 0.5)); }
  }
  // A year of rates, to spot a collapse.
  E.fxHist = E.fxHist || [];
  const yearSteps = Math.round(12 / TIME.STEP_MONTHS);
  E.fxHist.push(E.fx); if (E.fxHist.length > yearSteps + 1) E.fxHist.shift();
  const yearAgo = E.fxHist[0];
  // A devaluation after leaving gold is not a crisis, and a crisis is not called again while the last one is fresh.
  const recent = m => m != null && game.month - m < 36;
  if (!onGold(c) && !(E.fxCrisis > 0) && E.fxHist.length === yearSteps + 1 && E.fx < yearAgo * (1 - PAY.FX_CRISIS_DROP) && !recent(E.leftGold) && !recent(E.fxCrisisAt)) {
    E.fxCrisis = PAY.FX_CRISIS_MONTHS; E.fxCrisisAt = game.month;
    logNews(game, `The ${c.name} currency collapses, down ${Math.round((1 - E.fx / yearAgo) * 100)}% in a year; foreign lenders pull out.`, 'econ', [c.id]);
    if (isPlayer(game, c)) notify(game, 'A Currency Crisis', 'Our currency has lost a fifth of its value in a year. Foreign lenders will not lend to us until it settles, and owners are moving their capital abroad. Imports are dearer; exporters earn more.');
  }
}

// Capital flight: owners move a share of their capital to the nation with the most reserves to spare.
// It leaves as reserves paid over, so nothing is created or lost.
function flee(game, c, share) {
  const E = c.econ;
  let haven = null, best = -Infinity;
  for (const o of game.countries) {
    if (!o.alive || !o.econ || o.id === c.id || o.econ.attack || o.econ.fxCrisis > 0) continue;
    const v = (o.econ.reserves || 0) / Math.max(0.01, o.gdp);
    if (v > best) { best = v; haven = o; }
  }
  // Owners can send abroad only foreign currency the nation has: capital flight is private, and nothing is paid on credit.
  const f = Math.min(Math.max(0, E.investPool) * share / 1e6, Math.max(0, E.reserves));
  if (!haven || f <= 0) { if (E.attack) E.attack.flight = 0; return 0; }
  E.investPool -= f * 1e6; E.reserves -= f;
  haven.econ.investPool += f * 1e6; haven.econ.reserves += f;
  if (E.attack) E.attack.flight = f;
  E.flightOut = f;
  return f;
}

// How long an AI government defends gold depends on who it answers to.
function aiLeavesGold(game, c, res) {
  const E = c.econ, months = game.month - E.attack.since;
  if (res < PAY.ATTACK_AT * 4) return true; // nothing left to defend with
  return months >= Math.max(2, goldPatience(game, c));
}

// How many months of an attack an AI government will stand before it leaves gold (rule 6: it weighs
// what the player's dialog shows, dilemmas.js currencyOptions). Leaving costs or wins support as its
// interest groups react to the new monetary law (the owners and savers who prize gold, the workers
// and debtors who gain from cheaper money), so a government whose backers hold to gold holds longer;
// defending costs jobs, which weigh most where voters decide; the economic right holds to sound money.
const GOLD_AI = { BASE: 9, SUPPORT: 5, SUPPORT_MAX: 7, JOBS_FROM: 0.04, JOBS: 100, JOBS_MAX: 6, UNFREE_JOBS: 0.5, RIGHT: 4 };
function goldPatience(game, c) {
  const E = c.econ, free = GOVS[c.gov] && GOVS[c.gov].elections === 'free';
  const opts = typeof currencyOptions === 'function' ? currencyOptions(game, c) : [];
  const leave = opts.find(o => o.key === 'leave');
  let p = GOLD_AI.BASE;
  if (leave) p += clamp(-leave.support * GOLD_AI.SUPPORT, -GOLD_AI.SUPPORT_MAX, GOLD_AI.SUPPORT_MAX);
  const jobs = clamp(((E.unemployment || 0) - GOLD_AI.JOBS_FROM) * GOLD_AI.JOBS, 0, GOLD_AI.JOBS_MAX);
  p -= jobs * (free ? 1 : GOLD_AI.UNFREE_JOBS);
  p += (c.ideo ? c.ideo.econ : 0) * GOLD_AI.RIGHT;
  return p;
}

// Leaving gold: the parity is abandoned, money is managed, and the currency falls.
function leaveGold(game, c) {
  const E = c.econ;
  const to = GOVS[c.gov] && GOVS[c.gov].elections === 'free' ? 'centralBank' : 'state';
  // enactLaw clears the bill in parliament; a bill on anything but money carries on.
  const bill = c.reform && c.reform.cat !== 'monetary' ? c.reform : null;
  enactLaw(game, c, 'monetary', to);
  c.reform = bill;
  E.leftGold = game.month; E.attack = null; E.parity = null; E.goldFlow = 0;
  chronicle(game, 'leftGold', [c.id], 0.4);
  logNews(game, `${c.name} leaves the gold standard; its currency falls.`, 'econ', [c.id]);
  return { ok: true, msg: 'We have left the gold standard. The currency will fall over the coming months: imports dearer, exports cheaper abroad, and money is ours to manage.' };
}

// Going (back) on gold needs reserves to back the parity, and markets remember a recent exit.
function goldBlocked(game, c) {
  const E = c.econ;
  if (!E || E.reserves == null) return null;
  if (E.leftGold != null && game.month - E.leftGold < 120) return 'We left the gold standard less than ten years ago; no one would believe a new parity yet.';
  if (E.reserves < reserveTarget(c)) return `Going on gold needs reserves to back the parity: at least $${reserveTarget(c).toFixed(1)}B (we hold $${E.reserves.toFixed(1)}B).`;
  return null;
}

function playerLeaveGold(game) {
  const c = game.countries[game.player];
  if (!onGold(c)) return { ok: false, msg: 'We are not on the gold standard.' };
  // Remember the choice, so the Economy tab can show what happened after it (dilemmas.js).
  if (typeof choiceSnapshot === 'function') c.econ.goldChoice = { key: 'leave', month: game.month, then: choiceSnapshot(game, c) };
  return leaveGold(game, c);
}

// Debt service at home comes out of the borrowers' money: the owners' capital, then the state's fund. Where there
// are no private owners, the state fund borrowed it, so the treasury answers for the rest (charged with next
// month's budget, so the state borrows it from real lenders, fiscal.js). Where private owners borrowed, the
// treasury never pays for them (the owner's decision): what they cannot pay at home is not paid (returns what was).
function payAtHome(c, amount) {
  const E = c.econ;
  let k = amount * 1e6;
  const a = Math.min(Math.max(0, E.investPool), k); E.investPool -= a; k -= a;
  const b = Math.min(Math.max(0, E.statePool), k); E.statePool -= b; k -= b;
  if (k > 0 && !ownersAllowed(c)) { E.treasuryAbroad = (E.treasuryAbroad || 0) + k / 1e6 * (E.pl || 1); k = 0; }
  return amount - k / 1e6;
}

// Charged before the budget is financed (sim.js). Reparations go through it too: negative for the receiver.
function chargeTreasuryAbroad(c) {
  const E = c.econ;
  if (!E || !E.treasuryAbroad) return 0;
  const t = E.treasuryAbroad; E.treasuryAbroad = 0;
  c.treasury -= t;
  return t;
}

// A lender's loss on what a nation owed it: the lending banks take their share out of their capital (contagion).
function lenderLoss(game, c, L, loss, why) {
  const bs = bankShareOf(game, L), bankLoss = loss * bs;
  L.econ.bankAbroad = Math.max(0, (L.econ.bankAbroad || 0) - bankLoss);
  if (bankLoss > 0 && L.econ.bankCap != null) {
    L.econ.bankCap = Math.max(0, L.econ.bankCap - bankLoss * 1e6);
    if (bankLoss > L.gdp * 0.002) logNews(game, `${why} costs the banks of ${L.name} $${bankLoss.toFixed(1)}B.`, 'econ', [c.id, L.id]);
    if (isPlayer(game, L)) notify(game, 'Our Banks Lose Abroad', `${why} hits us: our banks lose $${bankLoss.toFixed(1)}B of what they lent; if their capital runs thin, lending at home will freeze.`);
  }
}

// Borrowers who have not paid their interest abroad for a year default on their loans (the owner's decision:
// a default by private borrowers is not the state's). The lenders lose PRIVATE_LOSS of what they lent, their
// banks their share; the state's own credit, its bonds and its relations are untouched.
function privateDefault(game, c) {
  let total = 0;
  for (const k in c.extDebt || {}) {
    const L = game.countries[k], loss = c.extDebt[k] * PAY.PRIVATE_LOSS;
    if (L && L.alive && L.econ) lenderLoss(game, c, L, loss, `The default of borrowers in ${c.name}`);
    c.extDebt[k] -= loss; total += loss;
  }
  c.econ.unpaidSince = null;
  c.econ.privDefaults = (c.econ.privDefaults || 0) + 1;
  if (total > 0) logNews(game, `Borrowers in ${c.name} default on $${total.toFixed(1)}B of loans from abroad; their lenders take the loss.`, 'econ', [c.id, ...Object.keys(c.extDebt || {}).map(Number)]);
  if (isPlayer(game, c) && total > 0) notify(game, 'Our Borrowers Default Abroad', `Firms and owners who borrowed abroad could not pay their interest for a year, because we earned too little foreign currency. They default on $${total.toFixed(1)}B; the lenders lose it. This is their default, not the state's: our bonds and our standing are untouched, but no one abroad lends to our borrowers while their interest goes unpaid.`);
}

// Debts abroad past paying: the lenders take the loss and remember it.
function foreignDefault(game, c) {
  for (const k in c.extDebt) {
    const L = game.countries[k], loss = c.extDebt[k] * 0.5;
    if (L && L.alive && L.econ) {
      lenderLoss(game, c, L, loss, `${c.name}'s default on its foreign debts`);
      addRel(game, c.id, L.id, -20);
    }
    c.extDebt[k] -= loss;
  }
  c.extDefaulted = game.month;
  logNews(game, `${c.name} defaults on its foreign debts; its creditors abroad take heavy losses.`, 'econ', [c.id, ...Object.keys(c.extDebt).map(Number)]);
  if (isPlayer(game, c)) notify(game, 'Default on Foreign Debts', 'We could not pay what we owe abroad. Half of our foreign debt is written off, but lenders and their governments will not forget: no one abroad will lend to us for five years.');
}

// A repayment to one lender: the banks' share back to the banks (as reserves), the rest to the owners.
function repayTo(game, c, k, part) {
  const L = game.countries[k];
  c.extDebt[k] -= part;
  if (!L || !L.econ) return;
  const bs = bankShareOf(game, L), bankPart = part * bs;
  L.econ.bankAbroad = Math.max(0, (L.econ.bankAbroad || 0) - bankPart);
  L.econ.reserves += part; L.econ.investPool += (part - bankPart) * 1e6;
}

// Who we owe and who owes us, for the interface.
function foreignPositions(game, c) {
  const owe = Object.entries(c.extDebt || {}).filter(([, v]) => v > 1e-4).map(([k, v]) => [game.countries[k].name, v]).sort((a, b) => b[1] - a[1]);
  const owed = game.countries.filter(o => o.alive && o.extDebt && o.extDebt[c.id] > 1e-4).map(o => [o.name, o.extDebt[c.id]]).sort((a, b) => b[1] - a[1]);
  return { owe, owed };
}
