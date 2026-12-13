'use strict';
// Checks on runaway conquest, and difficulty.
//
// Infamy: declaring wars, taking land, imposing regimes and extracting
// reparations make a nation infamous. Infamy fades slowly, sours relations
// with everyone, pushes threatened nations together and into arms races, and
// above a threshold triggers coalitions that declare war together.
//
// Occupation: newly conquered provinces produce less, breed unrest and can
// rise up and return to their former owner for several years.

const DIFFICULTY = {
  easy: { name: 'Easy', desc: 'Forgiving: weaker AI, slower infamy, fewer coalitions.', aiProd: -0.05, aiArmy: -0.1, playerInfamy: 0.6, hostility: 0, coalition: 0.6, insurgency: 0 },
  normal: { name: 'Normal', desc: 'The world pushes back against conquerors.', aiProd: 0, aiArmy: 0, playerInfamy: 1, hostility: 0, coalition: 1, insurgency: 1 },
  hard: { name: 'Hard', desc: 'AI economies and armies are stronger and wary of you.', aiProd: 0.08, aiArmy: 0.15, playerInfamy: 1.25, hostility: 8, coalition: 1.3, insurgency: 1.5 },
  brutal: { name: 'Brutal', desc: 'The world fears and resents you. Every gain will be contested.', aiProd: 0.15, aiArmy: 0.3, playerInfamy: 1.5, hostility: 18, coalition: 1.7, insurgency: 2.5 },
};
const DIFFICULTY_ORDER = ['easy', 'normal', 'hard', 'brutal'];

function difficulty(game) { return DIFFICULTY[(game.opts && game.opts.difficulty) || 'normal'] || DIFFICULTY.normal; }

const INFAMY = { war: 5, province: 2.5, peaceProvince: 4, reparations: 3, regime: 10, coalitionAt: 35 };

function addInfamy(game, id, amount, why) {
  const c = game.countries[id];
  if (!c || !c.alive) return;
  const mult = id === game.player ? difficulty(game).playerInfamy : 1;
  const before = c.infamy || 0;
  c.infamy = clamp(before + amount * mult, 0, 150);
  if (id === game.player && before < INFAMY.coalitionAt && c.infamy >= INFAMY.coalitionAt) {
    notify(game, 'The World Grows Alarmed', `Our conquests have made us infamous (${Math.round(c.infamy)}). Neighbors are arming and talking among themselves; above ${INFAMY.coalitionAt} infamy they may form a coalition and attack together. Infamy fades with time at peace.`);
  }
}

// Occupation: share of the population living in recently conquered land, weighted by how recent.
const OCCUPATION_MONTHS = 60;
function occupationFactor(game, p) {
  if (p.occ != null) return 1;
  if (!p.conquered) return 0;
  const age = game.month - p.conquered.month;
  return age >= OCCUPATION_MONTHS ? 0 : 1 - age / OCCUPATION_MONTHS;
}

// Core land: what a nation held at the start, or has integrated over 20 years.
const INTEGRATION_MONTHS = 240;
function nonCore(c) { let n = 0, pop = 0; for (const p of c._provs || []) if (p.core !== c.id) { n++; pop += p.pop; } return { n, share: c.pop > 0 ? pop / c.pop : 0 }; }

function refreshCores(game) {
  for (const c of game.countries) c._provs = [];
  for (const p of game.world.provinces) {
    if (p.core === undefined) p.core = p.owner;
    if (p.core !== p.owner && p.conquered && game.month - p.conquered.month >= INTEGRATION_MONTHS) { p.core = p.owner; p.conquered = null; }
    if (p.owner >= 0) game.countries[p.owner]._provs.push(p);
  }
  for (const c of game.countries) {
    const nc = nonCore(c); c.nonCoreCount = nc.n; c.nonCoreShare = nc.share;
    let auto = 0, sez = 0; for (const p of c._provs) { if (p.designation === 'autonomous') auto += p.pop; if (p.designation === 'sez') sez++; }
    c.autonomousShare = c.pop > 0 ? auto / c.pop : 0; c.sezCount = sez;
  }
}

function occupiedShare(game, c) {
  let w = 0;
  for (const p of game.world.provinces) if (p.owner === c.id && (p.conquered || p.occ != null)) w += p.pop * occupationFactor(game, p);
  return c.pop > 0 ? w / c.pop : 0;
}

// The most threatening neighbor: much stronger, or infamous.
function threatLevel(game, c) {
  let t = 0;
  const mine = strength(c) + 0.001;
  for (const n of getNeighbors(game, c.id)) {
    const o = game.countries[n];
    if (c.allies.includes(n)) continue;
    const v = strength(o) / mine * (1 + (o.infamy || 0) / 30);
    if (v > t) t = v;
  }
  return t;
}

// Monthly: infamy fades, occupied provinces may revolt, coalitions may form,
// and hostile AIs may stir up trouble in nations they hate.
function tickBalance(game) {
  const rng = game.rng, D = difficulty(game);
  const alive = game.countries.filter(c => c.alive);
  for (const c of alive) {
    if (c.infamy) c.infamy = Math.max(0, c.infamy * (isAtWar(game, c.id) ? 0.999 : 0.994) - 0.02);
    // Revolts in occupied land.
    const occ = occupiedShare(game, c);
    if (occ > 0 && c.unrest > 40 && rng.chance(0.015 + occ * 0.05)) {
      const cands = game.world.provinces.filter(p => p.owner === c.id && p.conquered && p.conquered.from >= 0 && occupationFactor(game, p) > 0.2 && game.countries[p.conquered.from].alive && p.id !== c.capital);
      const pr = cands.length ? rng.pick(cands) : null;
      if (pr && getNeighbors(game, pr.conquered.from).includes(c.id)) {
        const back = game.countries[pr.conquered.from];
        transferProvince(game, pr.id, back.id);
        pr.conquered = null;
        logNews(game, `${pr.name} rises against ${c.adj} occupation and returns to ${back.name}.`, 'war', [c.id, back.id]);
        if (c.id === game.player) notify(game, 'Revolt in Occupied Land', `The people of ${pr.name} have risen against our occupation and rejoined ${formalName(back)}. Conquered provinces stay restless for years: keep unrest down, or expect more.`);
        else if (back.id === game.player) toastPlayer(game, `${pr.name} throws off ${c.adj} occupation and rejoins us!`, 'good');
      }
    }
  }
  // Coalitions against infamous nations.
  for (const x of alive) {
    if ((x.infamy || 0) < INFAMY.coalitionAt) continue;
    if (game.wars.some(w => w.coalition && w.b.includes(x.id))) continue;
    const p = 0.015 * D.coalition * (x.infamy - INFAMY.coalitionAt + 5) / 20;
    if (!rng.chance(p)) continue;
    const neighbors = getNeighbors(game, x.id);
    // Neighbors join first; at high infamy, every nation that distrusts the aggressor joins too.
    const wide = x.infamy >= 55;
    const xPact = militaryBloc(game, x.id);
    const members = alive.filter(o => o.id !== x.id && o.overlord !== x.id && !o.allies.includes(x.id) && !(xPact && xPact.members.includes(o.id)) && !atWarWith(game, o.id, x.id) && o.id !== game.player
      && relation(game, o.id, x.id) < 10 && (wide || neighbors.includes(o.id) || o.allies.some(a => neighbors.includes(a))));
    if (members.length < 2 || !members.some(o => neighbors.includes(o.id))) continue;
    const total = members.reduce((s, o) => s + strength(o), 0);
    if (total < strength(x) * (wide ? 0.4 : 0.8)) continue;
    members.sort((a, b) => strength(b) - strength(a));
    const lead = members.find(o => neighbors.includes(o.id)) || members[0];
    const war = declareWar(game, lead.id, x.id, { coalition: true });
    for (const o of members) if (o !== lead) joinWar(game, war, o.id, 'a');
    war.name = `War of the ${x.adj} Coalition`;
    logNews(game, `A coalition of ${members.length} nations led by ${lead.name} declares war on ${x.name} to contain its aggression.`, 'war', [x.id, ...members.map(o => o.id)]);
    if (x.id === game.player) notify(game, 'A Coalition Forms Against Us', `Alarmed by our conquests, ${members.map(o => o.name).join(', ')} have declared war on us together. Hold the line, or make peace and let our infamy fade.`, { charId: lead.leader.id });
  }
  // Hostile AIs fund insurgents in nations they hate.
  if (D.insurgency > 0) {
    const REBELS_ACTION = actionEntry(DIPLO_ACTIONS, 'rebels');
    for (const c of alive) {
      // The same price as the player's "Fund Rebels": the arms cost money, and each target waits its turn.
      if (c.id === game.player || c.stability < 45 || costOk(c, REBELS_ACTION)) continue;
      const enemies = alive.filter(o => o.id !== c.id && relation(game, c.id, o.id) < -55 && !atWarWith(game, c.id, o.id) && !actionWait(game, c, REBELS_ACTION, o, { scope: 'diplo' }));
      if (!enemies.length || !rng.chance(0.004 * D.insurgency)) continue;
      const t = rng.pick(enemies);
      payCost(c, REBELS_ACTION, t);
      recordActionWait(game, c, REBELS_ACTION, t, { scope: 'diplo' });
      adjust(t, { stability: -8, unrest: 12 });
      if (typeof noteRebelPatron === 'function') noteRebelPatron(game, t, c);
      if (t.id === game.player) toastPlayer(game, `Insurgents armed by ${c.name} are stirring up trouble in our provinces.`, 'bad');
    }
  }
}

// ------------------------------------------------------------------ unrest per province
// Unrest is one national meter (rule 4), but it comes from somewhere: the poor of one region,
// a conquered province, the slums of the capital, a restless minority. Each part of the
// national unrest target (sim.js) is spread over the provinces by where its cause is, so the
// provinces' unrest, weighted by their people, adds up to the nation's. Parts with no local
// cause (approval, the regime's ideology, war weariness, the cabinet, laws) fall evenly.
// It reads the simulation and changes nothing in it: the uprisings and civil wars of
// "Revolutions you can fight" read it next. p.unrestRel (mean 1 over the people) follows where
// the causes lie at the national pace; provinceUnrest = the nation's unrest × p.unrestRel (0–100);
// p._unrestWhy holds the province's three largest parts for the province panel and the map.
// The part of unrest and stability that reads control (control.js, step 3), as the breakdowns name it.
const UNHELD_LABEL = 'Provinces held weakly';
const LOWER_KEYS = POP_KEYS.filter(t => POP_TYPES[t].strata === 'lower');

function provinceLowerSol(p) {
  let s = 0, n = 0;
  for (const t of LOWER_KEYS) { s += (p.sol ? p.sol[t] : 0) * p.pops[t]; n += p.pops[t]; }
  return n > 0 ? s / n : 30;
}

// Where each cause of unrest lies: a weight per province (any scale: it is normalized by the people).
const UNREST_WHERE = {
  'Poverty of the lower classes': (game, c, p) => Math.max(0, 30 - provinceLowerSol(p)),
  // The jobless are where the wage earners are, until labor is regional (4c).
  'Unemployment': (game, c, p) => p.pop > 0 ? ((p.pops.workers || 0) + (p.pops.laborers || 0) + (p.pops.artisans || 0)) / p.pop : 0,
  'Occupied land': (game, c, p) => occupationFactor(game, p),
  // What the state does not hold of a province (control.js, step 3): the unrest of ungoverned land lies there.
  [UNHELD_LABEL]: (game, c, p) => (typeof provUnheld === 'function' ? provUnheld(p) : 0),
  'Special economic zones': (game, c, p) => (p.designation === 'sez' ? 1 : 0),
  'Minority grievances': (game, c, p) => p.grievance || 0,
  // Artisans put out of work by the machines break frames where the machines stand (artisans.js).
  'Machine-breaking': (game, c, p) => p._frames || 0,
  'Slums': (game, c, p) => (p.slum || 0) * (p.pop > 0 && typeof urbanPop === 'function' ? urbanPop(p) / p.pop : 0),
  // Movements and dissidents organize in the towns.
  'Political movements': (game, c, p) => 0.5 + (p.pop > 0 && typeof urbanPop === 'function' ? urbanPop(p) / p.pop : 0),
  'Dissidents': (game, c, p) => 0.5 + (p.pop > 0 && typeof urbanPop === 'function' ? urbanPop(p) / p.pop : 0),
};

function tickProvinceUnrest(game, c, parts, keep, rate) {
  const provs = c._provs && c._provs.length ? c._provs : game.world.provinces.filter(p => p.owner === c.id);
  if (!provs.length) return;
  let tot = 0;
  for (const p of provs) { tot += p.pop; p._unrestT = 0; p._unrestWhy = []; }
  if (tot <= 0) return;
  for (const [label, v] of parts) {
    if (!v || /^Repression/.test(label)) continue; // repression comes in through keep
    const where = UNREST_WHERE[label];
    let w = null, mean = 0;
    if (where) {
      w = provs.map(p => Math.max(0, where(game, c, p) || 0));
      for (let i = 0; i < provs.length; i++) mean += w[i] * provs[i].pop;
      mean /= tot;
      if (!(mean > 1e-9)) w = null; // no province carries it: spread it evenly
    }
    for (let i = 0; i < provs.length; i++) {
      const p = provs[i], x = v * (typeof keep === 'function' ? keep(p) : keep) * (w ? w[i] / mean : 1);
      p._unrestT += x;
      if (x > 0.5) p._unrestWhy.push([label, x]);
    }
  }
  // The nation's unrest also carries the shocks of the day (a riot, a scandal), so each province
  // holds its share of it: p.unrestRel is how far above or below the national level its causes put it.
  let meanT = 0;
  for (const p of provs) meanT += p._unrestT * p.pop;
  meanT /= tot;
  for (const p of provs) {
    const rel = meanT > 0.5 ? Math.max(0, p._unrestT) / meanT : 1;
    p.unrestRel = p.unrestRel == null ? rel : p.unrestRel + (rel - p.unrestRel) * rate;
    p._unrestWhy = p._unrestWhy.sort((a, b) => b[1] - a[1]).slice(0, 3);
  }
  // Renormalize so the provinces add up to the nation exactly, weighted by their people.
  let m = 0;
  for (const p of provs) m += p.unrestRel * p.pop;
  m /= tot;
  if (m > 0) for (const p of provs) p.unrestRel /= m;
}

// A province's unrest (0–100): the nation's, as its own causes raise or lower it.
function provinceUnrest(game, p) {
  const c = game.countries[p.owner];
  return c ? clamp(c.unrest * (p.unrestRel == null ? 1 : p.unrestRel), 0, 100) : 0;
}

// The provinces where unrest runs highest, for the interface and the uprisings to come.
function restlessProvinces(game, c, n) {
  return game.world.provinces.filter(p => p.owner === c.id).sort((a, b) => (b.unrestRel || 1) - (a.unrestRel || 1)).slice(0, n || 3);
}
