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
  SUPPLY: { grain: 0.02, cloth: 0.003, arms: 0.006, fuel: 0.002 },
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
  WILL: [0.6, 1.6],      // the warriors who turn out, against the share expected (not known until the landing)
  // After the claim: the resistance grows from the people's grievance and hunger, and fades as the years pass.
  RESIST: { BASE: 0.25, FADE: 10 * RHYTHM.YEAR, FLOOR: 0.15, SPIRIT: 0.02 }, // FADE in months; SPIRIT: recovery a month, × grievance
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
  const arms = c.econ ? c.econ.armsRatio : 1;
  const tech = c.econ ? c.econ.tech : c.tech;
  return (0.6 + 0.4 * Math.sqrt(Math.max(0, tech || 0))) * (0.55 + 0.45 * Math.min(1.2, arms == null ? 1 : arms));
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
    if (q.owner !== c.id || !(q.port > 0)) continue;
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
  const warriors = nativeWarriors(p, c), w = soldierWeight(c);
  const arms = nativeArms(game, p), match = warriors * arms / Math.max(0.05, w);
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
  for (const c of game.countries) if (c.colonies && ((c.colonies.exp || []).length || Object.keys(c.colonies.gar || {}).length)) { any = true; break; }
  const open = hasUnclaimedLand(game);
  if (!any && !open) return;
  for (const c of game.countries) {
    if (!c.colonies) continue;
    if (!c.alive) { c.colonies = null; continue; }
    fitToArmy(c);
    runExpeditions(game, c);
    runGarrisons(game, c);
  }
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
      // How many take up arms is not known until the expedition lands: the people's will to fight.
      e.warriors = e.w0 = nativeWarriors(p, c) * game.rng.range(K.WILL[0], K.WILL[1]);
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
  if (o && o.id === c.id) { const C = coloniesOf(c); if (!C.gar[p.id]) C.gar[p.id] = { men: e.men, m: game.month, people: Object.keys(p.cult || {}).map(Number).filter(k => k !== c.culture), spirit: 0.5, killed: e.killed + e.civilians, lost: e.lost }; return false; }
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
  transferProvince(game, p.id, c.id);
  coloniesOf(c).gar[p.id] = { men: e.men, m: game.month, people: cultures, spirit: clamp(1 - e.killed / Math.max(1, e.warriors + e.killed), 0.2, 1), killed: e.killed + e.civilians, lost: e.lost };
  const dead = e.killed + e.civilians;
  const toll = dead >= 50 ? ` ${fmtPopPlain(dead)} of them were killed in the taking of it${e.civilians > e.killed ? ', most of them in villages that never took up arms' : ''}.` : '';
  logNews(game, `${c.name} raises its flag over ${p.name}. Its ${fmtPopPlain(p.pop)} ${people} are now its subjects.${toll}`, mine ? 'good' : 'diplo', [c.id]);
  chronicle(game, 'colonized', [c.id], clamp(dead / Math.max(1, p.pop + dead) * 10 + 0.1, 0.1, 1), { prov: p.id, soldiers: Math.round(e.lost), killed: Math.round(e.killed), civilians: Math.round(e.civilians), people: cultures }, [p.id]);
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

// The resistance a claimed province's people can put up now: its warriors, weighed by their spirit, their
// grievance and hunger, fading as the years pass.
function resistanceOf(game, c, p, g) {
  const R = COLONIZE.RESIST;
  const age = game.month - g.m;
  const will = clamp((R.BASE + (p.grievance || 0) + (p.hunger || 0) * 2) * g.spirit * Math.max(R.FLOOR, 1 - age / R.FADE), 0, 1.5);
  let share = 0;
  for (const k of g.people || []) share += (p.cult && p.cult[k]) || 0;
  return (p.pop || 0) * share * COLONIZE.WARRIORS * will;
}

function runGarrisons(game, c) {
  const K = COLONIZE, C = coloniesOf(c), P = game.world.provinces, mine = c.id === game.player;
  const w = soldierWeight(c);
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
    // The resistance: raids on the garrison, and reprisals on the villages.
    const arms = nativeArms(game, p), resist = resistanceOf(game, c, p, g) * arms, force = Math.max(1, g.men * w);
    if (resist > force * 0.05) {
      const odds = force / Math.max(1, resist);
      const lost = Math.min(g.men * 0.2, g.men * K.RAID * clamp(1 / odds, 0, 4));
      const killed = resist / arms * K.REPRISAL * clamp(odds, 0, 2);
      g.men -= lost; g.lost += lost; soldiersDie(game, c, lost);
      const dead = killPeople(p, killed * (1 + K.CIVILIANS));
      countKilled(game, dead, true);
      g.killed += dead;
      g.spirit = clamp(g.spirit - 0.02 * clamp(odds, 0, 4) / 4, 0.1, 1);
      g._month = (g._month || 0) + dead;
    }
    g.spirit = Math.min(1, g.spirit + K.RESIST.SPIRIT * (p.grievance || 0));
    // A garrison with no men left holds nothing.
    if (g.men < 1) { delete C.gar[k]; continue; }
    // A season's toll makes the news.
    if (game.month % (RHYTHM.YEAR / 4) === 2 && g._month) {
      if (g._month >= (mine ? 200 : K.NOTICE * 5)) logNews(game, `${c.name}'s soldiers in ${p.name} burned villages in reprisal for raids: ${fmtPopPlain(g._month)} of the ${peoplesOf(game, p)} killed this season.`, mine ? 'bad' : 'war', [c.id]);
      g._month = 0;
    }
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
  if (g.men < 1) delete C.gar[pid];
  return { ok: true, msg: `${fmtPopPlain(n)} soldiers leave ${p.name} for home.` };
}

// AI governments claim land by the same rules: when they are at peace and can pay, the land is worth it,
// and their politics favour it (the military's standing; an authoritarian government asks no one). Once a
// claim is quiet they bring home the men the garrison no longer needs.
function aiColonize(game, c) {
  const C = c.colonies;
  // Trim quiet garrisons to what they need.
  if (C && C.gar) for (const k of Object.keys(C.gar)) {
    const g = C.gar[k], p = game.world.provinces[+k];
    if (!p || p.owner !== c.id) continue;
    const need = resistanceOf(game, c, p, g) * nativeArms(game, p) / Math.max(0.05, soldierWeight(c)) * 1.5;
    const hold = (p.pop || 0) * nativeShare(p, c) * COLONIZE.HOLD * 0.5;
    const keep = Math.max(need, hold, 100);
    if (g.men > keep * 1.5 && game.month - g.m > RHYTHM.YEAR) recallGarrison(game, c, +k, 1 - keep / g.men);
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
