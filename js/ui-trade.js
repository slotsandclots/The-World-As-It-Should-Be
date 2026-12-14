'use strict';
// The Trade screen (ROADMAP: Trade, revamped; Order item 12b): what we buy and sell, from and to
// whom, which goods are short and why, and how the balance moves. Read-only: it reads the economy,
// the bilateral flows (tradeflows.js) and the helpers in tradeview.js, and changes nothing.

// How our partners have answered our tariff (economy.js, updateTariffAnswer), in words.
function tariffAnswerText(c) {
  const a = (c.econ && c.econ.tariffAnswer) || 0, pts = Math.round(Math.abs(a) * 100);
  if (pts < 1) return 'our tariff is close to the world\'s, so they leave theirs as it is.';
  const u = pts === 1 ? 'point' : 'points';
  return a > 0 ? `they charge ${pts} ${u} more on our goods because our tariff is above the world's (protection costs us exports).`
    : `they charge ${pts} ${u} less on our goods because our market is more open than the world's.`;
}

Object.assign(UI, {
  // What we can do about trade today (tradeLevers, tradeview.js), each with its button; then what is coming.
  tradeTodayHtml(c, g) {
    const L = tradeLevers(g, c), btn = (attrs, label, why) => `<button class="small" ${attrs} ${why ? `disabled title="${esc(why)}"` : ''}>${label}</button>`;
    const nm = id => `${swatch(g.countries[id])} ${esc(g.countries[id].name)}`;
    const rows = [];
    rows.push(`<li><b>Tariffs:</b> ${L.tariff.setBy ? `set by the ${esc(L.tariff.setBy)} at ${pct(L.tariff.effective)} on imports from outside the bloc.` : `${pct(L.tariff.now)} on every import. Higher tariffs earn revenue and shelter our producers, but make imported goods dearer and keep imports out. Our exports face the tariffs of the nations that buy them (${pct(worldTariffFaced(g, c))} on average), and over about a year our partners answer ours: ${tariffAnswerText(c)}`} ${btn('data-act="wincard" data-tab="economy" data-has="[data-policy=&quot;tariff&quot;]"', 'Set tariffs')}</li>`);
    rows.push(`<li><b>Trade agreements:</b> ${L.agreements ? `we have ${L.agreements}.` : 'we have none.'} Each one opens our market wider (trade openness). ${L.partners.length ? L.partners.map(p => `${nm(p.id)} ${btn(`data-act="diplo" data-id="trade" data-target="${p.id}"`, 'Propose', p.why)}`).join(' ') : '<span class="muted">Every partner we trade with already has one, or none would sign.</span>'}</li>`);
    if (L.suppliers.length) rows.push(`<li><b>Keep our suppliers friendly:</b> ${L.suppliers.map(s => `${nm(s.id)} sells us ${pct(s.share)} of our ${esc(GOODS[GOOD_KEYS[s.gi]].name.toLowerCase())} ${btn(`data-act="diplo" data-id="improve" data-target="${s.id}"`, 'Improve relations', s.why)}`).join(' ')}</li>`);
    rows.push(`<li><b>Trade blocs:</b> ${L.bloc ? `we belong to the ${esc(L.bloc)}, which trades freely inside.` : 'we belong to no trade bloc; members trade freely with each other.'} ${btn('data-act="tab" data-tab="blocs"', L.bloc ? 'Our bloc' : 'Join or found one')}</li>`);
    const art = name => (/^[AEIOUaeiou]/.test(name) ? 'an ' : 'a ') + name;
    if (L.builds.length) rows.push(`<li><b>Make it at home:</b><div class="trade-home-list">${L.builds.map(b => `<div class="trade-home-item"><span>${esc(GOODS[GOOD_KEYS[b.gi]].name)}</span> ${btn(`data-act="build" data-t="${b.t}"`, `Build ${esc(art(BUILDINGS[b.t].name))} (${fmtMoney(b.cost / 1e6)})`, b.why)}</div>`).join('')}</div></li>`);
    const bans = Object.keys((c.econ && c.econ.exportBans) || {}).filter(k => c.econ.exportBans[k]);
    rows.push(`<li><b>Export bans & stockpiles:</b> ${bans.length ? `blocking exports of ${bans.map(k => esc(GOODS[k].name.toLowerCase())).join(', ')} (business −${banSlots(c.econ.exportBans) * 2}).` : 'none active — ban exports below to keep scarce goods home, or build strategic reserves.'} ${btn('data-act="wincard" data-tab="economy" data-has="[data-card=&quot;stockpiles&quot;]"', 'Stockpiles')}</li>`);
    return `<div class="card" data-card="actions" data-card-title="Trade actions"><h3>${icon('trade', 16)} Trade actions</h3><ul class="small" style="margin:4px 0 0 18px">${rows.join('')}</ul></div>`;
  },

  viewTrade(c, g) {
    const E = c.econ, T = tradeOf(g, c.id), fmtV = v => fmtMoney(v), O = opennessParts(g, c), avgBal = T.out - T.in;
    let h = `<button class="gold" data-act="tradescreen" style="width:100%;margin:0 0 8px" title="What we buy and sell, from and to whom, and the shortages, on one screen">Open the trade screen</button><div class="card small" data-card="overview" data-card-title="Trade overview"><h3>${icon('trade', 16)} Trade overview</h3><p style="margin-top:0">Everything we buy and sell abroad, in one place. Partner flows are 12-month averages at world prices; bloc trade clears first, then the world market.</p>
      <div class="grid2"><div class="kv" title="12-month average bilateral exports"><span>Exports (12m)</span><span>${fmtV(T.out)}/mo</span></div><div class="kv" title="12-month average bilateral imports"><span>Imports (12m)</span><span>${fmtV(T.in)}/mo</span></div>
      <div class="kv" title="Latest month's net trade balance (12m avg net: ${fmtMoney(avgBal)}/mo)"><span>Latest balance</span><span class="${E.tradeBalance < 0 ? 'bad' : 'good'}">${fmtMoney(E.tradeBalance)}/mo</span></div>
      <div class="kv"><span title="${esc('Share of a shortfall that can be bought abroad. ' + O.parts.map(([l, v]) => `${l}: ${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)}`).join(', ') + (O.sum !== O.tau ? ` (held at ${pct(O.tau)})` : ''))}">Openness</span><span>${pct(E.tau)}</span></div>
      <div class="kv"><span title="${esc(`Share of a surplus that can be sold abroad. Like openness, but our exporters face the world's tariffs (${pct(worldTariffFaced(g, c))} on average, weighted by each market's size) instead of our own (${pct(effectiveTariff(g, c))}). ${tariffAnswerText(c)}`)}">Export reach</span><span>${pct(E.tauX ?? E.tau)}</span></div>
      <div class="kv"><span>Tariff income</span><span>${fmtMoney(E.tariffRev)}/mo</span></div>
      <div class="kv"><span>Agreements</span><span>${c.trade.length}</span></div></div>
      <p class="small muted" style="margin:6px 0 0">Openness: ${O.parts.map(([l, v]) => `${esc(l)} <span class="${v < 0 ? 'bad' : 'good'}">${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)}</span>`).join(' · ')}</p>
      ${O.worldWar ? `<p class="small warn" style="margin:4px 0 0"><b>Shipping is disrupted by the ${esc(O.worldWar.name)}:</b> our trade openness is ${Math.round(O.worldWar.drag * 100)} points lower while it rages${worldWarOf(g, c.id) ? ' (more for nations fighting in it)' : ''}, so less of any shortage can be bought abroad. The toll grows with the share of the world's output at war and with every year the war lasts.</p>` : ''}</div>`;

    h += this.tradeTodayHtml(c, g);

    // Shortages and their causes (top 4 immediately visible; remainder cleanly collapsible).
    const short = shortGoods(g, c);
    // Beside each shortage, what we can do about it today: build what makes it at home, sign a trade
    // agreement with the nation that sells us most of it, or look at our tariffs (which make imports dearer).
    const L = tradeLevers(g, c), tradeA = DIPLO_ACTIONS.find(a => a.id === 'trade');
    const fixBtn = (attrs, label, why) => `<button class="micro" ${attrs} ${why ? `disabled title="${esc(why)}"` : ''}>${label}</button>`;
    const shortFix = s => {
      const out = [], b = L.builds.find(x => x.gi === s.gi), top = goodPartners(g, c.id, s.gi).buy[0];
      if (b) out.push(fixBtn(`data-act="build" data-t="${b.t}"`, `Build ${esc(BUILDINGS[b.t].name)}`, b.why));
      const sup = top && g.countries[top[0]];
      if (sup && sup.alive && !c.trade.includes(top[0])) {
        const why = tradeA ? checkAction(g, c, tradeA, sup, { scope: 'diplo' }) : 'hidden';
        if (why !== 'hidden') out.push(fixBtn(`data-act="diplo" data-id="trade" data-target="${top[0]}"`, `Trade agreement with ${esc(sup.name)}`, why));
      }
      out.push(fixBtn('data-act="wincard" data-tab="economy" data-has="[data-policy=&quot;tariff&quot;]"', 'Set tariffs'));
      return `<div class="trade-fix small"><span class="muted">Act:</span> ${out.join(' ')}</div>`;
    };
    const shortItem = s => `<div class="alert-row" style="margin:6px 0"><b><a href="#" data-act="tradegood" data-gi="${s.gi}" title="Show who we buy it from and who depends on us">${esc(GOODS[GOOD_KEYS[s.gi]].name)}</a></b> <span class="bad">${pct(s.met)} met</span><ul class="small" style="margin:2px 0 0 18px">${s.causes.map(x => `<li>${esc(x.text)}</li>`).join('')}</ul>${shortFix(s)}</div>`;
    h += `<div class="card" data-card="shortages" data-card-title="Shortages"><h3>Shortages${short.length ? ` <span class="ftag">${short.length}</span>` : ''}</h3>`;
    if (!short.length) h += '<p class="small muted">Every good is in supply: pops, factories and the army get what they need.</p>';
    else {
      h += '<p class="small muted" style="margin-top:0">Goods where under 95% of demand is met. Shortages ration everyone: pops go without, factories stall, and armies lack supplies.</p>';
      h += short.slice(0, 4).map(shortItem).join('');
      if (short.length > 4) h += `<details class="trade-more"><summary class="small">Show ${short.length - 4} more shortage${short.length - 4 === 1 ? '' : 's'}…</summary>${short.slice(4).map(shortItem).join('')}</details>`;
    }
    // Substitutes (economy.js, FUEL_SUB): how our fuel-burning industry splits its energy between fuel and coal, and why.
    const FM = fuelMixOf(c);
    if (FM) h += `<p class="small muted" style="margin:6px 0 0" title="Fishing fleets and appliance factories burn fuel or coal (${FUEL_SUB.RATIO} tonnes of coal for a unit of fuel), shifting toward the cheaper and the more available one over the months. Households heat with either.">${icon('trade', 12)} <b>Fuel or coal:</b> our industry runs ${pct(FM.fuel)} on fuel and ${pct(FM.coal)} on coal, because ${esc(FM.why)}.</p>`;
    h += '</div>';

    // The trade table by good — compact, zero horizontal overflow inside 363px panel.
    const banMap = E.exportBans || {};
    let rows = '';
    GOOD_KEYS.forEach((gk, gi) => {
      const ex = T.goodsOut[gi] || 0, im = T.goodsIn[gi] || 0, banned = !!banMap[gk];
      if (!ex && !im && !banned) return;
      const gp = goodPartners(g, c.id, gi), dep = dependentsOn(g, c.id, gi, 0.25);
      const top = gp.buy[0], dn = dep[0];
      const partnerBits = [];
      if (top) partnerBits.push(`<span title="Main supplier">${swatch(g.countries[top[0]])} ${esc(g.countries[top[0]].name)} <span class="muted">${pct(top[2])}</span></span>`);
      if (dn) partnerBits.push(`<span class="muted" title="Depends on us for ${pct(dn[2])} of its imports">→ ${esc(g.countries[dn[0]].name)} ${pct(dn[2])}${dep.length > 1 ? ` +${dep.length - 1}` : ''}</span>`);
      rows += `<tr><td><a href="#" data-act="tradegood" data-gi="${gi}">${goodIcon(gk, 14)} ${esc(GOODS[gk].name)}</a></td>
        <td class="${ex ? 'good' : 'muted'} num">${ex ? fmtV(ex) : '—'}</td>
        <td class="${im ? 'warn' : 'muted'} num">${im ? fmtV(im) : '—'}</td>
        <td class="small trade-partner">${partnerBits.length ? partnerBits.join('<br>') : '<span class="muted">—</span>'}</td>
        <td class="trade-act"><button class="micro ${banned ? 'danger' : ''}" data-act="exban" data-g="${gk}" title="${banned ? 'Lift export ban' : 'Ban exports of this good to keep domestic supply home (business −2)'}">${banned ? 'Lift' : 'Ban'}</button></td></tr>`;
    });
    h += `<div class="card" data-card="goods" data-card-title="Imports and exports by good"><h3>Imports and exports by good</h3>${rows ? `<table class="list trade-tbl"><tr><th>Good</th><th class="num">Sell</th><th class="num">Buy</th><th title="Main supplier (and nations that lean on our exports)">Partner</th><th class="trade-act"></th></tr>${rows}</table><p class="small muted">Monthly flows. Click a good to inspect partners; Ban stops exports to keep supply home (business −2).</p>` : '<p class="small muted">We have not traded with anyone yet.</p>'}</div>`;

    h += this.piesCard(c, g, 'Who we trade with', [['trade', 'trade', { title: 'Exports and imports by partner' }]]);
    if (this.pieGood != null && GOOD_KEYS[this.pieGood]) {
      const gi = this.pieGood, gk = GOOD_KEYS[gi], charts = ['buy', 'sell'].map(s => this.donutHtml('good-' + s, pieGoodTrade(g, c, gi, s))).filter(Boolean).join('');
      const causes = shortageCauses(g, c, gi), dep = dependentsOn(g, c.id, gi, 0.1);
      h += `<div class="card" data-card="good" data-card-title="One good: where it comes from and goes"><h3>${esc(GOODS[gk].name)}: where it comes from and goes</h3>${charts ? `<div class="pie-grid">${charts}</div>` : '<p class="small muted">We have not traded it with anyone lately.</p>'}
        ${causes.length ? `<p class="small warn" style="margin:6px 0 0">Short (${pct(E.fulfill[gk])} met): ${causes.map(x => esc(x.text)).join(' ')}</p>` : ''}
        ${dep.length ? `<p class="small" style="margin:6px 0 0"><b>Who depends on us:</b> ${dep.slice(0, 6).map(([id, , s]) => `${swatch(g.countries[id])} ${esc(g.countries[id].name)} ${pct(s)}`).join(', ')} <span class="muted">(share of their imports of it)</span></p>` : ''}
        <p class="small muted">Click another good in the table to change it.</p></div>`;
    }

    const tb = c.hist && c.hist.tradeBalance;
    const S = tb && tb.length ? tb.map((v, i) => [g.month - (tb.length - 1 - i), v]) : [[g.month, E.tradeBalance || 0]];
    h += `<div class="card" data-card="balance" data-card-title="Trade balance over time"><h3>Trade balance over time</h3>${lineChart([{ pts: S, color: '#5b8cff', label: 'Trade balance (per month)' }], { zero: true, fmt: v => fmtMoney(v) })}<p class="small muted">Exports minus imports at world prices, over the last twenty years.</p></div>`;
    return h;
  },
});
