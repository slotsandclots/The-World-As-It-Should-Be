// Working hours and child labor (social-reform laws, step 3): the same worlds played with every nation held
// at each option of one law, compared at year 30.
// Usage: node tools/work-laws.js [--seeds 3] [--from 0] [--years 30] [--law hours|childLabor|both]
// Every nation in a world is set to the option each month (its AI and its movements cannot change it), so the
// columns differ only by the law. The numbers are means over the nations alive at the end; unemployment, the
// wage share and loyalty are averaged over the last ten years.
const { run } = require('./load').loadGame();

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const SEEDS = +opt('seeds', 3), FROM = +opt('from', 0), YEARS = +opt('years', 30), LAW = opt('law', 'both');
const MODELS = ['continents', 'pangaea', 'archipelago'];
const LAWS = { hours: ['unlimited', 'ten', 'eight'], childLabor: ['allowed', 'restricted', 'banned'] };

function play(seed, model, cat, o) {
  return run(`(() => {
    const g = createGame(${JSON.stringify(seed)}, { model: ${JSON.stringify(model)}, countries: 14 });
    const cat = ${JSON.stringify(cat)}, o = ${JSON.stringify(o)}, months = ${YEARS} * 12;
    const hold = () => { for (const c of g.countries) if (c.alive) { ensureLaws(c); c.laws[cat] = o; if (c.reform && c.reform.cat === cat) c.reform = null; } };
    const gdp0 = {}, last = { u: [], ws: [], biz: [], wrk: [] };
    hold();
    for (let m = 0; m < months; m++) {
      hold(); tick(g); g.pending.length = 0;
      if (m === 11) for (const c of g.countries) if (c.alive) gdp0[c.id] = (c.econ.gdpRealM || c.econ.gdpM) / c.pop;
      if (m >= months - 120 && m % 12 === 0) for (const c of g.countries) if (c.alive) {
        last.u.push(c.econ.unemployment); last.ws.push((c.econ.wageBillM || 0) / c.econ.gdpM); last.biz.push(c.factions.business); last.wrk.push(c.factions.workers);
      }
    }
    const A = g.countries.filter(c => c.alive && gdp0[c.id] > 0), mean = f => A.reduce((s, c) => s + f(c), 0) / Math.max(1, A.length), avg = a => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);
    const staff = c => { let s = 0, n = 0; for (const p of provincesOf(g, c.id)) for (const b of p.buildings) { s += b.level * b.active * (b.staff == null ? 1 : b.staff); n += b.level * b.active; } return n > 0 ? s / n : 1; };
    return {
      growth: mean(c => (Math.pow((c.econ.gdpRealM || c.econ.gdpM) / c.pop / gdp0[c.id], 1 / (${YEARS} - 1)) - 1) * 100),
      output: mean(c => (c.econ.gdpRealM || c.econ.gdpM) / c.pop * 1000),
      unemployment: avg(last.u) * 100, wageShare: avg(last.ws) * 100,
      solWorkers: mean(c => c.econ.solType.workers), solLaborers: mean(c => c.econ.solType.laborers), solClerks: mean(c => c.econ.solType.clerks), solPeasants: mean(c => c.econ.solType.peasants), solAll: mean(c => c.econ.avgSol),
      incWorkers: mean(c => c.econ.incType.workers / Math.max(1e-9, c.econ.cost.basic)),
      literacy: mean(c => c.econ.literacy * 100), peasants: mean(c => c.econ.popType.peasants / c.pop * 100), staffing: mean(staff) * 100,
      business: avg(last.biz), workers: avg(last.wrk), nations: A.length,
    };
  })()`);
}

const LABELS = {
  growth: 'Growth per person, %/yr', output: 'Output per person at the end ($/month)', unemployment: 'Unemployment, % (last 10 yrs)', wageShare: "Wages in the works, % of GDP (last 10 yrs)",
  solWorkers: "Workers' living standard", solLaborers: "Laborers' living standard", solClerks: "Clerks' living standard", solPeasants: "Peasants' living standard", solAll: 'Living standard, all',
  incWorkers: "Workers' income, in basic baskets", literacy: 'Literacy, %', peasants: 'Peasants, % of people', staffing: 'Places in the works filled, %',
  business: 'Business loyalty (last 10 yrs)', workers: "Workers' loyalty (last 10 yrs)", nations: 'Nations alive',
};
const t0 = Date.now();
for (const cat of LAW === 'both' ? Object.keys(LAWS) : [LAW]) {
  const rows = {};
  for (const o of LAWS[cat]) rows[o] = [];
  for (let i = FROM; i < FROM + SEEDS; i++) for (const o of LAWS[cat]) rows[o].push(play('bal-' + i, MODELS[i % MODELS.length], cat, o));
  console.log(`\n${cat}: ${SEEDS} worlds (bal-${FROM}..${FROM + SEEDS - 1}) x ${YEARS} years, every nation held at the option`);
  console.log(['', ...LAWS[cat]].map((x, j) => j ? x.padStart(12) : ''.padEnd(46)).join(''));
  for (const k in LABELS) console.log(LABELS[k].padEnd(46) + LAWS[cat].map(o => (rows[o].reduce((s, r) => s + r[k], 0) / rows[o].length).toFixed(2).padStart(12)).join(''));
  if (opt('json', null)) require('fs').writeFileSync(opt('json') + '.' + cat + '.json', JSON.stringify(rows));
}
console.error(`${((Date.now() - t0) / 1000).toFixed(0)}s`);
