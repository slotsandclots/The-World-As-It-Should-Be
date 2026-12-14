'use strict';
// Embargoes, trade agreements and blockades (ROADMAP "Deeper diplomacy and trade", step 4).
//
// The world market clears as pools (economy.js, clearMarkets): each economic bloc first, then the world.
// A pool has no idea who sells to whom, so on its own it cannot stop one nation's goods from reaching
// another. This file gives the pool that idea: when any pair of nations cannot (or would rather) trade, the
// pool's goods are shared out seller by seller and buyer by buyer (`tradeAllocate`), so that
//   - an embargo stops a good between two named nations, one way: the embargoer refuses to sell it to the
//     target (or to buy it from it). The target buys from whoever else has some to spare, at the price that
//     scarcity sets, or goes without; the embargoer's exporters lose the market and sell elsewhere if they can.
//   - nations at war do not trade with each other at all.
//   - a blockade at war closes the sea to the blockaded nation's trade, both ways: only blockade runners get
//     through (a share that falls the stronger the blockading side is at sea), while goods that can travel
//     overland, by rail or road through land the blockaders do not hold, still arrive.
//   - a trade agreement halves the tariff each partner charges on the other's goods, so their buyers lean
//     toward each other's sellers (trade diversion), pay less for what they buy from each other, and the
//     treasuries give up that part of their tariff income.
// When nothing restricts or favours a good, the pool clears exactly as before (fast path in clearMarkets).
//
// game.embargoes = [{ by, on, g, dir: 'sell'|'buy', m (from), v0 (monthly value of the trade it stopped,
//                     billions at world prices), bloc (the nation that asked its bloc, or null) }]
// game.blockades = [{ w (war id), by: [blockading ids], on, t (share of sea trade stopped), m, land: [ids
//                     reachable overland], via: [the straits its sea trade passed] }]   (worked out monthly)
// Both are saved. The pair table the market reads is worked out from them, the wars and the agreements
// whenever the market clears (tradeAccess), and the pairs actually traded are handed to tradeflows.js.
//
// The AI embargoes rivals who lean on it for a good (rule 6: the same action, the same costs and waits as the
// player), asks its bloc to join, lifts an embargo once relations mend, and blockades whenever its side is the
// stronger at sea. Simulation only: DOM-free.

const EMBARGO = {
  DEAL_CUT: 0.5,     // a trade agreement halves the tariff each partner charges on the other's goods
  REL_HIT: 20,       // relations lost with the target at once (and the grudge it remembers, chronicle.js)
  AI_REL: -40,       // the AI embargoes only a nation it is on these terms with, or has claims on
  AI_LEAN: 0.35,     // ... that buys at least this share of its imports of the good from it
  AI_COST: 0.25,     // ... where that market is at most this share of the embargoer's own exports of the good
  AI_RATE: 0.1,      // chance a year that an AI acts on such a rival and good
  AI_MAX: 1,         // embargoes an AI nation starts and keeps at once (bloc partners who joined one aside)
  MIN_MONTHS: 12,    // an embargo stands at least a year before the AI weighs lifting it
  LIFT_REL: -5,      // the AI lifts an embargo once relations have mended this far ...
  LIFT_RATE: 0.5,    // ... with this chance a year
  TIRE_YEARS: 5,     // after this many years an embargo that has not mended matters wears on its exporters ...
  TIRE_RATE: 0.15,   // ... and is lifted with this chance a year
  BLOC_REL: 0,       // a bloc partner joins an embargo against a nation it is on worse terms with than this
  BLOC_ASKER: 25,    // ... asked by a nation it is on better terms with than this
  BLOCKADE_EDGE: 1.25, // a side blockades an enemy whose side it outweighs at sea by this much
  BLOCKADE_HOLD: 1.05, // ... and keeps it up while it still outweighs it by this much
  BLOCKADE_MAX: 0.9, // runners always get some through
  // Goods a government thinks worth denying a rival: fuel for its works, metal and arms for its army, its bread.
  STRATEGIC: { oil: 1, fuel: 1, coal: 1, steel: 1, iron: 1, smallArms: 1, ammunition: 1, artillery: 1, explosives: 1, chemicals: 1, tools: 1, grain: 1 },
};

function embargoList(game) { return game.embargoes || (game.embargoes = []); }

// The embargo by `by` on `on` for good g (either way, or the one way asked), or null.
function findEmbargo(game, by, on, g, dir) {
  for (const e of game.embargoes || []) if (e.by === by && e.on === on && e.g === g && (!dir || e.dir === dir)) return e;
  return null;
}
function embargoesBy(game, id) { return (game.embargoes || []).filter(e => e.by === id); }
function embargoesOn(game, id) { return (game.embargoes || []).filter(e => e.on === id); }

// ------------------------------------------------------------------ sea power (until navies exist)
// Navies are not modelled yet (Milestone 5). Until they are, a nation's strength at sea is read from what a navy
// is built from and based at: its harbours and ports (the berths, yards and coaling stations warships need; port
// levels it still holds), times the guns and shells its army holds (arsenal.js; the ships would carry them), times its technology (0.6 + 0.4√tech, as the army's). A side's sea
// power is the sum over its nations. So a great trading nation that arms outweighs a landlocked or unarmed one.
function seaPower(game, c) {
  if (!c || !c.alive || !c.econ) return 0;
  let ports = 0;
  for (const p of game.world.provinces) if (p.owner === c.id && (p.port || 0) > 0 && (p.occ == null || p.occ === c.id)) ports += p.port;
  if (!ports) return 0;
  // The guns and shells it holds (arsenal.js), at their base prices: what the ships would carry.
  const E = c.econ, A = typeof arsenalOf === 'function' ? arsenalOf(c) : null;
  const arms = A ? (A.artillery * GOODS.artillery.base + A.ammunition * GOODS.ammunition.base) / 1000 : 0;
  return ports * arms * (0.6 + 0.4 * Math.sqrt(Math.max(0, E.tech || 0)));
}

// The owners a nation reaches overland without crossing land its enemies hold (`hostile`: a Set of ids).
function landReach(game, c, hostile) {
  const provs = game.world.provinces, seen = new Uint8Array(provs.length), out = new Set(), q = [];
  for (const p of provs) if (p.owner === c.id) { seen[p.id] = 1; q.push(p.id); }
  for (let i = 0; i < q.length; i++) {
    const p = provs[q[i]];
    for (const n of p.neighbors || []) {
      if (seen[n]) continue;
      seen[n] = 1;
      const o = provs[n];
      if (!o || o.owner < 0) continue;
      const ctl = o.occ != null ? o.occ : o.owner;
      if (hostile.has(ctl) || hostile.has(o.owner)) continue;
      out.add(o.owner);
      q.push(n);
    }
  }
  out.delete(c.id);
  return out;
}

// Each month: which enemies each side of each war can blockade, and how tightly.
function tickBlockades(game) {
  const before = new Map();
  for (const b of game.blockades || []) before.set(b.w + ':' + b.on, b);
  const out = [], power = new Map();
  const sp = id => { if (!power.has(id)) power.set(id, seaPower(game, game.countries[id])); return power.get(id); };
  for (const w of game.wars || []) {
    for (const [side, other] of [[w.a, w.b], [w.b, w.a]]) {
      const mine = side.filter(id => game.countries[id] && game.countries[id].alive);
      const theirs = other.filter(id => game.countries[id] && game.countries[id].alive);
      if (!mine.length || !theirs.length) continue;
      const P = mine.reduce((s, id) => s + sp(id), 0), Q = theirs.reduce((s, id) => s + sp(id), 0);
      if (!(P > 0) || P < Q * EMBARGO.BLOCKADE_HOLD) continue;
      const t = clamp(1 - Q / P, 0, EMBARGO.BLOCKADE_MAX);
      const hostile = new Set(mine);
      for (const id of theirs) {
        const c = game.countries[id];
        const key = w.id + ':' + id, old = before.get(key);
        // A blockade is begun only with a clear edge at sea, and held while the edge lasts.
        if (!old && P < Q * EMBARGO.BLOCKADE_EDGE) continue;
        const F = typeof freightOf === 'function' ? freightOf(game, id) : null;
        const rec = { w: w.id, by: mine.filter(x => sp(x) > 0), on: id, t: +t.toFixed(3), m: old ? old.m : game.month,
          land: [...landReach(game, c, hostile)].sort((x, y) => x - y), via: old && old.via && old.via.length ? old.via : F ? F.straits.slice(0, 2).map(s => s.name) : [] };
        out.push(rec);
        if (!old) {
          const by = rec.by.map(x => game.countries[x].name);
          logNews(game, `${listNames(by)} blockade${by.length > 1 ? '' : 's'} ${c.name}'s ports${rec.via.length ? ` and the sea lanes through ${listNames(rec.via)}` : ''}: ${Math.round(t * 100)}% of its sea trade is stopped, only what comes overland gets through freely.`, 'war', [id].concat(rec.by));
          if (id === game.player) notify(game, 'Blockade', `${listNames(by)} ${by.length > 1 ? 'have' : 'has'} the stronger fleet${by.length > 1 ? 's' : ''} and close${by.length > 1 ? '' : 's'} the sea to us: about ${Math.round(t * 100)}% of the goods we buy and sell by sea are stopped. What can come overland still arrives. Watch fuel, grain and steel on the Trade screen.`);
          if (game.stats) game.stats.blockades = (game.stats.blockades || 0) + 1;
          w.blockaded = w.blockaded || {};
          w.blockaded[id] = (w.blockaded[id] || 0) + 1;
        }
      }
    }
  }
  for (const [key, b] of before) {
    if (out.some(x => x.w + ':' + x.on === key)) continue;
    const c = game.countries[b.on];
    if (c && c.alive && (game.wars || []).some(w => w.id === b.w)) logNews(game, `The blockade of ${c.name} is lifted: its enemies no longer hold the sea.`, 'war', [b.on]);
  }
  game.blockades = out;
}

// ------------------------------------------------------------------ the pair table the market reads
// X = { all: Map(buyer → Map(seller → 0)) for every good (war), good: { g: Map(buyer → Map(seller → 0)) },
//       block: Map(id → { leak, land: Set }), deal: Map('buyer:seller' → the share of the buyer's tariff waived),
//       why (for the interface) }; null when nothing applies. A trade agreement waives half each way (DEAL_CUT); a loan's
//       open door waives the borrower's whole tariff on its lender's goods (loanterms.js), and so do a peace treaty's
//       open ports on the victor's goods (treaties.js).
function tradeAccess(game) {
  const all = new Map(), good = {}, block = new Map(), deal = new Map();
  const cut = (M, b, s) => { let m = M.get(b); if (!m) M.set(b, m = new Map()); m.set(s, 0); };
  const alive = id => game.countries[id] && game.countries[id].alive;
  for (const w of game.wars || []) {
    for (const x of w.a) for (const y of w.b) {
      if (x === y || !alive(x) || !alive(y)) continue;
      cut(all, x, y); cut(all, y, x);
    }
  }
  for (const e of game.embargoes || []) {
    if (e.m > game.month || !alive(e.by) || !alive(e.on)) continue;
    const M = good[e.g] || (good[e.g] = new Map());
    if (e.dir === 'buy') cut(M, e.by, e.on); else cut(M, e.on, e.by);
  }
  for (const b of game.blockades || []) {
    if (!alive(b.on)) continue;
    const prev = block.get(b.on), leak = 1 - b.t;
    // Blockaded by two wars at once: the tighter one holds, and only land open to both stays open.
    if (prev) { prev.leak = Math.min(prev.leak, leak); for (const id of [...prev.land]) if (!b.land.includes(id)) prev.land.delete(id); }
    else block.set(b.on, { leak, land: new Set(b.land) });
  }
  for (const c of game.countries) {
    if (!c.alive || !c.trade) continue;
    for (const o of c.trade) if (alive(o)) deal.set(c.id + ':' + o, EMBARGO.DEAL_CUT);
  }
  if (typeof openDoorPairs === 'function') for (const k of openDoorPairs(game)) deal.set(k, 1);
  // Open ports under a peace treaty (treaties.js): the loser waives its whole tariff on the victor's goods.
  if (typeof treatyTariffCuts === 'function') for (const [b, s, k] of treatyTariffCuts(game)) {
    if (!alive(b) || !alive(s)) continue;
    const key = b + ':' + s;
    deal.set(key, Math.max(k, deal.get(key) || 0));
  }
  if (!all.size && !Object.keys(good).length && !block.size && !deal.size) return null;
  return { all, good, block, deal };
}
// Can seller s sell good g to buyer b? 0 or 1 (wars and embargoes).
function accessOf(X, s, b, g) {
  const m1 = X.all.get(b);
  if (m1 && m1.has(s)) return 0;
  const G = X.good[g], m2 = G && G.get(b);
  if (m2 && m2.has(s)) return 0;
  return 1;
}
// The share of buyer b's tariff waived on seller s's goods: a trade agreement's DEAL_CUT, a loan's open door or a
// treaty's open ports (all of it), or 0.
function dealCutOf(X, b, s) {
  return X && X.deal ? X.deal.get(b + ':' + s) || 0 : 0;
}
// Does anything restrict or favour good g in this pool?
function accessTouches(X, g, ids) {
  if (!X) return false;
  if (X.deal.size && !ids) return true;
  const has = id => X.all.has(id) || X.block.has(id) || (X.good[g] && X.good[g].has(id));
  if (ids) return ids.some(has);
  return X.all.size > 0 || X.block.size > 0 || !!X.good[g];
}

// Share a pool among its sellers and buyers, pair by pair.
//   sellers: [[id, goods to spare, price advantage]]; buyers: [[id, what it would buy, its tariff]]
//   tariffs: true for the world market (agreements favour partners), false inside a bloc
// Each pass, every buyer spreads what it still wants over the sellers it can reach, by what each has left and its
// price advantage (and, with an agreement, the tariff it saves); a seller asked for more than it has sells what it
// has, shared in proportion; the next pass sends what was not met to the others. A blockaded buyer gets at most the
// blockade runners' share of its want by sea; a blockaded seller sells at most that share of its goods by sea.
// Unrestricted, this gives the pool's own answer: every buyer its share, every seller by its advantage.
// Returns { sold: Map(id → q), got: Map(id → q), deal: Map(id → q bought from partners, weighed by the share of the
//           tariff waived on it), pairs: [[s, b, q]],
//           reach: Map(buyer → share of the pool's goods it could reach) }.
function tradeAllocate(X, g, sellers, buyers, tariffs, FX, gi, wp) {
  const ns = sellers.length, nb = buyers.length;
  const remCap = sellers.map(s => s[1]), remNeed = buyers.map(b => b[1]);
  const flow = new Float64Array(ns * nb), seaB = buyers.map(b => (X.block.get(b[0]) || { leak: 1 }).leak * b[1]);
  const seaS = sellers.map(s => (X.block.get(s[0]) || { leak: 1 }).leak * s[1]);
  // Pair weights that do not change between passes: reachable or not, by sea past a blockade or not, the tariff saved,
  // and (with real freight) the route's landed cost weight.
  const wt = new Float64Array(ns * nb), sea = new Uint8Array(ns * nb), reach = new Map();
  const fTpu = FX ? freightTonsPerUnit(gi) / 1000 : 0, fWp = FX ? Math.max(1e-9, wp || GOODS[g].base) : 1;
  let capAll = 0;
  for (const s of sellers) capAll += s[1];
  for (let j = 0; j < nb; j++) {
    const b = buyers[j][0], Bb = X.block.get(b), t = tariffs ? buyers[j][2] || 0 : 0;
    let r = 0;
    for (let i = 0; i < ns; i++) {
      const s = sellers[i][0];
      if (s === b || !accessOf(X, s, b, g)) continue;
      if (FX && FX.ton[s * FX.n + b] < 0) continue;
      const Bs = X.block.get(s);
      const bySea = (Bb && !Bb.land.has(s) ? 1 : 0) | (Bs && !Bs.land.has(b) ? 2 : 0);
      sea[i * nb + j] = bySea;
      const dc = tariffs && t > 0 ? dealCutOf(X, b, s) : 0;
      const pref = dc > 0 ? (1 + t) / (1 + t * (1 - dc)) : 1;
      const fw = FX ? freightLandWeight(FX, s, b, fTpu, fWp) : 1;
      wt[i * nb + j] = sellers[i][2] * pref * fw;
      r += sellers[i][1] * (bySea ? Math.min(1, (Bb && bySea & 1 ? Bb.leak : 1) * (Bs && bySea & 2 ? Bs.leak : 1)) : 1);
    }
    reach.set(b, capAll > 0 ? r / capAll : 1);
  }
  const req = new Float64Array(ns * nb), reqS = new Float64Array(ns), seaReqB = new Float64Array(nb), seaReqS = new Float64Array(ns);
  let total = 0;
  for (const n of remNeed) total += n;
  for (let pass = 0; pass < 16; pass++) {
    req.fill(0); reqS.fill(0); seaReqB.fill(0); seaReqS.fill(0);
    let asked = 0;
    for (let j = 0; j < nb; j++) {
      if (!(remNeed[j] > 1e-12)) continue;
      let W = 0;
      for (let i = 0; i < ns; i++) {
        const k = i * nb + j;
        if (!(wt[k] > 0) || !(remCap[i] > 1e-12)) continue;
        const sb = sea[k];
        if ((sb & 1 && !(seaB[j] > 1e-12)) || (sb & 2 && !(seaS[i] > 1e-12))) continue;
        W += remCap[i] * wt[k];
      }
      if (!(W > 0)) continue;
      for (let i = 0; i < ns; i++) {
        const k = i * nb + j;
        if (!(wt[k] > 0) || !(remCap[i] > 1e-12)) continue;
        const sb = sea[k];
        if ((sb & 1 && !(seaB[j] > 1e-12)) || (sb & 2 && !(seaS[i] > 1e-12))) continue;
        const r = remNeed[j] * remCap[i] * wt[k] / W;
        req[k] = r; reqS[i] += r; asked += r;
        if (sb & 1) seaReqB[j] += r;
        if (sb & 2) seaReqS[i] += r;
      }
    }
    if (!(asked > 1e-12)) break;
    // The blockades' quotas, then each seller's goods.
    for (let j = 0; j < nb; j++) if (seaReqB[j] > seaB[j]) { const k = seaB[j] / seaReqB[j]; for (let i = 0; i < ns; i++) if (sea[i * nb + j] & 1) { const q = req[i * nb + j]; reqS[i] -= q * (1 - k); if (sea[i * nb + j] & 2) seaReqS[i] -= q * (1 - k); req[i * nb + j] = q * k; } }
    for (let i = 0; i < ns; i++) if (seaReqS[i] > seaS[i]) { const k = seaS[i] / seaReqS[i]; for (let j = 0; j < nb; j++) if (sea[i * nb + j] & 2) { const q = req[i * nb + j]; reqS[i] -= q * (1 - k); req[i * nb + j] = q * k; } }
    let moved = 0;
    for (let i = 0; i < ns; i++) {
      if (!(reqS[i] > 0)) continue;
      const k = reqS[i] > remCap[i] ? remCap[i] / reqS[i] : 1;
      for (let j = 0; j < nb; j++) {
        const x = i * nb + j, q = req[x] * k;
        if (!(q > 0)) continue;
        flow[x] += q; remNeed[j] -= q; moved += q;
        if (sea[x] & 1) seaB[j] -= q;
        if (sea[x] & 2) seaS[i] -= q;
      }
      remCap[i] -= reqS[i] * k;
    }
    if (!(moved > total * 1e-9)) break;
  }
  const sold = new Map(), got = new Map(), dealQ = new Map(), pairs = [];
  for (let i = 0; i < ns; i++) sold.set(sellers[i][0], 0);
  for (let j = 0; j < nb; j++) { got.set(buyers[j][0], 0); dealQ.set(buyers[j][0], 0); }
  for (let i = 0; i < ns; i++) for (let j = 0; j < nb; j++) {
    const q = flow[i * nb + j];
    if (!(q > 0)) continue;
    const s = sellers[i][0], b = buyers[j][0];
    sold.set(s, sold.get(s) + q); got.set(b, got.get(b) + q);
    if (tariffs) { const dc = dealCutOf(X, b, s); if (dc > 0) dealQ.set(b, dealQ.get(b) + q * dc); }
    pairs.push([s, b, q]);
  }
  return { sold, got, deal: dealQ, pairs, reach };
}

// The pairs the market traded this step, for tradeflows.js (transient: outside the game state).
const _TRADE_PAIRS = typeof WeakMap === 'function' ? new WeakMap() : null;
function notePairs(game, kind, gi, pairs) {
  if (!_TRADE_PAIRS) return;
  let P = _TRADE_PAIRS.get(game);
  const key = game.month * 10 + (game.week || 0);
  if (!P || P.key !== key) { P = { key, bloc: {}, world: {} }; _TRADE_PAIRS.set(game, P); }
  const T = P[kind];
  T[gi] = (T[gi] || []).concat(pairs);
}
// The pairs for good gi, this step: { bloc: [[s, b, q]] | undefined, world: ... } or null.
function tradePairsNow(game, gi) {
  const P = _TRADE_PAIRS && _TRADE_PAIRS.get(game);
  if (!P || P.key !== game.month * 10 + (game.week || 0)) return null;
  if (!P.bloc[gi] && !P.world[gi]) return null;
  return { bloc: P.bloc[gi], world: P.world[gi] };
}

// ------------------------------------------------------------------ declaring and lifting
// The value a month of good g that `s` sold to `b`, at world prices (the 12-month average of the flows).
function flowValue(game, s, b, g) {
  const gi = GOOD_KEYS.indexOf(g), T = typeof flowTable === 'function' ? flowTable(game) : {};
  const e = T[s + ':' + b + ':' + gi];
  return e ? e[1] : 0;
}
// What `b` buys of good g abroad, and the share of it that comes from `s` (12-month averages).
function leanShare(game, s, b, g) {
  const gi = GOOD_KEYS.indexOf(g), T = typeof flowTable === 'function' ? flowTable(game) : {};
  let tot = 0, from = 0;
  for (const k in T) {
    const i2 = k.lastIndexOf(':');
    if (+k.slice(i2 + 1) !== gi) continue;
    const i1 = k.indexOf(':');
    if (+k.slice(i1 + 1, i2) !== b) continue;
    tot += T[k][1];
    if (+k.slice(0, i1) === s) from += T[k][1];
  }
  return { tot, from, share: tot > 0 ? from / tot : 0 };
}
// What `s` sells of good g abroad, and the share of it that goes to `b`.
function marketShare(game, s, b, g) {
  const gi = GOOD_KEYS.indexOf(g), T = typeof flowTable === 'function' ? flowTable(game) : {};
  let tot = 0, to = 0;
  const pre = s + ':';
  for (const k in T) {
    if (!k.startsWith(pre)) continue;
    const i2 = k.lastIndexOf(':');
    if (+k.slice(i2 + 1) !== gi) continue;
    tot += T[k][1];
    if (+k.slice(pre.length, i2) === b) to += T[k][1];
  }
  return { tot, to, share: tot > 0 ? to / tot : 0 };
}

// c embargoes good g to (or from) nation t. Returns the record. `asker`: the bloc partner who asked c to join.
function declareEmbargo(game, c, t, g, dir, asker) {
  dir = dir || 'sell';
  const old = findEmbargo(game, c.id, t.id, g, dir);
  if (old) return old;
  const v0 = dir === 'sell' ? flowValue(game, c.id, t.id, g) : flowValue(game, t.id, c.id, g);
  // Customs men and the coastguard need a month to stop the shipments already contracted.
  const e = { by: c.id, on: t.id, g, dir, m: game.month + 1, v0: +v0.toPrecision(4), bloc: asker == null ? null : asker };
  embargoList(game).push(e);
  addRel(game, c.id, t.id, -EMBARGO.REL_HIT);
  if (typeof chronicle === 'function') chronicle(game, 'embargo', [c.id, t.id], clamp(0.3 + v0 * 20, 0.3, 1), { g, dir });
  if (game.stats) { if (asker == null) game.stats.embargoes = (game.stats.embargoes || 0) + 1; else game.stats.embargoJoins = (game.stats.embargoJoins || 0) + 1; }
  const name = GOODS[g].name.toLowerCase();
  logNews(game, dir === 'sell'
    ? `${c.name} embargoes ${name} to ${t.name}${asker != null ? `, joining ${game.countries[asker].name}` : ''}: its merchants may no longer sell it there.`
    : `${c.name} stops buying ${name} from ${t.name}${asker != null ? `, joining ${game.countries[asker].name}` : ''}.`, 'diplo', [c.id, t.id]);
  if (t.id === game.player) notify(game, 'Embargo', `${formalName(c)} ${dir === 'sell' ? `will no longer sell us ${name}` : `will no longer buy our ${name}`}${v0 > 0 ? ` (about ${fmtFlow(v0)} of trade a month)` : ''}. ${dir === 'sell' ? 'Our buyers must find it elsewhere, at a higher price, or go without.' : 'Our producers must find other buyers.'} We will remember this.`);
  return e;
}
function liftEmbargo(game, c, t, g, dir) {
  const L = embargoList(game), i = L.findIndex(e => e.by === c.id && e.on === t.id && e.g === g && (!dir || e.dir === dir));
  if (i < 0) return false;
  L.splice(i, 1);
  addRel(game, c.id, t.id, EMBARGO.REL_HIT / 4);
  logNews(game, `${c.name} lifts its embargo on ${GOODS[g].name.toLowerCase()} ${dir === 'buy' ? 'from' : 'to'} ${t.name}.`, 'diplo', [c.id, t.id]);
  if (t.id === game.player) toastPlayer(game, `${c.name} lifts its embargo on ${GOODS[g].name.toLowerCase()}.`, 'good');
  return true;
}
// Partners who would join an embargo c asks them to: members of its economic blocs and its allies, on worse terms
// with the target than BLOC_REL and on better terms with c than BLOC_ASKER, not at war with the target already.
function embargoJoiners(game, c, t, g) {
  const ids = new Set(c.allies || []);
  for (const b of typeof blocsOf === 'function' ? blocsOf(game, c.id) : []) for (const m of b.members) ids.add(m);
  ids.delete(c.id); ids.delete(t.id);
  const out = [];
  for (const id of [...ids].sort((x, y) => x - y)) {
    const m = game.countries[id];
    if (!m || !m.alive || atWarWith(game, id, t.id) || findEmbargo(game, id, t.id, g, 'sell')) continue;
    // A partner whose ports a peace treaty opened to them may not embargo them (treaties.js), as the embargo action says.
    if (typeof treatyClause === 'function' && treatyClause(game, t.id, id, 'ports')) continue;
    if (relation(game, id, t.id) < EMBARGO.BLOC_REL && relation(game, id, c.id) > EMBARGO.BLOC_ASKER) out.push(m);
  }
  return out;
}

// The trade actions, the player's and the AI's alike (rule 6): target = { t: nation, g: good key }.
const TRADE_ACTIONS = registerActionTable('trade', [
  {
    id: 'embargo', name: 'Embargo', money: 0.0002, wait: (game, c) => mandateWait(game, c, 6),
    desc: 'Forbid our merchants to sell this good to them (customs and coastguard, 0.02% of GDP). They must buy it elsewhere at a higher price or go without; our exporters lose the market. Relations −20, and they remember it.',
    targetKey: x => x && x.t ? x.t.id + ':' + x.g : null,
    check: (game, c, x) => {
      if (!x || !x.t || !GOODS[x.g] || LOCAL_GOODS[x.g] || x.t.id === c.id || !x.t.alive) return 'hidden';
      if (findEmbargo(game, c.id, x.t.id, x.g, 'sell')) return 'hidden';
      if (atWarWith(game, c.id, x.t.id)) return 'We are at war: no trade passes between us at all.';
      const tr = typeof treatyClause === 'function' ? treatyClause(game, x.t.id, c.id, 'ports') : null;
      if (tr) return `The ${treatyTitle(game, tr.T)} opens our ports to their goods: we may not embargo them.`;
      return null;
    },
    run(game, c, x) {
      const e = declareEmbargo(game, c, x.t, x.g, 'sell');
      return `Our ${GOODS[x.g].name.toLowerCase()} will no longer reach ${x.t.name}${e.v0 > 0 ? ` (about ${fmtFlow(e.v0)} of trade a month)` : ''}.`;
    },
  },
  {
    id: 'askBloc', name: 'Ask our bloc and allies to join', money: 0.0001, wait: (game, c) => mandateWait(game, c, 12),
    desc: 'Our bloc partners and allies who dislike them join our embargo, if they are on good terms with us.',
    targetKey: x => x && x.t ? x.t.id + ':' + x.g : null,
    check: (game, c, x) => {
      if (!x || !x.t || !findEmbargo(game, c.id, x.t.id, x.g, 'sell')) return 'hidden';
      return embargoJoiners(game, c, x.t, x.g).length ? null : 'None of our partners would join.';
    },
    run(game, c, x) {
      const J = embargoJoiners(game, c, x.t, x.g);
      for (const m of J) declareEmbargo(game, m, x.t, x.g, 'sell', c.id);
      return J.length ? `${listNames(J.map(m => m.name))} join${J.length > 1 ? '' : 's'} our embargo.` : 'No one joins.';
    },
  },
  {
    id: 'lift', name: 'Lift the embargo',
    desc: 'Let our merchants sell to them again. Relations +5.',
    targetKey: x => x && x.t ? x.t.id + ':' + x.g : null,
    check: (game, c, x) => (x && x.t && findEmbargo(game, c.id, x.t.id, x.g, 'sell') ? null : 'hidden'),
    run(game, c, x) { liftEmbargo(game, c, x.t, x.g, 'sell'); return `Our ${GOODS[x.g].name.toLowerCase()} may be sold to ${x.t.name} again.`; },
  },
]);

function tradeActionList(game, c, t, g) { return listActions(game, c, TRADE_ACTIONS, { t, g }, { scope: 'trade' }); }
function doTradeAction(game, c, id, t, g) { return performAction(game, c, TRADE_ACTIONS, id, { t, g }, { scope: 'trade' }); }
// The player's command (commands.js).
function performTradeAction(game, id, targetId, g) { return doTradeAction(game, game.countries[game.player], id, game.countries[targetId], g); }

// ------------------------------------------------------------------ the AI
// A rival worth embargoing: a nation the AI dislikes (or claims land from) that buys a strategic good mostly from
// it, where that market is a small part of what its own merchants sell of the good. The AI weighs the same costs
// and waits as the player (TRADE_ACTIONS), and asks its bloc and allies to join when it acts.
function aiEmbargoTarget(game, c) {
  let best = null;
  for (const o of game.countries) {
    if (!o.alive || o.id === c.id || atWarWith(game, c.id, o.id)) continue;
    const rel = relation(game, c.id, o.id), claims = typeof claimsOn === 'function' ? claimsOn(game, c, o.id) : 0;
    if (rel > EMBARGO.AI_REL && !(claims > 0 && rel < 0)) continue;
    for (const g in EMBARGO.STRATEGIC) {
      if (findEmbargo(game, c.id, o.id, g, 'sell')) continue;
      const L = leanShare(game, c.id, o.id, g);
      if (L.share < EMBARGO.AI_LEAN || !(L.from > 0)) continue;
      const M = marketShare(game, c.id, o.id, g);
      if (M.share > EMBARGO.AI_COST) continue;
      // How much it hurts them, for how little it costs us.
      const score = L.share * L.from * (1 - M.share) * (1 + Math.max(0, -rel) / 50);
      if (!best || score > best.score) best = { t: o, g, score };
    }
  }
  return best;
}
function aiEmbargoes(game) {
  const rng = game.rng;
  for (const c of game.countries) {
    if (!c.alive || c.id === game.player || !c.econ) continue;
    // Lift: relations mended, the partner who asked us to join has lifted its own, or the years wear on the exporters.
    for (const e of embargoesBy(game, c.id)) {
      if (e.dir !== 'sell' || game.month - e.m < EMBARGO.MIN_MONTHS) continue;
      const t = game.countries[e.on];
      if (!t || !t.alive) continue;
      const askerDone = e.bloc != null && !findEmbargo(game, e.bloc, e.on, e.g, 'sell');
      const p = askerDone || relation(game, c.id, t.id) > EMBARGO.LIFT_REL ? EMBARGO.LIFT_RATE : game.month - e.m >= EMBARGO.TIRE_YEARS * RHYTHM.YEAR ? EMBARGO.TIRE_RATE : 0;
      if (p > 0 && rng.chance(monthlyOf(p))) doTradeAction(game, c, 'lift', t, e.g);
    }
    if (embargoesBy(game, c.id).filter(e => e.bloc == null).length >= EMBARGO.AI_MAX) continue;
    if (!rng.chance(monthlyOf(EMBARGO.AI_RATE))) continue;
    const pick = aiEmbargoTarget(game, c);
    if (!pick) continue;
    const r = doTradeAction(game, c, 'embargo', pick.t, pick.g);
    if (r.ok && !checkAction(game, c, actionEntry(TRADE_ACTIONS, 'askBloc'), { t: pick.t, g: pick.g }, { scope: 'trade' })) doTradeAction(game, c, 'askBloc', pick.t, pick.g);
  }
}

// What a trade agreement between a and b would carry: each one's exports to the other as a share of its exports.
// The AI signs where both sides sell the other a real share of what they sell abroad (rule 6: the player's offer is
// weighed the same way). Returns a factor about 1 for an ordinary pair (a twentieth of exports each way).
function dealAppeal(game, a, b) {
  const T = typeof flowTable === 'function' ? flowTable(game) : null;
  if (!T) return 1;
  let ab = 0, ba = 0, ea = 0, eb = 0;
  const pa = a + ':', pb = b + ':';
  for (const k in T) {
    if (k.startsWith(pa)) { const v = T[k][1]; ea += v; if (k.startsWith(pa + b + ':')) ab += v; }
    else if (k.startsWith(pb)) { const v = T[k][1]; eb += v; if (k.startsWith(pb + a + ':')) ba += v; }
  }
  if (!(ea > 0) || !(eb > 0)) return 1;
  return clamp(Math.min(ab / ea, ba / eb) / 0.05, 0.1, 2);
}

// ------------------------------------------------------------------ the month
function tickEmbargoes(game) {
  // The dead keep no embargoes; a nation that has become the embargoer's subject is let off.
  if (game.embargoes && game.embargoes.length) {
    game.embargoes = game.embargoes.filter(e => {
      const a = game.countries[e.by], b = game.countries[e.on];
      return a && b && a.alive && b.alive && b.overlord !== a.id && a.overlord !== b.id;
    });
  }
  tickBlockades(game);
  aiEmbargoes(game);
}

// ------------------------------------------------------------------ for the interface and the reports
// What cuts nation c off from good g this month: [{ kind: 'embargo'|'war'|'blockade', by: [ids], text }].
function cutOffCauses(game, c, g) {
  const out = [];
  const E = embargoesOn(game, c.id).filter(e => e.g === g && e.dir === 'sell' && e.m <= game.month);
  if (E.length) out.push({ kind: 'embargo', by: E.map(e => e.by), text: `${listNames(E.map(e => game.countries[e.by].name))} embargo${E.length > 1 ? '' : 'es'} it to us.` });
  const enemies = [];
  for (const w of warsOf(game, c.id)) for (const id of w.a.includes(c.id) ? w.b : w.a) if (game.countries[id] && game.countries[id].alive) enemies.push(id);
  if (enemies.length) out.push({ kind: 'war', by: enemies, text: `We cannot buy from ${listNames(enemies.map(id => game.countries[id].name))}: we are at war.` });
  for (const b of game.blockades || []) if (b.on === c.id) out.push({ kind: 'blockade', by: b.by, text: `${listNames(b.by.map(id => game.countries[id].name))} blockade${b.by.length > 1 ? '' : 's'} our ports: ${Math.round(b.t * 100)}% of what comes by sea is stopped.` });
  return out;
}
// Embargoes c keeps and suffers, with the share of the good it lacks that the cut costs it (E._cut, economy.js).
function embargoView(game, c) {
  const mine = embargoesBy(game, c.id).map(e => Object.assign({}, e, { lost: e.dir === 'sell' ? e.v0 : 0 }));
  const theirs = embargoesOn(game, c.id).map(e => Object.assign({}, e, { gap: (c.econ && c.econ._cut && c.econ._cut[e.g]) || 0 }));
  const blockades = (game.blockades || []).filter(b => b.on === c.id || b.by.includes(c.id));
  return { mine, theirs, blockades };
}
