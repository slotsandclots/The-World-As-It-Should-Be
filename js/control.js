'use strict';
// Control of the provinces (ROADMAP 13g, step 1).
//
// One level of control per province (0–100), worked out each month from what the game already
// measures, with a "see why" breakdown. Five causes of equal standing, none the main one:
//   distance        the path from the capital over our own land (or from a federal state's seat),
//                   cut by railways and ports (p._conn, infra.js);
//   administration  what the state spends on running itself and its police, made to go further by
//                   the interior minister and by literate clerks, spread over the provinces it covers,
//                   against the world's middle nation;
//   belonging       a conquest still being integrated (less as the years pass), people of another
//                   culture or faith, a separatist movement;
//   mood            the province's unrest and its minorities' grievance;
//   status          named rungs that cap the level: an autonomous region, an occupied province; a
//                   colonial administration rules directly and holds tighter.
// Step 1: taxes read it (the share collected, p._reach, read where pops pay in economy.js), in place of
// the reach of the state, the nation-wide cut for unintegrated land, the 5% federal cut and the
// designations' tax rates. What is not collected stays with the people there. Not saved: recomputed
// each month (p._control, p._ctlWhy, p._ctlBase, p._reach).
const CONTROL = {
  FULL: 80,          // control at or above which the state collects its taxes in full
  FLOOR: 0.4,        // the least share of the taxes collected, however weak the hold
  DIST: 6,           // points lost per unit of path cost beyond REACH.FREE
  DIST_MAX: 40,      // the most distance can cost (and what a province cut off from the capital loses)
  ADMIN_MAX: 15,     // what an administration spread far thinner than the world's middle nation's costs
  NONCORE: 8,        // a conquest not yet integrated, for as long as it is
  CONQUEST: 6,       // more for a fresh conquest, fading over the 20 years of integration
  CULTURE: 8,        // × the share of the people not of the nation's culture
  FAITH: 4,          // × the share not of the nation's faith
  SEPARATISM: 8,     // × the support of the region's separatist movement (0–1)
  UNREST: 0.15,      // × the province's unrest (0–100)
  GRIEVANCE: 20,     // × its minorities' grievance (0–1)
  AUTONOMY_CAP: 65,  // local rulers govern an autonomous region: the centre holds it no tighter than this
  COLONIAL: 12,      // a colonial administration's direct rule adds this
  GARRISON: 10,      // a garrison of one soldier for every hundred of the people adds this (colonize.js)
  OCCUPIED_CAP: 45,  // a province held by enemy soldiers
  FEDERAL: 0.95,     // in a federation the state governments keep 5% of the taxes, spent in their provinces
};

// The world's middle administration per province, once a month (the yardstick for the spread).
function adminCapacity(c) {
  const n = (c._provs || []).length;
  if (!n) return 0;
  const spend = (ADMIN_COST + ((c.policy && c.policy.police) || 0)) / 100 * (c.gdp || 0); // real output: comparable across currencies and inflation
  const minister = c.cabinet && typeof cabinetFx === 'function' ? cabinetFx(c).order || 0 : 0;
  const lit = (c.econ && c.econ.literacy != null) ? c.econ.literacy : 0.5;
  return spend * Math.max(0.2, 1 + minister) * (0.5 + lit) / n;
}
function adminYardstick(game) {
  if (game._adminRef && game._adminRef.month === game.month) return game._adminRef.v;
  const xs = game.countries.filter(c => c.alive && (c._provs || []).length).map(adminCapacity).sort((a, b) => a - b);
  const v = xs.length ? xs[Math.floor(xs.length / 2)] : 1;
  game._adminRef = { month: game.month, v };
  return v;
}

// Path costs from each federal state's seat (its most populous province) over the state's own land.
function federalSeatPaths(game, c, provs) {
  const states = new Map();
  for (const p of provs) if (p.state != null) (states.get(p.state) || states.set(p.state, []).get(p.state)).push(p);
  const out = new Map();
  for (const [, ps] of states) {
    const seat = ps.reduce((a, b) => (b.pop > a.pop ? b : a), ps[0]);
    const d = reachPaths(game, { capital: seat.id, id: c.id }, ps);
    for (const p of ps) out.set(p.id, d.get(p.id));
  }
  return out;
}

function distancePoints(d) {
  return isFinite(d) ? Math.min(CONTROL.DIST_MAX, CONTROL.DIST * Math.max(0, d - REACH.FREE)) : CONTROL.DIST_MAX;
}

// The share of taxes collected at a level of control.
function collectAt(ctl) { return clamp(ctl / CONTROL.FULL, CONTROL.FLOOR, 1); }

// Control from its parts: the base (everything but distance) less distance, capped by status.
function controlFrom(p, distPts) {
  return clamp(Math.min(p._ctlCap != null ? p._ctlCap : 100, (p._ctlBase != null ? p._ctlBase : 100) - distPts), 0, 100);
}

// The tax share of a province: control's collection, the federal states' share, and a special
// economic zone's light taxes (a rule, not a weaker hold).
function taxShareAt(c, p, ctl) {
  const d = typeof designationOf === 'function' ? designationOf(p) : null;
  const relief = d && d.tax != null && d.tax < 1 ? d.tax : 1;
  return collectAt(ctl) * (c && c.federal ? CONTROL.FEDERAL : 1) * relief;
}

// Each province's control and its breakdown, for one nation (after its connections, infra.js).
function updateControl(game, c, provs) {
  provs = provs || (c._provs || game.world.provinces).filter(p => p.owner === c.id);
  if (!provs.length) return;
  const ref = adminYardstick(game), cap = adminCapacity(c);
  const adminPts = ref > 0 ? CONTROL.ADMIN_MAX * clamp(1 - cap / ref, 0, 1) : 0;
  const seats = c.federal ? federalSeatPaths(game, c, provs) : null;
  const seps = c.separatists || {};
  for (const p of provs) {
    const why = [];
    // Distance: from the capital, or in a federation from the state's own seat if nearer.
    let d = p._conn;
    if (seats && seats.has(p.id)) { const ds = seats.get(p.id); if (ds < d) { d = ds; p._ctlSeat = true; } else p._ctlSeat = false; }
    p._ctlDist = d;
    const distPts = distancePoints(d);
    // Belonging.
    let belong = 0;
    if (p.core !== undefined && p.core !== c.id) {
      const age = p.conquered ? game.month - p.conquered.month : INTEGRATION_MONTHS / 2;
      const fresh = CONTROL.CONQUEST * clamp(1 - age / INTEGRATION_MONTHS, 0, 1);
      belong += CONTROL.NONCORE + fresh;
      why.push(['conquest', CONTROL.NONCORE + fresh, p.conquered ? Math.max(0, Math.round(age / RHYTHM.YEAR)) : null]);
      const key = 'c' + p.core, s = seps[key];
      if (s && s.support > 0) { const x = CONTROL.SEPARATISM * clamp(s.support / 100, 0, 1); belong += x; why.push(['separatism', x, Math.round(s.support)]); }
    } else if (c.federal && p.state != null) {
      const s = seps['s' + p.state];
      if (s && s.support > 0) { const x = CONTROL.SEPARATISM * clamp(s.support / 100, 0, 1); belong += x; why.push(['separatism', x, Math.round(s.support)]); }
    }
    const foreign = p.cult && c.culture != null ? 1 - (p.cult[c.culture] || 0) : 0;
    if (foreign > 0.02) { const x = CONTROL.CULTURE * foreign; belong += x; why.push(['culture', x, foreign]); }
    const heathen = p.rel && c.faith != null ? 1 - (p.rel[c.faith] || 0) : 0;
    if (heathen > 0.02) { const x = CONTROL.FAITH * heathen; belong += x; why.push(['faith', x, heathen]); }
    // Mood.
    const unrest = typeof provinceUnrest === 'function' ? provinceUnrest(game, p) : 0;
    const moodU = CONTROL.UNREST * unrest, moodG = CONTROL.GRIEVANCE * (p.grievance || 0);
    if (moodU > 0.5) why.push(['unrest', moodU, Math.round(unrest)]);
    if (moodG > 0.5) why.push(['grievance', moodG, p.grievance]);
    if (adminPts > 0.5) why.push(['admin', adminPts, cap / ref]);
    if (distPts > 0.5) why.push(['distance', distPts, d]);
    // Status.
    let base = 100 - adminPts - belong - moodU - moodG, capAt = 100;
    if (p.designation === 'colonial') { base += CONTROL.COLONIAL; why.push(['colonial', -CONTROL.COLONIAL]); }
    // Soldiers stationed there hold it (colonize.js): one for every hundred of its people holds it fully.
    if (c.colonies && typeof garrisonHold === 'function') { const gh = garrisonHold(c, p); if (gh > 0.01) { base += CONTROL.GARRISON * gh; why.push(['garrison', -CONTROL.GARRISON * gh, Math.round(c.colonies.gar[p.id].men)]); } }
    if (p.designation === 'autonomous') capAt = CONTROL.AUTONOMY_CAP;
    if (p.occ != null && p.occ !== c.id) capAt = Math.min(capAt, CONTROL.OCCUPIED_CAP);
    p._ctlBase = base; p._ctlCap = capAt;
    const ctl = controlFrom(p, distPts);
    if (capAt < 100 && 100 - capAt > 0.5) why.push([p.occ != null && p.occ !== c.id ? 'occupied' : 'autonomous', 0, capAt]);
    p._control = ctl;
    p._ctlWhy = why.sort((a, b) => b[1] - a[1]);
    p._reach = taxShareAt(c, p, ctl);
  }
}

// What the reach would be with another path cost (for the ministries weighing a line, infra.js).
function reachWithDist(c, p, d) {
  if (p._ctlBase == null) return reachAt(d);
  return taxShareAt(c, p, controlFrom(p, distancePoints(d)));
}

function provControl(p) { return p && p._control != null ? p._control : 100; }

// A nation's control at a glance: the average by population, and its weakest province.
function controlOf(game, c) {
  let w = 0, s = 0, worst = null;
  for (const p of c._provs || game.world.provinces.filter(x => x.owner === c.id)) {
    const v = provControl(p);
    w += p.pop || 0; s += v * (p.pop || 0);
    if (!worst || v < provControl(worst)) worst = p;
  }
  return { control: w > 0 ? s / w : 100, worst };
}

// The breakdown in words, largest first ("4.3 provinces of road from the capital −10").
function controlWhyText(game, c, p) {
  const out = [];
  for (const [k, x, v] of p._ctlWhy || []) {
    const n = Math.round(x);
    let t = null;
    if (k === 'distance') t = isFinite(v) ? `${v.toFixed(1)} provinces of road from the ${p._ctlSeat ? "state's seat" : 'capital'}` : 'cut off from the capital';
    else if (k === 'admin') t = `the administration spread thin (${Math.round(v * 100)}% of the world's middle nation per province)`;
    else if (k === 'conquest') t = v != null ? `conquered ${v} year${v === 1 ? '' : 's'} ago, not yet integrated` : 'not yet integrated';
    else if (k === 'separatism') t = `separatists, ${v}% support`;
    else if (k === 'culture') t = `${Math.round(v * 100)}% of another culture`;
    else if (k === 'faith') t = `${Math.round(v * 100)}% of another faith`;
    else if (k === 'unrest') t = `unrest ${v}`;
    else if (k === 'grievance') t = `minorities' grievance ${Math.round(v * 100)}`;
    else if (k === 'colonial') t = 'colonial administration rules directly';
    else if (k === 'garrison') t = `a garrison of ${v.toLocaleString('en-US')} soldiers`;
    else if (k === 'autonomous') t = `autonomous region: local rulers govern (at most ${v}%)`;
    else if (k === 'occupied') t = `occupied (at most ${v}%)`;
    if (t) out.push({ text: t, pts: k === 'autonomous' || k === 'occupied' ? null : -n, key: k });
  }
  return out;
}

// The biggest thing holding a province back (for the map's marks).
function controlMainCause(p) {
  const w = (p._ctlWhy || []).find(e => e[1] > 0 || e[0] === 'autonomous' || e[0] === 'occupied');
  return w ? w[0] : null;
}
