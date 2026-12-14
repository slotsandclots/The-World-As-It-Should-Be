'use strict';
// Political movements grow out of the pops. Each draws support from certain
// classes when they have a grievance, makes a demand of the state, and grows
// more radical while the demand goes unmet. Radical mass movements fuel
// unrest, tilt revolutions toward their preferred regime, and can rise up.
//
// Each movement is the radical wing of an interest group (MOVEMENT_IG): it is
// led by that group's leader once it grows, an angry group radicalizes it, and
// a radical wing drags the group's loyalty down. The agrarian league speaks
// for peasants, who have no interest group of their own yet.
//
// c.movements = { key: { support (% of population), radicalism (0-100), leader } }

const MOVEMENTS = {
  labor: {
    name: 'Labor Movement', icon: '⚒', gov: 'communist',
    desc: 'Unions and socialists organizing workers and laborers.',
    support: c => { const E = c.econ; const g = clamp((classExpect(c, 'workers') + 10 - E.solType.workers) / 30, 0, 1.4) + clamp((classExpect(c, 'laborers') + 5 - E.solType.laborers) / 30, 0, 1) + E.unemployment * 4 + clamp((E.strataSol.upper - E.strataSol.lower - 35) / 50, 0, 0.8) + clamp(((c.gini || 0.35) - 0.35) * 3, 0, 0.8) + (typeof livedBlameOf === 'function' ? livedBlameOf(c, ['workers', 'laborers']) * 0.6 : 0); return (share(c, 'workers') + share(c, 'laborers') * 0.8 + clerkUnionShare(c)) * 100 * g * 1.4; },
    // The next rung of a social-reform law (social-reform laws, step 1); welfare at 12% of GDP once both are at the top.
    demand: {
      text: c => { const d = laborDemand(c); return d ? `Enact ${LAW_CATS[d.cat].opts[d.opt].name.toLowerCase()}` : 'Expand welfare to 12% of GDP'; },
      met: c => !laborDemand(c) && c.policy.welfare >= 12,
      enact: (game, c) => {
        const d = laborDemand(c);
        if (d) {
          // A different bill on the same law dies; the same bill is enacted with its lobbying record (firms.js).
          if (c.reform && c.reform.cat === d.cat && c.reform.opt !== d.opt) { if (typeof firmsBillEnds === 'function') firmsBillEnds(game, c, c.reform, false); c.reform = null; }
          enactLaw(game, c, d.cat, d.opt);
        }
        else c.policy.welfare = Math.max(c.policy.welfare, 12);
      },
    },
  },
  agrarian: {
    name: 'Agrarian League', icon: '🌾', gov: null,
    desc: 'Peasants demanding relief from taxes and landlords.',
    // A famine is remembered in the countryside (famine.js): the league grows on it for a decade.
    support: c => share(c, 'peasants') * 100 * clamp((classExpect(c, 'peasants') + 2 - c.econ.solType.peasants) / 25, 0, 1.2) * 0.6 + Math.min(10, (c.famineMemory || 0) * 15) + (typeof livedBlame === 'function' ? Math.min(10, livedBlame(c, 'peasants') * 15) : 0),
    demand: { text: 'Cut taxes to 20% or less', met: c => c.policy.tax <= 0.2, enact: c => { c.policy.tax = Math.min(c.policy.tax, 0.2); } },
  },
  liberal: {
    name: 'Liberal Movement', icon: '✎', gov: 'democracy',
    desc: 'Students, clerks and professionals demanding rights and representation.',
    support: c => (share(c, 'clerks') * 3 + share(c, 'capitalists') * 2 + share(c, 'workers') * 0.3) * 100 * clamp((65 - c.freedom) / 40, 0, 1.5) * (0.4 + c.econ.literacy) * 1.1,
    demand: {
      // Under free elections: the next rung of the schooling law (social-reform laws, step 2), then education at 6% of GDP.
      text: c => { if (GOVS[c.gov].elections !== 'free') return 'Hold free elections'; const d = schoolDemand(c); return d ? `Enact ${LAW_CATS.schooling.opts[d].name.toLowerCase()}` : 'Raise education to 6% of GDP'; },
      met: c => (GOVS[c.gov].elections === 'free' ? !schoolDemand(c) && c.policy.education >= 6 : false),
      enact: (game, c) => {
        const d = GOVS[c.gov].elections === 'free' ? schoolDemand(c) : null;
        if (d) { if (c.reform && c.reform.cat === 'schooling') c.reform = null; enactLaw(game, c, 'schooling', d); }
        else if (GOVS[c.gov].elections === 'free') c.policy.education = Math.max(c.policy.education, 6);
        else startCarriedBid(game, c, c.gov === 'absMonarchy' ? 'constMonarchy' : 'democracy', { months: 6, name: `The ${MOVEMENTS.liberal.name}, whose demand it is`, w: 0.3 });
      },
    },
  },
  nationalist: {
    name: 'Nationalist Movement', icon: '⚑', gov: 'fascist',
    desc: 'Veterans and patriots demanding a strong army and national revenge.',
    support: c => (share(c, 'soldiers') * 3 + share(c, 'officials') * 1.5 + share(c, 'peasants') * 0.25 + share(c, 'workers') * 0.3) * 100 * clamp(c.warExhaustion / 100 + Math.max(0, c.ideo.auth) + (c.revanchism || 0) * 1.2, 0, 1.6) + Math.min(8, (c.refShare || 0) * 150) * (1 - REFUGEE_AID.RESENT * refugeeAidCover(c)), // a large refugee share stirs the native-born, less while others pay their keep (refugees.js)
    demand: { text: 'Raise military spending to 5% of GDP', met: c => c.policy.military >= 5, enact: c => { c.policy.military = Math.max(c.policy.military, 5); } },
  },
  clerical: {
    name: 'Religious Revival', icon: '☩', gov: 'theocracy',
    desc: 'The devout, led by the clergy, demanding a place for faith in public life.',
    support: c => (share(c, 'clergy') * 4 + share(c, 'peasants') * 0.4) * 100 * clamp((55 - c.factions.clergy) / 30 + Math.max(0, c.ideo.auth) * 0.5 + (typeof churchHurt === 'function' ? churchHurt(c) * 0.6 : 0), 0, 1.4), // the church's lost income and schools rouse the devout (faith.js)
    // Where the schooling law already leaves the schools to the church, the demand is met. Meeting it hands the
    // state's schools to the church over months, with the state's grant for each child it teaches (faith.js).
    demand: { text: 'Give the clergy charge of the schools', met: c => !!c.flags.clericalSchools || (c.laws && c.laws.schooling === 'church'), enact: c => { c.flags.clericalSchools = true; } },
  },
  minority: {
    name: 'Minority Rights League', icon: '⚑', gov: null,
    desc: 'Minorities organizing against exclusion and a state faith not their own.',
    support: c => (c._minority || 0) * 100 * clamp((c._grievance || 0) * 8, 0, 1.6),
    demand: { text: 'Grant equal citizenship', met: c => !c.laws || c.laws.citizenship === 'equal', enact: c => { c.laws.citizenship = 'equal'; } },
  },
  monarchist: {
    name: 'Monarchist League', icon: '♛', gov: 'constMonarchy',
    desc: 'Landowners and traditionalists who want the crown back.',
    support: c => (['absMonarchy', 'constMonarchy'].includes(c.gov) ? 0 : (c.prevGov === 'absMonarchy' || c.prevGov === 'constMonarchy' ? 1 : 0.3)) * (share(c, 'landowners') * 8 + share(c, 'clergy') * 2 + share(c, 'peasants') * 0.15) * 100 * clamp((60 - c.stability) / 30, 0.2, 1.3),
    demand: { text: 'Restore the monarchy', met: c => c.gov === 'absMonarchy' || c.gov === 'constMonarchy', enact: (game, c) => { startCarriedBid(game, c, 'constMonarchy', { months: 6, name: `The ${MOVEMENTS.monarchist.name}, whose demand it is`, w: 0.3 }); } },
  },
};
const MOVEMENT_KEYS = Object.keys(MOVEMENTS);
// When a movement can act. A large, radical movement first takes to the
// streets; only one that has already shown its strength (within the last
// WARN months, and not this very month) can try to seize power, and only
// while the regime is weak (stability below STABILITY).
const UPRISING = { support: 22, radicalism: 72, stability: 45, warn: 24 };
function movementWarned(game, m) { return m.streets != null && game.month - m.streets >= 2 && game.month - m.streets <= UPRISING.warn; }
// The regime a movement would bring: its own, or before its idea has reached the nation (ideas.js, the 1900
// start) the nearest thing its time knows: the labor movement fights for the vote, the nationalists for a strongman.
function movementGov(game, c, k) {
  const g = MOVEMENTS[k].gov;
  return g && game && game.ideas ? regimeFor(game, c, g) : g;
}
// Can this movement overthrow the regime right now, if it rises?
function movementCanSeize(game, c, k) {
  const gov = movementGov(game, c, k), m = c.movements && c.movements[k];
  return !!(m && gov && gov !== c.gov && c.stability < UPRISING.stability && movementWarned(game, m));
}
// Chance a rising movement acts in a given month.
function uprisingChance(m) { return m.support < UPRISING.support || m.radicalism < UPRISING.radicalism ? 0 : 0.02 + (m.radicalism - UPRISING.radicalism) * 0.002; }
const MOVEMENT_IG = { labor: 'workers', liberal: 'intelligentsia', nationalist: 'military', clerical: 'clergy', monarchist: 'business', agrarian: null, minority: 'minorities' };

// Loyalty pressure on each interest group from its radical wing.
function radicalWingPressure(c, f) {
  if (!c.movements) return 0;
  let p = 0;
  for (const k of MOVEMENT_KEYS) if (MOVEMENT_IG[k] === f) { const m = c.movements[k]; p += m.support * m.radicalism / 100 * 0.25; }
  return Math.min(10, p);
}

// The clerks of the shops, carriers, banks and registries in their union, as a share of the people (middleclass.js).
function clerkUnionShare(c) { return c.clerkUnion && c.clerkUnion.members > 0 && c.pop > 0 && c.laws && c.laws.labor !== 'stateUnions' ? c.clerkUnion.members / c.pop : 0; }
function share(c, t) { return c.econ && c.pop > 0 ? c.econ.popType[t] / c.pop : 0; }

// The labor movement's demand: the next rung of the lowest of its social laws (the working day first, then
// the children out of the works, pensions, insurance, health care on a tie), or null once all are at the top.
const LABOR_LADDER = { hours: ['unlimited', 'ten', 'eight'], childLabor: ['allowed', 'restricted', 'banned'], pensions: ['none', 'contributory', 'state'], unemployment: ['none', 'basic', 'generous'], healthcare: ['private', 'insurance', 'public'] };
function laborDemand(c) {
  let best = null;
  for (const cat in LABOR_LADDER) {
    const L = LABOR_LADDER[cat], i = Math.max(0, L.indexOf((c.laws && c.laws[cat]) || L[0]));
    if (i < L.length - 1 && (!best || i < best.i)) best = { cat, opt: L[i + 1], i };
  }
  return best;
}
// What meeting the labor movement's demand costs, in points of GDP a year: the higher welfare floor a
// pension brings, the benefits a richer insurance pays at today's unemployment, or welfare up to 12%.
function laborDemandCost(c) {
  const d = laborDemand(c), E = c.econ;
  if (!d) return Math.max(0, 12 - ((c.policy && c.policy.welfare) || 0));
  if (d.cat === 'healthcare') return Math.max(0, (SCHOOLS_HEALTH.HEALTH_FLOOR[d.opt] || 0) - ((c.policy && c.policy.health) || 0));
  // A shorter day or the children out of the works: the output of the hands that cannot be found (workLawOutlook).
  if (d.cat === 'hours' || d.cat === 'childLabor') { const O = workLawOutlook(c, d.cat, d.opt); return O ? O.lost * 100 : 0; }
  if (d.cat === 'unemployment') {
    const rr = SOCIAL.UI[d.opt] - SOCIAL.UI[(c.laws && c.laws.unemployment) || 'none'];
    return E && E.uiShare && uiRate(c) > 0 ? E.uiShare * 100 * rr / uiRate(c) : rr * ((E && E.unemployment) || 0.03) * 60;
  }
  const r0 = SOCIAL.PENSION[(c.laws && c.laws.pensions) || 'none'] || 0, r1 = SOCIAL.PENSION[d.opt];
  const old = c.elderly != null ? c.elderly : 0.06;
  // Pensions are paid out of welfare first: the cost is the welfare the higher floor needs beyond today's.
  const floor = spendFloor(c, 'welfare') + (r1 - r0) * old * 100 * SOCIAL.INC_GDP;
  return Math.max(0, floor - ((c.policy && c.policy.welfare) || 0));
}

// The liberal movement's schooling demand: the next rung of the schooling law, or null at the top.
const SCHOOL_LADDER = ['church', 'primary', 'secondary'];
function schoolDemand(c) {
  const i = Math.max(0, SCHOOL_LADDER.indexOf((c.laws && c.laws.schooling) || 'primary'));
  return i < SCHOOL_LADDER.length - 1 ? SCHOOL_LADDER[i + 1] : null;
}

function demandText(c, key) { const d = MOVEMENTS[key].demand.text; return typeof d === 'function' ? d(c) : d; }

function ensureMovements(c) {
  if (!c.movements) c.movements = {};
  for (const k of MOVEMENT_KEYS) if (!c.movements[k]) c.movements[k] = { support: 0, radicalism: 10, leader: null };
  return c.movements;
}

function tickMovements(game, c) {
  // Shopkeepers, professionals and clerks read from the month's books, and the clerks' union (middleclass.js).
  if (typeof tickMiddleClasses === 'function') tickMiddleClasses(game, c);
  const M = ensureMovements(c);
  const repressive = c.policy.police > 3.5 || c.freedom < 30;
  for (const k of MOVEMENT_KEYS) {
    const def = MOVEMENTS[k], m = M[k];
    // While its organizers are in prison their cells stay broken (crackdown.js): the movement cannot win back
    // the members they held together until they are released.
    const target = clamp(def.support(c) * (typeof ideaBoost === 'function' ? ideaBoost(c, k) : 1) * (typeof demagogueDraw === 'function' ? demagogueDraw(c, k) : 1) - (typeof jailedCells === 'function' ? jailedCells(c, k) : 0), 0, 60);
    m.support += (target - m.support) * 0.05;
    const met = def.demand.met(c);
    const ig = MOVEMENT_IG[k];
    const radT = clamp((met ? 5 : 35) + m.support * 1.2 + (repressive ? 12 : 0) - (c.approval - 50) * 0.3 + (m.angry || 0) + (ig ? (45 - c.factions[ig]) * 0.25 : 0), 0, 100);
    m.radicalism += (radT - m.radicalism) * 0.04;
    m.angry = (m.angry || 0) * 0.95;
    // A growing movement is led by its interest group's leader.
    if (m.support > 8 && !m.leader && ig && c.igLeaders && c.igLeaders[ig] && c.igLeaders[ig] !== c.leader) {
      m.leader = c.igLeaders[ig];
      m.leader.movement = k;
      if (isPlayer(game, c) && m.support > 10) toastPlayer(game, `${m.leader.name}, leader of the ${FACTIONS[ig].name.toLowerCase()}, now heads a ${def.name}.`, 'info');
    }
    if (m.support > 8 && !m.leader) {
      m.leader = makeCharacter(game, c, { role: 'movement', ideo: def.gov ? GOVS[def.gov] : c.ideo, faction: k === 'labor' ? 'workers' : k === 'nationalist' ? 'military' : k === 'clerical' ? 'clergy' : k === 'monarchist' ? 'business' : k === 'liberal' ? 'intelligentsia' : 'workers', skillBias: { cha: 2 }, loyalty: 10 });
      m.leader.movement = k;
      if (isPlayer(game, c) && m.support > 10) toastPlayer(game, `A ${def.name} is forming under ${m.leader.name}.`, 'info');
    }
    if (m.support < 3) m.leader = null;
    // Keep the group and its radical wing under one leader.
    if (ig && m.leader && c.igLeaders && m.support > 8) { m.leader.ig = ig; c.igLeaders[ig] = m.leader; m.leader.stance = m.radicalism > 55 ? 'radical' : m.radicalism < 35 ? 'moderate' : (m.leader.stance || 'moderate'); }
  }
  // Uprisings: radical, popular movements take to the streets, and a movement
  // that already has can try to seize power.
  for (const k of MOVEMENT_KEYS) {
    const m = M[k], def = MOVEMENTS[k];
    if (c.monthsInRegime < 6 || !game.rng.chance(uprisingChance(m))) continue;
    if (movementCanSeize(game, c, k)) {
      logNews(game, `The ${def.name} rises up in ${c.name}!`, 'gov', [c.id]);
      if (typeof triggerUprising === 'function') {
        triggerUprising(game, c, { gov: movementGov(game, c, k), movement: k, ig: MOVEMENT_IG[k] || undefined, leader: m.leader, source: 'movement' });
      } else {
        const leader = m.leader;
        m.radicalism = 30; m.support *= 0.6; m.leader = null; m.streets = null;
        changeGovernment(game, c, movementGov(game, c, k), 'revolution', leader ? { leader } : {});
      }
    } else {
      adjust(c, { unrest: 20, stability: -6 });
      m.radicalism -= 15;
      m.streets = game.month;
      logNews(game, `Mass strikes and riots: the ${def.name} brings ${c.name} to a standstill.`, 'crisis', [c.id]);
      if (isPlayer(game, c)) game.pending.push({ type: 'movement', key: k, charId: m.leader ? m.leader.id : null });
    }
  }
  if (!isPlayer(game, c)) {
    for (const k of MOVEMENT_KEYS) {
      const m = M[k];
      if (m.support > 15 && m.radicalism > 60 && game.rng.chance(0.05)) {
        // A repressive government cracks down with the same action the player has (sim.js, DOMESTIC_ACTIONS): the
        // police are sent after the most radical movements for months (crackdown.js), at its cost and no more than
        // once a year.
        if (repressionOf(c) >= 1.2 && game.rng.chance(0.6)) { if (typeof doDomestic === 'function') doDomestic(game, c, 'crackdown'); else suppressMovement(game, c, k); }
        else if (!MOVEMENTS[k].demand.met(c) && k !== 'liberal' && k !== 'monarchist') enactDemand(game, c, k);
      }
    }
  }
}

// A movement large and radical enough to take to the streets on its own (the events audit: Socialist
// Agitation and the Nationalist March fire from this, not from public opinion alone).
// Thresholds per movement, measured so that each event is possible about as often as before
// (labour: about a quarter of nation-months; the old opinion-based condition, 22%).
const STIRRING = { labor: { support: 12, radicalism: 55 }, nationalist: { support: 6, radicalism: 40 }, other: { support: 8, radicalism: 45 } };
function movementStirring(c, k) {
  const m = c.movements && c.movements[k], T = STIRRING[k] || STIRRING.other;
  return m && m.support >= T.support && m.radicalism >= T.radicalism ? m : null;
}

// Unrest and stability pressure from radical movements.
function movementPressure(c) {
  if (!c.movements) return 0;
  let p = 0;
  for (const k of MOVEMENT_KEYS) { const m = c.movements[k]; p += m.support * m.radicalism / 100 * 0.35; }
  return p;
}

function movementRevolutionWeight(c, gov, game) {
  if (!c.movements) return 0;
  let w = 0;
  for (const k of MOVEMENT_KEYS) if (movementGov(game, c, k) === gov) { const m = c.movements[k]; w += m.support * m.radicalism / 100 * 2; }
  return w;
}

function enactDemand(game, c, k) {
  const def = MOVEMENTS[k], m = c.movements[k];
  const enact = def.demand.enact, text = demandText(c, k);
  enact.length >= 2 ? enact(game, c) : enact(c);
  m.radicalism = Math.max(0, m.radicalism - 40);
  m.support *= 0.7;
  if (k === 'clerical') adjust(c, { clergy: 15, intelligentsia: -10 });
  logNews(game, `${c.name} gives in to the ${def.name}: ${text.toLowerCase()}.`, 'gov', [c.id]);
}

// Send the police after one movement: an operation over months (crackdown.js), not a blow struck at once.
// Returns { ok, msg }; nothing happens if the police are already engaged or there is no organization to break.
function suppressMovement(game, c, k) {
  return startCrackdown(game, c, [k]);
}

const MOVEMENT_ACTIONS = registerActionTable('move', {
  enact: {
    name: 'Meet the demand', wait: (game, c) => mandateWait(game, c, 12),
    desc: 'Grant what the movement demands: the demand itself is the price (a law, a policy, money). Radicalism falls sharply. Every 12 months per movement.',
    targetKey: k => k,
    check: (game, c, k) => (MOVEMENTS[k].demand.met(c) ? 'Their demand is already met.' : null),
    run(game, c, k) { enactDemand(game, c, k); return `We meet the ${MOVEMENTS[k].name}'s demand. Radicalism falls.`; },
  },
  suppress: {
    name: 'Suppress', wait: (game, c) => mandateWait(game, c, 12),
    desc: (game, c, k) => 'Send the police after the movement where it organizes. Over months they arrest its organizers as far as the state holds each province; those arrested go to prison and their cells go quiet, but anger grows, freedom and the intelligentsia suffer, and a radical movement fights back. The police are paid by the month. Every 12 months per movement.' + (game && c && k && typeof crackdownPreviewText === 'function' && !crackdownWhyNot(game, c, [k]) ? crackdownPreviewText(game, c, [k]) : ''),
    targetKey: k => k,
    check: (game, c, k) => (game && game.world ? crackdownWhyNot(game, c, [k]) : null),
    run(game, c, k) { return suppressMovement(game, c, k); },
  },
  coopt: {
    name: 'Co-opt the leader', wait: (game, c) => mandateWait(game, c, 12),
    desc: 'Offer the movement\'s leader a seat at the table. If they accept, the movement loses its fire and the state pays their council salary (0.1% of GDP). Every 12 months per movement.',
    targetKey: k => k,
    check: (game, c, k) => {
      const m = c.movements && c.movements[k];
      return !(m && m.leader) ? 'The movement has no leader to win over.' : null;
    },
    run(game, c, k) {
      const m = ensureMovements(c)[k], ch = m.leader;
      if (!game.rng.chance(cooptChance(c, m))) return { ok: false, msg: `${ch.name} rejects our overtures.` };
      m.leader = null; m.radicalism *= 0.6; m.support *= 0.85;
      const sal = COOPT_SALARY * (c.gdpNom || c.gdp);
      if (typeof adjustTreasury === 'function') adjustTreasury(game, c, -sal);
      else c.treasury -= sal;
      for (const p of c.parties) if (p.leader === ch) p.leader = null;
      ch.role = 'minister'; ch.loyalty = 50; ch.demagogue = false;
      const post = POST_KEYS.find(p => !c.cabinet[p]) || 'chief';
      candidatesFor(game, c, post).push(ch);
      return `${ch.name} accepts a seat at the table and is now a candidate for ${CABINET_POSTS[post].name}. The movement loses its fire.`;
    },
  },
});

const COOPT_SALARY = 0.001; // a council seat's salary, a share of GDP (as for an interest group's leader)

function cooptChance(c, m) { return clamp(0.45 - m.radicalism / 200 + (c.leader.skills.cha - 5) * 0.05, 0.1, 0.8); }

// Why an action can't be taken now, or null.
function movementActionBlock(c, k, action, game) {
  return checkAction(game || { month: 0 }, c, MOVEMENT_ACTIONS[action], k, { scope: 'move' });
}

function movementActionList(game, c, k) {
  return listActions(game, c, MOVEMENT_ACTIONS, k, { scope: 'move' });
}

function movementAction(game, k, action) {
  const c = game.countries[game.player];
  ensureMovements(c);
  return performAction(game, c, MOVEMENT_ACTIONS, action, k, { scope: 'move' });
}
