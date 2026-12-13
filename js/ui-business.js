'use strict';
// The Business page (ROADMAP "Tycoons and named firms", step 1): the nation's named firms, their tycoons,
// what they own and earn, and what they want from the state; the Ownership map mode's legend; and the
// firms for and against a law where a law is weighed. Read-only on the simulation (firms.js).

Object.assign(UI, {
  firmSwatch(f, size) {
    const s = size || 10;
    return `<span class="swatch" style="background:${f.color};width:${s}px;height:${s}px"></span>`;
  },

  firmGoodsText(f, n) {
    return Object.entries(f._share || {}).sort((a, b) => b[1] - a[1]).slice(0, n || 2)
      .map(([g, s]) => `${pct0(s)} of the ${esc(GOODS[g].name.toLowerCase())}`).join(', ');
  },

  viewBusiness(c, g) {
    const F = firmsOf(c), K = firmConcentration(g, c), model = econModelOf(c);
    let h = `<div class="card"><h3>Business</h3>
      <p class="small muted">The great firms of ${esc(c.name)} and the people who own them. A firm holds part of the private industry and land; the rest belongs to small owners. Each firm keeps part of its profit, borrows from the banks, builds in its own lines, buys out small owners and weak rivals, and can go bankrupt, on its owner's judgment, not yours. They spend money on politics too: they lobby for and against the bill before the house, pay the party they favour before an election, and buy newspapers. A firm that sells most of a good at home can form a trust and leave works idle to sell dearer; the competition law decides whether it may.${GOVS[c.gov].elections === 'free' ? '' : ' Where no free parliament decides, their lobbying is bribery and feeds corruption.'}</p>`;
    if (!model.privateOwners) h += `<p class="small warn">Under ${esc(model.name.toLowerCase())} the firms own nothing that earns: ${model.id === 'planned' ? 'the state runs every enterprise' : 'the workers own the enterprises'}. Their owners wait for better days.</p>`;
    if (!F.length) return h + `<p class="small muted">No great firms. Small owners hold all of the private industry.</p></div>`;
    const jobs = F.reduce((s, f) => s + f.jobs, 0);
    h += `<div class="kv small"><span>Named firms</span><b>${F.length}</b></div>
      <div class="kv small" title="Private levels of industry and mining held by named firms, against those held by small owners."><span>Their share of private industry and mining</span><b>${pct(K.industry)}</b></div>
      <div class="kv small" title="Private farmland held by the landed estates."><span>The estates' share of private farmland</span><b>${pct(K.land)}</b></div>
      <div class="kv small"><span>Jobs in their works</span><b>${fmtPop(jobs)}</b></div>${this.contractSummaryHtml(c)}</div>`;
    const pick = this.bizPick != null ? F.find(f => f.id === this.bizPick) : null;
    if (pick) h += this.firmCardHtml(c, g, pick);
    h += this.trustsHtml(c, g);
    h += `<div class="card"><h4 style="margin-top:0">The firms</h4><table class="list small biz-table"><tr><th></th><th>Firm</th><th>Owner</th><th title="Levels of buildings it owns">Works</th><th>Jobs</th><th title="Its share of the owners' profit, a year">Profit</th><th title="Cash in hand, and what it owes its banks">Cash · debt</th><th title="What its owner thinks of ${esc(c.leader.name)}">Opinion</th><th title="Money spent lobbying and given to parties, all told">Politics</th></tr>`;
    for (const f of F.slice().sort((a, b) => (b.profitY || 0) - (a.profitY || 0))) {
      const op = Math.round(f.ch.opL || 0);
      h += `<tr class="click${pick === f ? ' sel' : ''}" data-act="firm" data-id="${f.id}"><td>${this.firmSwatch(f)}</td><td><b>${esc(f.name)}</b>${this.trustTag(f)}<div class="muted">${esc(BUILDINGS[f.core].name)}${f.board ? ' · run by a board' : ''}</div></td>
        <td>${esc(f.ch.name)}<div class="muted">${f.ch.age} · ${TYCOON_GOALS[f.ch.bizGoal] ? TYCOON_GOALS[f.ch.bizGoal].icon + ' ' + esc(TYCOON_GOALS[f.ch.bizGoal].name.toLowerCase()) : ''}</div></td>
        <td>${f.levels}</td><td>${fmtPop(f.jobs)}</td><td class="${f.profitY < 0 ? 'bad' : ''}">${fmtMoney((f.profitY || 0) / 1e6)}</td><td>${fmtMoney((f.cash || 0) / 1e6)}${f.debt > 0 ? ` · <span class="${(f.distress || 0) >= 2 ? 'bad' : 'warn'}">${fmtMoney(f.debt / 1e6)}</span>` : ''}</td><td class="${op > 5 ? 'good' : op < -5 ? 'bad' : ''}">${fmtSigned(op, 0)}</td><td>${this.firmPoliticsCell(c, f)}</td></tr>`;
    }
    h += `</table><p class="small muted">Click a firm to see its owner, its works and what it wants. The Ownership map mode shows where each firm's works are.</p></div>`;
    return h;
  },

  firmCardHtml(c, g, f) {
    const ch = f.ch, G = TYCOON_GOALS[ch.bizGoal] || TYCOON_GOALS.fortune, seat = g.world.provinces[f.seat];
    const op = Math.round(f.ch.opL || 0);
    const parts = firmOpinionParts(g, c, f).filter(p => Math.abs(p[1]) >= 0.5);
    const tip = parts.map(p => `${p[0]}: ${fmtSigned(p[1], 0)}`).join('\n') || 'No strong feelings either way';
    let h = `<div class="card biz-card" style="border-left:4px solid ${f.color}"><div class="law-drawer-head"><span>${this.firmSwatch(f, 12)} <b>${esc(f.name)}</b></span><a href="#" data-act="firm" data-id="">Close ✕</a></div>
      <div class="person rich"><div class="person-top"><div class="pp">${portraitSVG(ch, { size: 72, gov: c.gov })}</div><div class="phead">
        <div class="ptitle">${esc(tycoonTitle(c, ch))}</div><div><b>${esc(ch.name)}</b>, ${ch.age} ${this.factionTag(ch)}</div>
        <div class="small" title="${esc(G.desc)}">Wants: <b>${G.icon} ${esc(G.name)}</b> · politics: ${esc(ideologyText(ch.ideo))}</div>
        <div class="small" title="${esc(tip)}">Opinion of ${esc(c.leader.name)}: <b class="${op > 5 ? 'good' : op < -5 ? 'bad' : ''}">${fmtSigned(op, 0)}</b></div></div></div>
        <div class="pbody"><div>${this.traitChips(ch)}</div></div></div>
      <div class="kv small"><span>Seat</span><span><a href="#" data-act="firmmap" data-id="${f.id}" data-prov="${f.seat}">${esc(seat ? seat.name : '?')}</a> · founded ${gameDate(g, Math.max(0, f.founded))}</span></div>
      <div class="kv small" title="Its share of the owners' profit from the levels it holds, a year (smoothed). It still reaches the capitalist and landowner pops of the provinces, as before."><span>Profit</span><b>${fmtMoney((f.profitY || 0) / 1e6)} a year</b></div>
      <div class="kv small" title="${esc(ch.name)}'s stake, valued at ${FIRMS.VALUE_YEARS} years of the firm's profit."><span>${esc(ch.board ? 'The firm\'s worth' : ch.last + '\'s fortune')}</span><b>${fmtMoney(firmValue(f) / 1e6)}</b></div>
      <div class="kv small"><span>Jobs</span><b>${fmtPop(f.jobs)}</b></div>
      <div class="kv small" title="Retained earnings in hand, and loans from the banks at ${pct(firmRate(c), 1)} a year. A firm that cannot pay its interest out of profit, with no cash left, is in distress; after ${FIRM_MONEY.FAIL_Q} such quarters it goes bankrupt unless a rival buys it, or, if it is too big to let fail, the government decides."><span>Cash · debt</span><span>${fmtMoney((f.cash || 0) / 1e6)} · ${fmtMoney((f.debt || 0) / 1e6)}${(f.distress || 0) > 0 ? ` <span class="bad">· in distress (${f.distress} quarter${f.distress > 1 ? 's' : ''})</span>` : ''}</span></div>
      ${typeof firmBankLoans === 'function' && firmBankLoans(c, f) > 0 ? `<div class="kv small" title="The nation's business loans were lent against what its owners' works earn; this firm carries its share (its share of their profit). Their interest and repayments come out of its cash before its owner takes anything. If it fails, they go bad and the banks bear the loss."><span>Bank loans on its works</span><span>${fmtMoney(firmBankLoans(c, f) * (c.econ.pl || 1) / 1e6)} · ${fmtMoney(yearlyOf(f.dueM || 0) / 1e6)} a year to service</span></div>` : ''}
      <div class="kv small" title="How hungry its owner is: their goal and traits. A hungry firm builds at a lower return, borrows, buys out small owners and swallows weak rivals."><span>Appetite</span><span>${firmAppetite(f) >= 1.3 ? 'voracious' : firmAppetite(f) >= 1.1 ? 'hungry' : firmAppetite(f) >= 0.85 ? 'steady' : 'cautious'} · built ${f.built || 0}, bought ${f.boughtLv || 0} level${(f.boughtLv || 0) === 1 ? '' : 's'}${f.merged ? `, ${f.merged} rival${f.merged > 1 ? 's' : ''}` : ''}</span></div>
      ${this.firmGoodsText(f, 3) ? `<div class="kv small"><span>Makes</span><span>${this.firmGoodsText(f, 3)} made at home</span></div>` : ''}`;
    h += this.firmTrustHtml(c, g, f);
    // Its works, by province.
    const works = [];
    for (const p of provsOfNation(g, c)) for (const b of p.buildings) if (b.own && b.own[f.id]) works.push({ p, b, n: b.own[f.id] });
    works.sort((a, b) => b.n - a.n);
    h += `<div class="gs-sub" style="margin-top:6px">Its works</div><table class="list small">`;
    for (const w of works.slice(0, 8)) h += `<tr class="click" data-act="firmmap" data-id="${f.id}" data-prov="${w.p.id}"><td>${esc(BUILDINGS[w.b.t].name)}</td><td>${esc(w.p.name)}</td><td title="Levels it owns, of the building's levels">${w.n} of ${w.b.level}</td></tr>`;
    if (works.length > 8) h += `<tr><td colspan="3" class="muted">and ${works.length - 8} more</td></tr>`;
    h += '</table>';
    // What it wants.
    const A = firmAgenda(g, c, f);
    if (A.length) {
      h += `<div class="gs-sub" style="margin-top:6px">What it wants from the state <span class="muted small">(it lobbies on the bill before the house)</span></div>`;
      for (const a of A.slice(0, 6)) {
        const label = a.kind === 'law' ? `<a href="#" data-act="lawpick" data-cat="${a.cat}" data-opt="${a.met ? '' : a.opt}">${esc(a.text)}</a>` : esc(a.text);
        h += `<div class="kv small" title="${esc(a.why)}"><span>${a.met ? '✓' : a.worst ? '✗' : '·'} ${label}</span><span class="${a.met ? 'good' : a.worst ? 'bad' : 'muted'}">${a.met ? 'has it' : a.worst ? 'the law today is against it' : 'wants it'}</span></div>`;
      }
    }
    h += this.firmContractsHtml(c, g, f);
    h += this.firmPoliticsHtml(c, g, f);
    h += this.firmStanceHtml(c, g, f);
    if (f.hist && f.hist.length) {
      h += `<div class="gs-sub" style="margin-top:6px">History</div>`;
      for (const x of f.hist.slice(-5).reverse()) h += `<div class="small"><span class="muted">${gameDate(g, Math.max(0, x.m))}</span> ${esc(x.text)}</div>`;
    }
    return h + '</div>';
  },

  // A mark beside a firm that holds a trust (step 5).
  trustTag(f) {
    if (typeof firmHasTrust !== 'function' || !firmHasTrust(f)) return '';
    const syn = typeof firmSyndicate === 'function' && firmSyndicate(f);
    const goods = Object.values(f.trust).map(T => GOODS[T.g].name.toLowerCase()).join(', ');
    return ` <span class="badge" style="background:${f.suit ? '#8e6d1f' : '#8e2b23'}" title="${syn ? 'Heads the syndicate' : 'Holds a trust'} in ${esc(goods)}${f.suit ? ': before the courts' : ''}">${syn ? 'Syndicate' : 'Trust'}</span>`;
  },

  // The nation's trusts (step 5): who controls which trade, how much of its works it leaves idle, and what
  // that adds to the price by the market's own rule. All read from the firms' books and the market.
  trustsHtml(c, g) {
    if (typeof trustList !== 'function') return '';
    const L = trustList(c), law = competitionLaw(c), opt = LAW_CATS.competition.opts[law];
    let h = `<div class="card"><h4 style="margin-top:0">Trusts</h4>
      <div class="kv small" title="${esc(opt.desc)}"><span>The competition law</span><span><a href="#" data-act="lawpick" data-cat="competition" data-opt="">${esc(opt.name)}</a></span></div>`;
    if (!L.length) return h + `<p class="small muted">No firm has combined a trade into a trust${law === 'antitrust' ? ': the law forbids it' : ''}. A firm that sells 40% of a good at home can, where the law allows and where leaving works idle would pay it.</p></div>`;
    const cost = (c.econ && c.econ.trustCost) || 0;
    h += `<div class="kv small" title="What the nation's buyers pay more for the trusts' goods than they would with every works running, as a share of GDP. Workers and the middle classes feel it, and want an antitrust law the more."><span>What the trusts cost the buyers</span><b class="${cost > 0.002 ? 'bad' : ''}">${pct(cost, 2)} of GDP</b></div>
      <table class="list small"><tr><th>Good</th><th>Firm</th><th title="Its share of the good sold at home, with all its works running">Share</th><th title="The share of ${law === 'cartels' ? 'the trade\'s private works (a syndicate\'s quota binds the small owners too)' : 'its works in the trade'} left idle to keep the price up. Their hands are laid off.">Works idle</th><th title="What the supply held back adds to the price at home, by the market's own rule">Price</th></tr>`;
    for (const x of L) {
      const T = x.T, f = x.f, p = c.econ.prices[T.g] / GOODS[T.g].base;
      h += `<tr class="click" data-act="firm" data-id="${f.id}" data-open="1"><td>${esc(GOODS[T.g].name)}</td><td>${this.firmSwatch(f)} ${esc(f.name)}${T.syn ? ' <span class="muted">(syndicate)</span>' : ''}${f.suit ? ' <span class="warn">(in court)</span>' : ''}</td><td>${pct0(T.sh || 0)}</td><td class="${T.hold > 0.02 ? 'bad' : 'muted'}">${T.hold > 0 ? pct0(T.hold) : 'none'}</td><td title="The price stands at ${pct0(p)} of its usual level.">${T.lift > 0.002 ? `<span class="bad">+${pct(T.lift, 1)}</span>` : '<span class="muted">·</span>'}</td></tr>`;
    }
    return h + `</table><p class="small muted">${law === 'antitrust' ? 'Under the antitrust law we can sue a trust; the court breaks it up after a year or two (open the firm).' : law === 'cartels' ? 'We sit on each syndicate\'s board and can order it to full output (open the firm). No court can break a syndicate up.' : 'The law allows them. An antitrust law would let the courts break them up; a firm can also be nationalized, or the price of its good fixed.'}</p></div>`;
  },

  // A firm's trusts, on its card: the trade, its share, what it holds back and why, and what the buyers pay.
  firmTrustHtml(c, g, f) {
    if (typeof firmHasTrust !== 'function') return '';
    let h = '';
    // Its share of each good sold at home (not only made at home): what makes a trust possible.
    const rows = [];
    for (const gk in f._out || {}) {
      const t = PRODUCER_OF[gk];
      if (!t || !trustLine(t)) continue;
      const s = firmHomeShare(c, f, gk, homeMarket(g, c, gk));
      if (s >= 0.2) rows.push(`${pct0(s)} of the ${esc(GOODS[gk].name.toLowerCase())}`);
    }
    if (rows.length && !firmHasTrust(f)) h += `<div class="kv small" title="Its share of each good sold in ${esc(c.name)}, imports counted in. At ${pct0(TRUST.SHARE)} a firm controls the trade and can form a trust, where the law allows and where leaving works idle would pay."><span>Sells at home</span><span>${rows.join(', ')}</span></div>`;
    if (!firmHasTrust(f)) return h;
    h += `<div class="gs-sub" style="margin-top:6px">Its trust${Object.keys(f.trust).length > 1 ? 's' : ''}</div>`;
    for (const t in f.trust) {
      const T = f.trust[t], good = GOODS[T.g].name.toLowerCase();
      const why = f.suit ? 'Before the courts, it holds nothing back.' : T.full && g.month < T.full ? `Ordered to full output until ${gameDate(g, T.full)}.` : T.hold > 0 ? `It leaves ${pct0(T.hold)} of ${T.syn ? 'the trade\'s private works' : 'its works there'} idle: by its owner's sum, the dearer price on what it still sells is worth more than the sales given up.` : 'It runs all its works: by its owner\'s sum, idle works would lose more in sales than the dearer price would bring (fat margins, an open market, or a price ceiling).';
      h += `<div class="kv small" title="${esc(why)}"><span>${T.syn ? 'Heads the syndicate in' : 'Controls'} <b>${esc(good)}</b> since ${gameDate(g, Math.max(0, T.since))}</span><span>${pct0(T.sh || 0)} of what is sold at home</span></div>
        <div class="kv small" title="${esc(why)}"><span>Works left idle</span><span class="${T.hold > 0.02 ? 'bad' : 'muted'}">${T.hold > 0 ? pct0(T.hold) : 'none'}${T.want > T.hold + 0.005 ? ` (heading for ${pct0(T.want)})` : ''}${T.lift > 0.002 ? ` · the price of ${esc(good)} is <b>${pct(T.lift, 1)}</b> dearer for it` : ''}</span></div>`;
    }
    return h;
  },

  // Toward the government (step 4): its threats, its strike, its money abroad, a general it pays (only
  // in our own nation, where we are warned), and what we can do to it.
  firmStanceHtml(c, g, f) {
    const own = c.id === g.player;
    const L = typeof firmStanceLines === 'function' ? firmStanceLines(g, c, f, own) : [];
    let h = '';
    if (L.length) {
      h += `<div class="gs-sub" style="margin-top:6px">Toward the government</div>`;
      for (const x of L) h += `<div class="small ${x.cls}">${esc(x.text)}</div>`;
    }
    if (own && typeof firmRescueOpen === 'function' && firmRescueOpen(c, f)) h += `<div style="margin:4px 0"><button class="danger small" data-act="firmrescue" data-id="${f.id}">Decide: bail it out, nationalize it or let it fail</button></div>`;
    if (!own || typeof listActions !== 'function') return h;
    const A = listActions(g, c, 'firm', f).filter(x => x.reason !== 'hidden');
    if (!A.length) return h;
    h += `<div class="gs-sub" style="margin-top:6px">What we can do</div><div style="display:flex;flex-wrap:wrap;gap:4px">`;
    for (const x of A) {
      const cost = actionMoneyCost(c, x.a, f);
      const tip = actionText(x.a.desc, g, c, f) + (cost ? ` Costs ${fmtMoney(cost)}.` : '') + (x.reason ? ` (${x.reason})` : '');
      h += `<button class="small${x.a.id === 'seize' || x.a.id === 'arrest' || x.a.id === 'breakup' ? ' danger' : ''}" data-act="firmact" data-a="${x.a.id}" data-id="${f.id}" title="${esc(tip)}"${x.reason ? ' disabled' : ''}>${esc(actionText(x.a.name, g, c, f))}</button>`;
    }
    return h + '</div>';
  },

  // What the state buys from the nation's firms, for the Business page's head.
  contractSummaryHtml(c) {
    if (typeof contractTotals !== 'function') return '';
    const T = contractTotals(c);
    if (!T.firms) return '';
    const Y = firmGdpMoney(c);
    return `<div class="kv small" title="The state's purchases (arms, fuel, the materials of the lines, the state's building and public works, the colonies' supplies) made in the named firms' works, a year. The rest comes from small owners, the state's own works and abroad."><span>State contracts to the firms</span><b>${fmtMoney(T.yearly / 1e6)} a year <span class="muted">(${pct(T.yearly / Y, 2)} of GDP${T.military > 0 ? `, ${fmtMoney(T.military / 1e6)} for the army` : ''})</span></b></div>${T.deals ? `<div class="kv small" title="Contracts signed above the market price. The state's books show what it paid; who was paid to sign them is for an investigation to find."><span>Orders bought above market</span><b class="bad">${T.deals}</b></div>` : ''}`;
  },

  // A firm's contracts with the state: by budget line, what it sells and for how much, and any premium.
  firmContractsHtml(c, g, f) {
    if (!f.ctr || typeof firmSalesM !== 'function') return '';
    const sales = firmSalesM(c, f), P = c.econ.prices, D = c.ctrDeals || [];
    const fmtQ = q => q >= 10000 ? (q / 1000).toFixed(0) + 'k' : q >= 1000 ? (q / 1000).toFixed(1) + 'k' : q >= 10 ? q.toFixed(0) : q.toFixed(1);
    let h = `<div class="gs-sub" style="margin-top:6px">State contracts <span class="muted small">(it weighs every budget bill by them)</span></div>`;
    for (const L of Object.keys(f.ctr).sort((a, b) => f.ctr[b].v - f.ctr[a].v)) {
      const row = f.ctr[L], d = D.find(x => x.f === f.id && x.L === L);
      const goods = Object.keys(row.g).sort((a, b) => row.g[b] - row.g[a]).map(gk => `${fmtQ(row.g[gk] / Math.max(1e-9, P[gk]))} ${esc(GOODS[gk].name.toLowerCase())}`).join(', ');
      h += `<div class="kv small" title="${esc(goods)} a month for ${esc(CONTRACT_LINES[L].name)}${sales > 0 ? `: ${pct0(row.v / sales)} of its sales` : ''}."><span>For ${esc(CONTRACT_LINES[L].name)} <span class="muted">· ${goods}</span></span><span>${fmtMoney(yearlyOf(row.v) / 1e6)} a year${sales > 0 ? ` <span class="muted">(${pct0(row.v / sales)} of sales)</span>` : ''}${d ? ` <b class="bad" title="Signed at ${pct0(d.prem)} over the market price until ${gameDate(g, d.until)}: the line's money buys that much less, and the difference goes to the firm. Someone at the ministry was paid to sign.">+${pct0(d.prem)} over market</b>` : ''}</span></div>`;
    }
    if (f.ctrPrem > 0) h += `<div class="small muted">All told it has been paid ${fmtMoney(f.ctrPrem / 1e6)} above the market on state orders.</div>`;
    return h;
  },

  // The firms' lobbying on the budget bill before the house, for the bill's card (ui-views.js).
  budgetLobbyHtml(c, g) {
    const B = c.budgetBill;
    if (!B || !B.lobby || typeof budgetLobbyRows !== 'function') return '';
    const rows = budgetLobbyRows(c, B);
    if (!rows.length) return '';
    const sw = budgetFirmSway(g, c, budgetDraftPolicy(c, B.to)) * 100, free = GOVS[c.gov].elections === 'free';
    const row = r => `<div class="kv small"><span>${this.firmSwatch(r.f)} <a href="#" data-act="firm" data-id="${r.f.id}" data-open="1">${esc(r.f.name)}</a>${r.line ? ` <span class="muted">over ${esc(budgetLineName(r.line))}</span>` : ''}</span><span class="${r.spent > 0 ? 'good' : 'bad'}">${fmtMoney(Math.abs(r.spent) / 1e6)} ${r.spent > 0 ? 'for' : 'against'}</span></div>`;
    return `<div class="small" style="margin-top:4px" title="${free ? 'Lobbying of deputies.' : 'With no free parliament, this is bribery: it raises corruption.'} Each firm weighs the bill by what it does to its profit: its state contracts on each spending line, the taxes its owner pays, the tariff on what it makes and buys.">🏭 <b>Firms</b> have spent <b class="good">${fmtMoney((B.lobby.for || 0) / 1e6)}</b> for, <b class="bad">${fmtMoney((B.lobby.against || 0) / 1e6)}</b> against${free ? '' : ' in bribes'}: support <b class="${sw >= 0 ? 'good' : 'bad'}">${fmtSigned(sw, Math.abs(sw) < 1 ? 1 : 0)} points</b></div>${rows.slice(0, 5).map(row).join('')}`;
  },

  // The firms' political spending, compact, for the firms table.
  firmPoliticsCell(c, f) {
    const R = c.reform, now = R && R.lobby && R.lobby.by ? R.lobby.by[f.id] || 0 : 0;
    const tot = (f.lobbied || 0) + (f.donated || 0), paper = typeof firmPaper === 'function' ? firmPaper(c, f) : null;
    const g = App.game, strike = g && typeof firmStriking === 'function' && firmStriking(g, f);
    const ctr = f.ctr ? Object.values(f.ctr).reduce((a, x) => a + x.v, 0) : 0;
    const bb = c.budgetBill && c.budgetBill.lobby && c.budgetBill.lobby.by ? c.budgetBill.lobby.by[f.id] || 0 : 0;
    const marks = `${ctr > 0 ? ` <span title="State contracts: ${esc(fmtMoney(yearlyOf(ctr) / 1e6))} a year of the state's purchases come from its works">🏛</span>` : ''}${bb ? ` <span class="${bb > 0 ? 'good' : 'bad'}" title="Lobbying ${bb > 0 ? 'for' : 'against'} the budget before the house">${bb > 0 ? '＋' : '－'}budget</span>` : ''}${strike ? ' <span class="bad" title="On an investment strike: builds and buys nothing">⛔</span>' : ''}${f.abroad > 0 ? ` <span class="warn" title="${esc(fmtMoney(f.abroad / 1e6))} moved abroad">✈</span>` : ''}${R && R.threats && R.threats[f.id] != null ? ' <span class="bad" title="Has threatened to stop investing if the bill passes">⚠</span>' : ''}`;
    if (!tot && !paper) return marks || '<span class="muted">·</span>';
    return `${marks}${tot ? fmtMoney(tot / 1e6) : ''}${paper ? ` <span title="Owns ${esc(paper.paper)}">📰</span>` : ''}${now ? `<div class="${now > 0 ? 'good' : 'bad'}" title="Spent on the bill before the house">${now > 0 ? 'for' : 'against'} the bill</div>` : ''}`;
  },

  // The firm card's "In politics" block: lobbying, party money, its paper, and the bill before the house.
  firmPoliticsHtml(c, g, f) {
    const R = c.reform, now = R && R.lobby && R.lobby.by ? R.lobby.by[f.id] || 0 : 0;
    const paper = typeof firmPaper === 'function' ? firmPaper(c, f) : null;
    const party = f.party != null ? (c.parties || []).find(p => p.id === f.party) : null;
    const B = c.budgetBill, bb = B && B.lobby && B.lobby.by ? B.lobby.by[f.id] || 0 : 0;
    if (!f.lobbied && !f.donated && !paper && !now && !bb) return '';
    let h = `<div class="gs-sub" style="margin-top:6px">In politics</div>`;
    if (bb) { const line = B.lobby.line && B.lobby.line[f.id]; h += `<div class="kv small" title="What it has spent for or against the budget bill while it has been before the house, and the line that moves its profit most."><span>On the budget bill${line ? ` (${esc(budgetLineName(line))})` : ''}</span><b class="${bb > 0 ? 'good' : 'bad'}">${fmtMoney(Math.abs(bb) / 1e6)} ${bb > 0 ? 'for' : 'against'}</b></div>`; }
    if (now && R) h += `<div class="kv small" title="What it has spent for or against the bill while it has been before the house."><span>On the bill: <a href="#" data-act="lawpick" data-cat="${R.cat}" data-opt="${R.opt}">${esc(LAW_CATS[R.cat].opts[R.opt].name)}</a></span><b class="${now > 0 ? 'good' : 'bad'}">${fmtMoney(Math.abs(now) / 1e6)} ${now > 0 ? 'for' : 'against'}</b></div>`;
    if (f.lobbied) h += `<div class="kv small" title="All it has spent lobbying for and against bills.${GOVS[c.gov].elections === 'free' ? '' : ' Here that is bribery, and it raises corruption.'}"><span>Spent lobbying</span><b>${fmtMoney(f.lobbied / 1e6)}</b></div>`;
    if (f.donated) h += `<div class="kv small" title="All it has given to parties before elections."><span>Given to parties</span><span><b>${fmtMoney(f.donated / 1e6)}</b>${party ? ` · last to <span class="swatch" style="background:${party.color}"></span>${esc(party.name)}` : ''}</span></div>`;
    if (paper) h += `<div class="kv small" title="An owned paper's slant and attitude follow its owner."><span>Owns the paper</span><b>📰 ${esc(paper.paper)}</b></div>`;
    return h;
  },

  // The firms for and against a law change (shown where a law is weighed), and, for the bill before
  // the house, the money they have spent on it and how far it has moved support.
  firmsOnLawHtml(c, cat, opt) {
    if (typeof firmsOnLaw !== 'function' || !c.firms || !c.firms.length) return '';
    const L = firmsOnLaw(c, cat, opt);
    const R = c.reform, g = App.game;
    const V = R && R.cat === cat && R.opt === opt && typeof firmLobbyView === 'function' && g ? firmLobbyView(g, c) : null;
    const spent = V && (V.for > 0 || V.against > 0);
    if (!L.length && !spent) return '';
    const name = x => `<a href="#" data-act="firm" data-id="${x.f.id}" data-open="1">${esc(x.f.name)}</a>`;
    const pro = L.filter(x => x.v > 0), con = L.filter(x => x.v < 0);
    let h = `<div class="small biz-onlaw" style="margin-top:3px" title="What the great firms think of this change, from what they own. They lobby on the bill before the house.">🏭 <b>Firms</b> <span>${pro.length ? `<span class="good">for:</span> ${pro.slice(0, 3).map(name).join(', ')}${pro.length > 3 ? ` +${pro.length - 3}` : ''}` : ''}${pro.length && con.length ? ' · ' : ''}${con.length ? `<span class="bad">against:</span> ${con.slice(0, 3).map(name).join(', ')}${con.length > 3 ? ` +${con.length - 3}` : ''}` : ''}</span>`;
    if (spent) {
      const pts = V.sway * 100, top = V.rows.slice(0, 3).map(r => `${name(r)} <span class="${r.spent > 0 ? 'good' : 'bad'}">${fmtMoney(Math.abs(r.spent) / 1e6)}</span>`).join(', ');
      const free = GOVS[c.gov].elections === 'free';
      h += `<div title="${free ? 'Lobbying of deputies and officials.' : 'With no free parliament, this is bribery: it raises corruption.'}">Firms have spent <b class="good">${fmtMoney((V.for || 0) / 1e6)}</b> for, <b class="bad">${fmtMoney((V.against || 0) / 1e6)}</b> against${free ? '' : ' in bribes'}: support <b class="${pts >= 0 ? 'good' : 'bad'}">${fmtSigned(pts, Math.abs(pts) < 1 ? 1 : 0)} points</b>${top ? ` <span class="muted">· most:</span> ${top}` : ''}</div>`;
    }
    const TH = R && R.cat === cat && R.opt === opt && R.threats ? Object.keys(R.threats).map(id => c.firms.find(f => f.id === +id)).filter(Boolean) : [];
    if (TH.length) h += `<div class="bad" title="Their owners say they will stop investing and move money abroad if it passes. Deputies and officials count the jobs at stake; an owner who has bluffed before counts for less.">⚠ Threaten to stop investing if it passes: ${TH.slice(0, 3).map(f => name({ f })).join(', ')}${TH.length > 3 ? ` +${TH.length - 3}` : ''}</div>`;
    return h + '</div>';
  },

  // A compact note of the firms' lobbying on the bill before the house (the Legislature's head).
  gsLobbyNote(g, c) {
    const V = typeof firmLobbyView === 'function' ? firmLobbyView(g, c) : null;
    if (!V || !(V.for > 0 || V.against > 0)) return '';
    const pts = V.sway * 100;
    return ` · <span title="Firms have spent ${esc(fmtMoney((V.for || 0) / 1e6))} for and ${esc(fmtMoney((V.against || 0) / 1e6))} against this bill.">firms: <b class="${pts >= 0 ? 'good' : 'bad'}">${fmtSigned(pts, Math.abs(pts) < 1 ? 1 : 0)} pts</b></span>`;
  },

  // The Ownership map mode's legend: the nation's firms by colour, the small owners and the state.
  ownershipLegendHtml(g) {
    const c = this.player() || (this.selected != null ? g.countries[this.selected] : null);
    const F = c ? firmsOf(c) : [];
    return `<div class="small"><b>Ownership</b>: each province by the firm that owns most of its works, paler where small owners hold the rest.</div>
      ${F.map(f => `<div class="row small">${this.firmSwatch(f)} <a href="#" data-act="firm" data-id="${f.id}" data-open="1">${esc(f.name)}</a></div>`).join('')}
      <div class="row small"><span class="swatch" style="background:rgb(196,184,160);width:10px;height:10px"></span> small owners · <span class="swatch" style="background:rgb(96,108,128);width:10px;height:10px"></span> mostly the state</div>`;
  },
});
