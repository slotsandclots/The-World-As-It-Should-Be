'use strict';
// DOM user interface: top bar, side panel tabs, modals, toasts, map tooltip.

const $ = (s, r) => (r || document).querySelector(s);
// esc, fmtMoney, fmtFlow, fmtPop, fmtSigned and pct are in format.js (shared with the simulation).
// Goods in a flow as shares of it, largest first, leaving out the slivers.
function goodsShares(goods, n) {
  const tot = Object.values(goods).reduce((s, v) => s + v, 0) || 1;
  return Object.entries(goods).map(([k, v]) => [k, v / tot]).filter(x => x[1] >= 0.03).sort((a, b) => b[1] - a[1]).slice(0, n || 4).map(([k, s]) => `${esc(GOODS[GOOD_KEYS[k]].name)} ${pct(s)}`).join(', ');
}
function statColor(v, invert) { const x = invert ? 100 - v : v; return `hsl(${clamp(x, 0, 100) * 1.2}, 62%, 50%)`; }

function bar(label, v, opts) {
  opts = opts || {};
  return `<div class="stat" ${opts.why ? `data-tip="${opts.why}"` : `title="${esc(opts.tip || '')}"`}><div class="stat-top"><span>${label}</span><span>${opts.text !== undefined ? opts.text : Math.round(v)}</span></div>` +
    `<div class="bar"><i style="width:${clamp(v, 0, 100)}%;background:${opts.color || statColor(v, opts.invert)}"></i></div></div>`;
}

function spark(values, color) {
  if (!values || values.length < 2) return '<div class="spark-empty">Month 1</div>';
  const vs = values.slice(-120);
  const min = Math.min(...vs), max = Math.max(...vs);
  const span = max - min || 1;
  const pts = vs.map((v, i) => `${(i / (vs.length - 1) * 100).toFixed(2)},${(34 - (v - min) / span * 30).toFixed(2)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 100 36" preserveAspectRatio="none"><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>`;
}

// Line chart over game months. series: [{ pts: [[month, value], ...], color, label }]
function niceStep(span, n) {
  const raw = span / n, mag = 10 ** Math.floor(Math.log10(raw || 1)), r = raw / mag;
  return (r < 1.5 ? 1 : r < 3 ? 2 : r < 7 ? 5 : 10) * mag;
}
function lineChart(series, opts) {
  opts = opts || {};
  const W = 400, H = opts.h || 150, L = opts.mini ? 6 : 40, R = opts.mini ? 6 : 14, T = 10, B = opts.mini ? 6 : 18;
  const all = [];
  for (const s of series) for (const p of s.pts) if (p[1] != null && isFinite(p[1])) all.push(p);
  if (all.length < 2) return `<svg class="chart" viewBox="0 0 ${W} ${H}"><text x="${W / 2}" y="${H / 2}" text-anchor="middle">Not enough history yet: play on.</text></svg>`;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [m, v] of all) { x0 = Math.min(x0, m); x1 = Math.max(x1, m); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
  if (opts.zero) { y0 = Math.min(0, y0); y1 = Math.max(0, y1); }
  if (opts.min != null) y0 = Math.min(y0, opts.min);
  if (opts.max != null) y1 = Math.max(y1, opts.max);
  if (y1 - y0 < 1e-9) { y1 += 1; y0 -= 1; }
  const step = niceStep(y1 - y0, 4);
  y0 = Math.floor(y0 / step) * step; y1 = Math.ceil(y1 / step) * step;
  if (x1 === x0) x1 = x0 + 1;
  const X = m => L + (m - x0) / (x1 - x0) * (W - L - R), Y = v => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  const fmt = opts.fmt || (v => Math.abs(v) >= 1000 ? (v / 1000).toFixed(1) + 'k' : +v.toFixed(2) + '');
  let g = '';
  for (let v = y0; v <= y1 + step * 0.01; v += step) g += `<line x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="#ffffff${Math.abs(v) < step * 0.01 && y0 < 0 ? '30' : '12'}"/>` + (opts.mini ? '' : `<text x="${L - 5}" y="${(Y(v) + 3).toFixed(1)}" text-anchor="end">${fmt(v)}</text>`);
  const years = (x1 - x0) / 12, ys = years > 60 ? 20 : years > 25 ? 10 : years > 10 ? 5 : years > 4 ? 2 : 1;
  const sy = App.game.startYear;
  for (let yr = Math.ceil((sy * 12 + x0) / 12 / ys) * ys; yr * 12 - sy * 12 <= x1; yr += ys) { const x = X(yr * 12 - sy * 12); g += `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${T}" y2="${H - B}" stroke="#ffffff0a"/>` + (opts.mini ? '' : `<text x="${x.toFixed(1)}" y="${H - 5}" text-anchor="${x > W - 24 ? 'end' : x < L + 14 ? 'start' : 'middle'}">${yr}</text>`); }
  const id = 'ch' + Math.floor(Math.random() * 1e9);
  series.forEach((s, si) => {
    const pts = s.pts.filter(p => p[1] != null && isFinite(p[1]));
    if (pts.length < 2) return;
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join('');
    if (si === 0 && series.length === 1) {
      g += `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s.color}" stop-opacity=".35"/><stop offset="1" stop-color="${s.color}" stop-opacity="0"/></linearGradient></defs>`;
      g += `<path d="${d}L${X(pts[pts.length - 1][0]).toFixed(1)} ${Y(Math.max(y0, Math.min(y1, 0 > y0 ? 0 : y0))).toFixed(1)}L${X(pts[0][0]).toFixed(1)} ${Y(0 > y0 ? 0 : y0).toFixed(1)}z" fill="url(#${id})"/>`;
    }
    g += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.width || 1.8}" stroke-linejoin="round" ${s.dash ? 'stroke-dasharray="4 3"' : ''}/>`;
    const last = pts[pts.length - 1];
    g += `<circle cx="${X(last[0]).toFixed(1)}" cy="${Y(last[1]).toFixed(1)}" r="2.6" fill="${s.color}"><title>${esc(s.label || '')}: ${fmt(last[1])}</title></circle>`;
  });
  let out = `<svg class="chart" viewBox="0 0 ${W} ${H}">${g}</svg>`;
  if (series.length > 1 || opts.legend) out += `<div class="chart-legend">${series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.label)}</span>`).join('')}</div>`;
  return out;
}

function govBadge(id) { return `<span class="badge" style="background:${GOVS[id].color}">${GOVS[id].short}</span>`; }
function swatch(c) { return `<span class="flagw" title="${esc(c.name)}">${flagSVG(c, 21, 14)}</span>`; }

function ideologyText(ideo) {
  const e = ideo.econ, a = ideo.auth;
  const et = e < -0.5 ? 'strongly left-wing' : e < -0.15 ? 'left-leaning' : e < 0.15 ? 'economically centrist' : e < 0.5 ? 'right-leaning' : 'strongly right-wing';
  const at = a < -0.5 ? 'strongly libertarian' : a < -0.15 ? 'liberal' : a < 0.15 ? 'moderate on authority' : a < 0.5 ? 'authoritarian-leaning' : 'strongly authoritarian';
  return `${et}, ${at}`;
}

function compassSVG(c, size) {
  size = size || 220;
  const m = 15, s = size - m * 2;
  const X = e => m + (e + 1) / 2 * s, Y = a => m + (1 - (a + 1) / 2) * s;
  const g = GOVS[c.gov];
  let out = `<svg class="compass" viewBox="0 0 ${size} ${size}">` +
    `<rect x="${m}" y="${m}" width="${s / 2}" height="${s / 2}" fill="#743a3a"/>` +
    `<rect x="${m + s / 2}" y="${m}" width="${s / 2}" height="${s / 2}" fill="#354e73"/>` +
    `<rect x="${m}" y="${m + s / 2}" width="${s / 2}" height="${s / 2}" fill="#366242"/>` +
    `<rect x="${m + s / 2}" y="${m + s / 2}" width="${s / 2}" height="${s / 2}" fill="#6e6334"/>` +
    `<rect x="${m}" y="${m}" width="${s}" height="${s}" fill="none" stroke="rgba(42,32,22,0.35)" stroke-width="1"/>` +
    `<line x1="${m}" y1="${m + s / 2}" x2="${m + s}" y2="${m + s / 2}" stroke="rgba(255,250,240,0.45)"/>` +
    `<line x1="${m + s / 2}" y1="${m}" x2="${m + s / 2}" y2="${m + s}" stroke="rgba(255,250,240,0.45)"/>` +
    `<text class="compass-axis" x="${size / 2}" y="11" font-size="9" text-anchor="middle">Authoritarian</text>` +
    `<text class="compass-axis" x="${size / 2}" y="${size - 3}" font-size="9" text-anchor="middle">Libertarian</text>` +
    `<text class="compass-in" x="${m + 5}" y="${size / 2 - 4}" font-size="8.5" text-anchor="start">Left</text>` +
    `<text class="compass-in" x="${m + s - 5}" y="${size / 2 - 4}" font-size="8.5" text-anchor="end">Right</text>`;
  if (g.party === 'multi') {
    for (const p of c.parties) out += `<circle cx="${X(p.econ)}" cy="${Y(p.auth)}" r="4.5" fill="${p.color}" stroke="#000" stroke-width="0.8"><title>${esc(p.name)}</title></circle>`;
  }
  out += `<rect x="${X(g.econ) - 6}" y="${Y(g.auth) - 6}" width="12" height="12" fill="${g.color}" stroke="#fff" stroke-width="1.5"><title>${g.name} (the regime)</title></rect>`;
  out += `<circle cx="${X(c.ideo.econ)}" cy="${Y(c.ideo.auth)}" r="7" fill="#fff" stroke="#000" stroke-width="1.5"><title>The public</title></circle>`;
  out += `<circle cx="${X(c.ideo.econ)}" cy="${Y(c.ideo.auth)}" r="2.5" fill="#000"/>`;
  return out + '</svg>';
}

const FX_LABELS = {
  approval: 'Approval', stability: 'Stability', unrest: 'Unrest', freedom: 'Freedom', corruption: 'Corruption',
  legitimacy: 'Legitimacy', military: 'Military', workers: 'Workers', business: 'Business',
  clergy: 'Clergy', intelligentsia: 'Intelligentsia',
};
function describeEffects(fx) {
  return Object.entries(fx || {}).map(([k, v]) => {
    let txt, good;
    if (k === 'money') { txt = `${v > 0 ? '+' : '−'}${Math.abs(v * 100).toFixed(1)}% of GDP`; good = v > 0; }
    else if (k === 'econ') { txt = v < 0 ? 'Public shifts left' : 'Public shifts right'; good = null; }
    else if (k === 'auth') { txt = v > 0 ? 'Public grows authoritarian' : 'Public grows liberal'; good = null; }
    else { txt = `${v > 0 ? '+' : '−'}${Math.abs(v)} ${FX_LABELS[k] || k}`; good = (k === 'unrest' || k === 'corruption') ? v < 0 : v > 0; }
    return `<span class="fx ${good === null ? '' : good ? 'good' : 'bad'}">${txt}</span>`;
  }).join('');
}

const TAB_ICONS = { overview: 'nation' };

// ------------------------------------------------------------------ breakdown tooltips

const TIP_INFO = {
  approval: 'How the public feels about the government. In democracies it decides elections and most of stability.',
  legitimacy: 'The accepted right to rule — shaped by your form of government, laws, regime performance, and whether conquered land has been integrated.',
  stability: `Below ${typeof CRISIS_LEVEL !== 'undefined' ? CRISIS_LEVEL : 30}, coups and revolutions become possible.`,
  unrest: 'Protests and agitation. Above 55, it can spark revolution on its own.',
  revanchism: 'The grievance of defeat. It strengthens the nationalist movement and fascist ideas at home, and makes AI governments rearm, seek revisionist allies and plan a war of revenge.',
  support: 'Who backs the government: the public (most in democracies), the power base (most in autocracies) and the interest groups weighted by clout. With legitimacy and unrest, it makes up stability.',
};

function tipRow(label, v, d, unit) {
  const cls = v > 0.005 ? 'good' : v < -0.005 ? 'bad' : 'muted';
  return `<div class="tt-row"><span>${esc(label)}</span><span class="${cls}">${fmtSigned(v, d === undefined ? 1 : d)}${unit || ''}</span></div>`;
}
function tipParts(parts, invert) {
  return parts.filter(x => Math.abs(x[1]) >= 0.05).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .map(([l, v]) => { const r = tipRow(l, v); return invert ? r.replace(/class="(good|bad)"/, (m, k) => `class="${k === 'good' ? 'bad' : 'good'}"`) : r; }).join('');
}

function tipHtml(key) {
  const g = App.game, c = UI.player();
  if (!g || !c) return '';
  const title = (t, v) => `<div class="tt-title"><span>${t}</span><span>${v}</span></div>`;
  switch (key) {
    case 'approval': case 'legitimacy': case 'stability': case 'unrest': case 'support': {
      const name = key[0].toUpperCase() + key.slice(1);
      const W = c._why && c._why[key];
      let h = title(name, Math.round(c[key]));
      if (!W) return h + '<div class="tt-note">Advance a month to see what drives this.</div>';
      const t = clamp(W.target, 0, 100);
      h += tipParts(W.parts, key === 'unrest');
      if (W.rate >= 1) h += `<div class="tt-row tt-sum"><span>Support</span><span>${Math.round(t)}</span></div>`; else h += `<div class="tt-row tt-sum"><span>Heading toward</span><span>${Math.round(t)} ${t > c[key] + 0.5 ? '▲' : t < c[key] - 0.5 ? '▼' : '●'}</span></div>`;
      h += `<div class="tt-note">${TIP_INFO[key]}${W.rate < 1 ? ` Moves ${Math.round(W.rate * 100)}% of the way to its target each month.` : ''}</div>`;
      return h;
    }
    case 'revanchism': {
      const W = c._why && c._why.revanchism;
      let h = title('Revanchism', Math.round((c.revanchism || 0) * 100));
      if (!W) return h + '<div class="tt-note">No wound of defeat.</div>';
      const t = clamp(W.target, 0, 100), cur = (c.revanchism || 0) * 100;
      h += tipParts(W.parts, true);
      h += `<div class="tt-row tt-sum"><span>Heading toward</span><span>${Math.round(t)} ${t > cur + 0.5 ? '▲' : t < cur - 0.5 ? '▼' : '●'}</span></div>`;
      return h + `<div class="tt-note">${TIP_INFO.revanchism} It rises quickly after a defeat and fades slowly, over a generation.</div>`;
    }
    case 'mandate': {
      const m = mandateOf(g, c);
      return title('Mandate', mandateWord(m)) + tipParts(mandateParts(g, c)) +
        `<div class="tt-row tt-sum"><span>Mandate</span><span class="${m >= 0.1 ? 'good' : m <= -0.1 ? 'bad' : ''}">${m >= 0 ? '+' : '−'}${Math.abs(m).toFixed(2)}</span></div><div class="tt-note">From −1 to +1. A strong mandate makes forcing a bill and breaking a promise cheaper, and shortens the wait before an action can be taken again; a weak one does the opposite.</div>`;
    }
    case 'treasury': {
      const B = c.budget;
      if (!B) return title('Treasury', fmtMoney(c.treasury));
      const money = (l, v) => { const cls = v > 0 ? 'good' : v < 0 ? 'bad' : 'muted'; return `<div class="tt-row"><span>${esc(l)}</span><span class="${cls}">${v >= 0 ? '+' : '−'}${fmtMoney(Math.abs(v)).replace('−', '')}</span></div>`; };
      let h = title('Treasury', fmtMoney(c.treasury)) + '<div class="small muted">Per month</div>';
      if (B.incomeTax != null && (B.landTaxRev || B.exciseRev)) {
        h += money(`Income tax (${pct(c.policy.tax)}${c.policy.taxProgression ? `, ${pct(c.policy.taxProgression)} progressive` : ''})`, B.incomeTax);
        if (B.landTaxRev) h += money(`Land and property tax (${pct(c.policy.landTax)})`, B.landTaxRev);
        if (B.exciseRev) h += money(`Excise on goods (${pct(c.policy.excise)})`, B.exciseRev);
      } else h += money(`Taxes (${pct(c.policy.tax)})`, B.taxes);
      if (Math.abs(B.tariffs) > 1e-4) h += money('Tariffs', B.tariffs);
      if (Math.abs(B.stateProfit) > 1e-4) h += money('State enterprises', B.stateProfit);
      const gN = c.gdpNom || c.gdp;
      h += money(`Running the state (${ADMIN_COST}% of GDP)`, -monthlyOf(gN * ADMIN_COST / 100));
      const NAMES = { military: 'Military', welfare: 'Welfare and pensions', health: 'Healthcare', education: 'Education', police: 'Police', infrastructure: 'Infrastructure', publicWorks: 'Public works', investment: 'State investment' };
      for (const k of SPEND_KEYS) if (c.policy[k] > 0) h += money(`${NAMES[k]} (${c.policy[k]}% of GDP)`, -monthlyOf(gN * c.policy[k] / 100));
      if (B.subsidies > 1e-4) h += money('Industrial subsidies', -B.subsidies);
      if (B.interest > 0) h += money(`Interest to bondholders (${((c.debt ? c.debt.yield : c.econ.rate || 0) * 100).toFixed(1)}%)`, -B.interest);
      if (B.payFrac < 0.999) h += `<div class="tt-note bad">Lenders won't fund the deficit: only ${pct(B.payFrac)} of spending is being paid.</div>`;
      if (c.econ.printed > 0) h += money('Printed money covering the deficit', c.econ.printed / (c.econ.moneyStep || 1));
      h += `<div class="tt-row tt-sum"><span>Balance</span><span class="${B.net >= 0 ? 'good' : 'bad'}">${B.net >= 0 ? '+' : '−'}${fmtMoney(Math.abs(B.net)).replace('−', '')}</span></div>`;
      const debt = Math.max(0, -c.treasury) / Math.max(1e-6, c.gdpNom || c.gdp);
      if (debt > 0) h += `<div class="tt-note">Debt is ${pct(debt)} of GDP, held by ${debtHolders(g, c).slice(0, 3).map(r => r[0].toLowerCase()).join(', ')}. Lenders demand more as it grows; above 150% the state defaults.</div>`;
      return h;
    }
    case 'alert:coup': case 'alert:revolution': case 'alert:politics': case 'alert:economy': case 'alert:society': case 'alert:war': case 'alert:decisions':
      return alertTipHtml(g, c, key.slice(6));
    case 'inflation': {
      const E = c.econ, inf = inflationYoY(c);
      let h = title('Inflation', fmtSigned(inf * 100) + '%/yr') + tipParts(inflationParts(c));
      h += `<div class="tt-row tt-sum"><span>Expected next year</span><span>${fmtSigned(moneyAnnual(E, E.piE) * 100)}%</span></div>`;
      h += `<div class="tt-row"><span>Real wages (100 = keeping up)</span><span class="${(E.realWage || 1) < 0.98 ? 'bad' : (E.realWage || 1) > 1.02 ? 'good' : ''}">${Math.round((E.realWage || 1) * 100)}</span></div>`;
      return h + `<div class="tt-note">${MONETARY_INFO[c.laws.monetary] || ''} Prices follow money growth beyond real growth, slowly, because people expect what they have seen. Wages lag prices, so inflation squeezes workers and fixed incomes and erodes savings and debts alike.</div>`;
    }
    case 'confidence': {
      const E = c.econ;
      return title('Business confidence', Math.round((E.conf || 1) * 100)) + tipParts(confidenceParts(c)) +
        `<div class="tt-note">Confidence decides how much businesses borrow and build. Growth breeds optimism and more borrowing; defaults and banking crises breed fear. It moves a tenth of the way toward its target each month.</div>`;
    }
    case 'infamy':
      return title('Infamy', Math.round(c.infamy || 0)) + `<div class="tt-note">Wars of aggression, conquest and harsh peace terms raise infamy. Above ${INFAMY.coalitionAt}, other nations may form a coalition against you. It fades by about 0.6% a month in peacetime.</div>`;
    case 'war': {
      let h = title('At war', '');
      for (const w of warsOf(g, c.id)) { const sc = warScore(g, w, c.id); h += `<div class="tt-row"><span>${esc(w.name)}</span><span class="${sc >= 0 ? 'good' : 'bad'}">${fmtSigned(sc, 0)}</span></div>`; }
      return h + '<div class="tt-note">War score: positive means we are winning. See the Military tab.</div>';
    }
    case 'emergency': return title('State of emergency', '') + (typeof emergencyLine === 'function' && c.emergencyOp ? `<div class="tt-row"><span>${esc(emergencyLine(App.game, c))}</span></div>` : '') + '<div class="tt-note">Freedom is suspended and police and soldiers are on the streets, paid every month: unrest is easier to contain, but legitimacy suffers every month it lasts, and the soldiers are missing from the army.</div>';
    case 'date': {
      const gv = GOVS[c.gov];
      let h = title(gameDate(g), '');
      h += `<div class="tt-row"><span>In power for</span><span>${Math.floor((g.playerMonths || 0) / 12)}y ${(g.playerMonths || 0) % 12}m</span></div>`;
      if (gv.elections === 'free') h += `<div class="tt-row"><span>Next election</span><span>${Math.max(0, c.nextElection - g.month)} months</span></div>`;
      return h + '<div class="tt-note">Space pauses · 1–5 set the speed · N advances a month. The game autosaves every January.</div>';
    }
    case 'services': {
      if (typeof servicesSummary !== 'function') return '';
      const S = servicesSummary(g, c);
      let h = title('Services', pct(S.share) + ' of those at work');
      for (const r of S.rows) h += `<div class="tt-row"><span>${esc(r.building)}</span><span>${fmtPop(r.hands)} at work · ${r.met < 0.95 ? `<span class="bad">${pct(r.met)} served</span>` : r.sold < 0.9 ? `<span class="warn">${pct(r.sold)} busy</span>` : 'all served'} · price ${pct(r.price)}</span></div>`;
      return h + '<div class="tt-note">Shops, carriers, banks, doctors and servants work where the towns are, hire clerks and laborers, and sell only at home. People buy more of them as their incomes rise; farms, mines and factories hire carriers to move their goods.</div>';
    }
    case 'growth': {
      if (typeof growthParts !== 'function') return '';
      const bd = growthParts(g, c);
      let h = title('Real GDP growth', fmtSigned(bd.avgAnnual) + '%/yr');
      h += `<div class="tt-row"><span>Last month (annualized)</span><span class="${bd.lastAnnual < 0 ? 'bad' : 'good'}">${fmtSigned(bd.lastAnnual)}%/yr</span></div>`;
      h += `<div class="tt-row"><span>Productivity level</span><span>${bd.tech.toFixed(2)}× (effective ${bd.prod.toFixed(2)}×)</span></div>`;
      h += `<div class="tt-row"><span>Active construction</span><span>${bd.projects} project${bd.projects === 1 ? '' : 's'}</span></div>`;
      h += '<div class="small muted" style="margin-top:4px">Underlying productivity trend (%/yr)</div>';
      h += bd.parts.filter(x => Math.abs(x[1]) >= 0.02).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
        .map(([l, v]) => tipRow(l, v, 2, '%')).join('');
      h += `<div class="tt-row tt-sum"><span>Trend growth</span><span class="${bd.trendAnnual < 0 ? 'bad' : 'good'}">${fmtSigned(bd.trendAnnual, 2)}%/yr</span></div>`;
      return h + '<div class="tt-note">Measured on real output at base prices so inflation does not look like growth. Construction, hiring, credit cycles and harvests drive short-run swings around the trend.</div>';
    }
    case 'needs': {
      const E = c.econ;
      if (!E || !E.cost) return '';
      let h = title('Living standard & needs', E.avgSol.toFixed(0));
      h += `<div class="tt-row"><span>Lower classes (expect ${SOL_EXPECT.lower})</span><span class="${E.strataSol.lower >= SOL_EXPECT.lower ? 'good' : 'bad'}">${E.strataSol.lower.toFixed(0)}</span></div>`;
      h += `<div class="tt-row"><span>Middle classes (expect ${SOL_EXPECT.middle})</span><span class="${E.strataSol.middle >= SOL_EXPECT.middle ? 'good' : 'bad'}">${E.strataSol.middle.toFixed(0)}</span></div>`;
      h += `<div class="tt-row"><span>Upper classes (expect ${SOL_EXPECT.upper})</span><span class="${E.strataSol.upper >= SOL_EXPECT.upper ? 'good' : 'bad'}">${E.strataSol.upper.toFixed(0)}</span></div>`;
      h += '<div class="small muted" style="margin-top:4px">Monthly basket cost per person</div>';
      h += `<div class="tt-row"><span>Basic needs</span><span>$${(E.cost.basic * 1000).toFixed(0)}</span></div>`;
      h += `<div class="tt-row"><span>Everyday goods</span><span>$${(E.cost.everyday * 1000).toFixed(0)}</span></div>`;
      h += `<div class="tt-row"><span>Comforts</span><span>$${(E.cost.luxury * 1000).toFixed(0)}</span></div>`;
      if (E.cost.finery) h += `<div class="tt-row"><span>Finery</span><span>$${(E.cost.finery * 1000).toFixed(0)}</span></div>`;
      if (typeof healthCareOf === 'function') {
        // The care the doctors give (14m step 2): the visits the state and the people paid for, and what it adds.
        let n = 0, s = 0; for (const t of POP_KEYS) { const N = (E.N && E.N[t]) || 0; n += N; s += N * healthCareOf(c, t); }
        const H = typeof healthWorkersOf === 'function' ? healthWorkersOf(g, c) : null;
        h += `<div class="tt-row"><span>Doctors' care${H ? ` (${H.per1000.toFixed(1)} health workers a 1,000; the state pays ${Math.round(H.stateShare * 100)}%)` : ''}</span><span class="good">+${(n > 0 ? s / n * 6 : 0).toFixed(1)} SoL</span></div>`;
      }
      return h + '<div class="tt-note">Pops buy basic needs first, then everyday goods, then comforts (up to twice over), then finery. Hover any social class in the Pops tab to see its exact affordability and price squeezes.</div>';
    }
    default: {
      if (key && key.startsWith('faction:') && typeof factionLoyaltyParts === 'function') {
        const f = key.slice(8), F = FACTIONS[f];
        if (!F) return '';
        const bd = factionLoyaltyParts(g, c, f);
        let h = title(`${F.icon} ${F.name} loyalty`, Math.round(bd.current));
        h += tipParts(bd.parts);
        h += `<div class="tt-row tt-sum"><span>Heading toward</span><span>${Math.round(bd.target)} ${bd.target > bd.current + 0.5 ? '▲' : bd.target < bd.current - 0.5 ? '▼' : '●'}</span></div>`;
        return h + `<div class="tt-note">${esc(F.desc)} Moves 7% of the way to its target each month. Below 25 the group counts as disloyal.</div>`;
      }
      if (key && key.startsWith('price:') && typeof priceParts === 'function') {
        const gk = key.slice(6), bd = priceParts(g, c, gk);
        if (!bd) return '';
        const fmtQ = q => q >= 10000 ? (q / 1000).toFixed(0) + 'k' : q >= 1000 ? (q / 1000).toFixed(1) + 'k' : q.toFixed(0);
        let h = title(`${bd.name} price`, pct(bd.localRatio));
        h += `<div class="tt-row"><span>Status</span><span class="${bd.fulfill < 0.95 || bd.localRatio > 1.35 ? 'bad' : bd.localRatio < 0.78 ? 'good' : ''}">${esc(bd.pressure)}</span></div>`;
        h += `<div class="tt-row"><span>Domestic supply / demand</span><span>${fmtQ(bd.supply)} / ${fmtQ(bd.demand)} (${pct(bd.domBalance)})</span></div>`;
        if (bd.exports > 0.5) h += `<div class="tt-row"><span>Exports</span><span class="good">+${fmtQ(bd.exports)}</span></div>`;
        if (bd.imports > 0.5) h += `<div class="tt-row"><span>Imports</span><span class="warn">−${fmtQ(bd.imports)}</span></div>`;
        if (bd.govQ > 0.5) h += `<div class="tt-row"><span>State purchases</span><span>${fmtQ(bd.govQ)}</span></div>`;
        h += `<div class="tt-row"><span>World price</span><span>${pct(bd.worldRatio)}</span></div>`;
        if (bd.freight) h += `<div class="tt-row"><span>Freight${bd.freight.from ? ' from ' + esc(bd.freight.from) : ''}</span><span class="warn">+${pct(bd.freight.share)} of the world price</span></div>`;
        h += `<div class="tt-row"><span>Demand met</span><span class="${bd.fulfill < 0.95 ? 'bad' : 'good'}">${pct(bd.fulfill)}</span></div>`;
        h += `<div class="tt-row"><span>Trade openness / tariff</span><span>${pct(bd.tau)} / ${pct(bd.tariff)}</span></div>`;
        const ch = typeof goodChain === 'function' ? goodChain(gk) : null;
        if (ch) {
          const svc = ch.local && !BUILDINGS[PRODUCER_OF[gk]].power && BUILDINGS[PRODUCER_OF[gk]];
          const made = svc ? Object.keys(svc.jobs).filter(k => k !== 'capitalists').map(k => POP_TYPES[k].name.toLowerCase()).join(' and ') + "'s work" + (ch.from.length ? ', with ' + ch.from.join(', ').toLowerCase() : '') : ch.from.length ? ch.from.join(', ') : ch.res ? ch.res.toLowerCase() : 'the land';
          const uses = [...ch.usedBy, ...ch.tiers.map(t => `people (${t} needs)`), ...(ch.state ? ['construction'] : [])];
          h += `<div class="tt-row"><span>Made from</span><span>${esc(made)}</span></div>`;
          if (uses.length) h += `<div class="tt-row"><span>Used by</span><span>${esc(uses.join(', '))}</span></div>`;
          if (ch.boost) h += `<div class="tt-row"><span>Yield it adds</span><span>+${Math.round(ch.boost * 100)}% where supplied</span></div>`;
          if (ch.local) h += `<div class="tt-row"><span>Trade</span><span>a service: done at home, never bought or sold abroad, never stocked</span></div>`;
        }
        // Who draws the power (wave 2 brief 12): works on motors, trams, homes on the mains, electric railways.
        const PB = gk === 'power' && c.econ && c.econ._powBy;
        if (PB) {
          const tot = PB.works + PB.trams + PB.homes + PB.rail;
          const row = (n, v) => v > 0 ? `<div class="tt-row"><span>· ${n}</span><span>${fmtQ(v)} (${pct(v / Math.max(1e-9, tot))})</span></div>` : '';
          h += `<div class="tt-row"><span>Drawn by</span><span>${fmtQ(tot)} a month</span></div>` + row('works on motors', PB.works) + row('trams', PB.trams) + row(`homes on the mains (${pct(c.econ.homeWired || 0)} wired)`, PB.homes) + row('electric railways', PB.rail);
          h += `<div class="tt-row"><span>Stations could send out</span><span class="${(c.econ.powCap || 0) < tot ? 'bad' : ''}">${fmtQ(c.econ.powCap || 0)}</span></div>`;
          if (c.econ.dark) h += `<div class="tt-row"><span>Blackouts</span><span class="bad">the stations cannot carry the load: homes, trams and works go dark by turns</span></div>`;
        }
        return h + `<div class="tt-note">${bd.producer ? `Produced by ${esc(bd.producer)}. ` : ''}Prices rise weekly when demand exceeds supply and converge toward the world price according to trade openness.</div>`;
      }
      if (key && key.startsWith('pop:') && typeof popNeedsParts === 'function') {
        const t = key.slice(4), bd = popNeedsParts(g, c, t);
        if (!bd) return '';
        let h = title(`${bd.name} · SoL ${bd.sol.toFixed(0)}`, `expects ${bd.expected}`);
        h += `<div class="tt-row"><span>Net income / person</span><span>$${(bd.inc * 1000).toFixed(0)}/mo</span></div>`;
        h += `<div class="tt-row"><span>Basic needs ($${(bd.costs.basic * 1000).toFixed(0)})</span><span class="${bd.afford.basic >= 0.99 ? 'good' : 'bad'}">${pct(bd.afford.basic)}</span></div>`;
        h += `<div class="tt-row"><span>Everyday goods ($${(bd.costs.everyday * 1000).toFixed(0)})</span><span class="${bd.afford.everyday >= 0.95 ? 'good' : bd.afford.everyday < 0.5 ? 'warn' : ''}">${pct(bd.afford.everyday)}</span></div>`;
        h += `<div class="tt-row"><span>Comforts and finery ($${(bd.costs.luxury * 1000).toFixed(0)} + $${((bd.costs.finery || 0) * 1000).toFixed(0)})</span><span class="${bd.afford.luxury > 0.2 ? 'good' : 'muted'}">${pct(bd.afford.luxury)}</span></div>`;
        if (bd.healthBonus > 0.05) h += `<div class="tt-row"><span>Healthcare</span><span class="good">+${bd.healthBonus.toFixed(1)} SoL</span></div>`;
        if (t !== 'peasants' && bd.unempRate > 0.005) h += `<div class="tt-row"><span>Unemployed</span><span class="${bd.unempRate > 0.08 ? 'bad' : 'warn'}">${pct(bd.unempRate, 1)}</span></div>`;
        if (bd.squeeze.length) {
          h += '<div class="small muted" style="margin-top:4px">Price & shortage squeezes</div>';
          for (const sq of bd.squeeze) {
            h += `<div class="tt-row"><span>${esc(sq.name)}</span><span class="bad">${pct(sq.ratio)}${sq.fulfill < 0.95 ? ` · ${pct(sq.fulfill)} met` : ''}</span></div>`;
          }
        }
        return h + `<div class="tt-note">${esc(bd.desc)} Gap to expected living standard (${fmtSigned(bd.gap, 0)}) feeds contentment and approval.</div>`;
      }
      return '';
    }
  }
}
// The launcher (ROADMAP: Windows instead of tabs, step 2): seven categories instead of fourteen tabs.
// A category with several pages shows them in a short row beneath (#subtabs); every page keeps its id.
const TAB_GROUPS = [
  ['nation', 'Nation', 'overview', ['overview', 'leader', 'house']],
  ['politics', 'Politics', 'politics', ['politics', 'legislature']],
  ['economy', 'Economy', 'economy', ['economy', 'market', 'trade', 'pops', 'business', 'ledger']],
  ['research', 'Research', 'research', ['research']],
  ['military', 'Military', 'military', ['military']],
  ['diplomacy', 'Diplomacy', 'diplomacy', ['diplomacy', 'blocs']],
  ['world', 'World', 'world', ['world', 'news']],
];
function tabGroupOf(tab) { return TAB_GROUPS.find(gr => gr[3].includes(tab)) || TAB_GROUPS[0]; }
const TABS = [['overview', 'Nation'], ['leader', 'Leader'], ['house', 'House'], ['politics', 'Politics'], ['legislature', 'Legislature'], ['economy', 'Economy'], ['market', 'Market'], ['trade', 'Trade'], ['pops', 'Pops'], ['business', 'Business'], ['research', 'Research'], ['military', 'Military'], ['diplomacy', 'Diplomacy'], ['blocs', 'Blocs'], ['world', 'World'], ['ledger', 'Ledger'], ['news', 'News']];

const UI = {
  tab: 'overview', selected: null, mapMode: 'political', choosing: false, dragging: false,
  modals: [], worldSort: 'gdp', newsMine: false,

  get game() { return App.game; },
  player() { const g = App.game; return g && g.player >= 0 && g.countries[g.player].alive ? g.countries[g.player] : null; },

  init() {
    injectArtDefs();
    // Each category button opens the page last seen in it (the first one at the start).
    this.lastInGroup = {};
    const label = id => (TABS.find(t => t[0] === id) || [id, id])[1];
    $('#tabs').innerHTML = TAB_GROUPS.map(([gid, name, ico, tabs]) => `<button data-cat="${gid}" title="${esc(name + (tabs.length > 1 ? ': ' + tabs.map(label).join(', ') : ''))}">${icon(TAB_ICONS[ico] || ico, 17)}<span>${name}</span></button>`).join('');
    $('#tabs').addEventListener('click', e => {
      const b = e.target.closest('[data-cat]');
      if (!b || this.choosing) return;
      const gr = TAB_GROUPS.find(x => x[0] === b.dataset.cat);
      this.tab = this.lastInGroup[gr[0]] || gr[3][0];
      $('#tab-body').scrollTop = 0;
      this.renderTab();
    });
    $('#subtabs').addEventListener('click', e => {
      const b = e.target.closest('[data-tab]');
      if (!b || this.choosing) return;
      this.tab = b.dataset.tab;
      $('#tab-body').scrollTop = 0;
      this.renderTab();
    });
    const body = $('#tab-body');
    body.addEventListener('click', e => {
      const el = e.target.closest('[data-act]');
      if (!el || el.disabled) return;
      if (el.tagName === 'A') e.preventDefault();
      this.handleAct(el.dataset.act, el.dataset, el);
    });
    body.addEventListener('input', e => {
      const el = e.target;
      if (el.dataset.bloctariff) { setBlocTariff(App.game, +el.dataset.bloctariff, parseFloat(el.value)); const bid = 'bt-' + el.dataset.bloctariff; document.querySelectorAll('#' + bid + ', [data-ws-id="' + bid + '"]').forEach(lb => { lb.textContent = pct(+el.value); }); return; }
      if (!el.dataset.policy) return;
      if (setPolicy(App.game, el.dataset.policy, parseFloat(el.value))) this.updatePolicyLabels();
    });
    body.addEventListener('change', e => {
      const el = e.target;
      if (el.dataset.qprov) { setQueuedProvince(App.game, el.dataset.qprov, el.value); this.renderTab(); return; }
      if (el.id === 'build-t') { this.buildT = el.value; this.renderTab(); return; }
      if (el.id === 'build-p') { this.buildP = el.value; return; }
    });
    body.addEventListener('pointerdown', e => { if (e.target.matches('input[type=range]')) this.dragging = true; });
    window.addEventListener('pointerup', () => { if (this.dragging) { this.dragging = false; this.renderTopbar(); } });

    document.querySelectorAll('[data-speed]').forEach(b => b.addEventListener('click', () => App.setSpeed(+b.dataset.speed)));
    $('#btn-next').addEventListener('click', () => App.step(true));
    $('#tb-stats').addEventListener('click', e => { if (e.target.closest('[data-act="changes"]')) this.openChanges(); });
    $('#btn-menu').addEventListener('click', () => this.showMenu());
    $('#alertbar').addEventListener('click', e => { const b = e.target.closest('[data-alert-tab]'); if (!b || this.choosing) return; this.tab = b.dataset.alertTab; if (b.dataset.alertGood != null) this.pieGood = +b.dataset.alertGood; $('#tab-body').scrollTop = 0; this.renderTab(); });

    const canvas = $('#map');
    canvas.addEventListener('mousemove', e => this.onMapMove(e));
    canvas.addEventListener('mouseleave', () => { $('#map-tooltip').classList.add('hidden'); this.updateLegendHover(null); });
    canvas.addEventListener('click', e => this.onMapClick(e));

    const modes = $('#map-modes');
    modes.innerHTML = Object.entries(MAP_MODES).map(([k, m]) => `<button data-mode="${k}">${m.name}</button>`).join('');
    modes.addEventListener('click', e => {
      const b = e.target.closest('[data-mode]');
      if (!b) return;
      this.mapMode = b.dataset.mode;
      // The player's own choice wins over the open windows until they open another (workspace.js, followMap).
      this.mapModeManual = true;
      App.redraw();
      this.renderMapModes();
    });
    this.initZoom();
    this.initTips();
    this.initOutliner();
    const legend = document.createElement('div');
    legend.id = 'map-legend';
    $('#map-wrap').appendChild(legend);
    legend.addEventListener('click', e => {
      const el = e.target.closest('[data-act="select"], [data-act="warscreen"]');
      if (!el) return;
      e.preventDefault();
      this.handleAct(el.dataset.act, el.dataset);
      App.redraw();
      this.renderMapModes();
    });
    legend.addEventListener('change', e => {
      if (e.target.id === 'trade-good') { this.tradeGood = +e.target.value; this.drawLabels(); }
      else if (e.target.id === 'capital-kind') { this.capitalKind = e.target.value; this.drawLabels(); }
    });

    window.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
        if (!this.choosing && this.player()) {
          e.preventDefault();
          if (!this.modalOpen()) this.showSaveModal();
        }
        return;
      }
      if (e.key === 'Escape' && this.modalOpen()) {
        const top = this.modals[this.modals.length - 1];
        if (top && top.dataset.dismiss) { e.preventDefault(); this.closeModal(top); return; }
      }
      if (e.target.matches('input, select, textarea') || this.modalOpen()) return;
      if (e.code === 'Space') { e.preventDefault(); App.setSpeed(App.speed ? 0 : 2); }
      else if (e.key >= '1' && e.key <= '5') App.setSpeed(+e.key);
      else if (e.key === 'n' || e.key === 'N') App.step(true);
    });
  },


  // Hovering anything with data-tip shows a breakdown of that number.
  initTips() {
    const tip = document.createElement('div');
    tip.id = 'tip';
    document.body.appendChild(tip);
    let cur = null;
    const place = e => {
      const r = tip.getBoundingClientRect();
      let x = e.clientX + 14, y = e.clientY + 16;
      if (x + r.width > window.innerWidth - 8) x = e.clientX - r.width - 12;
      if (y + r.height > window.innerHeight - 8) y = Math.max(8, e.clientY - r.height - 12);
      tip.style.left = x + 'px'; tip.style.top = y + 'px';
    };
    document.addEventListener('mouseover', e => {
      const el = e.target.closest && e.target.closest('[data-tip]');
      if (el === cur) return;
      cur = el;
      if (!el) { tip.classList.remove('show'); return; }
      const html = tipHtml(el.dataset.tip);
      if (!html) { tip.classList.remove('show'); return; }
      tip.innerHTML = html;
      tip.classList.add('show');
      place(e);
    });
    document.addEventListener('mousemove', e => { if (cur) place(e); });
    this.refreshTip = () => { if (cur && cur.isConnected) tip.innerHTML = tipHtml(cur.dataset.tip); else { cur = null; tip.classList.remove('show'); } };
  },

  view: { z: 1, x: 0, y: 0 },

  initZoom() {
    const wrap = $('#map-wrap'), inner = $('#map-inner');
    this.labels = new LabelLayer($('#labels'), wrap, App.renderer);
    App.renderer.onRender = () => this.drawLabels();
    App.renderer.attachDetail($('#map-detail'), wrap);
    const apply = () => { inner.style.transform = `translate(${this.view.x}px, ${this.view.y}px) scale(${this.view.z})`; App.renderer.viewChanged(this.view); this.drawLabels(); };
    this.applyView = apply;
    const zoomAt = (px, py, factor) => {
      const z = clamp(this.view.z * factor, 1, 10);
      const k = z / this.view.z;
      this.view.x = px - (px - this.view.x) * k;
      this.view.y = py - (py - this.view.y) * k;
      this.view.z = z;
      if (z === 1) { this.view.x = 0; this.view.y = 0; }
      apply();
    };
    wrap.addEventListener('wheel', e => {
      if (!App.game) return;
      e.preventDefault();
      const r = wrap.getBoundingClientRect();
      zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-(typeof wheelPixels === 'function' ? wheelPixels(e) : e.deltaY) * 0.0015));
    }, { passive: false });
    let drag = null;
    wrap.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !e.target.closest('#map')) return;
      drag = { x: e.clientX, y: e.clientY, vx: this.view.x, vy: this.view.y, moved: false };
    });
    window.addEventListener('pointermove', e => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      drag.moved = true;
      wrap.classList.add('panning');
      this.view.x = drag.vx + dx; this.view.y = drag.vy + dy;
      apply();
    });
    window.addEventListener('pointerup', () => {
      if (drag && drag.moved) { this.suppressClick = true; setTimeout(() => { this.suppressClick = false; }, 0); }
      drag = null;
      wrap.classList.remove('panning');
    });
    document.querySelectorAll('[data-zoom]').forEach(b => b.addEventListener('click', () => {
      const r = wrap.getBoundingClientRect();
      if (App.map3d && App.map3d.active) { App.map3d.zoomButton(b.dataset.zoom); return; }
      if (b.dataset.zoom === 'reset') { this.view = { z: 1, x: 0, y: 0 }; apply(); }
      else zoomAt(r.width / 2, r.height / 2, b.dataset.zoom === 'in' ? 1.5 : 1 / 1.5);
    }));
    window.addEventListener('resize', () => this.drawLabels());
    this.initMap3d();
  },

  // The WebGL 2 cartographic & 3D relief map (js/map3d.js), on by default where WebGL 2 works; the flat map stays one click away.
  initMap3d() {
    const btn = $('#map-3d'), styleBtn = $('#map-style');
    if (!App.map3d) {
      if (btn) btn.classList.add('hidden');
      if (styleBtn) styleBtn.classList.add('hidden');
      return;
    }
    App.map3d.onView = () => this.drawLabels();
    const styles = [
      { id: 'auto', label: 'Auto', title: 'Map style: Auto (Paper atlas zoomed out, 3D relief zoomed in)' },
      { id: 'paper', label: 'Map', title: 'Map style: Paper atlas locked (click for 3D relief)' },
      { id: 'relief', label: 'Hill', title: 'Map style: 3D physical relief locked (click for Auto)' },
    ];
    let savedStyle = 'auto';
    try { savedStyle = localStorage.getItem('mapStyle') || 'auto'; } catch (e) { /* private window */ }
    const setStyle = id => {
      const s = styles.find(x => x.id === id) || styles[0];
      App.map3d.setStyleMode(s.id);
      if (styleBtn) { styleBtn.textContent = s.label; styleBtn.title = s.title; }
      try { localStorage.setItem('mapStyle', s.id); } catch (e) { /* private window */ }
      this.drawLabels();
    };
    if (styleBtn) styleBtn.addEventListener('click', () => {
      const idx = styles.findIndex(x => x.id === App.map3d.styleMode);
      setStyle(styles[(idx + 1) % styles.length].id);
    });
    setStyle(savedStyle);

    // Three views share the map: the flat map in 2D, the 3D tabletop, and the globe (js/globe.js), which is
    // drawn by the 3D map and only for worlds that go round a ball (Earth). `on` is the flat view the
    // player keeps (2D or 3D); the globe, when asked for, shows in its place and gives it back when left.
    let on = true;
    try { on = localStorage.getItem('map3d') !== 'off'; } catch (e) { /* private window */ }
    const globe = App.map3d.globe, globeBtn = $('#map-globe');
    const sync = redraw => {
      const g = !!(globe && globe.on);
      if (App.map3d.active !== (on || g)) App.map3d.setActive(on || g);
      // The 2D/3D button names the flat view a click goes to; from the globe, the one it was left for.
      const to3d = g ? on : !on;
      if (btn) { btn.textContent = to3d ? '3D' : '2D'; btn.title = to3d ? '3D map' : 'Flat map'; }
      if (styleBtn) styleBtn.classList.toggle('hidden', !on || g);
      if (globeBtn) {
        globeBtn.classList.toggle('hidden', !globe);
        globeBtn.classList.toggle('active', g);
        globeBtn.setAttribute('aria-pressed', g ? 'true' : 'false');
        globeBtn.disabled = !!globe && !globe.available && !!App.game;
        globeBtn.title = g ? 'The globe is showing. Click for the flat map'
          : globeBtn.disabled ? 'The globe shows Earth maps. Generated worlds keep the flat map for now'
            : 'The globe: the world on a ball you can spin (drag to turn it, scroll to zoom)';
      }
      if (redraw === false) return;
      if (App.game) App.redraw(); else this.drawLabels();
    };
    const set = v => {
      // Leaving the globe by this button goes to the flat view it names; otherwise it flips 2D and 3D.
      if (globe && globe.on) globe.want(false); else on = v;
      try { localStorage.setItem('map3d', on ? 'on' : 'off'); } catch (e) { /* private window */ }
      sync();
    };
    if (btn) btn.addEventListener('click', () => set(!on));
    if (globeBtn && globe) globeBtn.addEventListener('click', () => { globe.want(!globe.on); sync(); });
    // A new world may or may not go on a ball: the globe tells the buttons when it comes or goes.
    // The world's own redraw follows.
    if (globe) globe.onChange = () => sync(false);
    sync();
  },

  drawLabels() {
    const g = App.game;
    if (!this.labels) return;
    const overlay = g && this.mapMode === 'trade'
      ? (ctx, P, paper) => this.drawTradeLines(ctx, P, paper)
      : g && this.mapMode === 'capital'
        ? (ctx, P, paper) => this.drawCapitalLines(ctx, P, paper)
        : null;
    this.labels.draw(g, this.selected, g && !this.choosing ? g.player : -1, overlay);
  },

  // The Trade map mode: Victoria-style curved dashed sea-lanes between trading partners,
  // thicker for larger volume, animated toward the net importer, with port node dots.
  drawTradeLines(ctx, P, paper) {
    const g = App.game, provs = g.world.provinces;
    const gi = this.tradeGood == null ? -1 : this.tradeGood;
    const pairs = tradePairs(g, gi).filter(p => g.countries[p.a].alive && g.countries[p.b].alive).slice(0, 30);
    this._tradeSegs = [];
    if (!pairs.length) return;
    const vmax = pairs[0].v, me = this.choosing ? -1 : g.player, sel = this.selected;
    const isPaper = (paper || 0) > 0.5;
    const dashPhase = (performance.now() * 0.022) % 24;
    ctx.save();
    for (const p of pairs.slice().reverse()) {
      const A = provs[g.countries[p.a].capital], B = provs[g.countries[p.b].capital];
      if (!A || !B) continue;
      const [x1, y1] = P(A.lx + 0.5, A.ly + 0.5), [x2, y2] = P(B.lx + 0.5, B.ly + 0.5);
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
      const cx = mx - dy / len * len * 0.14, cy = my + dx / len * len * 0.14;
      // A world war disrupts shipping (worldwar.js): a lane is thinner and more broken by as much as
      // the harder hit of its two ends has lost of its trade openness.
      const hit = typeof worldWarTradeDrag === 'function' ? Math.max(worldWarTradeDrag(g, g.countries[p.a]), worldWarTradeDrag(g, g.countries[p.b])) : 0;
      const w = (1.4 + 5.6 * Math.sqrt(p.v / vmax)) * (1 - clamp(hit * 4, 0, 0.6));
      const mine = p.a === me || p.b === me, focus = sel != null ? p.a === sel || p.b === sel : true;
      const alpha = (0.38 + 0.56 * Math.sqrt(p.v / vmax)) * (focus ? 1 : 0.3);
      const fwd = p.ab >= p.ba;

      ctx.lineCap = 'round';
      // Subtle backing halo so dashed routes stay legible over both light parchment and deep ocean.
      ctx.setLineDash([]);
      ctx.strokeStyle = isPaper ? `rgba(244,238,224,${(alpha * 0.55).toFixed(2)})` : `rgba(10,18,28,${(alpha * 0.45).toFixed(2)})`;
      ctx.lineWidth = w + 2.2;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.quadraticCurveTo(cx, cy, x2, y2); ctx.stroke();

      // Dashed maritime route marching toward the net importer.
      const dashLen = Math.max(6, w * 2.2), gapLen = Math.max(4.5, w * 1.45) * (1 + hit * 12);
      ctx.setLineDash([dashLen, gapLen]);
      ctx.lineDashOffset = fwd ? -dashPhase : dashPhase;
      ctx.strokeStyle = mine
        ? (isPaper ? `rgba(176,112,24,${Math.min(0.95, alpha + 0.15).toFixed(2)})` : `rgba(255,210,74,${Math.min(0.95, alpha + 0.15).toFixed(2)})`)
        : (isPaper ? `rgba(74,132,184,${alpha.toFixed(2)})` : `rgba(165,212,250,${alpha.toFixed(2)})`);
      ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.quadraticCurveTo(cx, cy, x2, y2); ctx.stroke();
      ctx.setLineDash([]);

      // Port hub dots at endpoints.
      const dotR = clamp(2.2 + w * 0.25, 2.4, 4.5);
      ctx.fillStyle = ctx.strokeStyle;
      for (const [px, py] of [[x1, y1], [x2, y2]]) {
        ctx.beginPath(); ctx.arc(px, py, dotR, 0, Math.PI * 2); ctx.fill();
      }

      // Directional chevron at the middle of the arc pointing toward the net importer.
      const t = 0.5;
      const bx = (1 - t) * (1 - t) * x1 + 2 * (1 - t) * t * cx + t * t * x2, by = (1 - t) * (1 - t) * y1 + 2 * (1 - t) * t * cy + t * t * y2;
      let tx = 2 * (1 - t) * (cx - x1) + 2 * t * (x2 - cx), ty = 2 * (1 - t) * (cy - y1) + 2 * t * (y2 - cy);
      const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl; if (!fwd) { tx = -tx; ty = -ty; }
      const s = 4.2 + w * 0.85;
      ctx.beginPath(); ctx.moveTo(bx + tx * s, by + ty * s); ctx.lineTo(bx - tx * s - ty * s * 0.7, by - ty * s + tx * s * 0.7); ctx.lineTo(bx - tx * s + ty * s * 0.7, by - ty * s - tx * s * 0.7); ctx.closePath(); ctx.fill();
      this._tradeSegs.push({ x1, y1, cx, cy, x2, y2, w, p });
    }
    ctx.restore();
  },

  // Which trade line is under the mouse (overlay coordinates), if any.
  tradeLineAt(x, y) {
    let best = null, bd = Infinity;
    for (const s of this._tradeSegs || []) {
      let px = s.x1, py = s.y1;
      for (let i = 1; i <= 16; i++) {
        const t = i / 16, qx = (1 - t) * (1 - t) * s.x1 + 2 * (1 - t) * t * s.cx + t * t * s.x2, qy = (1 - t) * (1 - t) * s.y1 + 2 * (1 - t) * t * s.cy + t * t * s.y2;
        const vx = qx - px, vy = qy - py, l2 = vx * vx + vy * vy || 1, u = clamp(((x - px) * vx + (y - py) * vy) / l2, 0, 1);
        const d = Math.hypot(x - (px + u * vx), y - (py + u * vy));
        if (d < s.w / 2 + 4 && d < bd) { bd = d; best = s; }
        px = qx; py = qy;
      }
    }
    return best;
  },

  // "A sells B: goods, value", both ways, and how much each depends on the other.
  tradeTipHtml(p) {
    const g = App.game, A = g.countries[p.a], B = g.countries[p.b];
    const gi = this.tradeGood == null ? -1 : this.tradeGood;
    const tA = tradeOf(g, A.id), tB = tradeOf(g, B.id);
    const what = gi >= 0 ? `${GOODS[GOOD_KEYS[gi]].name.toLowerCase()} imports` : 'imports';
    const inA = gi >= 0 ? tA.goodsIn[gi] || 0 : tA.in, inB = gi >= 0 ? tB.goodsIn[gi] || 0 : tB.in;
    const line = (X, Y, v, gs) => v > 0 ? `<div>${swatch(X)} <b>${esc(X.name)}</b> sells ${esc(Y.name)} ${fmtFlow(v)}/mo: ${gi >= 0 ? esc(GOODS[GOOD_KEYS[gi]].name) : goodsShares(gs)}</div>` : '';
    return `<b>Trade: ${esc(A.name)} ⇄ ${esc(B.name)}</b>${line(A, B, p.ab, p.goodsAB)}${line(B, A, p.ba, p.goodsBA)}
      <div class="muted small">${p.ab > 0 && inB > 0 ? `${esc(B.name)} gets ${pct(p.ab / inB)} of its ${what} from ${esc(A.name)}. ` : ''}${p.ba > 0 && inA > 0 ? `${esc(A.name)} gets ${pct(p.ba / inA)} of its ${what} from ${esc(B.name)}.` : ''}</div>
      <div class="muted small">12-month average, at world prices.</div>`;
  },

  fmtCapitalVal(v) {
    const a = Math.abs(v || 0);
    if (a >= 1) return '$' + a.toFixed(1) + 'B';
    const m = a * 1000;
    return m >= 10 ? '$' + m.toFixed(0) + 'M' : '$' + m.toFixed(1) + 'M';
  },

  // Capital & Debt map mode: curved dashed capital lines from lender -> borrower,
  // using real world-money values (external loans + price-level-deflated foreign state bonds).
  drawCapitalLines(ctx, P, paper) {
    const g = App.game, provs = g.world.provinces;
    const kind = this.capitalKind || 'all';
    const pairs = typeof capitalPairs === 'function' ? capitalPairs(g, kind).slice(0, 32) : [];
    this._capSegs = [];
    if (!pairs.length) return;
    const vmax = pairs[0].v, me = this.choosing ? -1 : g.player, sel = this.selected;
    const isPaper = (paper || 0) > 0.5;
    const dashPhase = (performance.now() * 0.018) % 24;
    ctx.save();
    for (const pair of pairs.slice().reverse()) {
      const A = provs[g.countries[pair.a].capital], B = provs[g.countries[pair.b].capital];
      if (!A || !B) continue;
      const q1 = P(A.lx + 0.5, A.ly + 0.5), q2 = P(B.lx + 0.5, B.ly + 0.5);
      if (!q1 || !q2 || q1[0] < -5000 || q2[0] < -5000) continue;
      const [x1, y1] = q1, [x2, y2] = q2;
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
      const cx = mx - dy / len * len * 0.16, cy = my + dx / len * len * 0.16;
      const w = 1.4 + 5.2 * Math.sqrt(pair.v / vmax);
      const mine = pair.a === me || pair.b === me, focus = sel != null ? pair.a === sel || pair.b === sel : true;
      const alpha = (0.40 + 0.55 * Math.sqrt(pair.v / vmax)) * (focus ? 1 : 0.28);
      const bondHeavy = kind === 'bonds' || (kind === 'all' && pair.bonds > pair.loans);

      ctx.lineCap = 'round';
      ctx.setLineDash([]);
      ctx.strokeStyle = isPaper ? `rgba(244,238,224,${(alpha * 0.55).toFixed(2)})` : `rgba(10,16,24,${(alpha * 0.48).toFixed(2)})`;
      ctx.lineWidth = w + 2.2;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.quadraticCurveTo(cx, cy, x2, y2); ctx.stroke();

      const dashLen = Math.max(6, w * 2.1), gapLen = Math.max(4.5, w * 1.45);
      ctx.setLineDash([dashLen, gapLen]);
      ctx.lineDashOffset = -dashPhase;
      ctx.strokeStyle = mine
        ? (isPaper ? `rgba(176,112,24,${Math.min(0.95, alpha + 0.15).toFixed(2)})` : `rgba(255,210,74,${Math.min(0.95, alpha + 0.15).toFixed(2)})`)
        : bondHeavy
          ? (isPaper ? `rgba(116,78,176,${alpha.toFixed(2)})` : `rgba(196,158,255,${alpha.toFixed(2)})`)
          : (isPaper ? `rgba(34,132,102,${alpha.toFixed(2)})` : `rgba(92,222,174,${alpha.toFixed(2)})`);
      ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.quadraticCurveTo(cx, cy, x2, y2); ctx.stroke();
      ctx.setLineDash([]);

      const dotR = clamp(2.2 + w * 0.24, 2.4, 4.4);
      ctx.fillStyle = ctx.strokeStyle;
      for (const [px, py] of [[x1, y1], [x2, y2]]) {
        ctx.beginPath(); ctx.arc(px, py, dotR, 0, Math.PI * 2); ctx.fill();
      }

      const t = 0.5;
      const bx = (1 - t) * (1 - t) * x1 + 2 * (1 - t) * t * cx + t * t * x2, by = (1 - t) * (1 - t) * y1 + 2 * (1 - t) * t * cy + t * t * y2;
      let tx = 2 * (1 - t) * (cx - x1) + 2 * t * (x2 - cx), ty = 2 * (1 - t) * (cy - y1) + 2 * t * (y2 - cy);
      const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
      const s = 4.0 + w * 0.82;
      ctx.beginPath(); ctx.moveTo(bx + tx * s, by + ty * s); ctx.lineTo(bx - tx * s - ty * s * 0.7, by - ty * s + tx * s * 0.7); ctx.lineTo(bx - tx * s + ty * s * 0.7, by - ty * s - tx * s * 0.7); ctx.closePath(); ctx.fill();
      this._capSegs.push({ x1, y1, cx, cy, x2, y2, w, p: pair });
    }
    ctx.restore();
  },

  capitalLineAt(x, y) {
    let best = null, bd = Infinity;
    for (const s of this._capSegs || []) {
      let px = s.x1, py = s.y1;
      for (let i = 1; i <= 16; i++) {
        const t = i / 16, qx = (1 - t) * (1 - t) * s.x1 + 2 * (1 - t) * t * s.cx + t * t * s.x2, qy = (1 - t) * (1 - t) * s.y1 + 2 * (1 - t) * t * s.cy + t * t * s.y2;
        const vx = qx - px, vy = qy - py, l2 = vx * vx + vy * vy || 1, u = clamp(((x - px) * vx + (y - py) * vy) / l2, 0, 1);
        const d = Math.hypot(x - (px + u * vx), y - (py + u * vy));
        if (d < s.w / 2 + 4 && d < bd) { bd = d; best = s; }
        px = qx; py = qy;
      }
    }
    return best;
  },

  capitalTipHtml(pair) {
    const g = App.game, lender = g.countries[pair.a], borrower = g.countries[pair.b];
    const parts = [];
    if (pair.loans >= 0.001) parts.push(`External loans ${this.fmtCapitalVal(pair.loans)}`);
    if (pair.bonds >= 0.001) parts.push(`State bonds ${this.fmtCapitalVal(pair.bonds)}`);
    const gdpShare = borrower.gdp > 0.01 ? pct(pair.v / borrower.gdp, 1) + ' of borrower GDP' : '';
    return `<b>Capital: ${esc(lender.name)} → ${esc(borrower.name)}</b>
      <div>${swatch(lender)} <b>${esc(lender.name)}</b> holds <b>${this.fmtCapitalVal(pair.v)}</b> in ${swatch(borrower)} ${esc(borrower.name)}</div>
      ${parts.length ? `<div class="muted small">${parts.join(' · ')}</div>` : ''}
      ${gdpShare ? `<div class="muted small">${gdpShare}</div>` : ''}
      <div class="muted small">Real world-money values (bonds adjusted for borrower price level).</div>`;
  },

  resetView() { this.view = { z: 1, x: 0, y: 0 }; if (this.applyView) this.applyView(); },


  refresh() {
    // A law of ours that just passed is inked in where it shows (inkfx.js).
    if (typeof InkFx !== 'undefined' && App.game) InkFx.watch(App.game);
    // The pages' arrows (ui-trends.js): the figures as each month began, kept before any page is drawn.
    if (this.trendUpdate && App.game) this.trendUpdate(App.game, this.player());
    this.renderTopbar();
    if (this.refreshTip) this.refreshTip();
    if (!this.dragging) this.renderTab();
    this.renderMapModes();
    this.campaignCheck();
  },

  // Numbers that slide between updates (ROADMAP, "Time and pacing", stage 1): a value in the
  // top bar moves day by day from what was shown toward its new value, arriving when the
  // next update of its system is due: the next week for money and prices, the next month
  // for the budget and politics. The player's own actions, a step by hand and the fastest
  // speed show the new value at once (this.snapping).
  slideVal(key, actual, weekly) {
    const S = this.slides || (this.slides = {}), g = App.game, now = App.calIndex();
    let s = S[key];
    if (!s || s.g !== g || this.snapping || !isFinite(actual)) { S[key] = { g, from: actual, to: actual, d0: now, d1: now }; return actual; }
    if (actual !== s.to) S[key] = s = { g, from: this.slideAt(s, now), to: actual, d0: now, d1: Math.max(now + 1, App.nextUpdateIndex(weekly)) };
    return this.slideAt(s, now);
  },
  // A weekly figure in a tab that slides between updates: drawn with the tab, then moved
  // day by day by renderTopbar(true) without redrawing the tab.
  // weekly: false for a monthly figure (it slides over the whole month).
  slideSpan(key, actual, fmt, weekly = true) {
    (this.slideFmt || (this.slideFmt = {}))[key] = fmt;
    return `<span data-slide="${key}">${fmt(this.slideVal('tab:' + key, actual, weekly))}</span>`;
  },
  slideTab() {
    const S = this.slides || {}, F = this.slideFmt || {}, now = App.calIndex();
    document.querySelectorAll('#tab-body [data-slide]').forEach(el => {
      const k = el.dataset.slide, s = S['tab:' + k];
      if (s && F[k] && s.g === App.game) el.textContent = F[k](this.slideAt(s, now));
    });
  },
  slideAt(s, now) { return s.d1 > s.d0 ? s.from + (s.to - s.from) * clamp((now - s.d0) / (s.d1 - s.d0), 0, 1) : s.to; },

  // A figure's move over the last month, as a small arrow beside it (changes.js monthDelta); none when it held still.
  monthArrow(c, key, invert) {
    const m = typeof monthDelta === 'function' ? monthDelta(c, key) : null;
    if (!m || Math.abs(m.d) < 1) return '';
    const good = (m.d > 0) !== !!invert;
    return ` <span class="${good ? 'good' : 'bad'} tb-delta" title="${m.d > 0 ? 'Up' : 'Down'} ${Math.abs(Math.round(m.d))} since last month">${m.d > 0 ? '▲' : '▼'}${Math.abs(Math.round(m.d))}</span>`;
  },

  // light: a day on the calendar with no step, only the sliding numbers and the date change.
  renderTopbar(light) {
    const g = App.game, c = this.player();
    $('#tb-date').textContent = g ? App.dateText() : '';
    $('#tb-nation').innerHTML = c ? `${this.topbarHouseHtml ? this.topbarHouseHtml(c, g) : ''}<span class="tb-flag">${flagSVG(c, 42, 28)}</span><div class="tb-name"><b>${esc(c.name)}</b>${govBadge(c.gov)}</div>` : (this.choosing ? '<span class="muted tb-choose">Choose your nation</span>' : '');
    if (c) {
      const atWar = isAtWar(g, c.id);
      const net = c.budget ? c.budget.net : 0;
      // The budget and politics move monthly; prices weekly.
      const sv = (k, v) => this.slideVal(k, v, false), infl = this.slideVal('inflation', inflationYoY(c), true);
      const med = (key, ic, val, label, cls, style) => `<div class="medal ${cls || ''}" data-tip="${key}"><span class="medal-ico">${icon(ic, 16)}</span><span class="medal-txt"><b ${style ? `style="${style}"` : ''}>${val}</b><small>${label}</small></span></div>`;
      $('#tb-stats').innerHTML =
        med('treasury', 'coin', `${fmtMoney(sv('treasury', c.treasury))} <span class="${net < 0 ? 'bad' : 'good'} tb-delta">${net >= 0 ? '▲' : '▼'}${fmtMoney(Math.abs(net))}</span>`, 'Treasury', c.treasury < 0 ? 'neg' : '') +
        med('mandate', 'star', mandateWord(mandateOf(g, c)), 'Mandate') +
        med('approval', 'approval', Math.round(sv('approval', c.approval)) + this.monthArrow(c, 'approval'), 'Approval', '', `color:${statColor(sv('approval', c.approval))}`) +
        med('stability', 'stability', Math.round(sv('stability', c.stability)) + this.monthArrow(c, 'stability'), 'Stability', '', `color:${statColor(sv('stability', c.stability))}`) +
        ((c.infamy || 0) >= 1 ? med('infamy', 'infamy', Math.round(c.infamy), 'Infamy', '', `color:${statColor(100 - (c.infamy || 0) * 2)}`) : '') +
        (Math.abs(infl) > 0.06 ? med('inflation', 'coin', fmtSigned(infl * 100, 0) + '%', infl > 0 ? 'Inflation' : 'Deflation', 'war') : '') +
        (c.econ.bankCrisis > 0 ? med('confidence', 'alert', 'Banking crisis', `${Math.ceil(c.econ.bankCrisis)} months`, 'war') : '') +
        (atWar ? med('war', 'military', 'At war', `${warsOf(g, c.id).length} front${warsOf(g, c.id).length > 1 ? 's' : ''}`, 'war') : '') +
        (c.emergency ? med('emergency', 'alert', 'Emergency', 'Martial law', 'war') : '') +
        this.changesMedal(g);
    } else $('#tb-stats').innerHTML = '';
    if (this.renderMonthLine) this.renderMonthLine();
    if (light) { this.slideTab(); return; }
    document.querySelectorAll('[data-speed]').forEach(b => {
      b.classList.toggle('active', +b.dataset.speed === App.speed);
      b.disabled = !c;
    });
    $('#btn-next').disabled = !c;
    // The launcher: the category holding this page is lit, and its pages are listed beneath when it has several.
    const grp = tabGroupOf(this.tab);
    if (this.lastInGroup) this.lastInGroup[grp[0]] = this.tab;
    document.querySelectorAll('#tabs button').forEach(b => {
      b.classList.toggle('active', b.dataset.cat === grp[0] && !this.choosing);
      b.disabled = this.choosing;
    });
    const sub = $('#subtabs');
    if (sub) {
      const want = grp[3].length > 1 ? grp[3].join(',') : '';
      if (sub.dataset.pages !== want) {
        sub.dataset.pages = want;
        sub.innerHTML = grp[3].length > 1 ? grp[3].map(id => `<button data-tab="${id}">${icon(TAB_ICONS[id] || id, 14)}<span>${esc((TABS.find(t => t[0] === id) || [id, id])[1])}</span></button>`).join('') : '';
      }
      sub.classList.toggle('hidden', !want);
      sub.querySelectorAll('button').forEach(b => { b.classList.toggle('active', b.dataset.tab === this.tab && !this.choosing); b.disabled = this.choosing; });
    }
    $('#choose-banner').classList.toggle('hidden', !this.choosing);
    // The chips go in their own span: the month in one line (ui-changes.js) sits at the bar's right end.
    const chips = $('#alert-chips');
    if (chips) { const html = c && typeof alertBarHtml === 'function' ? alertBarHtml(g, c) : ''; chips.innerHTML = html; this.syncAlertbar(); }
    this.renderOutliner();
  },

  // The alert bar shows while it has chips or the month in one line.
  syncAlertbar() {
    const ab = $('#alertbar'), chips = $('#alert-chips'), ml = document.getElementById('month-line');
    if (ab) ab.classList.toggle('hidden', !(chips && chips.innerHTML) && !(ml && !ml.hidden));
  },

  initOutliner() {
    const el = $('#outliner');
    if (!el) return;
    try { this._olCollapsed = localStorage.getItem('outlinerCollapsed') === '1'; } catch (_) { this._olCollapsed = false; }
    try { this._olClosed = new Set(JSON.parse(localStorage.getItem('outlinerClosed') || '[]')); } catch (_) { this._olClosed = new Set(); }
    el.addEventListener('click', e => {
      const head = e.target.closest('.ol-head');
      if (head) {
        this._olCollapsed = !this._olCollapsed;
        try { localStorage.setItem('outlinerCollapsed', this._olCollapsed ? '1' : '0'); } catch (_) {}
        this.renderOutliner();
        return;
      }
      const secHead = e.target.closest('[data-ol-sec]');
      if (secHead) {
        const id = secHead.dataset.olSec;
        if (this._olClosed.has(id)) this._olClosed.delete(id); else this._olClosed.add(id);
        try { localStorage.setItem('outlinerClosed', JSON.stringify([...this._olClosed])); } catch (_) {}
        this.renderOutliner();
        return;
      }
      const btn = e.target.closest('[data-ol-tab]');
      if (!btn || this.choosing) return;
      const tab = btn.dataset.olTab;
      // The month's changes open as a window over the map (ui-changes.js).
      if (tab === 'changes') { this.openChanges(); return; }
      if (tab === 'journal') { this.openJournal(); return; }
      if (btn.dataset.olProv !== '') { this.selProv = +btn.dataset.olProv; if (typeof MapSide !== 'undefined' && MapSide.enabled()) MapSide.openProvince(this.selProv); }
      this.tab = tab;
      $('#tab-body').scrollTop = 0;
      this.renderTab();
    });
  },

  renderOutliner() {
    const el = $('#outliner');
    if (!el) return;
    const pl = this.player();
    if (!pl || this.choosing || typeof outlinerSections !== 'function') {
      el.classList.add('hidden');
      el.innerHTML = '';
      return;
    }
    const secs = outlinerSections(App.game, pl);
    const total = secs.reduce((s, sec) => s + sec.count, 0);
    el.classList.remove('hidden');
    el.classList.toggle('collapsed', !!this._olCollapsed);
    let h = `<div class="ol-head" title="${this._olCollapsed ? 'Expand outliner' : 'Collapse outliner'}"><span class="ol-title">Outliner <span class="ol-badge">${total}</span></span><span class="ol-toggle">${this._olCollapsed ? '+' : '−'}</span></div>`;
    if (!this._olCollapsed) {
      h += '<div class="ol-body">';
      if (!secs.length) {
        h += '<div class="ol-empty">All quiet at home.</div>';
      } else {
        for (const sec of secs) {
          const closed = this._olClosed && this._olClosed.has(sec.id);
          h += `<div class="ol-sec"><div class="ol-sec-head" data-ol-sec="${sec.id}"><span class="ol-sec-l">${icon(sec.icon, 12)}<span>${esc(sec.title)}</span></span><span>${sec.count} ${closed ? '▸' : '▾'}</span></div>`;
          if (!closed) {
            for (const it of sec.items) {
              h += `<button class="ol-item" data-ol-tab="${it.tab}" data-ol-prov="${it.prov != null ? it.prov : ''}" ${it.tip ? `data-tip="${it.tip}"` : ''}><span class="ol-lbl">${esc(it.label)}</span><span class="ol-val ${it.cls || ''}">${esc(it.detail)}</span></button>`;
            }
          }
          h += '</div>';
        }
      }
      h += '</div>';
    }
    el.innerHTML = h;
  },

  renderMapModes() {
    document.querySelectorAll('#map-modes [data-mode]').forEach(b => b.classList.toggle('active', b.dataset.mode === this.mapMode));
    const lg = $('#map-legend');
    if (!lg) return;
    this.renderMapLegend(lg);
    // Land no nation holds is painted one neutral tone in every mode that measures a nation; say so in the key.
    const g = App.game;
    if (g && typeof UNCLAIMED_RGB !== 'undefined' && !UNCLAIMED_OWN_MODES[this.mapMode] && g.world.provinces.some(p => p.owner < 0)) {
      lg.insertAdjacentHTML('beforeend', `<div class="row lg-unclaimed"><span class="swatch" style="background:rgb(${UNCLAIMED_RGB.join(',')})"></span>Unclaimed land</div>`);
    }
  },

  renderMapLegend(lg) {
    if (this.mapMode === 'religion' && App.game && App.game.faiths) {
      lg.innerHTML = App.game.faiths.map(f => `<div class="row"><span class="swatch" style="background:rgb(${f.color.join(',')})"></span>${esc(f.name.replace(/^the /, 'The '))}</div>`).join('') + '<div class="muted small">Paler where faiths are mixed.</div>';
    } else if (this.mapMode === 'government') {
      lg.innerHTML = GOV_ORDER.map(k => `<div class="row"><span class="swatch" style="background:${GOVS[k].color}"></span>${GOVS[k].name}</div>`).join('');
    } else if (this.mapMode === 'blocs') {
      const bl = (App.game && App.game.blocs) || [];
      lg.innerHTML = bl.length ? bl.map(b => `<div class="row"><span class="swatch" style="background:rgb(${b.color.join(',')})"></span>${BLOC_TYPES[b.type].icon} ${esc(b.name)}</div>`).join('') + '<div class="muted small">Economic blocs fill provinces; nations in only a military pact are tinted.</div>' : '<span class="muted">No blocs yet.</span>';
    } else if (this.mapMode === 'resources') {
      lg.innerHTML = Object.entries(RESOURCE_COLORS).map(([k, c]) => `<div class="row"><span class="swatch" style="background:rgb(${c.join(',')})"></span>${RES_INFO[k]}</div>`).join('');
    } else if (this.mapMode === 'trade') {
      const gi = this.tradeGood == null ? -1 : this.tradeGood;
      lg.innerHTML = `<div class="row"><select id="trade-good" aria-label="Good"><option value="-1">All goods</option>${GOOD_KEYS.map((k, i) => `<option value="${i}" ${i === gi ? 'selected' : ''}>${esc(GOODS[k].name)}</option>`).join('')}</select></div>
        <div class="muted small">Lines join trading partners: thicker means more trade (12-month average, at world prices); the arrow points to the nation that buys more than it sells. Gold lines are ours. Hover a line to see what flows each way and who depends on whom.</div>${App.game && typeof worldWarRaging === 'function' && worldWarRaging(App.game) ? `<div class="small warn" style="margin-top:4px">Shipping is disrupted by the ${esc((App.game.wars.find(w => w.world) || {}).name || 'world war')}: lanes are thinner and broken, most where the warring nations trade.</div>` : ''}`;
    } else if (this.mapMode === 'capital') {
      const kind = this.capitalKind || 'all';
      const spec = this.gradientLegendSpec('capital');
      lg.innerHTML = `<div class="row"><select id="capital-kind" aria-label="Capital instrument">
          <option value="all" ${kind === 'all' ? 'selected' : ''}>All external capital</option>
          <option value="loans" ${kind === 'loans' ? 'selected' : ''}>External loans</option>
          <option value="bonds" ${kind === 'bonds' ? 'selected' : ''}>Foreign state bonds</option>
        </select></div>
        <div class="lg-grad" style="background:${spec.grad}"><span class="lg-marker" id="lg-marker"></span></div>
        <div class="lg-ticks"><span>${spec.ticks[0]}</span><span>${spec.ticks[1]}</span><span>${spec.ticks[2]}</span></div>
        <div class="lg-hover" id="lg-hover"></div>
        <div class="muted small">${spec.note}</div>`;
    } else if (this.mapMode === 'spheres') {
      lg.innerHTML = this.spheresLegendHtml(App.game);
    } else if (this.mapMode === 'wars') {
      lg.innerHTML = this.warsLegendHtml(App.game);
    } else if (this.mapMode === 'ownership' && App.game && this.ownershipLegendHtml) {
      lg.innerHTML = this.ownershipLegendHtml(App.game);
    } else if (this.mapMode === 'political') {
      lg.innerHTML = '<span class="muted">Click a nation for details · ● capital</span>';
    } else {
      const spec = this.gradientLegendSpec(this.mapMode);
      if (spec) {
        lg.innerHTML = `<div class="lg-grad" style="background:${spec.grad}"><span class="lg-marker" id="lg-marker"></span></div>
          <div class="lg-ticks"><span>${spec.ticks[0]}</span><span>${spec.ticks[1]}</span><span>${spec.ticks[2]}</span></div>
          <div class="lg-hover" id="lg-hover"></div>
          <div class="muted small">${spec.note}</div>`;
      } else {
        lg.innerHTML = MAP_MODES[this.mapMode].legend;
      }
    }
  },

  // The Wars map mode's legend: each war with its two sides in their colours; a side's name opens its leader.
  // The Spheres map mode: each power with the nations in its sphere; great powers starred (spheres.js).
  spheresLegendHtml(g) {
    if (!g || typeof sphereOf !== 'function') return '';
    const gp = greatPowers(g);
    const powers = g.countries.filter(c => c.alive && (gp.includes(c.id) || sphereOf(g, c.id).length))
      .sort((a, b) => (gp.includes(b.id) - gp.includes(a.id)) || sphereOf(g, b.id).length - sphereOf(g, a.id).length);
    if (!powers.length) return '<span class="muted">No power holds a sphere yet.</span>';
    const rgb = c => App.renderer && App.renderer.politicalColor ? App.renderer.politicalColor(g, c) : c.rgb;
    return powers.map(c => {
      const cl = sphereOf(g, c.id);
      return `<div class="row"><span class="swatch" style="background:rgb(${rgb(c).join(',')})"></span>${gp.includes(c.id) ? '★ ' : ''}${esc(c.name)} <span class="muted small">${cl.length ? `· ${cl.length} in its sphere` : ''}</span></div>`;
    }).join('') + '<div class="muted small">★ great power. A nation is in a power\'s sphere when that power\'s hold on it clearly leads: what it owes there, how much of its trade goes there, pacts, a kindred government, kinship and what the two remember. Deeper colour, a firmer hold; subjects deepest. Hover a nation for why.</div>';
  },

  warsLegendHtml(g) {
    if (!g) return '';
    const W = warMapSides(g);
    if (!W.wars.length) return '<span class="muted">The world is at peace.</span>';
    const side = (ids, rgb) => {
      const alive = ids.filter(id => g.countries[id] && g.countries[id].alive);
      const occ = g.world.provinces.filter(p => p.occ != null && alive.includes(p.occ)).length;
      return `<div class="row small"><span class="swatch" style="background:rgb(${rgb.map(Math.round).join(',')})"></span><span>${alive.map(id => `<a href="#" data-act="select" data-id="${id}">${esc(g.countries[id].name)}</a>`).join(', ')}${occ ? ` <span class="muted">· holds ${occ} enemy province${occ > 1 ? 's' : ''}</span>` : ''}</span></div>`;
    };
    return W.wars.slice(0, 6).map((w, i) => {
      const pal = WAR_SIDE_COLORS[i % WAR_SIDE_COLORS.length];
      return `<div style="margin-bottom:4px"><div class="row"><b>${w.world ? '🌐' : '⚔'} <a href="#" data-act="warscreen" data-war="${w.id}">${esc(w.name)}</a></b> <span class="muted small">since ${gameDate(g, w.start)}</span></div>${side(w.a, pal[0])}${side(w.b, pal[1])}</div>`;
    }).join('') + (W.wars.length > 6 ? `<div class="muted small">…and ${W.wars.length - 6} more.</div>` : '')
      + '<div class="muted small">Each war has its own pair of colours; a nation in several wars shows the biggest. Grey nations are at peace; hatched provinces are occupied. Click a war for its record, a name to open that nation.</div>';
  },

  gradientLegendSpec(mode) {
    const cb = typeof Settings !== 'undefined' && Settings.isColorblind && Settings.isColorblind();
    const ramp = cb
      ? 'linear-gradient(90deg, rgb(213,94,0), rgb(240,224,170) 50%, rgb(0,114,178))'
      : 'linear-gradient(90deg, rgb(200,55,50), rgb(225,185,60) 50%, rgb(70,170,90))';
    switch (mode) {
      case 'stability':
        return {
          grad: ramp,
          ticks: ['0 Collapsing', '50 Fragile', '100 Stable'],
          note: 'National stability. Hover a nation to read its value.',
          sample: (pr, nation) => ({ t: clamp(nation.stability / 100, 0, 1), label: `${nation.name}: ${Math.round(nation.stability)}/100` }),
        };
      case 'sol':
        return {
          grad: ramp,
          ticks: ['15 Destitute', '40 Modest', '65+ Prosperous'],
          note: 'Province standard of living. Hover a province to read its value.',
          sample: pr => {
            const v = provinceSol(pr);
            return { t: clamp((v - 15) / 50, 0, 1), label: `${pr.name}: SoL ${v.toFixed(1)}` };
          },
        };
      case 'industry':
        return {
          grad: 'linear-gradient(90deg, rgb(75,78,92), rgb(240,130,40))',
          ticks: ['0% Rural', '20% Mixed', '40%+ Industrial'],
          note: 'Factory workforce share by province.',
          sample: pr => {
            const v = provinceIndustry(pr);
            return { t: clamp(v / 0.4, 0, 1), label: `${pr.name}: ${pct(v, 1)} factory` };
          },
        };
      case 'relations':
        return {
          grad: ramp,
          ticks: ['−100 Hostile', '0 Neutral', '+100 Friendly'],
          note: 'Relations with your nation (gold = you, blue = ally, red = at war).',
          sample: (pr, nation, g) => {
            const me = this.player();
            if (!me) return null;
            if (nation.id === me.id) return { t: 0.5, label: `${nation.name}: Your nation` };
            if (atWarWith(g, me.id, nation.id)) return { t: 0, label: `${nation.name}: At war` };
            const r = relation(g, me.id, nation.id);
            const tag = me.allies.includes(nation.id) ? ' (Ally)' : '';
            return { t: clamp((r + 100) / 200, 0, 1), label: `${nation.name}: ${r >= 0 ? '+' : ''}${Math.round(r)}${tag}` };
          },
        };
      case 'ideology':
        return {
          grad: 'linear-gradient(90deg, rgb(215,60,60), rgb(138,85,140) 50%, rgb(60,110,220))',
          ticks: ['Left', 'Center', 'Right'],
          note: 'Economic axis (left to right); darker shading = more authoritarian.',
          sample: (pr, nation) => {
            const econ = nation.ideo.econ, auth = nation.ideo.auth;
            const lean = econ < -0.25 ? 'Left' : econ > 0.25 ? 'Right' : 'Center';
            const aLbl = auth > 0.35 ? 'Authoritarian' : auth < -0.35 ? 'Liberal' : 'Moderate';
            return { t: clamp((econ + 1) / 2, 0, 1), label: `${nation.name}: ${lean} · ${aLbl}` };
          },
        };
      case 'capital':
        return {
          grad: 'linear-gradient(90deg, rgb(208,72,64), rgb(92,96,108) 50%, rgb(58,172,126))',
          ticks: ['Net debtor', 'Balanced', 'Net creditor'],
          note: 'Lines flow Lender → Borrower (real $B): teal = loans, violet = state bonds, gold = ours.',
          sample: (pr, nation, g) => {
            const pos = typeof capitalNetPosition === 'function' ? capitalNetPosition(g, nation) : { net: 0, netRatio: 0 };
            const sign = pos.net > 0.0005 ? '+' : pos.net < -0.0005 ? '−' : '';
            const val = Math.abs(pos.net) >= 0.001 ? sign + this.fmtCapitalVal(pos.net) : '$0';
            const share = nation.gdp > 0.01 && Math.abs(pos.net) >= 0.001 ? ` (${pct(Math.abs(pos.net) / nation.gdp, 1)} GDP)` : '';
            return { t: clamp((pos.netRatio + 1) / 2, 0, 1), label: `${nation.name}: ${val}${share}` };
          },
        };
      default:
        return null;
    }
  },

  updateLegendHover(pr, nation, g) {
    const mk = $('#lg-marker'), hv = $('#lg-hover');
    if (!mk || !hv) return;
    const spec = pr && nation ? this.gradientLegendSpec(this.mapMode) : null;
    const res = spec ? spec.sample(pr, nation, g) : null;
    if (!res) {
      mk.style.display = 'none';
      hv.textContent = '';
      return;
    }
    mk.style.display = 'block';
    mk.style.left = (clamp(res.t, 0, 1) * 100).toFixed(1) + '%';
    hv.textContent = res.label;
  },

  renderTab() {
    const body = $('#tab-body');
    const g = App.game;
    if (!g) { body.innerHTML = ''; return; }
    const st = body.scrollTop;
    if (this.choosing) body.innerHTML = this.viewChoose();
    else {
      const c = this.player();
      if (!c) { body.innerHTML = '<p class="muted">No nation selected.</p>'; return; }
      const views = { overview: this.viewOverview, leader: this.viewLeader, house: this.viewHouse, politics: this.viewPolitics, legislature: this.viewLegislature, economy: this.viewEconomy, market: this.viewMarket, trade: this.viewTrade, pops: this.viewPops, business: this.viewBusiness, research: this.viewResearch, military: this.viewMilitary, diplomacy: this.viewDiplomacy, blocs: this.viewBlocs, world: this.viewWorld, ledger: this.viewLedger, news: this.viewNews };
      body.innerHTML = views[this.tab].call(this, c, g);
    }
    body.scrollTop = st;
    this.renderTopbar();
    const g2 = App.game;
    if (g2 && g2.campaign && !this.choosing) campaignSeeTab(g2, this.tab);
    if (g2 && g2.campaign) setTimeout(() => this.campaignCheck(), 0);
  },


  select(id) {
    this.selected = id == null || id < 0 ? null : id;
    App.redraw();
    this.renderTab();
  },

  handleAct(act, ds, srcEl) {
    this._actSrc = srcEl || null;
    try {
      this._dispatchAct(act, ds);
    } finally {
      this._actSrc = null;
    }
  },

  _dispatchAct(act, ds) {
    const g = App.game;
    switch (act) {
      case 'tab': this.tab = ds.tab; $('#tab-body').scrollTop = 0; this.renderTab(); return;
      // Open the card of another page that holds a control (ds.has, a selector) as a window beside this one
      // (ROADMAP: Windows instead of tabs); without windows, open that page.
      case 'wincard':
        if (typeof Workspace !== 'undefined' && Workspace.openCardWith) Workspace.openCardWith(ds.tab, ds.has, ds.title, this._actSrc);
        else { this.tab = ds.tab; $('#tab-body').scrollTop = 0; this.renderTab(); }
        return;
      case 'select': {
        const id = +ds.id;
        // A nation opens in the panel on the left of the map (mapside.js), and this page stays as it is.
        if (typeof MapSide !== 'undefined' && MapSide.enabled()) { if (id >= 0 && id !== g.player) MapSide.openNation(id); else MapSide.close(); return; }
        if (!this.choosing && id >= 0 && id !== g.player) this.tab = 'diplomacy';
        this.select(id);
        return;
      }
      case 'lead': App.startAs(+ds.id); return;
      case 'random': { const alive = g.countries.filter(x => x.alive); this.select(alive[Math.floor(Math.random() * alive.length)].id); return; }
      case 'regen': this.showSetup(false); return;
      case 'sort': this.worldSort = ds.k; this.renderTab(); return;
      case 'lawpick': {
        // The Constitution is on the Legislature page: a law picked anywhere else opens it there.
        const fromOther = this.tab !== 'legislature';
        this.lawPick = !fromOther && this.lawPick && this.lawPick.cat === ds.cat && !ds.opt ? null : { cat: ds.cat, opt: ds.opt };
        if (fromOther) { this.tab = 'legislature'; $('#tab-body').scrollTop = 0; }
        this.renderTab();
        return;
      }
      // The politics screen (ui-govscreen.js): open it, switch its tab, weigh a law.
      case 'govscreen': this.openGovScreen(); return;
      case 'econscreen': this.openEconScreen(); return;
      case 'tradescreen': this.openTradeScreen(); return;
      // The people screen (ui-peoplescreen.js): open it, switch its tab, show a province it names.
      case 'peoplescreen': this.openPeopleScreen(); return;
      case 'pstab': this.ps = Object.assign(this.ps || {}, { tab: ds.k }); Workspace.renderWindows(); return;
      case 'psfam': this.ps = Object.assign(this.ps || {}, { fam: this.ps && this.ps.fam === +ds.id ? null : +ds.id }); Workspace.renderWindows(); return;
      case 'psprov': {
        const p = +ds.prov;
        this.selProv = p;
        if (typeof MapSide !== 'undefined' && MapSide.enabled()) MapSide.openProvince(p); else this.renderTab();
        App.redraw();
        // The people screen shows the province's ages (ui-peoplescreen.js).
        if (typeof Workspace !== 'undefined' && Workspace.renderWindows) Workspace.renderWindows();
        return;
      }
      case 'tstab': this.ts = Object.assign(this.ts || {}, { tab: ds.k }); Workspace.renderWindows(); return;
      case 'tsgood': { const ts = this.ts || (this.ts = {}); const gi = ds.gi === '' ? null : +ds.gi; ts.tab = 'goods'; ts.gi = ts.gi === gi ? null : gi; Workspace.renderWindows(); return; }
      case 'estab': this.es = Object.assign(this.es || {}, { tab: ds.k }); Workspace.renderWindows(); return;
      // What changed and why (ui-changes.js): open the report, or the page an entry is about.
      case 'changes': this.openChanges(); return;
      case 'chgopen': this.tab = ds.tab; $('#tab-body').scrollTop = 0; this.renderTab(); return;
      // A change that belongs somewhere (ui-changes.js chgPlace): its province in the left panel, selected on the map.
      case 'chgplace': if (typeof MapSide !== 'undefined' && MapSide.enabled && MapSide.enabled()) MapSide.openProvince(+ds.prov); else { this.selProv = +ds.prov; App.redraw(); this.renderTab(); } return;
      // The Journal window (ui-journal.js).
      case 'journal': this.openJournal(); return;
      case 'gstab': this.gs = Object.assign(this.gs || {}, { tab: ds.k }); Workspace.renderWindows(); return;
      case 'gspick': { const gs = this.gs || (this.gs = { tab: 'laws' }); gs.tab = 'laws'; gs.pick = ds.cat ? { cat: ds.cat, opt: ds.opt } : null; Workspace.renderWindows(); return; }
      case 'propose': { const r = proposeLaw(g, this.player(), ds.cat, ds.opt); this.track('law:' + ds.cat, r.ok); this.toast(r.msg, r.ok ? 'good' : 'bad'); if (r.ok) this.lawPick = null; App.afterAction(); return; }
      case 'price': this.priceDialog(ds.f); return;
      case 'ig': { const r = igAction(g, ds.f, ds.a); this.track('ig:' + ds.a, r.ok); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'referendum': { const r = holdReferendum(g, this.player(), ds.cat, ds.opt); this.track('referendum', r.ok); this.toast(r.msg, r.ok && r.passed ? 'good' : 'bad'); if (r.ok) this.lawPick = null; App.afterAction(); return; }
      case 'press': { const r = pressAction(g, +ds.i, ds.a); this.track('press:' + ds.a, r.ok); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'posture': { const r = setPosture(g, +ds.war, ds.p); this.toast(r.msg, r.ok ? 'info' : 'bad'); App.afterAction(); return; }
      case 'mobilize': { const r = setMobilized(g, this.player(), ds.on === '1'); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'default': { const pc = this.player(); const r = pc.debt && pc.debt.crisis > 0 ? answerDebtCrisis(g, pc, 'default') : playerDefault(g); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'refaid': { const r = setRefugeeAid(g, this.player(), ds.k, ds.v === 'auto' ? null : ds.k === 'refAidKind' ? ds.v : ds.v === '1'); this.toast(r.msg, r.ok ? 'info' : 'bad'); App.afterAction(); return; }
      case 'refstance': { const r = setRefugeeStance(g, this.player(), ds.s); this.toast(r.msg, r.ok ? 'info' : 'bad'); App.afterAction(); return; }
      case 'removal': {
        const pc = this.player(), pv = removalPreview(g, pc, ds.k, g.world.provinces[+ds.p], +ds.cu);
        // Asked in the game's own dialog (not the browser's), which also pauses the clock while it is open.
        const kind = REMOVAL_KINDS[ds.k].name, k = ds.k, pid = +ds.p, cu = +ds.cu;
        this.openModal({
          title: `${esc(kind)}?`, row: true,
          body: `<p>${esc(kind)} ${fmtPopPlain(pv.n)} ${esc(cultureName(g, cu))} people from ${esc(g.world.provinces[pid].name)}? About ${fmtPopPlain(pv.dead)} would die.</p><p class="small">${removalMen(pv.force)} would be put to it, paid ${fmtMoney(pv.pay)} a month; our hold on the province is ${Math.round(pv.force.control)}. At that pace it takes about ${pv.months} month${pv.months === 1 ? '' : 's'}, and the world will watch it happen. Some will flee ahead of them, some will hide, some may fight, and officers may refuse.</p><p class="bad small">What is done cannot be undone.</p>`,
          buttons: [{ label: 'Cancel' }, { label: esc(kind), cls: 'danger', fn: () => { const r = forcedRemoval(g, pc, k, pid, cu); this.toast(r.msg, 'bad'); App.afterAction(); } }],
        });
        return;
      }
      case 'haltremoval': { const r = haltRemoval(g, this.player()); this.toast(r.msg, r.ok ? 'info' : 'bad'); App.afterAction(); return; }
      case 'haltcrackdown': { const r = haltCrackdown(g); this.toast(r.msg, r.ok ? 'info' : 'bad'); App.afterAction(); return; }
      case 'haltpurge': { const r = haltPurge(g); this.toast(r.msg, r.ok ? 'info' : 'bad'); App.afterAction(); return; }
      case 'famrelief': { const r = setFamineRelief(g, this.player(), ds.s); this.toast(r.msg, r.ok ? 'info' : 'bad'); App.afterAction(); return; }
      case 'leavegold': { const r = playerLeaveGold(g); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'bankrescue': this.bankRescueDialog(); return;
      case 'firmrescue': this.firmRescueDialog(+ds.id); return;
      case 'currencyrun': this.currencyRunDialog(); return;
      case 'debtcrisis': this.debtCrisisDialog(); return;
      case 'paycrisis': this.payCrisisDialog(); return;
      case 'monetize': setMonetize(g); this.renderTab(); return;
      case 'pieslice': this.pickPieSlice(ds.chart, ds.k); return;
      case 'tradegood':
      case 'piegood': this.pieGood = this.pieGood === +ds.gi ? null : +ds.gi; this.renderTab(); return;
      case 'budgetact': { const r = budgetAction(g, ds.a, ds.p); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'lawact': { const r = lawAction(g, ds.a, ds.p); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      // The Business page (ui-business.js): open a firm's card; show a firm's works on the Ownership map.
      case 'firm': {
        this.bizPick = ds.id === '' ? null : +ds.id;
        if (ds.open && this.tab !== 'business') { this.tab = 'business'; $('#tab-body').scrollTop = 0; }
        this.renderTab();
        return;
      }
      case 'firmact': { const r = firmAction(g, ds.a, +ds.id); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'firmmap': {
        this.bizPick = +ds.id;
        this.selProv = +ds.prov;
        this.mapMode = 'ownership'; this.mapModeManual = true;
        App.redraw(); this.renderMapModes(); this.renderTab();
        return;
      }
      case 'ledger': this.ledger = Object.assign(this.ledger || {}, { [ds.k]: ds.v }); this.renderTab(); return;
      case 'newsmine': this.newsMine = !this.newsMine; this.renderTab(); return;
      case 'policyreset': { const c = this.player(), R = this._policyRef; if (c && R && R.g === g && R.id === c.id) { resetPolicy(g, R.policy); this.renderTab(); } return; }
      case 'paper': this.paperIdx = Math.max(0, (this.paperIdx || 0) + (+ds.d)); this.renderTab(); return;
      case 'yearpaper': this.openYearPaper(+ds.m, false); return;
      case 'historybook': this.showHistoryBookModal(ds.scope || 'nation'); return;
      case 'dom': { const r = performDomestic(g, ds.id); this.track('dom:' + ds.id, r.ok); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'regime': this.showRegimeModal(); return;
      case 'regimeact': { const r = performRegimeAction(g, ds.id); this.track('regime:' + ds.id, r.ok); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'appoint': this.showAppointModal(ds.post); return;
      case 'move': { const r = movementAction(g, ds.k, ds.a); this.track('move:' + ds.a, r.ok); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'researchauto': setAutoResearch(g); this.renderTab(); return;
      case 'studyabroad': setStudyAbroad(g); this.renderTab(); return;
      case 'queueresearch': { const r = queueResearch(g, ds.id); this.toast(r.msg, r.ok ? 'good' : 'bad'); this.renderTab(); return; }
      case 'unqueueresearch': { const r = unqueueResearch(g, ds.id); this.toast(r.msg, 'info'); this.renderTab(); return; }
      case 'research': { const r = setResearch(g, ds.id); this.track('research:' + ds.id, r.ok); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'peace': this.showPeaceModal(+ds.war); return;
      case 'treaty': { const r = treatyAction(g, +ds.id, ds.a); this.track('treaty:' + ds.a, r.ok); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'warscreen': this.showWarScreen(+ds.war, ds.past === '1'); return;
      case 'dismiss': { const r = dismissMinister(g, ds.post); this.toast(r.msg, r.ok ? 'info' : 'bad'); App.afterAction(); return; }
      case 'char': { const r = characterAction(g, ds.a, +ds.id); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'figure': { const r = figureAction(g, +ds.id, ds.a); this.track('figure:' + ds.a, r.ok); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'buildat': { const scope = (this._actSrc && this._actSrc.closest('.ws-body, #tab-body')) || document; const pvEl = scope.querySelector('#build-p, [data-ws-id="build-p"]') || $('#build-p'); const t = this.buildT || BUILDING_KEYS[0], pv = pvEl ? pvEl.value : ''; const r = orderBuilding(g, t, pv === '' ? null : pv); this.track('build:' + t, r.ok); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'qup': case 'qdown': moveQueued(g, ds.id, act === 'qup' ? -1 : 1); this.renderTab(); return;
      case 'qcancel': { const r = cancelQueued(g, ds.id); this.toast(r.msg, r.ok ? 'good' : 'bad'); this.renderTab(); return; }
      case 'pcancel': { const r = cancelProject(g, ds.i); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'build': { const r = orderBuilding(g, ds.t); this.track('build:' + ds.t, r.ok); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'nat': { const r = nationalizeSector(g, this.player(), ds.t, false); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'priv': { const r = privatizeSector(g, this.player(), ds.t); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'sub': { const r = toggleSectorSubsidy(g, this.player(), ds.t); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'stockbuy': { const r = toggleStockpile(g, this.player(), ds.g); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'stockrel': { const r = releaseStockpile(g, this.player(), ds.g); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'exban': { const r = toggleExportBan(g, this.player(), ds.g); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'autoinvest': setAutoInvest(g); this.renderTab(); return;
      case 'empire': { const r = performEmpire(g, ds.id, +ds.target); this.track('empire:' + ds.id, r.ok); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'release': this.showReleaseModal(+ds.core); return;
      case 'coalition': { const r = coalitionAction(g, ds.p, ds.a); this.track('coalition:' + ds.a, r.ok); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'expedition': { const r = sendExpedition(g, +ds.prov, ds.size); this.track('expedition:' + ds.size, r.ok); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'reinforcegarrison': { const r = reinforceGarrison(g, +ds.prov); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'colonypolicy': { const r = colonyPolicy(g, +ds.prov, ds.what, ds.val); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'recallgarrison': { const r = withdrawGarrison(g, +ds.prov, +ds.share); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'pointlines': { const r = pointLines(g, ds.prov === '' || ds.prov == null ? -1 : +ds.prov); this.track('pointlines', r.ok); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'ordership': { const r = orderShips(g, +ds.n || 1); this.track('ordership', r.ok); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'buildline': { const r = orderLine(g, ds.kind, +ds.prov); this.track('buildline:' + ds.kind, r.ok); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'designate': { const r = setDesignation(g, +ds.prov, ds.key || null); this.track('designate:' + (ds.key || 'none'), r.ok); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'closeprov': this.selProv = null; this.renderTab(); return;
      // A shortage marker on the map (mapside.js): the Trade page on that good.
      case 'mstrade': this.tab = 'trade'; this.pieGood = +ds.gi; $('#tab-body').scrollTop = 0; this.renderTab(); return;
      case 'separatism': { const r = separatismAction(g, ds.key, ds.a); this.track('separatism:' + ds.a, r.ok); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'federal': { const r = ds.a === 'federate' ? playerFederate(g, +ds.bloc) : federalAction(g, ds.a); this.track('federal:' + ds.a, r.ok); this.toast(r.msg, r.ok ? 'good' : 'bad'); App.afterAction(); return; }
      case 'bloc': {
        const scope = (this._actSrc && this._actSrc.closest('.ws-body, #tab-body')) || document;
        const pick = id => scope.querySelector('#' + id + ', [data-ws-id="' + id + '"]') || document.querySelector('#' + id);
        let r;
        if (ds.a === 'found') { const sel = pick('found-partner-' + ds.type); r = playerFoundBloc(g, ds.type, sel ? +sel.value : -1); }
        else if (ds.a === 'invite') { const sel = pick('invite-' + ds.bloc); r = playerInvite(g, +ds.bloc, sel ? +sel.value : -1); }
        else if (ds.a === 'apply') r = playerApply(g, +ds.bloc);
        else if (ds.a === 'leave') r = playerLeave(g, +ds.bloc);
        else if (ds.a === 'expel') r = playerExpel(g, +ds.bloc, +ds.target);
        this.track('bloc:' + ds.a, r && r.ok);
        if (r) this.toast(r.msg, r.ok ? 'good' : 'bad');
        App.afterAction();
        return;
      }
      case 'tradeact': {
        const r = performTradeAction(g, ds.id, +ds.target, ds.g);
        this.track('trade:' + ds.id, r.ok);
        this.toast(r.msg, r.ok ? 'good' : 'bad');
        App.afterAction();
        return;
      }
      case 'diplo': {
        if (ds.id === 'war') { this.confirmWar(+ds.target); return; }
        if (ds.id === 'peace') { const w = warBetween(g, g.player, +ds.target); if (w) this.showPeaceModal(w.id); return; }
        const r = performDiplo(g, ds.id, +ds.target);
        this.track('diplo:' + ds.id, r.ok);
        this.toast(r.msg, r.ok ? 'good' : 'bad');
        App.afterAction();
        return;
      }
      default:
    }
  },

  onMapMove(e) {
    const g = App.game;
    const tip = $('#map-tooltip');
    if (!g) return;
    if (this.mapMode === 'trade' || this.mapMode === 'capital') {
      const wr = $('#map-wrap').getBoundingClientRect();
      const s = this.mapMode === 'trade'
        ? this.tradeLineAt(e.clientX - wr.left, e.clientY - wr.top)
        : this.capitalLineAt(e.clientX - wr.left, e.clientY - wr.top);
      if (s) {
        tip.innerHTML = this.mapMode === 'trade' ? this.tradeTipHtml(s.p) : this.capitalTipHtml(s.p);
        this.updateLegendHover(null);
        let x = e.clientX - wr.left + 14, y = e.clientY - wr.top + 14;
        tip.classList.remove('hidden');
        if (x + tip.offsetWidth > wr.width - 8) x = e.clientX - wr.left - tip.offsetWidth - 14;
        if (y + tip.offsetHeight > wr.height - 8) y = e.clientY - wr.top - tip.offsetHeight - 14;
        tip.style.left = x + 'px'; tip.style.top = y + 'px';
        return;
      }
    }
    const p = App.renderer.provinceAt(e.clientX, e.clientY);
    if (p < 0) { tip.classList.add('hidden'); this.updateLegendHover(null); return; }
    const pr = g.world.provinces[p], c = g.countries[pr.owner];
    if (!c) { this.unclaimedTip(tip, e, pr, g); return; }
    this.updateLegendHover(pr, c, g);
    const me = this.player();
    let rel = '';
    if (me && c.id !== me.id) {
      const r = relation(g, me.id, c.id);
      rel = `<br>Relations: <span class="${r < 0 ? 'bad' : 'good'}">${Math.round(r)}</span>${atWarWith(g, me.id, c.id) ? ' <span class="bad">· AT WAR</span>' : ''}`;
    }
    if (pr.occ != null && g.countries[pr.occ]) rel += `<br><span class="bad">Occupied by ${esc(g.countries[pr.occ].name)}</span>`;
    if (this.mapMode === 'reach' && pr._control != null && typeof controlWhyText === 'function') {
      // The Control map mode: the province's control and its breakdown, any nation's (control.js).
      const parts = controlWhyText(g, c, pr).slice(0, 4).map(x => esc(x.text) + (x.pts != null ? ` <b>${x.pts}</b>` : '')).join('<br>');
      rel += `<br>Control <b style="color:${statColor(pr._control)}">${Math.round(pr._control)}%</b> · ${pct(provReach(pr))} of taxes collected${pr._control < CONTROL.FULL - 0.5 && typeof provDraft === 'function' ? ` · ${pct(provDraft(pr))} of its men can be called up` : ''}${parts ? `<br><span class="muted small">${parts}</span>` : ''}`;
      // Slipping: how far below its level of the last year, and what has grown (the red-ringed marks).
      const fall = typeof controlFall === 'function' ? controlFall(pr) : 0;
      if (fall >= CONTROL.SLIP) { const grown = controlFallText(pr, 2); rel += `<br><span class="bad">Slipping: down ${Math.round(fall)} from the last year</span>${grown.length ? `<span class="muted small">: ${esc(grown.join(', '))}</span>` : ''}`; }
    }
    if (this.mapMode === 'spheres' && typeof sphereRecord === 'function') {
      // The Spheres map mode: whose sphere the nation is in, and the ties behind the strongest influences on it.
      const rec = sphereRecord(g, c.id), cl = sphereOf(g, c.id);
      if (rec) rel += `<br>In the sphere of <b>${esc(g.countries[rec.by].name)}</b>${rec.formal ? ` (its ${SUBJECT_TYPES[c.subjectType] ? SUBJECT_TYPES[c.subjectType].name.toLowerCase() : 'subject'})` : rec.weak ? ' <span class="warn">(slipping away)</span>' : ''}`;
      else rel += '<br><span class="muted">In no power\'s sphere</span>';
      if (cl.length) rel += `<br>${isGreatPower(g, c.id) ? '★ Great power · ' : ''}${cl.length} in its sphere: ${cl.slice(0, 5).map(id => esc(g.countries[id].name)).join(', ')}${cl.length > 5 ? '…' : ''}`;
      else if (isGreatPower(g, c.id)) rel += '<br>★ Great power';
      if (!rec || !rec.formal) for (const x of influencesOver(g, c.id).slice(0, 2)) rel += `<br><span class="small">${esc(g.countries[x.id].name)} ${Math.round(x.inf.total)}: <span class="muted">${sphereBreakdownText(x.inf)}</span></span>`;
    }
    if (this.mapMode === 'wars') {
      const ws = warsOf(g, c.id);
      rel += ws.length ? ws.map(w => `<br><span class="bad">⚔ ${esc(w.name)}:</span> against ${(w.a.includes(c.id) ? w.b : w.a).filter(id => g.countries[id] && g.countries[id].alive).map(id => esc(g.countries[id].name)).join(', ')}`).join('') : '<br><span class="muted">At peace</span>';
    }
    rel += `<br><span class="muted">Terrain: ${(pr.rough || 0) > 0.55 ? 'mountains' : (pr.rough || 0) > 0.3 ? 'hills' : 'lowlands'} (defense +${Math.round((pr.rough || 0.3) * 90)}%)</span>`;
    const occ = occupationFactor(g, pr);
    const coreNote = occ > 0 ? ` <span class="bad">· occupied (${Math.round(occ * 60)} mo left)</span>` : pr.core !== undefined && pr.core !== pr.owner ? ' <span class="warn">· non-core</span>' : '';
    const subjNote = c.overlord != null ? `<br><span class="warn">${SUBJECT_TYPES[c.subjectType].name} of ${esc(g.countries[c.overlord].name)}</span>` : '';
    tip.innerHTML = `<b>${esc(pr.name)}</b>${pr.id === c.capital ? ' <span class="warn">★ capital</span>' : ''} <span class="muted">· ${fmtPop(pr.pop)}</span>${coreNote}<br>
      ${swatch(c)} ${esc(formalName(c))}${subjNote}<br><span class="muted">${GOVS[c.gov].name} · ${esc(leaderLine(c))}</span><br>
      Stability <b style="color:${statColor(c.stability)}">${Math.round(c.stability)}</b> · Approval ${Math.round(c.approval)}${rel}
      <br><span class="muted">Living standard ${provinceSol(pr).toFixed(0)} · unrest ${Math.round(provinceUnrest(g, pr))} · literacy ${pct(pr.lit)} · peasants ${pct(pr.pops.peasants / Math.max(1, pr.pop))}</span>
      ${pr.buildings.length ? '<br><span class="muted">' + pr.buildings.slice().sort((a, b) => b.level - a.level).slice(0, 3).map(b => esc(BUILDINGS[b.t].name) + ' ' + b.level).join(', ') + '</span>' : ''}
      ${Object.entries(pr.res).filter(([, v]) => v > 0 && v !== undefined).length ? '<br><span class="muted small">Resources: ' + Object.entries(pr.res).filter(([, v]) => v > 0).map(([k, v]) => RES_INFO[k] + ' ' + v).join(', ') + '</span>' : ''}`;
    const wrap = $('#map-wrap').getBoundingClientRect();
    let x = e.clientX - wrap.left + 14, y = e.clientY - wrap.top + 14;
    tip.classList.remove('hidden');
    if (x + tip.offsetWidth > wrap.width - 8) x = e.clientX - wrap.left - tip.offsetWidth - 14;
    if (y + tip.offsetHeight > wrap.height - 8) y = e.clientY - wrap.top - tip.offsetHeight - 14;
    tip.style.left = x + 'px';
    tip.style.top = y + 'px';
  },

  // Hovering land no nation holds (owner -1): its name, people, faiths, terrain and resources.
  unclaimedTip(tip, e, pr, g) {
    this.updateLegendHover(null);
    if (typeof ensurePeoples === 'function') ensurePeoples(g);
    const top = (o, name) => Object.entries(o || {}).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k, v]) => `${esc(name(g, +k).replace(/^the /, 'The '))} ${pct(v)}`).join(', ');
    const rough = pr.rough || 0;
    const res = Object.entries(pr.res || {}).filter(([, v]) => v > 0);
    tip.innerHTML = `<b>${esc(pr.name)}</b> <span class="muted">· ${fmtPop(pr.pop)}</span><br><span class="swatch" style="background:rgb(${UNCLAIMED_RGB.join(',')})"></span> Unclaimed land <span class="muted">· no nation holds it</span>
      ${pr.cult ? `<br><span class="muted">Peoples: ${top(pr.cult, cultureName)}${pr.rel ? ` · faiths: ${top(pr.rel, faithName)}` : ''}</span>` : ''}
      <br><span class="muted">Terrain: ${rough > 0.55 ? 'mountains' : rough > 0.3 ? 'hills' : 'lowlands'} (defense +${Math.round((pr.rough || 0.3) * 90)}%)</span>
      ${res.length ? '<br><span class="muted small">Resources: ' + res.map(([k, v]) => RES_INFO[k] + ' ' + v).join(', ') + '</span>' : ''}`;
    const wrap = $('#map-wrap').getBoundingClientRect();
    let x = e.clientX - wrap.left + 14, y = e.clientY - wrap.top + 14;
    tip.classList.remove('hidden');
    if (x + tip.offsetWidth > wrap.width - 8) x = e.clientX - wrap.left - tip.offsetWidth - 14;
    if (y + tip.offsetHeight > wrap.height - 8) y = e.clientY - wrap.top - tip.offsetHeight - 14;
    tip.style.left = x + 'px';
    tip.style.top = y + 'px';
  },

  onMapClick(e) {
    const g = App.game;
    if (!g || this.suppressClick) return;
    const p = App.renderer.provinceAt(e.clientX, e.clientY);
    // Wide screens: what was clicked opens in the panel on the left; empty sea closes it (mapside.js).
    if (typeof MapSide !== 'undefined' && MapSide.enabled()) {
      MapSide.closePop();
      if (p < 0) MapSide.close(); else MapSide.openProvince(p);
      return;
    }
    if (p < 0) { this.selProv = null; this.select(null); return; }
    const owner = g.world.provinces[p].owner;
    // Unclaimed land has no nation to open: clear the selection and keep the current tab.
    if (owner < 0) { this.selProv = null; this.select(null); return; }
    this.selProv = p;
    if (!this.choosing) this.tab = owner === g.player ? 'overview' : 'diplomacy';
    this.select(owner === g.player && !this.choosing ? null : owner);
  },



  modalOpen() { return this.modals.length > 0; },

  openModal(o) {
    const back = document.createElement('div');
    back.className = 'backdrop' + (o.backdropCls ? ' ' + o.backdropCls : '');
    back.innerHTML = `<div class="modal ${o.wide ? 'wide' : ''} ${o.cls || ''}">${o.art ? `<div class="modal-art">${o.art}</div>` : ''}<div class="modal-head">${o.kicker ? `<div class="kicker">${o.kicker}</div>` : ''}<h2>${o.title}</h2></div><div class="modal-body">${o.body || ''}</div><div class="modal-foot ${o.row ? 'row' : ''}"></div></div>`;
    const foot = back.querySelector('.modal-foot');
    for (const b of o.buttons || [{ label: 'Close' }]) {
      const el = document.createElement('button');
      el.className = b.cls || '';
      el.innerHTML = b.label;
      el.disabled = !!b.disabled;
      if (b.title) el.title = b.title;
      el.addEventListener('click', () => {
        const keep = b.fn ? b.fn() : false;
        // A decision taken is stamped as its dialog goes (inkfx.js).
        if (keep !== true && /(^|\s)opt(\s|$)/.test(b.cls || '') && typeof InkFx !== 'undefined') InkFx.stamp(back, el);
        if (keep !== true) this.closeModal(back);
      });
      foot.appendChild(el);
    }
    if (o.dismiss) {
      back.dataset.dismiss = '1';
      back.addEventListener('click', e => { if (e.target === back) this.closeModal(back); });
    }
    $('#modal-root').appendChild(back);
    this.modals.push(back);
    if (o.onOpen) o.onOpen(back);
    return back;
  },

  closeAllModals() { for (const m of this.modals.slice()) m.remove(); this.modals = []; },

  closeModal(el) {
    if (!el) return;
    el.remove();
    this.modals = this.modals.filter(m => m !== el);
    if (!this.modals.length && App.game) App.afterAction();
  },

  toast(text, kind) {
    if (!text) return;
    const root = $('#toast-root');
    const el = document.createElement('div');
    el.className = 'toast ' + (kind || '');
    el.textContent = text;
    root.appendChild(el);
    while (root.children.length > 5) root.firstChild.remove();
    setTimeout(() => el.remove(), 5000);
  },

  processPending() {
    const g = App.game;
    // The player's big moments, from the chronicle (js/vignettes.js): they play over whatever comes next.
    if (g && typeof Vignettes !== 'undefined') Vignettes.check(g);
    if (!g || this.modalOpen()) return;
    const { toasts, next } = takePending(g);
    for (const t of toasts) this.toast(t.text, t.kind);
    if (!next) { this.yearEdition(); return; }
    this.showPending(next);
  },

  // On the first of January, once the month's other news is dealt with: the newspaper's
  // review of the year just ended (newspaper.js). Not in the campaign; the player can turn it off.
  yearEdition() {
    const g = App.game;
    if (!g || g.player < 0 || this.choosing || g.campaign || g.month <= 0 || g.month % 12 !== 0 || this._yearShown === g.month) return;
    this._yearShown = g.month;
    let off = false;
    try { off = localStorage.getItem('twaisb-year-paper') === 'off'; } catch (e) { /* storage unavailable */ }
    const c = g.countries[g.player];
    if (off || !c || !c.alive) return;
    this.openYearPaper(g.month, true);
  },

  // The year in review for the year ending before the January `month`: on its own each January
  // (auto), or from the News tab, for this year or an earlier one.
  openYearPaper(month, auto) {
    const g = App.game, c = this.player();
    if (!g || !c) return;
    const P = yearEdition(g, c.id, month);
    if (!P.lead) { if (!auto) this.toast('No news from that year.', 'info'); return; }
    const year = g.startYear + Math.floor(P.from / 12);
    let off = false;
    try { off = localStorage.getItem('twaisb-year-paper') === 'off'; } catch (e) { /* storage unavailable */ }
    const store = v => () => { try { if (v) localStorage.setItem('twaisb-year-paper', 'off'); else localStorage.removeItem('twaisb-year-paper'); } catch (e) { /* storage unavailable */ } };
    this.openModal({
      wide: true, cls: 'paper', kicker: `The year in review · ${year}`, title: esc(P.title),
      body: this.yearPaperHtml(c, g, P, year),
      buttons: auto ? [
        { label: 'On to ' + (year + 1), cls: 'primary' },
        { label: 'No more yearly editions', title: 'The monthly front page stays in the News tab, with a button for each year in review.', fn: store(true) },
      ] : [
        { label: 'Close', cls: 'primary' },
        off ? { label: 'Open it every January', fn: store(false) } : { label: 'Don\'t open it every January', fn: store(true) },
      ],
    });
  },
};
