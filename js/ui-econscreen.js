'use strict';
// The economy screen: the whole economy on one wide window, in the manner of the politics screen
// (ui-govscreen.js). Left: the headline numbers, the budget, the tax and spending sliders, and where the
// money comes from and goes. Right: every industry as a tile (levels, how much of it runs, value added,
// return on a new level, the input it is shortest of, and a Build button), every good on the home market,
// and the classes. Read-only on the simulation: its buttons and sliders are the Economy page's own.

// Horizontal bars, drawn in HTML so they follow the theme. rows: [{ label, value, max?, mark?, cls?, text, tip?, act? }].
// mark: a tick on the bar (an expectation or a 100% line), in the bar's units.
function esBars(rows, max) {
  const M = max || Math.max(1e-9, ...rows.map(r => Math.max(r.value, r.mark || 0)));
  return `<div class="es-bars">${rows.map(r => `<div class="es-bar"${r.tip ? ` title="${esc(r.tip)}"` : ''}${r.act || ''}><span class="es-bar-lbl">${esc(r.label)}</span><span class="es-bar-track"><i class="${r.cls || ''}" style="width:${Math.max(0, Math.min(100, r.value / M * 100)).toFixed(1)}%${r.color ? ';background:' + r.color : ''}"></i>${r.mark != null ? `<b style="left:${Math.min(100, r.mark / M * 100).toFixed(1)}%"></b>` : ''}</span><span class="es-bar-val ${r.vcls || ''}">${r.text}</span></div>`).join('')}</div>`;
}
const ES_KIND_COLORS = { Agriculture: '#7fae5a', Extraction: '#a0805a', Industry: '#5b8cc8', Services: '#c9a45a', Military: '#8a8f98' };

Object.assign(UI, {
  openEconScreen() {
    if (typeof Workspace === 'undefined') { this.tab = 'economy'; this.renderTab(); return; }
    const vw = window.innerWidth, vh = window.innerHeight;
    const w = Math.min(1060, vw - 40), h = Math.min(700, vh - 90);
    Workspace.openWindow('econscreen', null, null, { x: Math.max(12, Math.round((vw - w) / 2) - 200), y: 70, w, h });
  },

  viewEconScreen(c, g) {
    const es = this.es || (this.es = { tab: 'overview' });
    const t = (k, label) => `<button class="${es.tab === k ? 'active' : ''}" data-act="estab" data-k="${k}">${label}</button>`;
    const right = es.tab === 'goods' ? this.esGoodsHtml(c, g) : es.tab === 'classes' ? this.esClassesHtml(c, g) : es.tab === 'industry' ? this.esIndustryHtml(c, g) : this.esOverviewHtml(c, g);
    return `<div class="gs">${this.esLeftHtml(c, g)}<div class="gs-right"><div class="gs-tabs">${t('overview', 'Overview')}${t('industry', 'Industries')}${t('goods', 'Goods')}${t('classes', 'Classes')}</div>${right}</div></div>`;
  },

  esLeftHtml(c, g) {
    const E = c.econ, debt = -c.treasury / (c.gdpNom || c.gdp), infl = typeof inflationYoY === 'function' ? inflationYoY(c) : 0;
    const H = c.hist || {};
    const kpi = (k, v, cls, arr, col, tip) => `<div class="es-kpi"${tip ? ` data-tip="${tip}"` : ''}><small>${k}</small><b class="${cls || ''}">${v}</b>${arr ? spark(arr.filter(x => x != null), col) : ''}</div>`;
    let h = `<div class="gs-left"><div class="gs-box gs-head"><div class="gs-title">${esc(econModelOf(c).name)}</div><div class="es-kpis">
      ${kpi('GDP', fmtMoney(c.gdp), '', H.rgdp, '#c9a45a')}${kpi('Growth', fmtSigned(typeof yearlyOf === 'function' ? yearlyOf(c.growthAvg * 100) : c.growthAvg * 1200) + '%/yr', c.growthAvg < 0 ? 'bad' : 'good', null, null, 'growth')}
      ${kpi('Inflation', pct(infl, 1), infl > 0.08 || infl < -0.01 ? 'bad' : '', H.infl, '#e2705f')}${kpi('Unemployment', pct(E.unemployment, 1), E.unemployment > 0.08 ? 'bad' : '', H.unemp, '#e3a64e')}
      ${kpi('Treasury', fmtMoney(c.treasury), c.treasury < 0 ? 'bad' : '', H.treasury, '#7fae5a', 'treasury')}${kpi('Trade', fmtMoney(E.tradeBalance) + '/mo', E.tradeBalance < 0 ? 'bad' : 'good', H.tradeBalance, '#5b8cc8')}
      </div><div class="small muted" style="margin-top:3px">$${(c.gdpPerCap * 1000).toFixed(0)} a person · debt ${debt > 0 ? pct(debt) + ' of GDP' : 'none'}${E.serviceShare != null ? ` · <span data-tip="services">${pct(E.serviceShare)} work in services</span>` : ''} · lines: up to the last 10 years</div></div>`;
    h += `<div class="gs-box es-budget small">${this.budgetHtml(c)}</div>`;
    h += `<div class="gs-box es-sliders"><div class="gs-sub">Taxes and spending</div>${this.policySlidersHtml(c, g)}<div id="budget-bill">${this.budgetBillHtml(c, g)}</div></div>`;
    h += `<div class="gs-box gs-pies">${this.donutHtml('es-rev', pieRevenue(g, c), { title: 'Revenue' })}${this.donutHtml('es-spend', pieSpending(g, c), { title: 'Spending' })}</div>`;
    return h + '</div>';
  },

  esOverviewHtml(c, g) {
    const H = c.hist || {}, n = (H.gdp || []).length;
    const pts = arr => (arr || []).map((v, i) => [g.month - (arr.length - 1 - i), v]);
    const chart = (title, series, opts) => `<div class="gs-box es-chart"><div class="gs-sub">${title}</div>${lineChart(series, Object.assign({ h: 130 }, opts))}</div>`;
    let h = '<div class="es-charts">';
    h += chart('Real output ($B a year)', [{ pts: pts(H.rgdp), color: '#c9a45a', label: 'Real GDP' }], { fmt: v => fmtMoney(v) });
    h += chart('Prices and jobs (% a year, % out of work)', [{ pts: pts(H.infl), color: '#e2705f', label: 'Inflation' }, { pts: pts(H.unemp), color: '#e3a64e', label: 'Unemployment' }, { pts: pts(H.rate), color: '#5b8cc8', label: 'Interest rate' }], { fmt: v => v.toFixed(1) + '%', zero: true });
    h += chart('The state\'s budget (a month)', [{ pts: pts(H.revenue), color: '#7fae5a', label: 'Revenue' }, { pts: pts(H.spend), color: '#e2705f', label: 'Spending and interest' }], { fmt: v => fmtMoney(v), zero: true });
    h += chart('Living standard and real wages', [{ pts: pts(H.sol), color: '#5b8cc8', label: 'Living standard' }, { pts: pts(H.rwage), color: '#7fae5a', label: 'Real wages (100 = keeping up)' }], { fmt: v => v.toFixed(0) });
    h += '</div>';
    const flow = typeof moneyFlowSVG === 'function' ? moneyFlowSVG(c) : '';
    if (flow) h += `<div class="gs-box" style="margin-top:8px"><div class="gs-sub">Where the state's money comes from and goes, this month</div>${flow}</div>`;
    h += `<div class="gs-box gs-pies es-pies3" style="margin-top:8px">${this.donutHtml('es-output', pieOutput(g, c), { title: 'Output by sector' })}${this.donutHtml('es-jobs', pieJobs(g, c), { title: 'Jobs' })}${this.donutHtml('es-cause', pieSpendingByCause(g, c), { title: 'Spending by cause' })}</div>`;
    return h + (n < 2 ? '<p class="small muted">The charts fill in as the months pass.</p>' : '');
  },

  esIndustryHtml(c, g) {
    const E = c.econ, ind = nationalIndustry(g, c), pros = buildingProspects(g, c), subs = E.subsidies || {};
    const groups = {};
    for (const t of BUILDING_KEYS) (groups[BUILDINGS[t].kind] = groups[BUILDINGS[t].kind] || []).push(t);
    let h = `<div class="small es-funds"><span>State fund <b>${fmtMoney(E.statePool / 1e6)}</b></span><span>${ownersAllowed(c) ? `Private capital <b>${fmtMoney(E.investPool / 1e6)}</b>` : 'Only the state builds'}</span><span>Under construction <b>${E.projects.length}</b>${(E.queue || []).length ? ` · queued <b>${E.queue.length}</b>` : ''}</span><span title="${esc('Buildings wear out. Owners mend what pays from their savings, the state its own works from its fund: mending is construction (steel, cement, timber, tools and laborers). A level left unmended wears through and closes.')}">Mending <b>${fmtMoney((E.repairY || 0) / 1e6)}</b>/yr${E.wornClosed ? ` · ${E.wornClosed} worn out` : ''}</span></div>`;
    const vaRows = BUILDING_KEYS.filter(t => ind[t].levels > 0).map(t => ({ t, v: Math.max(0, ind[t].va * ind[t].levels) })).sort((a, b) => b.v - a.v).slice(0, 12);
    if (vaRows.length) h += `<div class="gs-box" style="margin-bottom:8px"><div class="gs-sub">Value added a month, biggest industries</div>${esBars(vaRows.map(({ t, v }) => ({ label: BUILDINGS[t].name, value: v, color: ES_KIND_COLORS[BUILDINGS[t].kind], text: fmtMoney(v / 1e6) + ' · runs ' + pct(ind[t].active), vcls: ind[t].active < 0.7 ? 'warn' : '' })))}</div>`;
    for (const kind in groups) {
      h += `<div class="gs-group"><div class="gs-group-title">${esc(kind)}</div><div class="es-tiles">`;
      for (const t of groups[kind]) {
        const def = BUILDINGS[t], o = ind[t], p = pros.find(x => x.t === t) || {};
        const ins = typeof industryInputs === 'function' ? industryInputs(E, t, o) : def.in;
        let short = null;
        for (const k in ins) if (E.fulfill[k] != null && (!short || E.fulfill[k] < E.fulfill[short])) short = k;
        const outG = Object.keys(def.out)[0], run = o.levels ? o.active : 0;
        const ms = typeof methodSummary === 'function' ? methodSummary(g, c, t, o) : null;
        h += `<div class="es-tile${o.levels ? '' : ' empty'}" title="${esc(`${def.name}: makes ${GOODS[outG].name} from ${Object.keys(ins).map(x => GOODS[x].name).join(', ') || 'nothing bought'}${def.res ? ' · needs ' + RES_INFO[def.res].toLowerCase() : ''}${ms ? '\n' + ms.text : ''}${def.power ? `\nStations run to the load: our works draw ${E.powCap > 0 ? pct(Math.min(1, (E.D.power || 0) / E.powCap)) : 'none'} of what our stations and dams could send out${E.powWant > 0 ? ', and more works would fit motors if there were power to spare' : ''}. Power cannot be bought abroad.` : ''}`)}">
          <div class="es-tile-head"><span>${buildingIcon(t, 16)} ${esc(def.name)}</span><span class="es-lvl">${o.levels || '—'}${o.stateLevels ? ` <span class="st-pill">${o.stateLevels}st</span>` : ''}${subs[t] ? ' <span class="st-pill" title="Subsidized">sub</span>' : ''}</span></div>
          <div class="es-run"><i style="width:${Math.round(run * 100)}%" class="${run < 0.7 ? 'low' : ''}"></i></div>
          <div class="es-row"><span>Runs ${o.levels ? pct(run) : '—'}</span><span class="${o.va < 0 ? 'bad' : ''}" title="Value added per level, a month">VA/lvl ${o.levels ? fmtMoney(o.va / 1e6) : '—'}</span></div>
          <div class="es-row"><span>${short ? `<span class="${E.fulfill[short] < 0.85 ? 'bad' : 'muted'}" title="The input we are shortest of: share of demand met">${esc(GOODS[short].name)} ${pct(E.fulfill[short])}</span>` : '<span class="muted">no inputs</span>'}</span>
            <span class="${p.roi < 0.1 ? 'bad' : p.roi > 0.3 ? 'good' : ''}" title="Expected yearly return on a new level">${p.prov ? 'ROI ' + pct(p.roi) : ''}</span></div>
          ${o.levels && o.worn / o.levels > 0.005 ? `<div class="es-row"><span class="${o.worn / o.levels > 0.1 ? 'warn' : 'muted'}" title="${esc('The share of these works worn and not mended: it makes nothing, and its hands are laid off. Owners mend what earns enough to repay the mending; what does not wears through and closes, a level at a time.')}">Worn ${pct(o.worn / o.levels)}</span><span></span></div>` : ''}
          ${ms && (ms.machine > 0 || ms.busy) ? `<div class="es-row"><span title="Share of levels run by machine methods">Machines ${pct(ms.machine)}</span><span class="muted">${ms.busy ? ms.busy + ' retooling' : ''}</span></div>` : ''}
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
    const short = GOOD_KEYS.filter(gk => E.D[gk] > 0.5).sort((a, b) => E.fulfill[a] - E.fulfill[b]);
    let h = `<div class="es-two"><div class="gs-box"><div class="gs-sub">Price against the base (line = 100%)</div>${esBars(GOOD_KEYS.slice().sort((a, b) => E.prices[b] / GOODS[b].base - E.prices[a] / GOODS[a].base).map(gk => { const r = E.prices[gk] / GOODS[gk].base; return { label: GOODS[gk].name, value: r, mark: 1, cls: r > 1.4 ? 'hi' : r < 0.75 ? 'lo' : '', text: pct(r), vcls: r > 1.4 ? 'bad' : r < 0.75 ? 'good' : '' }; }), 2.5)}</div>
      <div class="gs-box"><div class="gs-sub">Share of demand met, shortest first</div>${esBars(short.map(gk => ({ label: GOODS[gk].name, value: E.fulfill[gk], mark: 1, cls: E.fulfill[gk] < 0.85 ? 'hi' : '', text: pct(E.fulfill[gk]), vcls: E.fulfill[gk] < 0.85 ? 'bad' : '' })), 1)}</div></div>`;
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
    const rows = POP_KEYS.filter(t => (E.popType[t] || 0) > 0);
    h = `<div class="es-two"><div class="gs-box"><div class="gs-sub">Living standard (tick = what the class expects)</div>${esBars(rows.map(t => { const sol = E.solType[t] || 0, exp = SOL_EXPECT[POP_TYPES[t].strata]; return { label: POP_TYPES[t].name, value: sol, mark: exp, cls: sol < exp - 5 ? 'hi' : sol > exp + 5 ? 'lo' : '', text: sol.toFixed(0) + ' / ' + exp, vcls: sol < exp - 5 ? 'bad' : sol > exp + 5 ? 'good' : '' }; }), 100)}</div>
      <div class="gs-box"><div class="gs-sub">Share of the people</div>${esBars(rows.map(t => ({ label: POP_TYPES[t].name, value: E.popType[t] / tot, text: pct(E.popType[t] / tot) })))}</div></div>` + h;
    return h;
  },
});
