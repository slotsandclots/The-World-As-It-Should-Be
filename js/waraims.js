'use strict';
// Why nations go to war (ROADMAP item 20, the first half of "AI ambitions and personalities").
//
// An AI war of aggression used to be one chance made of the regime's aggression, the leader, the
// strength ratio, relations, claims and revenge. Here the chance is built from named reasons, each
// one a quantity another system already measures, so that the player can read why a neighbour wants
// war and the war carries its aim into the peace:
//
//   For war (what they want from the target):
//     claims      provinces of theirs that are home to our people (peoples.js, claimsOn)
//     revenge     the memory of defeat by them (revanchism.js, warAppetite)
//     grievance   what they did to us, still remembered (chronicle.js, memoryRelation)
//     good        a good we lack that they hold, or that they withhold from us: our unmet demand
//                 (E.fulfill), what it weighs in our economy, their surplus (E.S - E.D), their export
//                 bans and their embargo on selling it to us (embargo.js, findEmbargo), which counts
//                 even when they have none to spare
//     debt        what they owe our lenders and stopped paying (payments.js: extDebt, a default)
//     market      our manufactures shut out by their tariff (tradeflows.js, policy.tariff)
//     crown       our house's claim to their throne, when the claim is a cause (a passed-over line, not
//                 a marriage into a house that still reigns: royal marriages, dynasticClaim, when it exists)
//     client      a client slipping out of our sphere to a rival's (spheres: influenceOf, when it exists)
//   Who pushes at home:
//     officers    the army's weight in the nation (interestClout: soldiers in the pops), more where it rules
//     arms        the named firms that live on the army's orders (contracts.js, armsLobby: their orders
//                 as a share of GDP); without contracts, the firms' output of military goods
//     nationalists the nationalist movement's support, and a demagogue in power (movements.js, revanchism.js)
//   Against:
//     trade       the trade with them a war would end (tradeflows.js)
//     owed        what we owe their lenders (payments.js)
//     weary       our war dead still mourned (worldwar.js, warWeariness)
//     voters      a free electorate that punishes wars of aggression (the approval cost in declareWar)
//
// What stays as before: the strength ratio and partners (worldwar.js), the relations gate, infamy,
// the leader's temper (traits and goal) and the regime's creed (GOVS aggression, owned by "Governments
// that play differently", item 18). DOM-free; reads other systems behind typeof guards, so the briefs
// that add embargoes, contracts, spheres and dynastic claims can merge in any order.

const WAR_AIMS = {
  BASE: 0.012,          // the old formula's scale, per month
  CALM: 0.65,           // what a war with no reason but bad blood is worth, against 1 before
  CLAIM: 0.8, CLAIM_CAP: 3, PERSECUTION: 1.5,
  REVENGE: 4, REVENGE_AIM: 0.4, // revanchism 0.1 and more makes revenge the aim, as the old news had it
  GRIEVANCE: 0.7,       // at the memory cap (DIPLO_MEMORY.CAP points)
  GOOD: 1.6, GOOD_CAP: 1.2, GOOD_SHORT: 0.9, GOOD_WEIGHT: 25, CUT_OFF: 2,
  DEBT: 10, DEBT_CAP: 0.9, DEFAULT_YEARS: 10,
  MARKET: 0.5, MARKET_TARIFF: 0.25,
  CROWN: 0.9, CLIENT: 0.8,
  OFFICERS: 1.6, OFFICERS_CAP: 0.45, OFFICERS_RULE: 1.6,
  ARMS: 40, ARMS_CAP: 0.35,   // a year of the army's orders to the arms lobby (or their output), as a share of GDP
  NATIONALISTS: 0.9, NATIONALISTS_CAP: 0.6, DEMAGOGUE: 0.4,
  TRADE: 8, TRADE_CAP: 0.6,
  OWED: 4, OWED_CAP: 0.4,
  VOTERS: 0.3,
};

// The aims a war can carry, what the peace then asks for, and how the news says it.
const WAR_AIM_KINDS = {
  claims: { name: 'Our people across the border', terms: 'province' },
  revenge: { name: 'Revenge for our defeat', terms: 'province' },
  grievance: { name: 'Old scores to settle', terms: 'reparations' },
  good: { name: 'A good we cannot get', terms: 'province' },
  debt: { name: 'Debts they will not pay', terms: 'reparations' },
  market: { name: 'A market shut to us', terms: 'reparations' },
  crown: { name: 'A crown our house claims', terms: 'subject' },
  client: { name: 'A client slipping away', terms: 'subject' },
  conquest: { name: 'Land and glory', terms: 'province' },
};
const WAR_PUSHERS = { officers: 1, arms: 1, nationalists: 1, demagogue: 1 };

// Optional readers of other systems: a function that is missing, or that answers in an unexpected
// shape, counts as nothing.
function waNum(x) {
  if (typeof x === 'number') return isFinite(x) ? x : 0;
  if (!x || typeof x !== 'object') return 0;
  for (const k of ['total', 'w', 'weight', 'strength', 'value', 'score']) if (typeof x[k] === 'number' && isFinite(x[k])) return x[k];
  return 0;
}
function waCall(fn, ...args) {
  if (typeof fn !== 'function') return 0;
  try { return fn(...args); } catch (e) { return 0; }
}

// One nation's trade with every partner (tradeflows.js), worked out afresh each time: the AI asks only for the
// few neighbours that pass the gates, and a cache could differ between the page and the worker.
function waTrade(game, id) { return typeof tradeOf === 'function' ? tradeOf(game, id) : null; }

// The province of b with the most levels making good g, as a target for the peace.
function waProvinceMaking(game, b, g) {
  let best = null, bl = 0;
  for (const p of game.world.provinces) {
    if (p.owner !== b.id) continue;
    let lv = 0;
    for (const x of p.buildings || []) { const d = BUILDINGS[x.t]; if (d && d.out && d.out[g]) lv += x.level || 0; }
    if (lv > bl) { bl = lv; best = p; }
  }
  return best;
}

// The good a lacks most that b could give it, or withholds from it.
function waGoodReason(game, a, b) {
  const EA = a.econ, EB = b.econ, W = game.worldMarket;
  if (!EA || !EB || !EA.fulfill || !EA.D || !EB.S || !EB.D) return null;
  const gdpM = monthlyOf(Math.max(1e-6, a.gdp));
  let best = null;
  for (const g of GOOD_KEYS) {
    // What a state fights for: raw materials, food, industrial inputs and arms; not its people's comforts.
    const cat = GOODS[g].cat;
    if (GOODS[g].local || (cat !== 'Raw' && cat !== 'Industrial' && cat !== 'Military')) continue;
    const met = EA.fulfill[g] == null ? 1 : EA.fulfill[g];
    if (met >= WAR_AIMS.GOOD_SHORT) continue;
    const D = EA.D[g] || 0;
    if (D <= 0) continue;
    const price = (W && W.prices && W.prices[g]) || GOODS[g].base;
    const missing = D * (1 - met);                               // units a month we go without
    const weight = clamp(D * price / 1e6 / gdpM * WAR_AIMS.GOOD_WEIGHT, 0, 1); // what the good is to our economy
    const spare = Math.max(0, (EB.S[g] || 0) - (EB.D[g] || 0));
    const banned = !!(EB.exportBans && EB.exportBans[g]);
    // Their embargo on selling it to us, once it is in force (as cutOffCauses counts it).
    const em = typeof findEmbargo === 'function' ? findEmbargo(game, b.id, a.id, g, 'sell') : null;
    const embargo = !!(em && em.m <= game.month);
    const fit = clamp(spare / Math.max(1e-9, missing), 0, 1);
    if (!(fit > 0.05) && !embargo) continue;
    const w = Math.min(WAR_AIMS.GOOD_CAP, (1 - met) * weight * Math.max(fit, embargo ? 0.5 : 0) * WAR_AIMS.GOOD * (banned || embargo ? WAR_AIMS.CUT_OFF : 1));
    if (w > 0.02 && (!best || w > best.w)) best = { g, w, met, embargo, banned, spare: fit > 0.05 };
  }
  return best;
}

// Every reason nation a has for a war on b, and every reason against: { pro, con, hostility }.
// Each part is { k, w, label } (w: what it adds to the will for war, or the share it takes away).
// ap: worldwar.js's warAppetite (revenge, partners), computed by the caller or here.
function warReasons(game, a, b, ap) {
  const W = WAR_AIMS, pro = [], con = [];
  if (!a || !b || !a.alive || !b.alive) return { pro, con, hostility: 0 };
  ap = ap || (typeof warAppetite === 'function' ? warAppetite(game, a, b.id) : { revenge: 0, need: 1.4, mult: 1, partners: 0 });
  const rel = relation(game, a.id, b.id);
  const hostility = Math.max(0.3, -rel / 50);
  const nat = (a.movements && a.movements.nationalist) || null;

  // Our people under their rule.
  const claims = typeof claimsOn === 'function' ? claimsOn(game, a, b.id) : 0;
  if (claims) {
    const pers = a.laws && a.laws.citizenship === 'persecution' ? W.PERSECUTION : 1;
    const pid = (a.claims || []).find(id => game.world.provinces[id].owner === b.id);
    pro.push({ k: 'claims', w: Math.min(W.CLAIM_CAP, claims) * W.CLAIM * pers, prov: pid,
      label: `${claims} province${claims > 1 ? 's' : ''} of theirs ${claims > 1 ? 'are' : 'is'} home to our people${pers > 1 ? ', and the state preaches against outsiders' : ''}` });
  }
  // The memory of defeat.
  if (ap.revenge > 0.01) {
    const lost = game.world.provinces.find(p => p.core === a.id && p.owner === b.id);
    pro.push({ k: 'revenge', w: ap.revenge * W.REVENGE, prov: lost ? lost.id : undefined,
      label: `they beat us${lost ? ` and hold ${lost.name}, once ours` : ''}; the nation wants revenge` });
  }
  // What they did to us, still remembered (the remembered part of relations, which also counts above).
  if (typeof memoryRelation === 'function') {
    const mem = memoryRelation(game, a.id, b.id), cap = (typeof DIPLO_MEMORY !== 'undefined' && DIPLO_MEMORY.CAP) || 15;
    if (mem < -1) pro.push({ k: 'grievance', w: -mem / cap * W.GRIEVANCE, label: `wrongs we remember (${Math.round(mem)} to relations)` });
  }
  // A good we cannot get.
  const gr = waGoodReason(game, a, b);
  if (gr) {
    const p = waProvinceMaking(game, b, gr.g);
    pro.push({ k: 'good', w: gr.w, good: gr.g, prov: p ? p.id : undefined,
      label: `we go without ${Math.round((1 - gr.met) * 100)}% of the ${GOODS[gr.g].name.toLowerCase()} we need${gr.embargo ? ', and they embargo it' : gr.banned ? ', and they ban its export' : ''}${gr.spare ? `; they have it to spare${p ? ` in ${p.name}` : ''}` : p ? `; they make it in ${p.name}` : ''}` });
  }
  // What they owe our lenders, and stopped paying.
  const owed = (b.extDebt && b.extDebt[a.id]) || 0;
  if (owed > 0) {
    const defaulted = b.extDefaulted != null && game.month - b.extDefaulted < W.DEFAULT_YEARS * RHYTHM.YEAR;
    const unpaid = b.econ && b.econ.unpaidSince != null;
    const f = defaulted ? 1 : unpaid ? 0.5 : 0;
    const w = Math.min(W.DEBT_CAP, owed / Math.max(1e-6, a.gdp) * W.DEBT) * f;
    if (w > 0.02) pro.push({ k: 'debt', w, label: `they owe our lenders $${owed.toFixed(1)}B and ${defaulted ? 'defaulted on it' : 'stopped paying interest'}` });
  }
  // Our manufactures shut out by their tariff.
  const T = waTrade(game, a.id);
  const tariff = (b.policy && b.policy.tariff) || 0;
  if (T && tariff > W.MARKET_TARIFF && !a.trade.includes(b.id)) {
    let manu = 0;
    for (const gi in T.goodsOut) { const cat = GOODS[GOOD_KEYS[gi]].cat; if (cat === 'Industrial' || cat === 'Consumer' || cat === 'Processed') manu += T.goodsOut[gi]; }
    const w = clamp((tariff - W.MARKET_TARIFF) * 2, 0, 1) * clamp(yearlyOf(manu) / Math.max(1e-6, a.gdp) * 10, 0, 1) * W.MARKET;
    if (w > 0.02) pro.push({ k: 'market', w, label: `their ${Math.round(tariff * 100)}% tariff shuts out the manufactures we sell abroad` });
  }
  // Our house's claim to their crown (royal marriages, when it exists). A claim that answers whether it is a cause
  // counts only when it is one: blood married into a house that still reigns is kinship, not a reason for war.
  const dcl = waCall(typeof dynasticClaim === 'function' ? dynasticClaim : null, game, a.id, b.id);
  const dc = dcl && typeof dcl === 'object' && 'cause' in dcl ? (dcl.cause ? +dcl.strength || 0 : 0) : waNum(dcl);
  if (dc > 0) pro.push({ k: 'crown', w: clamp(dc, 0, 1) * W.CROWN,
    label: dcl && typeof dcl.why === 'string' && dcl.why ? `our ruling house claims their throne: ${dcl.why}` : 'our ruling house has a claim to their throne' });
  // A client slipping out of our sphere (spheres of influence: influenceOf runs about 0-80, a sphere needs 20 and
  // a lead of 10 over the next power), when it exists: our influence still counts, and a rival's is closing in.
  // Only a nation in our sphere can slip out of it (spherePatron, where it exists): influence alone is not a
  // sphere, and a nation in a third power's sphere is no client of ours. A reader that fails counts as not ours
  // (not through waCall, whose 0 on failure is also a nation's id).
  let ours = true;
  if (typeof spherePatron === 'function') { try { ours = spherePatron(game, b.id) === a.id; } catch (e) { ours = false; } }
  if (ours && typeof influenceOf === 'function') {
    const mine = waNum(waCall(influenceOf, game, a.id, b.id));
    if (mine >= 20) {
      let rival = null, theirs = 0;
      const over = typeof influencesOver === 'function' ? waCall(influencesOver, game, b.id) : null;
      if (Array.isArray(over)) { for (const o of over) if (o && o.id !== a.id && o.id !== b.id && waNum(o.inf) > theirs) { theirs = waNum(o.inf); rival = o.id; } }
      else if (typeof greatPowers === 'function') for (const r of greatPowers(game)) {
        if (r === a.id || r === b.id) continue;
        const v = waNum(waCall(influenceOf, game, r, b.id));
        if (v > theirs) { theirs = v; rival = r; }
      }
      const drift = clamp((15 - (mine - theirs)) / 20, 0, 1);
      if (rival != null && game.countries[rival] && drift > 0.05) pro.push({ k: 'client', w: drift * W.CLIENT, rival,
        label: `they drift from our sphere toward ${game.countries[rival].name} (our influence ${Math.round(mine)}, theirs ${Math.round(theirs)})` });
    }
  }

  // Who pushes at home.
  const grudge = claims > 0 || ap.revenge > 0.01 || pro.some(p => p.k === 'grievance');
  if (typeof interestClout === 'function') {
    const mil = interestClout(a).military || 0, rules = a.gov === 'junta';
    const w = Math.min(W.OFFICERS_CAP * (rules ? W.OFFICERS_RULE : 1), mil * W.OFFICERS * (rules ? W.OFFICERS_RULE : 1));
    if (w > 0.02) pro.push({ k: 'officers', w, label: `the officers${rules ? ', who rule,' : ''} want a war (the army holds ${Math.round(mil * 100)}% of the nation's clout)` });
  }
  // The arms lobby: the named firms that live on the army's orders (contracts.js). Without contracts, the firms
  // that make arms, by their output.
  const L = typeof armsLobby === 'function' ? waCall(armsLobby, game, a) : null;
  if (L && Array.isArray(L.firms)) {
    const names = L.firms.slice().sort((x, y) => (y.share || 0) - (x.share || 0)).map(r => r.f && r.f.name).filter(Boolean);
    const w = Math.min(W.ARMS_CAP, (isFinite(L.ofGdp) ? L.ofGdp : 0) * W.ARMS);
    if (w > 0.02 && names.length) pro.push({ k: 'arms', w, label: names.length === 1 ? `${names[0]}, which lives on the army's orders, lobbies for war` : `${names.slice(0, 2).join(' and ')}${names.length > 2 ? ' and others' : ''}, who live on the army's orders, lobby for war` });
  } else if (a.firms && a.firms.length) {
    let v = 0, names = [];
    const Wp = game.worldMarket && game.worldMarket.prices;
    for (const f of a.firms) {
      let fv = 0;
      for (const g in f._out || {}) if (GOODS[g] && GOODS[g].cat === 'Military') fv += f._out[g] * ((Wp && Wp[g]) || GOODS[g].base) / 1e6;
      if (fv > 0) { v += fv; names.push(f.name); }
    }
    const w = Math.min(W.ARMS_CAP, yearlyOf(v) / Math.max(1e-6, a.gdp) * W.ARMS);
    if (w > 0.02) pro.push({ k: 'arms', w, label: names.length === 1 ? `${names[0]}, which makes our arms, lobbies for war` : `${names.slice(0, 2).join(' and ')}${names.length > 2 ? ' and others' : ''}, who make our arms, lobby for war` });
  }
  if (nat && nat.support > 0) {
    const w = Math.min(W.NATIONALISTS_CAP, nat.support / 100 * W.NATIONALISTS * (grudge ? 1.5 : 0.5));
    if (w > 0.02) pro.push({ k: 'nationalists', w, label: `the nationalist movement (${Math.round(nat.support)}% of the people) ${grudge ? 'demands it' : 'wants a show of strength'}` });
  }
  if (a.leader && a.leader.demagogue) pro.push({ k: 'demagogue', w: W.DEMAGOGUE, label: `${a.leader.name}, the demagogue in power, promised it` });

  // Against.
  if (T) {
    const tv = ((T.to[b.id] && T.to[b.id].v) || 0) + ((T.from[b.id] && T.from[b.id].v) || 0);
    const w = Math.min(W.TRADE_CAP, yearlyOf(tv) / Math.max(1e-6, a.gdp) * W.TRADE);
    if (w > 0.02) con.push({ k: 'trade', w, label: `our trade with them ($${yearlyOf(tv).toFixed(1)}B a year) would stop` });
  }
  const owe = (a.extDebt && a.extDebt[b.id]) || 0;
  if (owe > 0) {
    const w = Math.min(W.OWED_CAP, owe / Math.max(1e-6, a.gdp) * W.OWED);
    if (w > 0.02) con.push({ k: 'owed', w, label: `we owe their lenders $${owe.toFixed(1)}B` });
  }
  const weary = typeof warWeariness === 'function' ? warWeariness(a) * (a.leader && a.leader.demagogue ? 0.6 : 1) : 0;
  if (weary > 0.02) con.push({ k: 'weary', w: weary, label: 'the people still mourn the dead of the last war' });
  if (GOVS[a.gov].elections === 'free') {
    const w = W.VOTERS * (rel < -50 ? 0.4 : 1) * (1 - clamp(((nat && nat.support) || 0) / 40, 0, 0.8));
    if (w > 0.02) con.push({ k: 'voters', w, label: 'voters punish a war of choice at the polls' });
  }
  pro.sort((x, y) => y.w - x.w);
  con.sort((x, y) => y.w - x.w);
  return { pro, con, hostility, rel };
}

// The aim the war would carry: the largest reason that wants something of the target.
function warAimOf(game, a, b, R) {
  // A nation that lost a war to them fights to undo it first, even where the land it lost is also home to its people.
  const rev = R.pro.find(p => p.k === 'revenge' && p.w >= WAR_AIMS.REVENGE_AIM);
  const top = rev || R.pro.find(p => !WAR_PUSHERS[p.k]);
  const pushed = R.pro.find(p => WAR_PUSHERS[p.k]);
  const k = top ? top.k : 'conquest';
  const aim = { kind: k, by: a.id, on: b.id };
  if (top && top.prov != null) aim.prov = top.prov;
  if (top && top.good) aim.good = top.good;
  if (top && top.rival != null) aim.rival = top.rival;
  if (!top && pushed) aim.pushed = pushed.k;
  return aim;
}

// The month's chance that a goes to war on b, and why: { p, reasons, aim }.
// ratio: our strength (with partners) against theirs (with allies); the caller has applied the gates.
function warWill(game, a, b, ratio, ap) {
  ap = ap || (typeof warAppetite === 'function' ? warAppetite(game, a, b.id) : { revenge: 0, need: 1.4, mult: 1, partners: 0 });
  const R = warReasons(game, a, b, ap);
  let push = WAR_AIMS.CALM;
  for (const x of R.pro) push += x.w;
  let hold = 1;
  for (const x of R.con) hold *= 1 - clamp(x.w, 0, 0.95);
  const p = GOVS[a.gov].aggression * leaderAggression(a) * WAR_AIMS.BASE * Math.min(2, Math.max(0.15, ratio - 1)) * R.hostility * push * hold;
  return { p, reasons: R, aim: warAimOf(game, a, b, R) };
}

// The news line for a war declared with an aim.
function warAimNews(game, war) {
  const aim = war.aim;
  if (!aim) return null;
  const A = game.countries[aim.by], B = game.countries[aim.on];
  if (!A || !B) return null;
  const P = aim.prov != null ? game.world.provinces[aim.prov] : null;
  switch (aim.kind) {
    case 'claims': return `${A.name} vows to bring its people in ${B.name} home${P ? `, starting with ${P.name}` : ''}.`;
    case 'revenge': return `${A.name} goes to war to avenge its defeat by ${B.name}${P ? ` and take back ${P.name}` : ''}.`;
    case 'grievance': return `${A.name} goes to war to settle old scores with ${B.name}.`;
    case 'good': return `${A.name} goes to war for the ${GOODS[aim.good].name.toLowerCase()} it cannot get${P ? `: its armies march on ${P.name}, in ${B.name}` : ` from ${B.name}`}.`;
    case 'debt': return `${A.name} goes to war to collect what ${B.name} owes its lenders.`;
    case 'market': return `${A.name} goes to war to force open the market of ${B.name}.`;
    case 'crown': return `${A.name} goes to war to press its ruling house's claim to the throne of ${B.name}.`;
    case 'client': return `${A.name} goes to war to keep ${B.name} from slipping into ${aim.rival != null && game.countries[aim.rival] ? game.countries[aim.rival].name + "'s" : "a rival's"} sphere.`;
    default: {
      const by = { officers: 'pushed by its officers', arms: 'pushed by its arms makers', nationalists: 'pushed by its nationalists', demagogue: 'as its demagogue promised' }[aim.pushed];
      return `${A.name} goes to war with ${B.name} for land and glory${by ? ', ' + by : ''}.`;
    }
  }
}

// What the winner of a war asks at the peace, by the aim it went to war for (a hook in the AI's
// settlement in tickWars and in the terms an AI demands of the player). terms: the default terms by
// the war score. Only the side that declared the aim shapes the terms; the defender asks as before.
function aimTerms(game, war, winnerId, loserId, terms, score) {
  const aim = war && war.aim;
  if (!aim || aim.by !== winnerId || aim.on !== loserId || !terms) return terms;
  const s = Math.abs(score || 0), K = WAR_AIM_KINDS[aim.kind];
  const t = Object.assign({}, terms);
  if (!K) return t;
  if (K.terms === 'province') {
    t.provinces = Math.max(1, t.provinces || 0);
    const prefer = [];
    if (aim.prov != null) prefer.push(aim.prov);
    if (aim.kind === 'claims') for (const id of game.countries[winnerId].claims || []) if (!prefer.includes(id)) prefer.push(id);
    if (aim.kind === 'revenge') for (const p of game.world.provinces) if (p.core === winnerId && p.owner === loserId && !prefer.includes(p.id)) prefer.push(p.id);
    if (aim.kind === 'good' && aim.good) for (const p of game.world.provinces) if (p.owner === loserId && !prefer.includes(p.id) && (p.buildings || []).some(x => BUILDINGS[x.t] && BUILDINGS[x.t].out && BUILDINGS[x.t].out[aim.good])) prefer.push(p.id);
    if (prefer.length) t.prefer = prefer;
  } else if (K.terms === 'reparations') {
    t.reparations = true;
    t.provinces = s > 55 ? Math.min(1, t.provinces || 0) : 0;
  } else if (K.terms === 'subject') {
    if (s > 45) { t.subjugate = true; t.provinces = 0; t.reparations = false; }
    else t.reparations = true;
  }
  t.aim = aim.kind;
  return t;
}

// The province the peace hands over: one the aim names, if the winner holds it or borders it.
function aimProvince(game, winnerId, loserId, prefer) {
  const provs = game.world.provinces;
  for (const id of prefer || []) {
    const p = provs[id];
    if (!p || p.owner !== loserId) continue;
    if (p.occ === winnerId || p.neighbors.some(q => provs[q].owner === winnerId)) return [id, winnerId];
  }
  return null;
}

// The reasons a nation has for war on us, as our embassy reports them, for the Diplomacy page:
// null when they could not attack us (not neighbours, allied, a truce, our subject or overlord).
function warReasonsAgainst(game, them, us) {
  if (!them || !us || !them.alive || !us.alive || them.id === us.id) return null;
  if (!getNeighbors(game, them.id).includes(us.id)) return null;
  if (them.allies.includes(us.id) || them.overlord === us.id || us.overlord === them.id) return null;
  const ap = typeof warAppetite === 'function' ? warAppetite(game, them, us.id) : { revenge: 0, need: 1.4, mult: 1, partners: 0 };
  const R = warReasons(game, them, us, ap);
  const ours = strength(us) + us.allies.reduce((s, x) => s + (game.countries[x].alive ? strength(game.countries[x]) * 0.5 : 0), 0);
  const ratio = (strength(them) + ap.partners) / (ours + 0.001);
  const claims = R.pro.some(p => p.k === 'claims'), held = [];
  if (relation(game, them.id, us.id) > (claims || ap.revenge > 0.1 ? 5 : -15)) held.push('relations are too good');
  if (hasTruce(game, them.id, us.id)) held.push('a truce binds them');
  if (ratio < ap.need) held.push(`they are not strong enough (${ratio.toFixed(1)}× our side, they want ${ap.need.toFixed(1)}×)`);
  if (them.stability < 35) held.push('their own government is too unsteady');
  if (them.overlord != null) held.push('their overlord decides their wars');
  if (typeof isAtWar === 'function' && isAtWar(game, them.id)) held.push('they are already at war');
  const will = warWill(game, them, us, ratio, ap);
  return { reasons: R, aim: will.aim, ratio, need: ap.need, held, p: held.length ? 0 : will.p };
}
