'use strict';
// Loans with conditions (ROADMAP "Deeper diplomacy and trade", step 5, with spheres of influence).
//
// A state that lends to another in a payments or debt crisis (approaches.js, the loan plea) can now ask for more
// than interest. Each condition works through something the simulation already has, nothing declared:
//   customs   the borrower's customs revenue is pledged as security: the lender's agents sit in its customs
//             houses. The lender asks a lower rate for it. If the loan is defaulted on, the agents stay and
//             take every month's duties until the debt is paid (a receivership), instead of the loss being
//             written off.
//   open      the lender's goods enter the borrower duty-free while the loan runs: in the pair-by-pair market
//             (embargo.js) its buyers lean toward the lender's sellers by the whole tariff saved, and the
//             borrower's treasury collects no duty on them.
//   tied      part of the loan is not paid in currency but in goods made by the lender's works (steel, tools,
//             arms): the lender's state buys them on its own market over a year (orders for its works and its
//             named firms: contracts.js, the 'loans' line), and they are shipped onto the borrower's market,
//             where the borrower's state takes their worth. The borrower owes it all in foreign currency.
//   austerity the borrower must keep its budget deficit under a ceiling while the loan runs. An AI government
//             keeps to it through its usual rule (the deficit lenders tolerate, fiscal.js deficitRoom); a budget
//             over the ceiling for a year breaks the condition and the whole loan falls due at once.
// The lender chooses which condition to ask for by its own interest (an exporter wants the door open, a nation
// with works to fill wants orders, a wary lender wants the customs, an orthodox one a budget ceiling), and the
// borrower accepts or refuses by its need and its politics: the player decides on a dialog, an AI nation by
// the same weights (rule 6). Great powers also offer such loans unasked to nations in crisis whose allegiance
// they want (bailouts), and the conditions are ties of their own in a power's influence (spheres.js).
//
// Repaid in foreign currency through the reparations ledger (sim.js tickReparations → payLoan): what the
// borrower cannot find in foreign currency falls into arrears on the loan, and a year of arrears is a default.
// The lender then decides (an event, the player's or the AI's): write it off and remember; take the customs
// (by right where they were pledged, by force where its fleet and army far outweigh the borrower's); or cut it
// off from a good it buys there (an embargo). A borrower can also repudiate a loan's conditions: the loan falls
// due at once.
//
// Loan records (game.reparations, loan: true): { id, from (borrower), to (lender), months, amount (monthly, the
//   borrower's money), m (month lent), term (null | 'customs' | 'open' | 'tied' | 'austerity'), w (principal,
//   world money), arr (arrears, world money), arrSince, tied: { left, each } (goods still to deliver, the
//   lender's money), rx (receivership: world money still to collect from the customs), def (month the default
//   awaits the lender's answer), breach (months over the budget ceiling), called }
// Simulation only: DOM-free.

const LOAN_TERMS = {
  RATE: 0.12,          // the total interest on a loan with conditions
  RATE_SECURED: 0.08,  // ... secured on the customs
  TIED: 0.5,           // the share of a tied loan paid in the lender's goods
  TIED_MONTHS: 12,     // ... delivered over a year
  TIED_GOODS: { steel: 0.45, tools: 0.3, arms: 0.25 }, // rails, engines and guns: what a state buys abroad on credit
  CEILING: 0.02,       // the budget deficit allowed under a budget condition, a share of output
  SLACK: 0.01,         // ... and how far over it counts as a breach
  BREACH_MONTHS: 12,   // a year over the ceiling and the loan falls due
  ARREARS_MONTHS: 12,  // a year of arrears is a default
  ARREARS_MIN: 0.002,  // arrears under this share of output are a late payment, not a default in the making
  NO_LEND: 120,        // a lender defaulted on lends nothing more to the defaulter for ten years
  FORCE_RATIO: 2.5,    // a lender seizes the customs by force only with this many times the borrower's strength
  BAIL_CHANCE: 0.25,   // a quarter's chance a great power offers a bailout to a nation in need it wants
  OFFER_GAP: 12,       // a nation hears a bailout offer at most once a year
  REPUDIATE: 0.05,     // a year's chance an AI borrower on bitter terms with its lender repudiates the conditions
  REPUDIATE_REL: -50,
  // Points of influence the conditions in force give the lender (spheres.js), capped at TIE_CAP.
  TIE: { customs: 6, open: 5, tied: 3, austerity: 5, rx: 15 }, TIE_CAP: 20,
};
const LOAN_TERM_KEYS = ['customs', 'open', 'tied', 'austerity'];
const LOAN_TERM_NAMES = {
  customs: 'customs pledged', open: 'duty-free entry for the lender\'s goods', tied: 'half paid in the lender\'s goods',
  austerity: `a budget deficit under ${Math.round(LOAN_TERMS.CEILING * 100)}% of output`,
};

function ltPl(c) { return (c && c.econ && c.econ.pl > 1e-6) ? c.econ.pl : 1; }
function ltGdp(c) { return c.gdpNom || c.gdp || 0; }
function ltLoans(game) { return (game.reparations || []).filter(r => r.loan); }
function loanById(game, id) { return (game.reparations || []).find(r => r.loan && r.id === id) || null; }
// What is still owed on a loan, in world money: the installments to come, the arrears, a receivership's balance.
function loanOwedW(game, r) {
  const B = game.countries[r.from];
  if (r.rx != null) return r.rx;
  return Math.max(0, r.months) * r.amount / ltPl(B) + (r.arr || 0);
}
// Loans a nation owes (as borrower) or is owed (as lender), still running.
function loansOwedBy(game, id) { return ltLoans(game).filter(r => r.from === id && loanOwedW(game, r) > 1e-9); }
function loansOwedTo(game, id) { return ltLoans(game).filter(r => r.to === id && loanOwedW(game, r) > 1e-9); }

// The budget deficit, a share of output a year (as the AI's bond-market rule reads it, sim.js aiPolicy).
function ltDeficit(c) { return c.budget ? annualize(-c.budget.net) / Math.max(1e-6, ltGdp(c)) : 0; }

// ------------------------------------------------------------------ the open door (embargo.js reads it)
// Pairs 'buyer:seller' whose tariff is waived: the borrower's on the lender's goods, while an 'open' loan runs.
function openDoorPairs(game) {
  const out = new Set();
  for (const r of game.reparations || []) {
    if (!r.loan || r.term !== 'open' || r.rx != null || !(r.months > 0)) continue;
    const B = game.countries[r.from], L = game.countries[r.to];
    if (B && B.alive && L && L.alive) out.add(r.from + ':' + r.to);
  }
  return out;
}

// ------------------------------------------------------------------ what the lender wants
// How much the borrower's state still owes or risks: a crisis, arrears, a past default, debts abroad.
function loanRisk(game, B) {
  const D = B.debt || {}, E = B.econ || {};
  const past = ltLoans(game).some(r => r.from === B.id && (r.rx != null || r.def != null)) || (D.fxDefaulted != null && game.month - D.fxDefaulted < 120) || (D.defaulted > 0);
  return (D.crisis > 0 ? 0.5 : 0) + (D.fxArrears > 0 ? 0.3 : 0) + (E.payCrisis ? 0.3 : 0) + (past ? 0.4 : 0)
    + clamp((typeof extDebtOf === 'function' ? extDebtOf(B) : 0) / Math.max(0.01, B.gdp), 0, 1) * 0.5;
}
// The share of the lender's output it sells abroad of the tied goods (works with orders to spare), a month.
function tiedSurplus(L) {
  const E = L.econ;
  if (!E || !E.exports) return 0;
  let v = 0;
  for (const g in tiedGoods()) v += Math.max(0, E.exports[g] || 0) * ((E.prices && E.prices[g]) || GOODS[g].base);
  return v / 1e6 / Math.max(1e-9, monthlyOf(L.gdpNom || L.gdp));
}
function tiedGoods() {
  const out = {}, T = LOAN_TERMS.TIED_GOODS;
  let s = 0;
  for (const g in T) if (GOODS[g]) { out[g] = T[g]; s += T[g]; }
  // Arms in stages (arsenal.js), where arms are several goods: the arms share spread over them.
  if (!GOODS.arms && typeof ARMS_GOODS !== 'undefined') for (const g of ARMS_GOODS) if (GOODS[g]) { out[g] = T.arms / ARMS_GOODS.length; s += out[g]; }
  for (const g in out) out[g] /= s || 1;
  return out;
}
// The lender's exports as a share of its output (what an open door is worth to its sellers).
function exportReach(game, L) {
  const E = L.econ;
  if (!E || !E.exports) return 0;
  const P = game.worldMarket && game.worldMarket.prices || {};
  let v = 0;
  for (const g in E.exports) v += Math.max(0, E.exports[g] || 0) * (P[g] || (GOODS[g] && GOODS[g].base) || 0);
  return v / 1e6 / Math.max(1e-9, monthlyOf(L.gdp));
}
// Whether the lender can ask this condition of this borrower at all.
function loanTermOpen(game, L, B, term) {
  if (!L || !B || !L.econ || !B.econ) return false;
  if (term === 'customs') return (B.econ.tariffRev || 0) > 0 && !ltLoans(game).some(r => r.from === B.id && r.to === L.id && r.term === 'customs' && loanOwedW(game, r) > 0);
  if (term === 'open') return (B.policy.tariff || 0) > 0.01 && !ltLoans(game).some(r => r.from === B.id && r.to === L.id && r.term === 'open' && r.months > 0);
  if (term === 'tied') return tiedSurplus(L) > 0.0005;
  if (term === 'austerity') return ltDeficit(B) > LOAN_TERMS.CEILING;
  return false;
}
// The lender's wish to ask this condition (an option's AI weight, approaches.js), by its own interest.
function loanTermWish(game, L, B, term) {
  if (!loanTermOpen(game, L, B, term)) return 0;
  const gp = typeof isGreatPower === 'function' && isGreatPower(game, L.id) ? 0.3 : 0;
  if (term === 'customs') return 0.1 + loanRisk(game, B) * 0.6 + gp;
  if (term === 'open') return 0.1 + Math.min(1, exportReach(game, L) * 3) * 0.6 + (B.policy.tariff || 0) + gp;
  if (term === 'tied') return 0.1 + Math.min(0.8, tiedSurplus(L) * 40) + gp * 0.5;
  if (term === 'austerity') return 0.1 + Math.max(0, econLean(L)) * 0.6 + Math.min(0.4, (ltDeficit(B) - LOAN_TERMS.CEILING) * 6) + gp * 0.5;
  return 0;
}
// How badly the borrower needs the money.
function loanNeed(B) {
  const D = B.debt || {}, E = B.econ || {};
  if (D.crisis > 0 || D.fxArrears > 0) return 1;
  if (E.payCrisis) return 0.7;
  if (E.reserves != null && E.avgBill > 0 && E.reserves < reserveTarget(B) * 0.25) return 0.4;
  return 0.15;
}
// What a condition costs the borrower's government, by its politics: officials from abroad in the customs houses
// offend a proud or authoritarian state, an open door the makers it protects, a budget ceiling the left and the
// jobless, goods instead of currency a nation short of currency.
function loanTermCost(game, B, term) {
  if (term === 'customs') return 0.3 + Math.max(0, (B.ideo && B.ideo.auth) || 0) * 0.4 + (ltLoans(game).some(r => r.from === B.id && r.rx != null) ? 0.3 : 0);
  if (term === 'open') return 0.15 + (B.policy.tariff || 0) * 1.5;
  if (term === 'tied') return 0.15 + (B.econ && B.econ.payCrisis ? 0.25 : 0);
  if (term === 'austerity') return 0.2 + Math.max(0, -econLean(B)) * 0.6 + Math.max(0, ((B.econ && B.econ.unemployment) || 0) - 0.04) * 4;
  return 0;
}

// ------------------------------------------------------------------ lending
// The money paid out now (the lender's money): what the lender can spare (approaches.js apLoanAmount). A tied loan
// pays out only the share in currency now; the rest is delivered in goods over a year.
function makeLoan(game, L, B, rate, term, amtWanted) {
  const amt = Math.min(amtWanted == null ? Infinity : amtWanted, apLoanAmount(L));
  if (!(amt > 0)) return 0;
  const tiedPart = term === 'tied' ? amt * LOAN_TERMS.TIED : 0;
  const world = apTransfer(game, L, B, amt - tiedPart) + tiedPart / ltPl(L);
  if (!(world > 0)) return 0;
  L.lentAt = game.month;
  const st = (game.stats = game.stats || {});
  const r = { id: (st.loanSeq = (st.loanSeq || 0) + 1), from: B.id, to: L.id, months: APPROACH.LOAN_MONTHS, amount: world * ltPl(B) * (1 + rate) / APPROACH.LOAN_MONTHS, loan: true, m: game.month, w: +world.toPrecision(6) };
  if (term) r.term = term;
  if (tiedPart > 0) r.tied = { left: tiedPart, each: tiedPart / LOAN_TERMS.TIED_MONTHS };
  (game.reparations = game.reparations || []).push(r);
  if (term) {
    const lt = st.loanTerms = st.loanTerms || {};
    lt[term] = (lt[term] || 0) + 1;
  }
  return amt;
}

// The lender offers a loan on a condition: the borrower decides (the player on a dialog, an AI by its weights).
// Returns the words for the lender's side.
function offerLoanTerms(game, L, B, term, bail) {
  const amt = apLoanAmount(L);
  if (!(amt > 0) || !loanTermOpen(game, L, B, term)) return '';
  const ev = eventById('loanTerms');
  const ctx = { from: L.id, term, amt, rate: term === 'customs' ? LOAN_TERMS.RATE_SECURED : LOAN_TERMS.RATE, bail: !!bail, _setup: true };
  const st = (game.stats = game.stats || {}).loanOffers = game.stats.loanOffers || {};
  st[term] = (st[term] || 0) + 1;
  if (B.id === game.player) {
    presentEvent(game, B, ev, ctx);
    return `Our terms are put to them: ${LOAN_TERM_NAMES[term]}.`;
  }
  const n0 = (game.reparations || []).length;
  aiCrisis(game, B, ev, ctx);
  const took = (game.reparations || []).slice(n0).some(r => r.loan && r.from === B.id && r.to === L.id);
  return took ? `They accept: ${LOAN_TERM_NAMES[term]}. We lend ${fmtMoney(amt)}.` : 'They refuse our terms, and borrow elsewhere if they can.';
}

// ------------------------------------------------------------------ repayment (sim.js tickReparations)
// One month of a loan: the installment and any arrears, in foreign currency the borrower's state has or can buy
// (payments.js statePaysFx); what it cannot find stays in arrears. A receivership takes the month's customs duties.
// Returns false once the loan is done with.
function payLoan(game, r, A, B) {
  const EA = A.econ, EB = B.econ;
  if (!EA || !EB || EA.reserves == null || EB.reserves == null) return null; // the ledger's own path
  if (r.def != null) return true; // a default awaits the lender's answer: nothing is paid meanwhile
  const plA = ltPl(A), plB = ltPl(B);
  let want;
  if (r.rx != null) want = Math.min(r.rx, Math.max(0, perStep(EA.tariffRev || 0)));
  else want = (r.months > 0 ? perStep(r.amount) / plA : 0) + (r.arr || 0);
  const paid = want > 0 ? statePaysFx(A, want) : 0;
  if (paid > 0) {
    EB.stateFx = (EB.stateFx || 0) + paid;
    EA.treasuryAbroad = (EA.treasuryAbroad || 0) + paid * plA;
    EB.treasuryAbroad = (EB.treasuryAbroad || 0) - paid * plB;
  }
  if (r.rx != null) {
    r.rx = Math.max(0, r.rx - paid);
    if (r.rx <= 1e-6) {
      logNews(game, `The ${B.adj || B.name} agents hand back the customs houses of ${A.name}: the debt is paid.`, 'diplo', [A.id, B.id]);
      if (A.id === game.player) toastPlayer(game, `Our customs are ours again: ${B.name}'s receivership has collected what we owed.`, 'good');
      return false;
    }
    return true;
  }
  if (r.months > 0) r.months = countdown(r.months);
  r.arr = Math.max(0, want - paid);
  // Arrears paid down to a late payment's size stop the count toward a default.
  if (r.arr > LOAN_TERMS.ARREARS_MIN * A.gdp) { if (r.arrSince == null) r.arrSince = game.month; }
  else r.arrSince = null;
  if (r.arrSince != null && game.month - r.arrSince >= LOAN_TERMS.ARREARS_MONTHS) loanDefaulted(game, r, A, B);
  return r.months > 0 || r.arr > 1e-9 || r.def != null || r.rx != null;
}

// A year in arrears: the borrower defaults on the loan, and the lender decides what to do about it.
function loanDefaulted(game, r, A, B) {
  r.def = game.month;
  r.arrSince = null;
  (game.stats = game.stats || {}).loanDefaults = (game.stats.loanDefaults || 0) + 1;
  addRel(game, A.id, B.id, -25);
  (A.loanBan = A.loanBan || {})[B.id] = game.month;
  if (typeof chronicle === 'function') chronicle(game, 'loanDefault', [A.id, B.id], 0.6, { loan: r.id });
  logNews(game, `${A.name} defaults on the loan it owes ${B.name} (${fmtMoney(loanOwedW(game, r) * ltPl(A))}).`, 'econ', [A.id, B.id]);
  if (A.id === game.player) notify(game, 'We Default on a Loan', `For a year we could not find the foreign currency for the loan ${formalName(B)} made us. We are in default: ${B.name} lends us nothing for ten years, and decides now what to do about it${r.term === 'customs' ? ': our customs were pledged to it' : ''}.`);
  const ev = eventById('loanDefault'), ctx = { from: A.id, loan: r.id, _setup: true };
  if (B.id === game.player) presentEvent(game, B, ev, ctx);
  else aiCrisis(game, B, ev, ctx);
}

// The lender takes the customs: by right where they were pledged, by force otherwise.
function startReceivership(game, r, force) {
  const A = game.countries[r.from], B = game.countries[r.to];
  r.rx = loanOwedW(game, Object.assign({}, r, { rx: null }));
  r.months = 0; r.arr = 0; r.def = null; r.arrSince = null; r.tied = null;
  if (force) r.force = 1;
  (game.stats = game.stats || {}).receiverships = (game.stats.receiverships || 0) + 1;
  if (typeof chronicle === 'function') chronicle(game, 'receivership', [B.id, A.id], force ? 0.8 : 0.5);
  if (force) { addRel(game, A.id, B.id, -30); if (typeof addInfamy === 'function') addInfamy(game, B.id, 3, 'seized customs'); }
  logNews(game, force
    ? `${B.name}'s warships put into the harbours of ${A.name} and its agents seize the customs houses until the defaulted loan is paid.`
    : `Agents of ${B.name} take over the customs of ${A.name}, pledged against the loan it defaulted on, until the debt is paid.`, 'diplo', [A.id, B.id]);
  if (A.id === game.player) notify(game, force ? 'Our Customs Seized' : 'A Receivership Over Our Customs', `${formalName(B)} ${force ? 'has sent its warships and seized our customs houses' : 'has put its agents in charge of our customs, as the loan allowed'}. Every month's duties go to ${B.name} until ${fmtMoney(r.rx * ltPl(A))} is paid; the treasury must do without them.`);
}

// ------------------------------------------------------------------ the month
function tickLoanTerms(game) {
  const ceil = {};
  for (const r of game.reparations || []) {
    if (!r.loan) continue;
    const A = game.countries[r.from], B = game.countries[r.to];
    if (!A || !A.alive || !B || !B.alive) continue;
    // Goods for a tied loan: bought on the lender's market (its works' orders), shipped onto the borrower's.
    if (r.tied && r.tied.left > 1e-9 && r.def == null && r.rx == null) deliverTied(game, r, A, B);
    // A budget condition: the ceiling in force, and a year over it breaks it.
    if (r.term === 'austerity' && r.months > 0 && r.def == null && r.rx == null && !r.called) {
      ceil[A.id] = LOAN_TERMS.CEILING;
      if (ltDeficit(A) > LOAN_TERMS.CEILING + LOAN_TERMS.SLACK) {
        r.breach = (r.breach || 0) + TIME.STEP_MONTHS;
        if (A.id === game.player && r.breach === 6) notify(game, 'Our Lender Warns Us', `For six months our budget deficit has run over the ${Math.round(LOAN_TERMS.CEILING * 100)}% of output our loan from ${formalName(B)} allows (now ${(ltDeficit(A) * 100).toFixed(1)}%). Six more and the whole loan falls due at once.`);
        if (r.breach >= LOAN_TERMS.BREACH_MONTHS) callLoan(game, r, 'the budget ceiling was broken for a year');
      } else r.breach = 0;
    }
  }
  for (const c of game.countries) if (c.alive) { if (ceil[c.id] != null) c.loanCap = ceil[c.id]; else if (c.loanCap != null) c.loanCap = null; }
  aiRepudiate(game);
  if (game.month % 3 === 0) tickBailouts(game);
}

function deliverTied(game, r, A, B) {
  const EA = A.econ, EB = B.econ, v = Math.min(r.tied.left, perStep(r.tied.each));
  if (!EA || !EB || !(v > 0)) return;
  const T = tiedGoods();
  let cost = 0, worth = 0;
  for (const g in T) {
    const pB = (EB.prices && EB.prices[g]) || GOODS[g].base, pA = (EA.prices && EA.prices[g]) || GOODS[g].base;
    const q = v * 1e6 * T[g] / pB;
    EB.loanBuy = EB.loanBuy || {}; EB.loanBuy[g] = (EB.loanBuy[g] || 0) + rateOf(q * pB);
    cost += q * pB;
    EA.aidIn = EA.aidIn || {}; EA.aidIn[g] = (EA.aidIn[g] || 0) + rateOf(q);
    worth += q * pA;
  }
  adjustTreasury(game, B, -cost / 1e6);
  adjustTreasury(game, A, worth / 1e6);
  r.tied.left -= v;
  if (r.tied.left <= 1e-9) r.tied = null;
}

// The loan falls due at once: every installment still to come joins the arrears.
function callLoan(game, r, why) {
  const A = game.countries[r.from], B = game.countries[r.to];
  if (!A || !B || r.rx != null || r.def != null) return false;
  r.arr = (r.arr || 0) + Math.max(0, r.months) * r.amount / ltPl(A);
  r.months = 0; r.called = 1; r.breach = 0;
  if (r.arrSince == null) r.arrSince = game.month;
  (game.stats = game.stats || {}).loansCalled = (game.stats.loansCalled || 0) + 1;
  logNews(game, `${B.name} calls in its loan to ${A.name}: ${why}.`, 'econ', [A.id, B.id]);
  if (A.id === game.player) notify(game, 'Our Loan Is Called In', `${formalName(B)} calls in its loan: ${why}. All ${fmtMoney(r.arr * ltPl(A))} is due now in foreign currency; a year unpaid is a default.`);
  else if (B.id === game.player) toastPlayer(game, `We call in our loan to ${A.name}: ${why}.`, 'info');
  return true;
}

// A borrower throws off a loan's conditions: the loan falls due at once (the player's action, and the AI's).
function repudiateTerms(game, A, B) {
  const rs = ltLoans(game).filter(r => r.from === A.id && r.to === B.id && r.term && r.months > 0 && r.def == null && r.rx == null);
  if (!rs.length) return 0;
  for (const r of rs) callLoan(game, r, `${A.name} repudiated its conditions`);
  addRel(game, A.id, B.id, -15);
  if (typeof chronicle === 'function') chronicle(game, 'treatyBroken', [A.id, B.id], 0.4, { loan: 1 });
  (game.stats = game.stats || {}).repudiations = (game.stats.repudiations || 0) + 1;
  return rs.length;
}
function aiRepudiate(game) {
  const seen = new Set();
  for (const r of game.reparations || []) {
    if (!r.loan || !r.term || !(r.months > 0) || r.def != null || r.rx != null || r.from === game.player) continue;
    const key = r.from + ':' + r.to;
    if (seen.has(key)) continue;
    seen.add(key);
    const A = game.countries[r.from], B = game.countries[r.to];
    if (!A || !A.alive || !B || !B.alive || relation(game, A.id, B.id) > LOAN_TERMS.REPUDIATE_REL) continue;
    if (game.rng.chance(perYear(LOAN_TERMS.REPUDIATE) * (1 + Math.max(0, (A.ideo && A.ideo.auth) || 0)))) repudiateTerms(game, A, B);
  }
}

// ------------------------------------------------------------------ bailouts offered unasked
// Each quarter, a great power with currency to spare may offer a nation in need a loan on its terms, where it wants
// that nation's allegiance: a nation in no sphere, in its own, or in a rival's where its own hold is not far behind.
function tickBailouts(game) {
  const gps = typeof greatPowers === 'function' ? greatPowers(game) : [];
  if (!gps.length) return;
  for (const B of game.countries) {
    if (!B.alive || B.overlord != null || !APPROACH_NEEDS.loanPlea(game, B)) continue;
    if (B.bailOffered != null && game.month - B.bailOffered < LOAN_TERMS.OFFER_GAP) continue;
    if (!game.rng.chance(LOAN_TERMS.BAIL_CHANCE)) continue;
    const patron = typeof spherePatron === 'function' ? spherePatron(game, B.id) : null;
    const pInf = patron != null && typeof influenceOf === 'function' ? influenceOf(game, patron, B).total : 0;
    const cands = [];
    for (const id of gps) {
      const L = game.countries[id];
      if (!L || !L.alive || L.id === B.id || L.id === game.player || atWarWith(game, L.id, B.id)) continue;
      if (!(APPROACH_TARGETS.loanPlea(game, B, L) > 0)) continue;
      const mine = typeof influenceOf === 'function' ? influenceOf(game, L, B).total : 0;
      if (patron != null && patron !== L.id && mine < pInf * 0.5) continue;
      let best = null, bw = 0;
      for (const t of LOAN_TERM_KEYS) { const w = loanTermWish(game, L, B, t); if (w > bw) { bw = w; best = t; } }
      if (best) cands.push({ L, term: best, w: bw * (patron === L.id ? 1.5 : 1) });
    }
    if (!cands.length) continue;
    const pick = game.rng.weighted(cands, x => x.w);
    B.bailOffered = game.month;
    (game.stats = game.stats || {}).bailouts = (game.stats.bailouts || 0) + 1;
    offerLoanTerms(game, pick.L, B, pick.term, true);
  }
}

// ------------------------------------------------------------------ for spheres.js and the interface
// The ties a lender's conditions give it over a borrower, in influence points (spheres.js 'terms' part).
function loanTermsTie(game, P, C) {
  let pts = 0;
  for (const r of game.reparations || []) {
    if (!r.loan || r.from !== C.id || r.to !== P.id) continue;
    if (r.rx != null) pts += LOAN_TERMS.TIE.rx;
    else if (r.term && (r.months > 0 || (r.tied && r.tied.left > 0))) pts += LOAN_TERMS.TIE[r.term] || 0;
  }
  return Math.min(LOAN_TERMS.TIE_CAP, pts);
}
// One loan in words, for the Economy and Diplomacy pages.
function loanLine(game, r, side) {
  const A = game.countries[r.from], B = game.countries[r.to], who = side === 'owe' ? B : A;
  const owed = loanOwedW(game, r) * ltPl(side === 'owe' ? A : B);
  const bits = [];
  if (r.rx != null) bits.push(`receivership over ${side === 'owe' ? 'our' : 'their'} customs`);
  else if (r.term) bits.push(side === 'owed' && r.term === 'open' ? 'our goods enter duty-free' : side === 'owed' && r.term === 'tied' ? 'half paid in our goods' : LOAN_TERM_NAMES[r.term]);
  if (r.tied && r.tied.left > 0) bits.push(`${fmtMoney(r.tied.left)} of goods still to ship`);
  if (r.term === 'austerity' && r.breach > 0) bits.push(`${Math.round(r.breach)} of ${LOAN_TERMS.BREACH_MONTHS} months over the ceiling`);
  if (r.arr > 0) bits.push(`in arrears ${fmtMoney(r.arr * ltPl(A))}${r.arrSince != null ? ` for ${game.month - r.arrSince} months` : ''}`);
  if (r.called) bits.push('called in');
  if (r.def != null) bits.push('in default');
  return { who: who ? who.name : '?', id: who ? who.id : null, owed, terms: bits.join(' · ') || 'no conditions', months: r.months, r };
}

// ------------------------------------------------------------------ the events
EVENTS.push(
  {
    // A lender offers a loan on a condition; the nation in need decides (c: the borrower, ctx.from: the lender).
    id: 'loanTerms', approach: true, triggered: true, kind: 'expression', title: 'A Loan, on Conditions', weight: 1,
    cond: (game, c, ctx) => !!apFrom(game, ctx) && !!ctx.term,
    setup: (game, c, ctx) => {
      if (ctx && ctx.from != null && ctx.term) return {};
      // For the events audit: the richest nation with currency to spare, and the condition it would most want.
      const L = game.countries.filter(x => x.alive && x.id !== c.id && apLoanAmount(x) > 0).sort((x, y) => ltGdp(y) - ltGdp(x))[0];
      if (!L) return { from: null };
      let term = null, bw = 0;
      for (const t of LOAN_TERM_KEYS) { const w = loanTermWish(game, L, c, t) || (loanTermOpen(game, L, c, t) ? 0.01 : 0); if (w > bw) { bw = w; term = t; } }
      return { from: L.id, term: term || 'tied', amt: apLoanAmount(L), rate: LOAN_TERMS.RATE };
    },
    speaker: apLeader,
    text: (game, c, ctx) => {
      const L = apFrom(game, ctx), t = ctx.term;
      const why = {
        customs: 'Our customs duties would be pledged as security: their agents would sit in our customs houses, and if we ever default they keep every month\'s duties until the debt is paid. In return they ask less interest.',
        open: 'Their goods would enter our ports free of duty while the loan runs: our treasury loses those duties, our makers face their goods at a lower price, and our buyers turn to their sellers.',
        tied: `Half of it would come not in currency but in their steel, tools and arms, shipped over a year from their works; we owe it all in foreign currency.`,
        austerity: `We would have to hold our budget deficit under ${Math.round(LOAN_TERMS.CEILING * 100)}% of output while the loan runs (it is ${(ltDeficit(c) * 100).toFixed(1)}% now). A year over that and the whole loan falls due at once.`,
      }[t] || '';
      return `${ctx.bail ? `Seeing our troubles, the ${apName(game, ctx.from)} offers` : `The ${apName(game, ctx.from)} answers our plea: it offers`} a loan of ${fmtMoney(ctx.amt || 0)} in hard currency, repaid with ${Math.round((ctx.rate || LOAN_TERMS.RATE) * 100)}% over five years, on one condition. ${why}${L && typeof spherePatron === 'function' && spherePatron(game, c.id) != null && spherePatron(game, c.id) !== L.id ? ` Our patron, the ${apName(game, spherePatron(game, c.id))}, will not like it.` : ''}`;
    },
    options: [
      { label: 'Accept their conditions', fx: { business: 2, legitimacy: -1 },
        ai: (game, c, ctx) => Math.max(0.05, 0.6 + loanNeed(c) - loanTermCost(game, c, ctx.term) + relation(game, c.id, ctx.from) / 200),
        run: (game, c, ctx) => {
          const L = apFrom(game, ctx); if (!L) return '';
          if (!loanTermOpen(game, L, c, ctx.term)) return 'The offer has lapsed.';
          const a = makeLoan(game, L, c, ctx.rate || LOAN_TERMS.RATE, ctx.term, ctx.amt);
          if (!(a > 0)) return `${L.name} no longer has the currency to lend.`;
          addRel(game, c.id, L.id, 6);
          if (typeof chronicle === 'function') chronicle(game, 'loan', [L.id, c.id], 0.25, { term: ctx.term });
          return `We borrow ${fmtMoney(a)} from ${L.name}, on condition of ${LOAN_TERM_NAMES[ctx.term]}.`;
        } },
      { label: 'Refuse: we will not be bound', fx: { legitimacy: 1 },
        ai: () => 0.5,
        run: (game, c, ctx) => { if (ctx.from == null) return ''; addRel(game, c.id, ctx.from, -3); return 'We refuse their conditions.'; } },
    ],
  },
  {
    // A borrower has defaulted on a loan (c: the lender, ctx.from: the defaulter).
    id: 'loanDefault', approach: true, triggered: true, kind: 'expression', title: 'They Default on Our Loan', weight: 1,
    cond: (game, c, ctx) => !!apFrom(game, ctx) && !!loanById(game, ctx.loan),
    setup: (game, c, ctx) => {
      if (ctx && ctx.loan != null) return {};
      // For the events audit: a loan to the poorest nation, staged in default.
      const A = game.countries.filter(x => x.alive && x.id !== c.id && x.econ).sort((x, y) => ltGdp(x) - ltGdp(y))[0];
      if (!A || !(apLoanAmount(c) > 0)) return { from: null };
      makeLoan(game, c, A, LOAN_TERMS.RATE_SECURED, (A.econ.tariffRev || 0) > 0 ? 'customs' : null);
      const r = (game.reparations || []).filter(x => x.loan && x.from === A.id && x.to === c.id).pop();
      if (!r) return { from: null };
      r.def = game.month;
      return { from: A.id, loan: r.id };
    },
    speaker: apLeader,
    text: (game, c, ctx) => {
      const r = loanById(game, ctx.loan), A = apFrom(game, ctx);
      const owed = r && A ? loanOwedW(game, r) * ltPl(c) : 0;
      return `The ${apName(game, ctx.from)} has paid nothing on our loan for a year and is in default, owing us ${fmtMoney(owed)}. ${r && r.term === 'customs' ? 'Its customs were pledged to us: our agents can take them over and collect every month\'s duties until the debt is paid.' : 'Nothing was pledged. Our bankers ask what we mean to do.'}`;
    },
    options: [
      { label: 'Write it off, and remember', fx: { business: -2 },
        ai: (game, c, ctx) => 0.4 + Math.max(0, relation(game, c.id, ctx.from)) / 80,
        run: (game, c, ctx) => { const r = loanById(game, ctx.loan); if (r) { r.def = null; r.months = 0; r.arr = 0; r.tied = null; r.gone = 1; } return 'We write it off. They will find no lenders here for ten years.'; } },
      { label: 'Take over their customs, as pledged', fx: { business: 2 },
        cond: (game, c, ctx) => { const r = loanById(game, ctx.loan); return !!r && r.term === 'customs'; },
        ai: () => 2,
        run: (game, c, ctx) => { const r = loanById(game, ctx.loan); if (!r) return ''; startReceivership(game, r, false); return `Our agents take over their customs until ${fmtMoney(r.rx * ltPl(c))} is collected.`; } },
      { label: 'Send warships to seize their customs', fx: { military: 3, intelligentsia: -2 },
        cond: (game, c, ctx) => { const r = loanById(game, ctx.loan), A = apFrom(game, ctx); return !!r && !!A && r.term !== 'customs' && !atWarWith(game, c.id, A.id) && strength(c) >= LOAN_TERMS.FORCE_RATIO * strength(A) && (typeof seaPower !== 'function' || seaPower(game, c) > 0); },
        ai: (game, c) => 0.2 + (typeof isGreatPower === 'function' && isGreatPower(game, c.id) ? 0.4 : 0) + Math.max(0, (GOVS[c.gov].aggression || 0)) * 0.5,
        run: (game, c, ctx) => { const r = loanById(game, ctx.loan); if (!r) return ''; startReceivership(game, r, true); return `Our warships put into their harbours and our agents seize the customs houses until ${fmtMoney(r.rx * ltPl(c))} is collected. The world takes note (infamy +3).`; } },
      { label: 'Cut them off from our goods', fx: { business: -1 },
        cond: (game, c, ctx) => !!apFrom(game, ctx) && typeof declareEmbargo === 'function' && !!defaultEmbargoGood(game, c, apFrom(game, ctx)),
        ai: (game, c, ctx) => 0.2 + Math.max(0, -relation(game, c.id, ctx.from)) / 80,
        run: (game, c, ctx) => {
          const A = apFrom(game, ctx), r = loanById(game, ctx.loan), g = A && defaultEmbargoGood(game, c, A);
          if (r) { r.def = null; r.months = 0; r.arr = 0; r.tied = null; r.gone = 1; }
          if (!A || !g) return '';
          declareEmbargo(game, c, A, g, 'sell');
          return `We write off the loan and stop selling them ${GOODS[g].name.toLowerCase()}.`;
        } },
    ],
  },
);
// The good a defaulter buys most from its lender (for an embargo), or null.
function defaultEmbargoGood(game, L, A) {
  if (typeof flowValue !== 'function') return null;
  let best = null, bv = 0;
  for (const g of GOOD_KEYS) {
    if (LOCAL_GOODS[g] || (typeof findEmbargo === 'function' && findEmbargo(game, L.id, A.id, g, 'sell'))) continue;
    const v = flowValue(game, L.id, A.id, g);
    if (v > bv) { bv = v; best = g; }
  }
  return best;
}

// The player throws off a lender's conditions (a Diplomacy action; the AI does the same in aiRepudiate).
DIPLO_ACTIONS.push({
  id: 'repudiateTerms', name: 'Repudiate the Loan\'s Conditions', scope: 'diplo',
  desc: 'Throw off the conditions of the loans this nation made us (customs agents, the open door, orders for its works, a budget ceiling). The loans fall due at once: everything still owed must be found in foreign currency within a year, or we are in default and they decide what to do about it.',
  targetKey: t => t && t.id,
  check: (game, c, t) => (!t || !ltLoans(game).some(r => r.from === c.id && r.to === t.id && r.term && r.months > 0 && r.def == null && r.rx == null) ? 'hidden' : null),
  run: (game, c, t) => { const n = repudiateTerms(game, c, t); return n ? `We repudiate the conditions: ${t.name} calls in its loan${n > 1 ? 's' : ''}.` : 'Nothing to repudiate.'; },
});
