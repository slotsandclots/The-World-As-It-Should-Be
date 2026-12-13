// Embargoes and blockades, measured (ROADMAP "Deeper diplomacy and trade", step 4; embargo.js).
// Usage: node tools/embargo-probe.js [--seeds 3] [--year 20] [--span 5] [--wars 6] [--war-years 30]
//
// Part 1, the embargo probe: in each world at `year`, the nation buying the largest share of its oil and fuel abroad
// is embargoed by its biggest supplier of each (the real action, declareEmbargo), and likewise the largest coal
// importer by its biggest coal supplier; each is compared with the same world left open for `span` years: real
// output, the good's price and how much of it is to be had, and what the works that burn it make.
// Part 2, blockades at war: `wars` AI worlds over `war-years`; every war, whether a side was blockaded, how tight,
// and how the blockaded nations' wars ended against the others', with their fuel, grain and ammunition supply.
const { loadGame } = require('./load');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? +args[i + 1] : d; };
const SEEDS = opt('seeds', 3), YEAR = opt('year', 20), SPAN = opt('span', 5), WARS = opt('wars', 6), WAR_YEARS = opt('war-years', 30);
const MODELS = ['continents', 'pangaea', 'archipelago'];

console.log(`Embargo probe: ${SEEDS} worlds, embargo at year ${YEAR}, ${SPAN} years against the same world left open`);
for (let i = 0; i < SEEDS; i++) {
  const { run } = loadGame();
  const r = run(`(() => {
    const g = createGame('emb-probe-${i}', { model: '${MODELS[i % 3]}', countries: 14 });
    for (let m = 0; m < ${YEAR} * 12; m++) { tick(g); g.pending.length = 0; }
    const out = [];
    for (const goods of [['oil', 'fuel'], ['coal']]) {
      const share = x => goods.reduce((s, k) => s + x.econ.imports[k], 0) / Math.max(1e-9, goods.reduce((s, k) => s + x.econ.S[k] + x.econ.imports[k], 0));
      const alive = g.countries.filter(x => x.alive && !isAtWar(g, x.id));
      const t = alive.sort((x, y) => share(y) - share(x))[0];
      const g1 = deserializeGame(serializeGame(g)), g2 = deserializeGame(serializeGame(g));
      const T1 = g1.countries[t.id];
      const by = [];
      for (const k of goods) {
        const top = goodPartners(g1, t.id, GOOD_KEYS.indexOf(k)).buy[0];
        if (!top) continue;
        declareEmbargo(g1, g1.countries[top[0]], T1, k, 'sell');
        by.push([g1.countries[top[0]].name, k, +top[2].toFixed(2)]);
      }
      const burnRun = h => { let n = 0; for (const p of provincesOf(h, t.id)) for (const b of p.buildings) if (goods.some(k => recipeOf(b).in[k])) for (const k in b.outQ) n += b.outQ[k] * GOODS[k].base; return n; };
      let y1 = 0, y2 = 0, run1 = 0, run2 = 0, p1 = 0, p2 = 0, f1 = 0, f2 = 0, n = 0;
      const months = ${SPAN} * 12;
      for (let m = 0; m < months; m++) {
        tick(g1); g1.pending.length = 0; tick(g2); g2.pending.length = 0;
        const A = g1.countries[t.id], B = g2.countries[t.id];
        if (!A.alive || !B.alive) break;
        y1 += A.econ.gdpRealM; y2 += B.econ.gdpRealM; run1 += burnRun(g1); run2 += burnRun(g2);
        p1 += goods.reduce((s, k) => s + A.econ.prices[k] / g1.worldMarket.prices[k], 0) / goods.length;
        p2 += goods.reduce((s, k) => s + B.econ.prices[k] / g2.worldMarket.prices[k], 0) / goods.length;
        f1 += goods.reduce((s, k) => s + A.econ.fulfill[k], 0) / goods.length; f2 += goods.reduce((s, k) => s + B.econ.fulfill[k], 0) / goods.length;
        n++;
      }
      // The embargoer's exporters: what they sold of the goods over the span, against the open world.
      const ex = h => by.reduce((s, [nm, k]) => { const c = h.countries.find(x => x.name === nm); return s + (c ? c.econ.exports[k] : 0); }, 0);
      out.push({ goods: goods.join('+'), nation: t.name, importShare: +share(t).toFixed(2), by, months: n,
        outputLost: +(1 - y1 / y2).toFixed(3), burnersLost: +(1 - run1 / Math.max(1e-9, run2)).toFixed(3),
        priceVsWorld: [+(p1 / n).toFixed(2), +(p2 / n).toFixed(2)], met: [+(f1 / n).toFixed(2), +(f2 / n).toFixed(2)],
        embargoerExportsAtEnd: [+ex(g1).toFixed(1), +ex(g2).toFixed(1)] });
    }
    return out;
  })()`);
  for (const x of r) console.log(JSON.stringify(x));
}

console.log(`\nBlockades at war: ${WARS} worlds x ${WAR_YEARS} years`);
const agg = { wars: 0, blockadedWars: 0, blockaded: 0, belligerents: 0, capB: 0, capN: 0, tight: [], metB: [], metBefore: [], embargoes: 0, joins: 0, deals: 0 };
for (let i = 0; i < WARS; i++) {
  const { run } = loadGame();
  const r = run(`(() => {
    const g = createGame('emb-war-${i}', { model: '${MODELS[i % 3]}', countries: 14 });
    const wars = {}, caps = [];
    const cap0 = capitulate;
    capitulate = function (game, war, id, taker) { caps.push([war.id, id]); return cap0.apply(this, arguments); };
    const metOf = c => ['fuel', 'grain', 'ammunition'].reduce((s, k) => s + c.econ.fulfill[k], 0) / 3;
    const before = {}, during = [], beforeL = [];
    for (let m = 0; m < ${WAR_YEARS} * 12; m++) {
      for (const c of g.countries) if (c.alive && c.econ && !isAtWar(g, c.id)) before[c.id] = metOf(c);
      tick(g); g.pending.length = 0;
      for (const w of g.wars) { const W = wars[w.id] || (wars[w.id] = { ids: new Set(), blk: {} }); for (const id of w.a.concat(w.b)) W.ids.add(id); }
      for (const b of g.blockades || []) {
        const W = wars[b.w]; if (!W) continue;
        W.blk[b.on] = Math.max(W.blk[b.on] || 0, b.t);
        const c = g.countries[b.on];
        if (c.alive && before[b.on] != null) { during.push(metOf(c)); beforeL.push(before[b.on]); }
      }
    }
    let nW = 0, nB = 0, bel = 0, blk = 0, capB = 0, capN = 0; const tight = [];
    for (const id in wars) {
      const W = wars[id]; nW++;
      const ks = Object.keys(W.blk);
      if (ks.length) nB++;
      for (const x of W.ids) {
        bel++;
        const isB = W.blk[x] != null, cap = caps.some(([w, c]) => w === +id && c === x);
        if (isB) { blk++; tight.push(W.blk[x]); if (cap) capB++; } else if (cap) capN++;
      }
    }
    return { nW, nB, bel, blk, capB, capN, tight, during, beforeL, emb: g.stats.embargoes || 0, joins: g.stats.embargoJoins || 0,
      deals: g.countries.filter(c => c.alive).reduce((s, c) => s + c.trade.length, 0) / 2 };
  })()`);
  agg.wars += r.nW; agg.blockadedWars += r.nB; agg.belligerents += r.bel; agg.blockaded += r.blk; agg.capB += r.capB; agg.capN += r.capN;
  agg.tight.push(...r.tight); agg.metB.push(...r.during); agg.metBefore.push(...r.beforeL);
  agg.embargoes += r.emb; agg.joins += r.joins; agg.deals += r.deals;
  console.log(`world ${i}: ${r.nW} wars, ${r.nB} with a blockade; ${r.blk} of ${r.bel} belligerents blockaded; embargoes ${r.emb} (+${r.joins} joined); agreements ${r.deals}`);
}
const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
console.log(JSON.stringify({
  warsPerWorld: +(agg.wars / WARS).toFixed(1), shareOfWarsBlockaded: +(agg.blockadedWars / Math.max(1, agg.wars)).toFixed(2),
  blockadedNations: agg.blockaded, meanTightness: +mean(agg.tight).toFixed(2),
  capitulatedIfBlockaded: +(agg.capB / Math.max(1, agg.blockaded)).toFixed(2), capitulatedOtherwise: +(agg.capN / Math.max(1, agg.belligerents - agg.blockaded)).toFixed(2),
  fuelGrainArmsMetBlockaded: +mean(agg.metB).toFixed(2), sameNationsBeforeTheWar: +mean(agg.metBefore).toFixed(2),
  embargoesPerWorld: +(agg.embargoes / WARS).toFixed(1), joinedPerWorld: +(agg.joins / WARS).toFixed(1), agreementsPerWorld: +(agg.deals / WARS).toFixed(1),
}));
