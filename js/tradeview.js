'use strict';
// Read-only helpers for the Trade screen (ui-trade.js): why is a good short, who leans on whom.
// They only read the economy and the bilateral flows (tradeflows.js); nothing here changes the game.

const SHORT_BELOW = 0.95; // a good is "short" when less than this share of demand is met
const pctText = v => Math.round(v * 100) + '%';

// Why one good is short for nation c, as a list of causes, biggest first: [{ key, text }].
function shortageCauses(game, c, gi) {
  const gk = GOOD_KEYS[gi], E = c.econ, W = game.worldMarket, out = [];
  if (!E || !W) return out;
  const S = E.S[gk] || 0, D = E.D[gk] || 0, met = E.fulfill[gk];
  if (met >= SHORT_BELOW || D <= 0) return out;
  const gp = goodPartners(game, c.id, gi);
  if (S < 0.05 * D) out.push({ key: 'noproducer', text: S <= 0 ? 'We produce none of it at home.' : `Home production covers only ${pctText(S / D)} of what we want.` });
  else if (S < D) out.push({ key: 'shortoutput', text: `Home production covers ${pctText(S / D)} of what we want.` });
  const wD = W.D[gk] || 0, wS = W.S[gk] || 0;
  if (wD > wS * 1.02) out.push({ key: 'worldshort', text: `The whole world is short of it: demand is ${pctText(wD / Math.max(1e-9, wS))} of supply, so nobody has much to sell.` });
  else if (!gp.buy.length && S < D) out.push({ key: 'nosellers', text: 'No nation we can reach has any to sell us.' });
  if ((E.importSqueeze || 0) > 0.05) out.push({ key: 'currency', text: `Our weak currency or empty foreign reserves cut our imports by ${pctText(E.importSqueeze)} (see Economy, reserves).` });
  if (E.tau < 0.3 && S < D) {
    const why = [];
    if (isAtWar(game, c.id)) why.push('war');
    if (effectiveTariff(game, c) > 0.1) why.push('our tariffs');
    if (!c.trade.length) why.push('no trade agreements');
    out.push({ key: 'closed', text: `Our trade is not open: only ${pctText(E.tau)} of a gap can be bought abroad${why.length ? ' (' + why.join(', ') + ')' : ''}.` });
  }
  const top = gp.buy[0];
  if (top && top[2] > 0.5 && S < D) out.push({ key: 'dependent', text: `We lean on ${game.countries[top[0]].name} for ${pctText(top[2])} of our imports of it.` });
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
