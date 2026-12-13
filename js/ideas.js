'use strict';
// Milestone 3d: universities, kinship between peoples, and ideas that travel.
//
// Universities: education spending above the basics builds higher
// education. Graduates speed research, staff the state (officials), and give
// the intelligentsia clout.
//
// Kinship: cultures belong to families of related peoples. Kin across the
// border count toward nationalist claims (at half weight), kin nations get
// on better, and strong, like-minded kin neighbors can unite peacefully.
//
// Ideas: liberalism, socialism, fascism and traditionalism are currents that
// travel between nations along borders, trade and bloc ties. Prosperous,
// stable regimes inspire imitation; a revolution sends a shock wave through
// its neighbors. Currents feed the matching movements and pull public
// opinion, so revolutions can spread like 1848 or 1989.
//
// p.uni share of adults with higher education · game.families [{ id, name, members: [cultureId] }]
// c.currents { liberalism, socialism, fascism, traditionalism } · c.ideaShock (same keys)

// ------------------------------------------------------------------ universities

function tickUniversities(game, c) {
  const edu = c.policy.education || 0;
  let s = 0, n = 0;
  let s2 = 0;
  for (const p of c._provs || []) {
    const target = clamp((edu - 3) * 0.025 + (p.lit || 0) * 0.08 - 0.02, 0, 0.35);
    p.uni = (p.uni || 0.02) + (target - (p.uni || 0.02)) * 0.004;
    // Secondary schools come before universities: they need literacy and a basic budget.
    const secT = clamp((edu - 1.5) * 0.07 + (p.lit || 0) * 0.3 - 0.05, 0, 0.7);
    p.sec = (p.sec == null ? secT * 0.8 : p.sec) + (secT - (p.sec == null ? secT * 0.8 : p.sec)) * 0.006;
    s += p.uni * p.pop; s2 += p.sec * p.pop; n += p.pop;
  }
  c.uni = n ? s / n : 0;
  c.sec = n ? s2 / n : 0;
}

// ------------------------------------------------------------------ kinship

function ensureFamilies(game) {
  if (game.families || !game.cultures) return;
  const rng = makeRng(String(game.seed) + ':families');
  const provs = game.world.provinces;
  const center = c => { const p = provs[c.capital]; return p ? [p.lx, p.ly] : [0, 0]; };
  const free = game.countries.filter(c => c.alive).map(c => c.id);
  const fam = [];
  const prefixes = ['Pan-', 'Greater ', 'Old ', 'Common '];
  while (free.length) {
    const a = free.splice(rng.int(0, free.length - 1), 1)[0];
    const members = [a];
    // One or two nearest neighbors share the family, about half the time.
    const near = free.map(id => [id, (center(game.countries[id])[0] - center(game.countries[a])[0]) ** 2 + (center(game.countries[id])[1] - center(game.countries[a])[1]) ** 2]).sort((x, y) => x[1] - y[1]);
    const k = rng.chance(0.55) ? (rng.chance(0.4) ? 2 : 1) : 0;
    for (const [id] of near.slice(0, k)) { members.push(id); free.splice(free.indexOf(id), 1); }
    const cuA = game.cultures[game.countries[a].culture];
    const root = cuA.name.replace(/(ian|an|ic|i|ese|ish)$/, '');
    fam.push({ id: fam.length, name: members.length > 1 ? `${rng.pick(prefixes)}${root}ic peoples` : cuA.name, members: members.map(id => game.countries[id].culture) });
  }
  game.families = fam;
  for (const f of fam) for (const cu of f.members) if (game.cultures[cu]) game.cultures[cu].family = f.id;
}

function kinCultures(game, a, b) {
  const A = game.cultures && game.cultures[a], B = game.cultures && game.cultures[b];
  return !!(A && B && a !== b && A.family != null && A.family === B.family);
}

function kinNations(game, c, t) { return kinCultures(game, c.culture, t.culture); }

// Yearly: strong, like-minded kin neighbors may unite peacefully.
function tickUnification(game) {
  ensureFamilies(game);
  for (const c of game.countries) {
    if (!c.alive || c.id === game.player || c.overlord != null || isAtWar(game, c.id)) continue;
    for (const n of getNeighbors(game, c.id)) {
      const t = game.countries[n];
      if (!t.alive || t.id === game.player || t.overlord != null || isAtWar(game, t.id) || !kinNations(game, c, t)) continue;
      if (t.pop > c.pop * 0.7) continue;
      const rel = relation(game, c.id, t.id), like = ideoDist(GOVS[c.gov], GOVS[t.gov]);
      const pull = ((t.currents && t.currents.fascism) || 0) + (t.movements && t.movements.nationalist ? t.movements.nationalist.support / 40 : 0);
      if (rel > 45 && like < 0.7 && game.rng.chance(0.05 + pull * 0.1)) { unite(game, c, t); return; }
    }
  }
}

function unite(game, big, small) {
  makeSubject(game, big.id, small.id, 'protectorate', 'unification');
  if (small.overlord !== big.id) return;
  absorbSubject(game, small.id, true);
  logNews(game, `${small.name} and ${big.name} unite: the ${game.families[game.cultures[big.culture].family].name} are joined under one flag.`, 'gov', [big.id, small.id]);
  if (game.player >= 0) toastPlayer(game, `${small.name} unites with ${big.name}.`, 'info');
}

// The player can propose unification to a smaller kin nation.
DIPLO_ACTIONS.push({
  id: 'unify', scope: 'diplo', targetKey: t => t && t.id, name: 'Propose Unification', wait: (game, c) => mandateWait(game, c, 24),
  desc: 'Unite with a smaller nation of our kin. They accept if relations are warm (60+), our regimes are alike, and nationalism runs high there. A refusal sours relations (−10); every 24 months per nation.',
  check: (game, c, t) => {
    ensureFamilies(game);
    if (!kinNations(game, c, t) || t.overlord != null) return 'hidden';
    if (atWarWith(game, c.id, t.id)) return 'hidden';
    if (t.pop > c.pop * 0.8) return 'They are too large to join us.';
    if (relation(game, c.id, t.id) < 60) return 'Relations too low (need 60).';
    return null;
  },
  run(game, c, t) {
    const like = ideoDist(GOVS[c.gov], GOVS[t.gov]);
    const pull = ((t.currents && t.currents.fascism) || 0) + (t.movements && t.movements.nationalist ? t.movements.nationalist.support / 40 : 0);
    if (like > 0.8 || !game.rng.chance(clamp(0.3 + pull * 0.5 - like * 0.4, 0.05, 0.9))) { addRel(game, c.id, t.id, -10); return `The ${formalName(t)} declines to give up its independence.`; }
    unite(game, c, t);
    return `${t.name} joins us. Our people are united.`;
  },
});

// ------------------------------------------------------------------ ideas

const CURRENTS = {
  liberalism: { name: 'Liberalism', pos: [0.2, -0.6], govs: ['democracy', 'constMonarchy', 'oligarchy', 'technocracy'], movement: 'liberal' },
  socialism: { name: 'Socialism', pos: [-0.8, 0.3], govs: ['communist', 'councilRepublic'], movement: 'labor' },
  fascism: { name: 'Fascism', pos: [0.5, 0.9], govs: ['fascist', 'corporateState'], movement: 'nationalist' },
  traditionalism: { name: 'Traditionalism', pos: [0.4, 0.6], govs: ['absMonarchy', 'theocracy'], movement: 'clerical' },
};
const CURRENT_KEYS = Object.keys(CURRENTS);
const CURRENT_OF_GOV = {};
for (const k of CURRENT_KEYS) for (const gv of CURRENTS[k].govs) CURRENT_OF_GOV[gv] = k;

function tickIdeas(game) {
  // Ideas not yet born in this era (below): where the conditions hold, one is born.
  if (game.ideas) tickRegimeIdeas(game);
  const alive = game.countries.filter(c => c.alive);
  for (const c of alive) {
    c.currents = c.currents || {}; c.ideaShock = c.ideaShock || {};
    for (const k of CURRENT_KEYS) { if (!(c.currents[k] >= 0)) c.currents[k] = 0; if (!(c.ideaShock[k] >= 0)) c.ideaShock[k] = 0; }
    // Who inspires us: neighbors, trade partners and bloc partners, weighted by how well their regime is doing.
    const w = Object.fromEntries(CURRENT_KEYS.map(k => [k, 0]));
    let tot = 0, totP = 0;
    const add = (s, weight) => {
      const k = CURRENT_OF_GOV[s.gov];
      const prestige = Math.pow(Math.max(0.1, s.gdp) / Math.max(0.1, c.gdp), 0.3) * clamp(s.stability / 50, 0.2, 1.6) * clamp(1 + (s.econ && s.econ.avgSol ? (s.econ.avgSol - 40) / 40 : 0), 0.4, 1.8);
      tot += weight; totP += weight * prestige;
      if (k) w[k] += weight * prestige;
    };
    for (const n of getNeighbors(game, c.id)) add(game.countries[n], 1);
    for (const t of c.trade || []) if (game.countries[t] && game.countries[t].alive) add(game.countries[t], 0.5);
    for (const b of blocsOf(game, c.id)) for (const m of b.members) if (m !== c.id && game.countries[m].alive) add(game.countries[m], 0.4);
    // The power whose sphere we are in: its regime's example, its newspapers and its schools reach us (spheres.js).
    const patron = typeof spherePatron === 'function' ? spherePatron(game, c.id) : null;
    if (patron != null) add(game.countries[patron], SPHERE.IDEA_W);
    const press = typeof pressStrength === 'function' ? 0.6 + pressStrength(c) * 0.6 : 1;
    for (const k of CURRENT_KEYS) {
      // The memory of defeat breeds fascism at home (revanchism.js).
      const t = clamp((totP ? w[k] / totP : 0) * 0.25 * press + c.ideaShock[k] + (k === 'fascism' ? (c.revanchism || 0) * 0.2 : 0), 0, 1);
      c.currents[k] += (t - c.currents[k]) * 0.03;
      c.ideaShock[k] *= 0.97;
      // Ideas pull public opinion a little.
      const P = CURRENTS[k].pos, s = c.currents[k] * 0.0015;
      c.ideo.econ = clamp(c.ideo.econ + (P[0] - c.ideo.econ) * s, -1, 1);
      c.ideo.auth = clamp(c.ideo.auth + (P[1] - c.ideo.auth) * s, -1, 1);
    }
    // A creed foreign to the regime grows strong: welcome it, answer it or censor it (stirrings.js).
    if (typeof stirIdeas === 'function') stirIdeas(game, c);
  }
}

// A new regime sends a shock wave of its idea through its neighbors.
function ideaShock(game, c, newGov) {
  const k = CURRENT_OF_GOV[newGov];
  if (!k || !game.countries) return;
  for (const n of getNeighbors(game, c.id)) {
    const t = game.countries[n];
    if (!t.alive) continue;
    t.ideaShock = t.ideaShock || {};
    t.ideaShock[k] = (t.ideaShock[k] || 0) + 0.25;
  }
}

// How much inspiration from abroad boosts a movement.
function ideaBoost(c, movementKey) {
  if (!c.currents) return 1;
  for (const k of CURRENT_KEYS) if (CURRENTS[k].movement === movementKey) return 1 + c.currents[k];
  return 1;
}

// ------------------------------------------------------------------ ideas not yet born (eras)

// A world that starts before the 20th century's new regimes (the 1900 start, eras.js regimesLater) holds them back
// until their ideas exist. An idea is born in one nation, once the people who would carry it are there and the
// conditions that bred it in history have held for a year; it then travels as the current it belongs to
// (CURRENTS) along borders, trade and blocs, and once a regime of its kind stands, by that regime's example. A
// nation can only turn to a regime whose idea has reached it; until then the movement or plot that would have
// brought it asks for the nearest thing its time knows (REGIME_STAND_IN).
//
// game.ideas = { key: { born: month | null, where: nation id, ripe: { id: months }, first: { id, month } | null } }
const REGIME_IDEAS = {
  communism: {
    name: 'communism', current: 'socialism',
    born: 'a party of professional revolutionaries, to seize the state in the workers\' name',
    // Where a large labor movement is kept from free unions or free elections and has turned radical.
    test: c => {
      const m = c.movements && c.movements.labor, L = c.laws || {};
      const shut = L.labor !== 'unions' || GOVS[c.gov].elections !== 'free';
      return !!(m && shut && m.support >= IDEA_BIRTH.COMMUNISM.SUPPORT && m.radicalism >= IDEA_BIRTH.COMMUNISM.RADICAL && (c.econ && c.econ.literacy || 0) >= IDEA_BIRTH.COMMUNISM.LIT);
    },
    why: 'it is born where a large labor movement, kept from free unions or free elections, turns radical',
  },
  fascism: {
    name: 'fascism', current: 'fascism',
    born: 'a mass movement of veterans and patriots, to fuse party, state and army under one leader',
    // Where a war has left a wound (a lost war, or the dead of a long one), a lettered people has hard times,
    // and a nationalist movement has grown.
    test: c => {
      const F = IDEA_BIRTH.FASCISM, E = c.econ || {}, m = c.movements && c.movements.nationalist;
      const wound = Math.max(c.revanchism || 0, (c.warExhaustion || 0) / 100 * F.EXHAUST);
      const hard = (E.unemployment || 0) >= F.UNEMP || (c.growthAvg || 0) < 0;
      return !!(m && m.support >= F.SUPPORT && wound >= F.WOUND && hard && (E.literacy || 0) >= F.LIT);
    },
    why: 'it is born where a war has left a wound, times are hard, and a nationalist movement has grown among a people who read',
  },
  technocracy: {
    name: 'rule by experts', current: null,
    born: 'engineers and economists, to plan the state by science in place of party contests',
    // Where graduates are a real class, almost everyone reads, and the economy is in a slump.
    test: c => (c.uni || 0) >= IDEA_BIRTH.TECHNO.UNI && (c.econ && c.econ.literacy || 0) >= IDEA_BIRTH.TECHNO.LIT && ((c.growthAvg || 0) < 0 || (c.econ && c.econ.unemployment || 0) >= IDEA_BIRTH.TECHNO.UNEMP),
    // It has no current of its own: it reaches a nation that has the graduates to staff it.
    reached: c => (c.uni || 0) >= IDEA_BIRTH.TECHNO.UNI * IDEA_BIRTH.TECHNO.REACH,
    why: 'it is born where graduates are numerous, nearly everyone reads, and the economy is in a slump',
  },
};
// The thresholds. SUPPORT in % of the people, LIT and UNI shares of the people, UNEMP a share of the workforce;
// MONTHS the conditions must hold; REACH the current (0-1) at which an idea has reached a nation.
const IDEA_BIRTH = {
  MONTHS: 12, REACH: 0.03, HOME_SHOCK: 0.5, NEAR_SHOCK: 0.15,
  COMMUNISM: { SUPPORT: 12, RADICAL: 55, LIT: 0.2 },
  FASCISM: { SUPPORT: 8, WOUND: 0.2, EXHAUST: 0.6, UNEMP: 0.08, LIT: 0.35 },
  TECHNO: { UNI: 0.05, LIT: 0.75, UNEMP: 0.1, REACH: 0.6 },
};
// What a movement or a plot asks for while the regime it would have wanted is not yet thought of: before
// communism, the labor movement fights for the vote and a republic; before fascism, the nationalists want a
// strongman; the corporate and technocratic states' backers want the propertied in charge.
const REGIME_STAND_IN = { communist: 'democracy', councilRepublic: 'democracy', fascist: 'junta', corporateState: 'oligarchy', technocracy: 'oligarchy' };

function ensureRegimeIdeas(game) {
  if (game.ideas) return game.ideas;
  const later = eraOf(game).regimesLater;
  if (!later) return null;
  game.ideas = {};
  for (const gv in later) if (!game.ideas[later[gv]]) game.ideas[later[gv]] = { born: null, where: null, ripe: {}, first: null };
  return game.ideas;
}

// The idea a regime waits for in this game, or null (every regime of a 1950 world, and those not held back).
function regimeIdeaKey(game, gov) {
  if (!game || !game.ideas) return null;
  const later = eraOf(game).regimesLater;
  const k = later && later[gov];
  return k && game.ideas[k] ? k : null;
}

// Whether a regime's idea has been born anywhere in the world.
function regimeIdeaBorn(game, gov) {
  const k = regimeIdeaKey(game, gov);
  return !k || game.ideas[k].born != null;
}

// Whether a nation can turn to a regime: its idea is born and has reached the nation.
function regimeReached(game, c, gov) {
  const k = regimeIdeaKey(game, gov);
  if (!k) return true;
  const I = game.ideas[k], D = REGIME_IDEAS[k];
  if (I.born == null) return false;
  if (I.where === c.id) return true;
  // A nation already under a regime of the idea holds it.
  const later = eraOf(game).regimesLater;
  if (later[c.gov] === k) return true;
  if (D.reached) return D.reached(c);
  return ((c.currents && c.currents[D.current]) || 0) >= IDEA_BIRTH.REACH;
}

// The regime a nation's movement or plot asks for: the one it wants if it can have it, otherwise the nearest its
// time knows.
function regimeFor(game, c, gov) {
  let g = gov, n = 0;
  while (g && !regimeReached(game, c, g) && REGIME_STAND_IN[g] && n++ < 4) g = REGIME_STAND_IN[g];
  return g;
}

// Why a nation cannot turn to a regime yet, for the interface; null when it can.
function regimeNotYet(game, c, gov) {
  const k = regimeIdeaKey(game, gov);
  if (!k || regimeReached(game, c, gov)) return null;
  const I = game.ideas[k], D = REGIME_IDEAS[k];
  if (I.born == null) return `No one has yet thought of ${D.name}: ${D.why}.`;
  const home = game.countries[I.where];
  return `The idea of ${D.name}${home ? `, born in ${home.name},` : ''} has not reached us yet${D.current ? ': it travels along borders, trade and alliances, and with the example of the states that hold it' : ': it needs more university graduates here to carry it'}.`;
}

// Monthly, in a world that holds ideas back: where the conditions for an unborn idea have held for a year, it is
// born there. The nation where they have held longest goes first; no random draw.
function tickRegimeIdeas(game) {
  if (!game.ideas) return;
  for (const k in game.ideas) {
    const I = game.ideas[k], D = REGIME_IDEAS[k];
    if (I.born != null || !D) continue;
    let best = null;
    for (const c of game.countries) {
      if (!c.alive || !c.econ) { delete I.ripe[c.id]; continue; }
      if (D.test(c)) I.ripe[c.id] = (I.ripe[c.id] || 0) + TIME.STEP_MONTHS;
      else delete I.ripe[c.id];
      if (I.ripe[c.id] >= IDEA_BIRTH.MONTHS && (!best || I.ripe[c.id] > I.ripe[best.id])) best = c;
    }
    if (best) ideaBorn(game, k, best);
  }
}

function ideaBorn(game, k, c) {
  const I = game.ideas[k], D = REGIME_IDEAS[k];
  I.born = game.month; I.where = c.id; I.ripe = {};
  // The idea's first writings stir its own nation, and its neighbors a little.
  if (D.current) {
    c.ideaShock = c.ideaShock || {};
    c.ideaShock[D.current] = (c.ideaShock[D.current] || 0) + IDEA_BIRTH.HOME_SHOCK;
    for (const n of getNeighbors(game, c.id)) {
      const t = game.countries[n];
      if (!t.alive) continue;
      t.ideaShock = t.ideaShock || {};
      t.ideaShock[D.current] = (t.ideaShock[D.current] || 0) + IDEA_BIRTH.NEAR_SHOCK;
    }
  }
  logNews(game, `A new idea is born in ${c.name}: ${D.name}, ${D.born}.`, 'gov', [c.id]);
  if (typeof chronicle === 'function') chronicle(game, 'idea', [c.id], 0.5, { idea: k });
  if (game.player >= 0) toastPlayer(game, `A new idea is born in ${c.name}: ${D.name}.`, 'info');
}

// The first state of a new idea (changeGovernment).
function regimeIdeaFirst(game, c, gov) {
  const k = regimeIdeaKey(game, gov);
  if (!k) return;
  const I = game.ideas[k];
  if (I.first || I.born == null) return;
  I.first = { id: c.id, month: game.month, gov };
  logNews(game, `${c.name} becomes the first ${GOVS[gov].name.toLowerCase()} in history.`, 'gov', [c.id]);
}
