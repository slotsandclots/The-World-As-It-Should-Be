'use strict';
// Milestone 3a: peoples. Every province has a mix of cultures and faiths.
// Each nation has a founding culture and a majority faith. Minorities live
// along borders and in scattered communities, and migration moves people
// (and their culture) toward jobs and safety, building diasporas over time.
//
// Laws decide how minorities live. Citizenship laws decide whether they may
// work for the state and vote; the church law decides how religious
// minorities fare. Exclusion keeps them out of clerk and official jobs (lower
// output) and out of the electorate; it breeds grievance, which feeds unrest
// and separatism. Assimilation and conversion slowly change the mix.
//
// Nationalism: a nation whose people live under foreign rule claims those
// provinces. Claims sour relations and make AI governments far readier to
// go to war to "bring our people home".
//
// game.cultures = [{ id, name, color, homeland }] · game.faiths = [{ id, name, color }]
// p.cult = { cultureId: share } · p.rel = { faithId: share } · c.culture · c.faith

const FAITH_NAMES = ['the Old Covenant', 'the Reformed Covenant', 'Solarism', 'the Way of the Ancestors', 'Lumenism', 'the Brethren of the Book', 'the Concord', 'Starwardism'];
const FAITH_COLORS = [[196, 160, 82], [120, 150, 205], [222, 120, 70], [120, 170, 110], [210, 200, 150], [150, 110, 170], [90, 170, 175], [200, 110, 130]];

function ensurePeoples(game) {
  if (game.cultures) return;
  const rng = makeRng(String(game.seed) + ':peoples');
  const provs = game.world.provinces;
  game.cultures = game.countries.map(c => ({ id: c.id, name: c.adj || adjectiveOf(c.name), color: c.rgb.map(v => Math.round(v * 0.85 + 30)), homeland: c.id }));
  // A few faiths, spread across the world in regional blocks.
  const alive = game.countries.filter(c => c.alive);
  const nF = clamp(Math.round(alive.length / 4), 2, FAITH_NAMES.length);
  const names = FAITH_NAMES.slice().sort(() => rng() - 0.5).slice(0, nF);
  game.faiths = names.map((name, i) => ({ id: i, name, color: FAITH_COLORS[FAITH_NAMES.indexOf(name) % FAITH_COLORS.length] }));
  const seeds = alive.slice().sort(() => rng() - 0.5).slice(0, nF);
  const capOf = c => provs[c.capital] || provs.find(p => p.owner === c.id);
  for (const c of game.countries) {
    c.culture = c.id;
    const cp = capOf(c);
    let best = 0, bd = Infinity;
    seeds.forEach((s, i) => { const sp = capOf(s); if (!sp || !cp) return; const d = (sp.lx - cp.lx) ** 2 + (sp.ly - cp.ly) ** 2; if (d < bd) { bd = d; best = i; } });
    c.faith = rng.chance(0.85) ? best : rng.int(0, nF - 1);
  }
  for (const p of provs) {
    if (p.owner < 0) continue;
    const owner = game.countries[p.owner];
    const cult = { [owner.culture]: 1 }, rel = { [owner.faith]: 1 };
    // Border regions are mixed.
    for (const q of p.neighbors) {
      const o = provs[q].owner;
      if (o >= 0 && o !== p.owner && rng.chance(0.55)) {
        const k = rng.range(0.06, 0.3), oc = game.countries[o];
        cult[oc.culture] = (cult[oc.culture] || 0) + k; cult[owner.culture] -= k;
        if (oc.faith !== owner.faith && rng.chance(0.6)) { rel[oc.faith] = (rel[oc.faith] || 0) + k * 0.8; rel[owner.faith] -= k * 0.8; }
      }
    }
    // Scattered communities from farther away.
    if (rng.chance(0.08)) { const o = rng.pick(game.countries); const k = rng.range(0.05, 0.15); cult[o.culture] = (cult[o.culture] || 0) + k; cult[owner.culture] -= k; }
    if (rng.chance(0.1)) { const f = rng.int(0, nF - 1); const k = rng.range(0.05, 0.2); rel[f] = (rel[f] || 0) + k; rel[owner.faith] -= k; }
    p.cult = normShares(cult); p.rel = normShares(rel);
  }
  seedUnclaimedPeoples(game, rng, nF);
}

// Unclaimed land (ROADMAP 14f, step 1) is not empty: its peoples are those of the nearest native state (within
// a few provinces), or a people with no state of its own, one for each stretch of unclaimed land
// (game.cultures entries with homeland -1). Draws nothing when every province has an owner.
function seedUnclaimedPeoples(game, rng, nF) {
  const provs = game.world.provinces;
  const free = provs.filter(p => p.owner < 0);
  if (!free.length) return;
  const native = id => id >= 0 && game.countries[id] && game.countries[id].native;
  const stateless = new Map(); // province id -> culture of its stretch
  for (const p of free) {
    // The nearest native state within 3 provinces, over unclaimed or native land.
    let found = null, seen = new Set([p.id]), ring = [p.id];
    for (let d = 0; d < 3 && found == null && ring.length; d++) {
      const next = [];
      scan: for (const id of ring) for (const q of provs[id].neighbors) {
        if (seen.has(q)) continue; seen.add(q);
        const o = provs[q].owner;
        if (native(o)) { found = o; break scan; }
        if (o < 0) next.push(q);
      }
      ring = next;
    }
    if (found != null) {
      const k = game.countries[found];
      p.cult = { [k.culture]: 1 }; p.rel = { [k.faith]: 1 };
      continue;
    }
    if (!stateless.has(p.id)) {
      // A new people for this whole stretch of unclaimed land.
      const name = adjectiveOf(makeCountryName(rng));
      const cu = { id: game.cultures.length, name, color: [rng.int(120, 170), rng.int(100, 140), rng.int(70, 110)], homeland: -1 };
      game.cultures.push(cu);
      const faith = rng.int(0, nF - 1);
      const stack = [p.id];
      stateless.set(p.id, { cu: cu.id, faith });
      while (stack.length) {
        const id = stack.pop();
        for (const q of provs[id].neighbors) if (provs[q].owner < 0 && !stateless.has(q)) { stateless.set(q, stateless.get(p.id)); stack.push(q); }
      }
    }
    const s = stateless.get(p.id);
    p.cult = { [s.cu]: 1 }; p.rel = { [s.faith]: 1 };
  }
}

function normShares(o) {
  let t = 0;
  for (const k in o) { o[k] = Math.max(0, o[k]); t += o[k]; }
  const out = {};
  for (const k in o) if (o[k] / t > 0.004) out[k] = o[k] / t;
  return out;
}

function topShare(o) { let bk = null, bv = -1; for (const k in o || {}) if (o[k] > bv) { bv = o[k]; bk = k; } return [bk == null ? null : +bk, bv]; }

const CITIZENSHIP = {
  equal: { exclude: 0, voteExclude: 0, grievance: 0.15, assimilate: 0.0006 },
  restricted: { exclude: 0.7, voteExclude: 1, grievance: 0.55, assimilate: 0.0003 },
  persecution: { exclude: 0.95, voteExclude: 1, grievance: 1, assimilate: 0.003 },
};
// How the people of a province who are not of the nation's culture stand, by its citizenship law. Under a
// colonial administration (federal.js) they are subjects, not citizens: barred from office and from the vote
// at least as a restricted citizenship bars them, whatever the law says at home. Their grievance, and the
// unrest and separatism that follow from it, are what colonial rule costs (in place of a fixed multiplier
// on separatism); with the offices closed to them, the administration there is staffed by the few who are
// of the ruling people (control.js).
function citizenshipIn(c, p) {
  const L = CITIZENSHIP[c.laws && c.laws.citizenship] || CITIZENSHIP.equal;
  return p.designation === 'colonial' && L.exclude < CITIZENSHIP.restricted.exclude ? CITIZENSHIP.restricted : L;
}
const CHURCH_MINORITY = { secular: { grievance: 0.08, convert: 0.0003 }, tolerant: { grievance: 0.18, convert: 0.0004 }, state: { grievance: 0.55, convert: 0.0018 } };

// Monthly: assimilation, grievance, migration.
function tickPeoples(game) {
  ensurePeoples(game);
  const provs = game.world.provinces;
  for (const c of game.countries) { c._minority = 0; c._grievance = 0; c._migIn = c._migIn || 0; c._migOut = c._migOut || 0; }
  for (const p of provs) {
    if (p.owner < 0 || !p.cult) continue;
    const c = game.countries[p.owner];
    ensureLaws(c);
    const L = citizenshipIn(c, p), R = CHURCH_MINORITY[c.laws.church] || CHURCH_MINORITY.tolerant;
    const mine = c.culture, myFaith = c.faith;
    const m = 1 - (p.cult[mine] || 0), f = 1 - (p.rel[myFaith] || 0);
    // Assimilation and conversion: faster with schooling and in cities.
    const lit = p.lit || 0.3;
    const a = L.assimilate * (0.5 + lit) * (typeof assimilationFactor === 'function' ? assimilationFactor(game, c) : 1), cv = R.convert * (0.6 + lit * 0.5);
    if (m > 0.002) { for (const k in p.cult) if (+k !== mine) { const d = p.cult[k] * a; p.cult[k] -= d; p.cult[mine] = (p.cult[mine] || 0) + d; } }
    if (f > 0.002) { for (const k in p.rel) if (+k !== myFaith) { const d = p.rel[k] * cv; p.rel[k] -= d; p.rel[myFaith] = (p.rel[myFaith] || 0) + d; } }
    // Grievance: exclusion and a state faith not their own, worse when poor.
    const poor = clamp((40 - provinceSol(p)) / 30, 0, 1);
    p.grievance = (m * L.grievance + f * R.grievance) * (0.6 + poor * 0.8);
    p.excl = m * L.exclude;
    p.voteExcl = m * L.voteExclude;
    c._minority += m * p.pop; c._grievance += p.grievance * p.pop;
  }
  for (const c of game.countries) if (c.pop > 0) { c._minority /= c.pop; c._grievance /= c.pop; }
  if (game.month % 3 === 0) migrate(game);
  if (game.month % 12 === 0) for (const c of game.countries) {
    if (c.alive) c.claims = nationalClaims(game, c);
    c.migYear = { in: c._migIn || 0, out: c._migOut || 0, dead: c._migDead || 0, fled: c._migFledDead || 0, moved: c._migMoved || 0, wall: c._wallDead || 0, wallAt: c._wallKilled || 0 };
    c._wallDead = 0; c._wallKilled = 0;
    c.warDeadYear = c._warDead || 0;
    c._migIn = 0; c._migOut = 0; c._migDead = 0; c._migFledDead = 0; c._migMoved = 0; c._warDead = 0;
    // A year of many leaving or many arriving becomes a question for the government (stirrings.js).
    if (typeof stirMigration === 'function' && game.month > 0) stirMigration(game, c);
  }
}

// ------------------------------------------------------------------ the cost of a journey
// Moving is not free (Populations in motion, step 1). Some of the movers die on the way: a few in a
// thousand on a settled move at home, more over a long road, across a border or a sea, in winter, and
// among the poorest; many more when they are fleeing occupation or war. The dead are counted for the
// nation they left. The survivors carry their savings and spend part of them on the road, and a
// skilled worker arrives as a laborer for a while (he climbs back as the province's factories hire,
// economy.js). The loss is per journey, not per month, so it needs no time helper.
const MIGRATION = {
  HOME: 0.001,      // share who die on a settled move inside the country, at peace
  ABROAD: 0.003,    // ... crossing a border
  SEA: 0.008,       // added when the way is by sea
  DIST: 0.35,       // each extra province-spacing of road adds 35% to the loss
  FLIGHT: 7,        // fleeing occupation or war multiplies it
  WAR: 1.5,         // the home country at war, even far from the front
  WINTER: 1.6,      // a journey in the winter months (December to February)
  POOR: 1.5,        // the destitute (living standards near 0) die at up to two and a half times the rate
  MAX: 0.12,        // never more than this share of one journey
  SPEND: 0.25,      // share of their savings the survivors spend on the road (a journey of WAY_FREE at home; abroad always)
  WAY_FREE: 2,      // a journey at home up to this way (provinces of plain road) puts no one off (13f step 2)
  WAY: 0.15,        // each province of road beyond it cuts those who set out by about this share (1 / (1 + WAY x the extra))
  DESKILL: 0.5,     // share of arriving workers who must start again as laborers
};

// A hard border (Populations in motion): a neighbour whose migration law is closed does not simply refuse.
// The desperate (much poorer than across the border, or fleeing occupation) try the wall anyway, where there
// is no open way out: some get through, some die there, the rest are driven back.
const HARD_BORDER = {
  MIN: 20,          // how much better life must look across the wall (living standard, plus danger) before people risk it
  TRY: 0.25,        // as many try, relative to those who would move through an open border
  THROUGH: 0.3,     // share of those who try who get through (and then face the road like other movers)
  DIE: 0.04,        // share who die at the wall
  REL: 1,           // relations lost with the country that built it, a season, while many die there
  NOTICE: 500,      // dead in a season before the sending country minds
};

// The typical distance between neighboring provinces, so road length is measured in provinces.
function provinceSpacing(game) {
  if (game._provSpacing) return game._provSpacing;
  let s = 0, n = 0;
  for (const p of game.world.provinces) for (const q of p.neighbors) { const d = game.world.provinces[q]; s += Math.hypot(p.lx - d.lx, p.ly - d.ly); n++; }
  return (game._provSpacing = n ? Math.max(1, s / n) : 1);
}

// The way between two provinces, in provinces of plain road (Railways and ports, 13f step 2: migration moves
// more cheaply along lines). At home it is the cheapest path over the nation's own provinces, as the state's
// reach measures it (reachPaths, infra.js): dearer over mountains, much shorter along railways (a line at both
// ends cuts a hop to a third or less), with sea passages between its ports. Abroad, or with no way over its
// own land and ports, it is the straight distance. ways (optional): a Map of paths by the province of origin,
// kept for one season of journeys.
function journeyWay(game, from, to, ways) {
  const straight = Math.hypot(from.lx - to.lx, from.ly - to.ly) / provinceSpacing(game);
  if (from === to || from.owner < 0 || from.owner !== to.owner || typeof reachPaths !== 'function') return straight;
  let d = ways && ways.get(from.id);
  if (!d) {
    const c = game.countries[from.owner];
    const provs = (c._provs || game.world.provinces).filter(p => p.owner === c.id);
    d = reachPaths(game, { capital: from.id, id: c.id }, provs);
    if (ways) ways.set(from.id, d);
  }
  const w = d.get(to.id);
  return w != null && isFinite(w) ? w : straight;
}

// The share of those who would move who set out on a journey this long: a short way, or a railway, puts
// no one off; a long road through the hills keeps the poor at home.
function journeyEase(way) { return 1 / (1 + MIGRATION.WAY * Math.max(0, way - MIGRATION.WAY_FREE)); }

// The share of their savings the survivors spend on the road: more on a long way, less by rail.
function journeySpend(from, to, way) {
  if (from.owner !== to.owner) return MIGRATION.SPEND;
  return Math.min(0.5, MIGRATION.SPEND * (0.5 + 0.25 * way));
}

// Share of one journey's movers who die on the way, and whether they are fleeing.
function journeyLoss(game, from, to, t, ways) {
  const M = MIGRATION;
  const abroad = from.owner !== to.owner;
  let loss = abroad ? M.ABROAD : M.HOME;
  const neighbor = from.neighbors.includes(to.id);
  if (neighbor && typeof isSeaLink === 'function' && isSeaLink(game, from.id, to.id)) loss += M.SEA;
  const d = journeyWay(game, from, to, ways);
  loss *= 1 + M.DIST * Math.max(0, d - 1);
  const fleeing = from.occ != null;
  if (fleeing) loss *= M.FLIGHT;
  else if (from.owner >= 0 && typeof isAtWar === 'function' && isAtWar(game, from.owner)) loss *= M.WAR;
  if ([11, 0, 1].includes(game.month % 12)) loss *= M.WINTER;
  const sol = from.sol && from.sol[t] != null ? from.sol[t] : 40;
  loss *= 1 + M.POOR * clamp((40 - sol) / 40, 0, 1);
  return { loss: Math.min(M.MAX, loss), fleeing, way: d };
}

// People move toward work and safety every quarter, taking their culture with them.
function migrate(game) {
  const provs = game.world.provinces, MOVERS = ['peasants', 'laborers', 'workers', 'artisans'];
  // This season's journeys, province to province, for the map to draw (maplife.js). Transient: not saved.
  const moves = game._moves = { month: game.month, by: {} };
  // This season's ways from each province people leave (journeyWay): along the roads, railways and sea lanes.
  const ways = new Map();
  const add = (p, t, n, w) => {
    // Arrivals bring savings w each; the class's savings per head become the average.
    const old = p.pops[t] || 0;
    if (p.wealth) p.wealth[t] = (old + n) > 0 ? ((p.wealth[t] || 0) * old + w * n) / (old + n) : 0;
    p.pops[t] = old + n;
  };
  const move = (from, to, t, n) => {
    if (n <= 1 || !from.pops[t]) return;
    n = Math.min(n, from.pops[t] * 0.05);
    const { loss, fleeing, way } = journeyLoss(game, from, to, t, ways);
    const dead = n * loss, arrive = n - dead;
    const w = from.wealth ? from.wealth[t] || 0 : 0;
    from.pops[t] -= n; from.pop -= n; to.pop += arrive;
    // The dead's savings stay behind with their families.
    if (from.wealth && from.pops[t] > 1) from.wealth[t] += w * dead / from.pops[t];
    const carry = w * (1 - journeySpend(from, to, way));
    if (t === 'workers') { const ds = arrive * MIGRATION.DESKILL; add(to, 'workers', arrive - ds, carry); add(to, 'laborers', ds, carry); }
    // Artisans (15d step 2) keep their craft where a shop wants one; elsewhere they take a factory hand's place.
    else if (t === 'artisans' && !(to.jobs && (to.jobs.artisans || 0) > (to.pops.artisans || 0))) add(to, 'workers', arrive, carry);
    else add(to, t, arrive, carry);
    // Their culture and faith come with them.
    const cw = arrive / Math.max(1, to.pop);
    for (const k in from.cult) to.cult[k] = (to.cult[k] || 0) + from.cult[k] * cw;
    for (const k in from.rel) to.rel[k] = (to.rel[k] || 0) + from.rel[k] * cw;
    to.cult = normShares(to.cult); to.rel = normShares(to.rel);
    const home = game.countries[from.owner];
    home._migDead = (home._migDead || 0) + dead; home._migMoved = (home._migMoved || 0) + n;
    if (fleeing) home._migFledDead = (home._migFledDead || 0) + dead;
    home._qDead = (home._qDead || 0) + dead; if (fleeing) home._qFled = (home._qFled || 0) + dead;
    if (from.owner !== to.owner) {
      home._migOut += n; game.countries[to.owner]._migIn += arrive;
      // Skilled workers carry what their works knew (techspread.js).
      if (t === 'workers' && typeof spreadMigrants === 'function') spreadMigrants(game, to.owner, from.owner, arrive);
    }
    const mk = from.id + ':' + to.id, mv = moves.by[mk] || (moves.by[mk] = { from: from.id, to: to.id, n: 0, dead: 0, fleeing: false });
    mv.n += n; mv.dead += dead; if (fleeing) mv.fleeing = true;
  };
  const byOwner = {};
  for (const p of provs) if (p.owner >= 0 && p.pops) (byOwner[p.owner] = byOwner[p.owner] || []).push(p);
  for (const id in byOwner) {
    const list = byOwner[id], c = game.countries[id];
    if (list.length < 2) continue;
    const solOf = p => provinceSol(p) - (p.occ != null ? 25 : 0);
    const ranked = list.slice().sort((a, b) => solOf(b) - solOf(a));
    const best = ranked.slice(0, Math.max(1, Math.ceil(ranked.length / 5)));
    const avg = ranked.reduce((s, p) => s + solOf(p), 0) / ranked.length;
    // Internal migration toward the best provinces with jobs.
    for (const p of ranked.slice(-Math.ceil(ranked.length / 3))) {
      const gap = avg - solOf(p);
      if (gap < 4) continue;
      const to = best[game.rng.int(0, best.length - 1)];
      // Fewer set out on a long road; a railway brings the cities within reach (13f step 2).
      const ease = journeyEase(journeyWay(game, p, to, ways));
      for (const t of MOVERS) if (!to.jobs || (to.jobs[t] || 0) > (to.pops[t] || 0) * 0.9 || t === 'peasants') move(p, to, t, (p.pops[t] || 0) * 0.006 * Math.min(1, gap / 20) * (p.occ != null ? 3 : ease));
    }
  }
  // The jobless look for work (4c, step 1): each quarter some of a province's jobless laborers, workers and clerks
  // set out for provinces of their own country with jobs in their trade, more toward more openings.
  for (const id in byOwner) {
    const list = byOwner[id];
    if (list.length < 2 || typeof JOBLESS === 'undefined') continue;
    for (const t of ['laborers', 'workers', 'artisans', 'clerks']) {
      const open = list.filter(q => q.jobs && q.occ == null && (q.jobs[t] || 0) > (q.pops[t] || 0));
      if (!open.length) continue;
      const vac = open.map(q => q.jobs[t] - q.pops[t]);
      let totVac = vac.reduce((s, v) => s + v, 0);
      for (const p of list) {
        const idle = joblessOf(p, t);
        if (idle < 1 || totVac < 1) continue;
        // Each opening weighed by how easy the way there is (13f step 2): jobs along the railway draw more of
        // the jobless, and fewer set out at all when every opening lies at the end of a long road.
        let sv = 0, sw = 0;
        const wt = open.map((q, i) => {
          if (q === p || vac[i] < 1) return 0;
          const e = vac[i] * journeyEase(journeyWay(game, p, q, ways));
          sv += vac[i]; sw += e; return e;
        });
        if (!(sw > 0)) continue;
        const go = Math.min(idle * JOBLESS.MOVE * sw / sv, totVac);
        for (let i = 0; i < open.length; i++) {
          if (!(wt[i] > 0)) continue;
          const n = Math.min(vac[i], go * wt[i] / sw);
          move(p, open[i], t, n);
          vac[i] -= n;
        }
        totVac = vac.reduce((s, v) => s + Math.max(0, v), 0);
      }
    }
  }
  // Emigration abroad: from misery or war, to richer neighbors that let people in.
  for (const p of provs) {
    if (p.owner < 0 || !p.pops) continue;
    const c = game.countries[p.owner];
    const sol = provinceSol(p), danger = p.occ != null ? 30 : 0;
    if (sol > 70 && !danger) continue;
    // Emigration forbidden, or helped on its way (stirrings.js).
    // A ban stops those seeking work abroad, not those fleeing occupation.
    const emig = danger ? 1 : typeof emigrationFactor === 'function' ? emigrationFactor(game, c) : 1;
    if (!emig) continue;
    let best = null, bv = 0, wall = null, wv = 0;
    for (const q of p.neighbors) {
      const d = provs[q];
      if (d.owner < 0 || d.owner === p.owner || !d.pops) continue;
      const dc = game.countries[d.owner];
      ensureLaws(dc);
      const open = (dc.laws.migration === 'open' ? 1 : dc.laws.migration === 'limited' ? 0.4 : 0) * (typeof immigrationFactor === 'function' ? immigrationFactor(game, dc) : 1);
      if (atWarWith(game, c.id, dc.id)) continue;
      if (!open) { const v = provinceSol(d) - sol + danger; if (v > wv) { wv = v; wall = d; } continue; }
      const v = (provinceSol(d) - sol + danger) * open;
      if (v > bv) { bv = v; best = d; }
    }
    if (best && bv > 6) for (const t of MOVERS) move(p, best, t, (p.pops[t] || 0) * 0.006 * Math.min(1.5, bv / 25) * emig);
    else if (wall && wv > HARD_BORDER.MIN) {
      // No open way out: the desperate try the closed border.
      const H = HARD_BORDER, wc = game.countries[wall.owner];
      for (const t of MOVERS) {
        const tryN = Math.min((p.pops[t] || 0) * 0.05, (p.pops[t] || 0) * 0.006 * H.TRY * Math.min(1.5, wv / 25));
        if (tryN <= 1) continue;
        const dead = tryN * H.DIE;
        const w = p.wealth ? p.wealth[t] || 0 : 0;
        p.pops[t] -= dead; p.pop -= dead;
        // The dead's savings stay behind with their families.
        if (p.wealth && p.pops[t] > 1) p.wealth[t] += w * dead / p.pops[t];
        c._migDead = (c._migDead || 0) + dead;
        c._wallDead = (c._wallDead || 0) + dead; wc._wallKilled = (wc._wallKilled || 0) + dead;
        (c._wallBy = c._wallBy || {})[wc.id] = (c._wallBy[wc.id] || 0) + dead;
        move(p, wall, t, tryN * H.THROUGH);
      }
    }
  }
  // A wall that kills many is remembered by the country whose people died there, and makes the news.
  for (const c of game.countries) {
    const by = c._wallBy; c._wallBy = null;
    if (!by) continue;
    for (const id in by) {
      if (by[id] < HARD_BORDER.NOTICE) continue;
      const wc = game.countries[id];
      if (typeof addRel === 'function') addRel(game, c.id, wc.id, -HARD_BORDER.REL);
      const mine = c.id === game.player || wc.id === game.player;
      if (mine || by[id] > 5000) logNews(game, `${fmtPopPlain(by[id])} people from ${c.name} died this season trying to cross the closed border of ${wc.name}.`, mine ? 'bad' : 'info', [c.id, wc.id]);
    }
  }
  // A season with many dead on the roads makes the news.
  for (const c of game.countries) {
    const d = c._qDead || 0, fled = c._qFled || 0;
    c._qDead = 0; c._qFled = 0;
    // The player hears of smaller tolls at home; abroad, only the large ones reach the papers.
    const mine = c.id === game.player;
    if (!c.alive || d < (mine ? 2000 : 10000) || d < c.pop * (mine ? 0.0002 : 0.001)) continue;
    const why = fled > d / 2 ? 'fleeing occupied land' : [11, 0, 1].includes(game.month % 12) ? 'on winter roads' : 'on the road in search of work';
    logNews(game, `${fmtPopPlain(d)} people from ${c.name} died ${why} this season.`, 'bad', [c.id]);
  }
}

// Provinces abroad where our people are a large share: claims for nationalists.
function nationalClaims(game, c) {
  const out = [];
  for (const p of game.world.provinces) {
    if (p.owner < 0 || p.owner === c.id || !p.cult) continue;
    // Kin count at half weight (ideas.js).
    let ours = p.cult[c.culture] || 0;
    if (typeof kinCultures === 'function') for (const k in p.cult) if (kinCultures(game, c.culture, +k)) ours += p.cult[k] * 0.3;
    // Kin alone don't make a claim: some of our own people must live there.
    if ((ours > 0.45 && (p.cult[c.culture] || 0) > 0.15) || p.core === c.id) out.push(p.id);
  }
  return out;
}

function claimsOn(game, c, targetId) { return (c.claims || []).filter(pid => game.world.provinces[pid].owner === targetId).length; }

function cultureName(game, id) { const k = game.cultures && game.cultures[id]; return k ? k.name : '?'; }
function faithName(game, id) { const f = game.faiths && game.faiths[id]; return f ? f.name : '?'; }

// National composition, for the interface.
function nationComposition(game, c, key) {
  const t = {};
  let pop = 0;
  for (const p of game.world.provinces) if (p.owner === c.id && p[key]) { for (const k in p[key]) t[k] = (t[k] || 0) + p[key][k] * p.pop; pop += p.pop; }
  return Object.entries(t).map(([k, v]) => [+k, v / Math.max(1, pop)]).sort((a, b) => b[1] - a[1]);
}
