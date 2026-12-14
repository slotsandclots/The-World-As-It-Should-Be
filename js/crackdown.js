'use strict';
// Repression has to be carried out (ROADMAP, "Power has to be carried out", step 4; the owner's play-test,
// December 11, 2026: "you click a button and it just happens").
//
// A crackdown, a purge and a state of emergency were clicks that worked at once. Each is now an operation
// carried out over months by paid men, who are missing elsewhere while it lasts, and each can fail.
//
//  1. A crackdown sends the police after a movement where it organizes. A movement is its members (its support
//     among the people) and the organizers who hold its cells together (one for every CELL members), who live
//     where the classes that carry it live (workers and laborers for the labor movement, peasants for the
//     agrarian league, and so on). A share of the nation's police is put to it and paid for the work from the
//     treasury into the officials' savings. Each month they arrest organizers province by province, as far as
//     the state's hold on the province reaches (provBite, control.js): where control is low the organizers stay
//     out of reach and the crackdown falls short. Those arrested are real people: they leave their province's
//     pops for the prisons (c.jail), are fed at the state's cost, and come back when they are released; while
//     they are held their cells stay broken (the movement's support stays down, movements.js) and the movement
//     stays angry. The movement's leader and its best-known organizers are held as named prisoners
//     (c.prisoners), who can be released, or die inside and become martyrs. Where the movement is radical its
//     members fight the police: people and policemen die, and the dead are the movement's martyrs.
//  2. A purge of the officer corps moves against the doubtful generals one a month. Each of them may get word
//     of it first, and then he strikes (a counter-bid for power with the units that follow him, regimebid.js),
//     flees abroad, or waits. Those arrested are held as named prisoners and their units are broken up.
//  3. A state of emergency has to be enforced: police and soldiers on the streets, one for every 170 people,
//     paid every month it lasts. The soldiers are missing from the army (strength, sim.js); the calm it buys
//     comes over the first months, as far as the men cover the country, and an emergency nobody enforces lapses.
// AI governments use all three by the same rules. The draws come from their own random stream ("|crackdown").

const CRACKDOWN = {
  GOAL: 0.4,        // the share of a movement's organizers a crackdown sets out to arrest
  CELL: 100,        // members who go quiet when their organizer is arrested (one organizer for every CELL members)
  SENT: 0.35,       // share of the nation's police put to it (the rest keep ordinary order)
  PACE: 0.05,       // organizers a man on it finds and arrests a month, where the state holds the province fully
  PAY: 1,           // pay a man a month for the work, in basic baskets, into the officials' savings
  MAX_SHARE: 0.25,  // at most this share of the goal a month (the cells have to be found first)
  MAX_MONTHS: 12,   // a crackdown that has not finished by then is wound up
  WON: 0.6,         // it has broken the movement if it took this share of those it set out to take
  UNPAID_MAX: 3,    // months the police go unpaid before the operation falls apart
  MIN_SUPPORT: 3,   // a movement smaller than this (% of the people) has no organization to go after
  TARGETS: 2,       // movements one operation can go after
  CLASH: 0.25,      // chance a month the members fight the police, × radicalism × how thin the state's hold is
  CLASH_DEAD: 0.01, // share of the cells' members reached that month who are killed in a clash
  CLASH_POLICE: 0.05, // policemen killed for each of them
  SENTENCE: 24,     // months an arrested organizer is held, on average
  KEEP: 0.5,        // a prisoner's keep a month, in basic baskets, paid to those who grow and carry the food
  DIE: 0.01,        // share of the prisoners who die inside a year (three times that under a secret police)
  ANGRY_HELD: 15,   // the anger a movement keeps while the full goal of its organizers is in prison
  NAMED_YEARS: 10,  // a named prisoner not released before serves this long
  // What it costs, per movement, when the whole goal is taken; it falls month by month on those arrested.
  BILL: { freedom: 6, intelligentsia: 5, group: 4, calm: 4, riot: 10, quiet: 5, approvalFree: 4, approval: 1.5, legitFree: 5, angry: 15 },
  FAIL: { radicalism: 8, angry: 5, legitimacy: 3, stability: 2 },
};

const PURGE = {
  DOUBT: 50,        // generals under this loyalty are marked
  UNITS: 0.06,      // the army broken up with each general taken ...
  UNITS_MAX: 0.2,   // ... and at most in one purge
  DETACH: 0.02,     // share of the army (loyal units) kept around each marked general's barracks while he is at large
  PAY: 1,           // their pay a man a month for it, in basic baskets
  WORD: 0.35,       // chance a month a marked general still at large gets word of it (less under a secret police)
  SECRET: 0.6,
  FLEE: 0.25,       // of those who get word and do not strike, the share who flee abroad
  STRIKE_ARREST: 0.5, // a general arrested on the spot (the Arrest action) has this share of his usual chance to strike first
};

const EMERGENCY = {
  MEN: 0.006,       // men on the streets a state of emergency needs, per head of the people (one for every 170)
  POLICE: 0.5,      // share of the police put to it
  DETACH: 0.2,      // at most this share of the army
  PAY: 1,           // pay a man a month, in basic baskets
  MONTHS: 3,        // months over which the streets are cleared
  UNREST: 15, INTEL: 15, LEGIT: 10, // the calm it buys in all at full cover; what the decree costs at once
  WILLING: [20, 70], // the officers put their men on the streets from this loyalty, in full at that
  MIN_COVER: 0.3,   // under this share of the men needed, it exists on paper only ...
  LAPSE: 3,         // ... and after this many such months it lapses
  AI_RATE: 0.5,     // yearly chance an AI government in a crisis declares one
};

// The classes that carry each movement (as its support in movements.js), for where it organizes.
const MOVEMENT_CLASSES = {
  labor: { workers: 1, laborers: 0.8 }, agrarian: { peasants: 1 }, liberal: { clerks: 3, capitalists: 2, workers: 0.3 },
  nationalist: { soldiers: 3, officials: 1.5, peasants: 0.25, workers: 0.3 }, clerical: { clergy: 4, peasants: 0.4 },
  monarchist: { landowners: 8, clergy: 2, peasants: 0.15 }, minority: null,
};
// The police do not arrest themselves or the soldiers: the organizers taken are civilians.
const CRACK_UNARRESTED = { soldiers: 1, officials: 1 };

// ------------------------------------------------------------------ the random stream, the books

function crackRng(game) {
  if (!game._crackRng) {
    const r = makeRng(String(game.seed) + '|crackdown');
    if (game.crackRs != null) r.setState(game.crackRs);
    Object.defineProperty(game, '_crackRng', { value: r, writable: true, configurable: true, enumerable: false });
  }
  return game._crackRng;
}
function crackChance(game, p) { const r = crackRng(game), v = r.chance(p); game.crackRs = r.getState(); return v; }
function crackStat(game, group, k, n) { const S = game.stats[group] = game.stats[group] || {}; S[k] = (S[k] || 0) + (n == null ? 1 : n); }
function crackBasic(c) { return (c.econ && c.econ.cost && c.econ.cost.basic) || 0.12; }
function crackProvs(game, c) { return (c._provs && c._provs.length ? c._provs : game.world.provinces).filter(p => p.owner === c.id && p.pops); }
function crackCanPay(c, amt) { return !(amt > 0 && c.treasury - amt < -(c.gdpNom || c.gdp)); }
// Pay amt from the treasury into the savings of the classes named, in our provinces; returns what was paid.
function crackPay(game, c, amt, classes) {
  if (!(amt > 0)) return 0;
  const paid = spendAmong(crackProvs(game, c), amt, classes);
  if (paid > 0) adjustTreasury(game, c, -paid);
  return paid;
}

// ------------------------------------------------------------------ the police

// The nation's police: its officials, in the share of the state's running costs that is the police budget.
function policeOf(c) {
  const pol = (c.policy && c.policy.police) || 0, N = (c.econ && c.econ.N) || {};
  return (N.officials || 0) * pol / Math.max(0.1, ADMIN_COST + pol);
}
// Police already at work on something else: a removal (removal.js), a crackdown, a state of emergency.
function policeBusy(c, except) {
  return (c.removalOp ? c.removalOp.police || 0 : 0) + (except !== 'crackdown' && c.crackdown ? c.crackdown.police || 0 : 0) + (except !== 'emergency' && c.emergencyOp ? c.emergencyOp.police || 0 : 0);
}
function policeFree(c, except) { return Math.max(0, policeOf(c) - policeBusy(c, except)); }

// Soldiers away on a state of emergency, around a marked general's barracks, or gone over to a general who has
// struck: missing from the army's strength (sim.js) while it lasts.
function crackdownDetached(c) {
  return (c.emergencyOp ? c.emergencyOp.soldiers || 0 : 0) + (c.purge ? c.purge.soldiers || 0 : 0) + (c.counterBid ? c.counterBid.soldiers || 0 : 0);
}

// ------------------------------------------------------------------ where a movement organizes

// A movement's weight in a province: the people of the classes that carry it (of another people, for the
// minorities' league).
function movementWeightIn(c, p, k) {
  const W = MOVEMENT_CLASSES[k];
  if (!W) return (p.pop || 0) * Math.max(0, 1 - ((p.cult && p.cult[c.culture]) || 0));
  let s = 0;
  for (const t in W) s += (p.pops[t] || 0) * W[t];
  return s;
}
// Its members and organizers, province by province, largest first: { members, organizers, list: [{ p, members, org }] }.
function movementCells(game, c, k) {
  const m = c.movements && c.movements[k], provs = crackProvs(game, c);
  const pop = provs.reduce((s, p) => s + (p.pop || 0), 0), members = m ? m.support / 100 * pop : 0;
  let tot = 0;
  const list = provs.map(p => { const w = movementWeightIn(c, p, k); tot += w; return { p, w }; }).filter(x => x.w > 0);
  for (const x of list) { x.members = tot > 0 ? members * x.w / tot : 0; x.org = x.members / CRACKDOWN.CELL; }
  list.sort((a, b) => b.members - a.members);
  return { members, organizers: members / CRACKDOWN.CELL, list, pop };
}

// ------------------------------------------------------------------ the prisons

// c.jail[k] = { n, at: { provinceId: { class: people } } }: those held for movement k, and where they came from.
function jailOf(c, k) { return c.jail && c.jail[k] ? c.jail[k].n : 0; }
function jailTotal(c) { let s = 0; for (const k in c.jail || {}) s += c.jail[k].n; return s; }
// The share of the people whose cells are broken while their organizers are held (% of the people, as support).
function jailedCells(c, k) {
  const n = jailOf(c, k);
  return n > 0 && c.pop > 0 ? n * CRACKDOWN.CELL / c.pop * 100 : 0;
}

// Take n organizers of movement k out of province p into the prisons. Their savings stay with their families.
function jailFrom(c, p, k, n) {
  const W = MOVEMENT_CLASSES[k], parts = [];
  let tot = 0;
  for (const t of POP_KEYS) {
    if (CRACK_UNARRESTED[t]) continue;
    const v = (p.pops[t] || 0) * (W ? W[t] || 0 : 1);
    if (v > 0) { parts.push([t, v]); tot += v; }
  }
  if (tot <= 0) for (const t of POP_KEYS) if (!CRACK_UNARRESTED[t] && (p.pops[t] || 0) > 0) { parts.push([t, p.pops[t]]); tot += p.pops[t]; }
  if (tot <= 0 || !(n > 0)) return 0;
  c.jail = c.jail || {};
  const J = c.jail[k] || (c.jail[k] = { n: 0, at: {} }), at = J.at[p.id] || (J.at[p.id] = {});
  let taken = 0;
  for (const [t, v] of parts) {
    const had = p.pops[t], x = Math.min(n * v / tot, had * 0.2);
    if (!(x > 0)) continue;
    const w = p.wealth ? p.wealth[t] || 0 : 0;
    p.pops[t] = had - x; p.pop -= x;
    if (p.wealth && p.pops[t] > 1) p.wealth[t] = w * had / p.pops[t];
    at[t] = (at[t] || 0) + x; taken += x;
  }
  J.n += taken;
  if (!c.jailGov) c.jailGov = c.gov;
  return taken;
}

// Release a share of those held for k: they go home, to the province and the class they were taken from, with
// nothing but what their families kept.
function jailRelease(game, c, k, share) {
  const J = c.jail && c.jail[k];
  if (!J || !(share > 0)) return 0;
  share = Math.min(1, share);
  let out = 0;
  for (const pid in J.at) {
    const p = game.world.provinces[pid], at = J.at[pid];
    for (const t in at) {
      const x = at[t] * share;
      if (!(x > 0)) continue;
      at[t] -= x; out += x;
      if (p && p.pops) { arriveWith(p, t, x, 0); p.pop += x; }
    }
  }
  J.n = Math.max(0, J.n - out);
  if (share >= 1 || J.n < 1) delete c.jail[k];
  return out;
}
// A share of those held for k die inside. They do not come home.
function jailDie(c, k, share) {
  const J = c.jail && c.jail[k];
  if (!J) return 0;
  let dead = 0;
  for (const pid in J.at) for (const t in J.at[pid]) { const x = J.at[pid][t] * share; J.at[pid][t] -= x; dead += x; }
  J.n = Math.max(0, J.n - dead);
  return dead;
}

// A named person is locked up: a movement's leader, an organizer, a dissident, a general (k 'officers').
function jailCharacter(game, c, ch, k, pid) {
  if (!ch || (c.prisoners || []).includes(ch)) return ch;
  ch.jail = { k, since: game.month, p: pid == null ? c.capital : pid, was: ch.role };
  ch.role = 'prisoner'; ch.post = null; ch.demagogue = false;
  (c.prisoners = c.prisoners || []).push(ch);
  if (!c.jailGov) c.jailGov = c.gov;
  return ch;
}
// The movement loses its leader to the prisons; the interest group or party he led finds another.
function jailMovementLeader(game, c, k, pid) {
  const m = c.movements[k], ch = m && m.leader;
  if (!ch) return null;
  m.leader = null; ch.movement = k;
  const ig = MOVEMENT_IG[k];
  if (ig && c.igLeaders && c.igLeaders[ig] === ch) { c.igLeaders[ig] = makeIGLeader(game, c, ig); c.igLeaders[ig].stance = 'moderate'; }
  for (const p of c.parties || []) if (p.leader === ch) p.leader = null;
  c.dissidents = (c.dissidents || []).filter(d => d !== ch);
  return jailCharacter(game, c, ch, k, pid);
}

// A named prisoner is let go. A movement's man goes back to it (to lead it, if it has no leader); an officer retires.
function freePrisoner(game, c, ch) {
  c.prisoners = (c.prisoners || []).filter(x => x !== ch);
  const J = ch.jail || {}, k = J.k;
  ch.jail = null;
  const m = c.movements && c.movements[k];
  if (m) {
    if (!m.leader && m.support >= CRACKDOWN.MIN_SUPPORT) { ch.role = 'movement'; ch.movement = k; m.leader = ch; return 'leads'; }
    if (GOVS[c.gov].party === 'single') { ch.role = 'dissident'; ch.popularity = Math.max(ch.popularity || 0, 30); (c.dissidents = c.dissidents || []).push(ch); return 'dissident'; }
  }
  ch.role = 'retired';
  return 'home';
}
// The player's (or an AI government's) release of one named prisoner.
function releasePrisoner(game, charId) {
  const c = game.countries[game.player];
  return doReleasePrisoner(game, c, (c.prisoners || []).find(x => x.id === charId));
}
function doReleasePrisoner(game, c, ch) {
  if (!ch) return { ok: false, msg: 'No such prisoner.' };
  const k = ch.jail && ch.jail.k, m = c.movements && c.movements[k];
  const how = freePrisoner(game, c, ch);
  if (m) { m.radicalism = clamp(m.radicalism - 4, 0, 100); m.angry = Math.max(0, (m.angry || 0) - 5); adjust(c, { intelligentsia: 2 }); }
  else adjust(c, { military: 2 });
  crackStat(game, 'crackdowns', 'released');
  const text = `${c.name}: ${ch.name} is released from prison${how === 'leads' ? ` and returns to lead the ${MOVEMENTS[k].name}` : how === 'dissident' ? ' and goes on speaking against the government' : ''}.`;
  logNews(game, text, 'gov', [c.id]);
  return { ok: true, msg: `${ch.name} is released${how === 'leads' ? ` and returns to lead the ${MOVEMENTS[k].name}; the movement cools a little` : m ? '; the movement cools a little' : ''}.` };
}
// An amnesty: everyone held for the movements named (all of them if none are) goes home. Returns the count.
function amnesty(game, c, keys) {
  let n = 0;
  for (const k of Object.keys(c.jail || {})) if (!keys || keys.includes(k)) n += jailRelease(game, c, k, 1);
  for (const ch of (c.prisoners || []).slice()) if (!keys || keys.includes(ch.jail && ch.jail.k)) { freePrisoner(game, c, ch); n++; }
  return n;
}

// ------------------------------------------------------------------ the crackdown

// The movements a general crackdown would go after: the most radical, up to TARGETS.
function crackdownTargets(c) {
  const M = ensureMovements(c);
  return MOVEMENT_KEYS.filter(k => M[k].support >= CRACKDOWN.MIN_SUPPORT && M[k].radicalism >= 40)
    .sort((x, y) => M[y].support * M[y].radicalism - M[x].support * M[x].radicalism).slice(0, CRACKDOWN.TARGETS);
}

function crackdownWhyNot(game, c, keys) {
  if (c.crackdown) return `The police are already engaged against the ${c.crackdown.keys.map(k => MOVEMENTS[k].name).join(' and the ')}.`;
  if (!keys || !keys.length) return 'There is no organized radical movement to send the police after.';
  const M = ensureMovements(c);
  for (const k of keys) if (!M[k] || M[k].support < CRACKDOWN.MIN_SUPPORT) return `The ${MOVEMENTS[k].name} is too small to have an organization to break.`;
  if (policeFree(c, 'crackdown') < 10) return 'There are no police to send: the police budget is empty, or every man is already at work elsewhere.';
  return null;
}

// What a crackdown on these movements would take, before it is ordered: the numbers the player sees.
function crackdownPreview(game, c, keys) {
  const K = CRACKDOWN, police = Math.min(policeOf(c) * K.SENT, policeFree(c, 'crackdown'));
  const per = [];
  let goalAll = 0;
  for (const k of keys) {
    const C = movementCells(game, c, k), goal = C.organizers * K.GOAL;
    let reach = 0, biteW = 0;
    for (const x of C.list) { const b = provBite(x.p); reach += x.org * b; biteW += x.org * b * b; }
    per.push({ k, members: C.members, organizers: C.organizers, goal, reach, hold: C.organizers > 0 ? reach / C.organizers : 1, eff: reach > 0 ? biteW / reach : 1, seat: C.list.length ? C.list[0].p : null });
    goalAll += goal;
  }
  let months = 0, short = false;
  for (const x of per) {
    const men = goalAll > 0 ? police * x.goal / goalAll : 0;
    // The men go where the movement is; where the state's hold is weak they find fewer.
    const pace = Math.min(men * K.PACE * x.hold, x.goal * K.MAX_SHARE);
    const can = Math.min(x.goal, x.reach);
    x.months = pace > 0 ? Math.ceil(can / pace) : Infinity;
    x.take = Math.min(can, pace * K.MAX_MONTHS);
    x.short = x.take < x.goal * K.WON;
    months = Math.max(months, Math.min(K.MAX_MONTHS, x.months));
    short = short || x.short;
  }
  return { police, pay: police * crackBasic(c) * K.PAY / 1e6, per, months, short };
}

// One sentence of the preview, for the action's description.
function crackdownPreviewText(game, c, keys) {
  if (!keys || !keys.length) return '';
  const P = crackdownPreview(game, c, keys);
  const parts = P.per.map(x => `the ${MOVEMENTS[x.k].name} has about ${fmtPopPlain(x.organizers)} organizers, ${Math.round(x.hold * 100)}% of them within the police's reach`);
  return ` Now: ${fmtPopPlain(P.police)} police would be put to it at ${fmtMoney(P.pay)} a month; ${parts.join('; ')}. About ${P.months} month${P.months === 1 ? '' : 's'}${P.short ? ', and it would fall short: too few police, or too weak a hold on the provinces where it organizes' : ''}.`;
}

// Order a crackdown (the player's command, and the AI's by the same rule). keys: one or two movements.
function startCrackdown(game, c, keys) {
  keys = (keys || []).slice(0, CRACKDOWN.TARGETS);
  const why = crackdownWhyNot(game, c, keys);
  if (why) return { ok: false, msg: why };
  const P = crackdownPreview(game, c, keys);
  const op = c.crackdown = { keys, start: game.month, months: 0, goal: {}, done: {}, org: {}, at: {}, seat: {}, named: {}, held: 0, dead: 0, fallen: 0, clashes: 0, leaders: 0, spent: 0, unpaid: 0, police: P.police, last: null };
  for (const k of keys) {
    const C = movementCells(game, c, k);
    op.org[k] = {}; op.at[k] = {}; op.done[k] = 0;
    for (const x of C.list) op.org[k][x.p.id] = x.org;
    op.goal[k] = C.organizers * CRACKDOWN.GOAL;
    op.seat[k] = C.list.length ? C.list[0].p.id : c.capital;
  }
  crackStat(game, 'crackdowns', 'started');
  const names = keys.map(k => MOVEMENTS[k].name).join(' and the ');
  logNews(game, `${c.name} sends the police after the ${names}.`, 'gov', [c.id]);
  return { ok: true, op, msg: `${fmtPopPlain(P.police)} police are sent after the ${names}, at ${fmtMoney(P.pay)} a month. About ${P.months} month${P.months === 1 ? '' : 's'}${P.short ? '; with the men and the hold on the provinces we have, it is likely to fall short' : ''}.` };
}

// A movement banned by decree (the events' bans): it is angered at once, and the ban is enforced by a crackdown.
function banMovement(game, c, k, sent, idle) {
  const m = ensureMovements(c)[k];
  m.angry = (m.angry || 0) + 8;
  const r = suppressMovement(game, c, k);
  return r.ok ? `${sent}: ${r.msg}` : `${idle}.`;
}

// Calling the police off. Those arrested stay in prison.
function haltCrackdown(game) {
  const c = game.countries[game.player];
  if (!c.crackdown) return { ok: false, msg: 'No crackdown is under way.' };
  const op = c.crackdown;
  endCrackdown(game, c, 'halted');
  return { ok: true, msg: `The police are called off after ${op.months} month${op.months === 1 ? '' : 's'}: ${fmtPopPlain(op.held)} arrested, ${fmtPopPlain(op.dead)} dead.` };
}

// People of movement k killed in province p (in a clash); their savings stay with their families.
function crackKill(c, p, k, n) {
  const W = MOVEMENT_CLASSES[k];
  let tot = 0, dead = 0;
  const parts = [];
  for (const t of POP_KEYS) { if (CRACK_UNARRESTED[t]) continue; const v = (p.pops[t] || 0) * (W ? W[t] || 0 : 1); if (v > 0) { parts.push([t, v]); tot += v; } }
  for (const [t, v] of parts) {
    const had = p.pops[t], x = Math.min(n * v / tot, had * 0.05), w = p.wealth ? p.wealth[t] || 0 : 0;
    if (!(x > 0)) continue;
    p.pops[t] = had - x; p.pop -= x; dead += x;
    if (p.wealth && p.pops[t] > 1) p.wealth[t] = w * had / p.pops[t];
  }
  return dead;
}
function crackKillPolice(p, n) {
  const had = p.pops.officials || 0, x = Math.min(n, had * 0.01);
  if (!(x > 0)) return 0;
  const w = p.wealth ? p.wealth.officials || 0 : 0;
  p.pops.officials = had - x; p.pop -= x;
  if (p.wealth && p.pops.officials > 1) p.wealth.officials = w * had / p.pops.officials;
  return x;
}

function tickCrackdownOp(game, c) {
  const op = c.crackdown, K = CRACKDOWN, B = K.BILL, provs = game.world.provinces;
  const M = ensureMovements(c);
  op.months += TIME.STEP_MONTHS;
  op.last = null;
  op.police = Math.min(policeOf(c) * K.SENT, policeFree(c, 'crackdown'));
  // The men are paid for the work, into their own savings; unpaid, they do not go out.
  const pay = perStep(op.police * crackBasic(c) * K.PAY / 1e6);
  if (!crackCanPay(c, pay)) {
    op.unpaid += TIME.STEP_MONTHS;
    if (op.unpaid >= K.UNPAID_MAX) return endCrackdown(game, c, 'unpaid');
    return;
  }
  op.unpaid = 0; // paid again: only months unpaid in a row break the operation (as for an emergency)
  op.spent += crackPay(game, c, pay, ['officials']);
  const left = k => Math.max(0, op.goal[k] - op.done[k]);
  const goalLeft = op.keys.reduce((s, k) => s + left(k), 0);
  let within = 0;
  for (const k of op.keys) {
    const m = M[k], org = op.org[k], at = op.at[k];
    if (left(k) < 0.5 || !m) continue;
    const men = goalLeft > 0 ? op.police * left(k) / goalLeft : 0;
    // The police go where the movement is: in each province, in the share of its organizers still at large there.
    let still = 0;
    const cells = [];
    for (const pid in org) {
      const p = provs[pid];
      if (!p || p.owner !== c.id || !p.pops || p.occ != null) continue;
      const free = Math.max(0, org[pid] - (at[pid] || 0));
      if (free <= 0) continue;
      const bite = provBite(p);
      cells.push({ p, free, bite, reach: Math.max(0, org[pid] * bite - (at[pid] || 0)) });
      still += free;
    }
    let want = 0;
    for (const x of cells) { x.n = Math.min(perStep(men * x.free / still * K.PACE) * x.bite, x.reach); want += x.n; within += Math.max(0, x.reach - x.n); }
    const cap = Math.min(left(k), perStep(K.MAX_SHARE) * op.goal[k]);
    const scale = want > cap ? cap / want : 1;
    let took = 0, top = null;
    for (const x of cells) {
      const n = jailFrom(c, x.p, k, x.n * scale);
      if (!(n > 0)) continue;
      at[x.p.id] = (at[x.p.id] || 0) + n; took += n; x.took = n;
      if (!top || n > top.took) top = x;
    }
    if (!(took > 0)) continue;
    op.done[k] += took; op.held += took;
    crackStat(game, 'crackdowns', 'arrested', took);
    // Their cells go quiet: the movement's support falls by the members they held together.
    m.support = Math.max(0, m.support - took * K.CELL / Math.max(1, c.pop) * 100);
    op.last = { k, p: top.p.id, n: took, month: game.month };
    // The bill falls on what was done, as it is done.
    const f = took / Math.max(1, op.goal[k]), isFree = GOVS[c.gov].elections === 'free', ig = MOVEMENT_IG[k];
    const fx = { freedom: -B.freedom * f, intelligentsia: -B.intelligentsia * f, unrest: (m.radicalism > 60 ? B.riot : -B.quiet) * f - B.calm * f, approval: -(isFree ? B.approvalFree : B.approval) * f, legitimacy: isFree ? -B.legitFree * f : 0 };
    if (ig && ig !== 'intelligentsia') fx[ig] = -B.group * f;
    else if (ig) fx.intelligentsia -= B.group * f;
    adjust(c, fx);
    m.angry = (m.angry || 0) + B.angry * f;
    // The leader, where the movement has its seat: taken with the share of its organizers taken there this month.
    const seat = cells.find(x => x.p.id === op.seat[k]);
    if (m.leader && m.leader !== c.leader && seat && seat.took > 0 && crackChance(game, Math.min(1, seat.took / Math.max(1, org[seat.p.id])))) {
      const ch = jailMovementLeader(game, c, k, seat.p.id);
      op.leaders++; crackStat(game, 'crackdowns', 'leaders');
      logNews(game, `${c.name}: ${ch.name}, who led the ${MOVEMENTS[k].name}, is arrested in ${seat.p.name}.`, 'gov', [c.id]);
    }
    // The best-known of the organizers taken is held by name, once half the goal is in prison.
    if (!op.named[k] && op.done[k] >= op.goal[k] * 0.5 && top) {
      const def = MOVEMENTS[k], ig2 = MOVEMENT_IG[k];
      const ch = makeCharacter(game, c, { role: 'movement', ideo: def.gov ? GOVS[def.gov] : c.ideo, faction: ig2 && FACTIONS[ig2] ? ig2 : 'workers', skillBias: { cha: 2 }, loyalty: 5 });
      ch.movement = k; ch.popularity = 20;
      jailCharacter(game, c, ch, k, top.p.id);
      op.named[k] = ch.id;
      if (isPlayer(game, c)) logNews(game, `${c.name}: among those arrested in ${top.p.name} is ${ch.name}, the best-known organizer of the ${def.name} there.`, 'gov', [c.id]);
    }
    // Where the movement is radical and the state's hold thin, its members fight the police.
    if (crackChance(game, perStepChance(K.CLASH * m.radicalism / 100 * clamp(1.4 - top.bite, 0.4, 1.4)))) {
      const dead = crackKill(c, top.p, k, top.took * K.CELL * K.CLASH_DEAD), fallen = crackKillPolice(top.p, dead * K.CLASH_POLICE);
      if (dead >= 1) {
        op.dead += dead; op.fallen += fallen; op.clashes++;
        m.martyrs = (m.martyrs || 0) + dead;
        m.angry += 2 + Math.min(6, dead / 100);
        adjust(c, { unrest: 3 });
        crackStat(game, 'crackdowns', 'dead', dead);
        logNews(game, `${top.p.name}: the ${MOVEMENTS[k].name} fights the police sent to break it; ${fmtPopPlain(dead)} of its people${fallen >= 1 ? ` and ${fmtPopPlain(fallen)} policemen` : ''} are killed.`, isPlayer(game, c) ? 'crisis' : 'bad', [c.id]);
      }
    }
  }
  const allDone = op.keys.every(k => left(k) <= op.goal[k] * 0.02);
  if (allDone) return endCrackdown(game, c, 'done');
  if (within < 1 || op.months >= K.MAX_MONTHS) return endCrackdown(game, c, op.months >= K.MAX_MONTHS ? 'time' : 'reach');
}

function endCrackdown(game, c, why) {
  const op = c.crackdown, K = CRACKDOWN;
  c.crackdown = null;
  if (!op) return;
  const M = ensureMovements(c), broke = [], held = [];
  for (const k of op.keys) {
    const ok = op.done[k] >= op.goal[k] * K.WON;
    (ok ? broke : held).push(k);
    // A movement the police could not break knows it.
    if (!ok && why !== 'halted' && M[k]) { M[k].radicalism = clamp(M[k].radicalism + K.FAIL.radicalism, 0, 100); M[k].angry = (M[k].angry || 0) + K.FAIL.angry; }
  }
  const won = held.length === 0;
  if (!won && why !== 'halted') adjust(c, { legitimacy: -K.FAIL.legitimacy, stability: -K.FAIL.stability });
  crackStat(game, 'crackdowns', won ? 'won' : why === 'halted' ? 'halted' : 'failed');
  crackStat(game, 'crackdowns', 'months', op.months);
  const rec = { month: game.month, start: op.start, keys: op.keys, held: Math.round(op.held), dead: Math.round(op.dead), fallen: Math.round(op.fallen), months: op.months, leaders: op.leaders, spent: op.spent, why, won };
  (c.crackdowns = c.crackdowns || []).push(rec);
  if (c.crackdowns.length > 8) c.crackdowns.shift();
  const names = ks => ks.map(k => MOVEMENTS[k].name).join(' and the ');
  const how = why === 'unpaid' ? 'The police went unpaid and stopped. ' : why === 'halted' ? 'The police are called off. ' : why === 'reach' ? 'The rest of its organizers are out of the police\'s reach, where the state barely holds the land. ' : why === 'time' && !won ? 'The police could not find the rest in a year. ' : '';
  const what = `${fmtPopPlain(op.held)} people are in prison${op.dead >= 1 ? ` and ${fmtPopPlain(op.dead)} are dead` : ''}`;
  const text = won ? `${c.name}: after ${op.months} month${op.months === 1 ? '' : 's'} the ${names(broke)} ${broke.length > 1 ? 'are' : 'is'} driven underground; ${what}.`
    : `${c.name}: the crackdown on the ${names(op.keys)} ${broke.length ? `breaks the ${names(broke)} but not the ${names(held)}` : 'falls short'} after ${op.months} month${op.months === 1 ? '' : 's'}; ${what}. ${how}`.trim();
  logNews(game, text, isPlayer(game, c) && !won ? 'crisis' : 'gov', [c.id]);
  if (isPlayer(game, c)) toastPlayer(game, won ? `The crackdown is over: the ${names(broke)} ${broke.length > 1 ? 'are' : 'is'} driven underground.` : `The crackdown ${why === 'halted' ? 'is called off' : 'falls short'}. ${how}`.trim(), won ? 'good' : 'bad');
}

// One line for the alert bar.
function crackdownLine(game, c) {
  const op = c.crackdown;
  if (!op) return '';
  const done = op.keys.reduce((s, k) => s + op.done[k], 0), goal = op.keys.reduce((s, k) => s + op.goal[k], 0);
  return `Crackdown on the ${op.keys.map(k => MOVEMENTS[k].name).join(' and the ')}: month ${op.months}, ${fmtPopPlain(done)} of ${fmtPopPlain(goal)} organizers arrested${op.unpaid ? ', stalled: the police are unpaid' : ''}`;
}

// The prisons, month by month: the keep, the releases as sentences end, those who die inside, an amnesty when the
// state is remade.
function tickPrisons(game, c) {
  const K = CRACKDOWN, M = ensureMovements(c);
  // A new order opens the prisons: a freer one for everyone held, a movement's own order for its people, and a
  // junta for the officers.
  if (c.jailGov && c.jailGov !== c.gov) {
    const old = GOVS[c.jailGov] || GOVS[c.gov], now = GOVS[c.gov];
    const keys = Object.keys(c.jail || {}).concat((c.prisoners || []).map(ch => ch.jail && ch.jail.k)).filter((k, i, a) => k && a.indexOf(k) === i)
      .filter(k => now.freedom >= old.freedom + 15 || (MOVEMENTS[k] && MOVEMENTS[k].gov === c.gov) || (k === 'officers' && c.gov === 'junta'));
    if (keys.length) {
      const n = amnesty(game, c, keys);
      if (n >= 1) { crackStat(game, 'crackdowns', 'amnestied', n); logNews(game, `${c.name}: the new government opens the prisons; ${fmtPopPlain(n)} political prisoners go home.`, 'gov', [c.id]); }
    }
    c.jailGov = (c.jail && Object.keys(c.jail).length) || (c.prisoners || []).length ? c.gov : null;
  }
  const secret = c.laws && c.laws.policing === 'secret';
  let n = 0;
  for (const k of Object.keys(c.jail || {})) {
    const m = M[k];
    const dead = jailDie(c, k, perStep(monthlyOf(K.DIE * (secret ? 3 : 1))));
    if (dead > 0 && m) { m.martyrs = (m.martyrs || 0) + dead; m.angry = (m.angry || 0) + Math.min(2, dead / 50); crackStat(game, 'crackdowns', 'diedInside', dead); }
    // While the operation against them runs nobody is let out; after it, sentences end.
    if (!(c.crackdown && c.crackdown.keys.includes(k))) jailRelease(game, c, k, perStep(1 / K.SENTENCE));
    const held = jailOf(c, k);
    n += held;
    // A movement whose people are in prison does not forget them.
    if (m && held > 0) {
      const members = m.support / 100 * Math.max(1, c.pop) + held * K.CELL;
      m.angry = Math.max(m.angry || 0, K.ANGRY_HELD * Math.min(1, held * K.CELL / Math.max(1, members) / K.GOAL));
    }
  }
  // Their keep: bread and carting, bought from those who grow and carry it.
  if (n > 0) crackPay(game, c, perStep(n * crackBasic(c) * K.KEEP / 1e6), ['peasants', 'laborers']);
  for (const ch of (c.prisoners || []).slice()) {
    const k = ch.jail && ch.jail.k, m = M[k];
    if (crackChance(game, perStepChance(deathChance(ch) * (secret ? 4 : 2)))) {
      c.prisoners = c.prisoners.filter(x => x !== ch);
      crackStat(game, 'crackdowns', 'martyrs');
      if (m) { m.radicalism = clamp(m.radicalism + 4, 0, 100); m.angry = (m.angry || 0) + 10; adjust(c, { unrest: 3 }); }
      else adjust(c, { military: -3 });
      logNews(game, `${c.name}: ${ch.name} dies in prison at ${ch.age}${m ? `; the ${MOVEMENTS[k].name} has a martyr` : '; the officers who served under him remember'}.`, m && isPlayer(game, c) ? 'crisis' : 'people', [c.id]);
    } else if (game.month - ch.jail.since >= K.NAMED_YEARS * RHYTHM.YEAR) {
      freePrisoner(game, c, ch);
      logNews(game, `${c.name}: ${ch.name} is released after ${K.NAMED_YEARS} years in prison.`, 'people', [c.id]);
    }
  }
  if (c.prisoners && !c.prisoners.length) c.prisoners = undefined;
  if (c.jail && !Object.keys(c.jail).length) c.jail = undefined;
}

// ------------------------------------------------------------------ the purge

function purgeMarked(c) { return (c.generals || []).filter(g => g.loyalty < PURGE.DOUBT); }
function purgeWhyNot(game, c) {
  if (GOVS[c.gov].elections === 'free') return 'Not possible in a free society.';
  if (c.purge) return 'A purge is already under way.';
  if (c.counterBid) return 'Not while a general marches on the capital.';
  return null;
}

// How likely a general is to strike first once he knows they are coming for him: his ambition, how far he has
// already turned, his skill, and how shaky the regime is (less where the regime keeps the army in check).
function strikeWill(c, g) {
  return clamp(0.1 + (g.ambition - 50) / 150 + (PURGE.DOUBT - g.loyalty) / 100 + (g.skills.mil - 5) * 0.03 + (50 - c.stability) / 200, 0.03, 0.75) * (c.coupProofMonths > 0 ? 0.6 : 1);
}

function purgePreviewText(game, c) {
  const out = purgeMarked(c);
  if (!out.length) return ' Now: no general\'s loyalty is in doubt.';
  return ` Now marked: ${listNames(out.map(g => `${g.name} (loyalty ${Math.round(g.loyalty)}, ${Math.round(strikeWill(c, g) * 100)}% to strike if he gets word)`))}. About ${out.length} month${out.length === 1 ? '' : 's'}.`;
}

function startPurge(game, c) {
  const why = purgeWhyNot(game, c);
  if (why) return { ok: false, msg: why };
  const out = purgeMarked(c).sort((a, b) => a.loyalty - b.loyalty);
  crackStat(game, 'purges', 'started');
  if (!out.length) { adjust(c, { military: -3 }); crackStat(game, 'purges', 'none'); return { ok: true, msg: 'The officers are vetted; none is found wanting, and the corps resents the suspicion.' }; }
  c.purge = { start: game.month, months: 0, targets: out.map(g => g.id), warned: {}, arrested: [], fled: [], struck: [], cut: 0, spent: 0, soldiers: 0 };
  c.purge.soldiers = Math.min(c.army || 0, (c.army || 0) * PURGE.DETACH * out.length);
  return { ok: true, msg: `The security police are ordered to arrest General${out.length > 1 ? 's' : ''} ${listNames(out.map(g => g.name))}, one a month. Any of them who gets word of it first may strike, or flee.` };
}

function haltPurge(game) {
  const c = game.countries[game.player];
  if (!c.purge) return { ok: false, msg: 'No purge is under way.' };
  endPurge(game, c, 'halted');
  return { ok: true, msg: 'The purge is called off. The generals who were marked know it.' };
}

// A general is taken: held by name, his units broken up.
function arrestGeneral(game, c, g, P) {
  c.generals = (c.generals || []).filter(x => x !== g);
  if (typeof onDismissed === 'function') onDismissed(game, c, g);
  jailCharacter(game, c, g, 'officers', c.capital);
  const cut = P ? Math.min(PURGE.UNITS, Math.max(0, PURGE.UNITS_MAX - P.cut)) : PURGE.UNITS;
  if (cut > 0) { c.army *= 1 - cut; if (P) P.cut += cut; }
  if (P) P.arrested.push(g.name);
  crackStat(game, 'purges', 'arrested');
}

function tickPurge(game, c) {
  const P = c.purge;
  // While a general who struck first marches on the capital, everything waits on the outcome.
  if (c.counterBid) return;
  if (GOVS[c.gov].elections === 'free') return endPurge(game, c, 'laws');
  P.months += TIME.STEP_MONTHS;
  const at = () => P.targets.map(id => (c.generals || []).find(g => g.id === id)).filter(Boolean);
  let left = at();
  // Loyal units stand around the barracks of each marked man, paid for it, and are missing from the line.
  P.soldiers = Math.min(c.army || 0, (c.army || 0) * PURGE.DETACH * left.length);
  const pay = perStep(P.soldiers * crackBasic(c) * PURGE.PAY / 1e6);
  if (crackCanPay(c, pay)) P.spent += crackPay(game, c, pay, ['soldiers', 'officials']);
  // Word gets out: each marked general still at large may hear of it, and then strikes, flees or waits.
  const secret = c.laws && c.laws.policing === 'secret';
  for (const g of left) {
    if (P.warned[g.id] || !crackChance(game, perStepChance(PURGE.WORD * (secret ? PURGE.SECRET : 1)))) continue;
    P.warned[g.id] = game.month;
    if (crackChance(game, strikeWill(c, g))) {
      P.struck.push(g.name);
      crackStat(game, 'purges', 'struck');
      startCounterBid(game, c, g, { why: 'purge', allies: left.filter(x => x !== g).length });
      return;
    }
    if (crackChance(game, PURGE.FLEE)) {
      c.generals = c.generals.filter(x => x !== g);
      P.fled.push(g.name);
      crackStat(game, 'purges', 'fled');
      logNews(game, `${c.name}: General ${g.name}, warned that he is to be arrested, flees abroad.`, 'gov', [c.id]);
    }
  }
  left = at();
  // The security police come for the least loyal of those still at large.
  if (left.length) {
    const g = left.sort((a, b) => a.loyalty - b.loyalty)[0];
    arrestGeneral(game, c, g, P);
    if (isPlayer(game, c)) logNews(game, `${c.name}: General ${g.name} is arrested by the security police; his units are broken up.`, 'gov', [c.id]);
    left = left.filter(x => x !== g);
  }
  if (!left.length) endPurge(game, c, 'done');
}

function endPurge(game, c, why) {
  const P = c.purge;
  c.purge = null;
  if (!P) return;
  // Handpicked men take the places of those taken.
  while ((c.generals || []).length < 3) { const g = makeGeneral(game, c); g.loyalty = Math.max(g.loyalty, 70); g.favor = (g.favor || 0) + 10; c.generals.push(g); }
  if (P.arrested.length) adjust(c, { stability: -4, military: -4 });
  else if (why === 'halted') adjust(c, { military: -3 });
  // A purge called off leaves the marked men in place, and they know.
  if (why === 'halted') for (const id of P.targets) { const g = (c.generals || []).find(x => x.id === id); if (g) g.loyalty = clamp(g.loyalty - 10, 0, 100); }
  crackStat(game, 'purges', 'months', P.months);
  const parts = [];
  if (P.arrested.length) parts.push(`General${P.arrested.length > 1 ? 's' : ''} ${listNames(P.arrested)} ${P.arrested.length > 1 ? 'are' : 'is'} in prison`);
  if (P.fled.length) parts.push(`${listNames(P.fled)} fled abroad`);
  if (P.struck.length) parts.push(`${listNames(P.struck)} struck first and failed`);
  if (parts.length || isPlayer(game, c)) logNews(game, `${c.name}: the purge of the officer corps ${why === 'halted' ? 'is called off' : why === 'laws' ? 'ends with the old order' : 'is over'}${parts.length ? ': ' + parts.join('; ') : ''}${P.arrested.length ? '; loyal officers take their place' : ''}.`, 'gov', [c.id]);
}

function purgeLine(game, c) {
  const P = c.purge;
  if (!P) return '';
  const left = P.targets.filter(id => (c.generals || []).some(g => g.id === id)).length;
  return `Purge of the officer corps: month ${P.months}, ${P.arrested.length} arrested, ${left} still at large${P.fled.length ? `, ${P.fled.length} fled` : ''}`;
}

// The Arrest action on one general (characters.js): he too may strike first.
function arrestGeneralNow(game, c, g) {
  if (c.counterBid && c.counterBid.general === g.id) return { ok: false, msg: `General ${g.name} is with his troops, marching on the capital; he cannot be arrested now.` };
  if (crackChance(game, strikeWill(c, g) * PURGE.STRIKE_ARREST)) {
    crackStat(game, 'purges', 'struck');
    startCounterBid(game, c, g, { why: 'arrest', allies: 0 });
    return { ok: true, struck: true, msg: `General ${g.name} is warned before the police reach him, and calls out the units that follow him.` };
  }
  arrestGeneral(game, c, g, null);
  if (c.purge) c.purge.targets = c.purge.targets.filter(id => id !== g.id);
  return { ok: true, msg: `General ${g.name} is arrested; his units are broken up.` };
}

// ------------------------------------------------------------------ the state of emergency

// The men who would enforce it and how far they cover the country: { need, police, soldiers, willing, cover }.
function emergencyForce(game, c) {
  const K = EMERGENCY, need = Math.max(1, (c.pop || 0) * K.MEN);
  const police = Math.min(policeOf(c) * K.POLICE, policeFree(c, 'emergency'));
  const loyalty = typeof generalsLoyalty === 'function' ? generalsLoyalty(c) : c.factions.military;
  // The officers put their men on the streets as far as they are willing.
  const willing = clamp((loyalty - K.WILLING[0]) / (K.WILLING[1] - K.WILLING[0]), 0, 1);
  const soldiers = Math.min(Math.max(0, need - police), (c.army || 0) * K.DETACH * willing);
  const hold = c._bite != null ? c._bite : 1;
  return { need, police, soldiers, men: police + soldiers, loyalty, willing, hold, cover: clamp((police + soldiers) / need, 0, 1) * hold };
}
function emergencyPreviewText(game, c) {
  const F = emergencyForce(game, c);
  return ` Now: it needs ${fmtPopPlain(F.need)} men on the streets; ${fmtPopPlain(F.police)} police and ${fmtPopPlain(F.soldiers)} soldiers can be put to it${F.willing < 1 ? ` (the officers, loyalty ${Math.round(F.loyalty)}, hold back)` : ''}, covering ${Math.round(F.cover * 100)}% of the country, at ${fmtMoney(F.men * crackBasic(c) * EMERGENCY.PAY / 1e6)} a month. The soldiers are missing from the army while it lasts${F.cover < EMERGENCY.MIN_COVER ? '. With so few it would lapse within months' : ''}.`;
}

// Declare it. opts.bill false: the decree's own cost was charged elsewhere (an event's option);
// opts.relief false: so was the calm it buys.
function declareEmergency(game, c, opts) {
  opts = opts || {};
  if (c.emergency) return { ok: false, msg: 'A state of emergency is already in force.' };
  const F = emergencyForce(game, c), K = EMERGENCY;
  c.emergency = true;
  c.emergencyOp = { start: game.month, months: 0, police: F.police, soldiers: F.soldiers, cover: F.cover, spent: 0, unpaid: 0, weak: 0, relief: opts.relief !== false };
  if (opts.bill !== false) adjust(c, { intelligentsia: -K.INTEL, legitimacy: -K.LEGIT });
  crackStat(game, 'emergencies', 'declared');
  return { ok: true, msg: `Emergency powers are invoked and elections are suspended. ${fmtPopPlain(F.police)} police and ${fmtPopPlain(F.soldiers)} soldiers go onto the streets, covering ${Math.round(F.cover * 100)}% of the country${F.cover < K.MIN_COVER ? ': too few to enforce it for long' : ''}.` };
}
function liftEmergency(game, c) {
  if (!c.emergency) return { ok: false, msg: 'No state of emergency is in force.' };
  c.emergency = false; c.emergencyOp = null;
  c.nextElection = game.month + 3;
  adjust(c, { legitimacy: 5 });
  return { ok: true, msg: 'Emergency powers are lifted and the men go back to their barracks and stations. Elections are scheduled.' };
}

function tickEmergency(game, c) {
  const K = EMERGENCY;
  if (!c.emergency) { c.emergencyOp = null; return; }
  // An emergency declared elsewhere (an event, an older save) is enforced by the same rule.
  if (!c.emergencyOp) c.emergencyOp = { start: game.month, months: 0, police: 0, soldiers: 0, cover: 0, spent: 0, unpaid: 0, weak: 0, relief: false };
  const op = c.emergencyOp, F = emergencyForce(game, c);
  op.months += TIME.STEP_MONTHS;
  const pay = perStep(F.men * crackBasic(c) * K.PAY / 1e6);
  if (crackCanPay(c, pay)) {
    op.police = F.police; op.soldiers = F.soldiers; op.cover = F.cover; op.unpaid = 0;
    op.spent += crackPay(game, c, pay, ['soldiers', 'officials']);
  } else {
    // Unpaid, the men go home.
    op.police = 0; op.soldiers = 0; op.cover = 0; op.unpaid += TIME.STEP_MONTHS;
  }
  // The streets are cleared over the first months, as far as the men cover the country.
  if (op.relief && op.months <= K.MONTHS) adjust(c, { unrest: -perStep(K.UNREST / K.MONTHS) * op.cover });
  crackStat(game, 'emergencies', 'months', TIME.STEP_MONTHS);
  op.weak = op.cover < K.MIN_COVER ? op.weak + TIME.STEP_MONTHS : 0;
  if (op.weak >= K.LAPSE) {
    c.emergency = false; c.emergencyOp = null;
    c.nextElection = game.month + 3;
    adjust(c, { legitimacy: -5, stability: -5 });
    crackStat(game, 'emergencies', 'lapsed');
    logNews(game, `${c.name}: the state of emergency lapses: ${op.unpaid ? 'the men sent to enforce it went unpaid and went home' : F.willing < 0.5 ? 'the officers would not put their men on the streets' : 'there were too few men to enforce it'}. Elections are scheduled.`, isPlayer(game, c) ? 'crisis' : 'gov', [c.id]);
    if (isPlayer(game, c)) notify(game, 'The Emergency Lapses', `For ${K.LAPSE} months the state of emergency could not be enforced: ${op.unpaid ? 'the treasury could not pay the men' : F.willing < 0.5 ? `the officers (loyalty ${Math.round(F.loyalty)}) kept their men in barracks` : 'the police and soldiers we could spare covered too little of the country'}. The decree is a dead letter; elections will be held in three months, and the government looks weak.`);
  }
}

function emergencyLine(game, c) {
  const op = c.emergencyOp;
  if (!c.emergency || !op) return '';
  return `State of emergency: month ${op.months}, ${fmtPopPlain(op.police)} police and ${fmtPopPlain(op.soldiers)} soldiers on the streets, covering ${Math.round(op.cover * 100)}% of the country${op.cover < EMERGENCY.MIN_COVER ? ' (too few: it will lapse)' : ''}`;
}

// AI governments that answer to voters reach for it in a crisis, when the officers would enforce it, and lift it
// once the streets are calm or it has cost them their standing (design rule 6: the same costs and risks).
// Only they declare one, but any AI government that finds itself under one (from an older save, or one forced on
// it) lifts it by the same rule, rather than paying the men on the streets for ever.
function aiEmergency(game, c) {
  if (c.emergency) {
    const op = c.emergencyOp;
    if (op && op.months >= 6 && (c.unrest < 40 || c.legitimacy < 25 || op.months >= 24) && crackChance(game, perStepChance(0.15))) doDomestic(game, c, 'endEmergency');
    return;
  }
  if (GOVS[c.gov].elections !== 'free') return;
  if (c.stability >= CRISIS_LEVEL || c.unrest < 55) return;
  const lt = (c.leader && c.leader.traits) || [];
  const taste = clamp(0.4 + Math.max(0, c.ideo.auth) + (lt.includes('paranoid') || lt.includes('cruel') || lt.includes('militarist') ? 0.5 : 0) - (lt.includes('reformer') || lt.includes('honest') ? 0.3 : 0), 0, 1.5);
  if (!crackChance(game, perStepChance(monthlyOf(EMERGENCY.AI_RATE * taste)))) return;
  if (emergencyForce(game, c).cover < 0.5) return;
  doDomestic(game, c, 'emergency');
}

// ------------------------------------------------------------------ the month

function tickCrackdowns(game) {
  for (const c of game.countries) {
    if (!c.alive) {
      // A state that is gone holds nobody: its prisoners go home.
      if (c.jail) { for (const k of Object.keys(c.jail)) jailRelease(game, c, k, 1); c.jail = undefined; }
      c.crackdown = null; c.purge = null; c.emergencyOp = null; c.prisoners = undefined;
      // Nor does it keep a state of emergency, the regime its prisons were filled under, or a general's march on
      // a capital it no longer has.
      c.emergency = false; c.jailGov = null; c.counterBid = null;
      continue;
    }
    if (c.crackdown) tickCrackdownOp(game, c);
    if (c.purge) tickPurge(game, c);
    if (c.emergency || c.emergencyOp) tickEmergency(game, c);
    if (c.jail || c.prisoners || c.jailGov) tickPrisons(game, c);
    if (!isPlayer(game, c)) aiEmergency(game, c);
  }
}
