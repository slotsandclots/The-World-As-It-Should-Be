'use strict';
// Shopkeepers, professionals and clerks in politics (ROADMAP 14m step 3, "Services in the politics").
//
// The services (economy.js, 14m step 1) employ owners, clerks and hands. Until now the owners of a
// shop or a servants' registry counted in politics as industrialists (every capitalist weighed 40 in
// the business group) and every clerk as a member of the intelligentsia, whatever they earned. Here
// they count as what they are, read each month from the services' own books:
//
// - Who belongs. Each service's owners and clerks, by trade (shops, carriers, banks, doctors'
//   practices, servants' registries), weigh by their headcount and their income per head against a
//   clerk's going pay (a clerk earning the going rate weighs 1.5, as clerks always have). Owners and
//   professionals who earn like the industrialists sit with business; those who earn like the middle
//   classes (most shopkeepers, carting masters, registry keepers and doctors) with the intelligentsia,
//   the middle classes' group. Their associations (shopkeepers' leagues, medical societies) carry
//   their weight as far as the assembly law and the people's reading let them organize.
// - The clerks' union. The clerks of the shops, carriers, banks and registries organize where they
//   are many and poorly paid, as far as the labor and assembly laws let them; its members count with
//   the workers and in the labor movement. A union with a grievance strikes: the struck share of the
//   trade's counters stand shut for a month (their output, wages and takings lost), and the strike
//   wins a raise in the trade's pay where the law lets it, or is broken.
// - What they want. A law's effect on their takings and pay, from the same books: price controls cap
//   what a shop or a bank may charge (pFree, the price the market would set), the minimum wage lifts
//   the bill a service pays (minWageBill), free unions bargain a bigger share (bargainParts), and the
//   economic system takes the owners' profit or shares it (ECON_MODELS). A group's preference for a law
//   (lawPreference, interestDemand, laws.js) adds the change in its services members' income, weighted
//   by their share of the group's clout, at the rate the business group already feels its taxes
//   (half a point of loyalty per 1% of income). The taxes they pay reach the group's loyalty the same way
//   (interestTargets, sim.js).
//
// Every nation, the player's or not, runs this the same way. Read each month in tickPolitics (from
// tickMovements), after the month's accounts. c.svcPol (the month's reading) and c.clerkUnion (members by
// trade, the strike) are saved with the nation.

const SVC_POL = {
  // The trades and what their people are called. owner: the owners' role; union: whether its clerks join the clerks' union.
  TRADES: {
    retail: { owners: 'shopkeepers', clerks: 'shop clerks', hands: 'shop hands', union: true },
    transport: { owners: 'carting masters', clerks: 'freight clerks', hands: 'carters', union: true },
    finance: { owners: 'bankers', clerks: 'bank clerks', hands: 'bank porters', union: true },
    medicine: { owners: 'senior physicians', clerks: 'doctors', hands: 'nurses', union: false },
    domestic: { owners: 'registry keepers', clerks: 'registry clerks', hands: 'servants', union: true },
  },
  OWNER_W: 40,        // what an owner weighed in the business group (interestClout): taken off before they are weighed by income
  CLERK_W: 1.5,       // what a clerk weighs at the going clerk's pay (interestClout)
  MAX_W: 40,          // no one weighs more than an industrialist
  JOBS_W: 0.4,        // each job a small owner gives, as each job in a named firm's works counts for business (FIRM_POLITICS.CLOUT_JOBS)
  // Owners and professionals sit with business as their income per head nears the industrialists':
  // none at a quarter of it, all at three quarters.
  BIZ_AT: [0.25, 0.75],
  CAP_FLOOR: 8,       // the industrialists' income a head is taken as at least this many clerks' going pay
  ASSEMBLY_ORG: { protected: 1, restricted: 0.8, banned: 0.5 }, // their associations, by the right to meet
  PREF: 0.5,          // loyalty points per 1% of a bloc's income, for the whole group (business feels its taxes at 0.8, workers at 0.4)
  PREF_MAX: 15,       // most a group's preference moves from its services members
  TAX_K: { owners: 80, clerks: 40 }, // as business and workers feel their taxes (interestTargets)
};
const SVC_TRADE_KEYS = Object.keys(SVC_POL.TRADES);

const CLERK_UNION = {
  // Its members' share of a trade's clerks it builds toward: a core, more where pay is below the going rate
  // and the labor movement is large, more in big offices (a bank's 700 clerks before a shop's 300).
  CORE: 0.06, LOW_PAY: 0.6, MOVEMENT: 0.25, MAX: 0.6, BIG: 700,
  LAW: { unions: 1, none: 0.35, stateUnions: 0 },        // free unions organize; with no protections few dare
  ASSEMBLY: { protected: 1, restricted: 0.7, banned: 0.3 },
  STATE: 0.5,        // under state unions half the clerks are enrolled in the official union, which does not strike
  STATE_W: 0.5,      // ... and weighs half with the workers
  MONTHS: 36,        // membership follows its target over about three years
  // Strikes: a month's chance in a trade, at a fifth of its clerks organized and a 15% grievance.
  STRIKE: 0.03, STRIKE_MAX: 0.15, TURNOUT: 1.2, OUT_MAX: 0.7, MIN_MEMBERS: 500, COOL: 12,
  CLAIM: [0.02, 0.1],            // the raise claimed: the grievance, within these bounds
  WON: { unions: 1, none: 0.5 }, // share of the claim won (with no protections a wildcat strike wins half)
};

// The month's reading of the services' people, from the buildings' books (accounts just ran).
function readServicePeople(game, c) {
  const E = c.econ, T = {};
  for (const k of SVC_TRADE_KEYS) T[k] = { o: 0, cl: 0, h: 0, jobs: 0, P: 0, W: 0, Wc: 0, rev: 0, lift: { none: 0, low: 0, high: 0 } };
  const ownersHere = typeof mapOwnerJob === 'function' ? mapOwnerJob(c, 'capitalists') === 'capitalists' : true;
  const floors = {}; for (const o in T.retail.lift) floors[o] = typeof minWageFloor === 'function' ? minWageFloor(c, o) : 0;
  const P = E.prices || {};
  let capInc = 0, capN = 0;
  for (const p of c._provs || []) {
    if (p.pops && p.inc) { const n = p.pops.capitalists || 0; capInc += Math.max(0, p.inc.capitalists || 0) * n; capN += n; }
    if (!p.fill) continue;
    for (const b of p.buildings || []) {
      const bdef = BUILDINGS[b.t];
      if (!bdef || bdef.kind !== 'Services') continue;
      const g = Object.keys(bdef.out)[0], r = T[g];
      if (!r) continue;
      const def = recipeOf(b), J = def.jobs, la = b.level * b.active, st = b.staff == null ? 1 : b.staff;
      if (!(la > 0)) continue;
      const fl = t => p.fill[t] == null ? 1 : p.fill[t];
      if (ownersHere && J.capitalists) r.o += J.capitalists * fl('capitalists') * la;
      r.cl += (J.clerks || 0) * fl('clerks') * la;
      r.h += (J.laborers || 0) * fl('laborers') * la;
      // The jobs the small owners give: in the private levels no named firm holds (a firm's jobs count for it, firms.js).
      if (ownersHere && J.capitalists && b.level > 0) {
        const free = Math.max(0, b.level - (b.stateLvl || 0) - (typeof heldLevels === 'function' ? heldLevels(b) : 0)) / b.level;
        r.jobs += ((J.clerks || 0) * fl('clerks') + (J.laborers || 0) * fl('laborers')) * la * free;
      }
      r.P += b._op || 0;
      const wg = b._wg || 0;
      r.W += wg;
      let w = 0; for (const t in J) if (WAGE_WEIGHT[t]) w += J[t] * WAGE_WEIGHT[t] * fl(t);
      if (w > 0 && J.clerks) r.Wc += wg * J.clerks * WAGE_WEIGHT.clerks * fl('clerks') / w;
      if (b.outQ) for (const gg in b.outQ) r.rev += b.outQ[gg] * (P[gg] || 0) * (E._invCf && E._invCf[gg] != null ? E._invCf[gg] : 1);
      // The extra pay each minimum wage would add to what it pays now (as minWageOutlook reads it).
      const act = la * st, vaA = act > 0.01 && b.vaS > 0 ? b.vaS : 0;
      for (const o in floors) {
        if (!(floors[o] > 0) || !(vaA > 0)) continue;
        const need = minWageBill(floors[o], def, p.fill, st), wb = b.wb || 0;
        if (need > wb) r.lift[o] += Math.max(0, Math.min(vaA, need) - Math.min(vaA, wb)) * act;
      }
    }
  }
  // A clerk's going pay (2.5 weighted heads at the provinces' going wage) and the industrialists' income a head.
  const refClerk = Math.max(1e-9, (E.wageW > 0 ? E.wageW * WAGE_WEIGHT.clerks : (E.wageAvg || 0) * 2) || 1e-9);
  // (Never below eight clerks' pay: where the owners are few or gone, a clerk does not count as an industrialist.)
  const refCap = Math.max(capN > 0 ? capInc / capN : 0, refClerk * SVC_POL.CAP_FLOOR);
  const lit = clamp(E.literacy == null ? 0.5 : E.literacy, 0, 1);
  const org = clamp((SVC_POL.ASSEMBLY_ORG[c.laws && c.laws.assembly] ?? 0.8) * (0.75 + 0.5 * lit), 0.3, 1.25);
  return { m: game.month, t: T, refClerk, refCap, org };
}

// The weight a head of a bloc carries, and the share of it that sits with business, by income a head.
function svcWeight(S, inc, n) {
  if (!(n > 0)) return { w: 0, biz: 0 };
  const per = Math.max(0, inc) / n;
  const w = Math.min(SVC_POL.MAX_W, SVC_POL.CLERK_W * per / S.refClerk);
  const A = SVC_POL.BIZ_AT, biz = clamp((per / Math.max(1e-9, S.refCap) - A[0]) / (A[1] - A[0]), 0, 1);
  return { w, biz };
}

// The services' people in each interest group's clout (interestClout's raw totals, changed in place):
// the owners leave the business group's flat 40 a head and the clerks the intelligentsia's flat 1.5,
// and each comes back at the weight its income gives it, in the group its income puts it in.
// Returns the blocs: { key: { trade, role, n, inc, f: { group: clout } } }.
function svcCloutAdjust(c, t) {
  const S = c.svcPol;
  if (!S || !S.t) return null;
  const U = c.clerkUnion && c.clerkUnion.by || {}, law = c.laws && c.laws.labor;
  const blocs = {};
  for (const k of SVC_TRADE_KEYS) {
    const r = S.t[k];
    if (!r) continue;
    // Owners: no longer counted at an industrialist's flat weight.
    if (r.o > 0) {
      t.business = Math.max(0, t.business - r.o * SVC_POL.OWNER_W);
      // Their own weight by income, and the jobs they give at the rate the named firms' works count for business.
      const W = svcWeight(S, r.P, r.o), v = (r.o * W.w + (r.jobs || 0) * SVC_POL.JOBS_W) * S.org;
      blocs[k + ':owners'] = { trade: k, role: 'owners', n: r.o, inc: r.P, f: { business: v * W.biz, intelligentsia: v * (1 - W.biz) }, h: { business: r.o * W.biz, intelligentsia: r.o * (1 - W.biz) } };
      t.business += v * W.biz; t.intelligentsia += v * (1 - W.biz);
    }
    if (r.cl > 0) {
      t.intelligentsia = Math.max(0, t.intelligentsia - r.cl * SVC_POL.CLERK_W);
      // A clerk weighs as every clerk does (a factory's too); only whether they earn like the owners moves them.
      const W = { w: SVC_POL.CLERK_W, biz: svcWeight(S, r.Wc, r.cl).biz }, mem = Math.min(r.cl, U[k] || 0);
      // Union members weigh with the workers (the official union of a state-union law, half); the rest are
      // professionals with the middle classes, or with business if they earn like it.
      const inUnion = mem * W.w * (law === 'stateUnions' ? CLERK_UNION.STATE_W : 1), rest = (r.cl - mem) * W.w * S.org;
      blocs[k + ':clerks'] = { trade: k, role: 'clerks', n: r.cl, inc: r.Wc, mem, f: { workers: inUnion, business: rest * W.biz, intelligentsia: rest * (1 - W.biz) },
        h: { workers: mem, business: (r.cl - mem) * W.biz, intelligentsia: (r.cl - mem) * (1 - W.biz) } };
      t.workers += inUnion; t.business += rest * W.biz; t.intelligentsia += rest * (1 - W.biz);
    }
  }
  return blocs;
}

// Monthly, from tickMovements: the services' people read from the month's books, their share of each
// group's clout (for their preferences), the clerks' union and its strikes.
function tickMiddleClasses(game, c) {
  if (!c.econ || !c._provs) return;
  const prev = c.svcPol;
  const S = readServicePeople(game, c);
  c.svcPol = S;
  S.law = svcLawTables(c);
  tickClerkUnion(game, c, prev);
  // Each bloc's share of its groups' clout, as interestClout weighs them (before the leaders' charisma, which
  // scales a whole group alike).
  const raw = interestCloutRaw(c), blocs = raw.blocs || {};
  const share = {}, heads = {};
  for (const key in blocs) {
    const B = blocs[key], o = {}, h = {};
    for (const f in B.f) if (B.f[f] > 0 && raw.t[f] > 0) { o[f] = B.f[f] / raw.t[f]; h[f] = Math.round(B.h[f]); }
    share[key] = o; heads[key] = h;
  }
  S.share = share; S.heads = heads;
}

// The clerks' union: members by trade, and the strike called last month ended and settled.
function tickClerkUnion(game, c, prev) {
  const U = c.clerkUnion || (c.clerkUnion = { by: {}, strike: null, last: -999 });
  const S = c.svcPol, E = c.econ, law = (c.laws && c.laws.labor) || 'none', asm = (c.laws && c.laws.assembly) || 'restricted';
  // Last month's strike is over: the counters open again and the claim is settled, or the strike broken.
  if (U.strike) settleClerkStrike(game, c, U.strike);
  U.strike = null;
  const lm = c.movements && c.movements.labor ? (c.movements.labor.support || 0) / 100 : 0;
  const L = CLERK_UNION.LAW[law] ?? 0.35, A = CLERK_UNION.ASSEMBLY[asm] ?? 0.7;
  let members = 0;
  const cand = [];
  for (const k of SVC_TRADE_KEYS) {
    const r = S.t[k];
    if (!SVC_POL.TRADES[k].union || !r || !(r.cl > 0)) { delete U.by[k]; continue; }
    const g = clerkGrievance(S, r);
    const big = clamp(((BUILDINGS[PRODUCER_OF[k]] && BUILDINGS[PRODUCER_OF[k]].jobs.clerks) || 300) / CLERK_UNION.BIG, 0.3, 1);
    const dens = law === 'stateUnions' ? CLERK_UNION.STATE * A
      : clamp((CLERK_UNION.CORE + CLERK_UNION.LOW_PAY * g + CLERK_UNION.MOVEMENT * lm) * big, 0, CLERK_UNION.MAX) * L * A;
    const m0 = U.by[k] == null ? dens * r.cl : Math.min(r.cl, U.by[k]);
    const m = m0 + (dens * r.cl - m0) * smooth(1 / CLERK_UNION.MONTHS);
    U.by[k] = m;
    members += m;
    if (law !== 'stateUnions' && m >= CLERK_UNION.MIN_MEMBERS) cand.push({ k, g, d: m / r.cl, r });
  }
  U.members = members;
  // A strike: a union with a grievance walks out (once a year at most). Pay falling behind prices and a
  // radical labor movement add to the grievance. Under state unions the official union does not strike.
  if (!cand.length || game.month - (U.last || -999) < CLERK_UNION.COOL) return;
  const rad = c.movements && c.movements.labor ? c.movements.labor.radicalism || 0 : 0;
  const fall = clamp(0.98 - (E.realWage || 1), 0, 0.2) * 2, hot = Math.max(0, rad - 50) / 200;
  let best = null, tot = 0;
  for (const x of cand) {
    x.G = x.g + fall + hot;
    x.p = Math.min(CLERK_UNION.STRIKE_MAX, CLERK_UNION.STRIKE * (x.d / 0.2) * (x.G / 0.15)) * L * A;
    tot += x.p;
    if (!best || x.p > best.p) best = x;
  }
  if (!best || !(tot > 0) || clerkDraw(game, c) >= perStepChance(Math.min(0.3, tot))) return;
  const out = clamp(best.d * CLERK_UNION.TURNOUT, 0.05, CLERK_UNION.OUT_MAX);
  const claim = clamp(best.G, CLERK_UNION.CLAIM[0], CLERK_UNION.CLAIM[1]);
  U.strike = { t: best.k, s: Math.round(out * 1000) / 1000, claim: Math.round(claim * 1000) / 1000, m: game.month, law, asm, n: Math.round(best.r.cl * out) };
  U.last = game.month;
  const T = SVC_POL.TRADES[best.k];
  logNews(game, `The ${T.clerks} of ${c.name} strike for ${Math.round(claim * 100)}% more pay: ${Math.round(out * 100)}% of the ${BUILDINGS[PRODUCER_OF[best.k]].name.toLowerCase()} stand shut this month.`, 'econ', [c.id]);
  const st = game.stats.clerkStrikes = game.stats.clerkStrikes || {};
  st[c.id] = (st[c.id] || 0) + 1;
}

// How far a trade's clerks are paid below the going clerk's pay (0 at or above it).
function clerkGrievance(S, r) { return r.cl > 0 ? clamp(1 - (r.Wc / r.cl) / S.refClerk, 0, 0.6) : 0; }

// A draw of its own for each nation and month, from the world's seed: nothing else in the world is reshuffled
// by it, and it needs no stream of its own in saves or snapshots.
function clerkDraw(game, c) { return hashString(`${game.seed}|clerks|${c.id}|${game.month}`) / 4294967296; }

// The share of a service's counters shut by a strike this month (economy.js, tickProduction): the struck
// share of its trade's establishments, whose hands are unpaid and whose owners take nothing for the month.
function clerkStrikeCut(c, b) {
  const S = c.clerkUnion && c.clerkUnion.strike;
  if (!S) return 0;
  const bd = BUILDINGS[b.t];
  return bd && bd.kind === 'Services' && bd.out[S.t] ? S.s : 0;
}

// The strike over: under free unions the employers concede the claim for the struck counters (their sticky
// pay rises, b.wb, out of the owners' profit, and falls back as slowly as pay ever does); a wildcat strike
// with no protections wins half; with gatherings banned the police break it and the labor movement hardens.
function settleClerkStrike(game, c, X) {
  const T = SVC_POL.TRADES[X.t], won = X.asm === 'banned' ? 0 : (CLERK_UNION.WON[X.law] || 0);
  const raise = X.claim * won;
  if (raise > 0) for (const p of c._provs || []) for (const b of p.buildings || []) {
    const bd = BUILDINGS[b.t];
    if (bd && bd.kind === 'Services' && bd.out[X.t] && b.wb > 0) b.wb *= 1 + raise * X.s;
  }
  const L = c.movements && c.movements.labor;
  if (!(raise > 0) && L) L.radicalism = clamp(L.radicalism + 4, 0, 100);
  X.won = raise;
  c.clerkUnion.lastStrike = X;
  if (isPlayer(game, c)) logNews(game, raise > 0 ? `The ${T.clerks}' strike ends: the employers concede ${Math.round(raise * 100)}% more pay for the counters that came out.`
    : `The ${T.clerks}' strike is broken${X.asm === 'banned' ? ' by the police' : ''}. The strikers go back with nothing, and the labor movement remembers.`, 'econ', [c.id]);
}

// ------------------------------------------------------------------ what they want of the laws

const SVC_LAW_CATS = { economy: true, prices: true, minWage: true, labor: true };

// What the owners keep of a service's profit, and what its hands and clerks are paid out of it, under an
// economic system (economy.js tickAccounts: the state's stake reaches services only under corporatism).
function svcOwnerKeep(id) { const M = ECON_MODELS[id]; if (!M || !M.privateOwners) return 0; return 1 - (M.id === 'corporatist' ? M.stateStake : 0) - M.workerProfitShare; }
function svcDividend(id) { const M = ECON_MODELS[id]; return M ? M.workerProfitShare : 0; }

// The price a service would sell at under a price-control law, against what it sells at now (clearMarkets).
function svcPriceUnder(c, g, opt) {
  const E = c.econ, now = E.prices[g] || GOODS[g].base, free = (E.pFree && E.pFree[g]) || now;
  const cap = priceCapOf({ laws: { prices: opt } }, g); // (it reads only the price law)
  if (!(cap > 0) || free <= cap) return free / now;
  const bm = blackShare(c, free / cap - 1);
  return (cap * (1 - bm) + free * (1 + PRICE_CTRL.BM_PREMIUM) * bm) / now;
}

// What a law change does to the services as a whole, worked out once for all their blocs: the ratio of
// bargained pay (labor) and each service's price against today's (prices).
// Read once a month with the books (svcLawTables), so a group weighing every law costs little.
function svcLawCtx(c, cat, opt) {
  const X = c.svcPol && c.svcPol.law;
  if (cat === 'labor') return { pay: X && X.pay[opt] && X.pay[c.laws.labor] ? X.pay[opt] / X.pay[c.laws.labor] : 1 };
  if (cat === 'prices') { const o = {}, A = X && X.price[opt], B = X && X.price[c.laws.prices]; for (const k of SVC_TRADE_KEYS) o[k] = A && B ? A[k] - B[k] : 0; return o; }
  return null;
}
// The bargained share of pay under each labor law, and each service's price under each price law against
// today's, from this month's labor market and prices.
function svcLawTables(c) {
  const pay = {}, price = {};
  for (const o in LAW_CATS.labor.opts) pay[o] = bargainParts(c, o).target;
  for (const o in LAW_CATS.prices.opts) { const r = {}; for (const k of SVC_TRADE_KEYS) r[k] = svcPriceUnder(c, k, o); price[o] = r; }
  return { pay, price };
}

// The change in a bloc's income (a fraction of it) if the law in `cat` moved to `opt`, from this month's books.
function svcIncomeChange(c, S, k, role, cat, opt, ctx) {
  const r = S.t[k], cur = c.laws[cat];
  if (ctx === undefined) ctx = svcLawCtx(c, cat, opt);
  if (!r || opt === cur) return 0;
  const P = Math.max(r.P, 0.05 * r.rev, 1e-9), Wc = Math.max(r.Wc, 1e-9), W = Math.max(r.W, 1e-9);
  if (cat === 'economy') {
    const k0 = svcOwnerKeep(cur), k1 = svcOwnerKeep(opt);
    if (!(k0 > 0)) return 0; // nothing of theirs to weigh: the owners are gone already
    const pot = Math.max(0, r.P) / k0;
    return role === 'owners' ? k1 / k0 - 1 : (svcDividend(opt) - svcDividend(cur)) * pot / W;
  }
  if (cat === 'prices') {
    if (role !== 'owners') return 0;
    return r.rev * ctx[k] / P;
  }
  if (cat === 'minWage') {
    const d = (r.lift[opt] || 0) - (r.lift[cur] || 0);
    return role === 'owners' ? -d / P : d / W;
  }
  if (cat === 'labor') {
    const dW = r.W * (ctx.pay - 1);
    return role === 'owners' ? -dW / P : ctx.pay - 1;
  }
  return 0;
}

// How much interest group f likes moving `cat` to `opt` for what it does to its services members (points,
// as lawPreference counts them; 0 for laws that do not reach their takings or pay).
function svcLawPull(c, cat, opt, f) {
  const S = c.svcPol;
  if (!S || !S.share || !SVC_LAW_CATS[cat] || !c.laws || opt === c.laws[cat]) return 0;
  // Remembered for the month's reading: it depends only on that reading, the law today and the option.
  // (Kept off the saved state: a property that is not enumerated.)
  let memo = S._pull;
  if (!memo) { memo = {}; Object.defineProperty(S, '_pull', { value: memo, enumerable: false, configurable: true }); }
  const cur = c.laws[cat];
  let M = memo[cat];
  if (!M || M.cur !== cur) M = memo[cat] = { cur, v: {} };
  const row = M.v[opt] || (M.v[opt] = {});
  const hit = row[f];
  if (hit !== undefined) return hit;
  return (row[f] = svcLawPullNow(c, S, cat, opt, f));
}
function svcLawPullNow(c, S, cat, opt, f) {
  let v = 0, ctx;
  for (const key in S.share) {
    const w = S.share[key][f];
    if (!(w > 0)) continue;
    if (ctx === undefined) ctx = svcLawCtx(c, cat, opt);
    const i = key.indexOf(':');
    v += w * clamp(svcIncomeChange(c, S, key.slice(0, i), key.slice(i + 1), cat, opt, ctx), -1, 1) * 100 * SVC_POL.PREF;
  }
  return clamp(v, -SVC_POL.PREF_MAX, SVC_POL.PREF_MAX);
}

// Each services bloc's stake in a law change, for the reform card: who, how many, and the change in their income.
function svcLawStakes(c, cat, opt) {
  const S = c.svcPol, out = [];
  if (!S || !S.t || !SVC_LAW_CATS[cat] || !c.laws || opt === c.laws[cat]) return out;
  const ctx = svcLawCtx(c, cat, opt);
  for (const k of SVC_TRADE_KEYS) for (const role of ['owners', 'clerks']) {
    const r = S.t[k], n = r && (role === 'owners' ? r.o : r.cl);
    if (!(n >= 100)) continue;
    const d = clamp(svcIncomeChange(c, S, k, role, cat, opt, ctx), -1, 1);
    if (Math.abs(d) < 0.005) continue;
    const share = S.share && S.share[k + ':' + role] || {}, f = Object.keys(share).sort((a, b) => share[b] - share[a])[0];
    out.push({ trade: k, role, who: SVC_POL.TRADES[k][role], n, d, f: f || null });
  }
  return out.sort((a, b) => Math.abs(b.d) * b.n - Math.abs(a.d) * a.n);
}

// The taxes the services' people pay, in a group's loyalty target (interestTargets, sim.js): owners feel the
// upper rate as business does, clerks the middle rate, each by its share of the group's clout.
function svcTaxPull(c, p, f) {
  const S = c.svcPol;
  if (!S || !S.share || f === 'business' || f === 'workers') return 0;
  let own = 0, cl = 0;
  for (const key in S.share) { const w = S.share[key][f] || 0; if (key.endsWith(':owners')) own += w; else cl += w; }
  if (!(own + cl > 0)) return 0;
  return -(taxFelt(p, 'upper') - 0.25) * SVC_POL.TAX_K.owners * own - (taxFelt(p, 'middle') - 0.25) * SVC_POL.TAX_K.clerks * cl;
}

// ------------------------------------------------------------------ for the screens

// Each interest group's members from the services, by trade, for the politics screen:
// { group: [{ trade, role, who, n, clout (share of the group's clout) }] }.
function svcMembersByGroup(c) {
  const S = c.svcPol, out = {};
  if (!S || !S.share) return out;
  for (const key in S.share) {
    const [k, role] = key.split(':'), r = S.t[k], T = SVC_POL.TRADES[k];
    for (const f in S.share[key]) {
      const w = S.share[key][f];
      if (!(w > 0.0005)) continue;
      const mem = role === 'clerks' && f === 'workers', n = (S.heads && S.heads[key] && S.heads[key][f]) || 0;
      (out[f] = out[f] || []).push({ trade: k, role, who: mem ? `${T.clerks} in the union` : T[role], n, clout: w });
    }
  }
  for (const f in out) out[f].sort((a, b) => b.clout - a.clout);
  return out;
}

// The services' people at a glance: owners, clerks and hands, their pay against a clerk's going pay, the
// union, the share of the clout they carry. For the people screen's voices and the tests.
function svcPeopleSummary(c) {
  const S = c.svcPol;
  if (!S || !S.t) return null;
  const rows = SVC_TRADE_KEYS.map(k => {
    const r = S.t[k], T = SVC_POL.TRADES[k];
    return { k, T, owners: r.o, clerks: r.cl, hands: r.h, ownerPay: r.o > 0 ? r.P / r.o : 0, clerkPay: r.cl > 0 ? r.Wc / r.cl : 0, rel: r.cl > 0 ? r.Wc / r.cl / S.refClerk : 1, union: (c.clerkUnion && c.clerkUnion.by[k]) || 0 };
  });
  const cl = interestClout(c), raw = interestCloutRaw(c);
  let svc = 0, tot = 0;
  for (const f in raw.t) tot += raw.t[f];
  for (const key in (raw.blocs || {})) for (const f in raw.blocs[key].f) svc += raw.blocs[key].f[f];
  return { rows, refClerk: S.refClerk, union: (c.clerkUnion && c.clerkUnion.members) || 0, strike: c.clerkUnion && c.clerkUnion.strike, last: c.clerkUnion && c.clerkUnion.lastStrike, cloutShare: tot > 0 ? svc / tot : 0, middle: cl.intelligentsia };
}
