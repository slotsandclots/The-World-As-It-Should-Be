'use strict';
// The simulation in a background thread (ROADMAP 16c). Loaded as a Web Worker by js/simhost.js,
// it loads the same simulation files as the page (js/simfiles.js), holds the real game, steps it
// when the page asks, applies the player's commands between steps (js/commands.js) and answers
// with a snapshot of the game for the page to draw from (js/snapshot.js).
//
// SimServer is the worker's logic with no messaging of its own, so the headless tests drive it
// in Node with the same messages (tools/test.js) and the page could run it on its own thread too.
//
// Messages (each carries an id, echoed in the answer with ok, or ok: false and an error):
//   new   { seed, opts, player }  a new game; answers the static world and a snapshot
//   load  { text }                a saved game (serializeGame's text); the same answer
//   adopt { world, snap }         the page's game as it stands (worldStatic and snapshotGame), exactly;
//                                 answers nothing but ok. This is how the page hands over a game it made.
//   snapshot {}                   answers a snapshot
//   step  { mode, week }          'until' the steps up to the week given (App.weekStep), 'month' a whole month as a step by hand runs it (App.step: on to the
//                                 next month, then the rest of its weeks), 'tick' on to the next month
//                                 only, 'week' one step, 'rest' the rest of the month's weeks
//   cmd   { name, args }          one of the player's commands with plain arguments; answers its result and a snapshot
//   run   { name, enc }           a command as the page sent it (js/commands.js, encodeCommandArgs); answers
//                                 its result as plain data only: the page ran it on its copy already
//   save  {}                      answers the save text
//   hash  {}                      answers the game's state hash (tests)

function SimServer() {
  this.game = null;
  this.handles = makeCommandHandles();
}

SimServer.prototype.now = function () {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
};

SimServer.prototype.reply = function (msg, extra, t0, withWorld) {
  const g = this.game, t1 = this.now();
  const out = Object.assign({ id: msg.id, ok: true }, extra || {});
  if (g) {
    if (withWorld) out.world = worldStatic(g);
    out.snap = snapshotGame(g);
    // The snapshot carries "the map changed" to the page, which redraws and clears it; so does the worker's game.
    g.mapDirty = false;
  }
  const t2 = this.now();
  out.ms = { work: t1 - t0, snapshot: t2 - t1 };
  if (typeof performance !== 'undefined' && performance.timeOrigin) out.sentAt = performance.timeOrigin + this.now();
  return out;
};

SimServer.prototype.handle = function (msg) {
  const t0 = this.now();
  try {
    switch (msg.type) {
      case 'adopt': {
        this.game = gameFromStatic(msg.world, msg.snap);
        // The objects the page's earlier commands returned, under the same numbers.
        this.handles = makeCommandHandles();
        const ex = msg.snap.extra;
        if (ex && ex.handles) { for (const [n, r] of ex.handles) { this.handles.byId.set(n, r); if (r && typeof r === 'object') this.handles.byObj.set(r, n); } this.handles.next = ex.next; }
        return { id: msg.id, ok: true, ms: { work: this.now() - t0 } };
      }
      case 'snapshot': this.need(); return this.reply(msg, null, t0, false);
      case 'run': {
        const r = runEncodedCommand(this.need(), msg.name, msg.enc, this.handles);
        return { id: msg.id, ok: true, result: plainResult(r), ms: { work: this.now() - t0 } };
      }
      case 'new': {
        this.handles = makeCommandHandles();
        this.game = createGame(msg.seed, msg.opts || {});
        if (msg.player != null && msg.player >= 0) setPlayer(this.game, msg.player);
        return this.reply(msg, null, t0, true);
      }
      case 'load': {
        this.handles = makeCommandHandles();
        this.game = deserializeGame(msg.text);
        return this.reply(msg, null, t0, true);
      }
      case 'step': {
        const g = this.need();
        const rest = () => { while (!g.over && (g.week || 0) < 3) stepGame(g); };
        if (msg.mode === 'week') stepGame(g);
        else if (msg.mode === 'until') { while (!g.over && (g.week || 0) < msg.week) { stepGame(g); if (!g.week) break; } }
        else if (msg.mode === 'rest') rest();
        else if (msg.mode === 'tick') tick(g);
        else if (msg.mode === 'month') { tick(g); if (baseStepMonths(SYSTEMS) < 1) rest(); }
        else throw new Error('Unknown step: ' + msg.mode);
        return this.reply(msg, null, t0, false);
      }
      case 'cmd': {
        const result = simCommand(this.need(), msg.name, msg.args, this.handles);
        return this.reply(msg, { result }, t0, false);
      }
      case 'save': return { id: msg.id, ok: true, text: serializeGame(this.need()) };
      case 'hash': return { id: msg.id, ok: true, hash: gameStateHash(this.need(), { page: !!msg.page }) };
      default: throw new Error('Unknown message: ' + msg.type);
    }
  } catch (e) {
    return { id: msg.id, ok: false, error: String(e && e.message || e), stack: e && e.stack ? String(e.stack) : '' };
  }
};

SimServer.prototype.need = function () {
  if (!this.game) throw new Error('No game in the worker yet');
  return this.game;
};

// Started as a worker: load the simulation and answer the page's messages.
if (typeof importScripts === 'function' && typeof document === 'undefined' && typeof self !== 'undefined') {
  importScripts('simfiles.js');
  importScripts.apply(null, SIM_FILES.map(f => f + '.js'));
  const server = new SimServer();
  self.onmessage = e => { self.postMessage(server.handle(e.data)); };
  self.postMessage({ id: 0, ok: true, ready: true });
}
