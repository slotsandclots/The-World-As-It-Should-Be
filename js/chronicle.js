'use strict';
// Structured history records (Living histories; Order item 19, first pass).
//
// The world's history as data the simulation can ask about, not only sentences it can print. Each record
// is written where the thing happens, next to its news line:
//   { t: type, a: [actor nation ids], p: [province ids], m: month, x: magnitude (0–1, how big), d: { details } }
// Types so far: war, warEnd, capitulation, regime, civilWar, secession, bankCrisis, default, leftGold, law,
// election, alliance, allianceBroken, annexation, famine, removal (a deportation, expulsion or massacre,
// naming the people's kin state), worldWar (every nation in it), peaceConference (the victors and losers),
// succession (a ruler's death and who follows), blocFounded, blocJoin (all members), blocLeave (the one who
// left or was expelled, and the members), refugees (a flight across a border taken in) and borderClosed (turned back).
// treatyBroken (a disarmament limit torn up: the one who rearms and those who set it).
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
};
// The nation a group record is about: the one who joined or left a bloc, or tore up a treaty (null: all alike).
function recordPrincipal(r) {
  if (r.t === 'blocJoin') return r.d && r.d.joined != null ? r.d.joined : null;
  if (r.t === 'blocLeave') return r.d && r.d.left != null ? r.d.left : null;
  if (r.t === 'treatyBroken') return r.a[0];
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
