'use strict';
// Side-panel tab views. Each view returns HTML for the tab body.

Object.assign(UI, {
  // ------------------------------------------------------------------ peoples

  peoplesHtml(c, g) {
    ensurePeoples(g);
    const cu = nationComposition(g, c, 'cult'), fa = nationComposition(g, c, 'rel');
    const row = (name, v, mine) => `<div class="kv"><span>${esc(name)}${mine ? ' <span class="ftag">majority</span>' : ''}</span><span>${pct(v, v < 0.1 ? 1 : 0)}</span></div>`;
    const L = c.laws;
    let h = `<div class="card" data-map-mode="culture"><h3>${icon('pops', 16)} Peoples and faiths</h3>
      <p class="small muted" style="margin-top:0">${esc(LAW_CATS.citizenship.opts[L.citizenship].name)} · ${esc(LAW_CATS.church.opts[L.church].name)} · ${esc(LAW_CATS.migration.opts[L.migration].name)}. Minorities assimilate slowly; exclusion keeps them out of state jobs and the vote, and breeds grievance that feeds unrest and separatism.</p>
      <div class="grid2"><div><h4 style="margin-top:0">Cultures</h4>${cu.slice(0, 5).map(([k, v]) => row(cultureName(g, k), v, k === c.culture)).join('')}</div>
      <div><h4 style="margin-top:0">Faiths</h4>${fa.slice(0, 5).map(([k, v]) => row(faithName(g, k).replace(/^the /, 'The '), v, k === c.faith)).join('')}</div></div>
      <div class="grid2" style="margin-top:6px">
        <div class="kv"><span>Minorities</span><span>${pct(c._minority || 0)}</span></div>
        <div class="kv"><span>Grievance</span><span class="${(c._grievance || 0) > 0.08 ? 'bad' : ''}">${Math.round((c._grievance || 0) * 100)}</span></div>
        ${typeof classMinorityShare === 'function' ? ['clerks', 'officials'].map(t => { const v = classMinorityShare(g, c, t); return v == null ? '' : `<div class="kv" title="The share of the ${t} who are not of our own people. A citizenship law that bars minorities from office leaves the barred without desks; they leave the trade over the years and the desks go to those the law lets in."><span>Minorities among ${t}</span><span class="${v < (c._minority || 0) * 0.7 ? 'bad' : ''}">${pct(v, v < 0.1 ? 1 : 0)}</span></div>`; }).join('') : ''}
        <div class="kv"><span>Immigrants last year</span><span>${fmtPop((c.migYear && c.migYear.in) || 0)}</span></div>
        <div class="kv"><span>Emigrants last year</span><span>${fmtPop((c.migYear && c.migYear.out) || 0)}</span></div>
        <div class="kv" title="Our people who set out last year, at home or abroad, and did not arrive: more over long roads, borders and seas, in winter, among the poorest, and many more when fleeing occupation.${(c.migYear && c.migYear.fled) ? ' Of them, ' + fmtPop(c.migYear.fled) + ' were fleeing occupied land.' : ''}"><span>Died on the move last year</span><span class="${(c.migYear && c.migYear.dead) > 0.0005 * (c.pop || 1) ? 'bad' : ''}">${fmtPop((c.migYear && c.migYear.dead) || 0)}${(c.migYear && c.migYear.moved) ? ` <span class="muted small">(${pct(c.migYear.dead / c.migYear.moved, 1)} of ${fmtPop(c.migYear.moved)} who moved)</span>` : ''}</span></div>
        ${(c.migYear && (c.migYear.wall > 0 || c.migYear.wallAt > 0)) ? `<div class="kv" title="A neighbour whose migration law is closed does not simply refuse: where there is no open way out, the desperate try its border anyway. About 4 in 100 who try die there, 3 in 10 get through and the rest are driven back. Our people dying at a foreign wall turn us against the country that built it.${c.laws && c.laws.migration === 'closed' ? ' Our own border is closed: people from poorer neighbours die trying to cross it.' : ''}"><span>Died at closed borders last year</span><span class="${c.migYear.wall > 0.0002 * (c.pop || 1) ? 'bad' : ''}">${fmtPop(c.migYear.wall || 0)} of ours${c.migYear.wallAt > 0 ? ` · ${fmtPop(c.migYear.wallAt)} at our border` : ''}</span></div>` : ''}
      </div>`;
    h += this.refugeesHtml(c, g) + this.famineHtml(c, g) + this.removalHtml(c, g);
    const claims = (c.claims || []).map(pid => g.world.provinces[pid]).filter(p => p.owner !== c.id);
    if (claims.length) h += `<p class="small" style="margin-bottom:0"><b>Our people abroad:</b> ${claims.slice(0, 6).map(p => `${esc(p.name)} (${esc(g.countries[p.owner].name)})`).join(', ')}${claims.length > 6 ? '…' : ''}. Nationalists want them brought home.</p>`;
    return h + '</div>';
  },

  // Refugees from war (refugees.js): who fled, who we shelter, who we turned away, and our border.
  refugeesHtml(c, g) {
    const Y = c.refYear || {}, now = c._ref || {};
    const cur = refugeeStance(g, c), auto = !c.refugeeStance, lawStance = defaultRefugeeStance(g, c);
    const at = typeof isAtWar === 'function' && isAtWar(g, c.id);
    const hosts = Object.entries(Y.from || {}).filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, 3)
      .map(([id, n]) => `${esc(g.countries[id].name)} (${fmtPop(n)})`).join(', ');
    const kv = (label, v, cls, tip) => `<div class="kv"${tip ? ` title="${esc(tip)}"` : ''}><span>${label}</span><span class="${cls || ''}">${v}</span></div>`;
    let h = `<h4>Refugees</h4><p class="small muted" style="margin-top:0">War drives people from the provinces being fought over: to safe provinces at home first, then across the nearest border at peace with both sides. They go home when the fighting there ends (slowly if the peace gave their home away), and some settle for good.</p><div class="grid2">`;
    h += kv('We shelter now', `${fmtPop(c.refHosted || 0)} <span class="muted small">(${pct(c.refShare || 0, 1)} of our people)</span>`, (c.refShare || 0) > REFUGEES.BURDEN ? 'bad' : '', 'Refugees from foreign wars living in our provinces. They work as laborers, need food and housing, and above a few percent of our people the native-born resent them: the nationalist movement grows.');
    h += kv('Displaced at home', fmtPop(c.refDisplaced || 0), '', 'Our own people who fled the fighting to safer provinces of ours and have not yet gone home.');
    h += kv('Fled the fighting last year', fmtPop(Y.fled || 0), (Y.fled || 0) > 0 ? 'bad' : '', `Of them ${fmtPop(Y.home || 0)} found safety at home and ${fmtPop(Y.abroad || 0)} abroad; ${fmtPop(Y.road || 0)} died on the road.${now.fled ? ' So far this year: ' + fmtPop(now.fled) + '.' : ''}`);
    h += kv('Turned back at foreign borders', `${fmtPop(Y.turned || 0)}${Y.wall ? ` <span class="muted small">(${fmtPop(Y.wall)} died there)</span>` : ''}`, (Y.wall || 0) > 0 ? 'bad' : '');
    h += kv('Came home last year', fmtPop(Y.back || 0));
    h += kv('We took in last year', `${fmtPop(Y.hostedIn || 0)}${Y.refused ? ` <span class="muted small">(${fmtPop(Y.refused)} turned away)</span>` : ''}`, '', hosts ? 'From ' + hosts.replace(/<[^>]+>/g, '') : '');
    h += `</div>${hosts ? `<p class="small" style="margin:4px 0">Last year's refugees came from ${hosts}.</p>` : ''}`;
    if (Y.persecuted || now.persecuted) h += `<p class="small bad" style="margin:4px 0">Our law of persecution drives minorities abroad: ${fmtPop(Y.persecuted || 0)} fled last year${now.persecuted ? `, ${fmtPop(now.persecuted)} so far this year` : ''} (${pct(REFUGEES.PERSECUTED)} of each persecuted people a year). They come back only once the law is gone.</p>`;
    if (Y.faith || now.faith) h += `<p class="small bad" style="margin:4px 0">Our state church hounds other faiths (${c.laws.citizenship === 'persecution' ? 'a law of persecution' : 'restricted citizenship'}): ${fmtPop(Y.faith || 0)} believers left for countries of their own faith last year${now.faith ? `, ${fmtPop(now.faith)} so far this year` : ''} (${pct(FAITH_FLIGHT[c.laws.citizenship] || 0, 1)} of each a year, where such a country lies within reach). They come back once the church law or citizenship changes.</p>`;
    if (at && (Y.fled || now.fled)) h += `<p class="small" style="margin:4px 0">Our people flee land the enemy holds (${pct(REFUGEES.OCCUPIED)} a year) and the provinces beside it (${pct(REFUGEES.FRONT, 1)} a year).</p>`;
    // The border: our choice, with who gains and who loses.
    const btn = (k, label) => `<button class="${(auto ? k === 'auto' : cur === k) ? 'primary' : ''}" data-act="refstance" data-s="${k}" title="${esc(k === 'auto' ? 'Follow our migration law and politics, as other countries do: today that means ' + REFUGEE_STANCES[lawStance].short + '. A heavy refugee burden or strong nationalists close the door a step further.' : REFUGEE_STANCES[k].desc)}">${label}</button>`;
    h += this.refugeeAidHtml(c, g);
    if (c.id !== g.player) return h + `<p class="small muted" style="margin:4px 0 0">Their border to refugees: <b>${esc(REFUGEE_STANCES[cur].name.toLowerCase())}</b>.</p>`;
    h += `<div class="small" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:4px"><b>Our border to refugees:</b> ${btn('admit', 'Admit')} ${btn('kin', 'Only our kin')} ${btn('close', 'Close')} ${btn('auto', 'By our laws')}</div>
      <p class="small muted" style="margin:4px 0 0">Now: <b>${esc(REFUGEE_STANCES[cur].name.toLowerCase())}</b>${auto ? ' (by our migration law and politics)' : ''}. ${esc(REFUGEE_STANCES[cur].desc)}</p>`;
    return h;
  },

  // Aid for refugees (refugees.js, tickRefugeeAid): the last appeal, what came and from whom (money or goods, with
  // what terms), what was refused, gifts under way, what we gave, and for the player the choices (appeal, give,
  // in money or goods, with or without terms, and our answer to others' terms). The buttons call setRefugeeAid.
  refugeeAidHtml(c, g) {
    const A = c.refAid, G = c.refAidGiven, R = REFUGEE_AID, T = REFUGEE_AID_TERMS, mine = c.id === g.player;
    const name = id => g.countries[id] ? esc(g.countries[id].name) : 'a lost nation';
    const how = (k, t) => `${k === 'goods' ? ' in grain and clothing' : ''}${t ? ` (terms: ${esc(T[t].name.toLowerCase())})` : ''}`;
    let h = '';
    if (A && g.month - A.month < 24) {
      const who = (A.donors || []).map(([id, a, k, t]) => `${name(id)} ${fmtMoney(a)}${how(k, t)}`).join('; ');
      h += `<p class="small" style="margin:4px 0">${A.got > 0 ? `<b>Aid from abroad</b> (${gameDate(g, A.month)}): ${fmtMoney(A.got)} of the ${fmtMoney(A.need)} a year the refugees' keep costs${who ? `, from ${who}` : ''}. It went to the refugees themselves (goods as their rations, shipped over the year), and while others pay ${pct(c.refAidCover || 0)} of their keep the native-born resent them ${pct(R.RESENT * (c.refAidCover || 0))} less.` : `<b>Our appeal for aid</b> (${gameDate(g, A.month)}) brought nothing.`}${(A.refused || []).length ? ` Turned down: ${A.refused.map(([id, t]) => `${name(id)} (terms: ${esc(T[t].name.toLowerCase())})`).join(', ')}.` : ''}</p>`;
    }
    const under = (c.refPledges || []).filter(P => P.left > 0);
    if (under.length) h += `<p class="small" style="margin:4px 0">Under way: ${under.map(P => `${name(P.d)}, ${fmtMoney(P.amt)} a year${P.k === 'goods' ? ' in grain and clothing' : ''}${P.t ? ` while ${mine ? 'we' : 'they'} keep the terms (${esc(T[P.t].name.toLowerCase())})` : ''}, ${Math.round(P.left)} more months`).join('; ')}. Break the terms and it stops, and the donor remembers.</p>`;
    if (G && g.month - G.month < 24) h += `<p class="small" style="margin:4px 0">${mine ? 'We' : 'They'} sent ${fmtMoney(G.amt)}${G.kind === 'goods' ? ' in grain and clothing' : ''} to ${name(G.to)} for its refugees (${gameDate(g, G.month)})${G.terms ? `, on condition that it ${esc(T[G.terms].short)}` : ''}.</p>`;
    if (!mine) return h;
    const appeals = refugeeAppeals(g, c), gives = refugeeGives(g, c), kind = refugeeAidKind(g, c);
    const row = (label, inner, now) => `<div class="small" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:4px"><b>${label}</b> ${inner} <span class="muted">now: ${now}</span></div>`;
    const btn = (key, v, on, label, tip) => `<button class="${on ? 'primary' : ''}" data-act="refaid" data-k="${key}" data-v="${v}" title="${esc(tip)}">${label}</button>`;
    const b = (key, v, label, tip) => btn(key, v === null ? 'auto' : v ? 1 : 0, c[key] === v || (v === null && c[key] == null), label, tip);
    h += row('Appeal for aid:', `${b('refAppeal', true, 'Appeal', `Once a year, when refugees are over ${pct(R.AT, 1)} of our people, ask the world for ${pct(R.KEEP)} of a basic food basket a year for each of them. Countries at peace with us and on fair terms answer by their means, their politics and their quarrel with the country the refugees fled.`)} ${b('refAppeal', false, 'Never', 'Never ask: we carry the refugees alone.')} ${b('refAppeal', null, 'By our politics', 'As other countries do: appeal, unless a strongman government with strong nationalists is too proud to.')}`, appeals ? 'we appeal' : 'we do not');
    h += row('Terms on the aid we get:', `${b('refTermsOk', true, 'Accept', `Take what donors ask in return: ${Object.values(T).map(t => t.name.toLowerCase() + ' (' + t.desc + ')').join(' ')} Breaking the terms stops the aid, and the donor remembers.`)} ${b('refTermsOk', false, 'Refuse', 'Take only aid without strings. A donor whose terms we refuse sends nothing and takes it amiss.')} ${b('refTermsOk', null, 'By our interests', 'As other countries do: keep the border open if it is open already or the gift is large and the nationalists weak; send them home unless we are short of hands; condemn the country they fled unless it is our friend or our better in arms.')}`, c.refTermsOk === true ? 'we accept' : c.refTermsOk === false ? 'we refuse' : 'weighed each time');
    h += row("Answer others' appeals:", `${b('refGive', true, 'Give', `Give our share when a friendly country appeals for help with its refugees: at most ${pct(R.CAP, 1)} of our output a year. The host remembers it.`)} ${b('refGive', false, 'Refuse', 'Give nothing.')} ${b('refGive', null, 'By our purse', 'As other countries do: give unless in a debt crisis, or short of foreign currency with no grain to spare.')}`, gives ? 'we give' : 'we refuse');
    h += row('We give:', `${btn('refAidKind', 'money', c.refAidKind === 'money', 'Money', 'From the treasury and our foreign reserves, to the host and into the refugees\' hands: they buy their bread from the host\'s farmers.')} ${btn('refAidKind', 'goods', c.refAidKind === 'goods', 'Grain and clothing', `Real goods, from our grain stockpile first and the rest bought on our own market with the treasury (our farmers, weavers and carters are paid, and our prices feel it), shipped month by month for a year. No foreign currency needed. They reach the host's market as the refugees' rations: the camps eat without bidding up the host's bread.`)} ${btn('refAidKind', 'auto', c.refAidKind == null, 'By our market', 'As other countries do: grain if we sell grain abroad, or have too little foreign currency to spare (less than ten years of our largest gift); otherwise money.')}`, kind === 'goods' ? 'grain and clothing' : 'money');
    h += row('Terms on the aid we give:', `${b('refTerms', false, 'No strings', 'Give without asking anything in return.')} ${b('refTerms', null, 'As our interests point', 'Ask the host for what serves us: to condemn the country the refugees fled, if it is our enemy and no friend of the host; to send them home, if it is our friend or they are our kin; to keep its border open, if our own is shut. A host may refuse, and then gets nothing.')}`, c.refTerms === false ? 'no strings' : 'as our interests point');
    return h;
  },

  // Famine (famine.js): hungry provinces, the dead, the relief and its bill, past famines.
  famineHtml(c, g) {
    const P = g.world.provinces.filter(p => p.owner === c.id && p.pops);
    const now = P.filter(p => p.famine), hungry = P.filter(p => !p.famine && (p.hunger || 0) > 0.2).sort((a, b) => b.hunger - a.hunger);
    const Y = c.famYear || {}, past = (c.famines || []).slice(-3).reverse();
    const cur = famineRelief(g, c), auto = !c.famineRelief;
    if (!now.length && !hungry.length && !Y.dead && !past.length && c.id !== g.player) return '';
    const why = { drought: 'drought', blight: 'blight', floods: 'floods', war: 'the war', 'no money for imports': 'no money to buy grain abroad', 'prices beyond the poor': 'food prices beyond the poor' };
    let h = `<h4>Famine</h4><p class="small muted" style="margin-top:0">When a disaster strikes a province (a failed harvest, enemy occupation, or imports all but cut off) and its peasants and laborers get less than ${pct(FAMINE.FB)} of their basic food for months, hunger builds into famine; poverty alone does not starve a province. In a famine the poor die (${pct(FAMINE.DEATH)} a year at first, up to twice that, for as long as it lasts: a famine outlasts its cause), few children are born, the survivors flee, every death costs the government its right to rule, and the countryside remembers it for years.</p>`;
    if (now.length) h += `<div class="alert bad small"><b>Famine</b> in ${now.slice(0, 4).map(p => `${esc(p.name)} (${esc(why[p.famine.cause] || p.famine.cause)}, ${fmtPop(p.famine.dead)} dead so far)`).join(', ')}${now.length > 4 ? '…' : ''}.</div>`;
    if (hungry.length) h += `<p class="small warn" style="margin:4px 0">Going hungry: ${hungry.slice(0, 4).map(p => `${esc(p.name)} (the poor get ${pct(poorFood(p))} of their food; famine at hunger ${Math.round(p.hunger / FAMINE.AT * 100)}%)`).join(', ')}.</p>`;
    if (Y.dead) h += `<div class="kv"><span>Died of famine last year</span><span class="bad">${fmtPop(Y.dead)}${Y.relief ? ` <span class="muted small">(relief cost ${fmtMoney(Y.relief)})</span>` : ''}${Y.req ? ` <span class="muted small">(requisitioned ${fmtMoney(Y.req)})</span>` : ''}</span></div>`;
    if (past.length) h += `<p class="small" style="margin:4px 0">Remembered: ${past.map(f => `${esc(f.name)}, ${gameDate(g, f.since)} (${esc(why[f.cause] || f.cause)}; ${fmtPop(f.dead)} dead)`).join(' · ')}</p>`;
    const scarred = P.filter(p => !p.famine && p.famScar > 0.02);
    if (scarred.length) h += `<p class="small warn" style="margin:4px 0">Recovering from famine: ${scarred.slice(0, 4).map(p => `${esc(p.name)} (farms ${pct(1 - famineFactor(p, true))} below normal)`).join(', ')}. The survivors are weakened, their savings spent and the fields half-worked for years.</p>`;
    if (c.famineMemory) h += `<p class="small" style="margin:4px 0">The countryside remembers: the Agrarian League draws ${Math.min(10, c.famineMemory * 15).toFixed(1)} points of support from past famines, fading over a decade.</p>`;
    if (c.id !== g.player) return h + `<p class="small muted" style="margin:4px 0 0">Their relief: <b>${esc(FAMINE_RELIEF[cur].name.toLowerCase())}</b>.</p>`;
    const btn = (k, label) => `<button class="${(auto ? k === 'auto' : cur === k) ? 'primary' : ''}" data-act="famrelief" data-s="${k}" title="${esc(k === 'auto' ? 'Choose by our politics and purse, as other countries do: today that means ' + FAMINE_RELIEF[defaultFamineRelief(g, c)].name.toLowerCase() + '.' : FAMINE_RELIEF[k].desc)}">${label}</button>`;
    h += `<div class="small" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:4px"><b>Famine relief:</b> ${btn('buy', 'Buy grain')} ${btn('requisition', 'Requisition')} ${btn('none', 'Do nothing')} ${btn('auto', 'By our politics')}</div>
      <p class="small muted" style="margin:4px 0 0">Now: <b>${esc(FAMINE_RELIEF[cur].name.toLowerCase())}</b>. ${esc(FAMINE_RELIEF[cur].desc)} Relief puts ${pct(FAMINE.RELIEF)} of a basic food basket on every poor table in a famine province.</p>`;
    return h;
  },

  // Deportation, expulsion and massacre (removal.js): the record, and for the player the options the laws allow, with their bill.
  removalHtml(c, g) {
    const past = (c.atrocities || []).slice(-3).reverse();
    const rec = past.length ? `<p class="small bad" style="margin:4px 0">On the record: ${past.map(a => `${gameDate(g, a.month)}, ${esc(a.name)}: ${fmtPop(a.n)} ${esc(a.people)} people ${esc(REMOVAL_KINDS[a.kind].verb)}${a.dead ? ` (${fmtPop(a.dead)} dead)` : ''}${a.fled ? `, ${fmtPop(a.fled)} fled` : ''}${a.months ? ` over ${a.months} months` : ''}${a.leader ? ` under ${esc(a.leader)}` : ''}`).join(' · ')}${c.legitScar ? `. The scar on our right to rule: legitimacy cannot rise above ${Math.round(100 - c.legitScar)}.` : ''}</p>` : '';
    const O = c.removalOp;
    const now = O ? `<p class="small bad" style="margin:4px 0"><b>${esc(removalOpLine(g, c))}.</b> ${removalMen(O)} at work; ${fmtPop(O.dead)} dead, ${fmtPop(O.fled)} fled ahead of them${O.hidden >= 100 ? `, ${fmtPop(O.hidden)} in hiding` : ''}${O.risings ? `, ${O.risings} rising${O.risings === 1 ? '' : 's'}` : ''}${O.refusals ? `, ${O.refusals} officer${O.refusals === 1 ? '' : 's'} refused` : ''}; ${fmtMoney(O.spent)} paid out.${c.id === g.player ? ` <button class="micro danger" data-act="haltremoval">Call it off</button>` : ''}</p>` : '';
    if (c.id !== g.player) return past.length || O ? `<h4>Forced removal</h4>${now}${rec}` : '';
    const kinds = ['deport', 'expel', 'massacre'], any = kinds.some(k => removalAllowed(c, k));
    let h = `<h4>Forced removal</h4>`;
    if (!any) return h + rec + `<p class="small muted" style="margin:4px 0">Our laws give the state no means to move, drive out or kill a people. Deportation ${esc(removalWhyNot(c, 'deport'))}; expulsion ${esc(removalWhyNot(c, 'expel'))}; massacre ${esc(removalWhyNot(c, 'massacre'))}.</p>`;
    const wait = c.removalAt != null && g.month - c.removalAt < REMOVAL.COOLDOWN ? REMOVAL.COOLDOWN - (g.month - c.removalAt) : 0;
    h += `<p class="small muted" style="margin-top:0">The heaviest tools a state has. Each acts on one people in one province and is carried out over months by the police and soldiers sent there, as far as our hold on the province reaches. People flee ahead of them, hide or fight; officers may refuse. It costs legitimacy and infamy as it is done, turns the minorities and their kin state against us for a generation, and is written into the record with the leader's name.${O ? '' : wait ? ` The state cannot start another for ${wait} months.` : ''}</p>` + now + rec;
    const T = removalTargets(g, c).slice(0, 4);
    if (!T.length) return h + `<p class="small muted">No other people lives in numbers in any of our provinces.</p>`;
    for (const t of T) {
      const btns = kinds.map(k => {
        if (!removalAllowed(c, k)) return `<button disabled title="${esc(REMOVAL_KINDS[k].name + ': ' + removalWhyNot(c, k))}">${REMOVAL_KINDS[k].name}</button>`;
        const pv = removalPreview(g, c, k, t.p, t.cu);
        const tip = `${REMOVAL_KINDS[k].desc} ${fmtPop(pv.n)} people; about ${fmtPop(pv.dead)} would die. ${removalMen(pv.force)}, about ${pv.months} month${pv.months === 1 ? '' : 's'}. Cost about ${fmtMoney(pv.cost)}. Legitimacy −${pv.legit}, infamy +${pv.infamy}${pv.kin && pv.kin.id !== c.id ? `, relations with ${pv.kin.name} −${pv.kinRel}` : ''}; the minorities' loyalty falls and their movement radicalizes.`;
        return `<button class="danger" data-act="removal" data-k="${k}" data-p="${t.p.id}" data-cu="${t.cu}" ${wait || O ? 'disabled' : ''} title="${esc(tip)}">${REMOVAL_KINDS[k].name}</button>`;
      }).join(' ');
      const kin = kinState(g, t.cu);
      h += `<div class="kv small"><span>${fmtPop(t.n)} ${esc(cultureName(g, t.cu))} people in ${esc(t.p.name)}${kin && kin.id !== c.id ? ` <span class="muted">(kin of ${esc(kin.name)})</span>` : ''}</span><span style="display:flex;gap:4px">${btns}</span></div>`;
    }
    return h;
  },

  // ------------------------------------------------------------------ cities and demographics

  societyHtml(c, g) {
    const cities = c.cities || topCities(g, c);
    const any = g.world.provinces.find(p => p.owner === c.id && p.pops);
    const ng = any ? naturalGrowth(any, 1) : null;
    let births = 0, deaths = 0, pop = 0, capTotal = 0;
    for (const p of g.world.provinces) if (p.owner === c.id && p.pops) {
      const cap = typeof carryingCapacityOf === 'function' ? carryingCapacityOf(p, c) : 0;
      if (Number.isFinite(cap)) capTotal += cap;
      const load = Number.isFinite(cap) && cap > 0 ? p.pop / cap : 0;
      const n = naturalGrowth(p, (p.fb && p.fb.peasants) || 1, c, load);
      births += n.birth * p.pop; deaths += n.death * p.pop; pop += p.pop;
    }
    const landLoad = capTotal > 0 ? pop / capTotal : 0;
    const yr = v => ((Math.pow(1 + v / Math.max(1, pop), 12) - 1) * 1000).toFixed(1);
    let h = `<div class="card"><h3>${icon('world', 16)} Cities and people</h3>
      <p class="small muted" style="margin-top:0">When cities outgrow their housing, rents rise (paid by laborers, workers, clerks and officials to landlords and owners) and people crowd into slums, which breed unrest. Builders add housing when rents pay; generous welfare (above 11% of GDP) adds public housing. As living standards, literacy, and land crowding rise, families have fewer children and societies age toward a natural carrying capacity.</p>
      <div class="grid2">
        <div class="kv"><span>City dwellers</span><span>${pct(c.urbanShare || 0)}</span></div>
        <div class="kv"><span>In slums</span><span class="${(c.slumShare || 0) > 0.03 ? 'bad' : ''}">${pct(c.slumShare || 0, 1)}</span></div>
        <div class="kv"><span>Rent burden</span><span class="${(c.rentBurden || 0) > 0.05 ? 'bad' : ''}">${pct(c.rentBurden || 0, 1)}</span></div>
        <div class="kv" title="Sustainable population supported by your arable land, pasture, fisheries, territory, industry, and farming technology. As population nears carrying capacity, peasant harvests hit diminishing returns, birth rates fall, and crowding raises mortality."><span>Carrying capacity</span><span class="${landLoad > 0.9 ? 'bad' : landLoad > 0.75 ? 'warn' : ''}">${fmtPop(capTotal)} <span class="muted small">(${pct(landLoad)} used)</span></span></div>
        <div class="kv" title="Retirees leave the workforce; an aging society has fewer hands"><span>Elderly</span><span>${pct(c.elderly || 0.06)}</span></div>
        <div class="kv" title="The pensions law (${esc(LAW_CATS.pensions.opts[c.laws.pensions || 'none'].name)}) sets what the elderly are owed; it is paid first from the welfare budget, and the rest is relief for the poor. What is owed is a floor under welfare spending: below it pensions are paid only in part. As the society ages, the floor rises."><span>Pensions</span><span>${c.laws.pensions === 'none' ? 'none by law' : `${pct(c.econ.pensionShare || 0)} of welfare${(c.econ.pensionPaid != null && c.econ.pensionPaid < 0.995) ? ` · <b class="bad">${pct(c.econ.pensionPaid)} paid</b>` : ''}`}</span></div>
        <div class="kv" title="Education spending above the basics builds universities. Graduates speed research, staff the state and give the intelligentsia clout."><span>University-educated</span><span>${pct(c.uni || 0, 1)}</span></div>
        <div class="kv" title="0 = everyone earns the same, 1 = one person has everything. High inequality strengthens the labor movement."><span>Inequality (Gini)</span><span class="${(c.gini || 0) > 0.5 ? 'bad' : ''}">${(c.gini || 0).toFixed(2)}</span></div>
        <div class="kv" title="Births per 1,000 people a year; falls with living standards, literacy, and land scarcity"><span>Births</span><span>${yr(births)} / 1k/yr</span></div>
        <div class="kv" title="Deaths per 1,000 people a year; rises with hunger, crowding near carrying capacity, and aging, and falls with healthcare"><span>Deaths</span><span>${yr(deaths)} / 1k/yr</span></div>
        ${(c.warDeadYear || 0) > 0 ? `<div class="kv" title="Soldiers killed in battle last year. They leave the people for good: the army must recruit their replacements from the peasants."><span>Fallen in war last year</span><span class="bad">${fmtPop(c.warDeadYear)}</span></div>` : ''}
      </div>
      <h4>Largest cities</h4>${cities.map(x => `<div class="kv"><span>${esc(x.name)}${x.id === c.capital ? ' ★' : ''}</span><span>${fmtPop(x.size)}${(() => { const p = g.world.provinces[x.id]; return p && p.occupancy > 1.02 ? ` <span class="bad small">· ${pct(p.slum)} in slums</span>` : ''; })()}</span></div>`).join('')}</div>`;
    return h;
  },

  // ------------------------------------------------------------------ credit

  creditHtml(c, g) {
    const E = ensureCredit(c), law = c.laws.banking || 'regulated';
    const yrGdp = typeof yearlyOf === 'function' ? yearlyOf(E.gdpRealM || E.gdpM) : (E.gdpRealM || E.gdpM) * 12;
    const phase = cyclePhase(c), lev = E.credit / Math.max(1, yrGdp);
    const capR = E.bankCap / Math.max(1, E.credit);
    let h = `<div class="card"><h3>${icon('ledger', 16)} Credit and the business cycle</h3>
      <p class="small muted" style="margin-top:0"><b>${esc(LAW_CATS.banking.opts[law].name)}</b>: ${BANKING_INFO[law]} Businesses borrow to build when confidence is high and money is cheap; new capacity arrives later, often after demand has peaked, and debts that outrun profits end in bankruptcies.</p>`;
    if (E.rescue && E.rescue.then) h += this.sinceChoiceHtml(c, g, E.rescue, `We chose to ${RESCUE_OPTS[E.rescue.choice].name.toLowerCase()}`);
    // A firm too big to fail that is failing (14b step 6): the government's decision waits here too.
    if (typeof firmsAwaitingRescue === 'function') for (const f of firmsAwaitingRescue(c)) h += `<div class="alert bad"><b>${esc(f.name)} is failing:</b> it cannot pay its banks, and it is too big to let go without a decision. <button class="danger" data-act="firmrescue" data-id="${f.id}" style="margin-left:6px">Decide: bail it out, nationalize it or let it fail</button></div>`;
    if (E.bankCrisis > 0) {
      const R = E.rescue && E.rescue.at === E.lastCrisis ? E.rescue : null;
      h += `<div class="alert bad"><b>Banking crisis:</b> lending is frozen for about ${Math.ceil(E.bankCrisis)} more months. ${rescueOpen(c) ? '<button class="danger" data-act="bankrescue" style="margin-left:6px">Decide: bail out, nationalize or let them fail</button>' : R ? `In ${gameDate(g, R.month)} the government chose to <b>${esc(RESCUE_OPTS[R.choice].name.toLowerCase())}</b>.` : ''}</div>`;
    }
    h += `<div class="grid2">
        <div class="kv"><span>Cycle</span><span class="${['recession', 'crisis', 'slowdown'].includes(phase) ? 'bad' : ['boom', 'peak'].includes(phase) ? 'warn' : 'good'}">${CYCLE_NAMES[phase]}</span></div>
        <div class="kv"><span>Output vs trend</span><span>${fmtSigned(E.gap * 100)}%</span></div>
        <div class="kv" data-tip="confidence"><span>Business confidence</span><span class="${E.conf < 0.8 ? 'bad' : E.conf > 1.2 ? 'warn' : ''}">${Math.round(E.conf * 100)}</span></div>
        <div class="kv"><span>Private debt</span><span>${pct(lev)} of GDP</span></div>
        <div class="kv" title="Debt service as a share of owners' profits. Above 40%, firms start to default."><span>Debt burden</span><span class="${E.dsr > 0.4 ? 'bad' : E.dsr > 0.3 ? 'warn' : ''}">${pct(E.dsr)} of profits</span></div>
        <div class="kv" title="Bank capital as a share of loans. Below 4%, a banking crisis breaks out."><span>Bank capital</span><span class="${capR < 0.05 ? 'bad' : ''}">${pct(capR, 1)}</span></div>
        <div class="kv"><span>New lending</span><span>${pct((E.lending / (E.moneyStep || 1)) / Math.max(1, E.gdpRealM || E.gdpM), 1)} of output</span></div>
        <div class="kv"><span>Defaults</span><span class="${E.defaults > 0.003 ? 'bad' : ''}">${pct(yearlyOf(E.defaults), 1)} a year</span></div>
        ${(() => {
          // 4c step 5: unsold goods go into stock; firms with too much cut production and hours (economy.js, inventorySummary).
          const IS = typeof inventorySummary === 'function' ? inventorySummary(c) : null;
          if (!IS) return '';
          const tip = `Goods nobody buys go into the producers' stockrooms instead of being paid for. Firms like to hold about ${IS.target} months of sales: above that they sell off the excess, pushing prices down, and cut production and hours; below it they hold part of their output back to restock. A slump fills the stockrooms and the cuts deepen it; once the stock is sold off, production returns.` +
            (IS.cuts.length ? '\n\nOutput cut for stock:\n' + IS.cuts.slice(0, 5).map(x => `${x.name}: ${x.months.toFixed(1)} months in stock, output ${pct(x.cut)} lower`).join('\n') : '\n\nNo industry is cutting output for stock.');
          return (() => {
            // 4c step 7: price controls (economy.js, priceControlSummary).
            const PS = typeof priceControlSummary === 'function' ? priceControlSummary(c) : null;
            if (!PS) return '';
            const tipP = `${esc(LAW_CATS.prices.opts[PS.law].name)}: ${PS.law === 'all' ? 'every good' : 'bread, clothing and fuel'} may not sell above its usual price. Where the market would set it higher, demand outruns supply: the rest goes unserved, and a black market sells a share at the free price plus a premium (more with corruption, less under a police state). Producers get the fixed price, so they have less reason to make more.` +
              (PS.bound.length ? '\n\n' + PS.bound.slice(0, 6).map(x => `${x.name}: ${pct(x.queue)} go without · free price ${(x.free / x.cap).toFixed(2)}× the fixed one · black market ${pct(x.share)} at ${(x.black / x.cap).toFixed(2)}×`).join('\n') : '\n\nNo controlled good is above its fixed price now.');
            const w = PS.bound[0];
            return `<div class="kv" title="${esc(tipP)}"><span>Price controls</span><span class="${w && w.queue > 0.15 ? 'bad' : w && w.queue > 0.05 ? 'warn' : ''}">${w ? `queues for ${esc(w.name.toLowerCase())}: ${pct(w.queue)} go without` : 'no queues'}</span></div>`;
          })() + `<div class="kv" title="${esc(tip)}"><span>Unsold stock</span><span class="${IS.months > IS.target * 1.6 ? 'warn' : ''}">${IS.months.toFixed(1)} months of sales${IS.cuts.length ? ` · ${esc(IS.cuts[0].name)} cut ${pct(IS.cuts[0].cut)}` : ''}</span></div>`;
        })()}
      </div>`;
    // 4c: wage bargaining (economy.js, bargainParts), sticky wages and unemployment insurance.
    const bargainTip = (c) => {
      const B = bargainParts(c), cur = c.econ.bargain || 1;
      const lines = B.parts.map(q => `${q.label}: ${fmtSigned(q.v * 100)}%`);
      return `Outside farming, wages take ${pct(ECON.LABOR_SHARE * cur)} of what businesses make (the standard is ${pct(ECON.LABOR_SHARE)}). Set by bargaining under the labor law:\n` +
        (lines.length ? lines.join('\n') : 'State unions hold pay where the state sets it') +
        `\nHeading for ${fmtSigned((B.target - 1) * 100)}% over about a year, as contracts are renewed. A bigger share means more for workers and less profit for owners to invest.`;
    };
    let nb = 0, sq = 0;
    for (const p of c._provs || []) for (const b of p.buildings) { nb++; if ((b.sq || 0) > 0.9) sq++; }
    const rr = E.uiRate || 0, uiS = E.uiShare || 0, uiA = E.uiAvg || 0;
    // 4c, step 1: the jobless stay in their trade and town (economy.js, joblessSummary).
    const JS = typeof joblessSummary === 'function' ? joblessSummary(g, c) : null;
    const jobRows = JS ? ['laborers', 'workers', 'clerks'].map(t => `${POP_TYPES[t].name}: ${fmtPopPlain(JS.by[t])} out of work (${pct(JS.N[t] > 0 ? JS.by[t] / JS.N[t] : 0, 1)})`).join('\n') : '';
    const jobTip = JS ? `${jobRows}\n\nThe jobless stay in their trade and their province, living on unemployment insurance, relief and their savings, and their class's living standard falls with them. Some move to provinces with openings in their trade each season; workers and clerks out of work for years lose their trade and look for laborers' work (about ${fmtPopPlain(JS.slideYear)} a year at today's numbers); and they go back to farming only where peasants have room on the land, over years (about ${fmtPopPlain(JS.backYear)} a year).` : '';
    h += `<h4 style="margin:10px 0 4px">Wages and the jobless</h4>
      <p class="small muted" style="margin-top:0">The labor law sets how hard workers can bargain for their share: free unions win more when workers are scarce, and without protections employers cut pay when they are plentiful. Wages are slow to fall, and slowest where unions bargain. When demand drops, pay eats the margin and owners lay workers off instead${c.laws.economy === 'planned' || !ownersAllowed(c) ? ' (a planned economy keeps its plants running instead)' : ''}. The laid-off stay in their trade and town: they go back to farming only slowly and where there is land, so a slump leaves lasting unemployment. Unemployment insurance pays the jobless a share of their class's income. It is funded by contributions set at its long-run cost, so it runs a deficit in slumps and a surplus in booms.</p>
      <div class="grid2">
        <div class="kv" title="Businesses where wages take over 90% of value added. Above 100%, owners lay workers off."><span>Businesses with squeezed margins</span><span class="${nb && sq / nb > 0.1 ? 'bad' : ''}">${nb ? pct(sq / nb) : '—'}</span></div>
        <div class="kv" title="${esc(bargainTip(c))}"><span>Wages' share of value added</span><span class="${(E.bargain || 1) < 0.97 ? 'warn' : ''}">${pct(ECON.LABOR_SHARE * (E.bargain || 1))} (${fmtSigned(((E.bargain || 1) - 1) * 100)}% bargained)</span></div>
        <div class="kv" title="Built up over years where unions are free and the labor movement is large; compulsory under state unions (which do not bargain); driven underground where unions are not protected. Members beyond a core give free unions their bargaining strength. Now heading for ${pct(unionMembersTarget(c))}."><span>Union members</span><span>${pct(unionMembers(c))} of wage earners</span></div>
        ${JS ? `<div class="kv" title="${esc(jobTip)}"><span>Out of work</span><span class="${E.unemployment > 0.08 ? 'bad' : E.unemployment > 0.05 ? 'warn' : ''}">${fmtPopPlain(JS.total)} (${pct(E.unemployment || 0, 1)})${JS.worst && JS.total > 0 ? ` · most in ${esc(JS.worst.name)}` : ''}</span></div>` : ''}
        ${JS && (c.policy.publicWorks || 0) > 0 ? `<div class="kv" title="Public works hire the jobless where they are, each province in proportion to its own jobless, at ${pct(PUBLIC_WORKS.PAY)} of a laborer's pay; those only between jobs (${pct(PUBLIC_WORKS.FRICTION)} of a trade) are left to find work. Money the works cannot spend on hands still goes to laborers' pay, bidding wages up, and builds nothing."><span>On public works</span><span>${fmtPopPlain(JS.works)}${JS.worksHands > JS.works * 1.05 ? ` <span class="warn">· money for ${fmtPopPlain(JS.worksHands)}</span>` : ''}</span></div>` : ''}
        ${this.minWageRowHtml(c, g)}
        <div class="kv" title="Set by the unemployment insurance law (${esc(LAW_CATS.unemployment.opts[c.laws.unemployment || 'none'].name)})."><span>Benefit, share of lost income</span><span>${pct(rr)}</span></div>
        <div class="kv"><span>Benefits paid</span><span>${pct(uiS, 2)} of output</span></div>
        <div class="kv"><span>Fund balance</span><span class="${uiA - uiS < -0.002 ? 'warn' : 'good'}">${fmtSigned((uiA - uiS) * 100)}% of output</span></div>
      </div></div>`;
    return h;
  },

  // ------------------------------------------------------------------ money

  // Closed-loop economy, phase 2: reserves, foreign debts and the exchange rate (payments.js).
  paymentsHtml(c, g) {
    const E = c.econ;
    if (E.reserves == null) return '';
    const pStep = (typeof SYSTEMS !== 'undefined' && (SYSTEMS.find(s => s.id === 'payments') || {}).every) || 1;
    const months = Math.max(0, E.reserves) / Math.max(1e-6, E.avgBill || 0);
    const P = foreignPositions(g, c);
    const list = arr => arr.slice(0, 3).map(([n, v]) => `${esc(n)} ${fmtMoney(v)}`).join(', ');
    return `<div class="card" data-map-mode="capital"><h3>Balance of payments</h3>
      <p class="small muted">Every import is paid for in foreign currency, earned by exports or borrowed from abroad. Owners' capital that finds no use at home is lent to nations short of reserves, and earns interest. A nation that can neither pay nor borrow must cut its imports. ${onGold(c) ? 'On the gold standard the currency is held at its parity: deficits are paid in gold, so money shrinks and prices fall, and if the reserves run out speculators attack the parity.' : 'The currency floats: it falls as reserves drain.'}</p>
      <div class="grid2 small">
        <div class="kv" title="${pct(E.reserves / Math.max(0.01, c.gdp))} of GDP · ${months.toFixed(0)} months of imports"><span>Reserves</span><span class="${E.reserves < 0 ? 'bad' : E.reserves < reserveTarget(c) ? 'warn' : ''}">${this.slideSpan('reserves', E.reserves, fmtMoney)} (${months.toFixed(0)}m)</span></div>
        <div class="kv"><span>Trade balance</span><span class="${E.tradeBalance < 0 ? 'bad' : 'good'}">${fmtMoney(E.tradeBalance)}/mo</span></div>
        <div class="kv" title="${pct(extDebtOf(c) / Math.max(0.01, c.gdp))} of GDP"><span>Owed abroad</span><span>${fmtMoney(extDebtOf(c))} (${pct(extDebtOf(c) / Math.max(0.01, c.gdp))})</span></div>
        ${c.debt && c.debt.foreign && Object.keys(c.debt.foreign).length ? `<div class="kv" title="State bonds bought by lenders abroad. They paid for them in foreign currency, and the state pays their interest and repayments from its own foreign currency."><span>Foreign bonds</span><span>${fmtMoney(Object.values(c.debt.foreign).reduce((a, v) => a + v, 0))}</span></div>` : ''}
        ${(E.stateFx || 0) > 1e-6 || (c.debt && c.debt.fxArrears > 0) ? `<div class="kv" title="The state's own foreign currency: what it borrowed abroad or received, kept for its payments abroad (bond interest, repayments, reparations). When it runs short, the treasury buys foreign currency at home before importers buy theirs; what it cannot find is the state's own arrears, and a year of them is a default. Private borrowers' debts abroad are their own, never the state's."><span>State's foreign currency</span><span class="${c.debt && c.debt.fxArrears > 0 ? 'bad' : ''}">${fmtMoney(E.stateFx || 0)}${c.debt && c.debt.fxArrears > 0 ? ` (in arrears ${fmtMoney(c.debt.fxArrears)})` : ''}</span></div>` : ''}
        <div class="kv"><span>Lent abroad</span><span>${fmtMoney(extAssetsOf(g, c))}</span></div>
        <div class="kv" title="${extRateParts(g, c).filter(p => p[1] > 0).map(([n, v]) => `${n}: ${(v * 100).toFixed(1)}%`).join(' · ')}. Borrowing falls as the rate rises."><span>Foreign interest</span><span>${fmtMoney((E.interestOut || 0) / pStep)}/mo (${(extRate(c, g) * 100).toFixed(1)}%)</span></div>
        <div class="kv" title="Banks lend part of the reserves we have to spare abroad, as far as their capital allows. If a borrower defaults, our banks lose capital."><span>Bank loans out</span><span>${fmtMoney(E.bankAbroad || 0)}</span></div>
        <div class="kv"><span>Borrowed</span><span>${fmtMoney((E.borrowed || 0) / pStep)}/mo</span></div>
        ${tcOwedOf(c) > 1e-6 || tcLentOf(g, c) > 1e-6 || E.tcDefaulted != null ? `<div class="kv" title="Suppliers' credit: exporters abroad and their banks sell to our importers on credit when we are short of foreign currency, as far as our export earnings can repay it, at the rate we pay abroad, repaid over about ${TRADE_CREDIT.TERM} months. Importers who leave it unpaid for ${TRADE_CREDIT.DEFAULT} months default, and no supplier sells to us on credit for ${yearsOf(TRADE_CREDIT.MEMORY)} years. Our own exporters lend to buyers abroad the same way, out of their savings and our banks.${tcLentOf(g, c) > 1e-6 ? ` We have sold ${fmtMoney(tcLentOf(g, c))} on credit abroad${E.tcBank > 1e-6 ? `, ${fmtMoney(E.tcBank)} of it carried by our banks` : ''}.` : ''}"><span>Trade credit owed</span><span class="${E.tcUnpaidSince != null || (E.tcDefaulted != null && g.month - E.tcDefaulted < TRADE_CREDIT.MEMORY) ? 'bad' : ''}">${fmtMoney(tcOwedOf(c))}${E.tcDefaulted != null && g.month - E.tcDefaulted < TRADE_CREDIT.MEMORY ? ' (cut off)' : E.tcUnpaidSince != null ? ' (unpaid)' : ''}</span></div>` : ''}
        ${c.extDefaulted != null && g.month - c.extDefaulted < PAY.DEFAULT_MEMORY ? `<div class="kv" title="Lenders abroad remember a default for five years."><span>Foreign credit</span><span class="bad">Cut (${Math.ceil(monthlyOf(PAY.DEFAULT_MEMORY - (g.month - c.extDefaulted)))}y)</span></div>` : ''}
        <div class="kv" title="${onGold(c) ? 'On the gold standard the currency is held at its parity. Deficits are paid in gold, so the money supply shrinks and prices fall instead of the currency.' : 'A floating currency: it falls as reserves run short: imports cost more at home and exporters earn more at home.'}"><span>Exchange rate</span><span class="${(E.fx || 1) < 0.9 ? 'warn' : ''}">${this.slideSpan('fx', E.fx || 1, v => v.toFixed(2) + '×')} ${onGold(c) ? `gold` : 'float'}</span></div>
        ${onGold(c) ? `<div class="kv" title="Speculators attack the parity when reserves fall below ${pct(-PAY.ATTACK_AT)} of GDP."><span>Gold flow</span><span class="${(E.goldFlow || 0) < 0 ? 'warn' : ''}">${fmtSigned(yearlyOf((E.goldFlow || 0) / pStep) * 100)}%/yr</span></div>` : ''}
      </div>
      ${P.owe.length ? `<div class="small">We owe: ${list(P.owe)}</div>` : ''}${P.owed.length ? `<div class="small">Owe us: ${list(P.owed)}</div>` : ''}
      ${this.stateLoansHtml(g, c)}
      ${E.attack ? `<div class="alert bad small"><b>Run on the currency</b> for ${g.month - E.attack.since} month(s): owners are sending ${fmtMoney(E.attack.flight / pStep)} a month abroad and interest rates carry a ${pct(PAY.DEFEND_PREMIUM)} premium to defend the parity. The attack ends when reserves are back above ${pct(PAY.ATTACK_OVER)} of GDP, or once they have risen four months running. ${E.attack.defend != null ? ` In ${gameDate(g, E.attack.defend)} we vowed to defend the parity.` : ''} <button data-act="currencyrun" style="margin-left:6px">See who gains, who loses</button> <button class="danger" data-act="leavegold" style="margin-left:6px">Leave the gold standard</button></div>` : onGold(c) && E.reserves / Math.max(0.01, c.gdp) < PAY.ATTACK_AT / 2 ? `<div class="alert warn small">Reserves are running low: speculators will attack the parity if they fall below ${pct(-PAY.ATTACK_AT)} of GDP.</div>` : ''}
      ${E.goldChoice && E.goldChoice.then ? this.sinceChoiceHtml(c, g, E.goldChoice, E.goldChoice.key === 'leave' ? 'We left the gold standard' : 'We vowed to defend the parity') : ''}
      ${E.fxCrisis > 0 ? `<div class="alert bad small"><b>Currency crisis:</b> foreign lenders have pulled out for ${Math.ceil(E.fxCrisis)} more month(s), and owners are moving capital abroad.</div>` : ''}
      ${E.importSqueeze > 0.02 ? `<div class="alert bad small">Out of foreign currency: we can pay for only ${pct(1 - E.importSqueeze)} of the imports we want (${fmtMoney(E.importWant || 0)}/mo), so ${pct(E.importSqueeze)} of them are not bought. What we can pay for is our reserves and this month's export earnings, after the interest and repayments we owe abroad, and what suppliers abroad will sell us on credit (${fmtMoney(tcPlanned(c) / pStep)} this month), which our exports must repay.${E.payCrisis ? ' <button data-act="paycrisis" style="margin-left:6px">Decide: ration, protect or stop paying abroad</button>' : ''}</div>` : ''}
      ${E.payChoice && E.payChoice.then ? this.sinceChoiceHtml(c, g, E.payChoice, { ration: 'We rationed imports', tariff: 'We raised tariffs', default: 'We stopped paying abroad' }[E.payChoice.key] || 'We chose') : ''}</div>`;
  },

  // Closed-loop economy, phase 1: who funds the state, and who holds its debt (fiscal.js).
  debtHtml(c, g) {
    const D = ensureDebt(c), tr = debtTrust(g, c);
    const owed = Math.max(0, -c.treasury), gN = c.gdpNom || c.gdp, YN = monthlyOf(gN);
    const rows = debtHolders(g, c);
    const L = D.last || {};
    const COL = { 'Domestic savers': '#d9b45a', Banks: '#8fb0dc', 'War bonds (the people)': '#9fc27a', 'Unpaid wages and suppliers': '#e2705f' };
    let h = `<div class="card"><h3>${icon('coin', 16)} State debt</h3>
      <p class="small muted" style="margin-top:0">The state pays from cash. A deficit has to be lent by someone: domestic savers (money that would otherwise build factories), banks (which create deposits, so it adds to inflation), or foreign lenders (and, at war, the people themselves, through war bonds out of their savings), unless the law lets us print money. Interest goes to whoever holds the debt. If lenders won't cover the deficit, bills go unpaid and spending is cut to what we can fund.</p>`;
    if (D.answer && D.answer.then) h += this.sinceChoiceHtml(c, g, D.answer, { austerity: 'We cut spending', print: 'We printed money', default: 'We defaulted' }[D.answer.key] || 'We chose');
    if (D.crisis > 0) h += `<div class="alert bad"><b>Sovereign debt crisis:</b> lenders won't cover our deficit. We are paying ${pct(D.payFrac)} of planned spending and owe ${fmtMoney(D.arrears)} in unpaid bills. Cut spending, raise taxes, print money if the law allows it, or default.${D.answer && D.answer.month >= g.month - D.crisis ? ` In ${gameDate(g, D.answer.month)} we chose: <b>${esc({ austerity: 'spending cuts', print: 'printing money', default: 'default' }[D.answer.key])}</b>.` : ''} <button data-act="debtcrisis" style="margin-left:6px">See who gains, who loses</button> <button class="danger" data-act="default" style="margin-left:6px">Default on the debt</button></div>`;
    h += `<div class="grid2">
        <div class="kv"><span>Debt</span><span class="${owed / gN > 0.9 ? 'bad' : owed / gN > 0.6 ? 'warn' : ''}">${fmtMoney(owed)} (${pct(owed / gN)} of GDP)</span></div>
        <div class="kv"><span>Yield lenders demand</span><span class="${D.yield > 0.1 ? 'bad' : ''}">${(D.yield * 100).toFixed(1)}%</span></div>
        <div class="kv" title="${tr.parts.map(p => `${p[0]}: ${p[1] >= 0 ? '+' : ''}${p[1].toFixed(2)}`).join(' · ')}"><span>Lenders' trust</span><span class="${tr.value < 0.6 ? 'bad' : tr.value < 0.9 ? 'warn' : 'good'}">${Math.round(tr.value * 100)}</span></div>
        <div class="kv"><span>Interest a year</span><span>${pct(yearlyOf(debtInterest(c)) / gN, 1)} of GDP</span></div>
      </div>`;
    if (owed > 0) {
      h += `<h4 style="margin:10px 0 4px">Who holds it</h4><div class="bar-stack" style="display:flex;height:10px;border-radius:3px;overflow:hidden;margin-bottom:4px">`;
      for (const r of rows) h += `<div title="${esc(r[0])}: ${fmtMoney(r[1])}" style="width:${(r[1] / owed * 100).toFixed(2)}%;background:${COL[r[0]] || (r[2] != null && g.countries[r[2]] ? g.countries[r[2]].color : '#9a8f7a')}"></div>`;
      h += `</div><div class="grid2">${rows.slice(0, 6).map(r => `<div class="kv"><span>${esc(r[0])}</span><span>${pct(r[1] / owed)}</span></div>`).join('')}</div>`;
    }
    const src = [['Savers lent', L.savers], ['Banks lent', L.banks], ['The people lent (war bonds)', L.people], ['Foreign lenders lent', L.foreign], ['Printed', (L.printed || 0) / ((c.econ && c.econ.moneyStep) || 1)], ['Left unpaid', L.shortfall], ['Repaid to lenders', -(L.repaid || 0)]].filter(x => Math.abs(x[1] || 0) > 1e-7);
    if (src.length) h += `<h4 style="margin:10px 0 4px">Last month's funding</h4><div class="grid2">${src.map(x => `<div class="kv"><span>${x[0]}</span><span class="${x[0] === 'Left unpaid' ? 'bad' : ''}">${fmtMoney(Math.abs(x[1]))} (${pct(Math.abs(x[1]) / YN, 1)} of a month's GDP)</span></div>`).join('')}</div>`;
    return h + `</div>`;
  },

  // What actually happened since the sliders were last moved (sim.js, policyChoice), from the next month on.
  policyChoiceHtml(c, g) {
    const P = c.policyChoice;
    if (!P || P.month >= g.month) return '';
    const moves = policyChoiceMoves(c, P);
    if (!moves.length) return '';
    const fmt = (k, v) => RATE_KEYS[k] ? pct(v) : k === 'moneyGrowth' ? v.toFixed(1) + '%/yr' : v.toFixed(1) + '%';
    const what = moves.slice(0, 4).map(m => `${(POLICY_LIMITS[m.key] ? POLICY_LIMITS[m.key].label : m.key === 'moneyGrowth' ? 'Money growth' : m.key).toLowerCase()} ${fmt(m.key, m.from)} → ${fmt(m.key, m.to)}`).join(', ');
    return this.sinceChoiceHtml(c, g, P, `We set ${what}${moves.length > 4 ? ` and ${moves.length - 4} more` : ''}`);
  },

  // What actually happened since a crisis choice (dilemmas.js, sinceChoice), for three years after it.
  // State loans between governments and their conditions (loanterms.js): what we owe and to whom, what is owed us.
  stateLoansHtml(g, c) {
    if (typeof loansOwedBy !== 'function') return '';
    const owe = loansOwedBy(g, c.id).map(r => loanLine(g, r, 'owe')), owed = loansOwedTo(g, c.id).map(r => loanLine(g, r, 'owed'));
    if (!owe.length && !owed.length) return '';
    const row = (x, side) => `<div class="kv small" title="${esc(side === 'owe' ? `Lent by ${x.who}, repaid in foreign currency through the state's own account; a year in arrears is a default.` : `Lent to ${x.who}; they repay in foreign currency.`)}"><span>${side === 'owe' ? 'To' : 'From'} ${esc(x.who)} <span class="muted">· ${esc(x.terms)}</span></span><span class="${/arrears|default|receivership|called/.test(x.terms) ? 'bad' : ''}">${fmtMoney(x.owed)}${x.months > 0 ? ` <span class="muted">(${Math.ceil(x.months)}m)</span>` : ''}</span></div>`;
    const rx = owe.filter(x => x.r.rx != null);
    return `<div style="margin-top:6px"><div class="small"><b>Loans between states</b></div>
      ${owe.map(x => row(x, 'owe')).join('')}${owed.map(x => row(x, 'owed')).join('')}
      ${rx.length ? `<div class="alert bad small">${rx.map(x => `${esc(x.who)}'s agents hold our customs: every month's duties go to them until ${fmtMoney(x.owed)} is paid.`).join(' ')}</div>` : ''}
      ${c.loanCap != null ? `<div class="small ${typeof ltDeficit === 'function' && ltDeficit(c) > c.loanCap + LOAN_TERMS.SLACK ? 'bad' : 'muted'}">A loan's condition holds our budget deficit under ${pct0(c.loanCap)} of output (${typeof ltDeficit === 'function' && ltDeficit(c) > 0 ? `now ${(ltDeficit(c) * 100).toFixed(1)}%` : 'the budget is in surplus now'}). A year over it and the loan falls due.</div>` : ''}</div>`;
  },

  sinceChoiceHtml(c, g, rec, what) {
    if (!rec || !rec.then || g.month - rec.month > 36) return '';
    const S = sinceChoice(g, c, rec.then);
    if (!S) return '';
    const months = g.month - rec.month, r = Math.round;
    if (months < 1) return `<div class="small muted" style="margin-top:4px">${esc(what)} this month. Come back next month to see what it did.</div>`;
    const arrow = (a, b, goodUp, f) => { const d = b - a, cls = Math.abs(d) < 1e-9 ? '' : (d > 0) === goodUp ? 'good' : 'bad'; return `<span class="${cls}">${f(a)} → ${f(b)}</span>`; };
    const groups = S.groups.length
      ? S.groups.slice(0, 5).map(x => `<span class="${x.delta > 0 ? 'good' : 'bad'}" title="${esc(x.name)}: clout ${pct(x.clout)}">${x.icon} ${esc(x.name)} ${r(x.then)} → ${r(x.now)}</span>`).join(' · ')
      : '<span class="muted">no interest group has moved much</span>';
    return `<div class="small" style="margin-top:6px;padding-top:4px;border-top:1px dashed var(--line-soft)"><b>What actually happened</b> <span class="muted">since ${esc(what.toLowerCase())} in ${gameDate(g, rec.month)} (${months} month${months === 1 ? '' : 's'})</span>:
      unemployment ${arrow(S.unemployment[0], S.unemployment[1], false, v => pct(v, 1))}, living standards ${arrow(S.sol[0], S.sol[1], true, v => v.toFixed(0))}, support ${arrow(S.support[0], S.support[1], true, v => v.toFixed(0))}, stability ${arrow(S.stability[0], S.stability[1], true, v => v.toFixed(0))}.
      <div>${groups}</div><div class="muted">Not all of it is the choice's doing: the rest of the economy and politics moved too.</div></div>`;
  },

  moneyHtml(c, g) {
    const E = ensureMoney(c), law = c.laws.monetary, inf = inflationYoY(c);
    let h = `<div class="card"><h3>${icon('coin', 16)} Money and prices</h3><p class="small muted" style="margin-top:0"><b>${esc(LAW_CATS.monetary.opts[law].name)}</b>: ${MONETARY_INFO[law]} (Change it in the Constitution, on the Legislature page.)</p>
      <div class="grid2">
        <div class="kv" data-tip="inflation"><span>Inflation</span><span class="${inf > 0.08 ? 'bad' : inf < -0.01 ? 'warn' : ''}">${fmtSigned(inf * 100)}%/yr</span></div>
        <div class="kv" data-tip="inflation"><span>Expected</span><span>${fmtSigned(moneyAnnual(E, E.piE) * 100)}%/yr</span></div>
        <div class="kv"><span>Price level</span><span>${this.slideSpan('pl', E.pl * 100, v => v.toFixed(0))} <small class="muted">(${esc(eraOf(g).priceLabel)})</small></span></div>
        <div class="kv"><span>Interest rate</span><span>${this.slideSpan('rate', E.rate * 100, v => v.toFixed(1) + '%')}</span></div>
        <div class="kv"><span>Money growth</span><span>${fmtSigned(moneyAnnual(E, E.moneyGrowth) * 100)}%/yr</span></div>
        <div class="kv" title="Nominal wages relative to prices: below 100, pay is lagging behind prices"><span>Real wages</span><span class="${E.realWage < 0.98 ? 'bad' : E.realWage > 1.02 ? 'good' : ''}">${Math.round(E.realWage * 100)}</span></div>
      </div>`;
    if (law === 'state') {
      const mg = c.policy.moneyGrowth == null ? 4 : c.policy.moneyGrowth;
      h += `<div class="slider-row"><label><span>Money growth</span><span id="pv-moneyGrowth">${mg.toFixed(0)}%/yr</span></label><input type="range" data-policy="moneyGrowth" min="0" max="40" step="1" value="${mg}"><small>Faster than the economy grows means inflation. Inflation erodes the national debt, savings and wages.</small></div>
        <div id="money-winners">${this.moneyWinnersHtml(c, g)}</div>
        <label class="small" style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-act="monetize" ${c.policy.monetize ? 'checked' : ''}> Print money to cover the budget deficit${E.printed > 0 ? ` <span class="warn">(printing ${fmtMoney(E.printed / (E.moneyStep || 1))} a month)</span>` : ''}</label>`;
    }
    return h + '</div>';
  },

  // ------------------------------------------------------------------ press

  pressHtml(c, g) {
    const k = pressStrength(c);
    let h = `<div class="card"><h3>${icon('news', 16)} The Press</h3>`;
    if (!k) return h + '<p class="small muted" style="margin:0">All newspapers belong to the state. There are no press barons, and no criticism.</p></div>';
    h += `<p class="small muted" style="margin-top:0">Press barons pull public opinion toward their views, give their favorite party coverage, and sway approval and referendums. ${k < 1 ? 'Under a licensed press their influence is halved, and papers can be censored.' : ''} Press effect on approval: <b class="${pressApproval(c) >= 0 ? 'good' : 'bad'}">${fmtSigned(pressApproval(c))}</b>.</p>`;
    if (!(c.barons || []).length) return h + '<p class="small muted">No major papers yet. They appear as literacy grows.</p></div>';
    c.barons.forEach((b, i) => {
      const att = b.attitude > 0.25 ? ['friendly', 'good'] : b.attitude < -0.25 ? ['hostile', 'bad'] : ['neutral', 'muted'];
      h += `<div class="person"><div>${portraitSVG(b.ch, { size: 46, gov: c.gov })}</div><div class="pinfo"><div><b>${esc(b.paper)}</b>${(() => { const f = typeof paperOwner === 'function' ? paperOwner(c, b) : null; return f ? ` <span class="small muted">owned by <a href="#" data-act="firm" data-id="${f.id}" data-open="1">${esc(f.name)}</a></span>` : ''; })()}</div><div class="small">${esc(b.ch.name)}, ${b.ch.age} · <span class="${att[1]}">${att[0]}</span> · ${ideologyText(b.slant)}</div>${bar('Readership', b.reach * 100, { color: '#8fb0dc', text: pct(b.reach) })}</div>
        <div class="pact">${pressActionList(g, c, b).map(({ a, reason }) => this.compactActionBtn(c, 'press', a, reason, `data-i="${i}"`)).join('')}</div></div>`;
    });
    return h + '</div>';
  },

  // ------------------------------------------------------------------ laws

  // The Constitution lives on the Legislature page (the owner's decision: a dedicated legislature screen).
  // The Politics page keeps a short card: what our laws make us, the bills before the house, and the way there.
  lawsPointerHtml(c, g) {
    ensureLaws(c);
    const gv = GOVS[c.gov], label = constitutionLabel(c), R = c.reform, B = c.budgetBill, name = this.chamberName(c);
    const bills = [];
    if (R) { const sup = R.support != null ? R.support : lawSupport(g, c, R.cat, R.opt); bills.push(`${esc(LAW_CATS[R.cat].name)}: ${esc(LAW_CATS[R.cat].opts[R.opt].name)} <span class="${sup >= 0.5 ? 'good' : 'bad'}">${pct0(sup)} support${sup >= 0.5 ? '' : ', stalled'}</span>`); }
    if (B) bills.push(`the budget <span class="${(B.support || 0) >= 0.5 ? 'good' : 'bad'}">${pct0(B.support || 0)} support</span>`);
    return `<div class="card"><h3>${icon('politics', 16)} The Constitution</h3><p class="small" style="margin-top:0">${label !== gv.name ? `Our laws make us a <b>${esc(label)}</b>. ` : ''}Our ${LAW_KEYS.length} laws, their alternatives and who gains and who loses from each, and the reforms before ${esc(name.replace(/^The /, 'the '))}, are on the <b>Legislature</b> page.</p>
      <div class="small">${bills.length ? `Before the house: ${bills.join(' · ')}.` : '<span class="muted">No bill is before the house.</span>'}</div>
      <button class="small" data-act="tab" data-tab="legislature" style="margin-top:6px">Open the Legislature: laws and reforms</button></div>`;
  },

  // The law reform before the house, with its progress, support and actions (the Constitution card and the Legislature).
  reformBillHtml(c, g) {
    const R = c.reform;
    if (!R) return '';
    const O = LAW_CATS[R.cat].opts[R.opt], sup = R.support != null ? R.support : lawSupport(g, c, R.cat, R.opt);
    return `<div class="alert info"><b>Bill under debate:</b> ${esc(LAW_CATS[R.cat].name)}: ${esc(O.name)}${bar('Progress', R.progress)}
        <div class="small">Support: <b class="${sup >= 0.5 ? 'good' : 'bad'}">${pct(sup)}</b> ${sup >= 0.5 ? '(passing)' : '(stalled: it may be voted down)'} · ${R.months} months</div>${this.lawVotersHtml(c, g, R)}
        <div style="display:flex;gap:6px;margin-top:6px"><button data-act="lawact" data-a="abandon">Withdraw</button><button class="danger" data-act="lawact" data-a="decree">${this.forceLabel(c, g, R)}</button></div>${this.forceHtml(c, g, R)}</div>`;
  },

  // How each party votes on the law reform in parliament, and, beside a party against that would take
  // one, the promise that would win its votes (laws.js lawPromise): a budget line held for two years.
  lawVotersHtml(c, g, R) {
    if (typeof lawVoters !== 'function' || !(GOVS[c.gov].elections === 'free' && c.lastElection && !c.lastElection.sham)) return '';
    const V = lawVoters(g, c, R.cat, R.opt).sort((a, b) => b.seats - a.seats);
    if (!V.length) return '';
    const row = v => {
      let act = '';
      if (!v.yes && typeof lawDealRefusal === 'function' && !lawDealRefusal(g, c, v)) act += ` <button class="small" data-act="lawact" data-a="deal" data-p="${esc(String(v.id))}" title="Money for their regions (wages and contracts in the provinces they won) buys their votes for this law">Win them over: ${fmtMoney(lawDealCost(g, c, v))}</button>`;
      if (!v.yes) {
        const no = lawPromiseRefusal(g, c, v), T = no ? null : lawPromiseTerm(g, c, v);
        if (no) act += ` <span class="muted" title="${esc(no)}">no promise</span>`;
        else if (T) {
          const what = `${T.label} ${T.dir > 0 ? 'at least' : 'at most'} ${policyLabel(T.key, T.to)}`;
          act += ` <button class="small" data-act="lawact" data-a="promise" data-p="${esc(String(v.id))}" title="Promise them ${esc(what.toLowerCase())} for two years, once this law passes. No money, but it binds the sliders; breaking it means they will not take our word for five years and legitimacy falls.">Promise: ${esc(what)}</button>`;
        }
      }
      return `<div class="kv small"><span><span class="swatch" style="background:${v.color};width:10px;height:10px"></span> ${esc(v.name)}${v.gov ? ' <span class="muted">(government)</span>' : ''}${v.promised ? ' <span class="muted">(a promise)</span>' : v.dealt ? ' <span class="muted">(a deal)</span>' : ''}</span><span><span class="${v.yes ? 'good' : 'bad'}">${v.yes ? 'for' : 'against'}</span> · ${v.seats} seats${act}</span></div>`;
    };
    return `<div class="small law-voters" style="margin-top:4px">${V.map(row).join('')}</div>`;
  },

  // The chamber that passes bills, named for the regime (the owner's decision: a Legislature window).
  chamberName(c) {
    const N = { democracy: 'Parliament', constMonarchy: 'Parliament', absMonarchy: 'The Royal Council', junta: 'The Council of Officers', communist: 'The Party Congress',
      fascist: 'The Leader\'s Council', theocracy: 'The Council of Clerics', technocracy: 'The Expert Council', oligarchy: 'The Merchant Senate', councilRepublic: 'The Congress of Councils', corporateState: 'The Chamber of Corporations' };
    return N[c.gov] || (GOVS[c.gov].elections === 'free' ? 'Parliament' : 'The Council of State');
  },

  // The Legislature: every bill before the house in one place (the budget bill and the law reform), who
  // decides (the seats, or the power base by its weight and loyalty), and the mandate. Read-only: its
  // buttons are the bills' own actions (budgetbill.js, laws.js).
  viewLegislature(c, g) {
    const gv = GOVS[c.gov], free = gv.elections === 'free' && c.lastElection && !c.lastElection.sham, name = this.chamberName(c);
    let h = `<div class="card"><h3>${icon('politics', 16)} ${esc(name)}</h3><p class="small muted" style="margin-top:0">${free
      ? 'Bills need a majority of the seats. Each party votes by its views; the governing parties back the government unless a bill goes too far against them.'
      : 'Bills need the backing of the power base: each group weighs what a bill does for it, and how loyal it already is. The government can decree what they refuse, at a price.'}${c.emergency ? ' <b>A state of emergency is in force:</b> taxes and spending change at once.' : ''}</p>`;
    if (free) {
      const gov = new Set([c.rulingParty, ...((c.coalition && c.coalition.partners) || []).map(p => p.id)]);
      const seats = c.lastElection.results.reduce((s, r) => s + (gov.has(r.id) ? r.seats : 0), 0), tot = c.lastElection.results.reduce((s, r) => s + r.seats, 0) || 1;
      h += `<div class="small">The government holds <b class="${seats / tot > 0.5 ? 'good' : 'bad'}">${seats} of ${tot} seats</b>${seats / tot > 0.5 ? '' : ': a minority, so every bill needs votes from the opposition'}.</div>` + this.seatBar(c.lastElection, c);
      // What coalition partners ask in return for their seats (coalitions.js), and whether we deliver.
      const P = (c.coalition && c.coalition.partners) || [];
      if (P.length) h += `<div class="small" style="margin-top:6px"><b>Our partners ask in return</b></div>` + P.map(pt => {
        const party = c.parties.find(x => x.id === pt.id), met = demandMet(c, pt.demand), sat = Math.round(pt.satisfaction || 0);
        return `<div class="kv small" title="Satisfaction ${sat}: below 25 they may walk out of the government."><span>${party ? esc(party.name) : esc(pt.id)}: ${esc(coalitionDemandText(pt.demand))}</span><span class="${met ? 'good' : 'bad'}">${met ? 'met' : 'not met'} · satisfied ${sat}</span></div>`;
      }).join('');
    } else {
      const base = Object.entries(gv.base).sort((a, b) => b[1] - a[1]);
      h += base.map(([f, w]) => `<div class="kv small"><span>${FACTIONS[f].icon} ${esc(FACTIONS[f].name)}</span><span>weight ${pct0(w / base.reduce((s, x) => s + x[1], 0))} · loyalty <b class="${c.factions[f] >= 50 ? 'good' : c.factions[f] < 30 ? 'bad' : ''}">${Math.round(c.factions[f])}</b></span></div>`).join('');
    }
    h += '</div>';
    const n = (c.reform ? 1 : 0) + ((c.budgetBill || c.budgetDraft) ? 1 : 0);
    h += `<div class="card"><h3>Bills before ${esc(name.replace(/^The /, 'the '))}</h3>`;
    if (!n) h += `<p class="small muted" style="margin:0">No bill is before the house. Propose a reform from the Constitution below; draft a budget with the sliders on the Economy page.</p>`;
    h += `<div id="budget-bill">${this.budgetBillHtml(c, g)}</div>`;
    h += `<div style="display:flex;gap:6px;margin-top:8px"><button class="small" data-act="tab" data-tab="economy">Draft taxes and spending (Economy)</button></div></div>`;
    // Law reforms are proposed here too: the Constitution, with the reform before the house, the mandate and each law's alternatives.
    h += this.lawsHtml(c, g);
    return h;
  },

  lawsHtml(c, g) {
    ensureLaws(c);
    const gv = GOVS[c.gov], P = lawPresetOf(c), R = c.reform;
    const label = constitutionLabel(c);
    let h = `<div class="card"><h3>${icon('politics', 16)} The Constitution</h3><p class="small" style="margin-top:0">${label !== gv.name ? `Our laws make us a <b>${esc(label)}</b>. ` : ''}${gv.elections === 'free' ? 'Bills need a majority in parliament.' : 'Reforms need the backing of the regime\'s power base.'} A bill costs no political capital, only support, and takes months; opponents grow restless while it is debated. Laws that break with the regime's tradition (◇) carry their full effects.</p>`;
    h += this.mandateHtml(c, g);
    if (R) h += this.reformBillHtml(c, g);
    if (c.lawChoice && LAW_CATS[c.lawChoice.cat]) { const LC = c.lawChoice, C = LAW_CATS[LC.cat]; h += this.sinceChoiceHtml(c, g, LC, `We adopted ${C.opts[LC.opt] ? C.opts[LC.opt].name : LC.opt} (${C.name.toLowerCase()})`); }
    const pick = this.lawPick || {}, clout = interestClout(c);
    if (typeof constitutionMatrixHtml === 'function') h += constitutionMatrixHtml(c, pick.cat);
    if (pick.cat && LAW_CATS[pick.cat]) {
      const cat = pick.cat, C = LAW_CATS[cat], cur = c.laws[cat];
      h += `<div class="law-drawer"><div class="law-drawer-head"><span><b>${esc(C.name)}</b> · current: ${esc(C.opts[cur].name)}${cur !== P[cat] ? ' ◇' : ''}</span><a href="#" data-act="lawpick" data-cat="${cat}" data-opt="">Close ✕</a></div>`;
      for (const opt in C.opts) {
        if (opt === cur) continue;
        const O = C.opts[opt], sup = lawSupport(g, c, cat, opt);
        const fx = Object.fromEntries(Object.entries(O.fx).map(([k, v]) => [k, v - (C.opts[cur].fx[k] || 0)]).concat(Object.entries(C.opts[cur].fx).filter(([k]) => !(k in O.fx)).map(([k, v]) => [k, -v])).filter(([k, v]) => v && !['growth', 'army'].includes(k) && !FACTION_KEYS.includes(k)));
        h += `<div class="opt" style="margin:6px 0;cursor:default;border:1px solid var(--line);border-radius:5px;${pick.opt === opt ? 'border-color:var(--gold)' : ''}"><div class="lbl">${esc(O.name)}${opt === P[cat] ? ' <span class="ftag">tradition</span>' : ''}</div><div class="small muted">${esc(O.desc)}</div><div>${describeEffects(fx)}</div>${this.winnersHtml(c, g, cat, opt, clout)}
          <div class="small" style="display:flex;justify-content:space-between;align-items:center;margin-top:4px"><span>Support: <b class="${sup >= 0.5 ? 'good' : 'bad'}">${pct(sup)}</b></span>
          <span><button class="primary" data-act="propose" data-cat="${cat}" data-opt="${opt}" ${R ? 'disabled' : ''}>Propose</button>
          ${canReferendum(c) ? `<button data-act="referendum" data-cat="${cat}" data-opt="${opt}" ${referendumWait(g, c) > 0 ? 'disabled' : ''} title="Put it to the people: decided at once by the public's views, class by class. Win: +5 legitimacy. Lose: −6 legitimacy, −3 approval. No more than one a year.${referendumWait(g, c) > 0 ? ` Next possible in ${Math.ceil(referendumWait(g, c))} month(s).` : ''}">Referendum · public ${pct(publicSupport(g, c, cat, opt))}</button>` : ''}</span></div></div>`;
      }
      h += '</div>';
    } else {
      h += '<p class="small muted" style="margin:4px 0 0;text-align:center">Click any law tile above to review alternatives or propose a reform.</p>';
    }
    return h + '</div>';
  },

  // The minimum wage (4c, step 4; economy.js, MIN_WAGE): the floor, who it lifts and what it costs.
  minWageRowHtml(c, g) {
    const E = c.econ, law = (c.laws && c.laws.minWage) || 'none';
    if (law === 'none' || !E.minWage) return `<div class="kv" title="No law sets a floor under pay. A minimum wage is a law (Legislature page): a low one lifts only the worst-paid jobs; a high one lifts many, and businesses that cannot pay it lay their workers off."><span>Minimum wage</span><span class="muted">none</span></div>`;
    const M = E.minWage, O = minWageOutlook(g, c);
    const tip = `No job in a business may pay less than ${pct(minWageShare(c))} of the average wage ($${((E.wageAvg || 0) * 1000).toFixed(0)} a month a head; the floor is $${((M.floor) * 1000).toFixed(0)}). Where a business's lowest-paid job would earn less, its wage bill is lifted to pay the floor, out of its owners' profits. Where what it makes cannot cover the floor, private owners lay its workers off and in time close it; state plants pay what they can and keep running.\n\nThis month: ${pct(M.lifted)} of the lowest-paid hands earned more because of it, at ${pct(M.extra, 2)} of output in extra pay${M.short > 0.005 ? `; ${pct(M.short)} work where the business cannot pay it in full` : ''}. ${O.squeezed > 0 ? `About ${fmtPopPlain(O.squeezed)} of them work in businesses that cannot pay it and are laying off.` : 'No business is laying off because of it.'}`;
    return `<div class="kv" title="${esc(tip)}"><span>Minimum wage</span><span>${law === 'high' ? 'high' : 'low'} (${pct(minWageShare(c))} of average pay) · ${M.lifted > 0 ? `lifts ${pct(M.lifted)} of the low-paid` : 'no job pays below it'}${O.squeezed > 0 ? ` <span class="warn">· ${fmtPopPlain(O.squeezed)} in businesses laying off</span>` : ''}</span></div>`;
  },

  // Who gains and who loses from a reform (winners.js), before it is proposed.
  winnersHtml(c, g, cat, opt, clout) {
    const W = lawWinners(g, c, cat, opt, clout);
    if (!W.groups.length) return '';
    const r = Math.round, sgn = v => (v >= 0 ? '+' : '') + v.toFixed(1);
    const row = x => {
      const up = (x.delta || x.later - x.now) > 0;
      const later = Math.abs(x.later - x.after) >= 0.5 ? ` · in time → ${r(x.later)}` : '';
      return `<div class="kv small" title="${esc(x.name)}: clout ${pct(x.clout)} of the interest groups' weight. Loyalty ${r(x.now)} now; ${r(x.after)} the day the law passes (its reaction to the change); its target then moves ${sgn(x.shift)}, so loyalty drifts toward about ${r(x.later)} over the following months. Below ${WINNERS.HOSTILE} the group counts as disloyal."><span>${x.icon} ${esc(x.name)} <span class="muted">(clout ${pct(x.clout)})</span></span><span class="${up ? 'good' : 'bad'}">${up ? '▲' : '▼'} ${r(x.now)} → ${r(x.after)}${later}${x.turns === 'against' ? ' · turns disloyal' : x.turns === 'back' ? ' · won back' : ''}</span></div>`;
    };
    const up = x => (x.delta || x.later - x.now) > 0;
    const gain = W.groups.filter(up), lose = W.groups.filter(x => !up(x));
    // The labor law also changes wage bargaining (economy.js): show where wages' share would head.
    let barg = '';
    if (cat === 'labor' && typeof bargainParts === 'function' && c.econ) {
      const now = bargainParts(c).target, then = bargainParts(c, opt).target, ls = ECON.LABOR_SHARE;
      if (Math.abs(then - now) > 0.002) barg = `<div class="kv small" title="Outside farming, the labor law sets how hard workers bargain over what businesses make, read against today's labor market (${pct(c.econ.unemployment || 0, 1)} out of work) and the labor movement. The share moves over about a year as contracts are renewed. More for wages is less profit for owners to invest."><span>⚒ Wages' share of value added</span><span class="${then > now ? 'good' : 'bad'}">${pct(ls * now)} → ${pct(ls * then)} over a year · workers' pay ${fmtSigned((then / now - 1) * 100)}%, owners' profits ${fmtSigned(((1 - ls * then) / (1 - ls * now) - 1) * 100)}%</span></div>`;
    }
    // The minimum wage (economy.js, minWageOutlook): who it would lift and who would lose their jobs, at today's pay.
    if (cat === 'minWage' && typeof minWageOutlook === 'function' && c.econ && c.econ.wageAvg > 0) {
      const O = minWageOutlook(g, c, opt), N = minWageOutlook(g, c), hands = n => fmtPopPlain(n);
      const line = (tip, body) => `<div class="small" style="margin-top:3px" title="${esc(tip)}">⚒ <b>The lowest-paid:</b> ${body}</div>`;
      if (!O.share) barg = line('Without a floor, pay is whatever bargaining under the labor law settles on.', N.lifted > 0 ? `<span class="bad">${hands(N.lifted)} lose the floor under their pay</span>${N.squeezed > 0 ? `; ${hands(N.squeezed)} jobs in businesses that could not pay it are safe` : ''}` : 'no one earns the floor today');
      else barg = line(`At today's pay the floor would be $${(O.floor * 1000).toFixed(0)} a month, ${pct(O.share)} of the average wage in businesses ($${(O.avg * 1000).toFixed(0)}). Where a business's lowest-paid job earns less, its bill is lifted out of profits. Private businesses that cannot pay it from what they make lay off and in time close; state plants pay what they can and keep running.`,
        O.lifted > 0 ? `<span class="good">${pct(O.lifted / Math.max(1, O.low))} would earn more</span>, ${pct(O.extra, 1)} of output in extra pay${O.squeezed > 0 ? `; <span class="bad">${hands(O.squeezed)} work in businesses that would lay off</span>` : ''}` : 'no job pays below it today');
    }
    // The services' people (middleclass.js): what the law does to their takings and pay, and which group they sway.
    const svc = typeof svcLawStakes === 'function' ? svcLawStakes(c, cat, opt).slice(0, 4) : [];
    const svcH = svc.length ? `<div class="small" style="margin-top:3px" title="From this month's books of the shops, carriers, banks, doctors' practices and servants' registries. Each group weighs the change in its members' income by their share of its clout.">🛒 <b>Shops and offices:</b> ${svc.map(x => `${esc(x.who)} (${fmtPopPlain(x.n)}${x.f ? `, with the ${esc(FACTIONS[x.f].name.toLowerCase())}` : ''}) <span class="${x.d > 0 ? 'good' : 'bad'}">${x.role === 'owners' ? 'takings' : 'pay'} ${fmtSigned(x.d * 100, 0)}%</span>`).join('; ')}</div>` : '';
    return `<div class="winners" style="margin-top:6px;padding-top:4px;border-top:1px dashed var(--line-soft)"><div class="small"><b>Who gains, who loses</b> <span class="muted" title="The change in the support meter the day the law passes, through the power base and the interest groups weighted by clout.">· support at once ${sgn(W.support)}</span></div>${gain.map(row).join('')}${lose.map(row).join('')}${barg}${svcH}${this.firmsOnLawHtml ? this.firmsOnLawHtml(c, cat, opt) : ''}</div>`;
  },

  // ------------------------------------------------------------------ ledger

  viewLedger(c, g) {
    const L = Object.assign({ view: 'nation', range: '20y', metric: 'gdp' }, this.ledger || {});
    const seg = (k, opts) => `<div class="ledger-tabs">${opts.map(([v, label]) => `<button class="${L[k] === v ? 'active' : ''}" data-act="ledger" data-k="${k}" data-v="${v}">${label}</button>`).join('')}</div>`;
    const monthly = (arr) => {
      if (!arr) return [];
      const pts = arr.map((v, i) => [g.month - (arr.length - 1 - i), v]);
      return L.range === '5y' ? pts.slice(-60) : pts;
    };
    // Long-run (yearly) series where they exist; monthly otherwise.
    const series = (x, key) => {
      if (L.range === 'all' && x.histY && x.histY[key] && x.histY[key].length >= 2) return x.histY[key].map((v, i) => [x.histY.month[i], v]);
      return monthly(x.hist[key]);
    };
    let h = `<div class="card"><h3>${icon('ledger', 16)} The Ledger</h3>${seg('view', [['nation', 'Our nation'], ['compare', 'Compare nations'], ['prices', 'World prices']])}${seg('range', [['5y', '5 years'], ['20y', '20 years'], ['all', 'All time']])}</div>`;
    if (L.view === 'nation') {
      const chart = (title, s, opts) => `<div class="card"><h4 style="margin-top:0">${title}</h4>${lineChart(s, opts)}</div>`;
      h += chart('Gross domestic product', [{ pts: series(c, 'gdp'), color: '#d8b66a', label: 'Real GDP' }, { pts: monthly(c.hist.gdp).map((p, i, a) => { const pl = c.hist.pl, k = pl ? pl.length - a.length + i : -1; return [p[0], k >= 0 && pl[k] ? p[1] * pl[k] : null]; }), color: '#8fb0dc', label: 'GDP in currency', dash: true }], { fmt: v => fmtMoney(v), zero: true });
      h += chart('Politics', [
        { pts: series(c, 'approval'), color: '#7fc98f', label: 'Approval' }, { pts: series(c, 'stability'), color: '#e3a64e', label: 'Stability' },
        { pts: monthly(c.hist.unrest), color: '#e2705f', label: 'Unrest' },
      ], { min: 0, max: 100, fmt: v => v.toFixed(0) });
      h += chart('Prices and money', [{ pts: monthly(c.hist.infl), color: '#e2705f', label: 'Inflation %/yr' }, { pts: monthly(c.hist.rate), color: '#8fb0dc', label: 'Interest rate %' }], { fmt: v => v.toFixed(1) + '%', zero: true });
      h += chart('Credit and confidence', [{ pts: monthly(c.hist.credit), color: '#e3a64e', label: 'Private debt, % of GDP' }, { pts: monthly(c.hist.conf), color: '#8fb0dc', label: 'Business confidence' }], { fmt: v => v.toFixed(0), zero: true });
      h += chart('Income inequality (Gini × 100)', [{ pts: monthly(c.hist.gini), color: '#e3a64e', label: 'Gini' }], { fmt: v => v.toFixed(0) });
      h += chart('Real wages (100 = keeping up with prices)', [{ pts: monthly(c.hist.rwage), color: '#7fc98f', label: 'Real wages' }], { fmt: v => v.toFixed(0) });
      h += chart('Living standard', [{ pts: series(c, 'sol'), color: '#8fb0dc', label: 'Average standard of living' }], { fmt: v => v.toFixed(0) });
      h += chart('Population (millions)', [{ pts: series(c, 'pop'), color: '#c9a0dc', label: 'Population' }], { fmt: v => v.toFixed(1) + 'M' });
      h += chart('Treasury', [{ pts: monthly(c.hist.treasury), color: '#d8b66a', label: 'Treasury' }], { fmt: v => fmtMoney(v), zero: true });
      h += chart('State budget (per month)', [{ pts: monthly(c.hist.revenue), color: '#7fc98f', label: 'Revenue' }, { pts: monthly(c.hist.spend), color: '#e2705f', label: 'Spending and interest' }], { fmt: v => fmtMoney(v), zero: true });
      h += chart('Unemployment', [{ pts: monthly(c.hist.unemp), color: '#e2705f', label: 'Unemployment' }], { fmt: v => v.toFixed(1) + '%', zero: true });
      h += chart('Army (thousands)', [{ pts: monthly(c.hist.army), color: '#a3a3a3', label: 'Soldiers' }], { fmt: v => v.toFixed(0) + 'k', zero: true });
      h += '<p class="small muted">Some series begin when you take office. Monthly records cover the last 20 years; "All time" uses yearly records where they exist.</p>';
    } else if (L.view === 'compare') {
      const M = { gdp: ['GDP', x => x.gdp, v => fmtMoney(v)], gdppc: ['GDP per person', x => x.gdp / Math.max(1, x.pop) * 1e9, v => '$' + Math.round(v)], pop: ['Population', x => x.pop / 1e6, v => v.toFixed(1) + 'M'],
        sol: ['Living standard', x => x.econ.avgSol, v => v.toFixed(0)], stability: ['Stability', x => x.stability, v => v.toFixed(0)], approval: ['Approval', x => x.approval, v => v.toFixed(0)] };
      const [mname, cur, fmt] = M[L.metric] || M.gdp;
      h += `<div class="card">${seg('metric', Object.entries(M).map(([k, v]) => [k, v[0]]))}`;
      const top = g.countries.filter(x => x.alive).sort((a, b) => cur(b) - cur(a)).slice(0, 7);
      if (!top.includes(c)) top.push(c);
      const mk = x => {
        if (L.metric === 'gdppc') {
          const gd = series(x, 'gdp'), pp = series(x, 'pop');
          return gd.map((p, i) => [p[0], pp[i] && pp[i][1] ? p[1] / pp[i][1] * 1000 : null]);
        }
        return series(x, L.metric);
      };
      h += lineChart(top.map(x => ({ pts: mk(x), color: x.color, label: x.name, width: x === c ? 3 : 1.6 })), { fmt, zero: ['gdp', 'pop'].includes(L.metric) });
      h += `<table class="list" style="margin-top:10px"><tr><th>Nation</th><th>${mname}</th><th>Rank</th></tr>${top.map((x, i) => `<tr class="click ${x === c ? 'me' : ''}" data-act="select" data-id="${x.id}"><td>${swatch(x)} ${esc(x.name)}</td><td>${fmt(cur(x))}</td><td>${g.countries.filter(y => y.alive && cur(y) > cur(x)).length + 1}</td></tr>`).join('')}</table></div>`;
    } else {
      const P = g.priceHist || {};
      h += '<div class="card"><p class="small muted" style="margin-top:0">World market prices. The dashed line is each good\'s base price.</p><div class="grid2">';
      for (const k in GOODS) {
        const arr = P[k] || [];
        const pts = monthly(arr);
        const now = g.worldMarket && g.worldMarket.prices[k] || GOODS[k].base;
        const rel = now / GOODS[k].base - 1;
        h += `<div><div class="kv" style="border:0"><span>${goodIcon(k, 14)} ${esc(GOODS[k].name)}</span><span class="${rel > 0.15 ? 'bad' : rel < -0.15 ? 'good' : ''}">${now.toFixed(1)} <small>${fmtSigned(rel * 100, 0)}%</small></span></div>${lineChart([{ pts, color: rel > 0.15 ? '#e2705f' : rel < -0.15 ? '#7fc98f' : '#d8b66a', label: GOODS[k].name }, { pts: pts.length ? [[pts[0][0], GOODS[k].base], [pts[pts.length - 1][0], GOODS[k].base]] : [], color: '#ffffff55', label: 'Base', dash: true, width: 1 }], { h: 120, mini: true, fmt: v => v.toFixed(0) }).replace(/<div class="chart-legend">.*<\/div>$/, '')}</div>`;
      }
      h += '</div><p class="small muted">Prices rise when goods are scarce and fall when they are plentiful: between a quarter and four times the base price.</p></div>';
    }
    return h;
  },

  nationHeader(c) {
    const g = App.game;
    const party = GOVS[c.gov].party === 'multi' ? `<div class="small muted">Governing party: ${esc(rulingPartyObj(c).name)}</div>` : '';
    const coa = typeof coatOfArmsSVG === 'function' ? `<div class="nh-coa">${coatOfArmsSVG(c, 38)}</div>` : '';
    return `<div class="nation-head"><div class="nh-portrait">${portraitSVG(c.leader, { size: 52, gov: c.gov })}<span class="nh-flag">${flagSVG(c, 24, 16)}</span></div><div class="nh-body"><div class="formal">${esc(formalName(c))}</div>${constitutionLabel(c) !== GOVS[c.gov].name ? `<div class="small" style="color:var(--gold)">${esc(constitutionLabel(c))}</div>` : ''}
      <div style="margin:4px 0">${govBadge(c.gov)} <span class="small muted">since ${gameDate(g, Math.max(0, g.month - c.monthsInRegime))}</span></div>
      <div class="small">${esc(leaderLine(c))}, ${c.leader.age}</div><div>${this.traitChips(c.leader)}</div>${party}</div>${coa}</div>`;
  },

  viewOverview(c, g) {
    const gv = GOVS[c.gov];
    let h = '';
    const risk = crisisRisk(c);
    if (risk > 0) h += `<div class="alert bad"><b>Crisis!</b> ${pct(risk, 1)} chance each month of a coup or revolution. Raise stability above ${CRISIS_LEVEL} and calm the unrest.</div>`;
    const wars = warsOf(g, c.id);
    if (wars.length) h += `<div class="alert warn">⚔ At war: ${wars.map(w => esc(w.name)).join(', ')}. <a href="#" data-act="tab" data-tab="military" class="warn">Military →</a></div>`;
    if (c.emergency) h += '<div class="alert warn">A state of emergency is in force. Elections are suspended.</div>';
    if (!(typeof MapSide !== 'undefined' && MapSide.enabled()) && this.selProv != null && g.world.provinces[this.selProv] && g.world.provinces[this.selProv].owner === c.id) h += this.provinceCard(g.world.provinces[this.selProv], true);
    h += `<div class="card">${this.nationHeader(c)}</div>`;
    h += `<div class="card">
      ${bar('Stability', c.stability, { why: 'stability' })}
      ${bar('Support', c.support != null ? c.support : c.approval, { why: 'support', color: '#c9a45a' })}
      ${bar('Approval', c.approval, { why: 'approval' })}
      ${bar('Unrest', c.unrest, { invert: true, why: 'unrest' })}
      ${bar('Freedom', c.freedom, { color: '#5b8cff', tip: 'Civil liberties. Intelligentsia value it highly.' })}
      ${bar('Corruption', c.corruption, { invert: true, tip: 'Drains revenue and growth.' })}
      ${bar('Legitimacy', c.legitimacy, { why: 'legitimacy' })}
    </div>`;
    // National goals (journal.js): the open ones at a glance, and the way to the Journal window.
    if (typeof journalView === 'function') {
      const JV = journalView(g, c);
      h += `<div class="card"><h3>National goals</h3>${JV.active.length ? JV.active.map(r => `<div class="kv"><span>${r.icon} ${esc(r.title)}${r.pledged ? '' : ' <span class="muted">(quiet)</span>'}</span><span class="${r.onTrack}">${Math.round(r.progress * 100)}% · ${r.left}m</span></div>`).join('') : '<p class="small muted">No goals are open. They come when the state of the nation calls for one.</p>'}<button data-act="journal" style="width:100%;margin-top:6px">Open the journal</button></div>`;
    }
    const debt = -c.treasury / (c.gdpNom || c.gdp);
    h += `<div class="card grid2">
      <div class="kv"><span>Population</span><span>${fmtPop(c.pop)}</span></div>
      <div class="kv"><span>Provinces</span><span>${c.provinceCount}</span></div>
      ${((g.world.countrySeeds[c.id] || {}).absorbs || []).length ? `<div class="kv" title="Smaller real countries folded into this nation to fit the number of nations"><span>Includes</span><span class="small">${esc(g.world.countrySeeds[c.id].absorbs.join(', '))}</span></div>` : ''}
      <div class="kv"><span>GDP (real)</span><span>${fmtMoney(c.gdp)}</span></div>
      <div class="kv"><span>GDP (in currency)</span><span>${fmtMoney(c.gdpNom || c.gdp)}</span></div>
      <div class="kv"><span>Per capita</span><span>$${(c.gdpPerCap * 1000).toFixed(0)}</span></div>
      <div class="kv" data-tip="growth"><span>Growth</span><span class="${c.growthAvg < 0 ? 'bad' : 'good'}">${fmtSigned(typeof yearlyOf === 'function' ? yearlyOf(c.growthAvg * 100) : c.growthAvg * 1200)}%/yr</span></div>
      <div class="kv" data-tip="treasury"><span>Treasury</span><span class="${c.treasury < 0 ? 'bad' : ''}">${fmtMoney(c.treasury)}${debt > 0 ? ` (${pct(debt)} debt)` : ''}</span></div>
      <div class="kv" title="${esc(manpowerTip(g, c))}"><span>Army</span><span>${this.slideSpan('army', c.army, fmtPop, false)}</span></div>
      <div class="kv"><span>Strength</span><span>${this.slideSpan('strength', strength(c), v => v.toFixed(0), false)}</span></div>
      <div class="kv" data-tip="mandate"><span>Mandate</span><span>${mandateWord(mandateOf(g, c))}</span></div>
      ${c.overlord != null ? `<div class="kv"><span>Overlord</span><span class="warn">${esc(g.countries[c.overlord].name)} (${SUBJECT_TYPES[c.subjectType].name})</span></div>` : subjectsOf(g, c.id).length ? `<div class="kv"><span>Subjects</span><span>${subjectsOf(g, c.id).length}</span></div>` : ''}
      <div class="kv" data-tip="infamy"><span>Infamy</span><span class="${(c.infamy || 0) >= INFAMY.coalitionAt ? 'bad' : (c.infamy || 0) > 15 ? 'warn' : ''}">${Math.round(c.infamy || 0)}</span></div>
      <div class="kv" title="Conquered land that has not yet been integrated (20 years): is held less firmly (less tax is collected there), supplies fewer soldiers, and breeds unrest."><span>Non-core</span><span class="${(c.nonCoreShare || 0) > 0.2 ? 'warn' : ''}">${c.nonCoreCount || 0} (${pct(c.nonCoreShare || 0)})</span></div>
      ${typeof controlOf === 'function' ? (() => { const o = controlOf(g, c); return `<div class="kv" title="How firmly the state holds its provinces, on average by population (the Control map mode shows each). Weakest: ${o.worst ? esc(o.worst.name) + ' ' + Math.round(provControl(o.worst)) + '%' : 'none'}."><span>Control</span><span class="${o.control < 70 ? 'warn' : ''}">${Math.round(o.control)}%</span></div>`; })() : ''}
      <div class="kv" data-tip="needs"><span>Living standard</span><span style="color:${statColor(c.econ.avgSol * 1.4)}">${c.econ.avgSol.toFixed(0)}${this.trendArrow(c, 'sol', c.econ.avgSol, { goodUp: true })}</span></div>
      <div class="kv"><span>Unemployment</span><span class="${c.econ.unemployment > 0.08 ? 'bad' : ''}">${pct(c.econ.unemployment, 1)}${this.trendArrow(c, 'unemp', (c.econ.unemployment || 0) * 100, { kind: 'pts', goodUp: false })}</span></div>
      <div class="kv"><span>In power</span><span>${Math.floor((g.playerMonths || 0) / 12)}y ${(g.playerMonths || 0) % 12}m</span></div>
    </div>`;
    h += `<div class="card sparks">
      <div><div class="lbl">Approval</div>${spark(c.hist.approval, '#5cc98a')}</div>
      <div><div class="lbl">Stability</div>${spark(c.hist.stability, '#e8b84a')}</div>
      <div><div class="lbl">GDP</div>${spark(c.hist.gdp, '#5b8cff')}</div>
    </div>`;
    h += `<div class="card" data-map-mode="ideology"><h3>Public opinion</h3><p class="small">The public is <b>${ideologyText(c.ideo)}</b>. Distance from the regime feeds unrest.</p>${compassSVG(c)}<p class="small muted compass-leg"><span><i class="leg-pub"></i> public</span><span><i class="leg-reg" style="background:${gv.color}"></i> regime</span>${gv.party === 'multi' ? '<span><i class="leg-pty"></i> parties</span>' : ''}</p></div>`;
    if (c.mods.length) {
      h += `<div class="card"><h3>Active effects</h3><div class="mods">${c.mods.filter(m => FX_LABELS[m.key] || m.key === 'growth').map(m => `${esc(m.label)}: ${m.key === 'growth' ? fmtSigned(typeof yearlyOf === 'function' ? yearlyOf(m.v * 100) : m.v * 1200) + '% growth' : fmtSigned(m.v, 0) + ' ' + FX_LABELS[m.key]} (${m.months} mo)`).join('<br>') || 'Propaganda campaign running'}</div></div>`;
    }
    return h;
  },

  traitChips(ch) {
    return (ch.traits || []).map(t => `<span class="trait" title="${esc(TRAITS[t].desc)}">${TRAITS[t].name}</span>`).join('');
  },

  // What a character wants, how it's going, what they think of the leader and why, and their friends and rivals (agency.js).
  agencyHtml(c, g, ch, opts) {
    if (typeof goalText !== 'function' || !ch || !ch.goal) return '';
    opts = opts || {};
    const G = goalText(g, c, ch);
    let h = `<div class="small" title="${esc(G.desc)}">Wants: <b>${G.icon} ${esc(G.name)}</b> · <span class="${G.cls}">${G.mood}</span> <span class="muted">(${esc(G.why.toLowerCase())})</span></div>`;
    if (ch !== c.leader && !opts.noOpinion) {
      const parts = opinionParts(g, c, ch, c.leader).filter(p => Math.abs(p[1]) >= 0.5);
      const v = Math.round(opinionOf(g, c, ch, c.leader));
      const tip = parts.length ? parts.map(p => `${p[0]}: ${fmtSigned(p[1], 0)}`).join('\n') : 'No strong feelings either way';
      h += `<div class="small" title="${esc(tip)}">Opinion of ${esc(c.leader.name)}: <b class="${v > 5 ? 'good' : v < -5 ? 'bad' : ''}">${fmtSigned(v, 0)}</b>${ch.scheming && g.month - ch.scheming < 6 ? ' · <span class="bad">scheming with the officers</span>' : ''}</div>`;
    }
    if (!opts.noBonds) {
      const B = bondsOf(g, c, ch);
      const bits = [];
      if (B.friend) bits.push(`friend of ${esc(B.friend.name)}`);
      if (B.rival) bits.push(`<span class="bad">rival of ${esc(B.rival.name)}</span>`);
      if (bits.length) h += `<div class="small muted">${bits.join(' · ')}</div>`;
    }
    return h;
  },

  skillBars(ch, highlight) {
    return SKILL_KEYS.map(k => `<div class="skill${k === highlight ? ' hl' : ''}"><span>${SKILLS[k]}</span><div class="pips">${'<i class="on"></i>'.repeat(ch.skills[k])}${'<i></i>'.repeat(10 - ch.skills[k])}</div><b>${ch.skills[k]}</b></div>`).join('');
  },

  factionTag(ch) {
    return ch.faction && FACTIONS[ch.faction] ? `<span class="ftag" title="${esc(FACTIONS[ch.faction].desc)}">${FACTIONS[ch.faction].icon} ${FACTIONS[ch.faction].name}</span>` : '';
  },

  viewLeader(c, g) {
    const L = c.leader;
    const T = traitFx(L);
    const fx = [];
    const d = k => L.skills[k] - 5;
    const fxSpan = (txt, good) => `<span class="${good ? 'good' : 'bad'}">${txt}</span>`;
    if (d('cha')) fx.push(fxSpan(`${fmtSigned(d('cha') * 0.8)} approval`, d('cha') > 0) + ' <span class="muted">(charisma)</span>');
    if (d('admin')) fx.push(fxSpan(`${fmtSigned(-d('admin') * 1.5)} corruption`, d('admin') > 0) + ' <span class="muted">(administration)</span>');
    if (d('diplo')) fx.push(fxSpan(`${fmtSigned(d('diplo') * 1.2)} relations`, d('diplo') > 0) + ' <span class="muted">(diplomacy)</span>');
    if (d('mil')) fx.push(fxSpan(`${fmtSigned(d('mil'))}% army strength`, d('mil') > 0) + ' <span class="muted">(military)</span>');
    for (const k of ['approval', 'stability', 'corruption']) if (T[k]) fx.push(fxSpan(`${fmtSigned(T[k])} ${k}`, k === 'corruption' ? T[k] < 0 : T[k] > 0) + ' <span class="muted">(traits)</span>');
    const charBtnCls = id => (['arrest', 'smear', 'retire'].includes(id) ? 'small btn-danger-subtle' : 'small');
    let h = `<div class="card leader-card"><div class="lc-portrait">${portraitSVG(L, { size: 108, gov: c.gov })}</div><div>
      <div class="small muted">${esc(leaderTitle(c))} of the ${esc(formalName(c))}</div>
      <div class="formal">${esc(L.name)}</div>
      <div class="small">Age ${L.age} · in office since ${gameDate(g, Math.min(L.since, g.month))} ${this.factionTag(L)}</div>
      <div style="margin:6px 0">${this.traitChips(L)}</div>
      ${this.agencyHtml(c, g, L, { noBonds: true })}
      ${bar('Health', L.health)}</div></div>
      <div class="card"><h3>Skills</h3>${this.skillBars(L)}
      <p class="small" style="margin-top:8px">${fx.join(' · ') || '<span class="muted">An unremarkable administrator.</span>'}</p>
      <p class="small">Personal politics: <b>${ideologyText(L.ideo)}</b>.</p></div>`;
    const crowned = c.regency && c.monarch ? c.monarch : c.leader;
    if (c.regency && c.monarch) h += this.personRow(c, c.monarch, `<div class="small muted">A child of ${c.monarch.age} on the throne: ${esc(c.leader.name)} governs as regent until ${c.monarch.female ? 'she' : 'he'} comes of age at ${typeof HOUSE !== 'undefined' ? HOUSE.MAJORITY : 16}. Decrees in a child's name carry less weight.</div>`);
    if (c.heir) h += this.personRow(c, c.heir, `<div class="small muted">First in line of the ruling house. If the ${crowned.female ? 'Queen' : 'King'} dies, ${c.heir.female ? 'she' : 'he'} takes the crown.</div>`);
    else if (c.gov === 'absMonarchy' && App.game && App.game.kin) h += `<div class="card"><p class="small bad">No heir of the blood: if the ${crowned.female ? 'Queen' : 'King'} dies now, the strongest at court will fight over the throne.</p></div>`;
    if (c.monarch && !c.regency) h += this.personRow(c, c.monarch, `<div class="small muted">The crowned head of state reigns above politics and lends the government legitimacy.</div>`);

    h += `<div class="card"><h3>Cabinet</h3><p class="small muted">Each minister's key skill drives their department. Loyal ministers bring their faction's goodwill (+4); disloyal ones (below 25) work at half effort. Hover their opinion to see why.</p>`;
    for (const post of POST_KEYS) {
      const P = CABINET_POSTS[post], ch = c.cabinet[post];
      const eff = P.text(effectiveSkill(ch, post) - 5);
      if (!ch) {
        h += `<div class="person vacant"><div class="pp empty">?</div><div class="pinfo"><div class="ptitle">${P.name}</div><div class="bad small">Vacant: ${eff}</div><div class="small muted">${P.desc}</div></div>
          <div class="pact"><button class="primary small" data-act="appoint" data-post="${post}">Appoint…</button></div></div>`;
        continue;
      }
      h += `<div class="person rich"><div class="person-top"><div class="pp">${portraitSVG(ch, { size: 50, gov: c.gov })}</div><div class="phead">
        <div class="ptitle">${P.name}</div><div><b>${esc(ch.name)}</b>, ${ch.age} ${this.factionTag(ch)}</div>
        <div class="small">${SKILLS[P.skill]} <b>${ch.skills[P.skill]}</b> · <span class="${effectiveSkill(ch, post) >= 5 ? 'good' : 'bad'}">${eff}</span></div></div></div>
        <div class="pbody"><div>${this.traitChips(ch)}</div>${this.agencyHtml(c, g, ch)}${bar('Loyalty', ch.loyalty, { tip: 'Below 25, ministers sabotage their department and may plot or leak. A minister whose goal goes unmet for two years, and who thinks little of you, resigns.' })}
        <div class="pact-row"><button class="small" data-act="appoint" data-post="${post}">Replace…</button>
        ${charActionList(g, c, ch, ['honor']).map(({ a, reason }) => this.compactActionBtn(c, 'char', a, reason, `data-id="${ch.id}"`, { cls: charBtnCls(a.id) })).join('')}
        <button class="small btn-danger-subtle" data-act="dismiss" data-post="${post}">Dismiss</button></div></div></div>`;
    }
    h += '</div>';

    h += `<div class="card"><h3>High command</h3><p class="small muted">The best general's skill sets the army's leadership. A disloyal, ambitious general is a coup waiting to happen.</p>`;
    for (const ch of c.generals) {
      const danger = ch.loyalty < 25 ? `<div class="small bad">⚠ Disloyal${ch.ambition > 45 ? ' and ambitious: may attempt a coup' : ''}</div>` : '';
      h += `<div class="person rich"><div class="person-top"><div class="pp">${portraitSVG(ch, { size: 50, gov: c.gov })}</div><div class="phead">
        <div class="ptitle">General</div><div><b>${esc(ch.name)}</b>, ${ch.age}</div>
        <div class="small">Military <b>${ch.skills.mil}</b> · ambition ${Math.round(ch.ambition)}${ch.won || ch.lost ? ` · won ${ch.won || 0}, lost ${ch.lost || 0}` : ''}</div></div></div>
        <div class="pbody"><div>${this.traitChips(ch)}</div>${this.agencyHtml(c, g, ch)}${bar('Loyalty', ch.loyalty)}${(ch.renown || 0) >= 1 ? bar('Renown', ch.renown, { color: 'var(--gold)', tip: 'Won in battle. Famous generals learn to command, but grow ambitious; after a war they may enter politics.' }) : ''}${danger}
        <div class="pact-row">${charActionList(g, c, ch, ['honor', 'retire', 'arrest']).map(({ a, reason }) => this.compactActionBtn(c, 'char', a, reason, `data-id="${ch.id}"`, { cls: charBtnCls(a.id) })).join('')}</div></div></div>`;
    }
    h += '</div>';

    h += this.figuresHtml(c, g);

    const opp = c.parties.filter(p => p.leader).map(p => p.leader).concat(c.dissidents || []);
    h += `<div class="card"><h3>${GOVS[c.gov].party === 'multi' ? 'Opposition' : 'Dissidents'}</h3>`;
    if (!opp.length) h += '<p class="small muted">No organized opposition.</p>';
    for (const ch of opp) {
      const acts = ch.role === 'dissident' ? ['coopt', 'arrest'] : ['coopt', 'smear'];
      const party = c.parties.find(p => p.id === ch.party);
      h += `<div class="person rich"><div class="person-top"><div class="pp">${portraitSVG(ch, { size: 50, gov: c.gov })}</div><div class="phead">
        <div class="ptitle">${esc(roleTitle(c, ch))}</div><div>${party ? `<span class="swatch" style="background:${party.color};width:10px;height:10px"></span> ` : ''}<b>${esc(ch.name)}</b>, ${ch.age}</div>
        <div class="small">Charisma <b>${ch.skills.cha}</b> · ${ideologyText(ch.ideo)}</div></div></div>
        <div class="pbody"><div>${this.traitChips(ch)}</div>${this.agencyHtml(c, g, ch, { noBonds: true })}
        ${ch.role === 'dissident' ? bar('Following', ch.popularity, { invert: true, tip: 'A popular dissident fuels unrest and may lead a revolution.' }) : ''}
        <div class="pact-row">${charActionList(g, c, ch, acts).map(({ a, reason }) => this.compactActionBtn(c, 'char', a, reason, `data-id="${ch.id}"`, { cls: charBtnCls(a.id) })).join('')}</div></div></div>`;
    }
    return h + '</div>' + this.prisonsHtml(c, g);
  },

  // Political prisoners (crackdown.js): the named ones, and the many held for each movement.
  prisonsHtml(c, g) {
    const named = c.prisoners || [], held = typeof jailTotal === 'function' ? jailTotal(c) : 0;
    if (!named.length && held < 1) return '';
    const per = Object.keys(c.jail || {}).filter(k => c.jail[k].n >= 1).map(k => `${fmtPop(c.jail[k].n)} of the ${esc(MOVEMENTS[k] ? MOVEMENTS[k].name : k)}`);
    let h = `<div class="card" data-card="prisons"><h3>Political prisoners</h3><p class="small muted">${held >= 1 ? `${fmtPop(held)} people are held for their politics (${per.join(', ')}). They are fed at the state's cost; while they are held their cells stay broken and their movement stays angry. Sentences run about two years; some die inside. ` : ''}A new order that is freer, or that is the prisoners' own, opens the prisons.</p>`;
    for (const ch of named) {
      const J = ch.jail || {}, yrs = Math.floor((g.month - (J.since || g.month)) / RHYTHM.YEAR), mos = (g.month - (J.since || g.month)) % RHYTHM.YEAR;
      const what = J.k === 'officers' ? 'Officer' : MOVEMENTS[J.k] ? `Of the ${MOVEMENTS[J.k].name}` : 'Dissident';
      h += `<div class="person rich"><div class="person-top"><div class="pp">${portraitSVG(ch, { size: 50, gov: c.gov })}</div><div class="phead">
        <div class="ptitle">Prisoner · ${esc(what)}</div><div><b>${esc(ch.name)}</b>, ${ch.age}</div>
        <div class="small muted">Held ${yrs ? `${yrs} year${yrs === 1 ? '' : 's'} ` : ''}${mos} month${mos === 1 ? '' : 's'}${J.p != null && g.world.provinces[J.p] ? `, taken in ${esc(g.world.provinces[J.p].name)}` : ''}</div></div></div>
        <div class="pact-row">${charActionList(g, c, ch, ['release']).map(({ a, reason }) => this.compactActionBtn(c, 'char', a, reason, `data-id="${ch.id}"`, { cls: 'small' })).join('')}</div></div>`;
    }
    return h + '</div>';
  },

  personRow(c, ch, extra) {
    return `<div class="card person"><div class="pp">${portraitSVG(ch, { size: 54, gov: c.gov })}</div><div class="pinfo">
      <div class="ptitle">${esc(roleTitle(c, ch))}</div><div><b>${esc(ch.name)}</b>, ${ch.age}</div><div>${this.traitChips(ch)}</div>${extra || ''}</div></div>`;
  },

  costText(c, a, target) {
    const parts = [];
    const money = typeof actionMoneyCost === 'function' ? actionMoneyCost(c, a, target) : (a.money ? a.money * (c.gdpNom || c.gdp) : 0);
    if (money) parts.push(fmtMoney(money));
    return parts.join(' · ') || 'Free';
  },

  actionBtn(c, act, a, reason, extra, opts) {
    const idAttr = (opts && opts.idAttr) || `data-id="${a.id}"`;
    const cost = this.costText(c, a, opts && opts.target);
    const hideWhy = opts && opts.hideWhy;
    // A description can read the game as it stands (actions.js, actionText), e.g. the polls before a snap election.
    const desc = typeof actionText === 'function' ? actionText(a.desc, App.game, c, opts && opts.target) : (a.desc || '');
    return `<button class="action" data-act="${act}" ${idAttr} ${extra || ''} ${reason ? 'disabled' : ''} title="${esc(desc)}">
      <span class="name">${esc(a.name)}</span><span class="cost">${cost}</span>
      <span class="small muted">${esc(desc)}</span>${reason && !hideWhy ? `<span class="why">${esc(reason)}</span>` : ''}</button>`;
  },

  compactActionBtn(c, act, a, reason, extra, opts) {
    const o = opts || {};
    const cost = this.costText(c, a, o.target);
    const idAttr = o.idAttr || `data-a="${a.id}"`;
    const desc = typeof actionText === 'function' ? actionText(a.desc, App.game, c, o.target) : (a.desc || '');
    const tip = [desc, cost !== 'Free' && !o.showCost ? cost : '', reason].filter(Boolean).join(' — ');
    const label = `${a.name}${cost !== 'Free' && o.showCost !== false ? ` (${cost})` : ''}`;
    return `<button${o.cls ? ` class="${o.cls}"` : ''} data-act="${act}" ${idAttr} ${extra || ''} ${reason ? 'disabled' : ''} title="${esc(tip)}">${esc(label)}</button>`;
  },

  viewPolitics(c, g) {
    const gv = GOVS[c.gov];
    let h = `<button class="gold" data-act="govscreen" style="width:100%;margin:0 0 8px" title="Every law, who decides and what the people want, on one screen">Open the politics screen</button><button data-act="journal" style="width:100%;margin:0 0 8px" title="The nation's goals: what is pledged, how far along, what is at stake">Open the journal of national goals</button><div class="card"><h3>${govBadge(c.gov)} ${gv.name}</h3><p class="small">${gv.desc}</p>
      <div class="grid2 small"><div class="good">${gv.pros.map(x => '+ ' + x).join('<br>')}</div><div class="bad">${gv.cons.map(x => '− ' + x).join('<br>')}</div></div>`;
    if (gv.elections === 'free') {
      if (c.emergency) h += '<p class="warn small">Elections suspended under the state of emergency.</p>';
      else h += `<p class="small">Next election: <b>${gameDate(g, c.nextElection)}</b> (${Math.max(0, c.nextElection - g.month)} months)${c.flags.fraud ? ' · <span class="warn">ballot rigging arranged</span>' : ''}</p>`;
    } else if (gv.elections === 'sham') {
      h += `<p class="small">Single-list "elections" every ${gv.term / 12} years. Next: ${gameDate(g, c.nextElection)}</p>`;
    } else h += '<p class="small muted">No elections. Power rests on the loyalty of the regime\'s backers.</p>';
    h += c.regimeBid ? `<button class="gold" data-act="regime" style="width:100%;margin-top:6px">${esc(regimeBidLine(g, c))}…</button></div>` : `<button class="gold" data-act="regime" style="width:100%;margin-top:6px">Change form of government…</button></div>`;
    h += this.regimeMechanicsHtml(c, g);

    h += this.lawsPointerHtml(c, g);
    h += this.pressHtml(c, g);
    const clout = interestClout(c);
    const pat = typeof activeRebelPatron === 'function' ? activeRebelPatron(g, c) : null;
    h += `<div class="card"><h3>Interest groups</h3><p class="small muted">★ marks the regime's power base: their loyalty matters most for stability. Clout comes from the classes behind each group. To win a group over, hear its price: its bill, or a change of policy.</p>`;
    if (pat && g.countries[pat.by]) h += `<div class="alert bad small"><b>Foreign arms inside our borders:</b> ${esc(g.countries[pat.by].name)} is funding insurgents here, strengthening any uprising for the next ${Math.max(1, CIVIL.PATRON_MONTHS - (g.month - pat.month))} months.</div>`;
    for (const f of FACTION_KEYS) {
      const F = FACTIONS[f];
      const star = gv.base[f] ? '★ ' : '';
      const dem = interestDemand(c, f);
      const ld = c.igLeaders && c.igLeaders[f];
      const supM = c.igSuppressed && c.igSuppressed[f] > 0 ? Math.ceil(c.igSuppressed[f]) : 0;
      const supBadge = supM ? ` <span class="badge" style="background:#7a332b" title="Crushed uprising: clout is reduced while organization recovers">suppressed · ${supM} mo</span>` : '';
      const igTitle = `${ld ? `${F.icon} ` : ''}${star}${F.name}`;
      const igActs = `<button class="small" data-act="price" data-f="${f}" title="What the ${F.name} want in return for their loyalty: their bill, or a change of policy">Hear their price</button>` +
        (ld ? igActionList(g, c, f).map(({ a, reason }) => this.compactActionBtn(c, 'ig', a, reason, `data-f="${f}"`, { cls: a.id === 'discredit' ? 'small btn-danger-subtle' : 'small' })).join('') : '');
      h += `<div class="person rich"><div class="person-top"><div title="${ld ? esc(ld.name) : esc(F.name)}">${ld ? portraitSVG(ld, { size: 46, gov: c.gov }) : `<span class="ig-emblem">${F.icon}</span>`}</div>
        <div class="phead">${bar(`<span class="ig-lbl">${igTitle}</span> <span class="ftag">clout ${pct(clout[f])}</span>${supBadge}`, c.factions[f], { why: 'faction:' + f })}
        ${ld ? `<div class="small">${esc(ld.name)}, ${ld.age} · <span class="${ld.stance === 'radical' ? 'bad' : 'good'}">${ld.stance}</span>${ld.traits.map(t => ` <span class="trait" title="${esc(TRAITS[t].desc || '')}">${TRAITS[t].name}</span>`).join('')}</div>` : ''}</div></div>
        <div class="pbody">${(() => { const k = MOVEMENT_KEYS.find(x => MOVEMENT_IG[x] === f); const m = k && c.movements && c.movements[k]; return m && m.support > 2 ? `<div class="small">Radical wing: <b>${MOVEMENTS[k].name}</b>, ${m.support.toFixed(0)}% of the people, radicalism <span class="${m.radicalism > 60 ? 'bad' : m.radicalism > 40 ? 'warn' : 'muted'}">${Math.round(m.radicalism)}</span></div>` : ''; })()}
        ${(() => { const P = c._pain && c._pain.parts[f]; return P && P.some(x => Math.abs(x.v) >= 0.5) ? `<div class="small" title="How the economy moves this group's loyalty target, beyond its people's living standards">Economy: ${P.filter(x => Math.abs(x.v) >= 0.5).map(x => `<span class="${x.v < 0 ? 'bad' : 'good'}">${esc(x.label)} ${x.v > 0 ? '+' : ''}${x.v.toFixed(1)}</span>`).join(' · ')}</div>` : ''; })()}
        ${dem ? `<div class="small muted">Wants: <a href="#" data-act="lawpick" data-cat="${dem.cat}" data-opt="${dem.opt}">${esc(LAW_CATS[dem.cat].opts[dem.opt].name)}</a></div>` : ''}
        <div class="pact-row">${igActs}</div></div></div>`;
    }
    h += '</div>';

    if (gv.party === 'multi') {
      const polls = computePolls(c);
      h += `<div class="card"><h3>Parties & polls</h3>`;
      c.parties.forEach((p, i) => {
        h += `<div class="party-row"><span class="dot" style="background:${p.color}"></span><span>${esc(p.name)}${p.id === c.rulingParty ? ' <span class="badge badge-gov">governing</span>' : ''}</span><span style="text-align:right">${pct(polls[i], 1)}${this.trendArrow(c, 'poll:' + p.id, (polls[i] || 0) * 100, { kind: 'pts', goodUp: p.id === c.rulingParty ? true : null, min: 0.3 })}</span></div>`;
      });
      if (c.lastElection && !c.lastElection.sham) {
        h += `<h4>Last election · ${gameDate(g, c.lastElection.month)}</h4>${this.seatBar(c.lastElection, c)}`;
      }
      h += '</div>';
    } else {
      h += `<div class="card"><h3>Ruling body</h3><p class="small">${esc(c.parties[0].name)} holds all power. No opposition is permitted.</p></div>`;
    }
    h += `<div class="card"><h3>Political compass</h3>${compassSVG(c)}<p class="small muted compass-leg"><span><i class="leg-pub"></i> public</span><span><i class="leg-reg" style="background:${gv.color}"></i> regime</span>${gv.party === 'multi' ? '<span><i class="leg-pty"></i> parties</span>' : ''}</p></div>`;
    h += this.coalitionHtml(c, g);
    h += this.woundHtml(c, g);
    h += this.movementsHtml(c);
    h += this.regionsHtml(c, g);
    h += `<div class="card"><h3>Domestic actions</h3><p class="small muted">Each action costs what it costs and can be repeated only after a wait, shown on its button; our mandate shortens or stretches the waits. A crackdown, a purge and a state of emergency are carried out by paid men over months.</p>`;
    if (typeof crackdownLine === 'function') {
      const ops = [];
      if (c.crackdown) ops.push(`<div class="small bad" style="margin:4px 0"><b>${esc(crackdownLine(g, c))}.</b> ${fmtPop(c.crackdown.police)} police at work, ${fmtMoney(c.crackdown.spent)} paid so far${c.crackdown.dead >= 1 ? `; ${fmtPop(c.crackdown.dead)} killed in clashes` : ''}. <button class="micro danger" data-act="haltcrackdown">Call it off</button></div>`);
      if (c.purge) ops.push(`<div class="small bad" style="margin:4px 0"><b>${esc(purgeLine(g, c))}.</b> <button class="micro danger" data-act="haltpurge">Call it off</button></div>`);
      if (c.counterBid) ops.push(`<div class="small bad" style="margin:4px 0"><b>${esc(counterBidLine(g, c))}.</b></div>`);
      if (c.emergency && c.emergencyOp) ops.push(`<div class="small warn" style="margin:4px 0"><b>${esc(emergencyLine(g, c))}.</b> ${fmtMoney(c.emergencyOp.spent)} paid so far.</div>`);
      h += ops.join('');
    }
    h += '<div class="actions">';
    for (const { a, reason } of domesticActionList(g, c)) h += this.actionBtn(c, 'dom', a, reason);
    h += '</div></div>';
    h += this.piesCard(c, g, 'Who holds power', [['clout', 'clout'], ['seats', 'seats', { half: true }]]);
    return h;
  },

  regimeMechanicsHtml(c, g) {
    if (typeof regimeStatusSummary !== 'function') return '';
    const S = regimeStatusSummary(g, c);
    const acts = typeof regimeActionList === 'function' ? regimeActionList(g, c) : [];
    let h = `<div class="card"><h3>${icon('politics', 16)} ${esc(S.title)}</h3><p class="small muted" style="margin-top:0">${esc(S.desc)}</p>`;
    if (S.metrics && S.metrics.length) {
      h += `<div class="grid2 small">${S.metrics.map(m => `<div class="kv"><span>${esc(m.label)}</span><span class="${m.cls || ''}"><b>${esc(m.val)}</b></span></div>`).join('')}</div>`;
    }
    if (S.bar) h += bar(S.bar.label, S.bar.pct, { color: S.bar.color });
    if (acts.length) {
      h += `<div class="actions${acts.length === 1 ? ' actions-single' : ''}" style="margin-top:8px">${acts.map(({ a, reason }) => this.actionBtn(c, 'regimeact', a, reason)).join('')}</div>`;
    }
    return h + '</div>';
  },

  seatBar(res, nation) {
    const seated = res.results.filter(r => r.seats > 0);
    const hemi = typeof parliamentHemicycleSVG === 'function' ? parliamentHemicycleSVG(nation || this.player(), res) : '';
    return (hemi || `<div class="seatbar">${seated.map(r => `<div style="width:${r.seats / 2}%;background:${r.color}" title="${esc(r.name)}: ${r.seats} seats"></div>`).join('')}</div>`) +
      `<table class="list"><tr><th>Party</th><th>Vote</th><th>Seats</th></tr>${res.results.slice().sort((a, b) => b.seats - a.seats || b.vote - a.vote).map(r =>
        `<tr${r.id === res.winner ? ' class="me"' : ''}><td><span class="swatch" style="background:${r.color};width:10px;height:10px"></span> ${esc(r.name)}</td><td>${pct(r.vote, 1)}</td><td>${r.seats}</td></tr>`).join('')}</table>`;
  },

  // Where crises could hit us (exposure.js), from the real numbers; the prudent remedy on hover.
  exposureHtml(c, g) {
    const X = crisisExposure(g, c);
    if (!X.length) return '';
    const word = ['Low', 'Moderate', 'High'], cls = ['good', 'warn', 'bad'];
    const high = X.filter(x => x.level === 2).length, mid = X.filter(x => x.level === 1).length;
    return `<div class="card"><h3>${icon('alert', 16)} Exposure to crises</h3>
      <p class="small muted">${high ? `${high} high risk${high > 1 ? 's' : ''}` : mid ? 'No high risks' : 'Well protected'}${mid ? `, ${mid} moderate` : ''}. Hover a line for what a prudent government does about it. Prudence costs something: smaller booms, less to invest, less to spend in a slump.</p>
      ${X.map(x => `<div class="kv" title="${esc(x.fix)}"><span>${esc(x.name)}</span><span class="${cls[x.level]}">${word[x.level]}</span></div><div class="small muted" style="margin:-2px 0 6px">${esc(x.why)}</div>`).join('')}</div>`;
  },

  viewEconomy(c, g) {
    const E = c.econ;
    let h = `<button class="gold" data-act="econscreen" style="width:100%;margin:0 0 8px" title="Industries, goods, classes and the budget on one screen">Open the economy screen</button>` + this.exposureHtml(c, g) + this.moneyHtml(c, g) + this.creditHtml(c, g) + this.debtHtml(c, g) + this.paymentsHtml(c, g) + `<div class="card grid2">
      <div class="kv"><span>GDP</span><span>${fmtMoney(c.gdp)}</span></div>
      <div class="kv"><span>Per capita</span><span>$${(c.gdpPerCap * 1000).toFixed(0)}</span></div>
      <div class="kv" data-tip="growth"><span>Growth</span><span class="${c.growthAvg < 0 ? 'bad' : 'good'}">${fmtSigned(typeof yearlyOf === 'function' ? yearlyOf(c.growthAvg * 100) : c.growthAvg * 1200)}%/yr</span></div>
      <div class="kv" data-tip="growth"><span>Productivity</span><span>${E.tech.toFixed(2)}×</span></div>
      <div class="kv"><span>Unemployment</span><span class="${E.unemployment > 0.08 ? 'bad' : ''}">${pct(E.unemployment, 1)}${this.trendArrow(c, 'unemp', (E.unemployment || 0) * 100, { kind: 'pts', goodUp: false })}</span></div>
      <div class="kv" data-tip="treasury"><span>Treasury</span><span class="${c.treasury < 0 ? 'bad' : ''}">${fmtMoney(c.treasury)}</span></div>
    </div>`;
    h += `<div class="card" id="budget-preview">${this.budgetHtml(c)}</div>`;
    if (typeof economyPulseHtml === 'function') h += economyPulseHtml(c);
    h += this.ownershipHtml(c, g);
    h += this.industryHtml(c, g);
    h += this.stockpileHtml(c, g);
    h += `<div class="card"><h3>Policy</h3><p class="small muted">Spending is a share of GDP. Government spending flows into the economy: soldiers, officials and teachers are paid wages, and the state buys arms, fuel, steel, timber and tools on the market.</p>`;
    h += this.policySlidersHtml(c, g);
    h += `<div id="budget-bill">${this.budgetBillHtml(c, g)}</div><div id="policy-winners">${this.policyWinnersHtml(c, g)}</div>${this.policyChoiceHtml(c, g)}</div>`;
    h += `<div class="card"><h3>History</h3><div class="lbl small muted">GDP over the last 10 years</div>${spark(c.hist.gdp, '#5b8cff')}</div>`;
    h += this.piesCard(c, g, 'Where the money comes from and goes', [['revenue', 'revenue'], ['spending', 'spending'], ['cause', 'cause'], ['debt', 'debt'], ['output', 'output']]);
    return h;
  },

  // The tax and spending sliders (the Economy page and the economy screen).
  policySlidersHtml(c, g, keys) {
    let h = '';
    for (const k of keys || Object.keys(POLICY_LIMITS)) {
      const L = POLICY_LIMITS[k];
      h += `<div class="slider-row"><label><span>${L.label}</span><b id="pv-${k}">${this.policyValue(c, k)}</b></label>
        <input type="range" data-policy="${k}" min="${L.min}" max="${L.max}" step="${L.step}" value="${(c.budgetBill && c.budgetBill.to[k] != null) ? c.budgetBill.to[k] : (c.budgetDraft && c.budgetDraft[k] != null) ? c.budgetDraft[k] : c.policy[k]}" ${k === 'tariff' && effectiveTariff(g, c) !== c.policy.tariff ? 'disabled' : ''}><small>${k === 'military' && c.treaty && c.treaty.until > g.month && !c.treaty.broken ? `<b class="warn">${c.treaty.subject ? `Our overlord's limit: ${c.treaty.milCap}% of GDP while we are its subject` : `Treaty limit: ${c.treaty.milCap}% of GDP until ${gameDate(g, c.treaty.until)}`}. Going over it breaks the treaty.</b> ` : ''}${k === 'tariff' && effectiveTariff(g, c) !== c.policy.tariff ? `Set by the ${esc(economicBloc(g, c.id).name)}: ${pct(effectiveTariff(g, c))} on imports from outside the bloc.` : L.hint}${spendFloorNote(c, k)}</small></div>`;
    }
    return h;
  },

  ownershipHtml(c, g) {
    if (typeof ownershipSummary !== 'function') return '';
    const O = ownershipSummary(g, c), M = O.model;
    const isCoop = M.id === 'cooperative';
    const stPct = Math.round(O.stateShare * 100);
    const otherPct = Math.max(0, 100 - stPct);
    const otherLbl = isCoop ? 'Cooperatives' : 'Private';
    const otherCount = isCoop ? O.coop : O.priv;
    return `<div class="card"><h3>${icon('economy', 16)} Ownership · ${esc(M.name)}</h3>
      <p class="small muted" style="margin-top:0">${esc(M.summary)} <a href="#" data-act="lawpick" data-cat="economy" data-opt="">Change in Constitution</a></p>
      <div class="own-bar" title="State-owned ${stPct}% · ${otherLbl} ${otherPct}%">
        ${stPct > 0 ? `<i class="own-st" style="width:${stPct}%"></i>` : ''}
        ${otherPct > 0 ? `<i class="${isCoop ? 'own-coop' : 'own-priv'}" style="width:${otherPct}%"></i>` : ''}
      </div>
      <div class="grid2 small" style="margin-top:6px">
        <div class="kv"><span>State-owned</span><span><b>${O.state}</b> (${stPct}%)</span></div>
        <div class="kv"><span>${otherLbl}</span><span><b>${otherCount}</b> (${otherPct}%)</span></div>
        <div class="kv"><span>Subsidies</span><span>${O.activeSubs.length}/${MAX_SUBSIDIES}</span></div>
        <div class="kv"><span>Export bans</span><span>${O.banSlotsUsed}/${MAX_EXPORT_BANS}</span></div>
      </div>
      ${O.activeSubs.length ? `<div class="small muted" style="margin-top:4px">Subsidized: ${O.activeSubs.map(k => esc(BUILDINGS[k].name)).join(', ')}</div>` : ''}
      ${O.activeBans.length ? `<div class="small muted" style="margin-top:2px">Export bans: ${O.activeBans.map(k => esc(GOODS[k].name)).join(', ')}</div>` : ''}</div>`;
  },

  stockpileHtml(c, g) {
    if (typeof STOCKPILE_GOODS === 'undefined') return '';
    const E = c.econ, stock = E.stockpile || {}, buy = E.stockBuy || {};
    let rows = '';
    for (const gk of STOCKPILE_GOODS) {
      const held = stock[gk] || 0, dem = Math.max(1, E.D[gk] || 1), mos = held / dem;
      const buying = !!buy[gk];
      rows += `<tr><td>${goodIcon(gk, 14)} ${esc(GOODS[gk].name)}</td><td class="num">${held >= 1 ? `${held.toFixed(0)} <span class="muted">(${mos.toFixed(1)}m)</span>` : '<span class="muted">0</span>'}</td>
        <td class="num ${E.fulfill[gk] < 0.85 ? 'bad' : ''}">${pct(E.fulfill[gk])}</td>
        <td class="trade-act"><button class="micro ${buying ? 'active' : ''}" data-act="stockbuy" data-g="${gk}" title="Buy from the state investment fund up to 6 months of demand">${buying ? 'Buying ✓' : 'Stockpile'}</button>
        <button class="micro" data-act="stockrel" data-g="${gk}" ${held < 0.5 ? 'disabled' : ''} title="Release half of the reserve directly into domestic supply next month">Release</button></td></tr>`;
    }
    return `<div class="card" data-card="stockpiles" data-card-title="Strategic stockpiles"><h3>${icon('market', 16)} Strategic stockpiles</h3>
      <p class="small muted" style="margin-top:0">Accumulate strategic reserves from the state fund when goods are plentiful, and release them onto the home market during wars, blockades or bad harvests.</p>
      <table class="list small stock-tbl"><tr><th>Good</th><th class="num">Reserve</th><th class="num">Met</th><th class="trade-act"></th></tr>${rows}</table></div>`;
  },

  industryHtml(c, g) {
    const E = c.econ;
    const ind = nationalIndustry(g, c);
    const pros = buildingProspects(g, c);
    const M = econModelOf(c);
    const planned = !ownersAllowed(c);
    const subs = E.subsidies || {};
    let h = `<div class="card"><h3>${icon('economy', 16)} Industry & construction</h3>
      <p class="small muted" style="margin-top:0">${planned ? 'All enterprises belong to the state: their profits go straight to the treasury, and only the state builds.' : M.id === 'cooperative' ? 'Worker cooperatives reinvest 30% of surplus into the cooperative capital pool and pay 70% as labor dividends. The state can build too.' : 'Capitalists and landowners reinvest their savings in whatever pays best. The state can build too, from the state investment fund (or the treasury once the fund is empty).'}</p>
      <div class="grid2 small">
        <div class="kv"><span>State fund</span><span>${fmtMoney(E.statePool / 1e6)}</span></div>
        <div class="kv"><span>${M.id === 'cooperative' ? 'Co-op capital' : 'Private capital'}</span><span>${planned ? '—' : fmtMoney(E.investPool / 1e6)}</span></div>
      </div>
      <label class="small" style="display:flex;gap:6px;align-items:center;margin-top:6px"><input type="checkbox" data-act="autoinvest" ${E.autoInvest ? 'checked' : ''}> Let ministries spend the state fund automatically on whatever is scarcest</label>
      <table class="list ind-tbl" style="margin-top:8px"><tr><th>Building</th><th class="num" title="Total levels (st = state-owned)">Lvl</th><th class="num">Run</th><th class="num" title="Value added per level per month">VA</th><th class="num" title="Expected annual return on a new level">ROI</th><th class="trade-act">Build</th></tr>`;
    let kind = '';
    for (const t of BUILDING_KEYS) {
      const def = BUILDINGS[t], o = ind[t], p = pros.find(x => x.t === t);
      if (def.kind !== kind) { kind = def.kind; h += `<tr class="ind-cat"><td colspan="6" class="small muted">${kind}</td></tr>`; }
      const insMap = typeof industryInputs === 'function' ? industryInputs(E, t, o) : def.in;
      const ins = Object.keys(insMap).map(x => GOODS[x].name).join(', ');
      const tip = `${def.name}: makes ${GOODS[Object.keys(def.out)[0]].name} from ${ins}${def.res ? ' · needs ' + RES_INFO[def.res].toLowerCase() : ''}${o.levels ? ` · ${o.stateLevels}/${o.levels} state-owned` : ''}`;
      const canNat = M.canNationalize && o.levels > o.stateLevels;
      const canPriv = M.canPrivatize && o.stateLevels > 0;
      const subOn = !!subs[t];
      const ownBtns = [
        canNat ? `<button class="micro" data-act="nat" data-t="${t}" title="Nationalize 1 private level (buyout into private capital)">Nat</button>` : '',
        canPriv ? `<button class="micro" data-act="priv" data-t="${t}" title="Privatize 1 state-owned level (raises treasury cash)">Priv</button>` : '',
        M.canSubsidize && o.levels > 0 ? `<button class="micro ${subOn ? 'active' : ''}" data-act="sub" data-t="${t}" title="${subOn ? 'End sector subsidy' : 'Subsidize wage shortfalls to prevent layoffs'}">${subOn ? 'Sub ✓' : 'Sub'}</button>` : '',
      ].filter(Boolean).join('');
      const stTag = o.stateLevels > 0 ? ` <span class="st-pill" title="${o.stateLevels} of ${o.levels} levels state-owned">${o.stateLevels}st</span>` : '';
      h += `<tr class="${ownBtns ? 'ind-has-acts' : ''}" title="${esc(tip)}"><td>${esc(def.name)}</td><td class="num">${o.levels ? `${o.levels}${stTag}` : '<span class="muted">0</span>'}</td>
        <td class="num">${o.levels ? pct(o.active) : '<span class="muted">—</span>'}</td><td class="num ${o.va < 0 ? 'bad' : ''}">${o.levels ? fmtMoney(o.va / 1e6) : '<span class="muted">—</span>'}</td>
        <td class="num ${p.roi < 0.1 ? 'bad' : p.roi > 0.3 ? 'good' : ''}">${p.prov ? pct(p.roi) : '<span class="muted">—</span>'}</td>
        <td class="trade-act"><button class="micro" data-act="build" data-t="${t}" ${p.prov ? '' : 'disabled'} title="${esc(p.prov ? 'Build in ' + p.prov.name : p.reason)}">+${fmtMoney(p.cost / 1e6)}</button></td></tr>`;
      if (ownBtns) {
        h += `<tr class="ind-acts-row"><td colspan="6"><div class="ind-acts"><span class="small muted">${o.stateLevels}/${o.levels} state</span><span class="ind-act-btns">${ownBtns}</span></div></td></tr>`;
      }
    }
    h += '</table>';
    // Build in a province of our choice (economy.js: buildSites, orderBuilding).
    const bt = BUILDINGS[this.buildT] ? this.buildT : BUILDING_KEYS[0], sites = buildSites(g, c, bt);
    const bp = sites.some(p => String(p.id) === String(this.buildP)) ? String(this.buildP) : '';
    h += `<h4>Build in a province of our choice</h4><div class="build-choice small">
      <select id="build-t">${BUILDING_KEYS.map(t => `<option value="${t}" ${t === bt ? 'selected' : ''}>${esc(BUILDINGS[t].name)}</option>`).join('')}</select>
      <div class="build-choice-row"><select id="build-p"><option value="">Where the ministries advise</option>${sites.map(p => `<option value="${p.id}" ${String(p.id) === bp ? 'selected' : ''}>${esc(p.name)} · ${fmtPop(p.pops.peasants)} peasants${BUILDINGS[bt].res ? ` · room for ${resourceFree(p, BUILDINGS[bt].res)}` : ''} · ${fmtMoney(projectCost(g, c, bt, p) / 1e6)}</option>`).join('')}</select>
      <button class="small primary" data-act="buildat" ${sites.length ? '' : 'disabled'}>Order</button></div></div>
      ${sites.length ? '' : `<p class="small muted">No province has room for a ${esc(BUILDINGS[bt].name)}.</p>`}`;
    const Q = E.queue || [];
    if (Q.length) {
      h += `<h4>Construction queue</h4><p class="small muted" style="margin-top:0">Orders start in this order as soon as the state can pay (from the state fund, then the treasury, while it can still borrow). One that cannot be paid for holds up the ones behind it.</p>`;
      Q.forEach((q, i) => {
        const site = queueSite(g, c, q), all = buildSites(g, c, q.t);
        const cost = site ? projectCost(g, c, q.t, site) : 0, f = site ? queueFunding(g, c, cost) : null;
        h += `<div class="kv small"><span>${i + 1}. ${esc(BUILDINGS[q.t].name)} · <select data-qprov="${q.id}"><option value="">${site && q.prov == null ? esc(site.name) + ' (advised)' : 'Where advised'}</option>${all.map(p => `<option value="${p.id}" ${q.prov === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></span>
          <span>${site ? fmtMoney(cost / 1e6) : '<span class="bad">no room</span>'}${f && !f.ok ? ` <span class="warn" title="The treasury cannot borrow this much more yet">· short ${fmtMoney(f.short)}</span>` : ''}
          <a href="#" data-act="qup" data-id="${q.id}" title="Move up">▲</a> <a href="#" data-act="qdown" data-id="${q.id}" title="Move down">▼</a> <a href="#" data-act="qcancel" data-id="${q.id}" title="Cancel: nothing has been spent">✕</a></span></div>`;
      });
    }
    if (E.projects.length) {
      h += `<h4>Under construction</h4>`;
      const order = E.projects.map((pr, i) => ({ pr, i })).sort((a, b) => a.pr.done - b.pr.done);
      for (const { pr, i } of order) {
        h += `<div class="kv small"><span>${esc(BUILDINGS[pr.t].name)} · ${esc(g.world.provinces[pr.prov].name)} <span class="muted">(${pr.firm != null && typeof firmsOf === 'function' && firmsOf(c).find(f => f.id === pr.firm) ? esc(firmsOf(c).find(f => f.id === pr.firm).name) : pr.funder})</span></span><span>${Math.max(0, pr.done - g.month)} mo${pr.funder === 'you' ? ` <a href="#" data-act="pcancel" data-i="${i}" title="Stop work: half the cost returns to the state fund">✕</a>` : ''}</span></div>`;
      }
    }
    return h + '</div>';
  },

  // Our trade with one nation, both ways, and how much each side depends on the other (tradeflows.js).
  tradeWithHtml(c, g, t) {
    if (typeof tradeOf !== 'function') return '';
    const me = tradeOf(g, c.id), them = tradeOf(g, t.id);
    const out = me.to[t.id] || { v: 0, goods: {} }, inn = me.from[t.id] || { v: 0, goods: {} };
    const top = gs => goodsShares(gs) || '—';
    const held = typeof embargoesBy === 'function' ? embargoesBy(g, c.id).filter(e => e.on === t.id) : [];
    if (!out.v && !inn.v) return `<div class="card small"><h3>Trade</h3><p class="muted">We do not trade with ${esc(t.name)}${atWarWith(g, c.id, t.id) ? ': we are at war' : held.length ? ': our embargo stops it' : t.trade.includes(c.id) ? '' : ': there is no trade agreement, and neither of us sells what the other buys on the world market'}.</p>${held.map(e => `<div class="es-row"><span>Our embargo: ${esc(GOODS[e.g].name.toLowerCase())}</span><span>${this.embargoBtns(c, g, t, e.g)}</span></div>`).join('')}</div>`;
    // Goods where one side relies on the other for a large share of its imports.
    const dep = (who, from) => Object.entries(from.goods).map(([k, v]) => [k, v / Math.max(1e-9, who.goodsIn[k] || 0)]).filter(x => x[1] >= 0.25).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, s]) => `${pct(s)} of ${esc(GOODS[GOOD_KEYS[k]].name.toLowerCase())}`).join(', ');
    const ours = dep(me, inn), theirs = dep(them, out);
    // Embargoes between us (embargo.js): what they cut off from us, and the goods we sell them, each with its buttons.
    let emb = '';
    if (typeof embargoesBy === 'function') {
      const against = embargoesOn(g, c.id).filter(e => e.by === t.id);
      if (against.length) emb += `<p class="small bad" style="margin:4px 0 0">They embargo ${against.map(e => esc(GOODS[e.g].name.toLowerCase())).join(', ')} to us.</p>`;
      const gks = [...new Set(Object.entries(out.goods).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k]) => GOOD_KEYS[k]).concat(embargoesBy(g, c.id).filter(e => e.on === t.id).map(e => e.g)))];
      if (gks.length && !atWarWith(g, c.id, t.id)) emb += `<div class="small" style="margin-top:6px"><b>Embargo what we sell them</b>${gks.map(gk => `<div class="es-row"><span>${goodIcon(gk, 13)} ${esc(GOODS[gk].name)}${out.goods[GOOD_KEYS.indexOf(gk)] ? ` <span class="muted">${fmtFlow(out.goods[GOOD_KEYS.indexOf(gk)])}/mo</span>` : ''}</span><span>${this.embargoBtns(c, g, t, gk)}</span></div>`).join('')}</div>`;
    }
    return `<div class="card"><h3>Trade with ${esc(t.name)}</h3>${emb}
      <div class="kv small"><span>We sell them</span><span>${fmtFlow(out.v)}/mo · ${pct(out.v / Math.max(1e-9, me.out))} of our exports</span></div>
      <div class="small muted" style="margin:-2px 0 4px">${top(out.goods)}</div>
      <div class="kv small"><span>We buy from them</span><span>${fmtFlow(inn.v)}/mo · ${pct(inn.v / Math.max(1e-9, me.in))} of our imports</span></div>
      <div class="small muted" style="margin:-2px 0 4px">${top(inn.goods)}</div>
      <div class="kv small"><span>They get from us</span><span>${pct(out.v / Math.max(1e-9, them.in))} of their imports</span></div>
      ${ours ? `<p class="small warn" style="margin:4px 0 0">We depend on them for ${ours} we import.</p>` : ''}${theirs ? `<p class="small" style="margin:4px 0 0">They depend on us for ${theirs} they import.</p>` : ''}
      <p class="small muted" style="margin-top:6px">12-month averages at world prices. Trade inside a bloc comes first; the rest goes through the world market, shared out by each exporter's share of world sales. See the Trade map mode.</p></div>`;
  },

  viewMarket(c, g) {
    const E = c.econ, W = g.worldMarket;
    const fmtQ = q => q >= 10000 ? (q / 1000).toFixed(0) + 'k' : q >= 1000 ? (q / 1000).toFixed(1) + 'k' : q.toFixed(0);
    let h = `<div class="card small"><p>Every nation has its own market. Prices rise when demand outstrips supply and fall when goods pile up. Surpluses and shortages are traded on the world market: trade openness is <b>${pct(E.tau)}</b> (raised by trade agreements; lowered by tariffs, war and planned economies).</p>
      <div class="grid2"><div class="kv"><span>Trade balance</span><span class="${E.tradeBalance < 0 ? 'bad' : 'good'}">${fmtMoney(E.tradeBalance)}/mo</span></div>
      <div class="kv"><span>Tariff income</span><span>${fmtMoney(E.tariffRev)}/mo</span></div></div></div>
      <table class="list"><tr><th>Good</th><th title="Local price vs. base price">Price</th><th title="World price vs. base">World</th><th>Supply</th><th>Demand</th><th>Trade</th><th title="Share of demand actually met">Met</th></tr>`;
    let cat = '';
    for (const gk of GOOD_KEYS) {
      const G = GOODS[gk];
      if (G.cat !== cat) { cat = G.cat; h += `<tr><td colspan="7" class="small muted" style="padding-top:8px">${cat}</td></tr>`; }
      const r = E.prices[gk] / G.base, wr = W.prices[gk] / G.base;
      const tr = E.exports[gk] > E.imports[gk] ? `<span class="good">+${fmtQ(E.exports[gk])}</span>` : E.imports[gk] > 0.5 ? `<span class="warn">−${fmtQ(E.imports[gk])}</span>` : '';
      const f = E.fulfill[gk];
      // Prices are weekly: they slide between the market's updates.
      h += `<tr data-tip="price:${gk}"><td>${G.name}</td><td style="color:${r > 1.4 ? 'var(--bad)' : r < 0.75 ? 'var(--good)' : 'inherit'}">${this.slideSpan('price:' + gk, r, pct)}${this.trendArrow(c, 'price:' + gk, E.prices[gk] > 0 ? Math.log(E.prices[gk]) : NaN, { kind: 'ratio', goodUp: false })}</td><td class="muted">${this.slideSpan('world:' + gk, wr, pct)}</td>
        <td>${fmtQ(E.S[gk])}</td><td>${fmtQ(E.D[gk])}</td><td>${tr}</td><td class="${f < 0.95 ? 'bad' : ''}">${pct(f)}</td></tr>`;
    }
    h += '</table><p class="small muted">Price 100% = base price. Hover any good for a breakdown of its price, trade and demand. Shortages ("Met" below 100%) ration goods for everyone.</p>';
    h += `<div class="card small"><p>Who we buy from and sell to, which goods are short and why, and the trade balance over time are on the <a href="#" data-act="tab" data-tab="trade"><b>Trade</b></a> screen.</p></div>`;
    return h;
  },

  viewPops(c, g) {
    const E = c.econ;
    let h = `<button class="gold" data-act="peoplescreen" style="width:100%;margin:0 0 8px" title="How each class lives, what they want, where they live and the talk of the country">Open the people screen</button>` + this.peoplesHtml(c, g) + this.societyHtml(c, g) + `<div class="card">
      ${bar('Average standard of living', E.avgSol, { why: 'needs', text: Math.round(E.avgSol) + this.trendArrow(c, 'sol', E.avgSol, { goodUp: true }) })}
      ${bar('Contentment', 50 + E.contentment, { text: fmtSigned(E.contentment, 0), tip: 'Standard of living compared with what each class expects. Drives approval.' })}
      <div class="grid2" style="margin-top:6px">
        <div class="kv"><span>Population</span><span>${fmtPop(c.pop)}</span></div>
        <div class="kv"><span>Literacy</span><span>${pct(E.literacy)}</span></div>
        <div class="kv"><span>Unemployment</span><span class="${E.unemployment > 0.08 ? 'bad' : ''}">${pct(E.unemployment, 1)}${this.trendArrow(c, 'unemp', (E.unemployment || 0) * 100, { kind: 'pts', goodUp: false })}</span></div>
        <div class="kv"><span>Peasantry</span><span>${pct(E.popType.peasants / Math.max(1, c.pop))}</span></div>
      </div></div>`;
    h += `<div class="card"><h3>Social classes</h3><table class="list"><tr><th>Class</th><th>Pop</th><th>Share</th><th title="Standard of living (0-100)">SoL</th><th title="Net income per person per month">Income</th><th>Jobless</th></tr>`;
    for (const t of POP_KEYS) {
      const n = E.popType[t];
      if (n < 1) continue;
      const exp = SOL_EXPECT[POP_TYPES[t].strata];
      const sol = E.solType[t];
      h += `<tr data-tip="pop:${t}"><td>${POP_TYPES[t].name}</td><td>${fmtPop(n)}</td><td>${pct(n / c.pop, 1)}</td>
        <td style="color:${sol >= exp ? 'var(--good)' : sol < exp - 15 ? 'var(--bad)' : 'var(--warn)'}">${sol.toFixed(0)}${this.trendArrow(c, 'sol:' + t, sol, { goodUp: true })}</td>
        <td>${(v => v < 0 ? '−$' + -v : '$' + v)(Math.round(E.incType[t] * 1000))}</td><td>${t === 'peasants' ? '' : n > 0 ? pct(E.unempType[t] / n) + this.trendArrow(c, 'jobless:' + t, (E.unempType[t] || 0) / n * 100, { kind: 'pts', goodUp: false, min: 0.2 }) : ''}</td></tr>`;
    }
    h += `</table><p class="small muted">Green: living as well as the class expects (lower ${SOL_EXPECT.lower}, middle ${SOL_EXPECT.middle}, upper ${SOL_EXPECT.upper}). Hover any class for its basket affordability and price squeezes.</p></div>`;
    h += `<div class="card"><h3>By stratum</h3>${bar('Lower classes', E.strataSol.lower, { why: 'needs' })}${bar('Middle classes', E.strataSol.middle, { why: 'needs' })}${bar('Upper classes', E.strataSol.upper, { why: 'needs' })}</div>`;
    h += `<div class="card"><h3>Needs</h3><p class="small">Pops spend their income in order: <b>basic needs</b> (grain, fish or meat, clothes, coal or fuel), then <b>everyday goods</b> (more food and clothes, furniture, appliances, fuel), then <b>luxuries</b>. Whatever is left is saved; capitalists and landowners invest their savings. Hunger shrinks the population; comfort grows it.</p></div>`;
    h += `<div class="card"><h3>Class politics</h3><p class="small">Weighted by wealth and influence, the classes pull public opinion toward <b>${ideologyText(E.popIdeo)}</b>. Poverty radicalizes: miserable pops drift left and toward strongmen, while literacy makes people more liberal.</p></div>`;
    if (typeof popsVisualHtml === 'function') h += popsVisualHtml(c, g);
    h += this.piesCard(c, g, 'Who our people are', [['pops', 'pops'], ['jobs', 'jobs']]);
    return h;
  },

  policyValue(c, k) {
    const f = v => RATE_KEYS[k] ? pct(v) : v.toFixed(1) + '% GDP';
    const D = (c.budgetBill && c.budgetBill.to) || c.budgetDraft;
    return D && D[k] != null ? `${f(c.policy[k])} → ${f(D[k])} in the bill` : f(c.policy[k]);
  },

  // The budget bill (budgetbill.js): what the ministries may change alone, the draft, who backs it in
  // parliament or the power base, and the bill's progress, with the buttons to put it, force it or drop it.
  budgetBillHtml(c, g) {
    if (typeof budgetSupport !== 'function') return '';
    const B = c.budgetBill, D = B ? B.to : c.budgetDraft, free = GOVS[c.gov].elections === 'free' && c.lastElection && !c.lastElection.sham;
    const house = free ? 'parliament' : 'the power base';
    const f = (k, v) => RATE_KEYS[k] ? pct(v) : v.toFixed(1) + '%';
    const head = '<div class="small" style="margin-top:8px;padding-top:6px;border-top:1px dashed var(--line-soft)"><b>Budget bill</b>';
    const bands = `tax ±${(BUDGET_BILL.BAND.tax * 100).toFixed(0)} point, tariffs ±${(BUDGET_BILL.BAND.tariff * 100).toFixed(0)} points, each spending line ±${BUDGET_BILL.BAND.spend.toFixed(1)}% of GDP`;
    if (!D || !Object.keys(D).length) {
      return `${head} <span class="muted">· the ministries may move each line a little in a budget year without a vote (${bands}, from the budget in force). Move a slider further and the change is drafted as a budget bill for ${house}.${c.emergency ? ' Under the state of emergency the sliders act at once.' : ''}</span></div>`;
    }
    const lines = Object.keys(D).map(k => `${esc(POLICY_LIMITS[k] ? POLICY_LIMITS[k].label : k)} ${f(k, B ? B.from[k] : c.policy[k])} → ${f(k, D[k])}`).join(', ');
    const S = budgetSupport(g, c, budgetDraftPolicy(c, D));
    const deal = v => B && typeof budgetDealable === 'function' && budgetDealable(v)
      ? ` <button class="small" data-act="budgetact" data-a="deal" data-p="${esc(v.id)}" title="${free ? 'Money for their regions (wages and contracts in the provinces they won) buys their votes for this budget' : 'Favors for their own (contracts, posts, privileges) win their backing for this budget'}">Win them over: ${fmtMoney(budgetDealCost(c, v))}</button>`
      : B && !v.yes && !v.dealt ? ` <span class="muted" title="${free ? 'The budget goes too far against their views' : 'The budget costs them too much'}">won't deal</span>` : '';
    // Or a promise on the line they care about most, binding for two years once the budget passes (budgetbill.js).
    const promise = v => {
      if (!B || v.yes || v.dealt || typeof budgetPromiseTerm !== 'function') return '';
      const no = budgetPromiseRefusal(g, c, v);
      if (no) return ` <span class="muted" title="${esc(no)}">no promise</span>`;
      const T = budgetPromiseTerm(g, c, v, budgetDraftPolicy(c, D));
      if (!T) return '';
      const what = `${T.label} ${T.dir > 0 ? 'at least' : 'at most'} ${policyLabel(T.key, T.to)}`;
      return ` <button class="small" data-act="budgetact" data-a="promise" data-p="${esc(v.id)}" title="Promise them ${esc(what.toLowerCase())} for two years, once this budget passes. No money now, but it binds the sliders; breaking it ${free || !v.key ? 'means they will not take our word for five years' : 'costs their loyalty and their leader remembers'}.">Promise: ${esc(what)}</button>`;
    };
    const voter = v => `<div class="kv small"><span>${v.color ? `<span class="swatch" style="background:${v.color};width:10px;height:10px"></span> ` : ''}${esc(v.name)}${v.gov ? ' <span class="muted">(government)</span>' : ''}${v.dealt ? ` <span class="muted">(${B && B.promised && B.promised[v.id] ? 'a promise' : 'a deal'})</span>` : ''}</span><span class="${v.yes ? 'good' : 'bad'}">${v.yes ? 'for' : 'against'}${free ? ` · ${v.weight} seats` : ''}${deal(v)}${promise(v)}</span></div>`;
    const voters = S.voters.slice().sort((a, b) => b.weight - a.weight).map(voter).join('');
    const sup = `<span class="${S.support >= 0.5 ? 'good' : 'bad'}">${pct0(S.support)}</span>`;
    const notice = free && typeof budgetOnNotice === 'function' && budgetOnNotice(g, c) ? ' <b class="bad">Parliament voted our last budget down: if this one fails too, the government falls and early elections follow.</b>' : '';
    if (!B) {
      return `${head} <span class="muted">· drafted, not yet put: ${lines}.</span>
        <div class="small muted">Until it passes, each line stays within what the ministries may change alone. Support in ${house} today: ${sup}${S.support < 0.5 ? ' — short of a majority: it would stall and could be voted down, which costs the mandate' : ''}.${notice}</div>${voters}
        <div style="margin-top:6px"><button class="small" data-act="budgetact" data-a="propose">Put the budget to ${free ? 'parliament' : 'the power base'}</button> <button class="small" data-act="budgetact" data-a="discard">Discard the draft</button></div></div>`;
    }
    const rate = S.support >= 0.5 ? BUDGET_BILL.PASS[0] + (S.support - 0.5) * BUDGET_BILL.PASS[1] : 0;
    const eta = rate ? `passes in about ${Math.max(1, Math.ceil((100 - B.progress) / rate))} month${Math.ceil((100 - B.progress) / rate) > 1 ? 's' : ''}` : 'stalled: it can be voted down any month now';
    const K = budgetForceCosts(g, c);
    const forceTip = `Legitimacy −${K.legit.toFixed(0)}, stability −${K.stab.toFixed(0)}${K.groups.length ? '; loyalty lost: ' + K.groups.map(x => `${x.name} −${x.drop.toFixed(0)}`).join(', ') : ''}. Forcing costs less with a strong mandate.`;
    return `${head} <span class="muted">· before ${house} for ${B.months} month${B.months === 1 ? '' : 's'}: ${lines}.</span>
      <div class="small muted">Support ${sup}; ${eta}.${notice}</div>${voters}${typeof this.budgetLobbyHtml === 'function' ? this.budgetLobbyHtml(c, g) : ''}
      <div style="margin-top:6px"><button class="small" data-act="budgetact" data-a="force" title="${esc(forceTip)}">${K.decree ? 'Decree the budget' : 'Force the budget through'}</button> <button class="small" data-act="budgetact" data-a="withdraw">Withdraw the bill</button></div>
      <div class="small muted">Forcing: ${esc(forceTip)}</div></div>`;
  },

  budgetHtml(c) {
    const b = projectBudget(c);
    const debt = -c.treasury / (c.gdpNom || c.gdp);
    return `<h3>Monthly budget</h3>
      <div class="kv"><span>Taxes</span><span class="good">${fmtMoney(b.taxes)}</span></div>
      ${b.tariffs > 0.0001 ? `<div class="kv"><span>Tariffs</span><span class="good">${fmtMoney(b.tariffs)}</span></div>` : ''}
      ${Math.abs(b.stateProfit) > 0.0001 ? `<div class="kv"><span>State enterprises</span><span class="${b.stateProfit < 0 ? 'bad' : 'good'}">${fmtMoney(b.stateProfit)}</span></div>` : ''}
      <div class="kv"><span>Spending (${b.spendPct.toFixed(1)}% of GDP incl. ${ADMIN_COST}% administration)</span><span class="bad">−${fmtMoney(b.spend)}</span></div>
      ${b.subsidies > 0.0001 ? `<div class="kv small muted"><span>↳ incl. industrial subsidies</span><span>${fmtMoney(b.subsidies)}</span></div>` : ''}
      ${b.interest ? `<div class="kv"><span>Debt interest (${((c.debt ? c.debt.yield : 0) * 100).toFixed(1)}%, paid to the holders)</span><span class="bad">−${fmtMoney(b.interest)}</span></div>` : ''}
      ${b.payFrac < 0.999 ? `<p class="small bad">Lenders won't cover the deficit: only ${pct(b.payFrac)} of planned spending can be paid.</p>` : ''}
      <div class="kv" style="border-top:1px solid var(--line);margin-top:4px;padding-top:4px"><span><b>Balance</b></span><span class="${b.net < 0 ? 'bad' : 'good'}"><b>${b.net >= 0 ? '+' : ''}${fmtMoney(b.net)}</b></span></div>
      ${debt > 0.6 ? `<p class="small bad">Debt is ${pct(debt)} of GDP. Lenders grow wary and demand more interest; above 150% the state defaults.</p>` : ''}`;
  },

  // The policy as this month began: what "who gains, who loses" compares the sliders with.
  policyRef(c, g) {
    const R = this._policyRef;
    if (!R || R.g !== g || R.month !== g.month || R.id !== c.id) this._policyRef = { g, month: g.month, id: c.id, policy: Object.assign({}, c.policy) };
    return this._policyRef.policy;
  },

  // Who gains, who loses from this month's slider moves (winners.js, policyWinners).
  // The mandate (laws.js, mandateOf): a modifier on what forcing and broken promises cost, with its causes.
  mandateHtml(c, g) {
    const parts = mandateParts(g, c), m = mandateOf(g, c);
    const word = mandateWord(m);
    const why = parts.length ? parts.map(p => `${esc(p[0])} ${p[1] >= 0 ? '+' : '−'}${Math.abs(p[1]).toFixed(2)}`).join(' · ') : 'nothing behind it or against it';
    return `<div class="small" style="margin:4px 0 6px"><b>Mandate:</b> <span class="${m >= 0.1 ? 'good' : m <= -0.1 ? 'bad' : 'muted'}">${word} (${m >= 0 ? '+' : '−'}${Math.abs(m).toFixed(2)})</span> <span class="muted">· ${why}. A strong mandate makes forcing a bill and breaking a promise cheaper, a weak one dearer.</span></div>${this.pledgesHtml(c, g)}`;
  },

  // Bills we promised to consider (a petition, laws.js): broken if no bill comes by the deadline.
  pledgesHtml(c, g) {
    const P = (c.promises || []).filter(x => x.kind === 'law' && x.until != null);
    if (!P.length) return '';
    return '<div class="small" style="margin:0 0 6px"><b>Pledged bills:</b> ' + P.map(pr => {
      const F = FACTIONS[pr.f], left = pr.until - g.month;
      return `<span class="${left <= 3 ? 'bad' : 'muted'}" title="We promised the ${esc(F.name)} in ${gameDate(g, pr.month)} to consider their bill. Putting it forward keeps the promise even if the vote fails; if no bill comes by ${gameDate(g, pr.until)}, they lose ${Math.round(brokenPromiseCost(g, c))} loyalty at once, their leader remembers it, and they ask more next time.">${F.icon} "${esc(LAW_CATS[pr.cat].opts[pr.opt].name)}" for the ${esc(F.name)}: put it forward by ${gameDate(g, pr.until)} (${left} month${left === 1 ? '' : 's'} left)</span>`;
    }).join(' · ') + '</div>';
  },

  // Forcing a bill through (laws.js, forceCosts): what it costs, and the rivals it makes.
  forceLabel(c, g, R) {
    const K = forceCosts(g, c, R.cat, R.opt);
    return `${K.decree ? 'Decree it' : 'Force the vote'} (−${K.legit.toFixed(0)} legitimacy)`;
  },
  forceHtml(c, g, R) {
    const K = forceCosts(g, c, R.cat, R.opt);
    const who = K.groups.length ? K.groups.map(x => `<span class="bad" title="Clout ${pct(x.clout)}${x.base ? '; part of the power base' : ''}">${x.icon} ${esc(x.name)} −${x.drop.toFixed(0)}${x.leader ? ` (${esc(x.leader)} remembers)` : ''}</span>`).join(' · ') : '<span class="muted">no interest group opposes it</span>';
    return `<div class="small muted" style="margin-top:4px">Forcing it costs no political capital. ${Math.abs(K.mandate) >= 0.05 ? `Our ${K.mandate > 0 ? 'strong' : 'weak'} mandate makes it ${K.mandate > 0 ? 'cheaper' : 'dearer'} (×${(1 - MANDATE.FORCE * K.mandate).toFixed(2)}).` : ''} ${K.short > 0 ? `Support is ${pct(K.short)} short of a majority, so the backlash is harsher.` : 'It has a majority, so forcing only saves time.'} ${K.decree ? 'We rule by decree, so legitimacy suffers less.' : 'Parliament is supposed to decide: forcing the vote costs legitimacy dearly.'} Stability −${K.stab.toFixed(0)}. Opponents: ${who}${K.conf > 0 ? `; owners hold back investment (business confidence −${K.conf.toFixed(2)})` : ''}.</div>`;
  },

  // The promises the sliders are bound by (laws.js), and any the sliders as they stand would break.
  promisesHtml(c, g) {
    const P = (c.promises || []).filter(x => x.kind === 'policy');
    if (!P.length) return '';
    return '<div class="small" style="margin-top:6px"><b>Promises:</b> ' + P.map(pr => {
      const broken = promiseBrokenBy(pr, c.policy), F = promiseHolder(c, pr);
      const cost = F.party ? `the ${esc(F.name)} will not take our word again for five years${GOVS[c.gov].elections === 'free' ? `, and legitimacy falls by ${BUDGET_BILL.PARTY_BROKEN}` : ''}` : `the ${esc(F.name)} lose ${Math.round(brokenPromiseCost(g, c))} loyalty at once, their leader remembers it for years, and they ask more next time`;
      const bill = pr.lawBill ? 'the law passes' : 'the budget passes';
      const when = pr.pending ? `for two years once ${bill} (it lapses if the bill fails)` : `until ${gameDate(g, pr.until)}`;
      return `<span class="${broken ? 'bad' : 'muted'}" title="Made in ${gameDate(g, pr.month)}${pr.pending ? (pr.lawBill ? ', for their votes on the law reform' : ', for their votes on the budget bill') : ''}. Moving the slider back breaks it: ${cost}.">${F.icon} ${esc(POLICY_LIMITS[pr.key].label)} ${pr.dir > 0 ? 'at least' : 'at most'} ${esc(policyLabel(pr.key, pr.to))} for the ${esc(F.name)} ${when}${broken ? ' <b>· the sliders break it this month</b>' : ''}</span>`;
    }).join(' · ') + '</div>';
  },

  policyWinnersHtml(c, g) {
    // With a draft budget, the card shows who gains and who loses from the budget as drafted.
    const from = this.policyRef(c, g), to = typeof budgetDraftPolicy === 'function' ? budgetDraftPolicy(c, c.budgetBill && c.budgetBill.to) : c.policy, W = policyWinners(g, c, from, to);
    const head = this.promisesHtml(c, g) + '<div class="small" style="margin-top:8px;padding-top:6px;border-top:1px dashed var(--line-soft)"><b>Who gains, who loses</b>';
    if (!W.changed.length) return `${head} <span class="muted">· move a slider to see which interest groups gain and which lose, before the month runs.</span></div>`;
    const r = Math.round, sgn = v => (v >= 0 ? '+' : '') + v.toFixed(1);
    const what = W.changed.map(k => {
      const L = POLICY_LIMITS[k], name = L ? L.label : k === 'moneyGrowth' ? 'Money growth' : k;
      const f = v => RATE_KEYS[k] ? pct(v) : k === 'moneyGrowth' ? v.toFixed(0) + '%/yr' : v.toFixed(1) + '%';
      return `${esc(name)} ${f(from[k] || 0)} → ${f(to[k] || 0)}`;
    }).join(', ');
    const row = x => {
      const up = x.shift > 0;
      return `<div class="kv small" title="${esc(x.name)}: clout ${pct(x.clout)} of the interest groups' weight. Its loyalty is ${r(x.now)}; it was heading for ${r(x.before)}, and now heads for ${r(x.after)}. Loyalty closes about 7% of the gap each month, so in six months it would be near ${r(x.in6)} instead of ${r(x.in6Before)}. Below ${WINNERS.HOSTILE} the group counts as disloyal."><span>${x.icon} ${esc(x.name)} <span class="muted">(clout ${pct(x.clout)})</span></span><span class="${up ? 'good' : 'bad'}">${up ? '▲' : '▼'} ${sgn(x.shift)} · heading for ${r(x.after)}${x.turns === 'against' ? ' · turns disloyal' : x.turns === 'back' ? ' · won back' : ''}</span></div>`;
    };
    const body = W.groups.length ? W.groups.filter(x => x.shift > 0).map(row).join('') + W.groups.filter(x => x.shift <= 0).map(row).join('')
      : '<div class="small muted">No interest group reacts to this directly. It reaches them later, through prices, jobs and living standards.</div>';
    return `${head} <span class="muted" title="Changes since the 1st of this month: ${esc(what)}. The support meter once loyalties settle on their new targets, through the power base and the interest groups weighted by clout.">· support in time ${sgn(W.support)}</span></div>
      <div class="small muted">${what}. Loyalty does not jump: it drifts toward its new target over the months. Growth, jobs and living standards then move it further.</div>${body}${this.classIncomeHtml(c, g, from)}${this.publicWorksHtml(c, g, from, to)}${this.tariffWinnersHtml(c, g, from)}
      <div style="margin-top:6px"><button class="small" data-act="policyreset">Put the sliders back</button></div>`;
  },

  // Public works (4c, step 2; economy.js, publicWorksOutlook): the jobs a change of the line makes or costs,
  // and the multiplier to expect where the economy stands in its cycle.
  publicWorksHtml(c, g, from, to) {
    if (typeof publicWorksOutlook !== 'function') return '';
    const a = from.publicWorks || 0, b = to.publicWorks || 0;
    if (Math.abs(b - a) < 1e-9) return '';
    const A = publicWorksOutlook(g, c, a), B = publicWorksOutlook(g, c, b);
    if (!A || !B) return '';
    const d = B.hired - A.hired, up = d >= 0, m = B.multiplier, gap = (c.econ.gap || 0) * 100;
    const where = gap < -3 ? `a slump (${Math.abs(gap).toFixed(0)}% below trend)` : gap > 3 ? `a boom (${gap.toFixed(0)}% above trend)` : 'a steady economy';
    const tip = `Measured in test worlds (tools/multiplier.js): a point of GDP on public works for a year raises output by about ${PUBLIC_WORKS.M_FULL} points where the works find all their hands among the jobless, and about ${PUBLIC_WORKS.M_NONE} where they find none and only bid up wages and prices. Those only between jobs are not hired.`;
    return `<div class="small" style="margin-top:4px" title="${esc(tip)}"><b>Public works ${a.toFixed(1)} → ${b.toFixed(1)}% of GDP:</b> <span class="${up ? 'good' : 'bad'}">${up ? 'hires' : 'lays off'} about ${fmtPopPlain(Math.abs(d))} of the jobless</span>${B.idle > 0 ? ` (${fmtPopPlain(B.idle)} out of work beyond those between jobs)` : ' (nobody is out of work beyond those between jobs)'}${B.hands > B.hired * 1.05 ? `; money for ${fmtPopPlain(B.hands - B.hired)} more hands only bids up wages` : ''}. In ${where}, each point of GDP spent raises output by about ${m.toFixed(1)}.</div>`;
  },

  // Who gains, who loses from the money growth slider (winners.js, moneyWinners): through prices, not loyalty.
  moneyWinnersHtml(c, g) {
    const ref = this.policyRef(c, g), mg = v => (v == null ? 4 : v);
    const from = mg(ref.moneyGrowth), to = mg(c.policy.moneyGrowth), W = moneyWinners(g, c, from, to);
    if (!W) return '';
    const head = '<div class="small" style="margin-top:8px;padding-top:6px;border-top:1px dashed var(--line-soft)"><b>Who gains, who loses from inflation</b>';
    const tip = 'Projected from the money, prices, expectations and wages as they stand, with the money system\'s own rules; real growth and bank lending are held as they are, so read the difference between two settings rather than the exact level.';
    if (Math.abs(to - from) < 1e-9) return `${head} <span class="muted" title="${esc(tip)}">· at ${to.toFixed(0)}%/yr, prices are heading for about ${fmtSigned(W.to.prices * 100)}% over the next year. Move the slider to see who gains and who loses.</span></div>`;
    const up = to > from, d = (W.to.prices - W.from.prices) * 100;
    const row = (good, label, text) => `<div class="kv small"><span>${label}</span><span class="${good ? 'good' : 'bad'}">${good ? '▲' : '▼'} ${text}</span></div>`;
    const money = v => fmtMoney(Math.abs(v));
    let rows = '';
    const savers = W.classes.slice(0, 3), lost = W.classes.reduce((s, x) => s + x.change, 0);
    if (W.classes.length) rows += row(lost > 0, 'Savers', `${lost > 0 ? 'gain' : 'lose'} ${money(lost)} of what their savings buy: most held by ${savers.map(x => `${esc(x.name.toLowerCase())} (${fmtMoney(x.savings)})`).join(', ')}`);
    if (Math.abs(W.wages) > 0.0005) rows += row(W.wages > 0, 'Wage earners', `pay buys ${Math.abs(W.wages * 100).toFixed(1)}% ${W.wages > 0 ? 'more' : 'less'} in a year, until wages ${W.wages > 0 ? 'settle' : 'catch up'}${c.laws.labor === 'unions' ? ' (free unions make them catch up faster)' : ''}`);
    if (W.debt > 0) rows += row(W.debtChange < 0, 'The state', `its debt of ${fmtMoney(W.debt)} ${W.debtChange < 0 ? 'shrinks' : 'grows'} by ${money(W.debtChange)} in today's money`);
    if (W.credit > 0) rows += row(W.creditChange < 0, 'Borrowers', `firms' and households' bank debts of ${fmtMoney(W.credit)} ${W.creditChange < 0 ? 'shrink' : 'grow'} by ${money(W.creditChange)} in today's money`);
    return `${head} <span class="muted" title="${esc(tip)}">· ${from.toFixed(0)} → ${to.toFixed(0)}%/yr: prices rise about ${Math.abs(d).toFixed(1)} points ${d >= 0 ? 'faster' : 'slower'} over the next year</span></div>
      <div class="small muted">No interest group reacts to the slider itself. ${up ? 'Inflation' : 'Tighter money'} reaches them through prices, savings, pay and debts:</div>${rows}`;
  },

  // Who pays: each class's take-home income at once, from the tax and welfare sliders (winners.js).
  classIncomeHtml(c, g, from) {
    const rows = classIncomeWinners(g, c, from, typeof budgetDraftPolicy === 'function' ? budgetDraftPolicy(c, c.budgetBill && c.budgetBill.to) : c.policy);
    if (!rows.length) return '';
    const cell = x => `<span class="${x.share > 0 ? 'good' : 'bad'}" title="${esc(x.name)}: ${fmtPop(x.people)} people">${esc(x.name)} ${x.share > 0 ? '+' : '−'}${Math.abs(x.share * 100).toFixed(1)}%</span>`;
    return `<div class="small" style="margin-top:4px" title="Take-home income at once: gross pay after tax, plus welfare (pensions and relief), plus the state\'s pay: the army pays soldiers, the police officials, schools and hospitals clerks (and schools the clergy), public works laborers. Prices, jobs and wages respond later."><b>Take-home income at once:</b> ${rows.map(cell).join(' · ')}</div>`;
  },

  // A tariff's second half: dearer imports for each class against shelter for home producers (winners.js).
  tariffWinnersHtml(c, g, from) {
    const W = tariffWinners(g, c, from, typeof budgetDraftPolicy === 'function' ? budgetDraftPolicy(c, c.budgetBill && c.budgetBill.to) : c.policy);
    if (!W || (!W.consumers.length && !W.goods.length)) return '';
    const up = W.dT > 0, cell = x => `<span class="${x.share > 0 ? 'good' : 'bad'}" title="${esc(x.name)}: ${fmtPop(x.people)} people">${esc(x.name)} ${x.share > 0 ? '+' : '−'}${Math.abs(x.share * 100).toFixed(2)}%</span>`;
    const goods = W.goods.map(x => esc(GOODS[GOOD_KEYS[x.gi]].name.toLowerCase())).join(', ');
    return `<div class="small" style="margin-top:4px" title="A first-round estimate: the whole tariff reaches the price of the imported part of each good; trade inside a bloc and what buyers then do are left out."><b>The tariff ${up ? 'up' : 'down'}:</b> imports ${up ? 'dearer' : 'cheaper'} for buyers, ${W.consumers.slice(0, 4).map(cell).join(' · ')} of take-home income${W.goods.length ? `; home producers ${up ? 'sheltered' : 'exposed'} by about ${fmtMoney(Math.abs(W.shelter) / 1e6)} a month, most in ${goods}` : ''}.</div>`
      + (W.producers && W.producers.length ? `<div class="small" title="Each producing building passes its share of the shelter to wages (its wage bill over its value added) split over its jobs, and the rest to its owners: landowners for farms, capitalists otherwise${ownersAllowed(c) ? '' : '; here the state owns them'}."><b>Who the shelter reaches:</b> ${W.producers.slice(0, 4).map(cell).join(' · ')}${W.toState > 0 ? ' · the state takes the owners\' share' : ''}</div>` : '')
      + (W.net && W.net.length ? `<div class="small"><b>Net, at once:</b> ${W.net.slice(0, 5).map(cell).join(' · ')} of take-home income</div>` : '')
      + this.tariffAnswerHtml(c, g, from);
  },

  // Partners answer our tariff over about a year (economy.js, updateTariffAnswer): where their answer heads
  // for the slider as it stands, against where it was heading, and which of our exports feel it.
  tariffAnswerHtml(c, g, from) {
    if (typeof tariffAnswerTarget !== 'function' || !c.econ) return '';
    const eff = typeof effectiveTariff === 'function' ? effectiveTariff(g, c) : c.policy.tariff;
    if (eff !== c.policy.tariff) return '';
    const a0 = tariffAnswerTarget(g, c, from.tariff), a1 = tariffAnswerTarget(g, c, eff), d = Math.round((a1 - a0) * 100);
    if (!d) return '';
    const E = c.econ, W = g.worldMarket, val = k => (E.exports[k] || 0) * (W && W.prices ? W.prices[k] || 0 : 0);
    const top = GOOD_KEYS.filter(k => val(k) > 0).sort((x, y) => val(y) - val(x)).slice(0, 3).map(k => esc(GOODS[k].name.toLowerCase()));
    const pts = Math.abs(d), u = pts === 1 ? 'point' : 'points';
    return `<div class="small" title="Partners lean the tariffs they charge on our goods toward ours, by half the gap between our tariff and the world's, over about a year."><b>Our partners' answer, over about a year:</b> they would charge about ${pts} ${u} ${d > 0 ? 'more' : 'less'} on our goods than they are heading to now, so our exporters ${d > 0 ? 'lose' : 'gain'} reach abroad${top.length ? `, most in ${top.join(', ')}` : ''}.</div>`;
  },

  updatePolicyLabels() {
    const c = this.player();
    const setAll = (id, fn) => document.querySelectorAll('#' + id + ', [data-ws-id="' + id + '"]').forEach(fn);
    for (const k of Object.keys(POLICY_LIMITS)) setAll('pv-' + k, el => { el.textContent = this.policyValue(c, k); });
    setAll('pv-moneyGrowth', el => { el.textContent = (c.policy.moneyGrowth || 0).toFixed(0) + '%/yr'; });
    setAll('budget-preview', el => { el.innerHTML = this.budgetHtml(c); });
    setAll('money-winners', el => { el.innerHTML = this.moneyWinnersHtml(c, App.game); });
    setAll('policy-winners', el => { el.innerHTML = this.policyWinnersHtml(c, App.game); });
    setAll('budget-bill', el => { el.innerHTML = this.budgetBillHtml(c, App.game); });
  },

  viewMilitary(c, g) {
    const all = g.countries.filter(x => x.alive).sort((a, b) => strength(b) - strength(a));
    let h = `<div class="card grid2">
      <div class="kv"><span>Soldiers</span><span>${fmtPop(c.army)}</span></div>
      <div class="kv"><span>Target size</span><span>${fmtPop(armyTarget(c))}</span></div>
      <div class="kv"><span>Strength</span><span>${this.slideSpan('strength', strength(c), v => v.toFixed(0), false)}</span></div>
      <div class="kv"><span>World rank</span><span>#${all.indexOf(c) + 1} of ${all.length}</span></div>
      <div class="kv"><span>War exhaustion</span><span class="${c.warExhaustion > 40 ? 'bad' : ''}">${Math.round(c.warExhaustion)}</span></div>
      <div class="kv"><span>Infamy</span><span class="${(c.infamy || 0) >= INFAMY.coalitionAt ? 'bad' : ''}">${Math.round(c.infamy || 0)} / ${INFAMY.coalitionAt}</span></div>
      <div class="kv"><span>Occupied land</span><span>${pct(occupiedShare(g, c))} of pop</span></div>
      <div class="kv"><span>Allies</span><span>${c.allies.length}</span></div>
      <div class="kv"><span>Standing</span><span>${isGreatPower(g, c.id) ? '<b style="color:var(--gold)">Great power</b>' : 'Minor power'}</span></div>
    </div>
    ${c.treaty && c.treaty.subject ? `<div class="alert ${c.treaty.broken ? 'bad' : 'warn'} small">${c.treaty.broken ? `We broke the limit our overlord set on our army in ${gameDate(g, c.treaty.broken)}.` : `As a subject of the ${esc(formalName(g.countries[c.treaty.by[0]]))}, our military spending may not exceed ${c.treaty.milCap}% of GDP. Going over it breaks the treaty (infamy, and our overlord's anger).`}</div>` : c.treaty && c.treaty.until > g.month ? `<div class="alert ${c.treaty.broken ? 'bad' : 'warn'} small">${c.treaty.broken ? `We repudiated the disarmament clauses in ${gameDate(g, c.treaty.broken)}. The victors (${c.treaty.by.map(id => esc(g.countries[id].name)).join(', ')}) watch us closely.` : `Disarmed by treaty until ${gameDate(g, c.treaty.until)}: military spending may not exceed ${c.treaty.milCap}% of GDP. Going over it breaks the treaty (infamy, and the victors' anger).`}</div>` : ''}
    <div class="card">${bar('Military loyalty', c.factions.military, { why: 'faction:military' })}<p class="small muted">Conquest has a price: every war of aggression and every province taken adds <b>infamy</b>, which sours relations and, above ${INFAMY.coalitionAt}, can unite your neighbors in a coalition against you. In war, captured land is <b>occupied</b> (half output, unrest) and only changes hands at the peace. Annexed land stays unsettled for five years.</p><p class="small muted">Strength depends on army size (set by military spending and population), wealth, stability and the loyalty of the officers. Defenders fight with a 30% bonus.</p>
      <button data-act="tab" data-tab="economy">Adjust military spending →</button></div>`;
    const wars = warsOf(g, c.id);
    h += `<h4>Wars</h4>`;
    if (!wars.length) h += '<p class="muted small">We are at peace.</p>';
    if (isAtWar(g, c.id) || c.mobilized) h += `<div class="card"><h3>${icon('military', 16)} Mobilization</h3><p class="small" style="margin-top:0">${c.mobilized ? `<b class="warn">The nation is mobilized</b> since ${gameDate(g, c.mobilized - 1)}: the army grows toward 160% of its peacetime size, but factories lose 10% of their output, approval suffers and war exhaustion builds faster.` : 'Call up the reserves: the army grows toward 160% of its peacetime size, at the cost of 10% of industrial output, approval and faster war exhaustion.'}</p>
      <button class="${c.mobilized ? '' : 'danger'}" data-act="mobilize" data-on="${c.mobilized ? 0 : 1}">${c.mobilized ? 'Demobilize' : 'General mobilization'}</button></div>`;
    for (const w of wars) {
      const mine = w.a.includes(c.id) ? 'a' : 'b', theirs = mine === 'a' ? 'b' : 'a';
      const us = w[mine].map(id => g.countries[id]), them = w[theirs].map(id => g.countries[id]);
      const sU = sideStrength(g, w[mine]) * (mine === 'b' ? 1.3 : 1), sT = sideStrength(g, w[theirs]) * (theirs === 'b' ? 1.3 : 1);
      const badge = w.world ? ' <span class="badge" style="background:#8a2b2b">World war</span>'
        : w.civil ? ' <span class="badge" style="background:#a63d2d">Civil war</span>'
        : w.secession ? ' <span class="badge" style="background:#9a6b24">War of secession</span>' : '';
      let civilBanner = '';
      if (w.civil || w.secession) {
        const u0 = us[0], t0 = them[0];
        const ourPct = clamp(Math.round(sU / Math.max(1e-6, sU + sT) * 100), 8, 92);
        const meta = w.civil || w.secession;
        const backed = Object.entries(meta.backed || {}).filter(([id]) => g.countries[+id] && g.countries[+id].alive);
        const ourBack = backed.filter(([, b]) => b.side === mine).map(([id]) => esc(g.countries[+id].name));
        const theirBack = backed.filter(([, b]) => b.side === theirs).map(([id]) => esc(g.countries[+id].name));
        const stakes = w.civil
          ? `Decisive victory reunites ${esc(w.civil.origName)}; defeat ends your game. An exhausted stalemate peace divides the country in two.`
          : `Victory restores ${esc(w.secession.name)} to the union; negotiated peace leaves it independent.`;
        civilBanner = `<div class="cw-bar" title="Our strength ${sU.toFixed(0)} vs. Enemy ${sT.toFixed(0)}"><i style="width:${ourPct}%;background:${u0 ? u0.color : '#68a'}"></i><i style="width:${100 - ourPct}%;background:${t0 ? t0.color : '#a54'}"></i></div>
          <p class="small" style="margin:3px 0 6px">${stakes}</p>` +
          (backed.length ? `<div class="kv small"><span>Foreign backers</span><span>${ourBack.length ? `<span class="good">Us: ${ourBack.join(', ')}</span>` : ''}${ourBack.length && theirBack.length ? ' · ' : ''}${theirBack.length ? `<span class="bad">Enemy: ${theirBack.join(', ')}</span>` : ''}</span></div>` : '');
      }
      h += `<div class="card war-card${w.world ? ' world-war' : w.civil || w.secession ? ' civil-war' : ''}"><h3>⚔ ${esc(w.name)}${badge}</h3>
        <div class="small muted">Since ${gameDate(g, w.start)} · ${g.month - w.start} months${w.world ? ` · began as the ${esc(w.oldName)}. The great powers will settle it at a peace conference.` : ''}</div>
        ${civilBanner}
        <div class="kv"><span>Our side</span><span>${us.map(x => flagSVG(x, 18, 12) + ' ' + esc(x.name)).join(', ')}</span></div>
        <div class="kv"><span>Enemy</span><span>${them.map(x => flagSVG(x, 18, 12) + ' ' + esc(x.name)).join(', ')}</span></div>
        <div class="kv"><span>Occupied</span><span><span class="good">${g.world.provinces.filter(p => them.some(x => x.id === p.owner) && p.occ != null && us.some(x => x.id === p.occ)).length} enemy provinces</span> · <span class="bad">${g.world.provinces.filter(p => us.some(x => x.id === p.owner) && p.occ != null).length} of ours</span></span></div>
        <div class="kv"><span>Front</span><span>${frontSectors(g, w, w[mine]).length} sectors we can attack · ${frontSectors(g, w, w[theirs]).length} exposed</span></div>
        <div class="small" style="margin:6px 0 2px">Posture: ${Object.entries(POSTURES).map(([k, P]) => `<button class="${((w.posture && w.posture[c.id]) || 'balanced') === k ? 'active' : ''}" data-act="posture" data-war="${w.id}" data-p="${k}" title="${esc(P.desc)}">${P.name}</button>`).join(' ')}</div>
        <p class="small muted" style="margin:2px 0">Battles are fought province by province along the front. Hills and mountains favor the defender, half-surrounded provinces fall more easily, and land reached only by sea is hard to supply. Occupied land changes hands only at the peace.</p>
        <div class="kv"><span>Strength</span><span>${sU.toFixed(0)} vs ${sT.toFixed(0)}</span></div>
        <div class="kv"><span>Exhaustion</span><span>${Math.round(w['ex' + mine.toUpperCase()])} vs ${Math.round(w['ex' + theirs.toUpperCase()])}</span></div>
        <div class="kv"><span>War score</span><span class="${warScore(g, w, c.id) >= 0 ? 'good' : 'bad'}">${fmtSigned(warScore(g, w, c.id), 0)}</span></div>
        ${this.warRecordHtml(g, w, mine)}
        <button data-act="peace" data-war="${w.id}">Negotiate peace…</button></div>`;
    }
    h += this.pastWarsHtml(g, c);
    const ns = getNeighbors(g, c.id).map(id => g.countries[id]);
    h += `<h4>Neighbors</h4><table class="list"><tr><th>Nation</th><th>Gov</th><th>Strength</th><th>Rel.</th></tr>`;
    for (const n of ns.sort((a, b) => strength(b) - strength(a))) {
      const rel = relation(g, c.id, n.id);
      h += `<tr class="click" data-act="select" data-id="${n.id}"><td>${swatch(n)} ${esc(n.name)}${atWarWith(g, c.id, n.id) ? ' ⚔' : c.allies.includes(n.id) ? ' 🤝' : ''}</td><td>${govBadge(n.gov)}</td><td>${strength(n).toFixed(0)}</td><td class="${rel < 0 ? 'bad' : 'good'}">${Math.round(rel)}</td></tr>`;
    }
    return h + '</table>';
  },

  // The war screen (read-only): any war, ours or not, running or past (warfare.js records; game.pastWars).
  warScreenHtml(g, w, past) {
    const L = w.lost || { A: 0, B: 0 }, F = w.fought || { A: 0, B: 0 }, Wn = w.won || { A: 0, B: 0 };
    const people = n => fmtPop(Math.round(n || 0));
    const end = past ? w.end : g.month;
    let h = `<p class="small muted" style="margin-top:0">${gameDate(g, w.start)} to ${past ? gameDate(g, w.end) : 'today'} · ${end - w.start} months${w.world ? ' · a world war' : ''}${past ? ` · ended: ${esc(w.reason)}` : ''}</p>`;
    const side = (ids, K, label) => {
      const rows = ids.map(id => g.countries[id]).filter(Boolean).map(x => `<tr><td>${swatch(x)} ${esc(x.name)}${x.alive ? '' : ' <span class="muted">(gone)</span>'}</td><td>${w.dead && w.dead[x.id] != null ? people(w.dead[x.id]) : '—'}</td><td>${!past && x.alive ? fmtPop(x.army) : '—'}</td></tr>`).join('');
      return `<div><h4 style="margin:4px 0">${label}</h4><table class="list small"><tr><th>Nation</th><th>Dead</th><th>Army now</th></tr>${rows}</table>
        <div class="kv small"><span>Their dead</span><span class="bad">${people(L[K])}</span></div>
        <div class="kv small"><span>Their attacks</span><span>${Wn[K]} won of ${F[K]}</span></div></div>`;
    };
    h += `<div class="grid2">${side(w.a, 'A', 'The attackers')}${side(w.b, 'B', 'The defenders')}</div>`;
    h += `<div class="kv"><span>All the dead</span><span class="bad">${people(L.A + L.B)} in ${F.A + F.B} battles</span></div>`;
    const T = w.toll || [];
    if (T.length >= 2) h += lineChart([{ pts: T.map(r => [r[0], r[1]]), color: '#e2705f', label: 'The attackers\' dead' }, { pts: T.map(r => [r[0], r[2]]), color: '#9aa4b8', label: 'The defenders\' dead' }], { h: 130, zero: true, fmt: v => fmtPop(v) });
    const B = (w.battles || []).slice().reverse();
    if (!B.length) return h + '<p class="muted small">No battles yet.</p>';
    h += `<h4 style="margin:8px 0 2px">Battles${past ? ' (the last ten)' : ` (the last ${B.length})`}</h4><table class="list small"><tr><th>When</th><th>Where</th><th>Attacker</th><th>Defender</th><th>Losses</th><th>Result</th></tr>`;
    for (const b of B) {
      const p = g.world.provinces[b.p], at = g.countries[b.at], df = g.countries[b.df];
      const who = (x, gen) => `${x ? swatch(x) + ' ' + esc(x.name) : '?'}${gen ? ` <span class="muted">(${esc(gen)})</span>` : ''}`;
      h += `<tr><td>${gameDate(g, b.m)}</td><td>${esc(p ? p.name : '?')}</td><td>${who(at, b.gA)}</td><td>${who(df, b.gD)}</td><td>${people(b.deadA)} / ${people(b.deadD)}</td><td>${b.win ? 'Taken' : 'Held'}</td></tr>`;
    }
    return h + '</table><p class="small muted" style="margin:2px 0">Losses: attacker / defender. "Taken": the attacker won the province; "Held": the defender kept it.</p>';
  },

  // Past wars (game.pastWars): the last wars of the world, each opening its war screen.
  pastWarsHtml(g, c) {
    const PW = (g.pastWars || []).slice().reverse().slice(0, 12);
    if (!PW.length) return '';
    return `<div class="card"><h3>Past wars</h3><table class="list small"><tr><th>War</th><th>Years</th><th>Dead</th><th>Ended</th></tr>${PW.map(w => {
      const ours = w.a.includes(c.id) || w.b.includes(c.id);
      return `<tr class="click" data-act="warscreen" data-war="${w.id}" data-past="1"><td>${ours ? '★ ' : ''}${esc(w.name)}</td><td>${gameDate(g, w.start)} – ${gameDate(g, w.end)}</td><td>${fmtPop(Math.round(((w.lost && w.lost.A) || 0) + ((w.lost && w.lost.B) || 0)))}</td><td>${esc(w.reason)}</td></tr>`;
    }).join('')}</table><p class="small muted">★ wars we fought. Click a war for its record.</p></div>`;
  },

  // The record of a war (warfare.js): the dead on each side, a casualty chart and the latest battles.
  warRecordHtml(g, w, mine) {
    const K = mine.toUpperCase(), O = K === 'A' ? 'B' : 'A', L = w.lost || { A: 0, B: 0 }, F = w.fought || { A: 0, B: 0 }, Wn = w.won || { A: 0, B: 0 };
    const people = n => fmtPop(Math.round(n));
    let h = `<div class="kv"><span>Our dead</span><span class="bad">${people(L[K])}</span></div>
      <div class="kv"><span>Enemy dead</span><span>${people(L[O])}</span></div>
      <div class="kv"><span>Battles</span><span>${F[K] + F[O]} fought · our attacks won ${Wn[K]} of ${F[K]} · we held ${F[O] - Wn[O]} of ${F[O]}</span></div>`;
    const T = w.toll || [];
    if (T.length >= 2) {
      const i = mine === 'a' ? 1 : 2, j = mine === 'a' ? 2 : 1;
      h += lineChart([{ pts: T.map(r => [r[0], r[i]]), color: '#e2705f', label: 'Our dead' }, { pts: T.map(r => [r[0], r[j]]), color: '#9aa4b8', label: 'Enemy dead' }], { h: 110, zero: true, fmt: v => fmtPop(v) });
    }
    const B = (w.battles || []).slice(-6).reverse();
    if (B.length) {
      h += `<h4 style="margin:8px 0 2px">Latest battles</h4><table class="list small"><tr><th>When</th><th>Where</th><th>Attacker</th><th>Losses</th><th>Result</th></tr>`;
      for (const b of B) {
        const p = g.world.provinces[b.p], att = g.countries[b.at], weAttacked = b.side === K;
        const ourLoss = weAttacked ? b.deadA : b.deadD, theirLoss = weAttacked ? b.deadD : b.deadA;
        const ours = (weAttacked && b.win) || (!weAttacked && !b.win);
        const gen = b.gA ? ` <span class="muted">(${esc(b.gA)})</span>` : '';
        h += `<tr><td>${gameDate(g, b.m)}</td><td>${esc(p ? p.name : '?')}</td><td>${att ? swatch(att) + ' ' + esc(att.name) : '?'}${gen}</td><td>${people(ourLoss)} / ${people(theirLoss)}</td><td class="${ours ? 'good' : 'bad'}">${b.win ? 'Taken' : 'Held'}</td></tr>`;
      }
      h += `</table><p class="small muted" style="margin:2px 0">Losses: ours / theirs. "Taken" means the attacker won the province; "Held", the defender kept it.</p>`;
    }
    return h + `<div style="margin:4px 0"><button data-act="warscreen" data-war="${w.id}">War screen: every nation's dead and the whole battle log…</button></div>`;
  },

  viewDiplomacy(c, g) {
    // With the panel on the left (mapside.js), a nation opens there and this page keeps the list of all nations.
    const side = typeof MapSide !== 'undefined' && MapSide.enabled();
    const t = !side && this.selected != null ? g.countries[this.selected] : null;
    if (!t || t.id === c.id) {
      let h = (typeof diploWebCardHtml === 'function' ? diploWebCardHtml(g, c, { key: 'diplo', mode: 'focused', focusId: c.id }) : '') + this.realmHtml(c, g) + this.influenceHtml(g, c, c) + this.treatiesHtml(g, c, null) + `<div class="alert info">Click a nation on the map (or below) to open relations with it${side ? ' in the panel on the left' : ''}.</div><table class="list"><tr><th>Nation</th><th>Gov</th><th>Relations</th><th></th></tr>`;
      const others = g.countries.filter(x => x.alive && x.id !== c.id).sort((a, b) => relation(g, c.id, b.id) - relation(g, c.id, a.id));
      for (const o of others) {
        const rel = relation(g, c.id, o.id);
        const cw = (g.wars || []).find(w => (w.civil || w.secession) && (w.a.includes(o.id) || w.b.includes(o.id)));
        const tag = atWarWith(g, c.id, o.id) ? '⚔ war' : cw ? `<span class="bad">⚔ ${cw.civil ? 'civil war' : 'secession'}</span>` : o.overlord === c.id ? '♜ our ' + SUBJECT_TYPES[o.subjectType].name.toLowerCase() : c.overlord === o.id ? '♜ our overlord' : c.allies.includes(o.id) ? '🤝 ally' : c.trade.includes(o.id) ? '⇄ trade' : o.overlord != null ? `<span class="muted">${SUBJECT_TYPES[o.subjectType].name.toLowerCase()} of ${esc(g.countries[o.overlord].name)}</span>` : '';
        h += `<tr class="click" data-act="select" data-id="${o.id}"><td>${swatch(o)} ${esc(o.name)}</td><td>${govBadge(o.gov)}</td><td class="${rel < 0 ? 'bad' : 'good'}">${Math.round(rel)}</td><td class="small">${tag}</td></tr>`;
      }
      return h + '</table>';
    }
    return this.nationDetailHtml(c, g, t, false);
  },

  // Another nation as we see it: relations, strength, trade with us and the diplomatic actions. On the Diplomacy page
  // (side false) with a way back to the list; in the panel on the left (side true) on its own, under the province clicked.
  nationDetailHtml(c, g, t, side) {
    if (!t.alive) return `<div class="alert bad">The ${esc(t.name)} no longer exists.</div>${side ? '' : '<button data-act="select" data-id="-1">Back</button>'}`;
    const rel = relation(g, c.id, t.id);
    const status = [];
    if (atWarWith(g, c.id, t.id)) status.push('<span class="bad">⚔ At war</span>');
    const tCw = (g.wars || []).find(w => (w.civil || w.secession) && (w.a.includes(t.id) || w.b.includes(t.id)));
    if (tCw) status.push(`<span class="bad">⚔ Fighting the ${esc(tCw.name)}</span>`);
    if (c.allies.includes(t.id)) status.push('<span class="good">🤝 Allied</span>');
    if (c.trade.includes(t.id)) status.push('<span class="good">⇄ Trade agreement</span>');
    if (hasTruce(g, c.id, t.id)) status.push(`<span class="muted">Truce until ${gameDate(g, truceUntil(g, c.id, t.id))}</span>`);
    if (getNeighbors(g, c.id).includes(t.id)) status.push('<span class="muted">Neighbor</span>');
    if (t.overlord === c.id) status.push(`<span class="good">♜ Our ${SUBJECT_TYPES[t.subjectType].name.toLowerCase()}</span>`);
    else if (t.overlord != null) status.push(`<span class="warn">${SUBJECT_TYPES[t.subjectType].name} of ${esc(g.countries[t.overlord].name)}</span>`);
    if (c.overlord === t.id) status.push('<span class="warn">♜ Our overlord</span>');
    const tSubs = subjectsOf(g, t.id);
    if (tSubs.length) status.push(`<span class="muted">Overlord of ${tSubs.map(x => esc(x.name)).join(', ')}</span>`);
    let h = side ? '' : `<button data-act="select" data-id="-1" class="small" style="margin-bottom:8px">← All nations</button>`;
    if (!side && this.selProv != null && g.world.provinces[this.selProv] && g.world.provinces[this.selProv].owner === t.id) h += this.provinceCard(g.world.provinces[this.selProv], false);
    h += `<div class="card">${this.nationHeader(t)}${tCw ? (() => { const oppId = (tCw.a.includes(t.id) ? tCw.b : tCw.a)[0]; const opp = oppId != null ? g.countries[oppId] : null; const canSend = !tCw.a.includes(c.id) && !tCw.b.includes(c.id); return `<div class="alert warn small" style="margin-top:6px"><b>${esc(tCw.name)}:</b> fighting ${opp ? `<a href="#" data-act="select" data-id="${opp.id}">${esc(opp.name)}</a>` : 'rivals'} (war score ${fmtSigned(warScore(g, tCw, t.id), 0)}).${canSend ? ' You can send arms and funds below.' : ''}</div>`; })() : ''}${typeof kinNations === 'function' && g.families && kinNations(g, c, t) ? `<div class="small good" style="margin-top:4px">Kin: our peoples are both of the ${esc(g.families[g.cultures[c.culture].family].name)}.</div>` : ''}${(() => { const a = claimsOn(g, c, t.id), b = claimsOn(g, t, c.id); return a || b ? `<div class="alert warn small" style="margin-top:6px">${a ? `${a} province${a > 1 ? 's' : ''} of theirs are home to our people. ` : ''}${b ? `${b} of ours are home to theirs. ` : ''}Nationalists on both sides want borders redrawn.</div>` : ''; })()}${(() => { const cr = typeof crisisOf === 'function' ? crisisOf(g, t.id) : null; if (!cr) return ''; const b = crisisBrief(g, cr); return `<div class="alert warn small" style="margin-top:6px"><b>Crisis over ${esc(b.object)}:</b> ${esc(b.claimant)} (with ${b.a.length - 1} other${b.a.length === 2 ? '' : 's'}) against ${esc(b.protector)} (with ${b.b.length - 2} other${b.b.length === 3 ? '' : 's'}). Temperature ${b.heat} of 100, stage ${b.stage} of ${b.stages}.</div>`; })()}</div>`;
    h += `<div class="card">${bar('Relations with us', (rel + 100) / 2, { text: Math.round(rel), color: rel < -30 ? 'var(--bad)' : rel > 30 ? 'var(--good)' : 'var(--warn)' })}
      <div class="small">${status.join(' · ') || '<span class="muted">No agreements</span>'}</div>${this.dynastyLineHtml ? this.dynastyLineHtml(g, c, t) : ''}${this.memoryHtml(g, c, t)}${this.pairLoansHtml(g, c, t)}</div>`;
    h += this.warReasonsHtml(g, c, t);
    h += this.treatiesHtml(g, c, t);
    const ratio = strength(c) / Math.max(0.01, strength(t));
    h += `<div class="card grid2">
      <div class="kv"><span>Population</span><span>${fmtPop(t.pop)}</span></div>
      <div class="kv"><span>GDP</span><span>${fmtMoney(t.gdp)}</span></div>
      <div class="kv"><span>Stability</span><span style="color:${statColor(t.stability)}">${Math.round(t.stability)}</span></div>
      <div class="kv"><span>Approval</span><span>${Math.round(t.approval)}</span></div>
      <div class="kv"><span>Strength</span><span>${strength(t).toFixed(0)}</span></div>
      <div class="kv"><span>vs. ours</span><span class="${ratio >= 1 ? 'good' : 'bad'}">${ratio >= 1 ? 'We are ' + ratio.toFixed(1) + '× stronger' : 'They are ' + (1 / ratio).toFixed(1) + '× stronger'}</span></div>
      <div class="kv"><span>Allies</span><span>${t.allies.length ? t.allies.map(id => esc(g.countries[id].name)).join(', ') : 'none'}</span></div>
      <div class="kv"><span>Infamy</span><span class="${(t.infamy || 0) >= INFAMY.coalitionAt ? 'bad' : ''}">${Math.round(t.infamy || 0)}</span></div>
      <div class="kv"><span>Provinces</span><span>${t.provinceCount}</span></div>
    </div>
    <div class="card small">Their public is ${ideologyText(t.ideo)}.</div>`;
    if (typeof diploWebCardHtml === 'function') h += diploWebCardHtml(g, c, { key: 'diplo-target', mode: 'focused', focusId: t.id });
    h += this.influenceHtml(g, c, t);
    h += this.tradeWithHtml(c, g, t);
    if (t.overlord === c.id) {
      const T = SUBJECT_TYPES[t.subjectType];
      h += `<div class="card"><h3>♜ Our ${T.name}</h3><p class="small muted">${T.desc}</p>
        ${bar('Desire for independence', t.liberty, { invert: true, tip: 'Above 72, a subject may declare independence if it thinks it can win.' })}
        <div class="kv small"><span>Tribute to us</span><span>${fmtMoney(t.tributePaid || 0)}/mo</span></div>
        <div class="kv small"><span>Military spending</span><span class="${t.treaty && t.treaty.subject && t.treaty.broken ? 'bad' : ''}">${t.policy.military.toFixed(1)}% of GDP${t.treaty && t.treaty.subject ? (t.treaty.broken ? ' (limit torn up)' : ` (limit ${t.treaty.milCap}%)`) : ''}</span></div>
        ${(() => { const o = independenceOdds(g, t); return o.mine > o.need ? `<div class="alert ${t.liberty > 60 ? 'bad' : 'warn'} small">With the nations that hate us, they are strong enough to win their independence by force (${(o.mine / Math.max(1e-6, strength(c))).toFixed(1)}× our strength).</div>` : ''; })()}
        ${t.integration ? `<div class="kv small"><span>Integration</span><span>${Math.max(0, INTEGRATION_TIME - (g.month - t.integration.start))} months left</span></div>` : ''}</div>`;
    }
    h += `<div class="card"><h3>Actions</h3><div class="actions">`;
    for (const { a, reason } of diploActionList(g, c, t)) h += this.actionBtn(c, 'diplo', a, reason, `data-target="${t.id}"`);
    for (const { a, reason } of empireActionList(g, c, t)) h += this.actionBtn(c, 'empire', a, reason, `data-target="${t.id}"`);
    return h + '</div></div>';
  },

  // Why they would go to war with us, as our embassy reports it (waraims.js): each reason with what it weighs,
  // the reasons holding them back, and what stops them today.
  warReasonsHtml(g, c, t) {
    if (typeof warReasonsAgainst !== 'function' || atWarWith(g, c.id, t.id)) return '';
    const W = warReasonsAgainst(g, t, c);
    if (!W) return '';
    const R = W.reasons;
    const real = R.pro.filter(x => !WAR_PUSHERS[x.k]), push = R.pro.filter(x => WAR_PUSHERS[x.k]);
    if (!real.length && !push.length && !W.held.length) return '';
    const line = (x, cls) => `<div class="kv small"><span class="${cls}">${esc(x.label.charAt(0).toUpperCase() + x.label.slice(1))}</span><span class="${cls}">${cls === 'good' ? '−' + Math.round(x.w * 100) + '%' : '+' + x.w.toFixed(2)}</span></div>`;
    const yearly = 1 - Math.pow(1 - Math.min(0.99, W.p), RHYTHM.YEAR);
    const aim = W.aim && WAR_AIM_KINDS[W.aim.kind] ? WAR_AIM_KINDS[W.aim.kind].name : '';
    let h = `<div class="card"><h3>Why ${esc(t.name)} might go to war with us</h3>
      <p class="small muted" style="margin:2px 0 6px">What our embassy reports: their reasons for a war on us, who pushes for it at home, and what holds them back. Bad blood between our governments (relations ${Math.round(R.rel)}) multiplies the reasons by ${R.hostility.toFixed(1)}.</p>`;
    if (real.length) h += `<div class="small"><b>What they would want from us</b></div>` + real.map(x => line(x, 'bad')).join('');
    if (push.length) h += `<div class="small" style="margin-top:4px"><b>Who pushes at home</b></div>` + push.map(x => line(x, 'warn')).join('');
    if (R.con.length) h += `<div class="small" style="margin-top:4px"><b>What holds them back</b></div>` + R.con.map(x => line(x, 'good')).join('');
    h += W.held.length ? `<div class="small muted" style="margin-top:6px">They will not attack us now: ${esc(W.held.join('; '))}.</div>`
      : `<div class="small ${yearly > 0.1 ? 'bad' : 'warn'}" style="margin-top:6px">Nothing stops them now: about a ${Math.max(1, Math.round(yearly * 100))}% chance of war within a year${aim ? `, and their aim would be: ${esc(aim.toLowerCase())}` : ''}.</div>`;
    return h + '</div>';
  },

  // Peace treaties (treaties.js): ours with one nation (t), or every treaty in force that binds us or that we set
  // (t null). Each clause with how it stands: what is paid, delivered or short, how long it runs, and the buttons
  // to repudiate a treaty that binds us or forgive what a loser still owes us.
  treatiesHtml(g, c, t) {
    if (typeof treatiesInForce !== 'function') return '';
    const list = t ? treatiesBetween(g, c.id, t.id).filter(T => T.end == null || g.month - T.end < 10 * RHYTHM.YEAR) : treatiesInForce(g).filter(T => (T.by === c.id || T.on === c.id) && T.cl.some(cl => clauseOpen(g, cl)));
    if (!list.length) return '';
    const yrs = m => { const y = Math.max(0, m - g.month) / RHYTHM.YEAR; return y >= 1 ? `${Math.round(y)} year${Math.round(y) === 1 ? '' : 's'}` : `${Math.max(1, Math.round(m - g.month))} months`; };
    const state = cl => cl.x ? `<span class="bad">${cl.def ? 'in default' : 'torn up'} ${gameDate(g, cl.x)}</span>` : cl.done ? '<span class="muted">done</span>' : cl.until != null ? `${yrs(cl.until)} left` : '';
    let h = `<div class="card"><h3>${t ? 'Treaties between us' : 'Peace treaties in force'}</h3>`;
    for (const T of list.slice().reverse()) {
      const W = g.countries[T.by], L = g.countries[T.on], weBound = T.on === c.id;
      const head = `<b>${esc(treatyTitle(g, T))}</b> <span class="small muted">${T.how === 'capitulation' ? 'capitulation' : T.how === 'conference' ? 'peace conference' : 'peace'}${T.war ? ' · ' + esc(T.war) : ''}</span>`;
      const who = weBound ? `We are bound by it, to ${esc(W.name)}.` : T.by === c.id ? `${esc(L.name)} is bound by it, to us.` : `${esc(L.name)} is bound to ${esc(W.name)}.`;
      const end = T.end != null ? (T.kept ? ' <span class="good">Carried out.</span>' : T.voided ? ' <span class="bad">Voided by war.</span>' : T.forgiven ? ' <span class="good">Forgiven.</span>' : T.broken ? ' <span class="bad">Broken.</span>' : ' <span class="muted">Ended.</span>') : '';
      h += `<div style="margin:6px 0 8px">${head}<div class="small">${who}${end}</div>`;
      for (const cl of T.cl) {
        let what = '';
        if (cl.k === 'cede') what = cl.p.map(id => esc(g.world.provinces[id] ? g.world.provinces[id].name : '?')).join(', ');
        else if (cl.k === 'money') { const r = (g.reparations || []).find(x => x.tr === T.id); what = `${fmtMoney(cl.a)}/mo${r && r.due ? ` · ${pct(Math.min(1, (r.got || 0) / Math.max(1e-9, r.due)))} of it found abroad` : ''}`; }
        else if (cl.k === 'goods') what = `${goodIcon(cl.g, 13)} ${fmtPop(cl.q)} ${esc(GOODS[cl.g].name.toLowerCase())} a month · ${fmtPop(cl.sent)} delivered${cl.short > cl.q * 0.05 ? `, <span class="warn">${fmtPop(cl.short)} short</span>` : ''}`;
        else if (cl.k === 'ports') what = `${esc(W.name)}'s goods enter ${esc(L.name)} free of duty`;
        else if (cl.k === 'dmz') what = `${cl.p.length} province${cl.p.length > 1 ? 's' : ''}: ${cl.p.slice(0, 4).map(id => esc(g.world.provinces[id] ? g.world.provinces[id].name : '?')).join(', ')}${cl.p.length > 4 ? '…' : ''} <span class="muted">(defended at half strength when war comes, until troops march in)</span>`;
        else if (cl.k === 'disarm') what = `military spending at most ${cl.cap}% of GDP`;
        else if (cl.k === 'regime') what = `a ${esc(GOVS[cl.gov] ? GOVS[cl.gov].name : cl.gov)} imposed`;
        else if (cl.k === 'subject') what = esc(SUBJECT_TYPES[cl.type] ? SUBJECT_TYPES[cl.type].name.toLowerCase() : 'subject');
        h += `<div class="kv small"><span>${TREATY_CLAUSE_NAMES[cl.k] || cl.k}: ${what}</span><span>${state(cl)}</span></div>`;
      }
      if (T.end == null && treatyHasBurdens(g, T)) {
        if (weBound) h += `<button class="small" data-act="treaty" data-a="repudiate" data-id="${T.id}" title="Stop paying, put duties back on their goods and march troops into the border. Infamy +${TREATY.BREAK_INFAMY}, relations −${TREATY.BREAK_REL}, and they remember it.">Repudiate the treaty</button>`;
        else if (T.by === c.id && T.cl.some(cl => (cl.k === 'money' || cl.k === 'goods') && clauseOpen(g, cl))) h += `<button class="small" data-act="treaty" data-a="forgive" data-id="${T.id}" title="End the reparations they still owe us. Relations +${TREATY.FORGIVE_REL}, and they remember it.">Forgive the reparations</button>`;
      }
      h += '</div>';
    }
    return h + `<p class="small muted" style="margin:0">A loser tears up a treaty when the victors look too weak to make it keep its word, more readily the more it costs; a treaty carried out to the end builds trust. A war between the two voids it.</p></div>`;
  },

  // Spheres of influence (spheres.js): whose sphere a nation is in, the powers with a hold on it and the ties behind
  // each, and the nations in its own sphere. With t = c, our own standing.
  influenceHtml(g, c, t) {
    if (typeof influencesOver !== 'function') return '';
    const own = t.id === c.id, rec = sphereRecord(g, t.id), cl = sphereOf(g, t.id), gp = isGreatPower(g, t.id);
    const yr = m => g.startYear + Math.floor(Math.max(0, m) / RHYTHM.YEAR);
    const since = g.spheres && g.spheres.gpSince ? g.spheres.gpSince[t.id] : null;
    let h = `<div class="card"><h3>Spheres of influence</h3><p class="small">`;
    h += gp ? `<b style="color:var(--gold)">★ ${own ? 'We are' : 'A'} great power</b>${since != null ? ` since ${yr(since)}` : ''}. ` : '';
    h += rec ? `${own ? 'We are' : 'They are'} in the sphere of <a href="#" data-act="select" data-id="${rec.by}">${esc(g.countries[rec.by].name)}</a>${rec.formal ? ` as its ${SUBJECT_TYPES[t.subjectType] ? SUBJECT_TYPES[t.subjectType].name.toLowerCase() : 'subject'}` : ` since ${yr(rec.since)}`}${rec.weak ? ' <span class="warn">(slipping away)</span>' : ''}.`
      : `${own ? 'We are' : 'They are'} in no power's sphere.`;
    h += '</p>';
    if (cl.length) h += `<div class="small">In ${own ? 'our' : 'their'} sphere: ${cl.map(id => `<a href="#" data-act="select" data-id="${id}">${esc(g.countries[id].name)}</a>`).join(', ')}</div>`;
    if (!rec || !rec.formal) {
      const list = influencesOver(g, t.id);
      if (list.length) {
        h += `<table class="list small" style="margin-top:6px"><tr><th>Hold on ${own ? 'us' : 'them'}</th><th>Influence</th><th>Ties</th></tr>`;
        for (const x of list.slice(0, 4)) h += `<tr class="click" data-act="select" data-id="${x.id}"><td>${swatch(g.countries[x.id])} ${esc(g.countries[x.id].name)}${x.id === c.id ? ' <span class="muted">(us)</span>' : ''}</td><td>${Math.round(x.inf.total)}</td><td class="muted">${esc(sphereBreakdownText(x.inf))}</td></tr>`;
        h += '</table>';
      }
      if (!own) {
        const mine = list.find(x => x.id === c.id);
        if (!mine && c.gdp > t.gdp) h += `<div class="small muted">We hold no sway over them yet.</div>`;
      }
    }
    h += `<p class="small muted">Influence comes from what a nation owes a power, how much of its trade goes there (and to the market it leads), alliances, pacts and treaties, how alike their governments are, kinship and what the two remember of each other, counted in full only from an economy well above its own. A power whose influence clearly leads holds the nation in its sphere: it leans toward its patron in war, takes in its ideas and asks it first for loans. Lending, trading, allying and helping build influence; wars and slights spend it.</p>`;
    return h + '</div>';
  },

  // Loans between our two states and their conditions (loanterms.js).
  pairLoansHtml(g, c, t) {
    if (typeof loansOwedBy !== 'function') return '';
    const owe = loansOwedBy(g, c.id).filter(r => r.to === t.id).map(r => ['We owe them', loanLine(g, r, 'owe')]);
    const owed = loansOwedTo(g, c.id).filter(r => r.from === t.id).map(r => ['They owe us', loanLine(g, r, 'owed')]);
    const all = owe.concat(owed);
    if (!all.length) return '';
    return `<div class="small" style="margin-top:6px" title="Loans between our states, repaid in foreign currency over five years. A loan's conditions hold while it runs; a year in arrears is a default, and the lender decides what to do about it.">
      <b>Loans</b>: ${all.map(([w, x]) => `${w} <b>${fmtMoney(x.owed)}</b> <span class="${/arrears|default|receivership|called/.test(x.terms) ? 'bad' : 'muted'}">(${esc(x.terms)})</span>`).join(' · ')}</div>`;
  },

  // What lies between us and them (diplomatic memory, chronicle.js): the acts still remembered, largest first.
  memoryHtml(g, c, t) {
    if (typeof memoryItems !== 'function') return '';
    const items = memoryItems(g, c.id, t.id);
    if (!items.length) return '';
    const total = memoryRelation(g, c.id, t.id);
    const who = it => it.by === c.id ? 'by us' : it.by === t.id ? 'by them' : '';
    const li = items.slice(0, 5).map(it => `<span class="${it.pts < 0 ? 'bad' : 'good'}">${esc(it.label)}${who(it) ? ' ' + who(it) : ''} (${g.startYear + Math.floor(it.m / RHYTHM.YEAR)}): ${fmtSigned(it.pts, 0)}</span>`).join(' · ');
    return `<div class="small" style="margin-top:6px" title="What our nations did to each other is remembered: it moves where relations settle, by at most ${DIPLO_MEMORY.CAP} points either way. Grudges and trust fade with the years; slights between governments fade twice as fast once either nation has a new leader.">
      <b>Remembered</b> (${fmtSigned(total, 0)} to where relations settle): ${li}${items.length > 5 ? ` <span class="muted">and ${items.length - 5} more</span>` : ''}</div>`;
  },

  realmHtml(c, g) {
    let h = '';
    const O = overlordOf(g, c);
    if (O) {
      const T = SUBJECT_TYPES[c.subjectType];
      h += `<div class="card"><h3>♜ We are a ${T.name.toLowerCase()} of the ${esc(formalName(O))}</h3><p class="small muted">${T.desc}</p>
        ${bar('Our desire for independence', c.liberty, { color: 'var(--accent2)' })}
        <div class="kv small"><span>Tribute we pay</span><span class="bad">${fmtMoney(c.tributePaid || 0)}/mo</span></div>
        ${c.integration ? `<div class="alert bad small">Our overlord is integrating us: ${Math.max(0, INTEGRATION_TIME - (g.month - c.integration.start))} months until we cease to exist. Raise our desire for independence above 75 to stop it, or declare independence.</div>` : ''}
        <button data-act="select" data-id="${O.id}">Open relations with ${esc(O.name)} →</button></div>`;
    }
    const subs = subjectsOf(g, c.id);
    const groups = releasableGroups(g, c);
    if (!subs.length && !groups.length) return h;
    h += `<div class="card"><h3>♜ Our realm</h3>`;
    if (subs.length) {
      h += `<table class="list"><tr><th>Subject</th><th>Type</th><th>Liberty</th><th>Strength</th><th>Tribute</th></tr>`;
      for (const s of subs) h += `<tr class="click" data-act="select" data-id="${s.id}"><td>${swatch(s)} ${esc(s.name)}${s.integration ? ' <span class="small muted">(integrating)</span>' : ''}</td><td>${SUBJECT_TYPES[s.subjectType].name}</td><td class="${s.liberty > 60 ? 'bad' : s.liberty > 40 ? 'warn' : 'good'}">${Math.round(s.liberty)}</td><td class="${strength(s) > strength(c) * 0.5 ? 'warn' : ''}" title="Their strength against ours">${Math.round(strength(s) / Math.max(1e-6, strength(c)) * 100)}%</td><td>${fmtMoney(s.tributePaid || 0)}</td></tr>`;
      h += '</table>';
    }
    if (groups.length) {
      h += `<h4>Land that belongs to others</h4><p class="small muted">Conquered provinces whose people look to another nation. Releasing them lowers our infamy and ends their unrest; fallen nations can be restored, as independents or as our subjects.</p>`;
      for (const gr of groups) {
        const N = gr.owner;
        h += `<div class="kv small" style="align-items:center"><span>${swatch(N)} ${gr.provs.length} province${gr.provs.length > 1 ? 's' : ''} of ${esc(N.name)}${N.alive ? '' : ' <span class="muted">(fallen)</span>'}</span>
          <span><button class="small" data-act="release" data-core="${N.id}">${N.alive ? 'Return' : 'Restore…'}</button></span></div>`;
      }
    }
    return h + '</div>';
  },

  viewBlocs(c, g) {
    const blocs = g.blocs || [];
    const mine = blocs.filter(b => b.members.includes(c.id));
    const others = blocs.filter(b => !b.members.includes(c.id));
    let h = (typeof diploWebCardHtml === 'function' ? diploWebCardHtml(g, c, { key: 'blocs', mode: 'world', focusId: c.id }) : '') + `<div class="card small"><p>Blocs bind nations together. <b>Military pacts</b> defend every member. <b>Free-trade zones</b> and <b>customs unions</b> form a shared market that trades tariff-free before the world market; customs unions also share one external tariff set by the leader. <b>Confederations</b> do both, with a council. A nation can belong to one military and one economic bloc.</p></div>`;
    for (const b of mine) {
      const T = BLOC_TYPES[b.type], lead = b.leader === c.id;
      const candidates = g.countries.filter(o => o.alive && !b.members.includes(o.id) && !canJoin(g, o, b.type)).sort((x, y) => relation(g, c.id, y.id) - relation(g, c.id, x.id));
      h += `<div class="card bloc" style="border-left:4px solid rgb(${b.color.join(',')})"><h3>${T.icon} ${esc(b.name)}</h3>
        <div class="small muted">${T.name} · founded ${gameDate(g, b.founded)} · led by ${esc(g.countries[b.leader].name)}${lead ? ' (us)' : ''}</div>
        <p class="small">${T.desc}</p>
        <table class="list"><tr><th>Member</th><th>Gov</th><th>Strength</th><th>Rel.</th><th></th></tr>${b.members.map(m => { const o = g.countries[m]; return `<tr><td>${swatch(o)} ${esc(o.name)}${m === b.leader ? ' ★' : ''}</td><td>${govBadge(o.gov)}</td><td>${strength(o).toFixed(0)}</td><td>${m === c.id ? '' : Math.round(relation(g, c.id, m))}</td><td>${lead && m !== c.id ? this.compactActionBtn(c, 'bloc', BLOC_ACTIONS.expel, blocActionCheck(g, c, 'expel', { bloc: b, targetId: m }), `data-bloc="${b.id}" data-target="${m}"`, { cls: 'small', showCost: false }) : ''}</td></tr>`; }).join('')}</table>`;
      if (T.economic) {
        let ex = 0, im = 0;
        for (const k of GOOD_KEYS) { ex += (c.econ.blocEx ? c.econ.blocEx[k] : 0) * c.econ.prices[k]; im += (c.econ.blocIm ? c.econ.blocIm[k] : 0) * c.econ.prices[k]; }
        h += `<div class="kv small" style="margin-top:6px"><span>Our trade inside the bloc</span><span>exports ${fmtMoney(ex / 1e6)} · imports ${fmtMoney(im / 1e6)} /mo</span></div>`;
      }
      if (b.type === 'customs' || b.type === 'confederation') {
        h += lead ? `<div class="slider-row"><label><span>Common external tariff</span><b id="bt-${b.id}">${pct(b.tariff)}</b></label><input type="range" data-bloctariff="${b.id}" min="0" max="0.5" step="0.01" value="${b.tariff}"><small>Applies to every member's imports from outside the bloc.</small></div>`
          : `<div class="kv small"><span>Common external tariff</span><span>${pct(b.tariff)} (set by ${esc(g.countries[b.leader].name)})</span></div>`;
      }
      h += `<div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap;align-items:center">`;
      if (lead && candidates.length) h += `<select id="invite-${b.id}">${candidates.map(o => { const v = memberVote(g, b, o.id); return `<option value="${o.id}">${esc(o.name)} (rel ${Math.round(relation(g, c.id, o.id))}, ${v.passed ? `${pct(inviteChance(g, b, o.id))} to join` : `members vote no, ${v.yes} of ${v.total}`})</option>`; }).join('')}</select>${this.compactActionBtn(c, 'bloc', BLOC_ACTIONS.invite, blocActionCheck(g, c, 'invite', { bloc: b }), `data-bloc="${b.id}"`, { cls: 'small', showCost: false })}`;
      if (b.type === 'confederation' && lead) h += this.compactActionBtn(c, 'federal', FEDERAL_ACTIONS.federate, federalActionCheck(g, c, 'federate', b), `data-bloc="${b.id}"`, { cls: 'small gold', showCost: false });
      h += `${this.compactActionBtn(c, 'bloc', BLOC_ACTIONS.leave, blocActionCheck(g, c, 'leave', b), `data-bloc="${b.id}"`, { cls: 'small', showCost: false })}</div></div>`;
    }
    if (others.length) {
      h += `<div class="card"><h3>Other blocs</h3><table class="list"><tr><th>Bloc</th><th>Members</th><th></th></tr>`;
      for (const b of others) {
        h += `<tr><td><span class="swatch" style="background:rgb(${b.color.join(',')})"></span> ${BLOC_TYPES[b.type].icon} ${esc(b.name)}<div class="small muted">${BLOC_TYPES[b.type].name}, led by ${esc(g.countries[b.leader].name)}</div></td><td class="small">${b.members.map(m => esc(g.countries[m].name)).join(', ')}</td>
          <td>${this.compactActionBtn(c, 'bloc', BLOC_ACTIONS.apply, blocActionCheck(g, c, 'apply', b), `data-bloc="${b.id}"`, { cls: 'small', showCost: false })}</td></tr>`;
      }
      h += '</table></div>';
    }
    h += `<div class="card"><h3>Found a bloc</h3><p class="small muted">Choose a founding partner; they decide based on relations, shared politics, the threats they face and what the bloc offers them. Every nation founds blocs this way, so AI partners turn each other down too. The chance each would accept is shown beside its name.</p>`;
    const partners = g.countries.filter(o => o.alive && o.id !== c.id && o.overlord == null).sort((x, y) => relation(g, c.id, y.id) - relation(g, c.id, x.id));
    for (const k of BLOC_KEYS) {
      const T = BLOC_TYPES[k], why = canJoin(g, c, k), t = { type: k };
      h += `<div class="person" style="align-items:center"><div class="pinfo"><b>${T.icon} ${T.name}</b><div class="small muted">${T.desc}</div>${why ? `<div class="small bad">${why}</div>` : ''}</div>
        <div class="pact">${why ? '' : `<select id="found-partner-${k}">${partners.filter(o => !canJoin(g, o, k)).map(o => `<option value="${o.id}">${esc(o.name)} (rel ${Math.round(relation(g, c.id, o.id))}, ${pct(foundingChance(g, o, c.id, k))} to accept)</option>`).join('')}</select>`}
        ${this.compactActionBtn(c, 'bloc', BLOC_ACTIONS.found, blocActionCheck(g, c, 'found', t), `data-type="${k}"`, { cls: 'small', target: t })}</div></div>`;
    }
    return h + '</div>';
  },

  provinceCard(p, own) {
    const g = App.game, c = g.countries[p.owner];
    if (!c) return this.unclaimedProvinceCard(p);
    const occ = occupationFactor(g, p);
    const status = [];
    if (p.id === c.capital) status.push('<span class="warn">★ capital</span>');
    if (occ > 0) status.push(`<span class="bad">occupied (${Math.round(occ * OCCUPATION_MONTHS)} months left)</span>`);
    else if (p.core !== undefined && p.core !== p.owner) status.push(p.core >= 0 && g.countries[p.core] ? (g.countries[p.core].unborn ? `<span class="warn">non-core: the land of the ${esc(g.countries[p.core].adj)} people, who have no state yet</span>` : `<span class="warn">non-core: belongs to ${esc(g.countries[p.core].name)}</span>`) : '<span class="warn">newly settled land</span>');
    if (p.state != null && c.federal) status.push('<span class="muted">federal state</span>');
    if (c.colonies && c.colonies.gar && c.colonies.gar[p.id]) status.push(`<span class="warn">colony, claimed ${gameDate(g, c.colonies.gar[p.id].m)}</span>`);
    const D = designationOf(p);
    if (D) status.push(`<span class="good">${D.name}</span>`);
    const classes = POP_KEYS.filter(t => p.pops[t] >= 1).sort((a, b) => p.pops[b] - p.pops[a]).slice(0, 5)
      .map(t => `${POP_TYPES[t].name} ${pct(p.pops[t] / Math.max(1, p.pop))} <span class="muted">(SoL ${Math.round(p.sol[t] || 0)})</span>`).join(' · ');
    let h = `<div class="card prov-card"><div style="display:flex;justify-content:space-between;align-items:baseline"><h3>📍 ${esc(p.name)}</h3><button class="small" data-act="closeprov">✕</button></div>
      <div class="small">${status.join(' · ') || '<span class="muted">Core province</span>'}</div>
      <div class="grid2 small" style="margin-top:6px">
        <div class="kv"><span>Population</span><span>${fmtPop(p.pop)}</span></div>
        ${typeof carryingCapacityOf === 'function' ? (() => { const cap = carryingCapacityOf(p, c), l = cap > 0 && Number.isFinite(cap) ? p.pop / cap : 0; return `<div class="kv" title="Sustainable province capacity from arable land, pasture, fisheries, territory, industry, and farm tech"><span>Carrying capacity</span><span class="${l > 0.9 ? 'bad' : l > 0.75 ? 'warn' : ''}">${fmtPop(cap)} <small class="muted">(${pct(l)})</small></span></div>`; })() : ''}
        <div class="kv"><span>Living standard</span><span>${provinceSol(p).toFixed(0)}</span></div>
        <div class="kv" title="The nation's unrest, as this province's own causes raise or lower it. Main causes here: ${esc((p._unrestWhy || []).map(x => x[0].toLowerCase()).join(', ') || 'none')}"><span>Unrest</span><span style="color:${statColor(provinceUnrest(g, p), true)}">${Math.round(provinceUnrest(g, p))} <small class="muted">(×${(p.unrestRel == null ? 1 : p.unrestRel).toFixed(2)} the nation)</small></span></div>
        <div class="kv"${p.sch && p.sch.q != null ? ` title="${esc(`Children of school age taught here: ${pct(p.sch.q)} (state schools ${pct(p.sch.qs || 0)}, church schools ${pct(p.sch.qc || 0)}, private schools ${pct(p.sch.qv || 0)}). Literacy follows them as they grow up.`)}"` : ''}><span>Literacy</span><span>${pct(p.lit)}${p.sch && p.sch.q != null ? ` <span class="muted">· ${pct(p.sch.q)} of children taught</span>` : ''}</span></div>
        <div class="kv"><span>Factory workforce</span><span>${pct(provinceIndustry(p))}</span></div>
      </div>
      ${typeof provinceEconHtml === 'function' ? provinceEconHtml(p) : ''}
      <div class="small" style="margin-top:4px">${classes}</div>
      ${p.harvest ? `<div class="small bad" style="margin-top:4px">Bad harvest (${esc(p.harvest.cause)}): farms and peasant plots grow ${pct(p.harvest.loss)} less for ${Math.max(1, Math.round(p.harvest.months))} more month${Math.round(p.harvest.months) === 1 ? '' : 's'}, until the next harvest.</div>` : ''}
      ${p.famine ? `<div class="small bad" style="margin-top:4px"><b>Famine</b> since ${gameDate(g, p.famine.since)}: ${fmtPop(p.famine.dead)} dead so far. The poor get ${pct(typeof poorFood === 'function' ? poorFood(p) : 1)} of their basic food.</div>` : (p.hunger || 0) > 0.05 ? `<div class="small warn" style="margin-top:4px">The poor go hungry: they get ${pct(typeof poorFood === 'function' ? poorFood(p) : 1)} of their basic food, and hunger stands at ${Math.round(p.hunger / (typeof FAMINE !== 'undefined' ? FAMINE.AT : 1) * 100)}% of the famine line.</div>` : ''}
      ${!p.famine && p.famScar ? `<div class="small warn" style="margin-top:4px">Recovering from famine: the weakened survivors produce ${pct(1 - famineFactor(p, false))} less, its farms ${pct(1 - famineFactor(p, true))} less; the scar fades by half in about two and a half years.</div>` : ''}
      ${p.refugees ? (() => { const R = Object.entries(p.refugees).filter(([, r]) => r[0] >= 50), n = R.reduce((s, [, r]) => s + r[0], 0); if (!R.length) return ''; const from = [...new Set(R.map(([, r]) => r[1]).filter(id => id >= 0 && g.countries[id]))].map(id => esc(g.countries[id].name)).join(', '); return `<div class="small" style="margin-top:4px">Shelters ${fmtPop(n)} refugees${from ? ` from ${from}` : ''} (${pct(n / Math.max(1, p.pop), 1)} of its people).</div>`; })() : ''}
      ${p.housing ? `<div class="small" style="margin-top:4px"><span class="muted">City:</span> ${fmtPop(urbanPop(p))} · housing ${pct(Math.min(9.99, p.occupancy || 0))} full${(p.rentExcess || 0) > 0.005 ? ` · <span class="warn">rents +${pct(p.rentExcess, 1)}</span>` : ''}${(p.slum || 0) > 0.01 ? ` · <span class="bad">${pct(p.slum)} in slums</span>` : ''}</div>` : ''}
      ${p.cult ? `<div class="small" style="margin-top:4px"><span class="muted">Peoples:</span> ${Object.entries(p.cult).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${esc(cultureName(g, +k))} ${pct(v)}`).join(' · ')}<br><span class="muted">Faiths:</span> ${Object.entries(p.rel || {}).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${esc(faithName(g, +k).replace(/^the /, 'The '))} ${pct(v)}`).join(' · ')}${(p.grievance || 0) > 0.05 ? ` · <span class="bad">grievance ${Math.round(p.grievance * 100)}</span>` : ''}</div>` : ''}
      <div class="small muted" style="margin-top:4px">${p.buildings.length ? p.buildings.slice().sort((a, b) => b.level - a.level).map(b => `${esc(BUILDINGS[b.t].name)} ${b.level}`).join(', ') : 'No buildings'}</div>
      <div class="small muted">Resources: ${Object.entries(p.res || {}).filter(([, v]) => v > 0).map(([k, v]) => `${RES_INFO[k]} ${v}`).join(', ') || 'none'}</div>`;
    if (typeof lineOffer === 'function') h += this.linesHtml(g, c, p, own);
    if (c.colonies) h += this.colonyHtml(g, c, p, own);
    if (own) {
      h += `<h4>Administration</h4><div class="actions">`;
      for (const { a, reason } of designationActionList(g, c, p)) {
        h += this.actionBtn(c, 'designate', a, reason, `data-prov="${p.id}"`, { idAttr: `data-key="${a.id}"`, hideWhy: p.designation === a.id });
      }
      h += '</div>';
      if (p.designation) h += `<button class="small" data-act="designate" data-prov="${p.id}" style="margin-top:6px">Return to ordinary administration</button>`;
    }
    return h + '</div>';
  },

  // Land no nation holds yet (owner -1): who lives there, what lies in the ground, and the lie of the land.
  unclaimedProvinceCard(p) {
    const g = App.game;
    if (typeof ensurePeoples === 'function') ensurePeoples(g);
    const top = (o, name) => Object.entries(o || {}).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${esc(name(g, +k).replace(/^the /, 'The '))} ${pct(v)}`).join(' · ');
    const stateless = Object.keys(p.cult || {}).some(k => g.cultures[+k] && g.cultures[+k].homeland === -1);
    const rough = p.rough || 0;
    return `<div class="card prov-card prov-unclaimed"><div style="display:flex;justify-content:space-between;align-items:baseline"><h3>📍 ${esc(p.name)}</h3><button class="small" data-act="closeprov">✕</button></div>
      <div class="small"><span class="swatch" style="background:rgb(${UNCLAIMED_RGB.join(',')})"></span> <b>Unclaimed land</b></div>
      <div class="grid2 small" style="margin-top:6px">
        <div class="kv"><span>Population</span><span>${fmtPop(p.pop)}</span></div>
        <div class="kv"><span>Terrain</span><span>${rough > 0.55 ? 'Mountains' : rough > 0.3 ? 'Hills' : 'Lowlands'}${p.coastal ? ', coast' : ''}</span></div>
      </div>
      ${p.cult ? `<div class="small" style="margin-top:4px"><span class="muted">Peoples:</span> ${top(p.cult, cultureName) || 'none'}<br><span class="muted">Faiths:</span> ${top(p.rel, faithName) || 'none'}</div>` : ''}
      <div class="small muted" style="margin-top:4px">Resources: ${Object.entries(p.res || {}).filter(([, v]) => v > 0).map(([k, v]) => `${RES_INFO[k]} ${v}`).join(', ') || 'none'}</div>
      <div class="small" style="margin-top:6px">No nation holds this land yet, and nothing has been built here${stateless ? '. Its people have no state of their own anywhere' : ''}.</div>
      ${typeof expeditionPlan === 'function' ? this.expeditionHtml(g, p) : ''}
    </div>`;
  },

  // Claiming unclaimed land (colonize.js): the expeditions on their way here, and what ours would take and face.
  expeditionHtml(g, p) {
    const c = g.countries[g.player];
    const fmtN = n => Math.round(n).toLocaleString('en-US');
    let h = '';
    const coming = g.countries.filter(o => o.alive && o.colonies && (o.colonies.exp || []).some(e => e.prov === p.id));
    for (const o of coming) {
      const e = o.colonies.exp.find(x => x.prov === p.id);
      h += `<div class="small ${o.id === g.player ? 'good' : 'warn'}" style="margin-top:4px">⚑ ${o.id === g.player ? 'Our' : esc(o.name) + "'s"} expedition of ${fmtN(e.men)} men ${e.left > 0 ? `is ${e.left} month${e.left === 1 ? '' : 's'} away${e.by === 'sea' ? ' by sea' : ''}` : `is fighting for a foothold: ${fmtN(e.lost)} of its men and ${fmtN(e.killed + e.civilians)} of the people dead so far`}.</div>`;
    }
    if (!c || !c.alive) return h;
    const why = expeditionBlocked(g, c, p);
    h += `<h4 title="An expedition is soldiers of our army, with provisions, cloth, arms and fuel for every man and month, and ships for a voyage, bought from our markets. Some die on the way. The people here fight with what they have; our soldiers fight with our technology and arms. If the landing succeeds the land is ours, the survivors stay as its garrison, and the people here become our subjects. Their kin, if they have a state, will remember it.">Send an expedition</h4>`;
    if (why) return h + `<div class="small muted">${esc(why)}</div>`;
    const plans = ['light', 'strong'].map(k => expeditionPlan(g, c, p, k));
    const P0 = plans[0];
    h += `<div class="small">${P0.route.by === 'sea' ? `By sea from ${esc(g.world.provinces[P0.route.from].name)}, about ${P0.route.d.toFixed(1)} provinces' sailing` : `Overland from ${esc(g.world.provinces[P0.route.from].name)}`}: ${P0.travel} months on the way, then up to ${COLONIZE.MONTHS.landing} months to take the land. About ${pct(P0.journey)} of the men will die on the way. The people here could put some ${fmtN(P0.warriors)} warriors in the field, perhaps more, perhaps fewer; their fight will kill many who never take up arms.</div>`;
    for (const pl of plans) {
      const goods = Object.entries(pl.goods).map(([gk, q]) => `${GOODS[gk].name.toLowerCase()} ${q < 10 ? q.toFixed(1) : Math.round(q)}`).join(', ');
      const tip = `Paid now from the state investment fund, then the treasury, and bought from our markets as the expedition goes: ${goods}. The men are soldiers of our army: while they are away our army at home is weaker (${fmtN(pl.atHome)} men at home now).`;
      const bad = pl.tooMany ? `more than a third of the ${fmtN(pl.atHome)} men at home` : '';
      h += `<div style="margin:3px 0"><button class="small" data-act="expedition" data-prov="${p.id}" data-size="${pl.size}" title="${esc(tip)}"${bad ? ' disabled' : ''}>${pl.size === 'strong' ? 'A strong column' : 'A light expedition'} · ${fmtN(pl.men)} men · ${fmtMoney(pl.cost / 1e6)}</button> <span class="small ${pl.odds < 1.3 ? 'bad' : pl.odds < 2 ? 'warn' : 'muted'}">${pl.odds < 1.3 ? 'it could be driven out' : pl.odds < 2 ? 'a hard fight' : 'should prevail'} (${pl.odds.toFixed(1)}× their strength)</span>${bad ? ` <span class="small bad">${bad}</span>` : ''}</div>`;
    }
    if (P0.rivals.length) h += `<div class="small warn">${P0.rivals.map(id => esc(g.countries[id].name)).join(', ')} already sent men here: whoever arrives second finds the other's flag, and a dispute.</div>`;
    return h;
  },

  // A province claimed by expedition (colonize.js): its garrison, what the taking of it cost, and the people
  // already there (step 3): how many would fight and why, a rising if there is one, and the answers we have.
  colonyHtml(g, c, p, own) {
    const G = c && c.colonies && c.colonies.gar && c.colonies.gar[p.id];
    if (!G) return '';
    const fmtN = n => Math.round(n).toLocaleString('en-US');
    let h = `<h4 title="Soldiers of the army stationed here: they raise the state's control, fight the raids of the people who resist, and die of fever. Their supplies cost the treasury every month, more across the sea. While here they are not at home.">Colony</h4><div class="small">Claimed in ${gameDate(g, G.m)}. ${fmtN(G.killed)} of its people have been killed in the taking and holding of it${G.fled >= 1 ? `, ${fmtN(G.fled)} have fled` : ''}, and ${fmtN(G.lost)} of ${own ? 'our' : 'the'} soldiers have died here.</div>`;
    if (typeof colonyState !== 'function') return h;
    const S = colonyState(g, c, p, G), N = colonyStateOf(g, c, p, G), R = G.rising;
    const people = S.cu != null ? cultureName(g, S.cu) : 'native';
    const why = [`their grievance under ${own ? 'our' : 'its'} ${esc(((LAW_CATS.citizenship.opts[(c.laws || {}).citizenship] || {}).name || 'citizenship').toLowerCase())} law ${pct(Math.min(1, p.grievance || 0))}`];
    if ((p.hunger || 0) > 0.05) why.push(`hunger ${pct(p.hunger)}`);
    const sep = N && c.separatists && c.separatists['c' + N.id];
    if (sep && sep.support > 1) why.push(`their separatists ${Math.round(sep.support)}% (radicalism ${Math.round(sep.radicalism)})`);
    why.push(`their spirit ${pct(G.spirit)}`, `${own ? 'our' : 'its'} control ${Math.round(provControl(p))}`);
    h += `<div class="small" style="margin-top:4px" title="A people's warriors are about ${pct(COLONIZE.WARRIORS)} of them. How many of those would fight now comes from ${why.join(', ')}.">${fmtN(S.natives)} ${esc(people)} people live here${N ? `, as subjects; the land is theirs, not ${own ? 'ours' : c.name + "'s"}: ${N.alive ? `their state is ${esc(N.name)}` : `if they took it back they would found ${esc(N.name)}`}` : ''}. ${R ? '' : `<b>${fmtN(S.warriors)}</b> would take up arms now.`}</div>`;
    h += `<div class="small">Garrison: <b>${fmtN(G.men)}</b> soldiers${typeof garrisonHold === 'function' ? ` (${pct(garrisonHold(c, p))} of what holds it fully)` : ''} and ${fmtN(S.police)} police. `;
    if (R) h += `<span class="bad"><b>Rising</b> since ${gameDate(g, R.m)}: ${fmtN(R.warriors)} under arms${R.joined >= 1 ? ` (${fmtN(R.joined)} joined as villages burned)` : ''}; ${fmtN(R.killed)} of them and ${fmtN(R.civilians)} villagers dead, ${fmtN(R.lost)} soldiers. The garrison and police stand at ${pct(S.force / Math.max(1, S.resist))} of their strength; they are driven out if that falls below ${pct(1 / COLONIZE.ODDS)}, or if they lose more than ${pct(1 - COLONIZE.BROKEN)} of their strength.</span></div>`;
    else { const odds = S.force / Math.max(1, S.resist); h += `They would face ${S.resist < S.force * 0.05 ? 'no fight' : odds < 1 ? `<span class="bad">a rising they cannot hold (${odds.toFixed(1)} to 1)</span>` : odds < 1.5 ? `<span class="warn">a rising they could barely hold (${odds.toFixed(1)} to 1)</span>` : `raids (${odds.toFixed(1)} to 1)`}.</div>`; }
    h += this.colonyPaysHtml(g, c, p, G, own);
    if (own) {
      const answers = [];
      const vil = villagersPerWarrior(c);
      answers.push(`When the garrison answers raids, about ${vil.toFixed(1)} villagers die for every warrior under our citizenship law${(c.laws || {}).citizenship !== 'equal' ? '; under equal citizenship soldiers answer to the courts and far fewer would' : ''}.`);
      if (R) answers.push('Granting equal citizenship or autonomy for the region ends the rising.');
      h += `<div class="small muted" style="margin-top:4px">${answers.join(' ')} The citizenship law is in Politics; autonomy, colonial administration and the separatists are under Administration; forced removal is in the People window.</div>`;
      const pl = reliefPlan(g, c, p);
      const btns = [];
      if (pl) {
        const block = pl.coming ? 'A column is already on its way.' : pl.tooMany ? `It needs ${fmtN(pl.men)} men, more than we can spare from the ${fmtN(pl.atHome)} at home.` : '';
        const tip = `${fmtN(pl.men)} soldiers of our army ${pl.route.by === 'sea' ? 'sail' : 'march'} from ${esc(g.world.provinces[pl.route.from].name)}: about ${pl.travel} month${pl.travel === 1 ? '' : 's'}, about ${pct(pl.journey)} die on the way. Supplies ${fmtMoney(pl.cost / 1e6)}, paid now and bought from our markets. Enough to hold at ${pct(COLONIZE.RELIEF, 0)} of the people's strength now.`;
        btns.push(`<button class="small" data-act="reinforcegarrison" data-prov="${p.id}" title="${esc(block || tip)}"${block ? ' disabled' : ''}>Send ${fmtN(pl.men)} more soldiers</button>`);
      }
      if (G.men >= 1) btns.push(`<button class="small" data-act="recallgarrison" data-prov="${p.id}" data-share="0.5" title="Half the men come home and rejoin the army there.">Bring half home</button>`, `<button class="small" data-act="recallgarrison" data-prov="${p.id}" data-share="1" title="The men come home and rejoin the army there; the colony is held only by the administration and the police.">Bring all home</button>`);
      if (btns.length) h += `<div style="margin-top:4px">${btns.join(' ')}</div>`;
    }
    return h;
  },

  // What a colony yields and who pays for it (colonize.js, 14f step 4): its goods, its profit sent home, the pay
  // withheld from its hands, its taxes, the garrison's cost and who pays it, the dead of its labour, its settlers;
  // for our own, the choices: settlers or extraction, the labour regime, a chartered company.
  colonyPaysHtml(g, c, p, G, own) {
    if (typeof COLONY_PAY === 'undefined') return '';
    const fmtN = n => Math.round(n || 0).toLocaleString('en-US'), L = G.led || {}, yr = x => fmtMoney(yearlyOf(x || 0) / 1e6);
    const co = G.co != null && typeof firmById === 'function' ? firmById(g, G.co) : null;
    const key = colonyLabor(c, G), LB = COLONY_PAY.LABOR[key];
    const we = own ? 'we' : c.name, our = own ? 'our' : 'its';
    let h = `<h4 title="A colony's works sell into ${our} market like any province's: what they make supplies ${our} works at home. What its works earn their owners goes to the owners who live there, and the rest home. Its garrison is paid by the treasury, or by the company that runs it.">What it yields and who pays</h4>`;
    const rows = [];
    rows.push(`Its works make <b>${yr(L.y)}</b> of goods a year${L.ship > 0 ? `, ${yr(L.ship)} of it spent on the ships' coal and stores that carry them home` : ''}.`);
    if (L.own > 0) rows.push(`${yr(L.own)} a year of profit goes home to ${co ? esc(co.name) + ' and other owners' : 'owners'} in ${esc(c.name)}.`);
    if (L.taken > 0) rows.push(`<span class="warn">${yr(L.taken)} a year of the hands' pay is withheld under ${esc(LB.name.toLowerCase())}, and kept by the owners.</span>`);
    rows.push(`Taxes collected here: ${yr(L.tax)} a year. The garrison's supplies and pay: ${yr(L.cost)} a year, paid by ${co ? `<b>${esc(co.name)}</b>` : 'the treasury'}.`);
    h += `<div class="small">${rows.join(' ')}</div>`;
    const D = G.dead || {}, folk = colonyFolk(p, G);
    const hands = colonyHands(p, G);
    let lab = `Labour: <b>${esc(LB.name)}</b>${co ? ` (set by ${esc(co.name)})` : ''}. ${fmtN(hands)} of the colonized work in its farms, mines and works.`;
    if (key === 'forced' && G._t) lab += G._t.forced >= 0.995 ? ' The garrison guards them all.' : ` The garrison can guard ${pct(G._t.forced)} of them; the rest work bound.`;
    if ((D.bound || 0) + (D.forced || 0) >= 1) lab += ` <span class="bad">${fmtN((D.bound || 0) + (D.forced || 0))} have died of the work${D.forced >= 1 ? `: ${fmtN(D.forced)} under forced labour` : ''}${D.bound >= 1 ? `${D.forced >= 1 ? ',' : ':'} ${fmtN(D.bound)} under plantation labour` : ''}; ${fmtN(G.deadY)} in the last year.</span>`;
    h += `<div class="small" style="margin-top:4px">${lab}</div>`;
    const set = [];
    set.push(G.kind === 'settle' ? `A <b>settler colony</b>: ${fmtN(G.settlers)} of ${our} people have come to farm here${G.waiting >= 1 ? `, and ${fmtN(G.waiting)} wait at home for the first passage` : ''}` : `Held for <b>what it yields</b>: no settlers are sent${G.settlers >= 1 ? ` (${fmtN(G.settlers)} came while it was open to them)` : ''}`);
    if (G.pushed >= 1) set.push(`<span class="warn">${fmtN(G.pushed)} of the ${esc(peoplesOf(g, p))} have been pushed off their land for them</span>`);
    h += `<div class="small">${set.join('; ')}. ${pct(folk.share)} of the people here are the colonized.</div>`;
    if (!own) return h;
    const btns = [];
    const kindBtn = (v, label, tip) => `<button class="small${G.kind === v ? ' active' : ''}" data-act="colonypolicy" data-prov="${p.id}" data-what="kind" data-val="${v}" title="${esc(tip)}"${G.kind === v ? ' disabled' : ''}>${label}</button>`;
    btns.push(kindBtn('settle', 'Send settlers', 'Our land-hungry peasants leave the most crowded province at home, pay their passage and take land here. The land is the people\'s: for every settler family about one native family is pushed off it, to their own land next door if any is left, else into the colony\'s landless laborers. Land taken makes more of them ready to fight.'));
    btns.push(kindBtn('extract', 'Hold it for its yield', 'No settlers are sent: the colony is held for what its works make.'));
    h += `<div style="margin-top:4px"><span class="small muted">Its land:</span> ${btns.join(' ')}</div>`;
    if (!co) {
      const lb = COLONY_PAY.LABOR_KEYS.map(k => {
        const X = COLONY_PAY.LABOR[k], ok = laborAllowed(c, k), on = colonyLabor(c, G) === k;
        const tip = X.desc + (ok ? '' : ` Our citizenship law does not allow it (it needs ${X.laws.map(l => LAW_CATS.citizenship.opts[l].name.toLowerCase()).join(' or ')}).`);
        return `<button class="small${on ? ' active' : ''}" data-act="colonypolicy" data-prov="${p.id}" data-what="labor" data-val="${k}" title="${esc(tip)}"${on || !ok ? ' disabled' : ''}>${esc(X.name)}</button>`;
      });
      h += `<div style="margin-top:4px"><span class="small muted">Its labour:</span> ${lb.join(' ')}</div>`;
      const why = charterBlocked(g, c, p, G);
      const f = why ? null : charterFirm(g, c, p, G);
      const tip = why || `${f === 'new' ? `Investors at home subscribe ${fmtMoney(charterCapital(g, c, p, G) / 1e6)} to found a company` : `${f.name} takes it`}. The company pays the garrison's supplies and pay, builds the colony's works with its own money and keeps their profit, and sets its labour: the harshest our law allows. It will lobby to keep the law that way. We can take the colony back at any time; its owner will remember.`;
      h += `<div style="margin-top:4px"><button class="small" data-act="colonypolicy" data-prov="${p.id}" data-what="charter" title="${esc(tip)}"${why ? ' disabled' : ''}>Give it to a chartered company</button></div>`;
    } else h += `<div style="margin-top:4px"><button class="small" data-act="colonypolicy" data-prov="${p.id}" data-what="revoke" title="The state takes the colony back: the treasury pays its garrison again and we set its labour. The works the company built stay its own. ${esc(co.ch ? co.ch.name : 'Its owner')} will remember.">Take it back from ${esc(co.name)}</button></div>`;
    return h;
  },

  // The trains here (wave 2 brief 12): steam or electric, what they burn, and the offer to electrify the line.
  elecLineHtml(g, c, p, own) {
    const fmtQ = x => x >= 1000 ? (x / 1000).toFixed(1) + 'k' : x >= 10 ? x.toFixed(0) : x.toFixed(1);
    const q = railCarried(p), under = (c.econ.lines || []).find(l => l.prov === p.id && l.kind === 'elec'), run = p.railRun == null ? 1 : p.railRun;
    const burn = p.elec ? `${fmtQ(q * RAIL_RUN.POWER)} power a month` : `${fmtQ(q * RAIL_RUN.COAL)} coal a month`;
    let h = `<div class="kv" title="The railway carries ${pct(Math.min(1, p.rail * RAIL_RUN.SHARE))} of the goods the farms, mines and works here make. Steam locomotives burn coal for it; on an electrified line electric locomotives draw power from the stations instead, about two fifths of the coal's work. The line fund pays for it after the upkeep. Trains short of coal or power, or unpaid, run less, and the line raises output here only as far as they run."><span>🚆 Trains</span><span class="${run < 0.95 ? 'warn' : ''}">${p.elec ? 'electric' : 'steam'} · ${burn}${run < 0.999 ? ` · ${pct(run)} running` : ''}${under ? ` <span class="warn">· electrifying, ${lineMonthsLeft(under)} months left</span>` : ''}</span></div>`;
    if (!own || under || p.elec) return h;
    const o = elecOffer(g, c, p);
    if (o.blocked) return h;
    return h + `<div style="margin:2px 0 4px"><button class="small" data-act="buildline" data-kind="elec" data-prov="${p.id}" title="Overhead wires, substations and electric locomotives: steel, machinery and cement, paid from the line fund, then the state investment fund, then the treasury. The trains then draw power from the stations in place of coal, saving about ${fmtMoney(o.gain / 1e6)} a year at today's prices (${pct(o.roi)} a year on the cost). The stations must have the power to spare.">Electrify the line · ${fmtMoney(o.cost / 1e6)} · ${o.months} months</button> <span class="muted">saves ${fmtMoney(o.gain / 1e6)}/yr</span></div>`;
  },

  // Railways and ports (infra.js): the levels here, what is being built, and for our own provinces what
  // the next level costs, how long it takes and what it would add a year.
  linesHtml(g, c, p, own) {
    const kinds = p.coastal ? ['rail', 'port'] : ['rail'];
    let h = `<h4 title="Half the infrastructure budget goes into a fund for lines; it pays the upkeep of the lines already built first, the ministries build the line that pays best from the rest, and you can order more. A railway raises the output of every building in the province; a port raises the output of its mines, fishing fleets and factories most. Investors prefer connected provinces, and jobs follow them.">Railways and ports</h4><div class="small">`;
    for (const k of kinds) {
      const lvl = lineLevel(p, k), under = (c.econ.lines || []).find(l => l.prov === p.id && l.kind === k);
      h += `<div class="kv"><span>${k === 'rail' ? '🚂 Railway' : '⚓ Port'}</span><span>${esc(INFRA.NAMES[k][lvl])}${lvl ? ` <span class="muted">(level ${lvl} of ${INFRA.MAX})</span>` : ''}${under ? ` <span class="warn">· building ${esc(INFRA.NAMES[k][lvl + 1])}, ${lineMonthsLeft(under)} months left</span>` : ''}</span></div>`;
      if (!own || under) continue;
      const o = lineOffer(g, c, p, k);
      if (o.blocked) continue;
      h += `<div style="margin:2px 0 4px"><button class="small" data-act="buildline" data-kind="${k}" data-prov="${p.id}" title="Paid from the infrastructure budget's line fund, then the state investment fund, then the treasury. About ${fmtMoney(o.gain / 1e6)} more output a year at today's buildings${o.taxGain > 0 ? `, and ${fmtMoney(o.taxGain / 1e6)} more taxes a year as it brings this and farther provinces within the state's reach` : ''}${o.haulGain > 0 ? `, and ${fmtMoney(o.haulGain / 1e6)} a year less carriage for the works of the provinces it brings nearer the market` : ''} (${pct(o.roi)} a year on the cost).${k === 'rail' ? ' A railway also shortens the journeys of people moving to and from here.' : ''}">Build ${esc(o.next)} · ${fmtMoney(o.cost / 1e6)} · ${o.months} months</button> <span class="muted">+${fmtMoney(o.gain / 1e6)}/yr${o.taxGain > 0 ? ` · taxes +${fmtMoney(o.taxGain / 1e6)}/yr` : ''}${o.haulGain > 0 ? ` · carriage −${fmtMoney(o.haulGain / 1e6)}/yr` : ''}</span></div>`;
    }
    // The line fund pointed at a province (step 2): the way there is built first.
    if (own && typeof linePointWants === 'function' && p.id !== c.capital) {
      const E = c.econ, at = E.linePoint != null ? g.world.provinces[E.linePoint] : null;
      const provs = (c._provs || g.world.provinces).filter(x => x.owner === c.id);
      const tip = `The ministries build the lines on the cheapest way from the capital to here first (a main line at both ends of every hop by land, a port at both ends of a sea passage), even where they pay less than elsewhere, paid from the line fund as usual. Once the way is built, they go back to building where lines pay best.${E.autoInvest ? '' : ' This works even with "let the ministries invest" off.'}`;
      if (at && at.id === p.id) {
        const left = linePointWants(g, c, provs) || [];
        h += `<div class="kv" title="${esc(tip)}"><span>🧭 Line fund</span><span><span class="good">pointed here</span>${left.length ? ` · ${left.length} line${left.length > 1 ? 's' : ''} to go: ${esc(left.slice(0, 4).map(w => `${w.kind === 'rail' ? 'railway' : 'port'} in ${w.p.name}`).join(', '))}${left.length > 4 ? '…' : ''}` : ''} <button class="micro" data-act="pointlines" data-prov="-1">Stop</button></span></div>`;
      } else {
        h += `<div style="margin:2px 0 4px"><button class="small" data-act="pointlines" data-prov="${p.id}" title="${esc(tip)}">🧭 Point the line fund here</button>${at ? ` <span class="muted">(now pointed at ${esc(at.name)})</span>` : ''}</div>`;
      }
    }
    // The way to the capital as people moving inside the country travel it (step 2: migration moves more
    // cheaply along lines): read from the state's reach paths (p._conn) and the migrants' rule (journeyEase).
    if (p.id !== c.capital && p._conn != null && isFinite(p._conn) && typeof journeyEase === 'function') {
      const way = p._conn, e = journeyEase(way), sp = journeySpend(p, p, way);
      h += `<div class="kv" title="People who move inside the country (the jobless looking for work, the poor leaving for better places) travel the cheapest way over its roads, railways and the sea lanes between its ports. Up to ${MIGRATION.WAY_FREE} provinces of plain road puts no one off; beyond that, fewer of those who want to leave set out, more die on the road, and they spend more of their savings on the way. A railway at both ends of a hop cuts it to a third or less, so railways draw the jobless toward the jobs along them. Measured here to the capital."><span>🚶 The way to the capital</span><span class="${e < 0.8 ? 'warn' : ''}">${way.toFixed(1)} provinces of road · ${e >= 0.999 ? 'an easy journey' : `${pct(e)} of would-be movers set out`} · ${pct(sp)} of savings spent</span></div>`;
    }
    // The price wedge for distance (step 2): far from the market at the capital, goods need more carriage.
    if (p.id !== c.capital && p._conn != null && typeof haulFactor === 'function') {
      const hf = haulFactor(p), carry = (p._carry || 0) * (hf - 1) * ((c.econ.prices && c.econ.prices.transport) || 0);
      h += `<div class="kv" title="The national market sits at the capital. The farms, mines and works here send their goods there by carrier over the same way: within ${HAUL.FREE} provinces of plain road (much farther along a railway) carriage costs what it does anywhere; beyond, each province of road adds ${pct(HAUL.PER)} to the carriage they buy, up to ${HAUL.MAX} times (and that for a province with no way to the capital over our own land or by sea). The extra carriage is paid to carriers and leaves the owners and workers here less of what their goods fetch; investors weigh it before they build here. A railway here or on the way to the capital cuts it."><span>🚚 Carriage to market</span><span class="${hf > 1.5 ? 'warn' : ''}">${hf <= 1.001 ? 'at the usual rate' : `${hf.toFixed(2)}× the usual${carry > 0 ? ` · ${fmtMoney(yearlyOf(carry) / 1e6)}/yr more` : ''}`}</span></div>`;
    }
    // The upkeep of the nation's lines (step 2): paid first from the line fund; unpaid, lines decay.
    if (own && c.econ.lineUpkeep && c.econ.lineUpkeep.yearly > 0) {
      const U = c.econ.lineUpkeep, sh = c.econ.lineShort || 0;
      h += `<div class="kv" title="Every railway and port level costs ${pct(INFRA.UPKEEP)} of its building cost a year to keep up, paid from the line fund (half the infrastructure budget) before new lines are started. When the fund cannot pay, the network decays: the least useful lines lose a level first."><span>🔧 Upkeep of our lines</span><span class="${sh > 0.05 ? 'warn' : ''}">${fmtMoney(U.yearly / 1e6)}/yr${sh > 0.05 ? ` · ${pct(sh)} unpaid: lines are decaying` : ' · paid'}</span></div>`;
    }
    if ((p.rail || 0) > 0 && typeof elecOffer === 'function') h += this.elecLineHtml(g, c, p, own);
    // The officials and doctors here (14m step 2, stateservices.js).
    if (own && typeof officialsAt === 'function' && p.pops) {
      const A = officialsAt(c, p), dr = healthWorkersAt(p);
      h += `<div class="kv" title="Officials at their posts here, hired by what the administration and the police pay, against what the province needs to be run (a seat and more for each head). Control reads it. Doctors, nurses and orderlies work in the province's practices, paid by the health budget and by the people they treat."><span>Officials · doctors and nurses</span><span class="${A.staffed < 0.8 ? 'bad' : ''}">${fmtPop(A.serving)} of ${fmtPop(A.need)} · ${dr >= 1 ? fmtPop(dr) : 'none'}</span></div>`;
    }
    // Control of the province (control.js): its level, the share of taxes collected, and why.
    if (typeof provControl === 'function' && p._control != null) {
      const ctl = provControl(p), r = provReach(p), parts = controlWhyText(g, c, p);
      const why = parts.length ? parts.map(x => esc(x.text) + (x.pts != null ? ` ${x.pts}` : '')).join(', ') : 'nothing holds it back: close to the capital, well run, its people belong and are calm';
      h += `<div class="kv" title="How firmly the state holds this province, from five causes: the distance to the capital (railways and ports shorten it), the administration spread over the land, whether the people belong, the local mood, and the province's status. Below ${CONTROL.FULL}% the state collects less of the taxes owed (the people here keep the rest), finds fewer of its men on the registers to enlist, and its police reach fewer of the people when they crack down; the share it does not hold is ungoverned, which breeds unrest, unsteadies the government and gives separatists their ground (an autonomous region is governed by its own rulers, so none of it is). Railways and ports, the police and administration budget, and officials schooled to staff the posts here raise it. The Control map mode shows it for every province."><span>🏛 Control</span><span class="${ctl < 60 ? 'bad' : ctl < CONTROL.FULL ? 'warn' : ''}">${Math.round(ctl)}% · ${pct(r)} of taxes collected</span></div>${ctl < CONTROL.FULL - 0.5 ? `<div class="small muted" style="margin:0 0 2px">Of its men, ${pct(provDraft(p))} can be called up; the police reach ${pct(provBite(p))} of its people.</div>` : ''}<div class="small muted" style="margin:0 0 4px">${why.charAt(0).toUpperCase() + why.slice(1)}.</div>`;
    }
    return h + '</div>';
  },

  regionsHtml(c, g) {
    const regions = separatistRegions(g, c);
    let h = `<div class="card"><h3>Regions and separatism</h3>`;
    h += `<p class="small muted">Conquered land not yet integrated, and the states of a federation, can grow separatist movements. A movement grows where the state does not govern: on the share of the region we do not hold (see Control: distance, a thin administration, a people who do not belong), and on the people's own reasons (poverty, grievance, a homeland next door). Above 55% support and 65 radicalism, a region may break away.</p>`;
    if (!regions.length) h += '<p class="small muted">No separatist regions.</p>';
    for (const r of regions) {
      const s = (c.separatists || {})[r.key];
      if (!s) continue;
      const pop = r.provs.reduce((a, p) => a + p.pop, 0);
      h += `<div class="person"><div class="pinfo"><b>${esc(regionName(g, c, r))}</b> <span class="small muted">${r.provs.length} province${r.provs.length > 1 ? 's' : ''} · ${fmtPop(pop)}${r.provs.every(p => p.designation === 'autonomous') ? ' · autonomous' : ''}</span>
        ${bar('Support for independence', s.support, { invert: true })}${bar('Radicalism', s.radicalism, { invert: true })}${typeof separatistWhyText === 'function' ? `<div class="small muted">${esc(separatistWhyText(g, c, r))}</div>` : ''}</div>
        <div class="pact">${separatismActionList(g, c, r).map(({ a, reason }) => this.compactActionBtn(c, 'separatism', a, reason, `data-key="${r.key}"`, { cls: 'small', showCost: false })).join('')}</div></div>`;
    }
    const fa = c.federal ? 'centralize' : 'federalize';
    const FA = FEDERAL_ACTIONS[fa];
    h += `<h4>${c.federal ? 'Federation' : 'Unitary state'}</h4><p class="small muted">${FA.desc}</p>
      ${this.compactActionBtn(c, 'federal', FA, federalActionCheck(g, c, fa), '', { cls: 'small' })}`;
    return h + '</div>';
  },

  coalitionHtml(c, g) {
    const C = c.coalition;
    if (!C || GOVS[c.gov].elections !== 'free') return '';
    if (C.minority) return `<div class="card"><h3>Minority government</h3><p class="small">${esc(rulingPartyObj(c).name)} governs without a majority. Every bill needs votes from outside it, and the government can lose a confidence vote at any time.</p></div>`;
    let h = `<div class="card"><h3>Coalition government</h3><p class="small muted">Partners hold cabinet posts and expect their demands met. Below 20 satisfaction they may walk out; if we lose our majority, the government falls and snap elections follow.</p>`;
    for (const pt of C.partners) {
      const party = c.parties.find(p => p.id === pt.id);
      if (!party) continue;
      const met = demandMet(c, pt.demand);
      h += `<div class="person"><div class="pinfo"><div><span class="swatch" style="background:${party.color};width:10px;height:10px"></span> <b>${esc(party.name)}</b> <span class="small muted">· ${CABINET_POSTS[pt.post].name}</span></div>
        <div class="small">Demand: <span class="${met ? 'good' : 'warn'}">${esc(coalitionDemandText(pt.demand))}${met ? ' ✓' : ''}</span></div>${bar('Satisfaction', pt.satisfaction)}</div>
        <div class="pact">${coalitionActionList(g, c, pt).map(({ a, reason }) => this.compactActionBtn(c, 'coalition', a, reason, `data-p="${pt.id}"`, { cls: 'small' })).join('')}</div></div>`;
    }
    return h + '</div>';
  },

  viewWorld(c, g) {
    const keys = {
      name: x => x.name, gov: x => x.gov, pop: x => -x.pop, gdp: x => -x.gdp, str: x => -strength(x), stab: x => -x.stability,
    };
    const k = keys[this.worldSort];
    const rows = g.countries.filter(x => x.alive).sort((a, b) => { const va = k(a), vb = k(b); return va < vb ? -1 : va > vb ? 1 : 0; });
    let h = `<p class="small muted">${rows.length} nations remain · ${g.wars.length} wars raging · ${g.stats.regimeChanges} regime changes so far.</p>`;
    const cws = (g.wars || []).filter(w => (w.civil || w.secession) && w.a.length && w.b.length);
    if (cws.length) {
      h += `<div class="card war-card civil-war"><h3>⚔ Civil wars &amp; secessions raging</h3>`;
      for (const w of cws) {
        const A = g.countries[w.a[0]], B = g.countries[w.b[0]];
        if (!A || !B || !A.alive || !B.alive) continue;
        const sA = strength(A), sB = strength(B), pctA = clamp(Math.round(sA / Math.max(1e-6, sA + sB) * 100), 10, 90);
        h += `<div style="margin:6px 0"><div><b>${esc(w.name)}</b> <span class="badge" style="background:${w.civil ? '#a63d2d' : '#9a6b24'}">${w.civil ? 'Civil war' : 'Secession'}</span> <span class="small muted">${g.month - w.start} mo</span></div>
          <div class="cw-bar"><i style="width:${pctA}%;background:${A.color}"></i><i style="width:${100 - pctA}%;background:${B.color}"></i></div>
          <div class="kv small"><span><a href="#" data-act="select" data-id="${A.id}">${flagSVG(A, 16, 11)} ${esc(A.name)}</a> (${A.provinceCount} prov)</span><span><a href="#" data-act="select" data-id="${B.id}">${flagSVG(B, 16, 11)} ${esc(B.name)}</a> (${B.provinceCount} prov)</span></div></div>`;
      }
      h += `<p class="small muted" style="margin:4px 0 0">Click either side to inspect it and send arms and funds.</p></div>`;
    }
    h += `<table class="list"><tr><th data-act="sort" data-k="name">Nation</th><th data-act="sort" data-k="gov">Gov</th><th data-act="sort" data-k="pop">Pop</th><th data-act="sort" data-k="gdp">GDP</th><th data-act="sort" data-k="str">Mil.</th><th data-act="sort" data-k="stab">Stab.</th></tr>`;
    for (const x of rows) {
      h += `<tr class="click${x.id === c.id ? ' me' : ''}" data-act="select" data-id="${x.id}"><td>${swatch(x)} ${esc(x.name)}${isAtWar(g, x.id) ? ' ⚔' : ''}</td><td>${govBadge(x.gov)}</td><td>${fmtPop(x.pop)}</td><td>${fmtMoney(x.gdp)}</td><td>${strength(x).toFixed(0)}</td><td style="color:${statColor(x.stability)}">${Math.round(x.stability)}</td></tr>`;
    }
    h += '</table>';
    const fallen = g.countries.filter(x => !x.alive && !x.unborn);
    if (fallen.length) h += `<h4>Fallen nations</h4><p class="small muted">${fallen.map(x => esc(x.name)).join(', ')}</p>`;
    const counts = {};
    for (const x of rows) counts[x.gov] = (counts[x.gov] || 0) + 1;
    h += `<h4>Systems of the world</h4>${GOV_ORDER.filter(k2 => counts[k2]).map(k2 => `<div class="kv"><span>${govBadge(k2)} ${GOVS[k2].name}</span><span>${counts[k2]}</span></div>`).join('')}`;
    h += this.worldHistoryHtml(c, g);
    return h;
  },

  // The front page of the month (newspaper.js): the most important news, at home and abroad.
  paperHtml(c, g) {
    const months = paperMonths(g);
    if (!months.length) return '';
    const i = clamp(this.paperIdx || 0, 0, months.length - 1);
    const P = frontPage(g, c.id, months[i], l => App.newsVisible(l));
    if (!P.lead) return '';
    // The last year in review at or before this edition: the January that closed it.
    const jan = Math.floor(P.month / 12) * 12;
    const tag = s => (s.home || s.m !== P.month) ? `<span class="paper-tag">${[s.home ? 'At home' : '', s.m !== P.month ? gameDate(g, s.m) : ''].filter(Boolean).join(' · ')}</span>` : '';
    const fmt = ([n, v, u]) => `<div class="kv"><span>${n}</span><span>${u ? (Math.round(v * 10) / 10).toFixed(1) + u : Math.round(v)}</span></div>`;
    return `<div class="card paper">
      <div class="paper-mast"><button class="small" data-act="paper" data-d="1" ${i >= months.length - 1 ? 'disabled' : ''} title="An earlier edition">◀</button>
        <div><div class="paper-title">${esc(P.title)}</div><div class="paper-date">${gameDate(g, P.month)}${i === 0 ? ' · latest edition' : ''}</div></div>
        <button class="small" data-act="paper" data-d="-1" ${i === 0 ? 'disabled' : ''} title="A later edition">▶</button></div>
      <div class="paper-lead ${P.lead.kind}">${tag(P.lead)}<h2>${esc(P.lead.head)}</h2>${P.lead.deck ? `<p>${esc(P.lead.deck)}</p>` : ''}</div>
      <div class="paper-body"><div class="paper-stories">${P.stories.map(s => `<div class="paper-story ${s.kind}">${tag(s)}<h4>${esc(s.head)}</h4>${s.deck ? `<p>${esc(s.deck)}</p>` : ''}</div>`).join('')}</div>
        ${P.numbers.length ? `<div class="paper-numbers"><h4>${esc(c.name)} this month</h4><div class="grid2">${P.numbers.map(fmt).join('')}</div></div>` : ''}</div>
      <p class="small muted">The month's most important news, chosen by what it is, who it involves and how big they are. Each edition covers the last three months. ${P.count > P.stories.length + 1 ? `${P.count - P.stories.length - 1} more items below.` : ''}</p>
      <div class="row" style="gap:6px;flex-wrap:wrap">${jan > 0 ? `<button class="small" data-act="yearpaper" data-m="${jan}">📰 The year in review: ${g.startYear + jan / 12 - 1}</button>` : ''}<button class="small" data-act="historybook" data-scope="nation">📖 History book</button></div></div>`;
  },

  // The year's edition (newspaper.js, yearEdition), laid out like the front page.
  yearPaperHtml(c, g, P, year) {
    const tag = s => `<span class="paper-tag">${[s.home ? 'At home' : '', MONTH_NAMES[((s.m % 12) + 12) % 12]].filter(Boolean).join(' · ')}</span>`;
    // Changes over the year are signed; unemployment is a level.
    const fmt = ([n, v, u]) => `<div class="kv"><span>${n}</span><span>${n !== 'Unemployment' && v > 0 ? '+' : ''}${(Math.round(v * 10) / 10).toFixed(1)}${u}</span></div>`;
    return `<div class="paper-lead ${P.lead.kind}">${tag(P.lead)}<h2>${esc(P.lead.head)}</h2>${P.lead.deck ? `<p>${esc(P.lead.deck)}</p>` : ''}</div>
      <div class="paper-body"><div class="paper-stories">${P.stories.map(s => `<div class="paper-story ${s.kind}">${tag(s)}<h4>${esc(s.head)}</h4>${s.deck ? `<p>${esc(s.deck)}</p>` : ''}</div>`).join('')}</div>
        <div class="paper-numbers">${P.numbers.length ? `<h4>${esc(c.name)} in ${year}</h4><div class="grid2">${P.numbers.map(fmt).join('')}</div>` : ''}
          <h4 style="margin-top:8px">The world in ${year}</h4><div class="grid2">${P.world.map(([n, v]) => `<div class="kv"><span>${n}</span><span>${v}</span></div>`).join('')}</div></div></div>
      <p class="small muted">The year's biggest news, chosen by what it is, who it involves and how big they are, out of ${P.count} items.${P.numbers.some(n => n[0] === 'Stability') ? ' Output per person and stability compare this January with last;' : ''} Prices are the rise over the last twelve months; unemployment is today's.</p>`;
  },

  viewNews(c, g) {
    let items = g.log.filter(l => App.newsVisible(l)).reverse();
    if (this.newsMine) items = items.filter(l => l.ids.includes(c.id));
    const paper = this.paperHtml(c, g);
    let h = paper + `<div class="row" style="justify-content:space-between;align-items:center;margin:4px 0 6px"><label class="small"><input type="checkbox" data-act="newsmine" ${this.newsMine ? 'checked' : ''}> Only news about ${esc(c.name)}</label>${!paper ? '<button class="small" data-act="historybook" data-scope="nation">📖 History book</button>' : ''}</div><ul class="news">`;
    for (const l of items.slice(0, 200)) h += `<li class="${l.kind}${l.ids.includes(c.id) ? ' mine' : ''}"><span class="d">${gameDate(g, l.m)}</span>${esc(l.text)}</li>`;
    return h + '</ul>';
  },

  viewChoose() {
    const g = App.game;
    let h = '<h3>Choose your nation</h3><p class="small muted">Click a nation on the map (or in the list) to inspect it. Small, unstable nations are a harder start.</p>';
    const t = this.selected != null ? g.countries[this.selected] : null;
    if (t) {
      const gv = GOVS[t.gov];
      h += `<div class="card">${this.nationHeader(t)}<p class="small">${gv.desc}</p>
        ${bar('Stability', t.stability)}${bar('Approval', t.approval)}
        <div class="grid2" style="margin-top:6px">
          <div class="kv"><span>Population</span><span>${fmtPop(t.pop)}</span></div>
          <div class="kv"><span>GDP</span><span>${fmtMoney(t.gdp)}</span></div>
          <div class="kv"><span>Provinces</span><span>${t.provinceCount}</span></div>
          <div class="kv"><span>Neighbors</span><span>${getNeighbors(g, t.id).length}</span></div>
        </div>
        <p class="small">The public is ${ideologyText(t.ideo)}.</p>
        <button class="primary" data-act="lead" data-id="${t.id}" style="width:100%;padding:10px">Lead the ${esc(formalName(t))}</button></div>`;
    }
    h += '<table class="list"><tr><th>Nation</th><th>Gov</th><th>Pop</th><th>GDP</th><th>Stab.</th></tr>';
    for (const x of g.countries.filter(x => x.alive).sort((a, b) => b.gdp - a.gdp)) {
      h += `<tr class="click${t && x.id === t.id ? ' me' : ''}" data-act="select" data-id="${x.id}"><td>${swatch(x)} ${esc(x.name)}</td><td>${govBadge(x.gov)}</td><td>${fmtPop(x.pop)}</td><td>${fmtMoney(x.gdp)}</td><td style="color:${statColor(x.stability)}">${Math.round(x.stability)}</td></tr>`;
    }
    h += '</table><div style="display:flex;gap:6px;margin-top:12px"><button data-act="regen">Generate a different world</button><button data-act="random">Random nation</button></div>';
    return h;
  },

  movementsHtml(c) {
    const M = ensureMovements(c);
    const active = MOVEMENT_KEYS.filter(k => M[k].support >= 2).sort((a, b) => M[b].support - M[a].support);
    let h = `<div class="card" data-map-mode="unrest"><h3>Political movements</h3><p class="small muted">Movements are the radical wings of the interest groups (the agrarian league speaks for peasants). They grow out of the pops when a class has a grievance, make a demand, and radicalize while it goes unmet or while their interest group is angry. A large movement is led by its group's leader, and a radical wing drags the group's loyalty down. Radical mass movements fuel unrest. A large, radical one first takes to the streets, and after that can try to seize power while stability is below ${UPRISING.stability}.</p>`;
    if (c.currents) h += `<div class="small" style="margin:-4px 0 8px"><span class="muted">Ideas from abroad:</span> ${CURRENT_KEYS.map(k => `${CURRENTS[k].name} <b>${Math.round(c.currents[k] * 100)}</b>`).join(' · ')}<br><span class="muted">They spread from prosperous, stable neighbors, trade partners and allies, and surge after a revolution next door; each strengthens its movement.</span></div>`;
    // The regimes whose ideas are not yet born, or not yet here (ideas.js, the 1900 start).
    const IDs = App.game && App.game.ideas;
    if (IDs) h += `<div class="small" style="margin:-4px 0 8px"><span class="muted">New ideas:</span> ${Object.keys(IDs).map(k => { const I = IDs[k], D = REGIME_IDEAS[k], home = I.born != null && App.game.countries[I.where]; const govs = Object.keys(eraOf(App.game).regimesLater || {}).filter(gv => eraOf(App.game).regimesLater[gv] === k); const here = govs.some(gv => regimeReached(App.game, c, gv)); return `<span title="${esc(I.born == null ? 'Not yet thought of: ' + D.why + '.' : 'Born in ' + (home ? home.name : 'a fallen nation') + ' in ' + gameDate(App.game, I.born) + '.')}">${esc(D.name)} <b class="${I.born == null ? 'muted' : here ? 'warn' : ''}">${I.born == null ? 'not yet thought of' : here ? 'here' : 'abroad'}</b></span>`; }).join(' · ')}</div>`;
    if (!active.length) return h + '<p class="small muted">No significant movements.</p></div>';
    for (const k of active) {
      const def = MOVEMENTS[k], m = M[k], met = def.demand.met(c), wants = movementGov(App.game, c, k);
      h += `<div class="person">${m.leader ? `<div class="pp">${portraitSVG(m.leader, { size: 48, gov: c.gov })}</div>` : `<div class="pp empty" style="width:48px;height:58px">${def.icon}</div>`}<div class="pinfo">
        <div><b>${def.icon} ${def.name}</b> <span class="small muted">${pct(m.support / 100)} of the population${wants ? ' · wants a ' + GOVS[wants].name : ''}</span></div>
        <div class="small">${m.leader ? 'Led by ' + esc(m.leader.name) + ' · ' : ''}Demand: <span class="${met ? 'good' : 'warn'}">${esc(demandText(c, k))}${met ? ' ✓' : ''}</span></div>
        ${m.streets != null && App.game.month - m.streets <= UPRISING.warn ? `<div class="small bad">On the streets ${App.game.month - m.streets} months ago${wants && wants !== c.gov ? `: can seize power while stability is below ${UPRISING.stability}` : ''}</div>` : ''}
        ${bar('Radicalism', m.radicalism, { invert: true, tip: `Above ${UPRISING.radicalism}, a movement with ${UPRISING.support}% support takes to the streets. For two years after that it can seize power while stability is below ${UPRISING.stability}.` })}</div>
        <div class="pact">${movementActionList(App.game, c, k).map(({ a, reason }) => this.compactActionBtn(c, 'move', a, reason, `data-k="${k}"`, { cls: 'small', showCost: false })).join('')}</div></div>`;
    }
    return h + '</div>';
  },

  figureRow(c, f, own) {
    const K = FIGURE_KINDS[f.kind], last = f.works[f.works.length - 1];
    const what = f.kind === 'inventor' ? `${f.field} · ${f.lab > 0 ? '<span class="good">laboratory funded</span> · ' : ''}+${Math.round(((c.research && c.research.current && TECHS[c.research.current].cat === f.field ? 0.3 : 0.06) * f.renown) * (f.lab > 0 ? 1.5 : 1))}% research`
      : f.kind === 'thinker' ? `School: ${CURRENTS[f.field].name}` : last && last.theme ? `${THEMES[last.theme].name} writing` : 'Writer';
    const status = f.exile != null ? `<span class="warn">in exile in ${esc(App.game.countries[f.exile].name)}</span>` : f.banned ? '<span class="bad">banned</span>' : f.patron > App.game.month ? '<span class="good">state patronage</span>' : '';
    const acts = own && f.exile == null ? figureActionList(App.game, c, f).map(({ a, reason }) => this.compactActionBtn(c, 'figure', a, reason, `data-id="${f.id}"`, { cls: 'small' })).join('') : '';
    return `<div class="person"><div class="pp">${portraitSVG(f, { size: 48, gov: c.gov })}</div><div class="pinfo">
      <div class="ptitle">${K.icon} ${K.name}${own ? '' : ` · ${esc(c.name)}`}</div><div><b>${esc(f.name)}</b>, ${f.age} ${status}</div>
      <div class="small">${what} · talent ${f.talent} · ${ideologyText(f.ideo)}</div>
      ${last ? `<div class="small muted">Latest: <i>${f.kind === 'inventor' ? esc(last.title) : '“' + esc(last.title) + '”'}</i> (${gameDate(App.game, last.m).split(' ')[1]})</div>` : ''}
      ${bar('Renown', f.renown, { color: 'var(--gold)', tip: 'How widely their work is read or used. Renown grows with each work and fades slowly; famous writers and thinkers are translated abroad.' })}</div>
      ${acts ? `<div class="pact">${acts}</div>` : ''}</div>`;
  },

  figuresHtml(c, g) {
    const F = (c.figures || []).slice().sort((a, b) => b.renown - a.renown);
    let h = `<div class="card"><h3>Notable people</h3><p class="small muted">Writers come from a literate public, thinkers and inventors from the universities. A writer's books move public opinion, and their themes follow the times: defeat breeds grievance or anti-war novels, slumps breed social novels, censorship breeds dissidents. Thinkers found schools of thought that travel abroad and give movements a doctrine. Inventors speed research in their field.</p>`;
    if (!F.length) return h + '<p class="small muted">No one of note yet. Literacy, secondary schools and universities produce them.</p></div>';
    for (const f of F) h += this.figureRow(c, f, true);
    return h + '</div>';
  },

  woundHtml(c, g) {
    const W = c.wound, rev = c.revanchism || 0;
    if ((!W || W.since < 0) && rev < 0.02) return '';
    const victors = W ? W.by.map(id => g.countries[id]).filter(x => x && x.alive) : [];
    const dem = demagogueOf(c);
    let h = `<div class="card"><h3>The memory of defeat</h3>
      ${bar('Revanchism', rev * 100, { invert: true, why: 'revanchism', tip: 'The grievance of defeat: lost provinces, harsh terms, reparations and the war dead. It feeds the nationalist movement and fascist ideas, and makes revenge thinkable.' })}`;
    if (W && W.myth > 0.05) h += bar('The stab-in-the-back myth', W.myth * 100, { invert: true, tip: 'The belief that the army was never beaten but betrayed at home. It turns the officers against a civilian government and drains its legitimacy.' });
    h += `<p class="small">${W && W.since >= 0 ? `Last defeat: ${gameDate(g, W.since)}${victors.length ? `, by ${victors.map(x => esc(x.name)).join(', ')}` : ''}. ` : ''}${W && W.armyIntact ? 'Our army came home undefeated in the field, and many believe it was betrayed. ' : ''}${dem ? `<b>${esc(dem.name)}</b> ${dem === c.leader ? 'rules the nation on the promise of revenge.' : 'leads the nationalists, a demagogue who promises revenge.'}` : ''}</p>
      <p class="small muted">Revanchism fades as the generation that lived through the defeat passes on, faster in good times and when relations with the victors warm; it festers in hard times. Anti-war writers soften it, nationalist writers and agitators sharpen it.</p></div>`;
    return h;
  },

  worldHistoryHtml(c, g) {
    let h = `<h4>Great powers</h4><p class="small muted">A quarter of the world's nations, ranked each quarter by army, output and the output of the nations in their sphere of influence; a power keeps its rank until a challenger is clearly ahead. When three of them are drawn into one war, it becomes a world war.</p>`;
    h += greatPowers(g).map(id => { const x = g.countries[id]; return `<div class="kv click" data-act="select" data-id="${id}"><span>${swatch(x)} ${esc(x.name)}${id === c.id ? ' <span class="muted">(us)</span>' : ''}</span><span>${govBadge(x.gov)} ${strength(x).toFixed(0)}</span></div>`; }).join('');
    const WW = g.worldWars || [];
    if (WW.length) {
      h += '<h4>World wars</h4>';
      for (const r of WW) {
        const names = ids => ids.map(id => esc(g.countries[id].name)).join(', ');
        const out = r.end == null ? '<span class="bad">raging</span>' : r.outcome === 'stalemate' ? 'ended in an armistice' : `won by ${names(r.victors || [])}${r.treaty ? ` · ${esc(r.treaty)}` : ''}`;
        h += `<div class="card small"><b>The ${esc(r.name)}</b> <span class="muted">${gameDate(g, r.start).split(' ')[1]}–${r.end != null ? gameDate(g, r.end).split(' ')[1] : ''}</span><br>Began as the ${esc(r.origin)} · ${out}<br><span class="muted">${names(r.a)} against ${names(r.b)}</span></div>`;
      }
    }
    const top = figuresOfTheAge(g, 8);
    if (top.length) {
      h += '<h4>Figures of the age</h4><div class="card">';
      for (const { f, c: x } of top) {
        if (f.role === 'figure') h += this.figureRow(x, f, x.id === c.id);
        else h += `<div class="person"><div class="pp">${portraitSVG(f, { size: 48, gov: x.gov })}</div><div class="pinfo"><div class="ptitle">⚔ General · ${esc(x.name)}</div><div><b>${esc(f.name)}</b>, ${f.age}</div><div class="small">Battles won ${f.won || 0} · lost ${f.lost || 0}</div><div>${this.traitChips(f)}</div>${bar('Renown', f.renown, { color: 'var(--gold)' })}</div></div>`;
      }
      h += '</div>';
    }
    if ((g.hall || []).length) h += `<h4>Remembered</h4><table class="list"><tr><th>Name</th><th>Nation</th><th>Known for</th></tr>${g.hall.slice(0, 12).map(e => `<tr><td>${FIGURE_KINDS[e.kind] ? FIGURE_KINDS[e.kind].icon : ''} ${esc(e.name)} <span class="muted small">${e.born}–${e.died}</span></td><td>${esc(e.nation)}</td><td class="small"><i>${esc(e.work)}</i></td></tr>`).join('')}</table>`;
    return h;
  },

  // Where a technology is coming from, or came from (techspread.js): the machines, migrants and students that carry it.
  techOriginLine(c, g, id, done) {
    if (typeof spreadOrigin !== 'function') return '';
    const R = c.research, cost = TECHS[id].cost;
    const name = x => esc(spreadPhrase(g, x));
    if (done) {
      const O = R.origin && R.origin[id];
      if (!O || !O.by.length) return '';
      return `<div class="small muted">${O.own < 0.005 ? 'Learned wholly from abroad' : `${pct(1 - O.own)} learned from abroad`}: ${O.by.map(x => `${name(x)} (${pct(x[2])})`).join(', ')}.</div>`;
    }
    const banked = (R.learn && R.learn[id]) || 0, fr = R.from && R.from[id];
    if (!fr || !(banked > 0 || id === R.current)) return '';
    const by = Object.keys(fr).map(k => [+k.slice(2), k[0], fr[k]]).sort((a, b) => b[2] - a[2]).slice(0, 3);
    if (!by.length) return '';
    return `<div class="small muted">${id === R.current ? 'Know-how from abroad so far' : `Know-how banked from abroad: ${pct(Math.min(1, banked / cost))} of the cost`} (${by.map(x => name(x)).join(', ')})${id === R.current ? '' : '; our works adopt it on their own once it covers the cost'}.</div>`;
  },

  // Know-how from abroad: the ties that carry other nations' technology to us (techspread.js).
  viewKnowHow(c, g) {
    const R = spreadState(c), T = spreadTies(g, c), nm = id => esc(g.countries[id] ? g.countries[id].name : '?');
    const rows = [];
    const mach = [];
    for (const f in T.mach) for (const id in T.mach[f]) if (T.mach[f][id] >= 0.01) mach.push([f, +id, T.mach[f][id]]);
    mach.sort((a, b) => b[2] - a[2]);
    if (mach.length) rows.push(`<div class="small" style="margin:3px 0"><b>Machines bought abroad:</b> ${mach.slice(0, 4).map(x => `${pct(Math.min(1, x[2]))} of our ${x[0].toLowerCase()} goods from ${nm(x[1])}`).join('; ')}.</div>`);
    if (T.mig.length) rows.push(`<div class="small" style="margin:3px 0"><b>Skilled workers arrived last year:</b> ${T.mig.slice(0, 4).map(x => `${fmtPopPlain(x.n)} from ${nm(x.id)}`).join('; ')}.</div>`);
    const st = Object.keys(T.students).map(id => [+id, T.students[id]]).sort((a, b) => b[1] - a[1]);
    if (st.length) rows.push(`<div class="small" style="margin:3px 0"><b>Our students abroad:</b> ${st.map(x => `${fmtPopPlain(x[1])} at the universities of ${nm(x[0])}`).join('; ')}.</div>`);
    if (T.alumni.length) rows.push(`<div class="small" style="margin:3px 0"><b>Graduates home from abroad:</b> ${T.alumni.slice(0, 4).map(x => `${fmtPopPlain(x.n)} from ${nm(x.id)} (${pct(x.share, 1)} of our graduates)`).join('; ')}.</div>`);
    const now = R._in && R._in.pts > 0 && R.current ? `<p class="small">This month ${R._in.pts.toFixed(1)} points of ${esc(TECHS[R.current].name)} came from abroad.</p>` : '';
    return `<div class="card"><h3>Know-how from abroad</h3>
      <p class="small muted">Technology crosses borders only with what crosses them: machines bought from nations that know it, skilled workers who settle here, and students home from foreign universities. Their know-how is banked toward each technology we lack (${pct(spreadAbsorb(c))} is taken in, as far as our people can read). Our academy picks it up when it turns to that project; once the bank covers the cost, our works adopt it on their own. A technology kept secret travels in no machines.</p>
      ${rows.join('') || '<p class="small muted">No ties bring know-how from abroad at the moment.</p>'}${now}
      <label class="small"><input type="checkbox" data-act="studyabroad" ${R.study ? 'checked' : ''}> Send scholarship students to study abroad each September (the state pays their fees and keep to the host)</label></div>`;
  },

  viewResearch(c, g) {
    const R = ensureResearch(c);
    const rate = researchRate(c);
    const cur = R.current ? TECHS[R.current] : null;
    let h = `<div class="card"><h3>Research</h3>
      ${cur ? `<div class="kv"><span>Researching <b>${cur.name}</b></span><span>${Math.floor(R.progress)} / ${cur.cost}</span></div>${bar('', R.progress / cur.cost * 100, { text: `~${Math.ceil((cur.cost - R.progress) / rate)} months`, color: 'var(--accent2)' })}`
        : `<div class="alert warn">No research project selected. Pick one below${R.auto ? '' : ', or let the academy choose'}; our scientists are idle.</div>`}
      <label class="small"><input type="checkbox" data-act="researchauto" ${R.auto ? 'checked' : ''}> Let the academy choose the next project when the queue is empty (by our government's tastes and our inventors' fields)</label>
      ${(R.queue || []).length ? `<h4>Research queue</h4>${R.queue.map((id, i) => `<div class="kv small"><span>${i + 1}. ${esc(TECHS[id].name)}${techAvailable(c, id) ? '' : ' <span class="muted">(waits for its prerequisites)</span>'}</span><span>${TECHS[id].cost} pts <a href="#" data-act="unqueueresearch" data-id="${id}" title="Remove from the queue">✕</a></span></div>`).join('')}` : ''}
      <p class="small muted">${rate.toFixed(1)} research points per month, from education spending, literacy (${pct(c.econ.literacy)}), the size of the economy${inventorBonus(c) > 0.005 ? ` and our inventors (+${pct(inventorBonus(c))}, see the Leader tab)` : ''}. Switching projects loses half the progress. ${R.done.length} of ${TECH_KEYS.length} technologies discovered.</p></div>`;
    if (typeof spreadTies === 'function') h += this.viewKnowHow(c, g);
    for (const cat of TECH_CATS) {
      h += `<div class="card"><h3>${cat}</h3>`;
      for (const id of TECH_KEYS.filter(k => TECHS[k].cat === cat)) {
        const T = TECHS[id], done = R.done.includes(id), avail = techAvailable(c, id);
        const reqs = T.req.filter(r => !R.done.includes(r)).map(r => TECHS[r].name);
        h += `<div class="tech ${done ? 'done' : avail ? 'avail' : 'locked'}${R.current === id ? ' cur' : ''}"><div><b>${done ? '✓ ' : ''}${T.name}</b> <span class="small muted">${T.cost} pts</span><div class="small">${T.desc}</div>
          ${reqs.length ? `<div class="small muted">Requires ${reqs.join(', ')}</div>` : ''}${this.techOriginLine(c, g, id, done)}</div>
          <div>${avail ? `<button class="small ${R.current === id ? 'active' : ''}" data-act="research" data-id="${id}" ${R.current === id ? 'disabled' : ''}>${R.current === id ? 'In progress' : 'Research'}</button>` : ''}
          ${!done && R.current !== id ? `<button class="small" data-act="queueresearch" data-id="${id}" ${(R.queue || []).includes(id) ? 'disabled' : ''} title="Research it after the current project and the ones queued before it">${(R.queue || []).includes(id) ? 'Queued' : 'Queue'}</button>` : ''}</div></div>`;
      }
      h += '</div>';
    }
    return h;
  },
});
