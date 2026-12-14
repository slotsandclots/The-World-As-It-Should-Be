'use strict';
// Agency: what characters want, what they remember, and whom they like.
//
// Every member of a nation's court (leader, cabinet, generals, heir, monarch,
// party leaders, dissidents) has:
//   goal      one thing they want, picked from their traits, role and faction
//   goalSat   how well the state serves that goal (-1..1), smoothed
//   frust     quarters in a row the goal has gone badly
//   mem[]     memories of what someone did to them: { k, a (character id), m (month), v }
//   opL       their opinion of the current leader (cached each quarter)
//
// Rule 2 of the roadmap: goals don't hand out bonuses. They change what people
// do: a corrupt minister moves money out of the treasury, a frustrated one
// resigns and joins the opposition, a schemer works on the officers, and a
// leader who wants glory is quicker to go to war. Opinion of the leader feeds
// loyalty, which already drives coups, sabotage and resignations.

const GOALS = {
  power: {
    name: 'The top job', icon: '♛',
    desc: 'Wants to lead the nation. Ambitious subordinates scheme when they think little of the leader, and claim the succession.',
  },
  wealth: {
    name: 'Riches', icon: '¤',
    desc: 'Wants to get rich. Skims money from the treasury, more when corruption is already high.',
  },
  faction: {
    name: 'Their group\'s cause', icon: '⚑',
    desc: 'Wants the law their interest group demands, and the group kept happy. Resigns if it is ignored for years.',
  },
  glory: {
    name: 'Glory', icon: '⚔',
    desc: 'Wants a strong army and victories. Long peace and a starved army sour them; a leader with this goal goes to war more readily.',
  },
  reform: {
    name: 'Reform', icon: '✎',
    desc: 'Wants the state to move toward their own politics, and more freedom.',
  },
  order: {
    name: 'Order', icon: '⚖',
    desc: 'Wants stability and quiet streets. A leader with this goal avoids wars.',
  },
  prosperity: {
    name: 'Prosperity', icon: '⚙',
    desc: 'Wants growth and jobs.',
  },
};
const GOAL_KEYS = Object.keys(GOALS);

// How much a memory counts at the start, and how long (in months) until it is half forgotten.
const MEMORY_KINDS = {
  appointed: { text: 'Appointed them', half: 60 },
  honored: { text: 'Honored them', half: 48 },
  dismissed: { text: 'Dismissed them', half: 120 },
  passedOver: { text: 'Passed them over for a post', half: 36 },
  friendDismissed: { text: 'Dismissed a friend of theirs', half: 60 },
  arrested: { text: 'Had them arrested', half: 360 },
  smeared: { text: 'Smeared them in the press', half: 120 },
  goalMet: { text: 'Gave them what they wanted', half: 60 },
  resigned: { text: 'Drove them to resign', half: 120 },
  promiseBroken: { text: 'Broke a promise to their group', half: 120 },
  promiseKept: { text: 'Kept a promise to their group', half: 60 },
  forced: { text: 'Forced a law on their group', half: 120 },
  crushed: { text: 'Crushed their uprising', half: 180 },
  boughtOut: { text: 'Bought out their firm', half: 240 },
  lawWon: { text: 'Passed a law their firm lobbied for', half: 60 },
  lawLost: { text: 'Passed a law their firm fought', half: 120 },
  billBeaten: { text: 'Let a bill their firm fought fail', half: 60 },
  budgetWon: { text: 'Passed a budget their firm lobbied for', half: 48 },
  budgetLost: { text: 'Passed a budget their firm fought', half: 72 },
  budgetBeaten: { text: 'Let a budget their firm fought fail', half: 48 },
  honoured: { text: 'Honoured them', half: 36 },
  contract: { text: 'Gave their firm a state contract', half: 60 },
  investigated: { text: 'Had their firm investigated', half: 120 },
  ownerArrested: { text: 'Arrested one of their fellow owners', half: 120 },
  rivalNationalized: { text: 'Nationalized one of their fellow owners\' firms', half: 120 },
  rivalSeized: { text: 'Seized a fellow owner\'s firm without payment', half: 240 },
  putInPower: { text: 'Took power with their money', half: 120 },
  bailedOut: { text: 'Saved their firm with public money', half: 120 },
  sued: { text: 'Took their trust to court', half: 120 },
  rivalSued: { text: 'Took a fellow owner\'s trust to court', half: 60 },
  brokenUp: { text: 'Broke up their firm', half: 360 },
  rivalBrokenUp: { text: 'Broke up a fellow owner\'s firm', half: 120 },
  overruled: { text: 'Overruled them on their syndicate\'s board', half: 60 },
};
const MEMORY_CAP = 8;

// ------------------------------------------------------------------ the court

function courtOf(c) {
  const out = [];
  if (c.leader) out.push(c.leader);
  for (const post of POST_KEYS) if (c.cabinet && c.cabinet[post]) out.push(c.cabinet[post]);
  for (const g of c.generals || []) out.push(g);
  if (c.heir) out.push(c.heir);
  if (c.monarch) out.push(c.monarch);
  for (const p of c.parties || []) if (p.leader) out.push(p.leader);
  for (const d of c.dissidents || []) out.push(d);
  return [...new Set(out)];
}

// ------------------------------------------------------------------ goals

function goalWeights(ch) {
  const w = { power: 0.4, wealth: 0.3, faction: 1, glory: 0.3, reform: 0.4, order: 0.6, prosperity: 0.5 };
  const has = t => (ch.traits || []).includes(t);
  w.power += Math.max(0, ch.ambition - 50) / 15 + (has('ambitious') ? 2 : 0) + (has('cunning') ? 0.5 : 0);
  w.wealth += has('corrupt') ? 3 : 0;
  if (has('honest')) w.wealth = 0;
  w.glory += (has('militarist') ? 2.5 : 0) + (has('warHero') ? 1.5 : 0) + (ch.role === 'general' ? 1.2 : 0) + (ch.post === 'defense' ? 0.8 : 0);
  w.reform += (has('reformer') ? 2.5 : 0) + (ch.role === 'dissident' ? 2 : 0) + (ch.role === 'opposition' ? 0.8 : 0);
  if (ch.role === 'general') w.reform *= 0.3;
  w.order += (has('cautious') ? 1.5 : 0) + (has('loyal') ? 1 : 0) + (has('paranoid') ? 1 : 0) + (has('pious') ? 0.8 : 0);
  w.prosperity += (has('technocrat') ? 2.5 : 0) + (ch.post === 'finance' ? 0.8 : 0);
  if (!ch.faction || !FACTIONS[ch.faction]) w.faction = 0;
  if (has('cautious')) w.glory *= 0.3;
  if (has('loyal')) w.power *= 0.2;
  return w;
}

function pickGoal(game, ch) {
  const w = goalWeights(ch);
  return game.rng.weighted(GOAL_KEYS, k => w[k]);
}

function ensureAgency(game, ch) {
  if (!ch.goal || !GOALS[ch.goal]) { ch.goal = pickGoal(game, ch); ch.goalSince = game.month; ch.goalSat = 0; ch.frust = 0; }
  if (!ch.mem) ch.mem = [];
  if (ch.opL == null) ch.opL = 0;
}

// How well the state serves this character's goal right now, -1..1, with the reason.
function goalSatisfaction(game, c, ch) {
  const p = c.policy, g = GOVS[c.gov];
  const growthA = typeof yearlyOf === 'function' ? yearlyOf(c.growthAvg || 0) * 100 : (c.growthAvg || 0) * 1200;
  switch (ch.goal) {
    case 'power':
      // Ambition already weighs on loyalty (characters.js); the power goal acts through scheming instead.
      return ch === c.leader ? [1, 'They hold power'] : [0, 'Biding their time'];
    case 'wealth':
      return [clamp((c.corruption - 30) / 35, -1, 1), c.corruption > 30 ? 'Plenty of room to skim' : 'Too little corruption to get rich'];
    case 'faction': {
      const d = typeof interestDemand === 'function' ? interestDemand(c, ch.faction) : null;
      const loy = c.factions[ch.faction] == null ? 50 : c.factions[ch.faction];
      const v = (loy - 50) / 50 - (d ? Math.min(0.7, lawPreference(c, d.cat, d.opt, ch.faction) / 15) : -0.2);
      return [clamp(v, -1, 1), d ? `Their group still wants the ${LAW_CATS[d.cat].name.toLowerCase()} law changed` : 'Their group\'s demands are met'];
    }
    case 'glory': {
      const wars = warsOf(game, c.id);
      if (wars.length) return [clamp(0.3 + (c.warMomentum || 0) * 0.08, -1, 1), (c.warMomentum || 0) >= 0 ? 'At war, and winning' : 'At war, and losing'];
      return [clamp((p.military - 3) / 4, -1, 1), p.military >= 3 ? 'The army is well funded' : 'The army is starved of money'];
    }
    case 'reform': {
      // Distance from the regime already weighs on loyalty; reformers care about freedom on top of that.
      const liberal = ch.ideo.auth < 0.2;
      const v = liberal ? (c.freedom - 45) / 45 : (55 - c.freedom) / 45;
      return [clamp(v, -1, 1), liberal ? (c.freedom >= 45 ? 'Freedoms are respected' : 'Freedoms are curtailed') : (c.freedom <= 55 ? 'Order comes before license' : 'Too much license')];
    }
    case 'order':
      return [clamp((c.stability - 50) / 35 - c.unrest / 120, -1, 1), c.stability >= 50 ? 'The country is calm' : 'The country is unstable'];
    case 'prosperity':
      return [clamp(growthA / 3 - (c.econ && c.econ.unemployment ? c.econ.unemployment * 4 : 0), -1, 1), growthA >= 0 ? 'The economy is growing' : 'The economy is shrinking'];
  }
  return [0, ''];
}

// ------------------------------------------------------------------ memories and opinions

function rememberDeed(game, ch, kind, about, v) {
  if (!ch || !about || ch === about) return;
  ensureAgency(game, ch);
  ch.mem.push({ k: kind, a: about.id, m: game.month, v });
  if (ch.mem.length > MEMORY_CAP) {
    // Forget the faintest memory.
    let wi = 0, wv = Infinity;
    ch.mem.forEach((x, i) => { const s = Math.abs(memoryWeight(game, x)); if (s < wv) { wv = s; wi = i; } });
    ch.mem.splice(wi, 1);
  }
}

function memoryWeight(game, x) {
  const K = MEMORY_KINDS[x.k];
  return x.v * Math.pow(0.5, (game.month - x.m) / (K ? K.half : 60));
}

// Opinion of another character, -100..100, as labelled parts.
// Politics is not here: loyalty already counts ideological distance from the regime.
function opinionParts(game, c, ch, other) {
  const parts = [];
  if (!ch || !other || ch === other) return parts;
  const mem = {};
  for (const x of ch.mem || []) if (x.a === other.id) {
    const w = memoryWeight(game, x);
    if (Math.abs(w) >= 0.5) mem[x.k] = (mem[x.k] || 0) + w;
  }
  for (const k in mem) parts.push([MEMORY_KINDS[k] ? MEMORY_KINDS[k].text : k, mem[k]]);
  const tr = ch.traits || [], ot = other.traits || [];
  if (tr.includes('honest') && ot.includes('corrupt')) parts.push(['Despises their corruption', -12]);
  if (tr.includes('militarist') && ot.includes('warHero')) parts.push(['Admires a war hero', 8]);
  if (other === c.leader) {
    // Paranoia, ambition and politics already count in loyalty, so they are not repeated here.
    if (ch.goal && ch.goalSat != null) parts.push([`Their goal (${GOALS[ch.goal].name.toLowerCase()})`, ch.goalSat * 10]);
  } else {
    const b = bondBetween(game, ch, other);
    if (Math.abs(b) >= 5) parts.push([b > 0 ? 'Friends' : 'Rivals', b * 0.5]);
  }
  return parts;
}

function opinionOf(game, c, ch, other) {
  return clamp(sumParts(opinionParts(game, c, ch, other)), -100, 100);
}

// A bond between two subordinates: shared politics and years served together make
// friends; clashing politics, clashing traits and rival ambitions make enemies.
function bondBetween(game, a, b) {
  let v = 18 - ideoDist(a.ideo, b.ideo) * 22;
  const together = game.month - Math.max(a.since || 0, b.since || 0);
  if (together > 0) v += Math.min(14, together / 8);
  if (a.faction && a.faction === b.faction) v += 6;
  const at = a.traits || [], bt = b.traits || [];
  if ((at.includes('honest') && bt.includes('corrupt')) || (bt.includes('honest') && at.includes('corrupt'))) v -= 20;
  if (a.goal === 'power' && b.goal === 'power') v -= 25;
  if (at.includes('paranoid') || bt.includes('paranoid')) v -= 8;
  return clamp(v, -60, 60);
}

// The closest friend and the bitterest rival of a character among the people around them.
function bondsOf(game, c, ch) {
  let friend = null, fv = 25, rival = null, rv = -15;
  for (const o of courtOf(c)) {
    if (o === ch || o === c.leader) continue;
    if (o.role === 'opposition' || o.role === 'dissident') continue;
    const b = bondBetween(game, ch, o);
    if (b > fv) { fv = b; friend = o; }
    if (b < rv) { rv = b; rival = o; }
  }
  return { friend, rival };
}

// ------------------------------------------------------------------ hooks called from characters.js

function onAppointed(game, c, ch, post) {
  if (!c.leader) return;
  rememberDeed(game, ch, 'appointed', c.leader, 15);
  if (ch.goal === 'faction' || ch.goal === 'power') ch.frust = 0;
  // The ambitious who wanted the post remember being passed over.
  const cand = c.candidates && c.candidates[post] ? c.candidates[post].list : [];
  for (const o of cand) if (o !== ch && o.ambition > 55) rememberDeed(game, o, 'passedOver', c.leader, -8);
}

function onDismissed(game, c, ch) {
  if (!c.leader) return;
  rememberDeed(game, ch, 'dismissed', c.leader, -35);
  for (const o of courtOf(c)) {
    if (o === ch || o === c.leader || o.role === 'opposition' || o.role === 'dissident') continue;
    if (bondBetween(game, o, ch) > 25) rememberDeed(game, o, 'friendDismissed', c.leader, -10);
  }
}

function onCharacterAction(game, c, ch, action) {
  if (!c.leader) return;
  if (action === 'honor') rememberDeed(game, ch, 'honored', c.leader, 20);
  else if (action === 'arrest') rememberDeed(game, ch, 'arrested', c.leader, -60);
  else if (action === 'smear') rememberDeed(game, ch, 'smeared', c.leader, -30);
}

// A schemer's claim on the succession: their ambition, charisma and friends at court.
function successionClaim(c, ch) {
  let s = ch.ambition + ch.skills.cha * 4;
  if (ch.goal === 'power') s += 25;
  if (ch.schemeAllies) s += ch.schemeAllies * 8;
  return s;
}

function goalAggression(c) {
  const L = c.leader;
  if (!L || !L.goal) return 1;
  return L.goal === 'glory' ? 1.2 : L.goal === 'order' ? 0.85 : 1;
}

// ------------------------------------------------------------------ the quarterly tick

function tickAgency(game, c) {
  if ((game.month + c.id) % 3 !== 0) return;
  const court = courtOf(c);
  for (const ch of court) {
    ensureAgency(game, ch);
    const [sat] = goalSatisfaction(game, c, ch);
    ch.goalSat += (sat - ch.goalSat) * 0.35;
    ch.frust = ch.goalSat < -0.3 ? (ch.frust || 0) + 1 : Math.max(0, (ch.frust || 0) - 2);
    // A goal long fulfilled, or long out of reach, gives way to a new one.
    if (game.month - (ch.goalSince || 0) > 120 && game.rng.chance(0.08)) { const old = ch.goal; ch.goal = pickGoal(game, ch); ch.goalSince = game.month; if (ch.goal !== old) { ch.goalSat = 0; ch.frust = 0; } }
    // The officers won over this quarter (saved: a succession between quarters still reads them).
    if (ch.schemeAllies) delete ch.schemeAllies;
  }
  const L = c.leader;
  for (const ch of court) ch.opL = ch === L ? 100 : opinionOf(game, c, ch, L);

  // Riches: money really leaves the treasury, in proportion to the post and to how
  // corrupt the state already is. It ends up in the character's pocket.
  // The finance minister's audits stop part of it, except their own (cabinetFx, characters.js).
  const fin = c.cabinet ? c.cabinet.finance : null, audit = c.cabinet && typeof cabinetFx === 'function' ? cabinetFx(c).audit : 0;
  for (const ch of court) {
    if (ch.goal !== 'wealth') continue;
    const inPower = ch === L || ch.role === 'minister' || ch.role === 'general';
    if (!inPower) continue;
    const rate = (ch === L ? 0.0012 : ch.post === 'finance' ? 0.0008 : 0.0004) * clamp(c.corruption / 40, 0.2, 2) * (ch === fin ? 1 : clamp(1 - audit, 0.3, 1.7));
    const take = rate * (c.gdpNom || c.gdp) / 4;
    if (typeof adjustTreasury === 'function') adjustTreasury(game, c, -take);
    else c.treasury -= take;
    ch.wealth = (ch.wealth || 0) + take;
  }

  // Schemers: a power-seeker who thinks little of the leader works on the officers,
  // turning the general who likes them best against the regime.
  const autocracy = GOVS[c.gov].elections !== 'free';
  for (const ch of court) {
    if (ch.goal !== 'power' || ch === L || ch.opL > -10) continue;
    if (ch.role !== 'minister' && ch.role !== 'heir') continue;
    let best = null, bv = 10;
    for (const g of c.generals || []) { const b = bondBetween(game, g, ch); if (b > bv) { bv = b; best = g; } }
    if (!best) continue;
    // Favor decays 5% a month, so this settles around −10 (−5 in a democracy) while the scheming lasts.
    best.favor -= autocracy ? 1.5 : 0.75;
    ch.schemeAllies = (ch.schemeAllies || 0) + 1;
    ch.scheming = game.month;
  }

  // Ministers who have seen their cause ignored for years, and who don't think much
  // of the leader, resign. Their faction takes it as a slight.
  for (const post of POST_KEYS) {
    const ch = c.cabinet[post];
    if (!ch || (ch.frust || 0) < 8 || ch.opL > -15) continue;
    if (!game.rng.chance(0.3)) continue;
    resignMinister(game, c, post, ch);
  }
}

function resignMinister(game, c, post, ch) {
  c.cabinet[post] = null;
  if (ch.faction && c.factions[ch.faction] != null) c.factions[ch.faction] = clamp(c.factions[ch.faction] - 5, 0, 100);
  if (c.leader) rememberDeed(game, ch, 'resigned', c.leader, -15);
  ch.frust = 0;
  const why = ch.goal === 'faction' && FACTIONS[ch.faction] ? `over the government's neglect of the ${FACTIONS[ch.faction].name.toLowerCase()}` : `over the government's direction`;
  let where = '';
  if (GOVS[c.gov].party === 'multi') {
    // They cross to the opposition party closest to their politics, and lead it if they outshine its leader.
    let best = null, bd = Infinity;
    for (const p of c.parties) { if (p.id === c.rulingParty) continue; const d = ideoDist(ch.ideo, p); if (d < bd) { bd = d; best = p; } }
    if (best && (!best.leader || ch.skills.cha > best.leader.skills.cha)) {
      ch.role = 'opposition'; ch.post = null; ch.party = best.id; ch.loyalty = 20; best.leader = ch;
      where = ` and takes over the ${best.name}`;
    }
  } else if (GOVS[c.gov].party === 'single' && (c.dissidents || []).length < 3 && ch.ambition > 50) {
    ch.role = 'dissident'; ch.post = null; ch.loyalty = 5; ch.popularity = Math.max(ch.popularity || 0, 10);
    c.dissidents.push(ch);
    where = ' and goes into opposition';
  }
  logNews(game, `${c.name}: ${CABINET_POSTS[post].name} ${ch.name} resigns ${why}${where}.`, 'gov', [c.id]);
  if (isPlayer(game, c)) toastPlayer(game, `${CABINET_POSTS[post].name} ${ch.name} has resigned ${why}${where}. The post is vacant.`, 'bad');
}

// Text for the interface: what they want, how it's going, and why they feel as they do about the leader.
function goalText(game, c, ch) {
  if (!ch.goal) return '';
  const [, why] = goalSatisfaction(game, c, ch);
  const s = ch.goalSat || 0;
  const mood = s > 0.3 ? 'content' : s < -0.3 ? ((ch.frust || 0) >= 6 ? 'fed up' : 'frustrated') : 'watching';
  return { name: GOALS[ch.goal].name, icon: GOALS[ch.goal].icon, desc: GOALS[ch.goal].desc, why, mood, cls: s > 0.3 ? 'good' : s < -0.3 ? 'bad' : '' };
}
