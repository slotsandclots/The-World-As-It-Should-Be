// What follows an AI government's answer to one event: for each answer, how often the nation
// that chose it changes regime, and goes to war with the neighbor the event named, within
// a few years. The events audit uses it to find out why an event's AI weights move the
// balance report (ROADMAP.md, Order item 12).
// Usage:
//   node tools/event-aftermath.js --event borderSmugglersKin [--seeds 6] [--from 0] [--years 40] [--within 5]
// Worlds are the balance report's (bal-<i>, the same models), so the numbers line up with it.
const { run } = require('./load').loadGame();

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const EVENT = opt('event', 'borderSmugglersKin');
const SEEDS = +opt('seeds', 6), FROM = +opt('from', 0), YEARS = +opt('years', 40), WITHIN = +opt('within', 5);
const MODELS = ['continents', 'pangaea', 'archipelago'];

const picks = [];
let regimeChanges = 0, worlds = 0;
for (let i = FROM; i < FROM + SEEDS; i++) {
  const seed = 'bal-' + i, model = MODELS[i % MODELS.length];
  const r = run(`(() => {
    const g = createGame(${JSON.stringify(seed)}, { model: ${JSON.stringify(model)}, countries: 14 });
    const picks = [], regimes = [], wars = [];
    const keep = resolveEventFor;
    resolveEventFor = (game, c, e, i, ctx) => {
      if (e.id === ${JSON.stringify(EVENT)}) {
        const o = ctx && ctx.other != null ? ctx.other : null;
        picks.push({ m: game.month, c: c.id, opt: i, other: o, free: free(c), rel: o != null ? relation(game, c.id, o) : null });
      }
      return keep(game, c, e, i, ctx);
    };
    const govs = g.countries.map(c => c.gov), seen = new Set();
    for (let m = 0; m < ${YEARS} * 12; m++) {
      tick(g); g.pending.length = 0;
      g.countries.forEach((c, k) => { if (c.alive && c.gov !== govs[k]) { regimes.push({ m: g.month, c: k }); govs[k] = c.gov; } });
      for (const w of g.wars) if (!seen.has(w.id)) { seen.add(w.id); wars.push({ m: g.month, a: w.a.slice(), b: w.b.slice() }); }
    }
    resolveEventFor = keep;
    const labels = (EVENTS.find(e => e.id === ${JSON.stringify(EVENT)}) || { options: [] }).options.map(o => o.label);
    return { picks, regimes, wars, labels, end: g.month, rc: g.stats.regimeChanges };
  })()`);
  worlds++; regimeChanges += r.rc;
  for (const p of r.picks) {
    const until = p.m + WITHIN * 12;
    if (until > r.end) continue; // too late in the run to see what follows
    const regime = r.regimes.some(x => x.c === p.c && x.m > p.m && x.m <= until);
    const war = p.other != null && r.wars.some(w => w.m > p.m && w.m <= until
      && ((w.a.includes(p.c) && w.b.includes(p.other)) || (w.b.includes(p.c) && w.a.includes(p.other))));
    const anyWar = r.wars.some(w => w.m > p.m && w.m <= until && (w.a.includes(p.c) || w.b.includes(p.c)));
    picks.push(Object.assign({}, p, { label: r.labels[p.opt], regime, war, anyWar }));
  }
}

const byOpt = {};
for (const p of picks) {
  const b = byOpt[p.opt] || (byOpt[p.opt] = { label: p.label, n: 0, free: 0, rel: 0, regime: 0, war: 0, anyWar: 0 });
  b.n++; b.free += p.free ? 1 : 0; b.rel += p.rel || 0; b.regime += p.regime ? 1 : 0; b.war += p.war ? 1 : 0; b.anyWar += p.anyWar ? 1 : 0;
}
const pct = (a, n) => n ? (100 * a / n).toFixed(0) + '%' : '-';
console.log(`${EVENT}: ${picks.length} AI answers on ${worlds} worlds × ${YEARS} years (regime changes ${(regimeChanges / worlds).toFixed(1)} a world); what follows within ${WITHIN} years:`);
for (const k of Object.keys(byOpt)) {
  const b = byOpt[k];
  console.log(`  ${b.label}\n    chosen ${b.n} times (${pct(b.free, b.n)} by free states, relation ${(b.rel / b.n).toFixed(0)} on average); `
    + `regime change ${pct(b.regime, b.n)}, war with that neighbor ${pct(b.war, b.n)}, any war ${pct(b.anyWar, b.n)}`);
}
