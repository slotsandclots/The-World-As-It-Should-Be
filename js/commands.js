'use strict';
// One door for the player's commands (ROADMAP 16c, "The simulation in a background thread").
// Every change the interface makes to the game is meant to go through simCommand(game, name, args):
// a name from SIM_COMMANDS and plain arguments (numbers, strings, booleans, null), never objects,
// so that the same command can be posted to the background worker (js/simworker.js) and applied
// there between steps, in the order sent.
//
// This file only holds the registry: the interface files do not route through it yet (that is
// step 1 of the plan, done in one sitting when few interface pull requests are open). Today the
// worker accepts these commands, and the tests check that each one gives the same game through
// the door as called directly.

const SIM_COMMANDS = {
  setPlayer: (g, id) => setPlayer(g, id),
  setPolicy: (g, key, value) => setPolicy(g, key, value),
  performDomestic: (g, id) => performDomestic(g, id),
  performDiplo: (g, id, targetId) => performDiplo(g, id, targetId),
  performEmpire: (g, id, targetId) => performEmpire(g, id, targetId),
  performRegimeAction: (g, id) => performRegimeAction(g, id),
  // Remaking the state starts a bid (regimebid.js); the player can call it off while it is prepared.
  attemptRegimeChange: (g, to) => attemptRegimeChange(g, to),
  callOffRegimeBid: g => callOffRegimeBid(g, g.countries[g.player]),
  // The player's nation proposes: the interface passes the category and option, not the nation.
  proposeLaw: (g, cat, opt) => proposeLaw(g, g.countries[g.player], cat, opt),
  orderBuilding: (g, t, provId) => orderBuilding(g, t, provId),
  setResearch: (g, id) => setResearch(g, id),
  queueResearch: (g, id) => queueResearch(g, id),
};

function isPlainArg(v) {
  return v === null || v === undefined || typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean';
}

// Apply one command to the game and return its result as plain data (a toast, an error).
function simCommand(game, name, args) {
  const f = Object.prototype.hasOwnProperty.call(SIM_COMMANDS, name) ? SIM_COMMANDS[name] : null;
  if (!f) throw new Error('Unknown command: ' + name);
  args = args || [];
  for (const a of args) if (!isPlainArg(a)) throw new Error('Command ' + name + ' takes plain arguments (numbers, strings, ids), not objects');
  return plainResult(f(game, ...args));
}

// A command's result as plain data that can cross to the page: objects that reach into the game are cut.
function plainResult(r) {
  if (r == null || typeof r !== 'object') return r;
  try { return JSON.parse(JSON.stringify(r, (k, v) => (typeof v === 'function' ? undefined : v))); } catch (e) { return { ok: !!r.ok, msg: r.msg ? String(r.msg) : undefined }; }
}
