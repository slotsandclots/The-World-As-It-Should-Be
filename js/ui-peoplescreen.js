'use strict';
// The people screen: the population as people, not only numbers (the owner asked for a dedicated screen
// with "little tidbits like what's happening in the country, what people desire"). Left: the people at a
// glance, the talk of the country (voices.js: each line one quantity of the simulation, told in words) and
// what has lately changed for them (the people's entries of the changes report). Right: each class's
// household budget good by good and what it lacks, what the people want and how many want it, the
// provinces as places people live, and the peoples and faiths. Read-only on the simulation.

const PS_TIER_COLORS = { basic: '#c9a45a', everyday: '#7fae5a', luxury: '#b48ad0', finery: '#8e5fb0', saved: '#5b8cc8', borrowed: '#e2705f' };

Object.assign(UI, {
  openPeopleScreen() {
    if (typeof Workspace === 'undefined') { this.tab = 'pops'; this.renderTab(); return; }
    const vw = window.innerWidth, vh = window.innerHeight;
    const w = Math.min(1040, vw - 40), h = Math.min(700, vh - 90);
    Workspace.openWindow('peoplescreen', null, null, { x: Math.max(12, Math.round((vw - w) / 2) - 200), y: 70, w, h });
  },

  viewPeopleScreen(c, g) {
    const ps = this.ps || (this.ps = { tab: 'families' });
    const t = (k, label) => `<button class="${ps.tab === k ? 'active' : ''}" data-act="pstab" data-k="${k}">${label}</button>`;
    const right = ps.tab === 'wants' ? this.psWantsHtml(c, g) : ps.tab === 'places' ? this.psPlacesHtml(c, g) : ps.tab === 'peoples' ? this.peoplesHtml(c, g) + this.societyHtml(c, g) : ps.tab === 'schools' ? this.psSchoolsHtml(c, g) : this.psFamiliesHtml(c, g);
    return `<div class="gs ps">${this.psLeftHtml(c, g)}<div class="gs-right"><div class="gs-tabs">${t('families', 'Households')}${t('wants', 'What they want')}${t('places', 'Where they live')}${t('peoples', 'Peoples and faiths')}${t('schools', 'Church and schools')}</div>${right}</div></div>`;
  },

  psLeftHtml(c, g) {
    const E = c.econ, H = c.hist || {};
    const kv = (k, v, cls, tip) => `<div class="kv"${tip ? ` title="${esc(tip)}"` : ''}><span>${k}</span><span class="${cls || ''}">${v}</span></div>`;
    const popH = (H.pop || []).filter(x => x != null);
    const yr = popH.length > 12 ? popH[popH.length - 1] / Math.max(1e-9, popH[popH.length - 13]) - 1 : null;
    let h = `<div class="gs-left"><div class="gs-box gs-head"><div class="gs-title">${icon('pops', 15)} The people of ${esc(c.name)}</div>
      ${kv('People', fmtPop(c.pop) + (yr != null ? ` <span class="muted small">${fmtSigned(yr * 100, 1)}% in a year</span>` : ''))}
      ${kv('In the towns', pct(c.urbanShare || 0) + ((c.slumShare || 0) > 0.005 ? ` <span class="${(c.slumShare || 0) > 0.03 ? 'bad' : 'muted'} small">· ${pct(c.slumShare, 1)} of all in slums</span>` : ''))}
      ${kv('Living standard', `${(E.avgSol || 0).toFixed(0)} <span class="muted small">· contentment ${fmtSigned(E.contentment || 0, 0)}</span>`, (E.contentment || 0) < -5 ? 'bad' : (E.contentment || 0) > 5 ? 'good' : '', 'How well the people live, against what each class expects')}
      ${kv('Out of work', pct(E.unemployment || 0, 1), (E.unemployment || 0) > 0.08 ? 'bad' : '')}
      ${kv('Can read', pct(E.literacy || 0), '', E.school ? `Children of school age taught: ${pct(E.school.q || 0)} (state schools ${pct((E.school.st || 0) / Math.max(1, E.school.kids))}, church schools ${pct((E.school.ch || 0) / Math.max(1, E.school.kids))}, private schools ${pct((E.school.pv || 0) / Math.max(1, E.school.kids))}). Literacy follows them as they grow up.` : '')}
      ${c.elderly != null ? kv('Old', pct(c.elderly), '', 'Too old to work') : ''}</div>`;
    const V = typeof peopleVoices === 'function' ? peopleVoices(g, c, 12) : [];
    h += `<div class="gs-box"><div class="gs-sub">Talk of the country</div>${V.length ? `<ul class="ps-voices">${V.map(v => `<li class="${v.tone || ''}${v.prov != null ? ' click' : ''}"${v.prov != null ? ` data-act="psprov" data-prov="${v.prov}" title="Show ${esc(g.world.provinces[v.prov].name)}"` : ''}>${esc(v.text)}</li>`).join('')}</ul>` : '<p class="small muted">The country is quiet.</p>'}</div>`;
    h += this.psLatelyHtml(c, g);
    return h + '</div>';
  },

  // The church and the schools (faith.js): who teaches the children and who pays; the church's money.
  psSchoolsHtml(c, g) {
    const E = c.econ, S = E.school, ch = c.church;
    if (!S || !ch) return '<div class="card"><p class="small muted">The schools are counted at the end of the first month.</p></div>';
    const kv = (k, v, cls, tip) => `<div class="kv"${tip ? ` title="${esc(tip)}"` : ''}><span>${k}</span><span class="${cls || ''}">${v}</span></div>`;
    const kids = Math.max(1, S.kids), money = v => fmtMoney(v) + ' a month';
    const L = c.laws || {}, runs = churchRunsSchools(c), stRuns = stateRunsSchools(c);
    const faith = typeof faithName === 'function' ? faithName(g, c.faith) : 'the faith';
    const who = runs ? `The church runs the nation's schools, paid by the state for each child it teaches.` : stRuns ? `The state runs schools for every child the church and private schools do not take.` : `The state runs no schools of its own: the church teaches from its own money and the well-off pay for private schools.`;
    const moved = S.moved || 0;
    let h = `<div class="card"><h3>${icon('pops', 14)} Who teaches the children</h3>
      <p class="small">${esc(who)} ${L.church === 'secular' && stRuns && ch && S.seats.c > 1 ? '<span class="bad">The secular state is taking over the church\'s schoolrooms.</span>' : ''}${moved > 1 ? '<span class="muted">State schoolrooms are being handed to the church.</span>' : ''}</p>
      ${kv('Children of school age', fmtPop(S.kids))}
      ${kv('Taught', pct(S.q || 0), (S.q || 0) < 0.5 ? 'bad' : '', 'Children in a seat with a teacher, out of all of school age. Literacy follows them as they grow up.')}
      ${kv('In state schools', `${pct(S.st / kids)} <span class="muted small">· ${fmtPop(S.seats.s)} seats</span>`)}
      ${kv('In church schools', `${pct(S.ch / kids)} <span class="muted small">· ${fmtPop(S.seats.c)} seats, children of ${esc(faith)} only</span>`)}
      ${kv('In private schools', `${pct(S.pv / kids)} <span class="muted small">· ${fmtPop(S.seats.v)} seats, paid by the families</span>`)}
      ${kv('Teachers and school staff', fmtPop(S.teachers) + (S.clergyTeach > 1 ? ` <span class="muted small">· ${fmtPop(S.clergyTeach)} of them clergy</span>` : ''), '', `A teacher takes ${Math.round(S.pupils)} children and is paid a clerk's going wage (${fmtMoney(S.wage)} a month).`)}
      ${kv('Education budget to teachers and staff', money(S.eduClerks))}
      ${S.built > 0 ? kv('New schoolrooms going up', money(S.built)) : ''}
      ${S.fees > 0 ? kv('School fees paid by families', money(S.fees)) : ''}</div>`;
    const CL = churchLoyalty(c);
    h += `<div class="card"><h3>The church of ${esc(faith)}</h3>
      <p class="small">${esc(LAW_CATS.church.opts[L.church].name)}: ${L.church === 'state' ? 'the state collects a church tax for it' : L.church === 'secular' ? 'nothing is collected for it; it lives on what the devout give' : 'believers give as they choose'} (${pct(CHURCH.TITHE[L.church] || 0, 1)} of believers' income).</p>
      ${kv('Tithes', money(ch.tithe))}
      ${ch.aid + ch.grant > 0 ? kv('The state\'s grants for its schools', money(ch.aid + ch.grant)) : ''}
      ${kv('Priests\' stipends', money(ch.stip))}
      ${kv('Running its schools', money(ch.run || 0))}
      ${ch.build > 0 ? kv('Building schoolrooms', money(ch.build)) : ''}
      ${kv('In hand', fmtMoney(ch.cash))}
      ${kv('Its share of the pupils', pct(ch.share || 0))}
      ${kv('Income against recent years', fmtSigned(((ch.inc || 0) / Math.max(1e-9, ch.incAvg || ch.inc || 1) - 1) * 100, 0) + '%', (ch.inc || 0) < (ch.incAvg || 0) * 0.9 ? 'bad' : '')}
      ${kv('What it means to the clergy', fmtSigned(CL.purse + CL.schools, 0) + ' loyalty', CL.purse + CL.schools < -2 ? 'bad' : CL.purse + CL.schools > 2 ? 'good' : '', 'From the church\'s income against the last five years and its share of the schools')}
      ${(ch.hurt || 0) > 0.05 ? '<p class="small bad">The church has lost income or schools lately: the devout are stirring.</p>' : ''}</div>`;
    // The provinces where the fewest children are taught.
    const ps = provincesOf(g, c.id).filter(p => p.sch && p.sch.q != null && p.pop > 0).sort((a, b) => a.sch.q - b.sch.q).slice(0, 5);
    if (ps.length) h += `<div class="card"><h3>Where the fewest are taught</h3>${ps.map(p => { const bel = believersOf(p, c); return `<div class="kv click" data-act="psprov" data-prov="${p.id}"><span>${esc(p.name)}</span><span>${pct(p.sch.q)} taught${runs && bel < 0.7 ? ` <span class="bad small">· ${pct(1 - bel)} not of ${esc(faith)}, shut out of church schools</span>` : ''}</span></div>`; }).join('')}</div>`;
    return h;
  },

  // What changed for the people in the last months: the people's and prices' entries of the report
  // (changes.js), which the report keeps for the player's nation.
  psLatelyHtml(c, g) {
    const C = g.changes;
    if (!C || C.player !== c.id || !C.months) return '';
    const rows = [];
    for (let i = C.months.length - 1; i >= 0 && rows.length < 6; i--) {
      const M = C.months[i];
      for (const it of M.items || []) if ((it.cat === 'people' || it.cat === 'prices') && rows.length < 6) rows.push({ m: M.m, it });
    }
    if (!rows.length) return '';
    return `<div class="gs-box"><div class="gs-sub">Lately</div>${rows.map(r => `<div class="ps-lately small"><span class="muted">${esc(gameDate(g, r.m))}</span> <span class="${r.it.good === true ? 'good' : r.it.good === false ? 'bad' : ''}">${esc(r.it.text)}</span>${r.it.causes && r.it.causes.length ? ` <span class="muted">(${esc(r.it.causes.map(x => x[0].toLowerCase()).join(', '))})</span>` : ''}</div>`).join('')}</div>`;
  },

  // One card per class: who they are, what a head of them takes home and where it goes, what they lack.
  psFamiliesHtml(c, g) {
    const E = c.econ;
    const lives = POP_KEYS.map(t => classLife(g, c, t)).filter(L => L && L.N >= 500).sort((a, b) => b.N - a.N);
    let h = '<div class="ps-cards">';
    for (const L of lives) {
      const mood = L.sol - L.expect, wants = classWants(g, c, L).filter(w => w.key !== 'shortage').slice(0, 2);
      // Where the month's pay goes, by basket.
      const tierCost = { basic: 0, everyday: 0, luxury: 0, finery: 0 };
      const tierOf = {};
      for (const tier of ['basic', 'everyday', 'luxury', 'finery']) for (const gr of NEEDS[tier]) for (const gk of gr.goods) if (!tierOf[gk]) tierOf[gk] = tier;
      if (L.tiers) for (const x of L.goods) {
        const F = E.fulfill && E.fulfill[x.key] != null ? E.fulfill[x.key] : 1;
        for (const tier of ['basic', 'everyday', 'luxury', 'finery']) tierCost[tier] += (L.tiers[tier] || 0) * E.vec[tier][x.key] * E.prices[x.key] * F;
      }
      const inc = Math.max(1e-9, L.inc), total = Math.max(inc, L.spend);
      const seg = (k, v, label) => v > 1e-6 ? `<i style="width:${(v / total * 100).toFixed(1)}%;background:${PS_TIER_COLORS[k]}" title="${esc(label)}: ${voiceMoney(v)} a head (${pct(v / inc)} of pay)"></i>` : '';
      const top = L.goods.filter(x => x.cost > 1e-5).sort((a, b) => b.cost - a.cost).slice(0, 5);
      const homes = L.where.slice(0, 2).map(x => `${esc(x.p.name)} <span class="muted">${fmtPop(x.n)}</span>`).join(', ');
      h += `<div class="ps-card" data-tip="pop:${L.t}">
        <div class="ps-card-head"><b>${esc(L.name)}</b><span class="muted">${fmtPop(L.N)} · ${pct(L.share, L.share < 0.1 ? 1 : 0)}</span></div>
        <div class="ps-mood" title="Living standard ${L.sol.toFixed(0)}; the class expects ${L.expect}"><span class="ps-mood-track"><i style="width:${Math.min(100, L.sol).toFixed(0)}%" class="${mood < -5 ? 'bad' : mood > 5 ? 'good' : ''}"></i><b style="left:${L.expect}%"></b></span><span class="${mood < -5 ? 'bad' : mood > 5 ? 'good' : 'muted'} small">${mood < -15 ? 'struggling' : mood < -5 ? 'getting by badly' : mood > 15 ? 'thriving' : mood > 5 ? 'comfortable' : 'getting by'}</span></div>
        <div class="small">${esc(voiceCap(voiceA(L.one)))} ${L.t === 'peasants' ? 'lives on a harvest worth' : 'takes home'} <b>${voiceMoney(L.inc)}</b> a month${L.saved > inc * 0.02 ? `, puts by <span class="good">${voiceMoney(L.saved)}</span>` : L.saved < -inc * 0.02 ? `, spends <span class="bad">${voiceMoney(-L.saved)}</span> more than that` : ''}; savings ${voiceMoney(L.wealth)} a head.</div>
        <div class="ps-spend">${seg('basic', tierCost.basic, 'Basic needs: food, clothes, fuel')}${seg('everyday', tierCost.everyday, 'Everyday goods: more food and clothes, furniture, appliances, fuel')}${seg('luxury', tierCost.luxury, 'Comforts: appliances, furniture, good clothes, books')}${seg('finery', tierCost.finery, 'Finery: jewels, silver, fine tailoring, motor cars')}${seg(L.saved >= 0 ? 'saved' : 'borrowed', Math.abs(L.saved), L.saved >= 0 ? 'Saved' : 'Spent from savings')}</div>
        <div class="small ps-goods">${top.map(x => `<span title="${esc(x.name)}: ${pct(x.ratio)} of its usual price${x.met < 0.95 ? `, ${pct(x.met)} of demand met` : ''}" class="${x.ratio > 1.35 || x.met < 0.9 ? 'bad' : ''}">${esc(x.name)} ${voiceMoney(x.cost)}</span>`).join('')}</div>
        <div class="small muted">${L.joblessRate > 0.005 ? `<span class="${L.joblessRate > 0.08 ? 'bad' : 'warn'}">${fmtPop(L.jobless)} out of work</span> · ` : ''}${L.tenant && L.slum > 0.01 ? `<span class="${L.slum > 0.06 ? 'bad' : ''}">${pct(L.slum)} in slums</span> · ` : ''}most in ${homes}</div>
        ${wants.length ? `<div class="ps-wants">${wants.map(w => `<div class="small"><b>Want:</b> ${esc(w.text)} <span class="muted">${esc(w.why)}</span></div>`).join('')}</div>` : '<div class="small good ps-wants">Want for nothing they can name.</div>'}
      </div>`;
    }
    h += '</div>';
    return h + `<p class="small muted gs-legend">Money is a head, a month. Bar: <span style="color:${PS_TIER_COLORS.basic}">■</span> basic needs, <span style="color:${PS_TIER_COLORS.everyday}">■</span> everyday goods, <span style="color:${PS_TIER_COLORS.luxury}">■</span> luxuries, <span style="color:${PS_TIER_COLORS.saved}">■</span> saved, <span style="color:${PS_TIER_COLORS.borrowed}">■</span> drawn from savings. Hover a class for its basket and price squeezes.</p>`;
  },

  // Every want of every class, gathered: what it is, who wants it and how many people they are.
  psWantsHtml(c, g) {
    const by = {};
    for (const t of POP_KEYS) {
      const L = classLife(g, c, t);
      if (!L || L.N < 500) continue;
      for (const w of classWants(g, c, L)) {
        const k = w.key + ':' + w.text, o = by[k] || (by[k] = { text: w.text, key: w.key, n: 0, w: 0, who: [], why: [] });
        o.n += L.N; o.w += w.w * L.N; o.who.push(L.name.toLowerCase()); o.why.push([L.name, w.why]);
      }
    }
    const rows = Object.values(by).sort((a, b) => b.w - a.w);
    if (!rows.length) return '<p class="small muted">The people want for nothing they can name.</p>';
    const max = Math.max(...rows.map(r => r.n));
    const KIND = { work: 'Jobs', food: 'Food', everyday: 'Goods', luxury: 'Goods', shortage: 'Goods', home: 'Homes', land: 'Land', care: 'Care', demand: 'A law' };
    let h = '<div class="ps-wantlist">';
    for (const r of rows) {
      h += `<div class="gs-box ps-want"><div class="ps-want-head"><span class="ps-kind">${KIND[r.key] || ''}</span><b>${esc(r.text)}</b><span class="muted small">${fmtPop(r.n)} people</span></div>
        <div class="es-bar-track"><i style="width:${(r.n / max * 100).toFixed(1)}%"></i></div>
        <div class="small">Wanted by ${esc(voiceList(r.who))}.</div>
        ${(new Set(r.why.map(x => x[1]))).size === 1 ? `<div class="small muted">${esc(r.why[0][1])}</div>` : r.why.slice(0, 3).map(([n, why]) => `<div class="small muted"><b>${esc(n)}:</b> ${esc(why)}</div>`).join('')}</div>`;
    }
    return h + '</div><p class="small muted gs-legend">A want is a basket a class cannot fill, work it cannot find, a home or land it lacks, care that does not reach it, or a law its movement demands. Bar: how many people share it.</p>';
  },

  // The provinces as places people live: their towns, slums, jobs, food, the roads and the mood.
  psPlacesHtml(c, g) {
    const provs = g.world.provinces.filter(p => p.owner === c.id && p.pops).sort((a, b) => b.pop - a.pop);
    const mv = g._moves && g._moves.by, inN = {}, outN = {};
    if (mv) for (const k in mv) { const m = mv[k]; outN[m.from] = (outN[m.from] || 0) + m.n; inN[m.to] = (inN[m.to] || 0) + m.n - m.dead; }
    let h = `<table class="list small ps-places"><tr><th>Province</th><th class="num">People</th><th class="num" title="Living in the towns">Towns</th><th class="num" title="Living standard of all who live there">Living</th><th class="num">Jobless</th><th class="num">Slums</th><th class="num" title="Unrest">Unrest</th><th class="num" title="Moving in and out this season">Roads</th><th>What is happening</th></tr>`;
    for (const p of provs) {
      const sol = provinceSol(p), U = urbanPop(p);
      let idle = 0; for (const t of ['laborers', 'workers', 'clerks']) idle += joblessOf(p, t);
      const un = typeof provinceUnrest === 'function' ? provinceUnrest(g, p) : null;
      const now = p.famine ? '<span class="bad">famine</span>' : p.harvest ? `<span class="bad">${esc(p.harvest.cause)}</span>` : (p.hunger || 0) > 0.3 ? '<span class="warn">hunger</span>' : p.occ != null ? '<span class="bad">occupied</span>' : p.refugees && Object.keys(p.refugees).length ? '<span class="warn">refugees</span>' : '';
      const io = (inN[p.id] || 0) - (outN[p.id] || 0);
      h += `<tr class="click" data-act="psprov" data-prov="${p.id}"><td>${esc(p.name)}${p.id === c.capital ? ' ★' : ''}</td><td class="num">${fmtPop(p.pop)}</td><td class="num">${pct(U / Math.max(1, p.pop))}</td>
        <td class="num ${sol < 30 ? 'bad' : sol > 50 ? 'good' : ''}">${sol.toFixed(0)}</td><td class="num ${idle / Math.max(1, p.pop) > 0.02 ? 'bad' : ''}">${idle >= 1 ? fmtPop(idle) : '—'}</td>
        <td class="num ${(p.slum || 0) > 0.06 ? 'bad' : ''}">${(p.slum || 0) > 0.005 ? pct(p.slum) : '—'}</td><td class="num ${un > 40 ? 'bad' : ''}">${un == null ? '' : un.toFixed(0)}</td>
        <td class="num ${io < -100 ? 'bad' : io > 100 ? 'good' : 'muted'}">${Math.abs(io) >= 100 ? (io > 0 ? '+' : '−') + fmtPop(Math.abs(io)) : '—'}</td><td>${now}</td></tr>`;
    }
    return h + '</table><p class="small muted gs-legend">Click a province to see it on the map. Roads: people who arrived less those who left this season (the dead on the way not counted as arriving). Fewer set out on a long road, and railways shorten the way (open a province to see its way to the capital).</p>';
  },
});
