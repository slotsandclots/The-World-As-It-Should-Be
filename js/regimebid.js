'use strict';
// Remaking the state takes people, money and time (ROADMAP, "Power has to be carried out", step 1; the owner's
// play-test, December 11, 2026: changing the government "seems too gamey, you click a button and it happens").
//
// A government that wants another form of state no longer rolls a die. It starts a bid that goes through stages
// the player can watch, on the politics page, the alert bar and a marker on the capital:
//  1. Preparation (6 months by force, 12 by consent). Someone has to carry it out, and they are paid every month
//     from the treasury into their own savings (favorsForGroup): by force, the officers and the police (soldiers
//     and officials); by consent, the clerks who draft the new constitution and run the first vote. While they
//     are paid, the generals' and the new backers' loyalty rises. The plotters can talk: each month the secret
//     may leak (more under a free press, more with every general in on it), and a leak warns those who stand to
//     lose, who then resist harder.
//  2. The move: one month, decided by who carries it out against who resists, from measured things only:
//     the generals' loyalty, the policing law and the police budget, the new order's backers, public opinion,
//     the civil service's honesty, the tycoons who back or fear it (firms.js), the old order's backers, leaks.
//     A failure costs stability and legitimacy, the exposed officers' trust, and may bring a countercoup.
//  3. Consolidation (12 months): those the new order threatens leave. Under a harsher order clerks (the
//     educated) emigrate, and after a turn to the left so do capitalists, each with their savings, to the
//     nearest free state: real people and real money leave. Where the officers lost power to an elected
//     order, a disloyal army may still strike.
// AI governments use the same bid, by the same rules, when the public would fit another form of state much
// better than their own and the odds are good. The draws come from their own random stream ("|regimebid"),
// so a world where no bid starts follows the same course as before.

const REGIME_BID = {
  PREP: { force: 6, consent: 12 },          // months of preparation before the move
  PAY: { force: 0.0005, consent: 0.0003 },  // share of GDP a month paid to those who carry it out
  PAY_LOYALTY: 3,                           // generals' loyalty bought each paid month (force)
  BASE_LOYALTY: 0.6,                        // the new order's backers' loyalty each paid month
  CONSOLIDATE: 12,                          // months the losers resist and leave after the move
  LEAK: { base: 0.02, free: 0.08, licensed: 0.04, state: 0, perGeneral: 0.01 },
  LEAK_RESIST: 0.08, LEAK_MAX: 0.24,         // resistance added by each leak, and at most
  ODDS: { base: 0.4, gap: 1.0, max: 0.9 },  // odds = base + gap × (backing − resistance) + stability
  OFFICIALS: 0.12,                          // the old order's own officials and courts, against any change
  FAIL: { stability: 12, legitimacy: 10, generals: 10 },
  COUNTER: 0.5,                             // countercoup chance after a failure, times the resistance
  FLIGHT: { clerks: 0.004, capitalists: 0.006 }, // share a month who leave at full measure
  ARMY_STRIKE: 0.0008,                      // a month, per point of military loyalty below 50, after an opening
  AI_RATE: 0.04,                            // yearly chance an AI government with a reason starts a bid
  AI_GAP: 0.45,                             // how much nearer the public the new form must be
  AI_ODDS: 0.55, AI_ABORT: 0.25,
  UNPAID_MAX: 6,                            // months the carriers wait for their pay before they drift away
};

const BID_STAGES = { prepare: 'Preparation', consolidate: 'Consolidation' };

// The bid's own random stream (as firms.js keeps its own), so nothing else in the world is reshuffled by it.
function bidRng(game) {
  if (!game._bidRng) {
    const r = makeRng(String(game.seed) + '|regimebid');
    if (game.bidRs != null) r.setState(game.bidRs);
    Object.defineProperty(game, '_bidRng', { value: r, writable: true, configurable: true, enumerable: false });
  }
  return game._bidRng;
}
function bidStat(game, k, n) { const S = game.stats.regimeBids = game.stats.regimeBids || {}; S[k] = (S[k] || 0) + (n == null ? 1 : n); }
function bidChance(game, p) { const r = bidRng(game), v = r.chance(p); game.bidRs = r.getState(); return v; }

// Opening the state to free elections (or changing it between two free ones) goes by consent: a constitution
// drafted and put to a vote. Everything else, closing it or moving between closed orders, goes by force.
function bidKind(from, to) {
  const a = GOVS[from], b = GOVS[to];
  return b.elections === 'free' ? 'consent' : (a.elections === 'free' && b.elections === 'free' ? 'consent' : 'force');
}

function generalsLoyalty(c) {
  const G = c.generals || [];
  return G.length ? G.reduce((s, g) => s + (g.loyalty || 0), 0) / G.length : c.factions.military;
}

// The tycoons who would gain from the new order back it with their money; those who would lose resist.
// Each named firm counts once (firms.js): its tycoon's politics against the old and the new form of state.
function bidTycoons(game, c, to) {
  const F = typeof firmsOf === 'function' ? firmsOf(c).filter(f => f && f.ch && f.ch.ideo) : [];
  const back = [], fear = [];
  for (const f of F) {
    const d = ideoDist(f.ch.ideo, GOVS[c.gov]) - ideoDist(f.ch.ideo, GOVS[to]);
    if (d > 0.2) back.push(f); else if (d < -0.2) fear.push(f);
  }
  return { back, fear, n: F.length };
}

// Who carries it out: [{ key, name, v (0–1), w }]. Backing is their weighted sum.
function bidCarriers(game, c, to, kind) {
  kind = kind || bidKind(c.gov, to);
  const g = GOVS[to], out = [];
  const base = Object.keys(g.base).map(f => FACTIONS[f].name).join(', ');
  const T = bidTycoons(game, c, to);
  if (kind === 'force') {
    const G = c.generals || [];
    out.push({ key: 'army', name: `The officers (${G.length} general${G.length === 1 ? '' : 's'}, loyalty ${Math.round(generalsLoyalty(c))})`, v: generalsLoyalty(c) / 100, w: 0.4 });
    const police = clamp((repressionOf(c) - 0.4) / 1.2, 0, 1) * clamp(((c.policy && c.policy.police) || 1.5) / 3, 0.3, 1.2);
    out.push({ key: 'police', name: `The police (${lawOpt('policing', (c.laws && c.laws.policing) || 'gendarmerie').name.toLowerCase()}, budget ${((c.policy && c.policy.police) || 0).toFixed(1)}% of GDP)`, v: clamp(police, 0, 1), w: 0.2 });
    out.push({ key: 'base', name: `The new order's backers (${base})`, v: weightedLoyalty(c, g.base) / 100, w: 0.3 });
  } else {
    out.push({ key: 'base', name: `The new order's backers (${base})`, v: weightedLoyalty(c, g.base) / 100, w: 0.35 });
    out.push({ key: 'public', name: 'Public opinion', v: 1 - Math.min(1, ideoDist(c.ideo, g) / 1.6), w: 0.3 });
    out.push({ key: 'officials', name: `The civil service (corruption ${Math.round(c.corruption || 0)})`, v: clamp(1 - (c.corruption || 0) / 80, 0, 1), w: 0.25 });
  }
  if (T.n) out.push({ key: 'tycoons', name: `Tycoons who back it (${T.back.length} of ${T.n}${T.back.length ? ': ' + T.back.slice(0, 2).map(f => f.name).join(', ') : ''})`, v: T.back.length / T.n, w: 0.1 });
  else out.push({ key: 'tycoons', name: 'Business', v: c.factions.business / 100 * (g.base.business ? 1 : 0.3), w: 0.1 });
  return out;
}

// Who resists: [{ name, v }], summed.
function bidResistance(game, c, to, bid) {
  const g = GOVS[to], old = GOVS[c.gov], out = [{ name: 'The officials and courts of the present order', v: REGIME_BID.OFFICIALS }];
  let s = 0, w = 0;
  const losers = [];
  for (const f in old.base) if (!g.base[f]) { s += c.factions[f] * old.base[f]; w += old.base[f]; losers.push(FACTIONS[f].name); }
  if (w) out.push({ name: `The old order's backers who lose (${losers.join(', ')})`, v: s / w / 100 * 0.45 });
  const misfit = (ideoDist(c.ideo, g) - ideoDist(c.ideo, old)) / 1.6;
  if (misfit > 0) out.push({ name: 'The public prefers the present order', v: misfit * 0.4 });
  if (g.freedom < old.freedom - 15) {
    const L = c.movements && c.movements.liberal;
    if (L && L.support > 1) out.push({ name: `The ${MOVEMENTS.liberal.name} (${Math.round(L.support)}%, radicalism ${Math.round(L.radicalism)})`, v: clamp(L.support / 25, 0, 1) * L.radicalism / 100 * 0.3 });
  }
  if (bidKind(c.gov, to) === 'consent' && old.base.military && !g.base.military) out.push({ name: `The officers, who lose their hold (loyalty ${Math.round(generalsLoyalty(c))})`, v: (1 - generalsLoyalty(c) / 100) * 0.25 });
  const T = bidTycoons(game, c, to);
  if (T.n && T.fear.length) out.push({ name: `Tycoons who fear it (${T.fear.length} of ${T.n}: ${T.fear.slice(0, 2).map(f => f.name).join(', ')})`, v: T.fear.length / T.n * 0.15 });
  const tr = bid && typeof tycoonBidResistance === 'function' ? tycoonBidResistance(c, bid) : 0;
  if (tr > 0) out.push({ name: `Money from tycoons who fear it (${fmtMoney(bid.tyAgainst / 1e6)})`, v: tr });
  if (bid && bid.leak > 0) out.push({ name: `Word has got out (${bid.leaks} leak${bid.leaks === 1 ? '' : 's'})`, v: bid.leak });
  return out;
}

function bidOdds(game, c, to, bid) {
  const kind = bid ? bid.kind : bidKind(c.gov, to);
  const carriers = bidCarriers(game, c, to, kind), resistance = bidResistance(game, c, to, bid);
  if (bid && bid.carried) carriers.push({ key: 'carried', name: bid.carried.name, v: 1, w: bid.carried.w });
  const backing = carriers.reduce((s, x) => s + x.v * x.w, 0) / carriers.reduce((s, x) => s + x.w, 0);
  const resist = clamp(resistance.reduce((s, x) => s + x.v, 0), 0, 1);
  const chance = clamp(REGIME_BID.ODDS.base + REGIME_BID.ODDS.gap * (backing - resist) + (c.stability - 50) / 200, 0.05, REGIME_BID.ODDS.max);
  return { kind, carriers, resistance, backing, resist, chance };
}

function bidMonthlyCost(c, kind) { return REGIME_BID.PAY[kind] * (c.gdpNom || c.gdp); }

function regimeBidWhyNot(game, c, to) {
  if (to === c.gov || !GOVS[to]) return 'hidden';
  // A regime whose idea has not been born, or has not reached us (ideas.js, the 1900 start).
  const notYet = regimeNotYet(game, c, to);
  if (notYet) return notYet;
  if (c.regimeBid) return 'A change of the state is already under way.';
  if (c.stability < 30) return 'Stability must be at least 30.';
  if (c.lastRegimeTry != null && game.month - c.lastRegimeTry < REGIME_GAP) return 'The last attempt to remake the state was less than five years ago.';
  if (isAtWar(game, c.id)) return 'Not while at war.';
  return null;
}

function startRegimeBid(game, c, to) {
  const why = regimeBidWhyNot(game, c, to);
  if (why) return { ok: false, msg: why === 'hidden' ? 'Not available.' : why };
  const kind = bidKind(c.gov, to);
  c.lastRegimeTry = game.month;
  bidStat(game, 'started');
  c.regimeBid = { to, from: c.gov, kind, stage: 'prepare', start: game.month, progress: 0, need: REGIME_BID.PREP[kind], spent: 0, leaks: 0, leak: 0, unpaid: 0, fled: { clerks: 0, capitalists: 0 }, method: regimeMethod(c.gov, to) };
  const how = kind === 'force' ? 'the officers and the police are sounded out and paid' : 'a commission begins drafting a new constitution';
  if (isPlayer(game, c)) logNews(game, `${c.name}: preparations begin for the ${GOVS[to].name}; ${how}.`, 'gov', [c.id]);
  else if (kind === 'consent') logNews(game, `${c.name} begins drafting a constitution for a ${GOVS[to].name}.`, 'gov', [c.id]);
  return { ok: true, msg: `${regimeMethod(c.gov, to)}: preparations begin. ${kind === 'force' ? 'The officers and the police' : 'The drafters'} will be paid ${fmtMoney(bidMonthlyCost(c, kind))} a month for ${REGIME_BID.PREP[kind]} months; then the move is made.` };
}

// Step 2: a change of the state decided elsewhere (an event, a movement's demand met, a government that will not
// step down after losing an election) goes through the bid too: it is already carried by those who decided it
// (carried.w joins the carriers at full strength), and its preparation is shorter (months), but it still has to
// be paid for, can leak, and can fail at the move. The usual waits (stability, five years, war) do not apply:
// the decision was made. A bid already under way for the same order goes on; one for another order is dropped.
// opts: { months, name (who carries it), w (their weight), kind ('force' | 'consent'), onFail ({ winner }) }.
function startCarriedBid(game, c, to, opts) {
  opts = opts || {};
  if (!GOVS[to] || to === c.gov || !regimeReached(game, c, to)) return { ok: false, msg: 'Not available.' };
  if (c.regimeBid && c.regimeBid.to === to && c.regimeBid.stage === 'prepare') return { ok: true, msg: 'Already under way.', bid: c.regimeBid };
  if (c.regimeBid) {
    // Overtaken: a bid in preparation is dropped (its own onFail still applies), a consolidation is cut short.
    const old = c.regimeBid;
    c.regimeBid = null;
    if (old.stage === 'prepare') { bidStat(game, 'overtaken'); bidEndedUnwon(game, c, old); }
    if (isPlayer(game, c)) notify(game, 'Overtaken by Events', old.stage === 'prepare' ? `The preparations for the ${GOVS[old.to].name} are abandoned: events have chosen another course, the ${GOVS[to].name}. ${fmtMoney(old.spent)} was spent on them.` : `The consolidation of the ${GOVS[old.to].name} is cut short: events have chosen another course, the ${GOVS[to].name}.`);
  }
  const kind = opts.kind || bidKind(c.gov, to), need = Math.max(1, opts.months || 2);
  c.lastRegimeTry = game.month;
  bidStat(game, 'started'); bidStat(game, 'carried');
  c.regimeBid = { to, from: c.gov, kind, stage: 'prepare', start: game.month, progress: 0, need, spent: 0, leaks: 0, leak: 0, unpaid: 0, fled: { clerks: 0, capitalists: 0 }, method: regimeMethod(c.gov, to), carried: { name: opts.name || 'Those who decided it', w: opts.w != null ? opts.w : 0.3 } };
  if (opts.onFail) c.regimeBid.onFail = opts.onFail;
  return { ok: true, bid: c.regimeBid, msg: `${regimeMethod(c.gov, to)}: it must be carried out, over ${need} month${need === 1 ? '' : 's'}.` };
}

// A bid that ends without the move succeeding: a government that would not step down and could not make it stick
// hands office to the winners of the election (onFail), however the bid ends.
function bidEndedUnwon(game, c, B) {
  if (B && B.onFail && B.onFail.winner != null && c.parties && c.parties.some(p => p.id === B.onFail.winner) && c.rulingParty !== B.onFail.winner) {
    setRulingParty(game, c, B.onFail.winner);
    logNews(game, `${c.name}: the attempt to annul the election is over; the winners take office.`, 'gov', [c.id]);
  }
}

// internal: the bid collapses by itself (unpaid, the AI's own judgement). A bid carried by others' decision (an
// event, a movement's demand, a refusal to step down) cannot be called off: the decision was made and acted on.
function callOffRegimeBid(game, c, internal) {
  const B = c.regimeBid;
  if (!B || B.stage !== 'prepare') return { ok: false, msg: 'Nothing to call off.' };
  if (B.carried && !internal) return { ok: false, msg: `The ${B.method.toLowerCase()} was decided and set in motion by others (${B.carried.name.toLowerCase()}); it cannot be called off now. It succeeds or fails at the move.` };
  c.regimeBid = null;
  bidEndedUnwon(game, c, B);
  bidStat(game, 'dropped');
  // Those who were let in on it, and paid, remember being dropped.
  if (B.kind === 'force') for (const g of c.generals || []) g.loyalty = clamp(g.loyalty - 5, 0, 100);
  adjust(c, { legitimacy: B.leaks ? -4 : 0 });
  if (isPlayer(game, c) || B.leaks) logNews(game, `${c.name}: the plans for a ${GOVS[B.to].name} are quietly dropped.`, 'gov', [c.id]);
  return { ok: true, msg: `The plans are dropped. ${fmtMoney(B.spent)} was spent; the state cannot be remade again before five years have passed since the start.` };
}

// The nearest foreign province of a state with free elections (any foreign one if none is within reach):
// where those who leave a harsher order go.
function bidRefuge(game, c) {
  const provs = game.world.provinces, start = provs[c.capital];
  if (!start) return null;
  const seen = new Set([start.id]);
  let frontier = [start.id], any = null;
  for (let depth = 1; depth <= 10 && frontier.length; depth++) {
    const next = [];
    for (const id of frontier) for (const q of provs[id].neighbors) {
      if (seen.has(q)) continue;
      seen.add(q); next.push(q);
      const d = provs[q];
      if (d.owner < 0 || d.owner === c.id || !d.pops) continue;
      const h = game.countries[d.owner];
      if (!h || !h.alive || atWarWith(game, c.id, h.id)) continue;
      if (GOVS[h.gov].elections === 'free') return d;
      if (!any) any = d;
    }
    frontier = next;
  }
  return any;
}

// n people of class t leave our provinces where most of them live, for province `to` abroad, with their savings
// and their trade (skills go with them). Returns how many left.
function bidEmigrate(game, c, t, share, to) {
  const own = provincesOf(game, c.id).filter(p => p.pops && (p.pops[t] || 0) > 50 && p.occ == null);
  const want = own.reduce((s, p) => s + p.pops[t], 0) * share;
  // They leave from the cities where most of them live.
  const provs = own.sort((a, b) => b.pops[t] - a.pops[t]).slice(0, 3), top = provs.reduce((s, p) => s + p.pops[t], 0);
  let gone = 0;
  for (const p of provs) {
    const n = Math.min(p.pops[t] * 0.2, want * p.pops[t] / top);
    if (n < 1) continue;
    const w = p.wealth ? p.wealth[t] || 0 : 0;
    p.pops[t] -= n; p.pop -= n;
    arriveWith(to, t, n, w); to.pop += n;
    const cw = n / Math.max(1, to.pop);
    for (const k in p.cult) to.cult[k] = (to.cult[k] || 0) + p.cult[k] * cw;
    if (p.rel && to.rel) for (const k in p.rel) to.rel[k] = (to.rel[k] || 0) + p.rel[k] * cw;
    to.cult = normShares(to.cult); if (to.rel) to.rel = normShares(to.rel);
    gone += n;
  }
  // The regime step runs after the month's national totals are counted (sim.js tickCountry): both nations count
  // the move now, or a small host would show last month's people while its province holds the newcomers.
  if (gone > 0) {
    recomputeCountry(game, c);
    if (to.owner >= 0 && game.countries[to.owner]) recomputeCountry(game, game.countries[to.owner]);
  }
  return gone;
}

function bidMove(game, c) {
  const B = c.regimeBid, to = B.to;
  const O = bidOdds(game, c, to, B);
  B.odds = O.chance;
  if (bidChance(game, O.chance)) {
    const wasFree = free(c), from = c.gov;
    changeGovernment(game, c, to, 'reform', { keepLeader: true });
    if (wasFree && !free(c)) adjust(c, { freedom: -20, intelligentsia: -20, approval: -8 });
    if (!wasFree && free(c)) adjust(c, { freedom: 10, intelligentsia: 15, approval: 5 });
    bidStat(game, 'won');
    c.regimeBid = Object.assign(B, { stage: 'consolidate', from, months: REGIME_BID.CONSOLIDATE, movedAt: game.month });
    if (isPlayer(game, c)) notify(game, 'A New Order', `${B.method} succeeds after ${B.progress} months of preparation (the odds were ${Math.round(O.chance * 100)}%). The ${formalName(c)} is proclaimed. For a year those who lose by it will resist${GOVS[to].freedom < GOVS[from].freedom - 15 ? ', and the educated begin to leave' : ''}.`);
    return true;
  }
  const F = REGIME_BID.FAIL;
  c.regimeBid = null;
  bidStat(game, 'failed');
  bidEndedUnwon(game, c, B);
  adjust(c, { stability: -(F.stability + O.resist * 10), legitimacy: -F.legitimacy });
  if (B.kind === 'force') for (const g of c.generals || []) g.loyalty = clamp(g.loyalty - F.generals, 0, 100);
  logNews(game, `${c.name}: the attempt to proclaim a ${GOVS[to].name} fails${B.kind === 'force' ? ': the officers waver and the plotters are exposed' : ': the new constitution is voted down'}.`, 'gov', [c.id]);
  if (bidChance(game, REGIME_BID.COUNTER * O.resist)) {
    const r = pickRevolution(game, c);
    if (isPlayer(game, c)) notify(game, 'The Attempt Fails', `${B.method} fails (the odds were ${Math.round(O.chance * 100)}%), and those who resisted strike back.`);
    if (r.how === 'revolution' && typeof triggerUprising === 'function') triggerUprising(game, c, { gov: r.gov, source: 'crisis' });
    else changeGovernment(game, c, r.gov, r.how);
  } else if (isPlayer(game, c)) notify(game, 'The Attempt Fails', `${B.method} fails (the odds were ${Math.round(O.chance * 100)}%). Stability and legitimacy fall${B.kind === 'force' ? ', and the officers who were exposed trust us less' : ''}.`);
  return false;
}

// ------------------------------------------------------------------ the counter-bid (step 4)
// A general the government has moved against (a purge, an arrest: crackdown.js) may strike first. His is a bid
// for power too, made against the government instead of by it. It is carried by his own command, the officers'
// disaffection and the other generals marked for arrest, who have nothing left to lose; the secret police who
// watch the barracks and a regime that keeps its army in check stand against it. He calls out the units that
// follow him (missing from the government's army meanwhile) and a month later the move is made: he takes
// power (generalCoup, characters.js), or he is crushed, his units are broken up and he goes to prison.
const COUNTER_BID = { MONTHS: 1, BASE: 0.25, SKILL: 0.05, ALLY: 0.08, SECRET: 0.05, PROOF: 0.7, MIN: 0.1, MAX: 0.85, UNITS: 0.06 };

function counterBidOdds(game, c, B) {
  const K = COUNTER_BID, g = (c.generals || []).find(x => x.id === B.general);
  const carriers = [], resistance = [];
  if (g) carriers.push({ name: `General ${g.name}'s own command (military skill ${g.skills.mil})`, v: K.BASE + (g.skills.mil - 5) * K.SKILL });
  carriers.push({ name: `The officers' disaffection (the military's loyalty is ${Math.round(c.factions.military)})`, v: (50 - c.factions.military) / 100 });
  if (B.allies > 0) carriers.push({ name: `${B.allies} other general${B.allies === 1 ? '' : 's'} marked for arrest, with nothing left to lose`, v: B.allies * K.ALLY });
  if (c.laws && c.laws.policing === 'secret') resistance.push({ name: 'The secret police, who watch the barracks', v: K.SECRET });
  let chance = carriers.reduce((s, x) => s + x.v, 0) - resistance.reduce((s, x) => s + x.v, 0);
  if (c.coupProofMonths > 0) { resistance.push({ name: 'The army is kept in check by rival commands', v: chance * (1 - K.PROOF) }); chance *= K.PROOF; }
  return { carriers, resistance, chance: clamp(chance, K.MIN, K.MAX) };
}

// opts: { why ('purge' | 'arrest'), allies (other marked generals still at large) }.
function startCounterBid(game, c, g, opts) {
  opts = opts || {};
  if (c.counterBid || !(c.generals || []).includes(g)) return { ok: false, msg: 'Not available.' };
  const B = c.counterBid = { general: g.id, name: g.name, start: game.month, progress: 0, need: COUNTER_BID.MONTHS, why: opts.why || 'purge', allies: opts.allies || 0, soldiers: (c.army || 0) * COUNTER_BID.UNITS };
  bidStat(game, 'counter');
  const O = counterBidOdds(game, c, B);
  logNews(game, `${c.name}: General ${g.name}, warned that he is to be arrested, calls out the units that follow him and marches on the capital.`, isPlayer(game, c) ? 'crisis' : 'gov', [c.id]);
  if (isPlayer(game, c)) notify(game, 'A General Strikes First', `General ${g.name} got word that the security police were coming for him. He has called out the units that follow him (${fmtPopPlain(B.soldiers)} soldiers, lost to our army meanwhile) and is marching on the capital. Within a month it is decided: his chance of taking power is ${Math.round(O.chance * 100)}%.`, { charId: g.id });
  return { ok: true, bid: B };
}

// Returns true if the general took power.
function tickCounterBid(game, c) {
  const B = c.counterBid, K = COUNTER_BID, g = (c.generals || []).find(x => x.id === B.general);
  if (!g) { c.counterBid = null; return false; } // dead or gone before the move
  B.progress += TIME.STEP_MONTHS;
  if (B.progress < B.need) return false;
  const O = counterBidOdds(game, c, B);
  c.counterBid = null;
  if (bidChance(game, O.chance)) {
    bidStat(game, 'counterWon');
    c.purge = null;
    generalCoup(game, c, g);
    return true;
  }
  // Crushed: his units are broken up and he is taken.
  bidStat(game, 'counterCrushed');
  c.generals = c.generals.filter(x => x !== g);
  c.army *= 1 - K.UNITS;
  if (c.purge) c.purge.cut = (c.purge.cut || 0) + K.UNITS;
  if (typeof jailCharacter === 'function') jailCharacter(game, c, g, 'officers', c.capital);
  adjust(c, { stability: -3 });
  logNews(game, `A coup attempt by General ${g.name} in ${c.name} is crushed; his units are broken up and he is taken to prison.`, 'gov', [c.id]);
  if (isPlayer(game, c)) notify(game, 'The General Is Crushed', `General ${g.name}'s march on the capital fails (his chance was ${Math.round(O.chance * 100)}%). The units that followed him are broken up, and he is in prison.`);
  return false;
}

function counterBidLine(game, c) {
  const B = c.counterBid;
  return B ? `General ${B.name} marches on the capital: his chance of taking power is ${Math.round(counterBidOdds(game, c, B).chance * 100)}%` : '';
}

function tickRegimeBid(game, c) {
  if (c.counterBid) tickCounterBid(game, c);
  const B = c.regimeBid;
  if (!B) { if (!isPlayer(game, c)) aiRegimeBid(game, c); return; }
  if (B.stage === 'prepare') {
    if (B.from !== c.gov || (isAtWar(game, c.id) && !B.carried)) {
      // Overtaken by events: a coup, a revolution or a war.
      c.regimeBid = null;
      bidEndedUnwon(game, c, B);
      if (isPlayer(game, c)) notify(game, 'The Plans Are Overtaken', `The preparations for the ${GOVS[B.to].name} are abandoned${isAtWar(game, c.id) ? ': we are at war' : ': the state has changed hands'}.`);
      return;
    }
    if (!isPlayer(game, c) && !B.carried && bidOdds(game, c, B.to, B).chance < REGIME_BID.AI_ABORT) { callOffRegimeBid(game, c, true); return; }
    const cost = perStep(bidMonthlyCost(c, B.kind));
    // Tycoons who gain by it pay part of the cost from their firms' cash; those who fear it pay the
    // resistance (tycoonpower.js).
    // What they would pay is worked out first; their money moves only once the treasury can pay the rest.
    const tyc = typeof tycoonsFundBid === 'function' ? tycoonsFundBid(game, c, B, cost, true) : 0;
    if (c.treasury - (cost - tyc) < -(c.gdpNom || c.gdp)) {
      // Unpaid, the officers and drafters wait a while, then drift away: the bid collapses.
      B.unpaid = (B.unpaid || 0) + TIME.STEP_MONTHS;
      if (B.unpaid >= REGIME_BID.UNPAID_MAX) {
        callOffRegimeBid(game, c, true);
        bidStat(game, 'unpaid');
        if (isPlayer(game, c)) notify(game, 'The Plans Collapse', `For ${Math.round(B.unpaid)} months the treasury could not pay those who were to carry out the ${B.method.toLowerCase()}, and they have drifted away. The bid is over; the state cannot be remade again before five years have passed since it began.`);
      }
      return;
    }
    if (typeof tycoonsFundBid === 'function') tycoonsFundBid(game, c, B, cost);
    adjustTreasury(game, c, -(cost - tyc));
    favorsForGroup(game, c, B.kind === 'force' ? 'military' : 'intelligentsia', cost);
    B.spent += cost;
    B.progress += TIME.STEP_MONTHS;
    if (B.kind === 'force') for (const g of c.generals || []) g.loyalty = clamp(g.loyalty + perStep(REGIME_BID.PAY_LOYALTY), 0, 100);
    for (const f in GOVS[B.to].base) c.factions[f] = clamp(c.factions[f] + perStep(REGIME_BID.BASE_LOYALTY), 0, 100);
    // The secret may leak.
    const L = REGIME_BID.LEAK, press = (c.laws && c.laws.press) || 'licensed';
    const leak = L.base + (L[press] || 0) + (B.kind === 'force' ? (c.generals || []).length * L.perGeneral : 0);
    if (B.kind === 'force' && bidChance(game, perStepChance(leak))) {
      B.leaks++;
      B.leak = Math.min(REGIME_BID.LEAK_MAX, B.leak + REGIME_BID.LEAK_RESIST);
      const old = GOVS[c.gov];
      for (const f in old.base) if (!GOVS[B.to].base[f]) c.factions[f] = clamp(c.factions[f] - 3, 0, 100);
      if (GOVS[B.to].freedom < old.freedom - 15) { const M = ensureMovements(c).liberal; M.radicalism = clamp(M.radicalism + 6, 0, 100); }
      if (free(c)) adjust(c, { legitimacy: -4 });
      logNews(game, `${c.name}: rumors spread of a plot to proclaim a ${GOVS[B.to].name}; those who would lose by it close ranks.`, 'gov', [c.id]);
    }
    if (B.progress >= B.need) bidMove(game, c);
    return;
  }
  // Consolidation: those the new order threatens leave, and the losers may strike back.
  const from = GOVS[B.from], now = GOVS[c.gov];
  if (c.gov !== B.to) { c.regimeBid = null; return; }
  const F = REGIME_BID.FLIGHT;
  const harsher = clamp((from.freedom - now.freedom - 15) / 40, 0, 1.5), left = clamp((from.econ - now.econ - 0.4) / 0.8, 0, 1.5);
  if (harsher > 0 || left > 0) {
    let dest = B.dest != null ? game.world.provinces[B.dest] : null;
    if (!dest || dest.owner === c.id || dest.owner < 0) { dest = bidRefuge(game, c); B.dest = dest ? dest.id : null; }
    if (dest) {
      if (harsher > 0) B.fled.clerks += bidEmigrate(game, c, 'clerks', perStep(F.clerks * harsher), dest);
      if (left > 0) B.fled.capitalists += bidEmigrate(game, c, 'capitalists', perStep(F.capitalists * left), dest);
    }
  }
  if (B.kind === 'consent' && from.base.military && !now.base.military && c.factions.military < 50 && bidChance(game, perStepChance(REGIME_BID.ARMY_STRIKE * (50 - c.factions.military)))) {
    c.regimeBid = null;
    logNews(game, `${c.name}: the officers will not serve the new order and seize power.`, 'gov', [c.id]);
    bidStat(game, 'armyStrikes');
    changeGovernment(game, c, 'junta', 'coup');
    return;
  }
  B.months = countdown(B.months);
  if (B.months <= 0) {
    c.regimeBid = null;
    const gone = B.fled.clerks + B.fled.capitalists;
    bidStat(game, 'fled', gone);
    if (isPlayer(game, c) || gone > 1000) logNews(game, `${c.name}: the ${GOVS[c.gov].name} is settled${gone > 1000 ? `; ${fmtPopPlain(B.fled.clerks)} clerks${B.fled.capitalists > 100 ? ` and ${fmtPopPlain(B.fled.capitalists)} capitalists` : ''} left the country rather than live under it` : ''}.`, 'gov', [c.id]);
  }
}

// AI governments remake the state by the same rules, when the public would fit another form much better.
function aiRegimeBid(game, c) {
  if (c.stability < 40 || (c.monthsInRegime || 0) < 60 || isAtWar(game, c.id)) return;
  if (c.lastRegimeTry != null && game.month - c.lastRegimeTry < REGIME_GAP) return;
  if (!bidChance(game, perStepChance(monthlyOf(REGIME_BID.AI_RATE)))) return;
  const now = ideoDist(c.ideo, GOVS[c.gov]);
  let best = null, bv = 0;
  for (const k of GOV_ORDER) {
    if (k === c.gov || !regimeReached(game, c, k)) continue;
    const gain = now - ideoDist(c.ideo, GOVS[k]);
    if (gain < REGIME_BID.AI_GAP) continue;
    const odds = bidOdds(game, c, k).chance;
    if (odds < REGIME_BID.AI_ODDS) continue;
    if (gain * odds > bv) { bv = gain * odds; best = k; }
  }
  if (best) startRegimeBid(game, c, best);
}

// One line for the alert bar and the map marker.
function regimeBidLine(game, c) {
  const B = c.regimeBid;
  if (!B) return '';
  if (B.stage === 'prepare') return `${B.method}: preparing (${B.progress} of ${B.need} months${B.unpaid ? ', stalled for want of money' : ''}), odds ${Math.round(bidOdds(game, c, B.to, B).chance * 100)}%`;
  return `The ${GOVS[B.to].name} consolidates (${Math.max(0, Math.round(B.months))} months left)`;
}
