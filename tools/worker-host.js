// The page's side of the worker (js/simhost.js) against a real SimServer, in Node: two separate copies of
// the simulation, one for the page and one for the worker, joined by structured clones and an
// asynchronous queue like postMessage. Used by tools/worker-test.js for the cases a browser run
// rarely hits: a command while a step is in flight, the worker dying mid-step, a dialog holding a
// nation from before the last step.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadGame } = require('./load');

const JS = path.join(__dirname, '..', 'js');

function makeHost() {
  const W = loadGame();
  vm.runInContext(fs.readFileSync(path.join(JS, 'simworker.js'), 'utf8'), W.ctx, { filename: 'simworker.js' });
  const server = W.run('new SimServer()');
  const P = loadGame();
  const ctx = P.ctx;
  Object.assign(ctx, { window: ctx, performance, addEventListener() {}, location: { search: '', protocol: 'http:' }, App: { game: null }, setTimeout, structuredClone });
  vm.runInContext(fs.readFileSync(path.join(JS, 'simhost.js'), 'utf8'), ctx, { filename: 'simhost.js' });
  let nextId = 1, chain = Promise.resolve(), dead = false;
  const client = {
    lastArrival: 0,
    send(type, fields) {
      if (dead) return Promise.reject(new Error('The worker was stopped'));
      const msg = structuredClone(Object.assign({ id: nextId++, type }, fields || {}));
      const p = chain.then(() => new Promise(r => setTimeout(r, 0))).then(() => {
        if (dead) throw new Error('The worker was stopped');
        const d = structuredClone(server.handle(msg));
        if (!d.ok) throw new Error(d.error);
        return d;
      });
      chain = p.catch(() => {});
      return p;
    },
    terminate() { dead = true; },
  };
  ctx.__client = client;
  P.run('SimHost.client = __client; SimHost.wrapCommands(); SimHost.active = true;');
  const settle = () => chain.then(() => new Promise(r => setTimeout(r, 0)));
  // The page's copy against the worker's game, leaving out what only the page keeps.
  const same = async () => {
    await settle();
    const page = P.run('gameStateHash(App.game, { page: true })');
    const worker = P.run('SimHost.game === App.game') ? server.handle({ id: 0, type: 'hash', page: true }).hash : null;
    return { page, worker, same: page === worker };
  };
  return { P, server, client, settle, same };
}

async function hostChecks() {
  const errors = [], lines = [];
  // 1. A command while a step is in flight: it belongs before the step, so the page redoes that step itself.
  {
    const { P, same } = makeHost();
    P.run(`var g = createGame('host1', { size: 'small', countries: 8 }); setPlayer(g, 0); App.game = g;`);
    const step = P.run(`SimHost.runStep(g, 'month')`);
    const good = P.run(`GOOD_KEYS[0]`);
    P.run(`toggleExportBan(g, g.countries[0], ${JSON.stringify(good)})`);
    await step;
    const r = JSON.parse(P.run(`JSON.stringify({ redone: SimHost.stats.redone, ban: !!(g.countries[0].econ.exportBan || {})[${JSON.stringify(good)}] || JSON.stringify(g.countries[0]).includes('"${good}":true'), month: g.month })`));
    await P.run(`SimHost.runStep(g, 'month')`);
    const s = await same();
    if (r.redone !== 1 || !r.ban) errors.push('A command during a step should be kept and the step redone on the page: ' + JSON.stringify(r));
    if (!s.same) errors.push('After a step redone on the page the worker should hold the same game: ' + JSON.stringify(s));
    lines.push(`command during a step: step redone on the page, then the worker and the page agree (${s.page})`);
  }
  // 2. The worker dies mid-step: the page runs the step itself, and a command given meanwhile counts once.
  {
    const { P, client } = makeHost();
    P.run(`var g = createGame('host2', { size: 'small', countries: 8 }); setPlayer(g, 0); App.game = g;`);
    const step = P.run(`SimHost.runStep(g, 'month')`);
    const good = P.run(`GOOD_KEYS[1]`);
    P.run(`toggleExportBan(g, g.countries[0], ${JSON.stringify(good)})`);
    client.terminate();
    await step;
    const r = JSON.parse(P.run(`JSON.stringify({ active: SimHost.active, month: g.month, has: JSON.stringify(g.countries[0]).includes('"${good}":true') })`));
    if (r.active || r.month !== 1 || !r.has) errors.push('When the worker dies the page should take the step and keep the command once: ' + JSON.stringify(r));
    lines.push('worker dies mid-step: the page ran the step, the command counted once');
  }
  // 3. A dialog holding a nation from before the last step acts on the nation as it is now, in both places.
  {
    const { P, same } = makeHost();
    P.run(`var g = createGame('host3', { size: 'small', countries: 8 }); setPlayer(g, 0); App.game = g; var old = g.countries[0];`);
    await P.run(`SimHost.runStep(g, 'month')`);
    const good = P.run(`GOOD_KEYS[0]`);
    const r = JSON.parse(P.run(`(() => { const t = Date.now(); const res = toggleStockpile(g, old, ${JSON.stringify(good)}); return JSON.stringify({ ms: Date.now() - t, stale: old !== g.countries[0], ok: res && res.ok }); })()`));
    const s = await same();
    if (!r.stale || !r.ok || !s.same || r.ms > 200) errors.push('A nation held from before the step should be found again: ' + JSON.stringify(r) + ' ' + JSON.stringify(s));
    lines.push(`nation held from before the step: found again in ${r.ms} ms, the worker and the page agree`);
  }
  // 4. Prompts: taken and answered through the door, with results that are not objects in between.
  {
    const { P, same } = makeHost();
    P.run(`var g = createGame('host4', { size: 'small', countries: 8 }); setPlayer(g, 0); App.game = g; var answered = 0;`);
    for (let m = 0; m < 24; m++) {
      await P.run(`SimHost.runStep(g, 'month')`);
      P.run(`setPolicy(g, 'tax', ${0.2 + (m % 5) / 100}); campaignUpdate(g, { tab: 'overview', selected: null });
        for (let k = 0; k < 10; k++) { const it = takePending(g).next; if (!it) break; if (it.type === 'event') { resolveEvent(g, it, 0); answered++; } else if (it.type === 'peace') resolvePeaceOffer(g, it, false); }`);
    }
    const s = await same();
    const st = JSON.parse(P.run('JSON.stringify(Object.assign({ answered }, SimHost.stats))'));
    if (!s.same || st.mismatches || st.failures) errors.push('Prompts through the door: the page and the worker drifted: ' + JSON.stringify(st) + ' ' + JSON.stringify(s));
    if (!st.answered) errors.push('The prompts check answered no event');
    lines.push(`24 months of prompts and commands: ${st.answered} events answered, ${st.commands} commands, the worker and the page agree`);
  }
  return { errors, lines };
}

module.exports = { makeHost, hostChecks };
