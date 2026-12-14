// Headless test suite: node tools/test.js
// Exercises world generation, the simulation, saves, events, peace terms and
// the campaign without a browser.
const { loadGame } = require('./load');

const results = [];
// node tools/test.js [text]: run only the tests whose name contains the text.
const ONLY = process.argv[2] || '';
function test(name, fn) {
  if (ONLY && !name.includes(ONLY)) return;
  const t0 = Date.now();
  try { fn(); results.push({ name, ok: true, ms: Date.now() - t0 }); }
  catch (e) { results.push({ name, ok: false, ms: Date.now() - t0, err: e && e.stack ? e.stack : String(e) }); }
}
function assert(cond, msg) { if (!cond) throw new Error('Assertion failed: ' + msg); }

const { ctx, run } = loadGame();
ctx.structuredClone = structuredClone;
run(`
  globalThis.__worldHash = w => { let x = 0; for (let i = 0; i < w.provOf.length; i++) x = (x * 31 + w.provOf[i] + 1) | 0; return x; };
  globalThis.__sane = g => {
    const bad = [];
    for (const c of g.countries) {
      if (!c.alive) continue;
      for (const k of ['stability', 'approval', 'unrest', 'freedom', 'corruption', 'legitimacy', 'gdp', 'treasury', 'army'])
        if (!Number.isFinite(c[k])) bad.push(c.name + '.' + k + '=' + c[k]);
      for (const g2 of GOOD_KEYS) if (!Number.isFinite(c.econ.prices[g2]) || c.econ.prices[g2] <= 0) bad.push(c.name + ' price ' + g2);
    }
    for (const p of g.world.provinces) for (const t of POP_KEYS) if (!(p.pops[t] >= 0)) bad.push('pops ' + p.name + ' ' + t + '=' + p.pops[t]);
    for (const g2 of GOOD_KEYS) { const r = g.worldMarket.prices[g2] / GOODS[g2].base; if (!(r >= 0.24 && r <= 4.01)) bad.push('world price ' + g2 + ' ' + r); }
    return bad;
  };
`);

test('every world model generates a playable world', () => {
  const out = run(`WORLD_MODEL_ORDER.map(k => { const w = generateWorld('t1', { model: k, size: 'small', countries: WORLD_MODELS[k].countries ? 20 : 10 }); const owners = new Set(w.provinces.map(p => p.owner)); return [k, w.provinces.length, owners.size, w.countrySeeds.length]; })`);
  for (const [k, provs, owners, nations] of out) {
    assert(provs >= 20, `${k}: only ${provs} provinces`);
    assert(owners === nations, `${k}: ${owners} owners vs ${nations} nations`);
  }
});

test('world generation is deterministic', () => {
  const same = run(`WORLD_MODEL_ORDER.every(k => __worldHash(generateWorld('det', { model: k, size: 'small' })) === __worldHash(generateWorld('det', { model: k, size: 'small' })))`);
  assert(same, 'two generations from the same seed differ');
  const diff = run(`__worldHash(generateWorld('a', {})) !== __worldHash(generateWorld('b', {}))`);
  assert(diff, 'different seeds give the same world');
});

test('Earth: Real Countries follows real borders, and folds the smallest countries into neighbors', () => {
  const r = run(`(() => {
    const w = generateWorld('real', { model: 'earthCountries', size: 'medium', countries: 60 });
    const V = EARTH_VIEW;
    const nationAt = (lon, lat) => {
      const cx = ((lon - V.lon0 + 720) % 360) / 360 * w.W, cy = (V.latTop - lat) / V.latSpan * w.H;
      let best = null, bd = Infinity;
      for (let y = Math.floor(cy) - 3; y <= Math.floor(cy) + 3; y++) for (let x = Math.floor(cx) - 3; x <= Math.floor(cx) + 3; x++) {
        if (x < 0 || y < 0 || x >= w.W || y >= w.H || !w.land[y * w.W + x]) continue;
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        if (d < bd) { bd = d; best = w.provinces[w.provOf[y * w.W + x]].owner; }
      }
      return best == null ? null : w.countrySeeds[best].name;
    };
    const absorbed = w.countrySeeds.flatMap(c => c.absorbs);
    const smallWorld = generateWorld('real', { model: 'earthCountries', size: 'medium', countries: 12 });
    return {
      n: w.countrySeeds.length, names: w.countrySeeds.map(c => c.name), absorbed,
      cities: { Washington: nationAt(-77, 39), Alaska: nationAt(-150, 64), Ottawa: nationAt(-75.7, 45.4), Mexico: nationAt(-99, 19.4), Brasilia: nationAt(-47.9, -15.8),
        Moscow: nationAt(37.6, 55.7), Beijing: nationAt(116.4, 39.9), Delhi: nationAt(77.2, 28.6), Cairo: nationAt(31.2, 30), Tokyo: nationAt(139.7, 35.7), Sydney: nationAt(151.2, -33.9), Madrid: nationAt(-3.7, 40.4) },
      // each nation holds its capital, and no province straddles two nations' land
      capitals: w.countrySeeds.every((c, i) => w.provinces[c.capital].owner === i),
      small: smallWorld.countrySeeds.length, smallOwners: new Set(smallWorld.provinces.map(p => p.owner)).size,
      usNeighbors: (() => { const us = w.countrySeeds.findIndex(c => c.name === 'United States'); const set = new Set(); for (const p of w.provinces) if (p.owner === us) for (const q of p.neighbors) if (w.provinces[q].owner !== us) set.add(w.countrySeeds[w.provinces[q].owner].name); return [...set]; })(),
    };
  })()`);
  assert(r.n === 60, `asked for 60 nations, got ${r.n}`);
  assert(new Set(r.names).size === 60, 'nation names repeat');
  assert(new Set(r.absorbed).size === r.absorbed.length && r.absorbed.every(n => !r.names.includes(n)), 'a country is both a nation and absorbed, or absorbed twice');
  const want = { Washington: 'United States', Alaska: 'United States', Ottawa: 'Canada', Mexico: 'Mexico', Brasilia: 'Brazil', Moscow: 'Russia', Beijing: 'China', Delhi: 'India', Cairo: 'Egypt', Tokyo: 'Japan', Sydney: 'Australia', Madrid: 'Spain' };
  for (const [city, nation] of Object.entries(want)) assert(r.cities[city] === nation, `${city} should be in ${nation}, found ${r.cities[city]}`);
  assert(r.capitals, 'a nation\'s capital is not one of its provinces');
  assert(r.usNeighbors.includes('Canada') && r.usNeighbors.includes('Mexico'), 'the United States should border Canada and Mexico: ' + r.usNeighbors.join(', '));
  assert(r.small === 12 && r.smallOwners === 12, 'twelve nations asked for, got ' + r.small + '/' + r.smallOwners);
});

for (const model of ['continents', 'archipelago', 'earth']) {
  test(`${model}: 25 years of simulation stay sane`, () => {
    const bad = run(`(() => { const g = createGame('sane-${model}', { model: '${model}', size: 'small', countries: 12 }); setPlayer(g, 0);
      for (let i = 0; i < 300; i++) { tick(g); g.pending.length = 0; } return __sane(g).concat(g.countries.some(c => c.alive) ? [] : ['everyone died']); })()`);
    assert(bad.length === 0, bad.slice(0, 5).join('; '));
  });
}

test('structured history: records written beside the news agree with it, survive saves, and weigh what lies between two nations', () => {
  const r = run(`(() => { const g = createGame('chron1', { size: 'small', countries: 12 }); setPlayer(g, 0);
    const keep = logNews, lines = []; logNews = function (game, text, kind, ids) { lines.push(text); return keep.apply(this, arguments); };
    let wars0 = g.stats.wars, reg0 = g.stats.regimeChanges;
    // A war in the first year, so the history has two nations with something between them whatever the seed brings.
    for (let i = 0; i < 25 * 12; i++) { if (i === 6 && !g.wars.length) declareWar(g, 1, 2); tick(g); g.pending.length = 0; }
    logNews = keep;
    const n = t => chronicleOf(g, { t }).length, cnt = re => lines.filter(x => re.test(x)).length;
    const pairs = { war: [n('war') + n('civilWar') + n('secession'), g.stats.wars - wars0], regime: [n('regime'), g.stats.regimeChanges - reg0], capitulation: [n('capitulation'), cnt(/ capitulates in the /)],
      warEnd: [n('warEnd'), cnt(/^The .* has ended [(]/)], default: [n('default'), cnt(/ defaults on its debt: /)], leftGold: [n('leftGold'), cnt(/ leaves the gold standard; /)],
      bankCrisis: [n('bankCrisis'), cnt(/^Bank run in |^Banking crisis in .*: the state spends/)],
      law: [n('law'), cnt(/ adopts a new law: /)], election: [n('election'), cnt(/ election: .* wins /)], alliance: [n('alliance'), cnt(/ sign a defensive alliance[.]| seal a royal betrothal with a defensive alliance[.]/)],
      allianceBroken: [n('allianceBroken'), cnt(/ breaks off its alliance with /)], annexation: [n('annexation'), cnt(/ has ceased to exist, annexed by /)] };
    // Absorbing a subject is one event and one record, weighed as an absorption, not a conquest.
    const ga = createGame('chron2', { size: 'small', countries: 6 }); const O = ga.countries[0], S = ga.countries[1];
    S.overlord = O.id; S.subjectType = 'vassal'; const before = (ga.chronicle || []).length; absorbSubject(ga, S.id, true);
    const absorbed = (ga.chronicle || []).slice(before), absorbOk = !S.alive && absorbed.length === 1 && absorbed[0].t === 'annexation' && absorbed[0].x === 0.5 && absorbed[0].d && absorbed[0].d.peaceful;
    const w = chronicleOf(g, { t: 'war' })[0];
    const mem = w ? memoryBetween(g, w.a[0], w.a[1]) : null;
    // A war is a grievance and an alliance goodwill, each fading with age.
    const gm = createGame('chron3', { size: 'small', countries: 6 }); gm.chronicle = []; gm.month = 100;
    chronicle(gm, 'war', [0, 1], 0.8); chronicle(gm, 'alliance', [0, 2], 0.5); chronicle(gm, 'law', [0], 0.5);
    const kinds = { war: memoryBetween(gm, 0, 1), ally: memoryBetween(gm, 0, 2) };
    gm.month += CHRONICLE.HALF_LIFE; kinds.later = memoryBetween(gm, 0, 1).hostile;
    const sv = deserializeGame(serializeGame(g));
    return { pairs, total: (g.chronicle || []).length, kept: (sv.chronicle || []).length === (g.chronicle || []).length, mem: mem && mem.weight > 0 && mem.records.length > 0, absorbOk, absorbed, kinds, shape: !w || (Array.isArray(w.a) && typeof w.m === 'number' && w.x >= 0 && w.x <= 1) }; })()`);
  for (const k in r.pairs) assert(r.pairs[k][0] === r.pairs[k][1], k + ': records ' + r.pairs[k][0] + ' vs news ' + r.pairs[k][1]);
  assert(r.total > 0 && r.pairs.war[0] > 0, 'a 25-year world should have a history: ' + JSON.stringify(r.pairs));
  assert(r.kept, 'saves should keep every record');
  assert(r.mem, 'two nations that fought should remember it');
  assert(Math.abs(r.kinds.war.hostile - 0.8) < 1e-9 && r.kinds.war.friendly === 0 && r.kinds.war.net < 0, 'a war is remembered as a grievance: ' + JSON.stringify(r.kinds.war));
  assert(Math.abs(r.kinds.ally.friendly - 0.5) < 1e-9 && r.kinds.ally.hostile === 0 && r.kinds.ally.net > 0, 'an alliance as goodwill: ' + JSON.stringify(r.kinds.ally));
  assert(Math.abs(r.kinds.later - 0.4) < 1e-9, 'and both fade by half in twenty years: ' + r.kinds.later);
  assert(r.shape, 'records should carry type, actors, month and a magnitude in 0..1');
  assert(r.absorbOk, 'absorbing a subject should leave one peaceful annexation record: ' + JSON.stringify(r.absorbed));
});

test('structured history: famines, world wars, successions, blocs and broken treaties are recorded', () => {
  const r = run(`(() => {
    const g = createGame('chron4', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    g.chronicle = [];
    const c = g.countries[1], p = provincesOf(g, c.id)[0];
    p.famine = { cause: 'drought' }; famineNews(g, c, p, true);
    const a = g.countries.filter(x => x.alive).map(x => x.id), war = { a: [a[0], a[1]], b: [a[2], a[3]], name: 'Test War', start: g.month };
    g.worldWars = g.worldWars || []; becomeWorldWar(g, war, 2);
    const t = k => chronicleOf(g, { t: k });
    const old = g.countries[2].leader; leaderDies(g, g.countries[2]);
    const b = foundBloc(g, a[4], 'pact', 'Test League'); joinBloc(g, b, a[5]); const bloc = { join: t('blocJoin').length, ties: memoryBetween(g, a[4], a[5]).friendly };
    leaveBloc(g, b, a[5], 'expelled'); bloc.left = t('blocLeave').length; bloc.net = memoryBetween(g, a[4], a[5]).net;
    const P = g.countries[g.player]; P.treaty = { until: g.month + 100, milCap: 1.5, by: [a[1]], since: g.month - 10 }; P.policy.military = 4; tickTreaty(g, P);
    bloc.treaty = t('treatyBroken').map(x => [x.a[0] === P.id, x.a.includes(a[1]), memoryBetween(g, P.id, a[1]).hostile > 0]);
    return { famine: t('famine').map(x => [x.a, x.p, x.d.cause]), world: t('worldWar').map(x => [x.a.length, x.d.name]), succ: t('succession').map(x => [x.a[0], x.d.died === old.name]), bloc };
  })()`);
  assert(r.famine.length === 1 && r.famine[0][2] === 'drought' && r.famine[0][1].length === 1, 'a famine leaves a record with its province and cause: ' + JSON.stringify(r.famine));
  assert(r.world.length === 1 && r.world[0][0] === 4, 'a world war is recorded with every nation in it: ' + JSON.stringify(r.world));
  assert(r.bloc.join === 1 && r.bloc.ties > 0 && r.bloc.left === 1 && r.bloc.net < 0, 'joining a bloc is goodwill between its members, an expulsion a grievance: ' + JSON.stringify(r.bloc));
  assert(r.bloc.treaty.length === 1 && r.bloc.treaty[0].every(Boolean), 'a disarmament treaty torn up is recorded and remembered as a grievance: ' + JSON.stringify(r.bloc.treaty));
  assert(r.succ.length === 1 && r.succ[0][0] === 2 && r.succ[0][1], 'a ruler\'s death and succession is recorded: ' + JSON.stringify(r.succ));
});

test('save and load round-trip', () => {
  const r = run(`(() => { const g = createGame('save1', { size: 'small' }); setPlayer(g, 0); for (let i = 0; i < 30; i++) { tick(g); g.pending.length = 0; }
    const s = serializeGame(g); const h = deserializeGame(s);
    const same = h.month === g.month && h.world.provinces.every((p, i) => p.owner === g.world.provinces[i].owner) && h.countries[0].leader.name === g.countries[0].leader.name;
    for (let i = 0; i < 12; i++) { tick(h); h.pending.length = 0; }
    return { same, bad: __sane(h), size: s.length }; })()`);
  assert(r.same, 'reloaded game differs');
  assert(r.bad.length === 0, r.bad.join('; '));
  // A tripwire for unexpected growth (saves live in IndexedDB; localStorage, ~5M characters, is the fallback).
  // A tripwire, raised from 650,000 as features added to the save: inventories (4c step 5, three small maps of goods per nation),
  // the approaches from abroad (14e step 4, more news in the capped log), the journal of goals (6.8e5) and the named firms (about 5% of a save),
  // then production methods (14j: each works' method, the works retooling and the player's retooling news, about 3%),
  // and the first batch of new goods (14l step 2: 30 goods instead of 16 in every nation's maps, 14 more kinds of building, 8.25e5),
  // and the services (14m step 1: five more in every nation's maps and five more kinds of building, 8.7e5),
  // and power and fuel (14j step 3: electric power in every nation's maps, three kinds of station, the works changing drives;
  // main stood at 8.9e5 before it, 9.0e5 after; falling water is saved only where there is some),
  // and the families to follow (15d step 7: four households a nation with their stories, in a compact form, about
  // 2.5e4 here, 9.25e5 in all; about 5e4 after twenty years, when their stories are full).
  // Schools, services in politics, freight and embargoes took it to 1.01e6; maps over every good or class of pops are
  // now saved as lists of values without the names (saveReplacer), 8.9e5.
  // Arms in stages (14l step 3) adds three arms goods for one to every nation's maps and each army's arsenal. Spheres of influence add about 2,000 characters (who is in whose
  // sphere, and the table of trade between pairs), and loans with conditions a few fields on each loan.
  // Wave 3 landed together (December 14, 2026): the state a save used to leave out (the save-drift fix), royal
  // matches, know-how spreading along ties, merchant fleets (a fleet and its yards per nation), colonies' ledgers,
  // war aims and peace treaties took this world to 9.61e5.
  // Buildings that wear out (issue 354) add each worn works' wear, and what its owners weigh when they mend.
  assert(r.size < 9.9e5, 'save is too large for local storage: ' + r.size);
});

test('a game loaded mid-month keeps each nation\'s minority share and grievance as the peoples step left them', () => {
  // The land and people they are counted from change after the peoples step within the month (settlers and labour
  // on colonies, famine, reprisals), so counting them again at load gave the next accounts other numbers.
  const r = run(`(() => {
    const out = [];
    for (const [seed, unclaimed] of [['mino-a', 'none'], ['col-x2', 'much']]) {
      const L = createGame(seed, { size: 'small', unclaimed }); setPlayer(L, 0);
      for (let i = 0; i < 18; i++) { tick(L); L.pending.length = 0; }
      for (let k = 0; k < 2; k++) {
        for (let i = 0; i < 2; i++) stepGame(L);
        const B = copyGame(L), R = deserializeGame(serializeGame(L));
        for (const c of L.countries) if (c.alive) {
          const b = B.countries[c.id], q = R.countries[c.id];
          if (b._minority !== c._minority || b._grievance !== c._grievance) out.push(seed + ' exact ' + c.name + ': ' + c._minority + ' / ' + b._minority);
          if (Math.abs(q._minority - c._minority) > 1e-6 || Math.abs(q._grievance - c._grievance) > 1e-6) out.push(seed + ' normal ' + c.name + ': ' + c._minority + ' / ' + q._minority);
        }
        for (let i = 0; i < 6; i++) stepGame(L);
        L.pending.length = 0;
      }
    }
    return out; })()`);
  assert(!r.length, 'a mid-month load should keep the minority shares the live game reads: ' + r.slice(0, 3).join('; '));
});

test('a loaded game goes on exactly as the game played through', () => {
  // A save loses nothing the next months read: a game loaded from an exact save (every number as it is) steps on
  // to the same game, number for number, for two years: from a save at the end of a month and from one made
  // mid-month, in a world with wars. A normal save rounds its numbers to six digits (for size): its game goes on
  // very nearly as the live one (before this, they drifted 1 to 4% apart within a year, up to 38% late in a game).
  const r = run(`(() => {
    const canon = v => { if (!v || typeof v !== 'object') return v; if (Array.isArray(v)) return v.map(canon); const o = {}; for (const k of Object.keys(v).sort()) o[k] = canon(v[k]); return o; };
    const state = g => JSON.stringify(canon(JSON.parse(serializeGame(g, { exact: true }))));
    const firstDiff = (a, b) => { const A = JSON.parse(a), B = JSON.parse(b), d = []; const w = (x, y, p) => { if (d.length > 4 || x === y) return; if (typeof x !== 'object' || typeof y !== 'object' || !x || !y) { d.push(p + ': ' + JSON.stringify(x) + ' vs ' + JSON.stringify(y)); return; } for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) w(x[k], y[k], p + '.' + k); }; w(A, B, ''); return d.join('; '); };
    const out = [];
    for (const [seed, weeks] of [['exact-a', 0], ['e4', 1]]) {
      const L = createGame(seed, { size: 'small' }); setPlayer(L, 0);
      for (let i = 0; i < 24; i++) {
        // A world with a war: if none has broken out by its second year, two neighbours (neither the player) go to war.
        if (i === 12 && seed === 'exact-a' && !L.stats.wars) {
          const a = L.countries.find(c => c.alive && c.id !== L.player && getNeighbors(L, c.id).some(n => n !== L.player && L.countries[n].alive));
          if (a) declareWar(L, a.id, getNeighbors(L, a.id).find(n => n !== L.player && L.countries[n].alive));
        }
        tick(L); L.pending.length = 0;
      }
      for (let i = 0; i < weeks; i++) stepGame(L);
      const B = copyGame(L), R = deserializeGame(serializeGame(L)), R2 = deserializeGame(serializeGame(L));
      let diverged = null;
      for (let m = 1; m <= 24 && !diverged; m++) {
        for (const g of [L, B]) { for (let w = 0; w < 4; w++) stepGame(g); g.pending.length = 0; }
        if (m <= 12) for (const g of [R, R2]) { for (let w = 0; w < 4; w++) stepGame(g); g.pending.length = 0; }
        if (m % 3 === 0) { const a = state(L), b = state(B); if (a !== b) diverged = 'month +' + m + ': ' + firstDiff(a, b); }
      }
      out.push({ seed, weeks, diverged, wars: L.stats.wars, twins: state(R) === state(R2) });
    }
    // The normal save, a year on, against the live game.
    const L = createGame('exact-b', { size: 'small' }); setPlayer(L, 0);
    for (let i = 0; i < 24; i++) { tick(L); L.pending.length = 0; }
    const R = deserializeGame(serializeGame(L));
    for (let i = 0; i < 12; i++) for (const g of [L, R]) { tick(g); g.pending.length = 0; }
    const gap = Math.max(...L.countries.filter(c => c.alive && c.gdp > 0).map(c => Math.abs(R.countries[c.id].gdp / c.gdp - 1)));
    return { out, gap }; })()`);
  for (const o of r.out) {
    assert(!o.diverged, `${o.seed} (saved ${o.weeks} weeks into a month): the loaded game parted from the live one at ${o.diverged}`);
    assert(o.twins, `${o.seed}: two games loaded from one save should stay the same`);
  }
  assert(r.out.some(o => o.wars > 0), 'one of the worlds should have had a war: ' + JSON.stringify(r.out.map(o => o.wars)));
  assert(r.gap < 0.01, 'a game loaded from a normal save should stay within 1% of the live game a year on: ' + (r.gap * 100).toFixed(3) + '%');
});

// Maps over every good or class of pops are saved as lists ({$g}/{$p}) under the names the save was written with
// (keys.g, keys.p). A save written when the game had other goods must come back with its own goods by name and be
// migrated as before, never with "$g" left where the goods should be.
test('compact saves: maps come back under the names they were saved with, whatever the goods are today', () => {
  const r = run(`(() => { const g = createGame('compact1', { size: 'small', countries: 8 }); setPlayer(g, 0); for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const s = serializeGame(g), raw = JSON.parse(s), d = readSave(s);
    const stray = o => { let n = 0; const walk = v => { if (v && typeof v === 'object') { if (!Array.isArray(v) && ('$g' in v || '$p' in v)) n++; for (const k in v) walk(v[k]); } }; walk(o); return n; };
    const out = { compact: s.includes('"$g"') && s.includes('"$p"'), keys: JSON.stringify(raw.keys) === JSON.stringify({ g: GOOD_KEYS, p: POP_KEYS }),
      read: stray(d) === 0 && !('keys' in d) && Object.keys(d.worldMarket.prices).join() === GOOD_KEYS.join() && Object.keys(d.provEcon[0].pops).join() === POP_KEYS.join() };
    // Each list in the raw save, with the names it stands for.
    const lists = (o, f) => { if (o && typeof o === 'object') { if (!Array.isArray(o) && Array.isArray(o.$g) && Object.keys(o).length === 1) f(o); for (const k in o) lists(o[k], f); } };
    const fine = h => { for (let i = 0; i < 3; i++) { tick(h); h.pending.length = 0; } const c = h.countries[0];
      return { stray: stray(h.countries) + stray(h.worldMarket), goods: GOOD_KEYS.every(k => k in h.worldMarket.prices && k in c.econ.prices && isFinite(c.econ.prices[k])) && !('$g' in c.econ.prices), treasury: c.treasury, bad: __sane(h) }; };
    // 1. Written when the game had none of the first batch of new goods (14l): the save's list of goods is shorter
    //    than today's. Its maps come back with the goods it had, and the old-save step lays the rest down.
    { const o = JSON.parse(s), drop = new Set(NEW_GOODS), idx = o.keys.g.map((k, i) => drop.has(k) ? -1 : i).filter(i => i >= 0);
      o.keys.g = idx.map(i => o.keys.g[i]); lists(o, m => { m.$g = idx.map(i => m.$g[i]); });
      // (A raw save holds each building as a list of values: buildingFromSave reads one.)
      for (const e of o.provEcon) { if (e.res) { delete e.res.salt; delete e.res.sulfur; delete e.res.stone; } e.b = e.b.map(buildingFromSave).filter(b => !NEW_GOODS.includes(Object.keys(BUILDINGS[b.t].out)[0])); }
      const h = deserializeGame(JSON.stringify(o));
      out.fewer = Object.assign({ grain: h.worldMarket.prices.grain === d.worldMarket.prices.grain && h.countries[0].econ.S.steel === d.countries[0].econ.S.steel, salt: h.worldMarket.prices.salt === GOODS.salt.base }, fine(h)); }
    // 2. Written with the goods in another order: values follow their names, not their places.
    { const o = JSON.parse(s), i = o.keys.g.indexOf('grain'), j = o.keys.g.indexOf('steel');
      const sw = a => { const t = a[i]; a[i] = a[j]; a[j] = t; };
      sw(o.keys.g); lists(o, m => sw(m.$g));
      const h = deserializeGame(JSON.stringify(o)), base = deserializeGame(s);
      out.order = GOOD_KEYS.every(k => h.worldMarket.prices[k] === base.worldMarket.prices[k] && h.countries[0].econ.S[k] === base.countries[0].econ.S[k]); }
    // 3. A list one value short of its names is a damaged save: the load stops, and says so.
    { const o = JSON.parse(s); o.worldMarket.prices.$g.pop();
      try { deserializeGame(JSON.stringify(o)); out.damaged = 'loaded'; } catch (e) { out.damaged = String(e.message); } }
    // 4. Written by the compact form before it carried its names (today's lists), and a save from before the compact form.
    { const o = JSON.parse(s); delete o.keys; out.noKeys = fine(deserializeGame(JSON.stringify(o))); }
    out.named = fine(deserializeGame(JSON.stringify(d)));
    return out; })()`);
  assert(r.compact && r.keys, 'a save keeps its maps as lists and the names they stand for');
  assert(r.read, 'readSave gives every map back under its names, and nothing of the compact form');
  assert(r.fewer.grain && r.fewer.salt, 'a save with fewer goods than the game keeps its own by name and gets the rest: ' + JSON.stringify(r.fewer));
  for (const [k, x] of [['fewer', r.fewer], ['noKeys', r.noKeys], ['named', r.named]]) {
    assert(x.stray === 0 && x.goods && isFinite(x.treasury) && x.treasury != null, k + ': every map is under its names after loading and the books add up: ' + JSON.stringify(x));
    assert(x.bad.length === 0, k + ': ' + x.bad.join('; '));
  }
  assert(r.order, 'values follow the names they were saved under, not their places in the list');
  assert(/damaged/.test(r.damaged), 'a list that does not fit its names stops the load: ' + r.damaged);
});

test('a save from before the new goods (14l) loads with their industries laid down and no slump', () => {
  const r = run(`(() => { const g = createGame('old14l', { size: 'small', countries: 8 }); setPlayer(g, 0); for (let i = 0; i < 24; i++) { tick(g); g.pending.length = 0; }
    // Make the save look like one from before the first batch: no new goods, resources or buildings.
    const d = readSave(serializeGame(g));
    // The same save with the new goods kept, played on as the yardstick (the world may have a slump of its own).
    const same = deserializeGame(JSON.stringify(d));
    for (let i = 0; i < 12; i++) { tick(same); same.pending.length = 0; }
    const strip = o => { if (o && typeof o === 'object') { if (!Array.isArray(o) && 'grain' in o && 'steel' in o) for (const k of NEW_GOODS) delete o[k]; for (const k in o) strip(o[k]); } };
    strip(d.countries); strip(d.worldMarket);
    for (const e of d.provEcon) { if (e.res) { delete e.res.salt; delete e.res.sulfur; delete e.res.stone; } e.b = e.b.filter(b => !NEW_GOODS.includes(Object.keys(BUILDINGS[b.t].out)[0])); }
    // The whole world's output, not one nation's: a war that goes the other way in the stripped copy moves land and
    // output between nations (one nation lost 3 of 8 provinces this way), which is chance, not an old save's slump.
    const world = G => G.countries.reduce((s, c) => s + (c.gdp || 0), 0);
    const h = deserializeGame(JSON.stringify(d)), gdp0 = world(h);
    const lv = {}; for (const p of h.world.provinces) for (const b of p.buildings || []) lv[b.t] = (lv[b.t] || 0) + b.level;
    for (let i = 0; i < 12; i++) { tick(h); h.pending.length = 0; }
    const dear = NEW_GOODS.filter(k => h.worldMarket.prices[k] > GOODS[k].base * 2);
    return { lv, dear, gdp0, gdp: world(h), gdpSame: world(same), bad: __sane(h) }; })()`);
  assert(r.bad.length === 0, r.bad.join('; '));
  for (const t of ['saltWorks', 'sawmill', 'cementWorks', 'chemicalWorks', 'cannery', 'tailor']) assert(r.lv[t] > 0, 'an old save should get its ' + t + ': ' + JSON.stringify(r.lv));
  assert(r.dear.length <= 2, 'the new goods should not sit at the price ceiling a year on: ' + r.dear.join(', '));
  assert(r.gdp > r.gdpSame * 0.9, 'an old save should not fall into a slump of its own: ' + r.gdp0 + ' → ' + r.gdp + ' (the same save with the new goods: ' + r.gdpSame + ')');
});

test('services (14m step 1): done at home by real hands, never traded or stocked, empty shops earn nothing', () => {
  const r = run(`(() => {
    const g = createGame('svc14m', { size: 'small' }); setPlayer(g, 0);
    for (let i = 0; i < 60; i++) { tick(g); g.pending.length = 0; }
    const A = g.countries.filter(c => c.alive && c.pop > 0);
    let traded = 0, stocked = 0, levels = 0, staffed = 0, badPrice = 0;
    for (const c of A) for (const k of SERVICE_GOODS) {
      const E = c.econ;
      // A nation born since the last market (a secession) has no bloc trade yet.
      traded += (E.exports[k] || 0) + (E.imports[k] || 0) + ((E.blocEx && E.blocEx[k]) || 0) + ((E.blocIm && E.blocIm[k]) || 0);
      stocked += (E.inv && E.inv[k]) || 0;
      if (!(E.prices[k] > 0 && isFinite(E.prices[k]))) badPrice++;
    }
    for (const p of g.world.provinces) for (const b of p.buildings || []) if (BUILDINGS[b.t].kind === 'Services') { levels += b.level; staffed += b.staff > 0.5 ? 1 : 0; }
    const c = A[0], ban = toggleExportBan(g, c, 'retail');
    // Shops nobody needs: a nation with twice the shops it can use is paid for half of what they could sell.
    const E = c.econ, shopsBefore = E._invCf.retail;
    const cap = provincesOf(g, c.id).find(p => p.buildings.some(b => b.t === 'shops'));
    // Twice the shops the nation can use, with the hands to staff them (so they do serve: no customers come).
    const sb = cap.buildings.find(b => b.t === 'shops'), add = Math.ceil(E.D.retail / (BUILDINGS.shops.out.retail * E.prod) * 2);
    const payBefore = sb.wb, vaBefore = sb.va;
    sb.level += add; for (const k in SHOP_JOBS) cap.pops[k] += SHOP_JOBS[k] * add;
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const S = servicesSummary(g, c);
    // What the customers paid is what the shops took: quantity sold equals quantity bought, for every service.
    const leak = Math.max(...SERVICE_GOODS.map(k => Math.abs(E.S[k] * E._invCf[k] - E.D[k] * E.fulfill[k]) / Math.max(1e-9, E.D[k])));
    // A service short at home is explained as such, not by the world market.
    const f0 = E.fulfill.medicine; E.fulfill.medicine = 0.5; const why = shortageCauses(g, c, GOOD_KEYS.indexOf('medicine')).map(x => x.key).join(); E.fulfill.medicine = f0;
    return { why, payBefore, payAfter: sb.wb, vaBefore, vaAfter: sb.va, leak, traded, stocked, levels, staffed, badPrice, ban: ban.ok, shopsBefore, shopsAfter: E._invCf.retail, share: S.share, rows: S.rows.length, bad: __sane(g) };
  })()`);
  assert(r.bad.length === 0, r.bad.join('; '));
  assert(r.traded === 0, 'services should never cross a border: ' + r.traded);
  assert(r.stocked === 0, 'services should never be held in stock: ' + r.stocked);
  assert(r.levels > 20 && r.staffed > 5, 'shops, carriers and the rest should stand and be staffed: ' + r.levels + ' levels');
  assert(r.badPrice === 0, 'service prices should stay finite');
  assert(!r.ban, 'a service cannot be banned from export');
  assert(r.shopsAfter < r.shopsBefore * 0.8, 'empty shops should not be paid for customers they never had: ' + r.shopsBefore + ' → ' + r.shopsAfter);
  assert(r.vaAfter < r.vaBefore * 0.8 && r.payAfter < r.payBefore, 'the shops\' takings and their hands\' pay per level should fall with the customers per shop: ' + [r.vaBefore, r.vaAfter, r.payBefore, r.payAfter]);
  assert(r.why === 'localshort', 'a service short at home should be explained by its own premises and hands: ' + r.why);
  assert(r.leak < 1e-6, 'what customers buy of a service is what its sellers are paid for: ' + r.leak);
  assert(r.share > 0.01 && r.share < 0.6 && r.rows === 5, 'the share at work in services: ' + r.share);
});

test('services in politics (14m step 3): shopkeepers, professionals and clerks weigh by trade, pay and jobs; the clerks\' union strikes', () => {
  const r = run(`(() => {
    const g = createGame('svc14m3', { size: 'small', countries: 10 }); setPlayer(g, 0);
    for (let i = 0; i < 72; i++) { tick(g); g.pending.length = 0; }
    const A = g.countries.filter(c => c.alive && c.pop > 0);
    const out = { read: 0, nations: A.length, sumBad: 0, ownersOut: 0, ownersBack: 0, planned: [], strikeCut: null, raise: null, saved: null };
    for (const c of A) {
      if (c.svcPol && c.svcPol.t && c.svcPol.share) out.read++;
      const cl = interestClout(c); const s = Object.values(cl).reduce((a, b) => a + b, 0);
      if (!(Math.abs(s - 1) < 1e-9) || Object.values(cl).some(v => !(v >= 0))) out.sumBad++;
      // The owners leave the business group's flat 40 a head and come back by income and the jobs they give.
      const on = interestCloutRaw(c), keep = svcCloutAdjust; svcCloutAdjust = () => null; const off = interestCloutRaw(c); svcCloutAdjust = keep;
      let owners = 0, back = 0; for (const k in (on.blocs || {})) { const B = on.blocs[k]; if (B.role === 'owners') { owners += B.n * SVC_POL.OWNER_W; back += B.f.business || 0; } }
      out.ownersOut += owners; out.ownersBack += back;
      // What business loses is the owners' flat weight less what comes back to it (owners and clerks who earn like it).
      let bizBack = 0; for (const k in (on.blocs || {})) bizBack += on.blocs[k].f.business || 0;
      out.identity = Math.max(out.identity || 0, Math.abs((off.t.business - on.t.business) - (owners - bizBack)) / Math.max(1, off.t.business));
      // A planned economy takes the owners' shops: a group holding shopkeepers likes it less for it.
      if (c.laws.economy !== 'planned' && on.blocs && on.blocs['retail:owners'] && c.svcPol.t.retail.P > 0)
        out.planned.push([svcIncomeChange(c, c.svcPol, 'retail', 'owners', 'economy', 'planned'), lawPreference(c, 'economy', 'planned', 'intelligentsia') - ((LAW_CATS.economy.opts.planned.fx.intelligentsia || 0) - (LAW_CATS.economy.opts[c.laws.economy].fx.intelligentsia || 0)), svcLawPull(c, 'economy', 'planned', 'intelligentsia')]);
    }
    // A strike: the struck share of the banks stands shut for a month, their pay lost, and is settled with a raise.
    const c = A.find(x => x.svcPol && x.svcPol.t.finance.cl > 50 && x.laws.labor === 'unions') || A.find(x => x.svcPol && x.svcPol.t.finance.cl > 50);
    if (c) {
      // Each nation's list of its provinces is rebuilt on load and once a month; a province lost in a battle since
      // leaves the live list stale until then, so it is brought up to date before the two are compared.
      refreshCores(g);
      const json = serializeGame(g), g2 = deserializeGame(json);
      const c2 = g2.countries[c.id];
      out.saved = JSON.stringify(c2.svcPol) === JSON.stringify(JSON.parse(JSON.stringify(c.svcPol, saveReplacer))) && Math.abs(interestClout(c2).intelligentsia - interestClout(c).intelligentsia) < 1e-4;
      const banks = G => G.world.provinces.filter(p => p.owner === c.id).flatMap(p => p.buildings.filter(b => b.t === 'bank'));
      const wb0 = banks(g2).map(b => b.wb);
      c2.laws.labor = 'unions'; c2.laws.assembly = 'protected'; c.laws.labor = 'unions'; c.laws.assembly = 'protected';
      c2.clerkUnion.strike = { t: 'finance', s: 0.5, claim: 0.06, m: g2.month, law: 'unions', asm: 'protected', n: 1 };
      tick(g); g.pending.length = 0; tick(g2); g2.pending.length = 0;
      const B1 = banks(g), B2 = banks(g2);
      const st = arr => arr.reduce((a, b) => a + b.staff * b.level, 0);
      out.strikeCut = st(B2) / Math.max(1e-9, st(B1));
      out.svcWages = [g.countries[c.id].svcPol.t.finance.W, g2.countries[c.id].svcPol.t.finance.W];
      out.raise = B2.length ? B2.reduce((a, b, i) => a + b.wb / Math.max(1e-9, B1[i].wb), 0) / B2.length : null;
      out.last = c2.clerkUnion.lastStrike && c2.clerkUnion.lastStrike.won;
    }
    out.bad = __sane(g);
    return out;
  })()`);
  assert(r.bad.length === 0, r.bad.join('; '));
  assert(r.read === r.nations, 'every nation, the AI\'s too, reads its shops and offices each month: ' + r.read + '/' + r.nations);
  assert(r.sumBad === 0, 'clout should still be shares that sum to one');
  assert(r.ownersOut > 0 && r.ownersBack < r.ownersOut * 0.8, 'the services\' owners should no longer weigh as industrialists: ' + [r.ownersOut, r.ownersBack]);
  assert(r.identity < 1e-9, 'business loses exactly the owners\' flat weight less what its income brings back: ' + r.identity);
  assert(r.planned.length > 0 && r.planned.every(x => x[0] === -1 && Math.abs(x[1] - x[2]) < 1e-9), 'a planned economy takes the shopkeepers\' takings, and the groups holding them weigh it in their preference: ' + JSON.stringify(r.planned));
  assert(r.strikeCut != null && r.strikeCut < 0.65 && r.strikeCut > 0.35, 'a strike by half the bank clerks should shut about half the banks for the month: ' + r.strikeCut);
  assert(r.svcWages[1] < r.svcWages[0] * 0.75, 'the struck banks\' hands should go unpaid for the month: ' + r.svcWages);
  assert(r.last > 0 && r.raise > 1.01, 'under free unions the strike should end with a raise for the banks\' pay: ' + [r.last, r.raise]);
  assert(r.saved, 'the reading of the shops and offices and the union should survive a save');
});

test('a save from before the services (14m) loads with shops and carriers laid down and no slump', () => {
  const r = run(`(() => {
    const g = createGame('old14m', { size: 'small', countries: 8 }); setPlayer(g, 0); for (let i = 0; i < 24; i++) { tick(g); g.pending.length = 0; }
    const d = readSave(serializeGame(g));
    const same = deserializeGame(JSON.stringify(d));
    for (let i = 0; i < 12; i++) { tick(same); same.pending.length = 0; }
    const strip = o => { if (o && typeof o === 'object') { if (!Array.isArray(o) && 'grain' in o && 'steel' in o) for (const k of SERVICE_GOODS) delete o[k]; for (const k in o) strip(o[k]); } };
    strip(d.countries); strip(d.worldMarket);
    for (const e of d.provEcon) e.b = e.b.filter(b => BUILDINGS[b.t].kind !== 'Services');
    const h = deserializeGame(JSON.stringify(d)), c = h.countries[0];
    const lv = {}; for (const p of h.world.provinces) for (const b of p.buildings || []) if (BUILDINGS[b.t].kind === 'Services') lv[b.t] = (lv[b.t] || 0) + b.level;
    for (let i = 0; i < 12; i++) { tick(h); h.pending.length = 0; }
    const dear = SERVICE_GOODS.filter(k => c.econ.prices[k] > GOODS[k].base * 3);
    return { lv, dear, gdp: c.gdp, gdpSame: same.countries[0].gdp, bad: __sane(h) }; })()`);
  assert(r.bad.length === 0, r.bad.join('; '));
  for (const t of ['shops', 'haulage']) assert(r.lv[t] > 0, 'an old save should get its ' + t + ': ' + JSON.stringify(r.lv));
  assert(r.dear.length <= 1, 'the services should not sit at the price ceiling a year on: ' + r.dear.join(', '));
  assert(r.gdp > r.gdpSame * 0.9, 'an old save should not fall into a slump: ' + r.gdp + ' vs ' + r.gdpSame);
});

test('a save from before both the new goods and the services gets its shops and doctors too (issue 318)', () => {
  const r = run(`(() => {
    const g = createGame('old14l', { size: 'small', countries: 8 }); setPlayer(g, 0); for (let i = 0; i < 24; i++) { tick(g); g.pending.length = 0; }
    const d = readSave(serializeGame(g));
    const gone = new Set(SERVICE_GOODS.concat(NEW_GOODS)), made = new Set([...gone].map(k => PRODUCER_OF[k]));
    const strip = o => { if (o && typeof o === 'object') { if (!Array.isArray(o) && 'grain' in o && 'steel' in o) for (const k of gone) delete o[k]; for (const k in o) strip(o[k]); } };
    strip(d.countries); strip(d.worldMarket);
    for (const e of d.provEcon) e.b = e.b.filter(b => !made.has(b.t));
    const h = deserializeGame(JSON.stringify(d));
    const lv = {}; for (const p of h.world.provinces) for (const b of p.buildings || []) if (BUILDINGS[b.t].kind === 'Services') lv[b.t] = (lv[b.t] || 0) + b.level;
    return { lv, bad: __sane(h) }; })()`);
  assert(r.bad.length === 0, r.bad.join('; '));
  for (const t of ['shops', 'practice', 'haulage']) assert(r.lv[t] > 0, 'a save older than the new goods should get its ' + t + ' too: ' + JSON.stringify(r.lv));
});

test('a nation restored after annexation starts afresh: no plan, change of state or waits from its dead predecessor', () => {
  const r = run(`(() => {
    const g = createGame('rv1', { size: 'small', countries: 8 }); setPlayer(g, 0); leaveNation(g);
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const X = g.countries.find(c => c.alive && c.id !== 0 && c.provinceCount >= 3), Y = g.countries.find(c => c.alive && c.id !== X.id && c.id !== 0);
    X.laws.economy = 'planned';
    const fyp = startFiveYearPlan(g, X, Object.keys(FIVE_YEAR_PLANS)[0]);
    X.stability = 60; X.lastRegimeTry = null;
    const bid = startRegimeBid(g, X, GOV_ORDER.find(k => k !== X.gov));
    X.removalAt = g.month; X.regency = { months: 3 }; X.refHome = { 1: g.month + 12 };
    for (const p of g.world.provinces.filter(p => p.owner === X.id)) transferProvince(g, p.id, Y.id);
    const res = releaseNation(g, Y.id, X.id, { gov: 'communist' });
    return { started: fyp.ok && bid.ok, ok: res.ok, alive: X.alive, left: ['fyp', 'fypResult', 'regimeBid', 'lastRegimeTry', 'removalAt', 'regency', 'refHome'].filter(k => X[k] != null) };
  })()`);
  assert(r.started && r.ok && r.alive, 'set-up: the plan and the bid start and the nation is restored: ' + JSON.stringify(r));
  assert(!r.left.length, 'the restored nation should not inherit ' + r.left.join(', '));
});

test('ruling houses of a nation that is annexed fall into exile and leave office; its political families are forgotten', () => {
  const r = run(`(() => {
    let g, si = 0; do { g = createGame('hd' + (si++), { size: 'small', countries: 8 }); } while (!g.countries.some(c => c.gov === 'absMonarchy') && si < 40); setPlayer(g, 0); leaveNation(g);
    tick(g); g.pending.length = 0;
    const pol = g.countries.find(c => c.alive && c.gov !== 'absMonarchy' && c.gov !== 'constMonarchy'), roy = g.countries.find(c => c.alive && c.gov === 'absMonarchy');
    const annex = c => { const to = g.countries.find(o => o.alive && o.id !== c.id); for (const p of g.world.provinces.filter(p => p.owner === c.id)) transferProvince(g, p.id, to.id); };
    const K = g.kin, housesOf = id => (K.bySeat[id] || []).map(h => K.houses[h]).filter(Boolean);
    const had = { pol: housesOf(pol.id).length, roy: housesOf(roy.id).filter(h => h.kind === 'royal' && h.status === 'reigning').length };
    annex(pol); annex(roy);
    for (let i = 0; i < 26; i++) { tick(g); g.pending.length = 0; }
    const royal = housesOf(roy.id).filter(h => h.kind === 'royal');
    return { had, alive: [pol.alive, roy.alive], polLeft: housesOf(pol.id).filter(h => h.kind === 'political').length,
      royal: royal.map(h => h.status), inOffice: [pol.id, roy.id].flatMap(id => housesOf(id)).flatMap(h => h.members).filter(id => K.people[id] && K.people[id].charId != null).length };
  })()`);
  assert(r.had.pol > 0 && r.had.roy > 0 && !r.alive[0] && !r.alive[1], 'set-up: both nations had houses and are gone: ' + JSON.stringify(r));
  assert(r.polLeft === 0, 'the political families of a dead nation are forgotten within the year: ' + JSON.stringify(r));
  assert(r.royal.length && r.royal.every(s => s !== 'reigning'), 'a royal house cannot reign in a nation that no longer exists: ' + JSON.stringify(r));
  assert(r.inOffice === 0, 'nobody holds office in a nation that no longer exists: ' + JSON.stringify(r));
});

test('a budget bill dies with the government that put it: a coup does not pass the old parliament\'s bill', () => {
  const r = run(`(() => {
    const g = createGame('gb1', { size: 'small', countries: 8 }); setPlayer(g, 0); const c = g.countries[0];
    if (c.gov !== 'democracy') changeGovernment(g, c, 'democracy', 'reform', { keepLeader: true });
    for (let i = 0; i < 14; i++) { tick(g); g.pending.length = 0; }
    c.policy.welfare = budgetSlider(g, c, 'welfare', c.policy.welfare + 3);
    budgetAction(g, 'propose');
    const S = c.budgetBill && budgetSupport(g, c, budgetDraftPolicy(c, c.budgetBill.to)), against = S && S.voters.find(x => !x.yes);
    if (against) budgetAction(g, 'promise', against.id);
    const put = !!c.budgetBill;
    c.budgetLostVote = g.month;
    changeGovernment(g, c, 'junta', 'coup', {});
    return { put, bill: c.budgetBill, lost: c.budgetLostVote, pending: (c.promises || []).filter(p => p.pending).length };
  })()`);
  assert(r.put, 'set-up: the democracy puts a budget bill');
  assert(r.bill == null && r.lost == null && r.pending === 0, 'the coup should end the bill, its promises and the lost vote: ' + JSON.stringify(r));
});

test('named firms of an annexed nation: their cash goes with the land to the new owners\' savings, not into thin air', () => {
  const r = run(`(() => {
    const g = createGame('fd', { size: 'small', countries: 12 }); setPlayer(g, 0);
    for (let i = 0; i < 36; i++) { tick(g); g.pending.length = 0; }
    const v = g.countries.filter(c => c.alive && c.id !== 0 && (c.firms || []).some(f => f.cash > 0)).sort((a, b) => a.provinceCount - b.provinceCount)[0];
    if (!v) return { none: true };
    const T = g.countries.find(c => c.alive && c.id !== v.id && c.id !== 0);
    const cash = v.firms.reduce((s, f) => s + Math.max(0, f.cash || 0), 0);
    for (const p of g.world.provinces.filter(p => p.owner === v.id)) transferProvince(g, p.id, T.id);
    const pool0 = T.econ.investPool;
    tickFirms(g);
    return { alive: v.alive, firms: v.firms.length, cash, gain: T.econ.investPool - pool0 };
  })()`);
  assert(!r.none && !r.alive && r.firms === 0 && r.cash > 0, 'set-up: a nation with firm cash is annexed: ' + JSON.stringify(r));
  assert(r.gain >= r.cash * 0.999, 'the firms\' cash should reach the new owners\' savings: ' + JSON.stringify(r));
});

test('ruling houses: families live on their own stream, keep their own records, and survive saves', () => {
  const r = run(`(() => {
    const play = (g, n) => { for (let i = 0; i < n; i++) { tick(g); g.pending.length = 0; } };
    const g = createGame('houses1', {}); setPlayer(g, 0); play(g, 120);
    const K = g.kin, H = Object.values(K.houses), P = Object.values(K.people);
    // Every monarch is in a house, and parents are older than their children.
    const monarchs = g.countries.filter(c => c.alive && (c.gov === 'absMonarchy' || c.gov === 'constMonarchy'));
    const housed = monarchs.every(c => personOfChar(g, houseSeatsOf(c).ruler));
    const badAge = P.filter(p => [p.father, p.mother].some(id => K.people[id] && K.people[id].born > p.born - 15 * RHYTHM.YEAR)).length;
    // Children are born (a second world as well, so one world's quiet decade does not decide it).
    const g2 = createGame('houses1b', { countries: 14 }); play(g2, 120);
    const births = P.filter(p => p.born > 0).length + Object.values(g2.kin.people).filter(p => p.born > 0).length;
    // The records are data with a sentence written when read, and the store is capped apart from the chronicle.
    const texts = K.records.every(x => typeof houseRecordText(g, x) === 'string' && houseRecordText(g, x).length > 0);
    const capped = K.records.length <= HOUSE.RECORDS_KEEP && !('log' in K);
    const h = deserializeGame(serializeGame(g));
    const kept = Object.keys(h.kin.people).length === P.length && Object.keys(h.kin.houses).length === H.length && h.kin.records.length === K.records.length;
    // The families' own random stream carries on from where it was (the world itself rounds on saving).
    const sameAfter = h.kin.rs === g.kin.rs && kinRng(h).getState() === kinRng(g).getState() && Object.values(h.kin.people).every(p => Array.isArray(p.children) && 'spouse' in p);
    play(h, 24);
    // A save from before step 2 (sentences in kin.log) loads, its lines kept as notes.
    const old = readSave(serializeGame(g)); old.kin.log = [{ m: 3, h: H[0].id, text: 'An old line.' }]; delete old.kin.records;
    const o = deserializeGame(JSON.stringify(old));
    const oldSave = o.kin.records.length === 1 && houseRecordText(o, o.kin.records[0]) === 'An old line.';
    return { housed, badAge, births, texts, capped, kept, sameAfter, oldSave, royal: H.filter(x => x.kind === 'royal').length, people: P.length }; })()`);
  assert(r.housed, 'a monarch has no house');
  assert(r.badAge === 0, 'parents younger than 15 at a birth: ' + r.badAge);
  assert(r.births > 0, 'no children were born in ten years in two worlds');
  assert(r.texts, 'every house record should read as a sentence');
  assert(r.capped, 'the house records should be capped and the old log gone');
  assert(r.kept, 'saves should keep every house, person and record');
  assert(r.sameAfter, 'a save should keep the families\' random stream and every field');
  assert(r.oldSave, 'a save from before step 2 should keep its family news');
  console.log('    royal houses', r.royal, '; people tracked', r.people, '; births in ten years', r.births);
});

test('ruling houses step 2: the crown passes to the next in line of the house, a child reigns through a regent, and with no one of the blood the throne is fought over', () => {
  const r = run(`(() => {
    const play = (g, n) => { for (let i = 0; i < n; i++) { tick(g); g.pending.length = 0; } };
    // An absolute monarchy, AI-run (a nation other than the player's): the same rule for everyone.
    const g = createGame('houses2', { countries: 14 }); setPlayer(g, 0); play(g, 1);
    const c = g.countries.find(x => x.alive && x.id !== 0 && x.gov !== 'absMonarchy' && x.gov !== 'constMonarchy') || g.countries[1];
    changeGovernment(g, c, 'absMonarchy', 'coup'); play(g, 1);
    const K = g.kin, R = personOfChar(g, c.leader), h = kinHouse(g, R.house);
    const royal = h && h.kind === 'royal' && h.status === 'reigning';
    // The heir is the first in line, a member of the house, not a stranger.
    const line = lineOfSuccession(g, h, c, 8);
    const heirP = c.heir ? personOfChar(g, c.heir) : null;
    const heirFirst = !c.heir ? line.length === 0 : !!heirP && heirP.house === h.id && line[0] && line[0].id === heirP.id;
    // Sons before daughters, elder before younger, among the ruler's own children.
    const kids = R.children.map(id => K.people[id]).filter(p => p && p.died == null && p.house === h.id);
    const order = line.filter(p => kids.includes(p));
    const ordered = order.every((p, i) => i === 0 || (order[i - 1].female < p.female) || (order[i - 1].female === p.female && order[i - 1].born <= p.born));
    // Make sure there is a son of 30 and a daughter of 10, then the king dies: the son takes the throne.
    const Y = RHYTHM.YEAR;
    let wife = kinPerson(g, R.spouse); if (!wife) wife = makeSpouse(g, R, R.born);
    const fa = R.female ? wife : R, mo = R.female ? R : wife;
    for (const id of R.children) { const k = K.people[id]; if (k && k.died == null) { k.died = g.month; } }
    const son = birth(g, h, fa, mo, g.month - 30 * Y, false), girl = birth(g, h, fa, mo, g.month - 10 * Y, true);
    c.heir = null; syncHeir(g, c, true);
    const sonHeir = c.heir && personOfChar(g, c.heir) === son;
    const king = c.leader;
    leaderDies(g, c);
    const sonKing = personOfChar(g, c.leader) === son && c.leader.age === 30 && !c.regency;
    const recorded = houseRecordsOf(g, { t: 'succession', h: h.id }).some(x => x.who[0] === son.id && x.who[1] === R.id);
    // (by the person, not the name: a son may carry his father's name with a numeral)
    const dead = R.died === g.month && personOfChar(g, c.leader) !== R && c.leader !== king;
    // His half-sister (the old king's daughter) or his own child is heir now, from the house.
    const next = c.heir ? personOfChar(g, c.heir) : null;
    const heirFromHouse = !!next && next.house === h.id;
    // The young king dies with only his sister of ten in line: a regency under the chief minister.
    for (const id of son.children) { const k = K.people[id]; if (k) k.died = g.month; }
    for (const p of livingMembers(g, h)) if (p !== son && p !== girl) p.died = g.month;
    c.heir = null; syncHeir(g, c, true);
    const chief = c.cabinet.chief;
    leaderDies(g, c);
    const regency = !!c.regency && c.monarch && personOfChar(g, c.monarch) === girl && c.gov === 'absMonarchy' && (!chief || c.leader === chief) && leaderTitle(c) === 'Regent';
    const seat = houseSeatsOf(c), seatOk = seat.ruler === c.monarch && seat.regent === c.leader;
    const mandate = mandateParts(g, c).some(p => /regency/.test(p[0]) && p[1] < 0);
    const legit = regimeLegitimacyParts(g, c).parts.some(p => /child on the throne/.test(p[0]));
    // The regent dies: another takes over, the child still reigns.
    const regent1 = c.leader;
    leaderDies(g, c);
    const regentReplaced = c.regency && c.leader !== regent1 && personOfChar(g, c.monarch) === girl;
    // A save keeps the regency.
    const s = deserializeGame(serializeGame(g)), sc = s.countries[c.id];
    const saved = !!sc.regency && sc.monarch && sc.monarch.id === c.monarch.id && personOfChar(s, sc.monarch).id === girl.id;
    // She comes of age at sixteen and rules herself.
    c.monarch.age = HOUSE.MAJORITY; tickRegency(g, c);
    const ofAge = !c.regency && !c.monarch && personOfChar(g, c.leader) === girl && houseRecordsOf(g, { t: 'majority' }).length > 0;
    // She dies with no one of the blood: the old disputed succession decides and a new dynasty reigns.
    for (const p of livingMembers(g, h)) if (p !== girl) p.died = g.month;
    c.heir = null; syncHeir(g, c, true);
    const noHeir = !c.heir && regimeLegitimacyParts(g, c).parts.some(p => /No heir/.test(p[0]));
    const dyn0 = c.dynasty;
    leaderDies(g, c);
    const crisis = houseRecordsOf(g, { t: 'crisis', h: h.id }).length === 1 && c.gov === 'absMonarchy' && !(personOfChar(g, c.leader) && personOfChar(g, c.leader).house === h.id) && c.dynasty !== dyn0;
    play(g, 2);
    const newHouse = reigningHouse(g, c) && reigningHouse(g, c) !== h && h.status !== 'reigning';
    // A constitutional crown passes in the house too: the eldest child first.
    const d = g.countries.find(x => x.alive && x.id !== c.id && x.id !== 0 && x.gov !== 'absMonarchy') || g.countries[2];
    changeGovernment(g, d, 'constMonarchy', 'revolution'); play(g, 1);
    const M = personOfChar(g, d.monarch), dh = kinHouse(g, M.house);
    for (const id of M.children) { const k = K.people[id]; if (k) k.died = g.month; }
    let sp = kinPerson(g, M.spouse); if (!sp) sp = makeSpouse(g, M, M.born);
    const dfa = M.female ? sp : M, dmo = M.female ? M : sp;
    const elder = birth(g, dh, dfa, dmo, g.month - 25 * Y, true); birth(g, dh, dfa, dmo, g.month - 22 * Y, false);
    monarchDies(g, d);
    const constOk = personOfChar(g, d.monarch) === elder && d.monarch.role === 'monarch' && d.leader.role === 'leader';
    return { royal, heirFirst, ordered, sonHeir, sonKing, recorded, dead, heirFromHouse, regency, seatOk, mandate, legit, regentReplaced, saved, ofAge, noHeir, crisis, newHouse, constOk };
  })()`);
  for (const k of Object.keys(r)) assert(r[k], k + ' failed: ' + JSON.stringify(r));
});

test('ruling houses step 3: royal marriages across borders, with dowries, a remembered tie, claims on both crowns and the blood abroad inheriting', () => {
  const r = run(`(() => {
    const play = (g, n) => { for (let i = 0; i < n; i++) { tick(g); g.pending.length = 0; } };
    const g = createGame('matches1', { countries: 14 }); setPlayer(g, 0); play(g, 1);
    const Y = RHYTHM.YEAR, K = g.kin;
    // Two AI monarchies at peace and on good terms (the same rules for everyone).
    const ai = g.countries.filter(x => x.alive && x.id !== 0 && !isAtWar(g, x.id));
    const A = ai[0], B = ai[1];
    changeGovernment(g, A, 'absMonarchy', 'coup'); changeGovernment(g, B, 'absMonarchy', 'coup'); play(g, 1);
    setRel(g, A.id, B.id, 60);
    const hA = royalHouseOf(g, A), hB = royalHouseOf(g, B), RA = personOfChar(g, crownedChar(A)), RB = personOfChar(g, crownedChar(B));
    const spouseOf = R => kinPerson(g, R.spouse) || makeSpouse(g, R, R.born);
    const sa = spouseOf(RA), sb = spouseOf(RB);
    const son = birth(g, hA, RA.female ? sa : RA, RA.female ? RA : sa, g.month - 24 * Y, false);
    const girl = birth(g, hB, RB.female ? sb : RB, RB.female ? RB : sb, g.month - 21 * Y, true);
    const eligible = matchEligible(g, son) && matchEligible(g, girl);
    // The offer, the answer (accept) and, six months on, the wedding.
    const M = proposeMatchFor(g, A, B, son, girl);
    resolveEventFor(g, B, eventById('royalMatch'), 0, { from: A.id, match: M.id });
    const betrothed = M.st === 'betrothed' && M.due === g.month + MATCH.BETROTHAL;
    const D = dowryOf(g, M), payer = D.payer, to = D.to, t0 = payer.treasury, t1 = to.treasury;
    const mem0 = memoryRelation(g, A.id, B.id);
    M.due = g.month; tickMatches(g);
    const married = son.spouse === girl.id && girl.spouse === son.id && K.ties.length === 1 && !K.matches.includes(M);
    const mover = K.people[K.ties[0].mover], host = mover === son ? girl : son;
    const moved = mover.court === host.house;
    const dowry = D.amt > 0 && payer.treasury < t0 - D.amt * 0.99 && to.treasury > t1;
    const rec = g.chronicle.find(x => x.t === 'marriage' && x.d && x.d.pa === son.id && x.d.pb === girl.id);
    const remembered = !!rec && memoryRelation(g, A.id, B.id) > mem0 + 3 && memoryItems(g, A.id, B.id).some(it => it.t === 'marriage');
    // While the couple lives, the tie does not fade.
    g.month += 5 * Y; const held = Math.abs(memoryLeft(g, rec, A, B) - rec.x) < 1e-9; g.month -= 5 * Y;
    // Children are born once, into the house of the court they live at.
    son.fert = 1.3; girl.fert = 1.3; son.health = 100; girl.health = 100;
    // A child is all but certain this month (the odds themselves are the houses' business, not this test's).
    const ybc = yearlyBirthChance; yearlyBirthChance = () => 12;
    let n = 0; while (!son.children.some(id => girl.children.includes(id)) && n < 12) { son.health = 100; girl.health = 100; play(g, 1); n++; }
    yearlyBirthChance = ybc;
    const kids = son.children.filter(id => girl.children.includes(id)).map(id => K.people[id]);
    const born = kids.length > 0 && kids.every(k => k.house === host.house) && son.children.length === new Set(son.children).size && girl.children.length === kids.length;
    // The children carry the blood of the other house: our nation holds a claim on their crown.
    const kid = kids[0];
    const claim = dynasticClaim(g, host === son ? A.id : B.id, host === son ? B.id : A.id);
    const claims = !!claim && claim.strength > 0 && !claim.cause;
    // A consort of another faith beside the crowned head: the clergy's loyalty falls.
    const crA = personOfChar(g, crownedChar(A)), csp = kinPerson(g, crA.spouse) || makeSpouse(g, crA, crA.born); const f0 = A.faith; A.faith = 0; csp.faith = 1;
    const cl0 = interestTargets(g, A).ft.clergy; const faith = consortFaithLoyalty(g, A) === -MATCH.CONSORT_CLERGY;
    csp.faith = 0; const cl1 = interestTargets(g, A).ft.clergy; A.faith = f0; csp.faith = null;
    csp.faith = 1; A.faith = 0; const shown = factionLoyaltyParts(g, A, 'clergy').parts.some(p => /consort/.test(p[0]) && p[1] < 0); A.faith = f0; csp.faith = null;
    const clergy = faith && shown && Math.abs(cl1 - cl0 - MATCH.CONSORT_CLERGY) < 1e-6;
    // Saves keep the matches, the ties and who lives where.
    const s = deserializeGame(serializeGame(g));
    const saved = s.kin.ties.length === K.ties.length && s.kin.people[mover.id].court === mover.court;
    // The host's line of the other house dies out: the crown goes to its blood abroad, who founds a branch.
    // The first in that blood already wears a crown (here: is made to look so), so is passed over and remembered.
    const other = host === son ? B : A, home = host === son ? A : B, oh = host === son ? hB : hA, oR = host === son ? RB : RA;
    play(g, 1);
    let kid2 = son.children.filter(id => girl.children.includes(id)).map(id => K.people[id]).find(k => k !== kid);
    if (!kid2) kid2 = birth(g, kinHouse(g, host.house), son.female ? girl : son, son.female ? son : girl, g.month, false);
    const fakeChar = g.nextCharId + 5000;
    if (kid.charId == null) { kid.charId = fakeChar; K.byChar[fakeChar] = kid.id; }
    for (const p of livingMembers(g, oh)) if (p !== oR) p.died = g.month;
    other.heir = null; syncHeir(g, other, true);
    leaderDies(g, other);
    const heirP = personOfChar(g, other.gov === 'absMonarchy' && other.regency ? other.monarch : other.leader);
    const branch = heirP && kinHouse(g, heirP.house);
    const inherited = heirP === kid2 && !!branch && branch.cadetOf === kinHouse(g, host.house).id && branch.seat === other.id && !!(g.stats.matches || {}).foreignHeirs;
    const denied = g.chronicle.some(x => x.t === 'crownDenied' && x.a[0] === home.id && x.a[1] === other.id);
    delete K.byChar[fakeChar]; kid.charId = null;
    play(g, 1);
    const cause = !!dynasticClaim(g, home, other) && dynasticClaim(g, home, other).cause;
    // The widowed tie fades from its end.
    const ended = !K.ties.length && rec.d.end != null;
    // A war between two married houses breaks the match and is remembered as a grudge.
    // Two other crowns, chosen now among the nations at peace (not at the start: a war or a conquest since
    // then would break the match before the war this check declares).
    const calm = g.countries.filter(x => x.alive && x.id !== 0 && x !== A && x !== B).sort((x, y) => isAtWar(g, x.id) - isAtWar(g, y.id) || x.id - y.id);
    const C = calm[0], E = calm.find(x => x !== C && !atWarWith(g, C.id, x.id));
    changeGovernment(g, C, 'constMonarchy', 'revolution'); changeGovernment(g, E, 'constMonarchy', 'revolution'); play(g, 1);
    const hC = royalHouseOf(g, C), hE = royalHouseOf(g, E), RC = personOfChar(g, crownedChar(C)), RE = personOfChar(g, crownedChar(E));
    const scC = spouseOf(RC), scE = spouseOf(RE);
    const x1 = birth(g, hC, RC.female ? scC : RC, RC.female ? RC : scC, g.month - 22 * Y, false), x2 = birth(g, hE, RE.female ? scE : RE, RE.female ? RE : scE, g.month - 20 * Y, true);
    setRel(g, C.id, E.id, 50);
    const M2 = proposeMatchFor(g, C, E, x1, x2); resolveEventFor(g, E, eventById('royalMatch'), 0, { from: C.id, match: M2.id }); M2.due = g.month; tickMatches(g);
    const wed2 = x1.spouse === x2.id;
    declareWar(g, C.id, E.id); tickMatches(g);
    const broken = wed2 && g.chronicle.some(x => x.t === 'marriageBroken' && x.a.includes(C.id) && x.a.includes(E.id)) && !dynasticTies(g, C.id, E.id).length;
    return { eligible, betrothed, married, moved, dowry, remembered, held, born, claims, clergy, saved, inherited, denied, cause, ended, broken };
  })()`);
  for (const k of Object.keys(r)) assert(r[k], k + ' failed: ' + JSON.stringify(r));
});

test('ruling houses step 3: AI houses make matches on their own, and the player offers and answers them', () => {
  const r = run(`(() => {
    const play = (g, n) => { for (let i = 0; i < n; i++) { tick(g); g.pending.length = 0; } };
    const g = createGame('matches2', { countries: 14 }); setPlayer(g, 0); play(g, 1);
    const Y = RHYTHM.YEAR, K = g.kin, P = g.countries[0];
    const ai = g.countries.filter(x => x.alive && x.id !== 0);
    for (const c of ai.slice(0, 5)) changeGovernment(g, c, c.id % 2 ? 'absMonarchy' : 'constMonarchy', 'coup');
    for (const a of ai.slice(0, 5)) for (const b of ai.slice(0, 5)) if (a !== b) setRel(g, a.id, b.id, 50);
    // Each crown has a daughter and a son coming of age, so any two of them have a match to make and the test
    // does not rest on a seed that bore only sons or only daughters.
    play(g, 1);
    for (const c of ai.slice(0, 5)) {
      const h = royalHouseOf(g, c), R = h && personOfChar(g, crownedChar(c));
      if (!R) continue;
      const sp = kinPerson(g, R.spouse) || makeSpouse(g, R, R.born);
      birth(g, h, R.female ? sp : R, R.female ? R : sp, g.month - 17 * Y, true);
      birth(g, h, R.female ? sp : R, R.female ? R : sp, g.month - 18 * Y, false);
    }
    play(g, 12 * 12);
    const st = g.stats.matches || {};
    const ai1 = (st.proposed || 0) > 0 && (st.weddings || 0) + K.matches.filter(M => M.st === 'betrothed').length > 0;
    const MATCH_RECS = ['proposal', 'refused', 'wedding', 'betrothed'];
    const aiRecs = K.records.filter(x => MATCH_RECS.includes(x.t));
    const sentences1 = aiRecs.length > 0 && aiRecs.every(x => houseRecordText(g, x).length > 0);
    // A foreign crown at peace with us whose house has a child of the crowned head of age to marry (of the sex
    // asked): found, or else made (a coup, a child), so that no check below rests on the world's luck.
    // skip: nations not to use; free: only one not allied with us.
    const eligibleOf = (c, female) => { const h = royalHouseOf(g, c); return h ? livingMembers(g, h).find(p => matchEligible(g, p) && (female == null || p.female === female) && personAge(g, p) <= 30) : null; };
    const usable = (c, skip, free) => c.alive && c.id !== 0 && !skip.includes(c) && !atWarWith(g, 0, c.id) && !(free && P.allies.includes(c.id));
    const crownWithChild = (skip, female, free) => {
      let C = g.countries.find(c => usable(c, skip, free) && eligibleOf(c, female));
      if (C) return C;
      C = g.countries.find(c => usable(c, skip, free) && royalHouseOf(g, c));
      if (!C) { C = g.countries.find(c => usable(c, skip, free)); if (!C) return null; changeGovernment(g, C, 'absMonarchy', 'coup'); play(g, 1); }
      const h = royalHouseOf(g, C), R = h && personOfChar(g, crownedChar(C));
      if (!R || !usable(C, skip, free)) return null;
      if (!eligibleOf(C, female)) { const s = kinPerson(g, R.spouse) || makeSpouse(g, R, R.born); birth(g, h, R.female ? s : R, R.female ? R : s, g.month - 20 * Y, female == null ? true : female); }
      return eligibleOf(C, female) ? C : null;
    };
    // The player's house offers a match from the Diplomacy page; the answer comes back months later.
    changeGovernment(g, P, 'absMonarchy', 'coup'); play(g, 1);
    const hP = royalHouseOf(g, P), RP = personOfChar(g, crownedChar(P)), sp = kinPerson(g, RP.spouse) || makeSpouse(g, RP, RP.born);
    // A crown abroad with a daughter to offer him for (made first: making one may take a month, in which an AI
    // house could ask for him).
    const bride = crownWithChild([], true);
    const ours = birth(g, hP, RP.female ? sp : RP, RP.female ? RP : sp, g.month - 22 * Y, false);
    let T = null, offered = null;
    for (const c of g.countries) if (c.id !== 0 && royalHouseOf(g, c)) setRel(g, 0, c.id, 70);
    const cand = matchCandidates(g, ours.id).find(x => x.w > 0);
    if (cand) { T = cand.nation; offered = cand.p; }
    let player = false;
    if (T) {
      const res = proposeMatch(g, ours.id, offered.id);
      const M = K.matches.find(x => x.a === 0);
      if (!M) return { why: res.msg };
      const again = proposeMatch(g, ours.id, offered.id);
      M.due = g.month; g.pending.length = 0; tickMatches(g);
      player = res.ok && !again.ok && (M.st === 'betrothed' || !K.matches.includes(M)) && g.pending.some(p => p.type === 'notice' && /Offer/.test(p.title));
    }
    // An AI house's offer to the player comes as a dialog with three answers.
    const F = crownWithChild([], null);
    let dialog = false;
    if (F) {
      const a = eligibleOf(F, null);
      const b = birth(g, hP, RP.female ? sp : RP, RP.female ? RP : sp, g.month - 20 * Y, !a.female);
      setRel(g, 0, F.id, 40); setRel(g, F.id, 0, 40);
      const M = proposeMatchFor(g, F, P, a, b); M.due = g.month; g.pending.length = 0; tickMatches(g);
      const item = g.pending.find(p => p.type === 'event' && p.id === 'royalMatch');
      dialog = !!item && item.text.length > 40;
      if (item) { resolveEvent(g, item, 0); dialog = dialog && M.st === 'betrothed'; }
    }
    // Accepting a match sealed with a defensive alliance writes one 'alliance' record and one news line that
    // says so, in the words structured history counts (' sign a defensive alliance.' or the betrothal's line).
    const G = crownWithChild(F ? [F] : [], null, true);
    let allied = null;
    if (G) {
      const a = eligibleOf(G, null);
      const b = birth(g, hP, RP.female ? sp : RP, RP.female ? RP : sp, g.month - 21 * Y, !a.female);
      setRel(g, 0, G.id, 40); setRel(g, G.id, 0, 40);
      const M = proposeMatchFor(g, G, P, a, b); M.due = g.month; g.pending.length = 0; tickMatches(g);
      const item = g.pending.find(p => p.type === 'event' && p.id === 'royalMatch' && p.ctx && p.ctx.match === M.id);
      const rec0 = chronicleOf(g, { t: 'alliance' }).length;
      const keep = logNews, lines = []; logNews = function (game, text) { lines.push(text); return keep.apply(this, arguments); };
      try { if (item) resolveEvent(g, item, 1); } finally { logNews = keep; }
      const recs = chronicleOf(g, { t: 'alliance' }).slice(rec0);
      const news = lines.filter(x => / sign a defensive alliance[.]| seal a royal betrothal with a defensive alliance[.]/.test(x));
      allied = { item: !!item, st: M.st, ally: !!M.ally, allies: P.allies.includes(G.id) && G.allies.includes(0), recs: recs.length,
        between: recs.length === 1 && recs[0].a.includes(0) && recs[0].a.includes(G.id), news: news.length,
        named: news.length === 1 && news[0].includes(P.name) && news[0].includes(G.name) };
    }
    const alliance = !!allied && allied.item && allied.st === 'betrothed' && allied.ally && allied.allies && allied.recs === 1 && allied.between && allied.news === 1 && allied.named;
    // A consort married abroad is rolled for death once a month, and by one hand only: by their own house while
    // they hold no office, by characters.js while they do (here: heir to their home throne), by their house in
    // exile once their home nation is gone; never by the court they live at as well. The match is made here (a
    // daughter of one crown, behind a brother in line, for a younger son of another), so the bride moves.
    const pool = g.countries.filter(c => c.alive && c.id !== 0 && c !== F && c !== G).sort((a, b) => isAtWar(g, a.id) - isAtWar(g, b.id) || a.id - b.id);
    const X = pool[0], Z = pool.find(c => c !== X && !atWarWith(g, X.id, c.id));
    if (X.gov !== 'absMonarchy') changeGovernment(g, X, 'absMonarchy', 'coup');
    if (!isMonarchy(Z)) changeGovernment(g, Z, 'constMonarchy', 'coup');
    play(g, 1);
    const hX = royalHouseOf(g, X), hZ = royalHouseOf(g, Z), RX = personOfChar(g, crownedChar(X)), RZ = personOfChar(g, crownedChar(Z));
    const sX = kinPerson(g, RX.spouse) || makeSpouse(g, RX, RX.born), sZ = kinPerson(g, RZ.spouse) || makeSpouse(g, RZ, RZ.born);
    birth(g, hX, RX.female ? sX : RX, RX.female ? RX : sX, g.month - 26 * Y, false);
    const d = birth(g, hX, RX.female ? sX : RX, RX.female ? RX : sX, g.month - 20 * Y, true);
    birth(g, hZ, RZ.female ? sZ : RZ, RZ.female ? RZ : sZ, g.month - 27 * Y, false);
    const s = birth(g, hZ, RZ.female ? sZ : RZ, RZ.female ? RZ : sZ, g.month - 22 * Y, false);
    setRel(g, X.id, Z.id, 60); setRel(g, Z.id, X.id, 60);
    const M3 = proposeMatchFor(g, X, Z, d, s); resolveEventFor(g, Z, eventById('royalMatch'), 0, { from: X.id, match: M3.id }); M3.due = g.month; tickMatches(g);
    const wedAbroad = d.spouse === s.id && K.ties.some(t => t.mover === d.id) && d.court === hZ.id;
    let exiled = false, rolls = null, paths = [], inOffice = false;
    if (wedAbroad) {
      const origK = kinDeathChance, origD = deathChance; let kin = 0, chr = 0;
      kinDeathChance = (game, p) => { if (p === d) kin++; return origK(game, p); };
      deathChance = ch => { if (ch && ch.id != null && K.byChar[ch.id] === d.id) chr++; return origD(ch); };
      const month = () => {
        kin = 0; chr = 0; d.health = 100;
        for (const ch of [X.leader, X.heir, X.monarch]) if (ch && K.byChar[ch.id] === d.id) ch.health = 100;
        play(g, 1);
        paths.push(kin && chr ? 'both' : kin ? 'house' : chr ? 'office' : 'none');
        return kin + chr;
      };
      try {
        const before = month();
        // Those ahead of her in line die: she is heir to the throne at home, a character in office.
        for (const p of lineOfSuccession(g, hX, X, 40)) { if (p === d) break; p.died = g.month; }
        syncHeir(g, X, true);
        inOffice = !!X.heir && K.byChar[X.heir.id] === d.id;
        const heir = month();
        // Her nation is annexed: her house lives on in exile.
        const to = g.countries.find(c => c.alive && c !== X && c !== Z) || P;
        for (const p of g.world.provinces) if (p.owner === X.id) transferProvince(g, p.id, to.id);
        rolls = [before, heir, month(), month()];
      } finally { kinDeathChance = origK; deathChance = origD; }
      exiled = inOffice && !X.alive && hX.status === 'deposed' && d.died == null && d.court === hZ.id && rolls.every(n => n === 1) && paths.join() === 'house,office,house,house';
    }
    // Every record of a match reads as a sentence: those the AI houses made, and (always there) those made above.
    const ownRecs = K.records.filter(x => MATCH_RECS.includes(x.t));
    const sentences = sentences1 && ['proposal', 'betrothed', 'wedding'].every(t => ownRecs.some(x => x.t === t)) && ownRecs.every(x => houseRecordText(g, x).length > 0);
    return { ai1, sentences, player, dialog, alliance, allied, bride: !!bride, wedAbroad, exiled, rolls, paths, st };
  })()`);
  for (const k of ['ai1', 'sentences', 'player', 'dialog', 'alliance', 'wedAbroad', 'exiled']) assert(r[k], k + ' failed: ' + JSON.stringify(r));
  console.log('    matches in 12 years with five monarchies:', JSON.stringify(r.st));
  console.log('    a consort\'s death rolls a month (at home, as heir, annexed, in exile):', JSON.stringify(r.rolls), JSON.stringify(r.paths));
  console.log('    a match accepted with an alliance (records, news lines):', r.allied.recs, r.allied.news);
});

test('named firms in politics (14b step 3): they lobby on bills with their own cash, pay parties, buy papers, and remember the fight', () => {
  const r = run(`(() => {
    const play = (g, n) => { for (let i = 0; i < n; i++) { tick(g); g.pending.length = 0; } };
    const g = createGame('firms-pol', {}); play(g, 60);
    // A bill the firms hate, put before an AI nation that has firms with cash.
    const c = g.countries.find(x => x.alive && x.firms.length >= 2 && x.firms.some(f => f.cash > 0) && x.laws.labor !== 'unions');
    if (!c) return { none: true };
    c.reform = null; ensureLaws(c);
    proposeLaw(g, c, 'labor', 'unions');
    const R = c.reform, sup0 = lawSupport(g, c, 'labor', 'unions');
    const cash0 = c.firms.reduce((s, f) => s + f.cash, 0), pool0 = c.econ.investPool;
    firmLobby(g, c, c.firms);
    const spent = R.lobby ? R.lobby.against + R.lobby.for : 0;
    const cash1 = c.firms.reduce((s, f) => s + f.cash, 0);
    // Every unit spent reaches someone's savings.
    const closed = Math.abs((cash0 - cash1) - (c.econ.investPool - pool0)) < 1e-6 * Math.max(1, cash0);
    const sway = firmSway(g, c, 'labor', 'unions'), sup1 = lawSupport(g, c, 'labor', 'unions');
    // A different bill is not swayed by this money.
    const other = firmSway(g, c, 'labor', 'stateUnions');
    // When it passes, the firms that fought it remember.
    const lead = c.leader;
    enactLaw(g, c, 'labor', 'unions');
    const grudge = c.firms.some(f => (f.ch.mem || []).some(m => m.k === 'lawLost' && m.a === lead.id && m.v < 0));
    play(g, 180);
    const S = g.stats;
    const papers = g.countries.reduce((t, x) => t + (x.barons || []).filter(b => b.firm != null).length, 0);
    const clout = g.countries.filter(x => x.alive && x.firms.length && privateOwnersAllowed(x)).every(x => firmCloutJobs(x) > 0);
    return { spent, closed, sway, sup0, sup1, other, grudge, lobby: S.firmLobby || 0, donate: S.firmDonate || 0, papers: S.firmPapers || 0, owned: papers, clout, vs: S.lawsVsFirms };
  })()`);
  assert(!r.none, 'no nation with firms to test');
  assert(r.spent > 0 && r.closed, 'firms should spend cash against a bill they hate, and the money should reach savings: ' + JSON.stringify(r));
  assert(r.sway < 0 && r.sup1 <= r.sup0 && r.other === 0, 'lobbying against a bill lowers its support, and only that bill\'s: ' + JSON.stringify(r));
  assert(r.grudge, 'a tycoon who lost the fight remembers it against the leader');
  assert(r.lobby > 0 && r.donate > 0 && r.papers > 0, 'over fifteen years firms lobby, pay parties and buy papers: ' + JSON.stringify(r));
  assert(r.clout, 'the business group\'s clout counts the jobs in the firms\' works');
  console.log('    lobbying', (r.lobby * 100).toFixed(2) + '% of GDP-years, donations', (r.donate * 100).toFixed(2) + '%, papers bought', r.papers);
});

test('state contracts and budget lobbying (14b): the state buys from named firms, bribed premiums close the loop, firms lobby on budget bills', () => {
  const r = run(`(() => {
    const play = (g, n) => { for (let i = 0; i < n; i++) { tick(g); g.pending.length = 0; } };
    const g = createGame('ctr-test', {}); play(g, 36);
    // Contracts: never more than what the state bought, and only from firms that make the good.
    let over = 0, wrong = 0, withCtr = 0;
    for (const c of g.countries) if (c.alive) for (const f of firmsOf(c)) if (f.ctr) {
      withCtr++;
      for (const L in f.ctr) for (const gk in f.ctr[L].g) if (!(f._out && f._out[gk] > 0)) wrong++;
    }
    // A nation whose firms hold contracts on a budget line, the firm with the largest stake in one.
    let c = null, f = null, line = null, best = 0;
    for (const x of g.countries) if (x.alive && x.id !== g.player && privateOwnersAllowed(x) && !x.budgetBill && !x.emergency) for (const y of firmsOf(x)) if (y.ctr && y.cash > 0) for (const L in y.ctr) {
      const k = CONTRACT_LINES[L].policy;
      if (!k) continue;
      const s = y.ctr[L].v / Math.max(1, firmSalesM(x, y));
      if (s > best) { best = s; c = x; f = y; line = k; }
    }
    if (!c) return { none: true, withCtr };
    // A bribed deal: the premium taken from the line's money reaches the firm and the official, every unit.
    const E = c.econ, L = CONTRACT_POLICY[line], gk = Object.keys(f.ctr[L].g)[0];
    c.ctrDeals = [{ f: f.id, L, prem: 0.2, from: g.month, until: g.month + 12, by: null, post: CONTRACT_LINES[L].post, paid: 0, kept: 0 }];
    setGraft(c, firmsOf(c), {});
    const k = 1e6, left = contractBuy(E, gk, k, L), taken = k - left;
    const cash0 = f.cash, pool0 = E.investPool, cap = g.world.provinces[c.capital];
    const offN = cap && cap.pops ? cap.pops.officials || 0 : 0, off0 = cap && cap.wealth ? (cap.wealth.officials || 0) * offN : 0;
    const pot = E.graftPot; E.graftPot = {};
    payGraft(g, c, pot);
    const off1 = cap && cap.wealth ? (cap.wealth.officials || 0) * offN : 0;
    const reached = (f.cash - cash0) + (off1 - off0) + (E.investPool - pool0);
    const closedGraft = taken > 0 && Math.abs(reached - taken) < 1e-6 * k;
    c.ctrDeals = []; E.graft = null;
    // A budget bill that raises the line the firm sells to: it lobbies for it, the money reaches savings,
    // and only this bill's support moves.
    const lim = POLICY_LIMITS[line], to = Math.min(lim.max, (c.policy[line] || 0) + 4);
    c.budgetDraft = { [line]: to };
    proposeBudget(g, c);
    const B = c.budgetBill;
    if (!B) return { noBill: true };
    const view = firmBudgetView(g, c, f, c.policy, budgetDraftPolicy(c, B.to)).v;
    const sup0 = budgetSupport(g, c, budgetDraftPolicy(c, B.to)).support;
    const fc0 = firmsOf(c).reduce((a, y) => a + y.cash, 0), ip0 = E.investPool;
    for (let i = 0; i < 3; i++) firmBudgetLobby(g, c, firmsOf(c));
    const fc1 = firmsOf(c).reduce((a, y) => a + y.cash, 0);
    const closedLobby = Math.abs((fc0 - fc1) - (E.investPool - ip0)) < 1e-6 * Math.max(1, fc0);
    const forIt = B.lobby && B.lobby.by[f.id] > 0;
    const sway = budgetFirmSway(g, c, budgetDraftPolicy(c, B.to));
    const sup1 = budgetSupport(g, c, budgetDraftPolicy(c, B.to)).support;
    const other = budgetFirmSway(g, c, Object.assign({}, c.policy, { [line]: to - 1 }));
    const lead = c.leader;
    enactBudget(g, c);
    const remembers = (f.ch.mem || []).some(m => m.k === 'budgetWon' && m.a === lead.id && m.v > 0);
    // Saved and loaded, the deals, bribes and contracts' premiums go on.
    play(g, 84);
    const h = deserializeGame(serializeGame(g));
    play(h, 2);
    const S = g.stats;
    return { withCtr, wrong, closedGraft, taken, view, forIt, closedLobby, sway, sup0, sup1, other, remembers, deals: S.ctrDeals || 0, prem: S.ctrPremium || 0, lobby: S.firmBudgetLobby || 0, vs: S.budgetsVsFirms };
  })()`);
  assert(!r.none, 'no nation whose firms hold state contracts: ' + JSON.stringify(r));
  assert(!r.noBill, 'the budget bill was not put');
  assert(r.withCtr > 0 && r.wrong === 0, 'state contracts go to firms that make the goods: ' + JSON.stringify(r));
  assert(r.closedGraft, 'a bribed premium is taken from the line money and reaches the firm and the official, every unit: ' + JSON.stringify(r));
  assert(r.view > 0 && r.forIt && r.closedLobby, 'a firm lobbies for a budget that raises its contracts, and the money reaches savings: ' + JSON.stringify(r));
  assert(r.sway > 0 && r.sup1 > r.sup0 - 1e-9 && r.other === 0, 'lobbying for the budget raises its support, and only that bill\'s: ' + JSON.stringify(r));
  assert(r.remembers, 'a tycoon whose budget passed remembers it: ' + JSON.stringify(r));
  assert(r.deals > 0 && r.prem > 0 && r.lobby > 0, 'over seven years firms strike bribed contracts and lobby on budgets: ' + JSON.stringify(r));
  console.log('    deals struck', r.deals, '; premiums', (r.prem * 100).toFixed(3) + '% of GDP-years; budget lobbying', (r.lobby * 100).toFixed(3) + '%; budgets fought', r.vs ? r.vs.n + ' (side with more money won ' + r.vs.won + ')' : 0);
});

test('trusts and the competition law (14b step 5): idle works raise the price through the market, the courts break a trust up, cartels bind small owners', () => {
  const r = run(`(() => {
    const play = (g, n) => { for (let i = 0; i < n; i++) { tick(g); g.pending.length = 0; } };
    const g = createGame('firms-trust', {}); play(g, 36);
    // An AI nation with private owners and a firm that sells 40% of a good at home (picked robustly: the largest share found).
    let pick = null;
    for (const c of g.countries) {
      if (!c.alive || c.id === g.player || !privateOwnersAllowed(c) || !ownersAllowed(c)) continue;
      for (const f of c.firms) for (const gk in f._out || {}) {
        const t = PRODUCER_OF[gk];
        if (!t || !trustLine(t) || BUILDINGS[t].kind === 'Services') continue;
        const runA = provsOfNation(g, c).reduce((a, p) => { for (const b of p.buildings) if (b.t === t && b.own && b.own[f.id]) { a[0] += b.own[f.id] * b.active; a[1] += b.own[f.id]; } return a; }, [0, 0]);
        if (!(runA[1] > 0 && runA[0] / runA[1] > 0.9)) continue;
        const M = homeMarket(g, c, gk), s = firmHomeShare(c, f, gk, M);
        if (s >= TRUST.SHARE && (!pick || s * M.k > pick.s * pick.M.k)) pick = { c, f, t, g: gk, M, s };
      }
    }
    if (!pick) return { none: true };
    const { c, f, t } = pick, gk = pick.g, cid = c.id, fid = f.id;
    for (const x of c.firms) delete x.trust;
    c.laws.competition = 'free'; c.reform = null;
    // Two copies of the same world: in one the firm forms a trust and holds back a quarter of its works.
    const base = deserializeGame(serializeGame(g));
    formTrust(g, c, f, pick, false);
    f.trust[t].hold = 0.25;
    // No other trust forms in either copy meanwhile, and this one's owner holds to a quarter.
    const keep = trustTarget, share = TRUST.SHARE;
    trustTarget = () => 0.25; TRUST.SHARE = 2;
    try { play(g, 9); play(base, 9); } finally { trustTarget = keep; TRUST.SHARE = share; }
    const cb = base.countries[cid], fb = cb.firms.find(x => x.id === fid);
    const T = f.trust && f.trust[t], hold = T ? T.hold : null;
    const price = c.econ.prices[gk] / cb.econ.prices[gk], supply = c.econ.S[gk] / Math.max(1e-9, cb.econ.S[gk]);
    // The economy brings a building down to its cap a month at a time: a stake the trust buys in the last month
    // lowers the cap after that month's hiring, and the works come down to it the next month.
    let capped = true, idle = 0;
    for (const p of provsOfNation(g, c)) for (const b of p.buildings) if (b.t === t && b.own && b.own[fid]) { idle += heldLevelsOf(c, b); if (b.active > trustCap(c, b) + perStep(0.03) + 1e-9) capped = false; }
    // Its trust survives a save.
    const saved = deserializeGame(serializeGame(g)).countries[cid].firms.find(x => x.id === fid);
    // Under the antitrust law: no merger that gives control of the trade, and the courts break the trust up.
    c.laws.competition = 'antitrust';
    const rival = c.firms.find(x => x !== f && (x._out[gk] || 0) > 0) || null;
    const barred = rival ? mergerBarred(g, c, f, rival) : null;
    // Levels counted from the works themselves (a firm's own tally is last month's).
    const heldLv = () => { let s = 0; for (const p of provsOfNation(g, c)) for (const b of p.buildings) for (const k in b.own || {}) if (c.firms.some(x => x.id === +k)) s += b.own[k]; return s; };
    c.treasury = Math.max(c.treasury, 1e6);
    const sue = performAction(g, c, 'firm', 'breakup', f);
    const suing = !!f.suit;
    firmAccounts(g, c); trustQuarter(g, c, c.firms, firmRng(g));
    const holdInCourt = f.trust && f.trust[t] ? f.trust[t].hold : 0;
    f.suit.at = g.month;
    // Counted just before the ruling: the month's accounts can hand a firm a level its works just finished.
    const lv0 = heldLv(), cash0 = c.firms.reduce((s, x) => s + (x.cash || 0), 0), debt0 = c.firms.reduce((s, x) => s + (x.debt || 0), 0), n0 = c.firms.length;
    // The month's fees go to the lawyers' savings: the firms' cash falls by exactly what the pool gains.
    const pool0 = c.econ.investPool;
    firmSuits(g, c);
    const fees = c.econ.investPool - pool0;
    const n1 = c.firms.length, lv1 = heldLv(), cash1 = c.firms.reduce((s, x) => s + (x.cash || 0), 0), debt1 = c.firms.reduce((s, x) => s + (x.debt || 0), 0);
    const grudge = (f.ch.mem || []).some(m => m.k === 'brokenUp');
    // State cartels: the largest firm of a trade heads a syndicate whose quota idles the small owners' levels too.
    c.laws.competition = 'cartels';
    for (const x of c.firms) delete x.trust;
    firmAccounts(g, c); trustQuarter(g, c, c.firms, firmRng(g));
    const syn = c.firms.find(x => firmSyndicate(x)), ST = syn && Object.values(syn.trust).find(T => T.syn);
    let smallHeld = null;
    if (syn) {
      const st = Object.keys(syn.trust).find(k => syn.trust[k].syn);
      syn.trust[st].hold = 0.2;
      for (const p of provsOfNation(g, c)) for (const b of p.buildings) if (b.t === st && privLevels(b) > 0 && !(b.own && b.own[syn.id])) { smallHeld = trustCap(c, b); break; }
      // The state's seat on the board: ordered to full output, it holds nothing back.
      c.treasury = Math.max(c.treasury, 1e6);
      performAction(g, c, 'firm', 'fullOutput', syn);
      firmAccounts(g, c); trustQuarter(g, c, c.firms, firmRng(g));
    }
    const ordered = syn ? Object.values(syn.trust || {}).filter(T => T.syn).every(T => T.hold <= 0.2 - TRUST.STEP_DOWN + 1e-9) : null;
    return { s: pick.s, hold, price, supply, capped, idle, saved: !!(saved && saved.trust && saved.trust[t]), barred, rival: !!rival, sue: sue.ok, msg: sue.msg, suing, holdInCourt, fees,
      n0, n1, lv0, lv1, cash: cash0 - fees - cash1, debt: debt0 - debt1, grudge, syn: !!syn, smallHeld, ordered, cost: c.econ.trustCost };
  })()`);
  assert(!r.none, 'no nation with a firm that controls a trade');
  assert(r.hold > 0.2 && r.capped && r.idle > 0, 'a trust leaves part of its works idle, and they run no fuller than it allows: ' + JSON.stringify(r));
  assert(r.supply < 1 && r.price > 1, 'the supply it holds back raises the price at home, against the same world without the trust: ' + JSON.stringify(r));
  assert(r.saved, 'a trust survives a save');
  assert(!r.rival || r.barred, 'under antitrust no merger may give a firm control of the trade: ' + JSON.stringify(r));
  assert(r.sue && r.suing && r.holdInCourt < r.hold, 'the state sues, and before the courts the trust sets its works going again: ' + JSON.stringify(r));
  assert(r.n1 > r.n0 && r.lv1 === r.lv0 && Math.abs(r.cash) < 2 && Math.abs(r.debt) < 2 && r.grudge, 'the court breaks the firm up: the same works, cash and debts under more names, and the owner remembers: ' + JSON.stringify(r));
  if (r.syn) assert(r.smallHeld != null ? r.smallHeld < 1 : true, 'a syndicate\'s quota idles the small owners\' levels too: ' + JSON.stringify(r));
  if (r.syn) assert(r.ordered, 'a syndicate ordered to full output sets its works going again: ' + JSON.stringify(r));
  console.log('    trust holding 25% of its works: price ×' + r.price.toFixed(3) + ', supply ×' + r.supply.toFixed(3) + '; broken into ' + (r.n1 - r.n0 + 1) + ' firms');
});

test('tycoons answer the government (14b step 4): threats, strikes, money abroad and home, paying generals, and the state\'s actions on firms', () => {
  const r = run(`(() => {
    const play = (g, n) => { for (let i = 0; i < n; i++) { tick(g); g.pending.length = 0; } };
    const g = createGame('firms-ans', {}); play(g, 48);
    const c = g.countries.find(x => x.alive && x.id !== g.player && x.firms.filter(f => !f.board && f.cash > 0 && f.jobs > 0).length >= 2 && privateOwnersAllowed(x) && x.laws.labor !== 'unions');
    if (!c) return { none: true };
    c.reform = null; ensureLaws(c);
    proposeLaw(g, c, 'labor', 'unions');
    const R = c.reform, before = firmSway(g, c, 'labor', 'unions');
    // The owners who hate it threaten (on their own stream, so try for a while).
    const rng = firmRng(g);
    const haters = c.firms.filter(f => !f.board && f.jobs > 0 && firmLawView(c, f, 'labor', 'unions') <= -TYCOON_POWER.THREAT_VIEW);
    if (!haters.length) return { nohaters: true };
    for (let i = 0; i < 40 && !Object.keys(R.threats || {}).length; i++) firmThreats(g, c, c.firms, rng);
    const threats = Object.keys(R.threats || {}).length, after = firmSway(g, c, 'labor', 'unions');
    // When the bill passes, each threat is kept (a strike) or shown up as a bluff.
    const kept0 = g.stats.firmThreatsKept || 0, bluff0 = g.stats.firmBluffs || 0;
    enactLaw(g, c, 'labor', 'unions');
    const resolved = (g.stats.firmThreatsKept || 0) - kept0 + (g.stats.firmBluffs || 0) - bluff0;
    const striking = c.firms.filter(f => firmStriking(g, f)).length;
    // A strike stops building: a striking firm starts nothing in a quarter.
    const f = c.firms.find(x => !x.board && x.cash >= 0) || c.firms[0];
    // The same firm in a copy of the world, not on strike, does build or buy given the same quarters.
    const acts = (gg, ff) => (ff.built || 0) + (ff.boughtLv || 0);
    const copy = deserializeGame(serializeGame(g)), cc0 = copy.countries[c.id], fc = cc0.firms.find(x => x.id === f.id);
    fc.cash = 1e12; fc.ch.traits = ['ambitious']; fc.ch.bizGoal = 'empire'; fc.board = false; fc.strike = null;
    const a0 = acts(copy, fc);
    for (let i = 0; i < 8; i++) firmQuarter(copy, cc0, [fc]);
    const freeActs = acts(copy, fc) - a0;
    firmStrike(g, c, f, 24, 'a test');
    f.cash = 1e12; f.ch.traits = ['ambitious']; f.ch.bizGoal = 'empire'; f.board = false;
    const proj0 = c.econ.projects.filter(p => p.firm === f.id).length, b0 = acts(g, f);
    for (let i = 0; i < 8; i++) firmQuarter(g, c, [f]);
    const strikeHolds = freeActs > 0 && acts(g, f) === b0 && c.econ.projects.filter(p => p.firm === f.id).length === proj0;
    // Money abroad goes through the reserves to the haven, and comes back the same way.
    f.cash = 1e9; c.econ.reserves = Math.max(c.econ.reserves, 1e4);
    const home0 = c.econ.reserves, out = firmFlight(g, c, f, 0.5), h = g.countries[f.haven];
    const hres = h ? h.econ.reserves : 0, hpool = h ? h.econ.investPool : 0;
    const flowed = out > 0 && Math.abs(home0 - c.econ.reserves - out / 1e6) < 1e-6 && f.abroad >= out;
    const back = firmHome(g, c, f, 1);
    const returned = back > 0 && h && Math.abs((hres - h.econ.reserves) - back / 1e6) < 1e-6 && Math.abs((hpool - h.econ.investPool) - back) < 1e-3;
    // A haven that is no more: the money follows its banks to whoever took its capital; taken by the firm's
    // own nation, it comes home out of the savings that came with the land; with no one there, it is lost.
    const gone = (() => {
      const k = deserializeGame(serializeGame(g)), kc = k.countries[c.id], kf = kc.firms.find(x => x.id === f.id);
      kf.cash = 1e9; kc.econ.reserves = Math.max(kc.econ.reserves, 1e4);
      const sent = firmFlight(k, kc, kf, 0.5), hv = k.countries[kf.haven], held = kf.abroad;
      if (!(sent > 0) || !hv) return { sent };
      const heir = k.countries.find(x => x.alive && x.id !== kc.id && x.id !== hv.id), cap = k.world.provinces[hv.capital];
      hv.alive = false; cap.owner = heir.id;
      firmHavenGone(k, kc, kf);
      const follows = kf.haven === heir.id && kf.abroad === held;
      heir.alive = false; k.world.provinces[heir.capital].owner = kc.id;
      kc.econ.investPool = Math.max(kc.econ.investPool, held);
      const pool0 = kc.econ.investPool, cash0 = kf.cash;
      firmHavenGone(k, kc, kf);
      const home = kf.haven == null && !kf.abroad && kf.cash - cash0 === held && Math.abs(pool0 - kc.econ.investPool - held) < 1e-3;
      const sent2 = firmFlight(k, kc, kf, 0.5), hv2 = k.countries[kf.haven];
      hv2.alive = false; k.world.provinces[hv2.capital].owner = -1;
      const cash1 = kf.cash;
      firmHavenGone(k, kc, kf);
      const lost = sent2 > 0 && kf.haven == null && !kf.abroad && kf.cash === cash1;
      return { sent, held, follows, home, lost };
    })();
    // An unpaid regime bid: the treasury cannot pay its share, so no tycoon's money moves either.
    const cashOf = () => c.firms.reduce((t, x) => t + (x.cash || 0), 0);
    const tr0 = c.treasury, gov0 = c.gov, rb0 = c.regimeBid;
    const to = Object.keys(GOVS).find(k => k !== c.gov && bidTycoons(g, c, k).back.length > 0);
    let bidKept = true;
    if (to) {
      c.regimeBid = { stage: 'prepare', from: c.gov, to, kind: bidKind(c.gov, to), progress: 0, need: 99, spent: 0, leaks: 0, leak: 0, method: 'test', fled: { clerks: 0, capitalists: 0 } };
      c.treasury = -(c.gdpNom || c.gdp) * 1.01;
      const cash0 = cashOf(), pool0 = c.econ.investPool;
      tickRegimeBid(g, c);
      bidKept = cashOf() === cash0 && c.econ.investPool === pool0;
      c.regimeBid = rb0; c.treasury = tr0;
    }
    // An arrested owner's money abroad leaves with them: it is not also brought home by the board.
    const ao = c.firms.find(x => !x.board && x.levels > 0 && x !== f);
    let arrestKept = true;
    if (ao) {
      ao.cash = 1e8; c.econ.reserves = Math.max(c.econ.reserves, 1e4);
      firmFlight(g, c, ao, 0.5);
      const abroad0 = ao.abroad, ex0 = (g.biz.exiles || []).length, lawP = c.laws.policing;
      c.laws.policing = 'secret';
      const ar = performAction(g, c, 'firm', 'arrest', ao);
      c.laws.policing = lawP;
      const ex = (g.biz.exiles || [])[(g.biz.exiles || []).length - 1];
      ao.ch.opL = 50;
      const back = firmHome(g, c, ao, 1);
      arrestKept = ar.ok && abroad0 > 0 && (g.biz.exiles || []).length === ex0 + 1 && ex.money === abroad0 && back === 0 && !(ao.abroad > 0);
    }
    // An owner who hates the government and fears for their fortune pays a general.
    const p = c.firms.find(x => !x.board && !(x.ch.traits || []).includes('cautious'));
    let plotted = false, favor0 = 0, favor1 = 0, gen = null;
    if (p && (c.generals || []).length) {
      for (const gl of c.generals) { gl.loyalty = 40; gl.ambition = 80; }
      p.ch.opL = -90; p.cash = 1e10; p.plot = null;
      gen = plotGeneral(c); favor0 = gen.favor || 0;
      for (let i = 0; i < 200 && !p.plot; i++) firmPlotQuarter(g, c, p, rng);
      plotted = !!p.plot; favor1 = gen.favor || 0;
    }
    // The state's actions: investigating stops the payments; seizing gives the works to the state.
    const inv = p ? performAction(g, c, 'firm', 'investigate', p) : { ok: false };
    const stopped = p && !p.plot;
    const s = c.firms.find(x => x.levels > 0 && x !== f) || c.firms.find(x => x.levels > 0);
    let st0 = 0, held = 0;
    for (const pr of provsOfNation(g, c)) for (const b of pr.buildings) { st0 += b.stateLvl || 0; if (b.own && b.own[s.id]) held += b.own[s.id]; }
    const seized = performAction(g, c, 'firm', 'seize', s);
    // Administrators take months; then the works are the state's.
    const pending = !!s.seizure && c.firms.includes(s);
    s.seizure.at = g.month; firmSeizures(g, c);
    let st1 = 0, left = 0;
    for (const pr of provsOfNation(g, c)) for (const b of pr.buildings) { st1 += b.stateLvl || 0; if (b.own && b.own[s.id]) left++; }
    const grudge = c.firms.some(x => (x.ch.mem || []).some(m => m.k === 'rivalSeized'));
    // A save keeps the strike and the money abroad.
    firmFlight(g, c, f, 0.5);
    const hh = deserializeGame(serializeGame(g)), cc = hh.countries[c.id], ff = cc.firms.find(x => x.id === f.id);
    const saved = ff && ff.strike && ff.strike.until === f.strike.until && ff.abroad === f.abroad && ff.haven === f.haven;
    play(g, 120);
    return { threats, before, after, resolved, striking, strikeHolds, freeActs, bidKept, bidTested: !!to, arrestKept, flowed, returned, gone, plotted, favor0, favor1, inv: inv.ok, stopped, seized: seized.ok && pending, st0, st1, held, left, grudge, saved, sane: __sane(g) };
  })()`);
  assert(!r.none && !r.nohaters, 'no nation with firms to test: ' + JSON.stringify(r));
  assert(r.threats > 0 && r.after < r.before, 'a firm that hates a bill threatens, and the threat lowers the bill\'s support: ' + JSON.stringify(r));
  assert(r.resolved === r.threats, 'every threat is kept or called a bluff when the bill passes: ' + JSON.stringify(r));
  assert(r.strikeHolds, 'a firm on strike builds and buys nothing, where the same firm not on strike does: ' + JSON.stringify(r));
  assert(r.bidKept && r.bidTested, 'when the treasury cannot pay a regime bid, the tycoons\' money does not move either');
  assert(r.arrestKept, 'an arrested owner\'s money abroad goes into exile with them and is not brought home twice: ' + JSON.stringify(r));
  assert(r.flowed && r.returned, 'money moved abroad goes through the reserves to the haven and comes back the same way: ' + JSON.stringify(r));
  assert(r.gone.follows && r.gone.home && r.gone.lost, 'when a haven is no more, the money held there follows whoever took its capital, comes home with the land, or is lost: ' + JSON.stringify(r.gone));
  assert(r.plotted && r.favor1 < r.favor0, 'a hostile, threatened owner pays a general, whose favour with the leader falls: ' + JSON.stringify(r));
  assert(r.inv && r.stopped, 'an investigation stops the payments');
  assert(r.seized && r.st1 - r.st0 === r.held && r.left === 0 && r.grudge, 'seizing a firm gives its works to the state and the other owners remember: ' + JSON.stringify(r));
  assert(r.saved, 'a save keeps strikes and money abroad');
  assert(r.sane.length === 0, 'the world stays sane: ' + r.sane.slice(0, 3).join(', '));
});

test('named firms: they own levels by name, keep their books, build and buy with their own money, and survive saves', () => {
  const r = run(`(() => {
    const play = (g, n) => { for (let i = 0; i < n; i++) { tick(g); g.pending.length = 0; } };
    const g = createGame('firms1', {}); setPlayer(g, 0); play(g, 120);
    // Firms draw only on their own random stream: the world's own stream is where it would be without them
    // only if nothing else changed, which step 2 no longer promises; instead their money must add up.
    const F = g.countries.filter(c => c.alive).flatMap(c => c.firms);
    const built = F.reduce((s, f) => s + (f.built || 0), 0), bought = F.reduce((s, f) => s + (f.boughtLv || 0), 0);
    const money = F.every(f => Number.isFinite(f.cash) && Number.isFinite(f.debt) && f.debt >= 0) && g.countries.every(c => !c.alive || (c.econ.investPool >= -1e-6));
    // Holdings never exceed a building's private levels, and every holding belongs to a firm of the province's nation.
    // Land that changed hands this month keeps its old holdings until next month's firm step (or a load)
    // tidies them with the nations' land lists counted again, so whether month 120 saw a conquest would
    // decide the test: count the lists and tidy first, as the next month does.
    refreshCores(g); refreshFirms(g);
    let over = 0, stray = 0;
    for (const p of g.world.provinces) for (const bd of p.buildings) if (bd.own) {
      let n = 0; for (const k in bd.own) { n += bd.own[k]; if (!g.countries[p.owner].firms.some(f => f.id === +k)) stray++; }
      if (n > Math.max(0, bd.level - (bd.stateLvl || 0))) over++;
    }
    // A firm's profit is its share of the owners' profit of the levels it holds (of those running: levels a
    // trust leaves idle earn nothing, step 5).
    // (Counted again here: a firm may buy or build a level after the month's books are made, which would
    // make the comparison depend on whether this particular month saw a purchase.)
    const c0 = g.countries.find(c => c.alive && c.firms.length), f0 = c0.firms[0];
    const pY = c0.firms.map(f => f.profitY); firmAccounts(g, c0); c0.firms.forEach((f, i) => { f.profitY = pY[i]; });
    let want = 0;
    for (const p of g.world.provinces) if (p.owner === c0.id) for (const bd of p.buildings) if (bd.own && bd.own[f0.id]) {
      const idle = heldLevelsOf(c0, bd);
      want += (bd._op || 0) * bd.own[f0.id] * (1 - holdOnOwner(c0, bd, f0.id)) / Math.max(1e-9, bd.level - (bd.stateLvl || 0) - idle);
    }
    const books = Math.abs(want - f0.profit) <= 0.51 + 1e-6 * Math.abs(want); // the books are kept in whole units
    const tycoons = F.every(f => f.ch && f.ch.role === 'tycoon' && f.ch.id >= FIRMS.CHAR_ID0 && TYCOON_GOALS[f.ch.bizGoal] && findCharacter(c0, c0.firms[0].ch.id) === c0.firms[0].ch);
    const conc = firmConcentration(g, c0);
    const h = deserializeGame(serializeGame(g));
    const kept = h.countries.every((c, i) => (c.firms || []).length === (g.countries[i].firms || []).length) && h.biz.rs === g.biz.rs && firmRng(h).getState() === firmRng(g).getState();
    let heldG = 0, heldH = 0;
    g.world.provinces.forEach((p, i) => { for (const bd of p.buildings) heldG += heldLevels(bd); for (const bd of h.world.provinces[i].buildings) heldH += heldLevels(bd); });
    play(h, 24);
    // Every firm has an agenda and a view on the economic system's law.
    const agenda = F.every(f => firmAgenda(g, g.countries.find(c => c.firms.includes(f)), f).length > 0);
    const planned = firmsOnLaw(c0, 'economy', 'planned').filter(x => x.v < 0).length;
    return { built, bought, money, firms: F.length, over, stray, books, tycoons, kept, heldSame: heldG === heldH && heldG > 0, agenda, planned, share: conc.industry }; })()`);
  assert(r.money, 'firms\' cash and debts, and the savings they draw on, must stay finite and debts non-negative');
  assert(r.built > 0 && r.bought > 0, 'in ten years firms should build and buy levels: ' + JSON.stringify(r));
  assert(r.firms >= 10, 'too few firms: ' + r.firms);
  assert(r.over === 0 && r.stray === 0, 'holdings beyond private levels or held by a foreign firm: ' + JSON.stringify(r));
  assert(r.books, 'a firm\'s profit should be its share of its buildings\' owner profit');
  assert(r.tycoons, 'every firm needs a tycoon with an id of their own and a goal, found by findCharacter');
  assert(r.kept && r.heldSame, 'a save should keep the firms, their holdings and their random stream: ' + JSON.stringify(r));
  assert(r.agenda && r.planned > 0, 'firms should want things, and oppose a planned economy: ' + JSON.stringify(r));
  console.log('    firms', r.firms, '; levels built', r.built, '; bought', r.bought, '; their share of the first nation\'s private industry', (r.share * 100).toFixed(0) + '%');
});

test('failures land on named firms and real banks; too big to fail; scandals (14b step 6)', () => {
  const r = run(`(() => {
    const play = (g, n) => { for (let i = 0; i < n; i++) { tick(g); g.pending.length = 0; } };
    const g = createGame('firms-fail', {}); play(g, 36);
    const held = (c, f) => { let n = 0; for (const p of provincesOf(g, c.id)) for (const b of p.buildings) if (b.own && b.own[f.id]) n += b.own[f.id]; return n; };
    const stateLv = c => { let n = 0; for (const p of provincesOf(g, c.id)) for (const b of p.buildings) n += b.stateLvl || 0; return n; };
    const c = g.countries.find(x => x.alive && x.id !== g.player && privateOwnersAllowed(x) && ownersAllowed(x) && x.firms.filter(f => f.levels >= 4 && f.sector !== 'Agriculture').length >= 2);
    if (!c) return { none: true };
    const out = {};
    // 1. A wave of bankruptcies closes a failing firm's works first, and names it.
    const f = c.firms.filter(x => x.levels >= 4 && x.sector !== 'Agriculture').sort((a, b) => b.levels - a.levels)[0];
    f.distress = 3; f.cash = -1;
    const h0 = held(c, f), news0 = g.log.length;
    bankruptcies(g, c, 2 / Math.max(1, c._provs.reduce((s, p) => s + p.buildings.reduce((t, b) => t + b.level, 0), 0)));
    out.closedFirst = held(c, f) < h0 && held(c, f) >= Math.floor(h0 / 2);
    out.firmLogged = (f.closedLv || 0) > 0;
    // 2. Each answer to a great firm's failure moves real money and real ownership.
    const answer = (key, cash) => {
      const k = deserializeGame(serializeGame(g)), kc = k.countries[c.id], kf = kc.firms.find(x => x.id === f.id);
      kf.debt = Math.round(firmGdpMoney(kc) * 0.02); kf.cash = cash != null ? cash : -Math.round(firmGdpMoney(kc) * 0.001); kf.distress = FIRM_MONEY.FAIL_Q;
      const cash0 = kf.cash;
      kf.rescue = { at: k.month, until: k.month + 3 };
      const t0 = kc.treasury, pool0 = kc.econ.investPool, st0 = (() => { let n = 0; for (const p of provincesOf(k, kc.id)) for (const b of p.buildings) n += b.stateLvl || 0; return n; })();
      const cap0 = kc.econ.bankCap, lv0 = (() => { let n = 0; for (const p of provincesOf(k, kc.id)) for (const b of p.buildings) if (b.own && b.own[kf.id]) n += b.own[kf.id]; return n; })();
      // Firm money is real (like the pool and the bank loans); the treasury pays it at the price level.
      const pl = kc.econ.pl || 1, cost = firmRescueCost(kc, kf), debt = Math.max(0, kf.debt) + firmBankLoans(kc, kf); // to the savers
      const res = rescueFirm(k, kc, kf, key);
      const st1 = (() => { let n = 0; for (const p of provincesOf(k, kc.id)) for (const b of p.buildings) n += b.stateLvl || 0; return n; })();
      return { ok: res.ok, paid: t0 - kc.treasury, cost: cost / 1e6 * pl, pl, cash0, cashLeft: kf.cash, poolIn: kc.econ.investPool - pool0, debt, stateGain: st1 - st0, lv0, gone: !kc.firms.includes(kf), bankHit: cap0 - kc.econ.bankCap, bailout: kf.bailout, stats: k.stats };
    };
    const B = answer('bailout'), N = answer('nationalize'), F = answer('fail');
    // A firm that still has cash pays its creditors with it first, and nothing is lost or made: the savers get
    // back what they lent, from the firm's cash and the treasury's money (at the price level).
    const BC = answer('bailout', Math.round(firmGdpMoney(g.countries[c.id]) * 0.005));
    out.bailoutCash = BC.ok && BC.cash0 > 0 && BC.cashLeft === 0 && Math.abs(BC.poolIn - BC.debt) < 1 && Math.abs(BC.paid * 1e6 / BC.pl + BC.cash0 - BC.poolIn) < 1;
    out.detail = { BC: [BC.paid, BC.pl, BC.cash0, BC.cashLeft, BC.poolIn, BC.debt] };
    const base = g.stats;
    out.bailout = B.ok && Math.abs(B.paid - B.cost) < 1e-6 && Math.abs(B.poolIn - B.debt) < 1 && B.stateGain >= 1 && B.stateGain <= Math.floor(B.lv0 / 2) && !B.gone && B.bailout && B.stats.firmBailouts === (base.firmBailouts || 0) + 1;
    out.nationalize = N.ok && Math.abs(N.paid - N.cost) < 1e-6 && N.stateGain === N.lv0 && N.gone && N.stats.firmRescueNat === (base.firmRescueNat || 0) + 1;
    out.fail = F.ok && F.paid === 0 && F.gone && F.bankHit > 0 && F.stats.firmFails > (base.firmFails || 0) && F.stats.firmLetFail === (base.firmLetFail || 0) + 1;
    Object.assign(out.detail, { B: [B.paid, B.cost, B.stateGain, B.lv0], N: [N.paid, N.cost, N.stateGain, N.lv0], F: [F.bankHit, F.gone] });
    // 3. Too big to fail: the player gets the choice, an AI government makes it at once by its politics.
    const k = deserializeGame(serializeGame(g)), kc = k.countries[c.id], kf = kc.firms.find(x => x.id === f.id);
    kf.debt = Math.round(kc.econ.bankCap * (kc.econ.pl || 1) * 4); kf.distress = FIRM_MONEY.FAIL_Q; kf.cash = -1;
    out.tooBig = firmTooBig(k, kc, kf);
    openFirmRescue(k, kc, kf);
    const dec = st => (st.firmBailouts || 0) + (st.firmRescueNat || 0) + (st.firmLetFail || 0);
    out.aiDecided = !kf.rescue && dec(k.stats) === dec(g.stats) + 1;
    const p = deserializeGame(serializeGame(g)), pc = p.countries[c.id], pf = pc.firms.find(x => x.id === f.id);
    setPlayer(p, pc.id); p.pending.length = 0;
    pf.debt = Math.round(pc.econ.bankCap * (pc.econ.pl || 1) * 4); pf.distress = FIRM_MONEY.FAIL_Q; pf.cash = -1;
    openFirmRescue(p, pc, pf);
    out.playerAsked = !!pf.rescue && p.pending.some(x => x.type === 'firmRescue' && x.firm === pf.id) && firmRescueOptions(p, pc, pf).length === 3;
    // Unanswered, the banks call in the loans when the wait is over.
    p.month = pf.rescue.until; firmQuarter(p, pc, pc.firms);
    out.lapsed = !pc.firms.includes(pf);
    // 4. A run on unprotected banks shuts real bank counters.
    const q = deserializeGame(serializeGame(g)), qc = q.countries[c.id];
    const banks = () => { let n = 0; for (const pp of provincesOf(q, qc.id)) for (const b of pp.buildings) if (b.t === 'bank') n += b.level; return n; };
    const bk0 = banks();
    bankingCrisis(q, qc, 'unregulated');
    out.counters = [bk0, banks()];
    out.countersShut = bk0 < 4 || (banks() < bk0 && banks() >= Math.floor(bk0 * 0.7));
    // 5. A scandal: bribes that came out are fined into the treasury; the banks shut the firm out; the courts have a case.
    const s = deserializeGame(serializeGame(g)), sc = s.countries[c.id], sf = sc.firms.find(x => x.id === f.id);
    sf.cash = 1e9; sf.bribes = 5e6; sf.board = false;
    const t0 = sc.treasury, n0 = s.stats.scandals || 0, text = exposeScandal(s, sc, sf, null);
    out.scandalParts = [!!text, sc.treasury - t0, sf.cash, sf.noCredit > s.month, scandalCase(s, sf), firmSecret(sf), (s.stats.scandals || 0) - n0];
    out.scandal = !!text && Math.abs((sc.treasury - t0) - 5 * (sc.econ.pl || 1)) < 1e-6 && sf.cash === 1e9 - 5e6 && sf.noCredit > s.month && scandalCase(s, sf) && firmSecret(sf) === 0 && s.stats.scandals === n0 + 1;
    // The firm's money comes from somewhere: a corrupt owner's skimming in a boom is the firm's cash becoming savings.
    sf.ch.traits = ['corrupt']; sc.econ.gap = 0.05; const cash1 = sf.cash, pool1 = sc.econ.investPool;
    firmScandalQuarter(s, sc, [sf], { chance: () => false });
    out.skim = sf.skimmed > 0 && Math.abs((cash1 - sf.cash) - (sc.econ.investPool - pool1)) < 1;
    out.sane = __sane(g).length === 0 && __sane(p).length === 0;
    return out;
  })()`);
  if (r.none) { console.log('    (no nation with two sizeable firms in this world)'); return; }
  assert(r.closedFirst && r.firmLogged, 'a failing firm\'s works must close first in a wave, at most half of them: ' + JSON.stringify(r));
  assert(r.bailout, 'a bailout pays the creditors from the treasury and takes works for the state: ' + JSON.stringify(r.detail));
  assert(r.nationalize, 'nationalizing pays the creditors and takes every work: ' + JSON.stringify(r.detail));
  assert(r.bailoutCash, 'a firm\'s own cash pays its creditors first, and the rescue neither loses nor makes money: ' + JSON.stringify(r.detail));
  assert(r.fail, 'letting it fail costs the treasury nothing and the banks lose: ' + JSON.stringify(r.detail));
  assert(r.tooBig && r.aiDecided, 'a firm whose loans would wipe out the banks is too big to fail, and an AI government decides at once: ' + JSON.stringify(r));
  assert(r.playerAsked && r.lapsed, 'the player is asked, and with no answer the firm fails when the banks stop waiting: ' + JSON.stringify(r));
  assert(r.countersShut, 'a bank run closes real bank counters: ' + JSON.stringify(r.counters));
  assert(r.scandal && r.skim, 'a scandal fines the firm into the treasury, shuts it out of credit and gives the courts a case: ' + JSON.stringify(r));
  assert(r.sane, 'the worlds stay sane');
});

test('every event option resolves without errors', () => {
  const r = run(`(() => { let ran = 0; const errs = [];
    for (const gov of ['democracy', 'communist']) {
      const base = createGame('ev-' + gov, { size: 'small', countries: 6 }); setPlayer(base, 0); const bc = base.countries[0];
      if (bc.gov !== gov) changeGovernment(base, bc, gov, 'reform', { keepLeader: true });
      for (const x of bc.generals) x.loyalty = 20; for (const p of POST_KEYS) if (bc.cabinet[p]) bc.cabinet[p].loyalty = 20;
      for (const d of bc.dissidents || []) d.popularity = 50; bc.stability = 40; if (GOVS[bc.gov].elections === 'free') bc.nextElection = base.month + 4;
      const baseRng = base.rng, baseRngState = baseRng.getState();
      for (const ev of EVENTS) for (let oi = 0; oi < ev.options.length; oi++) {
        base.rng = null;
        const g = structuredClone(base);
        base.rng = baseRng;
        g.rng = makeRng(0); g.rng.setState(baseRngState);
        const c = g.countries[0];
        try {
          if (!ev.triggered && !ev.cond(g, c)) continue;
          const ctx = ev.triggered ? { min: (POST_KEYS.map(p => c.cabinet[p]).find(Boolean) || {}).id, gen: c.generals[0].id, dis: (c.dissidents[0] || {}).id } : {};
          presentEvent(g, c, ev, ctx);
          const item = g.pending.filter(p => p.type === 'event').pop();
          if (!eventOptions(g, c, item).some(x => x.i === oi)) continue;
          resolveEvent(g, item, oi); ran++;
          for (let k = 0; k < 4; k++) { tick(g); g.pending.length = 0; }
        } catch (e) { errs.push(gov + ' ' + ev.id + '#' + oi + ': ' + e.message); }
      }
    } return { ran, errs }; })()`);
  assert(r.errs.length === 0, r.errs.slice(0, 5).join('; '));
  assert(r.ran > 60, 'only ' + r.ran + ' options exercised');
});

test('peace terms transfer provinces and set up reparations', () => {
  const r = run(`(() => { const g = createGame('peace', { size: 'small' }); setPlayer(g, 0); g.truces = {};
    const n = getNeighbors(g, 0)[0]; const w = declareWar(g, 0, n); w.gainsA = 10; w.exB = 90; g.rng = makeRng(1);
    const before = g.countries[0].provinceCount;
    let res; for (let i = 0; i < 20 && isAtWar(g, 0); i++) res = offerPeaceTerms(g, w.id, { provinces: 1, reparations: true });
    return { ok: res.ok, gained: g.countries[0].provinceCount - before, reps: (g.reparations || []).length, atWar: isAtWar(g, 0) }; })()`);
  assert(r.ok && !r.atWar, 'peace was not signed');
  assert(r.gained >= 1, 'no province changed hands');
  assert(r.reps === 1, 'no reparations scheduled');
});

test('every war keeps a record of its battles and its dead, remembered after the peace', () => {
  const r = run(`(() => { const g = createGame('battles', { size: 'small' }); setPlayer(g, 0); g.truces = {};
    const n = getNeighbors(g, 0)[0]; const w = declareWar(g, 0, n);
    for (let i = 0; i < 24 && g.wars.includes(w); i++) { tick(g); g.pending.length = 0; }
    const B = w.battles || [], L = w.lost || { A: 0, B: 0 }, dead = Object.values(w.dead).reduce((s, x) => s + x, 0);
    const out = { n: B.length, fought: (w.fought.A + w.fought.B), lost: L.A + L.B, dead, toll: (w.toll || []).length,
      ok: B.every(b => g.world.provinces[b.p] && g.countries[b.at] && g.countries[b.df] && b.deadA >= 0 && b.deadD >= 0 && typeof b.win === 'boolean'),
      last: w.toll && w.toll.length ? w.toll[w.toll.length - 1] : null };
    if (g.wars.includes(w)) endWar(g, w, 'peace');
    const past = (g.pastWars || []).find(x => x.id === w.id);
    out.past = !!past && past.lost.A + past.lost.B === Math.round(L.A) + Math.round(L.B);
    out.perNation = !!past && past.dead && Object.keys(w.dead).every(id => past.dead[id] === Math.round(w.dead[id]));
    out.news = g.log.slice(-40).some(l => /soldiers fell in [0-9]+ battles/.test(l.text || l.t || l.msg || JSON.stringify(l)));
    const g2 = deserializeGame(serializeGame(g));
    out.saved = (g2.pastWars || []).some(x => x.id === w.id);
    return out; })()`);
  assert(r.n > 0 && r.fought >= r.n, 'no battles recorded: ' + JSON.stringify(r));
  assert(r.ok, 'a battle record is malformed');
  assert(Math.abs(r.lost - r.dead) < 1 + r.dead * 1e-6, 'the toll by side does not add up to the dead: ' + r.lost + ' vs ' + r.dead);
  assert(r.toll >= 2 && r.last[1] + r.last[2] > 0, 'no monthly toll');
  assert(r.past, 'the ended war is not remembered');
  assert(r.news || r.lost < 50, 'the end of the war does not count its dead in the news: ' + r.lost);
  assert(r.saved, 'the record of past wars is not saved');
  assert(r.perNation, 'each nation\'s dead are remembered after the peace');
});

test('unrest per province adds up to the nation and lies where its causes are', () => {
  const r = run(`(() => { const g = createGame('unrest', { size: 'small' }); setPlayer(g, 0);
    // The provinces add up to the nation when they are computed (monthly, in tickCountry); wars and migration
    // later in the month move people between them, so weigh each province by its people at that moment.
    const tpu = tickProvinceUnrest;
    tickProvinceUnrest = function (game, c, ...rest) { tpu(game, c, ...rest); c.__m = game.month; for (const p of game.world.provinces) if (p.owner === c.id) { p.__w = p.pop; p.__o = c.id; p.__m = game.month; } };
    for (let i = 0; i < 60; i++) { tick(g); g.pending.length = 0; }
    tickProvinceUnrest = tpu;
    const out = [];
    for (const c of g.countries.filter(x => x.alive)) {
      // A peace can move provinces after the computation, so take the provinces the nation held at that moment.
      const ps = g.world.provinces.filter(p => p.__o === c.id && p.__m === c.__m), tot = ps.reduce((s, p) => s + p.__w, 0);
      // A nation born later in the month (a rebel state proclaimed in a civil war) held nothing when unrest was computed.
      if (!ps.length) continue;
      const mean = ps.reduce((s, p) => s + p.__w * (p.unrestRel == null ? 1 : p.unrestRel), 0) / tot;
      out.push({ mean, ok: ps.every(p => p.unrestRel >= 0 && provinceUnrest(g, p) >= 0 && provinceUnrest(g, p) <= 100) });
    }
    const g2 = deserializeGame(serializeGame(g));
    const same = g.world.provinces.every((p, i) => Math.abs((p.unrestRel || 1) - (g2.world.provinces[i].unrestRel || 1)) < 1e-3);
    return { out, same }; })()`);
  assert(r.out.every(x => Math.abs(x.mean - 1) < 1e-6 && x.ok), 'province unrest does not add up: ' + JSON.stringify(r.out.slice(0, 3)));
  assert(r.same, 'province unrest is not saved');
});

test('conquest raises infamy, occupies land and integrates it over 20 years', () => {
  const r = run(`(() => { const g = createGame('inf', { size: 'small' }); setPlayer(g, 0); g.truces = {};
    const n = getNeighbors(g, 0)[0]; declareWar(g, 0, n);
    const t = pickFrontProvince(g, [0], [n]); const p = g.world.provinces[t[0]];
    transferProvince(g, p.id, 0); refreshCores(g);
    const out = { infamy: g.countries[0].infamy, occ: occupationFactor(g, p), nonCore: g.countries[0].nonCoreCount };
    endWar(g, g.wars[0], 'peace');
    for (let i = 0; i < 245 && p.owner === 0; i++) { tick(g); g.pending.length = 0; }
    out.integrated = p.owner !== 0 || p.core === 0;
    return out; })()`);
  assert(r.infamy >= 5, 'declaring war added no infamy');
  assert(r.occ > 0.9, 'conquered province not occupied');
  assert(r.nonCore >= 1, 'conquered province counted as core');
  assert(r.integrated, 'province never integrated or revolted');
});

test('subjects pay tribute, can win independence, and fallen nations can be restored', () => {
  const r = run(`(() => { const g = createGame('subj', { size: 'small' }); setPlayer(g, 0); g.truces = {};
    const me = g.countries[0]; const n = getNeighbors(g, 0)[0]; const S = g.countries[n];
    makeSubject(g, 0, n, 'vassal', 'war');
    const t0 = me.treasury; for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const paid = S.tributePaid > 0;
    // A subject that wins its war of independence goes free.
    const w = declareIndependence(g, n, []); w.gainsA = 5; endWar(g, w, 'peace');
    const freed = S.overlord == null;
    // Conquer a nation entirely, then restore it.
    const v = g.countries.find(c => c.alive && c.id !== 0 && getNeighbors(g, 0).includes(c.id));
    for (const p of provincesOf(g, v.id)) transferProvince(g, p.id, 0);
    const dead = !v.alive;
    const res = releaseNation(g, 0, v.id, { gov: me.gov, subject: 'protectorate' });
    for (let i = 0; i < 12; i++) { tick(g); g.pending.length = 0; }
    return { paid, freed, dead, restored: res.ok && v.alive && v.overlord === 0 && v.provinceCount > 0, bad: __sane(g) }; })()`);
  assert(r.paid, 'vassal paid no tribute');
  assert(r.freed, 'winning independence did not free the subject');
  assert(r.dead && r.restored, 'conquered nation was not restored as a protectorate');
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('vassals are held to an arms limit while subjects, and lose it when free', () => {
  const r = run(`(() => { const g = createGame('subjarms', { size: 'small' }); setPlayer(g, 0); g.truces = {};
    const n = getNeighbors(g, 0)[0]; const S = g.countries[n];
    makeSubject(g, 0, n, 'vassal', 'war');
    S.revanchism = 0; S.policy.military = 9;
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const limited = !!(S.treaty && S.treaty.subject && S.treaty.by[0] === 0);
    const capped = S.treaty && (S.treaty.broken || S.policy.military <= S.treaty.milCap + 0.05);
    const odds = independenceOdds(g, S);
    freeSubject(g, n, 'released');
    return { limited, capped, odds: odds.need > 0 && odds.mine > 0, cleared: S.treaty == null, bad: __sane(g) }; })()`);
  assert(r.limited, 'vassal has no arms limit');
  assert(r.capped, 'vassal military spending above its limit without breaking it');
  assert(r.odds, 'independence odds not computed');
  assert(r.cleared, 'freed subject kept its arms limit');
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('blocs trade inside a shared market, defend members and apply a common tariff', () => {
  const r = run(`(() => { const g = createGame('blocs', { size: 'small' }); setPlayer(g, 0); g.truces = {};
    const n = getNeighbors(g, 0)[0];
    setRel(g, 0, n, 80); // members who fall out with the leader leave, so keep this one friendly
    const cu = foundBloc(g, 0, 'customs'); joinBloc(g, cu, n); cu.tariff = 0.4;
    const pact = foundBloc(g, 0, 'pact'); joinBloc(g, pact, n);
    // Bloc trade can pause when members happen to have the same surpluses; count the whole year.
    let blocTrade = 0;
    for (let i = 0; i < 12; i++) { tick(g); g.pending.length = 0; for (const k of GOOD_KEYS) blocTrade += g.countries[n].econ.blocEx[k] + g.countries[n].econ.blocIm[k]; }
    const tariffOk = effectiveTariff(g, g.countries[n]) === 0.4;
    // An attack on the neighbor must pull us in (we are the player: we get asked).
    const attacker = g.countries.find(c => c.alive && c.id !== 0 && c.id !== n && getNeighbors(g, n).includes(c.id));
    let asked = null;
    if (attacker) { declareWar(g, attacker.id, n); asked = g.pending.some(p => p.type === 'allyCall' && p.bloc); }
    return { blocTrade, tariffOk, asked, bad: __sane(g) }; })()`);
  assert(r.blocTrade > 0, 'no trade inside the customs union');
  assert(r.tariffOk, 'common tariff not applied');
  assert(r.asked !== false, 'pact member was not called to defend');
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('every founding partner decides: friends accept, rivals decline, AI blocs are weighed', () => {
  const r = run(`(() => { const g = createGame('blocfound', { size: 'small' }); setPlayer(g, 0); g.truces = {};
    const a = 1, b = 2;
    const tries = rel => { let ok = 0; for (let i = 0; i < 40; i++) { setRel(g, a, b, rel); const x = proposeBloc(g, a, b, 'freeTrade'); if (x) { ok++; dissolveBloc(g, x); } } return ok; };
    const friendly = tries(90), hostile = tries(-60);
    setRel(g, a, b, 90); const chanceFriend = foundingChance(g, g.countries[b], a, 'pact');
    setRel(g, a, b, -60); const chanceFoe = foundingChance(g, g.countries[b], a, 'pact');
    // A founding partner already in a bloc of that kind cannot accept.
    setRel(g, a, b, 90); const ft = foundBloc(g, b, 'freeTrade'); joinBloc(g, ft, 3);
    const taken = foundingChance(g, g.countries[b], a, 'customs');
    dissolveBloc(g, ft);
    // Over 40 years, AI blocs keep forming even though partners can say no.
    for (let i = 0; i < 480; i++) { tick(g); g.pending.length = 0; }
    return { friendly, hostile, chanceFriend, chanceFoe, taken, blocs: (g.blocs || []).length, bad: __sane(g) }; })()`);
  console.log('    founded with a friend', r.friendly, 'of 40, with a rival', r.hostile, 'of 40; pact chance', r.chanceFriend.toFixed(2), 'vs', r.chanceFoe.toFixed(2), '; blocs after 40 years:', r.blocs);
  assert(r.friendly > r.hostile + 10, 'friends should accept far more often than rivals');
  assert(r.hostile < 10, 'rivals should mostly decline');
  assert(r.chanceFriend > r.chanceFoe, 'chance should rise with relations');
  assert(r.taken === 0, 'a partner already in an economic bloc cannot found another');
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('designations, separatism and federation work', () => {
  const r = run(`(() => { const g = createGame('fed', { size: 'small' });
    const big = g.countries.slice().sort((x, y) => y.provinceCount - x.provinceCount)[0].id;
    setPlayer(g, big); g.truces = {};
    const me = g.countries[big]; me.pc = 100;
    const home = provincesOf(g, big).find(p => p.id !== me.capital);
    const sez = setDesignation(g, home.id, 'sez').ok && home.designation === 'sez';
    const colonyRefused = !setDesignation(g, home.id, 'colonial').ok;
    // Conquered land grows a separatist movement; a referendum can settle it.
    const n = getNeighbors(g, big).sort((x, y) => g.countries[y].provinceCount - g.countries[x].provinceCount)[0];
    for (const p of provincesOf(g, n).filter(p => p.id !== g.countries[n].capital).slice(0, 2)) transferProvince(g, p.id, big);
    for (let i = 0; i < 24; i++) { tick(g); g.pending.length = 0; }
    const sep = Object.values(me.separatists || {}).some(s => s.support > 10);
    // A confederation of like-minded nations federates.
    const h = createGame('fed2', { size: 'small' }); setPlayer(h, 0); const m = getNeighbors(h, 0)[0];
    h.countries[m].gov = h.countries[0].gov; setRel(h, 0, m, 90);
    const b = foundBloc(h, 0, 'confederation'); joinBloc(h, b, m); h.countries[0].pc = 100;
    const fed = playerFederate(h, b.id).ok && !h.countries[m].alive && h.countries[0].federal;
    for (let i = 0; i < 6; i++) { tick(h); h.pending.length = 0; }
    return { sez, colonyRefused, sep, fed, bad: __sane(g).concat(__sane(h)) }; })()`);
  assert(r.sez, 'could not create a special economic zone');
  assert(r.colonyRefused, 'core land accepted colonial administration');
  assert(r.sep, 'no separatism in conquered land');
  assert(r.fed, 'confederation did not federate');
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('hung parliaments form coalitions that can collapse', () => {
  const r = run(`(() => { const g = createGame('coal', { size: 'small' });
    const c = g.countries.find(x => GOVS[x.gov].elections === 'free' && x.parties.length >= 4);
    if (!c) return { skip: true };
    const seats = {}; c.parties.forEach((p, i) => { seats[p.id] = i === 0 ? 80 : Math.floor(120 / (c.parties.length - 1)); });
    const opt = formGovernment(g, c, seats);
    applyGovernment(g, c, opt);
    const formed = opt.partners.length > 0 ? !!c.coalition && c.coalition.partners.length === opt.partners.length : !!(c.coalition && c.coalition.minority);
    c.lastElection = { month: g.month, results: c.parties.map(p => ({ id: p.id, seats: seats[p.id] })) };
    // An ignored partner eventually walks out and brings the government down.
    let fell = false;
    if (c.coalition && c.coalition.partners.length) {
      const pt = c.coalition.partners[0]; pt.demand = { key: 'welfare', op: '>=', value: 25 };
      const before = c.nextElection;
      for (let i = 0; i < 120 && c.coalition && !fell; i++) { pt.satisfaction = 5; tickCoalition(g, c); if (c.nextElection < before || !c.coalition || !c.coalition.partners.includes(pt)) fell = true; }
    } else fell = true;
    return { formed, fell }; })()`);
  if (r.skip) return;
  assert(r.formed, 'no government formed from a hung parliament');
  assert(r.fell, 'an ignored partner never walked out');
});

test('number breakdowns add up and history is recorded', () => {
  // A truce with everyone, so the nation whose history is checked lives through the 30 months.
  const r = run(`(() => { const g = createGame('why1', { size: 'small' }); setPlayer(g, 0); for (const o of g.countries) if (o.id !== 0) g.truces[truceKey(0, o.id)] = 40; for (let i = 0; i < 30; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0], W = c._why;
    const pcOk = c.pc === undefined && typeof pcIncome === 'undefined'; // political capital is retired
    const parts = ['approval', 'stability', 'unrest'].map(k => W && W[k] && W[k].parts.length > 3 && isFinite(W[k].target));
    const H = c.hist, other = g.countries[1].hist;
    const s = serializeGame(g);
    return { pcOk, parts, len: H.gdp.length, unrest: H.unrest.length, otherUnrest: !!other.unrest, prices: Object.keys(g.priceHist).length, years: c.histY.month.length, noCache: !s.includes('"_provs"') && !s.includes('"_why"') }; })()`);
  assert(r.pcOk, 'political capital parts do not add up');
  assert(r.parts.every(Boolean), 'missing breakdowns: ' + JSON.stringify(r.parts));
  assert(r.len === 30 && r.unrest === 30, `history lengths ${r.len}/${r.unrest}`);
  assert(!r.otherUnrest, 'AI nations should not record player-only series');
  assert(r.prices >= 10 && r.years === 2, `prices ${r.prices}, years ${r.years}`);
  assert(r.noCache, 'transient caches leaked into the save');
});

test('laws: presets are neutral, bills pass or fail, AI reforms', () => {
  const r = run(`(() => { const g = createGame('law1', { size: 'small', countries: 10 }); setPlayer(g, 0); const c = g.countries[0];
    const neutral = g.countries.every(x => Object.values(lawFx(x)).every(v => v === 0));
    for (let i = 0; i < 2; i++) { tick(g); g.pending.length = 0; }
    c.pc = 100; const cat = 'press', opt = Object.keys(LAW_CATS.press.opts).find(o => o !== c.laws.press);
    const p1 = proposeLaw(g, c, cat, opt).ok, p2 = proposeLaw(g, c, 'labor', 'none').ok;
    let months = 0; while (c.reform && months < 60) { tick(g); g.pending.length = 0; months++; }
    const resolved = !c.reform;
    if (GOVS[c.gov].elections !== 'free') { c.pc = 100; proposeLaw(g, c, 'church', Object.keys(LAW_CATS.church.opts).find(o => o !== c.laws.church)); lawAction(g, 'decree'); }
    for (let i = 0; i < 480; i++) { tick(g); g.pending.length = 0; }
    const changed = g.countries.filter(x => x.alive && x.id !== 0 && LAW_KEYS.some(k => x.laws[k] !== LAW_PRESETS[x.gov][k])).length;
    const labels = g.countries.filter(x => x.alive).map(constitutionLabel);
    return { neutral, p1, p2, resolved, months, changed, labels, bad: __sane(g) }; })()`);
  assert(r.neutral, 'preset laws should have no net effect');
  assert(r.p1 && !r.p2, 'one bill at a time');
  assert(r.resolved, 'bill never resolved');
  assert(r.changed >= 1, 'AI never reformed its laws');
  assert(r.bad.length === 0, r.bad.join('; '));
  console.log('    bill took', r.months, 'months; AI nations with reformed laws:', r.changed, '; e.g.', [...new Set(r.labels)].slice(0, 6).join(', '));
});

test('interest-group leaders act and constitutional crises fire', () => {
  const r = run(`(() => { const g = createGame('ig1', { size: 'small', countries: 8 }); setPlayer(g, 0); const c = g.countries[0];
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const L = c.igLeaders, all = FACTION_KEYS.every(f => L[f] && L[f].role === 'igLeader');
    c.pc = 100; const f = 'workers', before = L[f].id;
    const m = igAction(g, f, 'coopt').ok, d = igAction(g, f, 'discredit').ok, replaced = c.igLeaders[f].id !== before;
    const s = serializeGame(g), h = deserializeGame(s), kept = h.countries[0].igLeaders.workers.name === c.igLeaders.workers.name;
    // Force a term-limit crisis in a democracy.
    if (GOVS[c.gov].elections !== 'free') changeGovernment(g, c, 'democracy', 'reform', { keepLeader: true });
    c.leader.since = g.month - 120;
    const ev = eventById('termLimit'), ok = ev.cond(g, c);
    presentEvent(g, c, ev, {}); const item = g.pending.pop(); resolveEvent(g, item, 0);
    const newLeader = c.leader.since === g.month || g.month - c.leader.since < 2;
    return { all, m, d, replaced, kept, ok, newLeader, bad: __sane(g) }; })()`);
  assert(r.all, 'every group should have a leader');
  assert(r.m && r.d && r.replaced, 'leader actions failed');
  assert(r.kept, 'leaders lost on save/load');
  assert(r.ok && r.newLeader, 'term-limit crisis did not work');
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('AI nations face crises; regional elections, referendums and the press work', () => {
  const r = run(`(() => { const g = createGame('arena1', { size: 'small', countries: 10 }); setPlayer(g, 0); const c = g.countries[0];
    if (GOVS[c.gov].elections !== 'free') changeGovernment(g, c, 'democracy', 'reform', { keepLeader: true });
    c.laws.electoral = 'constituencies';
    for (let i = 0; i < 360; i++) { tick(g); g.pending.length = 0; }
    const aiCrises = g.log.filter(n => n.kind === 'crisis' && !n.ids.includes(0)).length;
    if (!c.lastElection || c.lastElection.sham || !c.lastElection.prov) { if (GOVS[c.gov].elections !== "free") changeGovernment(g, c, "democracy", "reform", { keepLeader: true }); runElection(g, c); g.pending.length = 0; }
    const E = c.lastElection, provOk = E && E.prov && Object.keys(E.prov).length > 0 && E.results.reduce((s, x) => s + x.seats, 0) === 200;
    c.pc = 100; c.reform = null; c.laws.suffrage = 'universal'; const cat = 'church', opt = Object.keys(LAW_CATS.church.opts).find(o => o !== c.laws.church);
    const ref = holdReferendum(g, c, cat, opt);
    const barons = g.countries.reduce((s, x) => s + (x.barons || []).length, 0);
    // The press check, not the nation's finances: a nation left unattended for 30 years may be past borrowing, so it is given the means first.
    let pressOk = true; if (c.barons && c.barons.length) { c.treasury = Math.max(c.treasury, 0.01 * (c.gdpNom || c.gdp)); pressOk = pressAction(g, 0, 'court').ok; }
    const h = deserializeGame(serializeGame(g));
    return { aiCrises, provOk, ref: ref.ok, barons, pressOk, reload: JSON.stringify(h.countries[0].laws) === JSON.stringify(c.laws), bad: __sane(g) }; })()`);
  assert(r.aiCrises > 0, 'AI nations never faced a crisis');
  assert(r.provOk, 'regional election results missing or seats do not add to 200');
  assert(r.ref, 'referendum could not be held');
  assert(r.barons > 0 && r.pressOk, 'no press barons');
  assert(r.reload, 'laws lost on reload');
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('wars are fought on the map: occupation, fronts, peace, mobilization', () => {
  const r = run(`(() => { const g = createGame('war2', { size: 'small', countries: 8 }); setPlayer(g, 0); const c = g.countries[0];
    const t = getNeighbors(g, 0)[0]; g.truces = {};
    declareWar(g, 0, t); const w = g.wars[g.wars.length - 1];
    c.pc = 100; const mob = setMobilized(g, c, true).ok; setPosture(g, w.id, 'offensive');
    const ownBefore = g.world.provinces.filter(p => p.owner === t).length;
    // Provinces passing to the attacker (a civil war or a secession in the defender can split it on its own).
    const tProvs = new Set(g.world.provinces.filter(p => p.owner === t).map(p => p.id));
    let occSeen = 0, transferredDuring = false;
    for (let i = 0; i < 60 && g.wars.includes(w); i++) { tick(g); g.pending.length = 0; occSeen = Math.max(occSeen, g.world.provinces.filter(p => p.occ != null).length); if (g.wars.includes(w) && g.world.provinces.some(p => tProvs.has(p.id) && p.owner === 0) && !g.log.some(n => /capitulates/.test(n.text))) transferredDuring = true; }
    const save = serializeGame(g), h = deserializeGame(save);
    const sameOcc = g.world.provinces.every((p, i) => (p.occ == null) === (h.world.provinces[i].occ == null));
    const armyUp = c.mobilized ? armyTarget(c) > 0 : true;
    if (g.wars.includes(w)) endWar(g, w, 'peace');
    const cleared = g.world.provinces.every(p => p.occ == null || ![0, t].includes(p.owner));
    return { mob, occSeen, transferredDuring, sameOcc, cleared, armyUp, demob: (tick(g), g.pending.length = 0, !c.mobilized || isAtWar(g, 0)), bad: __sane(g) }; })()`);
  assert(r.mob, 'could not mobilize');
  assert(r.occSeen > 0, 'no province was ever occupied');
  assert(!r.transferredDuring, 'provinces changed owner mid-war without a capitulation');
  assert(r.sameOcc, 'occupation lost on save/load');
  assert(r.cleared, 'occupation not cleared at peace');
  assert(r.demob, 'did not demobilize after the war');
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('movements are radical wings of interest groups; support is a meter', () => {
  const r = run(`(() => { const g = createGame('wing1', { size: 'small', countries: 8 }); setPlayer(g, 0); const c = g.countries[0];
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const m = c.movements.labor; m.support = 20; m.radicalism = 70; m.leader = null;
    // A group's leader retires now and then (1 in 200 a month, laws.js) after the movements' month, and the wing
    // takes the new one the next month: so allow up to three months, whatever this world's dice.
    const isShared = () => c.movements.labor.leader && c.movements.labor.leader === c.igLeaders.workers && c.igLeaders.workers.stance === 'radical';
    for (let i = 0; i < 3; i++) { m.support = Math.max(m.support, 20); m.radicalism = Math.max(m.radicalism, 70); tick(g); g.pending.length = 0; if (isShared()) break; }
    const shared = isShared();
    const drag = radicalWingPressure(c, 'workers') > 0;
    const sup = c.support >= 0 && c.support <= 100 && c._why.support.parts.length === 3;
    const unique = new Set(allCharacters(c).map(x => x.id)).size === allCharacters(c).length;
    return { shared, drag, sup, unique }; })()`);
  assert(r.shared, 'movement and interest group should share a radical leader');
  assert(r.drag, 'a radical wing should weigh on its group');
  assert(r.sup, 'support meter missing');
  assert(r.unique, 'characters listed twice');
});

test('characters have goals, memories and opinions that change what they do', () => {
  const r = run(`(() => { const g = createGame('agency1', { size: 'small', countries: 8 }); setPlayer(g, 0); const c = g.countries[0];
    const court = courtOf(c);
    const allGoals = court.every(ch => GOALS[ch.goal]);
    // Dismissing a minister is remembered, and lowers their opinion of the leader.
    const post = POST_KEYS[1], m = c.cabinet[post];
    const op0 = opinionOf(g, c, m, c.leader);
    c.pc = 100; dismissMinister(g, post);
    const remembered = m.mem.some(x => x.k === 'dismissed' && x.a === c.leader.id) && opinionOf(g, c, m, c.leader) <= op0 - 30;
    // Honoring a general is remembered as a kindness.
    const gen = c.generals[0]; characterAction(g, 'honor', gen.id);
    const honored = opinionParts(g, c, gen, c.leader).some(p => p[0] === MEMORY_KINDS.honored.text && p[1] > 0);
    // A minister who wants riches really moves money out of the treasury.
    const fin = c.cabinet.finance || c.cabinet.chief; fin.goal = 'wealth'; c.corruption = 60;
    const t0 = c.treasury, w0 = fin.wealth || 0;
    for (let i = 0; i < 3; i++) { g.month++; tickAgency(g, c); }
    const skimmed = (fin.wealth || 0) > w0 && c.treasury < t0;
    // A minister whose cause is ignored for years, and who dislikes the leader, resigns.
    const d = c.cabinet.interior || c.cabinet.foreign; d.goal = 'faction'; d.faction = d.faction || 'workers'; d.frust = 20; d.goalSat = -1;
    rememberDeed(g, d, 'arrested', c.leader, -80);
    let resigned = false;
    for (let i = 0; i < 60 && !resigned; i++) { g.month++; d.frust = 20; d.goalSat = -1; tickAgency(g, c); resigned = !POST_KEYS.some(p => c.cabinet[p] === d); }
    // Goals shape war: a leader seeking glory is more aggressive than one seeking order.
    c.leader.goal = 'glory'; const ag = leaderAggression(c); c.leader.goal = 'order'; const ao = leaderAggression(c);
    // Memories survive a save.
    const g2 = deserializeGame(serializeGame(g));
    const saved = findCharacter(g2.countries[0], gen.id).mem.length === gen.mem.length;
    // Twenty years of an AI world stay sane.
    for (let i = 0; i < 240; i++) { tick(g); g.pending.length = 0; }
    const sane = __sane(g).length === 0 && g.countries.every(x => !x.alive || courtOf(x).every(ch => Number.isFinite(ch.opL) && ch.mem.length <= MEMORY_CAP));
    return { allGoals, remembered, honored, skimmed, resigned, aggr: ag > ao, saved, sane }; })()`);
  for (const k in r) assert(r[k], k);
});

test('a movement takes to the streets before it can seize power; defeat, not war, feeds nationalists', () => {
  const r = run(`(() => { const g = createGame('rise1', { size: 'small', countries: 8 }); setPlayer(g, 0); const c = g.countries[0];
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    if (c.gov === 'theocracy') changeGovernment(g, c, 'democracy', 'reform', { keepLeader: true });
    const gov0 = c.gov, m = c.movements.clerical, chance = g.rng.chance;
    const push = st => { for (const k of MOVEMENT_KEYS) if (k !== 'clerical') c.movements[k].support = 0; m.support = 30; m.radicalism = 95; c.stability = st; c.monthsInRegime = 24; g.rng.chance = p => p > 0; tickMovements(g, c); g.rng.chance = chance; };
    push(30);
    const first = { gov: c.gov, screen: g.pending.some(p => p.type === 'movement' && p.key === 'clerical'), streets: m.streets === g.month };
    g.pending.length = 0; g.month += 3; push(50);
    const strong = c.gov; g.pending.length = 0; g.month += 3; push(30);
    const upr = g.pending.find(p => p.type === 'uprising' && p.uprising && p.uprising.gov === 'theocracy');
    if (upr) resolveUprising(g, c, upr.uprising, 'stepdown');
    const N = MOVEMENTS.nationalist.support, auth = c.ideo.auth; c.ideo.auth = 0;
    c.warExhaustion = 50; c.revanchism = 0; const winner = N(c); c.revanchism = 0.5; const loser = N(c); c.ideo.auth = auth;
    return { gov0, first, strong, uprising: !!upr, after: c.gov, winner, loser }; })()`);
  assert(r.first.gov === r.gov0, 'the first uprising should only be strikes');
  assert(r.first.screen && r.first.streets, 'the player should get the movement screen');
  assert(r.strong === r.gov0, 'a movement should not seize power while stability is 45 or more');
  assert(r.uprising && r.after === 'theocracy', `a warned movement should trigger a fightable uprising when the regime is weak (got ${r.after})`);
  assert(r.loser > r.winner * 1.8, `defeat should feed nationalists far more than war alone (${r.winner.toFixed(1)} vs ${r.loser.toFixed(1)})`);
});

test('money: central banks hit their target, printing inflates and erodes debt, wages lag', () => {
  // Every nation of one world keeps a central bank, and the test reads the middle nation's inflation (the
  // median of their averages over years 10–15). One nation's reading depends on its random path: a crisis or a
  // change of regime can carry it to 6–7% (the test once moved from seed to seed as other changes reshuffled
  // which one), but the middle of six is a property of the rule, not of one path.
  const r = run(`(() => { const g = createGame('money2', { size: 'small', countries: 6 }); setPlayer(g, 0);
    // Keep the central bank: a revolution can replace the monetary law, and then this would not test a central bank.
    // A target is met on average: one year's reading can be a slump's deflation, so take each year's from 10 to 15.
    const sum = {}, n = {};
    for (let i = 0; i < 180; i++) {
      for (const k of g.countries) if (k.alive && k.laws) k.laws.monetary = 'centralBank';
      tick(g); g.pending.length = 0;
      if (i >= 119 && (i + 1) % 12 === 0) for (const k of g.countries) if (k.alive && k.econ) { sum[k.id] = (sum[k.id] || 0) + inflationYoY(k); n[k.id] = (n[k.id] || 0) + 1; }
    }
    const avgs = Object.keys(sum).filter(id => n[id] === 6).map(id => sum[id] / n[id]).sort((x, y) => x - y);
    const cb = avgs.length % 2 ? avgs[(avgs.length - 1) / 2] : (avgs[avgs.length / 2 - 1] + avgs[avgs.length / 2]) / 2;
    // Switch to printing money and run a deficit, in the biggest nation still standing (the first may have been
    // conquered on this world's path), played so that no AI policy undoes the printing.
    const c = g.countries.filter(k => k.alive).sort((x, y) => y.pop - x.pop || x.id - y.id)[0];
    setPlayer(g, c.id);
    c.laws.monetary = 'state'; c.policy.moneyGrowth = 30; c.policy.monetize = true; c.treasury = -c.gdpNom * 0.8;
    const debt0 = -c.treasury / c.gdpNom, pl0 = c.econ.pl;
    // Keep printing for the same reason: a regime that falls during the inflation brings its own monetary law
    // and policy, and then this would not test printing.
    let minWage = 2; for (let i = 0; i < 48; i++) { c.laws.monetary = 'state'; c.policy.moneyGrowth = 30; c.policy.monetize = true; tick(g); g.pending.length = 0; minWage = Math.min(minWage, c.econ.realWage); }
    const debt1 = -c.treasury / c.gdpNom, hot = inflationYoY(c);
    const h = deserializeGame(serializeGame(g));
    return { cb, avgs, hot, priceRise: c.econ.pl / pl0, debt0, debt1, minWage, kept: Math.abs(h.countries[c.id].econ.pl - c.econ.pl) < 1e-3 * c.econ.pl, bad: __sane(g) }; })()`);
  assert(r.avgs.length >= 3, 'enough nations survive to read a middle one: ' + JSON.stringify(r.avgs));
  assert(r.cb > -0.02 && r.cb < 0.06, 'central bank inflation off target (the middle nation, average of years 10–15): ' + r.cb + ' ' + JSON.stringify(r.avgs));
  assert(r.hot > 0.15 && r.priceRise > 1.5, "printing did not inflate: " + JSON.stringify(r));
  assert(r.debt1 < r.debt0, 'inflation should erode the debt ratio');
  assert(r.minWage < 0.97, 'real wages should lag rising prices');
  assert(r.kept, 'price level lost on save/load');
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('4c: the jobless stay jobless, go back to the land slowly and only where there is room', () => {
  const r = run(`(() => {
    const mk = () => { const g = createGame('jobless1', { size: 'small', countries: 6 }); setPlayer(g, 0); for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; } return g; };
    const a = mk(), b = mk(), m = mk();
    const pick = g => g.world.provinces.filter(p => p.owner === 0 && p.pops && p.jobs).sort((x, y) => y.pops.workers - x.pops.workers)[0];
    const pa = pick(a), pb = pick(b), pm = pick(m), extra = pa.pops.workers * 0.06, mass = pa.pops.workers;
    // An ordinary layoff (6% of the province's workers) and a mass one (as many again as have work).
    pb.pops.workers += extra; pb.pop += extra; pm.pops.workers += mass; pm.pop += mass;
    // No building-site hiring this month: the jobless take site jobs before peasants do, which would move the
    // peasant count for a reason other than going back to the land.
    for (const g of [a, b, m]) for (const p of g.world.provinces) p.siteJ = 0;
    // No openings for workers or laborers in the province either, for the month. Where the unlaid-off world has a
    // factory opening, it fills it from its idle laborers and peasants (JOBLESS.FILL), while the laid-off world fills
    // it from its own jobless, who stay workers: the comparison would then count that hiring as laid-off workers
    // leaving. And a jobless worker takes a laborer's opening before anything else, which would empty the workers'
    // ranks for a reason other than going back to the land. Both trades' jobs are held at the hands already there.
    const held = new Set([pa, pb, pm]), jobsOf0 = provinceJobs;
    provinceJobs = (c, p) => {
      const J = jobsOf0(c, p);
      if (held.has(p)) for (const t of ['workers', 'laborers']) J[t] = Math.min(J[t], p.pops[t]);
      return J;
    };
    const peas0 = [pa.pops.peasants, pb.pops.peasants, pm.pops.peasants], work0 = [pa.pops.workers, pb.pops.workers];
    try { tick(a); a.pending.length = 0; tick(b); b.pending.length = 0; tick(m); m.pending.length = 0; }
    finally { provinceJobs = jobsOf0; }
    const dPeas = (pb.pops.peasants - peas0[1]) - (pa.pops.peasants - peas0[0]);
    const dPeasMass = (pm.pops.peasants - peas0[2]) - (pa.pops.peasants - peas0[0]);
    const dWork = (pb.pops.workers - work0[1]) - (pa.pops.workers - work0[0]);
    // Land: full room where peasants are few, none where they fill the land.
    const q = pa, cap = peasantLandCap(q, a.countries[0]), keep = q.pops.peasants;
    q.pops.peasants = cap * 0.2; const roomFew = landRoom(q, a.countries[0]);
    q.pops.peasants = cap * 1.1; const roomFull = landRoom(q, a.countries[0]);
    q.pops.peasants = keep;
    const S = joblessSummary(b, b.countries[0]);
    return { extra, mass, dPeas, dPeasMass, dWork, roomFew, roomFull, S, unemp: b.countries[0].econ.unemployment, unempA: a.countries[0].econ.unemployment, bad: __sane(a).concat(__sane(b)) }; })()`);
  assert(r.roomFew === 1 && r.roomFull === 0, 'room on the land: ' + [r.roomFew, r.roomFull]);
  // The old rule sent 6% back to the land each month; now about 1.4% go where there is ample room (other flows,
  // such as recruits taken from the jobless instead of the peasants, move the peasant count a little too).
  assert(r.dPeas < r.extra * 0.03, 'few of the laid-off should go back to the land in a month: ' + [r.dPeas, r.extra]);
  assert(r.dWork > -r.extra * 0.1 && r.dWork < 0, 'most of the laid-off should still be workers a month later, a few leaving: ' + [r.dWork, r.extra]);
  assert(r.dPeasMass > r.mass * 0.03, 'where most of a trade has no hope of work, the jobless should crowd back onto the land faster: ' + [r.dPeasMass, r.mass]);
  assert(r.unemp > r.unempA, 'the jobless should show in unemployment: ' + [r.unemp, r.unempA]);
  assert(r.S.by.workers > r.extra * 0.5 && r.S.worst && r.S.backYear >= 0 && r.S.slideYear > 0, 'the summary should count the jobless: ' + JSON.stringify(r.S));
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('manpower from the pops: the army is the men who joined, recruited from the jobless and peasants, and from the workforce under mobilization', () => {
  const r = run(`(() => {
    // People at month 18: a nation that lost land since lost the soldiers living there at once, and its army
    // dwindles to the men left over a few months (sim.js), so it is left out of the check below.
    const pop18 = {};
    const mk = () => { const g = createGame('manpower1', { size: 'small', countries: 6 }); setPlayer(g, 0); for (let i = 0; i < 24; i++) { tick(g); g.pending.length = 0; if (i === 17) for (const c of g.countries) pop18[c.id] = c.pop; } return g; };
    const a = mk(), b = mk();
    // So does a nation whose state was remade in the last year: the new regime wants fewer soldiers, they are
    // discharged at once, and the army dwindles to them over the months that follow.
    const gaps = a.countries.filter(c => c.alive && c.army > 1000 && c.pop > pop18[c.id] * 0.95 && !(c.prevGov && c.monthsInRegime < 12)).map(c => (c.army - c.econ.N.soldiers) / c.army);
    // A sudden build-up: the army grows only as the men come in.
    const ca = a.countries[0], cb = b.countries[0];
    // Both at war with the same neighbor (mobilization lasts only in war); only one mobilizes.
    const n = getNeighbors(a, 0)[0]; declareWar(a, 0, n); declareWar(b, 0, n);
    // Both raise the same military budget, so the only difference is the call-up: more spending alone hires hands
    // (the orders, their freight and carriers), which would hide the men the call-up takes out of work.
    const army0 = ca.army; ca.mobilized = true; ca.policy.military = cb.policy.military = Math.min(30, ca.policy.military * 3);
    // Laborers and workers in work (the jobless apart): the jobless join first in any case, so only a call-up shrinks this.
    // Only provinces both games still hold: the two wars can go differently (a lost province takes its workers with it).
    const work = g => g.world.provinces.filter(p => p.owner === 0 && a.world.provinces[p.id].owner === 0 && b.world.provinces[p.id].owner === 0 && p.pops && p.jobs).reduce((s, p) => s + Math.min(p.pops.laborers, p.jobs.laborers) + Math.min(p.pops.workers, p.jobs.workers), 0);
    // All laborers and workers, in work or not: a call-up takes them out of the workforce, where the jobs then pull in the jobless.
    const all = g => g.world.provinces.filter(p => p.owner === 0 && a.world.provinces[p.id].owner === 0 && b.world.provinces[p.id].owner === 0 && p.pops).reduce((s, p) => s + p.pops.laborers + p.pops.workers, 0);
    const steps = [];
    for (let i = 0; i < 3; i++) { tick(a); a.pending.length = 0; tick(b); b.pending.length = 0; steps.push({ army: ca.army, men: ca.econ.N.soldiers, want: ca.armyWant }); }
    // The call-up's mark on the workforce is read after five months: after three it was about half a percent,
    // the size of the difference two wars that go differently make to who is in work.
    for (let i = 0; i < 2; i++) { tick(a); a.pending.length = 0; tick(b); b.pending.length = 0; }
    // Read here, at five months in both worlds, before anything below plays either world on.
    const workA = work(a), workB = work(b), allA = all(a), allB = all(b);
    const M = armyManpower(a, ca);
    M.mob = ca.mobilized;
    // Men who join at once (events: militias folded in, ships' crews) come out of the people, and the army grows by them alone.
    const cc = b.countries.find(c => c.alive && c.id !== 0 && c.army > 1000);
    const people = g => g.world.provinces.reduce((s, p) => s + p.pop, 0), soldiersIn = c => b.world.provinces.filter(p => p.owner === c.id).reduce((s, p) => s + p.pops.soldiers, 0);
    const e0 = { army: cc.army, men: soldiersIn(cc), people: people(b) };
    const got = enlistMen(b, cc, cc.army * 0.04);
    const enl = { got, army: cc.army - e0.army, men: soldiersIn(cc) - e0.men, people: people(b) - e0.people, want: e0.army * 0.04 };
    // Standing down: a budget cut to a third sends men home, and they leave the army as they go.
    const cd = a.countries.find(c => c.alive && c.id !== 0 && c.id !== n && c.army > 1000 && !isAtWar(a, c.id));
    cd.policy.military /= 3;
    const down = [];
    for (let i = 0; i < 4; i++) { tick(a); a.pending.length = 0; down.push({ army: cd.army, men: cd.econ.N.soldiers, want: cd.armyWant }); }
    return { gaps, army0, steps, workA, workB, allA, allB, M, enl, down, bad: __sane(a).concat(__sane(b)) }; })()`);
  assert(r.gaps.length > 0 && Math.max(...r.gaps) < 0.05, 'no army should be larger than the soldiers serving: ' + r.gaps.map(x => x.toFixed(3)));
  assert(r.steps.every(s => s.army <= Math.max(r.army0, s.men) * 1.001), 'the army should grow no faster than the men who join: ' + JSON.stringify(r.steps));
  assert(r.steps[2].army > r.army0 && r.steps[2].want > r.steps[2].army, 'a build-up should take months: ' + JSON.stringify(r.steps));
  // Fewer at work than without the call-up (how many fewer depends on how many jobless are left to fill the jobs), and
  // clearly fewer laborers and workers in all.
  assert(r.workA < r.workB && r.allA < r.allB * 0.98, 'mobilization should call up working laborers and workers: ' + [r.workA, r.workB, r.allA, r.allB]);
  assert(r.M.mob && r.M.want > 0 && r.M.serving > 0 && r.M.workforce > 0, 'the manpower summary: ' + JSON.stringify(r.M));
  assert(r.enl.got > r.enl.want * 0.5 && Math.abs(r.enl.army - r.enl.got) < 1 && Math.abs(r.enl.men - r.enl.got) < 1 && Math.abs(r.enl.people) < 1,
    'men enlisted at once should come from the people, and the army grow by them alone: ' + JSON.stringify(r.enl));
  assert(r.down[3].army < r.down[0].army * 0.85 && r.down.every(s => s.army <= s.men * 1.001),
    'men sent home should leave the army as they go, not stay on its rolls: ' + JSON.stringify(r.down));
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('4c step 2: public works hire the local jobless first, and with nobody out of work only bid up pay', () => {
  const r = run(`(() => {
    const mk = () => { const g = createGame('works1', { size: 'small', countries: 6 }); setPlayer(g, 0); for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; } return g; };
    const a = mk(), b = mk(), z = mk();
    const pick = g => g.world.provinces.filter(p => p.owner === 0 && p.pops && p.jobs).sort((x, y) => y.pops.workers - x.pops.workers)[0];
    const pa = pick(a), pb = pick(b), extra = pa.pops.workers * 0.3;
    // The same layoff in both; b also spends 1% of GDP on public works.
    pa.pops.workers += extra; pa.pop += extra; pb.pops.workers += extra; pb.pop += extra;
    b.countries[0].policy.publicWorks = 1;
    tick(a); a.pending.length = 0; tick(b); b.pending.length = 0;
    const Eb = b.countries[0].econ, Ea = a.countries[0].econ;
    // Elsewhere in b's nation: the hands per jobless are the same everywhere, so the hit province gets the most.
    const others = b.world.provinces.filter(p => p.owner === 0 && p !== pb && p._pw);
    const most = others.every(p => (p._pw.workers + p._pw.laborers + p._pw.clerks) <= (pb._pw.workers + pb._pw.laborers + pb._pw.clerks) + 1e-6);
    // A nation with nobody out of work beyond those between jobs: the works find no hands.
    const cz = z.countries[0];
    for (const p of z.world.provinces) if (p.owner === 0 && p.pops && p.jobs) for (const t of ['laborers', 'workers', 'clerks']) { const d = p.pops[t] - p.jobs[t]; if (d > 0) { p.pops[t] -= d; p.pops.peasants += d; } }
    const O = publicWorksOutlook(z, cz, 1), O0 = publicWorksOutlook(b, b.countries[0], 1), O2 = publicWorksOutlook(b, b.countries[0], 3);
    return { pw: pb._pw, extra, hired: Eb.pwHired, hands: Eb.pwHands, fill: Eb.pwFill, ua: Ea.unemployment, ub: Eb.unemployment, most, O, O0, O2,
      gdpA: Ea.gdpRealM, gdpB: Eb.gdpRealM, S: joblessSummary(b, b.countries[0]), bad: __sane(a).concat(__sane(b)) };
  })()`);
  assert(r.hired > 0 && r.pw && r.pw.workers > 0, 'public works should hire the jobless: ' + JSON.stringify([r.hired, r.pw]));
  assert(r.most, 'the province with the most jobless should get the most hands');
  assert(r.ub < r.ua, 'those on public works should not count as unemployed: ' + [r.ub, r.ua]);
  assert(r.gdpB > r.gdpA, 'their work should add to output: ' + [r.gdpB, r.gdpA]);
  assert(r.S.works > 0 && Math.abs(r.S.works - r.hired) < 1, 'the jobless card should count those on the works: ' + JSON.stringify(r.S));
  assert(r.O.hired < 1 && r.O.multiplier < 0.2, 'with nobody out of work the works find no hands and the multiplier is near nothing: ' + JSON.stringify(r.O));
  assert(r.O0.hired > 0 && r.O0.multiplier > r.O.multiplier, 'with jobless the works hire and the multiplier is higher: ' + JSON.stringify(r.O0));
  assert(r.O2.hired >= r.O0.hired && r.O2.fill <= r.O0.fill + 1e-9, 'a bigger line hires more but finds hands for less of its money: ' + JSON.stringify([r.O0, r.O2]));
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('building sites: all construction wages are paid, where the works go up, to people who are there', () => {
  const r = run(`(() => {
    const g = createGame('sites1', { size: 'small', countries: 6 }); setPlayer(g, 0);
    for (let i = 0; i < 18; i++) { tick(g); g.pending.length = 0; }
    let worst = 0, lost = 0, checked = 0, built = 0, nearSite = 0;
    for (const c of g.countries) {
      if (!c.alive || !c.econ || !(c.econ.sitePot > 0)) continue;
      const provs = g.world.provinces.filter(p => p.owner === c.id);
      const paid = provs.reduce((s, p) => s + (p.siteK || 0), 0);
      worst = Math.max(worst, Math.abs(paid - c.econ.sitePot) / c.econ.sitePot);
      // Whoever is paid is there to be paid.
      for (const p of provs) if (p.siteK > 0 && !((p.pops[siteClassOf(p)] || 0) >= 1)) lost += p.siteK;
      // A province with a works going up gets more than its share of the rest.
      for (const pr of c.econ.projects || []) { const p = g.world.provinces[pr.prov]; if (p && p.owner === c.id) { built++; if (p.siteK > 0 && p.siteJ > 0) nearSite++; } }
      checked++;
    }
    return { worst, lost, checked, built, nearSite, bad: __sane(g) };
  })()`);
  assert(r.checked > 0, 'some nation builds');
  assert(r.worst < 1e-6, 'the whole site wage bill is paid out: off by ' + r.worst);
  assert(r.lost === 0, 'site wages paid to a class with nobody in the province: ' + r.lost);
  assert(r.built === 0 || r.nearSite === r.built, 'every works going up has hands on its site: ' + JSON.stringify(r));
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('4c step 4: a minimum wage lifts the lowest-paid to a floor out of profits, and squeezed private owners lay off', () => {
  const r = run(`(() => {
    const mk = () => { const g = createGame('minw1', { size: 'small', countries: 6 }); setPlayer(g, 0); for (let i = 0; i < 12; i++) { tick(g); g.pending.length = 0; } return g; };
    const a = mk(), b = mk(), t = mk();
    // A nation where a high floor binds, so the test does not hang on one world's wages: tried on a third copy of
    // the world (the floor in every nation of private owners at once), the one where it lifts the most low-paid.
    const own = a.countries.filter(c => c.alive && privateOwnersAllowed(c));
    for (const c of own) t.countries[c.id].laws.minWage = 'high';
    tick(t); t.pending.length = 0;
    const lift = c => { const M = t.countries[c.id].econ.minWage; return M ? M.lifted : 0; };
    const ca = own.slice().sort((x, y) => lift(y) - lift(x))[0], cb = b.countries[ca.id];
    ca.laws.minWage = 'none'; cb.laws.minWage = 'high';
    const before = serializeGame(b), O = minWageOutlook(b, cb), O0 = minWageOutlook(b, cb, 'none'), OL = minWageOutlook(b, cb, 'low');
    const pure = serializeGame(b) === before;
    tick(a); a.pending.length = 0; tick(b); b.pending.length = 0;
    const Ea = ca.econ, Eb = cb.econ;
    // Every building that pays its bill in full pays its lowest-paid job at least the floor.
    let under = 0, checked = 0;
    for (const p of b.world.provinces) if (p.owner === cb.id) for (const bd of p.buildings) {
      const def = BUILDINGS[bd.t], st = bd.staff == null ? 1 : bd.staff;
      if (!(st > 0.01) || !(bd.vaS > 0) || bd.sq >= 1) continue;
      let w = 0, lo = Infinity;
      for (const t in def.jobs) if (WAGE_WEIGHT[t]) { w += def.jobs[t] * WAGE_WEIGHT[t] * p.fill[t]; lo = Math.min(lo, WAGE_WEIGHT[t]); }
      const pay = Math.max(bd.wb, minWageBill(Eb.minWage.floor, def, p.fill, st)) * st * lo / w;
      checked++; if (pay < Eb.minWage.floor * 0.999) under++;
    }
    const inc = E => ({ low: (E.incType.laborers || 0) + (E.incType.workers || 0), cap: E.incType.capitalists || 0 });
    return { none: Ea.minWage, mw: Eb.minWage, avg: Eb.wageAvg, under, checked, pure, O, O0, OL, ia: inc(Ea), ib: inc(Eb), bad: __sane(b) };
  })()`);
  assert(r.none === null, 'no minimum wage, no floor: ' + JSON.stringify(r.none));
  assert(r.mw && Math.abs(r.mw.floor / r.avg - 0.6) < 0.05, 'a high minimum wage is 60% of the average wage: ' + JSON.stringify([r.mw, r.avg]));
  assert(r.checked > 0 && r.under === 0, 'buildings that can pay it pay the floor: ' + r.under + ' of ' + r.checked);
  assert(r.mw.lifted > 0 && r.mw.extra > 0, 'a high floor should lift some of the low-paid: ' + JSON.stringify(r.mw));
  assert(r.ib.low > r.ia.low && r.ib.cap < r.ia.cap, 'the low-paid gain and the owners pay: ' + JSON.stringify([r.ia, r.ib]));
  assert(r.pure, 'the outlook changes nothing');
  assert(r.O0.floor === 0 && r.O0.lifted === 0 && r.OL.lifted <= r.O.lifted && r.OL.squeezed <= r.O.squeezed, 'a lower floor lifts and squeezes no more: ' + JSON.stringify([r.OL, r.O]));
  assert(r.bad.length === 0, r.bad.join('; '));
  // A floor far above what businesses make: private owners lay off below the skeleton crew a slump leaves, state plants keep running.
  const q = run(`(() => {
    const g = createGame('minw1', { size: 'small', countries: 6 }); setPlayer(g, 0); for (let i = 0; i < 12; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries.find(x => x.alive && privateOwnersAllowed(x)); c.laws.minWage = 'high';
    const mine = () => g.world.provinces.filter(p => p.owner === c.id).flatMap(p => p.buildings);
    for (const b of mine()) b.active = 0.31;
    for (let i = 0; i < 4; i++) { c.econ.wageAvg *= 4; tick(g); g.pending.length = 0; }
    const priv = mine().filter(b => !(b.stateLvl > 0) && !(c.econ.subsidies && c.econ.subsidies[b.t]));
    return { shed: priv.filter(b => b.mw && b.active < 0.3).length, of: priv.length, bad: __sane(g) };
  })()`);
  assert(q.shed > 0, 'businesses that cannot pay the floor shed hands below a skeleton crew: ' + JSON.stringify(q));
  assert(q.bad.length === 0, q.bad.join('; '));
});

test('4c step 2: AI governments that stimulate hire the jobless on public works, and wind them down after', () => {
  const r = run(`(() => {
    const g = createGame('works2', { size: 'small', countries: 6 });
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries.find(x => x.alive && x.id !== g.player);
    const rng = g.rng; g.rng = Object.assign(Object.create(Object.getPrototypeOf(rng)), rng, { chance: () => true });
    c.econ.gap = -0.08; c.econ.unemployment = 0.08; c.econ.bankCrisis = 0; c.treasury = 0; c.debt = c.debt || {}; c.debt.crisis = 0;
    c.policy.publicWorks = 0;
    for (let i = 0; i < 6; i++) aiPolicy(g, c);
    const up = c.policy.publicWorks, stance = c.fiscalStance;
    c.econ.gap = 0.0; c.econ.unemployment = 0.02;
    for (let i = 0; i < 12; i++) aiPolicy(g, c);
    g.rng = rng;
    return { up, stance, down: c.policy.publicWorks };
  })()`);
  assert(r.stance === 'stimulus' || r.stance === 'austerity', 'stance in a slump: ' + r.stance);
  if (r.stance === 'stimulus') assert(r.up > 0.2, 'a stimulating government should start public works: ' + r.up);
  assert(r.down < Math.max(0.05, r.up * 0.5), 'the works should wind down once the slump is over: ' + [r.up, r.down]);
});

test('4c step 3: who pays the tax: a progressive income tax, a land tax and an excise fall on different classes', () => {
  const r = run(`(() => {
    const mk = () => { const g = createGame('taxmix1', { size: 'small', countries: 6 }); setPlayer(g, 0); for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; } return g; };
    const base = mk(), prog = mk(), land = mk(), exc = mk();
    prog.countries[0].policy.taxProgression = 1; land.countries[0].policy.landTax = 0.2; exc.countries[0].policy.excise = 0.15;
    for (const g of [base, prog, land, exc]) { tick(g); g.pending.length = 0; }
    const inc = (g, t) => g.countries[0].econ.incType[t];
    const B = g => projectBudget(g.countries[0]);
    const c = base.countries[0];
    const W = classIncomeWinners(base, c, c.policy, Object.assign({}, c.policy, { excise: 0.1 }));
    const Wp = classIncomeWinners(base, c, c.policy, Object.assign({}, c.policy, { taxProgression: 1 }));
    return {
      lab: [inc(base, 'laborers'), inc(prog, 'laborers'), inc(exc, 'laborers')], cap: [inc(base, 'capitalists'), inc(prog, 'capitalists')],
      lo: [inc(base, 'landowners'), inc(land, 'landowners')],
      rev: { base: B(base), prog: B(prog), land: B(land), exc: B(exc) }, W, Wp,
      mult: [incomeTaxMult('lower', 1), incomeTaxMult('upper', 1), incomeTaxMult('middle', 0.5)],
      felt: [taxFelt({ tax: 0.25 }, 'lower'), taxFelt({ tax: 0.25, excise: 0.1 }, 'lower'), taxFelt({ tax: 0.25, excise: 0.1 }, 'upper')],
      bad: __sane(prog).concat(__sane(land), __sane(exc)) };
  })()`);
  assert(r.mult[0] === 0.5 && Math.abs(r.mult[1] - 1.6) < 1e-9 && r.mult[2] === 1, 'progression multipliers: ' + r.mult);
  assert(r.lab[1] > r.lab[0] && r.cap[1] < r.cap[0], 'a progressive income tax should leave laborers more and capitalists less: ' + JSON.stringify([r.lab, r.cap]));
  assert(r.lo[1] < r.lo[0], 'the land tax should fall on landowners: ' + r.lo);
  assert(r.rev.land.landTaxRev > 0 && r.rev.exc.exciseRev > 0 && r.rev.base.landTaxRev === 0 && r.rev.base.exciseRev === 0, 'the new lines should raise revenue only when set');
  assert(r.lab[2] < r.lab[0], 'the excise should leave laborers less to spend: ' + r.lab);
  assert(Math.abs(r.rev.base.taxes - r.rev.base.incomeTax) < 1e-9, 'with only the income tax, taxes are the income tax');
  const share = (W, k) => (W.find(x => x.key === k) || { share: 0 }).share;
  assert(share(r.W, 'laborers') < share(r.W, 'capitalists'), 'the card should show the excise hardest on the poor: ' + JSON.stringify(r.W));
  assert(share(r.Wp, 'laborers') > 0 && share(r.Wp, 'capitalists') < 0, 'the card should show progression helping the poor, costing the rich: ' + JSON.stringify(r.Wp));
  assert(r.felt[0] === 0.25 && r.felt[1] > r.felt[2], 'the excise should feel heavier to the poor: ' + r.felt);
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('4c step 3: AI governments lean the tax mix to their politics and keep the revenue where it was', () => {
  const r = run(`(() => {
    const g = createGame('taxmix2', { size: 'small', countries: 6 });
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries.find(x => x.alive && x.id !== g.player);
    const out = {};
    for (const [name, lean] of [['left', -0.8], ['right', 0.8]]) {
      const keep = econLean; econLean = () => lean;
      const p0 = Object.assign({}, c.policy), R0 = projectBudget(c).taxes;
      for (let i = 0; i < 30; i++) aiTaxMix(c);
      out[name] = { prog: c.policy.taxProgression, land: c.policy.landTax, excise: c.policy.excise, tax: c.policy.tax, R0, R1: projectBudget(c).taxes };
      Object.assign(c.policy, p0); econLean = keep;
    }
    return out;
  })()`);
  assert(r.left.prog > r.right.prog + 0.3 && r.left.land > r.right.land && r.right.excise > r.left.excise, 'left and right should choose different mixes: ' + JSON.stringify(r));
  for (const k of ['left', 'right']) assert(Math.abs(r[k].R1 / r[k].R0 - 1) < 0.01, 'revenue should stay where it was: ' + JSON.stringify(r[k]));
});

test('4c: the jobless set out for provinces of their own country with openings in their trade', () => {
  const r = run(`(() => {
    const g = createGame('jobless2', { size: 'small', countries: 6 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const own = g.world.provinces.filter(p => p.owner === 0 && p.pops && p.jobs && p.occ == null);
    if (own.length < 2) return { skip: true };
    const [from, to] = own;
    // Jobless workers in one province, openings for workers in another.
    from.pops.workers = from.jobs.workers + 20000; to.pops.workers = Math.max(0, to.jobs.workers - 20000);
    const f0 = from.pops.workers, t0 = to.pops.workers;
    const idle0 = joblessOf(from, 'workers');
    g.month = 6; migrate(g);
    return { idle0, move: JOBLESS.MOVE, left: f0 - from.pops.workers, came: to.pops.workers - t0, idle1: joblessOf(from, 'workers') };
  })()`);
  if (r.skip) return;
  assert(r.left > 0 && r.came > 0, 'some jobless workers should move toward the openings: ' + JSON.stringify(r));
  assert(r.left <= r.idle0 * 0.25, 'only a share of the jobless set out in a season (about ' + r.move + '): ' + JSON.stringify(r));
});

test('4c: wage bargaining follows the labor law, the labor market and the labor movement', () => {
  const r = run(`(() => { const g = createGame('barg1', { size: 'small', countries: 6 }); setPlayer(g, 0); const c = g.countries[0];
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const E = c.econ, lm = c.movements.labor, u0 = E.unemployment, s0 = lm.support;
    const at = (law, u, sup) => { c.laws.labor = law; E.unemployment = u; lm.support = sup; E.unionMembers = unionMembersTarget(c); return bargainParts(c); };
    const uTight = at('unions', 0.003, 5).target, uSlack = at('unions', 0.04, 5).target, uOrg = at('unions', 0.003, 20).target;
    const nTight = at('none', 0.003, 5).target, nSlack = at('none', 0.04, 5), sU = at('stateUnions', 0.04, 5).target;
    // The bargained share moves toward its target over about a year, not at once.
    c.laws.labor = 'none'; E.unemployment = 0.04; E.bargain = 1;
    const b1 = updateBargain(c);
    for (let i = 0; i < 24; i++) updateBargain(c);
    const b24 = E.bargain;
    c.laws.labor = 'unions'; E.unemployment = u0; lm.support = s0; E.bargain = 1;
    // Membership builds over years: a ban leaves most members for a while, and they drift away.
    c.laws.labor = 'unions'; lm.support = 25; E.unionMembers = unionMembersTarget(c); const memFree = E.unionMembers;
    c.laws.labor = 'none'; const memBan = unionMembersTarget(c); updateBargain(c); const mem1 = E.unionMembers; for (let i = 0; i < 72; i++) updateBargain(c); const mem72 = E.unionMembers;
    c.laws.labor = 'unions'; lm.support = s0; E.unionMembers = unionMembersTarget(c); E.bargain = 1;
    // A world of free unions pays its workers a bigger share of value added than one without protections.
    const share = (law) => { const g2 = createGame('barg2', { size: 'small', countries: 6 }); setPlayer(g2, 0);
      for (const k of g2.countries) k.laws.labor = law;
      for (let i = 0; i < 18; i++) { tick(g2); g2.pending.length = 0; }
      const k = g2.countries[0]; let w = 0, va = 0;
      for (const p of k._provs) for (const b of p.buildings) if (BUILDINGS[b.t].kind !== 'Agriculture' && b.vaS > 0) { const a = b.level * b.active * (b.staff == null ? 1 : b.staff); w += b.wb * a; va += b.vaS * a; }
      return { s: va > 0 ? w / va : 0, barg: k.econ.bargain, bad: __sane(g2) }; };
    const U = share('unions'), N = share('none');
    return { uTight, uSlack, uOrg, nTight, nSlack: nSlack.target, nParts: nSlack.parts.map(q => q.key), sU, b1, b24, U, N, memFree, memBan, mem1, mem72, bad: __sane(g) }; })()`);
  assert(r.uTight > r.uSlack, 'unions should win more when workers are scarce');
  assert(r.uOrg > r.uTight, 'a large labor movement should strengthen the unions');
  assert(r.uTight > 1 && r.nSlack < 1, 'free unions above the standard share, no protections below it in a slump');
  assert(r.nTight > r.nSlack, 'employers should cut pay more when workers are plentiful');
  assert(r.uSlack > r.nSlack, 'unions should defend pay in a slump better than no protections');
  assert(Math.abs(r.sU - 1) < 0.02, 'state unions should hold the share near the standard');
  assert(r.nParts.includes('law') && r.nParts.includes('slack'), 'the parts should name the law and the slack labor market');
  assert(r.b1 > r.nSlack && r.b1 < 1 && r.b24 - r.nSlack < (1 - r.nSlack) * 0.2, 'the share should move to its target over about a year: ' + [r.b1, r.b24, r.nSlack]);
  assert(r.U.barg > 1 && r.N.barg < 1, 'bargained shares by law: ' + [r.U.barg, r.N.barg]);
  assert(r.U.s > r.N.s, 'free unions should pay a bigger share of value added: ' + [r.U.s, r.N.s]);
  assert(r.memFree > 0.3 && r.memBan < 0.15, 'membership: large under free unions with a big movement, small when banned: ' + [r.memFree, r.memBan]);
  assert(r.mem1 > r.memFree * 0.95 && r.mem72 < r.memBan + (r.memFree - r.memBan) * 0.25, 'a ban should take years to break the unions: ' + [r.mem1, r.mem72]);
  assert(r.bad.length === 0 && r.U.bad.length === 0 && r.N.bad.length === 0, r.bad.concat(r.U.bad, r.N.bad).join('; '));
});

test('free unions strike when workers are scarce and the contracts lag their claim, and a settlement moves the contracts', () => {
  const r = run(`(() => { const g = createGame('strike1', { size: 'small', countries: 6 }); setPlayer(g, 0); const c = g.countries[0];
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const ev = EVENTS.find(e => e.id === 'strike'), E = c.econ;
    c.laws.labor = 'unions'; E.realWage = 1.02; c.factions.workers = 60; E.unemployment = 0.002; E.bargain = 1;
    const claim = unionClaim(c), fires = ev.cond(g, c), text = ev.text(g, c);
    const raise = ev.options.find(o => o.label.startsWith('Press'));
    const msg = raise.run(g, c), after = E.bargain, claimAfter = unionClaim(c);
    c.laws.labor = 'none'; E.bargain = 1; const noUnion = unionClaim(c), firesNone = ev.cond(g, c);
    return { claim, fires, text, msg, after, claimAfter, noUnion, firesNone }; })()`);
  assert(r.claim > 0.008 && r.fires, 'a large claim under free unions should allow a strike: ' + r.claim);
  assert(/scarce/.test(r.text), 'the strike should say why: ' + r.text);
  assert(r.after > 1 && r.claimAfter < 1e-9, 'giving the raise should settle the contracts at the claim');
  assert(/contracts/.test(r.msg), 'the outcome should say what the contracts gave: ' + r.msg);
  assert(r.noUnion === 0 && !r.firesNone, 'without free unions there is no claim');
});

test('repression comes from the policing and assembly laws, not the government type', () => {
  const r = run(`(() => { const g = createGame('rep1', { size: 'small', countries: 6 }); setPlayer(g, 0); const c = g.countries[0];
    const was = Object.assign({}, c.laws), gov = c.gov;
    const at = (gv, laws) => { c.gov = gv; c.laws = Object.assign(presetLaws(gv), laws || {}); return repressionOf(c); };
    const dem = at('democracy'), demSecret = at('democracy', { policing: 'secret', assembly: 'banned' }), fas = at('fascist'), fasCivil = at('fascist', { policing: 'civilian', assembly: 'protected' });
    const presets = GOV_ORDER.map(k => [k, at(k)]);
    c.gov = gov; c.laws = was;
    return { dem, demSecret, fas, fasCivil, presets, flat: GOV_ORDER.filter(k => GOVS[k].repression != null || GOVS[k].growth != null) }; })()`);
  assert(r.demSecret > 1.2 && r.dem < 0.7, 'a democracy with secret police represses like a police state: ' + [r.dem, r.demSecret]);
  assert(Math.abs(r.fasCivil - r.dem) < 1e-9, 'a fascist state with civilian police and free assembly represses no more than a democracy');
  assert(r.fas > 1.4, 'fascist presets are the most repressive: ' + r.fas);
  for (const [k, v] of r.presets) assert(v >= 0.5 && v <= 1.6, k + ' repression out of range: ' + v);
  assert(r.flat.length === 0, 'no government type keeps a flat repression or growth number: ' + r.flat.join(', '));
});

test('4c: sticky wages, unemployment insurance and the AI fiscal stance', () => {
  const r = run(`(() => { const g = createGame('wages1', { size: 'small', countries: 6 }); setPlayer(g, 0); const c = g.countries[0];
    for (let i = 0; i < 24; i++) { tick(g); g.pending.length = 0; }
    const E = c.econ;
    const b = c._provs.flatMap(p => p.buildings).find(b => b.wb > 0);
    // Value added halves: the wage bill falls only slowly, so the margin is squeezed.
    const wb0 = b.wb; b.vaS = b.vaS * 0.5;
    c.laws.labor = 'unions'; const fallU = wageFall(c); c.laws.labor = 'none'; const fallN = wageFall(c); c.laws.labor = 'unions';
    tick(g); g.pending.length = 0;
    const sticky = b.wb > wb0 * 0.9;
    c.laws.unemployment = 'generous'; const rrU = uiRate(c); c.laws.unemployment = 'none'; const rrN = uiRate(c); c.laws.unemployment = 'basic';
    // Make people jobless: benefits flow and the fund runs a deficit.
    for (const p of c._provs) for (const bb of p.buildings) bb.active = 0.3;
    // The insurance law held in place: a coup in these months (this world's random path) would reset it to the new regime's.
    for (let i = 0; i < 3; i++) { c.laws.unemployment = 'basic'; tick(g); g.pending.length = 0; }
    const ui = E.uiShare, avg = E.uiAvg, bud = projectBudget(c);
    // AI stances: a left government spends in a slump, an indebted right one cuts.
    const a = g.countries[1]; a.econ.gap = -0.08; a.econ.bankCrisis = 0; a.treasury = 0;
    const left = (() => { a.gov = 'communist'; return fiscalStance(a, 0.1); })();
    const right = (() => { a.gov = 'fascist'; return fiscalStance(a, 0.5); })();
    a.econ.gap = 0.06; const boom = fiscalStance(a, 0.3);
    deserializeGame(serializeGame(g));
    return { sticky, fallU, fallN, rrU, rrN, ui, avg, bud: bud.ui > 0 && bud.uiContrib >= 0, left, right, boom,
      bad: __sane(g) }; })()`);
  assert(r.fallU < r.fallN, 'unions should make wages fall more slowly');
  assert(r.sticky, 'wages should not fall at once with value added');
  assert(r.rrU > r.rrN, 'generous insurance should give a higher benefit than none');
  assert(r.ui > 0 && r.ui > r.avg, 'mass layoffs should raise benefits above their long-run cost: ' + r.ui + ' vs ' + r.avg);
  assert(r.bud, 'benefits and contributions should show in the budget');
  assert(r.left === 'stimulus', 'a left government should spend in a slump: ' + r.left);
  assert(r.right === 'austerity', 'an indebted right government should cut in a slump: ' + r.right);
  assert(r.boom === 'cooling', 'a boom should bring cooling: ' + r.boom);
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('war bonds: at war the people lend their savings, by class, and get coupons, repayment and losses back', () => {
  const r = run(`(() => { const g = createGame('warbonds', { size: 'small', countries: 6 });
    for (let i = 0; i < 24; i++) { tick(g); g.pending.length = 0; }
    const alive = g.countries.filter(x => x.alive), c = alive[0], e = alive[1];
    c.treasury = Math.min(c.treasury, 0); financeBudget(g, c);
    const D = ensureDebt(c), off0 = lendingOffers(g, c).people;
    // At war, the state appeals to its people: an offer out of every class's savings.
    g.wars.push({ id: 997, a: [c.id], b: [e.id], name: 'Test War', start: g.month, front: [], dead: {} });
    c.legitimacy = 60;
    const off1 = lendingOffers(g, c).people, sav0 = peopleSavings(c);
    const owed0 = Math.max(0, -c.treasury);
    c.treasury -= Math.max(c.gdpNom * 0.02, off1 * 0.5); financeBudget(g, c);
    const lent = D.people || 0, sav1 = peopleSavings(c), classes = Object.keys(D.peopleBy || {}).length;
    const byOk = Math.abs(Object.values(D.peopleBy || {}).reduce((s, v) => s + v, 0) - lent) < 1e-9 * (1 + lent);
    const matched = Math.abs(debtTotal(D) - Math.max(0, -c.treasury)) < 1e-6 * (1 + Math.abs(c.treasury));
    const news = g.log.some(l => /sells war bonds/.test(l.text));
    // Coupons go back into the savings of the classes that hold the bonds.
    const s2 = peopleSavings(c); payInterest(g, c, debtInterest(c)); const coupon = peopleSavings(c) > s2;
    // A surplus repays them; a default writes their claim down.
    const s3 = peopleSavings(c), p3 = D.people; c.treasury += (debtTotal(D)) * 0.2; reconcileDebtHolders(g, c);
    const repaid = D.people < p3 && peopleSavings(c) > s3;
    const p4 = D.people; defaultOnDebt(g, c, 0.5); const cut = Math.abs(D.people - p4 * 0.5) < 1e-9 * (1 + p4);
    // The classes that lost their bonds hold it against the government (pain.js), and it fades.
    const pain = economicPain(c).parts, felt = Object.keys(pain).filter(f => pain[f].some(x => x.cause === 'warBonds' && x.v < 0));
    // The group of the class that held the most bonds (which class that is depends on the nation's savings).
    const topClass = Object.keys(D.peopleBy).sort((x, y) => D.peopleBy[y] - D.peopleBy[x])[0], topIg = BOND_LOSS_IG[topClass];
    const share0 = D.bondLoss ? D.bondLoss.share : 0; for (let i = 0; i < 24; i++) financeBudget(g, c);
    const faded = D.bondLoss ? D.bondLoss.share / share0 : 0;
    g.wars = g.wars.filter(w => w.id !== 997);
    return { off0, off1, lent, fromSavings: sav1 < sav0, classes, byOk, matched, news, coupon, repaid, cut, felt, topIg, faded, bad: __sane(g) };
  })()`);
  assert(r.off0 === 0 && r.off1 > 0, 'only a nation at war sells war bonds: ' + [r.off0, r.off1]);
  assert(r.lent > 0 && r.fromSavings && r.classes >= 3, 'the people lend out of their savings, across the classes: ' + JSON.stringify(r));
  assert(r.byOk && r.matched, 'holdings by class add up, and every unit of debt is someone\'s asset');
  assert(r.news, 'the news reports the bond drive');
  assert(r.coupon && r.repaid && r.cut, 'coupons and repayment reach the holders, and a default writes their claim down: ' + JSON.stringify(r));
  assert(r.felt.includes(r.topIg) && r.felt.length >= 2, 'the groups whose classes bought the bonds resent the default (most of all ' + r.topIg + '): ' + r.felt);
  assert(r.faded > 0.35 && r.faded < 0.65, 'the grievance halves in about two years: ' + r.faded);
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('closed loop: state debt has real holders, lenders can refuse, default hits them', () => {
  const r = run(`(() => { const g = createGame('debt1', { size: 'small', countries: 6 });
    for (let i = 0; i < 120; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries.find(x => x.alive && ownersAllowed(x)); setPlayer(g, c.id);
    c.treasury = Math.min(c.treasury, 0); financeBudget(g, c);
    // Every unit of debt is someone's asset.
    const mism = g.countries.filter(x => x.alive && x.debt && Math.abs(debtTotal(x.debt) - Math.max(0, -x.treasury)) > 1e-6 * (1 + Math.abs(x.treasury))).length;
    const E = c.econ, D = ensureDebt(c);
    // A new deficit is lent by savers, out of the pool that funds private investment.
    E.investPool = Math.max(E.investPool, E.gdpM * 3); E.conf = 0.7;
    const pool0 = E.investPool, sav0 = D.savers;
    c.treasury -= c.gdpNom * 0.01; financeBudget(g, c);
    const saversLent = D.savers > sav0, crowded = E.investPool < pool0;
    // Interest on foreign-held debt reaches the lender.
    const l = g.countries.find(x => x.alive && x.id !== c.id && ownersAllowed(x));
    D.foreign[l.id] = (D.foreign[l.id] || 0) + c.gdpNom * 0.1; c.treasury -= c.gdpNom * 0.1;
    // Coupons abroad are paid in reserves: give the debtor some, so the test does not hang on its history having left it none.
    c.econ.reserves = Math.max(c.econ.reserves || 0, c.gdpNom * 0.2);
    const lp0 = l.econ.investPool; payInterest(g, c, debtInterest(c)); const lenderPaid = l.econ.investPool > lp0;
    // No one will lend: the bills go unpaid and spending is cut.
    E.investPool = 0; E.money = 0; for (const x of g.countries) if (x.econ) { x.econ.investPool = 0; x.econ.statePool = 0; }
    c.budget = projectBudget(c);
    c.treasury -= c.gdpNom * 0.05; financeBudget(g, c);
    const refused = D.arrears > 0 && D.payFrac < 1 && D.crisis > 0;
    const spendCut = projectBudget(c).payFrac < 1;
    // Default: holders lose, banks lose capital, the foreign lender resents it.
    // Start from neutral relations, so the souring can show even if history left them at the floor.
    setRel(g, c.id, l.id, 0);
    const rel0 = relation(g, c.id, l.id), debt0 = Math.max(0, -c.treasury), cap0 = E.bankCap, banks0 = D.banks;
    c.pc = 100; const res = playerDefault(g);
    const ok2 = Math.abs(debtTotal(D) - Math.max(0, -c.treasury)) < 1e-6 * (1 + debt0);
    const h = deserializeGame(serializeGame(g));
    return { mism, saversLent, crowded, lenderPaid, refused, spendCut, defOk: res.ok, lower: Math.max(0, -c.treasury) < debt0, bankHit: banks0 <= 0 || E.bankCap < cap0 || E.bankCrisis > 0,
      soured: relation(g, c.id, l.id) < rel0, ok2, kept: h.countries[c.id].debt && Math.abs(debtTotal(h.countries[c.id].debt) - debtTotal(D)) < 1e-5 * (1 + debtTotal(D)), bad: __sane(g) }; })()`);
  assert(r.mism === 0, r.mism + ' nations whose debt holders do not add up to their debt');
  assert(r.saversLent && r.crowded, 'savers should fund the deficit out of the investment pool');
  assert(r.lenderPaid, 'interest should reach the foreign lender');
  assert(r.refused && r.spendCut, 'with no lenders, bills go unpaid and spending is cut');
  assert(r.defOk && r.lower, 'default should write the debt down');
  assert(r.bankHit, 'default should hit bank capital');
  assert(r.soured, 'the foreign lender should resent the default');
  assert(r.ok2, 'holders should still add up after a default');
  assert(r.kept, 'debt holders lost on save/load');
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('credit: an over-borrowed economy defaults, closes buildings, and can trigger a banking crisis', () => {
  const r = run(`(() => { const g = createGame('credit1', { size: 'small', countries: 6 }); setPlayer(g, 0); const c = g.countries[0];
    for (let i = 0; i < 24; i++) { tick(g); g.pending.length = 0; }
    const E = c.econ; c.laws.banking = 'unregulated';
    const levels0 = c._provs.reduce((s, p) => s + p.buildings.reduce((t, b) => t + b.level, 0), 0);
    const wealth0 = c._provs.reduce((s, p) => s + Object.values(p.wealth || {}).reduce((a, b) => a + b, 0), 0);
    // Pile on debt: three years of GDP.
    E.credit = (E.gdpRealM || E.gdpM) * 36; E.creditTrend = E.credit; E.bankCap = E.credit * 0.05;
    let maxDef = 0, crisis = false;
    for (let i = 0; i < 36; i++) { tick(g); g.pending.length = 0; maxDef = Math.max(maxDef, E.defaults); if (E.bankCrisis > 0) crisis = true; }
    const levels1 = c._provs.reduce((s, p) => s + p.buildings.reduce((t, b) => t + b.level, 0), 0);
    if (!E.bankCrisis) { E.bankCrisis = 5; }
    c.pc = 100; const bail = rescueBanks(g, c, 'bailout').ok;
    const h = deserializeGame(serializeGame(g));
    return { maxDef, crisis, closed: levels1 < levels0, bail, conf: E.conf, phase: cyclePhase(c), kept: Math.abs(h.countries[0].econ.credit - E.credit) < 1e-5 * E.credit + 1, bad: __sane(g) }; })()`);
  assert(r.maxDef > 0.001, 'no defaults under a mountain of debt');
  assert(r.closed, 'defaults should close real buildings');
  assert(r.crisis, 'thin bank capital and defaults should cause a banking crisis');
  assert(r.bail, 'bailout failed');
  assert(r.kept, 'credit lost on save/load');
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('peoples: minorities, laws, assimilation, migration and nationalist claims', () => {
  const r = run(`(() => { const g = createGame('peop1', { size: 'small', countries: 8 }); setPlayer(g, 0); const c = g.countries[0];
    tick(g); g.pending.length = 0;
    const cultures = g.cultures.length === g.countries.length && g.faiths.length >= 2;
    const mixed = g.world.provinces.some(p => p.cult && Object.keys(p.cult).length > 1);
    const sums = g.world.provinces.every(p => !p.cult || Math.abs(Object.values(p.cult).reduce((a, b) => a + b, 0) - 1) < 1e-6);
    // Persecution: more grievance and faster assimilation than equal citizenship.
    const prov = g.world.provinces.find(p => p.owner === 0 && (p.cult[c.culture] || 0) < 0.9) || g.world.provinces.find(p => p.owner === 0);
    prov.cult = { [c.culture]: 0.5, [g.countries[1].culture]: 0.5 };
    c.laws.citizenship = 'equal'; tickPeoples(g); const gEq = prov.grievance, mEq = prov.cult[c.culture];
    c.laws.citizenship = 'persecution'; tickPeoples(g); const gPe = prov.grievance, mPe = prov.cult[c.culture] - mEq;
    // Migration toward a richer neighbor with open borders carries culture.
    const n = getNeighbors(g, 0)[0]; const nb = g.countries[n]; nb.laws.migration = 'open';
    const from = g.world.provinces.find(p => p.owner === 0 && p.neighbors.some(q => g.world.provinces[q].owner === n));
    const to = g.world.provinces[from.neighbors.find(q => g.world.provinces[q].owner === n)];
    from.sol = Object.fromEntries(Object.keys(from.sol).map(k => [k, 5])); to.sol = Object.fromEntries(Object.keys(to.sol).map(k => [k, 90]));
    const before = to.cult[c.culture] || 0; migrate(g);
    const carried = (to.cult[c.culture] || 0) > before;
    // Claims: a neighbor province full of our people is claimed.
    to.cult = { [c.culture]: 0.8, [nb.culture]: 0.2 }; const claims = nationalClaims(g, c).includes(to.id);
    const h = deserializeGame(serializeGame(g));
    const kept = JSON.stringify(h.world.provinces[to.id].cult) === JSON.stringify(to.cult) && h.cultures.length === g.cultures.length;
    for (let i = 0; i < 24; i++) { tick(g); g.pending.length = 0; }
    return { cultures, mixed, sums, griev: gPe > gEq, assim: mPe > 0, carried, claims, kept, bad: __sane(g) }; })()`);
  assert(r.cultures && r.mixed && r.sums, 'peoples not generated properly');
  assert(r.griev, 'persecution should breed more grievance');
  assert(r.assim, 'persecution should force assimilation');
  assert(r.carried, 'migrants should carry their culture');
  assert(r.claims, 'our people abroad should be claimed');
  assert(r.kept, 'peoples lost on save/load');
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('a hard border: at a closed border the desperate try anyway, some die there, some get through', () => {
  const r = run(`(() => {
    const g = createGame('wall1', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const provs = g.world.provinces;
    const p = provs.find(x => x.owner >= 0 && x.pops && x.neighbors.some(q => provs[q].owner >= 0 && provs[q].owner !== x.owner && !atWarWith(g, x.owner, provs[q].owner)));
    const q = provs[p.neighbors.find(id => provs[id].owner >= 0 && provs[id].owner !== p.owner && !atWarWith(g, p.owner, provs[id].owner))];
    const run1 = (law, poor) => {
      const h = deserializeGame(serializeGame(g)), P = h.world.provinces[p.id], Q = h.world.provinces[q.id];
      for (const c of h.countries) { ensureLaws(c); c.laws.migration = law; }
      for (const t of POP_KEYS) { P.sol[t] = poor ? 2 : 88; Q.sol[t] = 90; }
      const before = P.pops.laborers + P.pops.peasants + P.pops.workers, there = Q.pops.laborers + Q.pops.peasants + Q.pops.workers;
      const c = h.countries[P.owner], wc = h.countries[Q.owner];
      c._wallDead = 0; wc._wallKilled = 0; c._migDead = 0;
      h.month = 6; migrate(h);
      return { lost: before - (P.pops.laborers + P.pops.peasants + P.pops.workers), gained: (Q.pops.laborers + Q.pops.peasants + Q.pops.workers) - there, wall: c._wallDead || 0, at: wc._wallKilled || 0 };
    };
    return { closed: run1('closed', true), open: run1('open', true), calm: run1('closed', false) };
  })()`);
  assert(r.closed.wall > 0 && r.closed.at > 0, 'some should die at a closed border, counted on both sides: ' + JSON.stringify(r.closed));
  assert(r.closed.gained > 0 && r.closed.gained < r.open.gained, 'some should get through a closed border, fewer than through an open one: ' + JSON.stringify(r));
  assert(r.open.wall === 0, 'no one dies at an open border: ' + JSON.stringify(r.open));
  assert(r.calm.wall < r.closed.wall && r.calm.lost < r.closed.lost, 'people who are not desperate do not try the wall: ' + JSON.stringify(r));
});

test('migration costs lives: more abroad, fleeing, in winter and among the poor; every missing mover is counted', () => {
  const r = run(`(() => { const g = createGame('mig1', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const P = g.world.provinces, c = g.countries[0];
    const mine = P.filter(p => p.owner === 0 && p.pops);
    const from = mine.find(p => p.neighbors.some(q => P[q].owner >= 0 && P[q].owner !== 0)) || mine[0];
    const home = P[from.neighbors.find(q => P[q].owner === 0)] || mine.find(p => p !== from);
    const abroad = P[from.neighbors.find(q => P[q].owner >= 0 && P[q].owner !== 0)];
    const solSave = Object.assign({}, from.sol), occSave = from.occ, m0 = g.month;
    g.month = 6;
    const homeL = journeyLoss(g, from, home, 'peasants').loss, abroadL = journeyLoss(g, from, abroad, 'peasants').loss;
    from.occ = abroad.owner; const fleeL = journeyLoss(g, from, abroad, 'peasants'); from.occ = occSave;
    g.month = 12; const winterL = journeyLoss(g, from, home, 'peasants').loss; g.month = 6;
    from.sol = Object.assign({}, from.sol, { peasants: 2 }); const poorL = journeyLoss(g, from, home, 'peasants').loss;
    from.sol = Object.assign({}, from.sol, { peasants: 80 }); const richL = journeyLoss(g, from, home, 'peasants').loss;
    from.sol = solSave; g.month = m0;
    // A forced season of migration: the population lost equals the dead counted, and money lost is only what was spent.
    // Every class that can move (the jobless clerks look for work too).
    const tot = () => { let n = 0, w = 0; for (const p of P) if (p.pops) for (const t of POP_KEYS) { n += p.pops[t] || 0; w += (p.wealth ? p.wealth[t] || 0 : 0) * (p.pops[t] || 0); } return { n, w }; };
    for (const p of mine) p.sol = Object.fromEntries(Object.keys(p.sol).map(k => [k, p === from ? 3 : 70]));
    for (const k of g.countries) { k._migDead = 0; k._migMoved = 0; }
    const before = tot(), w0 = from.wealth.peasants;
    const dead0 = g.countries.reduce((s, k) => s + (k._migDead || 0), 0);
    migrate(g);
    const after = tot(), dead = g.countries.reduce((s, k) => s + (k._migDead || 0), 0) - dead0;
    const moved = g.countries.reduce((s, k) => s + (k._migMoved || 0), 0);
    for (let i = 0; i < 14; i++) { tick(g); g.pending.length = 0; }
    const h = deserializeGame(serializeGame(g)); const hy = h.countries[0].migYear || {}; const keptY = !!c.migYear && ['in', 'out', 'dead', 'fled', 'moved'].every(k => Math.abs((hy[k] || 0) - (c.migYear[k] || 0)) <= 1);
    return { homeL, abroadL, flee: fleeL.loss, fleeing: fleeL.fleeing, winterL, poorL, richL,
      lost: before.n - after.n, dead, moved, wLost: before.w - after.w, kept: keptY,
      year: g.countries[0].migYear, bad: __sane(g) }; })()`);
  assert(r.homeL > 0 && r.homeL < 0.01, 'a settled move at home should cost a fraction of a percent: ' + r.homeL);
  assert(r.abroadL > r.homeL, 'crossing a border should cost more than moving at home');
  assert(r.fleeing && r.flee > r.abroadL * 3, 'fleeing occupation should cost far more: ' + r.flee);
  assert(r.winterL > r.homeL, 'winter roads should cost more');
  assert(r.poorL > r.richL * 1.5, 'the destitute should die more on the road');
  assert(r.moved > 0 && r.dead > 0, 'a season of migration should move people and lose some');
  assert(Math.abs(r.lost - r.dead) < 1e-6 * Math.max(1, r.moved), 'population lost should equal the dead counted: ' + r.lost + ' vs ' + r.dead);
  assert(r.dead / r.moved < 0.05, 'most movers should arrive in peace: ' + (r.dead / r.moved));
  assert(r.wLost >= -1e-6, 'migration should not create savings');
  assert(r.kept, 'the year\'s migration record should survive save/load');
  assert(r.year && r.year.dead >= 0 && r.year.moved >= 0, 'the year should record the dead and the movers');
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('migration moves more cheaply along railways: a shorter way home, more set out, fewer die and less is spent (13f step 2)', () => {
  const r = run(`(() => { const g = createGame('railmig1', { size: 'medium', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const P = g.world.provinces;
    const own = k => P.filter(p => p.owner === k.id && p.pops);
    const c = g.countries.filter(k => k.alive).sort((a, b) => own(b).length - own(a).length)[0];
    const mine = own(c), cap = P[c.capital];
    const far = mine.slice().sort((a, b) => Math.hypot(b.lx - cap.lx, b.ly - cap.ly) - Math.hypot(a.lx - cap.lx, a.ly - cap.ly))[0];
    const setRail = (G, lvl) => { for (const p of G.world.provinces) if (p.owner === c.id) p.rail = lvl; };
    const keep = mine.map(p => p.rail || 0);
    setRail(g, 0); const bare = journeyWay(g, far, cap), lossBare = journeyLoss(g, far, cap, 'laborers').loss;
    setRail(g, 3); const railed = journeyWay(g, far, cap), lossRail = journeyLoss(g, far, cap, 'laborers').loss;
    mine.forEach((p, i) => { p.rail = keep[i]; });
    // The same season of migration, in two copies of the world: no railways in the nation, and trunk lines everywhere.
    // Its jobless and its poor provinces are made to move: the same people, the same openings.
    const season = lvl => {
      const G = deserializeGame(serializeGame(g)), k = G.countries[c.id];
      setRail(G, lvl);
      const ps = G.world.provinces.filter(p => p.owner === c.id && p.pops);
      ps.forEach((p, i) => { p.sol = Object.fromEntries(Object.keys(p.sol).map(t => [t, i % 3 ? 70 : 5])); if (p.jobs && i % 3 === 0) for (const t of ['laborers', 'workers']) p.jobs[t] = (p.pops[t] || 0) * 0.7; else if (p.jobs) for (const t of ['laborers', 'workers']) p.jobs[t] = (p.pops[t] || 0) * 1.3; });
      k._migMoved = 0; k._migDead = 0;
      const w0 = ps.reduce((s, p) => s + ['laborers', 'workers', 'peasants'].reduce((a, t) => a + (p.wealth ? p.wealth[t] || 0 : 0) * (p.pops[t] || 0), 0), 0);
      migrate(G);
      const w1 = ps.reduce((s, p) => s + ['laborers', 'workers', 'peasants'].reduce((a, t) => a + (p.wealth ? p.wealth[t] || 0 : 0) * (p.pops[t] || 0), 0), 0);
      return { moved: k._migMoved, dead: k._migDead, spent: w0 - w1, bad: __sane(G) };
    };
    const S0 = season(0), S3 = season(3);
    return { bare, railed, straight: Math.hypot(far.lx - cap.lx, far.ly - cap.ly) / provinceSpacing(g), lossBare, lossRail,
      easeBare: journeyEase(bare), easeRail: journeyEase(railed), spendBare: journeySpend(far, cap, bare), spendRail: journeySpend(far, cap, railed), S0, S3,
      abroad: (() => { const a = P.find(p => p.owner >= 0 && p.owner !== c.id && p.pops); return Math.abs(journeyWay(g, far, a) - Math.hypot(far.lx - a.lx, far.ly - a.ly) / provinceSpacing(g)) < 1e-9; })() }; })()`);
  assert(r.bare > r.railed * 2, 'trunk lines should cut the way from a far province to the capital to less than half: ' + JSON.stringify(r));
  assert(r.bare >= r.straight * 0.9, 'without railways the way is at least about as long as the straight distance: ' + JSON.stringify(r));
  assert(r.abroad, 'abroad, the way is the straight distance');
  assert(r.lossRail < r.lossBare, 'fewer die on a journey by rail: ' + r.lossRail + ' vs ' + r.lossBare);
  assert(r.easeRail >= r.easeBare && r.easeRail === 1, 'a railway puts no one off the journey: ' + JSON.stringify(r));
  assert(r.spendRail < r.spendBare, 'movers spend less of their savings on a journey by rail');
  assert(r.S3.moved > r.S0.moved, 'more set out when the nation is railed: ' + JSON.stringify([r.S0, r.S3]));
  assert(r.S3.dead / r.S3.moved < r.S0.dead / r.S0.moved, 'a smaller share die on the way by rail: ' + JSON.stringify([r.S0, r.S3]));
  assert(!r.S0.bad.length && !r.S3.bad.length, 'sane: ' + r.S0.bad.concat(r.S3.bad).join(', '));
});

test('the price wedge for distance: far from the capital and off the railways, works buy more carriage; railways cut it and the ministries count it (13f step 2)', () => {
  const r = run(`(() => {
    const w = createGame('haul1', { model: 'continents', size: 'large', countries: 8 });
    ensureLines(w); for (const p of w.world.provinces) { p.rail = 0; p.port = 0; }
    tick(w); w.pending.length = 0;
    const n = w.countries.filter(x => x.alive).sort((a, b) => provincesOf(w, b.id).length - provincesOf(w, a.id).length)[0];
    const ps = provincesOf(w, n.id), cap = w.world.provinces[n.capital];
    updateReach(w, n);
    const far = ps.filter(p => isFinite(p._conn) && p.buildings && p.buildings.some(b => b.level > 0 && BUILDINGS[b.t].in.transport)).sort((a, b) => b._conn - a._conn)[0];
    const hFar = haulFactor(far), hCap = haulFactor(cap);
    // One month's production, the far province's carriage bought against its recipe's rate.
    tick(w); w.pending.length = 0;
    const bought = far.buildings.reduce((s, b) => s + ((b.inQ && b.inQ.transport) || 0), 0), recipe = far._carry;
    // Investors see it: the same works is worth less to build far away than by the capital.
    const t = far.buildings.find(b => b.level > 0 && BUILDINGS[b.t].in.transport).t;
    const keep = far._conn; far._conn = 0; const near = prospectOf(n, t, far, 0); far._conn = keep; const there = prospectOf(n, t, far, 0);
    const vaOf = x => x && typeof x === 'object' ? (x.va != null ? x.va : x.roi) : x;
    // A railway toward it: the ministries count the carriage it saves.
    const offers = ps.map(p => lineOffer(w, n, p, 'rail')).filter(o => !o.blocked);
    const haulGain = Math.max(...offers.map(o => o.haulGain || 0));
    // Railed everywhere, no province pays the wedge beyond its own port-less isolation.
    for (const p of ps) p.rail = 3; updateReach(w, n);
    const railed = haulFactor(far);
    return { hFar, hCap, bought, recipe, near: vaOf(near), there: vaOf(there), haulGain, railed, conn: far._conn, bad: __sane(w) };
  })()`);
  assert(r.hCap === 1, 'the capital pays no wedge');
  assert(r.hFar > 1.2, 'a far province without railways buys more carriage: ' + JSON.stringify(r));
  assert(r.recipe > 0 && Math.abs(r.bought / r.recipe - r.hFar) < 0.02 * r.hFar, 'its works buy the recipe\'s carriage times the wedge: ' + JSON.stringify(r));
  assert(r.there < r.near, 'investors see the extra carriage in the province they weigh: ' + JSON.stringify(r));
  assert(r.haulGain > 0, 'a railway toward the far provinces saves carriage, and the ministries count it: ' + JSON.stringify(r));
  assert(r.railed < r.hFar, 'railways cut the wedge: ' + JSON.stringify(r));
  assert(!r.bad.length, 'sane: ' + r.bad.join(', '));
});

test('the line fund pointed at a province: the ministries build the way there first, then go back to the best lines (13f step 2)', () => {
  const r = run(`(() => {
    const w = createGame('point1', { model: 'continents', size: 'large', countries: 8 });
    ensureLines(w); for (const p of w.world.provinces) { p.rail = 0; p.port = 0; }
    const n = w.countries.filter(x => x.alive).sort((a, b) => provincesOf(w, b.id).length - provincesOf(w, a.id).length)[0];
    setPlayer(w, n.id); tick(w); w.pending.length = 0;
    const E = n.econ, ps = provincesOf(w, n.id), cap = w.world.provinces[n.capital];
    updateReach(w, n);
    const far = ps.filter(p => isFinite(p._conn) && p.id !== n.capital).sort((a, b) => b._conn - a._conn)[0];
    const capMsg = pointLines(w, cap.id).ok, foreign = pointLines(w, w.world.provinces.find(p => p.owner >= 0 && p.owner !== n.id).id).ok;
    const res = pointLines(w, far.id);
    const path = linePathTo(w, n, ps, far).map(h => h.p.id);
    const wants0 = linePointWants(w, n, ps).length;
    // Build fast: a full fund each month, every started line finished at once.
    const started = [];
    let rounds = 0;
    while (E.linePoint != null && rounds++ < 200) {
      E.lineFund = 1e12; E.lines = [];
      // The way as it stands this month (it changes as lines open and make another way cheaper); once it is built
      // the pointing ends and the same month the fund goes back to the best line anywhere.
      const now = (linePathTo(w, n, ps, far) || []).map(h => h.p.id);
      investLines(w, n);
      for (const l of E.lines) { const p = w.world.provinces[l.prov]; started.push({ id: p.id, kind: l.kind, on: now.includes(p.id) || E.linePoint == null }); p[l.kind] = Math.min(INFRA.MAX, (p[l.kind] || 0) + 1); }
      E.lines = [];
      updateReach(w, n);
    }
    const onPath = started.every(s => s.on);
    const finalPath = linePathTo(w, n, ps, far).map(h => h.p.id);
    const built = finalPath.every(id => { const p = w.world.provinces[id]; return (p.rail || 0) >= INFRA.POINT_RAIL || (p.port || 0) >= INFRA.POINT_PORT; });
    // Stopping: pointed again, then stopped.
    const again = pointLines(w, ps.find(p => p !== cap && p !== far && isFinite(p._conn)).id).ok && E.linePoint != null;
    const stop = pointLines(w, -1).ok && E.linePoint == null;
    // Nothing pointed: the AI and the player's ministries choose as before.
    return { capMsg, foreign, res, wants0, rounds, started: started.length, onPath, built, cleared: E.linePoint == null, again, stop, pathLen: path.length, bad: __sane(w) };
  })()`);
  assert(!r.capMsg && !r.foreign, 'the capital and foreign land cannot be pointed at');
  assert(r.res.ok && r.wants0 > 0, 'pointing at a far province with no lines wants lines: ' + JSON.stringify(r));
  assert(r.onPath, 'the ministries build only on the way while pointed: ' + JSON.stringify(r));
  assert(r.built && r.cleared, 'once the way is built the pointing ends by itself: ' + JSON.stringify(r));
  assert(r.again && r.stop, 'the player can point elsewhere and stop');
  assert(!r.bad.length, 'sane: ' + r.bad.join(', '));
});

test('refugees flee the fighting: home first, then abroad by the host\'s stance; the closed border kills, and they come home after the war', () => {
  const r = run(`(() => { const g = createGame('ref1', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const P = g.world.provinces, c = g.countries[0];
    const mine = P.filter(p => p.owner === 0 && p.pops);
    const n = getNeighbors(g, 0)[0];
    const total = () => P.reduce((s, p) => s + (p.pops ? POP_KEYS.reduce((a, k) => a + (p.pops[k] || 0), 0) : 0), 0);
    const deadNow = () => { const Y = c._ref || {}; return (Y.road || 0) + (Y.wall || 0); };
    declareWar(g, 0, n);
    // One province occupied: its people flee to safety at home.
    const occ = mine.find(p => p.neighbors.some(q => P[q].owner === n)) || mine[0];
    occ.occ = n;
    const con = contestedProvinces(g);
    const pop0 = total(), d0 = deadNow();
    tickRefugees(g);
    const Y1 = Object.assign({}, c._ref), conserved1 = Math.abs(pop0 - total() - (deadNow() - d0)) < 1e-6 * pop0;
    const displaced = c.refDisplaced;
    // Every province of ours fought over: no safety at home, so they go abroad. A closed border turns them back.
    for (const p of mine) p.occ = n;
    const others = g.countries.filter(k => k.alive && k.id !== 0 && k.id !== n);
    for (const k of others) { k.refugeeStance = 'close'; k.infamy = 0; }
    c._ref = null;
    const pop1 = total(); tickRefugees(g);
    const infClosed = others.some(k => (k.infamy || 0) > 0);
    const Yc = Object.assign({}, c._ref), conservedC = Math.abs(pop1 - total() - (Yc.road || 0) - (Yc.wall || 0)) < 1e-6 * pop1;
    for (const k of others) k.refugeeStance = 'admit';
    c._ref = null; const relBefore = {}; for (const k of others) relBefore[k.id] = relation(g, 0, k.id);
    tickRefugees(g);
    const Ya = Object.assign({}, c._ref);
    const hosted = others.reduce((s, k) => s + (k.refHosted || 0), 0);
    // The kin stance lets in our culture, and only some of the rest.
    const h = others[0], src = mine[0];
    const kinAll = refugeeAdmitShare(g, Object.assign({}, src, { cult: { [h.culture]: 1 }, rel: {} }), h, 'kin');
    const kinNone = refugeeAdmitShare(g, Object.assign({}, src, { cult: { [c.culture]: 1 }, rel: { [h.faith === c.faith ? -1 : c.faith]: 1 } }), h, 'kin');
    // The refugees and the player's stance survive a save.
    const sv = deserializeGame(serializeGame(g)); const recs = sv.world.provinces.filter(p => p.refugees).length;
    setRefugeeStance(g, c, 'kin'); const playerSet = refugeeStance(g, c) === 'kin'; setRefugeeStance(g, c, 'auto'); const autoBack = c.refugeeStance == null;
    // Peace: the occupation ends and the refugees start home.
    for (const p of mine) p.occ = undefined;
    g.wars = []; c._ref = null;
    for (let i = 0; i < 6; i++) tickRefugees(g);
    const back = (c._ref || {}).back || 0;
    return { infClosed, con: !!con[occ.id], fled1: Y1.fled, home1: Y1.home, abroad1: Y1.abroad, displaced, conserved1, turned: Yc.turned, wall: Yc.wall, abroadC: Yc.abroad, conservedC,
      abroadA: Ya.abroad, hosted, kinAll, kinNone, recs, playerSet, autoBack, back, bad: __sane(g) }; })()`);
  assert(r.con, 'an occupied province should be fought over');
  assert(r.fled1 > 0 && r.home1 > 0 && !r.abroad1, 'with safe land at home, refugees should stay in the country: ' + JSON.stringify([r.fled1, r.home1, r.abroad1]));
  assert(r.displaced > 0, 'the displaced at home should be counted');
  assert(r.conserved1 && r.conservedC, 'people lost should equal the dead counted');
  assert(r.infClosed, 'closing the border on refugees should cost a little standing in the world');
  assert(r.turned > 0 && r.wall > 0 && !r.abroadC, 'a closed border should turn refugees back, with deaths: ' + JSON.stringify([r.turned, r.wall, r.abroadC]));
  assert(r.abroadA > 0 && r.hosted > 0, 'an open border should shelter refugees abroad');
  assert(r.kinAll === 1 && r.kinNone === 0, 'kin only should admit our culture and turn away others: ' + r.kinAll + ' ' + r.kinNone);
  assert(r.recs > 0, 'refugees should survive save/load');
  assert(r.playerSet && r.autoBack, 'the player should be able to set and clear the stance');
  assert(r.back > 0, 'refugees should start home after the war');
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('a state church hounds other faiths: believers leave for a country of their faith, and come home when it stops', () => {
  const r = run(`(() => {
    const g = createGame('faith', { size: 'small', countries: 10 }); setPlayer(g, 0);
    for (let i = 0; i < 2; i++) { tick(g); g.pending.length = 0; }
    g.wars.length = 0;
    const provs = g.world.provinces;
    // A province of ours beside a neighbour of another faith.
    let p = null, q = null;
    for (const a of provs) { if (a.owner < 0 || !a.pops) continue; const b = a.neighbors.map(i => provs[i]).find(x => x.owner >= 0 && x.owner !== a.owner && x.pops); if (b) { p = a; q = b; break; } }
    const c = g.countries[p.owner], h = g.countries[q.owner];
    ensureLaws(c);
    const fa = (c.faith + 1) % 3 === c.faith ? c.faith + 1 : (c.faith + 1) % 3;
    h.faith = fa; h.refugeeStance = 'admit';
    p.occ = null; p.rel = { [c.faith]: 0.7, [fa]: 0.3 };
    const share0 = p.rel[fa], pop0 = p.pop, cash0 = Object.keys(p.wealth || {}).reduce((s, t) => s + (p.wealth[t] || 0) * (p.pops[t] || 0), 0);
    // Tolerance: no one leaves.
    c.laws.church = 'tolerant'; c.laws.citizenship = 'restricted';
    for (let i = 0; i < 4; i++) faithFlight(g, {});
    const tolerantLeft = p.rel[fa] < share0 - 1e-9;
    // A state church with restricted citizenship: they leave, more under persecution.
    c.laws.church = 'state';
    for (let i = 0; i < 24; i++) faithFlight(g, {});
    const recs = Object.entries(q.refugees || {}).concat(...provs.filter(x => x.owner === h.id && x.refugees).map(x => Object.entries(x.refugees)));
    const rec = recs.find(([k, v]) => v[2] === 3 && v[3] === fa && v[1] === c.id);
    const left = share0 - p.rel[fa], n = rec ? rec[1][0] : 0;
    const Y = c._ref || {};
    // They stay away while the church hounds them, and go home once it stops.
    const host = provs.find(x => x.refugees && Object.values(x.refugees).some(v => v[2] === 3 && v[1] === c.id));
    const n1 = n;
    refugeesReturn(g, {});
    const stayed = rec ? rec[1][0] : 0;
    c.laws.church = 'tolerant';
    const relHome0 = p.rel[fa];
    for (let i = 0; i < 12; i++) refugeesReturn(g, {});
    const after = host && host.refugees ? Object.values(host.refugees).filter(v => v[2] === 3 && v[1] === c.id).reduce((s, v) => s + v[0], 0) : 0;
    return { tolerantLeft, left, n: n1, faithYear: Y.faith || 0, stayedShare: n1 > 0 ? stayed / n1 : 0, cameHome: after < n1 * 0.9, relBack: p.rel[fa] > relHome0, popFell: p.pop < pop0, sane: __sane(g) };
  })()`);
  assert(!r.tolerantLeft, 'freedom of worship should drive no one out');
  assert(r.left > 0 && r.n > 0 && r.faithYear > 0, `a state church with restricted citizenship should drive believers of other faiths to a country of their faith (${r.left}, ${r.n})`);
  assert(r.popFell, 'those who leave should leave the province');
  assert(r.stayedShare > 0.95, `they should stay away while the church hounds them (${r.stayedShare})`);
  assert(r.cameHome && r.relBack, 'they should come home, with their faith, once the state church stops hounding them');
  assert(r.sane.length === 0, r.sane.join(', '));
});

test('refugee aid: a host sheltering many refugees appeals, and the world pays part of their keep', () => {
  const r = run(`(() => {
    const g = createGame('aid', { size: 'small', countries: 10 }); setPlayer(g, 0);
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    g.wars.length = 0;
    const alive = g.countries.filter(c => c.alive);
    const H = alive[1], O = alive[2], D = alive[3], P = alive[0];
    // Gifts of money without strings (aid in kind and with terms have tests of their own).
    for (const o of alive) { o.refAppeal = null; o.refGive = null; o.refAidKind = 'money'; o.refTerms = false; o.refShare = 0; o.econ.reserves = Math.max(o.econ.reserves, o.gdp * 0.05); if (o.debt) o.debt.crisis = 0; for (const x of alive) if (x !== o) setRel(g, o.id, x.id, 30); }
    // Refugees from O sheltered in one of H's provinces: 5% of H's people.
    const p = g.world.provinces.find(q => q.owner === H.id && (q.pops.laborers || 0) > 10);
    const n = H.pop * 0.05;
    p.refugees = { 9999: [n, O.id, 0, O.culture] };
    H.refHosted = n; H.refShare = 0.05;
    const nat = () => MOVEMENTS.nationalist.support(H);
    const nat0 = nat();
    const w0 = p.wealth.laborers, res0 = H.econ.reserves, tD = D.treasury, rel0 = relation(g, D.id, H.id);
    tickRefugeeAid(g);
    const A = H.refAid;
    // A donor that refuses gives nothing; a host that does not appeal gets nothing.
    const tP0 = P.treasury; P.refGive = false; H.refAidCover = 0;
    tickRefugeeAid(g);
    const pGave = P.treasury < tP0 - 1e-9;
    H.refAppeal = false;
    tickRefugeeAid(g);
    const cov2 = H.refAidCover;
    return { got: A.got, need: A.need, donors: A.donors.length, origin: A.origin === O.id, oGave: A.donors.some(([id]) => id === O.id),
      wealth: p.wealth.laborers > w0, reserves: res0 < H.econ.reserves, dPaid: D.treasury < tD, rel: relation(g, D.id, H.id) > rel0,
      nat0, nat1: (() => { H.refAidCover = 1; return nat(); })(), pGave, noAppeal: cov2 === 0,
      news: g.log.slice(-40).some(l => /appeals for help with the/.test(l.text)) };
  })()`);
  assert(r.need > 0 && r.got > 0 && r.donors > 0, `the world should answer the appeal (${r.got} of ${r.need}, ${r.donors} donors)`);
  assert(r.got <= r.need + 1e-9, 'aid should not exceed what the host asked');
  assert(r.origin && !r.oGave, 'the country the refugees fled should be named and should not give');
  assert(r.wealth, "the aid should reach the refugees' hands (the laborers' savings where they are sheltered)");
  assert(r.reserves && r.dPaid, "the aid should leave a donor's treasury and arrive in the host's foreign reserves");
  assert(r.rel, 'a donor should earn the goodwill of the host');
  assert(r.nat1 < r.nat0, `the native-born should resent refugees less while others pay their keep (${r.nat0} -> ${r.nat1})`);
  assert(!r.pGave, 'a country that refuses appeals should give nothing');
  assert(r.noAppeal, 'a host that does not appeal should get nothing');
  assert(r.news, 'the appeal should make the news');
});

// A world with a host sheltering refugees from O, one donor D answering, and everyone else silent.
const AID_SETUP = `
    const g = createGame('aid2', { size: 'small', countries: 10 }); setPlayer(g, 0);
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    g.wars.length = 0;
    const alive = g.countries.filter(c => c.alive);
    const H = alive[1], O = alive[2], D = alive.find(c => c !== H && c !== O && c.id !== g.player && c.culture !== O.culture) || alive[3];
    for (const c of [H, O, D]) c.allies = (c.allies || []).filter(id => id !== H.id && id !== O.id && id !== D.id);
    for (const o of alive) { o.refAppeal = null; o.refGive = false; o.refAidKind = null; o.refTerms = false; o.refTermsOk = null; o.refShare = 0; o.econ.reserves = Math.max(o.econ.reserves, o.gdp * 0.05); if (o.debt) o.debt.crisis = 0; for (const x of alive) if (x !== o) setRel(g, o.id, x.id, 30); }
    D.refGive = true;
    const p = g.world.provinces.find(q => q.owner === H.id && (q.pops.laborers || 0) > 10);
    const home = g.world.provinces.find(q => q.owner === O.id && (q.pops.laborers || 0) > 10);
    const n = H.pop * 0.05;
    p.refugees = { [home.id]: [n, O.id] };
    H.refHosted = n; H.refShare = 0.05;
`;

test('refugee aid in kind: grain and clothing leave the donor\'s stockpile and market and reach the camps', () => {
  const r = run(`(() => {${AID_SETUP}
    D.refAidKind = 'goods';
    D.econ.stockpile = D.econ.stockpile || {}; D.econ.stockpile.grain = 5;
    const tD = D.treasury, resD = D.econ.reserves, resH = H.econ.reserves, w0 = p.wealth.laborers;
    D.econ.aidBuy = null; H.econ.aidIn = null;
    tickRefugeeAid(g);
    const A = H.refAid, P = (H.refPledges || [])[0], left0 = P ? P.left : null;
    const buy = Object.assign({}, D.econ.aidBuy), got = Object.assign({}, H.econ.aidIn);
    // Next month's market: the donor buys the grain, the host's market gets it.
    tickProduction(g, false);
    const govGrain = D.econ.govQ.grain, relQ = H.econ._relQ.grain || 0, relCl = H.econ._relQ.clothes || 0;
    const firstBought = buy.grain / D.econ.prices.grain;
    // The rest of the year, month by month.
    let months = 1;
    for (let i = 0; i < 20 && H.refPledges && H.refPledges.length; i++) { tickRefugeePledges(g); months++; }
    return { got: A.got, kind: A.donors[0] && A.donors[0][2], pledge: !!P, left: left0,
      stock: D.econ.stockpile.grain, buyGrain: buy.grain || 0, buyClothes: buy.clothes || 0, buyCarry: buy.transport || 0,
      inGrain: got.grain || 0, inClothes: got.clothes || 0, govGrain, firstBought, relQ, relCl,
      dPaid: D.treasury < tD, resD: D.econ.reserves === resD, resH: H.econ.reserves === resH,
      wealth: p.wealth.laborers > w0, months, paid: P ? P.paid : 0, amt: P ? P.amt : 0,
      news: g.log.slice(-40).some(l => /in grain and clothing/.test(l.text)), sane: __sane(g) };
  })()`);
  assert(r.got > 0 && r.kind === 'goods' && r.pledge, `the donor should pledge goods (${r.got}, ${r.kind})`);
  assert(r.left === 11, `the first month should be delivered at once, eleven to come (${r.left})`);
  assert(r.stock === 0, `the grain should come from the donor's stockpile first (${r.stock} left)`);
  assert(r.buyGrain > 0 && r.buyClothes > 0 && r.buyCarry > 0, 'the rest should be bought on the donor\'s market, with the carriage');
  assert(r.govGrain >= r.firstBought * 0.99, `the grain bought should be demand on the donor's market (${r.govGrain} vs ${r.firstBought})`);
  assert(r.inGrain > 0 && r.inClothes > 0 && r.relQ >= r.inGrain * 0.99 && r.relCl > 0, 'the goods should arrive on the host\'s market, made by no firm there');
  assert(r.dPaid && r.resD && r.resH, 'goods are paid from the donor\'s treasury in its own money: no foreign reserves move');
  assert(r.wealth, 'the goods should reach the refugees as their rations');
  assert(r.months === 12 && Math.abs(r.paid - r.amt) < r.amt * 0.5, `the gift should be shipped over a year (${r.months} months, ${r.paid} of ${r.amt})`);
  assert(r.news, 'the news should say the aid came as goods');
  assert(r.sane.length === 0, r.sane.join(', '));
});

test('refugee aid with terms: accepted terms bind the host, broken terms stop the aid, refused terms cost the gift', () => {
  const r = run(`(() => {${AID_SETUP}
    const out = {};
    // 1. A donor whose own door is shut asks the host to keep its border open; the host takes it.
    D.refTerms = null; D.refAidKind = 'money'; setRefugeeStance(g, D, 'close');
    H.refTermsOk = true; H.refugeeStance = 'kin'; H.refugeeStanceUntil = g.month + 3;
    tickRefugeeAid(g);
    const P = (H.refPledges || [])[0];
    out.terms = P && P.t; out.admit = refugeeStance(g, H) === 'admit';
    // Breaking it (closing the border) stops the aid, and the donor remembers.
    const rel0 = relation(g, D.id, H.id);
    setRefugeeStance(g, H, 'close');
    tickRefugeePledges(g);
    out.stopped = !(H.refPledges || []).length; out.relBroken = relation(g, D.id, H.id) < rel0 - 5;
    out.broken = chronicleOf(g, { t: 'aidBroken' }).some(x => x.a[0] === H.id && x.a[1] === D.id);
    // 2. Refused: no gift, and some goodwill lost.
    setRefugeeStance(g, H, 'auto'); H.refTermsOk = false; H.refPledges = [];
    const tD = D.treasury, rel1 = relation(g, D.id, H.id);
    tickRefugeeAid(g);
    out.refusedGot = H.refAid.got; out.refusedList = (H.refAid.refused || []).some(([id, t]) => id === D.id && t === 'open');
    out.refusedPaid = D.treasury < tD - 1e-9; out.relRefused = relation(g, D.id, H.id) < rel1;
    out.refusedRec = chronicleOf(g, { t: 'aidRefused' }).length > 0;
    // 3. The country they fled offers aid to send them home; taken, they stop settling and go home faster.
    D.refGive = false; O.refGive = true; O.refTerms = null; O.refAidKind = 'money'; H.refTermsOk = null;
    H.econ.unemployment = 0.05;
    tickRefugeeAid(g);
    out.homeTerms = (H.refPledges || []).some(x => x.d === O.id && x.t === 'home'); out.sent = refugeesSentHome(g, H, O.id);
    const rec = p.refugees[home.id], n0 = rec[0] = 2000;
    refugeesReturn(g, {}); const goneSent = n0 - (p.refugees[home.id] ? p.refugees[home.id][0] : 0);
    delete H.refHome; p.refugees[home.id] = [n0, O.id];
    refugeesReturn(g, {}); const goneFree = n0 - (p.refugees[home.id] ? p.refugees[home.id][0] : 0);
    out.goneSent = goneSent; out.goneFree = goneFree;
    // 4. An enemy of the country they fled asks the host to condemn it.
    O.refGive = false; D.refGive = true; H.refPledges = [];
    setRel(g, D.id, O.id, -60); setRel(g, H.id, O.id, 10); O.army = 1; H.army = Math.max(H.army, 1000);
    const relHO = relation(g, H.id, O.id);
    tickRefugeeAid(g);
    out.condemn = (H.refPledges || []).some(x => x.d === D.id && x.t === 'condemn');
    out.relHO = relation(g, H.id, O.id) < relHO - 20;
    out.denounced = chronicleOf(g, { t: 'denounced' }).some(x => x.a[0] === H.id && x.a[1] === O.id);
    out.sane = __sane(g);
    return out;
  })()`);
  assert(r.terms === 'open' && r.admit, `a donor with a shut door should ask the host to keep its border open, and the host taking it should admit (${r.terms}, ${r.admit})`);
  assert(r.stopped && r.relBroken && r.broken, 'closing the border against the terms should stop the aid and be remembered');
  assert(r.refusedGot === 0 && r.refusedList && !r.refusedPaid, 'a host that refuses the terms should get nothing, and the donor pay nothing');
  assert(r.relRefused && r.refusedRec, 'a refusal should cost some goodwill and be remembered');
  assert(r.homeTerms && r.sent, 'the country the refugees fled should offer aid to send them home, and the host take it');
  assert(r.goneSent > r.goneFree * 1.3, `refugees bound for home should go home faster and not settle (${r.goneSent} vs ${r.goneFree})`);
  assert(r.condemn && r.relHO && r.denounced, 'an enemy of the country they fled should ask for a condemnation, and the host making it should pay in relations with it');
  assert(r.sane.length === 0, r.sane.join(', '));
});

test('refugee aid: a save keeps gifts under way and their terms, and an old save without them loads', () => {
  const r = run(`(() => {${AID_SETUP}
    D.refAidKind = 'goods'; D.refTerms = null; setRefugeeStance(g, D, 'close'); H.refTermsOk = true;
    tickRefugeeAid(g);
    const h = deserializeGame(serializeGame(g)), H2 = h.countries[H.id];
    const P = (H2.refPledges || [])[0];
    const old = readSave(serializeGame(g));
    for (const c of old.countries) { delete c.refPledges; delete c.refHome; delete c.refAidKind; delete c.refTerms; delete c.refTermsOk; if (c.econ) { delete c.econ.aidIn; delete c.econ.aidBuy; } }
    const o = deserializeGame(JSON.stringify(old));
    for (let i = 0; i < 2; i++) { tick(o); o.pending.length = 0; }
    return { kept: !!P && P.k === 'goods' && P.t === 'open' && P.left === 11, aidIn: !!(H2.econ.aidIn && H2.econ.aidIn.grain > 0), oldOk: __sane(o).length === 0 };
  })()`);
  assert(r.kept && r.aidIn, 'a save should keep the gift under way, its terms and the goods in transit');
  assert(r.oldOk, 'a save from before aid in kind should load and run');
});

test('famine: hunger builds into mass death and flight; relief costs the treasury or the owners; it ends and is remembered', () => {
  const r = run(`(() => { const g = createGame('fam1', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const P = g.world.provinces, c = g.countries[0];
    const p = P.find(q => q.owner === 0 && q.pops && q.pops.peasants > 1000);
    const starve = () => { p.fb = Object.assign({}, p.fb, { peasants: 0.05, laborers: 0.05 }); };
    // Poverty alone does not starve a province: without a disaster, hunger does not build.
    p.harvest = null; p.occ = undefined; g.wars = []; c.econ.importSqueeze = 0;
    starve(); tickFamine(g); const noDisaster = !(p.hunger > 0);
    // A failed harvest does: hunger builds month by month before a famine.
    p.harvest = { loss: 0.3, months: 24, cause: 'drought', since: g.month };
    starve(); tickFamine(g); const h1 = p.hunger, early = !p.famine;
    let m = 0; while (!p.famine && m < 12) { starve(); tickFamine(g); m++; }
    const started = !!p.famine;
    // Doing nothing: the poor die and the right to rule falls.
    setFamineRelief(g, c, 'none');
    const poor0 = p.pops.peasants + p.pops.laborers, pop0 = p.pop, leg0 = c.legitimacy, t0 = c.treasury;
    starve(); tickFamine(g);
    const died = poor0 - (p.pops.peasants + p.pops.laborers), popSync = Math.abs((pop0 - p.pop) - died) < 1e-6 * pop0, legFell = c.legitimacy < leg0;
    const remembered0 = (c.famineMemory || 0) > 0 && (c.movements.agrarian.angry || 0) > 0;
    const wP0 = p.wealth.peasants; starve(); tickFamine(g); const spent = p.wealth.peasants < wP0;
    const scarred = (p.famScar || 0) > 0 && famineFactor(p, true) < famineFactor(p, false) && famineFactor(p, false) < 1;
    const bFam = naturalGrowth(p, 1, c).birth, fSave = p.famine; p.famine = undefined; const bNorm = naturalGrowth(p, 1, c).birth; p.famine = fSave;
    // Buying grain costs the treasury.
    setFamineRelief(g, c, 'buy'); const t1 = c.treasury; starve(); tickFamine(g); const paid = t1 - c.treasury;
    // Requisition takes from the owners of the province.
    setFamineRelief(g, c, 'requisition'); const w0 = (p.wealth.landowners || 0) * (p.pops.landowners || 0) + (p.wealth.capitalists || 0) * (p.pops.capitalists || 0), t2 = c.treasury;
    starve(); tickFamine(g);
    const w1 = (p.wealth.landowners || 0) * (p.pops.landowners || 0) + (p.wealth.capitalists || 0) * (p.pops.capitalists || 0);
    // A famine province sends refugees.
    const con = contestedProvinces(g)[p.id] === FAMINE.FLEE;
    const sv = deserializeGame(serializeGame(g)); const kept = !!sv.world.provinces[p.id].famine && sv.world.provinces[p.id].hunger > 0;
    // Fed again, hunger eases and the famine ends, remembered.
    p.harvest = null;
    let k = 0; while (p.famine && k < 24) { p.fb = Object.assign({}, p.fb, { peasants: 1, laborers: 1 }); tickFamine(g); k++; }
    setFamineRelief(g, c, 'auto');
    const scarKept = (deserializeGame(serializeGame(g)).world.provinces[p.id].famScar || 0) > 0;
    const sc0 = p.famScar || 0; for (let i = 0; i < 60; i++) tickFamine(g); const faded = (p.famScar || 0) < sc0 * 0.4;
    return { spent, scarred, scarKept, faded, noDisaster, h1, early, started, died, popSync, legFell, remembered0, fewerBirths: bFam < bNorm, paid, owners: w0 - w1, con, kept, ended: !p.famine, remembered: (c.famines || []).length > 0, auto: c.famineRelief == null, bad: __sane(g) }; })()`);
  assert(r.noDisaster, 'poverty alone, without a disaster, should not build hunger');
  assert(r.h1 > 0 && r.early, 'hunger should build before a famine begins');
  assert(r.started, 'months of starvation should start a famine');
  assert(r.died > 0 && r.popSync, 'a famine should kill the poor, and the province population should follow');
  assert(r.legFell, 'famine deaths should cost the right to rule');
  assert(r.remembered0, 'a famine should be remembered in the countryside');
  assert(r.spent, 'the starving poor should spend their savings on food');
  assert(r.scarred, 'a famine should scar the province: all work less, the farms most');
  assert(r.scarKept && r.faded, 'the scar should survive a save and fade over the years');
  assert(r.fewerBirths, 'fewer children should be born in a famine');
  assert(r.paid > 0, 'buying grain should cost the treasury');
  assert(r.owners > 0, 'requisition should take from the owners');
  assert(r.con, 'a famine province should send refugees');
  assert(r.kept, 'the famine should survive save/load');
  assert(r.ended && r.remembered, 'a fed province should end its famine, and it should be remembered');
  assert(r.auto, 'relief can follow our politics again');
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('forced removal: only with the means in law; deportation, expulsion and massacre are months-long operations by police and soldiers, with their bill', () => {
  const r = run(`(() => { const g = createGame('rem1', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const P = g.world.provinces, c = g.countries[0];
    const mine = P.filter(p => p.owner === 0 && p.pops);
    const other = g.countries.find(k => k.alive && k.id !== 0 && getNeighbors(g, 0).includes(k.id));
    const p = mine.find(q => q.neighbors.some(x => P[x].owner === other.id)) || mine[0];
    p.cult = { [c.culture]: 0.6, [other.culture]: 0.4 };
    // No risings or refusals in the main run: those are tested on their own below.
    const calm = () => { ensureMovements(c).minority.radicalism = 0; for (const gn of c.generals || []) gn.loyalty = 100; };
    const finish = () => { let n = 0; while (c.removalOp && n < 40) { calm(); tickRemovalOp(g, c); n++; } return n; };
    const total = () => P.reduce((s, q) => s + (q.pops ? POP_KEYS.reduce((a, k) => a + (q.pops[k] || 0), 0) : 0), 0);
    // Savings in the world: people driven out leave theirs to those who stay, and arrive with nothing; the men are paid into theirs.
    const savings = () => P.reduce((s, q) => s + (q.pops && q.wealth ? POP_KEYS.reduce((a, k) => a + (q.pops[k] || 0) * (q.wealth[k] || 0), 0) : 0), 0);
    c.laws.citizenship = 'equal'; c.laws.policing = 'civilian'; c.laws.suffrage = 'universal';
    const refusedFree = !forcedRemoval(g, c, 'deport', p.id, other.culture).ok;
    // Deportation: restricted citizenship and a gendarmerie.
    c.laws.citizenship = 'restricted'; c.laws.policing = 'gendarmerie';
    const canDeport = removalAllowed(c, 'deport') && !removalAllowed(c, 'expel') && !removalAllowed(c, 'massacre');
    const pre = removalPreview(g, c, 'deport', p, other.culture);
    const sh0 = p.cult[other.culture], pop0 = total(), t0 = c.treasury, inf0 = c.infamy || 0, rel0 = relation(g, 0, other.id), leg0 = c.legitimacy;
    const d = forcedRemoval(g, c, 'deport', p.id, other.culture);
    // The order is words: nobody has moved yet.
    const notAtOnce = d.ok && !!c.removalOp && p.cult[other.culture] === sh0 && Math.abs(total() - pop0) < 1e-6 * pop0;
    const busy = !forcedRemoval(g, c, 'deport', p.id, other.culture).ok;
    const detached = (() => { const o = c.removalOp, withOp = strength(c); c.removalOp = null; const without = strength(c); c.removalOp = o; return o.soldiers > 0 ? withOp < without : withOp === without; })();
    const months = finish(), rec = c.atrocities[c.atrocities.length - 1];
    const deport = { ok: d.ok, notAtOnce, months: months >= 3 && rec.months >= 3, fell: p.cult[other.culture] < sh0, popLost: Math.abs(pop0 - total() - rec.dead) < 1e-6 * pop0, paid: c.treasury < t0, infamy: (c.infamy || 0) > inf0, rel: relation(g, 0, other.id) < rel0, leg: c.legitimacy < leg0, previewN: Math.abs(pre.n - rec.n - rec.fled) / pre.n < 0.05, previewMonths: Math.abs(pre.months - rec.months) <= 2 };
    const cooled = !forcedRemoval(g, c, 'deport', p.id, other.culture).ok;
    // Expulsion: they become refugees abroad.
    c.laws.citizenship = 'persecution'; c.removalAt = -999;
    const pop1 = total(), sav1 = savings(), e = forcedRemoval(g, c, 'expel', p.id, other.culture), op = c.removalOp;
    finish();
    const erec = c.atrocities[c.atrocities.length - 1];
    const abroad = P.some(q => q.owner !== 0 && q.refugees && q.refugees[p.id + 'x']);
    const expel = { ok: e.ok, abroad, conserved: Math.abs(pop1 - total() - erec.dead) < 1e-6 * pop1, savingsKept: Math.abs(savings() - sav1 - op.spent * 1e6) < 1e-6 * sav1 };
    // Massacre: only with a secret police and no elections; it kills and scars legitimacy.
    p.cult = { [c.culture]: 0.6, [other.culture]: 0.4 }; c.removalAt = -999;
    const noMassacre = !removalAllowed(c, 'massacre');
    c.laws.policing = 'secret'; c.laws.suffrage = 'none';
    const pop2 = total(), m = forcedRemoval(g, c, 'massacre', p.id, other.culture);
    finish();
    const mrec = c.atrocities[c.atrocities.length - 1];
    const massacre = { ok: m.ok, killed: mrec.dead > 0 && Math.abs(pop2 - total() - mrec.dead) < 1e-6 * pop2, scar: (c.legitScar || 0) > 0, rec: (c.atrocities || []).length === 3 };
    c.legitimacy = 100; tickRemoval(g); const capped = c.legitimacy < 100;
    const sv = deserializeGame(serializeGame(g)); const kept = (sv.countries[0].atrocities || []).length === 3;
    // Called off: what was done stays done, and it goes on the record.
    p.cult = { [c.culture]: 0.6, [other.culture]: 0.4 }; c.removalAt = -999;
    forcedRemoval(g, c, 'expel', p.id, other.culture); calm(); tickRemovalOp(g, c);
    const savedOp = deserializeGame(serializeGame(g)).countries[0].removalOp;
    const h = haltRemoval(g, c);
    const rsKept = deserializeGame(serializeGame(g)).removalRs === g.removalRs && g.removalRs != null;
    const halted = rsKept && h.ok && !c.removalOp && c.atrocities[c.atrocities.length - 1].why === 'halted' && !!savedOp && savedOp.kind === 'expel';
    // Officers who refuse: enough refusals and it falls apart.
    p.cult = { [c.culture]: 0.6, [other.culture]: 0.4 }; c.removalAt = -999;
    const ref0 = REMOVAL_OP.REFUSE.massacre; REMOVAL_OP.REFUSE.massacre = 10;
    forcedRemoval(g, c, 'massacre', p.id, other.culture);
    let nn = 0; while (c.removalOp && nn < 10) { ensureMovements(c).minority.radicalism = 0; for (const gn of c.generals || []) gn.loyalty = 0; tickRemovalOp(g, c); nn++; }
    REMOVAL_OP.REFUSE.massacre = ref0;
    const refused = !c.removalOp && (g.stats.removals.refused || 0) >= 1;
    // A province the state barely holds: the police reach less of it.
    const reachLow = (() => { const was = p._control; p._control = 10; const lo = persecutionReach(c, p), fl = removalForce(g, c, p, 'expel', 1e5).reach; p._control = 100; const hi = persecutionReach(c, p), fh = removalForce(g, c, p, 'expel', 1e5).reach; p._control = was; return lo < hi && fl < fh; })();
    // A free state may deport or expel with the laws and the public behind it, never massacre.
    const gov0 = c.gov, free = Object.keys(GOVS).find(k => GOVS[k].elections === 'free'); c.gov = free;
    c.laws.suffrage = 'universal'; ensureMovements(c).nationalist.support = 2; c.approval = 40;
    const freeNoSupport = !removalAllowed(c, 'deport') && !removalAllowed(c, 'expel') && /public/.test(removalWhyNot(c, 'expel'));
    c.movements.nationalist.support = 15; c.approval = 70;
    const freeSupported = removalAllowed(c, 'deport') && removalAllowed(c, 'expel') && !removalAllowed(c, 'massacre');
    c.gov = gov0;
    return { refusedFree, canDeport, deport, busy, detached, cooled, expel, noMassacre, massacre, capped, kept, halted, refused, reachLow, freeNoSupport, freeSupported, bad: __sane(g) }; })()`);
  assert(r.refusedFree, 'a free state with equal citizenship should have no means to deport');
  assert(r.canDeport, 'restricted citizenship and a gendarmerie should allow deportation only');
  for (const k in r.deport) assert(r.deport[k], 'deportation: ' + k + ' ' + JSON.stringify(r.deport));
  assert(r.busy, 'a second operation cannot start while one is under way');
  assert(r.detached, 'soldiers away on the operation are missing from the army');
  assert(r.cooled, 'a second act right after should wait');
  for (const k in r.expel) assert(r.expel[k], 'expulsion: ' + k + ' ' + JSON.stringify(r.expel));
  assert(r.noMassacre, 'a massacre should need a secret police and no elections');
  for (const k in r.massacre) assert(r.massacre[k], 'massacre: ' + k + ' ' + JSON.stringify(r.massacre));
  assert(r.capped, 'the scar should cap legitimacy');
  assert(r.kept, 'the record should survive save/load');
  assert(r.halted, 'an operation can be called off, survives save/load (with its random stream), and goes on the record');
  assert(r.refused, 'officers who refuse can bring an operation down');
  assert(r.reachLow, 'where the state barely holds a province, the police reach less of it');
  assert(r.freeNoSupport, 'a free state without public support should not deport or expel, and be told why');
  assert(r.freeSupported, 'a free state with the laws and the public behind it may deport or expel, but not massacre');
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('persecution drives minorities abroad to their kin, and they come back once the law is gone', () => {
  const r = run(`(() => { const g = createGame('pers1', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const P = g.world.provinces, c = g.countries[0];
    const other = g.countries.find(k => k.alive && k.id !== 0 && getNeighbors(g, 0).includes(k.id));
    const p = P.find(q => q.owner === 0 && q.pops && q.neighbors.some(x => P[x].owner === other.id));
    p.cult = { [c.culture]: 0.7, [other.culture]: 0.3 };
    g.wars = []; for (const k of g.countries) k.refugeeStance = 'admit';
    c.laws.citizenship = 'equal'; c._ref = null; tickRefugees(g); const none = !((c._ref || {}).persecuted);
    c.laws.citizenship = 'persecution'; const sh0 = p.cult[other.culture];
    for (let i = 0; i < 3; i++) tickRefugees(g);
    const fled = (c._ref || {}).persecuted || 0, fell = p.cult[other.culture] < sh0;
    const hostedKin = P.some(q => q.owner === other.id && q.refugees && q.refugees[p.id + 'p']);
    const back0 = (c._ref || {}).back || 0; for (let i = 0; i < 3; i++) tickRefugees(g); const stayed = ((c._ref || {}).back || 0) === back0;
    const host = P.find(q => q.owner === other.id && q.refugees && q.refugees[p.id + 'p']);
    // A marker people in the shelter: its share rises as the returning refugees' culture leaves with them.
    c.laws.citizenship = 'equal'; if (host) { host.cult[999] = 0.2; host.cult = normShares(host.cult); }
    const hm1 = host ? host.cult[999] : 0;
    for (let i = 0; i < 3; i++) tickRefugees(g); const back = ((c._ref || {}).back || 0) > back0;
    const cultureLeft = host && (host.cult[999] || 0) > hm1 && (host.cult[other.culture] || 0) < (1 - hm1) * 0.9999 + 1e-9;
    // A people too small to keep its place in the mix once another leaves must not break the province.
    c.laws.citizenship = 'persecution'; for (const k of g.countries) k.refugeeStance = 'close'; p.cult = { [c.culture]: 0.3, [other.culture]: 0.697, 999: 0.003 }; tickRefugees(g);
    const finite = isFinite(p.pop) && Object.values(p.pops).every(isFinite) && Object.keys(p.cult).length > 0;
    return { none, fled, fell, hostedKin, stayed, back, finite, cultureLeft, bad: __sane(g) }; })()`);
  assert(r.none, 'no one should flee persecution under equal citizenship');
  assert(r.fled > 0 && r.fell, 'persecution should drive the minority out: ' + JSON.stringify(r));
  assert(r.hostedKin, 'they should find refuge with their kin state next door');
  assert(r.stayed, 'they should not go home while the persecution lasts');
  assert(r.back, 'they should start home once the law is gone');
  assert(r.finite, 'a tiny people dropping out of the mix should not break the province');
  assert(r.cultureLeft, 'the refugees\' culture should leave the shelter with them when they go home');
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('the war dead leave the people: soldiers first, then the young men of the countryside', () => {
  const r = run(`(() => { const g = createGame('wardead1', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0], P = g.world.provinces.filter(p => p.owner === 0 && p.pops);
    const sum = t => P.reduce((s, p) => s + (t ? (p.pops[t] || 0) : POP_KEYS.reduce((a, k) => a + (p.pops[k] || 0), 0)), 0);
    const pop0 = sum(), sol0 = sum('soldiers'), peas0 = sum('peasants');
    const n1 = sol0 * 0.3; const t1 = buryTheDead(g, c, n1);
    const fewerPop = pop0 - sum(), fewerSol = sol0 - sum('soldiers'), samePeas = Math.abs(sum('peasants') - peas0) < 1e-6;
    const popPSum = P.every(p => Math.abs(p.pop - POP_KEYS.reduce((a, k) => a + (p.pops[k] || 0), 0)) < 1e-3);
    // More dead than soldiers: the rest come from the peasants.
    const pop1 = sum(), sol1 = sum('soldiers'), n2 = sol1 + 5000; const t2 = buryTheDead(g, c, n2);
    const over = { taken: t2, lost: pop1 - sum(), noSoldiers: sum('soldiers') < 1e-6, peasLost: peas0 - sum('peasants'), cPopSync: Math.abs(c.pop - sum()) < 1e-2 };
    // A real war: the dead counted in the war match the pops that are gone, and c.pop stays in sync.
    const n = getNeighbors(g, 0)[0]; c._warDead = 0; g.countries[n]._warDead = 0;
    declareWar(g, 0, n);
    let maxPopDrift = 0;
    for (let i = 0; i < 14; i++) {
      tick(g); g.pending.length = 0;
      for (const x of g.countries) if (x.alive) {
        const ps = g.world.provinces.filter(p => p.owner === x.id).reduce((s, p) => s + p.pop, 0);
        maxPopDrift = Math.max(maxPopDrift, Math.abs(x.pop - ps));
      }
    }
    const w = g.wars.find(x => (x.a.includes(0) || x.b.includes(0)));
    return { t1, n1, fewerPop, fewerSol, samePeas, popPSum, over, n2, maxPopDrift, yr: c.warDeadYear, warOn: !!w, bad: __sane(g) }; })()`);
  assert(Math.abs(r.t1 - r.n1) < 1e-6 * r.n1 + 1e-6, 'all the fallen should be taken out of the pops');
  assert(Math.abs(r.fewerPop - r.n1) < 1e-3 * r.n1 + 1, 'the people should shrink by the fallen: ' + r.fewerPop + ' vs ' + r.n1);
  assert(Math.abs(r.fewerSol - r.n1) < 1e-3 * r.n1 + 1, 'the fallen should come out of the soldiers first');
  assert(r.samePeas, 'peasants should not die while there are soldiers to fall');
  assert(r.popPSum, 'province totals should match their pops');
  assert(r.over.noSoldiers && r.over.peasLost > 0, 'when the army outnumbers its soldiers, the countryside should pay');
  assert(Math.abs(r.over.taken - r.n2) < 1e-3 * r.n2 + 1, 'overflow casualties should be fully taken when countryside pops suffice: ' + r.over.taken + ' vs ' + r.n2);
  assert(Math.abs(r.over.lost - r.over.taken) < 1e-3 * r.n2 + 1, 'every fallen man taken should be counted');
  assert(r.over.cPopSync && r.maxPopDrift < 1, 'country pop should stay in sync with province pops after battles: drift=' + r.maxPopDrift);
  assert(r.yr != null, 'the year should record the war dead');
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('cities: housing shortages raise rents and slums; development lowers births', () => {
  const r = run(`(() => { const g = createGame('city1', { size: 'small', countries: 6 }); setPlayer(g, 0); const c = g.countries[0];
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const p = g.world.provinces.filter(x => x.owner === 0).sort((a, b) => urbanPop(b) - urbanPop(a))[0];
    const workerSol0 = p.sol.workers;
    // Halve the housing: rents and slums should appear, and owners should gain the rent.
    p.housing = urbanPop(p) * 0.6;
    tickSociety(g);
    const rent = p.rentExcess, slum = p.slum;
    for (let i = 0; i < 2; i++) { tick(g); g.pending.length = 0; }
    const paid = p.rentIn > 0;
    // Builders respond over time.
    const h0 = p.housing; for (let i = 0; i < 24; i++) { tick(g); g.pending.length = 0; }
    const built = p.housing > h0;
    // The demographic transition: a rich, literate province has fewer births.
    const fx = (sol, lit) => ({ sol: Object.fromEntries(POP_KEYS.map(k => [k, sol])), pops: Object.fromEntries(POP_KEYS.map(k => [k, k === 'peasants' ? 1 : 0])), pop: 1, lit }); const poor = fx(20, 0.1), rich = fx(80, 0.9);
    const bPoor = naturalGrowth(poor, 1).birth, bRich = naturalGrowth(rich, 1).birth;
    const h = deserializeGame(serializeGame(g));
    return { rent, slum, paid, built, transition: bRich < bPoor * 0.7, kept: Math.abs(h.world.provinces[p.id].housing - p.housing) < 1e-4 * p.housing + 1, cities: (c.cities || []).length > 0 || true, bad: __sane(g) }; })()`);
  assert(r.rent > 0.03 && r.slum > 0.2, 'a housing shortage should raise rents and create slums');
  assert(r.paid, 'rents should flow to owners');
  assert(r.built, 'builders should add housing');
  assert(r.transition, 'development should lower births');
  assert(r.kept, 'housing lost on save/load');
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('aging dilutes relief, inequality is measured, minorities organize', () => {
  const r = run(`(() => { const g = createGame('age1', { size: 'small', countries: 6 }); setPlayer(g, 0); const c = g.countries[0];
    for (let i = 0; i < 13; i++) { tick(g); g.pending.length = 0; }
    const gini = c.gini > 0.05 && c.gini < 0.95;
    c.laws.pensions = 'state'; c.policy.welfare = 10;
    c.elderly = 0.06; tick(g); g.pending.length = 0; const reliefYoung = c.econ.welfarePC.workers - c.econ.welfarePC.clerks;
    c.elderly = 0.2; tick(g); g.pending.length = 0; const reliefOld = c.econ.welfarePC.workers - c.econ.welfarePC.clerks;
    // An excluded, aggrieved minority builds a movement.
    c.laws.citizenship = 'persecution';
    for (const p of g.world.provinces) if (p.owner === 0) p.cult = { [c.culture]: 0.5, [g.countries[1].culture]: 0.5 };
    for (let i = 0; i < 36; i++) { tick(g); g.pending.length = 0; }
    return { gini, diluted: reliefOld < reliefYoung, league: c.movements.minority.support > 3, bad: __sane(g) }; })()`);
  assert(r.gini, 'inequality not measured');
  assert(r.diluted, 'an aging society should leave less welfare for poor relief');
  assert(r.league, 'a persecuted minority should organize');
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('healthcare: a funded health service lowers deaths and pays doctors', () => {
  const r = run(`(() => { const g = createGame('health1', { size: 'small', countries: 6 }); setPlayer(g, 0); const c = g.countries[0];
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const p = g.world.provinces.find(x => x.owner === 0);
    // The health budget buys the doctors' work from the practices (14m step 2): deaths read the care given. Read
    // for the peasants, who can pay for little care themselves (the better-off lose some of their own doctors'
    // time to the state's orders while the practices are short).
    const run = (h, n) => { for (let i = 0; i < n; i++) { c.policy.health = h; tick(g); g.pending.length = 0; } return { d: naturalGrowth(p, 1, c, null, 'peasants').death, q: c.econ.govQ.medicine }; };
    const A = run(0, 3), B = run(6, 6);
    return { fewer: B.d < A.d, paid: B.q > A.q && A.q === 0, inBudget: SPEND_KEYS.includes('health') && projectBudget(c).spendPct > 0 }; })()`);
  assert(r.fewer, 'healthcare should lower deaths');
  assert(r.paid, "healthcare should buy the doctors' work from the practices");
  assert(r.inBudget, 'healthcare should be in the budget');
});

test('ideas spread after a revolution; kin unite; universities speed research', () => {
  const r = run(`(() => { const g = createGame('ideas1', { size: 'small', countries: 8 }); setPlayer(g, 0); const c = g.countries[0];
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const n = getNeighbors(g, 0)[0], t = g.countries[n];
    const before = c.currents.socialism;
    changeGovernment(g, t, 'communist', 'revolution');
    for (let i = 0; i < 12; i++) { tick(g); g.pending.length = 0; }
    const spread = c.currents.socialism > before + 0.02 && ideaBoost(c, 'labor') > 1;
    // Kinship and unification.
    ensureFamilies(g);
    const kin = g.countries.find(x => x.alive && x.id !== 0 && getNeighbors(g, 0).includes(x.id));
    g.cultures[kin.culture].family = g.cultures[c.culture].family;
    const alive0 = kin.alive; unite(g, c, kin);
    const united = alive0 && !kin.alive;
    // Universities.
    const r0 = researchRate(c); c.uni = 0.2; const r1 = researchRate(c);
    const h = deserializeGame(serializeGame(g));
    return { spread, united, research: r1 > r0, kept: !!h.families && h.countries[0].currents && h.countries[0].currents.socialism >= 0, bad: __sane(g) }; })()`);
  assert(r.spread, 'a revolution next door should spread its idea');
  assert(r.united, 'kin nations should be able to unite');
  assert(r.research, 'graduates should speed research');
  assert(r.kept, 'ideas and families lost on save/load');
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('minorities interest group, secondary schools, and coup/revolution warning meters', () => {
  const r = run(`(() => { const g = createGame('m3end', { size: 'small', countries: 6 }); setPlayer(g, 0); const c = g.countries[0];
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const ig = FACTION_KEYS.includes('minorities') && c.factions.minorities >= 0 && c.igLeaders.minorities && interestClout(c).minorities >= 0;
    const secOk = c.sec > 0 && c.sec < 1;
    const lawHurts = lawPreference(c, 'citizenship', 'persecution', 'minorities') < 0;
    const before = (UI_free => coupRisk(g, c).value)();
    c.generals[0].loyalty = 5; c.generals[0].ambition = 90; c.factions.military = 25; c.stability = 25;
    const after = coupRisk(g, c).value;
    c.unrest = 60; const rev = revolutionRisk(g, c).value;
    return { ig, secOk, lawHurts, coup: after > before && after >= 60, rev: rev >= 60, bad: __sane(g) }; })()`);
  assert(r.ig, 'minorities interest group missing');
  assert(r.secOk, 'secondary schooling not tracked');
  assert(r.lawHurts, 'persecution should anger the minorities group');
  assert(r.coup, 'coup risk should build with a disloyal, ambitious general');
  assert(r.rev, 'revolution risk should build with unrest and low stability');
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('notable figures come from the pops, publish works, and inventors speed research', () => {
  const r = run(`(() => {
    const g = createGame('figs', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 36; i++) { tick(g); g.pending.length = 0; }
    const all = g.countries.filter(c => c.alive).flatMap(c => c.figures || []);
    const kinds = new Set(all.map(f => f.kind));
    // A writer in a defeated nation writes about the defeat; the book moves the fascist current.
    const c = g.countries[1]; c.revanchism = 0.6; c.warExhaustion = 0;
    const w = makeFigure(g, c, 'writer'); w.ideo = { econ: 0.4, auth: 0.8 }; w.renown = 60; c.figures.push(w);
    const shock0 = c.ideaShock.fascism || 0;
    // Sixty books, so the count does not hang on a few draws (the nation's slump or claims also earn their themes a share).
    let grievance = 0; const themes = {};
    for (let i = 0; i < 60; i++) { publish(g, c, w); const t = w.works[w.works.length - 1].theme; themes[t] = (themes[t] || 0) + 1; if (t === 'grievance') grievance++; }
    const topTheme = Object.keys(themes).sort((a, b) => themes[b] - themes[a])[0];
    // An inventor in the field being researched adds research points.
    const P = g.countries[0]; ensureResearch(P); P.research.current = TECH_KEYS.find(id => techAvailable(P, id));
    P.figures = P.figures.filter(f => f.kind !== 'inventor');
    const r0 = researchRate(P);
    const inv = makeFigure(g, P, 'inventor'); inv.field = TECHS[P.research.current].cat; inv.renown = 80; P.figures.push(inv);
    const r1 = researchRate(P);
    // Patronage and bans (with a licensed press).
    P.pc = 100; P.laws.press = 'licensed';
    const wr = makeFigure(g, P, 'writer'); P.figures.push(wr);
    const pat = figureAction(g, wr.id, 'patronize'); const ban = figureAction(g, wr.id, 'ban');
    // Generals gain renown in battle.
    const gen = bestGeneral(P); const before = gen.renown || 0, wonBefore = gen.won || 0; for (let i = 0; i < 20; i++) battleFought(g, P.id, 1, true);
    return { n: all.length, kinds: kinds.size, grievance, topTheme, shock: (c.ideaShock.fascism || 0) - shock0, r0, r1, pat: pat.ok, ban: ban.ok, banned: !!wr.banned, genGain: (gen.renown || 0) - before, won: (gen.won || 0) - wonBefore,
      named: all.every(f => f.name && f.renown >= 0 && f.renown <= 100), hall: (g.hall || []).length >= 0, top: figuresOfTheAge(g, 5).length };
  })()`);
  assert(r.n > 0 && r.kinds >= 2, `figures: ${r.n} of ${r.kinds} kinds`);
  assert(r.named, 'figures need names and bounded renown');
  assert(r.grievance >= 24 && r.topTheme === 'grievance', `a nationalist writer in a defeated nation should write grievance books above all (${r.grievance}/60, most: ${r.topTheme})`);
  assert(r.shock > 0.01, 'grievance literature should feed the fascist current');
  assert(r.r1 > r.r0 * 1.1, `a famous inventor should speed research (${r.r0.toFixed(2)} -> ${r.r1.toFixed(2)})`);
  assert(r.pat && r.ban && r.banned, 'patronage and bans should work under a licensed press');
  assert(r.genGain > 5 && r.won === 20, 'generals gain renown from battles');
  assert(r.top > 0, 'figures of the age');
});

test('a lost war leaves a wound: revanchism, the stab-in-the-back myth, a demagogue and an enabling act', () => {
  const r = run(`(() => {
    const g = createGame('wound', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const L = g.countries.find(c => c.id !== 0 && c.alive && getNeighbors(g, c.id).some(n => n !== 0));
    const W = g.countries[getNeighbors(g, L.id).find(n => n !== 0)];
    if (L.gov !== 'democracy') changeGovernment(g, L, 'democracy', 'reform', { keepLeader: true });
    const war = declareWar(g, W.id, L.id);
    const prov0 = L.provinceCount;
    applyPeaceTerms(g, W.id, L.id, { provinces: 2, reparations: true });
    endWar(g, war, 'peace');
    // The provinces lost at the peace (counted now: the next two years may move the border again on this world's path).
    const lostAtPeace = prov0 - L.provinceCount;
    const wound = L.wound, myth0 = wound ? wound.myth : 0, intact0 = wound && wound.armyIntact;
    const scheduled = (g.scheduled || []).some(e => e.id === 'stabInBack' && e.cid === L.id);
    const mil0 = L.factions.military;
    for (let i = 0; i < 24; i++) { tick(g); g.pending.length = 0; }
    const rev = L.revanchism, parts = L._why && L._why.revanchism ? L._why.revanchism.parts.map(p => p[0]) : [];
    // Force the conditions for a demagogue and wait for one to rise.
    if (GOVS[L.gov].party !== 'multi') changeGovernment(g, L, 'democracy', 'reform', { keepLeader: true });
    L.revanchism = Math.max(L.revanchism, 0.5); L.movements.nationalist.support = 12;
    // The story starts with the nationalists in opposition: if they already govern, another party takes over first.
    if (L.rulingParty === 'nat') { const other = L.parties.find(p => p.id !== 'nat'); if (other) setRulingParty(g, L, other.id); }
    let dem = null; for (let i = 0; i < 400 && !dem; i++) { tickDemagogue(g, L); dem = demagogueOf(L); }
    const nat = L.parties.find(p => p.id === 'nat');
    // A demagogue who rose while the nationalists governed leads the movement, not the party: put them at its head.
    if (dem && nat && nat.leader !== dem && L.leader !== dem) { nat.leader = dem; dem.party = 'nat'; }
    // The demagogue's party takes power, and asks for rule by decree.
    let fascist = false;
    if (dem && nat) {
      if (L.rulingParty !== 'nat') setRulingParty(g, L, 'nat'); // it may already have won on its own, under the demagogue
      const isDem = !!L.leader.demagogue;
      tickDemagogue(g, L);
      const ev = eventById('enablingAct');
      const ok = ev.cond(g, L, {});
      resolveEventFor(g, L, ev, 0, {});
      // The vote starts a bid by force carried by parliament's vote and the militias (regimebid.js, step 2).
      fascist = isDem && ok && !!L.regimeBid && L.regimeBid.to === 'fascist' && !!L.regimeBid.carried && L.regimeBid.kind === 'force' && L.regimeBid.need === 2;
    }
    // The myth as a crisis for the AI: every option resolves.
    const ev2 = eventById('stabInBack'); const errs = [];
    for (let i = 0; i < ev2.options.length; i++) { try { resolveEventFor(g, L, ev2, i, {}); } catch (e) { errs.push(e.message); } }
    return { lost: lostAtPeace, wound: !!wound, myth: myth0, intact: intact0, scheduled, rev, parts, dem: !!dem, nat: !!(nat && nat.id), fascist, errs, mythArmy: mythOnArmy(Object.assign({}, L, { gov: 'democracy', wound: { myth: 0.5 } })) };
  })()`);
  assert(r.lost === 2 && r.wound, 'the loser should remember the defeat');
  assert(r.intact && r.myth > 0.3 && r.scheduled, `an undefeated army and a civilian peace should seed the myth (myth ${r.myth})`);
  assert(r.rev > 0.05, `revanchism should build after losing land and paying reparations (${r.rev})`);
  assert(r.parts.includes('Our lost provinces') && r.parts.includes('Reparations we pay'), 'revanchism has a breakdown');
  assert(r.dem && r.nat, 'a demagogue should rise and lead a nationalist party');
  assert(r.fascist, 'a demagogue in power can start ending the republic with an enabling act');
  assert(r.errs.length === 0, r.errs.join('; '));
  assert(r.mythArmy < 0, 'the myth turns the army against a civilian government');
});

test('wars draw nations in and become world wars that end at a peace conference', () => {
  const r = run(`(() => {
    const g = createGame('ww', { size: 'small', countries: 12 });
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const gp = greatPowers(g);
    const A = g.countries[gp[0]];
    const B = g.countries[getNeighbors(g, A.id)[0] ?? gp[1]];
    for (const x of g.countries) { x.allies = []; }
    g.blocs = [];
    const war = declareWar(g, A.id, B.id);
    // Draw in other nations: great powers on both sides.
    const inWar = id => war.a.includes(id) || war.b.includes(id);
    for (const id of gp) if (!inWar(id)) { const na = war.a.filter(x => gp.includes(x)).length, nb = war.b.filter(x => gp.includes(x)).length; joinWar(g, war, id, na <= nb ? 'a' : 'b'); }
    for (const x of g.countries.filter(x => x.alive && !inWar(x.id)).slice(0, 3)) joinWar(g, war, x.id, 'b');
    // An ally of a losing side wants in.
    const outsider = g.countries.find(x => x.alive && !inWar(x.id));
    let wish = null;
    if (outsider) { outsider.allies.push(war.b[0]); g.countries[war.b[0]].allies.push(outsider.id); wish = entryWish(g, war, outsider, 'b'); }
    war.start -= 6; // a world war has to last a few months
    tickWorldWars(g);
    const isWorld = !!war.world, name = war.name;
    // Side b wins: it occupies most of side a's land.
    for (const p of g.world.provinces) if (war.a.includes(p.owner) && p.id !== g.countries[p.owner].capital && g.rng.chance(0.7)) p.occ = war.b[0];
    const losers = war.a.slice();
    endWar(g, war, 'peace');
    const rec = (g.worldWars || [])[0] || {};
    const treaties = losers.filter(id => g.countries[id].alive && g.countries[id].treaty).length;
    const wounded = losers.filter(id => g.countries[id].alive && g.countries[id].wound && g.countries[id].wound.since === g.month).length;
    const reps = (g.reparations || []).filter(x => losers.includes(x.from)).length;
    // Disarmament holds for AI nations that don't dare break it.
    const L = g.countries[losers.find(id => g.countries[id].alive && g.countries[id].treaty)];
    let capped = null;
    if (L) { L.revanchism = 0; L.policy.military = 8; tickTreaty(g, L); capped = L.policy.military; }
    const s = serializeGame(g), h = deserializeGame(s);
    return { isWorld, name, wish: wish && wish.w > 0, ended: rec.end === g.month, outcome: rec.outcome, treaty: rec.treaty, treaties, wounded, reps, capped, cap: L && L.treaty.milCap, saved: (h.worldWars || []).length === (g.worldWars || []).length && h.worldWarCount === g.worldWarCount, gone: !g.wars.includes(war) };
  })()`);
  assert(r.isWorld && r.name === 'Great War', `a war of great powers on both sides should become the Great War (${r.name})`);
  assert(r.wish, 'an ally of the losing side should want to enter the war');
  assert(r.ended && r.outcome === 'b' && /^Treaty of /.test(r.treaty || ''), `the peace conference should record the victors (${r.outcome}, ${r.treaty})`);
  assert(r.wounded >= 1, 'the losers should carry the wound');
  assert(r.treaties >= 1 && r.reps >= 1, `great powers that lose are disarmed and pay reparations (${r.treaties} treaties, ${r.reps} reparations)`);
  assert(r.capped === null || r.capped === r.cap, 'an AI that does not dare break the treaty stays under its limit');
  assert(r.saved && r.gone, 'world wars survive a save');
});

test('closed loop, phase 2: state bonds sold abroad are paid for in foreign currency, through the state\'s own account', () => {
  const r = run(`(() => {
    const g = createGame('bondfx', { size: 'small', countries: 10 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[1], l = g.countries[2]; ensureDebt(c);
    const alive = g.countries.filter(o => o.alive);
    const net = () => alive.reduce((s, o) => s + nationFx(o), 0);
    // (What the lender lends beyond its nation's reserves is new money of its own: counted as such, not drift.)
    const n0 = net(), w0 = g.worldMoneyAdded || 0, c0 = c.econ.stateFx || 0, l0 = l.econ.reserves, p0 = c.econ.reserves;
    borrowFrom(g, c, 'foreign', 2, l.id);
    // The lender's foreign currency goes into the state's own account, not the importers' pool.
    const lent = c.econ.stateFx > c0 && l.econ.reserves <= l0 && c.econ.reserves === p0;
    const s1 = c.econ.stateFx, l1 = l.econ.reserves, p1 = c.econ.reserves;
    payInterest(g, c, debtTotal(c.debt) * 0.01);
    // Coupons come out of the state's own account while it has enough.
    const paid = c.econ.stateFx < s1 && l.econ.reserves > l1 && c.econ.reserves === p1;
    const drift = Math.abs(net() - n0 - ((g.worldMoneyAdded || 0) - w0));
    // With its account empty, the treasury buys foreign currency at home, as far as the nation has it ...
    c.econ.stateFx = 0; c.econ.reserves = 0.001; const a0 = c.debt.fxArrears || 0;
    payInterest(g, c, debtTotal(c.debt) * 0.05);
    const bought = c.econ.reserves === 0;
    // ... what it cannot find, holders who still trust it lend it (added to what it owes them) ...
    const rolled = (c.debt.fxRolled || 0) > 0 && (c.debt.fxArrears || 0) === a0;
    // ... and once trust is gone it is the state's own arrears; the private side pays nothing for it.
    c.econ.stateFx = 0; c.econ.reserves = 0; c.debt.trust = 0.2;
    payInterest(g, c, debtTotal(c.debt) * 0.05);
    const arrears = (c.debt.fxArrears || 0) > a0;
    return { lent, paid, bought, rolled, arrears, drift };
  })()`);
  assert(r.lent, 'a foreign bond purchase should move foreign currency from the lender to the state\'s own account');
  assert(r.paid, 'coupons to foreign holders should be paid out of the state\'s own foreign currency');
  assert(r.bought, 'a state short of foreign currency should buy what the nation has');
  assert(r.rolled, 'holders who still trust the state should lend it the coupon it cannot find foreign currency for');
  assert(r.arrears, 'once trust is gone, what the state cannot pay abroad should be its own arrears');
  assert(r.drift < 1e-9, `bond flows should move foreign currency, not create it (${r.drift})`);
});

test('private debts abroad are the borrowers\' own: the treasury does not pay them where owners borrowed', () => {
  const r = run(`(() => {
    const g = createGame('privfx', { size: 'small', countries: 10 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const alive = g.countries.filter(c => c.alive && c.econ);
    const A = alive.find(c => ownersAllowed(c)), L = alive.find(c => c !== A);
    A.extDebt = { [L.id]: A.gdp * 0.2 }; A.econ.reserves = A.gdp * 0.1; A.econ.investPool = 0; A.econ.statePool = 0; A.econ.treasuryAbroad = 0;
    const r0 = A.econ.reserves;
    tickPayments(g);
    return { charged: A.econ.treasuryAbroad || 0, unpaid: A.econ.interestUnpaid || 0, kept: A.econ.reserves >= r0 - 1e-9 };
  })()`);
  assert(r.charged === 0, `the treasury should not pay private borrowers' interest abroad (${r.charged})`);
  assert(r.unpaid > 0, 'borrowers with no money at home should leave their interest unpaid');
});

test('closed loop, phase 2: imports are paid for, capital is lent abroad, the broke cut imports', () => {
  const r = run(`(() => {
    const g = createGame('pay', { size: 'small', countries: 10 }); setPlayer(g, 0);
    for (let i = 0; i < 24; i++) { tick(g); g.pending.length = 0; }
    const alive = g.countries.filter(c => c.alive);
    const net = () => alive.reduce((s, c) => s + nationFx(c), 0);
    const gross = alive.reduce((s, c) => s + Math.abs(c.econ.tradeBalance), 0);
    // Reserves only move between nations (besides the new world money that keeps pace with world output): world
    // trade balances, loans and interest are someone's payment.
    const r0 = net(), m0 = g.worldMoneyAdded || 0; tickPayments(g); const drift = Math.abs(net() - r0 - alive.reduce((s, c) => s + c.econ.tradeBalance, 0) - ((g.worldMoneyAdded || 0) - m0));
    const tradeNet = Math.abs(alive.reduce((s, c) => s + c.econ.tradeBalance, 0));
    const debts = alive.reduce((s, c) => s + extDebtOf(c), 0), assets = alive.reduce((s, c) => s + extAssetsOf(g, c), 0);
    // A nation with no reserves and no credit has to cut its imports.
    const c = alive[1]; c.econ.reserves = -c.gdp * 0.3; c.debt = c.debt || {}; c.debt.crisis = 6;
    for (let i = 0; i < 4; i++) { tick(g); g.pending.length = 0; c.debt.crisis = 6; }
    return { drift, tradeNet, gross, debts, assets, squeeze: c.econ.importSqueeze, sane: __sane(g) };
  })()`);
  assert(r.tradeNet < r.gross * 0.05 + 1e-6, `world trade should balance (net ${r.tradeNet}, gross ${r.gross})`);
  assert(r.drift < 1e-6, `loans and interest should move reserves, not create them (${r.drift})`);
  assert(Math.abs(r.debts - r.assets) < 1e-6, 'every foreign debt is someone\'s asset');
  assert(r.squeeze > 0.2, `a nation out of reserves and credit should cut its imports (${r.squeeze})`);
  assert(r.sane.length === 0, r.sane.join('; '));
});

test('closed loop, phase 2: a strong currency never imports past the shortfall; defaulters and the dead lose their credit', () => {
  const r = run(`(() => {
    const g = createGame('pay2', { size: 'small', countries: 10 }); setPlayer(g, 0);
    for (let i = 0; i < 12; i++) { tick(g); g.pending.length = 0; }
    const alive = g.countries.filter(c => c.alive);
    // An open nation (many partners, no tariffs) with the strongest currency buys more abroad,
    // but never more of a good than it lacks at home.
    let over = 0;
    for (const c of alive) {
      c.econ.fx = PAY.FX_MAX; c.trade = alive.filter(o => o.id !== c.id).map(o => o.id);
      tickEconomy(g, false);
      for (const k of GOOD_KEYS) { const E = c.econ, gap = Math.max(0, E.D[k] - E.S[k]); if (E.imports[k] > gap * 1.0001 + 1e-6) over++; }
    }
    // A nation that defaults abroad gets no new loans for five years.
    const d = alive[1], L = alive[2];
    d.extDebt = { [L.id]: d.gdp * 1.5 }; d.econ.reserves = -d.gdp * 0.05;
    tickPayments(g);
    const defaulted = d.extDefaulted === g.month, once = d.extDefaulted;
    // Even with room to borrow again and reserves drained, no one lends, and it does not default twice.
    d.extDebt = { [L.id]: d.gdp * 0.05 }; d.econ.reserves = -d.gdp * 0.05; d.debt = d.debt || {}; d.debt.crisis = 0;
    g.month += 1; tickPayments(g);
    d.extDebt = { [L.id]: d.gdp * 1.5 }; tickPayments(g);
    const lockedOut = d.econ.borrowed === 0 && d.extDefaulted === once;
    // A borrower that ceases to exist takes its debts with it.
    const b = alive[3]; b.extDebt = { [L.id]: 1 }; b.alive = false;
    tickPayments(g);
    const gone = b.extDebt === null && !foreignPositions(g, L).owed.some(([n]) => n === b.name);
    b.alive = true;
    return { over, defaulted, lockedOut, gone, sane: __sane(g) };
  })()`);
  assert(r.over === 0, `${r.over} goods imported beyond the shortfall at a strong currency`);
  assert(r.defaulted && r.lockedOut, 'a nation that defaults abroad should get no new foreign loans, and should not default again at once');
  assert(r.gone, 'debts of a nation that no longer exists should be written off');
  assert(r.sane.length === 0, r.sane.join('; '));
});

test('closed loop, phase 2, layer 2: a gold parity holds, is attacked when reserves run out, and can be left', () => {
  const r = run(`(() => {
    const g = createGame('peg', { size: 'small', countries: 10 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const alive = g.countries.filter(c => c.alive);
    const c = g.countries[0];
    c.reform = null; c.laws.monetary = 'gold'; c.econ.parity = null; c.econ.leftGold = null; c.econ.reserves = c.gdp * 0.05;
    tick(g); g.pending.length = 0;
    const parity = c.econ.parity, nomHeld = c.econ.fxNom === parity;
    // Gold leaves with a deficit: the money supply follows it down.
    c.econ.res0 = c.econ.reserves + c.gdp * 0.01; c.econ.reserves = c.econ.res0 - c.gdp * 0.01;
    tickCurrency(g, c, 0, 1);
    const goldOut = c.econ.goldFlow < 0;
    // Reserves nearly gone and most imports unpaid for: speculators attack, capital flees to a haven with what
    // foreign currency is left, and nothing is created or lost.
    c.econ.reserves = c.gdp * 0.005; c.econ.importSqueeze = 0.7; c.econ.sqAvg = 0.7; c.econ.investPool = Math.max(c.econ.investPool, 1e9);
    const before = alive.reduce((s, o) => s + o.econ.reserves, 0), poolBefore = alive.reduce((s, o) => s + o.econ.investPool, 0);
    c.econ.res0 = c.econ.reserves;
    tickCurrency(g, c, -0.12, 1);
    const attacked = !!c.econ.attack, fled = c.econ.attack && c.econ.attack.flight > 0;
    const moved = Math.abs(alive.reduce((s, o) => s + o.econ.reserves, 0) - before) < 1e-9 && Math.abs(alive.reduce((s, o) => s + o.econ.investPool, 0) - poolBefore) < 1;
    // Defending costs a premium on the interest rate.
    tickMoney(g, c); const premium = c.econ.rate >= PAY.DEFEND_PREMIUM;
    // Leaving gold: the law changes, the currency floats and falls fast.
    const fx0 = c.econ.fx, res = playerLeaveGold(g);
    for (let i = 0; i < 3; i++) tickCurrency(g, c, -0.12, 1);
    const floated = res.ok && c.laws.monetary !== 'gold' && !c.econ.attack && c.econ.fx < fx0 - 0.05;
    // Going straight back on gold is refused.
    c.reform = null; const back = proposeLaw(g, c, 'monetary', 'gold', true);
    return { parity, nomHeld, goldOut, attacked, fled, moved, premium, floated, refused: !back.ok, sane: __sane(g) };
  })()`);
  assert(r.nomHeld, 'a gold currency is held at its parity');
  assert(r.goldOut, 'a deficit on gold should shrink the money supply');
  assert(r.attacked && r.fled, 'speculators should attack a parity with no reserves, and capital should flee');
  assert(r.moved, 'capital flight should move reserves and capital, not create them');
  assert(r.premium, 'defending a parity should raise interest rates');
  assert(r.floated, 'leaving gold should float the currency and let it fall');
  assert(r.refused, 'a nation that just left gold cannot go straight back');
  assert(r.sane.length === 0, r.sane.join('; '));
});

test('closed loop, phase 2: review fixes (gold rules hold, crises end, bills survive, the reborn start afresh)', () => {
  const r = run(`(() => {
    const g = createGame('payfix', { size: 'small', countries: 10 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[1];
    // Leaving gold keeps a bill on anything else that is going through parliament.
    c.laws.monetary = 'gold'; c.econ.attack = { since: g.month, flight: 0, low: 0 };
    c.reform = { cat: 'press', opt: 'free', progress: 40, months: 2, support: 0.6 };
    leaveGold(g, c);
    const billKept = !!c.reform && c.reform.cat === 'press';
    // A currency crisis from the floating days runs out after going on gold.
    c.reform = null; c.econ.leftGold = null; c.laws.monetary = 'gold'; c.econ.parity = null; c.econ.fxCrisis = 6;
    for (let i = 0; i < 8; i++) tickCurrency(g, c, 0, 1);
    const crisisOver = !(c.econ.fxCrisis > 0);
    // A new regime that wants gold cannot impose it without the reserves to back it.
    c.laws.monetary = 'centralBank'; c.econ.leftGold = g.month; c.econ.reserves = -c.gdp * 0.3;
    changeGovernment(g, c, 'absMonarchy', 'revolution');
    const keptMoney = c.laws.monetary === 'centralBank';
    // A gold bill that passes once the reserves are gone lapses.
    c.reform = { cat: 'monetary', opt: 'gold', progress: 99, months: 6, support: 0.9 };
    tickLaws(g, c);
    const lapsed = c.laws.monetary !== 'gold' && !c.reform;
    // A nation brought back to life does not inherit its old payments troubles.
    const d = g.countries[2];
    d.econ.reserves = -d.gdp; d.econ.importSqueeze = 0.6; d.econ.fx = 0.3; d.econ.payCrisis = 1; d.econ.attack = { since: 0, flight: 0, low: 0 }; d.econ.fxCrisis = 6;
    resetNation(g, d, d.gov, g.countries[0]);
    const fresh = d.econ.reserves == null && d.econ.importSqueeze === 0 && d.econ.fx === 1 && !d.econ.payCrisis && !d.econ.attack && !d.econ.fxCrisis;
    return { billKept, crisisOver, keptMoney, lapsed, fresh };
  })()`);
  assert(r.billKept, 'leaving gold should not cancel an unrelated bill');
  assert(r.crisisOver, 'a currency crisis should run out on gold too');
  assert(r.keptMoney, 'a new regime should not go on gold without the reserves');
  assert(r.lapsed, 'a gold bill should lapse if the reserves are gone when it passes');
  assert(r.fresh, 'a reborn nation should start its payments afresh');
});

test('closed loop, phase 2, layer 2: a floating currency that collapses stops foreign lending', () => {
  const r = run(`(() => {
    const g = createGame('fxc', { size: 'small', countries: 10 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[1];
    c.reform = null; c.laws.monetary = 'centralBank'; c.econ.leftGold = null; c.econ.fxCrisisAt = null;
    c.econ.fxHist = Array(12).fill(1.2); c.econ.fx = 0.7;
    tickCurrency(g, c, -0.2, 1);
    const crisis = c.econ.fxCrisis > 0;
    c.econ.reserves = -c.gdp * 0.05; c.debt = c.debt || {}; c.debt.crisis = 0; c.extDefaulted = null;
    tickPayments(g);
    return { crisis, borrowed: c.econ.borrowed };
  })()`);
  assert(r.crisis, 'a currency down by a fifth in a year should be in crisis');
  assert(r.borrowed === 0, 'no one lends to a currency in crisis');
});

test('closed loop, phase 2, layer 3: banks lend abroad at market rates, and a default abroad hits them', () => {
  const r = run(`(() => {
    const g = createGame('banks', { size: 'small', countries: 10 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const alive = g.countries.filter(c => c.alive);
    const L = alive[0], B = alive[1], C = alive[2];
    for (const o of alive) { o.econ.capitalOffer = 0; o.extDebt = null; o.econ.bankAbroad = 0; o.extDefaulted = null; o.econ.attack = null; o.econ.fxCrisis = 0; if (o.debt) o.debt.crisis = 0; }
    // A nation with reserves to spare and healthy banks; two short of reserves, one far riskier than the other.
    L.econ.reserves = L.gdp * 0.5; L.econ.bankCrisis = 0; L.econ.bankCap = L.econ.credit * CREDIT.CAP_TARGET;
    B.econ.reserves = -B.gdp * 0.01; C.econ.reserves = -C.gdp * 0.01; C.extDebt = { [alive[3].id]: C.gdp * 0.5 };
    const net0 = alive.reduce((s, o) => s + nationFx(o), 0) + alive.reduce((s, o) => s + o.econ.tradeBalance, 0);
    tickPayments(g);
    const drift = Math.abs(alive.reduce((s, o) => s + nationFx(o), 0) - net0);
    const lent = L.econ.bankAbroad > 0, owed = (B.extDebt || {})[L.id] > 0;
    // The riskier borrower pays more and borrows less, relative to what it needs.
    const rB = extRate(B, g), rC = extRate(C, g);
    // A default abroad costs the lending banks capital.
    const cap0 = L.econ.bankCap, ab0 = L.econ.bankAbroad;
    B.extDebt = { [L.id]: B.gdp * 2 }; L.econ.bankAbroad = B.gdp * 2;
    foreignDefault(g, B);
    const hit = L.econ.bankCap < cap0 && L.econ.bankAbroad < B.gdp * 2;
    // Repayment returns the banks' share to the banks.
    const ab1 = L.econ.bankAbroad; repayTo(g, B, L.id, B.extDebt[L.id] * 0.1);
    const repaid = L.econ.bankAbroad < ab1;
    const debts = alive.reduce((s, o) => s + extDebtOf(o), 0), assets = alive.reduce((s, o) => s + extAssetsOf(g, o), 0);
    return { drift, lent, owed, rB, rC, hit, repaid, balanced: Math.abs(debts - assets) < 1e-6, sane: __sane(g) };
  })()`);
  assert(r.lent && r.owed, 'banks with reserves to spare should lend them to nations short of them');
  assert(r.drift < 1e-6, `bank lending should move reserves, not create them (${r.drift})`);
  assert(r.rC > r.rB, 'a more indebted borrower should pay a higher market rate');
  assert(r.hit, 'a foreign default should cost the lending banks capital');
  assert(r.repaid, 'repayments should go back to the lending banks');
  assert(r.balanced, "every foreign debt is still someone's asset");
  assert(r.sane.length === 0, r.sane.join('; '));
});

test('no import without payment: a nation buys abroad only what its reserves and exports cover, and never runs up arrears', () => {
  const r = run(`(() => {
    const g = createGame('paycap', { size: 'small', countries: 10 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const alive = g.countries.filter(c => c.alive);
    const A = alive[1], L = alive[2];
    for (const o of alive) { o.econ.capitalOffer = 0; o.extDebt = null; o.econ.bankCrisis = 1; o.extDefaulted = null; o.econ.attack = null; o.econ.fxCrisis = 0; if (o.debt) o.debt.crisis = 0; }
    // A nation with no reserves that wants far more abroad than it earns.
    A.econ.reserves = 0; A.extDebt = { [L.id]: A.gdp * 0.1 }; A.econ.tradeBalance = 0; A.econ.importWant = A.gdp * 0.5;
    tickPayments(g);
    const E = A.econ, sq = E.importSqueeze;
    const cap = { sq, short: E.fxShort, want: E.importWant, pos: reservePosition(A), res: E.reserves };
    // Over ten years no nation runs up arrears: what cannot be paid for is not bought. (Reserves can dip below zero
    // only by the state's own payments abroad, its bonds and reparations, which are the state's to answer for.)
    let worst = 0, squeezed = 0, months = 0;
    for (let m = 0; m < 120; m++) {
      tick(g); g.pending.length = 0;
      for (const c of g.countries) if (c.alive) {
        worst = Math.min(worst, c.econ.reserves / Math.max(0.01, c.gdp));
        if (c.econ.importSqueeze > 0) squeezed++;
        months++;
      }
    }
    return { cap, worst, squeezed, months, sane: __sane(g) };
  })()`);
  const c = r.cap;
  assert(c.sq > 0.5 && c.sq <= 1, `a nation without foreign currency should buy only what it can pay for (${c.sq})`);
  assert(Math.abs(c.short - c.want * c.sq) < 1e-9 * Math.max(1, c.want), 'the imports it cannot pay for should be counted');
  assert(c.pos < c.res, 'the unpaid demand should weigh on its currency like a shortage of reserves');
  assert(r.worst > -0.06, `no nation should run up arrears (worst reserves ${(r.worst * 100).toFixed(1)}% of output; they used to reach 30-90%)`);
  assert(r.sane.length === 0, r.sane.join(', '));
});

test('trade credit is real money: suppliers lend out of their savings and reserves, are repaid with interest, and lose on default', () => {
  const r = run(`(() => {
    const g = createGame('tcredit', { size: 'small', countries: 10 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const alive = g.countries.filter(c => c.alive && c.econ);
    const A = alive.find(c => ownersAllowed(c) && c.id !== 0), L = alive.find(c => ownersAllowed(c) && c !== A && c.id !== 0);
    for (const o of alive) { o.tradeCredit = null; o.econ.tcPlan = null; o.econ.tcBank = 0; o.econ.tcLost = 0; o.econ.tcDefaulted = null; o.econ.tcUnpaidSince = null; }
    const LE = L.econ, AE = A.econ;
    LE.reserves = L.gdp * 0.5; LE.investPool = L.gdp * 1e6; LE.bankCap = Math.max(LE.bankCap || 0, L.gdp * 1e6);
    AE.reserves = 0; AE.investPool = 0; AE.statePool = 0;
    // 1. Suppliers lend what they granted, as far as the imports needed it: half carried by their banks, half by the
    // exporters' own savings. Foreign currency moves from the lender to the buyer; nothing is created.
    const x = A.gdp * 0.01;
    AE.tcPlan = { [L.id]: x }; AE.tcBankShare = { [L.id]: 0.5 }; AE.tcOwn = 0; AE.tcRate = 0.08;
    const fx0 = AE.reserves + LE.reserves, lr0 = LE.reserves, lp0 = LE.investPool;
    drawTradeCredit(g, A, monthlyOf(0) + x / TIME.STEP_MONTHS * 4);
    const t = A.tradeCredit && A.tradeCredit[L.id];
    const lent = !!t && Math.abs(t.owed - x) < 1e-12 && Math.abs(t.bank - x * 0.5) < 1e-12 && t.rate === 0.08;
    const left = Math.abs(lr0 - LE.reserves - x) < 1e-12 && Math.abs((lp0 - LE.investPool) / 1e6 - x * 0.5) < 1e-9 && Math.abs(LE.tcBank - x * 0.5) < 1e-12;
    const moved = Math.abs(AE.reserves + LE.reserves - fx0) < 1e-12;
    // A buyer that bought nothing on credit draws nothing.
    const B = alive.find(c => c !== A && c !== L);
    B.econ.tcPlan = { [L.id]: x }; B.econ.tcBankShare = { [L.id]: 0 }; B.econ.tcOwn = 1e9;
    drawTradeCredit(g, B, 0.001);
    const onlyNeeded = !B.tradeCredit && B.econ.tcDrawn === 0;
    // 2. It comes back with interest: out of the buyers' money at home and the nation's foreign currency, to the lender.
    AE.reserves = A.gdp; AE.investPool = A.gdp * 1e6;
    const tot0 = AE.reserves + LE.reserves, lr1 = LE.reserves, bank1 = LE.tcBank;
    let steps = 0;
    while (A.tradeCredit && steps < 2000) { serviceTradeCredit(g, A); steps++; }
    const back = LE.reserves - lr1;
    const repaid = !A.tradeCredit && back > x * 1.0001 && back < x * 1.2 && LE.tcBank < bank1 * 1e-6 + 1e-12;
    const kept = Math.abs(AE.reserves + LE.reserves - tot0) < 1e-9;
    // 3. A buyer that cannot pay defaults after half a year: the suppliers lose half, their banks their part of it,
    // and no supplier sells to its buyers on credit for a while. The state is untouched.
    AE.tcPlan = { [L.id]: x }; AE.tcBankShare = { [L.id]: 0.5 }; AE.tcOwn = 0; AE.tcRate = 0.08;
    drawTradeCredit(g, A, x * 4 / TIME.STEP_MONTHS);
    AE.reserves = 0; AE.investPool = 0; AE.statePool = 0; AE.treasuryAbroad = 0;
    const owed0 = tcOwedOf(A), cap0 = LE.bankCap, debt0 = debtTotal(A.debt);
    for (let m = 0; m <= TRADE_CREDIT.DEFAULT && AE.tcDefaulted == null; m++) { serviceTradeCredit(g, A); g.month += 1; }
    const defaulted = AE.tcDefaulted != null && Math.abs(LE.tcLost - owed0 * TRADE_CREDIT.LOSS) < 1e-12 && Math.abs(tcOwedOf(A) - owed0 * (1 - TRADE_CREDIT.LOSS)) < 1e-12;
    const banksHit = Math.abs((cap0 - LE.bankCap) / 1e6 - owed0 * 0.5 * TRADE_CREDIT.LOSS) < 1e-9;
    const stateUntouched = (AE.treasuryAbroad || 0) === 0 && debtTotal(A.debt) === debt0 && !(A.debt && A.debt.crisis > 0 && A.debt.crisisFrom === g.month);
    const own = {}, want = {};
    for (const o of alive) { own[o.id] = 0; want[o.id] = 0; }
    want[A.id] = A.gdp; AE.exportEarn = A.gdp * 0.05; LE.exportEarn = L.gdp * 0.05; AE.fxCrisis = 0; AE.unpaidSince = null; A.extDefaulted = null;
    planTradeCredit(g, alive, own, want);
    const cutOff = !AE.tcPlan;
    // 4. Once the memory of the default fades, a buyer short of foreign currency is offered credit, no more than its
    // export earnings can repay and no more than its suppliers offer, and none from a supplier at war with it.
    AE.tcDefaulted = g.month - TRADE_CREDIT.MEMORY - 1; A.tradeCredit = null;
    LE.reserves = L.gdp * 0.5; LE.investPool = L.gdp * 1e6;
    planTradeCredit(g, alive, own, want);
    const offered = tcPlanned(A), line = TRADE_CREDIT.LINE_MONTHS * AE.exportEarn;
    const planOk = offered > 0 && offered <= line + 1e-12 && AE.tcPlan[L.id] > 0 && AE.tcPlan[A.id] == null;
    g.wars.push({ id: 9999, a: [A.id], b: [L.id] });
    planTradeCredit(g, alive, own, want);
    const noEnemy = !(AE.tcPlan && AE.tcPlan[L.id] > 0);
    g.wars.pop();
    // 5. A buyer nation that is gone takes its credit with it: the suppliers lose it all.
    planTradeCredit(g, alive, own, want);
    drawTradeCredit(g, A, offered * 4 / TIME.STEP_MONTHS);
    const lostAll = () => alive.reduce((s, o) => s + (o.econ.tcLost || 0), 0);
    const owedA = tcOwedOf(A), lost0 = lostAll();
    A.alive = false; tickPayments(g); A.alive = true;
    const gone = A.tradeCredit === null && Math.abs(lostAll() - lost0 - owedA) < 1e-9 && owedA > 0;
    return { lent, left, moved, onlyNeeded, repaid, kept, defaulted, banksHit, stateUntouched, cutOff, planOk, noEnemy, gone };
  })()`);
  assert(r.lent, 'a draw should be recorded with its lender, its banks\' part and its rate');
  assert(r.left, 'what an exporter lends should leave its reserves and its owners\' savings, the rest carried by its banks');
  assert(r.moved, 'trade credit should move foreign currency, not create it');
  assert(r.onlyNeeded, 'buyers who could pay for their imports should not draw on credit');
  assert(r.repaid, 'trade credit should come back to the lender with interest, the banks\' part to the banks');
  assert(r.kept, 'repayments should move foreign currency, not create it');
  assert(r.defaulted, 'buyers who cannot pay should default after half a year, and the suppliers lose their share');
  assert(r.banksHit, 'a default should cost the lending banks their part of the loss');
  assert(r.stateUntouched, 'a default on trade credit is the buyers\' own, not the state\'s');
  assert(r.cutOff, 'no supplier should sell on credit to a nation whose buyers just defaulted');
  assert(r.planOk, 'credit offered should stay within what the buyer\'s exports can repay, from suppliers other than itself');
  assert(r.noEnemy, 'no supplier sells on credit to buyers in a nation it is at war with');
  assert(r.gone, 'a buyer nation that is gone should take its suppliers\' credit with it');
});

test('trade credit in a running world: imports bought on credit, no money from nowhere, and it survives a save', () => {
  const r = run(`(() => {
    const g = createGame('tcworld', { model: 'continents', countries: 14 }); setPlayer(g, 0);
    let drawnAny = 0, maxBad = 0;
    for (let i = 0; i < 96; i++) {
      tick(g); g.pending.length = 0;
      for (const c of g.countries) if (c.alive && c.econ) {
        drawnAny += c.econ.tcDrawn || 0;
        for (const k in c.tradeCredit || {}) { const t = c.tradeCredit[k]; if (!(t.owed > 0) || t.bank < -1e-12 || t.bank > t.owed * (1 + 1e-9) || !(t.rate >= 0)) maxBad++; }
      }
    }
    const alive = g.countries.filter(c => c.alive && c.econ);
    const owed = alive.reduce((s, c) => s + tcOwedOf(c), 0), lent = alive.reduce((s, c) => s + tcLentOf(g, c), 0);
    // One week of payments moves foreign currency between nations; only new world money is added.
    const net = () => alive.reduce((s, c) => s + nationFx(c), 0);
    const r0 = net(), m0 = g.worldMoneyAdded || 0;
    tickPayments(g);
    const drift = Math.abs(net() - r0 - alive.reduce((s, c) => s + c.econ.tradeBalance, 0) - ((g.worldMoneyAdded || 0) - m0));
    // Saves keep it; an older save without it loads and runs.
    const someone = alive.find(c => c.tradeCredit);
    const h = deserializeGame(serializeGame(g));
    const kept = !someone || Math.abs(tcOwedOf(h.countries[someone.id]) - tcOwedOf(someone)) < 1e-4 * Math.max(1e-6, tcOwedOf(someone));
    for (const c of h.countries) { delete c.tradeCredit; if (c.econ) for (const k of Object.keys(c.econ)) if (k.startsWith('tc')) delete c.econ[k]; }
    const old = deserializeGame(serializeGame(h));
    for (let i = 0; i < 6; i++) { tick(old); old.pending.length = 0; }
    return { drawnAny, maxBad, owed, lent, drift, kept, oldRuns: __sane(old).length === 0, sane: __sane(g) };
  })()`);
  assert(r.drawnAny > 0, 'somewhere in eight years, a buyer short of foreign currency should import on suppliers\' credit');
  assert(r.maxBad === 0, `every claim should have a positive amount, a bank part within it and a rate (${r.maxBad} bad)`);
  assert(Math.abs(r.owed - r.lent) < 1e-9 * Math.max(1, r.owed), "every trade credit owed is some supplier's claim");
  assert(r.drift < 1e-6, `trade credit should move foreign currency, not create it (${r.drift})`);
  assert(r.kept, 'a save should keep the trade credit owed');
  assert(r.oldRuns, 'a save from before trade credit should load and run');
  assert(r.sane.length === 0, r.sane.join('; '));
});

test('the world\'s foreign currency grows with the world economy, shared by the size of each', () => {
  const r = run(`(() => {
    const g = createGame('worldfx', { size: 'small', countries: 10 }); setPlayer(g, 0);
    const ratio = () => { const a = g.countries.filter(c => c.alive && c.econ); return a.reduce((s, c) => s + nationFx(c), 0) / a.reduce((s, c) => s + c.gdp, 0); };
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const r0 = g.fxRatio0;
    let gdp0 = g.countries.reduce((s, c) => s + (c.alive ? c.gdp : 0), 0);
    for (let i = 0; i < 180; i++) { tick(g); g.pending.length = 0; }
    const gdp1 = g.countries.reduce((s, c) => s + (c.alive ? c.gdp : 0), 0);
    return { r0, r1: ratio(), grew: gdp1 / gdp0, added: g.worldMoneyAdded || 0 };
  })()`);
  assert(r.r0 > 0, 'the starting ratio of foreign currency to output should be recorded');
  assert(r.added > 0 || r.grew <= 1, 'a growing world should have new foreign currency');
  assert(r.r1 > r.r0 * 0.75, `the world's foreign currency should keep pace with output (ratio ${r.r0.toFixed(4)} → ${r.r1.toFixed(4)})`);
});

test('time constants: on the monthly step every helper is exact; on a weekly step a year adds up the same', () => {
  const r = run(`(() => {
    const xs = [0, 0.1, 0.3, 0.995, 1 / 60, 0.0012, 7.25];
    const exact = TIME.STEP_MONTHS === 1 && xs.every(x => perStep(x) === x && smooth(x) === x && decay(x) === x && perStepChance(x) === x && growStep(x) === x
      && perYear(x) === x / 12 && annualize(x) === x * 12 && lagMonths(60) === 60 && countdown(5) === 4);
    // A quarter-month step: twelve months of steps should close the same gap, decay as much and fire as often.
    TIME.STEP_MONTHS = 0.25;
    const n = 48; let gapM = 1, gapS = 1, d = 1, miss = 1, flow = 0, lag = 1;
    for (let i = 0; i < n; i++) { gapS -= gapS * smooth(0.1); d *= decay(0.9); miss *= 1 - perStepChance(0.05); flow += perYear(12); lag -= lag / lagMonths(60); }
    for (let i = 0; i < 12; i++) gapM -= gapM * 0.1;
    let lagM = 1; for (let i = 0; i < 12; i++) lagM -= lagM / 60;
    const ok = Math.abs(gapS - gapM) < 1e-12 && Math.abs(d - Math.pow(0.9, 12)) < 1e-12 && Math.abs(miss - Math.pow(0.95, 12)) < 1e-12 && Math.abs(flow - 12) < 1e-9 && Math.abs(lag - lagM) < 1e-12 && countdown(1) === 0.75;
    TIME.STEP_MONTHS = 1;
    return { exact, ok };
  })()`);
  assert(r.exact, 'on the monthly step the time helpers must return exactly what the old code computed');
  assert(r.ok, 'on a shorter step a year of steps must add up to a year of months');
});

test('substitutes: fuel-burning industry turns to coal when fuel is short or dear, and pays for what it burns', () => {
  const r = run(`(() => {
    const P = { fuel: 40, coal: 30 };
    const short = fuelMixTarget(P, { fuel: 0.3, coal: 1 }), plenty = fuelMixTarget(P, { fuel: 1, coal: 1 });
    const dearFuel = fuelMixTarget({ fuel: 80, coal: 30 }, { fuel: 1, coal: 1 });
    const g = createGame('subst1', { size: 'small', countries: 10 });
    for (let m = 0; m < 24; m++) { tick(g); g.pending.length = 0; }
    const c = g.countries.find(x => x.alive), E = c.econ;
    const ins = inputsOf(E, 'applianceFactory'), base = BUILDINGS.applianceFactory.in;
    const energy = ins.fuel + ins.coal / FUEL_SUB.RATIO;
    // Every fuel burner's demand shows in the market: fuel and coal bought by the buildings that burn them.
    let fuelQ = 0, coalQ = 0;
    for (const p of g.world.provinces) if (p.owner === c.id) for (const b of p.buildings) if (b.t === 'applianceFactory' || b.t === 'fishery') { fuelQ += b.inQ.fuel || 0; coalQ += b.inQ.coal || 0; }
    const mixes = g.countries.filter(x => x.alive).map(x => x.econ.fuelMix);
    return { short, plenty, dearFuel, energy, steel: ins.steel === base.steel, fuelQ, coalQ, mix: E.fuelMix, line: fuelMixOf(c), ok: mixes.every(m => m >= 0 && m <= 1), users: FUEL_USERS.slice() };
  })()`);
  assert(r.short < r.plenty && r.dearFuel < r.plenty, 'a shortage of fuel, or dear fuel, moves the mix toward coal: ' + JSON.stringify(r));
  assert(Math.abs(r.energy - 6) < 1e-9 && r.steel, 'the same energy, the other inputs untouched: ' + JSON.stringify(r));
  assert(r.ok && r.users.includes('fishery') && r.users.includes('applianceFactory') && !r.users.includes('steelMill'), 'mixes stay shares; steel mills keep their coking coal: ' + JSON.stringify(r.users));
  assert(r.mix == null || r.mix >= 1 - 1e-9 || r.coalQ > 0, 'coal burned in place of fuel is bought on the market: ' + JSON.stringify(r));
  assert(r.line && /fuel|coal/.test(r.line.why), 'the Trade tab can say why');
  console.log('    a nation\'s mix:', r.mix.toFixed(2), r.line.why);
});

test('weekly markets: prices and reserves move every week, the month\'s work runs once, and a save keeps the week', () => {
  const r = run(`(() => {
    const g = createGame('weekly', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 12; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0], E = c.econ, m0 = g.month;
    const rhythm = Object.fromEntries(SYSTEMS.map(s => [s.id, s.every]));
    const seen = [];
    for (let w = 0; w < 3; w++) {
      stepGame(g); g.pending.length = 0;
      seen.push({ week: g.week, month: g.month, price: E.prices.grain, pl: E.pl, reserves: E.reserves, gdp: E.gdpM, hist: c.hist.pl.length });
    }
    const mid = deserializeGame(serializeGame(g));
    stepGame(g); stepGame(mid);
    return { m0, seen, rhythm, midWeek: deserializeGame(serializeGame(g)).week, after: [g.month, g.week, mid.month, mid.week] };
  })()`);
  const s = r.seen, R = r.rhythm;
  assert(R.markets === 0.25 && R.payments === 0.25 && R.money === 0.25 && R.tradeflows === 0.25, 'markets, payments, trade flows, money and credit are weekly');
  assert(R.production === 1 && R.accounts === 1 && R.nations === 1 && R.politics === 1 && R.society === 1, 'production, the accounts, the budget and politics stay monthly');
  assert(s.map(x => x.week).join() === '1,2,3' && s.every(x => x.month === r.m0), 'three more weeks of the same month: ' + JSON.stringify(s.map(x => [x.month, x.week])));
  assert(s[0].price !== s[1].price && s[1].price !== s[2].price && s[0].pl !== s[2].pl, 'prices and the price level move within the month');
  assert(s[0].reserves !== s[2].reserves, 'reserves move within the month');
  assert(s[0].gdp === s[2].gdp && s[0].hist === s[2].hist, 'the month\'s accounts and the histories are not redone each week');
  assert(r.after.join() === [r.m0 + 1, 0, r.m0 + 1, 0].join(), 'a game saved mid-month resumes at the same week: ' + r.after);
});

test('flows at their source: rates stay rates on a shorter step, and stocks move by the step\'s share', () => {
  const r = run(`(() => {
    const g = createGame('flows-src', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 24; i++) { tick(g); g.pending.length = 0; }
    const save = serializeGame(g);
    // The economy once on a monthly step and once on a weekly step, from the same state
    // (warmup: no construction or investment decisions, so the funds move only by the flows).
    const once = step => {
      const h = deserializeGame(save), alive = h.countries.filter(c => c.alive);
      const pools0 = alive.map(c => [c.econ.statePool, c.econ.investPool]);
      TIME.STEP_MONTHS = step;
      try {
        tickEconomy(h, true);
        const budgets = alive.map(c => projectBudget(c));
        return { gdp: alive.map(c => c.econ.gdpM), tb: alive.map(c => c.econ.tradeBalance),
          state: alive.map((c, i) => c.econ.statePool - pools0[i][0]), invest: alive.map((c, i) => c.econ.investPool - pools0[i][1]),
          rev: budgets.map(b => b.revenue), spend: budgets.map(b => b.spend), target: alive.map(c => reserveTarget(c)) };
      } finally { TIME.STEP_MONTHS = 1; }
    };
    return { m: once(1), w: once(0.25) };
  })()`);
  const { m, w } = r;
  const near = (a, b, tol) => Math.abs(a - b) <= tol * Math.max(Math.abs(a), Math.abs(b), 1e-9);
  for (let i = 0; i < m.gdp.length; i++) {
    assert(near(w.gdp[i], m.gdp[i], 0.05), `monthly GDP is a rate, the same on a weekly step (${w.gdp[i]} vs ${m.gdp[i]})`);
    assert(near(w.target[i], m.target[i], 1e-9), 'the reserve target is three months of imports on any step');
    if (m.state[i] > 1) assert(near(w.state[i], m.state[i] * 0.25, 0.05), `the state fund grows by a quarter of a month in a week (${w.state[i]} vs ${m.state[i]})`);
    // Profits, and so savings, also follow the sticky wage bills, which close a week's share of their gap to the
    // target (a stock): a nation whose wage bills stand far above target saves a little less on a weekly step.
    if (m.invest[i] > 1) assert(near(w.invest[i], m.invest[i] * 0.25, 0.2), `private savings flow into investment by the week (${w.invest[i]} vs ${m.invest[i]})`);
    assert(near(w.rev[i], m.rev[i] * 0.25, 0.05) && near(w.spend[i], m.spend[i] * 0.25, 0.05), 'the budget books a quarter of a month in a week, revenue and spending alike');
  }
  // Across the world, the typical nation's savings move by a quarter of a month in a week. (The median, not the
  // sum: one large nation whose wage bills stand far from target, allowed 20% above, can carry the sum past 5%.)
  const ratios = m.invest.map((x, i) => (x > 1 ? w.invest[i] / (x * 0.25) : null)).filter(x => x != null).sort((a, b) => a - b);
  const med = ratios[Math.floor(ratios.length / 2)];
  assert(ratios.length && Math.abs(med - 1) <= 0.05, `the world's private savings flow into investment by the week (median ratio ${med}, all ${ratios.map(x => x.toFixed(3))})`);
});

test('a banking crisis counts down by the week, and the player sees whole months', () => {
  const r = run(`(() => {
    const g = createGame('bank-weeks', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0];
    bankingCrisis(g, c, c.laws.banking || 'regulated');
    stepGame(g); g.pending.length = 0;
    const left = c.econ.bankCrisis;
    const texts = gatherAlerts(g, c).map(a => a.text).filter(t => /Banking crisis/.test(t));
    return { left, texts };
  })()`);
  assert(r.left > 0 && r.left % 1 !== 0, 'after a week the crisis has a fraction of a month left (' + r.left + ')');
  assert(r.texts.length && r.texts.every(t => !/\d\.\d/.test(t)), 'the alert shows whole months: ' + r.texts.join(' | '));
});

test('shortage alerts name the staple, how short it is and why, worst first, and change nothing', () => {
  const r = run(`(() => {
    const g = createGame('short-alerts', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0], E = c.econ;
    const before = serializeGame(g);
    // Both staples badly short (the economy's own fulfillment); steel too, which is short much of the time and is no alert.
    const ks = ['grain', 'clothes', 'steel'], keep = ks.map(k => E.fulfill[k]);
    E.fulfill.grain = 0.4; E.fulfill.clothes = 0.7; E.fulfill.steel = 0.3;
    const A = gatherAlerts(g, c).filter(a => a.cat === 'trade');
    // The bar's icons come from art.js, which the headless tests do not load.
    const hadIcon = typeof icon === 'function'; if (!hadIcon) globalThis.icon = () => '';
    const bar = alertBarHtml(g, c);
    if (!hadIcon) delete globalThis.icon;
    ks.forEach((k, i) => { E.fulfill[k] = keep[i]; });
    return { texts: A.map(a => a.text), levels: A.map(a => a.level), gi: A.map(a => a.gi), want: ks.map(k => GOOD_KEYS.indexOf(k)), names: ks.map(k => GOODS[k].name),
      chip: /data-alert-tab="trade" data-alert-good="\\d+"/.test(bar), untouched: serializeGame(g) === before };
  })()`);
  assert(r.texts.length === 2, 'only the staples under 85% met make the bar: ' + JSON.stringify(r.texts));
  assert(r.gi[0] === r.want[0] && r.levels[0] === 'bad' && r.levels[1] === 'warn', 'the worst first, the badly short marked bad: ' + JSON.stringify(r));
  assert(r.texts[0].startsWith(r.names[0] + ': only 40% of demand met. '), 'the alert names the good, how short it is and a cause: ' + r.texts[0]);
  assert(r.chip, 'the shortages chip opens the Trade tab on the worst good');
  assert(r.untouched, 'alerts change nothing');
});

test('the scheduler: systems run on their own rhythms, each with its own step', () => {
  const r = run(`(() => {
    const seen = { w: 0, m: 0, y: [], steps: [] };
    const systems = [
      { id: 'w', every: RHYTHM.WEEK, run: g => { seen.w++; seen.steps.push(TIME.STEP_MONTHS); } },
      { id: 'm', every: RHYTHM.MONTH, run: g => { seen.m++; seen.steps.push(TIME.STEP_MONTHS); } },
      { id: 'y', every: RHYTHM.YEAR, phase: 6, run: g => { seen.y.push(g.month); } },
    ];
    const g = { month: 0 };
    let months = 0;
    for (let i = 0; i < 4 * 24; i++) if (runSchedule(g, systems)) months++;
    const weekly = { w: seen.w, m: seen.m, y: seen.y.slice(), months, month: g.month, week: g.week, outer: TIME.STEP_MONTHS,
      stepsOk: seen.steps.every(s => s === 0.25 || s === 1) && seen.steps.includes(0.25) };
    // All monthly: one step is one month, and no week is kept.
    const g2 = { month: 0 }; let ran = 0;
    for (let i = 0; i < 24; i++) runSchedule(g2, [{ id: 'm', every: RHYTHM.MONTH, run: () => ran++ }]);
    // The game's own schedule: weekly steps; tick runs on to the start of the next month.
    const game = createGame('sched', { size: 'small', countries: 8 }); setPlayer(game, 0);
    const m0 = game.month; tick(game); game.pending.length = 0;
    return { weekly, ran, month2: g2.month, week2: g2.week, base: baseStepMonths(SYSTEMS), gameMonths: game.month - m0, gameWeek: game.week };
  })()`);
  const w = r.weekly;
  assert(w.w === 96 && w.m === 24 && w.months === 24 && w.month === 24 && w.week === 0, `weekly systems run four times a month, monthly ones once (${JSON.stringify(w)})`);
  assert(w.y.join() === '6,18', `a yearly system runs once a year in its month (${w.y})`);
  assert(w.stepsOk && w.outer === 1, 'each system runs with its own step, and the step is restored after');
  assert(r.ran === 24 && r.month2 === 24 && r.week2 === undefined, 'with every system monthly, a step is a month');
  assert(r.base === 0.25 && r.gameMonths === 1 && r.gameWeek === 0, `the game steps by the week, and tick moves one month to the next month's first week (${r.base}, ${r.gameMonths}, ${r.gameWeek})`);
});

test('the newspaper leads with the biggest news, puts our own first among equals, and changes nothing', () => {
  const r = run(`(() => {
    const g = createGame('paper', { size: 'small', countries: 10 }); setPlayer(g, 0);
    for (let i = 0; i < 36; i++) { tick(g); g.pending.length = 0; }
    // Far enough ahead that the edition holds only these stories (an edition reaches back three months).
    const m = g.month + 1 + PAPER.WINDOW, o = g.countries.find(x => x.alive && x.id !== 0).id;
    g.log.push({ m, text: 'A minor law is debated somewhere.', kind: 'gov', ids: [o] });
    g.log.push({ m, text: 'Revolution in ' + g.countries[o].name + ': the government is overthrown.', kind: 'gov', ids: [o] });
    g.log.push({ m, text: 'A bridge opens abroad.', kind: 'info', ids: [o] });
    g.log.push({ m, text: 'A bridge opens at home.', kind: 'info', ids: [0] });
    const before = serializeGame(g);
    const P = frontPage(g, 0, m), Q = frontPage(g, 0, m);
    const order = [P.lead].concat(P.stories).map(s => s.head);
    return { lead: P.lead.head, order, same: JSON.stringify(P) === JSON.stringify(Q), untouched: serializeGame(g) === before, months: paperMonths(g)[0] === m, real: frontPage(g, 0, g.month) };
  })()`);
  assert(/Revolution/.test(r.lead), 'a revolution should lead over minor news: ' + r.lead);
  assert(r.order.indexOf('A bridge opens at home.') < r.order.indexOf('A bridge opens abroad.'), 'our own news comes first among equals');
  assert(r.same, 'the same month should give the same front page');
  assert(r.untouched, 'the newspaper must not change the game');
  assert(r.months, 'the newest month with news comes first');
  assert(r.real.lead && r.real.title, 'a real month should have a front page with a title and a lead');
});

test('the year\'s edition covers the twelve months just ended, puts the year\'s biggest stories on it, and changes nothing', () => {
  const r = run(`(() => {
    // A seed where the player's nation survives the three years, and the year has room on the page for the
    // revolution with and without AI nations facing the boom ('paper-year-2' filled its page with wars once they did).
    const g = createGame('paper-year-3', { size: 'small', countries: 10 }); setPlayer(g, 0);
    while (g.month < 36) { tick(g); g.pending.length = 0; }
    const o = g.countries.find(x => x.alive && x.id !== 0).id;
    // A revolution early in the year just ended, and one in the year before (outside the edition).
    g.log.push({ m: 25, text: 'Revolution in ' + g.countries[o].name + ': the government is overthrown.', kind: 'gov', ids: [o] });
    g.log.push({ m: 20, text: 'An older revolution elsewhere: the king flees.', kind: 'gov', ids: [o] });
    const before = serializeGame(g);
    const Y = yearEdition(g, 0, g.month), Z = yearEdition(g, 0, g.month);
    // An earlier year's edition reads that year's numbers from the histories.
    const E = yearEdition(g, 0, 24), H = g.countries[0].hist, L = H.stability.length;
    const past = { from: E.from, to: E.to, stab: (E.numbers.find(n => n[0] === 'Stability') || [])[1], want: H.stability[L - 1 - 12] - H.stability[L - 1 - 24] };
    const all = [Y.lead].concat(Y.stories);
    return { from: Y.from, to: Y.to, lead: Y.lead && Y.lead.head, has: all.some(s => /^Revolution in/.test(s.head)), leads: all.every(s => s.score <= Y.lead.score), inRange: all.every(s => s.m >= 24 && s.m <= 35), n: all.length,
      older: all.some(s => /older revolution/.test(s.head)), numbers: Y.numbers.map(x => x[0]), world: Y.world.map(x => x[0]), max: PAPER.YEAR_STORIES,
      same: JSON.stringify(Y) === JSON.stringify(Z), untouched: serializeGame(g) === before, past };
  })()`);
  assert(r.from === 24 && r.to === 35, 'the edition of January covers the twelve months before it: ' + r.from + '..' + r.to);
  assert(r.has && r.leads, 'the year\'s revolution makes the page, and the biggest story leads: ' + r.lead);
  assert(r.inRange && !r.older, 'only the year just ended is in the edition');
  assert(r.n > 1 && r.n <= r.max, 'a full page of stories: ' + r.n);
  assert(r.numbers.includes('Output per person') && r.numbers.includes('Stability') && r.world.length >= 5 && r.world.includes('Soldiers killed in war'), 'our year and the world\'s year in numbers: ' + r.numbers + ' / ' + r.world);
  assert(r.same && r.untouched, 'the same edition every time, and the game unchanged');
  assert(r.past.from === 12 && r.past.to === 23 && r.past.stab === r.past.want, 'an earlier year\'s edition uses that year\'s numbers: ' + JSON.stringify(r.past));
});

test('the year in review counts the war dead from the wars\' monthly tolls', () => {
  const r = run(`(() => {
    const g = createGame('paper-dead', { size: 'small', countries: 8 }); setPlayer(g, 0);
    // A past war fought by us (side a) and a running war elsewhere; the tolls are running totals by side.
    g.pastWars = [{ id: 901, name: 'Test War', start: 0, end: 20, reason: 'peace', a: [0], b: [1], lost: { A: 300, B: 500 }, toll: [[5, 100, 100], [11, 150, 200], [15, 300, 500]] }];
    g.wars = [{ id: 902, name: 'Other War', a: [2], b: [3], start: 10, toll: [[10, 0, 0], [13, 40, 60]] }];
    const all = warDeadBetween(g, 12, 23), ours = warDeadBetween(g, 12, 23, 0), theirs = warDeadBetween(g, 12, 23, 1), none = warDeadBetween(g, 12, 23, 5);
    return { all, ours, theirs, none };
  })()`);
  // In months 12..23: Test War side a 300-150, side b 500-200; Other War 40 + 60.
  assert(r.all === 150 + 300 + 100 && r.ours === 150 && r.theirs === 300 && r.none === 0, 'war dead in the year: ' + JSON.stringify(r));
});

test('exposure to crises reads the real numbers, rises with them, and changes nothing', () => {
  const r = run(`(() => {
    const g = createGame('expo', { size: 'small', countries: 10 }); setPlayer(g, 0);
    for (let i = 0; i < 24; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0], before = serializeGame(g);
    const X = crisisExposure(g, c);
    const keys = X.map(x => x.key).sort().join(',');
    const untouched = serializeGame(g) === before;
    const at = (k, f) => { const s = JSON.stringify(c); f(); const v = crisisExposure(g, c).find(x => x.key === k).level; Object.assign(c, JSON.parse(s)); return v; };
    const banks = [at('banks', () => { const E = c.econ; E.bankCrisis = 0; E.bankCap = E.credit * CREDIT.CAP_TARGET * 1.2; }), at('banks', () => { const E = c.econ; E.bankCrisis = 0; E.bankCap = E.credit * CREDIT.CAP_MIN; c.laws.banking = 'unregulated'; })];
    const cur = [at('currency', () => { const E = c.econ; E.attack = null; E.fxCrisis = 0; E.reserves = c.gdp * 0.5; c.extDebt = null; }), at('currency', () => { const E = c.econ; E.attack = null; E.fxCrisis = 0; E.reserves = -c.gdp * 0.2; })];
    const debt = [at('debt', () => { c.debt.crisis = 0; c.debt.trust = 1.2; c.treasury = c.gdpNom * 0.1; }), at('debt', () => { c.debt.crisis = 0; c.debt.trust = 0.3; c.treasury = -c.gdpNom * 1.2; })];
    return { keys, untouched, banks, cur, debt, every: X.every(x => x.why && x.fix && x.level >= 0 && x.level <= 2) };
  })()`);
  assert(r.keys === 'banks,currency,debt,firms,imports,neighbours', 'six kinds of crisis: ' + r.keys);
  assert(r.untouched, 'reading the exposure must not change the game');
  assert(r.every, 'every line says why and what to do');
  assert(r.banks[0] === 0 && r.banks[1] === 2, 'thin bank capital without insurance is high risk, ample capital low: ' + r.banks);
  assert(r.cur[0] === 0 && r.cur[1] === 2, 'empty reserves are high risk, ample ones low: ' + r.cur);
  assert(r.debt[0] === 0 && r.debt[1] === 2, 'heavy distrusted debt is high risk, a surplus low: ' + r.debt);
});

test('who wins, who loses: a reform shows each interest group what the law really does, by clout, and changes nothing', () => {
  const r = run(`(() => {
    const g = createGame('winners', { size: 'small', countries: 10 }); setPlayer(g, 0);
    for (let i = 0; i < 12; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0], before = serializeGame(g);
    let checked = 0, matches = true, missing = true, sorted = true, supportOk = true, worst = 0;
    const meter = x => (0.38 * (1 - GOVS[x.gov].approvalWeight) * weightedLoyalty(x, GOVS[x.gov].base) + 0.2 * cloutLoyalty(x)) / 0.58;
    for (const cat of LAW_KEYS) for (const opt in LAW_CATS[cat].opts) {
      if (opt === c.laws[cat]) continue;
      const W = lawWinners(g, c, cat, opt);
      // Pass the law in a copy of the game and compare what really happens. The stakes are read from a copy
      // made the same way, since a save rounds the economy to six digits and economic pain reads it.
      const g1 = deserializeGame(before), c1 = g1.countries[0];
      for (const f of FACTION_KEYS) c1.factions[f] = c.factions[f];
      const W1 = lawWinners(g1, c1, cat, opt);
      const g2 = deserializeGame(before), c2 = g2.countries[0];
      for (const f of FACTION_KEYS) c2.factions[f] = c.factions[f];
      enactLaw(g2, c2, cat, opt);
      const listed = new Set(W.groups.map(x => x.key));
      for (const x of W1.groups) { checked++; const d = Math.abs(x.after - c2.factions[x.key]); worst = Math.max(worst, d); if (d > 1e-9) matches = false; }
      for (const f of FACTION_KEYS) if (!listed.has(f) && Math.abs(c2.factions[f] - c.factions[f]) >= 0.05) missing = false;
      // The meter as the simulation computes it, with this nation's clout and the loyalties after the law.
      // (Read on the copy, like the stakes: the shopkeepers' and clerks' stakes read the economy too, middleclass.js.)
      if (Math.abs(W1.support - (meter(Object.assign({}, c1, { factions: c2.factions })) - meter(c1))) > 1e-6) supportOk = false;
      for (let i = 1; i < W.groups.length; i++) if (W.groups[i].weight > W.groups[i - 1].weight + 1e-12) sorted = false;
    }
    const untouched = serializeGame(g) === before;
    const same = lawWinners(g, c, 'monetary', c.laws.monetary).groups.length === 0;
    return { checked, matches, worst, missing, supportOk, sorted, untouched, same };
  })()`);
  assert(r.checked > 10, 'reforms should show groups with a stake: ' + r.checked);
  assert(r.matches, 'each stake is the loyalty the group really has once the law passes (worst gap ' + r.worst + ')');
  assert(r.missing, 'every group the law moves is shown');
  assert(r.supportOk, 'the support change is what the support meter really does');
  assert(r.sorted, 'the biggest stakes, weighted by clout, come first');
  assert(r.same, 'keeping the current law has no winners or losers');
  assert(r.untouched, 'the view must not change the game');
});

test('who gains, who loses from a slider: the view reads the tick\'s own targets, predicts the drift, and changes nothing', () => {
  const r = run(`(() => {
    const g = createGame('policy-winners', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 18; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0];
    const from = Object.assign({}, c.policy), to = Object.assign({}, c.policy, { tax: c.policy.tax + 0.15, education: c.policy.education + 2 });
    const before = serializeGame(g);
    const W = policyWinners(g, c, from, to), none = policyWinners(g, c, from, from);
    const untouched = serializeGame(g) === before;
    const by = k => W.groups.find(x => x.key === k);
    // The same month played twice from the same state, with and without the change.
    const save = serializeGame(g), play = pol => { const h = deserializeGame(save); Object.assign(h.countries[0].policy, pol); tick(h); h.pending.length = 0; return h.countries[0].factions; };
    const A = play(from), B = play(to);
    return { untouched, none: none.groups.length + none.changed.length, changed: W.changed.sort(),
      business: by('business') && by('business').shift, workers: by('workers') && by('workers').shift, intel: by('intelligentsia') && by('intelligentsia').shift,
      svcTax: svcTaxPull(c, to, 'intelligentsia') - svcTaxPull(c, from, 'intelligentsia'),
      clergy: !!by('clergy'), dB: B.business - A.business, dW: B.workers - A.workers, dI: B.intelligentsia - A.intelligentsia, support: W.support, first: W.groups[0] && W.groups[0].weight, weights: W.groups.map(x => x.weight) };
  })()`);
  assert(r.untouched, 'the view changes nothing');
  assert(r.none === 0, 'no change, no stakes');
  assert(r.changed.join() === 'education,tax', 'the changed sliders are named: ' + r.changed);
  const near = (a, b, tol) => Math.abs(a - b) <= tol;
  // The intelligentsia's shopkeepers and clerks feel the tax rise too (middleclass.js), by their share of the group.
  assert(r.svcTax < 0, 'the middle classes\' shopkeepers and clerks should feel a tax rise: ' + r.svcTax);
  assert(near(r.business, -12, 1e-6) && near(r.workers, -6, 1e-6) && near(r.intel, 6 + r.svcTax, 1e-6), 'the targets move by the tick\'s own rules: ' + [r.business, r.workers, r.intel, r.svcTax]);
  assert(!r.clergy, 'a group with no stake is not shown');
  // A month later, each group's loyalty has moved about 7% of the target's shift (the economy adds a little noise).
  assert(near(r.dB, -12 * 0.07, 0.3) && near(r.dW, -6 * 0.07, 0.3) && near(r.dI, (6 + r.svcTax) * 0.07, 0.3), 'loyalty drifts as predicted: ' + [r.dB, r.dW, r.dI].map(x => x.toFixed(3)));
  assert(r.weights.every((w, i, a) => i === 0 || a[i - 1] >= w), 'the biggest stakes come first');
  assert(r.support < 0, 'a tax rise that angers business and workers costs support in time: ' + r.support);
});

test('trade view: bilateral flows add up to every nation\'s trade and leave the economy unchanged but for spheres of influence', () => {
  // Great-power crises (16b) weigh each side's trade from the flows, so they are held off in both runs: the
  // flows must change nothing else.
  const code = `(() => {
    const gc = tickGreatCrises; tickGreatCrises = null;
    const g = createGame('flows', { size: 'small', countries: 12 }); setPlayer(g, 0);
    for (let i = 0; i < 36; i++) { tick(g); g.pending.length = 0; }
    tickGreatCrises = gc;
    return { g, digest: JSON.stringify({ w: g.worldMarket.prices, c: g.countries.map(c => [c.alive, c.treasury, c.gdp, c.stability, c.unrest, c.econ.prices, c.econ.exports, c.econ.imports, c.econ.reserves == null ? null : c.econ.reserves]), m: g.month, rng: g.rng.getState() }) };
  })()`;
  // The flows are accounting for everything but what reads who trades with whom: spheres of influence (spheres.js)
  // and, since embargoes (embargo.js), the AI's choice of embargoes and trade agreements, and since technology
  // spreads along real ties (techspread.js), the know-how that comes with machines bought from abroad. So is a peace
  // treaty's reading of the trade between victor and loser (treaties.js: whether to open the ports, and what the
  // open ports cost the loser). Both worlds hold those still, to compare the accounting alone.
  const hold = 'refreshSpheres = null; dealAppeal = null; aiEmbargoes = function () {}; treatyTradeTo = function () { return 1; }; if (typeof spreadMachineShares === "function") spreadMachineShares = function () { return {}; };';
  const A = loadGame(); A.run(hold);
  const withFlows = A.run(code);
  const B = loadGame(); B.run('tickTradeFlows = null; ' + hold);
  assert(B.run('typeof tickTradeFlows') !== 'function', 'the control world must run without the trade flows');
  const without = B.run(code);
  assert(withFlows.digest === without.digest, 'the economy must come out identical with and without the trade flows (spheres and embargo choices held still)');
  const r = run(`(() => {
    const g = createGame('flows', { size: 'small', countries: 12 }); setPlayer(g, 0);
    for (let i = 0; i < 36; i++) { tick(g); g.pending.length = 0; }
    const M = g._flows.map; let worst = 0, checked = 0, traded = 0;
    for (const c of g.countries) {
      if (!c.alive) continue;
      GOOD_KEYS.forEach((k, gi) => {
        let out = 0, inn = 0;
        for (const key in M) { const [a, b, x] = key.split(':').map(Number); if (x !== gi) continue; if (a === c.id) out += M[key][0]; if (b === c.id) inn += M[key][0]; }
        const ex = c.econ.exports[k] || 0, im = c.econ.imports[k] || 0;
        worst = Math.max(worst, Math.abs(out - ex) / Math.max(1, ex), Math.abs(inn - im) / Math.max(1, im));
        checked++; if (ex > 0 || im > 0) traded++;
      });
    }
    const me = tradeOf(g, 0), gp = goodPartners(g, 0, 0);
    const shares = gp.buy.reduce((s, x) => s + x[2], 0);
    return { worst, checked, traded, pairs: tradePairs(g).length, avg: Object.keys(g._flowAvg || {}).length, meIn: me.in, shares, gpBuy: gp.buy.length };
  })()`);
  assert(r.traded > 10, `the test world should trade (${r.traded} nation-goods)`);
  assert(r.worst < 1e-6, `per-good flows must sum to each nation's exports and imports (worst relative error ${r.worst})`);
  assert(r.pairs > 0 && r.avg > 0, 'flows and their 12-month average are recorded');
  assert(r.gpBuy === 0 || Math.abs(r.shares - 1) < 1e-9, 'partner shares for a good sum to 1');
});

test('real freight (14o step 1): every flow gets a way, distance, days and carriage, and the monthly lanes change nothing', () => {
  // (Great-power crises weigh trade from the flows, which the freight accounting does not touch; held off in
  // both runs all the same, as in the trade view's test.)
  const code = `(() => {
    const gc = tickGreatCrises; tickGreatCrises = null;
    const g = createGame('freight', { size: 'small', countries: 12, model: 'archipelago' }); setPlayer(g, 0);
    for (let i = 0; i < 30; i++) { tick(g); g.pending.length = 0; }
    tickGreatCrises = gc;
    return { g, digest: JSON.stringify({ w: g.worldMarket.prices, c: g.countries.map(c => [c.alive, c.treasury, c.gdp, c.stability, c.unrest, c.econ.prices, c.econ.exports, c.econ.imports]), p: g.world.provinces.map(p => [p.owner, p.rail, p.port, p.pop]), m: g.month, rng: g.rng.getState() }) };
  })()`;
  const withFreight = run(code);
  const B = loadGame(); B.run('tickFreight = null;');
  const without = B.run(code);
  assert(withFreight.digest === without.digest, 'the game must come out identical with and without the monthly lanes (the market charges carriage itself)');
  const r = run(`(() => {
    const g = createGame('freight', { size: 'small', countries: 12, model: 'archipelago' }); setPlayer(g, 0);
    for (let i = 0; i < 30; i++) { tick(g); g.pending.length = 0; }
    const Fr = g._freight, provs = g.world.provinces;
    let bad = [], flowT = 0, laneT = 0, sea = 0, land = 0, legsOk = 0, legsBad = [];
    for (const k in g._flowAvg) { const gi = +k.split(':')[2]; flowT += g._flowAvg[k][0] * freightTonsPerUnit(gi); }
    for (const L of Fr.lanes) {
      laneT += L.t;
      if (!(L.t > 0 && L.km > 0 && L.days > 0 && L.perTon > 0 && L.cost > 0)) bad.push('numbers ' + L.a + '>' + L.b);
      if (!['sea', 'rail', 'road'].includes(L.mode)) bad.push('mode ' + L.mode);
      if (L.mode === 'sea') { sea++; if (!(provs[L.pa].port > 0 && provs[L.pb].port > 0 && L.seaKm > 0)) bad.push('ports ' + L.a + '>' + L.b); }
      else { land++; if ((L.mode === 'rail') !== (L.railKm >= L.km / 2)) bad.push('rail share ' + L.a + '>' + L.b); }
      const sh = freightShipment(g, L);
      if (!(sh.n >= 1 && sh.tons <= sh.cap + 1e-6 && Math.abs(sh.tons * sh.n - L.t) < 1e-6 * L.t)) bad.push('shipment ' + L.a + '>' + L.b);
    }
    // The drawn way runs from the seller's market to the buyer's, by the lane's own mode, for the busiest lanes.
    const landKm = legs => legs.reduce((s, x) => s + (x.mode === 'rail' || x.mode === 'road' ? x.km : 0), 0);
    for (const L of Fr.lanes.slice(0, 12).concat(Fr.lanes.filter(x => x.mode !== 'sea').slice(0, 6))) {
      const legs = freightLegs(g, L), A = provs[freightHub(g, g.countries[L.a])], Bp = provs[freightHub(g, g.countries[L.b])];
      if (!legs || !legs.length) { legsBad.push('none ' + L.a + '>' + L.b); continue; }
      const p0 = legs[0].pts[0], last = legs[legs.length - 1], p1 = last.pts[last.pts.length - 1];
      const near = (p, q) => Math.hypot(p[0] - q.lx - 0.5, p[1] - q.ly - 0.5) < 3;
      const modes = legs.map(x => x.mode);
      if (!near(p0, A) || !near(p1, Bp)) legsBad.push('ends ' + L.a + '>' + L.b);
      else if ((L.mode === 'sea') !== modes.includes('sea')) legsBad.push('mode ' + L.a + '>' + L.b + ' ' + modes);
      // The drawn legs by road and rail cover the lane's whole overland distance, not only the stretch to the quay.
      else if (landKm(legs) < 0.98 * (L.mode === 'sea' ? L.landKm : L.km) || (L.mode !== 'sea' && landKm(legs) > 1.02 * L.km)) legsBad.push('km ' + L.a + '>' + L.b + ' ' + L.mode + ' ' + Math.round(landKm(legs)) + ' of ' + Math.round(L.mode === 'sea' ? L.landKm : L.km));
      else legsOk++;
    }
    return { lanes: Fr.lanes.length, bad: bad.slice(0, 5), flowT, laneT, unroutedT: Fr.tot.unroutedT, sea, land, legsOk, legsBad, straits: Fr.straits.length, shares: Fr.straits.every(s => s.share > 0 && s.share <= 1 + 1e-9),
      share: Fr.tot.cost / Fr.tot.v, days: Fr.tot.days };
  })()`);
  assert(r.lanes > 10, 'the test world should have trade lanes: ' + r.lanes);
  assert(!r.bad.length, 'every lane has its way, distance, days, carriage and shipments: ' + r.bad.join('; '));
  assert(Math.abs(r.laneT + r.unroutedT - r.flowT) < 1e-6 * r.flowT, 'the lanes, with the flows counted as unrouted, carry every ton of the flows: ' + [r.laneT, r.unroutedT, r.flowT]);
  assert(r.unroutedT < 0.05 * r.flowT, 'almost every flow has a way to go: ' + [r.unroutedT, r.flowT]);
  assert(r.sea > 0, 'an archipelago trades by sea: ' + JSON.stringify(r));
  assert(!r.legsBad.length && r.legsOk > 0, 'the drawn way runs from market to market by the lane\'s mode: ' + r.legsBad.join('; '));
  assert(r.straits > 0 && r.shares, 'an archipelago\'s trade passes straits, each carrying a share of the world\'s trade: ' + r.straits);
  assert(r.share > 0 && r.share < 2 && r.days > 1 && r.days < 120, 'carriage and days are in a sane range: ' + [r.share, r.days]);
});

test('real freight (14o step 2): carriage is charged to the buyer, paid to real carriers, leans trade to nearer sellers, and goods wait in transit', () => {
  const r = run(`(() => {
    const g = createGame('freight2', { size: 'small', countries: 12, model: 'continents' }); setPlayer(g, 0);
    for (let i = 0; i < 24; i++) { tick(g); g.pending.length = 0; }
    const al = g.countries.filter(c => c.alive);
    let paid = 0, abroad = 0, earned = 0, byOwn = 0, carriersBuy = 0, tolls = 0, net = 0, landedOk = 0, landedN = 0, transitV = 0, impV = 0, bad = [];
    for (const c of al) {
      const C = c.econ.carriage;
      if (!C) continue;
      paid += C.paid; abroad += C.abroad; earned += C.earned; tolls += C.toll; net += C.earned - C.abroad;
      for (const [k, v] of C.by) if (k === c.id) byOwn += v;
      if (c.econ.freightD) carriersBuy += c.econ.freightD.transport;
      for (const gk of GOOD_KEYS) {
        const im = c.econ.imports[gk] || 0, wp = g.worldMarket.prices[gk];
        if (im > 0) { impV += im * wp; landedN++; const L = c.econ.landed && c.econ.landed[gk]; if (L && L[0] > 0 && L[1] > 0) landedOk++; }
        if (c.econ.transit && c.econ.transit[gk] > 0) transitV += c.econ.transit[gk] * wp;
      }
    }
    // Who sells to whom: the market's flows against the old even split of each pool (every buyer from every seller by
    // its share of sales), carriage a ton at the same prices.
    const R = freightRates(g), n = R.n, A = freightAllocOf(g), SEA = fleetSea(g, R, null);
    const cost = (a, b) => { const r = R.pairs[a * n + b]; return r ? freightPairTon(g, r, a, b, null, SEA) : null; };
    let made = 0, madeT = 0, even = 0, evenT = 0;
    const ex = {}, im = {};
    for (const k in A) {
      const [a, b, gi] = k.split(':').map(Number), q = A[k], t = q * freightTonsPerUnit(gi), f = cost(a, b);
      if (f == null) { bad.push('no way ' + k); continue; }
      made += t * f; madeT += t;
      (ex[gi] = ex[gi] || {})[a] = (ex[gi][a] || 0) + q; (im[gi] = im[gi] || {})[b] = (im[gi][b] || 0) + q;
    }
    for (const gi in ex) {
      const X = Object.values(ex[gi]).reduce((s, x) => s + x, 0);
      for (const b in im[gi]) for (const a in ex[gi]) {
        if (+a === +b) continue;
        const q = im[gi][b] * ex[gi][a] / X, f = cost(+a, +b);
        if (f == null) continue;
        const t = q * freightTonsPerUnit(+gi); even += t * f; evenT += t;
      }
    }
    // A buyer far from every seller wants nothing it cannot have carried; a seller no buyer can reach sells nothing.
    const FX = { n: 2, ton: new Float64Array([-1, -1, -1, -1]), keep: new Float64Array(2) };
    const cut = freightWeigh(FX, 0, [[0, 10, 1]], [[1, 5]], 20);
    // Carriage dearer than the goods leaves less of them wanted than a short haul does.
    const FY = { n: 3, ton: new Float64Array([-1, 0, 5, 0, -1, -1, 0, -1, -1]), keep: new Float64Array(3) };
    freightWeigh(FY, GOOD_KEYS.indexOf('coal'), [[0, 10, 1]], [[1, 5], [2, 5]], GOODS.coal.base);
    return { paid, abroad, earned, net, byOwn, carriersBuy, tolls, landedOk, landedN, transitV, impV, bad: bad.slice(0, 3), madeAvg: made / madeT, evenAvg: even / evenT,
      cut: [cut.need, cut.exportable, FX.keep[1]], keepNear: FY.keep[1], keepFar: FY.keep[2], lanes: g._freight.lanes.length };
  })()`);
  assert(r.paid > 0 && r.earned > 0, 'carriage is paid and earned: ' + JSON.stringify(r));
  assert(Math.abs(r.net) < 1e-9 + 1e-6 * r.paid, 'every dollar paid abroad for carriage is earned by a carrier abroad: ' + r.net);
  assert(Math.abs(r.paid - r.abroad - r.byOwn) < 1e-6 * r.paid, 'what is not paid abroad is paid to our own carriers: ' + [r.paid, r.abroad, r.byOwn]);
  assert(r.carriersBuy > 0, 'the carriers buy their crews’ work as carriage');
  assert(!r.bad.length, 'every flow the market made has a way to go: ' + r.bad.join('; '));
  assert(r.landedOk === r.landedN && r.landedN > 0, 'every import carries its freight into the price at home: ' + [r.landedOk, r.landedN]);
  assert(r.transitV > 0 && r.transitV < r.impV * 4, 'goods bought abroad wait in transit, a few weeks of imports: ' + [r.transitV, r.impV]);
  assert(r.madeAvg < r.evenAvg, 'buyers lean to sellers whose goods land cheaper: ' + [r.madeAvg, r.evenAvg]);
  assert(r.cut[0] === 0 && r.cut[1] === 0 && r.cut[2] === 0, 'no way to go, no trade: ' + r.cut);
  assert(r.keepNear === 1 && r.keepFar < 0.9, 'dear carriage leaves less wanted abroad, free carriage none: ' + [r.keepNear, r.keepFar]);
});

test('merchant fleets (14o step 3): ships carry every sea leg, are paid their hire, cost more when short, are built in yards, seized in blockades and saved', () => {
  const r = run(`(() => {
    const g = createGame('fleets', { size: 'small', countries: 12, model: 'archipelago' }); setPlayer(g, 0);
    for (let i = 0; i < 24; i++) { tick(g); g.pending.length = 0; }
    const al = g.countries.filter(c => c.alive), R = freightRates(g), S = fleetSea(g, R, null);
    let own = 0, carried = 0, hulls = 0, withShips = 0, portless = 0, portlessShips = 0, earn = 0;
    for (const c of al) {
      const F = c.econ.fleet;
      if (!F) continue;
      own += F.own; carried += F.carried; hulls += F.hulls; earn += F.earn;
      if (F.hulls > 0) withShips++;
      if (!fleetPorts(g, c)) { portless++; if (F.hulls > 0) portlessShips++; }
    }
    // A sea pair's carriage with ships to spare (every fleet four times its size), and what it costs when every
    // fleet loses three quarters of its ships (from plenty, so a world already short, its hire at the cap, still
    // shows the rise).
    let pair = null;
    for (let i = 0; i < R.n * R.n && !pair; i++) { const x = R.pairs[i]; if (x && x.seaKm > 500) pair = [(i / R.n) | 0, i % R.n, x]; }
    const keep = al.map(c => c.econ.fleet ? c.econ.fleet.hulls : 0);
    for (const c of al) if (c.econ.fleet) c.econ.fleet.hulls *= 4;
    const S1 = fleetSea(g, R, null), before = freightPairTon(g, pair[2], pair[0], pair[1], null, S1);
    al.forEach((c, i) => { if (c.econ.fleet) c.econ.fleet.hulls = keep[i] * 0.25; });
    const S2 = fleetSea(g, R, null), after = freightPairTon(g, pair[2], pair[0], pair[1], null, S2);
    al.forEach((c, i) => { if (c.econ.fleet) c.econ.fleet.hulls = keep[i]; });
    // The player's state line commissions a ship: paid now, built in the yards, the yards buy steel and pay wages.
    const p = g.countries[0], havePort = fleetPorts(g, p) > 0, pool0 = p.econ.statePool, tr0 = p.treasury;
    const res = havePort ? orderShips(g, 1) : { ok: false };
    const yard0 = p.econ.fleet.yard.length, built0 = p.econ.fleet.built, pool1 = p.econ.statePool, tr1 = p.treasury;
    tick(g); g.pending.length = 0;
    const buy = p.econ.yardBuy ? Object.assign({}, p.econ.yardBuy) : null, wage = p.econ.yardWage;
    for (let i = 0; i < 14; i++) { tick(g); g.pending.length = 0; }
    const built = p.econ.fleet.built - built0;
    // A blockade seizes and sinks the blockaded nation's ships; the blockader takes prizes.
    const big = worldFleets(g), on = big[0].id, by = al.find(c => c.id !== on && fleetPorts(g, c) > 0).id;
    // What the blockade took is counted as the ships lost, not the change in hulls: a ship launched in the blockaded
    // nation's yards the same month would hide part of it (how many are launched depends on the world's path).
    const h0 = g.countries[on].econ.fleet.hulls, l0 = g.countries[on].econ.fleet.lost, s0 = (g.countries[by].econ.fleet || {}).seized || 0;
    g.blockades = [{ w: -1, by: [by], on, t: 0.8, m: g.month, land: [], via: [] }];
    tickFleets(g);
    const lostOn = g.countries[on].econ.fleet.lost - l0, prize = g.countries[by].econ.fleet.seized - s0;
    g.blockades = [];
    const sv = deserializeGame(serializeGame(g));
    return { on: g.fleetsOn, own, carried, hulls, withShips, portless, portlessShips, earn, before, after, m1: S1.m, m2: S2.m, res: res.ok, havePort, pool0, pool1, tr0, tr1,
      yard0, buy, wage, built, lostOn, h0, prize, svOn: sv.fleetsOn, svHulls: sv.countries[on].econ.fleet.hulls, hullsOn: g.countries[on].econ.fleet.hulls };
  })()`);
  assert(r.on != null && r.on <= 6, 'the fleets take over from the ports’ boats within the first months: ' + r.on);
  assert(r.hulls > 0 && r.withShips >= 3, 'nations own merchant ships: ' + [r.hulls, r.withShips]);
  assert(r.portlessShips === 0 || r.portless === 0, 'a nation without a port starts with no ships: ' + [r.portless, r.portlessShips]);
  // Every week each ton-kilometre is booked to both ends' own trade and to the ships that carry it; the books are smoothed,
  // so a nation that falls (its fleet taken, its books gone) leaves the two sums a hair apart.
  assert(Math.abs(r.own - r.carried) <= 0.01 * r.own, 'every ton-kilometre of sea trade is carried by somebody’s ships: ' + [r.own, r.carried]);
  assert(r.earn > 0, 'the ships earn their hire for their owners');
  assert(r.m2 > r.m1 && r.after > r.before, 'with fewer ships the hire rises and sea carriage costs more: ' + [r.m1, r.m2, r.before, r.after]);
  if (r.havePort) {
    assert(r.res && r.yard0 >= 1 && (r.pool1 < r.pool0 || r.tr1 < r.tr0), 'commissioning a ship is paid at once and lays her down: ' + JSON.stringify([r.res, r.yard0, r.pool0, r.pool1]));
    assert(r.buy && (r.buy.steel > 0 || r.buy.lumber > 0) && r.wage > 0, 'the yards buy steel or timber and pay shipwrights: ' + JSON.stringify(r.buy));
    assert(r.built > 0, 'the ship is launched within the months she takes to build: ' + r.built);
  }
  assert(r.lostOn > 0 && r.prize > 0 && r.prize < r.lostOn, 'a blockade seizes or sinks ships, part of them taken as prizes: ' + [r.lostOn, r.prize]);
  assert(r.svOn === r.on && Math.abs(r.svHulls - r.hullsOn) <= 1e-4 * r.hullsOn, 'the fleets are saved: ' + [r.svOn, r.svHulls, r.hullsOn]);
});

test('real freight: on a continent the drawn way follows the lane overland, by rail and road (regression: #396 flattened the links)', () => {
  const r = run(`(() => {
    const g = createGame('freight-land', { size: 'small', countries: 12, model: 'pangaea' }); setPlayer(g, 0);
    for (let i = 0; i < 24; i++) { tick(g); g.pending.length = 0; }
    const landKm = legs => legs.reduce((s, x) => s + (x.mode === 'rail' || x.mode === 'road' ? x.km : 0), 0);
    let checked = 0; const bad = [];
    for (const L of g._freight.lanes) {
      const want = L.mode === 'sea' ? L.landKm : L.km;
      if (!(want > 50)) continue;
      const legs = freightLegs(g, L);
      if (!legs) { bad.push('none ' + L.a + '>' + L.b); continue; }
      const got = landKm(legs);
      if (got < 0.98 * want || (L.mode !== 'sea' && got > 1.02 * want)) bad.push(L.mode + ' ' + L.a + '>' + L.b + ' drawn ' + Math.round(got) + ' of ' + Math.round(want) + ' km');
      if (++checked >= 20) break;
    }
    return { checked, bad: bad.slice(0, 5) };
  })()`);
  assert(r.checked > 0, 'a continent should have lanes with an overland stretch');
  assert(!r.bad.length, 'the drawn legs cover the overland distance: ' + r.bad.join('; '));
});

test('the Trade screen helpers name each shortage’s causes and change nothing', () => {
  const r = run(`(() => {
    const g = createGame('tradeview', { size: 'small', countries: 12 }); setPlayer(g, 0);
    for (let i = 0; i < 36; i++) { tick(g); g.pending.length = 0; }
    const before = JSON.stringify([g.worldMarket, g.countries.map(c => c.econ && [c.econ.fulfill, c.econ.exports, c.econ.imports])]);
    let shorts = 0, unexplained = 0, deps = 0, bad = 0;
    for (const c of g.countries) {
      if (!c.alive || !c.econ) continue;
      for (const s of shortGoods(g, c)) { shorts++; if (!s.causes.length || s.causes.some(x => !x.text)) unexplained++; }
      for (let gi = 0; gi < GOOD_KEYS.length; gi++) for (const d of dependentsOn(g, c.id, gi, 0.2)) { deps++; if (!(d[2] >= 0.2 - 1e-9 && d[2] <= 1 + 1e-9)) bad++; }
    }
    const fine = shortageCauses(g, g.countries[0], 0);
    const after = JSON.stringify([g.worldMarket, g.countries.map(c => c.econ && [c.econ.fulfill, c.econ.exports, c.econ.imports])]);
    return { shorts, unexplained, deps, bad, same: before === after, fineOk: Array.isArray(fine) };
  })()`);
  assert(r.unexplained === 0, 'every short good must come with at least one named cause');
  assert(r.bad === 0, 'dependency shares must lie between the threshold and 100%');
  assert(r.same && r.fineOk, 'the helpers must not change the game');
});

test('the Trade tab says what the player can do about trade today, and changes nothing', () => {
  const r = run(`(() => {
    const g = createGame('tradelevers', { size: 'small', countries: 12 }); setPlayer(g, 0);
    for (let i = 0; i < 36; i++) { tick(g); g.pending.length = 0; }
    const before = serializeGame(g);
    let n = 0, badBuild = 0, badPartner = 0, withPartners = 0, withBuilds = 0, tariffOk = 0;
    for (const c of g.countries) {
      if (!c.alive || !c.econ) continue;
      const L = tradeLevers(g, c); n++;
      if (Number.isFinite(L.tariff.now) && Number.isFinite(L.tariff.effective)) tariffOk++;
      for (const b of L.builds) if (!BUILDINGS[b.t] || !BUILDINGS[b.t].out[GOOD_KEYS[b.gi]] || c.econ.fulfill[GOOD_KEYS[b.gi]] >= 0.95) badBuild++;
      for (const p of L.partners) if (c.trade.includes(p.id) || p.id === c.id) badPartner++;
      if (L.partners.length) withPartners++;
      if (L.builds.length) withBuilds++;
    }
    return { n, badBuild, badPartner, withPartners, withBuilds, tariffOk, same: serializeGame(g) === before };
  })()`);
  assert(r.tariffOk === r.n, 'every nation sees its tariff');
  assert(r.badBuild === 0, 'a building offered for a short good must make that good');
  assert(r.badPartner === 0, 'a trade agreement is offered only to partners without one');
  assert(r.withPartners > 0, 'some nation should have a partner to propose an agreement to');
  assert(r.same, 'reading the levers must not change the game');
});

test('asymmetric tariffs: our tariff keeps imports out but not our exports, which face the world\'s tariffs', () => {
  const r = run(`(() => {
    const g = createGame('asym', { size: 'small', countries: 10 });
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries.find(x => x.alive && !economicBloc(g, x.id)), others = g.countries.filter(x => x.alive && x !== c);
    const t0 = c.policy.tariff;
    c.policy.tariff = 0.05; resetWorldTariff(g); const lowI = computeTradeOpenness(g, c), lowX = computeTradeOpenness(g, c, true);
    c.policy.tariff = 0.4; resetWorldTariff(g); const highI = computeTradeOpenness(g, c), highX = computeTradeOpenness(g, c, true);
    // When the world raises its tariffs, our exporters lose reach.
    const keep = others.map(o => o.policy.tariff); for (const o of others) o.policy.tariff = 0.5; resetWorldTariff(g);
    const worldHighX = computeTradeOpenness(g, c, true), faced = worldTariffFaced(g, c);
    others.forEach((o, i) => { o.policy.tariff = keep[i]; }); c.policy.tariff = t0; resetWorldTariff(g);
    return { lowI, highI, lowX, highX, worldHighX, faced, bloc: others.some(o => economicBloc(g, o.id)) };
  })()`);
  assert(r.highI < r.lowI, 'a higher tariff keeps imports out: ' + [r.lowI, r.highI]);
  assert(Math.abs(r.highX - r.lowX) < 1e-12, 'our own tariff does not shut out our exports: ' + [r.lowX, r.highX]);
  assert(r.worldHighX < r.lowX, 'the world\'s tariffs do: ' + [r.lowX, r.worldHighX]);
  assert(r.bloc || Math.abs(r.faced - 0.5) < 1e-9, 'the tariff faced is the others\' tariff, weighted by output: ' + r.faced);
});

test('partners answer our tariff: protection costs exports over about a year, an open market is met halfway', () => {
  const r = run(`(() => {
    const g = createGame('answer', { size: 'small', countries: 10 });
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries.find(x => x.alive && !economicBloc(g, x.id) && x.id !== g.player) || g.countries.find(x => x.alive && !economicBloc(g, x.id));
    const lock = t => { c.policy.tariff = t; };
    lock(0.6); const x0 = computeTradeOpenness(g, c, true), a0 = c.econ.tariffAnswer || 0;
    for (let i = 0; i < 24; i++) { lock(0.6); tick(g); g.pending.length = 0; }
    lock(0.6); const aHigh = c.econ.tariffAnswer, target = tariffAnswerTarget(g, c);
    for (let i = 0; i < 48; i++) { lock(0); tick(g); g.pending.length = 0; }
    const aLow = c.econ.tariffAnswer;
    return { a0, aHigh, target, aLow, world: worldTariffFaced(g, c) };
  })()`);
  assert(r.aHigh > r.a0 && r.aHigh > 0.05, 'a protector is answered with higher tariffs on its goods: ' + [r.a0, r.aHigh]);
  assert(r.aHigh <= r.target + 1e-9, 'the answer builds toward half the gap, not past it: ' + [r.aHigh, r.target]);
  assert(r.world <= 0 || r.aLow < 0, 'a market more open than the world\'s is met halfway: ' + [r.aLow, r.world]);
});

test('the Trade tab breaks trade openness into its causes and names a world war\'s shipping disruption', () => {
  const r = run(`(() => {
    const g = createGame('openness', { size: 'small', countries: 12 }); setPlayer(g, 0);
    for (let i = 0; i < 24; i++) { tick(g); g.pending.length = 0; }
    let worst = 0;
    for (const c of g.countries) if (c.alive && c.econ) { const O = opennessParts(g, c); worst = Math.max(worst, Math.abs(O.tau - c.econ.tau)); }
    // A world war between two others: every nation's shipping suffers, and the Trade tab says so.
    const c = g.countries[0], [x, y] = g.countries.filter(o => o.alive && o.id !== c.id);
    const before = serializeGame(g);
    g.wars.push({ id: 999, a: [x.id], b: [y.id], world: true, name: 'Great War', front: [] });
    const O = opennessParts(g, c);
    const gi = GOOD_KEYS.findIndex(k => c.econ.D[k] > 0);
    const keep = c.econ.fulfill[GOOD_KEYS[gi]]; c.econ.fulfill[GOOD_KEYS[gi]] = 0.5;
    const S0 = c.econ.S[GOOD_KEYS[gi]]; c.econ.S[GOOD_KEYS[gi]] = c.econ.D[GOOD_KEYS[gi]] * 0.5;
    const causes = shortageCauses(g, c, gi).map(k => k.text).join(' ');
    c.econ.fulfill[GOOD_KEYS[gi]] = keep; c.econ.S[GOOD_KEYS[gi]] = S0; g.wars.pop();
    return { worst, ww: O.worldWar, part: O.parts.some(([l, v]) => /Great War/.test(l) && v < 0), named: /Great War/.test(causes), same: serializeGame(g) === before };
  })()`);
  assert(r.worst < 1e-9, 'the parts must add up to the trade openness the economy uses: ' + r.worst);
  assert(r.ww && r.ww.drag > 0 && r.part, 'a raging world war is a named part of the openness');
  assert(r.named, 'a short good names the world war among its causes');
  assert(r.same, 'reading the parts must not change the game');
});

test('a world war\'s toll on shipping grows with the share of the world at war and with its length, and the player hears it deepen', () => {
  const r = run(`(() => {
    // The toll itself: more of the world at war, and more years, hit shipping harder.
    const young = shippingToll(0.5, 0), old = shippingToll(0.5, 48), small = shippingToll(0.25, 18), big = shippingToll(0.8, 18), typical = shippingToll(0.5, 18);
    const g = createGame('ww-ship', { size: 'small', countries: 12 }); setPlayer(g, 0);
    for (let i = 0; i < 12; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0], others = g.countries.filter(o => o.alive && o.id !== c.id);
    const war = { id: 998, a: others.slice(0, 3).map(o => o.id), b: others.slice(3, 6).map(o => o.id), world: 1, name: 'Great War', front: [], start: g.month, dead: {} };
    g.wars.push(war); g.worldWars = g.worldWars || []; g.worldWars.push({ n: 1, name: 'Great War', start: g.month, became: g.month, a: war.a.slice(), b: war.b.slice() });
    tickWorldWars(g);
    const d0 = worldWarTradeDrag(g, c), noted0 = g.log.filter(l => /Losses at sea mount/.test(l.text)).length;
    // Three years on, the losses at sea have mounted, and the player has been told.
    g.worldWars[g.worldWars.length - 1].became -= 36;
    tickWorldWars(g);
    const d1 = worldWarTradeDrag(g, c), news = g.log.filter(l => /Losses at sea mount/.test(l.text));
    g.wars = g.wars.filter(w => w !== war);
    return { young, old, small, big, typical, d0, d1, noted0, news: news.length, text: news.length ? news[news.length - 1].text : '', ids: news.length ? news[news.length - 1].ids : [] , bad: __sane(g) };
  })()`);
  assert(r.old > r.young && r.big > r.small, 'the toll grows with time and with the share of the world at war: ' + [r.young, r.old, r.small, r.big]);
  assert(Math.abs(r.typical - 1) < 0.05, 'a war of half the world in its second year is the old fixed drag: ' + r.typical);
  assert(r.d1 > r.d0 && r.d0 > 0, 'a neutral nation\'s trade openness falls further as the war drags on: ' + [r.d0, r.d1]);
  assert(r.noted0 === 0 && r.news === 1 && /points lower/.test(r.text) && r.ids.length === 1, 'the player hears once when the losses deepen: ' + r.text);
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('a banking crisis is a political choice: bail out, nationalize or let the banks fail, once per crisis', () => {
  const r = run(`(() => {
    const g = createGame('rescue', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 12; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0]; ensureCredit(c); c.laws.banking = 'regulated'; c.pc = 50;
    c.econ.bankCap = c.econ.credit * 0.02;
    bankingCrisis(g, c, 'regulated');
    const offered = g.pending.some(p => p.type === 'bankRescue');
    const opts = rescueOptions(g, c).map(o => ({ key: o.key, cost: o.cost, months: o.months }));
    const saved = serializeGame(g);
    const play = key => {
      const h = deserializeGame(saved), d = h.countries[0], E = d.econ;
      const owners = ownersWealth(h, d), t0 = d.treasury, m0 = E.bankCrisis, pc0 = d.pc;
      const res = rescueBanks(h, d, key);
      const again = rescueBanks(h, d, 'bailout');
      return { ok: res.ok, again: again.ok, owners: ownersWealth(h, d) / owners, spent: t0 - d.treasury, months: E.bankCrisis, m0, pc: (pc0 || 0) - (d.pc || 0), law: d.laws.banking, open: rescueOpen(d) };
    };
    const out = { offered, opts, bail: play('bailout'), nat: play('nationalize'), fail: play('fail') };
    // AI governments of different politics weigh the same options differently.
    const lean = econ => { const h = deserializeGame(saved), d = h.countries[0];
      d.gov = 'democracy'; const p = rulingPartyObj(d); if (p) p.econ = econ; d.treasury = 0;
      const S = rescueScores(h, d); return S.length ? S[0].key : null; };
    out.left = lean(-0.9); out.right = lean(0.9);
    // The same crisis in an AI nation's hands (the player is someone else): a government of the left and one of
    // the right each make their own choice, through the AI's monthly decision.
    const aiChoice = econ => { const h = deserializeGame(saved), d = h.countries[0];
      h.player = h.countries.find(x => x.alive && x.id !== 0).id;
      d.gov = 'democracy'; const p = rulingPartyObj(d); if (p) p.econ = econ; d.treasury = 0;
      for (let i = 0; i < 200 && rescueOpen(d); i++) aiBankRescue(h, d);
      return d.econ.rescue ? d.econ.rescue.choice : null; };
    out.aiLeft = aiChoice(-0.9); out.aiRight = aiChoice(0.9);
    // In the world at large, AI nations face the choice and make it.
    // Four worlds, so that a world whose few crises happen to fall alike (or that has none) does not decide it:
    // banking crises in one small world over 40 years range from none to a dozen, and a run of worlds can
    // happen to answer every crisis alike (all seven crises in the first three were bailouts once the
    // event cadence moved the dice; across six worlds the mix is about two bailouts to one failure).
    let crises = 0, chosen = {}, bad = [];
    for (const seed of ['rescue-world', 'rescue-world-2', 'rescue-world-3', 'rescue-world-5']) {
      const w = createGame(seed, { size: 'small', countries: 12 });
      for (let i = 0; i < 480; i++) { tick(w); w.pending.length = 0;
        for (const x of w.countries) if (x.alive && x.econ && x.econ.rescue && x.econ.rescue.month === w.month) chosen[x.econ.rescue.choice] = (chosen[x.econ.rescue.choice] || 0) + 1; }
      bad = bad.concat(__sane(w));
    }
    out.chosen = chosen; out.bad = bad;
    return out;
  })()`);
  assert(r.offered, 'the player should be asked how to answer the crisis');
  assert(r.opts.length === 3 && r.opts.find(o => o.key === 'fail').cost === 0, 'three options, letting the banks fail costs nothing: ' + JSON.stringify(r.opts));
  assert(r.bail.ok && !r.bail.again && !r.bail.open, 'one choice per crisis: ' + JSON.stringify(r.bail));
  assert(r.bail.spent > 0 && r.bail.months < r.bail.m0 && r.bail.pc === 0 && r.bail.law === 'regulated' && Math.abs(r.bail.owners - 1) < 1e-9, 'a bailout pays, shortens the freeze, keeps the owners whole: ' + JSON.stringify(r.bail));
  assert(r.nat.ok && r.nat.law === 'state' && r.nat.owners < 0.9 && r.nat.months < r.nat.m0 && r.nat.months > r.bail.months, 'nationalizing switches the law and costs the owners their stake: ' + JSON.stringify(r.nat));
  assert(r.fail.ok && r.fail.spent === 0 && r.fail.months === r.fail.m0 && r.fail.pc === 0 && r.fail.owners < 0.9, 'letting the banks fail costs nothing and keeps the full freeze: ' + JSON.stringify(r.fail));
  assert(r.left !== r.right, 'the left and the right should answer the same crisis differently: ' + r.left + ' / ' + r.right);
  // AI governments make more than one kind of choice: staged with the same crisis under a government of the
  // left and of the right (how often each comes up in a few worlds depends on which governments the dice put in
  // power when the crises come: four worlds once gave eleven bailouts and nothing else).
  assert(r.aiLeft && r.aiRight && r.aiLeft === r.left && r.aiRight === r.right && r.aiLeft !== r.aiRight, 'AI governments of the left and the right should choose differently: ' + r.aiLeft + ' / ' + r.aiRight);
  assert(Object.values(r.chosen).reduce((a, b) => a + b, 0) >= 3, 'AI nations should answer their banking crises over 40 years: ' + JSON.stringify(r.chosen));
  assert(r.bad.length === 0, 'the world stays sane: ' + r.bad.join('; '));
});

test('events audit: every event declares its kind, every option plays, and the share of options that change real things does not slip', () => {
  const { audit, summarize } = require('./events-audit');
  const rows = audit(), S = summarize(rows);
  const { run } = loadGame();
  const kinds = run('Object.keys(EVENT_KINDS)');
  for (const r of rows) assert(kinds.includes(r.kind), `event ${r.id} has no known kind (${r.kind})`);
  for (const r of rows) for (const o of r.opts) assert(!o.error, `${r.id} / ${o.label} threw: ${o.error}`);
  // The audit's starting point (November 2026) was 53 of 91 options changing something real in one
  // world; played in three worlds, with the General Strike rebuilt, it is 56–57 (options with chance
  // outcomes can go either way as the worlds change), so the floor keeps a margin of one or two. The events audit raises this; a new event should not lower it.
  // The Ministry Scandal, the flood relief and martial law rebuilt (and the audit seeing the provinces) made it 60.
  // Student Protests rebuilt: 63–64.
  // Socialist Agitation and the Nationalist March rebuilt from the movements (now 93 options): 69.
  // The Inflation Spiral rebuilt from money (94 options): 70. The Economic Boom from the credit cycle (95): 73. The Religious Revival from the religious movement (96): 76. Scientific Breakthrough retired (94): 76.
  // With the world's approaches staged (an asker at war, in famine, afraid of a neighbor, strong enough to demand
  // tribute, wanting our know-how: December 2026), 287 of 288 answers changed something real; with the events
  // added since (321 options), 316. With a real famine staged for the relief and an independent paper for the
  // story that breaks (its denial and its shutdown act on the papers), 318 of 321: the floor keeps a margin of
  // three for answers with chance outcomes and new events. With the services' people in politics (14m step 3) the
  // staged world shifted and 314 pass: the boom's "Ride it" (no effect by design) and the contraband freighter's two
  // answers had counted only through incidental money changes in the staged month; no event changed. Real freight's
  // carriage (14o step 2) leaves it at 314. With buildings wearing out (issue 354) the staged worlds shift again: the
  // emergency's "Extend it another year" (it only schedules the next sitting, by design) no longer counts through
  // incidental money changes, the impeachment vote is survived in all three worlds (a chance outcome), and no nation
  // abroad happened to be researching our breakthrough, so licenses had no buyer; the audit now stages that buyer
  // (techMastered, as for knowHow), which keeps it at 314.
  assert(S.realShare >= 314 / 321 - 1e-9, `only ${(S.realShare * 100).toFixed(1)}% of event options change something real (floor 314 of 321)`);
  for (const id of ['armsPlea', 'mediation', 'commonThreat', 'famineAid', 'tributeDemand', 'knowHow', 'scandalBreaks']) {
    const r = rows.find(x => x.id === id);
    assert(r && r.condHeld && r.opts.every(o => o.kind === 'real'), `the audit should stage ${id} and see every answer change something real: ` + JSON.stringify(r && r.opts.map(o => [o.label, o.kind])));
  }
  // The relief is seen to reach the hungry (the asker's provinces), not only to win goodwill.
  const relief = rows.find(x => x.id === 'famineAid').opts[0];
  assert(relief.real.includes('provinces'), 'the staged famine should let the audit see the relief reach the stricken provinces: ' + JSON.stringify(relief.real));
  const story = rows.find(x => x.id === 'scandalBreaks').opts;
  assert(story[1].real.includes('barons') && story[2].real.includes('barons'), 'denying the story and shutting the papers should act on the papers: ' + JSON.stringify(story.map(o => o.real)));
});

test('famine relief: the money that leaves the giver reaches the hungry, and none is lost or made when the famine has passed', () => {
  const { run } = loadGame();
  const r = run(`(() => {
    const g = createGame('relief-t', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let m = 0; m < 6; m++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0], F = g.countries.find(o => o.alive && o.id !== c.id && !atWarWith(g, o.id, c.id));
    const p = provincesOf(g, F.id).find(q => q.pops && (q.pops.peasants || 0) + (q.pops.laborers || 0) >= 1);
    const wealth = () => provincesOf(g, F.id).reduce((s, q) => s + Object.entries(q.wealth || {}).reduce((a, [t, w]) => a + w * (q.pops[t] || 0), 0), 0);
    const play = () => { const t0 = c.treasury, f0 = F.treasury, w0 = wealth(); resolveEvent(g, { id: 'famineAid', ctx: { from: F.id } }, 0); return { gave: t0 - c.treasury, fGot: F.treasury - f0, landed: (wealth() - w0) / 1e6 / apPl(F) }; };
    p.famine = { since: g.month, cause: 'drought', dead: 0 };
    const during = play();
    p.famine = undefined;
    for (const q of provincesOf(g, F.id)) q.famine = undefined;
    const after = play();
    return { during, after, pl: apPl(c) };
  })()`);
  assert(r.during.gave > 0, 'the giver pays for the relief: ' + JSON.stringify(r));
  assert(Math.abs(r.during.fGot) < 1e-9, 'the stricken government passes on all it received, no more and no less: ' + JSON.stringify(r));
  assert(Math.abs(r.during.landed - r.during.gave / r.pl) < 1e-6 * Math.max(1, r.during.gave), 'what the giver paid lands in the hungry\'s savings: ' + JSON.stringify(r));
  assert(r.after.gave === 0 && r.after.fGot === 0 && Math.abs(r.after.landed) < 1e-12, 'with the famine over, no money moves: ' + JSON.stringify(r));
});

test('national goals journal: goals come from the numbers, pledges are kept or broken, and AI nations keep journals too', () => {
  const { run } = loadGame();
  const r = run(`(() => {
    const g = createGame('journal-t', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let m = 0; m < 12; m++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0];
    // A goal offered when the numbers call for it: unrest high, so "Restore order" is a candidate.
    c.unrest = 60; const cands = journalCandidates(g, c);
    ensureJournal(c).last = -1e9; ensureJournal(c).active = [];
    const ev = eventById('goalProposed');
    const ctx = Object.assign({}, ev.setup(g, c, { goal: 'order' }), { goal: 'order', _setup: true });
    presentEvent(g, c, ev, ctx);
    const item = g.pending.filter(p => p.type === 'event').pop();
    const police0 = c.policy.police;
    resolveEvent(g, item, 1); // pledge it and act at once: more police
    const e = c.journal.active.find(x => x.kind === 'order');
    // Met: the target holds for the months it must, and the pledge pays.
    const L0 = c.legitimacy, M0 = mandateOf(g, c);
    c.unrest = 5; for (let k = 0; k < JOURNAL.HOLD; k++) { tickJournal(g, c); c.unrest = 5; }
    const met = c.journal.done.find(x => x.uid === e.uid);
    const L1 = c.legitimacy, M1 = mandateOf(g, c), asked = g.pending.some(p => p.type === 'event' && p.id === 'goalMet');
    g.pending.length = 0;
    // Missed: a pledged goal past its deadline costs legitimacy and puts the blame to the player.
    const e2 = newGoal(g, c, 'literacy', true); e2.until = g.month; const L2 = c.legitimacy;
    tickJournal(g, c);
    const missed = c.journal.done.find(x => x.uid === e2.uid), L3 = c.legitimacy, blame = g.pending.some(p => p.type === 'event' && p.id === 'goalMissed');
    g.pending.length = 0;
    // A quiet goal missed costs nothing and asks nothing.
    const e3 = newGoal(g, c, 'prosperity', false); e3.until = g.month; const L4 = c.legitimacy; tickJournal(g, c);
    const quietAsk = g.pending.some(p => p.type === 'event' && p.id === 'goalMissed'), L5 = c.legitimacy;
    // Ten years on, AI nations have journals of their own.
    for (let m = 0; m < 120; m++) { tick(g); g.pending.length = 0; }
    const ai = g.countries.filter(o => o.alive && o.id !== 0 && o.journal && (o.journal.active.length + o.journal.done.length) > 0).length;
    const view = journalView(g, c);
    return { cands, police: c.policy.police > police0 || police0 >= POLICY_LIMITS.police.max, met: !!(met && met.met), L0, L1, M0, M1, asked, missed: !!(missed && missed.met === false), L2, L3, blame, quietAsk, L4, L5, ai, view: view.active.length + view.done.length > 0 };
  })()`);
  assert(r.cands.includes('order'), 'high unrest should call for "Restore order": ' + JSON.stringify(r.cands));
  assert(r.police, 'pledging with action should raise police spending');
  assert(r.met && r.asked, 'a goal whose target holds is met and the player is asked how to mark it: ' + JSON.stringify(r));
  assert(r.L1 > r.L0 && r.M1 > r.M0, 'a pledge kept raises legitimacy and the mandate: ' + JSON.stringify(r));
  assert(r.missed && r.L3 < r.L2 && r.blame, 'a pledge broken costs legitimacy and asks who takes the blame: ' + JSON.stringify(r));
  assert(!r.quietAsk && r.L5 === r.L4, 'a quiet goal missed costs nothing: ' + JSON.stringify(r));
  assert(r.ai >= 2, 'AI nations should keep journals too: ' + r.ai);
  assert(r.view, 'the journal view should list the goals');
});

test('ambitions: a nation doing well is offered goals to reach for, a rung met opens the next, a missed one a humbler goal', () => {
  const { run } = loadGame();
  const r = run(`(() => {
    const g = createGame('ambition-t', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let m = 0; m < 24; m++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0];
    // Doing well: ambitions are among the candidates; in trouble they are not.
    c.stability = 70; c.unrest = 5; c.growthAvg = 0.02; c.econ.unemployment = 0.02;
    // and prices steady (this world's own inflation depends on its path).
    if (c.hist && c.hist.pl) c.hist.pl = c.hist.pl.map(() => 1);
    const thriving = journalThriving(g, c), good = journalCandidates(g, c).filter(k => NATION_GOALS[k].ambition);
    const st = c.stability; c.stability = 20; const bad = journalCandidates(g, c).filter(k => NATION_GOALS[k].ambition); c.stability = st;
    // A rung: literacy met opens the universities, which the goalMet choice offers to pledge at once.
    const J = ensureJournal(c); J.active = []; J.cool = {};
    const lit = newGoal(g, c, 'literacy', true); lit.target = 0; tickJournal(g, c); tickJournal(g, c); tickJournal(g, c);
    const reached = J.reached.literacy != null;
    const item = g.pending.filter(p => p.type === 'event' && p.id === 'goalMet').pop();
    const opts = item ? eventOptions(g, c, item) : [], rung = opts.find(o => /next rung/.test(o.o.label));
    if (rung) resolveEvent(g, item, rung.i);
    const uni = J.active.find(e => e.kind === 'universities');
    g.pending.length = 0;
    // An ambition missed costs less than a goal missed, and offers a humbler goal.
    J.active = [];
    const a = newGoal(g, c, 'rails', true); a.target = 2; a.until = g.month; const L0 = c.legitimacy; tickJournal(g, c); const lost = L0 - c.legitimacy;
    const miss = g.pending.filter(p => p.type === 'event' && p.id === 'goalMissed').pop();
    const mo = miss ? eventOptions(g, c, miss) : [], humble = mo.find(o => /humbler/.test(o.o.label));
    if (humble) resolveEvent(g, miss, humble.i);
    const h = J.active.find(e => e.kind === 'rails');
    // A rival is named and measured.
    const rid = journalPickRival(g, c), viewNext = journalView(g, c).active.some(x => x.ambition && x.next.length);
    // A rival destroyed is not overtaken: the ambition lapses, with no reward.
    const other = g.countries.find(o => o.alive && o.id !== c.id);
    J.active = []; const rv = newGoal(g, c, 'rival', true, { arg: other.id }); const L1 = c.legitimacy;
    other.alive = false; tickJournal(g, c); other.alive = true;
    const lapsed = !!(J.done[0] && J.done[0].uid === rv.uid && J.done[0].lapsed && !J.done[0].met) && c.legitimacy === L1;
    return { thriving, good, bad, reached, rung: !!rung, uni: !!uni, lost, humble: !!humble, h: h ? { humbler: h.humbler, target: h.target } : null, rid, lapsed, pledge: JOURNAL.PLEDGE_LEGIT, viewNext };
  })()`);
  assert(r.thriving && r.good.length > 0, 'a thriving nation should be offered ambitions: ' + JSON.stringify(r));
  assert(r.bad.length === 0, 'a nation in trouble is not offered fresh ambitions: ' + JSON.stringify(r.bad));
  assert(r.reached && r.rung && r.uni, 'literacy met should open the universities as the next rung: ' + JSON.stringify(r));
  assert(r.lost > 0 && r.lost < r.pledge, 'a missed ambition costs legitimacy, but less than a broken goal: ' + r.lost);
  assert(r.humble && r.h && r.h.humbler && r.h.target < 2, 'a missed ambition offers a humbler goal: ' + JSON.stringify(r.h));
  assert(r.lapsed, 'a rival destroyed makes the ambition lapse, without reward');
  assert(r.viewNext, 'the journal view marks ambitions and the rung each leads to');
});

test('religious revival: it fires from a large, radical religious movement, and its answers act on the movement and the law', () => {
  const { run } = loadGame();
  const r = run(`(() => {
    const g = createGame('revival-ev', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let m = 0; m < 24; m++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0], ev = EVENTS.find(e => e.id === 'revival');
    if (c.gov === 'theocracy') changeGovernment(g, c, 'constMonarchy', 'reform', { keepLeader: true });
    const M = c.movements.clerical; M.support = 2; M.radicalism = 20;
    const quiet = ev.cond(g, c);
    M.support = 15; M.radicalism = 60; c.flags.clericalSchools = false; c.laws.church = 'tolerant'; c.reform = null;
    const fires = ev.cond(g, c), text = ev.text(g, c);
    const saved = serializeGame(g);
    const play = label => {
      const h = deserializeGame(saved); h.pending.length = 0; const d = h.countries[0], N = d.movements.clerical;
      const i = ev.options.findIndex(o => o.label.startsWith(label));
      resolveEvent(h, { id: 'revival', ctx: {} }, i);
      return { rad: N.radicalism - 60, sup: N.support - 15, schools: !!d.flags.clericalSchools, reform: d.reform && d.reform.cat + ':' + d.reform.opt };
    };
    return { quiet, fires, text, schools: play('Give'), preach: play('Let them'), apart: play('Keep') };
  })()`);
  assert(!r.quiet && r.fires, 'only a large, radical movement brings the revival');
  assert(/speaks for 15%/.test(r.text) && /schools/.test(r.text), 'the text names the movement and its demand: ' + r.text);
  assert(r.schools.schools && r.schools.rad < 0, 'meeting the demand hands the schools to the clergy and calms the movement: ' + JSON.stringify(r.schools));
  assert(r.preach.rad < 0 && r.preach.sup > 0 && !r.preach.schools, 'letting them preach cools and grows the movement: ' + JSON.stringify(r.preach));
  assert(r.apart.rad > 0 && r.apart.reform === 'church:secular', 'keeping church and state apart rebuffs the movement and puts a secular bill forward: ' + JSON.stringify(r.apart));
});

test('economic boom: it fires in the boom phase of the credit cycle, and its answers act on the banks, the tax and public works', () => {
  const { run } = loadGame();
  const r = run(`(() => {
    const g = createGame('boom-ev', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let m = 0; m < 24; m++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0], ev = EVENTS.find(e => e.id === 'boom');
    const agree = g.countries.filter(x => x.alive).every(x => ev.cond(g, x) === (cyclePhase(x) === 'boom'));
    c.laws.banking = 'unregulated'; c.reform = null; c.policy.tax = 0.25; c.policy.infrastructure = 3;
    c.econ.gap = 0.06; const text = ev.text(g, c);
    const saved = serializeGame(g);
    const play = label => {
      const h = deserializeGame(saved); h.pending.length = 0; const d = h.countries[0];
      const i = ev.options.findIndex(o => o.label.startsWith(label));
      resolveEvent(h, { id: 'boom', ctx: {} }, i);
      return { tax: d.policy.tax, inf: d.policy.infrastructure, reform: d.reform && d.reform.cat + ':' + d.reform.opt };
    };
    return { agree, text, rein: play('Rein in'), save: play('Save'), build: play('Build'), ride: play('Ride') };
  })()`);
  assert(r.agree, 'the boom fires exactly in the boom phase of the cycle');
  assert(/6% above its trend/.test(r.text) && /free banking/.test(r.text), 'the text says how hot the economy runs and what the banks may do: ' + r.text);
  assert(r.rein.reform === 'banking:regulated', 'reining in the banks puts a bill forward: ' + JSON.stringify(r.rein));
  assert(Math.abs(r.save.tax - 0.27) < 1e-9 && r.save.inf === 3, 'saving the windfall raises the tax 2 points: ' + JSON.stringify(r.save));
  assert(Math.abs(r.build.inf - 4) < 1e-9 && r.build.tax === 0.25, 'building raises infrastructure by 1% of GDP: ' + JSON.stringify(r.build));
  assert(r.ride.tax === 0.25 && r.ride.inf === 3 && !r.ride.reform, 'riding it changes nothing: ' + JSON.stringify(r.ride));
});

test('inflation spiral: it fires from real inflation, says what drives it, and its answers act on money and the budget', () => {
  const { run } = loadGame();
  const r = run(`(() => {
    const g = createGame('inflation-ev', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let m = 0; m < 24; m++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0], ev = EVENTS.find(e => e.id === 'inflation');
    const calm = inflationYoY(c) < INFLATION_SPIRAL ? ev.cond(g, c) : null;
    // Run the presses: a state money supply growing 40% a year, printing for a deficit.
    c.laws.monetary = 'state'; c.policy.moneyGrowth = 40; c.policy.monetize = true;
    for (let m = 0; m < 18 && inflationYoY(c) < INFLATION_SPIRAL; m++) { c.policy.moneyGrowth = 40; tick(g); g.pending.length = 0; }
    const hot = inflationYoY(c), fires = ev.cond(g, c), text = ev.text(g, c);
    const saved = serializeGame(g);
    const play = label => {
      const h = deserializeGame(saved); h.pending.length = 0; const d = h.countries[0];
      const i = ev.options.findIndex(o => o.label.startsWith(label));
      const w0 = d.policy.welfare;
      resolveEvent(h, { id: 'inflation', ctx: {} }, i);
      return { mg: d.policy.moneyGrowth, mon: d.policy.monetize, dw: d.policy.welfare - w0 };
    };
    return { calm, hot, fires, text, tight: play('Tighten'), aust: play('Austerity'), wait: play('Let it run') };
  })()`);
  assert(r.calm === null || r.calm === false, 'no spiral without inflation');
  assert(r.hot >= 0.10 && r.fires, 'printing money brings the spiral: ' + r.hot);
  assert(/Prices have risen \d+% in a year/.test(r.text) && /money supply/.test(r.text), 'the text says how fast and what drives it: ' + r.text);
  assert(r.tight.mg <= 36 && r.tight.mon === false, 'tightening slows the money supply and stops the presses: ' + JSON.stringify(r.tight));
  assert(Math.abs(r.aust.dw + 2) < 1e-9, 'austerity cuts welfare by 2 points: ' + JSON.stringify(r.aust));
  assert(r.wait.mg === 40 && r.wait.mon === true && r.wait.dw === 0, 'letting it run changes nothing: ' + JSON.stringify(r.wait));
});

test('student protests: heard, the liberal movement cools; dispersed, it radicalizes; promised reforms, a bill goes forward', () => {
  const { run } = loadGame();
  const r = run(`(() => {
    const g = createGame('students-test', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let m = 0; m < 24; m++) { tick(g); g.pending.length = 0; }
    const saved = serializeGame(g);
    const play = i => {
      const h = deserializeGame(saved); h.pending.length = 0; const c = h.countries[0];
      c.laws.press = 'licensed'; c.reform = null; const L = c.movements.liberal; const rad = L.radicalism, sup = L.support;
      resolveEvent(h, { id: 'students', ctx: {} }, i);
      return { rad: L.radicalism - rad, sup: L.support - sup, reform: c.reform && c.reform.cat + ':' + c.reform.opt };
    };
    return [play(0), play(1), play(2)];
  })()`);
  assert(r[0].rad < 0 && r[0].sup > 0 && !r[0].reform, 'allowing the protests grows and cools the liberal movement: ' + JSON.stringify(r[0]));
  assert(r[1].rad > 0 && !r[1].reform, 'dispersing them radicalizes it: ' + JSON.stringify(r[1]));
  assert(r[2].reform === 'press:free', 'promising reforms puts a free-press bill forward: ' + JSON.stringify(r[2]));
});

test('socialist agitation and nationalist marches come from the movements and act on them', () => {
  const { run } = loadGame();
  const r = run(`(() => {
    const g = createGame('agitation-test', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let m = 0; m < 24; m++) { tick(g); g.pending.length = 0; }
    const c0 = g.countries[0];
    if (c0.gov === 'communist' || c0.gov === 'fascist') c0.gov = 'democracy';
    const saved = serializeGame(g);
    // A quiet movement: no event. A large, radical one: the event can fire.
    const fires = (k, id) => { const h = deserializeGame(saved), c = h.countries[0]; const m = c.movements[k];
      m.support = 2; m.radicalism = 20; const quiet = eventById(id).cond(h, c);
      m.support = 15; m.radicalism = 60; return { quiet, loud: eventById(id).cond(h, c) }; };
    const play = (k, id, i) => {
      const h = deserializeGame(saved); h.pending.length = 0; const c = h.countries[0], m = c.movements[k];
      m.support = 15; m.radicalism = 60; c.reform = null; c.laws.labor = 'none'; c.laws.pensions = 'none'; c.laws.unemployment = 'none'; c.policy.welfare = 5; c.policy.military = 2;
      const avail = eventById(id).options.map(o => !o.cond || o.cond(h, c, {}));
      h.countries[0].policy.police = Math.max(h.countries[0].policy.police, 2);
      resolveEvent(h, { id, ctx: {} }, i);
      // A ban is enforced by a crackdown over months (crackdown.js).
      for (let n = 0; n < 14 && c.crackdown; n++) tickCrackdownOp(h, c);
      return { avail, sup: m.support - 15, rad: m.radicalism - 60, angry: m.angry || 0, reform: c.reform && c.reform.cat + ':' + c.reform.opt, welfare: c.policy.welfare, military: c.policy.military, pensions: c.laws.pensions };
    };
    return { ag: fires('labor', 'agitation'), mr: fires('nationalist', 'march'),
      a: [0, 1, 2].map(i => play('labor', 'agitation', i)), n: [0, 1, 2].map(i => play('nationalist', 'march', i)) };
  })()`);
  assert(!r.ag.quiet && r.ag.loud && !r.mr.quiet && r.mr.loud, 'the events fire from the movement, not from opinion alone: ' + JSON.stringify([r.ag, r.mr]));
  assert(r.a[0].reform === 'labor:unions' && r.a[0].rad < 0, 'a bill for free unions goes forward and the movement cools: ' + JSON.stringify(r.a[0]));
  assert(r.a[1].pensions === 'contributory' && r.a[1].rad < 0 && r.a[1].sup < 0, 'meeting the demand enacts the next social law (contributory pensions) and calms the movement: ' + JSON.stringify(r.a[1]));
  assert(r.a[2].sup < 0 && r.a[2].angry > 0 && !r.a[2].reform, 'a ban shrinks the movement and angers it: ' + JSON.stringify(r.a[2]));
  assert(r.n[0].sup > 0 && r.n[0].rad < 0, 'tolerated, the marchers grow but cool: ' + JSON.stringify(r.n[0]));
  assert(r.n[1].military >= 5, 'meeting the nationalist demand raises military spending: ' + JSON.stringify(r.n[1]));
  assert(r.n[2].sup < 0 && r.n[2].angry > 0, 'banning the paramilitaries shrinks and angers the movement: ' + JSON.stringify(r.n[2]));
});

test('a flood left to the homeless embitters the stricken province', () => {
  const r = run(`(() => {
    const g = createGame('flood-bitter', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0], ev = eventById('disaster'), ctx = ev.setup(g, c), p = g.world.provinces[ctx.prov];
    if (p.grievance == null) p.grievance = 0.1;
    const g0 = p.grievance; ev.options[1].run(g, c, ctx);
    return { before: g0, after: p.grievance, want: Math.min(1, g0 + FLOOD.BITTER / 100) };
  })()`);
  assert(Math.abs(r.after - r.want) < 1e-9 && r.after > r.before, 'minimal relief raises the stricken province\'s grievance: ' + JSON.stringify(r));
});

test('the court spends in the capital: a royal wedding and the heir\'s debts land in real people\'s savings', () => {
  const r = run(`(() => {
    const g = createGame('court', { size: 'small', countries: 8 }); setPlayer(g, 0);
    tick(g); g.pending.length = 0;
    const c = g.countries[0], p = g.world.provinces[c.capital];
    const sav = ts => ts.reduce((s, t) => s + (p.wealth[t] || 0) * (p.pops[t] || 0), 0);
    const ev = eventById('royalWedding'), heir = eventById('heirTrouble');
    const w0 = sav(['workers', 'clerks', 'laborers']), t0 = c.treasury;
    const msg = ev.options[0].run(g, c, {});
    const w1 = sav(['workers', 'clerks', 'laborers']);
    const l0 = sav(['laborers']); ev.options[1].run(g, c, {}); const l1 = sav(['laborers']);
    const k0 = sav(['capitalists', 'landowners', 'clerks']); heir.options[0].run(g, c, {}); const k1 = sav(['capitalists', 'landowners', 'clerks']);
    return { spent: (w1 - w0) / 1e6, want: 0.004 * (c.gdpNom || c.gdp), alms: l1 > l0, paid: k1 > k0, msg, treasuryUntouched: c.treasury === t0 };
  })()`);
  assert(Math.abs(r.spent - r.want) < r.want * 1e-6, `the lavish ceremony's money should reach the capital's people (${r.spent} of ${r.want})`);
  assert(r.alms, "a modest affair should give alms to the capital's poor");
  assert(r.paid, "paying the heir's debts should pay the capital's moneylenders");
  assert(r.treasuryUntouched, "the treasury is charged by the option's cost, not again by where the money goes");
  assert(/tailors/.test(r.msg), 'the answer should say where the money went');
});

test('a flood destroys homes and businesses, relief rebuilds them; a scandal goes through the minister; martial law is the emergency', () => {
  const { run } = loadGame();
  const r = run(`(() => {
    const g = createGame('flood-test', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let m = 0; m < 24; m++) { tick(g); g.pending.length = 0; }
    const saved = serializeGame(g);
    const flood = i => {
      const h = deserializeGame(saved); h.pending.length = 0; const c = h.countries[0];
      const homes = () => provincesOf(h, 0).reduce((s, p) => s + (p.housing || 0), 0);
      const levels = () => provincesOf(h, 0).reduce((s, p) => s + p.buildings.reduce((t, b) => t + b.level, 0), 0);
      const h0 = homes(), l0 = levels();
      presentEvent(h, c, eventById('disaster'), {});
      const item = h.pending.find(x => x.type === 'event' && x.id === 'disaster');
      const h1 = homes(), l1 = levels(), t0 = c.treasury;
      resolveEvent(h, item, i);
      return { lost: (h0 - h1) / h0, closed: l0 - l1, back: homes() - h1, want: item.ctx.lost, paid: t0 - c.treasury, cost: item.ctx.cost, text: item.text };
    };
    const scandal = i => {
      const h = deserializeGame(saved); h.pending.length = 0; const c = h.countries[0];
      c.corruption = 40; const m = scandalMinister(c); if (!m) return null;
      presentEvent(h, c, eventById('scandal'), {});
      const item = h.pending.find(x => x.type === 'event' && x.id === 'scandal');
      const sched = (h.scheduled || []).length;
      resolveEvent(h, item, i);
      return { min: item.ctx.min === m.id, inCabinet: !!postOf(c, m), sched: (h.scheduled || []).length - sched };
    };
    const martial = gov => {
      const h = deserializeGame(saved); h.pending.length = 0; const c = h.countries[0];
      changeGovernment(h, c, gov, 'reform', { keepLeader: true }); h.pending.length = 0; c.emergency = false;
      const police = c.policy.police;
      resolveEvent(h, { id: 'assassination', ctx: {} }, 0);
      return { emergency: c.emergency, police: c.policy.police - police, exception: (h.scheduled || []).some(x => x.id === 'exception') };
    };
    return { relief: flood(0), minimal: flood(1), fire: scandal(0), cover: scandal(1), dem: martial('democracy'), aut: martial('junta') };
  })()`);
  assert(r.relief.lost > 0.001 && r.relief.lost < 0.2 && r.relief.closed >= 0, 'a flood should destroy some of the nation\'s homes: ' + JSON.stringify(r.relief));
  assert(Math.abs(r.relief.back - r.relief.want) < 1e-6 && r.relief.paid > 0 && Math.abs(r.relief.paid - r.relief.cost) < 1e-9, 'full relief rebuilds the lost homes and the treasury pays: ' + JSON.stringify(r.relief));
  assert(r.minimal.back === 0 && r.minimal.paid === 0, 'minimal relief rebuilds nothing and costs nothing: ' + JSON.stringify(r.minimal));
  assert(/lost their homes/.test(r.relief.text), 'the text says how many lost their homes: ' + r.relief.text);
  if (r.fire) assert(r.fire.min && !r.fire.inCabinet, 'firing the minister empties their post: ' + JSON.stringify(r.fire));
  if (r.cover) assert(r.cover.min && r.cover.inCabinet, 'a cover-up keeps the minister: ' + JSON.stringify(r.cover));
  assert(r.dem.emergency && r.dem.exception && r.dem.police === 0, 'martial law in a democracy is the state of emergency, with parliament asked later: ' + JSON.stringify(r.dem));
  assert(!r.aut.emergency && r.aut.police > 0, 'martial law in a junta enlarges the police: ' + JSON.stringify(r.aut));
});

test('the general strike acts on wages and savings, not on the treasury', () => {
  const { run } = loadGame();
  const r = run(`(() => {
    const play = i => {
      const g = createGame('strike-test', { size: 'small', countries: 8 }); setPlayer(g, 0);
      for (let m = 0; m < 24; m++) { tick(g); g.pending.length = 0; }
      const c = g.countries[0], E = c.econ;
      const savings = () => provincesOf(g, 0).reduce((s, p) => s + ((p.wealth && p.wealth.workers) || 0) * ((p.pops && p.pops.workers) || 0), 0);
      const b = { w: E.wIdx, t: c.treasury, s: savings(), rad: c.movements.labor.radicalism };
      resolveEvent(g, { id: 'strike', ctx: {} }, i);
      return { w: E.wIdx / b.w, t: c.treasury - b.t, s: savings() / b.s, rad: c.movements.labor.radicalism - b.rad };
    };
    return [play(0), play(1), play(2)];
  })()`);
  assert(Math.abs(r[0].w - 1.04) < 1e-9 && r[0].t === 0, 'raising wages should raise pay 4% and cost the treasury nothing: ' + JSON.stringify(r[0]));
  assert(r[1].w === 1 && r[1].rad > 0, 'breaking the strike should raise no pay and radicalize the labour movement: ' + JSON.stringify(r[1]));
  assert(Math.abs(r[2].w - 1.02) < 1e-9 && r[2].s < 1, 'waiting it out should cost the strikers savings and end in a 2% raise: ' + JSON.stringify(r[2]));
});

test('AI nations face the everyday events too, and decide by their politics', () => {
  const r = run(`(() => {
    const g = createGame('ai-events', { size: 'small', countries: 12 });
    const seen = {}, strike = { left: {}, right: {} }, keep = resolveEventFor;
    resolveEventFor = (game, c, ev, i, ctx) => {
      if (!ev.journal && !ev.stirring) seen[ev.id] = (seen[ev.id] || 0) + 1; // the journal's goals and the silent systems' choices are their own systems (journal.js, stirrings.js), counted apart
      if (ev.id === 'strike') { const side = c.ideo.econ < -0.2 ? 'left' : c.ideo.econ > 0.2 ? 'right' : null; if (side) strike[side][i] = (strike[side][i] || 0) + 1; }
      return keep(game, c, ev, i, ctx);
    };
    // A rare event (a general strike comes about three times in 30 years in a world) can miss a world by chance:
    // for the five named below, note also whether an AI nation met its condition, so the event could be drawn.
    const named = ['strike', 'ministerScandal', 'border', 'summit', 'petition'], open = {};
    for (let m = 0; m < 360; m++) { tick(g); g.pending.length = 0;
      if (m % 6 === 0) for (const id of named) { const e = eventById(id); if (!open[id] && e) for (const c of g.countries) if (c.alive && c.id !== g.player && c.econ) { try { if (!e.cond || e.cond(g, c)) { open[id] = true; break; } } catch (err) {} } } }
    resolveEventFor = keep;
    const drawable = named.filter(id => open[id] && (AI_EVENTS.includes(id) || EVENTS_MORE_AI.includes(id)));
    // How strike options weigh for a left-wing union government and a right-wing authoritarian one.
    const ev = eventById('strike'), c = g.countries.find(x => x.alive);
    const weigh = (econ, auth, labor) => { const save = [c.ideo.econ, c.ideo.auth, c.laws.labor]; c.ideo.econ = econ; c.ideo.auth = auth; c.laws.labor = labor;
      const w = ev.options.map((o, i) => aiOptionWeight(g, c, ev, o, i)); [c.ideo.econ, c.ideo.auth, c.laws.labor] = save; return w; };
    return { seen, drawable, flatOnly: AI_EVENTS.filter(id => ['assassination', 'inflation', 'techBreakthrough', 'contrabandShip'].includes(id)),
      onceOrTriggered: AI_EVENTS.filter(id => { const e = eventById(id); return !e || e.once || e.triggered; }),
      newer: EVENTS_MORE_AI.filter(id => seen[id] > 0).length,
      left: weigh(-0.7, -0.3, 'unions'), right: weigh(0.6, 0.6, 'none'), bad: __sane(g) };
  })()`);
  const total = Object.values(r.seen).reduce((a, b) => a + b, 0);
  assert(r.flatOnly.length === 0, 'AI nations should not get events whose options are only flat numbers: ' + r.flatOnly.join(', '));
  assert(r.onceOrTriggered.length === 0, 'AI nations draw no once-per-world or follow-up-only events at random: ' + r.onceOrTriggered.join(', '));
  assert(r.newer >= 5, 'AI nations should face the newer events too: ' + r.newer + ' of them in 30 years');
  const named = ['strike', 'ministerScandal', 'border', 'summit', 'petition'];
  for (const id of named) assert(r.seen[id] > 0 || r.drawable.includes(id), `no AI nation faced or could have faced ${id} in 30 years: ` + JSON.stringify(r.seen));
  assert(named.filter(id => r.seen[id] > 0).length >= 4, 'AI nations should face nearly all of the named everyday events in 30 years: ' + JSON.stringify(r.seen));
  assert(total > 150 && total < 900, 'AI events should come about once a year per nation, plus the crises: ' + total);
  assert(r.left[0] > r.left[1] && r.right[1] > r.right[0], 'the left raises wages, the authoritarian right breaks the strike: ' + JSON.stringify(r));
  assert(r.bad.length === 0, 'the world stays sane: ' + r.bad.join('; '));
});

test('the academy\'s breakthrough comes from the research base, and gains months of the nation\'s own research', () => {
  const r = run(`(() => {
    const g = createGame('academy1', { size: 'small', countries: 8 }); setPlayer(g, 0); const c = g.countries[0];
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const ev = eventById('breakthrough');
    if (!c.research.current) c.research.current = Object.keys(TECHS).find(t => !hasTech(c, t));
    c.uni = 0.01; c.policy.education = 4; const poor = ev.cond(g, c, {});
    c.uni = 0.04; c.policy.education = 2; const unfunded = ev.cond(g, c, {});
    c.policy.education = 4; const rich = ev.cond(g, c, {});
    const p0 = c.research.progress, rate = researchRate(c);
    ev.options[0].run(g, c, {});
    const gained = c.research.progress - p0;
    return { poor, unfunded, rich, gained, want: rate * ACADEMY.FUND, inAI: AI_EVENTS.includes('breakthrough') };
  })()`);
  assert(!r.poor && !r.unfunded && r.rich, 'a breakthrough needs graduates and a schools budget: ' + JSON.stringify(r));
  assert(Math.abs(r.gained - r.want) < 1e-6 && r.gained > 0, 'funding the laboratory gains months of our own research: ' + JSON.stringify(r));
  assert(r.inAI, 'AI nations face the rebuilt breakthrough');
});

test('AI governments answer the older everyday events by their politics and their leader', () => {
  const r = run(`(() => {
    const g = createGame('aiw3', { size: 'small', countries: 8 }); const c = g.countries.find(x => x.alive);
    const weigh = (id, auth, gov, traits) => { const ev = eventById(id), save = [c.ideo.auth, c.gov, c.leader.traits]; c.ideo.auth = auth; if (gov) c.gov = gov; c.leader.traits = traits || [];
      const w = ev.options.map((o, i) => aiOptionWeight(g, c, ev, o, i, {})); [c.ideo.auth, c.gov, c.leader.traits] = save; return w; };
    return { oppL: weigh('opposition', -0.7, 'democracy'), oppA: weigh('opposition', 0.9, 'junta', ['paranoid']),
      borderD: weigh('border', -0.3, 'democracy', ['diplomat']), borderM: weigh('border', 0.7, 'junta', ['militarist']),
      scandalH: weigh('scandal', 0, 'democracy', ['honest']), scandalC: weigh('scandal', 0.5, 'junta', ['corrupt']),
      maniL: weigh('manifesto', -0.7, 'democracy'), maniA: weigh('manifesto', 0.9, 'junta', ['paranoid']) };
  })()`);
  const top = w => w.indexOf(Math.max(...w)), S = JSON.stringify;
  assert(top(r.oppL) === 0 && top(r.oppA) !== 0, 'a liberal democracy lets the opposition rise, a paranoid junta does not: ' + S([r.oppL, r.oppA]));
  assert(top(r.borderD) === 1 && top(r.borderM) === 2, 'a diplomat lets the incident go, a militarist mobilizes: ' + S([r.borderD, r.borderM]));
  assert(top(r.scandalH) === 0 && top(r.scandalC) === 1, 'an honest leader fires the minister, a corrupt one covers it up: ' + S([r.scandalH, r.scandalC]));
  assert(top(r.maniL) === 1 && top(r.maniA) === 0, 'a liberal democracy opens a dialogue, a paranoid junta arrests the author: ' + S([r.maniL, r.maniA]));
});

test('AI courts and cabinets answer the royal wedding, the heir, the spy ring, a resigning minister and the great debate by their situation', () => {
  const r = run(`(() => {
    const g = createGame('aiw4', { size: 'small', countries: 8 }); const c = g.countries.find(x => x.alive), o = g.countries.find(x => x.alive && x.id !== c.id);
    const gdp = c.gdpNom || c.gdp;
    const weigh = (id, set, ctx) => { const ev = eventById(id), save = { auth: c.ideo.auth, gov: c.gov, traits: c.leader.traits, treasury: c.treasury, legit: c.legitimacy, debt: c.debt, rel: c.relations[o.id], growth: c.growthAvg, cha: c.leader.skills.cha };
      set(); const w = ev.options.map((x, i) => aiOptionWeight(g, c, ev, x, i, ctx || {}));
      Object.assign(c.ideo, { auth: save.auth }); c.gov = save.gov; c.leader.traits = save.traits; c.treasury = save.treasury; c.legitimacy = save.legit; c.debt = save.debt; c.relations[o.id] = save.rel; c.growthAvg = save.growth; c.leader.skills.cha = save.cha; return w; };
    return {
      wedRich: weigh('royalWedding', () => { c.gov = 'absMonarchy'; c.treasury = 0.2 * gdp; c.legitimacy = 40; c.debt = Object.assign({}, c.debt, { crisis: 0 }); }),
      wedPoor: weigh('royalWedding', () => { c.gov = 'constMonarchy'; c.treasury = -1.2 * gdp; c.legitimacy = 70; c.debt = Object.assign({}, c.debt, { crisis: 6 }); }),
      heirM: weigh('heirTrouble', () => { c.ideo.auth = 0.8; c.gov = 'junta'; c.leader.traits = []; c.treasury = -0.5 * gdp; }),
      heirC: weigh('heirTrouble', () => { c.ideo.auth = 0; c.gov = 'absMonarchy'; c.leader.traits = ['corrupt']; c.treasury = 0.2 * gdp; }),
      spyRival: weigh('spy', () => { c.ideo.auth = 0.6; c.leader.traits = []; c.relations[o.id] = -40; }, { other: o.id }),
      spyFriend: weigh('spy', () => { c.ideo.auth = -0.5; c.leader.traits = []; c.relations[o.id] = 50; }, { other: o.id }),
      spyCunning: weigh('spy', () => { c.ideo.auth = 0; c.gov = 'junta'; c.leader.traits = ['cunning']; c.relations[o.id] = 0; }, { other: o.id }),
      debWin: weigh('debate', () => { c.leader.skills.cha = 10; c.growthAvg = -0.002; }, {}),
      debLose: weigh('debate', () => { c.leader.skills.cha = 1; c.growthAvg = -0.002; }, {}),
    };
  })()`);
  const top = w => w.indexOf(Math.max(...w)), S = JSON.stringify;
  assert(top(r.wedRich) === 0 && top(r.wedPoor) === 1, 'a rich crown short of legitimacy celebrates, an indebted one keeps it modest: ' + S([r.wedRich, r.wedPoor]));
  assert(top(r.heirM) === 1 && top(r.heirC) === 0 && Math.max(...r.heirM.slice(2), ...r.heirC.slice(2)) < 0.5, 'a martial court sends the heir to the academy, a corrupt one pays; none lets the heir be: ' + S([r.heirM, r.heirC]));
  assert(top(r.spyRival) === 0 && top(r.spyFriend) === 2 && top(r.spyCunning) === 1, 'a rival is expelled, a friend\'s spies are traded back, a cunning ruler plays them: ' + S([r.spyRival, r.spyFriend, r.spyCunning]));
  if (r.debWin.length === 3) assert(top(r.debWin) === 0 && top(r.debLose) === 2, 'a leader who would win attacks, one who would lose on a bad record declines: ' + S([r.debWin, r.debLose]));
});

test('AI governments weigh what a lasting spending rise in an event answer costs: the left with money spends, the right in debt does not', () => {
  const r = run(`(() => {
    const g = createGame('aiw5', { size: 'small', countries: 8 }); const c = g.countries.find(x => x.alive), gdp = c.gdpNom || c.gdp;
    c.policy.health = 1; c.policy.welfare = 4; c.policy.infrastructure = 2;
    const weigh = (id, econ, treasury, crisis) => { const ev = eventById(id), save = [c.ideo.econ, c.treasury, c.debt];
      c.ideo.econ = econ; c.treasury = treasury * gdp; c.debt = Object.assign({}, c.debt, { crisis });
      const w = ev.options.map((o, i) => aiOptionWeight(g, c, ev, o, i, {})); [c.ideo.econ, c.treasury, c.debt] = save; return w; };
    return { choleraL: weigh('choleraOutbreak', -0.7, 0.1, 0), choleraR: weigh('choleraOutbreak', 0.7, -1.2, 6),
      exodusL: weigh('ruralExodus', -0.7, 0.1, 0), exodusR: weigh('ruralExodus', 0.7, -1.2, 6) };
  })()`);
  const S = JSON.stringify;
  assert(r.choleraL[0] > r.choleraR[0] * 2 && r.choleraL[0] === Math.max(...r.choleraL), 'a left government with money launches the health drive; a right one in a debt crisis seldom does: ' + S([r.choleraL, r.choleraR]));
  assert(r.exodusL[2] > r.exodusR[2] * 2, 'rural relief is the left\'s answer, not a debtor\'s: ' + S([r.exodusL, r.exodusR]));
});

test('AI governments weigh the newer economic events, the war hero and the arms profiteers by what they really cost and who would choose them', () => {
  const r = run(`(() => {
    const g = createGame('aiw6', { size: 'small', countries: 8 }); const c = g.countries.find(x => x.alive), gdp = c.gdpNom || c.gdp;
    const other = g.countries.find(x => x.alive && x.id !== c.id);
    const weigh = (id, o, ctx) => { const ev = eventById(id), save = [c.ideo.econ, c.ideo.auth, c.gov, c.leader.traits, c.treasury, c.debt];
      c.ideo.econ = o.econ || 0; c.ideo.auth = o.auth || 0; if (o.gov) c.gov = o.gov; c.leader.traits = o.traits || [];
      c.treasury = (o.treasury != null ? o.treasury : 0.1) * gdp; c.debt = Object.assign({}, c.debt, { crisis: o.crisis || 0 });
      const w = ev.options.map((x, i) => aiOptionWeight(g, c, ev, x, i, ctx || {}));
      [c.ideo.econ, c.ideo.auth, c.gov, c.leader.traits, c.treasury, c.debt] = save; return w; };
    const gen = c.generals[0] || null;
    const hero = (amb, loy, traits) => { if (!gen) return null; const s = [gen.ambition, gen.loyalty]; gen.ambition = amb; gen.loyalty = loy;
      const w = weigh('warHero', { econ: 0, auth: 0.3, gov: 'democracy', traits }, { gen: gen.id }); [gen.ambition, gen.loyalty] = s; return w; };
    return {
      fireL: weigh('tenementFire', { econ: -0.7, gov: 'democracy' }), fireR: weigh('tenementFire', { econ: 0.7, treasury: -1.2, crisis: 6 }),
      cholA: weigh('choleraOutbreak', { econ: 0, auth: 0.9, gov: 'junta', traits: ['paranoid'] }), cholF: weigh('choleraOutbreak', { econ: 0.5, auth: -0.5, gov: 'democracy', traits: ['technocrat'] }),
      heroLoyal: hero(30, 80, ['populist']), heroRisky: hero(85, 20, ['paranoid']),
      armsH: weigh('armsProfiteers', { econ: -0.3, gov: 'junta', traits: ['honest'] }), armsC: weigh('armsProfiteers', { econ: 0.6, gov: 'democracy', traits: ['corrupt'] }),
      dockR: weigh('dockCongestion', { econ: 0.8, gov: 'democracy' }), dockA: weigh('dockCongestion', { econ: -0.2, auth: 0.9, gov: 'junta', treasury: -1.2, crisis: 6 }),
      shipsL: weigh('merchantFleetBoom', { econ: -0.7, gov: 'democracy' }), shipsR: weigh('merchantFleetBoom', { econ: 0.8, gov: 'democracy' }),
      shipsM: weigh('merchantFleetBoom', { econ: 0, auth: 0.5, gov: 'junta', traits: ['militarist'] }),
    };
  })()`);
  const S = JSON.stringify, top = w => w.indexOf(Math.max(...w));
  assert(top(r.fireL) === 0 && top(r.fireR) === 2, 'the left with money rebuilds after a tenement fire, the right in a debt crisis leaves it to the landlords: ' + S([r.fireL, r.fireR]));
  assert(r.cholA[1] > r.cholF[1] * 2 && r.cholF[2] > r.cholF[1], 'a paranoid junta cordons the fever wards, a free state pays for waterworks: ' + S([r.cholA, r.cholF]));
  assert(r.heroLoyal && top(r.heroLoyal) === 0 && top(r.heroRisky) === 2, 'a populist parades a loyal hero, a paranoid ruler sends an ambitious, disloyal one to a desk: ' + S([r.heroLoyal, r.heroRisky]));
  assert(top(r.armsH) === 0 && top(r.armsC) === 2, 'an honest ruler prosecutes the arms profiteers, a corrupt one hushes it up: ' + S([r.armsH, r.armsC]));
  assert(r.dockR[1] > r.dockA[1] && r.dockA[2] > r.dockR[2], 'the market right hires day-laborers, a strapped junta charges foreign hulls: ' + S([r.dockR, r.dockA]));
  assert(top(r.shipsR) === 2 && top(r.shipsM) === 1 && r.shipsL[2] < r.shipsR[2], 'the right lets merchant lines buy, a militarist junta builds gunboats: ' + S([r.shipsL, r.shipsR, r.shipsM]));
});

test('AI governments weigh kin across the frontier and the veterans\' camp by their politics and their neighbor', () => {
  const r = run(`(() => {
    const g = createGame('aiw7', { size: 'small', countries: 8 }); const c = g.countries.find(x => x.alive);
    const o = g.countries.find(x => x.alive && x.id !== c.id);
    const weigh = (id, set, ctx) => { const ev = eventById(id), save = [c.ideo.econ, c.ideo.auth, c.gov, c.leader.traits, c.relations[o.id]];
      set(); const w = ev.options.map((x, i) => aiOptionWeight(g, c, ev, x, i, ctx || {}));
      [c.ideo.econ, c.ideo.auth, c.gov, c.leader.traits, c.relations[o.id]] = save; return w; };
    return {
      kinFriend: weigh('borderSmugglersKin', () => { c.ideo.auth = -0.6; c.ideo.econ = 0.4; c.gov = 'democracy'; c.leader.traits = ['diplomat']; c.relations[o.id] = 40; }, { other: o.id }),
      kinFoe: weigh('borderSmugglersKin', () => { c.ideo.auth = 0.8; c.ideo.econ = 0; c.gov = 'junta'; c.leader.traits = ['paranoid']; c.relations[o.id] = -60; }, { other: o.id }),
      vetFree: weigh('veteransMarch', () => { c.ideo.auth = -0.4; c.gov = 'democracy'; c.leader.traits = []; }),
      vetCruel: weigh('veteransMarch', () => { c.ideo.auth = 0.9; c.gov = 'absMonarchy'; c.leader.traits = ['cruel']; }),
      vetJunta: weigh('veteransMarch', () => { c.ideo.auth = 0.9; c.gov = 'junta'; c.leader.traits = ['cruel']; }),
    };
  })()`);
  const S = JSON.stringify, top = w => w.indexOf(Math.max(...w)), last = w => w[w.length - 1];
  assert(top(r.kinFriend) === 0 && top(r.kinFoe) === 1, 'a liberal diplomat friendly with the neighbor signs the frontier accord, a paranoid junta that dislikes it keeps the customs posts: ' + S([r.kinFriend, r.kinFoe]));
  assert(last(r.vetCruel) > last(r.vetFree) * 3 && last(r.vetJunta) < last(r.vetCruel), 'a cruel autocrat clears the veterans\' camp far more often than a free state, and the army\'s own regime less: ' + S([r.vetFree, r.vetCruel, r.vetJunta]));
});

test('AI governments answer the rest of the newer events by their politics and their leader', () => {
  const r = run(`(() => {
    const g = createGame('aiw2', { size: 'small', countries: 8 }); const c = g.countries.find(x => x.alive);
    c.policy.tariff = 0.12; c.policy.tax = Math.min(c.policy.tax, 0.3); c.policy.education = 2; c.policy.military = 2; c.reform = null; c.laws.citizenship = 'restricted';
    const weigh = (id, econ, auth, gov, traits, treasury) => { const ev = eventById(id), save = [c.ideo.econ, c.ideo.auth, c.gov, c.leader.traits, c.treasury];
      c.ideo.econ = econ; c.ideo.auth = auth; if (gov) c.gov = gov; c.leader.traits = traits || []; if (treasury != null) c.treasury = treasury;
      const w = ev.options.map((o, i) => aiOptionWeight(g, c, ev, o, i, { other: null }));
      [c.ideo.econ, c.ideo.auth, c.gov, c.leader.traits, c.treasury] = save; return w; };
    return {
      houseL: weigh('housingSpeculation', -0.7, 0, 'democracy', [], 1), houseR: weigh('housingSpeculation', 0.7, 0, 'democracy', [], 1),
      breadR: weigh('breadShortage', 0.7, -0.2, 'democracy', [], -1), breadL: weigh('breadShortage', -0.7, 0, 'democracy', [], 1), breadA: weigh('breadShortage', 0, 0.9, 'junta', [], -1),
      langL: weigh('languageSchools', 0, -0.7, 'democracy'), langA: weigh('languageSchools', 0, 0.8, 'fascist'),
      rallyL: weigh('antiWarRally', 0, -0.7, 'democracy'), rallyA: weigh('antiWarRally', 0, 0.8, 'junta', ['militarist']),
      asylL: weigh('diplomaticAsylum', 0, -0.7, 'democracy'), asylA: weigh('diplomaticAsylum', 0, 0.9, 'junta'),
      partyL: weigh('partyCongressSplit', 0, -0.6, 'communist', ['reformer']), partyA: weigh('partyCongressSplit', 0, 0.8, 'communist', ['paranoid']),
      whistleH: weigh('whistleblower', 0, -0.3, 'democracy', ['honest']), whistleC: weigh('whistleblower', 0, 0.3, 'junta', ['corrupt']),
      armsD: weigh('armsRaceProposal', 0, -0.5, 'democracy', ['diplomat']), armsM: weigh('armsRaceProposal', 0, 0.6, 'junta', ['militarist'], 1),
      milJ: weigh('paramilitaryClash', 0, 0.8, 'junta'), milF: weigh('paramilitaryClash', 0, 0.8, 'fascist', ['populist']),
      mineL: weigh('mineDisaster', -0.7, -0.3, 'democracy'), mineR: weigh('mineDisaster', 0.7, 0.6, 'junta'),
    };
  })()`);
  const top = w => w.indexOf(Math.max(...w));
  const S = JSON.stringify;
  assert(top(r.houseL) === 0 && top(r.houseR) === 2, 'the left builds municipal housing, the right lets builders profit: ' + S([r.houseL, r.houseR]));
  assert(top(r.breadR) === 0 && top(r.breadL) === 1 && top(r.breadA) === 2, 'free traders cut tariffs, the left pays stipends, the authoritarian ration: ' + S([r.breadR, r.breadL, r.breadA]));
  assert(top(r.langL) !== 1 && top(r.langA) === 1, 'liberals allow bilingual schools or equal citizenship, the authoritarian enforce one language: ' + S([r.langL, r.langA]));
  assert(top(r.rallyL) === 0 && top(r.rallyA) === 1, 'a liberal democracy lets the vigil stand, a militarist junta breaks it up: ' + S([r.rallyL, r.rallyA]));
  assert(top(r.asylL) === 0 && top(r.asylA) === 1, 'a liberal democracy grants asylum, a junta hands the dissident over: ' + S([r.asylL, r.asylA]));
  assert(top(r.partyL) === 0 && top(r.partyA) === 1, 'a reformer backs the reformers, a paranoid hardliner the hardliners: ' + S([r.partyL, r.partyA]));
  assert(top(r.whistleH) === 0 && top(r.whistleC) === 2, 'an honest leader audits, a corrupt one transfers the clerk: ' + S([r.whistleH, r.whistleC]));
  assert(top(r.armsD) === 2 && top(r.armsM) !== 2, 'a diplomat seeks detente, a militarist arms: ' + S([r.armsD, r.armsM]));
  assert(top(r.milJ) === 0 && top(r.milF) === 1, 'a junta sides with the army, a populist fascist with the militias: ' + S([r.milJ, r.milF]));
  assert(top(r.mineL) !== 2 && top(r.mineR) === 2, 'the left brings a safety bill or compensates the widows, an authoritarian right reopens the pit: ' + S([r.mineL, r.mineR]));
});

test('AI governments answer the mill fire, the nobles\' exemption, the heretical sect, the court and railway mania by their politics', () => {
  const r = run(`(() => {
    const g = createGame('aiw1', { size: 'small', countries: 8 }); const c = g.countries.find(x => x.alive);
    const weigh = (id, econ, auth, gov) => { const ev = eventById(id), save = [c.ideo.econ, c.ideo.auth, c.gov]; c.ideo.econ = econ; c.ideo.auth = auth; if (gov) c.gov = gov;
      const w = ev.options.map((o, i) => aiOptionWeight(g, c, ev, o, i, {})); [c.ideo.econ, c.ideo.auth, c.gov] = save; return w; };
    return { millL: weigh('factoryFireSafety', -0.7, -0.3), millR: weigh('factoryFireSafety', 0.7, 0.6),
      nobleL: weigh('nobleTaxPrivilege', -0.6, -0.2, 'constMonarchy'), nobleR: weigh('nobleTaxPrivilege', 0.6, 0.7, 'absMonarchy'),
      sectA: weigh('hereticalSect', 0, 0.8, 'theocracy'), sectL: weigh('hereticalSect', 0, -0.6, 'theocracy'),
      courtL: weigh('courtBlocksDecree', 0, -0.6, 'democracy'), courtA: (() => { const a = c.leader.ambition; c.leader.ambition = 90; const w = weigh('courtBlocksDecree', 0, 0.9, 'junta'); c.leader.ambition = a; return w; })(),
      railL: weigh('railwayMania', -0.7, 0), railR: weigh('railwayMania', 0.7, 0),
      bookL: weigh('provocativeBook', 0, -0.7, 'democracy'), bookA: weigh('provocativeBook', 0, 0.8, 'theocracy'),
      pressL: weigh('pressWar', 0, -0.7, 'democracy'), pressA: weigh('pressWar', 0, 0.9) };
  })()`);
  const top = w => w.indexOf(Math.max(...w));
  assert(top(r.millL) !== 2 && top(r.millR) === 2, 'the left inspects or legalizes unions, the right fines the owner quietly: ' + JSON.stringify([r.millL, r.millR]));
  assert(r.nobleL[0] > r.nobleL[2] && r.nobleR[2] > r.nobleR[0], 'a left constitutional crown abolishes the exemption, an absolute conservative one upholds it: ' + JSON.stringify([r.nobleL, r.nobleR]));
  assert(r.sectA[1] > r.sectA[2] && r.sectL[2] > r.sectL[1], 'the authoritarian send the courts, the liberal tolerate: ' + JSON.stringify([r.sectA, r.sectL]));
  assert(top(r.courtL) === 0 && r.courtA[2] > r.courtA[0], 'a liberal democracy respects the court, an ambitious authoritarian packs it: ' + JSON.stringify([r.courtL, r.courtA]));
  assert(top(r.railL) === 0 && top(r.railR) === 1, 'the left builds under state engineers, the right lets the syndicate run: ' + JSON.stringify([r.railL, r.railR]));
  assert(top(r.bookL) === 0 && top(r.bookA) === 1, 'a liberal democracy lets the novel sell, an authoritarian theocracy bans it: ' + JSON.stringify([r.bookL, r.bookA]));
  assert(top(r.pressL) === 0 && r.pressA[0] < r.pressL[0], 'a liberal democracy stays above the fray; an authoritarian government less so: ' + JSON.stringify([r.pressL, r.pressA]));
});

test('budget bills: small moves act at once, bigger ones go to parliament or the power base, and can fail or be forced', () => {
  const r = run(`(() => {
    const g = createGame('budget-bill', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0]; c.emergency = false;
    const w0 = c.policy.welfare, e0 = c.policy.education;
    setPolicy(g, 'welfare', w0 + 0.2); const small = Math.abs(c.policy.welfare - (w0 + 0.2)) < 1e-9 && !c.budgetDraft;
    setPolicy(g, 'welfare', w0 + 2); const held = Math.abs(c.policy.welfare - (w0 + BUDGET_BILL.BAND.spend)) < 1e-9, drafted = c.budgetDraft && Math.abs(c.budgetDraft.welfare - (w0 + 2)) < 1e-9;
    const S = budgetSupport(g, c, budgetDraftPolicy(c));
    const put = proposeBudget(g, c).ok && !!c.budgetBill;
    // While the bill is before the house the draft is frozen.
    setPolicy(g, 'welfare', w0 + 4); const frozen = c.budgetBill.to.welfare === w0 + 2 && c.policy.welfare <= w0 + BUDGET_BILL.BAND.spend + 1e-9;
    const saved = deserializeGame(serializeGame(g)).countries[0];
    const kept = !!(saved.budgetBill && saved.budgetBill.to.welfare === w0 + 2);
    const fails0 = (c.billFails || []).length;
    let months = 0; while (c.budgetBill && months < 24) { tick(g); g.pending.length = 0; months++; }
    const passed = Math.abs(c.policy.welfare - (w0 + 2)) < 1e-6, failed = (c.billFails || []).length > fails0 && c.policy.welfare < w0 + 1;
    // Forcing: the next draft goes through at once, at a price in legitimacy.
    setPolicy(g, 'education', c.policy.education + 1.5); const e1 = c.budgetDraft && c.budgetDraft.education;
    proposeBudget(g, c); const L0 = c.legitimacy, K = budgetForceCosts(g, c); const forced = forceBudget(g, c).ok;
    const forcedOk = Math.abs(c.policy.education - e1) < 1e-6 && !c.budgetBill && !c.budgetDraft && c.legitimacy < L0;
    // In a state of emergency the sliders act at once.
    c.emergency = true; const t0 = c.policy.tax; setPolicy(g, 'tax', t0 + 0.05); const emerg = Math.abs(c.policy.tax - (t0 + 0.05)) < 1e-9 && !(c.budgetDraft && c.budgetDraft.tax); c.emergency = false;
    const left = { econ: -0.7, auth: 0 }, right = { econ: 0.6, auth: 0.2 }, from = Object.assign({}, c.policy), to = Object.assign({}, from, { welfare: from.welfare + 1 });
    const views = [partyBudgetView(left, from, to), partyBudgetView(right, from, to)];
    return { small, held, drafted, S: S.support, voters: S.voters.length, put, frozen, kept, months, passed, failed, forced, forcedOk, legit: K.legit, emerg, views };
  })()`);
  assert(r.small, 'a small move acts at once: ' + JSON.stringify(r));
  assert(r.held && r.drafted, 'a bigger move is drafted, and the policy goes only to the edge of the band: ' + JSON.stringify(r));
  assert(r.put && r.frozen && r.kept && r.voters > 0, 'the draft is put to the vote, frozen while debated, and saved: ' + JSON.stringify(r));
  assert(r.passed !== r.failed, 'the bill either passes (the drafted budget takes effect) or fails (the mandate suffers): ' + JSON.stringify(r));
  assert(r.forced && r.forcedOk && r.legit > 0, 'a forced budget takes effect at once at a price in legitimacy: ' + JSON.stringify(r));
  assert(r.emerg, 'in a state of emergency the sliders act at once: ' + JSON.stringify(r));
  assert(r.views[0] > 0 && r.views[1] < 0, 'the left backs more welfare, the right does not: ' + JSON.stringify(r.views));
});

test('AI governments put their budgets to the same vote: most pass, some fail, none is stuck for years', () => {
  const r = run(`(() => {
    const g = createGame('ai-budget', { size: 'small', countries: 10 }); setPlayer(g, 0);
    const since = {}; let longest = 0, bills = 0;
    for (let i = 0; i < 180; i++) {
      tick(g); g.pending.length = 0;
      for (const c of g.countries) {
        if (!c.alive || c.id === g.player) continue;
        if (c.budgetBill) { bills++; since[c.id] = since[c.id] == null ? c.budgetBill.month : since[c.id]; longest = Math.max(longest, g.month - c.budgetBill.month); }
      }
    }
    // A draft beyond the band is held at its edge until it passes.
    const c = g.countries.find(x => x.alive && x.id !== g.player && !x.budgetBill && !x.emergency && !isAtWar(g, x.id));
    let held = null;
    if (c) {
      c.budgetLaw = null; c.budgetFailed = null; const law = aiBudgetLaw(g, c);
      const w0 = c.policy.welfare; c.policy.welfare = w0 + 2; aiBudgetBill(g, c, law, false);
      held = { band: BUDGET_BILL.BAND.spend, policy: c.policy.welfare - law.welfare, bill: !!c.budgetBill && Math.abs(c.budgetBill.to.welfare - (w0 + 2)) < 1e-9 };
    }
    return { stats: g.stats, longest, bills, held };
  })()`);
  assert(r.stats.budgetsPassed > 20, 'AI governments pass budgets: ' + JSON.stringify(r.stats));
  assert((r.stats.budgetsFailed || 0) + (r.stats.budgetsForced || 0) < r.stats.budgetsPassed, 'most budgets pass: ' + JSON.stringify(r.stats));
  assert(r.longest <= 18, 'no budget bill stays before the house for years: ' + r.longest);
  assert(r.held && Math.abs(r.held.policy - r.held.band) < 1e-9 && r.held.bill, 'the AI\'s wish beyond the band is held at its edge and put as a bill: ' + JSON.stringify(r.held));
});

test('budget deals: a party voting against is won over with money for its regions; a partner backs a budget that meets its demand', () => {
  const r = run(`(() => {
    const g = createGame('budget-deal', { size: 'small', countries: 12 });
    for (let i = 0; i < 30; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries.find(x => x.alive && GOVS[x.gov].elections === 'free' && x.lastElection && !x.lastElection.sham && x.lastElection.results.filter(r => r.seats > 0).length >= 2);
    if (!c) return { skip: true };
    setPlayer(g, c.id); c.emergency = false; c.budgetBill = null; c.budgetDraft = null; c.budgetLaw = null;
    // A big welfare rise: the right votes against.
    setPolicy(g, 'welfare', Math.min(POLICY_LIMITS.welfare.max, c.policy.welfare + 3)); proposeBudget(g, c);
    const S0 = budgetSupport(g, c, budgetDraftPolicy(c, c.budgetBill.to));
    const v = S0.voters.find(x => !x.yes && budgetDealable(x));
    let dealt = null;
    if (v) { const t0 = c.treasury, cost = budgetDealCost(c, v), res = budgetDeal(g, c, v.id); const S1 = budgetSupport(g, c, budgetDraftPolicy(c, c.budgetBill.to));
      dealt = { ok: res.ok, paid: Math.abs((t0 - c.treasury) - cost) < 1e-6 && cost > 0, now: S1.voters.find(x => x.id === v.id).yes, up: S1.support > S0.support }; }
    const far = S0.voters.find(x => !x.yes && !budgetDealable(x));
    const refuse = far ? !budgetDeal(g, c, far.id).ok : null;
    // A partner's demand met by the budget wins it over; undone, it turns against.
    const from = Object.assign({}, c.policy), party = { econ: 0, auth: 0 };
    c.coalition = { partners: [{ id: 'xx', demand: { key: 'education', op: '>=', value: from.education + 1 } }] };
    const meet = partnerDemandView(c, 'xx', from, Object.assign({}, from, { education: from.education + 1 }));
    const undo = partnerDemandView(c, 'xx', Object.assign({}, from, { education: from.education + 1 }), from);
    return { dealt, refuse, meet, undo };
  })()`);
  if (r.skip) return;
  if (r.dealt) assert(r.dealt.ok && r.dealt.paid && r.dealt.now && r.dealt.up, 'a deal buys the party\'s votes at its price: ' + JSON.stringify(r.dealt));
  if (r.refuse != null) assert(r.refuse, 'a party the budget goes too far against will not deal');
  assert(r.meet > 0 && r.undo < 0, 'a partner backs a budget that meets its demand and opposes one that undoes it: ' + JSON.stringify(r));
});

test('a budget is a matter of confidence: a second one voted down in parliament within two years brings the government down', () => {
  const r = run(`(() => {
    const g = createGame('budget-conf', { size: 'small', countries: 12 });
    for (let i = 0; i < 30; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries.find(x => x.alive && GOVS[x.gov].elections === 'free' && x.lastElection && !x.lastElection.sham);
    if (!c) return { skip: true };
    c.nextElection = g.month + 40; c.budgetLostVote = null;
    const bill = () => { c.budgetBill = { to: { welfare: c.policy.welfare + 1 }, from: { welfare: c.policy.welfare }, months: 5, progress: 0, support: 0.3, month: g.month }; };
    bill(); budgetFails(g, c, 'Voted down.', true); const first = c.nextElection, onNotice = budgetOnNotice(g, c);
    g.month += 6; bill(); budgetFails(g, c, 'Voted down.', true);
    return { first, second: c.nextElection, month: g.month, onNotice, falls: g.stats.budgetFalls || 0 };
  })()`);
  if (r.skip) return;
  assert(r.onNotice && r.first > r.month + 3, 'one defeat puts the government on notice, nothing more: ' + JSON.stringify(r));
  assert(r.falls === 1 && r.second <= r.month + 3, 'a second defeat within two years brings it down, with early elections: ' + JSON.stringify(r));
});

test('an AI government whose budget was refused asks for less next time', () => {
  const r = run(`(() => {
    const g = createGame('budget-trim', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries.find(x => x.alive && x.id !== g.player && !x.emergency && !isAtWar(g, x.id));
    const ask = failed => { c.budgetBill = null; c.budgetDraft = null; c.budgetLaw = null; c.budgetFailed = failed; const law = aiBudgetLaw(g, c), w0 = c.policy.welfare;
      c.policy.welfare = w0 + 2; c.budgetFailed = failed; aiBudgetBill(g, c, law, false); const D = c.budgetDraft || (c.budgetBill && c.budgetBill.to) || {};
      const out = D.welfare != null ? D.welfare - w0 : c.policy.welfare - w0; c.budgetBill = null; c.budgetDraft = null; c.policy.welfare = w0; return out; };
    return { fresh: ask(null), refused: ask(g.month - 3), old: ask(g.month - 40) };
  })()`);
  assert(Math.abs(r.fresh - 2) < 1e-9 && Math.abs(r.old - 2) < 1e-9, 'without a recent refusal the whole wish is drafted: ' + JSON.stringify(r));
  assert(Math.abs(r.refused - 1) < 1e-9, 'after a refusal the draft goes half the way: ' + JSON.stringify(r));
});

test('the bond market\'s emergency strikes the loosening lines from an AI budget bill and keeps the tightening ones', () => {
  const r = run(`(() => {
    const g = createGame('budget-urgent', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries.find(x => x.alive && x.id !== g.player && !x.emergency && !isAtWar(g, x.id));
    const p = c.policy, law = aiBudgetLaw(g, c);
    c.budgetBill = { to: { welfare: p.welfare + 2, tax: p.tax + 0.03 }, from: { welfare: p.welfare, tax: p.tax }, months: 1, progress: 10, support: 0.6, month: g.month };
    c.budgetDraft = { education: p.education + 1 };
    aiBudgetBill(g, c, law, true);
    const kept = c.budgetBill && Object.keys(c.budgetBill.to).sort().join();
    c.budgetBill = { to: { health: p.health + 1 }, from: { health: p.health }, months: 1, progress: 10, support: 0.6, month: g.month };
    aiBudgetBill(g, c, law, true);
    return { kept, gone: c.budgetBill === null, draft: c.budgetDraft };
  })()`);
  assert(r.kept === 'tax', 'the tax rise stays in the bill and the welfare rise is struck: ' + JSON.stringify(r));
  assert(r.gone, 'a bill that only widened the deficit is dropped');
  assert(r.draft === null, 'a draft that only widened the deficit is dropped');
});

test('budget deals with the power base: a group inclined against is won over with favors for its own', () => {
  const r = run(`(() => {
    const g = createGame('base-deal', { size: 'small', countries: 10 }); setPlayer(g, 0);
    for (let i = 0; i < 12; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries.find(x => x.alive && GOVS[x.gov].elections !== 'free');
    if (!c) return { skip: true };
    setPlayer(g, c.id); c.emergency = false; c.budgetBill = null; c.budgetDraft = null; c.budgetLaw = null;
    // A tax rise every group of the power base dislikes a little.
    for (const f in GOVS[c.gov].base) c.factions[f] = 45;
    setPolicy(g, 'tax', Math.min(POLICY_LIMITS.tax.max, c.policy.tax + 0.03)); proposeBudget(g, c);
    const S0 = budgetSupport(g, c, budgetDraftPolicy(c, c.budgetBill.to));
    const v = S0.voters.find(x => !x.yes && budgetDealable(x));
    if (!v) return { none: true, S0: S0.voters.map(x => [x.key, x.view, x.yes]) };
    const t0 = c.treasury, cost = budgetDealCost(c, v), res = budgetDeal(g, c, v.id);
    const S1 = budgetSupport(g, c, budgetDraftPolicy(c, c.budgetBill.to));
    return { ok: res.ok, paid: Math.abs((t0 - c.treasury) - cost) < 1e-6 && cost > 0, now: S1.voters.find(x => x.key === v.key).yes, up: S1.support > S0.support, free: S1.free };
  })()`);
  if (r.skip || r.none) return;
  assert(r.ok && r.paid && r.now && r.up && !r.free, 'a group of the power base is won over at its price: ' + JSON.stringify(r));
});

test('an AI government calls an early election when the polls promise the majority it lacks, and not when it has one or the polls are poor', () => {
  const r = run(`(() => {
    const g = createGame('snap', { size: 'small', countries: 12 }); setPlayer(g, 0);
    for (let i = 0; i < 30; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries.find(x => x.alive && x.id !== g.player && GOVS[x.gov].elections === 'free' && x.lastElection && !x.lastElection.sham);
    if (!c) return { skip: true };
    c.emergency = false; c.nextElection = g.month + 40;
    const party = rulingPartyObj(c), res = c.lastElection.results.find(x => x.id === c.rulingParty);
    const set = (boost, seats) => { party.boost = boost; res.seats = seats; return aiSnapWill(g, c); };
    const strongNoMajority = set(4, 80), strongMajority = set(4, 130), weakNoMajority = set(-0.9, 80);
    c.nextElection = g.month + 6; const soon = set(4, 80);
    c.nextElection = g.month + 40; party.boost = 4; res.seats = 80;
    const O = snapOutlook(g, c), called = doDomestic(g, c, 'snap').ok, when = c.nextElection - g.month;
    return { strongNoMajority, strongMajority, weakNoMajority, soon, projected: O.projected, called, when, flag: c.snapCalled === g.month };
  })()`);
  if (r.skip) return;
  assert(r.strongNoMajority > 0, 'polls that promise a majority it lacks make a government want an early election: ' + JSON.stringify(r));
  assert(r.strongMajority === 0 && r.weakNoMajority === 0 && r.soon === 0, 'not with a majority already, poor polls, or an election due soon: ' + JSON.stringify(r));
  assert(r.called && r.when === 2 && r.flag, 'the snap election is held in two months and its outcome is counted: ' + JSON.stringify(r));
});

test('the money a deal pays lands with real people: wages and contracts where the party won, favors with the group\'s own', () => {
  const r = run(`(() => {
    const g = createGame('deal-money', { size: 'small', countries: 12 });
    for (let i = 0; i < 30; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries.find(x => x.alive && GOVS[x.gov].elections === 'free' && x.lastElection && !x.lastElection.sham && x.lastElection.prov);
    if (!c) return { skip: true };
    const own = provincesOf(g, c.id);
    const held = (provs, classes) => provs.reduce((s, p) => s + classes.reduce((t, k) => t + ((p.wealth && p.wealth[k]) || 0) * (p.pops[k] >= 1 ? p.pops[k] : 0), 0), 0) / 1e6;
    const E = c.lastElection, counts = {};
    for (const p of own) if (E.prov[p.id] != null) counts[E.prov[p.id]] = (counts[E.prov[p.id]] || 0) + 1;
    const pid = Object.keys(counts).sort((a, b) => counts[a] - counts[b])[0];
    const won = own.filter(p => String(E.prov[p.id]) === pid), lost = own.filter(p => String(E.prov[p.id]) !== pid);
    const amt = 0.001 * (c.gdpNom || c.gdp), cls = ['laborers', 'workers', 'capitalists', 'landowners'];
    const w0 = held(won, cls), l0 = held(lost, cls);
    const L = moneyForRegions(g, c, E.prov[won[0].id], amt);
    const regions = { placed: held(won, cls) - w0, elsewhere: held(lost, cls) - l0, amt, where: L.where };
    const a0 = held(own, ['soldiers', 'officials']), b0 = held(own, ['capitalists']);
    const F = favorsForGroup(g, c, 'military', amt);
    const favors = { army: held(own, ['soldiers', 'officials']) - a0, business: held(own, ['capitalists']) - b0, amt, where: F.where };
    return { regions, favors };
  })()`);
  if (r.skip) return;
  const near = (a, b) => Math.abs(a - b) < 1e-6 * Math.max(1, b);
  assert(near(r.regions.placed, r.regions.amt) && near(r.regions.elsewhere, 0), 'a party\'s money is spent where it won, all of it: ' + JSON.stringify(r.regions));
  assert(/spent in/.test(r.regions.where), 'the player is told where the money went: ' + JSON.stringify(r.regions));
  assert(near(r.favors.army, r.favors.amt) && near(r.favors.business, 0), 'the army\'s favors go to soldiers and officials: ' + JSON.stringify(r.favors));
});

test('promises for a budget: a party is won over by a promise that binds once the budget passes, lapses if it fails, and costs its trust if broken', () => {
  const r = run(`(() => {
    const g = createGame('budget-promise', { size: 'small', countries: 12 });
    for (let i = 0; i < 30; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries.find(x => x.alive && GOVS[x.gov].elections === 'free' && x.lastElection && !x.lastElection.sham && x.lastElection.results.filter(r => r.seats > 0).length >= 2);
    if (!c) return { skip: true };
    setPlayer(g, c.id); c.emergency = false; c.promises = [];
    const put = () => { c.budgetBill = null; c.budgetDraft = null; c.budgetLaw = null; setPolicy(g, 'welfare', Math.min(POLICY_LIMITS.welfare.max, c.policy.welfare + 0.5)); proposeBudget(g, c); };
    put();
    const S0 = budgetSupport(g, c, budgetDraftPolicy(c, c.budgetBill.to));
    const v = S0.voters.find(x => budgetPromisable(g, c, x));
    if (!v) return { none: true };
    const res = budgetPromise(g, c, v.id), pr = c.promises.find(x => x.party === v.id);
    const S1 = budgetSupport(g, c, budgetDraftPolicy(c, c.budgetBill.to));
    const won = { ok: res.ok, now: S1.voters.find(x => x.id === v.id).yes, pending: !!(pr && pr.pending), notBroken: !promiseBrokenBy(pr, c.policy) };
    // The bill fails: the promise lapses, no betrayal.
    budgetFails(g, c, 'Voted down.', true);
    const lapsed = !c.promises.some(x => x.party === v.id) && !(c.partyDistrust && c.partyDistrust[v.id] != null);
    // Again, and this time it passes: the promise binds for two years.
    c.budgetLostVote = null; put(); budgetPromise(g, c, v.id); enactBudget(g, c);
    const bound = c.promises.find(x => x.party === v.id);
    const binds = !!bound && !bound.pending && bound.until === g.month + PROMISE.MONTHS;
    // Breaking it: the party will not take our word again, and legitimacy falls.
    const L0 = c.legitimacy; c.policy[bound.key] = bound.to - bound.dir * (bound.key === 'tax' || bound.key === 'tariff' ? 0.05 : 1); tickPromises(g, c);
    const broken = { gone: !c.promises.includes(bound), distrust: partyDistrustOf(g, c, v.id) > 0, legit: L0 - c.legitimacy };
    const refuses = !!budgetPromiseRefusal(g, c, Object.assign({}, v, { yes: false, dealt: false }));
    return { won, lapsed, binds, broken, refuses };
  })()`);
  if (r.skip || r.none) { console.log("    skipped: no party to promise", JSON.stringify(r)); return; }
  assert(r.won.ok && r.won.now && r.won.pending && r.won.notBroken, 'a promise wins the party\'s votes and waits for the bill: ' + JSON.stringify(r.won));
  assert(r.lapsed, 'a failed bill\'s promise lapses without betrayal');
  assert(r.binds, 'a passed budget\'s promise binds for two years');
  assert(r.broken.gone && r.broken.distrust && r.broken.legit >= 3 - 1e-9, 'a broken promise to a party costs its trust and legitimacy: ' + JSON.stringify(r.broken));
  assert(r.refuses, 'a betrayed party will not take another promise');
});

test('the outliner lists a drafted budget, then the budget bill with its support and when it passes', () => {
  const r = run(`(() => {
    const g = createGame('ol-budget', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 4; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0]; c.emergency = false;
    const items = () => ((outlinerSections(g, c).find(s => s.id === 'bills') || {}).items || []).map(x => x.label + '|' + x.detail);
    const none = items().filter(x => /Budget/.test(x)).length;
    setPolicy(g, 'welfare', c.policy.welfare + 2); const drafted = items().some(x => /^Budget drafted/.test(x));
    proposeBudget(g, c); const bill = items().find(x => /^Budget bill/.test(x));
    return { none, drafted, bill };
  })()`);
  assert(r.none === 0 && r.drafted && /^Budget bill\|\d+% · (~\d+m|stalled)$/.test(r.bill || ''), 'the outliner follows the budget: ' + JSON.stringify(r));
});

test('what actually happened after the sliders move or a law passes: the player\'s choice is pictured, and nothing changes', () => {
  const r = run(`(() => {
    const g = createGame('since-choice', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0], tax0 = c.policy.tax;
    // Moving a slider and back again is no choice at all.
    const ref = Object.assign({}, c.policy);
    setPolicy(g, 'welfare', c.policy.welfare + 2); const noted = !!c.policyChoice; resetPolicy(g, ref);
    const cleared = !c.policyChoice;
    // Two moves in one month are one choice, pictured before the first of them.
    setPolicy(g, 'tax', tax0 + 0.05); const then = c.policyChoice.then; setPolicy(g, 'education', c.policy.education + 1);
    const sameThen = c.policyChoice.then === then, moves = policyChoiceMoves(c, c.policyChoice).map(m => m.key).sort();
    tick(g); g.pending.length = 0; tick(g); g.pending.length = 0;
    const S = sinceChoice(g, c, c.policyChoice.then);
    // A law the player passes is pictured too; AI nations keep none of this.
    const cat = 'press', opt = Object.keys(LAW_CATS[cat].opts).find(o => o !== c.laws[cat]);
    enactLaw(g, c, cat, opt);
    const ai = g.countries[1]; enactLaw(g, ai, cat, Object.keys(LAW_CATS[cat].opts).find(o => o !== ai.laws[cat]));
    const saved = deserializeGame(serializeGame(g)).countries[0];
    return { noted, cleared, sameThen, moves, since: !!S && Array.isArray(S.groups), law: c.lawChoice && c.lawChoice.opt === opt && !!c.lawChoice.then,
      aiNone: !ai.lawChoice && !ai.policyChoice, kept: !!(saved.policyChoice && saved.policyChoice.then && saved.lawChoice) };
  })()`);
  assert(r.noted && r.cleared, 'a slider moved and put back leaves no choice: ' + JSON.stringify(r));
  assert(r.sameThen && r.moves.join() === 'education,tax', 'a month\'s moves are one choice, pictured before the first: ' + JSON.stringify(r));
  assert(r.since, 'what has moved since the choice can be read a month later: ' + JSON.stringify(r));
  assert(r.law, 'a law the player passes is pictured: ' + JSON.stringify(r));
  assert(r.aiNone, 'AI nations keep no pictures: ' + JSON.stringify(r));
  assert(r.kept, 'saves keep the pictures: ' + JSON.stringify(r));
});

test('AI nations face the Economic Boom and answer by their politics and their debts', () => {
  const r = run(`(() => {
    const g = createGame('boom-ai', { size: 'small', countries: 8 });
    for (let i = 0; i < 6; i++) tick(g);
    const c = g.countries.find(x => x.alive), ev = eventById('boom');
    c.laws.banking = 'unregulated'; c.reform = null; c.policy.tax = 0.2; c.policy.infrastructure = 1;
    const weigh = (econ, credit, debt) => { const save = [c.ideo.econ, c.econ.credit, c.econ.creditTrend, c.treasury];
      c.ideo.econ = econ; c.econ.creditTrend = c.econ.credit / (1 + credit); c.treasury = -debt * (c.gdpNom || c.gdp);
      const w = ev.options.map((o, i) => aiOptionWeight(g, c, ev, o, i)); [c.ideo.econ, c.econ.credit, c.econ.creditTrend, c.treasury] = save; return w; };
    return { inList: AI_EVENTS.includes('boom'), left: weigh(-0.6, 0.3, 0), right: weigh(0.6, 0, 0), indebted: weigh(0, 0, 0.8), solvent: weigh(0, 0, 0),
      flat: ev.options.some(o => o.fx && Object.keys(o.fx).some(k => k !== 'business')) };
  })()`);
  assert(r.inList, 'the boom is one of the AI\'s everyday events');
  assert(r.left[0] > r.left[3] && r.right[3] > r.right[0], 'the left reins in the banks, the right rides the boom: ' + JSON.stringify(r));
  assert(r.indebted[1] > r.solvent[1], 'an indebted treasury saves the windfall: ' + JSON.stringify(r));
  assert(!r.flat, 'no option of the boom hands out flat approval');
});

test('domestic actions cost no political capital and act through real things: movements broken, officials caught, generals purged', () => {
  const r = run(`(() => {
    const g = createGame('domestic', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0]; c.pc = 0;
    for (const p of POST_KEYS) if (!c.cabinet[p]) aiAppoint(g, c, p);
    const noPc = DOMESTIC_ACTIONS.every(a => !a.pc);
    // A crackdown breaks the most radical movement.
    const M = ensureMovements(c); M.labor.support = 20; M.labor.radicalism = 70;
    const crack = performDomestic(g, 'crackdown'), again = performDomestic(g, 'crackdown');
    while (c.crackdown) tickCrackdownOp(g, c);
    const shrank = M.labor.support < 20;
    // An anti-corruption drive catches the minister who skimmed, and the money comes back.
    const min = c.cabinet[POST_KEYS[0]]; min.wealth = 0.5; const t0 = c.treasury, corr0 = c.corruption;
    const anti = performDomestic(g, 'anticorruption');
    const caught = c.cabinet[POST_KEYS[0]] !== min && min.wealth === 0 && c.treasury > t0 - 0.003 * (c.gdpNom || c.gdp) + 0.49 && c.corruption < corr0;
    // A purge (outside a free state) replaces the disloyal generals with loyal ones.
    c.gov = 'absMonarchy'; c.generals[0].loyalty = 20; const bad = c.generals[0], army0 = c.army;
    const word0 = PURGE.WORD; PURGE.WORD = 0;
    const purge = performDomestic(g, 'purge'), notYet = c.generals.includes(bad);
    for (let i = 0; i < 12 && c.purge; i++) tickPurge(g, c);
    PURGE.WORD = word0;
    const purged = notYet && !c.purge && !c.generals.includes(bad) && c.generals.length >= 3 && c.army < army0 && c.generals.every(x => x.loyalty >= 50);
    // Liberalizing reforms put the next freedom before parliament as a bill.
    c.gov = 'absMonarchy'; c.laws.press = 'state'; c.reform = null;
    const lib = performDomestic(g, 'reforms'), bill = !!c.reform && c.reform.cat === 'press' && c.reform.opt === 'licensed';
    // Propaganda: under a licensed press, the papers warm to us and the direct effect is smaller than under state media.
    c.laws.press = 'licensed'; c.barons = [makeBaron(g, c)]; const att0 = c.barons[0].attitude; c.mods = (c.mods || []).filter(x => x.key !== 'approval');
    performDomestic(g, 'propaganda'); const warmed = c.barons[0].attitude > att0, licensedAp = c.mods.filter(x => x.key === 'approval').reduce((t, x) => t + x.v, 0);
    c.laws.press = 'state'; c.acted.propaganda = -99; c.mods = c.mods.filter(x => x.key !== 'approval');
    performDomestic(g, 'propaganda'); const stateAp = c.mods.filter(x => x.key === 'approval').reduce((t, x) => t + x.v, 0);
    // A rally: the nationalist movement grows and follows the government; the fervor scales with it.
    const Nm = c.movements.nationalist; Nm.support = 4; Nm.radicalism = 50; c.mods = c.mods.filter(x => x.key !== 'approval');
    const rally = performDomestic(g, 'rally').ok, natUp = Nm.support > 4, natCool = Nm.radicalism < 50, small = c.mods.filter(x => x.key === 'approval').reduce((t, x) => t + x.v, 0);
    Nm.support = 24; c.acted.rally = -99; c.mods = c.mods.filter(x => x.key !== 'approval'); performDomestic(g, 'rally');
    const bigger = c.mods.filter(x => x.key === 'approval').reduce((t, x) => t + x.v, 0) > small;
    return { rally, natUp, natCool, bigger, warmed, licensedAp, stateAp, noPc, crack: crack.ok, shrank, again: again.ok, anti: anti.ok, caught, purge: purge.ok, purged, lib: lib.ok, bill, msg: anti.msg + ' | ' + purge.msg + ' | ' + lib.msg, bad: __sane(g) };
  })()`);
  assert(r.noPc, 'no domestic action costs political capital');
  assert(r.crack && r.shrank, 'a crackdown breaks the radical movement: ' + JSON.stringify(r));
  assert(!r.again, 'a crackdown cannot be ordered again while the police are at it');
  assert(r.anti && r.caught, 'the drive catches the skimming minister and recovers the money: ' + JSON.stringify(r));
  assert(r.purge && r.purged, 'a purge replaces the disloyal generals and breaks up their units: ' + JSON.stringify(r));
  assert(r.lib && r.bill, 'liberalizing reforms put a bill for a licensed press forward: ' + JSON.stringify(r));
  assert(r.warmed && r.stateAp > r.licensedAp && r.licensedAp > 0, 'propaganda warms the papers, and state media carry it furthest: ' + JSON.stringify(r));
  assert(r.rally && r.natUp && r.natCool && r.bigger, 'a rally grows and cools the nationalist movement, its fervor as large as the movement: ' + JSON.stringify(r));
  assert(r.bad.length === 0, r.bad.join('; '));
});

// ROADMAP 14p step 4: crackdowns, purges and states of emergency are operations (crackdown.js).
test('a movement leader who takes power is not left leading the movement, so his own police do not arrest him', () => {
  const r = run(`(() => {
    const g = createGame('ruler-movement', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries.find(x => x.alive && x.id !== g.player && GOVS[x.gov].elections !== 'free') || g.countries[1];
    const u = buildUprising(g, c, { gov: c.gov === 'communist' ? 'democracy' : 'communist' });
    // The rising is led by its interest group's own leader.
    c.igLeaders[u.ig] = u.leader; u.leader.ig = u.ig;
    resolveUprising(g, c, u, 'stepdown');
    const ruler = c.leader, stillLeads = c.igLeaders[u.ig] === ruler;
    // A movement growing again under the new regime is not handed the head of state.
    const M = ensureMovements(c), k = u.movKey, m = M[k]; m.leader = null; m.support = 30;
    tickMovements(g, c);
    const leadsMovement = Object.values(M).some(x => x && x.leader === ruler);
    // And should he lead it anyway, a crackdown does not take him.
    m.leader = ruler; m.radicalism = 70;
    startCrackdown(g, c, [k]);
    for (const p of g.world.provinces) if (p.owner === c.id) p._bite = 1;
    for (let i = 0; i < 14 && c.crackdown; i++) tickCrackdownOp(g, c);
    return { ruler: !!ruler && ruler === u.leader, stillLeads, leadsMovement, jailed: ruler.role === 'prisoner' || (c.prisoners || []).includes(ruler) };
  })()`);
  assert(r.ruler, 'the uprising\'s leader should govern after the old government steps down');
  assert(!r.stillLeads, 'the interest group should find a new leader once its leader governs');
  assert(!r.leadsMovement, 'a growing movement should not be led by the head of state');
  assert(!r.jailed, 'the head of state should not be arrested by his own crackdown');
});
test('a crackdown is carried out by paid police over months, province by province, as far as the state holds the land', () => {
  const r = run(`(() => {
    const g = createGame('crack-op', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0], own = g.world.provinces.filter(p => p.owner === c.id);
    c.policy.police = 3; c.treasury = Math.max(c.treasury, 1);
    const M = ensureMovements(c), m = M.labor; m.support = 20; m.radicalism = 30; m.leader = null;
    const people = () => g.world.provinces.reduce((s, p) => s + POP_KEYS.reduce((t, k) => t + p.pops[k], 0), 0);
    const savings = () => g.world.provinces.reduce((s, p) => s + POP_KEYS.reduce((t, k) => t + p.pops[k] * ((p.wealth && p.wealth[k]) || 0), 0), 0) / 1e6;
    const offSav = () => own.reduce((s, p) => s + p.pops.officials * ((p.wealth && p.wealth.officials) || 0), 0) / 1e6;
    for (const p of own) p._bite = 1;
    const pop0 = people(), P = crackdownPreview(g, c, ['labor']);
    const st = movementAction(g, 'labor', 'suppress'), op = c.crackdown;
    const notAtOnce = st.ok && !!op && m.support === 20 && jailTotal(c) === 0;
    const second = movementAction(g, 'liberal', 'suppress'), dom = performDomestic(g, 'crackdown');
    // One month: the police are paid from the treasury into the officials' savings, and people go to prison.
    const t0 = c.treasury, s0 = savings(), o0 = offSav();
    tickCrackdownOp(g, c);
    const paid = t0 - c.treasury, month1 = { paid, toSavings: savings() - s0, toOfficials: offSav() - o0, jailed: jailTotal(c), support: m.support };
    let n = 1; while (c.crackdown && n < 20) { tickCrackdownOp(g, c); n++; }
    const rec = c.crackdowns[c.crackdowns.length - 1], held = jailOf(c, 'labor');
    const conserved = Math.abs(people() + jailTotal(c) - pop0) < 1e-6 * pop0;
    const named = (c.prisoners || []).filter(x => x.jail && x.jail.k === 'labor').length;
    // While they are held the movement cannot win its members back; when they go home it can.
    const heldDown = jailedCells(c, 'labor'), sup1 = m.support;
    for (let i = 0; i < 6; i++) tickPrisons(g, c);
    const released = jailOf(c, 'labor') < held, back = Math.abs(people() + jailTotal(c) - pop0) < 1e-6 * pop0 + held * CRACKDOWN.DIE;
    const pr = (c.prisoners || [])[0], rel = pr ? releasePrisoner(g, pr.id) : { ok: false }, leads = pr && m.leader === pr && !(c.prisoners || []).includes(pr);
    // The save keeps the operation, the prisons and the stream.
    m.support = 20; amnesty(g, c); c.acted = {}; movementAction(g, 'labor', 'suppress'); tickCrackdownOp(g, c);
    const L = deserializeGame(serializeGame(g)), lc = L.countries[0];
    const saved = !!lc.crackdown && lc.crackdown.keys[0] === 'labor' && Math.abs(jailTotal(lc) - jailTotal(c)) < 1e-3 * jailTotal(c) && L.crackRs === g.crackRs && g.crackRs != null;
    const h = haltCrackdown(g), halted = h.ok && !c.crackdown && jailTotal(c) > 0;
    // Where the state barely holds the provinces, the organizers stay out of reach and it falls short.
    amnesty(g, c); c.acted = {}; m.support = 20; m.radicalism = 30; for (const p of own) p._bite = 0.2;
    const weakPre = crackdownPreview(g, c, ['labor']), leg0 = c.legitimacy;
    movementAction(g, 'labor', 'suppress'); let w = 0; while (c.crackdown && w < 20) { tickCrackdownOp(g, c); w++; }
    const weak = c.crackdowns[c.crackdowns.length - 1], weakSupport = m.support, weakRad = m.radicalism, legLost = leg0 - c.legitimacy;
    // No police, no crackdown.
    amnesty(g, c); c.acted = {}; c.policy.police = 0; const none = movementAction(g, 'labor', 'suppress');
    return { notAtOnce, second: second.ok, dom: dom.ok, month1, n, rec, held, conserved, named, heldDown, sup1, released, back, rel: rel.ok, leads, saved, halted, P: { months: P.months, short: P.short, police: P.police }, weakPre: weakPre.short, weak, weakSupport, weakRad, legLost, none: none.ok, K: CRACKDOWN, bad: __sane(g) };
  })()`);
  assert(r.notAtOnce, 'ordering a crackdown changes nothing at once: ' + JSON.stringify(r));
  assert(!r.second && !r.dom, 'the police cannot be sent after another movement while they are at it');
  assert(r.month1.paid > 0 && Math.abs(r.month1.paid - r.month1.toSavings) < 1e-9 + 1e-6 * r.month1.paid && Math.abs(r.month1.paid - r.month1.toOfficials) < 1e-9 + 1e-6 * r.month1.paid, "the police's pay leaves the treasury for the officials' savings: " + JSON.stringify(r.month1));
  assert(r.month1.jailed > 0 && r.month1.support < 20, 'the first month puts organizers in prison and their cells go quiet: ' + JSON.stringify(r.month1));
  assert(r.n >= 4 && r.n <= r.K.MAX_MONTHS && r.rec.months === r.n, 'it takes at least four months and at most a year: ' + r.n);
  assert(r.rec.won && r.held > 0 && r.sup1 < 15, 'with enough police and a firm hold it breaks the movement: ' + JSON.stringify(r.rec) + ' ' + r.sup1);
  assert(r.conserved && r.back, 'the arrested leave the pops for the prisons and nobody vanishes: ' + JSON.stringify(r));
  assert(r.named >= 1 && r.rel && r.leads, 'the best-known organizer is held by name, and released he leads the movement again: ' + JSON.stringify(r));
  assert(r.heldDown > 0 && r.released, 'the cells stay broken while they are held, and sentences end');
  assert(r.saved && r.halted, 'a save keeps the operation, and it can be called off: ' + JSON.stringify(r));
  assert(r.weakPre && !r.weak.won && (r.weak.why === 'reach' || r.weak.why === 'time') && r.weakSupport > r.sup1 && r.weakRad > 30 && r.legLost > 0, 'where control is low the crackdown falls short, and the movement and the public know it: ' + JSON.stringify(r.weak) + ' ' + r.weakSupport + ' ' + r.weakRad);
  assert(!r.none, 'a state with no police budget has no one to send');
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('a crackdown stalls only while the police go unpaid: a month of pay starts the count again', () => {
  const r = run(`(() => {
    const g = createGame('crack-unpaid', { size: 'small', countries: 10 }); setPlayer(g, 0);
    for (let i = 0; i < 2; i++) { tick(g); g.pending.length = 0; }
    const X = g.countries.find(c => c.alive && c.id !== g.player && GOVS[c.gov].elections !== 'free');
    const M = ensureMovements(X); for (const k of MOVEMENT_KEYS) { M[k].support = 25; M[k].radicalism = 80; }
    startCrackdown(g, X, crackdownTargets(X));
    if (!X.crackdown) return { started: false };
    const seen = [];
    // Unpaid, paid, unpaid, paid, unpaid, paid: never more than one unpaid month in a row.
    for (let i = 0; i < 6 && X.crackdown; i++) {
      const broke = i % 2 === 0, t0 = X.treasury;
      if (broke) X.treasury = -100 * X.gdp;
      tickCrackdownOp(g, X);
      if (broke) X.treasury = t0;
      seen.push(X.crackdown ? X.crackdown.unpaid : 'ended ' + X.crackdowns[X.crackdowns.length - 1].why);
    }
    return { started: true, seen, line: X.crackdown ? crackdownLine(g, X) : '' };
  })()`);
  assert(r.started, 'a crackdown should start');
  assert(!r.seen.some(v => typeof v === 'string' && v.includes('unpaid')), 'months unpaid one at a time should not end the crackdown: ' + JSON.stringify(r.seen));
  assert(r.seen.every((v, i) => typeof v !== 'number' || v === (i % 2 === 0 ? 1 : 0)), 'a paid month should clear the unpaid count: ' + JSON.stringify(r.seen));
  assert(!/unpaid/.test(r.line), 'after a paid month the alert should not say the police are unpaid: ' + r.line);
});

test('a purge moves against the doubtful generals a month at a time, and one who gets word may strike first', () => {
  const r = run(`(() => {
    const g = createGame('purge-op', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0]; c.gov = 'absMonarchy'; c.treasury = Math.max(c.treasury, 1);
    const mark = () => { while (c.generals.length < 3) c.generals.push(makeGeneral(g, c)); c.generals[0].loyalty = 20; c.generals[1].loyalty = 35; c.generals[2].loyalty = 80; c.acted = {}; };
    // Nobody gets word: one arrest a month, their units broken up, the men held by name.
    mark(); const [a, b, keep] = c.generals, army0 = c.army, word = PURGE.WORD; PURGE.WORD = 0;
    const st = performDomestic(g, 'purge'), notAtOnce = st.ok && !!c.purge && c.generals.includes(a) && c.army === army0;
    const str0 = strength(c); const P = c.purge; c.purge = null; const strFree = strength(c); c.purge = P;
    const t0 = c.treasury; tickPurge(g, c);
    const first = !c.generals.includes(a) && c.generals.includes(b) && !!c.purge && Math.abs(c.army - army0 * (1 - PURGE.UNITS)) < 1e-6 * army0 && c.treasury < t0;
    tickPurge(g, c);
    const done = !c.purge && !c.generals.includes(b) && c.generals.includes(keep) && c.generals.length >= 3 && c.generals.every(x => x.loyalty >= 50);
    const jailed = (c.prisoners || []).filter(x => x.jail.k === 'officers').length;
    // A general who struck first: his units leave the army, the purge waits, and the move decides it.
    mark(); c.generals[0].ambition = 90; c.generals[0].skills.mil = 9;
    performDomestic(g, 'purge'); g.pending.length = 0;
    const gen = c.generals[0], will = strikeWill(c, gen);
    const sb = startCounterBid(g, c, gen, { why: 'purge', allies: 1 }), odds = counterBidOdds(g, c, c.counterBid), alone = counterBidOdds(g, c, Object.assign({}, c.counterBid, { allies: 0 }));
    const sWith = strength(c); const CB = c.counterBid; c.counterBid = null; const sWithout = strength(c); c.counterBid = CB;
    const months0 = c.purge.months; tickPurge(g, c); const waits = c.purge.months === months0;
    const min = COUNTER_BID.MIN, max = COUNTER_BID.MAX, army1 = c.army;
    COUNTER_BID.MAX = 0; COUNTER_BID.MIN = 0; tickRegimeBid(g, c);
    const crushed = !c.counterBid && !c.generals.includes(gen) && (c.prisoners || []).includes(gen) && c.army < army1 && !!c.purge;
    c.purge = null; mark(); const gen2 = c.generals[0], old = c.leader;
    performDomestic(g, 'purge'); startCounterBid(g, c, gen2, { why: 'purge', allies: 0 });
    COUNTER_BID.MIN = 1; COUNTER_BID.MAX = 1; tickRegimeBid(g, c); COUNTER_BID.MIN = min; COUNTER_BID.MAX = max;
    const coup = c.leader === gen2 && c.leader !== old && !c.purge && !c.counterBid && c.gov === 'junta';
    // Left to chance, a disloyal, ambitious general who hears of it strikes more often than not.
    PURGE.WORD = 1; let struck = 0, tries = 0;
    c.gov = 'absMonarchy';
    for (let i = 0; i < 30; i++) {
      c.purge = null; c.counterBid = null; while (c.generals.length < 3) c.generals.push(makeGeneral(g, c));
      for (const x of c.generals) x.loyalty = 80;
      const x = c.generals[0]; x.loyalty = 5; x.ambition = 95; x.skills.mil = 9; c.stability = 30; c.coupProofMonths = 0; c.acted = {};
      if (!performDomestic(g, 'purge').ok) continue;
      tries++; tickPurge(g, c); if (c.counterBid) struck++;
    }
    PURGE.WORD = word; c.purge = null; c.counterBid = null; g.pending.length = 0;
    // The Arrest action on a general goes the same way; in a free society there is no purge.
    while (c.generals.length < 3) c.generals.push(makeGeneral(g, c));
    c.gov = 'democracy'; const freeNo = !performDomestic(g, 'purge').ok;
    return { notAtOnce, detached: str0 < strFree, first, done, jailed, will, odds: odds.chance, alone: alone.chance, bidSoldiers: sb.ok && sWith < sWithout, waits, crushed, coup, struck, tries, freeNo };
  })()`);
  assert(r.notAtOnce, 'ordering a purge arrests nobody that month: ' + JSON.stringify(r));
  assert(r.detached, 'the loyal units around the marked generals are missing from the army');
  assert(r.first && r.done && r.jailed === 2, 'one general a month is arrested, his units broken up, and held by name; loyal men replace them: ' + JSON.stringify(r));
  assert(r.will > 0.4 && r.odds > r.alone && r.bidSoldiers && r.waits, 'a general who strikes first takes his units with him, the other marked men help him, and the purge waits: ' + JSON.stringify(r));
  assert(r.crushed, 'a crushed general goes to prison and his units are broken up: ' + JSON.stringify(r));
  assert(r.coup, 'a general whose move succeeds takes power: ' + JSON.stringify(r));
  assert(r.tries >= 20 && r.struck > r.tries * 0.4 && r.struck < r.tries, 'a disloyal, ambitious general who hears of it usually strikes, not always: ' + r.struck + ' of ' + r.tries);
  assert(r.freeNo, 'no purge in a free society');
});

test('a state of emergency has to be enforced by paid police and soldiers, who are missing from the army, or it lapses', () => {
  const r = run(`(() => {
    const g = createGame('emerg-op', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0]; changeGovernment(g, c, 'democracy', 'reform', { keepLeader: true }); g.pending.length = 0;
    const own = g.world.provinces.filter(p => p.owner === c.id); for (const p of own) p._bite = 1; c._bite = 1;
    c.policy.police = 1; c.treasury = Math.max(c.treasury, 1); c.unrest = 60; for (const x of c.generals) x.loyalty = 80;
    const F = emergencyForce(g, c), s0 = strength(c), u0 = c.unrest, leg0 = c.legitimacy;
    const d = performDomestic(g, 'emergency'), op = c.emergencyOp;
    const declared = d.ok && c.emergency && !!op && c.unrest === u0 && c.legitimacy < leg0;
    const detached = op.soldiers > 0 && strength(c) < s0;
    const sav = () => own.reduce((s, p) => s + (p.pops.soldiers * ((p.wealth && p.wealth.soldiers) || 0) + p.pops.officials * ((p.wealth && p.wealth.officials) || 0)), 0) / 1e6;
    const t0 = c.treasury, v0 = sav(); tickEmergency(g, c);
    const paid = t0 - c.treasury, toMen = sav() - v0, u1 = c.unrest;
    tickEmergency(g, c); tickEmergency(g, c); const u3 = c.unrest; tickEmergency(g, c); const u4 = c.unrest;
    const cover = op.cover;
    const lifted = performDomestic(g, 'endEmergency'), back = lifted.ok && !c.emergency && !c.emergencyOp && Math.abs(strength(c) - s0) < 1e-6 * s0 + s0 * 0.2;
    // Officers who will not put their men on the streets, and too few police: it lapses.
    c.policy.police = 0.2; for (const x of c.generals) x.loyalty = 10; c.acted = {};
    const weakF = emergencyForce(g, c);
    performDomestic(g, 'emergency'); let n = 0; while (c.emergency && n < 12) { tickEmergency(g, c); n++; }
    const lapsed = !c.emergency && !c.emergencyOp && n === EMERGENCY.LAPSE && c.nextElection - g.month === 3;
    // An AI government in a crisis declares one when the officers would enforce it.
    const a = g.countries.find(x => x.alive && x.id !== c.id); changeGovernment(g, a, 'democracy', 'reform', { keepLeader: true });
    for (const p of g.world.provinces) if (p.owner === a.id) p._bite = 1; a._bite = 1;
    a.policy.police = 2; a.treasury = Math.max(a.treasury, 1); for (const x of a.generals) x.loyalty = 80; a.ideo.auth = 0.6;
    const rate = EMERGENCY.AI_RATE; EMERGENCY.AI_RATE = 1e6;
    a.stability = 60; a.unrest = 20; aiEmergency(g, a); const calmNo = !a.emergency;
    a.stability = 15; a.unrest = 80; aiEmergency(g, a); const crisisYes = a.emergency && !!a.emergencyOp;
    EMERGENCY.AI_RATE = rate;
    return { F, declared, detached, paid, toMen, drop1: u0 - u1, drop3: u0 - u3, drop4: u3 - u4, cover, back, weak: { cover: weakF.cover, soldiers: weakF.soldiers, willing: weakF.willing }, lapsed, n, calmNo, crisisYes, K: EMERGENCY };
  })()`);
  assert(r.declared, 'the decree costs legitimacy at once but calms nothing by itself: ' + JSON.stringify(r));
  assert(r.detached, 'the soldiers on the streets are missing from the army: ' + JSON.stringify(r.F));
  assert(r.paid > 0 && Math.abs(r.paid - r.toMen) < 1e-9 + 1e-6 * r.paid, "the men's pay leaves the treasury for the soldiers' and officials' savings: " + r.paid + ' ' + r.toMen);
  assert(r.drop1 > 0 && Math.abs(r.drop3 - r.K.UNREST * r.cover) < 0.5 && Math.abs(r.drop4) < 1e-9, 'the streets calm over three months, as far as the men cover the country: ' + JSON.stringify(r));
  assert(r.back, 'lifting it sends the men home');
  assert(r.weak.cover < r.K.MIN_COVER && r.weak.soldiers === 0 && r.lapsed, 'with disloyal officers and few police it lapses after three months: ' + JSON.stringify(r.weak) + ' ' + r.n);
  assert(r.calmNo && r.crisisYes, 'an AI government declares one in a crisis, by the same rule: ' + JSON.stringify(r));
});

test('AI governments purge disloyal officers and run anti-corruption drives, by their situation and politics', () => {
  const r = run(`(() => {
    const g = createGame('ai-domestic', { size: 'small', countries: 8 });
    for (let i = 0; i < 6; i++) tick(g);
    const c = g.countries.find(x => x.alive);
    for (const p of POST_KEYS) if (!c.cabinet[p]) aiAppoint(g, c, p);
    // An autocrat with a general sinking toward a coup purges him within a few years.
    c.gov = 'absMonarchy'; c.ideo.auth = 0.6; c.leader.traits = ['paranoid']; c.leader.goal = 'order';
    let purged = false;
    // (The purge is an operation now: the arrest comes the month after the order; here nobody gets word of it.)
    const word = PURGE.WORD; PURGE.WORD = 0;
    for (let i = 0; i < 60 && !purged; i++) { const bad = c.generals[0]; bad.loyalty = 15; aiDomestic(g, c); if (c.purge) tickPurge(g, c); purged = !c.generals.includes(bad) && (c.prisoners || []).includes(bad); }
    PURGE.WORD = word;
    // A democracy never purges; a clean state runs no drive.
    const d = g.countries.find(x => x.alive && x !== c); d.gov = 'democracy'; d.corruption = 10;
    // (A popular one, with a calm liberal movement: no propaganda, rally or reform either.)
    d.approval = 80; ensureMovements(d).liberal.support = 0;
    let none = true;
    for (let i = 0; i < 60; i++) { d.generals[0].loyalty = 15; d.acted = {}; const before = g.log.length; aiDomestic(g, d); if (g.log.length > before) none = false; }
    // A corrupt state with an honest leader and a skimming minister runs a drive.
    c.corruption = 60; c.leader.traits = ['honest']; c.acted = {}; for (const x of c.generals) x.loyalty = 80;
    const m = c.cabinet[POST_KEYS[0]]; m.wealth = 0.2; let drive = false;
    // A drive comes about every two years for an honest leader: up to twenty years leaves no room for a run of bad luck.
    for (let i = 0; i < 240 && !drive; i++) { m.wealth = 0.2; aiDomestic(g, c); drive = c.cabinet[POST_KEYS[0]] !== m; }
    return { purged, none, drive, bad: __sane(g) };
  })()`);
  assert(r.purged, 'an autocrat purges a general sinking toward a coup');
  assert(r.none, 'a clean democracy neither purges nor runs a drive');
  assert(r.drive, 'an honest leader of a corrupt state runs a drive and catches the skimming minister');
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('a coalition chosen after the election is not applied once the regime has fallen or its party is gone', () => {
  const r = run(`(() => {
    const g = createGame('stale-coalition', { size: 'small', countries: 8 });
    for (let i = 0; i < 3; i++) tick(g);
    const c = g.countries.find(x => x.alive && GOVS[x.gov].elections === 'free' && x.parties && x.parties.length >= 2);
    if (!c) return { skip: true };
    const lead = c.parties[0].id, partner = c.parties[1].id;
    // The regime falls before the choice is made: nothing is applied, nothing throws.
    const gov0 = c.gov, ruling0 = c.rulingParty; c.gov = 'junta';
    let threw = false; try { applyGovernment(g, c, { lead, partners: [partner], seats: 120 }); } catch (e) { threw = true; }
    const untouched = c.rulingParty === ruling0;
    c.gov = gov0;
    // A partner whose party is gone is skipped; the rest of the coalition takes office.
    let threw2 = false; try { applyGovernment(g, c, { lead, partners: ['no-such-party'], seats: 120 }); } catch (e) { threw2 = true; }
    return { threw, untouched, threw2, lead: c.rulingParty === lead, bad: __sane(g) };
  })()`);
  if (r.skip) return;
  assert(!r.threw && r.untouched, 'a fallen regime gets no coalition');
  assert(!r.threw2 && r.lead, 'a vanished partner is skipped and the lead party takes office');
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('AI governments answer public anger with reforms, propaganda or a rally, by their politics', () => {
  const r = run(`(() => {
    const g = createGame('ai-public', { size: 'small', countries: 8 });
    for (let i = 0; i < 6; i++) tick(g);
    const alive = g.countries.filter(x => x.alive);
    // A liberal-leaning democracy facing a large, angry liberal movement puts the next freedom to a vote.
    const a = alive[0]; a.gov = 'democracy'; a.ideo.auth = -0.5; a.reform = null; ensureLaws(a); a.laws.press = 'licensed';
    a.leader.traits = ['reformer'];
    let reformed = false;
    for (let i = 0; i < 120 && !reformed; i++) { const L = ensureMovements(a).liberal; L.support = 20; L.radicalism = 60; a.approval = 80; a.acted = {}; aiDomestic(g, a); reformed = !!a.reform; }
    // An unpopular autocracy with state media runs propaganda; a militarist one also calls rallies.
    const b = alive[1]; b.gov = 'absMonarchy'; b.ideo.auth = 0.7; ensureLaws(b); b.laws.press = 'state'; b.leader.traits = ['militarist'];
    b.treasury = Math.abs(b.treasury); ensureMovements(b).nationalist.support = 10;
    const seen = {};
    const before = g.log.length;
    for (let i = 0; i < 240; i++) { b.approval = 20; for (const k in b.acted || {}) delete b.acted[k]; for (const x of b.generals) x.loyalty = 80; b.corruption = 0; aiDomestic(g, b); }
    for (const l of g.log.slice(before)) { const t = l.text || l; if (/Propaganda/.test(t)) seen.propaganda = true; if (/Nationalist Rally/.test(t)) seen.rally = true; }
    // A popular government does none of it.
    const d = alive[2]; d.approval = 85; ensureMovements(d).liberal.support = 0; d.corruption = 0;
    let quiet = true; const b2 = g.log.length;
    for (let i = 0; i < 120; i++) { d.acted = {}; for (const x of d.generals) x.loyalty = 80; aiDomestic(g, d); }
    if (g.log.slice(b2).some(l => (l.ids || []).includes(d.id))) quiet = false;
    return { reformed, seen, quiet, bad: __sane(g) };
  })()`);
  assert(r.reformed, 'a liberal democracy facing an angry liberal movement proposes the next freedom');
  assert(r.seen.propaganda, 'an unpopular autocracy runs propaganda');
  assert(r.seen.rally, 'an unpopular militarist autocracy calls a rally');
  assert(r.quiet, 'a popular government takes none of these actions');
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('a repressive AI government cracks down with the player\'s action: at its cost, once a year', () => {
  const r = run(`(() => {
    const g = createGame('ai-crackdown', { size: 'small', countries: 8 });
    for (let i = 0; i < 6; i++) tick(g);
    const c = g.countries.find(x => x.alive); c.gov = 'junta'; c.laws = presetLaws('junta'); c.monthsInRegime = 0;
    const M = ensureMovements(c), keep = g.rng.chance; let n = 0;
    for (let i = 0; i < 24; i++) { M.labor.support = 30; M.labor.radicalism = 80; g.rng.chance = () => true; const before = (c.acted && c.acted.crackdown); tickMovements(g, c); g.rng.chance = keep; if (c.acted && c.acted.crackdown !== before) n++; g.month++; }
    return { n, acted: !!(c.acted && c.acted.crackdown != null) };
  })()`);
  assert(r.acted && r.n >= 1 && r.n <= 3, 'a junta facing a radical movement cracks down, but no more than once a year: ' + JSON.stringify(r));
});

test('a run on the currency is a political choice: defend the parity or leave gold', () => {
  const r = run(`(() => {
    const g = createGame('currency-run', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 12; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0]; c.laws.monetary = 'gold'; c.gov = 'democracy';
    let asked = false;
    for (let i = 0; i < 6 && !c.econ.attack; i++) { c.econ.reserves = -c.gdp * 0.2; c.econ.defended = null; tick(g); asked = asked || g.pending.some(p => p.type === 'currencyRun'); if (!c.econ.attack) g.pending.length = 0; }
    if (!c.econ.attack) return { attack: false };
    const opts = currencyOptions(g, c).map(o => ({ key: o.key, groups: o.groups.map(x => x.key + ':' + x.delta.toFixed(2)), support: o.support, law: o.law }));
    const saved = serializeGame(g);
    const play = key => { const h = deserializeGame(saved), d = h.countries[0]; const before = Object.assign({}, d.factions); const res = answerCurrencyRun(h, d, key);
      return { ok: res.ok, law: d.laws.monetary, attack: !!d.econ.attack, defend: d.econ.attack ? d.econ.attack.defend : null, moved: FACTION_KEYS.filter(f => Math.abs(d.factions[f] - before[f]) > 1e-9), kept: deserializeGame(serializeGame(h)).countries[0].econ.attack ? deserializeGame(serializeGame(h)).countries[0].econ.attack.defend : null }; };
    return { attack: true, asked, opts, defend: play('defend'), leave: play('leave'), pref: FACTION_KEYS.filter(f => Math.abs(lawPreference(c, 'monetary', 'centralBank', f)) > 1e-9) };
  })()`);
  assert(r.attack, 'the test could not start an attack on the currency');
  assert(r.asked, 'the player should be asked how to answer the attack');
  assert(r.opts.length === 2 && r.opts[0].key === 'defend' && r.opts[1].law === 'centralBank', 'two answers; a democracy leaves gold for a central bank: ' + JSON.stringify(r.opts));
  assert(r.opts[0].groups.length === 0 && r.opts[1].groups.length === r.pref.length, 'leaving moves the groups that care about the monetary law, defending moves none at once: ' + JSON.stringify(r));
  assert(r.defend.ok && r.defend.law === 'gold' && r.defend.attack && r.defend.defend != null && r.defend.kept != null && r.defend.moved.length === 0, 'defending keeps gold and records the vow (also in a save): ' + JSON.stringify(r.defend));
  assert(r.leave.ok && r.leave.law === 'centralBank' && !r.leave.attack, 'leaving ends the attack and changes the law: ' + JSON.stringify(r.leave));
});

test('AI governments under a currency attack weigh what the player sees: backers who prize gold hold it longer, jobs lost shorten it', () => {
  const r = run(`(() => {
    const g = createGame('gold-ai', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 12; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[1]; c.laws.monetary = 'gold'; c.gov = 'democracy'; c.econ.attack = { since: g.month, flight: 0 };
    const leaveSup = () => currencyOptions(g, c).find(o => o.key === 'leave').support;
    const u0 = c.econ.unemployment, e0 = c.ideo.econ;
    c.econ.unemployment = 0.02; c.ideo.econ = 0; const calm = goldPatience(g, c), sup = leaveSup();
    c.econ.unemployment = 0.12; const jobless = goldPatience(g, c);
    c.econ.unemployment = 0.02; c.ideo.econ = 0.8; const right = goldPatience(g, c);
    c.econ.unemployment = u0; c.ideo.econ = e0; c.econ.attack = null;
    return { calm, jobless, right, sup, expect: 9 + Math.max(-7, Math.min(7, -sup * 5)) };
  })()`);
  assert(Math.abs(r.calm - r.expect) < 1e-9, 'patience follows the support leaving would cost or win: ' + JSON.stringify(r));
  assert(r.jobless < r.calm - 5, 'a democracy with many out of work gives up sooner: ' + JSON.stringify(r));
  assert(r.right > r.calm + 2, 'the economic right holds to gold longer: ' + JSON.stringify(r));
});

test('a sovereign debt crisis is a political choice: cut, print or default', () => {
  const r = run(`(() => {
    const g = createGame('debt-dilemma', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 12; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0], D = ensureDebt(c);
    let asked = false;
    for (let i = 0; i < 24 && !(D.crisis > 0); i++) { c.treasury = -(c.gdpNom || c.gdp) * 1.2; D.trust = 0; c.policy.tax = 0.05; tick(g); asked = asked || g.pending.some(p => p.type === 'debtCrisis'); g.pending.length = 0; }
    if (!(D.crisis > 0)) return { crisis: false };
    if (!(D.savers + D.banks > 0)) { D.savers = (c.gdpNom || c.gdp) * 0.3; D.banks = (c.gdpNom || c.gdp) * 0.2; }
    c.pc = 50;
    const opts = debtOptions(g, c);
    const saved = serializeGame(g);
    const play = key => { const h = deserializeGame(saved), d = h.countries[0]; const spend0 = SPEND_KEYS.reduce((s, k) => s + d.policy[k], 0), owed0 = debtTotal(d.debt) - d.debt.arrears;
      const res = answerDebtCrisis(h, d, key);
      const k = deserializeGame(serializeGame(h)).countries[0];
      return { ok: res.ok, spend: SPEND_KEYS.reduce((s, x) => s + d.policy[x], 0) / spend0, monetize: d.policy.monetize, owed: (debtTotal(d.debt) - d.debt.arrears) / owed0, answer: k.debt.answer && k.debt.answer.key };
    };
    const out = { crisis: true, asked, opts: opts.map(o => ({ key: o.key, available: o.available, groups: o.groups ? o.groups.length : null, written: o.written })), aus: play('austerity'), dft: play('default'), prnGold: c.laws.monetary !== 'state' ? play('print') : null };
    c.laws.monetary = 'state'; const s2 = serializeGame(g);
    const h = deserializeGame(s2), d = h.countries[0]; const res = answerDebtCrisis(h, d, 'print'); out.prn = { ok: res.ok, monetize: d.policy.monetize, available: debtOptions(h, d)[1].available };
    return out;
  })()`);
  assert(r.crisis, 'the test could not start a debt crisis');
  assert(r.asked, 'the player should be asked how to answer the debt crisis');
  assert(r.opts.length === 3 && r.opts[0].groups > 0 && r.opts[2].written > 0, 'three answers; austerity shows the groups that lose, default the debt written off: ' + JSON.stringify(r.opts));
  assert(r.aus.ok && Math.abs(r.aus.spend - (1 - 0.15)) < 0.02 && r.aus.answer === 'austerity', 'austerity cuts spending and is recorded (also in a save): ' + JSON.stringify(r.aus));
  assert(r.dft.ok && r.dft.owed < 0.75 && r.dft.answer === 'default', 'default writes off the debt: ' + JSON.stringify(r.dft));
  if (r.prnGold) assert(!r.prnGold.ok && !r.prnGold.monetize, 'printing needs government-controlled money: ' + JSON.stringify(r.prnGold));
  assert(r.prn.ok && r.prn.monetize && r.prn.available, 'under government money, printing turns on the presses: ' + JSON.stringify(r.prn));
});

test('AI governments answer a debt crisis by their politics: the right cuts, the left prints', () => {
  const r = run(`(() => {
    const g = createGame('ai-debt', { size: 'small', countries: 8 });
    for (let i = 0; i < 12; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries.find(x => x.alive), D = ensureDebt(c);
    c.gov = 'democracy'; c.laws.monetary = 'state'; D.crisis = 3; D.began = g.month - 3; D.answer = null;
    c.treasury = -(c.gdpNom || c.gdp) * 0.9; D.savers = (c.gdpNom || c.gdp) * 0.5; D.banks = (c.gdpNom || c.gdp) * 0.4;
    // The usual level of unemployment, so the answer turns on politics (a deep slump makes cuts costlier for anyone).
    c.econ.unemployment = U_USUAL;
    const saved = serializeGame(g);
    const lean = econ => { const h = deserializeGame(saved), d = h.countries[c.id]; const p = rulingPartyObj(d); if (p) p.econ = econ; const S = debtScores(h, d).filter(x => x.key !== 'default'); return S.length ? S[0].key : null; };
    const once = () => { const h = deserializeGame(saved), d = h.countries[c.id]; let n = 0; for (let i = 0; i < 40 && !debtAnswered(d.debt); i++) aiDebtAnswer(h, d); const first = d.debt.answer && d.debt.answer.key; aiDebtAnswer(h, d); return { first, same: d.debt.answer && d.debt.answer.key === first && d.debt.answer.month === h.month }; };
    return { left: lean(-0.9), right: lean(0.9), once: once() };
  })()`);
  assert(r.right === 'austerity', 'a right-wing government should cut: ' + JSON.stringify(r));
  assert(r.left !== 'austerity', 'a left-wing government should print rather than cut: ' + JSON.stringify(r));
  assert(r.once.first && r.once.same, 'one answer per crisis: ' + JSON.stringify(r.once));
});

test('what actually happened after a crisis choice: the snapshot is kept and compared', () => {
  const r = run(`(() => {
    const g = createGame('since-choice', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 12; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0], D = ensureDebt(c); D.crisis = 2; D.began = g.month - 2;
    const res = answerDebtCrisis(g, c, 'austerity');
    const then = D.answer && D.answer.then;
    for (let i = 0; i < 4; i++) { tick(g); g.pending.length = 0; }
    const h = deserializeGame(serializeGame(g)), d = h.countries[0];
    const S = sinceChoice(h, d, d.debt.answer && d.debt.answer.then);
    const ai = g.countries.find(x => x.alive && x.id !== 0);
    return { ok: res.ok, then: !!then, factionsKept: !!(then && then.factions && Object.keys(then.factions).length), S, aiSnap: choiceSnapshot(g, ai) };
  })()`);
  assert(r.ok && r.then && r.factionsKept, 'the choice keeps a picture of the nation: ' + JSON.stringify(r));
  assert(r.S && r.S.unemployment.length === 2 && r.S.support.length === 2 && Array.isArray(r.S.groups), 'what happened since is computed after a save: ' + JSON.stringify(r.S));
  assert(r.aiSnap === undefined, 'AI nations keep no snapshot (only the player sees it)');
});

test('a balance-of-payments crisis is a political choice: ration, protect or stop paying abroad', () => {
  const r = run(`(() => {
    const g = createGame('pay-dilemma', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 12; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0]; c.laws.monetary = 'centralBank';
    let asked = false;
    for (let i = 0; i < 12 && !c.econ.payCrisis; i++) { c.econ.reserves = -c.gdp * 0.5; tick(g); asked = asked || g.pending.some(p => p.type === 'payCrisis'); g.pending.length = 0; }
    if (!c.econ.payCrisis) return { crisis: false };
    const other = g.countries.find(x => x.alive && x.id !== 0); c.extDebt = c.extDebt || {}; c.extDebt[other.id] = c.gdp * 0.3; c.extDefaulted = null;
    const opts = paymentsOptions(g, c).map(o => ({ key: o.key, available: o.available, groups: o.groups ? o.groups.length : null, lenders: o.lenders ? o.lenders.length : null }));
    const saved = serializeGame(g);
    const play = key => { const h = deserializeGame(saved), d = h.countries[0], t0 = d.policy.tariff, debt0 = extDebtOf(d); const res = answerPaymentsCrisis(h, d, key);
      return { ok: res.ok, tariff: d.policy.tariff - t0, debt: extDebtOf(d) / debt0, choice: d.econ.payChoice && d.econ.payChoice.key, snap: !!(d.econ.payChoice && d.econ.payChoice.then) }; };
    return { crisis: true, asked, opts, ration: play('ration'), tariff: play('tariff'), dft: play('default') };
  })()`);
  assert(r.crisis, 'the test could not start a payments crisis');
  assert(r.asked, 'the player should be asked how to answer the payments crisis');
  assert(r.opts.length === 3 && r.opts[2].lenders > 0 && r.opts[2].available, 'three answers; default names the lenders: ' + JSON.stringify(r.opts));
  assert(r.ration.ok && r.ration.tariff === 0 && r.ration.debt === 1 && r.ration.choice === 'ration' && r.ration.snap, 'rationing changes no policy and is recorded: ' + JSON.stringify(r.ration));
  if (r.opts[1].available) assert(r.tariff.ok && Math.abs(r.tariff.tariff - 0.1) < 1e-9, 'protection raises tariffs 10 points: ' + JSON.stringify(r.tariff));
  assert(r.dft.ok && r.dft.debt < 0.75, 'stopping payments writes off foreign debt: ' + JSON.stringify(r.dft));
});

test('money growth: who gains, who loses from inflation, as the money system really plays it', () => {
  const r = run(`(() => {
    const g = createGame('mw', { size: 'small', countries: 6 }); setPlayer(g, 0);
    for (let i = 0; i < 12; i++) { tick(g); g.pending.length = 0; }
    g.countries[0].laws.monetary = 'state';
    for (let i = 0; i < 36; i++) { tick(g); g.pending.length = 0; }
    const saved = serializeGame(g), out = {};
    for (const mg of [4, 20]) {
      const h = deserializeGame(saved), c = h.countries[0]; c.policy.moneyGrowth = mg; c.policy.monetize = false;
      const P = moneyProjection(c, mg), pl0 = c.econ.pl, w0 = c.econ.wIdx / c.econ.pl;
      for (let i = 0; i < 12; i++) { tick(h); h.pending.length = 0; c.laws.monetary = 'state'; }
      out[mg] = { P, prices: c.econ.pl / pl0 - 1, rw: (c.econ.wIdx / c.econ.pl) / w0 - 1 };
    }
    const c = g.countries[0], W = moneyWinners(g, c, 4, 20), same = moneyWinners(g, c, 4, 4);
    return { out, W: { lost: W.classes.reduce((s, x) => s + x.change, 0), wages: W.wages, credit: W.credit, creditChange: W.creditChange }, same: same.classes.every(x => x.change === 0) };
  })()`);
  const dP = r.out[20].P.prices - r.out[4].P.prices, dR = r.out[20].prices - r.out[4].prices;
  const wP = r.out[20].P.realWage - r.out[4].P.realWage, wR = r.out[20].rw - r.out[4].rw;
  // The card shows the difference between two settings: it should match what a year of the game does.
  assert(dP > 0.05 && Math.abs(dP - dR) < 0.3 * Math.abs(dR), `projected extra price rise ${dP.toFixed(3)} vs played ${dR.toFixed(3)}`);
  assert(wP < 0 && Math.abs(wP - wR) < 0.4 * Math.abs(wR) + 0.005, `projected real-wage change ${wP.toFixed(3)} vs played ${wR.toFixed(3)}`);
  assert(r.W.lost < 0 && r.W.wages < 0, 'faster money growth should cost savers and wage earners: ' + JSON.stringify(r.W));
  assert(r.W.credit <= 0 || r.W.creditChange < 0, 'and lighten borrowers\' debts: ' + JSON.stringify(r.W));
  assert(r.same, 'no change, no winners or losers');
});

test('governing without political capital: bills are free, interest groups name their price', () => {
  const r = run(`(() => {
    const g = createGame('price1', { size: 'small', countries: 8 }); setPlayer(g, 0); const c = g.countries[0];
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    c.reform = null; c.pc = 0;
    const opt = Object.keys(LAW_CATS.press.opts).find(o => o !== c.laws.press);
    const freeBill = proposeLaw(g, c, 'press', opt).ok && c.pc === 0;
    c.reform = null;
    const noMeet = !IG_ACTIONS.meet;
    // Every group's price is real: a bill it wants, or a policy that lifts its loyalty target.
    const prices = {}, checks = [];
    for (const f of FACTION_KEYS) {
      const P = interestPrices(g, c, f); prices[f] = P.map(o => o.kind);
      const pol = P.find(o => o.kind === 'policy');
      if (pol) {
        const A = interestTargets(g, c, c.policy).target[f], B = interestTargets(g, c, Object.assign({}, c.policy, { [pol.key]: pol.to })).target[f];
        checks.push({ f, shift: pol.shift, real: B - A, cost: pol.cost, key: pol.key });
      }
    }
    // Paying the policy price sets the policy, hands out no loyalty, and the group's target rises.
    const f = checks.length ? checks[0].f : null, pol = f && interestPrices(g, c, f).find(o => o.kind === 'policy');
    const loy0 = f && c.factions[f], pc0 = c.pc;
    const paid = f ? payInterestPrice(g, c, f, 'policy') : { ok: false };
    const set = f && Math.abs(c.policy[pol.key] - pol.to) < 1e-9, sameLoy = f && c.factions[f] === loy0, samePc = c.pc === pc0;
    const h = deserializeGame(serializeGame(g)), kept = f && h.countries[0].prices && h.countries[0].prices[f].kind === 'policy';
    // A bill price puts the bill forward for nothing.
    let lawPaid = null;
    c.reform = null;
    for (const k of FACTION_KEYS) { const L = interestPrices(g, c, k).find(o => o.kind === 'law' && !o.blocked); if (L) { lawPaid = payInterestPrice(g, c, k, 'law').ok && !!c.reform && c.reform.cat === L.cat; break; } }
    // AI governments pay prices too (a shaky government, now and then: 40 years across small seeds if one world stays calm), and the world stays sane.
    for (let i = 0; i < 480; i++) { tick(g); g.pending.length = 0; }
    let aiPaid = g.countries.filter(x => x.id !== 0 && x.prices && Object.keys(x.prices).length).length;
    for (const s of ['price2', 'price3']) {
      if (aiPaid >= 1) break;
      const g2 = createGame(s, { size: 'small', countries: 8 }); setPlayer(g2, 0);
      for (let i = 0; i < 480; i++) { tick(g2); g2.pending.length = 0; }
      aiPaid += g2.countries.filter(x => x.id !== 0 && x.prices && Object.keys(x.prices).length).length;
    }
    return { freeBill, noMeet, prices, checks, paid: paid.ok, set, sameLoy, pc: samePc, kept, lawPaid, aiPaid, bad: __sane(g) };
  })()`);
  assert(r.freeBill, 'a bill should cost no political capital');
  assert(r.noMeet, 'meetings bought with political capital are gone');
  assert(r.checks.length >= 2, 'most groups should have a policy price: ' + JSON.stringify(r.prices));
  for (const x of r.checks) assert(x.shift >= 0.5 && Math.abs(x.shift - x.real) < 1e-6 && isFinite(x.cost), 'a price lifts the target by what it says: ' + JSON.stringify(x));
  assert(r.paid && r.set && r.sameLoy && r.pc, 'paying a policy price sets the policy and hands out no loyalty or capital: ' + JSON.stringify([r.paid, r.set, r.sameLoy, r.pc, r.checks[0]]));
  assert(r.kept, 'the paid price survives a save');
  assert(r.lawPaid !== false, 'paying a bill price puts the bill forward');
  assert(r.aiPaid >= 1, 'AI governments should pay prices too');
  assert(r.bad.length === 0, r.bad.join('; '));
  console.log('    prices:', JSON.stringify(r.prices), '; AI nations that paid a price in 40 years:', r.aiPaid);
});

test('promises: a price paid binds the government; breaking it costs the group and its leader remembers', () => {
  const r = run(`(() => {
    const g = createGame('promise1', { size: 'small', countries: 8 }); setPlayer(g, 0); const c = g.countries[0];
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    let f = null, P = null;
    for (const k of FACTION_KEYS) { const x = interestPrices(g, c, k).find(o => o.kind === 'policy' && o.to > o.from); if (x) { f = k; P = x; break; } }
    if (!f) return { none: true };
    payInterestPrice(g, c, f, 'policy');
    const made = (c.promises || []).length === 1 && c.promises[0].key === P.key;
    // Kept for a few months: nothing happens.
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const stillOpen = c.promises.length === 1;
    const h = deserializeGame(serializeGame(g)), kept = h.countries[0].promises && h.countries[0].promises.length === 1;
    // Move the slider back: the promise breaks at the next month.
    const loy0 = c.factions[f], ld = c.igLeaders[f];
    c.policy[P.key] = P.from;
    const warned = promisesBrokenBy(c, c.policy).length === 1;
    tickPromises(g, c);
    const cost = brokenPromiseCost(g, c), broken = c.promises.length === 0, fell = c.factions[f] <= Math.max(0, loy0 - cost) + 1e-9;
    const remembers = (ld.mem || []).some(x => x.k === 'promiseBroken' && x.a === c.leader.id);
    const distrust = distrustOf(g, c, f) > 0.9;
    // AI governments keep their promises unless the budget forces them.
    for (let i = 0; i < 360; i++) { tick(g); g.pending.length = 0; }
    let made2 = 0, open2 = 0;
    for (const x of g.countries) if (x.id !== 0 && x.alive) open2 += (x.promises || []).length;
    const text = g.log.map(n => n.text).join('\\n');
    const brokenNews = (text.match(/breaks its promise/g) || []).length, paidNews = (text.match(/meets the price of/g) || []).length;
    return { made, stillOpen, kept, warned, broken, fell, remembers, distrust, open2, brokenNews, paidNews, bad: __sane(g) };
  })()`);
  if (r.none) { console.log('    no group asked for more spending in this world'); return; }
  assert(r.made && r.stillOpen, 'paying a policy price makes a promise that holds while kept');
  assert(r.kept, 'promises survive a save');
  assert(r.warned, 'the sliders card can tell which promise a policy breaks');
  assert(r.broken && r.fell && r.remembers && r.distrust, 'moving the slider back breaks the promise: loyalty falls, the leader remembers, the group distrusts us: ' + JSON.stringify(r));
  assert(r.bad.length === 0, r.bad.join('; '));
  console.log('    in the last 600 news items, prices paid:', r.paidNews, '; promises broken (news):', r.brokenNews, '; AI promises open at the end:', r.open2);
});

test('events audit: a petition considered is a real promise, a plotter left alone strikes by the coup rule', () => {
  const r = run(`(() => {
    const g = createGame('pledge1', { size: 'small', countries: 8 }); setPlayer(g, 0); const c = g.countries[0];
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    c.reform = null;
    const t = petitionTarget(c);
    if (!t) return { none: true };
    const ev = eventById('petition'), oi = ev.options.findIndex(o => o.label === 'Promise to consider it');
    presentEvent(g, c, ev, {}); const item = g.pending.pop(); resolveEvent(g, item, oi);
    const pr = (c.promises || []).find(x => x.kind === 'law' && x.cat === t.cat && x.opt === t.opt);
    const made = !!pr && pr.until === g.month + PROMISE.CONSIDER;
    // Waiting keeps it open; a save keeps it.
    tickPromises(g, c);
    const open = c.promises.includes(pr);
    const h = deserializeGame(serializeGame(g)), saved = (h.countries[0].promises || []).some(x => x.until === pr.until && x.cat === t.cat);
    // Bringing the bill forward turns it into an ordinary bill promise: a failed vote is no betrayal.
    const copy = deserializeGame(serializeGame(g)), c2 = copy.countries[0];
    proposeLaw(copy, c2, t.cat, t.opt); tickPromises(copy, c2);
    const pr2 = c2.promises.find(x => x.kind === 'law' && x.cat === t.cat);
    const debated = !!pr2 && pr2.until == null;
    c2.reform = null; const loy2 = c2.factions[t.f]; tickPromises(copy, c2);
    const noBetrayal = !c2.promises.some(x => x.kind === 'law' && x.cat === t.cat) && c2.factions[t.f] === loy2;
    // No bill by the deadline breaks it.
    const loy0 = c.factions[t.f]; g.month = pr.until; tickPromises(g, c);
    const broken = !c.promises.includes(pr) && c.factions[t.f] < loy0 && distrustOf(g, c, t.f) > 0.9;
    // Officers plotting, ignored: the general's loyalty falls; he strikes only if disloyal and ambitious enough.
    const pg = createGame('pledge2', { size: 'small', countries: 8 }); setPlayer(pg, 0);
    for (let i = 0; i < 3; i++) { tick(pg); pg.pending.length = 0; }
    const pc = pg.countries[0], gen = pc.generals[0];
    gen.loyalty = 40; gen.ambition = 80;
    const pev = eventById('plot'), ig = pev.options.findIndex(o => o.label === 'Ignore the rumors');
    const gov0 = pc.gov, n0 = pc.generals.length;
    pev.options[ig].run(pg, pc, { gen: gen.id });
    const calm = pc.gov === gov0 && pc.generals.includes(gen) && Math.abs(gen.loyalty - (40 - PLOT_IGNORED)) < 1e-9;
    gen.loyalty = 25; const out = pev.options[ig].run(pg, pc, { gen: gen.id });
    const struck = pc.gov !== gov0 || !pc.generals.includes(gen);
    // An AI government brings a pledged bill forward when its backers do not oppose it, and lets it lapse when they do.
    let aiKept = null, aiLapsed = null;
    for (const a of g.countries) {
      if (a.id === 0 || !a.alive) continue;
      const base = GOVS[a.gov].base;
      for (const cat of LAW_KEYS) for (const opt in LAW_CATS[cat].opts) {
        if (opt === a.laws[cat] || (cat === 'monetary' && opt === 'gold')) continue;
        let v = 0; for (const f in base) v += base[f] * lawPreference(a, cat, opt, f);
        const f0 = Object.keys(base)[0], saveReform = a.reform, saveP = a.promises;
        a.reform = null; a.promises = [];
        makePromise(g, a, f0, { kind: 'law', cat, opt, until: g.month + PROMISE.CONSIDER });
        const did = aiKeepPledge(g, a);
        if (v >= 0 && aiKept == null) aiKept = did && a.reform && a.reform.cat === cat && a.reform.opt === opt;
        if (v < 0 && aiLapsed == null) aiLapsed = !did && !a.reform;
        a.reform = saveReform; a.promises = saveP;
      }
    }
    return { made, open, saved, debated, noBetrayal, broken, calm, struck, out, aiKept, aiLapsed, bad: __sane(g) };
  })()`);
  if (r.none) { console.log('    no group petitions in this world'); return; }
  assert(r.made && r.open, 'promising to consider a petition makes a pledge with a deadline: ' + JSON.stringify(r));
  assert(r.saved, 'the pledge survives a save');
  assert(r.debated && r.noBetrayal, 'bringing the bill forward turns the pledge into a bill promise, and a failed vote is no betrayal: ' + JSON.stringify(r));
  assert(r.broken, 'no bill by the deadline breaks the promise: ' + JSON.stringify(r));
  assert(r.aiKept !== false && r.aiLapsed !== false, 'AI governments bring a pledged bill forward unless their backers oppose it: ' + JSON.stringify([r.aiKept, r.aiLapsed]));
  assert(r.calm, 'a plotter left alone grows bolder without striking while still fairly loyal: ' + JSON.stringify(r));
  assert(r.struck, 'a disloyal, ambitious plotter left alone strikes (and wins or is removed): ' + JSON.stringify(r));
  assert(r.bad.length === 0, r.bad.join('; '));
  console.log('    the ignored plotter:', r.out);
});

test('forcing a bill: no political capital, a backlash scaled by the shortfall, named rivals', () => {
  const r = run(`(() => {
    const g = createGame('force1', { size: 'small', countries: 8 }); setPlayer(g, 0); const c = g.countries[0];
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    // Find a bill with opponents.
    let pick = null;
    for (const cat of LAW_KEYS) for (const opt in LAW_CATS[cat].opts) {
      if (opt === c.laws[cat] || (cat === 'monetary' && opt === 'gold')) continue;
      const K = forceCosts(g, c, cat, opt);
      if (K.groups.length && (!pick || K.short > pick.K.short)) pick = { cat, opt, K };
    }
    if (!pick) return { none: true };
    c.reform = null; c.pc = 0;
    proposeLaw(g, c, pick.cat, pick.opt);
    const K = forceCosts(g, c, pick.cat, pick.opt), x = K.groups[0], ld = c.igLeaders[x.key];
    const loy0 = c.factions[x.key], leg0 = c.legitimacy;
    const res = lawAction(g, 'decree');
    const passed = c.laws[pick.cat] === pick.opt && !c.reform;
    const backlash = loy0 - c.factions[x.key] >= Math.min(loy0, x.drop) - 1e-6;
    const remembers = ld && (ld.mem || []).some(m => m.k === 'forced');
    const legit = leg0 - c.legitimacy >= K.legit - 1e-6 || c.legitimacy <= 0.01;
    // AI governments force stalled bills sometimes, and the world stays sane.
    let forced = 0; const keep = logNews; logNews = (game, text, kind, ids) => { if (/ (decrees|forces through) "/.test(text)) forced++; keep(game, text, kind, ids); };
    for (let i = 0; i < 360; i++) { tick(g); g.pending.length = 0; }
    logNews = keep;
    return { ok: res.ok, passed, backlash, remembers, legit, short: K.short, decree: K.decree, forced, bad: __sane(g) };
  })()`);
  if (r.none) { console.log('    no opposed bill in this world'); return; }
  assert(r.ok && r.passed, 'forcing passes the bill without political capital');
  assert(r.backlash && r.legit, 'opponents lose loyalty and the state legitimacy: ' + JSON.stringify(r));
  assert(r.remembers, 'the opposing leader remembers being forced');
  assert(r.bad.length === 0, r.bad.join('; '));
  console.log('    shortfall', r.short.toFixed(2), r.decree ? '(decree)' : '(forced vote)', '; AI bills forced in 30 years:', r.forced);
});

test('who pays a tax: each class\'s take-home income at once, as the economy computes it', () => {
  const r = run(`(() => {
    const g = createGame('tax-classes', { size: 'small', countries: 6 }); setPlayer(g, 0);
    for (let i = 0; i < 12; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0], from = Object.assign({}, c.policy), to = Object.assign({}, c.policy, { tax: c.policy.tax + 0.05 });
    const rows = classIncomeWinners(g, c, from, to), none = classIncomeWinners(g, c, from, from);
    // Play the tax rise for a step from the same save: incomes fall by about what the view says.
    const saved = serializeGame(g), inc = h => { const d = h.countries[0], o = {}; for (const p of provincesOf(h, 0)) for (const t of POP_KEYS) o[t] = (o[t] || 0) + Math.max(0, p.inc[t] || 0) * (p.pops[t] || 0); return o; };
    const a = deserializeGame(saved); tick(a); const A = inc(a);
    const b = deserializeGame(saved); b.countries[0].policy.tax = to.tax; tick(b); const B = inc(b);
    const played = {}; for (const t of POP_KEYS) if (A[t] > 0) played[t] = B[t] / A[t] - 1;
    return { rows, none: none.length, played };
  })()`);
  assert(r.none === 0, 'no change, no rows');
  assert(r.rows.length > 2 && r.rows.every(x => x.share < 0), 'a tax rise cuts every taxed class\'s take-home income: ' + JSON.stringify(r.rows));
  for (const x of r.rows) { const p = r.played[x.key]; if (p == null) continue; assert(Math.abs(p - x.share) < Math.abs(x.share) * 0.6 + 0.004, `${x.name}: shown ${x.share.toFixed(4)}, played ${p.toFixed(4)}`); }
});

test('whose pay the budget is: cutting the army cuts soldiers\' take-home income, as the economy computes it', () => {
  const r = run(`(() => {
    const g = createGame('state-pay', { size: 'small', countries: 6 }); setPlayer(g, 0);
    for (let i = 0; i < 12; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0], from = Object.assign({}, c.policy);
    const to = Object.assign({}, c.policy, { military: Math.max(0, c.policy.military - 1.5), education: c.policy.education + 1 });
    const rows = classIncomeWinners(g, c, from, to);
    const saved = serializeGame(g), inc = h => { const o = {}; for (const p of provincesOf(h, 0)) for (const t of POP_KEYS) o[t] = (o[t] || 0) + Math.max(0, p.inc[t] || 0) * (p.pops[t] || 0); return o; };
    const a = deserializeGame(saved); tick(a); const A = inc(a);
    const b = deserializeGame(saved); Object.assign(b.countries[0].policy, { military: to.military, education: to.education }); tick(b); const B = inc(b);
    const played = {}; for (const t of POP_KEYS) if (A[t] > 0) played[t] = B[t] / A[t] - 1;
    return { rows, played };
  })()`);
  const row = k => r.rows.find(x => x.key === k);
  assert(row('soldiers') && row('soldiers').share < 0, 'a cut in the army\'s budget cuts soldiers\' pay: ' + JSON.stringify(r.rows));
  assert(row('clerks') && row('clerks').share > 0, 'more for schools raises the clerks\' pay: ' + JSON.stringify(r.rows));
  for (const k of ['soldiers', 'clerks']) { const x = row(k), p = r.played[k]; assert(Math.abs(p - x.share) < Math.abs(x.share) * 0.6 + 0.004, `${x.name}: shown ${x.share.toFixed(4)}, played ${p.toFixed(4)}`); }
});

test('AI budgets read the same loyalty targets: a cut that angers an uneasy backer is taken halfway, paid for elsewhere', () => {
  const r = run(`(() => {
    const g = createGame('heed1', { size: 'small', countries: 10 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries.find(x => x.id !== 0 && x.alive && GOVS[x.gov].base.military);
    if (!c) return { none: true };
    const spend = () => SPEND_KEYS.reduce((s, k) => s + (c.policy[k] || 0), 0);
    c.policy.welfare = Math.max(c.policy.welfare, 4); c.policy.infrastructure = Math.max(c.policy.infrastructure, 3);
    const before = Object.assign({}, c.policy, { military: 5 });
    // An uneasy army: a cut to its budget is taken only halfway, and the money is found elsewhere.
    c.factions.military = 30; c.policy.military = 3;
    const s0 = spend();
    const held = aiHeedBackers(g, c, before), mil = c.policy.military, s1 = spend();
    // A loyal army: the cut goes through.
    c.factions.military = 70; c.policy.military = 3;
    Object.assign(c.policy, before, { military: 3 });
    const held2 = aiHeedBackers(g, c, before), mil2 = c.policy.military;
    // A tax rise is never held back, however the backers feel about it.
    for (const f of Object.keys(GOVS[c.gov].base)) c.factions[f] = 20;
    Object.assign(c.policy, before, { tax: before.tax + 0.05 });
    aiHeedBackers(g, c, before); const tax = c.policy.tax;
    for (let i = 0; i < 120; i++) { tick(g); g.pending.length = 0; }
    return { held, mil, held2, mil2, s0, s1, tax, want: before.tax + 0.05, bad: __sane(g) };
  })()`);
  if (r.none) return;
  assert(r.held >= 1 && Math.abs(r.mil - 4) < 1e-9, 'a cut that angers an uneasy army is taken halfway: ' + JSON.stringify(r));
  assert(Math.abs(r.s1 - r.s0) < 1e-6, 'the money comes from another line, so total spending is unchanged: ' + JSON.stringify(r));
  assert(r.held2 === 0 && r.mil2 === 3, 'a loyal army does not stop it: ' + JSON.stringify(r));
  assert(Math.abs(r.tax - r.want) < 1e-9, 'a tax rise goes through: ' + JSON.stringify(r));
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('the mandate: a honeymoon after a victory, worn down by failed bills and years in office; it sets what forcing costs', () => {
  const r = run(`(() => {
    const g = createGame('mandate1', { size: 'small', countries: 8 }); setPlayer(g, 0); const c = g.countries[0];
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    // The economy neither growing nor shrinking, so only the victory, the bills, the years and legitimacy count
    // (a world whose economy shrinks in its first months takes up to 0.3 off the mandate, by design).
    c.growthAvg = 0;
    c.mandateWin = g.month; c.billFails = []; c.legitimacy = 70;
    const fresh = mandateOf(g, c);
    c.mandateWin = g.month - 96; c.leader.since = g.month - 96; c.billFails = [g.month - 1, g.month - 3]; c.legitimacy = 30;
    const worn = mandateOf(g, c), parts = mandateParts(g, c).map(p => p[0]);
    let pick = null;
    for (const cat of LAW_KEYS) for (const opt in LAW_CATS[cat].opts) { if (opt !== c.laws[cat] && !pick && forceCosts(g, c, cat, opt).groups.length) pick = { cat, opt }; }
    const weak = pick && forceCosts(g, c, pick.cat, pick.opt);
    c.mandateWin = g.month; c.leader.since = g.month; c.billFails = []; c.legitimacy = 70;
    const strong = pick && forceCosts(g, c, pick.cat, pick.opt);
    const h = deserializeGame(serializeGame(g)), kept = h.countries[0].mandateWin === c.mandateWin;
    return { fresh, worn, parts, weak: weak && weak.legit, strong: strong && strong.legit, wd: weak && weak.groups[0].drop, sd: strong && strong.groups[0].drop, kept, pc: brokenPromiseCost(g, c) };
  })()`);
  assert(r.fresh > 0.3, 'a fresh victory gives a strong mandate: ' + r.fresh);
  assert(r.worn < 0, 'failed bills, low legitimacy and years in office wear it down: ' + r.worn + ' ' + r.parts.join(', '));
  assert(r.parts.some(p => /voted down/.test(p)) && r.parts.some(p => /years in office/.test(p)), 'the mandate says why');
  if (r.weak != null) assert(r.strong < r.weak && r.sd < r.wd, 'forcing costs less with a strong mandate');
  assert(r.pc < 10, 'a broken promise costs less with a strong mandate');
  assert(r.kept, 'the mandate survives a save');
});

test('retiring political capital: leaders, concessions and referendums cost what they really cost', () => {
  const r = run(`(() => {
    const g = createGame('retire1', { size: 'small', countries: 8 }); setPlayer(g, 0); const c = g.countries[0];
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    c.pc = 0;
    const t0 = c.treasury, coopt = igAction(g, 'workers', 'coopt');
    const paid = t0 - c.treasury, moderate = c.igLeaders.workers.stance === 'moderate';
    const disc = igAction(g, 'business', 'discredit');
    const noAppease = typeof appeaseFaction === 'undefined';
    // Referendums: free, but once a year.
    if (GOVS[c.gov].elections !== 'free') changeGovernment(g, c, 'democracy', 'reform', { keepLeader: true });
    c.laws.suffrage = 'universal'; c.reform = null;
    const cat = 'church', opt = Object.keys(LAW_CATS.church.opts).find(o => o !== c.laws.church);
    const r1 = holdReferendum(g, c, cat, opt), opt2 = Object.keys(LAW_CATS.press.opts).find(o => o !== c.laws.press), r2 = holdReferendum(g, c, 'press', opt2);
    g.month += 12; const r3 = holdReferendum(g, c, 'press', opt2);
    // A smear under a free press is sometimes exposed.
    c.laws.press = 'free'; let exposed = 0;
    for (let i = 0; i < 30; i++) { const before = c.legitimacy; c.legitimacy = 80; igAction(g, 'clergy', 'discredit'); if (80 - c.legitimacy > 5) exposed++; }
    return { coopt: coopt.ok, paid, moderate, disc: disc.ok, pc: c.pc, noAppease, r1: r1.ok, r2: r2.ok, r3: r3.ok, exposed };
  })()`);
  assert(r.coopt && r.moderate && r.paid > 0, 'co-opting needs no political capital but costs a salary: ' + JSON.stringify(r));
  assert(r.disc && r.pc === 0, 'discrediting needs no political capital');
  assert(r.noAppease, 'flat concessions are retired: hear their price instead');
  assert(r.r1 && !r.r2 && r.r3, 'referendums are free, but no more than one a year: ' + JSON.stringify(r));
  assert(r.exposed > 0 && r.exposed < 30, 'a smear is sometimes exposed by a free press: ' + r.exposed + ' of 30');
});

test('retiring political capital: characters and the press cost money, consequences and time', () => {
  const r = run(`(() => {
    const g = createGame('retire2', { size: 'small', countries: 8 }); setPlayer(g, 0); const c = g.countries[0];
    for (let i = 0; i < 12; i++) { tick(g); g.pending.length = 0; }
    c.pc = 0;
    const gen = c.generals[0], t0 = c.treasury;
    const h1 = characterAction(g, 'honor', gen.id), cost = t0 - c.treasury, h2 = characterAction(g, 'honor', gen.id);
    g.month += 12; const h3 = characterAction(g, 'honor', gen.id);
    let court = null;
    if (c.barons && c.barons.length) { const a = pressAction(g, 0, 'court'), b = pressAction(g, 0, 'court'); court = { a: a.ok, b: b.ok }; }
    const dis = (c.dissidents || [])[0], arrest = dis ? characterAction(g, 'arrest', dis.id).ok : null;
    return { h1: h1.ok, cost, h2: h2.ok, h3: h3.ok, pc: c.pc, court, arrest };
  })()`);
  assert(r.h1 && r.cost > 0 && r.pc === 0, 'honoring needs no political capital but costs money: ' + JSON.stringify(r));
  assert(!r.h2 && r.h3, 'the same person can be honored once a year');
  if (r.court) assert(r.court.a && !r.court.b, 'a paper can be courted once a year');
  if (r.arrest != null) assert(r.arrest, 'an arrest needs no political capital');
});

test('retiring political capital: cabinets, coalition partners and notable people', () => {
  const r = run(`(() => {
    const g = createGame('retire3', { size: 'small', countries: 8 }); setPlayer(g, 0); const c = g.countries[0];
    for (let i = 0; i < 24; i++) { tick(g); g.pending.length = 0; }
    c.pc = 0;
    const cand = candidatesFor(g, c, 'finance')[0], app = cand ? appointMinister(g, 'finance', cand.id).ok : null;
    const f = (c.figures || []).find(x => x.exile == null && !(x.patron > g.month));
    let pat = null; if (f) { const a = figureAction(g, f.id, 'patronize'), b = figureAction(g, f.id, 'patronize'); pat = { a: a.ok, b: b.ok }; }
    let co = null;
    if (c.coalition && c.coalition.partners.length) { const pt = c.coalition.partners[0], t0 = c.treasury; const x = coalitionAction(g, pt.id, 'concede'); co = { ok: x.ok, paid: t0 - c.treasury }; }
    return { app, pat, co, pc: c.pc };
  })()`);
  if (r.app != null) assert(r.app, 'appointing a minister needs no political capital');
  if (r.pat) assert(r.pat.a && !r.pat.b, 'patronage needs no political capital, once at a time: ' + JSON.stringify(r.pat));
  if (r.co) assert(r.co.ok && r.co.paid > 0, 'concessions to partners cost money, not political capital');
  assert(r.pc === 0, 'no political capital was spent');
});

test('retiring political capital: mobilization, default and remaking the state', () => {
  const r = run(`(() => {
    const g = createGame('retire4', { size: 'small', countries: 8 }); setPlayer(g, 0); const c = g.countries[0];
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    c.pc = 0; c.stability = 60;
    const mob = setMobilized(g, c, true).ok; setMobilized(g, c, false);
    const to = GOV_ORDER.find(k => k !== c.gov), first = attemptRegimeChange(g, to);
    callOffRegimeBid(g, c);
    const next = GOV_ORDER.find(k => k !== c.gov), o = regimeOptions(g, c).find(x => x.gov === next);
    return { mob, tried: c.lastRegimeTry === g.month, blocked: !!(o && o.reason && /five years/.test(o.reason)), pc: c.pc, defaultPc: DEFAULT_PC };
  })()`);
  assert(r.mob, 'mobilizing needs no political capital');
  assert(r.tried && r.blocked, 'remaking the state needs no political capital, but only once in five years: ' + JSON.stringify(r));
  assert(r.defaultPc === 0 && r.pc === 0, 'defaulting costs no political capital');
});

test('remaking the state is a bid carried out over months: paid carriers, odds from who backs and resists, flight after a harsher order', () => {
  const r = run(`(() => {
    const g = createGame('bid7', { size: 'small', countries: 8 }); setPlayer(g, 0); const c = g.countries[0];
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    c.stability = 60;
    const to = c.gov === 'junta' ? 'fascist' : 'junta';
    const kind = bidKind(c.gov, to), O = bidOdds(g, c, to);
    const t0 = c.treasury, gen0 = (c.generals || []).reduce((s, x) => s + x.loyalty, 0);
    const start = startRegimeBid(g, c, to);
    const sameGov = c.gov !== to, again = startRegimeBid(g, c, 'democracy').ok;
    tick(g); g.pending.length = 0;
    const paid = c.regimeBid && c.regimeBid.spent > 0 && c.regimeBid.progress === 1;
    const gen1 = (c.generals || []).reduce((s, x) => s + x.loyalty, 0);
    // Force the move to succeed and watch the consolidation.
    c.regimeBid.progress = c.regimeBid.need - 1;
    const rs = bidRng(g); const oldChance = rs.chance; rs.chance = () => true;
    const stats0 = c.regimeBid ? 1 : 0;
    // The move happens inside the month's tick.
    const clerks0 = provincesOf(g, c.id).reduce((s, p) => s + (p.pops.clerks || 0), 0);
    tick(g); g.pending.length = 0;
    rs.chance = oldChance;
    const moved = c.gov === to && c.regimeBid && c.regimeBid.stage === 'consolidate';
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const clerks1 = provincesOf(g, c.id).reduce((s, p) => s + (p.pops.clerks || 0), 0);
    return { kind, carriers: O.carriers.length, resist: O.resistance.length, chance: O.chance, start: start.ok, sameGov, again, paid, gen: gen1 > gen0, moved, fled: c.regimeBid ? c.regimeBid.fled.clerks : -1, clerks0, clerks1, harsh: GOVS[to].freedom < GOVS[c.prevGov].freedom - 15, stats: g.stats.regimeBids };
  })()`);
  assert(r.kind === 'force' && r.carriers >= 3 && r.resist >= 1 && r.chance > 0 && r.chance <= 0.9, 'a closed order goes by force, with carriers and resistance: ' + JSON.stringify(r));
  assert(r.start && r.sameGov && !r.again, 'a bid starts without changing the state, and only one at a time: ' + JSON.stringify(r));
  assert(r.paid && r.gen, 'each month the carriers are paid from the treasury and the generals\' loyalty rises: ' + JSON.stringify(r));
  assert(r.moved, 'after the preparation the move is made and the new order consolidates: ' + JSON.stringify(r));
  if (r.harsh) assert(r.fled > 0 && r.clerks1 < r.clerks0, 'under a harsher order clerks leave the country: ' + JSON.stringify(r));
  assert(r.stats && r.stats.started >= 1 && r.stats.won >= 1, 'bids are counted: ' + JSON.stringify(r));
});

test('every change of regime goes through the bid: a government refusing to step down, and events and movements that proclaim a new order', () => {
  const r = run(`(() => {
    const g = createGame('bid11', { size: 'small', countries: 8 }); setPlayer(g, 0); const c = g.countries[0];
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    if (GOVS[c.gov].elections !== 'free') changeGovernment(g, c, 'democracy', 'reform', { keepLeader: true });
    const winner = c.parties.find(p => p.id !== c.rulingParty).id, ruling0 = c.rulingParty, gov0 = c.gov;
    c.lastElection = { winner };
    const rs = bidRng(g); const oldChance = rs.chance;
    // Refusing to step down: the results are annulled, but the state is not remade until the army has carried it out.
    const shown = refusalOdds(g, c);
    const ref = resolveElectionLoss(g, 'refuse');
    const B = c.regimeBid;
    const refused = { ok: ref.ok, bid: !!B && B.kind === 'force' && B.need === 2 && !!B.carried && !!B.onFail, sameGov: c.gov === gov0, stillRuling: c.rulingParty === ruling0, army: !!B && bidOdds(g, c, B.to, B).carriers.some(x => x.key === 'carried'),
      oddsAsShown: !!B && Math.abs(bidOdds(g, c, B.to, B).chance - shown) < 1e-9, noCallOff: !callOffRegimeBid(g, c).ok && c.regimeBid === B };
    // It fails: the winners take office after all.
    rs.chance = () => false;
    B.progress = B.need - 1; tickRegimeBid(g, c);
    rs.chance = oldChance;
    const failed = { gone: !c.regimeBid, gov: c.gov === gov0, winner: c.rulingParty === winner };
    // A refusal the treasury cannot pay for collapses, and the winners take office too.
    setRulingParty(g, c, ruling0); c.lastElection = { winner };
    resolveElectionLoss(g, 'refuse');
    for (let i = 0; i < 8 && c.regimeBid; i++) { c.treasury = -(c.gdpNom || c.gdp) * 3; tickRegimeBid(g, c); }
    failed.unpaidWinner = !c.regimeBid && c.rulingParty === winner;
    // An event that grants a constitution, through the bid.
    c.lastRegimeTry = null; c.regimeBid = null;
    changeGovernment(g, c, 'absMonarchy', 'coup', { keepLeader: true });
    const ev = EVENTS.find(e => e.options && e.options.some(o => /Grant a constitution/.test(o.label)));
    const opt = ev.options.findIndex(o => /Grant a constitution/.test(o.label));
    const txt = ev.options[opt].run(g, c);
    const granted = { bid: !!c.regimeBid && c.regimeBid.to === 'constMonarchy' && c.regimeBid.need === 4 && !!c.regimeBid.carried, notYet: c.gov === 'absMonarchy', txt: /four months/.test(txt) };
    // It succeeds after its months.
    rs.chance = () => true;
    for (let i = 0; i < 4 && c.regimeBid && c.regimeBid.stage === 'prepare'; i++) { c.treasury = Math.max(c.treasury, 1e3); tickRegimeBid(g, c); }
    rs.chance = oldChance;
    granted.done = c.gov === 'constMonarchy';
    // A movement's demand to restore the monarchy starts a bid too.
    c.regimeBid = null; changeGovernment(g, c, 'democracy', 'reform', { keepLeader: true });
    MOVEMENTS.monarchist.demand.enact(g, c);
    const movement = !!c.regimeBid && c.regimeBid.to === 'constMonarchy' && c.gov === 'democracy';
    return { refused, failed, granted, movement, carried: g.stats.regimeBids.carried, bad: __sane(g) };
  })()`);
  for (const k in r.refused) assert(r.refused[k], 'refusing to step down starts a short bid by force carried by the army: ' + k + ' ' + JSON.stringify(r.refused));
  for (const k in r.failed) assert(r.failed[k], 'a failed refusal hands power to the winners: ' + k + ' ' + JSON.stringify(r.failed));
  for (const k in r.granted) assert(r.granted[k], 'a constitution granted in an event is carried out over months: ' + k + ' ' + JSON.stringify(r.granted));
  assert(r.movement, 'a movement demand met starts a bid instead of remaking the state at once');
  assert(r.carried >= 3, 'carried bids are counted');
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('a bid the treasury cannot pay collapses after some months instead of blocking the state forever', () => {
  const r = run(`(() => {
    const g = createGame('bid9', { size: 'small', countries: 8 }); setPlayer(g, 0); const c = g.countries[0];
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    c.stability = 60;
    const to = c.gov === 'junta' ? 'fascist' : 'junta';
    startRegimeBid(g, c, to);
    const months = [];
    for (let i = 0; i < 10; i++) { c.treasury = -(c.gdpNom || c.gdp) * 2; tick(g); g.pending.length = 0; months.push(c.regimeBid ? c.regimeBid.unpaid : 'gone'); }
    return { months, bid: !!c.regimeBid, stat: (g.stats.regimeBids || {}).unpaid || 0 };
  })()`);
  assert(!r.bid && r.stat === 1 && r.months.includes('gone') && r.months.indexOf('gone') >= 5, 'an unpaid bid waits, then collapses: ' + JSON.stringify(r));
});

test('AI governments remake the state by the same bid when the public fits another order better', () => {
  const r = run(`(() => {
    const g = createGame('bid8', { size: 'small', countries: 8 });
    const c = g.countries[1];
    c.stability = 70; c.monthsInRegime = 100; c.lastRegimeTry = null;
    // A public far from its regime, and a regime that would fit it.
    const to = c.gov === 'democracy' ? 'fascist' : 'democracy';
    c.ideo = { econ: GOVS[to].econ, auth: GOVS[to].auth };
    for (const f in GOVS[to].base) c.factions[f] = 90;
    const odds = bidOdds(g, c, to).chance;
    const rs = bidRng(g); rs.chance = () => true;
    aiRegimeBid(g, c);
    return { odds, bid: c.regimeBid ? c.regimeBid.to : null, to };
  })()`);
  assert(r.odds >= 0.55 && r.bid, 'an AI government with a reason and good odds starts a bid: ' + JSON.stringify(r));
});

test('pie charts: every chart\'s slices add up to the total it shows', () => {
  const r = run(`(() => {
    const g = createGame('pies1', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 24; i++) { tick(g); g.pending.length = 0; }
    const out = [], seen = {};
    for (const c of g.countries) {
      if (!c.alive) continue;
      for (const k in PIES) {
        const d = PIES[k](g, c);
        if (!d) continue;
        seen[k] = (seen[k] || 0) + 1;
        const sum = d.slices.reduce((s, x) => s + x.value, 0);
        out.push({ k, c: c.id, sum, total: d.total, n: d.slices.length, neg: d.slices.some(x => !(x.value > 0)), named: d.slices.every(x => x.label) });
      }
      for (let gi = 0; gi < GOOD_KEYS.length; gi++) for (const side of ['buy', 'sell']) {
        const d = pieGoodTrade(g, c, gi, side);
        if (!d) continue;
        seen.good = (seen.good || 0) + 1;
        out.push({ k: 'good-' + side, c: c.id, sum: d.slices.reduce((s, x) => s + x.value, 0), total: d.total, n: d.slices.length, neg: d.slices.some(x => !(x.value > 0)), named: d.slices.every(x => x.label) });
      }
      // Independent totals: the population and the trade.
      const pop = provincesOf(g, c.id).reduce((s, p) => s + POP_KEYS.reduce((t, k) => t + ((p.pops && p.pops[k]) || 0), 0), 0);
      out.push({ k: 'pops-check', c: c.id, sum: PIES.pops(g, c).total, total: pop, n: 1, neg: false, named: true });
    }
    return { out, seen };
  })()`);
  for (const k of ['clout', 'revenue', 'spending', 'cause', 'output', 'pops', 'jobs', 'trade', 'good']) assert(r.seen[k] > 0, 'no nation showed the ' + k + ' chart');
  for (const x of r.out) {
    assert(Math.abs(x.sum - x.total) <= Math.max(1e-9, 1e-6 * Math.abs(x.total)), `${x.k} (nation ${x.c}): slices add up to ${x.sum}, the chart shows ${x.total}`);
    assert(!x.neg && x.named, `${x.k} (nation ${x.c}): every slice is positive and named`);
  }
  console.log('    charts checked:', JSON.stringify(r.seen));
});

test('automatic research: the queue comes first, then the academy chooses; with it off, the scientists sit idle', () => {
  const r = run(`(() => {
    const g = createGame('research1', { size: 'small', countries: 8 }); setPlayer(g, 0);
    tick(g); g.pending.length = 0;
    const c = g.countries[0], R = ensureResearch(c);
    const avail = TECH_KEYS.filter(id => techAvailable(c, id));
    // Queue two projects: the second is taken up when the first is done.
    R.current = null; R.queue = [];
    const q1 = queueResearch(g, avail[0]), q2 = queueResearch(g, avail[1]);
    tickResearch(g, c); const first = R.current;
    R.progress = TECHS[first].cost; tickResearch(g, c); tickResearch(g, c); const second = R.current;
    // Empty queue: the academy chooses.
    R.progress = TECHS[second].cost; tickResearch(g, c); tickResearch(g, c); const academy = R.current, picked = R.picked;
    // Turned off: idle.
    R.auto = false; R.current = null; tickResearch(g, c); const idle = R.current;
    // A queued project waits for its prerequisites; the queue is capped.
    const locked = TECH_KEYS.find(id => !techAvailable(c, id) && !R.done.includes(id));
    R.queue = []; queueResearch(g, locked); tickResearch(g, c); const waits = R.current == null && R.queue.includes(locked);
    for (const id of TECH_KEYS) queueResearch(g, id);
    return { q: q1.ok && q2.ok, first, second, want: avail.slice(0, 2), academy, picked, idle, waits, len: R.queue.length, max: RESEARCH_QUEUE_MAX };
  })()`);
  assert(r.q && r.first === r.want[0] && r.second === r.want[1], 'the queue is researched in order: ' + JSON.stringify(r));
  assert(r.academy && r.picked === 'academy', 'with the queue empty, the academy chooses: ' + JSON.stringify(r));
  assert(r.idle == null, 'with the academy turned off, research waits for the player');
  assert(r.waits, 'a queued project waits for its prerequisites: ' + JSON.stringify(r));
  assert(r.len === r.max, 'the queue is short: ' + JSON.stringify(r));
});

test('technology spreads only along real ties: machines bought, skilled migrants and students abroad, never as a catch-up bonus', () => {
  const r = run(`(() => {
    const g = createGame('spread1', { size: 'small', countries: 8 });
    tick(g); g.pending.length = 0;
    const c = g.countries[0], o = g.countries[1], R = spreadState(c);
    // o knows Assembly Lines, nobody else does; we are working on something else.
    for (const x of g.countries) { ensureResearch(x).done = x === o ? ['assembly'] : []; x.research.current = null; x.research.secret = null; }
    R.current = 'civilService'; R.learn = {}; R.from = {}; R.mig = {}; R.migY = {}; R.alumni = {}; R.abroad = [];
    while (g.month % 12 === 0 || g.month % 12 === SPREAD.STUDY_MONTH) g.month++;
    const key = o.id + ':' + c.id + ':' + GOOD_KEYS.indexOf('tools');
    const toolsUse = (c.econ.D.tools || 0) * g.worldMarket.prices.tools / 1e6;
    // No ties: nothing is learned, however far behind we are.
    g._flows = { m: g.month, map: {} };
    tickTechSpread(g);
    const none = R.learn.assembly || 0;
    // Machines: a fifth of the tools our works use come from o.
    g._flows = { m: g.month, map: { [key]: [1, toolsUse * 0.2] } };
    tickTechSpread(g);
    const mach = R.learn.assembly || 0, machFrom = Object.keys(R.from.assembly || {});
    // The same machines, with o keeping the technology for its own firms: nothing.
    o.research.secret = { tech: 'assembly', until: g.month + 60 };
    R.learn = {}; R.from = {};
    tickTechSpread(g);
    const secret = R.learn.assembly || 0;
    o.research.secret = null;
    // Skilled workers from o: counted as they cross, and they teach from the next year.
    g._flows = { m: g.month, map: {} };
    spreadMigrants(g, c.id, o.id, spreadBase(c).workers * 0.01);
    R.migY = R.mig; R.mig = {}; R.learn = {}; R.from = {};
    tickTechSpread(g);
    const mig = R.learn.assembly || 0, migFrom = Object.keys(R.from.assembly || {});
    // Students: sent in September to the nation that knows more, fees paid to its treasury, home four years later.
    R.migY = {}; R.learn = {}; R.from = {};
    o.uni = Math.max(o.uni || 0, (c.uni || 0) + 0.05); c.sec = Math.max(c.sec || 0, 0.3); c.policy.education = 4;
    setRel(g, c.id, o.id, 20);
    for (const x of g.countries) if (x !== c && x !== o) x.alive = false;
    while (g.month % 12 !== SPREAD.STUDY_MONTH) g.month++;
    const tC = c.treasury, tO = o.treasury;
    tickTechSpread(g);
    const sent = R.abroad.slice(), paidOut = tC - c.treasury, paidIn = o.treasury - tO;
    g.month = sent.length ? sent[0].back : g.month;
    tickTechSpread(g);
    const alumni = R.alumni[o.id] ? { n: R.alumni[o.id].n, k: R.alumni[o.id].k.slice() } : null;
    R.learn = {}; R.from = {};
    while (g.month % 12 === 0 || g.month % 12 === SPREAD.STUDY_MONTH) g.month++;
    tickTechSpread(g);
    const stud = R.learn.assembly || 0;
    // Our academy takes up the bank when it turns to the technology.
    R.current = 'assembly'; R.progress = 0; R.learn.assembly = 100;
    spreadIntoResearch(c);
    const into = R.progress;
    // A bank that covers the cost: our works adopt it without the academy.
    R.current = 'civilService'; R.learn.assembly = TECHS.assembly.cost; R.from.assembly = { ['m:' + o.id]: TECHS.assembly.cost * 0.7, ['s:' + o.id]: TECHS.assembly.cost * 0.3 };
    g._flows = { m: g.month, map: {} };
    tickTechSpread(g);
    const adopted = hasTech(c, 'assembly'), origin = c.research.origin.assembly, news = g.log.slice(-5).map(n => n.text).join(' | ');
    // Saved with the game.
    const g2 = deserializeGame(serializeGame(g)), c2 = g2.countries[0];
    return { none, mach, machFrom, secret, mig, migFrom, sent, paidOut, paidIn, alumni, stud, into, adopted, origin, news, oid: o.id,
      saved: !!(c2.research.origin && c2.research.origin.assembly && c2.research.alumni && c2.research.alumni[o.id]) };
  })()`);
  assert(r.none === 0, 'no ties, no know-how: ' + r.none);
  assert(r.mach > 0 && r.machFrom.includes('m:' + r.oid), 'machines bought from a nation that knows it teach it: ' + JSON.stringify(r));
  assert(r.secret === 0, 'a technology kept secret travels in no machines: ' + r.secret);
  assert(r.mig > 0 && r.migFrom.includes('p:' + r.oid), 'skilled migrants teach it: ' + JSON.stringify(r));
  assert(r.sent.length === 1 && r.sent[0].at === r.oid && r.sent[0].n >= 10, 'students go to the nation that knows more: ' + JSON.stringify(r.sent));
  assert(r.paidOut > 0 && r.paidIn > 0, 'their fees and keep go from our treasury to the host: ' + r.paidOut + ' ' + r.paidIn);
  assert(r.alumni && r.alumni.n > 0 && r.alumni.k.includes('assembly'), 'they come home knowing what their hosts knew: ' + JSON.stringify(r.alumni));
  assert(r.stud > 0, 'and teach it: ' + r.stud);
  assert(r.into >= 100, 'the academy takes up the bank: ' + r.into);
  assert(r.adopted && r.origin && r.origin.own < 0.01 && r.origin.by[0][0] === r.oid && r.origin.by[0][1] === 'm', 'a full bank is adopted, and where it came from is kept: ' + JSON.stringify(r.origin));
  assert(/adopts Assembly Lines, learned from the machines it buys from/.test(r.news), 'the news says where it came from: ' + r.news);
  assert(r.saved, 'the ties and origins are saved');
});

test('war visuals, military summary, and seasons: fronts, arrows, pockets, counters, and read-only safety', () => {
  const fs = require('fs'), path = require('path'), vm = require('vm');
  const { ctx, run: runWv } = loadGame();
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'warvisuals.js'), 'utf8'), ctx, { filename: 'warvisuals.js' });
  const r = runWv(`(() => {
    const g = createGame('warviz1', { size: 'small', countries: 8 });
    setPlayer(g, 0);
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const p0 = g.countries[0];
    const nbId = getNeighbors(g, 0)[0];
    const war = declareWar(g, 0, nbId);
    war.posture = war.posture || {};
    war.posture[0] = 'offensive';
    // Create an occupied province along the front.
    const enemyProvs = g.world.provinces.filter(p => p.owner === nbId && p.id !== g.countries[nbId].capital);
    if (enemyProvs.length) enemyProvs[0].occ = 0;
    // Clear _seaSet to verify computeWarMapData never mutates game._seaSet.
    delete g._seaSet;
    const before = serializeGame(g);
    const wdata = WarVisuals.computeWarMapData(g);
    const ms = WarVisuals.militarySummary(g, p0);
    const sJan = WarVisuals.warSeasonInfo({ month: 0, world: g.world, countries: g.countries, player: 0 }, 0);
    const sJul = WarVisuals.warSeasonInfo({ month: 6, world: g.world, countries: g.countries, player: 0 }, 0);
    const after = serializeGame(g);
    const finiteFronts = wdata.fronts.every(f => f.points.every(pt => Number.isFinite(pt[0]) && Number.isFinite(pt[1])));
    const finiteCounters = wdata.counters.every(ct => Number.isFinite(ct.x) && Number.isFinite(ct.y) && ct.army > 0);
    const finiteArrows = wdata.arrows.every(a => Number.isFinite(a.fromX) && Number.isFinite(a.toX));
    return {
      sameState: before === after,
      noSeaSetMut: g._seaSet === undefined,
      fronts: wdata.fronts.length,
      arrows: wdata.arrows.length,
      clashes: wdata.clashes.length,
      counters: wdata.counters.length,
      finiteFronts,
      finiteCounters,
      finiteArrows,
      generals: ms.generals.length,
      hasCommander: ms.generals.some(x => x.isCommander),
      supplyValid: ['supplied', 'tight', 'shortage'].includes(ms.supplyStatus),
      msFronts: ms.fronts.length,
      seasonsOpposite: sJan.name !== sJul.name,
    };
  })()`);
  assert(r.sameState && r.noSeaSetMut, 'war visuals and military summary must be strictly read-only: ' + JSON.stringify(r));
  assert(r.fronts > 0 && r.finiteFronts, 'active war should trace finite frontline polylines: ' + JSON.stringify(r));
  assert(r.arrows > 0 && r.finiteArrows, 'offensive war should produce finite operational advance arrows: ' + JSON.stringify(r));
  assert(r.clashes > 0 && r.counters >= 2 && r.finiteCounters, 'active war should produce clashes and army counters: ' + JSON.stringify(r));
  assert(r.generals >= 1 && r.hasCommander && r.supplyValid && r.msFronts >= 1, 'military summary should include commander, supply, and active fronts: ' + JSON.stringify(r));
  assert(r.seasonsOpposite, 'January and July should produce different seasons: ' + JSON.stringify(r));

  // Regression: war declarations/joins/stalemated battles dirty the map, balanced/weaker players & junior allies still get arrows, recent battles pulse, and wvHasActiveAnim tracks active wars.
  const reg = runWv(`(() => {
    const g = createGame('warviz2', { size: 'small', countries: 8 });
    setPlayer(g, 0);
    const animPeace = WarVisuals.wvHasActiveAnim(g);
    const nbId = getNeighbors(g, 0)[0];
    g.mapDirty = false;
    const war = declareWar(g, nbId, 0); // AI declares on player
    const dirtyDeclare = g.mapDirty;
    const third = g.countries.find(c => c.alive && c.id !== 0 && c.id !== nbId);
    g.mapDirty = false;
    if (third) joinWar(g, war, third.id, 'b');
    const dirtyJoin = g.mapDirty;
    // Weaker player on balanced posture (as a junior ally if third joined ahead, or lead) still gets an advance arrow.
    g.countries[0].army = Math.max(1000, g.countries[nbId].army * 0.25);
    war.posture = { [nbId]: 'offensive', [0]: 'balanced' };
    // Simulate a stalemated battle record (defender held) and check clash marker + mapDirty.
    const enemySector = g.world.provinces.find(p => p.owner === nbId && p.neighbors.some(q => g.world.provinces[q].owner === 0));
    if (enemySector) recordBattle(g, war, { p: enemySector.id, at: 0, df: nbId, side: 'B', win: false, deadA: 50, deadD: 40 });
    const d = WarVisuals.computeWarMapData(g);
    const playerArrows = d.arrows.filter(a => a.isPlayerAttack);
    const recentBattleClash = enemySector ? d.clashes.some(cl => cl.pid === enemySector.id && cl.recent) : true;
    const animWar = WarVisuals.wvHasActiveAnim(g);
    return { animPeace, animWar, dirtyDeclare, dirtyJoin, playerArrows: playerArrows.length, recentBattleClash };
  })()`);
  assert(!reg.animPeace && reg.animWar, 'wvHasActiveAnim should be false at peace and true during war: ' + JSON.stringify(reg));
  assert(reg.dirtyDeclare && reg.dirtyJoin, 'declareWar and joinWar should set game.mapDirty = true: ' + JSON.stringify(reg));
  assert(reg.playerArrows >= 1, 'weaker player on balanced posture should still see an advance arrow: ' + JSON.stringify(reg));
  assert(reg.recentBattleClash, 'recent battles in war.battles should appear as pulsing clashes even without province flip: ' + JSON.stringify(reg));
});

test('railways and ports: seeded, built by the player and the ministries, raising output where they stand', () => {
  const r = run(`(() => {
    const g = createGame('lines1', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0], E = c.econ, mine = g.world.provinces.filter(p => p.owner === c.id);
    const seeded = g.world.provinces.some(p => p.rail > 0) && g.world.provinces.some(p => p.port > 0) && g.world.provinces.every(p => !p.port || p.coastal);
    // Read now: over the years below the nation may lose its capital, and the reseeding at the end goes by the owners of that day.
    const cap = g.world.provinces[c.capital], capRail = cap.rail;
    // A province's railway and port raise its buildings' output, a port most for mines and factories.
    const plain = { rail: 0, port: 0 }, lined = { rail: 2, port: 1 };
    const fac = infraFactor(plain, BUILDINGS.steelMill) === 1 && infraFactor(lined, BUILDINGS.steelMill) > infraFactor(lined, BUILDINGS.farm) && infraFactor(lined, BUILDINGS.farm) > 1;
    // The player orders a line where there is room; it is paid up front and opens after its months.
    const p = mine.find(x => lineLevel(x, 'rail') < INFRA.MAX);
    E.statePool = 1e12; E.lineFund = 0; const before = lineLevel(p, 'rail');
    const o = orderLine(g, 'rail', p.id), again = orderLine(g, 'rail', p.id);
    const inland = mine.find(x => !x.coastal), noPort = inland ? !orderLine(g, 'port', inland.id).ok : true;
    const spending = lineSpend(E) > 0;
    for (let i = 0; i < INFRA.MONTHS.rail + 1; i++) { tick(g); g.pending.length = 0; }
    const opened = lineLevel(p, 'rail') === before + 1 && !(E.lines || []).some(l => l.prov === p.id && l.kind === 'rail' && l.funder === 'you');
    // Rough ground costs more.
    const flat = Object.assign({}, p, { rough: 0, rail: 0 }), steep = Object.assign({}, p, { rough: 1, rail: 0 });
    const dearer = lineCost(c, steep, 'rail') > lineCost(c, flat, 'rail') * 2;
    // AI nations build lines by the same rule over the years.
    const railAt = () => g.world.provinces.reduce((s, x) => s + (x.owner > 0 ? x.rail || 0 : 0), 0) + g.countries.reduce((s, k) => s + (k.id > 0 && k.econ ? (k.econ.lines || []).length : 0), 0);
    const r0 = railAt();
    for (let i = 0; i < 48; i++) { tick(g); g.pending.length = 0; }
    const aiBuilt = railAt() > r0;
    // Old saves without lines get them seeded once.
    delete g.linesSeeded; for (const x of g.world.provinces) { delete x.rail; delete x.port; }
    tick(g); g.pending.length = 0;
    const reseeded = g.linesSeeded && g.world.provinces.some(x => x.rail > 0);
    return { seeded, capRail, fac, ok: o.ok, again: again.ok, noPort, spending, opened, dearer, aiBuilt, reseeded, bad: __sane(g) };
  })()`);
  assert(r.seeded, 'nations start with railways and ports, ports only on coasts');
  assert(r.capRail > 0, 'the capital starts with a railway');
  assert(r.fac, 'railways and ports raise output, ports most for industry: ' + JSON.stringify(r));
  assert(r.ok && !r.again, 'a line can be ordered once at a time in a province');
  assert(r.noPort, 'no port inland');
  assert(r.spending, 'a line under way is construction spending');
  assert(r.opened, 'the line opens after its months: ' + JSON.stringify(r));
  assert(r.dearer, 'mountains make railways dearer');
  assert(r.aiBuilt, 'AI nations build lines');
  assert(r.reseeded, 'old saves get their lines seeded');
  assert(!r.bad.length, 'sane: ' + r.bad.join(', '));
});

test('control of the provinces (13g step 1): five causes, a breakdown, and taxes read it', () => {
  const r = run(`(() => {
    const g = createGame('ctl1', { countries: 10 }); tick(g); g.pending.length = 0;
    const c = g.countries.filter(x => x.alive).sort((a, b) => provincesOf(g, b.id).length - provincesOf(g, a.id).length)[0];
    const mine = provincesOf(g, c.id), cap = g.world.provinces[c.capital];
    const all = g.world.provinces.filter(p => p.owner >= 0 && p._control != null);
    const inRange = all.every(p => p._control >= 0 && p._control <= 100 && provReach(p) > 0 && provReach(p) <= 1);
    const capCtl = provControl(cap);
    const p = mine.filter(x => x.id !== c.capital).sort((a, b) => provControl(b) - provControl(a))[0];
    const before = provControl(p), reach0 = provReach(p);
    // A fresh conquest is held less firmly, and pays less.
    const core0 = p.core, conq0 = p.conquered; p.core = (c.id + 1) % g.countries.length; p.conquered = { month: g.month, from: p.core };
    updateReach(g, c); const conq = provControl(p), conqReach = provReach(p), why = controlWhyText(g, c, p).map(x => x.key);
    p.core = core0; p.conquered = conq0;
    // An autonomous region is capped; a federation's states keep a share; a zone's light taxes are kept by the people.
    p.designation = 'autonomous'; updateReach(g, c); const auto = provControl(p);
    p.designation = 'sez'; updateReach(g, c); const sez = provReach(p);
    p.designation = null; c.federal = true; updateReach(g, c); const fed = provReach(p); c.federal = false; updateReach(g, c);
    // The administration spread thin: where only a fifth of the officials it needs are at their posts (14m step 2).
    const sv0 = p._offServing, ow0 = p._offOwner; p._offOwner = p.owner; p._offServing = officialsNeed(p) * 0.2; updateReach(g, c);
    const thin = provControl(p), thinWhy = controlWhyText(g, c, p).some(x => x.key === 'admin');
    p._offServing = sv0; p._offOwner = ow0; updateReach(g, c);
    const o = controlOf(g, c);
    return { inRange, capCtl, before, reach0, conq, conqReach, why, auto, sez, fed, thin, thinWhy, nation: o.control, worst: !!o.worst, K: CONTROL, bad: __sane(g) };
  })()`);
  assert(r.inRange, 'control is 0-100 and the tax share 0-1');
  assert(r.capCtl >= 70, 'the capital is held firmly: ' + r.capCtl);
  assert(r.conq < r.before - 10 && r.conqReach <= r.reach0 && r.why.includes('conquest'), 'a fresh conquest is held less firmly and pays less, and the breakdown says why: ' + JSON.stringify(r));
  assert(r.auto <= r.K.AUTONOMY_CAP + 1e-9, 'an autonomous region is held no tighter than its cap');
  assert(r.sez < r.reach0 * 0.5, "a special economic zone's light taxes");
  assert(Math.abs(r.fed - r.reach0 * r.K.FEDERAL) < 0.02, "a federation's states keep their share: " + JSON.stringify(r));
  assert(r.thin < r.before && r.thinWhy, 'an administration spread thin loosens control, and says so');
  assert(r.nation > 0 && r.worst, 'the nation average');
  assert(!r.bad.length, 'sane: ' + r.bad.join(', '));
});

test('control of the provinces (13g step 2): soldiers, crackdowns and the officials at their posts read it', () => {
  const r = run(`(() => {
    const g = createGame('ctl2', { countries: 10 }); tick(g); g.pending.length = 0;
    const c = g.countries.filter(x => x.alive).sort((a, b) => provincesOf(g, b.id).length - provincesOf(g, a.id).length)[0];
    const mine = provincesOf(g, c.id);
    const p = mine.filter(x => x.id !== c.capital).sort((a, b) => provControl(b) - provControl(a))[0];
    updateReach(g, c);
    const draft0 = provDraft(p), bite0 = provBite(p), share0 = c._draftShare, nbite0 = c._bite, want0 = armyTarget(c);
    const jobs0 = provinceJobs(c, p).soldiers;
    // A fresh conquest of another people: fewer of its men on the registers, the police reach fewer.
    const core0 = p.core, conq0 = p.conquered, cult0 = p.cult;
    p.core = (c.id + 1) % g.countries.length; p.conquered = { month: g.month, from: p.core };
    p.cult = { [c.culture === 0 ? 1 : 0]: 1 };
    updateReach(g, c);
    const ctl = provControl(p), draft1 = provDraft(p), bite1 = provBite(p), share1 = c._draftShare, want1 = armyTarget(c);
    const jobs1 = provinceJobs(c, p).soldiers;
    // Separatists there: the police arrest fewer of them than where the state holds the land.
    const firm = mine.filter(x => x !== p && provControl(x) >= CONTROL.FULL), firmN = firm.length;
    const weakBite = biteOver([p]), fullBite = biteOver(firm);
    p.core = core0; p.conquered = conq0; p.cult = cult0; updateReach(g, c);
    // The officials: where few posts are filled, the administration is spread thinner there.
    // (The officials at the administration's posts, 14m step 2: stateservices.js.)
    const f0 = p.pops.officials, s0 = p._offServing; p._offServing = 0; updateReach(g, c);
    const unstaffed = provControl(p), unstaffedWhy = (p._ctlWhy || []).some(e => e[0] === 'admin');
    p._offServing = s0; updateReach(g, c);
    // A province with the officials it needs at their posts (and a few over) counts as fully staffed.
    p._offServing = officialsNeed(p) * 1.1; updateReach(g, c); const policed = p._ctlStaffed, morePosts = true;
    p._offServing = s0; updateReach(g, c);
    // An occupied province gives us no men and our police do not reach it.
    // Minorities barred from office do not serve: the same posts, filled by those barred, leave it thinly run.
    // (Read here as for a province not yet hired for this month: the officials who live there.)
    const ex0 = p.excl, o0 = p._offOwner; p._offOwner = -1; p.pops.officials = officialsNeed(p) * 1.5; updateReach(g, c); const openStaffed = p._ctlStaffed;
    p.excl = 0.9; updateReach(g, c); const barredStaffed = p._ctlStaffed, barredWhy = (p._ctlWhy || []).some(e => e[0] === 'admin');
    p.excl = ex0; p.pops.officials = f0; p._offOwner = o0; updateReach(g, c);
    // A province that changes hands is not read at its old owner's hold.
    const own0 = p.owner; p.owner = (c.id + 1) % g.countries.length; const handed = provDraft(p) === 1 && !ctlCurrent(p); p.owner = own0;
    p.occ = (c.id + 1) % g.countries.length; updateReach(g, c); const occDraft = provDraft(p), occBite = provBite(p); p.occ = undefined; updateReach(g, c);
    const staffed = provControl(p);
    // The movement crackdown bites only as far as the police reach.
    const M = ensureMovements(c), k = MOVEMENT_KEYS[0];
    const own = g.world.provinces.filter(x => x.owner === c.id), bites = own.map(x => x._bite);
    const crack = b => { c.jail = undefined; c.prisoners = undefined; M[k].support = 40; M[k].radicalism = 20; for (const x of own) x._bite = b; suppressMovement(g, c, k); while (c.crackdown) tickCrackdownOp(g, c); return M[k].support; };
    c.policy.police = 3;
    const full = crack(1), half = crack(0.5);
    amnesty(g, c); own.forEach((x, i) => { x._bite = bites[i]; });
    updateReach(g, c);
    return { draft0, bite0, share0, nbite0, want0, jobs0, ctl, draft1, bite1, share1, want1, jobs1, weakBite, fullBite, firmN, policed, morePosts, openStaffed, barredStaffed, barredWhy, handed, occDraft, occBite, unstaffed, unstaffedWhy, staffed, full, half, K: CONTROL, bad: __sane(g) };
  })()`);
  assert(r.draft0 > 0.9 && r.bite0 > 0.9, 'a province held firmly gives its men and its police reach its people: ' + JSON.stringify(r));
  assert(r.draft1 < r.draft0 - 0.02 && Math.abs(r.draft1 - r.ctl / r.K.FULL) < 1e-9, 'a fresh conquest of another people gives fewer men, as far as control holds: ' + JSON.stringify(r));
  assert(r.bite1 < r.bite0 - 0.02, 'and the police reach fewer of its people');
  assert(r.share1 < r.share0 && r.want1 < r.want0, 'the nation can call up fewer men and wants a smaller army: ' + JSON.stringify(r));
  assert(r.jobs1 < r.jobs0, 'fewer recruits are sought in the weakly held province: ' + JSON.stringify(r));
  assert(r.firmN > 0 && r.weakBite < r.fullBite, 'separatist arrests reach fewer where the hold is weak: ' + JSON.stringify(r));
  assert(r.morePosts && r.policed === 1, 'a province with the officials it needs at their posts (and a few over) counts as fully staffed: ' + JSON.stringify(r));
  assert(r.openStaffed === 1 && r.barredStaffed < 0.3 && r.barredWhy, 'minorities barred from office leave the posts empty and the administration thin: ' + JSON.stringify(r));
  assert(r.handed, "a province that changes hands is not read at its old owner's hold");
  assert(r.occDraft === 0 && r.occBite === 0, 'an occupied province gives no men and the police do not reach it');
  assert(r.unstaffed < r.staffed && r.unstaffedWhy, 'a province whose officials posts stand empty is held less firmly, and says so: ' + JSON.stringify(r));
  assert(r.half > r.full, 'a crackdown where the police reach half the people leaves the movement stronger: ' + JSON.stringify(r));
  assert(!r.bad.length, 'sane: ' + r.bad.join(', '));
});

test('control of the provinces (13g step 3): unrest, stability and separatism read it', () => {
  const r = run(`(() => {
    const g = createGame('ctl3', { countries: 10 }); for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries.filter(x => x.alive).sort((a, b) => provincesOf(g, b.id).length - provincesOf(g, a.id).length)[0];
    c.federal = false;
    const mine = provincesOf(g, c.id);
    for (const q of mine) { q.designation = null; if (q.core !== c.id) { q.core = c.id; q.conquered = null; } }
    const p = mine.filter(x => x.id !== c.capital).sort((a, b) => b.pop - a.pop)[0];
    const part = (k, re) => (c._why[k].parts.find(x => re.test(x[0])) || [null, 0])[1];
    const old = k => c._why[k].parts.some(x => x[0] === 'Unintegrated conquests' || x[0] === 'Separatism');
    updateReach(g, c); c.separatists = {}; tickCountry(g, c);
    const held0 = c._unheld, pu0 = provUnheld(p), unrest0 = part('unrest', /held weakly/), stab0 = part('stability', /held weakly/), rel0 = p.unrestRel;
    const oldTerms = old('unrest') || old('stability') || old('legitimacy');
    // A fresh conquest of another people, restless: part of it is ungoverned.
    const core0 = p.core, cult0 = p.cult, rel = p.unrestRel;
    const foe = g.countries.find(x => x.alive && x.id !== c.id);
    p.core = foe.id; p.conquered = { month: g.month, from: foe.id }; p.cult = { [foe.culture]: 1 };
    tickPeoples(g); updateReach(g, c);
    const ctl = provControl(p), pu1 = provUnheld(p), held1 = c._unheld, ground1 = p._sepGround;
    for (let i = 0; i < 6; i++) { updateReach(g, c); tickCountry(g, c); }
    const unrest1 = part('unrest', /held weakly/), stab1 = part('stability', /held weakly/), heldT = c._unheld, rel1 = p.unrestRel, where1 = UNREST_WHERE[UNHELD_LABEL](g, c, p) > 0 && provincesOf(g, c.id).every(q => q === p || UNREST_WHERE[UNHELD_LABEL](g, c, q) <= UNREST_WHERE[UNHELD_LABEL](g, c, p) + 1e-9);
    // The share the nation does not hold is its provinces' by their people.
    let w = 0, sum = 0; for (const q of provincesOf(g, c.id)) { w += q.pop; sum += provUnheld(q) * q.pop; }
    const adds = Math.abs(sum / w - c._unheld) < 1e-9;
    // Separatism: the region's ground is its ungoverned share; its own rulers leave none; a firm hold leaves none.
    updateReach(g, c);
    const reg = () => separatistRegions(g, c).find(x => x.provs.includes(p));
    const w1 = separatistWhy(g, c, reg()), text1 = separatistWhyText(g, c, reg());
    c.separatists = {}; tickSeparatism(g, c); const sup1 = c.separatists[reg().key].support;
    p.designation = 'autonomous'; updateReach(g, c);
    const wAuto = separatistWhy(g, c, reg()), autoUnheld = provUnheld(p), autoCtl = provControl(p);
    p.designation = null; updateReach(g, c);
    // The same conquest held firmly (a garrisoned, well-run province of our own people): no ground.
    const cultKeep = p.cult; p.cult = cult0; p.conquered = { month: g.month - INTEGRATION_MONTHS + 1, from: foe.id };
    const ur = p.unrestRel; p.unrestRel = 0; tickPeoples(g); updateReach(g, c);
    const wFirm = separatistWhy(g, c, reg()), firmCtl = provControl(p) + (p._ctlWhy.find(e => e[0] === 'distance') || [0, 0])[1];
    p.cult = cultKeep; p.conquered = { month: g.month, from: foe.id }; p.unrestRel = ur; tickPeoples(g); updateReach(g, c);
    // A colonial administration makes its people subjects: barred from office and the vote, their grievance deeper.
    const law0 = c.laws.citizenship; c.laws.citizenship = 'equal'; tickPeoples(g); updateReach(g, c);
    const gEq = p.grievance, exEq = p.excl, wEq = separatistWhy(g, c, reg());
    p.designation = 'colonial'; tickPeoples(g); updateReach(g, c);
    const gCol = p.grievance, exCol = p.excl, voteCol = p.voteExcl, wCol = separatistWhy(g, c, reg());
    c.laws.citizenship = 'persecution'; tickPeoples(g); const exPers = p.excl;
    c.laws.citizenship = law0; p.designation = null; tickPeoples(g); updateReach(g, c);
    // In a federation half of every cause is answered at home.
    const wUni = separatistWhy(g, c, reg()); c.federal = true; const wFed = separatistWhy(g, c, reg()); c.federal = false;
    // The map's marks: control that falls stands below its level of the last year, and says what has grown.
    const was = p._ctlWas, fall0 = controlFall(p);
    c.unrest = 90; p.unrestRel = 1.1; updateReach(g, c);
    const fall1 = controlFall(p), grown = controlFallWhy(p).map(x => x[0]), grownText = controlFallText(p, 2);
    // Nothing of the old shortcuts is left on the designations.
    const mult = DESIGNATION_KEYS.filter(k => DESIGNATIONS[k].separatism !== undefined || DESIGNATIONS[k].soldiers !== undefined);
    return { heldT, held0, pu0, unrest0, stab0, oldTerms, ctl, pu1, held1, ground1, unrest1, stab1, rel0, rel1, where1, adds, w1, text1, sup1, wAuto, autoUnheld, autoCtl, wFirm, firmCtl, gEq, gCol, exEq, exCol, voteCol, exPers, wEq, wCol, wUni, wFed, fall0, fall1, grown, grownText, mult, K: CONTROL, sepPressure: c.separatistPressure, bad: __sane(g) };
  })()`);
  const pt = (w, re) => (w.parts.find(x => re.test(x[0])) || [null, 0])[1];
  assert(!r.oldTerms && r.sepPressure === undefined, 'the nation-wide terms for unintegrated conquests and separatism are gone from unrest, legitimacy and stability');
  assert(Math.abs(r.unrest0 - r.held0 * r.K.DISORDER) < 1e-9 && Math.abs(r.stab0 + r.held0 * r.K.UNSTEADY) < 1e-9, 'unrest and stability read the share of the people the state does not hold: ' + JSON.stringify([r.pu0, r.held0, r.unrest0, r.stab0]));
  assert(r.ctl < r.K.FULL && r.pu1 > 0.02 && r.pu1 > r.pu0 && r.held1 > r.held0, 'a fresh conquest of another people is partly ungoverned: ' + JSON.stringify([r.ctl, r.pu1, r.held1]));
  assert(r.adds, "the nation's ungoverned share is its provinces', by their people");
  assert(r.unrest1 > r.unrest0 && r.stab1 < r.stab0 && Math.abs(r.unrest1 - r.heldT * r.K.DISORDER) < 1e-9, 'unrest rises and the government sits less steadily by the share it does not hold: ' + JSON.stringify([r.unrest0, r.unrest1, r.stab0, r.stab1]));
  assert(r.rel1 > r.rel0 && r.where1, 'the unrest of ungoverned land lies in the province that is weakly held (it carries the most of that part): ' + JSON.stringify([r.rel0, r.rel1, r.where1]));
  assert(r.w1.ground > 0.01 && Math.abs(pt(r.w1, /Weak control/) - r.w1.ground * r.K.SEP_GROUND) < 1e-9 && /weak control/.test(r.text1), 'a separatist movement grows on the ungoverned share of its region, and says so: ' + JSON.stringify(r.w1) + r.text1);
  assert(r.sup1 > 10, 'its support climbs toward the target: ' + r.sup1);
  assert(r.wAuto.ground === 0 && r.autoUnheld === 0 && r.wAuto.target < r.w1.target - 5 && r.autoCtl <= r.K.AUTONOMY_CAP, 'an autonomous region is governed by its own rulers: no ungoverned ground, a cooler movement, though the centre holds less: ' + JSON.stringify([r.wAuto, r.autoCtl]));
  assert(r.firmCtl < r.K.FULL || r.wFirm.ground === 0, 'a conquest held in full gives the separatists no ground: ' + JSON.stringify([r.firmCtl, r.wFirm]));
  assert(r.wFirm.ground < r.w1.ground, 'a conquest of our own people, long held and calm, gives less ground than a fresh one of another people: ' + JSON.stringify([r.wFirm.ground, r.w1.ground]));
  assert(r.exEq === 0 && r.exCol > 0.5 && r.voteCol > 0.9 && r.gCol > r.gEq * 2, 'a colonial administration makes its people subjects, whatever the law at home: ' + JSON.stringify([r.exEq, r.exCol, r.voteCol, r.gEq, r.gCol]));
  assert(r.exPers > r.exCol, 'a harsher law at home still applies in the colony');
  assert(pt(r.wCol, /grievance/) > pt(r.wEq, /grievance/) + 5 && r.wCol.ground <= r.wEq.ground, 'their grievance feeds the separatists, while direct rule holds the land tighter: ' + JSON.stringify([r.wEq, r.wCol]));
  assert(Math.abs(r.wFed.target - r.wUni.target * 0.5) < 1e-6, 'a federation answers half of every cause at home: ' + JSON.stringify([r.wUni.target, r.wFed.target]));
  assert(r.fall1 >= r.K.SLIP && r.grown[0] === 'unrest' && /unrest has risen/.test(r.grownText[0]), 'control that falls stands below its level of the last year and names what has grown: ' + JSON.stringify([r.fall1, r.grown, r.grownText]));
  assert(!r.mult.length, 'no designation carries a separatism multiplier or a soldier rate: ' + r.mult.join(', '));
  assert(!r.bad.length, 'sane: ' + r.bad.join(', '));
});

test('the reach of the state: remote provinces off the lines collect less tax, railways bring them back', () => {
  const r = run(`(() => {
    const noLines = g => { ensureLines(g); for (const p of g.world.provinces) { p.rail = 0; p.port = 0; } return g; };
    const mk = () => { const g = noLines(createGame('reach1', { model: 'continents', size: 'large', countries: 8 })); tick(g); g.pending.length = 0; return g; };
    const g = mk();
    const c = g.countries.filter(x => x.alive).sort((a, b) => provincesOf(g, b.id).length - provincesOf(g, a.id).length)[0];
    const mine = provincesOf(g, c.id), cap = g.world.provinces[c.capital];
    const capFull = cap._conn === 0 && provReach(cap) === 1;
    // Without railways the far provinces slip from the state's hand; with trunk lines everywhere they come back.
    const keep = mine.map(p => p.rail);
    for (const p of mine) p.rail = 0; updateReach(g, c);
    const bare = mine.map(p => provReach(p)), bareAll = reachOf(g, c).reach;
    for (const p of mine) p.rail = INFRA.MAX; updateReach(g, c);
    const lined = mine.map(p => provReach(p));
    mine.forEach((p, i) => { p.rail = keep[i]; }); updateReach(g, c);
    const someLow = Math.min(...bare) < 0.95, neverWorse = lined.every((v, i) => v >= bare[i] - 1e-9), inRange = bare.every(v => v >= CONTROL.FLOOR * 0.4 - 1e-9 && v <= 1);
    // Taxes: the same world with the state's reach everywhere full collects more, and its remote people keep less.
    const g2 = noLines(createGame('reach1', { model: 'continents', size: 'large', countries: 8 }));
    const per = CONTROL.DIST; CONTROL.DIST = 0; tick(g2); g2.pending.length = 0; CONTROL.DIST = per;
    const c2 = g2.countries[c.id], far = mine.filter(p => provReach(p) < 0.97).map(p => p.id);
    const inc = (game, ids) => ids.reduce((s, id) => { const p = game.world.provinces[id]; return s + POP_KEYS.reduce((t, k) => t + (p.inc[k] || 0) * (p.pops[k] || 0), 0); }, 0);
    // The ministries count the taxes a line would bring within reach: somewhere in a large nation without railways, a line pays in taxes.
    for (const p of mine) p.rail = 0; updateReach(g, c);
    const taxGain = Math.max(...mine.map(p => lineTaxGain(g, c, p, 'rail'))), capGain = lineTaxGain(g, c, cap, 'rail') >= 0;
    mine.forEach((p, i) => { p.rail = keep[i]; }); updateReach(g, c);
    return { capFull, someLow, neverWorse, inRange, bareAll, base: c.econ.taxBase, baseFull: c2.econ.taxBase, far: far.length, incFar: inc(g, far), incFull: inc(g2, far), taxGain, capGain, bad: __sane(g) };
  })()`);
  assert(r.capFull, 'the capital is reached in full');
  assert(r.someLow && r.inRange, 'without railways the far provinces of a large nation collect less, never below the floor: ' + JSON.stringify(r));
  assert(r.neverWorse, "railways never lower a province's reach");
  assert(r.base < r.baseFull, 'a nation with remote provinces collects less tax than with full reach: ' + JSON.stringify(r));
  if (r.far) assert(r.incFar > r.incFull, 'the people of remote provinces keep what is not collected: ' + JSON.stringify(r));
  assert(r.taxGain > 0 && r.capGain, 'a railway toward remote provinces brings taxes within reach, and the ministries count them: ' + JSON.stringify(r));
  assert(!r.bad.length, 'sane: ' + r.bad.join(', '));
});

test('railway upkeep: paid first from the line fund; a network left unpaid decays at its rate, least useful lines first, in a federation too', () => {
  const r = run(`(() => {
    const g = createGame('upkeep1', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const lv = k => g.world.provinces.reduce((s, p) => s + (p.owner === k.id ? (p.rail || 0) + (p.port || 0) : 0), 0);
    const c = g.countries.filter(k => k.alive && k.id !== 0).sort((x, y) => lv(y) - lv(x))[0], E = c.econ;
    const levels = () => lv(c), mine = () => provincesOf(g, c.id);
    const yearly = lineUpkeepOf(g, c), l0 = levels(), keep = mine().map(p => [p.rail || 0, p.port || 0]);
    // Money enough for two years: the upkeep is paid from the fund, step by step, and nothing decays.
    E.lineFund = yearly * 10; E.lineShort = 0; E.lineDecay = 0;
    const steps = 24;
    for (let m = 0; m < steps; m++) keepUpLines(g, c);
    // After the upkeep the fund also pays the trains' coal and power (power reaches the railways, wave 2 brief 12).
    let trains = 0; for (const [, , qc, qp] of trainNeeds(g, c)) trains += perStep(qc * E.prices.coal + qp * (E.prices.power || GOODS.power.base));
    const kept = levels() === l0, spent = Math.abs((yearly * 10 - E.lineFund) - steps * (perYear(yearly) + trains)) < yearly * 0.01;
    const shown = E.lineUpkeep && Math.abs(E.lineUpkeep.yearly - yearly) < yearly * 1e-6 && E.lineUpkeep.paid === 1;
    // Nothing to pay with for ten years: the network loses DECAY of its levels a year once neglect has set in
    // (about half a year, the smoothing of E.lineShort).
    const decaySteps = 120;
    for (let m = 0; m < decaySteps; m++) { E.lineFund = 0; keepUpLines(g, c); }
    const l1 = levels(), years = yearsOf(decaySteps * TIME.STEP_MONTHS);
    const expected = l0 * Math.exp(-INFRA.DECAY * (years - 0.5));
    const short = E.lineShort;
    // The order of decay against what each level is really worth: its output, and the taxes actually lost when
    // control is worked out again without it (updateReach). The level lost must be the one worth least for its
    // upkeep; and what the ministries reckon a level loses (or adds) in taxes must be what control then collects.
    // On a large map with a large nation and few lines, where distance costs taxes.
    const w = createGame('reach1', { model: 'continents', size: 'large', countries: 8 });
    ensureLines(w); for (const p of w.world.provinces) { p.rail = 0; p.port = 0; }
    tick(w); w.pending.length = 0;
    const n = w.countries.filter(x => x.alive).sort((a, b) => provincesOf(w, b.id).length - provincesOf(w, a.id).length)[0], N = n.econ;
    provincesOf(w, n.id).forEach((p, i) => { if (p.id === n.capital || i % 8 === 0) p.rail = (p.rough || 0) > 0.5 ? 3 : 1 + (i % 2); if (p.coastal && i % 4 === 0) p.port = 1; });
    const owed = ps => ps.map(p => [p, provReach(p)]);
    const taxDiff = (before, sign) => yearlyOf(before.reduce((s, [q, r0]) => { const d = (provReach(q) - r0) * sign; return s + (d > 0 && q._taxOwed > 0 ? d * q._taxOwed : 0); }, 0));
    const round = () => {
      updateReach(w, n);
      const ps = provincesOf(w, n.id), before = owed(ps), cands = [];
      let worstErr = 0;
      for (const p of ps) for (const kind of ['rail', 'port']) {
        const lvl = p[kind] || 0;
        if (!lvl || linePending(n, p, kind)) continue;
        const est = lineTaxGain(w, n, p, kind, -1);
        const haul0 = ps.map(q => haulFactor(q));
        p[kind] = lvl - 1; updateReach(w, n);
        const lost = taxDiff(before, -1), out = lineGain(p, kind);
        // The carriage the works of every province would buy more of, their way to the market lengthened (13f step 2).
        const carried = yearlyOf(ps.reduce((s, q, i) => s + Math.max(0, haulFactor(q) - haul0[i]) * (q._carry || 0), 0) * N.prices.transport);
        p[kind] = lvl; updateReach(w, n);
        worstErr = Math.max(worstErr, Math.abs(est - lost) / Math.max(1, lost, est));
        cands.push({ id: p.id, kind, lvl, tax: lost, v: (out + lost + carried) / levelUpkeep(n, p, kind, lvl) });
      }
      // Building: the same reckoning one level up, where it can still go up.
      for (const p of ps.slice(0, 8)) for (const kind of ['rail', 'port']) {
        if (lineBlocked(w, n, p, kind)) continue;
        const est = lineTaxGain(w, n, p, kind, 1), lvl = p[kind] || 0;
        p[kind] = lvl + 1; updateReach(w, n);
        const gain = taxDiff(before, 1);
        p[kind] = lvl; updateReach(w, n);
        worstErr = Math.max(worstErr, Math.abs(est - gain) / Math.max(1, gain, est));
      }
      N.lineFund = 0; N.lineShort = 1; N.lineDecay = 1 - 1e-9;
      keepUpLines(w, n);
      const lostNow = cands.filter(x => (w.world.provinces[x.id][x.kind] || 0) < x.lvl);
      const least = Math.min(...cands.map(x => x.v));
      return { lost: lostNow.length, taxed: cands.filter(x => x.tax > 0).length, ok: lostNow.length === 1 && lostNow[0].v <= least * (1 + 1e-6) + 1e-9, v: lostNow.map(x => x.v), least, worstErr };
    };
    const unitary = [round(), round(), round()];
    federalize(w, n);
    const fedStates = new Set(provincesOf(w, n.id).map(p => p.state)).size;
    const federal = [round(), round(), round()];
    return { yearly, l0, l1, expected, kept, spent, shown, short, unitary, federal, fedStates, bad: __sane(g).concat(__sane(w)) };
  })()`);
  assert(r.yearly > 0, 'lines cost upkeep: ' + JSON.stringify(r));
  assert(r.kept && r.spent, 'with the fund full the upkeep is paid from it and nothing decays: ' + JSON.stringify(r));
  assert(r.shown, 'the upkeep is kept as a yearly figure with the share paid: ' + JSON.stringify(r));
  assert(r.l1 < r.l0 && Math.abs(r.l1 - r.expected) <= 1.5, 'ten years without upkeep cost the network about DECAY of its levels a year: ' + JSON.stringify(r));
  assert(r.short > 0.9, 'the neglect is measured: ' + JSON.stringify(r));
  assert(r.fedStates >= 2, 'the federation has states: ' + JSON.stringify(r));
  for (const [name, rounds] of [['unitary', r.unitary], ['federal', r.federal]]) for (const x of rounds) {
    assert(x.lost === 1 && x.ok, `${name}: one level is lost, the one worth least for its upkeep: ` + JSON.stringify(x));
    if (name === 'unitary') assert(x.taxed > 0, `${name}: some levels hold taxes within reach: ` + JSON.stringify(x));
    assert(x.worstErr < 0.01, `${name}: the taxes a level adds or loses are reckoned as control collects them: ` + JSON.stringify(x));
  }
  assert(!r.bad.length, 'sane: ' + r.bad.join(', '));
});

test('the construction queue: orders wait for money in order, can be moved, cancelled and built where we choose', () => {
  const r = run(`(() => {
    const g = createGame('queue1', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0], E = c.econ;
    const t = BUILDING_KEYS.find(k => !BUILDINGS[k].res && buildSites(g, c, k).length > 1);
    const sites = buildSites(g, c, t), there = sites[sites.length - 1];
    // Money enough: an order in a chosen province starts at once, there.
    E.statePool = 1e12; const p0 = E.projects.length;
    const a = orderBuilding(g, t, there.id);
    const startedThere = E.projects.length === p0 + 1 && E.projects[E.projects.length - 1].prov === there.id;
    // No money and no borrowing room: orders wait in the queue instead of being refused.
    E.statePool = 0; c.treasury = -c.gdpNom * 0.999;
    const b = orderBuilding(g, t), b2 = orderBuilding(g, t, there.id);
    const queued = (E.queue || []).length, okWait = b.ok && b2.ok;
    // Reorder and cancel.
    const [q1, q2] = E.queue;
    moveQueued(g, q2.id, -1); const moved = E.queue[0].id === q2.id;
    const cx = cancelQueued(g, q1.id); const left = E.queue.length;
    // The money comes: the queue starts what it can at the next month's construction.
    E.statePool = 1e12; c.treasury = 0; tick(g); g.pending.length = 0;
    const drained = E.queue.length === 0 && E.projects.some(pr => pr.prov === there.id && pr.funder === 'you');
    // Cancelling a project under way returns half its cost to the fund.
    const k = E.projects.findIndex(pr => pr.funder === 'you'), cost = E.projects[k].cost, pool = E.statePool;
    const pc = cancelProject(g, k);
    const refund = E.statePool - pool;
    return { a: a.ok, startedThere, queued, okWait, moved, cancelled: cx.ok, left, drained, refund, half: cost * 0.5, pc: pc.ok, bad: __sane(g) };
  })()`);
  assert(r.a && r.startedThere, 'an order in a chosen province starts there: ' + JSON.stringify(r));
  assert(r.okWait && r.queued === 2, 'without money, orders wait in the queue: ' + JSON.stringify(r));
  assert(r.moved && r.cancelled && r.left === 1, 'orders can be moved and cancelled: ' + JSON.stringify(r));
  assert(r.drained, 'when the money comes, the queue starts its projects: ' + JSON.stringify(r));
  assert(r.pc && Math.abs(r.refund - r.half) < 1e-6 * r.half + 1e-9, 'a cancelled project returns half its cost: ' + JSON.stringify(r));
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('workspace watch list and card order helpers are read-only and produce finite metrics', () => {
  const fs = require('fs'), path = require('path'), vm = require('vm');
  const { ctx, run: runWs } = loadGame();
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'workspace.js'), 'utf8'), ctx, { filename: 'workspace.js' });
  const r = runWs(`(() => {
    const g = createGame('ws1', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0];
    const snapBefore = serializeGame(g);
    const items = wsWatchCatalog(g, c);
    const snapAfter = serializeGame(g);
    const hasNan = items.some(it => /NaN|undefined|Infinity/.test(it.text));
    const hasIg = items.some(it => it.id.startsWith('ig:'));
    const debt = items.find(it => it.id === 'debt_gdp');
    const army = items.find(it => it.id === 'army');
    c.econ.unemployment = 0.075;
    const unempItem = wsWatchCatalog(g, c).find(it => it.id === 'unemployment');
    const ordered = wsApplyOrderKeys(['a', 'b', 'c'], ['c', 'missing', 'a']);
    const slug = wsSlug('Exposure to Crises!', 'card-1');
    return { count: items.length, hasNan, hasIg, debt: debt && debt.text, army: army && army.text, unempText: unempItem && unempItem.text, ordered, slug, unchanged: snapBefore === snapAfter };
  })()`);
  assert(r.unchanged, 'wsWatchCatalog must not mutate game state');
  assert(r.count >= 14 && r.hasIg, 'watch catalog includes economy, society and interest groups: ' + JSON.stringify(r));
  assert(!r.hasNan, 'watch catalog must never produce NaN or undefined values: ' + JSON.stringify(r));
  assert(/^\d+%$/.test(r.debt), 'debt/GDP formatted as clean percentage: ' + r.debt);
  assert(r.unempText === '7.5%', 'unemployment watch item reflects econ.unemployment: ' + r.unempText);
  assert(r.ordered.join(',') === 'c,a,b', 'card order preserves known keys and appends new ones: ' + r.ordered);
  assert(r.slug === 'exposure-to-crises', 'card slug normalizes headings: ' + r.slug);
});

test('bad harvests: a ruined crop cuts the region\'s farm output and the peasants\' own grain, for a season, for every nation', () => {
  const r = run(`(() => {
    const g = createGame('harvest1', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const p = g.world.provinces.filter(q => q.owner === 0 && q.pops && q.pops.peasants > 0).sort((a, b) => farmWeight(b) - farmWeight(a))[0];
    const farmOut = () => p.buildings.filter(b => BUILDINGS[b.t].kind === 'Agriculture').reduce((s, b) => s + Object.values(b.outQ || {}).reduce((x, y) => x + y, 0), 0);
    tickProduction(g, false);
    const sub0 = p.subsist, farm0 = farmOut();
    p.harvest = { loss: 0.4, months: 12, cause: 'drought', since: g.month };
    tickProduction(g, false);
    const sub1 = p.subsist, farm1 = farmOut();
    // A season later the crops come back.
    p.harvest.months = 1; tickHarvests(g);
    const gone = p.harvest == null;
    // Every nation's weather: over 60 years most nations see at least one bad harvest.
    const hit = new Set();
    for (let y = 0; y < 60; y++) for (let m = 0; m < 12; m++) { tickHarvests(g); for (const q of g.world.provinces) if (q.harvest && q.harvest.since === g.month) hit.add(q.owner); g.month++; }
    const news = g.log.some(l => /harvest there is down/.test(l.text));
    return { sub0, sub1, farm0, farm1, gone, hit: hit.size, alive: g.countries.filter(c => c.alive).length, player: hit.has(0), news,
      flat: AI_SHOCKS.some(s => /Crop failures/.test(s.text({ name: 'X' }))), bad: __sane(g) };
  })()`);
  assert(Math.abs(r.sub1 / r.sub0 - 0.6) < 0.02, 'the peasants grow 40% less: ' + JSON.stringify(r));
  assert(r.farm0 === 0 || r.farm1 < r.farm0 * 0.7, 'the farms grow less: ' + JSON.stringify(r));
  assert(r.gone, 'the harvest recovers after a season');
  assert(r.hit >= r.alive / 2 && r.news, 'bad harvests strike AI nations and the player alike: ' + JSON.stringify(r));
  assert(!r.flat, 'the AI\'s flat crop-failure shock is retired');
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('diplomatic web builds read-only bloc/war/subject graphs and supports future-milestone edge sources', () => {
  const fs = require('fs'), path = require('path'), vm = require('vm');
  const { ctx, run: runDw } = loadGame();
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'diploweb.js'), 'utf8'), ctx, { filename: 'diploweb.js' });
  const r = runDw(`(() => {
    const g = createGame('dw1', { size: 'small', countries: 10 }); setPlayer(g, 0);
    for (let i = 0; i < 4; i++) { tick(g); g.pending.length = 0; }
    const ids = g.countries.filter(c => c.alive).map(c => c.id);
    const b1 = foundBloc(g, ids[0], 'pact', 'Test Concord');
    if (b1) joinBloc(g, b1, ids[1]);
    const b2 = foundBloc(g, ids[2], 'pact', 'Test Axis');
    if (b2) { b2.revisionist = true; joinBloc(g, b2, ids[3]); }
    g.countries[ids[4]].overlord = ids[0];
    g.countries[ids[4]].subjectType = 'protectorate';
    declareWar(g, ids[0], ids[2]); g.pending.length = 0;
    const snapBefore = serializeGame(g);
    const focused = buildDiploGraph(g, { mode: 'focused', focusId: ids[0] });
    const world = buildDiploGraph(g, { mode: 'world', focusId: ids[0] });
    const pos = layoutDiploGraph(world, 376, 268);
    // Extension API check: register & unregister a custom future-milestone edge source
    DIPLO_EDGE_TYPES.test_sphere = { id: 'test_sphere', group: 'pacts', label: 'Sphere', color: '#7a5896', dash: '5 3', width: 1.8, directed: true, priority: 4 };
    DiploWeb.registerEdgeSource('test_spheres', () => [{ from: ids[0], to: ids[5], type: 'test_sphere', label: 'Sphere' }]);
    const withExt = buildDiploGraph(g, { mode: 'focused', focusId: ids[0] });
    DiploWeb.unregisterEdgeSource('test_spheres');
    delete DIPLO_EDGE_TYPES.test_sphere;
    const snapAfter = serializeGame(g);
    const types = new Set(world.edges.map(e => e.type));
    const allFinite = [...pos.values()].every(p => Number.isFinite(p.x) && Number.isFinite(p.y) && p.r > 0);
    return {
      unchanged: snapBefore === snapAfter,
      hasWar: types.has('war'),
      hasPact: types.has('pact'),
      hasRev: types.has('revisionist'),
      hasSub: types.has('subject'),
      extAdded: withExt.edges.some(e => e.type === 'test_sphere'),
      focusedNodes: focused.nodes.length,
      worldNodes: world.nodes.length,
      allFinite
    };
  })()`);
  assert(r.unchanged, 'buildDiploGraph must not mutate game state');
  assert(r.hasWar && r.hasPact && r.hasRev && r.hasSub, 'diplomatic web detects war, pact, revisionist pact and subject edges: ' + JSON.stringify(r));
  assert(r.extAdded, 'registerEdgeSource adds custom future-milestone edges: ' + JSON.stringify(r));
  assert(r.focusedNodes >= 3 && r.worldNodes >= 8 && r.allFinite, 'layout positions are finite for all nodes: ' + JSON.stringify(r));
});

test('the AI\'s upheavals strike where their causes are: graft and a free press, hardship, a disaffected court', () => {
  const r = run(`(() => {
    const g = createGame('shock1', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries.find(x => x.id !== 0 && x.alive);
    const S = k => AI_SHOCKS.find(s => s.key === k);
    c.corruption = 50; c.freedom = 80; const dirty = S('scandal').cause(c);
    c.corruption = 3; c.freedom = 5; const clean = S('scandal').cause(c);
    c.econ.strataSol.lower = 20; c.econ.unemployment = 0.06; const poor = S('protests').cause(c);
    c.econ.strataSol.lower = 60; c.econ.unemployment = 0.005; const rich = S('protests').cause(c);
    c.econ.creditTrend = c.econ.credit / 1.5; c.econ.dsr = 0.35; const bubble = S('crash').cause(c);
    c.econ.creditTrend = c.econ.credit / 0.85; c.econ.dsr = 0.1; const sober = S('crash').cause(c);
    const ct = courtOf(c).filter(x => x !== c.leader);
    for (const x of ct) x.opL = -30; const sour = S('intrigue').cause(c);
    for (const x of ct) x.opL = 40; const sweet = S('intrigue').cause(c);
    // Over many months a nation with every cause sees far more upheavals than one with none.
    const count = () => { let n = 0; for (let i = 0; i < 4000; i++) { const before = g.log.length; aiShock(g, c); if (g.log.length > before) n++; } return n; };
    c.corruption = 50; c.freedom = 80; c.econ.strataSol.lower = 20; c.econ.unemployment = 0.06; for (const x of ct) x.opL = -30;
    const many = count();
    c.corruption = 3; c.freedom = 5; c.econ.strataSol.lower = 60; c.econ.unemployment = 0.005; for (const x of ct) x.opL = 40;
    const few = count();
    return { bubble, sober, dirty, clean, poor, rich, sour, sweet, many, few, court: ct.length };
  })()`);
  assert(r.bubble > 5 * r.sober, 'credit run ahead of its trend makes crashes: ' + JSON.stringify(r));
  assert(r.dirty > 2 * r.clean, 'graft in a free state makes scandals: ' + JSON.stringify(r));
  assert(r.poor > 3 * r.rich, 'hardship makes mass protests: ' + JSON.stringify(r));
  assert(!r.court || r.sour > 3 * r.sweet, 'a disaffected court makes intrigues: ' + JSON.stringify(r));
  assert(r.many > 1.5 * r.few, 'a nation with every cause has more upheavals: ' + JSON.stringify(r));
});

test('economy, pops, and province visuals conserve fiscal flow and stay read-only', () => {
  const fs = require('fs'), path = require('path'), vm = require('vm');
  const src = fs.readFileSync(path.join(__dirname, '..', 'js/econvisuals.js'), 'utf8');
  const hits = [];
  src.split('\n').forEach((line, idx) => {
    const clean = line.replace(/\/\/.*$/, '');
    if (/\b(g|g2|game|App\.game|c|cs|pr|nation|prov)\s*(\.[a-zA-Z0-9_$]+|\[[^\]]+\])+\s*(=[^=]|(\+|-|\*|\/)=)/.test(clean)
      || /\b(g|g2|game|App\.game|c|cs|nation|prov)\.[a-zA-Z0-9_$.]+\.(push|pop|shift|unshift|splice|sort)\s*\(/.test(clean)
      || /\bObject\.assign\s*\(\s*(g|g2|game|App\.game|c|cs|nation|prov)\b/.test(clean)) {
      hits.push(`js/econvisuals.js:${idx + 1}: ${line.trim()}`);
    }
  });
  assert(!hits.length, 'js/econvisuals.js mutated simulation state:\n' + hits.join('\n'));
  const { ctx, run: runLocal } = loadGame();
  ctx.esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  ctx.fmtMoney = v => '$' + Number(v || 0).toFixed(2) + 'B';
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js/econvisuals.js'), 'utf8'), ctx, { filename: 'js/econvisuals.js' });
  const r = runLocal(`(() => {
    const g = createGame('evis1', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 12; i++) { tick(g); g.pending.length = 0; }
    const before = JSON.stringify(g.countries.map(c => ({ g: c.gdp, t: c.treasury, s: c.stability })));
    let maxImbal = 0, checked = 0, badSvg = false;
    for (const cn of g.countries) {
      if (!cn.alive) continue;
      const mf = moneyFlowData(cn);
      const imbal = Math.abs(mf.sumL - mf.sumR);
      if (imbal > maxImbal) maxImbal = imbal;
      const svg = moneyFlowSVG(cn);
      if (!svg.includes('<svg') || /NaN|undefined/.test(svg)) badSvg = true;
      checked++;
    }
    const me = g.countries[0];
    const ep = economyPulseHtml(me);
    const pv = popsVisualHtml(me, g);
    const prHtml = provinceEconHtml(provincesOf(g, me.id)[0]);
    const after = JSON.stringify(g.countries.map(c => ({ g: c.gdp, t: c.treasury, s: c.stability })));
    return {
      maxImbal, checked, badSvg, unchanged: before === after,
      hasPulse: ep.includes('econ-pulse') && ep.includes('mflow-svg'),
      hasPops: pv.includes('sol-chart') && pv.includes('demo-pair'),
      hasProv: prHtml.includes('prov-econ'),
      nanFree: !/NaN|undefined/.test(ep + pv + prHtml),
    };
  })()`);
  assert(r.unchanged, 'econvisuals helpers mutated game state');
  assert(r.checked >= 4 && r.maxImbal < 1e-6, 'moneyFlowData failed conservation: ' + r.maxImbal);
  assert(!r.badSvg && r.hasPulse && r.hasPops && r.hasProv && r.nanFree, 'econvisuals render issue: ' + JSON.stringify(r));
});

test('the AI\'s upheavals act through real things: the minister caught, the movement fed, the general turned', () => {
  const r = run(`(() => {
    const g = createGame('shock2', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries.find(x => x.id !== 0 && x.alive);
    for (const p of POST_KEYS) if (!c.cabinet[p]) aiAppoint(g, c, p);
    // A scandal in a free state: the caught minister goes.
    c.gov = 'democracy'; c.freedom = 80;
    const m = scandalMinister(c), post = postOf(c, m), legit = c.legitimacy;
    const said = aiScandal(g, c);
    const gone = c.cabinet[post] !== m, legitLost = legit - c.legitimacy;
    // In a closed state the government shields them.
    for (const p of POST_KEYS) if (!c.cabinet[p]) aiAppoint(g, c, p);
    c.gov = 'absMonarchy'; c.freedom = 10;
    const m2 = scandalMinister(c), p2 = postOf(c, m2), corr = c.corruption;
    aiScandal(g, c);
    const kept = c.cabinet[p2] === m2 && c.corruption > corr;
    // Protests in a jobless economy feed the labour movement.
    c.gov = 'democracy'; c.econ.unemployment = 0.08;
    const lab = c.movements.labor, s0 = lab.support, r0 = lab.radicalism;
    aiProtests(g, c);
    const fed = lab.support > s0 && lab.radicalism > r0;
    // An intrigue turns a general.
    for (const x of courtOf(c)) if (x !== c.leader) x.opL = 20;
    const sch = c.cabinet[POST_KEYS.find(p => c.cabinet[p])]; sch.opL = -60;
    const favors = c.generals.map(x => x.favor || 0);
    aiIntrigue(g, c);
    const turned = c.generals.some((x, i) => (x.favor || 0) < favors[i] - 10);
    return { said, gone, legitLost, kept, fed, turned, bad: __sane(g) };
  })()`);
  assert(r.gone && /dismissed/.test(r.said), 'a free state dismisses the minister the press caught: ' + JSON.stringify(r));
  assert(r.legitLost > 10, 'with a free press the scandal costs the right to rule: ' + JSON.stringify(r));
  assert(r.kept, 'a closed state shields its minister and grows more corrupt: ' + JSON.stringify(r));
  assert(r.fed, 'protests feed the labour movement where people are out of work: ' + JSON.stringify(r));
  assert(r.turned, 'an intrigue turns a general against the ruler: ' + JSON.stringify(r));
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('the generals\' demand: refusing turns the generals, paying raises the budget, and AI governments weigh it by their power base', () => {
  const r = run(`(() => {
    const g = createGame('generals-demand', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0], ev = eventById('generals');
    const fav = c.generals.map(x => x.favor || 0), mil0 = c.policy.military;
    const said = resolveEventFor(g, c, ev, 1, {});
    const turned = c.generals.every((x, i) => (x.favor || 0) < fav[i] - 10);
    resolveEventFor(g, c, ev, 0, {});
    const paid = c.policy.military > mil0 + 1.4;
    const ai = g.countries[1], keep = ai.gov;
    ai.gov = 'junta'; const junta = ev.options.map((o, i) => aiOptionWeight(g, ai, ev, o, i));
    ai.gov = 'democracy'; const dem = ev.options.map((o, i) => aiOptionWeight(g, ai, ev, o, i)); ai.gov = keep;
    return { said, turned, paid, junta, dem, text: ev.text(g, c) };
  })()`);
  assert(r.turned && /one to watch/.test(r.said), 'refusing lowers every general\'s favor and names the one to watch: ' + JSON.stringify(r));
  assert(r.paid, 'paying raises military spending by 1.5% of GDP');
  assert(r.junta[0] / r.junta[1] > r.dem[0] / r.dem[1], 'a junta pays more readily than a democracy: ' + JSON.stringify(r));
  assert(/% of GDP/.test(r.text), 'the demand says how much the army gets: ' + r.text);
});

test('save/load preserves mid-month credit, harvests, sticky wages, clout, trade flows, and shared characters', () => {
  const r = run(`(() => {
    const g = createGame('save-midmonth', { size: 'small', countries: 8 });
    setPlayer(g, 0);
    for (let m = 0; m < 18; m++) { tick(g); g.pending.length = 0; }
    // Advance one weekly step into the next month so g.week === 1.
    stepGame(g);
    const c = g.countries[0];
    ensureMovements(c);
    // Share an IG leader with a radical movement, as tickMovements does when radicalizing.
    c.igLeaders.workers.stance = 'radical';
    c.movements.labor.leader = c.igLeaders.workers;
    const p0 = c._provs.find(p => p.buildings.length > 0) || c._provs[0];
    p0.harvest = { loss: 0.25, months: 8, cause: 'drought' };
    const clout0 = interestClout(c).workers;
    const wb0 = p0.buildings[0] ? p0.buildings[0].wb : null;
    const g2 = deserializeGame(serializeGame(g));
    const c2 = g2.countries[0];
    const p2 = g2.world.provinces[p0.id];
    const clout2 = interestClout(c2).workers;
    const chars = allCharacters(c2);
    const uniqueIds = new Set(chars.map(x => x.id)).size === chars.length;
    const sharedLeader = c2.movements.labor.leader === c2.igLeaders.workers;
    const flowsNow = Object.keys(flowTable(g2)).length;
    // Step through the remaining weeks of the month: ownerProfit must stay intact (no fake default spike).
    stepGame(g2);
    return {
      week: g2.week, provs: c2._provs.length, cloutDiff: Math.abs(clout2 - clout0),
      harvest: p2.harvest, wb2: p2.buildings[0] ? p2.buildings[0].wb : null, wb0,
      uniqueIds, sharedLeader, flowsNow, dsr: c2.econ.dsr, defaults: c2.econ.defaults,
    };
  })()`);
  assert(r.provs > 0, '_provs restored on load');
  assert(r.cloutDiff < 1e-4, 'interestClout matches pre-save value on load: ' + r.cloutDiff);
  assert(r.harvest && r.harvest.months === 8 && r.harvest.cause === 'drought', 'active bad harvest preserved across save/load');
  assert(r.wb0 == null || Math.abs(r.wb2 - r.wb0) < 1e-5 * Math.max(1, Math.abs(r.wb0)), 'sticky-wage building state preserved across save/load');
  assert(r.uniqueIds && r.sharedLeader, 'shared character references deduplicated after JSON.parse');
  assert(r.flowsNow > 0, 'bilateral trade flows seeded immediately on load');
  assert(r.dsr < 5 && r.defaults < 0.015, 'mid-month weekly step after load does not trigger fake credit defaults: ' + JSON.stringify(r));
});

test('visual rework: portraits, coats of arms, event scenes, parliament hemicycle, and constitution matrix stay valid and read-only', () => {
  const fs = require('fs'), path = require('path'), vm = require('vm');
  for (const rel of ['js/portrait.js', 'js/art.js', 'js/screencharts.js']) {
    const src = fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
    const hits = [];
    src.split('\n').forEach((line, idx) => {
      const clean = line.replace(/\/\/.*$/, '');
      if (/\b(g|g2|game|App\.game|c|cs|pr|nation)\s*(\.[a-zA-Z0-9_$]+|\[[^\]]+\])+\s*(=[^=]|(\+|-|\*|\/)=)/.test(clean)
        || /\b(g|g2|game|App\.game|c|cs|nation)\.[a-zA-Z0-9_$.]+\.(push|pop|shift|unshift|splice|sort)\s*\(/.test(clean)
        || /\bObject\.assign\s*\(\s*(g|g2|game|App\.game|c|cs|nation)\b/.test(clean)) {
        hits.push(`${rel}:${idx + 1}: ${line.trim()}`);
      }
    });
    assert(!hits.length, `${rel} mutated simulation state:\n` + hits.join('\n'));
  }
  const { ctx, run: runLocal } = loadGame();
  ctx.esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  ctx.hexToRgb = hex => { const v = parseInt(hex.slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
  for (const rel of ['js/portrait.js', 'js/art.js', 'js/screencharts.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8'), ctx, { filename: rel });
  }
  const r = runLocal(`(() => {
    const g = createGame('vis1', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const cn = g.countries[0];
    const bad = [];
    const checkSvg = (label, svg) => {
      if (!svg || !svg.includes('<svg') || /NaN|undefined/.test(svg)) bad.push(label);
    };
    for (const gov of GOV_ORDER) {
      checkSvg('portrait-' + gov, portraitSVG(Object.assign({}, cn.leader, { age: 66, loyalty: 18 }), { size: 64, gov }));
      checkSvg('flag-' + gov, flagSVG({ name: cn.name, color: cn.color, gov }, 30, 20));
      checkSvg('coa-' + gov, coatOfArmsSVG({ name: cn.name, color: cn.color, gov }, 38));
    }
    const p1 = portraitSVG(cn.leader, { size: 52, gov: cn.gov });
    const p2 = portraitSVG(cn.leader, { size: 52, gov: cn.gov });
    const uniqueClip = p1.match(/id="(p\\d+_\\d+c)"/)[1] !== p2.match(/id="(p\\d+_\\d+c)"/)[1];
    for (const kind of ['bank', 'harvest', 'diplomacy', 'press', 'parliament', 'crowd']) {
      checkSvg('scene-' + kind, sceneSVG(kind, 'seed1'));
    }
    const fakeRes = {
      winner: cn.parties[0].id,
      results: cn.parties.map((p, i) => ({
        id: p.id, name: p.name, color: p.color,
        seats: i === 0 ? 80 : i === 1 ? 55 : i === 2 ? 65 : 0,
        vote: i === 0 ? 0.40 : i === 1 ? 0.275 : i === 2 ? 0.325 : 0,
      })),
    };
    const origRuling = cn.rulingParty, origCoal = cn.coalition;
    cn.rulingParty = cn.parties[0].id;
    cn.coalition = cn.parties[1] ? { partners: [{ id: cn.parties[1].id, satisfaction: 70 }] } : null;
    const hemi = parliamentHemicycleSVG(cn, fakeRes);
    cn.rulingParty = origRuling; cn.coalition = origCoal;
    checkSvg('hemicycle', hemi);
    const seatDots = (hemi.match(/<circle /g) || []).length;
    const govSeatsExpected = cn.parties[1] ? '135/200 majority' : '80/200 minority';
    const hemiHasPartner = hemi.includes(govSeatsExpected);
    const tradeIco = icon('trade', 17);
    const mat = constitutionMatrixHtml(cn);
    const matCells = (mat.match(/class="const-cell/g) || []).length;
    return { bad, uniqueClip, seatDots, hemiHasPartner, hasTradeIco: tradeIco.includes('<svg'), matCells, lawCount: LAW_KEYS.length };
  })()`);
  assert(!r.bad.length, 'SVG render issues: ' + r.bad.join(', '));
  assert(r.uniqueClip, 'portraitSVG should generate unique clipPath IDs per call');
  assert(r.seatDots === 200 && r.hemiHasPartner, 'parliamentHemicycleSVG should draw 200 seat dots and count coalition partner objects: ' + JSON.stringify(r));
  assert(r.hasTradeIco, 'Trade tab icon must be registered in ICON_PATHS');
  assert(r.matCells === r.lawCount, `constitutionMatrixHtml rendered ${r.matCells} cells, expected ${r.lawCount}`);
});

test('pieRevenue slices match total even when state enterprises run a loss', () => {
  const r = run(`(() => {
    const g = createGame('pie-loss', { size: 'small', countries: 6 });
    tick(g);
    const c = g.countries[0];
    c.econ.stateProfit = -5;
    c.budget = projectBudget(c);
    const d = pieRevenue(g, c);
    const sum = d.slices.reduce((a, s) => a + s.value, 0);
    return { total: d.total, sum, neg: c.budget.stateProfit < 0 };
  })()`);
  assert(r.neg, 'stateProfit is negative');
  assert(Math.abs(r.sum - r.total) < 1e-6, `pieRevenue slices (${r.sum}) must add up to total (${r.total})`);
});

test('history book and save export/import validation stay read-only and handle valid/invalid saves', () => {
  const fs = require('fs'), path = require('path'), vm = require('vm');
  for (const rel of ['js/historybook.js', 'js/settings.js']) {
    const src = fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
    const hits = [];
    src.split('\n').forEach((line, idx) => {
      const clean = line.replace(/\/\/.*$/, '');
      if (/\b(g|g2|game|App\.game|c|cs|pr|nation)\s*(\.[a-zA-Z0-9_$]+|\[[^\]]+\])+\s*(=[^=]|(\+|-|\*|\/)=)/.test(clean)
        || /\b(g|g2|game|App\.game|c|cs|nation)\.[a-zA-Z0-9_$.]+\.(push|pop|shift|unshift|splice|sort)\s*\(/.test(clean)
        || /\bObject\.assign\s*\(\s*(g|g2|game|App\.game|c|cs|nation)\b/.test(clean)) {
        hits.push(`${rel}:${idx + 1}: ${line.trim()}`);
      }
    });
    assert(!hits.length, `${rel} mutated simulation state:\n` + hits.join('\n'));
  }
  const { ctx, run: runLocal } = loadGame();
  for (const rel of ['js/historybook.js', 'js/saves.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8'), ctx, { filename: rel });
  }
  const r = runLocal(`(() => {
    const g = createGame('hist1', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 36; i++) { tick(g); g.pending.length = 0; }
    const before = JSON.stringify(g.countries.map(c => ({ g: c.gdp, s: c.stability, p: c.pop })));
    const bn = buildHistoryBook(g, 0, 'nation');
    const bw = buildHistoryBook(g, 0, 'world');
    const after = JSON.stringify(g.countries.map(c => ({ g: c.gdp, s: c.stability, p: c.pop })));
    const serialized = serializeGame(g);
    const vOk = Saves.validateSaveText(serialized);
    const vEmpty = Saves.validateSaveText('');
    const vBadJson = Saves.validateSaveText('{broken');
    const vBadVer = Saves.validateSaveText(JSON.stringify({ v: 999, seed: 'x', opts: {}, month: 1, countries: [{}], owners: [0], provEcon: [{}] }));
    const vMismatch = Saves.validateSaveText(JSON.stringify({ v: SAVE_VERSION, seed: 'x', opts: {}, month: 1, countries: [{}], owners: [0, 1], provEcon: [{}] }));
    const vBadPlayer = Saves.validateSaveText(JSON.stringify({ v: SAVE_VERSION, seed: 'x', opts: {}, month: 1, player: 99, rng: 1, wars: [], log: [], worldMarket: {}, countries: [{}], owners: [0], provEcon: [{}] }));
    const vNoSim = Saves.validateSaveText(JSON.stringify({ v: SAVE_VERSION, seed: 'x', opts: {}, month: 1, player: 0, countries: [{}], owners: [0], provEcon: [{}] }));
    const fn = Saves.exportFilename('Republic of Velmora!', 'Jan 1954');
    const fnDedup = Saves.exportFilename('Velmora Jan 1954', 'Jan 1954');
    const lblAuto = Saves.importLabel('twaisb-velmora-jan-1954.json', { nation: 'Velmora', date: 'Jan 1954' });
    const lblCustom = Saves.importLabel('before-war.json', { nation: 'Velmora', date: 'Jan 1954' });
    return {
      unchanged: before === after,
      grade: bn.verdict.grade,
      title: bn.verdict.title,
      proseLen: bn.verdict.prose.length,
      nChapters: bn.chapters.length,
      wChapters: bw.chapters.length,
      powersSorted: bw.powers.every((p, i, a) => i === 0 || a[i - 1].gdp >= p.gdp),
      vOk: vOk.ok,
      vEmpty: vEmpty.ok,
      vBadJson: vBadJson.ok,
      vBadVer: vBadVer.ok,
      vMismatch: vMismatch.ok,
      vBadPlayer: vBadPlayer.ok,
      vNoSim: vNoSim.ok,
      fn,
      fnDedup,
      lblAuto,
      lblCustom,
    };
  })()`);
  assert(r.unchanged, 'buildHistoryBook mutated game state');
  assert(['S', 'A', 'B', 'C', 'D', 'F'].includes(r.grade), 'unexpected history book grade: ' + r.grade);
  assert(r.title && r.proseLen > 20, 'history book verdict missing title/prose');
  assert(r.nChapters > 0 && r.wChapters > 0, 'history book produced no chapters');
  assert(r.powersSorted, 'history book leading powers not sorted by GDP');
  assert(r.vOk && !r.vEmpty && !r.vBadJson && !r.vBadVer && !r.vMismatch && !r.vBadPlayer && !r.vNoSim, 'save validator failed: ' + JSON.stringify(r));
  assert(r.fn === 'twaisb-republic-of-velmora-jan-1954.json', 'unexpected export filename: ' + r.fn);
  assert(r.fnDedup === 'twaisb-velmora-jan-1954.json', 'exportFilename duplicated date: ' + r.fnDedup);
  assert(r.lblAuto === 'Velmora Jan 1954 (imported)' && r.lblCustom === 'before-war', 'unexpected importLabel: ' + JSON.stringify({ auto: r.lblAuto, custom: r.lblCustom }));
});

test('negotiatePeace and performDiplo respect peace refusal cooldown without charging PC', () => {
  const r = run(`(() => {
    const g = createGame('peace-cd', { size: 'small', countries: 6 });
    setPlayer(g, 0);
    tick(g);
    const c = g.countries[0], nb = getNeighbors(g, 0)[0] != null ? getNeighbors(g, 0)[0] : 1;
    const war = declareWar(g, 0, nb);
    c.pc = 50; c.legitimacy = 60; c.warExhaustion = 10;
    war.lastPlayerOffer = g.month - 2;
    const r1 = negotiatePeace(g, war.id, {});
    const pcAfterModal = c.pc;
    const r2 = performDiplo(g, 'peace', nb);
    const pcAfterDiplo = c.pc;
    war.lastPlayerOffer = g.month - 7;
    g.rng.chance = () => false;
    const r3 = negotiatePeace(g, war.id, { provinces: 3, reparations: true, subjugate: true });
    return { ok1: r1.ok, pcAfterModal, ok2: r2.ok, pcAfterDiplo, pcAfterValid: c.pc, ok3: r3.ok, leg: c.legitimacy, ex: c.warExhaustion, waitAfter: peaceOfferWait(g, war) };
  })()`);
  assert(!r.ok1 && r.pcAfterModal === 50, 'negotiatePeace does not charge PC while on cooldown: ' + JSON.stringify(r));
  assert(!r.ok2 && r.pcAfterDiplo === 50, 'performDiplo peace does not charge PC while on cooldown: ' + JSON.stringify(r));
  assert(!r.ok3 && r.pcAfterValid === 50 && r.leg === 58 && r.ex === 12 && r.waitAfter > 0, 'refused peace offer costs no PC, lowers standing, adds war exhaustion and sets cooldown: ' + JSON.stringify(r));
});

test('setResearch removes queued tech from R.queue and recordHistory keeps monthly tradeBalance', () => {
  const r = run(`(() => {
    const g = createGame('res-tb', { size: 'small', countries: 6 });
    setPlayer(g, 0);
    const c = g.countries[0], R = ensureResearch(c);
    R.current = null; R.queue = [];
    const tid = TECH_KEYS.find(id => techAvailable(c, id));
    queueResearch(g, tid);
    const inBefore = R.queue.includes(tid);
    setResearch(g, tid);
    const inAfter = R.queue.includes(tid);
    for (let m = 0; m < 3; m++) { tick(g); g.pending.length = 0; }
    return { inBefore, inAfter, current: R.current === tid, tbLen: (c.hist.tradeBalance || []).length };
  })()`);
  assert(r.inBefore && !r.inAfter && r.current, 'starting a queued tech removes it from R.queue');
  assert(r.tbLen === 3, 'recordHistory keeps monthly tradeBalance: ' + r.tbLen);
});

test('events survive missing actors and aiOptionWeight passes event context', () => {
  const r = run(`(() => {
    const g = createGame('ev-safe', { size: 'small', countries: 6 });
    setPlayer(g, 0);
    tick(g);
    const c = g.countries[0];
    c.heir = null;
    eventById('ministerScandal').options[0].run(g, c, { min: -999 });
    eventById('generalUltimatum').options[0].run(g, c, { gen: -999 });
    eventById('manifesto').options[0].run(g, c, { dis: -999 });
    eventById('heirTrouble').options[1].run(g, c, {});
    g.countries[1].alive = false;
    eventById('summit').options[0].run(g, c, { other: 1 });
    eventById('summit').options[1].run(g, c, { other: 1 });
    const dummy = { options: [] };
    const wOk = aiOptionWeight(g, c, dummy, { cond: (_g, _c, cx) => cx.tag === 'yes' }, 0, { tag: 'yes' });
    const wNo = aiOptionWeight(g, c, dummy, { cond: (_g, _c, cx) => cx.tag === 'yes' }, 0, { tag: 'no' });
    return { wOk, wNo };
  })()`);
  assert(r.wOk > 0 && r.wNo === 0, 'aiOptionWeight forwards ctx to option cond: ' + JSON.stringify(r));
});

// The people screen (voices.js): read from the simulation, changing nothing.
test('the people screen reads the pops and changes nothing', () => {
  const r = run(`(() => {
    const play = (g, n) => { for (let i = 0; i < n; i++) { tick(g); g.pending.length = 0; } };
    const a = createGame('voices1', { size: 'small', countries: 8 }); setPlayer(a, 0); play(a, 30);
    const b = createGame('voices1', { size: 'small', countries: 8 }); setPlayer(b, 0); play(b, 30);
    const out = { lines: 0, bad: [], sums: [], wants: 0 };
    for (const c of a.countries.filter(x => x.alive)) {
      const V = peopleVoices(a, c, 12);
      out.lines += V.length;
      for (const t of POP_KEYS) {
        const L = classLife(a, c, t);
        if (!L) continue;
        const n = a.world.provinces.filter(p => p.owner === c.id && p.pops && p.pops[t] >= 1).reduce((s, p) => s + p.pops[t], 0);
        if (Math.abs(L.N - n) > 1) out.sums.push(c.name + ' ' + t + ' ' + L.N + ' vs ' + n);
        for (const w of classWants(a, c, L)) { out.wants++; if (/NaN|undefined|Infinity/.test(w.text + w.why)) out.bad.push(w.text + ' ' + w.why); }
      }
      for (const v of V) if (/NaN|undefined|Infinity/.test(v.text)) out.bad.push(v.text);
    }
    play(a, 6); play(b, 6);
    out.same = JSON.stringify(serializeGame(a)) === JSON.stringify(serializeGame(b));
    return out;
  })()`);
  assert(r.lines > 0 && r.wants > 0, 'the people screen should have something to tell: ' + JSON.stringify(r));
  assert(!r.bad.length, 'every line should read real numbers: ' + r.bad.slice(0, 3).join(' | '));
  assert(!r.sums.length, 'each class counted once across its provinces: ' + r.sums.slice(0, 3).join(' | '));
  assert(r.same, 'reading the people screen must not change the game');
});

test('interface files stay read-only so the simulation can move to a Web Worker', () => {
  const fs = require('fs'), path = require('path');
  const files = ['js/ui.js', 'js/ui-views.js', 'js/ui-dialogs.js', 'js/ui-trade.js', 'js/ui-charts.js', 'js/ui-govscreen.js', 'js/ui-econscreen.js', 'js/ui-tradescreen.js', 'js/ui-peoplescreen.js', 'js/outliner.js'];
  const hits = [];
  for (const rel of files) {
    const src = fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
    src.split('\n').forEach((line, idx) => {
      const clean = line.replace(/\/\/.*$/, '');
      if (/\b(g|g2|game|App\.game|c|cs|pr)\s*(\.[a-zA-Z0-9_$]+|\[[^\]]+\])+\s*(=[^=]|(\+|-|\*|\/)=)/.test(clean)
        || /\b(g|g2|game|App\.game|c|cs)\.[a-zA-Z0-9_$.]+\.(push|pop|shift|unshift|splice|sort)\s*\(/.test(clean)
        || /\bObject\.assign\s*\(\s*(g|g2|game|App\.game|c|cs)\b/.test(clean)
        || /\bsetFlag\s*\(/.test(clean)) {
        hits.push(`${rel}:${idx + 1}: ${line.trim()}`);
      }
    });
  }
  assert(!hits.length, 'UI files mutated simulation state directly:\n' + hits.join('\n'));
});

// The simulation in a background thread (ROADMAP 16c): the page's copy of the game and the worker.
test('a snapshot gives the page a copy of the game that matches it and steps on to the same game', () => {
  const r = run(`(() => {
    const A = createGame('snap1', { size: 'small', countries: 8 }); setPlayer(A, 0);
    for (let i = 0; i < 18; i++) { tick(A); A.pending.length = 0; }
    const h0 = gameStateHash(A);
    // Across a structured clone, as postMessage carries it.
    const snap = structuredClone(snapshotGame(A)), ws = structuredClone(worldStatic(A));
    const unchanged = gameStateHash(A) === h0;
    const B = gameFromStatic(ws, snap);
    const same = gameStateHash(B) === h0;
    // Provinces reached from elsewhere are the page's own province objects, never copies.
    let ownProvs = true;
    for (const c of B.countries) for (const p of c._provs || []) if (B.world.provinces[p.id] !== p) ownProvs = false;
    const views = JSON.stringify(interestTargets(A, A.countries[0])) === JSON.stringify(interestTargets(B, B.countries[0]));
    for (let i = 0; i < 12; i++) { tick(A); A.pending.length = 0; tick(B); B.pending.length = 0; }
    const stepsSame = gameStateHash(A) === gameStateHash(B);
    // Applied again in place: the same game and world objects, the new numbers.
    const world = B.world, prov0 = B.world.provinces[0];
    tick(A); A.pending.length = 0;
    applySnapshot(B, structuredClone(snapshotGame(A)));
    const inPlace = B.world === world && B.world.provinces[0] === prov0 && gameStateHash(B) === gameStateHash(A);
    // A key pointing straight at a province, from the game or from another province, arrives as the page's province.
    A.__focus = A.world.provinces[3]; A.world.provinces[2].__link = A.world.provinces[5];
    applySnapshot(B, structuredClone(snapshotGame(A)));
    const direct = B.__focus === B.world.provinces[3] && B.world.provinces[2].__link === B.world.provinces[5];
    delete A.__focus; delete A.world.provinces[2].__link;
    // A province in a Set has nowhere to go on the page: the snapshot refuses it instead of losing it.
    A.__set = new Set([A.world.provinces[1]]);
    let setRefused = false;
    try { snapshotGame(A); } catch (e) { setRefused = /Set or Map/.test(e.message); }
    delete A.__set;
    // The private random streams (families, firms, regime bids, removals, crises) travel too: a copy that opened its
    // own long ago draws what the game draws, and a save made from the copy is the game's save.
    const C = gameFromStatic(structuredClone(worldStatic(A)), structuredClone(snapshotGame(A)));
    const names = ['_kinRng', '_firmRng', '_bidRng', '_removalRng', '_crisisRng', '_crackRng'];
    kinRng(C); firmRng(C); bidRng(C); removalRng(C); crisisRng(C); crackRng(C);
    for (let i = 0; i < 24; i++) { tick(A); A.pending.length = 0; }
    kinRng(A).int(0, 9); firmRng(A).int(0, 9); bidChance(A, 0.5); removalChance(A, 0.5); crisisChance(A, 0.5); crackChance(A, 0.5);
    const stale = names.some(k => C[k].getState() !== A[k].getState());
    applySnapshot(C, structuredClone(snapshotGame(A)));
    const streams = names.every(k => C[k] && C[k].getState() === A[k].getState());
    const saveSame = serializeGame(C) === serializeGame(A);
    const draws = kinRng(C).int(0, 1e6) === kinRng(A).int(0, 1e6) && firmRng(C).int(0, 1e6) === firmRng(A).int(0, 1e6);
    // A screen on the page works out this month's great powers, standings and export shares when it is shown;
    // the worker's game still holds last month's. The same game: the page's hash does not count them.
    applySnapshot(C, structuredClone(snapshotGame(A)));
    const before = gameStateHash(C, { page: true }) === gameStateHash(A, { page: true });
    C._gpMonth = C._jgpMonth = C._jxMonth = -1;
    greatPowers(C); journalPowerRatio(C, C.countries[0]); journalExportShare(C, C.countries[0], 'grain');
    const shown = C._gpMonth === C.month && C._jgpMonth === C.month && C._jxMonth === C.month && gameStateHash(C) !== gameStateHash(A);
    const caches = before && shown && gameStateHash(C, { page: true }) === gameStateHash(A, { page: true });
    return { unchanged, same, ownProvs, views, stepsSame, inPlace, direct, setRefused, stale, streams, saveSame, draws, caches };
  })()`);
  for (const k of Object.keys(r)) assert(r[k], k + ' failed: ' + JSON.stringify(r));
});

test('the background worker runs the same game as the page, commands included', () => {
  const fs = require('fs'), path = require('path'), vm = require('vm');
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'simworker.js'), 'utf8'), ctx, { filename: 'simworker.js' });
  const r = run(`(() => {
    const server = new SimServer();
    // Every message and answer crosses a structured clone, as between the page and a worker.
    const send = m => structuredClone(server.handle(structuredClone(m)));
    const a = send({ id: 1, type: 'new', seed: 'wk1', opts: { size: 'small', countries: 8 }, player: 0 });
    const page = gameFromStatic(a.world, a.snap);
    const direct = createGame('wk1', { size: 'small', countries: 8 }); setPlayer(direct, 0);
    const cmds = [['setPolicy', 'tax', 0.31], ['queueResearch', TECH_KEYS.find(id => techAvailable(direct.countries[0], id))], ['performDomestic', DOMESTIC_ACTIONS[0].id]];
    const results = [];
    for (let m = 0; m < 12; m++) {
      if (m === 3) for (const [name, ...args] of cmds) {
        const ans = send({ id: 10 + m, type: 'cmd', name, args });
        results.push(JSON.stringify(ans.result) === JSON.stringify(simCommand(direct, name, args)));
        applySnapshot(page, ans.snap);
      }
      // A whole month as a step by hand runs it; in the middle, the same month a week at a time.
      if (m === 6) for (const mode of ['week', 'rest']) applySnapshot(page, send({ id: 100 + m, type: 'step', mode }).snap);
      else applySnapshot(page, send({ id: 100 + m, type: 'step', mode: m === 7 ? 'tick' : 'month' }).snap);
      if (m === 6) { stepGame(direct); while ((direct.week || 0) < 3) stepGame(direct); }
      else { tick(direct); if (m !== 7 && baseStepMonths(SYSTEMS) < 1) while ((direct.week || 0) < 3) stepGame(direct); }
      page.pending.length = 0; direct.pending.length = 0; server.game.pending.length = 0;
    }
    const h = send({ id: 200, type: 'hash', page: true }).hash;
    const saved = send({ id: 201, type: 'save' });
    const loaded = send({ id: 202, type: 'load', text: saved.text });
    const bad = send({ id: 203, type: 'cmd', name: 'nope', args: [] });
    const obj = send({ id: 204, type: 'cmd', name: 'setPolicy', args: [{ x: 1 }, 1] });
    return {
      workerMatchesNode: h === gameStateHash(direct, { page: true }),
      pageMatchesWorker: gameStateHash(page, { page: true }) === h,
      commandResults: results.length === 3 && results.every(Boolean),
      saveLoad: saved.ok && loaded.ok && !!loaded.snap && loaded.snap.provs.length === page.world.provinces.length,
      unknownRefused: !bad.ok && /Unknown command/.test(bad.error),
      objectRefused: !obj.ok && /plain arguments/.test(obj.error),
      idsEchoed: a.id === 1 && bad.id === 203,
    };
  })()`);
  for (const k of Object.keys(r)) assert(r[k], k + ' failed: ' + JSON.stringify(r));
});

test('every command the interface uses goes through one door, and the page and the worker answer it alike', () => {
  const fs = require('fs'), path = require('path'), vm = require('vm');
  if (typeof ctx.SimServer !== 'function') vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'simworker.js'), 'utf8'), ctx, { filename: 'simworker.js' });
  const r = run(`(() => {
    // Each command is a simulation function that takes the game first.
    const missing = SIM_COMMANDS.filter(n => typeof globalThis[n] !== 'function' || !/^function\\s*\\w*\\s*\\(\\s*game\\b/.test(String(globalThis[n])));
    // The page as js/simhost.js runs it: each command on its copy first, then the same, encoded, in the worker.
    const server = new SimServer();
    const send = m => structuredClone(server.handle(structuredClone(m)));
    const page = createGame('door1', { size: 'small', countries: 8 }); setPlayer(page, 0);
    send({ id: 1, type: 'adopt', world: worldStatic(page), snap: snapshotGame(page) });
    const handles = makeCommandHandles();
    let mismatches = 0, objectArgs = 0, answered = 0;
    const cmd = (name, ...args) => {
      const enc = encodeCommandArgs(page, args, handles);
      if (enc.some(e => e[0] !== 'v')) objectArgs++;
      const res = globalThis[name](page, ...args);
      registerHandle(handles, res);
      const ans = send({ id: 2, type: 'run', name, enc });
      if (!ans.ok || JSON.stringify(ans.result) !== JSON.stringify(plainResult(res))) mismatches++;
      return res;
    };
    for (let m = 0; m < 30; m++) {
      applySnapshot(page, send({ id: 3, type: 'step', mode: 'month' }).snap);
      if (m === 2) { cmd('setPolicy', 'tax', 0.33); { const c0 = page.countries[0]; ensureLaws(c0); const cat = LAW_KEYS[0], opt = Object.keys(LAW_CATS[cat].opts).find(o => o !== c0.laws[cat]); cmd('proposeLaw', c0, cat, opt); } }
      // The player's prompts: taken and answered as the dialogs do, with the item the command handed out.
      for (let k = 0; k < 20; k++) {
        const t = cmd('takePending');
        const it = t.next;
        if (!it) break;
        if (it.type === 'event') { cmd('resolveEvent', it, 0); answered++; }
        else if (it.type === 'peace') { cmd('resolvePeaceOffer', it, false); answered++; }
      }
    }
    const h = send({ id: 4, type: 'hash', page: true }).hash;
    return { missing: missing.join(','), mismatches, objectArgs, answered, same: h === gameStateHash(page, { page: true }) };
  })()`);
  assert(!r.missing, 'commands that are not simulation functions taking the game first: ' + r.missing);
  assert(r.same && !r.mismatches, 'the page and the worker drifted apart: ' + JSON.stringify(r));
  assert(r.objectArgs >= 2 && r.answered >= 1, 'the test should pass objects (a nation, a prompt) through the door: ' + JSON.stringify(r));
});

test('the worker loads the same simulation files as the page and the headless tools', () => {
  const fs = require('fs'), path = require('path');
  const SIM_FILES = require('../js/simfiles.js');
  const { SIM_FILES: loaded } = require('./load');
  assert(loaded === SIM_FILES, 'tools/load.js should read js/simfiles.js');
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'simworker.js'), 'utf8');
  assert(/importScripts\('simfiles\.js'\)/.test(src) && /SIM_FILES\.map/.test(src), 'simworker.js should load js/simfiles.js and every file it lists');
  for (const f of ['commands', 'snapshot']) assert(SIM_FILES.includes(f), f + '.js should be a simulation file');
  for (const f of ['simworker', 'simhost', 'simfiles']) assert(!SIM_FILES.includes(f), f + '.js is not a simulation file');
  // A worker has no page: the simulation files must not reach for it at load time.
  for (const f of SIM_FILES) {
    const code = fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8').split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
    assert(!/^(const|let|var)\s+\w+\s*=\s*(document|window)\./m.test(code), f + '.js reads the page at load time');
  }
});

test('outliner & explain breakdowns: faction targets match interestTargets exactly and stay read-only', () => {
  const r = run(`(() => {
    const g = createGame('explain1', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 12; i++) { tick(g); g.pending.length = 0; }
    const before = JSON.stringify(g.countries.map(c => ({ f: c.factions, g: c.gdp, t: c.treasury })));
    let maxDiff = 0, checkedFactions = 0, checkedGoods = 0, checkedPops = 0, secTotal = 0;
    let badGrowth = false, badPrice = false, badPop = false;
    for (const c of g.countries) {
      if (!c.alive) continue;
      const IT = interestTargets(g, c);
      for (const f of FACTION_KEYS) {
        const bd = factionLoyaltyParts(g, c, f);
        const diff = Math.abs(bd.target - IT.target[f]);
        if (diff > maxDiff) maxDiff = diff;
        checkedFactions++;
      }
      const gp = growthParts(g, c);
      if (!isFinite(gp.trendAnnual) || !isFinite(gp.avgAnnual) || !gp.parts.length) badGrowth = true;
      for (const gk of GOOD_KEYS) {
        const pp = priceParts(g, c, gk);
        if (!pp || !isFinite(pp.localRatio) || !isFinite(pp.fulfill)) badPrice = true;
        checkedGoods++;
      }
      for (const t of POP_KEYS) {
        const np = popNeedsParts(g, c, t);
        if (!np || !isFinite(np.sol) || !isFinite(np.afford.basic)) badPop = true;
        checkedPops++;
      }
      secTotal += outlinerSections(g, c).length;
    }
    const after = JSON.stringify(g.countries.map(c => ({ f: c.factions, g: c.gdp, t: c.treasury })));
    return { maxDiff, checkedFactions, checkedGoods, checkedPops, secTotal, badGrowth, badPrice, badPop, unchanged: before === after };
  })()`);
  assert(r.maxDiff < 1e-6, 'factionLoyaltyParts drifted from interestTargets by ' + r.maxDiff);
  // Pensions the law promises and the budget leaves unpaid weigh on the workers, in the breakdown too.
  const ps = run(`(() => {
    const g = createGame('explain1', { size: 'small', countries: 8 }); for (let i = 0; i < 12; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries.find(x => x.alive); c.econ.pensionFloor = 20; c.policy.welfare = 5;
    const bd = factionLoyaltyParts(g, c, 'workers');
    return { d: Math.abs(bd.target - interestTargets(g, c).target.workers), row: !!bd.parts.find(p => /Pensions owed/.test(p[0])) };
  })()`);
  assert(ps.d < 1e-6 && ps.row, 'unpaid pensions should show in the workers\' breakdown and match the target: ' + JSON.stringify(ps));
  assert(!r.badGrowth && !r.badPrice && !r.badPop, 'breakdown returned NaN/empty: ' + JSON.stringify(r));
  assert(r.checkedFactions > 0 && r.checkedGoods > 0 && r.checkedPops > 0 && r.secTotal > 0, 'not enough items checked: ' + JSON.stringify(r));
  assert(r.unchanged, 'outliner/breakdown helpers mutated game state');
});

test('the campaign can be completed', () => {
  const r = run(`(() => {
    const g = startCampaign(); const c = g.countries[g.player]; const cs = g.campaign;
    const ui = { tab: 'overview', selected: null };
    for (let guard = 0; guard < 600 && !cs.ended; guard++) {
      const res = campaignUpdate(g, ui);
      if (res && res.brief !== undefined) campaignBriefed(g);
      const s = cs.step;
      if (s === 0) ui.selected = getNeighbors(g, c.id)[0];
      if (s === 1) appointMinister(g, 'finance', candidatesFor(g, c, 'finance')[0].id);
      if (s === 2) { c.policy.tax = 0.32; c.policy.welfare = 9; }
      if (s === 4) cs.tabsSeen.push('market');
      if (s === 5) { orderBuilding(g, buildingProspects(g, c).find(o => o.prov && o.va > 0).t); }
      if (s === 6) cs.tabsSeen.push('pops');
      if (s === 7) { c.pc = 100; performDomestic(g, 'campaign'); cs.actions['dom:campaign'] = true; }
      if (s === 10) { const P = interestPrices(g, c, 'military').find(o => !o.blocked) || interestPrices(g, c, 'workers').find(o => !o.blocked); cs.actions['price:' + (P ? P.kind : 'policy')] = true; }
      if (s === 11) { ui.selected = cs.nations.drevany; ui.tab = 'diplomacy'; }
      if (s === 12) { c.pc = 100; performDiplo(g, 'improve', cs.nations.drevany); }
      if (s === 13) setResearch(g, TECH_KEYS.find(id => techAvailable(c, id)));
      if (s === 14) { c.pc = 100; movementAction(g, 'labor', 'enact'); cs.actions['move:enact'] = true; }
      if (s === 15) { c.pc = 100; const b = foundBloc(g, c.id, 'freeTrade'); joinBloc(g, b, cs.nations.aldmark); }
      if (s === 16) { c.pc = 100; setDesignation(g, provincesOf(g, c.id).find(p => p.id !== c.capital).id, 'sez'); }
      if (s === 17) { c.pc = 100; c.reform = null; proposeLaw(g, c, 'church', Object.keys(LAW_CATS.church.opts).find(o => o !== c.laws.church)); }
      if (s === 18) cs.tabsSeen.push('military');
      // Resolve whatever the simulation asks of the player, then let a month pass.
      for (const p of g.pending.splice(0)) {
        if (p.type === 'event') resolveEvent(g, p, eventOptions(g, c, p)[0].i);
        if (p.type === 'election' && p.hung) resolveCoalitionChoice(g, p, p.options.length ? 0 : 'minority');
        else if (p.type === 'election' && !p.won) resolveElectionLoss(g, 'concede');
        if (p.type === 'peaceOffer') resolvePeaceOffer(g, p, true);
        if (p.type === 'allyCall') resolveAllyCall(g, p, false);
        if (p.type === 'uprising') resolveUprising(g, c, p.uprising, 'negotiate');
        if (p.type === 'civilWarChoice') resolveCivilWarChoice(g, p.warId, 'gov');
        if (p.type === 'secession') resolveSecession(g, c, p.info, 'autonomy');
      }
      if (!cs.ended) tick(g);
    }
    return { ended: cs.ended, step: cs.step, ending: cs.ending && cs.ending.title, months: g.month }; })()`);
  assert(r.ended, 'campaign stuck at step ' + r.step + ' after ' + r.months + ' months');
  assert(r.ending, 'no ending');
});

// Sound (ROADMAP 14r): what is heard is read from what life on the map draws and from the game, never invented.
test('sound: every map sound has a source on screen, ships and works are silent, zoomed out is quieter, mood reads real battles', () => {
  const fs = require('fs'), path = require('path'), vm = require('vm');
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'audio.js'), 'utf8');
  const bad = src.split('\n').filter(l => /\b(g|game|App\.game|c)\.[a-zA-Z0-9_$.]+\s*(=[^=]|\+=|-=)/.test(l.replace(/\/\/.*$/, '').replace(/\b\w+\.gain\.value\s*=/g, '')));
  assert(!bad.length, 'audio.js writes to the game: ' + bad.join(' | '));
  const { ctx, run: runLocal } = loadGame();
  vm.runInContext(src, ctx, { filename: 'audio.js' });
  const r = runLocal(`(() => {
    const view = { w: 1000, h: 600, pxt: 60, year: 1900 };
    const train = x => ({ kind: 'trade', x, y: 300, sea: false, vh: { leg: 'rail', fade: 1 } });
    const s1 = audioSceneOf([{ kind: 'works', x: 500, y: 300, w: { run: 4, idle: 0 } }, { kind: 'site', x: 500, y: 300, st: { n: 2 } }], view);
    const s2 = audioSceneOf([train(500)], view);
    const left = audioSceneOf([train(100)], view);
    const far = audioSceneOf([train(500)], Object.assign({}, view, { pxt: 1 }));
    const none = audioSceneOf([], view);
    const ships = audioSceneOf([{ kind: 'trade', x: 500, y: 300, sea: true, vh: { leg: 'sea', fade: 1 } }, { kind: 'trade', x: 520, y: 300, sea: true, vh: { leg: 'port', fade: 1 } }, { kind: 'trade', x: 400, y: 300, sea: false, vh: { leg: 'rail', fade: 1 } }], view);
    const modern = audioSceneOf([], Object.assign({}, view, { year: 1970 }));
    const g = createGame('snd', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const before = JSON.stringify(g.countries.map(c => [c.unrest, c.gdp]));
    g.wars = [{ a: [0], b: [1], battles: [{ m: g.month - 3, p: 0, deadA: 1, deadD: 1 }, { m: g.month, p: g.countries[1].capital, deadA: 900, deadD: 1200 }] }];
    const mood = audioMoodOf(g, 0);
    const after = JSON.stringify(g.countries.map(c => [c.unrest, c.gdp]));
    return { quietWorks: !Object.keys(s1.src).length && Object.values(s1.beds).every(b => b.level === 0), runs: s2.beds.train.level, pan: left.beds.train.pan, far: far.beds.train.level,
      none: Object.values(none.beds).every(b => b.level === 0) && !Object.keys(none.src).length,
      quietSea: !ships.src.ship && !ships.src.port && !ships.beds.sea, train: (ships.src.train || []).length, steam: s1.steam, modern: modern.steam,
      battles: mood.battles.length, mine: mood.battles[0] && mood.battles[0].mine, same: before === after,
      calm: audioUnrestLevel(20), angry: audioUnrestLevel(90) };
  })()`);
  assert(r.quietWorks, 'works and building sites should be silent (the owner found them too distracting)');
  assert(r.runs > 0.3, 'a train on screen should be heard: ' + r.runs);
  assert(r.pan < -0.5, 'a train on the left of the screen should be heard on the left: ' + r.pan);
  assert(r.far < r.runs * 0.5, 'zoomed out should be quieter: ' + r.far + ' vs ' + r.runs);
  assert(r.none, 'nothing on screen should make no sound');
  assert(r.quietSea && r.train === 1, 'ships and ports should be silent, a train heard: ' + JSON.stringify(r));
  assert(r.steam && !r.modern, 'steam trains in 1900, diesel by 1970');
  assert(r.battles === 1 && r.mine, 'only this month\'s battles sound, the player\'s war marked: ' + r.battles);
  assert(r.same, 'reading the mood changed the game');
  assert(r.calm === 0 && r.angry === 1, 'unrest: a calm country is quiet, a furious one a full crowd');
});

// Code hygiene (QA audit, November 2026): the scripts are classic globals, so a name defined in two
// files silently replaces the first, and the headless tools must load what the browser loads.
test('the headless loader loads the simulation files in the browser\'s order', () => {
  const fs = require('fs'), path = require('path');
  const { SIM_FILES } = require('./load');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const order = [...html.matchAll(/src="js\/([a-z0-9-]+)\.js"/g)].map(m => m[1]);
  for (const f of SIM_FILES) assert(order.includes(f), f + '.js is loaded headless but not by index.html');
  const inBrowser = order.filter(f => SIM_FILES.includes(f));
  assert(inBrowser.join() === SIM_FILES.join(), 'SIM_FILES differs from the order in index.html: ' + inBrowser.join(', '));
});

test('no top-level name is defined in two script files', () => {
  const fs = require('fs'), path = require('path');
  const dir = path.join(__dirname, '..', 'js'), seen = {}, dupes = [];
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
    for (const m of fs.readFileSync(path.join(dir, f), 'utf8').matchAll(/^(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/gm)) {
      if (seen[m[1]] && seen[m[1]] !== f) dupes.push(`${m[1]} (${seen[m[1]]}, ${f})`);
      seen[m[1]] = f;
    }
  }
  assert(!dupes.length, 'defined twice: ' + dupes.join('; '));
});

test('the alert bar works headless, in debt and at war', () => {
  const r = run(`(() => {
    const g = createGame('alerts-headless', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 2; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0], foe = g.countries.find(x => x.alive && x.id !== c.id);
    c.treasury = -c.gdp; c.budget = Object.assign({}, c.budget, { net: -0.5 });
    declareWar(g, c.id, foe.id);
    return gatherAlerts(g, c).map(a => a.text);
  })()`);
  assert(r.some(t => /^Deficit of \$/.test(t)), 'the deficit alert is written with the money formatter: ' + r.join(' | '));
  assert(r.some(t => /war score/.test(t)), 'the war alert shows the war score: ' + r.join(' | '));
});

// Invariants (tools/invariants-checks.js): rules that must hold in every world at every moment.
test('invariants: goods are conserved, meters stay on their scales, the map is consistent (3 worlds x 12 years)', () => {
  const { installInvariants, playAndCheck } = require('./invariants');
  installInvariants(run);
  const broken = [];
  for (const seed of ['t1', 't2', 't3']) {
    const seen = playAndCheck(run, seed, 12, 6);
    for (const k in seen) broken.push(`${seed}: ${seen[k].first} (${seen[k].n}x)`);
  }
  assert(!broken.length, 'broken rules:\n   ' + broken.join('\n   '));
});

test('invariants: every kind of rule can fail (a corrupted world is caught)', () => {
  const { installInvariants } = require('./invariants');
  installInvariants(run);
  const r = run(`(() => {
    const g = createGame('inv-mutate', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 18; i++) { tick(g); g.pending.length = 0; }
    const alive = g.countries.filter(c => c.alive), c = alive[0], o = alive[1], p = provincesOf(g, c.id)[0];
    const fish = GOOD_KEYS[0];
    const rules = checkInvariants(g);
    // Each case corrupts one thing and returns the function that puts it back exactly as it was.
    const set = (obj, key, value) => { const old = obj[key]; obj[key] = value; return () => { obj[key] = old; }; };
    const cases = {
      'trade conserved': () => set(c.econ.exports, fish, c.econ.exports[fish] + 5),
      'trade balances sum to zero': () => set(c.econ, 'tradeBalance', c.econ.tradeBalance + 7),
      'meters are within 0..100': () => set(c, 'stability', 140),
      'unemployment is a share': () => set(c.econ, 'unemployment', 1.5),
      'fulfillment is within 0..1': () => set(c.econ.fulfill, fish, 2),
      'supply and demand are non-negative': () => set(c.econ.S, fish, -1),
      'the price level is positive': () => set(c.econ, 'pl', -1),
      'money and credit are finite': () => set(c.econ, 'money', NaN),
      'population adds up': () => set(c, 'pop', c.pop * 3),
      'pops are non-negative': () => set(p.pops, 'peasants', -5),
      'provinces have living owners': () => set(p, 'owner', 999),
      'the capital belongs to its nation': () => set(g.world.provinces[o.capital], 'owner', c.id),
      'world prices stay in their band': () => set(g.worldMarket.prices, fish, 1e9),
    };
    const missed = [];
    for (const rule in cases) {
      const undo = cases[rule]();
      if (!checkInvariants(g).some(b => b.split(':')[0] === rule)) missed.push(rule);
      undo();
    }
    return { missed, cleanAtStart: rules, cleanAtEnd: checkInvariants(g) };
  })()`);
  assert(!r.cleanAtStart.length, 'the uncorrupted world already breaks rules: ' + r.cleanAtStart.join(', '));
  assert(!r.missed.length, 'corruption that no rule noticed: ' + r.missed.join(', '));
  assert(!r.cleanAtEnd.length, 'undoing the corruption did not restore a clean world: ' + r.cleanAtEnd.join('; '));
});

test('capital flow view: stays read-only, deflates nominal bonds to real units, and conserves world net capital', () => {
  const fs = require('fs'), path = require('path');
  const src = fs.readFileSync(path.join(__dirname, '..', 'js/capitalview.js'), 'utf8');
  const hits = [];
  src.split('\n').forEach((line, idx) => {
    const clean = line.replace(/\/\/.*$/, '');
    if (/\b(g|g2|game|App\.game|c|cs|pr|borrower|nation|lender)\s*(\.[a-zA-Z0-9_$]+|\[[^\]]+\])+\s*(=[^=]|(\+|-|\*|\/)=)/.test(clean)
      || /\b(g|g2|game|App\.game|c|cs|borrower|nation)\.[a-zA-Z0-9_$.]+\.(push|pop|shift|unshift|splice|sort)\s*\(/.test(clean)
      || /\bObject\.assign\s*\(\s*(g|g2|game|App\.game|c|cs|borrower|nation)\b/.test(clean)) {
      hits.push(`js/capitalview.js:${idx + 1}: ${line.trim()}`);
    }
  });
  assert(!hits.length, 'capitalview.js mutated simulation state:\n' + hits.join('\n'));
  const r = run(`(() => {
    const g = createGame('capital1', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 24; i++) { tick(g); g.pending.length = 0; }
    const before = JSON.stringify(g.countries.map(c => ({ e: c.extDebt, f: c.debt && c.debt.foreign, pl: c.econ && c.econ.pl })));
    let sumNet = 0, sumLent = 0, sumOwed = 0;
    for (const c of g.countries) {
      if (!c.alive) continue;
      const p = capitalNetPosition(g, c);
      sumNet += p.net; sumLent += p.lent; sumOwed += p.owed;
    }
    const pairsAll = capitalPairs(g, 'all');
    const pairsLoans = capitalPairs(g, 'loans');
    const pairsBonds = capitalPairs(g, 'bonds');
    const after = JSON.stringify(g.countries.map(c => ({ e: c.extDebt, f: c.debt && c.debt.foreign, pl: c.econ && c.econ.pl })));

    // Synthetic unit check for real-currency deflation of nominal foreign state bonds under inflation (pl = 2.5).
    const synth = {
      countries: [
        { id: 0, alive: true, gdp: 100, econ: { pl: 1.0 }, extDebt: {}, debt: { foreign: {} } },
        { id: 1, alive: true, gdp: 100, econ: { pl: 2.5 }, extDebt: { 0: 3.0 }, debt: { foreign: { 0: 10.0 } } },
      ],
    };
    const pAll = capitalPairs(synth, 'all')[0];
    const pLoan = capitalPairs(synth, 'loans')[0];
    const pBond = capitalPairs(synth, 'bonds')[0];
    const pos0 = capitalNetPosition(synth, synth.countries[0]);
    const pos1 = capitalNetPosition(synth, synth.countries[1]);
    return {
      sumNet, sumLent, sumOwed, unchanged: before === after,
      minPair: pairsAll.length ? pairsAll[pairsAll.length - 1].v : 1,
      nAll: pairsAll.length, nLoans: pairsLoans.length, nBonds: pairsBonds.length,
      synthAll: pAll.v, synthLoan: pLoan.v, synthBond: pBond.v,
      pos0Net: pos0.net, pos1Net: pos1.net,
    };
  })()`);
  assert(Math.abs(r.sumNet) < 1e-9, 'world net capital did not conserve to 0: ' + r.sumNet);
  assert(Math.abs(r.sumLent - r.sumOwed) < 1e-9, 'total world lending != total world borrowing');
  assert(r.unchanged, 'capitalview helpers mutated game state');
  assert(r.minPair >= 0.001, 'capitalPairs failed to filter < $1M noise: ' + r.minPair);
  assert(Math.abs(r.synthBond - 4.0) < 1e-9, 'nominal foreign bond was not deflated by pl=2.5: ' + r.synthBond);
  assert(Math.abs(r.synthLoan - 3.0) < 1e-9, 'external loan value mismatch: ' + r.synthLoan);
  assert(Math.abs(r.synthAll - 7.0) < 1e-9, 'combined real capital flow mismatch: ' + r.synthAll);
  assert(Math.abs(r.pos0Net - 7.0) < 1e-9 && Math.abs(r.pos1Net + 7.0) < 1e-9, 'capitalNetPosition mismatch');
});

test('uprisings: crackdown odds read real forces and foreign arms; crushing suppresses clout but stores up martyrs; negotiation concedes and installs leader', () => {
  const r = run(`(() => {
    const g = createGame('upr1', { model: 'continents', countries: 10 });
    const c = g.countries[0], pat = g.countries[1];
    setPlayer(g, 0);
    c.gov = 'absMonarchy'; c.laws = presetLaws('absMonarchy');
    c.factions.military = 80; c.policy.police = 5;
    for (const gen of c.generals) gen.loyalty = 80;
    const u1 = buildUprising(g, c, { gov: 'communist' });
    const strongChance = u1.forces.chance;

    // Lower military/officer loyalty and add a foreign patron arming the rebels.
    c.factions.military = 20; for (const gen of c.generals) gen.loyalty = 20;
    noteRebelPatron(g, c, pat);
    const u2 = buildUprising(g, c, { gov: 'communist' });
    const weakChance = u2.forces.chance;

    // Negotiate path on a fresh copy: concedes law/demand and brings leader into cabinet.
    const gNeg = deserializeGame(serializeGame(g));
    const cn = gNeg.countries[0];
    const uNeg = buildUprising(gNeg, cn, { gov: 'communist' });
    const leaderId = uNeg.leader.id;
    const negRes = resolveUprising(gNeg, cn, uNeg, 'negotiate');
    const inCabinet = POST_KEYS.some(p => cn.cabinet[p] && cn.cabinet[p].id === leaderId);

    // Crushed path: force success by high military loyalty and deterministic rng.
    const gCr = deserializeGame(serializeGame(g));
    const cc = gCr.countries[0];
    cc.rebelPatron = null; cc.factions.military = 95; for (const gen of cc.generals) gen.loyalty = 95;
    const cloutBefore = interestClout(cc).workers;
    const uCr = buildUprising(gCr, cc, { gov: 'communist' });
    gCr.rng.chance = () => true;
    const crRes = resolveUprising(gCr, cc, uCr, 'crush');
    const cloutAfter = interestClout(cc).workers;
    const angryAfter = cc.movements.labor.angry || 0;

    return {
      strongChance, weakChance, patronSeen: u2.patronId === pat.id,
      negOk: negRes.outcome === 'negotiated', inCabinet,
      crOk: crRes.outcome === 'crushed', suppressed: cc.igSuppressed && cc.igSuppressed.workers > 0,
      cloutBefore, cloutAfter, angryAfter,
    };
  })()`);
  assert(r.strongChance > r.weakChance + 0.2, 'crush odds should drop sharply with disloyal army and foreign arms: ' + JSON.stringify(r));
  assert(r.patronSeen, 'foreign patron should be attached to uprising');
  assert(r.negOk && r.inCabinet, 'negotiating an uprising should bring its leader into the cabinet');
  assert(r.crOk && r.suppressed && r.cloutAfter < r.cloutBefore, 'crushing an uprising should suppress the interest group clout: ' + JSON.stringify(r));
  assert(r.angryAfter >= 20, 'crushing should leave lasting radicalism/anger behind');
});

test('civil war: splits provinces by unrest and classes, defects generals, lets player choose side, reunites or splits, triggers game over on player loss, and survives save/load', () => {
  const r = run(`(() => {
    const g = createGame('cwtest1', { model: 'continents', countries: 10 });
    const c = g.countries[0], backer = g.countries[1];
    setPlayer(g, 0);
    // Pick a target gov different from c.gov and mark one non-capital province super restless.
    const targetGov = c.gov === 'communist' ? 'democracy' : 'communist';
    const provs = provincesOf(g, c.id).filter(p => p.id !== c.capital);
    const hotProv = provs[0];
    hotProv.unrestRel = 2.8;
    // Make one general disloyal so they defect.
    c.generals[0].loyalty = 15;
    const defId = c.generals[0].id;
    const origName = c.name, origCount = c.provinceCount;

    const u = buildUprising(g, c, { gov: targetGov });
    g.rng.chance = () => false; // force crackdown failure -> civil war
    const res = resolveUprising(g, c, u, 'crush');
    const war = res.war;
    const rebel = g.countries[war.civil.rebel];
    const choiceQueued = g.pending.some(p => p.type === 'civilWarChoice' && p.warId === war.id);
    const hotInRebels = hotProv.owner === rebel.id;
    const genDefected = rebel.generals.some(x => x.id === defId) && !c.generals.some(x => x.id === defId);

    // Foreign backing transfers real treasury money and respects cooldown.
    const bPre = backer.treasury, rPre = rebel.treasury;
    const bRes = backCivilWar(g, backer, rebel, false);
    const bBlocked = canBackCivilWar(g, backer, rebel);

    // Save/load round-trip mid-civil-war, then tick 3 months cleanly.
    const gLoaded = deserializeGame(serializeGame(g));
    for (let i = 0; i < 3; i++) { tick(gLoaded); gLoaded.pending.length = 0; }
    const loadedSane = gLoaded.countries.filter(x => x.alive).every(x => [x.stability, x.gdp, x.treasury, x.pop].every(isFinite));

    // Branch A: player chooses rebel side, then rebels lose -> game over!
    const gLose = deserializeGame(serializeGame(g));
    resolveCivilWarChoice(gLose, war.id, 'rebel');
    const switchedToRebel = gLose.player === rebel.id;
    const wLose = gLose.wars.find(w => w.id === war.id);
    gLose.pending.length = 0;
    reuniteCivilWar(gLose, wLose, rebel.id);
    const lossGameOver = gLose.pending.some(p => p.type === 'gameover');
    const govReunitedAll = gLose.countries[c.id].provinceCount === origCount && !gLose.countries[rebel.id].alive;

    // Branch B: player chooses rebel side, rebels WIN -> country reunited under rebel regime with original name!
    const gWin = deserializeGame(serializeGame(g));
    resolveCivilWarChoice(gWin, war.id, 'rebel');
    const wWin = gWin.wars.find(w => w.id === war.id);
    const rcBefore = gWin.stats.regimeChanges;
    gWin.pending.length = 0;
    reuniteCivilWar(gWin, wWin, c.id);
    const winNoGameOver = !gWin.pending.some(p => p.type === 'gameover');
    const winReunited = gWin.countries[rebel.id].alive && gWin.countries[rebel.id].name === origName && gWin.countries[rebel.id].provinceCount === origCount && !gWin.countries[c.id].alive;
    const rcAfter = gWin.stats.regimeChanges;

    // Branch C: negotiated peace -> lasting split!
    const gSplit = deserializeGame(serializeGame(g));
    const wSplit = gSplit.wars.find(w => w.id === war.id);
    endWar(gSplit, wSplit, 'peace');
    const bothAlive = gSplit.countries[c.id].alive && gSplit.countries[rebel.id].alive;
    const bitterRel = relation(gSplit, c.id, rebel.id) <= -50;

    return {
      outcome: res.outcome, choiceQueued, hotInRebels, genDefected,
      backedOk: bRes.ok && backer.treasury < bPre && rebel.treasury > rPre,
      bBlocked: !!bBlocked, loadedSane, switchedToRebel, lossGameOver, govReunitedAll,
      winNoGameOver, winReunited, rcInc: rcAfter === rcBefore + 1, bothAlive, bitterRel,
    };
  })()`);
  assert(r.outcome === 'civilwar' && r.choiceQueued, 'failed crackdown should start civil war and queue side choice: ' + JSON.stringify(r));
  assert(r.hotInRebels, 'restless province should join the rebel side');
  assert(r.genDefected, 'disloyal general should defect to the rebels');
  assert(r.backedOk && r.bBlocked, 'foreign backing should transfer real money and set cooldown');
  assert(r.loadedSane, 'civil war should survive save/load and tick cleanly');
  assert(r.switchedToRebel && r.lossGameOver && r.govReunitedAll, 'losing civil war after choosing side must be game over and reunite country');
  assert(r.winNoGameOver && r.winReunited && r.rcInc, 'winning civil war as rebels should reunite country under original name');
  assert(r.bothAlive && r.bitterRel, 'stalemate peace should end in a lasting split with hostile relations');
});

test('separatist wars of secession: player can concede autonomy, let go, or fight and reclaim the region', () => {
  const r = run(`(() => {
    const g = createGame('sec1', { model: 'continents', countries: 10 });
    const c = g.countries[0];
    setPlayer(g, 0);
    // Give country 0 two non-core provinces belonging to a fallen nation (country 1).
    const fallen = g.countries[1];
    const fProvs = provincesOf(g, fallen.id);
    for (const p of fProvs) transferProvince(g, p.id, c.id);
    refreshCores(g);
    const regs = separatistRegions(g, c);
    const reg = regs.find(x => x.core === fallen.id);
    if (!reg) return { noReg: true };

    // Triggering secession queues a player modal.
    const trig = triggerSecession(g, c, reg);
    const queued = g.pending.some(p => p.type === 'secession' && p.key === reg.key);

    // Choice 1: concede autonomy.
    const gAuto = deserializeGame(serializeGame(g));
    const resAuto = resolveSecession(gAuto, gAuto.countries[0], trig.info, 'autonomy');
    const allAuto = trig.info.provIds.every(id => gAuto.world.provinces[id].designation === 'autonomous');

    // Choice 2: fight a war of secession, then breakaway capitulates -> reclaimed by parent.
    const gFight = deserializeGame(serializeGame(g));
    const provsBefore = gFight.countries[0].provinceCount;
    const resFight = resolveSecession(gFight, gFight.countries[0], trig.info, 'fight');
    const sw = resFight.war;
    const atWar = !!(sw && sw.secession && gFight.countries[fallen.id].alive);
    capitulate(gFight, sw, fallen.id, c.id);
    const reclaimed = !gFight.countries[fallen.id].alive && gFight.countries[0].provinceCount === provsBefore;

    return { queued, autoOk: resAuto.outcome === 'autonomy' && allAuto, atWar, reclaimed };
  })()`);
  assert(!r.noReg && r.queued, 'secession should queue player decision');
  assert(r.autoOk, 'conceding autonomy should make region provinces autonomous');
  assert(r.atWar && r.reclaimed, 'fighting secession should start war of secession and reclaim provinces on victory');
});

test('expanded events and painted illustrations: every event maps to an existing plate, chains fire, and variety avoids early repeats', () => {
  const fs = require('fs'), path = require('path');
  const { run } = loadGame();
  run(fs.readFileSync(path.join(__dirname, '..', 'js', 'art-manifest.js'), 'utf8'));
  run(fs.readFileSync(path.join(__dirname, '..', 'js', 'art.js'), 'utf8'));
  const r = run(`(() => {
    const ids = EVENTS.map(e => e.id);
    const dupes = ids.filter((x, i) => ids.indexOf(x) !== i);
    const unmapped = ids.filter(id => !EVENT_SCENES[id]);
    const badScenes = ids.filter(id => !SCENE_PLATES[EVENT_SCENES[id]]);
    const plates = [...new Set(Object.values(SCENE_PLATES))];
    const banner = sceneSVG(sceneForEvent('mineDisaster'), 't');
    // Check repeat memory exceeds 12 when firing many events
    const g = createGame('ev-variety', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let m = 0; m < 24; m++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0];
    g.lastEvents = [];
    for (let k = 0; k < 20; k++) { g.pending.length = 0; maybeEvent(g, c); }
    const memLen = g.lastEvents.length;
    const uniqueSeen = new Set(g.lastEvents).size;
    // Check regime-specific event condition gating & real changes
    const govChecks = {};
    for (const [gov, evId] of [['communist', 'quotaFalsified'], ['fascist', 'paramilitaryClash'], ['theocracy', 'hereticalSect'], ['absMonarchy', 'nobleTaxPrivilege'], ['democracy', 'courtBlocksDecree']]) {
      const h = deserializeGame(serializeGame(g)); h.pending.length = 0;
      const d = h.countries[0];
      if (d.gov !== gov) changeGovernment(h, d, gov, 'reform', { keepLeader: true });
      const ev = eventById(evId);
      const ok = !!(ev && ev.cond(h, d));
      const before = JSON.stringify({ pol: d.policy, w: d.econ.wIdx, cab: d.cabinet, gen: d.generals, mov: d.movements, par: d.parties });
      resolveEvent(h, { id: evId, ctx: ev.setup ? ev.setup(h, d) : {} }, 0);
      const after = JSON.stringify({ pol: d.policy, w: d.econ.wIdx, cab: d.cabinet, gen: d.generals, mov: d.movements, par: d.parties });
      govChecks[evId] = { ok, changed: before !== after };
    }
    return { count: ids.length, dupes, unmapped, badScenes, plates, hasImg: banner.includes('assets/events/') && banner.includes('scene-wrap'), memLen, uniqueSeen, govChecks };
  })()`);
  const missingFiles = r.plates.filter(p => !fs.existsSync(path.join(__dirname, '..', 'assets', 'events', p + '.webp')));
  assert(r.count >= 75, 'expected >= 75 events, got ' + r.count);
  assert(r.dupes.length === 0, 'duplicate event ids: ' + r.dupes.join(', '));
  assert(r.unmapped.length === 0, 'events missing EVENT_SCENES mapping: ' + r.unmapped.join(', '));
  assert(r.badScenes.length === 0, 'events missing SCENE_PLATES target: ' + r.badScenes.join(', '));
  assert(missingFiles.length === 0, 'missing WebP plate files: ' + missingFiles.join(', '));
  assert(r.hasImg, 'sceneSVG should emit a .scene-wrap painted plate overlay');
  assert(r.memLen > 12 && r.uniqueSeen === r.memLen, `expected >12 unique events remembered without repeat, got ${r.uniqueSeen}/${r.memLen}`);
  for (const [id, v] of Object.entries(r.govChecks)) assert(v.ok && v.changed, `regime event ${id} failed: ` + JSON.stringify(v));
});

test('modular 2.5D portrait packs: registry, assets on disk, aging, eye colors, roles, era hooks, and extensibility', () => {
  const fs = require('fs'), path = require('path'), vm = require('vm');
  const { ctx, run: runLocal } = loadGame();
  ctx.esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'portrait.js'), 'utf8'), ctx, { filename: 'js/portrait.js' });

  const info = runLocal(`(() => {
    const pack = PORTRAIT_PACKS.get('historical');
    const files = [];
    for (const h of pack.heads.male.concat(pack.heads.female)) files.push(pack.basePath + '/' + h.file);
    if (pack.heads.young) {
      for (const h of (pack.heads.young.male || []).concat(pack.heads.young.female || [])) files.push(pack.basePath + '/' + h.file);
    }
    if (pack.heads.child) {
      for (const h of (pack.heads.child.male || []).concat(pack.heads.child.female || [])) files.push(pack.basePath + '/' + h.file);
    }
    for (const k of Object.keys(pack.outfits)) files.push(pack.basePath + '/' + pack.outfits[k]);
    for (const hr of pack.hair.male.concat(pack.hair.female)) {
      if (hr.front) files.push(pack.basePath + '/' + hr.front);
      if (hr.back) files.push(pack.basePath + '/' + hr.back);
    }
    for (const bd of pack.beards) files.push(pack.basePath + '/' + bd.file);
    for (const ag of (pack.aging || [])) files.push(pack.basePath + '/' + ag.file);
    if (pack.eyes && pack.eyes.file) files.push(pack.basePath + '/' + pack.eyes.file);

    const young = portraitResolveSpec({ id: 1, look: 104729, age: 30, female: false, role: 'leader' }, { gov: 'democracy' });
    const mature = portraitResolveSpec({ id: 1, look: 104729, age: 52, female: false, role: 'leader' }, { gov: 'democracy' });
    const elder = portraitResolveSpec({ id: 1, look: 104729, age: 72, female: false, role: 'leader' }, { gov: 'democracy' });
    const venerable = portraitResolveSpec({ id: 1, look: 104729, age: 82, female: false, role: 'leader' }, { gov: 'democracy' });
    const teen = portraitResolveSpec({ id: 9, look: 555, age: 15, female: false, role: 'heir' }, { gov: 'absMonarchy' });
    const monarch = portraitResolveSpec({ id: 1, look: 104729, age: 62, female: false, role: 'leader' }, { gov: 'absMonarchy' });
    const queen = portraitResolveSpec({ id: 2, look: 2048, age: 48, female: true, role: 'monarch' }, { gov: 'constMonarchy' });
    const writer = portraitResolveSpec({ id: 3, look: 777, age: 39, female: false, role: 'figure', kind: 'writer' }, { gov: 'democracy' });
    const general = portraitResolveSpec({ id: 4, look: 888, age: 54, female: false, role: 'general' }, { gov: 'democracy' });
    const stressed = portraitResolveSpec({ id: 4, look: 888, age: 54, female: false, role: 'general', loyalty: 15 }, { gov: 'democracy' });
    const custom = portraitResolveSpec({ id: 11, look: 314, age: 35, female: false, role: 'leader' }, { gov: 'democracy', eyeColor: 'green', beard: 'sideburns', hair: 'm_crop' });

    // Era gating: in 1900, female hairstyles with minYear: 1918 (bobs) are excluded, and early outfits apply.
    let bobIn1900 = false;
    for (let i = 1; i <= 40; i++) {
      const sp = portraitResolveSpec({ id: 200 + i, look: i * 97, age: 30, female: true, role: 'leader' }, { gov: 'democracy', year: 1900 });
      if (sp.hairBack && sp.hairBack.includes('bob')) bobIn1900 = true;
    }
    const childBoy = portraitResolveSpec({ id: 50, look: 77, age: 7, female: false }, { year: 1900 });
    const childGirl = portraitResolveSpec({ id: 51, look: 88, age: 7, female: true }, { year: 1900 });
    const earlySpec = portraitResolveSpec({ id: 52, look: 123, age: 40, female: false, role: 'leader' }, { gov: 'democracy', year: 1900 });
    const childHasHead = portraitHasChildHead({ id: 50, age: 7, female: false });
    const infantHasHead = portraitHasChildHead({ id: 51, age: 2, female: false });

    // Verify zero-code extensibility via PORTRAIT_PACKS.extend and .register
    const beforeHeads = pack.heads.male.length;
    PORTRAIT_PACKS.extend('historical', {
      heads: { male: [{ id: 'm_extra', file: 'heads/m1.webp', tints: [null] }] },
    });
    const afterHeads = pack.heads.male.length;
    PORTRAIT_PACKS.register('fantasy_test', Object.assign({}, pack, { basePath: 'assets/portraits/fantasy' }));
    const fantSpec = portraitResolveSpec({ id: 5, look: 42, age: 40, female: false, role: 'leader' }, { pack: 'fantasy_test' });

    return {
      files,
      maleCount: beforeHeads,
      femaleCount: pack.heads.female.length,
      childMaleCount: pack.heads.child.male.length,
      childFemaleCount: pack.heads.child.female.length,
      beardCount: pack.beards.length,
      agingCount: pack.aging.length,
      sameHeadOnAge: young.headFile === elder.headFile && young.headFile === mature.headFile && young.headFile === venerable.headFile,
      hairGraysWithAge: young.hairHex !== elder.hairHex,
      agingSteps: !young.agingFile && mature.agingFile === 'aging/mature.webp' && elder.agingFile === 'aging/elder.webp' && venerable.agingFile === 'aging/venerable.webp',
      teenYouthHead: teen.headFile.includes('_young') && !teen.agingFile && !teen.beardFile,
      childBoyHead: childBoy.headFile.includes('m_child') && !childBoy.agingFile && !childBoy.beardFile,
      childGirlHead: childGirl.headFile.includes('f_child') && childGirl.outfitFile.includes('child_dress.webp'),
      eyeModular: custom.eyeFile === 'eyes/iris.webp' && custom.eyeId === 'green' && custom.beardFile === 'beards/sideburns.webp' && custom.hairFront === 'hair/m_crop.webp',
      bobIn1900,
      childHasHead,
      infantHasHead,
      earlyOutfitUsed: earlySpec.outfitFile.includes('frockcoat.webp'),
      monarchOutfit: monarch.outfitFile,
      monarchCrowned: monarch.crowned,
      queenOutfit: queen.outfitFile,
      writerOutfit: writer.outfitFile,
      generalOutfit: general.outfitFile,
      stressedUsesZaun: stressed.light.key === PORTRAIT_LIGHTS.zaun.key,
      extended: afterHeads === beforeHeads + 1,
      fantBase: fantSpec.basePath,
    };
  })()`);

  const missing = info.files.filter(rel => !fs.existsSync(path.join(__dirname, '..', rel)));
  assert(!missing.length, 'Missing portrait layer assets: ' + missing.join(', '));
  assert(info.maleCount >= 10 && info.femaleCount >= 10, 'Historical pack should have 10+ male and 10+ female adult heads');
  assert(info.childMaleCount >= 2 && info.childFemaleCount >= 2, 'Historical pack should have 2+ male and 2+ female child heads');
  assert(info.beardCount >= 6 && info.agingCount >= 3, 'Historical pack should include expanded beard and aging layers');
  assert(info.sameHeadOnAge, 'Character should keep the same base head while aging');
  assert(info.hairGraysWithAge, 'Hair tint should silver as character ages from 30 to 72');
  assert(info.agingSteps, 'Aging overlays should progress cleanly from none (30) to mature (52), elder (72), and venerable (82)');
  assert(info.teenYouthHead, 'Adolescent characters should use youth head with no aging or beard');
  assert(info.childBoyHead && info.childGirlHead, 'Children ages 4-11 should use painted child heads and child dress');
  assert(info.eyeModular, 'Modular overrides for eyeColor, beard, and hair should resolve cleanly');
  assert(!info.bobIn1900, '1920s bob hairstyles should not appear in 1900');
  assert(info.childHasHead && !info.infantHasHead, 'Child heads should replace cameo for ages 4-11, keeping cameo for infants');
  assert(info.earlyOutfitUsed, 'Early-era frockcoat outfit should activate automatically for 1900 start');
  assert(info.monarchOutfit.includes('monarch.webp') && info.monarchCrowned, 'Absolute monarch should wear royal regalia and crown');
  assert(info.queenOutfit.includes('f_monarch.webp'), 'Female monarch should wear tailored f_monarch regalia');
  assert(info.writerOutfit.includes('writer.webp'), 'Notable writer should wear writer attire');
  assert(info.generalOutfit.includes('general.webp'), 'General should wear military uniform');
  assert(info.stressedUsesZaun, 'Disloyal/stressed character should shift to high-contrast dramatic lighting');
  assert(info.extended, 'PORTRAIT_PACKS.extend should append new heads cleanly');
  assert(info.fantBase === 'assets/portraits/fantasy', 'PORTRAIT_PACKS.register should resolve custom theme pack paths');
});

test('the interior minister works through the police, the chief of staff through the press, the finance minister through audits, the defense minister through the army budget, the foreign minister through the embassies', () => {
  const r = run(`(() => {
    const g = createGame('interior', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 12; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0]; c.policy.police = 4;
    const m = c.cabinet.interior;
    const order = sk => { const keep = c.cabinet.interior; c.cabinet.interior = sk == null ? null : Object.assign({}, keep || {}, { skills: Object.assign({}, (keep || {}).skills || {}, { admin: sk }) }); const o = cabinetFx(c).order; c.cabinet.interior = keep; return o; };
    const hi = order(9), lo = order(2), none = order(null);
    tick(g); g.pending.length = 0;
    // The chief of staff works through the press: no flat approval, the papers' attitude instead.
    const chiefFx = CABINET_POSTS.chief.fx(3), finFx = CABINET_POSTS.finance.fx(3), defFx = CABINET_POSTS.defense.fx(3);
    if (defFx.military !== undefined || !(defFx.officers > 0)) return { hi: 0 };
    const keepD = c.cabinet.defense; c.cabinet.defense = null; const tNo = interestTargets(g, c, c.policy).target.military;
    c.cabinet.defense = Object.assign({}, keepD || {}, { skills: Object.assign({}, (keepD || {}).skills || {}, { mil: 9 }), loyalty: 60, traits: [] });
    const tHi = interestTargets(g, c, c.policy).target.military; c.cabinet.defense = keepD;
    if (!(tHi > tNo)) return { hi: 0 };
    const forFx = CABINET_POSTS.foreign.fx(3);
    if (forFx.relations !== undefined || !(forFx.embassy > 0)) return { hi: 0 };
    if (finFx.corruption !== undefined || !(finFx.audit > 0)) return { hi: 0 };
    return { hi, lo, none, flat: CABINET_POSTS.interior.fx(3).unrest === undefined && chiefFx.approval === undefined && chiefFx.press > 0, sane: __sane(g).length === 0 };
  })()`);
  assert(r.hi > 0 && r.lo < 0 && r.none < 0, 'a capable minister adds to repression, a poor one or an empty post takes from it: ' + [r.hi, r.lo, r.none]);
  assert(r.flat && r.sane, 'the post no longer hands out a flat cut in unrest, and the world stays sane');
});

test('who gains, who loses from a tariff: dearer imports for each class against shelter for home producers', () => {
  const r = run(`(() => {
    const g = createGame('tw', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 36; i++) { tick(g); g.pending.length = 0; }
    const before = serializeGame(g);
    let n = 0, bad = 0, sym = 0, seen = 0, splitBad = 0, wagesSeen = 0, netSeen = 0;
    for (const c of g.countries) {
      if (!c.alive || effectiveTariff(g, c) !== c.policy.tariff) continue;
      const from = Object.assign({}, c.policy), up = Object.assign({}, from, { tariff: from.tariff + 0.1 }), down = Object.assign({}, from, { tariff: Math.max(0, from.tariff - 0.1) });
      const U = tariffWinners(g, c, from, up), D = tariffWinners(g, c, from, down);
      n++;
      if (!U) { bad++; continue; }
      if (U.consumers.some(x => !(x.share < 0)) || U.shelter < 0) bad++;
      if (U.consumers.length) seen++;
      if (D && from.tariff >= 0.1 && Math.abs(D.shelter + U.shelter) > 1e-9 * Math.max(1, Math.abs(U.shelter))) sym++;
      // The shelter reaches wages and owners: never more than the shelter itself, and wage earners get a part.
      if (U.split > U.shelter * (1 + 1e-9) + 1e-12 || U.split < 0) splitBad++;
      if (U.producers.some(x => (x.key === 'workers' || x.key === 'laborers') && x.share > 0)) wagesSeen++;
      if (U.net.length) netSeen++;
    }
    const none = tariffWinners(g, g.countries[0], g.countries[0].policy, g.countries[0].policy);
    return { n, bad, sym, seen, none, splitBad, wagesSeen, netSeen, same: serializeGame(g) === before };
  })()`);
  assert(r.n > 0 && r.bad === 0, 'a higher tariff costs every class and shelters home producers: ' + r.bad + ' of ' + r.n);
  assert(r.seen > 0, 'some nation should show the cost by class');
  assert(r.sym === 0, 'a cut mirrors a rise');
  assert(r.splitBad === 0 && r.wagesSeen > 0 && r.netSeen > 0, 'the shelter is split between wages and owners, no more than it is, with a net by class: ' + JSON.stringify([r.splitBad, r.wagesSeen, r.netSeen, r.n]));
  assert(r.none === null && r.same, 'no change shows nothing, and reading changes nothing');
});

test('economic pain lands on specific groups, by cause', () => {
  const r = run(`(() => {
    const g = createGame('pain1', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 24; i++) { tick(g); g.pending.length = 0; }
    // The nation that both buys and sells most abroad, so a falling currency has consumers to hurt and exporters to help.
    const both = x => { const s = tradeShares(x.econ.prices, x.econ); return Math.min(s.im, s.ex); };
    const c = g.countries.filter(x => x.alive && privateOwnersAllowed(x)).sort((a, b) => both(b) - both(a))[0], E = c.econ;
    const base = interestTargets(g, c, c.policy);
    // inflationYoY reads the price level now against a year ago (c.hist.pl, monthly).
    const setInfl = k => { const H = c.hist.pl; H[H.length - 13] = H[H.length - 1] / (1 + k); };
    // High inflation, low rates: savers (owners, middle classes) lose; wages lag.
    setInfl(0.3); E.rate = 0.04; E.realWage = 0.92; E.defaults = 0;
    const hot = economicPain(c), hotT = interestTargets(g, c, c.policy);
    // Deflation with indebted firms: owners lose; savers do not.
    setInfl(-0.1); E.realWage = 1.02; E.credit = yearlyOf(E.gdpRealM || E.gdpM) * 0.3;
    const cold = economicPain(c);
    // A falling currency: consumers lose, exporters gain. Read for the nation that buys most abroad (its
    // consumers) and the one that sells most abroad (its exporters), so the test does not hang on one nation
    // happening to do both in this world.
    const fallOf = x => { x.econ.fxHist = Array(13).fill(1); x.econ.fx = 0.75; if (x !== c) { const H = x.hist.pl; H[H.length - 13] = H[H.length - 1] / 1.02; } else setInfl(0.02); return economicPain(x); };
    const owners = g.countries.filter(x => x.alive && privateOwnersAllowed(x));
    const buyer = owners.slice().sort((a, b) => tradeShares(b.econ.prices, b.econ).im - tradeShares(a.econ.prices, a.econ).im)[0];
    const seller = owners.slice().sort((a, b) => tradeShares(b.econ.prices, b.econ).ex - tradeShares(a.econ.prices, a.econ).ex)[0];
    const fall = fallOf(buyer), fallS = seller === buyer ? fall : fallOf(seller);
    const pure = JSON.stringify(economicPain(c)) === JSON.stringify(economicPain(c));
    return {
      hotBiz: hot.total.business, hotInt: hot.total.intelligentsia, hotWrk: hot.total.workers,
      causes: hot.parts.business.map(x => x.cause).concat(hot.parts.workers.map(x => x.cause)),
      inTarget: Math.abs((hotT.ft.workers - base.ft.workers) - (hot.total.workers - (base.pain ? base.pain.total.workers : 0))) < 1e-9,
      coldBiz: cold.total.business, coldInt: cold.total.intelligentsia, coldCause: cold.parts.business.map(x => x.cause),
      fallWrk: fall.total.workers, fallBiz: fallS.parts.business.filter(x => x.cause === 'currency').reduce((s, x) => s + x.v, 0),
      capped: Object.values(hot.parts).every(P => P.every(x => Math.abs(x.v) <= PAIN.CAP)), pure,
    };
  })()`);
  assert(r.hotBiz < -2 && r.hotInt < -2, 'high inflation should hurt savers: ' + r.hotBiz + ' ' + r.hotInt);
  assert(r.hotWrk < -2 && r.causes.includes('wages') && r.causes.includes('savings') && r.causes.includes('debtRelief'), 'causes named: ' + r.causes + ' ' + r.hotWrk);
  assert(r.inTarget, 'interestTargets should carry the pain into the loyalty target');
  assert(r.coldBiz < -2 && r.coldInt === 0 && r.coldCause.includes('deflation'), 'deflation should hurt indebted owners only: ' + r.coldBiz + ' ' + r.coldInt);
  assert(r.fallWrk < -0.5 && r.fallBiz > 0, 'a falling currency splits consumers from exporters: ' + r.fallWrk + ' ' + r.fallBiz);
  assert(r.capped && r.pure, 'each cause is capped, and the reading changes nothing');
});

test('a currency swing hurts in proportion to how much the nation trades', () => {
  const r = run(`(() => {
    const g = createGame('pain3', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 24; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries.find(x => x.alive && ownersAllowed(x)), E = c.econ;
    const H = c.hist.pl; H[H.length - 13] = H[H.length - 1] / 1.02;
    E.realWage = 1; E.defaults = 0; E.fxHist = Array(13).fill(1); E.fx = 0.7;
    const cur = P => P.parts.workers.concat(P.parts.business).filter(x => x.cause === 'currency').reduce((s, x) => s + Math.abs(x.v), 0);
    const keepI = Object.assign({}, E.imports), keepE = Object.assign({}, E.exports);
    for (const k of GOOD_KEYS) { E.imports[k] = 0; E.exports[k] = 0; }
    const closed = cur(economicPain(c));
    for (const k of GOOD_KEYS) { E.imports[k] = (E.D[k] || 0) * 0.5; E.exports[k] = (E.S[k] || 0) * 0.3; }
    const open = economicPain(c), openV = cur(open);
    Object.assign(E.imports, keepI); Object.assign(E.exports, keepE);
    return { closed, openV, label: open.parts.workers.map(x => x.label).join(' ') };
  })()`);
  assert(r.closed === 0, 'a nation that trades nothing should not feel its currency: ' + r.closed);
  assert(r.openV > 2 && /we trade a lot/.test(r.label), 'a nation that lives by trade should feel it, and be told why: ' + r.openV + ' ' + r.label);
});

test('economic pain carries into what the interest groups demand of the money', () => {
  const r = run(`(() => {
    const g = createGame('pain2', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 24; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries.find(x => x.alive && ownersAllowed(x)), E = c.econ;
    const setInfl = k => { const H = c.hist.pl; H[H.length - 13] = H[H.length - 1] / (1 + k); };
    E.fxHist = Array(13).fill(E.fx || 1); E.defaults = 0; E.realWage = 1;
    // Printing money while inflation eats savings: the middle classes come to want sound money.
    c.laws.monetary = 'state'; setInfl(0.02); E.rate = 0.03;
    const calmPref = lawPreference(c, 'monetary', 'centralBank', 'intelligentsia');
    setInfl(0.4);
    const hotPref = lawPreference(c, 'monetary', 'centralBank', 'intelligentsia'), hotDem = interestDemand(c, 'intelligentsia');
    // Gold while prices fall and firms are in debt: owners come to want out.
    c.laws.monetary = 'gold'; E.credit = yearlyOf(E.gdpRealM || E.gdpM) * 0.3; setInfl(0.0);
    const goldCalm = lawPreference(c, 'monetary', 'centralBank', 'business');
    setInfl(-0.12);
    const goldCold = lawPreference(c, 'monetary', 'centralBank', 'business');
    const same = lawPreference(c, 'monetary', 'gold', 'business');
    return { calmPref, hotPref, hotDem, goldCalm, goldCold, same };
  })()`);
  assert(r.hotPref > r.calmPref + 3 && r.hotPref > 3, 'inflation should make savers want sound money: ' + r.calmPref + ' -> ' + r.hotPref);
  assert(r.hotDem && r.hotDem.cat === 'monetary', 'the middle classes should demand a monetary reform: ' + JSON.stringify(r.hotDem));
  assert(r.goldCold > r.goldCalm + 3, 'deflation under gold should turn indebted owners against it: ' + r.goldCalm + ' -> ' + r.goldCold);
  assert(r.same === 0, 'no preference for the law already in force');
});

test('empire actions cost no political capital: real costs and a wait per subject', () => {
  const r = run(`(() => {
    const g = createGame('empire-nopc', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0];
    const others = g.countries.filter(x => x.alive && x.id !== 0 && x.overlord == null).slice(0, 3);
    for (const x of others) { for (const s of g.countries) if (s.overlord === x.id) s.overlord = null; makeSubject(g, 0, x.id, 'vassal', 'diplomacy'); x.liberty = 30; }
    const [t, u, v] = others;
    const anyPc = EMPIRE_ACTIONS.filter(a => a.pc).map(a => a.id);
    c.pc = 0; c.treasury = c.gdp;
    const rel0 = relation(g, 0, t.id), lib0 = t.liberty;
    const t1 = performEmpire(g, 'tighten', t.id);
    const tightened = t.subjectType === 'puppet' && t.liberty === lib0 + 15 && relation(g, 0, t.id) < rel0;
    const t2 = performEmpire(g, 'tighten', t.id);
    const t3 = performEmpire(g, 'tighten', u.id);
    const tr0 = c.treasury, ttr0 = t.treasury;
    const i1 = performEmpire(g, 'investSubject', t.id);
    const paid = tr0 - c.treasury, got = t.treasury - ttr0;
    const i2 = performEmpire(g, 'investSubject', t.id);
    const vLib = v.liberty;
    const a1 = performEmpire(g, 'annexSubject', u.id);
    const fear = v.liberty === Math.min(100, vLib + 10);
    const a2 = performEmpire(g, 'annexSubject', v.id);
    const saved = deserializeGame(serializeGame(g));
    const savedWait = (empireActionList(saved, saved.countries[0], saved.countries[t.id]).find(x => x.id === 'tighten') || {}).wait;
    return { anyPc, pc: c.pc, t1: t1.ok, tightened, t2: t2.ok, t2msg: t2.msg, t3: t3.ok, i1: i1.ok, paid, got, i2: i2.ok, a1: a1.ok, uGone: u.alive === false || u.overlord == null, fear, a2: a2.ok, a2msg: a2.msg, savedWait };
  })()`);
  assert(r.anyPc.length === 0, 'no empire action costs political capital: ' + r.anyPc.join(', '));
  assert(r.t1 && r.tightened, 'tightening works with no capital, raises independence desire and sours relations: ' + JSON.stringify(r));
  assert(!r.t2 && /Available in/.test(r.t2msg), 'tightening the same subject again must wait: ' + r.t2msg);
  assert(r.t3, 'the wait is per subject: another subject can be tightened');
  assert(r.i1 && r.paid > 0 && Math.abs(r.paid - r.got) < 1e-9 && !r.i2, 'investing costs real money, reaches the subject, and waits: ' + JSON.stringify(r));
  assert(r.a1 && r.uGone && r.fear, 'annexing a subject makes the others fear they are next: ' + JSON.stringify(r));
  assert(!r.a2 && /Available in/.test(r.a2msg), 'annexing outright waits for every subject, not per subject: ' + r.a2msg);
  assert(r.savedWait > 0, 'empire cooldowns survive save and load');
  assert(r.pc === 0, 'no political capital was spent');
});

test('AI overlords run their subjects by the player\'s rules: aid for the restless, a tighter grip on the docile, integration paid for', () => {
  const r = run(`(() => {
    const g = createGame('ai-subjects', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const O = g.countries[1];
    const subs = g.countries.filter(x => x.alive && x.id > 1 && x.overlord == null).slice(0, 2);
    for (const x of subs) { for (const s of g.countries) if (s.overlord === x.id) s.overlord = null; makeSubject(g, 1, x.id, 'vassal', 'diplomacy'); }
    const [A, B] = subs;
    O.treasury = O.gdp;
    // A restless subject: the overlord pays for aid, and the same subject waits a year for more.
    A.liberty = 68;
    const t0 = O.treasury, a0 = A.treasury;
    const c1 = aiSubjectChoice(g, O, A);
    const r1 = performAction(g, O, EMPIRE_ACTIONS, c1, A, { scope: 'empire' });
    const aid = { choice: c1, ok: r1.ok, paid: t0 - O.treasury, got: A.treasury - a0 };
    A.liberty = 78;
    const c2 = aiSubjectChoice(g, O, A);
    // A docile, weak subject under an aggressive overlord gets squeezed (when the dice allow).
    O.gov = 'fascist'; B.liberty = 10; B.army = 1; B.econ && (B.econ.gdpRealM = B.econ.gdpRealM);
    g.rng.chance = () => true;
    const c3 = strength(B) < strength(O) * 0.3 ? aiSubjectChoice(g, O, B) : 'tighten';
    // Integration costs the AI what it costs the player.
    B.subjectSince = g.month - 200; B.liberty = 20; O.treasury = O.gdp;
    const t1 = O.treasury;
    tickSubjects(g);
    const tribute = g.countries.filter(x => x.overlord === 1).reduce((t, x) => t + (x.tributePaid || 0), 0);
    const integ = { started: !!B.integration, paid: t1 + tribute - O.treasury, cost: 0.003 * (O.gdpNom || O.gdp) };
    return { aid, c2, c3, integ };
  })()`);
  assert(r.aid.choice === 'investSubject' && r.aid.ok && r.aid.paid > 0 && Math.abs(r.aid.paid - r.aid.got) < 1e-9, 'a restless subject gets paid aid: ' + JSON.stringify(r.aid));
  assert(r.c2 === 'loosen', 'with aid on its wait, a very restless subject gets a looser leash: ' + r.c2);
  assert(r.c3 === 'tighten', 'a docile, weak subject of an aggressive overlord is squeezed: ' + r.c3);
  assert(r.integ.started && Math.abs(r.integ.paid - r.integ.cost) < 1e-9 * (1 + r.integ.cost), 'an AI overlord pays to integrate: ' + JSON.stringify(r.integ));
});

test('federal, separatist and bloc actions cost no political capital: real costs and waits', () => {
  const r = run(`(() => {
    const g = createGame('fed-nopc', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0];
    const tables = { designation: DESIGNATIONS, separatism: SEPARATISM_ACTIONS, federal: FEDERAL_ACTIONS, bloc: BLOC_ACTIONS };
    const anyPc = [];
    for (const k in tables) for (const a of actionEntries(tables[k])) if (a.pc) anyPc.push(k + ':' + a.id);
    c.pc = 0; c.treasury = c.gdp;
    const provs = provincesOf(g, 0);
    const p0 = provs[0], p1 = provs[1];
    const tr0 = c.treasury;
    const s1 = setDesignation(g, p0.id, 'sez');
    const sezPaid = tr0 - c.treasury;
    setDesignation(g, p0.id, null);
    const s2 = setDesignation(g, p0.id, 'sez');
    const s3 = setDesignation(g, p1.id, 'sez');
    // A separatist movement in one of our provinces.
    const key = 'test';
    c.separatists = c.separatists || {};
    c.separatists[key] = { support: 40, radicalism: 50 };
    const region = { key, provs: [p1], core: null };
    const sup1 = performAction(g, c, SEPARATISM_ACTIONS, 'suppress', region, { scope: 'separatism' });
    const sup2 = performAction(g, c, SEPARATISM_ACTIONS, 'suppress', region, { scope: 'separatism' });
    // Federalizing and centralizing share one wait.
    c.provinceCount = Math.max(c.provinceCount, 6);
    const f1 = federalAction(g, 'federalize');
    const f2 = federalAction(g, 'centralize');
    // Blocs: expelling waits per bloc.
    const b = { id: 9001, type: 'freeTrade', name: 'Test Zone', leader: 0, members: [0, 1, 2, 3], founded: g.month };
    g.blocs = g.blocs || []; g.blocs.push(b);
    const e1 = playerExpel(g, b.id, 1);
    const e2 = playerExpel(g, b.id, 2);
    return { anyPc, pc: c.pc, s1: s1.ok, sezPaid, s2: s2.ok, s2msg: s2.msg, s3: s3.ok, sup1: sup1.ok, sup2: sup2.ok, f1: f1.ok, f2: f2.ok, f2msg: f2.msg, e1: e1.ok, e2: e2.ok, e2msg: e2.msg };
  })()`);
  assert(r.anyPc.length === 0, 'no federal, separatist or bloc action costs political capital: ' + r.anyPc.join(', '));
  assert(r.s1 && r.sezPaid > 0, 'a special economic zone costs real money: ' + JSON.stringify(r));
  assert(!r.s2 && /Available in/.test(r.s2msg) && r.s3, 'the same province waits before it is made a zone again, another province does not: ' + JSON.stringify(r));
  assert(r.sup1 && !r.sup2, 'suppressing a region waits: ' + JSON.stringify(r));
  assert(r.f1 && !r.f2 && /Available in/.test(r.f2msg), 'centralizing right after federalizing must wait: ' + JSON.stringify(r));
  assert(r.e1 && !r.e2 && /Available in/.test(r.e2msg), 'expelling waits per bloc: ' + JSON.stringify(r));
  assert(r.pc === 0, 'no political capital was spent');
});

test('AI governments answer their separatists by the player\'s rules: autonomy from free governments, arrests from closed ones', () => {
  const r = run(`(() => {
    const g = createGame('ai-separatists', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[1];
    const p = provincesOf(g, 1).find(x => x.id !== c.capital);
    p.core = 7; p.designation = null;
    const r0 = separatistRegions(g, c).find(x => x.provs.includes(p));
    c.separatists = { [r0.key]: { support: 50, radicalism: 70 } };
    const s = c.separatists[r0.key];
    c.gov = 'democracy'; c.ideo.auth = -0.3;
    const free = aiSeparatistChoice(g, c, r0, s);
    c.gov = 'junta';
    const closed = aiSeparatistChoice(g, c, r0, s);
    const calm = aiSeparatistChoice(g, c, r0, { support: 10, radicalism: 20 });
    // Acting pays the player's price and waits as the player waits.
    c.treasury = c.gdp; const t0 = c.treasury;
    const a1 = performAction(g, c, SEPARATISM_ACTIONS, closed, r0, { scope: 'separatism' });
    const paid = t0 - c.treasury;
    const again = aiSeparatistChoice(g, c, r0, s);
    return { free, closed, calm, ok: a1.ok, paid, again };
  })()`);
  assert(r.free === 'autonomy', 'a free, liberal government grants autonomy: ' + r.free);
  assert(r.closed === 'suppress', 'a closed government arrests the leaders: ' + r.closed);
  assert(r.calm === null, 'a calm movement is left alone');
  assert(r.ok && r.paid > 0 && r.again === null, 'the AI pays the police and then waits: ' + JSON.stringify(r));
});

test('AI governments put quiet conquered land under colonial rule by the player\'s rules', () => {
  const r = run(`(() => {
    const g = createGame('ai-colonial', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[1], p = provincesOf(g, 1).find(x => x.id !== c.capital);
    p.core = 7; p.designation = null; p.occ = null; c.separatists = {};
    g.rng.chance = () => true;
    c.gov = 'democracy'; c.ideo.auth = -0.3; aiDesignations(g, c);
    const free = p.designation;
    c.gov = 'junta'; aiDesignations(g, c);
    const closed = p.designation;
    p.designation = null; aiDesignations(g, c);
    const waited = p.designation;
    return { free, closed, waited };
  })()`);
  assert(r.free == null, 'a free, liberal government leaves conquered land alone: ' + r.free);
  assert(r.closed === 'colonial', 'a closed government runs quiet conquered land as a colony: ' + r.closed);
  assert(r.waited == null, 'the same province waits before it is designated again');
});

test('movement responses cost no political capital: the demand, the police, a salary, and a wait', () => {
  const r = run(`(() => {
    const g = createGame('move-nopc', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0];
    ensureMovements(c);
    const anyPc = actionEntries(MOVEMENT_ACTIONS).filter(a => a.pc).map(a => a.id);
    c.pc = 0; c.treasury = c.gdp;
    const keys = Object.keys(c.movements);
    const k = keys[0], k2 = keys[1];
    c.movements[k].support = 20; c.movements[k].radicalism = 40;
    c.movements[k2].support = 20; c.movements[k2].radicalism = 40;
    c.policy.police = Math.max(c.policy.police, 2);
    // The police are sent for months (crackdown.js), paid as they work; once they are done, the wait is per movement.
    const s1 = movementAction(g, k, 'suppress');
    const tr0 = c.treasury; tickCrackdownOp(g, c);
    const police = tr0 - c.treasury;
    const busy = movementAction(g, k2, 'suppress');
    while (c.crackdown) tickCrackdownOp(g, c);
    const s2 = movementAction(g, k, 'suppress');
    const blockUi = movementActionBlock(c, k, 'suppress', g);
    const s3 = movementAction(g, k2, 'suppress');
    // A co-opted leader draws a council salary; a refusal costs nothing but the wait.
    let coopt = null;
    for (const kk of keys) {
      const m = c.movements[kk];
      if (!m.leader) continue;
      const t0 = c.treasury;
      const res = movementAction(g, kk, 'coopt');
      const again = movementAction(g, kk, 'coopt');
      coopt = { ok: res.ok, paid: t0 - c.treasury, again: again.ok };
      break;
    }
    return { anyPc, pc: c.pc, s1: s1.ok, police, busy: busy.ok, s2: s2.ok, s2msg: s2.msg, s3: s3.ok, blockUi, coopt };
  })()`);
  assert(r.anyPc.length === 0, 'no movement response costs political capital: ' + r.anyPc.join(', '));
  assert(r.s1 && r.police > 0 && !r.busy, 'suppressing pays the police, who cannot be in two places: ' + JSON.stringify(r));
  assert(!r.s2 && /Available in/.test(r.s2msg) && r.s3, 'the wait is per movement: ' + JSON.stringify(r));
  assert(/Available in/.test(r.blockUi || ''), 'the dialog shows the wait: ' + r.blockUi);
  if (r.coopt) {
    assert(r.coopt.ok ? r.coopt.paid > 0 : r.coopt.paid === 0, 'a council salary is paid only when the leader accepts: ' + JSON.stringify(r.coopt));
    assert(!r.coopt.again, 'co-opting waits: ' + JSON.stringify(r.coopt));
  }
  assert(r.pc === 0, 'no political capital was spent');
});

test('no action costs political capital: unification, the bank rescue, the constitution and AI insurgency pay real costs', () => {
  const r = run(`(() => {
    const anyPc = [];
    for (const s in ACTION_REGISTRY) for (const a of actionEntries(ACTION_REGISTRY[s])) if (a.pc) anyPc.push(s + ':' + a.id);
    const unify = actionEntry(DIPLO_ACTIONS, 'unify');
    const amend = (EVENTS.find(e => e.options && e.options.some(o => o.label === 'Amend the constitution')) || { options: [] }).options.find(o => o.label === 'Amend the constitution');
    // An AI nation funding insurgents pays for the arms and waits 18 months before arming the same enemy again.
    const g = createGame('insurgency-nopc', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const ai = g.countries[1], foe = g.countries[2];
    ai.pc = 0; ai.stability = 80; ai.treasury = ai.gdp;
    for (const o of g.countries) if (o.alive && o.id !== ai.id) setRel(g, ai.id, o.id, o.id === foe.id ? -90 : 50);
    for (const w of g.wars.slice()) w.over = true;
    let paid = 0, funded = 0, guard = 0;
    while (!funded && guard++ < 4000) {
      const t0 = ai.treasury, s0 = foe.stability;
      tickBalance(g);
      if (ai.treasury < t0) { paid = t0 - ai.treasury; funded++; }
    }
    const waits = actionWait(g, ai, actionEntry(DIPLO_ACTIONS, 'rebels'), foe, { scope: 'diplo' });
    return { anyPc, unifyPc: unify && unify.pc, unifyWait: !!(unify && unify.wait), amendCond: amend && !!amend.cond, amendPc: amend && amend.fx && amend.fx.pc, funded, paid, waits, aiPc: ai.pc };
  })()`);
  assert(r.anyPc.length === 0, 'no action in any table costs political capital: ' + r.anyPc.join(', '));
  assert(!r.unifyPc && r.unifyWait, 'proposing unification waits instead of costing capital');
  assert(r.amendCond === false && !r.amendPc, 'amending the constitution needs and costs no political capital: ' + JSON.stringify(r));
  assert(r.funded, 'an AI nation that hates a neighbour funds insurgents within a few hundred months: ' + JSON.stringify(r));
  assert(r.paid > 0 && r.waits > 0 && r.aiPc === 0, 'AI insurgency pays for the arms and waits per target: ' + JSON.stringify(r));
});

test('no event option gives or takes political capital', () => {
  const r = run(`(() => {
    const out = [];
    for (const e of EVENTS) for (const o of (e.options || [])) if (o.fx && o.fx.pc) out.push(e.id + ': ' + o.label);
    return out;
  })()`);
  assert(r.length === 0, 'event options still using political capital: ' + r.join('; '));
});

test('the statecraft technologies act through bills and the press, not political capital', () => {
  const r = run(`(() => {
    const g = createGame('statecraft', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const pcLeft = TECH_KEYS.filter(k => TECHS[k].pc).length;
    const step = done => {
      const h = deserializeGame(serializeGame(g)), c = h.countries[0];
      c.research.done = c.research.done.filter(k => k !== 'civilService').concat(done ? ['civilService'] : []);
      const L = LAW_KEYS.map(k => [k, Object.keys(LAW_CATS[k].opts).find(o => o !== c.laws[k])]).find(x => x[1]);
      c.reform = { cat: L[0], opt: L[1], progress: 0, months: 0 };
      tickPolitics(h, c);
      return c.reform ? c.reform.progress : 100;
    };
    const slow = step(false), fast = step(true);
    return { pcLeft, slow, fast, press: TECHS.publicRelations.press };
  })()`);
  assert(r.pcLeft === 0, 'no technology gives political capital');
  assert(r.fast > r.slow * 1.15 || r.fast >= 100, 'a reformed civil service moves bills faster: ' + JSON.stringify(r));
  assert(r.press > 0, 'public relations warms the papers');
});

test('one action system: all tables share definition, checks, country-stored cooldowns and AI weights', () => {
  const r = run(`(() => {
    const g = createGame('act-sys-1', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0];
    const scopes = ['dom', 'diplo', 'empire', 'figure', 'move', 'separatism', 'federal', 'designation', 'char', 'press', 'ig', 'coalition', 'bloc'];
    const missingScopes = scopes.filter(s => !ACTION_REGISTRY[s]);
    const badEntries = [];
    for (const s of scopes) {
      for (const a of actionEntries(ACTION_REGISTRY[s])) {
        if (!a.id || !a.scope || !a.name || typeof a.run !== 'function') badEntries.push(s + ':' + a.id);
      }
    }
    // Domestic cooldown uses bare key on c.acted; character cooldown is per-target on c.acted and survives save/load.
    c.pc = 100;
    const dom1 = performDomestic(g, 'propaganda');
    const domBareKey = c.acted && c.acted.propaganda === g.month;
    const dom2 = performDomestic(g, 'propaganda');
    const g0 = c.generals[0], g1 = c.generals[1];
    const h0 = characterAction(g, 'honor', g0.id);
    const h0Again = characterAction(g, 'honor', g0.id);
    const h1 = characterAction(g, 'honor', g1.id);
    const charKey = 'char:honor:' + g0.id;
    const onCountry = c.acted && c.acted[charKey] === g.month;
    const saved = deserializeGame(serializeGame(g));
    const savedWait = charActionWait(saved, saved.countries[0].generals.find(x => x.id === g0.id), 'honor');
    // Legacy save fallback (ch.acted) still works when c.acted has no entry.
    delete c.acted[charKey];
    g0.acted = { honor: g.month };
    const legacyWait = charActionWait(g, g0, 'honor');
    // Dynamic wait stores fixed until month and aiActionWeight respects availability.
    const dynTable = { ping: { id: 'ping', scope: 'test', name: 'Ping', wait: () => 5, ai: () => 2.5, run: () => 'ok' } };
    const wBefore = aiActionWeight(g, c, dynTable.ping);
    const p1 = performAction(g, c, dynTable, 'ping');
    const wAfter = aiActionWeight(g, c, dynTable.ping);
    const storedUntil = c.acted['test:ping'] && c.acted['test:ping'].until === g.month + 5;
    return { missingScopes, badEntries, dom1: dom1.ok, dom2: dom2.ok, domBareKey, h0: h0.ok, h0Again: h0Again.ok, h1: h1.ok, onCountry, savedWait, legacyWait, wBefore, p1: p1.ok, wAfter, storedUntil };
  })()`);
  assert(r.missingScopes.length === 0, 'all action scopes registered: missing ' + r.missingScopes.join(', '));
  assert(r.badEntries.length === 0, 'every action has id, scope, name and run: ' + r.badEntries.join(', '));
  assert(r.dom1 && !r.dom2 && r.domBareKey, 'domestic cooldown enforces wait via c.acted bare key: ' + JSON.stringify(r));
  assert(r.h0 && !r.h0Again && r.h1 && r.onCountry, 'per-target cooldown stored on country isolates targets: ' + JSON.stringify(r));
  assert(r.savedWait === 12, 'country-stored cooldown survives save/load: ' + r.savedWait);
  assert(r.legacyWait === 12, 'legacy ch.acted cooldown fallback works: ' + r.legacyWait);
  assert(r.wBefore === 2.5 && r.p1 && r.wAfter === 0 && r.storedUntil, 'dynamic wait and aiActionWeight work: ' + JSON.stringify(r));
});

test('retiring political capital (step 1): diplomacy and war cost real resources and mandate-scaled cooldowns', () => {
  const r = run(`(() => {
    const g = createGame('retire-s1', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0];
    c.pc = 0; c.treasury = (c.gdpNom || c.gdp) * 0.5;
    const diploNoPc = DIPLO_ACTIONS.filter(a => a.id !== 'unify').every(a => !a.pc);
    const others = g.countries.filter(x => x.alive && x.id !== c.id && !atWarWith(g, c.id, x.id));
    const a = others[0], b = others[1];
    // Improve relations: works at 0 PC, costs money, per-partner cooldown isolates targets.
    const t0 = c.treasury;
    const imp1 = performDiplo(g, 'improve', a.id);
    const impCost = t0 - c.treasury;
    const impAgain = performDiplo(g, 'improve', a.id);
    const impOther = performDiplo(g, 'improve', b.id);
    // Denounce: works at 0 PC, burns relations, per-partner cooldown.
    const den1 = performDiplo(g, 'denounce', a.id);
    const denAgain = performDiplo(g, 'denounce', a.id);
    // Mandate scales cooldown length: strong mandate < weak mandate.
    c.mandateWin = g.month; c.legitimacy = 90; c.monthsInRegime = 6;
    const strongW = mandateWait(g, c, 12);
    c.mandateWin = -999; c.legitimacy = 20; c.monthsInRegime = 120;
    const weakW = mandateWait(g, c, 12);
    // Post-war cooldown blocks immediate new war of aggression after a war ends.
    const nbs = getNeighbors(g, c.id).filter(id => g.countries[id].alive && !c.allies.includes(id));
    const w = declareWar(g, c.id, nbs[0]);
    endWar(g, w, 'peace');
    const warCooldown = actionWait(g, c, actionEntry(DIPLO_ACTIONS, 'war'), null, { scope: 'diplo' });
    const blockedWar = nbs[1] != null ? performDiplo(g, 'war', nbs[1]).ok : null;
    return { diploNoPc, pc: c.pc, imp1: imp1.ok, impCost, impAgain: impAgain.ok, impOther: impOther.ok, den1: den1.ok, denAgain: denAgain.ok, strongW, weakW, warCooldown, blockedWar };
  })()`);
  assert(r.diploNoPc && r.pc === 0, 'all diplomacy and war actions in sim.js cost 0 PC: ' + JSON.stringify(r));
  assert(r.imp1 && r.impCost > 0 && !r.impAgain && r.impOther, 'improve relations costs money and enforces per-partner cooldown: ' + JSON.stringify(r));
  assert(r.den1 && !r.denAgain, 'denounce works at 0 PC and enforces per-partner cooldown: ' + JSON.stringify(r));
  assert(r.strongW < r.weakW, 'mandate scales action cooldowns: strong=' + r.strongW + ' weak=' + r.weakW);
  assert(r.warCooldown > 0 && (r.blockedWar === null || !r.blockedWar), 'ending a war applies a post-war cooldown: ' + JSON.stringify(r));
});

test('post-budget diplomacy actions and monthly debtSync keep state debt synchronized with holders', () => {
  const r = run(`(() => {
    const g = createGame('debt1', { size: 'small', countries: 6 });
    for (let i = 0; i < 120; i++) { tick(g); g.pending.length = 0; }
    const mismAfterRun = g.countries.filter(x => x.alive && x.debt && Math.abs(debtTotal(x.debt) - Math.max(0, -x.treasury)) > 1e-6 * (1 + Math.abs(x.treasury))).length;
    const c = g.countries.find(x => x.alive && ownersAllowed(x));
    setPlayer(g, c.id);
    c.treasury = -(c.gdpNom || c.gdp) * 0.05;
    reconcileDebtHolders(g, c);
    const t = g.countries.find(x => x.alive && x.id !== c.id && !atWarWith(g, c.id, x.id));
    c.acted = {};
    const imp = performDiplo(g, 'improve', t.id);
    const diffAfterAction = Math.abs(debtTotal(c.debt) - Math.max(0, -c.treasury));
    return { mismAfterRun, impOk: imp.ok, diffAfterAction };
  })()`);
  assert(r.mismAfterRun === 0, 'monthly debtSync keeps all nations debt synchronized: ' + r.mismAfterRun);
  assert(r.impOk && r.diffAfterAction < 1e-6, 'mid-month performDiplo keeps debt holders synchronized: ' + JSON.stringify(r));
});

test('negative corporate income keeps pop wealth non-negative, demand >= 0, and prices finite (Issue #127)', () => {
  const r = run(`(() => {
    const clampedInverted = clamp(10, 0, -5);
    const g = createGame('neg-wealth-1', { size: 'small', countries: 6 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries.find(x => x.alive);
    const p = provincesOf(g, c.id).find(pr => pr.pops && pr.pops.capitalists >= 1);
    const pIdx = g.world.provinces.indexOf(p);
    // Force heavy corporate losses in every building of province p and zero capitalist wealth
    if (p) {
      p.wealth.capitalists = 0;
      p.inc.capitalists = -20;
    }
    tick(g); g.pending.length = 0;
    const wAfter = p ? p.wealth.capitalists : null;
    const negD = GOOD_KEYS.filter(k => !(c.econ.D[k] >= 0));
    const badP = GOOD_KEYS.filter(k => !(c.econ.prices[k] > 0 && Number.isFinite(c.econ.prices[k])));
    // Also verify clamp never returns < lower bound even with inverted upper bound
    return { clampedInverted, wAfter, negD, badP, popOk: Number.isFinite(c.pop), stabOk: Number.isFinite(c.stability), pIdx };
  })()`);
  assert(r.clampedInverted === 0, 'clamp with inverted upper bound must respect lower bound 0: ' + r.clampedInverted);
  assert(r.wAfter != null && r.wAfter >= 0 && Number.isFinite(r.wAfter), 'capitalist wealth must stay >= 0 after negative income: ' + r.wAfter);
  assert(r.negD.length === 0 && r.badP.length === 0 && r.popOk && r.stabOk, 'negative income must not create negative demand or NaN prices: ' + JSON.stringify(r));
});

test('mid-tick country elimination and split/reborn nation creation preserve trade conservation and reserves finiteness', () => {
  const r = run(`(() => {
    const g = createGame('inv-4', { size: 'small', countries: 12 }); setPlayer(g, 0);
    for (let m = 0; m < 28; m++) { tick(g); g.pending.length = 0; }
    const alive = g.countries.filter(c => c.alive);
    const maxDiff = GOOD_KEYS.reduce((mx, k) => {
      const ex = alive.reduce((s, c) => s + (c.econ.exports[k] || 0), 0);
      const im = alive.reduce((s, c) => s + (c.econ.imports[k] || 0), 0);
      return Math.max(mx, Math.abs(ex - im));
    }, 0);
    const both = [];
    for (const c of alive) for (const k of GOOD_KEYS) if ((c.econ.exports[k] || 0) - (c.econ.blocEx[k] || 0) > 1e-9 && (c.econ.imports[k] || 0) - (c.econ.blocIm[k] || 0) > 1e-9) both.push(c.name + ':' + k);
    const tbSum = alive.reduce((s, c) => s + (c.econ.tradeBalance || 0), 0);
    // Also check releaseNation and split nation init reserves/money/fx immediately
    const c1 = alive[0];
    const dead = g.countries.find(c => !c.alive);
    let revOk = true;
    if (dead && provincesOf(g, c1.id).length > 2) {
      const pr = provincesOf(g, c1.id).find(p => p.id !== c1.capital);
      if (pr) {
        pr.core = dead.id;
        const rr = releaseNation(g, c1.id, dead.id, {});
        if (rr.ok && dead.alive) revOk = Number.isFinite(dead.econ.reserves) && Number.isFinite(dead.econ.fx) && Number.isFinite(dead.econ.money) && Number.isFinite(dead.econ.bankCap);
      }
    }
    return { maxDiff, both, tbSum, revOk };
  })()`);
  assert(r.maxDiff < 1e-6, 'alive exports and imports conserve after annexation: diff=' + r.maxDiff);
  assert(r.both.length === 0, 'no living nation exports and imports the same good on world market: ' + r.both.join(', '));
  assert(Math.abs(r.tbSum) < 1e-6, 'trade balances sum to zero: sum=' + r.tbSum);
  assert(r.revOk, 'released/reborn nation initializes finite reserves, fx, money, and bankCap immediately');
});

test('events: termLimit flags outgoing leader and ruralExodus/merchantFleetBoom guard resource slots', () => {
  const r = run(`(() => {
    const g = createGame('ev-guards-1', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0];
    if (GOVS[c.gov].elections !== 'free') changeGovernment(g, c, 'democracy', 'reform', { keepLeader: false });
    c.leader.role = 'leader';
    c.leader.since = g.month - 100;
    const oldId = c.leader.id;
    const tl = eventById('termLimit');
    const tlCond = tl.cond(g, c);
    resolveEvent(g, { id: 'termLimit', ctx: {} }, 0);
    const newId = c.leader.id;
    const oldFlag = !!getFlag(g, 'term:' + oldId);
    const newFlag = !!getFlag(g, 'term:' + newId);

    // Exhaust arable and fish slots on all provinces of c
    const provs = provincesOf(g, c.id);
    for (const p of provs) {
      if (p.res) {
        if (p.res.arable) {
          const curF = p.buildings.filter(b => BUILDINGS[b.t].res === 'arable').reduce((s, b) => s + b.level, 0);
          if (p.res.arable > curF) addBuilding(p, 'farm', p.res.arable - curF);
        }
        if (p.res.fish) {
          const curFi = p.buildings.filter(b => BUILDINGS[b.t].res === 'fish').reduce((s, b) => s + b.level, 0);
          if (p.res.fish > curFi) addBuilding(p, 'fishery', p.res.fish - curFi);
        }
      }
    }
    const re = eventById('ruralExodus');
    const mf = eventById('merchantFleetBoom');
    const farmCondNoArable = re.options[0].cond(g, c);
    const fishCondNoFish = mf.options[0].cond(g, c);

    // Give one province free arable and one coastal province free fish, then verify placement
    const pArable = provs[0];
    pArable.res = Object.assign({}, pArable.res || {}, { arable: (pArable.res && pArable.res.arable || 0) + 2 });
    const farmsBefore = provs.reduce((s, p) => s + p.buildings.filter(b => b.t === 'farm').reduce((a, b) => a + b.level, 0), 0);
    const farmCondWithArable = re.options[0].cond(g, c);
    resolveEvent(g, { id: 'ruralExodus', ctx: {} }, 0);
    const farmsAfter = provs.reduce((s, p) => s + p.buildings.filter(b => b.t === 'farm').reduce((a, b) => a + b.level, 0), 0);
    const farmPlacedOnArable = pArable.buildings.filter(b => b.t === 'farm').reduce((a, b) => a + b.level, 0);

    let fishOk = true;
    const pCoast = provs.find(p => p.coastal) || provs[0];
    pCoast.coastal = true;
    pCoast.res = Object.assign({}, pCoast.res || {}, { fish: (pCoast.res && pCoast.res.fish || 0) + 2 });
    const fishCondWithFish = mf.options[0].cond(g, c);
    const fishBefore = provs.reduce((s, p) => s + p.buildings.filter(b => b.t === 'fishery').reduce((a, b) => a + b.level, 0), 0);
    resolveEvent(g, { id: 'merchantFleetBoom', ctx: {} }, 0);
    const fishAfter = provs.reduce((s, p) => s + p.buildings.filter(b => b.t === 'fishery').reduce((a, b) => a + b.level, 0), 0);
    fishOk = fishCondWithFish && fishAfter === fishBefore + 1;

    return { tlCond, newIdDiff: newId !== oldId, oldFlag, newFlag, farmCondNoArable, fishCondNoFish, farmCondWithArable, farmsAdded: farmsAfter - farmsBefore, farmPlacedOnArable, fishOk };
  })()`);
  assert(r.tlCond && r.newIdDiff && r.oldFlag && !r.newFlag, 'termLimit must flag outgoing leader only: ' + JSON.stringify(r));
  assert(!r.farmCondNoArable && !r.fishCondNoFish, 'farm/fishery event options must be gated when no resource slots remain: ' + JSON.stringify(r));
  assert(r.farmCondWithArable && r.farmsAdded === 1 && r.fishOk, 'farm/fishery event options build when slots are available: ' + JSON.stringify(r));
});

test('save/load preserves RNG stream and drops no non-transient simulation keys across countries or provinces', () => {
  const fs = require('fs'), path = require('path'), vm = require('vm');
  const { ctx, run: runLocal } = loadGame();
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'saves.js'), 'utf8'), ctx, { filename: 'js/saves.js' });
  const r = runLocal(`(() => {
    const g = createGame('saveload-full-1', { size: 'small', countries: 10 }); setPlayer(g, 0);
    for (let m = 0; m < 48; m++) { tick(g); g.pending.length = 0; }
    stepGame(g);
    setFlag(g, 'term:test99');
    const serialized = serializeGame(g);
    const vOk = Saves.validateSaveText(serialized);
    const vCorrupt = Saves.validateSaveText(serialized.slice(0, 80));
    const vBadVer = Saves.validateSaveText(serialized.replace('"v":' + SAVE_VERSION, '"v":999'));
    const h = deserializeGame(serialized);
    const dropped = [];
    for (const k of Object.keys(g)) if (!k.startsWith('_') && g[k] !== undefined && h[k] === undefined) dropped.push('g.' + k);
    for (let i = 0; i < g.countries.length; i++) {
      const a = g.countries[i], b = h.countries[i];
      if (!a.alive) continue;
      for (const k of Object.keys(a)) if (!k.startsWith('_') && k !== 'history' && a[k] !== undefined && b[k] === undefined) dropped.push('c.' + k);
      for (const k of Object.keys(a.econ || {})) if (!k.startsWith('_') && a.econ[k] !== undefined && b.econ[k] === undefined) dropped.push('c.econ.' + k);
    }
    for (let i = 0; i < g.world.provinces.length; i++) {
      const a = g.world.provinces[i], b = h.world.provinces[i];
      for (const k of Object.keys(a)) if (!k.startsWith('_') && !['jobs','fill','subsist','plan','gross','fb','rentIn'].includes(k) && a[k] !== undefined && b[k] === undefined) dropped.push('p.' + k);
    }
    const rngSame = g.rng.getState() === h.rng.getState() && g.rng() === h.rng();
    return { vOk: vOk.ok, vCorrupt: vCorrupt.ok, vBadVer: vBadVer.ok, uniqDropped: [...new Set(dropped)], rngSame, flagOk: !!getFlag(h, 'term:test99'), weekSame: g.week === h.week };
  })()`);
  assert(r.vOk && !r.vCorrupt && !r.vBadVer, 'save validator must accept valid save and reject corrupt/bad-version saves: ' + JSON.stringify(r));
  assert(r.uniqDropped.length === 0, 'save/load dropped non-transient keys: ' + r.uniqDropped.join(', '));
  assert(r.rngSame && r.flagOk && r.weekSame, 'save/load must preserve RNG stream, flags, and mid-month week: ' + JSON.stringify(r));
});

test('demand planning clamps IEEE-754 subtraction underflow so fe >= 0 and econ.D >= 0', () => {
  const r = run(`(() => {
    const g = createGame('demand-underflow', { size: 'small', countries: 6 }); setPlayer(g, 0);
    tickProduction(g, false);
    const c = g.countries[0], E = c.econ, p = provincesOf(g, c.id)[0];
    const Cb = E.cost.basic;
    // Scan slight sub-Cb incomes to exercise IEEE-754 rounding where (B / Cb) * Cb > B
    let minFe = Infinity;
    for (let k = 1; k <= 50; k++) {
      p.pops.laborers = 10000;
      p.inc.laborers = Cb - k * 1e-14;
      p.wealth.laborers = 0;
      tickProduction(g, false);
      if (p.plan.laborers && p.plan.laborers.fe < minFe) minFe = p.plan.laborers.fe;
    }
    const minD = Math.min(...GOOD_KEYS.map(k => c.econ.D[k]));
    return { minFe, minD };
  })()`);
  assert(r.minFe >= 0, 'fe must stay >= 0 under float underflow: ' + r.minFe);
  assert(r.minD >= 0, 'demand D must stay >= 0 under float underflow: ' + r.minD);
});

test('corporate operating losses produce zero taxBase rather than negative government tax revenue', () => {
  const r = run(`(() => {
    const g = createGame('neg-tax-1', { size: 'small', countries: 6 }); setPlayer(g, 0);
    for (let m = 0; m < 6; m++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0], E = c.econ;
    // Force heavy corporate losses across every capitalist/landowner building in c
    for (const p of provincesOf(g, c.id)) {
      for (const b of p.buildings) {
        const def = BUILDINGS[b.t];
        b.outQ = {};
        for (const k in def.out) b.outQ[k] = 0;
        b.wb = 5000;
        b.level = 10; b.active = 1; b.staff = 1;
        b.inQ = {};
        for (const k in def.in) b.inQ[k] = 100;
        b.inF = 1;
      }
    }
    tickAccounts(g, false);
    c.budget = projectBudget(c);
    return { taxBase: E.taxBase, taxes: c.budget.taxes };
  })()`);
  assert(r.taxBase >= 0, 'taxBase must stay >= 0 under corporate losses: ' + r.taxBase);
  assert(r.taxes >= 0, 'government income tax revenue must stay >= 0 under corporate losses: ' + r.taxes);
});

test('forced sovereignDefault triggers on bonded debt above 1.5x GDP without looping on arrears', () => {
  const r = run(`(() => {
    const g = createGame('def-arr-1', { size: 'small', countries: 6 }); setPlayer(g, 0);
    for (let m = 0; m < 6; m++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0];
    // High arrears (3x GDP) with small bonded debt (0.2x GDP) should not force default.
    const G = c.gdpNom || c.gdp;
    c.debt.savers = G * 0.2; c.debt.banks = 0; c.debt.foreign = {}; c.debt.arrears = G * 3.0;
    c.treasury = -(G * 3.2);
    c.debt.defaulted = 0;
    tick(g); g.pending.length = 0;
    const defaultedOnArrears = c.debt.defaulted;
    // Huge bonded debt (3x GDP) MUST force sovereign default.
    c.debt.savers = G * 3.0; c.debt.banks = 0; c.debt.foreign = {}; c.debt.arrears = 0;
    c.treasury = -(G * 3.0);
    c.debt.defaulted = 0;
    tick(g); g.pending.length = 0;
    return { defaultedOnArrears, defaultedOnBonds: c.debt.defaulted };
  })()`);
  assert(!r.defaultedOnArrears, 'unpaid arrears alone must not trigger repeated sovereignDefault: ' + JSON.stringify(r));
  assert(r.defaultedOnBonds === 1, 'excessive bonded debt must trigger sovereignDefault: ' + JSON.stringify(r));
});

test('new government types and regime mechanics: presets, legitimacy, franchise, Five-Year Plans, and openness parity', () => {
  const r = run(`(() => {
    const g = createGame('gov-types-1', { size: 'small', countries: 10 }); setPlayer(g, 0);
    for (let m = 0; m < 6; m++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0];
    // 1. Every government has a preset, status summary, and matching opennessParts/E.tau
    let maxTauDiff = 0;
    const missingPresets = [];
    for (const gov of GOV_ORDER) {
      if (!LAW_PRESETS[gov]) missingPresets.push(gov);
      changeGovernment(g, c, gov, 'reform', { keepLeader: true });
      tickProduction(g, false);
      const op = opennessParts(g, c);
      maxTauDiff = Math.max(maxTauDiff, Math.abs(op.tau - c.econ.tau));
      const sum = regimeStatusSummary(g, c);
      if (!sum || !sum.title) missingPresets.push('summary:' + gov);
    }
    // 2. Technocracy performance legitimacy responds to real growth & inflation, and succession picks top skill minister
    changeGovernment(g, c, 'technocracy', 'reform', { keepLeader: true });
    c.growthAvg = 0.004; c.econ.avgSol = 60; c.econ.pi = 0.001;
    const techGood = regimeLegitimacyParts(g, c).total;
    c.growthAvg = -0.004; c.econ.avgSol = 30; c.econ.pi = 0.03;
    const techBad = regimeLegitimacyParts(g, c).total;
    c.cabinet.finance.skills.admin = 10; c.cabinet.finance.skills.diplo = 10;
    const expectedHeirId = c.cabinet.finance.id;
    leaderDies(g, c);
    const techHeirOk = c.leader.id === expectedHeirId;

    // 3. Franchise weighting: oligarchy tilts voterIdeo right vs councilRepublic left
    changeGovernment(g, c, 'oligarchy', 'reform', { keepLeader: true });
    const oligEcon = voterIdeo(g, c).econ;
    changeGovernment(g, c, 'councilRepublic', 'reform', { keepLeader: true });
    const councilEcon = voterIdeo(g, c).econ;

    // 4. Communist Five-Year Plan sets investment priority and evaluates at deadline
    changeGovernment(g, c, 'communist', 'reform', { keepLeader: true });
    const fypRes = performRegimeAction(g, 'fypHeavy');
    const heavyWeight = regimeInvestWeight(g, c, 'steelMill');
    const farmWeight = regimeInvestWeight(g, c, 'farm');
    c.fyp.target = 1; // guaranteed fulfillment
    g.month = c.fyp.end;
    const legBeforeFyp = c.legitimacy;
    tickRegimes(g, c);
    const fypMet = !!(c.fypResult && c.fypResult.met && c.legitimacy > legBeforeFyp);

    // 5. Junta coup-proofing trades 8% army strength for higher loyalist officer loyalty
    changeGovernment(g, c, 'junta', 'reform', { keepLeader: true });
    c.generals[0].loyalty = 15;
    const strBefore = strength(c);
    const cpRes = performRegimeAction(g, 'coupProof');
    const strAfter = strength(c);

    // 6. Save/load preserves new regime fields cleanly; changing regime clears timed regime flags
    const saved = serializeGame(g);
    const loaded = deserializeGame(saved);
    const savedCoupProof = loaded.countries[0].coupProofMonths;

    // 7. No government retains retired pcGain; non-communist planned economy gets FYP summary & legitimacy; regime change clears autarky/charter flags
    const pcGains = GOV_ORDER.filter(k => GOVS[k].pcGain != null);
    changeGovernment(g, c, 'fascist', 'reform', { keepLeader: true });
    c.flags.autarkyUntil = g.month + 36;
    changeGovernment(g, c, 'democracy', 'reform', { keepLeader: true });
    const flagsCleared = !(c.flags.autarkyUntil > g.month) && c.coupProofMonths === 0;
    c.laws.economy = 'planned';
    startFiveYearPlan(g, c, 'heavy');
    const plannedSumBar = !!(regimeStatusSummary(g, c).bar);
    c.fyp.target = 1;
    g.month = c.fyp.end;
    tickRegimes(g, c);
    const plannedFypLeg = regimeLegitimacyParts(g, c).parts.some(([lbl]) => /Five-Year Plan/.test(lbl));

    return { missingPresets, maxTauDiff, techGood, techBad, techHeirOk, oligEcon, councilEcon, fypOk: fypRes.ok, heavyWeight, farmWeight, fypMet, cpOk: cpRes.ok, strBefore, strAfter, savedCoupProof, pcGains, flagsCleared, plannedSumBar, plannedFypLeg };
  })()`);
  assert(r.missingPresets.length === 0, 'every government must have LAW_PRESETS and regimeStatusSummary: ' + r.missingPresets.join(', '));
  assert(r.maxTauDiff < 1e-9, 'opennessParts must match E.tau across all 11 governments: diff=' + r.maxTauDiff);
  assert(r.techGood > r.techBad + 10, 'technocracy legitimacy must rise on growth/low inflation and fall in slumps: ' + JSON.stringify(r));
  assert(r.techHeirOk, 'technocracy succession must elevate the highest-skill cabinet minister');
  assert(r.oligEcon > r.councilEcon + 0.15, 'oligarchy wealth franchise must tilt electorate right vs councilRepublic workplace franchise: ' + JSON.stringify(r));
  assert(r.fypOk && r.heavyWeight > r.farmWeight && r.fypMet, 'Five-Year Plan must steer state investment and award fulfillment: ' + JSON.stringify(r));
  assert(r.cpOk && r.strAfter < r.strBefore && r.savedCoupProof === 24, 'junta coup-proofing must trade strength for officer loyalty and serialize cleanly: ' + JSON.stringify(r));
  assert(r.pcGains.length === 0, 'no government should define retired pcGain: ' + r.pcGains.join(', '));
  assert(r.flagsCleared, 'changeGovernment must clear autarkyUntil and coupProofMonths');
  assert(r.plannedSumBar && r.plannedFypLeg, 'non-communist planned economies must show FYP progress and receive FYP legitimacy: ' + JSON.stringify(r));
});

test('economic models, ownership transfers, subsidies, stockpiles, and export bans conserve accounts and trade', () => {
  const fs = require('fs'), path = require('path'), vm = require('vm');
  const { ctx, run: runLocal } = loadGame();
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'econvisuals.js'), 'utf8'), ctx, { filename: 'js/econvisuals.js' });
  const r = runLocal(`(() => {
    const g = createGame('econ-models-1', { size: 'small', countries: 10 }); setPlayer(g, 0);
    for (let m = 0; m < 6; m++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0], E = c.econ;
    const econKeys = Object.keys(LAW_CATS.economy.opts);

    // 1. All 7 economic models match ECON_MODELS, opennessParts === E.tau, pies & Sankey conserve, faction breakdown matches
    let maxTauDiff = 0, maxPieDiff = 0, maxCauseDiff = 0, maxMfDiff = 0, maxFacDiff = 0;
    const missingModels = [];
    for (const k of econKeys) {
      if (!ECON_MODELS[k]) missingModels.push(k);
      c.laws.economy = k;
      tick(g); g.pending.length = 0;
      const op = opennessParts(g, c);
      maxTauDiff = Math.max(maxTauDiff, Math.abs(op.tau - E.tau));
      const B = projectBudget(c);
      const expSpend = annualize((B.spend || 0) + (B.interest || 0));
      const p1 = pieSpending(g, c).slices.reduce((a, s) => a + s.value, 0);
      const p2 = pieSpendingByCause(g, c).slices.reduce((a, s) => a + s.value, 0);
      maxPieDiff = Math.max(maxPieDiff, Math.abs(p1 - expSpend));
      maxCauseDiff = Math.max(maxCauseDiff, Math.abs(p2 - expSpend));
      const mf = moneyFlowData(c);
      maxMfDiff = Math.max(maxMfDiff, Math.abs(mf.left.reduce((a, n) => a + n.v, 0) - mf.right.reduce((a, n) => a + n.v, 0)));
      const tgs = interestTargets(g, c).target;
      for (const fk of Object.keys(tgs)) {
        maxFacDiff = Math.max(maxFacDiff, Math.abs(factionLoyaltyParts(g, c, fk).target - tgs[fk]));
      }
    }

    // 2. Ownership semantics across planned, cooperative, and laissez-faire
    c.laws.economy = 'planned';
    const plannedOwners = ownersAllowed(c);
    c.laws.economy = 'cooperative';
    const coopOwners = ownersAllowed(c);
    const coopPrivOwners = privateOwnersAllowed(c);
    for (let m = 0; m < 3; m++) { tick(g); g.pending.length = 0; }
    const coopSavings = E.coopSavings || 0;

    // 3. Nationalize & privatize round-trip (closed-loop money + stateLvl + serialization)
    c.laws.economy = 'interventionist';
    tick(g); g.pending.length = 0;
    const ind0 = nationalIndustry(g, c);
    const targetType = Object.keys(ind0).find(t => ind0[t].levels > ind0[t].stateLevels);
    const st0 = ind0[targetType].stateLevels;
    const tr0 = c.treasury, inv0 = E.investPool;
    const natRes = nationalizeSector(g, c, targetType, false);
    const st1 = nationalIndustry(g, c)[targetType].stateLevels;
    const trAfterNat = c.treasury, invAfterNat = E.investPool;
    // Verify stateLvl survives save/load
    const saved = serializeGame(g);
    const loaded = deserializeGame(saved);
    const stLoaded = nationalIndustry(loaded, loaded.countries[0])[targetType].stateLevels;
    const privRes = privatizeSector(g, c, targetType);
    const st2 = nationalIndustry(g, c)[targetType].stateLevels;
    const trAfterPriv = c.treasury;

    // 4. Sector subsidies + export bans + stockpiles
    const subRes = toggleSectorSubsidy(g, c, 'armsFactory');
    const banRes = toggleExportBan(g, c, 'grain');
    E.statePool = Math.max(E.statePool, 120000);
    toggleStockpile(g, c, 'grain');
    toggleStockpile(g, c, 'steel');
    for (let m = 0; m < 4; m++) { tick(g); g.pending.length = 0; }
    const grainExpUnderBan = E.exports ? (E.exports.grain || 0) : 0;
    const stockG = E.stockpile.grain || 0, stockA = E.stockpile.steel || 0;
    // Check world trade conservation under active export ban
    let worldExp = 0, worldImp = 0;
    for (const n of g.countries) if (n.alive) {
      worldExp += n.econ.exports ? (n.econ.exports.grain || 0) : 0;
      worldImp += n.econ.imports ? (n.econ.imports.grain || 0) : 0;
    }
    // Check faction parity and budget pie conservation with active subsidy + ban
    const tgs2 = interestTargets(g, c).target;
    for (const fk of Object.keys(tgs2)) {
      maxFacDiff = Math.max(maxFacDiff, Math.abs(factionLoyaltyParts(g, c, fk).target - tgs2[fk]));
    }
    const B2 = projectBudget(c);
    const expSpend2 = annualize((B2.spend || 0) + (B2.interest || 0));
    maxPieDiff = Math.max(maxPieDiff, Math.abs(pieSpending(g, c).slices.reduce((a, s) => a + s.value, 0) - expSpend2));
    maxCauseDiff = Math.max(maxCauseDiff, Math.abs(pieSpendingByCause(g, c).slices.reduce((a, s) => a + s.value, 0) - expSpend2));
    const mf2 = moneyFlowData(c);
    maxMfDiff = Math.max(maxMfDiff, Math.abs(mf2.left.reduce((a, n) => a + n.v, 0) - mf2.right.reduce((a, n) => a + n.v, 0)));

    // Release stockpile injects into domestic supply on next tickProduction
    const relRes = releaseStockpile(g, c, 'grain');
    const queuedRelease = E.stockRelease.grain || 0;
    tickProduction(g, false);
    const releaseConsumed = (E.stockRelease.grain || 0) === 0;

    // 5. No law option defines retired pc; switching to laissezFaire clears player subsidies; privatize refuses when investPool is empty
    const lawPc = [];
    for (const lk of LAW_KEYS) for (const ok in LAW_CATS[lk].opts) if (LAW_CATS[lk].opts[ok].fx && LAW_CATS[lk].opts[ok].fx.pc) lawPc.push(lk + ':' + ok);
    c.laws.economy = 'laissezFaire';
    const subClearedImmediate = ownershipSummary(g, c).activeSubs.length === 0;
    tick(g); g.pending.length = 0;
    const subClearedAfterTick = Object.keys(E.subsidies || {}).length === 0;
    c.laws.economy = 'interventionist';
    nationalizeSector(g, c, targetType, false);
    E.investPool = 0;
    const privBroke = privatizeSector(g, c, targetType);

    return {
      econCount: econKeys.length, missingModels,
      maxTauDiff, maxPieDiff, maxCauseDiff, maxMfDiff, maxFacDiff,
      plannedOwners, coopOwners, coopPrivOwners, coopSavings,
      natOk: natRes.ok, privOk: privRes.ok, st0, st1, stLoaded, st2,
      natMovedMoney: trAfterNat < tr0 && invAfterNat > inv0,
      privRaisedMoney: trAfterPriv > trAfterNat,
      subOk: subRes.ok, banOk: banRes.ok,
      grainExpUnderBan, tradeDiff: Math.abs(worldExp - worldImp),
      stockG, stockA, relOk: relRes.ok, queuedRelease, releaseConsumed,
      lawPc, subClearedImmediate, subClearedAfterTick, privBrokeOk: privBroke.ok,
    };
  })()`);
  assert(r.econCount === 7 && r.missingModels.length === 0, 'all 7 economic models must exist in ECON_MODELS: ' + JSON.stringify(r));
  assert(r.maxTauDiff < 1e-9, 'opennessParts must match E.tau across all 7 economic models: ' + r.maxTauDiff);
  assert(r.maxPieDiff < 1e-3 && r.maxCauseDiff < 1e-3, 'pieSpending and pieSpendingByCause must conserve spending with subsidies: ' + JSON.stringify(r));
  assert(r.maxMfDiff < 1e-5, 'moneyFlowData must conserve flow across all economic models and subsidies: ' + r.maxMfDiff);
  assert(r.maxFacDiff < 1e-6, 'factionLoyaltyParts must match interestTargets with subsidies and export bans: ' + r.maxFacDiff);
  assert(!r.plannedOwners && r.coopOwners && !r.coopPrivOwners && r.coopSavings > 0, 'ownership semantics must distinguish planned vs cooperative: ' + JSON.stringify(r));
  assert(r.natOk && r.privOk && r.st1 === r.st0 + 1 && r.stLoaded === r.st1 && r.st2 === r.st0 && r.natMovedMoney && r.privRaisedMoney, 'nationalize/privatize must update stateLvl, preserve across save/load, and transfer treasury/investPool: ' + JSON.stringify(r));
  assert(r.subOk && r.banOk && r.grainExpUnderBan === 0 && r.tradeDiff < 1e-3, 'export ban must zero exports while preserving world trade conservation: ' + JSON.stringify(r));
  assert(r.stockG > 10 && r.stockA > 1 && r.relOk && r.queuedRelease > 0 && r.releaseConsumed, 'stockpiles must accumulate across multiple goods and release into supply: ' + JSON.stringify(r));
  assert(r.lawPc.length === 0, 'no law option should define retired pc: ' + r.lawPc.join(', '));
  assert(r.subClearedImmediate && r.subClearedAfterTick, 'switching to laissez-faire must clear forbidden player subsidies');
  assert(!r.privBrokeOk, 'privatizeSector must refuse when private capital lacks funds (closed-loop)');
});

test('audit fixes: cooperative credit DSR & bond interest, default+bankingCrisis debt sync, bankruptcy stateLvl clamp, REBEL_MAP/TECH_TASTE coverage, stockpile release pause, tariffWinners ownership, and legitimacy _why', () => {
  const r = run(`(() => {
    // 1. Cooperative economy includes coopProfitK in ownerProfit so DSR stays sane (no perpetual false defaults/banking crises)
    const g = createGame('audit-coop-1', { size: 'small', countries: 8 }); setPlayer(g, 0);
    const c = g.countries[0];
    changeGovernment(g, c, 'councilRepublic', 'reform', { keepLeader: true });
    c.laws.economy = 'cooperative';
    let maxDsr = 0, bkMonths = 0;
    for (let m = 0; m < 18; m++) {
      tick(g); g.pending.length = 0;
      if (c.econ.dsr > maxDsr) maxDsr = c.econ.dsr;
      if (c.econ.bankCrisis > 0) bkMonths++;
    }
    const coopProf = ownerProfit(c);
    // Cooperative bond interest returns to coopSavings when private owners are absent
    c.econ.bondIncome = 12345;
    tickAccounts(g, false);
    const coopBondConserved = c.econ.coopSavings >= 12345;

    // 2. defaultOnDebt triggering insured bankingCrisis keeps debtTotal === -treasury immediately
    const g2 = createGame('audit-def-1', { size: 'small', countries: 6 }); setPlayer(g2, 0);
    for (let m = 0; m < 6; m++) { tick(g2); g2.pending.length = 0; }
    const c2 = g2.countries[0], D2 = ensureDebt(c2);
    c2.laws.banking = 'regulated';
    c2.econ.bankCap = c2.econ.credit * 0.045;
    c2.econ.bankCrisis = 0;
    const addDebt = c2.gdpNom * 0.4;
    D2.banks += addDebt; c2.treasury -= addDebt;
    defaultOnDebt(g2, c2);
    const postDefDiff = Math.abs(debtTotal(D2) - Math.max(0, -c2.treasury));
    const postDefCrisis = c2.econ.bankCrisis > 0;

    // 3. bankruptcies clamps b.stateLvl <= b.level
    const p0 = provincesOf(g2, c2.id).find(p => p.buildings.length > 0);
    const b0 = p0.buildings[0];
    b0.level = 1; b0.stateLvl = 1;
    bankruptcies(g2, c2, 1.0);
    let badStateLvl = 0;
    for (const p of provincesOf(g2, c2.id)) for (const b of p.buildings) if ((b.stateLvl || 0) > b.level || b.level < 0) badStateLvl++;

    // 4. REBEL_MAP and TECH_TASTE cover all 11 GOV_ORDER governments
    const missingRebel = GOV_ORDER.filter(k => !REBEL_MAP[k]);
    const missingTaste = GOV_ORDER.filter(k => !TECH_TASTE[k]);

    // 5. releaseStockpile pauses stockBuy so ministries do not immediately re-buy
    c.econ.stockBuy.grain = true;
    c.econ.stockpile.grain = 50;
    releaseStockpile(g, c, 'grain');
    const pausedBuy = c.econ.stockBuy.grain === false;

    // 6. tariffWinners routes cooperative surplus to workforce, partial stateLvl to state, and stays symmetric on cuts
    c.laws.trade = 'tariffs';
    c.policy.tariff = 0.10;
    const twUp = tariffWinners(g, c, { tariff: 0.10 }, { tariff: 0.25 });
    const twDn = tariffWinners(g, c, { tariff: 0.10 }, { tariff: 0.02 });
    const twBoundsOk = !!(twUp && twDn
      && twUp.split > 0 && twUp.split <= twUp.shelter * (1 + 1e-9)
      && twDn.split < 0 && twDn.split >= twDn.shelter * (1 + 1e-9)
      && Math.abs(twUp.split / twUp.dT - twDn.split / twDn.dT) < 1e-4);
    const twHasCoopProd = !!(twUp && twUp.producers.length > 0 && !twUp.producers.some(p => p.key === 'capitalists' || p.key === 'landowners'));
    // Partial stateLvl on a mixed economy shifts that building's non-wage shelter to toState
    const cMix = g.countries.find(x => x.id !== 0 && x.alive && ownersAllowed(x));
    let twStateOk = true;
    if (cMix) {
      cMix.laws.trade = 'tariffs'; cMix.policy.tariff = 0.10;
      const beforeMix = tariffWinners(g, cMix, { tariff: 0.10 }, { tariff: 0.25 });
      for (const p of provincesOf(g, cMix.id)) for (const b of p.buildings) b.stateLvl = b.level;
      const afterMix = tariffWinners(g, cMix, { tariff: 0.10 }, { tariff: 0.25 });
      if (beforeMix && afterMix && beforeMix.shelter > 0) twStateOk = afterMix.toState > beforeMix.toState;
    }

    // 7. Legitimacy _why breakdown is populated and matches target
    const legWhy = c._why && c._why.legitimacy;
    const legWhySum = legWhy ? legWhy.parts.reduce((s, x) => s + x[1], 0) : NaN;
    const legWhyOk = !!(legWhy && Math.abs(legWhySum - legWhy.target) < 1e-6);

    return { maxDsr, bkMonths, coopProf, coopBondConserved, postDefDiff, postDefCrisis, badStateLvl, missingRebel, missingTaste, pausedBuy, twBoundsOk, twHasCoopProd, twStateOk, legWhyOk };
  })()`);
  assert(r.coopProf > 1000 && r.maxDsr < 2 && r.bkMonths === 0, 'cooperative economy must include coopProfitK in ownerProfit with sane DSR: ' + JSON.stringify(r));
  assert(r.coopBondConserved, 'cooperative bond interest must return to coopSavings instead of vanishing');
  assert(r.postDefCrisis && r.postDefDiff < 1e-5, 'defaultOnDebt triggering insured bankingCrisis must keep debt holders synchronized: ' + JSON.stringify(r));
  assert(r.badStateLvl === 0, 'bankruptcies must keep b.stateLvl <= b.level');
  assert(r.missingRebel.length === 0 && r.missingTaste.length === 0, 'all 11 governments must exist in REBEL_MAP and TECH_TASTE: ' + JSON.stringify(r));
  assert(r.pausedBuy, 'releaseStockpile must pause stockBuy for that good');
  assert(r.twBoundsOk && r.twHasCoopProd && r.twStateOk, 'tariffWinners must conserve shelter symmetrically, route stateLvl to state, and route cooperative surplus to workforce: ' + JSON.stringify(r));
  assert(r.legWhyOk, 'tickCountry must populate c._why.legitimacy matching target');
});

test('prudence & macro: regulated/unregulated parity, real credit rate, bounded DSR/bankCap, arrears write-down, and province-loss scaling', () => {
  const r = run(`(() => {
    // 1. Regulated banks do not out-lend unregulated banks at steady buffers; nominal inflation premia do not blow up real DSR; ownerProfit <= 0 keeps DSR bounded and bankCap >= 0
    const g = createGame('prud-reg-1', { size: 'small', countries: 6 }); setPlayer(g, 0);
    for (let m = 0; m < 12; m++) { tick(g); g.pending.length = 0; }
    const a = g.countries[0], b = g.countries[1];
    a.laws.banking = 'regulated'; b.laws.banking = 'unregulated';
    a.econ.bankCap = a.econ.credit * 0.11; b.econ.bankCap = b.econ.credit * 0.062;
    a.econ.conf = 1; b.econ.conf = 1;
    a.econ.credit = a.econ.gdpRealM * 3; b.econ.credit = b.econ.gdpRealM * 3;
    a.econ.rate = 0.04; a.econ.piE = 0; b.econ.rate = 0.04; b.econ.piE = 0;
    tickCredit(g, a); tickCredit(g, b);
    const regLessThanUnreg = (a.econ.lending / Math.max(1, a.econ.gdpRealM)) <= (b.econ.lending / Math.max(1, b.econ.gdpRealM)) * 1.05;

    // Inflating nominal policy rate matching piE does not push real DSR up significantly
    a.laws.monetary = 'centralBank';
    a.econ.rate = 0.20; a.econ.piE = Math.pow(1.18, TIME.STEP_MONTHS / 12) - 1;
    tickCredit(g, a);
    const hotNominalDsr = a.econ.dsr;

    // Massive defaults with negative/zero profits keep DSR <= 5 and bankCap >= 0
    for (const p of a._provs) if (p.gross) { p.gross.capitalists = -1e5; p.gross.landowners = 0; }
    a.econ.stateProfitK = 0; a.econ.coopProfitK = 0;
    a.econ.credit = a.econ.gdpRealM * 36; a.econ.bankCap = 100; a.econ.bankCrisis = 5;
    tickCredit(g, a);
    const boundedDsr = Number.isFinite(a.econ.dsr) && a.econ.dsr <= 5;
    const nonNegBankCap = a.econ.bankCap >= 0;

    // 2. Province loss proportionally shrinks money & credit so loser avoids artificial hyperinflation
    const victim = g.countries.find(x => x.alive && provincesOf(g, x.id).length >= 4);
    const taker = g.countries.find(x => x.alive && x.id !== victim.id);
    const mon0 = victim.econ.money, cred0 = victim.econ.credit, cap0 = victim.econ.bankCap;
    const vp = provincesOf(g, victim.id);
    for (let i = 0; i < Math.floor(vp.length * 0.75); i++) {
      if (vp[i].id !== victim.capital) transferProvince(g, vp[i].id, taker.id);
    }
    const shrunkCorrectly = victim.econ.money < mon0 * 0.8 && victim.econ.credit < cred0 * 0.8 && victim.econ.bankCap <= cap0 * 0.8;

    // 3. defaultOnDebt restructures arrears proportionally, preserves debtTotal === -treasury, and rescueBanks('fail') cleans up failed bank solvency floor
    const d0 = ensureDebt(taker);
    d0.savers = taker.gdpNom * 0.6; d0.banks = taker.gdpNom * 0.4; d0.arrears = taker.gdpNom * 2.0;
    taker.treasury = -debtTotal(d0);
    const arr0 = d0.arrears;
    defaultOnDebt(g, taker, 0.5);
    const arrReduced = d0.arrears < arr0 * 0.6;
    const debtSynced = Math.abs(debtTotal(d0) - Math.max(0, -taker.treasury)) < 1e-6;
    const capAfterDef = taker.econ.bankCap >= 0;

    taker.laws.banking = 'regulated';
    taker.econ.bankCap = 0; taker.econ.bankCrisis = 0; taker.econ.lastCrisis = -999;
    bankingCrisis(g, taker, 'regulated');
    taker.econ.bankCap = 0;
    const failRes = rescueBanks(g, taker, 'fail');
    const failRestored = failRes.ok && taker.econ.bankCap >= taker.econ.credit * CREDIT.CAP_MIN;

    // 4. Mid-sized prudent world run (prudence-4 Kavis, 15y) stays crisis-free with sane debt
    // (The three middle-sized nations, not one: a single nation can fall to a civil war or a conquest on its own
    // random path, which says nothing about its banks. Each that lives must be sound, and most must live.)
    const gP = createGame('prudence-4', { model: 'pangaea', countries: 14 });
    const byGdp = gP.countries.filter(c => c.alive).sort((x, y) => y.gdp - x.gdp), mid = Math.floor(byGdp.length / 2);
    const prudent = byGdp.slice(mid - 1, mid + 2);
    for (let m = 0; m < 180; m++) {
      for (const kavis of prudent) if (kavis.alive) { kavis.policy.monetize = false; kavis.laws.banking = 'regulated'; kavis.laws.monetary = 'centralBank'; }
      tick(gP); gP.pending.length = 0;
    }
    const living = prudent.filter(k => k.alive);
    const kavisHealthy = living.length >= 2 && living.every(k => k.econ.bankCap >= 0 && debtTotal(ensureDebt(k)) / Math.max(1e-6, k.gdpNom || k.gdp) < 1.5);

    return { regLessThanUnreg, hotNominalDsr, boundedDsr, nonNegBankCap, shrunkCorrectly, arrReduced, debtSynced, capAfterDef, failRestored, kavisHealthy };
  })()`);
  assert(r.regLessThanUnreg, 'regulated banks must not out-lend unregulated banks at healthy buffers');
  assert(r.hotNominalDsr < 0.8, 'high inflation-compensated nominal policy rates must not blow up real credit DSR: ' + r.hotNominalDsr);
  assert(r.boundedDsr && r.nonNegBankCap, 'DSR must remain <= 5 and bankCap >= 0 under severe distress');
  assert(r.shrunkCorrectly, 'transferProvince must scale down loser money/credit/bankCap proportionally');
  assert(r.arrReduced && r.debtSynced && r.capAfterDef, 'defaultOnDebt must write down arrears, sync treasury debt, and keep bankCap >= 0');
  assert(r.failRestored, 'rescueBanks(fail) must leave banks above CAP_MIN so no immediate bailout loop triggers');
  assert(r.kavisHealthy, 'prudent mid-sized nations over 15 years: most stay alive, and those that do keep non-negative bankCap and sustainable debt');
});

test('events, history book, empire, campaign: Hall of Memory country attribution, event conditions, freeSubject toast, and all gov endings', () => {
  const fs = require('fs'), path = require('path'), vm = require('vm');
  const { ctx, run: runLocal } = loadGame();
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js/historybook.js'), 'utf8'), ctx, { filename: 'js/historybook.js' });
  const r = runLocal(`(() => {
    const g = createGame('pr2-fixes', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0];

    // 1. Hall of Memory stores country id and buildHistoryBook finds deceased figures in nation + world modes without 'Unknown'
    const fig = { id: 'fig-test', name: 'Clara Test', kind: 'writer', age: 72, renown: 65, works: [{ title: 'Treatise' }] };
    c.figures.push(fig);
    figureDies(g, c, fig);
    const hallEntry = g.hall.find(h => h.name === 'Clara Test');
    const hbNation = buildHistoryBook(g, 0, 'nation');
    const hbWorld = buildHistoryBook(g, 0, 'world');
    const inNation = hbNation.figures.some(f => f.name === 'Clara Test' && !f.living && f.nation === c.name);
    const inWorld = hbWorld.figures.some(f => f.name === 'Clara Test' && !f.living && f.nation === c.name);

    // 2. events-more.js conditions read live econ.literacy, econ.tech, and 0-1 revanchism
    const byId = id => EVENTS.find(e => e.id === id);
    c.econ.literacy = 0.45; c.freedom = 30;
    const litOk = byId('provocativeBook').cond(g, c) && byId('brainDrain').cond(g, c);
    c.econ.literacy = 0.2;
    const litOff = !byId('provocativeBook').cond(g, c) && !byId('brainDrain').cond(g, c);
    c.econ.tech = 0.5; c.tech = 1.2;
    const radioOff = !byId('radioBroadcast').cond(g, c);
    c.econ.tech = 1.0;
    const radioOn = byId('radioBroadcast').cond(g, c);
    c.warExhaustion = 0; c.factions.military = 80; c.revanchism = 0.25;
    for (const w of (g.wars || []).slice()) {
      w.a = w.a.filter(id => id !== c.id);
      w.b = w.b.filter(id => id !== c.id);
    }
    const vetOn = byId('veteransMarch').cond(g, c);
    c.revanchism = 0;
    const vetOff = !byId('veteransMarch').cond(g, c);

    // 3. freeSubject preserves actual subjectType name in player toast
    const sub = g.countries[1];
    sub.overlord = c.id; sub.subjectType = 'vassal';
    g.pending.length = 0;
    freeSubject(g, sub.id, 'released');
    const toastObj = g.pending.find(p => p.type === 'toast');
    const newToast = toastObj ? toastObj.text : '';
    const subToastOk = /no longer our vassal\./i.test(newToast);

    // 4. campaignEnding distinguishes non-theocracy regimes instead of calling them 'A Holy Republic'
    const gc = startCampaign();
    const gcPlayer = gc.countries[gc.player];
    const endings = {};
    for (const gv of ['technocracy', 'oligarchy', 'councilRepublic', 'corporateState', 'theocracy']) {
      gcPlayer.gov = gv;
      endings[gv] = campaignEnding(gc, 'finished').title;
    }

    return { hallCountry: hallEntry && hallEntry.country, inNation, inWorld, litOk, litOff, radioOff, radioOn, vetOn, vetOff, subToastOk, endings };
  })()`);
  assert(r.hallCountry === 0 && r.inNation && r.inWorld, 'figureDies and buildHistoryBook must attribute Hall of Memory figures to their country: ' + JSON.stringify(r));
  assert(r.litOk && r.litOff && r.radioOff && r.radioOn && r.vetOn && r.vetOff, 'events-more conditions must read live literacy, tech, and 0-1 revanchism: ' + JSON.stringify(r));
  assert(r.subToastOk, 'freeSubject toast must include specific subject type instead of generic subject');
  assert(r.endings.technocracy !== 'A Holy Republic' && r.endings.oligarchy !== 'A Holy Republic'
    && r.endings.councilRepublic !== 'A Holy Republic' && r.endings.corporateState !== 'A Holy Republic'
    && r.endings.theocracy === 'A Holy Republic', 'campaignEnding must provide distinct titles for newer govs: ' + JSON.stringify(r.endings));
});

test('treasury sync across out-of-budget outlays, non-negative bankCap on foreign default, and cooperative pain attribution', () => {
  const r = run(`(() => {
    const g = createGame('pr3-sync', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const debtErr = c => Math.abs(debtTotal(c.debt) - Math.max(0, -c.treasury));

    // 1. runQueue spending from treasury immediately reconciles debt holders
    const c = g.countries[0];
    c.treasury = 0.001;
    reconcileDebtHolders(g, c);
    c.econ.statePool = 0;
    const pros = buildingProspects(g, c).find(x => x.prov && !x.reason) || buildingProspects(g, c).find(x => x.prov);
    ensureQueue(c).push({ id: c.econ.queueSeq++, t: pros.t, prov: pros.prov.id, month: g.month });
    const startedQ = runQueue(g, c);
    const errQueue = debtErr(c);

    // 2. backCivilWar syncs both backer deficit and recipient repayment immediately
    const c1 = g.countries[1], c2 = g.countries[2];
    c1.treasury = 0; reconcileDebtHolders(g, c1);
    c2.treasury = -c2.gdpNom * 0.1; reconcileDebtHolders(g, c2);
    g.wars.push({ id: 999, name: 'Test Civil War', kind: 'civil', a: [c2.id], b: [g.countries[3].id], start: g.month, startProvs: { [c2.id]: 2, [g.countries[3].id]: 2 }, battles: 0 });
    backCivilWar(g, c1, c2);
    const errBacker = debtErr(c1), errTarget = debtErr(c2);

    // 3. investSubject syncs both overlord and indebted subject immediately
    const sub = g.countries[4];
    sub.overlord = c.id; sub.subjectType = 'vassal'; sub.liberty = 20;
    sub.treasury = -sub.gdpNom * 0.08; reconcileDebtHolders(g, sub);
    performAction(g, c, 'empire', 'investSubject', sub);
    const errOverlord = debtErr(c), errSub = debtErr(sub);

    // 4. tickAgency skimming syncs treasury & debt holders immediately
    const corrupt = g.countries[5];
    corrupt.corruption = 80;
    corrupt.treasury = 0; reconcileDebtHolders(g, corrupt);
    const kMonth = g.month;
    g.month = 120 + ((3 - (corrupt.id % 3)) % 3);
    tickAgency(g, corrupt);
    g.month = kMonth;
    const errSkim = debtErr(corrupt);

    // 5. coopt movement salary syncs debt holders immediately
    const cm = g.countries[6];
    cm.treasury = 0; reconcileDebtHolders(g, cm);
    ensureMovements(cm);
    cm.movements.liberal.leader = { id: 'mv-ldr', name: 'Test Trib', role: 'movement', loyalty: 50, faction: 'intelligentsia', skills: { admin: 5, mil: 3, econ: 5, diplo: 5, cha: 10 }, traits: [] };
    cm.movements.liberal.radicalism = 0;
    const prevChance = g.rng.chance;
    g.rng.chance = () => true;
    const cooptRes = performAction(g, cm, 'move', 'coopt', 'liberal');
    g.rng.chance = prevChance;
    const errCoopt = debtErr(cm);

    // 6. foreignDefault clamps creditor bankCap >= 0
    const debtor = g.countries[7], lender = c;
    lender.econ.bankCap = 500;
    lender.econ.bankAbroad = 50;
    debtor.extDebt = { [lender.id]: 10 };
    foreignDefault(g, debtor);
    const bankCapAfter = lender.econ.bankCap;

    // 7. pain.js under cooperative (no private owners) attributes zero enterprise pain to business, and yearlyOf(defaults) works
    c.gov = 'councilRepublic';
    c.laws.economy = 'cooperative';
    c.laws.monetary = 'state';
    const E = c.econ;
    const H = c.hist.pl; H[H.length - 13] = H[H.length - 1] / 1.3;
    E.rate = 0.04; E.defaults = 0.01; E.fxHist = Array(13).fill(1); E.fx = 0.7;
    const coopPain = economicPain(c);
    const coopBizLen = coopPain.parts.business.length;
    c.laws.economy = 'market';
    const mktPain = economicPain(c);
    const bustEntry = mktPain.parts.business.find(x => x.cause === 'bust');

    // 8. forcedRemoval deport syncs debt holders immediately via adjustTreasury
    const remC = g.countries.find(x => x.alive && x.id !== 0 && x.id !== 6 && x.id !== 7 && getNeighbors(g, x.id).length > 0) || g.countries[1];
    remC.gov = 'junta'; remC.laws.citizenship = 'restricted'; remC.laws.policing = 'gendarmerie';
    remC.treasury = 0; reconcileDebtHolders(g, remC);
    delete remC.lastRemoval;
    const kinC = g.countries.find(x => x.alive && x.id !== remC.id && getNeighbors(g, remC.id).includes(x.id)) || g.countries.find(x => x.alive && x.id !== remC.id);
    const rp = provincesOf(g, remC.id)[0];
    rp.cult = { [remC.culture]: 0.6, [kinC.culture]: 0.4 };
    const resDep = forcedRemoval(g, remC, 'deport', rp.id, kinC.culture);
    if (resDep.ok) tickRemovalOp(g, remC);
    const deportRan = !!resDep.ok;
    const errDeport = debtErr(remC);

    // 9. famine relief 'buy' syncs debt holders immediately via adjustTreasury
    const famC = g.countries[2];
    famC.treasury = 0; reconcileDebtHolders(g, famC);
    famC.famineRelief = 'buy';
    const fp = provincesOf(g, famC.id)[0];
    fp.famine = { cause: 'drought', since: g.month, dead: 0 };
    tickFamine(g);
    const errFamineBuy = debtErr(famC);

    // 10. debtSync updates both econ.tau and econ.tauX
    c.econ.tariffAnswer = 0.2;
    c.econ.tauX = -1;
    const debtSyncSys = SYSTEMS.find(s => s.id === 'debtSync');
    debtSyncSys.run(g);
    const expectedTau = computeTradeOpenness(g, c);
    const expectedTauX = computeTradeOpenness(g, c, true);
    const tauSynced = Math.abs(c.econ.tau - expectedTau) < 1e-9 && Math.abs(c.econ.tauX - expectedTauX) < 1e-9;

    return {
      startedQ: startedQ.length, cooptOk: cooptRes.ok, deportRan,
      maxDebtErr: Math.max(errQueue, errBacker, errTarget, errOverlord, errSub, errSkim, errCoopt, errDeport, errFamineBuy),
      bankCapAfter, coopBizLen,
      bustHasYearRate: !!(bustEntry && bustEntry.label.includes('12.0%')),
      tauSynced,
    };
  })()`);
  assert(r.startedQ === 1 && r.cooptOk && r.deportRan, 'setup outlays must actually execute: ' + JSON.stringify(r));
  assert(r.maxDebtErr < 1e-6, 'debtTotal(c.debt) must match Math.max(0, -c.treasury) after all out-of-budget outlays: ' + r.maxDebtErr);
  assert(r.bankCapAfter === 0, 'foreignDefault must floor creditor bankCap at 0: ' + r.bankCapAfter);
  assert(r.coopBizLen === 0, 'cooperative economy without private owners must not blame business owners in pain.js: ' + r.coopBizLen);
  assert(r.bustHasYearRate, 'credit bust pain label must annualize defaults via yearlyOf');
  assert(r.tauSynced, 'debtSync must update both econ.tau and econ.tauX');
});

test('regression fixes: separatist labels, evShiftGrievance scale, federalFormal names, state-enterprise ownership, event guards, and bloc pruning', () => {
  const r = run(`(() => {
    const g = createGame('reg-sep-griev-1', { size: 'small', countries: 10 }); setPlayer(g, 0);
    for (let m = 0; m < 6; m++) { tick(g); g.pending.length = 0; }
    const c = g.countries[0], foe = g.countries.find(x => x.alive && x.id !== 0);
    const p = provincesOf(g, 0).find(pr => pr.id !== c.capital);
    p.core = foe.id;
    p.state = 2;
    c.separatists = { ['c' + foe.id]: { support: 48, radicalism: 68 } };
    const olCoreLabels = outlinerSections(g, c).flatMap(s => s.items).map(it => it.label);
    const p2 = provincesOf(g, 0).find(pr => pr.id !== c.capital && pr.id !== p.id) || p;
    c.federal = true;
    p2.core = 0; p2.state = 3;
    const expectedStateName = regionName(g, c, separatistRegions(g, c).find(rg => rg.key === 's3'));
    c.separatists = { s3: { support: 44, radicalism: 40 } };
    const olStateLabels = outlinerSections(g, c).flatMap(s => s.items).map(it => it.label);
    c.federal = false;

    // 2. evShiftGrievance operates on 0..1 scale and updates c._grievance
    p.grievance = 0.20;
    evShiftGrievance(g, c, 14, p.id);
    const gUp = p.grievance;
    evShiftGrievance(g, c, -8, p.id);
    const gDown = p.grievance;
    const cGrievOk = c._grievance >= 0 && c._grievance <= 1;

    // 3. federalFormal handles all 11 regime types cleanly
    const fedNames = {};
    for (const k of GOV_ORDER) fedNames[k] = federalFormal({ federal: true }, GOVS[k].formal('Aurea', 10));

    // 4. resourceDiscovery state enterprise sets stateLvl; planned economy sets stateLvl for building events
    const resEv = eventById('resourceDiscovery');
    const cmBefore = (p.buildings.find(b => b.t === 'coalMine') || {}).stateLvl || 0;
    resEv.options[0].run(g, c, { prov: p.id, bType: 'coalMine' });
    const cmAfter = (p.buildings.find(b => b.t === 'coalMine') || {}).stateLvl || 0;
    c.laws.economy = 'planned';
    const steelEv = eventById('steelTrust');
    const stBefore = provincesOf(g, 0).reduce((s, pr) => s + ((pr.buildings.find(b => b.t === 'steelMill') || {}).stateLvl || 0), 0);
    steelEv.options[1].run(g, c, {});
    const stAfter = provincesOf(g, 0).reduce((s, pr) => s + ((pr.buildings.find(b => b.t === 'steelMill') || {}).stateLvl || 0), 0);

    // 5. plot null-gen guard & heirTrouble trait guards
    const plotEv = eventById('plot');
    const plotText = plotEv.text(g, c, { gen: 999999 });
    const plotRes = plotEv.options[0].run(g, c, { gen: 999999 });
    const htEv = eventById('heirTrouble');
    c.heir = makeCharacter(g, c, { role: 'heir', traits: ['cautious'] });
    htEv.options[1].run(g, c);
    const noCautiousConflict = !c.heir.traits.includes('militarist');
    c.heir.traits = ['militarist'];
    htEv.options[1].run(g, c);
    const noDupMilitarist = c.heir.traits.filter(t => t === 'militarist').length === 1;

    // 6. makeSubject & eliminateCountry prune game.blocs immediately
    const b = { id: 888, type: 'pact', name: 'Test Bloc', leader: 1, members: [0, 1, 2], founded: g.month };
    g.blocs = g.blocs || [];
    g.blocs.push(b);
    makeSubject(g, 3, 1, 'puppet', 'war');
    const afterSubjMembers = b.members.slice();
    const newLeader = b.leader;
    eliminateCountry(g, 2, 3);
    const blocStillExists = g.blocs.includes(b);

    return {
      olCoreOk: olCoreLabels.some(l => l === foe.name + ' separatists'),
      olStateOk: olStateLabels.some(l => l === expectedStateName + ' separatists'),
      gUp, gDown, cGrievOk,
      fedNames,
      stateEnterpriseDelta: cmAfter - cmBefore,
      plannedSteelDelta: stAfter - stBefore,
      plotSafe: typeof plotText === 'string' && typeof plotRes === 'string',
      noCautiousConflict, noDupMilitarist,
      afterSubjMembers, newLeader, blocStillExists,
    };
  })()`);
  assert(r.olCoreOk && r.olStateOk, 'outliner must display homeland and state region names for separatists: ' + JSON.stringify([r.olCoreOk, r.olStateOk]));
  assert(Math.abs(r.gUp - 0.34) < 1e-9 && Math.abs(r.gDown - 0.26) < 1e-9 && r.cGrievOk, 'evShiftGrievance must scale 0..1 properly: ' + JSON.stringify([r.gUp, r.gDown, r.cGrievOk]));
  assert(r.fedNames.technocracy === 'Federal Directorate of Aurea' && r.fedNames.oligarchy === 'Federal Merchant Republic of Aurea' && r.fedNames.councilRepublic === 'Federal Councils of Aurea' && r.fedNames.corporateState === 'Federal Corporate Directorate of Aurea', 'federalFormal must format all regimes: ' + JSON.stringify(r.fedNames));
  assert(r.stateEnterpriseDelta === 1 && r.plannedSteelDelta >= 1, 'state enterprise and planned economy events must set stateLvl: ' + JSON.stringify([r.stateEnterpriseDelta, r.plannedSteelDelta]));
  assert(r.plotSafe && r.noCautiousConflict && r.noDupMilitarist, 'event character and trait guards must hold: ' + JSON.stringify(r));
  assert(r.afterSubjMembers.length === 2 && !r.afterSubjMembers.includes(1) && r.newLeader !== 1 && !r.blocStillExists, 'makeSubject and eliminateCountry must prune blocs immediately: ' + JSON.stringify([r.afterSubjMembers, r.newLeader, r.blocStillExists]));
});

test('population carrying capacity: land scarcity damps growth, caps peasant subsistence, and absorbTradeAccounts preserves export bans', () => {
  const r = run(`(() => {
    const g = createGame('carry-cap', { size: 'small', countries: 6 }); setPlayer(g, 0);
    const c = g.countries[0];
    const p = g.world.provinces.find(q => q.owner === 0 && q.res && q.res.arable > 0);
    const baseCap = carryingCapacityOf(p, c);
    // Tech & industry raise sustainable carrying capacity boundedly.
    addBuilding(p, 'steelMill', 6);
    c.research.done.push('mechFarming', 'fertilizers');
    c.econ.tech = 2.0;
    const richCap = carryingCapacityOf(p, c);

    // Peasant subsistence has finite-land diminishing returns so 50x peasants cannot create 50x grain out of nowhere.
    const pLandCap = peasantLandCap(p, c);
    p.pops.peasants = pLandCap * 0.1; p.pop = p.pops.peasants;
    tickProduction(g, false);
    const subLow = p.subsist;
    p.pops.peasants = pLandCap * 10; p.pop = p.pops.peasants;
    tickProduction(g, false);
    const subHigh = p.subsist;

    // Natural growth slows and turns negative above carrying capacity, while healthcare still lowers death rate.
    const lowLoad = carryingLoadOf(Object.assign({}, p, { pop: richCap * 0.2 }), c);
    const highLoad = carryingLoadOf(Object.assign({}, p, { pop: richCap * 1.15 }), c);
    const ngLow = naturalGrowth(p, 1, c, lowLoad);
    const ngHigh = naturalGrowth(p, 1, c, highLoad);
    c.policy.health = 0; const dNoHealth = naturalGrowth(p, 1, c, highLoad).death;
    c.policy.health = 6; const dWithHealth = naturalGrowth(p, 1, c, highLoad).death;

    // Minimal test fixtures without tiles/res stay uncrowded (Infinity cap).
    const mockCap = carryingCapacityOf({ sol: { peasants: 50 }, lit: 0.5, pop: 1 }, c);

    // absorbTradeAccounts skips annexed exports on goods banned by the victor.
    const foe = g.countries[1];
    c.econ.exportBans = { grain: true };
    c.econ.exports.grain = 0; c.econ.blocEx.grain = 0;
    foe.econ.exports.grain = 500; foe.econ.exports.steel = 120;
    foe.econ.imports.coal = 80;
    // Steel either side imports (on this world's path) would be netted against the steel exports taken over.
    c.econ.imports.steel = 0; foe.econ.imports.steel = 0;
    const prevSteelEx = c.econ.exports.steel || 0;
    absorbTradeAccounts(c, foe);

    return {
      baseCap, richCap, subLow, subHigh,
      ngLowNet: ngLow.net, ngHighNet: ngHigh.net,
      bDrop: ngHigh.birth < ngLow.birth, dRise: ngHigh.death > ngLow.death,
      healthHelps: dWithHealth < dNoHealth, mockCapInf: mockCap === Infinity,
      victorGrainEx: c.econ.exports.grain, victorSteelEx: c.econ.exports.steel - prevSteelEx,
      foeGrainLeft: foe.econ.exports.grain,
    };
  })()`);
  assert(r.baseCap > 0 && r.richCap > r.baseCap, 'carrying capacity rises with industry and agricultural tech: ' + JSON.stringify(r));
  assert(r.subHigh > r.subLow && r.subHigh < r.subLow * 15, 'peasant subsistence must hit finite-land diminishing returns instead of scaling 100x linearly: ' + JSON.stringify(r));
  assert(r.ngLowNet > 0 && r.ngHighNet < 0 && r.bDrop && r.dRise, 'land scarcity must turn net growth negative above capacity: ' + JSON.stringify(r));
  assert(r.healthHelps && r.mockCapInf, 'healthcare lowers mortality even under crowding, and minimal mocks stay uncrowded: ' + JSON.stringify(r));
  assert(r.victorGrainEx === 0 && r.victorSteelEx === 120 && r.foeGrainLeft === 500, 'absorbTradeAccounts must respect recipient export bans: ' + JSON.stringify(r));
});

test('event cadence: a quiet player hears from the world more often, a decision resets the count, and saves keep it', () => {
  const r = run(`(() => {
    const g = createGame('cadence-1', { size: 'small', countries: 8 });
    setPlayer(g, 0);
    const atStart = playerEventChance(g);
    g.month += EVENT_CADENCE.QUIET_AFTER; const justQuiet = playerEventChance(g);
    g.month += 4; const quieter = playerEventChance(g);
    g.month += 200; const capped = playerEventChance(g);
    g.pending.push({ type: 'notice', title: 'x', text: 'y' }); noteDecisions(g); const afterNotice = playerEventChance(g);
    g.pending.push({ type: 'election', result: {}, won: true }); noteDecisions(g); const afterElection = playerEventChance(g);
    g.pending.length = 0;
    g.month += 10; const saved = deserializeGame(serializeGame(g));
    const ai = g.countries[1]; ai.lastEvent = g.month; const aiFresh = aiEventChance(g, ai); g.month += 10; const aiQuiet = aiEventChance(g, ai); g.month -= 10;
    return { aiFresh, aiQuiet, atStart, justQuiet, quieter, capped, afterNotice, afterElection, kept: saved.lastDecision === g.lastDecision, same: playerEventChance(saved) === playerEventChance(g) };
  })()`);
  assert(r.atStart === 0.08 && r.justQuiet === 0.08, 'the base chance holds for the first quiet months: ' + JSON.stringify(r));
  assert(r.quieter > r.justQuiet && r.capped === 0.35, 'the chance rises with quiet months, up to the cap: ' + JSON.stringify(r));
  assert(r.afterNotice === 0.35 && r.afterElection === 0.08, 'a notice is not a decision; an election is, and resets the count: ' + JSON.stringify(r));
  assert(r.kept && r.same, 'a save keeps the quiet count: ' + JSON.stringify(r));
  assert(r.aiFresh === 0.08 && r.aiQuiet === 0.08 + 0.03 * 7, 'AI nations follow the same cadence from their last event: ' + JSON.stringify(r));
});

test('the world reaches out: a nation in need asks another, the player gets a dialog and AI nations answer by the same rule', () => {
  const r = run(`(() => {
    const g = createGame('approach-1', { size: 'small', countries: 8 });
    setPlayer(g, 0);
    for (let m = 0; m < 6; m++) { tick(g); g.pending.length = 0; }
    const alive = g.countries.filter(c => c.alive), P = g.countries[0], A = alive.find(c => c.id !== 0), B = alive.find(c => c.id !== 0 && c.id !== A.id);
    // A loan: B is short of foreign currency, A has reserves to spare.
    A.econ.reserves = reserveTarget(A) * 5; A.econ.payCrisis = null; A.debt.crisis = 0; A.lentAt = null;
    B.econ.payCrisis = g.month; setRel(g, A.id, B.id, 30);
    const needs = APPROACH_NEEDS.loanPlea(g, B), wants = APPROACH_TARGETS.loanPlea(g, B, A) > 0;
    const ev = eventById('loanPlea'), ctx = Object.assign(ev.setup(g, A, { from: B.id }), { from: B.id, _setup: true });
    const t0 = A.treasury, fx0 = B.econ.stateFx || 0, reps0 = (g.reparations || []).length;
    resolveEventFor(g, A, ev, 0, ctx);
    const loan = (g.reparations || []).slice(reps0).find(x => x.loan && x.from === B.id && x.to === A.id);
    const lent = t0 - A.treasury, gotFx = (B.econ.stateFx || 0) - fx0, months = loan && loan.months;
    // The same approach put to the player is a dialog with the asker's options.
    const ctxP = Object.assign(ev.setup(g, P, { from: B.id }), { from: B.id, _setup: true });
    presentEvent(g, P, ev, ctxP);
    const item = g.pending.find(p => p.type === 'event' && p.id === 'loanPlea');
    const shown = !!item && item.ctx.from === B.id && eventOptions(g, P, item).length >= 1;
    g.pending.length = 0;
    // A border commission: no war between the two for two years.
    const bc = eventById('borderClaim'), bctx = { from: B.id, _setup: true };
    g.truces = {}; resolveEventFor(g, A, bc, 1, bctx);
    const truce = hasTruce(g, A.id, B.id) && truceUntil(g, A.id, B.id) >= g.month + APPROACH.BORDER_TRUCE;
    // Mediation between two AI nations can end their war.
    g.truces = {}; const w = declareWar(g, A.id, B.id); w.start = g.month - 12; w.exA = 90; w.exB = 90;
    const med = eventById('mediation'), C = alive.find(c => c.id !== 0 && c.id !== A.id && c.id !== B.id);
    let ended = false;
    for (let i = 0; i < 30 && !ended; i++) { resolveEventFor(g, C, med, 0, { from: B.id, enemy: A.id, war: w.id, _setup: true }); ended = !g.wars.includes(w); }
    // Over a few years the world makes approaches, every nation among the askers but the player.
    for (let m = 0; m < 60; m++) { tick(g); g.pending.length = 0; }
    const made = Object.values(g.stats.approaches || {}).reduce((t, x) => t + x, 0);
    const saved = deserializeGame(serializeGame(g));
    return { needs, wants, lent, gotFx, loan: !!loan, months, shown, truce, ended, made, kept: JSON.stringify(saved.countries[B.id].approached) === JSON.stringify(g.countries[B.id].approached), playerAsks: !!g.countries[0].approached };
  })()`);
  assert(r.needs && r.wants, 'a nation in a payments crisis asks a nation with reserves to spare: ' + JSON.stringify(r));
  assert(r.lent > 0 && r.gotFx > 0 && r.loan && r.months === 60, 'the loan is paid out in foreign currency and repaid over five years: ' + JSON.stringify(r));
  assert(r.shown, 'the player gets the approach as an event with the asker in it: ' + JSON.stringify(r));
  assert(r.truce, 'a border commission keeps the peace for two years: ' + JSON.stringify(r));
  assert(r.ended, 'a mediated peace can end a war between two AI nations: ' + JSON.stringify(r));
  assert(r.made > 0 && r.kept && !r.playerAsks, 'AI nations make approaches on their own, kept in saves; the player is never made to ask: ' + JSON.stringify(r));
});

test('deeper diplomacy step 1: the player asks AI nations, who answer by their approach weights', () => {
  const r = run(`(() => {
    const g = createGame('ask-1', { size: 'small', countries: 8 });
    setPlayer(g, 0);
    for (let m = 0; m < 6; m++) { tick(g); g.pending.length = 0; }
    const P = g.countries[0], A = g.countries.filter(c => c.alive && c.id !== 0).sort((x, y) => (y.gdpNom || y.gdp) - (x.gdpNom || x.gdp))[0];
    const ids = () => diploActionList(g, P, A).map(x => x.id);
    // No need, no ask: a healthy nation is not offered a loan plea.
    P.econ.payCrisis = null; P.debt.crisis = 0; P.debt.fxArrears = 0; P.econ.reserves = reserveTarget(P) * 3;
    const hiddenWhenFine = !ids().includes('ask_loanPlea');
    // In a payments crisis, with a rich friend: the ask shows and can be made.
    P.econ.payCrisis = g.month; A.econ.reserves = reserveTarget(A) * 5; A.econ.payCrisis = null; A.debt.crisis = 0; A.lentAt = null; setRel(g, 0, A.id, 60);
    const shown = diploActionList(g, P, A).find(x => x.id === 'ask_loanPlea');
    const answers = {}; let lent = 0;
    for (let i = 0; i < 40; i++) {
      A.lentAt = null; P.approached = {}; A.econ.reserves = reserveTarget(A) * 5; setRel(g, 0, A.id, 60);
      const t0 = A.treasury, res = performDiplo(g, 'ask_loanPlea', A.id);
      answers[res.msg.split(':')[0].split(' at ')[0]] = (answers[res.msg.split(':')[0].split(' at ')[0]] || 0) + 1;
      if (A.treasury < t0) lent++;
    }
    // Asking again at once waits as an AI nation's approach waits.
    const again = performDiplo(g, 'ask_loanPlea', A.id);
    // A cold nation says no before it is asked.
    const B = g.countries.find(c => c.alive && c.id !== 0 && c.id !== A.id); B.econ.reserves = reserveTarget(B) * 5; B.lentAt = null; setRel(g, 0, B.id, -60); P.approached = {};
    const cold = diploActionList(g, P, B).find(x => x.id === 'ask_loanPlea');
    // Pressing a claim: the nation asked answers with one of its three options.
    P.claims = [provincesOf(g, B.id)[0].id]; setRel(g, 0, B.id, 0); P.stability = 60;
    const claim = performDiplo(g, 'ask_borderClaim', B.id);
    return { hiddenWhenFine, shown: !!shown && !shown.reason, answers, lent, again: again.ok === false && /available in/.test(again.msg), cold: !!cold && !!cold.reason, claim: claim.msg, asks: g.stats.asks };
  })()`);
  assert(r.hiddenWhenFine, 'an ask shows only while we have the need: ' + JSON.stringify(r));
  assert(r.shown, 'a nation in a payments crisis can ask a rich friend for a loan: ' + JSON.stringify(r));
  assert(r.lent > 0 && Object.keys(r.answers).length >= 2, 'the nation asked answers by its weights, sometimes lending: ' + JSON.stringify(r));
  assert(r.again, 'asking again waits out the same cooldown as an AI approach: ' + JSON.stringify(r));
  assert(r.cold, 'a nation that thinks little of us is greyed out with the reason: ' + JSON.stringify(r));
  assert(r.claim && r.asks.borderClaim === 1, 'pressing a claim gets an answer: ' + JSON.stringify(r));
});

test('loans with conditions: customs pledged, an open door, goods from the lender\'s works, a budget ceiling; default and receivership', () => {
  const r = run(`(() => {
    const g = createGame('loanterms-1', { size: 'small', countries: 8 });
    setPlayer(g, 0);
    for (let m = 0; m < 8; m++) { tick(g); g.pending.length = 0; }
    const alive = g.countries.filter(c => c.alive && c.id !== 0).sort((x, y) => (y.gdpNom || y.gdp) - (x.gdpNom || x.gdp));
    const L = alive[0], B = alive[alive.length - 1], P = g.countries[0];
    const ready = () => { L.econ.reserves = reserveTarget(L) * 6; L.econ.payCrisis = null; L.debt.crisis = 0; L.lentAt = null; setRel(g, L.id, B.id, 30); };
    const accept = (term, X) => { ready(); X = X || B; const ev = eventById('loanTerms'); resolveEventFor(g, X, ev, 0, { from: L.id, term, amt: apLoanAmount(L), rate: term === 'customs' ? LOAN_TERMS.RATE_SECURED : LOAN_TERMS.RATE, _setup: true }); return (g.reparations || []).filter(x => x.loan && x.from === X.id && x.to === L.id && x.term === term).pop(); };
    // Customs pledged: a loan with the term, a tie in the lender's influence.
    B.econ.tariffRev = Math.max(B.econ.tariffRev || 0, 0.01);
    const cu = accept('customs');
    const tie = loanTermsTie(g, L, B), infTerms = influenceOf(g, L, B).parts.terms;
    // A year with no foreign currency to pay: arrears, then a default, then the lender's answer (customs, as pledged).
    let defaulted = false, rx = null;
    for (let m = 0; m < 14 && !defaulted; m++) { g.month++; B.econ.reserves = 0; B.econ.stateFx = 0; tickReparations(g); defaulted = cu.def != null || cu.rx != null; }
    const banned = APPROACH_TARGETS.loanPlea(g, B, L) === 0;
    if (cu.def != null) resolveEventFor(g, L, eventById('loanDefault'), 1, { from: B.id, loan: cu.id, _setup: true });
    rx = cu.rx;
    // The receivership takes the customs duties: the lender's foreign currency grows, the balance falls.
    B.econ.reserves = 50; B.econ.tariffRev = 0.02; const fxL0 = L.econ.stateFx || 0, rx0 = cu.rx;
    tickReparations(g);
    const collected = (L.econ.stateFx || 0) - fxL0, rxFell = cu.rx < rx0;
    // The open door: the borrower waives its whole tariff on the lender's goods.
    B.policy.tariff = 0.2;
    const op = accept('open');
    const X = tradeAccess(g), door = X && X.deal.get(B.id + ':' + L.id);
    // Tied: half paid in goods the lender's works make, ordered over a year.
    const C = alive[alive.length - 2];
    const lTax0 = L.treasury;
    const ti = (() => { ready(); setRel(g, L.id, C.id, 30); return makeLoan(g, L, C, LOAN_TERMS.RATE, 'tied') > 0 ? (g.reparations || []).filter(x => x.loan && x.from === C.id && x.term === 'tied').pop() : null; })();
    const tiedLeft0 = ti && ti.tied && ti.tied.left;
    tickLoanTerms(g);
    const ordered = !!(L.econ.loanBuy && Object.keys(L.econ.loanBuy).length), shipped = !!(C.econ.aidIn && Object.keys(C.econ.aidIn).length);
    for (let m = 0; m < 12; m++) tickLoanTerms(g);
    const tiedDone = ti && !ti.tied;
    // A budget ceiling: AI governments keep to it through the lenders' rule; a year over it calls the loan in.
    const D = alive[1];
    D.budget = Object.assign({}, D.budget || {}, { net: -perYear(0.08 * (D.gdpNom || D.gdp)) });
    const au = (() => { ready(); setRel(g, L.id, D.id, 30); makeLoan(g, L, D, LOAN_TERMS.RATE, 'austerity'); return (g.reparations || []).filter(x => x.loan && x.from === D.id && x.term === 'austerity').pop(); })();
    tickLoanTerms(g);
    const capped = D.loanCap === LOAN_TERMS.CEILING && deficitRoom(D, 'stimulus') <= LOAN_TERMS.CEILING;
    for (let m = 0; m < 12; m++) { D.budget.net = -perYear(0.08 * (D.gdpNom || D.gdp)); tickLoanTerms(g); }
    const called = !!au.called && au.months === 0 && au.arr > 0;
    // The player asked: an AI lender's conditions come as a dialog, and accepting borrows.
    P.econ.tariffRev = Math.max(P.econ.tariffRev || 0, 0.01); ready();
    offerLoanTerms(g, L, P, 'customs', false);
    const item = g.pending.find(p => p.type === 'event' && p.id === 'loanTerms');
    const n0 = g.reparations.length;
    if (item) resolveEvent(g, item, 0);
    const playerLoan = g.reparations.slice(n0).find(x => x.loan && x.from === 0 && x.term === 'customs');
    // The player can throw off the conditions: the loan falls due at once.
    const rep = playerLoan ? performDiplo(g, 'repudiateTerms', L.id) : null;
    const saved = deserializeGame(serializeGame(g));
    const sig = R => JSON.stringify((R || []).map(x => [x.id, x.from, x.to, x.term || null, Math.round(x.months), !!x.tied, x.rx != null, !!x.called, x.arrSince == null ? null : x.arrSince]));
    const kept = sig(saved.reparations) === sig(g.reparations);
    for (let m = 0; m < 24; m++) { tick(g); g.pending.length = 0; }
    return { term: cu && cu.term, tie, infTerms, defaulted, banned, rx, collected, rxFell, door, op: !!op, tiedLeft0, ordered, shipped, tiedDone, lPaid: lTax0 > L.treasury, capped, called,
      dialog: !!item, playerLoan: !!playerLoan, repudiated: !!(playerLoan && playerLoan.called), repMsg: rep && rep.msg, kept, sane: __sane(g) };
  })()`);
  assert(r.term === 'customs' && r.tie > 0 && r.infTerms > 0, 'a customs-pledged loan is a tie in the lender\'s influence: ' + JSON.stringify(r));
  assert(r.defaulted && r.banned, 'a year of arrears is a default, and the defaulter cannot borrow from that lender: ' + JSON.stringify(r));
  assert(r.rx > 0 && r.collected > 0 && r.rxFell, 'pledged customs are taken over and their duties paid to the lender: ' + JSON.stringify(r));
  assert(r.op && r.door === 1, 'an open door waives the borrower\'s whole tariff on the lender\'s goods: ' + JSON.stringify(r));
  assert(r.tiedLeft0 > 0 && r.ordered && r.shipped && r.tiedDone, 'a tied loan orders goods from the lender\'s works and ships them over a year: ' + JSON.stringify(r));
  assert(r.capped && r.called, 'a budget ceiling caps the deficit the AI allows itself, and a year over it calls the loan: ' + JSON.stringify(r));
  assert(r.dialog && r.playerLoan && r.repudiated, 'the player decides on conditions in a dialog and can repudiate them: ' + JSON.stringify(r));
  assert(r.kept && !r.sane.length, 'loans and their conditions are saved, and the world stays sane: ' + JSON.stringify(r));
});

test('deeper diplomacy step 2: relations remember what nations did, and the memory fades', () => {
  const r = run(`(() => {
    const g = createGame('mem-1', { size: 'small', countries: 8 });
    setPlayer(g, 0);
    for (let m = 0; m < 3; m++) { tick(g); g.pending.length = 0; }
    g.chronicle = [];
    const [a, b, c2, d] = g.countries.filter(x => x.alive && x.id !== 0).map(x => x.id);
    const base = relationTarget(g, g.countries[a], g.countries[b]);
    chronicle(g, 'denounced', [a, b], 0.5);
    const denounced = relationTarget(g, g.countries[a], g.countries[b]) - base;
    chronicle(g, 'aid', [c2, d], 0.6);
    const baseCD = relationTarget(g, g.countries[c2], g.countries[d]) - memoryRelation(g, c2, d);
    const aid = memoryRelation(g, c2, d);
    // Many grudges are capped.
    for (let i = 0; i < 20; i++) chronicle(g, 'war', [a, c2], 1);
    const capped = memoryRelation(g, a, c2);
    const items = memoryItems(g, a, b);
    // A denunciation fades by half in four years; under a new leader, twice as fast from then on.
    const m0 = g.month; g.month = m0 + 48; const later = memoryRelation(g, a, b);
    const A0 = g.countries[a]; noteLeaderChanges(g); g.month = m0 + 12; A0.leader = makeLeader(g, A0); noteLeaderChanges(g); g.month = m0 + 30; const newLeader = memoryRelation(g, a, b);
    // A second change later does not bring a faded grudge back: the fading counts from the first change.
    g.month = m0 + 20; A0.leader = makeLeader(g, A0); noteLeaderChanges(g); g.month = m0 + 30; const secondChange = memoryRelation(g, a, b);
    const changes = A0.leaderChanges.slice();
    g.month = m0;
    // A war (national) is not forgotten faster with a new leader.
    g.chronicle = []; chronicle(g, 'war', [a, b], 0.5); g.month = m0 + 24; const warNew = memoryRelation(g, a, b); const keep = A0.leaderChanges; A0.leaderChanges = []; const warOld = memoryRelation(g, a, b); A0.leaderChanges = keep;
    g.month = m0;
    // Acts that are recorded: a refused call to arms by the player.
    g.chronicle = []; const w = declareWar(g, a, b); g.countries[0].allies.push(b); g.countries[b].allies.push(0);
    resolveAllyCall(g, { warId: w.id, ally: b, enemy: a }, false);
    const refused = chronicleOf(g, { t: 'refusedCall' }).map(x => x.a);
    return { denounced, aid, capped, items: items.map(x => [x.t, Math.round(x.pts)]), later, newLeader, secondChange, changes, warNew, warOld, refused };
  })()`);
  assert(r.denounced < -2 && r.denounced > -4, 'a denunciation lowers where relations settle by a few points: ' + JSON.stringify(r));
  assert(r.aid > 5, 'famine relief is remembered as trust: ' + JSON.stringify(r));
  assert(r.capped === -15, 'memory is capped: ' + JSON.stringify(r));
  assert(r.items.length === 1 && r.items[0][0] === 'denounced', 'the breakdown names what is remembered: ' + JSON.stringify(r));
  assert(Math.abs(r.later - r.denounced / 2) < 0.01, 'a denunciation fades by half in four years: ' + JSON.stringify(r));
  assert(Math.abs(r.newLeader - r.denounced / 2) < 0.01, 'a new leader forgets a slight twice as fast: ' + JSON.stringify(r));
  assert(Math.abs(r.secondChange - r.newLeader) < 1e-9 && r.changes.length === 2, 'a later leader change does not bring a grudge back: ' + JSON.stringify(r));
  assert(Math.abs(r.warNew - r.warOld) < 1e-9, 'a war is remembered whoever leads: ' + JSON.stringify(r));
  assert(r.refused.length === 1 && r.refused[0][0] === 0, 'refusing a call to arms is recorded: ' + JSON.stringify(r));
});

test('a party against a law reform can be won over with a promise that binds once the law passes, and lapses if it fails', () => {
  const r = run(`(() => {
    // A free state with a real election and at least three parties holding seats, not the player.
    let g = null, c = null;
    for (const seed of ['lawpromise-1', 'lawpromise-2', 'lawpromise-3', 'lawpromise-4', 'lawpromise-5']) {
      g = createGame(seed, { size: 'small', countries: 10 }); setPlayer(g, 0);
      for (let m = 0; m < 3; m++) { tick(g); g.pending.length = 0; }
      for (const x of g.countries) {
        if (!x.alive || x.id === 0 || GOVS[x.gov].elections !== 'free' || !x.parties || x.parties.length < 3) continue;
        runElection(g, x); g.pending.length = 0;
        if (x.lastElection && !x.lastElection.sham && x.lastElection.results.filter(r => r.seats > 0).length >= 3) { c = x; break; }
      }
      if (c) break;
    }
    if (!c) return { found: false };
    c.promises = []; c.partyDistrust = {}; c.coalition = null; c.debt.crisis = 0;
    c.budget = Object.assign({}, c.budget, { net: 0 });   // no deficit: an AI government may promise what costs money
    // The reform whose two positions lie furthest apart, so a party can be placed anywhere from mildly to far against it.
    let best = null;
    for (const cat of LAW_KEYS) for (const opt in LAW_CATS[cat].opts) {
      if (opt === c.laws[cat]) continue;
      const a = lawOpt(cat, c.laws[cat]).pos, b = lawOpt(cat, opt).pos, D = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (!best || D > best.D) best = { cat, opt, a, b, D };
    }
    const { cat, opt, a, b, D } = best, back = c.laws[cat], ux = (a[0] - b[0]) / D, uy = (a[1] - b[1]) / D;
    // Place a party so that the law moves it by 'gain' (lawVoters: its distance to the law in force minus to the new one).
    const place = (p, gain) => { const s = -gain / 2; p.econ = (a[0] + b[0]) / 2 + ux * s; p.auth = (a[1] + b[1]) / 2 + uy * s; };
    const seated = c.lastElection.results.filter(r => r.seats > 0).map(r => c.parties.find(p => p.id === r.id)).filter(Boolean);
    const A = seated.find(p => p.id !== c.rulingParty);
    const voter = () => lawVoters(g, c, cat, opt).find(v => v.id === A.id);
    const fresh = () => { c.reform = { cat, opt, progress: 0, months: 0 }; c.reform.support = lawSupport(g, c, cat, opt); };
    // Every other party for the bill, the one we court mildly against it.
    for (const p of seated) if (p !== A) place(p, 0.5);
    place(A, -0.1);
    fresh();
    const v0 = voter(), T = lawPromiseTerm(g, c, v0);
    const sup0 = lawSupport(g, c, cat, opt);
    const res = lawPromise(g, c, A.id);
    const sup1 = lawSupport(g, c, cat, opt), yes1 = voter().yes;
    const pr = c.promises.find(x => x.party === A.id && x.pending && x.lawBill === cat + ':' + opt);
    const save = deserializeGame(serializeGame(g)), kept = !!save.countries[c.id].reform.promised[A.id] && save.countries[c.id].promises.some(x => x.pending && x.lawBill === cat + ':' + opt);
    // Only while the promise still waits for the bill does the party count as won over.
    c.promises = c.promises.filter(x => x !== pr);
    const goneNo = !voter().yes && !voter().promised;
    c.promises.push(pr);
    // A pending promise binds no one yet: an AI government does not hold its line, and the outliner does not say it breaks.
    const k = pr.key, keep = c.policy[k];
    c.policy[k] = pr.to - pr.dir * (RATE_KEYS[k] ? 0.05 : 1); clampPolicy(c.policy);
    const drifted = c.policy[k];
    aiHoldPromises(g, c, 0);
    const aiFree = c.policy[k] === drifted;
    const olBreaks = ((outlinerSections(g, c).find(s => s.id === 'bills') || {}).items || []).some(x => x.detail === 'breaks!');
    c.policy[k] = keep;
    // It passes: the promise binds for two years.
    enactLaw(g, c, cat, opt);
    const bound = !pr.pending && pr.lawBill == null && pr.until === g.month + PROMISE.MONTHS && c.promises.includes(pr);

    // A promise for a law does not erase a binding promise to the same party on the same line,
    // and withdrawing the bill lapses only its own promise: no betrayal, the earlier one still binds.
    // Put the law back so the same reform can be proposed again.
    c.laws[cat] = back;
    c.promises = [pr]; c.partyDistrust = {};
    fresh();
    const r2 = lawPromise(g, c, A.id);
    const both = c.promises.length === 2 && c.promises.includes(pr) && c.promises.some(x => x.pending && x.lawBill);
    const l0 = c.legitimacy; c.reform = null; tickPromises(g, c);
    const lapsed = { left: c.promises.length, bindingKept: c.promises.includes(pr), legit: c.legitimacy - l0, distrust: Object.keys(c.partyDistrust || {}).length };

    // A budget's promise does not erase a pending promise for a law, so the party's seats it won stay real.
    setPlayer(g, c.id); c.emergency = false; c.promises = []; c.partyDistrust = {};
    fresh();
    lawPromise(g, c, A.id);
    const lawPr = c.promises.find(x => x.pending && x.lawBill);
    let budget = null;
    for (const step of [0.5, 1, 1.5, 2, 3, 4]) {
      c.budgetBill = null; c.budgetDraft = null; c.budgetLaw = null; c.policy[lawPr.key] = keep;
      const k2 = lawPr.key;
      setPolicy(g, k2, c.policy[k2] - lawPr.dir * (RATE_KEYS[k2] ? step / 50 : step));
      if (!c.budgetBill) proposeBudget(g, c);
      if (!c.budgetBill) continue;
      const S = budgetSupport(g, c, budgetDraftPolicy(c, c.budgetBill.to)), bv = S.voters.find(x => x.id === A.id);
      if (!bv || bv.yes || budgetPromiseRefusal(g, c, bv)) continue;
      const T2 = budgetPromiseTerm(g, c, bv, budgetDraftPolicy(c, c.budgetBill.to));
      if (!T2 || T2.key !== lawPr.key) continue;
      const res2 = budgetPromise(g, c, A.id);
      budget = { ok: res2.ok, lawKept: c.promises.includes(lawPr), two: c.promises.filter(x => x.party === A.id).length, stillYes: voter().yes };
      break;
    }
    c.budgetBill = null; c.budgetDraft = null; c.budgetLaw = null; c.policy[lawPr.key] = keep; c.reform = null; c.promises = [];
    setPlayer(g, 0);

    // A party far against the law takes neither a promise nor money (a real voter, placed far from the law).
    place(A, -D); fresh();
    const vf = voter(), farNo = !vf.yes && !!lawPromiseRefusal(g, c, vf) && !lawPromise(g, c, A.id).ok;
    const farDeal = !!lawDealRefusal(g, c, vf) && !lawDeal(g, c, A.id).ok;
    // Between the two reaches: a promise, not money.
    place(A, (LAW_PROMISE.REACH + LAW_PROMISE.DEAL_REACH) / 2); fresh();
    const vm = voter(), midPromiseOnly = !lawPromiseRefusal(g, c, vm) && !!lawDealRefusal(g, c, vm);

    // Money for its regions wins its votes, paid from the treasury into the provinces; only what lands is paid.
    place(A, -0.1); fresh();
    const t0 = c.treasury, cost = lawDealCost(g, c, voter()), s0 = lawSupport(g, c, cat, opt), rd = lawDeal(g, c, A.id);
    const deal = { ok: rd.ok, paid: t0 - c.treasury, cost, up: lawSupport(g, c, cat, opt) > s0, dealt: voter().dealt };
    // With no laborers or workers in the nation, the wages half goes to the owners there; with no one at all
    // to take it, no deal is made and nothing leaves the treasury.
    const provs = provincesOf(g, c.id), CL = ['laborers', 'workers', 'capitalists', 'landowners'], saved = provs.map(p => CL.map(t => p.pops[t]));
    const restore = () => provs.forEach((p, i) => CL.forEach((t, j) => { p.pops[t] = saved[i][j]; }));
    // (A state without owners, a council republic, already has only the wage earners.)
    const owners = provs.reduce((t, p) => t + (p.pops.capitalists || 0) + (p.pops.landowners || 0), 0);
    if (owners >= 1) for (const p of provs) { p.pops.laborers = 0; p.pops.workers = 0; }
    fresh();
    const t1 = c.treasury, cost1 = lawDealCost(g, c, voter()), rd1 = lawDeal(g, c, A.id);
    restore();
    for (const p of provs) for (const t of CL) p.pops[t] = 0;
    fresh();
    const t2 = c.treasury, rd2 = lawDeal(g, c, A.id), nobody = { ok: rd2.ok, paid: t2 - c.treasury, yes: voter().yes };
    restore();
    const half = { ok: rd1.ok, paid: t1 - t2, cost: cost1, owners: owners >= 1 };
    c.reform = null; c.promises = [];

    // An AI government whose bill stalls wins the parties over with promises (none would take money), once per bill,
    // and sets a line that drifted while the bill was debated back as the law passes.
    for (const p of seated) place(p, -0.25);
    const ruling = c.parties.find(p => p.id === c.rulingParty); if (ruling) place(ruling, -0.5);
    c.laws[cat] = back; fresh(); c.reform.months = 2; c.reform.support = lawSupport(g, c, cat, opt);
    const aiSup0 = c.reform.support, p0 = g.stats.lawPromises || 0, d0 = g.stats.lawDeals || 0;
    const did = aiLawPromises(g, c);
    const aiSup1 = lawSupport(g, c, cat, opt), aiMade = (g.stats.lawPromises || 0) - p0, aiDeals = (g.stats.lawDeals || 0) - d0;
    const again = aiLawPromises(g, c);
    let reset = null;
    for (const q of c.promises.filter(x => x.pending && x.lawBill === cat + ':' + opt)) {
      const was = c.policy[q.key];
      c.policy[q.key] = q.to - q.dir * (RATE_KEYS[q.key] ? 0.05 : 1); clampPolicy(c.policy);
      if (promiseBrokenBy(Object.assign({}, q, { pending: false }), c.policy)) { reset = q; break; }
      c.policy[q.key] = was;
    }
    if (reset) enactLaw(g, c, cat, opt);
    const aiReset = reset ? { held: !promiseBrokenBy(reset, c.policy), bound: !reset.pending && reset.until === g.month + PROMISE.MONTHS } : null;
    return { found: true, T: !!T, ok: res.ok, sup0, sup1, yes1, pending: !!pr, kept, goneNo, aiFree, olBreaks, bound, r2: r2.ok, both, lapsed, budget,
      farNo, farDeal, midPromiseOnly, deal, half, nobody, aiSup0, did, aiSup1, aiMade, aiDeals, again, aiReset };
  })()`);
  assert(r.found, 'a test world should have a free state with three parties in parliament: ' + JSON.stringify(r));
  assert(r.T && r.ok && r.pending && r.yes1 && r.sup1 > r.sup0, 'the promise wins the party\'s seats for the bill: ' + JSON.stringify(r));
  assert(r.kept, 'saves keep who was won over and the promise waiting for the law: ' + JSON.stringify(r));
  assert(r.goneNo, 'a party counts as won over only while its promise still waits for the bill: ' + JSON.stringify(r));
  assert(r.aiFree && !r.olBreaks, 'a pending promise binds no one yet, and the outliner does not say it breaks: ' + JSON.stringify(r));
  assert(r.bound, 'the promise binds for two years once the law passes: ' + JSON.stringify(r));
  assert(r.r2 && r.both, 'a promise for a law stands beside a binding promise to the same party, without erasing it: ' + JSON.stringify(r));
  assert(r.lapsed.left === 1 && r.lapsed.bindingKept && r.lapsed.legit === 0 && r.lapsed.distrust === 0, 'withdrawing the bill lapses only its own promise, without betrayal: ' + JSON.stringify(r));
  assert(r.budget && r.budget.ok && r.budget.lawKept && r.budget.two === 2 && r.budget.stillYes, 'a budget\'s promise leaves a pending law promise, and the seats it won, in place: ' + JSON.stringify(r));
  assert(r.farNo && r.farDeal, 'a party far against the law takes neither a promise nor money: ' + JSON.stringify(r));
  assert(r.midPromiseOnly, 'money does not reach as far as a promise: ' + JSON.stringify(r));
  assert(r.deal.ok && r.deal.cost > 0 && Math.abs(r.deal.paid - r.deal.cost) < 1e-6 * Math.max(1, r.deal.cost) && r.deal.up && r.deal.dealt, 'money for its regions wins a party\'s votes, paid from the treasury: ' + JSON.stringify(r.deal));
  assert(r.half.ok && Math.abs(r.half.paid - r.half.cost) < 1e-6 * Math.max(1, r.half.cost), 'where one half of the money finds no one (no owners, or no wage earners), the others there take all of it: ' + JSON.stringify(r.half));
  assert(!r.nobody.ok && r.nobody.paid === 0 && !r.nobody.yes, 'money that would reach nobody is not paid, and buys nothing: ' + JSON.stringify(r.nobody));
  assert(r.aiSup0 < 0.5 && r.did && r.aiMade > 0 && r.aiDeals === 0 && r.aiSup1 >= 0.5, 'an AI government wins a stalled bill\'s majority with promises: ' + JSON.stringify(r));
  assert(r.again === false, 'an AI government tries promises once per bill: ' + JSON.stringify(r));
  assert(r.aiReset && r.aiReset.held && r.aiReset.bound, 'an AI government sets a drifted line back as the law passes: ' + JSON.stringify(r));
});

test('inventories (4c step 5): unsold goods beyond the usual go into stock, overstocked firms cut output, and stock sells off', () => {
  const r = run(`(() => {
    const g = createGame('inv-1', { size: 'small', countries: 6 }); setPlayer(g, 0);
    for (let m = 0; m < 24; m++) { tick(g); g.pending.length = 0; }
    const c = g.countries.find(x => x.alive && x.econ.inv && GOOD_KEYS.some(k => k !== 'grain' && x.econ.invSales[k] > 50));
    const E = c.econ, k = GOOD_KEYS.find(k => k !== 'grain' && E.invSales[k] > 50);
    const inv0 = E.inv[k], cut0 = invCutOf(E, k);
    // A glut: far more stock than the firms want.
    E.inv[k] = E.invSales[k] * INV.TARGET * 4;
    tick(g); g.pending.length = 0;
    const cut1 = invCutOf(E, k), net1 = E._invNet[k], cf1 = E._invCf[k];
    const bs = []; for (const p of provincesOf(g, c.id)) for (const b of p.buildings) if (BUILDINGS[b.t].out[k]) bs.push(b.cut);
    // A demand that vanishes: everything made goes unsold beyond the usual share, and is not paid for.
    E.invNorm[k] = 0; const before = E.inv[k];
    const D = E.D[k]; E.D[k] = 0; E.exports[k] = 0; settleInventories(c, E._subQ || 0); E.D[k] = D;
    const stocked = E.inv[k] - before, cfDrop = E._invCf[k];
    const S = IS => IS && IS.months >= 0;
    return { inv0, cut0, cut1, net1, cf1, bcut: bs.length ? Math.max(...bs) : null, stocked, cfDrop, summary: S(inventorySummary(c)), months: E.invMonths };
  })()`);
  assert(r.cut1 < 1 && r.cut1 >= 0.7, 'an overstocked industry cuts production: ' + JSON.stringify(r));
  assert(r.bcut != null && r.bcut < 1, 'its plants make less: ' + JSON.stringify(r));
  assert(r.net1 > 0 && r.cf1 > 0, 'the excess is offered on the market and firms are paid for what sells: ' + JSON.stringify(r));
  assert(r.stocked > 0 && r.cfDrop < 0.5, 'goods nobody buys go into stock instead of being paid for: ' + JSON.stringify(r));
  assert(r.summary && r.months > 0, 'the Economy tab summary reads the stockrooms: ' + JSON.stringify(r));
});

test('price controls (4c step 7): fixed prices hold in the shops, queues form, a black market grows with the gap, and lifting them restores the free price', () => {
  const r = run(`(() => {
    const g = createGame('pc-1', { size: 'small', countries: 6 }); setPlayer(g, 0);
    for (let m = 0; m < 12; m++) { tick(g); g.pending.length = 0; }
    const c = g.countries.find(x => x.alive && GOOD_KEYS.some(k => x.econ.prices[k] > GOODS[k].base * 1.3));
    const k = GOOD_KEYS.find(k => c.econ.prices[k] > GOODS[k].base * 1.3), E = c.econ;
    // No trust holds this good back in either world: under a fixed price a trust's hold no longer pays, so it would
    // release its idle works and the controlled world would be better supplied than the copy (14b step 5).
    const noTrust = (w, cc) => { for (const f of cc.firms || []) for (const t of Object.keys(f.trust || {})) if (f.trust[t].g === k) endTrust(w, cc, f, t); };
    noTrust(g, c);
    // A copy of the same world without the controls, to compare against.
    const h = deserializeGame(serializeGame(g)), hc = h.countries[c.id];
    c.laws.prices = 'all';
    // No building wears in either world over the six months (issue 354): with every price fixed, owners' profits
    // fall and they mend less, so fewer laborers go to the building sites, and the controlled world's own fishers
    // or miners keep more hands than the copy's; that, not the fixed price, would decide which world is better served.
    const rate0 = WEAR.RATE; WEAR.RATE = 0;
    for (const w of [g, h]) for (const p of w.world.provinces) for (const b of p.buildings) { b.worn = undefined; b.wornS = undefined; }
    try { for (let m = 0; m < 6; m++) { tick(g); g.pending.length = 0; noTrust(g, c); tick(h); h.pending.length = 0; noTrust(h, hc); } }
    finally { WEAR.RATE = rate0; }
    const f0 = hc.econ.fulfill[k], d0 = hc.econ.D[k], d1 = E.D[k];
    const cap = priceCapOf(c, k), B = E.black && E.black[k], S = priceControlSummary(c);
    const shop = E.prices[k], free = E.pFree && E.pFree[k], f1 = E.fulfill[k];
    const corrupt = blackShare({ corruption: 80, laws: c.laws }, 1), honest = blackShare({ corruption: 5, laws: c.laws }, 1), small = blackShare({ corruption: 80, laws: c.laws }, 0.2);
    const staplesOnly = priceCapOf({ laws: { prices: 'staples' } }, 'grain') > 0 && priceCapOf({ laws: { prices: 'staples' } }, 'steel') === 0;
    c.laws.prices = 'free';
    for (let m = 0; m < 2; m++) { tick(g); g.pending.length = 0; }
    return { k, d0, d1, cap, shop, free, bm: B ? B.share : null, black: B ? B.price : null, f0, f1, listed: !!(S && S.goods.some(x => x.g === k)), corrupt, honest, small, staplesOnly, after: E.prices[k], cleared: !(E.pFree && E.pFree[k]) };
  })()`);
  assert(r.free > r.cap && r.shop < r.free && r.shop >= r.cap, 'the shops sell near the fixed price while the free price is followed underneath: ' + JSON.stringify(r));
  assert(r.bm > 0 && r.black > r.free, 'a black market sells a share at more than the free price: ' + JSON.stringify(r));
  assert(r.d1 > r.d0 && r.f1 < r.f0, 'at the fixed price more is wanted and more go without: ' + JSON.stringify(r));
  assert(r.corrupt > r.honest && r.small < r.corrupt, 'the black market grows with corruption and with the gap: ' + JSON.stringify(r));
  assert(r.staplesOnly && r.listed, 'staples cover bread but not steel, and the Economy tab lists the controlled goods: ' + JSON.stringify(r));
  assert(r.cleared && r.after > r.cap, 'lifting the controls lets the price rise to the market again: ' + JSON.stringify(r));
});

test('social-reform laws, step 1: pensions and unemployment insurance set floors and rates; the labor movement asks for the next rung', () => {
  const r = run(`(() => { const g = createGame('social1', { size: 'small', countries: 6 }); setPlayer(g, 0); const c = g.countries[0];
    for (let i = 0; i < 13; i++) { tick(g); g.pending.length = 0; }
    const presets = LAW_PRESETS.democracy.pensions + '/' + LAW_PRESETS.democracy.unemployment + ' ' + LAW_PRESETS.absMonarchy.pensions + '/' + LAW_PRESETS.absMonarchy.unemployment;
    const allPresets = Object.keys(LAW_PRESETS).every(k => LAW_CATS.pensions.opts[LAW_PRESETS[k].pensions] && LAW_CATS.unemployment.opts[LAW_PRESETS[k].unemployment]);
    const E = c.econ;
    // No pensions by law: no floor, all of welfare is relief.
    c.laws.pensions = 'none'; c.policy.welfare = 8; tick(g); tick(g); g.pending.length = 0;
    const noneFloor = spendFloor(c, 'welfare'), noneShare = E.pensionShare;
    // A state pension: a floor; welfare above it pays pensions in full and the rest is relief.
    c.laws.pensions = 'state'; for (let i = 0; i < 12; i++) { tick(g); g.pending.length = 0; c.policy.welfare = 8; }
    const stateFloor = spendFloor(c, 'welfare'), paidFull = E.pensionPaid, stateShare = E.pensionShare;
    c.laws.pensions = 'contributory'; tick(g); g.pending.length = 0; const contribOwed = pensionOwed(c).total, stateOwed = pensionOwed(c, 'state').total;
    c.laws.pensions = 'state';
    // Below the floor: pensions paid only in part, the workers and the public mind.
    const pAbove = Object.assign({}, c.policy), pBelow = Object.assign({}, c.policy, { welfare: stateFloor * 0.5 });
    const wA = interestTargets(g, c, pAbove).ft.workers, wB = interestTargets(g, c, pBelow).ft.workers;
    c.policy.welfare = stateFloor * 0.5; tick(g); g.pending.length = 0; const paidHalf = E.pensionPaid;
    // Unemployment insurance follows its law.
    const rates = ['none', 'basic', 'generous'].map(o => { c.laws.unemployment = o; return uiRate(c); });
    // The labor movement's ladder: the lower law first, pensions on a tie, welfare once both are at the top.
    // The working day and the children come first on the ladder (step 3): at their top rungs here.
    const ladder = []; c.laws.healthcare = 'public'; c.laws.hours = 'eight'; c.laws.childLabor = 'banned';
    for (const [p, u] of [['none', 'none'], ['contributory', 'none'], ['contributory', 'basic'], ['state', 'generous']]) { c.laws.pensions = p; c.laws.unemployment = u; const d = laborDemand(c); ladder.push(d ? d.cat + ':' + d.opt : 'welfare'); }
    c.laws.pensions = 'contributory'; c.laws.unemployment = 'basic'; c.reform = null; c.policy.welfare = 3;
    const txt = demandText(c, 'labor'); enactDemand(g, c, 'labor'); const after = c.laws.pensions + '/' + c.laws.unemployment;
    // An AI government lifts welfare to the floor its laws set.
    const a = g.countries[1]; a.laws.pensions = 'state'; for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    let aFloor = spendFloor(a, 'welfare'); a.policy.welfare = aFloor * 0.3; a.debt = a.debt || {}; a.treasury = Math.abs(a.treasury);
    // The law is held (an AI government may repeal it in some worlds, and then it owes no floor), and the state
    // kept out of debt (a bond market forcing cuts lets it break the promise, by design).
    for (let i = 0; i < 36; i++) { a.laws.pensions = 'state'; a.treasury = Math.max(a.treasury, 0); tick(g); g.pending.length = 0; }
    a.laws.pensions = 'state'; aFloor = spendFloor(a, 'welfare');
    const aiWel = a.alive ? a.policy.welfare : 99;
    const outlook = socialLawOutlook(c, 'pensions', 'none') + ' | ' + socialLawOutlook(c, 'unemployment', 'generous');
    const saved = deserializeGame(serializeGame(g));
    return { presets, allPresets, noneFloor, noneShare, stateFloor, paidFull, stateShare, contribOwed, stateOwed, wA, wB, paidHalf, rates, ladder, txt, after, aFloor, aiWel, outlook,
      kept: saved.countries[0].laws.pensions === c.laws.pensions && saved.countries[0].laws.unemployment === c.laws.unemployment, bad: __sane(g) };
  })()`);
  assert(r.presets === 'state/generous none/none' && r.allPresets, 'presets by regime: ' + JSON.stringify(r));
  assert(r.noneFloor === 0 && r.noneShare === 0, 'no pensions by law: no floor, welfare is all relief: ' + JSON.stringify(r));
  assert(r.stateFloor > 0.3 && r.stateFloor < 8 && r.paidFull === 1 && r.stateShare > 0 && r.stateShare < 1, 'a state pension sets a floor, paid in full above it: ' + JSON.stringify(r));
  assert(r.contribOwed > 0 && r.contribOwed < r.stateOwed, 'a contributory pension owes less than a state pension: ' + JSON.stringify(r));
  assert(r.wB < r.wA - 3 && r.paidHalf < 0.7, 'below the floor pensions are paid in part and the workers count it against us: ' + JSON.stringify(r));
  assert(r.rates.join() === '0,0.3,0.6', 'unemployment insurance follows its law: ' + JSON.stringify(r));
  assert(r.ladder.join() === 'pensions:contributory,unemployment:basic,pensions:state,welfare', 'the labor movement asks for the next rung: ' + JSON.stringify(r));
  assert(r.txt === 'Enact state pension' && r.after === 'state/basic', 'meeting the demand enacts it: ' + JSON.stringify(r));
  assert(r.aiWel >= r.aFloor * 0.9, 'an AI government pays the floor its laws set: ' + JSON.stringify(r));
  assert(/% of GDP/.test(r.outlook), 'the law cards say what it costs: ' + r.outlook);
  assert(r.kept && !r.bad.length, 'saves keep the laws, and the world stays sane: ' + JSON.stringify(r));
});

test('unclaimed land (14f step 1): the setting leaves land unclaimed, seeds native states and stateless peoples, and saves keep it', () => {
  const r = run(`(() => {
    const plain = generateWorld('uc-1', { size: 'small', countries: 8 }), none = generateWorld('uc-1', { size: 'small', countries: 8, unclaimed: 'none' });
    const same = JSON.stringify(plain.provinces.map(p => p.owner)) === JSON.stringify(none.provinces.map(p => p.owner)) && plain.countrySeeds.length === none.countrySeeds.length;
    const real = generateWorld('uc-1', { model: 'earthCountries', countries: 20, unclaimed: 'much' });
    const g = createGame('uc-1', { size: 'small', countries: 8, unclaimed: 'much' });
    setPlayer(g, 0);
    const P = g.world.provinces, free = P.filter(p => p.owner < 0), natives = g.countries.filter(c => c.native);
    for (const p of free) p._pop0 = p.pop;
    const pop0 = free.reduce((s, p) => s + p.pop, 0);
    const stillFree = free.every(p => p.owner === -1 && p.core === -1 && !p.buildings.length);
    for (let m = 0; m < 24; m++) { tick(g); g.pending.length = 0; }
    // Nations claim some of it now (step 2); the rest still lives off the land.
    const left = free.filter(p => p.owner < 0);
    const pop1 = left.reduce((s, p) => s + p.pop, 0), pop0l = left.reduce((s, p) => s + (p._pop0 || 0), 0);
    const back = deserializeGame(serializeGame(g));
    const stateless = g.cultures.filter(k => k.homeland === -1);
    return {
      same, realFree: real.provinces.filter(p => p.owner < 0).length,
      share: (free.length + natives.reduce((s, c) => s + P.filter(p => p.owner === c.id).length, 0)) / P.length, free: free.length,
      natives: natives.length, nativeGov: natives.every(c => c.gov === 'absMonarchy'), nativeTech: Math.max(...natives.map(c => c.tech)),
      stillFree,
      peopled: free.every(p => p.cult && Object.keys(p.cult).length && p.rel), stateless: stateless.length,
      grew: left.length > 0 && pop1 > pop0l, sol: left.every(p => p.sol.peasants > 0),
      saved: back.world.provinces.filter(p => p.owner < 0).length === left.length && back.countries.filter(c => c.native).length === natives.length,
      sane: __sane(g),
    };
  })()`);
  assert(r.same, 'unclaimed "none" generates exactly the world without the option');
  assert(r.realFree === 0, 'Earth with real borders leaves nothing unclaimed');
  assert(r.share > 0.24 && r.share < 0.36, 'about a third of the land is outside the starting nations: ' + r.share);
  assert(r.free > 0 && r.natives > 0, 'some land stays unclaimed and native states hold some: ' + r.free + ' / ' + r.natives);
  assert(r.nativeGov && r.nativeTech < 0.31, 'native states are traditional monarchies with little technology');
  assert(r.stillFree, 'unclaimed land keeps no owner, no core and no buildings');
  assert(r.peopled && r.stateless > 0, 'unclaimed land has its own peoples, some with no state of their own');
  assert(r.grew && r.sol, 'the people there live off the land: they grow and have a subsistence living');
  assert(r.saved, 'a save keeps the unclaimed land and the native states');
  assert(!r.sane.length, 'sane: ' + r.sane.slice(0, 3).join(', '));
});

test('claiming unclaimed land (14f step 2): expeditions cost men, goods and money, take the land, kill its people, and garrisons hold it', () => {
  const r = run(`(() => {
    // A world with no unclaimed land: nothing happens.
    const g0 = createGame('col-0', { size: 'small', countries: 6 }); setPlayer(g0, 0);
    for (let m = 0; m < 6; m++) { tick(g0); g0.pending.length = 0; }
    const quiet = g0.countries.every(c => !c.colonies) && !(g0.chronicle || []).some(r => r.t === 'colonized');
    // Purchases left from a last expedition stop when nothing is left abroad.
    g0.countries[0].econ.colonySpend = 5; g0.countries[0].econ.colonyBuy = { grain: 5 }; tick(g0); g0.pending.length = 0;
    const stopped = !g0.countries[0].econ.colonySpend && !g0.countries[0].econ.colonyBuy;
    const g = createGame('col-1', { size: 'small', countries: 8, unclaimed: 'much' }); setPlayer(g, 0);
    for (let m = 0; m < 2; m++) { tick(g); g.pending.length = 0; }
    const P = g.world.provinces;
    // The player: a nation that can reach unclaimed land.
    let c = null, p = null;
    for (const x of g.countries) { if (!x.alive || x.native) continue; const t = P.find(q => q.owner < 0 && !expeditionBlocked(g, x, q) && nativeShare(q, x) > 0.9 && !expeditionPlan(g, x, q, 'strong').tooMany); if (t) { c = x; p = t; break; } }
    setPlayer(g, c.id);
    // No AI expedition races ours there.
    for (const o of g.countries) if (o.colonies) o.colonies.exp = o.colonies.exp.filter(e => e.prov !== p.id);
    const plan = expeditionPlan(g, c, p, 'strong'), light = expeditionPlan(g, c, p, 'light');
    // Drawing a card asks without changing the nation.
    const had = c.colonies; c.colonies = undefined; expeditionBlocked(g, c, p); const readOnly = c.colonies === undefined; c.colonies = had;
    // Out of reach: inland and not next to us (or, failing one, a coast while we have no port), and our own land.
    let far = P.find(q => q.owner < 0 && !q.coastal && !q.neighbors.some(n => P[n].owner === c.id));
    let ports = null;
    if (!far) { far = P.find(q => q.owner < 0 && !q.neighbors.some(n => P[n].owner === c.id)); ports = P.filter(q => q.owner === c.id && q.port > 0).map(q => [q, q.port]); for (const [q] of ports) q.port = 0; }
    const farWhy = far ? expeditionBlocked(g, c, far) : null, ownWhy = expeditionBlocked(g, c, P[c.capital]);
    if (ports) for (const [q, l] of ports) q.port = l;
    const str0 = strength(c), tr0 = c.treasury + c.econ.statePool / 1e6, army0 = c.army, pop0 = p.pop;
    const res = sendExpedition(g, p.id, 'strong');
    const again = sendExpedition(g, p.id, 'light');
    const str1 = strength(c), tr1 = c.treasury + c.econ.statePool / 1e6;
    let spend = 0, months = 0;
    while (p.owner !== c.id && months < 24) { tick(g); g.pending.length = 0; months++; spend = Math.max(spend, c.econ.colonySpend || 0); }
    const gar = c.colonies.gar[p.id], fell = pop0 - p.pop, owned = p.owner === c.id, core = p.core >= 0 && p.core !== c.id;
    const rec = (g.chronicle || []).find(r => r.t === 'colonized' && r.d && r.d.prov === p.id && r.a[0] === c.id);
    const news = g.log.filter(l => l.text.includes(p.name)).map(l => l.text);
    tick(g); g.pending.length = 0;
    const ctlWhy = (p._ctlWhy || []).map(x => x[0]);
    const back = deserializeGame(serializeGame(g));
    const kept = !!(back.countries[c.id].colonies && back.countries[c.id].colonies.gar[p.id]);
    const men = gar ? gar.men : 0, strG = strength(c);
    const bad = withdrawGarrison(g, p.id, NaN), sane0 = Number.isFinite(c.army) && !!c.colonies.gar[p.id];
    const wd = withdrawGarrison(g, p.id, 1);
    const strH = strength(c);
    // A broken expedition: too few men against the people of another province.
    const q = P.find(x => x.owner < 0 && !expeditionBlocked(g, c, x) && nativeShare(x, c) > 0.9);
    let failed = null;
    if (q) {
      for (const o of g.countries) if (o.colonies) o.colonies.exp = o.colonies.exp.filter(e => e.prov !== q.id);
      sendExpedition(g, q.id, 'light');
      const e = c.colonies.exp.find(x => x.prov === q.id);
      if (e) { e.left = 1; e.men = e.men0 = 50; }
      for (let m = 0; m < 6 && c.colonies.exp.some(x => x.prov === q.id); m++) { tick(g); g.pending.length = 0; }
      if (e && e.warriors != null) failed = q.owner < 0 && (g.chronicle || []).some(r => r.t === 'expedition' && r.d.prov === q.id && r.d.failed);
    }
    // AI nations claim land by the same rules: governments that consider it every month (so the test does not
    // hang on one world's random path), with the same limits of peace, money and men.
    // An army cut below the men abroad takes them from the expeditions and garrisons alike: tried on the first nation
    // with a hundred men abroad in these years (which nation, and when, follows this world's random path).
    const ay = COLONIZE.AI_YEARLY; COLONIZE.AI_YEARLY = 12;
    let fits = null;
    for (let m = 0; m < 96; m++) {
      tick(g); g.pending.length = 0;
      const big = fits == null && g.countries.filter(x => x.alive && colonialMen(x) > 100).sort((a, b) => colonialMen(b) - colonialMen(a))[0];
      if (big) { big.army = colonialMen(big) * 0.5; fitToArmy(big); fits = colonialMen(big) <= big.army * 1.0001; }
    }
    COLONIZE.AI_YEARLY = ay;
    const aiClaims = (g.chronicle || []).filter(r => r.t === 'colonized' && r.a.length === 1 && r.a[0] !== c.id).length;
    if (fits == null) {
      let big = g.countries.filter(x => x.alive && colonialMen(x) > 0).sort((a, b) => colonialMen(b) - colonialMen(a))[0];
      if (!big && c.alive) { const G = coloniesOf(c).gar, pid = Object.keys(G)[0] != null ? Object.keys(G)[0] : p.id; G[pid] = Object.assign(G[pid] || {}, { men: 1000 }); big = c; }
      if (big) { big.army = colonialMen(big) * 0.5; fitToArmy(big); fits = colonialMen(big) <= big.army * 1.0001; }
    }
    return { quiet, ok: res.ok, msg: res.msg, again: again.ok, men: plan.men, lightMen: light.men, farWhy, weaker: str1 < str0, paid: tr0 - tr1, cost: plan.cost / 1e6,
      months, owned, core, gar: !!gar, men, dead: g.stats.colonySoldiersDead || 0, ownWhy, readOnly, killed: rec ? rec.d.killed + rec.d.civilians : 0, fell, spend,
      news, ctlWhy, kept, home: strH > strG, wd: wd.ok, failed, aiClaims, stopped, fits, badOk: bad.ok, sane0, sane: __sane(g) };
  })()`);
  assert(r.quiet, 'a world with no unclaimed land has no expeditions');
  assert(r.ok && !r.again, 'the player sends one expedition to a province: ' + r.msg);
  assert(r.men > r.lightMen && r.men >= 400, 'a strong column is larger than a light expedition: ' + r.men + ' / ' + r.lightMen);
  assert(typeof r.farWhy === 'string' && r.ownWhy === 'Already ours.', 'land out of reach, and our own, cannot be claimed: ' + r.farWhy + ' / ' + r.ownWhy);
  assert(r.readOnly, 'asking whether an expedition can go changes nothing');
  assert(r.dead > 0, 'soldiers die on the way, in the landing and of fever: ' + r.dead);
  assert(r.weaker, 'the men sent are not at home: the army at home is weaker');
  assert(Math.abs(r.paid - r.cost) < r.cost * 0.01 + 1e-6, 'the supplies are paid for up front: ' + r.paid + ' / ' + r.cost);
  assert(r.spend > 0, 'and bought from the markets as the expedition goes');
  assert(r.owned && r.core && r.gar, 'the land is claimed and held by a garrison, and stays its people\'s land (step 3), after ' + r.months + ' months');
  assert(r.killed > 0 && r.fell > 0, 'the people there fought and died: ' + r.killed + ' killed, ' + r.fell + ' fewer');
  assert(r.news.some(t => /raises its flag/.test(t)) && r.news.some(t => /sends/.test(t)), 'the news tells it: ' + r.news.join(' | '));
  assert(r.ctlWhy.includes('garrison'), 'the garrison raises control: ' + r.ctlWhy.join(','));
  assert(r.kept, 'a save keeps the garrison');
  assert(!r.badOk && r.sane0, 'a recall that is not a number changes nothing');
  assert(r.wd && r.home, 'brought home, the men make the army at home stronger again');
  assert(r.failed === true, 'an expedition too small for the people there is driven out');
  assert(r.aiClaims > 0, 'AI nations claim land too: ' + r.aiClaims);
  assert(r.stopped, 'no supplies are bought once nothing is abroad');
  assert(r.fits === true, 'the men abroad never outnumber the army: ' + JSON.stringify([r.fits, r.aiClaims]));
  assert(!r.sane.length, 'sane: ' + r.sane.slice(0, 3).join(', '));
});

test('the people already there (14f step 3): a minority of the claimant on land of their own, who rise, take it back and found a state', () => {
  const r = run(`(() => {
    const g = createGame('col-3', { size: 'small', countries: 8, unclaimed: 'much' }); setPlayer(g, 0);
    for (let m = 0; m < 2; m++) { tick(g); g.pending.length = 0; }
    const P = g.world.provinces;
    // A nation that can reach land of a people with no state anywhere.
    const stateless = q => Object.keys(q.cult || {}).some(k => g.cultures[+k].homeland === -1 && q.cult[k] > 0.9);
    let c = null, p = null;
    for (const x of g.countries) { if (!x.alive || x.native) continue; const t = P.find(q => q.owner < 0 && stateless(q) && !expeditionBlocked(g, x, q) && !expeditionPlan(g, x, q, 'strong').tooMany); if (t) { c = x; p = t; break; } }
    setPlayer(g, c.id);
    for (const o of g.countries) if (o.colonies) o.colonies.exp = o.colonies.exp.filter(e => e.prov !== p.id);
    const n0 = g.countries.length, cu = +Object.keys(p.cult).find(k => g.cultures[+k].homeland === -1);
    const will = peopleWill(g, p, c);
    sendExpedition(g, p.id, 'strong');
    for (let m = 0; m < 24 && p.owner !== c.id; m++) { tick(g); g.pending.length = 0; }
    const N = g.countries[p.core];
    const waiting = { owned: p.owner === c.id, theirs: p.core !== c.id, unborn: !!(N && N.unborn && !N.alive), added: g.countries.length - n0, home: g.cultures[cu].homeland === p.core, culture: !!N && N.culture === cu, holds: !!N && !g.world.provinces.some(q => q.owner === N.id) };
    tick(g); g.pending.length = 0;
    // They are a minority of the claimant, with a grievance and a separatist region of their own.
    const minority = c._minority > 0 && p.grievance > 0, region = separatistRegions(g, c).some(x => x.key === 'c' + p.core);
    const back = deserializeGame(serializeGame(g)), saved = !!(back.countries[p.core] && back.countries[p.core].unborn && back.world.provinces[p.id].core === p.core);
    const G = c.colonies.gar[p.id];
    // More soldiers: a relief column of the army at home, with its supplies paid, joins the garrison.
    const men0 = G.men, tr0 = c.treasury + c.econ.statePool / 1e6;
    G.spirit = 1; p.grievance = 1;
    const plan = reliefPlan(g, c, p), sent = reinforceGarrison(g, p.id), twice = reinforceGarrison(g, p.id);
    const paid = tr0 - (c.treasury + c.econ.statePool / 1e6);
    for (let m = 0; m < 12 && c.colonies.exp.some(e => e.prov === p.id); m++) { tick(g); g.pending.length = 0; }
    const joined = c.colonies.gar[p.id] && c.colonies.gar[p.id].men > men0 * 0.9 + plan.men * 0.5;
    // A rising is ended by the law: equal citizenship granted while they fight.
    ensureLaws(c); c.laws.citizenship = 'restricted';
    const G2 = c.colonies.gar[p.id];
    startRising(g, c, p, G2, colonyState(g, c, p, G2), g.countries[p.core]);
    const rising = !!G2.rising;
    c.laws.citizenship = 'equal';
    tick(g); g.pending.length = 0;
    const settled = !c.colonies.gar[p.id].rising && (g.stats.colonyRisingsSettled || 0) >= 1;
    // The garrison goes home and the law turns against them: they rise and take the land back.
    c.laws.citizenship = 'persecution';
    withdrawGarrison(g, p.id, 1);
    c.colonies.gar[p.id].spirit = 1;
    for (let m = 0; m < 36 && p.owner === c.id; m++) { tick(g); g.pending.length = 0; }
    const M = g.countries[p.core];
    const rec = (g.chronicle || []).find(x => x.t === 'colonyRising' && x.d.prov === p.id && x.d.won);
    const news = g.log.filter(l => l.text.includes(p.name)).map(l => l.text);
    for (let m = 0; m < 6; m++) { tick(g); g.pending.length = 0; }
    return { will, waiting, minority, region, saved, sent: sent.ok, msg: sent.msg, twice: twice.ok, paid, cost: plan.cost / 1e6, joined, rising, settled,
      theirs: p.owner === M.id, born: M.alive && !M.unborn && M.native, rec: !!rec, gone: !c.colonies.gar[p.id], news, alive: M.alive, sane: __sane(g) };
  })()`);
  assert(r.will >= 0.6 && r.will <= 1.6, 'how many turn out comes from the people\'s condition: ' + r.will);
  assert(r.waiting.owned && r.waiting.theirs, 'the land is claimed, but it is not the claimant\'s core');
  assert(r.waiting.unborn && r.waiting.added === 1 && r.waiting.home && r.waiting.culture && r.waiting.holds, 'a people with no state get a state in waiting that holds nothing: ' + JSON.stringify(r.waiting));
  assert(r.minority && r.region, 'they are a minority with a grievance, and a separatist region');
  assert(r.saved, 'a save keeps the state in waiting and whose land it is');
  assert(r.sent && !r.twice, 'a relief column sets out, once: ' + r.msg);
  assert(Math.abs(r.paid - r.cost) < r.cost * 0.01 + 1e-6, 'its supplies are paid for: ' + r.paid + ' / ' + r.cost);
  assert(r.joined, 'and its men join the garrison');
  assert(r.rising && r.settled, 'equal citizenship granted during a rising ends it');
  assert(r.theirs && r.born && r.rec && r.gone, 'with no garrison and a law of persecution they rise, take the land back and found their state: ' + r.news.slice(-3).join(' | '));
  assert(r.news.some(t => /rise against/.test(t)) && r.news.some(t => /found a state of their own/.test(t)), 'the news tells it');
  assert(r.alive, 'the new state lives on under the same rules');
  assert(!r.sane.length, 'sane: ' + r.sane.slice(0, 3).join(', '));
});

test('colonies that pay (14f step 4): works, labour regimes and their dead, profit sent home, settlers who take land, chartered companies', () => {
  const r = run(`(() => {
    const g = createGame('col-4', { size: 'small', countries: 8, unclaimed: 'much' }); setPlayer(g, 0);
    for (let m = 0; m < 2; m++) { tick(g); g.pending.length = 0; }
    const P = g.world.provinces;
    let c = null, p = null;
    for (const x of g.countries) { if (!x.alive || x.native) continue; const t = P.find(q => q.owner < 0 && (q.res.arable || 0) >= 2 && !expeditionBlocked(g, x, q) && !expeditionPlan(g, x, q, 'strong').tooMany); if (t) { c = x; p = t; break; } }
    setPlayer(g, c.id);
    for (const o of g.countries) if (o.colonies) o.colonies.exp = o.colonies.exp.filter(e => e.prov !== p.id);
    sendExpedition(g, p.id, 'strong');
    for (let m = 0; m < 24 && p.owner !== c.id; m++) { tick(g); g.pending.length = 0; }
    const G = c.colonies.gar[p.id];
    const owned = p.owner === c.id && !!G;
    // The player's colony starts held for its yield, with wage labour.
    tick(g); g.pending.length = 0;
    const start = { kind: G.kind, labor: G.labor };
    // Its works: a plantation laid out, worked by the colonized, its goods sold into our market.
    if (!p.buildings.some(b => b.t === 'plantation')) addBuilding(p, 'plantation', 2, false);
    for (const b of p.buildings) { b.own = undefined; }
    p.pops.laborers = Math.max(p.pops.laborers || 0, 5000);
    // No owners live there: the profit goes home.
    p.pops.capitalists = 0; p.pops.landowners = 0;
    ensureLaws(c); c.laws.citizenship = 'equal';
    const refusedBound = !colonyPolicy(g, p.id, 'labor', 'bound').ok;
    for (let m = 0; m < 3; m++) { tick(g); g.pending.length = 0; }
    const wageTaken = G.led.taken, yield0 = G.led.y, remit0 = g.stats.colonyRemit || 0;
    // Plantation labour, once the law allows it: the hands' pay withheld, and the dead.
    c.laws.citizenship = 'restricted';
    const bound = colonyPolicy(g, p.id, 'labor', 'bound'), refusedForced = !colonyPolicy(g, p.id, 'labor', 'forced').ok;
    const taken0 = g.stats.colonyTaken || 0;
    for (let m = 0; m < 6; m++) { tick(g); g.pending.length = 0; }
    const taken = (g.stats.colonyTaken || 0) - taken0, deadBound = (G.dead || {}).bound || 0;
    // Forced labour under a law of persecution: as many as the garrison can guard.
    c.laws.citizenship = 'persecution';
    const forced = colonyPolicy(g, p.id, 'labor', 'forced');
    G.men = Math.max(G.men, 500);
    for (let m = 0; m < 3; m++) { tick(g); g.pending.length = 0; }
    const T = colonyTerms(g, c, p), deadForced = (G.dead || {}).forced || 0;
    // The law changed back: the regime follows it.
    c.laws.citizenship = 'equal';
    const follows = colonyLabor(c, G) === 'wages';
    // Settlers: the home country's peasants come and take land; the people there are pushed off it.
    const share0 = p.cult[c.culture] || 0;
    const kind = colonyPolicy(g, p.id, 'kind', 'settle');
    for (let m = 0; m < 36 && !(G.settlers > 0 && G.pushed > 0); m++) { tick(g); g.pending.length = 0; }
    const settled = { settlers: G.settlers || 0, pushed: G.pushed || 0, share: (p.cult[c.culture] || 0) - share0 };
    // They are the nation's own people: the province they leave loses its own culture's people only, and they bring its faith.
    const src = homeCrowding(g, c, true).p;
    const cnt = (q, k) => q.pop * (q.cult[k] || 0) / Object.values(q.cult).reduce((x, y) => x + y, 0);
    const others = q => Object.keys(src.cult).filter(k => k != c.culture).reduce((x, k) => x + cnt(q, k), 0);
    const pop0 = src ? src.pop : 0, own0 = src ? cnt(src, c.culture) : 0, oth0 = src ? others(src) : 0;
    if (src) settleColony(g, c, p, G);
    const leavers = src ? { left: pop0 - src.pop, own: own0 - cnt(src, c.culture), others: oth0 - others(src), faith: Object.keys(src.rel).every(k => p.rel[k] > 0) } : null;
    // A chartered company: founded with the investors' money, it pays the garrison and keeps the colony's works.
    c.laws.citizenship = 'restricted';
    c.econ.investPool += charterCapital(g, c, p, G) * 2;
    const tr0 = c.treasury;
    const charter = colonyPolicy(g, p.id, 'charter');
    const f = firmById(g, G.co);
    const company = !!f && (f.charter || []).includes(p.id) && G.labor === 'bound';
    const lobby = !!f && firmLawPrefs(f).citizenship && firmLawView(c, f, 'citizenship', 'equal') < 0;
    const playerLabor = !colonyPolicy(g, p.id, 'labor', 'wages').ok;
    for (let m = 0; m < 3; m++) { tick(g); g.pending.length = 0; }
    const paid = G.coPaid || 0;
    const back = deserializeGame(serializeGame(g)), BG = back.countries[c.id].colonies.gar[p.id];
    const saved = BG.co === G.co && BG.kind === 'settle' && BG.dead && BG.dead.bound > 0 && (back.countries[c.id].firms || []).some(x => x.id === G.co && (x.charter || []).includes(p.id));
    const revoke = colonyPolicy(g, p.id, 'revoke');
    const revoked = G.co == null && !(f.charter || []).length && (f.ch.mem || []).some(x => x.k === 'charterRevoked');
    const news = g.log.filter(l => l.text.includes(p.name)).map(l => l.text);
    return { owned, start, refusedBound, wageTaken, yield0, remit: (g.stats.colonyRemit || 0) - remit0, bound: bound.ok, refusedForced, taken, deadBound, forced: forced.ok, T: { forced: T.forced, bound: T.bound, cut: T.cut }, deadForced, follows,
      kind: kind.ok, settled, leavers, yrDead: G.yrDead > 0 && Math.abs((BG.yrDead || 0) - G.yrDead) < 1e-5 * G.yrDead, charter: charter.ok, msg: charter.msg, company, lobby, playerLabor, paid, saved, revoke: revoke.ok, revoked, news, sane: __sane(g) };
  })()`);
  assert(r.owned, 'the land is claimed and garrisoned');
  assert(r.start.kind === 'extract' && r.start.labor === 'wages', 'the player\'s colony starts held for its yield, with wage labour: ' + JSON.stringify(r.start));
  assert(r.refusedBound, 'plantation labour needs a citizenship law that allows it');
  assert(r.yield0 > 0 && r.wageTaken === 0, 'its works yield goods, and wage labour withholds nothing: ' + r.yield0 + ' / ' + r.wageTaken);
  assert(r.remit > 0, 'with no owners living there, the profit goes home');
  assert(r.bound && r.refusedForced, 'restricted citizenship allows plantation labour, not forced labour');
  assert(r.taken > 0 && r.deadBound > 0, 'plantation labour withholds the hands\' pay and kills: ' + r.taken + ' / ' + r.deadBound);
  assert(r.forced && r.T.forced > 0 && r.T.cut > 0 && r.deadForced > 0, 'forced labour under persecution, as far as the garrison can guard, and its dead: ' + JSON.stringify(r.T) + ' ' + r.deadForced);
  assert(r.follows, 'the regime follows the law back to wages');
  assert(r.kind && r.settled.settlers > 0 && r.settled.pushed > 0 && r.settled.share > 0, 'settlers come, take land and push the people off it: ' + JSON.stringify(r.settled));
  assert(r.leavers && r.leavers.left >= 1 && Math.abs(r.leavers.own - r.leavers.left) < 1e-6 * r.leavers.left + 1e-6 && Math.abs(r.leavers.others) < 1e-6 * r.leavers.left + 1e-6 && r.leavers.faith,
    'the settlers are the nation\'s own people, taken out of its culture at home, and bring their province\'s faith: ' + JSON.stringify(r.leavers));
  assert(r.charter && r.company && r.playerLabor, 'a chartered company takes the colony and sets its labour: ' + r.msg);
  assert(r.lobby, 'the company wants the citizenship law that keeps its hands cheap');
  assert(r.paid > 0, 'the company pays for the garrison');
  assert(r.saved && r.yrDead, 'a save keeps the colony\'s choices, its dead (the year\'s toll too) and its company');
  assert(r.revoke && r.revoked, 'the state takes it back, and the company\'s owner remembers');
  assert(r.news.some(t => /gives .* to run at its own cost/.test(t)), 'the news tells it');
  assert(!r.sane.length, 'sane: ' + r.sane.slice(0, 3).join(', '));
});

test('great-power crises (16b): a crisis arises from kin and debts, sides follow stakes, each ending does what it should', () => {
  const r = run(`(() => {
    const out = {};
    // A world with economies and trade running, then a stage set by hand: two great powers and a smaller nation.
    const base = () => {
      const g = createGame('gpc1', { size: 'small', countries: 10 }); ensurePeoples(g); tickPeoples(g);
      for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
      g.wars = []; g.truces = {}; g.crises = []; g.player = -1;
      for (const c of g.countries) { if (!c.alive) continue; c.allies = []; c.overlord = null; c.stability = 60; c.monthsInRegime = 24; }
      g.blocs = [];
      g._gp = null;
      const gp = greatPowers(g), C = g.countries[gp[0]], D = g.countries[gp[1]], G = g.countries[gp[2]];
      const X = g.countries.find(o => o.alive && !gp.includes(o.id) && provincesOf(g, o.id).length >= 3);
      // C's people live in two of X's provinces (a nationalist claim).
      const xp = provincesOf(g, X.id).filter(p => p.id !== X.capital).slice(0, 2);
      for (const p of xp) p.cult = { [C.culture]: 0.7, [X.culture]: 0.3 };
      C.claims = xp.map(p => p.id);
      for (const o of [C, D, G, X]) for (const q of [C, D, G, X]) if (o !== q) setRel(g, o.id, q.id, 0);
      // A contest worth having whatever the world's random path: the challenger no stronger than the protector and
      // the object together, and every army armed as its arsenal plan wants (arms in stages), so men decide.
      C.army = Math.min(C.army, (D.army + X.army) * 1.2);
      for (const o of [C, D, G, X]) { const A = o.econ.arsenal, k = o.army / 1000; A.smallArms = k * ARSENAL.RIFLES; A.artillery = k * ARSENAL.GUNS; A.ammunition = arsenalNeeds(o.army, A).ammo; }
      return { g, C, D, G, X, xp };
    };
    // 1. Causes: the kin claim is a grievance; persecution makes it worse; a default owed to C is one too.
    { const { g, C, X, xp } = base();
      const k = crisisGrievance(g, C, X); out.kin = k && k.cause; out.kinProvs = k && k.provs.length === xp.length;
      X.laws.citizenship = 'persecution'; out.persecutedMore = crisisGrievance(g, C, X).w > k.w;
      C.claims = []; out.none = crisisGrievance(g, C, X) === null;
      chronicle(g, 'default', [X.id, C.id], 0.5, { haircut: 0.5 }); const d = crisisGrievance(g, C, X); out.debt = d && d.cause; }
    // 2. No crisis without a protector: nobody stands behind X.
    { const { g, C, X } = base(); out.noProtector = findProtector(g, C, X, 'kin') === null; }
    // 3. Sides follow stakes: D allied to X protects it; G allied to C stands with C; a lender of X sides by the cause.
    { const { g, C, D, G, X } = base();
      D.allies.push(X.id); X.allies.push(D.id); G.allies.push(C.id); C.allies.push(G.id);
      const P = findProtector(g, C, X, 'kin'); out.protector = P && P.G.id === D.id;
      X.extDebt = X.extDebt || {}; X.extDebt[G.id] = X.gdp * 0.05;
      out.lenderKin = crisisStakes(g, G, C, X, D, 'kin').b.why.some(w => /owes it/.test(w));
      out.lenderDebt = crisisStakes(g, G, C, X, D, 'debt').a.why.some(w => /owes it/.test(w));
      delete X.extDebt[G.id];
      const memC = memoryRelation(g, G.id, C.id), memD = memoryRelation(g, G.id, D.id);
      const cr = openCrisis(g, C, X, D, crisisGrievance(g, C, X));
      out.opened = !!cr && g.crises.length === 1; out.sideA = cr.a.includes(G.id); out.sideB = cr.b.includes(D.id) && cr.b.includes(X.id);
      out.stakeWhy = cr.stakes[G.id] && cr.stakes[G.id].why.some(w => /allied to/.test(w));
      out.records = ['powerCrisis', 'stoodBy', 'stoodAgainst'].every(t => chronicleOf(g, { t }).length > 0);
      out.memory = memoryRelation(g, G.id, C.id) > memC && memoryRelation(g, G.id, D.id) < memD;
      // The same rules for AI choices: a much stronger side stands firm at the deadline, a much weaker one does not.
      { cr.end = null;
        cr.final = true; const army = (c, k) => { c.army *= k; for (const q of ARMS_GOODS) c.econ.arsenal[q] *= k; }; // men and their arms
        army(C, 20); for (const id of cr.b) army(g.countries[id], 0.05);
        // Strength is the question here, so trade is held out of it (in some worlds C trades mostly with D, and
        // that alone would make a conference worth more to it than any war).
        const trade = crisisTrade(g); g._crisisTrade = { m: g.month, pair: new Map(), tot: trade.tot };
        const vA = crisisValues(g, cr, C.id), vB = crisisValues(g, cr, D.id);
        g._crisisTrade = trade;
        out.strongFirm = vA.firm > vA.back && vA.firm > vA.confer; out.weakNotFirm = vB.firm < Math.max(vB.confer, vB.back);
        army(C, 1 / 20); for (const id of cr.b) army(g.countries[id], 20);
        // Weak, a conference would give it nothing: it counts the face that costs, which a strong challenger does not.
        army(C, 0.05); out.emptyConfDear = crisisValues(g, cr, C.id).parts.face > 0 && crisisFace(g, cr, 'a') === 1; army(C, 20);
        // Having stood firm twice in public, backing down costs it more.
        const b0 = crisisValues(g, cr, C.id).back; cr.stands = { [C.id]: 2 }; out.tiedHands = crisisValues(g, cr, C.id).back < b0; cr.stands = {};
      }
      // Saves keep the crisis and its random stream; a save from before crises loads with none.
      const sv = deserializeGame(serializeGame(g)); out.saved = sv.crises.length === 1 && sv.crises[0].a.join() === cr.a.join() && sv.crisisRs === g.crisisRs;
      const old = readSave(serializeGame(g)); delete old.crises; delete old.crisisRs; delete old.nextCrisisId; out.oldSave = deserializeGame(JSON.stringify(old)).crises.length === 0;
    }
    // 4. Endings. A conference settles by strength: the stronger challenger takes the land where its people live, and five years of truce bind the sides.
    { const { g, C, D, X, xp } = base(); D.allies.push(X.id); X.allies.push(D.id);
      const cr = openCrisis(g, C, X, D, crisisGrievance(g, C, X)); C.army *= 20;
      // Weaker, it would get autonomy for its people, and weaker still nothing.
      out.autonomy = crisisTerms(g, cr, 0.5).kind; out.nothing = crisisTerms(g, cr, 0.2).kind;
      const legD = D.legitimacy, legC = C.legitimacy;
      cr.end = null; cr.choice = { [C.id]: 'confer', [D.id]: 'confer' }; cr.next = g.month; cr.final = false; settleStage(g, cr);
      // The protector gave its client's land away: it loses face at home, less than in a back-down, and no back-down is recorded.
      out.confFace = D.legitimacy < legD && C.legitimacy >= legC && chronicleOf(g, { t: 'backDown' }).length === 0;
      out.conf = cr.outcome; out.confCede = cr.terms.kind === 'cede' && xp.every(p => p.owner === C.id);
      out.confTruce = hasTruce(g, C.id, D.id) && hasTruce(g, C.id, X.id); out.cededRec = chronicleOf(g, { t: 'ceded' }).length === 1;
    }
    // A back-down by the protector: it is humiliated and remembered as having abandoned its client, who gives way alone.
    { const { g, C, D, X, xp } = base(); D.allies.push(X.id); X.allies.push(D.id);
      const cr = openCrisis(g, C, X, D, crisisGrievance(g, C, X)); cr.end = null;
      const leg = D.legitimacy;
      cr.choice = { [C.id]: 'firm', [D.id]: 'back' }; cr.next = g.month; settleStage(g, cr);
      out.backB = cr.outcome === 'backDown' && cr.by === D.id; out.backBLeg = D.legitimacy < leg; out.backBWound = D.wound && D.wound.by.includes(C.id);
      out.backBLand = xp.some(p => p.owner === C.id) || cr.terms.kind === 'autonomy';
      out.abandoned = chronicleOf(g, { t: 'abandoned' }).length === 1 && memoryRelation(g, D.id, X.id) < 0; }
    // A back-down by the challenger: the demand is dropped, a free press makes it dearer, and it may not attack the object for a while.
    { const run1 = press => { const { g, C, D, X, xp } = base(); D.allies.push(X.id); X.allies.push(D.id); C.laws.press = press;
        const cr = openCrisis(g, C, X, D, crisisGrievance(g, C, X)); cr.end = null; C.legitimacy = 60;
        cr.choice = { [C.id]: 'back', [D.id]: 'firm' }; cr.next = g.month; settleStage(g, cr);
        return { ok: cr.outcome === 'backDown' && cr.by === C.id && xp.every(p => p.owner === X.id) && hasTruce(g, C.id, X.id), lost: 60 - C.legitimacy }; };
      const free = run1('free'), banned = run1('banned');
      out.backA = free.ok; out.pressCost = free.lost > banned.lost && banned.lost > 0; }
    // War: the challenger declares war on the object and the powers that took sides are in it from the start.
    { const { g, C, D, G, X } = base(); D.allies.push(X.id); X.allies.push(D.id); G.allies.push(C.id); C.allies.push(G.id);
      const cr = openCrisis(g, C, X, D, crisisGrievance(g, C, X)); cr.end = null;
      cr.choice = { [C.id]: 'firm', [D.id]: 'firm' }; cr.final = true; cr.next = g.month; settleStage(g, cr);
      const w = g.wars.find(x => x.id === cr.war);
      out.war = cr.outcome === 'war' && !!w && w.a.includes(C.id) && w.a.includes(G.id) && w.b.includes(X.id) && w.b.includes(D.id) && w.crisis === cr.id; }
    // The player: as the protector they are asked at each stage, and the stage waits for their answer.
    { const { g, C, D, X } = base(); D.allies.push(X.id); X.allies.push(D.id); g.player = D.id;
      const cr = openCrisis(g, C, X, D, crisisGrievance(g, C, X)); cr.end = null;
      out.asked = g.pending.some(p => p.type === 'powerCrisis' && p.role === 'lead' && p.crisis === cr.id);
      g.month = cr.next; tickCrisis(g, cr); out.waits = cr.end == null && cr.stage === 0;
      const item = g.pending.find(p => p.type === 'powerCrisis' && p.role === 'lead');
      cr.choice[C.id] = 'confer'; cr.heat = 80; resolveCrisisChoice(g, item, 'confer'); out.playerConf = cr.outcome === 'conference'; }
    // The player as a challenger who lets the grievance rest is not asked about it again for a while.
    { const { g, C, D, X } = base(); D.allies.push(X.id); X.allies.push(D.id); g.player = C.id;
      // A bold challenger, so that it would be asked often.
      C.revanchism = 0.6; C.army = Math.max(C.army, (X.army + D.army) * 3);
      const asks = () => { let n = 0; for (let i = 0; i < 60; i++) { g.pending.length = 0; offerPlayerDemand(g, C); n += g.pending.some(p => p.type === 'powerCrisis' && p.object === X.id) ? 1 : 0; } return n; };
      out.restBefore = asks();
      resolveCrisisChoice(g, { type: 'powerCrisis', role: 'demand', object: X.id, protector: D.id, cause: 'kin' }, 'rest');
      out.restQuiet = asks() === 0;
      g.month += GPCRISIS.REST; out.restAgain = asks() > 0; }
    return out;
  })()`);
  assert(r.kin === 'kin' && r.kinProvs, 'kin across the border is a grievance: ' + JSON.stringify(r));
  assert(r.persecutedMore, 'persecution makes the kin grievance weigh more');
  assert(r.none, 'no claim, no default: no grievance');
  assert(r.debt === 'debt', 'a default owed to a great power is a grievance');
  assert(r.noProtector, 'with no power behind the smaller nation, there is no crisis');
  assert(r.protector, 'an ally of the smaller nation stands behind it');
  assert(r.lenderKin && r.lenderDebt, 'a lender wants its debtor whole in a kin dispute, and paid in a debt dispute');
  assert(r.opened && r.sideA && r.sideB && r.stakeWhy, 'sides follow alliances, with the reasons kept: ' + JSON.stringify(r));
  assert(r.records && r.memory, 'the sides taken are in the chronicle and diplomatic memory reads them');
  assert(r.strongFirm && r.weakNotFirm, 'a much stronger side stands firm at the deadline, a much weaker one does not');
  assert(r.saved && r.oldSave, 'saves keep crises; old saves load with none');
  assert(r.restBefore > 0 && r.restQuiet && r.restAgain, 'a grievance the player lets rest is not raised again until the quiet years are over: ' + JSON.stringify(r));
  assert(r.conf === 'conference' && r.confCede && r.confTruce && r.cededRec, 'a conference gives the stronger challenger the land where its people live and binds the sides to peace: ' + JSON.stringify(r));
  assert(r.autonomy === 'autonomy' && r.nothing === 'none', 'weaker, autonomy; weaker still, nothing');
  assert(r.confFace, 'a conference that gives a side little costs it face at home, though no back-down is recorded: ' + JSON.stringify(r));
  assert(r.tiedHands, 'standing firm in public makes a later back-down dearer: ' + JSON.stringify(r));
  assert(r.emptyConfDear, 'a weak challenger counts the face a conference that gives it nothing would cost: ' + JSON.stringify(r));
  assert(r.backB && r.backBLeg && r.backBWound && r.backBLand && r.abandoned, 'a protector that backs down pays for it and its client gives way: ' + JSON.stringify(r));
  assert(r.backA && r.pressCost, 'a challenger that backs down drops its demand, and a free press makes it dearer: ' + JSON.stringify(r));
  assert(r.war, 'war: both coalitions formed from the start');
  assert(r.asked && r.waits && r.playerConf, 'the player leads their side: asked, waited for, and their choice counts');
});

test('social-reform laws, step 2: health care and schooling set floors, who is cared for and how far literacy can reach', () => {
  const r = run(`(() => { const g = createGame('social2', { size: 'small', countries: 6 }); setPlayer(g, 0); const c = g.countries[0];
    for (let i = 0; i < 13; i++) { tick(g); g.pending.length = 0; }
    const allPresets = Object.keys(LAW_PRESETS).every(k => LAW_CATS.healthcare.opts[LAW_PRESETS[k].healthcare] && LAW_CATS.schooling.opts[LAW_PRESETS[k].schooling]);
    const presets = LAW_PRESETS.democracy.healthcare + '/' + LAW_PRESETS.democracy.schooling + ' ' + LAW_PRESETS.absMonarchy.healthcare + '/' + LAW_PRESETS.absMonarchy.schooling;
    // Floors follow the laws.
    const floors = ['private', 'insurance', 'public'].map(o => { c.laws.healthcare = o; return spendFloor(c, 'health'); }).concat(['church', 'primary', 'secondary'].map(o => { c.laws.schooling = o; return spendFloor(c, 'education'); }));
    // Who is cared for: under private care the poor get less than the rich; under a public service alike.
    // (The care the state bought, 14m step 2: read here without what each class pays a doctor for itself.)
    c.policy.health = 3;
    const C0 = c.econ.care; c.econ.care = Object.assign({}, C0, { priv: zeroPops() });
    c.laws.healthcare = 'private'; const privP = healthCareOf(c, 'peasants'), privC = healthCareOf(c, 'capitalists');
    c.laws.healthcare = 'insurance'; const insW = healthCareOf(c, 'workers'), insP = healthCareOf(c, 'peasants');
    c.laws.healthcare = 'public'; const pubP = healthCareOf(c, 'peasants'), pubC = healthCareOf(c, 'capitalists');
    // Below the floor: only the care the budget buys (nothing more is lost), and the workers count it against us.
    const pA = Object.assign({}, c.policy, { health: 3 }), pB = Object.assign({}, c.policy, { health: 0.5 });
    const wA = interestTargets(g, c, pA).ft.workers, wB = interestTargets(g, c, pB).ft.workers;
    // Below the floor the care is what the budget bought, no less: under a public service everyone gets the state's share.
    c.policy.health = 0.5; const shortP = healthCareOf(c, 'peasants') / careIndex(c.econ.care.pub); c.policy.health = 3;
    c.econ.care = C0;
    // Schooling: the ceiling on literacy; the schools are the education budget.
    c.policy.education = 5;
    const lit = ['church', 'primary', 'secondary'].map(o => { c.laws.schooling = o; return literacyTarget(c, 0.97); });
    c.laws.schooling = 'secondary';
    const iA = interestTargets(g, c, Object.assign({}, c.policy, { education: 5 })).ft.intelligentsia, iB = interestTargets(g, c, Object.assign({}, c.policy, { education: 1 })).ft.intelligentsia;
    c.policy.education = 5;
    // The liberal movement asks for the next schooling rung under free elections; the clergy's demand is met by church schools.
    const free = GOVS[c.gov].elections === 'free';
    c.laws.schooling = 'church'; const sd = schoolDemand(c), clerMet = MOVEMENTS.clerical.demand.met(c);
    c.laws.schooling = 'secondary'; const sdTop = schoolDemand(c);
    c.flags.clericalSchools = true; c.laws.schooling = 'church'; enactLaw(g, c, 'schooling', 'primary'); const flagCleared = !c.flags.clericalSchools;
    // The labor movement asks for health care once pensions and insurance are at the top.
    c.laws.pensions = 'state'; c.laws.unemployment = 'generous'; c.laws.healthcare = 'private'; c.laws.hours = 'eight'; c.laws.childLabor = 'banned'; const ld = laborDemand(c);
    // An AI government lifts health and education to the floors its laws set.
    // With lenders willing (the deficit rule held off), so the floor-keeping is what is measured.
    const a = g.countries[1]; a.laws.healthcare = 'public'; a.laws.schooling = 'secondary'; a.policy.health = 0.3; a.policy.education = 1; a.treasury = Math.abs(a.treasury);
    const room = deficitRoom; deficitRoom = () => 1;
    // Its laws held in place: the test is about the floors a law sets, not about whether the AI keeps the law.
    // Its debts paid off each month too: a debt crisis lets it cut below the floors (tested below), and whether one
    // comes within four years depends on this world's path.
    for (let i = 0; i < 48; i++) { a.laws.healthcare = 'public'; a.laws.schooling = 'secondary'; a.treasury = Math.max(0, a.treasury); if (a.debt) a.debt.crisis = 0; tick(g); g.pending.length = 0; }
    deficitRoom = room;
    const aiH = a.alive ? a.policy.health : 99, aiE = a.alive ? a.policy.education : 99;
    // Under the deficit rule, outside a debt crisis, cuts stop at the floors.
    a.policy.health = 2.6; a.debt = a.debt || {}; a.debt.crisis = 0; const nb = a.budget; a.budget = Object.assign({}, nb, { net: -(a.gdpNom || a.gdp) * 0.5 }); const rc = g.rng.chance; g.rng.chance = () => true;
    aiPolicy(g, a); g.rng.chance = rc; const cutH = a.policy.health; a.budget = nb;
    const outlook = socialLawOutlook(c, 'healthcare', 'public') + ' | ' + socialLawOutlook(c, 'schooling', 'secondary');
    const saved = deserializeGame(serializeGame(g));
    return { allPresets, presets, floors, privP, privC, insW, insP, pubP, pubC, wA, wB, shortP, lit, iA, iB, free, sd, clerMet, sdTop, flagCleared, ld: ld && ld.cat + ':' + ld.opt, aiH, aiE, cutH, outlook,
      kept: saved.countries[0].laws.healthcare === c.laws.healthcare && saved.countries[0].laws.schooling === c.laws.schooling, bad: __sane(g) };
  })()`);
  assert(r.allPresets && r.presets === 'public/secondary private/church', 'presets by regime: ' + JSON.stringify(r));
  assert(r.floors.join() === '0,1.2,2.5,0,2.5,4', 'floors follow the laws: ' + JSON.stringify(r.floors));
  assert(r.privP < r.privC * 0.5 && r.insW > r.insP && Math.abs(r.pubP - r.pubC) < 1e-9 && r.pubP > r.privP, 'who is cared for follows the law: ' + JSON.stringify(r));
  assert(r.wB < r.wA - 4 && Math.abs(r.shortP - 1) < 1e-9, 'below the floor care is what the budget buys, no less, and the workers mind: ' + JSON.stringify(r));
  assert(r.lit[0] === 0.6 && r.lit[1] === 0.9 && r.lit[2] === 0.97, 'the schooling law caps literacy: ' + JSON.stringify(r.lit));
  assert(r.iB < r.iA - 10, 'schools below their floor anger the intelligentsia: ' + JSON.stringify(r));
  assert(r.sd === 'primary' && r.sdTop === null && r.clerMet && r.flagCleared, 'the liberal and clerical demands follow the schooling law: ' + JSON.stringify(r));
  assert(r.ld === 'healthcare:insurance', 'the labor movement asks for health care next: ' + JSON.stringify(r));
  assert(r.aiH >= 2.5 * 0.95 && r.aiE >= 4 * 0.95, 'an AI government pays the floors its laws set: ' + JSON.stringify(r));
  assert(r.cutH >= 2.5 - 1e-9 && r.cutH <= 2.6, 'outside a debt crisis an AI government cuts down to the floor, not below it: ' + JSON.stringify(r));
  assert(/% of GDP/.test(r.outlook) && /Literacy could reach/.test(r.outlook), 'the law cards say what they promise and cost: ' + r.outlook);
  assert(r.kept && !r.bad.length, 'saves keep the laws, and the world stays sane: ' + JSON.stringify(r));
});

test("the state's services (14m step 2): the health budget hires the practices' doctors, the administration hires officials that control reads", () => {
  const r = run(`(() => {
    const g = createGame('state-services', { size: 'small', countries: 6 });
    for (let i = 0; i < 13; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries.filter(x => x.alive).sort((a, b) => b.pop - a.pop)[0], E = c.econ;
    setPlayer(g, c.id);
    // The health line buys the Doctors service from the practices (as much as the month's price paid for), and no
    // longer pays the clerks a flat wage: the clerks' state pay is the schools' alone.
    const bought = E.govQ.medicine * E.prices.medicine / Math.max(1e-9, E.gov.health);
    const sp = typeof schoolPay === 'function' ? schoolPay(c) : null;
    const clerkWant = sp ? (sp.budget * (E.realWage || 1) + sp.clerks) : E.gov.education * 0.7 * (E.realWage || 1);
    const clerkPay = E.govWagePC.clerks * E.N.clerks / Math.max(1e-9, clerkWant);
    // Care given: the state's share and what each class pays for, in health workers' time; the rich buy more.
    const care = E.care, privRich = care.priv.capitalists, privPoor = care.priv.peasants;
    const both = healthCareOf(c, 'workers');
    const C0 = E.care; E.care = Object.assign({}, C0, { priv: zeroPops() }); const pubOnly = healthCareOf(c, 'workers');
    E.care = Object.assign({}, C0, { pub: 0, priv: zeroPops() }); const none = healthCareOf(c, 'workers');
    // One death rate reads it: fewer die where more care is given.
    const p = provincesOf(g, c.id).sort((a, b) => b.pop - a.pop)[0];
    const dNone = naturalGrowth(p, 1, c, null, 'workers').death; E.care = C0; const dBoth = naturalGrowth(p, 1, c, null, 'workers').death;
    // The officials: the pool paid out is the administration's and police's pay, all of it, to those at their posts.
    let paid = 0, serving = 0, posts = 0;
    for (const q of provincesOf(g, c.id)) { if (!q.pops) continue; paid += officialsPayAt(E, q, q.pops.officials); serving += q._offServing || 0; posts += q._offPosts || 0; }
    const postsMatch = Math.abs(posts - E.offPosts) / E.offPosts, paidMatch = Math.abs(paid - E.offPool) / E.offPool;
    const A = officialsAt(c, p), readsServing = A.serving === p._offServing;
    // Over a year: a bigger health budget buys more care, a bigger police and administration budget more posts.
    const save = serializeGame(g);
    const runYear = (health, police) => { const h = deserializeGame(save); const d = h.countries[c.id]; d.policy.health = health; d.policy.police = police;
      for (let i = 0; i < 12; i++) { d.policy.health = health; d.policy.police = police; tick(h); h.pending.length = 0; }
      return { pub: d.econ.care.pub, posts: d.econ.offPosts, practices: provincesOf(h, d.id).reduce((s, q) => s + q.buildings.filter(b => b.t === 'practice').reduce((a, b) => a + b.level, 0), 0), sane: __sane(h) };
    };
    const lo = runYear(0.5, 0.5), hi = runYear(5, 6);
    const kept = deserializeGame(save).countries[c.id].econ;
    // A save from before: the doctors the budget now hires get practices laid down where the townspeople are.
    const lv = h => provincesOf(h, c.id).reduce((s, q) => s + q.buildings.filter(b => b.t === 'practice').reduce((a, b) => a + b.level, 0), 0);
    const lv0 = lv(g), pay0 = E.offPay; delete E.offPay; const oldSave = deserializeGame(serializeGame(g)); E.offPay = pay0;
    const seeded = lv(oldSave) - lv0;
    return { bought, clerkPay, privRich, privPoor, both, pubOnly, none, dNone, dBoth, postsMatch, paidMatch, readsServing, serving, lo, hi,
      kept: !!(kept.care && kept.offPay > 0), seeded, bad: __sane(g) };
  })()`);
  assert(r.bought > 0.8 && r.bought < 1.25, 'the health budget buys the doctors\' work: ' + JSON.stringify(r));
  assert(Math.abs(r.clerkPay - 1) < 0.01, 'the clerks\' state pay no longer carries the health budget: ' + JSON.stringify(r));
  assert(r.privRich > r.privPoor, 'the rich pay for more of a doctor\'s time than the peasants: ' + JSON.stringify(r));
  assert(r.both > r.pubOnly && r.pubOnly > r.none && r.none === 0, 'care reads the state\'s doctors and the people\'s own: ' + JSON.stringify(r));
  assert(r.dBoth < r.dNone, 'one death rate: fewer die where care is given: ' + JSON.stringify(r));
  assert(r.postsMatch < 1e-6 && r.paidMatch < 1e-6 && r.serving > 0, 'the posts the pay buys are spread over the provinces and their pay is paid in full to those at them: ' + JSON.stringify(r));
  assert(r.readsServing, 'control reads the officials at their posts');
  assert(r.hi.pub > r.lo.pub * 1.5 && r.hi.practices >= r.lo.practices, 'a bigger health budget buys more care: ' + JSON.stringify(r));
  assert(r.hi.posts > r.lo.posts * 1.3, 'a bigger police and administration budget pays for more posts: ' + JSON.stringify(r));
  assert(r.kept, 'saves keep the care given and the officials\' pay');
  assert(r.seeded > 0, 'an old save gets practices for the doctors the budget now hires: ' + JSON.stringify(r));
  assert(!r.bad.length && !r.lo.sane.length && !r.hi.sane.length, 'sane: ' + r.bad.concat(r.lo.sane, r.hi.sane).join(', '));
});

test('social reforms step 3: working hours spread the work, child labor leaves the works for school', () => {
  const r = run(`(() => {
    // World 'work-laws-2' (December 13, 2026; was 'work-laws-1'): in '-1' the 24-month twins' pay per worker came out
    // even once sea carriage changed (merchant fleets, 14o step 3), while '-2' and '-3' show the law's effect on main and since.
    const g = createGame('work-laws-2', { size: 'small', countries: 8 });
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const out = {};
    out.allPresets = Object.keys(LAW_PRESETS).every(k => LAW_CATS.hours.opts[LAW_PRESETS[k].hours] && LAW_CATS.childLabor.opts[LAW_PRESETS[k].childLabor]);
    out.presets = LAW_PRESETS.democracy.hours + '/' + LAW_PRESETS.democracy.childLabor + ' ' + LAW_PRESETS.absMonarchy.hours + '/' + LAW_PRESETS.absMonarchy.childLabor;
    // A save from before the laws: the day and the children the works were staffed for, whatever the regime.
    const old = { gov: 'democracy', laws: { head: 'elected' } }; ensureLaws(old); out.old = old.laws.hours + '/' + old.laws.childLabor + '/' + old.laws.pensions;
    // The day: tired hours make less, so a shorter day needs more hands, but not in proportion.
    out.yield = [8, 10, 12].map(dayYield);
    const any = g.countries.find(c => c.alive);
    out.hands = ['unlimited', 'ten', 'eight'].map(o => hoursHands(any, o));
    out.free = ['unlimited', 'ten', 'eight'].map(o => hoursFree(any, o));
    // A nation with factories and peasants to hire, picked by what it has, not by its place in the list.
    const withWorks = c => c.alive && provincesOf(g, c.id).some(p => p.buildings.some(b => jobsOf(b).workers) && p.pops.workers > 100);
    const c = g.countries.filter(withWorks).sort((a, b) => b.econ.popType.workers - a.econ.popType.workers)[0];
    const prov = provincesOf(g, c.id).filter(p => p.pops.workers > 100).sort((a, b) => b.pops.workers - a.pops.workers)[0];
    // The places in the works need more heads on a shorter day and with the children at school.
    const J = (h, k) => { c.laws.hours = h; c.laws.childLabor = k; return provinceJobs(c, prov); };
    const jTen = J('ten', 'restricted'), jEight = J('eight', 'restricted'), jLong = J('unlimited', 'restricted'), jBan = J('ten', 'banned'), jKids = J('ten', 'allowed');
    out.jobs = [jEight.workers / jTen.workers, jLong.workers / jTen.workers, (jEight.capitalists + jEight.landowners + jEight.officials) / (jTen.capitalists + jTen.landowners + jTen.officials), jBan.workers / jTen.workers, jKids.workers / jTen.workers, jBan.clerks / jTen.clerks];
    out.yg = yearGroupOf(prov, c);
    out.childHands = ['allowed', 'restricted', 'banned'].map(o => childHands(c, out.yg, o));
    out.schooling = ['allowed', 'restricted', 'banned'].map(o => childSchooling(c, prov, o));
    // The same world played three ways, every nation held at one option: the law is the only difference.
    const save = serializeGame(g);
    const play = (cat, o, months, tweak) => {
      const w = deserializeGame(save);
      const hold = () => { for (const x of w.countries) if (x.alive) { ensureLaws(x); x.laws.hours = 'ten'; x.laws.childLabor = 'restricted'; x.laws[cat] = o; if (x.reform && (x.reform.cat === 'hours' || x.reform.cat === 'childLabor')) x.reform = null; } };
      // The world as it stands under the standard day first, so the change of law is the month's only news.
      hold(); if (tweak) tweak();
      for (let i = 0; i < months; i++) { hold(); tick(w); w.pending.length = 0; }
      const A = w.countries.filter(x => x.alive), sum = f => A.reduce((s, x) => s + f(x), 0);
      let wb = 0, lv = 0, lit = 0, pop = 0, staffed = 0, places = 0;
      for (const p of w.world.provinces) { if (p.owner < 0) continue; lit += p.lit * p.pop; pop += p.pop; for (const b of p.buildings) { wb += (b.wb || 0) * b.level; lv += b.level; staffed += b.level * b.active * (b.staff == null ? 1 : b.staff); places += b.level * b.active; } }
      const N = t => sum(x => x.econ.popType[t]);
      return { heads: sum(x => x.econ.workHeads), wb: wb / lv, lit: lit / pop, staff: staffed / places, peasants: N('peasants'), wage: N('workers') + N('laborers') + N('clerks'),
        incW: sum(x => x.econ.incType.workers * x.econ.popType.workers) / N('workers'), solW: sum(x => x.econ.solType.workers * x.econ.popType.workers) / N('workers'),
        jobless: sum(x => x.econ.unempType.workers + x.econ.unempType.laborers + x.econ.unempType.clerks), kids: sum(x => x.econ.kidsYear), bad: __sane(w), hh: A[0].econ.hoursHands, game: w };
    };
    const base1 = play('hours', 'ten', 1), eight1 = play('hours', 'eight', 1), long1 = play('hours', 'unlimited', 1);
    out.payHolds = [eight1.wb / base1.wb, long1.wb / base1.wb];
    const base = play('hours', 'ten', 24), eight = play('hours', 'eight', 24), long = play('hours', 'unlimited', 24);
    out.spread = [eight.heads / base.heads, long.heads / base.heads, eight.peasants / base.peasants, long.peasants / base.peasants, eight.incW / base.incW, long.incW / base.incW, eight.staff, base.staff];
    // The free hours themselves: the same month with and without them counted.
    const sol0 = WORK_HOURS.SOL; WORK_HOURS.SOL = 0; const noTime = play('hours', 'eight', 1); WORK_HOURS.SOL = sol0;
    out.time = eight1.solW - noTime.solW;
    // Children: banned against allowed, the same world.
    // Within months the works hire grown hands for the children; over years more children learn to read.
    const kids6 = play('childLabor', 'allowed', 6), none6 = play('childLabor', 'banned', 6);
    const kids = play('childLabor', 'allowed', 36), none = play('childLabor', 'banned', 36);
    out.kids = [kids.kids, none6.wage / kids6.wage, none6.peasants / kids6.peasants, none.lit - kids.lit];
    out.saved = eight.hh === hoursHands({ laws: { hours: 'eight' } }) && deserializeGame(serializeGame(eight.game)).countries.find(x => x.alive).econ.hoursHands === eight.hh;
    // The labor movement asks for the day first, then the children, then its other laws.
    const ladder = [];
    for (const [h, k, pn] of [['unlimited', 'allowed', 'none'], ['ten', 'allowed', 'none'], ['ten', 'restricted', 'none'], ['ten', 'restricted', 'contributory'], ['eight', 'banned', 'state']]) {
      c.laws.hours = h; c.laws.childLabor = k; c.laws.pensions = pn; c.laws.unemployment = pn === 'state' ? 'generous' : pn === 'contributory' ? 'basic' : 'none'; c.laws.healthcare = pn === 'state' ? 'public' : pn === 'contributory' ? 'insurance' : 'private';
      const d = laborDemand(c); ladder.push(d ? d.cat + ':' + d.opt : 'welfare');
    }
    out.ladder = ladder;
    c.laws.hours = 'ten'; c.laws.childLabor = 'allowed'; c.laws.pensions = 'none'; c.laws.unemployment = 'none'; c.laws.healthcare = 'private'; c.reform = null;
    out.cost = laborDemandCost(c); out.demand = demandText(c, 'labor'); enactDemand(g, c, 'labor'); out.after = c.laws.childLabor;
    // Business resists: a firm that hires wage hands is against the shorter day and the ban, and the cards say what would happen.
    c.laws.hours = 'ten'; c.laws.childLabor = 'restricted';
    const f = (c.firms || []).find(x => !x.board && x.sector !== 'Agriculture' && firmStake(x, 'hours') > 0.1);
    out.firm = f ? [firmLawView(c, f, 'hours', 'eight'), firmLawView(c, f, 'hours', 'unlimited'), firmLawView(c, f, 'childLabor', 'banned')] : null;
    out.fx = [lawPreference(c, 'hours', 'eight', 'workers'), lawPreference(c, 'hours', 'eight', 'business'), lawPreference(c, 'childLabor', 'banned', 'business')];
    out.support = ['unlimited', 'eight'].map(o => lawSupport(g, c, 'hours', o)).concat(['allowed', 'banned'].map(o => lawSupport(g, c, 'childLabor', o)));
    out.cards = [socialLawOutlook(c, 'hours', 'eight'), socialLawOutlook(c, 'hours', 'unlimited'), socialLawOutlook(c, 'childLabor', 'banned'), socialLawOutlook(c, 'childLabor', 'allowed'), socialLawOutlook(c, 'hours', 'ten')];
    const O = workLawOutlook(c, 'hours', 'eight'); out.outlook = [O.extra / O.heads, O.short >= 0 && O.lost >= 0 && O.lost < 1];
    out.bad = base.bad.concat(eight.bad, long.bad, kids.bad, none.bad);
    return out;
  })()`);
  assert(r.allPresets && r.presets === 'eight/banned unlimited/allowed', 'presets by regime: ' + JSON.stringify(r.presets));
  assert(r.old === 'ten/restricted/state', 'an old save keeps the day its works were staffed for, and its regime\'s other laws: ' + r.old);
  assert(r.yield[0] === 8 && Math.abs(r.yield[1] - 9.3) < 1e-9 && Math.abs(r.yield[2] - 10) < 1e-9, 'the tired hours make less: ' + r.yield);
  assert(r.hands[1] === 1 && Math.abs(r.hands[2] - 9.3 / 8) < 1e-9 && Math.abs(r.hands[0] - 0.93) < 1e-9 && r.free.join() === '-2,0,2', 'hands needed and free hours follow the day: ' + JSON.stringify(r));
  assert(Math.abs(r.jobs[0] - 9.3 / 8) < 1e-9 && Math.abs(r.jobs[1] - 0.93) < 1e-9 && Math.abs(r.jobs[2] - 1) < 1e-9, 'the works need more hands on a shorter day, the owners and officials are no more: ' + r.jobs);
  assert(r.yg > 0.004 && r.yg < 0.04 && r.childHands[0] > 1 && r.childHands[1] === 1 && r.childHands[2] < 1 && Math.abs(r.childHands[0] - (1 + r.yg * 1.5)) < 1e-9, 'the children are counted from the births, half a hand each: ' + JSON.stringify([r.yg, r.childHands]));
  assert(r.jobs[3] > 1.004 && r.jobs[4] < 0.996 && Math.abs(r.jobs[5] - 1) < 1e-9, 'with the children out the works need more grown hands; the clerks\' children were never there: ' + r.jobs);
  assert(r.schooling[0] < r.schooling[1] && r.schooling[1] < 1 && r.schooling[2] === 1, 'school years lost to work: ' + r.schooling);
  assert(r.payHolds[0] > 1.08 && r.payHolds[0] < 9.3 / 8 + 0.01 && r.payHolds[1] < 0.97, 'the day\'s pay holds when the law changes: ' + r.payHolds);
  assert(r.spread[0] > 1.06 && r.spread[1] < 0.97 && r.spread[2] < r.spread[3], 'a shorter day spreads the work over more hands, drawn from the land: ' + r.spread);
  assert(r.spread[4] < 0.97 && r.spread[5] > r.spread[4], 'the same pay shared among more hands: ' + r.spread);
  assert(r.time > 2 && r.time <= 4 + 1e-9, 'the free hours count in the living standard of those at work: ' + r.time);
  assert(r.kids[0] > 0 && r.kids[1] > 1.002 && r.kids[2] < 1 && r.kids[3] > 0.001, 'with the children at school the works hire grown hands and more children learn to read: ' + r.kids);
  assert(r.saved, 'the nation remembers the day its pay was set for, in saves too');
  assert(r.ladder.join() === 'hours:ten,childLabor:restricted,pensions:contributory,hours:eight,welfare', 'the labor movement\'s ladder: ' + r.ladder);
  assert(r.cost >= 0 && Number.isFinite(r.cost) && /child labor restricted/.test(r.demand) && r.after === 'restricted', 'its demand is the next rung and meeting it enacts it: ' + JSON.stringify([r.cost, r.demand, r.after]));
  assert(!r.firm || (r.firm[0] < 0 && r.firm[1] > 0 && r.firm[2] < 0), 'firms that hire hands are against the shorter day and the ban: ' + r.firm);
  assert(r.fx[0] > 0 && r.fx[1] < 0 && r.fx[2] < 0 && r.support.every(x => x >= 0 && x <= 1), 'workers for, business against, and support is counted like any law\'s: ' + JSON.stringify([r.fx, r.support]));
  assert(/8 hours/.test(r.cards[0]) && /more hands/.test(r.cards[0]) && /fewer hands/.test(r.cards[1]) && /children/.test(r.cards[2]) && /school years/.test(r.cards[2]) && /more children/.test(r.cards[3]) && r.cards[4] === null, 'the cards say what the laws would do: ' + JSON.stringify(r.cards));
  assert(Math.abs(r.outlook[0] - (9.3 / 8 - 1)) < 1e-9 && r.outlook[1], 'the outlook counts the hands: ' + r.outlook);
  assert(!r.bad.length, 'the worlds stay sane: ' + JSON.stringify(r.bad));
});

test("what changed in other nations: every living nation's report, kept apart from the player's and changing nothing (14h step 5)", () => {
  const r = run(`(() => {
    const play = off => {
      const g = createGame('others1', { size: 'small', countries: 8 }); setPlayer(g, 0);
      const was = globalThis.tickOtherChanges;
      if (off) globalThis.tickOtherChanges = () => {};
      try { for (let i = 0; i < 30; i++) { tick(g); g.pending.length = 0; } } finally { globalThis.tickOtherChanges = was; }
      return g;
    };
    const g = play(false), h = play(true);
    const strip = x => JSON.stringify(x, (k, v) => typeof v === 'function' ? undefined : v);
    const others = g.countries.filter(o => o.alive && o.id !== g.player);
    const reps = others.map(o => changesOf(g, o.id));
    const items = reps.reduce((t, ms) => t + ms.reduce((a, m) => a + m.items.length, 0), 0);
    const kept = reps.every(ms => ms.length <= CHANGES.OTHERS_KEEP && ms.every(m => m.items.length <= CHANGES.OTHERS_SHOW));
    const latestFirst = reps.every(ms => ms.every((m, i) => i === 0 || ms[i - 1].m > m.m));
    const withCauses = reps.some(ms => ms.some(m => m.items.some(it => it.causes && it.causes.length)));
    const sample = (reps.find(ms => ms.some(m => m.items.length)) || [{ items: [] }]).find(m => m.items.length);
    // The same world played without following the others: the same game and the same report for the player.
    const same = strip(g.countries) === strip(h.countries) && strip(g.changes) === strip(h.changes);
    // Not saved: a loaded game starts the others' reports again.
    const L = deserializeGame(serializeGame(g));
    return { n: others.length, offWorked: !h._changesOf, items, kept, latestFirst, withCauses, same, mine: changesOf(g, g.player).length, loaded: !L._changesOf, text: sample && sample.items[0].text };
  })()`);
  assert(r.items > 0, 'other nations have changes to report: ' + JSON.stringify(r));
  assert(r.kept && r.latestFirst, 'each keeps a few months, the latest first: ' + JSON.stringify(r));
  assert(r.withCauses, 'and says why: ' + JSON.stringify(r));
  assert(r.offWorked && r.same, "following other nations changes nothing in the game or in the player's own report: " + JSON.stringify(r));
  assert(r.mine > 0, "changesOf reads the player's own report too");
  assert(r.loaded, 'the others\' reports are not saved');
});

test('what changed and why: monthly reports with causes, read-only on the game, anchors kept in saves', () => {
  const r = run(`(() => {
    const play = off => {
      const g = createGame('changes-1', { size: 'small', countries: 8 });
      setPlayer(g, 0);
      const keep = tickChanges; if (off) tickChanges = () => {};
      for (let m = 0; m < 30; m++) { tick(g); g.pending.length = 0; }
      tickChanges = keep;
      return g;
    };
    const on = play(false), off = play(true);
    const sig = g => g.countries.map(c => [c.stability, c.approval, c.gdp, c.treasury].map(v => v.toFixed(6)).join()).join('|');
    const C = on.changes, items = C.months.flatMap(x => x.items);
    const saved = deserializeGame(serializeGame(on));
    return {
      same: sig(on) === sig(off), months: C.months.length, items: items.length,
      texts: items.every(it => typeof it.text === 'string' && it.text.length > 10 && it.short != null && CHANGE_CATS[it.cat]),
      withCauses: items.filter(it => it.causes.length).length,
      ordered: C.months.every(x => x.items.every((it, i) => i === 0 || x.items[i - 1].size >= it.size)),
      anchorsMove: items.every(it => it.since < C.months.find(x => x.items.includes(it)).m),
      kept: saved.changes && saved.changes.player === 0 && Object.keys(saved.changes.anchors).length === Object.keys(C.anchors).length,
      latest: !!latestChanges(on) || on.changes.months[on.changes.months.length - 1].m !== on.month,
      delta: monthDelta(on.countries[0], 'approval') !== null,
    };
  })()`);
  assert(r.same, 'the report changes nothing in the game: ' + JSON.stringify(r));
  assert(r.months === 24 && r.items >= 15 && r.texts, 'the months have reports with sentences: ' + JSON.stringify(r));
  assert(r.withCauses >= r.items * 0.3, 'many changes name their causes: ' + JSON.stringify(r));
  assert(r.ordered && r.anchorsMove, 'the largest changes come first, each measured from an earlier month: ' + JSON.stringify(r));
  assert(r.kept && r.latest && r.delta, 'saves keep where each measure was last reported; the latest and the month\'s move are readable: ' + JSON.stringify(r));
});

test('production methods (14j steps 1-2): hand or machine, owners retool where it pays, and the laid-off are the jobless', () => {
  const r = run(`(() => {
    const heads = j => Object.values(j).reduce((a, x) => a + x, 0);
    // Step 1: every building's first method is its recipe; machine methods need fewer hands and make more.
    let data = true, machines = true;
    for (const t of BUILDING_KEYS) {
      const d = BUILDINGS[t], h = d.methods[0];
      if (h.in !== d.in || h.out !== d.out || h.jobs !== d.jobs || h.key !== t) data = false;
      for (const m of d.methods.slice(1)) {
        const g0 = Object.keys(d.out)[0];
        if (!(heads(m.jobs) / m.out[g0] < heads(h.jobs) / h.out[g0] && heads(m.jobs) <= heads(h.jobs) && m.out[g0] > h.out[g0] && TECHS[m.tech] && (m.in.tools || 0) > (h.in.tools || 0))) machines = false;
      }
    }
    const flat = ['assembly', 'automation', 'mechFarming', 'deepMining'].every(id => !TECHS[id].prod && !TECHS[id].prodB);
    // Step 2: a nation that has the technologies retools; one that has none does not.
    const g = createGame('methods', { size: 'small', countries: 8 }); setPlayer(g, 0);
    const c = g.countries[1], d = g.countries[2];
    ensureResearch(c); c.research.done.push('assembly', 'mechFarming', 'deepMining');
    const me = g.countries[0]; ensureResearch(me); me.research.done.push('assembly', 'mechFarming', 'deepMining');
    ensureResearch(d); d.research.done = d.research.done.filter(id => !['assembly', 'automation', 'mechFarming', 'deepMining'].includes(id));
    const jobsPerLevel = x => { let j = 0, l = 0; for (const p of provincesOf(g, x.id)) for (const b of p.buildings) { j += heads(jobsOf(b)) * b.level; l += b.level; } return j / Math.max(1, l); };
    const j0 = jobsPerLevel(c);
    const seam = provincesOf(g, c.id).find(p => p.res.coal >= 2 || p.res.iron >= 2), seam0 = seam ? seam.res.coal + seam.res.iron : 0;
    const dSeam = provincesOf(g, d.id).find(p => p.res.coal > 0 || p.res.iron > 0), dSeam0 = dSeam ? dSeam.res.coal + dSeam.res.iron : 0;
    let paid = 0, newsOk = true;
    for (let i = 0; i < 36; i++) { tick(g); g.pending.length = 0; for (const r of c.econ.retools || []) paid += r.paid || 0; if (d.research.done.some(id => ['assembly', 'mechFarming', 'deepMining', 'automation'].includes(id))) d.research.done = d.research.done.filter(id => !['assembly', 'automation', 'mechFarming', 'deepMining'].includes(id)); }
    const lv = x => { let m = 0, a = 0; for (const p of provincesOf(g, x.id)) for (const b of p.buildings) { a += b.level; if (b.m) m += b.level; } return m / Math.max(1, a); };
    // The player hears of their own works retooling, and only of theirs.
    const news = g.log.filter(l => /^Owners retool/.test(l.text));
    newsOk = news.every(l => l.ids.length === 1 && l.ids[0] === 0) && (lv(me) > 0) === (news.length > 0);
    const saved = deserializeGame(serializeGame(g));
    const keep = provincesOf(g, c.id).every(p => p.buildings.every((b, i) => (saved.world.provinces[p.id].buildings[i].m || 0) === (b.m || 0)));
    const ind = nationalIndustry(g, c), sum = methodSummary(g, c, 'farm', ind.farm);
    return { data, machines, flat, cShare: lv(c), dShare: lv(d), j0, j1: jobsPerLevel(c), paid, keep, newsOk, deeper: seam && seam.res.coal + seam.res.iron > seam0 && saved.world.provinces[seam.id].deep === 1, dSame: !dSeam || dSeam.res.coal + dSeam.res.iron === dSeam0, meShare: lv(me), news: news.length, sum: sum && sum.text };
  })()`);
  assert(r.data, 'method 0 of every building is its recipe today');
  assert(r.machines, 'a machine method makes more with no more hands (fewer per unit made) and runs on tools, opened by a technology');
  assert(r.flat, 'the four technologies that open machines no longer give flat output bonuses');
  assert(r.cShare > 0.01 && r.dShare === 0, 'owners retool where the technology allows, and nowhere else: ' + JSON.stringify(r));
  assert(r.j1 < r.j0, 'machines need fewer hands per level: ' + r.j0 + ' -> ' + r.j1);
  assert(r.paid > 0, 'retooling is paid for, as construction');
  assert(r.keep, 'saves keep each works\' method');
  assert(r.deeper && r.dSame, 'Deep Mining reaches deeper seams (saved), and only where it is known');
  assert(r.newsOk, 'the player hears when their own works retool: ' + r.meShare + ' / ' + r.news);
  assert(r.sum && /Tractors and reapers/.test(r.sum), 'the Economy screen says how works are run and why: ' + r.sum);
});

test('power and fuel (14j step 3): steam, oil or electric drive; stations make power to the load and burn for it; a nation cut off from oil feels it', () => {
  const r = run(`(() => {
    // Data: each machine comes with a drive; drives differ only in what they burn; electric drive needs Electrification.
    let drives = true, same = true, elec = true;
    for (const t of BUILDING_KEYS) {
      const ms = BUILDINGS[t].methods;
      for (const m of ms) {
        if (!m.drive) continue;
        const D = DRIVES[m.drive], first = ms.find(x => x.mach === m.mach);
        if (!(m.in[D.good] > 0)) drives = false;
        if (m.drive === 'electric' && m.tech2 !== 'electrification') elec = false;
        for (const g in m.out) if (Math.abs(m.out[g] - first.out[g]) > 1e-9) same = false;
        for (const g in m.jobs) if (m.jobs[g] !== first.jobs[g]) same = false;
      }
    }
    const stations = POWER_BUILDINGS.length === 3 && POWER_BUILDINGS.every(t => !BUILDINGS[t].in.transport && BUILDINGS[t].out.power > 0);
    // Old saves keep their methods where they were: 1 the line or the machine, 2 the automated plant.
    const places = BUILDINGS.steelMill.methods[1].key === 'steelMill:line' && BUILDINGS.steelMill.methods[2].key === 'steelMill:auto' && BUILDINGS.coalMine.methods[1].key === 'coalMine:machine';
    // Play: a nation that knows Electrification builds stations as its works want power.
    const g = createGame('power', { size: 'small', countries: 8 }); setPlayer(g, 0);
    const A = g.countries.filter(c => c.alive && c.id !== 0).sort((a, b) => b.pop - a.pop);
    const c = A[0], d = A[1];
    for (const x of [c, d]) { ensureResearch(x); for (const id of ['assembly', 'deepMining', 'mechFarming', 'electrification']) if (!x.research.done.includes(id)) x.research.done.push(id); }
    for (let i = 0; i < 48; i++) { tick(g); g.pending.length = 0; }
    const levels = (x, f) => { let n = 0; for (const p of provincesOf(g, x.id)) for (const b of p.buildings) if (f(b)) n += b.level; return n; };
    const st = levels(c, b => BUILDINGS[b.t].power) + levels(d, b => BUILDINGS[b.t].power);
    const onMotors = levels(c, b => recipeOf(b).in.power > 0) + levels(d, b => recipeOf(b).in.power > 0);
    const onDrives = levels(c, b => !!recipeOf(b).drive) + levels(d, b => !!recipeOf(b).drive);
    // The stations burn only for what they send out (closed loop): coal or fuel in proportion to the power made.
    let loopOk = true, made = 0, drawn = 0;
    for (const x of [c, d]) {
      const E = x.econ;
      made += E.S.power; drawn += E.D.power;
      if (E.S.power > E.D.power * 1.0001 + 1e-6 || E.S.power > (E.powCap || 0) + 1e-6) loopOk = false;
      for (const p of provincesOf(g, x.id)) for (const b of p.buildings) if (BUILDINGS[b.t].power && b.outQ.power > 0) {
        const def = recipeOf(b);
        for (const k in def.in) if (Math.abs(b.inQ[k] / b.outQ.power - def.in[k] / (def.out.power * b.inF)) > 1e-6 * def.in[k]) loopOk = false;
      }
    }
    const saved = deserializeGame(serializeGame(g));
    const kept = Math.abs((saved.countries[c.id].econ.powCap || 0) - (c.econ.powCap || 0)) <= 1e-3 * Math.max(1, c.econ.powCap || 0) && provincesOf(g, c.id).every(p => saved.world.provinces[p.id].res.water === p.res.water);
    // Cut off from oil abroad (the nation that buys the most oil and fuel abroad), against the same world left
    // alone: it imports none, its oil and fuel are scarcer, and its works that burn them make less. The world is
    // short of oil and little of it is traded, so the nation with the largest share bought abroad is often a small
    // one buying a few barrels, whose loss is smaller than the two worlds' drift; the largest buyer loses the most.
    const share = x => (x.econ.imports.oil + x.econ.imports.fuel) / Math.max(1, x.econ.S.oil + x.econ.S.fuel + x.econ.imports.oil + x.econ.imports.fuel);
    const eid = g.countries.filter(x => x.alive).sort((x, y) => (y.econ.imports.oil + y.econ.imports.fuel) - (x.econ.imports.oil + x.econ.imports.fuel))[0].id;
    // Both worlds are loaded from the same save: a live game and its reloaded copy drift a few per cent apart
    // within a year (on main too), which would swamp a cut of a few per cent of the nation's oil and fuel.
    const g1 = deserializeGame(serializeGame(g)), g2 = deserializeGame(serializeGame(g));
    const importedBefore = g.countries[eid].econ.imports.oil + g.countries[eid].econ.imports.fuel;
    const oilRun = h => { let n = 0; for (const p of provincesOf(h, eid)) for (const b of p.buildings) if (recipeOf(b).in.fuel || recipeOf(b).in.oil) for (const k in b.outQ) n += b.outQ[k] * GOODS[k].base; return n; };
    g1.countries[eid].econ.cutOff = { oil: true, fuel: true };
    // What those works make over the year, month by month (a nation that buys little of its oil abroad loses
    // little, and one month's output alone can swing either way with the rest of the two worlds' paths).
    let runCut = 0, runOpen = 0;
    for (let i = 0; i < 12; i++) { tick(g1); g1.pending.length = 0; tick(g2); g2.pending.length = 0; runCut += oilRun(g1); runOpen += oilRun(g2); }
    const E1 = g1.countries[eid].econ, E2 = g2.countries[eid].econ;
    const imported = E1.imports.oil + E1.imports.fuel;
    return { drives, same, elec, stations, places, st, onMotors, onDrives, loopOk, made, drawn, kept, importedBefore, imported, share: share(g2.countries[eid]),
      fuelCut: E1.prices.fuel, fuelOpen: E2.prices.fuel, metCut: E1.fulfill.fuel + E1.fulfill.oil, metOpen: E2.fulfill.fuel + E2.fulfill.oil, runCut, runOpen, bad: __sane(g1) };
  })()`);
  assert(r.drives && r.elec && r.stations && r.places, 'each machine runs on coal, fuel or power; electric drive needs Electrification; stations burn no carriage: ' + JSON.stringify(r));
  assert(r.same, 'no drive makes more or needs fewer hands than another: they differ only in what they burn');
  assert(r.onDrives > 0, 'works choose a drive: ' + JSON.stringify(r));
  assert(r.onMotors === 0 || r.st > 0, 'works on motors only where stations stand: ' + JSON.stringify(r));
  assert(r.loopOk, 'stations make no more than is drawn, and burn coal or fuel for each unit they send out: ' + JSON.stringify(r));
  assert(r.kept, "saves keep the stations' capacity and the falling water: " + JSON.stringify(r));
  assert(r.importedBefore > 0 && r.imported === 0, "a nation cut off from oil imports none of it: " + JSON.stringify(r));
  assert(r.metCut < r.metOpen && r.runCut < r.runOpen, "cut off, its oil and fuel are scarcer and its works that burn them make less over the year than in the same world left open: " + JSON.stringify(r));
  assert(!r.bad.length, 'the world stays sane: ' + r.bad.join('; '));
});

test('power reaches homes, trams and railways (wave 2 brief 12): homes wired as stations allow, trams in towns, electrified lines draw power, blackouts land on the people', () => {
  const r = run(`(() => {
    // Data: the carriers' electric trams eat no oats and draw power, and run only in towns.
    const tram = BUILDINGS.haulage.methods.find(m => m.mach === 'tram');
    const data = !!tram && tram.drive === 'electric' && tram.tech2 === 'electrification' && !tram.in.grain && tram.in.power > 0 && tram.town > 0 && NEEDS.luxury.some(gr => gr.grid && gr.goods[0] === 'power');
    const g = createGame('homes-power', { size: 'small', countries: 8 }); setPlayer(g, 0);
    const A = g.countries.filter(c => c.alive && c.id !== 0).sort((a, b) => b.pop - a.pop);
    const c = A[0], d = A[1], none = A[A.length - 1];
    for (const x of [c, d]) { ensureResearch(x); for (const id of ['assembly', 'deepMining', 'electrification']) if (!x.research.done.includes(id)) x.research.done.push(id); }
    // Trams are laid only in towns: each month, wherever a province's tram lines grew, it must be a town then. (A
    // town that later shrinks a little below the mark keeps the lines it has; nothing tears them up. Nor does a
    // refit to trams ordered while it was a town stop when it dips below the mark before the work is done.)
    const tramLv = p => p.buildings.reduce((s, b) => s + (b.t === 'haulage' && recipeOf(b).mach === 'tram' ? b.level : 0), 0);
    const refitting = x => (x.econ.retools || []).filter(r => r.t === 'haulage' && BUILDINGS.haulage.methods[r.m] && BUILDINGS.haulage.methods[r.m].mach === 'tram').map(r => r.prov);
    let tramsAstray = 0;
    for (let i = 0; i < 60; i++) {
      const before = new Map(); for (const x of [c, d]) for (const p of provincesOf(g, x.id)) before.set(p.id, tramLv(p));
      const ordered = new Set([...refitting(c), ...refitting(d)]);
      tick(g); g.pending.length = 0;
      for (const x of [c, d]) for (const p of provincesOf(g, x.id)) if (tramLv(p) > (before.get(p.id) || 0) && !ordered.has(p.id) && !methodFits(BUILDINGS.haulage.methods.find(m => m.mach === 'tram'), p)) tramsAstray++;
    }
    // Homes are wired only where the nation knows Electrification, and draw power only as far as they are wired.
    const wired = Math.max(c.econ.homeWired || 0, d.econ.homeWired || 0);
    const homes = (c.econ._powBy ? c.econ._powBy.homes : 0) + (d.econ._powBy ? d.econ._powBy.homes : 0);
    const darkHomes = (none.econ.homeWired || 0) === 0 && !(none.econ.vec.luxury.power > 0);
    const capOk = [c, d].every(x => x.econ.S.power <= x.econ.D.power * 1.0001 + 1e-6);
    // Trams only in towns.
    let trams = 0;
    for (const x of [c, d]) for (const p of provincesOf(g, x.id)) trams += tramLv(p);
    // Electrified rail: blocked without the tech or a main line; once electrified, its trains draw power, not coal.
    const p0 = provincesOf(g, c.id).filter(p => p.rail >= 2 && railCarried(p) > 0)[0] || provincesOf(g, c.id).filter(p => railCarried(p) > 0)[0];
    const blockedNone = !!lineBlocked(g, none, provincesOf(g, none.id)[0], 'elec');
    let steam = null, electric = null, offer = null;
    if (p0) {
      if (p0.rail < 2) p0.rail = 2;
      const was = p0.elec || 0; p0.elec = 0;
      offer = elecOffer(g, c, p0);
      steam = trainNeeds(g, c).find(x => x[0] === p0).slice(1); p0.elec = 1;
      electric = trainNeeds(g, c).find(x => x[0] === p0).slice(1); p0.elec = was;
    }
    // What the railways buy comes out of the infrastructure budget's materials, never more.
    const rb = railBuys({ railBuy: { coal: 100, power: 50 }, elecK: 1000, prices: c.econ.prices }, 5000);
    const rbSum = rb ? Object.values(rb.goods).reduce((a, b) => a + b, 0) : 0;
    // The ministries electrify a line that pays: coal dear, power cheap and to spare, the fund full.
    const q = provincesOf(g, d.id).filter(p => p.rail >= 2 && !p.elec && railCarried(p) > 0)[0];
    let started = null;
    if (q) {
      const E = d.econ, keep = { coal: E.prices.coal, power: E.prices.power, fund: E.lineFund, cap: E.powCap, lines: (E.lines || []).slice() };
      E.lines = (E.lines || []).filter(l => l.kind !== 'elec'); for (const p of provincesOf(g, d.id)) if (p !== q) p._noElec = p.elec, p.elec = p.elec || (p.rail >= 2 ? 1 : 0);
      E.prices.coal = GOODS.coal.base * 6; E.prices.power = GOODS.power.base * 0.5; E.lineFund = 1e9; E.powCap = (E.D.power || 0) + 1e6;
      investElectric(g, d);
      started = (E.lines || []).some(l => l.kind === 'elec' && l.prov === q.id);
      for (const p of provincesOf(g, d.id)) if (p !== q) { p.elec = p._noElec; delete p._noElec; }
      E.prices.coal = keep.coal; E.prices.power = keep.power; E.lineFund = keep.fund; E.powCap = keep.cap; E.lines = keep.lines;
    }
    // Saves keep the wiring and the electrified lines.
    if (p0) p0.elec = 1;
    const saved = deserializeGame(serializeGame(g));
    const kept = Math.abs((saved.countries[c.id].econ.homeWired || 0) - (c.econ.homeWired || 0)) < 1e-4 && (!p0 || saved.world.provinces[p0.id].elec === 1);
    // A blackout: the stations of the more wired nation lose most of their plant; the homes get less power, the
    // player hears of it, and the month's report says why.
    const x = (c.econ.homeWired || 0) >= (d.econ.homeWired || 0) ? c : d;
    setPlayer(g, x.id);
    // First the lights are on: stations enough for three times the load, in the capital.
    const cap = g.world.provinces[x.capital], def = BUILDINGS.powerStation;
    addBuilding(cap, 'powerStation', Math.ceil(3 * (x.econ.D.power || 1) / (def.out.power * (x.econ.prod || 1))));
    for (let i = 0; i < 3; i++) { tick(g); g.pending.length = 0; }
    const litBefore = x.econ.fulfill.power;
    const before = x.econ._powBy ? x.econ._powBy.homes * Math.min(1, x.econ.fulfill.power) : 0;
    for (const p of provincesOf(g, x.id)) for (const b of p.buildings) if (BUILDINGS[b.t].power) b.level = Math.max(0, Math.floor(b.level * 0.2));
    // Read the month after the loss: the owners answer the dear power by building stations, which can be lit again
    // within two months (how soon follows this world's random path).
    tick(g); g.pending.length = 0;
    const after = x.econ._powBy ? x.econ._powBy.homes * Math.min(1, x.econ.fulfill.power) : 0;
    const fP = x.econ.fulfill.power, dark = x.econ.dark;
    for (let i = 0; i < 2; i++) { tick(g); g.pending.length = 0; }
    const news = g.log.some(l => /^Blackouts/.test(l.text));
    const report = (g.changes ? g.changes.months : []).some(m => m.items.some(it => it.key === 'short:power' && /^Blackouts/.test(it.text)));
    const items = (g.changes ? g.changes.months : []).flatMap(m => m.items.filter(it => /power|Power/.test(it.key + it.text)).map(it => m.m + ' ' + it.key + ' ' + it.text));
    return { litBefore, items, data, wired, homes, darkHomes, capOk, trams, tramsAstray, p0: !!p0, blockedNone, steam, electric, offer: offer && { blocked: offer.blocked, cost: offer.cost }, rb: rb && rb.k, rbSum,
      q: !!q, started, kept, fP, dark, before, after, news, report, bad: __sane(g) };
  })()`);
  assert(r.data, 'the carriers can run electric trams, open with Electrification, without oats, on power, in towns; homes want power on the mains: ' + JSON.stringify(r));
  assert(r.wired > 0 && r.homes > 0, 'homes are wired and draw power where the nation knows Electrification: ' + JSON.stringify(r));
  assert(r.darkHomes, 'no home draws power where the nation cannot make it: ' + JSON.stringify(r));
  assert(r.capOk, 'the stations send out no more than is drawn: ' + JSON.stringify(r));
  assert(r.tramsAstray === 0, 'trams are laid only in towns: ' + JSON.stringify(r));
  assert(r.blockedNone, 'a nation without Electrification cannot electrify a line: ' + JSON.stringify(r));
  if (r.p0) {
    assert(r.steam[1] > 0 && r.steam[2] === 0 && r.electric[1] === 0 && r.electric[2] > 0, 'steam trains burn coal; electric trains draw power instead: ' + JSON.stringify(r));
    assert(!r.offer.blocked && r.offer.cost > 0, 'a main line can be electrified, at a cost: ' + JSON.stringify(r));
  }
  assert(r.rb <= 5000 + 1e-6 && Math.abs(r.rbSum - r.rb) < 1e-6, "the railways' purchases come out of the infrastructure budget's materials and no more: " + JSON.stringify(r));
  if (r.q) assert(r.started, 'the ministries electrify a line where the coal it saves pays: ' + JSON.stringify(r));
  assert(r.kept, 'saves keep the wiring and the electrified lines: ' + JSON.stringify(r));
  assert(r.litBefore >= 0.97 && r.fP < 0.9 && r.dark === 1 && r.after < r.before, 'when the stations cannot carry the load the homes go dark: ' + JSON.stringify(r));
  assert(r.news && r.report, 'the player hears of the blackouts, and the month\'s report says why: ' + JSON.stringify(r));
  assert(!r.bad.length, 'the world stays sane: ' + r.bad.join('; '));
});

test('buildings wear out (issue 354): owners mend what pays from real savings, the rest wears through and closes, and saves keep it', () => {
  const r = run(`(() => {
    const play = (g, n) => { for (let i = 0; i < n; i++) { tick(g); g.pending.length = 0; } };
    const g = createGame('wear354', { size: 'small', countries: 8 }); setPlayer(g, 0); play(g, 24);
    const A = g.countries.filter(c => c.alive);
    // Two years on, buildings are worn and mended across the world, and the mending was paid for.
    let mended = 0, worn = 0, levels = 0;
    for (const c of A) mended += c.econ.repairY || 0;
    for (const p of g.world.provinces) if (p.owner >= 0) for (const b of p.buildings) { levels += b.level; worn += b.worn || 0; }
    // A controlled case: in a nation with private owners, two private works of three levels or more in one province.
    const pick = b => b.level >= 3 && !(b.stateLvl > 0) && !b.own;
    const c = A.find(x => ownersAllowed(x) && provincesOf(g, x.id).some(p => p.buildings.filter(pick).length >= 2));
    const p = provincesOf(g, c.id).find(p => p.buildings.filter(pick).length >= 2), E = c.econ;
    const [good, bad] = p.buildings.filter(pick);
    E.subsidies = {}; E.newWait = { private: 0, state: 0 }; E.repairPaid = 0; p._repK = 0;
    // Every other building of the nation as good as new, so only these two ask to be mended.
    for (const q of provincesOf(g, c.id)) for (const b of q.buildings) { b.worn = undefined; b.wornS = undefined; }
    // One earns a year all that mending it costs; the other earns its owners nothing.
    const u = mendCost(c, p, good, false);
    good.worn = 0.6; good.pf = u / 12; bad.worn = 0.6; bad.pf = 0;
    E.investPool = 1e9;
    const pool0 = E.investPool;
    mendBuildings(g, c, false);
    const paid = pool0 - E.investPool, cost = 0.6 * u;
    const mend = { paid, cost, goodWorn: good.worn || 0, badWorn: bad.worn, repairPaid: E.repairPaid, repK: p._repK };
    // A named firm pays for its own levels from its cash, and the nation's savings are not touched.
    const f = { id: 'wear-test', cash: 1e8, debt: 0, ch: { bizGoal: 'empire', traits: [] } };
    c.firms = c.firms || []; c.firms.push(f);
    good.own = { [f.id]: good.level }; good.worn = 0.5;
    const poolF = E.investPool, costF = 0.5 * mendCost(c, p, good, false);
    mendBuildings(g, c, false);
    const firm = { cashPaid: 1e8 - f.cash, costF, poolMoved: poolF - E.investPool, worn: good.worn || 0 };
    // ... and, a firm with the appetite to borrow (an empire builder), borrows from the savings what its cash cannot
    // pay, as far as its profit would carry the loan.
    f.cash = 0; f.profitY = 1e9; good.worn = 0.5;
    const poolL = E.investPool;
    mendBuildings(g, c, false);
    firm.lent = poolL - E.investPool; firm.debt = f.debt;
    // A firm whose profit cannot carry the loan does not borrow to mend: its level is left worn.
    f.cash = 0; f.debt = 0; f.profitY = 0; good.worn = 0.5;
    const poolN = E.investPool;
    mendBuildings(g, c, false);
    firm.noCredit = { lent: poolN - E.investPool, debt: f.debt, worn: good.worn };
    // Nor does a timid firm, which borrows for nothing (firms.js), however much it earns.
    f.cash = 0; f.debt = 0; f.profitY = 1e9; f.ch = { bizGoal: 'dynasty', traits: ['cautious'] }; good.worn = 0.5;
    const poolT = E.investPool;
    mendBuildings(g, c, false);
    firm.timid = { lent: poolT - E.investPool, debt: f.debt, worn: good.worn };
    c.firms = c.firms.filter(x => x !== f); delete good.own;
    // The one that earns nothing is left to wear: worn through, a level closes and its hands go with it.
    bad.worn = 0.995; const lv0 = bad.level, closed0 = g.stats.wornClosed || 0;
    wearBuildings(g, c);
    const close = { lv0, lv1: bad.level, closed: (g.stats.wornClosed || 0) - closed0, cap: bad.active <= wornCap(bad) + 1e-9, worn: bad.worn };
    // A level closed for another reason (two years idle, a bankruptcy, a flood) is the most worn, and takes its wear
    // with it: what is left never counts more wear than it has levels (the unfinished draft's NaN: a works worn past
    // its levels bought a negative amount of its input).
    const sh = { t: bad.t, level: 3, worn: 2.5, active: 1 };
    sh.level--; shedWear(sh, 1);
    const shed = { worn: sh.worn, cap: wornCap(sh) };
    // Mending is construction next month: it buys materials and hires hands on the sites.
    const rp = E.repairPaid;
    const before = E.construction;
    tickProduction(g, false);
    const built = E.construction;
    let other = 0; for (const pr of E.projects) other += pr.cost / ECON.BUILD_MONTHS; if (E.retools) for (const x of E.retools) other += rateOf(x.paid || 0); if (E.lines && E.lines.length) other += lineSpend(E); other += E.housingSpend || 0;
    // Saves keep the wear; a save from before it loads with every building as good as new, and plays on.
    bad.worn = 0.4; bad.wornS = undefined;
    // Read through readSave (the compact save form), so the old save below is written the way older games wrote it.
    const d = readSave(serializeGame(g));
    const h = deserializeGame(serializeGame(g));
    const kept = h.world.provinces[p.id].buildings.find(b => b.t === bad.t).worn;
    for (const e of d.provEcon) { delete e.wo; delete e.ws; for (const b of e.b) { delete b.wo; delete b.ws; } }
    for (const x of d.countries) if (x.econ) { delete x.econ.repairPaid; delete x.econ.repairY; delete x.econ.newWait; delete x.econ.wornClosed; }
    const old = deserializeGame(JSON.stringify(d));
    const fresh = old.world.provinces.every(q => q.buildings.every(b => !(b.worn > 0)));
    play(old, 12);
    let oldWorn = 0; for (const q of old.world.provinces) if (q.owner >= 0) for (const b of q.buildings) oldWorn += b.worn || 0;
    return { mended, worn, levels, mend, firm, close, shed, rp, repairs: built - other, kept, fresh, oldWorn, bad: __sane(old) };
  })()`);
  assert(r.bad.length === 0, r.bad.join('; '));
  assert(r.mended > 0, 'nations mend their buildings: ' + r.mended);
  assert(r.worn > 0 && r.worn < r.levels * 0.05, 'buildings wear slowly, and most wear is mended: ' + r.worn + ' of ' + r.levels + ' levels');
  assert(Math.abs(r.mend.paid - r.mend.cost) < r.mend.cost * 1e-9 && r.mend.goodWorn === 0, 'a works that pays is mended in full, paid from the owners\' savings: ' + JSON.stringify(r.mend));
  assert(r.mend.badWorn === 0.6, 'a works that earns its owners nothing is not mended');
  assert(Math.abs(r.mend.repairPaid - r.mend.paid) < 1e-6 && r.mend.repK > 0, 'what is paid is counted as the month\'s mending, on the province\'s building sites');
  assert(Math.abs(r.firm.cashPaid - r.firm.costF) < r.firm.costF * 1e-9 && Math.abs(r.firm.poolMoved) < 1e-6 && r.firm.worn === 0, 'a named firm pays for its own levels from its cash: ' + JSON.stringify(r.firm));
  assert(Math.abs(r.firm.lent - r.firm.costF) < r.firm.costF * 1e-9 && Math.abs(r.firm.debt - r.firm.costF) < r.firm.costF * 1e-9, 'a firm without cash borrows from the nation\'s savings: ' + JSON.stringify(r.firm));
  assert(Math.abs(r.firm.noCredit.lent) < 1e-6 && r.firm.noCredit.debt === 0 && r.firm.noCredit.worn === 0.5, 'a firm whose profit cannot carry the loan does not borrow to mend: ' + JSON.stringify(r.firm));
  assert(Math.abs(r.firm.timid.lent) < 1e-6 && r.firm.timid.debt === 0 && r.firm.timid.worn === 0.5, 'a timid firm does not borrow to mend: ' + JSON.stringify(r.firm));
  assert(r.close.lv1 === r.close.lv0 - 1 && r.close.closed === 1 && r.close.cap, 'a level worn through closes, and a worn works runs only what stands: ' + JSON.stringify(r.close));
  assert(r.shed.worn === 1.5 && Math.abs(r.shed.cap - 0.25) < 1e-9, 'a level that closes for another reason takes its wear with it: ' + JSON.stringify(r.shed));
  assert(Math.abs(r.repairs - r.rp) < Math.max(1, r.rp * 1e-6), 'last month\'s mending is construction this month: ' + r.repairs + ' vs ' + r.rp);
  assert(Math.abs(r.kept - 0.4) < 1e-4, 'saves keep the wear: ' + r.kept);
  assert(r.fresh && r.oldWorn > 0, 'a save from before buildings wore out loads as good as new, and wears from there');
});

test('idle savings (issue 354): throughput scales with GDP, private bar follows cost of capital, and excess pool pays out to spending', () => {
  const r = run(`(() => {
    const g = createGame('idle354', { size: 'small', countries: 8 });
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const c = g.countries.find(x => x.alive && ownersAllowed(x) && privateOwnersAllowed(x));
    const E = c.econ;
    // 1. Private hurdle follows real rate + risk and falls as idle savings pile up.
    E.rate = 0.06; E.piE = perYear(0.02); E.conf = 1; E.bankCrisis = 0; E.investPool = 0;
    const barCalm = privateInvestBar(c);
    E.conf = 0.5; E.bankCrisis = 6;
    const barStress = privateInvestBar(c);
    E.conf = 1; E.bankCrisis = 0;
    const y = yearlyOf(E.gdpM || 1e7);
    E.investPool = y * 0.20;
    const barGlut = privateInvestBar(c);
    // 2. Idle pool factor rises above BUFFER and reaches 1 past BUFFER + SPAN.
    E.investPool = y * 0.02; const fLow = idlePoolFactor(E);
    E.investPool = y * 0.30; const fHigh = idlePoolFactor(E);
    // 3. Large economies can build more than 12 levels/month when savings and profitable prospects exist.
    E.gdpM = 1e7; // ~120M/yr -> maxTries = 40
    E.investPool = 1e9;
    const n0 = E.projects.length;
    invest(g, c, 'private');
    const built = E.projects.length - n0;
    // 4. Excess pool pays a dividend to owners and lowers reinvestment without breaking sanity.
    E.investPool = yearlyOf(E.gdpM) * 0.30;
    const pool0 = E.investPool;
    tickProduction(g, false);
    tickAccounts(g, false);
    const divPC = E._poolDivPC || 0;
    const poolDrop = pool0 - E.investPool;
    return { barCalm, barStress, barGlut, fLow, fHigh, built, divPC, poolDrop, bad: __sane(g) };
  })()`);
  assert(r.bad.length === 0, r.bad.join('; '));
  assert(r.barStress > r.barCalm, 'risk/crisis raises private hurdle: ' + r.barStress + ' vs ' + r.barCalm);
  assert(r.barGlut < r.barCalm, 'idle savings glut lowers private hurdle: ' + r.barGlut + ' vs ' + r.barCalm);
  assert(r.fLow === 0 && r.fHigh === 1, 'idlePoolFactor ramps from 0 below buffer to 1 at glut: ' + r.fLow + ', ' + r.fHigh);
  assert(r.built > 12, 'large economy builds more than the old 12-level/month cap: ' + r.built);
  assert(r.divPC > 0 && r.poolDrop > 0, 'excess idle pool pays a real dividend to owners: ' + JSON.stringify({ divPC: r.divPC, poolDrop: r.poolDrop }));
});

test('the railway map: one network for 2D and 3D, joining only railed provinces, over land and around the heights', () => {
  const r = run(`(() => {
    const g = createGame('railmap', { model: 'continents', size: 'medium' }), w = g.world, P = w.provinces;
    for (const p of P) if (p.owner >= 0) p.rail = 2;
    const net = railNetwork(g), E = net.edges;
    const hAt = (x, y) => Math.max(0, w.height[Math.floor(y) * w.W + Math.floor(x)]);
    let wet = 0, pts = 0, cut = 0, wasHigh = 0, nowHigh = 0;
    for (const e of E) for (const pt of e.pts) { pts++; if (w.provOf[Math.floor(pt[1]) * w.W + Math.floor(pt[0])] < 0) wet++; }
    // The straight line between two towns against the routed track: how much of each runs over high ground.
    for (const e of E) {
      const A = P[e.a], B = P[e.b], ends = Math.max(hAt(A.lx + 0.5, A.ly + 0.5), hAt(B.lx + 0.5, B.ly + 0.5));
      for (let s = 0; s <= 30; s++) if (hAt(A.lx + 0.5 + (B.lx - A.lx) * s / 30, A.ly + 0.5 + (B.ly - A.ly) * s / 30) > Math.max(RAILNET.HIGH, ends)) wasHigh++;
      for (let k = 0; k < e.pts.length; k++) if (hAt(e.pts[k][0], e.pts[k][1]) > Math.max(RAILNET.HIGH, ends)) nowHigh += 30 / e.pts.length;
    }
    // Lines close: a province that loses its railway leaves the network.
    const gone = E[0].a; P[gone].rail = 0;
    const net2 = railNetwork(g);
    // Every railed province on the network; links only between railed neighbours; ends on the towns.
    let ends = true; for (const e of E) { const A = P[e.a], f = e.pts[0]; if (Math.hypot(f[0] - A.lx - 0.5, f[1] - A.ly - 0.5) > 0.01) ends = false; }
    let pairs = 0; for (const p of P) if (p.owner >= 0) for (const q of p.neighbors) if (q > p.id && P[q].owner >= 0 && !isSeaLink(g, p.id, q)) pairs++;
    return { edges: E.length, pairs, wet, pts, ends, wasHigh: Math.round(wasHigh), nowHigh: Math.round(nowHigh),
      neighbours: E.every(e => P[e.a].neighbors.includes(e.b)), same: railNetwork(g) === net2,
      dropped: !net2.edges.some(e => e.a === gone || e.b === gone) };
  })()`);
  assert(r.neighbours && r.ends, 'tracks run between neighbouring towns: ' + JSON.stringify(r));
  assert(r.edges < r.pairs * 0.8, 'a network, not a line between every pair of neighbours: ' + JSON.stringify(r));
  assert(r.wet <= r.pts * 0.002, 'tracks keep to the land: ' + JSON.stringify(r));
  assert(r.wasHigh > 20 && r.nowHigh < r.wasHigh * 0.6, 'tracks go around the mountains a straight line would cross: ' + JSON.stringify(r));
  assert(r.same && r.dropped, 'the network follows the lines as they are, and is cached until they change: ' + JSON.stringify(r));
});

// ------------------------------------------------------------------ art slots and big moments
{
  const fs = require('fs'), path = require('path'), vm = require('vm');
  const loaded = { 'art-manifest': 'ART_FILES', art: 'sceneSVG', vignettes: 'vignetteOf' };
  for (const f of Object.keys(loaded)) if (run(`typeof ${loaded[f]}`) === 'undefined') vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });

  test('art: the manifest lists exactly the painted pictures under assets/', () => {
    const M = require('./art-manifest.js');
    const want = M.render(M.scan()), have = fs.readFileSync(path.join(__dirname, '..', 'js', 'art-manifest.js'), 'utf8');
    assert(want === have, 'js/art-manifest.js is out of date: run node tools/art-manifest.js');
    const files = run('ART_FILES');
    assert(files.plates.length >= 11, 'the eleven event plates are listed: ' + files.plates.length);
  });

  test('art: every event has a scene, and every banner asks only for pictures that exist', () => {
    const r = run(`(() => {
      const bad = [], asked = new Set();
      for (const e of EVENTS) {
        if (!EVENT_SCENES[e.id]) bad.push('no scene: ' + e.id);
        const src = scenePlateSrc(sceneForEvent(e.id), e.id);
        if (src) asked.add(src);
        const html = sceneSVG(sceneForEvent(e.id), e.id + ':1', e.id);
        if (!/<svg class="scene/.test(html)) bad.push('no drawn scene: ' + e.id);
      }
      const all = Object.keys(ART_FILES).flatMap(k => ART_FILES[k].map(f => ART_DIRS[k] + '/' + f + '.webp'));
      for (const s of asked) if (!all.includes(s)) bad.push('asks for a missing file: ' + s);
      // A painted picture for one event is used before its scene's plate.
      ART_FILES.events.push('strike'); delete ART_HAVE.events;
      const own = scenePlateSrc('crowd', 'strike');
      ART_FILES.events.pop(); delete ART_HAVE.events;
      return { bad, events: EVENTS.length, own, after: scenePlateSrc('crowd', 'strike') };
    })()`);
    assert(!r.bad.length, r.bad.slice(0, 5).join('; '));
    assert(r.own === 'assets/events/by-event/strike.webp' && r.after === 'assets/events/crowd.webp', 'an event\'s own painting comes first: ' + JSON.stringify(r));
  });

  test('art: every good and building has an icon (drawn until painted)', () => {
    const r = run(`(() => ({
      goods: GOOD_KEYS.filter(k => !/<svg class="gicon ph"/.test(goodIcon(k))),
      buildings: BUILDING_KEYS.filter(k => !/<svg class="bicon ph"/.test(buildingIcon(k))),
      painted: (() => { ART_FILES.goods.push('grain'); delete ART_HAVE.goods; const h = goodIcon('grain', 20); ART_FILES.goods.pop(); delete ART_HAVE.goods; return h; })(),
    }))()`);
    assert(!r.goods.length, 'goods without a glyph: ' + r.goods.join(', '));
    assert(!r.buildings.length, 'buildings without an icon: ' + r.buildings.join(', '));
    assert(/<img class="gicon" src="assets\/goods\/grain\.webp"/.test(r.painted), 'a painted icon is used once it exists: ' + r.painted);
  });

  test('big moments: the chronicle\'s records make vignettes with the real numbers', () => {
    const r = run(`(() => {
      const g = createGame('vignette', { size: 'small', countries: 8 }); setPlayer(g, 0);
      for (let i = 0; i < 3; i++) stepGame(g);
      const C = g.countries[0], foe = g.countries.find(x => x.id !== 0 && x.alive);
      const out = {};
      const take = t => { const r = g.chronicle.filter(x => x.t === t && x.a.includes(0)).pop(); return r ? vignetteOf(g, r, 0) : null; };
      declareWar(g, 0, foe.id); out.war = take('war');
      changeGovernment(g, C, C.gov === 'democracy' ? 'junta' : 'democracy', 'revolution'); out.regime = take('regime');
      leaderDies(g, C); out.succession = take('succession');
      const p = g.world.provinces[C.capital];
      chronicle(g, 'famine', [0], 0.5, { cause: 'drought', province: p.name }, [p.id]); out.famine = take('famine');
      // Rebels who win a civil war record the regime they bring, not the one they replaced.
      chronicle(g, 'regime', [0], 0.8, { how: 'civil war', to: C.gov }); out.civilRegime = take('regime');
      // A world war counts the nations fighting it (its record's n is the war's number, not theirs).
      chronicle(g, 'worldWar', [0, foe.id, 2, 3, 4], 1, { name: 'Great War', n: 1, a: [0, 2], b: [foe.id, 3, 4] }); out.worldWar = take('worldWar');
      // Land taken: those killed resisting and the villagers killed are counted apart, the second not part of the first.
      chronicle(g, 'colonized', [0], 0.5, { prov: p.id, soldiers: 295, killed: 4336, civilians: 6504 }, [p.id]); out.colonized = take('colonized');
      // Not the player's: no vignette.
      const other = g.chronicle.find(x => !x.a.includes(0));
      out.notOurs = other ? vignetteOf(g, other, 0) : null;
      out.armies = [Math.round(C.army), Math.round(foe.army)];
      return out;
    })()`);
    for (const k of ['war', 'regime', 'succession', 'famine', 'civilRegime', 'worldWar', 'colonized']) {
      const v = r[k];
      assert(v && v.title && v.lines.length, k + ': a vignette with a title and lines: ' + JSON.stringify(v));
      const text = v.title + ' ' + v.lines.join(' ') + ' ' + v.kicker;
      assert(!/undefined|NaN|null/.test(text), k + ': no missing values: ' + text);
    }
    assert(r.war.flags.length === 2 && /under arms/.test(r.war.lines[0]), 'war: both flags and both armies: ' + JSON.stringify(r.war));
    assert(/people in/.test(r.famine.lines.join(' ')), 'famine: the province\'s people: ' + JSON.stringify(r.famine));
    assert(/^5 nations at war: 2 on our side, 3 against us/.test(r.worldWar.lines[0]), 'world war: the nations fighting are counted: ' + JSON.stringify(r.worldWar));
    assert(/4,336 of its people were killed resisting, and 6,504 more/.test(r.colonized.lines[0]), 'land taken: fighters and villagers killed are counted apart: ' + JSON.stringify(r.colonized));
    assert(r.notOurs === null, 'another nation\'s record makes no vignette');
  });

  test('big moments: a nation\'s first railway is recorded once, when it opens', () => {
    const r = run(`(() => {
      const g = createGame('rail1', { size: 'small', countries: 8 }); setPlayer(g, 0);
      ensureLines(g);
      const C = g.countries[0], provs = g.world.provinces.filter(p => p.owner === 0);
      for (const p of provs) p.rail = 0;
      C.econ.lines = [];
      startLine(g, C, provs[0], 'rail', 1, 'you'); startLine(g, C, provs[1] || provs[0], 'rail', 1, 'you');
      C.econ.lines[0].left = 1; C.econ.lines[1].left = 2;
      runLines(g, C); runLines(g, C);
      const recs = g.chronicle.filter(x => x.t === 'firstRailway' && x.a[0] === 0);
      return { n: recs.length, prov: recs[0] && recs[0].d.prov, first: provs[0].name, v: recs[0] ? vignetteOf(g, recs[0], 0) : null };
    })()`);
    assert(r.n === 1 && r.prov === r.first, 'one record, for the first line: ' + JSON.stringify(r));
    assert(r.v && r.v.title === 'The First Railway', 'it makes a vignette: ' + JSON.stringify(r.v));
  });
}


test('music: the mood comes from the player\'s nation and the instruments from the year', () => {
  const vm = require('vm'), fs = require('fs'), path = require('path');
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'music.js'), 'utf8'), ctx, { filename: 'music.js' });
  const r = run(`(() => {
    const g = createGame('music1', { size: 'small', countries: 8 }); setPlayer(g, 0);
    const c = g.countries[0], out = {};
    c.unrest = 10; c.stability = 60; c.hist.rgdp = new Array(13).fill(100); c.econ.unemployment = 0.03;
    out.calm = musicMood(g).key;
    c.hist.rgdp[12] = 106; out.boom = musicMood(g);
    c.hist.rgdp[12] = 95; out.slump = musicMood(g);
    c.hist.rgdp[12] = 100; c.unrest = 70; out.unrest = musicMood(g);
    c.unrest = 10; g.log.push({ m: g.month, text: 'A run on the banks', kind: 'crisis', ids: [0] }); out.strikes = musicMood(g);
    g.log.pop();
    const mine = g.world.provinces.filter(p => p.owner === 0);
    mine[0].famine = { since: g.month, dead: 0 }; mine[1].famine = { since: g.month, dead: 0 }; out.famine = musicMood(g);
    declareWar(g, 1, 0); out.war = musicMood(g);
    const GW = Object.create(GameMusic); GW.mood = { key: 'calm', why: '' }; GW.pending = null; globalThis.App = { game: g }; GW.readGame(); out.warAtOnce = GW.mood.key;
    out.noPlayer = musicMood(Object.assign({}, g, { player: -1 })).key;
    const rng0 = g.rng.getState();
    for (let i = 0; i < 5; i++) musicMood(g);
    out.rngSame = rng0 === g.rng.getState();
    // The two-reading hold: a mood other than war turns only when read twice; a war turns at once.
    globalThis.App = { game: g }; const GM = Object.create(GameMusic); GM.mood = { key: 'calm', why: '' }; GM.pending = null;
    g.wars.length = 0; for (const p of mine) p.famine = undefined; c.unrest = 70; GM.readGame(); out.hold1 = GM.mood.key; GM.readGame(); out.hold2 = GM.mood.key;
    out.eras = [1836, 1880, 1930, 1950, 1990].map(y => musicEra(y).key);
    g.startYear = 1836; g.month = 12 * 40; out.year = musicYear(g);
    return out;
  })()`);
  assert(r.calm === 'calm', 'a quiet nation gets calm music: ' + r.calm);
  assert(r.boom.key === 'boom' && /up 6%/.test(r.boom.why), 'rising output is a boom, and says by how much: ' + JSON.stringify(r.boom));
  assert(r.slump.key === 'hard' && /down 5%/.test(r.slump.why), 'falling output is hard times: ' + JSON.stringify(r.slump));
  assert(r.unrest.key === 'crisis' && /unrest at 70/.test(r.unrest.why), 'high unrest is a crisis: ' + JSON.stringify(r.unrest));
  assert(r.strikes.key === 'crisis' && /A run on the banks/.test(r.strikes.why), 'a crisis in this month\'s news is a crisis, named by its own words: ' + JSON.stringify(r.strikes));
  assert(r.famine.key === 'hard' && /famine in/.test(r.famine.why), 'famine in our provinces is hard times: ' + JSON.stringify(r.famine));
  assert(r.war.key === 'war' && /at war with/.test(r.war.why), 'a war outweighs everything: ' + JSON.stringify(r.war));
  assert(r.noPlayer === 'calm', 'the title screen is calm');
  assert(r.warAtOnce === 'war', 'a war turns the music at once: ' + r.warAtOnce);
  assert(r.hold1 === 'calm' && r.hold2 === 'crisis', 'other moods hold over two readings: ' + r.hold1 + ' ' + r.hold2);
  assert(r.rngSame, 'reading the mood leaves the game\'s random numbers alone');
  assert(r.eras.join() === 'romantic,brass,interwar,midcentury,modern', 'eras by year: ' + r.eras);
  assert(r.year === 1876, 'the year is the calendar\'s: ' + r.year);
});

test('music: a recording is chosen by era and mood, borrowed from a near era or mood, and the track list matches the folder', () => {
  const r = run(`(() => {
    const T = { any: { calm: ['any-calm'] }, brass: { war: ['brass-war'], calm: ['brass-calm'] }, modern: { hard: ['modern-hard'] } };
    return {
      own: musicTracksFor(T, 'brass', 'calm')[0], any: musicTracksFor(T, 'romantic', 'calm')[0],
      nearEra: musicTracksFor(T, 'interwar', 'war')[0], nearMood: musicTracksFor(T, 'romantic', 'boom')[0],
      crisis: musicTracksFor(T, 'midcentury', 'crisis')[0],
      none: musicTracksFor({}, 'brass', 'war').length + musicTracksFor(null, 'brass', 'war').length + musicTracksFor({ any: { calm: ['x'] } }, 'brass', 'war').length,
    };
  })()`);
  assert(r.own === 'brass-calm' && r.any === 'any-calm', 'the era\'s own track first, then the set for every era: ' + JSON.stringify(r));
  assert(r.nearEra === 'brass-war', 'a mood with no track in its era borrows the nearest era\'s: ' + JSON.stringify(r));
  assert(r.nearMood === 'any-calm' && r.crisis === 'modern-hard', 'a mood with no track at all borrows a neighbouring mood\'s: ' + JSON.stringify(r));
  assert(r.none === 0, 'no recording: the generated score plays');
  const { build } = require('./music-tracks');
  const fs = require('fs'), path = require('path');
  assert(fs.readFileSync(path.join(__dirname, '..', 'js', 'music-tracks.js'), 'utf8') === build().src, 'js/music-tracks.js is out of date: run node tools/music-tracks.js');
  assert(/music-tracks\.js[\s\S]*js\/music\.js/.test(fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8')), 'index.html loads the track list before music.js');
});

// The 1836 start, step 1 (ROADMAP 14d): a game reads its starting content from an era record.
test('eras as data: the 1950 era is complete, a game reads its era, and the era travels in saves and with new nations', () => {
  const { run: runEra } = loadGame();
  const r = runEra(`(() => {
    const out = { bad: [] };
    // Every era names what the game needs, in the game's own words.
    for (const key in ERAS) {
      const E = ERAS[key];
      if (E.key !== key || !Number.isFinite(E.startYear) || !E.priceLabel) out.bad.push(key + ': key, start year or price label');
      for (const gv of GOV_ORDER) {
        if (!(E.govWeights[gv] >= 0)) out.bad.push(key + ': no weight for ' + gv);
        const P = E.lawPresets[gv];
        if (!P) { out.bad.push(key + ': no laws for ' + gv); continue; }
        for (const cat of LAW_KEYS) if (!LAW_CATS[cat].opts[P[cat]]) out.bad.push(key + ': ' + gv + ' has no valid ' + cat + ' law');
      }
      for (const gv in E.govWeights) if (!GOVS[gv]) out.bad.push(key + ': unknown government ' + gv);
      for (const id of E.tech.known) if (!TECHS[id]) out.bad.push(key + ': unknown technology ' + id);
      for (let i = 1; i < E.tech.lead.length; i++) if (!(E.tech.lead[i][0] < E.tech.lead[i - 1][0])) out.bad.push(key + ': technology leads must fall');
      for (const g of E.goods.locked) if (!GOODS[g]) out.bad.push(key + ': unknown good ' + g);
      const S = E.society;
      for (const k of ['techLevel', 'regimeAge', 'approval', 'stability', 'unrest', 'treasury']) if (!(S[k] && S[k][0] <= S[k][1])) out.bad.push(key + ': society.' + k);
    }
    out.goods1950 = GOOD_KEYS.every(g => eraHasGood(ERAS['1950'], g));
    out.alias = LAW_PRESETS === ERAS['1950'].lawPresets;

    // The default is the 1950 era, and naming it changes nothing.
    const opts = { size: 'small', countries: 8 };
    const a = createGame('era-a', Object.assign({}, opts)), b = createGame('era-a', Object.assign({ era: '1950' }, opts)), b2 = createGame('era-a', Object.assign({ era: 1950 }, opts));
    out.def = [a.era, a.startYear, gameDate(a, 0)].join('|');
    const sig = g => JSON.stringify([g.countries, g.world.provinces.map(p => [p.owner, p.pops, p.lit, p.rail, p.port, p.buildings]), g.rng.getState()]);
    out.same = sig(a) === sig(b) && sig(a) === sig(b2);
    out.noMark = a.countries.every(c => !('era' in c));
    const d = readSave(serializeGame(a));
    out.saved = d.era;
    delete d.era; // a save from before eras existed
    const old = deserializeGame(JSON.stringify(d));
    out.oldSave = [old.era, old.startYear].join('|');
    try { createGame('era-a', Object.assign({ era: '1066' }, opts)); out.unknown = 'made a world'; } catch (e) { out.unknown = String(e.message); }

    // A second era, for this test only: an earlier year, one form of government, one technology known by
    // all, poorer and less lettered societies, no railways, and other laws for the crown.
    const T = JSON.parse(JSON.stringify(ERAS['1950']));
    T.key = 'test'; T.startYear = 1836; T.priceLabel = '1836 = 100';
    for (const gv in T.govWeights) T.govWeights[gv] = gv === 'absMonarchy' ? 1 : 0;
    T.tech.known = ['massLiteracy']; T.tech.lead = [];
    T.society.techLevel = [0.2, 0.5]; T.society.regimeAge = [600, 900]; T.society.literacy.max = 0.12;
    T.lines.rail = { base: 0, perTech: 0, perInfra: 0, min: 0, max: 0, main: 0, capitalTech: 99 };
    T.lawPresets.absMonarchy.suffrage = 'none'; T.lawPresets.democracy.suffrage = 'property';
    ERAS.test = T;
    const g = createGame('era-a', Object.assign({ era: 'test' }, opts));
    setPlayer(g, 0);
    const cs = g.countries;
    out.t = {
      era: g.era, date: gameDate(g, 0), label: eraOf(g).priceLabel,
      govs: [...new Set(cs.map(c => c.gov))].join(),
      marked: cs.every(c => c.era === 'test'),
      techs: [...new Set(cs.map(c => c.research.done.join()))].join('/'),
      maxTech: Math.max(...cs.map(c => c.tech)), minAge: Math.min(...cs.map(c => c.monthsInRegime)),
      maxLit: Math.max(...g.world.provinces.filter(p => p.owner >= 0).map(p => p.lit)),
      rails: g.world.provinces.reduce((s, p) => s + (p.rail || 0), 0), railsDefault: a.world.provinces.reduce((s, p) => s + (p.rail || 0), 0),
      suffrage: [...new Set(cs.map(c => c.laws.suffrage))].join(),
      // The laws are measured against the era's own constitution: a new nation's net effect is nothing.
      lawFx: Math.max(...cs.map(c => Math.max(...Object.values(lawFx(c)).map(Math.abs)))),
    };
    for (let i = 0; i < 12; i++) { tick(g); g.pending.length = 0; }
    out.t.sane = __saneEra(g);
    out.t.dateAfter = gameDate(g, g.month);
    const back = deserializeGame(serializeGame(g));
    out.t.loaded = [back.era, back.startYear, back.countries.every(c => c.era === 'test')].join('|');
    // A regime change takes the new regime's laws from the nation's era, and a nation that breaks away keeps the era.
    const c = cs.filter(x => x.alive).sort((x, y) => y.provinceCount - x.provinceCount)[0];
    changeGovernment(g, c, 'democracy', 'reform');
    out.t.newRegime = c.laws.suffrage;
    const mine = g.world.provinces.filter(p => p.owner === c.id && p.id !== c.capital).sort((x, y) => x.pop - y.pop);
    const N = spawnSplitNation(g, c, [mine[0].id], {}).nation;
    out.t.split = N ? [N.era, N.gov, N.laws.suffrage].join('|') : 'no nation';
    delete ERAS.test;
    return out;
  })()`.replace('__saneEra(g)', "g.countries.filter(c => c.alive).every(c => Number.isFinite(c.gdp) && c.gdp > 0 && Number.isFinite(c.stability))"));
  assert(!r.bad.length, 'era records: ' + r.bad.join('; '));
  assert(r.goods1950, 'the 1950 era makes every good from the start');
  assert(r.alias, 'LAW_PRESETS is the 1950 era\'s table');
  assert(r.def === '1950|1950|Jan 1950', 'a game with no era named is a 1950 world: ' + r.def);
  assert(r.same, 'naming the 1950 era gives the same world as naming none');
  assert(r.noMark, '1950 nations carry no era mark (saves and fingerprints stay as they were)');
  assert(r.saved === '1950' && r.oldSave === '1950|1950', 'a save names its era, and one from before eras is a 1950 world: ' + r.saved + ' ' + r.oldSave);
  assert(/Unknown era/.test(r.unknown), 'an unknown era is refused: ' + r.unknown);
  const t = r.t;
  assert(t.era === 'test' && /1836$/.test(t.date) && /1837$/.test(t.dateAfter) && t.label === '1836 = 100', 'the era sets the year and the price label: ' + [t.era, t.date, t.dateAfter, t.label]);
  assert(t.govs === 'absMonarchy', 'the era\'s government weights decide who rules at the start: ' + t.govs);
  assert(t.marked, 'nations outside the 1950 era carry their era');
  assert(t.techs === 'massLiteracy', 'every nation knows the era\'s technologies and no others: ' + t.techs);
  assert(t.maxTech <= 0.5 && t.minAge >= 600 && t.maxLit <= 0.12, 'the era\'s societies: ' + [t.maxTech, t.minAge, t.maxLit]);
  assert(t.rails === 0 && t.railsDefault > 0, 'the era decides the railways already laid: ' + t.rails + ' against ' + t.railsDefault);
  assert(t.suffrage === 'none' && t.lawFx === 0, 'nations start from the era\'s laws and are measured against them: ' + t.suffrage + ' ' + t.lawFx);
  assert(t.sane, 'a year in the test era runs clean');
  assert(t.loaded === 'test|1836|true', 'the era travels in saves: ' + t.loaded);
  assert(t.newRegime === 'property', 'a new regime takes its laws from the nation\'s era: ' + t.newRegime);
  assert(/^test\|/.test(t.split) && t.split !== 'no nation', 'a nation that breaks away keeps the era: ' + t.split);
});

test('the 1900 start: crowns and property franchises, real countries on Earth, new regimes wait for their ideas, and an end date', () => {
  const { run: run19 } = loadGame();
  const r = run19(`(() => {
    const out = {};
    const later = ERAS['1900'].regimesLater;
    const g = createGame('e19', { size: 'small', countries: 12, era: '1900' });
    setPlayer(g, 0);
    const cs = g.countries;
    out.start = [g.startYear, g.endYear, gameDate(g, 0)].join('|');
    out.lockedAtStart = cs.filter(c => later[c.gov]).length;
    out.techs = cs.every(c => c.research.done.every(id => ERAS['1900'].tech.leadFrom.includes(id)));
    out.crowned = cs.filter(c => c.gov === 'absMonarchy' || c.gov === 'constMonarchy').length / cs.length;
    out.gold = cs.every(c => ensureLaws(c).monetary === 'gold') && cs.every(c => c.laws.pensions === 'none');
    out.green = cs.some(c => c.parties.some(p => p.id === 'green'));
    out.ideas = Object.keys(g.ideas).sort().join() + '|' + Object.values(g.ideas).every(I => I.born == null);
    // Nothing can bring a regime whose idea is unborn.
    const c = cs.find(x => x.gov !== 'junta' && x.gov !== 'democracy');
    out.reached = ['communist', 'fascist', 'technocracy', 'councilRepublic', 'corporateState'].some(gv => regimeReached(g, c, gv));
    out.why = regimeNotYet(g, c, 'communist');
    c.stability = 80; c.lastRegimeTry = null;
    out.bid = startRegimeBid(g, c, 'communist').ok;
    let picks = new Set();
    for (let i = 0; i < 300; i++) picks.add(pickRevolution(g, c).gov);
    out.picks = [...picks].filter(gv => later[gv]).join();
    out.labor = movementGov(g, c, 'labor') + '|' + movementGov(g, c, 'nationalist');
    const d = cs.find(x => x !== c && x.alive && x.gov !== 'junta');
    changeGovernment(g, d, 'fascist', 'revolution');
    out.standIn = d.gov;
    // An idea is born where its conditions hold for a year: a large, radical labor movement kept from free unions.
    const host = cs.find(x => x.alive && x !== c && x !== d && !getNeighbors(g, x.id).includes(c.id)) || cs.find(x => x.alive && x !== c && x !== d);
    const M = ensureMovements(host);
    for (let i = 0; i < 12; i++) { M.labor.support = 30; M.labor.radicalism = 80; host.laws.labor = 'none'; host.econ.literacy = 0.5; tickRegimeIdeas(g); }
    out.bornAt = g.ideas.communism.born != null && g.ideas.communism.where === host.id;
    out.notYetFascism = g.ideas.fascism.born == null;
    out.hostReached = regimeReached(g, host, 'communist');
    const far = cs.find(x => x.alive && x !== host && !getNeighbors(g, host.id).includes(x.id));
    if (far) { far.currents = far.currents || {}; far.currents.socialism = 0; far.ideaShock = {}; }
    out.farReached = far ? regimeReached(g, far, 'communist') : false;
    if (far) far.currents.socialism = 0.2;
    out.farLater = far ? regimeReached(g, far, 'communist') : true;
    changeGovernment(g, host, 'communist', 'revolution');
    out.first = host.gov === 'communist' && g.ideas.communism.first && g.ideas.communism.first.id === host.id;
    // A year runs clean, and the ideas and the end date travel in saves.
    for (let i = 0; i < 12; i++) { tick(g); g.pending.length = 0; }
    out.sane = g.countries.filter(x => x.alive).every(x => Number.isFinite(x.gdp) && x.gdp > 0 && Number.isFinite(x.stability));
    const back = deserializeGame(serializeGame(g));
    out.loaded = [back.era, back.endYear, back.ideas.communism.where === host.id, back.ideas.fascism.born == null].join('|');
    // The end date: the final chapter is offered once, when the year comes, and the game plays on.
    g.month = 100 * 12 - 1; g.pending.length = 0; checkEndDate(g);
    const before = g.pending.filter(p => p.type === 'endDate').length;
    g.month = 100 * 12; checkEndDate(g); checkEndDate(g);
    out.end = [before, g.pending.filter(p => p.type === 'endDate').length, g.endReached, g.over].join('|');
    out.noEnd = createGame('e19', { size: 'small', countries: 6, era: '1900', end: 'none' }).endYear;
    // A 1950 world holds nothing back.
    const h = createGame('e50', { size: 'small', countries: 6 });
    out.w50 = [h.endYear, h.ideas === undefined, GOV_ORDER.every(gv => regimeReached(h, h.countries[0], gv)), movementGov(h, h.countries[0], 'labor')].join('|');
    // Earth with its real countries starts as the world stood in 1900.
    const e = createGame('e19-earth', { model: 'earthCountries', size: 'small', countries: 24, era: '1900' });
    const by = iso => e.countries.find(x => e.world.countrySeeds[x.id].iso === iso);
    const desc = iso => { const x = by(iso); return x ? [x.gov, ensureLaws(x).suffrage, x.laws.policing, x.laws.citizenship].join(' ') : 'missing'; };
    out.earth = { RU: desc('RU'), JP: desc('JP'), US: desc('US'), DE: desc('DE'), MX: desc('MX') };
    return out;
  })()`);
  assert(r.start === '1900|2000|Jan 1900', 'a 1900 world starts in 1900 and ends in 2000: ' + r.start);
  assert(r.lockedAtStart === 0, 'no communist, fascist, council, corporate or technocratic state at the start');
  assert(r.techs, 'the leaders hold only what 1900 had');
  assert(r.crowned >= 0.5, 'most nations are crowned in 1900: ' + r.crowned);
  assert(r.gold, 'gold standards and no pensions in 1900');
  assert(!r.green, 'no Green party in 1900');
  assert(r.ideas === 'communism,fascism,technocracy|true', 'the three new ideas wait to be born: ' + r.ideas);
  assert(!r.reached && /No one has yet thought of communism/.test(r.why || ''), 'an unborn idea reaches no one, and the reason says so: ' + r.why);
  assert(!r.bid, 'no bid for an unborn regime');
  assert(!r.picks, 'a crisis never brings an unborn regime: ' + r.picks);
  assert(r.labor === 'democracy|junta', 'before their ideas, the labor movement wants the vote and the nationalists a strongman: ' + r.labor);
  assert(r.standIn === 'junta', 'a revolution for an unborn regime brings the nearest its time knows: ' + r.standIn);
  assert(r.bornAt && r.notYetFascism && r.hostReached, 'communism is born where its conditions held for a year, and only it');
  assert(!r.farReached && r.farLater, 'the idea reaches another nation only when its current does');
  assert(r.first, 'the first communist state is recorded');
  assert(r.sane, 'a year of the 1900 world runs clean');
  assert(r.loaded === '1900|2000|true|true', 'ideas and the end date travel in saves: ' + r.loaded);
  assert(r.end === '0|1|1200|false', 'the final chapter is offered once at the end date, and the game plays on: ' + r.end);
  assert(r.noEnd === null, 'a world may have no end');
  assert(r.w50 === '2050|true|true|communist', 'a 1950 world ends in 2050 and holds no idea back: ' + r.w50);
  const E = r.earth;
  assert(/^absMonarchy none secret persecution/.test(E.RU) && /^constMonarchy property/.test(E.JP) && /^junta none/.test(E.MX) && /^democracy universal \w+ restricted/.test(E.US) && /^constMonarchy universal/.test(E.DE), 'Earth\'s real countries start as they stood in 1900: ' + JSON.stringify(E));
});

test('war aims: AI wars come from named reasons that other systems measure, carry their aim and shape the peace', () => {
  const r = run(`(() => {
    const g = createGame('aims-1', { size: 'small', countries: 8 });
    for (let m = 0; m < 4; m++) { tick(g); g.pending.length = 0; }
    // Two neighbours, neither the player, the first with a province of the second on its border.
    let a = null, b = null, border = null;
    for (const x of g.countries) {
      if (!x.alive || x.id === g.player || a) continue;
      for (const n of getNeighbors(g, x.id)) {
        const y = g.countries[n];
        if (!y.alive || y.id === g.player) continue;
        const p = g.world.provinces.find(q => q.owner === y.id && q.neighbors.some(k => g.world.provinces[k].owner === x.id));
        if (p) { a = x; b = y; border = p; break; }
      }
    }
    a.allies = a.allies.filter(id => id !== b.id); b.allies = b.allies.filter(id => id !== a.id);
    a.claims = []; a.extDebt = {}; b.extDebt = {}; a.leader.demagogue = false; a.gov = 'fascist';
    if (a.movements && a.movements.nationalist) a.movements.nationalist.support = 0;
    g.chronicle = [];
    const ks = R => R.pro.map(x => x.k);
    const base = warReasons(g, a, b);
    const p0 = warWill(g, a, b, 2).p;
    // Kin and claims.
    a.claims = [border.id];
    const withClaim = warReasons(g, a, b), claimAim = warAimOf(g, a, b, withClaim);
    const p1 = warWill(g, a, b, 2).p;
    a.claims = [];
    // A good we cannot get that they have to spare, and then ban.
    const gk = 'coal';
    a.econ.fulfill[gk] = 0.3; a.econ.D[gk] = Math.max(a.econ.D[gk] || 0, 1e6); b.econ.S[gk] = (b.econ.D[gk] || 0) + 1e6;
    const good = warReasons(g, a, b).pro.find(x => x.k === 'good');
    b.econ.exportBans = b.econ.exportBans || {}; b.econ.exportBans[gk] = true;
    const banned = warReasons(g, a, b).pro.find(x => x.k === 'good');
    delete b.econ.exportBans[gk];
    // Their embargo on selling it to us (embargo.js) counts once it is in force, and even when they have none to spare.
    const em = declareEmbargo(g, b, a, gk, 'sell');
    const emPending = warReasons(g, a, b).pro.find(x => x.k === 'good');
    g.month += 1;
    const embargoed = warReasons(g, a, b).pro.find(x => x.k === 'good');
    const spareS = b.econ.S[gk]; b.econ.S[gk] = b.econ.D[gk] || 0;
    const emNoSpare = warReasons(g, a, b).pro.find(x => x.k === 'good');
    g.embargoes = g.embargoes.filter(e => e !== em);
    const noSpare = warReasons(g, a, b).pro.find(x => x.k === 'good');
    b.econ.S[gk] = spareS; g.month -= 1;
    a.econ.fulfill[gk] = 1;
    // A debt they defaulted on.
    b.extDebt[a.id] = a.gdp * 0.05; b.extDefaulted = g.month;
    const debt = warReasons(g, a, b).pro.find(x => x.k === 'debt');
    const debtAim = warAimOf(g, a, b, warReasons(g, a, b));
    b.extDebt = {}; b.extDefaulted = null;
    // Who pushes at home: a demagogue.
    a.leader.demagogue = true; const dem = ks(warReasons(g, a, b)).includes('demagogue'); a.leader.demagogue = false;
    // Reasons against: trade with them and free voters.
    const gi = GOOD_KEYS.indexOf('grain');
    g._flowAvg = g._flowAvg || {}; g._flowAvg[a.id + ':' + b.id + ':' + gi] = [1, monthlyOf(a.gdp) * 0.05];
    const trade = warReasons(g, a, b).con.find(x => x.k === 'trade');
    const pTrade = warWill(g, a, b, 2).p;
    delete g._flowAvg[a.id + ':' + b.id + ':' + gi];
    a.gov = 'democracy'; const voters = warReasons(g, a, b).con.some(x => x.k === 'voters'); a.gov = 'fascist';
    // Systems still being built are read behind guards: a dynastic claim, a client drifting to a rival.
    // A dynastic claim in the royal marriages' shape counts only when it is a cause: a passed-over line, not blood
    // married into a house that still reigns.
    // The real functions, where those systems are merged, are put back afterwards (a function declared in a script
    // cannot be deleted from the global object, so a stub would stay for every later test).
    const realFn = {}; for (const k of ['dynasticClaim', 'influenceOf', 'influencesOver', 'spherePatron']) realFn[k] = typeof globalThis[k] === 'function' ? globalThis[k] : null;
    const restoreFn = k => { if (realFn[k]) globalThis[k] = realFn[k]; else delete globalThis[k]; };
    globalThis.dynasticClaim = () => ({ strength: 0.8, cause: true, reigning: false, why: 'our queen is the last of their old line' });
    const crown = warReasons(g, a, b).pro.find(x => x.k === 'crown');
    globalThis.dynasticClaim = () => ({ strength: 1, cause: false, reigning: true, why: 'our prince stands first in their blood' });
    const kinOnly = warReasons(g, a, b).pro.some(x => x.k === 'crown');
    restoreFn('dynasticClaim');
    // The arms lobby: the named firms that live on the army's orders (contracts.js), not their bare output.
    const keepLobby = armsLobby;
    armsLobby = () => ({ firms: [{ f: { name: 'Testworks Arsenal' }, share: 0.4, jobs: 800 }], jobs: 320, orders: 1, ofGdp: 0.005 });
    const arms = warReasons(g, a, b).pro.find(x => x.k === 'arms');
    armsLobby = () => ({ firms: [], jobs: 0, orders: 0, ofGdp: 0 });
    const noLobby = warReasons(g, a, b).pro.some(x => x.k === 'arms');
    armsLobby = keepLobby;
    globalThis.influenceOf = (game, p, c) => ({ total: p === a.id ? 30 : 5 });
    const third = g.countries.find(x => x.alive && x.id !== a.id && x.id !== b.id).id;
    globalThis.influencesOver = () => [{ id: a.id, inf: 30 }, { id: third, inf: 28 }];
    globalThis.spherePatron = (game, id) => id === b.id ? a.id : null;
    const client = warReasons(g, a, b).pro.find(x => x.k === 'client');
    // A nation in a third power's sphere is no client of ours, however much influence we hold there.
    globalThis.spherePatron = (game, id) => id === b.id ? third : null;
    const notOurs = warReasons(g, a, b).pro.some(x => x.k === 'client');
    restoreFn('influenceOf'); restoreFn('influencesOver'); restoreFn('spherePatron');
    globalThis.dynasticClaim = () => { throw new Error('not yet'); };
    const safe = warReasons(g, a, b).pro.every(x => x.k !== 'crown');
    restoreFn('dynasticClaim');
    // The AI's decision uses the will, and the war carries the aim into the news and the record.
    a.claims = [border.id];
    const keep = warWill;
    warWill = (game, x, y, ratio, ap) => Object.assign(keep(game, x, y, ratio, ap), { p: x === a && y === b ? 1 : 0 });
    for (const w of g.wars.slice()) if (w.a.includes(a.id) || w.b.includes(a.id) || w.a.includes(b.id) || w.b.includes(b.id)) endWar(g, w, 'peace');
    delete g.truces[truceKey(a.id, b.id)];
    a.stability = 70; a.monthsInRegime = 24; a.overlord = null; b.overlord = null; a.army = b.army * 6 + 50000; a.actionWaits = {};
    if (a.waits) a.waits = {};
    setRel(g, a.id, b.id, -90);
    tickDiplomacy(g);
    warWill = keep;
    const war = g.wars.find(w => w.a[0] === a.id && w.b.includes(b.id));
    const news = g.log.slice(-40).map(n => n.text).find(t => /bring its people/.test(t) && t.includes(a.name));
    const rec = (g.chronicle || []).find(x => x.t === 'war' && x.d && x.d.aim);
    // The peace follows the aim: the claimed province first.
    const terms = war ? aimTerms(g, war, a.id, b.id, { provinces: 1, reparations: false }, 40) : null;
    const before = border.owner;
    if (terms) applyPeaceTerms(g, a.id, b.id, terms);
    const took = border.owner === a.id;
    const debtTerms = war ? aimTerms(g, Object.assign({}, war, { aim: { kind: 'debt', by: a.id, on: b.id } }), a.id, b.id, { provinces: 1, reparations: false }, 40) : null;
    const crownTerms = war ? aimTerms(g, Object.assign({}, war, { aim: { kind: 'crown', by: a.id, on: b.id } }), a.id, b.id, { provinces: 1 }, 60) : null;
    const defender = war ? aimTerms(g, war, b.id, a.id, { provinces: 1 }, 40) : null;
    return { base: ks(base), p0, p1, claim: ks(withClaim).includes('claims'), claimAim, good: good && [good.good, good.w], banned: banned && banned.w, debt: !!debt, debtAim: debtAim.kind, dem, trade: !!trade, pTrade,
      voters, crown: crown && [crown.w, crown.label], kinOnly, arms: arms && [arms.w, arms.label], noLobby, client: client && client.w, notOurs, safe,
      emPending: emPending && emPending.w, embargoed: embargoed && [embargoed.w, embargoed.label], emNoSpare: emNoSpare && [emNoSpare.w, emNoSpare.label], noSpare: !!noSpare, war: !!war, aim: war && war.aim, news: !!news, rec: rec && rec.d.aim, stat: g.stats.warAims, terms, before, took, debtTerms, crownTerms, defender, border: border.id };
  })()`);
  const J = JSON.stringify(r);
  assert(r.claim && r.claimAim.kind === 'claims' && r.claimAim.prov === r.border, 'our people across the border are a reason, and the aim names the province: ' + J);
  assert(r.p1 > r.p0 * 1.5, 'a claim makes war more likely: ' + J);
  assert(r.good && r.good[0] === 'coal' && r.good[1] > 0 && r.banned > r.good[1], 'a good we cannot get is a reason, more so when they ban its export: ' + J);
  assert(r.debt && r.debtAim === 'debt', 'a defaulted debt is a reason and an aim: ' + J);
  assert(r.dem, 'a demagogue in power pushes: ' + J);
  assert(r.trade && r.pTrade < r.p0, 'the trade a war would end holds them back: ' + J);
  assert(r.voters, 'free voters hold a government back: ' + J);
  assert(r.embargoed && r.embargoed[0] > r.emPending && /they embargo it/.test(r.embargoed[1]), 'their embargo, once in force, makes a good we lack a stronger reason, named: ' + J);
  assert(r.emPending === r.good[1], 'an embargo not yet in force changes nothing: ' + J);
  assert(r.emNoSpare && /they embargo it/.test(r.emNoSpare[1]) && !/to spare/.test(r.emNoSpare[1]) && !r.noSpare, 'an embargoed good counts even when they have none to spare, and only then: ' + J);
  assert(r.crown && r.crown[0] > 0 && /last of their old line/.test(r.crown[1]) && !r.kinOnly, 'a dynastic claim counts when it is a cause, not for blood married into a reigning house: ' + J);
  assert(r.arms && r.arms[0] > 0 && /Testworks Arsenal/.test(r.arms[1]) && !r.noLobby, 'the arms lobby is the firms living on the army\'s orders: ' + J);
  assert(r.client > 0, 'spheres are read when they exist: ' + J);
  assert(!r.notOurs, 'a nation in a third power\'s sphere is no client of ours: ' + J);
  assert(r.safe, 'a missing or failing reader counts as nothing: ' + J);
  assert(r.war && r.aim && r.aim.kind === 'claims' && r.news && r.rec === 'claims' && r.stat.claims >= 1, 'the AI declares war with its aim, named in the news and the record: ' + J);
  assert(r.terms && r.terms.prefer && r.terms.prefer[0] === r.border && r.took, 'the peace hands over the province the war was for: ' + J);
  assert(r.debtTerms.reparations && !r.debtTerms.provinces, 'a war for a debt asks reparations: ' + J);
  assert(r.crownTerms.subjugate, 'a war for a crown, won well, makes them a subject: ' + J);
  assert(!r.defender.prefer && !r.defender.aim, 'a defender who wins asks as before: ' + J);
});

test('embargoes, trade agreements and blockades cut real supplies pair by pair (17 step 4)', () => {
  const r = run(`(() => {
    // The pair-by-pair sharing gives the pool's own answer when nothing restricts it, and respects cuts and quotas.
    const X0 = { all: new Map(), good: {}, block: new Map(), deal: new Map() };
    const S = [[1, 10, 1], [2, 30, 1]], B = [[3, 20, 0], [4, 10, 0]];
    const A0 = tradeAllocate(X0, 'oil', S, B, false);
    const pooled = exportShares(S.map(x => x.slice()), 30);
    const same = Math.abs(A0.sold.get(1) / 10 - pooled[1]) < 1e-9 && Math.abs(A0.sold.get(2) / 30 - pooled[2]) < 1e-9 && Math.abs(A0.got.get(3) - 20) < 1e-9;
    const X1 = { all: new Map(), good: { oil: new Map([[3, new Map([[2, 0]])]]) }, block: new Map(), deal: new Map() };
    const A1 = tradeAllocate(X1, 'oil', S, B, false);
    const cut = !A1.pairs.some(([s, b]) => s === 2 && b === 3) && A1.got.get(3) <= 10 + 1e-9 && Math.abs(A1.got.get(4) - 10) < 1e-9;
    const X2 = { all: new Map(), good: {}, block: new Map([[3, { leak: 0.25, land: new Set([1]) }]]), deal: new Map() };
    const A2 = tradeAllocate(X2, 'oil', S, B, false);
    const bySea = A2.pairs.filter(([s, b]) => b === 3 && s === 2).reduce((t, x) => t + x[2], 0), byLand = A2.pairs.filter(([s, b]) => b === 3 && s === 1).reduce((t, x) => t + x[2], 0);
    const quota = bySea <= 0.25 * 20 + 1e-9 && byLand > 0;
    const X3 = { all: new Map(), good: {}, block: new Map(), deal: new Map([['3:1', EMBARGO.DEAL_CUT]]) };
    const A3 = tradeAllocate(X3, 'oil', [[1, 30, 1], [2, 30, 1]], [[3, 20, 0.4], [4, 20, 0.4]], true);
    const leans = A3.pairs.filter(([s, b]) => b === 3 && s === 1)[0][2] > A3.pairs.filter(([s, b]) => b === 3 && s === 2)[0][2] && A3.deal.get(3) > 0;

    // In a running world: the nation that sells most of a good to someone who leans on it embargoes it.
    let g = createGame('embargo-test', { size: 'small', countries: 10 });
    setPlayer(g, 0);
    for (let m = 0; m < 30; m++) { tick(g); g.pending.length = 0; }
    // Two reloaded twins, the embargo in one: a live game and its reloaded copy can drift apart on their own.
    g = deserializeGame(serializeGame(g));
    let best = null;
    for (const t of g.countries) if (t.alive && t.id !== 0 && !isAtWar(g, t.id)) for (const k of ['oil', 'fuel', 'coal', 'steel', 'tools', 'grain', 'clothes', 'chemicals', 'iron', 'timber']) {
      const top = goodPartners(g, t.id, GOOD_KEYS.indexOf(k)).buy[0];
      if (top && top[0] !== t.id && !atWarWith(g, top[0], t.id) && (!best || top[1] > best.v)) best = { t: t.id, s: top[0], g: k, v: top[1] };
    }
    const g2 = deserializeGame(serializeGame(g));
    const E = declareEmbargo(g, g.countries[best.s], g.countries[best.t], best.g, 'sell');
    for (let m = 0; m < 8; m++) { tick(g); g.pending.length = 0; tick(g2); g2.pending.length = 0; }
    const flow = (h, a, b) => { const e = h._flows.map[a + ':' + b + ':' + GOOD_KEYS.indexOf(best.g)]; return e ? e[0] : 0; };
    const T1 = g.countries[best.t].econ, T2 = g2.countries[best.t].econ;
    const kept = deserializeGame(serializeGame(g)).embargoes.length === g.embargoes.length;
    const remembered = memoryItems(g, best.s, best.t).some(x => x.t === 'embargo');
    const cause = shortageCauses(g, g.countries[best.t], GOOD_KEYS.indexOf(best.g)).map(x => x.key);

    // At war: no trade between enemies, and the side far stronger at sea blockades the other.
    const h = createGame('blockade-test', { size: 'small', countries: 10 });
    for (let m = 0; m < 24; m++) { tick(h); h.pending.length = 0; }
    const alive = h.countries.filter(c => c.alive && !isAtWar(h, c.id) && c.overlord == null);
    const ports = c => provincesOf(h, c.id).reduce((t, p) => t + (p.port || 0), 0);
    alive.sort((x, y) => ports(y) - ports(x));
    const strong = alive[0], weak = alive.slice(1).find(c => ports(c) > 0) || alive[1];
    declareWar(h, strong.id, weak.id);
    // Far stronger at sea: twenty times the guns and shells (arsenal.js) for its ships.
    { const A = arsenalOf(strong); A.artillery *= 20; A.ammunition *= 20; }
    tickBlockades(h);
    const blk = (h.blockades || []).find(b => b.on === weak.id);
    for (let m = 0; m < 3; m++) { tick(h); h.pending.length = 0; }
    let enemyTrade = 0;
    for (const k in h._flows.map) { const [a, b] = k.split(':').map(Number); if ((a === strong.id && b === weak.id) || (a === weak.id && b === strong.id)) enemyTrade += h._flows.map[k][0]; }
    return { same, cut, quota, leans, best, starts: E.m === g.month - 8 + 1 || E.m > 0, fromIt: flow(g, best.s, best.t), fromItOpen: flow(g2, best.s, best.t),
      imp: T1.imports[best.g], impOpen: T2.imports[best.g], price: T1.prices[best.g], priceOpen: T2.prices[best.g], kept, remembered, cause, blk: !!blk, blkT: blk ? blk.t : 0,
      enemyTrade, bad: __sane(g).concat(__sane(h)) };
  })()`);
  assert(r.same, 'unrestricted, the pair-by-pair sharing gives the pool its own answer: ' + JSON.stringify(r));
  assert(r.cut, 'an embargoed pair trades nothing, and the target buys only what others can sell it: ' + JSON.stringify(r));
  assert(r.quota, 'a blockaded buyer gets no more than the runners\' share by sea, and overland goods still arrive: ' + JSON.stringify(r));
  assert(r.leans, 'a trade agreement draws buyers to the partner\'s sellers: ' + JSON.stringify(r));
  assert(r.fromItOpen > 0 && r.fromIt === 0, 'an embargo stops the good between the two: ' + JSON.stringify(r));
  assert(r.price >= r.priceOpen * 0.98 || r.imp < r.impOpen, 'the target buys less of it or pays more than in the same world left open: ' + JSON.stringify(r));
  assert(r.kept && r.remembered, 'embargoes travel in saves and are remembered by the target: ' + JSON.stringify(r));
  assert(r.blk && r.blkT > 0, 'the side far stronger at sea blockades its enemy: ' + JSON.stringify(r));
  assert(r.enemyTrade === 0, 'nations at war do not trade with each other: ' + JSON.stringify(r));
  assert(!r.bad.length, 'the worlds stay sane: ' + r.bad.join('; '));
});

test('peace treaties with written terms: goods, open ports, a demilitarized border, kept, broken and remembered (17 step 3)', () => {
  const r = run(`(() => {
    const g = createGame('treaty-test', { size: 'small', countries: 10 });
    for (let m = 0; m < 24; m++) { tick(g); g.pending.length = 0; }
    // A victor and a loser next to each other, where the loser makes a good the victor buys abroad.
    let pick = null;
    for (const a of g.countries) {
      if (!a.alive || isAtWar(g, a.id)) continue;
      for (const b of getNeighbors(g, a.id)) {
        const B = g.countries[b];
        if (!B.alive || isAtWar(g, b) || B.overlord != null || a.overlord != null) continue;
        const kinds = treatyKindGoods(g, a.id, b), dmz = dmzProvinces(g, a.id, b);
        if (dmz.length >= 2 && (!pick || kinds.length > pick.kinds.length)) pick = { a: a.id, b, kinds };
      }
    }
    const A = pick.a, B = pick.b, good = pick.kinds.length ? pick.kinds[0].g : null;
    // Two reloaded twins: one signs the peace, the other does not.
    const save = serializeGame(g);
    const g1 = deserializeGame(save), g2 = deserializeGame(save);
    g1.player = -1; g2.player = -1;
    const words = applyPeaceTerms(g1, A, B, { provinces: 1, reparations: true, inKind: good || undefined, ports: true, dmz: true, drafted: true });
    const T = g1.treaties[g1.treaties.length - 1];
    const kinds = T.cl.map(cl => cl.k);
    const rep = g1.reparations.find(x => x.tr === T.id);
    const repFull = monthlyOf(g1.countries[B].gdp * 0.03);
    const X = tradeAccess(g1);
    const waived = dealCutOf(X, B, A), notBack = dealCutOf(X, A, B);
    const noEmbargo = checkAction(g1, g1.countries[B], actionEntry(TRADE_ACTIONS, 'embargo'), { t: g1.countries[A], g: 'grain' }, { scope: 'trade' });
    const dmzP = T.cl.find(cl => cl.k === 'dmz').p[0];
    const fake = { start: g1.month };
    const d0 = dmzDefense(g1, fake, dmzP, B);
    const later = dmzDefense(Object.assign({}, g1, { month: g1.month + TREATY.DMZ_RAMP }), fake, dmzP, B);
    const other = dmzDefense(g1, fake, dmzP, A);
    const remembered = memoryItems(g1, A, B).some(x => x.t === 'peaceTerms');
    for (let m = 0; m < 6; m++) { tick(g1); g1.pending.length = 0; tick(g2); g2.pending.length = 0; }
    const G = T.cl.find(cl => cl.k === 'goods');
    const tariffWith = g1.countries[B].econ.tariffRev, tariffWithout = g2.countries[B].econ.tariffRev;
    const kept = deserializeGame(serializeGame(g1)).treaties.find(x => x.id === T.id);
    // Forgiven by a victor who plays: the reparations stop, and the loser remembers it kindly.
    const g3 = deserializeGame(serializeGame(g1));
    setPlayer(g3, A);
    const fg = treatyAction(g3, T.id, 'forgive');
    const T3 = treatyById(g3, T.id);
    const forgiven = fg.ok && T3.forgiven != null && !g3.reparations.some(x => x.tr === T.id && x.months > 0) && memoryItems(g3, A, B).some(x => x.t === 'forgiven');
    // Torn up by the loser: payments stop, duties return, infamy and a grudge.
    const inf0 = g1.countries[B].infamy || 0;
    repudiateTreaty(g1, T);
    const torn = T.broken != null && T.cl.filter(cl => TREATY_BURDENS[cl.k]).every(cl => cl.x) && !g1.reparations.some(x => x.tr === T.id && x.months > 0)
      && (g1.countries[B].infamy || 0) > inf0 && memoryItems(g1, A, B).some(x => x.t === 'treatyBroken') && !dealCutOf(tradeAccess(g1) || { deal: new Map() }, B, A);
    // Carried out to the end: remembered as trust.
    const g4 = deserializeGame(save); g4.player = -1;
    applyPeaceTerms(g4, A, B, { provinces: 0, reparations: true, ports: true, drafted: true });
    const T4 = g4.treaties[g4.treaties.length - 1];
    for (const cl of T4.cl) if (cl.until != null) cl.until = g4.month + 1;
    for (const x of g4.reparations) if (x.tr === T4.id) x.months = 1;
    for (let m = 0; m < 3; m++) { tick(g4); g4.pending.length = 0; }
    const done = T4.end != null && T4.kept === true && memoryItems(g4, A, B).some(x => x.t === 'treatyKept');
    // An AI victor writes in what it needs.
    const drafted = draftTreaty(g, null, A, B, { provinces: 1, reparations: true }, 60);
    return { words, kinds, good, repShare: rep.amount / repFull, waived, notBack, noEmbargo, d0, later, other, remembered,
      sent: G ? G.sent : null, q: G ? G.q : null, tariffWith, tariffWithout, kept: !!kept && kept.cl.length === T.cl.length,
      forgiven, torn, done, drafted, bad: __sane(g1).concat(__sane(g3), __sane(g4)) };
  })()`);
  if (process.env.TREATY_DEBUG) console.log(JSON.stringify(r));
  assert(['cede', 'money', 'ports', 'dmz'].every(k => r.kinds.includes(k)), 'the peace is written down clause by clause: ' + JSON.stringify(r));
  if (r.good) {
    assert(r.kinds.includes('goods') && r.repShare < 0.9 && r.repShare >= 0.39, 'part of the reparations is taken in goods and the money line pays the rest: ' + JSON.stringify(r));
    assert(r.sent > 0 && r.sent <= r.q * 6 + 1e-6, 'the goods are delivered month by month, no more than the treaty says: ' + JSON.stringify(r));
  }
  assert(r.waived === 1 && r.notBack !== 1, 'open ports waive the loser\'s whole tariff on the victor\'s goods, one way: ' + JSON.stringify(r));
  assert(typeof r.noEmbargo === 'string' && /treaty/i.test(r.noEmbargo), 'the loser may not embargo the victor while its ports are open: ' + JSON.stringify(r));
  assert(Math.abs(r.d0 - 0.5) < 1e-9 && r.later === 1 && r.other === 1, 'a demilitarized province is defended at half strength at the first shot, in full once troops march in: ' + JSON.stringify(r));
  assert(r.remembered, 'both sides remember the peace dictated: ' + JSON.stringify(r));
  assert(r.tariffWith < r.tariffWithout, 'open ports cost the loser\'s treasury its tariff on the victor\'s goods: ' + JSON.stringify(r));
  assert(r.kept, 'treaties survive a save: ' + JSON.stringify(r));
  assert(r.forgiven, 'a victor can forgive what is owed, and it is remembered: ' + JSON.stringify(r));
  assert(r.torn, 'a repudiated treaty stops its payments and open ports, costs infamy and is remembered: ' + JSON.stringify(r));
  assert(r.done, 'a treaty carried out to the end is remembered as trust: ' + JSON.stringify(r));
  assert(r.drafted.drafted && (r.drafted.ports || r.drafted.dmz || r.drafted.inKind), 'an AI victor writes in clauses from its own needs: ' + JSON.stringify(r.drafted));
  assert(!r.bad.length, 'sane: ' + r.bad.join(', '));
});

test('the church and the schools: tithes, schoolrooms by who runs them, literacy from the children taught, secularizing', () => {
  const { run } = loadGame();
  const r = run(`(() => {
    const g = createGame('faith-1', { size: 'small', countries: 6 }); setPlayer(g, 0);
    for (let i = 0; i < 14; i++) { tick(g); g.pending.length = 0; }
    const A = g.countries.filter(c => c.alive && c.church && c.econ.school);
    const every = A.length === g.countries.filter(c => c.alive).length;
    // Every province has its rooms by owner and a share of its children taught.
    const provsOk = g.world.provinces.filter(p => p.owner >= 0).every(p => p.sch && p.sch.q >= 0 && p.sch.q <= 1 && p.sch.s >= 0 && p.sch.c >= 0 && p.sch.v >= 0);
    // The church's books balance: what came in is what went out plus what it kept.
    const c = A.find(x => (x.laws.church !== 'secular')) || A[0], ch = c.church;
    const cash0 = ch.cash; tick(g); g.pending.length = 0;
    const books = Math.abs(cash0 + ch.tithe + ch.aid + ch.grant - ch.run - ch.build - ch.stip - ch.cash) <= 1e-6 * Math.max(1, cash0 + ch.tithe);
    // Tithes come out of believers' income at the church law's rate: a state church takes more than a secular state's.
    const rate = Object.keys(CHURCH.TITHE).map(k => CHURCH.TITHE[k]);
    // Literacy reads the schools: a province without schoolrooms teaches nobody, and its literacy target is what people learn at home.
    const p = provincesOf(g, c.id)[0];
    const keep = JSON.stringify(p.sch);
    const withSchools = literacyTarget(c, schoolLiteracy(c, p));
    p.sch.q = 0; const none = literacyTarget(c, schoolLiteracy(c, p)), home = SCHOOLS.HOME + SCHOOLS.HOME_TECH * c.econ.tech;
    p.sch = JSON.parse(keep);
    // The clergy want a state church and church schools, and dread a secular state: from the church's purse.
    const prefState = lawPreference(c, 'church', 'state', 'clergy'), prefSec = lawPreference(c, 'church', 'secular', 'clergy');
    const noPoints = !LAW_CATS.church.opts.state.fx.clergy && !LAW_CATS.church.opts.secular.fx.clergy;
    // Secularizing: a secular state with schools of its own takes the church's rooms over months.
    const d = A.find(x => x.church.share > 0.05 && x.laws.church !== 'secular' && x.id !== c.id) || A.find(x => x.laws.church !== 'secular' && x.econ.school.seats.c > 1) || c;
    const wasMode = d.church.mode || null;
    d.laws.church = 'secular'; if (d.laws.schooling === 'church') d.laws.schooling = 'primary'; d.flags.clericalSchools = false;
    const seats0 = d.econ.school.seats.c, state0 = d.econ.school.seats.s, inc0 = d.church.tithe;
    const sch = d.laws.schooling;
    for (let i = 0; i < 24; i++) { d.laws.church = 'secular'; d.laws.schooling = sch; d.flags.clericalSchools = false; tick(g); g.pending.length = 0; }
    const seats1 = d.econ.school.seats.c, state1 = d.econ.school.seats.s;
    const news = g.log.some(l => /takes over the church's schools/.test(l.text || l));
    // Handing the schools to the church: state rooms pass to it, and the state pays it for the children it teaches.
    const e = A.find(x => x.id !== d.id && x.alive && x.econ.school.seats.s > 1) || A.find(x => x.alive);
    e.laws.church = 'state'; e.laws.schooling = 'church';
    const es0 = e.econ.school.seats.s;
    for (let i = 0; i < 12; i++) { e.laws.church = 'state'; e.laws.schooling = 'church'; tick(g); g.pending.length = 0; }
    const handed = e.econ.school.seats.s < es0 * 0.8 && e.church.aid + e.church.grant > 0;
    // Church schools take only children of the faith.
    const wantOthers = (() => { const q = provincesOf(g, e.id)[0]; const rel = q.rel; q.rel = { [(e.faith + 1) % Math.max(2, g.faiths.length)]: 1 }; q.sch.c = 0; q.sch.s = 0; tick(g); g.pending.length = 0; const v = q.sch.c / Math.max(1, q.pop * schoolKidsShare(q)); q.rel = rel; return v; })();
    // Mass Literacy: more children per teacher.
    const pup0 = pupilsPerTeacher(c); const R = c.research; const had = R.done.includes('massLiteracy');
    if (!had) R.done.push('massLiteracy');
    const pup1 = pupilsPerTeacher(c);
    // Saves keep the rooms and the church.
    const h = deserializeGame(serializeGame(g));
    const saved = h.world.provinces.every((q, i) => JSON.stringify(q.sch || null) === JSON.stringify(g.world.provinces[i].sch ? JSON.parse(JSON.stringify(g.world.provinces[i].sch, saveReplacer)) : null)) && !!h.countries[c.id].church && h.countries[c.id].church.init === 1;
    tick(h);
    return { every, provsOk, books, rate, withSchools, none, home, cur: c.laws.church, prefState, prefSec, noPoints, seats0, seats1, state0, state1, news, wasMode, handed, wantOthers, pup0, pup1, had, saved, loadedOk: h.countries.every(x => !x.alive || x.church.init) };
  })()`);
  assert(r.every && r.provsOk, 'every nation has a church and schools, every province its rooms and children taught');
  assert(r.books, 'the church\'s books balance: tithes and grants in, schools, building and stipends out, the rest kept');
  assert(r.rate[0] > r.rate[1] && r.rate[1] > r.rate[2] || CHURCH.TITHE.state > CHURCH.TITHE.tolerant && CHURCH.TITHE.tolerant > CHURCH.TITHE.secular, 'a state church takes more than freedom of worship, which takes more than a secular state');
  assert(Math.abs(r.none - r.home) < 1e-9 && r.withSchools >= r.none, 'without schoolrooms only what people learn at home: ' + [r.none, r.home, r.withSchools]);
  assert(r.noPoints && (r.prefState > 0 || r.cur === 'state') && r.prefSec < r.prefState, 'the clergy want a state church and dread a secular one, from the church\'s purse, not fixed points: ' + [r.prefState, r.prefSec]);
  assert(r.seats1 < r.seats0 * 0.6 && r.state1 > r.state0, 'a secular state takes the church\'s schoolrooms over months: church ' + [r.seats0, r.seats1] + ' state ' + [r.state0, r.state1]);
  assert(r.news || r.wasMode === 'toState', 'the takeover is in the news');
  assert(r.handed, 'a state that leaves the schools to the church hands it its rooms and pays it for the children it teaches');
  assert(r.wantOthers < 0.01, 'church schools are built only for children of the faith: ' + r.wantOthers);
  assert(r.had || r.pup1 > r.pup0 * 1.2, 'Mass Literacy lets a teacher teach more children: ' + [r.pup0, r.pup1]);
  assert(r.saved && r.loadedOk, 'saves keep the schoolrooms and the church, and a loaded game runs on');
});

// Families to follow (households.js; "People with lives of their own", step 7).
test('families to follow: named households read from the pops, on their own stream, changing nothing', () => {
  const r = run(`(() => {
    const play = (g, n) => { for (let i = 0; i < n; i++) { tick(g); g.pending.length = 0; } };
    const state = g => { const d = readSave(serializeGame(g)); delete d.households; return JSON.stringify(d); };
    const a = createGame('homes1', { size: 'small', countries: 8 }); setPlayer(a, 0);
    const out = { start: householdsOf(a, a.countries[0]).length };
    play(a, 240);
    // The same world with the households switched off plays the same.
    const keep = [tickHouseholds, foundHouseholds];
    let b;
    try { tickHouseholds = () => {}; foundHouseholds = () => {}; b = createGame('homes1', { size: 'small', countries: 8 }); setPlayer(b, 0); play(b, 240); }
    finally { tickHouseholds = keep[0]; foundHouseholds = keep[1]; }
    out.same = state(a) === state(b) && a.rng.getState() === b.rng.getState();
    const H = a.households, live = H.list.filter(f => !f.gone);
    out.bad = []; out.lines = 0; out.kinds = new Set();
    for (const f of H.list) {
      const v = householdView(a, f), p = a.world.provinces[f.prov];
      out.lines += f.lines.length;
      if (f.lines.length > HOUSEHOLD.LINES) out.bad.push('too many lines');
      for (const l of f.lines) { if (/NaN|undefined|Infinity|null/.test(l.x)) out.bad.push(l.x); out.kinds.add(l.x.replace(/[A-Z][a-zöé]+|[0-9]+/g, '_').slice(0, 14)); }
      if (/NaN|undefined/.test(JSON.stringify(v))) out.bad.push('view of ' + f.name);
      if (!f.gone && (!p || p.owner !== f.nation || !(a.cultures[f.cu]) || !(a.faiths[f.fa]) || !POP_TYPES[f.t] || f.t === 'soldiers')) out.bad.push('placed wrongly: ' + f.name);
    }
    out.kinds = out.kinds.size;
    out.perNation = a.countries.filter(c => c.alive).map(c => householdsOf(a, c).filter(f => !f.gone).length);
    out.live = live.length;
    // Reading again changes nothing in the world; a save carries them and the stream.
    const before = state(a), rng0 = a.rng.getState();
    tickHouseholds(a); tickHouseholds(a);
    out.readOnly = state(a) === before && a.rng.getState() === rng0;
    const c2 = deserializeGame(serializeGame(a));
    out.saved = c2.households.list.length === a.households.list.length && homeRng(c2).getState() === a.households.rs;
    play(c2, 12); out.goesOn = c2.households.list.length > 0;
    const snap = structuredClone(snapshotGame(a));
    out.snap = snap.streams._homeRng === a._homeRng.getState() && snap.game.households.list.length === a.households.list.length;
    return out;
  })()`);
  assert(r.start >= 3, 'a new game starts with families to follow: ' + r.start);
  assert(r.same, 'the world plays the same with the households or without them');
  assert(!r.bad.length, 'every household is placed and told from real things: ' + r.bad.slice(0, 3).join(' | '));
  assert(r.perNation.every(n => n >= 3) && r.live <= r.perNation.length * 8, 'every nation keeps its households, and they do not pile up: ' + r.perNation);
  assert(r.lines > r.live * 3 && r.kinds >= 8, 'twenty years give them stories of many kinds: ' + r.lines + ' lines, ' + r.kinds + ' kinds');
  assert(r.readOnly, 'reading the month into the households changes nothing else');
  assert(r.saved && r.goesOn && r.snap, 'saves and snapshots carry the households and their stream: ' + [r.saved, r.goesOn, r.snap]);
});

test('families to follow: war, famine, removal and a new flag reach the household they would reach', () => {
  const r = run(`(() => {
    const g = createGame('homes2', { size: 'small', countries: 8 }); setPlayer(g, 0);
    for (let i = 0; i < 6; i++) { tick(g); g.pending.length = 0; }
    const H = g.households, out = {};
    const told = (f, re) => f.lines.some(l => re.test(l.x));
    const mine = id => H.list.filter(f => !f.gone && f.nation === id);
    // A son with the army, and the whole army killed this month.
    const c = g.countries[0], f = mine(0)[0];
    f.kids = [{ n: 'Testson', f: 0, b: g.month - 20 * 12, s: 1 }];
    c._warDead = (H.nat[0].wd || 0) + c.econ.popType.soldiers * 1e6;
    tickHouseholds(g);
    out.war = !f.kids.some(k => k.n === 'Testson') && told(f, /Testson, 20, was killed in the war/);
    // A famine that kills nearly everyone in the province.
    const f2 = mine(0).find(x => POP_TYPES[x.t].strata !== 'upper' && x !== f) || f, p2 = g.world.provinces[f2.prov];
    p2.famine = { since: g.month, cause: 'drought', dead: 0 }; tickHouseholds(g);
    out.hungry = told(f2, /Famine in/) && householdView(g, f2).hungry;
    p2.famine.dead = p2.pop * 1e6; tickHouseholds(g);
    out.famine = !!f2.gone && told(f2, /died in the famine/);
    p2.famine = undefined;
    // A massacre of their people where they live.
    const f3 = mine(1)[0], c3 = g.countries[1];
    c3.removalOp = { kind: 'massacre', p: f3.prov, cu: f3.cu, people: 'Test', last: { month: g.month, n: 1e12, dead: 1e12, to: null } };
    tickHouseholds(g);
    out.massacre = !!f3.gone && told(f3, /are killed with the other Test people/);
    // A deportation carries them to the province the batch went to.
    const f4 = mine(1).find(x => !x.gone), to = g.world.provinces.find(p => p.owner === 1 && p.pops && p.id !== f4.prov);
    if (to) {
      c3.removalOp = { kind: 'deport', p: f4.prov, cu: f4.cu, people: 'Test', last: { month: g.month, n: 1e12, dead: 0, to: to.id } };
      tickHouseholds(g);
      out.deported = f4.prov === to.id && told(f4, /Deported/);
    } else out.deported = true;
    c3.removalOp = null;
    // Their province passes to another nation.
    const f5 = mine(2)[0], p5 = g.world.provinces[f5.prov];
    p5.owner = 3; tickHouseholds(g);
    out.flag = f5.nation === 3 && told(f5, /live under a new flag/);
    // The nation that lost households is given new ones.
    out.refilled = mine(0).length >= 3 && mine(1).length >= 3;
    out.text = H.list.every(x => x.lines.every(l => !/NaN|undefined/.test(l.x)));
    return out;
  })()`);
  for (const k of ['war', 'hungry', 'famine', 'massacre', 'deported', 'flag', 'refilled', 'text']) assert(r[k], 'households: ' + k + ' ' + JSON.stringify(r));
});

test('arms in stages (14l step 3): rifles, ammunition and guns held in an arsenal, used up, sent abroad, and what the army is worth', () => {
  const r = run(`(() => {
    const g = createGame('arsenal-1', { model: 'continents', countries: 12 });
    for (let m = 0; m < 6; m++) { tick(g); g.pending.length = 0; }
    const out = { goods: ARMS_GOODS.every(k => GOODS[k] && PRODUCER_OF[k]), noOld: !GOODS.arms };
    const alive = g.countries.filter(c => c.alive && c.army > 1000);
    out.everyArsenal = alive.every(c => c.econ.arsenal && ARMS_GOODS.every(k => Number.isFinite(c.econ.arsenal[k]) && c.econ.arsenal[k] >= 0));
    out.recipes = { ammo: Object.keys(BUILDINGS.munitionsWorks.in), guns: Object.keys(BUILDINGS.gunFoundry.in) };
    out.machines = ['armsFactory', 'munitionsWorks', 'gunFoundry'].every(t => BUILDINGS[t].methods.length > 1);
    // Strength reads what the men hold: a nation is picked by its army (the largest), not by its random path.
    const c = alive.slice().sort((a, b) => b.army - a.army)[0], A = c.econ.arsenal, save = Object.assign({}, A);
    const s0 = strength(c);
    A.ammunition = 0; const noAmmo = strength(c);
    Object.assign(A, save); A.smallArms = 0; A.ammunition = 0; A.artillery = 0; const bare = strength(c);
    // Guns add to the army when they have shells: one standard park against two, each with a full reserve.
    const withGuns = k => { Object.assign(A, save); A.artillery = arsenalNeeds(c.army, A).gunStd * k; A.ammunition = arsenalNeeds(c.army, A).ammo * 2; return strength(c); };
    const oneGun = withGuns(1), moreGuns = withGuns(2);
    Object.assign(A, save);
    out.strength = { s0, noAmmo, bare, oneGun, moreGuns };
    // A battle fires ammunition and loses the rifles of the fallen, more for the beaten side.
    const B = Object.assign({}, A); arsenalBattle(c, 0.01, true);
    const won = { ammo: B.ammunition - A.ammunition, rifles: B.smallArms - A.smallArms };
    Object.assign(A, B); arsenalBattle(c, 0.01, false);
    out.battle = { won, lostRifles: B.smallArms - A.smallArms };
    Object.assign(A, save);
    // Arms sent abroad leave one arsenal and arrive in the other: nothing made or lost on the way.
    const F = alive.find(x => x !== c), FA = F.econ.arsenal;
    const before = ARMS_GOODS.map(k => A[k] + FA[k]);
    const sent = sendArms(c, F, armsBudget(c) * 6);
    out.sent = { value: sent.valueK, kept: ARMS_GOODS.every((k, i) => Math.abs(A[k] + FA[k] - before[i]) < 1e-6 * Math.max(1, before[i])), moved: ARMS_GOODS.some(k => sent.moved[k] > 0) };
    // The arms money: never more spent than the arms share of the budget, and what is not spent is not booked as spending.
    out.money = alive.every(x => (x.econ.armsSpent || 0) <= armsBudget(x) / 1e6 + 1e-9 && (x.econ.armsUnspent || 0) >= 0 && Math.abs(((x.econ.armsSpent || 0) + (x.econ.armsUnspent || 0)) - armsBudget(x) / 1e6) < 1e-6 * Math.max(1, armsBudget(x) / 1e6));
    out.budgetReads = projectBudget(c).armsUnspent >= 0;
    // The summary the military screen reads.
    const S = arsenalSummary(g, c);
    out.summary = S.rows.length === 3 && S.factor > 0 && Number.isFinite(S.battles);
    out.bad = __sane(g);
    return out;
  })()`);
  assert(r.goods && r.noOld, 'three arms goods, each with its works, and no single arms good');
  assert(r.everyArsenal, 'every nation with an army has an arsenal of the three');
  assert(r.recipes.ammo.includes('explosives') && r.recipes.guns.includes('steel'), 'ammunition from explosives, guns from steel: ' + JSON.stringify(r.recipes));
  assert(r.machines, 'the arms works have hand and machine methods');
  assert(r.strength.noAmmo < r.strength.s0 * 0.85 && r.strength.bare < r.strength.noAmmo && r.strength.bare < r.strength.s0 * 0.3, 'men without shells or rifles are worth less: ' + JSON.stringify(r.strength));
  assert(r.strength.moreGuns > r.strength.oneGun * 1.1, 'more guns behind the men, with their shells, add to the army: ' + JSON.stringify(r.strength));
  assert(r.battle.won.ammo > 0 && r.battle.won.rifles > 0 && r.battle.lostRifles > r.battle.won.rifles, 'a battle fires shells and loses rifles, more on the losing side: ' + JSON.stringify(r.battle));
  assert(r.sent.value > 0 && r.sent.kept && r.sent.moved, 'arms sent abroad move between arsenals and are conserved: ' + JSON.stringify(r.sent));
  assert(r.money && r.budgetReads, 'the arms money is spent or kept, never more than the arms budget');
  assert(r.summary, 'the arsenal summary has three rows');
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('arms in stages: a save from before has its one arms good turned into the three, an arsenal and munitions works and gun foundries', () => {
  const r = run(`(() => {
    const g = createGame('arsenal-old', { model: 'continents', countries: 12 });
    for (let m = 0; m < 4; m++) { tick(g); g.pending.length = 0; }
    // Read the save with every goods map under its names (readSave, where the compact save form exists).
    const d = typeof readSave === 'function' ? readSave(serializeGame(g)) : JSON.parse(serializeGame(g));
    // Make it look like a save from before: one arms good, no arsenals, arms factories only.
    const back = o => { if (!o || typeof o !== 'object' || Array.isArray(o) || !('smallArms' in o)) return; o.arms = o.smallArms; for (const k of ARMS_GOODS) delete o[k]; };
    let worksLv = 0;
    for (const c of d.countries) if (c.econ) { for (const k in c.econ) back(c.econ[k]); delete c.econ.arsenal; c.econ.armsRatio = 0.8; c.econ.stockpile = Object.assign(c.econ.stockpile || {}, { arms: 50 }); }
    for (const k in d.worldMarket) back(d.worldMarket[k]);
    for (const e of d.provEcon) for (const b of e.b) if (b.t === 'munitionsWorks' || b.t === 'gunFoundry' || b.t === 'armsFactory') { b.t = 'armsFactory'; worksLv += b.level; }
    // An arms embargo long standing between two AI nations, an arms export ban beside a coal ban, and a trust in arms.
    const ai = d.countries.filter(c => c.alive && c.id !== d.player && c.econ).map(c => c.id);
    d.embargoes = [{ by: ai[0], on: ai[1], g: 'arms', dir: 'sell', m: d.month - 120, v0: 0.3, bloc: null }];
    const banner = d.countries[ai[2]];
    banner.econ.exportBans = { arms: true, coal: true }; banner.econ.banSince = { arms: d.month - 3, coal: d.month - 3 };
    const firm = d.countries.map(c => (c.firms || [])[0]).find(f => f);
    if (firm) firm.trust = { armsFactory: { g: 'arms', since: d.month - 6, hold: 0, want: 0, sh: 0.5 } };
    const L = deserializeGame(JSON.stringify(d));
    const emb = L.embargoes.map(e => e.g).sort();
    const B = L.countries[ai[2]];
    const bans = { slots: banSlots(B.econ.exportBans), arms: ARMS_GOODS.every(k => B.econ.exportBans[k] && B.econ.banSince[k] != null) };
    B.econ.fulfill.grain = 0.5; aiEconLevers(L, B);
    bans.grain = !!B.econ.exportBans.grain;
    bans.fourth = toggleExportBan(L, B, 'iron').ok;
    const trustG = firm ? L.countries.map(c => (c.firms || []).find(f => f.id === firm.id)).find(f => f).trust.armsFactory.g : null;
    const lift = doTradeAction(L, L.countries[ai[0]], 'lift', L.countries[ai[1]], 'ammunition');
    const lv = { armsFactory: 0, munitionsWorks: 0, gunFoundry: 0 };
    for (const p of L.world.provinces) for (const b of p.buildings) if (b.t in lv) lv[b.t] += b.level;
    const out = { worksLv, lv, noArms: L.countries.every(c => !c.econ || (!('arms' in c.econ.prices) && !('armsRatio' in c.econ) && !(c.econ.stockpile && 'arms' in c.econ.stockpile))),
      arsenal: L.countries.filter(c => c.alive).every(c => c.econ.arsenal && c.econ.arsenal.smallArms >= 0), prices: L.countries.filter(c => c.alive).every(c => ARMS_GOODS.every(k => c.econ.prices[k] > 0)) };
    for (let m = 0; m < 6; m++) { tick(L); L.pending.length = 0; }
    out.bad = __sane(L);
    out.made = L.countries.filter(c => c.alive).reduce((s, c) => s + c.econ.S.ammunition + c.econ.S.artillery, 0);
    Object.assign(out, { emb, bans, trustG, lift: lift.ok, left: L.embargoes.map(e => e.g).sort(), strategic: ARMS_GOODS.every(k => EMBARGO.STRATEGIC[k]) && !('arms' in EMBARGO.STRATEGIC) });
    return out;
  })()`);
  assert(r.noArms && r.arsenal && r.prices, 'the old arms good, ratio and stockpile are gone and every nation has an arsenal and prices: ' + JSON.stringify(r));
  assert(r.emb.join() === 'ammunition,artillery,smallArms' && r.lift && !r.left.includes('ammunition') && !r.left.includes('arms'), 'an old arms embargo becomes one on each arms good, which can be lifted: ' + JSON.stringify(r));
  assert(r.strategic, 'the AI weighs embargoes on each arms good, not the old one');
  assert(r.bans.arms && r.bans.slots === 2 && r.bans.grain && !r.bans.fourth, 'an old arms export ban bans the three, which take one slot of the three, so a famine grain ban still fits and a fourth does not: ' + JSON.stringify(r.bans));
  assert(r.trustG === 'smallArms', 'a trust in arms (on a firm the save has) sells rifles: ' + r.trustG);
  assert(r.lv.armsFactory + r.lv.munitionsWorks + r.lv.gunFoundry === r.worksLv && r.lv.munitionsWorks > 0 && r.lv.gunFoundry > 0, 'the arms factories are split between the three works, none lost: ' + JSON.stringify(r));
  assert(r.made > 0, 'ammunition and guns are made after loading');
  assert(r.bad.length === 0, r.bad.join('; '));
});

test('spheres of influence: influence from debts, trade and ties; spheres and great powers earned; clients lean to their patron', () => {
  const r = run(`(() => {
    const g = createGame('sph', { size: 'small', countries: 12 });
    for (let i = 0; i < 4; i++) { tick(g); g.pending.length = 0; }
    const alive = g.countries.filter(c => c.alive && c.overlord == null).sort((a, b) => b.gdp - a.gdp);
    const P = alive[0], C = alive[alive.length - 1], R = alive[1];
    const before = influenceOf(g, P.id, C.id);
    // A debt: what C owes P counts, read from the loans payments.js records.
    C.extDebt = C.extDebt || {}; C.extDebt[P.id] = (C.extDebt[P.id] || 0) + C.gdp * 0.2;
    const debt = influenceOf(g, P, C, sphereCtx(g, true)).parts.debt;
    // Trade: most of C's trade with P.
    const S = sphereState(g); S.tv = {}; S.tv[spherePairKey(C.id, P.id)] = 1; S.tv[spherePairKey(C.id, R.id)] = 0.2;
    // An alliance, and the same government.
    if (!C.allies.includes(P.id)) { C.allies.push(P.id); P.allies.push(C.id); }
    C.gov = P.gov;
    const inf = influenceOf(g, P, C, sphereCtx(g, true));
    let sum = 0; for (const k of SPHERE_PART_KEYS) sum += inf.parts[k];
    const sizeOk = influenceOf(g, C, P, sphereCtx(g, true)).total === 0;
    // The quarterly refresh puts C in P's sphere and earns the great powers.
    const n = Math.max(3, Math.round(alive.length / 4));
    S.accN = 0; refreshSpheres(g);
    const patron = spherePatron(g, C.id), inSphere = sphereOf(g, P.id).includes(C.id);
    const gp = greatPowers(g);
    // Incumbency: a great power that falls just below the line keeps its rank.
    const held = earnGreatPowers(g, S.of, gp);
    // A war: C wants to stand by P, and hardly wants to fight it.
    const T = alive.find(x => x.id !== P.id && x.id !== C.id && !C.allies.includes(x.id) && !atWarWith(g, x.id, P.id));
    for (const x of g.countries) if (x.id !== C.id && x.id !== P.id) { x.allies = x.allies.filter(a => a !== C.id); }
    g.blocs = [];
    const war = declareWar(g, T.id, P.id);
    const withP = entryWish(g, war, C, 'b');
    C.allies = C.allies.filter(a => a !== P.id); P.allies = P.allies.filter(a => a !== C.id);
    const withPnoAlly = entryWish(g, war, C, 'b');
    // The patron defends its client when the client's side is losing.
    endWar(g, war, 'white');
    g.truces = {};
    const w2 = declareWar(g, T.id, C.id);
    for (const p of g.world.provinces) if (p.owner === C.id && p.id !== C.capital) p.occ = T.id;
    const defend = entryWish(g, w2, P, 'b');
    // Loans: a client asks its patron first.
    const stake = sphereStake(g, P, C);
    // Saves carry the spheres.
    const h = deserializeGame(serializeGame(g));
    const saved = h.spheres && h.spheres.of && h.spheres.of[C.id] && h.spheres.of[C.id].by === P.id && JSON.stringify(h.spheres.gp) === JSON.stringify(g.spheres.gp);
    // A few years of a world run clean, with the trade table filled from real flows.
    const g2 = createGame('sph2', { size: 'small', countries: 12 });
    for (let i = 0; i < 36; i++) { tick(g2); g2.pending.length = 0; }
    const tv = Object.keys(g2.spheres.tv).length, gp2 = greatPowers(g2).length, n2 = Math.max(3, Math.round(g2.countries.filter(c => c.alive && c.overlord == null).length / 4));
    const any = g2.countries.some(c => c.alive && influencesOver(g2, c.id).length);
    // The ambition to become a great power measures against the same ranking: right after a quarter's ranking, no
    // nation left outside stands above 100%, and every great power stands at 100% or more of the least of them.
    refreshSpheres(g2); g2._jgpMonth = -1;
    const outside = g2.countries.filter(c => c.alive && c.overlord == null && !isGreatPower(g2, c.id)).map(c => journalPowerRatio(g2, c));
    const inside = greatPowers(g2).map(id => journalPowerRatio(g2, g2.countries[id]));
    const ratio = { out: Math.max(...outside), in: Math.min(...inside), near: outside.filter(v => v > 0.8).length };
    return { before: before.total, debt, sum: +sum.toFixed(6), raw: +inf.raw.toFixed(6), total: inf.total, size: inf.size, sizeOk, patron, P: P.id, inSphere, gpN: gp.length, n, held: held.length,
      withP: withP && withP.w, why: withP && withP.why, withPnoAlly: withPnoAlly && withPnoAlly.w, defend: defend && defend.why, stake, saved, tv, gp2, n2, any, ratio, bad: __sane(g2) };
  })()`);
  assert(r.debt > 20, 'a debt of a fifth of the output to one power gives it a strong hold: ' + r.debt);
  assert(r.sum === r.raw && r.total > r.before, 'influence is the sum of its parts: ' + [r.sum, r.raw, r.total, r.before]);
  assert(r.sizeOk, 'a smaller nation has no influence over a larger one');
  assert(r.patron === r.P && r.inSphere, 'a nation held by debt, trade, alliance and a kindred government is in that power\'s sphere');
  assert(r.gpN === r.n && r.held === r.n, 'great powers are as many as before (a quarter, at least three): ' + [r.gpN, r.n, r.held]);
  assert(r.withP > 0 && r.withPnoAlly > 0, 'a client wants to stand by its patron in a war, even without an alliance: ' + [r.withP, r.withPnoAlly]);
  assert(r.defend && /sphere/.test(r.defend), 'a patron comes to the defence of a client that is losing: ' + r.defend);
  assert(r.stake === 1, "a client is the patron's stake when it asks for a loan");
  assert(r.saved, 'spheres and great powers travel in saves');
  assert(r.tv > 0 && r.any, 'the trade table fills from the real weekly flows, and influence follows');
  assert(r.gp2 === r.n2, 'a running world keeps the same number of great powers: ' + [r.gp2, r.n2]);
  assert(r.ratio.out <= 1 + 1e-9 && r.ratio.in >= 1 - 1e-9, 'the great-power ambition measures against the ranking that seats great powers: ' + JSON.stringify(r.ratio));
  assert(!r.bad.length, r.bad.join('; '));
});

let failed = 0;
for (const r of results) {
  console.log(`${r.ok ? '✓' : '✗'} ${r.name} (${r.ms}ms)`);
  if (!r.ok) { failed++; console.log('   ' + r.err.split('\n').slice(0, 4).join('\n   ')); }
}
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
