'use strict';
// Artisans (ROADMAP "People with lives of their own", item 15d, step 2).
//
// The artisans are the skilled hands of the works that run by hand (14j): weavers, smiths, cobblers and
// joiners in their own small shops. Every level of a works by hand keeps some of them beside its hands
// (FACTORY_JOBS, economy.js), and the machine methods need none. So when owners retool to machines
// (adoptMethods, runRetools), the artisans' places go, and what happens to the artisans is told by systems
// that already exist:
//   - they fall to the factories: a jobless artisan takes a factory hand's place first (JOBLESS.FILL), and
//     the long-term jobless lose their craft and become factory hands (JOBLESS.SLIDE);
//   - they leave: the jobless move to provinces that still want their craft, or emigrate with the poor
//     (peoples.js, migrate);
//   - they break frames: where they stand jobless beside the machines that put them out of work, they riot
//     against them. That is a part of the nation's unrest ('Machine-breaking', sim.js), spread over the
//     provinces where it happens (balance.js, UNREST_WHERE), and they swell the labor movement as workers do.
// No new meter: the artisans are a class like any other (POP_TYPES), with pay, savings, needs, jobs and
// joblessness, read by the people screen.
//
// This file keeps only what is the artisans' own: the machines' share of a province's works, the artisans
// they put out of work, the unrest that comes of it, the news, the summary for the people screen, and the
// seeding of artisans into a save made before them.
const ARTISANS = {
  UNREST: 500,      // the nation's unrest for the whole of its people being artisans put out of work by machines
  NEWS_AT: 0.0015,  // the share of the people, artisans jobless beside the machines, at which the news tells of frames broken
  QUIET_AT: 0.0005, // ... and below which it falls quiet again (so the news does not flicker)
};

// The share of a province's works (industry, by working levels) that run with machines.
function machineShareOf(p) {
  let mach = 0, all = 0;
  for (const b of p.buildings || []) {
    const d = BUILDINGS[b.t];
    if (!d || d.kind !== 'Industry' || d.power) continue;
    const n = b.level * (b.active == null ? 1 : b.active);
    all += n; if (b.m > 0) mach += n;
  }
  return all > 0 ? mach / all : 0;
}

// The artisans of a province put out of work by the machines: its jobless artisans, as far as machines
// stand in its works (where none do, they lost their places to a slump, not to the machines).
function displacedArtisans(p) {
  if (!p.pops || !(p.pops.artisans > 0) || typeof joblessOf !== 'function') return 0;
  const j = joblessOf(p, 'artisans');
  return j > 0 ? j * machineShareOf(p) : 0;
}

// The unrest it brings (a part of the nation's unrest target, sim.js).
function framesUnrest(c) { return (c._frames || 0) * ARTISANS.UNREST; }

// Monthly, after the accounts: where the machines put artisans out of work, for the unrest of the month.
function tickArtisans(game) {
  const by = {};
  for (const p of game.world.provinces) {
    if (p.owner < 0 || !p.pops) { p._frames = 0; continue; }
    const d = displacedArtisans(p);
    p._frames = p.pop > 0 ? d / p.pop : 0;
    const o = by[p.owner] || (by[p.owner] = { n: 0, top: null, topN: 0 });
    o.n += d;
    if (d > o.topN) { o.topN = d; o.top = p; }
  }
  for (const c of game.countries) {
    if (!c.alive) continue;
    const o = by[c.id];
    c._frames = o && c.pop > 0 ? o.n / c.pop : 0;
    // Frames broken make the news once as it starts, and again only after it has died down.
    if (!c.framesOn && c._frames >= ARTISANS.NEWS_AT && o && o.top) {
      c.framesOn = game.month;
      const text = `${c.name}: artisans put out of work by the machines break frames in ${o.top.name}. ${fmtPopPlain(o.n)} weavers, smiths and cobblers stand idle beside the works that no longer need them.`;
      if (typeof logNews === 'function') logNews(game, text, 'econ', [c.id]);
      if (game.player === c.id && typeof toastPlayer === 'function') toastPlayer(game, `Machine-breaking in ${o.top.name}: artisans put out of work by the machines riot against them.`, 'bad');
    } else if (c.framesOn && c._frames < ARTISANS.QUIET_AT) c.framesOn = 0;
  }
}

// The artisans of a nation for the interface (read-only): how many, how many out of work and how many of
// those put out by machines, the machines' share of the works, and the places the hand works still keep.
function artisanSummary(game, c) {
  let N = 0, jobless = 0, displaced = 0, places = 0, mach = 0, all = 0, worst = null;
  for (const p of game.world.provinces) {
    if (p.owner !== c.id || !p.pops) continue;
    N += p.pops.artisans || 0;
    places += (p.jobs && p.jobs.artisans) || 0;
    if (typeof joblessOf === 'function') jobless += joblessOf(p, 'artisans');
    const d = displacedArtisans(p);
    displaced += d;
    if (d > 0 && (!worst || d > worst.n)) worst = { id: p.id, name: p.name, n: d };
    for (const b of p.buildings || []) {
      const def = BUILDINGS[b.t];
      if (!def || def.kind !== 'Industry' || def.power) continue;
      const n = b.level * (b.active == null ? 1 : b.active);
      all += n; if (b.m > 0) mach += n;
    }
  }
  return { N, share: c.pop > 0 ? N / c.pop : 0, jobless, displaced, places, machShare: all > 0 ? mach / all : 0, worst, unrest: framesUnrest(c) };
}

// A save made before the artisans: each province's hand works had factory hands where their artisans now
// stand. As many of those hands as the works' artisans' places (and no more than are there) become artisans,
// with the hands' savings, pay and living standard, so the save goes on with the people it had.
function migrateArtisansProvince(p) {
  if (!p.pops || p.pops.artisans != null) return false;
  for (const k of ['pops', 'inc', 'sol', 'wealth', 'gross']) if (p[k] && p[k].artisans == null) p[k].artisans = 0;
  if (!(p.pops.workers > 0)) return true;
  let places = 0;
  for (const b of p.buildings || []) {
    const jobs = typeof jobsOf === 'function' ? jobsOf(b) : null;
    if (jobs && jobs.artisans) places += jobs.artisans * b.level * (b.active == null ? 1 : b.active) * (b.staff == null ? 1 : b.staff);
  }
  const n = Math.min(places, p.pops.workers * 0.6);
  if (!(n > 0)) return true;
  p.pops.workers -= n; p.pops.artisans = n;
  if (p.wealth) p.wealth.artisans = p.wealth.workers || 0;
  if (p.inc) p.inc.artisans = p.inc.workers || 0;
  if (p.sol) p.sol.artisans = p.sol.workers || 0;
  return true;
}
// ... and the nations' tallies by class, which the month recounts, hold a place for them until it does.
function migrateArtisansNations(game) {
  for (const c of game.countries) {
    const E = c.econ;
    if (!E) continue;
    for (const k of ['popType', 'solType', 'incType', 'unempType', 'N', 'welfarePC', 'govWagePC']) if (E[k] && typeof E[k] === 'object' && E[k].artisans == null) E[k].artisans = 0;
  }
}
