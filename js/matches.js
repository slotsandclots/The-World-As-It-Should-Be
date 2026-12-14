'use strict';
// Royal marriages between houses (ROADMAP "Ruling houses and dynasties", step 3; Order item 14c).
//
// Reigning houses marry across borders. A match is offered by one house to another through an envoy and
// answered months later by the nation asked (the player in a dialog, an AI nation by the same weights);
// once accepted, the couple is betrothed and married half a year on. The spouse who moves takes a dowry
// from their own treasury to the other's (real money, paid in foreign currency where the payer has it,
// as approaches.js pays loans), lives at the other court, and the couple's children are born into the
// house of the court they live in.
//
// What a marriage does, each through something that exists:
//  - Relations: the wedding is a chronicle record (`marriage`, naming both nations) that the diplomatic
//    memory reads (chronicle.js, memoryRelation): it does not fade while the couple lives and both houses
//    reign, and fades from the day the tie ends (slower if they had children). A marriage broken by a
//    war between the two nations, or annulled, is remembered as a grudge (`marriageBroken`).
//  - Claims: the children carry the blood of both houses. When a house's own line fails, the crown goes
//    to its blood abroad (foreignHeir: a grandson through a daughter married out), who founds a branch
//    of their house on the new throne; a claimant who already wears or is heir to another crown is passed
//    over, and their nation holds a cause (dynasticClaim, for the AI's reasons for war).
//  - Politics at home: a consort of another faith beside the crowned head costs the clergy's loyalty
//    while they live (consortFaithLoyalty, read by interestTargets), and a wedding with a nation the
//    people remember as an enemy costs approval in proportion to what they remember.
// Families draw on their own random stream (houses.js, kinRng), so the AI's matches, answers and
// annulments never take numbers from the world's stream.
//
// game.kin.matches: [{ id, a (nation asking), b (nation asked), pa, pb (kin ids: a's member, b's member),
//                      st: 'asked'|'betrothed', m (month sent), due (month the answer or wedding is due),
//                      ally (an alliance clause was signed) }]
// game.kin.ties:    [{ a, b, pa, pb, m (wedding month), mover (kin id of the one who moved) }]
// person fields added here: court (the house whose court a spouse who married abroad lives at), faith.

const MATCH = {
  CHANCE: 0.4,          // yearly chance that a monarchy with someone to marry sends an envoy
  ENVOY: [2, 4],        // months before the answer comes back
  BETROTHAL: 6,         // months from the answer to the wedding
  DOWRY: 0.0015,        // the dowry: this share of the paying state's yearly GDP (half again for a crown or an heir)
  LOCAL_AFTER: 26,      // those nearest the throne marry at home only after this age (matches come first)
  NEAR: 4,              // nearest the throne: the crowned head and the first four in line
  AGE_GAP: 12,          // years between the two at most
  CAUSE_YEARS: 10,      // a crown lost to another house gives a claimant's nation a cause this long
  ANNUL_YEARS: 10,      // a childless marriage of a crowned head with no heir may be annulled after this
  ANNUL_CHANCE: 0.2,    // ... with this yearly chance
  CONSORT_CLERGY: 3,    // clergy loyalty lost while a consort of another faith sits beside the crowned head
  GRUDGE_APPROVAL: 0.2, // approval lost at a wedding per point of remembered grudge between the two nations
  GRUDGE_MAX: 3,
  BLOOD_DEPTH: 4,       // how far the blood of a house is followed abroad (a grandchild of a sister is 4)
};

function matchStore(game) {
  const K = game.kin;
  if (!K) return null;
  if (!K.matches) K.matches = [];
  if (!K.ties) K.ties = [];
  if (K.nextMatch == null) K.nextMatch = 1;
  return K;
}

function isMonarchy(c) { return !!c && (c.gov === 'absMonarchy' || c.gov === 'constMonarchy'); }

// The royal house reigning in a nation, if any.
function royalHouseOf(game, c) {
  if (!c || !c.alive || !game.kin || !isMonarchy(c)) return null;
  const h = reigningHouse(game, c);
  return h && h.kind === 'royal' && h.status === 'reigning' && h.seat === c.id ? h : null;
}

// Where someone lives: the nation of the court they married into, else their own house's seat.
function courtNation(game, p) {
  const h = kinHouse(game, p.court != null ? p.court : p.house);
  return h ? game.countries[h.seat] || null : null;
}

// Nearest the throne, per house and month: person id -> place (0 the crowned head, 1 the first in line...).
const NEAR_CACHE = typeof WeakMap === 'function' ? new WeakMap() : null;
function throneOrder(game, h) {
  let hit = NEAR_CACHE && NEAR_CACHE.get(game);
  if (!hit || hit.month !== game.month) { hit = { month: game.month, map: new Map() }; if (NEAR_CACHE) NEAR_CACHE.set(game, hit); }
  if (hit.map.has(h.id)) return hit.map.get(h.id);
  const order = new Map(), c = game.countries[h.seat];
  if (c && h.status === 'reigning') {
    const R = personOfChar(game, crownedChar(c));
    if (R && R.house === h.id) {
      order.set(R.id, 0);
      lineOfSuccession(game, h, c, 8).forEach((p, i) => order.set(p.id, i + 1));
    }
  }
  hit.map.set(h.id, order);
  return order;
}
function placeOf(game, p) {
  const h = kinHouse(game, p.house);
  if (!h) return 99;
  const o = throneOrder(game, h).get(p.id);
  return o == null ? 99 : o;
}
function placeWords(game, p) {
  const n = placeOf(game, p), c = courtNation(game, p);
  if (n === 0) return `${p.female ? 'Queen' : 'King'}${c ? ' of ' + c.name : ''}`;
  if (n === 1) return `heir to the throne${c ? ' of ' + c.name : ''}`;
  if (n < 99) return `${['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'][n] || n + 'th'} in line`;
  return 'of the royal house';
}

function matchPending(game, id) {
  const K = game.kin;
  return !!(K && K.matches && K.matches.some(M => M.pa === id || M.pb === id));
}

// Free to marry abroad: a living member of a reigning royal house, at home, unmarried or widowed, of age.
function matchEligible(game, p) {
  if (!p || p.died != null || p.distant || p.court != null) return false;
  const h = kinHouse(game, p.house);
  if (!h || h.kind !== 'royal' || h.status !== 'reigning') return false;
  const c = game.countries[h.seat];
  if (!c || !c.alive || !isMonarchy(c)) return false;
  const s = kinPerson(game, p.spouse);
  if (s && s.died == null) return false;
  const a = personAge(game, p);
  if (p.female ? a < 16 || a > 36 : a < 17 || a > 50) return false;
  return !matchPending(game, p.id);
}

// Parents and grandparents: two people sharing one are too close to marry (first cousins and nearer).
function closeAncestors(game, p) {
  const out = new Set([p.id]);
  for (const id of [p.father, p.mother]) {
    if (id == null) continue;
    out.add(id);
    const q = kinPerson(game, id);
    if (q) for (const g of [q.father, q.mother]) if (g != null) out.add(g);
  }
  return out;
}
function tooClose(game, a, b) {
  const A = closeAncestors(game, a);
  for (const x of closeAncestors(game, b)) if (A.has(x)) return true;
  return false;
}

function fertilityWords(game, p) {
  const sibs = new Set();
  for (const id of [p.father, p.mother]) { const q = kinPerson(game, id); if (q) for (const k of q.children) sibs.add(k); }
  return sibs.size >= 4 ? 'from a large family' : sibs.size <= 1 ? 'an only child' : '';
}
function healthWords(p) { return p.health < 40 ? 'in poor health' : p.traits.includes('sickly') ? 'frail' : p.traits.includes('robust') ? 'robust' : ''; }
function personWords(game, p) {
  const w = [`${personAge(game, p)}`, placeWords(game, p), healthWords(p), fertilityWords(game, p)].filter(Boolean);
  return `${p.first} ${p.last} (${w.join(', ')})`;
}

// A shared danger draws houses together: a nation both are at war with, or that both hate.
function sharedEnemy(game, A, B) {
  for (const X of game.countries) {
    if (!X.alive || X.id === A.id || X.id === B.id) continue;
    const a = atWarWith(game, A.id, X.id) || relation(game, A.id, X.id) < -40;
    const b = atWarWith(game, B.id, X.id) || relation(game, B.id, X.id) < -40;
    if (a && b) return X;
  }
  return null;
}

// How nation D weighs a match between its member d and nation O's member o: a weight (0: refused) and
// the reason that weighs most against it, in words. The same weights decide an AI's offers and answers.
function matchWeighs(game, D, O, d, o) {
  if (!D || !O || !D.alive || !O.alive || D.id === O.id) return { w: 0, why: 'there is no one to treat with' };
  if (atWarWith(game, D.id, O.id)) return { w: 0, why: 'we are at war' };
  if (d.female === o.female) return { w: 0, why: 'the match is impossible' };
  if (tooClose(game, d, o)) return { w: 0, why: 'the two are too closely related' };
  const gap = Math.abs(personAge(game, d) - personAge(game, o));
  if (gap > MATCH.AGE_GAP) return { w: 0, why: 'the ages are too far apart' };
  const parts = [];
  const rel = relation(game, D.id, O.id);
  parts.push([clamp((rel + 40) / 60, 0, 2), 'relations between us are too cold']);
  parts.push([clamp(Math.sqrt(apGdp(O) / Math.max(1e-9, apGdp(D))), 0.5, 1.6), 'their house is too small a power for ours']);
  const pd = placeOf(game, d), po = placeOf(game, o);
  const worth = n => (n === 0 ? 1.6 : n === 1 ? 1.4 : n <= 3 ? 1.1 : 0.8);
  parts.push([worth(po), 'they offer someone far from their throne']);
  if (pd <= 1 && po > 3) parts.push([0.6, 'they think the match beneath our heir']);
  if (gap > 8) parts.push([0.7, 'the ages are far apart']);
  if (healthWords(o) === 'frail' || o.health < 40) parts.push([0.7, 'they fear for the candidate\'s health']);
  parts.push([1 - 0.4 * ideoDist(GOVS[D.gov], GOVS[O.gov]), 'our regimes are too far apart']);
  if (sharedEnemy(game, D, O)) parts.push([1.3, '']);
  if (typeof memoryRelation === 'function') { const mem = memoryRelation(game, D.id, O.id); if (mem < 0) parts.push([1 + mem / 30, 'our people remember them as enemies']); }
  let w = 1, worst = null;
  for (const [f, why] of parts) { w *= f; if (why && f < 1 && (!worst || f < worst[0])) worst = [f, why]; }
  return { w: Math.max(0, w), why: worst ? worst[1] : 'they had other plans' };
}

// The spouse who moves: the one further from their throne; between equals the bride.
function matchMover(game, a, b) {
  const pa = placeOf(game, a), pb = placeOf(game, b);
  if ((pa <= 1) !== (pb <= 1)) return pa <= 1 ? b : a;
  return a.female ? a : b;
}
function dowryOf(game, M) {
  const K = game.kin, a = K.people[M.pa], b = K.people[M.pb];
  if (!a || !b) return { payer: null, to: null, amt: 0 };
  const mover = matchMover(game, a, b), host = mover === a ? b : a;
  const payer = courtNation(game, mover), to = courtNation(game, host);
  if (!payer || !to) return { payer: null, to: null, amt: 0 };
  return { payer, to, amt: MATCH.DOWRY * apGdp(payer) * (placeOf(game, host) <= 1 ? 1.5 : 1), mover, host };
}

// ------------------------------------------------------------------ offering a match

// Our member and theirs who would best suit, for a nation weighing a match with another: the most important
// of ours free to marry, and the candidate of theirs we would value most and who would not refuse outright.
function bestPair(game, A, B) {
  const ha = royalHouseOf(game, A), hb = royalHouseOf(game, B);
  if (!ha || !hb) return null;
  const ours = livingMembers(game, ha).filter(p => matchEligible(game, p)).sort((x, y) => placeOf(game, x) - placeOf(game, y) || x.born - y.born);
  const theirs = livingMembers(game, hb).filter(p => matchEligible(game, p));
  for (const a of ours.slice(0, 3)) {
    let best = null;
    for (const b of theirs) {
      const mine = matchWeighs(game, A, B, a, b), yours = matchWeighs(game, B, A, b, a);
      if (!(mine.w > 0) || !(yours.w > 0)) continue;
      if (!best || mine.w > best.w) best = { a, b, w: mine.w };
    }
    if (best) return best;
  }
  return null;
}

function proposeMatchFor(game, A, B, a, b) {
  const K = matchStore(game);
  const rng = kinRng(game);
  const M = { id: K.nextMatch++, a: A.id, b: B.id, pa: a.id, pb: b.id, st: 'asked', m: game.month, due: game.month + rng.int(MATCH.ENVOY[0], MATCH.ENVOY[1]) };
  K.matches.push(M);
  houseRecord(game, kinHouse(game, a.house), 'proposal', [a, b], { to: B.id });
  const st = (game.stats = game.stats || {}).matches = game.stats.matches || {};
  st.proposed = (st.proposed || 0) + 1;
  return M;
}

// The player offers one of their house to one of another's (the House page, the Diplomacy page).
function proposeMatch(game, aId, bId) {
  if (!matchStore(game)) return { ok: false, msg: 'No house reigns here.' };
  const A = game.countries[game.player], a = kinPerson(game, aId), b = kinPerson(game, bId);
  if (!A || !A.alive || !a || !b) return { ok: false, msg: 'Not available.' };
  if (courtNation(game, a) !== A || royalHouseOf(game, A) !== kinHouse(game, a.house)) return { ok: false, msg: 'Only a member of our own reigning house can be offered.' };
  const B = courtNation(game, b);
  if (!B || B === A || royalHouseOf(game, B) !== kinHouse(game, b.house)) return { ok: false, msg: 'They are not of a reigning house abroad.' };
  if (game.kin.matches && game.kin.matches.some(M => M.a === A.id && M.st === 'asked')) return { ok: false, msg: 'Our envoy is already abroad with an offer: wait for the answer.' };
  if (!matchEligible(game, a)) return { ok: false, msg: `${a.first} is not free to marry.` };
  if (!matchEligible(game, b)) return { ok: false, msg: `${b.first} is not free to marry.` };
  const v = matchWeighs(game, B, A, b, a);
  if (!(v.w > 0)) return { ok: false, msg: `They would not hear of it: ${v.why}.` };
  const M = proposeMatchFor(game, A, B, a, b);
  return { ok: true, msg: `Our envoy leaves for ${B.name} to offer ${a.first} for ${b.first} ${b.last}. The answer will come in about ${M.due - game.month} months.` };
}

// What the player can offer on the House page: their candidates abroad for one of ours, best first.
function matchCandidates(game, aId) {
  const A = game.countries[game.player], a = kinPerson(game, aId);
  if (!A || !a || !matchEligible(game, a)) return [];
  const out = [];
  for (const B of game.countries) {
    if (B === A || !royalHouseOf(game, B)) continue;
    for (const b of livingMembers(game, royalHouseOf(game, B))) {
      if (!matchEligible(game, b) || b.female === a.female) continue;
      const v = matchWeighs(game, B, A, b, a);
      out.push({ nation: B, p: b, w: v.w, why: v.why, words: personWords(game, b), dowry: dowryOf(game, { pa: a.id, pb: b.id }) });
    }
  }
  return out.sort((x, y) => y.w - x.w);
}

// ------------------------------------------------------------------ the answer (an approach, as approaches.js)

function matchOf(game, ctx) {
  const K = game.kin;
  if (!K || !K.matches || !ctx || ctx.match == null) return null;
  return K.matches.find(M => M.id === ctx.match) || null;
}

function matchText(game, c, ctx) {
  const M = matchOf(game, ctx), K = game.kin;
  if (!M) return 'An envoy arrives with an offer of marriage, but by the time it is read the match is no longer possible.';
  const theirs = K.people[M.pa], ours = K.people[M.pb], F = game.countries[M.a];
  const D = dowryOf(game, M);
  const dowry = D.amt > 0 ? (D.payer === c ? ` By custom ${D.mover.first} would leave us for their court, and we would pay a dowry of ${fmtMoney(D.amt)}.` : ` ${D.mover.first} would come to our court with a dowry of ${fmtMoney(D.amt)} from their treasury.`) : '';
  const v = matchWeighs(game, c, F, ours, theirs);
  const mem = typeof memoryRelation === 'function' ? memoryRelation(game, c.id, F.id) : 0;
  return `An envoy of the ${formalName(F)} asks for the hand of ${personWords(game, ours)} for ${personWords(game, theirs)}.${dowry} Their children would carry the blood of both houses, and a claim on both crowns. ${mem < -2 ? 'Our people remember them as enemies and will not cheer the wedding. ' : ''}Our court thinks it ${v.w >= 1.2 ? 'a fine match' : v.w >= 0.6 ? 'a fair match' : `a poor match: ${v.why}`}.`;
}

function acceptMatch(game, c, ctx, ally) {
  const M = matchOf(game, ctx);
  if (!M) return '';
  const F = game.countries[M.a];
  M.st = 'betrothed'; M.due = game.month + MATCH.BETROTHAL; delete M.wait;
  const K = game.kin, a = K.people[M.pa], b = K.people[M.pb];
  houseRecord(game, kinHouse(game, a.house), 'betrothed', [a, b]);
  houseRecord(game, kinHouse(game, b.house), 'betrothed', [b, a]);
  let extra = '';
  if (ally && F && !c.allies.includes(F.id)) {
    apAllies(game, c, F); M.ally = true;
    chronicle(game, 'alliance', [c.id, F.id], 0.4, { marriage: 1 });
    logNews(game, `${c.name} and ${F.name} seal a royal betrothal with a defensive alliance.`, 'diplo', [c.id, F.id]);
    extra = ' The match comes with a defensive alliance.';
  }
  const st = (game.stats = game.stats || {}).matches = game.stats.matches || {};
  st.accepted = (st.accepted || 0) + 1;
  if (ally) st.allied = (st.allied || 0) + 1;
  if (game.player === M.a && c.id !== game.player) notify(game, 'Our Offer Is Accepted', `${c.name} accepts the match of ${a.first} ${a.last} and ${b.first} ${b.last}.${extra} The wedding will be in ${MATCH.BETROTHAL} months.`);
  return `${a.first} and ${b.first} are betrothed; the wedding will be in ${MATCH.BETROTHAL} months.${extra}`;
}

function refuseMatch(game, c, ctx) {
  const M = matchOf(game, ctx);
  if (!M) return '';
  const K = game.kin, a = K.people[M.pa], b = K.people[M.pb], F = game.countries[M.a];
  K.matches = K.matches.filter(x => x !== M);
  const why = a && b && F ? matchWeighs(game, c, F, b, a).why : '';
  houseRecord(game, kinHouse(game, a && a.house), 'refused', [a, b], { by: c.id, why });
  const st = (game.stats = game.stats || {}).matches = game.stats.matches || {};
  st.refused = (st.refused || 0) + 1;
  if (F) addRel(game, c.id, F.id, -3);
  if (game.player === M.a && c.id !== game.player) notify(game, 'Our Offer Is Declined', `${c.name} declines the match of ${a.first} ${a.last} and ${b.first} ${b.last}: ${why}. Relations −3.`);
  return 'Their envoy goes home with a polite refusal. Relations −3.';
}

EVENTS.push({
  id: 'royalMatch', approach: true, triggered: true, kind: 'expression', title: 'An Offer of Marriage', weight: 1,
  cond: (game, c, ctx) => { const M = matchOf(game, ctx); return !!M && M.b === c.id && M.st === 'asked'; },
  speaker: (game, c, ctx) => { const M = matchOf(game, ctx), F = M ? game.countries[M.a] : null; return F && F.leader ? F.leader : null; },
  text: matchText,
  options: [
    { label: 'Accept the match', fx: {},
      ai: (game, c, ctx) => { const M = matchOf(game, ctx); return M ? matchWeighs(game, c, game.countries[M.a], game.kin.people[M.pb], game.kin.people[M.pa]).w : 0; },
      run: (game, c, ctx) => acceptMatch(game, c, ctx, false) },
    { label: 'Accept, and seal it with a defensive alliance', fx: { military: 1 },
      cond: (game, c, ctx) => { const M = matchOf(game, ctx); return !!M && !c.allies.includes(M.a) && relation(game, c.id, M.a) >= 25; },
      ai: (game, c, ctx) => { const M = matchOf(game, ctx); if (!M) return 0; const F = game.countries[M.a]; return matchWeighs(game, c, F, game.kin.people[M.pb], game.kin.people[M.pa]).w * clamp((relation(game, c.id, F.id) - 25) / 50, 0, 1) * (sharedEnemy(game, c, F) ? 1.5 : 0.6); },
      run: (game, c, ctx) => acceptMatch(game, c, ctx, true) },
    { label: 'Decline politely', fx: {},
      ai: () => 1,
      run: (game, c, ctx) => refuseMatch(game, c, ctx) },
  ],
});

// The nation asked answers: the player in a dialog (one approach at a time), an AI nation by the options'
// weights, drawn on the families' stream.
function answerMatch(game, M) {
  const B = game.countries[M.b], ev = eventById('royalMatch');
  const ctx = { from: M.a, match: M.id, _setup: true };
  if (B.id === game.player) {
    if (game.pending.some(p => p.type === 'event' && (eventById(p.id) || {}).approach)) { M.due = game.month + 1; return; }
    M.wait = game.month; // waits for the player's answer (the envoy gives up after two years)
    presentEvent(game, B, ev, ctx);
    return;
  }
  const opts = ev.options.map((o, i) => ({ i, w: aiOptionWeight(game, B, ev, o, i, ctx) })).filter(x => x.w > 0);
  const i = opts.length ? kinRng(game).weighted(opts, x => x.w).i : 2;
  resolveEventFor(game, B, ev, i, ctx);
}

// ------------------------------------------------------------------ the wedding, and what it leaves

function weddingMagnitude(game, a, b) {
  const n = Math.min(placeOf(game, a), placeOf(game, b));
  return n <= 1 ? 0.8 : n <= 3 ? 0.5 : 0.3;
}

function wed(game, M) {
  const K = game.kin, a = K.people[M.pa], b = K.people[M.pb];
  const A = game.countries[M.a], B = game.countries[M.b];
  const D = dowryOf(game, M);
  const mover = D.mover, host = D.host;
  // The people's own view: a nation they remember as an enemy is not cheered (approval, by what is remembered).
  const grudges = [];
  for (const [X, Y] of [[A, B], [B, A]]) {
    const mem = typeof memoryRelation === 'function' ? memoryRelation(game, X.id, Y.id) : 0;
    const cost = Math.min(MATCH.GRUDGE_MAX, Math.max(0, -mem) * MATCH.GRUDGE_APPROVAL);
    if (cost > 0.05) { adjust(X, { approval: -cost }); grudges.push(X.name); }
  }
  let paid = 0;
  if (D.amt > 0 && D.payer && D.to && D.payer.alive && D.to.alive) { apTransfer(game, D.payer, D.to, D.amt); paid = D.amt; }
  marry(game, a, b);
  mover.court = host.house;
  mover.faith = birthFaith(game, mover);
  host.faith = birthFaith(game, host);
  const x = weddingMagnitude(game, a, b);
  chronicle(game, 'marriage', [A.id, B.id], x, { pa: a.id, pb: b.id });
  K.ties.push({ a: A.id, b: B.id, pa: a.id, pb: b.id, m: game.month, mover: mover.id });
  for (const p of [a, b]) houseRecord(game, kinHouse(game, p.house), 'wedding', [p, p === a ? b : a], { at: courtNation(game, host).id, dowry: paid > 0 ? +paid.toPrecision(3) : 0 });
  const st = (game.stats = game.stats || {}).matches = game.stats.matches || {};
  st.weddings = (st.weddings || 0) + 1;
  const hostC = courtNation(game, host);
  logNews(game, `A royal wedding: ${a.first} ${a.last} of ${A.name} marries ${b.first} ${b.last} of ${B.name}${hostC ? `, and ${mover.first} goes to live at the court of ${hostC.name}` : ''}.${grudges.length ? ` The crowds in ${grudges.join(' and ')} are thin: the people remember old wrongs.` : ''}`, 'diplo', [A.id, B.id]);
  for (const X of [A, B]) if (X.id === game.player) notify(game, 'A Royal Wedding', `${a.first} ${a.last} and ${b.first} ${b.last} are married.${paid > 0 ? ` A dowry of ${fmtMoney(paid)} passes from ${D.payer.name} to ${D.to.name}.` : ''} While they live, the two courts are kin: relations between our nations draw closer, and their children will carry a claim on both crowns.${grudges.includes(X.name) ? ' Our people, who remember them as enemies, did not cheer.' : ''}`);
}

// The faith a spouse keeps: the one they were raised in (their own nation's).
function birthFaith(game, p) {
  const h = kinHouse(game, p.house), c = h ? game.countries[h.seat] : null;
  return c && c.faith != null ? c.faith : null;
}

// A tie ends: a death, a fall from the throne, a war between the two, an annulment. The wedding's record
// then starts to fade (slower when there were children); a broken one is remembered as a grudge.
function endTie(game, T, why, by) {
  const K = game.kin;
  K.ties = K.ties.filter(x => x !== T);
  const a = K.people[T.pa], b = K.people[T.pb];
  const kids = a && b ? a.children.filter(id => b.children.includes(id)).length : 0;
  for (let i = (game.chronicle || []).length - 1; i >= 0; i--) {
    const r = game.chronicle[i];
    if (r.t === 'marriage' && r.d && r.d.pa === T.pa && r.d.pb === T.pb && r.d.end == null) { r.d.end = game.month; if (kids) r.d.kids = kids; break; }
  }
  const A = game.countries[T.a], B = game.countries[T.b];
  const st = (game.stats = game.stats || {}).matches = game.stats.matches || {};
  st['ended_' + why] = (st['ended_' + why] || 0) + 1;
  if (why === 'war' || why === 'annulled') {
    const actors = by != null ? [by, by === T.a ? T.b : T.a] : [T.a, T.b];
    chronicle(game, 'marriageBroken', actors, 0.5, { pa: T.pa, pb: T.pb, why });
    for (const p of [a, b]) if (p) houseRecord(game, kinHouse(game, p.house), why === 'war' ? 'tieBroken' : 'annulled', [p, p === a ? b : a]);
    if (A && B) logNews(game, why === 'war'
      ? `War between ${A.name} and ${B.name}: the royal marriage that bound their courts is now a scandal, and the foreign consort a hostage in all but name.`
      : `The marriage of ${a.first} ${a.last} and ${b.first} ${b.last} is annulled: no heir has come of it. The court of ${by === T.a ? B.name : A.name} takes it as an insult.`, 'diplo', [T.a, T.b]);
  }
}

function annul(game, T, crownNation) {
  const K = game.kin, a = K.people[T.pa], b = K.people[T.pb];
  a.spouse = null; b.spouse = null;
  const m = K.people[T.mover];
  if (m) m.court = null; // sent home
  endTie(game, T, 'annulled', crownNation.id);
}

function tieHouseReigns(game, p, nationId) {
  const h = kinHouse(game, p.house);
  return !!h && h.status === 'reigning' && h.seat === nationId;
}

function checkTies(game) {
  const K = game.kin, yearly = game.month % RHYTHM.YEAR === 0, rng = kinRng(game);
  for (const T of K.ties.slice()) {
    const a = K.people[T.pa], b = K.people[T.pb], A = game.countries[T.a], B = game.countries[T.b];
    if (!a || !b || !A || !B || !A.alive || !B.alive) { endTie(game, T, 'gone'); continue; }
    if (a.died != null || b.died != null) { endTie(game, T, 'widowed'); continue; }
    if (a.spouse !== b.id) { endTie(game, T, 'parted'); continue; }
    if (!tieHouseReigns(game, a, T.a) || !tieHouseReigns(game, b, T.b)) { endTie(game, T, 'fallen'); continue; }
    if (atWarWith(game, T.a, T.b)) {
      const w = game.wars.find(x => (x.a.includes(T.a) && x.b.includes(T.b)) || (x.a.includes(T.b) && x.b.includes(T.a)));
      endTie(game, T, 'war', w ? w.a[0] === T.a || w.a[0] === T.b ? w.a[0] : null : null);
      continue;
    }
    // A childless marriage of a crowned head whose throne has no heir: after ten years the court may seek
    // an annulment, so that the crown can marry again.
    if (!yearly || game.month - T.m < MATCH.ANNUL_YEARS * RHYTHM.YEAR) continue;
    if (a.children.some(id => b.children.includes(id))) continue;
    const wife = a.female ? a : b;
    if (personAge(game, wife) < 40) continue;
    for (const [p, X] of [[a, A], [b, B]]) {
      const h = kinHouse(game, p.house);
      if (placeOf(game, p) !== 0 || !h || lineOfSuccession(game, h, X, 1).length) continue;
      if (rng.chance(MATCH.ANNUL_CHANCE)) { annul(game, T, X); break; }
    }
  }
}

// ------------------------------------------------------------------ claims on other crowns

// The blood of a house abroad: living people of other houses descended from its members (a daughter's
// children at a foreign court, a sister's grandchildren), nearest first. From a member of the house the walk
// goes to their children and to their parent of the house; from someone of another house only down.
function foreignBlood(game, h, from, depth) {
  const K = game.kin, out = [], seen = new Set([from.id]), queue = [[from, 0]];
  depth = depth || MATCH.BLOOD_DEPTH;
  while (queue.length) {
    const [p, d] = queue.shift();
    if (d >= depth) continue;
    const next = p.children.slice();
    if (p.house === h.id) for (const id of [p.father, p.mother]) { const q = K.people[id]; if (q && q.house === h.id) next.push(id); }
    for (const id of next) {
      if (seen.has(id)) continue;
      seen.add(id);
      const q = K.people[id];
      if (!q) continue;
      if (q.house !== h.id && q.house != null && q.died == null) out.push({ p: q, d: d + 1 });
      queue.push([q, d + 1]);
    }
  }
  return out.sort((x, y) => x.d - y.d || x.p.born - y.p.born || x.p.id - y.p.id);
}

// Everyone with a claim on a house's crown, in order: its own line first (houses.js, lineOfSuccession),
// then its blood abroad. Strength falls with the place: 1, 0.67, 0.5, 0.4...
function claimantsOf(game, h, c, max) {
  max = max || 10;
  const reigning = h.status === 'reigning' && h.seat === c.id;
  const from = reigning ? personOfChar(game, crownedChar(c)) : kinPerson(game, h.head);
  if (!from || from.house !== h.id) return [];
  const list = [];
  if (!reigning && from.died == null) list.push({ p: from, foreign: false });
  for (const p of lineOfSuccession(game, h, c, max, from)) list.push({ p, foreign: false });
  for (const x of foreignBlood(game, h, from)) list.push({ p: x.p, foreign: true });
  return list.slice(0, max).map((x, i) => Object.assign(x, { place: i, strength: +(1 / (1 + 0.5 * i)).toFixed(3) }));
}

// The nation whose crown a claimant would press for: their own reigning house's, or the court they married into.
function claimHolder(game, p) {
  if (p.court != null) { const ch = kinHouse(game, p.court); return ch && ch.kind === 'royal' && ch.status === 'reigning' ? ch.seat : null; }
  const h = kinHouse(game, p.house);
  return h && h.kind === 'royal' && h.status === 'reigning' ? h.seat : null;
}

// Every claim on nation b's crown held at foreign courts, best first per nation, cached for the month.
const CLAIM_CACHE = typeof WeakMap === 'function' ? new WeakMap() : null;
function claimsOnCrown(game, B) {
  if (!game.kin || !B) return [];
  let hit = CLAIM_CACHE && CLAIM_CACHE.get(game);
  if (!hit || hit.month !== game.month) { hit = { month: game.month, map: new Map() }; if (CLAIM_CACHE) CLAIM_CACHE.set(game, hit); }
  if (hit.map.has(B.id)) return hit.map.get(B.id);
  const out = [], best = new Map();
  const crowned = isMonarchy(B) ? personOfChar(game, crownedChar(B)) : null;
  for (const hid of game.kin.bySeat[B.id] || []) {
    const h = game.kin.houses[hid];
    if (!h || h.kind !== 'royal') continue;
    const reigning = h.status === 'reigning';
    if (!reigning && game.month - h.lastInOffice > HOUSE.CLAIM_YEARS * RHYTHM.YEAR) continue;
    const list = claimantsOf(game, h, B);
    const crownedAt = crowned ? list.findIndex(x => x.p.id === crowned.id) : -1;
    for (const x of list) {
      const by = claimHolder(game, x.p);
      if (by == null || by === B.id) continue;
      // A cause: the crown went to another house within the decade, to a stranger or to someone behind them.
      const fell = !reigning && isMonarchy(B) && game.month - h.lastInOffice <= MATCH.CAUSE_YEARS * RHYTHM.YEAR;
      const cause = fell && x.strength >= 0.4 && (crownedAt < 0 || crownedAt > x.place);
      const claim = { nation: by, on: B.id, person: x.p, house: h.id, place: x.place, strength: x.strength, reigning, foreign: x.foreign, cause,
        why: `${x.p.first} ${x.p.last} stands ${x.place === 0 ? 'first' : ['', 'second', 'third', 'fourth', 'fifth', 'sixth'][x.place] || (x.place + 1) + 'th'} in the blood of the House of ${h.name}${reigning ? '' : ', which has lost the throne'}` };
      const cur = best.get(by);
      if (!cur || claim.cause > cur.cause || (claim.cause === cur.cause && claim.strength > cur.strength)) best.set(by, claim);
    }
  }
  for (const v of best.values()) out.push(v);
  out.sort((x, y) => (y.cause - x.cause) || y.strength - x.strength);
  hit.map.set(B.id, out);
  return out;
}

// The best claim nation a holds on nation b's crown (ids or nations): { nation, on, person (kin record),
// house (b's house), place, strength (0–1), reigning (that house still reigns in b), foreign (blood
// through a marriage abroad), cause (b's crown went to another house within MATCH.CAUSE_YEARS, past
// this claimant: a cause for war, which the AI's war decision may weigh), why } or null.
function dynasticClaim(game, a, b) {
  const A = typeof a === 'object' ? a : game.countries[a], B = typeof b === 'object' ? b : game.countries[b];
  if (!A || !B || A.id === B.id || !game.kin) return null;
  return claimsOnCrown(game, B).find(x => x.nation === A.id) || null;
}

// Marriages standing between two nations' reigning houses (kin at both courts).
function dynasticTies(game, a, b) {
  const K = game.kin;
  if (!K || !K.ties) return [];
  return K.ties.filter(T => (T.a === a && T.b === b) || (T.a === b && T.b === a));
}

// A house's line has failed (houses.js, crownPasses): the crown goes to its blood abroad, to the first who
// wears no crown and is heir to none and lives at home. They found a branch of their house on the new throne.
// One who stands before them but already wears or is heir to another crown is passed over, and their nation
// remembers it (`crownDenied`). Returns the new monarch's kin record, or null.
function foreignHeir(game, h, c, oldP) {
  if (!h || !oldP) return null;
  const blood = foreignBlood(game, h, oldP);
  if (!blood.length) return null;
  const pick = blood.find(x => x.p.charId == null && x.p.court == null && !matchPending(game, x.p.id));
  const first = blood[0].p;
  if (!pick || pick.p !== first) {
    const by = claimHolder(game, first);
    if (by != null && by !== c.id && game.countries[by] && game.countries[by].alive) {
      chronicle(game, 'crownDenied', [by, c.id], 0.6, { person: first.id });
      logNews(game, `${first.first} ${first.last} of ${game.countries[by].name}, of the blood of the House of ${h.name}, has the better claim to the crown of ${c.name}, but cannot wear two crowns. ${game.countries[by].name} will remember it.`, 'diplo', [by, c.id]);
      if (by === game.player) notify(game, 'A Crown Passes Us By', `The House of ${h.name} in ${c.name} has died out in the male and female line. ${first.first} ${first.last}, of our house, stands first in its blood, but already ${placeOf(game, first) === 0 ? 'wears our crown' : 'is our heir'}; the crown of ${c.name} goes ${pick ? 'to ' + pick.p.first + ' ' + pick.p.last : 'to whoever can seize it'}. The claim remains ours.`);
    }
  }
  if (!pick) return null;
  const p = pick.p, from = kinHouse(game, p.house);
  foundBranch(game, c, p, from);
  const st = (game.stats = game.stats || {}).matches = game.stats.matches || {};
  st.foreignHeirs = (st.foreignHeirs || 0) + 1;
  logNews(game, `The House of ${h.name} has no heir left in ${c.name}: the crown goes to its blood abroad, ${p.first} ${p.last}${from ? ' of the House of ' + from.name + (game.countries[from.seat] ? ' of ' + game.countries[from.seat].name : '') : ''}.`, 'gov', [c.id].concat(from && from.seat != null ? [from.seat] : []));
  return p;
}

// A branch of a house founded on a new throne: the claimant and their own descendants move into it.
function foundBranch(game, c, p, parent) {
  const K = game.kin;
  const h = foundHouse(game, c, 'royal', `${parent ? parent.name : p.last}-${c.name}`, null);
  h.cadetOf = parent ? parent.id : null; h.founder = p.id; h.head = p.id;
  (K.bySeat[c.id] = K.bySeat[c.id] || []).push(h.id);
  const move = q => {
    const old = kinHouse(game, q.house);
    if (old) old.members = old.members.filter(id => id !== q.id);
    q.house = h.id; h.members.push(q.id);
    for (const id of q.children) { const k = K.people[id]; if (k && old && k.house === old.id) move(k); }
  };
  move(p);
  // A spouse who had come to their court now lives at the new one.
  const s = kinPerson(game, p.spouse);
  if (s && parent && s.court === parent.id) s.court = h.id;
  if (c.gov === 'absMonarchy') c.dynasty = h.name;
  houseRecord(game, h, 'invited', [p], { from: parent ? parent.id : null });
  return h;
}

// ------------------------------------------------------------------ politics at home

// A consort of another faith beside the crowned head brings their chaplains to court: the clergy's loyalty
// target falls while they live (sim.js, interestTargets; the breakdown in outliner.js).
function consortFaithLoyalty(game, c) {
  if (!game.kin || !isMonarchy(c) || c.faith == null) return 0;
  const R = personOfChar(game, crownedChar(c));
  const s = R ? kinPerson(game, R.spouse) : null;
  return s && s.died == null && s.faith != null && s.faith !== c.faith ? -MATCH.CONSORT_CLERGY : 0;
}

// ------------------------------------------------------------------ the month

function tickMatches(game) {
  const K = matchStore(game);
  if (!K) return;
  const rng = kinRng(game);
  // Offers answered, weddings held, offers that can no longer be (a death, a marriage, a war) dropped.
  for (const M of K.matches.slice()) {
    const a = K.people[M.pa], b = K.people[M.pb], A = game.countries[M.a], B = game.countries[M.b];
    const ok = a && b && a.died == null && b.died == null && A && B && A.alive && B.alive && !atWarWith(game, A.id, B.id) &&
      kinHouse(game, a.house) === royalHouseOf(game, A) && kinHouse(game, b.house) === royalHouseOf(game, B);
    const free = p => { const s = kinPerson(game, p.spouse); return !s || s.died != null; };
    const lapsed = M.wait != null && M.st === 'asked' && game.month - M.wait > 2 * RHYTHM.YEAR;
    if (!ok || !free(a) || !free(b) || lapsed) {
      K.matches = K.matches.filter(x => x !== M);
      if (a && b) houseRecord(game, kinHouse(game, a.house), 'matchOff', [a, b]);
      if (M.st === 'asked' && B && B.id === game.player) for (let i = game.pending.length - 1; i >= 0; i--) { const P = game.pending[i]; if (P.type === 'event' && P.id === 'royalMatch' && P.ctx && P.ctx.match === M.id) game.pending.splice(i, 1); }
      if (game.player != null && (M.a === game.player || M.b === game.player) && a && b) toastPlayer(game, `The match of ${a.first} ${a.last} and ${b.first} ${b.last} is off.`, 'info');
      continue;
    }
    if (game.month < M.due || M.wait != null) continue;
    if (M.st === 'asked') answerMatch(game, M);
    else if (M.st === 'betrothed') { K.matches = K.matches.filter(x => x !== M); wed(game, M); }
  }
  checkTies(game);
  // AI houses send envoys, by the same weights the asked use to answer.
  for (const A of game.countries) {
    if (!A.alive || A.id === game.player) continue;
    const ha = royalHouseOf(game, A);
    if (!ha || K.matches.some(M => M.a === A.id && M.st === 'asked')) continue;
    if (!rng.chance(perYear(MATCH.CHANCE))) continue;
    const ours = livingMembers(game, ha).filter(p => matchEligible(game, p) && placeOf(game, p) <= 6).sort((x, y) => placeOf(game, x) - placeOf(game, y) || x.born - y.born);
    if (!ours.length) continue;
    const a = ours[0];
    const cands = [];
    for (const B of game.countries) {
      if (B === A) continue;
      const hb = royalHouseOf(game, B);
      if (!hb) continue;
      for (const b of livingMembers(game, hb)) {
        if (!matchEligible(game, b) || b.female === a.female) continue;
        const mine = matchWeighs(game, A, B, a, b), yours = matchWeighs(game, B, A, b, a);
        if (mine.w > 0.3 && yours.w > 0) cands.push({ B, b, w: mine.w });
      }
    }
    if (!cands.length) continue;
    const pick = rng.weighted(cands, x => x.w);
    proposeMatchFor(game, A, pick.B, a, pick.b);
  }
  K.rs = rng.getState();
}

// Records of the matches (houses.js, houseRecordText, reads them through this).
function matchRecordText(game, r) {
  const K = game.kin, d = r.d || {};
  const P = i => K.people[r.who[i]];
  const nm = p => (p ? `${p.first} ${p.last}` : 'someone');
  const cn = id => (game.countries[id] ? game.countries[id].name : 'abroad');
  switch (r.t) {
    case 'proposal': return `An envoy goes to ${cn(d.to)} to offer ${nm(P(0))} for ${nm(P(1))}.`;
    case 'refused': return `${cn(d.by)} declines the match of ${nm(P(0))} and ${nm(P(1))}${d.why ? ': ' + d.why : ''}.`;
    case 'betrothed': return `${nm(P(0))} is betrothed to ${nm(P(1))}.`;
    case 'matchOff': return `The match of ${nm(P(0))} and ${nm(P(1))} is off.`;
    case 'wedding': return `${nm(P(0))} marries ${nm(P(1))}${d.at != null ? ` at the court of ${cn(d.at)}` : ''}${d.dowry ? `, with a dowry of ${fmtMoney(d.dowry)}` : ''}.`;
    case 'tieBroken': return `War between their nations: the marriage of ${nm(P(0))} and ${nm(P(1))} becomes a scandal.`;
    case 'annulled': return `The marriage of ${nm(P(0))} and ${nm(P(1))} is annulled.`;
    case 'invited': { const f = kinHouse(game, d.from); return `${nm(P(0))}${f ? ' of the House of ' + f.name : ''} takes the throne of ${cn(r.c)} as the nearest blood of its old house, and founds this branch.`; }
    default: return '';
  }
}

// The player's offer from the Diplomacy page: the best pair, chosen as an AI house would.
DIPLO_ACTIONS.push({
  id: 'royalMatch', name: 'Propose a Royal Match', scope: 'diplo',
  desc: (game, c, t) => {
    const P = t ? bestPair(game, c, t) : null;
    if (!P) return 'Offer a member of our royal house in marriage to a member of theirs. An envoy carries the offer and brings the answer back in a few months; the spouse who moves brings a dowry. The House page lets you choose the match yourself.';
    const D = dowryOf(game, { pa: P.a.id, pb: P.b.id });
    return `Offer ${personWords(game, P.a)} for ${personWords(game, P.b)}. The answer comes in a few months; ${D.mover ? `${D.mover.first} would move, with a dowry of ${fmtMoney(D.amt)} from ${D.payer.name}` : 'a dowry goes with the spouse who moves'}. The House page lets you choose another match.`;
  },
  targetKey: t => t && t.id,
  check: (game, c, t) => {
    if (!t || !royalHouseOf(game, c) || !royalHouseOf(game, t) || atWarWith(game, c.id, t.id)) return 'hidden';
    if (matchStore(game).matches.some(M => M.a === c.id && M.st === 'asked')) return 'Our envoy is already abroad with an offer.';
    if (!bestPair(game, c, t)) return 'No one of our house and theirs is free and suited to marry, or they would not hear of it.';
    return null;
  },
  run: (game, c, t) => { const P = bestPair(game, c, t); return P ? proposeMatch(game, P.a.id, P.b.id) : { ok: false, msg: 'No match is possible.' }; },
});
