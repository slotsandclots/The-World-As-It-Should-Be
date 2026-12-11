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
//   step  { mode }                'month' a whole month as a step by hand runs it (App.step: on to the
//                                 next month, then the rest of its weeks), 'tick' on to the next month
//                                 only, 'week' one step, 'rest' the rest of the month's weeks
//   cmd   { name, args }          one of the player's commands; answers its result and a snapshot
//   save  {}                      answers the save text
//   hash  {}                      answers the game's state hash (tests)

function SimServer() {
  this.game = null;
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
      case 'new': {
        this.game = createGame(msg.seed, msg.opts || {});
        if (msg.player != null && msg.player >= 0) setPlayer(this.game, msg.player);
        return this.reply(msg, null, t0, true);
      }
      case 'load': {
        this.game = deserializeGame(msg.text);
        return this.reply(msg, null, t0, true);
      }
      case 'step': {
        const g = this.need();
        const rest = () => { while (!g.over && (g.week || 0) < 3) stepGame(g); };
        if (msg.mode === 'week') stepGame(g);
        else if (msg.mode === 'rest') rest();
        else if (msg.mode === 'tick') tick(g);
        else if (msg.mode === 'month') { tick(g); if (baseStepMonths(SYSTEMS) < 1) rest(); }
        else throw new Error('Unknown step: ' + msg.mode);
        return this.reply(msg, null, t0, false);
      }
      case 'cmd': {
        const result = simCommand(this.need(), msg.name, msg.args);
        return this.reply(msg, { result }, t0, false);
      }
      case 'save': return { id: msg.id, ok: true, text: serializeGame(this.need()) };
      case 'hash': return { id: msg.id, ok: true, hash: gameStateHash(this.need()) };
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
