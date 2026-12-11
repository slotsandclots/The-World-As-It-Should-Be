'use strict';
// The page's side of the background worker (ROADMAP 16c). Off by default: nothing here runs unless
// the game is opened as index.html?worker.
//
// SimHost.start() starts js/simworker.js and returns a client whose send(type, fields) answers a
// promise, or null where a worker cannot start: Chrome refuses workers from file:// (the README's
// double-click), and very old browsers have none. The game then runs on the page as it always has.
//
// Today the game still runs on the page; the worker runs a twin of it (the "shadow"), so the cost
// of the worker's month, of its snapshot and of the snapshot's arrival on the page can be measured
// in a real browser before the game moves (step 3 of the plan). With ?worker&perf the speed meter
// shows them. The twin starts from the page's game as saved, and starts again after any action of
// the player's, since the interface does not send its commands through the worker yet (step 1).

const SimHost = {
  shadow: null,

  wanted() {
    try { return /[?&]worker\b/.test(location.search) && !/[?&]noworker\b/.test(location.search); } catch (e) { return false; }
  },

  // Can a worker start here? Not from file:// (Chrome: "cannot be accessed from origin 'null'").
  available() {
    try { return typeof Worker === 'function' && location.protocol !== 'file:'; } catch (e) { return false; }
  },

  // Start the worker. Resolves to a client once it has loaded the simulation, or to null.
  start(url) {
    if (!this.available()) return Promise.resolve(null);
    let worker;
    try { worker = new Worker(url || 'js/simworker.js'); } catch (e) { return Promise.resolve(null); }
    const waiting = new Map();
    let nextId = 1, onReady, closed = false;
    // A worker that never reports itself ready (a script that failed to load) is given up after a while.
    const timer = setTimeout(() => fail('the worker did not start'), 30000);
    const ready = new Promise(res => { onReady = res; });
    const fail = why => {
      clearTimeout(timer);
      if (!closed) { closed = true; worker.terminate(); }
      onReady(null);
      for (const w of waiting.values()) w.reject(new Error('Worker failed: ' + why));
      waiting.clear();
    };
    const client = {
      worker,
      lastArrival: 0,
      // Post a message; the answer comes back as a promise (rejected when the worker reports an error).
      send(type, fields) {
        if (closed) return Promise.reject(new Error('The worker was stopped'));
        const id = nextId++;
        return new Promise((resolve, reject) => {
          waiting.set(id, { resolve, reject });
          worker.postMessage(Object.assign({ id, type }, fields || {}));
        });
      },
      terminate() {
        clearTimeout(timer);
        closed = true;
        worker.terminate();
        for (const w of waiting.values()) w.reject(new Error('The worker was stopped'));
        waiting.clear();
      },
    };
    worker.onmessage = e => {
      const t = performance.now();
      const d = e.data;
      // The time from the worker posting a snapshot to the page holding it: the copy's read.
      if (d && d.sentAt && performance.timeOrigin) client.lastArrival = performance.timeOrigin + t - d.sentAt;
      if (d && d.ready) { clearTimeout(timer); onReady(client); return; }
      const w = d && waiting.get(d.id);
      if (!w) return;
      waiting.delete(d.id);
      if (d.ok) w.resolve(d); else w.reject(Object.assign(new Error(d.error || 'Worker error'), { workerStack: d.stack }));
    };
    worker.onerror = e => {
      if (e.preventDefault) e.preventDefault();
      fail(e.message || 'unknown');
    };
    return ready;
  },

  // The measuring twin behind ?worker: after each month on the page, the worker steps its copy too.
  async startShadow() {
    if (this.shadow || !this.wanted()) return this.shadow;
    const client = await this.start();
    if (!client) { this.note('worker', 'unavailable here (file:// or no Worker): the game runs on the page'); return null; }
    this.shadow = { client, game: null, stale: true, busy: false, months: 0, skipped: 0 };
    return this.shadow;
  },

  // Load the page's game into the twin (as a save: numbers rounded to 6 digits, so close, not identical).
  async syncShadow(g) {
    const S = this.shadow;
    // Cleared before the save is taken, so an action of the player's during the load marks it stale again.
    S.stale = false;
    const r = await S.client.send('load', { text: serializeGame(g) });
    const t0 = performance.now();
    S.game = gameFromStatic(r.world, r.snap);
    this.stat('page: twin loaded', performance.now() - t0);
  },

  async shadowStep(g) {
    const S = this.shadow;
    if (!S || !g || g.player < 0) return;
    // Still working on the last month (the fastest speed on a large world): the twin is behind, so start it again.
    if (S.busy) { S.skipped++; S.stale = true; return; }
    S.busy = true;
    try {
      // A new or loaded game on the page, or the player acted: the twin starts again from the page's game.
      if (S.stale || !S.game || S.pageGame !== g) { S.pageGame = g; await this.syncShadow(g); }
      else {
        const r = await S.client.send('step', { mode: 'month' });
        this.stat('worker: month', r.ms.work);
        this.stat('worker: snapshot made', r.ms.snapshot);
        this.stat('page: snapshot arrives', S.client.lastArrival);
        const t0 = performance.now();
        applySnapshot(S.game, r.snap);
        this.stat('page: snapshot applied', performance.now() - t0);
        S.months++;
      }
    } catch (e) {
      this.note('worker', 'error: ' + e.message);
      S.stale = true;
    } finally { S.busy = false; }
  },

  stat(label, ms) {
    if (typeof Perf === 'undefined' || !isFinite(ms)) return;
    const s = Perf.stats[label] || (Perf.stats[label] = { last: 0, max: 0, list: [] });
    s.last = ms; s.list.push(ms); if (s.list.length > 30) s.list.shift();
  },

  note(label, text) {
    if (typeof console !== 'undefined') console.info('[worker] ' + label + ': ' + text);
  },

  // Hook the twin onto the page's clock without changing App: after a month, and after the player acts.
  install() {
    if (!this.wanted() || typeof App === 'undefined' || this._installed) return;
    this._installed = true;
    const host = this;
    const afterStep = App.afterStep, afterAction = App.afterAction, startAs = App.startAs;
    App.afterStep = function (g) { const r = afterStep.apply(this, arguments); host.shadowStep(g); return r; };
    App.afterAction = function () { const r = afterAction.apply(this, arguments); if (host.shadow) host.shadow.stale = true; return r; };
    App.startAs = function () { const r = startAs.apply(this, arguments); if (host.shadow) host.shadow.stale = true; return r; };
    this.startShadow();
  },
};

if (typeof window !== 'undefined') window.addEventListener('DOMContentLoaded', () => setTimeout(() => SimHost.install(), 0));
