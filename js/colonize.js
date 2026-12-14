'use strict';
// Claiming unclaimed land (ROADMAP 14f, step 2): expeditions, garrisons and the people already there.
//
// A nation claims an unclaimed province (owner -1) by sending men there: an expedition overland to land next
// to its own, or by sea from one of its ports to any unclaimed coast. Nothing comes from thin air:
//   - the men are soldiers of its army. While they are away they are not at home (strength counts only the
//     men at home, sim.js), and those who die leave the army and the people (buryTheDead, warfare.js);
//   - the supplies are bought: provisions, cloth, arms and fuel for every man and month, and for a voyage
//     the ships' timber and coal for every man and stretch of sea. They are paid up front, from the state
//     investment fund and then the treasury (like a railway the player orders, infra.js), and bought month
//     by month from the nation's markets (E.colonySpend, economy.js);
//   - the journey kills: more by sea and over long distances, as migrants die on the road (peoples.js);
//   - the people already there fight. Their warriors are a share of the people, armed with what they have;
//     the expedition's soldiers fight with the nation's technology and arms (design rule 10). The landing is
//     fought over months: the expedition is broken and goes home, or the people's resistance is broken and
//     the land is claimed. Soldiers burn villages and kill people who never took up arms; the dead are taken
//     out of the province's people, named, and recorded in the chronicle;
//   - a claim stays held by a garrison, the surviving men. The garrison raises the state's control there
//     (control.js) and fights the resistance that grows from the people's grievance and hunger. Its supplies
//     cost the treasury every month, more across the sea. Brought home, the men rejoin the army at home.
// Settlers come by migration as it works today: the land and the wages draw them (migrate, peoples.js).
// Native states see their kin's land taken (a grudge in the chronicle, remembered as a conquest is), and two
// nations racing for one province is a dispute between them.
// Player and AI nations alike: the player sends expeditions from the province card; AI governments weigh
// the land, the cost and their politics (aiColonize). Nothing happens on a world with no unclaimed land.
//
// The people already there (step 3). The claimed land stays the land of its people: they are a minority of
// the nation that took it, under its laws like any other (peoples.js: citizenship, grievance, assimilation),
// and the province is not its core but theirs. "Theirs" is a state: their native state, living or fallen, or,
// for a people who never had one, a state in waiting (an entry among the nations that is not alive until its
// people found it). So everything conquered land already carries applies to a colony: control is weaker there
// (control.js), separatists organize and can force a secession crisis (federal.js), the land can be put under
// colonial administration or given autonomy, a peace conference can free it, and after twenty years it is
// integrated. Their resistance is theirs, with no dice: the warriors a people can raise (their numbers), how
// many will fight (their grievance under the law they live under, their hunger, their separatist movement,
// what has been done to them), how far they can gather (the state's control there), against the garrison and
// the police really there. Weak, they raid, and the garrison answers on the villages (less where they are
// citizens and soldiers answer to the courts, more under a law of persecution); people flee the burning to
// land still unclaimed or to their own state. Stronger than the garrison, they rise: a fight of months that
// ends with the rising broken, or the garrison driven out and the land theirs again, as a province of their
// state or as the state they found that day. The government's answers are the ones it already has: the
// citizenship law, autonomy or colonial administration, the separatists' demands, more soldiers (a relief
// column, with its supplies and its journey), deportation, expulsion or massacre where its laws give it the
// means (removal.js), or going home. AI governments choose among the same by their laws and politics.
// State: c.colonies = { exp: [expeditions], gar: { [province id]: garrison } } (saved with the nation).
// DOM-free.

const COLONIZE = {
  WARRIORS: 0.03,        // share of a people who take up arms against an expedition (the young men of the villages)
  NATIVE_ARMS: 0.12,     // a warrior's weight in a fight, against a soldier of technology 1 with his full arms
  KIN_BASE: 0.78,        // a native state's soldier at its starting technology (0.2) and full arms: kin armed better than this fight harder
  SIZES: { light: 1.2, strong: 2.5 }, // the men sent, against the force that would just match the warriors
  MIN_MEN: 400,          // the smallest expedition worth the name
  ARMY_SHARE: 0.35,      // the most of the army that can be abroad at once
  // Goods for one man and month (provisions, uniforms and tents, powder and shot, fuel), and for one man and
  // stretch of sea (a ship's timber and coal), in units of the goods, bought at the nation's prices.
  SUPPLY: { grain: 0.02, cloth: 0.003, smallArms: 0.002, ammunition: 0.005, fuel: 0.002 },
  SHIPS: { timber: 0.01, fuel: 0.012 },
  UPKEEP: { land: 0.25, sea: 0.5 },   // a garrison's supplies a month beyond the army's own, as a share of SUPPLY
  MONTHS: { land: 1, sea: 2, per: 0.5, landing: 3 }, // the journey: a base, plus months per province-spacing; then the landing
  JOURNEY: { land: 0.004, sea: 0.012, per: 0.35, max: 0.15 }, // share of the men who die on the way (as migrants: peoples.js)
  BATTLE: 0.02,          // the expedition's monthly losses in the landing, × the warriors' strength against it
  KILL: 0.04,            // the warriors' monthly losses, × the expedition's strength against them
  CIVILIANS: 1.5,        // people killed who never took up arms, for every warrior killed: villages burned, herds and stores taken
  BROKEN: 0.45,          // an expedition reduced below this share of its men goes home
  YIELD: 0.4,            // the people give up the fight when this share of their warriors is dead, or ...
  ODDS: 3,               // ... when the expedition is this many times their strength
  // The warriors who turn out at a landing, against the share expected: fewest among a hungry people who have
  // seen nothing of what a flag brings and have no state of their kin, most among a fed people who have seen
  // their kin's land taken and have a state behind them (peopleWill).
  WILL: [0.6, 1.6], WILL_SEEN: 0.5, WILL_KIN: 0.3, WILL_FED: 0.2,
  // After the claim, the share of their warriors who will fight is their grievance (peoples.js), twice their
  // hunger (famine.js) and their separatists' strength (support × radicalism, federal.js, × MOVEMENT), × their
  // spirit (broken by killing, recovering × grievance a month, SPIRIT); where the state's control is full,
  // HOLD of them cannot gather (control.js).
  RESIST: { MOVEMENT: 2, HOLD: 0.5, SPIRIT: 0.02, SPIRIT_FLOOR: 0.1 },
  POLICE: 0.5,           // an armed policeman of the province counts as this much of a soldier against a rising
  // Villagers killed for every warrior killed when a garrison answers raids or a rising, by the citizenship law
  // its people live under: citizens have courts and soldiers answer to them; under persecution no one answers.
  VILLAGERS: { equal: 0.25, restricted: 1.5, persecution: 2.5 },
  FLEE: 2,               // people who flee for every villager killed, where there is land of their own to flee to
  FLEE_MAX: 0.02,        // at most this share of them a month
  JOIN: 0.25,            // men who join a rising for every villager the soldiers kill in it
  RISING_MIN: 200,       // warriors: fewer do not make a rising
  ALARM: 0.7,            // AI governments answer when the people's strength reaches this share of the garrison's
  RELIEF: 1.5,           // the strength a relief column brings the garrison up to, against the people's
  RAID: 0.01,            // the garrison's monthly losses to raids, × the resistance's strength against it
  REPRISAL: 0.01,        // the resistance's monthly losses, × the garrison's strength against it
  DISEASE: 0.003,        // a garrison's monthly losses to fever and the climate, more in rough country
  HOLD: 0.01,            // one soldier for every hundred of the people holds the province fully (control.js)
  KIN_REL: 15,           // relations lost with a native state whose people's land is taken
  DISPUTE_REL: 12,       // relations lost between two nations racing for one province
  AI_YEARLY: 0.04,       // the chance a year that an AI government at peace considers an expedition (× its politics)
  NOTICE: 1000,          // deaths at which another nation's colonial war makes the player's news
};

function coloniesOf(c) {
  if (!c.colonies) c.colonies = { exp: [], gar: {} };
  if (!c.colonies.exp) c.colonies.exp = [];
  if (!c.colonies.gar) c.colonies.gar = {};
  return c.colonies;
}

// Men of the army abroad: on expeditions and in garrisons (strength counts only the rest, sim.js).
function colonialMen(c) {
  const C = c && c.colonies;
  if (!C) return 0;
  let n = 0;
  for (const e of C.exp || []) n += e.men || 0;
  for (const k in C.gar || {}) n += C.gar[k].men || 0;
  return n;
}

function hasUnclaimedLand(game) {
  const P = game.world.provinces;
  for (let i = 0; i < P.length; i++) if (P[i].owner < 0) return true;
  return false;
}

// The share of a province's people who are not of the claimant's people.
function nativeShare(p, c) {
  if (!p.cult) return 1;
  return clamp(1 - (c && c.culture != null ? p.cult[c.culture] || 0 : 0), 0, 1);
}

// A soldier's weight in a fight: the nation's technology and arms, as in its army's strength (sim.js).
function soldierWeight(c) {
  const tech = c.econ ? c.econ.tech : c.tech;
  return (0.6 + 0.4 * Math.sqrt(Math.max(0, tech || 0))) * armsFactor(c);
}

// The warriors a province's people can put against an expedition, and their strength.
function nativeWarriors(p, c) { return (p.pop || 0) * nativeShare(p, c) * COLONIZE.WARRIORS; }
// A warrior's weight: what a people with no state has, or, where a native state of their kin exists, the arms
// and technology of its army (a native state that modernizes arms its kin too; design rule 10 both ways).
function nativeArms(game, p) {
  let w = 0;
  for (const k of kinStatesOf(game, p)) w = Math.max(w, soldierWeight(k));
  return COLONIZE.NATIVE_ARMS * clamp(w / COLONIZE.KIN_BASE, 1, 4);
}

// The way there: overland from a province of ours next to it, or by sea from our nearest port.
function expeditionRoute(game, c, p) {
  const P = game.world.provinces;
  if (p.neighbors.some(q => P[q].owner === c.id && !(typeof isSeaLink === 'function' && isSeaLink(game, p.id, q)))) return { by: 'land', from: p.neighbors.find(q => P[q].owner === c.id), d: 1 };
  if (!p.coastal) return null;
  let best = null, bd = Infinity;
  for (const q of P) {
    if (q.owner !== c.id || !(q.port > 0) || q.id === p.id) continue;
    const d = Math.hypot(q.lx - p.lx, q.ly - p.ly);
    if (d < bd) { bd = d; best = q; }
  }
  if (!best) return null;
  return { by: 'sea', from: best.id, d: Math.max(1, bd / provinceSpacing(game)) };
}

// The goods an expedition buys, by good, for its men over its months and its voyage.
function expeditionGoods(men, months, route) {
  const q = {};
  for (const g in COLONIZE.SUPPLY) q[g] = (q[g] || 0) + COLONIZE.SUPPLY[g] * men * months;
  if (route.by === 'sea') for (const g in COLONIZE.SHIPS) q[g] = (q[g] || 0) + COLONIZE.SHIPS[g] * men * route.d;
  return q;
}
function goodsCost(c, q) {
  const P = c.econ.prices;
  let s = 0;
  for (const g in q) s += q[g] * (P[g] || GOODS[g].base);
  return s;
}

// Why this nation cannot send an expedition here now, or null.
function expeditionBlocked(game, c, p) {
  if (!p || p.owner >= 0) return p && p.owner === c.id ? 'Already ours.' : 'Not unclaimed land.';
  if (!c.alive) return 'No longer a nation.';
  if (c.colonies && (c.colonies.exp || []).some(e => e.prov === p.id)) return 'Our expedition is already on its way.';
  if (!expeditionRoute(game, c, p)) return p.coastal ? 'No port of ours to sail from, and no land of ours beside it.' : 'No land of ours beside it, and it has no coast to land on.';
  return null;
}

// What an expedition of a size would take and face: men, months, goods and their cost, the warriors there,
// the odds, and the deaths on the way.
function expeditionPlan(game, c, p, size) {
  const K = COLONIZE, route = expeditionRoute(game, c, p);
  if (!route) return null;
  const expected = nativeWarriors(p, c), w = soldierWeight(c);
  // The sizes are cut for the warriors a people of that number usually raise; how many will really turn out
  // is theirs to decide, and can be read from their condition (peopleWill).
  const warriors = expected * peopleWill(game, p, c);
  const arms = nativeArms(game, p), match = expected * arms / Math.max(0.05, w);
  const men = Math.round(Math.max(K.MIN_MEN, match * (K.SIZES[size] || K.SIZES.light)) / 50) * 50;
  const travel = Math.round(K.MONTHS[route.by] + K.MONTHS.per * route.d);
  const months = travel + K.MONTHS.landing;
  const goods = expeditionGoods(men, months, route);
  const cost = goodsCost(c, goods);
  const J = K.JOURNEY, journey = Math.min(J.max, J[route.by] * (1 + J.per * Math.max(0, route.d - 1)));
  const odds = men * w / Math.max(1, warriors * arms);
  const atHome = Math.max(0, (c.army || 0) - colonialMen(c));
  const rivals = game.countries.filter(o => o.alive && o.id !== c.id && o.colonies && (o.colonies.exp || []).some(e => e.prov === p.id)).map(o => o.id);
  return { size, route, men, travel, months, goods, cost, journey, warriors, odds, atHome, rivals, tooMany: men > atHome * K.ARMY_SHARE };
}

// Send an expedition: the men leave the army at home, the supplies are paid for.
function launchExpedition(game, c, p, size) {
  const why = expeditionBlocked(game, c, p);
  if (why) return { ok: false, msg: why };
  const plan = expeditionPlan(game, c, p, size);
  if (plan.tooMany) return { ok: false, msg: `It needs ${fmtPopPlain(plan.men)} men, more than we can spare from the ${fmtPopPlain(plan.atHome)} at home.` };
  const f = queueFunding(game, c, plan.cost);
  if (!f.ok) return { ok: false, msg: `We cannot pay for its supplies now (${fmtMoney(f.short)} short).` };
  c.econ.statePool -= f.fromPool;
  if (typeof adjustTreasury === 'function') adjustTreasury(game, c, -f.fromTreasury); else c.treasury -= f.fromTreasury;
  const C = coloniesOf(c);
  C.exp.push({ prov: p.id, size, by: plan.route.by, from: plan.route.from, d: +plan.route.d.toFixed(2), men: plan.men, men0: plan.men,
    left: plan.travel, landing: COLONIZE.MONTHS.landing, months: plan.months, cost: plan.cost, spend: plan.cost / plan.months,
    warriors: plan.warriors, killed: 0, civilians: 0, lost: 0, m: game.month });
  const peoples = peoplesOf(game, p);
  const how = plan.route.by === 'sea' ? `sail from ${game.world.provinces[plan.route.from].name}` : `march from ${game.world.provinces[plan.route.from].name}`;
  logNews(game, `${c.name} sends ${fmtPopPlain(plan.men)} soldiers to ${how} and claim ${p.name}, the land of the ${peoples}.`, c.id === game.player ? 'info' : 'diplo', [c.id]);
  return { ok: true, msg: `The expedition of ${fmtPopPlain(plan.men)} men sets out for ${p.name} (${fmtMoney(plan.cost / 1e6)} in supplies). It should arrive in ${plan.travel} months.` };
}

// The player's command (commands.js).
function sendExpedition(game, provId, size) {
  const c = game.countries[game.player], p = game.world.provinces[+provId];
  if (!c) return { ok: false, msg: 'No nation.' };
  return launchExpedition(game, c, p, size === 'strong' ? 'strong' : 'light');
}

// The people of a province, by name (for the news).
function peoplesOf(game, p) {
  const ks = Object.entries(p.cult || {}).sort((a, b) => b[1] - a[1]).filter(([, v]) => v > 0.15).slice(0, 2).map(([k]) => cultureName(game, +k));
  return ks.length ? ks.join(' and ') + ' people' : 'people there';
}

// The dead among the people: taken out of every class alike.
function killPeople(p, n) {
  if (!(n > 0) || !p.pops) return 0;
  n = Math.min(n, (p.pop || 0) * 0.5);
  const tot = POP_KEYS.reduce((s, t) => s + (p.pops[t] || 0), 0);
  if (tot <= 0) return 0;
  for (const t of POP_KEYS) p.pops[t] = Math.max(0, (p.pops[t] || 0) * (1 - n / tot));
  p.pop = POP_KEYS.reduce((s, t) => s + p.pops[t], 0);
  return n;
}

// The world's toll, for the balance report and the history: killed in the taking, and in the holding.
function countKilled(game, n, holding) {
  if (!game.stats || !(n > 0)) return;
  const k = holding ? 'colonyHeldKilled' : 'colonyTakeKilled';
  game.stats[k] = (game.stats[k] || 0) + n;
}

// Soldiers of the expedition or garrison who die leave the army and the people at home.
function soldiersDie(game, c, n) {
  if (!(n > 0)) return;
  c.army = Math.max(0, (c.army || 0) - n);
  if (typeof buryTheDead === 'function') buryTheDead(game, c, n);
  if (game.stats) game.stats.colonySoldiersDead = (game.stats.colonySoldiersDead || 0) + n;
}

// Native states whose people live in a province: their kin.
function kinStatesOf(game, p) {
  const out = [];
  for (const k in p.cult || {}) {
    if (p.cult[k] < 0.1) continue;
    for (const o of game.countries) if (o.alive && o.native && o.culture === +k) out.push(o);
  }
  return out;
}

// One month of the expeditions underway and the garrisons held.
function tickColonize(game) {
  // Last month's purchases end first, so nothing is bought once the last expedition and garrison are gone.
  for (const c of game.countries) if (c.econ && c.econ.colonySpend) { c.econ.colonySpend = 0; c.econ.colonyBuy = null; }
  let any = false;
  for (const c of game.countries) if ((c.unborn && c.alive) || (c.colonies && ((c.colonies.exp || []).length || Object.keys(c.colonies.gar || {}).length))) { any = true; break; }
  const open = hasUnclaimedLand(game);
  if (!any && !open) return;
  for (const c of game.countries) {
    if (!c.colonies) continue;
    if (!c.alive) { c.colonies = null; continue; }
    fitToArmy(c);
    runExpeditions(game, c);
    runGarrisons(game, c);
    // What the colonies yield and who pays (step 4): labour, settlers, companies, the ledger.
    runColonies(game, c);
    if (c.id !== game.player) aiCharter(game, c);
  }
  // A state in waiting that a secession brought to life since last month (federal.js, civilwar.js, empire.js).
  for (const c of game.countries) if (c.unborn && c.alive) bornState(game, c, c.tech);
  if (open) for (const c of game.countries) if (c.alive && c.id !== game.player) aiColonize(game, c);
}

// The men abroad are men of the army: when the army shrinks below them (a budget cut, demobilisation, war
// losses), the expeditions and garrisons shrink with it, every one alike.
function fitToArmy(c) {
  const abroad = colonialMen(c), army = Math.max(0, c.army || 0);
  if (abroad <= army || abroad <= 0) return;
  const f = army / abroad, C = c.colonies;
  for (const e of C.exp || []) e.men *= f;
  for (const k in C.gar || {}) C.gar[k].men *= f;
}

function runExpeditions(game, c) {
  const K = COLONIZE, C = coloniesOf(c), P = game.world.provinces, mine = c.id === game.player;
  const buy = {};
  const add = (q, v) => { const sh = colonyGoodsShares(c, q); for (const g in sh) buy[g] = (buy[g] || 0) + v * sh[g]; };
  C.exp = C.exp.filter(e => {
    const p = P[e.prov];
    const keep = stepExpedition(e, p);
    // The supplies are bought month by month, the expedition's own goods (ships only for a voyage); what is
    // left of them when it ends is bought that month.
    const s = keep ? Math.min(e.spend || 0, e.cost - (e.spent || 0)) : Math.max(0, e.cost - (e.spent || 0));
    e.spent = (e.spent || 0) + s;
    if (s > 0) add(expeditionGoods(e.men0, e.months, { by: e.by, d: e.d }), s);
    return keep;
  });
  const up = garrisonUpkeep(game, c);
  if (up > 0) add(COLONIZE.SUPPLY, up);
  let tot = 0;
  for (const g in buy) tot += buy[g];
  c.econ.colonyBuy = tot > 0 ? buy : null;
  c.econ.colonySpend = tot;
  function stepExpedition(e, p) {
    if (e.left > 0) {
      e.left -= 1;
      if (e.left > 0) return true;
      // Arrival: the journey's dead first.
      const J = K.JOURNEY, share = Math.min(J.max, J[e.by] * (1 + J.per * Math.max(0, e.d - 1)));
      const dead = e.men * share;
      e.men -= dead; e.lost += dead; soldiersDie(game, c, dead);
      if (mine && dead >= 20) logNews(game, `Our expedition reaches ${p.name}. ${fmtPopPlain(dead)} of its men died on the way, of fever, ${e.by === 'sea' ? 'scurvy and the sea' : 'hunger and the road'}.`, 'bad', [c.id]);
      // Another nation got there first: a dispute, and the men come home.
      if (p.owner >= 0) return dispute(game, c, e, p);
      // How many take up arms: the people's will to fight, from what they have seen and what they have.
      e.warriors = e.w0 = nativeWarriors(p, c) * peopleWill(game, p, c);
      return true;
    }
    if (p.owner >= 0) return dispute(game, c, e, p);
    // The landing: a month of fighting.
    const w = soldierWeight(c), force = e.men * w, resist = e.warriors * nativeArms(game, p);
    const odds = force / Math.max(1, resist);
    const lost = Math.min(e.men * 0.3, e.men * K.BATTLE * clamp(1 / odds, 0, 4));
    const killed = Math.min(e.warriors * 0.5, e.warriors * K.KILL * clamp(odds, 0, 6));
    const civ = killed * K.CIVILIANS;
    e.men -= lost; e.lost += lost; soldiersDie(game, c, lost);
    const died = killPeople(p, killed + civ), fell = Math.min(killed, died);
    e.warriors -= fell; e.killed += fell;
    e.civilians += died - fell;
    countKilled(game, died, false);
    e.landing -= 1;
    if (e.men < e.men0 * K.BROKEN) return broken(game, c, e, p);
    if (e.killed >= (e.w0 || 1) * K.YIELD || odds >= K.ODDS || e.landing <= 0) {
      if (odds < 1 && e.landing <= 0) return broken(game, c, e, p);
      return claimed(game, c, e, p);
    }
    return true;
  }
}

// The expedition is broken and its survivors go home.
function broken(game, c, e, p) {
  const mine = c.id === game.player;
  const text = `The ${peoplesOf(game, p)} have driven ${c.name}'s expedition out of ${p.name}: ${fmtPopPlain(e.lost)} of its ${fmtPopPlain(e.men0)} men are dead, and ${fmtPopPlain(e.killed + e.civilians)} of the people.`;
  if (mine || e.lost + e.killed + e.civilians > COLONIZE.NOTICE * 5) logNews(game, text, mine ? 'bad' : 'war', [c.id]);
  chronicle(game, 'expedition', [c.id], clamp((e.killed + e.civilians) / Math.max(1, p.pop + e.killed + e.civilians) * 10, 0.05, 1), { prov: p.id, failed: 1, soldiers: Math.round(e.lost), killed: Math.round(e.killed), civilians: Math.round(e.civilians) }, [p.id]);
  return false;
}

// Two nations racing for one province: the one who came second goes home with a grudge.
function dispute(game, c, e, p) {
  const o = game.countries[p.owner];
  // Ours already (taken another way): the men stay as its garrison.
  if (o && o.id === c.id) {
    const C = coloniesOf(c), g = C.gar[p.id];
    if (g) g.men += e.men;
    else C.gar[p.id] = { men: e.men, m: game.month, people: Object.keys(p.cult || {}).map(Number).filter(k => k !== c.culture), spirit: 0.5, killed: e.killed + e.civilians, lost: e.lost };
    if (e.relief && c.id === game.player) logNews(game, `${fmtPopPlain(e.men)} more of our soldiers reach ${p.name} and join its garrison.`, 'info', [c.id]);
    return false;
  }
  // A relief column that finds the land lost turns back.
  if (e.relief) return false;
  if (o) {
    addRel(game, c.id, o.id, -COLONIZE.DISPUTE_REL);
    chronicle(game, 'claimDispute', [c.id, o.id], 0.3, { prov: p.id }, [p.id]);
    if (c.id === game.player || o.id === game.player) logNews(game, `${c.name}'s expedition reached ${p.name} to find ${o.name}'s flag already flying there. ${c.name} protests; its men turn back.`, 'diplo', [c.id, o.id]);
  }
  return false;
}

// The land is claimed: it becomes the nation's, the survivors stay as its garrison, and the people there
// are its subjects, without being asked.
function claimed(game, c, e, p) {
  const kin = kinStatesOf(game, p), people = peoplesOf(game, p), mine = c.id === game.player;
  const cultures = Object.keys(p.cult || {}).map(Number).filter(k => k !== c.culture);
  const folk = peopleThere(p, c);
  transferProvince(game, p.id, c.id);
  // The land stays the land of its people (step 3): not our core but theirs, taken from no state, to be
  // integrated in twenty years like any conquered land, or lost to them.
  const state = folk && folk[1] >= 0.5 ? stateOfPeople(game, folk[0]) || stateInWaiting(game, folk[0], p) : null;
  if (state && state.id !== c.id) { p.core = state.id; p.conquered = { from: -1, month: game.month }; }
  coloniesOf(c).gar[p.id] = { men: e.men, m: game.month, people: cultures, spirit: clamp(1 - e.killed / Math.max(1, e.warriors + e.killed), 0.2, 1), killed: e.killed + e.civilians, lost: e.lost };
  const dead = e.killed + e.civilians;
  const toll = dead >= 50 ? ` ${fmtPopPlain(dead)} of them were killed in the taking of it${e.civilians > e.killed ? ', most of them in villages that never took up arms' : ''}.` : '';
  logNews(game, `${c.name} raises its flag over ${p.name}. Its ${fmtPopPlain(p.pop)} ${people} are now its subjects.${toll}`, mine ? 'good' : 'diplo', [c.id]);
  chronicle(game, 'colonized', [c.id], clamp(dead / Math.max(1, p.pop + dead) * 10 + 0.1, 0.1, 1), { prov: p.id, soldiers: Math.round(e.lost), killed: Math.round(e.killed), civilians: Math.round(e.civilians), people: cultures, state: state && state.id !== c.id ? state.id : undefined }, [p.id]);
  for (const o of kin) {
    if (o.id === c.id) continue;
    addRel(game, c.id, o.id, -COLONIZE.KIN_REL);
    chronicle(game, 'colonized', [c.id, o.id], clamp(0.3 + dead / Math.max(1, p.pop) * 5, 0.3, 1), { prov: p.id, kin: o.id }, [p.id]);
    if (mine || o.id === game.player) logNews(game, `${o.name} will not forget that ${c.name} took ${p.name}, where its own people live.`, 'diplo', [c.id, o.id]);
  }
  return false;
}

// A garrison's supplies a month beyond the army's own: more across the sea.
function garrisonUpkeep(game, c) {
  const G = c.colonies && c.colonies.gar;
  if (!G) return 0;
  let s = 0;
  const per = goodsCost(c, COLONIZE.SUPPLY);
  for (const k in G) s += G[k].men * per * (G[k].sea ? COLONIZE.UPKEEP.sea : COLONIZE.UPKEEP.land);
  return s;
}

// ------------------------------------------------------------------ the people already there (step 3)

// The largest people of a province who are not the nation's own: [culture, share], or null.
function peopleThere(p, c) {
  let bk = null, bv = 0;
  const mine = c && c.culture != null ? c.culture : -1;
  for (const k in p.cult || {}) if (+k !== mine && p.cult[k] > bv) { bv = p.cult[k]; bk = +k; }
  return bk == null ? null : [bk, bv];
}

// The state of a people: the nation whose people they are, living or not; null for a people who have none.
function stateOfPeople(game, cu) {
  const k = game.cultures && game.cultures[cu];
  return k && k.homeland >= 0 ? game.countries[k.homeland] || null : null;
}

// The land of a people known only by their name ("Velmarian": Velmaria): adjectiveOf (names.js) backwards.
function landOfPeople(adj) {
  if (/ian$/.test(adj) || /[^i]an$/.test(adj)) return adj.slice(0, -1);
  if (/landic$/.test(adj)) return adj.slice(0, -2);
  if (/stani$/.test(adj)) return adj.slice(0, -1);
  if (/(mark|gard|heim)ish$/.test(adj)) return adj.slice(0, -3);
  return adj + 'ia';
}

// A people with no state of their own (peoples.js: homeland -1) get one in waiting the day their land is first
// taken: an entry among the nations, with their name, their colours, their faith and what they know, that is
// not alive. It holds nothing and does nothing until its people found it (peopleTakeLand, or a secession the
// claimant concedes or loses: federal.js, civilwar.js, empire.js). Its only use until then is to be the
// answer to "whose land is this": the claimed provinces are its core, not the claimant's.
function stateInWaiting(game, cu, p) {
  const K = game.cultures[cu];
  const rgb = (K.color || [150, 120, 90]).slice();
  let name = landOfPeople(K.name);
  if (game.countries.some(o => o.name === name)) name = 'Free ' + name;
  const N = initCountry(game, { name, adj: K.name, color: rgbToHex(rgb), rgb, capital: p.id, native: true }, game.countries.length);
  N.alive = false; N.unborn = true;
  N.culture = cu;
  const faith = typeof topShare === 'function' ? topShare(p.rel)[0] : null;
  N.faith = faith == null ? 0 : faith;
  N.econ = newCountryEcon(N);
  N.army = 0;
  if (typeof ensureLaws === 'function') ensureLaws(N);
  game.countries.push(N);
  K.homeland = N.id;
  return N;
}

// A state founded by its people: it is a native state from now on, it knows what its people knew before the
// flag came (own) and what the claimant's schools taught those who can read, and the money in its people's
// hands is counted when its first month's output is (money.js).
function bornState(game, N, own) {
  delete N.unborn;
  N.native = true;
  const E = N.econ;
  if (E) {
    let pop = 0, lit = 0;
    for (const p of provincesOf(game, N.id)) { pop += p.pop || 0; lit += (p.lit || 0) * (p.pop || 0); }
    const base = own != null ? own : N.tech;
    if (E.tech > base) E.tech = base + (E.tech - base) * clamp(pop > 0 ? lit / pop : 0, 0, 1);
    E.money = null; E.prevRealForMoney = null;
  }
  if (typeof projectBudget === 'function' && E) N.budget = projectBudget(N);
  if (game.stats) game.stats.peopleStates = (game.stats.peopleStates || 0) + 1;
}

// The people take a province back from the nation that claimed it: it joins their state if that lives, or
// their state is founded there. What is left of the garrison goes home.
function peopleTakeLand(game, c, p, N) {
  const reviving = !N.alive, unborn = N.unborn, own = unborn || !N.econ ? N.tech : N.econ.tech;
  const share = clamp((p.pop || 0) / Math.max(1, c.pop || 1), 0.01, 0.95);
  if (reviving) resetNation(game, N, NATIVE_START.GOV, c);
  p.conquered = null; transferProvince(game, p.id, N.id); p.conquered = null;
  p.core = N.id; p.designation = null;
  if (reviving) {
    N.capital = p.id;
    // A state that never existed has no economy yet: seeded as a state born in a civil war is (civilwar.js).
    if (unborn) seedSplitEcon(game, N, c, share);
    refreshAll(game);
    finishNation(game, N, c);
    bornState(game, N, own);
    // No treaty was signed: nothing keeps the claimant from coming back with an army.
    delete game.truces[truceKey(N.id, c.id)];
  }
  setRel(game, c.id, N.id, Math.min(relation(game, c.id, N.id), -50));
  if (c.colonies && c.colonies.gar) delete c.colonies.gar[p.id];
  game.mapDirty = true;
  return reviving;
}

// How many of the expected warriors turn out at a landing (COLONIZE.WILL), from the people's own condition:
// how much of their people already lives under another's flag (they have seen what follows), whether a state
// of their kin stands behind them, and whether the land feeds them (as it does in tickUnclaimed, economy.js).
function peopleWill(game, p, c) {
  const K = COLONIZE, folk = peopleThere(p, c);
  if (!folk) return K.WILL[0];
  const cu = folk[0];
  let memo = game._folkSeen;
  if (!memo || memo.month !== game.month) { memo = { month: game.month, by: {} }; Object.defineProperty(game, '_folkSeen', { value: memo, writable: true, configurable: true, enumerable: false }); }
  let seen = memo.by[cu];
  if (seen == null) {
    let all = 0, ruled = 0;
    for (const q of game.world.provinces) {
      const n = (q.pop || 0) * ((q.cult && q.cult[cu]) || 0);
      if (!(n > 0)) continue;
      all += n;
      if (q.owner >= 0 && game.countries[q.owner].culture !== cu) ruled += n;
    }
    seen = memo.by[cu] = all > 0 ? ruled / all : 0;
  }
  const kin = kinStatesOf(game, p).length ? 1 : 0;
  const fb = typeof peasantLandCap === 'function' ? clamp(peasantLandCap(p, null) / Math.max(1, p.pop || 1), 0.4, 1) : 1;
  return K.WILL[0] + (K.WILL[1] - K.WILL[0]) * clamp(K.WILL_SEEN * seen + K.WILL_KIN * kin + K.WILL_FED * (fb - 0.4) / 0.6, 0, 1);
}

// The claimed people of a colony: the largest of them, and their share of the province together.
function colonyFolk(p, g) {
  let share = 0, top = null, tv = 0;
  for (const k of g.people || []) { const v = (p.cult && p.cult[k]) || 0; share += v; if (v > tv) { tv = v; top = k; } }
  return { cu: top, share };
}

// The state a colony's land would go to if its people took it back: the one whose core it is, or theirs.
function colonyStateOf(game, c, p, g) {
  if (p.core != null && p.core >= 0 && p.core !== c.id) return game.countries[p.core] || null;
  const f = colonyFolk(p, g), N = f.cu == null ? null : stateOfPeople(game, f.cu);
  return N && N.id !== c.id ? N : null;
}

// The share of a colony's warriors who will fight now: their grievance under the law they live under
// (peoples.js), twice their hunger (famine.js) and the strength of their separatists (federal.js), × their
// spirit; where the state's hold on the province is full, part of them cannot gather (control.js).
function colonyWill(game, c, p, g) {
  const R = COLONIZE.RESIST;
  const s = p.core != null && p.core !== c.id && c.separatists ? c.separatists['c' + p.core] : null;
  const move = s ? s.support / 100 * s.radicalism / 100 * R.MOVEMENT : 0;
  const hold = typeof holdAt === 'function' && typeof provControl === 'function' ? holdAt(provControl(p)) : 1;
  // The people's wrongs beyond the law (step 4): their land taken by settlers, their men dead on the works.
  const wrongs = g.pushed || g.deadY ? colonyWrongs(p, g) : 0;
  return clamp(((p.grievance || 0) + (p.hunger || 0) * 2 + move + wrongs) * (g.spirit == null ? 1 : g.spirit), 0, 1.5) * (1 - R.HOLD * hold);
}

// The police of the province: its officials, in the share of the state's running costs that is the police
// budget (as removal.js counts them).
function colonyPolice(c, p) {
  const pol = (c.policy && c.policy.police) || 0;
  return ((p.pops && p.pops.officials) || 0) * pol / Math.max(0.1, ADMIN_COST + pol);
}

// A colony as it stands this month: its claimed people, the warriors who would fight and their strength,
// and the garrison and police against them.
function colonyState(game, c, p, g) {
  const K = COLONIZE, f = colonyFolk(p, g);
  const natives = (p.pop || 0) * f.share, will = colonyWill(game, c, p, g);
  const warriors = g.rising ? g.rising.warriors : natives * K.WARRIORS * will;
  const arms = nativeArms(game, p), w = soldierWeight(c), police = colonyPolice(c, p);
  return { cu: f.cu, natives, will, warriors, arms, resist: warriors * arms, police, w, force: ((g.men || 0) + police * K.POLICE) * w };
}

// The warriors a claimed province's people would put against its garrison now.
function resistanceOf(game, c, p, g) { return colonyState(game, c, p, g).warriors; }

// Villagers killed for every warrior killed, by the law the people live under.
function villagersPerWarrior(c) {
  if (typeof ensureLaws === 'function') ensureLaws(c);
  const v = COLONIZE.VILLAGERS[c.laws && c.laws.citizenship];
  return v == null ? COLONIZE.CIVILIANS : v;
}

// Where a colony's people flee to: land of their own next to it, still unclaimed or held by their state.
function colonyRefuge(game, c, p, cu) {
  const P = game.world.provinces;
  let best = null, bv = 0;
  for (const q of p.neighbors) {
    const d = P[q];
    if (!d.pops || !d.cult) continue;
    const o = d.owner >= 0 ? game.countries[d.owner] : null;
    if (o && !(o.alive && o.culture === cu)) continue;
    const v = (d.cult[cu] || 0) + (o ? 1 : 0) + 0.01;
    if (v > bv) { bv = v; best = d; }
  }
  return best;
}

// People flee the burning: they leave with nothing (what they had stays with those who stay, removal.js),
// some die on the way (peoples.js), and the rest live among their own.
function fleeColony(game, c, p, g, n) {
  const f = colonyFolk(p, g);
  if (f.cu == null) return 0;
  n = Math.min(n, (p.pop || 0) * f.share * COLONIZE.FLEE_MAX);
  if (!(n >= 1)) return 0;
  const to = colonyRefuge(game, c, p, f.cu);
  if (!to) return 0;
  const taken = takePeople(p, f.cu, n, 0);
  let moved = 0;
  for (const t in taken) moved += taken[t] || 0;
  if (!(moved > 0)) return 0;
  const dead = moved * journeyLoss(game, p, to, 'peasants').loss, arrive = moved - dead;
  arriveWith(to, 'peasants', arrive, 0); to.pop += arrive;
  to.cult[f.cu] = (to.cult[f.cu] || 0) + arrive / Math.max(1, to.pop); to.cult = normShares(to.cult);
  g.fled = (g.fled || 0) + moved;
  g.seasonFled = (g.seasonFled || 0) + moved;
  if (game.stats) game.stats.colonyFled = (game.stats.colonyFled || 0) + moved;
  return moved;
}

function runGarrisons(game, c) {
  const K = COLONIZE, C = coloniesOf(c), P = game.world.provinces, mine = c.id === game.player;
  // Supplies paid each month from the treasury (bought through E.colonySpend).
  const up = garrisonUpkeep(game, c);
  if (up > 0) { const pl = (c.econ && c.econ.pl) || 1; if (typeof adjustTreasury === 'function') adjustTreasury(game, c, -up / 1e6 * pl, { skipDebtSync: true }); else c.treasury -= up / 1e6 * pl; }
  for (const k of Object.keys(C.gar)) {
    const g = C.gar[k], p = P[+k];
    // Lost to another nation: the men who are left come home.
    if (!p || p.owner !== c.id) { delete C.gar[k]; continue; }
    if (g.sea == null) g.sea = !p.neighbors.some(q => P[q].owner === c.id);
    // Fever and the climate.
    const sick = g.men * K.DISEASE * (1 + (p.rough || 0));
    g.men -= sick; g.lost += sick; soldiersDie(game, c, sick);
    const S = colonyState(game, c, p, g), state = colonyStateOf(game, c, p, g);
    // Stronger than the garrison and the police, the people rise.
    if (!g.rising && state && p.id !== c.capital && S.warriors >= K.RISING_MIN && S.resist > S.force) startRising(game, c, p, g, S, state);
    if (g.rising) {
      if (stepRising(game, c, p, g, S, state)) continue;
    } else if (g.men >= 1 && S.resist > S.force * 0.05) {
      // Weaker, they raid the garrison, and the garrison answers on the villages.
      const odds = S.force / Math.max(1, S.resist);
      const lost = Math.min(g.men * 0.2, g.men * K.RAID * clamp(1 / odds, 0, 4));
      const fell = S.warriors * K.REPRISAL * clamp(odds, 0, 2);
      g.men -= lost; g.lost += lost; soldiersDie(game, c, lost);
      const dead = killPeople(p, fell * (1 + villagersPerWarrior(c)));
      countKilled(game, dead, true);
      g.killed += dead;
      g.spirit = clamp(g.spirit - 0.02 * clamp(odds, 0, 4) / 4, K.RESIST.SPIRIT_FLOOR, 1);
      g.seasonKilled = (g.seasonKilled || 0) + dead;
      fleeColony(game, c, p, g, K.FLEE * Math.max(0, dead - Math.min(fell, dead)));
    }
    g.spirit = Math.min(1, g.spirit + K.RESIST.SPIRIT * (p.grievance || 0));
    // A garrison with no men left holds nothing; the record stays while the land is still its people's.
    if (g.men < 1) { g.men = 0; if (p.core === c.id || !state) { delete C.gar[k]; continue; } }
    // A season's toll makes the news.
    if (game.month % (RHYTHM.YEAR / 4) === 2 && (g.seasonKilled || g.seasonFled)) {
      if (g.seasonKilled >= (mine ? 200 : K.NOTICE * 5)) logNews(game, `${c.name}'s soldiers in ${p.name} burned villages in reprisal for raids: ${fmtPopPlain(g.seasonKilled)} of the ${peoplesOf(game, p)} killed this season${g.seasonFled >= 100 ? `, and ${fmtPopPlain(g.seasonFled)} fled` : ''}.`, mine ? 'bad' : 'war', [c.id]);
      g.seasonKilled = 0; g.seasonFled = 0;
    }
  }
}

// The people rise against the garrison: every warrior they have, at once.
function startRising(game, c, p, g, S, state) {
  const mine = c.id === game.player;
  if (typeof ensureLaws === 'function') ensureLaws(c);
  g.rising = { m: game.month, men0: g.men, f0: S.force, warriors: S.warriors, w0: S.warriors, killed: 0, civilians: 0, lost: 0, law: c.laws.citizenship, des: p.designation || null };
  if (game.stats) game.stats.colonyRisings = (game.stats.colonyRisings || 0) + 1;
  const people = cultureName(game, S.cu);
  const text = `The ${people} people of ${p.name} rise against ${c.name}: ${fmtPopPlain(S.warriors)} take up arms against ${g.men >= 1 ? `a garrison of ${fmtPopPlain(g.men)}` : 'an administration with no soldiers'}.`;
  if (mine) { logNews(game, text, 'crisis', [c.id]); notify(game, `Rising in ${p.name}`, `${text} They fight for a land of their own${state.alive ? `, ${state.name}` : ''}. We can send more soldiers from the province's card, meet them with the law (equal citizenship, autonomy for the region), answer as our laws allow, or bring the garrison home and let the land go.`, { prov: p.id }); }
  else if (S.warriors >= COLONIZE.NOTICE || state.id === game.player) logNews(game, text, 'war', state.alive ? [c.id, state.id] : [c.id]);
}

// One month of a rising. Returns true when the land is lost (the garrison's record is gone).
function stepRising(game, c, p, g, S, state) {
  const K = COLONIZE, R = g.rising, mine = c.id === game.player, people = cultureName(game, S.cu);
  if (typeof ensureLaws === 'function') ensureLaws(c);
  const months = () => Math.max(1, game.month - R.m + 1);
  const record = won => chronicle(game, 'colonyRising', state && (state.alive || won) ? [c.id, state.id] : [c.id], clamp((R.killed + R.civilians + R.lost) / Math.max(1, S.natives) * 10 + (won ? 0.3 : 0.1), 0.1, 1),
    { prov: p.id, people: S.cu, won: won ? 1 : 0, months: months(), soldiers: Math.round(R.lost), killed: Math.round(R.killed), civilians: Math.round(R.civilians) }, [p.id]);
  // The government met them with the law while they fought: citizenship, or self-rule. They lay down arms.
  const settled = (c.laws.citizenship === 'equal' && R.law !== 'equal') ? 'equal citizenship' : (p.designation === 'autonomous' && R.des !== 'autonomous') ? 'self-rule for the region' : null;
  if (settled || !state) {
    g.rising = null;
    // What they rose for is granted: the fight goes out of them for a while.
    if (settled) g.spirit = Math.min(g.spirit, 0.4);
    if (state) record(false);
    if (game.stats) game.stats.colonyRisingsSettled = (game.stats.colonyRisingsSettled || 0) + 1;
    if (settled && (mine || R.w0 >= K.NOTICE)) logNews(game, `The ${people} of ${p.name} lay down their arms: ${c.name} has granted ${settled}. ${fmtPopPlain(R.killed + R.civilians)} of them and ${fmtPopPlain(R.lost)} soldiers died in the ${months()} months of the rising.`, mine ? 'good' : 'gov', [c.id]);
    return false;
  }
  // The state's side: the garrison and the armed police of the province; soldiers who arrive while it lasts
  // join it (the strength it is measured against grows with them).
  R.f0 = Math.max(R.f0 || 0, S.force);
  const resist = R.warriors * S.arms, odds = S.force / Math.max(1, resist);
  const hit = K.BATTLE * clamp(1 / odds, 0, 4);
  const lost = Math.min(g.men * 0.3, g.men * hit);
  g.men -= lost; g.lost += lost; R.lost += lost; soldiersDie(game, c, lost);
  // Police fall too: officials of the province, killed at their posts.
  const polLost = Math.min(S.police * 0.3, S.police * hit);
  if (polLost >= 1 && p.pops && p.pops.officials > 0) {
    const had = p.pops.officials; p.pops.officials = Math.max(0, had - polLost / Math.max(0.01, S.police / Math.max(1, had)));
    p.pop -= had - p.pops.officials; R.police = (R.police || 0) + polLost;
  }
  const fell0 = Math.min(R.warriors * 0.5, R.warriors * K.KILL * clamp(odds, 0, 6));
  const died = killPeople(p, fell0 * (1 + villagersPerWarrior(c))), fell = Math.min(fell0, died);
  R.warriors -= fell; R.killed += fell; R.civilians += died - fell;
  // Burned villages send their men to the rising, as far as the people have men left.
  const join = clamp(K.JOIN * (died - fell), 0, Math.max(0, (S.natives - died) * K.WARRIORS * 1.5 - R.warriors));
  R.warriors += join; R.joined = (R.joined || 0) + join;
  countKilled(game, died, true);
  g.killed += died; g.seasonKilled = (g.seasonKilled || 0) + died;
  if (game.stats) game.stats.colonyRisingKilled = (game.stats.colonyRisingKilled || 0) + died;
  fleeColony(game, c, p, g, K.FLEE * (died - fell));
  // The garrison and the police are broken, or so outnumbered they cannot hold a village beyond their posts:
  // the land is its people's again.
  const left = colonyState(game, c, p, g).force;
  if ((g.men < 1 && S.police < 1) || left < R.f0 * K.BROKEN || left * K.ODDS < R.warriors * S.arms) {
    const dead = R.killed + R.civilians, home = g.men;
    record(true);
    const founded = peopleTakeLand(game, c, p, state);
    if (game.stats) game.stats.colonyLost = (game.stats.colonyLost || 0) + 1;
    const how = R.men0 >= 1 ? `have driven ${c.name}'s garrison out of ${p.name} after ${months()} month${months() === 1 ? '' : 's'}: ${fmtPopPlain(R.lost)} of its soldiers are dead${home >= 1 ? `, ${fmtPopPlain(home)} go home` : ''}${R.police >= 50 ? `, with ${fmtPopPlain(R.police)} of its police and officials` : ''}, and ${fmtPopPlain(dead)} of the people` : `have taken ${p.name} from ${c.name}, which kept no soldiers there`;
    const text = `The ${people} ${how}. ${founded ? `They found a state of their own, the ${formalName(state)}.` : `${p.name} joins ${state.name}.`}`;
    logNews(game, text, mine ? 'crisis' : 'war', [c.id, state.id]);
    if (mine) notify(game, `${p.name} Is Lost`, `${text} What we spent to take and hold it is spent. They are a nation now, under the same rules as any other.`, { prov: p.id });
    else if (state.id === game.player) toastPlayer(game, `${p.name} is ours: its people have driven out ${c.name}'s garrison.`, 'good');
    return true;
  }
  // The rising is broken: too few of the warriors are left, or the garrison is far too strong for them.
  if (R.warriors < R.w0 * (1 - K.YIELD) || odds >= K.ODDS) {
    g.rising = null;
    g.spirit = K.RESIST.SPIRIT_FLOOR;
    record(false);
    if (game.stats) game.stats.colonyRisingsCrushed = (game.stats.colonyRisingsCrushed || 0) + 1;
    const dead = R.killed + R.civilians;
    if (mine || dead >= K.NOTICE * 5) logNews(game, `${c.name}'s soldiers have broken the rising of the ${people} in ${p.name} after ${months()} month${months() === 1 ? '' : 's'}: ${fmtPopPlain(dead)} of the people are dead${R.civilians > R.killed ? ', most of them in villages that never took up arms' : ''}, and ${fmtPopPlain(R.lost)} soldiers.`, mine ? 'bad' : 'war', [c.id]);
  }
  return false;
}

// More soldiers for a colony: what a relief column would take. The men are soldiers of the army at home, with
// supplies for the way (and ships for a voyage), like an expedition; they join the garrison when they arrive.
function reliefPlan(game, c, p) {
  const K = COLONIZE, g = c.colonies && c.colonies.gar && c.colonies.gar[p.id];
  if (!g || p.owner !== c.id) return null;
  const route = expeditionRoute(game, c, p);
  if (!route) return null;
  const S = colonyState(game, c, p, g);
  const need = Math.max(0, K.RELIEF * S.resist / Math.max(0.05, S.w) - ((g.men || 0) + S.police * K.POLICE));
  const men = Math.max(K.MIN_MEN / 2, Math.ceil(need / 50) * 50);
  const travel = Math.round(K.MONTHS[route.by] + K.MONTHS.per * route.d);
  const goods = expeditionGoods(men, travel, route), cost = goodsCost(c, goods);
  const J = K.JOURNEY, journey = Math.min(J.max, J[route.by] * (1 + J.per * Math.max(0, route.d - 1)));
  const atHome = Math.max(0, (c.army || 0) - colonialMen(c));
  const coming = (c.colonies.exp || []).some(e => e.prov === p.id);
  return { route, need, men, travel, goods, cost, journey, atHome, coming, tooMany: men > atHome * K.ARMY_SHARE };
}

function sendRelief(game, c, p) {
  const plan = reliefPlan(game, c, p);
  if (!plan) return { ok: false, msg: 'No garrison of ours there, or no way to reach it.' };
  if (plan.coming) return { ok: false, msg: 'A column is already on its way there.' };
  if (plan.tooMany) return { ok: false, msg: `It needs ${fmtPopPlain(plan.men)} men, more than we can spare from the ${fmtPopPlain(plan.atHome)} at home.` };
  const f = queueFunding(game, c, plan.cost);
  if (!f.ok) return { ok: false, msg: `We cannot pay for its supplies now (${fmtMoney(f.short)} short).` };
  c.econ.statePool -= f.fromPool;
  if (typeof adjustTreasury === 'function') adjustTreasury(game, c, -f.fromTreasury); else c.treasury -= f.fromTreasury;
  coloniesOf(c).exp.push({ prov: p.id, relief: true, size: 'relief', by: plan.route.by, from: plan.route.from, d: +plan.route.d.toFixed(2), men: plan.men, men0: plan.men,
    left: plan.travel, landing: 0, months: plan.travel, cost: plan.cost, spend: plan.cost / plan.travel, warriors: 0, killed: 0, civilians: 0, lost: 0, m: game.month });
  if (game.stats) game.stats.colonyReliefs = (game.stats.colonyReliefs || 0) + 1;
  return { ok: true, msg: `${fmtPopPlain(plan.men)} soldiers set out for ${p.name} (${fmtMoney(plan.cost / 1e6)} in supplies). They should arrive in ${plan.travel} month${plan.travel === 1 ? '' : 's'}.` };
}

// The player's command (ui.js).
function reinforceGarrison(game, provId) {
  const c = game.countries[game.player], p = game.world.provinces[+provId];
  if (!c || !p) return { ok: false, msg: 'No such province.' };
  return sendRelief(game, c, p);
}

// An AI government answers a colony whose people are near the garrison's strength, or risen, with what its
// laws and politics give it. A free, liberal government meets them with self-rule for the region where it can
// (the separatists' action the player has, federal.js); otherwise, and any other government, sends more
// soldiers if it is at peace and can spare and pay them; a closed or authoritarian one whose laws give it the
// means answers a rising with expulsion or deportation (removal.js, the player's operation).
function aiAnswerColony(game, c, p, g) {
  const hard = GOVS[c.gov].elections !== 'free' || ((c.ideo && c.ideo.auth) || 0) > 0.3;
  if (!hard && p.designation !== 'autonomous' && p.core !== c.id && typeof separatistRegions === 'function' && typeof SEPARATISM_ACTIONS !== 'undefined') {
    const r = separatistRegions(game, c).find(x => x.key === 'c' + p.core);
    if (r && c.separatists && c.separatists[r.key] && !checkAction(game, c, SEPARATISM_ACTIONS.autonomy, r, { scope: 'separatism' })) {
      const res = performAction(game, c, SEPARATISM_ACTIONS, 'autonomy', r, { scope: 'separatism' });
      if (res.ok) { logNews(game, `${c.name}: ${res.msg}`, 'gov', [c.id]); return; }
    }
  }
  if (!isAtWar(game, c.id) && !(c.colonies.exp || []).some(e => e.prov === p.id)) {
    const plan = reliefPlan(game, c, p);
    if (plan && plan.need >= 50 && !plan.tooMany) {
      const f = queueFunding(game, c, plan.cost);
      if (f.ok && c.treasury - f.fromTreasury >= -0.3 * (c.gdpNom || c.gdp || 1)) sendRelief(game, c, p);
    }
  }
  if (hard && g.rising && !c.removalOp && typeof forcedRemoval === 'function' && (c.removalAt == null || game.month - c.removalAt >= REMOVAL.COOLDOWN)) {
    const f = colonyFolk(p, g);
    if (f.cu != null) for (const kind of ['expel', 'deport']) if (removalAllowed(c, kind) && forcedRemoval(game, c, kind, p.id, f.cu).ok) break;
  }
}

// How firmly the garrison holds a province, 0–1 (control.js): one soldier for every hundred of its people.
function garrisonHold(c, p) {
  const g = c && c.colonies && c.colonies.gar && c.colonies.gar[p.id];
  if (!g || !(g.men > 0)) return 0;
  return clamp(g.men / Math.max(1, (p.pop || 0) * nativeShare(p, c) * COLONIZE.HOLD), 0, 1);
}

// Bring a garrison home (the player's command; AI governments trim theirs): the men rejoin the army at home.
function withdrawGarrison(game, provId, share) {
  const c = game.countries[game.player];
  const f = share == null ? 1 : +share;
  if (!c || !Number.isFinite(f) || f <= 0) return { ok: false, msg: 'Nothing to bring home.' };
  return recallGarrison(game, c, +provId, Math.min(1, f));
}
function recallGarrison(game, c, pid, share) {
  const C = coloniesOf(c), g = C.gar[pid], p = game.world.provinces[pid];
  if (!g) return { ok: false, msg: 'No garrison there.' };
  const n = g.men * clamp(share, 0, 1);
  g.men -= n;
  // The record stays while the land is still its people's (runGarrisons ends it).
  if (g.men < 1) g.men = 0;
  return { ok: true, msg: `${fmtPopPlain(n)} soldiers leave ${p.name} for home.` };
}

// AI governments claim land by the same rules: when they are at peace and can pay, the land is worth it,
// and their politics favour it (the military's standing; an authoritarian government asks no one). Once a
// claim is quiet they bring home the men the garrison no longer needs.
function aiColonize(game, c) {
  const C = c.colonies;
  // Garrisons: a risen colony, or a people near the garrison's strength, is answered by the government's laws
  // and politics (aiAnswerColony); a quiet one is trimmed to what it needs with a margin, and to what holds
  // the land. At war every soldier is wanted at home: the garrisons keep only the men that match the people's
  // strength today, and no relief comes.
  if (C && C.gar) {
    const war = isAtWar(game, c.id);
    for (const k of Object.keys(C.gar)) {
      const g = C.gar[k], p = game.world.provinces[+k];
      if (!p || p.owner !== c.id) continue;
      if (g.rising) { aiAnswerColony(game, c, p, g); continue; }
      const S = colonyState(game, c, p, g);
      const match = S.resist / Math.max(0.05, S.w);
      const keep = war ? Math.max(match - S.police * COLONIZE.POLICE, 100) : Math.max(match * 1.5, S.natives * COLONIZE.HOLD * 0.5, 100);
      if (g.men > keep * (war ? 1.05 : 1.5) && game.month - g.m > RHYTHM.YEAR) { recallGarrison(game, c, +k, 1 - keep / g.men); continue; }
      if (S.resist >= S.force * COLONIZE.ALARM) aiAnswerColony(game, c, p, g);
    }
  }
  if (C && C.exp && C.exp.length) return;
  if (isAtWar(game, c.id) || c.stability < 35) return;
  if (c.overlord != null) return;
  // Now and then a government considers it, more often where the military is strong.
  const mil = (c.factions && c.factions.military) || 50;
  const auth = GOVS[c.gov] && GOVS[c.gov].elections === 'free' ? 1 : 1.25;
  if (!game.rng.chance(clamp(monthlyOf(COLONIZE.AI_YEARLY) * (0.5 + mil / 100) * auth, 0, 1))) return;
  let best = null;
  for (const p of game.world.provinces) {
    if (p.owner >= 0 || expeditionBlocked(game, c, p)) continue;
    const plan = expeditionPlan(game, c, p, 'strong');
    if (!plan || plan.tooMany || plan.rivals.length) continue;
    // What the land offers: room for settlers on its farmland, what lies in the ground, and the people to tax.
    const R = p.res || {};
    const room = Math.max(0, peasantLandCap(p, c) - (p.pop || 0));
    const ground = (R.coal || 0) + (R.iron || 0) + (R.oil || 0) + (R.salt || 0) + (R.sulfur || 0) + (R.forest || 0) * 0.3;
    const value = room / 1e5 + ground * 0.15 + (p.pop || 0) / 4e5 + 0.5;
    const score = value / (1 + plan.men / Math.max(1, plan.atHome) * 6) / (plan.route.by === 'sea' ? 1 + plan.route.d * 0.05 : 1);
    if (!best || score > best.score) best = { p, plan, score };
  }
  if (!best || best.score < 0.4) return;
  // It must be affordable without straining the treasury.
  const f = queueFunding(game, c, best.plan.cost);
  if (!f.ok || c.treasury - f.fromTreasury < -0.3 * (c.gdpNom || c.gdp || 1)) return;
  launchExpedition(game, c, best.p, 'strong');
}

// The value shares of a bundle of goods at this nation's prices (what E.colonyBuy is split by).
function colonyGoodsShares(c, q) {
  const P = c.econ.prices, out = {};
  let tot = 0;
  for (const g in q) { out[g] = q[g] * (P[g] || GOODS[g].base); tot += out[g]; }
  for (const g in out) out[g] /= tot || 1;
  return out;
}

// ------------------------------------------------------------------ who pays (step 4)
//
// What a colony is held for, and who pays for it. Nothing here comes from thin air: every unit is the work of
// someone, paid to someone or withheld from someone.
//   - Its works. The farms, plantations, mines and wells of a colony are built as anywhere (the nation's
//     investors, the state, a firm) and sell into the colonizer's market like any province's, so its cotton,
//     fiber, coal and ore supply the works at home (design rule 10). Goods from across the sea are shipped
//     home: the ships' coal and stores for every unit and stretch of sea are bought by the works (SHIP).
//   - Its hands, under the labour regime the colonizer's laws allow (LABOR). Wage labour pays the colonized
//     hands the going wage. Plantation labour binds them to the estates by contract and debt, paid in rations
//     and scrip: most of their pay stays with the owners. Forced labour takes a quota of men from every
//     village and works them under guard for their rations; it needs the garrison's soldiers to guard them
//     (GUARD hands a soldier), and the hands it cannot guard work bound. Both kill: the hands die of the work,
//     the beatings and the fevers of the camps, every month, and each death is taken out of the people and
//     counted by regime. What the hands are not paid is the owners' profit.
//   - Its profit. The owners of a colony's works are the owners who are there (settlers who own the land) or,
//     for the rest, the owners at home who paid for the works: what the colony's works earn their owners is
//     sent home and paid to the capitalists and landowners of the home provinces (colonyRemitHome).
//   - Its people. A settler colony draws the colonizer's own land-hungry peasants (SETTLE): they leave the most
//     crowded home province, pay their passage from their savings, some die on the way, and they take land
//     there. Where the land is already farmed, every settler pushes a native family off it: to their own land
//     next door if there is any left, else into the landless laborers of the colony, working for the planters.
//     An extraction colony draws no settlers beyond the ordinary migration. Land taken and labour dead are
//     the people's wrongs: they make more of them ready to fight (colonyWill).
//   - Its cost. The garrison's supplies, bought from the nation's markets, and the soldiers' pay. The treasury
//     pays them, or a chartered company does.
//   - A chartered company (CHARTER): a named firm (firms.js) given a colony to run at its own cost and profit.
//     It pays the garrison's supplies and pay to the treasury, builds the colony's works from its own cash, owns
//     what it builds, sets the labour regime (the harshest the law allows: its hands are its cost), and lobbies
//     at home for the citizenship law that keeps its hands cheap. A company that cannot pay loses its charter, and
//     a free government whose press reports the dead takes it back; the player can revoke one at any time, and
//     its owner remembers.
// Player and AI alike: the player chooses on the colony's card; AI governments by their laws and politics.
// The month's terms (colonyTerms) are kept on the colony record off the saves (recomputed each month).

const COLONY_PAY = {
  // The colonial labour regimes: the share of the going wage the colonized hands are paid, the share of them who
  // die of it in a year, and the citizenship laws under which the colonizer's officers may impose it.
  LABOR: {
    wages: { name: 'Wage labour', pay: 1, death: 0, laws: ['equal', 'restricted', 'persecution'],
      desc: 'The colonized hands are hired and paid the going wage, like anyone else.' },
    bound: { name: 'Plantation labour', pay: 0.4, death: 0.03, laws: ['restricted', 'persecution'],
      desc: 'The hands are bound to the estates and mines by contract and debt, and paid mostly in rations and scrip; the rest of their pay is the owners\' profit. They are flogged for leaving, and about 3% of them die of it each year.' },
    forced: { name: 'Forced labour', pay: 0.1, death: 0.1, laws: ['persecution'], guard: 20,
      desc: 'Every village must send its quota of men, who work under the garrison\'s guns for their rations. Hostages are taken and hands cut off where the quota is not met. About a tenth of them die each year. One soldier guards twenty; the hands the garrison cannot guard work bound.' },
  },
  LABOR_KEYS: ['wages', 'bound', 'forced'],
  // Ships' coal and stores for every unit of goods shipped home from a colony across the sea, per stretch of sea
  // (a province-spacing), and the longest voyage counted.
  SHIP: { fuel: 0.006, timber: 0.003, D_MAX: 20 },
  // Settlers: at most this share of the colony's people arrive a month (with the home land crowded), at least
  // MIN of it when it is not; at most SOURCE of the source province's peasants leave in a month. They are the nation's
  // own people, from the most crowded home province where its culture is at least OWN of the people, and only its
  // own peasants among them leave. The first wait until there are FIRST of the colony's people, at most FIRST_MONTHS
  // months of SOURCE, and sail together. The land they are
  // given is taken from the people there: DISPLACE native families pushed off for every settler family, × the share
  // of the land already farmed (at least a quarter: the land a people hunts, herds and gathers on is theirs too),
  // × the natives' share of the farmers; at most PUSH_MAX of the native peasants a month.
  SETTLE: { RATE: 0.001, MIN: 0.25, SOURCE: 0.004, FIRST: 0.005, FIRST_MONTHS: 6, OWN: 0.5, CROWD: 0.7, DISPLACE: 1, PUSH_MAX: 0.01, NOTICE: 2000 },
  // How much the people's wrongs add to the share who would fight: the share of them pushed off their land,
  // and the share of them killed by the work in the last year, × these.
  WRONG: { LAND: 1, DEAD: 5 },
  // A chartered company: the capital its shareholders subscribe (years of the colony's garrison cost, and works),
  // the works it lays out a quarter at most, the return it wants on one, quarters unable to pay before it loses
  // its charter, the labour deaths in a year (share of the colonized) at which a free press makes it a scandal,
  // the AI's yearly chance of chartering a sea colony, and its owner's memory of a charter revoked.
  CHARTER: { CAPITAL_YEARS: 1, WORKS: 1, BUILD_Q: 1, ROI: 0.04, FAIL_Q: 2, ATROCITY: 0.02, AI_YEARLY: { sea: 0.25, land: 0.08 }, GRUDGE: -30 },
  LEDGER: 0.2,          // how fast the colony's ledger follows the month (a few months' average)
};

// The colony record of a province, or null.
function colonyOf(game, p) {
  if (!p || p.owner < 0) return null;
  const c = game.countries[p.owner], G = c && c.colonies && c.colonies.gar;
  return G ? G[p.id] || null : null;
}

// Whether the colonizer's laws allow a labour regime.
function laborAllowed(c, key) {
  if (typeof ensureLaws === 'function') ensureLaws(c);
  const L = COLONY_PAY.LABOR[key];
  return !!L && L.laws.includes((c.laws && c.laws.citizenship) || 'equal');
}
// The regime in force: the one chosen, or, where the law no longer allows it, the harshest it does.
function colonyLabor(c, g) {
  const K = COLONY_PAY.LABOR_KEYS;
  let i = Math.max(0, K.indexOf(g && g.labor));
  while (i > 0 && !laborAllowed(c, K[i])) i--;
  return K[i];
}
function harshestLabor(c) {
  const K = COLONY_PAY.LABOR_KEYS;
  for (let i = K.length - 1; i > 0; i--) if (laborAllowed(c, K[i])) return K[i];
  return 'wages';
}

// The colonized hands at work in a colony's farms, mines and works this month.
function colonyHands(p, g) {
  let n = 0;
  for (const b of p.buildings || []) {
    const J = typeof jobsOf === 'function' ? jobsOf(b) : BUILDINGS[b.t].jobs;
    if (J.laborers) n += J.laborers * b.level * (b.active == null ? 1 : b.active) * (b.staff == null ? 1 : b.staff);
  }
  return n * colonyFolk(p, g).share;
}

// The sea between a colony and the nation's nearest home port, in stretches (province-spacings); 0 overland.
function colonySeaWay(game, c, p, g) {
  if (!g.sea) return 0;
  if (g.d != null) return g.d;
  let bd = Infinity;
  for (const q of game.world.provinces) {
    if (q.owner !== c.id || !(q.port > 0) || q.id === p.id || (c.colonies.gar && c.colonies.gar[q.id])) continue;
    bd = Math.min(bd, Math.hypot(q.lx - p.lx, q.ly - p.ly));
  }
  g.d = Number.isFinite(bd) ? +(bd / provinceSpacing(game)).toFixed(2) : COLONY_PAY.SHIP.D_MAX / 2;
  return g.d;
}

// This month's terms in a colony, for the economy (economy.js reads them in production and the accounts):
// the share of the hands' pay withheld (cut), the ships' coal and stores per unit shipped (ship), and what the
// month's accounts record: pay withheld (taken), profit sent home (remit), the ships' coal and stores bought (shipQ).
// Kept on the colony record off the saves and made again each month.
function colonyTerms(game, c, p) {
  const g = c.colonies && c.colonies.gar && c.colonies.gar[p.id];
  if (!g) return null;
  if (g._t && g._t.m === game.month) return g._t;
  const L = COLONY_PAY.LABOR, key = colonyLabor(c, g), folk = colonyFolk(p, g).share;
  let forced = 0, bound = 0;
  if (key === 'forced') {
    const hands = colonyHands(p, g);
    forced = hands > 0 ? clamp((g.men || 0) * L.forced.guard / hands, 0, 1) : 1;
    bound = 1 - forced;
  } else if (key === 'bound') bound = 1;
  const d = Math.min(COLONY_PAY.SHIP.D_MAX, colonySeaWay(game, c, p, g));
  const t = { m: game.month, key, forced, bound, cut: folk * (forced * (1 - L.forced.pay) + bound * (1 - L.bound.pay)),
    ship: d > 0 ? { fuel: COLONY_PAY.SHIP.fuel * d, timber: COLONY_PAY.SHIP.timber * d } : null, taken: 0, remit: 0, shipQ: {} };
  Object.defineProperty(g, '_t', { value: t, writable: true, configurable: true, enumerable: false });
  return t;
}

// The accounts (economy.js): what a colony's works earn their owners beyond the owners who live there goes home.
// The owners needed are those the works employ (a farm's landowners, a mine's capitalists); those present in the
// province keep their share, the rest is the home owners'.
function colonyRemit(game, c, p, gross, t) {
  let need = 0;
  for (const b of p.buildings) {
    const J = typeof jobsOf === 'function' ? jobsOf(b) : BUILDINGS[b.t].jobs;
    need += ((J.capitalists || 0) + (J.landowners || 0)) * b.level * (b.active == null ? 1 : b.active);
  }
  if (!(need > 0)) return;
  const here = clamp(((p.pops.capitalists || 0) + (p.pops.landowners || 0)) / need, 0, 1);
  const E = c.econ, R = E._colRemit || (E._colRemit = { capitalists: 0, landowners: 0 });
  for (const k of ['capitalists', 'landowners']) {
    const x = Math.max(0, gross[k] || 0) * (1 - here);
    if (!(x > 0)) continue;
    gross[k] -= x; R[k] += x; t.remit += x;
  }
}
// ... and is paid to the owners at home, in the provinces they live in (not the colonies), by their number.
function colonyRemitHome(game, provs) {
  for (const c of game.countries) {
    const E = c.econ, R = E && E._colRemit;
    if (!R) continue;
    delete E._colRemit;
    if (!c.alive) continue;
    const G = (c.colonies && c.colonies.gar) || {};
    for (const k of ['capitalists', 'landowners']) {
      let amt = R[k];
      if (!(amt > 0)) continue;
      let n = 0;
      const home = [];
      for (const p of provs) if (p.owner === c.id && !G[p.id] && (p.pops[k] || 0) >= 1) { home.push(p); n += p.pops[k]; }
      // No owners of that class at home: the other owning class takes it, else the capital's people do.
      const other = k === 'capitalists' ? 'landowners' : 'capitalists';
      if (!(n > 0)) {
        for (const p of provs) if (p.owner === c.id && !G[p.id] && (p.pops[other] || 0) >= 1) { home.push(p); n += p.pops[other]; }
        if (n > 0) { for (const p of home) p.gross[other] += amt * p.pops[other] / n; continue; }
        const cap = game.world.provinces[c.capital];
        if (cap && cap.owner === c.id && cap.gross) cap.gross[siteClassOf(cap)] += amt;
        continue;
      }
      for (const p of home) p.gross[k] += amt * p.pops[k] / n;
    }
  }
}

// The colonized of a colony who die: taken out of a class, and out of their peoples' shares of the province.
function killColonized(p, g, n, cls) {
  const has = p.pops[cls] || 0;
  n = Math.min(n, has * 0.5);
  if (!(n > 0)) return 0;
  const before = p.pop, folk = colonyFolk(p, g).share;
  p.pops[cls] = has - n;
  p.pop = Math.max(1, before - n);
  if (folk > 0 && p.cult) {
    for (const k of g.people || []) if (p.cult[k]) p.cult[k] = Math.max(0, (p.cult[k] * before - n * p.cult[k] / folk) / p.pop);
    p.cult = normShares(p.cult);
  }
  return n;
}

// The people's wrongs in a colony beyond the law: the share of them pushed off their land, and of them killed
// by the work in the last year (colonyWill).
function colonyWrongs(p, g) {
  const natives = Math.max(1, (p.pop || 0) * colonyFolk(p, g).share);
  return COLONY_PAY.WRONG.LAND * clamp((g.pushed || 0) / (natives + (g.pushed || 0)), 0, 1) + COLONY_PAY.WRONG.DEAD * clamp((g.deadY || 0) / natives, 0, 0.2);
}

// One month of a colony's economy: its labour's dead, its settlers, its company, its ledger.
function runColonies(game, c) {
  const C = c.colonies, P = game.world.provinces;
  if (!C || !C.gar) return;
  const keys = Object.keys(C.gar);
  if (!keys.length) return;
  const mine = c.id === game.player, quarter = game.month % (RHYTHM.YEAR / 4) === 0, yearEnd = game.month % RHYTHM.YEAR === RHYTHM.YEAR - 1;
  for (const k of keys) {
    const g = C.gar[k], p = P[+k];
    if (!p || p.owner !== c.id || !p.pops) continue;
    colonyChoices(game, c, p, g);
    const t = colonyTerms(game, c, p);
    // The hands who die of the work: forced, and bound.
    const hands = colonyHands(p, g), L = COLONY_PAY.LABOR;
    const deaths = hands * (t.forced * monthlyOf(L.forced.death) + t.bound * monthlyOf(L.bound.death));
    if (deaths > 0) {
      const died = killColonized(p, g, deaths, 'laborers');
      const df = deaths > 0 ? died * t.forced * L.forced.death / (t.forced * L.forced.death + t.bound * L.bound.death) : 0, db = died - df;
      const D = g.dead || (g.dead = { bound: 0, forced: 0 });
      D.forced += df; D.bound += db;
      g.deadY = (g.deadY || 0) * (1 - smooth(1 / RHYTHM.YEAR)) + died;
      g.yrDead = (g.yrDead || 0) + died;
      g.killed = (g.killed || 0) + died;
      if (game.stats) { game.stats.colonyLaborForced = (game.stats.colonyLaborForced || 0) + df; game.stats.colonyLaborBound = (game.stats.colonyLaborBound || 0) + db; }
    } else if (g.deadY) g.deadY *= 1 - smooth(1 / RHYTHM.YEAR);
    if (g.kind === 'settle') settleColony(game, c, p, g);
    // The year's land taken by settlers is told.
    if (yearEnd && g.yrPushed) {
      if (g.yrPushed >= (mine ? 200 : COLONY_PAY.SETTLE.NOTICE * 5)) logNews(game, `Settlers from ${c.name} took the land of ${fmtPopPlain(g.yrPushed)} of the ${peoplesOf(game, p)} in ${p.name} this year.`, mine ? 'info' : 'diplo', [c.id]);
      g.yrPushed = 0;
    }
    // The year's toll is told and recorded (the chronicle remembers it for their state).
    if (yearEnd && g.yrDead >= 100) {
      const people = peoplesOf(game, p), N = colonyStateOf(game, c, p, g), regime = L[t.key].name.toLowerCase();
      if (g.yrDead >= (mine ? 50 : COLONIZE.NOTICE)) logNews(game, `${fmtPopPlain(g.yrDead)} of the ${people} died this year in ${c.name}'s ${regime} in ${p.name}${g.co != null && firmById(game, g.co) ? `, on the works of ${firmById(game, g.co).name}` : ''}.`, mine ? 'bad' : 'war', [c.id]);
      chronicle(game, 'forcedLabor', N && N.alive ? [c.id, N.id] : [c.id], clamp(g.yrDead / Math.max(1, p.pop) * 20, 0.05, 1), { prov: p.id, dead: Math.round(g.yrDead), regime: t.key, firm: g.co != null ? g.co : undefined }, [p.id]);
      g.yrDead = 0;
    }
    if (g.co != null) runCharter(game, c, p, g, quarter);
    colonyLedger(game, c, p, g, t);
  }
  // A chartered company's list of colonies follows the colonies it still runs.
  for (const f of firmsOf(c)) if (f.charter) { f.charter = f.charter.filter(id => C.gar[id] && C.gar[id].co === f.id); if (!f.charter.length) delete f.charter; }
}

// What a colony yields and costs this month, followed over a few months (the card shows it):
// y the goods its works made (at market prices), own the owners' profit sent home, taken the hands' pay
// withheld, tax the taxes collected there, cost the garrison's supplies and pay, ship the voyage home.
function colonyLedger(game, c, p, g, t) {
  const E = c.econ, PC = E.prices;
  let y = 0;
  for (const b of p.buildings) for (const x in b.outQ || {}) y += b.outQ[x] * (PC[x] || GOODS[x].base);
  let ship = 0;
  for (const x in t.shipQ) ship += t.shipQ[x] * (PC[x] || GOODS[x].base);
  const now = { y, own: t.remit, taken: t.taken, ship, tax: Math.max(0, p._taxOwed || 0) * (typeof provReach === 'function' ? provReach(p) : 1), cost: colonyCost(c, g) };
  const L = g.led || (g.led = {}), k = smooth(COLONY_PAY.LEDGER);
  for (const x in now) L[x] = Math.round(L[x] == null ? now[x] : L[x] + (now[x] - L[x]) * k);
  if (game.stats) { game.stats.colonyYield = (game.stats.colonyYield || 0) + y; game.stats.colonyCost = (game.stats.colonyCost || 0) + now.cost; game.stats.colonyRemit = (game.stats.colonyRemit || 0) + t.remit; game.stats.colonyTaken = (game.stats.colonyTaken || 0) + t.taken; }
}

// A colony's garrison costs a month: its supplies beyond the army's own (garrisonUpkeep) and its soldiers' pay.
function colonyCost(c, g) {
  const E = c.econ, per = goodsCost(c, COLONIZE.SUPPLY) * (g.sea ? COLONIZE.UPKEEP.sea : COLONIZE.UPKEEP.land);
  return (g.men || 0) * (per + ((E.govWagePC && E.govWagePC.soldiers) || 0));
}

// The choices made for a colony when none is made yet, and the law's limits: a settler or an extraction colony,
// and its labour regime. The player's colonies start as extraction colonies with wage labour, changed from the
// card; AI governments choose by the land and their politics, and a chartered company by its interest.
function colonyChoices(game, c, p, g) {
  const mine = c.id === game.player;
  if (g.kind == null) g.kind = mine ? 'extract' : aiColonyKind(game, c, p, g);
  if (g.co != null) { g.labor = harshestLabor(c); return; }
  if (g.labor == null || !laborAllowed(c, g.labor) || (!mine && game.month % RHYTHM.YEAR === 0)) g.labor = mine ? colonyLabor(c, g) : aiColonyLabor(c);
}
// Settlers where the colony offers a farmer more land than the home country does (its land per peasant against
// the most crowded home province's), unless the law lets the government work the people there and the land is
// not much better; extraction elsewhere.
function aiColonyKind(game, c, p, g) {
  const room = peasantLandCap(p, c) / Math.max(1, p.pops.peasants || 1);
  const better = room * homeCrowding(game, c, true).k;
  return better > (harshestLabor(c) !== 'wages' ? 2 : 1.2) ? 'settle' : 'extract';
}
// A government that answers to no one, or leans authoritarian, takes the harshest labour the law allows; a free one
// that leans to the market binds the hands where the law lets it, and otherwise pays them.
function aiColonyLabor(c) {
  const hard = GOVS[c.gov].elections !== 'free' || ((c.ideo && c.ideo.auth) || 0) > 0.3;
  if (hard) return harshestLabor(c);
  return laborAllowed(c, 'bound') && ((c.ideo && c.ideo.econ) || 0) > 0.2 ? 'bound' : 'wages';
}

// The most crowded home province (not a colony): its peasants against the land that would feed them (k). With own,
// only provinces where the nation's own people are at least SETTLE.OWN of the people (where its settlers come from).
function homeCrowding(game, c, own) {
  const G = (c.colonies && c.colonies.gar) || {};
  let best = null, bk = 0;
  for (const q of (c._provs && c._provs.length ? c._provs : provincesOf(game, c.id))) {
    if (q.owner !== c.id || G[q.id] || !q.pops || (q.pops.peasants || 0) < 5000) continue;
    if (own && ((q.cult && q.cult[c.culture]) || 0) < COLONY_PAY.SETTLE.OWN) continue;
    const k = q.pops.peasants / peasantLandCap(q, c);
    if (k > bk) { bk = k; best = q; }
  }
  return { p: best, k: bk };
}

// A month of settlers: the home country's land-hungry peasants come, pay their passage, take land, and push the
// people there off it. They are the nation's own people (its culture), and bring the faith of the province they left.
function settleColony(game, c, p, g) {
  const S = COLONY_PAY.SETTLE;
  if (c.culture == null) return;
  const src = homeCrowding(game, c, true), q = src.p;
  if (!q) return;
  const own = (q.pops.peasants || 0) * ((q.cult && q.cult[c.culture]) || 0);
  const push = clamp((src.k - S.CROWD) / (1 - S.CROWD), 0, 1);
  let n = Math.min((p.pop || 0) * S.RATE * (S.MIN + (1 - S.MIN) * push), (q.pops.peasants || 0) * S.SOURCE, own);
  if (!(n >= 1)) return;
  // The first of them wait at home for a passage until there are enough to make a settlement of their own
  // (FIRST of the colony's people), and sail together.
  if ((p.cult && p.cult[c.culture] || 0) < S.FIRST) {
    g.waiting = (g.waiting || 0) + n;
    if (g.waiting < (p.pop || 0) * S.FIRST) return;
    n = Math.min(g.waiting, (q.pops.peasants || 0) * S.SOURCE * S.FIRST_MONTHS, own);
    g.waiting = 0;
  } else if (g.waiting) g.waiting = 0;
  // They leave with their savings, less the passage; some die on the way (as migrants do: peoples.js).
  const M = MIGRATION, d = g.sea ? colonySeaWay(game, c, p, g) : 1;
  const loss = Math.min(M.MAX, (M.HOME + (g.sea ? M.SEA : 0)) * (1 + M.DIST * Math.max(0, d - 1)));
  const w = q.wealth ? q.wealth.peasants || 0 : 0;
  // They are the nation's own people: the province they left keeps its others.
  const qb = q.pop;
  q.pops.peasants -= n; q.pop -= n;
  if (q.cult && q.pop > 0) {
    let T = 0;
    for (const k in q.cult) T += q.cult[k];
    if (T > 0) { for (const k in q.cult) q.cult[k] = q.cult[k] / T * qb / q.pop; q.cult[c.culture] = Math.max(0, (q.cult[c.culture] || 0) - n / q.pop); q.cult = normShares(q.cult); }
  }
  const dead = n * loss, arrive = n - dead;
  const carry = w * (1 - (g.sea ? M.SPEND * 2 : M.SPEND));
  arriveWith(p, 'peasants', arrive, carry);
  // Their passage is paid to the ships and the road: what they spent stays in the market (the province they left
  // keeps what the dead carried).
  if (q.wealth && q.pops.peasants > 1) q.wealth.peasants = w + w * dead / q.pops.peasants;
  const before = p.pop;
  p.pop += arrive;
  if (p.cult) { for (const k in p.cult) p.cult[k] = p.cult[k] * before / p.pop; p.cult[c.culture] = (p.cult[c.culture] || 0) + arrive / p.pop; p.cult = normShares(p.cult); }
  // Their faith is the faith of the province they left (the province keeps its mix: they carry it).
  if (p.rel && q.rel) { for (const k in p.rel) p.rel[k] = p.rel[k] * before / p.pop; for (const k in q.rel) p.rel[k] = (p.rel[k] || 0) + q.rel[k] * arrive / p.pop; p.rel = normShares(p.rel); }
  g.settlers = (g.settlers || 0) + arrive;
  if (game.stats) { game.stats.colonySettlers = (game.stats.colonySettlers || 0) + arrive; game.stats.colonySettlerDead = (game.stats.colonySettlerDead || 0) + dead; }
  // The land they are given is the people's: the native families on it are pushed off, to their own land next
  // door if any is left, else into the colony's landless laborers.
  const used = clamp((p.pops.peasants || 0) / peasantLandCap(p, c), 0.25, 1);
  const folk = colonyFolk(p, g);
  const natPeas = (p.pops.peasants || 0) * folk.share;
  const pushed = Math.min(arrive * S.DISPLACE * used * folk.share, natPeas * S.PUSH_MAX);
  if (!(pushed >= 1)) return;
  const fled = fleeColony(game, c, p, g, pushed);
  const left = Math.max(0, pushed - fled);
  if (left > 0) { const x = Math.min(left, p.pops.peasants || 0); p.pops.peasants -= x; p.pops.laborers = (p.pops.laborers || 0) + x; }
  g.pushed = (g.pushed || 0) + pushed;
  g.yrPushed = (g.yrPushed || 0) + pushed;
  if (game.stats) game.stats.colonyPushed = (game.stats.colonyPushed || 0) + pushed;
}

// ------------------------------------------------------------------ chartered companies

// The capital a company needs to take a colony: years of its garrison's cost, and works to lay out.
function charterCapital(game, c, p, g) {
  const K = COLONY_PAY.CHARTER;
  return yearlyOf(colonyCost(c, g)) * K.CAPITAL_YEARS + constructionCost(c, 'plantation') * K.WORKS;
}
// The cash a company keeps for the colonies it runs: the capital each needs, as its shareholders subscribed it.
// Only what it holds beyond this is paid out to its owners (firms.js, firmMonthMoney): a new company has no
// profit yet, and would otherwise hand its capital straight back and lose its charter within the year.
function charterKeep(game, c, f) {
  const G = f && f.charter && f.charter.length && c.colonies && c.colonies.gar;
  if (!G) return 0;
  let k = 0;
  for (const id of f.charter) {
    const g = G[id], p = game.world.provinces[id];
    if (g && g.co === f.id && p) k += charterCapital(game, c, p, g);
  }
  return k;
}
// Why the nation cannot give this colony to a company now, or null.
function charterBlocked(game, c, p, g) {
  if (!g) return 'Not a colony.';
  if (g.co != null) return 'A company already runs it.';
  if (typeof privateOwnersAllowed === 'function' && (!privateOwnersAllowed(c) || !ownersAllowed(c))) return 'Our economic system allows no private companies.';
  if (g.rising) return 'No company will take a colony in revolt.';
  const firm = charterFirm(game, c, p, g);
  if (!firm) return `No company can raise the ${fmtMoney(charterCapital(game, c, p, g) / 1e6)} it needs, and investors at home have too little to found one.`;
  return null;
}
// The firm that would take a colony: the land or mining firm with the cash for it, else a new company the
// investors at home would subscribe (null if there is room for neither).
function charterFirm(game, c, p, g) {
  const need = charterCapital(game, c, p, g);
  const F = firmsOf(c).filter(f => (f.sector === 'Agriculture' || f.sector === 'Extraction') && (f.cash || 0) >= need && !f.gone);
  if (F.length) return F.sort((a, b) => b.cash - a.cash)[0];
  if (firmsOf(c).length < maxFirms(game) + 1 && (c.econ.investPool || 0) >= need) return 'new';
  return null;
}

// Give a colony to a company: an existing firm, or one founded with the home investors' money.
function grantCharter(game, c, p, g) {
  const why = charterBlocked(game, c, p, g);
  if (why) return { ok: false, msg: why };
  let f = charterFirm(game, c, p, g);
  const need = charterCapital(game, c, p, g);
  if (f === 'new') {
    ensureFirms(game);
    const rng = firmRng(game), E = c.econ;
    const line = colonyBestLine(game, c, p) || 'plantation';
    const estate = BUILDINGS[line].kind === 'Agriculture';
    const ch = makeTycoon(game, c, { estate });
    const taken = new Set(firmsOf(c).map(x => x.name));
    let name = `the ${p.name} Company`;
    if (taken.has(name)) name = `the ${c.adj || c.name} ${p.name} Company`;
    f = { id: game.biz.next++, name, founded: game.month, seat: p.id, sector: BUILDINGS[line].kind, core: line, color: firmColorFor(c, rng),
      ch, profit: 0, profitY: 0, jobs: 0, levels: 0, hist: [], cash: need, debt: 0, distress: 0 };
    E.investPool -= need;
    (c.firms = c.firms || []).push(f);
    game.biz.rs = rng.getState();
    firmLog(game, c, f, `${ch.name} founds ${f.name} with ${fmtMoney(need / 1e6)} subscribed by investors, to run ${p.name}.`, c.id === game.player);
  } else firmLog(game, c, f, `${f.name} is given ${p.name} to run.`, c.id === game.player);
  g.co = f.id; g.coFrom = game.month; g.coLate = 0;
  (f.charter = f.charter || []).includes(p.id) || f.charter.push(p.id);
  g.labor = harshestLabor(c);
  if (game.stats) game.stats.colonyCharters = (game.stats.colonyCharters || 0) + 1;
  const text = `${c.name} gives ${p.name} to ${f.name} to run at its own cost and profit. Its labour will be ${COLONY_PAY.LABOR[g.labor].name.toLowerCase()}.`;
  logNews(game, text, c.id === game.player ? 'info' : 'econ', [c.id]);
  return { ok: true, msg: text };
}

// Take a colony back from its company: the state pays its garrison again; the works the company built stay its own.
function revokeCharter(game, c, p, g, why) {
  const f = g.co != null ? firmById(game, g.co) : null;
  g.co = null; g.coLate = 0;
  if (f && f.charter) { f.charter = f.charter.filter(id => id !== p.id); if (!f.charter.length) delete f.charter; }
  if (game.stats) game.stats.colonyChartersRevoked = (game.stats.colonyChartersRevoked || 0) + 1;
  if (f && c.leader && typeof rememberDeed === 'function') rememberDeed(game, f.ch, 'charterRevoked', c.leader, COLONY_PAY.CHARTER.GRUDGE);
  const text = `${c.name} takes ${p.name} back from ${f ? f.name : 'its company'}${why ? ': ' + why : ''}.`;
  logNews(game, text, c.id === game.player ? 'info' : 'gov', [c.id]);
  if (f) firmLog(game, c, f, `${f.name} loses its charter for ${p.name}.`, false);
  return { ok: true, msg: text };
}

// The best line a colony's land and ground offer (a farm, plantation, ranch, mine, well or forest): the one that
// would earn its owners most where there is room for it.
function colonyBestLine(game, c, p) {
  let best = null, bs = -Infinity;
  for (const t of BUILDING_KEYS) {
    const def = BUILDINGS[t];
    if (!def.res || (def.kind !== 'Agriculture' && def.kind !== 'Extraction')) continue;
    const pend = c.econ.projects.filter(pr => pr.prov === p.id && BUILDINGS[pr.t].res === def.res).length;
    if (resourceFree(p, def.res) - pend <= 0) continue;
    const o = prospectOf(c, t, p, 0);
    if (o.ownRoi > bs) { bs = o.ownRoi; best = o; }
  }
  return best ? best.t : null;
}

// A company's month in its colony: it pays the treasury for the garrison, builds works with its cash, and loses
// the colony when it cannot pay, or when a free government's press reports the dead.
function runCharter(game, c, p, g, quarter) {
  const f = firmById(game, g.co), K = COLONY_PAY.CHARTER, mine = c.id === game.player;
  if (!f || f.gone || firmNation(game, f) !== c) { revokeCharter(game, c, p, g, 'the company is gone'); return; }
  if (typeof privateOwnersAllowed === 'function' && (!privateOwnersAllowed(c) || !ownersAllowed(c))) { revokeCharter(game, c, p, g, 'the state now runs every enterprise'); return; }
  (f.charter = f.charter || []).includes(p.id) || f.charter.push(p.id);
  // The garrison's supplies and pay, paid to the treasury (which buys the supplies and pays the men).
  const cost = colonyCost(c, g), paid = Math.max(0, Math.min(cost, f.cash));
  f.cash -= paid; g.coPaid = (g.coPaid || 0) + paid;
  if (paid > 0) { const pl = (c.econ && c.econ.pl) || 1; if (typeof adjustTreasury === 'function') adjustTreasury(game, c, paid / 1e6 * pl, { skipDebtSync: true }); else c.treasury += paid / 1e6 * pl; }
  if (!quarter) return;
  g.coLate = paid < cost * 0.999 ? (g.coLate || 0) + 1 : 0;
  if (g.coLate >= K.FAIL_Q) { revokeCharter(game, c, p, g, `${f.name} can no longer pay for its garrison`); if (mine) toastPlayer(game, `${p.name} is ours to run again: ${f.name} could not pay for it.`, 'warn'); return; }
  // The dead: a free government, with a press that reports them, takes the colony back from a company whose works
  // kill more than ATROCITY of the people in a year. The player decides for themselves, told by the news.
  const natives = Math.max(1, (p.pop || 0) * colonyFolk(p, g).share);
  if ((g.deadY || 0) / natives >= K.ATROCITY && GOVS[c.gov].elections === 'free') {
    if (!mine) { revokeCharter(game, c, p, g, `the papers report ${fmtPopPlain(g.deadY)} dead on its works in a year`); g.labor = laborAllowed(c, 'bound') ? 'bound' : 'wages'; return; }
    if (!g.coWarned || game.month - g.coWarned >= RHYTHM.YEAR) {
      g.coWarned = game.month;
      notify(game, `The dead of ${p.name}`, `The papers report that ${fmtPopPlain(g.deadY)} of the ${peoplesOf(game, p)} died on the works of ${f.name} in ${p.name} this past year, under ${COLONY_PAY.LABOR[colonyLabor(c, g)].name.toLowerCase()}. We can take the colony back from the company on its card.`, { prov: p.id });
    }
  }
  // Works: the line that pays its owners best, with its own cash, now and then.
  const striking = typeof firmStriking === 'function' && firmStriking(game, f);
  for (let i = 0; i < K.BUILD_Q && !striking; i++) {
    const t = colonyBestLine(game, c, p);
    if (!t) break;
    const o = prospectOf(c, t, p, 0);
    if (o.ownRoi < K.ROI || f.cash < o.cost + cost * 3) break;
    f.cash -= o.cost;
    c.econ.projects.push(o.m ? { t, prov: p.id, cost: o.cost, done: game.month + ECON.BUILD_MONTHS, funder: 'private', firm: f.id, m: o.m } : { t, prov: p.id, cost: o.cost, done: game.month + ECON.BUILD_MONTHS, funder: 'private', firm: f.id });
    f.built = (f.built || 0) + 1;
  }
}

// AI governments give a colony to a company now and then (one across the sea most often), where the economy allows private
// companies and the investors can raise one.
function aiCharter(game, c) {
  const C = c.colonies;
  if (!C || !C.gar || c.id === game.player) return;
  const model = typeof econModelOf === 'function' ? econModelOf(c).id : '';
  if (!['laissezFaire', 'agrarian', 'interventionist', 'corporatist'].includes(model)) return;
  for (const k of Object.keys(C.gar)) {
    const g = C.gar[k], p = game.world.provinces[+k];
    if (!p || p.owner !== c.id || g.co != null || g.rising) continue;
    if (!game.rng.chance(monthlyOf(COLONY_PAY.CHARTER.AI_YEARLY[g.sea ? 'sea' : 'land']))) continue;
    if (!charterBlocked(game, c, p, g)) grantCharter(game, c, p, g);
  }
}

// The player's command on a colony's card: settlers or extraction, the labour regime, a charter given or taken back.
function colonyPolicy(game, provId, what, value) {
  const c = game.countries[game.player], p = game.world.provinces[+provId];
  const g = c && p && p.owner === c.id ? colonyOf(game, p) : null;
  if (!g) return { ok: false, msg: 'Not a colony of ours.' };
  if (what === 'kind') {
    if (value !== 'settle' && value !== 'extract') return { ok: false, msg: 'Unknown choice.' };
    g.kind = value;
    return { ok: true, msg: value === 'settle' ? `${p.name} is opened to settlers: our land-hungry peasants will take land there.` : `${p.name} is held for what it yields: no settlers are sent.` };
  }
  if (what === 'labor') {
    if (!COLONY_PAY.LABOR[value]) return { ok: false, msg: 'Unknown labour regime.' };
    if (g.co != null) return { ok: false, msg: 'The company that runs it sets its labour.' };
    if (!laborAllowed(c, value)) return { ok: false, msg: `Our citizenship law does not allow ${COLONY_PAY.LABOR[value].name.toLowerCase()}.` };
    g.labor = value;
    return { ok: true, msg: `${COLONY_PAY.LABOR[value].name} in ${p.name}.` };
  }
  if (what === 'charter') return grantCharter(game, c, p, g);
  if (what === 'revoke') { if (g.co == null) return { ok: false, msg: 'No company runs it.' }; return revokeCharter(game, c, p, g, null); }
  return { ok: false, msg: 'Unknown command.' };
}
