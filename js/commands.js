'use strict';
// One door for the player's commands (ROADMAP 16c, "The simulation in a background thread").
//
// SIM_COMMANDS names every simulation function the interface calls to change the game (found by
// watching every call the browser test makes, and by name; a test checks that each exists and takes
// the game first). With the simulation in a background worker, the page runs each of them on its
// own copy of the game, so the interface gets its answer at once, and sends the same command to the
// worker (js/simhost.js), which runs it on the real game between steps, in the order sent. Both run
// the same code on the same state, so the copy and the game stay the same; each step's snapshot
// corrects the copy anyway.
//
// A command's arguments cross as plain data: numbers and strings as they are; a nation, a province
// or anything else in the game as the path that reaches it (["c", 3], ["g", "wars", 0, ...]); an
// object an earlier command returned (what takePending hands out) as a handle both sides number
// the same way; any other object field by field.

const SIM_COMMANDS = [
  // Policy, research and building.
  'setPolicy', 'resetPolicy', 'setMonetize', 'setAutoInvest', 'setAutoResearch', 'setStudyAbroad', 'setResearch', 'queueResearch', 'unqueueResearch',
  'orderBuilding', 'orderLine', 'orderShips', 'pointLines', 'cancelProject', 'cancelQueued', 'moveQueued', 'setQueuedProvince', 'nationalizeSector', 'privatizeSector',
  'toggleSectorSubsidy', 'toggleStockpile', 'toggleExportBan', 'releaseStockpile', 'setDesignation', 'setFamineRelief',
  'setRefugeeAid', 'setRefugeeStance', 'sendExpedition', 'withdrawGarrison', 'reinforceGarrison', 'colonyPolicy', 'setMobilized', 'setPosture', 'setBlocTariff', 'budgetAction',
  // Actions of every kind.
  'performDomestic', 'performDiplo', 'performTradeAction', 'performEmpire', 'performRegimeAction', 'attemptRegimeChange', 'callOffRegimeBid', 'characterAction',
  'coalitionAction', 'federalAction', 'figureAction', 'firmAction', 'proposeMatch', 'igAction', 'lawAction', 'movementAction', 'pressAction', 'separatismAction',
  'appointMinister', 'dismissMinister', 'proposeLaw', 'holdReferendum', 'forcedRemoval', 'haltRemoval', 'haltCrackdown', 'haltPurge', 'releasePrisoner', 'negotiatePeace', 'treatyAction', 'releaseNation',
  // Money and crises.
  'answerCurrencyRun', 'answerDebtCrisis', 'answerPaymentsCrisis', 'payInterestPrice', 'rescueBanks', 'playerRescueFirm', 'playerDefault',
  // Blocs.
  'playerApply', 'playerExpel', 'playerFederate', 'playerFoundBloc', 'playerInvite', 'playerLeave', 'playerLeaveGold',
  // The player's prompts and their answers.
  'takePending', 'resolveEvent', 'resolvePeaceOffer', 'resolveAllyCall', 'resolveBlocInvite', 'resolveCivilWarChoice',
  'resolveCoalitionChoice', 'resolveCrisisChoice', 'resolveDiploOffer', 'resolveElectionLoss', 'resolveSecession', 'resolveUprising',
  // The nation played, and the campaign's bookkeeping.
  'setPlayer', 'leaveNation', 'continueRegime', 'campaignBriefed', 'campaignMarkDeposed', 'campaignMarkEnding', 'campaignSeeTab',
  'campaignTrack', 'campaignUpdate',
];

// Numbering of the objects commands return, the same on both sides: every command takes the next number,
// whatever it returns, and an object result is kept under it. The last HANDLE_KEEP are kept.
const HANDLE_KEEP = 64;
function makeCommandHandles() { return { next: 1, byId: new Map(), byObj: new WeakMap() }; }
function registerHandle(handles, r) {
  if (!handles) return;
  const n = handles.next++;
  handles.byId.delete(n - HANDLE_KEEP);
  if (r === null || typeof r !== 'object') return;
  handles.byId.set(n, r);
  handles.byObj.set(r, n);
}

// Objects of the game that a dialog may still hold from before the last step (the page's copy replaces
// them each step): found again by what they are, not by identity.
function sameNation(game, v) {
  const c = typeof v.id === 'number' && game.countries ? game.countries[v.id] : null;
  return c && c !== v && v.econ && c.name === v.name ? c : null;
}

// The path from the game (or from a handle) to an object, breadth first; null if it is not there.
function findGamePath(game, target, handles) {
  if (target === game) return ['g'];
  if (game.countries) { const i = game.countries.indexOf(target); if (i >= 0) return ['c', i]; }
  if (game.world && target.id != null && game.world.provinces[target.id] === target) return ['p', target.id];
  let level = [[['g'], game]];
  if (handles) for (const [n, r] of handles.byId) level.push([['h', n], r]);
  const seen = new Set();
  while (level.length) {
    const next = [];
    for (const [path, v] of level) {
      if (v === target) return path;
      if (v === null || typeof v !== 'object' || seen.has(v) || ArrayBuffer.isView(v)) continue;
      seen.add(v);
      const keys = Array.isArray(v) ? [...v.keys()] : Object.keys(v);
      for (const k of keys) {
        const x = v[k];
        if (x === target) return path.concat(k);
        if (x !== null && typeof x === 'object' && !seen.has(x)) next.push([path.concat(k), x]);
      }
    }
    level = next;
  }
  return null;
}

// Is a flat object one of the player's nation's own (its policy, laws, budget)? Those must go by path.
function findShallow(game, v) {
  const c = game.countries && game.countries[game.player];
  if (!c) return false;
  for (const k of Object.keys(c)) if (c[k] === v) return true;
  return false;
}

function encodeCommandArg(game, v, handles) {
  if (v === null || v === undefined || typeof v !== 'object') return ['v', typeof v === 'function' ? null : v];
  if (handles && handles.byObj.has(v) && handles.byId.get(handles.byObj.get(v)) === v) return ['h', handles.byObj.get(v)];
  if (!Array.isArray(v) && sameNation(game, v)) return ['c', v.id];
  // A small object of plain values (the interface's own, such as { tab, selected }) needs no search.
  if (!Array.isArray(v) && Object.keys(v).length <= 8 && Object.keys(v).every(k => v[k] === null || typeof v[k] !== 'object') && !findShallow(game, v)) {
    const o = {};
    for (const k of Object.keys(v)) if (typeof v[k] !== 'function') o[k] = ['v', v[k]];
    return ['o', o];
  }
  const path = findGamePath(game, v, handles);
  if (path) return path;
  if (Array.isArray(v)) return ['a', v.map(x => encodeCommandArg(game, x, handles))];
  const o = {};
  for (const k of Object.keys(v)) if (typeof v[k] !== 'function') o[k] = encodeCommandArg(game, v[k], handles);
  return ['o', o];
}

function decodeCommandArg(game, e, handles) {
  if (!Array.isArray(e)) throw new Error('Bad command argument');
  switch (e[0]) {
    case 'v': return e[1];
    case 'c': return game.countries[e[1]];
    case 'p': return game.world.provinces[e[1]];
    case 'a': return e[1].map(x => decodeCommandArg(game, x, handles));
    case 'o': { const o = {}; for (const k of Object.keys(e[1])) o[k] = decodeCommandArg(game, e[1][k], handles); return o; }
    case 'g': case 'h': {
      let v = e[0] === 'g' ? game : handles && handles.byId.get(e[1]);
      if (v === undefined) throw new Error('A command refers to an object that is gone');
      for (let i = e[0] === 'g' ? 1 : 2; i < e.length; i++) {
        if (v == null) throw new Error('A command refers to a path that is gone');
        v = v[e[i]];
      }
      return v;
    }
    default: throw new Error('Bad command argument: ' + e[0]);
  }
}

function encodeCommandArgs(game, args, handles) { return Array.prototype.map.call(args, a => encodeCommandArg(game, a, handles)); }

function commandFunction(name) {
  if (SIM_COMMANDS.indexOf(name) < 0) throw new Error('Unknown command: ' + name);
  const f = globalThis[name];
  if (typeof f !== 'function') throw new Error('Command not loaded: ' + name);
  return f;
}

// Run a command whose arguments (after the game) were encoded by encodeCommandArgs, and number its result.
function runEncodedCommand(game, name, enc, handles) {
  const f = commandFunction(name);
  const args = enc.map(e => decodeCommandArg(game, e, handles));
  const r = f(game, ...args);
  registerHandle(handles, r);
  return r;
}

// Apply one command with plain arguments (numbers, strings, ids) and return its result as plain data.
function simCommand(game, name, args, handles) {
  for (const a of args || []) if (a !== null && typeof a === 'object') throw new Error('Command ' + name + ' takes plain arguments here (numbers, strings, ids), not objects');
  return plainResult(runEncodedCommand(game, name, encodeCommandArgs(game, args || [], handles), handles));
}

// A command's result as plain data that can cross to the page, kept small: three levels deep and fifty
// entries a list at most, since a result can reach into the whole game (an item that names a nation).
function plainResult(r, depth) {
  if (r === null || r === undefined) return r;
  if (typeof r === 'function') return undefined;
  if (typeof r !== 'object') return typeof r === 'number' && !isFinite(r) ? String(r) : r;
  depth = depth == null ? 3 : depth;
  if (depth <= 0) return '…';
  if (Array.isArray(r)) return r.slice(0, 50).map(x => plainResult(x, depth - 1));
  if (ArrayBuffer.isView(r)) return '…';
  const o = {};
  for (const k of Object.keys(r).slice(0, 50)) { const v = plainResult(r[k], depth - 1); if (v !== undefined) o[k] = v; }
  return o;
}
