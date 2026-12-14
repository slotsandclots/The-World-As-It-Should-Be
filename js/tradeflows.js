'use strict';
// Who trades with whom. The economy trades through pooled markets (economy.js):
// each economic bloc clears first, then the world market. Since real freight's step 2
// (freight.js) the market itself shares each pool among pairs, the cheaper landed seller
// first, and these are its flows; without freight, this file splits the pools into
// bilateral flows after the fact (below). For the interface and for systems that need
// to know trade dependence (spheres of influence).
//
// Accounting only: it reads the month's trade and changes nothing the economy uses,
// and it draws no random numbers.
//
//  - Bloc trade: each member's bloc imports of a good are split among the bloc's
//    exporters of it, in proportion to their share of the bloc's exports.
//  - World trade: each nation's remaining imports are split among the world's
//    exporters, in proportion to their share of world exports.
//  - Values are at world prices, as the trade balance is (billions a month).
//
// game._flows = { m, map: { "from:to:goodIndex": [quantity, value] } } (this month)
// game._flowAvg = same keys, a 12-month moving average. This month's flows are worked out again when a game is
// loaded; the average is saved (sim.js, flowsForSave), because trade agreements, great-power quarrels and the
// freight lanes read it.

const FLOW_SMOOTH = 1 / 12;

const _flowKeys = new Map();
function flowKeyOf(a, b, gi) {
  const id = (a * 4096 + b) * 64 + gi;
  let k = _flowKeys.get(id);
  if (k === undefined) { k = a + ':' + b + ':' + gi; _flowKeys.set(id, k); }
  return k;
}

// thisMonthOnly: work out this month's flows and leave the moving average as it is (a game just loaded, whose
// average was saved).
function tickTradeFlows(game, thisMonthOnly) {
  const W = game.worldMarket;
  if (!W || !W.prices) return;
  const alive = [];
  for (let i = 0; i < game.countries.length; i++) {
    const c = game.countries[i];
    if (c.alive && c.econ && c.econ.exports) alive.push(c);
  }
  const blocs = [];
  const allBlocs = game.blocs || [];
  for (let i = 0; i < allBlocs.length; i++) {
    const b = allBlocs[i];
    if (BLOC_TYPES[b.type].economic) blocs.push(b);
  }
  const cur = {};
  const add = (a, b, gi, q, v) => {
    if (a === b || !(q > 0)) return;
    const k = flowKeyOf(a, b, gi);
    const e = cur[k];
    if (e) { e[0] += q; e[1] += v; } else cur[k] = [q, v];
  };
  const na = alive.length;
  const wex = new Array(na), expIdx = new Array(na), ids = new Int32Array(na);
  for (let i = 0; i < na; i++) ids[i] = alive[i].id;
  // Since real freight's step 2 the market itself says who sold to whom (freight.js, the cheaper landed seller
  // first): those are the flows. The shares below are only for a market cleared without freight.
  const made = typeof freightAllocList === 'function' ? freightAllocList(game) : null;
  if (made) {
    for (let i = 0; i < made.length; i += 4) {
      const gi = made[i + 2], g = GOOD_KEYS[gi], q = made[i + 3];
      add(made[i], made[i + 1], gi, q, q * (W.prices[g] || GOODS[g].base) / 1e6);
    }
  }
  for (let gi = 0; gi < GOOD_KEYS.length && !made; gi++) {
    const g = GOOD_KEYS[gi];
    if (LOCAL_GOODS[g]) continue;
    const wp = W.prices[g] || GOODS[g].base;
    const wpScale = wp / 1e6;
    // Where the market shared a pool out pair by pair (wars, embargoes, blockades, agreements: embargo.js), its own
    // pairs are who traded with whom; the proportional split below is only for pools it cleared whole.
    const PP = typeof tradePairsNow === 'function' ? tradePairsNow(game, gi) : null;
    if (PP && PP.bloc) for (const [s, b, q] of PP.bloc) add(s, b, gi, q, q * wpScale);
    // Bloc partners first: blocs trade internally before the world market.
    for (let bi = 0; bi < blocs.length; bi++) {
      if (PP && PP.bloc && blocs[bi].members.some(id => PP.bloc.some(x => x[0] === id || x[1] === id))) continue;
      const members = blocs[bi].members;
      const ms = [];
      let X = 0;
      for (let mi = 0; mi < members.length; mi++) {
        const c = game.countries[members[mi]];
        if (c && c.alive && c.econ && c.econ.blocEx) { ms.push(c); X += c.econ.blocEx[g] || 0; }
      }
      if (X <= 0) continue;
      for (let j = 0; j < ms.length; j++) {
        const cj = ms[j], im = cj.econ.blocIm[g] || 0;
        if (im <= 0) continue;
        const imScale = im / X;
        for (let i = 0; i < ms.length; i++) {
          const ci = ms[i], ex = ci.econ.blocEx[g] || 0;
          if (ex > 0) { const q = imScale * ex; add(ci.id, cj.id, gi, q, q * wpScale); }
        }
      }
    }
    // The world market: what is left of each nation's trade.
    if (PP && PP.world) { for (const [s, b, q] of PP.world) add(s, b, gi, q, q * wpScale); continue; }
    let X = 0, expLen = 0;
    for (let i = 0; i < na; i++) {
      const E = alive[i].econ;
      const x = (E.exports[g] || 0) - ((E.blocEx && E.blocEx[g]) || 0);
      if (x > 0) { wex[i] = x; X += x; expIdx[expLen++] = i; } else wex[i] = 0;
    }
    if (X <= 0) continue;
    for (let j = 0; j < na; j++) {
      const E = alive[j].econ;
      const im = (E.imports[g] || 0) - ((E.blocIm && E.blocIm[g]) || 0);
      if (im <= 0) continue;
      const imOverX = im / X, cjId = ids[j];
      for (let ei = 0; ei < expLen; ei++) {
        const i = expIdx[ei], ciId = ids[i];
        if (ciId === cjId) continue;
        const q = imOverX * wex[i];
        const k = flowKeyOf(ciId, cjId, gi);
        const e = cur[k];
        if (e) { e[0] += q; e[1] += q * wpScale; } else cur[k] = [q, q * wpScale];
      }
    }
  }
  game._flows = { m: game.month, map: cur };
  if (thisMonthOnly) return;
  // A smoothed 12-month view, so the interface shows trade patterns rather than monthly noise.
  const avg = game._flowAvg;
  if (!avg) { const a = {}; for (const k in cur) a[k] = [cur[k][0], cur[k][1]]; game._flowAvg = a; return; }
  const fs = smooth(FLOW_SMOOTH), keep = 1 - fs;
  for (const k in avg) {
    const a = avg[k], c = cur[k];
    if (c) { a[0] = a[0] * keep + c[0] * fs; a[1] = a[1] * keep + c[1] * fs; }
    else { a[0] *= keep; a[1] *= keep; }
    if (a[1] < 1e-7 && a[0] < 1e-3) delete avg[k];
  }
  for (const k in cur) {
    if (!avg[k]) {
      const q = cur[k][0] * fs, v = cur[k][1] * fs;
      if (v >= 1e-7 || q >= 1e-3) avg[k] = [q, v];
    }
  }
}

function flowTable(game, smoothed) { return (smoothed === false ? game._flows && game._flows.map : game._flowAvg) || {}; }

// Every flow as { from, to, gi, q, v }, optionally for one good.
function tradeFlowList(game, gi, smoothed) {
  const out = [], T = flowTable(game, smoothed);
  for (const k in T) {
    const [a, b, g] = k.split(':').map(Number);
    if (gi != null && gi >= 0 && g !== gi) continue;
    out.push({ from: a, to: b, gi: g, q: T[k][0], v: T[k][1] });
  }
  return out;
}

// One nation's trade: totals, partners and goods, both ways.
function tradeOf(game, id) {
  const r = { out: 0, in: 0, to: {}, from: {}, goodsOut: {}, goodsIn: {} };
  for (const f of tradeFlowList(game)) {
    if (f.from === id) { r.out += f.v; (r.to[f.to] = r.to[f.to] || { v: 0, goods: {} }).v += f.v; r.to[f.to].goods[f.gi] = (r.to[f.to].goods[f.gi] || 0) + f.v; r.goodsOut[f.gi] = (r.goodsOut[f.gi] || 0) + f.v; }
    if (f.to === id) { r.in += f.v; (r.from[f.from] = r.from[f.from] || { v: 0, goods: {} }).v += f.v; r.from[f.from].goods[f.gi] = (r.from[f.from].goods[f.gi] || 0) + f.v; r.goodsIn[f.gi] = (r.goodsIn[f.gi] || 0) + f.v; }
  }
  return r;
}

// For one good: who we buy from and who we sell to, with shares.
function goodPartners(game, id, gi) {
  const buy = {}, sell = {};
  let bt = 0, st = 0;
  for (const f of tradeFlowList(game, gi)) {
    if (f.to === id) { buy[f.from] = (buy[f.from] || 0) + f.v; bt += f.v; }
    if (f.from === id) { sell[f.to] = (sell[f.to] || 0) + f.v; st += f.v; }
  }
  const rank = (o, t) => Object.entries(o).map(([k, v]) => [+k, v, t > 0 ? v / t : 0]).sort((a, b) => b[1] - a[1]);
  return { buy: rank(buy, bt), sell: rank(sell, st), buyTotal: bt, sellTotal: st };
}

// Pairs of nations with the value flowing each way, for the map.
function tradePairs(game, gi) {
  const P = {};
  for (const f of tradeFlowList(game, gi)) {
    const a = Math.min(f.from, f.to), b = Math.max(f.from, f.to), k = a + ':' + b;
    const p = P[k] || (P[k] = { a, b, ab: 0, ba: 0, goodsAB: {}, goodsBA: {} });
    if (f.from === a) { p.ab += f.v; p.goodsAB[f.gi] = (p.goodsAB[f.gi] || 0) + f.v; } else { p.ba += f.v; p.goodsBA[f.gi] = (p.goodsBA[f.gi] || 0) + f.v; }
  }
  return Object.values(P).map(p => Object.assign(p, { v: p.ab + p.ba })).sort((x, y) => y.v - x.v);
}
