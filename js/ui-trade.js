'use strict';
// The Trade screen (ROADMAP: Trade, revamped; Order item 12b): what we buy and sell, from and to
// whom, which goods are short and why, and how the balance moves. Read-only: it reads the economy,
// the bilateral flows (tradeflows.js) and the helpers in tradeview.js, and changes nothing.

Object.assign(UI, {
  // What we can do about trade today (tradeLevers, tradeview.js), each with its button; then what is coming.
  tradeTodayHtml(c, g) {
    const L = tradeLevers(g, c), btn = (attrs, label, why) => `<button class="small" ${attrs} ${why ? `disabled title="${esc(why)}"` : ''}>${label}</button>`;
    const nm = id => `${swatch(g.countries[id])} ${esc(g.countries[id].name)}`;
    const rows = [];
    rows.push(`<li><b>Tariffs:</b> ${L.tariff.setBy ? `set by the ${esc(L.tariff.setBy)} at ${pct(L.tariff.effective)} on imports from outside the bloc.` : `${pct(L.tariff.now)} on every import. Higher tariffs earn revenue and shelter our producers, but make goods dearer and cut trade.`} ${btn('data-act="tab" data-tab="economy"', 'Set tariffs (Economy)')}</li>`);
    rows.push(`<li><b>Trade agreements:</b> ${L.agreements ? `we have ${L.agreements}.` : 'we have none.'} Each one opens our market wider (trade openness). ${L.partners.length ? L.partners.map(p => `${nm(p.id)} ${btn(`data-act="diplo" data-id="trade" data-target="${p.id}"`, 'Propose', p.why)}`).join(' ') : '<span class="muted">Every partner we trade with already has one, or none would sign.</span>'}</li>`);
    if (L.suppliers.length) rows.push(`<li><b>Keep our suppliers friendly:</b> ${L.suppliers.map(s => `${nm(s.id)} sells us ${pct(s.share)} of our ${esc(GOODS[GOOD_KEYS[s.gi]].name.toLowerCase())} ${btn(`data-act="diplo" data-id="improve" data-target="${s.id}"`, 'Improve relations', s.why)}`).join(' ')}</li>`);
    rows.push(`<li><b>Trade blocs:</b> ${L.bloc ? `we belong to the ${esc(L.bloc)}, which trades freely inside.` : 'we belong to no trade bloc; members trade freely with each other.'} ${btn('data-act="tab" data-tab="blocs"', L.bloc ? 'Our bloc' : 'Join or found one')}</li>`);
    if (L.builds.length) rows.push(`<li><b>Make it at home:</b><div class="trade-home-list">${L.builds.map(b => `<div class="trade-home-item"><span>${esc(GOODS[GOOD_KEYS[b.gi]].name)}</span> ${btn(`data-act="build" data-t="${b.t}"`, `Build a ${esc(BUILDINGS[b.t].name)} (${fmtMoney(b.cost / 1e6)})`, b.why)}</div>`).join('')}</div></li>`);
    const bans = Object.keys((c.econ && c.econ.exportBans) || {}).filter(k => c.econ.exportBans[k]);
    rows.push(`<li><b>Export bans & stockpiles:</b> ${bans.length ? `blocking exports of ${bans.map(k => esc(GOODS[k].name.toLowerCase())).join(', ')} (business −${bans.length * 2}).` : 'none active — use the table below to keep scarce goods at home, or build strategic reserves on the Economy tab.'} ${btn('data-act="tab" data-tab="economy"', 'Stockpiles (Economy)')}</li>`);
    return `<div class="card"><h3>What we can do about trade today</h3><ul class="small" style="margin:4px 0 0 18px">${rows.join('')}</ul>
      <p class="small muted" style="margin-top:6px">Coming: per-good tariffs, bilateral good-by-good agreements, export subsidies and bloc embargoes.</p></div>`;
  },

  viewTrade(c, g) {
    const E = c.econ, T = tradeOf(g, c.id), fmtV = v => fmtMoney(v), O = opennessParts(g, c);
    let h = `<div class="card small"><p>Everything we buy and sell abroad, in one place. Flows are 12-month averages at world prices; what a nation cannot get from its own bloc comes from the world market, shared out by each exporter's share of world sales.</p>
      <div class="grid2"><div class="kv"><span>Exports</span><span>${fmtV(T.out)}/mo</span></div><div class="kv"><span>Imports</span><span>${fmtV(T.in)}/mo</span></div>
      <div class="kv"><span>Trade balance now</span><span class="${E.tradeBalance < 0 ? 'bad' : 'good'}">${fmtMoney(E.tradeBalance)}/mo</span></div>
      <div class="kv"><span title="${esc('Share of a shortfall that can be bought abroad. ' + O.parts.map(([l, v]) => `${l}: ${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)}`).join(', ') + (O.sum !== O.tau ? ` (held at ${pct(O.tau)})` : ''))}">Trade openness</span><span>${pct(E.tau)}</span></div>
      <div class="kv"><span>Tariff income</span><span>${fmtMoney(E.tariffRev)}/mo</span></div>
      <div class="kv"><span>Trade agreements</span><span>${c.trade.length}</span></div></div>
      <p class="small muted" style="margin:6px 0 0">Openness: ${O.parts.map(([l, v]) => `${esc(l)} <span class="${v < 0 ? 'bad' : 'good'}">${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)}</span>`).join(' · ')}</p>
      ${O.worldWar ? `<p class="small warn" style="margin:4px 0 0"><b>Shipping is disrupted by the ${esc(O.worldWar.name)}:</b> our trade openness is ${Math.round(O.worldWar.drag * 100)} points lower while it rages${worldWarOf(g, c.id) ? ' (more for nations fighting in it)' : ''}, so less of any shortage can be bought abroad.</p>` : ''}</div>`;

    h += this.tradeTodayHtml(c, g);

    // Shortages and their causes.
    const short = shortGoods(g, c);
    h += `<div class="card"><h3>Shortages</h3>`;
    if (!short.length) h += '<p class="small muted">Every good is in supply: pops, factories and the army get what they need.</p>';
    else {
      h += '<p class="small muted">Goods where less than 95% of demand is met. Shortages ration goods for everyone: pops go without, factories stall, the army runs short of arms.</p>';
      for (const s of short) h += `<div class="alert-row" style="margin:6px 0"><b><a href="#" data-act="tradegood" data-gi="${s.gi}" title="Show who we buy it from and who depends on us">${esc(GOODS[GOOD_KEYS[s.gi]].name)}</a></b> <span class="bad">${pct(s.met)} met</span><ul class="small" style="margin:2px 0 0 18px">${s.causes.map(x => `<li>${esc(x.text)}</li>`).join('')}</ul></div>`;
    }
    h += '</div>';

    // The trade table by good.
    const banMap = E.exportBans || {};
    let rows = '';
    GOOD_KEYS.forEach((gk, gi) => {
      const ex = T.goodsOut[gi] || 0, im = T.goodsIn[gi] || 0, banned = !!banMap[gk];
      if (!ex && !im && !banned) return;
      const gp = goodPartners(g, c.id, gi), dep = dependentsOn(g, c.id, gi, 0.25);
      const top = gp.buy[0], dn = dep[0];
      rows += `<tr><td><a href="#" data-act="tradegood" data-gi="${gi}">${esc(GOODS[gk].name)}</a></td><td class="good">${ex ? fmtV(ex) : ''}</td><td class="warn">${im ? fmtV(im) : ''}</td>
        <td class="small">${top ? `${swatch(g.countries[top[0]])} ${esc(g.countries[top[0]].name)} ${pct(top[2])}` : '<span class="muted">—</span>'}</td>
        <td class="small">${dn ? `${swatch(g.countries[dn[0]])} ${esc(g.countries[dn[0]].name)} (${pct(dn[2])} of its imports)${dep.length > 1 ? ` <span class="muted">+${dep.length - 1}</span>` : ''}` : '<span class="muted">—</span>'}</td>
        <td><button class="small ${banned ? 'danger' : ''}" data-act="exban" data-g="${gk}" title="${banned ? 'Lift export ban' : 'Ban exports of this good to keep domestic supply home (business −2)'}">${banned ? 'Banned' : 'Ban'}</button></td></tr>`;
    });
    h += `<div class="card"><h3>Imports and exports by good</h3>${rows ? `<table class="list"><tr><th>Good</th><th>We sell</th><th>We buy</th><th title="Our biggest supplier and its share of our imports of the good">Main supplier</th><th title="A nation that takes a quarter or more of its imports of the good from us">Leans on us</th><th></th></tr>${rows}</table><p class="small muted">Per month. A big supplier share means we depend on that partner; a nation that leans on us may take offence if we cut it off.</p>` : '<p class="small muted">We have not traded with anyone yet.</p>'}</div>`;

    h += this.piesCard(c, g, 'Who we trade with', [['trade', 'trade', { title: 'Exports and imports by partner' }]]);
    if (this.pieGood != null && GOOD_KEYS[this.pieGood]) {
      const gi = this.pieGood, gk = GOOD_KEYS[gi], charts = ['buy', 'sell'].map(s => this.donutHtml('good-' + s, pieGoodTrade(g, c, gi, s))).filter(Boolean).join('');
      const causes = shortageCauses(g, c, gi), dep = dependentsOn(g, c.id, gi, 0.1);
      h += `<div class="card"><h3>${esc(GOODS[gk].name)}: where it comes from and goes</h3>${charts ? `<div class="pie-grid">${charts}</div>` : '<p class="small muted">We have not traded it with anyone lately.</p>'}
        ${causes.length ? `<p class="small warn" style="margin:6px 0 0">Short (${pct(E.fulfill[gk])} met): ${causes.map(x => esc(x.text)).join(' ')}</p>` : ''}
        ${dep.length ? `<p class="small" style="margin:6px 0 0"><b>Who depends on us:</b> ${dep.slice(0, 6).map(([id, , s]) => `${swatch(g.countries[id])} ${esc(g.countries[id].name)} ${pct(s)}`).join(', ')} <span class="muted">(share of their imports of it)</span></p>` : ''}
        <p class="small muted">Click another good in the table to change it.</p></div>`;
    }

    const tb = c.hist && c.hist.tradeBalance;
    const S = tb && tb.length ? tb.map((v, i) => [g.month - (tb.length - 1 - i), v]) : [[g.month, E.tradeBalance || 0]];
    h += `<div class="card"><h3>Trade balance over time</h3>${lineChart([{ pts: S, color: '#5b8cff', label: 'Trade balance (per month)' }], { zero: true, fmt: v => fmtMoney(v) })}<p class="small muted">Exports minus imports at world prices, over the last twenty years.</p></div>`;
    return h;
  },
});
