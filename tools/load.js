// Loads the game's simulation scripts (no DOM) into a fresh VM context.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// The simulation's files, in the order index.html loads them (one list, js/simfiles.js; a test checks index.html).
const SIM_FILES = require('../js/simfiles.js');

function loadGame() {
  const ctx = vm.createContext({ console, Math, JSON });
  for (const f of SIM_FILES) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
  }
  return { ctx, run: code => vm.runInContext(code, ctx) };
}

module.exports = { loadGame, SIM_FILES };
