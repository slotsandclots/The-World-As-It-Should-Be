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
// want:   { k (kind), s (month it became the foremost), w (its weight now: how hard it presses), d (last door tried), dm (its month), g (month the state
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
      if (keep && keep.w >= ws[0].w * WANT.KEEP) { cur.w = Math.round(keep.w * 100) / 100; continue; }
      // Met (gone from the list), or pushed aside by a heavier one, which starts its own count.
      if (cur && !keep) wantEnded(game, cur);
      if (!P) P = W.p[p.id] = {};
      P[t] = { k: ws[0].k, s: game.month, w: Math.round(ws[0].w * 100) / 100 };
    }
    if (P && !Object.keys(P).length) delete W.p[p.id];
  }
}
// A want that was met: counted by what answered it in the last three years (WANT_CREDIT), the state's
// grant first.
const WANT_OWN_DOORS = { move: 1, union: 1, strike: 1, emigrate: 1 };
const WANT_CREDIT = 36; // months after an act or a grant in which a want met is put down to it
function wantEnded(game, w) {
  const S = ensureWants(game).st, m = game.month, recent = x => x != null && m - x <= WANT_CREDIT;
  if (recent(w.g)) { S.met.state++; if (S.pet.by && S.pet.by[w.k]) S.pet.by[w.k].met++; }
  else if (w.d && WANT_OWN_DOORS[w.d] && recent(w.dm)) S.met.own++;
  else S.met.self++;
}

// The months a want has gone unmet.
function wantAge(game, w) { return w ? game.month - w.s : 0; }
// Saves keep each province's wants as one short line, "class:kind,s,w,d,dm,g,r,pm;..." (a want's fields in that
// order, empty where unset), about half the size of the objects; a save from before reads as it was.
const WANT_FIELDS = ['s', 'w', 'd', 'dm', 'g', 'r', 'pm'];
function wantsForSave(game) {
  const W = game.wants;
  if (!W) return undefined;
  const p = {};
  for (const id in W.p) {
    const P = W.p[id];
    p[id] = Object.keys(P).map(t => t + ':' + [P[t].k].concat(WANT_FIELDS.map(f => P[t][f] == null ? '' : P[t][f])).join(',').replace(/,+$/, '')).join(';');
  }
  return Object.assign({}, W, { p });
}
function wantsFromSave(d) {
  if (!d || !d.p) return d;
  for (const id in d.p) {
    if (typeof d.p[id] !== 'string') continue;
    const P = {};
    for (const e of d.p[id].split(';')) {
      const i = e.indexOf(':'), a = e.slice(i + 1).split(','), w = { k: a[0] };
      WANT_FIELDS.forEach((f, j) => { const v = a[j + 1]; if (v != null && v !== '') w[f] = f === 'd' ? v : +v; });
      P[e.slice(0, i)] = w;
    }
    d.p[id] = P;
  }
  return d;
}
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

// ------------------------------------------------------------------ the doors people try

// Once a season, with the migrants (peoples.js, migrate), each class whose foremost want has gone unmet for a
// while tries the doors that are open to it, in the order a person would:
//   move      where it can be had at home (work in a province with openings, land with room, homes, bread),
//             through the season's journeys (migrate's move: the road's dead, savings spent on the way)
//   union     wage earners join a union with their own dues, where the labour law has free unions (or, with no
//             protections, where gatherings are free): union membership (economy.js, E.unionMembers), which
//             the bargaining over wages reads
//   petition  to the government, where gatherings are not banned: a choice put to it (the event below),
//             answered with real things or refused; one a nation at most every WANT_DOORS.PET_GAP months
//   strike    wage earners wanting bread or a roof, where strikes are lawful: the General Strike (events.js)
//   emigrate  to a neighbour abroad that lets people in and where life is better, unless leaving is forbidden
//   radical   with every lawful door shut and the want old: the radical wing of the movement that speaks for
//             them (movements.js), which remembers the cause and the place
// So the same want leaves by a different door under different laws: a free state gets unions and petitions,
// a police state emigration and conspiracy. Still to do: saving toward it (the ladder, step 2), and the
// mutual-aid society, the co-operative and the village school founded with their savings, which need
// quantities of their own (savings as things owned, step 6; a people's school beside faith.js's seats).
const WANT_DOORS = {
  AGE: 6,             // months unmet before anyone acts
  FULL: 36,           // months unmet at which they act with all their weight (the urgency grows from AGE to this)
  MOVE: 0.004,        // share of the class who move at home in a season, at full urgency (the jobless: their share)
  MOVE_IDLE: 0.06,    // share of the jobless of the class who move to openings in a season, at full urgency
  UNION: 0.02,        // share of the class who join a union in a season, at full urgency
  DUES: 0.25,         // a joiner's dues, in months of pay, paid to the union's secretaries (the province's clerks)
  PET_AGE: 12,        // months unmet before they petition
  PET_GAP: 24,        // months between two petitions to one government
  PET_AGAIN: 60,      // months before the same want in the same province petitions again, or after a refusal
  STRIKE_AGE: 12,     // months unmet before they strike
  STRIKE_GAP: 36,     // months between two strikes the people's wants call in one nation
  EMIG: 0.003,        // share of the class who emigrate in a season, at full urgency, through a fully open border
  SEVERE: 0.6,        // a want this heavy (a fifth of the jobless, the basic basket 15% short, a slum share of 15%)
                      // moves people with all its weight; a lighter one in proportion
  RADICAL_AGE: 36,    // months unmet, every lawful door shut, before they join the radical wing
  RADICAL_W: 0.4,     // ... and only a want at least this heavy (bread 10% short, 7% jobless, 10% in slums)
  JOIN: 0.02,         // share of the class who join it in a season
  ANGER: 400,         // the radical wing's anger for each share of the nation's people who join it (at most ANGER_MAX a season)
  ANGER_MAX: 4,
  SUPPORT_MAX: 2,     // the most support points the radical wing gains in a season from them
  SIGN: 0.1,          // share of the class who sign a petition
  RESETTLE: 0.03,     // share of a province's peasants a granted resettlement moves to land with room
  WORKS: 0.3,         // points of GDP public works rise by for a petition for work granted
  RELIEF_MONTHS: 6,   // months of the basic basket's shortfall a petition for bread granted pays into their savings
  RELIEF_MAX: 0.002,  // ... at most this share of the nation's output
  RELIEF: 0.0005,     // relief for a petition granted, a share of the nation's yearly output
};
const WANT_MOVE_KINDS = { work: 1, land: 1, roof: 1, bread: 1 };
const WANT_STRIKE_KINDS = { bread: 1, roof: 1 };
// The movement that speaks for a class's want (movements.js): the people's own for their tongue and faith,
// the liberals for the vote and schooling, the agrarians for land, otherwise the class's own.
function wantMovement(t, k) {
  if (k === 'tongue') return 'minority';
  if (k === 'vote' || k === 'school') return 'liberal';
  if (k === 'land') return 'agrarian';
  for (const m in VOICE_MOVEMENT_CLASSES) if (VOICE_MOVEMENT_CLASSES[m].includes(t)) return m;
  return POP_TYPES[t].strata === 'lower' ? 'labor' : 'liberal';
}
function wantUrgency(age) { return clamp((age - WANT_DOORS.AGE) / (WANT_DOORS.FULL - WANT_DOORS.AGE), 0, 1); }
// The classes who earn a wage and can strike or unionize: the lower classes paid a wage.
function wantWageEarner(t) { return !!UI_PAID[t] && POP_TYPES[t].strata === 'lower'; }

// The stream the AI's answers to the people's petitions and strikes draw on, so they do not move the world's
// own dice (households.js keeps its stream the same way).
function wantRng(game) {
  if (!game._wantRng) {
    const r = makeRng(String(game.seed) + '|wants');
    if (game.wants && game.wants.rs != null) r.setState(game.wants.rs);
    Object.defineProperty(game, '_wantRng', { value: r, writable: true, configurable: true, enumerable: false });
  }
  return game._wantRng;
}

// An act on the record: the want remembers its last door, the nation its acts and the year's count.
function wantAct(game, c, p, t, w, door, n) {
  const W = ensureWants(game), N = wantNation(game, c.id);
  if ((w.d !== door || game.month - (w.dm || 0) >= 12) && n >= 50) {
    N.acts.push([game.month, p.id, t, w.k, door, Math.round(n)]);
    if (N.acts.length > WANT.ACTS) N.acts.splice(0, N.acts.length - WANT.ACTS);
  }
  w.d = door; w.dm = game.month;
  N.y[door] = (N.y[door] || 0) + Math.round(n);
  W.st.doors[door] = (W.st.doors[door] || 0) + 1;
}

// Where at home class t can have what it wants: a province of the same nation with openings, room on the land,
// homes or a full basket, the easiest way first. Null when there is none.
function wantMoveTo(game, c, p, t, w, ways, provs) {
  const W = game.wants;
  let best = null, bv = 0;
  for (const q of provs) {
    if (q === p || q.occ != null || !q.pops) continue;
    const qw = W.p[q.id] && W.p[q.id][t];
    if (qw && qw.k === w.k) continue;
    let room = 0;
    const jobs = q.jobs ? (q.jobs[t] || 0) - (q.pops[t] || 0) : 0;
    if (w.k === 'work') room = jobs;
    else if (WANT_LAND[t] && (w.k === 'land' || w.k === 'bread')) { const cap = peasantLandCap(q, c); room = cap * VOICE.LAND * 0.85 - (q.pops[t] || 0); }
    else if (w.k === 'roof') room = (q.slum || 0) < VOICE.SLUM / 2 && jobs > 0 ? jobs : 0;
    else if (w.k === 'bread') room = q.plan && q.plan[t] && q.plan[t].fb >= 0.995 && jobs > 0 ? jobs : 0;
    if (!(room > 1)) continue;
    const v = journeyEase(journeyWay(game, p, q, ways));
    if (v > bv) { bv = v; best = { q, room, ease: v }; }
  }
  return best;
}
// A neighbour abroad that lets people in, is at peace with us and where life is better: the best, or null.
function wantAbroad(game, c, p) {
  if (typeof emigrationFactor === 'function' && !emigrationFactor(game, c)) return null;
  const provs = game.world.provinces, sol = provinceSol(p);
  let best = null, bv = 4;
  for (const id of p.neighbors) {
    const d = provs[id];
    if (d.owner < 0 || d.owner === p.owner || !d.pops) continue;
    const dc = game.countries[d.owner];
    if (!dc || !dc.alive || atWarWith(game, c.id, dc.id)) continue;
    ensureLaws(dc);
    const open = (dc.laws.migration === 'open' ? 1 : dc.laws.migration === 'limited' ? 0.4 : 0) * (typeof immigrationFactor === 'function' ? immigrationFactor(game, dc) : 1);
    const v = (provinceSol(d) - sol) * open;
    if (open > 0 && v > bv) { bv = v; best = { d, open }; }
  }
  return best;
}
// The union door: wage earners, where unions are free or, with no protections, where gatherings are free;
// never under state unions (membership is compulsory there) or where gatherings are banned.
function wantUnionOpen(c, t) {
  const L = c.laws || {};
  if (!wantWageEarner(t) || L.assembly === 'banned' || L.labor === 'stateUnions') return false;
  if (L.labor === 'unions') return true;
  return L.assembly === 'protected';
}
function wantStrikeOpen(c, t, k) {
  const L = c.laws || {};
  return wantWageEarner(t) && !!WANT_STRIKE_KINDS[k] && (L.assembly === 'protected' || (L.assembly === 'restricted' && L.labor === 'unions'));
}
function wantPetitionOpen(game, c, w) {
  const L = c.laws || {};
  if (L.assembly === 'banned' || w.k === 'war') return false;
  if (w.r != null && game.month - w.r < WANT_DOORS.PET_AGAIN) return false;
  return true;
}

// Once a season, called by migrate (peoples.js) with its journey and the season's ways.
function wantsOnTheRoad(game, move, ways) {
  const W = game.wants;
  if (!W) return;
  const D = WANT_DOORS, provs = game.world.provinces;
  // Resettlements granted by a petition since last season.
  if (W.go && W.go.length) {
    for (const g of W.go) {
      const p = provs[g.p], c = game.countries[p.owner];
      if (!c || p.owner !== g.c) continue;
      const w = W.p[p.id] && W.p[p.id][g.t];
      const to = w && wantMoveTo(game, c, p, g.t, w, ways, provincesOf(game, c.id));
      if (to) move(p, to.q, g.t, Math.min(to.room, (p.pops[g.t] || 0) * D.RESETTLE));
    }
    W.go = [];
  }
  const own = {}, pet = {}, strike = {}, radical = {};
  for (const pid in W.p) {
    const p = provs[pid], P = W.p[pid];
    if (p.owner < 0 || p.occ != null || !p.pops) continue;
    const c = game.countries[p.owner];
    if (!c || !c.alive || !c.econ) continue;
    for (const t in P) {
      const w = P[t], age = wantAge(game, w), sev = clamp((w.w || 0) / D.SEVERE, 0, 1), u = wantUrgency(age) * sev, n = p.pops[t] || 0;
      if (u <= 0 || n < 100) continue;
      let lawful = false;
      // 1. Move to where it can be had at home.
      if (WANT_MOVE_KINDS[w.k] && (UI_PAID[t] || WANT_LAND[t])) {
        const mine = own[c.id] || (own[c.id] = provincesOf(game, c.id));
        const to = wantMoveTo(game, c, p, t, w, ways, mine);
        if (to) {
          lawful = true;
          const base = w.k === 'work' ? joblessOf(p, t) * D.MOVE_IDLE : n * D.MOVE;
          const go = Math.min(to.room, base * u * to.ease);
          if (go > 1) { const before = p.pops[t]; move(p, to.q, t, go); if (before - p.pops[t] >= 1) wantAct(game, c, p, t, w, 'move', before - p.pops[t]); }
        }
      }
      // 2. Found or join a union, with their own dues.
      if (WANT_STRIKE_KINDS[w.k] || w.k === 'work') if (wantUnionOpen(c, t)) {
        lawful = true;
        const E = c.econ, cap = (UNION_MEMBERS[(c.laws && c.laws.labor) || 'none'] || UNION_MEMBERS.none)[2];
        let earners = 0; for (const k in UI_PAID) earners += (E.popType && E.popType[k]) || 0;
        const room = Math.max(0, cap - unionMembers(c)) * earners;
        const join = Math.min(room, n * D.UNION * u);
        if (join > 1 && earners > 0) {
          E.unionMembers = unionMembers(c) + join / earners;
          // The dues pay the province's clerks who keep the union's books and halls.
          const clerks = p.pops.clerks || 0, dues = join * ((p.inc && p.inc[t]) || 0) * D.DUES;
          if (clerks >= 1 && dues > 0 && p.wealth && (p.wealth[t] || 0) * n >= dues) { p.wealth[t] -= dues / n; p.wealth.clerks = (p.wealth.clerks || 0) + dues / clerks; }
          wantAct(game, c, p, t, w, 'union', join);
        }
      }
      // 3. Petition the government (one a nation a season, the oldest and widest want).
      if (wantPetitionOpen(game, c, w)) {
        lawful = true;
        if (age >= D.PET_AGE && (w.pm == null || game.month - w.pm >= D.PET_AGAIN) && wantPetitionFits(game, c, w.k)) {
          const v = n * age * sev, b = pet[c.id];
          if (!b || v > b.v) pet[c.id] = { v, p, t, w };
        }
      }
      // 4. Strike.
      if (wantStrikeOpen(c, t, w.k)) {
        lawful = true;
        if (age >= D.STRIKE_AGE && sev >= 0.5) { const v = n * age * sev, b = strike[c.id]; if (!b || v > b.v) strike[c.id] = { v, p, t, w }; }
      }
      // 5. Emigrate.
      if (UI_PAID[t] || WANT_LAND[t]) {
        const ab = wantAbroad(game, c, p);
        if (ab) {
          lawful = true;
          const go = n * D.EMIG * u * ab.open;
          if (go > 1) { const before = p.pops[t]; move(p, ab.d, t, go); if (before - p.pops[t] >= 1) wantAct(game, c, p, t, w, 'emigrate', before - p.pops[t]); }
        }
      }
      // 6. Every lawful door shut and the want old: the radical wing.
      if (!lawful && age >= D.RADICAL_AGE && (w.w || 0) >= D.RADICAL_W) {
        const mk = wantMovement(t, w.k), key = c.id + ':' + mk, r = radical[key] || (radical[key] = { c, mk, n: 0, top: null, tn: 0 });
        const join = n * D.JOIN * u;
        r.n += join;
        if (join > r.tn) { r.tn = join; r.top = { p, t, w }; }
        wantAct(game, c, p, t, w, 'radical', join);
      }
    }
  }
  for (const id in pet) wantPetition(game, game.countries[id], pet[id]);
  for (const id in strike) wantStrike(game, game.countries[id], strike[id]);
  for (const key in radical) wantRadical(game, radical[key]);
  W.rs = wantRng(game).getState();
}

// The radical wing takes them in: support and anger for the movement, with the cause and the place it is about.
function wantRadical(game, r) {
  const c = r.c, D = WANT_DOORS, M = ensureMovements(c), m = M[r.mk];
  if (!m || !(c.pop > 0)) return;
  const share = r.n / c.pop;
  m.support = clamp(m.support + Math.min(D.SUPPORT_MAX, share * 100), 0, 100);
  m.angry = (m.angry || 0) + Math.min(D.ANGER_MAX, share * D.ANGER);
  const x = r.top;
  if (x && (!m.cause || m.cause.k !== x.w.k || m.cause.p !== x.p.id)) m.cause = { k: x.w.k, p: x.p.id, t: x.t, s: x.w.s, m: game.month };
  else if (m.cause) m.cause.m = game.month;
}

// The strike their want calls: the General Strike (events.js), put to the government as any strike is.
function wantStrike(game, c, x) {
  const N = wantNation(game, c.id);
  if (N.sk != null && game.month - N.sk < WANT_DOORS.STRIKE_GAP) return;
  const ev = eventById('strike');
  if (!ev) return;
  if (isPlayer(game, c)) {
    if (game.campaign && !game.campaign.ended && game.campaign.step < 7) return; // not while the campaign teaches the basics
    if (game.pending.some(q => q.type === 'event')) return;
    presentEvent(game, c, ev, {});
  }
  else wantAiAnswer(game, c, ev, {});
  N.sk = game.month;
  wantAct(game, c, x.p, x.t, x.w, 'strike', x.p.pops[x.t] || 0);
}
// An AI government answers by the same weights as any event (aiCrisis, arena.js), on the wants' own stream.
function wantAiAnswer(game, c, ev, ctx) {
  const opts = ev.options.map((o, i) => ({ i, w: aiOptionWeight(game, c, ev, o, i, ctx) })).filter(x => x.w > 0);
  if (!opts.length) return null;
  c.lastEvent = game.month;
  const i = wantRng(game).weighted(opts, x => x.w).i;
  resolveEventFor(game, c, ev, i, ctx);
  return i;
}

// ------------------------------------------------------------------ the people's petition

// What a petition can ask, and whether the government can grant it now (a law needs no other reform under way
// and a rung to climb).
const WANT_NEXT = { suffrage: { none: 'property', property: 'universal' }, citizenship: { persecution: 'restricted', restricted: 'equal' }, church: { state: 'tolerant' } };
function wantLawAsked(c, k) {
  const L = c.laws || {};
  if (k === 'vote') { const o = WANT_NEXT.suffrage[L.suffrage]; return o ? { cat: 'suffrage', opt: o } : null; }
  if (k === 'tongue') {
    const o = WANT_NEXT.citizenship[L.citizenship];
    if (o) return { cat: 'citizenship', opt: o };
    const ch = WANT_NEXT.church[L.church];
    return ch ? { cat: 'church', opt: ch } : null;
  }
  return null;
}
function wantPetitionFits(game, c, k) {
  if (k === 'war') return false;
  if (k === 'vote' || k === 'tongue') return !c.reform && !!wantLawAsked(c, k);
  return true;
}
// Put the petition: a dialog for the player, a weighed answer on the wants' stream for an AI government.
function wantPetition(game, c, x) {
  const N = wantNation(game, c.id), W = game.wants;
  if (N.pet != null && game.month - N.pet < WANT_DOORS.PET_GAP) return;
  const ev = eventById('peoplesPetition'), ctx = { prov: x.p.id, t: x.t, k: x.w.k, _setup: true };
  if (!ev || !ev.cond(game, c, ctx)) return;
  if (isPlayer(game, c)) {
    if (game.campaign && !game.campaign.ended && game.campaign.step < 7) return;
    if (game.pending.some(q => q.type === 'event')) return;
  }
  N.pet = game.month; x.w.pm = game.month; W.st.pet.asked++;
  const by = W.st.pet.by || (W.st.pet.by = {}), b = by[x.w.k] || (by[x.w.k] = { a: 0, g: 0, met: 0 });
  b.a++;
  wantAct(game, c, x.p, x.t, x.w, 'petition', (x.p.pops[x.t] || 0) * WANT_DOORS.SIGN);
  if (isPlayer(game, c)) presentEvent(game, c, ev, ctx);
  else wantAiAnswer(game, c, ev, ctx);
}
// The petitioners' want, as the event reads it (null once it has passed).
function wantPetitionOf(game, ctx) {
  const p = ctx && ctx.prov != null ? game.world.provinces[ctx.prov] : null;
  return p ? { p, w: wantOf(game, p.id, ctx.t) } : null;
}
// The oldest want a petition could be about (for a petition with no context, as the events audit plays it).
function wantPetitionPick(game, c) {
  const W = game.wants;
  if (!W) return null;
  let best = null, bv = 0;
  for (const p of provincesOf(game, c.id)) {
    const P = W.p[p.id];
    if (!P || p.occ != null) continue;
    for (const t in P) { const w = P[t], v = (p.pops[t] || 0) * wantAge(game, w); if (wantPetitionFits(game, c, w.k) && v > bv) { bv = v; best = { prov: p.id, t, k: w.k }; } }
  }
  return best;
}
// The state's answer to a granted petition, each a real thing: relief works paid in wages where they live, grain
// money for the hungry, homes built there, peasants resettled at the state's cost where there is land, the
// education budget raised, or the bill for the law they ask put before the government.
function wantGrant(game, c, ctx) {
  const p = ctx && ctx.prov != null ? game.world.provinces[ctx.prov] : null, t = ctx && ctx.t;
  // A petition with no want behind it (an event played without one), or from a province no longer ours by the
  // time the answer comes, has nothing to grant.
  if (!p || !POP_TYPES[t] || p.owner !== c.id) return '';
  const name = POP_TYPES[t].name.toLowerCase();
  const x = wantPetitionOf(game, ctx), W = ensureWants(game);
  W.st.pet.granted++;
  if (W.st.pet.by && W.st.pet.by[ctx.k]) W.st.pet.by[ctx.k].g++;
  // What was really given (real): only that puts a want met afterwards down to the state (wantEnded).
  let real = false, text = '';
  switch (ctx.k) {
    // Public works hire the jobless where they are (economy.js), in this province as in every other.
    case 'work': { const d = journalPolicy(c, 'publicWorks', WANT_DOORS.WORKS); real = d > 0; text = real ? `Public works rise by ${d.toFixed(1)}% of GDP: roads and drains are dug by the jobless where they live, in ${p.name} among them.` : 'Public works are already at their limit.'; break; }
    case 'bread': { const paid = wantRelief(game, c, p, t); real = paid > 0; text = real ? `Relief for the ${name} of ${p.name}: what their pay does not buy of bread, clothes and fuel, for ${WANT_DOORS.RELIEF_MONTHS} months.` : 'There is no one left to feed.'; break; }
    case 'roof': { const homes = urbanPop(p) * Math.max(0.01, p.slum || 0) * 0.4; evSpendHousing(c, p, homes); real = homes > 0; text = `The state builds homes in ${p.name} for about ${fmtPopPlain(homes)} people.`; break; }
    case 'land': {
      (W.go = W.go || []).push({ c: c.id, p: p.id, t });
      stSpend(game, c, [p], WANT_DOORS.RELIEF * 0.3, [t]);
      real = true; text = `The state pays the passage of ${name} from ${p.name} to land with room; they set out with the season.`; break;
    }
    case 'school': { const d = journalPolicy(c, 'education', 0.5); real = d > 0; text = real ? `Education rises by ${d.toFixed(1)}% of GDP: more teachers and schoolrooms.` : 'Education is already at its limit.'; break; }
    case 'vote': case 'tongue': {
      const a = wantLawAsked(c, ctx.k);
      const r = a ? proposeLaw(game, c, a.cat, a.opt) : null;
      real = !!(r && r.ok); text = real ? `A bill for ${LAW_CATS[a.cat].opts[a.opt].name.toLowerCase()} is put forward.` : ''; break;
    }
  }
  if (real && x && x.w) x.w.g = game.month;
  return text;
}
// Relief for the hungry: the shortfall of their basic basket for RELIEF_MONTHS months, paid from the treasury into
// their savings (which the month's budget draws on, economy.js), at most RELIEF_MAX of the nation's output.
function wantRelief(game, c, p, t) {
  const E = c.econ, n = p.pops[t] || 0, pl = p.plan && p.plan[t];
  if (!E || !E.cost || n < 1 || !pl) return 0;
  const perHead = Math.max(0, 1 - pl.fb) * E.cost.basic * WANT_DOORS.RELIEF_MONTHS;
  const share = Math.min(WANT_DOORS.RELIEF_MAX, perHead * n / 1e6 / Math.max(1e-9, stGdp(c)));
  return share > 0 ? stSpend(game, c, [p], share, [t]) : 0;
}
function wantRefuse(game, c, ctx) {
  if (!ctx || !POP_TYPES[ctx.t] || !WANT_NAMES[ctx.k]) return '';
  const x = wantPetitionOf(game, ctx), W = ensureWants(game);
  if (x && x.w) x.w.r = game.month;
  W.st.pet.refused++;
  const mk = wantMovement(ctx.t, ctx.k);
  if (typeof evMoveShift === 'function') evMoveShift(c, mk, 0, 6);
  return `The ${MOVEMENTS[mk].name} takes up their cause.`;
}
const WANT_ASK = {
  work: 'work for the jobless: relief works where they live', bread: 'relief, so that they can buy bread',
  roof: 'homes: the slums are full', land: 'land: help to settle where there is room', school: 'schools for their children',
  vote: 'the vote', tongue: 'their tongue and faith left in peace',
};
EVENTS.push({
  id: 'peoplesPetition', triggered: true, kind: 'expression', title: 'The People Petition', weight: 1,
  // Raised by the people themselves (wants.js, wantsOnTheRoad); the audit plays it with the oldest want there is.
  setup: (game, c, ctx) => (ctx && ctx.prov != null ? {} : wantPetitionPick(game, c) || {}),
  cond: (game, c, ctx) => {
    const x = wantPetitionOf(game, ctx);
    return !!(x && x.p.owner === c.id && WANT_ASK[ctx.k] && wantPetitionFits(game, c, ctx.k));
  },
  text: (game, c, ctx) => {
    const x = wantPetitionOf(game, ctx);
    if (!x || !POP_TYPES[ctx.t] || !WANT_NAMES[ctx.k]) return 'The people have sent the government a petition with thousands of names.';
    const p = x.p, w = x.w, n = p.pops[ctx.t] || 0;
    const yrs = w ? yearsOf(wantAge(game, w)) : 1;
    return `The ${POP_TYPES[ctx.t].name.toLowerCase()} of ${p.name} (${fmtPopPlain(n)} of them) have sent a petition with thousands of names. For ${yrs >= 2 ? Math.floor(yrs) + ' years' : 'more than a year'} they have wanted ${WANT_NAMES[ctx.k].toLowerCase()}, and they ask the government for ${WANT_ASK[ctx.k]}.`;
  },
  options: [
    { label: 'Grant what they ask', fx: { approval: 1 },
      // The left gives, a treasury in debt holds back; a law they ask is weighed by the government's own leanings.
      ai: (game, c, ctx) => 0.5 + Math.max(0, -c.ideo.econ) * 0.5 + (GOVS[c.gov].elections === 'free' ? 0.3 : 0) - (typeof evStrapped === 'function' ? evStrapped(c) * 0.4 : 0) - ((ctx.k === 'vote' || ctx.k === 'tongue') ? Math.max(0, c.ideo.auth) * 0.6 : 0),
      run: (game, c, ctx) => wantGrant(game, c, ctx) },
    { label: 'Refuse', fx: {},
      ai: (game, c) => 0.3 + Math.max(0, c.ideo.auth) * 0.8,
      run: (game, c, ctx) => wantRefuse(game, c, ctx) },
  ],
});

// ------------------------------------------------------------------ in words

// Each door in words: what a class did ("moved where there is work"), as a count ("moved"), or as the people ("movers").
const WANT_DOOR_WORDS = {
  move: { past: 'moved within the country', plural: 'moved' }, union: { past: 'joined a union', plural: 'unions' },
  petition: { past: 'signed a petition', plural: 'petitions' }, strike: { past: 'went on strike', plural: 'strikes' },
  emigrate: { past: 'left for abroad', plural: 'emigration' }, radical: { past: 'joined the radicals', plural: 'the radicals' },
};
function wantActText(game, c, a) {
  const p = game.world.provinces[a.prov], who = `${fmtPopPlain(a.n)} ${POP_TYPES[a.t].name.toLowerCase()} of ${p ? p.name : 'a lost province'}`;
  const want = WANT_NAMES[a.k].toLowerCase();
  switch (a.door) {
    case 'move': return `${who} set out for another province, wanting ${want}.`;
    case 'union': return `${who} joined a union, paying dues from their savings, wanting ${want}.`;
    case 'petition': return `The ${POP_TYPES[a.t].name.toLowerCase()} of ${p ? p.name : 'a lost province'} petitioned the government for ${want}.`;
    case 'strike': return `The ${POP_TYPES[a.t].name.toLowerCase()} of ${p ? p.name : 'a lost province'} went on strike, wanting ${want}.`;
    case 'emigrate': return `${who} left for abroad, wanting ${want}.`;
    case 'radical': return `With every lawful door shut, ${who} joined the ${MOVEMENTS[wantMovement(a.t, a.k)].name.toLowerCase()}'s radicals, wanting ${want}.`;
  }
  return who;
}
// A household's class's want where it lives, for the families (households.js): what, for how long, and the last
// door its class tried there.
function wantForHousehold(game, prov, t) {
  const w = wantOf(game, prov, t);
  return w ? { k: w.k, name: WANT_NAMES[w.k], months: wantAge(game, w), door: w.d || null, doorText: w.d ? WANT_DOOR_WORDS[w.d].past : null } : null;
}
