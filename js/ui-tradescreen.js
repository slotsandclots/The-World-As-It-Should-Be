'use strict';
// The trade screen: everything we buy and sell abroad on one wide window, in charts, after the politics
// and economy screens (ui-govscreen.js, ui-econscreen.js). Left: the headline figures with their trend,
// the tariff slider, what makes the market open or closed, and our partners. Right: an overview (balance
// over time, exports and imports by good as a butterfly chart, the shortages and what to do about them),
// every good as a tile, and every partner as a row of bars. Read-only: its buttons are the Trade page's own.

const tsAmt = v => v >= 5e-5 ? fmtFlow(v) : '';

Object.assign(UI, {
  openTradeScreen() {
    if (typeof Workspace === 'undefined') { this.tab = 'trade'; this.renderTab(); return; }
    const vw = window.innerWidth, vh = window.innerHeight;
    const w = Math.min(1060, vw - 40), h = Math.min(700, vh - 90);
    Workspace.openWindow('tradescreen', null, null, { x: Math.max(12, Math.round((vw - w) / 2) - 200), y: 70, w, h });
  },

  viewTradeScreen(c, g) {
    const ts = this.ts || (this.ts = { tab: 'overview', gi: null });
    const t = (k, label) => `<button class="${ts.tab === k ? 'active' : ''}" data-act="tstab" data-k="${k}">${label}</button>`;
    const T = tradeOf(g, c.id);
    const right = ts.tab === 'goods' ? this.tsGoodsHtml(c, g, T, ts) : ts.tab === 'partners' ? this.tsPartnersHtml(c, g, T) : this.tsOverviewHtml(c, g, T);
    return `<div class="gs">${this.tsLeftHtml(c, g, T)}<div class="gs-right"><div class="gs-tabs">${t('overview', 'Overview')}${t('goods', 'Goods')}${t('partners', 'Partners')}</div>${right}</div></div>`;
  },

  tsLeftHtml(c, g, T) {
    const E = c.econ, O = opennessParts(g, c), H = c.hist || {};
    const kpi = (k, v, cls, arr, col, tip) => `<div class="es-kpi"${tip ? ` title="${esc(tip)}"` : ''}><small>${k}</small><b class="${cls || ''}">${v}</b>${arr ? spark(arr.filter(x => x != null), col) : ''}</div>`;
    let h = `<div class="gs-left"><div class="gs-box gs-head"><div class="gs-title">Trade</div><div class="es-kpis">
      ${kpi('Exports', fmtFlow(T.out) + '/mo', 'good', null, null, '12-month average at world prices')}${kpi('Imports', fmtFlow(T.in) + '/mo', 'warn', null, null, '12-month average at world prices')}
      ${kpi('Balance', fmtMoney(E.tradeBalance) + '/mo', E.tradeBalance < 0 ? 'bad' : 'good', H.tradeBalance, '#5b8cc8')}${kpi('Openness', pct(E.tau), '', null, null, 'Share of a shortfall that can be bought abroad')}
      ${kpi('Tariff income', fmtFlow(E.tariffRev) + '/mo')}${kpi('Agreements', String(c.trade.length))}</div></div>`;
    h += `<div class="gs-box es-sliders"><div class="gs-sub">Our tariff</div>${this.policySlidersHtml(c, g, ['tariff'])}<div class="small muted">${esc(tariffAnswerText(c))}</div></div>`;
    // What opens or closes our market, as bars about zero.
    const M = Math.max(0.05, ...O.parts.map(([, v]) => Math.abs(v)));
    h += `<div class="gs-box"><div class="gs-sub">What sets our openness (${pct(O.tau)})</div><div class="ts-div">${O.parts.map(([l, v]) => `<div class="ts-div-row"><span class="es-bar-lbl" title="${esc(l)}">${esc(l)}</span><span class="ts-div-track"><i class="${v < 0 ? 'neg' : 'pos'}" style="${v < 0 ? 'right:50%' : 'left:50%'};width:${(Math.abs(v) / M * 50).toFixed(1)}%"></i></span><span class="es-bar-val ${v < 0 ? 'bad' : 'good'}">${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)}</span></div>`).join('')}</div>
      ${O.worldWar ? `<p class="small warn" style="margin:4px 0 0">Shipping is disrupted by the ${esc(O.worldWar.name)}.</p>` : ''}</div>`;
    h += this.tsEmbargoHtml(c, g);
    h += `<div class="gs-box">${this.donutHtml('ts-partners', pieTrade(g, c), { title: 'Trade by partner' })}</div>`;
    return h + '</div>';
  },

  // Embargo, ask-the-bloc and lift buttons for one good and one nation (embargo.js), greyed with the reason.
  embargoBtns(c, g, t, gk) {
    if (typeof tradeActionList !== 'function' || !t || !t.alive || t.id === c.id) return '';
    const label = { embargo: 'Embargo', askBloc: 'Ask bloc', lift: 'Lift' };
    return tradeActionList(g, c, t, gk).map(({ a, reason }) => `<button class="micro ${a.id === 'embargo' ? 'danger' : ''}" data-act="tradeact" data-id="${a.id}" data-target="${t.id}" data-g="${gk}" ${reason ? 'disabled' : ''} title="${esc(actionText(a.desc, g, c, { t, g: gk }) + (reason ? ' (' + reason + ')' : ''))}">${label[a.id] || esc(a.name)}</button>`).join(' ');
  },

  // What we embargo, what is embargoed against us and the price it costs us, and the blockades we hold or suffer.
  tsEmbargoHtml(c, g) {
    if (typeof embargoView !== 'function') return '';
    const V = embargoView(g, c), W = g.worldMarket, nm = id => g.countries[id] ? `${swatch(g.countries[id])} ${esc(g.countries[id].name)}` : '?';
    const year = m => g.startYear + Math.floor(m / RHYTHM.YEAR), good = gk => `${goodIcon(gk, 13)} ${esc(GOODS[gk].name)}`;
    let h = `<div class="gs-box" data-card="ts-embargo"><div class="gs-sub">Embargoes and blockades</div>`;
    if (!V.mine.length && !V.theirs.length && !V.blockades.length) return h + `<p class="small muted">None. To cut a rival off from a good it buys from us, use Embargo beside it on the Goods tab (who depends on us) or on its Diplomacy card.</p></div>`;
    for (const e of V.mine) h += `<div class="es-row small"><span>${good(e.g)} ${e.dir === 'buy' ? 'from' : 'to'} ${nm(e.on)}${e.bloc != null ? ` <span class="muted">(with ${esc(g.countries[e.bloc] ? g.countries[e.bloc].name : '?')})</span>` : ''}</span><span>${e.dir === 'sell' && e.v0 > 0 ? `<span class="warn" title="What our merchants sold them a month when it began: that market is closed to them">−${fmtFlow(e.v0)}/mo</span> ` : ''}${this.embargoBtns(c, g, g.countries[e.on], e.g)}</span></div>`;
    for (const e of V.theirs) {
      const ratio = W && W.prices[e.g] > 0 ? c.econ.prices[e.g] / W.prices[e.g] : 1;
      h += `<div class="es-row small" title="Since ${year(e.m)}. Our buyers lack ${pct(e.gap)} of what the open world would sell us; the price at home is ${ratio.toFixed(2)}× the world's."><span class="bad">${good(e.g)} cut off by ${nm(e.by)}</span><span>${e.gap > 0.01 ? `${pct(e.gap)} short · ` : ''}price ${ratio.toFixed(2)}× world</span></div>`;
    }
    for (const b of V.blockades) {
      if (b.on === c.id) h += `<p class="small bad" style="margin:3px 0 0">${b.by.map(nm).join(', ')} blockade our ports: ${Math.round(b.t * 100)}% of our sea trade is stopped${b.land.length ? `; overland we still reach ${b.land.slice(0, 4).map(nm).join(', ')}${b.land.length > 4 ? '…' : ''}` : ' and no land route is open'}.</p>`;
      else h += `<p class="small good" style="margin:3px 0 0">We blockade ${nm(b.on)}: ${Math.round(b.t * 100)}% of its sea trade stopped${b.via && b.via.length ? `, at ${esc(b.via.join(', '))}` : ''}.</p>`;
    }
    return h + `<p class="small muted gs-legend">An embargo stops our merchants selling them the good; they buy it elsewhere at a higher price or go without. A blockade is held at war by the side stronger at sea (harbours and the arms it takes delivery of).</p></div>`;
  },

  tsOverviewHtml(c, g, T) {
    const E = c.econ, H = c.hist || {};
    const pts = arr => (arr || []).map((v, i) => [g.month - (arr.length - 1 - i), v]);
    let h = `<div class="es-charts"><div class="gs-box es-chart"><div class="gs-sub">Trade balance (a month)</div>${lineChart([{ pts: pts(H.tradeBalance), color: '#5b8cc8', label: 'Trade balance' }], { h: 130, zero: true, fmt: v => fmtMoney(v) })}</div>`;
    // Shortages and what to do about each.
    const short = shortGoods(g, c), L = tradeLevers(g, c);
    h += `<div class="gs-box"><div class="gs-sub">Shortages (${short.length})</div>`;
    if (!short.length) h += '<p class="small muted">Every good is in supply.</p>';
    for (const s of short.slice(0, 6)) {
      const b = L.builds.find(x => x.gi === s.gi), gk = GOOD_KEYS[s.gi];
      h += `<div class="ts-short"><div class="es-row"><a href="#" data-act="tsgood" data-gi="${s.gi}">${goodIcon(gk, 15)} <b>${esc(GOODS[gk].name)}</b></a><span class="bad">${pct(s.met)} met</span></div>
        <span class="es-bar-track"><i class="hi" style="width:${(s.met * 100).toFixed(0)}%"></i></span>
        <div class="small muted">${s.causes.slice(0, 1).map(x => esc(x.text)).join('')}</div>${b ? `<button class="micro" data-act="build" data-t="${b.t}" ${b.why ? `disabled title="${esc(b.why)}"` : ''}>Build ${esc(BUILDINGS[b.t].name)}</button>` : ''}</div>`;
    }
    if (short.length > 6) h += `<p class="small muted">${short.length - 6} more on the Goods tab.</p>`;
    h += '</div></div>';
    // Exports and imports by good, as a butterfly: imports to the left, exports to the right.
    const rows = GOOD_KEYS.map((gk, gi) => ({ gi, ex: T.goodsOut[gi] || 0, im: T.goodsIn[gi] || 0 })).filter(r => r.ex || r.im).sort((a, b) => (b.ex - b.im) - (a.ex - a.im));
    const M = Math.max(1e-9, ...rows.map(r => Math.max(r.ex, r.im)));
    h += `<div class="gs-box" style="margin-top:8px"><div class="gs-sub">What we buy and sell, by good (a month)</div>`;
    if (!rows.length) h += '<p class="small muted">We have not traded yet.</p>';
    else h += `<div class="ts-fly-head small muted"><span>◀ we buy</span><span>we sell ▶</span></div><div class="ts-fly">${rows.map(r => `<div class="ts-fly-row" data-act="tsgood" data-gi="${r.gi}" title="${esc(GOODS[GOOD_KEYS[r.gi]].name)}: we sell ${fmtFlow(r.ex)}, buy ${fmtFlow(r.im)} a month">
        <span class="es-bar-val warn">${tsAmt(r.im)}</span><span class="ts-fly-l"><i style="width:${(r.im / M * 100).toFixed(1)}%"></i></span><span class="ts-fly-lbl">${esc(GOODS[GOOD_KEYS[r.gi]].name)}</span><span class="ts-fly-r"><i style="width:${(r.ex / M * 100).toFixed(1)}%"></i></span><span class="es-bar-val good" style="text-align:left">${tsAmt(r.ex)}</span></div>`).join('')}</div>`;
    return h + '</div>';
  },

  tsGoodsHtml(c, g, T, ts) {
    const E = c.econ, bans = E.exportBans || {};
    let h = '';
    if (ts.gi != null && GOOD_KEYS[ts.gi]) {
      const gi = ts.gi, gk = GOOD_KEYS[gi], causes = shortageCauses(g, c, gi), dep = dependentsOn(g, c.id, gi, 0.1);
      const charts = ['buy', 'sell'].map(s => this.donutHtml('ts-good-' + s, pieGoodTrade(g, c, gi, s))).filter(Boolean).join('');
      h += `<div class="gs-drawer"><div class="law-drawer-head"><span><b>${esc(GOODS[gk].name)}</b>: where it comes from and goes</span><a href="#" data-act="tsgood" data-gi="">Close ✕</a></div>
        ${charts ? `<div class="gs-pies">${charts}</div>` : '<p class="small muted">We have not traded it yet.</p>'}
        ${causes.length ? `<p class="small warn" style="margin:4px 0 0">Short (${pct(E.fulfill[gk])} met): ${causes.map(x => esc(x.text)).join(' ')}</p>` : ''}
        ${dep.length ? `<div class="small" style="margin:4px 0 0"><b>Who depends on us:</b> ${dep.slice(0, 6).map(([id, , s]) => `<div class="es-row"><span>${swatch(g.countries[id])} ${esc(g.countries[id].name)} ${pct(s)} of their imports</span><span>${LOCAL_GOODS[gk] ? '' : this.embargoBtns(c, g, g.countries[id], gk)}</span></div>`).join('')}</div>` : ''}</div>`;
    }
    const groups = {};
    GOOD_KEYS.forEach((gk, gi) => (groups[GOODS[gk].cat] = groups[GOODS[gk].cat] || []).push(gi));
    for (const cat in groups) {
      h += `<div class="gs-group"><div class="gs-group-title">${esc(cat)}</div><div class="es-tiles goods">`;
      for (const gi of groups[cat]) {
        const gk = GOOD_KEYS[gi], ex = T.goodsOut[gi] || 0, im = T.goodsIn[gi] || 0, f = E.fulfill[gk], top = goodPartners(g, c.id, gi).buy[0], banned = !!bans[gk];
        h += `<div class="es-tile${ts.gi === gi ? ' sel' : ''}"><div class="es-tile-head"><a href="#" data-act="tsgood" data-gi="${gi}">${goodIcon(gk, 15)} ${esc(GOODS[gk].name)}</a><span class="${f < 0.95 ? 'bad' : 'muted'}">met ${pct(f)}</span></div>
          <div class="es-row"><span class="good">▲ ${tsAmt(ex) || '—'}</span><span class="warn">▼ ${tsAmt(im) || '—'}</span></div>
          <div class="es-row small">${LOCAL_GOODS[gk] ? `<span class="muted">${gk === 'power' ? 'made at home: power cannot be shipped' : 'a service: done at home'}</span></div></div>` : `<span class="muted">${top ? `from ${esc(g.countries[top[0]].name)} ${pct(top[2])}` : 'no supplier'}</span><button class="micro ${banned ? 'danger' : ''}" data-act="exban" data-g="${gk}" title="${banned ? 'Lift the export ban' : 'Ban exports to keep it at home (business −2)'}">${banned ? 'Lift ban' : 'Ban'}</button></div></div>`}`;
      }
      h += '</div></div>';
    }
    return h + '<p class="small muted gs-legend">▲ sold abroad, ▼ bought, a month at world prices (12-month averages). Click a good for who we buy it from and sell it to.</p>';
  },

  tsPartnersHtml(c, g, T) {
    const ids = [...new Set([...Object.keys(T.to), ...Object.keys(T.from)])].map(Number).filter(id => g.countries[id]);
    const rows = ids.map(id => ({ id, out: (T.to[id] || {}).v || 0, inn: (T.from[id] || {}).v || 0 })).sort((a, b) => b.out + b.inn - a.out - a.inn);
    if (!rows.length) return '<p class="small muted">We trade with no one yet.</p>';
    const M = Math.max(1e-9, ...rows.map(r => Math.max(r.out, r.inn)));
    let h = `<div class="ts-fly-head small muted"><span>◀ we buy from them</span><span>we sell to them ▶</span></div><div class="ts-fly">`;
    for (const r of rows) {
      const t = g.countries[r.id], agree = c.trade.includes(r.id), rel = Math.round((c.relations && c.relations[r.id]) || 0);
      const emb = typeof embargoesBy === 'function' ? embargoesBy(g, c.id).filter(e => e.on === r.id).length + embargoesOn(g, c.id).filter(e => e.by === r.id).length : 0;
      const theirs = tradeOf(g, r.id), dep = theirs.in > 0 ? r.out / theirs.in : 0;
      h += `<div class="ts-fly-row partner" title="${esc(`${t.name}: relations ${rel}${agree ? ', trade agreement' : ''}; we are ${pct(dep)} of their imports, they are ${pct(r.inn / Math.max(1e-9, T.in))} of ours`)}">
        <span class="es-bar-val warn">${tsAmt(r.inn)}</span><span class="ts-fly-l"><i style="width:${(r.inn / M * 100).toFixed(1)}%"></i></span>
        <span class="ts-fly-lbl" data-act="select" data-id="${r.id}">${swatch(t)} ${esc(t.name)}${agree ? ' <span class="st-pill" title="Trade agreement: each side halves its tariff on the other\'s goods">TA</span>' : ''}${emb ? ` <span class="st-pill bad" title="${emb} embargo${emb > 1 ? 'es' : ''} between us (see Embargoes and blockades)">EMB</span>` : ''}</span>
        <span class="ts-fly-r"><i style="width:${(r.out / M * 100).toFixed(1)}%"></i></span><span class="es-bar-val good" style="text-align:left">${tsAmt(r.out)}</span></div>`;
    }
    return h + `</div><p class="small muted gs-legend">A month at world prices (12-month averages). TA: a trade agreement. EMB: an embargo between us. Hover a partner for relations and how much each side depends on the other; click a name to open it.</p>` + this.tsFreightHtml(c, g) + this.tsFleetHtml(c, g);
  },

  // Our merchant fleet (14o step 3, fleets.js): the ships, who owns them, what they carry, the yards, and the world's charter rate.
  tsFleetHtml(c, g) {
    if (typeof fleetView !== 'function') return '';
    const V = fleetView(g, c);
    if (!V) return '';
    const n = x => Math.round(x).toLocaleString('en-US');
    if (!V.on) return `<div class="gs-box" style="margin-top:8px"><div class="gs-sub">Our merchant fleet</div><p class="small muted">The ships of the world are being counted: for now our ports' own boats carry our sea trade.</p></div>`;
    const ships = V.ships >= 0.5 ? `${n(V.ships)} ship${Math.round(V.ships) === 1 ? '' : 's'} (${n(V.hulls)} tons of hold), crewed by about ${n(V.seamen)} seamen` : 'no ships of our own';
    const owners = V.hulls > 0 ? ` The state line owns ${pct(V.stateShare)} of them, our shipowners the rest.` : '';
    const own = V.own > 0 ? ` Each side of a sea lane carries half of it in its own ships if it has them: ours carry ${pct(V.ownShare)} of our half; foreign ships carry the rest, paid in foreign currency.` : '';
    const load = V.hulls > 0 ? ` They carry ${pct(Math.min(9.99, V.load))} of a normal year's cargo${V.forOthers > V.carried * 0.05 ? `, ${pct(V.carried > 0 ? V.forOthers / V.carried : 0)} of it others' goods` : ''}.` : '';
    const rate = V.premium > 1.02 ? `<span class="warn">The world's ships are short (${pct(V.worldLoad)} of what they can carry is wanted): a ship's hire is ${V.premium.toFixed(1)} times its plain rate, and owners everywhere order more.</span>` : `The world's ships can carry what is wanted (${pct(V.worldLoad)} of it in use): a ship's hire is its plain rate.`;
    const yard = V.ports > 0 ? `Our yards have ${V.stocks > 0 ? `${n(V.stocks)} tons on the stocks` : 'nothing on the stocks'} (room for ${n(V.slips)}). A ship of ${n(V.hold)} tons costs about ${fmtMoney(V.shipCost / 1e6)} here and takes ${Math.round(V.months)} months to build, from ${V.steel > 0.5 ? 'steel plate, engines and timber decks' : 'timber, sailcloth and iron fittings'}.` : 'We have no port, so no yard to build ships in.';
    const hist = (V.built > 0 || V.lost > 0 || V.seized > 0) ? ` Since the fleets were counted: ${n(V.built)} tons launched, ${n(V.worn)} broken up${V.lost > 0 ? `, ${n(V.lost)} seized or sunk at war` : ''}${V.seized > 0 ? `, ${n(V.seized)} taken as prizes` : ''}.` : '';
    const btn = V.ports > 0 && c.id === g.player ? `<button class="micro" data-act="ordership" data-n="1" title="The state line lays down a ship, paid now from the state investment fund (then the treasury)">Commission a ship (${fmtMoney(V.shipCost / 1e6)})</button>` : '';
    return `<div class="gs-box" style="margin-top:8px"><div class="gs-sub">Our merchant fleet</div>
      <p class="small" style="margin:2px 0 4px">We have ${ships}.${owners}${load}${own}</p>
      <p class="small" style="margin:2px 0 4px">${rate}</p>
      <p class="small" style="margin:2px 0 4px">${yard}${hist} ${btn}</p>
      <p class="small muted gs-legend">Ships carry the sea leg of every lane: each side's own ships carry its half as far as they reach, and the world's spare ships the rest. A ship's hire (its wear and the owners' return) goes to its owners, who build more when theirs sail full; when the world is short of ships the hire rises for everyone. Blockaders seize or sink a blockaded nation's ships, and a conqueror takes those in port.</p></div>`;
  },

  // How our goods travel (real freight, 14o): each lane's way, distance, days and carriage, and the straits we pass.
  tsFreightHtml(c, g) {
    if (typeof freightOf !== 'function') return '';
    const F = freightOf(g, c.id), provs = g.world.provinces, E = c.econ, C = E.carriage;
    if (!F.out.length && !F.in.length && !C) return '';
    const n = x => Math.round(x).toLocaleString('en-US');
    const way = L => L.mode === 'sea' ? `sea, ${esc(provs[L.pa].name)} → ${esc(provs[L.pb].name)}` : L.mode === 'rail' ? 'railway' : 'road';
    const row = (L, other) => {
      const t = g.countries[other], perTon = L.perTon, share = L.v > 0 ? L.cost / L.v : 0;
      const by = (L.carriers || []).map(k => k === c.id ? 'ours' : g.countries[k] ? g.countries[k].name : '?').join(', ');
      return `<tr title="${esc(`${n(L.t)} tons a month; ${L.via && L.via.length ? 'through ' + L.via.join(', ') : 'no strait on the way'}${by ? '; carried by ' + by : ''}`)}"><td>${swatch(t)} ${esc(t.name)}</td><td>${way(L)}</td><td class="num">${n(L.km)} km</td><td class="num">${Math.round(L.days)} d</td><td class="num">$${perTon.toFixed(perTon < 10 ? 1 : 0)}/t · ${Math.round(share * 100)}%</td></tr>`;
    };
    const table = (title, list, key) => list.length ? `<div class="gs-sub" style="margin-top:6px">${title}</div><table class="small ts-freight" style="width:100%;border-collapse:collapse"><tbody>${list.slice(0, 6).map(L => row(L, L[key])).join('')}</tbody></table>` : '';
    const st = F.straits.filter(s => s.share >= 0.02).slice(0, 5);
    // What we pay for carriage on our imports and to whom, what our carriers earn abroad, and what is on the way to us.
    let paid = '';
    if (C && (C.paid > 0 || C.earned > 0)) {
      const who = (C.by || []).filter(([, v]) => v > 0).slice(0, 4).map(([k, v]) => `${k === c.id ? 'our own carriers' : esc((g.countries[k] || {}).name || '?')} ${pct(C.paid > 0 ? v / C.paid : 0)}`).join(', ');
      let atSea = 0;
      for (const gk in E.transit || {}) atSea += (E.transit[gk] || 0) * ((g.worldMarket && g.worldMarket.prices[gk]) || GOODS[gk].base) / 1e6;
      paid = `<p class="small" style="margin:2px 0 4px">We pay about ${fmtFlow(C.paid)} a month to carry our imports home${who ? ` (${who})` : ''}; ${fmtFlow(C.abroad)} of it goes abroad in foreign currency.${C.earned > 0 ? ` Our carriers earn ${fmtFlow(C.earned)} a month carrying others' goods.` : ''}${C.toll > 0 ? ` Rail tolls bring our line fund ${fmtFlow(C.toll)} a month.` : ''}${atSea > 0 ? ` Goods worth ${fmtFlow(atSea)} are on the way to us now.` : ''}</p>`;
    }
    return `<div class="gs-box" style="margin-top:8px"><div class="gs-sub">How our goods travel</div>
      <p class="small" style="margin:2px 0 4px">Carriage on our trade is about ${fmtFlow(F.cost)} a month, ${Math.round(F.v > 0 ? F.cost / F.v * 100 : 0)}% of what it carries, and the average consignment is ${Math.round(F.days)} days on the way.${st.length ? ` Our trade passes ${st.map(s => `${esc(s.name)} (${pct(s.share)})`).join(', ')}.` : ''}</p>${paid}
      ${table('Our exports go', F.out, 'b')}${table('Our imports come', F.in, 'a')}
      <p class="small muted gs-legend">Each lane goes the cheapest way for a ton: by railway, by road, or by sea between the ports each side reaches; the ships and trains on the map are these shipments. The buyer pays the carriage on top of the goods: its crews' and dockers' work, the coal, oil or fodder burned, on railways the line's toll and at sea the ship's hire, each at the prices of the nation that carries it (at sea, the merchant ships that carry it: see below). Far goods cost more at home, so buyers lean to nearer sellers. Hover a lane for who carries it.</p></div>`;
  },
});
