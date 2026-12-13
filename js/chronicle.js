'use strict';
// Structured history records (Living histories; Order item 19, first pass).
//
// The world's history as data the simulation can ask about, not only sentences it can print. Each record
// is written where the thing happens, next to its news line:
//   { t: type, a: [actor nation ids], p: [province ids], m: month, x: magnitude (0–1, how big), d: { details } }
// Types so far: firstRailway (a nation's first railway opens; infra.js), war, warEnd, capitulation, regime, civilWar, secession, bankCrisis, firmFailed, firmRescued (14b step 6), default, leftGold, law,
// election, alliance, allianceBroken, annexation, famine, removal (a deportation, expulsion or massacre,
// naming the people's kin state), worldWar (every nation in it), peaceConference (the victors and losers),
// succession (a ruler's death and who follows), blocFounded, blocJoin (all members), blocLeave (the one who
// left or was expelled, and the members), refugees (a flight across a border taken in) and borderClosed (turned back).
// treatyBroken (a disarmament limit torn up: the one who rearms and those who set it; or a peace treaty's terms
// repudiated or defaulted on: the loser, then the victor; d: { treaty, id, cl }; treaties.js).
// peaceTerms (a peace treaty with terms: the victor, then the loser; d: { treaty, id, how, cl }), treatyKept (the
// loser, then the victor), forgiven (the victor, then the loser) (treaties.js).
// colonized, expedition, claimDispute (claiming land, colonize.js), colonyRising (a colony's people against its
// garrison: d.won when they took the land back), forcedLabor (a year's dead on a colony's works under bound or forced
// labour, naming the people's state when it lives).
// embargo (a good cut off: the embargoer, then its target; d: { g, dir }; embargo.js).
// Great-power crises (greatcrises.js): powerCrisis (the sides when it opens), crisisConference (everyone at it),
// ceded (the taker and the giver), backDown (the one who yielded and the winners), abandoned (the protector
// and its client), stoodBy / stoodAgainst (a power and the leader it backed or opposed).
// refugeeAid (a gift for a host's refugees: the donor, the host), aidRefused and aidBroken (terms on that aid refused
// or broken: the host, the donor; refugees.js).
// Refugee records are written with the refugees' news, at most every six months for a flow.
// Readers: `chronicleOf` filters the records; `memoryBetween` weighs what two nations did to each other by
// size, age and kind (grievance or goodwill) (for the diplomatic memory of AI ambitions, item 20); the balance report counts them. The
// newspaper and the history book will read them next (item 21). Saves keep every record (they are small);
// the text log stays capped.

const CHRONICLE = { KEEP: 6000, HALF_LIFE: 20 * RHYTHM.YEAR }; // in months: memory fades by half in twenty years

function chronicle(game, t, actors, x, d, provinces) {
  const r = { t, a: (actors || []).filter(id => id != null && id >= 0), m: game.month, x: +clamp(x == null ? 0.5 : x, 0, 1).toFixed(3) };
  if (provinces && provinces.length) r.p = provinces;
  if (d) r.d = d;
  (game.chronicle = game.chronicle || []).push(r);
  if (game.chronicle.length > CHRONICLE.KEEP) game.chronicle.splice(0, game.chronicle.length - CHRONICLE.KEEP);
  return r;
}

// Records matching a filter: { t (type or list of types), actor, between: [a, b], since (month) }.
function chronicleOf(game, f) {
  f = f || {};
  const types = f.t == null ? null : Array.isArray(f.t) ? f.t : [f.t];
  return (game.chronicle || []).filter(r =>
    (!types || types.includes(r.t)) && (f.since == null || r.m >= f.since) &&
    (f.actor == null || r.a.includes(f.actor)) &&
    (!f.between || (r.a.includes(f.between[0]) && r.a.includes(f.between[1]))));
}

// What lies between two nations: the records naming both, each weighed by its size and fading by half
// every twenty years. `weight` counts every kind of record alike (how much lies between them); `hostile`
// and `friendly` split it by kind, each kind weighed by how much it is remembered (RECORD_MEMORY): a war, a
// conquest or a broken alliance as a grievance, an alliance as goodwill; a record that is neither (a law,
// an election naming both) counts only in `weight`. `net` is friendly less hostile.
// Returns { weight, hostile, friendly, net, records }.
const RECORD_MEMORY = {
  war: -1, capitulation: -1, annexation: -1, civilWar: -1, secession: -0.8, allianceBroken: -0.6, default: -0.4, removal: -1,
  // A world war and its peace name both sides at once, so they are neither (readers split them by `d`).
  alliance: 1, blocJoin: 0.5, refugees: 0.3, blocLeave: -0.5, borderClosed: -0.6, treatyBroken: -0.8,
  // Land claimed where a native state's people live (colonize.js), and two nations racing for one province.
  colonized: -1, claimDispute: -0.5,
  // A colony's people risen against the garrison (colonize.js, step 3), naming their state when it lives.
  colonyRising: -0.8,
  // A year of a colony's people worked to death (colonize.js, step 4).
  forcedLabor: -0.8,
  // An embargo (embargo.js): the nation that cut a good off, and its target.
  embargo: -0.6,
  // Loans between states (loanterms.js): a default on one, and a lender's agents in the customs houses.
  loanDefault: -0.4, receivership: -0.8,
  // Great-power crises (greatcrises.js): land ceded at a conference or under pressure, a power that backed down
  // (a grievance against the winners), a protector that abandoned its client, and the sides powers took.
  ceded: -0.8, backDown: -0.5, abandoned: -0.8, stoodBy: 0.6, stoodAgainst: -0.4,
  marriage: 1, marriageBroken: -0.6, crownDenied: -0.8,
  // Peace treaties (treaties.js): terms dictated (the victor first), carried out (the loser first), forgiven.
  peaceTerms: -0.5, treatyKept: 0.4, forgiven: 0.6,
};
// The nation a group record is about: the one who joined or left a bloc, or tore up a treaty (null: all alike).
function recordPrincipal(r) {
  if (r.t === 'blocJoin') return r.d && r.d.joined != null ? r.d.joined : null;
  if (r.t === 'blocLeave') return r.d && r.d.left != null ? r.d.left : null;
  if (r.t === 'treatyBroken' || r.t === 'embargo' || r.t === 'peaceTerms' || r.t === 'treatyKept' || r.t === 'forgiven') return r.a[0];
  if (r.t === 'ceded' || r.t === 'backDown' || r.t === 'abandoned' || r.t === 'stoodBy' || r.t === 'stoodAgainst') return r.a[0];
  return null;
}
function memoryBetween(game, a, b) {
  const recs = chronicleOf(game, { between: [a, b] });
  let w = 0, hostile = 0, friendly = 0;
  for (const r of recs) {
    const v = r.x * Math.pow(0.5, (game.month - r.m) / CHRONICLE.HALF_LIFE), who = recordPrincipal(r);
    // A record naming a group (a bloc, the setters of a treaty) is a grievance or goodwill only between the one
    // who acted and the others, not among the others themselves (two members a third left stay as they were).
    const k = who == null || who === a || who === b ? RECORD_MEMORY[r.t] || 0 : 0;
    w += v;
    if (k < 0) hostile -= k * v; else if (k > 0) friendly += k * v;
  }
  return { weight: w, hostile, friendly, net: friendly - hostile, records: recs };
}

// ------------------------------------------------------------------ diplomatic memory
// (ROADMAP "Deeper diplomacy and trade", step 2.) Relations follow a target recomputed every month from what
// two nations are today (relationTarget, sim.js); this is the part of that target they owe to what was done.
// Every remembered record adds trust or a grudge, weighed by its size, fading at its own pace: peoples
// remember a conquest for a generation, governments a snub for a few years. Slights between governments
// (a denunciation, a broken alliance, a refused call to arms, a loan, relief) fade twice as fast once
// either nation has a new leader; wars, conquests and massacres do not.
const DIPLO_MEMORY = {
  SCALE: 12,  // relation points per unit of remembered magnitude
  CAP: 15,    // at most this many points either way
  LEADER_FADE: 2, // personal records fade this many times faster under a new leader
};
// type: [sign (grudge < 0 < trust), half-life in years, personal (fades with a new leader)]
const DIPLO_MEMORY_KINDS = {
  war: [-1, 20, false], capitulation: [-1, 25, false], annexation: [-1, 30, false], removal: [-1, 30, false],
  civilWar: [-0.5, 15, false], secession: [-0.5, 15, false], default: [-0.4, 10, true],
  allianceBroken: [-0.6, 8, true], blocLeave: [-0.5, 8, true], borderClosed: [-0.6, 6, true], treatyBroken: [-0.8, 10, true],
  alliance: [1, 10, true], blocJoin: [0.5, 10, true], refugees: [0.3, 8, false],
  // Land claimed where a native state's people live (colonize.js) is remembered as a conquest; a race for land less.
  colonized: [-1, 30, false], claimDispute: [-0.5, 8, true], colonyRising: [-0.8, 25, false], forcedLabor: [-0.8, 30, false],
  // Acts of diplomacy (approaches.js, sim.js): each names the nation that acted first.
  denounced: [-0.6, 4, true], rebelsCaught: [-1, 10, true], refusedCall: [-1, 10, true], tributePaid: [-0.8, 12, false],
  aid: [1, 10, false], loan: [1, 6, true], armsSent: [1, 8, true], mediated: [1, 8, true],
  // A good cut off by embargo (embargo.js): a government's act, remembered for some years.
  embargo: [-0.7, 6, true],
  // Great-power crises (greatcrises.js), each naming first the nation that acted.
  ceded: [-0.8, 25, false], backDown: [-0.5, 10, true], abandoned: [-1, 12, true], stoodBy: [0.6, 8, true], stoodAgainst: [-0.4, 8, true],
  // Refugee aid (refugees.js): a gift for the refugees a host shelters (the donor first), terms on aid refused or
  // broken (the host first).
  refugeeAid: [1, 8, true], aidRefused: [-0.4, 4, true], aidBroken: [-0.8, 8, true],
  // Royal houses (matches.js): a marriage between them (fading only once it ends, twice as slowly if it had
  // children), one broken by a war or an annulment, and a crown that passed a claimant by.
  marriage: [1, 10, false], marriageBroken: [-0.6, 10, false], crownDenied: [-0.8, 15, false],
  // A defaulted loan's customs taken over by the lender (loanterms.js; the lender first): a humiliation that lasts.
  receivership: [-0.8, 15, false],
  // A state loan defaulted on (loanterms.js; the defaulter first), weighed as a default on bonds.
  loanDefault: [-0.4, 10, true],
  // Peace treaties (treaties.js): the terms a victor dictated, remembered by the people as long as a war; a treaty
  // carried out to the end, and reparations forgiven, remembered by the governments.
  peaceTerms: [-0.6, 20, false], treatyKept: [0.6, 10, true], forgiven: [1, 10, true],
};
const DIPLO_MEMORY_LABELS = {
  war: 'the war', capitulation: 'a capitulation', annexation: 'a conquest', removal: 'the expulsion of their kin', civilWar: 'sides taken in a civil war',
  secession: 'sides taken in a secession', default: 'a default on debts owed', allianceBroken: 'a broken alliance', blocLeave: 'a bloc left in anger',
  borderClosed: 'refugees turned back', treatyBroken: 'a broken treaty', alliance: 'an alliance', blocJoin: 'a bloc joined together',
  refugees: 'refugees sheltered', denounced: 'a public denunciation', rebelsCaught: 'rebels funded', refusedCall: 'a call to arms refused',
  tributePaid: 'tribute extorted', aid: 'famine relief', loan: 'a loan in hard times', armsSent: 'arms in wartime', mediated: 'a peace brokered',
  colonized: 'the land of their kin taken', claimDispute: 'a race for the same land', colonyRising: 'a rising of their people put down', forcedLabor: 'their people worked to death', embargo: 'an embargo',
  ceded: 'land taken in a crisis', backDown: 'a humiliation in a crisis', abandoned: 'abandoned in a crisis', stoodBy: 'stood by them in a crisis', stoodAgainst: 'stood against them in a crisis',
  refugeeAid: 'aid for the refugees they shelter', aidRefused: 'the terms of their aid refused', aidBroken: 'a promise for aid broken',
  marriage: 'a royal marriage', marriageBroken: 'a royal marriage broken', crownDenied: 'a crown denied to their blood',
  receivership: 'their customs taken for a debt',
  loanDefault: 'a state loan defaulted on',
  peaceTerms: 'a peace dictated', treatyKept: 'a treaty carried out', forgiven: 'reparations forgiven',
};
function memoryPrincipal(r) {
  if (r.t === 'default' || r.t === 'loanDefault' || r.t === 'crownDenied' || DIPLO_MEMORY_KINDS[r.t] && ['denounced', 'rebelsCaught', 'refusedCall', 'tributePaid', 'aid', 'loan', 'armsSent', 'mediated', 'ceded', 'backDown', 'abandoned', 'stoodBy', 'stoodAgainst', 'refugeeAid', 'aidRefused', 'aidBroken', 'receivership', 'peaceTerms', 'treatyKept', 'forgiven'].includes(r.t)) return r.a[0];
  return recordPrincipal(r);
}
// Leader changes, as the diplomatic memory reads them: each nation keeps the months its leader changed
// (any succession: a death, an election, a coup, a revolution), noticed once a month (tickDiplomacy).
const LEADER_CHANGES_KEEP = 24;
function noteLeaderChanges(game) {
  for (const c of game.countries) {
    if (!c.alive || !c.leader) continue;
    if (c.memLeader == null) { c.memLeader = c.leader.id; continue; }
    if (c.memLeader === c.leader.id) continue;
    c.memLeader = c.leader.id;
    const L = (c.leaderChanges = c.leaderChanges || []);
    L.push(game.month);
    if (L.length > LEADER_CHANGES_KEEP) L.splice(0, L.length - LEADER_CHANGES_KEEP);
  }
}
// The first month after m in which either nation's leader changed (null: neither has).
function firstLeaderChangeAfter(A, B, m) {
  let first = null;
  for (const X of [A, B]) for (const t of X.leaderChanges || []) if (t > m) { if (first == null || t < first) first = t; break; }
  return first;
}
// How much of a record is still remembered between nations A and B (objects), from 0 to its magnitude.
// A personal record fades LEADER_FADE times as fast from the first leader change after it, on either side.
function memoryLeft(game, r, A, B) {
  const k = DIPLO_MEMORY_KINDS[r.t];
  let age = game.month - r.m;
  // A royal marriage is remembered from the day it ends (matches.js): while the couple lives and both houses reign it does not fade.
  if (r.t === 'marriage' && r.d) age = r.d.end == null ? 0 : game.month - r.d.end;
  if (k[2]) {
    const since = firstLeaderChangeAfter(A, B, r.m);
    if (since != null && since <= game.month) age += (DIPLO_MEMORY.LEADER_FADE - 1) * (game.month - since);
  }
  return r.x * Math.pow(0.5, age / (k[1] * RHYTHM.YEAR * (r.t === 'marriage' && r.d && r.d.kids ? 2 : 1)));
}
function memPairKey(a, b) { return a < b ? a * 4096 + b : b * 4096 + a; }
// Every pair's remembered net (trust less grudges), in one pass over the chronicle; cached for the month.
const MEMORY_CACHE = typeof WeakMap === 'function' ? new WeakMap() : null;
function memoryTable(game) {
  const ch = game.chronicle || [];
  const hit = MEMORY_CACHE && MEMORY_CACHE.get(game);
  // The cache is fresh while no leader has changed since it was made (the latest change month, summed).
  let lc = 0; for (const c of game.countries) { const L = c.leaderChanges; if (L && L.length) lc += L[L.length - 1] + L.length; }
  if (hit && hit.month === game.month && hit.len === ch.length && hit.lc === lc) return hit.map;
  const map = new Map();
  for (const r of ch) {
    const k = DIPLO_MEMORY_KINDS[r.t];
    if (!k || !(r.x > 0) || r.a.length < 2) continue;
    const who = memoryPrincipal(r);
    const pairs = [];
    if (who != null) { for (const o of r.a) if (o !== who) pairs.push([who, o]); }
    else for (let i = 0; i < r.a.length; i++) for (let j = i + 1; j < r.a.length; j++) pairs.push([r.a[i], r.a[j]]);
    for (const [a, b] of pairs) {
      const A = game.countries[a], B = game.countries[b];
      if (!A || !B || a === b) continue;
      const key = memPairKey(a, b);
      map.set(key, (map.get(key) || 0) + k[0] * memoryLeft(game, r, A, B));
    }
  }
  if (MEMORY_CACHE) MEMORY_CACHE.set(game, { month: game.month, len: ch.length, lc, map });
  return map;
}
// The remembered part of the relations target between nations a and b (ids), in relation points.
function memoryRelation(game, a, b) {
  const net = memoryTable(game).get(memPairKey(a, b)) || 0;
  return clamp(net * DIPLO_MEMORY.SCALE, -DIPLO_MEMORY.CAP, DIPLO_MEMORY.CAP);
}
// What two nations remember of each other, largest first, for the relations breakdown:
// [{ t, m, label, pts }] where pts is the record's share of the relations target (before the cap).
function memoryItems(game, a, b) {
  const A = game.countries[a], B = game.countries[b];
  if (!A || !B) return [];
  const out = [];
  for (const r of chronicleOf(game, { between: [a, b] })) {
    const k = DIPLO_MEMORY_KINDS[r.t];
    if (!k) continue;
    const who = memoryPrincipal(r);
    if (who != null && who !== a && who !== b) continue;
    const pts = k[0] * memoryLeft(game, r, A, B) * DIPLO_MEMORY.SCALE;
    if (Math.abs(pts) >= 0.5) out.push({ t: r.t, m: r.m, by: who, label: DIPLO_MEMORY_LABELS[r.t] || r.t, pts });
  }
  return out.sort((x, y) => Math.abs(y.pts) - Math.abs(x.pts));
}
