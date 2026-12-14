'use strict';
// Peace treaties with written terms (ROADMAP "Deeper diplomacy and trade", step 3: the peace treaty).
//
// A peace used to be a handful of one-off acts (provinces handed over, a reparations payment line) that
// nobody could read back afterwards. Here every peace with terms is a written treaty: named for the
// victor's capital, kept in game.treaties, its clauses carried out month by month through the systems
// that already exist, and remembered by both sides when it is signed, kept, broken or forgiven.
//
//   cede     provinces handed over at the signing (sim.js applyPeaceTerms, capitulate; worldwar.js)
//   money    reparations in money: the payment line in game.reparations (sim.js tickReparations), paid in
//            foreign currency the loser has to earn (payments.js). What it cannot find is its arrears; a
//            year's payments in arrears and the reparations lapse in default.
//   goods    reparations in kind: a fixed quantity of a good a month (coal, grain, timber, steel ...) that the
//            loser's state takes from its stockpile or buys on its own market, ships at its own cost and
//            hands to the victor's state, which sells it on its market (the same road as refugee aid in kind,
//            refugees.js: aidBuy / aidIn). It needs no foreign currency, which is why victors asked for it;
//            what the loser's market cannot supply in a shortage is not delivered and is counted short.
//   ports    open ports: the victor's goods enter the loser's market free of duty (the pair-by-pair market
//            sharing of embargo.js, tradeAccess: a one-way tariff cut of 100%), and the loser may not
//            embargo the victor. Its treasury gives up that tariff income; its producers face the victor's.
//   dmz      a demilitarized border: the loser's provinces along the victor's border hold no troops. When a
//            war comes, its army needs months to march in, so those provinces are defended at half strength
//            at the first shot, rising to full over DMZ_RAMP months (warfare.js fightFronts).
//   disarm   the disarmament clauses (revanchism.js c.treaty): recorded here, enforced there.
//   regime / subject   a system imposed, a vassal made: recorded.
//
// Who writes the terms: the player chooses its own (the peace dialog); an AI victor (and an AI enemy
// dictating terms to the player) drafts them from what it needs (draftTreaty): reparations in a good it
// buys abroad and the loser has to spare (the good it went to war for, with war aims), open ports where it
// sells to the loser (or went to war over a market shut to it), a demilitarized border against a loser
// strong enough to come back. Rule 6: the same clauses, costs and consequences for everyone.
//
// Keeping and breaking them: a loser repudiates the treaty's remaining burdens when the victors look
// beatable (defianceChance, revanchism.js: the same test as tearing up disarmament clauses), more readily the
// more the terms cost it. Breaking costs infamy and the victor's goodwill and is remembered (treatyBroken);
// a treaty carried out to the end is remembered as trust (treatyKept); a victor may forgive what is left
// (forgiven). A war between the two voids the treaty. Simulation only: DOM-free.

const TREATY = {
  REP_SHARE: 0.03,     // reparations: this share of the loser's GDP a year (as before) ...
  REP_YEARS: 5,        // ... for this many years
  KIND_SHARE: 0.6,     // at most this share of the reparations taken in goods ...
  KIND_SURPLUS: 0.5,   // ... at most this share of what the loser makes of the good beyond its own needs ...
  KIND_MIN: 0.15,      // ... and a good that could carry less than this share is not asked for
  KIND_HOME: 0.1,      // the victor takes up to its imports and this share of its own use of the good
  CARRIAGE: 0.05,      // the loser pays its own carriers this share of the goods' worth to ship them
  PORTS_YEARS: 10,
  DMZ_YEARS: 15,
  PORTS_SCORE: 40,     // an AI victor opens the loser's ports above this war score, where it sells to them
  DMZ_SCORE: 40,       // ... and demilitarizes the border above it ...
  DMZ_THREAT: 0.35,    // ... of a loser with at least this share of its strength (a weak one is no threat)
  DMZ_RAMP: 6,         // months an army needs to march into a demilitarized province once war comes
  DMZ_DEFENSE: 0.5,    // what the defence of a demilitarized province is worth at the first shot
  BREAK_INFAMY: 5,     // as tearing up disarmament clauses (revanchism.js)
  BREAK_REL: 25,
  FORGIVE_REL: 15,
  BURDEN: 4,           // the urge to repudiate: this × what the terms cost a year, as a share of GDP, × defianceChance
  DMZ_BURDEN: 0.05,    // a demilitarized border weighs as this × the share of the nation's people left undefended
  DEFAULT_MONTHS: 12,  // money reparations a year in arrears lapse in default ...
  DEFAULT_PAID: 0.5,   // ... once less than this share of what fell due has been found abroad
  KEEP_YEARS: 30,      // ended treaties are kept this long for the record
};
const TREATY_BURDENS = { money: 1, goods: 1, ports: 1, dmz: 1 };
const TREATY_CLAUSE_NAMES = { cede: 'Provinces ceded', money: 'Reparations in money', goods: 'Reparations in kind', ports: 'Open ports', dmz: 'Demilitarized border', disarm: 'Disarmament', regime: 'A system imposed', subject: 'Subjection' };

function treatyList(game) { return game.treaties || (game.treaties = []); }
function treatyById(game, id) { return (game.treaties || []).find(T => T.id === id) || null; }
function treatyYear(game, T) { return (game.startYear || 0) + Math.floor(T.m / RHYTHM.YEAR); }
function treatyTitle(game, T) { return `${T.name} (${treatyYear(game, T)})`; }
// A clause still binding: in force, not run out, broken or voided.
function clauseOpen(game, cl) { return !cl.x && !cl.done && (cl.until == null || cl.until > game.month); }
function treatiesInForce(game) { return (game.treaties || []).filter(T => T.end == null); }
// Treaties between two nations (either way round), in force or ended.
function treatiesBetween(game, a, b) { return (game.treaties || []).filter(T => (T.by === a && T.on === b) || (T.by === b && T.on === a)); }
// The open clause of kind k binding `on` towards `by`, or null.
function treatyClause(game, by, on, k) {
  for (const T of game.treaties || []) {
    if (T.end != null || T.on !== on || (by != null && T.by !== by)) continue;
    for (const cl of T.cl) if (cl.k === k && clauseOpen(game, cl)) return { T, cl };
  }
  return null;
}

// ------------------------------------------------------------------ what a victor can ask for

// Goods the loser could pay reparations in: what it makes beyond its own needs, up to what the victor buys abroad
// and a tenth of what it uses (deliveries take the place of some of its own supply).
// [{ g, share (of the reparations the good could carry, up to KIND_SHARE), q (a month) }], the largest share first,
// then what the victor imports most.
function treatyKindGoods(game, winnerId, loserId) {
  const W = game.countries[winnerId], L = game.countries[loserId];
  if (!W || !L || !W.econ || !L.econ || !(L.gdp > 0)) return [];
  const WE = W.econ, LE = L.econ, monthly = monthlyOf(L.gdp * TREATY.REP_SHARE);
  const out = [];
  for (const g of GOOD_KEYS) {
    if (LOCAL_GOODS[g]) continue;
    const imp = (WE.imports && WE.imports[g]) || 0;
    const spare = Math.max(0, (LE.S[g] || 0) - (LE.D[g] || 0)), want = imp + TREATY.KIND_HOME * (WE.D[g] || 0);
    const q = Math.min(spare * TREATY.KIND_SURPLUS, want);
    if (!(q > 0)) continue;
    const p = (LE.prices && LE.prices[g]) || GOODS[g].base;
    const share = Math.min(TREATY.KIND_SHARE, q * p / 1e6 / Math.max(1e-9, monthly));
    if (share >= TREATY.KIND_MIN) out.push({ g, share, q: share * monthly * 1e6 / p, imp: imp * p });
  }
  return out.sort((x, y) => (y.share - x.share) || (y.imp - x.imp));
}

// The loser's provinces along the victors' border (by land), which a demilitarized zone would cover.
function dmzProvinces(game, winnerIds, loserId) {
  const L = game.countries[loserId], provs = game.world.provinces, W = new Set([].concat(winnerIds));
  if (!L || !L.alive) return [];
  const out = [];
  for (const p of provs) {
    if (p.owner !== loserId || p.id === L.capital) continue;
    if (p.neighbors.some(q => W.has(provs[q].owner) && !(game.world.seaLinks && isSeaLink(game, p.id, q)))) out.push(p.id);
  }
  return out;
}

// What the victor sells the loser a month (12-month average of the trade flows), for open ports.
function treatyTradeTo(game, winnerId, loserId) {
  if (typeof tradeOf !== 'function') return 0;
  const t = tradeOf(game, winnerId).to[loserId];
  return t ? t.v : 0;
}

// An AI victor's terms: the base terms (provinces, reparations) and the clauses its own needs call for.
function draftTreaty(game, war, winnerId, loserId, terms, score) {
  terms = Object.assign({}, terms || {});
  terms.drafted = true;
  const W = game.countries[winnerId], L = game.countries[loserId];
  if (!W || !L || !L.alive || terms.subjugate || war && (war.civil || war.secession || war.independence)) return terms;
  const s = Math.abs(score != null ? score : war ? warScore(game, war, winnerId) : 0);
  const aim = war && war.aim && war.aim.by === winnerId && war.aim.on === loserId ? war.aim : null;
  // Reparations in a good it lacks: the one it went to war for first.
  if (terms.reparations) {
    const kinds = treatyKindGoods(game, winnerId, loserId);
    const pick = (aim && aim.kind === 'good' && kinds.find(k => k.g === aim.good)) || kinds[0];
    if (pick) terms.inKind = pick.g;
  }
  // Open ports where it sells to them and their tariff keeps its goods out.
  const tariff = typeof effectiveTariff === 'function' ? effectiveTariff(game, L) : (L.policy.tariff || 0);
  if ((s > TREATY.PORTS_SCORE || (aim && aim.kind === 'market')) && tariff > 0.02 && treatyTradeTo(game, winnerId, loserId) > 0) terms.ports = true;
  // A demilitarized border against a loser strong enough to come back.
  if (s > TREATY.DMZ_SCORE && strength(L) >= strength(W) * TREATY.DMZ_THREAT && dmzProvinces(game, winnerId, loserId).length) terms.dmz = true;
  return terms;
}

// The clauses of terms in words, for an offer the player weighs (`we`: as the loser reads them).
function treatyTermsWords(game, terms, winnerId, loserId) {
  const out = [];
  if (!terms) return out;
  if (terms.inKind && GOODS[terms.inKind]) {
    const k = treatyKindGoods(game, winnerId, loserId).find(x => x.g === terms.inKind);
    if (k) out.push(`${Math.round(k.share * 100)}% of the reparations delivered in ${GOODS[terms.inKind].name.toLowerCase()}`);
  }
  if (terms.ports) out.push(`open ports: ${game.countries[winnerId].name}'s goods enter free of duty for ${TREATY.PORTS_YEARS} years`);
  if (terms.dmz) { const n = dmzProvinces(game, winnerId, loserId).length; out.push(`a demilitarized border (${n} province${n === 1 ? '' : 's'}) for ${TREATY.DMZ_YEARS} years`); }
  return out;
}

// ------------------------------------------------------------------ signing

// Write the treaty that a peace made, and set up the clauses only treaties carry (goods, ports, dmz).
// how: 'peace' | 'capitulation' | 'conference'; ceded: province ids handed over; rep: the money payment line
// (game.reparations entry) or null; by: the victor who signs (all victors, for a demilitarized border, in `with`).
// Returns the new clauses in words for the news.
function signTreaty(game, war, winnerId, loserId, how, terms, ceded, rep, opts) {
  opts = opts || {};
  terms = terms || {};
  const W = game.countries[winnerId], L = game.countries[loserId];
  if (!W || !L) return [];
  const list = treatyList(game);
  game.nextTreatyId = (game.nextTreatyId || 0) + 1;
  const T = { id: game.nextTreatyId, name: opts.name || `Treaty of ${capitalName(game, W)}`, m: game.month, by: winnerId, on: loserId, how, cl: [] };
  if (war) { T.war = war.name; if (war.aim && war.aim.by === winnerId) T.aim = war.aim.kind; }
  const words = [];
  if (ceded && ceded.length) T.cl.push({ k: 'cede', p: ceded.slice(), done: game.month });
  if (rep) {
    rep.tr = T.id;
    // Part of the reparations in kind: the money line pays only the rest.
    const k = terms.inKind && L.alive ? treatyKindGoods(game, winnerId, loserId).find(x => x.g === terms.inKind) : null;
    if (k) {
      rep.amount *= 1 - k.share;
      T.cl.push({ k: 'goods', g: k.g, q: k.q, until: game.month + rep.months, sent: 0, short: 0, cost: 0 });
      words.push(`${Math.round(k.share * 100)}% of the reparations in ${GOODS[k.g].name.toLowerCase()}`);
    }
    T.cl.push({ k: 'money', a: rep.amount, until: game.month + rep.months });
  }
  if (terms.ports && L.alive) {
    T.cl.push({ k: 'ports', until: game.month + TREATY.PORTS_YEARS * RHYTHM.YEAR });
    // Its embargoes on the victor's goods are lifted with the signing (embargo.js).
    if (typeof liftEmbargo === 'function') for (const e of (game.embargoes || []).slice()) if (e.by === loserId && e.on === winnerId) liftEmbargo(game, L, W, e.g, e.dir);
    addInfamy(game, winnerId, 2);
    words.push(`its ports opened to ${W.name}'s goods free of duty`);
  }
  if (terms.dmz && L.alive) {
    const p = dmzProvinces(game, opts.with || [winnerId], loserId);
    if (p.length) {
      T.cl.push({ k: 'dmz', p, until: game.month + TREATY.DMZ_YEARS * RHYTHM.YEAR });
      addInfamy(game, winnerId, 1);
      words.push(`${p.length} border province${p.length > 1 ? 's' : ''} demilitarized`);
    }
  }
  if (terms.disarm && L.treaty && !L.treaty.subject) T.cl.push({ k: 'disarm', cap: L.treaty.milCap, until: L.treaty.until });
  if (terms.regime && L.alive) T.cl.push({ k: 'regime', gov: L.gov, done: game.month });
  if (terms.subjugate && L.overlord === winnerId) T.cl.push({ k: 'subject', type: L.subjectType, done: game.month });
  if (!T.cl.length) return words;
  list.push(T);
  // Both sides remember the peace that was dictated: the victor first (chronicle.js).
  const burden = T.cl.filter(cl => TREATY_BURDENS[cl.k]).length + (ceded ? ceded.length : 0) * 0.5;
  if (typeof chronicle === 'function') chronicle(game, 'peaceTerms', [winnerId, loserId], clamp(0.2 + burden * 0.12, 0.2, 0.8), { treaty: T.name, id: T.id, how, cl: T.cl.map(cl => cl.k) });
  if (game.stats) {
    const S = game.stats.treaties = game.stats.treaties || { signed: 0, kept: 0, broken: 0, defaulted: 0, voided: 0, forgiven: 0, clauses: {} };
    S.signed++;
    for (const cl of T.cl) S.clauses[cl.k] = (S.clauses[cl.k] || 0) + 1;
  }
  return words;
}

// ------------------------------------------------------------------ carrying the clauses out

// One step's reparations in kind: from the loser's stockpile, then bought on its market; shipped by its own
// carriers; sold on the victor's market for the victor's treasury.
function deliverInKind(game, T, cl) {
  const L = game.countries[T.on], W = game.countries[T.by], LE = L.econ, WE = W.econ;
  if (!LE || !WE || !GOODS[cl.g]) return;
  const g = cl.g, q = perStep(cl.q);
  const pd = (LE.prices && LE.prices[g]) || GOODS[g].base, pw = (WE.prices && WE.prices[g]) || GOODS[g].base;
  const held = (LE.stockpile && LE.stockpile[g]) || 0, fromStock = Math.min(held, q);
  if (fromStock > 0) LE.stockpile[g] = held - fromStock;
  const buy = q - fromStock;
  // In a shortage its own market cannot supply all of it: what was not to be had is not delivered.
  const f = LE.fulfill && LE.fulfill[g] != null ? clamp(LE.fulfill[g], 0, 1) : 1;
  const got = fromStock + buy * f;
  LE.aidBuy = LE.aidBuy || {};
  if (buy > 0) LE.aidBuy[g] = (LE.aidBuy[g] || 0) + rateOf(buy * pd);
  const carry = got * pd * TREATY.CARRIAGE;
  LE.aidBuy.transport = (LE.aidBuy.transport || 0) + rateOf(carry);
  adjustTreasury(game, L, -(buy * pd + carry) / 1e6);
  WE.aidIn = WE.aidIn || {};
  WE.aidIn[g] = (WE.aidIn[g] || 0) + rateOf(got);
  adjustTreasury(game, W, got * pw / 1e6);
  cl.sent += got; cl.short += q - got; cl.cost += (buy * pd + carry) / 1e6;
}

// What the open clauses cost the loser a year, as a share of its GDP: reparations in money and kind, the tariff its
// treasury gives up on the victor's goods, and its people left undefended behind a demilitarized border.
function treatyBurden(game, T) {
  const L = game.countries[T.on];
  if (!L || !(L.gdp > 0)) return 0;
  let b = 0;
  for (const cl of T.cl) {
    if (!clauseOpen(game, cl)) continue;
    if (cl.k === 'money') { const r = (game.reparations || []).find(x => x.tr === T.id); if (r) b += yearlyOf(r.amount); }
    else if (cl.k === 'goods') b += yearlyOf(cl.q * ((L.econ && L.econ.prices && L.econ.prices[cl.g]) || GOODS[cl.g].base) / 1e6);
    else if (cl.k === 'ports') b += yearlyOf(treatyTradeTo(game, T.by, T.on)) * (typeof effectiveTariff === 'function' ? effectiveTariff(game, L) : 0);
    else if (cl.k === 'dmz') { let n = 0; for (const id of cl.p) { const p = game.world.provinces[id]; if (p && p.owner === T.on) n += p.pop || 0; } b += TREATY.DMZ_BURDEN * n / Math.max(1, L.pop) * L.gdp; }
  }
  return b / L.gdp;
}
function treatyHasBurdens(game, T) { return T.cl.some(cl => TREATY_BURDENS[cl.k] && clauseOpen(game, cl)); }

function treatyStats(game) { return game.stats ? (game.stats.treaties = game.stats.treaties || { signed: 0, kept: 0, broken: 0, defaulted: 0, voided: 0, forgiven: 0, clauses: {} }) : {}; }

// The loser tears up what is left of the treaty: payments stop, duties return, troops march back in.
function repudiateTreaty(game, T, why) {
  const L = game.countries[T.on], W = game.countries[T.by];
  const torn = [];
  for (const cl of T.cl) {
    if (!TREATY_BURDENS[cl.k] || !clauseOpen(game, cl)) continue;
    cl.x = game.month;
    torn.push(cl.k);
    if (cl.k === 'money') for (const r of game.reparations || []) if (r.tr === T.id) r.months = 0;
  }
  if (!torn.length) return false;
  T.broken = game.month;
  addInfamy(game, T.on, TREATY.BREAK_INFAMY);
  if (W && W.alive) addRel(game, T.on, T.by, -TREATY.BREAK_REL);
  if (typeof chronicle === 'function') chronicle(game, 'treatyBroken', [T.on, T.by], 0.6, { treaty: T.name, id: T.id, cl: torn });
  treatyStats(game).broken++;
  const what = torn.map(k => ({ money: 'stops paying reparations', goods: 'stops its deliveries', ports: 'puts duties back on their goods', dmz: 'marches troops into the demilitarized border' })[k]);
  logNews(game, `${L.name} repudiates the ${treatyTitle(game, T)}: it ${listNames(what)}.`, 'war', [T.on, T.by]);
  if (T.on === game.player) notify(game, 'We Repudiate the Treaty', `We have torn up what was left of the ${treatyTitle(game, T)}. ${W ? formalName(W) : 'The victor'} is outraged, and our infamy grows.`);
  else if (T.by === game.player && !why) notify(game, `${L.name} Repudiates the Treaty`, `${formalName(L)} has torn up the ${treatyTitle(game, T)}: it ${listNames(what)}. It thinks we are no longer strong enough to make it keep its word.`, { charId: L.leader ? L.leader.id : undefined });
  return true;
}

function endTreaty(game, T) {
  T.end = game.month;
  const L = game.countries[T.on], W = game.countries[T.by];
  const burdens = T.cl.filter(cl => TREATY_BURDENS[cl.k]);
  if (!burdens.length || T.broken || T.voided || T.forgiven || !L || !L.alive || !W || !W.alive) return;
  // A clause torn up, whether a burden or the disarmament clauses, and the treaty was not carried out.
  if (T.cl.some(cl => cl.x)) return;
  // Carried out to the end: trust where there was a grievance, as much as what was really paid and delivered.
  let share = 1;
  for (const cl of burdens) {
    if (cl.k === 'money' && cl.due > 0) share = Math.min(share, (cl.got || 0) / cl.due);
    if (cl.k === 'goods' && cl.sent + cl.short > 0) share = Math.min(share, cl.sent / (cl.sent + cl.short));
  }
  T.paid = +share.toFixed(3);
  if (typeof chronicle === 'function') chronicle(game, 'treatyKept', [T.on, T.by], 0.4 * clamp(share, 0, 1), { treaty: T.name, id: T.id, paid: T.paid });
  treatyStats(game).kept++;
  T.kept = true;
  logNews(game, `${L.name} has carried out the ${treatyTitle(game, T)} to the last clause.`, 'diplo', [T.on, T.by]);
  if (T.on === game.player || T.by === game.player) toastPlayer(game, `The ${treatyTitle(game, T)} has been carried out.`, 'info');
}

// Monthly: deliveries, defaults, clauses that run out, wars that void treaties, losers that tear them up.
function tickTreaties(game) {
  const list = game.treaties;
  if (!list || !list.length) return;
  for (const T of list) {
    if (T.end != null) continue;
    const L = game.countries[T.on], W = game.countries[T.by];
    if (!L || !L.alive || !W || !W.alive) { for (const cl of T.cl) if (clauseOpen(game, cl)) cl.x = game.month; for (const r of game.reparations || []) if (r.tr === T.id) r.months = 0; T.end = game.month; continue; }
    // A war between them voids the treaty (the demilitarized border still counts at the war's first shot).
    if (atWarWith(game, T.on, T.by)) {
      for (const cl of T.cl) if (clauseOpen(game, cl)) cl.x = game.month;
      for (const r of game.reparations || []) if (r.tr === T.id) r.months = 0;
      T.voided = game.month; T.end = game.month;
      treatyStats(game).voided++;
      continue;
    }
    for (const cl of T.cl) {
      if (cl.x || cl.done) continue;
      if (cl.until != null && cl.until <= game.month) { cl.done = game.month; continue; }
      if (cl.k === 'goods') deliverInKind(game, T, cl);
      else if (cl.k === 'money') {
        const r = (game.reparations || []).find(x => x.tr === T.id);
        if (!r || r.months <= 0) { cl.done = game.month; continue; }
        // The account of what fell due and what the victor received, kept on the clause after the line ends.
        cl.due = r.due || 0; cl.got = r.got || 0;
        // A year's payments it could not find abroad, and less than half of all that fell due: the reparations lapse
        // in default. A loser that pays most of it keeps paying to the end, its arrears on the record.
        const pl = (L.econ && L.econ.pl) || 1;
        if ((r.due || 0) - (r.got || 0) > TREATY.DEFAULT_MONTHS * r.amount / pl && (r.got || 0) < TREATY.DEFAULT_PAID * (r.due || 0)) {
          r.months = 0; cl.x = game.month; cl.def = true; T.broken = game.month;
          addRel(game, T.on, T.by, -TREATY.BREAK_REL / 2);
          if (typeof chronicle === 'function') chronicle(game, 'treatyBroken', [T.on, T.by], 0.4, { treaty: T.name, id: T.id, cl: ['money'], def: true });
          treatyStats(game).defaulted++;
          logNews(game, `${L.name} cannot find the foreign money to pay its reparations under the ${treatyTitle(game, T)} and defaults on them.`, 'econ', [T.on, T.by]);
          if (T.on === game.player) notify(game, 'Reparations in Default', `We are a year behind on the reparations of the ${treatyTitle(game, T)}: we could not earn the foreign money to pay them. The payments lapse, and ${W.name} will not forget it.`);
          else if (T.by === game.player) toastPlayer(game, `${L.name} defaults on the reparations it owes us.`, 'bad');
        }
      } else if (cl.k === 'disarm') {
        if (!L.treaty || L.treaty.broken) {
          cl.x = L.treaty && L.treaty.broken ? L.treaty.broken : game.month;
          // Its disarmament clauses torn up (revanchism.js): the treaty is broken, not carried out.
          if (L.treaty && L.treaty.broken && !L.treaty.subject && T.broken == null) T.broken = L.treaty.broken;
        }
      }
    }
    // The AI loser tears it up when the victors look beatable, more readily the more it costs (rule 6: the player
    // decides for itself, on the Diplomacy page).
    if (T.on !== game.player && treatyHasBurdens(game, T) && typeof defianceChance === 'function') {
      const p = defianceChance(game, L, [T.by]) * TREATY.BURDEN * treatyBurden(game, T);
      if (p > 0 && game.rng.chance(perStepChance(p))) repudiateTreaty(game, T);
    }
    if (T.cl.every(cl => !clauseOpen(game, cl))) endTreaty(game, T);
  }
  // Ended treaties are kept a generation, for the record.
  const keep = game.month - TREATY.KEEP_YEARS * RHYTHM.YEAR;
  if (list.some(T => T.end != null && T.end < keep)) game.treaties = list.filter(T => T.end == null || T.end >= keep);
}

// ------------------------------------------------------------------ read by other systems

// The tariff cuts treaties give (embargo.js tradeAccess): [[buyer, seller, cut]] for every open ports clause.
function treatyTariffCuts(game) {
  const out = [];
  for (const T of game.treaties || []) {
    if (T.end != null) continue;
    for (const cl of T.cl) if (cl.k === 'ports' && clauseOpen(game, cl)) out.push([T.on, T.by, 1]);
  }
  return out;
}

// What a demilitarized border leaves of a province's defence (warfare.js): half at a war's first shot, full
// once the army has had DMZ_RAMP months to march in. A clause open when the war began counts.
function dmzDefense(game, war, provId, defId) {
  const list = game.treaties;
  if (!list || !list.length) return 1;
  for (const T of list) {
    if (T.on !== defId) continue;
    for (const cl of T.cl) {
      if (cl.k !== 'dmz' || !cl.p.includes(provId)) continue;
      if (cl.until <= war.start || (cl.x && cl.x < war.start) || (cl.done && cl.done < war.start)) continue;
      const ramp = clamp((game.month - war.start) / TREATY.DMZ_RAMP, 0, 1);
      return TREATY.DMZ_DEFENSE + (1 - TREATY.DMZ_DEFENSE) * ramp;
    }
  }
  return 1;
}

// The weight of open terms in a loser's memory of defeat (revanchism.js): open ports and a demilitarized border
// felt as the loss of sovereignty they are (reparations count there already, by what they cost).
function treatyGrievance(game, c) {
  let g = 0;
  for (const T of game.treaties || []) {
    if (T.on !== c.id || T.end != null) continue;
    for (const cl of T.cl) if ((cl.k === 'ports' || cl.k === 'dmz') && clauseOpen(game, cl)) g += 0.03;
  }
  return Math.min(0.08, g);
}
// Reparations in kind a nation still delivers, a year, at its own prices (revanchism.js reparationsBurden).
function kindBurden(game, c) {
  let b = 0;
  for (const T of game.treaties || []) {
    if (T.on !== c.id || T.end != null) continue;
    for (const cl of T.cl) if (cl.k === 'goods' && clauseOpen(game, cl)) b += yearlyOf(cl.q * ((c.econ && c.econ.prices && c.econ.prices[cl.g]) || GOODS[cl.g].base) / 1e6);
  }
  return b;
}

// ------------------------------------------------------------------ the player's hand

// The player repudiates a treaty it signed as the loser, or forgives what a loser still owes it.
function treatyAction(game, id, act) {
  const T = treatyById(game, id), pid = game.player;
  if (!T || T.end != null) return { ok: false, msg: 'That treaty is no longer in force.' };
  if (act === 'repudiate') {
    if (T.on !== pid) return { ok: false, msg: 'Only the side bound by its terms can repudiate a treaty.' };
    if (!treatyHasBurdens(game, T)) return { ok: false, msg: 'Nothing is left of it to tear up.' };
    repudiateTreaty(game, T, 'player');
    if (T.cl.every(cl => !clauseOpen(game, cl))) T.end = game.month;
    return { ok: true, msg: `We repudiate the ${treatyTitle(game, T)} (infamy +${TREATY.BREAK_INFAMY}, relations with ${game.countries[T.by].name} −${TREATY.BREAK_REL}).` };
  }
  if (act === 'forgive') {
    if (T.by !== pid) return { ok: false, msg: 'Only the victor can forgive what is owed.' };
    const owed = T.cl.filter(cl => (cl.k === 'money' || cl.k === 'goods') && clauseOpen(game, cl));
    if (!owed.length) return { ok: false, msg: 'They owe us nothing more under it.' };
    for (const cl of owed) cl.x = game.month;
    for (const r of game.reparations || []) if (r.tr === T.id) r.months = 0;
    T.forgiven = game.month;
    addRel(game, T.on, T.by, TREATY.FORGIVE_REL);
    if (typeof chronicle === 'function') chronicle(game, 'forgiven', [T.by, T.on], 0.5, { treaty: T.name, id: T.id });
    treatyStats(game).forgiven++;
    logNews(game, `${game.countries[pid].name} forgives the reparations ${game.countries[T.on].name} still owes under the ${treatyTitle(game, T)}.`, 'diplo', [pid, T.on]);
    if (T.cl.every(cl => !clauseOpen(game, cl))) T.end = game.month;
    return { ok: true, msg: `We forgive the rest of their reparations. Relations +${TREATY.FORGIVE_REL}, and they will remember it.` };
  }
  return { ok: false, msg: 'Unknown action.' };
}
