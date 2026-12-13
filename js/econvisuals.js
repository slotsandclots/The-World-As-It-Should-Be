'use strict';
// Economy, Pops, and Province visual dashboards (ROADMAP: Visuals -> Screens -> Economy & Pops).
// Strictly read-only and DOM-free: reads existing simulation fields and produces clean SVG & HTML.

function businessCycleState(nation) {
  const econ = (nation && nation.econ) || {};
  const rawGrowth = (nation && nation.growthAvg) || 0;
  const growth = typeof yearlyOf === 'function' ? yearlyOf(rawGrowth * 100) : rawGrowth * 1200;
  const infl = typeof inflationYoY === 'function' ? inflationYoY(nation) * 100 : 0;
  const conf = econ.conf != null ? econ.conf * 100 : 100;
  const unemp = (econ.unemployment || 0) * 100;
  const bankCrisis = econ.bankCrisis || 0;
  const pl = econ.pl || 1;
  const rwage = econ.realWage != null ? econ.realWage * 100 : 100;

  let phase = { label: 'Steady', cls: 'info', desc: 'Prices and output are moving near equilibrium.' };
  if (bankCrisis > 0) phase = { label: 'Banking Crisis', cls: 'bad', desc: 'Credit is frozen while banks absorb losses.' };
  else if (infl >= 25) phase = { label: 'High Inflation', cls: 'bad', desc: 'Rapid price rises are eroding wages and savings.' };
  else if (growth <= -2 || unemp >= 14) phase = { label: 'Recession', cls: 'bad', desc: 'Output is contracting and unemployment is elevated.' };
  else if (infl <= -5) phase = { label: 'Deflation', cls: 'warn', desc: 'Falling prices raise real debt burdens and cool demand.' };
  else if (growth >= 4 && conf >= 102) phase = { label: 'Boom', cls: 'good', desc: 'High confidence and rapid capital expansion.' };
  else if (growth >= 1.2) phase = { label: 'Expansion', cls: 'good', desc: 'Steady growth with healthy employment.' };
  else if (growth < 0.2 || conf < 85) phase = { label: 'Slowdown', cls: 'warn', desc: 'Confidence has cooled and output is nearly flat.' };

  return { phase, growth, infl, conf, unemp, pl, rwage, bankCrisis };
}

function moneyFlowData(nation) {
  const b = typeof projectBudget === 'function' ? projectBudget(nation) : null;
  if (!b) return { left: [], right: [], total: 0 };
  const pol = (nation && nation.policy) || {};
  const admin = typeof ADMIN_COST !== 'undefined' ? ADMIN_COST : 3;
  const wAdmin = admin;
  const wSocial = (pol.welfare || 0) + (pol.health || 0) + (pol.publicWorks || 0);
  const wMil = (pol.military || 0) + (pol.police || 0);
  const wInvest = (pol.education || 0) + (pol.infrastructure || 0) + (pol.investment || 0);
  const wSum = Math.max(0.01, wAdmin + wSocial + wMil + wInvest);
  const spend = Math.max(0, b.spend || 0);
  const ui = Math.max(0, b.ui || 0);
  const sub = Math.max(0, b.subsidies || 0);
  const baseSpend = Math.max(0, spend - ui - sub);
  const uiContrib = Math.max(0, b.uiContrib || 0);
  const spPos = Math.max(0, b.stateProfit || 0);
  const spNeg = Math.max(0, -(b.stateProfit || 0));
  const net = b.net || 0;

  const left = [
    { label: 'Taxes', v: Math.max(0, b.taxes || 0), color: '#58b37c' },
    { label: 'Tariffs', v: Math.max(0, b.tariffs || 0), color: '#5aa0d6' },
    { label: 'UI payroll', v: uiContrib, color: '#78a8c8' },
    { label: 'State firms', v: spPos, color: '#d8b45c' },
    { label: 'Borrowing', v: Math.max(0, -net), color: '#d96c5b' },
  ].filter(x => x.v > 1e-6);

  const right = [
    { label: 'Welfare & health', v: baseSpend * (wSocial / wSum) + ui, color: '#6cb89c' },
    { label: 'Edu / infra / inv', v: baseSpend * (wInvest / wSum), color: '#5f94dc' },
    { label: 'Military & police', v: baseSpend * (wMil / wSum), color: '#c97856' },
    { label: 'Administration', v: baseSpend * (wAdmin / wSum), color: '#8f96a8' },
    { label: 'Subsidies', v: sub, color: '#d49a5a' },
    { label: 'State loss', v: spNeg, color: '#c45b68' },
    { label: 'Debt interest', v: Math.max(0, b.interest || 0), color: '#d9534f' },
    { label: 'Surplus', v: Math.max(0, net), color: '#78c96b' },
  ].filter(x => x.v > 1e-6);

  const sumL = left.reduce((acc, x) => acc + x.v, 0);
  const sumR = right.reduce((acc, x) => acc + x.v, 0);
  return { left, right, total: Math.max(sumL, sumR), sumL, sumR };
}

function moneyFlowSVG(nation) {
  const data = moneyFlowData(nation);
  if (!data.total || !data.left.length || !data.right.length) return '';
  const W = 380, H = 148, topY = 12, botY = 136, spanH = botY - topY;
  const xL = 104, xMid = 190, xR = 276, barW = 7;
  const fmt = v => typeof fmtMoney === 'function' ? fmtMoney(v) : ('$' + v.toFixed(2) + 'B');

  const stack = items => {
    const gap = 2.5;
    const avail = Math.max(20, spanH - gap * Math.max(0, items.length - 1));
    const total = items.reduce((a, x) => a + x.v, 0) || 1;
    let y = topY;
    return items.map(it => {
      const h = Math.max(3, (it.v / total) * avail);
      const out = { label: it.label, v: it.v, color: it.color, y, h, mid: y + h / 2 };
      y += h + gap;
      return out;
    });
  };
  const L = stack(data.left), R = stack(data.right);
  const spreadLabels = arr => {
    const minGap = 10;
    const ys = arr.map(it => it.mid);
    for (let i = 1; i < ys.length; i++) if (ys[i] < ys[i - 1] + minGap) ys[i] = ys[i - 1] + minGap;
    const maxY = H - 5;
    if (ys.length && ys[ys.length - 1] > maxY) {
      ys[ys.length - 1] = maxY;
      for (let i = ys.length - 2; i >= 0; i--) if (ys[i] > ys[i + 1] - minGap) ys[i] = ys[i + 1] - minGap;
    }
    return ys;
  };
  const lyL = spreadLabels(L), lyR = spreadLabels(R);
  const midH = Math.min(spanH, 92), midY = topY + (spanH - midH) / 2;

  let ribbons = '', bars = '', labels = '';
  // Left ribbons into central Treasury bar.
  let myL = midY;
  const totL = data.sumL || 1;
  L.forEach((it, idx) => {
    const mh = (it.v / totL) * midH;
    const x0 = xL + barW, x1 = xMid - 4;
    const c1 = x0 + (x1 - x0) * 0.5, c2 = x0 + (x1 - x0) * 0.5;
    const d = `M${x0} ${it.y.toFixed(1)} C${c1.toFixed(1)} ${it.y.toFixed(1)} ${c2.toFixed(1)} ${myL.toFixed(1)} ${x1} ${myL.toFixed(1)} ` +
      `L${x1} ${(myL + mh).toFixed(1)} C${c2.toFixed(1)} ${(myL + mh).toFixed(1)} ${c1.toFixed(1)} ${(it.y + it.h).toFixed(1)} ${x0} ${(it.y + it.h).toFixed(1)} Z`;
    ribbons += `<path d="${d}" fill="${it.color}" opacity=".34"><title>${esc(it.label)}: ${fmt(it.v)}/mo</title></path>`;
    bars += `<rect x="${xL}" y="${it.y.toFixed(1)}" width="${barW}" height="${it.h.toFixed(1)}" rx="1.5" fill="${it.color}"><title>${esc(it.label)}: ${fmt(it.v)}/mo</title></rect>`;
    labels += `<text x="${xL - 5}" y="${(lyL[idx] + 3).toFixed(1)}" text-anchor="end" class="mf-lbl">${esc(it.label)}</text>`;
    myL += mh;
  });

  // Right ribbons out of central Treasury bar.
  let myR = midY;
  const totR = data.sumR || 1;
  R.forEach((it, idx) => {
    const mh = (it.v / totR) * midH;
    const x0 = xMid + 4, x1 = xR;
    const c1 = x0 + (x1 - x0) * 0.5, c2 = x0 + (x1 - x0) * 0.5;
    const d = `M${x0} ${myR.toFixed(1)} C${c1.toFixed(1)} ${myR.toFixed(1)} ${c2.toFixed(1)} ${it.y.toFixed(1)} ${x1} ${it.y.toFixed(1)} ` +
      `L${x1} ${(it.y + it.h).toFixed(1)} C${c2.toFixed(1)} ${(it.y + it.h).toFixed(1)} ${c1.toFixed(1)} ${(myR + mh).toFixed(1)} ${x0} ${(myR + mh).toFixed(1)} Z`;
    ribbons += `<path d="${d}" fill="${it.color}" opacity=".34"><title>${esc(it.label)}: ${fmt(it.v)}/mo</title></path>`;
    bars += `<rect x="${xR}" y="${it.y.toFixed(1)}" width="${barW}" height="${it.h.toFixed(1)}" rx="1.5" fill="${it.color}"><title>${esc(it.label)}: ${fmt(it.v)}/mo</title></rect>`;
    labels += `<text x="${xR + barW + 5}" y="${(lyR[idx] + 3).toFixed(1)}" text-anchor="start" class="mf-lbl">${esc(it.label)}</text>`;
    myR += mh;
  });

  bars += `<rect x="${xMid - 4}" y="${midY.toFixed(1)}" width="8" height="${midH.toFixed(1)}" rx="2" fill="#d4af52" stroke="#5a4310" stroke-width="0.6"><title>Treasury flow: ${fmt(data.total)}/mo</title></rect>`;
  labels += `<text x="${xMid}" y="9" text-anchor="middle" class="mf-head">TREASURY · ${fmt(data.total)}/MO</text>`;

  return `<svg class="mflow-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Monthly state money flow diagram">${ribbons}${bars}${labels}</svg>`;
}

function economyPulseHtml(nation) {
  if (!nation) return '';
  const st = businessCycleState(nation);
  const H = nation.hist || {};
  const sp = (arr, col) => typeof spark === 'function' && arr && arr.length >= 2 ? spark(arr, col) : '<div class="small muted">—</div>';
  const flow = moneyFlowSVG(nation);
  return `<div class="card econ-pulse">
    <div class="ep-head"><h3>Business cycle & money flow</h3><span class="ep-badge ${st.phase.cls}">${esc(st.phase.label)}</span></div>
    <p class="small muted" style="margin:0 0 8px">${esc(st.phase.desc)}</p>
    <div class="ep-kpis">
      <div class="ep-kpi"><small>Price level</small><b>${st.pl.toFixed(2)}×</b></div>
      <div class="ep-kpi"><small>Inflation</small><b class="${Math.abs(st.infl) > 8 ? 'bad' : Math.abs(st.infl) > 4 ? 'warn' : ''}">${st.infl >= 0 ? '+' : ''}${st.infl.toFixed(1)}%</b></div>
      <div class="ep-kpi"><small>Confidence</small><b class="${st.conf >= 100 ? 'good' : st.conf < 85 ? 'bad' : 'warn'}">${Math.round(st.conf)}</b></div>
      <div class="ep-kpi"><small>Real wage</small><b class="${st.rwage >= 100 ? 'good' : st.rwage < 92 ? 'bad' : ''}">${Math.round(st.rwage)}</b></div>
    </div>
    <div class="ep-sparks">
      <div><div class="lbl">Price level</div>${sp(H.pl, '#e8b84a')}</div>
      <div><div class="lbl">Confidence</div>${sp(H.conf, '#5cc98a')}</div>
      <div><div class="lbl">Unemployment</div>${sp(H.unemp, '#e2705f')}</div>
    </div>
    ${flow ? `<div class="ep-flow"><div class="small muted" style="margin-bottom:2px">Monthly fiscal flow (hover any band for exact amounts)</div>${flow}</div>` : ''}
  </div>`;
}

function aggregatePeopleShares(game, nation, key) {
  if (!game || !nation || typeof provincesOf !== 'function') return [];
  const totals = new Map();
  let popSum = 0;
  for (const p of provincesOf(game, nation.id)) {
    const pop = p.pop || 0;
    if (pop <= 0 || !p[key]) continue;
    popSum += pop;
    for (const id in p[key]) {
      const share = p[key][id] || 0;
      if (share > 0) totals.set(+id, (totals.get(+id) || 0) + pop * share);
    }
  }
  if (popSum <= 0) return [];
  const palette = key === 'cult' ? game.cultures : game.faiths;
  return [...totals.entries()]
    .map(([id, v]) => {
      const def = palette && palette[id];
      const rgb = def && def.color ? `rgb(${def.color.join(',')})` : '#7d879b';
      return { id, name: def ? def.name : `#${id}`, share: v / popSum, color: rgb };
    })
    .sort((a, b) => b.share - a.share);
}

function popsVisualHtml(nation, game) {
  if (!nation || !nation.econ || typeof POP_KEYS === 'undefined') return '';
  const E = nation.econ;
  const rows = [];
  for (const t of POP_KEYS) {
    const n = (E.popType && E.popType[t]) || 0;
    if (n < 1) continue;
    const def = POP_TYPES[t];
    const exp = typeof classExpect === 'function' ? classExpect(nation, t) : SOL_EXPECT[def.strata];
    const sol = (E.solType && E.solType[t]) || 0;
    const fillCol = sol >= exp ? 'var(--good)' : sol < exp - 15 ? 'var(--bad)' : 'var(--warn)';
    const wPct = clamp(sol, 0, 100).toFixed(1);
    const expPct = clamp(exp, 0, 100).toFixed(1);
    const delta = sol - exp;
    rows.push(`<div class="sol-row" title="${esc(def.name)}: SoL ${sol.toFixed(1)} vs expected ${exp} (${delta >= 0 ? '+' : ''}${delta.toFixed(1)})">
      <span class="sol-name">${esc(def.name)}</span>
      <div class="sol-track"><div class="sol-fill" style="width:${wPct}%;background:${fillCol}"></div><span class="sol-exp" style="left:${expPct}%"></span></div>
      <span class="sol-val" style="color:${fillCol}">${sol.toFixed(0)}</span>
    </div>`);
  }

  // Demographic structure (Elderly vs Working/Youth, Urban vs Rural) + Culture & Faith mix bars.
  const elderly = clamp(nation.elderly != null ? nation.elderly : 0.06, 0.02, 0.45);
  let urbanSum = 0;
  if (game && typeof provincesOf === 'function' && typeof urbanPop === 'function') {
    for (const p of provincesOf(game, nation.id)) urbanSum += urbanPop(p);
  }
  const urbanShare = clamp(urbanSum / Math.max(1, nation.pop || 1), 0, 1);

  const stackBarHtml = (title, items) => {
    if (!items.length) return '';
    const segs = items.slice(0, 6).map(x => `<div style="width:${(x.share * 100).toFixed(2)}%;background:${x.color}" title="${esc(x.name)}: ${(x.share * 100).toFixed(1)}%"></div>`).join('');
    const leg = items.slice(0, 4).map(x => `<span><i class="sw-dot" style="background:${x.color}"></i>${esc(x.name)} ${(x.share * 100).toFixed(0)}%</span>`).join('');
    return `<div class="mix-block"><div class="small muted">${title}</div><div class="mix-bar">${segs}</div><div class="mix-leg">${leg}</div></div>`;
  };
  const cultBar = stackBarHtml('Cultures', aggregatePeopleShares(game, nation, 'cult'));
  const faithBar = stackBarHtml('Faiths', aggregatePeopleShares(game, nation, 'rel'));

  return `<div class="card pops-vis">
    <h3>Living standard vs. expectation</h3>
    <p class="small muted" style="margin:0 0 8px">Vertical notch marks each class's expected living standard; bars falling short breed grievance and radicalism.</p>
    <div class="sol-chart">${rows.join('')}</div>
    <h4 style="margin:12px 0 6px">Demographics & society</h4>
    <div class="demo-pair">
      <div class="mix-block">
        <div class="small muted">Age structure</div>
        <div class="mix-bar">
          <div style="width:${((1 - elderly) * 100).toFixed(1)}%;background:#5d9ad4" title="Working age & youth: ${((1 - elderly) * 100).toFixed(1)}%"></div>
          <div style="width:${(elderly * 100).toFixed(1)}%;background:#c9a45a" title="Elderly: ${(elderly * 100).toFixed(1)}%"></div>
        </div>
        <div class="mix-leg"><span><i class="sw-dot" style="background:#5d9ad4"></i>Working/Youth ${((1 - elderly) * 100).toFixed(0)}%</span><span><i class="sw-dot" style="background:#c9a45a"></i>Elderly ${(elderly * 100).toFixed(0)}%</span></div>
      </div>
      <div class="mix-block">
        <div class="small muted">Urbanization</div>
        <div class="mix-bar">
          <div style="width:${(urbanShare * 100).toFixed(1)}%;background:#d89048" title="Urban: ${(urbanShare * 100).toFixed(1)}%"></div>
          <div style="width:${((1 - urbanShare) * 100).toFixed(1)}%;background:#5c8e58" title="Rural: ${((1 - urbanShare) * 100).toFixed(1)}%"></div>
        </div>
        <div class="mix-leg"><span><i class="sw-dot" style="background:#d89048"></i>Urban ${(urbanShare * 100).toFixed(0)}%</span><span><i class="sw-dot" style="background:#5c8e58"></i>Rural ${((1 - urbanShare) * 100).toFixed(0)}%</span></div>
      </div>
    </div>
    ${cultBar}${faithBar}
  </div>`;
}

function provinceEconHtml(prov) {
  if (!prov || !prov.pops || typeof POP_KEYS === 'undefined') return '';
  const totalPop = Math.max(1, prov.pop || 1);
  const classCols = {
    peasants: '#6c9c5c', laborers: '#8c7a5b', workers: '#d88842', soldiers: '#a84e48',
    clerks: '#5d98cc', officials: '#7b78c4', clergy: '#a878c4', capitalists: '#e0b848', landowners: '#b89448',
  };
  const segs = POP_KEYS
    .filter(t => (prov.pops[t] || 0) > 0)
    .map(t => {
      const sh = (prov.pops[t] / totalPop) * 100;
      return `<div style="width:${sh.toFixed(2)}%;background:${classCols[t] || '#777'}" title="${esc(POP_TYPES[t].name)}: ${sh.toFixed(1)}% (SoL ${Math.round((prov.sol && prov.sol[t]) || 0)})"></div>`;
    }).join('');
  const topB = (prov.buildings || [])
    .slice()
    .sort((a, b) => (b.level || 0) - (a.level || 0))
    .slice(0, 4)
    .map(b => {
      const def = typeof BUILDINGS !== 'undefined' && BUILDINGS[b.t];
      const act = Math.round(clamp(b.active != null ? b.active : 1, 0, 1) * 100);
      const va = b.va != null && typeof fmtMoney === 'function' ? fmtMoney(b.va / 1e6) : '';
      return `<div class="pe-bldg" title="${esc(def ? def.name : b.t)} · Level ${b.level} · ${act}% active${va ? ' · VA ' + va + '/mo' : ''}">
        <div class="pe-b-top"><span>${esc(def ? def.name : b.t)}</span><b>Lv ${b.level}</b></div>
        <div class="pe-b-bar"><i style="width:${act}%;background:${act < 65 ? 'var(--bad)' : act < 90 ? 'var(--warn)' : 'var(--good)'}"></i></div>
      </div>`;
    }).join('');
  return `<div class="prov-econ">
    <div class="mix-bar" style="height:7px;margin:6px 0 4px">${segs}</div>
    ${topB ? `<div class="pe-grid">${topB}</div>` : ''}
  </div>`;
}
