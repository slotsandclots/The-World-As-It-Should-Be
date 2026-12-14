'use strict';
// The politics screen: the whole political state of the nation and every law on one wide window
// (Windows instead of tabs; the owner asked for a dense, at-a-glance screen in the grand-strategy
// tradition). Left: the government, who decides, the ruling party's stances, how voters and the whole
// people lean, and the issues the public cares most about. Right: every law as a ladder of its options,
// the current one ticked, each with the support it would get today; the movements; the interest groups.
// Read-only on the simulation: its buttons are the laws' own actions (propose, referendum) and picks.

// The laws, grouped as the screen shows them.
const GS_GROUPS = [
  ['Power and the vote', ['head', 'suffrage', 'electoral']],
  ['Rights and order', ['press', 'assembly', 'policing', 'citizenship', 'church']],
  ['Economy and labor', ['economy', 'labor', 'minWage', 'monetary', 'banking', 'prices', 'competition']],
  ['Social reforms', ['pensions', 'unemployment', 'healthcare', 'schooling', 'hours', 'childLabor']],
  ['Army and borders', ['conscription', 'migration']],
];

// What a social-reform law would cost and pay at today's numbers (social-reform laws, step 1).
function socialLawOutlookHtml(c, cat, opt) {
  const o = typeof socialLawOutlook === 'function' ? socialLawOutlook(c, cat, opt) : null;
  return o ? `<div class="small" style="margin:3px 0">${o}</div>` : '';
}

// The floor the laws set under a spending line, as a note on its slider (social-reform laws, step 1).
function spendFloorNote(c, k) {
  const f = typeof spendFloor === 'function' ? spendFloor(c, k) : 0;
  if (!(f > 0.05)) return '';
  const short = c.policy[k] < f - 0.05, cat = { welfare: 'pensions', health: 'healthcare', education: 'schooling' }[k];
  if (!cat) return '';
  const what = { welfare: `pensions are paid only ${Math.round(c.policy[k] / f * 100)}%, and the workers count it a promise broken`, health: 'the health service has less to give, and the workers count it a promise broken', education: 'fewer children are taught, and the intelligentsia counts it a promise broken' }[k];
  return ` <span class="${short ? 'bad' : 'muted'}" data-floor="${k}">Floor set by law: ${f.toFixed(1)}% (the ${esc(LAW_CATS[cat].opts[c.laws[cat]].name.toLowerCase())})${short ? `. Below it ${what}` : ''}.</span>`;
}

// The option of a law closest to a position on the political compass: where a party stands on it.
function gsStance(cat, pos) {
  let best = null, bd = Infinity;
  for (const k in LAW_CATS[cat].opts) {
    const p = LAW_CATS[cat].opts[k].pos, d = Math.hypot(pos.econ - p[0], pos.auth - p[1]);
    if (d < bd) { bd = d; best = k; }
  }
  return best;
}

// How the classes lean among the parties, counting everyone (people) or by the franchise (voters).
// Each class's view is the one publicSupport (arena.js) uses; it spreads over the parties as the polls do.
function gsLeanings(c, voters) {
  const E = c.econ;
  if (!E || !E.popType) return null;
  const parties = GOVS[c.gov].party === 'multi' && c.parties.length > 1 ? c.parties : PARTY_TEMPLATES.map(p => Object.assign({ id: p.key }, p));
  const fw = typeof franchiseWeights === 'function' ? franchiseWeights(c) : { lower: 1, middle: 1, upper: 1 };
  const useFw = voters && (c.gov === 'oligarchy' || c.gov === 'councilRepublic' || (c.laws && c.laws.suffrage === 'property'));
  const lit = E.literacy || 0.3, tot = parties.map(() => 0);
  for (const t of POP_KEYS) {
    const N = E.popType[t] || 0;
    if (N <= 0) continue;
    const T = POP_TYPES[t], w = useFw ? N * fw[T.strata] : N;
    const lean = classLean(c, t), e = (lean.econ - lit * 0.1) * 0.5 + c.ideo.econ * 0.5, au = (lean.auth - lit * 0.35) * 0.5 + c.ideo.auth * 0.5;
    const raw = parties.map(p => Math.exp(-((p.econ - e) ** 2 + (p.auth - au) ** 2) / 0.3) + 0.02), s = raw.reduce((a, b) => a + b, 0);
    raw.forEach((v, i) => { tot[i] += w * v / s; });
  }
  const sum = tot.reduce((a, b) => a + b, 0) || 1;
  return pieOf(voters ? 'Voters' : 'The whole people', 'share', parties.map((p, i) => ({ key: 'lean' + p.id, label: p.name, value: tot[i] / sum, color: p.color, detail: 'Share of the ' + (voters ? 'vote, weighted by the franchise,' : 'people') + ' whose views lie closest to this party.' })), 1);
}

// The changes the public wants most: every option not in force, by the share of voters who prefer it.
function gsIssues(game, c, n) {
  const wanted = {};
  for (const f of FACTION_KEYS) { const d = interestDemand(c, f); if (d) (wanted[d.cat + ':' + d.opt] = wanted[d.cat + ':' + d.opt] || []).push(f); }
  const rows = [];
  for (const cat of LAW_KEYS) for (const opt in LAW_CATS[cat].opts) {
    if (opt === c.laws[cat]) continue;
    rows.push({ cat, opt, pub: publicSupport(game, c, cat, opt), dec: lawSupport(game, c, cat, opt), igs: wanted[cat + ':' + opt] || [] });
  }
  rows.sort((a, b) => b.pub + b.igs.length * 0.05 - (a.pub + a.igs.length * 0.05));
  return rows.slice(0, n);
}

Object.assign(UI, {
  openGovScreen() {
    if (typeof Workspace === 'undefined') { this.tab = 'politics'; this.renderTab(); return; }
    const vw = window.innerWidth, vh = window.innerHeight;
    const w = Math.min(1060, vw - 40), h = Math.min(700, vh - 90);
    Workspace.openWindow('govscreen', null, null, { x: Math.max(12, Math.round((vw - w) / 2) - 200), y: 70, w, h });
  },

  viewGovScreen(c, g) {
    ensureLaws(c);
    const gs = this.gs || (this.gs = { tab: 'laws', pick: null });
    return `<div class="gs">${this.gsLeftHtml(c, g)}<div class="gs-right">${this.gsTabsHtml(gs)}${
      gs.tab === 'movements' ? this.movementsHtml(c) : gs.tab === 'groups' ? this.gsGroupsHtml(c, g) : this.gsLawsHtml(c, g, gs)}</div></div>`;
  },

  gsLeftHtml(c, g) {
    const gv = GOVS[c.gov], label = constitutionLabel(c), free = gv.elections === 'free' && c.lastElection && !c.lastElection.sham;
    const m = mandateOf(g, c);
    let h = `<div class="gs-left">`;
    // The government.
    let elect;
    if (gv.elections === 'free') elect = c.emergency ? '<span class="warn">Elections suspended (emergency)</span>' : `Next election: <b>${gameDate(g, c.nextElection)}</b>`;
    else if (gv.elections === 'sham') elect = `Single-list vote: ${gameDate(g, c.nextElection)}`;
    else elect = 'No elections';
    h += `<div class="gs-box gs-head"><div class="gs-title">${govBadge(c.gov)} ${esc(label)}</div>
      <div class="small">${esc(lawOpt('head', c.laws.head).name)} · ${elect}</div>
      <div class="gs-stats small"><span title="How much room the government has to act">Mandate <b>${mandateWord(m)}</b></span><span>Legitimacy <b>${Math.round(c.legitimacy)}</b></span><span>Approval <b>${Math.round(c.approval)}</b></span></div></div>`;
    // Who decides.
    const chamber = this.chamberName(c);
    h += `<div class="gs-box"><div class="gs-sub">${esc(chamber)}</div>`;
    if (free) h += this.donutHtml('gs-seats', pieSeats(g, c), { half: true, title: 'Seats' });
    else {
      const bw = Object.values(gv.base).reduce((a, b) => a + b, 0) || 1;
      h += this.donutHtml('gs-base', pieOf('The power base', 'share', Object.entries(gv.base).map(([f, w]) => ({ key: f, label: FACTIONS[f].name, value: w / bw, detail: `Weight in deciding bills; loyalty ${Math.round(c.factions[f])}.` })), 1), { title: gv.elections === 'free' ? 'Until the first election: the power base' : 'Who must agree' });
    }
    const R = c.reform;
    h += R ? `<div class="small gs-bill">Before the house: <a href="#" data-act="gspick" data-cat="${R.cat}" data-opt="${R.opt}"><b>${esc(LAW_CATS[R.cat].opts[R.opt].name)}</b></a> · support <b class="${(R.support || 0) >= 0.5 ? 'good' : 'bad'}">${pct(R.support || 0)}</b> · ${Math.round(R.progress)}% through${this.gsLobbyNote(g, c)}</div>`
      : `<div class="small muted gs-bill">No law is before the house: one reform at a time.</div>`;
    h += '</div>';
    // The ruling party and where it stands on each law.
    const rp = c.parties.find(p => p.id === c.rulingParty) || c.parties[0];
    if (rp) {
      h += `<div class="gs-box"><div class="gs-party"><span class="swatch" style="background:${rp.color}"></span><b>${esc(rp.name)}</b> <span class="small muted">${ideologyText(rp)}</span></div><table class="gs-stances small">`;
      for (const [, cats] of GS_GROUPS) for (const cat of cats) {
        const s = gsStance(cat, rp), same = s === c.laws[cat];
        h += `<tr><td>${esc(LAW_CATS[cat].name)}</td><td><a href="#" data-act="gspick" data-cat="${cat}" data-opt="${same ? '' : s}" class="${same ? '' : 'warn'}" title="${same ? 'The law today' : 'The party would change this law'}">${esc(LAW_CATS[cat].opts[s].name)}</a></td></tr>`;
      }
      h += '</table></div>';
    }
    // Voters and the whole people.
    h += `<div class="gs-box gs-pies">${this.donutHtml('gs-voters', gsLeanings(c, true), { title: c.laws.suffrage === 'none' ? 'Voters (none vote)' : 'Voters' })}${this.donutHtml('gs-people', gsLeanings(c, false), { title: 'The whole people' })}</div>`;
    // Important issues.
    const iss = gsIssues(g, c, 8);
    h += `<div class="gs-box"><div class="gs-sub">Important issues</div><table class="list gs-issues small"><tr><th>Change</th><th title="Share of voters who prefer it">Voters</th><th title="${free ? 'Share of the seats that would vote for it' : 'Backing in the power base'}">${free ? 'Seats' : 'Base'}</th><th title="Interest groups that want it">Groups</th></tr>`;
    for (const r of iss) {
      h += `<tr class="click" data-act="gspick" data-cat="${r.cat}" data-opt="${r.opt}"><td>${esc(LAW_CATS[r.cat].opts[r.opt].name)}</td><td class="${r.pub >= 0.5 ? 'good' : ''}">${pct(r.pub)}</td><td class="${r.dec >= 0.5 ? 'good' : 'bad'}">${pct(r.dec)}</td><td>${r.igs.map(f => `<span title="${esc(FACTIONS[f].name)}">${FACTIONS[f].icon}</span>`).join(' ')}</td></tr>`;
    }
    return h + '</table></div></div>';
  },

  gsTabsHtml(gs) {
    const t = (k, label) => `<button class="${gs.tab === k ? 'active' : ''}" data-act="gstab" data-k="${k}">${label}</button>`;
    return `<div class="gs-tabs">${t('laws', 'Laws')}${t('movements', 'Movements')}${t('groups', 'Interest groups')}</div>`;
  },

  gsLawsHtml(c, g, gs) {
    const P = lawPresetOf(c), R = c.reform, rp = c.parties.find(p => p.id === c.rulingParty) || c.parties[0];
    let h = '';
    if (gs.pick && LAW_CATS[gs.pick.cat]) h += this.gsDrawerHtml(c, g, gs.pick);
    for (const [title, cats] of GS_GROUPS) {
      h += `<div class="gs-group"><div class="gs-group-title">${esc(title)}</div><div class="gs-ladders">`;
      for (const cat of cats) {
        const C = LAW_CATS[cat], cur = c.laws[cat], stance = rp ? gsStance(cat, rp) : null;
        h += `<div class="gs-ladder${gs.pick && gs.pick.cat === cat ? ' on' : ''}"><div class="gs-ladder-head" data-act="gspick" data-cat="${cat}" data-opt="">${esc(C.name)}${cur !== P[cat] ? ' <span title="Breaks with the regime\'s tradition">◇</span>' : ''}</div>`;
        for (const opt in C.opts) {
          const O = C.opts[opt], isCur = opt === cur, inBill = R && R.cat === cat && R.opt === opt;
          const sup = isCur ? null : lawSupport(g, c, cat, opt);
          const tip = `${O.name}: ${O.desc}${opt === P[cat] ? ' (the regime\'s tradition)' : ''}${opt === stance && rp ? ` · ${rp.name} favors this` : ''}`;
          h += `<div class="gs-rung${isCur ? ' cur' : ''}${inBill ? ' bill' : ''}${gs.pick && gs.pick.cat === cat && gs.pick.opt === opt ? ' sel' : ''}" data-act="gspick" data-cat="${cat}" data-opt="${isCur ? '' : opt}" title="${esc(tip)}">
            <span class="gs-tick">${isCur ? '✓' : ''}</span><span class="gs-name">${esc(O.name)}</span>${opt === stance && rp ? `<span class="gs-dot" style="background:${rp.color}"></span>` : ''}
            <span class="gs-sup ${sup == null ? '' : sup >= 0.5 ? 'good' : 'bad'}">${inBill ? Math.round(R.progress) + '%…' : sup == null ? '' : pct(sup)}</span></div>`;
        }
        h += '</div>';
      }
      h += '</div></div>';
    }
    h += `<p class="small muted gs-legend">✓ the law today · percentages: support the change would get today${rp ? ` · <span class="gs-dot" style="background:${rp.color}"></span> where ${esc(rp.name)} stands` : ''} · ◇ the law breaks with the regime's tradition. Click an option to weigh it.</p>`;
    return h;
  },

  gsDrawerHtml(c, g, pick) {
    const cat = pick.cat, C = LAW_CATS[cat], cur = c.laws[cat], opt = pick.opt && C.opts[pick.opt] && pick.opt !== cur ? pick.opt : null, R = c.reform;
    let h = `<div class="gs-drawer"><div class="law-drawer-head"><span><b>${esc(C.name)}</b> · today: ${esc(C.opts[cur].name)}</span><a href="#" data-act="gspick" data-cat="" data-opt="">Close ✕</a></div>`;
    if (!opt) return h + `<p class="small muted" style="margin:4px 0">${esc(C.opts[cur].desc)} Pick another option to see who gains and who loses.</p></div>`;
    const O = C.opts[opt], sup = lawSupport(g, c, cat, opt);
    const fx = Object.fromEntries(Object.entries(O.fx).map(([k, v]) => [k, v - (C.opts[cur].fx[k] || 0)]).concat(Object.entries(C.opts[cur].fx).filter(([k]) => !(k in O.fx)).map(([k, v]) => [k, -v])).filter(([k, v]) => v && !['growth', 'army'].includes(k) && !FACTION_KEYS.includes(k)));
    h += `<div class="lbl"><b>${esc(O.name)}</b></div><div class="small muted">${esc(O.desc)}</div>${socialLawOutlookHtml(c, cat, opt)}<div>${describeEffects(fx)}</div>${this.winnersHtml(c, g, cat, opt, interestClout(c))}
      <div class="small" style="display:flex;justify-content:space-between;align-items:center;margin-top:4px;gap:6px;flex-wrap:wrap"><span>Support: <b class="${sup >= 0.5 ? 'good' : 'bad'}">${pct(sup)}</b></span>
      <span><button class="primary" data-act="propose" data-cat="${cat}" data-opt="${opt}" ${R ? 'disabled title="Another reform is already under way"' : ''}>Propose</button>
      ${canReferendum(c) ? `<button data-act="referendum" data-cat="${cat}" data-opt="${opt}" ${referendumWait(g, c) > 0 ? 'disabled' : ''}>Referendum · public ${pct(publicSupport(g, c, cat, opt))}</button>` : ''}</span></div></div>`;
    return h;
  },

  gsGroupsHtml(c, g) {
    const gv = GOVS[c.gov], clout = interestClout(c), svc = typeof svcMembersByGroup === 'function' ? svcMembersByGroup(c) : {};
    let h = `<table class="list small gs-groups"><tr><th>Group</th><th>Clout</th><th>Loyalty</th><th>Leader</th><th>Wants</th></tr>`;
    for (const f of FACTION_KEYS.slice().sort((a, b) => clout[b] - clout[a])) {
      const F = FACTIONS[f], ld = c.igLeaders && c.igLeaders[f], dem = interestDemand(c, f), L = Math.round(c.factions[f]);
      h += `<tr><td>${F.icon} ${gv.base[f] ? '★ ' : ''}${esc(F.name)}</td><td>${pct(clout[f])}</td><td class="${L >= 50 ? 'good' : L < 30 ? 'bad' : ''}">${L}</td><td>${ld ? `${esc(ld.name)} <span class="${ld.stance === 'radical' ? 'bad' : 'muted'}">(${ld.stance})</span>` : '<span class="muted">none</span>'}</td>
        <td>${dem ? `<a href="#" data-act="gspick" data-cat="${dem.cat}" data-opt="${dem.opt}">${esc(LAW_CATS[dem.cat].opts[dem.opt].name)}</a>` : '<span class="muted">content with the laws</span>'}</td></tr>`;
      // Its members from the shops and offices, by trade (middleclass.js): heads, and their share of the group's weight.
      const M = (svc[f] || []).filter(x => x.n >= 50);
      if (M.length) h += `<tr class="gs-members"><td></td><td colspan="4" class="muted" title="People of the services in this group, read from this month's books: how many, and their share of the group's clout (by their numbers, their income against a clerk's going pay, the jobs they give and how freely they can organize).">From the shops and offices: ${M.slice(0, 5).map(x => `${esc(x.who)} ${fmtPopPlain(x.n)} <span class="small">(${pct(x.clout, 1)})</span>`).join(', ')}</td></tr>`;
    }
    const U = c.clerkUnion, S = U && U.strike;
    return h + `</table>${U && U.members >= 100 ? `<p class="small">⚒ <b>The clerks' union:</b> ${fmtPopPlain(U.members)} clerks of the shops, carriers, banks and registries${c.laws.labor === 'stateUnions' ? ', enrolled in the official union' : ''}, counted with the workers and in the labor movement.${S ? ` <span class="bad">On strike: the ${esc(SVC_POL.TRADES[S.t].clerks)}, ${pct(S.s)} of the counters shut this month.</span>` : ''}</p>` : ''}<p class="small muted">★ the regime's power base. Hear a group's price and act on its leader from the Politics page.</p>`;
  },
});
