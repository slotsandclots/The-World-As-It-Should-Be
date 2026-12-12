'use strict';
// Generated History Book & Verdict of History (ROADMAP: "The world newspaper and a generated history book").
// Strictly read-only and DOM-free: summarizes the reign, era chapters, notable figures,
// world powers, and historical verdict directly from existing simulation logs and series.

const HB_ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX'];

function hbRoman(n) {
  return HB_ROMAN[n - 1] || String(n);
}

function hbSeriesEndpoints(nation, key, fallbackNow) {
  const hy = nation && nation.histY && nation.histY[key];
  const hm = nation && nation.hist && nation.hist[key];
  let first = null;
  if (hy && hy.length) first = hy.find(v => v != null);
  if (first == null && hm && hm.length) first = hm.find(v => v != null);
  const last = fallbackNow != null ? fallbackNow : (hm && hm.length ? hm[hm.length - 1] : first);
  return { first: first != null ? first : last, last };
}

const HB_PEACE_TITLES = ['Years of Quiet Industry', 'A Time of Peace and Commerce', 'The Steady Years', 'An Era of Consolidation'];

function hbChapterTitle(index, stats, hasWorldWar) {
  if (hasWorldWar) return 'The Great Conflagration';
  if (stats.coups >= 2) return 'Years of Upheaval';
  if (stats.crises >= 2) return 'The Financial Storm';
  if (stats.wars >= 2) return 'Drums of War';
  if (stats.coups >= 1) return 'A Turning of the State';
  if (stats.crises >= 1) return 'Years of Trial';
  if (stats.wars >= 1) return 'The Clash of Arms';
  if (index === 0) return 'The Founding Years';
  if (stats.elections >= 2) return 'An Era of Ballots and Reform';
  if (stats.culture >= 2) return 'A Flourishing of Letters and Thought';
  if (stats.tech >= 1 && index % 2 === 1) return 'An Age of Invention';
  return HB_PEACE_TITLES[index % HB_PEACE_TITLES.length];
}

function hbVerdict(summary, nation, stats, rankGdp, totalAlive) {
  const badges = [];
  if (summary.monthsElapsed < 12) {
    return {
      title: 'The Opening Chapter',
      grade: '—',
      subtitle: 'Too early for the verdict of history — let at least a year pass to judge this reign.',
      badges: [{ label: summary.govName, cls: 'info' }],
      prose: `${summary.formalName} stands at the threshold of a new era under ${summary.leader}. The chroniclers await the first years of your rule.`,
    };
  }
  let score = 50;
  // 1. Real GDP per capita growth
  if (summary.gdpPerCapPct != null) {
    if (summary.gdpPerCapPct >= 30) { score += 22; badges.push({ label: 'Economic Miracle', cls: 'good' }); }
    else if (summary.gdpPerCapPct >= 12) { score += 14; badges.push({ label: 'Rising Prosperity', cls: 'good' }); }
    else if (summary.gdpPerCapPct >= 3) { score += 6; badges.push({ label: 'Steady Growth', cls: 'good' }); }
    else if (summary.gdpPerCapPct <= -10) { score -= 18; badges.push({ label: 'Economic Contraction', cls: 'bad' }); }
    else if (summary.gdpPerCapPct < -2) { score -= 8; badges.push({ label: 'Hard Times', cls: 'warn' }); }
  }
  // 2. Living standard progress
  const solDelta = summary.solNow - summary.solStart;
  if (solDelta >= 5) { score += 12; badges.push({ label: 'Uplifted People', cls: 'good' }); }
  else if (solDelta >= 2) { score += 6; }
  else if (solDelta <= -4) { score -= 12; badges.push({ label: 'Impoverished', cls: 'bad' }); }
  // 3. Stability & freedom
  if (summary.stabilityNow >= 65) score += 10;
  else if (summary.stabilityNow < 35) { score -= 14; badges.push({ label: 'Brink of Collapse', cls: 'bad' }); }
  if (summary.freedomNow >= 70 && summary.stabilityNow >= 50) { score += 8; badges.push({ label: 'Free & Orderly', cls: 'good' }); }
  else if (summary.freedomNow <= 25 && summary.stabilityNow >= 60) { badges.push({ label: 'Iron Order', cls: 'warn' }); }
  // 4. Great Power standing & crises
  if (rankGdp <= Math.max(2, Math.ceil(totalAlive / 4))) { score += 10; badges.push({ label: 'Great Power', cls: 'gold' }); }
  if (stats.homeCoups > 0) { score -= 8; badges.push({ label: 'Regime Shaken', cls: 'warn' }); }
  if (stats.homeCrises > 0 && summary.stabilityNow >= 55) { score += 4; badges.push({ label: 'Weathered the Storm', cls: 'info' }); }
  if (!summary.alive) { score = 10; badges.unshift({ label: 'Fallen State', cls: 'bad' }); }

  let grade = 'C', title = 'A Mixed Legacy';
  if (!summary.alive) { grade = 'F'; title = 'Vanished from the Map'; }
  else if (score >= 86) { grade = 'S'; title = 'The Golden Age'; }
  else if (score >= 72) { grade = 'A'; title = 'Architects of Modernity'; }
  else if (score >= 58) { grade = 'B'; title = 'Stewards of the Nation'; }
  else if (score >= 44) { grade = 'C'; title = 'A Turbulent Passage'; }
  else { grade = 'D'; title = 'Years of Iron and Ash'; }

  const gdpPhrase = summary.gdpPerCapPct != null
    ? (summary.gdpPerCapPct >= 5
      ? `Real output per person rose ${summary.gdpPerCapPct.toFixed(1)}%`
      : summary.gdpPerCapPct <= -5
        ? `Real output per person fell ${Math.abs(summary.gdpPerCapPct).toFixed(1)}%`
        : 'Real output per person held roughly steady')
    : 'The national accounts are still taking shape';
  const solPhrase = solDelta >= 2
    ? `and living standards climbed from ${summary.solStart.toFixed(0)} to ${summary.solNow.toFixed(0)}`
    : solDelta <= -2
      ? `while living standards slipped from ${summary.solStart.toFixed(0)} to ${summary.solNow.toFixed(0)}`
      : `with average living standards near ${summary.solNow.toFixed(0)}`;
  const prose = `Over ${summary.yearsText}, ${summary.formalName} stood #${rankGdp} of ${totalAlive} nations in real GDP. ${gdpPhrase}, ${solPhrase}. Stability rests at ${Math.round(summary.stabilityNow)} under ${summary.leader}.`;

  return {
    title,
    grade,
    subtitle: `${summary.startYear}–${summary.currentYear} · ${summary.yearsText}`,
    badges: badges.slice(0, 4),
    prose,
  };
}

function buildHistoryBook(game, readerId, scope) {
  const mode = scope === 'world' ? 'world' : 'nation';
  const countries = (game && game.countries) || [];
  const alive = countries.filter(x => x && x.alive);
  const fallen = countries.filter(x => x && !x.alive && !x.unborn);
  const pid = readerId != null && countries[readerId] ? readerId : (game && game.player >= 0 ? game.player : 0);
  const nation = countries[pid] || alive[0] || countries[0];
  const byGdp = alive.slice().sort((a, b) => (b.gdp || 0) - (a.gdp || 0));
  const rankGdp = nation ? Math.max(1, byGdp.findIndex(x => x.id === nation.id) + 1) : 1;

  const startYear = (game && game.startYear) || 1950;
  const monthsElapsed = (game && game.month) || 0;
  const currentYear = startYear + Math.floor(monthsElapsed / 12);
  const fullYears = Math.floor(monthsElapsed / 12);
  const remMonths = monthsElapsed % 12;
  const yearsText = fullYears > 0
    ? `${fullYears} year${fullYears > 1 ? 's' : ''}${remMonths ? `, ${remMonths} mo` : ''}`
    : `${monthsElapsed} month${monthsElapsed === 1 ? '' : 's'}`;

  const gdpEp = hbSeriesEndpoints(nation, 'gdp', nation ? nation.gdp : 0);
  const popNowM = nation ? Math.round((nation.pop || 0) / 1e4) / 100 : 0;
  const popEp = hbSeriesEndpoints(nation, 'pop', popNowM);
  const solNow = nation && nation.econ ? (nation.econ.avgSol || 0) : 0;
  const solEp = hbSeriesEndpoints(nation, 'sol', solNow);
  const pcStart = popEp.first > 0.001 ? gdpEp.first / popEp.first : null;
  const pcNow = popEp.last > 0.001 ? gdpEp.last / popEp.last : null;
  const gdpPerCapPct = pcStart && pcNow ? (pcNow / pcStart - 1) * 100 : null;

  const summary = {
    id: nation ? nation.id : -1,
    name: nation ? nation.name : 'World',
    formalName: nation && typeof formalName === 'function' ? formalName(nation) : (nation ? nation.name : 'World'),
    gov: nation ? nation.gov : 'democracy',
    govName: nation && typeof GOVS !== 'undefined' && GOVS[nation.gov] ? GOVS[nation.gov].name : 'Republic',
    leader: nation && typeof leaderLine === 'function' ? leaderLine(nation) : 'Head of State',
    color: nation ? nation.color : '#888',
    alive: !!(nation && nation.alive),
    startYear,
    currentYear,
    monthsElapsed,
    yearsText,
    provinces: nation ? (nation.provinceCount || 0) : 0,
    gdpStart: gdpEp.first || 0,
    gdpNow: gdpEp.last || 0,
    popStartM: popEp.first || 0,
    popNowM: popEp.last || 0,
    gdpPerCapPct,
    solStart: solEp.first || solNow,
    solNow,
    stabilityNow: nation ? (nation.stability || 0) : 0,
    approvalNow: nation ? (nation.approval || 0) : 0,
    freedomNow: nation ? (nation.freedom || 0) : 0,
    termsWon: nation ? (nation.termsWon || 0) : 0,
    rankGdp,
    totalAlive: alive.length,
    totalFallen: fallen.length,
    worldWarsCount: (game && game.worldWars ? game.worldWars.length : 0),
    activeWars: (game && game.wars ? game.wars.length : 0),
  };

  // Partition log into era chapters (2-year spans for early games, 5-year spans for longer campaigns).
  const rawLog = ((game && game.log) || []).filter(entry => entry && entry.kind !== 'action');
  const filteredLog = mode === 'nation'
    ? rawLog.filter(entry => (entry.ids && entry.ids.includes(summary.id)) || /world war|Great War|peace conference|Treaty of/i.test(entry.text || ''))
    : rawLog;
  const spanYears = fullYears >= 10 ? 5 : fullYears >= 4 ? 2 : 1;
  const spanMonths = spanYears * 12;
  const gps = new Set(typeof greatPowers === 'function' ? greatPowers(game) : []);
  const neighbors = new Set(typeof getNeighbors === 'function' && nation ? getNeighbors(game, nation.id) : []);

  const buckets = new Map();
  for (const entry of filteredLog) {
    const idx = Math.floor((entry.m || 0) / spanMonths);
    let list = buckets.get(idx);
    if (!list) { list = []; buckets.set(idx, list); }
    list.push(entry);
  }
  const bucketKeys = [...buckets.keys()].sort((a, b) => a - b);
  const chapters = [];
  const tally = { homeWars: 0, homeCoups: 0, homeCrises: 0, worldWars: summary.worldWarsCount };
  for (const entry of rawLog) {
    if (!entry.ids || !entry.ids.includes(summary.id)) continue;
    const tx = entry.text || '';
    if (entry.kind === 'war' && /declares war|declare war/i.test(tx)) tally.homeWars++;
    if (/revolution|coup|overthrown|proclaimed/i.test(tx)) tally.homeCoups++;
    if (entry.kind === 'crisis' || /defaults|banking crisis|bank run/i.test(tx)) tally.homeCrises++;
  }

  for (let i = 0; i < bucketKeys.length; i++) {
    const k = bucketKeys[i];
    const items = buckets.get(k);
    const fromYear = startYear + k * spanYears;
    const toYear = Math.min(currentYear, fromYear + spanYears - 1);
    const chStats = {
      wars: items.filter(x => x.kind === 'war' && /declares war|capitulates|peace|World War|Great War/i.test(x.text || '')).length,
      coups: items.filter(x => /revolution|coup|overthrown|proclaimed|breaks away/i.test(x.text || '')).length,
      crises: items.filter(x => x.kind === 'crisis' || /defaults|banking crisis|bank run|collapses/i.test(x.text || '')).length,
      elections: items.filter(x => x.kind === 'election').length,
      culture: items.filter(x => x.kind === 'culture').length,
      tech: items.filter(x => x.kind === 'tech').length,
    };
    const hasWW = items.some(x => /world war|Great War|peace conference/i.test(x.text || ''));
    const scored = typeof pickStories === 'function' && typeof storyScore === 'function'
      ? pickStories(items, entry => storyScore(game, entry, summary.id, gps, neighbors), 8)
      : items.slice(0, 8).map(entry => ({ l: entry, score: 1 }));
    // Present each chapter's turning points in chronological order so it reads like history.
    scored.sort((a, b) => (a.l.m - b.l.m) || (a.i - b.i));
    const entries = scored.map(x => {
      const split = typeof splitHeadline === 'function' ? splitHeadline(x.l.text) : { head: x.l.text, deck: '' };
      return {
        m: x.l.m,
        date: typeof gameDate === 'function' ? gameDate(game, x.l.m) : String(x.l.m),
        kind: x.l.kind || 'info',
        head: split.head,
        deck: split.deck,
        home: !!(x.l.ids && x.l.ids.includes(summary.id)),
      };
    });
    chapters.push({
      num: i + 1,
      roman: hbRoman(i + 1),
      fromYear,
      toYear,
      title: hbChapterTitle(i, chStats, hasWW),
      stats: chStats,
      entries,
      totalEvents: items.length,
    });
  }

  // Notable figures: combine Hall of Memory (deceased) + top living renowned figures.
  const figurePool = [];
  for (const h of ((game && game.hall) || [])) {
    if (!h) continue;
    if (mode === 'nation' && h.country !== summary.id && !(h.country == null && h.nation === summary.name)) continue;
    const owner = h.country != null ? countries[h.country] : null;
    figurePool.push({
      name: h.name,
      kind: h.kind || 'figure',
      nation: owner ? owner.name : (h.nation || 'Unknown'),
      renown: h.renown || 0,
      living: false,
      note: h.work || h.note || 'Remembered in history',
    });
  }
  for (const cn of alive) {
    if (mode === 'nation' && cn.id !== summary.id) continue;
    for (const fig of (cn.figures || [])) {
      if (!fig || (fig.renown || 0) < 12) continue;
      const bestWork = fig.works && fig.works.length ? fig.works[fig.works.length - 1] : null;
      figurePool.push({
        name: fig.name,
        kind: fig.kind || 'figure',
        nation: cn.name,
        renown: fig.renown || 0,
        living: true,
        note: bestWork ? (bestWork.title || bestWork.name || 'Notable work') : 'Active figure',
      });
    }
  }
  figurePool.sort((a, b) => b.renown - a.renown);
  const figures = figurePool.slice(0, 8);

  const powers = byGdp.slice(0, 8).map((cn, idx) => ({
    rank: idx + 1,
    id: cn.id,
    name: cn.name,
    color: cn.color,
    gov: cn.gov,
    gdp: cn.gdp || 0,
    pop: cn.pop || 0,
    stability: cn.stability || 0,
    gp: gps.has(cn.id),
    isPlayer: cn.id === summary.id,
  }));

  const verdict = hbVerdict(summary, nation, tally, rankGdp, alive.length);
  return { mode, summary, verdict, chapters, figures, powers, tally };
}
