// Loads the game's simulation scripts (no DOM) into a fresh VM context.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// The simulation's files, in the order index.html loads them (a test checks that they match).
const SIM_FILES = ['time', 'rng', 'format', 'names', 'governments', 'earth-data', 'countries-data', 'country-mask', 'mapgen', 'economy', 'actions', 'sim', 'chronicle', 'balance', 'empire', 'blocs', 'federal', 'infra', 'coalitions', 'laws', 'budgetbill', 'regimes', 'arena', 'warfare', 'money', 'credit', 'fiscal', 'payments', 'peoples', 'refugees', 'famine', 'removal', 'society', 'tradeflows', 'ideas', 'characters', 'agency', 'houses', 'firms', 'tech', 'movements', 'figures', 'events', 'events-more', 'approaches', 'journal', 'stirrings', 'revanchism', 'worldwar', 'civilwar', 'campaign', 'alerts', 'outliner', 'changes', 'newspaper', 'exposure', 'winners', 'dilemmas', 'pies', 'pain', 'tradeview', 'capitalview'];

function loadGame() {
  const ctx = vm.createContext({ console, Math, JSON });
  for (const f of SIM_FILES) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
  }
  return { ctx, run: code => vm.runInContext(code, ctx) };
}

module.exports = { loadGame, SIM_FILES };
