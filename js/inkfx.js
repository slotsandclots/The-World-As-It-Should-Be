'use strict';
// Ink on paper for the windows (ROADMAP 14i, "The map comes alive": the windows as you use them).
//   - A decision taken in a dialog is stamped: as the dialog closes, a rubber stamp with the day's date lands
//     on the answer chosen and the sheet slides away. The choice itself is made at once, as before; the stamp
//     is drawn on a copy of the sheet that nobody can click.
//   - A law that passes is inked in: where the law's ladder (the politics screen) or its cell (the
//     Constitution) is on screen, the new law's line fills with ink and a seal is pressed beside it. It is read
//     from the player's own laws as they change, whoever passed them (a bill, a referendum, a concession to a
//     movement, a decree), and the ink keeps drying across the windows being redrawn.
// Nothing here changes the game. Under "reduced motion" there is no stamp and no ink.
// DOM-side: not a simulation file.

const INKFX = {
  STAMP_MS: 1150, // the stamped sheet's life on screen
  INK_MS: 2800,   // a new law's ink spreading and drying
};

const InkFx = {
  laws: null, lawsGame: null, lawsPlayer: -1, fresh: {}, observer: null, queued: false,

  reduced() {
    if (typeof Settings !== 'undefined' && Settings.isReducedMotion && Settings.isReducedMotion()) return true;
    return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  },

  // The stamp on a decision: back is the dialog's backdrop, btn the answer chosen. Returns the stamped copy.
  stamp(back, btn) {
    if (this.reduced() || !back || !btn || typeof document === 'undefined') return null;
    const modal = back.querySelector('.modal');
    if (!modal) return null;
    const r = modal.getBoundingClientRect(), br = btn.getBoundingClientRect();
    if (!(r.width > 0) || !(br.width > 0)) return null;
    const ghost = modal.cloneNode(true);
    for (const el of ghost.querySelectorAll('[id]')) el.removeAttribute('id');
    ghost.classList.add('ink-ghost');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.style.cssText += `;position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;margin:0;max-height:none;overflow:hidden;animation-duration:${INKFX.STAMP_MS}ms`;
    // The answer chosen stands out on the copy; the others fade.
    const opts = [...modal.querySelectorAll('.modal-foot button')], i = opts.indexOf(btn);
    const copies = ghost.querySelectorAll('.modal-foot button');
    copies.forEach((b, k) => b.classList.add(k === i ? 'ink-chosen' : 'ink-passed'));
    const st = document.createElement('div');
    st.className = 'ink-stamp';
    const g = typeof App !== 'undefined' ? App.game : null;
    const date = g && typeof gameDate === 'function' ? gameDate(g) : '';
    st.innerHTML = `<span class="ink-stamp-word">Decided</span>${date ? `<span class="ink-stamp-date">${esc(date)}</span>` : ''}`;
    const sw = Math.min(190, br.width * 0.55);
    st.style.cssText = `left:${br.left - r.left + br.width - sw - 6}px;top:${br.top - r.top + br.height / 2}px;width:${sw}px;animation-duration:${INKFX.STAMP_MS}ms`;
    ghost.appendChild(st);
    document.body.appendChild(ghost);
    setTimeout(() => ghost.remove(), INKFX.STAMP_MS + 60);
    return ghost;
  },

  // The player's laws against those last seen: a law that changed is freshly inked.
  watch(game) {
    if (!game || game.player < 0) return;
    const c = game.countries[game.player];
    if (!c || !c.laws) return;
    if (this.lawsGame !== game || this.lawsPlayer !== game.player || !this.laws) {
      this.lawsGame = game; this.lawsPlayer = game.player; this.laws = Object.assign({}, c.laws); this.fresh = {};
      return;
    }
    const now = performance.now();
    for (const k in c.laws) if (this.laws[k] !== undefined && c.laws[k] !== this.laws[k]) this.fresh[k] = now;
    this.laws = Object.assign({}, c.laws);
    for (const k in this.fresh) if (now - this.fresh[k] > INKFX.INK_MS) delete this.fresh[k];
    if (Object.keys(this.fresh).length) this.apply();
  },

  // Marks a freshly passed law's line wherever it is on screen, its ink as far along as the time since it passed.
  apply() {
    const now = performance.now(), keys = Object.keys(this.fresh);
    if (!keys.length || typeof document === 'undefined') return;
    for (const k of keys) {
      const age = now - this.fresh[k];
      if (age > INKFX.INK_MS || this.reduced()) { delete this.fresh[k]; continue; }
      const sel = `.gs-ladder .gs-rung.cur[data-cat="${k}"], .const-cell[data-cat="${k}"]`;
      for (const el of document.querySelectorAll(sel)) {
        if (el.classList.contains('ink-fresh')) continue;
        el.classList.add('ink-fresh');
        el.style.setProperty('--ink-delay', `-${Math.round(age)}ms`);
        el.style.setProperty('--ink-ms', `${INKFX.INK_MS}ms`);

      }
    }
  },

  // Windows are redrawn often: a new law's line is marked again whenever it is drawn anew.
  install() {
    if (this.observer || typeof MutationObserver === 'undefined' || typeof document === 'undefined') return;
    this.observer = new MutationObserver(() => {
      if (this.queued || !Object.keys(this.fresh).length) return;
      this.queued = true;
      requestAnimationFrame(() => { this.queued = false; this.apply(); });
    });
    this.observer.observe(document.body, { childList: true, subtree: true });
  },
};

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => InkFx.install());
  else InkFx.install();
}
