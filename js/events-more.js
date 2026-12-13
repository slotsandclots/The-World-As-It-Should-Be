'use strict';
// Expanded simulation-grounded events and multi-step chains (appended to EVENTS).
// Every event declares its kind ('expression' or 'shock') and acts on real
// quantities: provinces (housing, buildings, wealth, grievance), policies, laws,
// wages, movements, research, characters, armies and foreign relations.

// ------------------------------------------------------------------ helpers

function evMostCrowded(game, c) {
  let best = null, worst = 0;
  for (const p of provincesOf(game, c.id)) {
    const ratio = (p.pop || 0) / Math.max(1, p.housing || p.pop || 1);
    if (ratio > worst) { worst = ratio; best = p; }
  }
  return best ? { prov: best, ratio: worst } : null;
}

function evMineProv(game, c) {
  const mines = ['coalMine', 'ironMine', 'oilWell'];
  const list = [];
  for (const p of provincesOf(game, c.id)) {
    const b = (p.buildings || []).find(x => mines.includes(x.t) && x.level > 0);
    if (b) list.push({ prov: p, b });
  }
  return list.length ? game.rng.pick(list) : null;
}

function evFreeResourceProv(game, c) {
  const kinds = [['oil', 'oilWell'], ['iron', 'ironMine'], ['coal', 'coalMine']];
  const list = [];
  for (const p of provincesOf(game, c.id)) {
    if (!p.res) continue;
    for (const [r, t] of kinds) if (resourceFree(p, r) >= 1) list.push({ prov: p, res: r, bType: t });
  }
  return list.length ? game.rng.pick(list) : null;
}

function evMinorityProv(game, c) {
  const list = provincesOf(game, c.id).filter(p => p.culture != null && p.culture !== c.culture);
  if (!list.length) return null;
  return list.slice().sort((a, b) => (b.grievance || 0) - (a.grievance || 0))[0];
}

function evRichProvince(game, c) {
  const ps = provincesOf(game, c.id);
  return ps.length ? ps.slice().sort((a, b) => (b.pop || 0) - (a.pop || 0))[0] : null;
}

function evBumpPolicy(c, key, delta) {
  const L = POLICY_LIMITS[key];
  if (!L || !c.policy) return 0;
  const before = c.policy[key] || 0;
  c.policy[key] = clamp(before + delta, L.min, L.max);
  return c.policy[key] - before;
}

function evBumpWage(c, mult) {
  if (!c.econ) return;
  c.econ.wIdx = (c.econ.wIdx || 1) * mult;
  c.econ.realWage = clamp(c.econ.wIdx / (c.econ.pl || 1), 0.5, 1.5);
}

function evShiftWealth(game, c, classes, factor) {
  for (const p of provincesOf(game, c.id)) {
    if (!p.wealth || !p.inc) continue;
    for (const cl of classes) {
      if (p.wealth[cl] == null) continue;
      p.wealth[cl] = Math.max(0, p.wealth[cl] + (p.inc[cl] || 0) * factor);
    }
  }
}

function evShiftGrievance(game, c, delta, provId) {
  const ps = provId != null && game.world.provinces[provId] && game.world.provinces[provId].owner === c.id
    ? [game.world.provinces[provId]] : provincesOf(game, c.id);
  for (const p of ps) if (p.grievance != null) p.grievance = clamp(p.grievance + delta / 100, 0, 1);
  if (c._grievance != null) {
    let g = 0, pop = 0;
    for (const p of provincesOf(game, c.id)) { g += (p.grievance || 0) * (p.pop || 0); pop += p.pop || 0; }
    c._grievance = pop > 0 ? g / pop : 0;
  }
}

// The academy's breakthrough: who can make one, and how many months of the nation's own research each answer gains.
const ACADEMY = { UNI: 0.03, EDU: 3, FUND: 4, INDUSTRY: 1.5, PUBLISH: 2 };
function academyMonths(c, months) {
  if (!c.research || !c.research.current) return 0;
  c.research.progress += researchRate(c) * months;
  return months;
}

function evMoveShift(c, key, dSup, dRad) {
  const m = c.movements && c.movements[key];
  if (!m) return;
  if (dSup) m.support = clamp(m.support + dSup, 0, 100);
  if (dRad) m.radicalism = clamp(m.radicalism + dRad, 0, 100);
}

function evSpendHousing(c, prov, homes) {
  if (!prov || !(homes > 0)) return 0;
  const cost = floodRebuildCost(c, homes);
  c.treasury -= cost;
  prov.housing = (prov.housing || prov.pop || 1) + homes;
  if (c.econ) c.econ.housingSpend = (c.econ.housingSpend || 0) + rateOf(toEcon(c, cost));
  return cost;
}

function evActiveExternalWar(game, c) {
  return (game.wars || []).find(w => !w.a.includes(c.id) && !w.b.includes(c.id) && w.a.length && w.b.length) || null;
}

// Does the leader have this trait? (for the AI's choice among an event's answers, `ai` weights)
function evTrait(c, t) { return !!(c.leader && c.leader.traits && c.leader.traits.includes(t)); }
// How readily an AI government takes on a lasting spending rise of `pp` points of GDP (an event answer that
// raises a spending line for good, whose cost its flat effects do not show): the left spends, the right
// less; a treasury deep in debt, or lenders in a debt crisis, hold it back; the bigger the rise, the less.
// `lean` adds what the government's own politics see in the line (the army's backers, business's roads).
function evSpendWill(c, pp, lean) {
  const gdp = Math.max(1e-6, c.gdpNom || c.gdp), debt = Math.max(0, -c.treasury / gdp);
  const w = 0.7 + Math.max(0, -c.ideo.econ) * 0.8 - Math.max(0, c.ideo.econ) * 0.3 - Math.max(0, debt - 0.4) * 1.5
    - (c.debt && c.debt.crisis > 0 ? 0.8 : 0) - pp * 0.15 + (lean || 0);
  return Math.max(0.05, w);
}

// How strapped the treasury is, for the AI's choice among an event's answers: 0 for a sound one, up to about 1.6
// for a state deep in debt or one whose lenders are in a debt crisis (what an answer's flat effects do not show).
function evStrapped(c) {
  const gdp = Math.max(1e-6, c.gdpNom || c.gdp), debt = Math.max(0, -c.treasury / gdp);
  return Math.min(0.8, Math.max(0, debt - 0.4) * 1.5) + (c.debt && c.debt.crisis > 0 ? 0.8 : 0);
}

function evIlliberalNeighbor(game, c) {
  const ns = getNeighbors(game, c.id).map(id => game.countries[id]).filter(o => o && o.alive && !atWarWith(game, c.id, o.id) && (o.freedom < 45 || o.stability < 45));
  return ns.length ? game.rng.pick(ns) : null;
}

// ------------------------------------------------------------------ events

EVENTS.push(
  // ==================================================== URBANIZATION & SOCIETY
  {
    id: 'tenementFire', kind: 'expression', title: 'Tenement Blaze', weight: 0.9,
    cond: (game, c) => { const m = evMostCrowded(game, c); return !!(m && m.ratio > 1.06); },
    setup: (game, c) => {
      const m = evMostCrowded(game, c);
      if (!m) return {};
      const p = m.prov, lost = Math.max(1, (p.housing || 10) * 0.04);
      if (p.housing != null) p.housing = Math.max(1, p.housing - lost);
      return { prov: p.id, lost };
    },
    text: (game, c, ctx) => {
      const p = ctx.prov != null ? game.world.provinces[ctx.prov] : evRichProvince(game, c);
      return `Fire has ripped through overcrowded wooden tenements in ${p ? p.name : capitalName(game, c)}. Families are camped in the squares, and the papers blame landlords who packed three households into every room.`;
    },
    options: [
      // AI governments: the left rebuilds (the dearest answer: brick homes at the builders' price), the
      // middle compensates the families, the market right and a strapped treasury leave it to the landlords.
      { label: 'Rebuild brick housing and pass fire codes', fx: { workers: 4, business: -3 },
        ai: (game, c) => Math.max(0.05, 0.3 + Math.max(0, -c.ideo.econ) * 1.2 + (free(c) ? 0.1 : 0) - evStrapped(c)),
        run: (game, c, ctx) => {
          const p = (ctx.prov != null && game.world.provinces[ctx.prov]) || evRichProvince(game, c);
          const homes = Math.max(ctx.lost || 0, (p && p.housing ? p.housing * 0.05 : 100));
          const cost = evSpendHousing(c, p, homes);
          return p ? `New brick housing rises in ${p.name} for ${fmtMoney(cost)}.` : '';
        } },
      { label: 'Compensate displaced tenants directly', fx: { money: -0.002, approval: 3 },
        ai: (game, c) => Math.max(0.05, 0.7 - Math.abs(c.ideo.econ) * 0.4 + (evTrait(c, 'populist') ? 0.3 : 0) - evStrapped(c) * 0.5),
        run: (game, c) => { evShiftWealth(game, c, ['workers', 'laborers'], 0.35); return 'Emergency grants tide families over while builders catch up.'; } },
      { label: 'Leave rebuilding to the landlords', fx: { business: 3, workers: -6 },
        ai: (game, c) => 0.2 + Math.max(0, c.ideo.econ) * 1.3 + evStrapped(c) * 0.5,
        run: (game, c) => { evMoveShift(c, 'labor', 1.5, 8); return 'Rents jump in the surviving blocks. The labor movement swells.'; } },
    ],
  },
  {
    id: 'choleraOutbreak', kind: 'expression', title: 'Fever in the Tenements', weight: 0.85,
    cond: (game, c) => (c.policy.health || 0) < 2.2 && provincesOf(game, c.id).length > 0,
    setup: (game, c) => { const p = evRichProvince(game, c); return { prov: p ? p.id : c.capital }; },
    text: (game, c, ctx) => {
      const p = game.world.provinces[ctx.prov] || game.world.provinces[c.capital];
      return `Tainted water has sparked an outbreak of cholera in the poorer districts of ${p ? p.name : capitalName(game, c)}. Clinics are overwhelmed with healthcare at ${(c.policy.health || 0).toFixed(1)}% of GDP.`;
    },
    options: [
      { label: 'Launch a permanent sanitation and health drive (+1% GDP)', fx: { approval: 4, workers: 4 }, ai: (game, c) => evSpendWill(c, 1, 0.3),
        cond: (game, c) => (c.policy.health || 0) <= POLICY_LIMITS.health.max - 1,
        run: (game, c) => { evBumpPolicy(c, 'health', 1); return `Healthcare rises to ${c.policy.health.toFixed(1)}% of GDP. Clean mains and clinics curb the fever.`; } },
      // The authoritarian and the paranoid send soldiers; free states and the middle pay for waterworks.
      { label: 'Cordon off the affected districts', fx: { unrest: 4, freedom: -3 },
        ai: (game, c) => 0.3 + Math.max(0, c.ideo.auth) * 1.0 + (evTrait(c, 'paranoid') || evTrait(c, 'cruel') ? 0.4 : 0) + evStrapped(c) * 0.3,
        run: (game, c, ctx) => { evBumpPolicy(c, 'police', 0.4); evShiftGrievance(game, c, 8, ctx.prov); return 'Soldiers seal the wards. The spread slows, but bitterness lingers.'; } },
      { label: 'Fund emergency waterworks from the treasury', fx: { money: -0.004, approval: 2 },
        ai: (game, c) => Math.max(0.05, 0.9 + (free(c) ? 0.1 : 0) + (evTrait(c, 'technocrat') ? 0.3 : 0) - evStrapped(c) * 0.6),
        run: (game, c, ctx) => { const p = game.world.provinces[ctx.prov] || evRichProvince(game, c); if (p && p.housing) p.housing *= 1.02; return 'Emergency pipes and wells bring the outbreak under control.'; } },
    ],
  },
  {
    id: 'ruralExodus', kind: 'expression', title: 'The Countryside Empties', weight: 0.75,
    cond: (game, c) => c.econ && c.econ.gdpAnnual > 0 && provincesOf(game, c.id).some(p => p.pops && p.pops.workers > (p.pops.peasants || 1) * 0.2),
    text: (game, c) => `Young villagers are leaving the fields in droves for factory wages in ${capitalName(game, c)}. Country mayors warn that harvests are short of hands while city tenements overflow.`,
    options: [
      // The right and the landed modernize the farms; the left houses the newcomers; rural relief is evSpendWill's.
      { label: 'Modernize agriculture with a new grain farm', fx: { money: -0.004, approval: 2 },
        ai: (game, c) => Math.max(0.05, 0.5 + Math.max(0, c.ideo.econ) * 0.6 + 0.4 * (GOVS[c.gov].base.landowners || 0) - evStrapped(c) * 0.5),
        cond: (game, c) => provincesOf(game, c.id).some(x => x.res && resourceFree(x, 'arable') >= 1),
        run: (game, c) => {
          const p = provincesOf(game, c.id).find(x => x.res && resourceFree(x, 'arable') >= 1);
          if (p) addBuilding(p, 'farm', 1, typeof ownersAllowed === 'function' && !ownersAllowed(c));
          evShiftWealth(game, c, ['peasants'], 0.4);
          return p ? `Mechanized farming expands in ${p.name}.` : 'Farm credit eases rural hardship.';
        } },
      { label: 'Build urban housing to welcome the newcomers', fx: { workers: 4, business: 2 },
        ai: (game, c) => Math.max(0.05, 0.4 + Math.max(0, -c.ideo.econ) * 1.0 - evStrapped(c)),
        run: (game, c) => {
          const p = evRichProvince(game, c);
          const cost = evSpendHousing(c, p, (p && p.housing ? p.housing * 0.05 : 100));
          return p ? `Public tenements open in ${p.name} (${fmtMoney(cost)}).` : '';
        } },
      { label: 'Raise farmhands\' pay through rural relief (+0.8% welfare)', fx: { approval: 2, business: -2 }, ai: (game, c) => evSpendWill(c, 0.8, 0),
        cond: (game, c) => (c.policy.welfare || 0) <= POLICY_LIMITS.welfare.max - 0.8,
        run: (game, c) => { evBumpPolicy(c, 'welfare', 0.8); return 'Rural parishes receive relief funds; fewer families pack their carts.'; } },
    ],
  },
  {
    id: 'housingSpeculation', kind: 'expression', title: 'The Rent Speculators', weight: 0.8,
    cond: (game, c) => c.growthAvg > 0.0005 && provincesOf(game, c.id).some(p => p.housing && p.pop > p.housing * 0.96),
    text: (game, c) => `Syndicates of urban landlords are buying up blocks around the factories of ${capitalName(game, c)} and doubling rents. Workers and clerks say half their pay now vanishes on the first of the month.`,
    options: [
      { label: 'Build municipal housing blocks', fx: { workers: 5, business: -2 },
        ai: (game, c) => 0.4 + Math.max(0, -c.ideo.econ) * 1.4,
        run: (game, c) => {
          const p = game.world.provinces[c.capital] || evRichProvince(game, c);
          const cost = evSpendHousing(c, p, (p && p.housing ? p.housing * 0.06 : 120));
          return `City-owned apartments break the landlords' squeeze (${fmtMoney(cost)}).`;
        } },
      { label: 'Tax speculative windfalls (+1% tax rate)', fx: { workers: 3, business: -5 },
        ai: (game, c) => 0.5 + Math.max(0, -c.ideo.econ) * 0.6 + (free(c) ? 0.2 : 0) + (c.treasury < 0 ? 0.3 : 0),
        cond: (game, c) => c.policy.tax <= POLICY_LIMITS.tax.max - 0.01,
        run: (game, c) => { evBumpPolicy(c, 'tax', 0.01); evShiftWealth(game, c, ['capitalists', 'landowners'], -0.2); return `Taxes rise to ${Math.round(c.policy.tax * 100)}%, cooling property speculation.`; } },
      { label: 'Protect property rights and let builders profit', fx: { business: 5, workers: -5 },
        ai: (game, c) => 0.3 + Math.max(0, c.ideo.econ) * 1.4,
        run: (game, c) => { evShiftWealth(game, c, ['capitalists', 'landowners'], 0.25); evMoveShift(c, 'labor', 1.5, 6); return 'Developers celebrate; tenants organize rent unions.'; } },
    ],
  },
  {
    id: 'publicHospital', chance: true, kind: 'shock', title: 'A Philanthropist\'s Bequest', weight: 0.7, once: true,
    cond: (game, c) => provincesOf(game, c.id).length > 0,
    text: (game, c) => `An aging industrialist offers a vast endowment to build a grand civic institution in ${capitalName(game, c)}, provided the state matches a share of the running costs.`,
    options: [
      { label: 'Found a teaching hospital (+0.6% health)', fx: { approval: 4, intelligentsia: 3 },
        cond: (game, c) => (c.policy.health || 0) <= POLICY_LIMITS.health.max - 0.6,
        run: (game, c) => { evBumpPolicy(c, 'health', 0.6); return 'The Grand Civic Hospital opens its wards to the city.'; } },
      { label: 'Found a polytechnic academy (+0.6% education)', fx: { intelligentsia: 6, business: 2 },
        cond: (game, c) => (c.policy.education || 0) <= POLICY_LIMITS.education.max - 0.6,
        run: (game, c) => { evBumpPolicy(c, 'education', 0.6); if (c.research && c.research.current) c.research.progress += 12 * TECH_COST_SCALE; return 'Engineers and scholars flock to the new polytechnic.'; } },
      { label: 'Direct the bequest to military barracks and medicine', fx: { military: 5, intelligentsia: -3 },
        run: (game, c) => { enlistMen(game, c, c.army * 0.03); for (const g of c.generals || []) g.favor = (g.favor || 0) + 6; return 'The army gains a modern field-hospital corps, its orderlies and stretcher-bearers enlisted from the towns and villages.'; } },
    ],
  },

  // ==================================================== INDUSTRY, RESOURCES & MARKETS
  {
    id: 'mineDisaster', kind: 'expression', title: 'Pit Collapse', weight: 0.9,
    cond: (game, c) => !!evMineProv(game, c),
    setup: (game, c) => { const m = evMineProv(game, c); return m ? { prov: m.prov.id, bType: m.b.t } : {}; },
    text: (game, c, ctx) => {
      const p = ctx.prov != null ? game.world.provinces[ctx.prov] : evRichProvince(game, c);
      const bName = ctx.bType && BUILDINGS[ctx.bType] ? BUILDINGS[ctx.bType].name.toLowerCase() : 'mine';
      return `Firedamp has collapsed the main gallery of a ${bName} in ${p ? p.name : capitalName(game, c)}. Crowds of weeping families stand by the pithead demanding inspectors and safer shafts.`;
    },
    options: [
      { label: 'Introduce a bill for union and safety protections', fx: { workers: 5, business: -4 },
        ai: (game, c) => 0.3 + Math.max(0, -c.ideo.econ) * 1.4 + (free(c) ? 0.3 : 0),
        cond: (game, c) => c.laws && c.laws.labor !== 'unions' && !c.reform,
        run: (game, c) => { const r = proposeLaw(game, c, 'labor', 'unions'); evMoveShift(c, 'labor', 0, -8); return r.ok ? 'A labor-protection bill goes before lawmakers.' : r.msg; } },
      { label: 'Compensate the widows and raise miners\' wages 2%', fx: { money: -0.003, workers: 4, business: -3 },
        ai: (game, c) => 0.6 + Math.max(0, -c.ideo.econ) * 0.4 - Math.max(0, c.ideo.auth) * 0.2,
        run: (game, c) => { evShiftWealth(game, c, ['laborers', 'workers'], 0.35); evBumpWage(c, 1.02); return 'Families receive pensions and mine wages rise 2%.'; } },
      { label: 'Order the pit reopened at once to keep output up', fx: { business: 4, workers: -7 },
        ai: (game, c) => 0.2 + Math.max(0, c.ideo.econ) * 1.0 + Math.max(0, c.ideo.auth) * 0.6,
        run: (game, c) => { evMoveShift(c, 'labor', 2, 12); return 'The shift whistle blows again before the dust has settled. Anger spreads across the coalfields.'; },
        next: (game) => (game.rng.chance(0.65) ? { id: 'wildcatStrike', delay: game.rng.int(2, 5) } : null) },
    ],
  },
  {
    id: 'wildcatStrike', kind: 'expression', title: 'Wildcat Strike in the Pits', weight: 0, triggered: true,
    text: (game, c, ctx) => {
      const p = ctx.prov != null ? game.world.provinces[ctx.prov] : evRichProvince(game, c);
      return `Refusing to go back down unsafe shafts after the collapse in ${p ? p.name : capitalName(game, c)}, miners have walked out across the district without waiting for union leaders. Furnaces are banking down for want of fuel.`;
    },
    options: [
      { label: 'Grant safety inspectors and a 4% wage settlement', fx: { workers: 6, business: -5 },
        run: (game, c) => { evBumpWage(c, 1.04); evMoveShift(c, 'labor', 0, -10); return 'The miners return with better pay and elected safety stewards.'; } },
      { label: 'Send troops to break the picket lines', fx: { workers: -10, unrest: -4, freedom: -4, military: 3 },
        run: (game, c) => { evMoveShift(c, 'labor', 2, 16); evBumpPolicy(c, 'police', 0.4); return 'Bayonets clear the pithead. The strikers swear they will remember.'; } },
      { label: 'Outlast them until savings run dry', fx: { workers: -4 },
        run: (game, c) => { evShiftWealth(game, c, ['laborers', 'workers'], -0.5); evBumpWage(c, 1.015); return 'Hunger forces a bitter settlement after three weeks.'; } },
    ],
  },
  {
    id: 'resourceDiscovery', chance: true, kind: 'shock', title: 'A Rich Seam Struck', weight: 0.8,
    cond: (game, c) => !!evFreeResourceProv(game, c),
    setup: (game, c) => {
      const f = evFreeResourceProv(game, c);
      const others = game.countries.filter(o => o.alive && o.id !== c.id && !atWarWith(game, c.id, o.id));
      return f ? { prov: f.prov.id, res: f.res, bType: f.bType, other: others.length ? game.rng.pick(others).id : null } : {};
    },
    text: (game, c, ctx) => {
      const p = ctx.prov != null ? game.world.provinces[ctx.prov] : evRichProvince(game, c);
      const what = ctx.res === 'oil' ? 'oilfield' : ctx.res === 'iron' ? 'iron-ore seam' : 'coal seam';
      const fo = ctx.other != null && game.countries[ctx.other] ? game.countries[ctx.other].name : 'a foreign syndicate';
      return `Surveyors have struck a rich ${what} in ${p ? p.name : capitalName(game, c)}. Domestic industrialists and agents from ${fo} are already bidding for rights to develop it.`;
    },
    options: [
      { label: 'Develop it as a state enterprise', fx: { money: -0.005, workers: 3, business: -2 },
        ai: (game, c) => 0.3 + Math.max(0, -c.ideo.econ) * 1.2 + Math.max(0, c.ideo.auth) * 0.5 + (c.treasury > 0 ? 0.2 : 0),
        run: (game, c, ctx) => {
          const p = (ctx.prov != null && game.world.provinces[ctx.prov]) || evRichProvince(game, c);
          if (p) addBuilding(p, ctx.bType || 'coalMine', 1, true);
          return p ? `State crews open a new ${BUILDINGS[ctx.bType || 'coalMine'].name.toLowerCase()} in ${p.name}.` : '';
        } },
      { label: 'Award a domestic private charter', fx: { business: 5 },
        ai: (game, c) => 0.4 + Math.max(0, c.ideo.econ) * 1.2,
        run: (game, c, ctx) => {
          const p = (ctx.prov != null && game.world.provinces[ctx.prov]) || evRichProvince(game, c);
          if (p) addBuilding(p, ctx.bType || 'coalMine', 1, typeof ownersAllowed === 'function' && !ownersAllowed(c));
          evShiftWealth(game, c, ['capitalists'], 0.3);
          return p ? `Domestic financiers bring the new works online in ${p.name}.` : '';
        } },
      { label: 'Sell a concession to foreign investors', fx: { money: 0.005, business: 2 },
        ai: (game, c) => 0.2 + (c.treasury < 0 ? 0.6 : 0) + Math.max(0, c.ideo.econ) * 0.4 - Math.max(0, c.ideo.auth) * 0.2,
        cond: (game, c, ctx) => ctx.other != null && !!game.countries[ctx.other] && game.countries[ctx.other].alive,
        run: (game, c, ctx) => {
          const p = (ctx.prov != null && game.world.provinces[ctx.prov]) || evRichProvince(game, c);
          if (p) addBuilding(p, ctx.bType || 'coalMine', 1, typeof ownersAllowed === 'function' && !ownersAllowed(c));
          addRel(game, c.id, ctx.other, 14);
          evMoveShift(c, 'nationalist', 1.5, 5);
          return `Foreign capital builds the extraction works at no cost to the treasury. Relations +14.`;
        },
        next: (game) => (game.rng.chance(0.55) ? { id: 'concessionDispute', delay: game.rng.int(6, 12) } : null) },
    ],
  },
  {
    id: 'concessionDispute', kind: 'expression', title: 'Outrage Over the Foreign Concession', weight: 0, triggered: true,
    text: (game, c, ctx) => {
      const p = ctx.prov != null ? game.world.provinces[ctx.prov] : evRichProvince(game, c);
      const fo = ctx.other != null && game.countries[ctx.other] ? game.countries[ctx.other].name : 'the foreign consortium';
      return `Dividends are pouring out of the concession in ${p ? p.name : capitalName(game, c)} straight to ${fo}. Nationalist newspapers denounce the lease as a sell-out of the nation's patrimony.`;
    },
    options: [
      { label: 'Nationalize the concession', fx: { approval: 5, business: -5 },
        run: (game, c, ctx) => {
          if (ctx.other != null && game.countries[ctx.other]) addRel(game, c.id, ctx.other, -28);
          evMoveShift(c, 'nationalist', 0, -10);
          return 'The state seizes the works. Nationalist crowds cheer; foreign diplomats lodge a furious protest.';
        } },
      { label: 'Renegotiate royalties (+1% tax rate)', fx: { approval: 2 },
        cond: (game, c) => c.policy.tax <= POLICY_LIMITS.tax.max - 0.01,
        run: (game, c, ctx) => {
          evBumpPolicy(c, 'tax', 0.01);
          if (ctx.other != null && game.countries[ctx.other]) addRel(game, c.id, ctx.other, -8);
          return 'A tougher royalty schedule brings more revenue home while keeping the contract alive.';
        } },
      { label: 'Honor the treaty to protect credit abroad', fx: { business: 4, approval: -4 },
        run: (game, c, ctx) => {
          if (ctx.other != null && game.countries[ctx.other]) addRel(game, c.id, ctx.other, 10);
          evMoveShift(c, 'nationalist', 2, 10);
          return 'Foreign bankers applaud our restraint; nationalists call the cabinet weak.';
        } },
    ],
  },
  {
    id: 'breadShortage', kind: 'expression', title: 'Bread Lines in the Capital', weight: 1.1,
    cond: (game, c) => c.econ && c.econ.prices && c.econ.prices.grain > GOODS.grain.base * 1.26,
    text: (game, c) => {
      const pctOver = Math.round((c.econ.prices.grain / GOODS.grain.base - 1) * 100);
      return `Grain stands ${pctOver}% above its normal price. Bakers in ${capitalName(game, c)} are shuttering early, and angry queues of mothers and laborers stretch down the avenues.`;
    },
    options: [
      { label: 'Slash tariffs 4 points to let foreign grain flood in', fx: { workers: 5, approval: 3 },
        ai: (game, c) => 0.4 + Math.max(0, c.ideo.econ) * 1.2 + (free(c) ? 0.3 : 0),
        cond: (game, c) => (c.policy.tariff || 0) >= 0.04,
        run: (game, c) => { evBumpPolicy(c, 'tariff', -0.04); return `Tariffs drop to ${Math.round(c.policy.tariff * 100)}%. Imported grain eases the bakeries.`; } },
      { label: 'Issue emergency bread stipends', fx: { money: -0.004, approval: 4, workers: 4 },
        ai: (game, c) => 0.4 + Math.max(0, -c.ideo.econ) * 1.2 + (c.treasury > 0 ? 0.3 : 0),
        run: (game, c) => { evShiftWealth(game, c, ['workers', 'laborers', 'peasants'], 0.4); return 'State vouchers keep bread on working tables through the pinch.'; } },
      { label: 'Ration loaves and post police at the bakeries', fx: { unrest: -4, freedom: -3, approval: -4 },
        ai: (game, c) => 0.1 + Math.max(0, c.ideo.auth) * 1.4,
        run: (game, c) => { evBumpPolicy(c, 'police', 0.5); evMoveShift(c, 'labor', 1.5, 9); return 'Order holds at the bakery doors, though empty stomachs breed resentment.'; } },
    ],
  },
  {
    id: 'steelTrust', kind: 'expression', title: 'The Steel Syndicate', weight: 0.85,
    cond: (game, c) => provincesOf(game, c.id).some(p => (p.buildings || []).some(b => (b.t === 'steelMill' || b.t === 'toolWorks') && b.level >= 1)),
    text: (game, c) => `The largest steel and machinery magnates have secretly formed a cartel to fix prices and squeeze smaller workshops. Factory managers hail "orderly markets"; workers and builders cry monopoly.`,
    options: [
      // AI governments: the left breaks up the trust, statists and the right charter a champion, the centre taxes the profits.
      { label: 'Break up the trust and enforce fair pay (+2% wages)', fx: { workers: 5, business: -6 },
        ai: (game, c) => 0.5 + Math.max(0, -c.ideo.econ) * 1.4 + (free(c) ? 0.2 : 0),
        run: (game, c) => { evBumpWage(c, 1.02); evShiftWealth(game, c, ['capitalists'], -0.2); return 'Antitrust courts dissolve the cartel; wages edge up 2%.'; } },
      { label: 'Charter them as a national industrial champion', fx: { money: -0.004, business: 6, workers: -3 },
        ai: (game, c) => 0.4 + Math.max(0, c.ideo.econ) * 0.8 + Math.max(0, c.ideo.auth) * 0.8,
        run: (game, c) => {
          const p = provincesOf(game, c.id).find(x => (x.buildings || []).some(b => b.t === 'steelMill')) || evRichProvince(game, c);
          if (p) addBuilding(p, 'steelMill', 1, typeof ownersAllowed === 'function' && !ownersAllowed(c));
          return p ? `The syndicate expands steel capacity in ${p.name}.` : '';
        } },
      { label: 'Tax excess syndicate profits (+1% tax rate)', fx: { business: -3, approval: 2 },
        ai: (game, c) => 0.7 + (c.treasury < 0 ? 0.3 : 0) - Math.abs(c.ideo.econ) * 0.3,
        cond: (game, c) => c.policy.tax <= POLICY_LIMITS.tax.max - 0.01,
        run: (game, c) => { evBumpPolicy(c, 'tax', 0.01); return `Taxes rise to ${Math.round(c.policy.tax * 100)}%, turning monopoly rents into public revenue.`; } },
    ],
  },
  {
    id: 'railwayMania', chance: true, kind: 'expression', title: 'Railway Mania', weight: 0.85,
    cond: (game, c) => c.growthAvg > 0 && (c.policy.infrastructure || 0) < 7,
    text: (game, c) => `Speculators are flooding the bourse with prospectuses for a grand trunk railway linking the provinces to ${capitalName(game, c)}. Fortunes are being pledged overnight—some on solid surveys, others on thin air.`,
    options: [
      // AI governments: the left and statists build under state engineers, the right lets the syndicate run, the cautious regulate the loans.
      { label: 'Build the trunk line under state engineers (+1% infrastructure)', fx: { business: 2, workers: 3 },
        ai: (game, c) => 0.6 + Math.max(0, -c.ideo.econ) * 1.0 + Math.max(0, c.ideo.auth) * 0.4,
        cond: (game, c) => (c.policy.infrastructure || 0) <= POLICY_LIMITS.infrastructure.max - 1,
        run: (game, c) => { evBumpPolicy(c, 'infrastructure', 1); return 'State engineers lay heavy iron and stone viaducts across the provinces.'; } },
      { label: 'Let the private railway syndicate run full steam', fx: { business: 6 },
        ai: (game, c) => 0.4 + Math.max(0, c.ideo.econ) * 1.4,
        run: (game, c) => { evShiftWealth(game, c, ['capitalists'], 0.35); return 'Track goes down at breakneck speed, though inspectors warn of cut corners.'; },
        next: (game) => (game.rng.chance(0.5) ? { id: 'viaductCollapse', delay: game.rng.int(4, 9) } : null) },
      { label: 'Mandate strict bank oversight of railway loans', fx: { business: -3, intelligentsia: 2 },
        ai: (game, c) => 0.4 + (c.laws && c.laws.banking === 'unregulated' ? 0.4 : 0) + Math.max(0, -c.ideo.econ) * 0.3,
        cond: (game, c) => c.laws && c.laws.banking === 'unregulated' && !c.reform,
        run: (game, c) => { const r = proposeLaw(game, c, 'banking', 'regulated'); return r.ok ? 'A banking regulation bill goes forward to curb speculative lending.' : r.msg; } },
    ],
  },
  {
    id: 'viaductCollapse', kind: 'expression', title: 'The Viaduct Collapses', weight: 0, triggered: true,
    text: () => `A mail train has plunged into a river gorge after a privately built iron viaduct buckled in heavy rain. Engineers blame cheap girders and bribed inspectors from the railway boom.`,
    options: [
      { label: 'Prosecute the directors and nationalize the line', fx: { corruption: -5, business: -6, approval: 4 },
        run: (game, c) => { evBumpPolicy(c, 'infrastructure', 0.5); evShiftWealth(game, c, ['capitalists'], -0.2); return 'State crews take over the tracks and rebuild the bridge to standard.'; } },
      { label: 'Bail out the railway to keep freight moving', fx: { money: -0.005, business: 4, workers: -5 },
        run: (game, c) => { evBumpPolicy(c, 'infrastructure', 0.3); return 'Public funds patch the line while shareholders walk away whole.'; } },
      { label: 'Quietly settle the inquiry', fx: { corruption: 5, approval: -4 },
        run: (game, c) => { evMoveShift(c, 'liberal', 1.5, 8); return 'The report is buried, fueling outrage in the opposition press.'; } },
    ],
  },

  // ==================================================== FINANCE, DEBT & TRADE
  {
    id: 'bondRevolt', kind: 'expression', title: 'Bondholders Demand Higher Yields', weight: 1,
    cond: (game, c) => -c.treasury / Math.max(0.01, c.gdpNom || c.gdp) > 0.45,
    text: (game, c) => {
      const ratio = Math.round(-c.treasury / Math.max(0.01, c.gdpNom || c.gdp) * 100);
      return `With public debt at ${ratio}% of GDP, institutional buyers are balking at our latest treasury auction. Financiers warn that without a credible plan to narrow the deficit, credit will dry up.`;
    },
    options: [
      { label: 'Raise taxes 2 points to reassure the markets', fx: { business: -3, approval: -3 },
        cond: (game, c) => c.policy.tax <= POLICY_LIMITS.tax.max - 0.02,
        run: (game, c) => { evBumpPolicy(c, 'tax', 0.02); return `Taxes rise to ${Math.round(c.policy.tax * 100)}%. Bond auctions clear smoothly.`; } },
      { label: 'Trim spending: cut welfare 1.5% of GDP', fx: { workers: -5, business: 4 },
        cond: (game, c) => (c.policy.welfare || 0) >= 1.5,
        run: (game, c) => { evBumpPolicy(c, 'welfare', -1.5); return 'The budget tightens; bond yields cool at the poor\'s expense.'; } },
      { label: 'Trim spending: cut military 1.5% of GDP', fx: { military: -6, business: 3 },
        cond: (game, c) => (c.policy.military || 0) >= 2.5 && !isAtWar(game, c.id),
        run: (game, c) => { evBumpPolicy(c, 'military', -1.5); for (const g of c.generals || []) g.favor = (g.favor || 0) - 6; return 'The officers grumble, but the treasury breathes easier.'; } },
      { label: 'Defy the bankers and lean on domestic savings', fx: { business: -5, approval: 2 },
        run: (game, c) => { evShiftWealth(game, c, ['capitalists'], -0.15); return 'Domestic banks absorb the issue reluctantly.'; } },
    ],
  },
  {
    id: 'goldDrain', kind: 'expression', title: 'Run on the Gold Vaults', weight: 1,
    cond: (game, c) => c.laws && c.laws.monetary === 'gold' && c.econ && (c.econ.reserves || 0) < (c.gdpNom || c.gdp) * 0.08,
    text: () => `Rumors of an impending devaluation have sent merchants lining up at the mint to exchange paper notes for gold sovereigns. Bullion reserves are thinning by the week.`,
    options: [
      { label: 'Defend the gold peg with higher taxes (+1.5%)', fx: { business: -2, approval: -3 },
        cond: (game, c) => c.policy.tax <= POLICY_LIMITS.tax.max - 0.015,
        run: (game, c) => { evBumpPolicy(c, 'tax', 0.015); return 'Tight fiscal policy slows imports and steadies the vaults.'; } },
      { label: 'Propose leaving gold for a central bank', fx: { business: -3, workers: 3 },
        cond: (game, c) => !c.reform,
        run: (game, c) => { const r = proposeLaw(game, c, 'monetary', 'centralBank'); return r.ok ? 'A bill to establish a managed central bank goes before lawmakers.' : r.msg; } },
      { label: 'Arrange an emergency bullion swap with a trading partner', fx: { money: -0.001 },
        cond: (game, c) => (c.trade || []).length > 0 || getNeighbors(game, c.id).length > 0,
        run: (game, c) => {
          const pid = (c.trade && c.trade[0]) != null ? c.trade[0] : getNeighbors(game, c.id)[0];
          if (pid != null && game.countries[pid]) addRel(game, c.id, pid, -8);
          if (c.econ) c.econ.reserves = (c.econ.reserves || 0) + (c.gdpNom || c.gdp) * 0.02;
          return 'Foreign bullion shores up the vaults, at a diplomatic price.';
        } },
    ],
  },
  {
    id: 'smugglingRing', kind: 'expression', title: 'Smugglers Along the Coast', weight: 0.9,
    cond: (game, c) => (c.policy.tariff || 0) >= 0.14,
    text: (game, c) => `With tariffs at ${Math.round(c.policy.tariff * 100)}%, fast schooners and mountain caravans are slipping untaxed textiles and tools past customs every night. Local factory owners demand action.`,
    options: [
      { label: 'Expand customs cutters and border patrols (+0.5% police)', fx: { corruption: -4, business: 3 },
        ai: (game, c) => 0.4 + Math.max(0, c.ideo.auth) * 1.0 + Math.max(0, -c.ideo.econ) * 0.3,
        cond: (game, c) => (c.policy.police || 0) <= POLICY_LIMITS.police.max - 0.5,
        run: (game, c) => { evBumpPolicy(c, 'police', 0.5); return 'Revenue cutters sweep the coves and customs receipts recover.'; } },
      { label: 'Cut tariffs 3 points to take the profit out of smuggling', fx: { approval: 2, business: -3 },
        ai: (game, c) => 0.3 + Math.max(0, c.ideo.econ) * 1.4,
        run: (game, c) => { evBumpPolicy(c, 'tariff', -0.03); return `Tariffs fall to ${Math.round(c.policy.tariff * 100)}%, undercutting the smugglers' margins.`; } },
      { label: 'Strike a quiet deal with port merchants', fx: { corruption: 4, business: 2 },
        ai: (game, c) => 0.1 + c.corruption / 80 + (evTrait(c, 'corrupt') ? 0.6 : 0) - (evTrait(c, 'honest') ? 0.1 : 0),
        run: (game, c) => { evShiftWealth(game, c, ['capitalists'], 0.2); return 'Customs officials look away; goods stay plentiful on the docks.'; } },
    ],
  },
  {
    id: 'dockCongestion', kind: 'expression', title: 'Choked Harbors', weight: 0.8,
    cond: (game, c) => (c.trade || []).length > 0,
    setup: (game, c) => ({ other: game.rng.pick(c.trade) }),
    text: (game, c, ctx) => {
      const p = ctx.other != null ? game.countries[ctx.other] : null;
      return `Steamships carrying cargo for ${p ? p.name : 'our trading partners'} sit anchored three deep outside our main harbor. Warehouses are bursting and cranes break down faster than crews can mend them.`;
    },
    options: [
      { label: 'Modernize the quays and cranes (+0.6% infrastructure)', fx: { business: 4, workers: 2 }, ai: (game, c) => evSpendWill(c, 0.6, 0.3 + 0.3 * (GOVS[c.gov].base.business || 0)),
        cond: (game, c) => (c.policy.infrastructure || 0) <= POLICY_LIMITS.infrastructure.max - 0.6,
        run: (game, c, ctx) => { evBumpPolicy(c, 'infrastructure', 0.6); if (ctx.other != null && game.countries[ctx.other]) addRel(game, c.id, ctx.other, 6); return 'New iron cranes and rail spurs clear the backlog.'; } },
      // The market right hires day-laborers; a strapped treasury or a protectionist (authoritarian or nationalist) state charges foreign hulls.
      { label: 'Hire casual day-laborers on the docks', fx: { business: 3, workers: -4 },
        ai: (game, c) => 0.3 + Math.max(0, c.ideo.econ) * 1.0 - (free(c) && c.laws && c.laws.labor === 'unions' ? 0.2 : 0),
        run: (game, c) => { evBumpWage(c, 0.99); evMoveShift(c, 'labor', 1, 5); return 'Ships unload faster, but dock unions fume over undercut wages.'; } },
      { label: 'Impose harbor demurrage fees on foreign hulls', fx: { money: 0.002 },
        ai: (game, c) => 0.25 + Math.max(0, c.ideo.auth) * 0.5 + evStrapped(c) * 0.5 + (evTrait(c, 'diplomat') ? -0.15 : 0),
        run: (game, c, ctx) => { if (ctx.other != null && game.countries[ctx.other]) addRel(game, c.id, ctx.other, -10); return 'Port fees fill the treasury; foreign shippers grumble.'; } },
    ],
  },
  {
    id: 'armsProfiteers', kind: 'expression', title: 'Shoddy Rifles at the Front', weight: 1.1,
    cond: (game, c) => isAtWar(game, c.id),
    text: () => `Frontline quartermasters have sent back crates of misfiring rifles and paper-soled boots sold to the war ministry at triple peacetime prices. Soldiers are furious.`,
    options: [
      // AI governments: the honest, the army's backers and the left prosecute; the middle and a strapped
      // treasury claw the money back; the corrupt and business's backers hush it up.
      { label: 'Prosecute the contractors and audit every arms mill', fx: { corruption: -6, business: -5, military: 5 },
        ai: (game, c) => Math.max(0.05, 0.4 + 0.4 * (GOVS[c.gov].base.military || 0) + Math.max(0, -c.ideo.econ) * 0.6
          + (evTrait(c, 'honest') || evTrait(c, 'paranoid') ? 0.5 : 0) - (evTrait(c, 'corrupt') ? 0.4 : 0)),
        run: (game, c) => { for (const g of c.generals || []) g.favor = (g.favor || 0) + 10; evShiftWealth(game, c, ['capitalists'], -0.2); return 'Profiteers face tribunals; morale rebounds in the trenches.'; } },
      { label: 'Claw back excess profits and tighten inspection', fx: { money: 0.004, business: -2, military: 2 },
        ai: (game, c) => 0.6 + (evTrait(c, 'cautious') ? 0.3 : 0) + evStrapped(c) * 0.4,
        run: (game, c) => { for (const g of c.generals || []) g.favor = (g.favor || 0) + 4; return 'Fines recover funds for the war chest and faulty batches are replaced.'; } },
      { label: 'Hush it up so factory deliveries do not pause', fx: { corruption: 5, business: 3, military: -5 },
        ai: (game, c) => 0.1 + (evTrait(c, 'corrupt') ? 0.8 : 0) + 0.3 * (GOVS[c.gov].base.business || 0) + Math.max(0, c.ideo.econ) * 0.3
          - (free(c) ? 0.1 : 0) - (evTrait(c, 'honest') ? 0.3 : 0),
        run: (game, c) => { c.army *= 0.97; for (const g of c.generals || []) g.favor = (g.favor || 0) - 8; return 'Crates keep rolling, though officers whisper of betrayal at home.'; } },
    ],
  },

  // ==================================================== CULTURE, MINORITIES & IDEAS
  {
    id: 'languageSchools', kind: 'expression', title: 'The Tongue of the Schools', weight: 0.95,
    cond: (game, c) => !!evMinorityProv(game, c),
    setup: (game, c) => { const p = evMinorityProv(game, c); return p ? { prov: p.id, cult: p.culture } : {}; },
    text: (game, c, ctx) => {
      const p = ctx.prov != null ? game.world.provinces[ctx.prov] : evMinorityProv(game, c);
      const cname = p && typeof cultureName === 'function' ? cultureName(game, p.culture) : 'minority';
      return `Parents and teachers in ${p ? p.name : 'the border provinces'} are petitioning to teach children in their native ${cname} tongue alongside the national language. Nationalists call it the first step to separatism.`;
    },
    options: [
      { label: 'Authorize bilingual schools (+0.4% education)', fx: { intelligentsia: 4 },
        ai: (game, c) => 0.4 + Math.max(0, -c.ideo.auth) * 1.2 + (free(c) ? 0.2 : 0),
        cond: (game, c) => (c.policy.education || 0) <= POLICY_LIMITS.education.max - 0.4,
        run: (game, c, ctx) => { evBumpPolicy(c, 'education', 0.4); evShiftGrievance(game, c, -14, ctx.prov); evMoveShift(c, 'nationalist', 1, 6); return 'Bilingual classrooms ease regional tensions.'; } },
      { label: 'Enforce the national language in every classroom', fx: { intelligentsia: -3 },
        ai: (game, c) => 0.2 + Math.max(0, c.ideo.auth) * 1.2 + ((c.movements && c.movements.nationalist && c.movements.nationalist.support) || 0) / 25,
        run: (game, c, ctx) => { evShiftGrievance(game, c, 14, ctx.prov); evMoveShift(c, 'nationalist', 0, -6); return 'Inspectors remove minority primers. Regional grievance deepens.'; } },
      { label: 'Introduce a bill for equal citizenship', fx: { intelligentsia: 5 },
        ai: (game, c) => 0.2 + Math.max(0, -c.ideo.auth) * 1.4 + (free(c) ? 0.3 : 0),
        cond: (game, c) => c.laws && c.laws.citizenship !== 'equal' && !c.reform,
        run: (game, c, ctx) => { const r = proposeLaw(game, c, 'citizenship', 'equal'); evShiftGrievance(game, c, -8, ctx.prov); return r.ok ? 'An equal-citizenship bill goes before lawmakers.' : r.msg; } },
    ],
  },
  {
    id: 'provocativeBook', kind: 'expression', title: 'A Scandalous Novel', weight: 0.85,
    cond: (game, c) => ((c.econ && c.econ.literacy) || 0) > 0.35,
    text: (game, c) => `A biting satirical novel mocking ministers, bishops and generals is selling out every bookshop in ${capitalName(game, c)}. Café tables roar with laughter while traditionalists demand it be pulled from the shelves.`,
    options: [
      // AI governments: liberal states let it sell, the authoritarian and the devout ban it, the rest answer it in print.
      { label: 'Defend free expression and let it sell', fx: { intelligentsia: 6, clergy: -4, freedom: 2 },
        ai: (game, c) => 0.4 + Math.max(0, -c.ideo.auth) * 1.4 + (c.laws && c.laws.press === 'free' ? 0.4 : 0),
        run: (game, c) => { evMoveShift(c, 'liberal', 1, -8); evMoveShift(c, 'clerical', 0, 5); return 'Bookshops stay open. Writers hail an age of candor.'; } },
      { label: 'Ban the book and seize the printing plates', fx: { clergy: 4, intelligentsia: -8, freedom: -5 },
        ai: (game, c) => 0.2 + Math.max(0, c.ideo.auth) * 1.2 + (c.gov === 'theocracy' ? 0.6 : 0),
        run: (game, c) => { evMoveShift(c, 'liberal', 2, 10); return 'Smuggled editions fetch triple price in the universities.'; } },
      { label: 'Commission loyalist essays to answer it in print', fx: { money: -0.001, legitimacy: 2 },
        ai: (game, c) => 0.6,
        run: (game, c) => { const rp = typeof rulingPartyObj === 'function' ? rulingPartyObj(c) : null; if (rp) rp.boost = (rp.boost || 0) + 0.08; return 'Pro-government periodicals flood the kiosks.'; } },
    ],
  },
  {
    id: 'immigrantQuarter', kind: 'expression', title: 'Newcomers in the Harbor Ward', weight: 0.8,
    cond: (game, c) => c.laws && c.laws.migration !== 'closed' && provincesOf(game, c.id).length > 0,
    text: (game, c) => `Waves of foreign laborers have settled in the dockside wards of ${capitalName(game, c)}, opening workshops and bakeries. Some factory owners welcome the eager hands; local guilds complain of crowded tenements and lower pay.`,
    options: [
      // AI governments: the left and liberals house the newcomers, nationalists and the authoritarian move to close the borders, the market right leaves the wards alone.
      { label: 'Fund new housing and neighborhood integration', fx: { intelligentsia: 3, approval: 2 },
        ai: (game, c) => 0.5 + Math.max(0, -c.ideo.econ) * 1.0 + Math.max(0, -c.ideo.auth) * 0.4,
        run: (game, c) => {
          const p = game.world.provinces[c.capital] || evRichProvince(game, c);
          const cost = evSpendHousing(c, p, (p && p.housing ? p.housing * 0.04 : 80));
          evShiftGrievance(game, c, -8, p && p.id);
          return `New housing eases crowding in the harbor ward (${fmtMoney(cost)}).`;
        } },
      { label: 'Propose closing the borders to new arrivals', fx: { workers: 3, business: -4 },
        ai: (game, c) => 0.2 + Math.max(0, c.ideo.auth) * 1.0 + ((c.movements && c.movements.nationalist && c.movements.nationalist.support) || 0) / 30,
        cond: (game, c) => !c.reform,
        run: (game, c) => { const r = proposeLaw(game, c, 'migration', 'closed'); evMoveShift(c, 'nationalist', 0, -6); return r.ok ? 'A border-closure bill goes forward.' : r.msg; } },
      { label: 'Leave the wards to settle things themselves', fx: { business: 3, workers: -3 },
        ai: (game, c) => 0.3 + Math.max(0, c.ideo.econ) * 1.0,
        run: (game, c) => { evMoveShift(c, 'nationalist', 2, 6); return 'Workshops hum, though street tension simmers between old and new residents.'; } },
    ],
  },
  {
    id: 'worldFair', chance: true, kind: 'shock', title: 'The International Exposition', weight: 0.7, once: true,
    cond: (game, c) => !isAtWar(game, c.id) && c.stability > 45,
    text: (game, c) => `Foreign chambers of commerce invite ${c.name} to host a grand International Exposition of industry, science and art in ${capitalName(game, c)}. Pavilions of iron and glass would showcase our nation to the world.`,
    options: [
      { label: 'Build a dazzling pavilion of iron and glass', fx: { money: -0.006, approval: 5, legitimacy: 4 },
        run: (game, c) => {
          for (const n of getNeighbors(game, c.id)) addRel(game, c.id, n, 8);
          if (c.research && c.research.current) c.research.progress += 15 * TECH_COST_SCALE;
          return 'Envoys and inventors flock to the capital. Neighbor relations +8 and research leaps ahead.';
        } },
      { label: 'Host a practical trade fair for manufacturers', fx: { money: -0.002, business: 5 },
        run: (game, c) => {
          for (const n of getNeighbors(game, c.id)) addRel(game, c.id, n, 4);
          evShiftWealth(game, c, ['capitalists'], 0.2);
          return 'Export orders fill the factories\' books.';
        } },
      { label: 'Decline and keep the treasury intact', fx: { business: -2 },
        run: (game, c) => { evBumpPolicy(c, 'infrastructure', 0.2); return 'Funds stay in domestic roads and rails instead of spectacle.'; } },
    ],
  },
  {
    id: 'brainDrain', kind: 'expression', title: 'Scholars Leaving Abroad', weight: 0.85,
    cond: (game, c) => ((c.econ && c.econ.literacy) || 0) > 0.3 && (c.freedom < 45 || (c.econ && (c.econ.realWage || 1) < 0.95)),
    text: () => `Young doctors, engineers and university lecturers are taking posts abroad, citing cramped salaries and heavy-handed censors. Our academies warn that a generation of talent is slipping away.`,
    options: [
      { label: 'Raise university and research stipends (+0.8% education)', fx: { intelligentsia: 6 },
        ai: (game, c) => 0.5 + Math.max(0, -c.ideo.auth) * 0.8 + (evTrait(c, 'reformer') || evTrait(c, 'technocrat') ? 0.5 : 0),
        cond: (game, c) => (c.policy.education || 0) <= POLICY_LIMITS.education.max - 0.8,
        run: (game, c) => { evBumpPolicy(c, 'education', 0.8); if (c.research && c.research.current) c.research.progress += 10 * TECH_COST_SCALE; return 'Better laboratories and salaries persuade scholars to stay.'; } },
      { label: 'Raise professional pay across the board (+2% wages)', fx: { intelligentsia: 4, business: -3 },
        ai: (game, c) => 0.3 + Math.max(0, -c.ideo.econ) * 1.0,
        run: (game, c) => { evBumpWage(c, 1.02); return 'Higher pay stems the departures, though employers feel the cost.'; } },
      { label: 'Restrict foreign travel for graduates', fx: { freedom: -6, intelligentsia: -8 },
        ai: (game, c) => 0.05 + Math.max(0, c.ideo.auth) * 1.4 + (evTrait(c, 'paranoid') ? 0.5 : 0),
        run: (game, c) => { evMoveShift(c, 'liberal', 1.5, 10); evBumpPolicy(c, 'police', 0.3); return 'Exit visas keep bodies in the country, though loyalty withers.'; } },
    ],
  },

  // ==================================================== SCIENCE, UNIVERSITIES & PRESS
  {
    // An expression of the nation's research base (tech.js, ideas.js): it fires only where the academy has the
    // graduates and the schools' budget to make one (graduates 3% of adults or more, education 3% of GDP or more;
    // about a fifth of nation-months, where before it fired whenever anything was being researched), and every
    // answer is measured in months of the nation's own research (researchRate), so a richer academy gains more.
    id: 'breakthrough', chance: true, kind: 'expression', title: 'Breakthrough at the Academy', weight: 0.85,
    cond: (game, c) => !!(c.research && c.research.current && TECHS[c.research.current]) && (c.uni || 0) >= ACADEMY.UNI && (c.policy.education || 0) >= ACADEMY.EDU,
    text: (game, c) => {
      const t = TECHS[c.research.current];
      return `With ${((c.uni || 0) * 100).toFixed(1)}% of adults university-educated and ${(c.policy.education || 0).toFixed(1)}% of GDP spent on schools, researchers at the national academy have made an unexpected breakthrough on "${t ? t.name : 'our current project'}". With extra laboratory equipment they could finish months ahead of schedule.`;
    },
    options: [
      { label: 'Pour state funds into the laboratory', fx: { money: -0.004, intelligentsia: 4 },
        run: (game, c) => { const m = academyMonths(c, ACADEMY.FUND); return m ? `The academy races ahead: ${m} months of research gained.` : ''; } },
      { label: 'Turn the prototypes straight over to industry', fx: { business: 4 },
        run: (game, c) => {
          const p = evRichProvince(game, c);
          if (p) addBuilding(p, 'toolWorks', 1, typeof ownersAllowed === 'function' && !ownersAllowed(c));
          academyMonths(c, ACADEMY.INDUSTRY);
          return p ? `A new tool works opens in ${p.name} using the prototype.` : '';
        } },
      { label: 'Publish the findings in international journals', fx: { intelligentsia: 6, approval: 2 },
        run: (game, c) => {
          for (const n of getNeighbors(game, c.id)) addRel(game, c.id, n, 6);
          academyMonths(c, ACADEMY.PUBLISH);
          return 'Foreign universities hail our scientists. Neighbor relations +6.';
        } },
    ],
  },
  {
    id: 'pressWar', kind: 'expression', title: 'War of the Broadsheets', weight: 0.8,
    cond: (game, c) => c.laws && c.laws.press !== 'state',
    text: (game, c) => `Two rival newspaper syndicates in ${capitalName(game, c)} have turned the morning papers into a bare-knuckle brawl of rumors, cartoons and sensational exposes—and both have started targeting cabinet ministers.`,
    options: [
      // AI governments: liberal states stay above the fray, the corrupt brief their friends, the authoritarian license the press.
      { label: 'Stay above the fray and uphold press freedom', fx: { intelligentsia: 5, legitimacy: 3 },
        ai: (game, c) => 0.5 + Math.max(0, -c.ideo.auth) * 1.2 + (free(c) ? 0.3 : 0),
        run: (game, c) => { evMoveShift(c, 'liberal', 0, -6); return 'Editors praise the government\'s thick skin.'; } },
      { label: 'Feed exclusive briefings to the friendlier syndicate', fx: { corruption: 2, intelligentsia: -2 },
        ai: (game, c) => 0.3 + c.corruption / 100,
        run: (game, c) => { const rp = typeof rulingPartyObj === 'function' ? rulingPartyObj(c) : null; if (rp) rp.boost = (rp.boost || 0) + 0.14; return 'Favorable front pages lift the government\'s standing.'; } },
      { label: 'Introduce a bill for press licensing', fx: { intelligentsia: -8, freedom: -4 },
        ai: (game, c) => 0.1 + Math.max(0, c.ideo.auth) * 1.2,
        cond: (game, c) => c.laws && c.laws.press === 'free' && !c.reform,
        run: (game, c) => { const r = proposeLaw(game, c, 'press', 'licensed'); return r.ok ? 'A press-licensing bill goes before lawmakers.' : r.msg; } },
    ],
  },
  {
    id: 'radioBroadcast', kind: 'shock', title: 'The Wireless Charter', weight: 0.75, once: true,
    cond: (game, c) => (c.econ ? c.econ.tech : (c.tech || 1)) >= 0.9,
    text: (game, c) => `Engineers have erected tall copper radio masts outside ${capitalName(game, c)}. Overnight, voices and music can reach every parlor in the country—and parliament must decide who holds the license.`,
    options: [
      { label: 'Establish an independent public broadcaster (+0.4% education)', fx: { approval: 4, intelligentsia: 4 },
        cond: (game, c) => (c.policy.education || 0) <= POLICY_LIMITS.education.max - 0.4,
        run: (game, c) => { evBumpPolicy(c, 'education', 0.4); return 'Evening news and lectures knit the country together.'; } },
      { label: 'Auction commercial licenses to private syndicates', fx: { money: 0.003, business: 6 },
        run: (game, c) => { evShiftWealth(game, c, ['capitalists'], 0.25); return 'Commercial stations multiply across every major city.'; } },
      { label: 'Keep the transmitters under the Information Ministry', fx: { freedom: -4, legitimacy: 3, intelligentsia: -5 },
        run: (game, c) => { const rp = typeof rulingPartyObj === 'function' ? rulingPartyObj(c) : null; if (rp) rp.boost = (rp.boost || 0) + 0.16; evMoveShift(c, 'liberal', 1, 6); return 'Every broadcast carries the government\'s voice.'; } },
    ],
  },

  // ==================================================== WARTIME, VETERANS & DIPLOMACY
  {
    id: 'antiWarRally', kind: 'expression', title: 'Mothers\' Vigil for Peace', weight: 1.0,
    cond: (game, c) => isAtWar(game, c.id) && (c.warExhaustion || 0) > 18,
    text: (game, c) => `Hundreds of women in black shawls and university students have gathered outside the War Ministry in ${capitalName(game, c)}, holding up casualty lists and demanding an end to the slaughter.`,
    options: [
      { label: 'Allow the vigil to stand in peace', fx: { approval: 2, military: -3 },
        ai: (game, c) => 0.3 + Math.max(0, -c.ideo.auth) * 1.4 + (free(c) ? 0.4 : 0),
        run: (game, c) => { evMoveShift(c, 'liberal', 1, -8); return 'The crowd disperses quietly at dusk, grateful not to be clubbed.'; } },
      { label: 'Break up the demonstration under wartime order', fx: { freedom: -5, military: 4, intelligentsia: -6 },
        ai: (game, c) => 0.1 + Math.max(0, c.ideo.auth) * 1.4 + (evTrait(c, 'militarist') ? 0.4 : 0),
        run: (game, c) => { evMoveShift(c, 'liberal', 1.5, 14); for (const g of c.generals || []) g.favor = (g.favor || 0) + 6; return 'Police clear the avenue. The anti-war underground grows more militant.'; } },
      { label: 'Sponsor a patriotic rally and soldier-family relief', fx: { money: -0.003, approval: 3 },
        ai: (game, c) => 0.5 + (evTrait(c, 'populist') || evTrait(c, 'charismatic') ? 0.5 : 0) + (c.treasury > 0 ? 0.2 : 0),
        run: (game, c) => { evShiftWealth(game, c, ['soldiers'], 0.6); evMoveShift(c, 'nationalist', 1.5, 0); return 'Stipends for soldiers\' families steady morale on the home front.'; } },
    ],
  },
  {
    id: 'warHero', kind: 'expression', title: 'Hero of the Front', weight: 1.0,
    cond: (game, c) => isAtWar(game, c.id) && (c.generals || []).length > 0,
    setup: (game, c) => {
      const g = (c.generals || []).slice().sort((a, b) => (b.skills.mil || 5) - (a.skills.mil || 5))[0];
      return { gen: g ? g.id : null };
    },
    speaker: (game, c, ctx) => charById(c, ctx.gen),
    text: (game, c, ctx) => {
      const g = charById(c, ctx.gen);
      return `Dispatches from the front hail General ${g ? g.name : 'our commander'} for rallying a wavering line under heavy fire. Crowds are already pasting their portrait in tavern windows—and some ministers whisper about their growing ambition.`;
    },
    options: [
      // AI governments: a populist or militarist leader, or one short of legitimacy, parades the hero; the
      // cautious bring an able general into the cabinet; the paranoid, or a ruler facing an ambitious and
      // disloyal general who could turn the glory into a coup, send them to a staff desk.
      { label: 'Award the highest decoration and hold a parade', fx: { approval: 5, military: 6 },
        ai: (game, c, ctx) => {
          const g = charById(c, ctx.gen), risky = g && (g.ambition ?? 50) > 60 && (g.loyalty ?? 50) < 45;
          return Math.max(0.05, 0.6 + (evTrait(c, 'populist') || evTrait(c, 'militarist') || evTrait(c, 'charismatic') ? 0.5 : 0)
            + Math.max(0, 50 - (c.legitimacy || 50)) / 50 - (risky ? 0.4 : 0) - (evTrait(c, 'paranoid') ? 0.4 : 0));
        },
        run: (game, c, ctx) => { const g = charById(c, ctx.gen); if (g) { g.favor = (g.favor || 0) + 15; g.ambition = clamp((g.ambition ?? 50) + 12, 0, 100); g.skills.mil = clamp((g.skills.mil || 5) + 1, 1, 10); } return 'The nation cheers its hero—and the general knows their own weight.'; } },
      { label: 'Bring them into the cabinet as Defense Minister', fx: { military: 4 },
        ai: (game, c, ctx) => {
          const g = charById(c, ctx.gen), able = g ? ((g.skills && g.skills.mil) || 5) / 10 : 0.5;
          return 0.3 + able * 0.4 + (evTrait(c, 'cautious') ? 0.5 : 0) + 0.3 * (GOVS[c.gov].base.military || 0);
        },
        cond: (game, c, ctx) => !!charById(c, ctx.gen) && (c.generals || []).length > 1,
        run: (game, c, ctx) => {
          const g = charById(c, ctx.gen); if (!g) return '';
          c.generals = c.generals.filter(x => x !== g);
          g.favor = (g.favor || 0) + 10; g.since = game.month;
          installMinister(c, 'defense', g); c.generals.push(makeGeneral(game, c));
          return `${g.name} trades the trenches for the cabinet table.`;
        } },
      { label: 'Quietly reassign them to a staff desk behind the lines', fx: { military: -5 },
        ai: (game, c, ctx) => {
          const g = charById(c, ctx.gen), risky = g && (g.ambition ?? 50) > 60 && (g.loyalty ?? 50) < 45;
          return 0.1 + (evTrait(c, 'paranoid') ? 0.8 : 0) + (risky ? 0.7 : 0) - 0.3 * (GOVS[c.gov].base.military || 0);
        },
        run: (game, c, ctx) => { const g = charById(c, ctx.gen); if (g) { g.favor = (g.favor || 0) - 16; g.ambition = clamp((g.ambition ?? 50) - 8, 0, 100); } return 'The papers lose interest, though the officer corps notices the slight.'; } },
    ],
  },
  {
    id: 'veteransMarch', kind: 'expression', title: 'The Veterans\' Bonus March', weight: 0.95,
    cond: (game, c) => !isAtWar(game, c.id) && ((c.revanchism || 0) > 0.1 || (c.warExhaustion || 0) > 8 || c.factions.military < 55),
    text: (game, c) => `Thousands of demobilized soldiers in faded greatcoats have pitched a tent city outside parliament in ${capitalName(game, c)}, demanding the pensions and jobs promised when they marched away.`,
    options: [
      { label: 'Pass a veterans\' pension expansion (+1% welfare)', fx: { military: 7, approval: 4 }, ai: (game, c) => evSpendWill(c, 1, 0.4 * (GOVS[c.gov].base.military || 0) + Math.max(0, c.ideo.auth) * 0.3),
        cond: (game, c) => (c.policy.welfare || 0) <= POLICY_LIMITS.welfare.max - 1,
        run: (game, c) => { evBumpPolicy(c, 'welfare', 1); evShiftWealth(game, c, ['soldiers'], 0.5); return 'Pensions are enacted; the tent city packs up with cheers.'; } },
      { label: 'Put veterans to work on public highways (+0.6% infrastructure)', fx: { military: 4, workers: 3 }, ai: (game, c) => evSpendWill(c, 0.6, 0.3),
        cond: (game, c) => (c.policy.infrastructure || 0) <= POLICY_LIMITS.infrastructure.max - 0.6,
        run: (game, c) => { evBumpPolicy(c, 'infrastructure', 0.6); return 'Work brigades trade rifles for picks and steam rollers.'; } },
      // Only the authoritarian (the cruel and the paranoid most) clear the camp, never the army's own backers.
      { label: 'Clear the camp with mounted police', fx: { military: -9, approval: -6, unrest: -3 },
        ai: (game, c) => Math.max(0.02, 0.2 + Math.max(0, c.ideo.auth) * 0.8 + (evTrait(c, 'cruel') || evTrait(c, 'paranoid') ? 0.4 : 0)
          + evStrapped(c) * 0.2 - (free(c) ? 0.15 : 0) - 0.4 * (GOVS[c.gov].base.military || 0)),
        run: (game, c) => { evMoveShift(c, 'nationalist', 2.5, 14); for (const g of c.generals || []) g.favor = (g.favor || 0) - 8; return 'Photographs of troops dispersing war veterans shock the country.'; } },
    ],
  },
  {
    id: 'contrabandShip', kind: 'shock', title: 'The Contraband Freighter', weight: 0.85,
    cond: (game, c) => !isAtWar(game, c.id) && !!evActiveExternalWar(game, c),
    setup: (game, c) => {
      const w = evActiveExternalWar(game, c);
      if (!w) return {};
      // The hold's load: a twentieth of the buyer's reserve of shells and cartridges (arsenal.js), at least a few.
      const B = game.countries[w.a[0]];
      const shells = B && B.army > 0 && typeof arsenalNeeds === 'function' ? Math.max(5, arsenalNeeds(B.army, arsenalOf(B)).ammo * 0.05) : 5;
      return { buyer: w.a[0], foe: w.b[0], warName: w.name, shells };
    },
    text: (game, c, ctx) => {
      const buyer = ctx.buyer != null ? game.countries[ctx.buyer] : null;
      const foe = ctx.foe != null ? game.countries[ctx.foe] : null;
      return `A rust-streaked tramp steamer has put into our port for coal, its manifest listing "farm machinery"—but customs inspectors found crates of artillery shells bound for ${buyer ? buyer.name : 'a belligerent'}. Envoys from ${foe ? foe.name : 'their enemy'} demand we impound the cargo.`;
    },
    options: [
      { label: 'Impound the shells for our own arsenals', fx: { military: 4 },
        run: (game, c, ctx) => {
          // The crates go into our magazines (arsenal.js): shells, not men.
          if (typeof arsenalOf === 'function' && c.econ) arsenalOf(c).ammunition += ctx.shells || 0;
          if (ctx.buyer != null && game.countries[ctx.buyer]) addRel(game, c.id, ctx.buyer, -16);
          if (ctx.foe != null && game.countries[ctx.foe]) addRel(game, c.id, ctx.foe, 10);
          return 'Our garrisons gain fresh munitions; the buyer protests our seizure.';
        } },
      { label: 'Let the vessel coal and sail quietly', fx: { money: 0.002 },
        run: (game, c, ctx) => {
          // The shells reach the buyer's magazines.
          const B = ctx.buyer != null ? game.countries[ctx.buyer] : null;
          if (B && B.alive && B.econ && typeof arsenalOf === 'function') arsenalOf(B).ammunition += ctx.shells || 0;
          if (ctx.buyer != null && game.countries[ctx.buyer]) addRel(game, c.id, ctx.buyer, 12);
          if (ctx.foe != null && game.countries[ctx.foe]) addRel(game, c.id, ctx.foe, -12);
          return 'The freighter slips out on the night tide.';
        } },
      { label: 'Hold the ship until peace returns under neutral law', fx: { legitimacy: 2 },
        run: (game, c, ctx) => {
          if (ctx.buyer != null && game.countries[ctx.buyer]) addRel(game, c.id, ctx.buyer, -6);
          if (ctx.foe != null && game.countries[ctx.foe]) addRel(game, c.id, ctx.foe, 6);
          return 'Jurists praise our strict neutrality.';
        } },
    ],
  },
  {
    id: 'diplomaticAsylum', kind: 'shock', title: 'A Political Exile at the Border', weight: 0.85,
    cond: (game, c) => !!evIlliberalNeighbor(game, c),
    setup: (game, c) => { const n = evIlliberalNeighbor(game, c); return n ? { other: n.id } : {}; },
    text: (game, c, ctx) => {
      const o = ctx.other != null ? game.countries[ctx.other] : null;
      return `A renowned jurist and former minister fleeing arrest in ${o ? formalName(o) : 'a neighboring state'} has crossed our frontier by night asking for asylum. Their ambassador has already called at the Foreign Ministry demanding immediate extradition.`;
    },
    options: [
      { label: 'Grant asylum and welcome them into public life', fx: { freedom: 3, intelligentsia: 6 },
        ai: (game, c) => 0.3 + Math.max(0, -c.ideo.auth) * 1.4 + (free(c) ? 0.3 : 0),
        run: (game, c, ctx) => {
          if (ctx.other != null && game.countries[ctx.other]) addRel(game, c.id, ctx.other, -20);
          if (c.research && c.research.current) c.research.progress += 8 * TECH_COST_SCALE;
          return 'The exile settles in the capital. Neighbor relations −20.';
        } },
      { label: 'Hand them over to keep the peace on our border', fx: { freedom: -4, intelligentsia: -8 },
        ai: (game, c) => 0.1 + Math.max(0, c.ideo.auth) * 1.2 + (evTrait(c, 'cautious') ? 0.3 : 0),
        run: (game, c, ctx) => {
          if (ctx.other != null && game.countries[ctx.other]) addRel(game, c.id, ctx.other, 18);
          evMoveShift(c, 'liberal', 1, 8);
          return 'The ambassador sends warm thanks; our own newspapers hang their heads.';
        } },
      { label: 'Quietly arrange passage for them to a distant port', fx: {},
        ai: (game, c) => 0.5 + (evTrait(c, 'diplomat') || evTrait(c, 'cautious') ? 0.5 : 0),
        run: (game, c, ctx) => {
          if (ctx.other != null && game.countries[ctx.other]) addRel(game, c.id, ctx.other, -4);
          return 'The crisis passes with only muted grumbling from either side.';
        } },
    ],
  },

  // ==================================================== REGIME-SPECIFIC FLAVOR
  {
    id: 'courtBlocksDecree', kind: 'expression', title: 'The High Court Strikes Down an Order', weight: 0.95,
    cond: (game, c) => GOVS[c.gov].elections === 'free' && !c.emergency,
    text: (game, c) => `In a packed oak courtroom in ${capitalName(game, c)}, the Supreme Court has ruled one of the cabinet's flagship administrative orders unconstitutional. Legal scholars cheer; impatient ministers urge the government to push back.`,
    options: [
      // AI governments: liberal and free states respect the court; the authoritarian pack it, an ambitious leader most of all.
      { label: 'Respect the bench and revise our approach', fx: { legitimacy: 6, intelligentsia: 5 },
        ai: (game, c) => 0.5 + Math.max(0, -c.ideo.auth) * 1.4 + (free(c) ? 0.5 : 0),
        run: (game, c) => { evMoveShift(c, 'liberal', 0, -6); return 'The rule of law stands stronger for the restraint.'; } },
      { label: 'Campaign against "unelected judges" in the press', fx: { legitimacy: -4, approval: 3 },
        ai: (game, c) => 0.3 + Math.max(0, c.ideo.auth) * 0.6,
        run: (game, c) => { const rp = typeof rulingPartyObj === 'function' ? rulingPartyObj(c) : null; if (rp) rp.boost = (rp.boost || 0) + 0.14; return 'Voters rally to the government, though constitutional lawyers bristle.'; } },
      { label: 'Pack the court with loyal appointees', fx: { legitimacy: -12, freedom: -6, intelligentsia: -10 },
        ai: (game, c) => 0.05 + Math.max(0, c.ideo.auth) * 1.0 * ((c.leader && c.leader.ambition) ?? 50) / 50,
        run: (game, c) => { const rp = typeof rulingPartyObj === 'function' ? rulingPartyObj(c) : null; if (rp) rp.boost = (rp.boost || 0) + 0.18; evMoveShift(c, 'liberal', 2, 12); return 'Compliant justices reverse the ruling, shaking confidence in the courts.'; } },
    ],
  },
  {
    id: 'backbencherRevolt', kind: 'expression', title: 'Revolt on the Backbenches', weight: 0.95,
    cond: (game, c) => GOVS[c.gov].elections === 'free' && c.approval < 55 && !c.emergency,
    text: () => `A bloc of provincial deputies from our own benches is threatening to vote down the next budget unless their home districts see roads, rail and cabinet attention.`,
    options: [
      { label: 'Fund their provincial works (+0.6% infrastructure)', fx: { approval: 2, business: 2 },
        ai: (game, c) => 0.5 + (c.treasury > 0 ? 0.4 : 0) + Math.max(0, -c.ideo.econ) * 0.4,
        cond: (game, c) => (c.policy.infrastructure || 0) <= POLICY_LIMITS.infrastructure.max - 0.6,
        run: (game, c) => { evBumpPolicy(c, 'infrastructure', 0.6); const rp = typeof rulingPartyObj === 'function' ? rulingPartyObj(c) : null; if (rp) rp.boost = (rp.boost || 0) + 0.08; return 'Bridges and branch lines win the backbenchers back.'; } },
      { label: 'Whip them into line and threaten deselection', fx: { legitimacy: -3 },
        ai: (game, c) => 0.2 + Math.max(0, c.ideo.auth) * 1.2 + (evTrait(c, 'paranoid') || evTrait(c, 'cruel') ? 0.4 : 0),
        run: (game, c) => { const rp = typeof rulingPartyObj === 'function' ? rulingPartyObj(c) : null; if (rp) rp.boost = (rp.boost || 0) - 0.1; return 'The rebellion collapses, leaving sore feelings in the parliamentary party.'; } },
      { label: 'Promise their spokesmen greater sway in the cabinet', fx: {},
        ai: (game, c) => 0.4 + (c.coalition && c.coalition.partners && c.coalition.partners.length ? 0.5 : 0) + (evTrait(c, 'diplomat') || evTrait(c, 'cautious') ? 0.3 : 0),
        run: (game, c) => { for (const k of POST_KEYS) if (c.cabinet[k]) c.cabinet[k].favor = (c.cabinet[k].favor || 0) + 8; return 'Cabinet cohesion rises after a late-night caucus compromise.'; } },
    ],
  },
  {
    id: 'quotaFalsified', kind: 'expression', title: 'Falsified Plan Quotas', weight: 1.2,
    cond: (game, c) => c.gov === 'communist' || (c.laws && c.laws.economy === 'planned'),
    text: () => `State auditors touring the industrial provinces have discovered that factory commissars are double-counting scrap metal and rotting grain to report "110% of the Five-Year Plan" on paper.`,
    options: [
      { label: 'Purge the dishonest commissars and audit the books', fx: { corruption: -7, workers: 3 },
        ai: (game, c) => 0.3 + Math.max(0, c.ideo.auth) * 1.0 + (evTrait(c, 'paranoid') || evTrait(c, 'honest') ? 0.5 : 0),
        run: (game, c) => { for (const k of POST_KEYS) if (c.cabinet[k]) c.cabinet[k].favor = (c.cabinet[k].favor || 0) - 6; return 'The ledgers are cleaned up, though nervous managers slow orders while audits run.'; } },
      { label: 'Allow factory-floor bonuses for real output (+3% wages)', fx: { workers: 6, approval: 3 },
        ai: (game, c) => 0.3 + Math.max(0, -c.ideo.auth) * 1.2 + (evTrait(c, 'reformer') || evTrait(c, 'technocrat') ? 0.5 : 0),
        run: (game, c) => { evBumpWage(c, 1.03); return 'Real piece-rate bonuses lift factory morale and output.'; } },
      { label: 'Hush it up so the Plan\'s prestige stays intact', fx: { corruption: 6, legitimacy: -3 },
        ai: (game, c) => 0.1 + c.corruption / 100 + (evTrait(c, 'corrupt') ? 0.6 : 0),
        run: (game, c) => { evMoveShift(c, 'labor', 1, 6); return 'Empty shelves speak louder than triumphant posters.'; } },
    ],
  },
  {
    id: 'partyCongressSplit', kind: 'expression', title: 'Clashes at the Party Congress', weight: 1.1,
    cond: (game, c) => c.gov === 'communist',
    text: (game, c) => `Behind the red banners of the Party Congress in ${capitalName(game, c)}, younger economists are arguing for open debate and consumer goods while Old Guard commissars demand iron discipline and heavy industry.`,
    options: [
      { label: 'Back the reformers: loosen censorship and raise education', fx: { freedom: 5, intelligentsia: 8, military: -5 },
        ai: (game, c) => 0.2 + Math.max(0, -c.ideo.auth) * 1.6 + (evTrait(c, 'reformer') ? 0.6 : 0),
        run: (game, c) => { evBumpPolicy(c, 'education', 0.5); evMoveShift(c, 'liberal', 0, -8); return 'A thaw opens in the universities; the Old Guard fumes.'; } },
      { label: 'Back the hardliners: tighten security and heavy quotas', fx: { military: 6, intelligentsia: -8, freedom: -4 },
        ai: (game, c) => 0.3 + Math.max(0, c.ideo.auth) * 1.0 + (evTrait(c, 'paranoid') || evTrait(c, 'cruel') ? 0.5 : 0),
        run: (game, c) => { evBumpPolicy(c, 'police', 0.6); evMoveShift(c, 'liberal', 1, 10); return 'Ideological orthodoxy holds, backed by expanded state security.'; } },
      { label: 'Broker a unity platform inside the Politburo', fx: { legitimacy: 3 },
        ai: (game, c) => 0.6 + (evTrait(c, 'cautious') || evTrait(c, 'diplomat') ? 0.4 : 0),
        run: (game, c) => { for (const k of POST_KEYS) if (c.cabinet[k]) c.cabinet[k].favor = (c.cabinet[k].favor || 0) + 10; return 'Both factions sign the compromise communique.'; } },
    ],
  },
  {
    id: 'paramilitaryClash', kind: 'expression', title: 'Brawl Between Militias and Regulars', weight: 1.2,
    cond: (game, c) => c.gov === 'fascist' || c.gov === 'junta',
    text: (game, c) => `Regime street militias and regular army officers have come to blows in a garrison district of ${capitalName(game, c)}. The generals demand the brawlers be brought under military discipline; party radicals say the officers lack revolutionary zeal.`,
    options: [
      { label: 'Side with the regular army and rein in the militias', fx: { military: 8, stability: 3 },
        ai: (game, c) => 0.4 + (c.gov === 'junta' ? 0.8 : 0) + (evTrait(c, 'militarist') || evTrait(c, 'warHero') ? 0.4 : 0),
        run: (game, c) => { for (const g of c.generals || []) g.favor = (g.favor || 0) + 14; evMoveShift(c, 'nationalist', 0, 8); return 'The officer corps stands squarely behind us.'; } },
      { label: 'Back the militias as the vanguard of the regime', fx: { military: -8, freedom: -4 },
        ai: (game, c) => 0.2 + (c.gov === 'fascist' ? 0.7 : 0) + (evTrait(c, 'populist') || evTrait(c, 'charismatic') ? 0.4 : 0),
        run: (game, c) => { for (const g of c.generals || []) g.favor = (g.favor || 0) - 14; evBumpPolicy(c, 'police', 0.6); return 'The street cadres swell into a rival security force; generals darken.'; } },
      { label: 'Fold the militias into regular army regiments', fx: { money: -0.003, military: 3 },
        ai: (game, c) => 0.5 + (c.treasury > 0 ? 0.2 : 0) + (evTrait(c, 'cautious') ? 0.4 : 0),
        run: (game, c) => { enlistMen(game, c, c.army * 0.04); for (const g of c.generals || []) g.favor = (g.favor || 0) + 4; return 'Uniform discipline absorbs the brawlers and expands the ranks.'; } },
    ],
  },
  {
    id: 'hereticalSect', kind: 'expression', title: 'A Breakaway Sect in the Provinces', weight: 1.2,
    cond: (game, c) => c.gov === 'theocracy',
    setup: (game, c) => { const p = evRichProvince(game, c); return { prov: p ? p.id : c.capital }; },
    text: (game, c, ctx) => {
      const p = game.world.provinces[ctx.prov] || game.world.provinces[c.capital];
      return `Lay preachers in ${p ? p.name : 'the provinces'} are drawing crowds with a populist reading of scripture that denounces clerical wealth and tithes. High clerics demand immediate suppression.`;
    },
    options: [
      // AI theocracies: the left reforms charity, the authoritarian send the courts, the liberal tolerate.
      { label: 'Convene a synod and reform parish charity (+0.5% welfare)', fx: { clergy: 4, approval: 3 },
        ai: (game, c) => 0.8 + Math.max(0, -c.ideo.econ) * 1.2,
        cond: (game, c) => (c.policy.welfare || 0) <= POLICY_LIMITS.welfare.max - 0.5,
        run: (game, c, ctx) => { evBumpPolicy(c, 'welfare', 0.5); evShiftGrievance(game, c, -8, ctx.prov); return 'Visible charity steals the sect\'s thunder and calms the parishes.'; } },
      { label: 'Send the ecclesiastical courts to silence them', fx: { clergy: 7, freedom: -6, intelligentsia: -6 },
        ai: (game, c) => 0.3 + Math.max(0, c.ideo.auth) * 1.6,
        run: (game, c, ctx) => { evShiftGrievance(game, c, 12, ctx.prov); evMoveShift(c, 'liberal', 1.5, 10); return 'Arrests restore outward orthodoxy while driving dissent underground.'; } },
      { label: 'Tolerate quiet worship so long as taxes are paid', fx: { intelligentsia: 6, clergy: -7 },
        ai: (game, c) => 0.2 + Math.max(0, -c.ideo.auth) * 1.4,
        run: (game, c, ctx) => { evShiftGrievance(game, c, -6, ctx.prov); evMoveShift(c, 'clerical', 0, 8); return 'The provinces calm, though senior bishops accuse us of laxity.'; } },
    ],
  },
  {
    id: 'nobleTaxPrivilege', kind: 'expression', title: 'The Noble Tax Exemption', weight: 1.1,
    cond: (game, c) => c.gov === 'absMonarchy' || c.gov === 'constMonarchy',
    text: () => `Treasury assessors have tallied the great aristocratic estates—still sheltered by centuries-old royal charters from paying full land taxes. Urban merchants and workers ask why commoners shoulder the realm's debt alone.`,
    options: [
      // AI monarchies: the left, a constitutional crown and an empty treasury abolish it; an absolute, conservative
      // crown upholds the charters; the Crown Gift is the compromise, more so when money is short.
      { label: 'Abolish the ancient exemption (+1.5% tax rate)', fx: { workers: 5, approval: 4, business: -5 },
        ai: (game, c) => 0.4 + Math.max(0, -c.ideo.econ) * 1.4 + (c.gov === 'constMonarchy' ? 0.4 : 0) + (c.treasury < 0 ? 0.4 : 0),
        cond: (game, c) => c.policy.tax <= POLICY_LIMITS.tax.max - 0.015,
        run: (game, c) => { evBumpPolicy(c, 'tax', 0.015); evShiftWealth(game, c, ['landowners'], -0.3); return 'Estates enter the tax rolls for the first time in centuries.'; } },
      { label: 'Negotiate a voluntary "Crown Gift" from the peers', fx: { money: 0.005, legitimacy: 2 },
        ai: (game, c) => 0.8 + (c.treasury < 0 ? 0.4 : 0),
        run: (game, c) => { evShiftWealth(game, c, ['landowners'], -0.1); return 'The peers subscribe a handsome contribution while keeping their charters.'; } },
      { label: 'Uphold the realm\'s historic charters', fx: { business: 5, legitimacy: 3, workers: -5 },
        ai: (game, c) => 0.3 + Math.max(0, c.ideo.econ) * 0.8 + Math.max(0, c.ideo.auth) * 0.8 + (c.gov === 'absMonarchy' ? 0.4 : 0),
        run: (game, c) => { evShiftWealth(game, c, ['landowners'], 0.2); evMoveShift(c, 'labor', 1, 6); return 'The court applauds tradition; commoners mutter in the taverns.'; } },
    ],
  },

  // ==================================================== EXTRA LIVING-WORLD EVENTS
  {
    id: 'whistleblower', kind: 'expression', title: 'A Clerk\'s Ledger', weight: 0.9,
    cond: (game, c) => c.corruption > 18,
    text: () => `A junior treasury clerk has slipped a bundle of duplicated vouchers under the Prime Minister's door, documenting kickbacks across customs and procurement offices.`,
    options: [
      { label: 'Launch a sweeping civil-service audit', fx: { corruption: -8, approval: 3 },
        ai: (game, c) => 0.4 + Math.max(0, -c.ideo.auth) * 0.8 + (evTrait(c, 'honest') || evTrait(c, 'reformer') ? 0.8 : 0) - (evTrait(c, 'corrupt') ? 0.35 : 0),
        run: (game, c) => { evBumpPolicy(c, 'education', 0.2); for (const k of POST_KEYS) if (c.cabinet[k] && c.cabinet[k].traits && c.cabinet[k].traits.includes('corrupt')) c.cabinet[k].favor = (c.cabinet[k].favor || 0) - 15; return 'Dozens of ghost accounts are closed and honest clerks promoted.'; } },
      { label: 'Recover the missing sums quietly without scandal', fx: { money: 0.003, corruption: -3 },
        ai: (game, c) => 0.6 + (c.treasury < 0 ? 0.2 : 0),
        run: (game, c) => { evShiftWealth(game, c, ['officials'], -0.2); return 'Stolen funds quietly return to the treasury.'; } },
      { label: 'Transfer the clerk to a distant frontier post', fx: { corruption: 4, freedom: -2 },
        ai: (game, c) => 0.05 + Math.max(0, c.ideo.auth) * 0.6 + (evTrait(c, 'corrupt') ? 1.0 : 0),
        run: (game, c) => { evMoveShift(c, 'liberal', 1, 6); return 'The ledger vanishes into a basement archive.'; } },
    ],
  },
  {
    id: 'droughtHarvest', kind: 'shock', title: 'Scorched Fields', weight: 0.85,
    cond: (game, c) => provincesOf(game, c.id).some(p => (p.buildings || []).some(b => b.t === 'farm' && b.level > 0)),
    setup: (game, c) => {
      const farmProvs = provincesOf(game, c.id).filter(p => (p.buildings || []).some(b => b.t === 'farm' && b.level > 0));
      const p = farmProvs.length ? game.rng.pick(farmProvs) : evRichProvince(game, c);
      return { prov: p ? p.id : c.capital };
    },
    text: (game, c, ctx) => {
      const p = game.world.provinces[ctx.prov] || evRichProvince(game, c);
      return `Months without rain have cracked the soil across ${p ? p.name : 'our heartland'}. Wheat stalks stand ankle-high and village elders warn that peasant families will enter winter with empty granaries.`;
    },
    options: [
      { label: 'Ship grain relief and dig irrigation canals', fx: { money: -0.004, approval: 4 },
        run: (game, c) => { evShiftWealth(game, c, ['peasants'], 0.6); evBumpPolicy(c, 'infrastructure', 0.3); return 'Emergency granaries and ditches save the villages from destitution.'; } },
      { label: 'Suspend farm tariffs to import emergency grain', fx: { approval: 2, business: -2 },
        cond: (game, c) => (c.policy.tariff || 0) >= 0.03,
        run: (game, c) => { evBumpPolicy(c, 'tariff', -0.03); return 'Cheaper imported grain steadies bread prices.'; } },
      { label: 'Leave the provinces to draw down local stores', fx: { approval: -5 },
        run: (game, c, ctx) => { evShiftWealth(game, c, ['peasants'], -0.35); evShiftGrievance(game, c, 10, ctx.prov); return 'Rural families sell their livestock to buy flour.'; } },
    ],
  },
  {
    id: 'borderSmugglersKin', kind: 'expression', title: 'Kin Across the Frontier', weight: 0.8,
    cond: (game, c) => getNeighbors(game, c.id).some(n => !atWarWith(game, c.id, n)),
    setup: (game, c) => ({ other: game.rng.pick(getNeighbors(game, c.id).filter(n => !atWarWith(game, c.id, n))) }),
    text: (game, c, ctx) => {
      const o = ctx.other != null ? game.countries[ctx.other] : null;
      return `Towns straddling our frontier with ${o ? formalName(o) : 'our neighbor'} share markets, weddings and cemeteries—and local mayors propose a joint cross-border free-transit agreement to let carts cross without customs delays.`;
    },
    options: [
      // AI governments: liberal and free-trading states and diplomats sign; the authoritarian, the paranoid
      // and a government that dislikes this neighbor keep the customs posts. (Measured, tools/event-aftermath.js:
      // without these weights either answer is followed by a regime change within five years about as often;
      // with them, the customs posts go to the governments likelier to fall or fight anyway.)
      { label: 'Sign the frontier accord and open local trade', fx: { business: 3, approval: 2 },
        ai: (game, c, ctx) => Math.max(0.05, 0.6 + Math.max(0, -c.ideo.auth) * 0.6 + Math.max(0, c.ideo.econ) * 0.3
          + (evTrait(c, 'diplomat') ? 0.4 : 0) + (ctx.other != null ? clamp(relation(game, c.id, ctx.other) / 100, -0.5, 0.5) : 0)),
        run: (game, c, ctx) => {
          const o = ctx.other != null ? game.countries[ctx.other] : null;
          if (o && o.alive) {
            addRel(game, c.id, o.id, 14);
            if (!c.trade.includes(o.id)) { c.trade.push(o.id); o.trade.push(c.id); return `Border towns boom. Relations with ${o.name} +14 and trade opens.`; }
            return `Border towns boom. Relations with ${o.name} +14.`;
          }
          return '';
        } },
      { label: 'Keep strict customs posts along the frontier', fx: { military: 2 },
        ai: (game, c, ctx) => Math.max(0.05, 0.2 + Math.max(0, c.ideo.auth) * 0.8 + (evTrait(c, 'paranoid') ? 0.4 : 0)
          + (ctx.other != null ? clamp(-relation(game, c.id, ctx.other) / 100, -0.2, 0.6) : 0)),
        run: (game, c, ctx) => { if (ctx.other != null && game.countries[ctx.other]) addRel(game, c.id, ctx.other, -6); evBumpPolicy(c, 'police', 0.2); return 'Frontier guards tighten inspections.'; } },
    ],
  },
  {
    id: 'factoryFireSafety', kind: 'expression', title: 'The Textile Mill Tragedy', weight: 0.85,
    cond: (game, c) => provincesOf(game, c.id).some(p => (p.buildings || []).some(b => (b.t === 'textileMill' || b.t === 'furnitureWorks') && b.level > 0)),
    text: (game, c) => `Locked fire exits turned a spark in a garment workshop in ${capitalName(game, c)} into a tragedy. Thousands have joined the funeral procession carrying banners demanding factory inspectors and shorter shifts.`,
    options: [
      // AI governments: the left, free states and a radical labour movement inspect; the left and free states
      // legalize unions; the right and the authoritarian fine the owner quietly.
      { label: 'Enact factory inspections and raise wages 2%', fx: { workers: 6, business: -4, approval: 4 },
        ai: (game, c) => 0.8 - c.ideo.econ * 0.8 + (free(c) ? 0.3 : 0) + ((c.movements && c.movements.labor && c.movements.labor.radicalism) || 0) / 100,
        run: (game, c) => { evBumpWage(c, 1.02); evMoveShift(c, 'labor', 0, -9); return 'Inspectors unlock the exits and factory pay edges up.'; } },
      { label: 'Introduce a bill to legalize trade unions', fx: { workers: 5, business: -5 },
        ai: (game, c) => Math.max(0.05, 0.3 + Math.max(0, -c.ideo.econ) * 1.6 + (free(c) ? 0.4 : 0) - Math.max(0, c.ideo.auth) * 0.4),
        cond: (game, c) => c.laws && c.laws.labor !== 'unions' && !c.reform,
        run: (game, c) => { const r = proposeLaw(game, c, 'labor', 'unions'); return r.ok ? 'A trade-union bill enters the chamber amid somber applause.' : r.msg; } },
      { label: 'Fine the mill owner quietly and avoid new rules', fx: { money: 0.001, business: 2, workers: -6 },
        ai: (game, c) => 0.4 + Math.max(0, c.ideo.econ) * 1.2 + Math.max(0, c.ideo.auth) * 0.6,
        run: (game, c) => { evMoveShift(c, 'labor', 2, 11); return 'A token fine enrages the shop floors.'; } },
    ],
  },
  {
    id: 'merchantFleetBoom', chance: true, kind: 'expression', title: 'Shipyards at Full Capacity', weight: 0.75,
    cond: (game, c) => c.growthAvg > 0 && provincesOf(game, c.id).some(p => p.coastal),
    text: () => `Our coastal shipyards are overflowing with orders for steel-hulled freighters and trawlers. Shipwrights ask whether the state wants merchant capacity, fishing fleets, or naval gunboats on the slipways.`,
    options: [
      // AI governments: the statist left and dear bread put the yards to fishing fleets; militarists, the army's
      // backers and nations at war or nursing a defeat build gunboats; the market right lets merchant lines buy.
      { label: 'Expand the coastal fishing fleet', fx: { money: -0.003, workers: 3 },
        ai: (game, c) => Math.max(0.05, 0.5 + Math.max(0, -c.ideo.econ) * 0.6 - evStrapped(c) * 0.4
          + (c.econ && c.econ.prices && c.econ.prices.grain > GOODS.grain.base * 1.3 ? 0.4 : 0)),
        cond: (game, c) => provincesOf(game, c.id).some(x => x.coastal && x.res && resourceFree(x, 'fish') >= 1),
        run: (game, c) => {
          const p = provincesOf(game, c.id).find(x => x.coastal && x.res && resourceFree(x, 'fish') >= 1);
          if (p) addBuilding(p, 'fishery', 1, typeof ownersAllowed === 'function' && !ownersAllowed(c));
          return p ? `A modern fishing fleet launches from ${p.name}.` : 'Coastal fishing cooperatives modernize their gear.';
        } },
      { label: 'Commission ironclad gunboats and naval auxiliaries', fx: { money: -0.004, military: 5 },
        ai: (game, c) => Math.max(0.05, 0.2 + (evTrait(c, 'militarist') ? 0.7 : 0) + 0.4 * (GOVS[c.gov].base.military || 0)
          + (isAtWar(game, c.id) ? 0.5 : 0) + Math.min(0.5, (c.revanchism || 0)) - evStrapped(c) * 0.5),
        run: (game, c) => { enlistMen(game, c, c.army * 0.03); for (const g of c.generals || []) g.favor = (g.favor || 0) + 5; return 'New warships slide down the ways to cheering crowds, crewed by men signed on from the ports and the land.'; } },
      { label: 'Let private merchant lines take the slipways', fx: { business: 5 },
        ai: (game, c) => 0.3 + Math.max(0, c.ideo.econ) * 1.2 + 0.3 * (GOVS[c.gov].base.business || 0) + evStrapped(c) * 0.3,
        run: (game, c) => { evShiftWealth(game, c, ['capitalists'], 0.25); return 'Merchant hulls multiply across our trade lanes.'; } },
    ],
  },
  {
    id: 'regionalFair', chance: true, kind: 'shock', title: 'A Bumper Harvest Festival', weight: 0.75,
    cond: (game, c) => !isAtWar(game, c.id) && c.econ && c.econ.prices && c.econ.prices.grain <= GOODS.grain.base * 1.15,
    text: (game, c) => `Golden weather has brought in the richest harvest in a decade across ${c.name}. Granaries are full to the rafters and provincial fairs are alive with music, livestock auctions and cheap bread.`,
    options: [
      { label: 'Buy surplus grain into relief reserves', fx: { money: -0.002, approval: 3 },
        run: (game, c) => { evShiftWealth(game, c, ['peasants'], 0.45); return 'Farmers receive steady prices and rural savings swell.'; } },
      { label: 'Promote grain exports to friendly neighbors', fx: { business: 4 },
        run: (game, c) => {
          for (const n of getNeighbors(game, c.id).slice(0, 2)) addRel(game, c.id, n, 6);
          evShiftWealth(game, c, ['landowners', 'peasants'], 0.25);
          return 'Grain barges head downriver; neighbor relations warm.';
        } },
    ],
  },
  {
    id: 'monumentProject', chance: true, kind: 'shock', title: 'A Grand Civic Monument', weight: 0.7, once: true,
    cond: (game, c) => c.stability > 40,
    text: (game, c) => `Architects have presented plans for a soaring marble triumphal arch and boulevard at the heart of ${capitalName(game, c)} to celebrate the nation's history. Critics call it vanity while workers welcome the stonecutting jobs.`,
    options: [
      { label: 'Build the monument and grand boulevard', fx: { money: -0.004, approval: 4, legitimacy: 4 },
        run: (game, c) => { evShiftWealth(game, c, ['laborers', 'workers'], 0.25); evBumpPolicy(c, 'infrastructure', 0.2); return 'Marble columns rise over the capital, giving work to thousands of masons.'; } },
      { label: 'Spend the stone and steel on workers\' housing instead', fx: { workers: 5, legitimacy: -1 },
        run: (game, c) => {
          const p = game.world.provinces[c.capital] || evRichProvince(game, c);
          const cost = evSpendHousing(c, p, (p && p.housing ? p.housing * 0.04 : 80));
          return `New apartments replace plans for marble (${fmtMoney(cost)}).`;
        } },
      { label: 'Shelve the plans and keep spending lean', fx: { business: 2 },
        run: (game, c) => { evShiftWealth(game, c, ['capitalists'], 0.1); return 'The architects roll up their blueprints.'; } },
    ],
  },
  {
    id: 'armsRaceProposal', kind: 'expression', title: 'The Artillery Modernization Board', weight: 0.85,
    cond: (game, c) => getNeighbors(game, c.id).some(id => game.countries[id] && game.countries[id].alive && strength(game.countries[id]) > strength(c) * 1.15),
    setup: (game, c) => {
      const strong = getNeighbors(game, c.id).map(id => game.countries[id]).filter(o => o && o.alive).sort((a, b) => strength(b) - strength(a))[0];
      return { other: strong ? strong.id : null };
    },
    text: (game, c, ctx) => {
      const o = ctx.other != null ? game.countries[ctx.other] : null;
      return `Military attachés report that ${o ? formalName(o) : 'a rival neighbor'} is re-equipping its divisions with rapid-fire steel artillery. Our Ordnance Board warns our own guns are a generation behind.`;
    },
    options: [
      { label: 'Build a modern gun foundry in the heartland', fx: { money: -0.005, military: 6 },
        ai: (game, c) => 0.4 + Math.max(0, c.ideo.auth) * 0.6 + Math.max(0, -c.ideo.econ) * 0.4 + (evTrait(c, 'militarist') ? 0.6 : 0),
        run: (game, c) => {
          const p = game.world.provinces[c.capital] || evRichProvince(game, c);
          if (p) addBuilding(p, 'gunFoundry', 1, typeof ownersAllowed === 'function' && !ownersAllowed(c));
          for (const g of c.generals || []) g.favor = (g.favor || 0) + 8;
          return p ? `A new gun foundry opens in ${p.name}.` : '';
        } },
      { label: 'Raise the defense budget (+1% of GDP)', fx: { military: 7, business: 2 },
        ai: (game, c) => 0.4 + Math.max(0, c.ideo.auth) * 0.6 + (evTrait(c, 'militarist') ? 0.6 : 0) + (c.treasury > 0 ? 0.2 : 0),
        cond: (game, c) => (c.policy.military || 0) <= POLICY_LIMITS.military.max - 1,
        run: (game, c) => { evBumpPolicy(c, 'military', 1); return 'Foundries retool for breech-loading steel cannon.'; } },
      { label: 'Seek a diplomatic detente instead of an arms race', fx: { military: -4, intelligentsia: 4 },
        ai: (game, c) => 0.3 + Math.max(0, -c.ideo.auth) * 0.8 + (evTrait(c, 'diplomat') || evTrait(c, 'cautious') ? 0.8 : 0) - (evTrait(c, 'militarist') ? 0.25 : 0),
        run: (game, c, ctx) => { if (ctx.other != null && game.countries[ctx.other]) addRel(game, c.id, ctx.other, 14); return 'Envoys open talks to cool frontier tensions. Relations +14.'; } },
    ],
  },
);

// ==================================================== CHANCES TO TAKE (ROADMAP, "Content density", step 3)
// A quiet, well-run nation should meet opportunities as well as fires to put out. Each of these fires
// because the simulation got somewhere good (a famous writer at home, an inventor with a patent, a
// booming province, a war next door, a world price in our favour, a friendly richer power), and every
// answer changes something real: savings, buildings, research, policies, relations or a person.

// A famous writer or thinker of ours, at home, neither banned nor already a pensioner of the state.
function evFamousFigure(game, c, kinds) {
  const fs = (c.figures || []).filter(f => kinds.includes(f.kind) && f.alive !== false && !f.banned && f.exile == null && !(f.patron > game.month) && (f.renown || 0) >= 20);
  return fs.length ? fs.slice().sort((a, b) => b.renown - a.renown)[0] : null;
}
function evFigureById(c, id) { return (c.figures || []).find(f => f.id === id) || null; }

// The most populous province outside the capital: where a boom asks for a line of its own.
function evBoomProvince(game, c) {
  const ps = provincesOf(game, c.id).filter(p => p.id !== c.capital && (p.pop || 0) > 0);
  return ps.length ? ps.slice().sort((a, b) => (b.pop || 0) - (a.pop || 0))[0] : null;
}

// A good we export in quantity whose world price stands well above its usual level.
function evWindfallGood(game, c) {
  const W = game.worldMarket, E = c.econ;
  if (!W || !W.prices || !E || !E.exports) return null;
  let best = null, gain = 0;
  for (const g in E.exports) {
    const q = E.exports[g] || 0, P = W.prices[g], base = GOODS[g] && GOODS[g].base;
    if (!(q > 0) || !(P > 0) || !base || P < base * 1.25) continue;
    const v = q * (P - base);
    if (v > gain) { gain = v; best = g; }
  }
  return best;
}
function evBuildingFor(good) { return BUILDING_KEYS.find(k => BUILDINGS[k].out[good]) || null; }

// A richer power on good terms with us, whose investors look abroad.
function evFriendlyInvestor(game, c) {
  const os = game.countries.filter(o => o.alive && o.id !== c.id && !atWarWith(game, c.id, o.id) && relation(game, c.id, o.id) >= 25 && (o.gdp / Math.max(1, o.pop)) > (c.gdp / Math.max(1, c.pop)) * 1.15);
  return os.length ? os.slice().sort((a, b) => relation(game, c.id, b.id) - relation(game, c.id, a.id))[0] : null;
}

EVENTS.push(
  {
    id: 'figurePatronage', chance: true, kind: 'expression', title: 'A Famous Pen Seeks a Patron', weight: 0.9,
    cond: (game, c) => !!evFamousFigure(game, c, ['writer', 'thinker']),
    setup: (game, c) => { const f = evFamousFigure(game, c, ['writer', 'thinker']); return { fig: f ? f.id : null }; },
    speaker: (game, c, ctx) => evFigureById(c, ctx.fig),
    text: (game, c, ctx) => {
      const f = evFigureById(c, ctx.fig);
      return `${f ? f.name : 'Our most famous writer'}, read in every café of ${capitalName(game, c)}, has written to the government. A state pension would let them write without hunger; the ministry's censors would rather they wrote nothing at all.`;
    },
    options: [
      // Close to the regime's ideas: a pension. Far from them, with a censor's hand free: a ban.
      { label: 'Grant a state pension and a seat at the academy', fx: { money: -0.0008, intelligentsia: 4, legitimacy: 1 },
        ai: (game, c, ctx) => { const f = evFigureById(c, (ctx || {}).fig); return 0.5 + (f ? Math.max(0, 0.9 - ideoDist(f.ideo, GOVS[c.gov])) : 0) + Math.max(0, -c.ideo.auth) * 0.3; },
        run: (game, c, ctx) => {
          const f = evFigureById(c, ctx.fig); if (!f) return '';
          f.patron = game.month + 36; f.renown = clamp((f.renown || 0) + 5, 0, 100);
          spendInCapital(game, c, 0.0008, ['clerks']);
          return `${f.name} takes the pension, and their next book carries a dedication to the nation.`;
        } },
      { label: 'Ban their works', fx: {},
        ai: (game, c, ctx) => { const f = evFigureById(c, (ctx || {}).fig); return f ? Math.max(0, ideoDist(f.ideo, GOVS[c.gov]) - 0.6) * (0.5 + Math.max(0, c.ideo.auth)) : 0; },
        cond: (game, c) => typeof repressionOf !== 'function' || repressionOf(c) >= 1,
        run: (game, c, ctx) => { const f = evFigureById(c, ctx.fig); return f ? banFigure(game, c, f) : ''; } },
      { label: 'Leave them to the market and their readers', fx: { business: 1 },
        ai: () => 0.4,
        run: (game, c, ctx) => { const f = evFigureById(c, ctx.fig); if (!f) return ''; f.renown = clamp((f.renown || 0) + 1, 0, 100); evShiftWealth(game, c, ['capitalists'], 0.05); return 'The publishers print another edition and keep the profits.'; } },
    ],
  },
  {
    id: 'inventorPatent', chance: true, kind: 'expression', title: 'A Patent Worth a Fortune', weight: 0.85,
    cond: (game, c) => !!evFamousFigure(game, c, ['inventor']) && !!(c.research && c.research.current),
    setup: (game, c) => {
      const f = evFamousFigure(game, c, ['inventor']);
      const buyer = game.countries.filter(o => o.alive && o.id !== c.id && !atWarWith(game, c.id, o.id) && o.research).sort((a, b) => b.gdp - a.gdp)[0];
      return { fig: f ? f.id : null, other: buyer ? buyer.id : null };
    },
    speaker: (game, c, ctx) => evFigureById(c, ctx.fig),
    text: (game, c, ctx) => {
      const f = evFigureById(c, ctx.fig), o = ctx.other != null ? game.countries[ctx.other] : null;
      return `${f ? f.name : 'One of our inventors'} has a working model that could change our industry. The state could fund a proper workshop, our manufacturers want a license, and ${o ? formalName(o) : 'a foreign power'} has offered hard cash for the patent itself.`;
    },
    options: [
      { label: 'Fund a state workshop around the invention', fx: { money: -0.0015, intelligentsia: 3 },
        ai: (game, c) => 0.5 + Math.max(0, -c.ideo.econ) * 0.6 + (c.treasury > 0 ? 0.3 : 0),
        run: (game, c, ctx) => { const m = academyMonths(c, 4); const f = evFigureById(c, ctx.fig); if (f) f.renown = clamp((f.renown || 0) + 3, 0, 100); spendInCapital(game, c, 0.0015, ['workers', 'clerks']); return m ? `Four months of research gained at once.` : 'The workshop opens, though the academy has no project to feed it.'; } },
      { label: 'License it to our manufacturers', fx: { business: 4 },
        ai: (game, c) => 0.5 + Math.max(0, c.ideo.econ) * 0.8,
        run: (game, c) => { academyMonths(c, 1.5); evShiftWealth(game, c, ['capitalists'], 0.15); return 'Our mills retool under license, and the owners pocket the first returns.'; } },
      { label: 'Sell the patent abroad for hard cash', fx: { money: 0.002, intelligentsia: -3 },
        ai: (game, c) => 0.3 + (c.treasury < 0 ? 0.6 : 0),
        cond: (game, c, ctx) => ctx && ctx.other != null && game.countries[ctx.other] && game.countries[ctx.other].alive,
        run: (game, c, ctx) => {
          const o = game.countries[ctx.other]; if (!o) return '';
          if (o.research && o.research.current) o.research.progress += researchRate(o) * 3;
          addRel(game, c.id, o.id, 6);
          return `${formalName(o)} pays in gold and puts the design into its own factories. Relations +6.`;
        } },
    ],
  },
  {
    id: 'branchLine', chance: true, kind: 'expression', title: 'A Boom Town Asks for a Railway', weight: 0.8,
    cond: (game, c) => c.growthAvg > 0.002 && !isAtWar(game, c.id) && !!evBoomProvince(game, c),
    setup: (game, c) => { const p = evBoomProvince(game, c); return { prov: p ? p.id : null }; },
    text: (game, c, ctx) => {
      const p = ctx.prov != null ? game.world.provinces[ctx.prov] : null;
      return `${p ? p.name : 'Our fastest-growing province'} is booming: workshops crowd the river, and wagons queue for days on the old roads to ${capitalName(game, c)}. Its merchants petition for a railway of their own.`;
    },
    options: [
      { label: 'Lay the line at state expense (+0.5% infrastructure)', fx: { workers: 2, business: 2 },
        ai: (game, c) => 0.5 + Math.max(0, -c.ideo.econ) * 0.6 + (c.treasury > 0 ? 0.3 : 0),
        cond: (game, c) => (c.policy.infrastructure || 0) <= POLICY_LIMITS.infrastructure.max - 0.5,
        run: (game, c, ctx) => { evBumpPolicy(c, 'infrastructure', 0.5); evShiftGrievance(game, c, -3, ctx.prov); return 'Navvies start grading the track bed by the spring.'; } },
      { label: 'Grant a concession to a private company', fx: { business: 4 },
        ai: (game, c) => 0.5 + Math.max(0, c.ideo.econ) * 0.8,
        run: (game, c, ctx) => {
          const p = ctx.prov != null ? game.world.provinces[ctx.prov] : null;
          if (p && p.wealth && p.wealth.capitalists != null && p.inc) p.wealth.capitalists += (p.inc.capitalists || 0) * 0.6;
          evShiftWealth(game, c, ['capitalists'], 0.1);
          return 'The company builds fast and charges what the traffic will bear.';
        } },
      { label: 'The capital comes first', fx: { business: -1 },
        ai: (game, c) => 0.2 + Math.max(0, c.ideo.auth) * 0.3,
        run: (game, c, ctx) => { evShiftGrievance(game, c, 4, ctx.prov); return 'The province grumbles that it pays the taxes and the capital gets the trains.'; } },
    ],
  },
  {
    id: 'neighborWarArms', chance: true, kind: 'expression', title: 'Both Sides Want Our Rifles', weight: 0.8,
    cond: (game, c) => !isAtWar(game, c.id) && !!evActiveExternalWar(game, c),
    setup: (game, c) => { const w = evActiveExternalWar(game, c); return w ? { a: w.a[0], b: w.b[0] } : {}; },
    text: (game, c, ctx) => {
      const A = game.countries[ctx.a], B = game.countries[ctx.b];
      return `The war between ${A ? formalName(A) : 'two powers'} and ${B ? formalName(B) : 'their enemy'} grinds on, and both sides' buyers are in ${capitalName(game, c)} with gold. Our arms makers want the orders; our diplomats want a peace they can broker.`;
    },
    options: [
      { label: 'Sell to both sides and ask no questions', fx: { money: 0.002, business: 4, intelligentsia: -3 },
        ai: (game, c) => 0.4 + Math.max(0, c.ideo.econ) * 0.5 + (evTrait(c, 'corrupt') ? 0.4 : 0),
        cond: (game, c, ctx) => ctx && game.countries[ctx.a] && game.countries[ctx.b],
        run: (game, c, ctx) => { evShiftWealth(game, c, ['capitalists', 'workers'], 0.1); addRel(game, c.id, ctx.a, -3); addRel(game, c.id, ctx.b, -3); return 'The orders pour in, and both capitals call us merchants of death. Relations −3 with each.'; } },
      { label: 'Offer to mediate a peace', fx: { intelligentsia: 3 },
        ai: (game, c) => 0.4 + Math.max(0, -c.ideo.auth) * 0.5 + (evTrait(c, 'diplomat') || evTrait(c, 'cautious') ? 0.6 : 0),
        cond: (game, c, ctx) => ctx && game.countries[ctx.a] && game.countries[ctx.b],
        run: (game, c, ctx) => { addRel(game, c.id, ctx.a, 6); addRel(game, c.id, ctx.b, 6); addRel(game, ctx.a, ctx.b, 5); return 'Our envoys shuttle between the two capitals. Relations +6 with each, and a little warmth between them.'; } },
      { label: 'Declare strict neutrality: no arms leave the country', fx: {},
        ai: (game, c) => 0.3 + (evTrait(c, 'cautious') ? 0.3 : 0),
        cond: (game, c) => !!(c.econ && c.econ.exportBans) && ARMS_GOODS.some(g => !c.econ.exportBans[g]),
        run: (game, c) => { for (const g of ARMS_GOODS) { c.econ.exportBans[g] = true; (c.econ.banSince = c.econ.banSince || {})[g] = game.month; } return 'Arms exports are banned until the Economy tab lifts the ban.'; } },
    ],
  },
  {
    id: 'exportWindfall', chance: true, kind: 'expression', title: 'A Windfall on the World Market', weight: 0.85,
    cond: (game, c) => !!evWindfallGood(game, c),
    setup: (game, c) => ({ good: evWindfallGood(game, c) }),
    text: (game, c, ctx) => {
      const G = GOODS[ctx.good];
      return `${G ? G.name : 'Our chief export'} fetches prices abroad not seen in years, and our exporters are making fortunes. The treasury eyes the profits, the owners want to keep them, and engineers say we could produce far more.`;
    },
    options: [
      { label: 'Levy a windfall tax on the exporters', fx: { money: 0.002, business: -4, workers: 2 },
        ai: (game, c) => 0.4 + Math.max(0, -c.ideo.econ) * 0.8 + (c.treasury < 0 ? 0.4 : 0),
        run: (game, c) => { evShiftWealth(game, c, ['capitalists', 'landowners'], -0.15); return 'The exporters pay, loudly, and the treasury fills.'; } },
      { label: 'Build more capacity while prices last', fx: { money: -0.002, business: 3, workers: 2 },
        ai: (game, c) => 0.5 + (c.treasury > 0 ? 0.4 : 0),
        cond: (game, c, ctx) => !!evBuildingFor(ctx && ctx.good),
        run: (game, c, ctx) => {
          const t = evBuildingFor(ctx.good), B = BUILDINGS[t];
          const ps = provincesOf(game, c.id).filter(p => p.buildings && (!B.res || (p.res && resourceFree(p, B.res) >= 1)));
          const p = ps.find(x => x.buildings.some(b => b.t === t)) || ps[0];
          if (!p) return 'There is no land left to build on.';
          addBuilding(p, t, 1, typeof ownersAllowed === 'function' && !ownersAllowed(c));
          return `A new ${B.name.toLowerCase()} goes up in ${p.name}.`;
        } },
      { label: 'Let the exporters keep their profits', fx: { business: 5 },
        ai: (game, c) => 0.4 + Math.max(0, c.ideo.econ) * 0.8,
        run: (game, c) => { evShiftWealth(game, c, ['capitalists', 'landowners'], 0.2); return 'Mansions rise in the port towns.'; } },
    ],
  },
  {
    id: 'foreignInvestors', chance: true, kind: 'expression', title: 'Foreign Investors at the Door', weight: 0.75,
    cond: (game, c) => !isAtWar(game, c.id) && !!evFriendlyInvestor(game, c),
    setup: (game, c) => { const o = evFriendlyInvestor(game, c); return { other: o ? o.id : null }; },
    text: (game, c, ctx) => {
      const o = ctx.other != null ? game.countries[ctx.other] : null;
      return `A consortium from ${o ? formalName(o) : 'a wealthy friendly power'} offers to build a modern factory in ${c.name}, with its own machines and engineers. Our industrialists fear the competition; our workers see jobs.`;
    },
    options: [
      { label: 'Welcome them', fx: { workers: 3, business: -2 },
        ai: (game, c) => 0.5 + Math.max(0, c.ideo.econ) * 0.4 + Math.max(0, -c.ideo.auth) * 0.3,
        run: (game, c, ctx) => {
          const p = evRichProvince(game, c); if (!p) return '';
          addBuilding(p, game.rng.pick(['textileMill', 'furnitureWorks', 'applianceFactory', 'toolWorks']), 1, false);
          if (ctx.other != null) addRel(game, c.id, ctx.other, 8);
          return `The factory opens in ${p.name}. Relations +8.`;
        } },
      { label: 'Only with our own businessmen as partners', fx: { business: 3 },
        ai: (game, c) => 0.4 + Math.max(0, c.ideo.auth) * 0.3 + Math.max(0, c.ideo.econ) * 0.3,
        run: (game, c, ctx) => {
          const p = evRichProvince(game, c); if (!p) return '';
          addBuilding(p, 'textileMill', 1, false);
          evShiftWealth(game, c, ['capitalists'], 0.1);
          if (ctx.other != null) addRel(game, c.id, ctx.other, 2);
          return `A joint venture opens a mill in ${p.name}. Relations +2.`;
        } },
      { label: 'Refuse: the state will build it itself', fx: { money: -0.003, military: 2, business: -2 },
        ai: (game, c) => 0.3 + Math.max(0, -c.ideo.econ) * 0.6 + Math.max(0, c.ideo.auth) * 0.3,
        run: (game, c, ctx) => {
          const p = evRichProvince(game, c); if (!p) return '';
          addBuilding(p, 'toolWorks', 1, true);
          if (ctx.other != null) addRel(game, c.id, ctx.other, -4);
          return `A state tool works rises in ${p.name}. Relations −4.`;
        } },
    ],
  },
);
