'use strict';
// The Journal window: the nation's goals (journal.js; ROADMAP "Content density", step 5). Each open
// goal as a card with its target, how far along it is against the time gone, what a pledge puts at
// stake and who wants it; then what the situation calls for next, and the record of goals met and
// missed. A window only (Windows instead of tabs): opened from the outliner, the Overview and the
// Politics page. Read-only on the simulation: goals are taken up and answered in their dialogs.

Object.assign(UI, {
  openJournal() {
    if (typeof Workspace === 'undefined') return;
    const vw = window.innerWidth, vh = window.innerHeight;
    const w = Math.min(480, vw - 40), h = Math.min(620, vh - 100);
    Workspace.openWindow('journal', null, null, { x: Math.max(12, Math.min(vw - w - 460, 60)), y: 80, w, h });
  },

  viewJournal(c, g) {
    const J = journalView(g, c);
    let h = `<div class="jr"><p class="small muted jr-intro">Goals come from the state of the nation. Pledged in public, a goal met strengthens the government and a goal missed weakens it; a quiet goal risks little and earns little. In good years the nation is offered ambitions: longer, larger goals that pay more when met and cost less when missed, and lead on to the next rung. Progress is read from the real numbers each month.</p>`;
    h += `<div class="jr-sub">Open goals <span class="muted">(${J.active.length} of ${J.max})</span></div>`;
    if (!J.active.length) h += `<div class="small muted jr-empty">No goals are open.${J.next != null ? ` The next can be offered from ${esc(gameDate(g, J.next))}, if the situation calls for one.` : ''}</div>`;
    for (const r of J.active) h += this.journalCard(g, r);
    if (J.horizon.length) {
      h += `<div class="jr-sub">The situation calls for</div><div class="jr-horizon small">`;
      for (const x of J.horizon) h += `<div class="jr-hz"><span>${x.icon} ${esc(x.title)}${x.ambition ? ' <span class="jr-pl amb" title="An ambition: offered when the nation is doing well">ambition</span>' : ''}</span><span class="muted">${esc(x.measure)} ${esc(x.now)}${x.back ? ` · set aside until ${esc(gameDate(g, x.back))}` : ''}</span></div>`;
      h += `</div>`;
    }
    if (J.done.length) {
      h += `<div class="jr-sub">Met and missed</div><table class="list jr-done small">`;
      for (const r of J.done) h += `<tr><td>${r.met ? '<span class="good">✓</span>' : r.lapsed ? '<span class="muted" title="Lapsed: its subject is gone">–</span>' : '<span class="bad">✗</span>'}</td><td>${r.icon} ${esc(r.title)}${r.pledged ? ' <span class="jr-pl" title="Pledged in public">pledged</span>' : ''}</td><td class="muted">${esc(r.now)} / ${esc(r.target)}</td><td class="muted">${esc(gameDate(g, r.end))}</td></tr>`;
      h += `</table>`;
    }
    return h + '</div>';
  },

  journalCard(g, r) {
    const F = FACTIONS[r.group], c = this.player(), m = c && c.cabinet ? c.cabinet[r.post] : null;
    const word = r.onTrack === 'good' ? 'On track' : r.onTrack === 'warn' ? 'Behind' : 'Far behind';
    return `<div class="jr-card ${r.onTrack}">
      <div class="jr-head"><span class="jr-title">${r.icon} ${esc(r.title)}</span>${r.ambition ? `<span class="jr-pl amb" title="An ambition: a larger reward when met, a smaller cost when missed">${r.humbler ? 'humbler ambition' : 'ambition'}</span>` : ''}${r.pledged ? '<span class="jr-pl" title="Pledged in public">pledged</span>' : '<span class="jr-pl quiet" title="Not pledged in public">quiet</span>'}</div>
      <div class="small">${esc(r.measure)}: <b>${esc(r.now)}</b> · from ${esc(r.start)} to <b>${esc(r.target)}</b>${r.eased ? ' <span class="muted">(lowered)</span>' : ''}</div>
      <div class="jr-bar" title="${Math.round(r.progress * 100)}% of the way; ${Math.round(r.used * 100)}% of the time gone"><i class="${r.onTrack}" style="width:${Math.round(r.progress * 100)}%"></i><b style="left:${Math.round(r.used * 100)}%"></b></div>
      <div class="jr-foot small"><span class="${r.onTrack}">${word} · ${Math.round(r.progress * 100)}%</span><span>${r.left} months left · by ${esc(gameDate(g, r.until))}</span></div>
      ${r.next.length ? `<div class="small jr-next" title="Met, this goal opens the way to the next rung">Leads to: ${r.next.map(esc).join(', ')}</div>` : ''}
      <div class="small muted">${esc(r.stakes)} Wanted by the ${esc(F.icon + ' ' + F.name.toLowerCase())}${m ? `; answers for it: ${esc(m.name)}` : ''}.</div>
    </div>`;
  },
});
