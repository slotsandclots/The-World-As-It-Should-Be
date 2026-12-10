// Donut charts (Visuals and presentation, Order item 13b), drawn by hand in SVG. The data comes
// from pies.js. A legend names every slice with its number; hovering a slice or a legend row shows
// the exact figure; clicking either shows what is behind it. Colours from the Okabe–Ito set, which
// stays distinct for the common kinds of colour blindness, and every slice is also named in the
// legend, so no reading depends on colour alone.
const PIE_COLORS = ['#E69F00', '#56B4E9', '#009E73', '#F0E442', '#0072B2', '#D55E00', '#CC79A7'];
const PIE_OTHER = '#8a8f98';
const PIE_MAX = 7;

function pieFmt(unit, v) {
  if (unit === 'share') return pct(v);
  if (unit === 'money') return fmtMoney(v) + '/yr';
  if (unit === 'debt') return fmtMoney(v);
  if (unit === 'output' || unit === 'trade') return fmtFlow(v) + '/mo';
  if (unit === 'people') return fmtPop(v);
  return String(Math.round(v));
}

// Keep the biggest slices; fold the rest into "Others", which lists what it holds.
function pieSlices(data) {
  const s = data.slices;
  if (s.length <= PIE_MAX + 1) return s.map((x, i) => Object.assign({ color: x.color || PIE_COLORS[i % PIE_COLORS.length] }, x));
  const top = s.slice(0, PIE_MAX).map((x, i) => Object.assign({ color: x.color || PIE_COLORS[i] }, x)), rest = s.slice(PIE_MAX);
  top.push({ key: 'others', label: `Others (${rest.length})`, value: rest.reduce((a, x) => a + x.value, 0), color: PIE_OTHER, detail: rest.slice(0, 8).map(x => `${x.label} ${pieFmt(data.unit, x.value)}`).join(', ') + (rest.length > 8 ? '…' : '') });
  return top;
}

function pieArc(cx, cy, r0, r1, a0, a1) {
  const p = (r, a) => `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
  const big = a1 - a0 > Math.PI ? 1 : 0;
  return `M ${p(r1, a0)} A ${r1} ${r1} 0 ${big} 1 ${p(r1, a1)} L ${p(r0, a1)} A ${r0} ${r0} 0 ${big} 0 ${p(r0, a0)} Z`;
}

Object.assign(UI, {
  // id: a name for this chart (for the selected slice); opts.half: a half circle (parliament).
  donutHtml(id, data, opts) {
    if (!data || !data.slices.length || !(data.total > 0)) return '';
    opts = opts || {};
    const S = pieSlices(data), sum = S.reduce((a, x) => a + x.value, 0) || 1;
    const sel = this.pieSel && this.pieSel[id];
    const half = !!opts.half, W = 120, H = half ? 66 : 120, cx = 60, cy = half ? 62 : 60, r1 = 54, r0 = half ? 30 : 33;
    let a = half ? Math.PI : -Math.PI / 2;
    const span = half ? Math.PI : 2 * Math.PI;
    const paths = S.map((x, i) => {
      const a1 = a + span * x.value / sum, on = sel === x.key;
      const mid = (a + a1) / 2, dx = on ? 3 * Math.cos(mid) : 0, dy = on ? 3 * Math.sin(mid) : 0;
      // A full circle needs two arcs.
      const d = S.length === 1 && !half ? pieArc(cx, cy, r0, r1, a, a + Math.PI) + ' ' + pieArc(cx, cy, r0, r1, a + Math.PI, a1 - 1e-4) : pieArc(cx, cy, r0, r1, a, Math.max(a + 1e-4, a1 - (S.length > 1 ? 0.004 : 0)));
      a = a1;
      return `<path class="pie-slice${on ? ' on' : ''}" d="${d}" fill="${x.color}" transform="translate(${dx.toFixed(2)} ${dy.toFixed(2)})" data-act="pieslice" data-chart="${id}" data-k="${esc(x.key)}"><title>${esc(x.label)}: ${pieFmt(data.unit, x.value)} (${pct(x.value / sum)})</title></path>`;
    }).join('');
    const centre = half ? `<text x="${cx}" y="${cy - 6}" text-anchor="middle" class="pie-total">${pieFmt(data.unit, data.total)}</text>` : `<text x="${cx}" y="${cy + 4}" text-anchor="middle" class="pie-total">${data.unit === 'share' ? '' : pieFmt(data.unit, data.total)}</text>`;
    const legend = S.map(x => `<div class="pie-row${sel === x.key ? ' on' : ''}" data-act="pieslice" data-chart="${id}" data-k="${esc(x.key)}" title="${esc(x.detail || '')}"><span class="pie-sw" style="background:${x.color}"></span><span class="pie-lbl">${esc(x.label)}</span><span class="pie-val">${pieFmt(data.unit, x.value)}</span><span class="pie-pct muted">${data.unit === 'share' ? '' : pct(x.value / sum)}</span></div>`).join('');
    const pick = sel && S.find(x => x.key === sel);
    const detail = pick ? `<div class="small pie-detail"><b>${esc(pick.label)}:</b> ${data.unit === 'share' ? pct(pick.value / sum) : `${pieFmt(data.unit, pick.value)} (${pct(pick.value / sum)})`}. ${esc(pick.detail || '')}</div>` : '<div class="small muted pie-detail">Click a slice for what is behind it.</div>';
    return `<div class="pie" data-pie="${id}"><div class="pie-head small"><b>${esc(opts.title || data.title)}</b></div><div class="pie-body"><svg class="pie-svg${half ? ' half' : ''}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.title || data.title)}">${paths}${centre}</svg><div class="pie-legend">${legend}</div></div>${detail}</div>`;
  },

  // A card of charts from pies.js: [[id, kind, opts], ...].
  piesCard(c, g, title, list) {
    const charts = list.map(([id, kind, opts]) => this.donutHtml(id, PIES[kind](g, c), opts)).filter(Boolean);
    if (!charts.length) return '';
    return `<div class="card"><h3>${esc(title)}</h3><div class="pie-grid">${charts.join('')}</div></div>`;
  },

  pickPieSlice(chart, key) {
    this.pieSel = this.pieSel || {};
    this.pieSel[chart] = this.pieSel[chart] === key ? null : key;
    this.renderTab();
    if (typeof Workspace !== 'undefined' && Workspace.renderWindows) Workspace.renderWindows();
  },
});
