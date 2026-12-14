'use strict';
// The people screen: the population as people, not only numbers (the owner asked for a dedicated screen
// with "little tidbits like what's happening in the country, what people desire"). Left: the people at a
// glance, the talk of the country (voices.js: each line one quantity of the simulation, told in words) and
// what has lately changed for them (the people's entries of the changes report). Right: a few named families
// to follow through the years (households.js), each class's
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
    const ps = this.ps || (this.ps = { tab: 'folk' });
    const t = (k, label) => `<button class="${ps.tab === k ? 'active' : ''}" data-act="pstab" data-k="${k}">${label}</button>`;
    const right = ps.tab === 'wants' ? this.psWantsHtml(c, g) : ps.tab === 'places' ? this.psPlacesHtml(c, g) : ps.tab === 'peoples' ? this.peoplesHtml(c, g) + this.societyHtml(c, g) : ps.tab === 'schools' ? this.psSchoolsHtml(c, g) : ps.tab === 'families' ? this.psFamiliesHtml(c, g) : this.psFolkHtml(c, g);
    return `<div class="gs ps">${this.psLeftHtml(c, g)}<div class="gs-right"><div class="gs-tabs">${t('folk', 'Families')}${t('families', 'Households')}${t('wants', 'What they want')}${t('places', 'Where they live')}${t('peoples', 'Peoples and faiths')}${t('schools', 'Church and schools')}</div>${right}</div></div>`;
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
      ${this.psStateServicesHtml(c, g, kv)}</div>`;
    h += this.psAgesHtml(g, c);
    const V = typeof peopleVoices === 'function' ? peopleVoices(g, c, 12) : [];
    h += `<div class="gs-box"><div class="gs-sub">Talk of the country</div>${V.length ? `<ul class="ps-voices">${V.map(v => `<li class="${v.tone || ''}${v.prov != null ? ' click' : ''}"${v.prov != null ? ` data-act="psprov" data-prov="${v.prov}" title="Show ${esc(g.world.provinces[v.prov].name)}"` : ''}>${esc(v.text)}</li>`).join('')}</ul>` : '<p class="small muted">The country is quiet.</p>'}</div>`;
    h += this.psLatelyHtml(c, g);
    return h + '</div>';
  },

  // The age pyramid (ages.js): children, the working age and the old, men on the left and women on the right,
  // each bar as wide as the people in a year of its ages; the men the wars took drawn hollow. Of the nation,
  // or of one province (p).
  psAgesHtml(g, c, p) {
    const V = typeof agesView === 'function' ? agesView(g, c, p) : null;
    if (!V) return c.elderly != null ? `<div class="gs-box"><div class="gs-sub">Young and old</div><div class="kv"><span>Old</span><span>${pct(c.elderly)}</span></div></div>` : '';
    const rows = [['65 and over', V.old, 15, 0], ['15 to 64', V.work, 50, V.hole], ['Under 15', V.kids, 15, 0]];
    const max = Math.max(...rows.map(r => (r[1] / 2 + r[3]) / r[2])) || 1;
    const w = v => (v / max * 100).toFixed(1);
    const bar = (side, r) => `<span class="ps-pyr-${side}"><i style="width:${w(r[1] / 2 / r[2])}%"></i>${side === 'm' && r[3] > 0 ? `<s style="width:${w(r[3] / r[2])}%" title="${fmtPop(r[3])} men the wars took"></s>` : ''}</span>`;
    let h = `<div class="gs-box ps-ages"><div class="gs-sub">Young and old${p ? ' in ' + esc(p.name) : ''}</div><div class="ps-pyr">`;
    for (const r of rows) h += `<div class="ps-pyr-row" title="${esc(r[0])}: ${fmtPop(r[1])} people, ${pct(r[1] / V.people)}">${bar('m', r)}<span class="ps-pyr-lab">${esc(r[0])}<b>${pct(r[1] / V.people)}</b></span>${bar('f', r)}</div>`;
    h += `</div><div class="small muted ps-pyr-key"><span>men</span><span>women</span></div>`;
    if (V.hole >= 100) h += `<div class="small bad">${fmtPop(V.hole)} men of working age lost to the wars (one in ${Math.max(2, Math.round(1 / Math.max(1e-6, V.holeShare)))}).</div>`;
    if (V.away >= 100) h += `<div class="small warn">${fmtPop(V.away)} men away with the army.</div>`;
    if (V.birthsLost > 0.01) h += `<div class="small bad">Births down ${pct(V.birthsLost)}: fewer marry while the men are missing.</div>`;
    return h + '</div>';
  },

  // The church and the schools (faith.js): who teaches the children and who pays; the church's money.
  psSchoolsHtml(c, g) {
    const E = c.econ, S = E.school, ch = c.church;
    if (!S || !ch) return '<div class="card"><p class="small muted">The schools are counted at the end of the first month.</p></div>';
    const kv = (k, v, cls, tip) => `<div class="kv"${tip ? ` title="${esc(tip)}"` : ''}><span>${k}</span><span class="${cls || ''}">${v}</span></div>`;
    const kids = Math.max(1, S.kids), money = v => fmtMoney(v / 1e6) + ' a month'; // the school accounts are in thousands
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
      ${kv('Teachers and school staff', fmtPop(S.teachers) + (S.clergyTeach > 1 ? ` <span class="muted small">· ${fmtPop(S.clergyTeach)} of them clergy</span>` : ''), '', `A teacher takes ${Math.round(S.pupils)} children and is paid a clerk's going wage (${voiceMoney(S.wage)} a month).`)}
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
      ${kv('In hand', fmtMoney(ch.cash / 1e6))}
      ${kv('Its share of the pupils', pct(ch.share || 0))}
      ${kv('Income against recent years', fmtSigned(((ch.inc || 0) / Math.max(1e-9, ch.incAvg || ch.inc || 1) - 1) * 100, 0) + '%', (ch.inc || 0) < (ch.incAvg || 0) * 0.9 ? 'bad' : '')}
      ${kv('What it means to the clergy', fmtSigned(Math.round(CL.purse + CL.schools) || 0, 0) + ' loyalty', CL.purse + CL.schools < -2 ? 'bad' : CL.purse + CL.schools > 2 ? 'good' : '', 'From the church\'s income against the last five years and its share of the schools')}
      ${(ch.hurt || 0) > 0.05 ? '<p class="small bad">The church has lost income or schools lately: the devout are stirring.</p>' : ''}</div>`;
    // The provinces where the fewest children are taught.
    const ps = provincesOf(g, c.id).filter(p => p.sch && p.sch.q != null && p.pop > 0).sort((a, b) => a.sch.q - b.sch.q).slice(0, 5);
    if (ps.length) h += `<div class="card"><h3>Where the fewest are taught</h3>${ps.map(p => { const bel = believersOf(p, c); return `<div class="kv click" data-act="psprov" data-prov="${p.id}"><span>${esc(p.name)}</span><span>${pct(p.sch.q)} taught${runs && bel < 0.7 ? ` <span class="bad small">· ${pct(1 - bel)} not of ${esc(faith)}, shut out of church schools</span>` : ''}</span></div>`; }).join('')}</div>`;
    return h;
  },

  // The doctors and the officials (14m step 2): who cares for the people, and who governs them where they live.
  psStateServicesHtml(c, g, kv) {
    let h = '';
    if (typeof healthWorkersOf === 'function') {
      const H = healthWorkersOf(g, c);
      h += kv('Doctors and nurses', `${H.per1000.toFixed(1)} a 1,000 <span class="muted small">· the state pays for ${pct(H.stateShare)} of the care</span>`, '',
        `${fmtPop(H.hands)} doctors, nurses and orderlies work in the practices, giving ${H.visits.toFixed(2)} visits a 1,000 people a month. The health budget buys their work (${pct(1 - H.stateShare)} is paid for by the people themselves). Care given lowers the death rate: the state's as the health-care law shares it, and what each class can pay for.`);
    }
    if (typeof officialsOfNation === 'function') {
      const O = officialsOfNation(g, c);
      h += kv('Officials at their posts', `${O.per1000.toFixed(1)} a 1,000 <span class="muted small">· ${pct(O.staffed)} of what the provinces need</span>`, O.staffed < 0.8 ? 'bad' : '',
        `${fmtPop(O.serving)} officials serve in the provinces, of the ${fmtPop(O.need)} they need to be run (a seat in each and more for each head). The administration and the police pay for ${fmtPop(O.posts)} posts at an official's pay (${voiceMoney(O.pay)} a month, about what a clerk earns). Where too few serve, the state's hold on the province weakens.`);
    }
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

  // Families to follow (households.js): a few named households, each a sample of its class in its province.
  // Who they are, how they live now, and their story, the newest line first.
  psFolkHtml(c, g) {
    const list = typeof householdsOf === 'function' ? householdsOf(g, c) : [];
    if (!list.length) return '<p class="small muted">No families to follow yet: their stories begin with the first month.</p>';
    const ps = this.ps || {}, open = ps.fam;
    const person = x => `${esc(x.name)}, ${x.age}`;
    let h = '<div class="ps-fams">';
    for (const f of list) {
      const v = householdView(g, f), all = open === v.id, lines = v.lines.slice().reverse(), shown = all ? lines : lines.slice(0, 6);
      const kids = v.kids.filter(k => !k.ward), wards = v.kids.filter(k => k.ward);
      const tell = k => `${person(k)}${k.serving ? ' <span class="warn">(with the army)</span>' : ''}`;
      const chips = [];
      if (v.gone) chips.push(`<span class="ps-chip bad">their story ended in ${esc(gameDate(g, v.gone.m))}</span>`);
      else {
        if (v.head.serving) chips.push('<span class="ps-chip warn">the head is with the army</span>');
        if (v.idle != null) chips.push(`<span class="ps-chip bad">out of work ${v.idle < 2 ? 'this month' : v.idle + ' months'}</span>`);
        if (v.hungry) chips.push('<span class="ps-chip bad">famine</span>');
        if (v.occupied) chips.push('<span class="ps-chip bad">under occupation</span>');
        if (v.slum) chips.push('<span class="ps-chip bad">in a slum</span>');
        chips.push(`<span class="ps-chip">${v.reads ? 'can read' : 'no one reads'}</span>`);
      }
      const mood = v.sol == null ? 0 : v.sol - v.expect;
      h += `<div class="gs-box ps-fam${v.gone ? ' gone' : ''}" data-fam="${v.id}">
        <div class="ps-card-head"><b>${esc(v.title)}</b><span class="muted small">${esc(v.trade)} · <span class="click" data-act="psprov" data-prov="${v.prov}" title="Show ${esc(v.provName)}">${esc(v.provName)}</span></span></div>
        <div class="small muted">${esc(v.people)}${v.faith ? ', of ' + esc(v.faith) : ''} · followed since ${esc(gameDate(g, v.since))}</div>
        ${v.gone ? '' : `<div class="small"><b>${person(v.head)}</b>${v.spouse ? ` and ${v.head.female ? 'her husband' : 'his wife'} ${person(v.spouse)}` : ''}.${kids.length ? ` Children: ${kids.map(tell).join('; ')}.` : ''}${wards.length ? ` ${v.head.female ? 'Her' : 'His'} younger brothers and sisters at home: ${wards.map(tell).join('; ')}.` : ''}</div>
        <div class="small">${v.idle != null ? `<span class="bad">${esc(v.head.name)} has no wage.</span> ` : ''}${esc(voiceCap(voiceA(VOICE_ONE[v.t] || v.className.toLowerCase())))} ${v.idle != null ? 'in work ' : ''}in ${esc(v.provName)} ${v.t === 'peasants' ? 'lives on a harvest worth' : 'takes home'} <b>${voiceMoney(v.inc)}</b> a month, with ${voiceMoney(v.wealth)} saved; <span class="${mood < -5 ? 'bad' : mood > 5 ? 'good' : 'muted'}" title="Living standard ${v.sol.toFixed(0)}; the class expects ${v.expect}">${mood < -15 ? 'struggling' : mood < -5 ? 'getting by badly' : mood > 15 ? 'thriving' : mood > 5 ? 'comfortable' : 'getting by'}</span>.</div>`}
        <div class="ps-chips">${chips.join('')}</div>
        <ul class="ps-voices ps-story">${shown.map(l => `<li class="${l.k || ''}"><span class="muted">${esc(gameDate(g, l.m))}</span> ${esc(l.x)}</li>`).join('')}</ul>
        ${lines.length > 6 ? `<button class="small ps-more" data-act="psfam" data-id="${v.id}">${all ? 'Show less' : `Their whole story (${lines.length} entries)`}</button>` : ''}
      </div>`;
    }
    h += '</div>';
    return h + '<p class="small muted gs-legend">Each family is a sample of its class in its province, not a person the game simulates: what happens to it is drawn from what happened to that class there this month, by the real shares (those laid off, those who left the land, those who took to the roads, the war\'s dead, the famine\'s dead, the children who learned to read), and births and deaths come at the province\'s own rates. Following them changes nothing in the world.</p>';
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
    const sel = this.selProv != null && g.world.provinces[this.selProv] && g.world.provinces[this.selProv].owner === c.id ? g.world.provinces[this.selProv] : null;
    let h = sel && sel.age ? `<div class="ps-ages-sel">${this.psAgesHtml(g, c, sel)}</div>` : '';
    h += `<table class="list small ps-places"><tr><th>Province</th><th class="num">People</th><th class="num" title="Children, working age and the old">Ages</th><th class="num" title="Living in the towns">Towns</th><th class="num" title="Living standard of all who live there">Living</th><th class="num">Jobless</th><th class="num">Slums</th><th class="num" title="Unrest">Unrest</th><th class="num" title="Moving in and out this season">Roads</th><th>What is happening</th></tr>`;
    for (const p of provs) {
      const sol = provinceSol(p), U = urbanPop(p);
      let idle = 0; for (const t of ['laborers', 'workers', 'clerks']) idle += joblessOf(p, t);
      const un = typeof provinceUnrest === 'function' ? provinceUnrest(g, p) : null;
      const now = p.famine ? '<span class="bad">famine</span>' : p.harvest ? `<span class="bad">${esc(p.harvest.cause)}</span>` : (p.hunger || 0) > 0.3 ? '<span class="warn">hunger</span>' : p.occ != null ? '<span class="bad">occupied</span>' : p.refugees && Object.keys(p.refugees).length ? '<span class="warn">refugees</span>' : '';
      const io = (inN[p.id] || 0) - (outN[p.id] || 0);
      const A = p.age, hs = A && A.h > 0 ? A.h / Math.max(1, Math.max(0, 1 - A.k - A.o) * p.pop / 2 + A.h) : 0;
      const ages = A ? `<span class="ps-agebar" title="Under 15: ${pct(A.k)} · 15 to 64: ${pct(1 - A.k - A.o)} · 65 and over: ${pct(A.o)}${hs > 0.005 ? ` · one man in ${Math.max(2, Math.round(1 / hs))} of working age lost to the wars` : ''}"><i class="k" style="width:${(A.k * 100).toFixed(0)}%"></i><i class="w" style="width:${((1 - A.k - A.o) * 100).toFixed(0)}%"></i><i class="o" style="width:${(A.o * 100).toFixed(0)}%"></i></span>${hs > 0.02 ? ' <span class="bad">✝</span>' : ''}` : '';
      h += `<tr class="click" data-act="psprov" data-prov="${p.id}"><td>${esc(p.name)}${p.id === c.capital ? ' ★' : ''}</td><td class="num">${fmtPop(p.pop)}</td><td class="num">${ages}</td><td class="num">${pct(U / Math.max(1, p.pop))}</td>
        <td class="num ${sol < 30 ? 'bad' : sol > 50 ? 'good' : ''}">${sol.toFixed(0)}</td><td class="num ${idle / Math.max(1, p.pop) > 0.02 ? 'bad' : ''}">${idle >= 1 ? fmtPop(idle) : '—'}</td>
        <td class="num ${(p.slum || 0) > 0.06 ? 'bad' : ''}">${(p.slum || 0) > 0.005 ? pct(p.slum) : '—'}</td><td class="num ${un > 40 ? 'bad' : ''}">${un == null ? '' : un.toFixed(0)}</td>
        <td class="num ${io < -100 ? 'bad' : io > 100 ? 'good' : 'muted'}">${Math.abs(io) >= 100 ? (io > 0 ? '+' : '−') + fmtPop(Math.abs(io)) : '—'}</td><td>${now}</td></tr>`;
    }
    return h + '</table><p class="small muted gs-legend">Click a province to see it on the map and its ages above. Ages: children under fifteen, the working age and the old; ✝ where the wars took one man in fifty or more. Roads: people who arrived less those who left this season (the dead on the way not counted as arriving). Fewer set out on a long road, and railways shorten the way (open a province to see its way to the capital).</p>';
  },
});
