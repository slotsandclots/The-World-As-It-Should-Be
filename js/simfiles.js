'use strict';
// The simulation's files, in the order index.html loads them: one list for the headless tools
// (tools/load.js), the background worker (js/simworker.js) and the test that checks index.html.
// A new simulation file goes here and in index.html, in the same place.
var SIM_FILES = ['time', 'rng', 'format', 'names', 'governments', 'earth-data', 'countries-data', 'country-mask', 'mapgen', 'economy', 'actions', 'sim', 'chronicle', 'balance', 'empire', 'blocs', 'federal', 'infra', 'railnet', 'control', 'coalitions', 'laws', 'budgetbill', 'regimes', 'arena', 'warfare', 'money', 'credit', 'fiscal', 'payments', 'peoples', 'refugees', 'famine', 'removal', 'colonize', 'regimebid', 'society', 'tradeflows', 'freight', 'ideas', 'characters', 'agency', 'houses', 'firms', 'tycoonpower', 'tech', 'movements', 'crackdown', 'figures', 'events', 'events-more', 'approaches', 'journal', 'stirrings', 'revanchism', 'worldwar', 'civilwar', 'campaign', 'alerts', 'outliner', 'changes', 'voices', 'newspaper', 'exposure', 'winners', 'dilemmas', 'pies', 'pain', 'tradeview', 'capitalview', 'commands', 'snapshot'];
if (typeof module !== 'undefined' && module.exports) module.exports = SIM_FILES;
