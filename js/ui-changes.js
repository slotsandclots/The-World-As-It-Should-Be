'use strict';
// What changed and why (ROADMAP 14f, step 1): the window that reads the monthly reports of changes.js.
// The latest month first, each change with its arrow, its sentence and the reasons the simulation
// gives for it, grouped by kind; earlier months below, folded. Each change can open the page it is
// about. Read-only on the simulation.

// The staples that are food: a shortage of these points to a hungry province first.
const CHG_FOOD = ['grain', 'fish', 'meat', 'salt'];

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

  // Where a change happens (step 3 of "Seeing the simulation move"): the province it belongs to, if it belongs
  // somewhere. Unrest rising or stability falling: the most restless province; a movement: the province with
  // most of the classes it grows from (where it organizes on the map); a shortage of a staple or a dearer staple
  // (isStapleGood, changes.js; keys 'short:<good>' and 'price:<good>'): for food, a province in famine, going
  // hungry or with a failed harvest, else (and for clothes and fuel) the largest, where most mouths go without;
  // a class's living standard: the province with most of that class. Joblessness has no province: the
  // simulation keeps unemployment for the nation only. Read-only.
  // Returns { prov, why } or null.
  chgPlace(g, c, it) {
    if (!g || !c || !it) return null;
    const provs = g.world.provinces.filter(p => p.owner === c.id && p.pops && p.occ == null);
    if (!provs.length) return null;
    const most = f => provs.reduce((b, p) => (f(p) > f(b) ? p : b), provs[0]);
    const k = it.key || '', [kind, sub] = k.split(':');
    if ((k === 'unrest' && it.d > 0) || (k === 'stability' && it.d < 0)) {
      if (typeof provinceUnrest !== 'function') return null;
      const p = most(p => provinceUnrest(g, p));
      return provinceUnrest(g, p) >= 20 ? { prov: p.id, why: `the most restless province (unrest ${Math.round(provinceUnrest(g, p))})` } : null;
    }
    if (kind === 'mv' && typeof MS_MOVEMENT_BASE !== 'undefined' && MS_MOVEMENT_BASE[sub]) {
      const base = MS_MOVEMENT_BASE[sub], p = most(p => base.reduce((t, x) => t + (p.pops[x] || 0), 0));
      return { prov: p.id, why: 'where most of the classes it grows from live' };
    }
    if ((kind === 'short' || kind === 'price') && typeof isStapleGood === 'function' && isStapleGood(sub) && it.d > 0) {
      const food = CHG_FOOD.includes(sub), hungry = food ? provs.filter(p => p.famine || (p.hunger || 0) >= 0.5 || p.harvest) : [];
      if (hungry.length) { const p = hungry.sort((a, b) => (b.famine ? 2 : 0) + (b.hunger || 0) - (a.famine ? 2 : 0) - (a.hunger || 0))[0]; return { prov: p.id, why: p.famine ? 'in famine' : p.harvest ? 'a failed harvest' : 'going hungry' }; }
      const p = most(p => p.pop || 0);
      return { prov: p.id, why: 'where most mouths go without' };
    }
    if (kind === 'sol' && POP_TYPES[sub]) {
      const p = most(p => p.pops[sub] || 0);
      return { prov: p.id, why: `where most ${POP_TYPES[sub].name.toLowerCase()} live` };
    }
    return null;
  },

  chgEntryHtml(it) {
    const arrow = it.d > 0 ? '▲' : '▼', cls = it.good === true ? 'good' : it.good === false ? 'bad' : 'muted';
    const why = it.causes && it.causes.length
      ? `<div class="chg-why"><span class="muted">${it.pull ? 'Pulled by' : 'Why'}:</span> ${it.causes.map(([k, t, gd]) => `<span class="chg-cause">${k ? esc(k) + ' ' : ''}<b class="${gd === true ? 'good' : gd === false ? 'bad' : ''}">${esc(t)}</b></span>`).join('')}</div>` : '';
    const go = it.tab && TAB_VIEW_METHODS[it.tab] ? `<button class="chg-go" data-act="chgopen" data-tab="${it.tab}" title="Open the page">›</button>` : '';
    // Only the latest month points at a place: the map shows today, not the month a change was noted.
    const g = App.game, c = this.player && this.player(), P = it._latest && g ? this.chgPlace(g, c, it) : null, pp = P && g.world.provinces[P.prov];
    const place = pp ? `<div class="chg-place"><a href="#" data-act="chgplace" data-prov="${pp.id}" title="Show ${esc(pp.name)} on the map, in the left panel">📍 ${esc(pp.name)}</a> <span class="muted">· ${esc(P.why)}</span></div>` : '';
    return `<div class="chg-item"><span class="chg-arrow ${cls}">${arrow}</span><div class="chg-main"><div class="chg-text">${esc(it.text)}</div>${why}${place}</div><span class="chg-short ${cls}">${esc(it.short || '')}</span>${go}</div>`;
  },

  // The month in one line (step 4): while the game runs fast (speed 3 and up), the largest change of the
  // latest month, or of the last three when the latest was quiet, at the right end of the alert bar under the
  // date, beside the alerts rather than over them. A click opens the report.
  monthLineEntry(g) {
    const C = g && g.changes;
    if (!C || C.player !== g.player || !C.months.length) return null;
    const recent = C.months.slice(-3).reverse();
    for (const r of recent) if (r.items.length) return { m: r.m, it: r.items[0] };
    return null;
  },
  renderMonthLine() {
    const el = document.getElementById('month-line');
    if (!el) return;
    const g = App.game, fast = (App.speed || 0) >= 3, E = fast && g && !this.choosing ? this.monthLineEntry(g) : null;
    if (!E) { if (!el.hidden) { el.hidden = true; el.innerHTML = ''; if (this.syncAlertbar) this.syncAlertbar(); } return; }
    const it = E.it, cls = it.good === true ? 'good' : it.good === false ? 'bad' : 'muted';
    const html = `<span class="ml-date">${esc(gameDate(g, E.m))}</span><span class="${cls}">${it.d > 0 ? '▲' : '▼'}</span> ${esc(it.text)}`;
    if (el.innerHTML !== html) el.innerHTML = html;
    el.title = 'The biggest change of the month. Click for the whole report: what changed, and why.';
    if (el.hidden) { el.hidden = false; if (this.syncAlertbar) this.syncAlertbar(); }
    if (!el._wired) { el._wired = true; el.addEventListener('click', () => this.openChanges()); }
  },

  chgMonthHtml(g, r, open) {
    const byCat = {};
    for (const it of r.items) (byCat[it.cat] = byCat[it.cat] || []).push(it);
    let body = '';
    for (const k in CHANGE_CATS) {
      if (!byCat[k]) continue;
      body += `<div class="chg-cat">${icon(CHANGE_CATS[k].icon, 13)} ${CHANGE_CATS[k].name}</div>` + byCat[k].map(it => this.chgEntryHtml(open ? Object.assign({}, it, { _latest: true }) : it)).join('');
    }
    if (r.more) body += `<div class="muted small chg-more">And ${r.more} smaller change${r.more > 1 ? 's' : ''}.</div>`;
    const good = r.items.filter(it => it.good === true).length, bad = r.items.filter(it => it.good === false).length;
    return `<details class="chg-month" ${open ? 'open' : ''}><summary><span class="chg-date">${gameDate(g, r.m)}</span>` +
      `<span class="chg-tally">${r.items.length ? `<span class="good">${good} better</span> · <span class="bad">${bad} worse</span>` : 'quiet'}</span></summary>${body || '<div class="muted small">Nothing moved far enough to note.</div>'}</details>`;
  },

  // Another nation's changes (step 5), for the left-hand nation panel: its last three months, the latest first,
  // good and bad as that nation would see them. No page buttons or places: those open the player's own pages.
  nationChangesHtml(g, t) {
    if (typeof changesOf !== 'function' || !t || t.id === g.player) return '';
    const ms = changesOf(g, t.id);
    let body = '';
    for (const r of ms) {
      if (!r.items.length) continue;
      body += `<div class="chg-cat">${esc(gameDate(g, r.m))}</div>` + r.items.map(it => this.chgEntryHtml(Object.assign({}, it, { tab: null }))).join('') +
        (r.more ? `<div class="muted small chg-more">And ${r.more} smaller change${r.more > 1 ? 's' : ''}.</div>` : '');
    }
    const intro = `<p class="small muted chg-intro">What moved in ${esc(t.name)} lately, and why, as its own people would count it (▲ better or ▼ worse for them).</p>`;
    return `<div class="card lp-changes"><h3 title="The same report as your own month's changes, kept for every nation for three months: a rival's crisis or boom can be seen coming.">What changed in ${esc(t.name)}</h3>${intro}${body || `<p class="muted small">${ms.length ? 'Nothing has moved far enough to note in the last months.' : 'The first report comes at the end of the month.'}</p>`}</div>`;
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
