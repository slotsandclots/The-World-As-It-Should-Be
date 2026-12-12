'use strict';
// Seeing the simulation move, step 2 (ROADMAP, "Seeing the simulation move"): arrows on the pages' numbers.
// The top bar already shows how approval and stability moved over the month (changes.js monthDelta). The
// pages show their figures as they stand, with no sign of which way they are going. This file remembers,
// for the player's nation, the figures the pages show (unemployment, each class's living standard and
// joblessness, each good's price at home, each party in the polls) as they stood when each month began,
// and draws a small arrow beside a figure for how far it has moved since the month before began.
//
// Read-only on the simulation: the memory lives in the interface (UI._trend), is not saved and draws no
// random numbers. After a load (or a new game) the arrows appear once two months have begun.

Object.assign(UI, {
  // The figures the pages show, as they stand now.
  trendSnapshot(g, c) {
    const E = c.econ, s = {};
    if (!E) return s;
    s.unemp = (E.unemployment || 0) * 100;
    s.sol = E.avgSol || 0;
    for (const t of POP_KEYS) {
      const n = E.popType && E.popType[t];
      if (!(n >= 1)) continue;
      if (E.solType && E.solType[t] != null) s['sol:' + t] = E.solType[t];
      if (t !== 'peasants' && E.unempType) s['jobless:' + t] = (E.unempType[t] || 0) / n * 100;
    }
    if (E.prices) for (const k of GOOD_KEYS) if (E.prices[k] > 0) s['price:' + k] = Math.log(E.prices[k]);
    if (GOVS[c.gov].party === 'multi' && c.parties && c.parties.length > 1 && typeof computePolls === 'function') {
      const polls = computePolls(c);
      c.parties.forEach((p, i) => { s['poll:' + p.id] = (polls[i] || 0) * 100; });
    }
    return s;
  },

  // Keep the memory up to date: when a new month has begun, the figures as they stood at the start of the
  // month before become the baseline. Called before a page is drawn.
  trendUpdate(g, c) {
    if (!g || !c) return null;
    let T = this._trend;
    if (!T || T.g !== g || T.player !== c.id) T = this._trend = { g, player: c.id, m: null, cur: null, prev: null, prevM: null };
    if (T.m !== g.month) {
      if (T.cur && T.m != null && T.m < g.month) { T.prev = T.cur; T.prevM = T.m; }
      else if (T.m != null && T.m > g.month) { T.prev = null; T.prevM = null; }
      T.cur = this.trendSnapshot(g, c);
      T.m = g.month;
    }
    return T;
  },

  // How far a figure has moved since the month before began: { d, since } or null when unknown.
  trendDelta(c, key, now) {
    const T = this._trend, g = App.game;
    if (!T || T.g !== g || !c || T.player !== c.id || !T.prev || T.prev[key] == null || !isFinite(now)) return null;
    return { d: now - T.prev[key], since: T.prevM };
  },

  // The arrow beside a figure. kind: 'pts' (percentage points), 'num' (a plain number such as a living
  // standard) or 'ratio' (a log price: shown as a percent change). goodUp: whether a rise is good news
  // (true, false, or null for neither). min: the smallest move worth an arrow.
  trendArrow(c, key, now, opts) {
    const o = opts || {}, m = this.trendDelta(c, key, now);
    if (!m) return '';
    const kind = o.kind || 'num';
    const shown = kind === 'ratio' ? (Math.exp(m.d) - 1) * 100 : m.d;
    const min = o.min != null ? o.min : kind === 'ratio' ? 2 : kind === 'pts' ? 0.1 : 0.5;
    if (Math.abs(shown) < min) return '';
    const up = shown > 0;
    const cls = o.goodUp == null ? 'muted' : up === o.goodUp ? 'good' : 'bad';
    const dp = kind === 'ratio' || Math.abs(shown) >= 10 ? 0 : 1;
    const txt = Math.abs(shown).toFixed(dp) + (kind === 'ratio' ? '%' : '');
    const unit = kind === 'ratio' ? '' : kind === 'pts' ? ' points' : '';
    const g = App.game;
    const since = g && m.since != null ? ` since ${gameDate(g, m.since)}` : '';
    return ` <span class="${cls} tb-delta page-trend" data-trend="${esc(key)}" title="${up ? 'Up' : 'Down'} ${txt}${unit}${since}">${up ? '▲' : '▼'}${txt}</span>`;
  },
});
