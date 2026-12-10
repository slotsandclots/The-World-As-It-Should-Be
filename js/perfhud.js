'use strict';
// The speed meter: open the game as index.html?perf (or call Perf.toggle() in the console) to see,
// in a corner, how smoothly the screen is drawn and what the slow parts cost on this computer:
// frames a second, the slowest frames, the 3D map's resolution and graphics card, and how long the
// month's simulation, the interface and the map labels took. Off, it costs nothing: the timers are
// only put in place when the meter is first shown.

const Perf = {
  on: false, el: null, frames: [], stats: {}, wrapped: false, last: 0,

  init() {
    let want = false;
    try { want = /[?&]perf\b/.test(location.search) || localStorage.getItem('twaisb_perf') === '1'; } catch (e) { /* private window */ }
    if (want) this.toggle(true);
  },

  toggle(on) {
    this.on = on == null ? !this.on : !!on;
    try { localStorage.setItem('twaisb_perf', this.on ? '1' : '0'); } catch (e) { /* private window */ }
    if (!this.on) { if (this.el) this.el.remove(); this.el = null; return; }
    this.wrap();
    if (!this.el) {
      this.el = document.createElement('pre');
      this.el.id = 'perf-hud';
      this.el.style.cssText = 'position:fixed;right:8px;bottom:8px;z-index:9999;margin:0;padding:6px 8px;font:11px/1.35 monospace;' +
        'color:#f3ead2;background:rgba(20,14,8,0.82);border:1px solid rgba(210,175,100,0.5);border-radius:4px;pointer-events:none;white-space:pre';
      document.body.appendChild(this.el);
    }
    const loop = t => {
      if (!this.on) return;
      if (this.last) this.frames.push(t - this.last);
      this.last = t;
      if (this.frames.length > 240) this.frames.shift();
      if (!this._shownAt || t - this._shownAt > 500) { this._shownAt = t; this.show(); }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  },

  // Time a function each time it runs, keeping the last few results.
  time(obj, name, label) {
    const f = obj && obj[name];
    if (typeof f !== 'function') return;
    const S = this.stats;
    obj[name] = function () {
      const t0 = performance.now();
      try { return f.apply(this, arguments); } finally {
        const d = performance.now() - t0, s = S[label] || (S[label] = { last: 0, max: 0, list: [] });
        s.last = d; s.list.push(d); if (s.list.length > 30) s.list.shift();
      }
    };
  },

  wrap() {
    if (this.wrapped) return;
    this.wrapped = true;
    this.time(window, 'stepGame', 'simulation, a week');
    this.time(window, 'tick', 'simulation, month start');
    this.time(UI, 'refresh', 'interface refresh');
    this.time(UI, 'drawLabels', 'map labels');
    if (App.renderer) this.time(App.renderer, 'render', '2D map redraw');
    if (App.map3d) this.time(App.map3d, 'buildCitiesMesh', '3D towns rebuild');
  },

  show() {
    if (!this.el) return;
    const fr = this.frames.slice().sort((a, b) => a - b);
    const avg = fr.length ? fr.reduce((a, b) => a + b, 0) / fr.length : 0;
    const p95 = fr.length ? fr[Math.floor(fr.length * 0.95)] : 0;
    const m = App.map3d;
    const lines = [
      `fps ${avg ? (1000 / avg).toFixed(0) : '-'}   slowest 5% ${p95.toFixed(0)} ms   worst ${fr.length ? fr[fr.length - 1].toFixed(0) : '-'} ms`,
    ];
    if (m && m.active) {
      const info = m.gl.info.render;
      lines.push(`3D  resolution x${m.gl.getPixelRatio()} (full x${m.fullPR})  ${(info.triangles / 1e6).toFixed(2)}M triangles  ${info.calls} draws`);
      if (m.gpuName) lines.push(`    ${m.gpuName.slice(0, 60)}`);
    } else lines.push('2D map');
    for (const [k, s] of Object.entries(this.stats)) {
      const mx = Math.max(...s.list);
      lines.push(`${k.padEnd(24)} ${s.last.toFixed(1).padStart(6)} ms  (worst of last ${s.list.length}: ${mx.toFixed(0)})`);
    }
    if (performance.memory) lines.push(`memory ${(performance.memory.usedJSHeapSize / 1e6).toFixed(0)} MB`);
    this.el.textContent = lines.join('\n');
  },
};

window.addEventListener('DOMContentLoaded', () => setTimeout(() => Perf.init(), 0));
