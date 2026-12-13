'use strict';
// Read-only helpers for the Trade screen (ui-trade.js): why is a good short, who leans on whom.
// They only read the economy and the bilateral flows (tradeflows.js); nothing here changes the game.

const SHORT_BELOW = 0.95; // a good is "short" when less than this share of demand is met

// What sets our trade openness (E.tau, economy.js): the share of a shortfall that can be bought abroad,
// as labelled parts that add up to it (before the floor of 3% and the ceiling of 75%). Read-only.
function opennessParts(game, c) {
  const ww = typeof worldWarTradeDrag === 'function' ? worldWarTradeDrag(game, c) : 0;
  const wwar = ww && game.wars ? game.wars.find(w => w.world) : null;
  const regParts = typeof regimeTradeOpenness === 'function' ? regimeTradeOpenness(game, c) : [];
  const econParts = typeof econOpennessParts === 'function' ? econOpennessParts(c) : [];
  const parts = [
    ['Base', 0.2],
    [`Trade agreements (${c.trade.length})`, 0.07 * c.trade.length],
    [`Tariffs (${pct0(effectiveTariff(game, c))})`, -effectiveTariff(game, c) * 0.6],
    ['At war', isAtWar(game, c.id) ? -0.1 : 0],
    ...regParts,
    ...econParts,
    [wwar ? `Shipping disrupted by the ${wwar.name}` : 'World war shipping', -ww],
  ].filter(([, v]) => v !== 0);
  const sum = parts.reduce((s, [, v]) => s + v, 0);
  return { parts, sum, tau: clamp(sum, 0.03, 0.75), worldWar: wwar ? { name: wwar.name, drag: ww } : null };
}

// Why one good is short for nation c, as a list of causes, biggest first: [{ key, text }].
function shortageCauses(game, c, gi) {
  const gk = GOOD_KEYS[gi], E = c.econ, W = game.worldMarket, out = [];
  if (!E || !W) return out;
  const S = E.S[gk] || 0, D = E.D[gk] || 0, met = E.fulfill[gk];
  if (met >= SHORT_BELOW || D <= 0) return out;
  // A service is done at home and never traded: it is short when there are too few hands and premises for its customers.
  if (gk === 'power') {
    out.push({ key: 'localshort', text: `Our power stations and dams send out only ${pct0(S / D)} of the power our works draw: works on motors stand part idle. Power cannot be bought abroad: more stations, or the coal and fuel oil for those we have, are the only remedy.` });
    return out;
  }
  if (LOCAL_GOODS[gk]) {
    const maker = BUILDING_KEYS.find(t => BUILDINGS[t].out[gk]), name = maker ? BUILDINGS[maker].name : GOODS[gk].name;
    out.push({ key: 'localshort', text: `${name} at home serve only ${pct0(S / D)} of the custom there is. A service cannot be bought abroad: more premises and hands for them are the only remedy.` });
    return out;
  }
  const gp = goodPartners(game, c.id, gi);
  if (S < 0.05 * D) out.push({ key: 'noproducer', text: S <= 0 ? 'We produce none of it at home.' : `Home production covers only ${pct0(S / D)} of what we want.` });
  else if (S < D) out.push({ key: 'shortoutput', text: `Home production covers ${pct0(S / D)} of what we want.` });
  const wD = W.D[gk] || 0, wS = W.S[gk] || 0;
  if (wD > wS * 1.02) out.push({ key: 'worldshort', text: `The whole world is short of it: demand is ${pct0(wD / Math.max(1e-9, wS))} of supply, so nobody has much to sell.` });
  else if (!gp.buy.length && S < D) out.push({ key: 'nosellers', text: 'No nation we can reach has any to sell us.' });
  // Cut off abroad (embargo.js): embargoes against us, the enemies we cannot buy from, a blockade of our ports.
  const cut = (E._cut && E._cut[gk]) || 0;
  if (cut > 0.02 && typeof cutOffCauses === 'function') {
    const C = cutOffCauses(game, c, gk);
    if (C.length) out.push({ key: C[0].kind === 'blockade' ? 'blockade' : C[0].kind === 'embargo' ? 'embargo' : 'enemy', text: `Cut off abroad: we can buy only ${pct0(1 - cut)} of what the open world would sell us. ${C.map(x => x.text).join(' ')}` });
  }
  if ((E.importSqueeze || 0) > 0.05) out.push({ key: 'currency', text: `Our weak currency or empty foreign reserves cut our imports by ${pct0(E.importSqueeze)} (see Economy, reserves).` });
  if (E.tau < 0.3 && S < D) {
    const why = [];
    if (isAtWar(game, c.id)) why.push('war');
    const O = opennessParts(game, c);
    if (O.worldWar) why.push(`shipping disrupted by the ${O.worldWar.name}, −${Math.round(O.worldWar.drag * 100)} points`);
    if (effectiveTariff(game, c) > 0.1) why.push('our tariffs');
    if (!c.trade.length) why.push('no trade agreements');
    out.push({ key: 'closed', text: `Our trade is not open: only ${pct0(E.tau)} of a gap can be bought abroad${why.length ? ' (' + why.join(', ') + ')' : ''}.` });
  }
  if (E.tau >= 0.3 && S < D) {
    const O = opennessParts(game, c);
    if (O.worldWar) out.push({ key: 'worldwar', text: `Shipping is disrupted by the ${O.worldWar.name}: our trade openness is ${Math.round(O.worldWar.drag * 100)} points lower while it rages.` });
  }
  const top = gp.buy[0];
  if (top && top[2] > 0.5 && S < D) out.push({ key: 'dependent', text: `We lean on ${game.countries[top[0]].name} for ${pct0(top[2])} of our imports of it.` });
  if (!out.length) out.push({ key: 'other', text: 'Supply and demand have not yet settled; prices should draw in more.' });
  return out;
}

// Every short good for nation c: [{ gi, met, causes }], worst first.
function shortGoods(game, c) {
  const r = [];
  GOOD_KEYS.forEach((gk, gi) => { if (c.econ.D[gk] > 0 && c.econ.fulfill[gk] < SHORT_BELOW) r.push({ gi, met: c.econ.fulfill[gk], causes: shortageCauses(game, c, gi) }); });
  return r.sort((a, b) => a.met - b.met);
}

// Who depends on us for a good: nations that take at least `min` of their imports of it from us.
function dependentsOn(game, id, gi, min) {
  const into = {}, fromUs = {};
  for (const f of tradeFlowList(game, gi)) { into[f.to] = (into[f.to] || 0) + f.v; if (f.from === id) fromUs[f.to] = (fromUs[f.to] || 0) + f.v; }
  return Object.keys(fromUs).map(k => [+k, fromUs[k], fromUs[k] / Math.max(1e-12, into[k])]).filter(x => x[2] >= (min || 0.2)).sort((a, b) => b[2] - a[2]);
}

// What the player can do about trade today, with the tools the game has (ROADMAP: "From the second
// play-test", the Trade tab's quick fix until the trade tools exist). Read-only: it lists each lever and
// whether it is open now; the Trade tab's buttons call the existing actions.
// { tariff: { now, effective, setBy }, bloc, agreements, partners: [{ id, v, why }], suppliers: [{ id, gi, share, why }],
//   builds: [{ gi, t, cost, prov, why }] }
function tradeLevers(game, c) {
  const T = tradeOf(game, c.id), bloc = typeof economicBloc === 'function' ? economicBloc(game, c.id) : null;
  const eff = effectiveTariff(game, c);
  const out = {
    tariff: { now: c.policy.tariff, effective: eff, setBy: bloc && eff !== c.policy.tariff ? bloc.name : null },
    bloc: bloc ? bloc.name : null, agreements: c.trade.length, partners: [], suppliers: [], builds: [],
  };
  const act = id => DIPLO_ACTIONS.find(a => a.id === id);
  const why = (a, t) => checkAction(game, c, a, t, { scope: 'diplo' });
  // A trade agreement: our biggest partners without one.
  const vol = {};
  for (const k in T.to) vol[k] = (vol[k] || 0) + T.to[k].v;
  for (const k in T.from) vol[k] = (vol[k] || 0) + T.from[k].v;
  const tradeA = act('trade');
  for (const k of Object.keys(vol).sort((a, b) => vol[b] - vol[a])) {
    const t = game.countries[+k];
    if (!t || !t.alive || +k === c.id || c.trade.includes(+k)) continue;
    const w = why(tradeA, t);
    if (w === 'hidden') continue;
    out.partners.push({ id: +k, v: vol[k], why: w });
    if (out.partners.length >= 3) break;
  }
  // Better relations with the suppliers we lean on most (half or more of a good's imports).
  const impr = act('improve'), seen = {};
  const leans = [];
  for (const gi in T.goodsIn) { const top = goodPartners(game, c.id, +gi).buy[0]; if (top && top[2] >= 0.5) leans.push({ id: top[0], gi: +gi, share: top[2], v: T.goodsIn[gi] }); }
  for (const s of leans.sort((a, b) => b.v - a.v)) {
    if (seen[s.id]) continue; seen[s.id] = 1;
    const t = game.countries[s.id], w = t && t.alive ? why(impr, t) : 'hidden';
    if (w === 'hidden') continue;
    out.suppliers.push({ id: s.id, gi: s.gi, share: s.share, why: w });
    if (out.suppliers.length >= 2) break;
  }
  // Build at home what is short: the building that makes the good, where one could go.
  const pros = buildingProspects(game, c);
  for (const s of shortGoods(game, c).slice(0, 3)) {
    const gk = GOOD_KEYS[s.gi], t = BUILDING_KEYS.find(k => BUILDINGS[k].out[gk]);
    if (!t) continue;
    const p = pros.find(x => x.t === t);
    out.builds.push({ gi: s.gi, t, cost: p ? p.cost : 0, prov: p && p.prov ? p.prov.name : null, why: p && p.prov ? null : (p && p.reason) || 'Nowhere to build it.' });
  }
  return out;
}

// Substitutes (economy.js, FUEL_SUB): how a nation's fuel-burning industry splits its energy between fuel and
// coal, and the main reason (a shortage of one, or which is cheaper per unit of energy). Read-only.
function fuelMixOf(c) {
  const E = c && c.econ;
  if (!E || E.fuelMix == null) return null;
  const F = E.fulfill || {}, pf = E.prices.fuel, pc = E.prices.coal * FUEL_SUB.RATIO;
  const why = (F.fuel || 0) < 0.9 && (F.fuel || 0) < (F.coal || 0) ? `only ${Math.round((F.fuel || 0) * 100)}% of the fuel we need is to be had`
    : (F.coal || 0) < 0.9 && (F.coal || 0) < (F.fuel || 0) ? `only ${Math.round((F.coal || 0) * 100)}% of the coal we need is to be had`
    : pc < pf ? 'coal is the cheaper heat here' : 'fuel is the cheaper heat here';
  return { fuel: E.fuelMix, coal: 1 - E.fuelMix, why };
}
