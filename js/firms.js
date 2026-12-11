'use strict';
// Tycoons and named firms (ROADMAP "Tycoons and named firms", step 1: firms as owners, and nothing else
// changes).
//
// The owning classes stay as they are: a building's private levels earn for the capitalist or landowner
// pops of its province, and their savings join the national investment pool. What this step adds is the
// big fish, by name. A firm holds some of a building's private levels (b.own = { firmId: levels }); the
// rest belong to the small owners. Each month a firm's accounts are summed from its holdings: its share
// of the owners' profit (b._op, recorded where economy.js pays gross[owner]), the jobs in its levels and
// what they make. Each firm has a tycoon, a character with traits, skills, politics and a goal of their
// own, who ages, dies and is succeeded by an heir or a board.
//
// The rule for this step: nothing outside the firms changes. Firms draw from their own random stream
// (seeded from the world seed plus "|firms"), give their tycoons their own ids, and only read the nations.
// The money still flows exactly as before: the profits shown on a firm's books are the share of the
// owners' profit its levels earned, and they still reach the capitalist pops of the province.
//
// What a firm wants from the state (its agenda) is worked out from what it owns, and shown in the
// Business window and when a law is weighed; it does not lobby yet (step 3).
//
// firm: { id, name, founded (month), seat (province id), sector ('Industry'|'Extraction'|'Agriculture'),
//         core (its main building type), color, ch (the tycoon), board (true when a board runs it),
//         profit, profitY (smoothed yearly rate), jobs, levels; not saved, counted each month: _out { good: units },
//         _share { good: 0..1 of the nation's output }, _byType { building type: levels },
//         hist: [{ m, text }] }; the tycoon's opinion of the leader is ch.opL
// game.biz: { next (firm id), nextChar (tycoon character id), rs (the stream's state) }

const FIRMS = {
  ID0: 1,
  CHAR_ID0: 2000000,          // tycoons' character ids start here, apart from everyone else's
  MAX: 6,                      // at most six firms in a nation
  MAX_LARGE: 4,                // ... and four in a world of more than LARGE_PROVS provinces
  LARGE_PROVS: 900,
  HIST: 6,                     // history lines kept per firm
  FOUND_CHANCE: 0.04,          // a quarter's chance that small owners' capital in an unclaimed line becomes a firm
  FOUND_MIN_LEVELS: 12,        // ... where the line has at least this many private levels
  VALUE_YEARS: 8,              // a tycoon's stake is valued at this many years of the firm's profit
};

// The words a firm's name takes from its main line of business.
const FIRM_WORDS = {
  steelMill: ['Steel', 'Iron & Steel', 'Steelworks'], toolWorks: ['Machine Works', 'Engineering', 'Tool Company'],
  refinery: ['Refining', 'Petroleum', 'Oil'], textileMill: ['Textiles', 'Mills', 'Spinning Company'],
  furnitureWorks: ['Furniture', 'Joinery', 'Cabinet Works'], applianceFactory: ['Manufacturing', 'Electrical', 'Appliances'],
  luxuryWorkshop: ['Fine Goods', 'Ateliers', '& Co.'], armsFactory: ['Arms', 'Ordnance', 'Armaments'],
  coalMine: ['Coal', 'Collieries', 'Coal & Coke'], ironMine: ['Mining', 'Ore Company', 'Iron Mines'], oilWell: ['Oil', 'Petroleum', 'Oilfields'],
  logging: ['Timber', 'Lumber', 'Forest Company'], fishery: ['Fisheries', 'Fishing Company', 'Trawlers'],
  farm: ['estates'], ranch: ['estates'], plantation: ['plantations'],
};
// What feeds each line, for a firm that reaches back into its chain (a steel firm owns iron and coal mines).
const FIRM_CHAIN = {
  steelMill: ['ironMine', 'coalMine'], toolWorks: ['steelMill', 'logging'], refinery: ['oilWell'], textileMill: ['plantation'],
  furnitureWorks: ['logging'], applianceFactory: ['steelMill'], luxuryWorkshop: ['plantation'], armsFactory: ['steelMill'],
};
const FIRM_COLORS = ['#b5651d', '#2e6f9e', '#7a3e9d', '#2f8f5b', '#c0392b', '#8e7d1f', '#1f7a7a', '#9c4f72', '#5a6b2b', '#a0522d', '#3d5a99', '#b0306a'];

// What a tycoon wants (their goal; agency.js keeps the court's goals, these are a tycoon's own).
const TYCOON_GOALS = {
  empire: { name: 'An empire', icon: '♜', desc: 'Wants to dominate their trade: to build, to buy rivals and to own the chain from mine to market.', court: 'prosperity' },
  fortune: { name: 'A fortune', icon: '¤', desc: 'Wants to get rich: dividends, a fortune kept safe, abroad if need be.', court: 'wealth' },
  cause: { name: 'A cause', icon: '✎', desc: 'Wants the country run their way, and will pay papers and parties that share their politics.', court: 'reform' },
  dynasty: { name: 'A dynasty', icon: '♔', desc: 'Wants to hand the firm on intact: cautious with money, grooming an heir.', court: 'order' },
};

// What firms want from the law, by what they own: the score of each option, -1..1, and how much the
// category weighs (scaled below by what is at stake for the firm). Shown, not yet lobbied for.
const FIRM_LAW_PREFS = {
  economy: { w: 1, opts: { laissezFaire: 1, interventionist: 0.2, agrarian: 0.1, corporatist: 0.3, stateCapitalism: -0.5, cooperative: -1, planned: -1 },
    why: 'Their ownership is at stake' },
  labor: { w: 0.7, opts: { none: 1, stateUnions: 0.1, unions: -1 }, why: 'Wages are a large part of their costs' },
  banking: { w: 0.3, opts: { unregulated: 0.8, regulated: 0, state: -0.8 }, why: 'They borrow to build' },
  monetary: { w: 0.2, opts: { gold: 0.5, centralBank: 0.5, state: -0.6 }, why: 'They want sound money' },
  migration: { w: 0.3, opts: { open: 0.8, limited: 0, closed: -0.5 }, why: 'They want hands for their works' },
};
// Landed estates see it differently: the agrarian law is theirs.
const ESTATE_LAW_PREFS = {
  economy: { w: 1, opts: { agrarian: 1, laissezFaire: 0.5, interventionist: 0, corporatist: 0.2, stateCapitalism: -0.4, cooperative: -1, planned: -1 },
    why: 'Their land is at stake' },
  labor: { w: 0.5, opts: { none: 1, stateUnions: 0.2, unions: -0.8 }, why: 'They hire day labor at harvest' },
  migration: { w: 0.2, opts: { open: 0.4, limited: 0.2, closed: 0 }, why: 'Seasonal hands' },
};

// ------------------------------------------------------------------ the stream and lookups

// The stream lives on the game as a hidden property (as houses.js keeps kin's), so copies of a game carry
// only its state, game.biz.rs, which is brought up to date after every month.
function firmRng(game) {
  if (!game._firmRng) {
    const r = makeRng(String(game.seed) + '|firms');
    if (game.biz && game.biz.rs != null) r.setState(game.biz.rs);
    Object.defineProperty(game, '_firmRng', { value: r, writable: true, configurable: true, enumerable: false });
  }
  return game._firmRng;
}

function firmsOf(c) { return (c && c.firms) || []; }
function firmById(game, id) {
  for (const c of game.countries) for (const f of firmsOf(c)) if (f.id === id) return f;
  return null;
}
function firmNation(game, f) { for (const c of game.countries) if (firmsOf(c).includes(f)) return c; return null; }
function tycoonById(c, id) { for (const f of firmsOf(c)) if (f.ch && f.ch.id === id) return f.ch; return null; }
function firmOfTycoon(c, ch) { return firmsOf(c).find(f => f.ch === ch) || null; }
function maxFirms(game) { return game.world.provinces.length > FIRMS.LARGE_PROVS ? FIRMS.MAX_LARGE : FIRMS.MAX; }
function provsOfNation(game, c) { return c._provs && c._provs.length ? c._provs : game.world.provinces.filter(p => p.owner === c.id); }
function privLevels(b) { return Math.max(0, b.level - (b.stateLvl || 0)); }
function heldLevels(b) { let n = 0; if (b.own) for (const k in b.own) n += b.own[k]; return n; }

function firmLog(game, c, f, text, news) {
  (f.hist = f.hist || []).push({ m: game.month, text });
  if (f.hist.length > FIRMS.HIST) f.hist.splice(0, f.hist.length - FIRMS.HIST);
  if (news) logNews(game, `${c.name}: ${text}`, 'econ', [c.id]);
}

// ------------------------------------------------------------------ tycoons

function pickTycoonGoal(rng, ch) {
  const has = t => (ch.traits || []).includes(t);
  const w = {
    empire: 1 + (has('ambitious') ? 3 : 0) + (has('cunning') ? 1 : 0) + (has('technocrat') ? 1 : 0) + Math.max(0, ch.ambition - 50) / 25,
    fortune: (has('honest') ? 0.2 : 1) + (has('corrupt') ? 3 : 0),
    cause: 0.6 + (has('reformer') ? 2 : 0) + (has('pious') ? 1.5 : 0) + (has('populist') ? 1 : 0) + (has('militarist') ? 1 : 0),
    dynasty: 0.8 + (has('cautious') ? 2 : 0) + (has('loyal') ? 1 : 0),
  };
  return rng.weighted(Object.keys(TYCOON_GOALS), k => w[k]);
}

// A tycoon is a character (characters.js), made on the firms' stream with an id of their own, so the
// rest of the world draws exactly the numbers it drew before.
function makeTycoon(game, c, o) {
  o = o || {};
  const B = game.biz, rng = firmRng(game), keepRng = game.rng, keepId = game.nextCharId;
  game.rng = rng;
  let ch;
  try {
    const base = o.estate ? { econ: 0.45, auth: 0.45 } : FACTION_IDEO.business;
    ch = makeCharacter(game, c, Object.assign({
      role: 'tycoon', faction: o.estate ? null : 'business', ageRange: [38, 68], traitCount: rng.int(1, 2),
      ideo: { econ: clamp(base.econ + rng.normal() * 0.3, -1, 1), auth: clamp(base.auth + rng.normal() * 0.35, -1, 1) },
    }, o.char || {}));
  } finally { game.rng = keepRng; game.nextCharId = keepId; }
  ch.id = B.nextChar++;
  // Kept small in saves: a tycoon holds no post or party, and is not courted like a minister (yet).
  for (const k of ['party', 'post', 'popularity', 'favor', 'goalSat', 'frust', 'goalSince']) delete ch[k];
  for (const k of ['loyalty', 'ambition', 'health']) ch[k] = Math.round(ch[k]);
  ch.ideo = { econ: +ch.ideo.econ.toFixed(2), auth: +ch.ideo.auth.toFixed(2) };
  ch.bizGoal = pickTycoonGoal(rng, ch);
  ch.goal = TYCOON_GOALS[ch.bizGoal].court;
  if (o.board) { ch.board = true; ch.bizGoal = 'dynasty'; ch.goal = 'order'; }
  return ch;
}

function tycoonTitle(c, ch) {
  const f = firmOfTycoon(c, ch);
  if (!f) return 'Tycoon';
  if (ch.board) return `Chairman of ${f.name}`;
  return f.sector === 'Agriculture' ? `Master of ${f.name}` : `Owner of ${f.name}`;
}

// ------------------------------------------------------------------ founding

function firmName(rng, c, game, ch, type, seat, taken) {
  const words = FIRM_WORDS[type] || ['Company'];
  const S = ch.last, place = game.world.provinces[seat].name;
  for (let tries = 0; tries < 6; tries++) {
    let n;
    if (BUILDINGS[type].kind === 'Agriculture') n = rng.chance(0.6) ? `the ${S} ${words[0]}` : `the ${place} ${words[0]}`;
    else {
      const W = rng.pick(words), r = W[0] === '&' ? 0 : rng();
      n = r < 0.45 ? `${S} ${W}` : r < 0.6 ? `${S} & Sons` : r < 0.72 ? `${S} Brothers ${W}` : r < 0.86 ? `the ${place} ${/Company$/.test(W) ? W : W + ' Company'}` : `${S}-${makeSurname(rng)} ${W}`;
    }
    if (!taken.has(n)) return n;
  }
  return `${S} ${words[0]} ${rng.int(2, 9)}`;
}

// A colour no other firm of the nation wears, if one is left.
function firmColorFor(c, rng) {
  const used = new Set(firmsOf(c).map(f => f.color)), free = FIRM_COLORS.filter(x => !used.has(x));
  return rng.pick(free.length ? free : FIRM_COLORS);
}

// The private levels of one line of business across a nation, by province, largest first.
function lineHoldings(game, c, type) {
  const out = [];
  for (const p of provsOfNation(game, c)) for (const b of p.buildings) if (b.t === type) {
    const free = privLevels(b) - heldLevels(b);
    if (free > 0) out.push({ p, b, free });
  }
  return out.sort((a, b) => b.free - a.free);
}

// Found a firm around one line of business: it takes a share of the small owners' levels in the
// provinces where the line clusters, and a little of the line that feeds it in its seat.
function foundFirm(game, c, type, opts) {
  opts = opts || {};
  const rng = firmRng(game), B = game.biz;
  const lines = lineHoldings(game, c, type);
  const total = lines.reduce((s, x) => s + x.free, 0);
  if (total < 1) return null;
  const share = opts.share != null ? opts.share : rng.range(0.55, 0.85);
  const seat = lines[0].p;
  const estate = BUILDINGS[type].kind === 'Agriculture';
  const ch = makeTycoon(game, c, { estate });
  const taken = new Set(firmsOf(c).map(f => f.name));
  const f = {
    id: B.next++, name: firmName(rng, c, game, ch, type, seat.id, taken), founded: game.month, seat: seat.id,
    sector: BUILDINGS[type].kind, core: type, color: firmColorFor(c, rng), ch,
    profit: 0, profitY: 0, jobs: 0, levels: 0, hist: [],
  };
  // Where the line clusters: the largest holdings first, until most of the line is covered.
  let covered = 0, took = 0;
  for (const x of lines) {
    if (covered >= total * 0.85 || took >= 8) break;
    const n = Math.round(x.free * share * rng.range(0.8, 1.2));
    if (n >= 1) { const k = Math.min(n, x.free); (x.b.own = x.b.own || {})[f.id] = k; took++; }
    covered += x.free;
  }
  if (!took) { const x = lines[0]; (x.b.own = x.b.own || {})[f.id] = Math.min(x.free, Math.max(1, Math.round(x.free * share))); }
  // Up the chain, in the seat or nearby: a part of what feeds it.
  for (const up of FIRM_CHAIN[type] || []) {
    if (!rng.chance(0.55)) continue;
    const ul = lineHoldings(game, c, up).filter(x => x.p === seat || (seat.neighbors || []).includes(x.p.id));
    const x = ul[0] || lineHoldings(game, c, up)[0];
    if (!x) continue;
    const n = Math.min(x.free, Math.round(x.free * rng.range(0.2, 0.45)));
    if (n >= 1) x.b.own = Object.assign(x.b.own || {}, { [f.id]: ((x.b.own || {})[f.id] || 0) + n });
  }
  (c.firms = c.firms || []).push(f);
  if (!opts.start) firmLog(game, c, f, `${ch.name} founds ${f.name} in ${seat.name}.`, true);
  return f;
}

// The lines of business a nation's private owners hold, largest first, by kind.
function nationLines(game, c) {
  const L = {};
  for (const p of provsOfNation(game, c)) for (const b of p.buildings) {
    const n = privLevels(b) - heldLevels(b);
    if (n > 0) L[b.t] = (L[b.t] || 0) + n;
  }
  return L;
}

// At the start, the private levels of each sector are grouped into firms around the provinces where
// they cluster. Three to five industrial firms in an industrial nation, one or two in a small one, and
// one landed estate (two under the agrarian law).
function seedFirms(game, c) {
  c.firms = [];
  if (!privateOwnersAllowed(c)) return;
  const rng = firmRng(game), L = nationLines(game, c);
  let ind = 0, agri = 0;
  for (const t in L) { if (BUILDINGS[t].kind === 'Agriculture') agri += L[t]; else ind += L[t]; }
  const cap = maxFirms(game);
  const nEst = agri >= 20 ? (c.laws && c.laws.economy === 'agrarian' ? 2 : 1) : 0;
  let nInd = ind < 5 ? 0 : ind < 60 ? 1 : clamp(2 + Math.floor(ind / 350) + (rng.chance(0.4) ? 1 : 0), 2, 5);
  nInd = Math.min(nInd, cap - nEst);
  const used = new Set();
  for (let i = 0; i < nInd; i++) {
    const cand = Object.keys(L).filter(t => BUILDINGS[t].kind !== 'Agriculture' && !used.has(t) && L[t] >= 3);
    if (!cand.length) break;
    const t = rng.weighted(cand, k => L[k] * (BUILDINGS[k].kind === 'Industry' ? 1.4 : 1));
    used.add(t);
    foundFirm(game, c, t, { start: true });
  }
  for (let i = 0; i < nEst; i++) {
    const cand = Object.keys(L).filter(t => BUILDINGS[t].kind === 'Agriculture' && !used.has(t) && L[t] >= 5);
    if (!cand.length) break;
    const t = rng.weighted(cand, k => L[k]);
    used.add(t);
    foundFirm(game, c, t, { start: true, share: rng.range(0.3, 0.5) });
  }
}

function ensureFirms(game) {
  if (!game.biz) {
    game.biz = { next: FIRMS.ID0, nextChar: FIRMS.CHAR_ID0, rs: null };
    for (const c of game.countries) if (c.alive) seedFirms(game, c);
    for (const c of game.countries) if (c.alive) firmAccounts(game, c);
    game.biz.rs = firmRng(game).getState();
  }
  return game.biz;
}

// ------------------------------------------------------------------ holdings and accounts

// Jobs per level of each kind of building.
const FIRM_JOBS = {};
for (const t of BUILDING_KEYS) FIRM_JOBS[t] = Object.values(BUILDINGS[t].jobs).reduce((a, x) => a + x, 0);

// Holdings follow the buildings: levels closed, nationalized or lost to conquest leave the firm that held
// them (the smallest holding gives way first), and a firm of another nation loses what it held here.
function tidyBuilding(b, byId, lost) {
  for (const k in b.own) if (!byId[k]) { lost[k] = (lost[k] || 0) + b.own[k]; delete b.own[k]; }
  let over = heldLevels(b) - privLevels(b);
  while (over > 0) {
    let small = null;
    for (const k in b.own) if (small == null || b.own[k] < b.own[small]) small = k;
    if (small == null) break;
    const cut = Math.min(over, b.own[small]);
    b.own[small] -= cut; over -= cut;
    if (b.own[small] <= 0) delete b.own[small];
  }
  for (const k in b.own) if (!(b.own[k] > 0)) delete b.own[k];
  for (const k in b.own) return;
  delete b.own;
}

// A firm's books for the month, summed from its holdings in one pass over the nation's buildings.
function firmAccounts(game, c, keepProfit) {
  const F = firmsOf(c);
  const kept = keepProfit ? F.map(f => [f.profit, f.profitY]) : null;
  const byId = {}, lost = {};
  for (const f of F) { byId[f.id] = f; f.profit = 0; f.jobs = 0; f.levels = 0; f._out = {}; f._byType = {}; }
  for (const p of provsOfNation(game, c)) for (const b of p.buildings) {
    if (!b.own) continue;
    const outQ = b.outQ;
    // Only a building whose holdings no longer fit (closures, conquest) needs tidying.
    let held = 0, stray = false;
    for (const k in b.own) { held += b.own[k]; if (!byId[k]) stray = true; }
    if (stray || held > b.level - (b.stateLvl || 0)) { tidyBuilding(b, byId, lost); if (!b.own) continue; }
    const priv = privLevels(b), jobs = FIRM_JOBS[b.t] * b.active * (b.staff == null ? 1 : b.staff), op = b._op || 0;
    for (const k in b.own) {
      const f = byId[k], lv = b.own[k];
      f.levels += lv;
      f._byType[b.t] = (f._byType[b.t] || 0) + lv;
      if (priv > 0) f.profit += op * lv / priv;
      f.jobs += jobs * lv;
      if (outQ) for (const g in outQ) f._out[g] = (f._out[g] || 0) + outQ[g] * lv / Math.max(1, b.level);
    }
  }
  for (const k in lost) {
    const f = firmById(game, +k), o = f && firmNation(game, f);
    if (f && o) firmLog(game, o, f, `${f.name} loses ${lost[k]} level${lost[k] > 1 ? 's' : ''} of its works in land ${c.name} now holds.`, o.id === game.player);
  }
  if (kept) F.forEach((f, i) => { f.profit = kept[i][0]; f.profitY = kept[i][1]; });
  const k = smooth(0.15);
  c._firmShareM = null;
  for (const f of F) {
    if (kept) continue;
    const y = yearlyOf(f.profit);
    f.profitY = Math.round(f.profitY == null || game.month === f.founded ? y : f.profitY + (y - f.profitY) * k);
    f.profit = Math.round(f.profit); f.jobs = Math.round(f.jobs);
  }
}

// Each firm's share of what the nation makes of each good (f._share), counted when the interface or an
// agenda asks, once a month: it needs every building's output, which the monthly books do not.
function firmShares(game, c) {
  if (c._firmShareM === game.month) return;
  const nOut = {};
  for (const p of provsOfNation(game, c)) for (const b of p.buildings) if (b.outQ) for (const g in b.outQ) nOut[g] = (nOut[g] || 0) + b.outQ[g];
  for (const f of firmsOf(c)) { f._share = {}; for (const g in f._out || {}) if (nOut[g] > 0) f._share[g] = f._out[g] / nOut[g]; }
  c._firmShareM = game.month;
}

// ------------------------------------------------------------------ agenda and opinion

function firmLawPrefs(f) { return f.sector === 'Agriculture' ? ESTATE_LAW_PREFS : FIRM_LAW_PREFS; }

// How much a law category matters to this firm, 0..1: ownership always; labor laws by how much of its
// work is wage labor; migration by how many laborers it hires.
function firmStake(f, cat) {
  const P = firmLawPrefs(f)[cat];
  if (!P) return 0;
  if (cat === 'labor' || cat === 'migration') {
    let wageJobs = 0, all = 0;
    for (const t in f._byType || {}) { const J = BUILDINGS[t].jobs; for (const j in J) { all += J[j] * f._byType[t]; if (j === 'workers' || j === 'laborers') wageJobs += J[j] * f._byType[t]; } }
    return P.w * (all > 0 ? wageJobs / all : 0.8);
  }
  return P.w;
}

// The firm's view of changing a law from today's option to another: >0 for, <0 against, scaled by stake.
function firmLawView(c, f, cat, opt) {
  const P = firmLawPrefs(f)[cat];
  if (!P || !c.laws || !(opt in P.opts)) return 0;
  const cur = c.laws[cat];
  return ((P.opts[opt] || 0) - (P.opts[cur] || 0)) * firmStake(f, cat);
}

// What a firm wants from the state, worked out from its holdings: the law option it would most like in
// each category it cares about (if not today's), protection for the goods it makes where imports compete,
// free trade where it sells abroad, and lower taxes. Each item has a weight (what is at stake).
function firmAgenda(game, c, f) {
  firmShares(game, c);
  const out = [];
  const prefs = firmLawPrefs(f);
  for (const cat in prefs) {
    if (!c.laws || !LAW_CATS[cat]) continue;
    const opts = prefs[cat].opts;
    let best = null;
    for (const o in opts) if (LAW_CATS[cat].opts[o] && (best == null || opts[o] > opts[best])) best = o;
    const stake = firmStake(f, cat);
    if (!best || stake < 0.1) continue;
    const met = c.laws[cat] === best;
    out.push({ kind: 'law', cat, opt: best, w: stake, met, worst: (opts[c.laws[cat]] || 0) <= -0.5, text: `${LAW_CATS[cat].opts[best].name}`, why: prefs[cat].why });
  }
  const E = c.econ;
  if (E && E.D) for (const g in f._out) {
    const sh = f._share[g] || 0;
    if (sh < 0.05) continue;
    const D = E.D[g] || 0, im = (E.imports && E.imports[g]) || 0, ex = (E.exports && E.exports[g]) || 0;
    if (D > 0 && im / D > 0.1) out.push({ kind: 'tariff', good: g, w: 0.3 + sh, met: (c.policy.tariff || 0) >= 0.2, text: `Protection for ${GOODS[g].name.toLowerCase()}`, why: `Imports supply ${pct0(im / D)} of the home market` });
    else if (ex > 0 && ex > (E.S[g] || 0) * 0.15) out.push({ kind: 'freeTrade', good: g, w: 0.2 + sh, met: (c.policy.tariff || 0) <= 0.1, text: `Free trade for ${GOODS[g].name.toLowerCase()}`, why: `It sells ${pct0(ex / Math.max(1e-9, E.S[g]))} of its output abroad` });
  }
  if (c.policy && c.policy.tax != null) out.push({ kind: 'tax', w: 0.4, met: c.policy.tax <= 0.2, text: 'Lower taxes', why: 'Taxes come out of its profits' });
  return out.sort((a, b) => b.w - a.w);
}

// What the tycoon thinks of the leader: how the laws they care about stand, how close the government's
// politics are to theirs, and their memories of how they were treated (agency.js memories).
function tycoonOpinionTarget(game, c, f) {
  const ch = f.ch;
  let law = 0, w = 0;
  const prefs = firmLawPrefs(f);
  for (const cat in prefs) if (c.laws && c.laws[cat] != null) { const st = firmStake(f, cat); law += (prefs[cat].opts[c.laws[cat]] || 0) * st; w += st; }
  const lawPart = w > 0 ? law / w * 30 : 0;
  const gov = rulingPartyObj(c) || GOVS[c.gov];
  const ideoPart = (0.6 - ideoDist(ch.ideo, gov)) * 18 * (ch.bizGoal === 'cause' ? 1.6 : 1);
  // Memories of how the leader treated them, and clashing traits (agency.js).
  const memPart = typeof opinionOf === 'function' ? opinionOf(game, c, ch, c.leader) : 0;
  return clamp(lawPart + ideoPart + memPart, -100, 100);
}

function firmOpinionParts(game, c, f) {
  const ch = f.ch, parts = [], prefs = firmLawPrefs(f);
  let law = 0, w = 0;
  for (const cat in prefs) if (c.laws && c.laws[cat] != null) { const st = firmStake(f, cat); law += (prefs[cat].opts[c.laws[cat]] || 0) * st; w += st; }
  if (w > 0) parts.push(['How the laws treat their business', law / w * 30]);
  const gov = rulingPartyObj(c) || GOVS[c.gov];
  parts.push(['The government\'s politics against theirs', (0.6 - ideoDist(ch.ideo, gov)) * 18 * (ch.bizGoal === 'cause' ? 1.6 : 1)]);
  if (typeof opinionParts === 'function') for (const x of opinionParts(game, c, ch, c.leader)) parts.push(x);
  return parts;
}

// ------------------------------------------------------------------ the month

function tycoonDies(game, c, f) {
  const old = f.ch, rng = firmRng(game);
  const heir = !old.board && rng.chance(0.65);
  const nu = heir
    ? makeTycoon(game, c, { char: { surname: old.last, ageRange: [24, 46] } })
    : makeTycoon(game, c, { board: true, char: { traits: ['cautious'], ageRange: [48, 64] } });
  f.ch = nu;
  f.board = !heir;
  firmLog(game, c, f, heir
    ? `${old.name} of ${f.name} dies at ${old.age}. ${nu.female ? 'Her' : 'His'} heir ${nu.name} takes over the firm.`
    : `${old.name} of ${f.name} dies at ${old.age}. With no heir fit to run it, a board takes the firm, chaired by ${nu.name}.`, true);
  if (c.id === game.player) toastPlayer(game, `${old.name}, ${old.board ? 'chairman' : 'owner'} of ${f.name}, has died. ${heir ? nu.name + ' inherits the firm.' : 'A board now runs it.'}`, 'info');
}

// Small owners' capital in a line no firm holds can become a firm of its own (quarterly).
function maybeFoundFirm(game, c) {
  const rng = firmRng(game);
  if (firmsOf(c).length >= maxFirms(game) || !privateOwnersAllowed(c) || !rng.chance(FIRMS.FOUND_CHANCE)) return;
  const L = nationLines(game, c), heldTypes = new Set();
  for (const f of firmsOf(c)) for (const t in f._byType || {}) heldTypes.add(t);
  const cand = Object.keys(L).filter(t => !heldTypes.has(t) && L[t] >= FIRMS.FOUND_MIN_LEVELS);
  if (!cand.length) return;
  const t = rng.weighted(cand, k => L[k]);
  foundFirm(game, c, t, { share: rng.range(0.25, 0.5) });
}

function tickFirms(game) {
  const B = ensureFirms(game), rng = firmRng(game);
  const yearly = game.month % RHYTHM.YEAR === 0, quarter = game.month % 3 === 0;
  for (const c of game.countries) {
    if (!c.alive) { if (c.firms && c.firms.length) c.firms = []; continue; }
    if (!c.firms) c.firms = [];
    firmAccounts(game, c);
    // A firm with nothing left is wound up.
    c.firms = c.firms.filter(f => {
      if (f.levels > 0 || game.month - f.founded < 2) return true;
      logNews(game, `${c.name}: ${f.name} is wound up: it owns nothing any more.`, 'econ', [c.id]);
      return false;
    });
    for (const f of c.firms) {
      const ch = f.ch;
      if (yearly) { ch.age++; if (ch.age > 60) ch.health = Math.max(0, ch.health - rng.range(0, 3)); }
      if (rng.chance(deathChance(ch)) || ch.age > 88) tycoonDies(game, c, f);
      if (quarter) {
        const t = tycoonOpinionTarget(game, c, f);
        // The first reading after a tycoon appears is taken whole (makeCharacter starts everyone at 0).
        f.ch.opL = Math.round((f.ch._opSet ? f.ch.opL + (t - f.ch.opL) * 0.3 : t) * 10) / 10;
        f.ch._opSet = true;
      }
    }
    if (quarter) maybeFoundFirm(game, c);
  }
  B.rs = rng.getState();
}

// After loading a save: the books' transient parts (what each firm makes, its lines) are counted again.
function refreshFirms(game) {
  if (!game.biz) return;
  for (const c of game.countries) if (c.alive && c.firms) firmAccounts(game, c, true);
}

// ------------------------------------------------------------------ for the interface (read-only)

// A tycoon's fortune: their stake valued at some years of the firm's profit.
function firmValue(f) { return Math.max(0, f.profitY || 0) * FIRMS.VALUE_YEARS; }

// The share of the nation's private industry and extraction the firms hold, and the estates' share of farmland.
function firmConcentration(game, c) {
  let priv = 0, held = 0, aPriv = 0, aHeld = 0;
  for (const p of provsOfNation(game, c)) for (const b of p.buildings) {
    const pl = privLevels(b), h = Math.min(pl, heldLevels(b));
    if (BUILDINGS[b.t].kind === 'Agriculture') { aPriv += pl; aHeld += h; } else { priv += pl; held += h; }
  }
  return { industry: priv > 0 ? held / priv : 0, land: aPriv > 0 ? aHeld / aPriv : 0, priv, held };
}

// Firms for and against changing a law to `opt`, with how strongly (for the politics screen).
function firmsOnLaw(c, cat, opt) {
  const out = [];
  for (const f of firmsOf(c)) {
    const v = firmLawView(c, f, cat, opt);
    if (Math.abs(v) >= 0.1) out.push({ f, v });
  }
  return out.sort((a, b) => Math.abs(b.v) * (b.f.profitY || 0) - Math.abs(a.v) * (a.f.profitY || 0));
}

function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }

// The Ownership map mode: each province coloured by the firm that holds most of its private levels,
// paler where small owners hold the rest; slate where the state owns most.
function ownershipColor(p, game) {
  if (!p.buildings || !p.buildings.length) return [214, 206, 186];
  const c = game.countries[p.owner];
  if (!c || !c.alive) return [200, 196, 186];
  let total = 0, state = 0, priv = 0;
  const by = {};
  const planned = !ownersAllowed(c);
  for (const b of p.buildings) {
    total += b.level;
    const st = planned ? b.level : Math.min(b.level, b.stateLvl || 0);
    state += st; priv += b.level - st;
    if (b.own && !planned) for (const k in b.own) by[k] = (by[k] || 0) + b.own[k];
  }
  if (total <= 0) return [214, 206, 186];
  if (state / total > 0.5) return [96, 108, 128];
  let best = null;
  for (const k in by) if (best == null || by[k] > by[best]) best = k;
  const small = [196, 184, 160];
  if (best == null) return small;
  const f = firmsOf(c).find(x => x.id === +best);
  if (!f) return small;
  const fc = hexRgb(f.color), t = clamp(0.35 + by[best] / Math.max(1, priv) * 1.3, 0, 1);
  return [0, 1, 2].map(i => small[i] + (fc[i] - small[i]) * t);
}
