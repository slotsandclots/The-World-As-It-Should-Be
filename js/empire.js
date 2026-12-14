'use strict';
// Empires: overlords and their subjects, integration and annexation, and
// releasing nations from conquered land.
//
// A subject has c.overlord (id), c.subjectType, c.liberty (0-100, its desire
// for independence), c.subjectSince, and optionally c.integration = { start }.

const SUBJECT_TYPES = {
  protectorate: {
    name: 'Protectorate', tribute: 0, joinsWars: false, base: 12, order: 0,
    desc: 'Under our protection: we defend them; they keep their own foreign policy and pay nothing.',
  },
  vassal: {
    name: 'Vassal', tribute: 0.1, joinsWars: true, base: 28, order: 1,
    desc: 'Pays 10% of its taxes as tribute, fights in our wars and cannot declare its own.',
  },
  puppet: {
    name: 'Puppet', tribute: 0.15, joinsWars: true, base: 34, order: 2,
    desc: 'Run by a government loyal to us: 15% tribute, our wars are its wars.',
  },
  colony: {
    name: 'Colony', tribute: 0.25, joinsWars: true, base: 42, order: 3,
    desc: 'Exploited for our benefit: 25% tribute, deep resentment, a liberation movement waiting to happen.',
  },
};
const SUBJECT_KEYS = Object.keys(SUBJECT_TYPES);
const INTEGRATION_TIME = 24;
// Subjects that fight their overlord's wars are held to an army the overlord
// allows: disarmament clauses (revanchism.js tickTreaty), the % of GDP they may
// spend on the military. A revanchist subject may tear them up, openly.
const SUBJECT_MIL_CAP = 3;

function subjectsOf(game, id) { return game.countries.filter(c => c.alive && c.overlord === id); }
function overlordOf(game, c) { return c.overlord != null ? game.countries[c.overlord] : null; }

function makeSubject(game, overlordId, subId, type, how) {
  const O = game.countries[overlordId], S = game.countries[subId];
  if (!S.alive || !O.alive || S.overlord != null) return;
  // A subject's own subjects pass to the new overlord.
  for (const x of subjectsOf(game, subId)) { x.overlord = overlordId; }
  S.overlord = overlordId;
  S.subjectType = type;
  S.subjectSince = game.month;
  S.liberty = how === 'war' ? 45 : 20;
  S.integration = null;
  S.allies = S.allies.filter(a => a === overlordId);
  for (const o of game.countries) if (o.id !== overlordId) o.allies = o.allies.filter(a => a !== subId);
  if (typeof pruneBlocMembers === 'function') pruneBlocMembers(game);
  setRel(game, overlordId, subId, Math.max(relation(game, overlordId, subId), how === 'war' ? 10 : 40));
  logNews(game, `${S.name} becomes a ${SUBJECT_TYPES[type].name.toLowerCase()} of ${O.name}.`, 'diplo', [overlordId, subId]);
  if (subId === game.player) notify(game, `We Are Now a ${SUBJECT_TYPES[type].name}`, `${formalName(S)} is now a ${SUBJECT_TYPES[type].name.toLowerCase()} of the ${formalName(O)}. ${SUBJECT_TYPES[type].desc} Our desire for independence will grow; when the moment is right, we can declare it.`, { charId: O.leader.id });
}

function freeSubject(game, subId, reason) {
  const S = game.countries[subId];
  const O = overlordOf(game, S);
  if (!O) return;
  const typeName = SUBJECT_TYPES[S.subjectType] ? SUBJECT_TYPES[S.subjectType].name.toLowerCase() : 'subject';
  S.overlord = null; S.subjectType = null; S.integration = null; S.liberty = 0;
  if (S.treaty && S.treaty.subject) S.treaty = null;
  logNews(game, `${S.name} is ${reason === 'war' ? 'independent after a war of liberation' : reason === 'released' ? 'granted independence' : 'independent'} from ${O.name}.`, 'diplo', [S.id, O.id]);
  if (S.id === game.player) notify(game, 'Independence!', `${formalName(S)} is free of the ${formalName(O)}.`);
  else if (O.id === game.player) toastPlayer(game, `${S.name} is no longer our ${typeName}.`, 'bad');
}

// Absorb a subject entirely. Peaceful integration avoids occupation and infamy.
function absorbSubject(game, subId, peaceful) {
  const S = game.countries[subId], O = overlordOf(game, S);
  if (!O) return;
  const provs = provincesOf(game, subId);
  for (const x of subjectsOf(game, subId)) x.overlord = O.id;
  S.overlord = null;
  for (const p of provs) {
    transferProvince(game, p.id, O.id);
    // Peacefully integrated land skips occupation and integrates in fifteen years.
    if (peaceful && p.conquered) p.conquered.month = game.month - 60;
  }
  if (!peaceful) addInfamy(game, O.id, 15);
  // The last province's transfer already ended the subject (eliminateCountry writes an annexation record):
  // one event, one record, weighed as the absorption it was rather than a conquest.
  const last = game.chronicle && game.chronicle[game.chronicle.length - 1];
  if (last && last.t === 'annexation' && last.m === game.month && last.a[0] === O.id && last.a[1] === subId) {
    last.x = peaceful ? 0.5 : 0.8; last.d = { subject: true, peaceful: !!peaceful };
  } else chronicle(game, 'annexation', [O.id, subId], peaceful ? 0.5 : 0.8, { subject: true, peaceful: !!peaceful });
  logNews(game, `${S.name} is ${peaceful ? 'integrated into' : 'annexed by'} ${O.name}.`, 'diplo', [O.id, subId]);
}

function libertyTarget(game, S) {
  const O = overlordOf(game, S);
  const T = SUBJECT_TYPES[S.subjectType];
  let t = T.base + T.tribute * 80;
  t += ideoDist(GOVS[S.gov], GOVS[O.gov]) * 15;
  const ratio = strength(S) / (strength(O) + 0.001);
  if (ratio > 0.4) t += (ratio - 0.4) * 50;
  t -= relation(game, S.id, O.id) / 4;
  if (S.subjectType === 'colony') t += Math.max(0, 35 - S.econ.strataSol.lower) * 0.5;
  if (S.integration) t += 15;
  t += (S.libertyMod || 0);
  return clamp(t, 0, 100);
}

function tickSubjects(game) {
  const rng = game.rng;
  for (const S of game.countries) {
    if (!S.alive || S.overlord == null) continue;
    const O = overlordOf(game, S);
    if (!O || !O.alive) { S.overlord = null; S.subjectType = null; if (S.treaty && S.treaty.subject) S.treaty = null; continue; }
    const T = SUBJECT_TYPES[S.subjectType];
    subjectTreaty(game, S, O, T);
    // Tribute.
    const tribute = Math.max(0, (S.budget ? S.budget.taxes : 0) * T.tribute);
    if (typeof adjustTreasury === 'function') {
      adjustTreasury(game, S, -tribute);
      adjustTreasury(game, O, tribute);
    } else {
      S.treasury -= tribute;
      O.treasury += tribute;
    }
    S.tributePaid = tribute;
    S.liberty += (libertyTarget(game, S) - S.liberty) * 0.04;
    S.libertyMod = (S.libertyMod || 0) * 0.97;
    // Integration in progress.
    if (S.integration) {
      if (S.liberty > 75) {
        S.integration = null;
        logNews(game, `${S.name} resists integration into ${O.name}.`, 'diplo', [S.id, O.id]);
        if (O.id === game.player) notify(game, 'Integration Fails', `${formalName(S)} has grown too restless to be integrated. Their desire for independence has soared.`);
      } else if (game.month - S.integration.start >= INTEGRATION_TIME) {
        absorbSubject(game, S.id, true);
        continue;
      }
    }
    // Independence wars.
    if (S.id !== game.player && S.liberty > 72 && !isAtWar(game, S.id) && !isAtWar(game, O.id) && rng.chance(0.04)) {
      const odds = independenceOdds(game, S);
      if (odds.mine > odds.need) declareIndependence(game, S.id, odds.supporters);
    }
    // AI overlords integrate loyal, long-held subjects.
    // They pay as the player does (the Integrate action: governors, courts and schools, and its wait after a failure).
    if (O.id !== game.player && !S.integration && S.liberty < 40 && game.month - S.subjectSince > 120 && rng.chance(0.006)
      && performAction(game, O, EMPIRE_ACTIONS, 'integrate', S, { scope: 'empire' }).ok) {
      logNews(game, `${O.name} begins integrating ${S.name}.`, 'diplo', [O.id, S.id]);
      if (S.id === game.player) notify(game, 'Our Overlord Moves to Absorb Us', `${formalName(O)} has begun integrating us. In ${INTEGRATION_TIME} months we will cease to exist, unless our desire for independence rises above 75 or we break free first.`);
    }
  }
}

// The disarmament clauses of subjection: imposed while the subject fights our
// wars, kept running (and kept on record once broken) until it is free.
function subjectTreaty(game, S, O, T) {
  const t = S.treaty;
  if (!T.joinsWars) { if (t && t.subject) S.treaty = null; return; }
  if (!t || (t.until <= game.month && !t.subject)) S.treaty = { until: game.month + 12, milCap: SUBJECT_MIL_CAP, by: [O.id], since: game.month, subject: true };
  else if (t.subject) { t.until = game.month + 12; t.by = [O.id]; }
}

// Could this subject win a war of independence? Its own strength and that of
// the overlord's enemies who might join, against half the overlord's.
function independenceOdds(game, S) {
  const O = overlordOf(game, S);
  if (!O) return { mine: 0, need: Infinity, supporters: [] };
  const supporters = game.countries.filter(x => x.alive && x.id !== S.id && x.id !== O.id && x.overlord == null && relation(game, x.id, O.id) < -40);
  const mine = strength(S) + supporters.reduce((s, x) => s + strength(x) * 0.6, 0);
  return { mine, need: strength(O) * 0.5, supporters };
}

function declareIndependence(game, subId, supporters) {
  const S = game.countries[subId], O = overlordOf(game, S);
  if (!O) return null;
  S.integration = null;
  const war = declareWar(game, subId, O.id, { coalition: true });
  war.independence = true;
  war.name = `${S.adj} War of Independence`;
  for (const x of supporters || []) if (game.rng.chance(0.5)) joinWar(game, war, x.id, 'a');
  if (O.id === game.player) notify(game, 'A War of Independence!', `${formalName(S)} has declared its independence and taken up arms against us.`, { charId: S.leader.id });
  return war;
}

// Called by endWar: settle an independence war.
function settleIndependence(game, war) {
  const S = game.countries[war.a[0] !== undefined ? war.a[0] : -1];
  if (!S || !S.alive || S.overlord == null) return;
  if (war.gainsA >= war.gainsB || war.exB > war.exA + 20) freeSubject(game, S.id, 'war');
  else { S.liberty = 30; logNews(game, `${S.name}'s bid for independence fails.`, 'diplo', [S.id]); }
}

// ------------------------------------------------------------------ releasing nations

// Land we hold whose core belongs to someone else, grouped by that core owner.
function releasableGroups(game, c) {
  const groups = {};
  for (const p of game.world.provinces) {
    if (p.owner !== c.id || p.core === undefined || p.core < 0 || p.core === c.id || p.id === c.capital) continue;
    (groups[p.core] = groups[p.core] || []).push(p);
  }
  return Object.entries(groups).map(([core, provs]) => ({ core: +core, provs, owner: game.countries[+core] }));
}

// Revive a fallen nation (or hand land back to a living one).
function releaseNation(game, fromId, coreId, opts) {
  opts = opts || {};
  const F = game.countries[fromId], N = game.countries[coreId];
  const provs = game.world.provinces.filter(p => p.owner === fromId && p.core === coreId && p.id !== F.capital);
  if (!provs.length) return { ok: false, msg: 'There is no land to release.' };
  const reviving = !N.alive;
  if (reviving) resetNation(game, N, opts.gov || F.gov, F);
  const unborn = reviving && N.unborn, moved = provs.reduce((s, p) => s + (p.pop || 0), 0), share = clamp(moved / Math.max(1, F.pop || moved), 0.01, 0.95);
  for (const p of provs) { p.conquered = null; transferProvince(game, p.id, coreId); p.conquered = null; }
  N.capital = provs.slice().sort((a, b) => b.pop - a.pop)[0].id;
  // A people's state that never existed (colonize.js, a state in waiting) has no economy yet: it is seeded from
  // its provinces and its share of the old owner's, as a state born in a civil war is (civilwar.js).
  if (unborn && typeof seedSplitEcon === 'function') seedSplitEcon(game, N, F, share);
  if (reviving) { refreshAll(game); finishNation(game, N, F); }
  setRel(game, fromId, coreId, Math.max(relation(game, fromId, coreId), 40));
  F.infamy = Math.max(0, (F.infamy || 0) - provs.length * 2);
  if (opts.subject && reviving) makeSubject(game, fromId, coreId, opts.subject, 'released');
  logNews(game, reviving ? `${F.name} restores the ${formalName(N)}.` : `${F.name} returns ${provs.length} province${provs.length > 1 ? 's' : ''} to ${N.name}.`, 'diplo', [fromId, coreId]);
  game.mapDirty = true;
  return { ok: true, msg: reviving ? `The ${formalName(N)} is reborn${opts.subject ? ` as our ${SUBJECT_TYPES[opts.subject].name.toLowerCase()}` : ''}.` : `${provs.length} province${provs.length > 1 ? 's' : ''} returned to ${N.name}.` };
}

// Bring a dead nation back to life with a fresh government and cast.
function resetNation(game, N, gov, patron) {
  N.alive = true;
  N.gov = gov;
  N.prevGov = null;
  N.monthsInRegime = 0;
  N.allies = []; N.trade = []; N.mods = []; N.flags = {};
  // Nor the old state's embargoes, its own or those on it (the month drops them for the dead, tickEmbargoes, but a
  // state annexed and restored before the month turns would keep them). Its partners already dropped its trade
  // agreements and alliances when it died (eliminateCountry).
  if (game.embargoes) game.embargoes = game.embargoes.filter(e => e.by !== N.id && e.on !== N.id);
  N.infamy = 0; N.warExhaustion = 0; N.warMomentum = 0; N.emergency = false;
  N.overlord = null; N.subjectType = null; N.integration = null; N.liberty = 0;
  N.policy = defaultPolicy(gov);
  N.stability = 50; N.approval = 55; N.unrest = 15; N.legitimacy = 45;
  N.freedom = GOVS[gov].freedom; N.corruption = GOVS[gov].corruption;
  N.parties = makeParties(game, N);
  N.rulingParty = topPollParty(N);
  N.leader = makeLeader(game, N);
  N.cabinet = {}; N.generals = []; N.dissidents = []; N.heir = null; N.monarch = null;
  N.movements = null;
  N.wound = null; N.revanchism = 0; N.treaty = null; N.figures = null; N.bled = 0; N.extDebt = null; N.extDefaulted = null; N.tradeCredit = null;
  // Nothing of the dead state's own undertakings carries over (as changeGovernment clears them): its plan, a change
  // of the state or a removal under way and their waits, its regency, reform, promise and the crown's standing,
  // and its border stance toward refugees (regimes.js, regimebid.js, removal.js, houses.js, refugees.js).
  N.fyp = null; N.fypResult = null; N.regimeBid = null; N.lastRegimeTry = null; N.removalAt = null; N.reform = null;
  // Nor its budget: a bill put before the old state fell, its draft and votes (budgetbill.js), and the contracts its
  // ministers signed, the premiums they carry and the bribes on record (contracts.js).
  N.budgetBill = null; N.budgetDraft = null; N.budgetLaw = null; N.budgetLostVote = null; N.budgetFailed = null; N.ctrDeals = null; N.bribes = null;
  if (N.econ) { N.econ.graft = null; N.econ.graftPot = null; N.econ.ctrBuy = null; }
  N.regency = null; N.coupProofMonths = 0; N.juntaPromise = gov === 'junta' ? 72 : null; N.crownPop = gov === 'constMonarchy' ? 60 : null;
  delete N.refugeeStance; delete N.refugeeStanceUntil; delete N.refugeeStancePrev; delete N.refHome;
  // A reborn nation starts its payments afresh: reserves are re-seeded from its new economy (payments.js).
  if (N.econ) { N.econ.reserves = null; N.econ.avgBill = null; N.econ.fx = 1; N.econ.fxNom = 1; N.econ.importSqueeze = 0; N.econ.payCrisis = null; N.econ.parity = null; N.econ.attack = null; N.econ.defended = null; N.econ.fxCrisis = 0; N.econ.fxHist = null; N.econ.goldFlow = 0; N.econ.bankAbroad = 0; N.econ.stateFx = 0; N.econ.sqAvg = 0; N.econ.importWant = 0; N.econ.exportEarn = null; N.econ.tcPlan = null; N.econ.tcBankShare = null; N.econ.tcBank = 0; N.econ.tcUnpaidSince = null; N.econ.tcDefaulted = null; }
  if (N.econ && patron.econ) N.econ.tech = Math.max(N.econ.tech, patron.econ.tech * 0.85);
  N.research = N.research || { current: null, progress: 0, done: [] };
}

function finishNation(game, N, patron) {
  recomputeCountry(game, N);
  N.army = armyTarget(N) * 0.5;
  N.treasury = N.gdp * 0.05;
  if (N.econ) {
    if (typeof ensureMoney === 'function') {
      ensureMoney(N);
      if (N.econ.money == null) N.econ.money = Math.max(1, N.econ.gdpRealM || N.econ.gdpM || 1) * (N.econ.pl || 1) * (typeof MONEY_MONTHS !== 'undefined' ? MONEY_MONTHS : 6);
    }
    if (typeof ensureCredit === 'function') ensureCredit(N);
    if (N.econ.reserves == null) N.econ.reserves = Math.max(0.001, (N.gdp || 0.01) * 0.03);
    if (N.econ.fx == null) N.econ.fx = 1;
    if (N.econ.fxNom == null) N.econ.fxNom = 1;
    if (N.econ.importSqueeze == null) N.econ.importSqueeze = 0;
  }
  initCharacters(game, N);
  ensureMovements(N);
  for (const o of game.countries) if (o.alive && o.id !== N.id) setRel(game, N.id, o.id, relationTarget(game, N, o));
  game.truces[truceKey(N.id, patron.id)] = game.month + 60;
}

// ------------------------------------------------------------------ diplomacy

const EMPIRE_ACTIONS = registerActionTable('empire', [
  {
    id: 'offerProtection', name: 'Offer Protection', money: 0.001, wait: (game, c) => mandateWait(game, c, 12), targetKey: t => t && t.id,
    desc: 'Make them our protectorate: we defend them, they look to us (0.1% of GDP for envoys and a guarantee). Needs to be much weaker than us, and on decent terms. A refusal sours relations; every 12 months per nation.',
    check: (game, c, t) => {
      if (t.overlord != null || c.overlord != null || subjectsOf(game, t.id).length || atWarWith(game, c.id, t.id)) return 'hidden';
      if (strength(c) < strength(t) * 2) return 'They must be less than half our strength.';
      if (relation(game, c.id, t.id) < 0) return 'Relations must be at least 0.';
      return null;
    },
    run(game, c, t) {
      const p = clamp(0.15 + (threatLevel(game, t) - 1) * 0.3 + relation(game, c.id, t.id) / 150, 0.05, 0.9);
      if (!game.rng.chance(p)) { addRel(game, c.id, t.id, -5); return `${t.name} prefers to stand alone.`; }
      makeSubject(game, c.id, t.id, 'protectorate', 'diplomacy');
      return `${t.name} accepts our protection.`;
    },
  },
  {
    id: 'demandVassalage', name: 'Demand Vassalage', wait: (game, c) => mandateWait(game, c, 24), targetKey: t => t && t.id,
    desc: 'An ultimatum: submit or face us. Only works on far weaker nations. Submission costs infamy (+5); refusal costs relations (−30) and infamy (+3). Every 24 months per nation.',
    check: (game, c, t) => {
      if (t.overlord != null || c.overlord != null || subjectsOf(game, t.id).length || atWarWith(game, c.id, t.id)) return 'hidden';
      if (strength(c) < strength(t) * 4) return 'They must be less than a quarter of our strength.';
      return null;
    },
    run(game, c, t) {
      const ratio = strength(c) / (strength(t) + 0.001);
      const p = clamp((ratio - 4) * 0.05 + (relation(game, c.id, t.id) + 50) / 300 - (t.allies.length ? 0.2 : 0), 0.03, 0.6);
      if (!game.rng.chance(p)) { addRel(game, c.id, t.id, -30); addInfamy(game, c.id, 3); return `${t.name} defies our ultimatum.`; }
      makeSubject(game, c.id, t.id, 'vassal', 'diplomacy');
      addInfamy(game, c.id, 5);
      return `${t.name} submits and becomes our vassal.`;
    },
  },
  {
    id: 'tighten', name: 'Tighten Control', wait: (game, c) => mandateWait(game, c, 12), targetKey: t => t && t.id,
    desc: 'Move them one step down: protectorate → vassal → puppet → colony. More tribute, but their desire for independence rises (+15) and they resent it (−10 relations). Every 12 months per subject.',
    check: (game, c, t) => (t.overlord !== c.id ? 'hidden' : t.subjectType === 'colony' ? 'Already a colony.' : null),
    run(game, c, t) { t.subjectType = SUBJECT_KEYS[SUBJECT_TYPES[t.subjectType].order + 1]; t.liberty = clamp(t.liberty + 15, 0, 100); addRel(game, c.id, t.id, -10); return `${t.name} is now our ${SUBJECT_TYPES[t.subjectType].name.toLowerCase()}.`; },
  },
  {
    id: 'loosen', name: 'Grant Autonomy', wait: (game, c) => mandateWait(game, c, 12), targetKey: t => t && t.id,
    desc: 'Move them one step up: colony → puppet → vassal → protectorate. Less tribute (and fewer of their soldiers in our wars), less resentment. Every 12 months per subject.',
    check: (game, c, t) => (t.overlord !== c.id ? 'hidden' : t.subjectType === 'protectorate' ? 'Already a protectorate.' : null),
    run(game, c, t) { t.subjectType = SUBJECT_KEYS[SUBJECT_TYPES[t.subjectType].order - 1]; t.liberty = clamp(t.liberty - 15, 0, 100); return `${t.name} is now our ${SUBJECT_TYPES[t.subjectType].name.toLowerCase()}.`; },
  },
  {
    id: 'investSubject', name: 'Invest in Them', money: 0.004, wait: (game, c) => mandateWait(game, c, 12), targetKey: t => t && t.id,
    desc: 'Development aid (0.4% of our GDP goes to their treasury): their desire for independence falls and relations improve. Every 12 months per subject.',
    check: (game, c, t) => (t.overlord !== c.id ? 'hidden' : null),
    run(game, c, t) {
      const aid = (c.gdpNom || c.gdp) * 0.004;
      if (typeof adjustTreasury === 'function') adjustTreasury(game, t, aid);
      else t.treasury += aid;
      t.libertyMod = (t.libertyMod || 0) - 15; addRel(game, c.id, t.id, 8); return `Roads, schools and favors flow to ${t.name}.`;
    },
  },
  {
    id: 'integrate', name: 'Integrate', money: 0.003, wait: (game, c) => mandateWait(game, c, 24), targetKey: t => t && t.id,
    desc: `Peacefully absorb them over ${INTEGRATION_TIME} months (0.3% of GDP for governors, courts and schools). Needs five years as our subject and liberty desire below 50; fails if it rises above 75. After a failure, 24 months before trying again.`,
    check: (game, c, t) => {
      if (t.overlord !== c.id) return 'hidden';
      if (t.integration) return `Integration in progress: ${INTEGRATION_TIME - (game.month - t.integration.start)} months left.`;
      if (game.month - t.subjectSince < 60) return `They must be our subject for five years (${Math.ceil((60 - (game.month - t.subjectSince)) / 12)} more).`;
      if (t.liberty >= 50) return 'Their desire for independence is too high.';
      return null;
    },
    run(game, c, t) { t.integration = { start: game.month }; return `Integration of ${t.name} begins. It will take ${INTEGRATION_TIME} months.`; },
  },
  {
    id: 'annexSubject', name: 'Annex Outright', wait: (game, c) => mandateWait(game, c, 36), targetKey: () => null,
    desc: 'Absorb them now, by force of decree. Their land is occupied and restless, the world takes note (+15 infamy), and our other subjects fear they are next (independence desire +10, relations −10). Once in 36 months.',
    check: (game, c, t) => (t.overlord !== c.id ? 'hidden' : null),
    run(game, c, t) {
      absorbSubject(game, t.id, false);
      const others = subjectsOf(game, c.id);
      for (const s of others) { s.liberty = clamp(s.liberty + 10, 0, 100); addRel(game, c.id, s.id, -10); }
      return `${t.name} is annexed.${others.length ? ` Our other subjects (${others.map(s => s.name).join(', ')}) wonder whether they are next.` : ''}`;
    },
  },
  {
    id: 'releaseSubject', name: 'Grant Independence', targetKey: t => t && t.id, desc: 'Set them free. They will remember it kindly.',
    check: (game, c, t) => (t.overlord !== c.id ? 'hidden' : null),
    run(game, c, t) { freeSubject(game, t.id, 'released'); addRel(game, c.id, t.id, 30); return `${t.name} is free.`; },
  },
  {
    id: 'declareIndependence', name: 'Declare Independence', wait: (game, c) => mandateWait(game, c, 24), targetKey: t => t && t.id,
    desc: 'Break free of our overlord by force: a war of independence. Nations that hate them may come to our aid. Every 24 months.',
    check: (game, c, t) => (c.overlord !== t.id ? 'hidden' : isAtWar(game, c.id) ? 'Not while we are already at war.' : null),
    run(game, c, t) {
      const supporters = game.countries.filter(x => x.alive && x.id !== c.id && x.id !== t.id && x.overlord == null && relation(game, x.id, t.id) < -40);
      declareIndependence(game, c.id, supporters);
      return `We declare our independence from the ${formalName(t)}!`;
    },
  },
]);

// AI: strong nations take threatened weak neighbors under their wing.
function aiEmpire(game) {
  const rng = game.rng;
  for (const c of game.countries) {
    if (!c.alive || c.id === game.player || c.overlord != null || !rng.chance(0.02)) continue;
    for (const n of getNeighbors(game, c.id)) {
      const t = game.countries[n];
      if (t.overlord != null || t.id === game.player || subjectsOf(game, t.id).length || atWarWith(game, c.id, t.id)) continue;
      if (strength(c) < strength(t) * 2.5 || relation(game, c.id, t.id) < 15 || threatLevel(game, t) < 1.4) continue;
      if (rng.chance(0.08)) { makeSubject(game, c.id, t.id, 'protectorate', 'diplomacy'); break; }
    }
  }
  aiRunSubjects(game);
}

// AI overlords run their subjects by the player's rules: the same actions, costs and waits (EMPIRE_ACTIONS).
// A restless subject gets aid, or a looser leash when aid is not enough; a docile, much weaker one under an
// aggressive or authoritarian overlord is squeezed harder. Integration is in tickSubjects; outright annexation
// stays with peace terms.
const AI_SUBJECT = { CONSIDER: 0.05, RESTLESS: 60, LOOSEN: 70, DOCILE: 25, TIGHTEN: 0.3 };

function aiSubjectChoice(game, O, S) {
  const can = id => !checkAction(game, O, actionEntry(EMPIRE_ACTIONS, id), S, { scope: 'empire' });
  const odds = independenceOdds(game, S);
  const danger = odds.mine > odds.need * 0.8;
  if (S.liberty > AI_SUBJECT.RESTLESS || danger) {
    if (can('investSubject') && O.treasury > 0) return 'investSubject';
    if (S.liberty > AI_SUBJECT.LOOSEN && can('loosen')) return 'loosen';
    return null;
  }
  const hard = GOVS[O.gov].aggression >= 0.18 || (O.ideo && O.ideo.auth > 0.3);
  if (hard && S.liberty < AI_SUBJECT.DOCILE && strength(S) < strength(O) * 0.3 && can('tighten') && game.rng.chance(AI_SUBJECT.TIGHTEN)) return 'tighten';
  return null;
}

function aiRunSubjects(game) {
  for (const S of game.countries) {
    if (!S.alive || S.overlord == null || S.overlord === game.player || S.integration) continue;
    const O = game.countries[S.overlord];
    if (!O || !O.alive || !game.rng.chance(AI_SUBJECT.CONSIDER)) continue;
    const id = aiSubjectChoice(game, O, S);
    if (!id) continue;
    const r = performAction(game, O, EMPIRE_ACTIONS, id, S, { scope: 'empire' });
    if (!r.ok) continue;
    const what = id === 'investSubject' ? `pours aid into ${S.name} to calm its wish for independence`
      : id === 'loosen' ? `loosens its grip on ${S.name}, now its ${SUBJECT_TYPES[S.subjectType].name.toLowerCase()}`
        : `tightens its grip on ${S.name}, now its ${SUBJECT_TYPES[S.subjectType].name.toLowerCase()}`;
    logNews(game, `${O.name} ${what}.`, 'diplo', [O.id, S.id]);
    if (S.id === game.player) toastPlayer(game, `${O.name} ${what}.`, id === 'tighten' ? 'bad' : 'info');
  }
}

function empireActionList(game, c, t) {
  return listActions(game, c, EMPIRE_ACTIONS, t, { scope: 'empire' });
}

function performEmpire(game, id, targetId) {
  return performAction(game, game.countries[game.player], EMPIRE_ACTIONS, id, game.countries[targetId], { scope: 'empire' });
}
