// What each good costs a month of the simulation (ROADMAP 14l step 1).
// Loads the game with K extra synthetic goods (pairs: a raw good from forest land and a
// processed good made from it, bought in everyday needs), runs the same worlds, and
// reports the milliseconds a month against K = 0.
// Usage: node tools/goods-cost.js [--seeds 3] [--years 10] [--extra 0,8,16,32]
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { SIM_FILES } = require('./load');

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const SEEDS = +opt('seeds', 3), YEARS = +opt('years', 10);
const EXTRA = opt('extra', '0,8,16,32').split(',').map(Number);

function patchEconomy(src, k) {
  if (!k) return src;
  const pairs = Math.ceil(k / 2);
  const goods = [], blds = [], needs = [];
  for (let i = 0; i < pairs; i++) {
    goods.push(`GOODS.xraw${i} = { name: 'Raw ${i}', base: 25, cat: 'Raw' };`);
    blds.push(`BUILDINGS.xmine${i} = { name: 'X mine ${i}', kind: 'Extraction', res: 'forest', out: { xraw${i}: 40 }, in: { tools: 1.5 }, jobs: MINE_JOBS, cost: 20000 };`);
    if (2 * i + 1 < k) {
      goods.push(`GOODS.xmade${i} = { name: 'Made ${i}', base: 50, cat: 'Consumer' };`);
      blds.push(`BUILDINGS.xworks${i} = { name: 'X works ${i}', kind: 'Industry', out: { xmade${i}: 30 }, in: { xraw${i}: 20 }, jobs: FACTORY_JOBS, cost: 38000 };`);
      needs.push(`NEEDS.everyday.push({ goods: ['xmade${i}'], q: 0.0001 });`);
    } else needs.push(`NEEDS.everyday.push({ goods: ['xraw${i}'], q: 0.0001 });`);
  }
  src = src.replace('const GOOD_KEYS = Object.keys(GOODS);', goods.join('\n') + '\nconst GOOD_KEYS = Object.keys(GOODS);');
  src = src.replace('const BUILDING_KEYS = Object.keys(BUILDINGS);', blds.join('\n') + '\n' + needs.join('\n') + '\nconst BUILDING_KEYS = Object.keys(BUILDINGS);');
  return src;
}

function load(k) {
  const ctx = vm.createContext({ console, Math, JSON });
  for (const f of SIM_FILES) {
    let src = fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8');
    if (f === 'economy') src = patchEconomy(src, k);
    vm.runInContext(src, ctx, { filename: f + '.js' });
  }
  return code => vm.runInContext(code, ctx);
}

const MODELS = ['continents', 'pangaea', 'archipelago'];
const rows = [];
for (const k of EXTRA) {
  const run = load(k);
  let ms = 0, months = 0, goods = 0;
  for (let i = 0; i < SEEDS; i++) {
    const r = run(`(() => {
      const g = createGame('cost-${i}', { model: '${MODELS[i % 3]}', countries: 14 });
      for (let m = 0; m < 12; m++) { tick(g); g.pending.length = 0; } // warm up
      const t = Date.now(), n = ${YEARS * 12};
      for (let m = 0; m < n; m++) { tick(g); g.pending.length = 0; }
      return { ms: Date.now() - t, n, goods: GOOD_KEYS.length };
    })()`);
    ms += r.ms; months += r.n; goods = r.goods;
  }
  rows.push({ extra: k, goods, msMonth: ms / months });
  console.log(`goods ${goods} (+${k}): ${(ms / months).toFixed(1)} ms a month`);
}
const b = rows[0];
for (const r of rows.slice(1)) console.log(`+${r.extra} goods: +${(r.msMonth - b.msMonth).toFixed(1)} ms a month, ${((r.msMonth - b.msMonth) / r.extra).toFixed(2)} ms per good (${((r.msMonth / b.msMonth - 1) * 100 / r.extra).toFixed(1)}% per good)`);
