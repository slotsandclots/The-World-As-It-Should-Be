'use strict';
// Families you can follow (ROADMAP "People with lives of their own", step 7; built first at the owner's
// request, December 12, 2026).
//
// A handful of named households in every nation: a farmer's, a wage earner's, a clerk's or an official's,
// an owner's. A household is a sample of its pop, not a simulated person. It lives in one province, belongs
// to one class, one people and one faith drawn from the mix really there, and what happens to it is drawn
// from what really happened to its class in its province, by the real shares:
//   - out of work or back at work, as the province's jobless rate of its trade rises and falls;
//   - leaving its class for another, as the class's share of the province shrinks and another's grows;
//   - moving to another province or abroad, with this season's migrants (game._moves, peoples.js);
//   - a son with the army as the army grows, killed as the war's dead are counted (c._warDead, warfare.js);
//   - hunger and death in a famine (p.famine, famine.js); deported, expelled or killed where the state
//     removes its people (c.removalOp, removal.js); a new flag when its province changes hands;
//   - into a slum or out of one (p.slum, society.js); the first of the family to read (p.lit);
//   - marriages, births and deaths at the province's own birth and death rates (naturalGrowth, society.js).
//
// The rule for this step, as for the ruling houses (houses.js): nothing outside game.households changes.
// Households draw from their own random stream (seeded from the world seed plus "|homes"), so the game plays
// the same with them or without them, and the fingerprints match main (a test checks).
//
// game.households = { rs (the stream's state), next (the next id), nat: { nationId: { wd, r } }, list: [household] }
// household: { id, name, nation, prov, t (class), cu, fa, head, wife (the head's spouse, of either sex), kids: [person],
//              reads, since, lines: [{ m, k: 'good'|'bad'|null, x }], gone: { m, why } | undefined,
//              was (last month's class shares there), j, idle, sl, slum, sol, fd, fam, occ, last (the head before this one) }
// person:    { n (first name), f (1 = female), b (month born), s (1 = with the army), r (1 = can read),
//              w (1 = a ward: the head's younger brother or sister, who does not inherit) }

const HOUSEHOLD = {
  PER_NATION: 4,      // households a nation keeps (one from each rung where it has the people)
  MIN_CLASS: 500,     // a class with fewer people than this in a nation gets no household
  LINES: 60,          // lines of its story a household keeps
  GONE_KEEP: 10,      // years a household whose line has ended is remembered
  COUPLES: 6,         // people per couple of an age to have children: the birth rate a head becomes a chance a couple
  MEN: 0.2,           // men of an age to serve, as a share of all the people
  LEAVE_CAP: 0.2,     // the most a household's chance of leaving its class or province can be in one month
  ARMS: [17, 40],     // the ages a man can be with the army
  MARRY: 1 / 30,      // a month's chance that a grown, unmarried head marries
};
// One household from each rung, of the rung's largest class in the nation.
const HOUSEHOLD_RUNGS = [['peasants'], ['laborers', 'workers', 'artisans'], ['clerks', 'officials', 'clergy'], ['capitalists', 'landowners']];
// Where a household can go when its class shrinks in its province: the rungs next to its own.
const HOUSEHOLD_LADDER = {
  peasants: ['laborers', 'workers', 'artisans'], laborers: ['workers', 'peasants'], workers: ['laborers', 'artisans', 'clerks', 'peasants'],
  artisans: ['workers', 'clerks', 'capitalists', 'peasants'],
  clerks: ['officials', 'workers', 'capitalists'], officials: ['clerks'], clergy: ['clerks'],
  capitalists: ['clerks', 'landowners'], landowners: ['capitalists', 'peasants'],
};
const HOUSEHOLD_TRADE = {
  peasants: 'farmers', laborers: 'day laborers', workers: 'factory hands', artisans: 'craftsmen in their own shop', clerks: 'clerks', officials: 'servants of the state',
  clergy: 'a priest\'s household', capitalists: 'owners of a business', landowners: 'landowners',
};
// What the head does on joining a class.
const HOUSEHOLD_JOINS = {
  peasants: 'goes back to the land', laborers: 'takes day wages on the farms, in the mines and on the building sites',
  workers: 'takes work in a factory', artisans: 'sets up a shop of a trade, working by hand', clerks: 'gets a desk: a clerk\'s post', officials: 'enters the service of the state',
  capitalists: 'buys into a business', landowners: 'buys land enough to live off its rents',
};
const HOUSEHOLD_RANK = { peasants: 0, laborers: 1, workers: 2, artisans: 2.5, clergy: 3, clerks: 4, officials: 5, capitalists: 6, landowners: 7 };

// The stream lives on the game as a hidden property; copies of a game carry its state (households.rs).
function homeRng(game) {
  if (!game._homeRng) {
    const r = makeRng(String(game.seed) + '|homes');
    if (game.households && game.households.rs != null) r.setState(game.households.rs);
    Object.defineProperty(game, '_homeRng', { value: r, writable: true, configurable: true, enumerable: false });
  }
  return game._homeRng;
}

function homeAge(game, x) { return Math.floor(yearsOf(game.month - x.b)); }
function homeLine(game, f, k, x) {
  f.lines.push({ m: game.month, k: k || null, x });
  if (f.lines.length > HOUSEHOLD.LINES) f.lines.splice(0, f.lines.length - HOUSEHOLD.LINES);
}
function homeSurname(f) { return 'The ' + f.name + (/s$/.test(f.name) ? 'es' : 's'); }
// A first name no one under the roof bears already (a few tries, then any).
function homeName(rng, female, f) {
  let n = makeFirstName(rng, female);
  for (let i = 0; i < 4 && f && (n === f.last || homeMembers(f).some(x => x.n === n)); i++) n = makeFirstName(rng, female);
  return n;
}
function homePerson(game, rng, age, female, f) {
  return { n: homeName(rng, female, f), f: female ? 1 : 0, b: game.month - Math.round(age * RHYTHM.YEAR) - rng.int(0, 11) };
}
// Everyone under the roof: the head, the spouse, the children.
function homeMembers(f) { return [f.head].concat(f.wife ? [f.wife] : [], f.kids); }
function homeCanServe(game, x) { const a = homeAge(game, x); return !x.f && a >= HOUSEHOLD.ARMS[0] && a <= HOUSEHOLD.ARMS[1]; }

// A draw by weight from a { key: weight } map, on the households' stream.
function homeDraw(rng, shares) {
  const ks = Object.keys(shares || {});
  if (!ks.length) return null;
  return rng.weighted(ks, k => shares[k]);
}

// The civilians of a province by class, as shares (the army comes and goes with mobilization, so it is left out).
function homeShares(p) {
  const o = {}; let n = 0;
  for (const t of POP_KEYS) if (t !== 'soldiers') n += p.pops[t] || 0;
  for (const t of POP_KEYS) if (t !== 'soldiers') o[t] = n > 0 ? (p.pops[t] || 0) / n : 0;
  return o;
}
function homeJobless(p, t) { return typeof joblessOf === 'function' && (p.pops[t] || 0) >= 1 ? clamp(joblessOf(p, t) / p.pops[t], 0, 1) : 0; }
function homeIsTenant(t) { return typeof TENANTS !== 'undefined' && !!TENANTS[t]; }
// What the household's class and province are measured at now: the baselines next month's changes are read against.
function homeBaseline(game, f) {
  const p = game.world.provinces[f.prov];
  f.was = homeShares(p);
  f.j = homeJobless(p, f.t);
  f.sl = homeIsTenant(f.t) ? p.slum || 0 : 0;
  f.sol = p.sol ? p.sol[f.t] || 0 : 0;
  f.fd = p.famine ? p.famine.dead || 0 : 0;
}

// A new household of class t in nation c: its province by where the class lives, its people and faith by
// the province's mix.
function homeFound(game, c, t) {
  const H = game.households, rng = homeRng(game);
  const provs = game.world.provinces.filter(p => p.owner === c.id && p.pops && (p.pops[t] || 0) >= 1);
  if (!provs.length) return null;
  const p = rng.weighted(provs, x => x.pops[t]);
  const age = rng.int(22, 50), female = rng.chance(0.08);
  const f = {
    id: H.next++, name: makeSurname(rng), nation: c.id, prov: p.id, t,
    cu: +homeDraw(rng, p.cult), fa: +homeDraw(rng, p.rel),
    head: homePerson(game, rng, age, female), wife: null, kids: [], since: game.month, lines: [],
  };
  if (!(f.cu >= 0)) f.cu = c.culture; if (!(f.fa >= 0)) f.fa = c.faith;
  if (age >= 24 && rng.chance(0.85)) {
    f.wife = homePerson(game, rng, Math.max(18, age - rng.int(-2, 6)), !female, f);
    const mother = female ? f.head : f.wife, n = rng.int(0, 4);
    for (let i = 0; i < n; i++) {
      const ka = rng.int(0, Math.max(0, Math.min(18, homeAge(game, mother) - 19)));
      const k = homePerson(game, rng, ka, rng.chance(0.5), f);
      if (ka >= 8 && (POP_TYPES[t].literate || rng.chance(p.lit || 0))) k.r = 1;
      f.kids.push(k);
    }
    f.kids.sort((a, b) => a.b - b.b);
  }
  f.reads = !!POP_TYPES[t].literate || rng.chance(p.lit || 0) || f.kids.some(k => k.r);
  homeBaseline(game, f);
  homeLine(game, f, null, `We meet them in ${p.name}: ${f.head.n} ${f.name}, ${age}, ${HOUSEHOLD_TRADE[t] === 'a priest\'s household' ? 'a priest' : 'of the ' + POP_TYPES[t].name.toLowerCase()}${f.wife ? `, ${f.head.f ? 'her husband' : 'his wife'} ${f.wife.n}` : ''}${f.kids.length ? ` and ${f.kids.length === 1 ? 'one child' : f.kids.length + ' children'}` : ''}.`);
  H.list.push(f);
  return f;
}

// The first households, when a game is made (sim.js createGame).
function foundHouseholds(game) {
  const H = ensureHouseholds(game), rng = homeRng(game);
  homeReplenish(game);
  H.rs = rng.getState();
}

function ensureHouseholds(game) {
  if (!game.households) game.households = { rs: null, next: 1, nat: {}, list: [] };
  const H = game.households;
  if (!H.nat) H.nat = {};
  return H;
}

// Every living nation keeps one household on each rung where it has the people.
function homeReplenish(game) {
  const H = game.households;
  const have = {}, count = {};
  for (const f of H.list) if (!f.gone) { (have[f.nation] = have[f.nation] || {})[HOUSEHOLD_RUNGS.findIndex(r => r.includes(f.t))] = 1; count[f.nation] = (count[f.nation] || 0) + 1; }
  for (const c of game.countries) {
    if (!c.alive || !c.econ || !c.econ.popType) continue;
    for (let i = 0; i < HOUSEHOLD_RUNGS.length && (count[c.id] || 0) < HOUSEHOLD.PER_NATION; i++) {
      if (have[c.id] && have[c.id][i]) continue;
      const t = HOUSEHOLD_RUNGS[i].slice().sort((a, b) => (c.econ.popType[b] || 0) - (c.econ.popType[a] || 0))[0];
      if ((c.econ.popType[t] || 0) >= HOUSEHOLD.MIN_CLASS && homeFound(game, c, t)) count[c.id] = (count[c.id] || 0) + 1;
    }
  }
}

// A child follows the head: the grown brothers and sisters go their own way, the young ones stay as wards.
function homeSucceed(game, f, h) {
  f.last = f.head.n; f.head = h; f.wife = null; f.idle = undefined; h.w = undefined;
  f.kids = f.kids.filter(k => homeAge(game, k) < 16);
  for (const k of f.kids) k.w = 1;
}

function homeEnd(game, f, why) { f.gone = { m: game.month, why }; homeLine(game, f, 'bad', why); }

// Someone dies. who: 'head', 'wife' or a child's index. how: the words after the name and age.
function homeDeath(game, f, who, how) {
  const x = who === 'head' ? f.head : who === 'wife' ? f.wife : f.kids[who];
  if (!x) return;
  const a = homeAge(game, x), aged = a < 1 ? 'an infant' : String(a);
  if (who === 'wife') { f.wife = null; homeLine(game, f, 'bad', `${x.n}, ${aged}, ${how}.`); return; }
  if (who !== 'head') { f.kids.splice(who, 1); homeLine(game, f, 'bad', `${a < 12 ? 'Little ' : ''}${x.n}, ${aged}, ${how}.`); return; }
  // The head: the eldest grown child follows; failing one, the widow or widower; failing both, a child old enough.
  f.idle = undefined;
  const heirI = f.kids.findIndex(k => !k.w && homeAge(game, k) >= 17);
  if (heirI >= 0) {
    const h = f.kids.splice(heirI, 1)[0];
    homeSucceed(game, f, h);
    homeLine(game, f, 'bad', `${x.n} ${f.name}, ${aged}, ${how}. ${h.n}, ${homeAge(game, h)}, is head of the family now.`);
  } else if (f.wife) {
    const w = f.wife; f.head = w; f.wife = null;
    homeLine(game, f, 'bad', `${x.n} ${f.name}, ${aged}, ${how}. ${w.n} keeps the household${f.kids.length ? ' and the children' : ''} alone.`);
  } else if (f.kids.length && homeAge(game, f.kids[0]) >= 12) {
    const h = f.kids.shift(); homeSucceed(game, f, h);
    homeLine(game, f, 'bad', `${x.n} ${f.name}, ${aged}, ${how}. At ${homeAge(game, h)}, ${h.n} is head of the family.`);
  } else {
    homeLine(game, f, 'bad', `${x.n} ${f.name}, ${aged}, ${how}.`);
    homeEnd(game, f, f.kids.length ? 'The orphans are taken in by others, and the family\'s name is lost.' : 'No one is left of the family.');
  }
}

// Each member dies with this chance, of this cause. Returns how many died.
function homeCull(game, f, rng, chance, how, onlyServing) {
  let n = 0;
  if (!(chance > 0)) return 0;
  for (let i = f.kids.length - 1; i >= 0; i--) if ((!onlyServing || f.kids[i].s) && rng.chance(chance)) { homeDeath(game, f, i, how); n++; }
  if (f.wife && !onlyServing && rng.chance(chance)) { homeDeath(game, f, 'wife', how); n++; }
  if (!f.gone && (!onlyServing || f.head.s) && rng.chance(chance)) { homeDeath(game, f, 'head', how); n++; }
  return n;
}

// How much likelier than the average person someone of this age is to die in a month.
function homeMortality(age) { return age < 5 ? 1.5 : 0.25 * Math.max(1, Math.exp((age - 40) / 11)); }

// The household moves to province `to` (the same class; its measures start again there).
function homeMove(game, f, to) {
  f.prov = to.id; f.idle = undefined; f.slum = undefined; f.fam = undefined; f.occ = undefined;
  if (to.owner >= 0) f.nation = to.owner;
  homeBaseline(game, f);
}

function tickHousehold(game, f, rng, nat) {
  const provs = game.world.provinces;
  let p = provs[f.prov];
  if (!p || !p.pops || p.owner < 0) return homeEnd(game, f, `${p ? p.name : 'Their home'} is no one's land now, and their trace is lost.`);
  // A new flag.
  if (p.owner !== f.nation) {
    const to = game.countries[p.owner];
    homeLine(game, f, null, `${p.name} passes to ${to.name}: ${homeSurname(f)} live under a new flag.`);
    f.nation = p.owner;
  }
  const c = game.countries[f.nation], N = nat[c.id] || { dr: 0, r: 0, r0: 0 };
  // Occupation.
  if (p.occ != null && f.occ == null) { f.occ = p.occ; homeLine(game, f, 'bad', `Foreign soldiers in ${p.name}: the army of ${game.countries[p.occ] ? game.countries[p.occ].name : 'the enemy'} holds the province.`); }
  else if (p.occ == null && f.occ != null) { f.occ = undefined; homeLine(game, f, 'good', `The occupation of ${p.name} is over.`); }

  // The state removes their people (removal.js): this month's batch, by its share of those still there.
  const op = c.removalOp;
  if (op && op.p === f.prov && op.cu === f.cu && op.last && op.last.month === game.month && op.last.n > 0) {
    const present = typeof removalPresent === 'function' ? removalPresent(p, op.cu) : 0;
    if (rng.chance(clamp(op.last.n / Math.max(1, present + op.last.n), 0, 1))) {
      if (op.kind === 'massacre') return homeEnd(game, f, `${homeSurname(f)} are killed with the other ${op.people} people of ${p.name}. No one is left of the family.`);
      const to = op.last.to != null ? provs[op.last.to] : null;
      if (!to) return homeEnd(game, f, `${homeSurname(f)} are driven out of ${p.name} with the other ${op.people} people, and their trace is lost.`);
      homeLine(game, f, 'bad', op.kind === 'expel' ? `Driven out: the police put ${homeSurname(f).replace(/^The/, 'the')} over the border with the other ${op.people} people of ${p.name}. They reach ${to.name} with nothing.`
        : `Deported: ${homeSurname(f).replace(/^The/, 'the')} are taken from ${p.name} with the other ${op.people} people and set down in ${to.name}. What they owned stays behind.`);
      homeCull(game, f, rng, clamp(op.last.dead / op.last.n, 0, 1), 'died on the way');
      if (f.gone) return;
      homeMove(game, f, to); p = to;
    }
  }

  // Famine (famine.js): hunger, and the month's dead by their share of the province.
  if (p.famine && !f.fam) { f.fam = 1; f.fd = p.famine.dead || 0; homeLine(game, f, 'bad', `Famine in ${p.name}${p.famine.cause ? ` (${p.famine.cause})` : ''}: ${POP_TYPES[f.t].strata === 'upper' ? 'the poor starve at their gate' : 'the family goes hungry'}.`); }
  else if (!p.famine && f.fam) { f.fam = undefined; f.fd = 0; homeLine(game, f, 'good', `The famine in ${p.name} is over.`); }
  if (p.famine) {
    const d = Math.max(0, (p.famine.dead || 0) - (f.fd || 0));
    f.fd = p.famine.dead || 0;
    if (POP_TYPES[f.t].strata !== 'upper') homeCull(game, f, rng, clamp(d / Math.max(1, p.pop + d), 0, 1), 'died in the famine');
    if (f.gone) return;
  }

  // The army: men are called as it grows and come home as it shrinks; the war's dead are counted among them.
  if (N.dr > 0) { homeCull(game, f, rng, N.dr, 'was killed in the war', true); if (f.gone) return; }
  for (const x of [f.head].concat(f.kids)) {
    const can = homeCanServe(game, x);
    if (x.s && !can) { x.s = undefined; continue; }
    if (!can) continue;
    const a = homeAge(game, x), born = game.month - x.b, cameOfAge = born - a * RHYTHM.YEAR < 1 && a === HOUSEHOLD.ARMS[0];
    if (!x.s && (N.r > N.r0 ? rng.chance(clamp((N.r - N.r0) / Math.max(1e-9, 1 - N.r0), 0, 1)) : cameOfAge && rng.chance(N.r))) {
      x.s = 1; homeLine(game, f, null, `${x.n}, ${a}, ${typeof isAtWar === 'function' && isAtWar(game, c.id) ? 'is called to the war' : 'goes for a soldier'}.`);
    } else if (x.s && N.r < N.r0 && rng.chance(clamp((N.r0 - N.r) / Math.max(1e-9, N.r0), 0, 1))) {
      x.s = undefined; homeLine(game, f, 'good', `${x.n} comes home from the army.`);
    }
  }

  // The roads: this season's migrants from the province (peoples.js), for the classes that move.
  const mv = game._moves;
  if (mv && mv.month === game.month && (f.t === 'peasants' || f.t === 'laborers' || f.t === 'workers' || f.t === 'artisans')) {
    const out = []; let n = 0;
    for (const k in mv.by) if (mv.by[k].from === f.prov && mv.by[k].n > 0) { out.push(mv.by[k]); n += mv.by[k].n; }
    const movers = (p.pops.peasants || 0) + (p.pops.laborers || 0) + (p.pops.workers || 0) + (p.pops.artisans || 0);
    if (n > 0 && rng.chance(Math.min(HOUSEHOLD.LEAVE_CAP, n / Math.max(1, movers + n)))) {
      const m = rng.weighted(out, x => x.n), to = provs[m.to];
      if (to && to.pops && to.owner >= 0) {
        const abroad = to.owner !== f.nation, why = m.fleeing ? 'flee' : f.idle != null ? 'leave to look for work' : 'leave for a better living';
        homeLine(game, f, abroad ? 'bad' : null, `${homeSurname(f)} ${why}: from ${p.name} to ${to.name}${abroad ? ` in ${game.countries[to.owner].name}, a new country` : ''}.`);
        homeCull(game, f, rng, clamp(m.dead / m.n, 0, 1), `died on the road to ${to.name}`);
        if (f.gone) return;
        homeMove(game, f, to); p = to;
        return; // the new place is measured from next month
      }
    }
  }

  // Leaving the class: its share of the province's civilians fell, and a rung next to it grew.
  const S = homeShares(p), was = f.was || S;
  if (was[f.t] > 0 && S[f.t] < was[f.t]) {
    const gains = (HOUSEHOLD_LADDER[f.t] || []).filter(u => S[u] > (was[u] || 0));
    if (gains.length && rng.chance(Math.min(HOUSEHOLD.LEAVE_CAP, 1 - S[f.t] / was[f.t]))) {
      const u = rng.weighted(gains, x => S[x] - (was[x] || 0)), up = HOUSEHOLD_RANK[u] > HOUSEHOLD_RANK[f.t];
      const lost = up ? '' : f.t === 'capitalists' ? 'The business is lost. ' : f.t === 'landowners' ? 'The land is sold. ' : '';
      const left = f.t === 'peasants' ? 'The plot no longer feeds them. ' : up && f.t === 'capitalists' ? 'The business is sold. ' : lost;
      homeLine(game, f, up ? 'good' : f.t === 'peasants' ? null : 'bad', `${left}${f.head.n} ${HOUSEHOLD_JOINS[u]} in ${p.name}.`);
      f.t = u; f.idle = undefined;
      if (POP_TYPES[u].literate) f.reads = true;
      f.j = homeJobless(p, u); f.sl = homeIsTenant(u) ? p.slum || 0 : 0; f.sol = p.sol ? p.sol[u] || 0 : 0;
      if (!homeIsTenant(u)) f.slum = undefined;
    }
  }
  f.was = S;

  // Work: laid off as the trade's jobless rate there rises, taken on again as it falls.
  const j = homeJobless(p, f.t), j0 = f.j || 0;
  if (f.idle == null && j > j0 && rng.chance(clamp((j - j0) / Math.max(1e-9, 1 - j0), 0, 1))) {
    f.idle = game.month;
    homeLine(game, f, 'bad', `${f.head.n} is out of work, with ${Math.round(j * 100) || 'under 1'}% of the ${POP_TYPES[f.t].name.toLowerCase()} of ${p.name}.`);
  } else if (f.idle != null && (j < j0 ? rng.chance(clamp((j0 - j) / Math.max(1e-9, j0), 0, 1)) : j <= 0)) {
    const months = game.month - f.idle;
    f.idle = undefined;
    homeLine(game, f, 'good', `${f.head.n} finds work again after ${months < 2 ? 'a month' : months < 24 ? months + ' months' : Math.floor(yearsOf(months)) + ' years'}.`);
  }
  f.j = j;

  // The roof: into the slums as the towns crowd, out as houses go up.
  if (homeIsTenant(f.t)) {
    const s = p.slum || 0, s0 = f.sl || 0;
    if (!f.slum && s > s0 && rng.chance(clamp((s - s0) / Math.max(1e-9, 1 - s0), 0, 1))) { f.slum = 1; homeLine(game, f, 'bad', `Rents in ${p.name} are beyond them: the family crowds into a slum tenement.`); }
    else if (f.slum && (s < s0 ? rng.chance(clamp((s0 - s) / Math.max(1e-9, s0), 0, 1)) : s <= 0)) { f.slum = undefined; homeLine(game, f, 'good', `A proper roof again: the family leaves the slum.`); }
    f.sl = s;
  }

  // Marriage, births and deaths, at the province's own rates for the class.
  const fb = p.fb && p.fb[f.t] != null ? p.fb[f.t] : 1;
  const G = typeof naturalGrowth === 'function' ? naturalGrowth(p, fb, c, undefined, f.t) : { birth: 0.002, death: 0.0011 };
  const ha = homeAge(game, f.head);
  if (!f.wife && ha >= 19 && ha < 50 && !f.head.s && rng.chance(HOUSEHOLD.MARRY)) {
    f.wife = homePerson(game, rng, Math.max(17, ha - rng.int(-2, 6)), !f.head.f, f);
    homeLine(game, f, 'good', `${f.head.n} marries ${f.wife.n}.`);
  }
  if (f.wife && !f.head.s) {
    const ma = homeAge(game, f.head.f ? f.head : f.wife);
    if (ma >= 18 && ma <= 44 && f.kids.length < 12 && rng.chance(Math.min(0.2, G.birth * HOUSEHOLD.COUPLES))) {
      const girl = rng.chance(0.5), k = { n: homeName(rng, girl, f), f: girl ? 1 : 0, b: game.month };
      f.kids.push(k);
      homeLine(game, f, 'good', `A ${k.f ? 'daughter' : 'son'} is born: ${k.n}.`);
    }
  }
  for (let i = f.kids.length - 1; i >= 0; i--) {
    const k = f.kids[i], a = homeAge(game, k);
    if (rng.chance(Math.min(0.5, G.death * homeMortality(a)))) { homeDeath(game, f, i, a < 5 ? 'died of a fever' : 'died'); continue; }
    // Schooling: at eight a child reads or does not, by how many of the province can.
    if (a === 8 && game.month - k.b - a * RHYTHM.YEAR < 1 && (POP_TYPES[f.t].literate || rng.chance(p.lit || 0))) {
      k.r = 1;
      if (!f.reads) { f.reads = true; homeLine(game, f, 'good', `${k.n} learns to read, the first of the family.`); }
    }
    // Grown children leave home in time; the eldest stays to follow the head.
    if (a >= 20 && !k.s && (k.w || k !== f.kids.find(x => !x.w)) && rng.chance(1 / 24)) f.kids.splice(i, 1);
  }
  if (f.wife && rng.chance(Math.min(0.5, G.death * homeMortality(homeAge(game, f.wife))))) homeDeath(game, f, 'wife', 'died');
  if (rng.chance(Math.min(0.5, G.death * homeMortality(homeAge(game, f.head))))) homeDeath(game, f, 'head', 'died');
  if (f.gone) return;
  // At sixty the head hands the household to a grown heir.
  const heir = f.kids.find(k => !k.w), ha2 = homeAge(game, f.head);
  if (heir && ha2 >= 60 && homeAge(game, heir) >= 20 && !heir.s && rng.chance(1 / 24)) {
    homeLine(game, f, null, `${f.head.n}, ${ha2}, hands the household to ${heir.n}, ${homeAge(game, heir)}.`);
    f.kids.splice(f.kids.indexOf(heir), 1); homeSucceed(game, f, heir);
  }

  // Once a year: how the class lives there against a year ago.
  if (game.month % RHYTHM.YEAR === 0) {
    const sol = p.sol ? p.sol[f.t] || 0 : 0, d = sol - (f.sol == null ? sol : f.sol), cls = POP_TYPES[f.t].name.toLowerCase();
    if (d >= 8) homeLine(game, f, 'good', `A better year: the ${cls} of ${p.name} live better than a year ago (living standard ${Math.round(sol - d)} to ${Math.round(sol)}).`);
    else if (d <= -8) homeLine(game, f, 'bad', `A hard year: the ${cls} of ${p.name} live worse than a year ago (living standard ${Math.round(sol - d)} to ${Math.round(sol)}).`);
    f.sol = sol;
  }
}

// Once a month, after everything else has happened: read it into the households' lives.
function tickHouseholds(game) {
  const H = ensureHouseholds(game), rng = homeRng(game);
  // Each nation's army as a share of its men of an age to serve, and this month's share of it killed.
  const nat = {};
  for (const c of game.countries) {
    if (!c.alive) continue;
    const prev = H.nat[c.id] || {}, S = (c.econ && c.econ.popType && c.econ.popType.soldiers) || 0;
    const wd = c._warDead || 0, dead = Math.max(0, wd - (wd >= (prev.wd || 0) ? prev.wd || 0 : 0));
    const r = clamp(S / Math.max(1, (c.pop || 0) * HOUSEHOLD.MEN), 0, 1);
    nat[c.id] = { r, r0: prev.r == null ? r : prev.r, dr: clamp(dead / Math.max(1, S + dead), 0, 1) };
    H.nat[c.id] = { wd, r };
  }
  for (const id in H.nat) if (!nat[id]) delete H.nat[id];
  for (const f of H.list) if (!f.gone) tickHousehold(game, f, rng, nat);
  const keep = HOUSEHOLD.GONE_KEEP * RHYTHM.YEAR;
  H.list = H.list.filter(f => !f.gone || game.month - f.gone.m <= keep);
  homeReplenish(game);
  H.rs = rng.getState();
}

// ------------------------------------------------------------------ readers (the people screen)

// A nation's households, the living first by rung, then those whose line ended.
function householdsOf(game, c) {
  const H = game.households;
  if (!H) return [];
  return H.list.filter(f => f.nation === c.id)
    .sort((a, b) => (a.gone ? 1 : 0) - (b.gone ? 1 : 0) || HOUSEHOLD_RANK[a.t] - HOUSEHOLD_RANK[b.t] || a.id - b.id);
}

// One household told for the screen: who they are, where and how they live now. Reads only.
function householdView(game, f) {
  const p = game.world.provinces[f.prov], T = POP_TYPES[f.t];
  const cu = game.cultures && game.cultures[f.cu], fa = game.faiths && game.faiths[f.fa];
  const who = x => ({ name: x.n, age: homeAge(game, x), female: !!x.f, serving: !!x.s, reads: !!x.r, ward: !!x.w });
  return {
    id: f.id, title: homeSurname(f), trade: HOUSEHOLD_TRADE[f.t], t: f.t, className: T.name,
    prov: f.prov, provName: p ? p.name : '', people: cu ? cu.name : '', faith: fa ? fa.name : '',
    head: who(f.head), spouse: f.wife ? who(f.wife) : null, kids: f.kids.map(who),
    idle: f.idle != null ? game.month - f.idle : null, slum: !!f.slum, reads: !!f.reads, hungry: !!f.fam, occupied: f.occ != null,
    inc: p && p.inc && !f.gone ? p.inc[f.t] || 0 : null, wealth: p && p.wealth && !f.gone ? p.wealth[f.t] || 0 : null,
    sol: p && p.sol && !f.gone ? p.sol[f.t] || 0 : null, expect: SOL_EXPECT[T.strata],
    since: f.since, gone: f.gone || null, lines: f.lines,
  };
}

// Saves hold the households in a compact form (a save is capped in size): each story line as [month, tone, text]
// (tone 1 good, -1 bad, 0 neither) and last month's class shares as a list in POP_KEYS order. The measures are kept
// as they are (not rounded to three decimals any more): the households read them against this month's to decide
// what happens to them, so a loaded game must hold the same numbers as the one played through.
const HOME_TONE = { good: 1, bad: -1 };
function householdsForSave(game) {
  const H = game.households;
  if (!H) return null;
  const list = H.list.map(f => {
    const o = Object.assign({}, f);
    o.lines = f.lines.map(l => [l.m, HOME_TONE[l.k] || 0, l.x]);
    if (f.was) o.was = POP_KEYS.map(t => f.was[t] || 0);
    if (!o.wife) delete o.wife;
    if (!o.kids.length) delete o.kids;
    return o;
  });
  const nat = {};
  for (const id in H.nat) nat[id] = { wd: H.nat[id].wd || 0, r: H.nat[id].r };
  return { rs: game._homeRng ? game._homeRng.getState() : H.rs, next: H.next, nat, list };
}
function householdsFromSave(d) {
  if (!d) return null;
  const list = (d.list || []).map(f => {
    const o = Object.assign({}, f);
    o.lines = (f.lines || []).map(l => Array.isArray(l) ? { m: l[0], k: l[1] > 0 ? 'good' : l[1] < 0 ? 'bad' : null, x: l[2] } : l);
    if (Array.isArray(f.was)) { o.was = {}; POP_KEYS.forEach((t, i) => { if (t !== 'soldiers') o.was[t] = f.was[i] || 0; }); }
    if (!o.wife) o.wife = null;
    if (!o.kids) o.kids = [];
    return o;
  });
  return { rs: d.rs, next: d.next || 1, nat: d.nat || {}, list };
}
