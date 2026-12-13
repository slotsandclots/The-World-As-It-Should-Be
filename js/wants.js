'use strict';
// Wants that last, and people who act on them (ROADMAP "People with lives of their own", step 5; the owner's
// "desires, wants, ambitions").
//
// Each class in each province keeps its foremost want and how long it has gone unmet. A want is always a real
// gap the simulation already keeps, the same gaps the people screen reads (classWants, voices.js), here read
// province by province:
//   work     more of the class out of work than VOICE.JOBLESS (joblessOf)
//   bread    the basic basket not filled (p.plan[t].fb)
//   roof     a town class in slums (p.slum, TENANTS)
//   land     peasants crowding what the land can carry (peasantLandCap)
//   school   the province's children of school age untaught (p.sch.q, faith.js)
//   vote     no vote under the suffrage law (none, or a property franchise for the lower classes)
//   tongue   minorities wronged by the citizenship and church laws (p.grievance, peoples.js)
//   war      the nation at war and weary of it, its sons with the army (c.warExhaustion)
// The weights are those of classWants where it has the same gap, so the screen and the record agree on what
// presses hardest. Rules are keyed by POP_TYPES (strata), TENANTS and UI_PAID, so a new class just works.
//
// game.wants = { v, rs (the stream's state), p: { provId: { class: want } }, n: { nationId: nation }, st: stats }
// want:   { k (kind), s (month it became the foremost), d (last door tried), dm (its month), g (month the state
//           granted a petition for it), r (month a petition was refused), pm (month of the last petition) }
// nation: { pet (month of the last petition), sk (month of the last strike), acts: [[month, prov, class, kind,
//           door, people]] (the newest last), y (doors this year), ly (last year's) }
// stats:  { doors: { door: count }, met: { own, state, self }, pet: { asked, granted, refused } }
// Nothing here is a meter (design rule 4): the record is read by the people screen and the households, and the
// doors act through systems that exist (migration, union membership, laws, events, the movements).

const WANT = {
  BREAD: 0.97,        // a basic basket filled less than this is a want of bread
  SCHOOL: 0.6,        // children of school age taught: below this share, schooling for them is a want
  GRIEVANCE: 0.08,    // a province's minority grievance above this: their tongue and faith left in peace
  WAR: 15,            // war exhaustion above this, at war: sons home from the war
  KEEP: 0.8,          // the foremost want stays foremost while its weight is at least this share of the heaviest
  ACTS: 16,           // acts a nation keeps on record for the screen
};
const WANT_KINDS = ['work', 'bread', 'roof', 'land', 'school', 'vote', 'tongue', 'war'];
const WANT_NAMES = {
  work: 'Work', bread: 'Bread on the table', roof: 'A decent roof', land: 'Land of their own', school: 'Schooling for their children',
  vote: 'The vote', tongue: 'Their tongue and faith left in peace', war: 'Their sons home from the war',
};
// The classes that live off the land, and so want land of their own.
const WANT_LAND = { peasants: 1 };
// The classes whose wants are kept: every class but the army, which comes and goes with mobilization.
function wantClasses() { return POP_KEYS.filter(t => t !== 'soldiers'); }

function ensureWants(game) {
  if (!game.wants) game.wants = { v: 1, p: {}, n: {}, st: { doors: {}, met: { own: 0, state: 0, self: 0 }, pet: { asked: 0, granted: 0, refused: 0 } } };
  return game.wants;
}
function wantNation(game, id) {
  const W = ensureWants(game);
  return W.n[id] || (W.n[id] = { pet: null, sk: null, acts: [], y: {}, ly: {} });
}

// ------------------------------------------------------------------ reading the gaps

// Every want class t has in province p, with its weight; [] when none. Pure: reads only.
function provinceWantsOf(game, c, p, t) {
  const out = [], n = (p.pops && p.pops[t]) || 0;
  if (n < 1) return out;
  const T = POP_TYPES[t], L = c.laws || {};
  const add = (k, w) => { if (w > 0) out.push({ k, w }); };
  // Work: as classWants (rate × 6), for the classes paid a wage.
  if (UI_PAID[t] && typeof joblessOf === 'function') {
    const r = joblessOf(p, t) / n;
    if (r > VOICE.JOBLESS) add('work', r * 6);
  }
  // Bread: the basic basket (as classWants: the shortfall × 4).
  const pl = p.plan && p.plan[t];
  const fb = pl && pl.fb != null ? pl.fb : null;
  if (fb != null && fb < WANT.BREAD) add('bread', (1 - fb) * 4);
  // A roof: the town classes in slums (slum share × 4).
  if (typeof TENANTS !== 'undefined' && TENANTS[t] && (p.slum || 0) > VOICE.SLUM) add('roof', p.slum * 4);
  // Land: the countryside full (the load past VOICE.LAND, + 0.2).
  if (WANT_LAND[t] && typeof peasantLandCap === 'function') {
    const cap = peasantLandCap(p, c);
    if (cap > 0 && n / cap > VOICE.LAND) add('land', n / cap - VOICE.LAND + 0.2);
  }
  // Schooling for their children, once bread is on the table: the province's untaught children. The well-off
  // send theirs to private schools (faith.js), so it is a want of the lower and middle classes.
  if (T.strata !== 'upper' && p.sch && p.sch.q != null && p.sch.q < WANT.SCHOOL && (fb == null || fb >= WANT.BREAD)) add('school', (WANT.SCHOOL - p.sch.q) * 1.2);
  // The vote: none at all, or a property franchise that leaves the lower classes out. More wanted where more read.
  const lit = p.lit != null ? p.lit : 0.3;
  if (L.suffrage === 'none' && T.strata !== 'upper') add('vote', 0.25 * (0.3 + lit));
  else if (L.suffrage === 'property' && T.strata === 'lower') add('vote', 0.2 * (0.3 + lit));
  // Their tongue and faith left in peace: the province's minority grievance (peoples.js), × 3.
  if ((p.grievance || 0) > WANT.GRIEVANCE) add('tongue', p.grievance * 3);
  // Their sons home from the war: the lower classes, whose sons the army takes, in a war grown long.
  if (T.strata === 'lower' && (c.warExhaustion || 0) > WANT.WAR && typeof isAtWar === 'function' && isAtWar(game, c.id)) add('war', c.warExhaustion / 100 * 1.5);
  return out.sort((a, b) => b.w - a.w);
}

// Monthly: each class's foremost want in each province, kept while it stays near the top, and how long it has
// gone unmet. A want that ends is counted by what ended it: the people's own act, the state's answer, or neither.
function recordWants(game) {
  const W = ensureWants(game), classes = wantClasses();
  for (const p of game.world.provinces) {
    if (p.owner < 0 || !p.pops) { if (W.p[p.id]) delete W.p[p.id]; continue; }
    const c = game.countries[p.owner];
    if (!c || !c.alive || !c.econ) continue;
    let P = W.p[p.id];
    for (const t of classes) {
      const ws = provinceWantsOf(game, c, p, t), cur = P && P[t];
      if (!ws.length) {
        if (cur) { wantEnded(game, cur); delete P[t]; }
        continue;
      }
      const keep = cur && ws.find(x => x.k === cur.k);
      if (keep && keep.w >= ws[0].w * WANT.KEEP) continue;
      // Met (gone from the list), or pushed aside by a heavier one, which starts its own count.
      if (cur && !keep) wantEnded(game, cur);
      if (!P) P = W.p[p.id] = {};
      P[t] = { k: ws[0].k, s: game.month };
    }
    if (P && !Object.keys(P).length) delete W.p[p.id];
  }
}
// A want that was met: counted by what answered it in the last two years.
const WANT_OWN_DOORS = { move: 1, union: 1, strike: 1, emigrate: 1 };
function wantEnded(game, w) {
  const S = ensureWants(game).st, m = game.month, recent = x => x != null && m - x <= 24;
  if (recent(w.g)) S.met.state++;
  else if (w.d && WANT_OWN_DOORS[w.d] && recent(w.dm)) S.met.own++;
  else S.met.self++;
}

// The months a want has gone unmet.
function wantAge(game, w) { return w ? game.month - w.s : 0; }
function wantOf(game, pid, t) { const W = game.wants, P = W && W.p[pid]; return P ? P[t] || null : null; }

function tickWants(game) {
  recordWants(game);
  // The year's doors become last year's, for the screen.
  if (game.month % 12 === 0) for (const id in ensureWants(game).n) { const N = game.wants.n[id]; N.ly = N.y; N.y = {}; }
}

// ------------------------------------------------------------------ what the screen reads

// A class's foremost wants across the nation: each kind with how many share it, their months unmet (weighted by
// people), the province where most of them live, and what was done about it lately.
function classWantsLasting(game, c, t) {
  const W = game.wants;
  if (!W) return [];
  const by = {};
  for (const p of game.world.provinces) {
    if (p.owner !== c.id || !p.pops) continue;
    const w = W.p[p.id] && W.p[p.id][t];
    if (!w) continue;
    const n = p.pops[t] || 0, o = by[w.k] || (by[w.k] = { k: w.k, name: WANT_NAMES[w.k], n: 0, age: 0, where: null, wn: 0, did: {} });
    o.n += n; o.age += wantAge(game, w) * n;
    if (n > o.wn) { o.wn = n; o.where = p.id; }
    if (w.d) o.did[w.d] = (o.did[w.d] || 0) + n;
  }
  return Object.values(by).map(o => Object.assign(o, { age: o.n > 0 ? o.age / o.n : 0 })).sort((a, b) => b.n - a.n);
}
// The nation's record of acts, the newest first: { m, prov, t, k, door, n }.
function wantActsOf(game, c) {
  const N = game.wants && game.wants.n[c.id];
  return N ? N.acts.slice().reverse().map(a => ({ m: a[0], prov: a[1], t: a[2], k: a[3], door: a[4], n: a[5] })) : [];
}
