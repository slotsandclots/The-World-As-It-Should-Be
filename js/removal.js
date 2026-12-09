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
  deport: { name: 'Deport', verb: 'deported', desc: 'Move them to a far province of ours. Many die on the road; the treasury pays; the minorities never forget.' },
  expel: { name: 'Expel', verb: 'expelled', desc: 'Drive them across the border. They become refugees abroad; their kin state and the world remember.' },
  massacre: { name: 'Massacre', verb: 'massacred', desc: 'Kill them. The worst crime a state can commit: the world turns against us, the minorities rise, and our right to rule is scarred for decades.' },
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

// What an act would do, before it is chosen: the numbers the player sees.
function removalPreview(game, c, kind, p, cu) {
  const R = REMOVAL[kind], share = (p.cult && p.cult[cu]) || 0, n = p.pop * share * R.share;
  const kin = kinState(game, cu);
  let dead = 0, cost = 0;
  if (kind === 'massacre') dead = n;
  else if (kind === 'deport') { const to = deportDestination(game, c, p, cu); dead = to ? n * Math.min(0.35, journeyLoss(game, p, to, 'peasants').loss * R.roadMult) : 0; cost = n * ((c.econ && c.econ.cost && c.econ.cost.basic) || 0.12) * R.cost / 1e6; }
  else dead = n * R.wall;
  return { n, dead, cost, kin, infamy: R.infamy, legit: R.legit + (R.scar || 0), kinRel: R.kinRel };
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

function forcedRemoval(game, c, kind, pid, cu) {
  const p = game.world.provinces[pid];
  if (!REMOVAL[kind] || !p || p.owner !== c.id) return { ok: false, msg: 'Not our province.' };
  if (!removalAllowed(c, kind)) return { ok: false, msg: `${REMOVAL_KINDS[kind].name}: our laws do not give us the means (${removalWhyNot(c, kind)}).` };
  if (c.removalAt != null && game.month - c.removalAt < REMOVAL.COOLDOWN) return { ok: false, msg: `The last such act was only ${game.month - c.removalAt} months ago; the state cannot carry out another before ${REMOVAL.COOLDOWN} months have passed.` };
  if (cu === c.culture || !((p.cult && p.cult[cu]) >= REMOVAL.MIN_SHARE)) return { ok: false, msg: 'No such people there.' };
  const R = REMOVAL[kind], pre = removalPreview(game, c, kind, p, cu), kin = pre.kin, people = cultureName(game, cu);
  if (kind === 'deport' && !deportDestination(game, c, p, cu)) return { ok: false, msg: 'We have no other province to send them to.' };
  if (kind === 'expel' && !expelDestination(game, c, p, kin)) return { ok: false, msg: 'There is no border within reach to drive them across.' };
  const n = pre.n;
  const taken = takePeople(p, cu, n);
  const moved = Object.values(taken).reduce((s, x) => s + x, 0);
  let dead = 0, where = '';
  if (kind === 'massacre') dead = moved;
  else if (kind === 'deport') {
    const to = deportDestination(game, c, p, cu);
    dead = to ? moved * Math.min(0.35, journeyLoss(game, p, to, 'peasants').loss * R.roadMult) : moved;
    if (to) {
      const arrive = moved - dead;
      // They arrive with nothing, to work the land or the roads.
      arriveWith(to, 'peasants', arrive * 0.6, 0); arriveWith(to, 'laborers', arrive * 0.4, 0); to.pop += arrive;
      to.cult[cu] = (to.cult[cu] || 0) + arrive / Math.max(1, to.pop); to.cult = normShares(to.cult);
      where = ` to ${to.name}`;
    }
    if (typeof adjustTreasury === 'function') adjustTreasury(game, c, -pre.cost); else c.treasury -= pre.cost;
  } else {
    // Expelled across the nearest border: refugees abroad, whatever the neighbour's stance.
    const to = expelDestination(game, c, p, kin);
    dead = moved * R.wall;
    const arrive = moved - dead;
    if (to) {
      arriveWith(to, 'laborers', arrive, 0); to.pop += arrive;
      to.cult[cu] = (to.cult[cu] || 0) + arrive / Math.max(1, to.pop); to.cult = normShares(to.cult);
      to.refugees = to.refugees || {};
      // They could go home only if their province passed to their kin state (flag 2), and they go home as
      // their own people. Kept apart from war refugees of the same province, who go home on other terms.
      const rec = to.refugees[p.id + 'x'] || (to.refugees[p.id + 'x'] = [0, kin ? kin.id : -1, 2, cu]);
      rec[0] += arrive;
      where = ` into ${game.countries[to.owner].name}`;
    } else { dead = moved; }
  }
  // The bill.
  c.removalAt = game.month;
  addInfamy(game, c.id, R.infamy, kind);
  adjust(c, { legitimacy: -R.legit, minorities: -R.grievance, stability: -R.legit / 3 });
  if (R.scar) c.legitScar = (c.legitScar || 0) + R.scar;
  const M = ensureMovements(c).minority;
  M.radicalism = clamp(M.radicalism + R.rad, 0, 100); M.angry = (M.angry || 0) + R.rad / 2;
  if (kin && kin.id !== c.id) { addRel(game, c.id, kin.id, -R.kinRel); kin.revanchism = clamp((kin.revanchism || 0) + R.infamy / 100, 0, 1); }
  const rec = { kind, month: game.month, p: p.id, name: p.name, cu, people, n: Math.round(moved), dead: Math.round(dead), leader: c.leader ? c.leader.name : null };
  (c.atrocities = c.atrocities || []).push(rec);
  if (c.atrocities.length > 12) c.atrocities.shift();
  const S = game.stats.removals = game.stats.removals || { deport: 0, expel: 0, massacre: 0, dead: 0 };
  S[kind]++; S.dead += dead;
  const lead = c.leader ? `${leaderLine(c)}'s government` : 'The government';
  const text = kind === 'massacre'
    ? `${lead} of ${c.name} has massacred ${fmtPopPlain(dead)} ${people} people in ${p.name}. The world recoils${kin && kin.id !== c.id ? `, and ${kin.name} swears it will not forget` : ''}.`
    : `${lead} of ${c.name} has ${REMOVAL_KINDS[kind].verb} ${fmtPopPlain(moved)} ${people} people from ${p.name}${where}; ${fmtPopPlain(dead)} died on the way.${kin && kin.id !== c.id ? ` ${kin.name} protests.` : ''}`;
  logNews(game, text, c.id === game.player || (kin && kin.id === game.player) ? 'crisis' : 'bad', kin ? [c.id, kin.id] : [c.id]);
  if (typeof chronicle === 'function') chronicle(game, 'removal', kin && kin.id !== c.id ? [c.id, kin.id] : [c.id], kind === 'massacre' ? 1 : kind === 'expel' ? 0.7 : 0.5, { kind, people, moved: Math.round(moved), dead: Math.round(dead) }, [p.id]);
  return { ok: true, msg: text, dead, moved };
}

// The scar a massacre leaves on legitimacy fades only over decades.
function tickRemoval(game) {
  for (const c of game.countries) {
    if (!c.legitScar) continue;
    c.legitimacy = Math.min(c.legitimacy, 100 - c.legitScar);
    c.legitScar *= decay(0.995);
    if (c.legitScar < 0.5) delete c.legitScar;
  }
  if (game.month % 12 !== 6) return;
  // AI governments: rarely, with the means and a motive.
  for (const c of game.countries) {
    if (!c.alive || c.id === game.player || c.pop <= 0) continue;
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
