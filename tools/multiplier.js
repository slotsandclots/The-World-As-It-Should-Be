// The fiscal multiplier, measured (ROADMAP, Milestone 4c, step 2): how much real output a point of state
// spending buys, in a slump and in a boom. In AI-only worlds, at a few moments in each world, the world is
// copied twice; in one copy a single nation spends SHOCK points of GDP more on a line (public works by
// default) for a year, and the two copies are run side by side. The multiplier is the extra real output
// over that year divided by the extra spending. A nation more than 3% below its trend counts as a slump,
// more than 3% above it as a boom.
// Usage: node tools/multiplier.js [--seeds 6] [--line publicWorks] [--shock 1] [--months 12] [--per 3]
const { run } = require('./load').loadGame();

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const SEEDS = +opt('seeds', 6), LINE = opt('line', 'publicWorks'), SHOCK = +opt('shock', 1), MONTHS = +opt('months', 12), PER = +opt('per', 3);
const AT = (opt('at', '96,192,288')).split(',').map(Number);
const MODELS = ['continents', 'pangaea', 'archipelago'];

const t0 = Date.now();
const all = [];
for (let i = 0; i < SEEDS; i++) {
  const seed = 'bal-' + i, model = MODELS[i % MODELS.length];
  const out = run(`(() => {
    const g = createGame(${JSON.stringify(seed)}, { model: ${JSON.stringify(model)}, countries: 14 });
    const res = [];
    let m = 0;
    for (const at of ${JSON.stringify(AT)}) {
      while (m < at) { tick(g); g.pending.length = 0; m++; }
      const snap = serializeGame(g);
      const alive = g.countries.filter(c => c.alive && c.econ && c.econ.gap != null);
      const slump = alive.filter(c => c.econ.gap < -0.03).sort((a, b) => a.econ.gap - b.econ.gap).slice(0, ${PER});
      const boom = alive.filter(c => c.econ.gap > 0.03).sort((a, b) => b.econ.gap - a.econ.gap).slice(0, ${PER});
      const steady = alive.filter(c => Math.abs(c.econ.gap) <= 0.03).slice(0, ${PER});
      for (const [phase, list] of [['slump', slump], ['boom', boom], ['steady', steady]]) for (const c0 of list) {
        const A = deserializeGame(snap), B = deserializeGame(snap);
        const a = A.countries[c0.id], b = B.countries[c0.id];
        let dY = 0, dG = 0, dU = 0, Y = 0;
        const u0 = a.econ.unemployment || 0, gap0 = a.econ.gap;
        for (let k = 0; k < ${MONTHS}; k++) {
          b.policy[${JSON.stringify(LINE)}] = (a.policy[${JSON.stringify(LINE)}] || 0) + ${SHOCK};
          tick(A); tick(B); A.pending.length = 0; B.pending.length = 0;
          if (!a.alive || !b.alive) break;
          dY += b.econ.gdpRealM - a.econ.gdpRealM; Y += a.econ.gdpRealM;
          dG += ((b.econ.gov[${JSON.stringify(LINE)}] || 0) - (a.econ.gov[${JSON.stringify(LINE)}] || 0)) / Math.max(0.2, a.econ.pl || 1);
          dU += (b.econ.unemployment || 0) - (a.econ.unemployment || 0);
        }
        if (dG > 0) res.push({ phase, m: dY / dG, gap: gap0, u: u0, dU: dU / ${MONTHS}, shockShare: dG / Math.max(1, Y), fill: b.econ.pwFill });
      }
    }
    return JSON.stringify(res);
  })()`);
  all.push(...JSON.parse(out));
  process.stderr.write(`world ${i + 1}/${SEEDS} (${((Date.now() - t0) / 1000).toFixed(0)}s)\n`);
}

const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN;
const se = a => { if (a.length < 2) return NaN; const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1) / a.length); };
console.log(`Fiscal multiplier: +${SHOCK} point(s) of GDP on ${LINE} for ${MONTHS} months, ${SEEDS} worlds`);
for (const phase of ['slump', 'steady', 'boom']) {
  const s = all.filter(x => x.phase === phase);
  if (!s.length) { console.log(`  ${phase}: no samples`); continue; }
  const ms = s.map(x => x.m);
  console.log(`  ${phase.padEnd(5)}: multiplier ${mean(ms).toFixed(2)} ± ${se(ms).toFixed(2)} (n ${s.length}; median ${ms.slice().sort((a, b) => a - b)[s.length >> 1].toFixed(2)}), output gap ${(mean(s.map(x => x.gap)) * 100).toFixed(1)}%, unemployment ${(mean(s.map(x => x.u)) * 100).toFixed(1)}% → ${(mean(s.map(x => x.dU)) * 100).toFixed(2)} points${LINE === 'publicWorks' ? `, hands found for ${(mean(s.map(x => x.fill || 0)) * 100).toFixed(0)}% of the wage money` : ''}`);
}
// The same samples by labor slack: unemployment above or below this world's usual level (U_USUAL, economy.js).
const U = run('U_USUAL');
for (const [name, f] of [['jobless above usual + 1 point', x => x.u > U + 0.01], ['jobless at or below usual', x => x.u <= U]]) {
  const s = all.filter(f), ms = s.map(x => x.m);
  if (s.length) console.log(`  ${name}: multiplier ${mean(ms).toFixed(2)} ± ${se(ms).toFixed(2)} (n ${s.length}), unemployment ${(mean(s.map(x => x.u)) * 100).toFixed(1)}%${LINE === 'publicWorks' ? `, hands found for ${(mean(s.map(x => x.fill || 0)) * 100).toFixed(0)}%` : ''}`);
}
if (LINE === 'publicWorks' && all.length > 3) {
  // A straight line through the multiplier against the share of the wage money that found hands (PUBLIC_WORKS.M_NONE, M_FULL).
  const xs = all.map(x => x.fill || 0), ys = all.map(x => x.m), mx = mean(xs), my = mean(ys);
  const b = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / Math.max(1e-9, xs.reduce((s, x) => s + (x - mx) ** 2, 0));
  console.log(`  fit: multiplier ≈ ${(my - b * mx).toFixed(2)} with no hands found, ${(my + b * (1 - mx)).toFixed(2)} with all found (n ${all.length})`);
}
console.log(`(${((Date.now() - t0) / 1000).toFixed(0)}s)`);
