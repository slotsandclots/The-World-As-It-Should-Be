// Schools and the church, measured across worlds (ROADMAP 14m step 2b, "Faith as an institution" step 1).
// Usage: node tools/schools-report.js [--seeds 6] [--from 0] [--years 40] [--out file.json]
// Runs AI-only worlds (the balance report's seeds and maps) and reports, at years 20 and 40: literacy, the
// children taught and by whom, technologies known, the clergy's and the intelligentsia's loyalty, the religious
// movement, the church's income, and how often the church and schooling laws changed. Works on a build without
// the schools too (their numbers read 0), so two builds can be compared.
const fs = require('fs');
const { ctx, run } = require('./load').loadGame();
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
ctx.__o = { seeds: +opt('seeds', 6), from: +opt('from', 0), years: +opt('years', 40) };
const worlds = run(`(() => {
  const MODELS = ['continents', 'pangaea', 'archipelago'], out = [];
  for (let i = __o.from; i < __o.from + __o.seeds; i++) {
    const g = createGame('bal-' + i, { model: MODELS[i % 3], countries: 14 });
    const w = { seed: 'bal-' + i, churchLaw: 0, schoolLaw: 0 };
    const prev = {};
    const sample = y => {
      const A = g.countries.filter(c => c.alive), m = f => A.reduce((s, c) => s + f(c), 0) / Math.max(1, A.length);
      w['lit' + y] = m(c => c.econ.literacy) * 100;
      w['taught' + y] = m(c => c.econ.school ? c.econ.school.q : 0) * 100;
      w['churchShare' + y] = m(c => c.church ? c.church.share || 0 : 0) * 100;
      w['churchInc' + y] = m(c => c.church && c.econ.gdpM > 0 ? c.church.inc / c.econ.gdpM : 0) * 100;
      w['techs' + y] = m(c => c.research ? c.research.done.length : 0);
      w['clergyLoy' + y] = m(c => c.factions.clergy);
      w['intelLoy' + y] = m(c => c.factions.intelligentsia);
      w['religMv' + y] = m(c => c.movements && c.movements.clerical ? c.movements.clerical.support : 0);
      w['clergySol' + y] = m(c => c.econ.solType.clergy || 0);
      w['stateChurch' + y] = m(c => c.laws.church === 'state' ? 1 : 0) * 100;
      w['secular' + y] = m(c => c.laws.church === 'secular' ? 1 : 0) * 100;
      w['churchSchools' + y] = m(c => c.laws.schooling === 'church' || c.flags.clericalSchools ? 1 : 0) * 100;
    };
    for (let mo = 0; mo <= __o.years * 12; mo++) {
      for (const c of g.countries) if (c.alive && c.laws) {
        const p = prev[c.id];
        if (p) { if (p.ch !== c.laws.church) w.churchLaw++; if (p.sc !== c.laws.schooling) w.schoolLaw++; }
        prev[c.id] = { ch: c.laws.church, sc: c.laws.schooling };
      }
      if (mo === 240) sample(20);
      if (mo === __o.years * 12) sample(40);
      if (mo < __o.years * 12) tick(g);
    }
    out.push(w);
  }
  return out;
})()`);
const keys = Object.keys(worlds[0]).filter(k => typeof worlds[0][k] === 'number');
const mean = k => worlds.reduce((s, w) => s + w[k], 0) / worlds.length;
for (const k of keys) console.log(k.padEnd(18), mean(k).toFixed(2));
const out = opt('out', null);
if (out) fs.writeFileSync(out, JSON.stringify({ worlds }, null, 1));
