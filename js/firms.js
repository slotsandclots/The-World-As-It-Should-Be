'use strict';
// Tycoons and named firms (ROADMAP "Tycoons and named firms", steps 1 and 2: firms as owners; firms invest,
// borrow, buy and fail).
//
// The owning classes stay as they are: a building's private levels earn for the capitalist or landowner
// pops of its province, and their savings join the national investment pool. What this adds is the big
// fish, by name. A firm holds some of a building's private levels (b.own = { firmId: levels }); the rest
// belong to the small owners. Each month a firm's accounts are summed from its holdings: its share of the
// owners' profit (b._op, recorded where economy.js pays gross[owner]), the jobs in its levels and what
// they make. Each firm has a tycoon, a character with traits, skills, politics and a goal of their own,
// who ages, dies and is succeeded by an heir or a board.
//
// Step 2 gives firms money of their own (see "money" below): retained earnings kept out of the owners'
// savings, bank loans from the same savings, levels built and bought, rivals swallowed, bankruptcy. Every
// unit comes from someone and goes to someone. Firms decide on their own, by their accounts and their
// owner's appetite (the owner's decision: tycoons act on their own and may act against the player).
//
// Firms draw from their own random stream (seeded from the world seed plus "|firms") and give their
// tycoons their own ids. What a firm wants from the state (its agenda) is worked out from what it owns,
// and shown in the Business window and when a law is weighed; it does not lobby yet (step 3).
//
// Step 5 (see "trusts" below): a firm that sells most of a good at home can form a trust, leave part of its
// works idle and sell what it still makes dearer, through the market itself; the competition law (laws.js)
// decides whether it may, and the government can sue to break it up (tycoonpower.js).
//
// firm: { id, name, founded (month), seat (province id), sector ('Industry'|'Extraction'|'Agriculture'),
//         core (its main building type), color, ch (the tycoon), board (true when a board runs it),
//         profit, profitY (smoothed yearly rate), jobs, levels, cash, debt, distress (quarters), built, boughtLv,
//         merged; not saved, counted each month: _out { good: units },
//         _share { good: 0..1 of the nation's output }, _byType { building type: levels },
//         trust { building type: { g (the good), since, hold (share of its works there left idle), want, sh
//         (its share of the good sold at home), lift (what that adds to the price), syn (a syndicate by law),
//         full (ordered to full output until) } }, suit { at, since, fees } (tycoonpower.js);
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
  luxuryWorkshop: ['Fine Goods', 'Ateliers', '& Co.'], armsFactory: ['Arms', 'Small Arms', 'Armaments'],
  munitionsWorks: ['Munitions', 'Cartridge Company', 'Powder & Shell'], gunFoundry: ['Ordnance', 'Gun Foundry', 'Cannon Works'],
  coalMine: ['Coal', 'Collieries', 'Coal & Coke'], ironMine: ['Mining', 'Ore Company', 'Iron Mines'], oilWell: ['Oil', 'Petroleum', 'Oilfields'],
  logging: ['Timber', 'Lumber', 'Forest Company'], fishery: ['Fisheries', 'Fishing Company', 'Trawlers'],
  farm: ['estates'], ranch: ['estates'], plantation: ['plantations'],
};
// What feeds each line, for a firm that reaches back into its chain (a steel firm owns iron and coal mines).
const FIRM_CHAIN = {
  steelMill: ['ironMine', 'coalMine'], toolWorks: ['steelMill', 'logging'], refinery: ['oilWell'], textileMill: ['plantation'],
  furnitureWorks: ['logging'], applianceFactory: ['steelMill'], luxuryWorkshop: ['plantation'], armsFactory: ['steelMill'],
  munitionsWorks: ['explosivesWorks'], gunFoundry: ['steelMill', 'coalMine'],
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
  hours: { w: 0.6, opts: { unlimited: 1, ten: 0.2, eight: -1 }, why: 'A shorter day needs more hands for the same output' },
  childLabor: { w: 0.3, opts: { allowed: 0.8, restricted: 0, banned: -0.6 }, why: 'Children are their cheapest hands' },
  banking: { w: 0.3, opts: { unregulated: 0.8, regulated: 0, state: -0.8 }, why: 'They borrow to build' },
  monetary: { w: 0.2, opts: { gold: 0.5, centralBank: 0.5, state: -0.6 }, why: 'They want sound money' },
  migration: { w: 0.3, opts: { open: 0.8, limited: 0, closed: -0.5 }, why: 'They want hands for their works' },
};
// Landed estates see it differently: the agrarian law is theirs.
const ESTATE_LAW_PREFS = {
  economy: { w: 1, opts: { agrarian: 1, laissezFaire: 0.5, interventionist: 0, corporatist: 0.2, stateCapitalism: -0.4, cooperative: -1, planned: -1 },
    why: 'Their land is at stake' },
  labor: { w: 0.5, opts: { none: 1, stateUnions: 0.2, unions: -0.8 }, why: 'They hire day labor at harvest' },
  hours: { w: 0.4, opts: { unlimited: 1, ten: 0.2, eight: -0.8 }, why: 'The harvest does not keep hours' },
  childLabor: { w: 0.3, opts: { allowed: 0.8, restricted: 0, banned: -0.6 }, why: 'Children work their fields' },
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
    profit: 0, profitY: 0, jobs: 0, levels: 0, hist: [], cash: 0, debt: 0, distress: 0, // its books open empty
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
  const kept = keepProfit ? F.map(f => [f.profit, f.profitY, f.jobs, f.levels]) : null, loading = keepProfit === 'load';
  const byId = {}, lost = {};
  let trusts = false, ownG = 0;
  for (const f of F) { byId[f.id] = f; f.profit = 0; f.jobs = 0; f.levels = 0; f._out = {}; f._byType = {}; f._idle = null; if (f.trust) trusts = true; }
  for (const p of provsOfNation(game, c)) for (const b of p.buildings) {
    if (!b.own) continue;
    const outQ = b.outQ;
    // Only a building whose holdings no longer fit (closures, conquest) needs tidying.
    let held = 0, stray = false;
    for (const k in b.own) { held += b.own[k]; if (!byId[k]) stray = true; }
    // A game just loaded (keepProfit 'load') only counts its books again: the holdings are tidied, and the loss
    // told, at the month's own accounts, as in the game played through.
    if (!loading && (stray || held > b.level - (b.stateLvl || 0))) { tidyBuilding(b, byId, lost); if (!b.own) continue; }
    const priv = privLevels(b), jobs = (typeof jobsOf === 'function' ? levelHeads(jobsOf(b), hoursHands(c)) : FIRM_JOBS[b.t]) * b.active * (b.staff == null ? 1 : b.staff), op = b._op || 0;
    // Levels a trust leaves idle earn nothing, employ no one and make nothing (step 5): the building's profit,
    // jobs and output belong to the levels that run.
    const idle = trusts ? heldLevelsOf(c, b) : 0;
    const run = Math.max(1e-9, b.level - idle), privRun = Math.max(1e-9, priv - idle);
    for (const k in b.own) {
      const f = byId[k], lv = b.own[k];
      if (!f) continue;
      f.levels += lv;
      f._byType[b.t] = (f._byType[b.t] || 0) + lv;
      if (!(idle > 0)) {
        if (priv > 0) f.profit += op * lv / priv;
        f.jobs += jobs * lv;
        if (outQ) for (const g in outQ) f._out[g] = (f._out[g] || 0) + outQ[g] * lv / Math.max(1, b.level);
        continue;
      }
      const w = lv * (1 - holdOnOwner(c, b, +k));
      if (priv > 0) f.profit += op * w / privRun;
      f.jobs += jobs * b.level * w / run;
      if (outQ) for (const g in outQ) {
        f._out[g] = (f._out[g] || 0) + outQ[g] * w / run;
        (f._idle || (f._idle = {}))[g] = (f._idle[g] || 0) + outQ[g] * (lv - w) / run;
      }
    }
  }
  for (const k in lost) {
    const f = firmById(game, +k), o = f && firmNation(game, f);
    if (f && o) firmLog(game, o, f, `${f.name} loses ${lost[k]} level${lost[k] > 1 ? 's' : ''} of its works in land ${c.name} now holds.`, o.id === game.player);
  }
  if (kept) F.forEach((f, i) => { f.profit = kept[i][0]; f.profitY = kept[i][1]; if (kept[i][2] != null) f.jobs = kept[i][2]; if (loading && kept[i][3] != null) f.levels = kept[i][3]; });
  // What the nation's private owners earn (a year, smoothed as each firm's profit is), for each firm's share
  // of its business loans (step 6); kept on the nation, since it is a running average.
  if (!kept) {
    for (const p of provsOfNation(game, c)) if (p.gross) ownG += (p.gross.capitalists || 0) + (p.gross.landowners || 0);
    const y = yearlyOf(ownG);
    c.econ.ownersY = Math.round(c.econ.ownersY == null ? y : c.econ.ownersY + (y - c.econ.ownersY) * smooth(0.15));
    for (const f of F) { f.dueM = Math.round(f.dueAcc || 0); f.dueAcc = 0; }
  }
  const k = smooth(0.15);
  c._firmShareM = null;
  trustPrefs(c);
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

function firmLawPrefs(f) {
  const P = f._prefs || (f.sector === 'Agriculture' ? ESTATE_LAW_PREFS : FIRM_LAW_PREFS);
  // --- Chartered companies (colonize.js, ROADMAP 14f step 4): a company that runs a colony wants the citizenship
  // law that lets it bind or force the colonized to work for it.
  if (!(f.charter && f.charter.length)) return P;
  if (P === ESTATE_LAW_PREFS) return CHARTER_ESTATE_PREFS;
  if (P === FIRM_LAW_PREFS) return CHARTER_FIRM_PREFS;
  return Object.assign({}, P, { citizenship: CHARTER_LAW_PREF });
}
const CHARTER_LAW_PREF = { w: 0.8, opts: { persecution: 1, restricted: 0.6, equal: -1 }, why: 'Its colony\'s labour depends on it' };
const CHARTER_FIRM_PREFS = Object.assign({}, FIRM_LAW_PREFS, { citizenship: CHARTER_LAW_PREF });
const CHARTER_ESTATE_PREFS = Object.assign({}, ESTATE_LAW_PREFS, { citizenship: CHARTER_LAW_PREF });
// --- end chartered companies

// How much a law category matters to this firm, 0..1: ownership always; labor laws by how much of its
// work is wage labor; migration by how many laborers it hires.
function firmStake(f, cat) {
  const P = firmLawPrefs(f)[cat];
  if (!P) return 0;
  if (cat === 'labor' || cat === 'migration' || cat === 'hours' || cat === 'childLabor') {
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

// ------------------------------------------------------------------ money (step 2): cash, loans, building, buying, failing

// Every unit a firm holds or spends comes from somewhere and goes to someone. Its cash is retained
// earnings: part of its profit that its owners leave in the firm instead of adding it to the nation's
// private savings (E.investPool), so it is taken from there. Its loans come from the same savings
// (the banks lend what savers deposit) and its interest and repayments go back to them. What it pays
// small owners for their levels, or a rival's owner for the rival, goes to the sellers' savings too.
// Each firm decides on its own clock, by its accounts and its owner's traits and goal (Autonomy).
const FIRM_MONEY = {
  RETAIN: { empire: 0.5, fortune: 0.15, cause: 0.3, dynasty: 0.35 }, // share of profit kept in the firm
  POOL_TAKE: 0.5,       // at most this share of the month's private savings, all firms together
  CASH_YEARS: 2,        // cash beyond this many years of profit is paid out (to the owners' savings)
  PAYOUT: 0.2,          // ... this share of the excess a month
  DEBT_YEARS: 2.5,      // banks lend up to this many years of profit
  PREMIUM: 0.02,        // a firm's loans cost the nation's rate plus this
  REPAY: 0.015,         // share of a firm's debt repaid each month, when it has the cash
  HURDLE: 0.08,         // the owners' yearly return (after the going wage) a firm wants on a new level, as the national pool's, times its appetite
  CONC_CAP: 0.45,       // no firm buys or builds past this share of the nation's private industry and mining
  BUY_YEARS: 8,         // a small owner's level is bought for this many years of its owners' profit ...
  BUY_FLOOR: 0.5,       // ... but not less than this share of what it would cost to build
  BUY_PER_Q: 2,         // levels bought from small owners a quarter, at most
  FAIL_Q: 4,            // quarters in distress before a firm fails
};

// How hungry a firm is: its owner's goal and traits (0.5 timid .. 1.7 voracious).
function firmAppetite(f) {
  const ch = f.ch, has = t => (ch.traits || []).includes(t);
  let a = 1 + (ch.bizGoal === 'empire' ? 0.4 : 0) - (ch.bizGoal === 'dynasty' ? 0.2 : 0) - (ch.bizGoal === 'fortune' ? 0.1 : 0)
    + (has('ambitious') ? 0.3 : 0) - (has('cautious') ? 0.3 : 0) + (has('cunning') ? 0.1 : 0) - (f.board ? 0.2 : 0);
  return clamp(a, 0.5, 1.7);
}
function firmHurdle(f) { return FIRM_MONEY.HURDLE * clamp(1.25 - 0.25 * firmAppetite(f), 0.8, 1.2); }
function firmRate(c) { return ((c.econ && c.econ.rate) || 0.04) + FIRM_MONEY.PREMIUM; }
// The yearly interest on its loans.
function firmInterestY(c, f) { return (f.debt || 0) * firmRate(c); }
// What the firm is worth to a buyer: its profit capitalized, less its debts (never below its cash).
function firmPrice(c, f) { return Math.max(f.cash || 0, Math.max(0, f.profitY || 0) * FIRMS.VALUE_YEARS - (f.debt || 0) + (f.cash || 0)); }

// The nation's private industry and mining: all of it, and each firm's.
function firmIndShares(game, c) {
  let priv = 0;
  const by = {};
  for (const p of provsOfNation(game, c)) for (const b of p.buildings) {
    if (BUILDINGS[b.t].kind === 'Agriculture') continue;
    priv += privLevels(b);
    if (b.own) for (const k in b.own) by[k] = (by[k] || 0) + b.own[k];
  }
  return { priv, by };
}

// Earnings kept: as the month's private savings reach the national pool (economy.js), each firm keeps
// its share of last month's profit, within half of those savings. Returns what the firms kept.
function firmsRetain(game, c, inflow) {
  if (!c.firms || !c.firms.length || !(inflow > 0) || !privateOwnersAllowed(c)) return 0;
  let room = inflow * FIRM_MONEY.POOL_TAKE, kept = 0;
  for (const f of c.firms) {
    if (f.cash == null) { f.cash = 0; f.debt = 0; f.distress = 0; }
    // What its share of the nation's business loans costs comes first (step 6), then its owner's share.
    const pr = Math.max(0, f.profit || 0), due = Math.min(pr, Math.max(0, f.dueM || 0));
    const keep = Math.min(room, due + (pr - due) * (FIRM_MONEY.RETAIN[f.ch.bizGoal] || 0.3));
    room -= keep; kept += keep; f.cash += keep;
  }
  return kept;
}

// The monthly money: interest and repayments, cash beyond need paid out.
function firmMonthMoney(game, c, F) {
  const E = c.econ;
  for (const f of F) {
    if (f.cash == null) { f.cash = 0; f.debt = 0; f.distress = 0; }
    if (f.debt > 0) {
      const interest = f.debt * perYear(firmRate(c));
      f.cash -= interest; E.investPool += interest;
      const repay = Math.min(Math.max(0, f.cash), f.debt * perStep(FIRM_MONEY.REPAY));
      f.cash -= repay; f.debt -= repay; E.investPool += repay;
    }
    // A chartered company also keeps the capital its colonies need (colonize.js, charterKeep).
    const cap = Math.max(FIRM_MONEY.CASH_YEARS * Math.max(0, f.profitY || 0), typeof charterKeep === 'function' ? charterKeep(game, c, f) : 0);
    if (f.cash > cap) {
      const out = (f.cash - cap) * smooth(FIRM_MONEY.PAYOUT);
      f.cash -= out; E.investPool += out;
      // Paying its owners out of a firm the taxpayers rescued is a scandal waiting to happen (14b step 6).
      if (f.bailout && game.month - f.bailout.m < FIRM_FAIL.BAIL_WATCH) f.bailPaid = (f.bailPaid || 0) + out;
    }
    f.cash = Math.round(f.cash); f.debt = Math.round(f.debt);
  }
}

// Where a firm would build a level of type t: a province where it already works that line (with room
// for it), else where the nation's prospects put it.
function firmSite(game, c, f, t, o) {
  const def = BUILDINGS[t];
  let best = null, bw = -1;
  for (const p of provsOfNation(game, c)) {
    if (!p.pops || p.pops.peasants <= 1500) continue;
    if (def.res && resourceFree(p, def.res) - c.econ.projects.filter(pr => pr.prov === p.id && BUILDINGS[pr.t].res === def.res).length <= 0) continue;
    let w = 0;
    for (const b of p.buildings) if (b.own && b.own[f.id]) w += b.t === t ? 3 * b.own[f.id] : b.own[f.id];
    if (w > bw) { bw = w; best = p; }
  }
  return bw > 0 ? best : (o.prov && !pendingFor(c, o) ? o.prov : null);
}

// The quarter's decisions: build, buy from small owners, buy a weak rival; and whether it can go on.
function firmQuarter(game, c, F) {
  const E = c.econ, rng = firmRng(game);
  if (!privateOwnersAllowed(c) || !ownersAllowed(c)) return;
  const IS = firmIndShares(game, c);
  const capOk = (f, add) => f.sector === 'Agriculture' || IS.priv <= 0 || ((IS.by[f.id] || 0) + add) / IS.priv <= FIRM_MONEY.CONC_CAP;
  const antitrust = competitionLaw(c) === 'antitrust';
  let opts = null;
  for (const f of F.slice().sort(() => rng() - 0.5)) {
    if (f.cash == null || f.founded === game.month) continue; // a firm acts from its first full month
    const app = firmAppetite(f), hurdle = firmHurdle(f);
    // An investment strike (tycoonpower.js): it keeps its cash and builds and buys nothing.
    const striking = firmStriking(game, f);
    // 1. Build: in its own lines and the lines that feed them, where the return clears its hurdle.
    const lines = new Set(Object.keys(f._byType || {}));
    for (const t of [...lines]) for (const up of FIRM_CHAIN[t] || []) lines.add(up);
    if (lines.size && capOk(f, 1) && !striking) {
      if (!opts) opts = buildingProspects(game, c);
      let best = null, bs = 0;
      for (const o of opts) {
        if (!lines.has(o.t) || o.va <= 0) continue;
        // A trust that leaves works idle to keep its good dear builds no more of them (step 5).
        if (f.trust && f.trust[o.t] && f.trust[o.t].hold > 0) continue;
        const score = o.ownRoi * (f._byType[o.t] ? 1.15 : 1);
        if (o.ownRoi >= hurdle && score > bs) { bs = score; best = o; }
      }
      if (best) {
        // A service goes where its customers are (the town the prospect was reckoned for), not at the firm's seat.
        const site = BUILDINGS[best.t].kind === 'Services' ? best.prov || firmSite(game, c, f, best.t, best) : firmSite(game, c, f, best.t, best);
        // The level gets the method of the works there (or the best today); machines cost more (14j).
        const fm = site && typeof levelMethod === 'function' ? levelMethod(c, site, best.t) : 0;
        const cost = typeof methodCostFactor === 'function' ? best.cost / methodCostFactor(best.m || 0) * methodCostFactor(fm) : best.cost;
        const canBorrow = app >= 1.2 && !(f.noCredit > game.month) && f.debt + cost <= FIRM_MONEY.DEBT_YEARS * Math.max(0, f.profitY || 0) && (E.investPool || 0) >= cost;
        if (site && (f.cash >= cost || (canBorrow && f.cash >= 0))) {
          if (f.cash < cost) { const loan = cost - Math.max(0, f.cash); f.debt += loan; f.cash += loan; E.investPool -= loan; }
          f.cash -= cost;
          c.econ.projects.push(fm ? { t: best.t, prov: site.id, cost, done: game.month + ECON.BUILD_MONTHS, funder: 'private', firm: f.id, m: fm } : { t: best.t, prov: site.id, cost, done: game.month + ECON.BUILD_MONTHS, funder: 'private', firm: f.id });
          f.built = (f.built || 0) + 1;
          IS.by[f.id] = (IS.by[f.id] || 0) + 1;
          // The next firm sees the service already going up (as private investors do), so a town is not given ten banks at once.
          if (BUILDINGS[best.t].kind === 'Services') opts[opts.indexOf(best)] = prospectOf(c, best.t, best.prov, best.going + 1);
        }
      }
    }
    // 2. Buy small owners' levels in its own lines, when it has the cash and the appetite.
    if (app >= 1 && f.cash > 0 && !striking && rng.chance(0.3 + 0.4 * (app - 1))) {
      let bought = 0;
      for (const p of provsOfNation(game, c)) {
        if (bought >= FIRM_MONEY.BUY_PER_Q) break;
        for (const b of p.buildings) {
          if (bought >= FIRM_MONEY.BUY_PER_Q || !f._byType[b.t] || !capOk(f, 1)) continue;
          // Antitrust (step 5): no firm may buy its way further into a trade it already controls.
          if (antitrust && trustBars(game, c, f, b.t, 0)) continue;
          const free = privLevels(b) - heldLevels(b);
          if (free < 1) continue;
          const perLevel = Math.max(0, (b._op || 0) / Math.max(1, privLevels(b)));
          const price = Math.max(FIRM_MONEY.BUY_FLOOR * constructionCost(c, b.t), yearlyOf(perLevel) * FIRM_MONEY.BUY_YEARS);
          if (f.cash < price) continue;
          f.cash -= price; E.investPool += price;
          (b.own = b.own || {})[f.id] = (b.own[f.id] || 0) + 1;
          IS.by[f.id] = (IS.by[f.id] || 0) + 1;
          bought++;
        }
      }
      if (bought) f.boughtLv = (f.boughtLv || 0) + bought;
    }
    // 3. Distress: interest it cannot pay out of profit, with no cash left.
    const weak = f.cash < 0 && firmInterestY(c, f) + yearlyOf(f.dueM || 0) > Math.max(0, f.profitY || 0);
    f.distress = weak ? (f.distress || 0) + 1 : Math.max(0, (f.distress || 0) - 1);
  }
  // 4. Mergers: a hungry firm with the cash buys a weak rival (in distress, losing money, or run by a board).
  for (const buyer of F) {
    if (buyer.cash == null || buyer.gone || firmAppetite(buyer) < 1.2 || buyer.cash <= 0 || firmStriking(game, buyer)) continue;
    const prey = F.filter(x => x !== buyer && !x.gone && !x.seizure && x.sector === buyer.sector && ((x.distress || 0) >= 2 || (x.profitY || 0) < 0 || (x.board && rng.chance(0.15))))
      .filter(x => capOk(buyer, IS.by[x.id] || 0) && buyer.cash >= firmPrice(c, x))
      // Antitrust (step 5): the courts refuse a merger that would give the buyer control of a trade.
      .filter(x => !antitrust || !mergerBarred(game, c, buyer, x));
    if (!prey.length) continue;
    const x = rng.pick(prey);
    mergeFirms(game, c, buyer, x, firmPrice(c, x));
    IS.by[buyer.id] = (IS.by[buyer.id] || 0) + (IS.by[x.id] || 0);
  }
  // 4b. The road to a trust (step 5): where combination is allowed, a hungry owner buys a healthy rival in
  // its own trade when together they would control it, paying over the odds for a firm that was not for sale.
  if (!antitrust) trustMergers(game, c, F, rng, capOk, IS);
  // 5. Failure: a firm in distress too long, that no one bought, goes under, unless it is too big to fail:
  // then the government chooses (dilemmas.js, firm rescue) and the banks wait a few months for the answer.
  for (const f of F) {
    if (f.gone) continue;
    if (f.rescue) { if (game.month >= f.rescue.until) rescueFirm(game, c, f, 'fail', true); continue; }
    if ((f.distress || 0) < FIRM_MONEY.FAIL_Q) continue;
    if (firmTooBig(game, c, f)) openFirmRescue(game, c, f);
    else failFirm(game, c, f);
  }
  c.firms = c.firms.filter(f => !f.gone);
}

// The buyer takes the rival's works, cash and debts; the rival's owner is paid (into their savings).
function mergeFirms(game, c, buyer, x, price) {
  const E = c.econ;
  buyer.cash -= price; E.investPool += price;
  buyer.cash += x.cash || 0; buyer.debt += x.debt || 0;
  for (const p of provsOfNation(game, c)) for (const b of p.buildings) if (b.own && b.own[x.id]) {
    b.own[buyer.id] = (b.own[buyer.id] || 0) + b.own[x.id];
    delete b.own[x.id];
  }
  // Its newspaper goes with it, unless the buyer already owns one (then the paper is sold on: free again).
  for (const b of c.barons || []) if (b.firm === x.id) { if (firmPaper(c, buyer)) delete b.firm; else b.firm = buyer.id; }
  // A trust it held goes with its works (step 5).
  if (x.trust) for (const t in x.trust) if (!(buyer.trust && buyer.trust[t])) (buyer.trust = buyer.trust || {})[t] = x.trust[t];
  x.gone = true;
  buyer.merged = (buyer.merged || 0) + 1;
  if (typeof rememberDeed === 'function') rememberDeed(game, x.ch, 'boughtOut', buyer.ch, -20);
  firmLog(game, c, buyer, `${buyer.name} buys ${x.name} from ${x.ch.name} for ${fmtMoney(price / 1e6)}.`, true);
  if (c.id === game.player) toastPlayer(game, `${buyer.ch.name}'s ${buyer.name} swallows ${x.name}.`, 'info');
}

// ------------------------------------------------------------------ failure (step 6)

// What a failure does, and what makes a firm too big to let fail (14b step 6).
const FIRM_FAIL = {
  FIRE_SALE: 0.25,   // the banks sell a failed firm's sound works to a rival for this share of what a level costs to build
  BANK_LOSS: { unregulated: 0.8, regulated: 0.55, state: 0.55 }, // share of an unpaid loan the banks' capital bears (as defaults, credit.js)
  BIG_JOBS: 0.06,    // too big to fail: this share of the nation's jobs outside farming ...
  BIG_BANKS: 0.3,    // ... or of its bank counters ...
  BIG_LOANS: 0.5,    // ... or loans whose loss would take this share of the banks' capital
  WAIT: 3,           // months the banks wait for the government's answer
  BAIL_WATCH: 60,    // months after a bailout in which paying the owners out is a secret that can come out
};

// How weak a firm's own books are: quarters in distress, losses, an overdraft it cannot carry.
function firmWeakness(c, f) {
  if (f.gone || f.cash == null) return 0;
  let w = f.distress || 0;
  if ((f.profitY || 0) < 0) w += 1;
  if (f.cash < 0 && firmInterestY(c, f) + yearlyOf(f.dueM || 0) > Math.max(0, f.profitY || 0)) w += 1;
  return w;
}
// The firms whose own books are failing, weakest first: their works close first in a wave of bankruptcies.
function failingFirms(c) {
  if (!c.firms || !c.firms.length || !privateOwnersAllowed(c)) return [];
  return c.firms.filter(f => !f.seizure && firmWeakness(c, f) > 0).sort((a, b) => firmWeakness(c, b) - firmWeakness(c, a));
}

// The nation's business loans (credit.js E.credit) were lent to its private owners against what their
// works earn, so a firm carries its share of them: its share of the private owners' profit over the last
// year or so. Their interest and repayments come out of its cash (firmsServiceCredit, weekly from
// credit.js), its owners keep for them first (firmsRetain), and when it fails they go bad with it
// (failFirm). A firm whose profit falls faster than the nation's in a slump finds them heavier.
function firmLoanShare(c, f) { const Y = c.econ && c.econ.ownersY; return Y > 0 ? clamp(Math.max(0, f.profitY || 0) / Y, 0, 1) : 0; }
function firmBankLoans(c, f) { return Math.max(0, (c.econ && c.econ.credit) || 0) * firmLoanShare(c, f); }
function firmsServiceCredit(game, c, service) {
  if (!c.firms || !c.firms.length || !privateOwnersAllowed(c) || !(service > 0)) return 0;
  let paid = 0;
  for (const f of c.firms) {
    if (f.cash == null || f.gone) continue;
    const due = service * firmLoanShare(c, f);
    f.cash -= due; f.dueAcc = (f.dueAcc || 0) + due; paid += due;
  }
  return paid;
}

// A banking crisis (credit.js): the banks call in share of every firm's loans. What its cash covers is
// repaid (to the savers who lent it); a firm that cannot meet the call is in distress.
function firmsLoansCalled(game, c, share) {
  if (!privateOwnersAllowed(c)) return;
  for (const f of firmsOf(c)) {
    if (!(f.debt > 0) || f.cash == null) continue;
    const call = Math.round(f.debt * share), pay = Math.min(Math.max(0, f.cash), call);
    f.cash -= pay; f.debt -= pay; c.econ.investPool += pay;
    if (pay < call) { f.distress = (f.distress || 0) + 1; firmLog(game, c, f, `${f.name} cannot meet its banks' call for ${fmtMoney(call / 1e6)}.`, false); }
  }
}

// The named firms whose works a wave of bankruptcies closed (credit.js): their books and history, and a
// few names for the news. hit: { firmId: { lv, jobs } }.
function firmsHitByClosures(game, c, hit) {
  const rows = [];
  for (const id in hit) {
    const f = firmsOf(c).find(x => x.id === +id);
    if (!f) continue;
    const h = hit[id];
    f.closedLv = (f.closedLv || 0) + h.lv;
    firmLog(game, c, f, `${f.name} closes ${h.lv} of its works in the slump: ${fmtPop(h.jobs)} jobs lost.`, false);
    if (game.stats) { game.stats.firmClosedLv = (game.stats.firmClosedLv || 0) + h.lv; game.stats.firmClosedJobs = (game.stats.firmClosedJobs || 0) + h.jobs; }
    rows.push({ f, h });
  }
  rows.sort((a, b) => b.h.jobs - a.h.jobs);
  return rows.slice(0, 3).map(r => `${r.f.name} (${r.h.lv} works, ${fmtPop(r.h.jobs)} jobs)`).join(', ');
}

// How large a firm is in its nation: its share of the jobs outside farming, of the bank counters, and
// what its loans are against the banks' capital. Read-only.
function firmBigness(game, c, f) {
  let jobs = 0, banks = 0, fbanks = 0;
  for (const p of provsOfNation(game, c)) for (const b of p.buildings) {
    if (!(b.level > 0) || BUILDINGS[b.t].kind === 'Agriculture') continue;
    jobs += FIRM_JOBS[b.t] * b.level * (b.active == null ? 1 : b.active);
    if (b.t === 'bank') { banks += b.level; if (b.own && b.own[f.id]) fbanks += b.own[f.id]; }
  }
  const E = c.econ || {};
  return {
    jobs: jobs > 0 ? (f.jobs || 0) / jobs : 0,
    banks: banks > 0 ? fbanks / banks : 0,
    loans: E.bankCap > 0 ? (Math.max(0, f.debt || 0) + firmBankLoans(c, f)) * firmBankLoss(c) / E.bankCap : 0,
  };
}
function firmBankLoss(c) { return FIRM_FAIL.BANK_LOSS[(c.laws && c.laws.banking) || 'regulated'] || 0.55; }
function firmTooBig(game, c, f) {
  if (!privateOwnersAllowed(c)) return false;
  const B = firmBigness(game, c, f);
  return B.jobs >= FIRM_FAIL.BIG_JOBS || B.banks >= FIRM_FAIL.BIG_BANKS || B.loans >= FIRM_FAIL.BIG_LOANS;
}

// What letting a firm fail would do, before it is done (for the dilemma and the AI's choice): the works
// that lose money close, the rest are sold or pass on; the banks lose what it still owes.
function firmFailPreview(game, c, f) {
  let close = 0, jobs = 0, keep = 0;
  for (const p of provsOfNation(game, c)) for (const b of p.buildings) if (b.own && b.own[f.id]) {
    const lv = b.own[f.id];
    if ((b._op || 0) <= 0) { close += lv; jobs += lv * FIRM_JOBS[b.t]; } else keep += lv;
  }
  const E = c.econ || {}, bankLoans = firmBankLoans(c, f);
  // The firm's debt, its cash and the banks' loans and capital are all in the same (real) units.
  const debt = Math.max(0, (f.debt || 0) - Math.max(0, f.cash || 0)), loss = (debt + bankLoans) * firmBankLoss(c);
  // Whether the loss would take the banks below their minimum and into a crisis (credit.js).
  const crisis = E.bankCap != null && !(E.bankCrisis > 0) && E.bankCap - loss < (E.credit || 0) * CREDIT.CAP_MIN;
  return { close, jobs, keep, debt: (debt + bankLoans) * (E.pl || 1), loss, crisis }; // debt: in today's money, to show
}

// A failed firm. What cash it has left pays its creditors; the works that lose money close (their
// workers laid off); the banks sell the sound works to a rival of the same trade at a fire-sale price
// (the money repays the creditors), or they pass to small owners and keep running; what is still owed is
// lost, and the banks' capital bears it (so a great firm's fall can tip its banks into a crisis); the
// owner is ruined. Every unit goes to someone: repaid loans and sale money to the savers who lent.
function failFirm(game, c, f) {
  const E = c.econ;
  // Its share of the nation's business loans goes bad with it (taken before its works are disposed of).
  const bankLoans = firmBankLoans(c, f);
  let debt = Math.max(0, f.debt || 0);
  if (f.cash > 0) { const pay = Math.min(f.cash, debt); debt -= pay; E.investPool += f.cash; f.cash = 0; }
  const rivals = firmsOf(c).filter(x => x !== f && !x.gone && !x.seizure && x.sector === f.sector && x.cash > 0 && !firmStriking(game, x));
  let closed = 0, jobsLost = 0, sold = 0, passed = 0, jobsKept = 0, proceeds = 0;
  const buyers = {};
  for (const p of provsOfNation(game, c)) for (const b of p.buildings) {
    if (!b.own || !b.own[f.id]) continue;
    const lv = b.own[f.id];
    delete b.own[f.id];
    const losing = (b._op || 0) <= 0;
    for (let i = 0; i < lv; i++) {
      if (losing && b.level > (b.stateLvl || 0)) {
        b.level--; closed++; jobsLost += FIRM_JOBS[b.t];
        continue;
      }
      jobsKept += FIRM_JOBS[b.t];
      const price = Math.round(FIRM_FAIL.FIRE_SALE * constructionCost(c, b.t));
      const r = rivals.filter(x => x.cash >= price).sort((x, y) => y.cash - x.cash)[0];
      if (r) { r.cash -= price; proceeds += price; b.own[r.id] = (b.own[r.id] || 0) + 1; buyers[r.id] = (buyers[r.id] || 0) + 1; sold++; }
      else passed++;
    }
    if (!Object.keys(b.own).length) delete b.own;
  }
  // The sale money repays the creditors (the savers); what is left of the debt is lost, and the banks'
  // capital takes the loss as it takes any bad loan.
  E.investPool += proceeds;
  debt = Math.max(0, debt - proceeds);
  if (bankLoans > 0) E.credit = Math.max(0, E.credit - bankLoans);
  const hit = (debt + bankLoans) * firmBankLoss(c);
  if (hit > 0 && E.bankCap != null) E.bankCap = Math.max(0, E.bankCap - hit);
  debt = (debt + bankLoans) * (E.pl || 1); // what was lost, in today's money (the news and the stats)
  f.debt = 0;
  f.gone = true;
  c.firms = (c.firms || []).filter(x => !x.gone);
  const S = game.stats;
  if (S) {
    S.firmFails = (S.firmFails || 0) + 1;
    S.firmFailJobs = (S.firmFailJobs || 0) + jobsLost;
    S.firmFailLoss = (S.firmFailLoss || 0) + debt / firmGdpMoney(c);
  }
  for (const id in buyers) { const r = firmsOf(c).find(x => x.id === +id); if (r) firmLog(game, c, r, `${r.name} buys ${buyers[id]} of the failed ${f.name}'s works from its banks.`, false); }
  const bn = Object.keys(buyers).map(id => { const r = firmsOf(c).find(x => x.id === +id); return r ? r.name : null; }).filter(Boolean);
  const parts = [];
  if (closed) parts.push(`${closed} of its works close and ${fmtPop(jobsLost)} lose their jobs`);
  if (sold) parts.push(`${sold} are sold cheaply to ${bn.join(' and ')}`);
  if (passed) parts.push(`${passed} pass to small owners`);
  logNews(game, `${c.name}: ${f.name} goes bankrupt, owing ${fmtMoney(debt / 1e6)} its banks will never see${parts.length ? `. ${parts.join('; ')}` : ''}. ${f.ch.name} is ruined.`, 'econ', [c.id]);
  if (c.id === game.player) toastPlayer(game, `${f.name} has gone bankrupt${jobsLost ? `: ${fmtPop(jobsLost)} jobs lost` : ''}.`, 'bad');
  if (typeof chronicle === 'function') chronicle(game, 'firmFailed', [c.id], 0.3, { firm: f.name, jobs: Math.round(jobsLost), kept: Math.round(jobsKept) });
}

// A finished project paid for by a firm belongs to it.
function firmBuilt(game, c, p, pr) {
  const f = firmsOf(c).find(x => x.id === pr.firm);
  if (!f) return;
  const b = p.buildings.find(x => x.t === pr.t);
  if (!b || privLevels(b) - heldLevels(b) < 1) return;
  (b.own = b.own || {})[f.id] = (b.own[f.id] || 0) + 1;
}

// A nation that no longer exists: its firms' cash is its owners' savings, so it goes where the nation's own
// savings went (transferProvince): to whoever now holds its old capital. What they owed is lost to their banks.
function firmsOfDeadNation(game, c) {
  const cap = game.world.provinces[c.capital], heir = cap && cap.owner >= 0 ? game.countries[cap.owner] : null;
  if (!heir || !heir.alive || !heir.econ) return;
  const cash = c.firms.reduce((s, f) => s + Math.max(0, f.cash || 0), 0);
  if (cash > 0) heir.econ.investPool = (heir.econ.investPool || 0) + cash;
}

function tickFirms(game) {
  const B = ensureFirms(game), rng = firmRng(game);
  const yearly = game.month % RHYTHM.YEAR === 0, quarter = game.month % 3 === 0;
  for (const c of game.countries) {
    if (!c.alive) { if (c.firms && c.firms.length) { firmsOfDeadNation(game, c); c.firms = []; } continue; }
    if (!c.firms) c.firms = [];
    firmAccounts(game, c);
    // State contracts (contracts.js): the month's state purchases split among the firms that make the goods,
    // last month's bribed premiums paid, deals struck and ended.
    if (typeof tickContracts === 'function') tickContracts(game, c, rng);
    trustIdle(game, c);
    // A firm with nothing left is wound up.
    c.firms = c.firms.filter(f => {
      // A chartered company keeps its colony while it has works going up or none yet (colonize.js, 14f step 4).
      if (f.levels > 0 || game.month - f.founded < 2 || c.econ.projects.some(pr => pr.firm === f.id) || (f.charter && f.charter.length)) return true;
      // Its cash goes back to its owners' savings; what it still owed is lost to its banks.
      if (f.cash > 0) c.econ.investPool += f.cash;
      logNews(game, `${c.name}: ${f.name} is wound up: it owns nothing any more.`, 'econ', [c.id]);
      return false;
    });
    if (privateOwnersAllowed(c) && ownersAllowed(c)) firmMonthMoney(game, c, c.firms);
    for (const f of c.firms) {
      const ch = f.ch;
      if (yearly) { ch.age++; if (ch.age > 60) ch.health = Math.max(0, ch.health - rng.range(0, 3)); }
      if (rng.chance(deathChance(ch)) || ch.age > 88) tycoonDies(game, c, f);
      if (quarter) {
        const t = tycoonOpinionTarget(game, c, f);
        // The first reading after a tycoon appears is taken whole (makeCharacter starts everyone at 0).
        f.ch.opL = Math.round((f.ch.opSet ? f.ch.opL + (t - f.ch.opL) * 0.3 : t) * 10) / 10;
        f.ch.opSet = 1; // saved: after the first quarter the opinion moves toward its target (a loaded game must not jump it there)
      }
    }
    if (quarter) { firmQuarter(game, c, c.firms); maybeFoundFirm(game, c); }
    // Trusts (step 5): who controls a trade, who forms a trust, and how much of its works each holds back.
    if (quarter && c.firms.length) trustQuarter(game, c, c.firms, rng);
    trustMonth(game, c);
    if (c.firms.length && typeof firmSuits === 'function') firmSuits(game, c);
    // Answering the government (step 4, tycoonpower.js): strikes, money abroad and home, paying generals.
    if (quarter && c.firms.length) firmAnswerQuarter(game, c, c.firms, rng);
    // Scandals (step 6): secrets that really happened, coming out.
    if (quarter && c.firms.length && privateOwnersAllowed(c)) firmScandalQuarter(game, c, c.firms, rng);
    if (c.firms.length) firmSeizures(game, c);
    // Money in politics (step 3): the bill before the house, the coming election, the papers.
    if (privateOwnersAllowed(c) && ownersAllowed(c) && c.firms.length) {
      freeOrphanPapers(c);
      firmLobby(game, c, c.firms);
      // ... and on the budget bill before the house (contracts.js).
      if (typeof firmBudgetLobby === 'function') firmBudgetLobby(game, c, c.firms);
      firmThreats(game, c, c.firms, rng);
      firmDonate(game, c, c.firms);
      if (quarter) firmBuyPaper(game, c, c.firms, rng);
    }
  }
  if (yearly) tickExiles(game);
  B.rs = rng.getState();
}

// After loading a save: the books' transient parts (what each firm makes, its lines) are counted again.
function refreshFirms(game) {
  if (!game.biz) return;
  for (const c of game.countries) if (c.alive && c.firms) firmAccounts(game, c, 'load');
}

// ------------------------------------------------------------------ trusts (step 5): market power through the market

// A firm that sells most of a good at home can raise its price the only real way there is: it leaves some
// of its works idle. Supply falls, the market's own price rule does the rest (economy.js clearMarkets), its
// hands are laid off, its customers pay (households in their baskets, other works in their inputs), and
// what the levels still running earn lands in its books. Nothing is added to a price or a profit by rule.
//
// Whether it pays is the owner's own sum, from the firm's books and the market's numbers: the dearer price
// on what it still sells against the sales it gives up. The market's price follows supply at home less the
// more the nation trades (E.tau, a bloc's shared market), and imports fill part of the gap (or exports stay
// home), so a trust in an open market gains little; a firm with fat margins loses more by idling than it
// gains. Forming a trust is an owner's act (their appetite), not a threshold crossed: most great firms sell
// 40% of something from their founding. The competition law (laws.js) decides the rest: free combination
// lets them; antitrust forms none, blocks purchases past 40% of a trade and lets the government sue to break
// one up (tycoonpower.js); state cartels make the largest firm of each trade the head of a syndicate whose
// quota binds the small owners too, on whose board the state sits.
const TRUST = {
  SHARE: 0.4,          // a firm that sells this share of a good at home controls the trade: it can form a trust
  LOSE: 0.3,           // ... and a trust below this has lost its grip
  FORM_Q: 0.07,        // a quarter's chance that an owner who could, and would gain by it, forms one (times appetite cubed: timid 1%, hungry 12%+)
  PAYS: 0.03,          // ... when holding back at least this share of its works would pay
  HOLD_MAX: 0.3,       // no owner leaves more than this share of the works idle, whatever the sum says
  STEP_UP: 0.05,       // works idled a quarter, at most (a share of its works in the line)
  STEP_DOWN: 0.1,      // ... and set going again
  MERGE_Q: 0.25,       // a quarter's chance a hungry owner who could buy control of its trade does
  MERGE_RIVAL: 0.08,   // ... the rival has to sell at least this share of the good
  PREMIUM: 1.25,       // ... and is paid this much over its price: it was not for sale
  SUIT_MONTHS: 12,     // an antitrust suit takes a year ...
  SUIT_DELAY: 12,      // ... and up to a year more, by what the firm can pay its lawyers
  SUIT_SCALE: 0.001,   // ... cash of this share of yearly GDP buys three quarters of the delay
  SUIT_FEES: 0.03,     // ... and it pays this share of its cash a month to them while the suit lasts
  SPLIT_SHARE: 0.35,   // a trust is broken into firms that each sell no more than about this share (two or three)
  ORDER_MONTHS: 24,    // a syndicate ordered to full output runs full for this long
  PULL: 4,             // most the trusts' cost moves what workers and the middle classes want of the competition law
  PULL_AT: 0.004,      // ... when buyers pay this share of GDP more for the trusts' goods
};

function competitionLaw(c) { return (c.laws && c.laws.competition) || 'free'; }
// The trades that can be combined: industry, mining and services. Farming's estates are houses among many
// small holders and the peasants' own grain; they form no trusts (first pass).
function trustLine(t) { const d = BUILDINGS[t]; return !!d && d.kind !== 'Agriculture'; }
function firmHasTrust(f) { if (f.trust) for (const t in f.trust) return true; return false; }
function nationHasTrust(c) { for (const f of firmsOf(c)) if (firmHasTrust(f)) return true; return false; }
function buildingGood(t) { return Object.keys(BUILDINGS[t].out)[0]; }

// The levels of a building left idle: a trust's own levels, by its hold; under a syndicate (state cartels)
// every private level of the line, the small owners' too.
function heldLevelsOf(c, b) {
  const F = c.firms;
  if (!F || !F.length) return 0;
  let held = 0;
  for (let i = 0; i < F.length; i++) {
    const T = F[i].trust && F[i].trust[b.t];
    if (!T || !(T.hold > 0)) continue;
    if (T.syn) return T.hold * privLevels(b);
    if (b.own && b.own[F[i].id]) held += T.hold * b.own[F[i].id];
  }
  return held;
}
// How full a building can run with those levels idle (economy.js keeps b.active under it).
function trustCap(c, b) {
  const h = heldLevelsOf(c, b);
  return h > 0 ? Math.max(0, 1 - h / Math.max(1, b.level)) : 1;
}
// The share of one owner's levels in a building left idle: the syndicate's quota on everyone, or the firm's own hold.
function holdOnOwner(c, b, fid) {
  let own = 0;
  for (const f of firmsOf(c)) {
    const T = f.trust && f.trust[b.t];
    if (!T || !(T.hold > 0)) continue;
    if (T.syn) return T.hold;
    if (f.id === fid) own = T.hold;
  }
  return own;
}

// The home market of a good, as the market left it: what is sold at home, the share of output sent abroad,
// and how far a unit kept off the market moves the home price (the market's elasticity, less the weight of
// the world's and a bloc's price in the home price, less what imports make up or exports held back replace).
function homeMarket(game, c, g) {
  const E = c.econ, S = (E.S && E.S[g]) || 0, D = (E.D && E.D[g]) || 0, ex = (E.exports && E.exports[g]) || 0, im = (E.imports && E.imports[g]) || 0;
  let own = 1, leak = 0;
  if (!LOCAL_GOODS[g]) {
    const b = typeof economicBloc === 'function' ? economicBloc(game, c.id) : null;
    const tb = b ? BLOC_TYPES[b.type].openness * 0.6 : 0;
    own = Math.max(0, 1 - Math.min(E.tau || 0, 0.9 - tb) - tb);
    leak = D > S * 1.02 ? clamp(im / (D - S), 0, 1) : S > D * 1.02 ? clamp(ex / (S - D), 0, 1) : clamp(E.tau || 0, 0, 1);
  }
  return { S, D, A: Math.max(1e-9, S - ex + im), exShare: S > 0 ? clamp(ex / S, 0, 1) : 0, k: ECON.ELASTICITY * own * (1 - leak), idle: (c._idleQ && c._idleQ[g]) || 0 };
}

// A firm's share of a good sold at home, with all its works running (what it holds back counted in).
function firmHomeShare(c, f, g, M) {
  const q = ((f._out && f._out[g]) || 0) + ((f._idle && f._idle[g]) || 0);
  return q > 0 ? clamp(q * (1 - M.exShare) / (M.A + M.idle), 0, 1) : 0;
}
// The whole private line's share of the good sold at home (a syndicate sets all of it).
function lineHomeShare(game, c, t, g, M) {
  let q = 0;
  for (const p of provsOfNation(game, c)) for (const b of p.buildings) {
    if (b.t !== t || !b.outQ) continue;
    q += (b.outQ[g] || 0) * privLevels(b) / Math.max(1e-9, b.level - heldLevelsOf(c, b));
  }
  return clamp(q * (1 - M.exShare) / (M.A + M.idle), 0, 1);
}

// The firm's books on one line this month: what its running levels take in, and what their owners keep.
function firmLineBooks(game, c, f, t) {
  const E = c.econ;
  let rev = 0, op = 0;
  for (const p of provsOfNation(game, c)) for (const b of p.buildings) {
    if (b.t !== t || !b.own || !b.own[f.id] || !b.outQ) continue;
    const idle = heldLevelsOf(c, b), w = b.own[f.id] * (1 - holdOnOwner(c, b, f.id));
    for (const g in b.outQ) rev += b.outQ[g] * ((E.pprod && E.pprod[g]) || E.prices[g]) * w / Math.max(1e-9, b.level - idle);
    op += (b._op || 0) * w / Math.max(1e-9, privLevels(b) - idle);
  }
  return { rev, op };
}

// How much of its works a trust would leave idle, by the owner's own sum. Holding back the share h of its
// output takes h x (its share s of the home market) off the market and lifts the price by about k x s x h;
// on the (1 - h) it still sells it earns that much more, and on the h it gives up it loses its margin m
// (the owners' profit on each sale). What it keeps is greatest at h = 1/2 - m / (2 k s): nothing where
// margins are fat, the market open or its share small.
function trustTarget(game, c, f, t, x, syn) {
  const g = x.g, M = x.M, E = c.econ;
  const B = firmLineBooks(game, c, f, t);
  if (!(B.rev > 0)) return 0;
  const m = clamp(B.op / B.rev, 0, 1);
  const ks = M.k * (syn ? lineHomeShare(game, c, t, g, M) : x.s);
  if (!(ks > 1e-6)) return 0;
  let h = 0.5 - m / (2 * ks);
  // Price ceilings (4c step 7): where the price stands at its ceiling, holding back sells nothing dearer.
  const cap = typeof priceCapOf === 'function' ? priceCapOf(c, g) : 0;
  if (cap > 0) { const room = E.pFree && E.pFree[g] != null ? 0 : Math.log(cap / Math.max(1e-9, E.prices[g])); h = Math.min(h, room > 0 ? room / ks : 0); }
  return clamp(h, 0, TRUST.HOLD_MAX);
}

function trustStat(game, k, law) {
  const S = game.stats;
  if (!S) return;
  S[k] = (S[k] || 0) + 1;
  if (law) { const L = S.trustsByLaw || (S.trustsByLaw = {}); L[law] = (L[law] || 0) + 1; }
}

function formTrust(game, c, f, x, syn) {
  (f.trust = f.trust || {})[x.t] = { g: x.g, since: game.month, hold: 0, want: 0, sh: +x.s.toFixed(3) };
  if (syn) f.trust[x.t].syn = true;
  const good = GOODS[x.g].name.toLowerCase();
  trustStat(game, 'trustsFormed', competitionLaw(c));
  firmLog(game, c, f, syn
    ? `By the cartel law ${f.name} heads the ${good} syndicate: every private works in the trade runs to its quota.`
    : `${f.ch.name}'s ${f.name} sells ${pct0(x.s)} of the ${good} bought in ${c.name} and forms a trust: it can leave works idle to sell dearer.`, true);
  if (isPlayer(game, c)) notify(game, syn ? 'A Syndicate Is Formed' : 'A Trust Forms', syn
    ? `Under the cartel law the ${good} trade is now one syndicate, headed by ${f.name} (${f.ch.name}), which sells ${pct0(x.s)} of the ${good} bought in ${c.name}. Its quota binds the small owners too. If it leaves works idle to keep the price up, the hands there are laid off and everyone who buys ${good} pays. We sit on its board: we can order it to full output (Business page).`
    : `${f.ch.name}'s ${f.name} sells ${pct0(x.s)} of the ${good} bought in ${c.name}, and has combined its works into a trust. Where it pays, it will leave works idle to sell the rest dearer: the hands there are laid off, and everyone who buys ${good} pays. ${competitionLaw(c) === 'antitrust' ? 'Under the antitrust law we can sue to break it up (Business page).' : 'The law allows it. An antitrust law would let the courts break it up; we can also nationalize the firm or fix the price of what it makes.'}`);
}

function endTrust(game, c, f, t, why) {
  const T = f.trust && f.trust[t];
  if (!T) return;
  delete f.trust[t];
  if (!firmHasTrust(f)) delete f.trust;
  if (why) { trustStat(game, 'trustsLost'); firmLog(game, c, f, `${f.name} ${why}.`, true); }
}

// Each quarter: who controls which trade, which trusts have lost their grip, who forms one, and how much
// of its works each trust leaves idle (a few points at a time, toward what its owner's sum says).
function trustQuarter(game, c, F, rng) {
  const law = competitionLaw(c), can = privateOwnersAllowed(c) && ownersAllowed(c);
  const cand = [];
  if (can) for (const f of F) {
    if (f.gone) continue;
    for (const g in f._out || {}) {
      const t = PRODUCER_OF[g];
      if (!t || !trustLine(t) || !(f._byType && f._byType[t])) continue;
      const M = homeMarket(game, c, g);
      cand.push({ f, t, g, M, s: firmHomeShare(c, f, g, M) });
    }
  }
  const of = (f, t) => cand.find(x => x.f === f && x.t === t) || null;
  // Under state cartels each trade has one syndicate, under the firm that sells the most of it.
  const lead = {};
  if (law === 'cartels') for (const x of cand) if (x.s >= TRUST.SHARE && !x.f.seizure && (!lead[x.t] || x.s > lead[x.t].s)) lead[x.t] = x;
  for (const f of F) if (f.trust) for (const t of Object.keys(f.trust)) {
    const x = of(f, t), T = f.trust[t], good = GOODS[T.g].name.toLowerCase();
    if (!can) { endTrust(game, c, f, t, null); continue; }
    if (!x || x.s < TRUST.LOSE) { endTrust(game, c, f, t, `has lost its grip on the ${good} trade: its trust is no more`); continue; }
    if (T.syn && lead[t] !== x) delete T.syn;
    else if (!T.syn && lead[t] === x) { T.syn = true; firmLog(game, c, f, `By the cartel law ${f.name}'s trust becomes the ${good} syndicate: its quota now binds the small owners too.`, true); }
  }
  for (const x of cand) {
    const f = x.f;
    if ((f.trust && f.trust[x.t]) || x.s < TRUST.SHARE || f.seizure || f.suit || law === 'antitrust') continue;
    if (law === 'cartels') { if (lead[x.t] === x) formTrust(game, c, f, x, true); continue; }
    if (trustTarget(game, c, f, x.t, x, false) < TRUST.PAYS) continue;
    if (rng.chance(clamp(TRUST.FORM_Q * Math.pow(firmAppetite(f), 3), 0.005, 0.5))) formTrust(game, c, f, x, false);
  }
  for (const f of F) if (f.trust) for (const t in f.trust) {
    const T = f.trust[t], x = of(f, t);
    if (!x) continue;
    T.sh = +x.s.toFixed(3);
    // Before the courts, or ordered to full output by the state's seat on its board, it holds nothing back.
    const want = f.suit || f.seizure || (T.full && game.month < T.full) ? 0 : trustTarget(game, c, f, t, x, !!T.syn);
    if (T.full && game.month >= T.full) delete T.full;
    T.want = +want.toFixed(3);
    T.hold = +(want > T.hold ? Math.min(want, T.hold + TRUST.STEP_UP) : Math.max(want, T.hold - TRUST.STEP_DOWN)).toFixed(3);
  }
  trustPrefs(c);
}

// Would buying more of a trade give this firm control of it (the antitrust law's test)? `add` is a share
// of the good sold at home that would come with the purchase.
function trustBars(game, c, f, t, add) {
  if (!trustLine(t)) return false;
  const g = buildingGood(t);
  return firmHomeShare(c, f, g, homeMarket(game, c, g)) + add >= TRUST.SHARE;
}
function mergerBarred(game, c, buyer, x) {
  for (const g in x._out || {}) {
    const t = PRODUCER_OF[g];
    if (!t || !trustLine(t)) continue;
    const sx = firmHomeShare(c, x, g, homeMarket(game, c, g));
    if (sx > 0.005 && trustBars(game, c, buyer, t, sx)) return true;
  }
  return false;
}

// A hungry owner buys a healthy rival in its own trade when together they would control it.
function trustMergers(game, c, F, rng, capOk, IS) {
  for (const buyer of F) {
    if (buyer.cash == null || buyer.gone || !(buyer.cash >= 0) || buyer.seizure || buyer.suit || firmAppetite(buyer) < 1.2 || firmStriking(game, buyer)) continue;
    let best = null;
    for (const x of F) {
      if (x === buyer || x.gone || x.seizure || x.suit || x.cash == null || x.founded === game.month || (!x.board && x.ch.bizGoal === 'empire') || (x.levels || 0) >= (buyer.levels || 0)) continue;
      for (const g in x._out || {}) {
        const t = PRODUCER_OF[g];
        if (!t || !trustLine(t) || !(buyer._out && buyer._out[g] > 0)) continue;
        const M = homeMarket(game, c, g), sx = firmHomeShare(c, x, g, M), sb = firmHomeShare(c, buyer, g, M);
        if (sx < TRUST.MERGE_RIVAL || sb + sx < TRUST.SHARE) continue;
        const price = Math.round(firmPrice(c, x) * TRUST.PREMIUM);
        // The banks lend toward it, against the two firms' profits together (a takeover on credit), out of the savings.
        const room = Math.max(0, FIRM_MONEY.DEBT_YEARS * Math.max(0, (buyer.profitY || 0) + (x.profitY || 0)) - (buyer.debt || 0) - (x.debt || 0));
        const loan = Math.max(0, price - buyer.cash);
        if (loan > Math.min(room, Math.max(0, c.econ.investPool || 0)) || !capOk(buyer, IS.by[x.id] || 0)) continue;
        if (!best || sb + sx > best.s) best = { x, g, s: sb + sx, price, loan };
      }
    }
    if (!best || !rng.chance(TRUST.MERGE_Q)) continue;
    if (best.loan > 0) { buyer.debt += best.loan; buyer.cash += best.loan; c.econ.investPool -= best.loan; }
    mergeFirms(game, c, buyer, best.x, best.price);
    IS.by[buyer.id] = (IS.by[buyer.id] || 0) + (IS.by[best.x.id] || 0);
    firmLog(game, c, buyer, `With ${best.x.name}'s works ${buyer.name} sells ${pct0(best.s)} of the ${GOODS[best.g].name.toLowerCase()} bought in ${c.name}.`, true);
    trustStat(game, 'trustMergers');
  }
}

// What the nation's trusts hold off the market this month, by good (units): what their idle levels would
// have made, at the rate the running levels make it.
function trustIdle(game, c) {
  c._idleQ = null;
  if (!nationHasTrust(c)) return null;
  const idleQ = {};
  for (const p of provsOfNation(game, c)) for (const b of p.buildings) {
    if (!b.outQ) continue;
    const idle = heldLevelsOf(c, b);
    if (!(idle > 0)) continue;
    for (const g in b.outQ) idleQ[g] = (idleQ[g] || 0) + b.outQ[g] * idle / Math.max(1e-9, b.level - idle);
  }
  return c._idleQ = idleQ;
}

// Each month: what the trusts hold off the market, what that adds to each price by the market's own rule,
// and what it costs the nation's buyers (a share of GDP), which the workers and the middle classes feel.
function trustMonth(game, c) {
  const E = c.econ;
  if (!E) return;
  const idleQ = trustIdle(game, c);
  if (!idleQ) { if (E.trustCost) delete E.trustCost; return; }
  let cost = 0;
  const lift = {};
  for (const g in idleQ) {
    const M = homeMarket(game, c, g);
    lift[g] = Math.pow((M.A + idleQ[g] * (1 - M.exShare)) / M.A, M.k) - 1;
    cost += lift[g] / (1 + lift[g]) * (E.prices[g] || 0) * M.A;
  }
  for (const f of firmsOf(c)) if (f.trust) for (const t in f.trust) f.trust[t].lift = +((lift[f.trust[t].g] || 0)).toFixed(4);
  E.trustCost = +(cost / Math.max(1, perYear(firmGdpMoney(c)))).toFixed(5);
}

// What the trusts' dear goods cost the buyers moves what the workers and the middle classes want of the
// competition law (laws.js lawPreference, as economic pain moves what savers want of the money).
function trustPull(c, opt, f) {
  if (f !== 'workers' && f !== 'intelligentsia') return 0;
  const cost = (c.econ && c.econ.trustCost) || 0;
  if (!(cost > 0)) return 0;
  const v = TRUST.PULL * Math.min(1, cost / TRUST.PULL_AT);
  // Only the antitrust law promises them cheaper goods: it is worth up to PULL to them over either of the others.
  return opt === 'antitrust' ? v : 0;
}

// What each firm wants of the competition law, from where it stands: a trust wants to be left alone (a
// syndicate's head is content with the cartel law too); a firm whose works buy what another firm's trust
// makes wants it broken up; the rest would rather the courts kept out of business.
const TRUST_PREFS = {
  trust: { w: 0.8, opts: { free: 1, cartels: 0.6, antitrust: -1 }, why: 'Its trust is at stake' },
  buyer: { w: 0.5, opts: { free: -0.6, cartels: -0.4, antitrust: 0.8 }, why: 'It buys from a trust' },
  other: { w: 0.25, opts: { free: 0.4, cartels: 0, antitrust: -0.4 }, why: 'They want the courts kept out of business' },
};
function trustPrefs(c) {
  const F = firmsOf(c), made = {};
  for (const f of F) if (f.trust) for (const t in f.trust) made[f.trust[t].g] = f.id;
  for (const f of F) {
    let k = 'other';
    if (firmHasTrust(f)) k = 'trust';
    else if (f.sector !== 'Agriculture') for (const t in f._byType || {}) { const ins = BUILDINGS[t].in; for (const g in ins) if (made[g] != null && made[g] !== f.id) k = 'buyer'; }
    else { f._prefs = null; continue; }
    f._prefs = Object.assign({}, FIRM_LAW_PREFS, { competition: TRUST_PREFS[k] });
  }
}

// The nation's trusts, for the interface: firm, good, its share, what it holds back and what that adds to the price.
function trustList(c) {
  const out = [];
  for (const f of firmsOf(c)) if (f.trust) for (const t in f.trust) out.push({ f, t, T: f.trust[t] });
  return out.sort((a, b) => (b.T.hold || 0) * (b.T.sh || 0) - (a.T.hold || 0) * (a.T.sh || 0));
}

// ------------------------------------------------------------------ money in politics (step 3)

// A firm spends its own cash on what its agenda asks of the state, on its own judgment (Autonomy):
// it lobbies for and against the bill before parliament or the power base, pays the party closest to
// its interests before an election (or the opposition, when it thinks ill of the leader), and buys
// newspapers. Every unit goes to someone: deputies' and officials' pockets, party workers, a baron's
// fortune (all savings that rejoin the national pool). Where no free parliament decides, lobbying is
// bribery, and corruption rises with it. A firm's fight is remembered: a law passed against it is a
// grudge against the leader (agency.js memories), one passed for it a debt.
const FIRM_POLITICS = {
  LOBBY_MIN: 0.12,      // a firm lobbies on a bill when its view of it is at least this strong
  LOBBY_CASH: 0.06,     // ... spending this share of its cash a month per unit of view (at most LOBBY_MAX)
  LOBBY_MAX: 0.12,
  LOBBY_GOAL: { cause: 1.5, empire: 1.1, fortune: 0.7, dynasty: 0.8 },
  SCALE: 0.004,         // net lobbying of this share of yearly GDP sways a bill about three quarters of the way
  SWAY_FREE: 0.06,      // most a free parliament's support can be swayed
  SWAY_BASE: 0.10,      // ... a power base's, times business's weight in it
  SWAY_BRIBE: 0.02,     // ... and bribed officials anywhere a parliament does not decide
  CORRUPT: 800,         // corruption per unit of GDP spent on bribes (0.1% of GDP: +0.8)
  DONATE: { cause: 0.10, empire: 0.04, fortune: 0.02, dynasty: 0.03 }, // share of yearly profit given in a campaign year
  DONATE_SCALE: 0.002,  // donations of this share of GDP a year give a party about three quarters of BOOST
  BOOST: 0.006,         // most a month's donations add to a party's boost (which decays 7% a month)
  CAMPAIGN: 12,         // months before an election when firms pay parties
  PAPER_COST: 0.006,    // a paper costs this share of GDP for each unit of its reach
  PAPER_Q: 0.08,        // a quarter's chance a firm that wants a paper and can pay looks for one
  CLOUT_JOBS: 0.4,      // the business group's clout counts each job in the firms' works this much (a worker counts 1)
  MEM_LAW: 20,          // a tycoon's memory of a law passed for (or against) them, per unit of view
};

// A parliament that really decides bills (laws.js lawSupport counts its seats): free elections, and one held.
function freeParliament(c) { return GOVS[c.gov].elections === 'free' && !!c.lastElection && !c.lastElection.sham; }

function firmGdpMoney(c) { return Math.max(1, (c.gdpNom || c.gdp || 1) * 1e6); }

// The money each firm spends this month on the bill before the house, for or against it.
function firmLobby(game, c, F) {
  const R = c.reform;
  if (!R || !F.length) return;
  const L = R.lobby || (R.lobby = { for: 0, against: 0, by: {} });
  const free = freeParliament(c);
  let spent = 0;
  for (const f of F) {
    if (!(f.cash > 0)) continue;
    const v = firmLawView(c, f, R.cat, R.opt);
    if (Math.abs(v) < FIRM_POLITICS.LOBBY_MIN) continue;
    const k = perStep(Math.min(FIRM_POLITICS.LOBBY_MAX, FIRM_POLITICS.LOBBY_CASH * Math.abs(v) * (FIRM_POLITICS.LOBBY_GOAL[f.ch.bizGoal] || 1)));
    const amt = Math.round(f.cash * k);
    if (amt <= 0) continue;
    f.cash -= amt;
    f.lobbied = (f.lobbied || 0) + amt;
    // Where no free parliament decides, it is bribery: a secret that can come out (14b step 6, scandals).
    if (!free) f.bribes = (f.bribes || 0) + amt;
    if (v > 0) L.for += amt; else L.against += amt;
    L.by[f.id] = (L.by[f.id] || 0) + (v > 0 ? amt : -amt);
    spent += amt;
  }
  if (!spent) return;
  c.econ.investPool += spent; // deputies', officials' and agents' pockets: savings again
  if (!free) c.corruption = clamp((c.corruption || 0) + spent / firmGdpMoney(c) * FIRM_POLITICS.CORRUPT, 0, 100);
  const S = game.stats;
  if (S) S.firmLobby = (S.firmLobby || 0) + spent / firmGdpMoney(c);
}

// How far the firms' money moves support for a bill (-..+, a share of the deciders): only the bill
// before the house, and only by what has really been spent on it.
function firmSway(game, c, cat, opt) {
  const R = c.reform;
  if (!R || R.cat !== cat || R.opt !== opt) return 0;
  // Threats (step 4): the deputies and officials count the jobs whose owners have threatened to leave.
  const threat = typeof firmThreatSway === 'function' ? firmThreatSway(game, c, R) : 0;
  if (!R.lobby) return threat;
  const net = (R.lobby.for - R.lobby.against) / firmGdpMoney(c);
  const g = GOVS[c.gov];
  let max;
  if (freeParliament(c)) max = FIRM_POLITICS.SWAY_FREE;
  else {
    let tot = 0;
    for (const f in g.base) tot += g.base[f];
    max = FIRM_POLITICS.SWAY_BASE * ((g.base.business || 0) / Math.max(1e-9, tot)) + FIRM_POLITICS.SWAY_BRIBE;
  }
  return max * Math.tanh(net / FIRM_POLITICS.SCALE) + threat;
}

// The firms that fought over a bill remember how it ended (laws.js calls this when a bill passes or
// fails), and the world counts the laws passed against the largest firms' wishes, by regime.
function firmsBillEnds(game, c, R, passed) {
  if (!R || !c.firms || !c.firms.length) return;
  if (typeof firmThreatsEnd === 'function') firmThreatsEnd(game, c, R, passed);
  const L = R.lobby;
  if (passed && game.stats) {
    // Against the largest firms: their views weighted by their profit.
    let w = 0;
    for (const f of c.firms) w += firmLawView(c, f, R.cat, R.opt) * Math.max(0, f.profitY || 0);
    const S = game.stats.lawsVsFirms || (game.stats.lawsVsFirms = {});
    const k = c.gov, row = S[k] || (S[k] = { n: 0, against: 0 });
    row.n++;
    if (w < 0) row.against++;
  }
  if (!L || !c.leader) return;
  for (const f of c.firms) {
    const s = L.by[f.id];
    if (!s) continue;
    const v = firmLawView(c, f, R.cat, R.opt);
    // A firm that lobbied for a bill that passed, or against one that failed, won; otherwise it lost.
    const won = passed ? s > 0 : s < 0;
    if (passed || won) rememberDeed(game, f.ch, !won ? 'lawLost' : passed ? 'lawWon' : 'billBeaten', c.leader, Math.round((won ? 0.6 : -1) * FIRM_POLITICS.MEM_LAW * Math.min(1, Math.abs(v) * 2)));
    if (passed) firmLog(game, c, f, `${f.name} ${won ? 'wins' : 'loses'} its fight over "${LAW_CATS[R.cat].opts[R.opt].name}" (it spent ${fmtMoney(Math.abs(s) / 1e6)}).`, false);
  }
}

// The party a firm pays: the one closest to its owner's politics; the ruling party when the owner
// thinks well of the leader, the closest party in opposition when they think ill of them.
function firmParty(c, f) {
  const P = (c.parties || []).filter(p => p.id !== 'state');
  if (P.length < 2) return null;
  const op = f.ch.opL || 0, ruling = c.rulingParty;
  const coal = new Set([ruling, ...((c.coalition && c.coalition.partners) || []).map(p => p.id)]);
  let best = null, bd = Infinity;
  for (const p of P) {
    let d = ideoDist(f.ch.ideo, p);
    if (op > 20 && p.id === ruling) d -= 0.3;
    if (op < -20 && coal.has(p.id)) d += 0.6;
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

// In the year before an election, firms pay parties. The money buys a campaign (party workers,
// posters, meetings): the party's boost, with diminishing returns, as the papers' coverage does.
function firmDonate(game, c, F) {
  const g = GOVS[c.gov];
  if (g.elections !== 'free' || c.nextElection == null || c.nextElection - game.month > FIRM_POLITICS.CAMPAIGN || c.emergency) return;
  const by = {};
  let spent = 0;
  for (const f of F) {
    if (!(f.cash > 0) || !(f.profitY > 0)) continue;
    const p = firmParty(c, f);
    if (!p) continue;
    const amt = Math.round(Math.min(f.cash * 0.25, perYear(f.profitY * (FIRM_POLITICS.DONATE[f.ch.bizGoal] || 0.03)) * (f.ch.bizGoal === 'cause' || Math.abs(f.ch.opL || 0) > 30 ? 1.5 : 1)));
    if (amt <= 0) continue;
    f.cash -= amt;
    f.donated = (f.donated || 0) + amt;
    f.party = p.id;
    by[p.id] = (by[p.id] || 0) + amt;
    spent += amt;
  }
  if (!spent) return;
  c.econ.investPool += spent;
  const Y = firmGdpMoney(c);
  for (const id in by) {
    const p = c.parties.find(x => x.id === id);
    if (p) p.boost += perStep(FIRM_POLITICS.BOOST) * Math.tanh(annualize(by[id]) / Y / FIRM_POLITICS.DONATE_SCALE);
  }
  if (game.stats) game.stats.firmDonate = (game.stats.firmDonate || 0) + spent / Y;
}

// A firm buys a newspaper: a cause-driven owner, or one who thinks very well or very ill of the leader,
// buys a baron's paper when it has the cash. The baron is paid (his savings), stays on as editor, and
// the paper's slant and its attitude to the government follow its new owner (arena.js tickPress).
// A licensed press needs the government's leave, so only a friend of the leader can buy one.
function firmBuyPaper(game, c, F, rng) {
  if (!c.barons || !c.barons.length || typeof pressStrength !== 'function' || !pressStrength(c)) return;
  for (const f of F) {
    if (firmPaper(c, f)) continue;
    const op = f.ch.opL || 0;
    const wants = f.ch.bizGoal === 'cause' ? 1 : Math.abs(op) > 40 ? 0.5 : 0;
    if (!wants || !rng.chance(FIRM_POLITICS.PAPER_Q * wants)) continue;
    if (c.laws.press === 'licensed' && op < 10) continue;
    const free = c.barons.filter(b => b.firm == null);
    if (!free.length) return;
    // The paper whose readers it most wants to reach: the widest it can afford.
    const Y = firmGdpMoney(c);
    const b = free.filter(x => f.cash >= x.reach * FIRM_POLITICS.PAPER_COST * Y).sort((x, y) => y.reach - x.reach)[0];
    if (!b) continue;
    const price = Math.round(b.reach * FIRM_POLITICS.PAPER_COST * Y);
    f.cash -= price;
    c.econ.investPool += price;
    b.firm = f.id;
    firmLog(game, c, f, `${f.ch.name} of ${f.name} buys ${b.paper} for ${fmtMoney(price / 1e6)}.`, true);
    if (game.stats) game.stats.firmPapers = (game.stats.firmPapers || 0) + 1;
  }
}

function firmPaper(c, f) { return (c.barons || []).find(b => b.firm === f.id) || null; }

// A paper owned by a firm: its owner, or null when the firm is gone (the paper is free again).
function paperOwner(c, b) {
  if (b.firm == null) return null;
  return firmsOf(c).find(x => x.id === b.firm) || null;
}

// Papers whose owner firm is gone are free again (run in the firms' month, not from the interface).
function freeOrphanPapers(c) {
  for (const b of c.barons || []) if (b.firm != null && !firmsOf(c).some(x => x.id === b.firm)) delete b.firm;
}

// The jobs in the named firms' works, for the business group's clout (laws.js interestClout).
function firmCloutJobs(c) {
  if (!c.firms || !c.firms.length || !privateOwnersAllowed(c)) return 0;
  let j = 0;
  for (const f of c.firms) j += f.jobs || 0;
  return j * FIRM_POLITICS.CLOUT_JOBS;
}

// What the firms have spent on politics, for the interface: on the bill before the house, by firm.
function firmLobbyView(game, c) {
  const R = c.reform;
  if (!R || !R.lobby) return null;
  const rows = [];
  for (const id in R.lobby.by) {
    const f = firmsOf(c).find(x => x.id === +id);
    if (f) rows.push({ f, spent: R.lobby.by[id] });
  }
  rows.sort((a, b) => Math.abs(b.spent) - Math.abs(a.spent));
  return { for: R.lobby.for, against: R.lobby.against, sway: firmSway(game, c, R.cat, R.opt), rows };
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
