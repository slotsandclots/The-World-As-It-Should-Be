// Content density (ROADMAP, "Content density"): how often does the player have something to decide?
//
// Plays worlds as a player nation for many years, answering every event with its first option and
// clearing every other prompt, and counts what the player was asked to decide each game year:
// events, elections, uprisings and movements, crises, offers from other nations. It reports the
// decisions per year, the years with none, the longest quiet stretch, how much of the event pool was
// seen, how many events were chances to take (`chance: true`) rather than problems, and how often other nations approached the player (offers, calls to arms, peace offers, bloc invitations, and the approaches of approaches.js, events marked `approach: true`).
//
//   node tools/density.js                       6 worlds × 40 years, the middle-sized nation
//   node tools/density.js --pick democracy      the first nation with free elections
//   node tools/density.js --seeds 3 --years 20  quicker
//   node tools/density.js --json                the summary as JSON
const { loadGame } = require('./load');

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const SEEDS = +opt('seeds', 6), YEARS = +opt('years', 40), PICK = opt('pick', 'middle'), JSON_OUT = args.includes('--json');
const APPROACH = ['diploOffer', 'allyCall', 'peaceOffer', 'blocInvite'];

function playWorld(seed) {
  const { run } = loadGame();
  return JSON.parse(run(`(() => {
    const g = createGame(${JSON.stringify(seed)}, { size: 'medium' });
    const byPop = g.countries.slice().sort((a, b) => b.pop - a.pop);
    const pick = ${JSON.stringify(PICK)} === 'democracy' ? (g.countries.find(c => GOVS[c.gov].elections === 'free') || byPop[0]) : byPop[Math.floor(byPop.length / 2)];
    setPlayer(g, pick.id);
    // The decision kinds (events.js); listed here too so the tool can measure a branch that predates them.
    const DT = typeof DECISION_TYPES !== 'undefined' ? DECISION_TYPES : new Set(${JSON.stringify(['event','election','movement','uprising','civilWarChoice','secession','deposed','allyCall','peaceOffer','blocInvite','payCrisis','debtCrisis','currencyRun','bankRescue','diploOffer'])});
    const years = [], gaps = [], seen = {}, types = {};
    let chances = 0, approaches = 0; const byApproach = {};
    let last = g.month;
    for (let y = 0; y < ${YEARS} && !g.over; y++) {
      let n = 0;
      for (let m = 0; m < 12 && !g.over; m++) {
        tick(g);
        for (const p of g.pending.splice(0)) {
          if (p.type === 'gameover') g.over = true;
          if (!DT.has(p.type)) continue;
          n++; types[p.type] = (types[p.type] || 0) + 1;
          gaps.push(g.month - last); last = g.month;
          if (p.type === 'event') {
            seen[p.id] = (seen[p.id] || 0) + 1;
            if ((eventById(p.id) || {}).chance) chances++;
            if ((eventById(p.id) || {}).approach) { approaches++; byApproach[p.id] = (byApproach[p.id] || 0) + 1; }
            const c = g.countries[g.player], o = eventOptions(g, c, p);
            if (o.length) resolveEvent(g, p, o[0].i);
          }
        }
      }
      years.push(n);
    }
    gaps.push(g.month - last);
    const c = g.countries[g.player];
    return JSON.stringify({ seed: ${JSON.stringify(seed)}, name: c.name, gov: c.gov, years, gaps, seen, types, chances, approaches, byApproach, pool: EVENTS.length, chancePool: EVENTS.filter(e => e.chance).length });
  })()`));
}

const worlds = [];
for (let i = 0; i < SEEDS; i++) worlds.push(playWorld('density-' + i));

const sum = a => a.reduce((t, x) => t + x, 0);
const yearsAll = worlds.flatMap(w => w.years);
const types = {}; for (const w of worlds) for (const k in w.types) types[k] = (types[k] || 0) + w.types[k];
const seen = {}; for (const w of worlds) for (const k in w.seen) seen[k] = (seen[k] || 0) + w.seen[k];
const summary = {
  worlds: worlds.length, nationYears: yearsAll.length, pick: PICK,
  decisionsPerYear: +(sum(yearsAll) / yearsAll.length).toFixed(2),
  eventsPerYear: +((types.event || 0) / yearsAll.length).toFixed(2),
  chancesPerYear: +(sum(worlds.map(w => w.chances)) / yearsAll.length).toFixed(2), chanceShare: +(sum(worlds.map(w => w.chances)) / Math.max(1, types.event || 0)).toFixed(2), chancePool: worlds[0].chancePool,
  emptyYearShare: +(yearsAll.filter(n => n === 0).length / yearsAll.length).toFixed(3),
  longestQuietMonths: Math.max(...worlds.flatMap(w => w.gaps)),
  medianLongestQuiet: worlds.map(w => Math.max(...w.gaps)).sort((a, b) => a - b)[Math.floor(worlds.length / 2)],
  approachesPer100Years: +((sum(APPROACH.map(k => types[k] || 0)) + sum(worlds.map(w => w.approaches || 0))) / yearsAll.length * 100).toFixed(1),
  approachEvents: (() => { const o = {}; for (const w of worlds) for (const k in w.byApproach || {}) o[k] = (o[k] || 0) + w.byApproach[k]; return o; })(),
  eventPool: worlds[0].pool, eventsSeen: Object.keys(seen).length,
  mostRepeated: Object.entries(seen).sort((a, b) => b[1] - a[1]).slice(0, 5), seen,
  types,
};
if (JSON_OUT) { console.log(JSON.stringify(summary, null, 1)); process.exit(0); }
for (const w of worlds) console.log(`${w.seed.padEnd(10)} ${w.name.padEnd(14)} ${w.gov.padEnd(15)} ${(sum(w.years) / w.years.length).toFixed(2)}/yr  empty years ${w.years.filter(n => !n).length}/${w.years.length}  longest quiet ${Math.max(...w.gaps)} months`);
console.log(`\nDecisions per year      ${summary.decisionsPerYear} (events ${summary.eventsPerYear})`);
console.log(`Chances to take        ${summary.chancesPerYear} per year (${Math.round(summary.chanceShare * 100)}% of events; ${summary.chancePool} such events in the pool)`);
console.log(`Years with none         ${(summary.emptyYearShare * 100).toFixed(1)}%`);
console.log(`Longest quiet stretch   ${summary.longestQuietMonths} months (median world ${summary.medianLongestQuiet})`);
console.log(`Approaches from abroad  ${summary.approachesPer100Years} per 100 years (offers, calls to arms, peace offers, bloc invitations, and the approaches of approaches.js: ${JSON.stringify(summary.approachEvents)})`);
console.log(`Events seen             ${summary.eventsSeen} of ${summary.eventPool}; most repeated ${summary.mostRepeated.map(([k, n]) => k + ' ×' + n).join(', ')}`);
console.log(`By kind                 ${JSON.stringify(types)}`);
