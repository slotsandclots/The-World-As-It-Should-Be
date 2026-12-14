'use strict';
// Spheres of influence, and great-power status earned (ROADMAP "Spheres of influence", step 1).
//
// A nation's influence over another is the sum of the ties the simulation already records, nothing declared:
//   debt     what the nation owes it: loans from its banks (payments.js, c.extDebt), state bonds its savers
//            and banks hold (fiscal.js, c.debt.foreign) and state loans still being repaid through the
//            reparations ledger (approaches.js, apLend), against the nation's yearly output
//   trade    the share of the nation's trade that goes to or comes from it, and at half the trade with the
//            other members of the economic bloc it leads (tradeflows.js, folded into a table of its own here)
//   pacts    an alliance, a military pact, a trade treaty, a shared market, and more when it leads them
//   ideas    how near their governments stand (the same distance relations read, sim.js ideoDist)
//   kin      the same people, or peoples of one family (ideas.js kinCultures)
//   memory   what the two did to each other and still remember (chronicle.js memoryRelation): loans,
//            relief, arms, mediation, or wars, conquests and rebels caught
//   terms    the conditions of its loans still in force (loanterms.js): its agents in the customs houses, its
//            goods entering duty-free, its works' orders, a budget ceiling it watches, a receivership
// The sum counts in full only from a power whose economy is well above the nation's: equals have ties,
// not influence. A nation is in a power's sphere when that power's influence clearly leads all others
// (a subject is always in its overlord's). Spheres are worked out each quarter.
//
// Great powers are earned: each quarter the world's independent nations are ranked by their army's
// strength, their output and the output of the nations in their sphere, each against the largest. As many
// as before (a quarter of the independent nations, at least three) are great powers; a power that holds
// the rank keeps it until a challenger is clearly ahead (incumbency, GP_KEEP), so the list changes as
// industry and spheres grow and shrink, not with every quarter's noise.
//
// What spheres change, through existing systems only (no new meter):
//   - war (worldwar.js entryWish): a nation stands by its patron in a war and seldom fights it; a patron
//     defends a client whose side is losing
//   - ideas (ideas.js tickIdeas): the patron's regime inspires its clients, as a neighbor's does
//   - loans (approaches.js): a client short of foreign currency asks its patron first, and a patron lends
//     on friendlier terms to keep it
//   - rebels: an AI patron whose client has turned against it and slipped out of its sphere pays for its
//     opposition (the "Fund Rebels" action, at its price and wait)
//
// game.spheres = { m, of: { clientId: { by, inf, lead, since, formal, weak } }, gp: [ids], gpSince: { id: month },
//                  tv: { "a:b": monthly trade value both ways, a < b }, acc: { "a:b": sum of the quarter's weeks },
//                  accN, first }
// Saved with the game (serializeGame), so a loaded game goes on exactly as one played through.

const SPHERE = {
  DEBT_PTS: 30, DEBT_FULL: 0.15,   // owed to a power, as a share of yearly output, at which the debt hold is full
  TRADE_PTS: 30, TRADE_FULL: 0.4,  // share of all trade with a power (and the bloc it leads) at which the trade hold is full
  BLOC_TRADE: 0.5,                 // trade with the other members of the economic bloc the power leads counts at half
  ALLY: 10, PACT: 6, PACT_LEAD: 6, TREATY: 3, MARKET: 3, MARKET_LEAD: 4, PACTS_CAP: 25,
  IDEAS_PTS: 10, IDEAS_SPAN: 1.2,  // governments this far apart (ideoDist) share nothing
  KIN_SAME: 10, KIN_FAMILY: 6,
  MEMORY_W: 0.8,                   // memoryRelation runs to ±15
  SIZE_SPAN: 1.5,                  // influence counts fully from an economy 2.5 times the nation's, not at all at parity
  JOIN: 20, LEAD: 10,              // a sphere: the leading influence at least JOIN, and LEAD ahead of the next
  STAY: 15, STAY_LEAD: 5,          // ... a nation already in a sphere stays while these hold
  TRADE_SMOOTH: 1 / 6,             // the trade table closes this share of the gap each month (about half a year)
  GP_SPHERE: 0.5,                  // weight of the sphere's output in the great-power score
  GP_KEEP: 0.88,                   // a great power keeps its rank until a challenger's score is above its own / GP_KEEP
  REBEL_CHANCE: 0.3,               // per quarter, the chance an AI patron funds the opposition in a client that turned on it
  REBEL_REL: -20,                  // ... when relations have fallen below this
  ENTRY: 0.01, ENTRY_LOSING: 30,   // a client's (or patron's) monthly wish to join a war at its patron's (client's) side
  AGAINST: 0.25,                   // a client's wish to fight its patron, as a share of what it would be
  IDEA_W: 0.8,                     // the patron's weight among those who inspire a client (a neighbor's is 1)
  LOAN_ASK: 2,                     // a client asks its patron for a loan this many times as readily
  LOAN_LEND: 0.5,                  // a patron's added wish to lend its client on friendly terms
};
const SPHERE_PART_KEYS = ['debt', 'trade', 'pacts', 'ideas', 'kin', 'memory', 'terms'];
const SPHERE_PART_LABELS = { debt: 'Debts owed to them', trade: 'Trade with them', pacts: 'Pacts and treaties', ideas: 'Kindred government', kin: 'Kinship', memory: 'Remembered acts', terms: 'Conditions of its loans' };

function sphereState(game) {
  return game.spheres || (game.spheres = { m: -1, of: {}, gp: null, gpSince: {}, tv: {}, acc: {}, accN: 0, first: true });
}
function sphereNation(game, x) { return x == null ? null : typeof x === 'object' ? x : game.countries[x] || null; }
function spherePairKey(a, b) { return a < b ? a + ':' + b : b + ':' + a; }

// ------------------------------------------------------------------ the trade table
// Each week's flows (tradeflows.js) summed per pair of nations, both ways, at world prices. The pair of a
// flow key ("from:to:good") is looked up once and remembered.
const SPHERE_PAIR_OF = new Map();
function spherePairOfFlow(k) {
  let p = SPHERE_PAIR_OF.get(k);
  if (p === undefined) {
    const i = k.indexOf(':'), j = k.indexOf(':', i + 1);
    p = spherePairKey(+k.slice(0, i), +k.slice(i + 1, j));
    SPHERE_PAIR_OF.set(k, p);
  }
  return p;
}
function tickSphereTrade(game) {
  const F = game._flows;
  if (!F || !F.map) return;
  const S = sphereState(game), acc = S.acc || (S.acc = {});
  for (const k in F.map) {
    const v = F.map[k][1];
    if (!(v > 0)) continue;
    const p = spherePairOfFlow(k);
    acc[p] = (acc[p] || 0) + v;
  }
  S.accN = (S.accN || 0) + 1;
}
function foldSphereTrade(S) {
  if (!(S.accN > 0)) return;
  const tv = S.tv || (S.tv = {}), acc = S.acc || {}, n = S.accN;
  const empty = !Object.keys(tv).length, k = smooth(SPHERE.TRADE_SMOOTH);
  for (const p in tv) if (!(p in acc)) { tv[p] *= 1 - k; if (tv[p] < 1e-7) delete tv[p]; }
  for (const p in acc) { const v = acc[p] / n; tv[p] = empty ? v : (tv[p] || 0) + (v - (tv[p] || 0)) * k; }
  S.acc = {}; S.accN = 0;
}

// ------------------------------------------------------------------ influence
// What every influence reads that is not one pair's alone: each nation's whole trade and what each owes
// to whom. Built once per refresh (and once per month and week for the interface).
const SPHERE_CTX = typeof WeakMap === 'function' ? new WeakMap() : null;
function sphereCtx(game, fresh) {
  const key = game.month * 4 + (game.week || 0);
  const hit = !fresh && SPHERE_CTX && SPHERE_CTX.get(game);
  if (hit && hit.key === key && hit.tv === (game.spheres && game.spheres.tv) && hit.chron === (game.chronicle || []).length) return hit;
  const S = game.spheres, tv = (S && S.tv) || {};
  const tot = {};
  for (const p in tv) {
    const i = p.indexOf(':'), a = +p.slice(0, i), b = +p.slice(i + 1);
    tot[a] = (tot[a] || 0) + tv[p]; tot[b] = (tot[b] || 0) + tv[p];
  }
  const owed = {};
  const add = (client, lender, v) => { if (v > 1e-9 && lender !== client) { const k = client + ':' + lender; owed[k] = (owed[k] || 0) + v; } };
  for (const C of game.countries) {
    if (!C.alive) continue;
    for (const k in C.extDebt || {}) add(C.id, +k, C.extDebt[k] || 0);
    const pl = (C.econ && C.econ.pl > 1e-6) ? C.econ.pl : 1;
    if (C.debt && C.debt.foreign) for (const k in C.debt.foreign) add(C.id, +k, (C.debt.foreign[k] || 0) / pl);
  }
  for (const r of game.reparations || []) {
    if (!r.loan) continue;
    const C = game.countries[r.from];
    if (!C || !C.alive) continue;
    // Installments to come, arrears and a receivership's balance (loanterms.js).
    if (typeof loanOwedW === 'function') add(r.from, r.to, loanOwedW(game, r));
    else if (r.months > 0) add(r.from, r.to, r.amount * r.months / ((C.econ && C.econ.pl > 1e-6) ? C.econ.pl : 1));
  }
  const ctx = { key, tv, tot, owed, chron: (game.chronicle || []).length };
  if (SPHERE_CTX && !fresh) SPHERE_CTX.set(game, ctx);
  return ctx;
}

// The influence of `patron` over `client` (ids or nations): { total, raw, size, parts: { debt, trade, pacts,
// ideas, kin, memory }, owed, tradeShare }. A stable signature: the war aims of AI nations read it too.
function influenceOf(game, patron, client, ctx) {
  const P = sphereNation(game, patron), C = sphereNation(game, client);
  const out = { total: 0, raw: 0, size: 0, parts: { debt: 0, trade: 0, pacts: 0, ideas: 0, kin: 0, memory: 0, terms: 0 }, owed: 0, tradeShare: 0 };
  if (!P || !C || P.id === C.id || !P.alive || !C.alive) return out;
  ctx = ctx || sphereCtx(game);
  const parts = out.parts;
  // Debt: what the client owes the patron, against its yearly output.
  const owed = ctx.owed[C.id + ':' + P.id] || 0;
  out.owed = owed;
  parts.debt = SPHERE.DEBT_PTS * Math.min(1, owed / Math.max(0.01, C.gdp) / SPHERE.DEBT_FULL);
  // Trade: the share of the client's trade with the patron, and at half with the rest of the market the patron leads.
  const T = ctx.tot[C.id] || 0;
  if (T > 0) {
    let s = (ctx.tv[spherePairKey(C.id, P.id)] || 0) / T;
    const eb = typeof economicBloc === 'function' ? economicBloc(game, P.id) : null;
    if (eb && eb.leader === P.id) for (const m of eb.members) if (m !== P.id && m !== C.id) s += SPHERE.BLOC_TRADE * (ctx.tv[spherePairKey(C.id, m)] || 0) / T;
    out.tradeShare = s;
    parts.trade = SPHERE.TRADE_PTS * Math.min(1, s / SPHERE.TRADE_FULL);
  }
  // Pacts and treaties.
  let pacts = 0;
  if (C.allies.includes(P.id)) pacts += SPHERE.ALLY;
  const mb = typeof militaryBloc === 'function' ? militaryBloc(game, C.id) : null;
  if (mb && mb.members.includes(P.id)) pacts += SPHERE.PACT + (mb.leader === P.id ? SPHERE.PACT_LEAD : 0);
  if ((C.trade || []).includes(P.id)) pacts += SPHERE.TREATY;
  const cb = typeof economicBloc === 'function' ? economicBloc(game, C.id) : null;
  if (cb && cb.members.includes(P.id)) pacts += SPHERE.MARKET + (cb.leader === P.id ? SPHERE.MARKET_LEAD : 0);
  parts.pacts = Math.min(SPHERE.PACTS_CAP, pacts);
  // Ideas: how near the two governments stand.
  parts.ideas = SPHERE.IDEAS_PTS * clamp(1 - ideoDist(GOVS[C.gov], GOVS[P.gov]) / SPHERE.IDEAS_SPAN, 0, 1);
  // Kinship.
  parts.kin = C.culture === P.culture ? SPHERE.KIN_SAME : typeof kinCultures === 'function' && kinCultures(game, C.culture, P.culture) ? SPHERE.KIN_FAMILY : 0;
  // What they remember of each other.
  parts.memory = typeof memoryRelation === 'function' ? memoryRelation(game, C.id, P.id) * SPHERE.MEMORY_W : 0;
  // The conditions of its loans still in force.
  parts.terms = typeof loanTermsTie === 'function' ? loanTermsTie(game, P, C) : 0;
  let raw = 0;
  for (const k of SPHERE_PART_KEYS) raw += parts[k];
  out.raw = raw;
  // Only a larger economy turns ties into influence; nations at war have none over each other.
  out.size = clamp((P.gdp / Math.max(1e-6, C.gdp) - 1) / SPHERE.SIZE_SPAN, 0, 1);
  if (typeof atWarWith === 'function' && atWarWith(game, P.id, C.id)) out.size = 0;
  out.total = Math.max(0, raw) * out.size;
  return out;
}

// Every power's influence over one nation, largest first: [{ id, inf }] (inf: influenceOf's result).
function influencesOver(game, client, ctx) {
  const C = sphereNation(game, client);
  if (!C || !C.alive) return [];
  ctx = ctx || sphereCtx(game);
  const out = [];
  for (const P of game.countries) {
    if (!P.alive || P.id === C.id || P.overlord != null || !(P.gdp > C.gdp)) continue;
    const inf = influenceOf(game, P, C, ctx);
    if (inf.total > 0.05) out.push({ id: P.id, inf });
  }
  return out.sort((a, b) => b.inf.total - a.inf.total);
}

// ------------------------------------------------------------------ readers
function sphereRecord(game, id) {
  const S = game.spheres, r = S && S.of && S.of[id];
  if (!r) return null;
  const P = game.countries[r.by], C = game.countries[id];
  return P && P.alive && C && C.alive ? r : null;
}
// The power whose sphere a nation is in (its id), or null.
function spherePatron(game, id) { const r = sphereRecord(game, id); return r ? r.by : null; }
// The nations in a power's sphere (ids), subjects included.
function sphereOf(game, patron) {
  const S = game.spheres, pid = typeof patron === 'object' ? patron.id : patron, out = [];
  if (!S || !S.of) return out;
  for (const k in S.of) if (S.of[k].by === pid && sphereRecord(game, +k)) out.push(+k);
  return out;
}

// ------------------------------------------------------------------ great powers
// The old ranking (strength and output, each against the largest): a game's first months, before the first
// quarter's spheres, and old saves until then.
function legacyGreatPowers(game) {
  const alive = game.countries.filter(c => c.alive && c.overlord == null);
  const n = Math.max(3, Math.round(alive.length / 4));
  let ms = 0.001, mg = 0.001;
  for (const c of alive) { ms = Math.max(ms, strength(c)); mg = Math.max(mg, c.gdp); }
  return alive.map(c => [c.id, strength(c) / ms + c.gdp / mg]).sort((a, b) => b[1] - a[1]).slice(0, n).map(x => x[0]);
}
// Each independent nation's claim to great-power rank: { id, str, gdp, sphere, score } (each part against the largest).
function greatPowerScores(game, of) {
  const alive = game.countries.filter(c => c.alive && c.overlord == null);
  let ms = 0.001, mg = 0.001;
  for (const c of alive) { ms = Math.max(ms, strength(c)); mg = Math.max(mg, c.gdp); }
  const sph = {};
  for (const k in of || {}) { const C = game.countries[k]; if (C && C.alive) sph[of[k].by] = (sph[of[k].by] || 0) + C.gdp; }
  return alive.map(c => {
    const str = strength(c) / ms, gdp = c.gdp / mg, sphere = SPHERE.GP_SPHERE * (sph[c.id] || 0) / mg;
    return { id: c.id, str, gdp, sphere, score: str + gdp + sphere };
  }).sort((a, b) => b.score - a.score);
}
function earnGreatPowers(game, of, held) {
  const scores = greatPowerScores(game, of);
  const n = Math.min(scores.length, Math.max(3, Math.round(scores.length / 4)));
  const was = new Set(held || []);
  return scores.map(s => ({ id: s.id, eff: s.score / (was.has(s.id) ? SPHERE.GP_KEEP : 1) })).sort((a, b) => b.eff - a.eff || a.id - b.id).slice(0, n).map(s => s.id);
}

// ------------------------------------------------------------------ the quarterly refresh
function refreshSpheres(game) {
  const S = sphereState(game);
  foldSphereTrade(S);
  const ctx = sphereCtx(game, true);
  const prev = S.of || {}, of = {};
  const first = !!S.first || S.m < 0;
  for (const C of game.countries) {
    if (!C.alive) continue;
    const was = prev[C.id];
    if (C.overlord != null && game.countries[C.overlord] && game.countries[C.overlord].alive) {
      of[C.id] = { by: C.overlord, inf: null, lead: null, formal: true, since: was && was.by === C.overlord ? was.since : game.month };
      continue;
    }
    let best = null, bi = 0, second = 0;
    for (const P of game.countries) {
      if (!P.alive || P.id === C.id || P.overlord != null || !(P.gdp > C.gdp)) continue;
      const v = influenceOf(game, P, C, ctx).total;
      if (v > bi) { second = bi; bi = v; best = P; } else if (v > second) second = v;
    }
    const stays = !!(best && was && !was.formal && was.by === best.id);
    if (best && bi >= (stays ? SPHERE.STAY : SPHERE.JOIN) && bi - second >= (stays ? SPHERE.STAY_LEAD : SPHERE.LEAD)) {
      of[C.id] = { by: best.id, inf: Math.round(bi * 10) / 10, lead: Math.round((bi - second) * 10) / 10, since: stays ? was.since : game.month };
    } else if (was && !was.formal && !was.weak && game.countries[was.by] && game.countries[was.by].alive && !atWarWith(game, was.by, C.id)) {
      // A nation slipping away is still counted in the sphere for one more quarter: one bad quarter is not a break.
      const v = influenceOf(game, was.by, C, ctx).total;
      of[C.id] = { by: was.by, inf: Math.round(v * 10) / 10, lead: Math.round((v - (best && best.id !== was.by ? bi : second)) * 10) / 10, since: was.since, weak: 1 };
    }
  }
  const heldBefore = S.gp || legacyGreatPowers(game);
  const gp = earnGreatPowers(game, of, heldBefore);
  if (!first) {
    sphereNews(game, prev, of);
    greatPowerNews(game, heldBefore, gp);
    patronsAct(game, prev, of);
  }
  S.gpSince = S.gpSince || {};
  for (const k in S.gpSince) if (!gp.includes(+k)) delete S.gpSince[k];
  for (const id of gp) if (S.gpSince[id] == null) S.gpSince[id] = first && heldBefore.includes(id) ? 0 : game.month;
  S.of = of; S.gp = gp; S.m = game.month; S.first = false;
  game._gpMonth = -1; // the month's cached list (worldwar.js greatPowers) is read afresh
}

// News of a nation entering or leaving a sphere: where a great power or the player is concerned.
function sphereNews(game, prev, of) {
  const gpSet = new Set(game.spheres && game.spheres.gp || []);
  const P = game.player;
  for (const C of game.countries) {
    if (!C.alive || C.overlord != null) continue;
    const a = prev[C.id] && !prev[C.id].formal ? prev[C.id].by : null, b = of[C.id] && !of[C.id].formal ? of[C.id].by : null;
    if (a === b) continue;
    const A = a != null ? game.countries[a] : null, B = b != null ? game.countries[b] : null;
    const concerns = [C.id, a, b].includes(P) && P >= 0;
    if (!concerns && !(A && gpSet.has(A.id)) && !(B && gpSet.has(B.id))) continue;
    const why = B ? sphereWhy(game, B, C) : '';
    const text = B && A && A.alive ? `${C.name} drifts from the sphere of ${A.name} into that of ${B.name}${why}.`
      : B ? `${C.name} falls into the sphere of ${B.name}${why}.`
      : A && A.alive ? `${C.name} slips out of the sphere of ${A.name}.` : null;
    if (!text) continue;
    logNews(game, text, 'diplo', [C.id, a, b].filter(x => x != null));
    if (concerns) toastPlayer(game, text, (b === P || (C.id === P && b == null)) ? 'good' : 'bad');
  }
}
// The largest ties behind an influence, for news: ", which holds its debts and a third of its trade".
function sphereWhy(game, P, C) {
  const inf = influenceOf(game, P, C);
  const top = SPHERE_PART_KEYS.filter(k => inf.parts[k] >= 6).sort((x, y) => inf.parts[y] - inf.parts[x]).slice(0, 2);
  const say = { debt: 'holds its debts', trade: `takes ${Math.round(inf.tradeShare * 100)}% of its trade`, pacts: 'is bound to it by treaty', ideas: 'is governed alike', kin: 'is kin to its people', memory: 'has earned its gratitude', terms: 'holds it to the conditions of its loans' };
  return top.length ? `, which ${top.map(k => say[k]).join(' and ')}` : '';
}
function greatPowerNews(game, before, after) {
  for (const id of after) if (!before.includes(id)) {
    const c = game.countries[id];
    logNews(game, `${c.name} is now counted among the great powers.`, 'diplo', [id]);
    if (id === game.player) toastPlayer(game, 'We are now counted among the great powers.', 'good');
  }
  for (const id of before) if (!after.includes(id)) {
    const c = game.countries[id];
    if (!c || !c.alive) continue;
    logNews(game, `${c.name} is no longer counted among the great powers.`, 'diplo', [id]);
    if (id === game.player) toastPlayer(game, 'We are no longer counted among the great powers.', 'bad');
  }
}

// An AI patron whose client has slipped out of its sphere and turned against it pays for its opposition:
// the "Fund Rebels" action, at its price and its wait, by the same rules as the AI's other insurgencies (balance.js).
function patronsAct(game, prev, of) {
  const D = typeof difficulty === 'function' ? difficulty(game) : { insurgency: 1 };
  if (!(D.insurgency > 0) || typeof DIPLO_ACTIONS === 'undefined') return;
  const REBELS = actionEntry(DIPLO_ACTIONS, 'rebels');
  if (!REBELS) return;
  for (const k in prev) {
    const was = prev[k], C = game.countries[+k], P = game.countries[was.by];
    if (was.formal || !C || !C.alive || !P || !P.alive || P.id === game.player || (of[k] && of[k].by === P.id)) continue;
    if (C.gov === P.gov || relation(game, P.id, C.id) >= SPHERE.REBEL_REL || atWarWith(game, P.id, C.id) || P.stability < 45) continue;
    if (costOk(P, REBELS) || actionWait(game, P, REBELS, C, { scope: 'diplo' })) continue;
    if (!game.rng.chance(Math.min(0.9, SPHERE.REBEL_CHANCE * D.insurgency))) continue;
    payCost(P, REBELS, C);
    recordActionWait(game, P, REBELS, C, { scope: 'diplo' });
    adjust(C, { stability: -8, unrest: 12 });
    if (typeof noteRebelPatron === 'function') noteRebelPatron(game, C, P);
    (game.stats = game.stats || {}).patronRebels = (game.stats.patronRebels || 0) + 1;
    if (game.rng.chance(0.35)) {
      addRel(game, P.id, C.id, -40);
      if (typeof chronicle === 'function') chronicle(game, 'rebelsCaught', [P.id, C.id], 0.6);
      logNews(game, `${C.name} accuses ${P.name} of arming its opposition after it turned away from ${P.adj || P.name} influence.`, 'diplo', [P.id, C.id]);
    }
    if (C.id === game.player) toastPlayer(game, `Dissidents armed from abroad are stirring up trouble in our provinces since we slipped out of ${P.name}'s sphere.`, 'bad');
  }
}

// ------------------------------------------------------------------ hooks for other systems
// How much a lender cares to keep a borrower: 1 for a nation in its sphere, else 0 (approaches.js).
function sphereStake(game, lender, borrower) {
  const L = sphereNation(game, lender), B = sphereNation(game, borrower);
  return L && B && spherePatron(game, B.id) === L.id ? 1 : 0;
}

// An influence's ties in words, largest first: "trade 21 (35% of its trade) · pacts 9 · ideas 7".
function sphereBreakdownText(inf) {
  const bits = SPHERE_PART_KEYS.filter(k => Math.abs(inf.parts[k]) >= 0.5).sort((x, y) => Math.abs(inf.parts[y]) - Math.abs(inf.parts[x])).map(k => {
    const v = Math.round(inf.parts[k]);
    const note = k === 'trade' ? ` (${Math.round(inf.tradeShare * 100)}% of its trade)` : k === 'debt' && inf.owed > 0 ? ` ($${inf.owed.toFixed(1)}B owed)` : '';
    return `${SPHERE_PART_LABELS[k].toLowerCase()} ${v > 0 ? '+' : ''}${v}${note}`;
  });
  if (inf.size < 0.995) bits.push(`× ${inf.size.toFixed(2)} for the size of its economy against theirs`);
  return bits.join(' · ') || 'no ties';
}
