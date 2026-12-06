// Multi-century headless simulation stress test & memory/invariant profiler.
// Usage:
//   node tools/stress-test.js [--years 250] [--seeds 3] [--seed name] [--size small] [--countries 10] [--every 6] [--out report.json]
const fs = require('fs');
const { loadGame } = require('./load');
const { installInvariants } = require('./invariants');

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 && args[i + 1] != null ? args[i + 1] : d; };
const YEARS = Math.max(1, +opt('years', 250));
const SEEDS = Math.max(1, +opt('seeds', 3));
const FIXED_SEED = opt('seed', null);
const SIZE = opt('size', 'small');
const COUNTRIES = Math.max(4, +opt('countries', 10));
const EVERY = Math.max(1, +opt('every', 6));
const OUT_FILE = opt('out', null);
const MODELS = ['continents', 'pangaea', 'archipelago'];
const DEFAULT_CHECKPOINTS = [1, 10, 50, 100, 250, 500, 1000];

const cpArg = opt('checkpoints', null);
const CHECKPOINTS = [...new Set(
  (cpArg ? cpArg.split(',').map(Number) : DEFAULT_CHECKPOINTS.filter(y => y <= YEARS))
    .concat([YEARS])
    .filter(y => y >= 1 && y <= YEARS)
)].sort((a, b) => a - b);

function memStatsMB() {
  const m = process.memoryUsage();
  return {
    rssMB: +(m.rss / 1048576).toFixed(1),
    heapUsedMB: +(m.heapUsed / 1048576).toFixed(1),
    heapTotalMB: +(m.heapTotal / 1048576).toFixed(1),
  };
}

function runWorld(seed, model) {
  const { ctx, run } = loadGame();
  installInvariants(run);
  const cpSet = new Set(CHECKPOINTS.map(y => y * 12));
  const totalMonths = YEARS * 12;

  run(`(() => {
    globalThis.__g = createGame(${JSON.stringify(seed)}, { model: ${JSON.stringify(model)}, size: ${JSON.stringify(SIZE)}, countries: ${COUNTRIES} });
    setPlayer(__g, 0);
    globalThis.__prevOwners = __g.world.provinces.map(p => p.owner);
    globalThis.__prevGovs = __g.countries.map(c => c.gov);
    globalThis.__terrTransfers = 0;
    globalThis.__formations = 0;
    globalThis.__seenEverAlive = new Set(__g.countries.filter(c => c.alive).map(c => c.id));
    globalThis.__broken = {};
    globalThis.__defaults = 0;
    globalThis.__bankCrises = 0;
    globalThis.__prevDefaults = __g.countries.map(c => (c.debt && c.debt.defaulted) ? 1 : 0);
    globalThis.__prevBankC = __g.countries.map(c => (c.econ && c.econ.bankCrisis > 0) ? 1 : 0);
    globalThis.__pop0 = __g.countries.reduce((s, c) => s + (c.alive ? c.pop : 0), 0);
    globalThis.__prevPop = globalThis.__pop0;
    globalThis.__prevYear = 0;
  })()`);

  const worldT0 = Date.now();
  let winT0 = worldT0;
  let winMonths = 0;
  const snapshots = [];

  for (let m = 1; m <= totalMonths; m++) {
    const step = run(`(() => {
      const g = globalThis.__g;
      tick(g);
      g.pending.length = 0;
      const provs = g.world.provinces;
      for (let i = 0; i < provs.length; i++) {
        if (provs[i].owner !== __prevOwners[i]) { __terrTransfers++; __prevOwners[i] = provs[i].owner; }
      }
      for (let i = 0; i < g.countries.length; i++) {
        const c = g.countries[i];
        if (c.alive && !__seenEverAlive.has(c.id)) { __seenEverAlive.add(c.id); __formations++; }
        const def = c.alive && c.debt && c.debt.defaulted ? 1 : 0;
        if (def && !__prevDefaults[i]) __defaults++;
        __prevDefaults[i] = def;
        const bc = c.alive && c.econ && c.econ.bankCrisis > 0 ? 1 : 0;
        if (bc && !__prevBankC[i]) __bankCrises++;
        __prevBankC[i] = bc;
      }
      if (${m} % ${EVERY} === 0 || ${cpSet.has(m)}) {
        for (const b of checkInvariants(g)) {
          const k = b.split(':')[0];
          if (!__broken[k]) __broken[k] = { count: 0, first: b + ' (month ' + g.month + ')' };
          __broken[k].count++;
        }
      }
      ${cpSet.has(m) ? `
      const alive = g.countries.filter(c => c.alive);
      let pop = 0, gdpReal = 0, gdpNom = 0, supply = 0, demand = 0, rev = 0, spend = 0, debtSum = 0, debtMax = 0, mil = 0, allyPairs = 0;
      for (const c of alive) {
        pop += c.pop;
        const yReal = yearlyOf(c.econ.gdpRealM || c.econ.gdpM);
        gdpReal += yReal;
        gdpNom += c.gdpNom || c.gdp;
        for (const gk of GOOD_KEYS) { supply += c.econ.S[gk] || 0; demand += c.econ.D[gk] || 0; }
        if (c.budget) { rev += yearlyOf(c.budget.revenue || 0); spend += yearlyOf(c.budget.spend || 0); }
        const dr = Math.max(0, -c.treasury) / Math.max(1e-6, c.gdpNom || c.gdp);
        debtSum += dr;
        if (dr > debtMax) debtMax = dr;
        mil += typeof strength === 'function' ? strength(c) : (c.army || 0);
        for (const a of c.allies || []) if (a > c.id && g.countries[a] && g.countries[a].alive) allyPairs++;
      }
      const wm = g.worldMarket && g.worldMarket.prices;
      let pSum = 0, pMin = Infinity, pMax = 0;
      for (const gk of GOOD_KEYS) {
        const r = (wm ? wm[gk] : GOODS[gk].base) / GOODS[gk].base;
        pSum += r;
        if (r < pMin) pMin = r;
        if (r > pMax) pMax = r;
      }
      const yr = ${m / 12};
      const dtYr = yr - __prevYear;
      const popWinAnn = __prevPop > 0 && dtYr > 0 ? (Math.pow(pop / __prevPop, 1 / dtYr) - 1) * 100 : 0;
      __prevPop = pop; __prevYear = yr;
      return {
        year: yr,
        month: g.month,
        totalCountries: g.countries.length,
        survivors: alive.length,
        formations: __formations,
        totalPop: Math.round(pop),
        popPctFromStart: __pop0 > 0 ? +((pop / __pop0 - 1) * 100).toFixed(2) : 0,
        popAnnWinPct: +popWinAnn.toFixed(3),
        gdpRealAnnualB: +(gdpReal / 1e6).toFixed(2),
        gdpNomAnnualB: +gdpNom.toFixed(2),
        supplyTotal: +supply.toFixed(1),
        demandTotal: +demand.toFixed(1),
        priceMeanRel: +(pSum / GOOD_KEYS.length).toFixed(3),
        priceMinRel: +pMin.toFixed(3),
        priceMaxRel: +pMax.toFixed(3),
        budgetRevB: +rev.toFixed(2),
        budgetSpendB: +spend.toFixed(2),
        debtMeanPct: alive.length ? +(debtSum / alive.length * 100).toFixed(1) : 0,
        debtMaxPct: +(debtMax * 100).toFixed(1),
        defaultsCum: __defaults,
        bankCrisesCum: __bankCrises,
        activeWars: g.wars.length,
        cumWars: g.stats.wars,
        regimeChanges: g.stats.regimeChanges,
        alliances: allyPairs,
        territorialTransfers: __terrTransfers,
        militaryStrength: +mil.toFixed(1),
        brokenCount: Object.keys(__broken).length,
      };` : 'null'}
    })()`);

    winMonths++;
    if (step) {
      const now = Date.now();
      const mem = memStatsMB();
      const snap = Object.assign(step, {
        msPerMoWindow: +((now - winT0) / Math.max(1, winMonths)).toFixed(2),
        msPerMoCum: +((now - worldT0) / m).toFixed(2),
        elapsedSec: +((now - worldT0) / 1000).toFixed(1),
      }, mem);
      snapshots.push(snap);
      winT0 = now;
      winMonths = 0;
      console.log(
        `  [${seed}/${model}] ${String(snap.year).padStart(4)}y | pop=${snap.totalPop.toLocaleString()} (${snap.popPctFromStart >= 0 ? '+' : ''}${snap.popPctFromStart}%) | rgdp=$${snap.gdpRealAnnualB}B | p=[${snap.priceMinRel}..${snap.priceMaxRel}] | debtMean=${snap.debtMeanPct}% max=${snap.debtMaxPct}% | alive=${snap.survivors} wars=${snap.cumWars} reg=${snap.regimeChanges} xfer=${snap.territorialTransfers} | ${snap.msPerMoWindow}ms/mo | rss=${snap.rssMB}MB heap=${snap.heapUsedMB}MB`
      );
    }
  }

  const broken = run('__broken');
  const finiteOk = snapshots.every(s =>
    Number.isFinite(s.totalPop) && s.totalPop > 0 &&
    Number.isFinite(s.gdpRealAnnualB) && s.gdpRealAnnualB > 0 &&
    Number.isFinite(s.supplyTotal) && s.supplyTotal > 0 &&
    Number.isFinite(s.demandTotal) && s.demandTotal > 0 &&
    Number.isFinite(s.priceMeanRel) && s.priceMinRel >= 0.24 && s.priceMaxRel <= 4.01 &&
    Number.isFinite(s.debtMeanPct) && s.survivors >= 1
  );
  const brokenKeys = Object.keys(broken);
  return {
    seed, model, size: SIZE, countries: COUNTRIES, years: YEARS,
    elapsedSec: +((Date.now() - worldT0) / 1000).toFixed(1),
    finiteAndConsistent: finiteOk && brokenKeys.length === 0,
    broken,
    snapshots,
  };
}

const seedList = FIXED_SEED
  ? [[FIXED_SEED, MODELS[0]]]
  : Array.from({ length: SEEDS }, (_, i) => ['stress-' + i, MODELS[i % MODELS.length]]);

console.log(`Stress test: ${seedList.length} world(s) × ${YEARS} years (size=${SIZE}, countries=${COUNTRIES}, invariants every ${EVERY}m, checkpoints=${CHECKPOINTS.join(',')})`);
const results = [];
let allOk = true;
for (const [seed, model] of seedList) {
  console.log(`\nRunning ${seed} (${model})...`);
  const res = runWorld(seed, model);
  results.push(res);
  if (!res.finiteAndConsistent) allOk = false;
  const bk = Object.keys(res.broken);
  console.log(`Result ${seed}: ${res.finiteAndConsistent ? 'PASS' : 'FAIL'} (${res.elapsedSec}s, broken invariants: ${bk.length ? bk.join(', ') : 'none'})`);
  for (const k of bk) console.log(`  ✗ ${k} (${res.broken[k].count}x): ${res.broken[k].first}`);
}

if (OUT_FILE) {
  fs.writeFileSync(OUT_FILE, JSON.stringify({ date: new Date().toISOString(), config: { YEARS, SEEDS: seedList.length, SIZE, COUNTRIES, EVERY, CHECKPOINTS }, allOk, results }, null, 2));
  console.log(`\nWrote JSON report to ${OUT_FILE}`);
}
process.exit(allOk ? 0 : 1);
