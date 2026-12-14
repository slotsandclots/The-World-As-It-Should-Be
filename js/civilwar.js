'use strict';
// Revolutions you can fight, civil wars and wars of secession (ROADMAP, Order item 13c).
//
// When a crisis or a radical movement rises up, the regime does not simply fall on a roll.
// Instead, an uprising breaks out under a named leader and interest group (or dissident),
// and the government chooses:
//   - Crush it: depends on real forces — military and officer loyalty, police, stability,
//     against how many of the rebels' pops are in arms, movement radicalism, war exhaustion,
//     and whether a foreign patron armed them (Fund Rebels).
//     If crushed, the leaders are arrested/exiled and the group loses clout and organization
//     for years, but its grievance lives on as radicalism and martyrs (storing up the next
//     crisis). If crushing fails, the country splits into a civil war.
//   - Negotiate: concede the rebels' demanded law (or policy) and bring their leader into
//     government, cooling the rising at the real political cost of the concession.
//   - Step down: hand power over peacefully and avert bloodshed.
//
// In a civil war, provinces go to the side whose supporting classes (weighted by local
// province unrest) are stronger there, and the army splits by the loyalty of its generals.
// The rebel side becomes a nation of its own and fights on the map with the existing war
// layer. Foreign powers may back either side with funds and arms. Victory reunites the
// country under the winner; an exhausted stalemate can end in a lasting split.
// For the player, outbreak offers a choice of sides (government or rebels), and losing the
// civil war ends the game.
//
// Separatist regions follow the same idea: instead of breaking away without a fight, the
// government chooses to concede autonomy, let them go peacefully, or fight a war of
// secession.

const CIVIL = {
  SUPPRESS_MONTHS: 60,     // 5 years of reduced IG clout after a crushed uprising
  WIN_SUPPRESS_MONTHS: 72, // 6 years after winning a civil war
  PATRON_MONTHS: 36,       // foreign arms from Fund Rebels stay hot for 3 years
  UPRISING_COOLDOWN: 12,   // months before another uprising can fire in the same nation
  POST_WAR_COOLDOWN: 48,   // months after a civil war before another can break out
  BACK_WAIT: 12,           // months between foreign aid shipments from the same power
  BACK_MONEY: 0.006,       // share of backer's annual GDP sent as arms and funds
  SPLIT_MIN_MONTHS: 36,    // civil wars don't freeze into a lasting split too quickly
  SPLIT_EX_LIMIT: 62,      // higher exhaustion threshold before a civil war accepts partition
};

// Which interest group, movement and pop classes stand behind each revolutionary regime.
const REBEL_MAP = {
  communist:       { ig: 'workers',        movement: 'labor',       prefix: 'Revolutionary', classes: { workers: 2.2, laborers: 1.6, peasants: 0.35 } },
  councilRepublic: { ig: 'workers',        movement: 'labor',       prefix: 'Council',       classes: { workers: 2.4, laborers: 1.8, clerks: 0.8 } },
  democracy:       { ig: 'intelligentsia', movement: 'liberal',     prefix: 'Free',          classes: { clerks: 2.2, capitalists: 1.4, workers: 0.7, officials: 0.5 } },
  technocracy:     { ig: 'intelligentsia', movement: 'liberal',     prefix: 'Directorate',   classes: { officials: 2.2, clerks: 2.0, capitalists: 1.0 } },
  oligarchy:       { ig: 'business',       movement: 'liberal',     prefix: 'Merchant',      classes: { capitalists: 2.8, landowners: 1.8, clerks: 0.9 } },
  corporateState:  { ig: 'business',       movement: 'nationalist', prefix: 'Syndicate',     classes: { capitalists: 2.4, soldiers: 1.6, officials: 1.2 } },
  fascist:         { ig: 'military',       movement: 'nationalist', prefix: 'New',           classes: { soldiers: 2.4, officials: 1.2, landowners: 0.9, workers: 0.4, peasants: 0.3 } },
  theocracy:       { ig: 'clergy',         movement: 'clerical',    prefix: 'Sacred',        classes: { clergy: 3.5, peasants: 0.9, landowners: 0.5 } },
  constMonarchy:   { ig: 'business',       movement: 'monarchist',  prefix: 'Royalist',      classes: { landowners: 2.5, capitalists: 1.8, clergy: 1.0, peasants: 0.3 } },
  absMonarchy:     { ig: 'business',       movement: 'monarchist',  prefix: 'Royalist',      classes: { landowners: 3.0, clergy: 1.5, soldiers: 0.8 } },
  junta:           { ig: 'military',       movement: 'nationalist', prefix: 'Provisional',   classes: { soldiers: 3.0, officials: 1.2, landowners: 0.6 } },
};

// ------------------------------------------------------------------ helpers

function inCivilWar(game, id) {
  return (game.wars || []).some(w => w.civil && (w.civil.parent === id || w.civil.rebel === id));
}

function inSecessionWar(game, id) {
  return (game.wars || []).some(w => w.secession && (w.secession.parent === id || w.secession.rebels === id));
}

function civilWarOf(game, id) {
  return (game.wars || []).find(w => w.civil && (w.civil.parent === id || w.civil.rebel === id)) || null;
}

function activeRebelPatron(game, c) {
  const P = c && c.rebelPatron;
  if (!P || game.month - P.month > CIVIL.PATRON_MONTHS) return null;
  const by = game.countries[P.by];
  return by && by.alive && by.id !== c.id ? P : null;
}

function noteRebelPatron(game, target, backer) {
  if (!target || !backer || target.id === backer.id) return;
  target.rebelPatron = { by: backer.id, month: game.month, gov: backer.gov };
}

function parseHexRgb(hex) {
  const h = String(hex || '#884444').replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/(.)/g, '$1$1') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rebelRgb(baseRgb, govColor) {
  const g = parseHexRgb(govColor), b = baseRgb || [140, 120, 110];
  return [0, 1, 2].map(i => clamp(Math.round(b[i] * 0.45 + g[i] * 0.55), 24, 238));
}

const REBEL_PREFIX_RE = /^(Revolutionary|Council|Free|Directorate|Merchant|Syndicate|New|Sacred|Royalist|Provisional)\s+/i;

function rebelSideName(c, gov) {
  const info = REBEL_MAP[gov] || REBEL_MAP.democracy;
  const base = c.name.replace(REBEL_PREFIX_RE, '');
  return `${info.prefix} ${base}`;
}

function rebelSideAdj(c, gov) {
  const info = REBEL_MAP[gov] || REBEL_MAP.democracy;
  const base = (c.adj || adjectiveOf(c.name)).replace(REBEL_PREFIX_RE, '');
  return `${info.prefix} ${base}`;
}

// Clout penalty multiplier for a suppressed interest group (called by interestClout in laws.js).
function suppressedCloutFactor(c, f) {
  const m = c && c.igSuppressed && c.igSuppressed[f];
  return m > 0 ? 1 - 0.5 * Math.min(1, m / CIVIL.SUPPRESS_MONTHS) : 1;
}

// ------------------------------------------------------------------ uprising assessment

// Pick the interest group, movement, leader, demand and real forces behind an uprising.
function buildUprising(game, c, opts) {
  opts = opts || {};
  const patron = activeRebelPatron(game, c);
  let gov = opts.gov;
  if (!gov) {
    // A foreign patron nudges an unscripted crisis toward its own system.
    if (patron && patron.gov !== c.gov && game.rng.chance(0.4)) gov = patron.gov;
    else gov = pickRevolution(game, c).gov;
  }
  if (gov === c.gov) gov = GOV_ORDER.find(k => k !== c.gov) || 'democracy';
  const info = REBEL_MAP[gov] || REBEL_MAP.democracy;
  const ig = opts.ig || info.ig;
  const movKey = opts.movement || info.movement;
  const M = ensureMovements(c), m = M[movKey];

  // Who leads the rising: the movement's leader, the interest group's radical leader,
  // a prominent dissident, or a newly risen revolutionary figure.
  let leader = opts.leader || (m && m.leader) || null;
  if (!leader && c.igLeaders && c.igLeaders[ig] && (c.igLeaders[ig].stance === 'radical' || c.factions[ig] < 40)) {
    leader = c.igLeaders[ig];
  }
  if (!leader && (c.dissidents || []).length) {
    leader = c.dissidents.slice().sort((a, b) => (b.popularity || 0) - (a.popularity || 0))[0];
  }
  if (!leader) {
    leader = makeCharacter(game, c, { role: 'movement', ideo: GOVS[gov], faction: ig, skillBias: { cha: 2, mil: 1 }, loyalty: 5 });
    leader.movement = movKey;
  }

  // What negotiating concedes: the interest group's demanded law if one exists, else the movement's demand.
  const lawDem = typeof interestDemand === 'function' ? interestDemand(c, ig) : null;
  const movDef = MOVEMENTS[movKey];
  const movUnmet = movDef && !movDef.demand.met(c);
  let demand = null;
  if (lawDem) {
    demand = { kind: 'law', cat: lawDem.cat, opt: lawDem.opt, text: `Enact "${LAW_CATS[lawDem.cat].opts[lawDem.opt].name}"` };
  } else if (movUnmet) {
    demand = { kind: 'movement', key: movKey, text: demandText(c, movKey) };
  }

  const name = movDef ? movDef.name : `${FACTIONS[ig].name} Uprising`;
  const uprising = {
    cid: c.id, gov, ig, movKey, name, leader, leaderId: leader.id,
    patronId: patron ? patron.by : null,
    demand, source: opts.source || 'crisis',
  };
  uprising.split = planCivilSplit(game, c, uprising);
  uprising.forces = crushForces(game, c, uprising);
  return uprising;
}

// How strongly a province leans toward the rebels: class mix weighted by local unrest.
function provinceRebelScore(game, c, p, info, ig) {
  if (!p || !p.pops || p.pop <= 0) return 0;
  let classScore = 0;
  if (ig === 'minorities' && p.cult) {
    classScore = 1 - (p.cult[c.culture] || 0);
  } else {
    const cls = info.classes || {};
    for (const t in cls) classScore += (p.pops[t] || 0) * cls[t];
    classScore /= p.pop;
  }
  const unrestW = clamp(p.unrestRel == null ? 1 : p.unrestRel, 0.35, 3.0);
  const nonCore = p.core !== c.id ? 0.25 : 0;
  const griev = (p.grievance || 0) * 0.5;
  const cap = game.world.provinces[c.capital];
  const dist = cap ? Math.hypot(p.lx - cap.lx, p.ly - cap.ly) / Math.max(1, provinceSpacing(game)) : 1;
  const rim = 0.85 + Math.min(0.45, dist * 0.12);
  return (classScore + 0.12 + nonCore + griev) * unrestW * rim;
}

// Plan which provinces would rise in a civil war (read-only).
function planCivilSplit(game, c, uprising) {
  const provs = provincesOf(game, c.id);
  if (provs.length < 2) return { provIds: [], popShare: 0, defectedGenerals: [], armyShare: 0 };
  const info = REBEL_MAP[uprising.gov] || REBEL_MAP.democracy;
  const clout = typeof interestClout === 'function' ? interestClout(c) : {};
  const m = c.movements && c.movements[uprising.movKey];
  const igClout = clout[uprising.ig] || 0.15;
  const movSup = m ? m.support / 100 : 0.1;

  // Target share of provinces: driven by the rebels' real social weight and local anger.
  const targetFrac = clamp(0.30 + igClout * 0.45 + movSup * 0.5 + (uprising.patronId != null ? 0.08 : 0), 0.28, 0.55);
  const minProvs = provs.length >= 4 ? 2 : 1;
  const targetCount = clamp(Math.round(provs.length * targetFrac), minProvs, provs.length - 1);

  const scores = new Map();
  for (const p of provs) scores.set(p.id, provinceRebelScore(game, c, p, info, uprising.ig));

  // Rebel heartland: the non-capital province where their pops and unrest are strongest.
  const nonCap = provs.filter(p => p.id !== c.capital);
  nonCap.sort((a, b) => scores.get(b.id) - scores.get(a.id));
  const picked = [nonCap[0]];
  const pickedSet = new Set([nonCap[0].id]);

  // Grow a coherent rebel zone by favoring neighbors of provinces already in revolt.
  while (picked.length < targetCount) {
    let best = null, bv = -1;
    for (const p of nonCap) {
      if (pickedSet.has(p.id)) continue;
      const adj = p.neighbors.some(q => pickedSet.has(q));
      const v = scores.get(p.id) * (adj ? 2.2 : 0.75);
      if (v > bv) { bv = v; best = p; }
    }
    if (!best) break;
    picked.push(best);
    pickedSet.add(best.id);
  }

  const rebelPop = picked.reduce((s, p) => s + (p.pop || 0), 0);
  const popShare = c.pop > 0 ? rebelPop / c.pop : 0.35;

  // Officers split by loyalty and ideological affinity with the rebels.
  const gens = (c.generals || []).slice();
  const defected = [];
  for (const g of gens) {
    const closer = ideoDist(g.ideo, GOVS[uprising.gov]) + 0.15 < ideoDist(g.ideo, GOVS[c.gov]);
    if (g.loyalty < 45 || (g.loyalty < 60 && closer)) defected.push(g);
  }
  // Never leave the government completely without officers if it had multiple, unless military loyalty collapsed.
  if (defected.length >= gens.length && gens.length > 1 && c.factions.military > 20) {
    defected.sort((a, b) => a.loyalty - b.loyalty);
    defected.pop();
  }
  const genShare = gens.length ? defected.length / gens.length : 0;
  const milDisloyal = clamp((60 - c.factions.military) / 80, 0, 0.5);
  const armyShare = clamp(0.28 + genShare * 0.35 + popShare * 0.25 + milDisloyal * 0.2 + (uprising.patronId != null ? 0.08 : 0), 0.26, 0.72);

  return { provIds: picked.map(p => p.id), popShare, defectedGenerals: defected.map(g => g.id), armyShare };
}

// Compute the real forces deciding whether a crackdown succeeds or sparks a civil war.
function crushForces(game, c, uprising) {
  const gens = c.generals || [];
  const officerLoy = gens.length ? gens.reduce((s, g) => s + (g.loyalty || 50), 0) / gens.length : 50;
  const policeForce = clamp((c.policy.police || 0) / 5, 0, 1) * 100;
  const stateFooting = (c.stability + c.legitimacy) * 0.5;
  const stateForce = c.factions.military * 0.42 + officerLoy * 0.23 + policeForce * 0.20 + stateFooting * 0.15;

  const clout = typeof interestClout === 'function' ? interestClout(c) : {};
  const m = c.movements && c.movements[uprising.movKey];
  const movPower = m ? m.support * (0.55 + m.radicalism / 100) : 12;
  const popInArms = ((clout[uprising.ig] || 0.15) * 65) + (uprising.split ? uprising.split.popShare * 35 : 15);
  const patronArms = uprising.patronId != null ? 18 : 0;
  const warDrag = (c.warExhaustion || 0) * 0.25;
  const crisisHeat = clamp(40 - c.stability, 0, 40) * 0.55 + clamp(c.unrest - 25, 0, 60) * 0.35;
  const rebelForce = popInArms * 0.45 + movPower * 0.65 + patronArms + warDrag + crisisHeat;

  const chance = clamp(0.44 + (stateForce - rebelForce) / 95, 0.10, 0.82);
  return {
    chance,
    stateForce: Math.round(stateForce),
    rebelForce: Math.round(rebelForce),
    militaryLoyalty: Math.round(c.factions.military),
    officerLoyalty: Math.round(officerLoy),
    police: c.policy.police || 0,
    patronArms,
  };
}

// ------------------------------------------------------------------ triggering and resolving uprisings

function triggerUprising(game, c, opts) {
  if (!c || !c.alive) return null;
  if (inCivilWar(game, c.id)) return null;
  if (c.civilWarCooldown && game.month < c.civilWarCooldown) return null;
  if (game.pending.some(p => p.type === 'uprising' && p.cid === c.id)) return null;

  const uprising = buildUprising(game, c, opts);
  if (isPlayer(game, c)) {
    game.pending.push({
      type: 'uprising',
      cid: c.id,
      uprising,
      charId: uprising.leader ? uprising.leader.id : null,
    });
    return { pending: true, uprising };
  }
  const choice = aiChooseUprising(game, c, uprising);
  return resolveUprising(game, c, uprising, choice);
}

// AI governments decide how to meet an uprising by their politics and real odds (rule 6).
function aiChooseUprising(game, c, uprising) {
  const g = GOVS[c.gov], f = uprising.forces;
  const isFree = g.elections === 'free';
  const auth = repressionOf(c) >= 1.1 || c.ideo.auth > 0.25;

  // When crackdown odds are poor, most regimes step down rather than tear the country apart;
  // diehard authoritarians are more likely to gamble on force and ignite a civil war.
  if (f.chance < 0.38) {
    if (!auth && game.rng.chance(0.65)) return 'stepdown';
    if (auth && f.chance < 0.26 && game.rng.chance(0.55)) return 'stepdown';
    if (uprising.demand && isFree && game.rng.chance(0.5)) return 'negotiate';
    return game.rng.chance(auth ? 0.55 : 0.35) ? 'crush' : 'stepdown';
  }
  if (uprising.demand && isFree && game.rng.chance(0.38)) return 'negotiate';
  if (c.stability < 20 && !auth && game.rng.chance(0.45)) return 'stepdown';
  if (c.factions.military < 38 && game.rng.chance(0.45)) return 'stepdown';
  const crushW = auth ? 0.62 : (f.chance > 0.55 ? 0.42 : 0.28);
  if (game.rng.chance(crushW)) return 'crush';
  if (uprising.demand && game.rng.chance(0.35)) return 'negotiate';
  return 'stepdown';
}

function resolveUprising(game, c, uprising, choice) {
  if (!c || !c.alive) return { ok: false, msg: 'The nation has already fallen.' };
  const M = ensureMovements(c), m = M[uprising.movKey];
  const leader = uprising.leader;

  if (choice === 'stepdown') {
    if (m) { m.radicalism = 25; m.support *= 0.55; m.leader = null; m.streets = null; }
    c.rebelPatron = null;
    logNews(game, `Facing the ${uprising.name}, the government of ${c.name} steps down to avert civil war.`, 'gov', [c.id]);
    // The leader now governs: the interest group he led finds another (as when the rising is crushed or splits).
    if (leader && c.igLeaders && c.igLeaders[uprising.ig] === leader) c.igLeaders[uprising.ig] = makeIGLeader(game, c, uprising.ig);
    changeGovernment(game, c, uprising.gov, 'revolution', leader ? { leader } : {});
    return { ok: true, outcome: 'stepdown', msg: `The government steps down. The ${formalName(c)} is proclaimed.` };
  }

  if (choice === 'negotiate') {
    let what = 'makes concessions';
    if (uprising.demand && uprising.demand.kind === 'law') {
      const cat = uprising.demand.cat, opt = uprising.demand.opt;
      if (c.laws && c.laws[cat] !== opt) {
        enactLaw(game, c, cat, opt);
        what = `enacts "${LAW_CATS[cat].opts[opt].name}"`;
      }
    } else if (uprising.demand && uprising.demand.kind === 'movement') {
      enactDemand(game, c, uprising.demand.key);
      what = `meets the demand (${uprising.demand.text.toLowerCase()})`;
    }
    // Bring the uprising's leader into government.
    if (leader && leader !== c.leader) {
      if (m && m.leader === leader) m.leader = null;
      c.dissidents = (c.dissidents || []).filter(d => d !== leader);
      leader.role = 'minister';
      leader.loyalty = clamp(Math.max(leader.loyalty || 0, 48), 0, 100);
      leader.stance = 'moderate';
      leader.demagogue = false;
      const post = POST_KEYS.find(p => !c.cabinet[p]) || 'interior';
      installMinister(c, post, leader);
    }
    if (m) { m.radicalism = Math.max(10, m.radicalism - 35); m.support *= 0.65; m.streets = null; }
    c.factions[uprising.ig] = clamp((c.factions[uprising.ig] || 50) + 12, 0, 100);
    c.unrest *= 0.72;
    adjust(c, { legitimacy: -5 });
    c.civilWarCooldown = game.month + CIVIL.UPRISING_COOLDOWN;
    c.rebelPatron = null;
    logNews(game, `${c.name} negotiates with the ${uprising.name}: ${what}${leader ? `, and ${leader.name} enters the cabinet` : ''}.`, 'gov', [c.id]);
    return { ok: true, outcome: 'negotiated', msg: `We negotiate with the ${uprising.name}: ${what}. Civil war is averted.` };
  }

  // Choice === 'crush': test real state forces against real rebel strength.
  const forces = crushForces(game, c, uprising);
  if (game.rng.chance(forces.chance)) {
    // Crushed: leaders arrested/exiled, organization & clout crippled for years, martyrs & radicalism linger.
    if (leader) {
      if (m && m.leader === leader) m.leader = null;
      c.dissidents = (c.dissidents || []).filter(d => d !== leader);
      if (c.igLeaders && c.igLeaders[uprising.ig] === leader) {
        c.igLeaders[uprising.ig] = makeIGLeader(game, c, uprising.ig);
        c.igLeaders[uprising.ig].stance = 'moderate';
      }
      // The leader is held in prison by name (crackdown.js): to be released, or to die there a martyr.
      if (typeof jailCharacter === 'function' && leader !== c.leader) { for (const p of c.parties || []) if (p.leader === leader) p.leader = null; jailCharacter(game, c, leader, uprising.movKey && MOVEMENTS[uprising.movKey] ? uprising.movKey : 'liberal', c.capital); }
      if (typeof rememberDeed === 'function' && c.leader) {
        for (const ch of courtOf(c)) {
          if (ch.faction === uprising.ig && ch !== c.leader) rememberDeed(game, ch, 'crushed', c.leader, -22);
        }
      }
    }
    c.igSuppressed = c.igSuppressed || {};
    c.igSuppressed[uprising.ig] = CIVIL.SUPPRESS_MONTHS;
    if (m) {
      m.support *= 0.42;
      m.radicalism = clamp(Math.max(m.radicalism, 55) + 18, 0, 100);
      m.angry = (m.angry || 0) + 28;
      m.streets = null;
    }
    // Repression stores up grievance and martyrs rather than erasing them.
    if (GOVS[c.gov].party === 'single') {
      const martyr = makeOpposition(game, c, null);
      martyr.popularity = Math.max(martyr.popularity || 15, 30);
      (c.dissidents = c.dissidents || []).push(martyr);
    }
    c.factions[uprising.ig] = clamp((c.factions[uprising.ig] || 50) - 14, 0, 100);
    adjust(c, { military: 4, freedom: -8, intelligentsia: -6, legitimacy: -4 });
    c.unrest = clamp(c.unrest * 0.85, 0, 100);
    c.civilWarCooldown = game.month + 6;
    c.rebelPatron = null;
    logNews(game, `${c.name} crushes the ${uprising.name} uprising.${leader ? ` ${leader.name} is arrested, and the martyrs feed lasting radicalism.` : ''}`, 'gov', [c.id]);
    return { ok: true, outcome: 'crushed', msg: `The ${uprising.name} uprising is crushed. Their leaders are arrested and their clout is broken for years, but martyrs will not be forgotten.` };
  }

  // Crushing failed: if the country has at least 2 provinces, civil war erupts!
  const split = planCivilSplit(game, c, uprising);
  if (c.provinceCount >= 2 && split.provIds.length > 0 && split.provIds.length < c.provinceCount) {
    const war = startCivilWar(game, c, uprising, split);
    return { ok: true, outcome: 'civilwar', war, msg: `The crackdown fails! The ${war.name} erupts.` };
  }

  // A one-province state cannot split territorially: the rebels seize the capital.
  if (m) { m.radicalism = 25; m.support *= 0.55; m.leader = null; m.streets = null; }
  c.rebelPatron = null;
  logNews(game, `The crackdown in ${c.name} collapses and the ${uprising.name} seizes the capital!`, 'gov', [c.id]);
  if (leader && c.igLeaders && c.igLeaders[uprising.ig] === leader) c.igLeaders[uprising.ig] = makeIGLeader(game, c, uprising.ig);
  changeGovernment(game, c, uprising.gov, 'revolution', leader ? { leader } : {});
  return { ok: true, outcome: 'overthrown', msg: `The crackdown collapses! The ${uprising.name} seizes power.` };
}

// ------------------------------------------------------------------ spawning split nations & civil wars

// Seed a split nation's economy summary from its provinces so UI and movements read real numbers on tick 0.
function seedSplitEcon(game, N, parent, popShare) {
  const E = newCountryEcon(N);
  const PE = parent.econ;
  if (PE) {
    E.tech = PE.tech || N.tech;
    E.prices = Object.assign({}, PE.prices);
    E.pprod = Object.assign({}, PE.pprod);
    E.infraStock = PE.infraStock != null ? PE.infraStock : N.policy.infrastructure;
    E.tau = PE.tau != null ? PE.tau : 0.25;
    const ip = (PE.investPool || 0) * popShare, sp = (PE.statePool || 0) * popShare;
    E.investPool = ip; PE.investPool = Math.max(0, (PE.investPool || 0) - ip);
    E.statePool = sp; PE.statePool = Math.max(0, (PE.statePool || 0) - sp);
    // The infrastructure budget's line fund (infra.js) is split the same way; the share of homes on the mains and
    // running appliances (economy.js, wireHomes) is the nation's, so the new state's homes keep their wires.
    const lf = Math.max(0, PE.lineFund || 0) * popShare;
    E.lineFund = lf; PE.lineFund = Math.max(0, (PE.lineFund || 0) - lf);
    E.homeWired = PE.homeWired || 0; E.homeAppl = PE.homeAppl || 0;
    if (PE.stockpile) {
      E.stockpile = E.stockpile || {};
      for (const gk in PE.stockpile) {
        const amt = (PE.stockpile[gk] || 0) * popShare;
        if (amt > 0) { E.stockpile[gk] = amt; PE.stockpile[gk] = Math.max(0, PE.stockpile[gk] - amt); }
      }
    }
    // The arsenals and depots go with the land they stand on (arsenal.js).
    if (PE.arsenal) { E.arsenal = zeroArms(); for (const g of ARMS_GOODS) { E.arsenal[g] = PE.arsenal[g] * popShare; PE.arsenal[g] -= E.arsenal[g]; } }
    E.gdpM = Math.max(1, (PE.gdpM || 1) * popShare);
    E.prevGdpM = E.gdpM;
    E.gdpRealM = Math.max(1, (PE.gdpRealM || PE.gdpM || 1) * popShare);
    E.gdpAnnual = Math.max(0.01, (PE.gdpAnnual || parent.gdp || 0.01) * popShare);
    E.taxBase = (PE.taxBase || 0) * popShare;
    E.landBase = (PE.landBase || 0) * popShare; E.exciseBase = (PE.exciseBase || 0) * popShare;
    if (PE.taxByM) { E.taxByM = { lower: PE.taxByM.lower * popShare, middle: PE.taxByM.middle * popShare, upper: PE.taxByM.upper * popShare }; E.taxProgUsed = PE.taxProgUsed || 0; }
  }
  const provs = provincesOf(game, N.id);
  let pop = 0, solSum = 0, litSum = 0;
  for (const p of provs) {
    if (!p.pops) continue;
    for (const t of POP_KEYS) {
      const n = p.pops[t] || 0;
      E.popType[t] += n;
      E.solType[t] += (p.sol ? p.sol[t] || 35 : 35) * n;
      E.incType[t] += (p.inc ? p.inc[t] || 0 : 0) * n;
    }
    pop += p.pop;
    solSum += provinceSol(p) * p.pop;
    litSum += (p.lit || 0.2) * p.pop;
  }
  for (const t of POP_KEYS) {
    if (E.popType[t] > 0) { E.solType[t] /= E.popType[t]; E.incType[t] /= E.popType[t]; }
    else E.solType[t] = 35;
  }
  E.avgSol = pop > 0 ? solSum / pop : 35;
  E.literacy = pop > 0 ? litSum / pop : 0.2;
  const strata = { lower: [0, 0], middle: [0, 0], upper: [0, 0] };
  for (const t of POP_KEYS) { const st = POP_TYPES[t].strata; strata[st][0] += E.solType[t] * E.popType[t]; strata[st][1] += E.popType[t]; }
  for (const st in strata) E.strataSol[st] = strata[st][1] > 0 ? strata[st][0] / strata[st][1] : E.avgSol;
  N.econ = E;
  if (typeof ensureMoney === 'function') {
    ensureMoney(N);
    if (PE && isFinite(PE.pl)) {
      E.pl = PE.pl;
      if (isFinite(PE.wIdx)) E.wIdx = PE.wIdx;
      if (isFinite(PE.realWage)) E.realWage = PE.realWage;
      if (isFinite(PE.rate)) E.rate = PE.rate;
      if (isFinite(PE.money) && PE.money > 0) { E.money = PE.money * popShare; PE.money *= 1 - popShare; }
    }
  }
  if (typeof ensureCredit === 'function') {
    ensureCredit(N);
    if (PE) {
      if (isFinite(PE.credit) && PE.credit > 0) { E.credit = PE.credit * popShare; PE.credit *= 1 - popShare; }
      if (isFinite(PE.bankCap) && PE.bankCap > 0) { E.bankCap = PE.bankCap * popShare; PE.bankCap *= 1 - popShare; }
      if (isFinite(PE.trendY) && PE.trendY > 0) { E.trendY = PE.trendY * popShare; PE.trendY *= 1 - popShare; }
      if (isFinite(PE.creditTrend) && PE.creditTrend > 0) { E.creditTrend = PE.creditTrend * popShare; PE.creditTrend *= 1 - popShare; }
      if (isFinite(PE.conf)) E.conf = PE.conf;
    }
  }
  if (E.money == null) {
    const Y = Math.max(1, E.gdpRealM || E.gdpM || 1);
    E.money = Y * (E.pl || 1) * (typeof MONEY_MONTHS !== 'undefined' ? MONEY_MONTHS : 6);
  }
  if (E.reserves == null) E.reserves = Math.max(0.001, (N.gdp || 0.01) * 0.03);
  if (E.fx == null) E.fx = PE && isFinite(PE.fx) && PE.fx > 0 ? PE.fx : 1;
  if (E.fxNom == null) E.fxNom = PE && isFinite(PE.fxNom) && PE.fxNom > 0 ? PE.fxNom : 1;
  if (E.importSqueeze == null) E.importSqueeze = 0;
}

// Create a brand-new country entry from a subset of parent's provinces (civil war rebel or federal breakaway).
function spawnSplitNation(game, parent, provIds, opts) {
  opts = opts || {};
  const id = game.countries.length;
  const gov = opts.gov || parent.gov;
  const g = GOVS[gov];
  const name = opts.name || rebelSideName(parent, gov);
  const adj = opts.adj || rebelSideAdj(parent, gov);
  const rgb = opts.rgb || rebelRgb(parent.rgb, g.color);
  const color = rgbToHex(rgb);

  const N = {
    id, name, adj, color, rgb, capital: provIds[0], alive: true,
    gov, prevGov: parent.gov, monthsInRegime: 0,
    ideo: { econ: clamp(g.econ * 0.7 + parent.ideo.econ * 0.3, -1, 1), auth: clamp(g.auth * 0.7 + parent.ideo.auth * 0.3, -1, 1) },
    tech: parent.econ ? parent.econ.tech : parent.tech,
    gdpPerCap: parent.gdpPerCap || 0, growthAvg: parent.growthAvg || 0.001, lastGrowth: 0.001, econ: null,
    pop: 0, gdp: 0, tiles: 0, provinceCount: 0, treasury: 0, army: 0, budget: null,
    policy: defaultPolicy(gov),
    approval: 58, stability: 52, unrest: 14,
    freedom: g.freedom, corruption: g.corruption, legitimacy: 48,
    factions: {}, parties: [], rulingParty: null, leader: null, dynasty: null,
    nextElection: g.elections ? game.month + 18 : null,
    emergency: false, flags: {}, mods: [],
    relations: {}, allies: [], trade: [], warExhaustion: 0, warMomentum: 0,
    hist: { approval: [], stability: [], gdp: [] }, lastElection: null, termsWon: 0,
    overlord: null, subjectType: null, integration: null, liberty: 0,
    infamy: 0, revanchism: 0, wound: null, treaty: null, bled: 0,
    culture: opts.culture != null ? opts.culture : parent.culture,
    faith: opts.faith != null ? opts.faith : parent.faith,
    laws: presetLaws(gov, parent),
    research: { current: null, progress: 0, done: parent.research ? parent.research.done.slice() : [] },
    civilRebel: !!opts.civilRebel,
    civilParent: opts.civilRebel ? parent.id : null,
  };
  for (const f of FACTION_KEYS) N.factions[f] = clamp(50 + (g.base[f] ? 16 : -6), 15, 85);
  N.parties = makeParties(game, N);
  N.rulingParty = g.party === 'single' ? 'state' : topPollParty(N);
  if (opts.leader) {
    N.leader = opts.leader;
    N.leader.role = 'leader';
    N.leader.loyalty = 100;
  } else {
    N.leader = makeLeader(game, N);
  }
  if (gov === 'absMonarchy') N.dynasty = N.leader.last;

  // Move provinces to the new nation before recomputing economy and cores.
  const coreBackup = {};
  const provSet = new Set(provIds);
  let rebelPop = 0;
  const totalPop = Math.max(1, parent.pop);
  for (const pid of provIds) {
    const p = game.world.provinces[pid];
    if (!p || p.owner !== parent.id) continue;
    coreBackup[pid] = p.core;
    p.owner = id;
    p.occ = undefined;
    p.conquered = null;
    if (p.core === parent.id || opts.makeCore) p.core = id;
    rebelPop += p.pop || 0;
  }
  // Pick the most populous rebel province as its capital.
  const owned = provIds.map(pid => game.world.provinces[pid]).filter(p => p && p.owner === id);
  if (owned.length) N.capital = owned.slice().sort((a, b) => b.pop - a.pop)[0].id;
  // Ensure parent's capital is still owned by parent.
  if (provSet.has(parent.capital)) {
    const rem = provincesOf(game, parent.id);
    if (rem.length) parent.capital = rem.slice().sort((a, b) => b.pop - a.pop)[0].id;
  }

  if (parent.era) N.era = parent.era; // the era travels with the nation (eras.js)
  game.countries.push(N);
  const popShare = clamp(rebelPop / totalPop, 0.05, 0.85);
  seedSplitEcon(game, N, parent, popShare);
  // Conserve positive treasury; incumbent state retains sovereign debt so bondholders balance.
  if (parent.treasury > 0) {
    const cut = parent.treasury * popShare;
    N.treasury = cut;
    parent.treasury -= cut;
  } else {
    N.treasury = Math.max(0.01, (N.econ.gdpAnnual || 0.1) * 0.02);
  }

  // Transfer defecting generals before initCharacters tops up to 3.
  N.generals = [];
  if (opts.defectedGenerals && opts.defectedGenerals.length) {
    const defSet = new Set(opts.defectedGenerals);
    const moved = (parent.generals || []).filter(g => defSet.has(g.id));
    parent.generals = (parent.generals || []).filter(g => !defSet.has(g.id));
    for (const gen of moved) { gen.loyalty = 75; N.generals.push(gen); }
    while (parent.generals.length < 3) parent.generals.push(makeGeneral(game, parent));
  }

  refreshCores(game);
  refreshAll(game);
  initCharacters(game, N, { generals: true });
  ensureMovements(N);
  ensureLaws(N);
  // War footing so the new state can fight on the map.
  N.policy.military = Math.max(N.policy.military, 4.5);
  clampPolicy(N.policy);
  N.budget = projectBudget(N);
  parent.budget = projectBudget(parent);

  // Initialize diplomatic relations with all living nations.
  for (const o of game.countries) {
    if (!o.alive || o.id === N.id) continue;
    setRel(game, N.id, o.id, o.id === parent.id ? -100 : relationTarget(game, N, o));
  }
  game.mapDirty = true;
  return { nation: N, coreBackup, popShare };
}

function startCivilWar(game, c, uprising, split) {
  const M = ensureMovements(c), m = M[uprising.movKey];
  if (m) { m.streets = null; m.support *= 0.4; m.radicalism = 35; m.leader = null; }
  c.dissidents = (c.dissidents || []).filter(d => d !== uprising.leader);
  if (c.igLeaders && c.igLeaders[uprising.ig] === uprising.leader) {
    c.igLeaders[uprising.ig] = makeIGLeader(game, c, uprising.ig);
  }

  const origCapital = c.capital;
  const origName = c.name, origAdj = c.adj, origRgb = c.rgb.slice(), origColor = c.color;
  const { nation: rebel, coreBackup } = spawnSplitNation(game, c, split.provIds, {
    gov: uprising.gov,
    leader: uprising.leader,
    defectedGenerals: split.defectedGenerals,
    civilRebel: true,
  });

  // Split the existing army conservatively between government and rebels, and mobilize rebel volunteers.
  const baseArmy = Math.max(c.army, armyTarget(c) * 0.6);
  const rebelArmy = baseArmy * split.armyShare;
  const volunteers = rebel.pop * 0.003 * (0.6 + (m ? m.radicalism / 100 : 0.4));
  rebel.army = Math.max(rebelArmy + volunteers, armyTarget(rebel) * 0.85);
  rebel.mobilized = game.month + 1;
  c.army = Math.max(baseArmy - rebelArmy, armyTarget(c) * 0.35);

  const war = {
    id: game.nextWarId++,
    name: `${origAdj} Civil War`,
    a: [rebel.id], b: [c.id],
    start: game.month, exA: 0, exB: 0, gainsA: 0, gainsB: 0, offered: -99,
    startProv: { [rebel.id]: rebel.provinceCount, [c.id]: c.provinceCount },
    armyStart: { [rebel.id]: rebel.army, [c.id]: c.army },
    dead: {},
    civil: {
      parent: c.id, rebel: rebel.id,
      origName, origAdj, origRgb, origColor, origCapital,
      gov: uprising.gov, ig: uprising.ig, movKey: uprising.movKey,
      cores: coreBackup, backed: {},
    },
  };
  game.wars.push(war);
  game.stats.wars++;
  game.stats.civilWars = (game.stats.civilWars || 0) + 1;
  chronicle(game, 'civilWar', war.a.concat(war.b), 0.8, { war: war.id });

  // If a foreign patron was arming the rebels, they immediately back the rebel side.
  if (uprising.patronId != null) {
    const pat = game.countries[uprising.patronId];
    if (pat && pat.alive) {
      setRel(game, pat.id, rebel.id, Math.max(relation(game, pat.id, rebel.id), 45));
      backCivilWar(game, pat, rebel, true);
    }
  }
  c.rebelPatron = null;
  c.stability = Math.max(c.stability, 34);
  c.unrest *= 0.5;

  const defN = split.defectedGenerals.length;
  logNews(game, `CIVIL WAR in ${origName}! ${rebel.leader.name} proclaims the ${formalName(rebel)} across ${rebel.provinceCount} province${rebel.provinceCount > 1 ? 's' : ''}${defN ? `; ${defN} general${defN > 1 ? 's' : ''} defect to the rebels` : ''}.`, 'war', [c.id, rebel.id]);

  if (c.id === game.player) {
    game.pending.push({
      type: 'civilWarChoice',
      warId: war.id,
      govId: c.id,
      rebelId: rebel.id,
      defectedCount: defN,
      charId: rebel.leader ? rebel.leader.id : null,
    });
  }
  return war;
}

// Player chooses whether to stay with the government or lead the revolution.
function resolveCivilWarChoice(game, warId, side) {
  const war = (game.wars || []).find(w => w.id === warId && w.civil);
  if (!war) return { ok: false, msg: 'The civil war has already ended.' };
  const gov = game.countries[war.civil.parent], reb = game.countries[war.civil.rebel];
  if (side === 'rebel' && reb && reb.alive) {
    game.player = reb.id;
    war.civil.playerChose = 'rebel';
    return { ok: true, msg: `You take command of the ${formalName(reb)}. Win the war to reunite ${war.civil.origName}.` };
  }
  if (gov && gov.alive) {
    game.player = gov.id;
    war.civil.playerChose = 'gov';
    return { ok: true, msg: `You stand with the ${formalName(gov)}. Defeat the rebels to save the state.` };
  }
  return { ok: false, msg: 'That side has already fallen.' };
}

// ------------------------------------------------------------------ settling civil wars

// Recombine closed-loop pools, money and credit when a split nation reunites.
function mergeSplitEcon(W, L) {
  if (!W || !L || !W.econ || !L.econ) return;
  const WE = W.econ, LE = L.econ;
  const addPos = k => { if (isFinite(LE[k]) && LE[k] > 0) { WE[k] = (WE[k] || 0) + LE[k]; LE[k] = 0; } };
  for (const k of ['investPool', 'statePool', 'credit', 'bankCap', 'money', 'trendY', 'creditTrend']) addPos(k);
  // The defeated side's foreign currency (the nation's reserves and the state's own account, both in world money,
  // payments.js) passes to the winner, as its treasury does: it does not vanish with the losing government.
  for (const k of ['reserves', 'stateFx']) addPos(k);
  if (LE.stockpile) {
    WE.stockpile = WE.stockpile || {};
    for (const gk in LE.stockpile) {
      if (isFinite(LE.stockpile[gk]) && LE.stockpile[gk] > 0) { WE.stockpile[gk] = (WE.stockpile[gk] || 0) + LE.stockpile[gk]; LE.stockpile[gk] = 0; }
    }
  }
  // The beaten side's rifles, shells and guns pass to the winner (arsenal.js).
  mergeArsenal(W, L);
  if (isFinite(L.treasury) && L.treasury > 0) { W.treasury += L.treasury; L.treasury = 0; }
  if (typeof absorbTradeAccounts === 'function') absorbTradeAccounts(W, L);
}

// Decisive victory in a civil war: the winner reunites the whole country, and if the player lost it is game over.
function reuniteCivilWar(game, war, loserId) {
  if (!war || !war.civil || war.civilSettled) return;
  war.civilSettled = true;
  const C = war.civil;
  const winnerId = loserId === C.parent ? C.rebel : C.parent;
  const W = game.countries[winnerId], L = game.countries[loserId];
  const rebelsWon = winnerId === C.rebel;

  // Transfer all remaining provinces of the defeated side cleanly (no infamy, no conquest penalty).
  const toMove = game.world.provinces.filter(p => p.owner === loserId);
  for (const p of toMove) {
    p.owner = winnerId;
    p.occ = undefined;
    p.conquered = null;
  }
  mergeSplitEcon(W, L);
  if (typeof reconcileDebtHolders === 'function') reconcileDebtHolders(game, W);
  // Restore national cores for the original homeland; preserve any foreign cores.
  for (const p of game.world.provinces) {
    if (p.owner !== winnerId) continue;
    const origCore = C.cores && C.cores[p.id] !== undefined ? C.cores[p.id] : p.core;
    if (origCore === C.parent || origCore === C.rebel || p.core === C.rebel || p.core === C.parent) {
      p.core = winnerId;
    }
  }
  // Restore clean nation identity and historic capital.
  W.name = C.origName;
  W.adj = C.origAdj;
  W.civilRebel = false;
  W.civilParent = null;
  W.civilWarCooldown = game.month + CIVIL.POST_WAR_COOLDOWN;
  if (rebelsWon) {
    W.rgb = C.origRgb.slice();
    W.color = C.origColor;
    if (game.world.provinces[C.origCapital] && game.world.provinces[C.origCapital].owner === winnerId) {
      W.capital = C.origCapital;
    }
    game.stats.regimeChanges++;
    chronicle(game, 'regime', [W.id], 0.8, { how: 'civil war', to: W.gov });
    if (typeof ideaShock === 'function') ideaShock(game, W, W.gov);
  } else {
    W.igSuppressed = W.igSuppressed || {};
    W.igSuppressed[C.ig] = CIVIL.WIN_SUPPRESS_MONTHS;
    if (W.movements && W.movements[C.movKey]) {
      W.movements[C.movKey].support *= 0.35;
      W.movements[C.movKey].radicalism = Math.max(20, W.movements[C.movKey].radicalism - 25);
    }
  }
  adjust(W, { stability: 10, legitimacy: 8, unrest: -15 });

  // Cleanly eliminate the defeated side without firing the generic foreign-conquest gameover.
  L.alive = false;
  for (const p of game.world.provinces) if (p.occ === loserId) p.occ = undefined; // its armies are gone
  L.overlord = null; L.subjectType = null; L.integration = null;
  for (const s of game.countries) if (s.overlord === loserId) { s.overlord = null; s.subjectType = null; s.integration = null; }
  for (const w of game.wars) { w.a = w.a.filter(x => x !== loserId); w.b = w.b.filter(x => x !== loserId); }
  for (const o of game.countries) { o.allies = o.allies.filter(x => x !== loserId); o.trade = o.trade.filter(x => x !== loserId); }

  refreshCores(game);
  refreshAll(game);
  game.mapDirty = true;

  logNews(game, `${formalName(W)} wins the ${war.name} and reunites ${C.origName}!`, 'gov', [winnerId, loserId]);
  if (loserId === game.player) {
    game.pending.push({
      type: 'gameover',
      reason: `Your side has lost the ${war.name}. The ${formalName(W)} has reunited ${C.origName} and your reign is over.`,
    });
  } else if (winnerId === game.player) {
    notify(game, `Victory in the ${war.name}`, `The ${formalName(W)} has triumphed and reunited ${C.origName}.`);
  }
  endWar(game, war, 'victory');
}

// Called from endWar when a civil war ends in negotiated peace with both sides still alive: a lasting split.
function settleCivilWarPeace(game, war) {
  if (!war || !war.civil || war.civilSettled) return;
  war.civilSettled = true;
  const C = war.civil;
  const P = game.countries[C.parent], R = game.countries[C.rebel];
  if (!P || !R || !P.alive || !R.alive) return;
  R.civilRebel = false;
  R.civilParent = null;
  P.civilWarCooldown = game.month + CIVIL.POST_WAR_COOLDOWN;
  R.civilWarCooldown = game.month + CIVIL.POST_WAR_COOLDOWN;
  setRel(game, P.id, R.id, -80);
  logNews(game, `The ${war.name} ends in a lasting split: ${C.origName} is divided between the ${formalName(P)} and the ${formalName(R)}.`, 'gov', [P.id, R.id]);
  if (P.id === game.player || R.id === game.player) {
    notify(game, `${C.origName} Divided`, `Exhausted, both sides lay down arms. The ${formalName(P)} and the ${formalName(R)} emerge as separate, rival states.`);
  }
}

// ------------------------------------------------------------------ foreign backing in civil wars

function canBackCivilWar(game, backer, target) {
  if (!backer || !target || !backer.alive || !target.alive || backer.id === target.id) return 'hidden';
  const war = (game.wars || []).find(w => (w.civil || w.secession) && (w.a.includes(target.id) || w.b.includes(target.id)));
  if (!war) return 'hidden';
  if (war.a.includes(backer.id) || war.b.includes(backer.id)) return 'We are already fighting in this war.';
  if (backer.overlord != null) return 'Our overlord controls our foreign policy.';
  const meta = war.civil || war.secession;
  const prev = meta.backed && meta.backed[backer.id];
  if (prev && game.month - prev.month < CIVIL.BACK_WAIT) {
    const left = CIVIL.BACK_WAIT - (game.month - prev.month);
    return `We recently sent aid (${left} month${left > 1 ? 's' : ''} left).`;
  }
  return null;
}

// Send real funds and arms to one side of a civil war or war of secession.
function backCivilWar(game, backer, target, silent) {
  const war = (game.wars || []).find(w => (w.civil || w.secession) && (w.a.includes(target.id) || w.b.includes(target.id)));
  if (!war) return { ok: false, msg: 'They are not fighting a civil war.' };
  const side = war.a.includes(target.id) ? 'a' : 'b';
  const otherId = (side === 'a' ? war.b : war.a)[0];
  const other = otherId != null ? game.countries[otherId] : null;

  const money = Math.max(0.01, (backer.gdpNom || backer.gdp) * CIVIL.BACK_MONEY);
  if (typeof adjustTreasury === 'function') {
    adjustTreasury(game, backer, -money);
    adjustTreasury(game, target, money);
  } else {
    backer.treasury -= money;
    target.treasury += money;
  }
  // The arms are real: rifles, shells and guns out of the backer's own arsenal, worth as much again as the
  // funds, as far as a quarter of what it holds (arsenal.js). They arm the men that side has; they bring no men.
  const sent = sendArms(backer, target, money * 1e6 / ((backer.econ && backer.econ.pl) || 1));

  addRel(game, backer.id, target.id, 25);
  if (other && other.alive) addRel(game, backer.id, other.id, -35);

  const meta = war.civil || war.secession;
  meta.backed = meta.backed || {};
  meta.backed[backer.id] = { side, month: game.month };

  if (!silent) {
    logNews(game, `${backer.name} backs the ${formalName(target)} with arms and funds in the ${war.name}.`, 'war', [backer.id, target.id]);
    if (target.id === game.player) toastPlayer(game, `${backer.name} sends us arms and funds for the ${war.name}!`, 'good');
    else if (other && other.id === game.player) toastPlayer(game, `${backer.name} is arming ${target.name} against us!`, 'bad');
  }
  const amt = typeof fmtMoney === 'function' ? fmtMoney(money) : '$' + money.toFixed(2) + 'B';
  return { ok: true, msg: `We send arms and funds (${amt}) to the ${formalName(target)}.` };
}

// ------------------------------------------------------------------ separatist wars of secession

// Called from federal.js when a separatist region reaches revolt threshold.
function triggerSecession(game, c, r) {
  if (!c || !c.alive || !r || !r.provs || !r.provs.length) return null;
  if (r.provs.length >= c.provinceCount) return null;
  if (inCivilWar(game, c.id) || inSecessionWar(game, c.id)) return null;
  if (game.pending.some(p => p.type === 'secession' && p.cid === c.id && p.key === r.key)) return null;

  const name = regionName(game, c, r);
  const pop = r.provs.reduce((s, p) => s + (p.pop || 0), 0);
  const alreadyAuto = r.provs.every(p => p.designation === 'autonomous');
  const livingCore = r.core != null && game.countries[r.core] && game.countries[r.core].alive;
  const info = {
    cid: c.id, key: r.key, name, core: r.core, state: r.state,
    provIds: r.provs.map(p => p.id), provCount: r.provs.length, pop,
    alreadyAuto, livingCore,
  };
  if (isPlayer(game, c)) {
    game.pending.push({ type: 'secession', cid: c.id, key: r.key, info });
    return { pending: true, info };
  }
  const choice = aiChooseSecession(game, c, info);
  return resolveSecession(game, c, info, choice);
}

function aiChooseSecession(game, c, info) {
  const g = GOVS[c.gov];
  const isFree = g.elections === 'free';
  const auth = repressionOf(c) >= 1.1 || c.ideo.auth > 0.25;
  const tired = (c.warExhaustion || 0) > 45 || isAtWar(game, c.id);

  if (!info.alreadyAuto && (isFree || tired) && game.rng.chance(isFree ? 0.5 : 0.35)) return 'autonomy';
  if (tired && !auth && game.rng.chance(0.5)) return 'release';
  if (auth || game.rng.chance(0.65)) return 'fight';
  return info.alreadyAuto ? 'release' : 'autonomy';
}

function resolveSecession(game, c, info, choice) {
  if (!c || !c.alive) return { ok: false, msg: 'The nation has fallen.' };
  const provs = (info.provIds || []).map(id => game.world.provinces[id]).filter(p => p && p.owner === c.id && p.id !== c.capital);
  if (!provs.length || provs.length >= c.provinceCount) return { ok: false, msg: 'The separatist region is no longer held.' };
  const s = c.separatists && c.separatists[info.key];

  if (choice === 'autonomy') {
    for (const p of provs) p.designation = 'autonomous';
    if (s) { s.radicalism *= 0.45; s.support *= 0.72; }
    logNews(game, `${c.name} grants autonomy to ${info.name} to avert a war of secession.`, 'gov', [c.id]);
    return { ok: true, outcome: 'autonomy', msg: `${info.name} is granted autonomy. The secession crisis cools.` };
  }

  if (choice === 'release') {
    if (c.separatists) delete c.separatists[info.key];
    let born = null;
    if (info.core != null) {
      const N = game.countries[info.core];
      const res = releaseNation(game, c.id, info.core, { gov: N.alive ? N.gov : c.gov });
      if (!res.ok) return res;
      born = N;
    } else {
      const res = spawnSplitNation(game, c, provs.map(p => p.id), {
        name: info.name, adj: adjectiveOf(info.name), gov: c.gov, makeCore: true,
      });
      born = res.nation;
      born.army = armyTarget(born) * 0.5;
      logNews(game, `${c.name} lets ${info.name} depart peacefully as the ${formalName(born)}.`, 'gov', [c.id, born.id]);
    }
    setRel(game, c.id, born.id, Math.max(relation(game, c.id, born.id), 35));
    game.truces[truceKey(c.id, born.id)] = game.month + 60;
    adjust(c, { legitimacy: -4, stability: -4 });
    return { ok: true, outcome: 'released', msg: `${info.name} departs peacefully.` };
  }

  // Choice === 'fight': breakaway state rises and fights a War of Secession!
  if (c.separatists) delete c.separatists[info.key];
  let breakaway = null;
  let irredentist = false;
  if (info.core != null && game.countries[info.core].alive) {
    // Rejoins a living neighbor, sparking war between c and that neighbor.
    irredentist = true;
    breakaway = game.countries[info.core];
    for (const p of provs) { p.conquered = null; transferProvince(game, p.id, breakaway.id); p.conquered = null; }
  } else if (info.core != null) {
    // Revive the fallen core nation and fight it in a war of secession.
    const N = game.countries[info.core];
    const res = releaseNation(game, c.id, info.core, { gov: rngGov(game) });
    if (!res.ok) return res;
    breakaway = N;
    delete game.truces[truceKey(c.id, breakaway.id)];
  } else {
    // Federal state breaks away as a new nation.
    const res = spawnSplitNation(game, c, provs.map(p => p.id), {
      name: info.name, adj: adjectiveOf(info.name), gov: c.gov, makeCore: true,
    });
    breakaway = res.nation;
    breakaway.army = Math.max(armyTarget(breakaway) * 0.85, c.army * 0.22);
  }

  if (atWarWith(game, c.id, breakaway.id)) {
    return { ok: true, outcome: 'war', msg: `${info.name} rises up amid the war with ${breakaway.name}!` };
  }
  setRel(game, c.id, breakaway.id, -100);
  removeAlly(game, c.id, breakaway.id);
  removeTrade(game, c.id, breakaway.id);

  const war = {
    id: game.nextWarId++,
    name: `${info.name} War of Secession`,
    a: [breakaway.id], b: [c.id],
    start: game.month, exA: 0, exB: 0, gainsA: 0, gainsB: 0, offered: -99,
    startProv: { [breakaway.id]: breakaway.provinceCount, [c.id]: c.provinceCount },
    armyStart: { [breakaway.id]: breakaway.army, [c.id]: c.army },
    dead: {},
  };
  if (!irredentist) {
    war.secession = { parent: c.id, rebels: breakaway.id, key: info.key, name: info.name, backed: {} };
  }
  game.wars.push(war);
  game.stats.wars++;
  game.stats.secessionWars = (game.stats.secessionWars || 0) + 1;
  chronicle(game, 'secession', war.a.concat(war.b), 0.6, { war: war.id });
  adjust(c, { stability: -6 });
  game.mapDirty = true;

  logNews(game, `WAR OF SECESSION! ${info.name} breaks away from ${c.name}, and ${c.name} marches to keep the union.`, 'war', [c.id, breakaway.id]);
  return { ok: true, outcome: 'war', war, msg: `${info.name} declares independence! We go to war to keep the union.` };
}

// If the breakaway capitulates to its parent in a war of secession, the parent reclaims all breakaway provinces.
function reuniteSecession(game, war) {
  if (!war || !war.secession || war.secessionSettled) return;
  war.secessionSettled = true;
  const S = war.secession;
  const P = game.countries[S.parent], R = game.countries[S.rebels];
  if (!P || !R) return;
  for (const p of game.world.provinces) {
    if (p.owner !== S.rebels) continue;
    p.owner = S.parent;
    p.occ = undefined;
    p.conquered = { from: S.rebels, month: game.month };
  }
  mergeSplitEcon(P, R);
  if (typeof reconcileDebtHolders === 'function') reconcileDebtHolders(game, P);
  R.alive = false;
  for (const p of game.world.provinces) if (p.occ === S.rebels) p.occ = undefined; // its armies are gone
  R.overlord = null; R.subjectType = null; R.integration = null;
  for (const w of game.wars) { w.a = w.a.filter(x => x !== S.rebels); w.b = w.b.filter(x => x !== S.rebels); }
  for (const o of game.countries) { o.allies = o.allies.filter(x => x !== S.rebels); o.trade = o.trade.filter(x => x !== S.rebels); }
  P.separatists = P.separatists || {};
  P.separatists[S.key] = { support: 20, radicalism: 25, leaderId: null };
  adjust(P, { stability: 6, legitimacy: 4 });
  refreshCores(game);
  refreshAll(game);
  game.mapDirty = true;
  logNews(game, `${P.name} crushes the ${S.name} rebellion and restores the union.`, 'war', [S.parent, S.rebels]);
  if (S.parent === game.player) notify(game, 'The Union Holds', `The ${S.name} War of Secession is won and the rebellious provinces are back under our rule.`);
  endWar(game, war, 'victory');
}

// ------------------------------------------------------------------ monthly tick

function tickCivilWars(game) {
  const rng = game.rng;
  // Decay interest-group suppression and expired foreign rebel patrons.
  for (const c of game.countries) {
    if (!c.alive) continue;
    if (c.igSuppressed) {
      for (const f in c.igSuppressed) {
        c.igSuppressed[f] = countdown(c.igSuppressed[f]);
        if (c.igSuppressed[f] <= 0) delete c.igSuppressed[f];
      }
    }
    if (c.rebelPatron && game.month - c.rebelPatron.month > CIVIL.PATRON_MONTHS) c.rebelPatron = null;
  }

  // Foreign powers may back either side of an active civil war or war of secession.
  const civilWars = (game.wars || []).filter(w => (w.civil || w.secession) && w.a.length && w.b.length);
  if (!civilWars.length) return;
  const alive = game.countries.filter(c => c.alive && c.overlord == null && c.id !== game.player);
  for (const war of civilWars) {
    const a = game.countries[war.a[0]], b = game.countries[war.b[0]];
    if (!a || !b || !a.alive || !b.alive) continue;
    for (const o of alive) {
      if (o.stability < 40 || isAtWar(game, o.id)) continue;
      const debtR = Math.max(0, -o.treasury) / Math.max(0.01, o.gdpNom || o.gdp);
      if (debtR > 0.4) continue;
      if (canBackCivilWar(game, o, a) != null) continue; // checks both sides via same war cooldown
      const scoreSide = (side, opp) => {
        const dist = ideoDist(GOVS[o.gov], GOVS[side.gov]);
        const rel = relation(game, o.id, side.id), oppRel = relation(game, o.id, opp.id);
        const nb = getNeighbors(game, o.id).includes(side.id) || getNeighbors(game, o.id).includes(opp.id);
        const gp = typeof isGreatPower === 'function' && isGreatPower(game, o.id);
        return (1.2 - dist) * 1.4 + (rel - oppRel) / 80 + (nb ? 0.4 : 0) + (gp ? 0.35 : 0);
      };
      const sa = scoreSide(a, b), sb = scoreSide(b, a);
      const pick = sa > sb ? a : b, best = Math.max(sa, sb);
      if (best < 0.9 || Math.abs(sa - sb) < 0.35) continue;
      if (!rng.chance(perStepChance(0.025 * Math.min(2, best)))) continue;
      backCivilWar(game, o, pick, false);
      break; // at most one new backer per civil war each month
    }
  }
}
