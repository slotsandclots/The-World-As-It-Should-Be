'use strict';
// The simulation: one tick = one month. Pure logic, no DOM, so it can be run
// headless (see tools/simtest.js).

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ADMIN_COST = 3; // % of GDP spent on running the state regardless of policy
const POLICY_LIMITS = {
  tax: { min: 0.05, max: 0.7, step: 0.01, label: 'Income tax', hint: 'On wages and profits. Revenue; high taxes slow growth and anger business and workers.' },
  taxProgression: { min: 0, max: 1, step: 0.05, label: 'Income tax progression', hint: 'Flat at 0%. Toward 100%, the poor pay up to half the rate and the rich up to 60% more.' },
  landTax: { min: 0, max: 0.4, step: 0.01, label: 'Land and property tax', hint: 'On landowners\' income and every owner\'s rents. Falls on the landed; angers business.' },
  excise: { min: 0, max: 0.3, step: 0.01, label: 'Excise on goods', hint: 'On what people buy. Easy to collect, hardest on the poor, who spend all they earn.' },
  military: { min: 0, max: 12, step: 0.1, label: 'Military', hint: 'Army size and military loyalty.' },
  welfare: { min: 0, max: 25, step: 0.1, label: 'Welfare and pensions', hint: 'Pensions first, then relief for the poor. Approval and worker loyalty.' },
  health: { min: 0, max: 10, step: 0.1, label: 'Healthcare', hint: 'Doctors and hospitals: fewer deaths and better living standards. Pays clerks as doctors and nurses.' },
  education: { min: 0, max: 10, step: 0.1, label: 'Education', hint: 'Growth and intelligentsia loyalty; makes the public more liberal.' },
  police: { min: 0, max: 8, step: 0.1, label: 'Police & security', hint: 'Suppresses unrest and props up stability, but erodes freedom.' },
  infrastructure: { min: 0, max: 10, step: 0.1, label: 'Infrastructure', hint: 'Productivity of every building, and business loyalty. Buys steel, timber and tools.' },
  publicWorks: { min: 0, max: 5, step: 0.1, label: 'Public works', hint: 'Roads, drains and dams built by hand: hires the jobless where they are, at nine-tenths of a laborer\'s pay. With nobody out of work it only bids up wages and prices.' },
  investment: { min: 0, max: 12, step: 0.1, label: 'State investment', hint: 'Funds state construction of new buildings (see Industry below).' },
  tariff: { min: 0, max: 0.5, step: 0.01, label: 'Tariffs', hint: 'Tax on imports: revenue and protection for local producers, but dearer goods and less trade.' },
};
// Lines set as a rate rather than a share of GDP, and the ones that raise revenue (4c, step 3: who pays the tax).
const RATE_KEYS = { tax: 1, tariff: 1, landTax: 1, excise: 1, taxProgression: 1 };
const REVENUE_KEYS = { tax: 1, tariff: 1, landTax: 1, excise: 1 };
const SPEND_KEYS = ['military', 'welfare', 'health', 'education', 'police', 'infrastructure', 'publicWorks', 'investment'];

// ------------------------------------------------------------------ helpers

function gameDate(game, m) {
  if (m === undefined) m = game.month;
  return MONTH_NAMES[m % 12] + ' ' + (game.startYear + Math.floor(m / 12));
}

function ideoDist(a, b) { return Math.hypot(a.econ - b.econ, a.auth - b.auth); }

function logNews(game, text, kind, ids) {
  // News carries its month and, on weekly steps, its week (0–3): the daily clock shows it then (main.js).
  const l = { m: game.month, text, kind: kind || 'info', ids: ids || [] };
  if (game.week != null) l.w = game.week;
  game.log.push(l);
  if (game.log.length > 600) game.log.shift();
}

function isPlayer(game, c) { return c.id === game.player; }

function notify(game, title, text, extra) { game.pending.push(Object.assign({ type: 'notice', title, text }, extra || {})); }
function toastPlayer(game, text, kind) { game.pending.push({ type: 'toast', text, kind: kind || 'info' }); }

function addMod(c, key, v, months, label) {
  c.mods.push({ key, v, months, label: label || key });
}
function sumMods(c) {
  const out = {};
  for (const m of c.mods) out[m.key] = (out[m.key] || 0) + m.v;
  return out;
}

// Apply a bundle of instant changes. money = fraction of annual GDP.
function adjust(c, fx) {
  for (const k in fx) {
    const v = fx[k];
    if (!v) continue;
    if (FACTIONS[k]) c.factions[k] = clamp(c.factions[k] + v, 0, 100);
    else if (k === 'money') c.treasury += v * (c.gdpNom || c.gdp);
    else if (k === 'econ' || k === 'auth') c.ideo[k] = clamp(c.ideo[k] + v, -1, 1);
    else if (k === 'pc') continue; // retired: political capital no longer exists
    else if (k in c) c[k] = clamp(c[k] + v, 0, 100);
  }
}

function weightedLoyalty(c, base) {
  let s = 0, w = 0;
  for (const f in base) { s += c.factions[f] * base[f]; w += base[f]; }
  return w ? s / w : 50;
}

function avgLoyalty(c) {
  let s = 0;
  for (const f of FACTION_KEYS) s += c.factions[f];
  return s / FACTION_KEYS.length;
}

function clampPolicy(p) {
  for (const k in POLICY_LIMITS) { if (p[k] == null || !Number.isFinite(p[k])) p[k] = k === 'health' ? 1.5 : (BASE_POLICY[k] != null ? BASE_POLICY[k] : POLICY_LIMITS[k].min); p[k] = clamp(p[k], POLICY_LIMITS[k].min, POLICY_LIMITS[k].max); }
}

function formalName(c) { return federalFormal(c, GOVS[c.gov].formal(c.name, c.provinceCount)); }

function leaderTitle(c) {
  if (c.gov === 'absMonarchy') return c.regency && c.monarch ? 'Regent' : c.leader.female ? 'Queen' : 'King';
  return GOVS[c.gov].title;
}
function leaderLine(c) { return `${leaderTitle(c)} ${c.leader.name}`; }

function rulingPartyObj(c) { return c.parties.find(p => p.id === c.rulingParty) || c.parties[0]; }

function relation(game, a, b) {
  if (a === b) return 100;
  const v = game.countries[a].relations[b];
  return v === undefined ? 0 : v;
}
function setRel(game, a, b, v) {
  v = clamp(v, -100, 100);
  game.countries[a].relations[b] = v;
  game.countries[b].relations[a] = v;
}
function addRel(game, a, b, dv) { setRel(game, a, b, relation(game, a, b) + dv); }

// ------------------------------------------------------------------ geography

function recomputeCountry(game, c) {
  let pop = 0, tiles = 0, n = 0;
  for (const p of game.world.provinces) {
    if (p.owner !== c.id) continue;
    pop += p.pop; tiles += p.tiles; n++;
  }
  c.pop = pop; c.tiles = tiles; c.provinceCount = n;
  c.gdp = Math.max(0.01, c.econ ? c.econ.gdpAnnual : yearlyOf(pop * 0.33 * c.tech) / 1e6); // real, billions per year
  c.gdpNom = c.gdp * ((c.econ && c.econ.pl) || 1); // in the national currency
  c.gdpPerCap = !Number.isFinite(pop) ? NaN : (pop > 0 ? c.gdp * 1e6 / pop : 0); // thousands of $
}

function refreshAll(game) {
  game.neighborCache = {};
  for (const c of game.countries) recomputeCountry(game, c);
}

function getNeighbors(game, id) {
  if (game.neighborCache[id]) return game.neighborCache[id];
  const set = new Set();
  const provs = game.world.provinces;
  for (const p of provs) {
    if (p.owner !== id) continue;
    for (const q of p.neighbors) {
      const o = provs[q].owner;
      if (o !== id && o >= 0) set.add(o);
    }
  }
  const arr = Array.from(set).filter(i => game.countries[i].alive);
  game.neighborCache[id] = arr;
  return arr;
}

function provincesOf(game, id) { return game.world.provinces.filter(p => p.owner === id); }

// ------------------------------------------------------------------ creation

function createGame(seed, opts) {
  opts = Object.assign({ countries: (WORLD_MODELS[opts && opts.model] || {}).countries || 14, difficulty: 'normal' }, opts || {});
  // The era the world starts in (eras.js): its year, governments, technologies, laws and societies.
  const era = eraByKey(opts.era);
  const world = generateWorld(seed, opts);
  const game = {
    seed: String(seed), opts, world, rng: makeRng(String(seed) + '|sim'), era: era.key,
    month: 0, startYear: era.startYear, countries: [], wars: [], log: [], player: -1,
    nextWarId: 1, truces: {}, pending: [], over: false, neighborCache: {}, mapDirty: true,
    lastEvents: [], stats: { regimeChanges: 0, wars: 0 }, nextCharId: 1,
  };
  // The year the game ends (eras.js endYear): the history book's final chapter, and the player may keep playing.
  // `end: 'none'` plays on without one.
  game.endYear = opts.end === 'none' ? null : (Number.isFinite(+opts.end) && +opts.end > era.startYear ? +opts.end : era.endYear || null);
  // Regimes whose ideas are not yet born in this era wait for them (ideas.js); a 1950 world has none.
  if (typeof ensureRegimeIdeas === 'function') ensureRegimeIdeas(game);
  world.countrySeeds.forEach((cs, i) => game.countries.push(initCountry(game, cs, i)));
  for (const p of world.provinces) p.core = p.owner; // starting land is core
  refreshAll(game);
  for (const c of game.countries) {
    c.army = armyTarget(c) * game.rng.range(0.85, 1.1);
    initCharacters(game, c);
    ensureMovements(c);
    // What every nation of the era knows, and a few technologies more for the developed ones.
    const R = ensureResearch(c);
    for (const id of era.tech.known) if (TECHS[id] && !R.done.includes(id)) R.done.push(id);
    const lead = era.tech.lead.find(s => c.tech > s[0]);
    const n = lead ? lead[1] : 0;
    // An era may name which technologies its leaders can hold (1900: none from after its time).
    const from = era.tech.leadFrom;
    for (let i = 0; i < n; i++) { const opts = TECH_KEYS.filter(id => techAvailable(c, id) && (!from || from.includes(id))); if (opts.length) R.done.push(game.rng.pick(opts)); }
  }
  initEconomy(game);
  refreshAll(game);
  for (const c of game.countries) {
    c.treasury = c.gdp * game.rng.range(era.society.treasury[0], era.society.treasury[1]);
    c.budget = projectBudget(c);
  }
  initRelations(game);
  if (typeof ensureHouses === 'function') ensureHouses(game);
  if (typeof ensureFirms === 'function') ensureFirms(game);
  if (typeof foundHouseholds === 'function') foundHouseholds(game);
  logNews(game, `The world enters a new era. ${game.countries.length} nations vie for their place in history.`, 'info');
  return game;
}

// Native states (ROADMAP 14f, step 1): small nations on unclaimed land, ruled by chiefs, sultans or kings
// (an absolute monarchy), poor in technology and with little administration. Full nations under the same rules.
const NATIVE_START = { GOV: 'absMonarchy', TECH: [0.12, 0.3], CORRUPTION: 10 };

function initCountry(game, cs, id) {
  const rng = game.rng;
  // The era's governments and societies (eras.js).
  const era = eraOf(game), S = era.society;
  // A real country takes the form it had at the era's start, where the era names it (eras.js, nations); the draw is
  // made either way, so every world draws the same numbers.
  const drawn = cs.native ? NATIVE_START.GOV : rng.weighted(GOV_ORDER, k => era.govWeights[k] || 0);
  const real = !cs.native && typeof eraNationOf === 'function' ? eraNationOf(era, cs.iso) : null;
  const gov = real && GOVS[real.gov] ? real.gov : drawn;
  const g = GOVS[gov];
  const c = {
    id, name: cs.name, adj: cs.adj, color: cs.color, rgb: cs.rgb, capital: cs.capital, alive: true,
    gov, prevGov: null, monthsInRegime: rng.int(S.regimeAge[0], S.regimeAge[1]),
    ideo: { econ: clamp(g.econ * 0.55 + rng.normal() * 0.25, -1, 1), auth: clamp(g.auth * 0.5 + rng.normal() * 0.25, -1, 1) },
    tech: Math.exp(rng.range(Math.log(S.techLevel[0]), Math.log(S.techLevel[1]))), gdpPerCap: 0, growthAvg: 0.0015, lastGrowth: 0.0015, econ: null,
    pop: 0, gdp: 0, tiles: 0, provinceCount: 0, treasury: 0, army: 0, budget: null,
    policy: defaultPolicy(gov),
    approval: rng.range(S.approval[0], S.approval[1]), stability: rng.range(S.stability[0], S.stability[1]), unrest: rng.range(S.unrest[0], S.unrest[1]),
    freedom: clamp(g.freedom + rng.range(-8, 8), 0, 100), corruption: clamp(g.corruption + rng.range(-8, 8), 0, 100),
    legitimacy: g.legitimacy,
    factions: {}, parties: [], rulingParty: null, leader: null, dynasty: null,
    nextElection: null, emergency: false, flags: {}, mods: [],
    relations: {}, allies: [], trade: [], warExhaustion: 0, warMomentum: 0,
    hist: { approval: [], stability: [], gdp: [] }, lastElection: null, termsWon: 0,
  };
  // A nation outside the 1950 era carries its era, so that what holds only the nation finds it (eraOf).
  if (era.key !== LEGACY_ERA) c.era = era.key;
  if (cs.native) {
    c.native = true;
    c.tech = rng.range(NATIVE_START.TECH[0], NATIVE_START.TECH[1]);
    c.corruption = clamp(c.corruption + NATIVE_START.CORRUPTION, 0, 100);
  }
  // The laws that set a real country apart from its form of government (eras.js, nations).
  if (real && real.laws && real.gov === gov) c.laws = Object.assign(presetLaws(gov, c), real.laws);
  for (const f of FACTION_KEYS) c.factions[f] = clamp(rng.range(40, 62) + (g.base[f] ? 8 : 0), 0, 100);
  c.parties = makeParties(game, c);
  c.rulingParty = topPollParty(c);
  c.leader = makeLeader(game, c);
  if (gov === 'absMonarchy') c.dynasty = c.leader.last;
  if (g.elections) c.nextElection = rng.int(3, g.term);
  return c;
}

function initRelations(game) {
  const cs = game.countries;
  for (let i = 0; i < cs.length; i++) {
    for (let j = i + 1; j < cs.length; j++) {
      setRel(game, i, j, relationTarget(game, cs[i], cs[j]) + game.rng.normal() * 15);
    }
  }
}

function singlePartyName(c) {
  const g = GOVS[c.gov];
  if (c.gov === 'communist') return `Communist Party of ${c.name}`;
  if (c.gov === 'fascist') return `${c.adj} National Unity Movement`;
  if (c.gov === 'technocracy') return `${c.adj} Directorate of Planning`;
  if (c.gov === 'corporateState') return `${c.adj} Syndicate Board`;
  return g.partyName.replace(/^the /, '').replace(/^./, s => s.toUpperCase());
}

function makeParties(game, c) {
  const g = GOVS[c.gov];
  const rng = game.rng;
  if (g.party === 'single') {
    return [{ id: 'state', name: singlePartyName(c), econ: g.econ, auth: g.auth, color: g.color, boost: 0 }];
  }
  const always = PARTY_TEMPLATES.filter(t => t.key === 'socdem' || t.key === 'cons');
  // Parties whose time has not come in the nation's era are left out (eras.js, partiesLater).
  const later = eraOf(c).partiesLater;
  const rest = rng.shuffle(PARTY_TEMPLATES.filter(t => t.key !== 'socdem' && t.key !== 'cons' && !(later && later.includes(t.key)) && (t.key !== 'roy' || c.gov === 'constMonarchy' || rng.chance(0.3))));
  const chosen = always.concat(rest.slice(0, rng.int(2, 4)));
  return chosen.map(t => ({
    id: t.key,
    name: rng.chance(0.35) ? `${c.adj} ${t.name}` : t.name,
    econ: clamp(t.econ + rng.normal() * 0.08, -1, 1),
    auth: clamp(t.auth + rng.normal() * 0.08, -1, 1),
    color: t.color, boost: 0,
  }));
}

// ------------------------------------------------------------------ economy & military

function armyTarget(c) {
  // The men the state can call up: in each province as far as it holds the registers there (control,
  // control.js, step 2), so unintegrated, autonomous, remote or restless land sends fewer. Before control
  // is first worked out (a new nation), unintegrated and autonomous land sends half.
  const men = c._draftShare != null ? c.pop * c._draftShare : c.pop * (1 - (c.nonCoreShare || 0) * 0.5) * (1 - (c.autonomousShare || 0) * 0.5);
  return men * c.policy.military * 0.004 * GOVS[c.gov].milMult * (1 + lawFx(c).army) * (c.mobilized ? 1.6 : 1);
}

// Where the army's men come from, for the interface (read-only): serving, wanted, and the pools recruits
// are drawn from (the province's jobless, the peasants, and under mobilization working laborers and workers).
function armyManpower(game, c) {
  const E = c.econ || {}, N = E.N || {};
  let jobless = 0;
  if (typeof joblessOf === 'function') for (const p of game.world.provinces) if (p.owner === c.id && p.pops) jobless += joblessOf(p, 'laborers') + joblessOf(p, 'workers');
  return { serving: N.soldiers || 0, army: c.army, want: c.armyWant != null ? c.armyWant : armyTarget(c), jobless, peasants: N.peasants || 0,
    workforce: (N.laborers || 0) + (N.workers || 0), mobilized: !!c.mobilized };
}

// Men who join the army at once (an event folds militias into the regiments, a bequest raises barracks, new
// ships need crews): they come out of the provinces' people, the jobless laborers and workers first and then the
// peasants, as the recruiting in economy.js takes them, and the army grows only by the men who were found.
// No province gives more than a twentieth of its peasants. Returns the men enlisted.
function enlistMen(game, c, n) {
  if (!(n > 0) || !c || !c.alive) return 0;
  const ps = game.world.provinces.filter(p => p.owner === c.id && p.pops);
  const N = c.econ && c.econ.N;
  const idle = (p, t) => typeof joblessOf === 'function' ? joblessOf(p, t) : 0;
  // Each pool: the men a province can give from each class. The jobless first, shared out by how many each
  // province has, then the peasants the same way.
  const pools = [p => ({ laborers: idle(p, 'laborers'), workers: idle(p, 'workers') }), p => ({ peasants: p.pops.peasants * 0.05 })];
  let left = n;
  for (const pool of pools) {
    if (left <= 0) break;
    const avail = ps.map(pool), total = avail.reduce((s, a) => s + Object.values(a).reduce((x, y) => x + y, 0), 0);
    if (!(total > 0)) continue;
    const share = Math.min(1, left / total);
    ps.forEach((p, i) => {
      for (const t in avail[i]) {
        const k = Math.min(avail[i][t] * share, p.pops[t]);
        if (!(k > 0)) continue;
        p.pops[t] -= k; p.pops.soldiers += k; left -= k;
        if (N) { N[t] -= k; N.soldiers = (N.soldiers || 0) + k; }
      }
    });
  }
  const got = n - Math.max(0, left);
  c.army += got;
  return got;
}

// The Army row's explanation: the men serving against those wanted, and where recruits come from.
function manpowerTip(game, c) {
  const M = armyManpower(game, c);
  const short = M.want - M.army, toRecruit = M.want - M.serving;
  return `${fmtPopPlain(M.army)} men in the army and ${fmtPopPlain(M.serving)} enlisted; the state wants ${fmtPopPlain(M.want)} (the military budget, our population, the laws${M.mobilized ? ', and the mobilization' : ''}).` +
    (c._draftShare != null && c._draftShare < 0.97 ? ` We can call up ${Math.round(c._draftShare * 100)}% of our men: where we hold a province weakly (see Control), fewer are on the registers and more evade the call.` : '') +
    (short > M.want * 0.03 ? ` The army reaches that strength over months, as recruits join and are trained${toRecruit > M.want * 0.03 ? `: ${fmtPopPlain(toRecruit)} are still to be found` : ''}.` : '') +
    `\nRecruits come first from the jobless laborers and workers (${fmtPopPlain(M.jobless)} now), then from the peasants` +
    (M.mobilized ? `, and under mobilization from working laborers and workers too: fewer hands in the fields, mines and factories.` : '. Under mobilization they are called up from the workforce too.') +
    ` The fallen leave the people for good.`;
}

// An army's strength: the men actually serving at home, by what they hold (arsenal.js: the share of them
// with a rifle, their ammunition, the guns behind them), their nation's technology, command and morale.
function strength(c) {
  const arms = armsFactor(c);
  const tech = c.econ ? c.econ.tech : c.tech;
  const gen = c.generals ? bestGeneral(c) : null;
  const command = (1 + (gen ? (gen.skills.mil - 5) * 0.03 : 0)) * (1 + (c.leader && c.leader.skills ? (c.leader.skills.mil - 5) * 0.01 : 0)) * (1 + (c.cabinet ? cabinetFx(c).strength : 0)) * (1 + techSum(c, 'strength')) * (c.coupProofMonths > 0 ? 0.92 : 1);
  // Only the men at home: those on expeditions and in colonial garrisons (colonize.js), those sent on a
  // deportation, expulsion or massacre (removal.js) and those enforcing a state of emergency or standing
  // around a marked general's barracks (crackdown.js) are away.
  const men = Math.max(0, (typeof colonialMen === 'function' && c.colonies ? c.army - colonialMen(c) : c.army) - (typeof removalDetached === 'function' ? removalDetached(c) : 0) - (typeof crackdownDetached === 'function' ? crackdownDetached(c) : 0));
  return (1 + (c.aiArmyBonus || 0)) * command * men / 1000 * (0.6 + 0.4 * Math.sqrt(tech)) * arms * (0.7 + 0.3 * c.stability / 100) * (0.75 + 0.5 * c.factions.military / 100);
}

function projectBudget(c) {
  const p = c.policy;
  const E = c.econ;
  // The tax base, tariffs and state profits are monthly rates (economy.js); the budget books this step's share.
  const taxBase = E ? E.taxBase : monthlyOf(c.gdp);
  const pl = (E && E.pl) || 1;
  // Who pays the tax (4c, step 3): the income tax on wages and profits (by stratum, with its progression),
  // the land and property tax, and the excise on what people buy (economy.js).
  const incBase = E && E.taxByM && Math.abs((p.taxProgression || 0) - (E.taxProgUsed || 0)) > 1e-12
    ? E.taxByM.lower * paidTaxMult('lower', p) + E.taxByM.middle * paidTaxMult('middle', p) + E.taxByM.upper * paidTaxMult('upper', p) : taxBase;
  const incomeTax = perStep(pl * incBase) * p.tax * (1 - c.corruption / 250) * (1 + (c.cabinet ? cabinetFx(c).taxEff : 0) + techSum(c, 'taxEff'));
  const taxEff = (1 - c.corruption / 250) * (1 + (c.cabinet ? cabinetFx(c).taxEff : 0) + techSum(c, 'taxEff'));
  const landTaxRev = E && E.landBase ? perStep(pl * E.landBase) * (p.landTax || 0) * taxEff : 0;
  const exciseRev = E && E.exciseBase ? perStep(pl * E.exciseBase) * (p.excise || 0) * taxEff : 0;
  const taxes = incomeTax + landTaxRev + exciseRev;
  const tariffs = E ? perStep(E.tariffRev) * pl : 0;
  const stateProfit = E ? perStep(E.stateProfit) * pl : 0;
  const revenue = taxes + tariffs + stateProfit;
  const spendPct = ADMIN_COST + SPEND_KEYS.reduce((s, k) => s + (p[k] || 0), 0);
  const gN = c.gdpNom || c.gdp;
  // Unemployment benefits are paid on top of the budget, as a share of output (economy.js).
  const ui = E && E.uiShare ? perYear(gN * E.uiShare) : 0;
  const uiContrib = E && E.uiAvg ? perYear(gN * E.uiAvg) : 0;
  const subsidies = E && E.subsidyCost ? perStep(E.subsidyCost) * pl : 0;
  // The state can only spend what it can fund (fiscal.js): in a debt crisis, payFrac < 1.
  const payFrac = c.debt && c.debt.payFrac != null ? c.debt.payFrac : 1;
  // The arms money the arsenal did not need, or the market could not deliver, is not spent (arsenal.js).
  const armsUnspent = E && E.armsUnspent ? perStep(E.armsUnspent) * pl : 0;
  const spend = perYear(gN * spendPct / 100) * payFrac + ui + subsidies - armsUnspent;
  // Interest is paid to whoever holds the debt, at the yield lenders demand.
  const interest = c.treasury < 0 ? debtInterest(c) : 0;
  return { revenue, taxes, incomeTax, landTaxRev, exciseRev, tariffs, stateProfit, spend, ui, subsidies, armsUnspent, interest, uiContrib, payFrac, net: revenue + uiContrib - spend - interest, spendPct };
}

// The interest groups' loyalty targets (each group's loyalty drifts toward its target
// every month, tickCountry): from the policy, the regime, the economy, how the group's
// own people live, its demands, its radical wing, and the leader, cabinet, laws and
// modifiers. Pure: it changes nothing, so the interface can ask what a different
// policy would do (winners.js, policyWinners).
// policy: the policy to judge (the nation's own by default); fx (optional): the leader's,
// modifiers', cabinet's and laws' effects as tickCountry computed them this month.
function interestTargets(game, c, policy, fx) {
  const g = GOVS[c.gov], p = policy || c.policy, E = c.econ;
  const T = fx ? fx.T : traitFx(c.leader), M = fx ? fx.M : sumMods(c);
  const CF = fx ? fx.CF : cabinetFx(c), LF = fx ? fx.LF : lawFx(c);
  const atWar = fx ? fx.atWar : isAtWar(game, c.id);
  const growthA = yearlyOf(c.growthAvg) * 100; // annualized %
  const workersTech = fx && fx.workersTech != null ? fx.workersTech : techSum(c, 'workers');
  const banCount = E && E.exportBans ? banSlots(E.exportBans) : 0;
  const subCount = E && E.subsidies && (typeof econModelOf !== 'function' || econModelOf(c).canSubsidize) ? Object.keys(E.subsidies).filter(k => E.subsidies[k]).length : 0;
  const CL = typeof churchLoyalty === 'function' ? churchLoyalty(c) : { purse: 0, schools: c.flags.clericalSchools ? 10 : 0, intel: c.flags.clericalSchools ? -6 : 0 };
  const ft = {
    military: 32 + p.military * 4.5 * Math.max(0, 1 + (CF.officers || 0)) + (g.base.military ? 10 : 0) + (atWar ? (c.warMomentum > 0 ? 8 : c.warMomentum < 0 ? -10 : 0) : 0),
    workers: 48 + workersTech - (c.sezCount || 0) * 3 + subCount * 2 + (p.welfare + (p.health || 0) + (p.publicWorks || 0) - 8) * 1.5 - (taxFelt(p, 'lower') - 0.25) * 40 - g.econ * 12 - Math.max(0, p.police - 3) * 3 + growthA + (E.strataSol.lower - 35) * 0.4 - E.unemployment * 40 - pensionShortOf(c, p) * SOCIAL.SHORT_LOYALTY - socialShortOf(c, 'health', p) * SCHOOLS_HEALTH.SHORT.health.loyalty,
    business: 46 + g.econ * 12 - banCount * 2 - (taxFelt(p, 'upper') - 0.25) * 80 + (p.infrastructure - 3) * 2 - c.corruption * 0.1 + growthA * 2 + (E.strataSol.upper - 75) * 0.3 - p.tariff * 10,
    // The church's purse and its share of the schools (faith.js).
    clergy: 48 + g.clergyBonus - (c.freedom - 50) * 0.12 + c.ideo.auth * 10 + CL.purse + CL.schools,
    intelligentsia: 28 + CL.intel + c.freedom * 0.35 + (p.education - 4) * 3 - p.police * 2.5 - (c.emergency ? 15 : 0) + (E.strataSol.middle - 65) * 0.2 - socialShortOf(c, 'education', p) * SCHOOLS_HEALTH.SHORT.education.loyalty,
  };
  // The taxes its shopkeepers, professionals and clerks pay, by their share of the group (middleclass.js).
  if (typeof svcTaxPull === 'function') ft.intelligentsia += svcTaxPull(c, p, 'intelligentsia');
  // Minorities judge the state by their grievances (peoples.js).
  ft.minorities = 52 - (c._grievance || 0) * 250 - Math.max(0, 40 - (E.strataSol.lower || 40)) * 0.3;
  // Interest groups also judge the state by how their own people live, and by whether their demands are met.
  ft.military += ((E.solType && E.solType.soldiers) || 40) * 0.15 - 6;
  // The myth of the stab in the back turns the officers against the civilians who signed the peace (revanchism.js).
  const myth = fx && fx.myth != null ? fx.myth : (typeof mythOnArmy === 'function' ? mythOnArmy(c) : 0);
  ft.military += myth;
  ft.clergy += ((E.solType && E.solType.clergy) || 50) * 0.12 - 6;
  // A consort of another faith beside the crowned head (matches.js).
  if (typeof consortFaithLoyalty === 'function') ft.clergy += consortFaithLoyalty(game, c);
  // Economic pain the living standards do not show: savings eaten by inflation, wages behind prices,
  // debts weighing more as prices fall, the currency's swings, a credit bust (pain.js).
  const pain = fx && 'pain' in fx ? fx.pain : (typeof economicPain === 'function' ? economicPain(c) : null);
  if (pain) for (const f of FACTION_KEYS) ft[f] += pain.total[f];
  let unmet;
  if (fx && fx.unmet && fx.rad) {
    unmet = fx.unmet;
    for (const f of FACTION_KEYS) ft[f] += unmet[f] - fx.rad[f];
  } else {
    unmet = {};
    for (const f of FACTION_KEYS) { const d = interestDemand(c, f); unmet[f] = d ? -Math.min(6, lawPreference(c, d.cat, d.opt, f) * 0.35) : 0; ft[f] += unmet[f] - radicalWingPressure(c, f); }
  }
  const target = {};
  for (const f of FACTION_KEYS) target[f] = clamp(ft[f] + (T[f] || 0) + (M[f] || 0) + (CF.factions[f] || 0) + (f === 'military' ? CF.military : 0) + LF[f], 0, 100);
  return { ft, unmet, target, pain };
}

function tickCountry(game, c) {
  const g = GOVS[c.gov], p = c.policy, rng = game.rng;
  const T = traitFx(c.leader);
  const M = sumMods(c);
  const L = c.leader.skills;
  const CF = cabinetFx(c);
  const LF = lawFx(c);
  const atWar = isAtWar(game, c.id);
  const debtRatio = Math.max(0, -c.treasury) / Math.max(1e-6, c.gdpNom || c.gdp);

  // --- Economy. Production, markets and pops run in tickEconomy (economy.js);
  // here technology advances and growth is measured.
  const E = c.econ;
  let techG = 0.0013 + (L.admin - 5) * 0.00004 + (p.education - 4) * 0.00012 + c.trade.length * 0.00005 + Math.max(0, 1.5 - E.tech) * 0.0002
    - c.corruption * 0.000006 + (T.growth || 0) + (M.growth || 0) + LF.growth + rng.normal() * 0.0004;
  if (debtRatio > 0.8) techG -= (debtRatio - 0.8) * 0.002;
  E.tech = Math.max(0.1, E.tech * (1 + techG));
  // Money and credit run every week, on their own (the 'money' system below).
  // The month's bad loans close their firms now (credit.js).
  if (E.bkPending > 0) { bankruptcies(game, c, E.bkPending); E.bkPending = 0; }
  c.gdpNom = c.gdp * E.pl;
  const gr = (E.gdpRealM && E.prevGdpRealM ? E.gdpRealM / E.prevGdpRealM : E.gdpM / E.prevGdpM) - 1;
  c.lastGrowth = gr;
  c.growthAvg = c.growthAvg * 0.92 + clamp(gr, -0.05, 0.05) * 0.08;
  recomputeCountry(game, c);

  // --- Budget
  ensureDebt(c);
  c.budget = projectBudget(c);
  payInterest(game, c, c.budget.interest);
  c.treasury += c.budget.net;
  // What the state paid abroad last month for the nation's foreign debts (payments.js).
  if (typeof chargeTreasuryAbroad === 'function') chargeTreasuryAbroad(c);
  financeBudget(game, c);
  if ((debtTotal(c.debt) - (c.debt.arrears || 0)) / Math.max(1e-6, c.gdpNom || c.gdp) > 1.5) sovereignDefault(game, c);

  // --- Public opinion drifts
  let de = rng.normal() * 0.004, da = rng.normal() * 0.004;
  if (p.tax > 0.4) de += 0.0015;
  if (p.welfare < 5) de -= 0.0015;
  if (c.growthAvg < 0) { de += Math.sign(c.ideo.econ || 1) * 0.002; da += 0.002; }
  da -= (c.freedom - 50) * 0.00003;
  if (atWar) da += 0.0015;
  da -= (p.education - 4) * 0.0003;
  if (M.propaganda) { de += (g.econ - c.ideo.econ) * 0.02; da += (g.auth - c.ideo.auth) * 0.02; }
  // The public's views follow the classes that make it up (see economy.js).
  de += (E.popIdeo.econ - c.ideo.econ) * 0.012; da += (E.popIdeo.auth - c.ideo.auth) * 0.012;
  c.ideo.econ = clamp(c.ideo.econ + de, -1, 1);
  c.ideo.auth = clamp(c.ideo.auth + da, -1, 1);

  // --- Freedom & corruption
  const freeT = clamp(g.freedom - p.police * 4 + (c.emergency ? -25 : 0) + (M.freedom || 0) + LF.freedom, 0, 100);
  c.freedom += (freeT - c.freedom) * 0.08;
  const corrT = clamp(g.corruption + techSum(c, 'corruption') + (T.corruption || 0) - (L.admin - 5) * 1.5 + CF.corruption + (50 - c.freedom) * 0.15 + (M.corruption || 0) + LF.corruption, 0, 100);
  c.corruption += (corrT - c.corruption) * 0.02;

  // --- Factions: each interest group's loyalty drifts toward its target (interestTargets).
  const growthA = yearlyOf(c.growthAvg) * 100; // annualized %
  if (c.factions.minorities == null) c.factions.minorities = 50;
  const IT = interestTargets(game, c, p, { T, M, CF, LF, atWar });
  c._unmet = IT.unmet;
  c._pain = IT.pain;
  if (IT.pain && typeof painNews === 'function') painNews(game, c, IT.pain);
  for (const f of FACTION_KEYS) c.factions[f] += (IT.target[f] - c.factions[f]) * 0.07;

  // --- Unrest. Each target is a sum of labelled parts, kept in c._why so the
  // interface can explain every number.
  // Where the state does not hold its provinces (control.js, step 3: distance, an administration spread
  // thin, a people who do not belong, a separatist movement), nobody governs that share of the people: it is
  // a cause of unrest here and of unsteadiness below, in place of the old nation-wide terms for unintegrated
  // conquests and separatism.
  const mismatch = ideoDist(c.ideo, g);
  const unParts = [
    ['Low approval', Math.max(0, 55 - c.approval) * 1.4], ['Public opinion vs. the regime', mismatch * 14], ['War exhaustion', c.warExhaustion * 0.2],
    ['Recession', Math.max(0, -growthA) * 2], ['Unemployment', E.unemployment * 40], ['Poverty of the lower classes', Math.max(0, 30 - E.strataSol.lower) * 0.5],
    ['Cabinet', CF.unrest], ['Dissidents', dissidentPressure(c)], ['Political movements', movementPressure(c)], ['Occupied land', occupiedShare(game, c) * 45],
    [UNHELD_LABEL, (c._unheld || 0) * CONTROL.DISORDER], ['Special economic zones', (c.sezCount || 0) * 1.5], ['Minority grievances', (c._grievance || 0) * 30], ['Slums', (c.slumShare || 0) * 40], ['Laws', LF.unrest], ['Temporary effects', M.unrest || 0],
  ];
  let unrestT = sumParts(unParts);
  // The interior minister decides how far the police budget goes (cabinetFx, characters.js).
  // The police reach only as far as the state holds each province (control, control.js, step 2): the
  // repression felt nation-wide is theirs where they reach, by the people there.
  const repressFull = clamp(p.police / 5 * repressionOf(c) * 0.5 * Math.max(0, 1 + CF.order), 0, 0.75);
  const bite = c._bite != null ? c._bite : 1, repress = repressFull * bite;
  if (repress > 0) unParts.push([`Repression (−${Math.round(repress * 100)}%: ${repressionParts(c).filter(x => x[1] > 0).map(x => x[0].toLowerCase()).join(', ')}${CF.order ? `, interior minister ${CF.order > 0 ? '+' : '−'}${Math.round(Math.abs(CF.order) * 100)}%` : ''}${bite < 0.995 ? `, reaching ${Math.round(bite * 100)}% of the people` : ''})`, -unrestT * repress]);
  unrestT *= 1 - repress;
  c.unrest += (clamp(unrestT, 0, 100) - c.unrest) * 0.12;
  // Where it comes from: the same parts spread over the provinces by where their causes lie (balance.js);
  // the police hold each down as far as they reach there.
  if (typeof tickProvinceUnrest === 'function') tickProvinceUnrest(game, c, unParts, q => 1 - repressFull * (typeof provBite === 'function' ? provBite(q) : 1), 0.12);

  // --- Approval
  const apParts = [
    ['Baseline', 50], ['Economic growth', clamp(growthA * 2, -15, 10)], ['Welfare and healthcare spending', (p.welfare + (p.health || 0) - 8) * 0.6], ['Education spending', (p.education - 4) * 0.5],
    ['Infrastructure spending', (p.infrastructure - 3) * 0.4], ['Taxes', -(taxFelt(p, 'middle') - 0.25) * 60], ['Corruption', -c.corruption * 0.12], ['War exhaustion', -c.warExhaustion * 0.25],
    ['Public opinion vs. the regime', -mismatch * 8], ['Leader\'s traits', T.approval || 0], ['Temporary effects', M.approval || 0], ['National debt', -Math.max(0, debtRatio - 0.6) * 15],
    ['Contentment of the people', E.contentment * 0.5], ['Unemployment', -E.unemployment * 50], ['Leader\'s charisma', (L.cha - 5) * 0.8], ['Cabinet', CF.approval], ['Laws', LF.approval], ['The press', pressApproval(c)], ['Mobilization', c.mobilized ? -3 : 0], ['Technology', techSum(c, 'approval')],
    ['Pensions owed, unpaid', -pensionShortOf(c, p) * SOCIAL.SHORT_APPROVAL],
    ['Health care promised, unfunded', -socialShortOf(c, 'health', p) * SCHOOLS_HEALTH.SHORT.health.approval], ['Schools promised, unfunded', -socialShortOf(c, 'education', p) * SCHOOLS_HEALTH.SHORT.education.approval],
  ];
  const apT = sumParts(apParts);
  c.approval = clamp(c.approval + (clamp(apT, 0, 100) - c.approval) * 0.1 + rng.normal() * 0.6, 0, 100);

  // --- Legitimacy
  // Autocracies grow stale: legitimacy erodes the longer a regime rules without renewal.
  // Technocracies are judged by performance instead of tenure fatigue.
  const fatigue = g.elections === 'free' || c.gov === 'technocracy' ? 0 : Math.min(18, Math.max(0, c.monthsInRegime - 96) / 20);
  const regLeg = typeof regimeLegitimacyParts === 'function' ? regimeLegitimacyParts(game, c) : { total: 0, parts: [] };
  const legParts = [
    ['Regime baseline', g.legitimacy], ['Laws', LF.legitimacy || 0],
    ['State of emergency', c.emergency ? -20 : 0], ['Temporary effects', M.legitimacy || 0],
    ['Regime fatigue', -fatigue],
    ['Stab-in-the-back myth', typeof mythOnLegitimacy === 'function' ? mythOnLegitimacy(c) : 0],
    ...regLeg.parts,
  ];
  const legT = sumParts(legParts);
  c.legitimacy += (clamp(legT, 0, 100) - c.legitimacy) * 0.02;

  // --- Stability
  const aw = g.approvalWeight;
  const baseLoy = weightedLoyalty(c, g.base);
  // The four meters: legitimacy, support, unrest, and stability derived from them.
  const clout = cloutLoyalty(c);
  c.support = clamp((0.38 * (aw * c.approval + (1 - aw) * baseLoy) + 0.2 * clout) / 0.58, 0, 100);
  const stParts = [
    ['Baseline', 8], [`Support: public approval (weight ${Math.round(aw * 100)}%)`, 0.38 * aw * c.approval], [`Support: the power base (weight ${Math.round((1 - aw) * 100)}%)`, 0.38 * (1 - aw) * baseLoy],
    ['Support: interest groups, by clout', 0.2 * clout], ['Legitimacy', 0.25 * c.legitimacy], ['Unrest', -0.4 * c.unrest], [bite < 0.995 ? `Police (reaching ${Math.round(bite * 100)}% of the people)` : 'Police', p.police * 1.2 * repressionOf(c) * bite],
    ['War exhaustion', -c.warExhaustion * 0.1], ['Leader\'s traits', T.stability || 0], ['Cabinet', CF.stability], ['Laws', LF.stability], ['Temporary effects', M.stability || 0], [UNHELD_LABEL, -(c._unheld || 0) * CONTROL.UNSTEADY],
  ];
  const stT = sumParts(stParts);
  c.stability = clamp(c.stability + (clamp(stT, 0, 100) - c.stability) * 0.08 + rng.normal() * 1.1, 0, 100);
  c._why = { support: { target: c.support, parts: [[`Public approval (×${(0.38 * aw / 0.58).toFixed(2)})`, 0.38 * aw * c.approval / 0.58], [`Power base loyalty (×${(0.38 * (1 - aw) / 0.58).toFixed(2)})`, 0.38 * (1 - aw) * baseLoy / 0.58], ['Interest groups by clout (×0.34)', 0.2 * clout / 0.58]], rate: 1 }, approval: { target: apT, parts: apParts, rate: 0.1 }, legitimacy: { target: legT, parts: legParts, rate: 0.02 }, stability: { target: stT, parts: stParts, rate: 0.08 }, unrest: { target: unrestT, parts: unParts, rate: 0.12 } };

  // --- Military
  // Manpower from the pops (Order item 15): the army is the men who have actually joined. armyTarget is
  // how many soldiers the state wants; the economy recruits them from the provinces (economy.js: the
  // jobless first, then the peasants, and under mobilization working laborers and workers too), and the
  // army follows the soldiers really serving, so a build-up is only as fast as the men come in.
  c.armyWant = armyTarget(c);
  let men = c.econ && c.econ.N && c.econ.N.soldiers > 0 ? c.econ.N.soldiers : c.army;
  // Soldiers the state sent home this month (standing down after a war, a budget cut, a new regime; economy.js)
  // are out of the army at once: it loses them as far as it counted them, and does not go on carrying men who
  // are back on the land.
  const sent = (c.econ && c.econ.discharged) || 0;
  if (sent > 0 && men > sent) { c.army = Math.max(Math.min(c.army, men - sent), c.army - sent); men -= sent; }
  // The army grows toward what the state wants at the pace it always has, while recruits enlist at the same pace
  // (economy.js, JOBLESS.RECRUIT); where the men are not there (too few peasants, no call-up) it cannot outgrow
  // them, and an army larger than its enlisted men (a split in a civil war, foreign volunteers) dwindles to them.
  const grown = c.army + (c.armyWant - c.army) * smooth(0.06);
  c.army = c.army <= men ? Math.min(grown, men) : Math.min(grown, c.army + (men - c.army) * smooth(0.3));
  c.warMomentum *= decay(0.7);
  // Peace eases war-weariness: quickly after a war won or drawn, slowly for a
  // nation that signed a losing peace in the last five years.
  if (!atWar) c.warExhaustion = Math.max(0, c.warExhaustion - perStep(c.wound && c.wound.since >= 0 && game.month - c.wound.since < 60 ? 2 : 4));
  if (c.bled) c.bled = c.bled > 1e-5 ? c.bled * decay(0.996) : 0; // the generation that fought passes on

  // --- Bookkeeping
  for (const m of c.mods) m.months = countdown(m.months);
  c.mods = c.mods.filter(m => m.months > 0);
  for (const pt of c.parties) pt.boost *= 0.93;
  c.monthsInRegime++;
}

function sumParts(parts) { let t = 0; for (const x of parts) t += x[1]; return t; }

function sovereignDefault(game, c) {
  // Debts past any hope of repayment: the holders take the loss (fiscal.js).
  defaultOnDebt(game, c, 0.45);
  if (isPlayer(game, c)) notify(game, 'Sovereign Default', 'Our debts have become unpayable and the state has defaulted. Creditors have written down part of the debt, but the economy will suffer for a year and business is furious.');
}

// ------------------------------------------------------------------ elections

function computePolls(c) {
  const vIdeo = typeof voterIdeo === 'function' ? voterIdeo(null, c) : c.ideo;
  const raw = c.parties.map(p => {
    const d2 = (p.econ - vIdeo.econ) ** 2 + (p.auth - vIdeo.auth) ** 2;
    let s = Math.exp(-d2 / 0.3) + 0.04;
    if (p.id === c.rulingParty) s *= clamp(0.4 + c.approval / 60, 0.5, 1.8);
    const face = p.id === c.rulingParty ? c.leader : p.leader;
    if (face && face.skills) s *= 1 + (face.skills.cha - 5) * 0.04;
    s *= 1 + p.boost;
    // A mass nationalist movement brings votes to the nationalist party, and a famous demagogue more (revanchism.js).
    if (p.id === 'nat' && c.movements && c.movements.nationalist) s *= (1 + c.movements.nationalist.support / 15) * (face && face.demagogue ? 1 + (face.renown || 0) / 100 : 1);
    return Math.max(0.001, s);
  });
  const tot = raw.reduce((a, b) => a + b, 0);
  return raw.map(v => v / tot);
}

function topPollParty(c) {
  const polls = computePolls(c);
  let bi = 0;
  polls.forEach((v, i) => { if (v > polls[bi]) bi = i; });
  return c.parties[bi].id;
}

function allocateSeats(votes, seats, threshold) {
  const eligible = votes.map(v => (v >= threshold ? v : 0));
  const tot = eligible.reduce((a, b) => a + b, 0) || 1;
  const quotas = eligible.map(v => v / tot * seats);
  const out = quotas.map(Math.floor);
  let left = seats - out.reduce((a, b) => a + b, 0);
  const order = quotas.map((q, i) => [q - Math.floor(q), i]).sort((a, b) => b[0] - a[0]);
  for (let k = 0; left > 0; k++, left--) out[order[k % order.length][1]]++;
  return out;
}

function runElection(game, c) {
  const g = GOVS[c.gov], rng = game.rng;
  c.nextElection = game.month + g.term;
  if (g.elections === 'sham') {
    const share = rng.range(0.93, 0.995);
    const party = c.parties[0];
    c.legitimacy = clamp(c.legitimacy + 5, 0, 100);
    c.lastElection = { month: game.month, sham: true, results: [{ id: party.id, name: party.name, color: party.color, vote: share, seats: 200 }], winner: party.id };
    logNews(game, `${c.name} holds single-list elections: ${party.name} wins ${(share * 100).toFixed(1)}% of the vote.`, 'election', [c.id]);
    if (isPlayer(game, c)) toastPlayer(game, `Elections held. ${party.name} "wins" ${(share * 100).toFixed(1)}%. Legitimacy +5.`, 'good');
    return;
  }
  const polls = computePolls(c);
  const votes = polls.map(s => Math.max(0.002, s * (1 + rng.normal() * 0.12)));
  let fraud = false, exposed = false;
  if (c.flags.fraud) {
    fraud = true; c.flags.fraud = false;
    const i = c.parties.findIndex(p => p.id === c.rulingParty);
    const tot = votes.reduce((a, b) => a + b, 0);
    if (i >= 0) votes[i] += tot * 0.18;
    exposed = rng.chance(0.35);
  }
  const tot = votes.reduce((a, b) => a + b, 0);
  const shares = votes.map(v => v / tot);
  const ES = electSeats(game, c, shares);
  const seats = ES.seats;
  let wi = 0;
  seats.forEach((s, i) => { if (s > seats[wi]) wi = i; });
  const winner = c.parties[wi].id;
  const result = {
    month: game.month, fraud, exposed, winner, prev: c.rulingParty, turnout: rng.range(0.52, 0.81),
    results: c.parties.map((p, i) => ({ id: p.id, name: p.name, color: p.color, vote: shares[i], seats: seats[i] })), prov: ES.prov, system: c.laws.electoral,
  };
  c.lastElection = result;
  const seatMap = seatsOf(result);
  const majority = (seatMap[c.rulingParty] || 0) >= MAJORITY;
  let won = winner === c.rulingParty && majority;
  // Hung parliament for the player: coalition talks (or a minority government) if we can lead one.
  let hung = null;
  if (isPlayer(game, c) && !majority) {
    const options = coalitionOptions(c, seatMap, c.rulingParty);
    const canMinority = winner === c.rulingParty;
    if (options.length || canMinority) { hung = { options, canMinority }; result.hung = true; }
    else result.winner = formGovernment(game, c, seatMap, c.rulingParty).lead;
  }
  if (exposed) {
    adjust(c, { stability: -15, legitimacy: -25, intelligentsia: -20, approval: -10 });
    logNews(game, `Election fraud exposed in ${c.name}! Protesters fill the streets.`, 'election', [c.id]);
  }
  if (won || (winner === c.rulingParty && !isPlayer(game, c))) {
    c.mandateWin = game.month; // a fresh mandate (laws.js, mandateOf)
    c.legitimacy = Math.max(c.legitimacy, 72);
    c.approval = clamp(c.approval + 2, 0, 100);
  }
  const wp = c.parties[wi];
  // An early election called by the government (aiSnapWill, or the player's "Call Snap Election"): did the gamble pay?
  if (c.snapCalled != null) {
    if (game.month - c.snapCalled <= 4 && game.stats) { const k = (seatMap[result.prev] || 0) >= MAJORITY ? 'snapWon' : 'snapLost'; game.stats[k] = (game.stats[k] || 0) + 1; }
    c.snapCalled = null;
  }
  chronicle(game, 'election', [c.id], shares[wi], { party: wp.name, seats: seats[wi], majority: seats[wi] >= MAJORITY });
  logNews(game, `${c.name} election: ${wp.name} wins ${seats[wi]}/200 seats (${(shares[wi] * 100).toFixed(1)}%)${seats[wi] >= MAJORITY ? ', an outright majority' : ', short of a majority'}.`, 'election', [c.id]);
  if (isPlayer(game, c)) {
    if (won) { c.termsWon++; c.coalition = null; }
    game.pending.push(Object.assign({ type: 'election', result, won }, hung ? { hung: true, options: hung.options, canMinority: hung.canMinority } : {}));
  } else {
    applyGovernment(game, c, formGovernment(game, c, seatMap));
  }
}

function setRulingParty(game, c, pid) {
  const oldParty = rulingPartyObj(c), oldLeader = c.leader;
  c.rulingParty = pid;
  const np = rulingPartyObj(c);
  // The winning party's leader takes office; the loser goes into opposition.
  c.leader = np.leader || makeLeader(game, c);
  c.leader.role = 'leader';
  np.leader = null;
  if (oldParty && oldParty.id !== pid) { oldLeader.role = 'opposition'; oldLeader.party = oldParty.id; oldParty.leader = oldLeader.age < 75 ? oldLeader : null; }
  c.cabinet = {};
  initCharacters(game, c, { generals: true, heir: true, dissidents: true });
  c.legitimacy = Math.max(c.legitimacy, 70);
  if (!isPlayer(game, c)) {
    const pt = rulingPartyObj(c), p = c.policy;
    p.tax = lerp(p.tax, 0.27 - pt.econ * 0.1, 0.5);
    p.welfare = lerp(p.welfare, 9 - pt.econ * 6, 0.5);
    p.police = lerp(p.police, 1.5 + pt.auth * 1.5, 0.5);
    p.military = lerp(p.military, 2.5 + pt.auth * 1.5, 0.5);
    clampPolicy(p);
  }
}

// ------------------------------------------------------------------ regime change

function changeGovernment(game, c, newGov, how, opts) {
  opts = opts || {};
  // A regime whose idea is not yet born anywhere cannot be proclaimed (ideas.js): whoever tried proclaims the
  // nearest thing their time knows.
  if (game.ideas && !regimeIdeaBorn(game, newGov)) { newGov = regimeFor(game, c, newGov); if (newGov === c.gov) return; }
  const old = c.gov, g = GOVS[newGov];
  const oldFormal = formalName(c);
  c.prevGov = old;
  c.gov = newGov;
  // Coups and reforms keep society's institutions; revolutions remake them.
  const oldLaws = c.laws;
  c.laws = presetLaws(newGov, c);
  if (oldLaws && how !== 'revolution') for (const k of ['church', 'economy', 'labor', 'electoral', 'monetary', 'banking', 'migration', 'prices', 'competition']) if (oldLaws[k]) c.laws[k] = oldLaws[k];
  // A new regime that wants gold still needs the reserves to back it (payments.js); otherwise money stays as it was.
  if (oldLaws && oldLaws.monetary && oldLaws.monetary !== 'gold' && c.laws.monetary === 'gold' && typeof goldBlocked === 'function' && goldBlocked(game, c)) c.laws.monetary = oldLaws.monetary;
  c.reform = null;
  // A budget bill dies with the government that put it (budgetbill.js): its promises lapse, and a vote lost under
  // the old order does not count toward bringing down the new one.
  if (c.budgetBill && typeof settleBudgetPromises === 'function') settleBudgetPromises(game, c, false);
  c.budgetBill = null; c.budgetLostVote = null;
  if (g.party === 'multi' && GOVS[old].party === 'multi') {
    // keep the existing party system
  } else {
    c.parties = makeParties(game, c);
    c.rulingParty = null;
  }
  c.rulingParty = g.party === 'single' ? 'state' : (c.rulingParty && c.parties.some(p => p.id === c.rulingParty) ? c.rulingParty : topPollParty(c));
  if (opts.leader) { c.leader = opts.leader; c.leader.role = 'leader'; }
  else if (!opts.keepLeader) {
    // Revolutions are led by dissidents where there are any.
    const dis = how === 'revolution' && (c.dissidents || []).length ? c.dissidents.slice().sort((a, b) => b.popularity - a.popularity)[0] : null;
    if (dis) { c.dissidents = c.dissidents.filter(d => d !== dis); dis.role = 'leader'; c.leader = dis; }
    // A crown proclaimed with no one to seize it goes to the house that wore it (houses.js): the
    // constitutional monarch, or the head of a deposed house within living memory.
    else c.leader = (newGov === 'absMonarchy' && typeof crownedLeader === 'function' && crownedLeader(game, c)) || makeLeader(game, c);
  } else if (newGov === 'absMonarchy' && c.monarch && typeof crownedLeader === 'function') c.leader = crownedLeader(game, c) || c.leader;
  c.regency = null;
  if (newGov === 'absMonarchy') c.dynasty = c.leader.last;
  if (!opts.keepLeader) c.cabinet = {};
  for (const gen of c.generals || []) gen.loyalty = clamp(gen.loyalty + (g.base.military ? 15 : -5), 0, 100);
  if (newGov !== 'absMonarchy') c.heir = null;
  if (newGov !== 'constMonarchy') { c.monarch = null; c.crownPop = null; } else if (c.crownPop == null) c.crownPop = 60;
  c.fyp = null;
  c.fypResult = null;
  c.juntaPromise = newGov === 'junta' ? 72 : null;
  c.coupProofMonths = 0;
  if (c.flags) { c.flags.autarkyUntil = 0; c.flags.charterUntil = 0; }
  initCharacters(game, c, { cabinet: !!opts.keepLeader, generals: true, dissidents: g.party === 'single' && GOVS[old].party === 'single' });
  if (typeof ideaShock === 'function') ideaShock(game, c, newGov);
  c.emergency = false;
  c.flags.fraud = false;
  c.coalition = null;
  c.nextElection = g.elections ? game.month + (how === 'reform' ? 6 : 12) : null;
  c.legitimacy = how === 'reform' ? 50 : 32;
  if (how === 'reform') c.stability = clamp(c.stability - 10, 5, 100);
  else c.stability = Math.max(c.stability, 38);
  c.unrest *= how === 'reform' ? 0.8 : 0.4;
  for (const f of FACTION_KEYS) {
    if (g.base[f]) c.factions[f] = clamp(c.factions[f] + 15, 0, 100);
    else c.factions[f] = clamp(c.factions[f] - (GOVS[old].base[f] ? 15 : 6), 0, 100);
  }
  const d = defaultPolicy(newGov);
  for (const k in d) c.policy[k] = lerp(c.policy[k], d[k], how === 'reform' ? 0.3 : 0.6);
  clampPolicy(c.policy);
  c.monthsInRegime = 0;
  game.stats.regimeChanges++;
  if (game.ideas) regimeIdeaFirst(game, c, newGov);

  const verb = how === 'coup' ? 'Military coup in' : how === 'revolution' ? 'Revolution in' : how === 'conquest' ? 'Regime imposed on' : 'Reform in';
  chronicle(game, 'regime', [c.id], how === 'reform' ? 0.3 : 0.6, { how, from: old, to: newGov });
  logNews(game, `${verb} ${c.name}! The ${oldFormal} is no more: the ${formalName(c)} is proclaimed under ${leaderLine(c)}.`, 'gov', [c.id]);
  if (isPlayer(game, c) && (how === 'coup' || how === 'revolution')) {
    game.pending.push({ type: 'deposed', how, gov: newGov, oldGov: old, oldFormal });
  }
}

function crisisRisk(c) {
  if (c.monthsInRegime < 3) return 0;
  const fromStability = c.stability < CRISIS_LEVEL ? (CRISIS_LEVEL - c.stability) / CRISIS_LEVEL * 0.08 : 0;
  const fromUnrest = c.unrest > 55 ? (c.unrest - 55) / 45 * 0.03 : 0;
  return fromStability + fromUnrest;
}

function pickRevolution(game, c) {
  const F = c.factions, I = c.ideo, lit = (c.econ && c.econ.literacy) || 0.3;
  const wasMon = c.prevGov === 'absMonarchy' || c.prevGov === 'constMonarchy';
  const opts = [
    { gov: 'junta', how: 'coup', w: Math.max(0, 55 - F.military) * 1.2 + 8 },
    { gov: 'communist', how: 'revolution', w: Math.max(0, -I.econ) * 40 + Math.max(0, 50 - F.workers) * 0.7 + c.warExhaustion * 0.12 * clamp((40 - ((c.econ && c.econ.strataSol && c.econ.strataSol.lower) || 40)) / 20 + 0.5, 0.3, 1.5) },
    { gov: 'councilRepublic', how: 'revolution', w: Math.max(0, -I.econ) * 28 + Math.max(0, -I.auth) * 18 + Math.max(0, 50 - F.workers) * 0.4 },
    { gov: 'fascist', how: 'revolution', w: Math.max(0, I.econ) * 18 + Math.max(0, I.auth) * 28 + c.warExhaustion * 0.05 + (c.revanchism || 0) * 30 },
    { gov: 'corporateState', how: 'coup', w: Math.max(0, I.econ) * 22 + Math.max(0, I.auth) * 16 + Math.max(0, 50 - F.business) * 0.5 },
    { gov: 'democracy', how: 'revolution', w: Math.max(0, -I.auth) * 42 + Math.max(0, 50 - F.intelligentsia) * 0.6 },
    { gov: 'oligarchy', how: 'coup', w: Math.max(0, I.econ) * 24 + Math.max(0, 50 - F.business) * 0.45 + 2 },
    { gov: 'technocracy', how: 'coup', w: lit * 16 + Math.max(0, 50 - F.intelligentsia) * 0.35 + (c.growthAvg < 0 ? 8 : 1) },
    { gov: 'theocracy', how: 'revolution', w: Math.max(0, 50 - F.clergy) * 0.3 + Math.max(0, I.auth) * 8 + 2 },
    { gov: 'absMonarchy', how: 'coup', w: wasMon ? 12 : 2 },
    { gov: 'constMonarchy', how: 'revolution', w: wasMon ? 8 : 2 },
  ].filter(o => o.gov !== c.gov && regimeReached(game, c, o.gov));
  return game.rng.weighted(opts, o => o.w + movementRevolutionWeight(c, o.gov, game));
}

function checkCrisis(game, c) {
  const risk = crisisRisk(c);
  if (!risk || !game.rng.chance(risk)) return;
  const g = GOVS[c.gov];
  if (g.elections === 'free' && !c.emergency && game.rng.chance(0.55)) {
    // In a democracy the usual outlet is the government falling, not the system.
    c.nextElection = game.month + 2;
    adjust(c, { stability: 12, legitimacy: -5 });
    logNews(game, `The government of ${c.name} collapses amid mass protests. Snap elections are called.`, 'gov', [c.id]);
    if (isPlayer(game, c)) notify(game, 'Government Collapse', 'Mass protests have brought down the cabinet. Snap elections will be held in two months. Win them to restore your mandate.');
    return;
  }
  const r = pickRevolution(game, c);
  if (r.how === 'revolution' && typeof triggerUprising === 'function') {
    triggerUprising(game, c, { gov: r.gov, source: 'crisis' });
    return;
  }
  changeGovernment(game, c, r.gov, r.how);
}

// ------------------------------------------------------------------ war

function isAtWar(game, id) { return game.wars.some(w => w.a.includes(id) || w.b.includes(id)); }
function warsOf(game, id) { return game.wars.filter(w => w.a.includes(id) || w.b.includes(id)); }
function atWarWith(game, x, y) {
  return game.wars.some(w => (w.a.includes(x) && w.b.includes(y)) || (w.b.includes(x) && w.a.includes(y)));
}
function warBetween(game, x, y) {
  return game.wars.find(w => (w.a.includes(x) && w.b.includes(y)) || (w.b.includes(x) && w.a.includes(y)));
}
function truceKey(a, b) { return a < b ? a + '-' + b : b + '-' + a; }
function truceUntil(game, a, b) { return game.truces[truceKey(a, b)] || -1; }
function hasTruce(game, a, b) { return truceUntil(game, a, b) > game.month; }

function removeAlly(game, a, b) {
  const A = game.countries[a], B = game.countries[b];
  A.allies = A.allies.filter(x => x !== b);
  B.allies = B.allies.filter(x => x !== a);
}
function removeTrade(game, a, b) {
  const A = game.countries[a], B = game.countries[b];
  A.trade = A.trade.filter(x => x !== b);
  B.trade = B.trade.filter(x => x !== a);
}

function declareWar(game, aId, bId, opts) {
  opts = opts || {};
  const A = game.countries[aId], B = game.countries[bId];
  const war = { id: game.nextWarId++, name: `${A.adj}–${B.adj} War`, a: [aId], b: [bId], start: game.month, exA: 0, exB: 0, gainsA: 0, gainsB: 0, offered: -99, startProv: {} };
  war.startProv[aId] = A.provinceCount; war.startProv[bId] = B.provinceCount;
  war.armyStart = { [aId]: A.army, [bId]: B.army }; war.dead = {};
  if (opts.coalition) war.coalition = true;
  if (opts.aim) war.aim = opts.aim; // what the war is for (waraims.js), followed at the peace
  game.wars.push(war);
  game.mapDirty = true;
  game.stats.wars++;
  chronicle(game, 'war', [aId, bId], clamp((A.army + B.army) / Math.max(1, A.pop + B.pop) * 20, 0.1, 1), Object.assign({ war: war.id, coalition: !!opts.coalition }, war.aim ? { aim: war.aim.kind } : {}));
  // Wars of aggression make a nation infamous, unless the target was itself a menace.
  if (!opts.coalition && (B.infamy || 0) < INFAMY.coalitionAt) addInfamy(game, aId, INFAMY.war);
  setRel(game, aId, bId, -100);
  removeAlly(game, aId, bId);
  removeTrade(game, aId, bId);
  const ga = GOVS[A.gov];
  if (ga.elections === 'free') adjust(A, { approval: relation(game, aId, bId) < -50 ? -2 : -8 });
  if (A.gov === 'fascist') adjust(A, { approval: 4 });
  adjust(B, { approval: 5, stability: 3 });
  logNews(game, `WAR! ${formalName(A)} declares war on ${formalName(B)}.`, 'war', [aId, bId]);
  const aimLine = war.aim && typeof warAimNews === 'function' ? warAimNews(game, war) : null;
  if (aimLine) { logNews(game, aimLine, 'war', [aId, bId]); (game.stats.warAims = game.stats.warAims || {})[war.aim.kind] = (game.stats.warAims[war.aim.kind] || 0) + 1; }
  if (bId === game.player) notify(game, 'War Declared on Us!', `${formalName(A)} under ${leaderLine(A)} has declared war on us.${aimLine ? ' ' + aimLine : ''} Raise military spending and look to our allies.`);

  for (const allyId of B.allies.slice()) {
    const ally = game.countries[allyId];
    if (!ally.alive || allyId === aId || ally.allies.includes(aId) || atWarWith(game, allyId, bId)) continue;
    if (allyId === game.player) game.pending.push({ type: 'allyCall', warId: war.id, ally: bId, enemy: aId });
    else if (game.rng.chance(0.75)) joinWar(game, war, allyId, 'b');
    else chronicle(game, 'refusedCall', [allyId, bId], 0.5, { war: war.id });
  }
  for (const allyId of A.allies.slice()) {
    const ally = game.countries[allyId];
    if (!ally.alive || allyId === bId || allyId === game.player || ally.allies.includes(bId)) continue;
    if (game.rng.chance(0.35)) joinWar(game, war, allyId, 'a');
  }
  // Overlords defend their subjects; subjects fight their overlords' wars.
  if (B.overlord != null && B.overlord !== aId && !war.independence && !opts.coalition) {
    const O = game.countries[B.overlord];
    if (O.alive && !war.a.includes(O.id) && !war.b.includes(O.id)) {
      if (O.id === game.player) game.pending.push({ type: 'allyCall', warId: war.id, ally: bId, enemy: aId, subject: true });
      else joinWar(game, war, O.id, 'b');
    }
  }
  for (const s of subjectsOf(game, bId)) if (!war.a.includes(s.id)) joinWar(game, war, s.id, 'b');
  if (!war.independence) blocDefense(game, war, aId, bId);
  for (const s of subjectsOf(game, aId)) if (SUBJECT_TYPES[s.subjectType].joinsWars && !war.b.includes(s.id)) joinWar(game, war, s.id, 'a');
  return war;
}

// quiet: the caller writes its own line of news (a late entry says why it joins; worldwar.js).
function joinWar(game, war, id, side, quiet) {
  if (war.a.includes(id) || war.b.includes(id)) return;
  war[side].push(id);
  game.mapDirty = true;
  war.startProv[id] = game.countries[id].provinceCount;
  (war.armyStart = war.armyStart || {})[id] = game.countries[id].army;
  const enemies = side === 'a' ? war.b : war.a;
  for (const e of enemies) { setRel(game, id, e, -100); removeAlly(game, id, e); removeTrade(game, id, e); }
  const c = game.countries[id];
  if (!quiet) logNews(game, `${c.name} joins the ${war.name} on the side of ${game.countries[war[side][0]].name}.`, 'war', [id]);
  for (const s of subjectsOf(game, id)) {
    if (SUBJECT_TYPES[s.subjectType].joinsWars && !war.a.includes(s.id) && !war.b.includes(s.id)) joinWar(game, war, s.id, side);
  }
}

function sideStrength(game, ids) {
  return ids.reduce((s, id) => s + strength(game.countries[id]), 0) + 0.001;
}

function pickFrontProvince(game, winSide, loseSide) {
  const provs = game.world.provinces;
  const cands = [];
  // Land the winner already occupies is ceded first.
  const occ = provs.filter(p => loseSide.includes(p.owner) && p.occ != null && winSide.includes(p.occ));
  if (occ.length) { const p = game.rng.pick(occ); return [p.id, p.occ]; }
  for (const p of provs) {
    if (!loseSide.includes(p.owner)) continue;
    const takers = [];
    for (const q of p.neighbors) if (winSide.includes(provs[q].owner)) takers.push(provs[q].owner);
    if (takers.length) cands.push([p.id, takers]);
  }
  if (!cands.length) return null;
  const [pid, takers] = game.rng.pick(cands);
  return [pid, game.rng.pick(takers)];
}

function transferProvince(game, pid, to) {
  const pr = game.world.provinces[pid];
  const fromId = pr.owner;
  if (fromId === to) return;
  pr.occ = undefined;
  // Unclaimed land (ROADMAP 14f) taken by a nation: no one loses it, and it is the taker's own from then on
  // (the people already there stay as they are; step 3 decides how they fare).
  if (fromId < 0) {
    pr.owner = to; pr.core = to; pr.conquered = null;
    // The economy seeds the province's own records (housing, jobs) when it first counts it.
    delete pr.housing;
    game.neighborCache = {}; game.mapDirty = true;
    recomputeCountry(game, game.countries[to]);
    return;
  }
  const from = game.countries[fromId], T = game.countries[to];
  const prevPop = Math.max(1, (from && from.pop) || pr.pop || 1);
  const prevTPop = Math.max(1, (T && T.pop) || pr.pop || 1);
  const FE = from && from.econ, TE = T && T.econ;
  pr.owner = to;
  from.flags.lostLand = game.month;
  // Track occupation: liberated land is freed, newly taken land is restless for years.
  if (pr.conquered && pr.conquered.from === to) pr.conquered = null;
  else pr.conquered = { from: pr.conquered ? pr.conquered.from : fromId, month: game.month };
  game.neighborCache = {};
  game.mapDirty = true;
  recomputeCountry(game, T);
  recomputeCountry(game, from);
  if (FE && from.alive) {
    const share = from.provinceCount === 0 ? 1 : clamp((pr.pop || 0) / prevPop, 0, 0.99);
    if (share > 0) {
      for (const k of ['investPool', 'statePool']) {
        if (isFinite(FE[k]) && FE[k] > 0) {
          const mv = FE[k] * share;
          FE[k] -= mv;
          if (TE && T.alive && isFinite(TE[k])) TE[k] += mv;
        }
      }
      for (const k of ['credit', 'bankCap', 'money', 'trendY', 'creditTrend']) {
        if (isFinite(FE[k]) && FE[k] > 0) FE[k] *= 1 - share;
      }
      FE.prevRealForMoney = null;
    }
  }
  if (TE && T.alive && prevTPop > 0) {
    const gain = clamp(1 + (pr.pop || 0) / prevTPop, 1, 2.5);
    if (gain > 1) {
      for (const k of ['credit', 'bankCap', 'trendY', 'creditTrend']) {
        if (isFinite(TE[k]) && TE[k] > 0) TE[k] *= gain;
      }
      TE.prevRealForMoney = null;
    }
  }
  if (from.provinceCount === 0) { eliminateCountry(game, fromId, to); return; }
  if (from.capital === pid) {
    let best = null;
    for (const p of game.world.provinces) if (p.owner === fromId && (!best || p.pop > best.pop)) best = p;
    from.capital = best.id;
    adjust(from, { stability: -8 });
    logNews(game, `${T.name} captures ${pr.name}, the capital of ${from.name}! The government flees to ${best.name}.`, 'war', [to, fromId]);
  }
}

function eliminateCountry(game, id, by) {
  const c = game.countries[id];
  if (!c || !c.alive) return;
  if (typeof reuniteCivilWar === 'function') {
    const cw = game.wars.find(w => w.civil && !w.civilSettled && (w.civil.parent === id || w.civil.rebel === id) && (w.a.includes(by) || w.b.includes(by)));
    if (cw) { reuniteCivilWar(game, cw, id); return; }
  }
  if (typeof reuniteSecession === 'function') {
    const sw = game.wars.find(w => w.secession && !w.secessionSettled && w.secession.rebels === id && w.secession.parent === by);
    if (sw) { reuniteSecession(game, sw); return; }
  }
  c.alive = false;
  for (const p of game.world.provinces) if (p.occ === id) p.occ = undefined; // its armies are gone
  if (typeof absorbTradeAccounts === 'function') absorbTradeAccounts(by != null ? game.countries[by] : null, c);
  // Its merchant ships in port are taken by the conqueror (fleets.js).
  if (typeof fleetAbsorb === 'function') fleetAbsorb(by != null ? game.countries[by] : null, c);
  c.overlord = null; c.subjectType = null; c.integration = null;
  for (const s of game.countries) if (s.overlord === id) { s.overlord = null; s.subjectType = null; s.integration = null; }
  for (const w of game.wars) { w.a = w.a.filter(x => x !== id); w.b = w.b.filter(x => x !== id); }
  for (const o of game.countries) { o.allies = o.allies.filter(x => x !== id); o.trade = o.trade.filter(x => x !== id); }
  if (typeof pruneBlocMembers === 'function') pruneBlocMembers(game);
  chronicle(game, 'annexation', [by, id], 1);
  logNews(game, `${formalName(c)} has ceased to exist, annexed by ${game.countries[by].name}.`, 'war', [id, by]);
  if (id === game.player) game.pending.push({ type: 'gameover', reason: `${formalName(c)} has been conquered by ${formalName(game.countries[by])}. Your nation is no more.` });
}

// The war score a capitulation counts as when the victor writes its terms (treaties.js draftTreaty).
const CAPITULATION_SCORE = 75;

function capitulate(game, war, loserId, takerId) {
  if (war.civil && !war.civilSettled && (loserId === war.civil.parent || loserId === war.civil.rebel) && typeof reuniteCivilWar === 'function') {
    reuniteCivilWar(game, war, loserId);
    return;
  }
  if (war.secession && !war.secessionSettled && loserId === war.secession.rebels && typeof reuniteSecession === 'function') {
    reuniteSecession(game, war);
    return;
  }
  const loser = game.countries[loserId];
  const side = war.a.includes(loserId) ? 'a' : 'b';
  const enemies = side === 'a' ? war.b : war.a;
  if (typeof recordDefeat === 'function') recordDefeat(game, loserId, enemies, 'capitulation', { provinces: 2 }, war);
  // Tribute: the victor takes what it occupies, up to three provinces.
  const ceded = [];
  for (let i = 0; i < 3; i++) {
    const t = pickFrontProvince(game, [takerId], [loserId]);
    if (!t || !loser.alive) break;
    transferProvince(game, t[0], takerId);
    addInfamy(game, takerId, INFAMY.province);
    ceded.push(t[0]);
  }
  // The capitulation is written down as a treaty: the victor dictates reparations and the clauses its needs call for
  // (treaties.js; the same for the player's ministers as for any government).
  let written = [];
  if (typeof signTreaty === 'function' && (ceded.length || loser.alive)) {
    const terms = loser.alive && typeof draftTreaty === 'function' && !war.civil && !war.secession && !war.independence ? draftTreaty(game, war, takerId, loserId, { provinces: ceded.length, reparations: true }, CAPITULATION_SCORE) : {};
    let rep = null;
    if (terms.reparations && loser.alive) {
      rep = { from: loserId, to: takerId, months: 60, amount: monthlyOf(loser.gdp * 0.03) };
      (game.reparations = game.reparations || []).push(rep);
      addInfamy(game, takerId, INFAMY.reparations);
      written.push('reparations for five years');
    }
    written = written.concat(signTreaty(game, war, takerId, loserId, 'capitulation', terms, ceded, rep));
  }
  war[side] = war[side].filter(x => x !== loserId);
  if (war.world) (war.fallen = war.fallen || {})[loserId] = side; // still answers to the peace conference
  // Out of the war: the armies on both sides of its borders go home.
  for (const p of game.world.provinces) if ((p.owner === loserId && p.occ != null && enemies.includes(p.occ)) || p.occ === loserId) p.occ = undefined;
  game.mapDirty = true;
  loser.bled = (loser.bled || 0) + ((war.dead && war.dead[loserId]) || 0) / Math.max(1, loser.pop);
  for (const e of enemies) { game.truces[truceKey(loserId, e)] = game.month + 60; setRel(game, loserId, e, -60); }
  adjust(loser, { stability: -10, approval: -10 });
  chronicle(game, 'capitulation', [loserId, takerId], 0.7, { war: war.id });
  logNews(game, `${loser.name} capitulates in the ${war.name} and cedes territory to ${game.countries[takerId].name}${written.length ? ': ' + written.join(', ') : ''}.`, 'war', [loserId, takerId]);
  if (loserId === game.player && loser.alive) notify(game, 'We Have Capitulated', `With our capital in enemy hands, we were forced to sign a humiliating peace in the ${war.name}, ceding more territory${written.length ? '. The treaty also writes in ' + written.join(', ') : ''}. Its terms are on the Diplomacy page.`);
  if (enemies.includes(game.player)) toastPlayer(game, `${loser.name} capitulates! We gain territory.`, 'good');
  if (!war[side].length) endWar(game, war, 'victory');
}

function endWar(game, war, reason) {
  const idx = game.wars.indexOf(war);
  if (idx < 0) return;
  // A world war ends at a peace conference, decided while the armies still hold their ground (worldwar.js).
  if (war.world && typeof peaceConference === 'function') peaceConference(game, war);
  if (typeof countTheDead === 'function') countTheDead(game, war);
  game.wars.splice(idx, 1);
  clearOccupation(game, war);
  if (war.independence) settleIndependence(game, war);
  if (war.civil && reason === 'peace' && typeof settleCivilWarPeace === 'function') settleCivilWarPeace(game, war);
  for (const x of war.a) {
    for (const y of war.b) {
      game.truces[truceKey(x, y)] = game.month + 60;
      if (game.countries[x].alive && game.countries[y].alive) setRel(game, x, y, -50);
    }
  }
  const warAct = actionEntry(DIPLO_ACTIONS, 'war');
  if (warAct) {
    for (const id of war.a.concat(war.b)) {
      const m = game.countries[id];
      if (m && m.alive) recordActionWait(game, m, warAct, null, { scope: 'diplo' });
    }
  }
  const verdict = war.gainsA > war.gainsB ? `${game.countries[war.a[0] ?? 0].name}'s side came out ahead` : war.gainsB > war.gainsA ? 'the defenders came out ahead' : 'neither side gained much';
  const L = war.lost || { A: 0, B: 0 }, fallen = L.A + L.B;
  const toll = fallen >= 50 ? ` ${fmtSoldiers(fallen)} soldiers fell in ${(war.fought ? war.fought.A + war.fought.B : 0)} battles.` : '';
  chronicle(game, 'warEnd', war.a.concat(war.b), clamp(fallen / Math.max(1, war.a.concat(war.b).reduce((s, id) => s + (game.countries[id].pop || 0), 0)) * 200, 0.05, 1), { war: war.id, reason, months: game.month - war.start, fallen: Math.round(fallen) });
  logNews(game, `The ${war.name} has ended (${reason === 'peace' ? 'negotiated peace' : reason}); ${verdict}.${toll}`, 'war', war.a.concat(war.b));
  // Remembered after the peace: the record of the war (warfare.js), for the war screen and the year in review.
  (game.pastWars = game.pastWars || []).push({ id: war.id, name: war.name, start: war.start, end: game.month, reason, world: war.world || undefined,
    a: war.a.slice(), b: war.b.slice(), lost: { A: Math.round(L.A), B: Math.round(L.B) }, dead: Object.fromEntries(Object.entries(war.dead || {}).map(([id, d]) => [id, Math.round(d)])), fought: war.fought || { A: 0, B: 0 }, won: war.won || { A: 0, B: 0 },
    battles: (war.battles || []).slice(-10), toll: war.toll || [] });
  if (game.pastWars.length > 30) game.pastWars.splice(0, game.pastWars.length - 30);
  if (war.a.concat(war.b).includes(game.player) && reason !== 'victory') toastPlayer(game, `The ${war.name} is over.`, 'info');
}

function tickWars(game) {
  const rng = game.rng;
  for (const war of game.wars.slice()) {
    if (!game.wars.includes(war)) continue;
    war.a = war.a.filter(id => game.countries[id].alive);
    war.b = war.b.filter(id => game.countries[id].alive);
    if (!war.a.length || !war.b.length) { endWar(game, war, 'collapse'); continue; }
    fightFronts(game, war);
    if (!game.wars.includes(war)) continue;
    warToll(game, war);
    for (const id of war.a.concat(war.b)) {
      const c = game.countries[id];
      c.army *= decay(0.995);
      c.warExhaustion = clamp(c.warExhaustion + perStep(1.5), 0, 100);
    }
    war.exA += perStep(1.2); war.exB += perStep(1.2);

    const involvesPlayer = war.a.includes(game.player) || war.b.includes(game.player);
    const months = game.month - war.start;
    // In a world war the great powers decide the peace, even if we fight in it.
    const aiPeace = !involvesPlayer || (war.world && war.a[0] !== game.player && war.b[0] !== game.player);
    if (aiPeace) {
      // Total war and civil wars hold on longer before accepting a stalemate peace.
      const ex = Math.max(war.exA, war.exB), exLimit = war.world ? 60 : war.civil ? CIVIL.SPLIT_EX_LIMIT : 45;
      const civilStalemate = !war.civil || (months >= CIVIL.SPLIT_MIN_MONTHS && war.exA > 45 && war.exB > 45 && Math.abs(warScore(game, war, war.a[0])) < 35);
      if ((ex > exLimit && civilStalemate && rng.chance(perStepChance(0.06 + (ex - exLimit) * 0.004))) || months > (war.civil ? 84 : 120)) {
        if (war.world) { endWar(game, war, 'peace'); continue; }
        if (war.civil || war.secession) { endWar(game, war, 'peace'); continue; }
        const sa = warScore(game, war, war.a[0]);
        const W = sa > 0 ? war.a[0] : war.b[0], Lo = sa > 0 ? war.b[0] : war.a[0];
        const weak = strength(game.countries[Lo]) < strength(game.countries[W]) * 0.4;
        const kinWar = typeof kinNations === 'function' && game.cultures && kinNations(game, game.countries[W], game.countries[Lo]);
        if (!war.independence && kinWar && Math.abs(sa) > 55 && weak && game.countries[Lo].pop < game.countries[W].pop * 0.6) {
          makeSubject(game, W, Lo, 'puppet', 'conquest');
          if (game.countries[Lo].overlord === W) { absorbSubject(game, Lo, false); logNews(game, `${game.countries[W].name} unifies its people by force: ${game.countries[Lo].name} is annexed.`, 'war', [W, Lo]); }
        } else if (!war.independence && Math.abs(sa) > 55 && weak && rng.chance(0.5)) applyPeaceTerms(game, W, Lo, { subjugate: true });
        else if (!war.independence && Math.abs(sa) > 30) applyPeaceTerms(game, W, Lo, typeof aimTerms === 'function' ? aimTerms(game, war, W, Lo, { provinces: 1, reparations: Math.abs(sa) > 55 }, sa) : { provinces: 1, reparations: Math.abs(sa) > 55 });
        endWar(game, war, 'peace');
      }
    } else {
      const enemyEx = war.a.includes(game.player) ? war.exB : war.exA;
      const enemyLeader = war.a.includes(game.player) ? war.b[0] : war.a[0];
      const theirScore = warScore(game, war, enemyLeader);
      if (game.month - war.offered > 12 && ((enemyEx > 50 && rng.chance(perStepChance(0.08))) || (theirScore > 35 && rng.chance(perStepChance(0.06))))) {
        war.offered = game.month;
        // A winning enemy dictates terms; a beaten or exhausted one asks for white peace.
        let terms = theirScore > 25 ? { provinces: theirScore > 55 ? 2 : 1, reparations: theirScore > 45 } : {};
        // They ask for what they went to war for (waraims.js).
        if (theirScore > 25 && typeof aimTerms === 'function') terms = aimTerms(game, war, enemyLeader, game.player, terms, theirScore);
        // ... with the clauses its own needs call for, written into the offer we weigh (treaties.js).
        if (theirScore > 25 && typeof draftTreaty === 'function') Object.assign(terms, draftTreaty(game, war, enemyLeader, game.player, terms, theirScore));
        game.pending.push({ type: 'peaceOffer', warId: war.id, from: enemyLeader, terms });
      }
    }
  }
}

// War score from one participant's point of view: -100 (crushed) .. +100 (triumphant).
function warScore(game, war, id) {
  const mine = war.a.includes(id) ? 'A' : 'B', th = mine === 'A' ? 'B' : 'A';
  const gains = war['gains' + mine] - war['gains' + th];
  const ex = war['ex' + th] - war['ex' + mine];
  return clamp(occupationScore(game, war, id) + gains * 1.5 + ex * 0.4, -100, 100);
}

const PEACE_COST = { province: 12, reparations: 15, regime: 40, subjugate: 45, ports: 10, dmz: 10 };

function peaceTermsCost(t) { return (t.provinces || 0) * PEACE_COST.province + (t.reparations ? PEACE_COST.reparations : 0) + (t.regime ? PEACE_COST.regime : 0) + (t.subjugate ? PEACE_COST.subjugate : 0) + (t.ports ? PEACE_COST.ports : 0) + (t.dmz ? PEACE_COST.dmz : 0); }

function peaceChance(game, war, id, terms) {
  const mine = war.a.includes(id) ? 'a' : 'b';
  const enemyEx = mine === 'a' ? war.exB : war.exA;
  return clamp(0.08 + (warScore(game, war, id) - peaceTermsCost(terms)) / 70 + enemyEx / 250, 0.02, 0.95);
}

function applyPeaceTerms(game, winnerId, loserId, terms) {
  const W = game.countries[winnerId], L = game.countries[loserId];
  const out = [];
  const war = warBetween(game, winnerId, loserId);
  // An AI victor writes in the clauses its own needs call for; the player chooses its own (treaties.js).
  if (winnerId !== game.player && !terms.drafted && peaceTermsCost(terms) > 0 && typeof draftTreaty === 'function') terms = draftTreaty(game, war, winnerId, loserId, terms);
  // The loser remembers (revanchism.js).
  if (peaceTermsCost(terms) > 0 && typeof recordDefeat === 'function') recordDefeat(game, loserId, [winnerId], 'peace', terms, war);
  let taken = 0;
  const ceded = [];
  for (let i = 0; i < (terms.provinces || 0) && L.alive; i++) {
    // The province the war was fought for first, where the winner holds or borders it (waraims.js).
    const t = (terms.prefer && typeof aimProvince === 'function' && aimProvince(game, winnerId, loserId, terms.prefer)) || pickFrontProvince(game, [winnerId], [loserId]);
    if (!t) break;
    transferProvince(game, t[0], winnerId);
    addInfamy(game, winnerId, INFAMY.peaceProvince);
    ceded.push(t[0]);
    taken++;
  }
  if (taken) out.push(`${taken} province${taken > 1 ? 's' : ''} ceded`);
  let rep = null;
  if (terms.reparations && L.alive) {
    game.reparations = game.reparations || [];
    rep = { from: loserId, to: winnerId, months: 60, amount: monthlyOf(L.gdp * 0.03) };
    game.reparations.push(rep);
    out.push('reparations for five years');
    addInfamy(game, winnerId, INFAMY.reparations);
  }
  if (terms.regime && L.alive && L.gov !== W.gov) {
    changeGovernment(game, L, W.gov, 'conquest');
    out.push(`a ${GOVS[W.gov].name} imposed`);
    addInfamy(game, winnerId, INFAMY.regime);
  }
  if (terms.subjugate && L.alive && L.overlord == null && W.overlord == null) {
    makeSubject(game, winnerId, loserId, terms.regime ? 'puppet' : 'vassal', 'war');
    out.push(`they become our ${terms.regime ? 'puppet' : 'vassal'}`);
    addInfamy(game, winnerId, 8);
  }
  // The peace is written down as a treaty, with the clauses only treaties carry (treaties.js).
  if (typeof signTreaty === 'function') for (const w of signTreaty(game, war, winnerId, loserId, 'peace', terms, ceded, rep)) out.push(w);
  return out.join(', ');
}

function settleWar(game, war, side, reason) {
  // A participant on `side` leaves; if it led its side, the whole war ends.
  const pid = game.player;
  if (war[side][0] === pid) { endWar(game, war, reason); return; }
  war[side] = war[side].filter(x => x !== pid);
  for (const e of (side === 'a' ? war.b : war.a)) { game.truces[truceKey(pid, e)] = game.month + 60; setRel(game, pid, e, -50); }
  logNews(game, `${game.countries[pid].name} signs a separate peace in the ${war.name}.`, 'war', [pid]);
}

const PEACE_OFFER_PC = 0;
function peaceOfferWait(game, war) {
  return war ? Math.max(0, (war.lastPlayerOffer === undefined ? -99 : war.lastPlayerOffer) + (war.offerWait || 6) - game.month) : 0;
}

function offerPeaceTerms(game, warId, terms) {
  terms = terms || {};
  const war = game.wars.find(w => w.id === warId);
  if (!war) return { ok: false, msg: 'That war is already over.' };
  const pid = game.player, c = game.countries[pid];
  const side = war.a.includes(pid) ? 'a' : 'b';
  const enemy = (side === 'a' ? war.b : war.a)[0];
  const wait = peaceOfferWait(game, war);
  if (wait > 0) return { ok: false, msg: `They rejected our last offer and won't hear new terms for ${wait} more month${wait > 1 ? 's' : ''}.` };
  const waitM = mandateWait(game, c, 6);
  war.lastPlayerOffer = game.month;
  war.offerWait = waitM;
  if (!game.rng.chance(peaceChance(game, war, pid, terms))) {
    // A rebuffed peace offer costs standing and adds war weariness, instead of political capital.
    if (c) {
      c.legitimacy = clamp(c.legitimacy - 2, 0, 100);
      c.warExhaustion = clamp((c.warExhaustion || 0) + 2, 0, 100);
    }
    war[side === 'a' ? 'exA' : 'exB'] = clamp(war[side === 'a' ? 'exA' : 'exB'] + 2, 0, 100);
    return { ok: false, msg: `The enemy rejects our terms (legitimacy −2, war exhaustion +2). They will not negotiate again for ${waitM} months.` };
  }
  const result = applyPeaceTerms(game, pid, enemy, terms);
  (war.settledWith = war.settledWith || []).push(enemy);
  // If we lead our side, the peace we sign is the peace of the whole war (worldwar.js).
  if (war[side][0] === pid) war.peaceBy = { winner: peaceTermsCost(terms) > 0 ? side : null };
  settleWar(game, war, side, 'peace');
  logNews(game, `Peace between ${game.countries[pid].name} and ${game.countries[enemy].name}${result ? ': ' + result : ' (white peace)'}.`, 'war', [pid, enemy]);
  return { ok: true, msg: `Peace is signed${result ? ': ' + result : ''}.` };
}

function offerPeace(game, warId) { return offerPeaceTerms(game, warId, {}); }

function negotiatePeace(game, warId, terms) {
  const war = game.wars.find(w => w.id === warId);
  if (!war) return { ok: false, msg: 'That war is already over.' };
  const wait = peaceOfferWait(game, war);
  if (wait > 0) return { ok: false, msg: `They rejected our last offer and won't hear new terms for ${wait} more month${wait > 1 ? 's' : ''}.` };
  return offerPeaceTerms(game, warId, terms);
}

function tickReparations(game) {
  if (!game.reparations) return;
  game.reparations = game.reparations.filter(r => {
    const A = game.countries[r.from], B = game.countries[r.to];
    if (!A.alive || !B.alive) return false;
    // State loans (approaches.js) are paid, fall into arrears and are defaulted on by their own rules (loanterms.js).
    if (r.loan && typeof payLoan === 'function') { const keep = payLoan(game, r, A, B); if (keep != null) return keep; }
    if (r.months <= 0) return false;
    // r.amount is a month's payment.
    const due = perStep(r.amount);
    // Paid with next month's budget, so each side's lenders see it (fiscal.js, payments.js).
    if (typeof chargeTreasuryAbroad === 'function' && A.econ && B.econ) { A.econ.treasuryAbroad = (A.econ.treasuryAbroad || 0) + due; B.econ.treasuryAbroad = (B.econ.treasuryAbroad || 0) - due; }
    else if (typeof adjustTreasury === 'function') { adjustTreasury(game, A, -due); adjustTreasury(game, B, due); }
    else { A.treasury -= due; B.treasury += due; }
    // Reparations are paid abroad, in foreign currency the loser has to earn (payments.js).
    // They are the state's obligation: paid from its own foreign currency and what its treasury can buy at home
    // (payments.js); what it cannot find in foreign currency, the victor does not get. The victor's state receives it.
    if (A.econ && B.econ && A.econ.reserves != null && B.econ.reserves != null) {
      const fx = statePaysFx(A, due / (A.econ.pl || 1));
      B.econ.stateFx = (B.econ.stateFx || 0) + fx;
      // A treaty's reparations keep their account: what fell due and what was found abroad (treaties.js).
      if (r.tr != null) { r.due = (r.due || 0) + due / (A.econ.pl || 1); r.got = (r.got || 0) + fx; }
    }
    r.months = countdown(r.months);
    return true;
  });
}

// ------------------------------------------------------------------ diplomacy

function relationTarget(game, a, b) {
  let t = 30 - 38 * ideoDist(GOVS[a.gov], GOVS[b.gov]);
  // Personal diplomacy: skilled leaders and foreign ministers make friends.
  for (const x of [a, b]) {
    if (!x.leader || !x.leader.skills) continue;
    t += (x.leader.skills.diplo - 5) * 1.2 + (traitFx(x.leader).relations || 0) * 0.5;
    // The foreign minister works through the embassies instead (treaty odds, goodwill missions).
  }
  if (getNeighbors(game, a.id).includes(b.id)) t -= 10;
  if (a.allies.includes(b.id)) t += 25;
  if (a.overlord === b.id || b.overlord === a.id) t += 20;
  for (const bl of blocsOf(game, a.id)) if (bl.members.includes(b.id)) t += BLOC_TYPES[bl.type].rel;
  if (a.trade.includes(b.id)) t += 10;
  if (hasTruce(game, a.id, b.id)) t -= 20;
  // Infamous nations are distrusted by everyone; nations sharing a dangerous neighbor draw together.
  t -= ((a.infamy || 0) + (b.infamy || 0)) * 0.7;
  const an = getNeighbors(game, a.id), bn = getNeighbors(game, b.id);
  if (an.some(x => bn.includes(x) && (game.countries[x].infamy || 0) > 25)) t += 12;
  if (a.id === game.player || b.id === game.player) t -= difficulty(game).hostility;
  // Nationalism: our people under their rule (or theirs under ours) poisons relations.
  const cl = (game.countries && typeof claimsOn === 'function') ? claimsOn(game, a, b.id) + claimsOn(game, b, a.id) : 0;
  t -= Math.min(30, cl * 6);
  if (typeof kinNations === 'function' && game.cultures && kinNations(game, a, b)) t += 10;
  // Diplomatic memory: trust and grudges from what the two did to each other, fading with time (chronicle.js).
  if (typeof memoryRelation === 'function') t += memoryRelation(game, a.id, b.id);
  return clamp(t, -100, 100);
}

function tickDiplomacy(game) {
  if (typeof noteLeaderChanges === 'function') noteLeaderChanges(game);
  const rng = game.rng;
  const alive = game.countries.filter(c => c.alive);
  const tradeAct = actionEntry(DIPLO_ACTIONS, 'trade');
  const allyAct = actionEntry(DIPLO_ACTIONS, 'alliance');
  const warAct = actionEntry(DIPLO_ACTIONS, 'war');
  for (let i = 0; i < alive.length; i++) {
    for (let j = i + 1; j < alive.length; j++) {
      const a = alive[i], b = alive[j];
      if (atWarWith(game, a.id, b.id)) { setRel(game, a.id, b.id, -100); continue; }
      const cur = relation(game, a.id, b.id);
      setRel(game, a.id, b.id, cur + (relationTarget(game, a, b) - cur) * 0.03 + rng.normal() * 0.6);
    }
  }
  for (const c of alive) {
    if (c.id === game.player) continue;
    const o = rng.pick(alive);
    if (o === c) continue;
    const rel = relation(game, c.id, o.id);
    const war = atWarWith(game, c.id, o.id);
    if (c.allies.includes(o.id) && rel < 15) {
      removeAlly(game, c.id, o.id);
      chronicle(game, 'allianceBroken', [c.id, o.id], 0.4);
      logNews(game, `${c.name} breaks off its alliance with ${o.name}.`, 'diplo', [c.id, o.id]);
      if (o.id === game.player) notify(game, 'Alliance Broken', `${formalName(c)} has broken off its alliance with us.`);
    }
    if (c.trade.includes(o.id) && rel < -10) {
      removeTrade(game, c.id, o.id);
      if (o.id === game.player) toastPlayer(game, `${c.name} cancels its trade agreement with us.`, 'bad');
    }
    if (war) continue;
    if (o.id === game.player) {
      if (!c.allies.includes(o.id) && rel > 60 && !checkAction(game, c, allyAct, o, { scope: 'diplo' }) && rng.chance(0.03)) {
        payCost(c, allyAct, o); recordActionWait(game, c, allyAct, o, { scope: 'diplo' });
        game.pending.push({ type: 'diploOffer', kind: 'alliance', from: c.id });
      } else if (!c.trade.includes(o.id) && rel > 30 && !checkAction(game, c, tradeAct, o, { scope: 'diplo' }) && rng.chance(0.03)) {
        payCost(c, tradeAct, o); recordActionWait(game, c, tradeAct, o, { scope: 'diplo' });
        game.pending.push({ type: 'diploOffer', kind: 'trade', from: c.id });
      }
      continue;
    }
    // The foreign minister's embassies get treaties signed (cabinetFx, characters.js);
    // AI nations pay the same diplomatic costs and obey the same cooldowns (rule 6).
    const emb = c.cabinet ? clamp(1 + cabinetFx(c).embassy, 0.3, 1.7) : 1;
    // Agreements are signed where both sides sell the other a real share of their exports (embargo.js, dealAppeal).
    if (!c.trade.includes(o.id) && rel > 30 && !checkAction(game, c, tradeAct, o, { scope: 'diplo' }) && rng.chance(0.05 * emb * (typeof dealAppeal === 'function' ? dealAppeal(game, c.id, o.id) : 1))) {
      payCost(c, tradeAct, o); recordActionWait(game, c, tradeAct, o, { scope: 'diplo' });
      c.trade.push(o.id); o.trade.push(c.id);
    }
    if (!c.allies.includes(o.id) && rel > 65 && !checkAction(game, c, allyAct, o, { scope: 'diplo' }) && rng.chance(0.03 * emb)) {
      payCost(c, allyAct, o); recordActionWait(game, c, allyAct, o, { scope: 'diplo' });
      c.allies.push(o.id); o.allies.push(c.id);
      chronicle(game, 'alliance', [c.id, o.id], 0.4);
      logNews(game, `${c.name} and ${o.name} sign a defensive alliance.`, 'diplo', [c.id, o.id]);
    }
  }
  // AI wars of aggression
  for (const c of alive) {
    if (c.id === game.player || !c.alive || c.overlord != null || isAtWar(game, c.id) || c.stability < 35 || c.monthsInRegime < 6) continue;
    if (warAct && actionWait(game, c, warAct, null, { scope: 'diplo' }) > 0) continue;
    for (const n of getNeighbors(game, c.id)) {
      const rel = relation(game, c.id, n);
      const claims = claimsOn(game, c, n);
      // A grudge from a lost war, and partners who will join in (worldwar.js).
      const ap = typeof warAppetite === 'function' ? warAppetite(game, c, n) : { revenge: 0, need: 1.4, mult: 1, partners: 0 };
      if (rel > (claims || ap.revenge > 0.1 ? 5 : -15) || c.allies.includes(n) || hasTruce(game, c.id, n) || game.countries[n].overlord === c.id) continue;
      const target = game.countries[n];
      const theirs = strength(target) + target.allies.reduce((s, x) => s + (game.countries[x].alive ? strength(game.countries[x]) * 0.5 : 0), 0);
      const ratio = (strength(c) + ap.partners) / (theirs + 0.001);
      if (ratio < ap.need) continue;
      // Why they would go to war: named reasons from what they need and who pushes at home (waraims.js).
      const will = warWill(game, c, target, ratio, ap);
      if (rng.chance(will.p)) {
        if (warAct) recordActionWait(game, c, warAct, null, { scope: 'diplo' });
        declareWar(game, c.id, n, { aim: will.aim });
        break;
      }
    }
  }
}

// ------------------------------------------------------------------ AI governance

// How a government leans on the economy: the ruling party's in a multi-party
// state, the regime's otherwise. Left leans toward spending, right toward thrift.
function econLean(c) {
  const g = GOVS[c.gov];
  if (g.party === 'multi' && c.parties && c.parties.length) { const r = rulingPartyObj(c); if (r && r.econ != null) return r.econ; }
  return g.econ || 0;
}

// The AI's fiscal stance through the cycle (4c). In a slump, governments on the
// left (and any with room to borrow) spend; orthodox ones with debts cut. In a
// boom, prudent governments cool things down.
function fiscalStance(c, debt) {
  const E = c.econ, gap = (E && E.gap) || 0, lean = econLean(c);
  // Lenders have shut the door: there is nothing to spend but what comes in.
  if (c.debt && c.debt.crisis > 0) return 'austerity';
  const crisis = E && E.bankCrisis > 0;
  if (gap < -0.035 || crisis) {
    if (lean > 0.35 && debt > 0.35) return 'austerity';
    if (debt < 0.6 - lean * 0.3 && c.treasury > -(c.gdpNom || c.gdp) * 0.6) return 'stimulus';
    return debt > 0.6 ? 'austerity' : 'steady';
  }
  if (gap > 0.04 && lean > -0.3 && debt > 0.1) return 'cooling';
  return 'steady';
}

// Who pays the tax (4c, step 3): an AI government leans its tax mix toward its politics, the left toward a
// progressive income tax and a land tax, the right toward a flat income tax and an excise, where the landed
// rule (agrarian estates) with little land tax. The income tax rate moves to keep the revenue where it was.
function aiTaxMix(c) {
  const p = c.policy, A = TAX_MIX.AI, u = clamp((econLean(c) + 1) / 2, 0, 1), m = typeof econModelOf === 'function' ? econModelOf(c).id : '';
  const owners = m !== 'planned' && m !== 'cooperative';
  const target = {
    taxProgression: A.prog[0] + (A.prog[1] - A.prog[0]) * u,
    landTax: owners ? (A.land[0] + (A.land[1] - A.land[0]) * u) * (m === 'agrarian' ? 0.3 : 1) : 0,
    excise: A.excise[0] + (A.excise[1] - A.excise[0]) * u,
  };
  const B0 = projectBudget(c);
  for (const k in target) p[k] = (p[k] || 0) + (target[k] - (p[k] || 0)) * A.RATE;
  const B1 = projectBudget(c), perPoint = p.tax > 0 ? B1.incomeTax / p.tax : 0;
  if (perPoint > 0) p.tax += (B0.taxes - B1.taxes) / perPoint;
}

function aiPolicy(game, c) {
  aiMoney(game, c);
  // A banking crisis: bail out, nationalize or let the banks fail, by the government's politics (dilemmas.js).
  aiBankRescue(game, c);
  aiDebt(game, c);
  const rng = game.rng;
  if (!rng.chance(0.35)) return;
  // The budget in force, before the rule below moves anything (budgetbill.js): beyond its band, a bill.
  const law = typeof aiBudgetLaw === 'function' ? aiBudgetLaw(game, c) : null;
  const p = c.policy, d = defaultPolicy(c.gov), g = GOVS[c.gov];
  const before = Object.assign({}, p);
  const debt = -c.treasury / (c.gdpNom || c.gdp);
  const stance = fiscalStance(c, debt);
  c.fiscalStance = stance;
  // The bond market's limit: a deficit beyond what lenders will fund gets closed with taxes and cuts.
  const deficit = c.budget ? annualize(-c.budget.net) / Math.max(1e-6, c.gdpNom || c.gdp) : 0;
  const over = deficit - deficitRoom(c, stance);
  if (over > 0) {
    p.tax += Math.min(0.01, over * 0.3);
    const cut = 1 - Math.min(0.05, over * 0.8);
    // What the social-reform laws require (spendFloor) is cut only in a debt crisis: until then the cuts
    // fall on the rest of each line, and on the lines no law protects.
    const crisis = c.debt && c.debt.crisis > 0;
    for (const k of ['welfare', 'infrastructure', 'publicWorks', 'police', 'health']) { const v = (p[k] || 0) * cut, f = crisis ? 0 : Math.min(p[k] || 0, spendFloor(c, k)); p[k] = Math.max(v, f); }
    if (!isAtWar(game, c.id)) p.military *= cut;
  }
  if (stance === 'steady') p.infrastructure += (d.infrastructure - p.infrastructure) * 0.05;
  // A stance steers toward a temporary target around the regime's normal budget, and lapses with the slump.
  const toward = (k, t, r) => { p[k] += (t - p[k]) * r; };
  if (stance === 'stimulus') { toward('infrastructure', d.infrastructure * 1.15 + 0.2, 0.25); toward('welfare', d.welfare + 0.4, 0.25); }
  else if (stance === 'austerity') { toward('welfare', d.welfare * 0.9, 0.25); toward('infrastructure', d.infrastructure * 0.85, 0.25); }
  else if (stance === 'cooling') toward('infrastructure', d.infrastructure * 0.9, 0.2);
  else if (debt > 0.3) { p.tax += 0.01; p.welfare -= 0.3; p.infrastructure -= 0.1; }
  else if (c.treasury > (c.gdpNom || c.gdp) * 0.15) { p.tax -= 0.01; p.welfare += 0.2; p.education += 0.1; p.infrastructure += 0.1; }
  // Social-reform laws (step 1): a government pays the pensions its laws promise, the player's floor on
  // the welfare slider, unless the bond market is forcing cuts (then it breaks the promise, at a cost).
  // A government that owes pensions also keeps the relief its regime usually pays on top of them (the
  // regime's usual welfare less the share pensions took before they were law), outside austerity and high debt.
  if (!(over > 0)) {
    const fl = spendFloor(c, 'welfare');
    if (p.welfare < fl) toward('welfare', fl * 1.05, 0.5);
    else if (fl > 0 && stance !== 'austerity' && debt <= 0.3) { const want = fl + d.welfare * (1 - SOCIAL.RELIEF_NORM); if (p.welfare < want) toward('welfare', want, 0.1); }
    // Step 2: the health service and the schools its laws promise, the same way.
    for (const k of ['health', 'education']) { const f2 = spendFloor(c, k); if ((p[k] || 0) < f2) toward(k, f2 * 1.05, 0.5); }
  }
  // Public works (4c, step 2): in a slump with more out of work than usual, governments that stimulate hire the
  // jobless, the left more; otherwise the works wind down as the jobless find work.
  const idleNow = Math.max(0, ((c.econ && c.econ.unemployment) || 0) - U_USUAL);
  if (stance === 'stimulus') toward('publicWorks', clamp(idleNow * PUBLIC_WORKS.AI_SCALE * (1 - econLean(c) * 0.6), 0, PUBLIC_WORKS.AI_MAX), 0.25);
  else toward('publicWorks', 0, stance === 'austerity' ? 0.4 : 0.15);
  aiTaxMix(c);
  // Arms races: threatened nations arm up.
  const threat = threatLevel(game, c);
  // A revanchist government rearms; a world war turns the factories to arms.
  const rearm = 1 + (c.revanchism || 0) * (GOVS[c.gov].aggression >= 0.3 || c.leader.demagogue ? 1.6 : 0.8);
  let milT = isAtWar(game, c.id) ? Math.max(d.military * 1.8, 5) : d.military * clamp(1 + (threat - 1) * 0.6, 1, 2.4) * rearm;
  if (typeof worldWarOf === 'function' && worldWarOf(game, c.id)) milT = Math.max(milT, d.military * 2.4, 7);
  p.military += (milT - p.military) * 0.2;
  if (c.unrest > 45 && repressionOf(c) >= 1) p.police += 0.2;
  else p.police += (d.police - p.police) * 0.1;
  clampPolicy(p);
  // Before it settles the budget, the government reads its backers' loyalty targets, as the
  // player's sliders card shows them (Political economy, step 1d).
  // Not while debt is high: past 30% of GDP the budget is being put right (as in the stance above).
  if (!(over > 0) && debt <= 0.3 && !isAtWar(game, c.id)) aiHeedBackers(game, c, before);
  aiHoldPromises(game, c, over);
  if (typeof aiBudgetBill === 'function') aiBudgetBill(game, c, law, over > 0);
  if (c.unrest > 60 && repressionOf(c) >= 1 && rng.chance(0.08)) adjust(c, { unrest: -20, freedom: -5, intelligentsia: -8 });
  // A shaky government hears the price of its least loyal backer and pays it, as the player can
  // (winners.js, interestPrices; laws.js, payInterestPrice): its bill, or the policy it asks for.
  if (c.stability < 35 && rng.chance(0.1)) aiPayPrice(game, c);
}

// An AI government keeps the policies it promised, as the player must, unless the budget forces
// its hand: when lenders will not fund the deficit, it breaks a costly promise to a group outside
// its power base (and, deep in a debt crisis, to anyone). Breaking is then done by tickPromises.
function aiHoldPromises(game, c, over) {
  const g = GOVS[c.gov], crisis = c.debt && c.debt.crisis > 0;
  for (const pr of c.promises || []) {
    if (pr.kind !== 'policy' || pr.pending || !promiseBrokenBy(pr, c.policy)) continue; // a pending promise binds no one yet
    const costly = SPEND_KEYS.includes(pr.key) || (REVENUE_KEYS[pr.key] && pr.dir < 0);
    if (costly && (crisis || (over > 0 && !g.base[pr.f]))) continue; // let it break
    c.policy[pr.key] = pr.to;
  }
}

// An AI government reads the same loyalty targets the player sees (interestTargets, as the sliders'
// card computes them). A change of policy that would set a discontented backer (a power-base group
// whose loyalty is under BACKERS.UNEASY) further against it is taken only halfway, without loosening
// the budget: a tax cut, a spending rise or a tariff change is simply halved; a spending cut is halved
// only if the money can be found by cutting another line the uneasy backers mind less (so total
// spending stays where the budget put it, and the pain shifts to groups outside the power base);
// a tax rise, and more police for restless streets, go through. Lenders' limits and war come first: aiPolicy skips this when the deficit
// must be closed or the nation is at war.
const BACKERS = { UNEASY: 45, MIN_LOSS: 0.1 };
function aiHeedBackers(game, c, before) {
  const g = GOVS[c.gov], p = c.policy;
  const uneasy = Object.keys(g.base).filter(f => c.factions[f] != null && c.factions[f] < BACKERS.UNEASY);
  if (!uneasy.length) return 0;
  const keys = Object.keys(POLICY_LIMITS).filter(k => Math.abs((p[k] || 0) - (before[k] || 0)) > 1e-9);
  if (!keys.length) return 0;
  const fx = {
    T: traitFx(c.leader), M: sumMods(c), CF: cabinetFx(c), LF: lawFx(c),
    atWar: isAtWar(game, c.id), workersTech: techSum(c, 'workers'),
    myth: typeof mythOnArmy === 'function' ? mythOnArmy(c) : 0,
    pain: typeof economicPain === 'function' ? economicPain(c) : null,
    unmet: {}, rad: {},
  };
  for (const f of FACTION_KEYS) {
    const d = interestDemand(c, f);
    fx.unmet[f] = d ? -Math.min(6, lawPreference(c, d.cat, d.opt, f) * 0.35) : 0;
    fx.rad[f] = radicalWingPressure(c, f);
  }
  const lossOf = (trial, base) => {
    const T = interestTargets(game, c, trial, fx).target;
    let loss = 0;
    for (const f of uneasy) loss += (g.base[f] || 0) * Math.max(0, base[f] - T[f]);
    return loss;
  };
  let held = 0;
  for (const k of keys) {
    if ((k === 'tax' || k === 'landTax' || k === 'excise') && p[k] > before[k]) continue; // a tax rise closes the budget: it goes through
    // More police comes only when the streets are already restless (aiPolicy): order first, it goes through.
    if (k === 'police' && p.police > before.police) continue;
    const half = (p[k] + before[k]) / 2;
    // What the uneasy backers lose by this change: their targets with it undone, against with it.
    if (!(lossOf(p, interestTargets(game, c, Object.assign({}, p, { [k]: before[k] }), fx).target) > BACKERS.MIN_LOSS)) continue;
    const cut = SPEND_KEYS.includes(k) && p[k] < before[k];
    if (!cut) { p[k] = half; held++; continue; }
    // Find the money elsewhere: the other spending line whose cut the uneasy backers mind least.
    const need = half - p[k];
    let best = null, bestLoss = Infinity;
    const halfT = interestTargets(game, c, Object.assign({}, p, { [k]: half }), fx).target;
    for (const j of SPEND_KEYS) {
      if (j === k || (p[j] || 0) - need < Math.max(POLICY_LIMITS[j].min, spendFloor(c, j))) continue;
      const trial = Object.assign({}, p, { [k]: half, [j]: p[j] - need });
      const l = lossOf(trial, halfT);
      if (l < bestLoss) { bestLoss = l; best = j; }
    }
    if (best == null || bestLoss > BACKERS.MIN_LOSS) continue;
    p[k] = half; p[best] -= need; held++;
  }
  if (held) clampPolicy(p);
  return held;
}

// The least loyal group of the power base names its price; the government pays the one its other
// backers mind least (the policy unless it would cost the power base more than it gains, else the bill).
function aiPayPrice(game, c) {
  const g = GOVS[c.gov];
  let f = null;
  for (const k in g.base) if (c.factions[k] != null && (f == null || c.factions[k] < c.factions[f])) f = k;
  if (f == null) return false;
  const P = interestPrices(game, c, f).filter(o => !o.blocked);
  if (!P.length) return false;
  // Score each price by how the power base as a whole would move, and by what it costs a treasury in debt.
  const debt = Math.max(0, -c.treasury) / Math.max(1e-6, c.gdpNom || c.gdp);
  const score = o => {
    const mine = o.kind === 'law' ? o.gain * o.support : o.shift;
    let rest = 0;
    for (const x of o.others) if (g.base[x.key]) rest += (g.base[x.key] || 0) * (o.kind === 'law' ? (x.later - x.now) * o.support : x.shift);
    return (g.base[f] || 1) * mine + rest - (o.kind === 'policy' ? Math.max(0, o.cost) * 100 * (0.5 + debt) : 0);
  };
  const best = P.map(o => ({ o, s: score(o) })).sort((a, b) => b.s - a.s)[0];
  if (!(best.s > 0)) return false;
  return payInterestPrice(game, c, f, best.o.kind).ok;
}

// Random upheavals for AI nations (the player gets interactive events instead).
// The AI's own upheavals. The scandal, the protests and the intrigue act through real things (a
// minister, a movement, a general); the crash's effect is still flat. They no longer strike at random: each comes as often as before on average, and more often
// where its cause is (shockCause: 1 is a typical nation, 0.1 a nation with no such cause, 3 the worst).
const AI_SHOCKS = [
  // Credit run ahead of its long-run level, and firms whose debts eat their profits (credit.js).
  { key: 'crash', w: 1, cause: c => { const E = c.econ || {}; const over = E.creditTrend > 0 ? E.credit / E.creditTrend : 1; return clamp((over - 0.85) / 0.3, 0.1, 2.5) + clamp(((E.dsr || 0) - 0.2) * 5, 0, 1); },
    text: c => { const E = c.econ || {}; const over = E.creditTrend > 0 ? E.credit / E.creditTrend - 1 : 0; return `A financial crash rocks ${c.name}${over > 0.1 ? `: credit had run ${Math.round(over * 100)}% above its long-run level` : ''}.`; }, run: (c, game) => aiCrash(game, c) },
  // Graft that a free press finds: corruption, and how freely it can be reported.
  { key: 'scandal', w: 1, cause: c => clamp((c.corruption || 0) / 19, 0.1, 3) * (0.6 + 0.8 * clamp((c.freedom || 0) / 100, 0, 1)),
    text: (c, r) => `A corruption scandal engulfs the government of ${c.name} (corruption ${Math.round(c.corruption || 0)})${r || ''}.`, run: (c, game) => aiScandal(game, c) },
  // Hardship: the poor's living standard, and the jobless.
  { key: 'protests', w: 1, cause: c => { const E = c.econ || {}; const low = E.strataSol ? E.strataSol.lower : 35; return clamp((50 - low) / 17.5, 0.15, 3) + clamp(((E.unemployment || 0) - (U_USUAL - 0.005)) * 23, 0, 1.5); },
    text: (c, r) => `Mass protests erupt across ${c.name}: ${(c.econ && c.econ.unemployment || 0) > 0.03 ? `${Math.round(c.econ.unemployment * 100)}% are out of work` : 'the poor cannot make ends meet'}${r || ''}.`, run: (c, game) => aiProtests(game, c) },
  // A court that thinks little of its ruler (agency.js: each courtier's opinion of the leader).
  { key: 'intrigue', w: 0.8, auto: true, cause: c => { const ct = courtOf(c).filter(x => x !== c.leader && x.opL != null); const op = ct.length ? ct.reduce((s, x) => s + x.opL, 0) / ct.length : 3; return clamp((8 - op) / 3.3, 0.2, 3); },
    text: (c, r) => `Rumors of a palace intrigue in ${c.name}: ${r || 'rival factions of a disaffected court maneuver for power'}.`, run: (c, game) => aiIntrigue(game, c) },
  // Crop failures are no longer a flat shock: bad harvests strike every nation's farmland (tickHarvests, society.js).
];
// A crash acts through the credit cycle, not a growth penalty: confidence falls, so the banks lend
// less (credit.js lends in proportion to confidence squared), bad loans are written off, and the owning classes lose a twentieth
// of their savings with the fall in what they hold. Business is shaken on the day.
function aiCrash(game, c) {
  const E = c.econ;
  if (E) E.conf = Math.min(E.conf == null ? 1 : E.conf, 0.8);
  // The bubble bursts: loans made in the boom go bad in proportion to how far credit ran ahead,
  // the banks lose capital with them (tipping an overextended system into a banking crisis through
  // credit.js), and the firms behind them close at the month's end.
  if (E && E.creditTrend > 0 && E.credit > 0 && E.bankCap != null) {
    const bad = clamp(E.credit / E.creditTrend - 1, 0, 0.6) * 0.08;
    if (bad > 0) { const loss = E.credit * bad; E.credit -= loss; E.bankCap -= loss * 0.6; E.bkPending = (E.bkPending || 0) + bad * 0.5; }
  }
  for (const p of c._provs || []) if (p.wealth) for (const t of ['capitalists', 'landowners']) if (p.wealth[t]) p.wealth[t] *= 0.95;
  adjust(c, { business: -10 });
}

// The upheavals act through real things (the events audit). Each returns the clause the news adds.
// A scandal goes through the minister the press catches (scandalMinister, events.js): a government
// that answers to voters or a free press lets them go, and the post falls vacant and their faction
// resents it; one that does not shields them, and grows more corrupt. How far it costs the right to
// rule depends on how much the public learns: the press's freedom.
function aiScandal(game, c) {
  const m = typeof scandalMinister === 'function' ? scandalMinister(c) : null;
  const press = clamp((c.freedom || 0) / 100, 0, 1);
  adjust(c, { legitimacy: -(4 + 12 * press) });
  if (!m) return '';
  const post = postOf(c, m);
  const accountable = GOVS[c.gov].elections === 'free' || press > 0.55;
  if (accountable && post) {
    c.cabinet[post] = null;
    if (typeof onDismissed === 'function') onDismissed(game, c, m);
    if (m.faction && c.factions[m.faction] != null) c.factions[m.faction] = clamp(c.factions[m.faction] - 5, 0, 100);
    c.corruption = Math.max(0, (c.corruption || 0) - 3);
    return `: ${CABINET_POSTS[post].name} ${m.name} is dismissed`;
  }
  m.favor = (m.favor || 0) + 10;
  c.corruption = (c.corruption || 0) + 2;
  return `: the government shields ${m.name}${post ? `, its ${CABINET_POSTS[post].name}` : ''}`;
}

// Protests go through the movement the hardship feeds: the labour movement where wage earners and
// the jobless suffer, the agrarian league where the peasants do. It grows and radicalizes, and its
// anger lingers; unrest follows through the movement's pressure (movementPressure), on top of the
// day's disorder. A repressive government breaks them up (suppressMovement), which shrinks the
// movement but angers it more.
function aiProtests(game, c) {
  const E = c.econ || {};
  const ST = E.solType || {};
  const rural = (ST.peasants != null ? ST.peasants : 99) < Math.min(ST.workers != null ? ST.workers : 99, ST.laborers != null ? ST.laborers : 99) && (E.unemployment || 0) <= U_USUAL + 0.015;
  const k = rural ? 'agrarian' : 'labor';
  const M = ensureMovements(c), m = M[k];
  m.support = Math.min(60, m.support + 4);
  m.radicalism = clamp(m.radicalism + 15, 0, 100);
  m.angry = (m.angry || 0) + 8;
  adjust(c, { unrest: 12 });
  if (repressionOf(c) >= 1.2 && m.radicalism > 50 && suppressMovement(game, c, k).ok) return `, and the police are sent after the ${MOVEMENTS[k].name}`;
  return `, swelling the ${MOVEMENTS[k].name}`;
}

// An intrigue goes through the court (agency.js): the courtier who thinks least of the ruler works on
// the general who likes them best, whose loyalty sinks (coups come from disloyal generals,
// characters.js). An authoritarian ruler purges the schemer, who leaves enemies behind.
function aiIntrigue(game, c) {
  const L = c.leader;
  const court = courtOf(c).filter(x => x !== L && x.opL != null && (x.role === 'minister' || x.role === 'heir' || x.role === 'general'));
  adjust(c, { stability: -4 });
  if (!court.length) return '';
  const sch = court.sort((a, b) => a.opL - b.opL)[0];
  let gen = sch.role === 'general' ? sch : null, bv = -Infinity;
  if (!gen) for (const g of c.generals || []) { const b = bondBetween(game, g, sch); if (b > bv) { bv = b; gen = g; } }
  if (gen) gen.favor = (gen.favor || 0) - 20;
  sch.scheming = game.month;
  const who = sch.role === 'heir' ? `the heir, ${sch.name},` : sch.role === 'general' ? `General ${sch.name}` : `${CABINET_POSTS[postOf(c, sch)] ? CABINET_POSTS[postOf(c, sch)].name + ' ' : ''}${sch.name}`;
  const won = gen && gen !== sch ? ` wins over General ${gen.name}` : ' turns the officers against the ruler';
  if (sch.role === 'minister' && (c.ideo.auth || 0) > 0.3) {
    const post = postOf(c, sch);
    if (post) {
      c.cabinet[post] = null;
      if (typeof onDismissed === 'function') onDismissed(game, c, sch);
      if (sch.faction && c.factions[sch.faction] != null) c.factions[sch.faction] = clamp(c.factions[sch.faction] - 5, 0, 100);
      return `${who}${won}, and is purged`;
    }
  }
  return `${who}${won}`;
}
const AI_SHOCK_RATE = 0.019; // a month, for a typical nation: the old 0.022 less the crop failures' share

function shockCause(c, sh) { return sh.cause(c); }

function aiShock(game, c) {
  const pool = AI_SHOCKS.filter(s => !s.auto || !free(c));
  const W = pool.reduce((t, s) => t + s.w, 0);
  const weighted = pool.map(s => ({ s, w: s.w * shockCause(c, s) }));
  const chance = AI_SHOCK_RATE * weighted.reduce((t, x) => t + x.w, 0) / W;
  if (!game.rng.chance(perStepChance(chance))) return;
  const sh = game.rng.weighted(weighted, x => x.w).s;
  const r = sh.run(c, game);
  logNews(game, sh.text(c, typeof r === 'string' ? r : ''), 'crisis', [c.id]);
}

function tickPolitics(game, c) {
  const g = GOVS[c.gov];
  if (g.elections && c.nextElection != null) {
    if (c.emergency) c.nextElection = Math.max(c.nextElection, game.month + 1);
    else if (game.month >= c.nextElection) runElection(game, c);
  }
  tickCharacters(game, c);
  if (typeof tickAgency === 'function') tickAgency(game, c);
  // Ruling houses (houses.js): families live on their own random stream and change nothing else.
  if (typeof tickHouses === 'function') tickHouses(game, c);
  tickCoalition(game, c);
  tickResearch(game, c);
  tickMovements(game, c);
  tickLaws(game, c);
  if (typeof tickRegimes === 'function') tickRegimes(game, c);
  tickArena(game, c);
  tickMobilization(game, c);
  // Notable people, the memory of defeat and its demagogues (figures.js, revanchism.js).
  if (typeof tickFigures === 'function') { tickFigures(game, c); tickWarHeroes(game, c); }
  if (typeof tickRevanchism === 'function') { tickRevanchism(game, c); tickDemagogue(game, c); }
  if (!isPlayer(game, c)) { aiPolicy(game, c); aiShock(game, c); aiDomestic(game, c); }
  // Promises made to interest groups are kept or broken (laws.js).
  tickPromises(game, c);
  // National goals offered, met, missed or slipping (journal.js).
  if (typeof tickJournal === 'function') tickJournal(game, c);
  if (typeof tickTreaty === 'function') tickTreaty(game, c);
  checkCrisis(game, c);
}

// ------------------------------------------------------------------ main tick

// The systems of the world, each with its rhythm (time.js), in the order they run
// within a step (ROADMAP, "Time and pacing", stage 2). Weekly: market clearing and
// trade, payments and currencies, trade flows, money and credit (bank runs
// included). Monthly: production and pops' demand, the month's accounts (incomes,
// wages, savings), society, the budget and politics. Yearly: unification.
// On the first week of a month the monthly systems run in their place in the
// order, so production comes before that week's market and the accounts after it.
const SYSTEMS = [
  { id: 'setup', every: RHYTHM.MONTH, run(game) {
    const D = difficulty(game);
    for (const c of game.countries) c.aiArmyBonus = c.id === game.player ? 0 : D.aiArmy;
    refreshCores(game);
  } },
  // Bad harvests, before the month's production (society.js).
  { id: 'harvests', every: RHYTHM.MONTH, run(game) { if (typeof tickHarvests === 'function') tickHarvests(game); } },
  { id: 'production', every: RHYTHM.MONTH, run: game => tickProduction(game, false) },
  { id: 'markets', every: RHYTHM.WEEK, run: game => clearMarkets(game, game.countries.filter(c => c.alive)) },
  { id: 'accounts', every: RHYTHM.MONTH, run: game => tickAccounts(game, false) },
  { id: 'payments', every: RHYTHM.WEEK, run(game) { if (typeof tickPayments === 'function') tickPayments(game); } },
  { id: 'peoples', every: RHYTHM.MONTH, run: game => tickPeoples(game) },
  { id: 'famine', every: RHYTHM.MONTH, run(game) { if (typeof tickFamine === 'function') tickFamine(game); } },
  { id: 'removal', every: RHYTHM.MONTH, run(game) { if (typeof tickRemoval === 'function') tickRemoval(game); } },
  // Crackdowns, purges, states of emergency and the prisons (crackdown.js).
  { id: 'crackdown', every: RHYTHM.MONTH, run(game) { if (typeof tickCrackdowns === 'function') tickCrackdowns(game); } },
  // Expeditions to unclaimed land, and the garrisons that hold it (colonize.js); nothing without unclaimed land.
  { id: 'colonize', every: RHYTHM.MONTH, run(game) { if (typeof tickColonize === 'function') tickColonize(game); } },
  { id: 'refugees', every: RHYTHM.MONTH, run(game) { if (typeof tickRefugees === 'function') tickRefugees(game); } },
  { id: 'society', every: RHYTHM.MONTH, run: game => tickSociety(game) },
  // The churches' money and the schools: who pays for which schoolrooms, who is taught (faith.js).
  { id: 'faith', every: RHYTHM.MONTH, run(game) { if (typeof tickFaith === 'function') tickFaith(game); } },
  // Who trades with whom: accounting on this month's trade, read before any bloc membership changes (tradeflows.js).
  { id: 'tradeflows', every: RHYTHM.WEEK, run(game) { if (typeof tickTradeFlows === 'function') tickTradeFlows(game); } },
  // Each week's trade folded into the table of who trades with whom that spheres of influence read (spheres.js).
  { id: 'sphereTrade', every: RHYTHM.WEEK, run(game) { if (typeof tickSphereTrade === 'function') tickSphereTrade(game); } },
  // The way each flow's goods travel, its distance, days and carriage: accounting on the trade flows (freight.js).
  { id: 'freight', every: RHYTHM.MONTH, run(game) { if (typeof tickFreight === 'function') tickFreight(game); } },
  { id: 'universities', every: RHYTHM.MONTH, run(game) { for (const c of game.countries) if (c.alive) tickUniversities(game, c); } },
  { id: 'ideas', every: RHYTHM.MONTH, run: game => tickIdeas(game) },
  // Once a year, in July; it was written as a monthly step and keeps that step.
  { id: 'unification', every: RHYTHM.YEAR, phase: 6, step: RHYTHM.MONTH, run: game => tickUnification(game) },
  // Money, prices and interest rates, then the banks: lending, defaults, bank runs (money.js, credit.js).
  { id: 'money', every: RHYTHM.WEEK, run(game) { for (const c of game.countries) if (c.alive) { tickMoney(game, c); tickCredit(game, c); } } },
  { id: 'nations', every: RHYTHM.MONTH, run(game) { for (const c of game.countries) if (c.alive) tickCountry(game, c); } },
  { id: 'wars', every: RHYTHM.MONTH, run: game => tickWars(game) },
  { id: 'worldwars', every: RHYTHM.MONTH, run(game) { if (typeof tickWorld === 'function') tickWorld(game); } },
  { id: 'balance', every: RHYTHM.MONTH, run: game => tickBalance(game) },
  { id: 'subjects', every: RHYTHM.MONTH, run: game => tickSubjects(game) },
  { id: 'empire', every: RHYTHM.MONTH, run: game => aiEmpire(game) },
  { id: 'blocs', every: RHYTHM.MONTH, run: game => tickBlocs(game) },
  // Each quarter: spheres of influence from debts, trade, pacts, ideas, kinship and memory, and the great powers they help earn (spheres.js).
  { id: 'spheres', every: 3 * RHYTHM.MONTH, run(game) { if (typeof refreshSpheres === 'function') refreshSpheres(game); } },
  { id: 'federal', every: RHYTHM.MONTH, run: game => tickFederal(game) },
  { id: 'civilwars', every: RHYTHM.MONTH, run(game) { if (typeof tickCivilWars === 'function') tickCivilWars(game); } },
  { id: 'reparations', every: RHYTHM.MONTH, run: game => tickReparations(game) },
  // Loans' conditions: goods shipped for tied loans, budget ceilings, repudiations, bailouts offered (loanterms.js).
  { id: 'loanterms', every: RHYTHM.MONTH, run(game) { if (typeof tickLoanTerms === 'function') tickLoanTerms(game); } },
  // Peace treaties: deliveries in kind, defaults, clauses that run out, treaties kept or torn up (treaties.js).
  { id: 'treaties', every: RHYTHM.MONTH, run(game) { if (typeof tickTreaties === 'function') tickTreaties(game); } },
  { id: 'diplomacy', every: RHYTHM.MONTH, run: game => tickDiplomacy(game) },
  // Great-power crises over a third nation: demands, sides, conferences, back-downs and wars (greatcrises.js).
  { id: 'gpcrises', every: RHYTHM.MONTH, run(game) { if (typeof tickGreatCrises === 'function') tickGreatCrises(game); } },
  // Other nations ask for loans, arms, mediation, relief and alliances, or press claims (approaches.js).
  { id: 'approaches', every: RHYTHM.MONTH, run(game) { if (typeof tickApproaches === 'function') tickApproaches(game); } },
  // Royal houses offer, answer and hold marriages across borders (matches.js), on the families' own stream.
  { id: 'matches', every: RHYTHM.MONTH, run(game) { if (typeof tickMatches === 'function') tickMatches(game); } },
  // Blockades by the side stronger at sea, the AI's embargoes declared and lifted (embargo.js); the markets read them.
  { id: 'embargoes', every: RHYTHM.MONTH, run(game) { if (typeof tickEmbargoes === 'function') tickEmbargoes(game); } },
  // Know-how from abroad, along the machines bought, the skilled workers arriving and the students sent (techspread.js).
  { id: 'techspread', every: RHYTHM.MONTH, run(game) { if (typeof tickTechSpread === 'function') tickTechSpread(game); } },
  // Merchant fleets (fleets.js): ships worn out, seized by blockaders, built in the yards and paid for; owners paid out.
  { id: 'fleets', every: RHYTHM.MONTH, run(game) { if (typeof tickFleets === 'function') tickFleets(game); } },
  { id: 'politics', every: RHYTHM.MONTH, run(game) { for (const c of game.countries) if (c.alive) tickPolitics(game, c); } },
  { id: 'player', every: RHYTHM.MONTH, run(game) { if (game.player >= 0 && game.countries[game.player].alive) playerMonthly(game); } },
  // The end date: the final chapter of the history book, once (the game plays on).
  { id: 'endDate', every: RHYTHM.MONTH, run: game => checkEndDate(game) },
  // Reconcile any post-budget treasury outlays (diplomacy, events, civil wars, tributes) with real debt holders,
  // and refresh trade openness after diplomacy/wars/laws so weekly markets and the Trade tab stay in sync.
  { id: 'debtSync', every: RHYTHM.MONTH, run(game) { for (const c of game.countries) if (c.alive) { if (typeof reconcileDebtHolders === 'function') reconcileDebtHolders(game, c); if (c.econ && typeof computeTradeOpenness === 'function') { c.econ.tau = computeTradeOpenness(game, c); c.econ.tauX = computeTradeOpenness(game, c, true); } } } },
  // Named firms (firms.js), once the month's closures, bankruptcies and conquests are done: their books from the
  // month's production, their money, and each quarter what they build, buy and whether they fail.
  { id: 'firms', every: RHYTHM.MONTH, run(game) { if (typeof tickFirms === 'function') tickFirms(game); } },
  // Histories are kept per month.
  { id: 'history', every: RHYTHM.MONTH, run: game => recordHistory(game) },
  // Families to follow (households.js): the month read into a few named households' lives. Their own random
  // stream; nothing outside game.households changes.
  { id: 'households', every: RHYTHM.MONTH, run(game) { if (typeof tickHouseholds === 'function') tickHouseholds(game); } },
  // What changed this month and why, for the player (changes.js); reads only, after everything else.
  { id: 'changes', every: RHYTHM.MONTH, run(game) { if (typeof tickChanges === 'function') tickChanges(game); } },
];

// One step of the game (a month today; a week once markets run weekly).
// Returns true when the step started a new month.
// The end date (createGame, eras.js endYear): once the year comes, the player's history book opens as the final
// chapter with its verdict, once; the game plays on.
function checkEndDate(game) {
  if (!game.endYear || game.endReached != null) return;
  if (startYearOf(game) + yearsOf(game.month) < game.endYear) return;
  game.endReached = game.month;
  logNews(game, `The year ${game.endYear} has come. The century is written; the history book closes its final chapter.`, 'info');
  if (game.player >= 0) game.pending.push({ type: 'endDate', year: game.endYear });
}

function stepGame(game) {
  if (game.over) return false;
  const done = runSchedule(game, SYSTEMS);
  // A decision put to the player this step resets the event cadence's quiet count (events.js).
  if (typeof noteDecisions === 'function') noteDecisions(game);
  return done;
}

// Run the game on to the start of the next month.
function tick(game) {
  if (game.over) return;
  while (!stepGame(game) && !game.over);
}

// Monthly series cover the last 20 years; yearly series (each January) cover
// the whole game. The player's nation records extra detail for the ledger.
const HIST_MONTHS = 240;
function recordHistory(game) {
  const push = (o, k, v) => { (o[k] || (o[k] = [])).push(v); if (o[k].length > HIST_MONTHS) o[k].shift(); };
  const r1 = v => Math.round(v * 10) / 10;
  for (const c of game.countries) {
    if (!c.alive) continue;
    const H = c.hist;
    push(H, 'approval', Math.round(c.approval));
    push(H, 'stability', Math.round(c.stability));
    push(H, 'gdp', r1(c.gdp));
    push(H, 'pop', Math.round(c.pop / 1e4) / 100);
    push(H, 'sol', r1(c.econ.avgSol));
    push(H, 'pl', Math.round((c.econ.pl || 1) * 1e4) / 1e4);
    push(H, 'rgdp', r1(yearlyOf(c.econ.gdpRealM || c.econ.gdpM) / 1e6));
    push(H, 'credit', Math.round((c.econ.credit || 0) / Math.max(1, yearlyOf(c.econ.gdpRealM || c.econ.gdpM)) * 1000) / 10);
    push(H, 'conf', Math.round((c.econ.conf || 1) * 100));
    if (c.id === game.player) {
      // Keep the player's series aligned with the shared ones.
      for (const k of ['unrest', 'treasury', 'army', 'unemp', 'revenue', 'spend', 'infl', 'rate', 'rwage', 'gini', 'tradeBalance']) if (!H[k]) H[k] = new Array(Math.max(0, H.gdp.length - 1)).fill(null);
      push(H, 'unrest', Math.round(c.unrest));
      push(H, 'treasury', Math.round(c.treasury * 100) / 100);
      push(H, 'army', Math.round(c.army / 1000));
      push(H, 'unemp', Math.round(c.econ.unemployment * 1000) / 10);
      push(H, 'infl', Math.round(inflationYoY(c) * 1000) / 10);
      push(H, 'rate', Math.round((c.econ.rate || 0) * 1000) / 10);
      push(H, 'rwage', Math.round((c.econ.realWage || 1) * 1000) / 10);
      push(H, 'gini', Math.round((c.gini || 0) * 1000) / 10);
      push(H, 'revenue', c.budget ? Math.round(c.budget.revenue * 1000) / 1000 : 0);
      push(H, 'spend', c.budget ? Math.round((c.budget.spend + c.budget.interest) * 1000) / 1000 : 0);
      push(H, 'tradeBalance', Math.round((c.econ.tradeBalance || 0) * 1000) / 1000);
    }
    if (game.month % 12 === 0) {
      const Y = c.histY || (c.histY = { month: [], gdp: [], pop: [], sol: [], approval: [], stability: [] });
      Y.month.push(game.month); Y.gdp.push(r1(c.gdp)); Y.pop.push(Math.round(c.pop / 1e4) / 100); Y.sol.push(r1(c.econ.avgSol));
      Y.approval.push(Math.round(c.approval)); Y.stability.push(Math.round(c.stability));
    }
  }
  const W = game.worldMarket;
  if (W && W.prices) {
    const P = game.priceHist || (game.priceHist = {});
    for (const k in GOODS) if (W.prices[k] != null) push(P, k, r1(W.prices[k]));
  }
}

function playerMonthly(game) {
  const c = game.countries[game.player];
  game.playerMonths = (game.playerMonths || 0) + 1;
  if (c.stability < CRISIS_LEVEL && !c.flags.warned) {
    c.flags.warned = true;
    notify(game, 'The Nation Is in Crisis', `Stability has fallen to ${Math.round(c.stability)}. Every month there is a real chance of a coup, a revolution or the government collapsing. Shore up your power base, crack down, or win back the public, and do it fast.`);
  } else if (c.stability > CRISIS_LEVEL + 7) c.flags.warned = false;
  runScheduledEvents(game, c);
  const learning = game.campaign && !game.campaign.ended && game.campaign.step < 7;
  if (!learning && !game.pending.some(p => p.type !== 'toast') && game.rng.chance(playerEventChance(game))) maybeEvent(game, c);
}

function setPlayer(game, id) {
  game.player = id;
  const c = game.countries[id];
  game.playerMonths = 0;
  game.lastDecision = game.month;
  logNews(game, `A new chapter begins for ${formalName(c)}.`, 'info', [id]);
}

// The player's slider moves this month, with a picture of the nation before the first of them
// (choiceSnapshot, dilemmas.js), so the Economy tab can show what actually happened since. Only the
// player's: AI governments keep none, and nothing in the simulation reads it.
function notePolicyChoice(game, c) {
  if (typeof choiceSnapshot !== 'function') return;
  const P = c.policyChoice;
  if (P && P.month === game.month) return;
  c.policyChoice = { month: game.month, from: Object.assign({}, c.policy), then: choiceSnapshot(game, c) };
}

// Which sliders the player moved in a recorded month, from what to what (read-only).
function policyChoiceMoves(c, rec) {
  if (!rec || !rec.from) return [];
  const to = rec.to || c.policy, out = [];
  for (const k in rec.from) {
    if (typeof rec.from[k] !== 'number' || typeof to[k] !== 'number') continue;
    const step = POLICY_LIMITS[k] ? POLICY_LIMITS[k].step : 0.1;
    if (Math.abs(to[k] - rec.from[k]) >= step * 0.5) out.push({ key: k, from: rec.from[k], to: to[k] });
  }
  return out;
}

function setPolicy(game, key, value) {
  const c = game && game.countries[game.player];
  if (!c || !isFinite(value)) return false;
  if (POLICY_LIMITS[key] || key === 'moneyGrowth') notePolicyChoice(game, c);
  if (POLICY_LIMITS[key]) {
    const v = clamp(value, POLICY_LIMITS[key].min, POLICY_LIMITS[key].max);
    // Beyond what the ministries may change in a budget year, the move is drafted for a budget bill (budgetbill.js).
    c.policy[key] = typeof budgetSlider === 'function' ? budgetSlider(game, c, key, v) : v;
  }
  else if (key === 'moneyGrowth') c.policy[key] = clamp(value, 0, 40);
  else return false;
  c.policyChoice.to = Object.assign({}, c.policy);
  return true;
}

function resetPolicy(game, policy) {
  const c = game && game.countries[game.player];
  if (c && policy) Object.assign(c.policy, policy);
  // Putting the sliders back discards the draft budget too, unless it is already before the house.
  if (c && !c.budgetBill) c.budgetDraft = null;
  // Back where the month began: nothing was chosen after all.
  const P = c && c.policyChoice;
  if (P && P.month === game.month) { P.to = Object.assign({}, c.policy); if (!policyChoiceMoves(c, P).length) c.policyChoice = null; }
}

function setMonetize(game, on) {
  const c = game && game.countries[game.player];
  if (!c) return false;
  c.policy.monetize = on == null ? !c.policy.monetize : !!on;
  return c.policy.monetize;
}

function takePending(game) {
  const toasts = [], rest = [];
  for (const it of game.pending) { if (it.type === 'toast') toasts.push(it); else rest.push(it); }
  const next = rest.shift() || null;
  game.pending = rest;
  return { toasts, next };
}

function continueRegime(game) { if (game) game.playerMonths = 0; }
function leaveNation(game) { if (game) game.player = -1; }

// ------------------------------------------------------------------ player actions
// costOk, payCost, checkAction, listActions and performAction live in actions.js.

const free = c => GOVS[c.gov].elections === 'free';
const CRISIS_LEVEL = 30;

// The government's own actions at home (retiring political capital, part 5). None costs political
// capital: each costs what it really costs (money, freedom, legitimacy, the people it hits), and can
// be taken again only after a wait (`wait`, months). Some act through real things: a crackdown on the
// radical movements, an anti-corruption drive on the officials who take, a purge on the disloyal
// generals, liberalizing reforms through the press and assembly laws, propaganda through the press (state media's
// reach, or the papers' attitudes), the rally through the nationalist movement.
const DOMESTIC_ACTIONS = registerActionTable('dom', [
  {
    id: 'propaganda', name: 'Propaganda Campaign', money: 0.002, wait: 12, log: true,
    desc: 'Where the state runs the press, its message reaches as many as can read it (or own a radio): approval for 6 months. Where papers are licensed or free, the government plants stories and buys advertising: each paper warms to us (less under a free press), and the direct effect is smaller. The public drifts toward the regime\'s ideology. Costs 0.2% of GDP; once a year.',
    check: () => null,
    run(game, c) {
      const k = typeof pressStrength === 'function' ? pressStrength(c) : 0;
      const radio = hasTech(c, 'broadcasting');
      // Who the message reaches: the literate, or everyone once there is broadcasting.
      const reach = radio ? 1.2 : clamp(0.4 + (c.econ.literacy || 0.3), 0.5, 1.1);
      const v = 8 * reach * (1 - 0.7 * k);
      addMod(c, 'approval', Math.round(v * 10) / 10, 6, 'Propaganda');
      addMod(c, 'propaganda', 1, 6, 'Propaganda');
      let papers = 0;
      if (k > 0) for (const b of c.barons || []) { b.attitude = clamp(b.attitude + 0.25 * (1 - 0.5 * k), -1, 1); papers++; }
      if (free(c)) adjust(c, { freedom: -2 });
      return k === 0 ? `The state's papers${radio ? ' and radio' : ''} carry the government's message to ${radio ? 'every home' : 'every reader'}.` : `The government plants stories and buys advertising${papers ? `: ${papers} paper${papers > 1 ? 's' : ''} soften${papers > 1 ? '' : 's'} their tone` : ''}${k >= 1 ? ', though a free press resents being managed' : ''}.`;
    },
  },
  {
    // An operation, not a decree (crackdown.js): a third of the police, paid by the month, arrest the organizers
    // province by province as far as the state's hold reaches.
    id: 'crackdown', name: 'Crack Down on Dissent', wait: 12, log: true,
    desc: (game, c) => 'Send the police after the most radical movements (up to two), where they organize. Over months they arrest the organizers, as far as the state holds each province; those arrested go to prison, their cells go quiet, and the movement nurses a grudge for as long as they are held. A radical movement fights back. Freedom and the intelligentsia suffer; far costlier in a free society. The police are paid by the month. Once a year.' + (game && c && !c.crackdown && typeof crackdownPreviewText === 'function' ? crackdownPreviewText(game, c, crackdownTargets(c)) : ''),
    check: (game, c) => crackdownWhyNot(game, c, crackdownTargets(c)),
    run(game, c) { return startCrackdown(game, c, crackdownTargets(c)); },
  },
  {
    id: 'reforms', name: 'Liberalizing Reforms', wait: 12, log: true,
    desc: 'Put the next freedom before parliament (or the power base): a licensed press instead of state media, then a free press, the right to meet, the right to protest. It passes or fails like any bill, and each interest group reacts to the law itself. Political prisoners are released: the liberal movement cools.',
    check: (game, c) => (c.reform ? 'Another reform is already under way.' : !studentsDemand(c) ? 'Our laws already guarantee a free press and the right to protest.' : null),
    run(game, c) {
      const d = studentsDemand(c);
      const r = proposeLaw(game, c, d.cat, d.opt);
      const L = c.movements && c.movements.liberal;
      if (L) L.radicalism = clamp(L.radicalism - 8, 0, 100);
      // The political prisoners of the liberal movement go home (crackdown.js).
      if (typeof amnesty === 'function') amnesty(game, c, ['liberal']);
      adjust(c, { intelligentsia: 4 });
      return r.ok ? `A bill for ${d.what} goes forward, and political prisoners are released.` : r.msg;
    },
  },
  {
    id: 'anticorruption', name: 'Anti-Corruption Drive', money: 0.003, wait: 24, log: true,
    desc: 'Investigators go after the corrupt ministers and generals: those caught lose their posts, what they took goes back to the treasury, and corruption falls with each. Their friends at court remember; business is wary. Costs 0.3% of GDP; once in two years.',
    check: () => null,
    run(game, c) {
      const caught = anticorruptionTargets(c);
      let back = 0;
      for (const ch of caught) {
        back += ch.wealth || 0; ch.wealth = 0;
        const post = POST_KEYS.find(p => c.cabinet[p] === ch);
        if (post) c.cabinet[post] = null;
        else c.generals = (c.generals || []).filter(g => g !== ch);
        if (typeof onDismissed === 'function') onDismissed(game, c, ch);
        if (ch.faction && c.factions[ch.faction] != null) c.factions[ch.faction] = clamp(c.factions[ch.faction] - 4, 0, 100);
      }
      if (typeof adjustTreasury === 'function') adjustTreasury(game, c, back);
      else c.treasury += back;
      while ((c.generals || []).length < 3) c.generals.push(makeGeneral(game, c));
      adjust(c, { corruption: -Math.min(16, 3 + 4 * caught.length), business: -3, approval: caught.length ? 3 : 0 });
      if (!caught.length) return 'Investigators descend on the ministries and find little to show for it.';
      return `Investigators catch ${listNames(caught.map(x => x.name))}${back > 0 ? `, and ${fmtMoney(back)} goes back to the treasury` : ''}.`;
    },
  },
  {
    id: 'rally', name: 'Nationalist Rally', wait: 12, log: true,
    desc: 'The government calls the nation into the streets behind it: the nationalist movement grows but follows the government\'s lead for a while (radicalism falls), and the fervor lifts approval for 4 months, the more the larger the movement. The officers approve; every neighbor takes offence (relations −10), and the public grows more authoritarian. Once a year.',
    check: () => null,
    run(game, c) {
      const N = ensureMovements(c).nationalist;
      N.support = Math.min(60, N.support + 3);
      N.radicalism = clamp(N.radicalism - 8, 0, 100);
      // The crowd's fervor is as large as the nationalist camp the rally draws on.
      const fervor = Math.round(clamp(3 + N.support / 3, 3, 10));
      addMod(c, 'approval', fervor, 4, 'Nationalist fervor');
      adjust(c, { military: 5, auth: 0.03, econ: 0.01 });
      for (const n of getNeighbors(game, c.id)) addRel(game, c.id, n, -10);
      return `Crowds wave flags and chant for national greatness: the ${MOVEMENTS.nationalist.name} swells to ${Math.round(N.support)}% and marches behind the government, for now.`;
    },
  },
  {
    id: 'purge', name: 'Purge the Officer Corps', wait: 24, log: true,
    desc: (game, c) => 'Order the security police to arrest the generals whose loyalty is doubtful (under 50), one a month. Any of them who gets word of it first may strike with the units that follow him, or flee abroad. Those taken go to prison, their units are broken up (the army shrinks 6% for each, at most 20%), handpicked men replace them, and the officer corps is shaken. Once in two years.' + (game && c && typeof purgePreviewText === 'function' ? purgePreviewText(game, c) : ''),
    check: (game, c) => purgeWhyNot(game, c),
    run(game, c) { return startPurge(game, c); },
  },
  {
    id: 'campaign', name: 'Election Campaign', money: 0.003, wait: 6, log: true,
    desc: 'Boost your party in the polls. The effect fades over the following months. Costs 0.3% of GDP.',
    check: (game, c) => (free(c) ? null : 'hidden'),
    run(game, c) { const p = rulingPartyObj(c); p.boost += 0.25; return `${p.name} launches a nationwide campaign.`; },
  },
  {
    id: 'snap', name: 'Call Snap Election', wait: 12, log: true,
    desc: (game, c) => {
      const O = game && c && typeof snapOutlook === 'function' ? snapOutlook(game, c) : null;
      const polls = O ? ` Polls today: ${rulingPartyObj(c).name} ${Math.round(O.poll * 100)}%, about ${O.projected} seats (now ${O.now}; a majority is ${MAJORITY}). Votes swing on the day. Our mandate is ${mandateWord(O.mandate)}; a win renews it with a fresh honeymoon (+${MANDATE.HONEYMOON}).` : '';
      return `Hold an election in two months. Win it to renew your mandate and legitimacy; lose it and you are out.${polls}`;
    },
    check: (game, c) => (!free(c) ? 'hidden' : c.emergency ? 'Elections are suspended.' : c.nextElection - game.month <= 4 ? 'An election is already imminent.' : null),
    run(game, c) { c.nextElection = game.month + 2; c.snapCalled = game.month; return 'Parliament is dissolved. The country goes to the polls in two months.'; },
  },
  {
    id: 'fraud', name: 'Rig the Next Election', wait: 0, log: true,
    desc: 'Stuff the ballot boxes: about +18% for your party. 35% chance of exposure (stability −15, legitimacy −25, intelligentsia −20).',
    check: (game, c) => (!free(c) ? 'hidden' : c.flags.fraud ? 'Already arranged.' : null),
    run(game, c) { c.flags.fraud = true; return 'Trusted officials are placed in the electoral commission.'; },
  },
  {
    id: 'emergency', name: 'Declare State of Emergency', wait: 0, log: true,
    desc: (game, c) => 'Suspend elections indefinitely and put police and soldiers on the streets: one man for every 170 people, paid every month it lasts, the soldiers missing from the army. The streets calm over three months (unrest up to −15) as far as the men cover the country; freedom, legitimacy and the intelligentsia\'s loyalty fall while it lasts. With too few men, or officers who will not send theirs, it lapses.' + (game && c && typeof emergencyPreviewText === 'function' ? emergencyPreviewText(game, c) : ''),
    check: (game, c) => (!free(c) || c.emergency ? 'hidden' : null),
    run(game, c) { return declareEmergency(game, c); },
  },
  {
    id: 'endEmergency', name: 'End State of Emergency', wait: 0, log: true,
    desc: 'Restore normal constitutional rule and send the men back to their barracks. Elections will be held within three months.',
    check: (game, c) => (c.emergency ? null : 'hidden'),
    run(game, c) { return liftEmergency(game, c); },
  },
]);

// AI governments take the rebuilt actions by their situation and their politics (rule 6).
// A regime without free elections purges its officers when a general's loyalty has sunk toward
// a coup (under 30), more readily under a paranoid or authoritarian ruler; a government with an
// honest or reforming leader (not one who skims himself) runs an anti-corruption drive when
// corruption is high and there are officials to catch. Chances are per year.
// The three that answer public anger (aiDomesticPublic):
// Each reads the regime's own politics (its type's lean), not the public's mood.
// - Liberalizing reforms, when the liberal movement is as large and angry as the students who march
//   for it (support 12%, radicalism 45): a government that leans liberal, answers to voters or has a
//   reforming leader puts the next freedom to a vote; a repressive one mostly cracks down instead
//   (movements.js), so the same pressure ends in a bill in one country and in arrests in another.
// - Propaganda, when approval sinks under 45 and the treasury can pay for it: most readily where the
//   state runs the press (its message reaches every reader) and under authoritarian rulers.
// - A nationalist rally, when approval is low and the government leans authoritarian or its leader
//   is a militarist, populist or charismatic: the nationalist camp (3% at least) is its crowd, and it offends
//   every neighbor, so a diplomat or cautious leader rarely calls one.
const AI_DOMESTIC = { PURGE: 0.6, DRIVE: 0.25, REFORM: 0.5, PROPAGANDA: 0.5, RALLY: 0.25, SNAP: 0.8 };

// An early election to renew the mandate (Political economy, step 5's mandate; design rule 6: the AI
// plays the same game). A free state's AI government calls one when the polls promise its party a
// majority of its own, or a big gain toward one, and it needs it: it governs without a majority, its
// mandate has worn thin, or parliament has voted a budget down and another defeat would bring it down. The polls are only
// polls: on the day votes swing (runElection), so a government can call an election and lose it.
const SNAP = { MIN_LEFT: 18, MARGIN: 4, GAIN: 25, FLOOR: 85, CAUTIOUS: 0.5 };
function snapOutlook(game, c) {
  if (!free(c) || c.emergency || !c.lastElection || c.lastElection.sham) return null;
  const polls = computePolls(c), i = c.parties.findIndex(p => p.id === c.rulingParty);
  if (i < 0) return null;
  const projected = allocateSeats(polls, 200, 0.03)[i], now = seatsOf(c.lastElection)[c.rulingParty] || 0;
  return { poll: polls[i], projected, now, mandate: mandateOf(game, c), notice: typeof budgetOnNotice === 'function' && budgetOnNotice(game, c) };
}
function aiSnapWill(game, c) {
  if (c.nextElection == null || c.nextElection - game.month < SNAP.MIN_LEFT) return 0;
  const O = snapOutlook(game, c);
  if (!O) return 0;
  const majority = O.projected >= MAJORITY + SNAP.MARGIN, gain = O.now < MAJORITY && O.projected >= Math.max(SNAP.FLOOR, O.now + SNAP.GAIN);
  if (!majority && !gain) return 0;
  const need = (O.now < MAJORITY ? 1 : 0) + clamp(-O.mandate - 0.1, 0, 1) + (O.notice ? 0.5 : 0);
  if (need <= 0) return 0;
  const lt = (c.leader && c.leader.traits) || [];
  return AI_DOMESTIC.SNAP * need * clamp((O.projected - O.now) / 30, 0.3, 1.5) * (lt.includes('cautious') ? SNAP.CAUTIOUS : 1);
}

function aiReformWill(c) {
  if (c.reform || !studentsDemand(c)) return 0;
  const Lm = ensureMovements(c).liberal;
  if (Lm.support < 12 || Lm.radicalism < 45) return 0;
  const lt = (c.leader && c.leader.traits) || [];
  const lean = clamp(0.6 - GOVS[c.gov].auth, 0.1, 1.6);
  return AI_DOMESTIC.REFORM * lean * (lt.includes('reformer') ? 2 : 1) * (lt.includes('paranoid') || lt.includes('cruel') ? 0.4 : 1)
    * (free(c) ? 1.5 : 1) * (repressionOf(c) >= 1.2 ? 0.3 : 1) * clamp(Lm.support / 15, 0.8, 2);
}
function aiPropagandaWill(c) {
  const low = clamp((45 - c.approval) / 20, 0, 1.5);
  if (!low || boomDebt(c) > 1) return 0;
  const k = typeof pressStrength === 'function' ? pressStrength(c) : 0;
  return AI_DOMESTIC.PROPAGANDA * low * (1.5 - k) * clamp(0.8 + GOVS[c.gov].auth * 0.5, 0.4, 1.3);
}
function aiRallyWill(c) {
  const low = clamp((45 - c.approval) / 20, 0, 1.5);
  if (!low) return 0;
  const lt = (c.leader && c.leader.traits) || [];
  const taste = clamp(GOVS[c.gov].auth + 0.2, 0, 1.2) + (lt.includes('militarist') || lt.includes('populist') || lt.includes('charismatic') ? 0.5 : 0);
  const shy = lt.includes('diplomat') || lt.includes('cautious') ? 0.3 : 1;
  const N = ensureMovements(c).nationalist;
  if (N.support < 3) return 0; // no nationalist camp to fill the streets
  const camp = clamp(N.support / 8, 0.3, 1.5);
  return AI_DOMESTIC.RALLY * low * taste * shy * camp;
}
function aiDomesticPublic(game, c) {
  const opts = [['reforms', aiReformWill(c)], ['propaganda', aiPropagandaWill(c)], ['rally', aiRallyWill(c)]];
  for (const [id, will] of opts) if (will > 0 && game.rng.chance(perYear(will))) doDomestic(game, c, id);
}
function aiDomestic(game, c) {
  const L = c.leader;
  const lt = (L && L.traits) || [];
  if (!free(c) && (c.generals || []).some(g => g.loyalty < 30)) {
    const will = AI_DOMESTIC.PURGE * (lt.includes('paranoid') ? 1.6 : 1) * clamp(0.5 + Math.max(0, c.ideo.auth), 0.5, 1.5);
    if (game.rng.chance(perYear(will))) { const r = doDomestic(game, c, 'purge'); if (r.ok) return; }
  }
  if ((c.corruption || 0) > 40 && !(L && (lt.includes('corrupt') || L.goal === 'wealth')) && anticorruptionTargets(c).length) {
    const will = AI_DOMESTIC.DRIVE * (lt.includes('honest') || lt.includes('reformer') ? 2 : 1) * clamp((c.corruption - 30) / 30, 0.3, 1.5);
    if (game.rng.chance(perYear(will))) doDomestic(game, c, 'anticorruption');
  }
  aiDomesticPublic(game, c);
  const snap = free(c) ? aiSnapWill(game, c) : 0;
  if (snap > 0 && game.rng.chance(perYear(snap))) {
    const O = snapOutlook(game, c);
    if (doDomestic(game, c, 'snap').ok) {
      if (game.stats) game.stats.snapElections = (game.stats.snapElections || 0) + 1;
      logNews(game, `${c.name}: the government gambles on an early election, with ${rulingPartyObj(c).name} at ${Math.round(O.poll * 100)}% in the polls${O.now < MAJORITY ? ' and no majority of its own' : O.notice ? ' after parliament voted its budget down' : ' and its mandate worn thin'}.`, 'election', [c.id]);
    }
  }
}

// "A, B and C".
function listNames(xs) { return xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]; }

// Who an anti-corruption drive catches: corrupt ministers and generals, and those who have been
// skimming the treasury (agency.js), the ones who took most first; at most three.
function anticorruptionTargets(c) {
  const pool = POST_KEYS.map(p => c.cabinet[p]).filter(Boolean).concat(c.generals || []);
  return pool.filter(ch => (ch.traits && ch.traits.includes('corrupt')) || (ch.wealth || 0) > 0)
    .sort((a, b) => (b.wealth || 0) - (a.wealth || 0)).slice(0, 3);
}

// Months until a domestic action can be taken again.
function domesticWait(game, c, a) { return actionWait(game, c, a, null, { scope: 'dom' }); }

function domesticActionList(game, c) { return listActions(game, c, DOMESTIC_ACTIONS, null, { scope: 'dom' }); }

function performDomestic(game, id) { return doDomestic(game, game.countries[game.player], id); }

// A domestic action by any government, the player's or an AI's (rule 6: the same costs and waits).
function doDomestic(game, c, id) { return performAction(game, c, DOMESTIC_ACTIONS, id, null, { scope: 'dom' }); }

const DIPLO_ACTIONS = registerActionTable('diplo', [
  {
    id: 'improve', name: 'Improve Relations', money: 0.001, wait: (game, c) => mandateWait(game, c, 6),
    desc: 'Embassies, gifts and state visits: +15 relations. Costs 0.1% of GDP; about every 6 months per nation (scaled by mandate).',
    targetKey: t => t && t.id,
    check: (game, c, t) => (atWarWith(game, c.id, t.id) ? 'hidden' : null),
    run(game, c, t) { const v = Math.round(15 * (c.cabinet ? clamp(1 + cabinetFx(c).embassy, 0.3, 1.7) : 1)); addRel(game, c.id, t.id, v); return `Relations with ${t.name} improve (+${v}).`; },
  },
  {
    id: 'denounce', name: 'Denounce', wait: (game, c) => mandateWait(game, c, 12),
    desc: 'Burn relations (−25) for +2 approval at home. Once a year per nation (scaled by mandate).',
    targetKey: t => t && t.id,
    check: (game, c, t) => (atWarWith(game, c.id, t.id) ? 'hidden' : null),
    run(game, c, t) { addRel(game, c.id, t.id, -25); adjust(c, { approval: 2 }); chronicle(game, 'denounced', [c.id, t.id], 0.5); return `We publicly denounce the ${formalName(t)}. They will remember it for years.`; },
  },
  {
    id: 'trade', name: 'Propose Trade Agreement', money: 0.0005, wait: (game, c) => mandateWait(game, c, 12),
    desc: 'Send a trade delegation (0.05% of GDP). Each side halves its tariff on the other\'s goods, so their buyers turn to each other\'s sellers and pay less for what they buy from each other; the treasuries give up that part of their tariff income. Needs relations of 20 or more; once a year per partner.',
    targetKey: t => t && t.id,
    check: (game, c, t) => (c.trade.includes(t.id) || atWarWith(game, c.id, t.id) ? 'hidden' : relation(game, c.id, t.id) < 20 ? 'Relations too low (need 20).' : null),
    run(game, c, t) {
      // They weigh it as AI nations weigh their own: by what each side sells the other (embargo.js, dealAppeal).
      const p = clamp((relation(game, c.id, t.id) - 10) / 40 * (c.cabinet ? clamp(1 + cabinetFx(c).embassy, 0.3, 1.7) : 1) * Math.sqrt(typeof dealAppeal === 'function' ? dealAppeal(game, c.id, t.id) : 1), 0.1, 0.95);
      if (!game.rng.chance(p)) { addRel(game, c.id, t.id, -3); return `${t.name} declines our trade proposal.`; }
      c.trade.push(t.id); t.trade.push(c.id); addRel(game, c.id, t.id, 8);
      logNews(game, `${c.name} and ${t.name} sign a trade agreement.`, 'diplo', [c.id, t.id]);
      return `${t.name} accepts! A trade agreement is signed.`;
    },
  },
  {
    id: 'cancelTrade', name: 'Cancel Trade Agreement', desc: 'End the trade agreement (−15 relations).',
    targetKey: t => t && t.id,
    check: (game, c, t) => (c.trade.includes(t.id) ? null : 'hidden'),
    run(game, c, t) { removeTrade(game, c.id, t.id); addRel(game, c.id, t.id, -15); return 'Trade agreement cancelled.'; },
  },
  {
    id: 'alliance', name: 'Propose Alliance', money: 0.001, wait: (game, c) => mandateWait(game, c, 18),
    desc: 'A defensive pact (0.1% of GDP for summit and liaison): obliges us to answer when they are attacked. Needs relations of 50 or more; every 18 months per partner.',
    targetKey: t => t && t.id,
    check: (game, c, t) => (c.allies.includes(t.id) || atWarWith(game, c.id, t.id) ? 'hidden' : relation(game, c.id, t.id) < 50 ? 'Relations too low (need 50).' : null),
    run(game, c, t) {
      const p = clamp((relation(game, c.id, t.id) - 40) / 45 - ideoDist(GOVS[c.gov], GOVS[t.gov]) * 0.2, 0.05, 0.95);
      if (!game.rng.chance(p)) return `${t.name} politely declines an alliance.`;
      c.allies.push(t.id); t.allies.push(c.id); addRel(game, c.id, t.id, 10);
      chronicle(game, 'alliance', [c.id, t.id], 0.4);
      logNews(game, `${c.name} and ${t.name} sign a defensive alliance.`, 'diplo', [c.id, t.id]);
      return `${t.name} accepts! We are now allies.`;
    },
  },
  {
    id: 'breakAlliance', name: 'Break Alliance', desc: 'Leave the alliance (−30 relations).',
    targetKey: t => t && t.id,
    check: (game, c, t) => (c.allies.includes(t.id) ? null : 'hidden'),
    run(game, c, t) { removeAlly(game, c.id, t.id); addRel(game, c.id, t.id, -30); return `We break our alliance with ${t.name}.`; },
  },
  {
    id: 'rebels', name: 'Fund Rebels', money: 0.004, wait: (game, c) => mandateWait(game, c, 18),
    desc: 'Arm insurgents in the target (0.4% of GDP; stability −12, unrest +15, and our arms strengthen any uprising for three years). 35% chance we are caught (−40 relations). Every 18 months per target.',
    targetKey: t => t && t.id,
    check: () => null,
    run(game, c, t) {
      adjust(t, { stability: -12, unrest: 15 });
      if (typeof noteRebelPatron === 'function') noteRebelPatron(game, t, c);
      let msg = `Arms and money flow to dissidents in ${t.name}.`;
      if (game.rng.chance(0.35)) { addRel(game, c.id, t.id, -40); chronicle(game, 'rebelsCaught', [c.id, t.id], 0.6); msg += ' Our involvement has been discovered!'; logNews(game, `${t.name} accuses ${c.name} of funding insurgents.`, 'diplo', [c.id, t.id]); }
      if (t.stability < CRISIS_LEVEL && game.rng.chance(0.45) && t.gov !== c.gov) {
        if (typeof triggerUprising === 'function') {
          const res = triggerUprising(game, t, { gov: c.gov, source: 'patron' });
          if (res && res.outcome === 'civilwar') msg += ` An uprising erupts into the ${res.war.name}!`;
          else if (res && res.outcome === 'stepdown') { addRel(game, c.id, t.id, 40); msg += ` The regime steps down! The ${formalName(t)} rises in its place.`; }
          else if (res && res.outcome === 'crushed') msg += ` An uprising breaks out, but the government crushes it.`;
        } else {
          changeGovernment(game, t, c.gov, 'revolution');
          addRel(game, c.id, t.id, 40);
          msg += ` The regime collapses! The ${formalName(t)} rises in its place.`;
        }
      }
      return msg;
    },
  },
  {
    id: 'backCivilWar', name: 'Send Arms & Funds',
    desc: 'Back this side in its civil war or war of secession (0.6% of GDP sent as funds and arms; +25 relations with them, −35 with their rival; once a year).',
    targetKey: t => t && t.id,
    check: (game, c, t) => (typeof canBackCivilWar === 'function' ? canBackCivilWar(game, c, t) : 'hidden'),
    run(game, c, t) { return backCivilWar(game, c, t, false).msg; },
  },
  {
    id: 'war', name: 'Declare War', wait: (game, c) => mandateWait(game, c, 6),
    desc: 'Invade a neighbor. Costs infamy, allies\' reaction and weariness; democracies dislike wars of aggression. A short cooldown follows each war.',
    check: (game, c, t) => {
      if (atWarWith(game, c.id, t.id) || t.overlord === c.id || c.overlord === t.id) return 'hidden';
      if (c.overlord != null) return 'Our overlord forbids us to start wars.';
      if (!getNeighbors(game, c.id).includes(t.id)) return 'Must share a border or a narrow strait.';
      if (c.allies.includes(t.id)) return 'They are our ally.';
      if (hasTruce(game, c.id, t.id)) return `Truce in effect until ${gameDate(game, truceUntil(game, c.id, t.id))}.`;
      return null;
    },
    run(game, c, t) { declareWar(game, c.id, t.id); return `We are at war with ${t.name}!`; },
  },
  {
    id: 'peace', name: 'Offer Peace',
    desc: 'Propose a white peace. Refusal costs standing (legitimacy −2, war exhaustion +2) and triggers a wait before new terms are heard.',
    targetKey: t => t && t.id,
    check: (game, c, t) => {
      if (!atWarWith(game, c.id, t.id)) return 'hidden';
      const w = peaceOfferWait(game, warBetween(game, c.id, t.id));
      return w > 0 ? `They rejected our last offer (${w} month${w > 1 ? 's' : ''} left).` : null;
    },
    run(game, c, t) { return offerPeace(game, warBetween(game, c.id, t.id).id).msg; },
  },
]);

function diploActionList(game, c, t) {
  return listActions(game, c, DIPLO_ACTIONS, t, { scope: 'diplo' });
}

function performDiplo(game, id, targetId) {
  return performAction(game, game.countries[game.player], DIPLO_ACTIONS, id, game.countries[targetId], { scope: 'diplo' });
}

// Remaking the state costs no political capital (stage 5): it is a bid carried out over months by people who
// are paid and can refuse (regimebid.js), and the state cannot be remade again within five years of the start.
const REGIME_GAP = 60; // months

function regimeMethod(from, to) {
  if (to === 'technocracy') return 'Install Directorate';
  if (to === 'corporateState') return 'Corporate takeover';
  if (to === 'councilRepublic') return 'Proclaim workers\' councils';
  if (to === 'oligarchy') return 'Commercial charter';
  if (GOVS[from].elections === 'free' && GOVS[to].elections !== 'free') return to === 'absMonarchy' ? 'Crown yourself' : 'Self-coup';
  if (GOVS[from].elections !== 'free' && GOVS[to].elections === 'free') return from === 'absMonarchy' && to === 'constMonarchy' ? 'Grant a constitution' : 'Democratic transition';
  if (to === 'absMonarchy') return 'Restore the crown';
  return 'Revolution from above';
}

// The odds a bid would have today (regimebid.js: who carries it out against who resists).
function regimeChance(c, to, game) {
  if (game && typeof bidOdds === 'function') return bidOdds(game, c, to).chance;
  const g = GOVS[to];
  const baseLoy = weightedLoyalty(c, g.base);
  const fit = 1 - Math.min(1, ideoDist(c.ideo, g) / 1.6);
  return clamp(0.1 + baseLoy / 100 * 0.5 + fit * 0.35 + (c.stability - 50) / 200, 0.05, 0.95);
}

function regimeOptions(game, c) {
  return GOV_ORDER.filter(k => k !== c.gov).map(k => {
    const why = regimeBidWhyNot(game, c, k);
    const kind = bidKind(c.gov, k);
    return { gov: k, method: regimeMethod(c.gov, k), chance: regimeChance(c, k, game), reason: why && why !== 'hidden' ? why : null, kind, months: REGIME_BID.PREP[kind], cost: bidMonthlyCost(c, kind) };
  });
}

// Remaking the state is no longer one roll of the dice: it starts a bid that is prepared, carried out and
// consolidated over months, by people who are paid and can refuse (regimebid.js).
function attemptRegimeChange(game, to) {
  return startRegimeBid(game, game.countries[game.player], to);
}

// --------------------------------------------------------- resolving player prompts

// Refusing to step down: the order it would make, what annulling the results costs at once, and the odds it sticks
// (the same numbers the election dialog shows and the bid then uses).
const REFUSAL_COST = { freedom: -10, intelligentsia: -20, approval: -15, legitimacy: -10 };
function refusalTarget(c, game) { const to = c.ideo.econ < -0.3 ? 'communist' : c.ideo.auth > 0.2 ? 'fascist' : 'junta'; return game && !regimeReached(game, c, to) ? 'junta' : to; } // a self-coup by the army, before the new regimes exist
function refusalOdds(game, c) {
  const to = refusalTarget(c, game), f0 = c.factions.intelligentsia;
  c.factions.intelligentsia = clamp(f0 + REFUSAL_COST.intelligentsia, 0, 100);
  const o = bidOdds(game, c, to, { kind: 'force', leak: 0, leaks: 0, carried: { name: 'The army', w: 0.6 * c.factions.military / 100 } });
  c.factions.intelligentsia = f0;
  return o.chance;
}

function resolveElectionLoss(game, choice) {
  const c = game.countries[game.player];
  const res = c.lastElection;
  if (choice === 'concede') {
    applyGovernment(game, c, formGovernment(game, c, seatsOf(res), c.rulingParty));
    res.winner = c.rulingParty;
    adjust(c, { legitimacy: 5 });
    return { ok: true, msg: `Power passes peacefully to ${rulingPartyObj(c).name}. You continue to guide the nation through the new government of ${leaderLine(c)}.` };
  }
  // Refuse to step down: a self-coup carried out by the army over a month or two (regimebid.js). The results are
  // annulled at once; whether it sticks is decided by the officers and police against those who resist. If it
  // fails, or ends any other way, the winners take office after all; it cannot be called off.
  const target = refusalTarget(c, game);
  adjust(c, REFUSAL_COST);
  const r = startCarriedBid(game, c, target, { months: 2, kind: 'force', name: `The army, asked to keep us in office (military loyalty ${Math.round(c.factions.military)})`, w: 0.6 * c.factions.military / 100, onFail: { winner: res.winner } });
  if (!r.ok) { setRulingParty(game, c, res.winner); return { ok: false, msg: 'There is no one to carry it out. The winners take office.' }; }
  logNews(game, `In ${c.name}, the outgoing government refuses to accept the election; soldiers take up positions around parliament.`, 'gov', [c.id]);
  return { ok: true, msg: `Soldiers take up positions around parliament and the results are annulled. For two months the officers and the police must make the ${GOVS[target].name} stick (odds now ${Math.round(bidOdds(game, c, target, c.regimeBid).chance * 100)}%); if they fail, the winners take office after all.` };
}

function resolveAllyCall(game, item, accept) {
  const war = game.wars.find(w => w.id === item.warId);
  const c = game.countries[game.player];
  if (!war) return 'The war is already over.';
  if (!accept) chronicle(game, 'refusedCall', [c.id, item.ally], 0.6, { war: war.id });
  if (accept) { joinWar(game, war, game.player, war.b.includes(item.ally) ? 'b' : 'a'); return `We honor our ${item.bloc ? 'pledge to the ' + item.bloc : 'alliance with ' + game.countries[item.ally].name}.`; }
  if (item.bloc) {
    const b = (game.blocs || []).find(x => x.name === item.bloc);
    if (b && b.members.includes(c.id)) leaveBloc(game, b, c.id, 'expelled');
    return `We abandon ${game.countries[item.ally].name}. The ${item.bloc} expels us.`;
  }
  if (item.subject) {
    const S = game.countries[item.ally];
    S.libertyMod = (S.libertyMod || 0) + 40;
    for (const x of subjectsOf(game, c.id)) x.libertyMod = (x.libertyMod || 0) + 12;
    return `We abandon our ${SUBJECT_TYPES[S.subjectType].name.toLowerCase()}, ${S.name}. Every subject of ours takes note.`;
  }
  removeAlly(game, c.id, item.ally);
  addRel(game, c.id, item.ally, -40);
  return `We abandon ${game.countries[item.ally].name}. The alliance is dissolved.`;
}

function resolvePeaceOffer(game, item, accept) {
  const war = game.wars.find(w => w.id === item.warId);
  if (!war) return 'The war is already over.';
  if (!accept) return 'We fight on.';
  const pid = game.player;
  const side = war.a.includes(pid) ? 'a' : 'b';
  const result = item.terms && peaceTermsCost(item.terms) > 0 ? applyPeaceTerms(game, item.from, pid, item.terms) : '';
  (war.settledWith = war.settledWith || []).push(pid);
  if (war[side][0] === pid) war.peaceBy = { winner: item.terms && peaceTermsCost(item.terms) > 0 ? (side === 'a' ? 'b' : 'a') : null };
  settleWar(game, war, side, 'peace');
  return `Peace is signed${result ? ': ' + result : ''}.`;
}

function resolveDiploOffer(game, item, accept) {
  const c = game.countries[game.player], o = game.countries[item.from];
  if (!o.alive) return '';
  if (!accept) { addRel(game, c.id, o.id, -5); return 'We decline.'; }
  if (item.kind === 'alliance') {
    if (!c.allies.includes(o.id)) { c.allies.push(o.id); o.allies.push(c.id); }
    logNews(game, `${c.name} and ${o.name} sign a defensive alliance.`, 'diplo', [c.id, o.id]);
    return `We are now allied with ${o.name}.`;
  }
  if (!c.trade.includes(o.id)) { c.trade.push(o.id); o.trade.push(c.id); }
  return `Trade agreement signed with ${o.name}.`;
}

// ------------------------------------------------------------------ save / load

const SAVE_VERSION = 3;
// A building in a save: a list of its values in the order of SAVE_BUILDING, the last ones left off when they are
// the defaults (vaS the same as va, pva not yet worked out, active 1, the rest 0). readSave turns it back into the
// object form older saves used ({ t, level, va, wb, vs, pv, active, idle, sl, ow, m, wear }), which loading reads.
// The smoothed value added (vaS) and profit (pva) are saved because next month's wages and closures read them.
const SAVE_BUILDING = ['t', 'level', 'va', 'wb', 'vs', 'pv', 'active', 'idle', 'sl', 'ow', 'm', 'wear'];
function buildingForSave(b) {
  const a = [b.t, b.level, b.va == null ? null : b.va, b.wb == null ? null : b.wb, b.vaS == null || b.vaS === b.va ? null : b.vaS, b.pva == null ? null : b.pva,
    b.active == null ? 1 : b.active, b.idle || 0, b.stateLvl || 0, b.own || 0, b.m || 0, b.wear || 0];
  const dflt = [null, null, null, null, null, null, 1, 0, 0, 0, 0, 0];
  let n = a.length;
  while (n > 2 && a[n - 1] === dflt[n - 1]) n--;
  a.length = n;
  return a;
}
function buildingFromSave(a) {
  if (!Array.isArray(a)) return a;
  const b = {};
  for (let i = 0; i < SAVE_BUILDING.length; i++) {
    const v = a[i];
    if (v == null || (i >= 7 && v === 0)) continue;
    b[SAVE_BUILDING[i]] = v;
  }
  return b;
}

// The trade flows' moving average (game._flowAvg, tradeflows.js), which the AI's trade agreements, the great
// powers' quarrels and the freight lanes read: a flat list of [from, to, good, quantity, value] in the table's
// own order, so a loaded game sums them in the same order as the one played through.
function flowsForSave(game) {
  const T = game._flowAvg;
  if (!T) return undefined;
  const out = [];
  for (const k in T) { const i1 = k.indexOf(':'), i2 = k.indexOf(':', i1 + 1); out.push(+k.slice(0, i1), +k.slice(i1 + 1, i2), +k.slice(i2 + 1), T[k][0], T[k][1]); }
  return out;
}
function flowsFromSave(a) {
  const T = {};
  for (let i = 0; i + 4 < a.length; i += 5) T[a[i] + ':' + a[i + 1] + ':' + a[i + 2]] = [a[i + 3], a[i + 4]];
  return T;
}

// A nation's list of its provinces (c._provs) is counted again once a month (refreshCores, balance.js): a province
// taken since is still on its old owner's list until then, and the month's systems read the list as it is. The
// lists that differ from today's owners are saved as province ids, so a loaded game reads the same lists.
function provsHeldForSave(game) {
  const out = {}, now = {};
  for (const p of game.world.provinces) if (p.owner >= 0) (now[p.owner] || (now[p.owner] = [])).push(p.id);
  for (const c of game.countries) {
    if (!c._provs) continue;
    const ids = c._provs.map(p => p.id), cur = now[c.id] || [];
    if (ids.length !== cur.length || ids.some((x, i) => x !== cur[i])) out[c.id] = ids;
  }
  return Object.keys(out).length ? out : undefined;
}

// A province's buildings' wear (b.worn or b.wornS) for the save, in the order of its buildings, or nothing where none is
// worn. A normal save keeps it to four places (a ten-thousandth of a level; it is most of a save's growth from wear),
// an exact save as it is.
function wearForSave(p, k, exact) {
  let any = false;
  for (const b of p.buildings) if (b[k] > 0) { any = true; break; }
  return any ? p.buildings.map(b => !(b[k] > 0) ? 0 : exact ? b[k] : Math.round(b[k] * 1e4) / 1e4) : undefined;
}

// What each of a province's buildings has earned its owners a working level (b.pf), in the order of its buildings
// (null where none is known yet), or nothing where it is not wanted or none is known. A normal save keeps three
// digits (it is weighed against the cost of mending, not summed), an exact save all of them.
function pfForSave(p, want, exact) {
  if (!want || !p.buildings.some(b => b.pf != null)) return undefined;
  return p.buildings.map(b => b.pf == null ? null : exact ? b.pf : +b.pf.toPrecision(3));
}

// A nation's running tallies, added to through the year or the quarter and read when it ends (migration, the dead
// on the roads and at closed borders, the war dead, the year's refugees): kept on the nation as _keys (left out of the news and screens'
// copies), and saved here so that a game loaded mid-year closes its year on the same counts. The minority's share and
// its grievance (peoples.js) are kept as the month's peoples step worked them out: the land and people they are
// counted from change after it within the month (settlers and labour on colonies, famine, reprisals), so a game
// loaded mid-month would count other numbers than the live one reads until the next peoples step.
const SAVE_TALLIES = ['_migIn', '_migOut', '_migDead', '_migFledDead', '_migMoved', '_wallDead', '_wallKilled', '_warDead', '_qDead', '_qFled', '_ref', '_minority', '_grievance'];
function talliesForSave(game) {
  const out = {};
  for (const c of game.countries) {
    let o = null;
    for (const k of SAVE_TALLIES) if (c[k] || c.alive && (k === '_minority' || k === '_grievance') && c[k] === 0) (o || (o = {}))[k.slice(1)] = c[k];
    if (o) out[c.id] = o;
  }
  return out;
}

// opts.exact: every number as it is, not rounded to six digits. A normal save rounds (it is about a fifth smaller), so a
// game loaded from it goes on very nearly, not exactly, as the one played through; an exact save loads to the
// same game, number for number (copyGame, and the tests that compare a game with its copy).
function serializeGame(game, opts) {
  return JSON.stringify({
    v: SAVE_VERSION, keys: { g: GOOD_KEYS, p: POP_KEYS }, seed: game.seed, opts: game.opts, month: game.month, week: game.week == null ? null : game.week, startYear: game.startYear, era: game.era,
    countries: game.countries, wars: game.wars, log: game.log.slice(-300), player: game.player,
    nextWarId: game.nextWarId, truces: game.truces, rng: game.rng.getState(),
    owners: game.world.provinces.map(p => p.owner),
    provEcon: game.world.provinces.map(p => { const own = p.owner >= 0 && game.countries[p.owner] && ownersAllowed(game.countries[p.owner]), exact = !!(opts && opts.exact); return {
      pops: p.pops, inc: p.inc, sol: p.sol, wealth: p.wealth, lit: p.lit, res: p.res,
      b: p.buildings.map(buildingForSave),
      conq: p.conquered || undefined, dp: p.deep || undefined, occ: p.occ == null ? undefined : p.occ, cu: p.cult || undefined, re: p.rel || undefined,
      ho: p.housing == null ? undefined : p.housing, un: p.uni == null ? undefined : p.uni, se: p.sec == null ? undefined : p.sec,
      core: p.core === p.owner ? undefined : p.core, des: p.designation || undefined, st: p.state == null ? undefined : p.state,
      rl: p.rail || undefined, po: p.port || undefined,
      el: p.elec || undefined, rr: p.railRun == null ? undefined : p.railRun,
      hv: p.harvest || undefined, rf: p.refugees || undefined, hu: p.hunger || undefined, fa: p.famine || undefined, fe: p.famineEnd == null ? undefined : p.famineEnd, fs: p.famScar || undefined, ur: p.unrestRel == null ? undefined : p.unrestRel, og: p.gross ? ((p.gross.capitalists || 0) + (p.gross.landowners || 0)) || undefined : undefined, ri: p.rentIn || undefined,
      sj: p.siteJ || undefined, sk: p.siteK || undefined,
      sc: p.sch || undefined,
      // What last month left for this one to read (a loaded game must go on exactly as the one played through):
      // the people counted as they moved (p.pop is kept by adding and taking away, not summed again), the posts the
      // schools and the officials gave, the houses going up, and the grievances, exclusion and rents worked out then.
      pp: p.pop, sJ: p._schJ ? [p._schJ.clerks, p._schJ.clergy] : undefined,
      of: p._offPosts == null ? undefined : [p._offPosts, p._offServing || 0, p._offOwner],
      hk: p._houseK || undefined, rx: p.rentExcess || undefined,
      gv: p.grievance == null ? undefined : p.grievance, ex: p.excl == null ? undefined : [p.excl, p.voteExcl || 0],
      // The control held over the last year and its causes (control.js), which the map's "slipping" marks read.
      cw: p._ctlWas == null ? undefined : [p._ctlWas, p._ctlWasOwner, p._ctlWasWhy || null],
      // Buildings that wear out (economy.js, WEAR): each works' wear and the state's part of it, in the order of b
      // (a list only where some works is worn, kept apart from b so the works that are not cost nothing).
      wo: wearForSave(p, 'worn', exact), ws: wearForSave(p, 'wornS', exact),
      // What a working level has earned its owners over the months (b.pf), which they weigh when they decide whether
      // mending pays, and last month's mending sites (p._repK), whose laborers this month hires: kept so a loaded game
      // mends as the saved one would. A normal save keeps pf only where private owners can mend on it.
      pf: pfForSave(p, own || exact, exact), rk: p._repK || undefined,
    }; }),
    worldMarket: game.worldMarket, cultures: game.cultures || null, faiths: game.faiths || null, families: game.families || null,
    lastEvents: game.lastEvents, lastDecision: game.lastDecision, stats: game.stats, playerMonths: game.playerMonths || 0, nextCharId: game.nextCharId,
    flags: game.flags || {}, scheduled: game.scheduled || [], campaign: game.campaign || null, reparations: game.reparations || [],
    blocs: game.blocs || [], nextBlocId: game.nextBlocId || 1, priceHist: game.priceHist || {},
    embargoes: game.embargoes || undefined, blockades: game.blockades || undefined,
    ideas: game.ideas || undefined, endYear: game.endYear || undefined, endReached: game.endReached == null ? undefined : game.endReached,
    treaties: game.treaties && game.treaties.length ? game.treaties : undefined, nextTreatyId: game.nextTreatyId || undefined,
    chronicle: game.chronicle || [], hall: game.hall || [], worldWars: game.worldWars || [], worldWarCount: game.worldWarCount || 0, fxRatio0: game.fxRatio0 == null ? null : game.fxRatio0, worldMoneyAdded: game.worldMoneyAdded || 0, pastWars: game.pastWars || [], linesSeeded: game.linesSeeded || undefined, freightKm: game.freightKm || undefined, fleetsSince: game.fleetsSince == null ? undefined : game.fleetsSince, fleetsOn: game.fleetsOn == null ? undefined : game.fleetsOn, spheres: game.spheres || undefined,
    changes: typeof changesForSave === 'function' ? changesForSave(game) : null,
    kin: typeof kinForSave === 'function' ? kinForSave(game) : null,
    households: typeof householdsForSave === 'function' ? householdsForSave(game) : null,
    biz: game.biz || null,
    bidRs: game.bidRs == null ? undefined : game.bidRs,
    removalRs: game.removalRs == null ? undefined : game.removalRs,
    crackRs: game.crackRs == null ? undefined : game.crackRs,
    crises: game.crises && game.crises.length ? game.crises : undefined, nextCrisisId: game.nextCrisisId || undefined,
    crisisRs: game.crisisRs == null ? undefined : game.crisisRs,
    tallies: talliesForSave(game), flows: flowsForSave(game), provsHeld: provsHeldForSave(game),
  }, opts && opts.exact ? saveReplacerExact : saveReplacer);
}

// A copy of a game that goes on exactly as the game itself (an exact save, loaded).
function copyGame(game) {
  return deserializeGame(serializeGame(game, { exact: true }));
}

// Saves skip transient caches (keys starting with _) and trim float noise. A map over every good, or over
// every class of pops, in the usual order (prices, supply, demand, imports, a province's pops...) is saved as a
// list of its values, {"$g": [...]} or {"$p": [...]}, without repeating the names: a nation keeps dozens of these,
// and the names were an eighth of a save. The save carries the two lists of names it was written with (keys.g,
// keys.p), and readSave rebuilds the maps from those, not from today's lists: a save written before a good or a
// class of pops was added, removed or renamed comes back with the goods it had, by name, and the old-save steps
// in deserializeGame then fill in the rest as they always have.
function saveReplacerExact(k, v) {
  if (typeof v === 'number') return k.charCodeAt(0) === 95 ? undefined : v;
  return saveReplacer(k, v);
}
function saveReplacer(k, v) {
  if (k.charCodeAt(0) === 95) return undefined;
  if (typeof v === 'number') return !Number.isInteger(v) && isFinite(v) ? +v.toPrecision(6) : v;
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const ks = saveMapKeys(v);
    if (ks) return ks === GOOD_KEYS ? { $g: ks.map(x => v[x]) } : { $p: ks.map(x => v[x]) };
  }
  return v;
}

// GOOD_KEYS or POP_KEYS where the object's keys are exactly those, in that order, with a value for each.
function saveMapKeys(v) {
  const ks = Object.keys(v), n = ks.length;
  const fits = L => {
    if (n !== L.length) return false;
    for (let i = 0; i < n; i++) if (ks[i] !== L[i] || v[ks[i]] === undefined || typeof v[ks[i]] === 'function') return false;
    return true;
  };
  return fits(GOOD_KEYS) ? GOOD_KEYS : fits(POP_KEYS) ? POP_KEYS : null;
}

// A save's text as an object with every map back under its names. Every code that reads a raw save (loading,
// tests, tools) goes through here. A save from before the compact form has no keys and no lists, and passes
// through unchanged; a list whose length differs from the names it was saved with is a broken save, not a
// different game, and stops the load rather than leaving "$g" where the goods should be.
function readSave(str) {
  const d = JSON.parse(str);
  const ks = d && d.keys && typeof d.keys === 'object' ? d.keys : null;
  const G = ks && Array.isArray(ks.g) ? ks.g : GOOD_KEYS, P = ks && Array.isArray(ks.p) ? ks.p : POP_KEYS;
  const revive = v => {
    if (!v || typeof v !== 'object') return v;
    if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) v[i] = revive(v[i]); return v; }
    const vk = Object.keys(v);
    if (vk.length === 1 && (vk[0] === '$g' || vk[0] === '$p') && Array.isArray(v[vk[0]])) {
      const L = vk[0] === '$g' ? G : P, a = v[vk[0]];
      if (a.length !== L.length) throw new Error('This save is damaged: a list of ' + a.length + ' values where its ' + L.length + ' ' + (L === G ? 'goods' : 'classes of people') + ' should be.');
      const o = {};
      for (let i = 0; i < L.length; i++) o[L[i]] = revive(a[i]);
      return o;
    }
    for (const k of vk) v[k] = revive(v[k]);
    return v;
  };
  revive(d);
  if (ks) delete d.keys;
  if (Array.isArray(d.provEcon)) for (const e of d.provEcon) if (e && Array.isArray(e.b)) e.b = e.b.map(buildingFromSave);
  return d;
}

// The same for JSON.parse(text, saveReviver), kept for code that reads a save this game has just written: it
// can only use today's lists, so it refuses a list of another length instead of guessing. readSave is the way to
// read any other save.
function saveReviver(k, v) {
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const vk = Object.keys(v);
    if (vk.length === 1 && (vk[0] === '$g' || vk[0] === '$p') && Array.isArray(v[vk[0]])) {
      const L = vk[0] === '$g' ? GOOD_KEYS : POP_KEYS, a = v[vk[0]];
      if (a.length !== L.length) throw new Error('This save was written with other goods or classes of people: read it with readSave.');
      const o = {};
      for (let i = 0; i < L.length; i++) o[L[i]] = a[i];
      return o;
    }
  }
  // A province's buildings, saved as lists of values (buildingForSave).
  if (k === 'b' && Array.isArray(v) && v.length && Array.isArray(v[0]) && typeof v[0][0] === 'string') return v.map(buildingFromSave);
  return v;
}

function deserializeGame(str) {
  const d = readSave(str);
  if (d.v !== SAVE_VERSION) throw new Error('This save comes from an older version of the game and cannot be loaded.');
  const world = generateWorld(d.seed, d.opts);
  world.provinces.forEach((p, i) => {
    const e = d.provEcon[i];
    p.owner = d.owners[i];
    p.pops = e.pops; p.inc = e.inc; p.sol = e.sol; p.wealth = e.wealth; p.lit = e.lit; p.res = e.res;
    p.buildings = e.b.map(b => {
      if (b.active == null) b.active = 1;
      if (b.idle == null) b.idle = 0;
      b.stateLvl = b.sl || 0;
      delete b.sl;
      if (b.ow) b.own = b.ow;
      delete b.ow;
      if (b.vs != null) b.vaS = b.vs;
      delete b.vs;
      if (b.pv != null) b.pva = b.pv;
      delete b.pv;
      // Buildings that wear out (economy.js, WEAR), from a save that kept a building as an object: its wear.
      if (b.wo) b.worn = b.wo;
      if (b.ws) b.wornS = b.ws;
      delete b.wo; delete b.ws;
      if (b.wb != null && b.va != null) { if (b.vaS == null) b.vaS = b.va; if (b.sq == null) b.sq = b.va > 0 ? b.wb / b.va : 0; }
      return b;
    });
    // Buildings that wear out (economy.js, WEAR): a save from before them has every building as good as new.
    if (e.wo) p.buildings.forEach((b, j) => { if (e.wo[j] > 0) b.worn = e.wo[j]; });
    if (e.ws) p.buildings.forEach((b, j) => { if (e.ws[j] > 0) b.wornS = e.ws[j]; });
    if (e.pf) p.buildings.forEach((b, j) => { if (e.pf[j] != null) b.pf = e.pf[j]; });
    if (e.rk) p._repK = e.rk;
    p.conquered = e.conq || null;
    if (e.dp) p.deep = e.dp;
    p.occ = e.occ == null ? undefined : e.occ;
    if (e.cu) p.cult = e.cu;
    if (e.ho != null) p.housing = e.ho;
    if (e.un != null) p.uni = e.un;
    if (e.se != null) p.sec = e.se;
    if (e.re) p.rel = e.re;
    p.core = e.core === undefined ? p.owner : e.core;
    p.designation = e.des || null;
    p.state = e.st == null ? null : e.st;
    p.harvest = e.hv || null;
    // Railways and ports (infra.js); a save from before them gets them seeded once (ensureLines).
    p.rail = e.rl || 0;
    p.port = e.po || 0;
    // Schoolrooms by who runs them (faith.js); a save from before them gets them laid down in its first month.
    if (e.sc) p.sch = e.sc;
    // Electrified lines and trains short of coal or power (wave 2 brief 12).
    if (e.el) p.elec = e.el;
    if (e.rr != null) p.railRun = e.rr;
    if (e.rf) p.refugees = e.rf;
    if (e.hu) p.hunger = e.hu;
    if (e.fa) p.famine = e.fa;
    if (e.fe != null) p.famineEnd = e.fe;
    if (e.fs) p.famScar = e.fs;
    if (e.ur != null) p.unrestRel = e.ur;
    if (e.og != null) p.gross = { capitalists: e.og };
    else if (e.gr) p.gross = e.gr;
    if (e.ri) p.rentIn = e.ri;
    if (e.sj) p.siteJ = e.sj;
    if (e.sk) p.siteK = e.sk;
    p.pop = e.pp != null ? e.pp : POP_KEYS.reduce((s, t) => s + p.pops[t], 0);
    if (e.sJ) p._schJ = { clerks: e.sJ[0], clergy: e.sJ[1] };
    if (e.of) { p._offPosts = e.of[0]; p._offServing = e.of[1]; p._offOwner = e.of[2]; }
    if (e.hk) p._houseK = e.hk;
    if (e.cw) { p._ctlWas = e.cw[0]; p._ctlWasOwner = e.cw[1]; if (e.cw[2]) p._ctlWasWhy = e.cw[2]; }
    if (e.gv != null) p.grievance = e.gv;
    if (e.ex) { p.excl = e.ex[0]; p.voteExcl = e.ex[1]; }
    if (p.housing != null && typeof urbanPop === 'function') {
      const o = urbanPop(p) / Math.max(1, p.housing);
      p.occupancy = o;
      // The rents worked out last month (society.js); a save from before they were kept works them out again.
      p.rentExcess = e.pp != null ? e.rx || 0 : clamp(0.2 * (o - 1) + 0.12 * Math.max(0, o - 1.15), 0, 0.3);
      p.slum = o > 1 ? 1 - 1 / o : 0;
    }
  });
  // Restore shared character references (e.g. an IG leader or demagogue leading a movement or party).
  for (const c of d.countries) {
    delete c.pc; if (c.hist) delete c.hist.pc; // political capital is retired: older saves simply drop it
    const byId = new Map();
    const canon = ch => {
      if (!ch || ch.id == null) return ch;
      const ex = byId.get(ch.id);
      if (ex) return ex;
      byId.set(ch.id, ch);
      return ch;
    };
    c.leader = canon(c.leader);
    if (c.cabinet) for (const k of POST_KEYS) if (c.cabinet[k]) c.cabinet[k] = canon(c.cabinet[k]);
    if (c.generals) c.generals = c.generals.map(canon);
    if (c.dissidents) c.dissidents = c.dissidents.map(canon);
    if (c.prisoners) c.prisoners = c.prisoners.map(canon);
    if (c.heir) c.heir = canon(c.heir);
    if (c.monarch) c.monarch = canon(c.monarch);
    for (const p of c.parties || []) if (p.leader) p.leader = canon(p.leader);
    if (c.igLeaders) for (const k in c.igLeaders) if (c.igLeaders[k]) c.igLeaders[k] = canon(c.igLeaders[k]);
    if (c.movements) for (const k in c.movements) if (c.movements[k] && c.movements[k].leader) c.movements[k].leader = canon(c.movements[k].leader);
    if (c.barons) for (const b of c.barons) if (b.ch) b.ch = canon(b.ch);
    if (c.figures) c.figures = c.figures.map(canon);
    if (c.candidates) for (const k in c.candidates) if (c.candidates[k] && c.candidates[k].list) c.candidates[k].list = c.candidates[k].list.map(canon);
  }
  const game = {
    seed: d.seed, opts: d.opts, world, rng: makeRng(d.seed + '|sim'), month: d.month, startYear: startYearOf(d), era: eraOf(d).key,
    countries: d.countries, wars: d.wars, log: d.log, player: d.player, nextWarId: d.nextWarId, truces: d.truces,
    pending: [], over: false, neighborCache: {}, mapDirty: true, lastEvents: d.lastEvents || [], lastDecision: d.lastDecision != null ? d.lastDecision : d.month, stats: d.stats,
    playerMonths: d.playerMonths, worldMarket: d.worldMarket, cultures: d.cultures || null, faiths: d.faiths || null, families: d.families || null, nextCharId: d.nextCharId || 1,
    flags: d.flags || {}, scheduled: d.scheduled || [], campaign: d.campaign || null, reparations: d.reparations || [],
    blocs: d.blocs || [], nextBlocId: d.nextBlocId || 1, priceHist: d.priceHist || {},
    chronicle: d.chronicle || [], hall: d.hall || [], worldWars: d.worldWars || [], worldWarCount: d.worldWarCount || 0, fxRatio0: d.fxRatio0 == null ? null : d.fxRatio0, worldMoneyAdded: d.worldMoneyAdded || 0, pastWars: d.pastWars || [], linesSeeded: d.linesSeeded || undefined, freightKm: d.freightKm || undefined, fleetsSince: d.fleetsSince == null ? undefined : d.fleetsSince, fleetsOn: d.fleetsOn == null ? undefined : d.fleetsOn, spheres: d.spheres || undefined, changes: typeof changesFromSave === 'function' ? changesFromSave(d.changes) : null,
    kin: typeof kinFromSave === 'function' ? kinFromSave(d.kin) : null,
    households: typeof householdsFromSave === 'function' ? householdsFromSave(d.households) : null,
    biz: d.biz || null,
  };
  if (d.bidRs != null) game.bidRs = d.bidRs;
  if (d.embargoes) game.embargoes = d.embargoes;
  // The ideas this era holds back (ideas.js), and the end date (a save from before end dates has none).
  if (d.ideas) game.ideas = d.ideas;
  if (d.endYear) game.endYear = d.endYear;
  if (d.endReached != null) game.endReached = d.endReached;
  if (d.treaties) game.treaties = d.treaties;
  if (d.nextTreatyId) game.nextTreatyId = d.nextTreatyId;
  if (d.blockades) game.blockades = d.blockades;
  if (d.removalRs != null) game.removalRs = d.removalRs;
  if (d.crackRs != null) game.crackRs = d.crackRs;
  // Great-power crises (greatcrises.js); a save from before them has none.
  game.crises = d.crises || [];
  if (d.nextCrisisId != null) game.nextCrisisId = d.nextCrisisId;
  if (d.crisisRs != null) game.crisisRs = d.crisisRs;
  game.rng.setState(d.rng);
  if (d.week != null) game.week = d.week;
  // Goods and resources added since the save was made (14l).
  if (typeof migrateGoods === 'function') migrateGoods(game);
  // A nation's people, land and output as saved: they are counted again at set points of the month (and moved as
  // people die or move), so counting them again here would give a loaded game other numbers than the live one.
  game.neighborCache = {};
  for (const c of game.countries) if (!(c.pop != null && c.tiles != null && c.provinceCount != null && c.gdp != null && c.gdpPerCap != null)) recomputeCountry(game, c);
  for (const c of game.countries) { c._provs = []; c._minority = 0; c._grievance = 0; }
  if (d.tallies) for (const id in d.tallies) { const c = game.countries[id], o = d.tallies[id]; if (c) for (const k in o) c['_' + k] = o[k]; }
  // Saves made before a policy line existed (public works, the tax mix) get its default, not NaN.
  for (const c of game.countries) if (c.policy) clampPolicy(c.policy);
  for (const p of world.provinces) if (p.owner >= 0 && game.countries[p.owner]) game.countries[p.owner]._provs.push(p);
  if (d.provsHeld) for (const id in d.provsHeld) if (game.countries[id]) game.countries[id]._provs = d.provsHeld[id].map(i => world.provinces[i]).filter(Boolean);
  // The named firms' transient books (what they make, their lines), counted again (firms.js).
  if (typeof refreshFirms === 'function') refreshFirms(game);
  for (const c of game.countries) {
    // The minority's share and grievance as the peoples step left them (SAVE_TALLIES); counted again only for a save
    // from before they were kept.
    const T = d.tallies && d.tallies[c.id], keepMG = !!T && (T.minority != null || T.grievance != null);
    const kept = keepMG ? [c._minority || 0, c._grievance || 0] : null;
    // The shares as worked out last month are saved with the nation; a save from before them works them out here.
    const saved = c.nonCoreShare != null && c.autonomousShare != null;
    if (!saved) { const nc = nonCore(c); c.nonCoreCount = nc.n; c.nonCoreShare = nc.share; }
    let auto = 0, sez = 0;
    for (const p of c._provs) {
      if (p.designation === 'autonomous') auto += p.pop;
      if (p.designation === 'sez') sez++;
      if (p.cult && typeof CITIZENSHIP !== 'undefined') {
        // Saved as worked out last month (peoples.js); a save from before they were kept works them out again here.
        if (p.grievance != null && p.excl != null) { const m = 1 - (p.cult[c.culture] || 0); c._minority += m * p.pop; c._grievance += p.grievance * p.pop; continue; }
        const laws = c.laws || {};
        const L = typeof citizenshipIn === 'function' ? citizenshipIn(c, p) : CITIZENSHIP[laws.citizenship] || CITIZENSHIP.equal, R = CHURCH_MINORITY[laws.church] || CHURCH_MINORITY.tolerant;
        const m = 1 - (p.cult[c.culture] || 0), f = p.rel ? 1 - (p.rel[c.faith] || 0) : 0;
        const poor = clamp((40 - provinceSol(p)) / 30, 0, 1);
        p.grievance = (m * L.grievance + f * R.grievance) * (0.6 + poor * 0.8);
        p.excl = m * L.exclude;
        p.voteExcl = m * L.voteExclude;
        c._minority += m * p.pop; c._grievance += p.grievance * p.pop;
      }
    }
    if (!saved) { c.autonomousShare = c.pop > 0 ? auto / c.pop : 0; c.sezCount = sez; }
    if (c.pop > 0) { c._minority /= c.pop; c._grievance /= c.pop; }
    if (kept) { c._minority = kept[0]; c._grievance = kept[1]; }
  }
  // The trade flows: the average as saved, and this month's worked out again from the saved trade (an older save
  // starts its average again from this month's).
  if (Array.isArray(d.flows)) game._flowAvg = flowsFromSave(d.flows);
  if (game.month > 0 && typeof tickTradeFlows === 'function') tickTradeFlows(game, !!game._flowAvg);
  if (game.month > 0 && typeof tickFreight === 'function') tickFreight(game);
  return game;
}
