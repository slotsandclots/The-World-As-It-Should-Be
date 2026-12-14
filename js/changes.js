'use strict';
// What changed and why (ROADMAP 14f, "Make the simulation's activity visible", step 1).
//
// The simulation moves a great deal every month that the player never sees: prices, shortages, jobs,
// how each class lives, the movements and interest groups, the polls, the budget, people leaving, what
// other nations think of us. Most of it drifts slowly, a little each month, so a month-to-month diff is
// mostly noise and a trend shows only on a chart nobody opens. This file keeps, for every measure, the
// value it had when the player was last told about it (its anchor). Each month, a measure that has moved
// far enough from its anchor, quickly or slowly, becomes an entry in the month's report, and the anchor
// moves to the new value. Every entry says what changed, from what to what and since when, and why: the
// parts of the measure that moved most in the same direction since the anchor, taken from the same
// breakdowns the simulation uses (the _why parts of approval, stability, unrest and legitimacy, the
// interest groups' loyalty parts, supply and demand for a price, and so on).
//
// The player's nation is followed in full; other nations too, for a few months (step 5, tickOtherChanges). The report is read-only on the simulation: it changes nothing
// and draws no random numbers, so the game plays the same with it or without it.
//
// game.changes = { player, anchors: { key: { v, m, parts } }, months: [{ m, items: [entry] }], mig }
// Saves keep the anchors only (changesForSave).
// entry: { key, cat, label, text, from, to, d (signed), good (true/false/null), since (month), causes: [[label, text, good]], tab, size }

const CHANGES = {
  KEEP: 24,     // months of reports kept
  SHOW: 12,     // most entries in one month's report (the largest first)
  CAUSES: 3,    // causes named for an entry
  OTHERS_KEEP: 3, // months of reports kept for other nations (step 5)
  OTHERS_SHOW: 6, // ... and their most entries in one month
};

// The categories of the report, in the order the window lists them.
const CHANGE_CATS = {
  politics: { name: 'Politics', icon: 'politics' },
  economy: { name: 'Economy', icon: 'coin' },
  prices: { name: 'Prices and shortages', icon: 'market' },
  people: { name: 'The people', icon: 'pops' },
  world: { name: 'Abroad', icon: 'diplomacy' },
};

// A breakdown's label without the numbers in brackets, so the same part matches from month to month
// ("Military spending (2.1% GDP)" and "Military spending (2.4% GDP)" are one part).
function changePartKey(label) { return String(label).replace(/\s*\([^)]*\)/g, '').trim(); }
function changePartsMap(parts) {
  const o = {};
  for (const p of parts || []) { const k = changePartKey(p[0]); o[k] = (o[k] || 0) + (+p[1] || 0); }
  return o;
}

// The parts that moved most since the anchor, in the direction of the change. sign: +1 the measure rose.
// fmt turns a part's change into text; goodUp says whether a rise in the measure is good.
function changeCauses(before, after, sign, fmt, goodUp) {
  if (!before || !after) return [];
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const rows = [];
  for (const k of keys) {
    const d = (after[k] || 0) - (before[k] || 0);
    if (Math.sign(d) === sign && Math.abs(d) > 1e-9) rows.push([k, d]);
  }
  rows.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  const top = rows.length ? Math.abs(rows[0][1]) : 0;
  return rows.filter(r => Math.abs(r[1]) >= top * 0.2).slice(0, CHANGES.CAUSES)
    .map(([k, d]) => [k, fmt(d), goodUp == null ? null : (d > 0) === goodUp]);
}

const chgPts = d => fmtSigned(d, Math.abs(d) < 10 ? 1 : 0);
const chgRatio = d => Math.round(Math.abs(Math.exp(d) - 1) * 100) + '%';
// A price's causes are changes in logs: supply (negated, so a fall pushes the price up), demand, the world price, freight, and trade cut-offs.
function chgPriceCause(d, k) { if (k === 'Cut off abroad') return d > 0 ? `cut off abroad: an embargo, a war or a blockade keeps ${chgRatio(-d).replace('%', '')}% of our imports out` : 'imports open again after an embargo, a war or a blockade'; return k === 'Supply' ? `supply ${d > 0 ? 'down' : 'up'} ${chgRatio(-d)}` : `${k.toLowerCase()} ${d > 0 ? 'up' : 'down'} ${chgRatio(d)}`; }
// A class's living standard: its income, the cost of what it buys (negated logs) and the share out of work (negated).
function chgSolCause(d, k) {
  if (k === 'Income') return `income ${d > 0 ? 'up' : 'down'} ${chgRatio(d)}`;
  if (k === 'Out of work') return `joblessness ${d > 0 ? 'down' : 'up'} ${Math.abs(d * 100).toFixed(1)} pts`;
  return `${k.toLowerCase()} ${d > 0 ? 'down' : 'up'} ${chgRatio(-d)}`;
}

// The measures the report follows, each read from the nation as it stands after the month:
// { key, cat, label, v, thr (how far from the anchor before it is news), goodUp, fmt (the value), parts,
//   causeFmt, tab, target (where it is heading, for the meters), noun (for the sentence) }
// C: the report store the measures are kept in (the player's, game.changes, unless given).
function changeMeasures(game, c, C) {
  if (C === undefined) C = game.changes;
  const out = [], E = c.econ, W = c._why || {};
  const meter = (key, label, goodUp, thr) => {
    const w = W[key];
    out.push({ key, cat: 'politics', label, v: c[key], thr, goodUp, fmt: v => String(Math.round(v)), parts: w ? changePartsMap(w.parts) : null, causeFmt: chgPts, tab: 'overview', target: w ? clamp(w.target, 0, 100) : null });
  };
  meter('approval', 'Approval', true, 3);
  meter('stability', 'Stability', true, 3);
  meter('unrest', 'Unrest', false, 3);
  meter('legitimacy', 'Legitimacy', true, 3);

  // The interest groups' loyalty, with the parts the simulation weighs.
  for (const f of FACTION_KEYS) {
    if (c.factions[f] == null) continue;
    const P = typeof factionLoyaltyParts === 'function' ? factionLoyaltyParts(game, c, f) : null;
    out.push({ key: 'ig:' + f, cat: 'politics', label: `Loyalty of ${f === 'business' ? 'business' : 'the ' + FACTIONS[f].name.toLowerCase()}`, v: c.factions[f], thr: 5, goodUp: true, fmt: v => String(Math.round(v)), parts: P ? changePartsMap(P.parts) : null, causeFmt: chgPts, tab: 'politics', target: P ? P.target : null });
  }

  // The movements: how much of the people stands behind each.
  if (c.movements && typeof MOVEMENTS !== 'undefined') for (const k of MOVEMENT_KEYS) {
    const m = c.movements[k];
    if (!m) continue;
    out.push({ key: 'mv:' + k, cat: 'politics', label: `The ${MOVEMENTS[k].name}`, v: m.support, thr: 3, goodUp: null, fmt: v => Math.round(v) + '% behind it', parts: null, tab: 'politics',
      note: m.support >= 5 ? `It wants: ${demandText(c, k).replace(/^./, s => s.toLowerCase())}.` : null });
  }

  // The polls, where elections are free.
  if (GOVS[c.gov].elections === 'free' && c.parties && c.parties.length > 1 && typeof computePolls === 'function') {
    const polls = computePolls(c);
    c.parties.forEach((p, i) => out.push({ key: 'poll:' + p.id, cat: 'politics', label: `${p.name} in the polls`, v: polls[i] * 100, thr: 4, goodUp: p.id === c.rulingParty ? true : null, fmt: v => Math.round(v) + '%', parts: null, tab: 'legislature' }));
  }

  if (E) {
    // Jobs, with the classes whose joblessness moved.
    const N = E.N || E.popType || {}, U = E.unempType || {}, uParts = {};
    for (const t of POP_KEYS) if (t !== 'peasants' && N[t] > 0) uParts[`${POP_TYPES[t].name} out of work`] = (U[t] || 0) / N[t] * 100;
    out.push({ key: 'unemp', cat: 'economy', label: 'Unemployment', v: (E.unemployment || 0) * 100, thr: 1, goodUp: false, fmt: v => v.toFixed(1) + '%', parts: uParts, causeFmt: d => fmtSigned(d, 1) + ' pts', tab: 'pops' });

    // The children taught, by who runs their schools; the church's income, by where it comes from (faith.js).
    const S = E.school, ch = c.church;
    if (S && S.kids > 0) out.push({ key: 'schools', cat: 'people', label: 'Children taught', v: (S.q || 0) * 100, thr: 4, goodUp: true, fmt: v => Math.round(v) + '% of those of school age',
      parts: { 'State schools': S.st / S.kids * 100, 'Church schools': S.ch / S.kids * 100, 'Private schools': S.pv / S.kids * 100 }, causeFmt: d => fmtSigned(d, 0) + ' pts', tab: 'pops' });
    const gdpM = E.gdpM || 0;
    if (ch && ch.init && gdpM > 0) out.push({ key: 'church', cat: 'politics', label: 'The church\'s income', v: ch.inc / gdpM * 100, thr: 0.25, goodUp: null, fmt: v => v.toFixed(2) + '% of GDP',
      parts: { 'Tithes': ch.tithe / gdpM * 100, 'The state\'s grants for its schools': (ch.aid + ch.grant) / gdpM * 100 }, causeFmt: d => fmtSigned(d, 2) + ' pts of GDP', tab: 'pops' });

    // Growth over the last year, and prices over the last year.
    const H = c.hist || {}, rg = H.rgdp;
    if (rg && rg.length > 13 && rg[rg.length - 13] > 0) {
      const gr = (rg[rg.length - 1] / rg[rg.length - 13] - 1) * 100;
      // (Its breakdown is the long-run trend, not this year's growth, so it names no causes.)
      out.push({ key: 'growth', cat: 'economy', label: 'Growth over the year', v: gr, thr: 1.5, goodUp: true, fmt: v => fmtSigned(v, 1) + '%', parts: null, tab: 'economy' });
    }
    if (typeof inflationYoY === 'function') {
      const ip = typeof inflationParts === 'function' ? changePartsMap(inflationParts(c)) : null;
      out.push({ key: 'infl', cat: 'economy', label: 'Inflation', v: inflationYoY(c) * 100, thr: 2, goodUp: false, fmt: v => fmtSigned(v, 1) + '% a year', parts: ip, causeFmt: d => fmtSigned(d, 1) + ' pts', tab: 'economy' });
    }

    // The budget's balance, as a share of the revenue, with the lines that moved.
    const B = c.budget;
    if (B && B.revenue > 0) {
      const base = B.revenue + (B.uiContrib || 0);
      const bp = { 'Income tax': B.incomeTax, 'Land tax': B.landTaxRev, 'Excise': B.exciseRev, 'Tariffs': B.tariffs, 'State firms': B.stateProfit,
        'Spending': -(B.spend - (B.ui || 0) - (B.subsidies || 0)), 'Unemployment pay': -(B.ui || 0), 'Subsidies': -(B.subsidies || 0), 'Interest on the debt': -(B.interest || 0) };
      out.push({ key: 'budget', cat: 'economy', label: 'The budget', v: B.net / base * 100, thr: 8, goodUp: true,
        fmt: () => (B.net >= 0 ? 'a surplus of ' : 'a deficit of ') + fmtMoney(Math.abs(B.net)) + ' a month', parts: bp, causeFmt: d => (d > 0 ? '+' : '−') + fmtMoney(Math.abs(d)), tab: 'economy', money: true });
    }

    // How each class lives: its income against the cost of what it buys.
    for (const t of POP_KEYS) {
      if (!(E.popType[t] > 0) || E.solType[t] == null) continue;
      const parts = { 'Income': Math.log(Math.max(1e-9, E.incType[t] || 1e-9)) };
      if (E.cost) { if (E.cost.basic > 0) parts['Cost of food and basics'] = -Math.log(E.cost.basic); if (E.cost.everyday > 0) parts['Cost of everyday goods'] = -Math.log(E.cost.everyday); }
      const ue = N[t] > 0 && t !== 'peasants' ? (U[t] || 0) / N[t] : 0;
      parts['Out of work'] = -ue;
      out.push({ key: 'sol:' + t, cat: 'people', label: `${POP_TYPES[t].name}' living standard`, v: E.solType[t], thr: 4, goodUp: true, fmt: v => String(Math.round(v)), parts, causeFmt: chgSolCause, causeSelf: true, tab: 'pops' });
    }

    // Prices: each good's local price, with supply, demand and the world price as its causes.
    const WM = game.worldMarket;
    for (const g of GOOD_KEYS) {
      const p = E.prices[g];
      if (!(p > 0)) continue;
      const parts = { 'Supply': -Math.log(Math.max(1e-9, (E.S && E.S[g]) || 1e-9)), 'Demand': Math.log(Math.max(1e-9, (E.D && E.D[g]) || 1e-9)) };
      if (WM && WM.prices && WM.prices[g] > 0) parts['World price'] = Math.log(WM.prices[g]);
      // Embargoes, the enemies we cannot buy from and blockades (embargo.js): the share of what the open world would
      // sell us that they keep out, as a log like the others (a rise pushes the price up).
      if (!LOCAL_GOODS[g]) parts['Cut off abroad'] = -Math.log(1 - Math.min(0.99, (E._cut && E._cut[g]) || 0));
      // Carriage on what we import of it (freight.js, 14o step 2): dearer freight, a dearer good at home.
      parts['Freight'] = Math.log(1 + ((E.imports && E.imports[g] > 0 && E.landed && E.landed[g] && E.landed[g][1]) || 0));
      out.push({ key: 'price:' + g, cat: 'prices', label: `${GOODS[g].name}`, v: Math.log(p), thr: Math.log(1.12), goodUp: null, fmt: () => '$' + (p < 10 ? p.toFixed(2) : Math.round(p)), parts, causeFmt: chgPriceCause, causeSelf: true, tab: 'market', ratio: true });
      // A shortage is news the month it begins and the month it ends.
      const f = E.fulfill && E.fulfill[g] != null ? E.fulfill[g] : 1;
      // Power short is a blackout (wave 2 brief 12): its causes are who draws more (homes, works, trams, railways)
      // and the stations sending out less.
      if (g === 'power' && E._powBy) {
        const B = E._powBy, lg = x => Math.log(Math.max(1e-6, x || 0)), bp = { 'Supply': -lg(E.S && E.S.power) };
        for (const [k, n] of [['homes', 'Homes on the mains'], ['works', 'Works on motors'], ['trams', 'Trams'], ['rail', 'Electric railways']]) if (B[k] > 0) bp[n] = lg(B[k]);
        out.push({ key: 'short:' + g, cat: 'prices', label: GOODS[g].name, v: f < 0.9 ? 1 : 0, thr: 1, state: true, blackout: true, goodUp: false, fulfill: f, tab: 'market', parts: bp,
          causeFmt: (d, k) => k === 'Supply' ? `the stations send out ${chgRatio(-d)} less` : `${k.toLowerCase()} draw ${chgRatio(d)} more`, causeSelf: true });
        continue;
      }
      out.push({ key: 'short:' + g, cat: 'prices', label: GOODS[g].name, v: f < 0.9 ? 1 : 0, thr: 1, state: true, goodUp: false, fulfill: f, tab: 'market', parts, causeFmt: chgPriceCause, causeSelf: true });
    }

    // People leaving and arriving: the year's count so far (peoples.js), as a share of the people.
    const migOut = c._migOut || 0, migIn = c._migIn || 0;
    const mc = C && C.mig;
    if (mc) {
      // The counters start again each year: carry the running total across.
      const dOut = migOut >= mc.out ? migOut - mc.out : migOut, dIn = migIn >= mc.in ? migIn - mc.in : migIn;
      mc.netTotal = (mc.netTotal || 0) + (dOut - dIn);
    }
    if (C) C.mig = { out: migOut, in: migIn, netTotal: mc ? mc.netTotal : 0 };
    const netTotal = C && C.mig ? C.mig.netTotal : 0;
    out.push({ key: 'emig', cat: 'people', label: 'Emigration', v: netTotal / Math.max(1, c.pop) * 100, thr: 0.25, goodUp: false, people: netTotal, tab: 'pops', emig: true });
  }

  // What other nations think of us.
  for (const id in c.relations) {
    const o = game.countries[id];
    if (!o || !o.alive || o.id === c.id) continue;
    out.push({ key: 'rel:' + id, cat: 'world', label: `Relations with ${o.name}`, v: c.relations[id], thr: 15, goodUp: true, fmt: v => fmtSigned(v, 0), parts: null, tab: 'diplomacy' });
  }
  return out;
}

function ensureChanges(game) {
  const C = game.changes;
  if (C && C.player === game.player) return C;
  return (game.changes = { player: game.player, anchors: {}, months: [] });
}

// The short form of an entry, for the outliner and the window's margin: "−4", "+14%", "+1.2 pts", "shortage".
// The staples: the goods of the basic needs (NEEDS.basic, economy.js), food, clothes and fuel. No good has a
// category of its own for them (GOODS' categories are Raw, Processed, Consumer, Industrial and Military).
function isStapleGood(g) {
  return typeof NEEDS !== 'undefined' && NEEDS.basic.some(n => n.goods.includes(g));
}

function changeShort(ms, a, d) {
  if (ms.state) return d > 0 ? 'shortage' : 'ended';
  if (ms.emig) return fmtPop(Math.abs(ms.people - (a.people || 0))) + (d > 0 ? ' out' : ' in');
  if (ms.ratio) return fmtSigned((Math.exp(d) - 1) * 100, 0) + '%';
  if (ms.key === 'budget') return d > 0 ? 'better' : 'worse';
  const pts = ms.key === 'unemp' || ms.key === 'infl' || ms.key === 'growth';
  return fmtSigned(d, pts ? 1 : 0) + (pts || ms.key.startsWith('mv:') || ms.key.startsWith('poll:') ? ' pts' : '');
}

// The sentence for one entry.
function changeText(game, ms, a, entry) {
  const up = entry.d > 0, since = game.month - a.m > 1 ? ` since ${gameDate(game, a.m)}` : '';
  if (ms.state) {
    const pf = Math.round((ms.fulfill || 0) * 100);
    if (ms.blackout) return up ? `Blackouts: the power stations meet only ${pf}% of the load; homes, trams and works go dark by turns.` : 'The lights are back on: the power stations meet the load again.';
    return up ? `Shortage of ${ms.label.toLowerCase()}: only ${pf}% of what people want to buy can be had.` : `The ${ms.label.toLowerCase()} shortage is over.`;
  }
  if (ms.emig) {
    const n = Math.abs(ms.people - (a.people || 0));
    return up ? `${fmtPop(n)} more people have left the country than came in${since}.` : `${fmtPop(n)} more people have come into the country than left${since}.`;
  }
  if (ms.key === 'budget') return `The budget has moved to ${ms.fmt(ms.v)}${since}.`;
  if (ms.ratio) return `${ms.label} ${up ? 'rose' : 'fell'} ${Math.round(Math.abs(Math.exp(entry.d) - 1) * 100)}% to ${ms.fmt(ms.v)}${since}.`;
  const verb = ms.key.startsWith('mv:') ? (up ? 'grew' : 'shrank') : ms.key.startsWith('rel:') ? (up ? 'improved' : 'worsened') : (up ? 'rose' : 'fell');
  let s = `${ms.label} ${verb} from ${ms.fmt(a.v)} to ${ms.fmt(ms.v)}${since}.`;
  if (ms.target != null && Math.abs(ms.target - ms.v) >= 3) s += ` It is heading toward ${Math.round(ms.target)}.`;
  if (ms.note) s += ' ' + ms.note;
  return s;
}

// Once a month, after the histories are kept (sim.js SYSTEMS): the month's report for the player's nation.
function tickChanges(game) {
  if (game.player == null || game.player < 0) return;
  const c = game.countries[game.player];
  if (!c || !c.alive) return;
  reportChanges(game, c, ensureChanges(game), CHANGES.KEEP, CHANGES.SHOW);
  tickOtherChanges(game);
}

// Other nations' changes (step 5 of "Seeing the simulation move"): the same report for every other living
// nation, so a rival's crisis or boom can be seen coming in the left-hand nation panel. Kept apart from the
// game (game._changesOf, not saved: after loading, a nation's report starts again from the next month) and
// for fewer months. Read-only on the simulation, like the player's report. Measured at about 8 ms a month
// for 14 nations on a medium world (a month takes about 110 ms).
function tickOtherChanges(game) {
  const O = game._changesOf || (game._changesOf = {});
  for (const o of game.countries) {
    if (o.id === game.player) continue;
    if (!o.alive) { delete O[o.id]; continue; }
    reportChanges(game, o, O[o.id] || (O[o.id] = { nation: o.id, anchors: {}, months: [] }), CHANGES.OTHERS_KEEP, CHANGES.OTHERS_SHOW);
  }
}

// The recent reports of another nation, the latest first ([] before its first report).
function changesOf(game, id) {
  if (id === game.player) { const C = game.changes; return C && C.player === game.player ? C.months.slice().reverse() : []; }
  const C = game._changesOf && game._changesOf[id];
  return C ? C.months.slice().reverse() : [];
}

// One nation's month: each measure that moved far enough from where it was last noted becomes an entry.
function reportChanges(game, c, C, keepMonths, show) {
  const first = !Object.keys(C.anchors).length;
  const items = [];
  for (const ms of changeMeasures(game, c, C)) {
    if (!isFinite(ms.v)) continue;
    const a = C.anchors[ms.key];
    const keep = { v: ms.v, m: game.month, parts: ms.parts || null, people: ms.people };
    if (!a || first) { C.anchors[ms.key] = keep; continue; }
    const d = ms.v - a.v;
    if (Math.abs(d) < ms.thr - 1e-9) continue;
    const good = ms.goodUp == null ? null : (d > 0) === ms.goodUp;
    const entry = { key: ms.key, cat: ms.cat, label: ms.label, from: a.v, to: ms.v, d, good, since: a.m, tab: ms.tab, size: Math.abs(d) / ms.thr, causes: [] };
    if (ms.parts && a.parts) {
      const raw = changeCauses(a.parts, ms.parts, Math.sign(d), x => x, null);
      const fmtC = (k, x) => ms.causeFmt ? ms.causeFmt(x, k) : ms.money ? fmtMoney(x) : fmtSigned(x, 1);
      // Whether the cause is good news for us: it pushed the measure the good way.
      const good = ms.goodUp == null ? null : (Math.sign(d) > 0) === ms.goodUp;
      entry.causes = raw.map(([k, x]) => [ms.causeSelf ? '' : k, fmtC(k, x), good]);
      // A meter can move a long way while its parts hardly change: it was already heading for a target far
      // from where it stood. Then the reason is what holds it there: its largest parts pulling that way.
      const moved = raw.reduce((t, r) => t + r[1], 0);
      if (ms.target != null && Math.abs(moved) < Math.abs(d) * 0.5) {
        const pull = Object.entries(ms.parts).filter(([k, x]) => !/^Base/i.test(k) && Math.sign(x) === Math.sign(d) && Math.abs(x) >= 0.5)
          .sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).slice(0, CHANGES.CAUSES);
        if (pull.length) { entry.causes = pull.map(([k, x]) => [k, fmtSigned(x, Math.abs(x) < 10 ? 1 : 0), good]); entry.pull = true; }
      }
    }
    entry.text = changeText(game, ms, a, entry);
    // A short form for the outliner and the window's margin: "−4", "+14%", "shortage".
    entry.short = changeShort(ms, a, d);
    // Shortages and prices are dearer news when the good is a staple (food, clothes, fuel).
    if (ms.cat === 'prices' && isStapleGood(ms.key.split(':')[1])) entry.size *= 1.5;
    if (ms.state) entry.size = ms.v ? 3 : 1.5;
    // Rising prices hurt buyers: a rise is bad news, a fall good, unless the change is the end of a shortage.
    if (ms.ratio) entry.good = d < 0;
    // Inflation is good news when it comes closer to a gentle 2% a year, from either side.
    if (ms.key === 'infl') entry.good = Math.abs(ms.v - 2) < Math.abs(a.v - 2);
    items.push(entry);
    C.anchors[ms.key] = keep;
  }
  if (first) return;
  items.sort((x, y) => y.size - x.size);
  C.months.push({ m: game.month, items: items.slice(0, show), more: Math.max(0, items.length - show) });
  if (C.months.length > keepMonths) C.months.splice(0, C.months.length - keepMonths);
}

// The latest report (the month just ended), or null.
function latestChanges(game) {
  const C = game.changes;
  if (!C || C.player !== game.player || !C.months.length) return null;
  const r = C.months[C.months.length - 1];
  return r.m === game.month ? r : null;
}

// How a top-bar figure moved over the last month, from the monthly histories: { d, prev } or null.
function monthDelta(c, key) {
  const H = c.hist && c.hist[key];
  if (!H || H.length < 2 || H[H.length - 1] == null || H[H.length - 2] == null) return null;
  return { d: H[H.length - 1] - H[H.length - 2], prev: H[H.length - 2] };
}

// Saves keep only where each measure was last reported ([value, month]), not the reports or their parts:
// saves are close to their size limit. After loading, the next months report from those anchors, naming
// causes again once a measure has been reported once more.
function changesForSave(game) {
  const C = game.changes;
  if (!C) return null;
  const a = {};
  for (const k in C.anchors) { const x = C.anchors[k]; a[k] = x.people != null ? [x.v, x.m, Math.round(x.people)] : [x.v, x.m]; }
  // The emigration count carried across the years (its running total) is the report's own state too.
  return { player: C.player, a, mig: C.mig || undefined };
}
function changesFromSave(d) {
  if (!d || !d.a) return null;
  const anchors = {};
  for (const k in d.a) { const x = d.a[k]; anchors[k] = { v: x[0], m: x[1], parts: null, people: x[2] }; }
  const out = { player: d.player, anchors, months: [] };
  if (d.mig) out.mig = d.mig;
  return out;
}
