// Design rule 10, measured: how far the most industrial nations stand above the least industrial.
// Runs AI-only worlds and, at the given year, splits living nations into thirds by the share of their
// people working in factories, then compares output per person and army strength per soldier.
// Usage: node tools/industry-gap.js [--seeds 12] [--years 30] [--from 0] [--unclaimed none|some|much]
// With unclaimed land, native states (and states founded by colonized peoples) are left out of the thirds: the
// question is whether colonies feed the industrial nations, not how poor the colonized states are.
const { run } = require('./load').loadGame();
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const SEEDS = +opt('seeds', 12), YEARS = +opt('years', 30), FROM = +opt('from', 0), UNCLAIMED = opt('unclaimed', 'none');
const MODELS = ['continents', 'pangaea', 'archipelago'];
const ratios = [], armyR = [];
for (let i = FROM; i < FROM + SEEDS; i++) {
  const r = run(`(() => {
    const g = createGame('bal-${i}', { model: '${MODELS[i % 3]}', countries: 14${UNCLAIMED !== 'none' ? `, unclaimed: '${UNCLAIMED}'` : ''} });
    for (let m = 0; m < ${YEARS} * 12; m++) { tick(g); g.pending.length = 0; }
    const rows = g.countries.filter(c => c.alive && c.pop > 0 && !c.native).map(c => {
      let fac = 0;
      for (const p of provincesOf(g, c.id)) for (const b of p.buildings) if (BUILDINGS[b.t].kind === 'Industry') fac += b.level * (b.staff == null ? 1 : b.staff);
      const soldiers = c.econ.popType ? c.econ.popType.soldiers || 0 : 0;
      return { ind: fac * 1000 / c.pop, pc: (c.econ.gdpRealM || c.econ.gdpM) / c.pop, army: c.army > 0 ? strength(c) * 1000 / c.army : null };
    }).sort((a, b) => b.ind - a.ind);
    const n = Math.floor(rows.length / 3), top = rows.slice(0, n), bot = rows.slice(-n);
    const mean = (a, k) => a.reduce((s, x) => s + (x[k] || 0), 0) / Math.max(1, a.length);
    return JSON.stringify({ pc: mean(top, 'pc') / Math.max(1e-12, mean(bot, 'pc')), army: mean(bot, 'army') > 0 ? mean(top, 'army') / mean(bot, 'army') : null, indTop: mean(top, 'ind'), indBot: mean(bot, 'ind') });
  })()`);
  const o = JSON.parse(r);
  ratios.push(o.pc); if (o.army != null) armyR.push(o.army);
  console.log(`bal-${i}: output per person, industrial third / agrarian third ${o.pc.toFixed(2)}; army per soldier ${o.army == null ? '-' : o.army.toFixed(2)}; factory share ${(o.indTop * 100).toFixed(1)}% vs ${(o.indBot * 100).toFixed(1)}%`);
}
const m = a => a.reduce((s, x) => s + x, 0) / a.length, se = a => Math.sqrt(a.reduce((s, x) => s + (x - m(a)) ** 2, 0) / (a.length - 1) / a.length);
console.log(`\nOutput per person ratio: ${m(ratios).toFixed(2)} ± ${se(ratios).toFixed(2)} (target at least 2 by year 30)`);
if (armyR.length) console.log(`Army strength per soldier ratio: ${m(armyR).toFixed(2)} ± ${se(armyR).toFixed(2)}`);
