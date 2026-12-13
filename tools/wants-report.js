// Wants that last (ROADMAP "People with lives of their own", step 5): the step's own measures, over AI worlds.
//   node tools/wants-report.js [--seeds 4] [--years 30] [--from 0]
// - the share of wants met by the people's own acts (moving, unions, strikes, emigrating) against those met by
//   the state (a petition granted) and those met by neither (the economy, time);
// - uprisings and mass street action by a movement, and how many were preceded by an old unmet want (24 months
//   or more) among the classes it speaks for, in that nation (wantMovement, wants.js);
// - petitions: how many a nation a year, and the shortest gap between two in one nation (no constant churn);
// - the doors taken, by the laws of assembly: what a free state's people do against a police state's.
const { run } = require('./load').loadGame();
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? +args[i + 1] : d; };
const SEEDS = opt('seeds', 4), YEARS = opt('years', 30), FROM = opt('from', 0);
const MODELS = ['continents', 'pangaea', 'archipelago'];
const tot = { by: {}, met: { own: 0, state: 0, self: 0 }, acts: 0, withOld: 0, withCause: 0, pet: 0, granted: 0, refused: 0, nationYears: 0, minGap: Infinity, gaps: [], doors: {} };
for (let i = FROM; i < FROM + SEEDS; i++) {
  const r = JSON.parse(run(`(() => {
    const g = createGame('bal-${i}', { model: '${MODELS[i % MODELS.length]}', countries: 14 });
    const out = { acts: 0, withOld: 0, withCause: 0, pets: {}, doors: {}, ny: 0 };
    // An old unmet want among the classes a movement speaks for, anywhere in the nation.
    const oldWant = (c, k) => { for (const pid in (g.wants ? g.wants.p : {})) { const p = g.world.provinces[pid]; if (p.owner !== c.id) continue; for (const t in g.wants.p[pid]) { const w = g.wants.p[pid][t]; if (wantMovement(t, w.k) === k && g.month - w.s >= 24 && (w.w || 0) >= WANT_DOORS.RADICAL_W && (p.pops[t] || 0) >= 1000) return true; } } return false; };
    const seen = (c, k) => { out.acts++; if (oldWant(c, k)) out.withOld++; if (c.movements[k] && c.movements[k].cause) out.withCause++; };
    const up = triggerUprising; triggerUprising = function (game, c, o) { if (o && o.movement) seen(c, o.movement); return up.apply(this, arguments); };
    const keepPet = wantPetition; wantPetition = function (game, c, x) { const before = game.wants.st.pet.asked; keepPet.apply(this, arguments); if (game.wants.st.pet.asked > before) (out.pets[c.id] = out.pets[c.id] || []).push(game.month); };
    const keepAct = wantAct; wantAct = function (game, c, p, t, w, door, n) { const a = (c.laws && c.laws.assembly) || 'restricted'; const k = a + ':' + door; out.doors[k] = (out.doors[k] || 0) + 1; return keepAct.apply(this, arguments); };
    for (let m = 0; m < ${YEARS} * 12; m++) {
      tick(g); g.pending.length = 0;
      for (const c of g.countries) { if (!c.alive) continue; if (g.month % 12 === 0) { out.ny++; for (const k of MOVEMENT_KEYS) { out.base = (out.base || 0) + 1; if (oldWant(c, k)) out.baseOld = (out.baseOld || 0) + 1; } } for (const k in (c.movements || {})) if (c.movements[k].streets === g.month) seen(c, k); }
    }
    out.st = g.wants.st;
    return JSON.stringify(out);
  })()`));
  for (const k in r.st.met) tot.met[k] += r.st.met[k];
  tot.base = (tot.base || 0) + (r.base || 0); tot.baseOld = (tot.baseOld || 0) + (r.baseOld || 0); tot.acts += r.acts; tot.withOld += r.withOld; tot.withCause += r.withCause; tot.nationYears += r.ny;
  tot.pet += r.st.pet.asked; tot.granted += r.st.pet.granted; tot.refused += r.st.pet.refused;
  for (const id in r.pets) { const a = r.pets[id]; for (let j = 1; j < a.length; j++) { tot.gaps.push(a[j] - a[j - 1]); tot.minGap = Math.min(tot.minGap, a[j] - a[j - 1]); } }
  for (const k in (r.st.pet.by || {})) { const b = r.st.pet.by[k], o = tot.by[k] || (tot.by[k] = { a: 0, g: 0, met: 0 }); o.a += b.a; o.g += b.g; o.met += b.met; }
  for (const k in r.doors) tot.doors[k] = (tot.doors[k] || 0) + r.doors[k];
  console.error(`world bal-${i} done`);
}
const M = tot.met, met = M.own + M.state + M.self, pc = (a, b) => (b > 0 ? (100 * a / b).toFixed(0) + '%' : '-');
console.log(`worlds ${SEEDS} x ${YEARS} years, ${tot.nationYears} nation-years`);
console.log(`wants met: ${met}; by the people's own acts ${pc(M.own, met)}, by the state ${pc(M.state, met)}, by neither ${pc(M.self, met)} (own : state = ${(M.own / Math.max(1, M.state)).toFixed(1)} : 1)`);
console.log(`uprisings and mass street action by a movement: ${tot.acts}; preceded by an old pressing want among its classes ${pc(tot.withOld, tot.acts)} (against ${pc(tot.baseOld, tot.base)} of all movement-years); its radicals holding a cause ${pc(tot.withCause, tot.acts)}`);
const gs = tot.gaps.sort((a, b) => a - b);
console.log(`petitions: ${tot.pet} (${(tot.pet / Math.max(1, tot.nationYears)).toFixed(2)} a nation a year), granted ${tot.granted}, refused ${tot.refused}; gap between two in one nation: shortest ${isFinite(tot.minGap) ? tot.minGap : '-'} months, median ${gs.length ? gs[gs.length >> 1] : '-'}`);
console.log('petitions by want (asked, granted, met within two years): ' + Object.entries(tot.by).map(([k, b]) => `${k} ${b.a}/${b.g}/${b.met}`).join(', '));
const byLaw = {};
for (const k in tot.doors) { const [a, d] = k.split(':'); (byLaw[a] = byLaw[a] || {})[d] = tot.doors[k]; }
for (const a in byLaw) { const s = Object.values(byLaw[a]).reduce((x, y) => x + y, 0); console.log(`doors where gatherings are ${a}: ` + Object.entries(byLaw[a]).sort((x, y) => y[1] - x[1]).map(([d, n]) => `${d} ${pc(n, s)}`).join(', ')); }
