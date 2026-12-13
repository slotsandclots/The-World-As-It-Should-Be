'use strict';
// Who wins, who loses (ROADMAP, "Political economy", step 1; first pass: law reforms).
//
// Before a reform is proposed, the player sees how each interest group would
// take it, from the simulation's own rules:
// - at once: the jump in loyalty when the law passes (enactLaw, 0.6 of its preference);
// - in time: how far the group's loyalty target moves (tickCountry: the law's full
//   preference through lawFx, plus any change in its unmet-demand penalty), so
//   loyalty drifts there over the following months;
// - its clout, and whether the change pushes it under the line where the state is
//   warned that the group is disloyal (alerts.js), or brings it back over;
// - the change in support at once, through both terms of the support meter that
//   read interest groups (the power base and clout-weighted loyalty, sim.js).
// Read-only: it changes nothing.
//
// Taxes, spending and tariffs (policyWinners): a slider moves no loyalty at once; it
// moves each group's loyalty target (interestTargets, sim.js, the same function the
// monthly tick uses), and loyalty drifts there over the following months.

const WINNERS = {
  REACTION: 0.6,  // the share of a group's preference that moves its loyalty when the law passes (enactLaw)
  HOSTILE: 25,    // below this loyalty the state is warned that a group is disloyal (alerts.js)
  DRIFT: 0.07,    // the share of the gap to its target that a group's loyalty closes each month (tickCountry)
};

// A group's unmet-demand penalty under a set of laws (as tickCountry computes it).
function winnersUnmet(c, f) {
  const d = interestDemand(c, f);
  return d ? -Math.min(6, lawPreference(c, d.cat, d.opt, f) * 0.35) : 0;
}

// One line per interest group with a stake in the change, the biggest stakes first.
function lawWinners(game, c, cat, opt, clout) {
  if (!c || !c.laws || c.laws[cat] === opt) return { groups: [], support: 0 };
  clout = clout || interestClout(c);
  const passed = Object.assign({}, c, { laws: Object.assign({}, c.laws, { [cat]: opt }) });
  const groups = [], afterF = Object.assign({}, c.factions);
  for (const f of FACTION_KEYS) {
    const pref = lawPreference(c, cat, opt, f);
    const now = c.factions[f] == null ? 50 : c.factions[f];
    // The target moves by the law's full preference, and by any change in the unmet demand.
    const shift = pref + winnersUnmet(passed, f) - winnersUnmet(c, f);
    const after = clamp(now + pref * WINNERS.REACTION, 0, 100);
    afterF[f] = after;
    const delta = after - now;
    if (Math.abs(delta) < 0.05 && Math.abs(shift) < 0.05) continue;
    const later = clamp(now + shift, 0, 100);
    groups.push({
      key: f, name: FACTIONS[f].name, icon: FACTIONS[f].icon,
      pref, delta, shift, now, after, later, clout: clout[f] || 0,
      // A loss that pushes a group under the line where the state is warned, or a gain that brings it back.
      turns: now >= WINNERS.HOSTILE && Math.min(after, later) < WINNERS.HOSTILE ? 'against'
        : now < WINNERS.HOSTILE && Math.min(after, later) >= WINNERS.HOSTILE ? 'back' : null,
      weight: Math.max(Math.abs(delta), Math.abs(later - now)) * (clout[f] || 0),
    });
  }
  groups.sort((a, b) => b.weight - a.weight);
  // The change in support at once, as the support meter weighs interest groups (sim.js):
  // (0.38 · (1 − approval weight) · power-base loyalty + 0.2 · clout-weighted loyalty) / 0.58.
  const support = winnersMeter(c, afterF, clout) - winnersMeter(c, c.factions, clout);
  return { groups, support };
}

// The support meter as it weighs interest groups (sim.js): the power base and clout-weighted loyalty.
function winnersMeter(c, factions, clout) {
  const g = GOVS[c.gov], aw = g.approvalWeight, x = Object.assign({}, c, { factions });
  let s = 0, w = 0;
  for (const f of FACTION_KEYS) { s += factions[f] * (clout[f] || 0); w += clout[f] || 0; }
  return (0.38 * (1 - aw) * weightedLoyalty(x, g.base) + 0.2 * (w ? s / w : avgLoyalty(x))) / 0.58;
}

// Who gains, who loses from a change of policy (taxes, spending, tariffs, money growth):
// each interest group's loyalty target under the policy `from` (as the month began) and
// under `to` (as the sliders stand), everything else as it is now. Loyalty does not jump:
// it drifts toward the new target, closing 7% of the gap a month. The support change is
// the one the support meter would see once loyalties have settled on the new targets.
function policyWinners(game, c, from, to, clout) {
  if (!c || !c.econ || !from || !to) return { groups: [], support: 0, changed: [] };
  const changed = Object.keys(to).filter(k => typeof to[k] === 'number' && Math.abs((to[k] || 0) - (from[k] || 0)) > 1e-9);
  if (!changed.length) return { groups: [], support: 0, changed };
  clout = clout || interestClout(c);
  const A = interestTargets(game, c, from).target, B = interestTargets(game, c, to).target;
  const groups = [];
  for (const f of FACTION_KEYS) {
    const shift = B[f] - A[f];
    if (Math.abs(shift) < 0.05) continue;
    const now = c.factions[f] == null ? 50 : c.factions[f];
    // Where loyalty would be in six months: the gap to the target shrinks by 7% a month.
    const half = 1 - Math.pow(1 - WINNERS.DRIFT, 6);
    groups.push({
      key: f, name: FACTIONS[f].name, icon: FACTIONS[f].icon, clout: clout[f] || 0,
      now, before: A[f], after: B[f], shift,
      in6: now + (B[f] - now) * half, in6Before: now + (A[f] - now) * half,
      // A cut that sets a group's course under the line where the state is warned, or a gain that lifts it back over.
      turns: A[f] >= WINNERS.HOSTILE && B[f] < WINNERS.HOSTILE ? 'against' : A[f] < WINNERS.HOSTILE && B[f] >= WINNERS.HOSTILE ? 'back' : null,
      weight: Math.abs(shift) * (clout[f] || 0),
    });
  }
  groups.sort((a, b) => b.weight - a.weight);
  return { groups, support: winnersMeter(c, B, clout) - winnersMeter(c, A, clout), changed };
}

// Money growth (a printing government's slider): who gains, who loses from the inflation it brings.
// No interest group reacts to the slider itself; the money reaches them through prices. This projects
// the next year of the money system for a money growth, from the nation's money, prices, expectations
// and wages as they stand, with the same equations as tickMoney (money.js) and its own step (weekly):
// money grows, prices follow it with the inertia of expectations, wages chase prices at the labour
// law's speed, savers earn half the interest rate while inflation eats their savings. Credit and real
// growth are held as they are. A test checks it against the real money system. Read-only.
function moneyProjection(c, mgPct, months) {
  const E = c && c.econ;
  if (!E || E.pl == null || !(E.money > 0)) return null;
  const step = E.moneyStep || TIME.STEP_MONTHS, n = Math.round((months || 12) / step);
  const sm = k => 1 - Math.pow(1 - k, step);
  const lam = c.laws.labor === 'unions' ? 0.12 : c.laws.labor === 'stateUnions' ? 0.07 : 0.05;
  const off = 0.6 * ((E.credit || 0) - (E.creditTrend == null ? (E.credit || 0) : E.creditTrend));
  let Y = Math.max(1, E.gdpRealM || E.gdpM || 1), money = E.money, pl = E.pl, piE = E.piE, w = E.wIdx, save = 1, pi = E.pi || 0;
  const g = mgPct * step / 1200;
  for (let i = 0; i < n; i++) {
    Y *= 1 + (E.gY || 0);
    money *= 1 + g;
    const plT = Math.max(money * 0.5, money + off) / (Y * MONEY_MONTHS);
    pi = clamp(piE + sm(0.15) * Math.log(plT / pl), -0.02 * step, 0.5 * step);
    pl *= 1 + pi;
    piE += (pi - piE) * sm(0.12);
    w *= 1 + piE + sm(lam) * Math.log(pl / w);
    const rate = clamp(0.01 + 0.7 * (Math.pow(1 + piE, 12 / step) - 1), 0, 0.8);
    save *= (1 + rate * 0.5 * step / 12) / (1 + pi);
  }
  return { prices: pl / E.pl - 1, inflEnd: Math.pow(1 + pi, 12 / step) - 1, realWage: (w / pl) / (E.wIdx / E.pl) - 1, savings: save - 1 };
}

// Each class's savings ($B), the state's debt and the private debt, as inflation would erode them.
function moneyWinners(game, c, fromPct, toPct) {
  const A = moneyProjection(c, fromPct), B = moneyProjection(c, toPct);
  if (!A || !B) return null;
  const E = c.econ, toB = raw => raw / 1e6 * (E.pl || 1);
  const classes = [];
  const held = {};
  for (const p of provincesOf(game, c.id)) if (p.wealth && p.pops) for (const t of POP_KEYS) held[t] = (held[t] || 0) + (p.wealth[t] || 0) * (p.pops[t] || 0);
  for (const t of POP_KEYS) {
    const s = toB(held[t] || 0);
    if (!(s > 0)) continue;
    classes.push({ key: t, name: POP_TYPES[t].name, savings: s, change: s * (B.savings - A.savings) });
  }
  classes.sort((a, b) => b.savings - a.savings);
  const debt = Math.max(0, -c.treasury), credit = toB(E.credit || 0);
  // What a debt is worth in today's money after a year of the price rise.
  const real = x => 1 / (1 + x) - 1;
  return {
    from: A, to: B, classes,
    debt, debtChange: debt * (real(B.prices) - real(A.prices)),
    credit, creditChange: credit * (real(B.prices) - real(A.prices)),
    wages: B.realWage - A.realWage,
  };
}

// Hear their price (governing without political capital, stage 1). An interest group no longer
// warms to a meeting bought with political capital; it names what it wants in return for its
// loyalty, from what it really wants: its bill (interestDemand, the law it most wants changed) and
// the one change of policy that lifts its loyalty target most (interestTargets, as the sliders' card
// computes it), with what each costs the treasury and the other groups. Read-only.
const PRICE = {
  MIN_SHIFT: 0.5,   // a policy change must lift the group's target by at least this to be its price
  SPEND: 0.15,      // a spending line asked for: this share more (at least SPEND_MIN points of GDP)
  SPEND_MIN: 0.3,
  TAX: 0.02,        // a tax cut asked for (points of the rate)
  TARIFF: 0.04,     // a tariff change asked for
};

// The policy changes a group could ask for: each spending line up, the tax and the tariff each way.
function priceCandidates(c, more) {
  const p = c.policy, out = [], m = more || 1;
  for (const k of SPEND_KEYS) {
    const v = p[k] || 0, L = POLICY_LIMITS[k], to = Math.min(L.max, v + m * Math.max(PRICE.SPEND_MIN, v * PRICE.SPEND));
    if (to > v + 1e-9) out.push({ key: k, from: v, to });
  }
  for (const [k, d] of [['tax', PRICE.TAX], ['tariff', PRICE.TARIFF]]) {
    const v = p[k] || 0, L = POLICY_LIMITS[k];
    for (const s of [-1, 1]) {
      const to = clamp(v + s * d * m, L.min, L.max);
      if (Math.abs(to - v) > 1e-9) out.push({ key: k, from: v, to });
    }
  }
  return out;
}

// The cost to the treasury of a policy change, as a share of GDP a year: the budget as it stands
// with and without the change (projectBudget), and for a tariff, its share of the import bill.
function priceCost(game, c, ch) {
  const gdp = Math.max(1e-6, c.gdpNom || c.gdp);
  if (ch.key === 'tariff') { const imports = typeof importBill === 'function' ? yearlyOf(importBill(game, c)) / gdp : 0; return -(ch.to - ch.from) * imports; }
  const A = projectBudget(c), B = projectBudget(Object.assign({}, c, { policy: Object.assign({}, c.policy, { [ch.key]: ch.to }) }));
  return annualize(A.net - B.net) / gdp;
}

function interestPrices(game, c, f) {
  if (!c || !c.econ || !c.factions || c.factions[f] == null) return [];
  const clout = interestClout(c), out = [];
  // Their bill: the law they most want changed, put before parliament or the power base at once.
  const d = interestDemand(c, f);
  if (d) {
    const W = lawWinners(game, c, d.cat, d.opt, clout), mine = W.groups.find(x => x.key === f);
    const blocked = c.reform ? 'Another bill is already under way.' : d.cat === 'monetary' && d.opt === 'gold' && typeof goldBlocked === 'function' ? goldBlocked(game, c) : null;
    out.push({ kind: 'law', cat: d.cat, opt: d.opt, name: LAW_CATS[d.cat].opts[d.opt].name, support: lawSupport(game, c, d.cat, d.opt),
      gain: mine ? mine.later - mine.now : 0, onPass: mine ? mine.delta : 0, others: W.groups.filter(x => x.key !== f), meter: W.support, blocked });
  }
  // Their policy: the change that lifts their loyalty target most. A group betrayed by a broken
  // promise asks for more: a bigger change, and only one that lifts its target further.
  const A = interestTargets(game, c, c.policy).target, distrust = distrustOf(game, c, f);
  let best = null;
  for (const ch of priceCandidates(c, 1 + (PROMISE.DISTRUST - 1) * distrust)) {
    const to = Object.assign({}, c.policy, { [ch.key]: ch.to });
    const B = interestTargets(game, c, to).target, shift = B[f] - A[f];
    if (shift >= PRICE.MIN_SHIFT * (1 + (PROMISE.DISTRUST - 1) * distrust) && (!best || shift > best.shift)) best = Object.assign({}, ch, { shift, B });
  }
  if (best) {
    const now = c.factions[f], others = [];
    for (const g of FACTION_KEYS) {
      if (g === f) continue;
      const s = best.B[g] - A[g];
      if (Math.abs(s) >= 0.05) others.push({ key: g, name: FACTIONS[g].name, icon: FACTIONS[g].icon, shift: s, clout: clout[g] || 0 });
    }
    others.sort((a, b) => Math.abs(b.shift) * b.clout - Math.abs(a.shift) * a.clout);
    out.push({ kind: 'policy', distrust, key: best.key, from: best.from, to: best.to, label: POLICY_LIMITS[best.key].label, shift: best.shift,
      in6: (best.B[f] - now) * (1 - Math.pow(1 - WINNERS.DRIFT, 6)) - (A[f] - now) * (1 - Math.pow(1 - WINNERS.DRIFT, 6)),
      cost: priceCost(game, c, best), others, meter: winnersMeter(c, best.B, clout) - winnersMeter(c, A, clout) });
  }
  return out;
}

// Who pays a tax, who gains from welfare, whose pay the state's budget is (Political economy, step 1b): each
// class's take-home income under the policy as the month began and under the sliders, from the economy's
// own accounts (economy.js: net income = (gross pay + state pay) × (1 − tax) + welfare). Gross pay is held as it
// is: this is the first, direct effect, before prices, jobs and wages respond. Welfare per person
// scales with the welfare slider (its pensions and relief do; unemployment benefits do not, so a
// welfare change in a slump is shown slightly larger than it is). Read-only.
// Who the state's spending lines pay (economy.js, E.govWagePC): a share of each line goes to wages of a class.
// Keep in step with economy.js. Health pays through the practices it buys from (14m step 2): doctors are clerks,
// nurses and orderlies laborers. Education pays the schools' teachers and staff (faith.js schoolPay); clergy are paid by their church.
const STATE_PAY = { military: { soldiers: 0.5 }, police: { officials: 0.7 }, education: { clerks: 1 }, health: { clerks: 0.45, laborers: 0.25 }, infrastructure: { laborers: 0.4 }, publicWorks: { laborers: 0.7 } };

// State pay per class (monthly, all of the class together) that a change of the spending sliders adds or takes away
// at once: a cut in the army's budget is a cut in soldiers' pay, in schools and hospitals the clerks', and so on.
function statePayChange(c, from, to) {
  const E = c.econ, gm = (E.budgetBase || 0) * (c.debt && c.debt.payFrac != null ? c.debt.payFrac : 1), rw = E.realWage || 1, out = {};
  for (const line in STATE_PAY) {
    const d = (to[line] || 0) - (from[line] || 0);
    if (Math.abs(d) < 1e-9) continue;
    for (const t in STATE_PAY[line]) out[t] = (out[t] || 0) + gm * d / 100 * STATE_PAY[line][t] * rw;
  }
  return out;
}

function classIncomeWinners(game, c, from, to) {
  const E = c && c.econ;
  if (!E || !from || !to || !E.welfarePC) return [];
  const wf = (from.welfare || 0) > 0 ? (to.welfare || 0) / from.welfare : 1;
  const pay = statePayChange(c, from, to);
  // Who pays the tax (4c, step 3): each class's income tax rate, the land tax on the landed, the excise on spending.
  const rate = (t, p) => classTaxRate(t, Object.assign({ tax: 0 }, p));
  const taxMoved = ['tax', 'taxProgression', 'landTax', 'excise'].some(k => Math.abs((to[k] || 0) - (from[k] || 0)) > 1e-9);
  if (!taxMoved && Math.abs(wf - 1) < 1e-9 && !Object.keys(pay).length) return [];
  const dLand = (to.landTax || 0) - (from.landTax || 0), dExc = (to.excise || 0) - (from.excise || 0);
  const gross = {}, n = {}, inc = {}, landed = {}, spent = {};
  for (const p of provincesOf(game, c.id)) {
    if (!p.pops || !p.gross) continue;
    for (const t of POP_KEYS) {
      const N = p.pops[t] || 0;
      if (N < 1) continue;
      gross[t] = (gross[t] || 0) + (p.gross[t] || 0) + ((E.govWagePC && E.govWagePC[t]) || 0) * N + (p.siteK > 0 && t === siteClassOf(p) ? p.siteK : 0);
      n[t] = (n[t] || 0) + N;
      inc[t] = (inc[t] || 0) + Math.max(0, (p.inc && p.inc[t]) || 0) * N;
      // The landed: landowners' income and owners' rents; what each class buys is about what it takes home.
      const owners = (p.pops.capitalists || 0) + (p.pops.landowners || 0);
      landed[t] = (landed[t] || 0) + (t === 'landowners' ? Math.max(0, p.gross[t] || 0) : 0) + ((t === 'capitalists' || t === 'landowners') && p.rentIn && owners >= 1 ? p.rentIn * N / owners : 0);
      spent[t] = (spent[t] || 0) + Math.max(0, (p.inc && p.inc[t]) || 0) * N * (t === 'capitalists' || t === 'landowners' ? 0.5 : 0.95);
    }
  }
  const rows = [];
  for (const t of POP_KEYS) {
    if (!(n[t] > 0) || !(inc[t] > 0)) continue;
    // State pay is taxed like any wage.
    const d = -(gross[t] || 0) * (rate(t, to) - rate(t, from)) - (landed[t] || 0) * dLand - (spent[t] || 0) * dExc
      + (E.welfarePC[t] || 0) * n[t] * (wf - 1) + (pay[t] || 0) * (1 - rate(t, to));
    const share = d / inc[t];
    if (Math.abs(share) < 0.0005) continue;
    rows.push({ key: t, name: POP_TYPES[t].name, share, people: n[t] });
  }
  return rows.sort((a, b) => a.share - b.share);
}

// Who gains, who loses from a change of tariff, at once (ROADMAP: Political economy, step 1 (b)): the
// second half of the slider's effect, from the economy's own numbers. Read-only.
// - Consumers: each class pays the tariff change on the imported part of what it buys (its consumption of
//   each good, economy.js, times the share of the good that comes from abroad), as a share of its take-home
//   income.
// - Home producers: on the part of the market that imports set, home sellers can charge the tariff too;
//   their shelter is the home production of each good times its import share times the change.
// It assumes the whole tariff reaches the price and ignores tariff-free trade inside a bloc and what
// buyers then do (buy less, switch): a first-round estimate, as the card says.
function tariffWinners(game, c, from, to) {
  const E = c && c.econ;
  if (!E || !E.vec || !E.imports || !from || !to) return null;
  const dT = (to.tariff || 0) - (from.tariff || 0);
  if (Math.abs(dT) < 1e-9 || effectiveTariff(game, c) !== c.policy.tariff) return null;
  const PC = E.prices, F = E.fulfill, m = {};
  for (const g of GOOD_KEYS) m[g] = E.D[g] > 0 ? clamp((E.imports[g] || 0) / E.D[g], 0, 1) : 0;
  const cost = {}, inc = {}, n = {};
  const vb = E.vec.basic, ve = E.vec.everyday, vl = E.vec.luxury, vf = E.vec.finery;
  for (const p of provincesOf(game, c.id)) {
    if (!p.pops || !p.plan) continue;
    for (const t of POP_KEYS) {
      const N = p.pops[t] || 0, plan = p.plan[t];
      if (N < 1 || !plan) continue;
      let v = 0;
      for (const g of GOOD_KEYS) if (m[g] > 0) v += (plan.fb * vb[g] + plan.fe * ve[g] + plan.luxM * vl[g] + (plan.finM || 0) * vf[g]) * (F[g] == null ? 1 : F[g]) * PC[g] * m[g];
      cost[t] = (cost[t] || 0) + v * dT * N;
      inc[t] = (inc[t] || 0) + Math.max(0, (p.inc && p.inc[t]) || 0) * N;
      n[t] = (n[t] || 0) + N;
    }
  }
  const consumers = [];
  for (const t of POP_KEYS) {
    if (!(inc[t] > 0)) continue;
    const share = -cost[t] / inc[t];
    if (Math.abs(share) < 0.00005) continue;
    consumers.push({ key: t, name: POP_TYPES[t].name, share, people: n[t] });
  }
  consumers.sort((a, b) => a.share - b.share);
  const goods = [];
  let shelter = 0;
  GOOD_KEYS.forEach((g, gi) => {
    const v = (E.S[g] || 0) * PC[g] * m[g] * dT;
    if (Math.abs(v) <= 0) return;
    shelter += v; goods.push({ gi, v });
  });
  goods.sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  const paid = consumers.reduce((s, x) => s + cost[x.key], 0);
  // Who the shelter reaches: each producing building passes its share to wages (its wage bill over its value
  // added, b.sq) split over its jobs, and the rest to its owners (landowners for farms, capitalists otherwise;
  // the state where owners are not allowed). A first-round estimate, like the cost to buyers.
  const gain = {}, out = {};
  let toState = 0;
  for (const p of provincesOf(game, c.id)) for (const b of (p.buildings || [])) {
    const def = BUILDINGS[b.t] && recipeOf(b);
    if (!def || !def.out) continue;
    for (const g in def.out) out[g] = (out[g] || 0) + def.out[g] * (b.level || 1) * (b.active == null ? 1 : b.active);
  }
  for (const p of provincesOf(game, c.id)) for (const b of (p.buildings || [])) {
    const def = BUILDINGS[b.t] && recipeOf(b);
    if (!def || !def.out) continue;
    let v = 0;
    for (const g in def.out) if (out[g] > 0) v += (E.S[g] || 0) * PC[g] * m[g] * dT * def.out[g] * (b.level || 1) * (b.active == null ? 1 : b.active) / out[g];
    if (!v) continue;
    const w = clamp(b.sq == null ? 0.6 : b.sq, 0, 1), jobs = def.jobs || {};
    const owner = BUILDINGS[b.t].kind === 'Agriculture' ? 'landowners' : 'capitalists';
    const tot = Object.keys(jobs).filter(t => t !== owner).reduce((s, t) => s + jobs[t], 0);
    for (const t in jobs) if (t !== owner && tot > 0) gain[t] = (gain[t] || 0) + v * w * jobs[t] / tot;
    const rem = v * (1 - w);
    const stateFrac = !ownersAllowed(c) ? 1 : clamp((b.stateLvl || 0) / Math.max(1, b.level || 1), 0, 1);
    toState += rem * stateFrac;
    const nonState = rem * (1 - stateFrac);
    if (nonState) {
      if (typeof privateOwnersAllowed === 'function' && !privateOwnersAllowed(c)) {
        if (tot > 0) {
          for (const t in jobs) if (t !== owner) gain[t] = (gain[t] || 0) + nonState * jobs[t] / tot;
        } else {
          toState += nonState;
        }
      } else {
        gain[owner] = (gain[owner] || 0) + nonState;
      }
    }
  }
  const producers = [], net = [];
  for (const t of POP_KEYS) {
    if (!(inc[t] > 0)) continue;
    const g = gain[t] || 0;
    if (Math.abs(g / inc[t]) >= 0.00005) producers.push({ key: t, name: POP_TYPES[t].name, share: g / inc[t], people: n[t] });
    const s = (g - (cost[t] || 0)) / inc[t];
    if (Math.abs(s) >= 0.00005) net.push({ key: t, name: POP_TYPES[t].name, share: s, people: n[t] });
  }
  producers.sort((a, b) => b.share - a.share);
  net.sort((a, b) => b.share - a.share);
  const split = Object.values(gain).reduce((t, x) => t + x, 0) + toState;
  return { dT, consumers, goods: goods.slice(0, 3), shelter, paid, producers, net, toState, split };
}
