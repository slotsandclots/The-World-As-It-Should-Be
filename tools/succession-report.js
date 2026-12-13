// Succession report: what the ruling houses do to who rules (ROADMAP "Ruling houses and dynasties", from step 2).
// Runs AI-only worlds (the balance report's seeds) and counts, per world: the monarchies and how long they
// last, legitimacy and stability in them, regime changes out of and into monarchy, deaths on the throne and
// how the crown passed (within the house, to a child under a regent, or with no heir of the blood left),
// months a throne stood without an heir, and houses that died out.
// Usage:
//   node tools/succession-report.js [--seeds 6] [--from 0] [--years 40] [--out file.json]
//   node tools/succession-report.js --compare a-0.json,a-6.json b-0.json,b-6.json   (means and standard errors)
// It runs on a branch without the step too (the house counts are then zero), so main can be the baseline.
const fs = require('fs');

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };

const stat = (W, k) => {
  const v = W.map(w => w[k]).filter(x => typeof x === 'number' && isFinite(x));
  const m = v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
  const sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, v.length - 1));
  return { m, se: sd / Math.sqrt(Math.max(1, v.length)), n: v.length };
};
const fmt = v => (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 1 ? v.toFixed(2) : v.toFixed(3));
const loadSet = list => list.split(',').flatMap(f => JSON.parse(fs.readFileSync(f, 'utf8')).worlds);

if (args.includes('--compare')) {
  const i = args.indexOf('--compare');
  const A = loadSet(args[i + 1]), B = loadSet(args[i + 2]);
  console.log(`worlds ${A.length} vs ${B.length}`);
  for (const k of Object.keys(B[0]).filter(k => typeof B[0][k] === 'number')) {
    const a = stat(A, k), b = stat(B, k), se = Math.sqrt(a.se ** 2 + b.se ** 2), z = se > 0 ? (b.m - a.m) / se : 0;
    console.log((k + ' '.repeat(34)).slice(0, 34), fmt(a.m).padStart(9), '->', fmt(b.m).padStart(9), '  ', (z >= 0 ? '+' : '') + z.toFixed(1) + ' SE');
  }
  process.exit(0);
}

const { run } = require('./load').loadGame();
const SEEDS = +opt('seeds', 6), YEARS = +opt('years', 40), FROM = +opt('from', 0);
const MODELS = ['continents', 'pangaea', 'archipelago'];
const worlds = [];
for (let i = FROM; i < FROM + SEEDS; i++) {
  const seed = 'bal-' + i, model = MODELS[i % MODELS.length];
  const w = run(`(() => {
    const g = createGame(${JSON.stringify(seed)}, { model: ${JSON.stringify(model)}, countries: 14 });
    const isMon = c => c.gov === 'absMonarchy' || c.gov === 'constMonarchy';
    let crownDeaths = 0;
    const keepNews = logNews;
    logNews = (game, text, kind, ids) => { if (/^(The (Queen|King) of .* has died|(Queen|King) .* has died at age)/.test(text)) crownDeaths++; keepNews(game, text, kind, ids); };
    const mon0 = g.countries.filter(c => c.alive && isMon(c)).length;
    let monMonths = 0, absMonths = 0, legA = 0, stabA = 0, legC = 0, stabC = 0, constMonths = 0, noHeir = 0, regencyMonths = 0, childCrown = 0;
    // Royal marriages (step 3): relations between pairs of monarchies with a marriage standing and without, sampled yearly;
    // alliances and wars between married pairs; claims that are a cause.
    let relWed = 0, nWed = 0, relUnwed = 0, nUnwed = 0, allyWed = 0, allyUnwed = 0, causeYears = 0;
    for (let m = 0; m < ${YEARS} * 12; m++) {
      tick(g); g.pending.length = 0;
      if (g.month % 12 === 0 && g.kin && typeof dynasticTies === 'function') {
        const mons = g.countries.filter(c => c.alive && isMon(c));
        for (let i = 0; i < mons.length; i++) for (let j = i + 1; j < mons.length; j++) {
          const a = mons[i], b = mons[j], r = relation(g, a.id, b.id), al = a.allies.includes(b.id) ? 1 : 0;
          if (dynasticTies(g, a.id, b.id).length) { relWed += r; nWed++; allyWed += al; } else { relUnwed += r; nUnwed++; allyUnwed += al; }
        }
        for (const a of g.countries) for (const b of g.countries) if (a.alive && b.alive && a !== b) { const x = dynasticClaim(g, a, b); if (x && x.cause) causeYears++; }
      }
      for (const c of g.countries) {
        if (!c.alive || !isMon(c)) continue;
        monMonths++;
        if (c.gov === 'absMonarchy') {
          absMonths++; legA += c.legitimacy; stabA += c.stability;
          if (!c.heir) noHeir++;
          if (c.regency) regencyMonths++;
        } else {
          constMonths++; legC += c.legitimacy; stabC += c.stability;
          if (c.monarch && c.monarch.age < 16) childCrown++;
          if (g.kin && typeof lineOfSuccession === 'function' && typeof reigningHouse === 'function') { const h = reigningHouse(g, c); if (h && !lineOfSuccession(g, h, c, 1).length) noHeir++; }
        }
      }
    }
    logNews = keepNews;
    const regimes = g.chronicle.filter(r => r.t === 'regime');
    const R = (g.kin && g.kin.records) || [];
    const n = t => R.filter(r => r.t === t).length;
    const royal = g.kin ? Object.values(g.kin.houses).filter(h => h.kind === 'royal') : [];
    const reigning = royal.filter(h => h.status === 'reigning');
    const living = h => h.members.filter(id => g.kin.people[id] && g.kin.people[id].died == null).length;
    return {
      seed: ${JSON.stringify(seed)},
      regimeChanges: g.stats.regimeChanges,
      monarchiesStart: mon0, monarchiesEnd: g.countries.filter(c => c.alive && isMon(c)).length,
      monarchyYears: monMonths / 12, absYears: absMonths / 12, constYears: constMonths / 12,
      outOfMonarchy: regimes.filter(r => r.d && ['absMonarchy', 'constMonarchy'].includes(r.d.from) && !['absMonarchy', 'constMonarchy'].includes(r.d.to)).length,
      intoMonarchy: regimes.filter(r => r.d && !['absMonarchy', 'constMonarchy'].includes(r.d.from) && ['absMonarchy', 'constMonarchy'].includes(r.d.to)).length,
      betweenMonarchies: regimes.filter(r => r.d && ['absMonarchy', 'constMonarchy'].includes(r.d.from) && ['absMonarchy', 'constMonarchy'].includes(r.d.to)).length,
      legitimacyAbs: absMonths ? legA / absMonths : null, stabilityAbs: absMonths ? stabA / absMonths : null,
      legitimacyConst: constMonths ? legC / constMonths : null, stabilityConst: constMonths ? stabC / constMonths : null,
      crownDeaths,
      crownDeathsPerCentury: monMonths ? crownDeaths / (monMonths / 1200) : null,
      inHouse: n('succession'), crises: n('crisis'), newHouses: n('newHouse'), regencies: n('regency'), cameOfAge: n('majority'),
      heirChanges: n('heir'), restored: n('restored'), keptCrown: n('keeps'), fell: n('fall'), extinct: n('extinct'),
      crisesPerCentury: monMonths ? n('crisis') / (monMonths / 1200) : null,
      regenciesPerCentury: monMonths ? n('regency') / (monMonths / 1200) : null,
      crisisShare: crownDeaths ? n('crisis') / crownDeaths : null,
      noHeirShare: monMonths ? noHeir / monMonths : null,
      regencyShare: absMonths ? regencyMonths / absMonths : null,
      childCrownShare: constMonths ? childCrown / constMonths : null,
      royalHouses: royal.length, reigningHouses: reigning.length,
      livingPerReigningHouse: reigning.length ? reigning.reduce((s, h) => s + living(h), 0) / reigning.length : null,
      records: R.length,
      matchesProposed: (g.stats.matches || {}).proposed || 0, matchesRefused: (g.stats.matches || {}).refused || 0,
      weddings: (g.stats.matches || {}).weddings || 0, alliancesByMarriage: (g.stats.matches || {}).allied || 0,
      tiesBrokenByWar: (g.stats.matches || {}).ended_war || 0, annulled: (g.stats.matches || {}).ended_annulled || 0,
      foreignHeirs: (g.stats.matches || {}).foreignHeirs || 0, crownsDenied: g.chronicle.filter(r => r.t === 'crownDenied').length,
      claimCauseYears: causeYears,
      relMarriedPairs: nWed ? relWed / nWed : null, relUnmarriedPairs: nUnwed ? relUnwed / nUnwed : null,
      alliedMarriedPairs: nWed ? allyWed / nWed : null, alliedUnmarriedPairs: nUnwed ? allyUnwed / nUnwed : null,
      marriedPairYears: nWed,
    }; })()`);
  worlds.push(w);
  console.log(`  ${w.seed}: monarchies ${w.monarchiesStart} -> ${w.monarchiesEnd}, ${w.monarchyYears.toFixed(0)} monarchy-years, deaths on the throne ${w.crownDeaths} (in the house ${w.inHouse}, no heir ${w.crises}, regencies ${w.regencies}), regime changes ${w.regimeChanges}`);
}
console.log(`\nSuccession report: ${worlds.length} worlds x ${YEARS} years`);
for (const k of Object.keys(worlds[0]).filter(k => typeof worlds[0][k] === 'number')) { const s = stat(worlds, k); console.log('  ' + (k + ' '.repeat(30)).slice(0, 30), fmt(s.m).padStart(9), '±', fmt(s.se)); }
const out = opt('out', null);
if (out) { fs.writeFileSync(out, JSON.stringify({ date: new Date().toISOString(), years: YEARS, worlds }, null, 1)); console.log('Saved to ' + out); }
