'use strict';
// Structured history records (Living histories; Order item 19, first pass).
//
// The world's history as data the simulation can ask about, not only sentences it can print. Each record
// is written where the thing happens, next to its news line:
//   { t: type, a: [actor nation ids], p: [province ids], m: month, x: magnitude (0–1, how big), d: { details } }
// Types so far: war, warEnd, capitulation, regime, civilWar, secession, bankCrisis, default, leftGold, law,
// election, alliance, allianceBroken, annexation.
// Readers: `chronicleOf` filters the records; `memoryBetween` weighs what two nations did to each other by
// size and age (for the diplomatic memory of AI ambitions, item 20); the balance report counts them. The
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
// every twenty years. Every kind of record counts alike for now (how much lies between them, not
// whether it is friendly); readers that need a sign split by `t`. Returns { weight, records }.
function memoryBetween(game, a, b) {
  const recs = chronicleOf(game, { between: [a, b] });
  let w = 0;
  for (const r of recs) w += r.x * Math.pow(0.5, (game.month - r.m) / CHRONICLE.HALF_LIFE);
  return { weight: w, records: recs };
}
