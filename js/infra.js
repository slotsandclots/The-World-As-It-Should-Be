// Railways and ports you build (ROADMAP 4d, "Railways and ports you build", step 1).
//
// Each province holds a railway level (p.rail: 0 none, 1 a branch line, 2 a main line, 3 a trunk line)
// and, on the coast, a port level (p.port: 0 none, 1 a harbor, 2 a port, 3 a great port). A level is a
// construction project (econ.lines), dearer on rough ground, and when it is finished it raises the output
// of the buildings in its province (infraFactor). So investors now prefer connected provinces, and jobs,
// and the jobless who look for them, follow the lines. Half of the infrastructure budget (the slider, which
// already buys steel, timber and tools and hires laborers) goes into a fund for lines (E.lineFund); the
// ministries, the player's and every AI nation's alike, build the line with the best yearly return from it.
// The player can order more, paid from that fund, then the state investment fund and the treasury: that
// extra is new construction (E.construction). The national stock (E.infraStock) stays as the roads and
// upkeep the other half pays for.
// DOM-free: the interface reads lineLevels / lineOffer / orderLine.

const INFRA = {
  MAX: 3,
  RAIL_PROD: 0.03,                                         // output of every building, per railway level
  PORT_PROD: { Extraction: 0.025, Industry: 0.02, Agriculture: 0.008 }, // per port level, by what ships its goods
  RAIL_COST: 120000,                                        // per level, times the level being built, on a plain
  PORT_COST: 100000,
  ROUGH: 1.4,                                              // a mountain province (rough 1) costs 1 + ROUGH times as much
  MONTHS: { rail: 12, port: 12 },
  MIN_ROI: 0.05,                                           // the ministries build a line only above this yearly return
  FUND_SHARE: 0.5,                                         // the share of infrastructure spending that builds lines
  UPKEEP: 0.03,                                            // a level's upkeep a year, as a share of what it cost to build
  DECAY: 0.04,                                             // the share of a neglected network's levels lost a year, fully unpaid
  POINT_RAIL: 2,                                           // the line fund pointed at a province builds a main line all the way
  POINT_PORT: 2,                                           // ... and a port at both ends of a sea passage on the way
  NAMES: { rail: ['no railway', 'a branch line', 'a main line', 'a trunk line'], port: ['no port', 'a harbor', 'a port', 'a great port'] },
};

// Trains (wave 2 brief 12, "Power reaches homes, trams and railways"). A railway carries a share of its
// province's goods to market, SHARE a level (a branch line a quarter, a trunk line three quarters). Steam
// locomotives burn COAL of coal for each unit of goods carried; on an electrified line electric locomotives
// draw POWER of electric power instead. A locomotive's firebox wastes far more than a station's boilers: it
// burns about two and a half times the coal a station needs for the same work (DRIVES in economy.js compare a
// works' own engines, which are better than a locomotive's). The line fund pays for the coal and the power
// after the upkeep and before new lines (keepUpLines); the trains the fund cannot pay for, or that the market
// cannot supply with coal or power, run less: the railways have first call on what coal there is (the goods
// trains that matter most run; the rest wait), so a share f of their coal supplied runs 1 - SOFT * (1 - f) of
// the traffic. A line raises its province's output only as far as its trains run (p.railRun, infraFactor). The coal and power are bought out of the infrastructure budget's
// purchases (railBuys), which buy that much less of their usual materials.
// Electrifying a line (p.elec 1) is a project like a level: open with Electrification on a main line or better
// (ELEC_MIN), it costs ELEC_COST of a level of the line per level, bought as steel, electrical machinery (tools)
// and cement (ELEC_GOODS), and the ministries build it where the fuel it saves pays it back as well as a new
// line would (INFRA.MIN_ROI). The AI's ministries and the player's follow the same rule.
const RAIL_RUN = { SOFT: 0.5, SHARE: 0.25, COAL: 0.005, POWER: 0.002, ELEC_COST: 0.4, ELEC_MIN: 2, ELEC_MONTHS: 12, ELEC_GOODS: { steel: 0.5, tools: 0.3, cement: 0.2 } };
INFRA.MONTHS.elec = RAIL_RUN.ELEC_MONTHS;
INFRA.NAMES.elec = ['steam traction', 'electric traction'];

function lineLevel(p, kind) { return (p && p[kind]) || 0; }

// How much a province's railway and port raise one building's output (a railway as far as its trains run).
function infraFactor(p, def) {
  const r = (p.rail || 0) * (p.railRun == null ? 1 : p.railRun), q = p.port || 0;
  if (!r && !q) return 1;
  return 1 + INFRA.RAIL_PROD * r + (INFRA.PORT_PROD[def.kind] || 0) * q;
}

// Seed the lines a nation starts with: the capital and the most populous provinces get railways first,
// the largest coastal provinces ports, more where technology and infrastructure spending are higher.
function seedLines(game) {
  // How far the lines reach at the start is the era's (eras.js, lines).
  const RL = eraOf(game).lines.rail, PL = eraOf(game).lines.port;
  for (const c of game.countries) {
    const provs = game.world.provinces.filter(p => p.owner === c.id);
    if (!provs.length) continue;
    const share = clamp(RL.base + RL.perTech * (c.tech || 1) + RL.perInfra * ((c.policy && c.policy.infrastructure) || 3), RL.min, RL.max);
    const byPop = provs.slice().sort((a, b) => (b.id === c.capital) - (a.id === c.capital) || b.pop - a.pop);
    // A branch line into the leading share of provinces, a main line into the leading part of those.
    const n1 = Math.round(provs.length * share), n2 = Math.round(provs.length * share * share * RL.main);
    for (let i = 0; i < byPop.length; i++) byPop[i].rail = (i < n1 ? 1 : 0) + (i < n2 ? 1 : 0);
    const cap = game.world.provinces[c.capital];
    if (cap && (c.tech || 1) > RL.capitalTech && cap.rail < INFRA.MAX) cap.rail++;
    const coast = byPop.filter(p => p.coastal);
    for (const p of provs) p.port = 0;
    const nPorts = Math.max(coast.length ? 1 : 0, Math.round(coast.length * clamp(PL.base + PL.perTech * (c.tech || 1), PL.min, PL.max)));
    for (let i = 0; i < nPorts; i++) coast[i].port = i === 0 ? ((c.tech || 1) > PL.greatTech ? 3 : 2) : i < 3 ? 2 : 1;
  }
  game.linesSeeded = true;
}

// Old saves had no lines: seed them once, from today's provinces.
function ensureLines(game) { if (!game.linesSeeded) seedLines(game); }

// What the next level costs here, and how long it takes.
function lineCost(c, p, kind) {
  if (kind === 'elec') return elecCost(c, p);
  const next = lineLevel(p, kind) + 1;
  const base = kind === 'rail' ? INFRA.RAIL_COST * (1 + INFRA.ROUGH * clamp(p.rough || 0, 0, 1)) : INFRA.PORT_COST;
  return base * next * lineMaterials(c);
}

// The value added a year the next level would bring here, at today's buildings and prices.
function lineGain(p, kind) {
  let g = 0;
  for (const b of p.buildings || []) {
    if (!(b.level > 0) || !(b.va > 0)) continue;
    const def = BUILDINGS[b.t];
    const per = kind === 'rail' ? INFRA.RAIL_PROD : (INFRA.PORT_PROD[def.kind] || 0);
    g += b.va * b.level * per / infraFactor(p, def);
  }
  return yearlyOf(g);
}

function linePending(c, p, kind) { return (c.econ.lines || []).some(l => l.prov === p.id && l.kind === kind); }

// Why the next level cannot be built here, or null.
function lineBlocked(game, c, p, kind) {
  if (!p || p.owner !== c.id) return 'Not our province.';
  if (kind === 'elec') return elecBlocked(game, c, p);
  if (kind === 'port' && !p.coastal) return 'No coast.';
  if (lineLevel(p, kind) >= INFRA.MAX) return `Already ${INFRA.NAMES[kind][INFRA.MAX]}.`;
  if (linePending(c, p, kind)) return 'Already being built.';
  if (typeof occupationFactor === 'function' && occupationFactor(game, p) > 0) return 'Occupied.';
  return null;
}

// What the interface shows for the next level: its name, cost, months, yearly gain and return.
function lineOffer(game, c, p, kind) {
  const cost = lineCost(c, p, kind), gain = lineGain(p, kind), taxGain = lineTaxGain(game, c, p, kind), haulGain = lineHaulGain(game, c, p, kind);
  return { kind, level: lineLevel(p, kind), next: INFRA.NAMES[kind][Math.min(INFRA.MAX, lineLevel(p, kind) + 1)], cost, months: INFRA.MONTHS[kind], gain, taxGain, haulGain, roi: cost > 0 ? (gain + taxGain + haulGain) / cost : 0, blocked: lineBlocked(game, c, p, kind) };
}

// A line is built in monthly stages. The player pays up front, as for a building; the ministries pay
// each month's stage from the line fund, and a stage the fund cannot pay waits (the line takes longer).
function startLine(game, c, p, kind, cost, funder) {
  const E = c.econ;
  if (!E.lines) E.lines = [];
  const months = INFRA.MONTHS[kind];
  E.lines.push({ kind, prov: p.id, cost, months, left: months, paid: funder === 'you', funder, spend: cost / months });
}

// Monthly spending on lines the player paid for beyond the infrastructure budget (the last month's
// stages): new construction that buys materials and hires laborers. Lines from the line fund are already
// in the infrastructure budget's purchases.
function lineSpend(E) {
  let s = 0;
  for (const l of E.lines || []) if (l.extra) s += l.spend || 0;
  return s;
}

// The months a line still needs, for the interface.
function lineMonthsLeft(l) { return Math.max(0, Math.ceil(l.left)); }

// What one level costs to keep up a year: a share of what it cost to build, at today's material prices.
function levelUpkeep(c, p, kind, lvl) {
  const base = kind === 'rail' ? INFRA.RAIL_COST * (1 + INFRA.ROUGH * clamp(p.rough || 0, 0, 1)) : INFRA.PORT_COST;
  return base * lvl * lineMaterials(c) * INFRA.UPKEEP;
}
function lineMaterials(c) {
  const P = c.econ.prices;
  return 0.4 * P.steel / GOODS.steel.base + 0.4 * P.timber / GOODS.timber.base + 0.2 * P.tools / GOODS.tools.base;
}
// The upkeep the nation's lines need a year.
function lineUpkeepOf(game, c) {
  let u = 0;
  for (const p of (c._provs || game.world.provinces).filter(x => x.owner === c.id)) {
    for (let l = 1; l <= (p.rail || 0); l++) u += levelUpkeep(c, p, 'rail', l);
    for (let l = 1; l <= (p.port || 0); l++) u += levelUpkeep(c, p, 'port', l);
  }
  return u;
}

// Upkeep comes first out of the line fund; what it cannot pay is neglect, and a neglected network loses
// levels (the least useful first: the one whose output and taxes are worth least for its upkeep).
function keepUpLines(game, c) {
  const E = c.econ, yearly = lineUpkeepOf(game, c), owe = perYear(yearly);
  const paid = Math.min(owe, Math.max(0, E.lineFund || 0));
  E.lineFund = (E.lineFund || 0) - paid;
  E.lineUpkeep = { yearly, paid: owe > 0 ? paid / owe : 1 }; // a year's upkeep, and the share of it paid this month
  // Then the trains' coal and power (wave 2 brief 12).
  payTrains(game, c);
  const short = owe > 0 ? 1 - paid / owe : 0;
  E.lineShort = (E.lineShort || 0) + (short - (E.lineShort || 0)) * smooth(1 / 6); // over about half a year
  if (E.lineShort < 0.05) { E.lineDecay = 0; return; }
  let levels = 0;
  const provs = (c._provs || game.world.provinces).filter(x => x.owner === c.id);
  for (const p of provs) levels += (p.rail || 0) + (p.port || 0);
  E.lineDecay = (E.lineDecay || 0) + perYear(INFRA.DECAY * E.lineShort * levels);
  while (E.lineDecay >= 1) {
    E.lineDecay -= 1;
    // Today's paths, worked out afresh after each level lost, are what every level is weighed against.
    let worst = null;
    const base = reachDists(game, c, provs), haulBase = reachPaths(game, c, provs);
    for (const p of provs) for (const kind of ['rail', 'port']) {
      const lvl = p[kind] || 0;
      if (!lvl || linePending(c, p, kind)) continue;
      const lost = lineTaxGain(game, c, p, kind, -1, base) + lineHaulGain(game, c, p, kind, -1, haulBase);
      p[kind] = lvl - 1; const worth = lineGain(p, kind) + lost; p[kind] = lvl;
      const v = worth / Math.max(1e-9, levelUpkeep(c, p, kind, lvl));
      if (!worst || v < worst.v) worst = { p, kind, v };
    }
    if (!worst) break;
    worst.p[worst.kind]--;
    if (worst.kind === 'rail' && worst.p.elec && worst.p.rail < RAIL_RUN.ELEC_MIN) worst.p.elec = 0;
    if (game.stats) game.stats.linesDecayed = (game.stats.linesDecayed || 0) + 1;
    if (c.id === game.player) logNews(game, `For want of upkeep, ${worst.kind === 'rail' ? `the railway in ${worst.p.name} falls into disrepair: now ${INFRA.NAMES.rail[worst.p.rail]}` : `the port of ${worst.p.name} silts up: now ${INFRA.NAMES.port[worst.p.port]}`}. The infrastructure budget does not cover the upkeep of our lines.`, 'econ', [c.id]);
  }
}

// Finished lines open; a province lost before then loses its project.
function runLines(game, c) {
  ensureLines(game);
  const E = c.econ;
  // What the electrification stages bought last month has been bought (railBuys); this month's start at nothing.
  E.elecK = 0;
  // This month's share of the infrastructure budget goes into the line fund.
  // Unspent, it is kept for up to three years of it (the rest went into roads and upkeep).
  const inflow = perStep((E.gov && E.gov.infrastructure) || 0) * INFRA.FUND_SHARE;
  E.lineFund = Math.min((E.lineFund || 0) + inflow, inflow / TIME.STEP_MONTHS * 36);
  // The lines already built are kept up before new ones are started (step 2).
  keepUpLines(game, c);
  // Lines worth electrifying (wave 2 brief 12) are started as the fund allows, after the upkeep and the trains.
  investElectric(game, c);
  if (!E.lines || !E.lines.length) return;
  const opened = [];
  // Did the nation have a railway anywhere before this month? Its first line opening is a moment in its history.
  const hadRail = E.lines.some(l => l.kind === 'rail') && (c._provs || game.world.provinces.filter(x => x.owner === c.id)).some(x => (x.rail || 0) > 0);
  E.lines = E.lines.filter(l => {
    const p = game.world.provinces[l.prov];
    if (!p || p.owner !== c.id) return false;
    const stage = l.cost / l.months;
    if (l.paid) l.spend = stage * (l.extra || 0);
    else {
      // The line fund pays this month's stage, or what it can; the rest of the stage waits.
      const pay = Math.min(stage, Math.max(0, E.lineFund || 0));
      E.lineFund -= pay; l.spend = pay;
      if (l.kind === 'elec') E.elecK = (E.elecK || 0) + pay;
      if (pay < stage * 0.999) { l.left -= pay / stage; return l.left > 1e-6 || finish(); }
    }
    l.left -= 1;
    if (l.left > 1e-6) return true;
    return finish();
    function finish() {
    p[l.kind] = Math.min(INFRA.MAX, lineLevel(p, l.kind) + 1);
    opened.push({ p, kind: l.kind, you: l.funder === 'you' });
    return false;
    }
  });
  const firstRail = !hadRail && opened.find(o => o.kind === 'rail');
  if (firstRail && typeof chronicle === 'function') chronicle(game, 'firstRailway', [c.id], 0.4, { prov: firstRail.p.name }, [firstRail.p.id]);
  if (c.id === game.player) for (const o of opened) {
    if (o.kind === 'elec') { logNews(game, `The railway in ${o.p.name} is electrified: its trains now run on power from the stations, not on coal.`, 'econ', [c.id]); continue; }
    const what = o.kind === 'rail' ? `The railway in ${o.p.name} is now ${INFRA.NAMES.rail[o.p.rail]}` : `${o.p.name} now has ${INFRA.NAMES.port[o.p.port]}`;
    logNews(game, `${what}: its farms, mines and factories produce more.`, 'econ', [c.id]);
  }
}

// The ministries (and every AI government) build the best line when it pays as well as a factory would.
function investLines(game, c) {
  const E = c.econ;
  if (!(E.lineFund > 0)) return;
  const provs = c._provs || game.world.provinces.filter(x => x.owner === c.id);
  // A few lines at a time: one, and one more for every ten provinces.
  if ((E.lines || []).filter(l => !l.paid).length >= 1 + Math.floor(provs.length / 10)) return;
  // Pointed at a province: the way there first, whatever it pays; once it is built, the fund is free again.
  let only = null;
  if (E.linePoint != null) {
    const want = linePointWants(game, c, provs);
    if (want && !want.length) {
      const t = game.world.provinces[E.linePoint];
      if (c.id === game.player && t && t.owner === c.id) logNews(game, `The way to ${t.name} is built: a main line all the way from the capital. The ministries build where lines pay best again.`, 'econ', [c.id]);
      E.linePoint = null;
    } else if (!want) E.linePoint = null;
    else {
      const open = want.filter(w => !lineBlocked(game, c, w.p, w.kind));
      if (open.length) only = open;
    }
  }
  // With "let the ministries invest" off, the player's ministries build only where they are pointed.
  if (!only && c.id === game.player && !E.autoInvest) return;
  // A line only starts when the fund holds its first stage: skip the O(P^3) search when the fund cannot afford even the cheapest stage.
  const mat = lineMaterials(c);
  const minStage = Math.min(INFRA.PORT_COST / INFRA.MONTHS.port, INFRA.RAIL_COST / INFRA.MONTHS.rail) * mat;
  if (E.lineFund < minStage) return;
  let best = null, base = null, haulBase = null;
  const hasUnreached = provs.some(q => provReach(q) < 1);
  if (hasUnreached) base = reachDists(game, c, provs);
  // The carriage a line saves the works of the provinces it brings nearer the market (13f step 2).
  if (provs.some(q => q._carry > 0 && haulFactor(q) > 1)) haulBase = reachPaths(game, c, provs);
  const cands = only || provs.flatMap(p => [{ p, kind: 'rail' }, { p, kind: 'port' }]);
  for (const { p, kind } of cands) {
    {
      if (lineBlocked(game, c, p, kind)) continue;
      // What it adds to output, the taxes it brings within the state's reach (the state's return), and the
      // carriage it saves the works of the provinces it brings nearer the market.
      const cost = lineCost(c, p, kind);
      const taxGain = hasUnreached ? lineTaxGain(game, c, p, kind, 1, base, true) : 0;
      const roi = (lineGain(p, kind) + taxGain + (haulBase ? lineHaulGain(game, c, p, kind, 1, haulBase) : 0)) / cost;
      if ((only || roi > INFRA.MIN_ROI) && (!best || roi > best.roi)) best = { p, kind, cost, roi };
    }
  }
  // It starts when the fund holds its first stage.
  if (!best || E.lineFund < best.cost / INFRA.MONTHS[best.kind]) return;
  startLine(game, c, best.p, best.kind, best.cost, 'state');
}

// ------------------------------------------------------------------ trains (wave 2 brief 12)

// The goods a province's railway carries a month: its farms', mines' and works' output (not services or power)
// times the share its line carries.
function railCarried(p) {
  const r = p.rail || 0;
  if (!r) return 0;
  let q = 0;
  for (const b of p.buildings || []) if (b.outQ) for (const g in b.outQ) if (!LOCAL_GOODS[g]) q += b.outQ[g];
  return q * Math.min(1, r * RAIL_RUN.SHARE);
}

// The coal and power a nation's trains need a month, by province: [province, carried, coal, power].
function trainNeeds(game, c) {
  const out = [];
  for (const p of c._provs || game.world.provinces.filter(x => x.owner === c.id)) {
    const q = railCarried(p);
    if (q > 0) out.push([p, q, p.elec ? 0 : q * RAIL_RUN.COAL, p.elec ? q * RAIL_RUN.POWER : 0]);
  }
  return out;
}

// The line fund pays for the trains' coal and power (after the upkeep, before new lines); the share it can pay
// for, and the share of the coal and power the market supplied last month, are the trains that run.
// E.railBuy: what is bought next month (railBuys); E.railNeed: what the trains would burn running in full.
function payTrains(game, c) {
  const E = c.econ, P = E.prices, f = E.fulfillS || E.fulfill || {};
  let coal = 0, power = 0;
  const needs = trainNeeds(game, c);
  for (const [, , qc, qp] of needs) { coal += qc; power += qp; }
  const owe = perStep(coal * P.coal + power * (P.power || GOODS.power.base));
  const paid = Math.min(owe, Math.max(0, E.lineFund || 0));
  E.lineFund = (E.lineFund || 0) - paid;
  const share = owe > 0 ? paid / owe : 1;
  E.railNeed = coal + power > 0 ? { coal, power } : null;
  E.railBuy = coal + power > 0 ? { coal: coal * share, power: power * share } : null;
  const soft = x => 1 - RAIL_RUN.SOFT * (1 - Math.min(1, x ?? 1));
  const runC = Math.min(share, soft(f.coal)), runP = Math.min(share, soft(f.power));
  for (const p of c._provs || game.world.provinces.filter(x => x.owner === c.id)) {
    const run = !(p.rail > 0) ? 1 : p.elec ? runP : runC;
    if (run < 0.999) p.railRun = run; else if (p.railRun != null) delete p.railRun;
  }
}

// What the railways buy this month out of the infrastructure budget's materials (`cap`, money a month): the
// trains' coal and power the line fund paid for, and the steel, machinery and cement of the lines being
// electrified. { k: the money, goods: { good: money } }, or null.
function railBuys(E, cap) {
  const B = E.railBuy, P = E.prices, goods = {};
  let k = 0;
  if (B) for (const g in B) if (B[g] > 0) { const v = B[g] * (P[g] || GOODS[g].base); goods[g] = v; k += v; }
  if (E.elecK > 0) for (const g in RAIL_RUN.ELEC_GOODS) { const v = rateOf(E.elecK) * RAIL_RUN.ELEC_GOODS[g]; goods[g] = (goods[g] || 0) + v; k += v; }
  if (!(k > 0)) return null;
  if (k > cap) { const s = Math.max(0, cap) / k; for (const g in goods) goods[g] *= s; k = Math.max(0, cap); }
  return { k, goods };
}

// What electrifying a province's railway costs: ELEC_COST of a level of its line per level, at the price of
// its materials (steel, machinery and cement).
function elecCost(c, p) {
  const P = c.econ.prices, base = INFRA.RAIL_COST * (1 + INFRA.ROUGH * clamp(p.rough || 0, 0, 1));
  let m = 0;
  for (const g in RAIL_RUN.ELEC_GOODS) m += RAIL_RUN.ELEC_GOODS[g] * P[g] / GOODS[g].base;
  return base * RAIL_RUN.ELEC_COST * (p.rail || 0) * m;
}
function elecBlocked(game, c, p) {
  if (!(typeof hasTech === 'function' && hasTech(c, 'electrification'))) return 'Needs Electrification.';
  if ((p.rail || 0) < RAIL_RUN.ELEC_MIN) return `Needs ${INFRA.NAMES.rail[RAIL_RUN.ELEC_MIN]} first.`;
  if (p.elec) return 'Already electrified.';
  if (linePending(c, p, 'elec')) return 'Already being electrified.';
  if (typeof occupationFactor === 'function' && occupationFactor(game, p) > 0) return 'Occupied.';
  return null;
}
// What electrifying a province's railway saves a year: the coal its trains burn, less the power they would draw.
function elecGain(c, p) {
  const P = c.econ.prices, q = railCarried(p);
  return yearlyOf(q * (RAIL_RUN.COAL * P.coal - RAIL_RUN.POWER * (P.power || GOODS.power.base)));
}
// The offer the interface shows: cost, months, yearly saving and return.
function elecOffer(game, c, p) {
  const cost = elecCost(c, p), gain = elecGain(c, p);
  return { kind: 'elec', cost, months: RAIL_RUN.ELEC_MONTHS, gain, roi: cost > 0 ? gain / cost : 0, blocked: lineBlocked(game, c, p, 'elec') };
}
// The ministries electrify the line whose saved coal pays best, when it pays as well as a new line would and
// the stations have the power to spare for its trains (or are going up). One at a time, from the line fund.
function investElectric(game, c) {
  const E = c.econ;
  if (E.elecWait) E.elecWait = 0;
  if (c.id === game.player && !E.autoInvest) return;
  if (!(E.lineFund > 0) || !(typeof hasTech === 'function' && hasTech(c, 'electrification'))) return;
  if ((E.lines || []).some(l => l.kind === 'elec' && !l.paid)) return;
  let best = null;
  for (const p of c._provs || game.world.provinces.filter(x => x.owner === c.id)) {
    if (lineBlocked(game, c, p, 'elec')) continue;
    const o = elecOffer(game, c, p);
    if (o.roi > INFRA.MIN_ROI && (!best || o.roi > best.roi)) best = Object.assign(o, { p });
  }
  if (!best || E.lineFund < best.cost / best.months) return;
  // The trains will draw power: there must be some to spare for them.
  // Until there is, its trains are customers a new station would find (E.elecWait, read with the homes').
  if (typeof powerSpare === 'function' && powerSpare(game, c) < railCarried(best.p) * RAIL_RUN.POWER) {
    E.elecWait = railCarried(best.p) * RAIL_RUN.POWER;
    return;
  }
  startLine(game, c, best.p, 'elec', best.cost, 'state');
}

// The line fund pointed at a province (step 2: the budget pointed at a province or a line). The player names a
// province; the ministries then build, first, the lines on the cheapest way there from the capital: a main
// line (INFRA.POINT_RAIL) at both ends of every hop by land, a port (INFRA.POINT_PORT) at both ends of every sea
// passage, and those in the province itself, even where they pay less than a factory would, until the way is
// built. Only the line fund pays, so pointing it costs nothing more; what it builds there it does not build
// where it would pay best. E.linePoint holds the province's id.
function linePathTo(game, c, provs, target) {
  const dist = reachPaths(game, c, provs), out = [];
  let v = target, guard = provs.length + 2;
  const own = new Set(provs.map(p => p.id));
  while (v && guard-- > 0) {
    const dv = dist.get(v.id);
    if (!isFinite(dv)) return null;
    if (dv <= 1e-9) { out.push({ p: v }); break; }
    // The province this way came from: the neighbour (or, between ports, the port) whose cost plus the hop's is this one's.
    let best = null, be = Infinity, sea = false;
    for (const q of v.neighbors || []) {
      const u = game.world.provinces[q];
      if (!u || !own.has(u.id)) continue;
      const e = Math.abs(dist.get(u.id) + hopCost(game, u, v) - dv);
      if (e < be) { be = e; best = u; sea = false; }
    }
    if ((v.port || 0) > 0) for (const u of provs) {
      if (u === v || !((u.port || 0) > 0)) continue;
      const lvl = Math.min(u.port, v.port);
      const e = Math.abs(dist.get(u.id) + REACH.SEA + Math.hypot(u.lx - v.lx, u.ly - v.ly) / hopUnit(game) / (2 + 2 * lvl) - dv);
      if (e < be) { be = e; best = u; sea = true; }
    }
    if (!best || !(dist.get(best.id) < dv)) return null;
    out.push({ p: v, sea });
    v = best;
  }
  return out.reverse();
}

// The lines still wanted on the way to the province the fund is pointed at: [{ p, kind }].
function linePointWants(game, c, provs) {
  const E = c.econ, target = E.linePoint != null ? game.world.provinces[E.linePoint] : null;
  if (!target || target.owner !== c.id) return null;
  const path = linePathTo(game, c, provs, target);
  if (!path) return [];
  const want = [], seen = new Set();
  const add = (p, kind, lvl) => { const k = p.id + kind; if (!seen.has(k) && lineLevel(p, kind) < lvl && !(kind === 'port' && !p.coastal)) { seen.add(k); want.push({ p, kind }); } };
  for (let i = 0; i < path.length; i++) {
    const h = path[i], prev = i > 0 ? path[i - 1].p : null;
    if (h.sea && prev) { add(prev, 'port', INFRA.POINT_PORT); add(h.p, 'port', INFRA.POINT_PORT); }
    else add(h.p, 'rail', INFRA.POINT_RAIL);
  }
  return want;
}

// The player points the line fund at a province (or, with no province, stops pointing it).
function pointLines(game, provId) {
  const c = game.countries[game.player], E = c.econ;
  if (provId == null || provId < 0 || E.linePoint === +provId) { const was = E.linePoint; E.linePoint = null; return { ok: true, msg: was != null ? 'The ministries build where lines pay best again.' : 'The line fund was not pointed anywhere.' }; }
  const p = game.world.provinces[+provId];
  if (!p || p.owner !== c.id) return { ok: false, msg: 'Not our province.' };
  if (p.id === c.capital) return { ok: false, msg: 'The capital is where every line starts.' };
  const provs = (c._provs || game.world.provinces).filter(x => x.owner === c.id);
  const path = linePathTo(game, c, provs, p);
  if (!path) return { ok: false, msg: `There is no way to ${p.name} over our own land or by sea between our ports.` };
  E.linePoint = p.id;
  const n = linePointWants(game, c, provs).length;
  return { ok: true, msg: n ? `The ministries will build the way to ${p.name} first: ${n} line${n > 1 ? 's' : ''} to go.` : `The way to ${p.name} is already built.` };
}

// The player orders a line: paid up front from the line fund, then the state investment fund, then the
// treasury while it can still borrow. What the line fund does not cover is new construction.
function orderLine(game, kind, provId) {
  const c = game.countries[game.player], p = game.world.provinces[+provId];
  if (kind !== 'rail' && kind !== 'port' && kind !== 'elec') return { ok: false, msg: 'Unknown project.' };
  const why = lineBlocked(game, c, p, kind);
  if (why) return { ok: false, msg: why };
  const E = c.econ, cost = lineCost(c, p, kind), fromFund = Math.min(Math.max(0, E.lineFund || 0), cost);
  const f = queueFunding(game, c, cost - fromFund);
  if (!f.ok) return { ok: false, msg: `We cannot pay for it now (${fmtMoney(f.short)} short).` };
  E.lineFund = (E.lineFund || 0) - fromFund;
  E.statePool -= f.fromPool;
  if (typeof adjustTreasury === 'function') adjustTreasury(game, c, -f.fromTreasury);
  else c.treasury -= f.fromTreasury;
  startLine(game, c, p, kind, cost, 'you');
  // The share beyond the line fund is new construction, spread over the line's months.
  const L = E.lines[E.lines.length - 1];
  L.extra = cost > 0 ? (cost - fromFund) / cost : 0;
  L.spend = (cost - fromFund) / L.months;
  const next = INFRA.NAMES[kind][lineLevel(p, kind) + 1];
  return { ok: true, msg: `Work begins on ${next} in ${p.name} (${fmtMoney(cost / 1e6)}). Ready in ${INFRA.MONTHS[kind]} months.` };
}

// ------------------------------------------------------------------ the network and the reach of the state (step 2)
//
// A province's connection is the cost of the cheapest path from the capital over the nation's own
// provinces: each hop costs its length (against the world's average hop), dearer over mountains, much
// cheaper along railways (a line at one end carries half the way), and a sea passage between two of our ports costs a fixed
// part plus a little for the distance. Far from the capital and off the lines, the state's reach thins:
// less of what is owed in taxes is collected there (the people keep it), so a remote, unconnected
// province pays less, and a railway to it brings it under the state's hand. Recomputed each month from
// the lines and borders (not saved: p._conn, p._reach).
const REACH = {
  FREE: 2,      // the path cost (about two provinces over plain road) within which the state collects in full
  PER: 0.06,    // the share of taxes lost per unit of path cost beyond that
  FLOOR: 0.6,   // the least share collected, however remote (or cut off from the capital)
  RAIL: 1.5,    // a hop costs 1 / (1 + RAIL x the railway levels at its two ends, averaged)
  ROUGH: 1,     // a hop into mountains (rough 1) costs 1 + ROUGH times as much
  SEA: 1.5,     // a passage between two of our ports costs this, plus the distance / (2 + 2 x the lesser port level)
};

// The world's average distance between neighbouring provinces (map units), the unit of a hop.
function hopUnit(game) {
  if (game._hopUnit) return game._hopUnit;
  let d = 0, n = 0;
  for (const p of game.world.provinces) for (const q of p.neighbors || []) {
    const o = game.world.provinces[q];
    if (o) { d += Math.hypot(p.lx - o.lx, p.ly - o.ly); n++; }
  }
  return (game._hopUnit = n ? d / n : 1);
}

// The cost of travelling between two neighbouring provinces, by road or along a railway.
function hopCost(game, a, b) {
  const len = Math.hypot(a.lx - b.lx, a.ly - b.ly) / hopUnit(game);
  const rough = 1 + REACH.ROUGH * clamp(((a.rough || 0) + (b.rough || 0)) / 2, 0, 1);
  const rail = ((a.rail || 0) + (b.rail || 0)) / 2; // a line at one end carries half the way
  return len * rough / (1 + REACH.RAIL * rail);
}

// Each of a nation's provinces gets its path cost from the capital (p._conn) and the share of taxes the
// state collects there (p._reach).
function reachPaths(game, c, provs) {
  const n = provs.length, worldProvs = game.world.provinces;
  const unit = hopUnit(game);
  let capIdx = -1;
  const idxOf = new Int32Array(worldProvs.length).fill(-1);
  const ports = [];
  for (let i = 0; i < n; i++) {
    const p = provs[i];
    idxOf[p.id] = i;
    if (p.id === c.capital) capIdx = i;
    if ((p.port || 0) > 0) ports.push(i);
  }
  if (capIdx < 0) {
    capIdx = 0;
    for (let i = 1; i < n; i++) if (provs[i].pop > provs[capIdx].pop) capIdx = i;
  }
  const distArr = new Float64Array(n).fill(Infinity), doneArr = new Uint8Array(n);
  distArr[capIdx] = 0;
  // Dijkstra over the nation's own provinces (flat typed arrays avoid Map/Set hashing in the O(P^2) loop).
  for (let k = 0; k < n; k++) {
    let ui = -1, best = Infinity;
    for (let i = 0; i < n; i++) { const d = distArr[i]; if (!doneArr[i] && d < best) { best = d; ui = i; } }
    if (ui < 0) break;
    doneArr[ui] = 1;
    const u = provs[ui], ux = u.lx, uy = u.ly, uRough = u.rough || 0, uRail = u.rail || 0, nbs = u.neighbors;
    if (nbs) for (let ni = 0; ni < nbs.length; ni++) {
      const vi = idxOf[nbs[ni]];
      if (vi < 0 || doneArr[vi]) continue;
      const v = provs[vi];
      const len = Math.hypot(ux - v.lx, uy - v.ly) / unit;
      const rAvg = (uRough + (v.rough || 0)) / 2;
      const rough = 1 + REACH.ROUGH * (rAvg < 0 ? 0 : rAvg > 1 ? 1 : rAvg);
      const rail = (uRail + (v.rail || 0)) / 2;
      const nd = best + len * rough / (1 + REACH.RAIL * rail);
      if (nd < distArr[vi]) distArr[vi] = nd;
    }
    const uPort = u.port || 0;
    if (uPort > 0) for (let pi = 0; pi < ports.length; pi++) {
      const vi = ports[pi];
      if (doneArr[vi]) continue;
      const v = provs[vi], lvl = uPort < v.port ? uPort : v.port;
      const nd = best + REACH.SEA + Math.hypot(ux - v.lx, uy - v.ly) / unit / (2 + 2 * lvl);
      if (nd < distArr[vi]) distArr[vi] = nd;
    }
  }
  const dist = new Map();
  for (let i = 0; i < n; i++) dist.set(provs[i].id, distArr[i]);
  return dist;
}
function reachAt(d) { return isFinite(d) ? clamp(1 - REACH.PER * Math.max(0, d - REACH.FREE), REACH.FLOOR, 1) : REACH.FLOOR; }

function updateReach(game, c) {
  const provs = (c._provs || game.world.provinces).filter(p => p.owner === c.id);
  if (!provs.length) return;
  const dist = reachPaths(game, c, provs);
  for (const p of provs) { const d = dist.get(p.id); p._conn = d; p._reach = reachAt(d); }
  // Control of the provinces (control.js) reads the connection with its other causes and sets the share collected.
  if (typeof updateControl === 'function') updateControl(game, c, provs);
}

// Each province's path cost as control reads it (control.js): from the capital, or in a federation from
// the state's own seat if that is nearer. The ministries weigh a line against this, worked out afresh.
function reachDists(game, c, provs) {
  const dist = reachPaths(game, c, provs);
  if (c.federal && typeof federalSeatPaths === 'function') {
    for (const [id, d] of federalSeatPaths(game, c, provs)) if (d < dist.get(id)) dist.set(id, d);
  }
  return dist;
}

// The taxes a year the next level here would bring in, by the reach it adds here and in the provinces
// whose best way to the capital (or the state's seat) runs through it (what is owed there, p._taxOwed,
// from the economy). With step = -1: the taxes a year that losing a level here would let slip from the
// state's reach. Both sides are worked out by the same paths: today's levels (base, from reachDists, may
// be passed in when many lines are weighed at once) against the levels with this one changed.
function lineTaxGain(game, c, p, kind, step, base, knownUnreached) {
  step = step || 1;
  if (!game || !c || p.owner !== c.id) return 0;
  // c._provs is refreshed once a month: a province lost since then is no longer ours to cross or tax.
  const provs = (c._provs || game.world.provinces).filter(x => x.owner === c.id);
  if (step > 0 && !knownUnreached && !provs.some(q => provReach(q) < 1)) return 0;
  base = base || reachDists(game, c, provs);
  const was = p[kind] || 0;
  p[kind] = Math.max(0, was + step);
  const dist = reachDists(game, c, provs);
  p[kind] = was;
  let g = 0;
  const at = typeof reachWithDist === 'function' ? (q, d) => reachWithDist(c, q, d) : (q, d) => reachAt(d);
  for (const q of provs) {
    if (!(q._taxOwed > 0)) continue;
    const dr = (at(q, dist.get(q.id)) - at(q, base.get(q.id))) * step;
    if (dr > 0) g += dr * q._taxOwed;
  }
  return yearlyOf(g);
}

// The share of taxes collected in a province (1 before the first month's reckoning).
function provReach(p) { return p && p._reach != null ? p._reach : 1; }

// The price wedge for distance (step 2). The national market sits at the capital: a province's farms, mines
// and works send their goods there by carrier over the same way the state's reach measures (p._conn), so far
// from it and off the railways they buy more carriage for the same goods (a real cost, paid to real carriers),
// and keep less of what the goods fetch. Within HAUL.FREE (about a province and a half of plain road, or
// much farther along a railway) carriage costs what it always did.
const HAUL = {
  FREE: 1.5,    // the way within which a works needs no more carriage than its recipe says
  PER: 0.3,     // each province of road beyond that adds this share to its carriage
  MAX: 3,       // never more than this (and this for a province cut off from the capital)
};
function haulAt(d) { return d == null ? 1 : isFinite(d) ? Math.min(HAUL.MAX, 1 + HAUL.PER * Math.max(0, d - HAUL.FREE)) : HAUL.MAX; }
// The carriage a province's works buy for each unit their recipes ask for (1 before the first month's reckoning).
function haulFactor(p) { return haulAt(p && p._conn); }

// The carriage a year the next level here would save (step > 0), or that losing one would cost (step < 0),
// over every province whose way to the capital it shortens: what their works carry a month at the recipe's
// rate (p._carry, from the economy's production) times the change in the wedge, at today's price of carriage.
function lineHaulGain(game, c, p, kind, step, base) {
  step = step || 1;
  if (!game || !c || p.owner !== c.id) return 0;
  const provs = (c._provs || game.world.provinces).filter(x => x.owner === c.id);
  if (!provs.some(q => q._carry > 0 && haulFactor(q) > 1) && step > 0) return 0;
  base = base || reachPaths(game, c, provs);
  const was = p[kind] || 0;
  p[kind] = Math.max(0, was + step);
  const dist = reachPaths(game, c, provs);
  p[kind] = was;
  const price = (c.econ.prices && c.econ.prices.transport) || (typeof GOODS !== 'undefined' && GOODS.transport ? GOODS.transport.base : 0);
  let g = 0;
  for (const q of provs) {
    if (!(q._carry > 0)) continue;
    const dh = (haulAt(base.get(q.id)) - haulAt(dist.get(q.id))) * step;
    if (dh > 0) g += dh * q._carry * price;
  }
  return yearlyOf(g);
}

// A nation's reach at a glance: the share of the taxes owed that it collects (weighted by population),
// and its least-reached province.
function reachOf(game, c) {
  let w = 0, r = 0, worst = null;
  for (const p of c._provs || game.world.provinces.filter(x => x.owner === c.id)) {
    const pr = provReach(p);
    w += p.pop || 0; r += pr * (p.pop || 0);
    if (!worst || pr < provReach(worst)) worst = p;
  }
  return { reach: w > 0 ? r / w : 1, worst };
}

// A nation's lines at a glance: railway and port levels, and the share of output in connected provinces.
function lineLevels(game, c) {
  let rail = 0, port = 0, out = 0, conn = 0;
  for (const p of c._provs || game.world.provinces.filter(x => x.owner === c.id)) {
    rail += p.rail || 0; port += p.port || 0;
    let v = 0;
    for (const b of p.buildings || []) v += Math.max(0, (b.va || 0) * b.level);
    out += v; if ((p.rail || 0) > 0) conn += v;
  }
  return { rail, port, connected: out > 0 ? conn / out : 0, building: (c.econ.lines || []).length };
}
