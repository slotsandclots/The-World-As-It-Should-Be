'use strict';
// What changed and why (ROADMAP 14f, step 1): the window that reads the monthly reports of changes.js.
// The latest month first, each change with its arrow, its sentence and the reasons the simulation
// gives for it, grouped by kind; earlier months below, folded. Each change can open the page it is
// about. Read-only on the simulation.

Object.assign(UI, {
  openChanges() {
    if (typeof Workspace === 'undefined') return;
    const vw = window.innerWidth, vh = window.innerHeight;
    const w = Math.min(560, vw - 40), h = Math.min(640, vh - 110);
    // Beside the outliner, over the map: the map stays in view on the right of the window.
    Workspace.openWindow('changes', null, null, { x: Math.max(12, Math.round(vw * 0.5 - w - 40)), y: 86, w, h });
    this.chgSeen = App.game ? App.game.month : null;
    this.renderTopbar();
  },

  // The top-bar button: how many things moved this month, lit until the report is opened.
  changesMedal(g) {
    const r = typeof latestChanges === 'function' ? latestChanges(g) : null;
    const n = r ? r.items.length + (r.more || 0) : 0;
    const fresh = n > 0 && this.chgSeen !== g.month;
    return `<button class="medal tb-changes ${fresh ? 'fresh' : ''}" data-act="changes" title="What changed this month, and why">` +
      `<span class="medal-ico">${icon('ledger', 16)}</span><span class="medal-txt"><b>${n || '—'}</b><small>${n === 1 ? 'Change' : 'Changes'}</small></span></button>`;
  },

  chgEntryHtml(it) {
    const arrow = it.d > 0 ? '▲' : '▼', cls = it.good === true ? 'good' : it.good === false ? 'bad' : 'muted';
    const why = it.causes && it.causes.length
      ? `<div class="chg-why"><span class="muted">${it.pull ? 'Pulled by' : 'Why'}:</span> ${it.causes.map(([k, t, gd]) => `<span class="chg-cause">${k ? esc(k) + ' ' : ''}<b class="${gd === true ? 'good' : gd === false ? 'bad' : ''}">${esc(t)}</b></span>`).join('')}</div>` : '';
    const go = it.tab && TAB_VIEW_METHODS[it.tab] ? `<button class="chg-go" data-act="chgopen" data-tab="${it.tab}" title="Open the page">›</button>` : '';
    return `<div class="chg-item"><span class="chg-arrow ${cls}">${arrow}</span><div class="chg-main"><div class="chg-text">${esc(it.text)}</div>${why}</div><span class="chg-short ${cls}">${esc(it.short || '')}</span>${go}</div>`;
  },

  chgMonthHtml(g, r, open) {
    const byCat = {};
    for (const it of r.items) (byCat[it.cat] = byCat[it.cat] || []).push(it);
    let body = '';
    for (const k in CHANGE_CATS) {
      if (!byCat[k]) continue;
      body += `<div class="chg-cat">${icon(CHANGE_CATS[k].icon, 13)} ${CHANGE_CATS[k].name}</div>` + byCat[k].map(it => this.chgEntryHtml(it)).join('');
    }
    if (r.more) body += `<div class="muted small chg-more">And ${r.more} smaller change${r.more > 1 ? 's' : ''}.</div>`;
    const good = r.items.filter(it => it.good === true).length, bad = r.items.filter(it => it.good === false).length;
    return `<details class="chg-month" ${open ? 'open' : ''}><summary><span class="chg-date">${gameDate(g, r.m)}</span>` +
      `<span class="chg-tally">${r.items.length ? `<span class="good">${good} better</span> · <span class="bad">${bad} worse</span>` : 'quiet'}</span></summary>${body || '<div class="muted small">Nothing moved far enough to note.</div>'}</details>`;
  },

  viewChanges(c, g) {
    const C = g.changes;
    let h = `<div class="chg"><p class="small muted chg-intro">What moved in ${esc(c.name)}, and why. A measure is noted once it has moved far enough since it was last noted, so a slow drift shows as well as a sudden jump.</p>`;
    if (!C || C.player !== g.player || !C.months.length) return h + `<p class="muted">The first report comes at the end of the month.</p></div>`;
    const ms = C.months.slice().reverse();
    ms.forEach((r, i) => { h += this.chgMonthHtml(g, r, i === 0); });
    return h + '</div>';
  },
});
