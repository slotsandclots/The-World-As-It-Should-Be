'use strict';
// Life on the map (ROADMAP 14i, "The map comes alive"): the flat map shows the simulation moving,
// in the paper atlas's ink. Everything drawn here is read from the simulation, never invented:
//   - ships, goods trains and road wagons are the real shipments of trade (freight.js): each lane's goods go
//     the way freight.js works out (railways along the very tracks the map draws, roads between towns, the sea
//     from port to port through the straits), one glyph for one ship's hold, train or convoy, leaving on the
//     lane's schedule and taking the journey's real days of game time;
//   - factory chimneys smoke while their works run (buildings' `active`), and go cold when they stand idle;
//   - building sites rise where projects are under way (econ.projects), and a flag goes up when one opens;
//   - columns of people walk where this season's migrants go (peoples.js migrate(), game._moves):
//     ink for moves at home, rust for emigrants, dark red for people fleeing occupation.
//   - crowds gather in the towns where unrest runs high (provinceUnrest), riot past the level where a regime can
//     fall, and a movement that took to the streets marches in the capital (movements.js m.streets);
//   - recruits march in to their province's depot in the month they enlist (p.pops.soldiers against last month),
//     men sent home walk back out; expeditions march or sail to the land they claim (colonize.js), and villages
//     burn where a garrison takes reprisals or a landing is fought;
//   - towns grow street by street: a block of houses for every fifth more townspeople (lifeTownBlocks).
// Hovering any of them says what it is. Its own canvas under the labels. On the 3D tabletop the same
// snapshot and routes drive the models (map3d.js updateLife: steamships, goods trains, smoking works,
// building sites with cranes), and what has no model (migrants, news, envoys, the land) is drawn in ink
// projected onto the board; zoomed out to the paper atlas everything is ink, as on the flat map.
// A button on the map's zoom bar turns it off; it holds still under "reduced motion".
// Life keeps the game's time, not the wall clock: while the game is paused everything on the map stands
// still (ships at sea, trains, smoke, migrants, envoys, news), and it moves faster at a faster speed.
// DOM-side: not a simulation file.

const MAPLIFE = {
  LANES: 26,        // trade lanes drawn (the most tons first; yours always)
  VEHICLES: 240,    // shipments drawn at once, at most
  PER_LANE: 4,      // shipments drawn on one lane (yours 8, zoomed out 2); a busier lane draws every k-th
  TREKS: 30,        // migrant columns drawn (largest first)
  WORKS: 40,        // industrial centres drawn (largest first)
  TREK_MIN: 300,    // people in a season's journey before it shows
  ROUTE_BUDGET_MS: 6, // routing work per frame, so a new world never stalls a frame
  OPENING_MS: 3200, // how long the flag of a newly opened works flies
  FAR_ZS: 1.15,     // below this glyph scale the map counts as zoomed out
  FOREIGN_FAR: 0.45, // other nations' life, zoomed out (yours stays full)
  FOREIGN_NEAR: 0.8, // and zoomed in
  FAR_LANES: 12,    // lanes drawn zoomed out (yours always)
  FAR_TREKS: 10,    // migrant columns drawn zoomed out (yours always)
  VIG_MAX: 14,      // vignettes on the map at once
  TOWN_MIN: 50000,  // townspeople before a province's town gets its street plan drawn
  TOWN_ZS: 1.4,     // towns' houses show from this zoom in
  ENVOY_MS: 7000,   // an envoy's ride between two capitals
  VIG_MS: 6500,     // how long a vignette stays (major news 9.5 s)
  // How fast life moves at each game speed (1 slow .. 5 a month at a time), against normal speed (2).
  // Gentler than the calendar's own steps, so the fastest speed reads as busy, not as a blur.
  RATE: [0, 0.65, 1, 1.45, 2.1, 2.6],
  MAX_FRAME_MS: 100, // after a stall (a hidden tab, a long step) life moves on at most this much
  CROWD_MIN: 40,    // a province's unrest (0-100, provinceUnrest) at which crowds gather in its town
  RIOT: 55,         // and at which they riot (the level at which a nation's unrest can bring its regime down, sim.js)
  CROWDS: 24,       // crowds drawn (the most restless first; yours always)
  MUSTER_MIN: 300,  // soldiers more (or fewer) in a province in a month before the column shows
  MUSTERS: 24,      // muster columns drawn (largest first)
  TOWN_STEP: 0.19,  // a town gets another block of houses for every 19% more townspeople (4 a doubling)
  TOWN_BLOCKS: 40,  // the most blocks a town is drawn with
  BLOCK_MS: 4000,   // how long a new block takes to ink in (life time: it holds still while paused)
};

const LIFE_INK = [62, 44, 30];
const LIFE_MINE = [150, 88, 18];
const LIFE_SOLDIER = [46, 54, 84];
const LIFE_BLOOD = [128, 26, 20];
const LIFE_FIRE = [204, 92, 28];
const LIFE_LAYERS = { trade: 'Trade: ships and trains', industry: 'Industry: smoke and building sites', people: 'People: migrants and refugee camps', unrest: 'Unrest: crowds where people are restless', soldiers: 'Soldiers: recruits, expeditions, burning villages', towns: 'Towns: a street more as each city grows, slums at the edge', events: 'Events: strikes, elections, crashes, envoys', land: 'Land: bad harvests and famine' };

// The way a lane's goods go, from freight.js's legs, as one course the glyphs move along: points [x, y, sea]
// in tile units (x unwrapped across the Earth map's edge), the length along it, and each leg's place in it
// and in the journey's days (scaled so the whole takes the lane's days). Null when there is no way to draw.
function lifeCourse(game, lane) {
  const legs = typeof freightLegs === 'function' ? freightLegs(game, lane) : null;
  if (!legs || !legs.length) return null;
  const pts = [], out = [];
  let days = 0;
  for (const leg of legs) days += leg.days;
  const scale = days > 0 ? lane.days / days : 1;
  let t = 0;
  for (const leg of legs) {
    const sea = leg.mode === 'sea' || leg.mode === 'port' ? 1 : 0;
    const start = pts.length ? pts.length - 1 : 0;
    for (let i = 0; i < leg.pts.length; i++) {
      let [x, y] = leg.pts[i];
      // A leg starts where the last ended; the first point is the same one (or the quay beside the town).
      if (i === 0 && pts.length) { const q = pts[pts.length - 1]; if (Math.abs(q[0] - x) < 1e-6 && Math.abs(q[1] - y) < 1e-6) continue; }
      // Keep the course continuous where a sea leg was unwrapped across the map's edge.
      if (pts.length) { const W = game.world.W, px = pts[pts.length - 1][0]; while (x - px > W / 2) x -= W; while (px - x > W / 2) x += W; }
      pts.push([x, y, sea]);
    }
    out.push({ mode: leg.mode, i0: start, i1: pts.length - 1, t0: t, days: leg.days * scale, at: leg.at });
    t += leg.days * scale;
  }
  if (pts.length < 2) return null;
  const lens = new Float32Array(pts.length);
  for (let i = 1; i < pts.length; i++) lens[i] = lens[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  for (const L of out) { L.d0 = lens[L.i0]; L.d1 = lens[L.i1]; }
  return { pts, lens, total: lens[pts.length - 1] || 0, legs: out, days: t };
}

// Point, heading and whether it is at sea, at distance d along a route.
function lifeSample(r, d) {
  const { pts, lens, total } = r;
  d = Math.max(0, Math.min(total, d));
  let lo = 0, hi = pts.length - 1;
  while (lo + 1 < hi) { const m = (lo + hi) >> 1; if (lens[m] <= d) lo = m; else hi = m; }
  const a = pts[lo], b = pts[hi], seg = Math.max(1e-6, lens[hi] - lens[lo]), u = (d - lens[lo]) / seg;
  return { x: a[0] + (b[0] - a[0]) * u, y: a[1] + (b[1] - a[1]) * u, dx: b[0] - a[0], dy: b[1] - a[1], sea: u < 0.5 ? a[2] : b[2] };
}

function lifeHash(a, b) { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); }

// What the map should show this week, read from the game.
function lifeSnapshot(game) {
  const provs = game.world.provinces, now = game.month + ((typeof App !== 'undefined' && App.day) ? (App.day - 1) / 30 : 0);
  const BM = typeof ECON !== 'undefined' && ECON.BUILD_MONTHS ? ECON.BUILD_MONTHS : 6;
  // Building sites, one per province.
  const sites = {}, keys = new Set();
  for (const c of game.countries) {
    if (!c.alive || !c.econ || !c.econ.projects) continue;
    for (const pr of c.econ.projects) {
      const p = provs[pr.prov];
      if (!p) continue;
      keys.add(c.id + ':' + pr.prov + ':' + pr.t + ':' + pr.done);
      const s = sites[pr.prov] || (sites[pr.prov] = { prov: pr.prov, owner: c.id, n: 0, types: {}, prog: 0, left: Infinity });
      s.n++; s.types[pr.t] = (s.types[pr.t] || 0) + 1;
      const prog = Math.max(0, Math.min(1, 1 - (pr.done - now) / BM));
      if (prog > s.prog) s.prog = prog;
      s.left = Math.min(s.left, Math.max(0, pr.done - game.month));
    }
  }
  // Works: industry smokes while it runs; extraction and farms are not drawn here.
  const works = [];
  for (const p of provs) {
    if (p.owner < 0 || !p.buildings || !p.buildings.length) continue;
    let run = 0, idle = 0; const types = {};
    for (const b of p.buildings) {
      const def = BUILDINGS[b.t];
      if (!def || def.kind !== 'Industry' || !(b.level > 0)) continue;
      const a = b.active == null ? 1 : b.active;
      run += b.level * a; idle += b.level * (1 - a);
      types[b.t] = (types[b.t] || 0) + b.level;
    }
    if (run + idle < 0.5) continue;
    works.push({ prov: p.id, owner: p.owner, run, idle, types });
  }
  // Industry is everywhere in a modern world: draw the industrial centres, the biggest fifth or so.
  works.sort((a, b) => (b.run + b.idle) - (a.run + a.idle));
  const keep = Math.max(8, Math.min(MAPLIFE.WORKS, Math.round(works.length * 0.22)));
  works.length = Math.min(works.length, keep);
  // Trade lanes: what freight.js says goes from each seller to each buyer this month, the most tons first,
  // with what one shipment carries; the player's own lanes always.
  const lanes = [];
  const Fr = game._freight;
  if (Fr && Fr.lanes && typeof freightShipment === 'function') {
    const me = game.player;
    const alive = L => game.countries[L.a] && game.countries[L.a].alive && game.countries[L.b] && game.countries[L.b].alive;
    const top = Fr.lanes.filter(alive).slice(0, MAPLIFE.LANES);
    const mine = Fr.lanes.filter(L => (L.a === me || L.b === me) && alive(L) && !top.includes(L)).slice(0, MAPLIFE.LANES);
    const tmax = top.length ? top[0].t : 1;
    for (const L of top.concat(mine)) lanes.push({ L, a: L.a, b: L.b, ship: freightShipment(game, L), share: L.t / tmax,
      key: [L.a, L.b, L.mode, L.pa, L.pb].join(':') });
  }
  const railSig = typeof railNetwork === 'function' ? railNetwork(game).sig : '';
  // This season's journeys.
  const treks = [];
  const mv = game._moves;
  if (mv && mv.by) {
    const list = Object.values(mv.by).filter(m => m.n >= MAPLIFE.TREK_MIN && provs[m.from] && provs[m.to]);
    list.sort((x, y) => y.n - x.n);
    for (const m of list.slice(0, MAPLIFE.TREKS)) {
      const abroad = provs[m.from].owner !== provs[m.to].owner;
      treks.push(Object.assign({ abroad, since: mv.month }, m));
    }
  }
  // Columns driven by police and soldiers (removal.js): the deported and expelled on the road, and those who
  // flee ahead of them, this month.
  for (const c of game.countries) {
    const op = c.alive && c.removalOp;
    if (!op) continue;
    if (op.last && op.last.to != null && op.last.n >= 1 && provs[op.last.to]) treks.unshift({ from: op.p, to: op.last.to, n: Math.max(op.last.n, MAPLIFE.TREK_MIN), dead: op.last.dead, fleeing: true, forced: op.kind, people: op.people, abroad: provs[op.last.to].owner !== c.id, since: game.month });
    if (op.lastFled && op.lastFled.n >= 1 && provs[op.lastFled.to]) treks.unshift({ from: op.p, to: op.lastFled.to, n: Math.max(op.lastFled.n, MAPLIFE.TREK_MIN), dead: 0, fleeing: true, ahead: true, people: op.people, abroad: true, since: game.month });
  }
  // The land: bad harvests, hunger turning to famine, and camps where refugees shelter.
  const land = [];
  for (const p of provs) {
    if (p.owner < 0) continue;
    const ref = p.refugees ? Object.values(p.refugees).reduce((s, r) => s + ((r && r[0]) || 0), 0) : 0;
    if (!p.famine && !p.harvest && !(ref > 500)) continue;
    land.push({ prov: p.id, owner: p.owner, famine: p.famine || null, harvest: p.harvest || null, hunger: p.hunger || 0, refugees: ref });
  }
  // Towns: houses added as the city grows, shacks at the edges as slums spread.
  const towns = [];
  if (typeof urbanPop === 'function') {
    for (const p of provs) {
      if (p.owner < 0 || !p.pops) continue;
      const u = urbanPop(p);
      if (u > MAPLIFE.TOWN_MIN) towns.push({ prov: p.id, owner: p.owner, urban: u, slum: p.slum || 0 });
    }
    towns.sort((a, b) => b.urban - a.urban);
    towns.length = Math.min(towns.length, 80);
  }
  // Unrest: crowds gather in the towns where it runs high (balance.js provinceUnrest: the nation's unrest, as the
  // province's own causes raise or lower it), and riot past the level revolts start from. A movement that has
  // taken to the streets this season marches in the capital, where it marches in the game (movements.js).
  const crowds = [], marches = [];
  if (typeof provinceUnrest === 'function') {
    for (const p of provs) {
      if (p.owner < 0 || !p.pops || !(p.pop > 0)) continue;
      const u = provinceUnrest(game, p);
      if (!(u >= MAPLIFE.CROWD_MIN)) continue;
      crowds.push({ prov: p.id, owner: p.owner, unrest: u, why: (p._unrestWhy || []).slice(0, 3).map(x => String(x[0])), rel: p.unrestRel || 1,
        urban: typeof urbanPop === 'function' ? urbanPop(p) : 0 });
    }
    const me = game.player;
    crowds.sort((a, b) => (b.owner === me) - (a.owner === me) || b.unrest - a.unrest);
    crowds.length = Math.min(crowds.length, MAPLIFE.CROWDS);
  }
  if (typeof MOVEMENT_KEYS !== 'undefined') {
    for (const c of game.countries) {
      if (!c.alive || !c.movements || !provs[c.capital]) continue;
      for (const k of MOVEMENT_KEYS) {
        const m = c.movements[k];
        if (!m || m.streets == null || game.month - m.streets < 0 || game.month - m.streets > 3) continue;
        marches.push({ cid: c.id, prov: c.capital, key: k, name: MOVEMENTS[k].name, since: m.streets, support: m.support || 0, radicalism: m.radicalism || 0,
          demand: typeof demandText === 'function' ? demandText(c, k) : '' });
      }
    }
  }
  // Soldiers abroad (colonize.js): expeditions on the march or at sea, landings being fought, and garrisons
  // burning villages in reprisal for raids (the season's dead, g.seasonKilled, until the season's news is written).
  const expeditions = [], burning = [];
  for (const c of game.countries) {
    const C = c.alive && c.colonies;
    if (!C) continue;
    for (const e of C.exp || []) {
      if (!provs[e.prov] || !provs[e.from]) continue;
      const gone = Math.max(0, game.month - (e.m == null ? game.month : e.m)), travel = gone + Math.max(0, e.left || 0);
      expeditions.push({ cid: c.id, from: e.from, prov: e.prov, by: e.by, men: e.men || 0, men0: e.men0 || e.men || 0, lost: e.lost || 0,
        landing: !(e.left > 0), prog: travel > 0 ? gone / travel : 1, left: Math.max(0, e.left || 0), killed: (e.killed || 0) + (e.civilians || 0), m: e.m });
      if (!(e.left > 0) && (e.civilians || 0) >= 1) burning.push({ cid: c.id, prov: e.prov, dead: (e.killed || 0) + (e.civilians || 0), total: (e.killed || 0) + (e.civilians || 0), men: e.men || 0, landing: true });
    }
    for (const k in C.gar || {}) {
      const g = C.gar[k], p = provs[+k];
      if (!p || !g || !(g.seasonKilled >= 1)) continue;
      burning.push({ cid: c.id, prov: p.id, dead: g.seasonKilled, total: g.killed || 0, men: g.men || 0, landing: false });
    }
  }
  return { game, month: game.month, week: game.week, sites, keys, works, lanes, railSig, treks, land, towns, crowds, marches, expeditions, burning };
}

// Recruits and the men sent home: a province's soldiers (p.pops.soldiers: they are counted where they enlisted,
// economy.js) against the month before. More is a column of recruits marching in from the villages to the depot
// in its town; fewer, in a nation at peace, is men sent home walking back out to the fields (at war the fallen
// are what makes the army smaller, and the war layer shows the fronts). Soldiers who died this month (abroad on an
// expedition or in a garrison: buryTheDead, warfare.js, takes them from every province's soldiers alike, counted in
// c._warDead) are taken out first, so the dead are never drawn walking home and recruits are counted whole.
// prev: the soldiers by province a month ago; dead: each nation's soldiers who died since (by nation id).
function lifeMusters(game, prev, dead) {
  const out = [];
  if (!prev) return out;
  const provs = game.world.provinces, held = {};
  for (const p of provs) if (p.owner >= 0 && prev[p.id] > 0) held[p.owner] = (held[p.owner] || 0) + prev[p.id];
  for (const p of provs) {
    if (p.owner < 0 || !p.pops || prev[p.id] == null) continue;
    const died = dead && dead[p.owner] > 0 && held[p.owner] > 0 ? dead[p.owner] * prev[p.id] / held[p.owner] : 0;
    const d = (p.pops.soldiers || 0) - prev[p.id] + died;
    if (Math.abs(d) < MAPLIFE.MUSTER_MIN) continue;
    const c = game.countries[p.owner];
    if (!c || !c.alive) continue;
    const war = typeof isAtWar === 'function' ? isAtWar(game, c.id) : false;
    if (d < 0 && war) continue;
    out.push({ prov: p.id, owner: p.owner, men: d, mobilized: !!c.mobilized, war, month: game.month });
  }
  out.sort((a, b) => Math.abs(b.men) - Math.abs(a.men));
  out.length = Math.min(out.length, MAPLIFE.MUSTERS);
  return out;
}

// A town's street plan: grid cells around its centre in the order it builds them (nearest first, a little
// irregular, the same order every time), and how many it has now from its townspeople (MAPLIFE.TOWN_STEP:
// a block more for every fifth or so more people). The fraction is the next block's plot being built up.
const LIFE_PLAN = (() => {
  const cells = [];
  for (let i = -5; i <= 5; i++) for (let j = -4; j <= 4; j++) cells.push([i, j]);
  return cells;
})();
function lifeTownPlan(prov) {
  return LIFE_PLAN.map(([i, j]) => [i, j, Math.hypot(i, j * 1.25) + lifeHash(prov + i * 7, j * 13 + 5) * 0.9])
    .sort((a, b) => a[2] - b[2]).slice(0, MAPLIFE.TOWN_BLOCKS + 14);
}
function lifeTownBlocks(urban) {
  if (!(urban > MAPLIFE.TOWN_MIN)) return 0;
  const n = 3 + Math.log(urban / MAPLIFE.TOWN_MIN) / Math.log(1 + MAPLIFE.TOWN_STEP);
  return Math.min(MAPLIFE.TOWN_BLOCKS, n);
}

// News as a vignette on the map: which glyph, its caption, and whether it is major (seen zoomed out, stays longer).
// Read from the news log's kind and words; nothing here changes the game.
function lifeVignetteOf(e) {
  if (!e || !e.ids || !e.ids.length) return null;
  const k = e.kind, full = e.text || '';
  // An event's line is "Nation: its title. The answer chosen. What came of it." Only its title says what happened.
  const t = k === 'event' ? (full.split('. ')[0] || '') : full;
  if (k === 'election') return { glyph: 'ballot', cap: 'Election', major: true };
  if (/\b(strikes?|striking|walkout|picket)\b(?!\s+down)/i.test(t)) return { glyph: 'crowd', cap: /riot/i.test(t) ? 'Strikes and riots' : 'Strike', major: k === 'crisis' };
  if (!/backbench/i.test(t) && /\briots?\b|uprising|revolt|rebellion|insurrection|unrest erupts|protest|demonstrat/i.test(t)) return { glyph: 'riot', cap: /uprising|revolt|rebellion|insurrection/i.test(t) ? 'Uprising' : 'Riots', major: true };
  if (/coup|seizes (the )?(capital|power)|proclaimed|comes to power|abdicates|steps down|revolution/i.test(t)) return { glyph: 'flag', cap: /coup/i.test(t) ? 'Coup' : 'New government', major: true, red: true };
  if (/declares war/i.test(t)) return { glyph: 'swords', cap: 'War declared', major: true, red: true };
  if (/captures|falls to|is occupied/i.test(t)) return { glyph: 'flag', cap: 'Captured', major: true, red: true };
  if (/capitulates|peace is signed|has ended|signs? (a )?peace/i.test(t) && k === 'war') return { glyph: 'dove', cap: 'Peace', major: true };
  if (/bank run|banks close|banks? (fail|collapse)|failing banks/i.test(t)) return { glyph: 'bank', cap: 'Bank run', major: true };
  if (/financial crash|crash rocks|stock market|panic/i.test(t)) return { glyph: 'bank', cap: 'Crash', major: true };
  if (/bankruptcies|businesses fail/i.test(t)) return { glyph: 'shut', cap: 'Bankruptcies', major: false };
  if (/defaults|cannot pay|runs out of foreign/i.test(t)) return { glyph: 'bank', cap: 'Default', major: true };
  if (/famine/i.test(t)) return { glyph: 'crows', cap: 'Famine', major: true };
  if (/harvest|drought|blight|crop/i.test(t)) return { glyph: 'sheaf', cap: 'Bad harvest', major: false };
  if (/adopts a new law|law passes|passes the|enacts/i.test(t)) return { glyph: 'scroll', cap: 'New law', major: false };
  if (k === 'event' && /blaze|\bfire\b|flood|explosion|pit collapse|earthquake|epidemic|disaster|tragedy/i.test(t)) return { glyph: 'flame', cap: 'Disaster', major: false };
  if (k === 'culture' && /unveils|invents/i.test(t)) return { glyph: 'gear', cap: 'Invention', major: false };
  if (k === 'culture' && /publishes/i.test(t)) return { glyph: 'book', cap: 'New book', major: false };
  if (k === 'diplo' && /pact|alliance|treaty|accord/i.test(t)) return { glyph: 'pact', cap: 'Pact', major: false };
  return null;
}

// Where the news happened: a province it names (of a nation it concerns, else any), or the first nation's capital.
function lifePlaceOf(game, e, names) {
  const provs = game.world.provinces, t = e.text || '';
  let best = -1, bl = 0;
  for (const [name, id] of names) {
    if (name.length <= bl || t.indexOf(name) < 0) continue;
    const p = provs[id];
    if (p.owner < 0) continue;
    // A province's name must stand as a word, and be one of the nations' own unless captured.
    const i = t.indexOf(name), a = t[i - 1], b = t[i + name.length];
    if ((a && /[A-Za-z]/.test(a)) || (b && /[a-z]/.test(b))) continue;
    if (!e.ids.includes(p.owner) && !/captures|falls|occupied/i.test(t)) continue;
    best = id; bl = name.length;
  }
  if (best >= 0) return best;
  const c = game.countries[e.ids[0]];
  return c && c.alive && provs[c.capital] ? c.capital : -1;
}

function lifeOrdinal(n) { const m = n % 100, k = n % 10; return n + (m >= 11 && m <= 13 ? 'th' : k === 1 ? 'st' : k === 2 ? 'nd' : k === 3 ? 'rd' : 'th'); }

// What one shipment is, carries, and where it is on its way: the hover over a ship, train or wagon.
function lifeShipmentTip(g, vh) {
  const C = id => g.countries[id], L = vh.L, sh = vh.ship, provs = g.world.provinces, Fr = g._freight;
  const year = typeof freightYear === 'function' ? freightYear(g) : startYearOf(g) + yearsOf(g.month);
  const t = n => Math.round(n).toLocaleString('en-US');
  const shipName = year < 1865 ? 'merchant sailing ship' : 'cargo steamer';
  let what = vh.sea ? 'A ' + shipName : vh.road ? (year < 1915 ? 'A wagon train' : 'A lorry convoy') : 'A goods train';
  // Overland to or from the port, a ship's cargo travels by train or by road.
  const toPort = L.mode === 'sea' && !vh.sea ? (vh.age < (vh.r.legs.find(g => g.mode === 'port') || { t0: 0 }).t0 ? 'to' : 'from') : null;
  if (toPort) what += ` (a ${shipName}'s cargo)`;
  const cargo = sh.cargo.slice(0, 3).map(([gi, tons]) => `${t(tons)} t ${esc(GOODS[GOOD_KEYS[gi]].name.toLowerCase())}`).join(', ');
  const pname = id => (provs[id] ? esc(provs[id].name) : '');
  const left = Math.max(0, Math.ceil(vh.D - vh.age)), out = Math.floor(vh.age);
  let where;
  if (vh.leg === 'port') where = vh.at === L.pa ? `Loading at the port of ${pname(L.pa)}` : `Unloading at the port of ${pname(L.pb)}`;
  else if (vh.leg === 'sea') where = `At sea from ${pname(L.pa)} to ${pname(L.pb)}`;
  else where = (vh.road ? 'On the road' : 'On the railway') + (toPort === 'to' ? ` to the port of ${pname(L.pa)}` : toPort === 'from' ? ` from the port of ${pname(L.pb)}` : '');
  where += `, ${out} day${out === 1 ? '' : 's'} out, ${left} day${left === 1 ? '' : 's'} to go.`;
  const way = L.mode === 'sea'
    ? `By sea, ${t(L.seaKm)} km${L.via && L.via.length ? ' through ' + L.via.slice(0, 3).map(esc).join(', ') : ''}${L.landKm > 1 ? `, and ${t(L.landKm)} km overland to and from the ports` : ''}`
    : `Overland, ${t(L.km)} km${L.railKm > 1 ? ` (${t(L.railKm)} by rail)` : ''}`;
  const perTon = L.perTon * ((Fr && Fr.level) || 1), share = sh.tons > 0 && vh.v > 0 ? perTon * sh.tons / (vh.v * 1e9) : 0;
  const many = vh.stride > 1 ? `One of about ${Math.round(vh.under)} shipments under way on this lane (${sh.n} a month); every ${vh.stride === 2 ? 'other' : lifeOrdinal(vh.stride)} one is drawn.` : `${sh.n} shipment${sh.n === 1 ? '' : 's'} a month on this lane.`;
  return `<b>${what}: ${esc(C(L.a).name)} → ${esc(C(L.b).name)}</b><br>${t(sh.tons)} t: ${cargo}${sh.cargo.length > 3 ? ' …' : ''}, worth ${fmtFlow(vh.v)}.<br>${where}<br>` +
    `<span class="muted">${way}: ${Math.round(L.days)} days door to door. Carriage about $${perTon.toFixed(perTon < 10 ? 1 : 0)} a ton, ${Math.round(share * 100)}% of the cargo's worth, paid by the buyer to its carriers. ${many}</span>`;
}

const MapLife = {
  canvas: null, ctx: null, on: true, raf: 0, snap: null, snapKey: '',
  layers: { trade: true, industry: true, people: true, unrest: true, soldiers: true, towns: true, events: true, land: true },
  envoys: [],
  vignettes: [], vigSeen: null, vigGame: null, far: false, me: -1, dim: () => 1,
  routes: new Map(), routeWorld: null, routeQueue: [], openings: [], hits: [], clock: 0, lastT: 0,

  init() {
    if (typeof document === 'undefined' || this.canvas) return;
    const wrap = document.getElementById('map-wrap'), labels = document.getElementById('labels');
    if (!wrap || !labels) return;
    try {
      this.on = localStorage.getItem('mapLife') !== 'off';
      const saved = JSON.parse(localStorage.getItem('mapLifeLayers') || '{}');
      for (const k in this.layers) if (saved[k] === false) this.layers[k] = false;
    } catch (e) { /* private window */ }
    const cv = document.createElement('canvas');
    cv.id = 'map-life';
    cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2';
    wrap.insertBefore(cv, labels);
    this.canvas = cv; this.ctx = cv.getContext('2d');
    // News vignettes sit above the labels, so a country's name never hides what just happened there.
    const top = document.createElement('canvas');
    top.id = 'map-life-top';
    top.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:3';
    labels.insertAdjacentElement('afterend', top);
    this.top = top; this.topCtx = top.getContext('2d');
    const bar = document.getElementById('map-zoom');
    if (bar && !document.getElementById('life-btn')) {
      const b = document.createElement('button');
      b.id = 'life-btn'; b.className = 'wv-btn';
      b.setAttribute('aria-label', 'Life on the map');
      b.innerHTML = '<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 17.5V10l4 2.5V10l4 2.5V6.5h3v11z"/><path d="M13 4.5c.8-1.6 2.6-1.8 3.4-.8M14.6 2.2c.9-.8 2.2-.6 2.9.3"/></svg>';
      b.addEventListener('click', e => { e.stopPropagation(); this.toggleMenu(); });
      bar.appendChild(b);
      this.btn = b;
      // The layers menu: everything on or off, and each kind of life on its own.
      const menu = document.createElement('div');
      menu.id = 'life-menu'; menu.className = 'hidden';
      menu.style.cssText = 'position:absolute;right:56px;bottom:14px;z-index:5;padding:8px 12px;min-width:250px;background:linear-gradient(#f4ecd8f4,#e9dcbcf4);border:1px solid #8a6a3a;border-radius:6px;box-shadow:0 4px 18px #0007;color:#3b2a1a;font:13px/1.5 "EB Garamond",Georgia,serif';
      menu.innerHTML = `<div style="font-weight:600;letter-spacing:.06em;text-transform:uppercase;font-size:11px;margin-bottom:4px">Life on the map</div>
        <label style="display:block;cursor:pointer"><input type="checkbox" data-life="all"> <b>Show life on the map</b></label>
        ${Object.entries(LIFE_LAYERS).map(([k, t]) => `<label style="display:block;cursor:pointer;padding-left:14px"><input type="checkbox" data-life="${k}"> ${t}</label>`).join('')}
        <div style="font-size:11.5px;opacity:.75;margin-top:4px;max-width:250px">Zoomed out you see the big flows, major news and your own nation; zoom in for everything. Hover anything to see what it is.</div>`;
      menu.addEventListener('click', e => e.stopPropagation());
      menu.addEventListener('change', e => {
        const k = e.target.dataset.life;
        if (k === 'all') this.toggle(e.target.checked);
        else if (k) this.setLayer(k, e.target.checked);
      });
      wrap.appendChild(menu);
      this.menu = menu;
      document.addEventListener('click', () => menu.classList.add('hidden'));
    }
    this.syncBtn();
    this.kick();
  },

  toggleMenu() {
    if (!this.menu) return;
    this.menu.classList.toggle('hidden');
    this.syncBtn();
  },

  setLayer(k, v) {
    if (!(k in this.layers)) return;
    this.layers[k] = !!v;
    try { localStorage.setItem('mapLifeLayers', JSON.stringify(this.layers)); } catch (e) { /* private window */ }
    this.syncBtn();
    this.redraw3d();
    this.kick();
  },

  syncBtn() {
    if (this.menu) for (const el of this.menu.querySelectorAll('input[data-life]')) {
      const k = el.dataset.life;
      el.checked = k === 'all' ? this.on : !!this.layers[k];
      el.disabled = k !== 'all' && !this.on;
    }
    if (!this.btn) return;
    this.btn.classList.toggle('active', this.on);
    this.btn.title = this.on
      ? 'Life on the map: ships and trains carry real trade, factories smoke while they run, building sites rise, migrants walk, crowds gather where unrest runs high, recruits march, towns grow, news happens where it happens. Click for layers'
      : 'Life on the map is off. Click to turn it or its layers on';
  },

  toggle(v) {
    this.on = v == null ? !this.on : !!v;
    try { localStorage.setItem('mapLife', this.on ? 'on' : 'off'); } catch (e) { /* private window */ }
    this.syncBtn();
    this.redraw3d();
    this.kick();
  },

  reduced() {
    if (typeof Settings !== 'undefined' && Settings.isReducedMotion && Settings.isReducedMotion()) return true;
    return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  },

  active() {
    if (!this.on || typeof App === 'undefined' || !App.game || !App.renderer || !App.renderer.world) return false;
    // The globe (globe.js) carries no life yet: its ships, smoke and columns come with a later step.
    if (App.map3d && App.map3d.globe && App.map3d.globe.on) return false;
    // The 3D map switched on but its world not built yet: nothing to draw over.
    return !(App.map3d && App.map3d.active && !App.map3d.world);
  },

  // The 3D tabletop is showing: its frame loop draws this layer (frame3d), in step with its camera.
  in3d() {
    return typeof App !== 'undefined' && !!(App.map3d && App.map3d.active && App.map3d.world);
  },

  // How fast life moves now: 0 while the game stands still (paused, choosing a nation, a dialog
  // holding the clock), otherwise by the game's speed.
  rate() {
    if (typeof App === 'undefined' || !App.game || !(App.speed > 0)) return 0;
    if (typeof UI !== 'undefined' && (UI.choosing || UI.dragging || (UI.modalOpen && UI.modalOpen()))) return 0;
    return MAPLIFE.RATE[Math.min(MAPLIFE.RATE.length - 1, App.speed)] || 0;
  },

  // Moves the life clock on by the time since the last frame, at the game's pace; returns it (ms).
  // Called with a frame's timestamp; calling it twice in one frame moves nothing the second time.
  tick(t) {
    const dt = this.lastT ? Math.max(0, Math.min(MAPLIFE.MAX_FRAME_MS, t - this.lastT)) : 0;
    this.lastT = t;
    const rate = this.rate();
    this.clock += dt * rate;
    // The shipments' calendar moves at the calendar's own pace (a day every DAY_MS at this speed).
    if (rate > 0 && this._gd != null && typeof App !== 'undefined') {
      const per = App.speed >= 5 ? (typeof MONTH_SKIP_MS !== 'undefined' ? MONTH_SKIP_MS / FREIGHT_MONTH_DAYS : 20) : (typeof DAY_MS !== 'undefined' ? DAY_MS[App.speed] : 165);
      if (per > 0) this._gd += dt / per;
    }
    return this.clock;
  },

  // Called by the 3D map at the end of each of its frames.
  frame3d(t) {
    const live = this.active();
    if (!live && this._blank) return;
    // Under reduced motion nothing moves: draw again only when the view or the week changes.
    if (live && this.reduced()) {
      const c = App.map3d.cam, key = [c.tx, c.tz, c.d, c.tilt, App.map3d.styleMode, this.snapKey, App.game.log.length, JSON.stringify(this.layers)].join('|');
      if (key === this._still && t - (this._stillAt || 0) < 2000) return;
      this._still = key; this._stillAt = t;
    }
    this.draw(this.tick(t), live);
    this._blank = !live;
  },

  // The 3D map draws its models anew only when it renders; it needs a render after a change here.
  redraw3d() {
    if (this.in3d()) App.map3d.dirty = true;
  },

  // Starts the frame loop if it is not running.
  kick() {
    if (this.raf || typeof requestAnimationFrame !== 'function') return;
    this.raf = requestAnimationFrame(t => { this.raf = 0; this.frame(t); });
  },

  frame(t) {
    // On the 3D tabletop its own frame loop draws this layer; look again later in case the flat map returns.
    if (this.in3d()) { if (!this._wait) this._wait = setTimeout(() => { this._wait = 0; this.kick(); }, 500); return; }
    const live = this.active();
    this.draw(this.tick(t), live);
    this._blank = !live;
    // Keep moving while there is something to move; reduced motion draws once per change instead.
    // When off, in 3D or before a game starts, look again twice a second.
    if (live && !this.reduced() && !document.hidden) this.kick();
    else if (!this._wait) this._wait = setTimeout(() => { this._wait = 0; this.kick(); }, 500);
  },

  refresh(game) {
    const key = game.month + ':' + (game.week || 0) + ':' + (game._moves ? game._moves.month : -1);
    if (this.snap && this.snap.game === game && this.snapKey === key) return;
    const prev = this.snap && this.snap.game === game ? this.snap : null;
    // A new or loaded game: flags and envoys of the last one would otherwise wait out its paused clock.
    if (!prev) { this.openings = []; this.envoys = []; }
    this.snap = lifeSnapshot(game);
    this.snapKey = key;
    this.redraw3d();
    // A project that is gone and was due is a works that just opened: raise its flag.
    if (prev && !this.reduced()) {
      for (const k of prev.keys) {
        if (this.snap.keys.has(k)) continue;
        const [cid, prov, , done] = k.split(':').map(Number);
        if (done <= game.month && !this.openings.some(o => o.prov === prov)) this.openings.push({ prov, cid, born: this.clock });
      }
      if (this.openings.length > 24) this.openings.splice(0, this.openings.length - 24);
    }
    if (this.routeWorld !== game.world) { this.routeWorld = game.world; this.routes.clear(); }
    this.monthly(game, !prev);
  },

  // Once a month: the recruits who joined and the men sent home since last month (lifeMusters), and each town's
  // townspeople over the last year (for its hover). A new or loaded game starts the record afresh.
  monthly(game, fresh) {
    const M = this.mon;
    if (!fresh && M && M.game === game && M.month === game.month) return;
    const provs = game.world.provinces, soldiers = new Float64Array(provs.length), urban = new Float64Array(provs.length);
    for (const p of provs) {
      soldiers[p.id] = p.pops ? (p.pops.soldiers || 0) : 0;
      urban[p.id] = p.pops && typeof urbanPop === 'function' ? urbanPop(p) : 0;
    }
    // Soldiers who died abroad since last month, by nation (c._warDead counts the year's dead and starts again in January).
    const deadNow = {}, dead = {};
    for (const c of game.countries) deadNow[c.id] = c._warDead || 0;
    const same = !fresh && M && M.game === game;
    if (same) for (const id in deadNow) { const was = M.dead[id] || 0; dead[id] = deadNow[id] >= was ? deadNow[id] - was : deadNow[id]; }
    const cont = same && game.month === M.month + 1;
    this.musters = cont ? lifeMusters(game, M.soldiers, dead) : [];
    // The towns' record runs on across a skipped month; it starts again with a new or loaded game, or going back.
    const years = (same && game.month > M.month ? M.years : []).concat([{ m: game.month, u: urban }]).filter(y => game.month - y.m <= RHYTHM.YEAR);
    this.mon = { game, month: game.month, soldiers, years, dead: deadNow };
  },

  // A town's townspeople a year ago (or as far back as the record goes), and how many months back that is.
  townAgo(prov) {
    const Y = this.mon && this.mon.years;
    if (!Y || Y.length < 2) return null;
    return { urban: Y[0].u[prov], months: this.mon.month - Y[0].m };
  },

  // The course of a lane's shipments (lifeCourse), worked out a few a frame and kept while the lane, its ports,
  // the railways and the two capitals stay as they are.
  route(game, lane) {
    const snap = this.snap, A = game.countries[lane.a], B = game.countries[lane.b];
    const key = lane.key + ':' + (snap ? snap.railSig : '') + ':' + (A && A.capital) + ':' + (B && B.capital);
    const r = this.routes.get(key);
    if (r !== undefined) return r;
    if (!this.routeQueue.some(q => q.key === key)) this.routeQueue.push({ key, L: lane.L });
    return null;
  },

  // Works out a few queued courses within the frame's budget.
  routeSome(game) {
    const start = performance.now();
    if (this.routes.size > 600) this.routes.clear();
    while (this.routeQueue.length && performance.now() - start < MAPLIFE.ROUTE_BUDGET_MS) {
      const q = this.routeQueue.shift();
      let r = null;
      try { r = lifeCourse(game, q.L); } catch (e) { r = null; }
      this.routes.set(q.key, r && r.total > 0.5 ? r : false);
    }
  },

  // The game's calendar in days (an average month's days each month), moving smoothly between the calendar's days at the game's
  // speed: what the shipments' timetables run by. Stands still while the game is paused.
  gameDays(game) {
    const cal = game.month * FREIGHT_MONTH_DAYS + Math.max(0, ((typeof App !== 'undefined' && App.day) || 1) - 1);
    if (this._gdGame !== game || this._gd == null || Math.abs(this._gd - cal) > 3) { this._gd = cal; this._gdGame = game; }
    this._gd = Math.max(cal, Math.min(cal + 1, this._gd));
    return this._gd;
  },

  draw(now, live) {
    const cv = this.canvas;
    if (!cv) return;
    const wrap = cv.parentElement, wr = wrap.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(wr.width * dpr) || cv.height !== Math.round(wr.height * dpr)) {
      cv.width = Math.round(wr.width * dpr); cv.height = Math.round(wr.height * dpr);
    }
    const ctx = this.ctx, tctx = this.topCtx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, wr.width, wr.height);
    if (tctx) {
      if (this.top.width !== cv.width || this.top.height !== cv.height) { this.top.width = cv.width; this.top.height = cv.height; }
      tctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      tctx.clearRect(0, 0, wr.width, wr.height);
    }
    this.hits = [];
    if (!live) return;
    const game = App.game, world = App.renderer.world;
    if (game.world !== world) return;
    this.refresh(game);
    this.routeSome(game);
    // Where a tile point falls on screen. The flat map is a straight scale; the 3D tabletop projects through its
    // camera (behind the camera comes out far off screen, so nothing is drawn there).
    const v3 = this.in3d() ? App.map3d : null;
    let P, pxt;
    if (v3) {
      const paper = v3.paperBlend(), flat = paper > 0.98;
      P = (x, y) => v3.project(x, y, flat) || [-1e5, -1e5];
      pxt = v3.scaleAt(v3.cam.tx, v3.cam.tz) || 4;
      // How far the 3D models have taken over from the ink (the models' own fade, MAP3D_TRAFFIC_VERT).
      const k = Math.max(0, Math.min(1, (0.56 - paper) / 0.44));
      this.relief = k * k * (3 - 2 * k);
    } else {
      const mr = App.renderer.canvas.getBoundingClientRect();
      const fx = mr.width / world.W, fy = mr.height / world.H;
      const ox = mr.left - wr.left, oy = mr.top - wr.top;
      P = (x, y) => [ox + x * fx, oy + y * fy];
      pxt = fx;
      this.relief = 0;
    }
    this.pxt = pxt;
    const vis = (x, y, m) => x > -m && y > -m && x < wr.width + m && y < wr.height + m;
    // Zoomed in on the tabletop, the hover spots follow the models, which move only when the 3D map renders.
    const T = this.time(v3 && this.relief > 0.5 && v3._lifeT != null ? v3._lifeT : now);
    // Glyph size follows the zoom, within reason; at the widest view things are small and few.
    const zs = Math.max(0.75, Math.min(2.4, pxt / 4.5));
    // The people's sprites are made for this zoom step and pixel density (lifefigures.js).
    const zstep = Math.round(Math.max(0.8, Math.min(2.4, zs)) * 4);
    LifeFigures.use(zstep, dpr);
    this.figZ = zstep / 4;
    const me = UI && !UI.choosing ? game.player : -1;
    const spacing = typeof provinceSpacing === 'function' ? provinceSpacing(game) : 8;
    const snap = this.snap;
    const spot = (prov, slot) => this.spotOf(game, prov, slot, spacing);
    const ink = (rgb, a) => `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a.toFixed(3)})`;

    // Detail by zoom, your nation first: zoomed out, only the big flows and the major news show, and
    // other nations' life is drawn faint; zoomed in, everything at full strength.
    this.far = zs < MAPLIFE.FAR_ZS;
    this.me = me;
    this.dim = owner => (me < 0 || owner === me) ? 1 : this.far ? MAPLIFE.FOREIGN_FAR : MAPLIFE.FOREIGN_NEAR;
    const L = this.layers;

    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (L.land || L.people) this.drawLand(ctx, game, snap, P, vis, T, zs, ink, spacing);
    if (L.towns && zs >= MAPLIFE.TOWN_ZS && this.relief < 0.5) this.drawTowns(ctx, game, snap, P, vis, zs, me, ink, spacing, now);
    if (L.soldiers) this.drawBurning(ctx, game, snap, P, vis, T, zs, ink, spot);
    if (L.trade) this.drawLanes(ctx, game, snap, P, vis, T, zs, me, ink);
    if (L.people) this.drawTreks(ctx, game, snap, P, vis, T, zs, ink);
    if (L.unrest) this.drawCrowds(ctx, game, snap, P, vis, T, zs, ink, spot);
    if (L.soldiers) {
      this.drawMusters(ctx, game, P, vis, T, zs, ink, spacing, spot);
      this.drawExpeditions(ctx, game, snap, P, vis, T, zs, ink, spot);
    }
    if (L.industry) {
      this.drawWorks(ctx, game, snap, P, vis, T, zs, me, ink, spot, v3);
      this.drawSites(ctx, game, snap, P, vis, T, zs, me, ink, spot);
      this.drawOpenings(ctx, game, P, vis, now, zs, ink, spot);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    if (L.events && tctx) {
      tctx.save(); tctx.lineCap = 'round'; tctx.lineJoin = 'round';
      this.drawVignettes(tctx, game, P, vis, now, zs, ink, spot);
      this.drawEnvoys(tctx, game, P, vis, now, zs, ink);
      tctx.restore();
    }
  },

  // The clock everything moves by, in seconds: the life clock (tick), held still under reduced motion.
  // The 3D models use it too.
  time(now) {
    return this.reduced() ? 0 : now / 1000;
  },

  // Where a province's glyphs sit: a little away from its centre (capital stars and city rings are there),
  // one slot for works, one for building sites, one for news. The same spot on the flat map and the tabletop.
  spotOf(game, prov, slot, spacing) {
    const p = game.world.provinces[prov], ang = lifeHash(prov, slot) * Math.PI * 2;
    const rr = (spacing || (typeof provinceSpacing === 'function' ? provinceSpacing(game) : 8)) * (0.22 + 0.1 * slot);
    return [p.lx + 0.5 + Math.cos(ang) * rr, p.ly + 0.5 + Math.sin(ang) * rr * 0.8];
  },

  // Every shipment under way on the drawn lanes now, in tile coordinates: the one list both maps draw (the flat
  // map as ink, the tabletop as models). Each lane sends its shipments on a steady timetable (freight.js: the
  // month's tons over one ship's hold, train or convoy), each takes the journey's days of game time, and each
  // keeps its number k as it goes, so a ship seen leaving port is the one that arrives. A busy lane draws every
  // k-th of them (the hover says how many are under way). Cached per moment.
  vehicles(game, T) {
    const snap = this.snap;
    if (!snap || snap.game !== game) return [];
    const now = this.gameDays(game);
    const key = now.toFixed(4) + ':' + this.far + ':' + this.me + ':' + this.routes.size;
    if (this._veh && this._vehSnap === snap && this._vehKey === key) return this._veh;
    const out = [], me = this.me, W = game.world.W;
    for (let li = 0; li < snap.lanes.length && out.length < MAPLIFE.VEHICLES; li++) {
      const lane = snap.lanes[li], L = lane.L;
      const mine = L.a === me || L.b === me;
      if (this.far && !mine && li >= MAPLIFE.FAR_LANES) continue;
      const r = this.route(game, lane);
      if (!r || !(r.days > 0)) continue;
      const n = lane.ship.n, D = r.days, per = FREIGHT_MONTH_DAYS / n;
      const under = n * D / FREIGHT_MONTH_DAYS;
      const most = mine ? MAPLIFE.PER_LANE * 2 : this.far ? Math.max(1, MAPLIFE.PER_LANE >> 1) : MAPLIFE.PER_LANE;
      const stride = Math.max(1, Math.ceil(under / most));
      const ph = lifeHash(L.a * 31 + L.b, 3);
      let k = Math.ceil((now - D) / per - ph);
      k = Math.ceil(k / stride) * stride;
      for (; (k + ph) * per <= now && out.length < MAPLIFE.VEHICLES; k += stride) {
        const age = now - (k + ph) * per;
        if (age < 0 || age >= D) continue;
        let leg = r.legs[0];
        for (const g of r.legs) if (age >= g.t0) leg = g;
        const u = leg.days > 0 ? Math.min(1, (age - leg.t0) / leg.days) : 1;
        const d = leg.d0 + (leg.d1 - leg.d0) * u;
        const s = lifeSample(r, d);
        const sea = leg.mode === 'sea' || leg.mode === 'port';
        out.push({ x: ((s.x % W) + W) % W, y: s.y, hx: s.dx, hy: s.dy, sea, road: leg.mode === 'road', leg: leg.mode, at: leg.at,
          r, d, dir: 1, u: age / D, lane, L, mine, k, age, D, stride, under,
          fade: Math.min(1, age / Math.min(1.5, D * 0.1), (D - age) / Math.min(1.5, D * 0.1)),
          from: L.a, to: L.b, v: L.v / n, ship: lane.ship });
      }
    }
    this._veh = out; this._vehSnap = snap; this._vehKey = key;
    return out;
  },

  // The shipments on the trade lanes: ships at sea, goods trains on the railways, wagons on the roads, from seller
  // to buyer, with a faint dotted line where the ships sail. On the tabletop zoomed in the models carry them
  // and only their hover spots are kept here.
  drawLanes(ctx, game, snap, P, vis, T, zs, me, ink) {
    const inkA = 1 - this.relief, W = game.world.W;
    // Sea-lanes lie at sea level: on the tabletop they are projected flat, without the terrain's height.
    const v3 = this.in3d() ? App.map3d : null, PF = v3 ? (x, y) => v3.project(x, y, true) || [-1e5, -1e5] : P;
    const wrap = x => ((x % W) + W) % W;
    if (inkA > 0.02) {
      for (let li = 0; li < snap.lanes.length; li++) {
        const lane = snap.lanes[li], L = lane.L;
        const mine = L.a === me || L.b === me;
        if (this.far && !mine && li >= MAPLIFE.FAR_LANES) continue;
        if (L.mode !== 'sea') continue;
        const r = this.route(game, lane);
        if (!r) continue;
        const col = mine ? LIFE_MINE : LIFE_INK;
        ctx.globalAlpha = (mine || me < 0 ? 1 : this.dim(-2)) * inkA;
        // A faint dotted sea-lane where ships sail, as an atlas marks its packet routes.
        ctx.setLineDash([1.2, 4.5]);
        ctx.strokeStyle = ink(col, 0.14 + 0.16 * lane.share);
        ctx.lineWidth = 1;
        ctx.beginPath();
        let pen = false, lx = 0;
        for (const pt of r.pts) {
          if (!pt[2]) { pen = false; continue; }
          const x = wrap(pt[0]);
          if (pen && Math.abs(x - lx) > W / 2) pen = false; // across the map's edge
          const q = PF(x, pt[1]);
          if (pen) ctx.lineTo(q[0], q[1]); else { ctx.moveTo(q[0], q[1]); pen = true; }
          lx = x;
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    for (const vh of this.vehicles(game, T)) {
      const q = P(vh.x, vh.y);
      if (!vis(q[0], q[1], 20)) continue;
      if (inkA > 0.02) {
        const col = vh.mine ? LIFE_MINE : LIFE_INK, fade = vh.fade;
        ctx.globalAlpha = (vh.mine || me < 0 ? 1 : this.dim(-2)) * inkA;
        if (vh.sea) this.ship(ctx, q[0], q[1], vh.hx, 4.2 * zs, ink(col, 0.82 * fade), ink([244, 236, 216], 0.7 * fade));
        else if (vh.road) this.wagon(ctx, q[0], q[1], Math.atan2(vh.hy, vh.hx), 3.2 * zs, ink(col, 0.85 * fade));
        else this.train(ctx, q[0], q[1], Math.atan2(vh.hy, vh.hx), 3.6 * zs, ink(col, 0.85 * fade));
      }
      this.hits.push({ x: q[0], y: q[1], r: Math.max(6 * zs, this.relief * this.pxt * 0.5), kind: 'trade', vh, from: vh.from, to: vh.to, v: vh.v, sea: vh.sea });
    }
  },

  // A road convoy: a covered wagon (a lorry, by its shape, in a modern year), along the heading.
  wagon(ctx, x, y, ang, s, col) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(ang);
    ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = Math.max(0.6, s * 0.16);
    ctx.fillRect(-s * 1.1, -s * 0.45, s * 1.5, s * 0.9);
    ctx.fillRect(s * 0.55, -s * 0.38, s * 0.55, s * 0.76);
    ctx.fillStyle = 'rgba(244,236,216,0.85)';
    ctx.fillRect(-s * 0.95, -s * 0.28, s * 1.2, s * 0.56);
    ctx.restore();
  },

  // A small ink steamer, bow toward its heading (mirrored only: an atlas never tilts its ships).
  ship(ctx, x, y, hx, s, col, paper) {
    ctx.save();
    ctx.translate(x, y);
    if (hx < 0) ctx.scale(-1, 1);
    ctx.fillStyle = paper; ctx.strokeStyle = col; ctx.lineWidth = Math.max(0.8, s * 0.2);
    ctx.beginPath();
    ctx.moveTo(-s * 1.4, -s * 0.15); ctx.lineTo(s * 1.5, -s * 0.15); ctx.lineTo(s * 1.0, s * 0.55); ctx.lineTo(-s * 1.15, s * 0.55); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = col;
    ctx.fillRect(-s * 0.3, -s * 0.85, s * 0.45, s * 0.7);
    ctx.beginPath(); ctx.moveTo(-s * 0.95, -s * 0.15); ctx.lineTo(-s * 0.95, -s * 1.25); ctx.stroke();
    // A wake behind it.
    ctx.lineWidth = Math.max(0.6, s * 0.12);
    ctx.beginPath(); ctx.moveTo(-s * 1.6, s * 0.75); ctx.lineTo(-s * 3.0, s * 0.75); ctx.moveTo(-s * 1.8, s * 1.05); ctx.lineTo(-s * 2.6, s * 1.05); ctx.stroke();
    ctx.restore();
  },

  // An engine and two wagons, along the heading.
  train(ctx, x, y, ang, s, col) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(ang);
    ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = Math.max(0.6, s * 0.14);
    // Engine: boiler, cab and stack; then two wagons, with couplings.
    ctx.fillRect(-s * 0.1, -s * 0.42, s * 1.25, s * 0.84);
    ctx.fillRect(-s * 0.55, -s * 0.55, s * 0.5, s * 1.1);
    ctx.beginPath(); ctx.arc(s * 0.85, 0, s * 0.3, 0, Math.PI * 2); ctx.fillStyle = 'rgba(244,236,216,0.8)'; ctx.fill();
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.moveTo(-s * 0.55, 0); ctx.lineTo(-s * 0.9, 0); ctx.moveTo(-s * 2.2, 0); ctx.lineTo(-s * 2.45, 0); ctx.stroke();
    ctx.strokeRect(-s * 2.2, -s * 0.42, s * 1.3, s * 0.84);
    ctx.fillRect(-s * 3.75, -s * 0.42, s * 1.3, s * 0.84);
    ctx.restore();
  },

  // People on foot along this season's moves: ink at home, rust abroad, dark red in flight.
  drawTreks(ctx, game, snap, P, vis, T, zs, ink) {
    const provs = game.world.provinces;
    // A season's moves walk for three months, then the column thins away.
    const now = game.month + ((App.day || 1) - 1) / 30;
    for (let ti = 0; ti < snap.treks.length; ti++) {
      const m = snap.treks[ti], A = provs[m.from], B = provs[m.to];
      const life = Math.max(0, Math.min(1, 1.25 - Math.max(0, now - m.since) / 3));
      if (life <= 0) continue;
      const mine = A.owner === this.me || B.owner === this.me;
      if (this.far && !mine && ti >= MAPLIFE.FAR_TREKS) continue;
      ctx.globalAlpha = mine ? 1 : this.dim(-2);
      const ax = A.lx + 0.5, ay = A.ly + 0.5, bx = B.lx + 0.5, by = B.ly + 0.5;
      const len = Math.hypot(bx - ax, by - ay);
      if (len < 1) continue;
      const nx = -(by - ay) / len, ny = (bx - ax) / len, bend = (lifeHash(m.from, m.to) - 0.5) * len * 0.3;
      const cx = (ax + bx) / 2 + nx * bend, cy = (ay + by) / 2 + ny * bend;
      const col = m.forced ? [70, 22, 18] : m.fleeing ? [128, 26, 20] : m.abroad ? [150, 70, 34] : LIFE_INK;
      const n = Math.max(2, Math.min(7, Math.round(Math.log10(m.n) * 1.6 - 2)));
      const speed = 0.9 / len;
      for (let i = 0; i < n; i++) {
        const u = (T * speed + i / n + lifeHash(m.to, i)) % 1, w = 1 - u;
        const x = w * w * ax + 2 * w * u * cx + u * u * bx, y = w * w * ay + 2 * w * u * cy + u * u * by;
        const q = P(x, y);
        if (!vis(q[0], q[1], 10)) continue;
        const fade = Math.min(1, u * 6, (1 - u) * 6) * life;
        const h = this.figH(7.5);
        this.fig(ctx, lifeHash(m.from + i, m.to + 3) < 0.4 ? 'migrantW' : 'migrant', Math.floor(T * 5 + i * 1.3), q[0], q[1] + h * 0.3, h, col, bx < ax, 0.92 * fade);
        if (i === 0) this.hits.push({ x: q[0], y: q[1], r: 6 * zs, kind: 'trek', m });
      }
    }
  },

  // A figure's height in pixels at this zoom, from its height at the plain zoom (whole pixels: one sprite each).
  figH(base) {
    return Math.max(5, Math.round(base * (this.figZ || 1)));
  },

  // One of the people (lifefigures.js), feet at (x, y), h pixels tall, in a colour; a is its own strength
  // on top of the layer's.
  fig(ctx, pose, frame, x, y, h, rgb, left, a) {
    if (a != null && a < 1) {
      const g = ctx.globalAlpha;
      ctx.globalAlpha = g * Math.max(0, a); LifeFigures.draw(ctx, pose, frame, x, y, h, rgb, left); ctx.globalAlpha = g;
    } else LifeFigures.draw(ctx, pose, frame, x, y, h, rgb, left);
  },

  // A column on the march: ranks two abreast at the given places (head first), in step, a colour carried at
  // its head and the road's dust behind it. dx is the way it faces across the screen.
  column(ctx, at, h, rgb, T, ink, opts) {
    if (!at.length) return;
    const o = opts || {}, left = o.left, n = at.length;
    const last = at[n - 1], dx = at[0][0] - last[0], dy = at[0][1] - last[1], len = Math.hypot(dx, dy);
    // The second file walks beside the first, across the line of march (down the screen, so it overlaps properly).
    let px = len > 0.5 ? -dy / len : 0, py = len > 0.5 ? dx / len : 1;
    if (py < 0) { px = -px; py = -py; }
    px *= h * 0.3; py = Math.max(h * 0.12, py * h * 0.3);
    if (o.dust) {
      const ux = len > 0.5 ? dx / len : (left ? -1 : 1), uy = len > 0.5 ? dy / len : 0;
      for (let k = 0; k < 4; k++) {
        const a = (T * 0.5 + k / 4) % 1;
        ctx.beginPath(); ctx.arc(last[0] + px / 2 - ux * h * (0.5 + a * 1.6), last[1] + py / 2 - uy * h * (0.5 + a * 1.6) + h * (0.25 - a * 0.45), h * (0.16 + a * 0.34), 0, Math.PI * 2);
        ctx.fillStyle = ink([168, 146, 112], 0.34 * (1 - a)); ctx.fill();
      }
    }
    const step = Math.floor(T * 5), pose = o.pose || 'soldier';
    for (let i = n - 1; i >= 0; i--) {
      const q = at[i], f = o.stagger ? Math.floor(T * 5 + i * 1.3) : step;
      this.fig(ctx, typeof pose === 'function' ? pose(i, 0) : pose, f, q[0], q[1] + h * 0.3, h, rgb, left, o.alpha);
      this.fig(ctx, typeof pose === 'function' ? pose(i, 1) : pose, o.stagger ? f + 2 : step, q[0] + px, q[1] + py + h * 0.3, h, rgb, left, o.alpha);
    }
    if (o.colour) this.colour(ctx, at[0][0] + (left ? -1 : 1) * h * 0.3, at[0][1] + h * 0.3, h, rgb, left, T, ink);
  },

  // The colour carried at a column's head: a staff and its cloth streaming behind.
  colour(ctx, x, y, h, rgb, left, T, ink) {
    const k = left ? 1 : -1, top = y - h * 1.85, w = Math.sin(T * 4) * h * 0.06;
    ctx.lineWidth = Math.max(1.6, h * 0.14); ctx.strokeStyle = ink([244, 236, 216], 0.9);
    ctx.beginPath(); ctx.moveTo(x, y - h * 0.45); ctx.lineTo(x, top); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, top); ctx.quadraticCurveTo(x + k * h * 0.4, top - h * 0.08 + w, x + k * h * 0.8, top + h * 0.04 - w);
    ctx.lineTo(x + k * h * 0.78, top + h * 0.5 - w); ctx.quadraticCurveTo(x + k * h * 0.4, top + h * 0.4 + w, x, top + h * 0.5); ctx.closePath();
    ctx.lineWidth = Math.max(1.2, h * 0.1); ctx.stroke();
    ctx.fillStyle = ink(rgb, 0.95); ctx.fill();
    ctx.lineWidth = Math.max(0.8, h * 0.06); ctx.strokeStyle = ink(rgb, 1);
    ctx.beginPath(); ctx.moveTo(x, y - h * 0.45); ctx.lineTo(x, top); ctx.stroke();
  },

  // Factory roofs with chimneys; smoke while the works run, none when they stand idle.
  // On the tabletop zoomed in, the works are models (a mill with its chimney, smoking by the same measure).
  drawWorks(ctx, game, snap, P, vis, T, zs, me, ink, spot, v3) {
    const maxRun = snap.works.reduce((m, w) => Math.max(m, w.run + w.idle), 1);
    const inkA = 1 - this.relief;
    for (const w of snap.works) {
      const model = v3 && v3.lifeWorksAt ? v3.lifeWorksAt(w.prov) : null, wa = model ? inkA : 1;
      const [tx, ty] = model && this.relief > 0.5 ? model : spot(w.prov, 1), q = P(tx, ty);
      if (!vis(q[0], q[1], 40)) continue;
      const size = w.run + w.idle, s = (2.4 + 2.6 * Math.sqrt(size / maxRun)) * zs;
      // At the widest view, only the bigger works show.
      if (zs < 0.95 && size < maxRun * 0.3) continue;
      if (wa <= 0.02) { this.hits.push({ x: q[0], y: q[1], r: Math.max(s * 1.4, this.pxt * 0.45), kind: 'works', w }); continue; }
      const col = w.owner === me ? LIFE_MINE : LIFE_INK;
      ctx.globalAlpha = this.dim(w.owner) * wa;
      const share = w.run / size;
      // Smoke first, so the roofs sit over it.
      const puffs = Math.round(Math.min(9, 3 + w.run * 0.08) * share);
      const wind = 0.55 + 0.25 * Math.sin(T * 0.13 + w.prov);
      for (let i = 0; i < puffs; i++) {
        const a = (T * 0.22 + i / puffs + lifeHash(w.prov, i) * 0.08) % 1;
        const px = q[0] + s * 0.92 + a * s * 3.4 * wind + Math.sin(a * 6 + i) * s * 0.15, py = q[1] - s * 1.6 - a * s * 2.8;
        ctx.beginPath(); ctx.arc(px, py, s * (0.22 + a * 0.62), 0, Math.PI * 2);
        ctx.fillStyle = ink([86, 76, 66], 0.42 * Math.pow(1 - a, 1.3) * (0.4 + 0.6 * share));
        ctx.fill();
      }
      // Sawtooth roof and chimney.
      ctx.fillStyle = ink([244, 236, 216], 0.75); ctx.strokeStyle = ink(col, share > 0.15 ? 0.85 : 0.45);
      ctx.lineWidth = Math.max(0.8, s * 0.16);
      ctx.beginPath();
      ctx.moveTo(q[0] - s * 1.2, q[1] + s * 0.5); ctx.lineTo(q[0] - s * 1.2, q[1] - s * 0.1);
      ctx.lineTo(q[0] - s * 0.6, q[1] - s * 0.6); ctx.lineTo(q[0] - s * 0.6, q[1] - s * 0.1);
      ctx.lineTo(q[0], q[1] - s * 0.6); ctx.lineTo(q[0], q[1] - s * 0.1);
      ctx.lineTo(q[0] + s * 0.7, q[1] - s * 0.1); ctx.lineTo(q[0] + s * 0.7, q[1] - s * 1.5);
      ctx.lineTo(q[0] + s * 1.15, q[1] - s * 1.5); ctx.lineTo(q[0] + s * 1.15, q[1] + s * 0.5);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      this.hits.push({ x: q[0], y: q[1] - s * 0.4, r: s * 1.4, kind: 'works', w });
    }
  },

  // Building sites: a crane over a frame that fills in as the work goes on.
  drawSites(ctx, game, snap, P, vis, T, zs, me, ink, spot) {
    for (const k in snap.sites) {
      const st = snap.sites[k];
      const model = this.in3d() ? App.map3d.lifeSiteAt(st.prov) : null, at = this.relief > 0.5 ? model : null;
      const [tx, ty] = at || spot(st.prov, 2), q = P(tx, ty);
      if (!vis(q[0], q[1], 30)) continue;
      if (this.far && st.owner !== me && st.n < 3) continue;
      const s = (2.6 + Math.min(2, Math.sqrt(st.n) * 0.5)) * zs, col = st.owner === me ? LIFE_MINE : LIFE_INK;
      // On the tabletop zoomed in, a model of the site (walls rising, a crane swinging) stands here instead.
      if (this.relief > 0.98 && at) { this.hits.push({ x: q[0], y: q[1], r: Math.max(s * 1.8, this.pxt * 0.5), kind: 'site', st }); continue; }
      ctx.globalAlpha = this.dim(st.owner) * (model ? 1 - this.relief : 1);
      const [x, y] = q;
      ctx.strokeStyle = ink(col, 0.8); ctx.lineWidth = Math.max(0.7, s * 0.14);
      // The rising frame: walls fill up to the work done.
      const fw = s * 1.6, fh = s * 1.3;
      ctx.fillStyle = ink(col, 0.32);
      ctx.fillRect(x - fw / 2, y - fh * st.prog, fw, fh * st.prog);
      ctx.strokeRect(x - fw / 2, y - fh, fw, fh);
      ctx.beginPath(); ctx.moveTo(x - fw / 2, y - fh); ctx.lineTo(x + fw / 2, y); ctx.moveTo(x + fw / 2, y - fh); ctx.lineTo(x - fw / 2, y); ctx.stroke();
      // The crane, its jib slowly swinging and the hook bobbing.
      const mx = x + fw / 2 + s * 0.35, top = y - fh - s * 1.4;
      ctx.beginPath(); ctx.moveTo(mx, y); ctx.lineTo(mx, top); ctx.stroke();
      const sw = Math.cos(T * 0.5 + st.prov) * 0.85, jx = mx - s * 2.0 * sw, cx2 = mx + s * 0.6 * sw;
      ctx.beginPath(); ctx.moveTo(cx2, top); ctx.lineTo(jx, top); ctx.stroke();
      const hook = top + s * (0.7 + 0.35 * Math.sin(T * 1.3 + st.prov));
      ctx.lineWidth = Math.max(0.5, s * 0.08);
      ctx.beginPath(); ctx.moveTo(jx, top); ctx.lineTo(jx, hook); ctx.stroke();
      ctx.fillStyle = ink(col, 0.85); ctx.fillRect(jx - s * 0.18, hook, s * 0.36, s * 0.3);
      if (st.n > 1 && zs > 1.05) {
        ctx.font = `italic ${Math.round(Math.max(9, s * 1.5))}px 'EB Garamond', Georgia, serif`;
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.lineWidth = 2.4; ctx.strokeStyle = 'rgba(244,236,216,0.8)';
        ctx.strokeText('×' + st.n, mx + s * 0.6, y - s * 0.3);
        ctx.fillStyle = ink(col, 0.9); ctx.fillText('×' + st.n, mx + s * 0.6, y - s * 0.3);
      }
      this.hits.push({ x, y: y - fh / 2, r: s * 1.8, kind: 'site', st });
    }
  },

  // A pennant run up the pole where works just opened, with a ring like a cheer.
  drawOpenings(ctx, game, P, vis, now, zs, ink, spot) {
    this.openings = this.openings.filter(o => now - o.born < MAPLIFE.OPENING_MS);
    ctx.globalAlpha = 1;
    for (const o of this.openings) {
      const [tx, ty] = spot(o.prov, 2), q = P(tx, ty);
      if (!vis(q[0], q[1], 30)) continue;
      const u = (now - o.born) / MAPLIFE.OPENING_MS, s = 3.2 * zs;
      const col = o.cid === (UI && !UI.choosing ? game.player : -1) ? LIFE_MINE : [40, 96, 60];
      const a = Math.min(1, (1 - u) * 3);
      ctx.strokeStyle = ink(col, 0.5 * a * (1 - u)); ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(q[0], q[1] - s, s * (1 + u * 4), 0, Math.PI * 2); ctx.stroke();
      const rise = Math.min(1, u * 2.5);
      ctx.strokeStyle = ink(LIFE_INK, 0.9 * a); ctx.lineWidth = Math.max(0.8, s * 0.18);
      ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.lineTo(q[0], q[1] - s * 3.2); ctx.stroke();
      const fy = q[1] - s * (0.6 + 2.6 * rise), flap = Math.sin(now / 120) * s * 0.25;
      ctx.fillStyle = ink(col, 0.95 * a);
      ctx.beginPath(); ctx.moveTo(q[0], fy); ctx.lineTo(q[0] + s * 1.5, fy + s * 0.35 + flap); ctx.lineTo(q[0], fy + s * 0.8); ctx.closePath(); ctx.fill();
    }
  },

  // Bad harvests as a parched wash with a bent sheaf, famine as grey land with crows circling, refugee camps as tents.
  drawLand(ctx, game, snap, P, vis, T, zs, ink, spacing) {
    const provs = game.world.provinces, fx = this.pxt;
    for (const l of snap.land) {
      const p = provs[l.prov], q = P(p.lx + 0.5, p.ly + 0.5);
      const R = Math.max(10, spacing * 0.62 * fx);
      if (!vis(q[0], q[1], R)) continue;
      if (this.far && l.owner !== this.me && !l.famine) continue;
      ctx.globalAlpha = this.dim(l.owner);
      if ((l.famine || l.harvest) && this.layers.land) {
        const g = ctx.createRadialGradient(q[0], q[1], 0, q[0], q[1], R);
        const c = l.famine ? [70, 66, 60] : [168, 120, 40], a = l.famine ? 0.42 : 0.3 * Math.min(1, (l.harvest.loss || 0.3) * 2.5);
        g.addColorStop(0, ink(c, a)); g.addColorStop(0.7, ink(c, a * 0.55)); g.addColorStop(1, ink(c, 0));
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(q[0], q[1], R, 0, Math.PI * 2); ctx.fill();
        const s = 3.4 * zs, gx = q[0] - R * 0.35, gy = q[1] + R * 0.2;
        if (l.famine) {
          for (let i = 0; i < 3; i++) {
            const a2 = T * 0.6 + i * 2.1 + l.prov, rr = s * (2.2 + i * 0.6);
            this.crow(ctx, gx + Math.cos(a2) * rr, gy - s * 2.4 + Math.sin(a2) * rr * 0.45, s * 0.8, T * 6 + i, ink([30, 24, 20], 0.85));
          }
        }
        this.sheaf(ctx, gx, gy, s, ink(l.famine ? [40, 34, 28] : [110, 70, 20], 0.85), true);
        this.hits.push({ x: gx, y: gy - s, r: 3 * s, kind: 'land', l });
      }
      if (l.refugees > 500 && this.layers.people) {
        const s = (2.6 + Math.min(2.4, Math.log10(l.refugees) - 2.7)) * zs, tx = q[0] + R * 0.3, ty = q[1] - R * 0.15;
        ctx.fillStyle = ink([244, 236, 216], 0.85); ctx.strokeStyle = ink([128, 26, 20], 0.85); ctx.lineWidth = Math.max(0.7, s * 0.16);
        for (const [dx, dy] of [[0, 0], [s * 1.5, s * 0.5], [-s * 1.3, s * 0.6]]) {
          ctx.beginPath(); ctx.moveTo(tx + dx - s * 0.8, ty + dy + s * 0.5); ctx.lineTo(tx + dx, ty + dy - s * 0.7); ctx.lineTo(tx + dx + s * 0.8, ty + dy + s * 0.5); ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(tx + dx, ty + dy - s * 0.7); ctx.lineTo(tx + dx, ty + dy + s * 0.5); ctx.stroke();
        }
        this.hits.push({ x: tx, y: ty, r: 3 * s, kind: 'camp', l });
      }
    }
    ctx.globalAlpha = 1;
  },

  crow(ctx, x, y, s, flap, col) {
    const f = Math.sin(flap) * s * 0.5;
    ctx.strokeStyle = col; ctx.lineWidth = Math.max(0.7, s * 0.28);
    ctx.beginPath(); ctx.moveTo(x - s, y - f); ctx.quadraticCurveTo(x - s * 0.4, y - s * 0.4, x, y); ctx.quadraticCurveTo(x + s * 0.4, y - s * 0.4, x + s, y - f); ctx.stroke();
  },

  sheaf(ctx, x, y, s, col, bent) {
    ctx.strokeStyle = col; ctx.lineWidth = Math.max(0.7, s * 0.2);
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath(); ctx.moveTo(x, y + s * 0.8);
      const tx = x + i * s * 0.35 + (bent ? s * 0.6 : 0), ty = y - s * 1.1 + (bent ? Math.abs(i) * s * 0.25 + s * 0.3 : 0);
      ctx.quadraticCurveTo(x + i * s * 0.1, y - s * 0.3, tx, ty); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(tx, ty, s * 0.16, s * 0.34, bent ? 0.9 : i * 0.25, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();
    }
    ctx.beginPath(); ctx.moveTo(x - s * 0.4, y + s * 0.2); ctx.lineTo(x + s * 0.4, y + s * 0.2); ctx.stroke();
  },

  // New news since the last frame becomes vignettes where it happened.
  syncVignettes(game, now) {
    if (this.vigGame !== game) {
      this.vigGame = game; this.vignettes = []; this.vigSeen = new WeakSet();
      for (const e of game.log) this.vigSeen.add(e);
      this.vigNames = game.world.provinces.filter(p => p.name).map(p => [p.name, p.id]);
      return;
    }
    const start = Math.max(0, game.log.length - 40);
    for (let i = start; i < game.log.length; i++) {
      const e = game.log[i];
      if (!e || this.vigSeen.has(e)) continue;
      this.vigSeen.add(e);
      if (e.kind === 'diplo' && e.ids.length >= 2) {
        const A = game.countries[e.ids[0]], B = game.countries[e.ids[1]];
        if (A && B && A.alive && B.alive && A.capital !== B.capital && this.envoys.length < 8) this.envoys.push({ a: A.capital, b: B.capital, ca: A.id, cb: B.id, text: e.text, born: now });
      }
      const v = lifeVignetteOf(e);
      if (!v) continue;
      const prov = lifePlaceOf(game, e, this.vigNames);
      if (prov < 0) continue;
      if (this.vignettes.some(o => o.prov === prov && o.glyph === v.glyph && now - o.born < 1500)) continue;
      const owner = game.world.provinces[prov].owner;
      this.vignettes.push(Object.assign({ prov, owner, cid: e.ids[0], text: e.text, born: now, dur: v.major ? MAPLIFE.VIG_MS * 1.45 : MAPLIFE.VIG_MS }, v));
    }
    if (this.vignettes.length > MAPLIFE.VIG_MAX) this.vignettes.splice(0, this.vignettes.length - MAPLIFE.VIG_MAX);
  },

  // An ink medallion with its glyph and a caption, popping up where the news happened and fading away.
  drawVignettes(ctx, game, P, vis, now, zs, ink, spot) {
    this.syncVignettes(game, now);
    this.vignettes = this.vignettes.filter(v => now - v.born < v.dur);
    const placed = [];
    for (const v of this.vignettes) {
      const mine = v.owner === this.me || v.cid === this.me;
      if (this.far && !v.major && !mine) continue;
      const [tx, ty] = spot(v.prov, 3);
      let [x, y] = P(tx, ty);
      if (!vis(x, y, 40)) continue;
      // Keep two at one place from sitting on each other.
      for (const b of placed) if (Math.hypot(b[0] - x, b[1] - y) < 26 * zs) y -= 30 * zs;
      placed.push([x, y]);
      const u = (now - v.born) / v.dur, pop = Math.min(1, u * 9), fade = Math.min(1, (1 - u) * 5);
      const s = (4.6 + (v.major ? 1 : 0)) * Math.max(1, Math.min(1.6, zs)) * (0.6 + 0.4 * (1 - Math.pow(1 - pop, 3)));
      const col = v.red ? [140, 30, 24] : mine ? LIFE_MINE : LIFE_INK;
      ctx.globalAlpha = fade * (mine ? 1 : this.far ? 0.85 : 0.95);
      const bob = Math.sin((now - v.born) / 420) * s * 0.12;
      const cy = y - s * 2.6 + bob, R = s * 1.9;
      // Medallion and its pointer.
      ctx.fillStyle = 'rgba(246,239,222,0.94)'; ctx.strokeStyle = ink(col, 0.9); ctx.lineWidth = Math.max(1, s * 0.18);
      ctx.beginPath(); ctx.moveTo(x - s * 0.5, cy + R * 0.86); ctx.lineTo(x, y); ctx.lineTo(x + s * 0.5, cy + R * 0.86); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(x, cy, R, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.lineWidth = Math.max(0.6, s * 0.08);
      ctx.beginPath(); ctx.arc(x, cy, R * 0.84, 0, Math.PI * 2); ctx.stroke();
      this.glyph(ctx, v.glyph, x, cy, s * 0.95, ink(col, 0.95), (now - v.born) / 1000);
      // Caption.
      const fs = Math.max(10, Math.min(15, s * 2.2));
      ctx.font = `italic 600 ${fs.toFixed(1)}px 'EB Garamond', Georgia, serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(246,239,222,0.9)';
      ctx.strokeText(v.cap, x, y + 2); ctx.fillStyle = ink(col, 0.95); ctx.fillText(v.cap, x, y + 2);
      this.hits.push({ x, y: cy, r: R + 4, kind: 'news', v });
    }
    ctx.globalAlpha = 1;
  },

  // An envoy riding from one capital to the other with the news of a treaty, leaving a dotted trail.
  drawEnvoys(ctx, game, P, vis, now, zs, ink) {
    const provs = game.world.provinces;
    this.envoys = this.envoys.filter(v => now - v.born < MAPLIFE.ENVOY_MS);
    for (const v of this.envoys) {
      const mine = v.ca === this.me || v.cb === this.me;
      if (this.far && !mine && this.envoys.length > 3) continue;
      const A = provs[v.a], B = provs[v.b], a = P(A.lx + 0.5, A.ly + 0.5), b = P(B.lx + 0.5, B.ly + 0.5);
      const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
      const c = [(a[0] + b[0]) / 2 - dy * 0.18, (a[1] + b[1]) / 2 + dx * 0.18 - len * 0.08];
      const u = (now - v.born) / MAPLIFE.ENVOY_MS, t = Math.min(1, u * 1.15);
      const pt = k => [(1 - k) * (1 - k) * a[0] + 2 * (1 - k) * k * c[0] + k * k * b[0], (1 - k) * (1 - k) * a[1] + 2 * (1 - k) * k * c[1] + k * k * b[1]];
      const fade = Math.min(1, (1 - u) * 6);
      const col = mine ? LIFE_MINE : LIFE_INK;
      ctx.globalAlpha = fade * (mine ? 1 : 0.85);
      ctx.setLineDash([1.5, 4]); ctx.strokeStyle = ink(col, 0.55); ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]);
      for (let i = 1; i <= 20; i++) { const q = pt(t * i / 20); ctx.lineTo(q[0], q[1]); }
      ctx.stroke(); ctx.setLineDash([]);
      const [x, y] = pt(t), s = 4 * Math.max(1, Math.min(1.5, zs));
      if (!vis(x, y, 20)) continue;
      this.fig(ctx, 'rider', Math.floor(now / 110), x, y + s * 0.25, Math.round(s * 2.9), col, dx < 0, 0.97);
      this.hits.push({ x, y: y - s, r: s * 2.4, kind: 'envoy', v });
    }
    ctx.globalAlpha = 1;
  },

  // Zoomed in: a town's street plan, a block of houses more for every fifth more townspeople, the next block's
  // plot marked out and filling in as the town grows toward it, and shacks at its edge as the slums spread.
  // A block the town has just gained inks in over a few seconds of life time.
  drawTowns(ctx, game, snap, P, vis, zs, me, ink, spacing, now) {
    const provs = game.world.provinces, seen = this.townSeen || (this.townSeen = new Map());
    if (this._townGame !== game) { this._townGame = game; seen.clear(); this.townPlans = new Map(); }
    const plans = this.townPlans || (this.townPlans = new Map());
    for (const t of snap.towns) {
      const p = provs[t.prov], q = P(p.lx + 0.5, p.ly + 0.5);
      if (!vis(q[0], q[1], 60)) continue;
      ctx.globalAlpha = this.dim(t.owner);
      const s = 2.2 * zs, step = s * 2.2, col = t.owner === me ? LIFE_MINE : LIFE_INK;
      let plan = plans.get(t.prov);
      if (!plan) { plan = lifeTownPlan(t.prov); plans.set(t.prov, plan); }
      const nf = lifeTownBlocks(t.urban), n = Math.floor(nf), frac = nf - n;
      // A town seen with fewer blocks before: the new ones ink in, one after the other.
      const was = seen.get(t.prov);
      if (!was) seen.set(t.prov, { n, born: -1e9, from: n });
      else if (n > was.n) { was.from = Math.min(was.n, n); was.n = n; was.born = now; }
      else if (n < was.n) { was.n = n; was.from = n; }
      const rec = seen.get(t.prov);
      const at = c => [q[0] + c[0] * step, q[1] + c[1] * step * 0.78];
      // The streets: the main street and cross street through the square, as far as the town reaches.
      let ex = 0, ey = 0;
      for (let i = 0; i < n; i++) { ex = Math.max(ex, Math.abs(plan[i][0])); ey = Math.max(ey, Math.abs(plan[i][1])); }
      ctx.strokeStyle = ink(col, 0.35); ctx.lineWidth = Math.max(0.6, s * 0.16);
      ctx.beginPath();
      ctx.moveTo(q[0] - (ex + 0.6) * step, q[1] - step * 0.39); ctx.lineTo(q[0] + (ex + 0.6) * step, q[1] - step * 0.39);
      ctx.moveTo(q[0] - step * 0.5, q[1] - (ey + 0.6) * step * 0.78); ctx.lineTo(q[0] - step * 0.5, q[1] + (ey + 0.4) * step * 0.78);
      ctx.stroke();
      ctx.lineWidth = Math.max(0.5, s * 0.14);
      for (let i = 0; i <= n && i < plan.length; i++) {
        const c = plan[i];
        if (c[0] === 0 && c[1] === 0) continue; // the square
        const [x, y] = at(c), w = step * 0.78, h = step * 0.58;
        if (i === n) {
          // The next block: its plot marked out, houses going up as the town grows toward it.
          if (frac < 0.05) continue;
          ctx.setLineDash([1.5, 2]); ctx.strokeStyle = ink(col, 0.5);
          ctx.strokeRect(x - w / 2, y - h / 2, w, h); ctx.setLineDash([]);
          ctx.fillStyle = ink(col, 0.22); ctx.fillRect(x - w / 2, y + h / 2 - h * frac, w * 0.5, h * frac);
          continue;
        }
        // Newly added blocks ink in one after the other.
        let a = 1;
        if (i >= rec.from && !this.reduced()) a = Math.max(0, Math.min(1, (now - rec.born - (i - rec.from) * 600) / MAPLIFE.BLOCK_MS));
        if (a <= 0) continue;
        ctx.globalAlpha = this.dim(t.owner) * (0.25 + 0.75 * a);
        ctx.fillStyle = ink([246, 239, 222], 0.92); ctx.strokeStyle = ink(col, 0.8);
        // Two rows of roofs in the block.
        ctx.fillRect(x - w / 2, y - h / 2, w, h); ctx.strokeRect(x - w / 2, y - h / 2, w * Math.min(1, a * 1.3), h);
        ctx.beginPath(); ctx.moveTo(x - w / 2, y); ctx.lineTo(x - w / 2 + w * a, y); ctx.stroke();
        if (a < 1) { ctx.fillStyle = ink(col, 0.5 * (1 - a)); ctx.fillRect(x - w / 2, y - h / 2, w, h); }
        ctx.globalAlpha = this.dim(t.owner);
      }
      // The slums: shacks crowding the edge beyond the last blocks.
      const shacks = Math.round(Math.min(1, t.slum) * 12);
      for (let i = 0; i < shacks; i++) {
        const c = plan[Math.min(plan.length - 1, n + 1 + (i >> 1))], [bx, by] = at(c), k = s * 0.62;
        const x = bx + (lifeHash(t.prov, i + 70) - 0.5) * step * 0.7, y = by + (lifeHash(i, t.prov + 3) - 0.5) * step * 0.5;
        ctx.fillStyle = ink([150, 112, 82], 0.75); ctx.strokeStyle = ink([110, 80, 58], 0.8);
        ctx.beginPath(); ctx.moveTo(x - k, y + k * 0.5); ctx.lineTo(x - k, y - k * 0.2); ctx.lineTo(x + k, y - k * 0.55); ctx.lineTo(x + k, y + k * 0.5); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      this.hits.push({ x: q[0], y: q[1], r: Math.max(12, (Math.max(ex, ey) + 0.8) * step), kind: 'town', t, blocks: n, frac, weak: true });
    }
    ctx.globalAlpha = 1;
  },

  // Where the life of a season or month stands, in months of the game's calendar since it began.
  monthsSince(game, m) {
    return Math.max(0, game.month + Math.min(0.99, (((typeof App !== 'undefined' && App.day) || 1) - 1) / 30) - m);
  },

  // Crowds where unrest runs high: a mass of people gathered in the town square, the back rows smaller and
  // fainter with heads and placards above them, more as it rises, others walking in to join them; past the level
  // revolts start from, a riot, with torches, fire and smoke behind the mass. A movement in the streets this
  // season marches round the capital's square behind its banner.
  drawCrowds(ctx, game, snap, P, vis, T, zs, ink, spot) {
    for (const cr of snap.crowds) {
      const mine = cr.owner === this.me, riot = cr.unrest >= MAPLIFE.RIOT;
      if (this.far && !mine && !riot) continue;
      const [tx, ty] = spot(cr.prov, 0), q = P(tx, ty);
      if (!vis(q[0], q[1], 40)) continue;
      const dim = this.dim(cr.owner);
      ctx.globalAlpha = dim;
      const s = 2.3 * Math.max(0.8, Math.min(2.2, zs)), h = this.figH(7);
      const n = Math.max(3, Math.min(14, Math.round((cr.unrest - MAPLIFE.CROWD_MIN) / 4 + 3 + Math.max(0, Math.log10(cr.urban + 1) - 5) * 2)));
      const col = riot ? LIFE_BLOOD : mine ? LIFE_MINE : LIFE_INK;
      if (riot) {
        // A building alight behind the crowd, and its smoke.
        for (let i = 0; i < 5; i++) {
          const a = (T * 0.35 + i / 5 + lifeHash(cr.prov, i) * 0.1) % 1;
          ctx.beginPath(); ctx.arc(q[0] + s * 2.2 + a * s * 2.4, q[1] - s * 3.2 - a * s * 4, s * (0.4 + a * 0.9), 0, Math.PI * 2);
          ctx.fillStyle = ink([70, 60, 52], 0.5 * (1 - a)); ctx.fill();
        }
        ctx.fillStyle = ink([244, 236, 216], 0.85); ctx.strokeStyle = ink(LIFE_INK, 0.8); ctx.lineWidth = Math.max(0.6, s * 0.15);
        ctx.beginPath(); ctx.moveTo(q[0] + s * 1.2, q[1] - s * 0.6); ctx.lineTo(q[0] + s * 1.2, q[1] - s * 2.2); ctx.lineTo(q[0] + s * 2.4, q[1] - s * 3.1); ctx.lineTo(q[0] + s * 3.6, q[1] - s * 2.2); ctx.lineTo(q[0] + s * 3.6, q[1] - s * 0.6); ctx.closePath(); ctx.fill(); ctx.stroke();
        this.flame(ctx, q[0] + s * 2.4, q[1] - s * 2.6, s * 1.1, T * 9 + cr.prov, ink);
      }
      // The mass: rows from the back to the front, shoulder to shoulder.
      // (Zoomed out, where a figure is a few pixels, a thinner mass says the same.)
      const m = this.far ? n + 2 : Math.round(n * 1.6) + 2, R = this.far ? 2 : m > 13 ? 4 : 3, per = Math.ceil(m / R);
      for (let r = 0, i = 0; r < R; r++) {
        const back = R - 1 - r, hr = Math.max(5, Math.round(h * (1 - back * 0.1))), cnt = Math.min(m - i, per + (r === 1 ? 1 : 0) - (r === 0 ? 1 : 0));
        const y = q[1] + h * 0.3 + (r - (R - 1) / 2) * h * 0.24, gap = hr * 0.37;
        for (let k = 0; k < cnt; k++, i++) {
          const hsh = lifeHash(cr.prov + i * 3, i + 9), x = q[0] + (k - (cnt - 1) / 2 + (r % 2 ? 0.25 : -0.25)) * gap + (hsh - 0.5) * gap * 0.5;
          const left = lifeHash(i, cr.prov + 2) < 0.5;
          let pose, f = 0, lift = 0;
          if (back > 0 && i % 3 === 1) { pose = riot && i % 2 ? 'torch' : 'placard'; f = Math.floor(T * (riot ? 8 : 2.2) + i * 1.7); }
          else if (hsh < (riot ? 0.45 : 0.22)) { pose = 'fist'; f = Math.floor(T * 3 + i); lift = Math.abs(Math.sin(T * 3 + i)) * hr * 0.06; }
          else pose = hsh < 0.6 ? 'man' : hsh < 0.86 ? 'woman' : 'gent';
          this.fig(ctx, pose, f, x, y + (hsh - 0.5) * h * 0.1 - lift, hr, col, left, 1 - back * 0.17);
        }
      }
      // People walking in to join, more the higher it runs.
      const join = Math.min(3, Math.floor((cr.unrest - MAPLIFE.CROWD_MIN) / 12) + 1);
      for (let j = 0; j < join; j++) {
        const ang = lifeHash(cr.prov, j + 50) * Math.PI * 2, u = (T * 0.12 + j / join) % 1, Rj = s * (9 - 6 * u);
        const x = q[0] + Math.cos(ang) * Rj, y = q[1] + Math.sin(ang) * Rj * 0.55;
        this.fig(ctx, j % 2 ? 'walkW' : 'walk', Math.floor(T * 5 + j * 1.3), x, y + h * 0.3, h, col, Math.cos(ang) > 0, Math.min(1, u * 5, (1 - u) * 5) * 0.95);
      }
      ctx.globalAlpha = 1;
      this.hits.push({ x: q[0], y: q[1] - s, r: s * (3 + n * 0.25), kind: 'crowd', cr });
    }
    for (const mv of snap.marches) {
      const mine = mv.cid === this.me;
      const [tx, ty] = spot(mv.prov, 0), q = P(tx, ty);
      if (!vis(q[0], q[1], 50)) continue;
      ctx.globalAlpha = this.dim(mine ? this.me : -2);
      const s = 2.4 * Math.max(0.8, Math.min(2.2, zs)), R = s * 7, n = Math.max(5, Math.min(12, Math.round(mv.support / 3)));
      const h = this.figH(7), head = (T * 0.25 + mv.key.length) % (Math.PI * 2);
      // Ranks two abreast round the square, the far side drawn first; the two at the head carry the banner's poles.
      const figs = this._marchFigs || (this._marchFigs = []);
      figs.length = 0;
      for (let i = 0; i < n; i++) for (let file = 0; file < 2; file++) {
        const a = head - i * 0.2 - file * 0.03, Rf = R - file * h * 0.55;
        figs.push({ x: q[0] + Math.cos(a) * Rf, y: q[1] + Math.sin(a) * Rf * 0.5, i, file, left: -Math.sin(a) < 0 });
      }
      figs.sort((a, b) => a.y - b.y);
      let hx = 0, hy = 0, bx = 0, by = 0;
      for (const g of figs) {
        const lead = g.file === 0 && g.i < 2;
        if (lead) { const px = g.x + (g.left ? -1 : 1) * h * 0.14, py = g.y + h * 0.3 - h * 1.66; if (g.i === 0) { hx = px; hy = py; } else { bx = px; by = py; } }
        this.fig(ctx, lead ? 'banner' : (g.i * 2 + g.file) % 5 === 3 ? 'walkW' : 'walk', Math.floor(T * 5 + g.i * 0.5 + g.file * 2), g.x, g.y + h * 0.3, h, LIFE_BLOOD, g.left);
      }
      // The banner, stretched between its two poles at the head of the march.
      const wv = Math.sin(T * 3) * h * 0.07;
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.quadraticCurveTo((hx + bx) / 2, (hy + by) / 2 + wv, bx, by); ctx.lineTo(bx, by + h * 0.55); ctx.quadraticCurveTo((hx + bx) / 2, (hy + by) / 2 + h * 0.55 + wv, hx, hy + h * 0.55); ctx.closePath();
      ctx.strokeStyle = ink([244, 236, 216], 0.9); ctx.lineWidth = Math.max(1.2, h * 0.1); ctx.stroke();
      ctx.fillStyle = ink(LIFE_BLOOD, 0.95); ctx.fill();
      ctx.globalAlpha = 1;
      this.hits.push({ x: hx, y: hy + h * 1.66 - h * 0.3 - s, r: s * 4, kind: 'march', mv });
    }
  },

  // A flickering flame.
  flame(ctx, x, y, s, t, ink) {
    const f = Math.sin(t) * s * 0.15, g = Math.sin(t * 1.7 + 1) * s * 0.1;
    ctx.fillStyle = ink(LIFE_FIRE, 0.9);
    ctx.beginPath(); ctx.moveTo(x - s * 0.5, y + s * 0.4); ctx.quadraticCurveTo(x - s * 0.7, y - s * 0.3, x + f, y - s * 1.1 - g); ctx.quadraticCurveTo(x + s * 0.7, y - s * 0.3, x + s * 0.5, y + s * 0.4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = ink([246, 200, 80], 0.85);
    ctx.beginPath(); ctx.moveTo(x - s * 0.22, y + s * 0.35); ctx.quadraticCurveTo(x - s * 0.3, y - s * 0.1, x + f * 0.6, y - s * 0.55); ctx.quadraticCurveTo(x + s * 0.3, y - s * 0.1, x + s * 0.22, y + s * 0.35); ctx.closePath(); ctx.fill();
  },

  // Recruits marching in from the villages to the depot in the province's town, two abreast and in step behind
  // their colour, over the month they enlisted; the men sent home walking back out to the fields.
  drawMusters(ctx, game, P, vis, T, zs, ink, spacing, spot) {
    const list = this.musters || [], provs = game.world.provinces;
    if (!list.length || !this.mon) return;
    const u = this.monthsSince(game, this.mon.month);
    if (u >= 1) return;
    const at = this._colAt || (this._colAt = []);
    for (const m of list) {
      const mine = m.owner === this.me;
      if (this.far && !mine) continue;
      const p = provs[m.prov], ang = lifeHash(m.prov, 17) * Math.PI * 2;
      const [dx, dy] = spot(m.prov, 0), ex = p.lx + 0.5 + Math.cos(ang) * spacing * 0.62, ey = p.ly + 0.5 + Math.sin(ang) * spacing * 0.48;
      const recruits = m.men > 0;
      const [ax, ay, bx, by] = recruits ? [ex, ey, dx, dy] : [dx, dy, ex, ey];
      const n = Math.max(2, Math.min(9, Math.round(Math.log10(Math.abs(m.men)) * 2.2 - 3.5)));
      const s = 2.6 * Math.max(0.8, Math.min(2.2, zs)), col = recruits ? (mine ? LIFE_MINE : LIFE_SOLDIER) : LIFE_INK;
      const h = this.figH(recruits ? 7.5 : 7);
      // The ranks close up as the map zooms in: a column keeps its order, it does not string out along the road.
      const qa = P(ax, ay), qb = P(bx, by), road = Math.hypot(qb[0] - qa[0], qb[1] - qa[1]) || 1;
      const head = Math.min(1, u / 0.75), gap = Math.min(0.07, h * (recruits ? 0.5 : 0.9) / road), life = Math.min(1, (1 - u) * 6);
      ctx.globalAlpha = this.dim(m.owner) * life;
      const left = qb[0] < qa[0];
      let hit = null, fallen = 0;
      at.length = 0;
      for (let i = 0; i < n; i++) {
        const k = head - i * gap;
        if (k < 0) continue;
        const kk = Math.min(1, k), q = P(ax + (bx - ax) * kk, ay + (by - ay) * kk);
        if (!vis(q[0], q[1], 10)) continue;
        if (!hit) hit = q;
        // Arrived, the recruits fall in at the depot in two ranks, at arms.
        if (recruits && k >= 1) {
          for (let file = 0; file < 2; file++) this.fig(ctx, 'atArms', 0, q[0] + (fallen + file * 0.45) * h * 0.42, q[1] + h * 0.3 + file * h * 0.26, h, col, left);
          fallen++;
        } else at.push(q);
      }
      if (recruits) this.column(ctx, at, h, col, T, ink, { left, colour: !fallen, dust: true });
      else for (let i = at.length - 1; i >= 0; i--) this.fig(ctx, i % 3 === 1 ? 'migrant' : 'walk', Math.floor(T * 5 + i * 1.3), at[i][0], at[i][1] + h * 0.3 + (lifeHash(m.prov, i) - 0.5) * h * 0.3, h, col, left, 0.92);
      ctx.globalAlpha = 1;
      if (hit) this.hits.push({ x: hit[0], y: hit[1] - s, r: s * 3, kind: 'muster', m });
    }
  },

  // Expeditions on their way to claim land, by road or by sea, and the landing being fought.
  drawExpeditions(ctx, game, snap, P, vis, T, zs, ink, spot) {
    const provs = game.world.provinces, at = this._colAt || (this._colAt = []);
    for (const e of snap.expeditions) {
      const mine = e.cid === this.me;
      const A = provs[e.from], B = provs[e.prov];
      const s = 2.6 * Math.max(0.8, Math.min(2.2, zs)), col = mine ? LIFE_MINE : LIFE_SOLDIER, h = this.figH(7.5);
      ctx.globalAlpha = this.dim(mine ? this.me : -2);
      if (!e.landing) {
        const ax = A.lx + 0.5, ay = A.ly + 0.5, bx = B.lx + 0.5, by = B.ly + 0.5, len = Math.hypot(bx - ax, by - ay) || 1;
        const nx = -(by - ay) / len, ny = (bx - ax) / len, bend = (lifeHash(e.from, e.prov) - 0.5) * len * 0.25;
        const cx = (ax + bx) / 2 + nx * bend, cy = (ay + by) / 2 + ny * bend;
        const travel = e.prog < 1 ? (game.month - e.m) / Math.max(1e-6, e.prog) : 1;
        const at0 = Math.min(0.98, e.prog + this.monthsSince(game, game.month) / Math.max(1, travel));
        const pt = k => { const w = 1 - k; return [w * w * ax + 2 * w * k * cx + k * k * bx, w * w * ay + 2 * w * k * cy + k * k * by]; };
        // The way ahead, dotted.
        ctx.setLineDash([1.5, 4]); ctx.strokeStyle = ink(col, 0.45); ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (let i = 0; i <= 16; i++) { const q = P(...pt(at0 + (1 - at0) * i / 16)); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }
        ctx.stroke(); ctx.setLineDash([]);
        const q = P(...pt(at0)), q2 = P(...pt(Math.min(1, at0 + 0.02)));
        if (!vis(q[0], q[1], 20)) continue;
        if (e.by === 'sea') this.ship(ctx, q[0], q[1], q2[0] - q[0], s * 1.15, ink(col, 0.95), true);
        else {
          at.length = 0;
          const qa = P(ax, ay), qb = P(bx, by), gap = Math.min(0.025, h * 0.5 / (Math.hypot(qb[0] - qa[0], qb[1] - qa[1]) || 1));
          for (let i = 0; i < 4; i++) at.push(P(...pt(Math.max(0, at0 - i * gap))));
          this.column(ctx, at, h, col, T, ink, { left: q2[0] < q[0], colour: true, dust: true });
        }
        this.hits.push({ x: q[0], y: q[1] - s, r: s * 3.5, kind: 'expedition', e });
      } else {
        // The landing: volleys of musket smoke where the soldiers' firing line and the people's warriors meet.
        const [tx, ty] = spot(e.prov, 0.5), q = P(tx, ty);
        if (!vis(q[0], q[1], 30)) continue;
        const fy = q[1] + s * 0.4 + h * 0.3;
        for (let i = 3; i >= 0; i--) this.fig(ctx, 'aim', 0, q[0] - h * (1.5 + i * 0.42), fy + (i % 2) * h * 0.14, h, col, false);
        for (let i = 3; i >= 0; i--) this.fig(ctx, 'warrior', Math.floor(T * 2.5 + i * 0.7), q[0] + h * (1.5 + i * 0.46), fy + (i % 2) * h * 0.16 - Math.abs(Math.sin(T * 5 + i)) * h * 0.04, h, LIFE_BLOOD, true);
        for (let i = 0; i < 6; i++) {
          const a = (T * 0.5 + i / 6 + lifeHash(e.prov, i) * 0.3) % 1, sx = q[0] + (lifeHash(i, e.prov) - 0.5) * s * 5;
          ctx.beginPath(); ctx.arc(sx + a * s * 1.5, q[1] - s * 0.5 - a * s * 2, s * (0.3 + a * 0.8), 0, Math.PI * 2);
          ctx.fillStyle = ink([238, 232, 220], 0.85 * (1 - a)); ctx.fill();
          ctx.strokeStyle = ink(LIFE_INK, 0.3 * (1 - a)); ctx.lineWidth = 0.8; ctx.stroke();
        }
        this.hits.push({ x: q[0], y: q[1], r: s * 5, kind: 'expedition', e });
      }
    }
    ctx.globalAlpha = 1;
  },

  // Villages burning where soldiers take reprisals for raids, or where a landing is being fought: huts alight, smoke
  // going up, the soldiers among them. More huts the more people killed this season.
  drawBurning(ctx, game, snap, P, vis, T, zs, ink, spot) {
    for (const b of snap.burning) {
      const mine = b.cid === this.me;
      const [tx, ty] = spot(b.prov, 1.5), q = P(tx, ty);
      if (!vis(q[0], q[1], 50)) continue;
      ctx.globalAlpha = this.dim(mine ? this.me : -2);
      const s = 2.5 * Math.max(0.8, Math.min(2.2, zs)), huts = Math.max(2, Math.min(6, Math.round(Math.log10(b.dead + 1) * 1.4)));
      for (let i = 0; i < huts; i++) {
        const x = q[0] + (i - (huts - 1) / 2) * s * 2.1 + (lifeHash(b.prov, i) - 0.5) * s, y = q[1] + (i % 2) * s * 0.9;
        // Smoke first, drifting with the wind.
        for (let k = 0; k < 3; k++) {
          const a = (T * 0.3 + k / 3 + lifeHash(i, b.prov) * 0.2) % 1;
          ctx.beginPath(); ctx.arc(x + a * s * 2, y - s * 2 - a * s * 4.5, s * (0.35 + a * 0.9), 0, Math.PI * 2);
          ctx.fillStyle = ink([54, 46, 40], 0.5 * (1 - a)); ctx.fill();
        }
        ctx.fillStyle = ink([120, 84, 52], 0.85); ctx.strokeStyle = ink(LIFE_INK, 0.85); ctx.lineWidth = Math.max(0.6, s * 0.15);
        ctx.fillRect(x - s * 0.7, y - s * 0.6, s * 1.4, s * 0.9);
        ctx.beginPath(); ctx.moveTo(x - s * 0.95, y - s * 0.55); ctx.lineTo(x, y - s * 1.5); ctx.lineTo(x + s * 0.95, y - s * 0.55); ctx.closePath(); ctx.fill(); ctx.stroke();
        this.flame(ctx, x + (lifeHash(b.prov, i + 3) - 0.5) * s * 0.6, y - s * 1.1, s * 0.95, T * 10 + i * 2, ink);
      }
      const col = mine ? LIFE_MINE : LIFE_SOLDIER;
      const h = this.figH(7.5);
      for (let i = 2; i >= 0; i--) this.fig(ctx, 'atArms', 0, q[0] - s * (huts * 1.2 + 1) - i * h * 0.44, q[1] + s * 0.6 + h * 0.3 + (i % 2) * h * 0.12, h, col, false);
      ctx.globalAlpha = 1;
      this.hits.push({ x: q[0], y: q[1] - s, r: s * (huts * 1.2 + 2), kind: 'burning', b });
    }
  },

  glyph(ctx, g, x, y, s, col, t) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = Math.max(0.8, s * 0.16);
    const person = (px, py, k) => {
      ctx.beginPath(); ctx.arc(px, py - k * 0.9, k * 0.32, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(px, py - k * 0.55); ctx.lineTo(px, py + k * 0.3); ctx.moveTo(px - k * 0.3, py + k * 0.85); ctx.lineTo(px, py + k * 0.3); ctx.lineTo(px + k * 0.3, py + k * 0.85); ctx.stroke();
    };
    if (g === 'ballot') {
      ctx.strokeRect(-s * 0.9, -s * 0.2, s * 1.8, s * 1.1);
      ctx.beginPath(); ctx.moveTo(-s * 0.4, -s * 0.2); ctx.lineTo(s * 0.4, -s * 0.2); ctx.stroke();
      const dy = ((t * 0.8) % 1) * s * 0.9;
      ctx.fillStyle = 'rgba(246,239,222,1)'; ctx.fillRect(-s * 0.32, -s * 1.15 + dy, s * 0.64, s * 0.8); ctx.strokeRect(-s * 0.32, -s * 1.15 + dy, s * 0.64, s * 0.8);
      ctx.fillStyle = col; ctx.fillRect(-s * 0.9, -s * 0.25, s * 1.8, s * 0.12);
    } else if (g === 'crowd' || g === 'riot') {
      for (let i = -1; i <= 1; i++) person(i * s * 0.62, s * 0.25, s * 0.62);
      // Placards waving.
      for (const i of [-1, 1]) {
        const w = Math.sin(t * 5 + i) * 0.18;
        ctx.save(); ctx.translate(i * s * 0.62, -s * 0.3); ctx.rotate(w);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -s * 0.7); ctx.stroke();
        ctx.fillRect(-s * 0.35, -s * 1.15, s * 0.7, s * 0.45);
        ctx.restore();
      }
      if (g === 'riot') {
        for (let i = 0; i < 3; i++) {
          const a = (t * 0.7 + i / 3) % 1;
          ctx.beginPath(); ctx.arc(s * 0.9 + a * s * 0.4, -s * 0.6 - a * s * 0.9, s * (0.15 + a * 0.3), 0, Math.PI * 2);
          ctx.fillStyle = `rgba(70,60,52,${(0.6 * (1 - a)).toFixed(2)})`; ctx.fill();
        }
        ctx.fillStyle = 'rgba(200,90,30,0.9)';
        ctx.beginPath(); ctx.moveTo(s * 0.7, s * 0.2); ctx.quadraticCurveTo(s * 0.9, -s * (0.4 + 0.15 * Math.sin(t * 9)), s * 1.1, s * 0.2); ctx.fill();
      }
    } else if (g === 'bank' || g === 'shut') {
      ctx.beginPath(); ctx.moveTo(-s, -s * 0.45); ctx.lineTo(0, -s * 1.05); ctx.lineTo(s, -s * 0.45); ctx.closePath(); ctx.stroke();
      for (let i = -2; i <= 2; i++) if (g === 'bank' || Math.abs(i) === 2) { ctx.beginPath(); ctx.moveTo(i * s * 0.4, -s * 0.35); ctx.lineTo(i * s * 0.4, s * 0.65); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(-s * 1.05, s * 0.75); ctx.lineTo(s * 1.05, s * 0.75); ctx.stroke();
      if (g === 'shut') {
        // Boarded up: shutters and a plank across.
        ctx.fillRect(-s * 0.62, -s * 0.3, s * 1.24, s * 0.95);
        ctx.strokeStyle = 'rgba(246,239,222,0.95)';
        ctx.beginPath(); ctx.moveTo(-s * 0.6, -s * 0.2); ctx.lineTo(s * 0.6, s * 0.55); ctx.stroke();
      } else {
        // The doors shut on the savers: a bar across.
        ctx.lineWidth = Math.max(1, s * 0.26);
        ctx.beginPath(); ctx.moveTo(-s * 1.0, s * 0.15); ctx.lineTo(s * 1.0, s * 0.15); ctx.stroke();
      }
    } else if (g === 'flag') {
      ctx.beginPath(); ctx.moveTo(-s * 0.6, s * 1.0); ctx.lineTo(-s * 0.6, -s * 1.1); ctx.stroke();
      const w = Math.sin(t * 4) * s * 0.12;
      ctx.beginPath(); ctx.moveTo(-s * 0.6, -s * 1.1); ctx.quadraticCurveTo(0, -s * 1.3 + w, s * 0.8, -s * 1.0 + w); ctx.lineTo(s * 0.8, -s * 0.2 + w); ctx.quadraticCurveTo(0, -s * 0.5 - w, -s * 0.6, -s * 0.3); ctx.closePath(); ctx.fill();
    } else if (g === 'swords') {
      for (const k of [-1, 1]) {
        ctx.save(); ctx.rotate(k * Math.PI / 4);
        ctx.beginPath(); ctx.moveTo(0, -s * 1.2); ctx.lineTo(0, s * 0.7); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-s * 0.35, s * 0.45); ctx.lineTo(s * 0.35, s * 0.45); ctx.stroke();
        ctx.restore();
      }
    } else if (g === 'dove') {
      const f = Math.sin(t * 5) * s * 0.3;
      ctx.beginPath(); ctx.ellipse(0, 0, s * 0.7, s * 0.35, -0.2, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-s * 0.1, -s * 0.2); ctx.quadraticCurveTo(-s * 0.3, -s * 1.0 - f, s * 0.5, -s * 0.9 - f); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(s * 0.6, -s * 0.1); ctx.lineTo(s * 1.0, -s * 0.2); ctx.stroke();
    } else if (g === 'crows') {
      for (let i = 0; i < 3; i++) this.crow(ctx, Math.cos(t + i * 2.1) * s * 0.7, Math.sin(t + i * 2.1) * s * 0.35 - s * 0.5, s * 0.5, t * 6 + i, col);
      this.sheaf(ctx, 0, s * 0.3, s * 0.55, col, true);
    } else if (g === 'sheaf') {
      this.sheaf(ctx, 0, 0, s * 0.75, col, true);
    } else if (g === 'scroll') {
      ctx.strokeRect(-s * 0.7, -s * 0.9, s * 1.4, s * 1.7);
      for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-s * 0.45, -s * 0.55 + i * s * 0.35); ctx.lineTo(s * 0.45, -s * 0.55 + i * s * 0.35); ctx.stroke(); }
      ctx.beginPath(); ctx.arc(s * 0.4, s * 0.75, s * 0.25, 0, Math.PI * 2); ctx.fillStyle = 'rgba(160,40,30,0.95)'; ctx.fill();
    } else if (g === 'flame') {
      const f = Math.sin(t * 9) * s * 0.12;
      ctx.beginPath(); ctx.moveTo(-s * 0.6, s * 0.8); ctx.quadraticCurveTo(-s * 0.9, -s * 0.2, -s * 0.1 + f, -s * 1.1); ctx.quadraticCurveTo(s * 0.2, -s * 0.4, s * 0.4, -s * 0.6 - f); ctx.quadraticCurveTo(s * 0.9, 0, s * 0.6, s * 0.8); ctx.closePath();
      ctx.fillStyle = 'rgba(200,90,30,0.9)'; ctx.fill(); ctx.stroke();
    } else if (g === 'gear') {
      ctx.beginPath(); ctx.arc(0, 0, s * 0.55, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, s * 0.2, 0, Math.PI * 2); ctx.stroke();
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + t * 0.8; ctx.beginPath(); ctx.moveTo(Math.cos(a) * s * 0.55, Math.sin(a) * s * 0.55); ctx.lineTo(Math.cos(a) * s * 0.85, Math.sin(a) * s * 0.85); ctx.stroke(); }
    } else if (g === 'book') {
      ctx.beginPath(); ctx.moveTo(0, -s * 0.6); ctx.quadraticCurveTo(-s * 0.5, -s * 0.85, -s * 1.0, -s * 0.6); ctx.lineTo(-s * 1.0, s * 0.6); ctx.quadraticCurveTo(-s * 0.5, s * 0.35, 0, s * 0.6); ctx.quadraticCurveTo(s * 0.5, s * 0.35, s * 1.0, s * 0.6); ctx.lineTo(s * 1.0, -s * 0.6); ctx.quadraticCurveTo(s * 0.5, -s * 0.85, 0, -s * 0.6); ctx.lineTo(0, s * 0.6); ctx.stroke();
    } else if (g === 'pact') {
      ctx.beginPath(); ctx.arc(-s * 0.35, 0, s * 0.5, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(s * 0.35, 0, s * 0.5, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  },

  // What is under the mouse, in overlay coordinates.
  hitAt(x, y) {
    let best = null, bd = Infinity;
    for (const h of this.hits) {
      const d = Math.hypot(x - h.x, y - h.y);
      const dd = h.weak ? d + 1000 : d;
      if (d < h.r && dd < bd) { bd = dd; best = h; }
    }
    return best;
  },

  tipHtml(h) {
    const g = App.game, provs = g.world.provinces, C = id => g.countries[id];
    // A province's holder by name; land no nation holds (owner -1) has none.
    const own = id => (C(id) ? C(id).name : 'unclaimed land');
    const bname = t => (BUILDINGS[t] && BUILDINGS[t].name) || t;
    const list = (o, f) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => f(k) + (n > 1 ? ' ×' + Math.round(n) : '')).join(', ');
    if (h.kind === 'trade' && h.vh) return lifeShipmentTip(g, h.vh);
    if (h.kind === 'works') {
      const w = h.w, p = provs[w.prov], share = w.run / (w.run + w.idle);
      const state = share > 0.85 ? 'working' : share > 0.15 ? `running at ${Math.round(share * 100)}%` : 'standing idle: no smoke';
      return `<b>Works in ${esc(p.name)}</b> <span class="muted">· ${esc(own(w.owner))}</span><br>${list(w.types, bname)}<br>${state}<br><span class="muted">Smoke means the works run; it stops when they lack inputs, buyers or money.</span>`;
    }
    if (h.kind === 'site') {
      const st = h.st, p = provs[st.prov];
      const left = st.left <= 0 ? 'opens this month' : `first opens in ${st.left} month${st.left === 1 ? '' : 's'}`;
      return `<b>Building in ${esc(p.name)}</b> <span class="muted">· ${esc(own(st.owner))}</span><br>${list(st.types, bname)}<br>${left}`;
    }
    if (h.kind === 'envoy') return `<b>An envoy rides</b><br>${esc(h.v.text)}`;
    if (h.kind === 'town') {
      const t = h.t, p = provs[t.prov], ago = this.townAgo(t.prov);
      const grew = ago && ago.urban > 0 ? (t.urban / ago.urban - 1) : null;
      const span = ago ? (ago.months >= RHYTHM.YEAR ? 'in a year' : `in ${ago.months} month${ago.months === 1 ? '' : 's'}`) : '';
      const trend = grew == null ? '' : Math.abs(grew) < 0.005 ? ` Hardly changed ${span}.` : grew > 0 ? ` <span class="good">${(grew * 100).toFixed(1)}% more ${span}.</span>` : ` <span class="bad">${(-grew * 100).toFixed(1)}% fewer ${span}.</span>`;
      return `<b>${esc(p.name)}</b> <span class="muted">· ${esc(own(t.owner))}</span><br>${fmtPopPlain(t.urban)} townspeople in ${h.blocks} blocks of houses.${trend}${t.slum > 0.05 ? `<br><span class="bad">${Math.round(t.slum * 100)}% in slums</span> (the shacks at the edge).` : ''}` +
        `<br><span class="muted">A block more for every ${Math.round(MAPLIFE.TOWN_STEP * 100)}% more townspeople; the next one is ${Math.round(h.frac * 100)}% built.</span>`;
    }
    if (h.kind === 'news') return `<b>${esc(h.v.cap)}</b><br>${esc(h.v.text)}`;
    if (h.kind === 'land') {
      const l = h.l, p = provs[l.prov];
      if (l.famine) return `<b>Famine in ${esc(p.name)}</b> <span class="muted">· ${esc(own(l.owner))}</span><br>The poor cannot get enough to eat${l.famine.dead >= 1 ? `: ${fmtPopPlain(l.famine.dead)} dead so far` : ''}.<br><span class="muted">The Hunger map mode shows where it is spreading.</span>`;
      return `<b>Bad harvest in ${esc(p.name)}</b> <span class="muted">· ${esc(own(l.owner))}</span><br>The crop is down ${Math.round((l.harvest.loss || 0) * 100)}%${l.harvest.months ? ` for ${l.harvest.months} more month${l.harvest.months === 1 ? '' : 's'}` : ''}.`;
    }
    if (h.kind === 'camp') {
      const l = h.l, p = provs[l.prov];
      return `<b>Refugees shelter in ${esc(p.name)}</b> <span class="muted">· ${esc(own(l.owner))}</span><br>${fmtPopPlain(l.refugees)} people who fled their homes.`;
    }
    if (h.kind === 'crowd') {
      const cr = h.cr, p = provs[cr.prov], riot = cr.unrest >= MAPLIFE.RIOT;
      const why = cr.why.length ? `<br>Its causes: ${cr.why.map(w => esc(w.toLowerCase())).join(', ')}.` : '';
      return `<b>${riot ? 'Riots' : 'Crowds gather'} in ${esc(p.name)}</b> <span class="muted">· ${esc(own(cr.owner))}</span><br>Unrest here stands at ${Math.round(cr.unrest)} of 100${cr.rel > 1.15 ? `, ${cr.rel.toFixed(1)}× the nation's` : ''}.${why}` +
        `<br><span class="muted">Crowds gather where a province's unrest passes ${MAPLIFE.CROWD_MIN} and riot past ${MAPLIFE.RIOT}, the level at which a nation's unrest can bring its regime down.</span>`;
    }
    if (h.kind === 'march') {
      const mv = h.mv, p = provs[mv.prov], ago = g.month - mv.since;
      return `<b>The ${esc(mv.name)} marches in ${esc(p.name)}</b> <span class="muted">· ${esc(own(mv.cid))}</span><br>Took to the streets ${ago <= 0 ? 'this month' : ago === 1 ? 'last month' : ago + ' months ago'}: ${Math.round(mv.support)}% support, radicalism ${Math.round(mv.radicalism)}.${mv.demand ? `<br>Its demand: ${esc(mv.demand)}.` : ''}`;
    }
    if (h.kind === 'muster') {
      const m = h.m, p = provs[m.prov];
      if (m.men > 0) return `<b>Recruits march to the depot in ${esc(p.name)}</b> <span class="muted">· ${esc(own(m.owner))}</span><br>${fmtPopPlain(m.men)} men joined the army here this month${m.mobilized ? ', called up under the mobilization, from the fields and the factories too' : ', from the jobless and the peasants'}.`;
      return `<b>Soldiers go home in ${esc(p.name)}</b> <span class="muted">· ${esc(own(m.owner))}</span><br>${fmtPopPlain(-m.men)} men left the army here this month and went back to the land.`;
    }
    if (h.kind === 'expedition') {
      const e = h.e, A = provs[e.from], B = provs[e.prov], who = esc(own(e.cid));
      const peoples = typeof peoplesOf === 'function' ? peoplesOf(g, B) : 'people there';
      if (!e.landing) return `<b>${who}'s expedition ${e.by === 'sea' ? 'at sea' : 'on the march'} to ${esc(B.name)}</b><br>${fmtPopPlain(e.men)} soldiers ${e.by === 'sea' ? 'sailed' : 'marched'} from ${esc(A.name)} to claim the land of the ${esc(peoples)}; about ${e.left} month${e.left === 1 ? '' : 's'} more on the way.`;
      return `<b>${who}'s soldiers fight the ${esc(peoples)} in ${esc(B.name)}</b><br>${fmtPopPlain(e.men)} of the ${fmtPopPlain(e.men0)} men who set out are still fighting; ${fmtPopPlain(e.lost)} have died.${e.killed >= 1 ? ` <span class="bad">${fmtPopPlain(e.killed)} of the people have been killed, most of them in their villages.</span>` : ''}`;
    }
    if (h.kind === 'burning') {
      const b = h.b, p = provs[b.prov], who = esc(own(b.cid)), peoples = typeof peoplesOf === 'function' ? peoplesOf(g, p) : 'people there';
      if (b.landing) return `<b>Villages burn in ${esc(p.name)}</b><br><span class="bad">${who}'s expedition has killed ${fmtPopPlain(b.dead)} of the ${esc(peoples)}, most of whom never took up arms.</span>`;
      return `<b>Villages burn in ${esc(p.name)}</b> <span class="muted">· ${who}</span><br><span class="bad">The garrison's ${fmtPopPlain(b.men)} soldiers burn villages in reprisal for raids: ${fmtPopPlain(b.dead)} of the ${esc(peoples)} killed this season, ${fmtPopPlain(b.total)} since the land was claimed.</span>`;
    }
    if (h.kind === 'trek') {
      const m = h.m, A = provs[m.from], B = provs[m.to];
      if (m.forced) return `<b>${esc(REMOVAL_KINDS[m.forced].noun)}: ${esc(A.name)} → ${esc(B.name)}</b><br>${fmtPopPlain(m.n)} ${esc(m.people)} people this month, driven by police and soldiers ${m.forced === 'deport' ? 'to a far province' : 'across the border'}.${m.dead >= 1 ? `<br><span class="bad">${fmtPopPlain(m.dead)} died on the way.</span>` : ''}`;
      if (m.ahead) return `<b>Fleeing: ${esc(A.name)} → ${esc(B.name)}</b><br>${fmtPopPlain(m.n)} ${esc(m.people)} people this month, fleeing ahead of the soldiers to their own people.`;
      const why = m.fleeing ? 'fleeing occupation' : m.abroad ? `emigrating from ${esc(own(A.owner))} to ${esc(own(B.owner))}` : 'moving for work and better living';
      return `<b>On the move: ${esc(A.name)} → ${esc(B.name)}</b><br>${fmtPopPlain(m.n)} people this season, ${why}.${m.dead >= 1 ? `<br><span class="bad">${fmtPopPlain(m.dead)} died on the way.</span>` : ''}`;
    }
    return '';
  },
};

// Installed when the page is ready (this file loads before ui.js), ahead of main.js starting the game.
function lifeInstall() {
  if (typeof UI === 'undefined' || UI._lifeWrapped) return;
  UI._lifeWrapped = true;
  const origInit = UI.init.bind(UI), origMove = UI.onMapMove.bind(UI);
  UI.init = function () { origInit(); MapLife.init(); };
  // Hovering a ship, a works, a building site or a column of migrants says what it is.
  UI.onMapMove = function (e) {
    if (MapLife.active() && App.game) {
      const wr = document.getElementById('map-wrap').getBoundingClientRect();
      const x = e.clientX - wr.left, y = e.clientY - wr.top;
      // In the trade or capital map mode the mode's own lines come first: they are what the player chose to look at.
      const line = UI.mapMode === 'trade' ? UI.tradeLineAt(x, y) : UI.mapMode === 'capital' && UI.capitalLineAt ? UI.capitalLineAt(x, y) : null;
      const h = line ? null : MapLife.hitAt(x, y);
      if (h) {
        const tip = document.getElementById('map-tooltip');
        tip.innerHTML = MapLife.tipHtml(h);
        tip.classList.remove('hidden');
        let tx = x + 14, ty = y + 14;
        if (tx + tip.offsetWidth > wr.width - 8) tx = x - tip.offsetWidth - 14;
        if (ty + tip.offsetHeight > wr.height - 8) ty = y - tip.offsetHeight - 14;
        tip.style.left = tx + 'px'; tip.style.top = ty + 'px';
        return;
      }
    }
    return origMove(e);
  };
}
if (typeof window !== 'undefined' && typeof document !== 'undefined') window.addEventListener('DOMContentLoaded', lifeInstall);
