'use strict';
// Ages per province (ROADMAP "People with lives of their own", step 3).
//
// Every province keeps its people in three bands of age: children (under fifteen), the working age (fifteen
// to sixty-four) and the old (sixty-five and over), as shares of its people, where one national share of the
// old stood before (c.elderly, society.js). A person is still a head in a pop: the bands are not a pop of
// their own and nobody is simulated one by one. Each month the province's own births and deaths move them:
//   - the births (naturalGrowth, society.js) come in as children, and a fifteenth of the children a year
//     grow up into the working age;
//   - a share of the working age turns old each year, and the old die at a rate that falls as the province
//     develops (they live on longer where people live better);
//   - the rest of the deaths fall on the children (more of them, per head) and the working age.
// A war's dead come out of the working-age men of the provinces that lose them (buryTheDead, warfare.js), and
// leave a hole there: the men who are not there to marry. The hole fades over a generation, as those who
// would have married them grow past it.
//
// How many turn old is shaped by the past: where the people grew fast, each year's sixty-four-year-olds were
// born when there were fewer people, and the top of the working age is thin; as growth slows, the bands fill
// toward the top and the old's share climbs, a generation behind (the demographic transition).
//
// The bands are read where the old and the young matter: the working share of each province's people
// (economy.js, stateservices.js), its deaths (society.js, naturalGrowth: an old province buries more), its
// births (fewer where men are missing), the pensions owed to each class (economy.js, pensionOwed, from the
// old really in its provinces) and the province's vote (arena.js). The nation's share of the old, c.elderly,
// is their sum over its provinces.
//
// p.age = { k: children's share, o: the old's share, h: the war's hole (men missing, a count), g: the past
// growth a year that shaped the working age, f: the share of the births its men's absence leaves }; the
// working age is the rest.

const AGES = {
  CHILD_YEARS: 15,       // children grow up into the working age at fifteen
  TURN_OLD: 1 / 48,      // the share of the working age turning sixty-five in a year, where the people do not grow
  TOP: 20,               // where they have grown, the top of the band is thinner: by e^(-TOP × the past growth a year)
  PAST_YEARS: 25,        // the past growth that shaped the band: the people's natural growth, over about 25 years
  OLD_LIFE: [5.5, 16],   // years the old live on, on average: at development 0 and 1 (developmentOf, society.js)
  KID_DEATH: 2,          // a child's share of the remaining deaths, per head, against a grown person's
  HOLE_YEARS: 25,        // the war's hole in a province's men closes over about a generation
  MARRY: 0.6,            // births lost for each share of the province's working-age men the war took (fewer than
                         // one for one: widows remarry, and others marry across the years)
  MARRY_MAX: 0.5,        // the most births a hole and an army away can cost (other men, later marriages)
  AWAY: 0.6,             // of the soldiers living in a province, the share away from home while their nation fights
  OLD0: 0.06,            // the old's share where nothing better is known (as c.elderly started)
};

// The bands a province starts with: the old's share the nation has (c.elderly; an older save's only figure),
// the children the province's births keep in it, and the past growth that holds the old where they are (the
// share turning old that keeps them steady, so the bands start where the nation's figure stood and move on
// as the past growth gives way to today's).
function ageSeed(p, c) {
  const o = c && c.elderly != null ? c.elderly : AGES.OLD0;
  const G = naturalGrowth(p, 1, c);
  const b = yearlyOf(G.birth), gNow = yearlyOf(G.birth - G.death);
  const k = clamp(b * AGES.CHILD_YEARS * 0.82, 0.12, 0.45), w = 1 - k - o;
  const mo = 1 / oldLife(developmentOf(p));
  const f = clamp(o * (mo + gNow) / Math.max(1e-6, w * AGES.TURN_OLD), 0.3, 1.5);
  return { k, o, h: 0, g: clamp(-Math.log(f) / AGES.TOP, -0.02, 0.06) };
}

// How long the old live on, in years, in a province (more where it is developed).
function oldLife(dev) { return AGES.OLD_LIFE[0] + (AGES.OLD_LIFE[1] - AGES.OLD_LIFE[0]) * dev; }

// One month of births, growing up, growing old and dying in a province's bands.
function ageProvince(p, c) {
  const A = p.age || (p.age = ageSeed(p, c));
  let k = A.k, o = A.o, w = 1 - k - o;
  // The province's birth and death rates, for its people as a whole (the classes' food, by head).
  let fb = 1;
  if (p.fb && p.pop > 0) { let s = 0; for (const t of POP_KEYS) s += (p.pops[t] || 0) * (p.fb[t] === undefined ? 1 : p.fb[t]); fb = s / p.pop; }
  const G = naturalGrowth(p, fb, c);
  const B = perStep(G.birth), D = perStep(Math.max(0, G.death));
  const dev = developmentOf(p);
  if (A.g == null) A.g = yearlyOf(G.birth - G.death);
  const grow = k * perYear(1 / AGES.CHILD_YEARS), oldD = o * perYear(1 / oldLife(dev));
  const turn = w * perYear(AGES.TURN_OLD) * Math.exp(-AGES.TOP * A.g);
  const R = Math.max(0, D - oldD), kw = AGES.KID_DEATH * k + w;
  const kD = kw > 0 ? R * AGES.KID_DEATH * k / kw : 0, wD = R - kD;
  const k1 = Math.max(0, k + B - grow - kD), o1 = Math.max(0, o + turn - oldD), w1 = Math.max(1e-6, w + grow - turn - wD);
  const sum = k1 + o1 + w1;
  A.k = k1 / sum; A.o = o1 / sum;
  A.g += (yearlyOf(G.birth - G.death) - A.g) / lagMonths(AGES.PAST_YEARS * 12);
  if (A.h > 0) { A.h *= decay(1 - monthlyOf(1 / AGES.HOLE_YEARS)); if (A.h < 1) A.h = 0; }
}

// The war's dead taken from a province (buryTheDead): working-age men. Called before they leave its people.
function ageTakeMen(p, d) {
  const A = p.age;
  if (!A || !(d > 0) || !(p.pop > d)) return;
  const n = p.pop, left = n - d, w = Math.max(0, 1 - A.k - A.o) * n;
  const dw = Math.min(d, w);
  A.k = A.k * n / left; A.o = A.o * n / left;
  // Should more die than there are of working age (never in practice), the rest are taken from all alike.
  if (dw < d) { const f = left / (left + d - dw); A.k *= f; A.o *= f; }
  A.h = (A.h || 0) + d;
}

// The share of the births a province keeps, with men missing from its working age: the war's dead (the hole)
// and, while the nation fights, the soldiers away from home. Fewer marry, and fewer children are born.
function ageMarry(p, atWar) {
  const A = p.age;
  if (!A || !(p.pop > 0)) return 1;
  // The soldiers away: their weddings wait for the peace, one for one.
  const away = atWar ? ((p.pops && p.pops.soldiers) || 0) * AGES.AWAY : 0, missing = AGES.MARRY * (A.h || 0) + away;
  if (!(missing > 0)) return 1;
  const men = Math.max(0, 1 - A.k - A.o) * p.pop / 2 + (A.h || 0);
  return 1 - clamp(missing / Math.max(1, men), 0, AGES.MARRY_MAX);
}

// The old's share in a province (its bands; the nation's figure until they are counted).
function oldShareOf(p, c) { return p && p.age ? p.age.o : c && c.elderly != null ? c.elderly : AGES.OLD0; }
// The share of a province's people of an age to work, against a young society's (the old do not work; the
// children are counted in the places the works and offices have, as before).
function workingShareOf(p, c) { return 1 - Math.max(0, oldShareOf(p, c) - AGES.OLD0); }

// The month: every province with people. The nation's old (c.elderly), and each class's, are the sum of its
// provinces' (pensions read them, economy.js).
function tickAges(game) {
  const provs = game.world.provinces;
  const old = {}, ppl = {}, oldT = {}, nT = {}, war = {};
  for (const p of provs) {
    if (!p.pops || !(p.pop > 0)) continue;
    const c = p.owner >= 0 ? game.countries[p.owner] : null;
    // Unclaimed land lives with no state's care (UNCLAIMED_LIFE, economy.js).
    ageProvince(p, c || (typeof UNCLAIMED_LIFE !== 'undefined' ? UNCLAIMED_LIFE.NO_STATE : null));
    if (!c) { p.age.f = ageMarry(p, false); continue; }
    if (war[c.id] == null) war[c.id] = isAtWar(game, c.id);
    p.age.f = ageMarry(p, war[c.id]);
    old[c.id] = (old[c.id] || 0) + p.age.o * p.pop; ppl[c.id] = (ppl[c.id] || 0) + p.pop;
    const O = oldT[c.id] || (oldT[c.id] = {}), N = nT[c.id] || (nT[c.id] = {});
    for (const t of POP_KEYS) { const n = p.pops[t] || 0; O[t] = (O[t] || 0) + n * p.age.o; N[t] = (N[t] || 0) + n; }
  }
  for (const c of game.countries) {
    if (!(ppl[c.id] > 0)) continue;
    c.elderly = old[c.id] / ppl[c.id];
    const by = c.oldBy || (c.oldBy = {}), O = oldT[c.id], N = nT[c.id];
    for (const t of POP_KEYS) by[t] = N[t] > 0 ? O[t] / N[t] : c.elderly;
  }
}

// The bands of a nation, summed over its provinces (for the screens): people in each, the old's share, the hole.
function agesOfNation(game, c) {
  let k = 0, o = 0, n = 0, h = 0;
  for (const p of game.world.provinces) {
    if (p.owner !== c.id || !p.pops || !(p.pop > 0)) continue;
    const A = p.age || ageSeed(p, c);
    k += A.k * p.pop; o += A.o * p.pop; n += p.pop; h += A.h || 0;
  }
  return { kids: k, old: o, work: Math.max(0, n - k - o), people: n, hole: h };
}

// Saves: a province's bands, compact (an older save has none, and its provinces are seeded from c.elderly).
function agesForSave(p) { return p.age ? [p.age.k, p.age.o, p.age.h || 0, p.age.g || 0, p.age.f == null ? 1 : p.age.f] : undefined; }
function agesFromSave(p, a) { if (Array.isArray(a) && a.length >= 2) p.age = { k: a[0], o: a[1], h: a[2] || 0, g: a[3] || 0, f: a[4] == null ? 1 : a[4] }; }
