'use strict';
// Modal dialogs: pending events and decisions, setup, menu, help, campaign briefings.

Object.assign(UI, {
  showAppointModal(post) {
    const g = App.game, c = this.player();
    const P = CABINET_POSTS[post];
    const list = candidatesFor(g, c, post);
    const cur = c.cabinet[post];
    this.openModal({
      title: `Appoint ${P.name}`, wide: true, dismiss: true,
      body: `<p class="small">${P.desc} The key skill is <b>${SKILLS[P.skill]}</b>.${cur ? ` Replacing ${esc(cur.name)} will upset the ${FACTIONS[cur.faction] ? FACTIONS[cur.faction].name.toLowerCase() : 'public'} (−4).` : ''} New candidates come forward every year.</p>`,
      buttons: list.map(ch => ({
        cls: 'cand',
        label: `<div class="pp">${portraitSVG(ch, { size: 64, gov: c.gov })}</div><div class="pinfo"><div><b>${esc(ch.name)}</b>, ${ch.age} ${this.factionTag(ch)}</div>
          <div>${this.traitChips(ch)}</div>${ch.goal && GOALS[ch.goal] ? `<div class="small" title="${esc(GOALS[ch.goal].desc)}">Wants: <b>${GOALS[ch.goal].icon} ${esc(GOALS[ch.goal].name)}</b></div>` : ''}${this.skillBars(ch, P.skill)}
          <div class="small">Loyalty ${Math.round(ch.loyalty)} · <span class="${ch.skills[P.skill] >= 5 ? 'good' : 'bad'}">${P.text(ch.skills[P.skill] - 5)}</span></div></div>`,
        fn: () => { const r = appointMinister(g, post, ch.id); this.toast(r.msg, r.ok ? 'good' : 'bad'); },
      })).concat([{ label: 'Cancel' }]),
    });
  },

  // The war screen: any war, ours or not, running or past (read-only; ui-views.js warScreenHtml).
  showWarScreen(id, past) {
    const g = App.game;
    if (!g) return;
    const w = past ? (g.pastWars || []).find(x => x.id === id) : (g.wars.find(x => x.id === id) || (g.pastWars || []).find(x => x.id === id));
    if (!w) { this.toast('No record of that war.', 'info'); return; }
    const over = past || !g.wars.includes(w);
    this.openModal({ title: `⚔ ${esc(w.name)}`, wide: true, dismiss: true, body: this.warScreenHtml(g, w, over), buttons: [{ label: 'Close' }] });
  },

  // A movement has taken to the streets: where it stands, what happens next,
  // and what each response would cost and do.
  showMovementCrisis(it) {
    const g = App.game, c = this.player(), k = it.key;
    const def = MOVEMENTS[k], m = ensureMovements(c)[k];
    const demand = demandText(c, k);
    const wants = movementGov(g, c, k), topples = wants && wants !== c.gov;
    const weak = c.stability < UPRISING.stability;
    const row = (l, v) => `<div class="kv"><span>${l}</span><span>${v}</span></div>`;
    let body = `<p>${m.leader ? `<b>${esc(m.leader.name)}</b> leads` : 'There are'} mass strikes and demonstrations across ${esc(c.name)}. Their demand: <b>${esc(demand)}</b>.</p>` +
      row('Support', `${pct(m.support / 100)} of the population`) +
      row('Radicalism', `${Math.round(m.radicalism)} <span class="muted">(they act above ${UPRISING.radicalism})</span>`) +
      row('Stability', `<span class="${weak ? 'bad' : 'good'}">${Math.round(c.stability)}</span> <span class="muted">(they can seize power below ${UPRISING.stability})</span>`) +
      (topples ? row('They want', `a ${esc(GOVS[wants].name)}`) : '');
    if (!topples) body += `<div class="alert warn" style="margin-top:10px">They don't seek to overthrow the ${esc(GOVS[c.gov].name)}, but every wave of strikes raises unrest and lowers stability.</div>`;
    else if (weak) body += `<div class="alert bad" style="margin-top:10px">This is the warning. For the next two years, if radicalism climbs back above ${UPRISING.radicalism} while stability is below ${UPRISING.stability}, they can rise up and take power: about ${pct(uprisingChance({ support: Math.max(m.support, UPRISING.support), radicalism: 80 }))} a month at radicalism 80.</div>`;
    else body += `<div class="alert warn" style="margin-top:10px">While stability stays at ${UPRISING.stability} or above they can strike but not take power. If it falls below ${UPRISING.stability} in the next two years and radicalism climbs back above ${UPRISING.radicalism}, they can rise up.</div>`;
    const enactNote = k === 'liberal' && GOVS[c.gov].elections !== 'free' ? ` This ends the ${esc(GOVS[c.gov].name)}.`
      : k === 'monarchist' ? ' The crown returns.' : k === 'clerical' ? ' Clergy +15, intelligentsia −10.' : '';
    const effects = {
      enact: `${esc(demand)}.${enactNote} Radicalism −40, support −30%.`,
      suppress: (() => {
        if (crackdownWhyNot(g, c, [k])) return '';
        const P = crackdownPreview(g, c, [k]), x = P.per[0];
        return `${fmtPop(P.police)} police for about ${P.months} months at ${fmtMoney(P.pay)} a month, after ${fmtPop(x.goal)} of its ${fmtPop(x.organizers)} organizers; ${pct(x.hold)} of them are where our hold reaches.${P.short ? ' <span class="bad">Likely to fall short.</span>' : ''} Those arrested go to prison and their cells go quiet, but the movement grows angrier. Freedom and the intelligentsia suffer. ${m.radicalism > 60 ? '<span class="bad">Radicalism is high: they will fight the police and riot.</span>' : ''}`;
      })(),
      coopt: m.leader ? `${pct(cooptChance(c, m))} chance ${esc(m.leader.name)} joins the government: radicalism −40%, support −15%, and a council salary of ${fmtMoney(COOPT_SALARY * (c.gdpNom || c.gdp))}. If they refuse, we can try again in a year.` : 'The movement has no leader to win over.',
    };
    const buttons = Object.entries(MOVEMENT_ACTIONS).map(([a, A]) => {
      const why = movementActionBlock(c, k, a, g);
      return {
        cls: 'opt', disabled: !!why,
        label: `<div class="lbl">${a === 'coopt' && m.leader ? `Co-opt ${esc(m.leader.name)}` : A.name}</div><div class="small muted">${why ? `<span class="bad">${esc(why)}</span>` : effects[a]}</div>`,
        fn: () => { const r = movementAction(g, k, a); this.track('move:' + a, r.ok); this.toast(r.msg, r.ok ? 'good' : 'bad'); },
      };
    });
    buttons.push({ cls: 'opt', label: `<div class="lbl">Wait and watch</div><div class="small muted">Do nothing for now. You can still act from the Politics tab.</div>` });
    this.openModal({
      art: sceneSVG('crowd', 'mov' + k + g.month), kicker: `${def.icon} ${esc(def.name)} · ${gameDate(g)}`,
      title: `The ${esc(def.name)} Takes to the Streets`, body: this.withPortrait(it.charId, body), buttons,
    });
  },

  // An uprising breaks out: the player chooses to crush it (risking civil war), negotiate, or step down.
  showUprisingDialog(it) {
    const g = App.game, c = this.player(), u = it.uprising;
    if (!c || !c.alive || !u) { this.processPending(); return; }
    const f = crushForces(g, c, u), sp = planCivilSplit(g, c, u);
    const patron = u.patronId != null ? g.countries[u.patronId] : null;
    const provNames = sp.provIds.slice(0, 5).map(id => esc(g.world.provinces[id].name)).join(', ');
    const totF = Math.max(1, f.stateForce + f.rebelForce);
    const statePct = clamp(Math.round(f.stateForce / totF * 100), 8, 92);
    const rebCol = GOVS[u.gov] ? GOVS[u.gov].color : '#c44';
    const row = (l, v) => `<div class="kv"><span>${l}</span><span>${v}</span></div>`;
    let body = `<p><b>${esc(u.leader ? u.leader.name : 'Rebel leaders')}</b> calls the <b>${esc(u.name)}</b> to arms across ${esc(c.name)}, demanding a <b>${esc(GOVS[u.gov].name)}</b>.</p>` +
      `<div class="cw-bar" title="State forces ${f.stateForce} vs. Rebel strength ${f.rebelForce}"><i style="width:${statePct}%;background:${c.color}"></i><i style="width:${100 - statePct}%;background:${rebCol}"></i></div>` +
      row('State forces (army, officers, police)', `<b>${f.stateForce}</b> <span class="muted">(military loyalty ${f.militaryLoyalty}, officers ${f.officerLoyalty})</span>`) +
      row('Rebel strength', `<b class="bad">${f.rebelForce}</b>${patron ? ` <span class="bad">(armed by ${esc(patron.name)})</span>` : ''}`) +
      row('Chance a crackdown succeeds', `<b class="${f.chance >= 0.55 ? 'good' : f.chance >= 0.35 ? 'warn' : 'bad'}">${pct(f.chance)}</b>`) +
      (sp.provIds.length ? row('Provinces ready to revolt', `${sp.provIds.length} of ${c.provinceCount} (${provNames}${sp.provIds.length > 5 ? ', …' : ''})`) : '');
    const buttons = [
      {
        cls: 'opt',
        label: `<div class="lbl">Crush the uprising (${pct(f.chance)} chance)</div><div class="small muted">Send the army and police in. If it holds, ${esc(u.leader ? u.leader.name : 'their leaders')} are arrested and the ${esc(FACTIONS[u.ig].name.toLowerCase())} lose clout for years — but martyrs store up bitterness. If it fails, <b>civil war erupts</b> (${sp.provIds.length} province${sp.provIds.length === 1 ? '' : 's'} and ~${pct(sp.armyShare)} of the army break away).</div>`,
        fn: () => { const r = resolveUprising(g, c, u, 'crush'); this.toast(r.msg, r.outcome === 'crushed' ? 'good' : 'bad'); },
      },
      {
        cls: 'opt',
        label: `<div class="lbl">Negotiate and concede</div><div class="small muted">${u.demand ? esc(u.demand.text) : 'Make broad concessions'} and bring ${esc(u.leader ? u.leader.name : 'their leader')} into the cabinet. Legitimacy −5, but civil war is averted.</div>`,
        fn: () => { const r = resolveUprising(g, c, u, 'negotiate'); this.toast(r.msg, 'info'); },
      },
      {
        cls: 'opt',
        label: `<div class="lbl">Step down</div><div class="small muted">Hand power over peacefully to the ${esc(GOVS[u.gov].name)} and avoid bloodshed.</div>`,
        fn: () => { const r = resolveUprising(g, c, u, 'stepdown'); this.toast(r.msg, 'info'); },
      },
    ];
    this.openModal({
      art: sceneSVG('revolution', 'upr' + g.month), kicker: `Uprising · ${esc(c.name)} · ${gameDate(g)}`,
      title: `The ${esc(u.name)} Rises Up`, body: this.withPortrait(it.charId, body), buttons,
    });
  },

  // Civil war outbreak: choose which side to lead. Losing the civil war ends the game.
  showCivilWarChoiceDialog(it) {
    const g = App.game, gov = g.countries[it.govId], reb = g.countries[it.rebelId];
    if (!gov || !reb || !gov.alive || !reb.alive) { this.processPending(); return; }
    const sG = strength(gov), sR = strength(reb), govPct = clamp(Math.round(sG / Math.max(1e-6, sG + sR) * 100), 10, 90);
    const sideCard = (x, label) => `<div class="cw-side" style="border-top:3px solid ${x.color}"><div class="cw-side-head">${flagSVG(x, 26, 17)} <span>${esc(formalName(x))}</span></div><div class="small muted">${label} · ${govBadge(x.gov)}</div><div class="small" style="margin-top:4px"><b>${x.provinceCount}</b> provinces · ${fmtPop(x.pop)}<br>Strength <b>${strength(x).toFixed(0)}</b></div></div>`;
    const body = `<p>The crackdown has failed and the nation has torn in two. ${it.defectedCount ? `<b>${it.defectedCount}</b> general${it.defectedCount > 1 ? 's have' : ' has'} defected to the rebels.` : 'Armies are forming on both sides.'}</p>` +
      `<div class="cw-versus">${sideCard(gov, 'Government')}${sideCard(reb, 'Revolution')}</div>` +
      `<div class="cw-bar" title="Strength balance: ${sG.toFixed(0)} vs ${sR.toFixed(0)}"><i style="width:${govPct}%;background:${gov.color}"></i><i style="width:${100 - govPct}%;background:${reb.color}"></i></div>` +
      `<div class="alert bad" style="margin-top:10px">Choose your side. Victory reunites the nation under your rule; <b>if your side loses the civil war, your game is over.</b></div>`;
    this.openModal({
      art: sceneSVG('war', 'cw' + it.warId), kicker: `Civil War · ${gameDate(g)}`,
      title: `Choose Your Side`, wide: true, body: this.withPortrait(it.charId, body),
      buttons: [
        { cls: 'opt', label: `<div class="lbl">Fight for the ${esc(formalName(gov))}</div><div class="small muted">Stand with the existing government and crush the rebellion on the battlefield.</div>`, fn: () => { const r = resolveCivilWarChoice(g, it.warId, 'gov'); this.toast(r.msg, 'info'); } },
        { cls: 'opt', label: `<div class="lbl">Lead the ${esc(formalName(reb))}</div><div class="small muted">Take command of the revolution under ${esc(reb.leader ? reb.leader.name : 'the rebels')} and fight to remake the state.</div>`, fn: () => { const r = resolveCivilWarChoice(g, it.warId, 'rebel'); this.toast(r.msg, 'info'); } },
      ],
    });
  },

  // Separatist crisis: concede autonomy, let the region leave peacefully, or fight a war of secession.
  showSecessionDialog(it) {
    const g = App.game, c = this.player(), info = it.info;
    if (!c || !c.alive || !info) { this.processPending(); return; }
    const row = (l, v) => `<div class="kv"><span>${l}</span><span>${v}</span></div>`;
    const body = `<p>Separatists in <b>${esc(info.name)}</b> have declared the authority of ${esc(c.name)} at an end across ${info.provCount} province${info.provCount > 1 ? 's' : ''}.</p>` +
      row('Region population', `${fmtPop(info.pop)} (${pct(info.pop / Math.max(1, c.pop))} of the nation)`) +
      row('Status', info.alreadyAuto ? 'Already autonomous' : 'Under direct administration');
    const buttons = [];
    if (!info.alreadyAuto) {
      buttons.push({
        cls: 'opt',
        label: `<div class="lbl">Concede autonomy</div><div class="small muted">Make ${esc(info.name)} an autonomous region (less tax and fewer soldiers, but the union holds and separatism falls).</div>`,
        fn: () => { const r = resolveSecession(g, c, info, 'autonomy'); this.toast(r.msg, 'info'); },
      });
    }
    buttons.push({
      cls: 'opt',
      label: `<div class="lbl">Fight a war of secession</div><div class="small muted">Refuse to let ${esc(info.name)} go. They take up arms and we march to restore the union.</div>`,
      fn: () => { const r = resolveSecession(g, c, info, 'fight'); this.toast(r.msg, 'bad'); },
    });
    buttons.push({
      cls: 'opt',
      label: `<div class="lbl">Let them go peacefully</div><div class="small muted">Recognize ${esc(info.name)}'s independence (legitimacy −4, warm relations, no war).</div>`,
      fn: () => { const r = resolveSecession(g, c, info, 'release'); this.toast(r.msg, 'info'); },
    });
    this.openModal({
      art: sceneSVG('crowd', 'sec' + g.month), kicker: `Secession Crisis · ${esc(c.name)} · ${gameDate(g)}`,
      title: `${esc(info.name)} Rises for Independence`, body, buttons,
    });
  },

  // A great-power crisis (greatcrises.js): pressing a claim, the nation the demand is made on, a power asked
  // to take a side, or a side's leader choosing at a stage. The sides and each power's stake are shown.
  showPowerCrisis(it, done) {
    const g = App.game, c = this.player();
    if (!c || !c.alive) { this.processPending(); return; }
    const name = id => esc(g.countries[id].name);
    const stakeList = side => side.map(s => `<li><b>${esc(s.name)}</b>${s.why.length ? `: ${s.why.map(esc).join('; ')}` : ''}</li>`).join('');
    const sides = b => `<div class="small"><b>With ${esc(b.claimant)}:</b><ul>${stakeList(b.a)}</ul><b>With ${esc(b.object)}:</b><ul>${stakeList(b.b)}</ul></div>`;
    const opt = (title, note, fn, cls) => ({ cls: cls || 'opt', label: `<div class="lbl">${title}</div><div class="small muted">${note}</div>`, fn });
    if (it.role === 'demand') {
      const X = g.countries[it.object], D = g.countries[it.protector];
      if (!X || !X.alive || !D || !D.alive) { this.processPending(); return; }
      const what = it.cause === 'kin' ? `the provinces where our people live (${(it.provs || []).map(pid => esc(g.world.provinces[pid].name)).join(', ')})` : 'the money it owes us';
      this.openModal({
        art: sceneSVG('diplomacy', 'gpd' + g.month), kicker: `Great-power crisis · ${gameDate(g)}`, title: `Press Our Claim on ${esc(X.name)}?`,
        body: `<p>Our nationalists and our ministers say the time has come to demand ${what} from ${esc(formalName(X))}: ${it.why.map(esc).join(' and ')}.</p><p>${esc(D.name)} would stand behind ${esc(X.name)} (${(it.protectorWhy || []).map(esc).join('; ') || 'its interests are at stake'}). The other powers would take sides. It can end in a conference, in one side backing down, or in war.</p>`,
        buttons: [
          opt('Make the demand', 'Open a crisis. Backing down later will cost legitimacy at home, more under a free press.', () => done(resolveCrisisChoice(g, it, 'press')), 'opt'),
          opt('Let it rest', 'Nothing happens; the grievance remains.', () => done(resolveCrisisChoice(g, it, 'rest'))),
        ],
      });
      return;
    }
    const cr = crisisById(g, it.crisis);
    if (!cr || cr.end != null) { this.processPending(); return; }
    const b = crisisBrief(g, cr);
    const head = `<p>${esc(b.claimant)} demands ${b.demand ? `the provinces of ${esc(b.object)} where its people live (${b.demand.map(esc).join(', ')})` : `that ${esc(b.object)} pay what it owes`}: ${b.why.map(esc).join(' and ')}. ${esc(b.protector)} stands behind ${esc(b.object)}.</p>${sides(b)}<p class="small muted">If it came to war now, ${esc(b.claimant)}'s side would have about a ${pct(b.oddsA)} chance. Temperature ${b.heat} of 100 · stage ${b.stage} of ${b.stages}${b.mediator ? ` · ${esc(b.mediator)} offers to mediate` : ''}.</p>`;
    const kicker = `Crisis over ${esc(b.object)} · ${gameDate(g)}`;
    if (it.role === 'object') {
      this.openModal({
        art: sceneSVG('diplomacy', 'gpo' + g.month), kicker, title: 'The Powers Quarrel Over Us', body: head,
        buttons: [
          opt(`Stand firm and trust ${esc(b.protector)}`, 'Our protector leads our side; it may still back down and leave us to give way alone.', () => done(resolveCrisisChoice(g, it, 'firm')), 'opt'),
          opt('Give way now', 'Meet the demand to keep the peace. A humiliation at home.', () => done(resolveCrisisChoice(g, it, 'yield'))),
        ],
      });
      return;
    }
    if (it.role === 'side') {
      const lead = crisisLeader(cr, it.side);
      this.openModal({
        art: sceneSVG('diplomacy', 'gps' + g.month), kicker, title: `${name(lead)} Asks for Our Support`,
        body: `${head}<p>Our stake: ${(it.why || []).map(esc).join('; ')}.</p>`,
        buttons: [
          it.side === 'a' ? opt(`Stand with ${esc(b.claimant)}`, 'If it comes to war, we fight at its side.', () => done(resolveCrisisChoice(g, it, 'a')))
            : opt(`Stand with ${esc(b.object)} and ${esc(b.protector)}`, 'If it comes to war, we fight at their side.', () => done(resolveCrisisChoice(g, it, 'b'))),
          opt('Stay out of it', `${name(lead)} asked us: relations with it suffer, and it remembers.`, () => done(resolveCrisisChoice(g, it, 'out'))),
        ],
      });
      return;
    }
    if (it.role === 'lead') {
      const v = crisisValues(g, cr, c.id);
      const best = ['firm', 'confer', 'back'].sort((x, y) => v[y] - v[x])[0];
      const fin = cr.final;
      this.openModal({
        art: sceneSVG(fin ? 'war' : 'diplomacy', 'gpl' + cr.id + ':' + cr.stage), kicker, title: fin ? 'The Deadline: War or Peace' : 'The Crisis Deepens',
        body: `${head}<p class="small muted">Our ministers weigh it: our stake ${v.parts.stake.toFixed(1)}, our side's chance in a war ${pct(v.parts.win)}, appetite ${v.parts.hawk.toFixed(1)}, what a war would cost us ${v.parts.dove.toFixed(1)}. They lean to: <b>${GPCRISIS_CHOICES[best].name.toLowerCase()}</b>.</p>`,
        buttons: [
          opt(GPCRISIS_CHOICES.firm.name, fin ? (cr.claimant === c.id ? 'We go to war if they do not give way.' : 'We fight if they attack.') : 'Raise the stakes; the other side may give way.', () => done(resolveCrisisChoice(g, it, 'firm')), fin ? 'danger' : 'opt'),
          opt(GPCRISIS_CHOICES.confer.name, `If both sides agree, a conference settles it by the balance of strength, and binds us to five years of peace.${v.parts.face > 0.05 ? ' As things stand it would go against us, and cost us face at home, though less than backing down.' : ''}`, () => done(resolveCrisisChoice(g, it, 'confer'))),
          opt(GPCRISIS_CHOICES.back.name, `Give way. Costs legitimacy at home${pressStrength(c) > 0.6 ? ' (our free press will make much of it)' : ''}${v.parts.tied > 1 ? `, all the more after we stood firm ${((cr.stands || {})[c.id]) === 1 ? 'once' : `${(cr.stands || {})[c.id]} times`} in public` : ''}, angers the officers and the nationalists, and is remembered.`, () => done(resolveCrisisChoice(g, it, 'back'))),
        ],
      });
      return;
    }
    this.processPending();
  },

  withPortrait(charId, html) {
    const g = App.game;
    if (!charId || !g) return html;
    let ch = null, owner = null;
    for (const c of g.countries) { const x = c.alive && findCharacter(c, charId); if (x) { ch = x; owner = c; break; } }
    if (!ch) return html;
    return `<div class="speaker"><div>${portraitSVG(ch, { size: 84, gov: owner.gov })}<div class="small muted" style="text-align:center;max-width:90px">${esc(ch.name)}<br>${esc(roleTitle(owner, ch))}</div></div><div>${html}</div></div>`;
  },

  showReleaseModal(coreId) {
    const g = App.game, c = this.player(), N = g.countries[coreId];
    const gr = releasableGroups(g, c).find(x => x.core === coreId);
    if (!gr) return;
    const done = r => { this.toast(r.msg, r.ok ? 'good' : 'bad'); this.track('release', r.ok); };
    if (N.alive) {
      this.openModal({ title: `Return Land to ${esc(N.name)}?`, dismiss: true, row: true,
        body: `<p>Hand ${gr.provs.length} province${gr.provs.length > 1 ? 's' : ''} (${gr.provs.map(p => esc(p.name)).join(', ')}) back to the ${esc(formalName(N))}. Our infamy falls and relations improve.</p>`,
        buttons: [{ label: 'Cancel' }, { label: 'Return the land', cls: 'primary', fn: () => done(releaseNation(g, c.id, coreId)) }] });
      return;
    }
    this.openModal({ title: `Restore ${esc(N.name)}?`, dismiss: true,
      body: `<p>Revive the fallen nation of ${esc(N.name)} in ${gr.provs.length} province${gr.provs.length > 1 ? 's' : ''} we hold: ${gr.provs.map(p => esc(p.name)).join(', ')}. It gets a new government and leaders. As our subject it pays tribute and fights in our wars; as an independent nation it will simply remember our generosity.</p>`,
      buttons: [
        { label: `Restore as an independent ${GOVS[c.gov].name}`, cls: 'primary', fn: () => done(releaseNation(g, c.id, coreId, { gov: c.gov })) },
        { label: 'Restore as our protectorate', fn: () => done(releaseNation(g, c.id, coreId, { gov: c.gov, subject: 'protectorate' })) },
        { label: 'Restore as our puppet', fn: () => done(releaseNation(g, c.id, coreId, { gov: c.gov, subject: 'puppet' })) },
        { label: 'Cancel' },
      ] });
  },

  showPeaceModal(warId) {
    const g = App.game, c = this.player();
    const war = g.wars.find(w => w.id === warId);
    if (!war) return;
    const wait = peaceOfferWait(g, war);
    const enemy = g.countries[(war.a.includes(c.id) ? war.b : war.a)[0]];
    const score = warScore(g, war, c.id);
    const canRegime = enemy.gov !== c.gov;
    // Clauses only treaties carry (treaties.js): reparations in a good we import, open ports, a demilitarized border.
    const kinds = typeof treatyKindGoods === 'function' ? treatyKindGoods(g, c.id, enemy.id).slice(0, 4) : [];
    const canPorts = typeof treatyTradeTo === 'function' && treatyTradeTo(g, c.id, enemy.id) > 0;
    const dmzN = typeof dmzProvinces === 'function' ? dmzProvinces(g, c.id, enemy.id).length : 0;
    const body = `<p>War score: <b class="${score >= 0 ? 'good' : 'bad'}">${fmtSigned(score, 0)}</b> (provinces taken and enemy exhaustion). The more you demand, the less likely ${esc(enemy.name)} is to accept.</p>
      <div class="form-row"><label>Provinces</label><input type="range" id="pt-prov" min="0" max="3" value="0" style="flex:1"><b id="pt-prov-v" style="width:20px">0</b></div>
      <label class="small"><input type="checkbox" id="pt-rep"> Reparations: 3% of their GDP a year for five years</label>${kinds.length ? ` <select id="pt-kind" class="small"><option value="">all in money</option>${kinds.map(k => `<option value="${k.g}">${Math.round(k.share * 100)}% in ${esc(GOODS[k.g].name.toLowerCase())}</option>`).join('')}</select>` : ''}<br>
      ${kinds.length ? `<p class="small muted" style="margin:0 0 4px 20px">Paid in goods, the reparations need no foreign money: their state buys the ${esc(GOODS[kinds[0].g].name.toLowerCase())} we import on its own market, ships it, and ours sells it here.</p>` : ''}
      ${canPorts ? `<label class="small"><input type="checkbox" id="pt-ports"> Open their ports: our goods enter free of duty for ${TREATY.PORTS_YEARS} years, and they may not embargo us</label><br>` : ''}
      ${dmzN ? `<label class="small"><input type="checkbox" id="pt-dmz"> Demilitarize their border with us (${dmzN} province${dmzN > 1 ? 's' : ''}) for ${TREATY.DMZ_YEARS} years: no troops there, so it falls easily if war comes</label><br>` : ''}
      ${canRegime ? `<label class="small"><input type="checkbox" id="pt-reg"> Impose our system: make them a ${GOVS[c.gov].name}</label><br>` : ''}
      ${enemy.overlord == null && c.overlord == null ? `<label class="small"><input type="checkbox" id="pt-sub"> Make them our vassal (our puppet, if we also impose our system)</label>` : ''}
      <p style="margin-top:12px">Chance they accept: <b id="pt-chance"></b></p><p class="small muted">Costs no political capital. If they refuse, we lose standing (legitimacy −2, war exhaustion +2) and they won't hear new terms for ${mandateWait(g, c, 6)} months. Infamy: +${INFAMY.peaceProvince} per province, +${INFAMY.reparations} for reparations, +2 for open ports, +1 for a demilitarized border, +${INFAMY.regime} for imposing our system (current: ${Math.round(c.infamy || 0)}). The terms are written into a treaty both nations remember.</p>`;
    const chk = id => !!($(id) && $(id).checked);
    const terms = () => ({ provinces: +$('#pt-prov').value, reparations: $('#pt-rep').checked, inKind: $('#pt-rep').checked && $('#pt-kind') && $('#pt-kind').value ? $('#pt-kind').value : undefined, ports: chk('#pt-ports'), dmz: chk('#pt-dmz'), regime: chk('#pt-reg'), subjugate: chk('#pt-sub') });
    this.openModal({
      title: `Negotiate Peace with ${esc(enemy.name)}`, body, dismiss: true, row: true,
      buttons: [{ label: 'Cancel' }, {
        label: 'Send offer', cls: 'primary', disabled: wait > 0,
        title: wait > 0 ? `They rejected our last offer and won't hear new terms for ${wait} more month${wait > 1 ? 's' : ''}.` : '',
        fn: () => {
          const r = negotiatePeace(g, warId, terms());
          this.track('diplo:peace', r.ok);
          this.toast(r.msg, r.ok ? 'good' : 'bad');
        },
      }],
      onOpen: el => {
        const upd = () => { el.querySelector('#pt-prov-v').textContent = el.querySelector('#pt-prov').value; el.querySelector('#pt-chance').textContent = pct(peaceChance(g, war, c.id, terms())); };
        el.querySelectorAll('input, select').forEach(i => i.addEventListener('input', upd));
        upd();
      },
    });
  },

  campaignCheck() {
    const g = App.game;
    // Outside the campaign (a new world started from it) or while choosing a nation, the card hides.
    if (!g || !g.campaign || this.choosing) { this.renderCampaign(); return; }
    const cs = g.campaign;
    if (cs.ended) { if (!cs.endingShown && !this.modalOpen()) this.showEnding(); return; }
    if (this.modalOpen()) return;
    // A nation open in the panel on the left counts as its relations being open (mapside.js).
    const side = typeof MapSide !== 'undefined' && MapSide.isOpen() && this.selected != null;
    const r = campaignUpdate(g, { tab: side ? 'diplomacy' : this.tab, selected: this.selected });
    this.renderCampaign();
    if (!r) return;
    if (r.completed) this.toast(`✔ ${r.completed}${r.msg ? ': ' + r.msg : ''}`, 'good');
    if (r.ending) { this.showEnding(); return; }
    if (r.brief !== undefined && g.campaign.briefed !== g.campaign.step) this.showBriefing();
  },

  track(key, ok) {
    campaignTrack(App.game, key, ok);
  },

  showBriefing() {
    const g = App.game, cs = g.campaign, step = CAMPAIGN_STEPS[cs.step];
    App.setSpeed(0);
    const c = g.countries[g.player];
    const lines = step.brief.map(([who, text]) => {
      const ch = campaignChar(g, who);
      let owner = c;
      for (const o of g.countries) if (ch && findCharacter(o, ch.id)) owner = o;
      const t = typeof text === 'function' ? text(g, c) : text;
      return `<div class="line">${ch ? portraitSVG(ch, { size: 56, gov: owner.gov }) : ''}<div><div class="who">${ch ? esc(ch.name) : ''} <span class="muted">${ch ? esc(roleTitle(owner, ch)) : ''}</span></div><div>${esc(t)}</div></div></div>`;
    }).join('');
    this.openModal({
      title: `<span class="chapter">${esc(step.chapter)}</span><br>${esc(step.title)}`, wide: true,
      body: `<div class="dialogue">${lines}</div><div class="objective">🎯 ${esc(campaignObjective(g))}</div>`,
      buttons: [{ label: 'Understood', cls: 'primary', fn: () => { campaignBriefed(g); } }],
    });
  },

  showEnding() {
    const g = App.game, cs = g.campaign;
    campaignMarkEnding(g);
    App.setSpeed(0);
    const e = cs.ending;
    this.openModal({
      title: `<span class="chapter">The First Republic · Ending</span><br>${esc(e.title)}`, wide: true,
      body: e.text.map(p => `<p>${esc(p)}</p>`).join('') + '<p class="small muted">The campaign is over, but the world goes on. Keep playing as long as you like.</p>',
      buttons: [{ label: 'Keep playing', cls: 'primary' }, { label: 'Start a new world', fn: () => { this.showSetup(false); } }],
      row: true,
    });
    this.renderCampaign();
  },

  renderCampaign() {
    const box = $('#campaign-box');
    const g = App.game;
    if (!box) return;
    if (!g || !g.campaign || g.campaign.ended || this.choosing) { box.classList.add('hidden'); this.applyHighlight(null); return; }
    const cs = g.campaign, step = CAMPAIGN_STEPS[cs.step];
    box.classList.remove('hidden');
    box.innerHTML = `<div class="cb-head"><span>${esc(step.chapter)}</span><span>${cs.step + 1}/${CAMPAIGN_STEPS.length}</span></div>
      <div class="cb-title">${esc(step.title)}</div><div class="cb-obj">🎯 ${esc(campaignObjective(g))}</div>
      ${step.hint ? `<details><summary>Hint</summary><div class="small">${esc(step.hint)}</div></details>` : ''}
      <button class="small" id="cb-brief">Briefing</button>`;
    $('#cb-brief').onclick = () => this.showBriefing();
    this.applyHighlight(cs.briefed === cs.step ? step.highlight : null);
  },

  applyHighlight(hl) {
    document.querySelectorAll('.pulse').forEach(el => el.classList.remove('pulse'));
    if (!hl) return;
    if (hl.tab && this.tab !== hl.tab) { const t = document.querySelector(`#subtabs [data-tab="${hl.tab}"]`) || document.querySelector(`#tabs [data-cat="${tabGroupOf(hl.tab)[0]}"]`); if (t) t.classList.add('pulse'); return; }
    if (hl.sel) document.querySelectorAll(hl.sel).forEach((el, i) => { if (i < 6) el.classList.add('pulse'); });
  },

  showPending(it) {
    const g = App.game;
    const c = g.countries[g.player];
    const done = msg => { if (msg) this.toast(msg, 'info'); };
    switch (it.type) {
      case 'notice':
        this.openModal({ title: esc(it.title), body: this.withPortrait(it.charId, `<p>${esc(it.text)}</p>`), buttons: [{ label: 'Continue', cls: 'primary' }] });
        break;
      case 'event': {
        const ev = eventById(it.id);
        this.openModal({
          art: sceneSVG(sceneForEvent(it.id), it.id + ':' + g.month, it.id), kicker: ev.approach && it.ctx && g.countries[it.ctx.from] ? `From abroad · ${esc(g.countries[it.ctx.from].name)} · ${gameDate(g)}` : `${esc(c.name)} · ${gameDate(g)}`,
          title: esc(ev.title), body: this.withPortrait(it.charId, `<p>${esc(it.text)}</p>`),
          buttons: eventOptions(g, c, it).map(({ o, i }) => ({
            label: `<div class="lbl">${esc(o.label)}</div><div>${describeEffects(o.fx)}</div>`, cls: 'opt',
            fn: () => { const extra = resolveEvent(g, it, i); if (extra) this.toast(`${ev.title}: ${extra}`, 'info'); },
          })),
        });
        break;
      }
      case 'election': {
        const res = it.result;
        const winner = res.results.find(r => r.id === res.winner);
        let body = `<p>Turnout: ${pct(res.turnout)}. ${res.fraud ? '<span class="warn">The ballot boxes were stuffed in our favor.</span>' : ''}</p>${this.seatBar(res)}`;
        if (res.prov) {
          const won = {};
          for (const k in res.prov) won[res.prov[k]] = (won[res.prov[k]] || 0) + 1;
          body += `<p class="small muted">${res.system === 'constituencies' ? 'Winner-takes-all constituencies: each province\'s seats go to the party that carries it.' : 'Proportional representation: seats follow the national vote.'} Provinces carried: ${Object.entries(won).sort((x, y) => y[1] - x[1]).map(([id, n]) => { const p = c.parties.find(q => q.id === id); return p ? `<span style="color:${p.color}">●</span> ${esc(p.name)} ${n}` : ''; }).join(' · ')}. See the Elections map mode.</p>`;
        }
        if (res.exposed) body += '<div class="alert bad" style="margin-top:10px">The fraud has been exposed! Stability −15, legitimacy −25.</div>';
        if (it.hung) {
          const seats = seatsOf(res);
          const mine = rulingPartyObj(c);
          body += `<p>No party has a majority (${MAJORITY} of 200 seats needed). The ${esc(mine.name)} holds ${seats[mine.id] || 0}. Who will we govern with?</p>`;
          const pname = id => c.parties.find(p => p.id === id).name;
          const buttons = it.options.map((o, i) => ({
            cls: 'opt',
            label: `<div class="lbl">Coalition with ${o.partners.map(id => esc(pname(id))).join(' and ')}: ${o.seats} seats</div><div class="small muted">They want: ${o.partners.map(id => esc(coalitionDemandText(makeDemand(c, c.parties.find(p => p.id === id))))).join('; ')}, and a cabinet post each.</div>`,
            fn: () => { this.toast(resolveCoalitionChoice(g, it, i), 'good'); },
          }));
          if (it.canMinority) buttons.push({ cls: 'opt', label: '<div class="lbl">Govern alone as a minority</div><div class="small muted">No demands, but every bill needs votes from outside the government, and it can fall at any time.</div>', fn: () => { this.toast(resolveCoalitionChoice(g, it, 'minority'), 'info'); } });
          buttons.push({ cls: 'opt', label: '<div class="lbl">Go into opposition</div><div class="small muted">Let the other parties form a government.</div>', fn: () => { this.toast(resolveCoalitionChoice(g, it, 'concede'), 'info'); } });
          this.openModal({ art: sceneSVG('election', 'hung' + g.month), kicker: 'The people have spoken', title: 'A Hung Parliament', body, buttons });
        } else if (it.won) {
          body += `<p class="good">The <b>${esc(winner.name)}</b> wins an outright majority. Legitimacy is renewed.</p>`;
          this.openModal({ art: sceneSVG('election', 'win' + g.month), kicker: 'The people have spoken', title: 'Election Victory', body, buttons: [{ label: 'Continue', cls: 'primary' }] });
        } else {
          const chance = refusalOdds(g, c);
          body += `<p>The <b>${esc(winner.name)}</b> has won. Will you accept the people's verdict?</p>
            <p class="small muted">If you concede, you keep guiding the nation under the new government. If you refuse, you need the army behind you (military loyalty ${Math.round(c.factions.military)}).</p>`;
          this.openModal({
            art: sceneSVG('election', 'loss' + g.month), kicker: 'The people have spoken', title: 'Election Defeat', body, buttons: [
              { label: 'Concede gracefully', cls: 'primary', fn: () => { const r = resolveElectionLoss(g, 'concede'); this.toast(r.msg, 'info'); } },
              { label: `Refuse to step down (about ${pct(chance)} chance it sticks)`, cls: 'danger', fn: () => { const r = resolveElectionLoss(g, 'refuse'); this.openModal({ title: r.ok ? 'The Results Are Annulled' : 'Coup Failed', body: `<p>${esc(r.msg)}</p>`, buttons: [{ label: 'Continue', cls: 'primary' }] }); } },
            ],
          });
        }
        break;
      }
      case 'movement': this.showMovementCrisis(it); break;
      case 'uprising': this.showUprisingDialog(it); break;
      case 'civilWarChoice': this.showCivilWarChoiceDialog(it); break;
      case 'secession': this.showSecessionDialog(it); break;
      case 'deposed': {
        campaignMarkDeposed(g);
        const how = it.how === 'coup' ? 'a military coup' : 'a revolution';
        this.openModal({
          art: sceneSVG('revolution', 'dep' + g.month), kicker: it.how === 'coup' ? 'Coup d\'état' : 'Revolution',
          title: 'You Have Been Overthrown',
          body: `<p>The ${esc(it.oldFormal)} has fallen to ${how}. The <b>${esc(formalName(c))}</b> now rules under ${esc(leaderLine(c))}.</p>
            <p>You lasted ${Math.floor((g.playerMonths || 0) / 12)} years and ${(g.playerMonths || 0) % 12} months.</p>
            <p class="small muted">You can carry on guiding the nation under its new regime, or start over.</p>`,
          buttons: [
            { label: 'Continue under the new regime', cls: 'primary', fn: () => { continueRegime(g); } },
            { label: 'Choose another nation', fn: () => { this.choosing = true; leaveNation(g); this.selected = null; App.setSpeed(0); } },
            { label: 'Start a new world', fn: () => { this.showSetup(false); } },
          ],
        });
        break;
      }
      // The end date (sim.js checkEndDate): the history book opens as the final chapter; the game plays on.
      case 'endDate':
        App.setSpeed(0);
        this.showHistoryBookModal('nation', { final: it.year });
        break;
      case 'gameover':
        App.setSpeed(0);
        this.openModal({
          art: sceneSVG('war', 'over' + g.month), title: 'Your Nation Has Fallen', body: `<p>${esc(it.reason)}</p>`,
          buttons: [
            { label: 'Choose another nation in this world', cls: 'primary', fn: () => { this.choosing = true; leaveNation(g); this.selected = null; } },
            { label: 'Start a new world', fn: () => { this.showSetup(false); } },
          ],
        });
        break;
      case 'allyCall': {
        const ally = g.countries[it.ally], enemy = g.countries[it.enemy];
        this.openModal({
          art: sceneSVG('war', 'ally' + g.month), kicker: 'A call to arms',
          title: 'Our Ally Calls for Aid',
          body: `<p>${it.late ? `Our ally, the ${esc(formalName(ally))}, is losing the ${esc((g.wars.find(w => w.id === it.warId) || {}).name || 'war')} against ${esc(formalName(enemy))}. They beg us to enter the war at their side.` : `${esc(formalName(enemy))} has attacked our ally, the ${esc(formalName(ally))}. They invoke our alliance and ask us to join the war.`}</p>
            <p class="small muted">Enemy strength ${strength(enemy).toFixed(0)} · ours ${strength(c).toFixed(0)}. Refusing dissolves the alliance.</p>`,
          buttons: [
            { label: 'Honor the alliance: join the war', cls: 'danger', fn: () => done(resolveAllyCall(g, it, true)) },
            { label: 'Stay out of it', fn: () => done(resolveAllyCall(g, it, false)) },
          ],
        });
        break;
      }
      case 'powerCrisis': this.showPowerCrisis(it, done); break;
      case 'peaceOffer': {
        const from = g.countries[it.from];
        const war = g.wars.find(w => w.id === it.warId);
        if (!war) { this.processPending(); return; }
        this.openModal({
          art: sceneSVG('peace', 'peace' + g.month), kicker: esc(war.name),
          title: it.terms && peaceTermsCost(it.terms) > 0 ? 'Peace Terms Demanded' : 'Peace Offer',
          body: this.withPortrait(from.leader.id, it.terms && peaceTermsCost(it.terms) > 0 ? `<p>${esc(formalName(from))} offers to end the ${esc(war.name)}, but on its terms: we must ${[it.terms.provinces ? `cede <b>${it.terms.provinces} province${it.terms.provinces > 1 ? 's' : ''}</b>${it.terms.prefer && g.world.provinces[it.terms.prefer[0]] && g.world.provinces[it.terms.prefer[0]].owner === c.id ? ` (they want ${esc(g.world.provinces[it.terms.prefer[0]].name)})` : ''}` : '', it.terms.reparations ? 'pay <b>reparations</b> (3% of our GDP a year for five years)' : '', it.terms.subjugate ? `become their <b>vassal</b>` : ''].filter(Boolean).join(' and ')}.${it.terms.aim && typeof WAR_AIM_KINDS !== 'undefined' && WAR_AIM_KINDS[it.terms.aim] ? ` They went to war for this: ${esc(WAR_AIM_KINDS[it.terms.aim].name.toLowerCase())}.` : ''}${(() => { const w = typeof treatyTermsWords === 'function' ? treatyTermsWords(g, it.terms, from.id, c.id) : []; return w.length ? ` The treaty also writes in ${w.map(esc).join('; ')}.` : ''; })()}</p><p class="small muted">War score: ${fmtSigned(warScore(g, war, c.id), 0)} in their favor.</p>` : `<p>${esc(formalName(from))} proposes a white peace to end the ${esc(war.name)}. Both sides would keep what they hold now.</p>`),
          buttons: [
            { label: 'Accept peace', cls: 'primary', fn: () => done(resolvePeaceOffer(g, it, true)) },
            { label: 'Fight on', fn: () => done(resolvePeaceOffer(g, it, false)) },
          ],
        });
        break;
      }
      case 'blocInvite': {
        const b = blocById(g, it.bloc);
        if (!b) { this.processPending(); return; }
        const T = BLOC_TYPES[b.type];
        this.openModal({
          art: sceneSVG('harbor', 'bloc' + b.id), kicker: 'Diplomacy',
          title: `Invitation: ${esc(b.name)}`,
          body: this.withPortrait(g.countries[b.leader].leader.id, `<p>The ${esc(formalName(g.countries[b.leader]))} invites us to join the <b>${esc(b.name)}</b>, a ${T.name.toLowerCase()} with ${b.members.map(m => esc(g.countries[m].name)).join(', ')}.</p><p class="small muted">${T.desc}</p>`),
          buttons: [
            { label: 'Join', cls: 'primary', fn: () => done(resolveBlocInvite(g, it, true)) },
            { label: 'Decline', fn: () => done(resolveBlocInvite(g, it, false)) },
          ],
        });
        break;
      }
      case 'payCrisis':
        if (!(c.econ && c.econ.payCrisis)) { this.processPending(); return; }
        this.payCrisisDialog();
        break;
      case 'debtCrisis':
        if (!(c.debt && c.debt.crisis > 0)) { this.processPending(); return; }
        this.debtCrisisDialog();
        break;
      case 'currencyRun':
        if (!(c.econ && c.econ.attack && onGold(c))) { this.processPending(); return; }
        this.currencyRunDialog();
        break;
      case 'bankRescue':
        if (!rescueOpen(c)) { this.processPending(); return; }
        this.bankRescueDialog();
        break;
      case 'firmRescue': {
        const f = firmsOf(c).find(x => x.id === it.firm);
        if (!firmRescueOpen(c, f)) { this.processPending(); return; }
        this.firmRescueDialog(it.firm);
        break;
      }
      case 'diploOffer': {
        const from = g.countries[it.from];
        if (!from.alive) { this.processPending(); return; }
        const what = it.kind === 'alliance' ? 'a defensive alliance' : 'a trade agreement';
        this.openModal({
          art: sceneSVG('harbor', 'dip' + g.month), kicker: 'Diplomacy',
          title: it.kind === 'alliance' ? 'Alliance Proposal' : 'Trade Proposal',
          body: `<p>The ${esc(formalName(from))} (${GOVS[from.gov].name}) proposes ${what}.</p>${it.kind === 'alliance' ? '<p class="small muted">Allies are called upon when either is attacked.</p>' : '<p class="small muted">Trade boosts growth for both.</p>'}`,
          buttons: [
            { label: 'Accept', cls: 'primary', fn: () => done(resolveDiploOffer(g, it, true)) },
            { label: 'Decline', fn: () => done(resolveDiploOffer(g, it, false)) },
          ],
        });
        break;
      }
      default:
        this.processPending();
    }
  },

  // A banking crisis as a political choice (dilemmas.js): bail out, nationalize or let the banks
  // fail. Each option shows its cost, how long lending stays frozen, who loses their savings, and
  // which interest groups gain or lose at once, before the player chooses.
  bankRescueDialog() {
    const g = App.game, c = this.player();
    if (!c || !rescueOpen(c)) return;
    const opts = rescueOptions(g, c), E = c.econ, r = Math.round;
    const sgn = v => (v >= 0 ? '+' : '') + v.toFixed(1);
    const groups = o => o.groups.length
      ? o.groups.map(x => `<span class="${x.delta > 0 ? 'good' : 'bad'}" title="${esc(x.name)}: clout ${pct(x.clout)}; loyalty ${r(x.now)} → ${r(x.after)}">${x.icon} ${esc(x.name)} ${x.delta > 0 ? '▲' : '▼'}${Math.abs(x.delta).toFixed(0)}</span>`).join(' · ')
      : '<span class="muted">No interest group reacts at once. The slump reaches them later, through lost jobs and wages.</span>';
    const line = o => {
      const cost = o.cost > 0 ? `costs the treasury <b>${fmtMoney(o.cost)}</b> (${pct(o.costShare)} of GDP)` : 'costs the treasury nothing';
      const owners = o.ownersLose ? ` Capitalists and landowners lose ${pct(RESCUE.OWNER_LOSS)} of their savings with the banks they own.` : '';
      const law = o.key === 'nationalize' ? ' The banking law becomes <b>State banks</b>, and every bank counter becomes the state\'s: the state directs lending from now on.' : o.key === 'fail' ? ` The failed banks are wound up: about ${pct(BANK_SHUT.LET_FAIL[c.laws.banking] || BANK_SHUT.LET_FAIL.regulated)} more of the bank counters close for good, and their clerks lose their places.` : '';
      return `<div class="lbl">${esc(o.name)}</div><div class="small">It ${cost}; lending stays frozen for <b>${o.months} month${o.months === 1 ? '' : 's'}</b>.${owners}${law}</div><div class="small">${groups(o)} <span class="muted">· support ${sgn(o.support)}</span></div>`;
    };
    this.openModal({
      art: sceneSVG('city', 'banks' + g.month), kicker: `${esc(c.name)} · ${gameDate(g)}`, title: 'The Banks Are Failing',
      body: `<p>Bad loans have wiped out the banks' capital and lending has stopped. Without credit, businesses cannot build or pay their debts, and the slump will spread for about <b>${Math.ceil(E.bankCrisis)} months</b>. Every answer costs someone.</p>
        <p class="small muted">The cost of each answer is the money and the losses themselves: no political capital. The choice is made once in this crisis. The AI governments of the world face the same choice and decide by their politics.</p>`,
      buttons: opts.map(o => ({ cls: 'opt', label: line(o),
        fn: () => { const res = rescueBanks(g, c, o.key); if (!res.ok) this.toast(res.msg, 'bad'); this.track('rescue:' + o.key, res.ok); } }))
        .concat([{ label: 'Decide later (Economy tab)' }]),
    });
  },

  // A firm too big to fail is failing (dilemmas.js, firm rescue): bail it out, nationalize it or let it
  // fail. Each option shows the money, the works the state would take, the jobs that would go, what the
  // banks would lose, and which interest groups gain or lose at once.
  firmRescueDialog(firmId) {
    const g = App.game, c = this.player();
    const f = c && firmsOf(c).find(x => x.id === firmId);
    if (!f || !firmRescueOpen(c, f)) return;
    const opts = firmRescueOptions(g, c, f), sgn = v => (v >= 0 ? '+' : '') + v.toFixed(1), B = opts[0].big, pv = opts[0].preview;
    const groups = o => o.groups.length
      ? o.groups.map(x => `<span class="${x.delta > 0 ? 'good' : 'bad'}" title="${esc(x.name)}: clout ${pct(x.clout)}">${x.icon} ${esc(x.name)} ${x.delta > 0 ? '▲' : '▼'}${Math.abs(x.delta).toFixed(0)}</span>`).join(' · ')
      : '<span class="muted">No interest group reacts at once. The jobless and the banks\' losses reach them later.</span>';
    const line = o => {
      let what;
      if (o.key === 'bailout') what = `The treasury pays its creditors and covers its overdraft: <b>${fmtMoney(o.cost / 1e6)}</b> (${pct(o.costShare, 2)} of GDP). In return the state takes <b>${o.stake}</b> of its works. ${esc(f.ch.name)} keeps the rest and owes us a favour; if the firm then pays its owners out of the rescue, it is a scandal waiting to happen.`;
      else if (o.key === 'nationalize') what = `The treasury pays its creditors (<b>${fmtMoney(o.cost / 1e6)}</b>, ${pct(o.costShare, 2)} of GDP) and the whole firm, ${o.stake} works, becomes the state's. ${esc(f.ch.name)}'s stake is worth nothing and is paid nothing; every other owner fears for their own.`;
      else what = `No public money. ${pv.close ? `<b>${pv.close}</b> of its works lose money and close: <b>${fmtPop(pv.jobs)}</b> jobs go.` : 'Its works all earn their keep.'} The banks sell the rest to rivals or small owners and lose <b>${fmtMoney(pv.debt / 1e6)}</b>${pv.crisis ? ', <b class="bad">more than their capital can bear: a banking crisis will follow</b>' : ''}.`;
      return `<div class="lbl">${esc(o.name)}</div><div class="small">${what}</div><div class="small">${groups(o)} <span class="muted">· support ${sgn(o.support)}</span></div>`;
    };
    const why = [B.jobs >= FIRM_FAIL.BIG_JOBS ? `${pct(B.jobs)} of the jobs outside farming` : null, B.banks >= FIRM_FAIL.BIG_BANKS ? `${pct(B.banks)} of the bank counters` : null, B.loans >= FIRM_FAIL.BIG_LOANS ? `loans worth ${pct(Math.min(1, B.loans))} of the banks' capital` : null].filter(Boolean).join(', ') || `${pct(B.jobs)} of the jobs outside farming`;
    this.openModal({
      art: sceneSVG('city', 'firm' + g.month), kicker: `${esc(c.name)} · ${gameDate(g)}`, title: `${esc(f.name)} Is Failing`,
      body: `<p>${esc(f.ch.name)}'s ${esc(f.name.replace(/^the /, ''))} cannot pay its banks: ${fmtMoney((Math.max(0, f.debt || 0) + firmBankLoans(c, f)) * (c.econ.pl || 1) / 1e6)} of loans, ${fmtPop(f.jobs || 0)} jobs. It holds ${why}: too big to let go without a decision. Every answer costs someone.</p>
        <p class="small muted">The banks wait until ${gameDate(g, f.rescue.until)}; with no answer, the firm fails. AI governments face the same choice for their own great firms and decide by their politics.</p>`,
      buttons: opts.map(o => ({ cls: 'opt', label: line(o),
        fn: () => { const res = playerRescueFirm(g, f.id, o.key); if (!res.ok) this.toast(res.msg, 'bad'); this.track('firmrescue:' + o.key, res.ok); App.afterAction(); } }))
        .concat([{ label: 'Decide later (the firm\'s card)' }]),
    });
  },

  // Hear their price (winners.js, interestPrices): what an interest group wants for its loyalty.
  priceDialog(f) {
    const g = App.game, c = this.player(), F = FACTIONS[f];
    if (!c || !F) return;
    const P = interestPrices(g, c, f), ld = c.igLeaders && c.igLeaders[f], r = Math.round;
    const sgn = v => (v >= 0 ? '+' : '') + v.toFixed(1);
    const others = list => list.length
      ? list.slice(0, 5).map(x => `<span class="${(x.shift != null ? x.shift : x.later - x.now) > 0 ? 'good' : 'bad'}">${x.icon} ${esc(x.name)} ${(x.shift != null ? x.shift : x.later - x.now) > 0 ? '▲' : '▼'}${Math.abs(x.shift != null ? x.shift : x.later - x.now).toFixed(1)}</span>`).join(' · ')
      : '<span class="muted">No other group cares.</span>';
    const buttons = [];
    for (const o of P) {
      let label;
      if (o.kind === 'law') label = `<div class="lbl">Put their bill forward: ${esc(o.name)}</div><div class="small">It goes before ${GOVS[c.gov].elections === 'free' ? 'parliament' : 'the power base'} at once, with about <b>${pct(o.support)}</b> backing it now. If it passes, the ${esc(F.name)} warm by ${o.onPass.toFixed(0)} at once and their loyalty target rises by ${o.gain.toFixed(0)}. <b>A promise:</b> withdrawing the bill breaks it (a failed vote does not). ${o.blocked ? `<b class="bad">${esc(o.blocked)}</b>` : ''}</div><div class="small">Others when it passes: ${others(o.others)} <span class="muted">· support ${sgn(o.meter)}</span></div>`;
      else label = `<div class="lbl">Their policy: ${esc(o.label)} ${o.to > o.from ? 'up' : 'down'} to ${esc(policyLabel(o.key, o.to))}</div><div class="small">The ${esc(F.name)}' loyalty target rises by <b>${o.shift.toFixed(1)}</b> (about ${sgn(o.in6)} in six months). It costs the treasury ${o.cost >= 0 ? '' : 'nothing; it raises '}<b>${pct(Math.abs(o.cost), 2)} of GDP</b> a year. <b>A promise:</b> it binds us until ${gameDate(g, g.month + PROMISE.MONTHS)}; moving the slider back breaks it.</div><div class="small">Other groups' targets: ${others(o.others)} <span class="muted">· support in time ${sgn(o.meter)}</span></div>`;
      buttons.push({ cls: 'opt', label, disabled: !!o.blocked, fn: () => { const res = payInterestPrice(g, c, f, o.kind); this.toast(res.msg, res.ok ? 'good' : 'bad'); this.track('price:' + o.kind, res.ok); App.afterAction(); } });
    }
    buttons.push({ label: 'Not now' });
    this.openModal({
      kicker: `${esc(c.name)} · ${gameDate(g)}`, title: `The Price of the ${esc(F.name)}`,
      body: `<p>${ld ? `${esc(ld.name)}, ${ld.stance === 'radical' ? 'their radical leader' : 'their leader'}, names` : 'They name'} what the ${esc(F.name)} want in return for their loyalty (now ${r(c.factions[f])}). Nothing is bought with political capital: they warm only as what they asked for takes effect. What we give is a promise: keeping it ties our hands; breaking it costs ${Math.round(brokenPromiseCost(g, c))} of their loyalty at once (our mandate sets how much), and their leader remembers it for years.${distrustOf(g, c, f) > 0 ? ' <b class="bad">They remember a promise we broke, and ask more this time.</b>' : ''}${ld && ld.stance === 'radical' ? ' A radical leader whose price is paid may soften.' : ''}</p>${P.length ? '' : '<p class="muted">They ask nothing the government could give them now.</p>'}`,
      buttons,
    });
  },

  // A balance-of-payments crisis as a political choice (dilemmas.js): ration, protect or stop paying abroad.
  payCrisisDialog() {
    const g = App.game, c = this.player();
    if (!c || !c.econ || !c.econ.payCrisis) return;
    const [rat, tar, dft] = paymentsOptions(g, c), r = Math.round, E = c.econ;
    const sgn = v => (v >= 0 ? '+' : '') + v.toFixed(1);
    const goods = rat.imports.length ? rat.imports.map(x => esc(x.name.toLowerCase())).join(', ') : 'what we buy abroad';
    const ratLine = `<div class="lbl">${esc(rat.name)}</div><div class="small">Imports are cut${rat.squeeze > 0.01 ? ` (by ${pct(rat.squeeze)} now, up to 60%)` : ''} until exports recover or the debts are paid. <b>Whoever buys ${goods}</b> faces shortages and dearer prices, factories short of inputs produce less, and no one abroad is offended.</div>`;
    const tarGroups = tar.groups.length
      ? tar.groups.slice(0, 6).map(x => `<span class="${x.shift > 0 ? 'good' : 'bad'}" title="${esc(x.name)}: clout ${pct(x.clout)}; heading for ${r(x.after)} instead of ${r(x.before)}">${x.icon} ${esc(x.name)} ${x.shift > 0 ? '▲' : '▼'}${Math.abs(x.shift).toFixed(0)}</span>`).join(' · ') + ` <span class="muted">· support in time ${sgn(tar.support)}</span>`
      : '<span class="muted">No interest group\'s loyalty target moves.</span>';
    const tarLine = tar.available
      ? `<div class="lbl">${esc(tar.name)}</div><div class="small">Tariffs rise from ${pct(tar.from)} to ${pct(tar.to)}: imports grow dearer, so we buy less abroad. <b>Home producers</b> gain shelter and the treasury collects more; <b>consumers</b> pay more and our trade partners sell less.</div><div class="small">${tarGroups}</div>`
      : `<div class="lbl">${esc(tar.name)}</div><div class="small muted">Not possible: our bloc sets the tariff on goods from outside it.</div>`;
    const lenders = dft.lenders.slice(0, 3).map(x => `${esc(x.name)} (loses ${fmtMoney(x.loss)})`).join(', ');
    const dftLine = dft.available
      ? `<div class="lbl">${esc(dft.name)}</div><div class="small">We stop servicing ${fmtMoney(dft.debt)} of foreign debt and write half of it off, which frees our foreign currency for imports. <b>The lenders pay</b>: ${lenders}. They turn hostile, their banks may freeze lending at home, and no one abroad will lend to us for years.</div>`
      : `<div class="lbl">${esc(dft.name)}</div><div class="small muted">${dft.recent ? 'We defaulted abroad too recently to do it again.' : 'We owe nothing abroad.'}</div>`;
    this.openModal({
      art: sceneSVG('city', 'pay' + g.month), kicker: `${esc(c.name)} · ${gameDate(g)}`, title: 'Out of Foreign Currency',
      body: `<p>Our reserves of foreign currency are gone (${fmtMoney(E.reserves)}) and no one will lend us more. We cannot pay for all we import. Every answer costs someone.</p>
        <p class="small muted">AI governments in the same crisis ration their imports, and the deepest debtors stop paying abroad.</p>`,
      buttons: [
        { cls: 'opt', label: ratLine, fn: () => { const res = answerPaymentsCrisis(g, c, 'ration'); this.toast(res.msg, res.ok ? 'info' : 'bad'); this.track('pay:ration', res.ok); } },
        { cls: 'opt', label: tarLine, disabled: !tar.available, fn: () => { const res = answerPaymentsCrisis(g, c, 'tariff'); this.toast(res.msg, res.ok ? 'info' : 'bad'); this.track('pay:tariff', res.ok); } },
        { cls: 'opt', label: dftLine, disabled: !dft.available, fn: () => { const res = answerPaymentsCrisis(g, c, 'default'); this.toast(res.msg, res.ok ? 'info' : 'bad'); this.track('pay:default', res.ok); } },
        { label: 'Decide later (Economy tab)' },
      ],
    });
  },

  // A sovereign debt crisis as a political choice (dilemmas.js): cut, print or default.
  debtCrisisDialog() {
    const g = App.game, c = this.player();
    if (!c || !c.debt || !(c.debt.crisis > 0)) return;
    const [aus, prn, dft] = debtOptions(g, c), r = Math.round, D = c.debt;
    const sgn = v => (v >= 0 ? '+' : '') + v.toFixed(1);
    const ausGroups = aus.groups.length
      ? aus.groups.slice(0, 6).map(x => `<span class="${x.shift > 0 ? 'good' : 'bad'}" title="${esc(x.name)}: clout ${pct(x.clout)}; loyalty ${r(x.now)}, heading for ${r(x.after)} instead of ${r(x.before)}">${x.icon} ${esc(x.name)} ${x.shift > 0 ? '▲' : '▼'}${Math.abs(x.shift).toFixed(0)}</span>`).join(' · ') + ` <span class="muted">· support in time ${sgn(aus.support)}</span>`
      : '<span class="muted">No interest group\'s loyalty target moves.</span>';
    const ausLine = `<div class="lbl">${esc(aus.name)}</div><div class="small">Every spending line (army, welfare, health, schools, police, roads, investment) is cut by ${r(DEBT_CUT * 100)}%: about <b>${pct(aus.cutShare, 1)} of GDP</b> a year. The state can pay its bills sooner, but jobs and incomes paid by the state shrink. Loyalty drifts toward the new targets over the months:</div><div class="small">${ausGroups}</div>`;
    const prnLine = prn.available
      ? `<div class="lbl">${esc(prn.name)}</div><div class="small">The deficit is paid with new money${prn.shortfall > 0 ? ` (the bills lenders refused came to ${fmtMoney(prn.shortfall)} last month)` : ''}. No one is cut and no one is defaulted on, but prices rise: <b>savers and wage earners</b> pay through inflation, while <b>debtors</b>, the state first, gain. See the money growth card in the Economy tab.</div>`
      : `<div class="lbl">${esc(prn.name)}</div><div class="small muted">Not possible under our monetary law: only government-controlled money can be printed (change the monetary law on the Legislature page).</div>`;
    const lenders = dft.foreign.slice(0, 3).map(x => `${esc(x.name)} (loses ${fmtMoney(x.loss)})`).join(', ');
    const dftLine = `<div class="lbl">${esc(dft.name)}</div><div class="small">${fmtMoney(dft.written)} of debt is written off. <b>Bondholders pay</b>: domestic savers, mostly capitalists and landowners, lose ${fmtMoney(dft.savers)}${dft.people > 0 ? `; the people who bought war bonds lose ${fmtMoney(dft.people)} of their savings` : ''}; the banks lose ${fmtMoney(dft.banks)} of capital${dft.bankRun ? ', <b class="bad">which would start a banking crisis</b>' : ''}${lenders ? `; foreign lenders turn hostile: ${lenders}` : ''}. Business is furious, growth suffers for a year, and lenders will not trust us for years.</div>`;
    this.openModal({
      art: sceneSVG('city', 'debt' + g.month), kicker: `${esc(c.name)} · ${gameDate(g)}`, title: 'Lenders Refuse Us Credit',
      body: `<p>Lenders will no longer cover our deficit. The state is paying ${pct(D.payFrac)} of planned spending and owes ${fmtMoney(D.arrears)} in unpaid wages and bills. Every answer costs someone.</p>
        <p class="small muted">Raising taxes (Economy tab) is the fourth way out; the sliders show who gains and who loses. AI governments facing the same crisis choose among the same answers by their politics: the right cuts, the left prints, and the deeply indebted may still default, populists sooner.</p>`,
      buttons: [
        { cls: 'opt', label: ausLine, fn: () => { const res = answerDebtCrisis(g, c, 'austerity'); this.toast(res.msg, res.ok ? 'info' : 'bad'); this.track('debt:austerity', res.ok); } },
        { cls: 'opt', label: prnLine, disabled: !prn.available, title: prn.available ? '' : 'Needs government-controlled money.', fn: () => { const res = answerDebtCrisis(g, c, 'print'); this.toast(res.msg, res.ok ? 'info' : 'bad'); this.track('debt:print', res.ok); } },
        { cls: 'opt', label: dftLine, fn: () => { const res = answerDebtCrisis(g, c, 'default'); this.toast(res.msg, res.ok ? 'good' : 'bad'); this.track('debt:default', res.ok); } },
        { label: 'Decide later (Economy tab)' },
      ],
    });
  },

  // A run on the currency as a political choice (dilemmas.js): defend the gold parity or leave gold.
  currencyRunDialog() {
    const g = App.game, c = this.player();
    if (!c || !c.econ || !c.econ.attack || !onGold(c)) return;
    const [def, leave] = currencyOptions(g, c), r = Math.round, E = c.econ;
    const pStep = (typeof SYSTEMS !== 'undefined' && (SYSTEMS.find(s => s.id === 'payments') || {}).every) || 1;
    const sgn = v => (v >= 0 ? '+' : '') + v.toFixed(1);
    const groups = o => o.groups.length
      ? o.groups.map(x => `<span class="${x.delta > 0 ? 'good' : 'bad'}" title="${esc(x.name)}: clout ${pct(x.clout)}; loyalty ${r(x.now)} → ${r(x.after)}">${x.icon} ${esc(x.name)} ${x.delta > 0 ? '▲' : '▼'}${Math.abs(x.delta).toFixed(0)}</span>`).join(' · ') + ` <span class="muted">· support ${sgn(o.support)}</span>`
      : '<span class="muted">No interest group reacts at once.</span>';
    const defLine = `<div class="lbl">${esc(def.name)}</div><div class="small">Interest rates carry a <b>${pct(def.premium)}</b> premium while the attack lasts, and owners keep sending capital abroad${def.flight > 0 ? ` (${fmtMoney(def.flight / pStep)} a month)` : ''}. Dearer credit deepens the slump: <b>borrowers and the jobless pay</b> (unemployment is ${pct(def.unemployment, 1)}). <b>Savers and creditors</b> keep money worth its weight in gold. The attack ends when reserves recover above ${pct(PAY.ATTACK_OVER)} of GDP, or after four months of rising reserves.</div><div class="small">${groups(def)}</div>`;
    const leaveLine = `<div class="lbl">${esc(leave.name)}</div><div class="small">The monetary law becomes <b>${esc(leave.lawName)}</b>. The currency falls over the coming months: <b>exporters gain</b>, while imports (${pct(leave.imports)} of GDP a year) grow dearer for <b>consumers</b>, and savers and foreign creditors are paid in cheaper money. Markets will not believe a new parity for ten years.</div><div class="small">${groups(leave)}</div>`;
    this.openModal({
      art: sceneSVG('city', 'gold' + g.month), kicker: `${esc(c.name)} · ${gameDate(g)}`, title: 'Speculators Attack the Parity',
      body: `<p>Our gold reserves have run down to ${fmtMoney(E.reserves)} (${pct(E.reserves / Math.max(0.01, c.gdp))} of GDP), and speculators are betting the parity will break. Every answer costs someone.</p>
        <p class="small muted">AI governments facing the same attack decide by who they answer to: the old monarchies hold on to gold longest, democracies with many out of work give up soonest.</p>`,
      buttons: [
        { cls: 'opt', label: defLine, fn: () => { const res = answerCurrencyRun(g, c, 'defend'); this.toast(res.msg, res.ok ? 'info' : 'bad'); this.track('currency:defend', res.ok); } },
        { cls: 'opt', label: leaveLine, fn: () => { const res = answerCurrencyRun(g, c, 'leave'); this.toast(res.msg, res.ok ? 'good' : 'bad'); this.track('currency:leave', res.ok); } },
        { label: 'Decide later (Economy tab)' },
      ],
    });
  },

  confirmWar(targetId) {
    const g = App.game, c = this.player(), t = g.countries[targetId];
    const theirAllies = t.allies.filter(id => g.countries[id].alive).map(id => g.countries[id]);
    const pen = free(c) ? (relation(g, c.id, t.id) < -50 ? -2 : -8) : 0;
    this.openModal({
      title: `Declare War on ${esc(t.name)}?`,
      body: `<p>Our strength: <b>${strength(c).toFixed(0)}</b> · theirs: <b>${strength(t).toFixed(0)}</b> (defenders get +30%).</p>
        ${theirAllies.length ? `<p class="warn">Their allies may join: ${theirAllies.map(a => esc(a.name) + ' (' + strength(a).toFixed(0) + ')').join(', ')}.</p>` : '<p class="small muted">They have no allies.</p>'}
        ${pen ? `<p class="bad small">Our public dislikes wars of aggression: approval ${pen}.</p>` : ''}
        <p class="small muted">Capture their capital once a third of their land is gone, or take 60% of it, and they must capitulate.</p>
        ${(t.infamy || 0) < INFAMY.coalitionAt ? `<p class="warn small">A war of aggression adds ${Math.round(INFAMY.war * (g.player === c.id ? difficulty(g).playerInfamy : 1))} infamy (now ${Math.round(c.infamy || 0)}; coalitions become possible at ${INFAMY.coalitionAt}). Every province taken adds more.</p>` : `<p class="small good">${esc(t.name)} is infamous: no one will blame us for attacking it.</p>`}`,
      row: true,
      buttons: [
        { label: 'Cancel' },
        { label: 'Declare war', cls: 'danger', fn: () => { const r = performDiplo(g, 'war', targetId); this.toast(r.msg, r.ok ? 'bad' : 'bad'); } },
      ],
    });
  },

  // Remaking the state is a bid over months (regimebid.js): this shows the options with who would carry each one
  // out and what it costs, or, while a bid is under way, how it stands and who is for and against it.
  showRegimeModal() {
    const g = App.game, c = this.player();
    const rows = (list, cls) => list.map(x => `<div class="tt-row" style="gap:12px"><span>${esc(x.name)}</span><span class="${cls}" style="white-space:nowrap">${x.w != null ? Math.round(x.v * 100) : '+' + Math.round(x.v * 100)}</span></div>`).join('');
    const B = c.regimeBid;
    if (B) {
      const O = bidOdds(g, c, B.to, B), gv = GOVS[B.to];
      let body;
      if (B.stage === 'prepare') {
        body = `<p>${govBadge(B.to)} <b>${esc(B.method)}</b>: preparing the <b>${gv.name}</b>, month ${B.progress} of ${B.need}. ${B.kind === 'force' ? 'The officers and the police are being paid' : 'A commission is drafting the new constitution, and its clerks are paid'} ${fmtMoney(bidMonthlyCost(c, B.kind))} a month; ${fmtMoney(B.spent)} so far.${B.unpaid ? ` <span class="bad">For ${B.unpaid} month${B.unpaid === 1 ? '' : 's'} the treasury could not pay, and nothing moved.</span>` : ''}</p>
          <p>When the preparations are done the move is made. Odds today: <b style="color:${statColor(O.chance * 100)}">${pct(O.chance)}</b> (who carries it out ${Math.round(O.backing * 100)} against who resists ${Math.round(O.resist * 100)}).</p>
          <div class="grid2 small"><div><h4>Who carries it out</h4>${rows(O.carriers, 'good')}</div><div><h4>Who resists</h4>${rows(O.resistance, 'bad')}</div></div>
          ${B.kind === 'force' ? `<p class="small muted">Each paid month buys the generals' loyalty. The plot can leak, more under a free press and the more generals are in on it${B.leaks ? `; it has leaked ${B.leaks} time${B.leaks === 1 ? '' : 's'}` : ''}. A failure costs stability, legitimacy and the officers' trust, and may bring a countercoup.</p>` : '<p class="small muted">A failure costs stability and legitimacy; where the officers lose their hold on power they may still strike after it succeeds.</p>'}`;
      } else {
        body = `<p>${govBadge(B.to)} The <b>${gv.name}</b> was proclaimed ${g.month - (B.movedAt || g.month)} months ago and is consolidating: ${Math.max(0, Math.round(B.months))} months left.</p>
          <p>${B.fled.clerks + B.fled.capitalists > 0 ? `Those who will not live under it are leaving with their savings: ${fmtPopPlain(B.fled.clerks)} clerks${B.fled.capitalists > 0 ? ` and ${fmtPopPlain(B.fled.capitalists)} capitalists` : ''} so far${B.dest != null && g.world.provinces[B.dest] ? `, most to ${esc(g.countries[g.world.provinces[B.dest].owner].name)}` : ''}.` : 'No one has left the country over it.'}</p>`;
      }
      this.openModal({
        title: 'Remaking the State', wide: true, dismiss: true, body,
        buttons: (B.stage === 'prepare' && !B.carried ? [{ label: 'Call it off', cls: 'danger', title: 'Those paid so far keep the money, and the officers resent being dropped', fn: () => { const r = callOffRegimeBid(g, c); this.toast(r.msg, r.ok ? 'info' : 'bad'); App.afterAction(); } }] : []).concat([{ label: 'Close' }]),
      });
      return;
    }
    const opts = regimeOptions(g, c);
    const body = `<p class="small">Remaking the state is not a decree. It has to be carried out: <b>by force</b> (6 months of paying the officers and the police, then the move) when the new order closes the state, or <b>by consent</b> (a year drafting a constitution and putting it to a vote) when it opens it. Its odds come from who would carry it out against who would resist, and they move while it is prepared. It can be tried once in five years. <span class="bad">A failure costs stability and legitimacy, and may bring a countercoup; after a success, those who lose by it may leave the country.</span></p>`;
    this.openModal({
      title: 'Change Form of Government', wide: true, dismiss: true, body,
      buttons: opts.map(o => {
        const gv = GOVS[o.gov];
        const base = Object.keys(gv.base).map(f => FACTIONS[f].name).join(', ');
        const O = bidOdds(g, c, o.gov);
        const top = O.carriers.slice().sort((x, y) => y.v * y.w - x.v * x.w)[0], foe = O.resistance.slice().sort((x, y) => y.v - x.v)[0];
        return {
          cls: 'gov-option', disabled: !!o.reason,
          label: `<div>${govBadge(o.gov)} <b>${gv.name}</b> <span class="meth">· ${o.method} · backed by ${base}</span><div class="small muted">${o.kind === 'force' ? 'By force' : 'By consent'}: ${o.months} months, ${fmtMoney(o.cost)} a month. Strongest for it: ${esc(top.name)}; against it: ${esc(foe.name)}.</div>${o.reason ? `<div class="small bad">${o.reason}</div>` : ''}</div>
            <div class="chance" style="color:${statColor(o.chance * 100)}" title="The odds if the move were made today">${pct(o.chance)}</div>`,
          fn: () => {
            const r = attemptRegimeChange(g, o.gov);
            this.toast(r.msg, r.ok ? 'good' : 'bad');
            App.afterAction();
          },
        };
      }).concat([{ label: 'Cancel' }]),
    });
  },

  // The new world's settings, grouped: the map (generated or Earth, its land or its borders, its size),
  // the nations (how many, and how much land is left unclaimed, ROADMAP 14f step 1), and the challenge.
  // The last choices are remembered (interface only; the seed is new each time).
  setupChoices() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem('twaisb-newworld-v1') || '{}') || {}; } catch (e) { saved = {}; }
    const model = WORLD_MODELS[saved.model] && WORLD_MODEL_ORDER.includes(saved.model) ? saved.model : 'continents';
    const m = WORLD_MODELS[model], max = m.maxCountries || 40;
    const countries = saved.model === model && +saved.countries >= 4 && +saved.countries <= max ? +saved.countries : (m.countries || 14);
    return {
      model, countries, max,
      size: MAP_SIZES[saved.size] ? saved.size : 'medium',
      unclaimed: UNCLAIMED_LAND[saved.unclaimed] ? saved.unclaimed : 'none',
      difficulty: DIFFICULTY[saved.difficulty] ? saved.difficulty : 'normal',
      era: ERAS[saved.era] ? saved.era : DEFAULT_ERA,
      end: saved.end === 'none' ? 'none' : 'year',
      // The shape last picked in each kind, so switching between Generated and Earth comes back to it.
      last: Object.assign({ generated: 'continents', earth: 'earth' }, saved.last || {}, { [worldKind(model)]: model }),
    };
  },

  rememberSetup(o, last) {
    try { localStorage.setItem('twaisb-newworld-v1', JSON.stringify(Object.assign({}, o, { last }))); } catch (e) { /* private window */ }
  },

  setupFormHtml(dieSvg) {
    const ch = this.setupChoices(), kind = worldKind(ch.model), K = WORLD_KINDS[kind];
    const seg = (attr, items, on) => `<div class="setup-seg" role="group">${items.map(([k, label]) => `<button type="button" data-${attr}="${k}" class="${k === on ? 'on' : ''}" aria-pressed="${k === on}">${label}</button>`).join('')}</div>`;
    const modelOpts = k => WORLD_KINDS[k].models.map(id => `<option value="${id}" ${id === ch.model ? 'selected' : ''}>${esc(WORLD_MODELS[id].pick || WORLD_MODELS[id].name)}</option>`).join('');
    return `<div class="setup-group"><div class="setup-group-h">The map</div>
        <div class="form-row"><label>Map</label>${seg('setup-kind', Object.keys(WORLD_KINDS).map(k => [k, WORLD_KINDS[k].name]), kind)}</div>
        <div class="form-row"><label id="setup-model-lbl">${K.label}</label><select id="setup-model" aria-labelledby="setup-model-lbl">${modelOpts(kind)}</select></div>
        <p class="small muted setup-desc" id="setup-model-desc">${esc(WORLD_MODELS[ch.model].desc)}</p>
        <div class="form-row"><label>Size</label>${seg('setup-size', Object.keys(MAP_SIZES).map(k => [k, k[0].toUpperCase() + k.slice(1)]), ch.size)}</div>
      </div>
      <div class="setup-group"><div class="setup-group-h">The nations</div>
        <div class="form-row"><label>Nations</label><input type="range" id="setup-n" min="4" max="${ch.max}" value="${ch.countries}" style="flex:1"><b id="setup-n-v" style="width:24px;text-align:right">${ch.countries}</b></div>
        <div id="setup-unclaimed-wrap" ${WORLD_MODELS[ch.model].realCountries ? 'hidden' : ''}>
          <div class="form-row"><label title="Land no nation holds at the start: native peoples and small native states, room to settle">Unclaimed</label>${seg('setup-unclaimed', UNCLAIMED_ORDER.map(k => [k, UNCLAIMED_LAND[k].name]), ch.unclaimed)}</div>
          <p class="small muted setup-desc" id="setup-unclaimed-desc">${esc(UNCLAIMED_LAND[ch.unclaimed].desc)}</p>
        </div>
      </div>
      <div class="setup-group"><div class="setup-group-h">The start</div>
        <div class="form-row"><label>Year</label>${seg('setup-era', ERA_ORDER.map(k => [k, String(ERAS[k].startYear)]), ch.era)}</div>
        <p class="small muted setup-desc" id="setup-era-desc">${esc(ERAS[ch.era].desc || '')}</p>
        <div class="form-row"><label title="At the end date the history book opens as the final chapter with its verdict; you may keep playing">Ends</label>${seg('setup-end', [['year', '<span id="setup-end-year">' + (ERAS[ch.era].endYear || '') + '</span>'], ['none', 'Never']], ch.end)}</div>
      </div>
      <div class="setup-group"><div class="setup-group-h">The challenge</div>
        <div class="form-row"><label>Difficulty</label><select id="setup-diff">${DIFFICULTY_ORDER.map(k => `<option value="${k}" ${k === ch.difficulty ? 'selected' : ''}>${DIFFICULTY[k].name}</option>`).join('')}</select></div>
        <p class="small muted setup-desc" id="setup-diff-desc">${esc(DIFFICULTY[ch.difficulty].desc)}</p>
        <div class="form-row setup-seed-row"><label>Seed</label><input type="text" id="setup-seed" value="${Math.random().toString(36).slice(2, 8)}" title="The same seed and settings always make the same world"><button id="setup-dice" title="Random seed" aria-label="Random seed">${dieSvg}</button></div>
      </div>`;
  },

  wireSetupForm(el, preview) {
    const $ = s => el.querySelector(s);
    const last = el.setupLast = this.setupChoices().last;
    const setModel = id => {
      const m = WORLD_MODELS[id], kind = worldKind(id);
      last[kind] = id;
      const sel = $('#setup-model');
      if (sel.dataset.kind !== kind) {
        sel.innerHTML = WORLD_KINDS[kind].models.map(k => `<option value="${k}">${esc(WORLD_MODELS[k].pick || WORLD_MODELS[k].name)}</option>`).join('');
        sel.dataset.kind = kind;
        $('#setup-model-lbl').textContent = WORLD_KINDS[kind].label;
        el.querySelectorAll('[data-setup-kind]').forEach(b => { const on = b.dataset.setupKind === kind; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      }
      sel.value = id;
      $('#setup-model-desc').textContent = m.desc;
      const n = m.countries || 14;
      $('#setup-n').max = m.maxCountries || 40;
      $('#setup-n').value = n;
      $('#setup-n-v').textContent = n;
      // Earth with its real borders has no unclaimed land.
      $('#setup-unclaimed-wrap').hidden = !!m.realCountries;
      preview();
    };
    $('#setup-model').dataset.kind = worldKind($('#setup-model').value);
    $('#setup-n').addEventListener('input', e => { $('#setup-n-v').textContent = e.target.value; preview(); });
    $('#setup-model').addEventListener('change', e => setModel(e.target.value));
    el.querySelectorAll('[data-setup-kind]').forEach(b => b.addEventListener('click', () => {
      if (b.classList.contains('on')) return;
      setModel(last[b.dataset.setupKind] || WORLD_KINDS[b.dataset.setupKind].models[0]);
    }));
    el.querySelectorAll('[data-setup-unclaimed]').forEach(b => b.addEventListener('click', () => {
      el.querySelectorAll('[data-setup-unclaimed]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
      $('#setup-unclaimed-desc').textContent = UNCLAIMED_LAND[b.dataset.setupUnclaimed].desc;
      preview();
    }));
    el.querySelectorAll('[data-setup-era]').forEach(b => b.addEventListener('click', () => {
      el.querySelectorAll('[data-setup-era]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
      const E = ERAS[b.dataset.setupEra];
      $('#setup-era-desc').textContent = E.desc || '';
      $('#setup-end-year').textContent = E.endYear || '';
      preview();
    }));
    el.querySelectorAll('[data-setup-end]').forEach(b => b.addEventListener('click', () => {
      el.querySelectorAll('[data-setup-end]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
      preview();
    }));
    el.querySelectorAll('[data-setup-size]').forEach(b => b.addEventListener('click', () => {
      el.querySelectorAll('[data-setup-size]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
      preview();
    }));
    $('#setup-diff').addEventListener('change', e => {
      const d = DIFFICULTY[e.target.value];
      if (d) $('#setup-diff-desc').textContent = d.desc;
      preview();
    });
    $('#setup-seed').addEventListener('input', preview);
    $('#setup-dice').addEventListener('click', () => { $('#setup-seed').value = Math.random().toString(36).slice(2, 8); preview(); });
  },

  showSetup(first) {
    App.setSpeed(0);
    const emblem = `<svg class="setup-emblem" viewBox="0 0 32 32" width="46" height="46" aria-hidden="true"><circle cx="16" cy="16" r="14" fill="none" stroke="currentColor" stroke-width="1.1"/><circle cx="16" cy="16" r="15.5" fill="none" stroke="currentColor" stroke-width=".4"/><path d="M2 16h28M16 2c5 4 6.5 9 6.5 14S21 26 16 30M16 2c-5 4-6.5 9-6.5 14S11 26 16 30" fill="none" stroke="currentColor" stroke-width=".8"/><path d="M16 7l2 4.2 4.6.6-3.3 3.2.8 4.6L16 17.4l-4.1 2.2.8-4.6-3.3-3.2 4.6-.6z" fill="currentColor"/></svg>`;
    const dieSvg = `<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true" style="display:block"><rect x="2.5" y="2.5" width="15" height="15" rx="3" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="6.5" cy="6.5" r="1.2" fill="currentColor"/><circle cx="13.5" cy="6.5" r="1.2" fill="currentColor"/><circle cx="10" cy="10" r="1.2" fill="currentColor"/><circle cx="6.5" cy="13.5" r="1.2" fill="currentColor"/><circle cx="13.5" cy="13.5" r="1.2" fill="currentColor"/></svg>`;
    const body = `${emblem}<p class="setup-title">The World<i>As It Should Be</i></p>
      <p class="setup-tag">Take the helm of any nation. Win elections or rig them, build an empire or a union, and steer your people through coups, crashes and wars.</p>
      <div id="setup-continue"></div>
      <button class="gold" id="setup-campaign" style="width:100%;padding:8px 10px;font-family:var(--display);letter-spacing:.06em" title="A story campaign that teaches you the game">▶ Campaign: The First Republic</button>
      <p class="small muted" style="text-align:center;margin:4px 0 0">New here? Start the guided story campaign.</p>
      <hr class="setup-rule">
      <h4 style="margin-top:0">A new world</h4>
      ${this.setupFormHtml(dieSvg)}
      <p class="setup-preview-note" id="setup-note">Charting the world…</p>`;
    const opts = el => {
      const o = { model: el.querySelector('#setup-model').value, size: el.querySelector('[data-setup-size].on').dataset.setupSize, countries: +el.querySelector('#setup-n').value, difficulty: el.querySelector('#setup-diff').value };
      // Unclaimed land joins the options only when asked for, so a default world's options are unchanged.
      const un = el.querySelector('[data-setup-unclaimed].on'), unK = un ? un.dataset.setupUnclaimed : 'none';
      // The start and the end date join the options only when they differ from the default, likewise.
      const era = (el.querySelector('[data-setup-era].on') || {}).dataset, end = (el.querySelector('[data-setup-end].on') || {}).dataset;
      const eraK = era && ERAS[era.setupEra] ? era.setupEra : DEFAULT_ERA, endK = end && end.setupEnd === 'none' ? 'none' : 'year';
      this.rememberSetup(Object.assign({}, o, { unclaimed: unK, era: eraK, end: endK }), el.setupLast);
      if (unK !== 'none' && !WORLD_MODELS[o.model].realCountries) o.unclaimed = unK;
      if (eraK !== DEFAULT_ERA) o.era = eraK;
      if (endK === 'none') o.end = 'none';
      return o;
    };
    let el = null;
    const buttons = [{
      label: 'Generate world', cls: 'primary', fn: () => {
        App.newWorld(el.querySelector('#setup-seed').value || 'world', opts(el));
      },
    }, { label: 'Load / import save…', fn: () => { this.showLoadModal(); return true; } }];
    if (!first) buttons.push({ label: 'Back to my game', fn: () => { App.cancelPreview(); } });
    let timer = null;
    const preview = () => {
      clearTimeout(timer);
      const note = el.querySelector('#setup-note');
      note.textContent = 'Charting the world…';
      timer = setTimeout(() => {
        if (!el.isConnected) return;
        const seedV = el.querySelector('#setup-seed').value || 'world';
        App.showPreview(seedV, opts(el));
        const n = App.game.countries.filter(c => !c.native).length, nat = App.game.countries.length - n;
        note.textContent = `Seed “${seedV}” · ${n} nations${nat ? ` and ${nat} native states` : ''} · pick yours next`;
      }, 380);
    };
    el = this.openModal({
      title: '', body, buttons, row: true, cls: 'title-card', backdropCls: 'title-screen',
      onOpen: el => {
        this.wireSetupForm(el, preview);
        el.querySelector('#setup-campaign').addEventListener('click', () => { clearTimeout(timer); this.closeModal(el); App.startCampaign(); });
        Saves.list().then(list => {
          const last = list.find(m => m.v === SAVE_VERSION);
          const box = el.querySelector('#setup-continue');
          if (!last || !box) return;
          box.innerHTML = `<button class="primary save-slot" id="setup-cont" style="margin-bottom:8px">${swatch({ name: last.nation, color: last.color, gov: last.gov })}<span><span class="ss-name">Continue: ${esc(last.nation)}</span><div class="ss-meta" style="color:inherit;opacity:0.9">${esc(last.date)} · ${last.auto ? 'autosave' : esc(last.name)}</div></span><span>▶</span></button>`;
          box.querySelector('#setup-cont').addEventListener('click', () => { clearTimeout(timer); App.load(last.id); });
        }).catch(() => {});
      },
    });
    preview();
  },

  slotHtml(m, opts) {
    const flag = swatch({ name: m.nation, color: m.color, gov: m.gov });
    const old = m.v !== SAVE_VERSION;
    const when = new Date(m.savedAt);
    return `<div class="ss-row"><button class="save-slot" data-slot="${esc(m.id)}" ${old && !opts.overwrite ? 'disabled title="Saved by an older version of the game"' : ''}>${flag}<span><span class="ss-name">${esc(m.name)}${m.auto ? ' <span class="badge" style="background:#4a5a72">Auto</span>' : ''}${m.campaign ? ' <span class="badge" style="background:#7d6331">Campaign</span>' : ''}</span>
      <div class="ss-meta">${esc(m.nation)} · ${esc(m.date)} · saved ${when.toLocaleDateString()} ${when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div></span><span class="muted small">${opts.overwrite ? 'Overwrite' : 'Load'}</span></button>
      ${opts.exp ? `<button class="ss-exp" data-exp="${esc(m.id)}" title="Export save file (.json)" aria-label="Export save file (.json)">⬇ Export</button>` : ''}
      ${opts.del ? `<button class="ss-del danger" data-del="${esc(m.id)}" title="Delete this save" aria-label="Delete this save">✕</button>` : ''}</div>`;
  },

  showLoadModal() {
    const render = el => Saves.list().then(list => {
      const box = el.querySelector('#slots');
      box.innerHTML = list.length ? list.map(m => this.slotHtml(m, { del: true, exp: true })).join('') : '<p class="muted">No saved games yet.</p>';
    }).catch(() => { el.querySelector('#slots').innerHTML = '<p class="bad">Browser storage is unavailable.</p>'; });
    const importFile = file => {
      if (!file) return;
      file.text().then(txt => App.importSaveText(txt, file.name)).catch(() => { this.toast('Could not read the selected file.', 'bad'); });
    };
    let modalEl = null;
    modalEl = this.openModal({
      title: 'Load or Import a Saved Game', dismiss: true,
      body: `<div id="slots"><p class="muted">Opening the archives…</p></div>
        <div id="save-dropzone" class="save-drop" role="button" tabindex="0">Drop a <b>.json</b> save file here, or click to choose a file from disk.</div>
        <input type="file" id="save-import-input" accept=".json,application/json" style="display:none">
        <p class="small muted">The game autosaves every January. Export any slot as a portable <code>.json</code> file, or import one to resume on another browser or device.</p>`,
      buttons: [
        { label: 'Import file (.json)…', cls: 'primary', fn: () => { const inp = modalEl && modalEl.querySelector('#save-import-input'); if (inp) inp.click(); return true; } },
        { label: 'Close' },
      ],
      row: true,
      onOpen: el => {
        render(el);
        const inp = el.querySelector('#save-import-input');
        const drop = el.querySelector('#save-dropzone');
        if (inp) {
          inp.addEventListener('change', () => {
            const file = inp.files && inp.files[0];
            inp.value = '';
            importFile(file);
          });
        }
        if (drop) {
          drop.addEventListener('click', () => { if (inp) inp.click(); });
          drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (inp) inp.click(); } });
          el.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('dragover'); });
          el.addEventListener('dragleave', e => { if (!el.contains(e.relatedTarget)) drop.classList.remove('dragover'); });
          el.addEventListener('drop', e => {
            e.preventDefault();
            drop.classList.remove('dragover');
            const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
            importFile(file);
          });
        }
        el.addEventListener('click', e => {
          const ex = e.target.closest('[data-exp]');
          if (ex) { App.exportSlot(ex.dataset.exp); return; }
          const d = e.target.closest('[data-del]');
          if (d) { if (confirm('Delete this saved game?')) Saves.remove(d.dataset.del).then(() => render(el)); return; }
          const b = e.target.closest('[data-slot]');
          if (b && !b.disabled) App.load(b.dataset.slot);
        });
      },
    });
  },

  showSaveModal() {
    const g = App.game, c = this.player();
    if (!g || !c) return;
    let modalEl = null;
    const readName = () => ((modalEl && modalEl.querySelector('#save-name').value) || '').trim() || c.name;
    modalEl = this.openModal({
      title: 'Save & Export Game', dismiss: true,
      body: `<div class="form-row"><label>Name</label><input type="text" id="save-name" value="${esc(c.name)} ${esc(gameDate(g))}"></div>
        <p class="small muted" style="margin:6px 0 10px">Save to your browser, download a portable <code>.json</code> save file, or do both at once.</p>
        <h4>Or overwrite / export an existing slot</h4><div id="slots"><p class="muted">…</p></div>`,
      buttons: [
        { label: 'Save & export (.json)', cls: 'primary', fn: () => { App.saveAndExport(readName()); } },
        { label: 'Save as new', fn: () => { App.save(readName()); } },
        { label: 'Export file (.json)', fn: () => { App.exportCurrentGame(readName()); return true; } },
        { label: 'Cancel' },
      ],
      row: true,
      onOpen: el => {
        Saves.list().then(list => {
          const mine = list.filter(m => !m.auto);
          el.querySelector('#slots').innerHTML = mine.length ? mine.map(m => this.slotHtml(m, { overwrite: true, exp: true })).join('') : '<p class="muted small">No other saves yet.</p>';
        }).catch(() => {});
        el.addEventListener('click', e => {
          const ex = e.target.closest('[data-exp]');
          if (ex) { App.exportSlot(ex.dataset.exp); return; }
          const b = e.target.closest('[data-slot]');
          if (!b) return;
          App.save(readName(), b.dataset.slot);
          this.closeModal(el);
        });
        const inp = el.querySelector('#save-name');
        inp.addEventListener('keydown', e => {
          if (e.key === 'Enter') {
            e.preventDefault();
            App.save(readName());
            this.closeModal(el);
          }
        });
        inp.focus(); inp.select();
      },
    });
  },

  showMenu() {
    const g = App.game;
    const playing = !!this.player();
    App.setSpeed(0);
    this.openModal({
      title: 'Menu', dismiss: true,
      body: g ? `<p class="small muted" style="text-align:center">World: <b>${esc(WORLD_MODELS[g.world.model].name)}</b> · ${difficulty(g).name} · seed <b>${esc(g.seed)}</b> · ${gameDate(g)}</p>` : '',
      buttons: [
        { label: 'Save game / export…', disabled: !playing, fn: () => { this.showSaveModal(); } },
        { label: 'Load game / import…', fn: () => { this.showLoadModal(); } },
        { label: 'History book…', disabled: !playing, fn: () => { this.showHistoryBookModal('nation'); } },
        { label: 'Settings & accessibility…', fn: () => { this.showSettingsModal(); } },
        { label: 'New world…', fn: () => { this.showSetup(false); } },
        { label: 'How to play', fn: () => { this.showHelp(); } },
        { label: 'Play the campaign', fn: () => { App.startCampaign(); } },
        { label: 'Close' },
      ],
    });
  },

  showSettingsModal() {
    const cur = typeof Settings !== 'undefined' ? Settings.get() : { scale: 100, colorblind: false, highContrast: false, reducedMotion: false };
    const scales = typeof SETTINGS_SCALES !== 'undefined' ? SETTINGS_SCALES : [90, 100, 110, 120];
    const body = `
      <div class="set-group">
        <h4>Interface scale</h4>
        <div class="set-scale" id="set-scale">${scales.map(s => `<button type="button" data-set-scale="${s}" class="${cur.scale === s ? 'active' : ''}">${s}%</button>`).join('')}</div>
        <p class="small muted" style="margin:6px 0 0">Scales panels, tooltips, and dialogs while keeping the map canvas pixel-sharp.</p>
      </div>
      <div class="set-group">
        <h4>Accessibility & display</h4>
        <label class="set-check"><input type="checkbox" id="set-cb" ${cur.colorblind ? 'checked' : ''}><div><b>Colorblind-friendly palette</b><span>Uses Okabe–Ito vermilion, cream, and blue on map ramps (Stability, Living Standard, Relations) and semantic status numbers.</span></div></label>
        <label class="set-check"><input type="checkbox" id="set-hc" ${cur.highContrast ? 'checked' : ''}><div><b>High-contrast interface</b><span>Brightens text, strengthens panel borders, and adds clear keyboard focus outlines.</span></div></label>
        <label class="set-check"><input type="checkbox" id="set-rm" ${cur.reducedMotion ? 'checked' : ''}><div><b>Reduced motion</b><span>Disables interface transitions and animations. Also follows your system reduced-motion setting.</span></div></label>
        <label class="set-check"><input type="checkbox" id="set-vg" ${cur.vignettes !== false ? 'checked' : ''}><div><b>Big moments</b><span>A few seconds of painted vignette when war is declared, a ruler is crowned, a revolution comes, famine strikes or the first railway opens. The game runs on beneath it; a click skips it.</span></div></label>
      </div>
      ${typeof GameAudio !== 'undefined' ? GameAudio.settingsHtml() : ''}
      <div class="set-group">
        <h4>Music</h4>
        ${typeof GameMusic !== 'undefined' && typeof GameAudio === 'undefined' ? `<label class="set-check"><input type="checkbox" id="set-music" ${GameMusic.on ? 'checked' : ''}><div><b>Play music</b><span>Generated as it plays: its mood follows your nation (war, famine, unrest, boom or bust) and its instruments follow the decade.</span></div></label>` : ''}
        <p class="small muted" id="set-music-now" style="margin:6px 0 0">${typeof GameMusic !== 'undefined' ? esc(GameMusic.describe()) : ''}</p>
      </div>
      <div class="set-group">
        <h4>Keyboard & map controls</h4>
        <div class="set-keys">
          <div><span>Pause / resume</span><span class="set-kbd"><kbd>Space</kbd></span></div>
          <div><span>Game speed</span><span class="set-kbd"><kbd>1</kbd>–<kbd>5</kbd></span></div>
          <div><span>Advance one month</span><span class="set-kbd"><kbd>N</kbd></span></div>
          <div><span>Mute or unmute sound</span><span class="set-kbd"><kbd>M</kbd></span></div>
          <div><span>Save / export game</span><span class="set-kbd"><kbd>Ctrl</kbd>+<kbd>S</kbd></span></div>
          <div><span>Pan map</span><span class="set-kbd"><kbd>WASD</kbd> / <kbd>Arrows</kbd></span></div>
          <div><span>Tilt 3D map</span><span class="set-kbd"><kbd>Shift</kbd>+drag / Right-drag</span></div>
          <div><span>Zoom map</span><span class="set-kbd"><kbd>Scroll</kbd></span></div>
        </div>
      </div>`;
    this.openModal({
      title: 'Settings & Accessibility', wide: true, dismiss: true, body, row: true,
      buttons: [
        {
          label: 'Reset defaults',
          fn: () => {
            if (typeof Settings !== 'undefined') Settings.reset();
            if (typeof GameAudio !== 'undefined') GameAudio.reset();
            this.toast('Settings restored to defaults.', 'info');
            this.showSettingsModal();
          },
        },
        { label: 'Done', cls: 'primary' },
      ],
      onOpen: el => {
        el.addEventListener('click', e => {
          const btn = e.target.closest('[data-set-scale]');
          if (!btn || typeof Settings === 'undefined') return;
          const val = +btn.dataset.setScale;
          Settings.set('scale', val);
          el.querySelectorAll('[data-set-scale]').forEach(b => b.classList.toggle('active', +b.dataset.setScale === val));
        });
        const bindCheck = (id, key) => {
          const box = el.querySelector(id);
          if (box) box.addEventListener('change', () => { if (typeof Settings !== 'undefined') Settings.set(key, box.checked); });
        };
        bindCheck('#set-cb', 'colorblind');
        bindCheck('#set-hc', 'highContrast');
        bindCheck('#set-rm', 'reducedMotion');
        bindCheck('#set-vg', 'vignettes');
        const mus = el.querySelector('#set-music');
        if (mus) mus.addEventListener('change', () => { GameMusic.setOn(mus.checked); const now = el.querySelector('#set-music-now'); if (now) now.textContent = GameMusic.describe(); });
        if (typeof GameAudio !== 'undefined') GameAudio.bindSettings(el);
      },
    });
  },

  historyBookBodyHtml(book) {
    const S = book.summary, V = book.verdict;
    const gdpDelta = S.gdpPerCapPct != null ? `${S.gdpPerCapPct >= 0 ? '+' : ''}${S.gdpPerCapPct.toFixed(1)}%` : '—';
    const solDelta = S.solNow - S.solStart;
    const solSign = Math.abs(solDelta) >= 0.5 ? ` (${solDelta >= 0 ? '+' : ''}${solDelta.toFixed(0)})` : '';
    let h = `<div class="hb-tabs">
        <button type="button" data-hb-scope="nation" class="${book.mode === 'nation' ? 'active' : ''}">Chronicle of ${esc(S.name)}</button>
        <button type="button" data-hb-scope="world" class="${book.mode === 'world' ? 'active' : ''}">World History (${S.startYear}–${S.currentYear})</button>
      </div>
      <div class="hb-verdict">
        <div class="hb-grade" title="Verdict of History">${esc(V.grade)}</div>
        <div>
          <h2>${esc(V.title)}</h2>
          <div class="small muted">${esc(V.subtitle)} · ${esc(S.formalName)}</div>
          <div class="hb-badges">${V.badges.map(b => `<span class="hb-badge ${b.cls || ''}">${esc(b.label)}</span>`).join('')}</div>
          <p class="small" style="margin:4px 0 0">${esc(V.prose)}</p>
        </div>
      </div>
      <div class="hb-kpis">
        <div class="hb-kpi"><small>GDP / Capita</small><b>${gdpDelta}</b></div>
        <div class="hb-kpi"><small>Living Standard</small><b>${S.solNow.toFixed(0)}${solSign}</b></div>
        <div class="hb-kpi"><small>World Rank</small><b>#${S.rankGdp} / ${S.totalAlive}</b></div>
        <div class="hb-kpi"><small>World Wars</small><b>${S.worldWarsCount}</b></div>
      </div>`;
    if (!book.chapters.length) {
      h += '<p class="small muted" style="text-align:center;padding:12px 0">No major historical entries recorded yet. Advance a few months to fill the first chapter.</p>';
    } else {
      for (const ch of book.chapters) {
        const yrs = ch.fromYear === ch.toYear ? String(ch.fromYear) : `${ch.fromYear}–${ch.toYear}`;
        h += `<div class="hb-chapter">
          <div class="hb-ch-head"><h4>Chapter ${esc(ch.roman)}: ${esc(ch.title)}</h4><span class="hb-ch-years">${yrs} · ${ch.totalEvents} record${ch.totalEvents === 1 ? '' : 's'}</span></div>
          <ul class="hb-list">${ch.entries.map(en => `<li><span class="hb-date">${esc(en.date)}</span>${en.home && book.mode === 'world' ? '<span class="hb-home">Home</span>' : ''}<b>${esc(en.head)}</b>${en.deck ? ' — ' + esc(en.deck) : ''}</li>`).join('')}</ul>
        </div>`;
      }
    }
    h += `<div class="hb-cols">
      <div class="hb-box">
        <h4>Leading Powers (${S.currentYear})</h4>
        <table class="hb-tbl"><tr><th>#</th><th>Nation</th><th>GDP</th><th>Pop</th></tr>
          ${book.powers.map(p => `<tr class="${p.isPlayer ? 'me' : ''}"><td>${p.rank}</td><td>${swatch(p)} ${esc(p.name)}${p.gp ? ' ★' : ''}</td><td>${fmtMoney(p.gdp)}</td><td>${fmtPop(p.pop)}</td></tr>`).join('')}
        </table>
        ${S.totalFallen > 0 ? `<div class="small muted" style="margin-top:6px">${S.totalFallen} fallen nation${S.totalFallen === 1 ? '' : 's'} erased from the map.</div>` : ''}
      </div>
      <div class="hb-box">
        <h4>Notable Figures & Legacy</h4>
        ${book.figures.length
          ? `<ul class="hb-list">${book.figures.map(f => `<li><b>${esc(f.name)}</b> <span class="muted">(${esc(f.nation)}${f.living ? '' : ', memorial'})</span><br><span class="muted">${esc(f.note)}</span></li>`).join('')}</ul>`
          : '<p class="small muted" style="margin:0">No renowned writers, thinkers, or inventors have entered the historical record yet.</p>'}
      </div>
    </div>`;
    return h;
  },

  showHistoryBookModal(scope, opts) {
    const g = App.game;
    if (!g || typeof buildHistoryBook !== 'function') return;
    opts = opts || {};
    let curScope = scope === 'world' ? 'world' : 'nation';
    const book = buildHistoryBook(g, g.player, curScope);
    // At the end date the book opens by itself as the final chapter, and the player may keep playing.
    const final = opts.final ? `<div class="alert info hb-final"><b>The year ${esc(opts.final)} has come: the final chapter.</b> The century you were given is over, and history gives its verdict below. You may keep playing; the world goes on.</div>` : '';
    this.openModal({
      title: opts.final ? `The Final Chapter · ${esc(book.summary.startYear)}–${esc(book.summary.currentYear)}` : `The History Book · ${esc(book.summary.startYear)}–${esc(book.summary.currentYear)}`,
      cls: 'hbook',
      dismiss: true,
      body: `${final}<div id="hb-content">${this.historyBookBodyHtml(book)}</div>`,
      buttons: opts.final ? [{ label: 'Keep playing', cls: 'primary' }, { label: 'Start a new world', fn: () => { this.showSetup(false); } }] : [{ label: 'Close', cls: 'primary' }],
      onOpen: el => {
        el.addEventListener('click', e => {
          const tab = e.target.closest('[data-hb-scope]');
          if (!tab) return;
          curScope = tab.dataset.hbScope;
          const next = buildHistoryBook(g, g.player, curScope);
          const box = el.querySelector('#hb-content');
          if (box) box.innerHTML = this.historyBookBodyHtml(next);
        });
      },
    });
  },

  showHelp() {
    this.openModal({
      title: 'How to Play', wide: true, dismiss: true,
      body: `<p>Each turn is one month. Press <b>Next month</b> or use the speed controls (Space to pause, 1–5 for speed). Your goal is to stay in power and shape the world as you think it should be.</p>
      <h4>Stability is everything</h4>
      <p class="small">Stability comes from <b>approval</b> (most important in democracies), the loyalty of the regime's <b>power base</b> (★ factions, most important in autocracies), <b>legitimacy</b>, and low <b>unrest</b>. Below ${CRISIS_LEVEL} stability, or above 55 unrest, the regime can fall to a coup or revolution.</p>
      <h4>Governments</h4>
      <p class="small">${GOV_ORDER.map(k => `${govBadge(k)} ${GOVS[k].desc}`).join('<br><br>')}</p>
      <h4>Elections</h4>
      <p class="small">Democracies, constitutional monarchies and merchant oligarchies vote every 4 years; workers' council republics vote every 3 years. Parties poll according to how close they are to the franchised electorate, and the governing party gains or loses votes with approval. Lose, and you can concede or refuse to leave (if the army backs you). Campaigns, snap elections, ballot rigging and states of emergency are all on the table.</p>
      <h4>Laws and interest groups</h4>
      <p class="small">Your constitution is ${LAW_KEYS.length} laws (the Legislature page, under Politics). Each regime has traditional laws; break with them and you feel the full effects. Bills cost no political capital and take months: support decides them. In free states they need a majority in parliament; elsewhere the power base must back them. Any bill can be forced through (decreed, or the vote forced), at no political capital but at a cost in legitimacy, and its opponents become named rivals. Interest groups opposed to a bill grow restless while it is debated.</p>
      <h4>Coalitions</h4>
      <p class="small">Parliament has 200 seats; a majority is ${MAJORITY}. If no party wins one, parties negotiate: you can form a coalition with nearby parties, govern alone as a fragile minority, or go into opposition. Partners take a cabinet post and make a policy demand; keep them satisfied (Politics tab), or they walk out and the government may fall.</p>
      <h4>Pops & the economy</h4>
      <p class="small">Every province is home to ten social classes (peasants, laborers, workers, artisans, soldiers, clerks, officials, clergy, capitalists, landowners), each with its own income, savings, standard of living and politics. Farms, mines and factories employ them and turn inputs into goods: iron and coal into steel, steel into tools, arms and appliances, fiber into clothes, and so on. Raw producers need the right land or deposits, so resources are scarce.</p>
      <p class="small">Each nation has a market where prices follow supply and demand, and shortages and surpluses are traded on the world market. Pops buy basic needs first, then everyday goods, then luxuries. Their standard of living against what their class expects drives approval, unrest and which way they vote, and the poor radicalize. Capitalists invest profits in whatever pays best; the state builds from its investment fund. Watch the <b>Market</b> and <b>Pops</b> tabs, and build in the <b>Economy</b> tab.</p>
      <h4>Budget</h4>
      <p class="small">Set taxes, tariffs and spending in the Economy tab. Spending flows back into the economy as wages and purchases. Deficits build debt; above 150% of GDP the state defaults. Education raises literacy and productivity; infrastructure makes every building more productive; welfare supports the poor; police suppress unrest at the cost of freedom.</p>
      <h4>Conquest and its costs</h4>
      <p class="small">Wars of aggression, conquered provinces, reparations and imposed regimes raise <b>infamy</b>. It fades over time, faster at peace. Infamy sours relations with everyone, drives threatened neighbors into arms races and toward each other, and above ${INFAMY.coalitionAt} can trigger a <b>coalition</b> war against you. Conquered land is <b>occupied</b> for five years (half output, unrest, revolts back to its former owner) and <b>non-core</b> for twenty: it pays less tax, supplies fewer soldiers, lowers legitimacy, and every non-core province weighs on stability. On Hard and Brutal, AI nations are also stronger and warier of you.</p>
      <h4>Empires and subjects</h4>
      <p class="small">Nations can become subjects of others: <b>protectorates</b> (defended, free foreign policy), <b>vassals</b> (10% tribute, fight their overlord's wars), <b>puppets</b> (15%) and <b>colonies</b> (25%, deep resentment). Make subjects through peace terms, by offering protection to threatened weak nations, or by ultimatum. A subject's desire for independence grows with tribute, ideological distance and its overlord's weakness; above 72 it may fight a war of independence if it and the nations that hate its overlord are strong enough. Vassals, puppets and colonies may spend no more than 3% of GDP on their armies. Overlords can integrate loyal subjects peacefully, annex them outright, or set them free. Conquered land that belongs to others can be returned, and fallen nations restored, from the Diplomacy tab.</p>
      <h4>Blocs</h4>
      <p class="small">From the Blocs tab, found or join <b>military pacts</b> (collective defense), <b>free-trade zones</b> (tariff-free trade inside a shared market), <b>customs unions</b> (free trade plus a common external tariff) and <b>confederations</b> (all of it, plus a council). Members vote on new applicants; leaders invite, expel and set the common tariff. Abandoning a pact ally in their hour of need gets you expelled.</p>
      <h4>Provinces, separatism and federations</h4>
      <p class="small">Click any province for its details. Your own provinces can become <b>special economic zones</b> (low taxes, cheaper construction, investment and higher productivity, resented by workers), <b>autonomous regions</b> (their own rulers govern: much less separatism, less tax and fewer soldiers) or, if conquered, run under <b>colonial administration</b> (more extraction; their people become subjects, with the grievance, unrest and separatism that follow). Unintegrated conquests and federal states grow separatist movements where the state holds them weakly (see the Control map); answer with autonomy, repression or a referendum, or watch them break away. Large nations can federalize, and a confederation's leader can propose turning it into a single federation.</p>
      <h4>War & diplomacy</h4>
      <p class="small">Click any nation to improve relations, trade, ally, fund rebels or declare war. You can only invade nations that share a border or a narrow strait. Battles capture provinces; take the enemy capital after a third of their land is gone, or take 60%, and they capitulate. Lose all your provinces and the game is over.</p>
      <h4>Mandate (★) and waits</h4>
      <p class="small">There is no political capital. Every action costs what it really costs (money, relations, legitimacy, the loyalty of whoever loses out) and can be repeated only after a wait, shown on its button. Your mandate, from an election won, a new government and a growing economy, worn down by bills voted down, a war being lost and long years in office, makes forcing a bill and breaking a promise cheaper and the waits shorter; hover it in the top bar to see why it stands where it does.</p>`,
      buttons: [{ label: 'Got it', cls: 'primary' }],
    });
  },

  showIntro(c) {
    const g = App.game;
    const gv = GOVS[c.gov];
    this.openModal({
      art: sceneSVG(['absMonarchy', 'constMonarchy'].includes(c.gov) ? 'palace' : c.gov === 'theocracy' ? 'temple' : ['junta', 'fascist'].includes(c.gov) ? 'army' : c.gov === 'communist' ? 'factory' : 'parliament', c.name), kicker: gameDate(g),
      title: `You Lead the ${esc(formalName(c))}`,
      body: `<p>${esc(leaderLine(c))} takes office in ${gameDate(g)}. Your nation is a <b>${gv.name}</b>: ${gv.desc}</p>
        <p class="small">The public is <b>${ideologyText(c.ideo)}</b>. ${gv.elections === 'free' ? `The next election is in ${c.nextElection - g.month} months.` : `Your power rests on the ${Object.keys(gv.base).map(f => FACTIONS[f].name).join(' and ')}.`}</p>
        <p class="small muted">Tip: check the Politics tab for factions and actions, and the Economy tab to set taxes and spending. Press Next month when ready.</p>`,
      buttons: [{ label: 'Begin', cls: 'primary' }, { label: 'How to play', fn: () => { this.showHelp(); } }],
      row: true,
    });
  },
});
