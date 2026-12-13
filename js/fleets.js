'use strict';
// Merchant fleets (ROADMAP 14o, "Real freight: goods that travel", step 3: capacity you build).
//
// Until now the sea leg of every lane was carried by the two port nations in proportion to their ports: shipping was
// a property of harbours. Here it is ships. Each nation's merchant fleet (E.fleet) is so many tons of hold, built in its
// own yards from steel, engines and timber (or timber, sailcloth and iron fittings in the age of sail) and the
// shipwrights' work, crewed by its seamen (bought as carriage, the 'transport' service, from its carriers, as before),
// fuelled with its coal and oil, and owned by its shipowners and its state line (E.fleet.stateT, the state's tons).
//
// Who carries what (each week's market, freight.js): a lane's sea leg is carried half by each end's own ships as far
// as its fleet can carry its nation's own sea trade (f, the flag's share), and the rest by the ships the world has to
// spare (the tramps), in proportion to the tons each fleet has beyond its own nation's trade. A nation without ships
// pays foreign carriers for all of it, in foreign currency (payments.js reads the trade balance); a nation with more
// ships than its trade earns it carrying for others. What the market pays a carrier is what its ships use: the crews'
// days at its prices, the coal and oil they burn at its prices, and the hull's hire: the wear of the ship and the
// return on what it cost (fleetHullBase), raised when the world's ships are short (congestion: the charter premium,
// fleetSea). The hire goes into the owners' fund (E.fleet.fund), which pays the yards for new ships; what the fund
// holds beyond its needs is paid out to the owners (the investment pool, and the state's fund for the state line).
//
// Ships wear out (FLEET.LIFE), are seized and sunk by blockaders (FLEET.CAPTURE) and taken with a conquered nation's
// ports; owners order more when the ships they have are full (their load above FLEET.TARGET), and every port nation's
// owners go into shipping when charter rates are high. The yards build as many tons at once as their slipways allow
// (port levels, FLEET.SLIPS) and take FLEET.MONTHS to launch a ship; what they buy is demand on the markets and their
// wages are building-site jobs (economy.js reads E.yardBuy and E.yardWage). The player can commission ships for the
// state line (orderShips) as any AI nation's ministry does, by the same rule.
//
// A new game (or an old save) starts with the port nations' boats carrying by their ports, as before, for its first
// FLEET.SEED_MONTHS; then each nation's fleet is set to the tons that carried what its ports carried (at FLEET.SEED
// load), and from then on the fleets carry it.
//
// E.fleet = { hulls (tons of hold), stateT (tons the state line owns), own (ton-km a month of its nation's own sea trade,
//   half of each sea lane it buys or sells on), carried (ton-km a month its ships carried), earn (hire earned, thousands
//   a month), fund (thousands), yard: [{ t (tons), cost, paid (thousands), st (state's share), m (month laid down) }],
//   built, worn, lost (sunk or seized), seized (taken as prizes), paidOut (thousands, all to owners) }
// game.fleetsSince: the month the fleets were first counted; game.fleetsOn: the month they took over (both saved).

const FLEET = {
  // What a ton of hold costs to build, in dollars at base prices, by FREIGHT.YEARS (a wooden sailing ship is cheaper
  // a ton than an iron or steel steamer with her engines), the share of it that is a steel hull, and the months on the stocks.
  COST:   [120, 150, 220, 200, 180],
  STEEL:  [0,   0.15, 0.85, 1,  1],
  MONTHS: [8,   10,  12,  12,  10],
  // The share of a ship's cost that is the shipwrights' wages (the rest is bought: below).
  WAGE: 0.45,
  // What the yards buy for each dollar of a ship, by kind of hull (the shares add up to 1 − WAGE).
  GOODS_STEEL: { steel: 0.3, tools: 0.17, lumber: 0.05, chemicals: 0.03 },  // plates and frames, engines and winches, decks, paint
  GOODS_WOOD:  { lumber: 0.3, timber: 0.1, cloth: 0.1, tools: 0.05 },       // planking and frames, masts and spars, sails, iron fittings
  LIFE: 25,         // years a ship sails before she is broken up
  RETURN: 0.06,     // what owners want a year on what a ship cost, beside her wear
  UTIL: 0.6,        // the share of a ship's days she is under way loaded (the rest in port and sailing back light)
  TARGET: 0.8,      // owners order ships when their ships are fuller than this
  SEED: 0.75,       // the load the fleets are set to when they take over
  SEED_MONTHS: 3,   // months of the ports' boats before the fleets take over
  PREMIUM_E: 3,     // the charter premium: the hire rises as (world load / TARGET) to this power...
  PREMIUM_MAX: 5,   // ...up to this many times the hire
  OWN_PULL: 0.25,   // when the hire runs above itself, a port nation's owners build toward this share of its own trade per unit of premium
  SLIPS: 1.5,       // ships of the era's hold on the stocks at once, per port level (fewer left ships short for years: see ROADMAP)
  DEPOSIT: 0.25,    // owners lay a ship down only with this share of her cost in the fund
  RESERVE_MONTHS: 12, // the fund keeps this many months of the hire for what it owes; the rest goes to the owners
  PAYOUT: 0.1,      // a month, of what the fund holds beyond that
  CAPTURE: 0.03,    // a month, the share of a blockaded nation's ships seized or sunk at a blockade of full strength
  PRIZE: 0.5,       // of those, the share taken as prizes into the blockaders' fleets (the rest sunk)
  SEIZE: 0.5,       // a conquered nation's ships in its ports taken by the conqueror (the rest escape or are scuttled)
  AI_SHARE: 0.35,   // a ministry commissions ships when foreign hulls carry more than this share of its own sea trade...
  AI_COST: 0.02,    // ...and the state's fund holds this many times their cost per point of GDP a month, at most
};

function fleetEra(key, year) {
  const Y = FREIGHT.YEARS, v = FLEET[key];
  if (year <= Y[0]) return v[0];
  for (let i = 1; i < Y.length; i++) if (year <= Y[i]) { const u = (year - Y[i - 1]) / (Y[i] - Y[i - 1]); return v[i - 1] + (v[i] - v[i - 1]) * u; }
  return v[v.length - 1];
}

// Ton-kilometres a ton of hold carries in a month: her speed under way, the days of a month, the share of them loaded.
function fleetCapPerTon(era) { return era.seaKmd * FREIGHT_MONTH_DAYS * FLEET.UTIL; }

// A ship's hire a ton-kilometre at base prices, with no premium: her wear and the owners' return on her cost, a day,
// spread over the kilometres she carries a ton loaded in a day.
function fleetHullBase(year, era) {
  const perDay = fleetEra('COST', year) * (1 / FLEET.LIFE + FLEET.RETURN) / yearlyOf(FREIGHT_MONTH_DAYS);
  return perDay / Math.max(1, era.seaKmd * FLEET.UTIL);
}

// What a yard buys for each dollar of a ship this year.
function fleetGoods(year) {
  const s = fleetEra('STEEL', year), out = {};
  for (const g in FLEET.GOODS_STEEL) out[g] = (out[g] || 0) + s * FLEET.GOODS_STEEL[g];
  for (const g in FLEET.GOODS_WOOD) out[g] = (out[g] || 0) + (1 - s) * FLEET.GOODS_WOOD[g];
  return out;
}

// A ship's cost against base at a nation's prices: the shipwrights' wages at base, the materials at its prices.
function fleetCostIx(c, year) {
  const P = c && c.econ && c.econ.prices, G = fleetGoods(year);
  let v = FLEET.WAGE;
  for (const g in G) v += G[g] * (P && P[g] > 0 ? P[g] / GOODS[g].base : 1);
  return v;
}

// A ton of hold's cost to build at a nation's yards, in thousands (the budget's money).
function fleetTonCost(c, year) { return fleetEra('COST', year) * fleetCostIx(c, year) / 1000; }

function newFleet() { return { hulls: 0, stateT: 0, own: 0, carried: 0, earn: 0, fund: 0, yard: [], built: 0, worn: 0, lost: 0, seized: 0, paidOut: 0 }; }
function fleetOf(c) { return (c && c.econ && c.econ.fleet) || null; }

// The share of a nation's carriers (its haulage) the state owns: the state line's share of the ships it starts with.
function fleetStateShare(game, c) {
  let st = 0, all = 0;
  for (const p of c._provs || game.world.provinces) {
    if (p.owner !== c.id) continue;
    for (const b of p.buildings) if (b.t === 'haulage') { st += b.stateLvl || 0; all += b.level; }
  }
  return all > 0 ? st / all : 0;
}

// A nation's port levels it holds (its slipways and berths).
function fleetPorts(game, c) {
  let n = 0;
  for (const p of c._provs || game.world.provinces) if (p.owner === c.id && (p.port || 0) > 0 && (p.occ == null || p.occ === c.id)) n += p.port;
  return n;
}

// The blockades' hold on each nation's ships this month: the share of them that can still sail (1 free, 0 shut in).
function fleetLeak(game, n) {
  const leak = new Float64Array(n).fill(1);
  for (const b of game.blockades || []) if (b.on < n) leak[b.on] = Math.min(leak[b.on], 1 - b.t);
  return leak;
}

// ------------------------------------------------------------------ the world's sea carriage this week
// Who carries the sea legs and at what price a ton-kilometre, from the fleets as they stand (a pure function of
// the saved state). ixs: each nation's prices (freightPriceIx), or null to read them.
// Returns { on, n, capT, C (capacity, ton-km a month), D (own sea trade), f (own share carried by own ships),
//   c (dollars a ton-km at its prices, hire included), h (the hire alone), use, L (world load), m (premium),
//   tramps: [[nation, share]], cT, hT (the tramps' average price and hire) }.
function fleetSea(game, R, ixs) {
  const n = R.n, era = R.era, u = era.use.sea, on = game.fleetsOn != null;
  const capT = fleetCapPerTon(era), leak = fleetLeak(game, n);
  const C = new Float64Array(n), D = new Float64Array(n), f = new Float64Array(n), c = new Float64Array(n), h = new Float64Array(n);
  let sumC = 0, sumD = 0;
  for (let k = 0; k < n; k++) {
    const x = game.countries[k];
    if (!x || !x.alive) continue;
    const F = fleetOf(x);
    if (!F) continue;
    C[k] = Math.max(0, F.hulls) * capT * leak[k]; D[k] = Math.max(0, F.own);
    sumC += C[k]; sumD += D[k];
  }
  const L = sumC > 0 ? sumD / sumC : sumD > 0 ? Infinity : FLEET.TARGET;
  const m = on ? Math.min(FLEET.PREMIUM_MAX, Math.max(1, Math.pow(L / FLEET.TARGET, FLEET.PREMIUM_E))) : 1;
  const year = R.year, base = u.hull || 0;
  let sumS = 0;
  const S = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const x = game.countries[k];
    const ix = (ixs && ixs[k]) || freightPriceIx(x);
    // The hire at the owners' prices: a ship's cost there (its yards' materials at its prices) against base.
    const hk = base * m * (x && x.econ ? fleetCostIx(x, year) : 1);
    h[k] = hk;
    c[k] = u.crew * u.crewDay * ix[0] + u.coal * FREIGHT.PER_TON.coal * ix[1] + u.fuel * FREIGHT.PER_TON.fuel * ix[2] + hk;
    if (!on) continue;
    f[k] = D[k] > 0 ? Math.min(1, C[k] / D[k]) : 0;
    S[k] = Math.max(0, C[k] - D[k] * f[k]); sumS += S[k];
  }
  const tramps = [];
  let cT = 0, hT = 0;
  if (on && sumC > 0) {
    // The ships beyond their own nations' trade carry the rest; with none to spare, every fleet takes its share of it.
    for (let k = 0; k < n; k++) {
      const w = sumS > 1e-9 ? S[k] / sumS : C[k] / sumC;
      if (w > 0) { tramps.push([k, w]); cT += w * c[k]; hT += w * h[k]; }
    }
  }
  return { on, n, capT, C, D, f, c, h, use: u, L, m, tramps, cT, hT };
}

// Dollars a ton for a pair's sea leg (seller i, buyer j) at the carriers' prices: as fleetPay charges it.
function fleetSeaTon(S, r, i, j) {
  if (!S || !(r.seaKm > 0)) return 0;
  const split = r.seaSplit || [];
  const byPorts = () => { let v = 0; for (const [k, w] of split) v += w * S.c[k]; return v; };
  if (!S.on) return r.seaKm * byPorts();
  const a = 0.5 * S.f[i], b = 0.5 * S.f[j], rest = 1 - a - b;
  let v = a * S.c[i] + b * S.c[j];
  if (rest > 1e-12) v += rest * (S.tramps.length ? S.cT : byPorts());
  return r.seaKm * v;
}

// One carrier's part of a buyer's sea carriage, x ton-kilometres: paid at its prices, its crews bought as carriage,
// its coal and oil as goods, its hire into its owners' fund.
function fleetCarry(FX, j, k, x) {
  if (!(x > 0) || k < 0) return;
  const S = FX.sea, u = S.use, n = FX.n, v = x * S.c[k];
  FX.paid[j] += v; FX.pay[j * n + k] += v;
  if (k !== j) { FX.abroad[j] += v; FX.earned[k] += v; }
  FX.dT[k] += x * u.crew * u.crewDay / 1000 / GOODS.transport.base;
  FX.dCoal[k] += x * u.coal; FX.dFuel[k] += x * u.fuel;
  FX.hull[k] += x * S.h[k]; FX.carried[k] += x;
}

// The sea leg of tons carried from seller i to buyer j (freight.js books each pair through this).
function fleetPay(FX, i, j, r, tons) {
  const S = FX.sea, tkm = tons * r.seaKm;
  if (!(tkm > 0)) return;
  FX.own[i] += tkm / 2; FX.own[j] += tkm / 2;
  const split = r.seaSplit || [];
  if (!S.on) { for (const [k, w] of split) fleetCarry(FX, j, k, tkm * w); return; }
  const a = 0.5 * S.f[i], b = 0.5 * S.f[j], rest = 1 - a - b;
  fleetCarry(FX, j, i, tkm * a); fleetCarry(FX, j, j, tkm * b);
  if (rest > 1e-12) {
    // The tramps' share is settled once the week's trade is done (fleetClose), each tramp paid by its share.
    if (S.tramps.length) { FX.trampTkm += tkm * rest; FX.trampBy[j] += tkm * rest; }
    else for (const [k, w] of split) fleetCarry(FX, j, k, tkm * rest * w);
  }
}

// The week's sea carriage settled (start of freightClose): the tramps paid, and each fleet's books.
function fleetClose(FX, game, alive) {
  const S = FX.sea, n = FX.n;
  if (!S) return;
  if (FX.trampTkm > 0) for (let j = 0; j < n; j++) { const x = FX.trampBy[j]; if (x > 0) for (const [k, w] of S.tramps) fleetCarry(FX, j, k, x * w); }
  const k0 = smooth(0.3);
  for (const c of alive) {
    const id = c.id;
    if (id >= n) continue;
    const E = c.econ, F = E.fleet || (E.fleet = newFleet());
    F.own += (FX.own[id] - F.own) * k0;
    F.carried += (FX.carried[id] - F.carried) * k0;
    // The hire is the owners' money (thousands, like the budget).
    const hire = FX.hull[id] / 1000;
    F.earn += (hire - F.earn) * k0;
    F.fund += perStep(hire);
  }
  if (game.fleetsOn != null) return;
  // Before the fleets take over: the port nations' boats carry, and after a few months each nation's fleet is set to
  // the ships that carried what its boats carried.
  if (game.fleetsSince == null) game.fleetsSince = game.month;
  if (game.month - game.fleetsSince < FLEET.SEED_MONTHS) return;
  for (const c of alive) {
    const F = c.econ.fleet;
    if (!F) continue;
    F.hulls = F.carried / (S.capT * FLEET.SEED);
    F.stateT = F.hulls * fleetStateShare(game, c);
  }
  game.fleetsOn = game.month;
}

// ------------------------------------------------------------------ the month: ships worn, taken, built, paid for
function tickFleets(game) {
  if (game.fleetsOn == null || !game.world || !game.world.land) return;
  const R = typeof freightRates === 'function' ? freightRates(game) : null;
  if (!R) return;
  const year = R.year, era = R.era, S = fleetSea(game, R, null), capT = S.capT, hold = era.hold;
  const months = fleetEra('MONTHS', year), goods = fleetGoods(year);
  const blk = new Map();
  for (const b of game.blockades || []) { const o = blk.get(b.on); if (!o || b.t > o.t) blk.set(b.on, b); }
  for (const c of game.countries) {
    const E = c.econ;
    if (!c.alive || !E) continue;
    const F = E.fleet;
    E.yardBuy = null; E.yardWage = 0;
    if (!F) continue;
    const h0 = F.hulls;
    // Ships grow old and are broken up.
    const worn = F.hulls * perYear(1 / FLEET.LIFE);
    fleetLose(F, worn); F.worn += worn;
    // A blockade's cruisers seize or sink the ships that try the sea: prizes join the blockaders' fleets.
    const B = blk.get(c.id);
    if (B && F.hulls > 0) {
      const lost = F.hulls * perStep(FLEET.CAPTURE * B.t);
      fleetLose(F, lost); F.lost += lost;
      const by = (B.by || []).filter(id => game.countries[id] && game.countries[id].alive);
      const pw = by.map(id => (typeof seaPower === 'function' ? seaPower(game, game.countries[id]) : 1) || 0), tot = pw.reduce((a, x) => a + x, 0);
      by.forEach((id, i) => {
        const G = game.countries[id].econ.fleet || (game.countries[id].econ.fleet = newFleet());
        const t = lost * FLEET.PRIZE * (tot > 0 ? pw[i] / tot : 1 / by.length);
        G.hulls += t; G.seized += t; G.stateT += t; // prizes are condemned to the state
      });
      const ships = Math.floor((F.lost) / hold), before = Math.floor((F.lost - lost) / hold);
      if (ships > before && (c.id === game.player || by.includes(game.player)) && (F.newsM == null || game.month - F.newsM >= 3)) {
        F.newsM = game.month;
        logNews(game, `${listNames(by.map(id => game.countries[id].name))} ${by.length > 1 ? 'have' : 'has'} seized or sunk ${ships} of ${c.name}'s merchant ships since the war began; ${Math.round(F.hulls / hold)} are left.`, 'war', [c.id].concat(by));
      }
    }
    // The yards: each ship on the stocks is paid for month by month from the owners' fund, and launched when paid.
    const ports = fleetPorts(game, c);
    let spend = 0;
    if (ports > 0) {
      for (const o of F.yard) {
        const pay = Math.min(o.cost / months, o.cost - o.paid, Math.max(0, F.fund));
        if (!(pay > 0)) continue;
        F.fund -= pay; o.paid += pay; spend += pay;
      }
      const done = F.yard.filter(o => o.paid >= o.cost * 0.999);
      for (const o of done) {
        F.hulls += o.t; F.stateT += o.t * o.st; F.built += o.t;
        if (c.id === game.player && o.t >= hold * 0.5) logNews(game, `Our yards launch ${fleetShips(o.t, hold)} for ${o.st >= 0.5 ? 'the state line' : 'our shipowners'}: ${Math.round(o.t).toLocaleString('en-US')} tons of hold.`, 'economy', [c.id]);
      }
      if (done.length) F.yard = F.yard.filter(o => !done.includes(o));
    }
    if (spend > 0) {
      E.yardWage = spend * FLEET.WAGE;
      E.yardBuy = {};
      for (const g in goods) E.yardBuy[g] = spend * goods[g];
    }
    // The owners order ships when theirs are full (their load above TARGET) and to make up their wear; when charter
    // rates run high, a port nation's owners build toward carrying a share of its own trade.
    if (ports > 0) {
      const onStocks = F.yard.reduce((a, o) => a + o.t, 0), slips = ports * FLEET.SLIPS * hold;
      const load = h0 > 0 ? F.carried / (h0 * capT) : 0;
      let want = h0 * load / FLEET.TARGET + F.own * FLEET.OWN_PULL * Math.max(0, S.m - 1) / (capT * FLEET.TARGET);
      want += worn * months; // the wear while the new ships are on the stocks
      const cost = fleetTonCost(c, year);
      let t = Math.min(want - F.hulls - onStocks, slips - onStocks, Math.max(0, F.fund) / (cost * FLEET.DEPOSIT));
      if (t >= hold * 0.1) F.yard.push({ t, cost: t * cost, paid: 0, st: F.hulls > 0 ? Math.min(1, F.stateT / F.hulls) : fleetStateShare(game, c), m: game.month });
      // A ministry with its trade in foreign hulls commissions ships for the state line (the player does it by hand).
      if (c.id !== game.player) fleetMinistry(game, c, F, S, capT, hold, cost, slips);
    }
    // What the fund holds beyond what it owes and a year of hire is paid out to the owners: the state line's share to
    // the state's fund, the rest to the investment pool.
    const owed = F.yard.reduce((a, o) => a + o.cost - o.paid, 0), reserve = owed + Math.max(0, F.earn) * FLEET.RESERVE_MONTHS;
    if (F.fund > reserve) {
      const out = (F.fund - reserve) * smooth(FLEET.PAYOUT), st = F.hulls > 0 ? Math.min(1, F.stateT / F.hulls) : 0;
      F.fund -= out; F.paidOut += out;
      E.statePool = (E.statePool || 0) + out * st;
      E.investPool = (E.investPool || 0) + out * (1 - st);
    }
  }
}

function fleetLose(F, t) {
  if (!(t > 0) || !(F.hulls > 0)) return;
  const k = Math.max(0, 1 - t / F.hulls);
  F.hulls *= k; F.stateT *= k;
}

function fleetShips(t, hold) { const n = Math.max(1, Math.round(t / hold)); return n === 1 ? 'a ship' : n + ' ships'; }

// An AI ministry's rule (the player has the same button): once a year, when foreign ships carry more than AI_SHARE of
// its own sea trade, the charter rate runs above the plain hire, and the state's fund can pay, it commissions ships
// for the state line, up to its slipways.
function fleetMinistry(game, c, F, S, capT, hold, cost, slips) {
  if ((game.month + c.id) % yearlyOf(1) !== 0 || !(F.own > 0) || S.m <= 1.05) return;
  const id = c.id, ownShare = S.on && id < S.n ? S.f[id] : 0;
  if (ownShare >= 1 - FLEET.AI_SHARE) return;
  const E = c.econ, onStocks = F.yard.reduce((a, o) => a + o.t, 0);
  const t = Math.min(F.own * (1 - FLEET.AI_SHARE - ownShare) / (capT * FLEET.TARGET), slips - onStocks, hold * 2);
  if (!(t >= hold * 0.5)) return;
  const total = t * cost;
  if (!(E.statePool > total) || total > (E.gdpM || 0) * FLEET.AI_COST) return;
  E.statePool -= total;
  F.fund += total;
  F.yard.push({ t, cost: total, paid: 0, st: 1, m: game.month });
}

// A conquered nation's ships in its ports are taken by the conqueror (eliminateCountry, sim.js).
function fleetAbsorb(by, c) {
  const F = fleetOf(c);
  if (!F) return;
  if (by && by.alive && by.econ) {
    const G = by.econ.fleet || (by.econ.fleet = newFleet()), t = F.hulls * FLEET.SEIZE;
    G.hulls += t; G.stateT += t * (F.hulls > 0 ? F.stateT / F.hulls : 0); G.seized += t;
    G.fund += Math.max(0, F.fund) * FLEET.SEIZE;
  }
  c.econ.fleet = null;
}

// ------------------------------------------------------------------ for the interface
// A nation's fleet as the trade screen shows it.
function fleetView(game, c) {
  const F = fleetOf(c);
  if (!F || !c.alive) return null;
  const R = typeof freightRates === 'function' ? freightRates(game) : null;
  if (!R) return null;
  const S = fleetSea(game, R, null), era = R.era, hold = era.hold, year = R.year;
  const cap = F.hulls * S.capT, id = c.id;
  const seamen = (F.hulls / hold) * freightEra('CREW_SEA', year);
  const ports = fleetPorts(game, c), cost = fleetTonCost(c, year);
  return {
    on: S.on, hulls: F.hulls, ships: F.hulls / hold, hold, seamen, stateShare: F.hulls > 0 ? Math.min(1, F.stateT / F.hulls) : 0,
    load: cap > 0 ? F.carried / cap : 0, ownShare: S.on && id < S.n ? S.f[id] : 0, own: F.own, carried: F.carried,
    forOthers: Math.max(0, F.carried - (S.on && id < S.n ? S.f[id] * F.own : 0)),
    stocks: F.yard.reduce((a, o) => a + o.t, 0), yard: F.yard.length, slips: ports * FLEET.SLIPS * hold, ports,
    fund: F.fund, earn: F.earn, built: F.built, lost: F.lost, seized: F.seized, worn: F.worn,
    worldLoad: S.L, premium: S.m, shipCost: cost * hold, months: fleetEra('MONTHS', year), steel: fleetEra('STEEL', year),
  };
}

// The world's merchant fleets, largest first: [{ id, hulls, share }].
function worldFleets(game) {
  const out = [];
  let tot = 0;
  for (const c of game.countries) { const F = c.alive && fleetOf(c); if (F && F.hulls > 0) { out.push({ id: c.id, hulls: F.hulls }); tot += F.hulls; } }
  for (const x of out) x.share = tot > 0 ? x.hulls / tot : 0;
  return out.sort((a, b) => b.hulls - a.hulls || a.id - b.id);
}

// The player commissions ships for the state line: paid up front from the state investment fund, then the treasury
// while it can still borrow, into the line's fund, which pays the yards as they build.
function orderShips(game, n) {
  const c = game.countries[game.player];
  if (!c || !c.alive) return { ok: false, msg: 'No nation.' };
  if (game.fleetsOn == null) return { ok: false, msg: 'The merchant fleets are still being counted: try again in a few months.' };
  const R = freightRates(game);
  if (!R) return { ok: false, msg: 'No sea to sail.' };
  const year = R.year, hold = R.era.hold, ports = fleetPorts(game, c);
  if (!ports) return { ok: false, msg: 'We have no port to build ships in.' };
  const E = c.econ, F = E.fleet || (E.fleet = newFleet());
  const ships = Math.max(1, Math.round(+n || 1)), onStocks = F.yard.reduce((a, o) => a + o.t, 0), slips = ports * FLEET.SLIPS * hold;
  const t = Math.min(ships * hold, slips - onStocks);
  if (t < hold * 0.5) return { ok: false, msg: `Our slipways are full: ${fleetShips(onStocks, hold)} on the stocks. More ports give more room.` };
  const cost = t * fleetTonCost(c, year);
  const f = queueFunding(game, c, cost);
  if (!f.ok) return { ok: false, msg: `We cannot pay for it now (${fmtMoney(f.short)} short).` };
  E.statePool -= f.fromPool;
  if (typeof adjustTreasury === 'function') adjustTreasury(game, c, -f.fromTreasury);
  else c.treasury -= f.fromTreasury;
  F.fund += cost;
  F.yard.push({ t, cost, paid: 0, st: 1, m: game.month });
  return { ok: true, msg: `The state line lays down ${fleetShips(t, hold)} (${Math.round(t).toLocaleString('en-US')} tons of hold, ${fmtMoney(cost / 1e6)}). Our yards launch them in about ${Math.round(fleetEra('MONTHS', year))} months.` };
}
