// Era report: how a start's governments and new ideas play out over its century (ROADMAP "The 1900 start").
// Usage:
//   node tools/era-report.js [--era 1900] [--seeds 6] [--years 100] [--from 0] [--out file.json]
// For each world (the balance report's seeds and models): the forms of government at the start and every 25
// years, the regime changes, and for each idea held back by the era (ideas.js, REGIME_IDEAS) the year it was born,
// where, the year of the first state of its kind, and how many nations it had reached by the end.
const fs = require('fs');
const { run } = require('./load').loadGame();

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const ERA = opt('era', '1900'), SEEDS = +opt('seeds', 6), YEARS = +opt('years', 100), FROM = +opt('from', 0), OUT = opt('out', null);
const MODELS = ['continents', 'pangaea', 'archipelago'];

const worlds = [];
for (let i = FROM; i < FROM + SEEDS; i++) {
  const seed = 'bal-' + i, model = MODELS[i % MODELS.length], t = Date.now();
  const w = run(`(() => {
    const g = createGame(${JSON.stringify(seed)}, { model: ${JSON.stringify(model)}, countries: 14, era: ${JSON.stringify(ERA)} });
    const mix = () => { const m = {}; for (const c of g.countries) if (c.alive) m[c.gov] = (m[c.gov] || 0) + 1; return m; };
    const lawMix = cat => { const m = {}; for (const c of g.countries) if (c.alive) { const o = ensureLaws(c)[cat]; m[o] = (m[o] || 0) + 1; } return m; };
    const out = { mix: { 0: mix() }, suffrage0: lawMix('suffrage'), regimeChanges: 0, changes: {} };
    const keep = changeGovernment;
    changeGovernment = function (game, c, to, how, o) { const from = c.gov; keep(game, c, to, how, o); if (c.gov !== from) { const k = from + '>' + c.gov; out.changes[k] = (out.changes[k] || 0) + 1; } };
    for (let y = 1; y <= ${YEARS}; y++) {
      for (let m = 0; m < 12; m++) tick(g);
      if (y % 25 === 0) out.mix[y] = mix();
    }
    changeGovernment = keep;
    out.regimeChanges = g.stats.regimeChanges;
    out.suffrageEnd = lawMix('suffrage');
    out.ideas = {};
    const later = eraOf(g).regimesLater || {};
    for (const k in g.ideas || {}) {
      const I = g.ideas[k], govs = Object.keys(later).filter(gv => later[gv] === k);
      out.ideas[k] = { born: I.born == null ? null : +(startYearOf(g) + yearsOf(I.born)).toFixed(1), where: I.where, first: I.first ? +(startYearOf(g) + yearsOf(I.first.month)).toFixed(1) : null, firstGov: I.first ? I.first.gov : null,
        reached: g.countries.filter(c => c.alive && govs.some(gv => regimeReached(g, c, gv))).length, alive: g.countries.filter(c => c.alive).length };
    }
    out.wars = g.stats.wars;
    return out;
  })()`);
  w.seed = seed; w.model = model; w.sec = Math.round((Date.now() - t) / 1000);
  worlds.push(w);
  console.error(`${seed} ${model}: ${w.sec}s, ideas ${JSON.stringify(w.ideas)}`);
}

const sum = (f) => worlds.reduce((s, w) => s + f(w), 0);
const report = { era: ERA, seeds: SEEDS, years: YEARS, worlds };
console.log(`Era ${ERA}, ${SEEDS} worlds x ${YEARS} years`);
const at = Object.keys(worlds[0].mix);
for (const y of at) {
  const m = {};
  for (const w of worlds) for (const g in w.mix[y] || {}) m[g] = (m[g] || 0) + w.mix[y][g];
  const tot = Object.values(m).reduce((a, b) => a + b, 0);
  console.log(`  year ${y}: ` + Object.keys(m).sort((a, b) => m[b] - m[a]).map(g => `${g} ${Math.round(m[g] / tot * 100)}%`).join(', '));
}
console.log(`  regime changes / world: ${(sum(w => w.regimeChanges) / SEEDS).toFixed(1)}; wars / world: ${(sum(w => w.wars) / SEEDS).toFixed(1)}`);
const ch = {};
for (const w of worlds) for (const k in w.changes) ch[k] = (ch[k] || 0) + w.changes[k];
console.log('  most common changes: ' + Object.keys(ch).sort((a, b) => ch[b] - ch[a]).slice(0, 10).map(k => `${k} ${(ch[k] / SEEDS).toFixed(2)}`).join(', '));
for (const k of Object.keys(worlds[0].ideas || {})) {
  const born = worlds.map(w => w.ideas[k].born).filter(x => x != null), first = worlds.map(w => w.ideas[k].first).filter(x => x != null);
  const med = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
  console.log(`  ${k}: born in ${born.length}/${SEEDS} worlds (median ${med(born)}, earliest ${born.length ? Math.min(...born) : '-'}), first state in ${first.length} (median ${med(first)}), reached at the end ${(sum(w => w.ideas[k].reached) / SEEDS).toFixed(1)} of ${(sum(w => w.ideas[k].alive) / SEEDS).toFixed(1)} nations`);
}
const suff = (key) => { const m = {}; for (const w of worlds) for (const o in w[key]) m[o] = (m[o] || 0) + w[key][o]; return Object.keys(m).map(o => `${o} ${m[o]}`).join(', '); };
console.log(`  suffrage at the start: ${suff('suffrage0')}; at the end: ${suff('suffrageEnd')}`);
if (OUT) fs.writeFileSync(OUT, JSON.stringify(report, null, 1));
