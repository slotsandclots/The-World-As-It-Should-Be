'use strict';
// The page's side of the background worker (ROADMAP 16c, "The simulation in a background thread").
//
// Where a worker can start (the game served over http or https), the simulation runs in it
// (js/simworker.js) and the page keeps a copy of the game that the map and the windows read:
// App.game stays the same object, and each step's snapshot is written into it in place
// (js/snapshot.js). Where a worker cannot start (Chrome refuses workers from file://, the README's
// double-click; very old browsers; index.html?noworker), the game runs on the page as it always has.
//
// - Steps: App asks SimHost.runStep for a month, a week or the weeks up to a day; the calendar waits
//   while the worker works, and the map and the windows keep drawing.
// - Commands: every simulation function that changes the game (SIM_COMMANDS, js/commands.js) is
//   wrapped on the page. Called on App.game, it runs on the copy as before, so the interface gets
//   its answer at once, and the same command goes to the worker. A command sent while a step is
//   in flight is run again on the copy once the step's snapshot arrives, as the worker runs it
//   after the step.
// - A game the page makes or loads (a new world, the campaign, a save) is handed to the worker as it
//   stands (worldStatic and snapshotGame), the first time it is stepped or commanded.
// - If the worker fails, the page takes the game back where it stands and carries on.
// With index.html?perf the speed meter shows the worker's month and the snapshot's costs.

const SimHost = {
  client: null, active: false, game: null, handles: null, handlesGame: null, inFlight: false, stale: false, depth: 0,
  stats: { steps: 0, commands: 0, redone: 0, mismatches: 0, failures: 0 },

  wanted() {
    try { return !/[?&]noworker\b/.test(location.search); } catch (e) { return false; }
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

  // Does the worker run this game? Only App's game, and only once the worker is ready.
  drives(g) { return this.active && !!g && g === App.game; },

  // Hand the page's game to the worker as it stands, if it does not have it yet, with the objects earlier
  // commands returned (an item takePending handed out and a dialog still holds), under the same numbers.
  adopt(g) {
    if (this.game === g) return;
    if (!this.handles || this.handlesGame !== g) { this.handles = makeCommandHandles(); this.handlesGame = g; }
    this.game = g;
    const t0 = performance.now();
    const snap = snapshotGame(g, { extra: { handles: [...this.handles.byId], next: this.handles.next } });
    this.client.send('adopt', { world: worldStatic(g), snap }).catch(e => this.fail(e));
    this.stat('page: game handed over', performance.now() - t0);
  },

  // Run a step in the worker and write the result into the page's game. mode: 'month', 'tick' or
  // 'until' (with week). Resolves once the page's game holds the new state.
  //
  // If the player changed the game while the step was in flight (a slider at the fastest speed), the
  // change belongs before the step, as it would on the page: the worker's step is dropped, the page runs
  // this one step itself, and hands the game over again. Rare, and always right.
  async runStep(g, mode, week) {
    this.adopt(g);
    this.inFlight = true;
    this.stale = false;
    const t0 = performance.now();
    let r = null, failed = null;
    try { r = await this.client.send('step', { mode, week }); } catch (e) { failed = e; }
    this.inFlight = false;
    if (failed) this.fail(failed);
    if (this.game !== g && !failed) return;
    if (failed || this.stale) {
      if (this.stale) this.stats.redone++;
      this.stale = false;
      this.stepOnPage(g, mode, week);
      this.game = null;
      return;
    }
    const t1 = performance.now();
    // The day each of this month's news lines was shown on is the page's own (App.datedNews): keep it.
    const days = new Map();
    for (let i = g.log.length - 1; i >= 0 && g.log[i].m >= g.month; i--) if (g.log[i].d != null) days.set(g.log[i].m + '|' + g.log[i].text, g.log[i].d);
    applySnapshot(g, r.snap);
    if (days.size) for (let i = g.log.length - 1; i >= 0 && g.log[i].m >= g.month - 1; i--) { const d = days.get(g.log[i].m + '|' + g.log[i].text); if (d != null) g.log[i].d = d; }
    this.stats.steps++;
    this.stat('page: snapshot applied', performance.now() - t1);
    this.stat('worker: step', r.ms.work);
    this.stat('worker: snapshot made', r.ms.snapshot);
    this.stat('page: snapshot arrives', this.client.lastArrival);
    this.stat('page: step round trip', performance.now() - t0);
  },

  // The same step as the worker's, on the page (App.step, App.weekStep).
  stepOnPage(g, mode, week) {
    this.depth++;
    try {
      if (mode === 'until') { while (!g.over && (g.week || 0) < week) { stepGame(g); if (!g.week) break; } }
      else { tick(g); if (mode === 'month' && baseStepMonths(SYSTEMS) < 1) while (!g.over && (g.week || 0) < 3) stepGame(g); }
    } finally { this.depth--; }
  },

  // Wrap the commands: on App's game they run on the copy and go to the worker too. The copy runs the
  // arguments as the worker will read them (decoded from what is sent), so both act on the same objects:
  // a dialog that kept a nation from before the last step acts on the nation as it is now.
  wrapCommands() {
    const host = this;
    for (const name of SIM_COMMANDS) {
      const f = window[name];
      if (typeof f !== 'function' || f.__simCommand) continue;
      const wrapped = function (game) {
        if (host.depth > 0 || !host.drives(game)) return f.apply(this, arguments);
        host.stats.commands++;
        // A step is in flight: the command runs on the page, and the step is redone there (runStep).
        if (host.inFlight) {
          host.stale = true;
          host.depth++;
          try { const r = f.apply(this, arguments); registerHandle(host.handles, r); return r; } finally { host.depth--; }
        }
        host.adopt(game);
        const enc = encodeCommandArgs(game, Array.prototype.slice.call(arguments, 1), host.handles);
        const args = enc.map(e => decodeCommandArg(game, e, host.handles));
        host.depth++;
        let r;
        try { r = f.call(this, game, ...args); } finally { host.depth--; }
        registerHandle(host.handles, r);
        const mine = JSON.stringify(plainResult(r));
        host.client.send('run', { name, enc }).then(ans => {
          // The worker should reach the same answer as the copy; if not, the next snapshot puts the copy right.
          if (JSON.stringify(ans.result) !== mine) {
            host.stats.mismatches++;
            console.warn('[worker] ' + name + ' gave another answer in the worker than on the page: ' + mine.slice(0, 300) + ' vs ' + JSON.stringify(ans.result).slice(0, 300) + ' args ' + JSON.stringify(enc).slice(0, 300));
          }
        }, e => host.fail(e));
        return r;
      };
      wrapped.__simCommand = true;
      window[name] = wrapped;
    }
  },

  // The page's game was changed outside the commands (a test setting up a case, the console): hand it
  // to the worker again as it stands before the next step or command.
  resync() { if (this.inFlight) this.stale = true; else this.game = null; },

  // Run the game on the page for a while (a check that steps it by hand), then hand it back as it stands.
  pause() { if (this.active) { this.active = false; this.paused = true; } },
  resume() { if (this.paused) { this.paused = false; this.game = null; this.active = !!this.client; } },

  fail(e) {
    if (!this.active) return;
    console.warn('[worker] stopped, the game runs on the page from here: ' + (e && e.message || e));
    this.stats.failures++;
    this.active = false;
    this.game = null;
    if (this.client) this.client.terminate();
  },

  stat(label, ms) {
    if (typeof Perf === 'undefined' || !isFinite(ms)) return;
    const s = Perf.stats[label] || (Perf.stats[label] = { last: 0, max: 0, list: [] });
    s.last = ms; s.list.push(ms); if (s.list.length > 30) s.list.shift();
  },

  async install() {
    if (this._installed || !this.wanted() || !this.available()) return;
    this._installed = true;
    const client = await this.start();
    if (!client) return;
    this.client = client;
    this.wrapCommands();
    // Not in the middle of a month the page is spreading over frames (App.stepSpread): wait for it to end.
    while (typeof App !== 'undefined' && App._spreading) await new Promise(r => setTimeout(r, 20));
    this.active = true;
  },
};

if (typeof window !== 'undefined') window.addEventListener('DOMContentLoaded', () => setTimeout(() => SimHost.install(), 0));
