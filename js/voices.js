'use strict';
// The people's lives, read from the simulation (the people screen, js/ui-peoplescreen.js).
//
// The owner asked for a screen that makes the population feel alive, "not just numbers": what is
// happening in the country and what people want. Nothing here is invented flavour. Every line is a
// quantity the simulation already keeps, told in words: what a class earns and what it buys good by good
// (the same baskets, fulfilment and prices economy.js uses), who is out of work and where, who lives in
// slums and pays the rent, who goes hungry, who set out on the roads this season, what the laws give the
// old, the sick and the children, and what the movements demand. A desire is a basket a class cannot
// fill, a job it cannot find, a home or land it lacks, or a law its movement asks for.
//
// Read-only: it changes nothing and draws no random numbers, so the game plays the same with it or
// without it. It reads any nation the same way (the player's own on the screen).

const VOICE_ONE = {
  peasants: 'peasant', laborers: 'laborer', workers: 'worker', soldiers: 'soldier', clerks: 'clerk',
  officials: 'official', clergy: 'priest', capitalists: 'capitalist', landowners: 'landowner',
};
// The classes each movement draws on (their weights in MOVEMENTS[k].support, movements.js).
const VOICE_MOVEMENT_CLASSES = {
  labor: ['workers', 'laborers'], agrarian: ['peasants'], liberal: ['clerks', 'capitalists'],
  nationalist: ['soldiers', 'officials'], clerical: ['clergy'], monarchist: ['landowners'],
};
const VOICE = {
  JOBLESS: 0.04,    // a class with more of its people out of work than this wants work
  SLUM: 0.06,       // a town class with more of its people in slums than this wants homes
  SHORT: 0.9,       // a basket filled less than this is a want
  LAND: 0.85,       // the countryside is full when the peasants are this share of what the land can carry
};

function voiceMoney(v) { const d = Math.round(v * 1000); return d < 0 ? '−$' + (-d).toLocaleString('en-US') : '$' + d.toLocaleString('en-US'); }
function voiceN(n) { return n >= 1e6 ? (n / 1e6).toFixed(1) + ' million' : n >= 1e4 ? Math.round(n / 1e3) + ' thousand' : (n >= 100 ? Math.round(n / 10) * 10 : Math.round(n)).toLocaleString('en-US'); }
function voiceA(w) { return (/^[aeiou]/i.test(w) ? 'an ' : 'a ') + w; }
function voicePct(v) { return Math.round(v * 100) + '%'; }

// One class's life across the nation: how many, what they take home and buy, what they lack, where they
// live. Sums each province's own numbers (p.pops, p.inc, p.plan, p.wealth, p.jobs, p.slum, p.rentExcess).
function classLife(game, c, t) {
  const E = c.econ;
  if (!E || !E.prices || !E.vec) return null;
  const provs = game.world.provinces.filter(p => p.owner === c.id && p.pops && (p.pops[t] || 0) >= 1);
  const F = E.fulfill || {}, P = E.prices;
  let N = 0, inc = 0, wealth = 0, jobless = 0, slum = 0, rent = 0, tenants = 0, fb = 0, fe = 0, lux = 0, fin = 0, planned = 0;
  const buy = {}, want = {};
  for (const g of GOOD_KEYS) { buy[g] = 0; want[g] = 0; }
  const where = [];
  for (const p of provs) {
    const n = p.pops[t];
    N += n;
    inc += (p.inc ? p.inc[t] || 0 : 0) * n;
    wealth += (p.wealth ? p.wealth[t] || 0 : 0) * n;
    const idle = typeof joblessOf === 'function' ? joblessOf(p, t) : 0;
    jobless += idle;
    if (typeof TENANTS !== 'undefined' && TENANTS[t]) { slum += (p.slum || 0) * n; rent += (p.rentExcess || 0) * TENANTS[t] * n; tenants += n; }
    const pl = p.plan && p.plan[t];
    if (pl) {
      planned += n; fb += pl.fb * n; fe += pl.fe * n; lux += pl.luxM * n; fin += (pl.finM || 0) * n;
      for (const g of GOOD_KEYS) {
        const q = pl.fb * E.vec.basic[g] + pl.fe * E.vec.everyday[g] + pl.luxM * E.vec.luxury[g] + (pl.finM || 0) * E.vec.finery[g];
        const full = E.vec.basic[g] + E.vec.everyday[g];
        want[g] += full * n;
        buy[g] += q * (F[g] == null ? 1 : F[g]) * n;
      }
    }
    where.push({ p, n, idle });
  }
  if (N < 1) return null;
  where.sort((a, b) => b.n - a.n);
  const T = POP_TYPES[t];
  // Per head, a month: what is bought of each good and what it costs.
  const goods = GOOD_KEYS.map(g => ({ key: g, name: GOODS[g].name, q: buy[g] / N, full: want[g] / N, cost: buy[g] / N * P[g], ratio: P[g] / GOODS[g].base, met: F[g] == null ? 1 : F[g] }))
    .filter(x => x.cost > 1e-6 || x.full > 1e-9);
  const spend = goods.reduce((s, x) => s + x.cost, 0);
  return {
    t, name: T.name, one: VOICE_ONE[t] || T.name.toLowerCase(), strata: T.strata, desc: T.desc,
    N, share: c.pop > 0 ? N / c.pop : 0,
    inc: inc / N, wealth: wealth / N, spend, saved: inc / N - spend,
    sol: E.solType ? E.solType[t] || 0 : 0, expect: SOL_EXPECT[T.strata],
    jobless, joblessRate: t === 'peasants' ? 0 : jobless / N,
    slum: tenants > 0 ? slum / tenants : 0, rent: tenants > 0 ? rent / tenants : 0, tenant: tenants > 0,
    tiers: planned > 0 ? { basic: fb / planned, everyday: fe / planned, luxury: lux / planned, finery: fin / planned } : null,
    goods, where: where.slice(0, 3),
    health: typeof healthCareOf === 'function' ? healthCareOf(c, t) : null,
  };
}

// Which of a class's needs go unmet, the most pressing first. Each is a real gap: a basket not filled
// (and the good that fails it, by price or by the shops running short), jobs, homes, land, care, a law.
function classWants(game, c, L) {
  if (!L) return [];
  const out = [], E = c.econ, t = L.t;
  const add = (key, w, text, why) => out.push({ key, w, text, why });
  if (L.joblessRate > VOICE.JOBLESS) {
    const worst = L.where.filter(x => x.idle > 0).sort((a, b) => b.idle - a.idle)[0];
    add('work', L.joblessRate * 6, 'Work', `${voiceN(L.jobless)} ${L.name.toLowerCase()} are out of work (${voicePct(L.joblessRate)})${worst ? `, ${voiceN(worst.idle)} of them in ${worst.p.name}` : ''}.`);
  }
  // The dearest or scarcest good in a basket the class cannot fill.
  const culprit = tier => {
    const ks = new Set();
    for (const gr of NEEDS[tier]) for (const g of gr.goods) ks.add(g);
    return L.goods.filter(x => ks.has(x.key)).sort((a, b) => (b.ratio - b.met) - (a.ratio - a.met))[0];
  };
  if (L.tiers && L.tiers.basic < 0.97) {
    const g = culprit('basic');
    const peasants = t === 'peasants';
    add('food', (1 - L.tiers.basic) * 4, peasants ? 'Enough to eat and wear' : 'Bread on the table',
      `They can pay for ${voicePct(L.tiers.basic)} of their basic needs${g ? `; ${g.name.toLowerCase()} costs ${voicePct(g.ratio)} of its usual price${g.met < 0.95 ? ` and the shops meet ${voicePct(g.met)} of demand` : ''}` : ''}.${peasants ? ` Their whole income is what their plots grow, worth ${voiceMoney(L.inc)} a head a month at today's grain price.` : ''}`);
  } else if (L.tiers && L.tiers.everyday < VOICE.SHORT) {
    // Everyday goods: furniture, appliances, more food and clothes, fuel.
    const ks = new Set(); for (const gr of NEEDS.everyday) for (const g of gr.goods) ks.add(g);
    const lack = L.goods.filter(x => ks.has(x.key) && NEEDS.everyday.some(gr => gr.goods[0] === x.key)).sort((a, b) => b.ratio * GOODS[b.key].base - a.ratio * GOODS[a.key].base);
    const names = lack.slice(0, 2).map(x => x.name.toLowerCase());
    add('everyday', (1 - L.tiers.everyday) * 2.5, names.length ? `${voiceCap(names.join(' and '))} for the home` : 'Everyday comforts',
      `Their pay stretches to ${voicePct(L.tiers.everyday)} of the everyday goods they would buy${lack[0] ? `: ${lack[0].name.toLowerCase()} at ${voicePct(lack[0].ratio)} of the usual price${lack[0].met < 0.95 ? `, and only ${voicePct(lack[0].met)} of demand met` : ''}` : ''}.`);
  } else if (L.tiers && L.strata !== 'lower' && L.tiers.luxury < 0.3) {
    add('luxury', 0.6, 'Finer things', `Everyday needs are met, but ${L.name.toLowerCase()} can afford little beyond them (luxuries cost ${voicePct(E.prices.luxuries / GOODS.luxuries.base)} of the usual price).`);
  }
  // Power in the home (wave 2 brief 12): light on the mains once the nation can make power, and power that stays on.
  if (E && typeof hasTech === 'function' && hasTech(c, 'electrification') && L.tiers && L.tiers.luxury > 0.05) {
    const wired = E.homeWired || 0, f = E.fulfill && E.fulfill.power != null ? E.fulfill.power : 1;
    if (wired > 0.02 && f < 0.9) {
      const B = E._powBy, load = B ? B.homes + B.works + B.trams + B.rail : 0;
      add('power', (1 - f) * 1.5, 'Power that stays on', `The power stations meet only ${voicePct(f)} of the load, so homes, trams and works go dark by turns${B && load > 0 ? ` (homes draw ${voicePct(B.homes / load)} of it, works ${voicePct(B.works / load)}, trams ${voicePct(B.trams / load)}, electric railways ${voicePct(B.rail / load)})` : ''}.`);
    } else if (wired < 0.9) {
      const waiting = (E.powWant || 0) > 0 && !((E.powCap || 0) > ((E.D && E.D.power) || 0) * 1.02);
      add('light', (1 - wired) * 0.5 * Math.min(1, L.tiers.luxury), 'Electric light at home', `${voicePct(wired)} of the homes are on the mains${waiting ? '; the rest wait until the power stations have power to spare for them' : '; the rest are being wired street by street'}. Until then they light their rooms with lamp oil.`);
    }
  }
  // Shortages on the shelves even for those who can pay (power has its own want above).
  const empty = L.goods.filter(x => x.met < 0.85 && x.full > 0 && x.key !== 'power').sort((a, b) => a.met - b.met)[0];
  if (empty && !out.some(o => o.why.includes(empty.name.toLowerCase()))) add('shortage', (1 - empty.met) * 0.8, `${empty.name} in the shops`, `Only ${voicePct(empty.met)} of what the country wants of ${empty.name.toLowerCase()} is on sale; the rest go without.`);
  if (L.tenant && L.slum > VOICE.SLUM) {
    const crowded = L.where.filter(x => (x.p.slum || 0) > 0.02).sort((a, b) => (b.p.slum || 0) - (a.p.slum || 0))[0];
    add('home', L.slum * 4, 'A decent home', `${voicePct(L.slum)} of them live in slums${crowded ? ` (worst in ${crowded.p.name}, ${(crowded.p.occupancy || 1).toFixed(2)} households to a home)` : ''}; rent above the usual takes ${voicePct(L.rent)} of their pay.`);
  }
  if (t === 'peasants' && typeof peasantLandCap === 'function') {
    let cap0 = 0, n = 0;
    for (const x of L.where) { const k = peasantLandCap(x.p, c); if (Number.isFinite(k) && k > 0) { cap0 += k; n += x.n; } }
    if (cap0 > 0 && n / cap0 > VOICE.LAND) add('land', n / cap0 - VOICE.LAND + 0.2, 'Land of their own', `Where most of them live the peasants already number ${voicePct(n / cap0)} of what the land can feed; sons inherit smaller plots, or leave for the towns.`);
  }
  if (L.health != null && L.health < 0.2 && healthCare(c) > 0.1) {
    add('care', 0.5, 'A doctor', `Under ${LAW_CATS.healthcare.opts[c.laws.healthcare || 'insurance'].name.toLowerCase()} little of the doctors' time the health budget buys reaches them, and they cannot pay a doctor themselves.`);
  }
  // The law their movement demands, if it speaks for this class and has a following.
  for (const k in VOICE_MOVEMENT_CLASSES) {
    if (!VOICE_MOVEMENT_CLASSES[k].includes(t) || typeof MOVEMENTS === 'undefined' || !MOVEMENTS[k]) continue;
    const m = c.movements && c.movements[k], D = MOVEMENTS[k].demand;
    if (!m || m.support < 3 || !D || (D.met && D.met(c))) continue;
    add('demand', m.support / 25 + m.radicalism / 200, voiceDemand(MOVEMENTS[k], c), `The ${MOVEMENTS[k].name.toLowerCase()} demands it, with ${voicePct(m.support / 100)} of the people behind it${m.radicalism > 60 ? ', and its radicals talk of more than words' : ''}.`);
  }
  return out.sort((a, b) => b.w - a.w);
}
function voiceCap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }

// What is happening among the people, as short lines, each from one quantity. kind groups them (at most
// two of a kind are told), w orders them, tone is good, bad or null. prov is a province id to show.
function peopleVoices(game, c, max) {
  const E = c.econ;
  if (!E || !E.popType) return [];
  const out = [];
  const add = (kind, w, text, tone, prov) => out.push({ kind, w, text, tone: tone || null, prov: prov == null ? null : prov });
  const provs = game.world.provinces.filter(p => p.owner === c.id && p.pops);
  const lives = {};
  for (const t of POP_KEYS) lives[t] = classLife(game, c, t);

  // How each class gets by: the share of pay that goes on bread and the basics; who saves, who borrows.
  for (const t of POP_KEYS) {
    const L = lives[t];
    if (!L || L.share < 0.01 || !(L.inc > 0)) continue;
    const food = voiceFoodShare(E, L);
    if (food > 0.55 && t !== 'peasants') add('pay', food, `${L.name} spend ${voicePct(food)} of their pay on food, clothes and fuel alone. ${voiceCap(voiceA(L.one))} takes home ${voiceMoney(L.inc)} a month.`, 'bad');
    else if (L.saved > L.inc * 0.25 && L.strata !== 'upper') add('pay', 0.4, `${L.name} put by ${voicePct(L.saved / L.inc)} of their pay each month; ${voiceA(L.one)} has ${voiceMoney(L.wealth)} saved.`, 'good');
    if (L.saved < -L.inc * 0.05 && L.wealth > 0) add('pay', 0.7, `${L.name} are living on their savings: they spend ${voiceMoney(-L.saved)} a month more than they earn, with ${voiceMoney(L.wealth)} a head left.`, 'bad');
  }
  // Prices that pinch: the dearest goods in the everyday baskets.
  const basket = new Set(); for (const tier of ['basic', 'everyday']) for (const gr of NEEDS[tier]) for (const g of gr.goods) basket.add(g);
  for (const g of basket) {
    const r = E.prices[g] / GOODS[g].base, f = E.fulfill ? E.fulfill[g] : 1;
    if (r > 1.35) add('price', r - 1, `${GOODS[g].name} costs ${voicePct(r)} of its usual price.${f < 0.95 ? ` The shops meet only ${voicePct(f)} of demand.` : ''} ${voiceWhoFeels(lives, g)}`, 'bad');
    else if (f < 0.85) add('price', 1 - f, `${GOODS[g].name} is short: only ${voicePct(f)} of what people want is for sale. ${voiceWhoFeels(lives, g)}`, 'bad');
    else if (r < 0.75) add('price', (1 - r) * 0.6, `${GOODS[g].name} is cheap, ${voicePct(r)} of its usual price.`, 'good');
  }
  // Consumer goods: who can and cannot afford what the factories make for the home.
  const homeGoods = GOOD_KEYS.filter(g => GOODS[g].cat === 'Consumer' && g !== 'clothes' && NEEDS.everyday.some(gr => gr.goods.includes(g)));
  const reach = {};
  for (const g of homeGoods) {
    const rows = POP_KEYS.map(t => lives[t]).filter(L => L && L.share > 0.02 && L.goods.find(x => x.key === g));
    const got = L => { const x = L.goods.find(y => y.key === g); return x.full > 0 ? x.q / x.full : 1; };
    const lack = rows.filter(L => got(L) < 0.5), have = rows.filter(L => got(L) >= 0.9);
    if (!lack.length || !have.length) continue;
    const k = have.map(L => L.t).join() + '|' + lack.map(L => L.t).join();
    (reach[k] = reach[k] || { have, lack, goods: [] }).goods.push(GOODS[g].name.toLowerCase());
  }
  for (const k in reach) {
    const R = reach[k], nLack = R.lack.reduce((s, L) => s + L.N, 0);
    add('goods', 0.5 + nLack / Math.max(1, c.pop), `${voiceCap(voiceList(R.have.map(L => L.name.toLowerCase())))} can afford ${voiceList(R.goods)}; for ${voiceList(R.lack.map(L => L.name.toLowerCase()))} (${voiceN(nLack)} people) they are out of reach.`, null);
  }
  // Out of work, by province.
  const idle = [];
  for (const p of provs) { let n = 0; for (const t of ['laborers', 'workers', 'clerks']) n += typeof joblessOf === 'function' ? joblessOf(p, t) : 0; if (n > 500) idle.push({ p, n }); }
  idle.sort((a, b) => b.n - a.n);
  for (const x of idle.slice(0, 2)) {
    const by = ['laborers', 'workers', 'clerks'].map(t => [t, joblessOf(x.p, t)]).sort((a, b) => b[1] - a[1])[0];
    const stopped = (x.p.buildings || []).filter(b => b.staff != null && (b.active < 0.6 || (b.cut != null && b.cut < 0.8)));
    add('jobs', Math.min(2, x.n / Math.max(1, x.p.pop) * 15), `${voiceN(x.n)} people are out of work in ${x.p.name}, most of them ${by[0]}.${stopped.length ? ` ${stopped.length === 1 ? 'A ' + BUILDINGS[stopped[0].t].name.toLowerCase() + ' there runs short-handed or half idle.' : stopped.length + ' works there run half idle.'}` : ''}`, 'bad', x.p.id);
  }
  // Housing and slums.
  const slums = provs.filter(p => (p.slum || 0) > 0.05).sort((a, b) => (b.slum || 0) * urbanPop(b) - (a.slum || 0) * urbanPop(a));
  for (const p of slums.slice(0, 2)) add('homes', p.slum * 3, `In ${p.name} ${voicePct(p.slum)} of the townsfolk live in slums, ${(p.occupancy || 1).toFixed(2)} households to every home; landlords take ${voicePct(p.rentExcess || 0)} above the usual rent.`, 'bad', p.id);
  // Hunger, failed harvests and famine.
  for (const p of provs) {
    if (p.famine) add('hunger', 3, `Famine in ${p.name}${p.famine.dead > 1 ? `: ${voiceN(p.famine.dead)} have died since ${typeof gameDate === 'function' ? gameDate(game, p.famine.since) : 'it began'}` : ''}. The poor get ${voicePct(typeof poorFood === 'function' ? poorFood(p) : 0)} of their bread.`, 'bad', p.id);
    else if (p.harvest) add('hunger', 1 + p.harvest.loss, `${p.harvest.cause === 'drought' ? 'Drought' : p.harvest.cause === 'blight' ? 'Blight' : 'Floods'} in ${p.name}: the harvest is down ${voicePct(p.harvest.loss)}, and ${voiceN(p.pops.peasants || 0)} peasants will go short.`, 'bad', p.id);
    else if ((p.hunger || 0) > 0.3) add('hunger', 1 + p.hunger, `The poor of ${p.name} go hungry: they get ${voicePct(typeof poorFood === 'function' ? poorFood(p) : 0)} of their basic food.`, 'bad', p.id);
  }
  // On the roads: this season's journeys (peoples.js migrate()).
  const mv = game._moves && game._moves.by;
  if (mv) {
    const flows = Object.values(mv).filter(m => game.world.provinces[m.from] && game.world.provinces[m.from].owner === c.id && m.n > 200).sort((a, b) => b.n - a.n);
    for (const m of flows.slice(0, 2)) {
      const A = game.world.provinces[m.from], B = game.world.provinces[m.to], abroad = B.owner !== c.id;
      const why = m.fleeing ? 'fleeing the fighting' : abroad ? `for a better life in ${game.countries[B.owner].name}` : (B.jobs && Object.keys(UI_PAID).some(t => (B.jobs[t] || 0) > (B.pops[t] || 0))) ? 'where there is work' : 'where life is better';
      add('roads', 0.6 + (abroad ? 0.4 : 0) + (m.dead > 1 ? 0.5 : 0), `${voiceN(m.n)} people set out from ${A.name} for ${B.name} this season, ${why}.${m.dead > 1 ? ` ${voiceN(m.dead)} died on the way.` : ''}`, m.dead > 1 || m.fleeing ? 'bad' : null, A.id);
    }
  }
  const Y = c.migYear;
  if (Y && (Y.in > 1000 || Y.out > 1000)) add('roads', 0.5, `Last year ${(Y.in || 0) >= 100 ? voiceN(Y.in) + ' people came to live here from abroad' : 'hardly anyone came to live here from abroad'} and ${(Y.out || 0) >= 100 ? voiceN(Y.out) + ' of ours left for good' : 'hardly anyone left us for good'}.`, (Y.out || 0) > (Y.in || 0) * 2 ? 'bad' : null);
  // Refugees we shelter.
  if ((c.refHosted || 0) > 1000) add('refugees', 1 + (c.refShare || 0) * 20, `${voiceN(c.refHosted)} refugees from foreign wars live among us, working as laborers and crowding the towns.`, null);
  // The old, the sick and the children, under the laws.
  const L0 = c.laws || {};
  if (L0.pensions === 'none' && c.elderly != null && c.elderly > 0.07) add('laws', 0.45, `One person in ${Math.round(1 / c.elderly)} is old. With no pensions they live on their savings and on their children.`, null);
  else if (L0.pensions && L0.pensions !== 'none') add('laws', E.pensionPaid != null && E.pensionPaid < 0.995 ? 1.4 : 0.35, E.pensionPaid != null && E.pensionPaid < 0.995 ? `Pensions are paid only ${voicePct(E.pensionPaid)} of what the law promises; the old feel cheated.` : `The old draw their ${LAW_CATS.pensions.opts[L0.pensions].name.toLowerCase()} in full.`, E.pensionPaid != null && E.pensionPaid < 0.995 ? 'bad' : 'good');
  if (E.literacy != null) {
    const capL = typeof SCHOOLS_HEALTH !== 'undefined' && SCHOOLS_HEALTH.LIT_CAP ? SCHOOLS_HEALTH.LIT_CAP[L0.schooling || 'primary'] : null;
    add('laws', 0.3 + (capL && E.literacy > capL - 0.05 ? 0.4 : 0), `${voicePct(E.literacy)} of the people can read.${capL && E.literacy > capL - 0.05 ? ` Under ${LAW_CATS.schooling.opts[L0.schooling].name.toLowerCase()} few more will learn (the schools reach ${voicePct(capL)} at most).` : ''}`, null);
  }
  if (lives.peasants && lives.capitalists && lives.peasants.health != null && lives.capitalists.health > 0.05) {
    const r = lives.peasants.health / lives.capitalists.health;
    if (r < 0.5) add('laws', 0.6, `Under ${LAW_CATS.healthcare.opts[L0.healthcare || 'insurance'].name.toLowerCase()} a peasant gets ${voicePct(r)} of the medical care a capitalist does, counting the doctors each pays for.`, 'bad');
  }
  // Young and old (ages.js): the men the wars took, the births they cost, the oldest and youngest provinces.
  const AV = agesView(game, c);
  if (AV) {
    const holes = provs.map(p => ({ p, v: agesView(game, c, p) })).filter(x => x.v && x.v.holeShare > 0.02).sort((a, b) => b.v.hole - a.v.hole);
    for (const x of holes.slice(0, 2)) add('ages', 0.8 + x.v.holeShare * 8, `The wars took ${voiceN(x.v.hole)} men of working age from ${x.p.name}: one man in ${Math.max(2, Math.round(1 / x.v.holeShare))} is missing there.${x.v.birthsLost > 0.02 ? ` Fewer marry, and ${voicePct(x.v.birthsLost)} fewer children are born.` : ''}`, 'bad', x.p.id);
    if (AV.away > 1000 && AV.birthsLost > 0.03) add('ages', 0.9 + AV.birthsLost * 4, `${voiceN(AV.away)} of our men are away with the army. Weddings wait for the peace: ${voicePct(AV.birthsLost)} fewer children are born.`, 'bad');
    const byOld = provs.filter(p => p.age && p.pop > 20000).sort((a, b) => b.age.o - a.age.o);
    if (byOld.length > 2 && byOld[0].age.o - byOld[byOld.length - 1].age.o > 0.03) add('ages', 0.3, `${byOld[0].name} is the oldest province, one in ${Math.round(1 / byOld[0].age.o)} past sixty-five; in ${byOld[byOld.length - 1].name}, the youngest, ${voicePct(byOld[byOld.length - 1].age.k)} are children.`, null, byOld[0].id);
  }
  // Births and deaths, a year.
  let births = 0, deaths = 0, pop = 0;
  for (const p of provs) {
    // Class by class, with each class's own food, as the simulation grows the pops (economy.js).
    const load = typeof carryingLoadOf === 'function' ? carryingLoadOf(p, c) : 0;
    for (const t of POP_KEYS) {
      const N = p.pops[t] || 0;
      if (N <= 0) continue;
      const fb = p.fb ? (p.fb[t] === undefined ? 1 : p.fb[t]) : 1;
      const n = naturalGrowth(p, fb, c, load, t);
      births += yearlyOf(n.birth) * N; deaths += yearlyOf(n.death) * N; pop += N;
    }
  }
  if (pop > 0) add('life', 0.4, `About ${voiceN(births)} children are born a year and ${voiceN(deaths)} people die${births < deaths ? ': the country is shrinking' : ''}.`, births < deaths ? 'bad' : null);
  // The movements.
  for (const k in (c.movements || {})) {
    const m = c.movements[k], def = typeof MOVEMENTS !== 'undefined' && MOVEMENTS[k];
    if (!def || m.support < 8) continue;
    add('movements', m.support / 15 + m.radicalism / 100, `The ${def.name.toLowerCase()} has ${voicePct(m.support / 100)} of the people behind it${m.leader ? `, led by ${m.leader.name}` : ''}. It demands: ${voiceDemand(def, c).toLowerCase()}.`, m.radicalism > 60 ? 'bad' : null);
  }
  // The shops and offices in politics (middleclass.js): the small owners, the clerks' union and its strikes.
  const SP = typeof svcPeopleSummary === 'function' ? svcPeopleSummary(c) : null;
  if (SP) {
    const shop = SP.rows.find(r => r.k === 'retail');
    if (shop && shop.owners >= 200) add('trades', 0.35 + SP.cloutShare * 4, `${voiceN(shop.owners)} shopkeepers keep the country's shops; one takes home ${voiceMoney(shop.ownerPay)} a month, ${(shop.ownerPay / SP.refClerk).toFixed(1)} times a clerk's going pay. With the doctors and the clerks they carry ${voicePct(SP.cloutShare)} of the weight in politics.`, null);
    const low = SP.rows.filter(r => r.T.union && r.clerks >= 500 && r.rel < 0.85).sort((a, b) => a.rel - b.rel)[0];
    if (SP.strike) add('trades', 2, `The ${SP.strike.t ? SVC_POL.TRADES[SP.strike.t].clerks : 'clerks'} are on strike for ${voicePct(SP.strike.claim)} more pay: ${voicePct(SP.strike.s)} of the ${BUILDINGS[PRODUCER_OF[SP.strike.t]].name.toLowerCase()} stand shut, their takings and wages lost for the month.`, 'bad');
    else if (SP.union >= 500) add('trades', 0.4 + (low ? 1 - low.rel : 0), `${voiceN(SP.union)} clerks of the shops, carriers, banks and registries belong to the clerks' union.${low ? ` The ${low.T.clerks} earn ${voicePct(1 - low.rel)} less than a clerk's going pay.` : ''}`, low && low.rel < 0.7 ? 'bad' : null);
    else if (low) add('trades', 0.4 + 1 - low.rel, `The ${low.T.clerks} earn ${voicePct(1 - low.rel)} less than a clerk's going pay, and have no union to speak for them.`, 'bad');
  }
  // Minorities and grievance.
  if ((c._grievance || 0) > 0.06 && (c._minority || 0) > 0.05) add('peoples', c._grievance * 6, `${voicePct(c._minority)} of our people belong to minorities, and many of them feel wronged by the laws (grievance ${Math.round(c._grievance * 100)}).`, 'bad');

  out.sort((a, b) => b.w - a.w);
  const seen = {}, pick = [];
  for (const v of out) { if ((seen[v.kind] = (seen[v.kind] || 0) + 1) > 2) continue; pick.push(v); if (pick.length >= (max || 12)) break; }
  return pick;
}

// The share of a class's monthly pay spent on the basic basket (grain, fish or meat, clothes, fuel).
function voiceFoodShare(E, L) {
  if (!L.tiers || !(L.inc > 0)) return 0;
  let cost = 0;
  for (const g of GOOD_KEYS) cost += L.tiers.basic * E.vec.basic[g] * E.prices[g] * (E.fulfill && E.fulfill[g] != null ? E.fulfill[g] : 1);
  return cost / L.inc;
}
// Who feels a dear or scarce good most: the biggest class that buys it with the thinnest margin.
function voiceWhoFeels(lives, g) {
  const rows = POP_KEYS.map(t => lives[t]).filter(L => L && L.share > 0.03 && L.inc > 0);
  let best = null, bw = 0;
  for (const L of rows) { const x = L.goods.find(y => y.key === g); if (!x || x.cost <= 0) continue; const w = x.cost / L.inc * L.share; if (w > bw) { bw = w; best = [L, x.cost / L.inc]; } }
  return best && best[1] > 0.04 ? `It takes ${voicePct(best[1])} of ${voiceA(best[0].one)}'s pay.` : '';
}
// A movement's demand in words (a string, or worked out from the nation).
function voiceDemand(def, c) { const T = def.demand && def.demand.text; return typeof T === 'function' ? T(c) : String(T || ''); }
function voiceList(a) { return a.length <= 1 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }

// The ages of a nation, or of one of its provinces (ages.js): people in each band, the war's hole in the men of
// working age and its share of them, the soldiers away while the nation fights, and the share of the births
// their absence costs. Read-only.
function agesView(game, c, p) {
  if (typeof AGES === 'undefined') return null;
  const provs = p ? [p] : game.world.provinces.filter(q => q.owner === c.id && q.pops && q.pop > 0);
  const war = typeof isAtWar === 'function' && isAtWar(game, c.id);
  let kids = 0, work = 0, old = 0, hole = 0, away = 0, bornW = 0, bornF = 0, n = 0;
  for (const q of provs) {
    if (!q.age || !(q.pop > 0)) continue;
    const A = q.age;
    kids += A.k * q.pop; old += A.o * q.pop; work += Math.max(0, 1 - A.k - A.o) * q.pop; n += q.pop;
    hole += A.h || 0;
    if (war) away += ((q.pops && q.pops.soldiers) || 0) * AGES.AWAY;
    // The births a province has, weighted by its children (a stand-in for its birth rate).
    const f = A.f == null ? 1 : A.f;
    bornW += A.k * q.pop; bornF += A.k * q.pop * f;
  }
  if (!(n > 0)) return null;
  const men = work / 2;
  return { people: n, kids, work, old, kidsShare: kids / n, workShare: work / n, oldShare: old / n, hole, away,
    holeShare: hole / Math.max(1, men + hole), birthsLost: bornW > 0 ? 1 - bornF / bornW : 0 };
}
