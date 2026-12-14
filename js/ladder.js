'use strict';
// The ladder between classes (ROADMAP "People with lives of their own", item 15d, step 2).
//
// A province's classes follow its places: the works, farms, offices and posts it has (provinceJobs,
// economy.js), filled each month by the labor market from the jobless and the peasants, and emptied back
// onto the land. The ladder says who takes a place and where those who lose one go, as flows with causes,
// each a count of people moving with their savings:
//   - a peasant with savings buys a shop (an artisan's place) or land (a landowner's), and an artisan with
//     savings buys into a works (a capitalist's place): only those whose savings reach the price, read from
//     the class's savings per head (a few have far more than the average: the savings of a class are spread
//     as a Pareto tail, LADDER.TAIL), and only into places that are open;
//   - a schooled child of the laboring classes takes a clerk's desk: the children coming of age in the
//     province who learned to read (its literacy), as far as desks are open, before the peasants' sons;
//   - a ruined capitalist falls to a clerk's desk or a craft where one is open, a foreclosed landowner to the land: when the
//     works or estates they owned are gone (bankruptcies close works, credit.js; idle works close, economy.js)
//     there are fewer owners' places than owners, and those left over fall, keeping a share of their savings
//     (the rest went to their creditors and stays with the class that bought them out);
//   - an official dismissed (the administration's pay cut, or the posts a province needs falling) joins the
//     clerks, with their savings.
// The flows run inside the month's labor market (tickAccounts, section 6: ladderRise before the peasants
// are hired, ladderFall in place of sending the surplus back to the land), so they take places that would
// otherwise go to peasants and give the fallen a rung to land on; they make no places of their own. Each
// nation keeps the year's counts (c.ladder), read by the people screen.
const LADDER = {
  TAIL: 2,            // the Pareto index of savings within a class: (mean / 2 / price)^2 of it can pay the price
  RATE: 0.1,          // share of those able to pay, or of the schooled children, who take a place in a month
  OPEN: 0.5,          // the most of a month's open places the climbers take
  SHOP_MONTHS: 12,    // an artisan's shop (tools, stock, the rent paid ahead): a year of an artisan's pay
  LAND_MONTHS: 36,    // land enough to live off its rents: three years of a landowner's income
  WORKS_MONTHS: 24,   // a share in a works: two years of a capitalist's income
  SEEK: 0.3,          // share of the schooled children of the laboring classes who look for a desk
  SCHOOLED_FROM: ['workers', 'artisans', 'laborers'],
  KEEP: { capitalists: 0.25, landowners: 0.25, officials: 1 }, // share of their savings the fallen keep
  // Where the fallen go (by share).
  FALL: { capitalists: { clerks: 0.5, artisans: 0.5 }, landowners: { peasants: 1 }, officials: { clerks: 1 } },
};

// The share of a class whose savings reach a price, and what those few hold a head (Pareto tail of index
// LADDER.TAIL with the class's mean w): none when nobody saves.
function ladderAfford(w, price) {
  if (!(w > 0) || !(price > 0)) return { share: 0, carry: 0 };
  const a = LADDER.TAIL, xm = w * (a - 1) / a;
  if (price <= xm) return { share: 1, carry: w };
  return { share: Math.pow(xm / price, a), carry: price * a / (a - 1) };
}

// Move n of a province's people from one class to another, each with `carry` of savings: the money goes
// with them, so what the class they leave holds a head is what remains, shared among those who stay.
function ladderMove(p, from, to, n, carry) {
  const P = p.pops, W = p.wealth, nf = P[from] || 0, nt = P[to] || 0;
  if (!(n > 0) || n >= nf) return 0;
  const left = W ? Math.max(0, (W[from] || 0) * nf - n * carry) : 0, into = W ? (W[to] || 0) * nt + n * carry : 0;
  P[from] = nf - n; P[to] = nt + n;
  if (W) { W[from] = left / P[from]; W[to] = into / P[to]; }
  return n;
}

// The nation's counts for the year, by flow (kept a year; the people screen reads last year's).
function ladderCount(game, c, k, n) {
  const y = Math.floor(yearsOf(game.month));
  const L = c.ladder || (c.ladder = { y, cur: {}, last: null });
  if (L.y !== y) { L.last = L.cur; L.cur = {}; L.y = y; }
  L.cur[k] = (L.cur[k] || 0) + n;
}

// Who climbs into a class's open places in a province this month (gap: the places still open after the
// province's own jobless took theirs). Returns how many took places, which the peasants then do not.
function ladderRise(game, c, p, t, gap) {
  if (!(gap > 1) || !p.pops || !p.inc) return 0;
  const P = p.pops, W = p.wealth || {}, I = p.inc, cap = gap * LADDER.OPEN, rate = smooth(LADDER.RATE);
  // Those who buy their place: from the class below, by its savings against the place's price.
  const buy = (from, months, key) => {
    const price = months * Math.max(0, I[t] || 0), A = ladderAfford(W[from] || 0, price);
    const n = Math.min(cap, (P[from] || 0) * A.share * rate);
    if (!(n > 0.5)) return 0;
    const moved = ladderMove(p, from, t, n, A.carry);
    if (moved > 0) ladderCount(game, c, key, moved);
    return moved;
  };
  if (t === 'artisans') return buy('peasants', LADDER.SHOP_MONTHS, 'shop');
  if (t === 'landowners') return buy('peasants', LADDER.LAND_MONTHS, 'land');
  if (t === 'capitalists') return buy('artisans', LADDER.WORKS_MONTHS, 'works');
  if (t === 'clerks') {
    // The children coming of age this month in the laboring classes, those who learned to read, and of
    // them those who look for a desk; each brings the household's savings a head.
    const yg = typeof yearGroupOf === 'function' ? yearGroupOf(p, c) : 0, lit = clamp(p.lit || 0, 0, 1);
    let want = 0;
    const from = [];
    for (const s of LADDER.SCHOOLED_FROM) { const k = perYear((P[s] || 0) * yg) * lit * LADDER.SEEK; if (k > 0) { from.push([s, k]); want += k; } }
    if (!(want > 0.5)) return 0;
    const f = Math.min(1, cap / want);
    let moved = 0;
    for (const [s, k] of from) moved += ladderMove(p, s, 'clerks', k * f, W[s] || 0);
    if (moved > 0) ladderCount(game, c, 'schooled', moved);
    return moved;
  }
  return 0;
}

// Where a class's surplus goes when it has more people than places (n: the month's fallen; J: the province's
// places by class this month). The fallen take only the places open in the rung below (a ruined owner does not
// become a jobless clerk); those for whom no place is open go back to the land, as everyone did before the
// ladder. Returns how many the ladder placed; the labor market sends the rest to the land.
function ladderFall(game, c, p, t, n, J) {
  const to = LADDER.FALL[t];
  if (!to || !(n > 0) || !p.pops || !(p.pops[t] > n)) return 0;
  const carry = ((p.wealth && p.wealth[t]) || 0) * (LADDER.KEEP[t] == null ? 1 : LADDER.KEEP[t]);
  let moved = 0;
  for (const d in to) {
    // The land takes everyone; a trade only as many as it has places nobody holds.
    const open = d === 'peasants' || !J ? Infinity : Math.max(0, (J[d] || 0) - (p.pops[d] || 0));
    moved += ladderMove(p, t, d, Math.min(n * to[d], open), carry);
  }
  if (moved > 0) ladderCount(game, c, t === 'officials' ? 'dismissed' : t === 'landowners' ? 'foreclosed' : 'ruined', moved);
  return moved;
}

// The ladder's last full year in a nation, for the interface (read-only): counts by flow, or null.
function ladderYear(c) {
  const L = c.ladder;
  if (!L) return null;
  const y = L.last && Object.keys(L.last).length ? L.last : L.cur;
  return Object.keys(y).length ? y : null;
}
