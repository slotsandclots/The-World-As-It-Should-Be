'use strict';
// Outliner data & "Explain everything" hover breakdowns (Quality of life).
// Strictly read-only and DOM-free so headless tests verify every breakdown
// against the simulation and the simulation stays Web-Worker ready.

// ------------------------------------------------------------------ Outliner sections
// Returns an array of collapsible HUD sections:
// [{ id, title, icon, count, items: [{ label, detail, cls, tab, prov, tip }] }]
function outlinerSections(game, c) {
  if (!game || !c || !c.alive) return [];
  const secs = [];

  // 1. Active wars
  const wars = typeof warsOf === 'function' ? warsOf(game, c.id) : [];
  if (wars.length) {
    secs.push({
      id: 'wars', title: 'Wars', icon: 'military',
      items: wars.map(w => {
        const sc = warScore(game, w, c.id);
        return {
          label: w.name,
          detail: `${sc >= 0 ? '+' : '−'}${Math.round(Math.abs(sc))}`,
          cls: sc < -20 ? 'bad' : sc > 20 ? 'good' : 'warn',
          tab: 'military',
          tip: 'war',
        };
      }),
    });
  }

  // 2. Legislation & binding promises
  const polItems = [];
  if (c.reform) {
    const r = c.reform;
    const optName = LAW_CATS[r.cat] && LAW_CATS[r.cat].opts[r.opt] ? LAW_CATS[r.cat].opts[r.opt].name : r.opt;
    const sup = r.support != null ? Math.round(r.support * 100) : null;
    polItems.push({
      label: `Bill: ${optName}`,
      detail: sup != null ? `${sup}%` : `${Math.max(1, r.months || 1)}m`,
      cls: sup != null && sup < 50 ? 'warn' : 'good',
      tab: 'politics',
    });
  }
  // The budget bill (budgetbill.js): its support and, with a majority, about when it passes; a draft not yet put.
  if (c.budgetBill && typeof BUDGET_BILL !== 'undefined') {
    const B = c.budgetBill, sup = Math.round((B.support || 0) * 100);
    const rate = B.support >= 0.5 ? BUDGET_BILL.PASS[0] + (B.support - 0.5) * BUDGET_BILL.PASS[1] : 0;
    polItems.push({
      label: 'Budget bill',
      detail: rate ? `${sup}% · ~${Math.max(1, Math.ceil((100 - B.progress) / rate))}m` : `${sup}% · stalled`,
      cls: rate ? 'good' : 'warn',
      tab: 'economy',
    });
  } else if (c.budgetDraft && Object.keys(c.budgetDraft).length) {
    polItems.push({ label: 'Budget drafted, not put', detail: 'draft', cls: 'muted', tab: 'economy' });
  }
  for (const pr of c.promises || []) {
    const F = typeof promiseHolder === 'function' ? promiseHolder(c, pr) : FACTIONS[pr.f];
    if (!F) continue;
    const left = Math.max(0, (pr.until || game.month) - game.month);
    const broken = pr.kind === 'policy' && !pr.pending && typeof promiseBrokenBy === 'function' && promiseBrokenBy(pr, c.policy);
    const what = pr.kind === 'policy' && POLICY_LIMITS[pr.key] ? POLICY_LIMITS[pr.key].label : 'Bill';
    polItems.push({
      label: `${F.name}: ${what}`,
      detail: broken ? 'breaks!' : pr.pending ? 'if it passes' : `${left}m`,
      cls: broken ? 'bad' : !pr.pending && left <= 3 ? 'warn' : 'muted',
      tab: pr.kind === 'policy' ? 'economy' : 'politics',
    });
  }
  if (polItems.length) secs.push({ id: 'bills', title: 'Bills & promises', icon: 'politics', items: polItems });

  // National goals (journal.js): each open goal, how far along, and the months left.
  if (typeof journalView === 'function') {
    const JV = journalView(game, c);
    if (JV.active.length) secs.push({ id: 'goals', title: 'National goals', icon: 'politics', items: JV.active.map(r => ({
      label: `${r.icon} ${r.title}`, detail: `${Math.round(r.progress * 100)}% · ${r.left}m`, cls: r.onTrack, tab: 'journal',
    })) });
  }

  // 3. Upcoming elections (for democracies / sham elections)
  const gv = GOVS[c.gov];
  if (gv && gv.elections === 'free' && !c.emergency && c.nextElection != null) {
    const left = Math.max(0, c.nextElection - game.month);
    const polls = typeof computePolls === 'function' ? computePolls(c) : [];
    const idx = c.parties.findIndex(p => p.id === c.rulingParty);
    const myPoll = idx >= 0 && polls[idx] != null ? polls[idx] : 0;
    const topPoll = polls.length ? Math.max(...polls) : myPoll;
    const trailing = idx >= 0 && myPoll + 0.005 < topPoll;
    secs.push({
      id: 'elections', title: 'Elections', icon: 'approval',
      items: [{
        label: trailing ? 'Election (trailing)' : 'Next election',
        detail: `${left}m · ${Math.round(myPoll * 100)}%`,
        cls: left <= 6 && trailing ? 'bad' : left <= 6 ? 'warn' : 'muted',
        tab: 'politics',
        tip: 'date',
      }],
    });
  }

  // 4. Movements, separatists & disloyal officers
  const unrestItems = [];
  for (const k of MOVEMENT_KEYS) {
    const m = c.movements && c.movements[k];
    if (!m || (m.support < 8 && m.radicalism < 45)) continue;
    const streets = m.streets != null && game.month - m.streets <= UPRISING.warn;
    unrestItems.push({
      label: MOVEMENTS[k].name,
      detail: `${Math.round(m.support)}% · rad ${Math.round(m.radicalism)}`,
      cls: streets || m.radicalism >= 65 ? 'bad' : m.radicalism >= 45 ? 'warn' : 'muted',
      tab: 'politics',
      tip: 'alert:revolution',
    });
  }
  const regByKey = typeof separatistRegions === 'function'
    ? Object.fromEntries(separatistRegions(game, c).map(r => [r.key, r])) : {};
  for (const k in c.separatists || {}) {
    const s = c.separatists[k];
    if (!s || s.support < 30) continue;
    const reg = regByKey[k];
    let rName = reg && typeof regionName === 'function' ? regionName(game, c, reg) : null;
    if (!rName && /^c\d+$/.test(k)) { const oc = game.countries[+k.slice(1)]; if (oc) rName = oc.name; }
    if (!rName && game.countries[+k]) rName = game.countries[+k].name;
    unrestItems.push({
      label: `${rName || 'Regional'} separatists`,
      detail: `${Math.round(s.support)}%`,
      cls: s.radicalism >= 60 ? 'bad' : 'warn',
      tab: 'politics',
    });
  }
  const plotters = (c.generals || []).filter(gn => gn.loyalty < 40).sort((a, b) => a.loyalty - b.loyalty);
  for (const gn of plotters.slice(0, 2)) {
    unrestItems.push({
      label: `Gen. ${gn.name}`,
      detail: `loy ${Math.round(gn.loyalty)}`,
      cls: gn.loyalty < 25 ? 'bad' : 'warn',
      tab: 'leader',
      tip: 'alert:coup',
    });
  }
  if (unrestItems.length) secs.push({ id: 'movements', title: 'Movements & plots', icon: 'alert', items: unrestItems });

  // 5. Construction (active projects grouped by building/province/month + queue) & Research
  const E = c.econ || {};
  const buildItems = [];
  const projects = (E.projects || []).slice().sort((a, b) => a.done - b.done);
  const grouped = [];
  const gMap = new Map();
  for (const pr of projects) {
    const k = `${pr.t}|${pr.prov}|${pr.done}`;
    let entry = gMap.get(k);
    if (!entry) { entry = { pr, n: 0, mine: false }; gMap.set(k, entry); grouped.push(entry); }
    entry.n++;
    if (pr.funder === 'you') entry.mine = true;
  }
  for (const entry of grouped.slice(0, 5)) {
    const pr = entry.pr, bDef = BUILDINGS[pr.t];
    const prov = game.world && game.world.provinces[pr.prov];
    const left = Math.max(0, pr.done - game.month);
    buildItems.push({
      label: `${bDef ? bDef.name : pr.t}${entry.n > 1 ? ` ×${entry.n}` : ''}${prov ? ` · ${prov.name}` : ''}`,
      detail: `${left}m`,
      cls: entry.mine ? 'good' : 'muted',
      tab: 'economy',
      prov: pr.prov,
    });
  }
  const hiddenCount = projects.length - grouped.slice(0, 5).reduce((s, e) => s + e.n, 0);
  if (hiddenCount > 0) {
    buildItems.push({ label: `+${hiddenCount} more building`, detail: 'view', cls: 'muted', tab: 'economy' });
  }
  if (E.queue && E.queue.length) {
    const first = E.queue[0], bDef = BUILDINGS[first.t];
    buildItems.push({
      label: `Queued: ${bDef ? bDef.name : first.t}${E.queue.length > 1 ? ` (+${E.queue.length - 1})` : ''}`,
      detail: 'waiting',
      cls: 'warn',
      tab: 'economy',
    });
  }
  if (c.research) {
    const cur = c.research.current;
    if (cur && TECHS[cur]) {
      const pctDone = Math.round(clamp((c.research.progress || 0) / Math.max(1, TECHS[cur].cost), 0, 1) * 100);
      buildItems.push({
        label: `Tech: ${TECHS[cur].name}`,
        detail: `${pctDone}%`,
        cls: 'good',
        tab: 'research',
      });
    } else if (typeof TECH_KEYS !== 'undefined' && TECH_KEYS.some(id => techAvailable(c, id))) {
      buildItems.push({ label: 'Research idle', detail: 'pick', cls: 'warn', tab: 'research' });
    }
  }
  if (buildItems.length) secs.push({ id: 'build', title: 'Construction & tech', icon: 'economy', items: buildItems });

  // What changed this month (changes.js): the largest moves, each opening the month's report with its reasons.
  const rep = typeof latestChanges === 'function' ? latestChanges(game) : null;
  if (rep && rep.items.length) {
    const items = rep.items.slice(0, 4).map(it => ({ label: it.label, detail: it.short, cls: it.good === true ? 'good' : it.good === false ? 'bad' : 'muted', tab: 'changes' }));
    if (rep.items.length > 4 || rep.more) items.push({ label: `+${rep.items.length - 4 + (rep.more || 0)} more changes`, detail: 'why', cls: 'muted', tab: 'changes' });
    secs.splice(secs.length && secs[0].id === 'wars' ? 1 : 0, 0, { id: 'changes', title: 'This month', icon: 'ledger', items });
  }

  return secs.map(s => Object.assign(s, { count: s.items.length }));
}

// ------------------------------------------------------------------ Faction loyalty breakdown
// Mirrors interestTargets(game, c) in sim.js term for term so the hover breakdown
// sums to the exact same loyalty target the simulation drifts toward.
function factionLoyaltyParts(game, c, f) {
  const g = GOVS[c.gov], p = c.policy, E = c.econ;
  const T = traitFx(c.leader), M = sumMods(c), CF = cabinetFx(c), LF = lawFx(c);
  const atWar = isAtWar(game, c.id);
  const growthA = c.growthAvg * 1200;
  const parts = [];
  // Parts too small to show are still counted, so the sum matches interestTargets exactly.
  let hidden = 0;
  const add = (label, v) => { if (Math.abs(v) >= 0.0001) parts.push([label, v]); else hidden += v || 0; };

  if (f === 'military') {
    add('Base', 32);
    const milBase = p.military * 4.5;
    add(`Military spending (${p.military.toFixed(1)}% GDP)`, milBase);
    add('Defense minister (army budget)', milBase * (Math.max(0, 1 + (CF.officers || 0)) - 1));
    if (g.base.military) add('Power base privilege', 10);
    if (atWar && c.warMomentum > 0) add('Winning the war', 8);
    if (atWar && c.warMomentum < 0) add('Losing the war', -10);
    add('Soldiers\' living standard', ((E.solType && E.solType.soldiers) || 40) * 0.15 - 6);
    if (typeof mythOnArmy === 'function') add('Stab-in-the-back myth', mythOnArmy(c));
    add('Defense minister', CF.military || 0);
  } else if (f === 'workers') {
    add('Base', 48);
    add('Technology', techSum(c, 'workers'));
    if (c.sezCount) add('Special economic zones', -(c.sezCount || 0) * 3);
    const subCount = E && E.subsidies && (typeof econModelOf !== 'function' || econModelOf(c).canSubsidize) ? Object.keys(E.subsidies).filter(k => E.subsidies[k]).length : 0;
    if (subCount) add(`Industrial subsidies (${subCount})`, subCount * 2);
    add(`Welfare, health & public works (${(p.welfare + (p.health || 0) + (p.publicWorks || 0)).toFixed(1)}% GDP)`, (p.welfare + (p.health || 0) + (p.publicWorks || 0) - 8) * 1.5);
    add(`Taxes on the poor (income tax ${Math.round(p.tax * paidTaxMult('lower', p) * 100)}%${p.excise ? `, excise ${Math.round(p.excise * 100)}%` : ''})`, -(taxFelt(p, 'lower') - 0.25) * 40);
    add('Economic system of regime', -g.econ * 12);
    if (p.police > 3) add(`Heavy policing (${p.police.toFixed(1)}% GDP)`, -Math.max(0, p.police - 3) * 3);
    add('Economic growth', growthA);
    add('Lower-class living standard', (E.strataSol.lower - (strataExpect(c, 'lower') + 5)) * 0.4);
    add('Unemployment', -E.unemployment * 40);
    // Pensions the law promises and the welfare budget does not pay (social-reform laws; interestTargets counts it).
    if (typeof pensionShortOf === 'function') add('Pensions owed and unpaid', -pensionShortOf(c, p) * SOCIAL.SHORT_LOYALTY);
    if (typeof socialShortOf === 'function') add('Health care promised, unfunded', -socialShortOf(c, 'health', p) * SCHOOLS_HEALTH.SHORT.health.loyalty);
  } else if (f === 'business') {
    add('Base', 46);
    add('Economic system of regime', g.econ * 12);
    const banCount = E && E.exportBans ? banSlots(E.exportBans) : 0;
    if (banCount) add(`Export bans (${banCount})`, -banCount * 2);
    add(`Taxes on the rich (income tax ${Math.round(p.tax * paidTaxMult('upper', p) * 100)}%${p.landTax ? `, land ${Math.round(p.landTax * 100)}%` : ''})`, -(taxFelt(p, 'upper') - 0.25) * 80);
    add(`Infrastructure (${p.infrastructure.toFixed(1)}% GDP)`, (p.infrastructure - 3) * 2);
    add('Corruption', -c.corruption * 0.1);
    add('Economic growth', growthA * 2);
    add('Upper-class living standard', (E.strataSol.upper - (strataExpect(c, 'upper') + 5)) * 0.3);
    add(`Tariffs (${Math.round(p.tariff * 100)}%)`, -p.tariff * 10);
  } else if (f === 'clergy') {
    add('Base', 48);
    add('Regime tradition', g.clergyBonus);
    add('Civil liberties', -(c.freedom - 50) * 0.12);
    add('Traditionalist public', c.ideo.auth * 10);
    const CL = typeof churchLoyalty === 'function' ? churchLoyalty(c) : { purse: 0, schools: c.flags && c.flags.clericalSchools ? 10 : 0 };
    add('The church\'s income against recent years', CL.purse);
    add(`The church's schools (${Math.round(((c.church && c.church.share) || 0) * 100)}% of pupils)`, CL.schools);
    add('Clergy living standard', ((E.solType && E.solType.clergy) || 50) * 0.12 - 6);
    if (typeof consortFaithLoyalty === 'function') add('A consort of another faith at court', consortFaithLoyalty(game, c));
  } else if (f === 'intelligentsia') {
    add('Base', 28);
    { const CL = typeof churchLoyalty === 'function' ? churchLoyalty(c) : { intel: c.flags && c.flags.clericalSchools ? -6 : 0 }; add('Schools handed to the church', CL.intel); }
    add('Civil liberties', c.freedom * 0.35);
    add(`Education spending (${p.education.toFixed(1)}% GDP)`, (p.education - 4) * 3);
    add(`Policing (${p.police.toFixed(1)}% GDP)`, -p.police * 2.5);
    if (c.emergency) add('State of emergency', -15);
    add('Middle-class living standard', (E.strataSol.middle - (strataExpect(c, 'middle') + 15)) * 0.2);
    if (typeof svcTaxPull === 'function') add('Taxes on shopkeepers, professionals and clerks', svcTaxPull(c, p, 'intelligentsia'));
    if (typeof socialShortOf === 'function') add('Schools promised, unfunded', -socialShortOf(c, 'education', p) * SCHOOLS_HEALTH.SHORT.education.loyalty);
  } else if (f === 'minorities') {
    add('Base', 52);
    add('Minority grievances', -(c._grievance || 0) * 250);
    add('Poverty of lower classes', -Math.max(0, 40 - (E.strataSol.lower || 40)) * 0.3);
  }

  if (typeof economicPain === 'function') {
    const pain = economicPain(c);
    for (const xp of (pain.parts[f] || [])) add(xp.label, xp.v);
  }
  // How far the group's people have moved toward or away from the regime since they started (lived.js).
  const lived = typeof livedLoyalty === 'function' ? livedLoyalty(c) : null;
  if (lived && lived[f]) add('What its people have lived through', lived[f]);
  const dem = interestDemand(c, f);
  const unmet = dem ? -Math.min(6, lawPreference(c, dem.cat, dem.opt, f) * 0.35) : 0;
  if (dem) add(`Unmet demand (${LAW_CATS[dem.cat].opts[dem.opt].name})`, unmet);
  const rad = typeof radicalWingPressure === 'function' ? radicalWingPressure(c, f) : 0;
  add('Radical wing pressure', -rad);
  add('Leader traits', T[f] || 0);
  add('Cabinet ministers', CF.factions[f] || 0);
  add('Laws', LF[f] || 0);
  add('Temporary effects', M[f] || 0);

  const rawSum = parts.reduce((s, x) => s + x[1], 0) + hidden;
  const target = clamp(rawSum, 0, 100);
  return { current: c.factions[f] == null ? 50 : c.factions[f], target, rawSum, parts, demand: dem };
}

// ------------------------------------------------------------------ Growth breakdown
// Explains both measured real GDP growth and the underlying productivity trend (tickCountry).
function growthParts(game, c) {
  const g = GOVS[c.gov], p = c.policy, E = c.econ;
  const L = c.leader.skills, T = traitFx(c.leader), M = sumMods(c), LF = lawFx(c);
  const debtRatio = Math.max(0, -c.treasury) / Math.max(1e-6, c.gdpNom || c.gdp);
  const ann = m => m * 1200; // monthly fraction -> annualized %/yr
  const parts = [
    ['Base technology trend', ann(0.0013)],
    [`Leader administration (${L.admin})`, ann((L.admin - 5) * 0.00004)],
    [`Education spending (${p.education.toFixed(1)}% GDP)`, ann((p.education - 4) * 0.00012)],
    [`Trade agreements (${c.trade.length})`, ann(c.trade.length * 0.00005)],
    ['Catch-up potential', ann(Math.max(0, 1.5 - E.tech) * 0.0002)],
    ['Corruption drag', ann(-c.corruption * 0.000006)],
    ['Leader traits', ann(T.growth || 0)],
    ['Laws', ann(LF.growth || 0)],
    ['Temporary effects', ann(M.growth || 0)],
  ];
  if (debtRatio > 0.8) parts.push([`Heavy debt (${Math.round(debtRatio * 100)}% GDP)`, ann(-(debtRatio - 0.8) * 0.002)]);
  const trendAnnual = parts.reduce((s, x) => s + x[1], 0);
  return {
    avgAnnual: (c.growthAvg || 0) * 1200,
    lastAnnual: (c.lastGrowth || 0) * 1200,
    trendAnnual,
    tech: E.tech,
    prod: E.prod != null ? E.prod : (typeof productivity === 'function' ? productivity(game, c) : 1),
    unemployment: E.unemployment || 0,
    projects: (E.projects || []).length,
    parts,
  };
}

// ------------------------------------------------------------------ Price breakdown (per good)
function priceParts(game, c, gk) {
  const G = GOODS[gk], E = c.econ, W = game.worldMarket;
  if (!G || !E) return null;
  const localRatio = E.prices[gk] / G.base;
  const worldRatio = W && W.prices ? W.prices[gk] / G.base : 1;
  const S = E.S ? (E.S[gk] || 0) : 0;
  const D = E.D ? (E.D[gk] || 0) : 0;
  const ex = E.exports ? (E.exports[gk] || 0) : 0;
  const im = E.imports ? (E.imports[gk] || 0) : 0;
  const fulfill = E.fulfill ? (E.fulfill[gk] == null ? 1 : E.fulfill[gk]) : 1;
  const govQ = E.govQ ? (E.govQ[gk] || 0) : 0;
  const producerKey = typeof PRODUCER_OF !== 'undefined' ? PRODUCER_OF[gk] : null;
  const producer = producerKey && BUILDINGS[producerKey] ? BUILDINGS[producerKey].name : null;
  // Domestic balance ratio (>1 means surplus, <1 means shortage before trade).
  const domBalance = D > 1e-6 ? S / D : (S > 0 ? 2 : 1);
  let pressure = 'Balanced';
  if (fulfill < 0.95) pressure = 'Rationed shortage';
  else if (localRatio > 1.35) pressure = 'Dear (demand outruns supply)';
  else if (localRatio < 0.78) pressure = 'Cheap (abundant supply)';
  return {
    name: G.name, cat: G.cat,
    localRatio, worldRatio,
    supply: S, demand: D, domBalance,
    exports: ex, imports: im, netTrade: ex - im,
    fulfill, govQ, tau: E.tau || 0,
    tariff: typeof effectiveTariff === 'function' ? effectiveTariff(game, c) : (c.policy.tariff || 0),
    producer, pressure,
    // The carriage on our imports of it (real freight, 14o step 2): its share of the world price, and where most comes from.
    freight: E.landed && E.landed[gk] && E.imports && E.imports[gk] > 0 ? { share: E.landed[gk][1], from: E.landed[gk][2] >= 0 && game.countries[E.landed[gk][2]] ? game.countries[E.landed[gk][2]].name : null } : null,
  };
}

// ------------------------------------------------------------------ Pop needs & living standard breakdown
function popNeedsParts(game, c, popType) {
  const E = c.econ, def = POP_TYPES[popType];
  if (!E || !def) return null;
  const pop = E.popType ? (E.popType[popType] || 0) : 0;
  const sol = E.solType ? (E.solType[popType] || 0) : 0;
  const inc = E.incType ? (E.incType[popType] || 0) : 0;
  const unemp = E.unempType ? (E.unempType[popType] || 0) : 0;
  const expected = (typeof classExpect === 'function' ? classExpect(c, popType) : SOL_EXPECT[def.strata]) || 40;
  const Cb = (E.cost && E.cost.basic) || 0.01;
  const Ce = (E.cost && E.cost.everyday) || 0.01;
  const Cl = (E.cost && E.cost.luxury) || 0.01, Cf = (E.cost && E.cost.finery) || 0.01;
  const basicAff = clamp(inc / Math.max(1e-6, Cb), 0, 1);
  const rem1 = Math.max(0, inc - Cb);
  const everydayAff = clamp(rem1 / Math.max(1e-6, Ce), 0, 1);
  const rem2 = Math.max(0, rem1 - Ce);
  // Comforts first, then finery (economy.js, topTiers); the same share of the top tier's living standard.
  const top = topTiers(rem2, Cl, Cf), luxuryAff = topTierSol(top.luxM * Cl, top.finM * Cf, Cl, Cf);
  // The doctors' care this class gets (14m step 2: what the state buys, shared by the law, and its own).
  const hc = typeof healthCareOf === 'function' ? healthCareOf(c, popType) * 6 : typeof healthCare === 'function' ? healthCare(c) * 6 : 0;

  // Find the dearest goods inside the basic & everyday baskets so the player sees *what* squeezes this class.
  const basketGoods = new Set();
  for (const tier of ['basic', 'everyday']) {
    for (const gr of NEEDS[tier]) for (const g of gr.goods) basketGoods.add(g);
  }
  const squeeze = [...basketGoods].map(gk => ({
    key: gk, name: GOODS[gk].name,
    ratio: E.prices[gk] / GOODS[gk].base,
    fulfill: E.fulfill ? (E.fulfill[gk] == null ? 1 : E.fulfill[gk]) : 1,
  })).filter(x => x.ratio > 1.15 || x.fulfill < 0.95)
    .sort((a, b) => (b.ratio - b.fulfill) - (a.ratio - a.fulfill))
    .slice(0, 3);

  return {
    key: popType, name: def.name, strata: def.strata, desc: def.desc,
    pop, sol, expected, gap: sol - expected,
    inc, unempRate: pop > 0 ? unemp / pop : 0,
    costs: { basic: Cb, everyday: Ce, luxury: Cl, finery: Cf },
    afford: { basic: basicAff, everyday: everydayAff, luxury: luxuryAff },
    healthBonus: hc,
    squeeze,
  };
}
