'use strict';
// The state's services (ROADMAP 14m step 2, part 1): doctors and officials hired by the budgets.
//
// Health. The health budget is no longer a flat sum paid out to the clerks: it buys the doctors' work (the
// Doctors service, GOODS.medicine) from the same Doctors' Practices the people buy from (economy.js, the
// state's purchases). The practices hire doctors (clerks) and nurses and orderlies (laborers) and buy
// medicines and paper with what the state and the people pay them. How long people live reads the care that
// was actually given: the visits the state bought, shared among the classes as the health-care law shares
// them (healthWeight, economy.js), and the visits each class bought for itself (its everyday and comfort
// baskets), both as far as there were practices to give them (the market's fulfilment). One death rate reads
// both (society.js naturalGrowth through healthCareOf): a rich society with private doctors lives longer
// than a poor one under the same law, and a state that buys care where there are no practices gets less of
// it until they are built.
//
// Officials. What the administration and the police pay their officials (the same shares of those lines
// as before) hires officials at an official's pay: a multiple of what the nation makes a head, about what a
// clerk earns (they are hired from the same schooled people). The posts are spread over the provinces as each needs them: every province a seat (a
// governor's office, a court, a tax office) and more for each head. Officials take those posts as far as the
// province has officials (literacy and universities make them, economy.js); the pay goes to those at their
// posts. Control of the provinces (control.js) reads the officials at their posts against what the
// province needs as its administration cause: a state that cannot pay its officials, or has too few schooled
// people to make them, loses its hold.
//
// Saved: E.offPay (an official's pay, followed slowly), E.care (last month's care, for the death rate and the
// screens). Worked out monthly: E.offPosts, E.offNeed, p._offPosts, p._offServing.
const CARE = {
  // Care given is counted in the doctors, nurses and orderlies whose time a person gets (health workers a
  // thousand people: the practices' hands times the share of their visits that went to them), read on a curve
  // that flattens: SCALE is where care reaches 63% of the most it can do (MAX, on the old health-budget scale
  // where a typical 2% of GDP gave 0.33). Set so the world's average care is about where the flat budget had it.
  SCALE: 14,
  MAX: 0.8,
};
const OFFICIALS = {
  PAY: 2.8,       // an official's pay against the nation's output per head (about what a clerk earns)
  SEAT: 250,      // officials every province needs whatever its size: a governor's office, a court, a tax office
  PER_HEAD: 0.0165, // and for each head: registrars, tax collectors, inspectors, magistrates' clerks (one to 60 people)
  PAY_SPEED: 1 / 6, // pay follows the clerks' over about half a year
};

// ------------------------------------------------------------------ health

// Care given (health workers' time per head) read as care (0 to CARE.MAX).
function careIndex(u) { return CARE.MAX * (1 - Math.exp(-Math.max(0, u) * 1000 / CARE.SCALE)); }

// Tally the care given, province by province (after the month's market, economy.js "national statistics"):
// what each class bought for itself, as far as the practices could serve it.
function careTallyStart(E) { E._careP = zeroPops(); E._careHands = 0; }
function careTallyAt(E, p) {
  const F = E.fulfill && E.fulfill.medicine != null ? E.fulfill.medicine : 1, V = E.vec;
  if (!V || !p.plan || !E._careP) return;
  E._careHands += healthWorkersAt(p);
  const qe = V.everyday ? V.everyday.medicine || 0 : 0, ql = V.luxury ? V.luxury.medicine || 0 : 0, qf = V.finery ? V.finery.medicine || 0 : 0;
  for (const t of POP_KEYS) {
    const pl = p.plan[t], N = p.pops[t];
    if (!pl || !(N >= 1)) continue;
    E._careP[t] += N * ((pl.fe || 0) * qe + (pl.luxM || 0) * ql + (pl.finM || 0) * qf) * F;
  }
}
// The month's care, in health workers' time per head: the state's (shared by the law when read) and each
// class's own. A visit is worth the hands it took: the practices' hands over the visits they gave.
function careTallyEnd(c) {
  const E = c.econ, N = E.N || E.popType;
  if (!E._careP) return;
  const S = (E.S && E.S.medicine) || 0, hpv = S > 0 ? E._careHands / S : 0;
  let pop = 0;
  const priv = {};
  for (const t of POP_KEYS) { pop += N[t] || 0; priv[t] = (N[t] || 0) > 0 ? E._careP[t] / N[t] * hpv : 0; }
  const F = E.fulfill && E.fulfill.medicine != null ? E.fulfill.medicine : 1;
  const pubV = pop > 0 ? ((E.govQ && E.govQ.medicine) || 0) * F / pop : 0;
  let privV = 0;
  for (const t of POP_KEYS) privV += E._careP[t];
  privV = pop > 0 ? privV / pop : 0;
  E.care = { pub: pubV * hpv, priv, privAll: privV * hpv, visits: pubV + privV };
  E._careP = null;
}

// The care a class gets (0 to CARE.MAX): the state's visits as the health-care law shares them, and its own.
// Before the first month's tally (a new world's warm-up, an old save) the health budget is read as before.
function careOfClass(c, t, lawWeight) {
  const C = c.econ && c.econ.care;
  if (!C) return null;
  return careIndex(C.pub * lawWeight + (C.priv[t] || 0));
}

// Doctors, nurses and orderlies at work in the nation's practices, and the share of the care the state paid for.
function healthWorkersOf(game, c) {
  const E = c.econ;
  let hands = 0;
  for (const p of provincesOf(game, c.id)) hands += healthWorkersAt(p);
  const C = E && E.care, pub = C ? C.pub : 0, priv = C ? C.privAll : 0;
  return { hands, per1000: c.pop > 0 ? hands / c.pop * 1000 : 0, stateShare: pub + priv > 0 ? pub / (pub + priv) : 0, visits: C && C.visits ? C.visits * 1000 : 0 };
}

// ------------------------------------------------------------------ officials

// The officials a province needs to be run at all: a seat, and more for each head.
function officialsNeed(p) { return OFFICIALS.SEAT + (p.pop || 0) * OFFICIALS.PER_HEAD; }

// Once a month, when the budget is set (economy.js): the officials' pay, the posts it buys, and the need.
function planOfficials(game, alive, provs) {
  for (const c of alive) { c.econ._offNeedNew = 0; c.econ._offServing = 0; }
  for (const p of provs) { const E = game.countries[p.owner].econ; E._offNeedNew += officialsNeed(p); }
  for (const c of alive) {
    const E = c.econ, G = E.gov;
    if (!G) continue;
    const theo = c.gov === 'theocracy' ? 0.3 : 0, rw = E.realWage || 1;
    // What the administration and the police pay their officials (the clergy run part of a theocracy).
    E.offPool = (G.admin * (1 - theo) + G.police * 0.7) * rw;
    // An official's pay: a multiple of what the nation makes a head (about what a clerk earns), followed over months.
    const pay = c.pop > 0 && E.gdpM > 0 ? E.gdpM / c.pop * OFFICIALS.PAY : 0;
    if (pay > 0) E.offPay = E.offPay > 0 ? E.offPay + (pay - E.offPay) * smooth(OFFICIALS.PAY_SPEED) : pay;
    E.offNeed = E._offNeedNew;
    // Before the nation's output is known, as many posts as the provinces need.
    E.offPosts = E.offPay > 0 ? E.offPool / E.offPay : E.offNeed;
  }
}

// The administration's posts in a province this month (null before the budget is first set: world generation).
function adminPostsAt(c, p) {
  const E = c.econ;
  if (!E || E.offPosts == null || !(E.offNeed > 0) || p.owner !== c.id) return null;
  return E.offPosts * officialsNeed(p) / E.offNeed;
}

// After the month's hiring (economy.js production): the officials at the administration's posts here.
// The posts are filled as the province's officials fill all their jobs (in a planned economy some of them
// manage the works too).
function officialsServingAt(p) {
  const posts = p._offPosts || 0;
  if (!(posts > 0) || !p.fill) return 0;
  return posts * (p.fill.officials == null ? 1 : p.fill.officials);
}

// The pay of the officials in a province (economy.js, the pops' incomes): the nation's pool shared among the
// officials at their posts. Without a post an official is paid nothing by the state.
function officialsPayAt(E, p, N) {
  if (!(E._offServing > 0)) return (E.govWagePC.officials || 0) * N;
  return E.offPool * (p._offServing || 0) / E._offServing;
}

// Officials at the administration's posts here, against what the province needs (control.js reads this).
function officialsAt(c, p) {
  const need = officialsNeed(p);
  if (p._offPosts == null || p._offOwner !== p.owner) {
    // Not yet hired this month (a province just gained, or before the first month): the officials who live here.
    const working = typeof workingShareOf === 'function' ? workingShareOf(p, c) : 1 - Math.max(0, ((c && c.elderly) || 0.06) - 0.06);
    const serving = ((p.pops && p.pops.officials) || 0) * working * (p.excl ? 1 - p.excl : 1);
    return { posts: null, serving, need, staffed: need > 0 ? clamp(serving / need, 0, 1) : 1 };
  }
  const serving = p._offServing || 0;
  return { posts: p._offPosts, serving, need, staffed: need > 0 ? clamp(serving / need, 0, 1) : 1 };
}

// ------------------------------------------------------------------ for the screens

// The officials of a nation: at their posts, the posts the pay buys, what the provinces need, an official's pay.
function officialsOfNation(game, c) {
  const E = c.econ || {};
  let serving = 0, need = 0;
  for (const p of provincesOf(game, c.id)) { if (!p.pops) continue; const A = officialsAt(c, p); serving += A.serving; need += A.need; }
  return { serving, need, posts: E.offPosts || 0, pay: E.offPay || 0, per1000: c.pop > 0 ? serving / c.pop * 1000 : 0, staffed: need > 0 ? Math.min(1, serving / need) : 1 };
}

// The doctors, nurses and orderlies at work in a province's practices.
function healthWorkersAt(p) {
  let hands = 0;
  for (const b of p.buildings || []) if (b.t === 'practice') {
    const J = typeof jobsOf === 'function' ? jobsOf(b) : BUILDINGS.practice.jobs;
    for (const k in J) if (k !== 'capitalists' && k !== 'landowners') hands += J[k] * b.level * (b.active == null ? 1 : b.active) * (b.staff == null ? 1 : b.staff);
  }
  return hands;
}

// ------------------------------------------------------------------ old saves

// A save made before the health budget bought the doctors' work: the practices were built for the people's
// own visits only, so the doctors the budget now hires are laid down where the townspeople are, as many as it
// pays for at today's price, with hands from the province's jobless and its peasants (as seedServices does).
function seedPublicCare(game, c) {
  const E = c.econ, def = BUILDINGS.practice;
  const provs = provincesOf(game, c.id).filter(p => p.pops && p.buildings);
  if (!provs.length || !E.gov || !(E.gov.health > 0)) return;
  const P = (E.prices && E.prices.medicine) || GOODS.medicine.base;
  const rng = makeRng(game.seed + '|seed14m2|' + c.id);
  let n = Math.floor(E.gov.health / P / (def.out.medicine * (E.prod || 1)) + rng());
  while (n-- > 0) {
    const pool = provs.filter(p => (p.pops.peasants || 0) > 2000);
    if (!pool.length) break;
    const p = rng.weighted(pool, q => Math.max(1, q.pop - q.pops.peasants));
    const J = p.jobs || (p.jobs = provinceJobs(c, p));
    addBuilding(p, 'practice', 1);
    for (const k in def.jobs) {
      let m = def.jobs[k] * 0.97;
      const idle = Math.max(0, (p.pops[k] || 0) - (J[k] || 0)), fromIdle = Math.min(idle, m);
      J[k] = (J[k] || 0) + m;
      m -= fromIdle;
      p.pops[k] = (p.pops[k] || 0) + m; p.pops.peasants -= m;
    }
  }
}
