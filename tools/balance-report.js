// Balance report: run many AI-only worlds and summarize what happens.
// Usage:
//   node tools/balance-report.js [--seeds 6] [--years 40] [--out file.json] [--compare file.json] [--unclaimed none|some|much] [--era 1900]
// The design philosophy (ROADMAP.md) asks for every layer to be measured
// across many seeds before the next goes on top; this is that measurement.
const fs = require('fs');
const { run } = require('./load').loadGame();

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const SEEDS = +opt('seeds', 6), YEARS = +opt('years', 40), FROM = +opt('from', 0), UNCLAIMED = opt('unclaimed', 'none');
// The start (eras.js); the default start when not named, so a report without it is as before.
const ERA = opt('era', null);
const MODELS = ['continents', 'pangaea', 'archipelago'];

const worlds = [];
const t0 = Date.now();
for (let i = FROM; i < FROM + SEEDS; i++) {
  const seed = 'bal-' + i, model = MODELS[i % MODELS.length];
  const w = run(`(() => {
    const g = createGame(${JSON.stringify(seed)}, { model: ${JSON.stringify(model)}, countries: 14${UNCLAIMED !== 'none' ? `, unclaimed: ${JSON.stringify(UNCLAIMED)}` : ''}${ERA ? `, era: ${JSON.stringify(ERA)}` : ''} });
    // Count events from every news item, not just the 600 the game keeps.
    const FULL = [], keepNews = logNews;
    logNews = (game, text, kind, ids) => { FULL.push({ m: game.month, text, kind: kind || 'info', ids: ids || [] }); keepNews(game, text, kind, ids); };
    // Wars of aggression (every declared war but a coalition's or a subject's bid for independence), and how they end.
    let aggrWars = 0; const aggrRec = [], keepDeclare = declareWar;
    declareWar = (game, a, b, o) => { const w = keepDeclare(game, a, b, o); if (!(o && o.coalition)) { aggrWars++; aggrRec.push(w); } return w; };
    const months = ${YEARS} * 12, t = Date.now();
    const free0 = g.world.provinces.filter(p => p.owner < 0).length;
    ensurePeoples(g); tickPeoples(g);
    const pop0 = g.countries.reduce((t, c) => t + (c.alive ? c.pop : 0), 0);
    const minority0 = g.countries.filter(c => c.alive).reduce((s, c) => s + (c._minority || 0), 0) / g.countries.filter(c => c.alive).length;
    let migrants = 0;
    const warStart = {}, warLen = [], yearGdp = {}, unemp = [], mwOn = [], mwLift = [], stab = [], lowStab = { n: 0, of: 0 }, accY = {};
    const startPrices = {}; const priceSeries = {}; const infl = [], rates = [], creditGdp = [], conf = [];
    const revSamples = [], figCount = [], famousCount = [];
    let metV = 0, wantV = 0, tradeV = 0, outV = 0, squeezed = 0, squeezeOf = 0, squeezedHalf = 0, sqSpell = {}, sqLongest = 0;
    // Design rule 10 (ROADMAP.md): industry and technology make nations different. Once a year each
    // nation gets an industrial score: the share of its workforce (everyone employed in buildings, plus
    // the subsistence peasants) working in factories (kind 'Industry'), plus half the share of
    // technologies it knows. The thirds are split at year 30 (or the last year of a shorter run).
    const D10_YEAR = Math.min(30, ${YEARS});
    const d10Jobs = b => { const def = BUILDINGS[b.t]; const j = typeof jobsOf === 'function' ? jobsOf(b) : def.jobs; return typeof j === 'number' ? j : Object.values(j || {}).reduce((a, x) => a + x, 0); };
    const d10Score = () => {
      const fac = {}, all = {}, mach = {}, facLv = {};
      for (const p of g.world.provinces) {
        if (p.owner == null) continue;
        for (const b of p.buildings) {
          const def = BUILDINGS[b.t]; if (!def) continue;
          const emp = d10Jobs(b) * b.level * b.active * (b.staff == null ? 1 : b.staff);
          all[p.owner] = (all[p.owner] || 0) + emp;
          if (def.kind === 'Industry') { fac[p.owner] = (fac[p.owner] || 0) + emp; facLv[p.owner] = (facLv[p.owner] || 0) + b.level; if ((b.m || 0) > 0) mach[p.owner] = (mach[p.owner] || 0) + b.level; }
        }
      }
      const out = {};
      for (const c of g.countries) {
        if (!c.alive) continue;
        const work = (all[c.id] || 0) + ((c.econ.N && c.econ.N.peasants) || 0);
        const facShare = (fac[c.id] || 0) / Math.max(1, work), techShare = ((c.research && c.research.done.length) || 0) / Math.max(1, TECH_KEYS.length);
        out[c.id] = { score: facShare + 0.5 * techShare, facShare, techShare, facLv: facLv[c.id] || 0, mach: mach[c.id] || 0 };
      }
      return out;
    };
    const d10Thirds = sc => { const ids = Object.keys(sc).map(Number).sort((x, y) => sc[y].score - sc[x].score); const n3 = Math.max(1, Math.floor(ids.length / 3)); return { top: ids.slice(0, n3), bot: ids.slice(ids.length - n3) }; };
    let d10Now = d10Thirds(d10Score()), d10Years = 0, d10 = null;
    // Great powers (spheres.js earns them): how often the list changes, and how many of them are in the industrial third.
    let gpPrev = null, gpChanges = 0, gpIndHits = 0, gpIndOf = 0; const gpN = [], sphN = [];
    let d10Pc = {}, d10PcN = {};
    const d10Wars = {}, d10WarEnds = [];
    for (let m = 0; m < months; m++) {
      tick(g); g.pending.length = 0;
      for (const w of g.wars) if (warStart[w.id] == null) warStart[w.id] = g.month;
      for (const id in warStart) if (warStart[id] >= 0 && !g.wars.some(w => w.id === +id)) { warLen.push(g.month - warStart[id]); warStart[id] = -1; }
      // Rule 10, wars: the leaders of each side when the war began; at its end the side that held more of
      // the other's provinces (war.gainsA / gainsB, the verdict endWar announces) is the winner.
      for (const w of g.wars) if (!d10Wars[w.id] && !w.civil && !w.secession && !w.independence && w.a.length && w.b.length) { const A = g.countries[w.a[0]], B = g.countries[w.b[0]]; d10Wars[w.id] = { w, a: A.id, b: B.id, popRatio: Math.max(A.pop, B.pop) / Math.max(1, Math.min(A.pop, B.pop)) }; }
      for (const id in d10Wars) {
        const r = d10Wars[id]; if (r.done || g.wars.includes(r.w)) continue;
        r.done = true;
        const top = new Set(d10Now.top), bot = new Set(d10Now.bot);
        const ind = top.has(r.a) && bot.has(r.b) ? 'a' : top.has(r.b) && bot.has(r.a) ? 'b' : null;
        if (!ind) continue;
        const win = r.w.gainsA > r.w.gainsB ? 'a' : r.w.gainsB > r.w.gainsA ? 'b' : null;
        d10WarEnds.push({ decided: !!win, indWon: win === ind, similar: r.popRatio <= 2 });
      }
      if (g.month % 12 === 0) for (const c of g.countries) if (c.alive && c.migYear && c.pop > 0) migrants += c.migYear.in / c.pop;
      for (const c of g.countries) {
        if (!c.alive) continue;
        squeezeOf++; if ((c.econ.importSqueeze || 0) > 0.1) squeezed++;
        // Goods actually had against goods wanted, at world prices (what rationing costs people), and trade's size.
        if (m % 12 === 11) { const W = g.worldMarket; for (const k of GOOD_KEYS) { const d = (c.econ.D[k] || 0) * W.prices[k]; wantV += d; metV += d * (c.econ.fulfill[k] ?? 1); tradeV += (c.econ.imports[k] || 0) * W.prices[k]; } outV += c.gdp * 1e6 / 12; }
        // Imports cut by half or more, and the longest such spell (the arrears trap, BUG-051).
        if ((c.econ.importSqueeze || 0) >= 0.5) { squeezedHalf++; sqSpell[c.id] = (sqSpell[c.id] || 0) + 1; sqLongest = Math.max(sqLongest, sqSpell[c.id]); } else sqSpell[c.id] = 0;
        stab.push(c.stability); lowStab.of++; if (c.stability < CRISIS_LEVEL) lowStab.n++;
        unemp.push(c.econ.unemployment || 0);
        // The minimum wage (4c, step 4): how often there is one, and the share of the lowest-paid it lifts.
        mwOn.push(c.econ.minWage ? 1 : 0); if (c.econ.minWage) mwLift.push(c.econ.minWage.lifted);
        // Annual totals of real output, as statistics offices measure them; years with a war or a regime change are flagged.
        const a = accY[c.id] || (accY[c.id] = { y: 0, pop: 0, war: false, gov: c.gov });
        d10Pc[c.id] = (d10Pc[c.id] || 0) + (c.econ.gdpRealM || c.econ.gdpM) * 1000 / Math.max(1, c.pop); d10PcN[c.id] = (d10PcN[c.id] || 0) + 1;
        a.y += c.econ.gdpRealM || c.econ.gdpM; a.pop += c.pop; if (isAtWar(g, c.id)) a.war = true; if (c.gov !== a.gov) a.reg = true;
        if (g.month % 12 === 0) { revSamples.push(c.revanchism || 0); figCount.push((c.figures || []).length); famousCount.push((c.figures || []).filter(f => f.renown >= 50).length); }
        if (g.month % 12 === 0) { (yearGdp[c.id] = yearGdp[c.id] || []).push({ gdp: a.y, pc: a.y / Math.max(1, a.pop), prov: c.provinceCount, calm: !a.war && !a.reg }); accY[c.id] = { y: 0, pop: 0, war: false, gov: c.gov }; if (g.month > 60) { infl.push(inflationYoY(c)); rates.push(c.econ.rate || 0); creditGdp.push((c.econ.credit || 0) / Math.max(1, (c.econ.gdpRealM || c.econ.gdpM) * 12)); conf.push(c.econ.conf || 1); } }
      }
      if (g.month % 12 === 0) {
        // Rule 10, once a year: new thirds, and at year 30 the measurements.
        d10Years++;
        const sc = d10Score();
        d10Now = d10Thirds(sc);
        { const gpNow = greatPowers(g).slice();
          if (gpPrev) gpChanges += gpNow.filter(id => !gpPrev.includes(id)).length + gpPrev.filter(id => !gpNow.includes(id) && g.countries[id].alive).length;
          gpPrev = gpNow; gpN.push(gpNow.length);
          if (d10Years >= 5) { gpIndHits += gpNow.filter(id => d10Now.top.includes(id)).length; gpIndOf += gpNow.length; }
          if (typeof spherePatron === 'function') sphN.push(g.countries.filter(c => c.alive && c.overlord == null && spherePatron(g, c.id) != null).length); }
        if (d10Years === D10_YEAR) {
          const alive = g.countries.filter(c => c.alive);
          // Army strength per soldier: strength(c) (sim.js; the army's fighting power from arms, technology,
          // generals, command, stability and the officers' loyalty, over army / 1000) × 1000 / army.
          const row = c => ({ pc: d10Pc[c.id] / Math.max(1, d10PcN[c.id]), sps: c.army > 0 ? strength(c) * 1000 / c.army : null });
          const avgOf = (ids, k) => { const v = ids.map(id => row(g.countries[id])[k]).filter(x => x != null && isFinite(x)); return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null; };
          const machOf = ids => { let m = 0, l = 0; for (const id of ids) { m += sc[id].mach; l += sc[id].facLv; } return l > 0 ? m / l : 0; };
          // Spearman rank correlation of the industrial score with the great-power score (greatPowers in
          // worldwar.js: strength and GDP, each against the strongest) and with GDP.
          const rank = v => { const o = v.map((x, i) => [x, i]).sort((p, q) => p[0] - q[0]), r = []; for (let i = 0; i < o.length;) { let j = i; while (j + 1 < o.length && o[j + 1][0] === o[i][0]) j++; for (let k = i; k <= j; k++) r[o[k][1]] = (i + j) / 2; i = j + 1; } return r; };
          const pearson = (x, y) => { const n = x.length; if (n < 3) return 0; const mx = x.reduce((a, b) => a + b, 0) / n, my = y.reduce((a, b) => a + b, 0) / n; let a = 0, bx = 0, by = 0; for (let i = 0; i < n; i++) { a += (x[i] - mx) * (y[i] - my); bx += (x[i] - mx) ** 2; by += (y[i] - my) ** 2; } return bx > 0 && by > 0 ? a / Math.sqrt(bx * by) : 0; };
          const spearman = (x, y) => pearson(rank(x), rank(y));
          let ms = 0.001, mg = 0.001; for (const c of alive) { ms = Math.max(ms, strength(c)); mg = Math.max(mg, c.gdp); }
          const S = alive.map(c => sc[c.id].score);
          d10 = { year: d10Years, n: alive.length,
            indPc: avgOf(d10Now.top, 'pc'), agrPc: avgOf(d10Now.bot, 'pc'), indSps: avgOf(d10Now.top, 'sps'), agrSps: avgOf(d10Now.bot, 'sps'),
            indScore: d10Now.top.reduce((t, id) => t + sc[id].score, 0) / d10Now.top.length, agrScore: d10Now.bot.reduce((t, id) => t + sc[id].score, 0) / d10Now.bot.length,
            indFac: d10Now.top.reduce((t, id) => t + sc[id].facShare, 0) / d10Now.top.length, agrFac: d10Now.bot.reduce((t, id) => t + sc[id].facShare, 0) / d10Now.bot.length,
            machAll: machOf(alive.map(c => c.id)), machInd: machOf(d10Now.top), machAgr: machOf(d10Now.bot),
            rhoGp: spearman(S, alive.map(c => strength(c) / ms + c.gdp / mg)), rhoGdp: spearman(S, alive.map(c => c.gdp)) };
        }
        d10Pc = {}; d10PcN = {};
      }
      if (g.worldMarket && g.worldMarket.prices) for (const k in GOODS) { const p = g.worldMarket.prices[k]; if (p != null) (priceSeries[k] = priceSeries[k] || []).push(p / GOODS[k].base); }
    }
    const ms = (Date.now() - t) / months;
    // Economy: annual growth per nation.
    // Per-person GDP, skipping years when the nation's borders changed, so
    // conquests and secessions don't count as booms or busts.
    const growth = [], growthTotal = [], calmGrowth = [], acfPairs = [[], [], [], [], [], []];
    let recessions = 0, depressions = 0, nationYears = 0;
    for (const id in yearGdp) {
      const s = yearGdp[id];
      let peak = s[0].pc, inSlump = false;
      for (let k = 1; k < s.length; k++) {
        const gt = s[k].gdp / s[k - 1].gdp - 1;
        if (isFinite(gt)) growthTotal.push(gt);
        if (s[k].prov !== s[k - 1].prov) { peak = s[k].pc; inSlump = false; continue; }
        const gr = s[k].pc / s[k - 1].pc - 1;
        if (!isFinite(gr) || s[k - 1].pc <= 0) continue;
        growth.push(gr); nationYears++;
        if (s[k].calm && s[k - 1].calm) calmGrowth.push(gr);
        s[k].gr = gr;
        for (let L = 1; L <= 5; L++) { const q = s[k - L]; if (q && q.gr != null && q.prov === s[k].prov) acfPairs[L].push([q.gr, gr]); }
        if (gr < 0) recessions++;
        peak = Math.max(peak, s[k].pc);
        if (s[k].pc < peak * 0.9 && !inSlump) { depressions++; inSlump = true; }
        if (s[k].pc >= peak) inSlump = false;
      }
    }
    const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
    const sd = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };
    const priceCV = mean(Object.values(priceSeries).map(s => sd(s.slice(60)) / Math.max(1e-9, mean(s.slice(60)))));
    const priceRange = mean(Object.values(priceSeries).map(s => { const t = s.slice(60); return Math.max(...t) / Math.max(1e-9, Math.min(...t)); }));
    logNews = keepNews;
    const L = FULL;
    const count = re => L.filter(n => re.test(n.text)).length;
    const crisisKinds = {};
    for (const n of L) if (n.kind === 'crisis') { const m = n.text.match(/: ([a-z' -]+)\\./); const k = m ? m[1] : /into the streets/.test(n.text) ? 'interest group takes to the streets' : 'other'; crisisKinds[k] = (crisisKinds[k] || 0) + 1; }
    const alive = g.countries.filter(c => c.alive);
    const govs = {}; for (const c of alive) govs[c.gov] = (govs[c.gov] || 0) + 1;
    const sol = mean(alive.map(c => c.econ.avgSol));
    const ineq = mean(alive.map(c => c.econ.strataSol.upper / Math.max(1, c.econ.strataSol.lower)));
    const electionLines = L.filter(n => n.kind === 'election' && /election:/.test(n.text));
    return {
      seed: ${JSON.stringify(seed)}, model: ${JSON.stringify(model)}, msPerMonth: +ms.toFixed(1),
      stateLoans: g.stats.loanSeq || 0, loansWithTerms: Object.values(g.stats.loanTerms || {}).reduce((a, b) => a + b, 0), loanDefaults: g.stats.loanDefaults || 0, receiverships: g.stats.receiverships || 0, loansCalled: g.stats.loansCalled || 0, bailoutOffers: g.stats.bailouts || 0,
      embargoes: g.stats.embargoes || 0, embargoJoins: g.stats.embargoJoins || 0, blockades: g.stats.blockades || 0,
      treatiesSigned: (g.stats.treaties || {}).signed || 0, treatiesKept: (g.stats.treaties || {}).kept || 0, treatiesRepudiated: (g.stats.treaties || {}).broken || 0, treatiesDefaulted: (g.stats.treaties || {}).defaulted || 0, treatiesVoided: (g.stats.treaties || {}).voided || 0,
      tradeDeals: g.countries.filter(c => c.alive).reduce((s, c) => s + (c.trade || []).length, 0) / 2,
      refAid: g.stats.refAid || null,
      regimeChanges: g.stats.regimeChanges, regimeBids: (g.stats.regimeBids || {}).started || 0, regimeBidsWon: (g.stats.regimeBids || {}).won || 0, regimeBidsFled: Math.round((g.stats.regimeBids || {}).fled || 0), regimeBidsCarried: (g.stats.regimeBids || {}).carried || 0, removalOps: (g.stats.removals || {}).started || 0, removalDead: Math.round((g.stats.removals || {}).dead || 0), removalFled: Math.round((g.stats.removals || {}).fled || 0), removalRefused: (g.stats.removals || {}).refused || 0, wars: g.stats.wars, budgetsPassed: g.stats.budgetsPassed || 0, budgetsFailed: g.stats.budgetsFailed || 0, budgetsForced: g.stats.budgetsForced || 0, budgetDeals: g.stats.budgetDeals || 0, budgetPromises: g.stats.budgetPromises || 0, lawPromises: g.stats.lawPromises || 0, lawDeals: g.stats.lawDeals || 0, budgetFalls: g.stats.budgetFalls || 0, snapElections: g.stats.snapElections || 0, snapWon: g.stats.snapWon || 0, snapLost: g.stats.snapLost || 0, warMonthsMean: +mean(warLen).toFixed(1),
      capitulations: count(/capitulates/), negotiatedPeace: count(/negotiated peace/),
      elections: electionLines.length, hung: electionLines.filter(n => /short of a majority/.test(n.text)).length,
      lawsAdopted: count(/adopts a new law/), referendums: count(/referendum/),
      crises: crisisKinds, survivors: alive.length, govs,
      records: (g.chronicle || []).reduce((o, r) => { o[r.t] = (o[r.t] || 0) + 1; return o; }, {}),
      growthMean: +(mean(growth) * 100).toFixed(2), growthSd: +(sd(growth) * 100).toFixed(2), growthTotalSd: +(sd(growthTotal) * 100).toFixed(2), calmFalling: +(calmGrowth.filter(x => x < 0).length / Math.max(1, calmGrowth.length)).toFixed(3),
      recessionShare: +(recessions / Math.max(1, nationYears)).toFixed(3), depressions,
      priceCV: +priceCV.toFixed(3), priceRange: +priceRange.toFixed(2),
      sol: +sol.toFixed(1), inequality: +ineq.toFixed(2),
      unemployment: +(mean(unemp) * 100).toFixed(2), unemploymentMax: +(Math.max(...unemp) * 100).toFixed(1), minWageOn: +mean(mwOn).toFixed(3), minWageLifted: +(mwLift.length ? mean(mwLift) * 100 : 0).toFixed(1),
      stability: +mean(stab).toFixed(1), crisisShare: +(lowStab.n / Math.max(1, lowStab.of)).toFixed(3),
      inflation: +(mean(infl) * 100).toFixed(2), inflationSd: +(sd(infl) * 100).toFixed(2), hyperinflation: infl.filter(x => x > 0.5).length, deflationShare: +(infl.filter(x => x < 0).length / Math.max(1, infl.length)).toFixed(3), rate: +(mean(rates) * 100).toFixed(2),
      unifications: count(/ unite: /), uni: +(mean(alive.map(c => c.uni || 0)) * 100).toFixed(1),
      currentMax: +mean(alive.map(c => Math.max(...Object.values(c.currents || { a: 0 })))).toFixed(3),
      gini: +mean(alive.map(c => c.gini || 0)).toFixed(3),
      // Services (14m step 1): the share of those at work who work in services, overall and in the richest and poorest thirds by output per head.
      ...(() => { const r = alive.filter(c => c.pop > 0).map(c => [c.econ.gdpRealM / c.pop, c.econ.serviceShare || 0]).sort((a, b) => b[0] - a[0]), n = Math.max(1, Math.floor(r.length / 3));
        return { svcShare: +(mean(r.map(x => x[1])) * 100).toFixed(2), svcRich: +(mean(r.slice(0, n).map(x => x[1])) * 100).toFixed(2), svcPoor: +(mean(r.slice(-n).map(x => x[1])) * 100).toFixed(2) }; })(), pensionShare: +(mean(alive.map(c => c.econ.pensionShare || 0)) * 100).toFixed(1), welfare: +mean(alive.map(c => c.policy.welfare || 0)).toFixed(2), pensionLaw: +mean(alive.map(c => ['none', 'contributory', 'state'].indexOf((c.laws && c.laws.pensions) || 'none'))).toFixed(2), uiLaw: +mean(alive.map(c => ['none', 'basic', 'generous'].indexOf((c.laws && c.laws.unemployment) || 'none'))).toFixed(2), literacy: +(mean(alive.map(c => c.econ.literacy || 0)) * 100).toFixed(1), healthSpend: +mean(alive.map(c => c.policy.health || 0)).toFixed(2), eduSpend: +mean(alive.map(c => c.policy.education || 0)).toFixed(2), healthLaw: +mean(alive.map(c => ['private', 'insurance', 'public'].indexOf((c.laws && c.laws.healthcare) || 'private'))).toFixed(2), schoolLaw: +mean(alive.map(c => ['church', 'primary', 'secondary'].indexOf((c.laws && c.laws.schooling) || 'church'))).toFixed(2),
      minorityLeague: count(/Minority Rights League/),
      urbanShare: +(mean(alive.map(c => c.urbanShare || 0)) * 100).toFixed(1), slumShare: +(mean(alive.map(c => c.slumShare || 0)) * 100).toFixed(2),
      rentBurden: +(mean(alive.map(c => c.rentBurden || 0)) * 100).toFixed(2), elderly: +(mean(alive.map(c => c.elderly || 0)) * 100).toFixed(1),
      popGrowth: +((Math.pow(g.countries.reduce((t, c) => t + (c.alive ? c.pop : 0), 0) / pop0, 1 / ${YEARS}) - 1) * 100).toFixed(2),
      minorityStart: +(minority0 * 100).toFixed(1), minorityEnd: +(mean(alive.map(c => c._minority || 0)) * 100).toFixed(1), grievance: +(mean(alive.map(c => c._grievance || 0)) * 100).toFixed(2),
      immigration: +(migrants / Math.max(1, alive.length) / ${YEARS} * 100).toFixed(3), claimWars: count(/bring its people/), claimsHeld: alive.reduce((t, c) => t + (c.claims || []).length, 0),
      creditGdp: +(mean(creditGdp) * 100).toFixed(1), confidence: +mean(conf).toFixed(2),
      bankingCrises: count(/Bank run|Banking crisis/), bankBailouts: count(/ bails out its banks\./), bankNationalized: count(/ nationalizes its banks\./), bankLetFail: count(/ lets its failing banks go under\./), pricesPaid: count(/ meets the price of the /), promisesBroken: count(/ breaks its promise to the /), billsForced: count(/ (decrees|forces through) "/), bankruptcyWaves: count(/Bankruptcies sweep/), firmFails: g.stats.firmFails || 0, firmTooBig: g.stats.firmTooBig || 0, firmBailouts: g.stats.firmBailouts || 0, firmRescueNat: g.stats.firmRescueNat || 0, firmLetFail: g.stats.firmLetFail || 0, firmBailoutCost: +((g.stats.firmBailoutCost || 0) * 100).toFixed(3), firmClosedLv: g.stats.firmClosedLv || 0, bankCountersShut: g.stats.bankCountersShut || 0, scandals: g.stats.scandals || 0, ownersArrested: g.stats.ownersArrested || 0,
      sovDefaults: count(/defaults on its debt/), debtCuts: count(/ announces sweeping spending cuts/), debtPrinting: count(/ starts printing money to pay its bills/), debtCrises: count(/Lenders refuse/),
      // Private savings no one has invested (the national investment pools, economy.js), and the named firms' cash,
      // against a year's output, summed over the world (QA issue #354: idle savings late in long games). Both are
      // in the economy's own units, as GDP is (money.js's price level converts them to money; it is not needed here).
      ...(() => { let pool = 0, cash = 0, y = 0; for (const c of alive) { pool += Math.max(0, c.econ.investPool || 0); for (const f of c.firms || []) cash += Math.max(0, f.cash || 0); y += yearlyOf(c.econ.gdpM || 0); }
        return { savingsPool: +(pool / Math.max(1, y) * 100).toFixed(2), firmCash: +(cash / Math.max(1, y) * 100).toFixed(2) }; })(),
      // Building levels standing at the end (all nations), and what buildings that wear out cost (economy.js, WEAR):
      // repairs against output, the share of capacity worn and unmended, and the levels left to decay that closed.
      ...(() => { let lv = 0, worn = 0, rep = 0, y = 0; for (const p of g.world.provinces) if (p.owner >= 0) for (const b of p.buildings) { lv += b.level; worn += b.worn || 0; }
        for (const c of alive) { rep += c.econ.repairY || 0; y += yearlyOf(c.econ.gdpM || 0); }
        return { levels: lv, wornShare: +(worn / Math.max(1, lv) * 100).toFixed(2), repairShare: +(rep / Math.max(1, y) * 100).toFixed(2), wornClosed: (g.stats.wornClosed || 0) }; })(),
      stateDebt: +(mean(alive.map(c => Math.max(0, -c.treasury) / Math.max(1e-6, c.gdpNom || c.gdp))) * 100).toFixed(1),
      acf: acfPairs.slice(1).map(P => { if (P.length < 10) return 0; const mx = mean(P.map(x => x[0])), my = mean(P.map(x => x[1])); let a = 0, bx = 0, by = 0; for (const [x, y] of P) { a += (x - mx) * (y - my); bx += (x - mx) ** 2; by += (y - my) ** 2; } return +(a / Math.sqrt(bx * by)).toFixed(2); }),
      sane: g.countries.filter(c => c.alive && ![c.stability, c.approval, c.gdp, c.treasury, c.pop].every(isFinite)).length,
      aggrWars, aggrDecided: aggrRec.filter(w => !g.wars.includes(w) && w.gainsA !== w.gainsB).length, aggrWon: aggrRec.filter(w => !g.wars.includes(w) && w.gainsA > w.gainsB).length,
      warAims: Object.assign({}, g.stats.warAims || {}),
      gpChanges, gpCount: +mean(gpN).toFixed(2), gpInd: +(gpIndHits / Math.max(1, gpIndOf) * 100).toFixed(1), inSphere: +mean(sphN.length ? sphN : [0]).toFixed(2), patronRebels: (g.stats && g.stats.patronRebels) || 0, alliances: (g.chronicle || []).filter(r => r.t === 'alliance').length,
      worldWars: (g.worldWars || []).length, worldWarMonths: +mean((g.worldWars || []).map(r => (r.end != null ? r.end : g.month) - r.start)).toFixed(1),
      joinedLate: count(/ enters the /), separatePeace: count(/separate peace/), revengeWars: count(/to avenge its defeat/), demagogues: count(/takes the lead of the .* nationalists/),
      stabInBack: count(/the stab in the back\./), mythSeeded: count(/army was never beaten in the field/), demagoguesInPower: count(/the demagogue of the defeat, comes to power/), enablingActs: count(/Parliament votes itself out of existence/), treatiesBroken: count(/repudiates the disarmament/), axisPacts: count(/ Axis\./),
      revanchismMean: +mean(revSamples).toFixed(3), revanchismHigh: +(revSamples.filter(x => x > 0.4).length / Math.max(1, revSamples.length)).toFixed(3),
      payCrises: count(/runs out of foreign currency/), goldAttacks: count(/Speculators attack the /), parityHeld: count(/defends its gold parity/), leftGold: count(/leaves the gold standard/), fxCrises: count(/currency collapses/), foreignDefaults: count(/defaults on its foreign debts/), squeezedShare: +(squeezed / Math.max(1, squeezeOf)).toFixed(3), squeezedHalf: +(squeezedHalf / Math.max(1, squeezeOf)).toFixed(3), squeezeSpell: sqLongest, demandMet: +(100 * metV / Math.max(1e-9, wantV)).toFixed(2), tradeShare: +(100 * tradeV / Math.max(1e-9, outV)).toFixed(2),
      extDebt: +(mean(alive.map(c => typeof extDebtOf === 'function' ? extDebtOf(c) / Math.max(0.01, c.gdp) : 0)) * 100).toFixed(1),
      figures: +mean(figCount).toFixed(2), famous: +mean(famousCount).toFixed(2), worksPublished: count(/ publishes "| unveils /),
      uprisingsCrushed: count(/ crushes the .* uprising/), uprisingsNegotiated: count(/ negotiates with the /),
      coups: count(/^(Military coup in|Palace coup in) /), coupsCrushed: count(/coup attempt by General .* is crushed/i),
      crackdownOrders: count(/: Crack Down on Dissent\\. /), purgeOrders: count(/: Purge the Officer Corps\\. /), emergencyOrders: count(/: Declare State of Emergency\\. /),
      crackdowns: (g.stats.crackdowns || {}).started || 0, crackdownsWon: (g.stats.crackdowns || {}).won || 0, crackdownsFailed: (g.stats.crackdowns || {}).failed || 0, crackdownMonths: (g.stats.crackdowns || {}).started ? +(((g.stats.crackdowns || {}).months || 0) / g.stats.crackdowns.started).toFixed(1) : 0,
      crackdownArrested: Math.round((g.stats.crackdowns || {}).arrested || 0), crackdownDead: Math.round(((g.stats.crackdowns || {}).dead || 0) + ((g.stats.crackdowns || {}).diedInside || 0)), crackdownLeaders: (g.stats.crackdowns || {}).leaders || 0, prisonMartyrs: (g.stats.crackdowns || {}).martyrs || 0,
      jailedEnd: Math.round(g.countries.reduce((s2, c) => s2 + (c.alive && typeof jailTotal === 'function' ? jailTotal(c) : 0), 0)),
      purges: (g.stats.purges || {}).started || 0, purgeArrested: (g.stats.purges || {}).arrested || 0, purgeStruck: (g.stats.purges || {}).struck || 0, purgeFled: (g.stats.purges || {}).fled || 0, purgeCoups: (g.stats.regimeBids || {}).counterWon || 0,
      emergencies: (g.stats.emergencies || {}).declared || 0, emergenciesLapsed: (g.stats.emergencies || {}).lapsed || 0, emergencyMonths: (g.stats.emergencies || {}).months || 0,
      civilWars: count(/^CIVIL WAR in /), civilReunifications: count(/ wins the .* Civil War and reunites /),
      civilSplits: count(/ ends in a lasting split:/), secessionWars: count(/^WAR OF SECESSION!/),
      d10, d10Wars: { n: d10WarEnds.length, decided: d10WarEnds.filter(x => x.decided).length, indWon: d10WarEnds.filter(x => x.decided && x.indWon).length,
        similarDecided: d10WarEnds.filter(x => x.decided && x.similar).length, similarIndWon: d10WarEnds.filter(x => x.decided && x.similar && x.indWon).length },
      // Great-power crises (16b): how many, how they ended, and the governments that fell after backing down.
      ...(() => { const S = g.stats.gpCrises || {}, ch = g.chronicle || [];
        const falls = ch.filter(r => r.t === 'backDown').filter(b => ch.some(r => r.t === 'regime' && r.a[0] === b.a[0] && r.m > b.m && r.m <= b.m + 24)).length;
        return { gpCrises: S.opened || 0, gpCrisisKin: S.kin || 0, gpCrisisDebt: S.debt || 0, gpConferences: S.conference || 0, gpBackDowns: (S.backDownA || 0) + (S.backDownB || 0), gpYielded: S.yielded || 0, gpCrisisWars: S.war || 0, gpBackDownFalls: falls }; })(),
      // Claiming unclaimed land (14f step 2): how much was settled, what it cost the soldiers and the people there.
      ...(() => { const C = (g.chronicle || []).filter(r => (r.t === 'colonized' && r.a.length === 1) || r.t === 'expedition'); const ok = C.filter(r => r.t === 'colonized');
        return { unclaimedSettled: free0 ? +((free0 - g.world.provinces.filter(p => p.owner < 0).length) / free0 * 100).toFixed(1) : 0, colonyClaims: ok.length, colonyFailed: C.length - ok.length,
          colonyKilled: Math.round((g.stats.colonyTakeKilled || 0) + (g.stats.colonyHeldKilled || 0)), colonyHeldKilled: Math.round(g.stats.colonyHeldKilled || 0),
          colonySoldiersLost: Math.round(g.stats.colonySoldiersDead || 0), colonyDisputes: (g.chronicle || []).filter(r => r.t === 'claimDispute').length,
          // The people already there (14f step 3): risings, land taken back, states founded, those who fled.
          colonyRisings: g.stats.colonyRisings || 0, colonyRisingsCrushed: g.stats.colonyRisingsCrushed || 0, colonyRisingsSettled: g.stats.colonyRisingsSettled || 0, colonyLost: g.stats.colonyLost || 0,
          peopleStates: g.stats.peopleStates || 0, colonyFled: Math.round(g.stats.colonyFled || 0), colonyRisingKilled: Math.round(g.stats.colonyRisingKilled || 0), colonyReliefs: g.stats.colonyReliefs || 0,
          // Who pays (14f step 4): what colonies yield and cost, their labour's dead, settlers, companies.
          ...(() => { const S = g.stats, G = []; for (const c of g.countries) if (c.alive && c.colonies && c.colonies.gar) for (const k in c.colonies.gar) G.push(c.colonies.gar[k]);
            return { coloniesHeld: G.length, coloniesPaying: G.filter(x => x.led && (x.led.tax || 0) >= (x.led.cost || 0)).length, coloniesChartered: G.filter(x => x.co != null).length, coloniesSettler: G.filter(x => x.kind === 'settle').length,
              colonyYield: Math.round((S.colonyYield || 0) / 1e6), colonyCost: Math.round((S.colonyCost || 0) / 1e6), colonyRemit: Math.round((S.colonyRemit || 0) / 1e6), colonyTaken: Math.round((S.colonyTaken || 0) / 1e6),
              colonyLaborBound: Math.round(S.colonyLaborBound || 0), colonyLaborForced: Math.round(S.colonyLaborForced || 0), colonySettlers: Math.round(S.colonySettlers || 0), colonyPushed: Math.round(S.colonyPushed || 0),
              colonyCharters: S.colonyCharters || 0, colonyChartersRevoked: S.colonyChartersRevoked || 0 }; })() }; })(),
    };
  })()`);
  worlds.push(w);
  process.stdout.write(`  ${w.seed} (${w.model}): ${w.msPerMonth} ms/month\n`);
}

const NUM = ['aggrWars', 'aggrDecided', 'aggrWon', 'embargoes', 'embargoJoins', 'blockades', 'treatiesSigned', 'treatiesKept', 'treatiesRepudiated', 'treatiesDefaulted', 'treatiesVoided', 'tradeDeals', 'regimeChanges', 'regimeBids', 'regimeBidsWon', 'regimeBidsFled', 'regimeBidsCarried', 'removalOps', 'removalDead', 'removalFled', 'removalRefused', 'wars', 'warMonthsMean', 'capitulations', 'negotiatedPeace', 'elections', 'hung', 'lawsAdopted', 'referendums', 'survivors',
  'unclaimedSettled', 'colonyClaims', 'colonyFailed', 'colonyKilled', 'colonyHeldKilled', 'colonySoldiersLost', 'colonyDisputes',
  'colonyRisings', 'colonyRisingsCrushed', 'colonyRisingsSettled', 'colonyLost', 'peopleStates', 'colonyFled', 'colonyRisingKilled', 'colonyReliefs',
  'coloniesHeld', 'coloniesPaying', 'coloniesChartered', 'coloniesSettler', 'colonyYield', 'colonyCost', 'colonyRemit', 'colonyTaken', 'colonyLaborBound', 'colonyLaborForced', 'colonySettlers', 'colonyPushed', 'colonyCharters', 'colonyChartersRevoked',
  'uprisingsCrushed', 'uprisingsNegotiated', 'civilWars', 'civilReunifications', 'civilSplits', 'secessionWars',
  'coups', 'coupsCrushed', 'crackdownOrders', 'purgeOrders', 'emergencyOrders', 'crackdowns', 'crackdownsWon', 'crackdownsFailed', 'crackdownMonths', 'crackdownArrested', 'crackdownDead', 'crackdownLeaders', 'prisonMartyrs', 'jailedEnd', 'purges', 'purgeArrested', 'purgeStruck', 'purgeFled', 'purgeCoups', 'emergencies', 'emergenciesLapsed', 'emergencyMonths',
  'savingsPool', 'firmCash', 'levels', 'wornShare', 'repairShare', 'wornClosed', 'growthMean', 'growthSd', 'growthTotalSd', 'calmFalling', 'recessionShare', 'depressions', 'priceCV', 'priceRange', 'sol', 'inequality', 'unemployment', 'unemploymentMax', 'minWageOn', 'minWageLifted', 'inflation', 'inflationSd', 'deflationShare', 'hyperinflation', 'rate', 'creditGdp', 'confidence', 'bankingCrises', 'bankBailouts', 'bankNationalized', 'bankLetFail', 'pricesPaid', 'promisesBroken', 'billsForced', 'budgetsPassed', 'budgetsFailed', 'budgetsForced', 'budgetDeals', 'budgetPromises', 'lawPromises', 'lawDeals', 'budgetFalls', 'snapElections', 'snapWon', 'snapLost', 'bankruptcyWaves', 'firmFails', 'firmTooBig', 'firmBailouts', 'firmRescueNat', 'firmLetFail', 'firmBailoutCost', 'firmClosedLv', 'bankCountersShut', 'scandals', 'ownersArrested', 'sovDefaults', 'debtCuts', 'debtPrinting', 'debtCrises', 'stateDebt', 'unifications', 'uni', 'currentMax', 'gini', 'pensionShare', 'welfare', 'pensionLaw', 'uiLaw', 'literacy', 'healthSpend', 'eduSpend', 'healthLaw', 'schoolLaw', 'minorityLeague', 'urbanShare', 'slumShare', 'rentBurden', 'elderly', 'popGrowth', 'minorityStart', 'minorityEnd', 'grievance', 'immigration', 'claimWars', 'claimsHeld', 'gpCrises', 'gpCrisisKin', 'gpCrisisDebt', 'gpConferences', 'gpBackDowns', 'gpYielded', 'gpCrisisWars', 'gpBackDownFalls', 'stability', 'crisisShare', 'gpCount', 'gpChanges', 'gpInd', 'inSphere', 'patronRebels', 'alliances', 'worldWars', 'worldWarMonths', 'joinedLate', 'separatePeace', 'revengeWars', 'demagogues', 'stabInBack', 'mythSeeded', 'demagoguesInPower', 'enablingActs', 'treatiesBroken', 'axisPacts', 'revanchismMean', 'revanchismHigh', 'payCrises', 'goldAttacks', 'parityHeld', 'leftGold', 'fxCrises', 'foreignDefaults', 'squeezedShare', 'squeezedHalf', 'squeezeSpell', 'demandMet', 'tradeShare', 'extDebt', 'figures', 'famous', 'worksPublished', 'msPerMonth'];
const LABEL = {
  stateLoans: 'Loans between states / world', loansWithTerms: '... of them with a condition', loanDefaults: 'Loans defaulted on / world', receiverships: 'Customs taken over for a debt / world', loansCalled: 'Loans called in / world', bailoutOffers: 'Bailouts offered by great powers / world',
  aggrWars: 'Wars of aggression / world', aggrDecided: 'Wars of aggression decided / world', aggrWon: 'Won by the side that started them / world',
  embargoes: 'Embargoes declared / world', embargoJoins: 'Embargoes joined at a partner\'s ask / world', blockades: 'Blockades begun / world', treatiesSigned: 'Peace treaties signed / world', treatiesKept: 'Treaties carried out to the end / world', treatiesRepudiated: 'Peace treaties repudiated / world', treatiesDefaulted: 'Reparations defaulted / world', treatiesVoided: 'Treaties voided by a new war / world', tradeDeals: 'Trade agreements standing at the end / world',
  regimeChanges: 'Regime changes / world', regimeBids: 'Bids to remake the state / world', regimeBidsWon: 'Bids that succeeded / world', regimeBidsFled: 'People who left after a bid / world', regimeBidsCarried: 'Bids started by events, movements, refusals / world', removalOps: 'Deportation, expulsion, massacre operations / world', removalDead: 'Dead in those operations / world', removalFled: 'Fled ahead of them / world', removalRefused: 'Operations the officers refused / world', wars: 'Wars / world', warMonthsMean: 'War length (months)', capitulations: 'Capitulations', negotiatedPeace: 'Negotiated peaces',
  unclaimedSettled: 'Unclaimed land settled, %', colonyClaims: 'Provinces claimed / world', colonyFailed: 'Expeditions driven out / world', colonyKilled: 'People killed taking land / world', colonyHeldKilled: '... of them holding it after / world', colonySoldiersLost: 'Soldiers dead taking and holding it', colonyDisputes: 'Claim disputes / world',
  coups: 'Coups / world', coupsCrushed: 'Coup attempts crushed / world', crackdownOrders: 'Crackdowns ordered (the action) / world', purgeOrders: 'Purges ordered (the action) / world', emergencyOrders: 'Emergencies declared (the action) / world',
  crackdowns: 'Crackdown operations begun / world', crackdownsWon: '... that broke the movement', crackdownsFailed: '... that fell short', crackdownMonths: 'Months a crackdown lasts', crackdownArrested: 'People arrested in crackdowns / world', crackdownDead: 'Dead in clashes and in prison / world', crackdownLeaders: 'Movement leaders arrested / world', prisonMartyrs: 'Named prisoners who died inside / world', jailedEnd: 'Political prisoners at the end / world',
  purges: 'Purge operations begun / world', purgeArrested: 'Generals arrested in purges / world', purgeStruck: 'Generals who struck first / world', purgeFled: 'Generals who fled a purge / world', purgeCoups: '... of those who struck, took power', emergencies: 'States of emergency enforced / world', emergenciesLapsed: '... that lapsed unenforced', emergencyMonths: 'Months under emergency / world',
  colonyRisings: 'Colony risings / world', colonyRisingsCrushed: '... broken by the garrison', colonyRisingsSettled: '... ended by citizenship or autonomy', colonyLost: 'Colonies taken back by their people / world', peopleStates: 'States founded by colonized peoples / world', colonyFled: 'People who fled colonies / world', colonyRisingKilled: 'Killed in colony risings / world', colonyReliefs: 'Relief columns sent / world',
  coloniesHeld: 'Colonies held at the end / world', coloniesPaying: '... whose taxes pay their garrison', coloniesChartered: '... run by a chartered company', coloniesSettler: '... open to settlers',
  colonyYield: 'Goods made in colonies, $M over the run', colonyCost: 'Garrisons\' supplies and pay, $M over the run', colonyRemit: 'Colony profit sent home, $M', colonyTaken: 'Colonized hands\' pay withheld, $M',
  colonyLaborBound: 'Dead under plantation labour / world', colonyLaborForced: 'Dead under forced labour / world', colonySettlers: 'Settlers / world', colonyPushed: 'Natives pushed off their land / world',
  colonyCharters: 'Colonies given to companies / world', colonyChartersRevoked: '... taken back / world',
  uprisingsCrushed: 'Uprisings crushed / world', uprisingsNegotiated: 'Uprisings negotiated / world', civilWars: 'Civil wars / world', civilReunifications: 'Civil war reunifications / world', civilSplits: 'Civil war lasting splits / world', secessionWars: 'Wars of secession / world',
  elections: 'Free elections', hung: 'Hung parliaments', lawsAdopted: 'Laws adopted', referendums: 'Referendum news', survivors: 'Nations surviving (of 14)',
  savingsPool: 'Idle savings, % of yearly GDP (end)', firmCash: 'Firms\' cash, % of yearly GDP (end)', levels: 'Building levels standing (end)', wornShare: 'Capacity worn and unmended, % (end)', repairShare: 'Building repairs, % of GDP (end)', wornClosed: 'Levels closed worn out / world',
  growthMean: 'GDP per person growth, mean %/yr', growthSd: 'GDP per person growth, std dev (pp)', growthTotalSd: 'Total GDP growth std dev, incl. borders', calmFalling: 'Calm years with falling GDP/person (target <0.2)', recessionShare: 'Share of nation-years with falling GDP/person', depressions: 'Depressions (GDP/person >10% below peak)',
  priceCV: 'World price volatility (CV)', priceRange: 'World price max/min ratio', sol: 'Living standard (end)', inequality: 'Upper/lower living standard',
  inflation: 'Inflation, mean %/yr', inflationSd: 'Inflation, std dev (pp)', deflationShare: 'Share of nation-years with deflation', hyperinflation: 'Nation-years above 50% inflation', rate: 'Interest rate, mean %', creditGdp: 'Private debt, % of GDP', confidence: 'Business confidence, mean', bankingCrises: 'Banking crises / world', bankBailouts: 'Banks bailed out / world', bankNationalized: 'Banks nationalized / world', bankLetFail: 'Banks left to fail / world', pricesPaid: 'Interest groups\' prices paid / world', promisesBroken: 'Promises broken / world', billsForced: 'Bills forced through / world', budgetsPassed: 'Budgets passed / world', budgetsFailed: 'Budgets voted down / world', budgetsForced: 'Budgets forced through / world', budgetDeals: 'Parties won over for a budget / world', budgetPromises: 'Won over by a promise for a budget / world', lawPromises: 'Won over by a promise for a law reform / world', lawDeals: 'Won over with money for a law reform / world', budgetFalls: 'Governments fallen over a budget / world', snapElections: 'Early elections called by AI governments / world', snapWon: 'Early elections won with a majority / world', snapLost: 'Early elections that cost the majority / world', bankruptcyWaves: 'Bankruptcy waves / world', firmFails: 'Named firms gone bankrupt / world', firmTooBig: 'Great firms failing, too big to fail / world', firmBailouts: 'Great firms bailed out / world', firmRescueNat: 'Failing great firms nationalized / world', firmLetFail: 'Great firms left to fail / world', firmBailoutCost: 'Firm rescues, treasury cost (% of a year\'s GDP, summed) / world', firmClosedLv: 'Named firms\' works closed in slumps / world', bankCountersShut: 'Bank counters closed in bank failures / world', scandals: 'Firm scandals / world', ownersArrested: 'Firm owners arrested / world', sovDefaults: 'Sovereign defaults / world', debtCuts: 'Debt crises answered with cuts / world', debtPrinting: 'Debt crises answered by printing / world', debtCrises: 'Sovereign debt crises / world', stateDebt: 'State debt, % of GDP (end)', unifications: 'Peaceful unifications / world', uni: 'University-educated, % (end)', currentMax: 'Strongest idea from abroad, mean (0-1)', gini: 'Income inequality (Gini)', svcShare: 'Working in services, % (end)', svcRich: 'Working in services, richest third, %', svcPoor: 'Working in services, poorest third, %', pensionShare: 'Pensions, % of welfare (end)', welfare: 'Welfare spending, % of GDP (end)', pensionLaw: 'Pensions law rung, 0-2 (end)', uiLaw: 'Unemployment insurance rung, 0-2 (end)', literacy: 'Literacy, % (end)', healthSpend: 'Health spending, % of GDP (end)', eduSpend: 'Education spending, % of GDP (end)', healthLaw: 'Health care law rung, 0-2 (end)', schoolLaw: 'Schooling law rung, 0-2 (end)', minorityLeague: 'Minority Rights League news', urbanShare: 'City dwellers, % of people (end)', slumShare: 'In slums, % of people (end)', rentBurden: 'Excess rent, % of urban income', elderly: 'Elderly, % of people (end)', popGrowth: 'World population growth, %/yr',
  minorityStart: 'Minorities, % of people (start)', minorityEnd: 'Minorities, % of people (end)', grievance: 'Minority grievance (x100)', immigration: 'Immigration, % of pop per year', claimWars: 'Wars to bring our people home', gpCount: 'Great powers, mean count', gpChanges: 'Great-power list changes / world (yearly)', gpInd: 'Great powers in the industrial third, %', inSphere: 'Independent nations in a sphere, mean', patronRebels: 'Patrons funding rebels in lost clients', alliances: 'Alliances signed / world', worldWars: 'World wars / world', worldWarMonths: 'World war length (months, if any)', joinedLate: 'Nations joining wars in progress', separatePeace: 'Separate peaces', revengeWars: 'Wars of revenge', demagogues: 'Demagogues rising', stabInBack: 'Stab-in-the-back crises', mythSeeded: 'Defeats with an undefeated army', demagoguesInPower: 'Demagogues coming to power', enablingActs: 'Enabling acts passed', treatiesBroken: 'Disarmament treaties broken', axisPacts: 'Revisionist pacts founded', revanchismMean: 'Revanchism, mean (0-1)', revanchismHigh: 'Share of nation-years revanchism > 0.4', payCrises: 'Balance-of-payments crises / world', goldAttacks: 'Attacks on gold parities / world', parityHeld: 'Gold parities defended / world', leftGold: 'Nations leaving gold / world', fxCrises: 'Currency crises (floating) / world', foreignDefaults: 'Defaults on foreign debt / world', squeezedShare: 'Share of nation-months with imports cut >10%', squeezedHalf: 'Share of nation-months with imports cut by half+', demandMet: 'Goods wanted that were had, % (at world prices)', tradeShare: 'Imports, % of output', squeezeSpell: 'Longest spell of imports cut by half+ (months)', extDebt: 'Foreign debt, % of GDP (end)', figures: 'Notable figures per nation', famous: 'Famous figures (renown 50+) / nation', worksPublished: 'Works published (in the news) / world', claimsHeld: 'Provinces claimed by nationalists (end)', gpCrises: 'Great-power crises / world', gpCrisisKin: '... over kin across a border', gpCrisisDebt: '... over a default', gpConferences: '... settled at a conference', gpBackDowns: '... ended by a side backing down', gpYielded: '... ended by the object giving way', gpCrisisWars: '... ended in war', gpBackDownFalls: 'Regime changes within 2 years of backing down', unemployment: 'Unemployment, mean %', unemploymentMax: 'Unemployment, worst %', minWageOn: 'Share of nation-months with a minimum wage', minWageLifted: 'Low-paid lifted by the minimum wage, % (where one)', stability: 'Stability, mean', crisisShare: 'Share of nation-months in crisis', msPerMonth: 'Speed (ms/month)',
};
const avg = k => worlds.reduce((s, w) => s + w[k], 0) / worlds.length;
const summary = {};
for (const k of NUM) summary[k] = +avg(k).toFixed(3);
// World-war length is averaged over the worlds that had one.
{ const ww = worlds.filter(w => w.worldWars > 0); summary.worldWarMonths = ww.length ? +(ww.reduce((s, w) => s + w.worldWarMonths, 0) / ww.length).toFixed(1) : 0; }
const crises = {};
for (const w of worlds) for (const k in w.crises) crises[k] = (crises[k] || 0) + w.crises[k] / worlds.length;

const report = { date: new Date().toISOString().slice(0, 10), seeds: SEEDS, years: YEARS, summary, crises, worlds };
let base = null;
const cmp = opt('compare');
if (cmp && fs.existsSync(cmp)) base = JSON.parse(fs.readFileSync(cmp, 'utf8'));

console.log(`\nBalance report: ${SEEDS} worlds × ${YEARS} years (${((Date.now() - t0) / 1000).toFixed(0)}s)\n`);
for (const k of NUM) {
  const v = summary[k], b = base && base.summary[k] != null ? base.summary[k] : null;
  const delta = b != null ? `   (baseline ${b}${b ? `, ${v >= b ? '+' : ''}${((v / b - 1) * 100).toFixed(0)}%` : ''})` : '';
  console.log(`  ${LABEL[k].padEnd(38)} ${String(v).padStart(9)}${delta}`);
}
const acfAvg = [0, 1, 2, 3, 4].map(i => +(worlds.reduce((t, w) => t + (w.acf ? w.acf[i] : 0), 0) / worlds.length).toFixed(2));
summary.acf = acfAvg;
console.log(`\n  Growth autocorrelation at 1..5 years: ${acfAvg.join('  ')}   (a cycle: positive at 1, negative at 3-5)`);
console.log('\n  Crises per world:');
for (const [k, v] of Object.entries(crises).sort((a, b) => b[1] - a[1])) console.log(`    ${k.padEnd(44)} ${v.toFixed(1)}`);
// Why AI nations went to war (waraims.js): the aim each war of aggression carried, per world.
const aims = {};
for (const w of worlds) for (const k in w.warAims || {}) aims[k] = (aims[k] || 0) + w.warAims[k] / worlds.length;
summary.warAims = aims;
if (Object.keys(aims).length) console.log('\n  Wars of aggression by aim, per world: ' + Object.entries(aims).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(' · '));
const recs = {};
for (const w of worlds) for (const k in w.records || {}) recs[k] = (recs[k] || 0) + w.records[k] / worlds.length;
if (Object.keys(recs).length) console.log('\n  History records per world: ' + Object.entries(recs).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(' · '));
// Design rule 10 (ROADMAP.md): industrial against agrarian thirds, pooled across worlds (each world's
// thirds averaged, then the ratio of the averages). Old baselines lack summary.rule10; the compare skips it then.
{
  const ws = worlds.filter(w => w.d10);
  const m = k => { const v = ws.map(w => w.d10[k]).filter(x => x != null && isFinite(x)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const r3 = x => x == null ? null : +x.toFixed(3);
  const W = worlds.reduce((o, w) => { for (const k in w.d10Wars || {}) o[k] = (o[k] || 0) + w.d10Wars[k]; return o; }, {});
  const R = {
    year: ws.length ? ws[0].d10.year : null, worlds: ws.length,
    indPc: r3(m('indPc')), agrPc: r3(m('agrPc')), pcRatio: m('indPc') && m('agrPc') ? r3(m('indPc') / m('agrPc')) : null,
    indSps: r3(m('indSps')), agrSps: r3(m('agrSps')), spsRatio: m('indSps') && m('agrSps') ? r3(m('indSps') / m('agrSps')) : null,
    indScore: r3(m('indScore')), agrScore: r3(m('agrScore')), indFac: r3(m('indFac')), agrFac: r3(m('agrFac')),
    warsInd: W.n || 0, warsDecided: W.decided || 0, warsIndWon: W.indWon || 0, warsSimilarDecided: W.similarDecided || 0, warsSimilarIndWon: W.similarIndWon || 0,
    rhoGp: r3(m('rhoGp')), rhoGdp: r3(m('rhoGdp')), machAll: r3(m('machAll')), machInd: r3(m('machInd')), machAgr: r3(m('machAgr')),
  };
  summary.rule10 = R;
  const B = base && base.summary && base.summary.rule10 ? base.summary.rule10 : null;
  const was = k => B && B[k] != null ? `   (baseline ${B[k]})` : '';
  const pct = x => x == null ? '-' : (x * 100).toFixed(1) + '%';
  console.log(`\n  Rule 10, industry and technology (year ${R.year}, most against least industrial third of each world, ${R.worlds} worlds):`);
  console.log(`    Industrial score (factory share + tech/2)   ${R.indScore} vs ${R.agrScore}   (factory share of workforce ${pct(R.indFac)} vs ${pct(R.agrFac)})`);
  console.log(`    Real output per 1,000 people / month        ${R.indPc} vs ${R.agrPc}   ratio ${R.pcRatio} (target >= 2)${was('pcRatio')}`);
  console.log(`    Army strength per soldier                   ${R.indSps} vs ${R.agrSps}   ratio ${R.spsRatio} (target about 1.5)${was('spsRatio')}`);
  console.log(`    Wars industrial vs agrarian third, won by the industrial side: ${R.warsIndWon} / ${R.warsDecided} decided (of ${R.warsInd}); similar population (within 2x): ${R.warsSimilarIndWon} / ${R.warsSimilarDecided}${B ? `   (baseline ${B.warsIndWon} / ${B.warsDecided})` : ''}`);
  console.log(`    Rank correlation of industry with great-power score ${R.rhoGp}, with GDP ${R.rhoGdp}${was('rhoGp')}`);
  console.log(`    Factory levels on a machine method          ${pct(R.machAll)} (industrial third ${pct(R.machInd)}, agrarian ${pct(R.machAgr)})`);
}
const bad = worlds.reduce((s, w) => s + w.sane, 0);
if (bad) console.log(`\n  WARNING: ${bad} sanity problems found.`);
const out = opt('out');
if (out) { fs.writeFileSync(out, JSON.stringify(report, null, 1)); console.log(`\nSaved to ${out}`); }
