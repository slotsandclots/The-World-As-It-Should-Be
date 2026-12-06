'use strict';
// Unified action system: one definition, one availability/cost/cooldown check,
// one execution path and one AI weight interface across every table of player
// and AI actions. Cooldowns are stored on the country (c.acted) so they save
// automatically and work identically for player and AI nations.
//
// Action definition fields:
//   id:         unique identifier within its table (defaults to object key for map tables)
//   scope:      namespace for cooldown keys and ACTION_REGISTRY (e.g. 'dom', 'diplo', 'empire')
//   name:       label string (or (game, c, target) => string)
//   desc:       description / tooltip (or (game, c, target) => string)
//   pc:         optional political capital cost (number or (c, target) => number; retired step by step)
//   money:      optional treasury cost as a share of nominal GDP (number or (c, target) => number)
//   wait:       optional cooldown in months (number or (game, c, target) => number)
//   targetKey:  optional (target, game, c) => string|number for per-target cooldowns
//   legacyLast: optional (target, id) => month|null for reading older saves (ch.acted, b.acted)
//   check:      optional (game, c, target) => null | 'hidden' | 'why not'
//   run:        (game, c, target) => string | { ok, msg }
//   ai:         optional (game, c, target) => number (weight; 0 when unavailable)
//   log:        optional boolean — log `${c.name}: ${a.name}. ${msg}` to news on success

const ACTION_REGISTRY = {};

function registerActionTable(scope, table) {
  ACTION_REGISTRY[scope] = table;
  if (Array.isArray(table)) {
    for (const a of table) if (a && !a.scope) a.scope = scope;
  } else if (table && typeof table === 'object') {
    for (const k in table) {
      const a = table[k];
      if (!a) continue;
      if (!a.id) a.id = k;
      if (!a.scope) a.scope = scope;
    }
  }
  return table;
}

function actionEntries(table) {
  if (Array.isArray(table)) return table;
  const out = [];
  for (const k in table) {
    const a = table[k];
    if (!a) continue;
    if (!a.id) a.id = k;
    out.push(a);
  }
  return out;
}

function actionEntry(table, id) {
  if (!table) return null;
  if (Array.isArray(table)) return table.find(x => x && x.id === id) || null;
  const a = table[id];
  if (a && !a.id) a.id = id;
  return a || null;
}

function actionText(v, game, c, target) {
  return typeof v === 'function' ? v(game, c, target) : (v || '');
}

function actionPcCost(c, a, target) {
  if (!a || !a.pc) return 0;
  return typeof a.pc === 'function' ? (a.pc(c, target) || 0) : a.pc;
}

function actionMoneyShare(c, a, target) {
  if (!a || !a.money) return 0;
  return typeof a.money === 'function' ? (a.money(c, target) || 0) : a.money;
}

function actionMoneyCost(c, a, target) {
  const share = actionMoneyShare(c, a, target);
  return share ? share * (c.gdpNom || c.gdp) : 0;
}

function costOk(c, a, target) {
  const pc = actionPcCost(c, a, target);
  if (pc && c.pc < pc) return `Needs ${pc} political capital.`;
  const money = actionMoneyCost(c, a, target);
  if (money && c.treasury - money < -(c.gdpNom || c.gdp)) return 'The treasury cannot borrow any more.';
  return null;
}

function payCost(c, a, target) {
  const pc = actionPcCost(c, a, target);
  if (pc) c.pc -= pc;
  const money = actionMoneyCost(c, a, target);
  if (money) c.treasury -= money;
}

function actionTargetKey(a, target, game, c, opts) {
  if (opts && opts.targetKey != null) return opts.targetKey;
  if (a && a.targetKey) return a.targetKey(target, game, c);
  return null;
}

function actionCooldownKey(a, scope, tkey) {
  const sc = scope || (a && a.scope) || '';
  const id = a && a.id;
  // Domestic actions keep bare ids on c.acted (e.g. c.acted.crackdown) for save compatibility.
  if ((!sc || sc === 'dom') && tkey == null) return id;
  const prefix = sc ? `${sc}:${id}` : id;
  return tkey != null ? `${prefix}:${tkey}` : prefix;
}

// Mandate scales cooldown length (governing without political capital):
// a strong mandate (+1) cuts waits by 25%, a weak one (-1) stretches them by 25%.
function mandateWait(game, c, base) {
  if (!base) return 0;
  const m = typeof mandateOf === 'function' ? mandateOf(game, c) : 0;
  return Math.max(1, Math.round(base * (1 - 0.25 * m)));
}

function actionWaitMonths(game, c, a, target) {
  if (!a || !a.wait) return 0;
  return typeof a.wait === 'function' ? (a.wait(game, c, target) || 0) : a.wait;
}

function actionWait(game, c, a, target, opts) {
  if (!a || !game) return 0;
  const tkey = actionTargetKey(a, target, game, c, opts);
  const key = actionCooldownKey(a, opts && opts.scope, tkey);
  let entry = c && c.acted ? c.acted[key] : undefined;
  if (entry == null && a.legacyLast && target) entry = a.legacyLast(target, a.id);
  if (entry == null) return 0;
  if (typeof entry === 'object' && entry.until != null) return Math.max(0, entry.until - game.month);
  const w = actionWaitMonths(game, c, a, target);
  return w > 0 ? Math.max(0, entry + w - game.month) : 0;
}

function recordActionWait(game, c, a, target, opts) {
  const w = actionWaitMonths(game, c, a, target);
  if (!(w > 0)) return;
  const tkey = actionTargetKey(a, target, game, c, opts);
  const key = actionCooldownKey(a, opts && opts.scope, tkey);
  c.acted = c.acted || {};
  c.acted[key] = typeof a.wait === 'function' ? { at: game.month, until: game.month + w } : game.month;
}

function actionWaitText(w) {
  const m = Math.ceil(w);
  return `Available in ${m} month${m === 1 ? '' : 's'}.`;
}

function checkAction(game, c, a, target, opts) {
  if (!a) return 'Unknown action.';
  if (a.check) {
    const r = a.check(game, c, target);
    if (r) return r;
  }
  const w = actionWait(game, c, a, target, opts);
  if (w > 0) return actionWaitText(w);
  const cost = costOk(c, a, target);
  if (cost) return cost;
  return null;
}

function listActions(game, c, table, target, opts) {
  const tbl = typeof table === 'string' ? ACTION_REGISTRY[table] : table;
  const out = [];
  for (const a of actionEntries(tbl)) {
    if (opts && opts.filter && !opts.filter(a)) continue;
    const reason = checkAction(game, c, a, target, opts);
    if (reason === 'hidden') continue;
    const wait = actionWait(game, c, a, target, opts);
    out.push({ a, id: a.id, reason, wait });
  }
  return out;
}

function performAction(game, c, table, id, target, opts) {
  const tbl = typeof table === 'string' ? ACTION_REGISTRY[table] : table;
  const a = actionEntry(tbl, id);
  if (!a) return { ok: false, msg: 'Unknown action.' };
  const reason = checkAction(game, c, a, target, opts);
  if (reason) return { ok: false, msg: reason === 'hidden' ? 'Not available.' : reason };
  payCost(c, a, target);
  recordActionWait(game, c, a, target, opts);
  const res = a.run(game, c, target);
  if (typeof reconcileDebtHolders === 'function') {
    reconcileDebtHolders(game, c);
    if (target && target.alive && target.debt) reconcileDebtHolders(game, target);
  }
  const ok = typeof res === 'object' && res !== null && 'ok' in res ? !!res.ok : true;
  const msg = typeof res === 'object' && res !== null && 'msg' in res ? res.msg : String(res || '');
  if (a.log && ok && typeof logNews === 'function') logNews(game, `${c.name}: ${actionText(a.name, game, c, target)}. ${msg}`, 'action', [c.id]);
  return { ok, msg };
}

function aiActionWeight(game, c, a, target, opts) {
  if (!a || checkAction(game, c, a, target, opts)) return 0;
  return typeof a.ai === 'function' ? Math.max(0, a.ai(game, c, target) || 0) : 0;
}
