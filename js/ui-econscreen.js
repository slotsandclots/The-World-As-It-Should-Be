'use strict';
// The economy screen: the whole economy on one wide window, in the manner of the politics screen
// (ui-govscreen.js). Left: the headline numbers, the budget, the tax and spending sliders, and where the
// money comes from and goes. Right: every industry as a tile (levels, how much of it runs, value added,
// return on a new level, the input it is shortest of, and a Build button), every good on the home market,
// and the classes. Read-only on the simulation: its buttons and sliders are the Economy page's own.

Object.assign(UI, {
  openEconScreen() {
    if (typeof Workspace === 'undefined') { this.tab = 'economy'; this.renderTab(); return; }
    const vw = window.innerWidth, vh = window.innerHeight;
    const w = Math.min(1060, vw - 40), h = Math.min(700, vh - 90);
    Workspace.openWindow('econscreen', null, null, { x: Math.max(12, Math.round((vw - w) / 2) - 200), y: 70, w, h });
  },

  viewEconScreen(c, g) {
    const es = this.es || (this.es = { tab: 'industry' });
    const t = (k, label) => `<button class="${es.tab === k ? 'active' : ''}" data-act="estab" data-k="${k}">${label}</button>`;
    const right = es.tab === 'goods' ? this.esGoodsHtml(c, g) : es.tab === 'classes' ? this.esClassesHtml(c, g) : this.esIndustryHtml(c, g);
    return `<div class="gs">${this.esLeftHtml(c, g)}<div class="gs-right"><div class="gs-tabs">${t('industry', 'Industries')}${t('goods', 'Goods')}${t('classes', 'Classes')}</div>${right}</div></div>`;
  },

  esLeftHtml(c, g) {
    const E = c.econ, debt = -c.treasury / (c.gdpNom || c.gdp), infl = typeof inflationYoY === 'function' ? inflationYoY(c) : 0;
    const kv = (k, v, cls, tip) => `<div class="kv"${tip ? ` data-tip="${tip}"` : ''}><span>${k}</span><span class="${cls || ''}"><b>${v}</b></span></div>`;
    let h = `<div class="gs-left"><div class="gs-box gs-head"><div class="gs-title">${esc(econModelOf(c).name)}</div><div class="grid2 small">
      ${kv('GDP', fmtMoney(c.gdp))}${kv('Per person', '$' + (c.gdpPerCap * 1000).toFixed(0))}
      ${kv('Growth', fmtSigned(typeof yearlyOf === 'function' ? yearlyOf(c.growthAvg * 100) : c.growthAvg * 1200) + '%/yr', c.growthAvg < 0 ? 'bad' : 'good', 'growth')}${kv('Inflation', pct(infl, 1), infl > 0.08 || infl < -0.01 ? 'bad' : '')}
      ${kv('Unemployment', pct(E.unemployment, 1), E.unemployment > 0.08 ? 'bad' : '')}${kv('Trade', fmtMoney(E.tradeBalance) + '/mo', E.tradeBalance < 0 ? 'bad' : 'good')}
      ${kv('Treasury', fmtMoney(c.treasury), c.treasury < 0 ? 'bad' : '', 'treasury')}${kv('Debt', debt > 0 ? pct(debt) + ' of GDP' : 'none', debt > 0.6 ? 'bad' : '')}</div></div>`;
    h += `<div class="gs-box es-budget small">${this.budgetHtml(c)}</div>`;
    h += `<div class="gs-box es-sliders"><div class="gs-sub">Taxes and spending</div>${this.policySlidersHtml(c, g)}<div id="budget-bill">${this.budgetBillHtml(c, g)}</div></div>`;
    h += `<div class="gs-box gs-pies">${this.donutHtml('es-rev', pieRevenue(g, c), { title: 'Revenue' })}${this.donutHtml('es-spend', pieSpending(g, c), { title: 'Spending' })}</div>`;
    return h + '</div>';
  },

  esIndustryHtml(c, g) {
    const E = c.econ, ind = nationalIndustry(g, c), pros = buildingProspects(g, c), subs = E.subsidies || {};
    const groups = {};
    for (const t of BUILDING_KEYS) (groups[BUILDINGS[t].kind] = groups[BUILDINGS[t].kind] || []).push(t);
    let h = `<div class="small es-funds"><span>State fund <b>${fmtMoney(E.statePool / 1e6)}</b></span><span>${ownersAllowed(c) ? `Private capital <b>${fmtMoney(E.investPool / 1e6)}</b>` : 'Only the state builds'}</span><span>Under construction <b>${E.projects.length}</b>${(E.queue || []).length ? ` · queued <b>${E.queue.length}</b>` : ''}</span></div>`;
    for (const kind in groups) {
      h += `<div class="gs-group"><div class="gs-group-title">${esc(kind)}</div><div class="es-tiles">`;
      for (const t of groups[kind]) {
        const def = BUILDINGS[t], o = ind[t], p = pros.find(x => x.t === t) || {};
        const ins = typeof inputsOf === 'function' ? inputsOf(E, t) : def.in;
        let short = null;
        for (const k in ins) if (E.fulfill[k] != null && (!short || E.fulfill[k] < E.fulfill[short])) short = k;
        const outG = Object.keys(def.out)[0], run = o.levels ? o.active : 0;
        h += `<div class="es-tile${o.levels ? '' : ' empty'}" title="${esc(`${def.name}: makes ${GOODS[outG].name} from ${Object.keys(ins).map(x => GOODS[x].name).join(', ') || 'nothing bought'}${def.res ? ' · needs ' + RES_INFO[def.res].toLowerCase() : ''}`)}">
          <div class="es-tile-head"><span>${esc(def.name)}</span><span class="es-lvl">${o.levels || '—'}${o.stateLevels ? ` <span class="st-pill">${o.stateLevels}st</span>` : ''}${subs[t] ? ' <span class="st-pill" title="Subsidized">sub</span>' : ''}</span></div>
          <div class="es-run"><i style="width:${Math.round(run * 100)}%" class="${run < 0.7 ? 'low' : ''}"></i></div>
          <div class="es-row"><span>Runs ${o.levels ? pct(run) : '—'}</span><span class="${o.va < 0 ? 'bad' : ''}" title="Value added per level, a month">VA/lvl ${o.levels ? fmtMoney(o.va / 1e6) : '—'}</span></div>
          <div class="es-row"><span>${short ? `<span class="${E.fulfill[short] < 0.85 ? 'bad' : 'muted'}" title="The input we are shortest of: share of demand met">${esc(GOODS[short].name)} ${pct(E.fulfill[short])}</span>` : '<span class="muted">no inputs</span>'}</span>
            <span class="${p.roi < 0.1 ? 'bad' : p.roi > 0.3 ? 'good' : ''}" title="Expected yearly return on a new level">${p.prov ? 'ROI ' + pct(p.roi) : ''}</span></div>
          <button class="micro" data-act="build" data-t="${t}" ${p.prov ? '' : 'disabled'} title="${esc(p.prov ? 'Build in ' + p.prov.name : p.reason || 'No room')}">Build +${fmtMoney((p.cost || 0) / 1e6)}</button></div>`;
      }
      h += '</div></div>';
    }
    return h + `<p class="small muted gs-legend">Bar: how much of each industry runs. VA/lvl: value added per level a month. The red figure is the input it is shortest of. Ownership, subsidies, choosing the province and the queue are on the Economy page.</p>`;
  },

  esGoodsHtml(c, g) {
    const E = c.econ, W = g.worldMarket, groups = {};
    const fmtQ = q => q >= 10000 ? (q / 1000).toFixed(0) + 'k' : q >= 1000 ? (q / 1000).toFixed(1) + 'k' : q.toFixed(0);
    for (const gk of GOOD_KEYS) (groups[GOODS[gk].cat] = groups[GOODS[gk].cat] || []).push(gk);
    let h = '';
    for (const cat in groups) {
      h += `<div class="gs-group"><div class="gs-group-title">${esc(cat)}</div><div class="es-tiles goods">`;
      for (const gk of groups[cat]) {
        const G = GOODS[gk], r = E.prices[gk] / G.base, wr = W.prices[gk] / G.base, f = E.fulfill[gk];
        const net = (E.exports[gk] || 0) - (E.imports[gk] || 0);
        h += `<div class="es-tile" data-tip="price:${gk}"><div class="es-tile-head"><span>${esc(G.name)}</span><span class="${r > 1.4 ? 'bad' : r < 0.75 ? 'good' : ''}" title="Price against the base price">${pct(r)}</span></div>
          <div class="es-row"><span class="muted">world ${pct(wr)}</span><span class="${f < 0.95 ? 'bad' : 'muted'}">met ${pct(f)}</span></div>
          <div class="es-row"><span>${fmtQ(E.S[gk])} / ${fmtQ(E.D[gk])}</span><span class="${net > 0.5 ? 'good' : net < -0.5 ? 'warn' : 'muted'}">${net > 0.5 ? '▲ ' + fmtQ(net) : net < -0.5 ? '▼ ' + fmtQ(-net) : 'no trade'}</span></div></div>`;
      }
      h += '</div></div>';
    }
    return h + `<p class="small muted gs-legend">Price and world price against the base price; supply / demand a month; ▲ exports, ▼ imports. Hover a good for its breakdown.</p>`;
  },

  esClassesHtml(c, g) {
    const E = c.econ, tot = POP_KEYS.reduce((s, t) => s + (E.popType[t] || 0), 0) || 1;
    let h = `<table class="list small"><tr><th>Class</th><th class="num">People</th><th class="num">Share</th><th class="num" title="Standard of living, against what the class expects">Living standard</th><th class="num">Out of work</th></tr>`;
    for (const t of POP_KEYS) {
      const N = E.popType[t] || 0, T = POP_TYPES[t];
      if (N <= 0) continue;
      const sol = E.solType[t] || 0, exp = SOL_EXPECT[T.strata], U = t === 'peasants' ? null : (E.unempType[t] || 0) / N;
      h += `<tr title="${esc(T.desc)}"><td>${esc(T.name)} <span class="muted">(${T.strata})</span></td><td class="num">${fmtPop(N)}</td><td class="num">${pct(N / tot)}</td><td class="num ${sol < exp - 5 ? 'bad' : sol > exp + 5 ? 'good' : ''}">${sol.toFixed(0)} <span class="muted">/ ${exp}</span></td><td class="num ${U > 0.08 ? 'bad' : ''}">${U == null ? '—' : pct(U, 1)}</td></tr>`;
    }
    h += '</table>';
    h += `<div class="gs-pies" style="margin-top:8px">${this.donutHtml('es-output', pieOutput(g, c), { title: 'Output by sector' })}${this.donutHtml('es-jobs', pieJobs(g, c), { title: 'Jobs' })}</div>`;
    return h;
  },
});
