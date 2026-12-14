'use strict';
// Milestone 3b: cities, housing and demographics.
//
// Housing is a stock in each province, measured in people it can house. When
// the urban population outgrows it, rents rise: that money moves from
// tenants (laborers, workers, clerks, officials) to landlords and owners, so
// overcrowding lowers city dwellers' living standards and raises owners'.
// Past full occupancy, people crowd into slums, which feed unrest. Builders
// add housing when rents pay, spending real construction money (steel,
// timber, laborers); generous welfare states build public housing too.
//
// Demographics follow the demographic transition: birth rates fall as living
// standards and literacy rise, death rates fall as basic needs are met, and
// societies age as they develop.
//
// p.housing people housed · p.rentExcess extra share of urban incomes paid as rent · p.slum share of city dwellers in slums

const URBAN = ['laborers', 'workers', 'clerks', 'officials', 'capitalists', 'clergy'];
const TENANTS = { laborers: 1, workers: 1, clerks: 0.8, officials: 0.6 };

function urbanPop(p) { let u = 0; for (const t of URBAN) u += (p.pops && p.pops[t]) || 0; return u; }

function tickSociety(game) {
  const provs = game.world.provinces;
  for (const c of game.countries) {
    c._slum = 0; c._urban = 0; c._rentBurden = 0; c._dev = 0;
    const E = c.econ;
    // What builders can spend on housing over this step: a share of the monthly savings, or of the state's fund.
    if (E) E.housingBudget = ownersAllowed(c) ? perStep((E.privateSavings || 0) * 0.25) : (E.statePool || 0) * perStep(0.02);
    // Housing construction is reported to the economy as a monthly rate (economy.js reads it as construction).
    if (E && c.alive) E.housingSpend = 0;
  }
  for (const p of provs) {
    if (p.owner < 0 || !p.pops) continue;
    const c = game.countries[p.owner], E = c.econ;
    const U = urbanPop(p);
    if (p.housing == null) p.housing = U * 1.08 + 1;
    p.housing = Math.max(1, p.housing * 0.9994); // wear and tear
    p._houseK = 0;
    const o = U / p.housing;
    p.occupancy = o;
    p.rentExcess = clamp(0.2 * (o - 1) + 0.12 * Math.max(0, o - 1.15), 0, 0.3);
    p.slum = o > 1 ? 1 - 1 / o : 0;
    // Builders: private when rents pay, public when welfare is generous.
    let units = 0;
    if (o > 0.96) units += U * 0.0035 * clamp((o - 0.96) * 6, 0, 2) * clamp(E.conf || 1, 0.3, 1.5) * (E.bankCrisis > 0 ? 0.3 : 1);
    if (c.policy.welfare > 11 && o > 0.9) units += U * 0.0008 * (c.policy.welfare - 10) / 10;
    if (units > 0) {
      const unitCost = (E.gdpRealM || E.gdpM) / Math.max(1, c.pop) * 4;
      const pool = ownersAllowed(c) ? 'investPool' : 'statePool';
      const afford = Math.min(units, Math.min(E.housingBudget || 0, E[pool] || 0) / Math.max(1e-9, unitCost));
      if (afford > 0) {
        E[pool] -= afford * unitCost;
        E.housingBudget -= afford * unitCost;
        E.housingSpend = (E.housingSpend || 0) + rateOf(afford * unitCost);
        p._houseK = rateOf(afford * unitCost); // where the houses go up: the building site's hands are hired here
        p.housing += afford;
      }
    }
    c._slum += p.slum * U; c._urban += U; c._rentBurden += p.rentExcess * U;
    c._dev += developmentOf(p) * p.pop;
  }
  for (const c of game.countries) {
    if (c.pop > 0) { c._dev /= c.pop; c.urbanShare = c._urban / c.pop; c.slumShare = c._slum / c.pop; c.rentBurden = c._urban > 0 ? c._rentBurden / c._urban : 0; }
    // Societies age as they develop: the old are counted in the provinces' ages (ages.js, which sets c.elderly
    // after this). Only a nation whose provinces hold no ages yet (the first month) keeps this estimate.
    c.elderly = (c.elderly == null ? 0.06 : c.elderly) + ((0.05 + 0.13 * (c._dev || 0)) - (c.elderly == null ? 0.06 : c.elderly)) / 240;
    if (game.month % 12 === 0 && c.alive) { c.cities = topCities(game, c); c.gini = giniOf(game, c); }
  }
}

// How far along the demographic transition a province is (0..1).
function developmentOf(p) { return clamp((provinceSol(p) - 30) / 45 + (p.lit || 0) * 0.5 - 0.2, 0, 1); }

// Finite sustainable population a province can support from land, natural resources, industry, and farm tech.
// Returns Infinity for minimal unit-test fixtures that omit province tiles/resources.
function carryingCapacityOf(p, c) {
  if (!p || p.tiles == null || !p.res) return Infinity;
  const R = p.res;
  const terrainFactor = clamp(1 - 0.3 * (p.rough || 0), 0.5, 1.05);
  const endowment = (R.arable || 0) * 68000
    + (R.pasture || 0) * 24000
    + (R.fish || 0) * 24000
    + p.tiles * 20000 * terrainFactor;
  let built = 0;
  const bs = p.buildings || [];
  for (let i = 0; i < bs.length; i++) {
    const def = typeof BUILDINGS !== 'undefined' ? BUILDINGS[bs[i].t] : null;
    if (def && def.kind !== 'Agriculture' && def.kind !== 'Services') built += bs[i].level;
  }
  const indBonus = clamp(built / Math.max(8, p.tiles * 0.4), 0, 0.75);
  const tech = c && c.econ && c.econ.tech ? c.econ.tech : 1;
  const agTech = c && typeof techSum === 'function'
    ? clamp(techSum(c, 'subsist') * 0.8 + (typeof hasTech === 'function' && hasTech(c, 'fertilizers') ? 0.25 : 0), 0, 0.75)
    : 0;
  const techBonus = clamp(Math.max(0, tech - 1) * 0.45, 0, 0.9) + agTech;
  return Math.max(25000, endowment * (1 + techBonus + indBonus));
}

function carryingLoadOf(p, c) {
  const cap = carryingCapacityOf(p, c);
  return Number.isFinite(cap) && cap > 0 ? Math.max(0, (p.pop || 0) / cap) : 0;
}

// Peasant headcount at which arable subsistence land starts hitting sharp diminishing returns.
function peasantLandCap(p, c) {
  const R = (p && p.res) || {};
  const base = (R.arable || 0) * 60000 + (R.pasture || 0) * 20000 + ((p && p.tiles) || 40) * 14000;
  const agBoost = c && typeof techSum === 'function'
    ? clamp(techSum(c, 'subsist') + (typeof hasTech === 'function' && hasTech(c, 'fertilizers') ? 0.2 : 0), 0, 1)
    : 0;
  return Math.max(10000, base * (1 + 0.35 * agBoost));
}

// Monthly natural growth for a class in a province: births minus deaths.
function naturalGrowth(p, fb, c, knownLoad, t) {
  const dev = developmentOf(p);
  const load = knownLoad != null ? knownLoad : carryingLoadOf(p, c);
  const crowd = Math.max(0, load - 0.3) / 0.7;
  // Few children are born in a famine (famine.js).
  // Fewer marry where the war has taken the men, or the army has them away (ages.js, p.age.f).
  const birth = 0.00235 * (1 - 0.48 * dev) / (1 + 0.65 * crowd * crowd) * (p.famine && typeof FAMINE !== 'undefined' ? FAMINE.BIRTHS : 1) * (p.age && p.age.f != null ? p.age.f : 1);
  // Healthcare saves lives (healthCare: 0 = none, ~0.33 = typical, 1 = lavish); for a class, the share
  // of it the health-care law lets reach them (healthCareOf, economy.js).
  // Aging populations and land/resource scarcity increase mortality as provinces fill: the old counted in the
  // province's own ages (ages.js).
  const elderly = p.age ? p.age.o : c && c.elderly != null ? c.elderly : 0.06;
  const ageDeath = Math.max(0, elderly - 0.06) * 0.0012;
  const scarcityDeath = load > 0.78 ? 0.0011 * Math.pow((load - 0.78) / 0.22, 1.35) : 0;
  const death = 0.0017 - 0.0006 * fb - 0.0002 * dev - (c ? ((t && typeof healthCareOf === 'function' ? healthCareOf(c, t) : healthCare(c)) - 0.33) * 0.0004 : 0) + ageDeath + scarcityDeath;
  return { birth, death, net: birth - death, load };
}

function topCities(game, c) {
  return game.world.provinces.filter(p => p.owner === c.id && p.pops).map(p => ({ id: p.id, name: p.name, size: urbanPop(p) }))
    .sort((a, b) => b.size - a.size).slice(0, 6);
}

// Rent is paid by tenants and received by owners (economy.js calls these).
function rentPaid(p, t, net) { return TENANTS[t] && p.rentExcess ? Math.max(0, net) * p.rentExcess * TENANTS[t] : 0; }

// Income inequality (Gini, 0 = equal, 1 = one person has everything) from class incomes.
function giniOf(game, c) {
  const groups = [];
  for (const p of game.world.provinces) if (p.owner === c.id && p.pops) for (const t of POP_KEYS) if (p.pops[t] > 0) groups.push([Math.max(0, p.inc[t] || 0), p.pops[t]]);
  if (!groups.length) return 0;
  groups.sort((a, b) => a[0] - b[0]);
  const N = groups.reduce((s, g) => s + g[1], 0), Y = groups.reduce((s, g) => s + g[0] * g[1], 0);
  if (Y <= 0) return 0;
  let cumN = 0, cumY = 0, area = 0;
  for (const [y, n] of groups) { const ny = cumY + y * n; area += (n / N) * (cumY + ny) / 2 / Y; cumN += n; cumY = ny; }
  return clamp(1 - 2 * area, 0, 1);
}

// How well-funded healthcare is: 0 none, ~0.33 at a typical 2% of GDP, 1 at 6% or more.
function healthCare(c) { return clamp(((c.policy && c.policy.health) || 0) / 6, 0, 1); }

// ------------------------------------------------------------------ harvests
// Bad harvests: weather the simulation does not model (a drought, a blight, floods) ruins the crops
// of a farming region for a season. It is a shock from outside, but everything after it is the
// simulation's own doing: the region's farms and the peasants' own plots grow less grain, meat and
// fiber (economy.js reads harvestFactor), so food grows dear, the peasants eat less and earn less,
// and hunger reaches approval and unrest through living standards. Every nation, the player's and
// the AI's, faces the same weather (this replaces the AI's flat "crop failures" shock in sim.js).
const HARVEST = {
  YEARLY: 0.04,     // chance a year that a nation's farmland is struck
  LOSS: [0.15, 0.35], // share of the crop lost at the heart of the region
  SPREAD: 0.5,      // the neighbouring provinces lose this share of that
  NEIGHBOURS: 3,    // at most this many of them, the most rural first
  MONTHS: 12,       // a season, until the next harvest comes in
};
const HARVEST_CAUSES = ['drought', 'blight', 'floods'];

function harvestFactor(p) { return p.harvest && p.harvest.months > 0 ? 1 - p.harvest.loss : 1; }

// How much a province depends on its fields: its peasants and its farm jobs.
function farmWeight(p) {
  let w = (p.pops && p.pops.peasants) || 0;
  for (const b of p.buildings || []) if (BUILDINGS[b.t] && BUILDINGS[b.t].kind === 'Agriculture') w += b.level * 400;
  return w;
}

function tickHarvests(game) {
  const provs = game.world.provinces, rng = game.rng;
  for (const p of provs) if (p.harvest) { p.harvest.months = countdown(p.harvest.months); if (p.harvest.months <= 0) p.harvest = null; }
  for (const c of game.countries) {
    if (!c.alive || !rng.chance(perStepChance(monthlyOf(HARVEST.YEARLY)))) continue;
    const own = provs.filter(p => p.owner === c.id && p.pops && !p.harvest && farmWeight(p) > 0);
    if (!own.length) continue;
    const heart = rng.weighted(own, farmWeight);
    const loss = rng.range(HARVEST.LOSS[0], HARVEST.LOSS[1]);
    const cause = rng.pick(HARVEST_CAUSES);
    const hit = [heart];
    heart.harvest = { loss, months: HARVEST.MONTHS, cause, since: game.month };
    const near = (heart.neighbors || []).map(id => provs[id]).filter(q => q && q.owner === c.id && q.pops && !q.harvest && farmWeight(q) > 0)
      .sort((a, b) => farmWeight(b) - farmWeight(a)).slice(0, HARVEST.NEIGHBOURS);
    for (const q of near) { q.harvest = { loss: loss * HARVEST.SPREAD, months: HARVEST.MONTHS, cause, since: game.month }; hit.push(q); }
    const peasants = hit.reduce((s, q) => s + ((q.pops && q.pops.peasants) || 0), 0);
    const where = hit.length > 1 ? `${heart.name} and ${hit.length - 1} neighbouring province${hit.length > 2 ? 's' : ''}` : heart.name;
    const what = cause === 'drought' ? 'Drought withers the crops' : cause === 'blight' ? 'A blight rots the crops' : 'Floods drown the fields';
    const text = `${what} in ${where} (${c.name}): the harvest there is down ${Math.round(loss * 100)}% for a year, and ${fmtPopPlain(peasants)} peasants will go short. Food will grow dear.`;
    logNews(game, text, isPlayer(game, c) ? 'crisis' : 'info', [c.id]);
    if (isPlayer(game, c) && typeof notify === 'function') notify(game, 'A Bad Harvest', text + ' Grain can still be bought abroad if the markets are open; the farms recover with next year\'s harvest.');
  }
}

function fmtPopPlain(n) { return n >= 1e6 ? (n / 1e6).toFixed(1) + ' million' : n >= 1e3 ? Math.round(n / 1e3) + ' thousand' : String(Math.round(n)); }
