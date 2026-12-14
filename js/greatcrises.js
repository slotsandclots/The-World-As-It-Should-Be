'use strict';
// Great-power crises (ROADMAP item 16b, first pass, before spheres of influence).
//
// A crisis is a dispute between great powers over a third nation, fought with notes, newspapers and
// staff talks before any shot. It grows out of what the simulation already records:
//   kin   a great power's people live in a smaller nation's provinces (its nationalist claims, peoples.js),
//         and worse, that nation hounds them (persecution, or a deportation or massacre in the chronicle);
//   debt  a smaller nation has defaulted on what it owed a great power (the default in the chronicle,
//         the foreign debts still on its books, payments.js).
// The great power with the grievance (the challenger) makes a demand on the smaller nation (the object):
// hand over the provinces where its people live, or pay what it owes. It becomes a crisis only when
// another great power has a stake in the object and stands behind it (the protector): an alliance or a
// pact, trade that runs through the object, loans to it, kin, or a rivalry with the challenger. Without
// one, nothing happens here: a claim with no power behind the other side stays between the two nations.
//
// Sides. Every other great power weighs both sides by the same stakes (`crisisStakes`): its alliances and
// blocs, kin, its trade and its loans, and how it gets on with each leader (relations, which carry the
// diplomatic memory of chronicle.js). A power with a clear stake takes a side; one friendly with both may
// mediate. Each stake is kept with its reasons, so the news and the dialogs can say why.
//
// Stages. Every few months each side's leader chooses, the player as every AI government: stand firm,
// offer a conference, or back down. They weigh the same things: what they stand to win or lose (their
// stake), the odds if it comes to war (the sides' strength), their appetite (the regime, the leader, the
// nationalist movement, revanchism), and what war would cost (trade with the other side, war weariness,
// unrest at home, a war already being fought). Backing down costs more where the press is free, and more
// each time the government has stood firm in public (it has tied its own hands).
// The crisis ends one of three ways:
//   conference  terms follow the balance of strength: provinces ceded, autonomy for the claimed
//               provinces, or a settlement paid through the reparations ledger; then five years of truce
//               between the sides, and a mediator, if any, is remembered for it; the side that came away
//               with little loses face at home, up to half of a back-down (so it is no free way out);
//   back-down   the side that yields: its leader's government loses legitimacy (more under a free press),
//               the officers and the nationalists are angry, a wound feeds revanchism, and the winners are
//               remembered for it; a protector that yields abandons the object, which must give way alone;
//   war         the challenger declares war on the object and the great powers that took sides join at
//               once, so the war starts with both coalitions formed (and can grow into a world war).
//
// Records (chronicle.js): powerCrisis (who stood where), ceded, backDown, abandoned, stoodBy, stoodAgainst,
// and the existing mediated; diplomatic memory reads them, so a power remembers who stood by it.
//
// game.crises = [{ id, cause, object, claimant, protector, a: [ids], b: [ids], stakes: { id: { side, w, why } },
//   mediator, start, stage, next, heat, choice: { id: 'firm'|'confer'|'back' }, stands: { id: firm stands },
//   provs, end, outcome, by, terms, war }]
// game.crisisRs: this system's own random stream, so nothing else in the world is reshuffled by it.

const GPCRISIS = {
  OPEN: 0.12,         // monthly chance of a demand, per unit of a great power's grievance and appetite
  PROTECT: 1.0,       // the stake a protector needs in the object (net of its stake in the challenger)
  SIDE: 0.8,          // the stake another great power needs to take a side (net of its stake in the other)
  FACE: 0.5,          // a conference that gives a side's demand away costs it this share of a back-down's shame
  TIED: 0.4,          // each public stand makes a later climb-down this much dearer (audience costs)
  STAGE_MONTHS: 3,    // months between the leaders' choices
  STAGES: 4,          // choices before the deadline (the last stage is the deadline itself)
  TRUCE: 5 * RHYTHM.YEAR, // a conference binds both sides to peace this long
  BACK_TRUCE: 3 * RHYTHM.YEAR, // a back-down: no war between the challenger and the object this long
  COOLDOWN: 8 * RHYTHM.YEAR,   // the same challenger and object again only after this long
  REST: 3 * RHYTHM.YEAR,       // a player who let a grievance rest is not asked about it again for this long
  DEBT_YEARS: 8,      // a default is a grievance this long
  SETTLE: 0.03,       // a debt settlement: up to this share of the debtor's yearly GDP, paid over five years
  SETTLE_MONTHS: 5 * RHYTHM.YEAR,
  CEDE: 2,            // at most this many provinces change hands at a conference
  KEEP: 40,           // past crises kept
  NOISE: 0.15,        // how far a government's reading of the odds strays from the numbers
  BOIL: 85,           // a crisis this hot when the leaders choose is at its deadline
};

const GPCRISIS_CHOICES = {
  firm: { name: 'Stand firm', short: 'stands firm' },
  confer: { name: 'Offer a conference', short: 'proposes a conference' },
  back: { name: 'Back down', short: 'backs down' },
};

function crisisRng(game) {
  if (!game._crisisRng) {
    const r = makeRng(String(game.seed) + '|gpcrises');
    if (game.crisisRs != null) r.setState(game.crisisRs);
    Object.defineProperty(game, '_crisisRng', { value: r, writable: true, configurable: true, enumerable: false });
  }
  return game._crisisRng;
}
function crisisChance(game, p) { const r = crisisRng(game), v = r.chance(clamp(p, 0, 1)); game.crisisRs = r.getState(); return v; }
function crisisNoise(game) { const r = crisisRng(game), v = r.normal(); game.crisisRs = r.getState(); return v * GPCRISIS.NOISE; }
function crisisStat(game, k) { const S = game.stats.gpCrises = game.stats.gpCrises || {}; S[k] = (S[k] || 0) + 1; }

function activeCrises(game) { return (game.crises || []).filter(cr => cr.end == null); }
function crisisById(game, id) { return (game.crises || []).find(cr => cr.id === id) || null; }
function crisisOf(game, id) { return activeCrises(game).find(cr => cr.a.includes(id) || cr.b.includes(id)) || null; }
function crisisSide(cr, id) { return cr.a.includes(id) ? 'a' : cr.b.includes(id) ? 'b' : null; }
function crisisLeader(cr, side) { return side === 'a' ? cr.claimant : cr.protector; }

// ------------------------------------------------------------------ trade and debts between nations

// Each nation's trade with each partner (a year's value both ways, smoothed), and its total; cached for the month.
function crisisTrade(game) {
  if (game._crisisTrade && game._crisisTrade.m === game.month) return game._crisisTrade;
  const pair = new Map(), tot = {};
  const T = typeof flowTable === 'function' ? flowTable(game) : {};
  for (const k in T) {
    const i = k.indexOf(':'), j = k.indexOf(':', i + 1);
    const a = +k.slice(0, i), b = +k.slice(i + 1, j), v = T[k][1];
    if (!(v > 0)) continue;
    const key = a < b ? a * 4096 + b : b * 4096 + a;
    pair.set(key, (pair.get(key) || 0) + v);
    tot[a] = (tot[a] || 0) + v; tot[b] = (tot[b] || 0) + v;
  }
  const r = { m: game.month, pair, tot };
  Object.defineProperty(game, '_crisisTrade', { value: r, writable: true, configurable: true, enumerable: false });
  return r;
}
// The share of a's trade that is with b (0-1).
function tradeShareWith(game, a, b) {
  const T = crisisTrade(game), t = T.tot[a] || 0;
  return t > 0 ? (T.pair.get(a < b ? a * 4096 + b : b * 4096 + a) || 0) / t : 0;
}
// The share of a's trade that is with any of the nations in ids.
function tradeShareWithAll(game, a, ids) { let s = 0; for (const b of ids) if (b !== a) s += tradeShareWith(game, a, b); return Math.min(1, s); }
// What debtor X owes lender L, as a share of X's output, and as a share of all L has lent abroad.
function debtTies(game, X, L) {
  const owed = (X.extDebt && X.extDebt[L.id]) || 0;
  if (!(owed > 0)) return { owed: 0, ofDebtor: 0, ofLender: 0 };
  const lent = typeof extAssetsOf === 'function' ? extAssetsOf(game, L) : owed;
  return { owed, ofDebtor: owed / Math.max(1e-6, X.gdp), ofLender: owed / Math.max(1e-9, lent) };
}

// ------------------------------------------------------------------ causes

// Recent removals (X drove out C's kin) and defaults (X defaulted on what it owed C), as "X:C" keys, read once a
// month from the end of the chronicle (records are kept in order).
function crisisGrudges(game) {
  if (game._crisisGrudges && game._crisisGrudges.m === game.month && game._crisisGrudges.n === (game.chronicle || []).length) return game._crisisGrudges;
  const ch = game.chronicle || [], removal = new Set(), dflt = new Set();
  const since = game.month - Math.max(10, GPCRISIS.DEBT_YEARS) * RHYTHM.YEAR;
  for (let i = ch.length - 1; i >= 0 && ch[i].m >= since; i--) {
    const r = ch[i];
    if (r.t === 'removal' && r.a.length > 1) removal.add(r.a[0] + ':' + r.a[1]);
    else if ((r.t === 'default' || r.t === 'loanDefault') && r.m >= game.month - GPCRISIS.DEBT_YEARS * RHYTHM.YEAR) for (let j = 1; j < r.a.length; j++) dflt.add(r.a[0] + ':' + r.a[j]);
  }
  const out = { m: game.month, n: ch.length, removal, dflt };
  Object.defineProperty(game, '_crisisGrudges', { value: out, writable: true, configurable: true, enumerable: false });
  return out;
}

// What great power C holds against nation X, if anything: { cause, w, why, provs }.
function crisisGrievance(game, C, X) {
  const G = crisisGrudges(game);
  let kin = null, debt = null;
  const provs = (C.claims || []).filter(pid => game.world.provinces[pid].owner === X.id);
  if (provs.length) {
    let w = 0.5 + 0.3 * Math.min(3, provs.length);
    const why = [`${provs.length} province${provs.length > 1 ? 's' : ''} of ${X.name} ${provs.length > 1 ? 'are' : 'is'} home to its people`];
    const hounded = X.laws && X.laws.citizenship === 'persecution';
    if (hounded) { w += 0.4; why.push(`${X.name} persecutes them`); }
    if (G.removal.has(X.id + ':' + C.id)) { w += 0.6; why.push(`${X.name} has driven them out`); }
    kin = { cause: 'kin', w, why, provs };
  }
  const since = game.month - GPCRISIS.DEBT_YEARS * RHYTHM.YEAR;
  const defaulted = G.dflt.has(X.id + ':' + C.id) || (X.extDefaulted != null && X.extDefaulted >= since && (X.extDebt || {})[C.id] > 0);
  if (defaulted) {
    const t = debtTies(game, X, C);
    debt = { cause: 'debt', w: 0.6 + clamp(t.ofLender * 2, 0, 0.8), why: [`${X.name} defaulted on what it owed`], provs: [] };
  }
  if (kin && debt) return kin.w >= debt.w ? kin : debt;
  return kin || debt;
}

// A government's appetite for a quarrel (0.5 and up): the regime, the leader, the nationalists, the wound of a lost war.
function crisisHawk(c) {
  const nat = c.movements && c.movements.nationalist ? c.movements.nationalist.support || 0 : 0;
  return 0.5 + clamp(GOVS[c.gov].aggression * leaderAggression(c) * 2, 0, 1.2) + clamp(nat / 40, 0, 0.6) + clamp(c.revanchism || 0, 0, 0.6);
}
// What holds it back: trade with the other side, war weariness, unrest, a war already being fought.
function crisisDove(game, c, others) {
  return tradeShareWithAll(game, c.id, others) * 1.5 + warWeariness(c) + (c.stability < 40 ? (40 - c.stability) / 40 : 0) + (isAtWar(game, c.id) ? 0.6 : 0);
}

// How much great power G cares about each side of a dispute between claimant C and object X (with D its
// protector, if known): { a: { w, why }, b: { w, why } }. Read-only.
function crisisStakes(game, G, C, X, D, cause) {
  const a = { w: 0, why: [] }, b = { w: 0, why: [] };
  const add = (s, w, why) => { if (w > 0.01) { s.w += w; s.why.push(why); } };
  const leaders = [C, X].concat(D ? [D] : []);
  const ally = o => G.allies.includes(o.id);
  const bloc = militaryBloc(game, G.id);
  if (ally(C)) add(a, 1.5, `allied to ${C.name}`);
  if (ally(X)) add(b, 1.5, `allied to ${X.name}`);
  if (D && D !== G && ally(D)) add(b, 1.2, `allied to ${D.name}`);
  if (bloc && bloc.members.includes(C.id)) add(a, 0.8, `in the ${bloc.name} with ${C.name}`);
  if (bloc && (bloc.members.includes(X.id) || (D && D !== G && bloc.members.includes(D.id)))) add(b, 0.8, `in the ${bloc.name} with ${bloc.members.includes(X.id) ? X.name : D.name}`);
  if (X.overlord === G.id) add(b, 2, `${X.name} is its ${SUBJECT_TYPES[X.subjectType] ? SUBJECT_TYPES[X.subjectType].name.toLowerCase() : 'subject'}`);
  if (typeof kinNations === 'function' && game.cultures) {
    if (kinNations(game, G, C)) add(a, 0.4, `kin to ${C.name}`);
    if (kinNations(game, G, X)) add(b, 0.5, `kin to ${X.name}`);
  }
  if (G !== C && claimsOn(game, G, X.id) > 0) add(a, 0.3, `its own people live in ${X.name}`);
  // Trade: the object's market and goods; a power that trades heavily with the object wants it whole.
  const tX = tradeShareWith(game, G.id, X.id);
  add(b, clamp((tX - 0.04) * 5, 0, 1), `${Math.round(tX * 100)}% of its trade is with ${X.name}`);
  // Loans: in a kin dispute a lender wants its debtor whole; in a debt dispute every lender wants to be paid.
  const d = debtTies(game, X, G);
  if (d.owed > 0 && d.ofDebtor > 0.005) add(cause === 'debt' ? a : b, clamp(d.ofLender * 1.2 + d.ofDebtor * 4, 0, 0.9), `${X.name} owes it ${Math.round(d.ofDebtor * 1000) / 10}% of its output`);
  // How it gets on with each leader (relations carry what was done between them: chronicle.js memory).
  const rC = relation(game, G.id, C.id), rB = D && D !== G ? (relation(game, G.id, D.id) + relation(game, G.id, X.id)) / 2 : relation(game, G.id, X.id);
  const diff = (rC - rB) / 60;
  if (diff > 0) add(a, Math.min(1, diff), `closer to ${C.name} than to ${D && D !== G ? D.name : X.name}`);
  else add(b, Math.min(1, -diff), `closer to ${D && D !== G ? D.name : X.name} than to ${C.name}`);
  if (leaders.every(o => o !== G) && isGreatPower(game, G.id) && relation(game, G.id, C.id) < -10 && strength(C) > strength(G) * 0.5) add(b, 0.4, `wary of ${C.name}`);
  return { a, b };
}

// The protector: the great power (other than the claimant) with the largest stake in the object's side.
function findProtector(game, C, X, cause) {
  let best = null;
  for (const id of greatPowers(game)) {
    const G = game.countries[id];
    if (!G || !G.alive || id === C.id || id === X.id || G.overlord != null || atWarWith(game, id, X.id) || crisisOf(game, id)) continue;
    if (G.allies.includes(C.id) || C.overlord === id) continue;
    const s = crisisStakes(game, G, C, X, null, cause), net = s.b.w - s.a.w;
    if (net >= GPCRISIS.PROTECT && (!best || net > best.net)) best = { G, net, why: s.b.why };
  }
  return best;
}

// ------------------------------------------------------------------ opening

function tickGreatCrises(game) {
  game.crises = game.crises || [];
  for (const cr of activeCrises(game)) tickCrisis(game, cr);
  if (game.month < 12 || activeCrises(game).length >= 2) return;
  for (const id of greatPowers(game)) {
    const C = game.countries[id];
    if (!C || !C.alive || C.overlord != null || isAtWar(game, id) || crisisOf(game, id) || C.stability < 35 || C.monthsInRegime < 6) continue;
    if (id === game.player) { offerPlayerDemand(game, C); continue; }
    const cand = crisisCandidates(game, C);
    if (!cand.length) continue;
    const pick = cand.sort((x, y) => y.g.w - x.g.w)[0];
    const P = findProtector(game, C, pick.X, pick.g.cause);
    if (!P || !crisisChance(game, perStepChance(demandChance(game, C, pick.X, P.G, pick.g)))) continue;
    openCrisis(game, C, pick.X, P.G, pick.g);
    if (activeCrises(game).length >= 2) return;
  }
}

// The nations C has a grievance against that could be a crisis: not a great power, not its own subject or
// ally, not already at war or under truce with it, and no crisis between them lately.
function crisisCandidates(game, C) {
  const out = [];
  for (const X of game.countries) {
    if (!X.alive || X.id === C.id || X.overlord === C.id || C.allies.includes(X.id) || isGreatPower(game, X.id) || isAtWar(game, X.id) || hasTruce(game, C.id, X.id) || crisisOf(game, X.id)) continue;
    if ((game.crises || []).some(cr => cr.claimant === C.id && cr.object === X.id && game.month - (cr.end == null ? game.month : cr.end) < GPCRISIS.COOLDOWN)) continue;
    const g = crisisGrievance(game, C, X);
    if (g) out.push({ X, g });
  }
  return out;
}

// The player as a great power with a grievance: the same chance, put as a question (never decided for them).
function offerPlayerDemand(game, C) {
  if (game.pending.some(p => p.type === 'powerCrisis')) return;
  // A grievance the player chose to let rest is not raised again for a while (c.crisisRested: { object id: month }).
  const rested = C.crisisRested || {};
  const cand = crisisCandidates(game, C).filter(x => !(rested[x.X.id] != null && game.month - rested[x.X.id] < GPCRISIS.REST));
  if (!cand.length) return;
  const pick = cand.sort((x, y) => y.g.w - x.g.w)[0];
  const P = findProtector(game, C, pick.X, pick.g.cause);
  if (!P || !crisisChance(game, perStepChance(demandChance(game, C, pick.X, P.G, pick.g)))) return;
  game.pending.push({ type: 'powerCrisis', role: 'demand', object: pick.X.id, protector: P.G.id, cause: pick.g.cause, why: pick.g.why, provs: pick.g.provs, protectorWhy: P.why });
}

// The monthly chance that great power C makes its demand on X with D standing behind X: its grievance, its
// appetite, and how it reads its odds against the two of them (a government does not pick a quarrel it expects
// to lose; a bold one reads the odds in its own favor).
function demandChance(game, C, X, D, g) {
  const win = crisisWinOdds(game, { a: [C.id], b: [X.id, D.id] }, 'a');
  const seen = clamp(win + 0.2 * (crisisHawk(C) - 1), 0, 1);
  return GPCRISIS.OPEN * g.w * crisisHawk(C) * clamp((seen - 0.2) * 2.5, 0, 1.5);
}

function openCrisis(game, C, X, D, g) {
  const cr = { id: game.nextCrisisId = (game.nextCrisisId || 0) + 1, cause: g.cause, why: g.why, object: X.id, claimant: C.id, protector: D.id,
    a: [C.id], b: [X.id, D.id], stakes: {}, mediator: null, start: game.month, stage: 0, next: game.month + GPCRISIS.STAGE_MONTHS, heat: 15, choice: {}, provs: g.provs.slice(),
    end: null, outcome: null, by: null, terms: null, war: null };
  cr.stakes[C.id] = { side: 'a', w: g.w, why: g.why };
  const sD = crisisStakes(game, D, C, X, null, g.cause);
  cr.stakes[D.id] = { side: 'b', w: Math.max(GPCRISIS.PROTECT, sD.b.w - sD.a.w), why: sD.b.why };
  cr.stakes[X.id] = { side: 'b', w: g.w + 1, why: ['its own land and honor'] };
  game.crises.push(cr);
  if (game.crises.length > GPCRISIS.KEEP + 2) { const past = game.crises.filter(x => x.end != null); if (past.length) game.crises.splice(game.crises.indexOf(past[0]), 1); }
  crisisStat(game, 'opened'); crisisStat(game, g.cause);
  addRel(game, C.id, X.id, -15); addRel(game, C.id, D.id, -10);
  const demand = g.cause === 'kin' ? `the provinces where its people live (${g.provs.map(pid => game.world.provinces[pid].name).slice(0, 3).join(', ')})` : 'the money it is owed';
  logNews(game, `CRISIS: ${C.name} demands ${demand} from ${X.name}, because ${g.why.join(' and ')}. ${D.name} stands behind ${X.name}: ${(cr.stakes[D.id].why[0] || 'its interests are at stake')}.`, 'diplo', [C.id, X.id, D.id]);
  // The other great powers take sides, or not.
  for (const id of greatPowers(game)) {
    if (id === C.id || id === D.id || id === X.id) continue;
    const G = game.countries[id];
    if (!G.alive || G.overlord != null || crisisOf(game, id)) continue;
    const s = crisisStakes(game, G, C, X, D, g.cause);
    const side = s.a.w - s.b.w >= GPCRISIS.SIDE && s.a.w >= 1 ? 'a' : s.b.w - s.a.w >= GPCRISIS.SIDE && s.b.w >= 1 ? 'b' : null;
    const otherSides = side === 'a' ? [X.id, D.id] : [C.id];
    if (side && otherSides.some(o => G.allies.includes(o))) continue; // never against an ally
    if (id === game.player) {
      if (side) game.pending.push({ type: 'powerCrisis', role: 'side', crisis: cr.id, side, why: s[side].why });
      continue;
    }
    if (side) takeCrisisSide(game, cr, id, side, s[side].w - s[side === 'a' ? 'b' : 'a'].w, s[side].why);
    // A power friendly with both leaders, with no side of its own, offers to mediate.
    else if (!side && cr.mediator == null && id !== game.player && relation(game, id, C.id) > 10 && relation(game, id, D.id) > 10) cr.mediator = id;
  }
  chronicle(game, 'powerCrisis', [C.id, X.id, D.id].concat(cr.a.slice(1), cr.b.slice(2)), 0.5, { id: cr.id, cause: g.cause, a: cr.a.slice(), b: cr.b.slice() });
  notifyCrisis(game, cr, 'open');
  // The object answers first: give way at once, or trust its protector.
  if (X.id === game.player) game.pending.push({ type: 'powerCrisis', role: 'object', crisis: cr.id });
  else if (crisisWinOdds(game, cr, 'b') < 0.25) { endCrisis(game, cr, 'yielded', X.id); return cr; }
  askLeaders(game, cr);
  return cr;
}

function takeCrisisSide(game, cr, id, side, w, why) {
  if (cr.a.includes(id) || cr.b.includes(id)) return;
  cr[side].push(id);
  cr.stakes[id] = { side, w: Math.max(0.5, w), why };
  const lead = crisisLeader(cr, side), other = crisisLeader(cr, side === 'a' ? 'b' : 'a');
  addRel(game, id, lead, 5); addRel(game, id, other, -8);
  chronicle(game, 'stoodBy', [id, lead], 0.4, { crisis: cr.id });
  chronicle(game, 'stoodAgainst', [id, other], 0.3, { crisis: cr.id });
  logNews(game, `${game.countries[id].name} takes the side of ${game.countries[lead].name} in the crisis over ${game.countries[cr.object].name}: ${why[0] || 'its interests are at stake'}.`, 'diplo', [id, lead, other]);
}

// ------------------------------------------------------------------ the stages

// The chance each side would win a war fought now, by the strength of its members.
function crisisWinOdds(game, cr, side) {
  const live = ids => ids.filter(id => game.countries[id] && game.countries[id].alive);
  const P = sideStrength(game, live(cr[side])), Q = sideStrength(game, live(cr[side === 'a' ? 'b' : 'a']));
  const r = P / Math.max(0.001, Q);
  return r * r / (1 + r * r);
}

// How a side's leader values each choice, by the same numbers for the player and every AI government.
// Returns { firm, confer, back, parts } (read-only).
function crisisValues(game, cr, id) {
  const c = game.countries[id], side = crisisSide(cr, id), other = side === 'a' ? 'b' : 'a';
  const stake = (cr.stakes[id] || { w: 1 }).w, win = crisisWinOdds(game, cr, side);
  const hawk = crisisHawk(c), dove = crisisDove(game, c, cr[other]);
  // A bold government reads the odds in its own favor, and wants all of its demand rather than a share.
  const bold = hawk - 1, seen = clamp(win + 0.2 * bold, 0.02, 0.98);
  const press = typeof pressStrength === 'function' ? pressStrength(c) : 0.5;
  // Each time a government has stood firm in public it has tied its own hands: giving way after that costs more.
  const tied = 1 + GPCRISIS.TIED * ((cr.stands || {})[id] || 0);
  const shame = (0.4 + 0.8 * press + (c.movements && c.movements.nationalist ? (c.movements.nationalist.support || 0) / 60 : 0)) * tied;
  const mediated = cr.mediator != null ? 0.2 : 0;
  // A conference settles by the balance, so it is no free way out: the side that comes away with little of
  // what it stood for loses face at home, up to half of what backing down would cost.
  const face = crisisFace(game, cr, side) * GPCRISIS.FACE * stake * 0.5 * shame;
  // Standing firm is worth what a war would be (the odds as it sees them, less what war would cost it); before
  // the deadline it is also a bluff that may make the other side give way, worth more to a bolder government.
  const war = stake * (2 * seen - 1) + 0.3 * bold - dove - 0.2;
  return {
    firm: war + (cr.final ? 0 : 0.25 * hawk), war,
    // A conference needs the crisis to have run hot for a while: early on, offering one reads as weakness.
    confer: stake * (seen - 0.5) + 0.1 + mediated - 0.3 * clamp(1 - cr.heat / 60, 0, 1) - 0.15 * bold - face,
    back: -stake * 0.5 * shame - 0.1,
    parts: { stake, win, seen, hawk, dove, press, shame, face, tied },
  };
}
// How much of a side's cause a conference would give away (0-1), from the terms the balance would bring:
// the challenger loses what it does not get, the protector what the challenger does.
function crisisGain(t) {
  return t.kind === 'cede' ? 1 : t.kind === 'autonomy' ? 0.5 : t.kind === 'settle' ? t.share : 0;
}
function crisisFace(game, cr, side, terms) {
  const g = crisisGain(terms || crisisTerms(game, cr, crisisWinOdds(game, cr, 'a')));
  return side === 'a' ? 1 - g : g;
}
function crisisAiChoice(game, cr, id) {
  const v = crisisValues(game, cr, id);
  const opts = ['firm', 'confer', 'back'].map(k => [k, v[k] + crisisNoise(game)]);
  // The challenger may hold out for its demand, but it does not offer to back down on the first day.
  if (cr.stage === 0) opts.splice(2, 1);
  return opts.sort((x, y) => y[1] - x[1])[0][0];
}

// Each stage: AI leaders choose now; a player leader is asked, and the stage waits for the answer.
function askLeaders(game, cr) {
  cr.choice = {};
  // The deadline: the last stage, or a crisis about to boil over. Standing firm then means war.
  cr.final = cr.stage >= GPCRISIS.STAGES - 1 || cr.heat >= GPCRISIS.BOIL;
  for (const side of ['a', 'b']) {
    const L = crisisLeader(cr, side);
    if (L === game.player) { game.pending.push({ type: 'powerCrisis', role: 'lead', crisis: cr.id, stage: cr.stage }); cr.asked = game.month; }
    else cr.choice[L] = crisisAiChoice(game, cr, L);
  }
}

function tickCrisis(game, cr) {
  const C = game.countries[cr.claimant], X = game.countries[cr.object], D = game.countries[cr.protector];
  if (!C.alive || !X.alive || !D.alive) { endCrisis(game, cr, 'overtaken', null); return; }
  if (atWarWith(game, C.id, X.id) || atWarWith(game, C.id, D.id)) { endCrisis(game, cr, 'overtaken', null); return; }
  for (const s of ['a', 'b']) cr[s] = cr[s].filter(id => game.countries[id].alive);
  if (cr.cause === 'kin' && !cr.provs.some(pid => game.world.provinces[pid].owner === X.id)) { endCrisis(game, cr, 'overtaken', null); return; }
  // The temperature: the press and the nationalists on both sides keep it rising; a leader standing firm, more.
  let dh = 2;
  for (const side of ['a', 'b']) {
    const L = game.countries[crisisLeader(cr, side)];
    dh += (typeof pressStrength === 'function' ? pressStrength(L) : 0.5) * 2 + (L.movements && L.movements.nationalist ? (L.movements.nationalist.support || 0) / 15 : 0);
    if (cr.last && cr.last[L.id] === 'firm') dh += 4;
  }
  cr.heat = clamp(cr.heat + perStep(dh), 0, 100);
  // A leader the player no longer plays chooses as any government; the player is asked again if the question
  // was lost (a save loaded mid-crisis keeps no pending questions), at most once a stage. A question still
  // unanswered a full stage past its deadline (nobody is there to answer it) is answered by the ministers, as
  // any government would choose, so the crisis does not wait for ever.
  for (const side of ['a', 'b']) {
    const L = crisisLeader(cr, side);
    if (cr.choice[L] != null) continue;
    if (L !== game.player) cr.choice[L] = crisisAiChoice(game, cr, L);
    else if (game.month >= cr.next + GPCRISIS.STAGE_MONTHS) {
      cr.choice[L] = crisisAiChoice(game, cr, L);
      game.pending = game.pending.filter(p => !(p.type === 'powerCrisis' && p.role === 'lead' && p.crisis === cr.id));
      toastPlayer(game, `With no word from the government, our ministers answer for us in the crisis over ${X.name}: we ${GPCRISIS_CHOICES[cr.choice[L]].name.toLowerCase()}.`, 'info');
    } else if (!game.pending.some(p => p.type === 'powerCrisis' && p.role === 'lead' && p.crisis === cr.id) && game.month - (cr.asked || 0) >= GPCRISIS.STAGE_MONTHS) {
      game.pending.push({ type: 'powerCrisis', role: 'lead', crisis: cr.id, stage: cr.stage }); cr.asked = game.month;
    }
  }
  if (game.month < cr.next) return;
  const lA = cr.claimant, lB = cr.protector;
  if (cr.choice[lA] == null || cr.choice[lB] == null) return; // waiting for the player
  settleStage(game, cr);
}

function settleStage(game, cr) {
  const lA = cr.claimant, lB = cr.protector, ca = cr.choice[lA], cb = cr.choice[lB];
  const last = !!cr.final;
  cr.stands = cr.stands || {};
  for (const L of [lA, lB]) if (cr.choice[L] === 'firm') cr.stands[L] = (cr.stands[L] || 0) + 1;
  cr.last = { [lA]: ca, [lB]: cb };
  if (ca === 'back') return endCrisis(game, cr, 'backDown', lA);
  if (cb === 'back') return endCrisis(game, cr, 'backDown', lB);
  if (ca === 'confer' && cb === 'confer') return endCrisis(game, cr, 'conference', null);
  // Neither yields. Past the deadline, or once the crisis is at a boil, the challenger goes to war or gives way.
  if (last) {
    if (ca === 'firm') return endCrisis(game, cr, 'war', null);
    return endCrisis(game, cr, 'backDown', lA);
  }
  const say = (id, k) => `${game.countries[id].name} ${GPCRISIS_CHOICES[k].short}`;
  logNews(game, `The crisis over ${game.countries[cr.object].name} deepens: ${say(lA, ca)}, ${say(lB, cb)}.`, 'diplo', [lA, lB, cr.object]);
  cr.stage++;
  cr.next = game.month + GPCRISIS.STAGE_MONTHS;
  askLeaders(game, cr);
}

// ------------------------------------------------------------------ endings

function endCrisis(game, cr, outcome, by) {
  cr.end = game.month; cr.outcome = outcome; cr.by = by;
  game.pending = game.pending.filter(p => !(p.type === 'powerCrisis' && p.crisis === cr.id));
  const C = game.countries[cr.claimant], X = game.countries[cr.object], D = game.countries[cr.protector];
  crisisStat(game, outcome === 'backDown' ? (by === cr.claimant ? 'backDownA' : 'backDownB') : outcome);
  if (outcome === 'overtaken') return;
  const all = cr.a.concat(cr.b);
  if (outcome === 'conference') {
    cr.terms = crisisTerms(game, cr, crisisWinOdds(game, cr, 'a'));
    const said = applyCrisisTerms(game, cr, cr.terms);
    for (const x of cr.a) for (const y of cr.b) if (game.countries[x].alive && game.countries[y].alive) game.truces[truceKey(x, y)] = Math.max(truceUntil(game, x, y), game.month + GPCRISIS.TRUCE);
    const M = cr.mediator != null ? game.countries[cr.mediator] : null;
    if (M && M.alive) chronicle(game, 'mediated', [M.id, C.id, D.id], 0.4, { crisis: cr.id });
    chronicle(game, 'crisisConference', all, 0.5, { crisis: cr.id, terms: cr.terms });
    // The side that came away with little loses face at home, as in a back-down but less.
    const lost = [];
    for (const [side, L, won] of [['a', C, cr.b], ['b', D, cr.a]]) {
      const f = crisisFace(game, cr, side, cr.terms) * GPCRISIS.FACE;
      if (f >= 0.1 && L.alive) { crisisHumiliation(game, cr, L, won, f); if (f >= 0.25) lost.push(L.name); }
    }
    logNews(game, `A conference${M ? ` called by ${M.name}` : ''} settles the crisis over ${X.name}: ${said}. The powers that took part are bound to five years of peace with each other.${lost.length ? ` A setback for the government of ${lost.join(' and ')}.` : ''}`, 'diplo', all);
  } else if (outcome === 'backDown' || outcome === 'yielded') {
    const side = outcome === 'yielded' ? 'b' : crisisSide(cr, by), winners = side === 'a' ? cr.b : cr.a;
    const L = game.countries[by];
    if (side === 'a') {
      // The challenger gives way: the demand is dropped.
      cr.terms = { kind: 'none' };
      game.truces[truceKey(C.id, X.id)] = Math.max(truceUntil(game, C.id, X.id), game.month + GPCRISIS.BACK_TRUCE);
      logNews(game, `${C.name} backs down in the crisis over ${X.name} and drops its demand. ${D.name} has called its bluff.`, 'diplo', all);
    } else {
      // The object gives way, alone (its protector backed down) or of its own accord: the demand is met.
      cr.terms = crisisTerms(game, cr, Math.max(0.65, crisisWinOdds(game, cr, 'a')));
      const said = applyCrisisTerms(game, cr, cr.terms);
      game.truces[truceKey(C.id, X.id)] = Math.max(truceUntil(game, C.id, X.id), game.month + GPCRISIS.BACK_TRUCE);
      if (outcome === 'backDown') {
        chronicle(game, 'abandoned', [D.id, X.id], 0.6, { crisis: cr.id });
        logNews(game, `${D.name} backs down in the crisis over ${X.name} and leaves it to its fate: ${said}.`, 'diplo', all);
      } else logNews(game, `${X.name} gives way to ${C.name} rather than risk a war: ${said}.`, 'diplo', all);
    }
    crisisHumiliation(game, cr, L, winners);
  } else if (outcome === 'war') {
    const war = declareWar(game, C.id, X.id);
    war.crisis = cr.id;
    cr.war = war.id;
    // The powers that took sides join at once (never against an ally, never twice).
    const free = (id, enemies) => game.countries[id].alive && !sideOf(war, id) && !enemies.some(o => game.countries[id].allies.includes(o));
    for (const id of cr.a) if (free(id, war.b)) joinWar(game, war, id, 'a');
    for (const id of cr.b) if (free(id, war.a)) {
      if (id !== game.player) joinWar(game, war, id, 'b');
      else if (!game.pending.some(p => p.type === 'allyCall' && p.warId === war.id)) game.pending.push({ type: 'allyCall', warId: war.id, ally: X.id, enemy: C.id });
    }
    logNews(game, `The crisis over ${X.name} ends in war: ${war.a.map(id => game.countries[id].name).join(', ')} against ${war.b.map(id => game.countries[id].name).join(', ')}.`, 'war', war.a.concat(war.b));
  }
  notifyCrisis(game, cr, 'end');
}

// What a settlement gives the challenger, by its odds of winning a war (0-1).
function crisisTerms(game, cr, win) {
  const X = game.countries[cr.object], C = game.countries[cr.claimant];
  if (cr.cause === 'debt') {
    const share = clamp((win - 0.2) * 1.5, 0.2, 1);
    return { kind: 'settle', share, total: X.gdp * GPCRISIS.SETTLE * share };
  }
  const provs = cr.provs.filter(pid => { const p = game.world.provinces[pid]; return p.owner === X.id && pid !== X.capital; });
  // Where its own people are the largest share first.
  provs.sort((p, q) => ((game.world.provinces[q].cult || {})[C.culture] || 0) - ((game.world.provinces[p].cult || {})[C.culture] || 0));
  if (win >= 0.6) {
    const cede = provs.filter(pid => ((game.world.provinces[pid].cult || {})[C.culture] || 0) >= 0.45).slice(0, GPCRISIS.CEDE);
    if (cede.length) return { kind: 'cede', provs: cede };
  }
  if (win >= 0.4 && provs.length) return { kind: 'autonomy', provs };
  return { kind: 'none' };
}

// Carries the terms out; returns what happened, for the news.
function applyCrisisTerms(game, cr, t) {
  const X = game.countries[cr.object], C = game.countries[cr.claimant];
  if (t.kind === 'cede') {
    const names = t.provs.map(pid => game.world.provinces[pid].name);
    for (const pid of t.provs) if (game.world.provinces[pid].owner === X.id && X.alive) transferProvince(game, pid, C.id);
    chronicle(game, 'ceded', [C.id, X.id], clamp(0.3 * t.provs.length, 0.3, 1), { crisis: cr.id }, t.provs);
    // The land lost is a wound (revanchism.js reads the lost provinces themselves; this is the humiliation).
    if (X.alive) { const W = woundOf(X); W.by = [...new Set([C.id].concat(W.by))].slice(0, 5); W.humiliation = clamp(W.humiliation + 0.06 * t.provs.length, 0, 1); }
    return `${X.name} cedes ${names.join(' and ')} to ${C.name}`;
  }
  if (t.kind === 'autonomy') {
    const set = t.provs.filter(pid => game.world.provinces[pid].owner === X.id);
    for (const pid of set) game.world.provinces[pid].designation = 'autonomous';
    return `${X.name} grants autonomy to ${set.map(pid => game.world.provinces[pid].name).join(', ')}, where ${C.adj} people live`;
  }
  if (t.kind === 'settle') {
    game.reparations = game.reparations || [];
    game.reparations.push({ from: X.id, to: C.id, months: GPCRISIS.SETTLE_MONTHS, amount: t.total / GPCRISIS.SETTLE_MONTHS, crisis: cr.id });
    return `${X.name} will pay ${C.name} a settlement of ${Math.round(t.share * 100)}% of the sum claimed over five years`;
  }
  return 'the demand is dropped, and nothing changes hands';
}

// What backing down costs at home and abroad: legitimacy (more where the press is free and the nationalists
// strong), the officers' and the nationalists' anger, a wound that feeds revanchism, and the winners remembered.
// f: the share of a full back-down (a conference that went against it costs less).
function crisisHumiliation(game, cr, L, winners, f = 1) {
  if (!L || !L.alive) return;
  const v = crisisValues(game, cr, L.id).parts;
  const k = clamp(v.stake / 2, 0.5, 1.5) * f * v.tied;
  adjust(L, { legitimacy: -(3 + 10 * v.press) * k, military: -5 * k });
  const N = L.movements && L.movements.nationalist;
  if (N) { N.angry = (N.angry || 0) + 10 * k; N.radicalism = clamp(N.radicalism + 6 * k, 0, 100); }
  const W = woundOf(L), leaders = winners.filter(id => isGreatPower(game, id) || id === cr.claimant);
  W.by = [...new Set(leaders.concat(W.by))].filter(id => id !== L.id).slice(0, 5);
  W.humiliation = clamp(W.humiliation + 0.1 * k, 0, 1);
  // Only a real back-down is remembered abroad as one; the conference has its own record.
  if (f >= 1) chronicle(game, 'backDown', [L.id].concat(leaders), clamp(0.3 * k, 0.2, 0.6), { crisis: cr.id });
}

// ------------------------------------------------------------------ the player

function notifyCrisis(game, cr, when) {
  const P = game.player;
  if (P < 0 || !game.countries[P] || !(cr.a.includes(P) || cr.b.includes(P))) return;
  const X = game.countries[cr.object], C = game.countries[cr.claimant];
  if (when === 'open') { toastPlayer(game, `A crisis over ${X.name}: ${C.name} makes its demand, and the powers take sides.`, 'bad'); return; }
  const what = { conference: 'settled at a conference', backDown: `over: ${game.countries[cr.by] ? game.countries[cr.by].name : 'one side'} backed down`, yielded: `over: ${X.name} gave way`, war: 'ended in war' }[cr.outcome];
  if (what) toastPlayer(game, `The crisis over ${X.name} is ${what}.`, cr.outcome === 'war' ? 'bad' : 'info');
}

// The player's answers. item.role: 'demand' (press a claim as a great power), 'object' (the nation the
// demand is made on), 'side' (a great power asked to take a side), 'lead' (a side's leader at a stage).
function resolveCrisisChoice(game, item, choice) {
  const c = game.countries[game.player];
  if (!c || !c.alive) return '';
  if (item.role === 'demand') {
    const X = game.countries[item.object], D = game.countries[item.protector];
    if (choice !== 'press') { (c.crisisRested = c.crisisRested || {})[X.id] = game.month; return `We let the matter of ${X.name} rest.`; }
    if (!X.alive || !D.alive || isAtWar(game, X.id) || crisisOf(game, X.id) || crisisOf(game, c.id)) return 'The moment has passed.';
    const g = crisisGrievance(game, c, X);
    if (!g) return 'The grievance is gone.';
    const cr = openCrisis(game, c, X, D, g);
    return `We make our demand of ${X.name}. ${D.name} stands behind it; the powers are choosing sides.${cr && cr.end != null ? ` ${X.name} gives way at once.` : ''}`;
  }
  const cr = crisisById(game, item.crisis);
  if (!cr || cr.end != null) return 'The crisis is already over.';
  if (item.role === 'object') {
    if (choice === 'yield') { endCrisis(game, cr, 'yielded', c.id); return 'We give way, and keep the peace.'; }
    return `We stand firm, trusting ${game.countries[cr.protector].name}.`;
  }
  if (item.role === 'side') {
    if (choice === item.side) {
      const s = crisisStakes(game, c, game.countries[cr.claimant], game.countries[cr.object], game.countries[cr.protector], cr.cause)[choice];
      takeCrisisSide(game, cr, c.id, choice, s.w, s.why);
      return `We stand with ${game.countries[crisisLeader(cr, choice)].name}. If it comes to war, we fight at its side.`;
    }
    // Staying out costs goodwill with the side that asked.
    const asked = crisisLeader(cr, item.side);
    addRel(game, c.id, asked, -10);
    chronicle(game, 'refusedCall', [c.id, asked], 0.3, { crisis: cr.id });
    return `We stay out of it. ${game.countries[asked].name} will remember that we did not stand by it.`;
  }
  if (item.role === 'lead') {
    if (!['firm', 'confer', 'back'].includes(choice)) return '';
    cr.choice[c.id] = choice;
    const other = crisisLeader(cr, crisisSide(cr, c.id) === 'a' ? 'b' : 'a');
    if (cr.choice[other] != null && game.month >= cr.next) settleStage(game, cr);
    return `We ${GPCRISIS_CHOICES[choice].name.toLowerCase()}.`;
  }
  return '';
}

// What the player's dialog shows: the sides, each power's stake, the odds, and how each choice is weighed.
function crisisBrief(game, cr) {
  const name = id => game.countries[id].name;
  return {
    object: name(cr.object), claimant: name(cr.claimant), protector: name(cr.protector), cause: cr.cause, why: cr.why || [],
    demand: cr.cause === 'kin' ? cr.provs.map(pid => game.world.provinces[pid].name) : null,
    a: cr.a.map(id => ({ id, name: name(id), why: (cr.stakes[id] || {}).why || [] })), b: cr.b.map(id => ({ id, name: name(id), why: (cr.stakes[id] || {}).why || [] })),
    oddsA: crisisWinOdds(game, cr, 'a'), heat: Math.round(cr.heat), stage: cr.stage + 1, stages: GPCRISIS.STAGES, mediator: cr.mediator != null ? name(cr.mediator) : null,
  };
}
