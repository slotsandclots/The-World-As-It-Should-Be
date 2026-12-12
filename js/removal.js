'use strict';
// Populations in motion, step 4: deportation, expulsion and massacre.
//
// A state can move, drive out or kill a people inside its borders. These are the heaviest tools in the
// game and none is free. Each acts on one people (a culture) in one province of ours, and only a
// government whose laws give it the means can use them:
//  - deportation needs restricted or persecuting citizenship and a police that does not answer to the
//    courts; it moves the people to a far province of ours, at a cost to the treasury and with many dead
//    on the road;
//  - expulsion needs a persecuting citizenship law; the people are driven across the nearest border as
//    refugees (refugees.js), and their kin state remembers;
//  - massacre needs persecution, a secret police and no free elections; it kills outright.
// Every one of them breeds a lasting grievance among the minorities, angers the kin state (the nation
// whose people they are), raises our infamy in the world, and costs legitimacy; the massacre most of all,
// with a scar on legitimacy that fades only over decades, and its leader named in the record.
// AI governments use them rarely, by the same rules, driven by real grievances: a radical minority
// movement or a war against the minority's kin state.

const REMOVAL = {
  MIN_SHARE: 0.05,      // a people must be at least this share of the province ...
  MIN_PEOPLE: 3000,     // ... and this many people to be a target
  COOLDOWN: 24,         // months between two such acts by one government
  FREE_NAT: 8,          // a free state needs a nationalist movement this large (% support) ...
  FREE_APPROVAL: 55,    // ... and this much approval to deport or expel
  deport: { share: 0.6, roadMult: 4, cost: 3, infamy: 6, legit: 6, kinRel: 25, grievance: 15, rad: 20 },
  expel: { share: 0.6, wall: 0.06, infamy: 12, legit: 8, kinRel: 40, grievance: 20, rad: 30 },
  massacre: { share: 0.25, infamy: 30, legit: 25, scar: 20, kinRel: 70, grievance: 40, rad: 60 },
  AI_RATE: 0.15,        // yearly chance an AI government with the means and the motive acts
};

const REMOVAL_KINDS = {
  deport: { name: 'Deport', verb: 'deported', noun: 'Deportations', desc: 'Move them to a far province of ours. Many die on the road; the treasury pays; the minorities never forget.' },
  expel: { name: 'Expel', verb: 'expelled', noun: 'Expulsions', desc: 'Drive them across the border. They become refugees abroad; their kin state and the world remember.' },
  massacre: { name: 'Massacre', verb: 'massacred', noun: 'Killings', desc: 'Kill them. The worst crime a state can commit: the world turns against us, the minorities rise, and our right to rule is scarred for decades.' },
};

// Which of the three our laws give us the means for.
function removalAllowed(c, kind) {
  ensureLaws(c);
  const L = c.laws;
  if ((kind === 'deport' || kind === 'expel') && !removalSupported(c)) return false;
  if (kind === 'deport') return (L.citizenship === 'restricted' || L.citizenship === 'persecution') && L.policing !== 'civilian';
  if (kind === 'expel') return L.citizenship === 'persecution';
  if (kind === 'massacre') return L.citizenship === 'persecution' && L.policing === 'secret' && L.suffrage === 'none';
  return false;
}
// A government that answers to free elections needs the public behind it (the owner's decision): a nationalist
// movement of some size and an approving public. Others need only the means.
function freeState(c) { return !!(GOVS[c.gov] && GOVS[c.gov].elections === 'free'); }
function removalSupported(c) {
  if (!freeState(c)) return true;
  const nat = c.movements && c.movements.nationalist ? c.movements.nationalist.support : 0;
  return nat >= REMOVAL.FREE_NAT && c.approval >= REMOVAL.FREE_APPROVAL;
}
function removalWhyNot(c, kind) {
  const L = c.laws || {};
  const lawsOk = kind === 'deport' ? (L.citizenship === 'restricted' || L.citizenship === 'persecution') && L.policing !== 'civilian' : kind === 'expel' ? L.citizenship === 'persecution' : false;
  if (lawsOk && !removalSupported(c)) return `a government that answers to the voters also needs the public behind it: nationalists at ${REMOVAL.FREE_NAT}% or more and approval of ${REMOVAL.FREE_APPROVAL} or more`;
  if (kind === 'deport') return 'needs restricted or persecuting citizenship and a police that does not answer to the courts';
  if (kind === 'expel') return 'needs a law of persecution';
  return 'needs a law of persecution, a secret police and no elections';
}

// The peoples of other cultures living in our provinces, largest first: [{ p, cu, n }].
function removalTargets(game, c) {
  const out = [];
  for (const p of game.world.provinces) {
    if (p.owner !== c.id || !p.pops || !p.cult) continue;
    for (const k in p.cult) {
      const cu = +k;
      if (cu === c.culture) continue;
      const n = p.pop * p.cult[k];
      if (p.cult[k] >= REMOVAL.MIN_SHARE && n >= REMOVAL.MIN_PEOPLE) out.push({ p, cu, n });
    }
  }
  return out.sort((a, b) => b.n - a.n);
}

// The nation whose people these are, if it still exists.
function kinState(game, cu) {
  const k = game.cultures && game.cultures[cu], h = k ? game.countries[k.homeland] : null;
  return h && h.alive ? h : null;
}

// Where deportees are sent: the province of ours with the least of their people, farthest from any border.
function deportDestination(game, c, from, cu) {
  let best = null, bv = -Infinity;
  for (const p of game.world.provinces) {
    if (p.owner !== c.id || p === from || !p.pops || p.occ != null) continue;
    const border = p.neighbors.filter(q => game.world.provinces[q].owner !== c.id).length;
    const v = -border * 2 - ((p.cult && p.cult[cu]) || 0) * 10 + Math.hypot(p.lx - from.lx, p.ly - from.ly) / provinceSpacing(game) * 0.5;
    if (v > bv) { bv = v; best = p; }
  }
  return best;
}

// Where the expelled are driven: the nearest foreign province, their kin state's if it is as near.
function expelDestination(game, c, from, kin) {
  const provs = game.world.provinces, seen = new Set([from.id]);
  let frontier = [from.id];
  for (let depth = 1; depth <= 6 && frontier.length; depth++) {
    const next = [], found = [];
    for (const id of frontier) for (const q of provs[id].neighbors) {
      if (seen.has(q)) continue;
      seen.add(q); next.push(q);
      const d = provs[q];
      if (d.owner >= 0 && d.owner !== c.id && d.pops && game.countries[d.owner].alive) found.push(d);
    }
    if (found.length) return found.find(d => kin && d.owner === kin.id) || found[0];
    frontier = next;
  }
  return null;
}

// Take n people of culture cu out of province p, across all classes; returns the people taken by class.
// Savings are conserved: those taken carry `carry` of theirs (0 when they are driven out with nothing; the
// total goes in taken.savings, not a class), and the rest of their property passes to those who stay
// (seized houses, land and shops), so no money vanishes with them.
function takePeople(p, cu, n, carry) {
  const share = (p.cult && p.cult[cu]) || 0;
  if (share <= 0 || n <= 0) return {};
  n = Math.min(n, p.pop * share * 0.95);
  const f = n / Math.max(1, p.pop), taken = {}, keep = 1 - (carry || 0);
  let savings = 0;
  for (const t of POP_KEYS) {
    const had = p.pops[t] || 0, x = had * f, w = p.wealth ? p.wealth[t] || 0 : 0;
    p.pops[t] -= x; taken[t] = x;
    savings += x * w * (carry || 0);
    if (p.wealth && p.pops[t] > 1) p.wealth[t] = w * (had - x * (1 - keep)) / p.pops[t];
  }
  Object.defineProperty(taken, 'savings', { value: savings, enumerable: false });
  const before = p.pop;
  p.pop -= n;
  // Their share of the province falls by those taken.
  p.cult[cu] = Math.max(0, (share * before - n) / Math.max(1, p.pop));
  p.cult = normShares(p.cult);
  return taken;
}


// ------------------------------------------------------------------ the operation (ROADMAP 14p, step 3)
// A decree is words (the owner's play-test, December 11, 2026: "you click a button and it just happens"). A
// deportation, an expulsion or a massacre is carried out in the province, month by month, by the men there:
//  - who: the province's police (its officials, in the share of the state's running costs that is the police
//    budget, with a few sent from elsewhere) and a detachment of soldiers (DETACH of the soldiers under arms),
//    paid for the work from the treasury into the soldiers' and officials' savings. The soldiers sent are
//    missing from the army while it lasts (strength, sim.js);
//  - the pace: each man takes PACE people a month, as far as the state's hold on the province reaches (its
//    control, control.js) and the officers are willing (the generals' loyalty); never more than MAX_SHARE of
//    those still to be taken in a month (the trains, carts and camps);
//  - the people: some flee ahead of it to their kin state if its border is near and open, some hide where the
//    state's hold is weak, and where their movement is radical they take up arms and hold it up;
//  - the men: officers can refuse (more as their loyalty falls, most for a massacre), and after REFUSALS
//    refusals the operation falls apart;
//  - the world sees it as it happens: the bill (infamy, legitimacy, the kin state's anger, the minorities'
//    grievance) falls month by month on what was done, and the columns walk on the map (maplife.js).
// The draws come from the operation's own random stream ("|removal"), so a world without one keeps its course.
const REMOVAL_OP = {
  PACE: { deport: 2, expel: 3, massacre: 4 }, // people a month each man on it takes, at full control
  DETACH: 0.05,          // share of the soldiers under arms sent to the province
  POLICE_SENT: 0.03,     // share of the nation's police sent to help the province's own
  PAY: 1,                // pay a man a month, in basic baskets, into the soldiers' and officials' savings
  CARRY: { deport: 3 },  // transport a deportee costs (basic baskets), paid to the railwaymen and carters
  MAX_SHARE: 0.2,        // at most this share of those to be taken, a month (the trains, carts and camps)
  MIN_REACH: 0.15,       // the least share of the pace where the state barely holds the province
  FLEE: { deport: 0.05, expel: 0.07, massacre: 0.12 }, // share of those left who flee ahead, a month
  HIDE: 0.05,            // share of those left who hide, a month, where the state has no hold (less with control)
  RISE: 0.08,            // chance a month of a rising, × their movement's radicalism × their weight in the province
  STALL: 2,              // months a rising holds it up
  REFUSE: { deport: 0.03, expel: 0.06, massacre: 0.25 }, // chance a month an officer refuses, × (1 − loyalty)
  REFUSALS: 3,           // refusals that end it
  MAX_MONTHS: 24,        // an operation that has not finished by then is wound up
  OPEN_REL: 0.25,        // share of the kin state's anger felt when it begins
};

function removalRng(game) {
  if (!game._removalRng) {
    const r = makeRng(String(game.seed) + '|removal');
    if (game.removalRs != null) r.setState(game.removalRs);
    Object.defineProperty(game, '_removalRng', { value: r, writable: true, configurable: true, enumerable: false });
  }
  return game._removalRng;
}
function removalChance(game, p) { const r = removalRng(game), v = r.chance(p); game.removalRs = r.getState(); return v; }

// The men who would carry it out in province p, and how far they reach: { police, soldiers, men, reach, loyalty, pace }.
// The province's police are there already; soldiers are sent as the job needs (goal people, at the most the trains
// and camps can take a month), up to DETACH of the army.
function removalForce(game, c, p, kind, goal) {
  const pol = (c.policy && c.policy.police) || 0, policeShare = pol / Math.max(0.1, ADMIN_COST + pol);
  const N = (c.econ && c.econ.N) || {};
  const police = ((p.pops && p.pops.officials) || 0) * policeShare + (N.officials || 0) * policeShare * REMOVAL_OP.POLICE_SENT;
  const maxSoldiers = Math.min(c.army || 0, (N.soldiers || c.army || 0) * REMOVAL_OP.DETACH) + ((p.pops && p.pops.soldiers) || 0) * 0.5;
  const ctl = typeof provControl === 'function' ? provControl(p) : 100;
  const reach = clamp(ctl / (typeof CONTROL !== 'undefined' ? CONTROL.FULL : 80), REMOVAL_OP.MIN_REACH, 1);
  const loyalty = typeof generalsLoyalty === 'function' ? generalsLoyalty(c) : c.factions.military;
  const perMan = REMOVAL_OP.PACE[kind] * reach * (0.5 + 0.5 * loyalty / 100);
  const needMen = goal > 0 ? goal * REMOVAL_OP.MAX_SHARE / Math.max(0.01, perMan) : Infinity;
  const soldiers = clamp(needMen - police, 0, maxSoldiers);
  const men = police + soldiers;
  const pace = men * perMan;
  return { police, soldiers, men, reach, control: ctl, loyalty, pace };
}

// "9 thousand police and 4 thousand soldiers", or the police alone.
function removalMen(F) { return F.soldiers >= 1 ? `${fmtPopPlain(F.police)} police and ${fmtPopPlain(F.soldiers)} soldiers` : `${fmtPopPlain(F.police)} police`; }

function removalBasic(c) { return (c.econ && c.econ.cost && c.econ.cost.basic) || 0.12; }

// What an operation would do, before it is chosen: the numbers the player sees.
function removalPreview(game, c, kind, p, cu) {
  const R = REMOVAL[kind], share = (p.cult && p.cult[cu]) || 0, n = p.pop * share * R.share;
  const kin = kinState(game, cu), F = removalForce(game, c, p, kind, n);
  let dead = 0, cost = 0;
  if (kind === 'massacre') dead = n;
  else if (kind === 'deport') { const to = deportDestination(game, c, p, cu); dead = to ? n * Math.min(0.35, journeyLoss(game, p, to, 'peasants').loss * R.roadMult) : 0; cost = n * removalBasic(c) * REMOVAL_OP.CARRY.deport / 1e6; }
  else dead = n * R.wall;
  const perMonth = Math.min(F.pace, n * REMOVAL_OP.MAX_SHARE);
  const months = clamp(Math.ceil(n / Math.max(1, perMonth)), 1, REMOVAL_OP.MAX_MONTHS);
  const pay = F.men * removalBasic(c) * REMOVAL_OP.PAY / 1e6;
  cost += pay * months;
  return { n, dead, cost, pay, months, force: F, kin, infamy: R.infamy, legit: R.legit + (R.scar || 0), kinRel: R.kinRel };
}

// The present people of culture cu in p.
function removalPresent(p, cu) { return p.pop * ((p.cult && p.cult[cu]) || 0); }

// Start an operation (the player's command, and the AI's by the same rule).
function forcedRemoval(game, c, kind, pid, cu) {
  const p = game.world.provinces[pid];
  if (!REMOVAL[kind] || !p || p.owner !== c.id) return { ok: false, msg: 'Not our province.' };
  if (!removalAllowed(c, kind)) return { ok: false, msg: `${REMOVAL_KINDS[kind].name}: our laws do not give us the means (${removalWhyNot(c, kind)}).` };
  if (c.removalOp) return { ok: false, msg: `An operation is already under way in ${game.world.provinces[c.removalOp.p].name}; the police and soldiers cannot be in two places.` };
  if (c.removalAt != null && game.month - c.removalAt < REMOVAL.COOLDOWN) return { ok: false, msg: `The last such operation began only ${game.month - c.removalAt} months ago; the state cannot start another before ${REMOVAL.COOLDOWN} months have passed.` };
  if (cu === c.culture || !((p.cult && p.cult[cu]) >= REMOVAL.MIN_SHARE)) return { ok: false, msg: 'No such people there.' };
  if (p.occ != null) return { ok: false, msg: `${p.name} is held by enemy soldiers.` };
  if (kind === 'deport' && !deportDestination(game, c, p, cu)) return { ok: false, msg: 'We have no other province to send them to.' };
  const kin = kinState(game, cu);
  if (kind === 'expel' && !expelDestination(game, c, p, kin)) return { ok: false, msg: 'There is no border within reach to drive them across.' };
  const pre = removalPreview(game, c, kind, p, cu), people = cultureName(game, cu);
  c.removalAt = game.month;
  c.removalOp = { kind, p: p.id, cu, people, kin: kin ? kin.id : -1, start: game.month, goal: pre.n, present0: removalPresent(p, cu), done: 0, dead: 0, fled: 0, hidden: 0, months: 0, refusals: 0, risings: 0, stall: 0, spent: 0, soldiers: pre.force.soldiers, police: pre.force.police, leader: c.leader ? c.leader.name : null, last: null };
  const S = game.stats.removals = game.stats.removals || { deport: 0, expel: 0, massacre: 0, dead: 0 };
  S.started = (S.started || 0) + 1;
  // The orders go out; the world hears of them.
  if (kin && kin.id !== c.id) addRel(game, c.id, kin.id, -REMOVAL[kind].kinRel * REMOVAL_OP.OPEN_REL);
  const who = removalMen(pre.force);
  const lead = c.leader ? `${leaderLine(c)}'s government` : 'The government';
  const verb = kind === 'massacre' ? 'begins killing' : kind === 'expel' ? 'begins driving out' : 'begins deporting';
  const text = `${lead} of ${c.name} ${verb} the ${people} people of ${p.name}: ${who} are put to it.${kin && kin.id !== c.id ? ` ${kin.name} warns of consequences.` : ''}`;
  logNews(game, text, c.id === game.player || (kin && kin.id === game.player) ? 'crisis' : 'bad', kin ? [c.id, kin.id] : [c.id]);
  return { ok: true, msg: `${text} At this pace about ${pre.months} month${pre.months === 1 ? '' : 's'}.`, op: c.removalOp };
}

// Calling the men back. What was done stays done.
function haltRemoval(game, c) {
  if (!c.removalOp) return { ok: false, msg: 'No operation is under way.' };
  const op = c.removalOp;
  endRemovalOp(game, c, 'halted');
  return { ok: true, msg: `The operation in ${game.world.provinces[op.p].name} is called off after ${op.months} months: ${fmtPopPlain(op.done)} taken, ${fmtPopPlain(op.dead)} dead, ${fmtPopPlain(op.fled)} fled.` };
}

// Take n of the people out of p this month by the operation's kind: { moved, dead, to }.
// Null when there is nowhere left to send them (no other province of ours, no border within reach): then the
// operation stops rather than count them dead.
function removeBatch(game, c, op, p, n) {
  const R = REMOVAL[op.kind], cu = op.cu;
  const dest = op.kind === 'deport' ? deportDestination(game, c, p, cu) : op.kind === 'expel' ? expelDestination(game, c, p, op.kin >= 0 ? game.countries[op.kin] : null) : null;
  if (op.kind !== 'massacre' && !dest) return null;
  const taken = takePeople(p, cu, n);
  const moved = Object.values(taken).reduce((s, x) => s + x, 0);
  let dead = 0, to = null;
  if (op.kind === 'massacre') dead = moved;
  else if (op.kind === 'deport') {
    to = dest;
    dead = moved * Math.min(0.35, journeyLoss(game, p, to, 'peasants').loss * R.roadMult);
    if (to) {
      const arrive = moved - dead;
      // They arrive with nothing, to work the land or the roads.
      arriveWith(to, 'peasants', arrive * 0.6, 0); arriveWith(to, 'laborers', arrive * 0.4, 0); to.pop += arrive;
      to.cult[cu] = (to.cult[cu] || 0) + arrive / Math.max(1, to.pop); to.cult = normShares(to.cult);
    }
    // The trains and carts are paid for: to the railwaymen and carters.
    const carry = moved * removalBasic(c) * REMOVAL_OP.CARRY.deport / 1e6;
    if (carry > 0) { adjustTreasury(game, c, -carry); favorsForGroup(game, c, 'workers', carry); op.spent += carry; }
  } else {
    // Driven across the nearest border: refugees abroad, whatever the neighbour's stance.
    to = dest;
    dead = moved * R.wall;
    if (to) {
      const arrive = moved - dead;
      arriveWith(to, 'laborers', arrive, 0); to.pop += arrive;
      to.cult[cu] = (to.cult[cu] || 0) + arrive / Math.max(1, to.pop); to.cult = normShares(to.cult);
      to.refugees = to.refugees || {};
      // They could go home only if their province passed to their kin state (flag 2), and they go home as
      // their own people. Kept apart from war refugees of the same province, who go home on other terms.
      const rec = to.refugees[p.id + 'x'] || (to.refugees[p.id + 'x'] = [0, op.kin, 2, cu]);
      rec[0] += arrive;
    }
  }
  return { moved, dead, to };
}

// Some flee ahead of the police, to their kin state if its border is near and it lets them in; the rest stay.
function fleeAhead(game, c, op, p, n) {
  const kin = op.kin >= 0 ? game.countries[op.kin] : null;
  if (!kin || !kin.alive || kin.id === c.id || n < 1) return 0;
  const to = expelDestination(game, c, p, kin);
  if (!to || to.owner !== kin.id || atWarWith(game, c.id, kin.id)) return 0;
  const stance = refugeeStance(game, kin);
  if (!(stance === 'admit' || (stance === 'kin' && kin.culture === op.cu))) return 0;
  const taken = takePeople(p, op.cu, n, REFUGEES.CARRY), moved = Object.values(taken).reduce((s, x) => s + x, 0);
  const dead = moved * Math.min(REMOVAL.expel.wall, journeyLoss(game, p, to, 'laborers').loss), arrive = moved - dead;
  arriveWith(to, 'laborers', arrive, arrive > 0 ? (taken.savings || 0) / arrive : 0); to.pop += arrive;
  to.cult[op.cu] = (to.cult[op.cu] || 0) + arrive / Math.max(1, to.pop); to.cult = normShares(to.cult);
  to.refugees = to.refugees || {};
  const rec = to.refugees[p.id + 'p'] || (to.refugees[p.id + 'p'] = [0, c.id, 1, op.cu]);
  rec[0] += arrive;
  const Y = refugeeYear(c); Y.fled += moved; Y.abroad += arrive; Y.road += dead; Y.persecuted = (Y.persecuted || 0) + moved;
  const HY = refugeeYear(kin); HY.hostedIn += arrive; HY.from[c.id] = (HY.from[c.id] || 0) + arrive;
  op.dead += dead;
  if (game.stats.removals) game.stats.removals.dead += dead;
  op.lastFled = { to: to.id, n: moved };
  return moved;
}

function tickRemovalOp(game, c) {
  const op = c.removalOp, p = game.world.provinces[op.p], R = REMOVAL[op.kind], K = REMOVAL_OP;
  if (!p || p.owner !== c.id) return endRemovalOp(game, c, 'lost');
  if (!removalAllowed(c, op.kind)) return endRemovalOp(game, c, 'laws');
  if (p.occ != null) return endRemovalOp(game, c, 'occupied');
  op.months += TIME.STEP_MONTHS;
  op.last = null; op.lastFled = null;
  const F = removalForce(game, c, p, op.kind, op.goal);
  op.soldiers = F.soldiers; op.police = F.police;
  // The men are paid for the work, into their own savings.
  const pay = perStep(F.men * removalBasic(c) * K.PAY / 1e6);
  adjustTreasury(game, c, -pay); favorsForGroup(game, c, 'military', pay); op.spent += pay;
  const present = removalPresent(p, op.cu), reachable = Math.max(0, present - op.hidden);
  const left = Math.max(0, op.goal - op.done - op.fled);
  if (left < 50 || reachable < 50 || op.months > K.MAX_MONTHS) return endRemovalOp(game, c, op.months > K.MAX_MONTHS ? 'time' : 'done');
  // The people: some hide where the state's hold is weak; some flee ahead; where their movement is radical they rise.
  const M = ensureMovements(c).minority;
  op.hidden = Math.min(present * 0.9, op.hidden + reachable * perStep(K.HIDE) * (1 - F.reach * 0.8));
  const fled = fleeAhead(game, c, op, p, Math.min(left, reachable) * perStep(K.FLEE[op.kind]));
  op.fled += fled;
  const weight = clamp(present / Math.max(1, p.pop) * 3, 0, 1);
  if (op.stall <= 0 && removalChance(game, perStepChance(K.RISE * M.radicalism / 100 * weight))) {
    op.stall = K.STALL; op.risings++;
    M.support = clamp(M.support + 2, 0, 100);
    // They fight back: soldiers fall, and the reprisals kill more of them.
    const fallen = Math.min(c.army || 0, F.soldiers * 0.03, ((p.pops && p.pops.soldiers) || 0) * 0.5), reprisal = Math.min(reachable * 0.02, present * 0.5);
    c.army = Math.max(0, (c.army || 0) - fallen);
    if (fallen > 0) {
      // Only the soldiers stationed in the province can fall here; their savings stay with their comrades there.
      const had = p.pops.soldiers; p.pops.soldiers -= fallen; p.pop -= fallen;
      if (p.wealth && p.pops.soldiers > 1) p.wealth.soldiers = (p.wealth.soldiers || 0) * had / p.pops.soldiers;
    }
    if (reprisal >= 1) { takePeople(p, op.cu, reprisal); op.dead += reprisal; game.stats.removals.dead += reprisal; }
    logNews(game, `${p.name}: the ${op.people} take up arms against the ${REMOVAL_KINDS[op.kind].noun.toLowerCase()}; ${fmtPopPlain(fallen)} soldiers fall and ${fmtPopPlain(reprisal)} of them are killed in reprisals.`, c.id === game.player ? 'crisis' : 'bad', op.kin >= 0 ? [c.id, op.kin] : [c.id]);
  }
  // The officers: one may refuse.
  let paceMult = 1;
  if (removalChance(game, perStepChance(K.REFUSE[op.kind] * (1 - F.loyalty / 100) * 2))) {
    op.refusals++; paceMult = 0.5;
    const g = (c.generals || []).slice().sort((a, b) => (a.loyalty || 0) - (b.loyalty || 0))[0];
    if (g) g.loyalty = clamp((g.loyalty || 0) - 10, 0, 100);
    const name = g ? `General ${g.name}` : 'An officer';
    if (op.refusals >= K.REFUSALS) {
      logNews(game, `${c.name}: ${name} refuses to carry on in ${p.name}, and the officers will not follow orders: the operation falls apart.`, c.id === game.player ? 'crisis' : 'bad', [c.id]);
      return endRemovalOp(game, c, 'refused');
    }
    if (isPlayer(game, c) || op.kind === 'massacre') logNews(game, `${c.name}: ${name} refuses to take part in what is being done in ${p.name}.`, isPlayer(game, c) ? 'crisis' : 'bad', [c.id]);
  }
  if (op.stall > 0) { op.stall = countdown(op.stall); return; }
  // The work itself.
  const reach2 = Math.max(0, removalPresent(p, op.cu) - op.hidden);
  const n = Math.min(perStep(F.pace) * paceMult, perStep(K.MAX_SHARE) * op.goal, reach2, Math.max(0, left - fled));
  if (n < 1) return;
  const b = removeBatch(game, c, op, p, n);
  if (!b) return endRemovalOp(game, c, 'nowhere');
  op.done += b.moved; op.dead += b.dead;
  op.last = { to: b.to ? b.to.id : null, n: b.moved, dead: b.dead, month: game.month };
  // The bill falls on what was done, as it is done.
  const f = b.moved / Math.max(1, op.goal);
  const kin = op.kin >= 0 ? game.countries[op.kin] : null;
  addInfamy(game, c.id, R.infamy * f, op.kind);
  adjust(c, { legitimacy: -R.legit * f, minorities: -R.grievance * f, stability: -R.legit / 3 * f });
  if (R.scar) c.legitScar = (c.legitScar || 0) + R.scar * f;
  M.radicalism = clamp(M.radicalism + R.rad * f, 0, 100); M.angry = (M.angry || 0) + R.rad / 2 * f;
  p.grievance = clamp((p.grievance || 0) + 0.3 * f, 0, 1);
  if (kin && kin.alive && kin.id !== c.id) { addRel(game, c.id, kin.id, -R.kinRel * (1 - K.OPEN_REL) * f); kin.revanchism = clamp((kin.revanchism || 0) + R.infamy / 100 * f, 0, 1); }
  const S = game.stats.removals; S.dead += b.dead;
  if (removalPresent(p, op.cu) - op.hidden < 50 || op.done + op.fled >= op.goal * 0.98) endRemovalOp(game, c, 'done');
}

function endRemovalOp(game, c, why) {
  const op = c.removalOp;
  c.removalOp = null;
  if (!op) return;
  const p = game.world.provinces[op.p], name = p ? p.name : 'the province';
  const kin = op.kin >= 0 ? game.countries[op.kin] : null;
  const S = game.stats.removals = game.stats.removals || { deport: 0, expel: 0, massacre: 0, dead: 0 };
  S.fled = (S.fled || 0) + op.fled; S.hidden = (S.hidden || 0) + op.hidden; S.months = (S.months || 0) + op.months;
  if (why === 'refused') S.refused = (S.refused || 0) + 1;
  S.risings = (S.risings || 0) + op.risings;
  if (op.done < 1 && op.fled < 1) return;
  S[op.kind]++;
  const rec = { kind: op.kind, month: game.month, start: op.start, p: op.p, name, cu: op.cu, people: op.people, n: Math.round(op.done), dead: Math.round(op.dead), fled: Math.round(op.fled), hidden: Math.round(op.hidden), months: op.months, leader: op.leader, why };
  (c.atrocities = c.atrocities || []).push(rec);
  if (c.atrocities.length > 12) c.atrocities.shift();
  const how = why === 'refused' ? 'The officers would not go on. ' : why === 'halted' ? 'It is called off. ' : why === 'time' ? 'It is wound up unfinished. ' : why === 'laws' ? 'The laws that allowed it are gone. ' : why === 'nowhere' ? 'There is nowhere left to send them. ' : why === 'lost' || why === 'occupied' ? `${name} is no longer ours to hold. ` : '';
  const what = op.kind === 'massacre' ? `${fmtPopPlain(op.dead)} ${op.people} people were killed` : `${fmtPopPlain(op.done)} ${op.people} people were ${REMOVAL_KINDS[op.kind].verb}, and ${fmtPopPlain(op.dead)} died`;
  const text = `${c.name}: after ${op.months} month${op.months === 1 ? '' : 's'} in ${name}, ${what}. ${fmtPopPlain(op.fled)} fled ahead of the soldiers${op.hidden >= 100 ? ` and ${fmtPopPlain(op.hidden)} are in hiding` : ''}. ${how}${kin && kin.alive && kin.id !== c.id ? `${kin.name} will not forget.` : ''}`.trim();
  logNews(game, text, c.id === game.player || (kin && kin.id === game.player) ? 'crisis' : 'bad', kin ? [c.id, kin.id] : [c.id]);
  if (typeof chronicle === 'function') chronicle(game, 'removal', kin && kin.id !== c.id ? [c.id, kin.id] : [c.id], op.kind === 'massacre' ? 1 : op.kind === 'expel' ? 0.7 : 0.5, { kind: op.kind, people: op.people, moved: Math.round(op.done), dead: Math.round(op.dead) }, [op.p]);
}

// One line for the alert bar and the map.
function removalOpLine(game, c) {
  const op = c.removalOp;
  if (!op) return '';
  const p = game.world.provinces[op.p];
  return `${REMOVAL_KINDS[op.kind].noun} in ${p ? p.name : '?'}: ${op.months} month${op.months === 1 ? '' : 's'}, ${fmtPopPlain(op.done)} of ${fmtPopPlain(op.goal)} taken${op.stall > 0 ? ', held up by a rising' : ''}`;
}

// Soldiers away on an operation are missing from the army.
function removalDetached(c) { return c.removalOp ? c.removalOp.soldiers || 0 : 0; }

// A law of persecution is enforced only as far as the police reach: the state's hold on the province and the
// police budget (refugees.js persecutionFlight reads this).
function persecutionReach(c, p) {
  const ctl = typeof provControl === 'function' ? provControl(p) : 100;
  const pol = (c.policy && c.policy.police) || 0;
  return clamp(ctl / (typeof CONTROL !== 'undefined' ? CONTROL.FULL : 80), 0.25, 1) * clamp(0.6 + 0.4 * pol / 1.5, 0.6, 1.2);
}

// The scar a massacre leaves on legitimacy fades only over decades.
function tickRemoval(game) {
  for (const c of game.countries) {
    if (c.removalOp) { if (c.alive) tickRemovalOp(game, c); else c.removalOp = null; }
    if (!c.legitScar) continue;
    c.legitimacy = Math.min(c.legitimacy, 100 - c.legitScar);
    c.legitScar *= decay(0.995);
    if (c.legitScar < 0.5) delete c.legitScar;
  }
  if (game.month % 12 !== 6) return;
  // AI governments: rarely, with the means and a motive.
  for (const c of game.countries) {
    if (!c.alive || c.id === game.player || c.pop <= 0 || c.removalOp) continue;
    if (c.removalAt != null && game.month - c.removalAt < REMOVAL.COOLDOWN) continue;
    const kinds = ['massacre', 'expel', 'deport'].filter(k => removalAllowed(c, k));
    if (!kinds.length) continue;
    const M = c.movements && c.movements.minority;
    const radical = M && M.radicalism > 70 && M.support > 5;
    const targets = removalTargets(game, c).filter(t => { const kin = kinState(game, t.cu); return radical || (kin && atWarWith(game, c.id, kin.id)); });
    if (!targets.length || !game.rng.chance(REMOVAL.AI_RATE)) continue;
    const t = targets[0], kin = kinState(game, t.cu), war = kin && atWarWith(game, c.id, kin.id);
    // The harshest step only in a war against the kin state under a ruler at the authoritarian extreme.
    const kind = kinds.includes('massacre') && war && c.ideo.auth > 0.7 ? 'massacre' : kinds.includes('expel') && (war || c.ideo.auth > 0.5) ? 'expel' : kinds.includes('deport') ? 'deport' : kinds[kinds.length - 1];
    const r = forcedRemoval(game, c, kind, t.p.id, t.cu);
    if (!r.ok && kind !== 'deport' && kinds.includes('deport')) forcedRemoval(game, c, 'deport', t.p.id, t.cu);
  }
}
