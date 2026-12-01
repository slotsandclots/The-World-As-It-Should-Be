// Loads the game's simulation scripts (no DOM) into a fresh VM context.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SIM_FILES = ['time', 'rng', 'names', 'governments', 'earth-data', 'countries-data', 'country-mask', 'mapgen', 'economy', 'sim', 'balance', 'empire', 'blocs', 'federal', 'coalitions', 'laws', 'arena', 'warfare', 'money', 'credit', 'fiscal', 'payments', 'peoples', 'society', 'ideas', 'characters', 'agency', 'tech', 'movements', 'figures', 'events', 'revanchism', 'worldwar', 'campaign', 'alerts', 'newspaper', 'exposure', 'winners', 'dilemmas', 'pies'];

// Bilateral trade flows and read-only UI/outliner helpers (DOM-free).
SIM_FILES.push('tradeflows', 'tradeview', 'outliner');

function loadGame() {
  const ctx = vm.createContext({ console, Math, JSON });
  for (const f of SIM_FILES) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
  }
  return { ctx, run: code => vm.runInContext(code, ctx) };
}

module.exports = { loadGame, SIM_FILES };
