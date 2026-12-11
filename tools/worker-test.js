// The simulation's background worker in a real browser (ROADMAP 16c): node tools/worker-test.js [--bench]
// 0. In Node (tools/worker-host.js): a command while a step is in flight, the worker dying mid-step, a
//    dialog holding a nation from before the step, and two years of prompts through the door.
// 1. From file:// (the README's double-click) a worker cannot start: the game must run on the page as
//    always, with ?worker asked for, and no error.
// 2. From a small local server, the worker starts, runs a game month by month, takes a command, saves
//    and loads, and the page's copy of the game gives the same state hash as the worker and as Node.
// 3. Over http the game runs in the worker: the fastest speed with commands landing mid-step, and the
//    page's copy equal to the worker's game at the end.
// --bench: on a large Earth of 40 nations, the month on the page (today) against the worker: the
//    worker's month, its snapshot, the snapshot's arrival and application on the page, and the
//    longest frame the page draws in each case (the page's own run with ?noworker).
const path = require('path');
const { chromium } = require('playwright');
const { loadGame } = require('./load');

const { serve, ROOT } = require('./serve-static');
const BENCH = process.argv.includes('--bench');

// The same game in Node: the hash the worker and the page's copy must give.
function nodeHash(seed, opts, months, cmds) {
  const { run } = loadGame();
  return run(`(() => { const g = createGame(${JSON.stringify(seed)}, ${JSON.stringify(opts)}); setPlayer(g, 0);
    for (let m = 0; m < ${months}; m++) { if (m === 2) for (const [n, ...a] of ${JSON.stringify(cmds)}) simCommand(g, n, a); tick(g); while ((g.week || 0) < 3) stepGame(g); }
    return gameStateHash(g, { page: true }); })()`);
}

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const server = await serve();
  const base = server.url;
  const errors = [];
  const newPage = async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.on('pageerror', e => errors.push(e.message + '\n' + e.stack));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    return page;
  };
  const startGame = async (page, seed, opts) => {
    await page.waitForFunction(() => typeof App !== 'undefined' && App.renderer);
    await page.evaluate(([seed, opts]) => { App.newWorld(seed, opts); App.startAs(0); while (UI.modals.length) UI.closeModal(UI.modals[UI.modals.length - 1]); }, [seed, opts]);
  };
  const drainPending = page => page.evaluate(() => { App.game.pending.length = 0; while (UI.modals.length) UI.closeModal(UI.modals[UI.modals.length - 1]); });

  try {
    // 0. The page's side against a real worker's logic in Node: the cases a browser run rarely hits.
    {
      const h = await require('./worker-host').hostChecks();
      errors.push(...h.errors);
      for (const l of h.lines) console.log('host          ' + l);
    }

    // 1. file://: no worker, the game runs on the page.
    {
      const page = await newPage();
      await page.goto('file://' + path.join(ROOT, 'index.html') + '?worker');
      await startGame(page, 'wfile', { size: 'small', countries: 8 });
      const r = await page.evaluate(async () => ({ available: SimHost.available(), client: await SimHost.start(), month0: App.game.month }));
      for (let i = 0; i < 3; i++) { await drainPending(page); await page.click('#btn-next'); }
      const month = await page.evaluate(() => App.game.month);
      if (r.available || r.client !== null) errors.push('file:// should report no worker: ' + JSON.stringify(r));
      if (month < r.month0 + 3) errors.push(`file://: the game should run on the page (month ${r.month0} -> ${month})`);
      console.log(`file://        no worker, the game ran on the page (${month - r.month0} months)`);
      await page.close();
    }

    // 2. The worker over http: the same game as Node, commands, save and load.
    {
      const page = await newPage();
      await page.goto(base + 'index.html');
      await page.waitForFunction(() => typeof SimHost !== 'undefined');
      const opts = { size: 'small', countries: 8 }, months = 12;
      const r = await page.evaluate(async ([opts, months]) => {
        const client = await SimHost.start();
        if (!client) return { started: false };
        const a = await client.send('new', { seed: 'wk-browser', opts, player: 0 });
        const copy = gameFromStatic(a.world, a.snap);
        const tech = TECH_KEYS.find(id => techAvailable(copy.countries[0], id));
        const cmds = [['setPolicy', 'tax', 0.31], ['queueResearch', tech]];
        for (let m = 0; m < months; m++) {
          if (m === 2) for (const [name, ...args] of cmds) applySnapshot(copy, (await client.send('cmd', { name, args })).snap);
          applySnapshot(copy, (await client.send('step', { mode: 'month' })).snap);
        }
        const h = (await client.send('hash', { page: true })).hash;
        // The same game on the page's own thread: the worker must match it exactly.
        const direct = createGame('wk-browser', opts); setPlayer(direct, 0);
        for (let m = 0; m < months; m++) { if (m === 2) for (const [name, ...args] of cmds) simCommand(direct, name, args); tick(direct); while ((direct.week || 0) < 3) stepGame(direct); }
        const mainThread = gameStateHash(direct, { page: true });
        const saved = await client.send('save');
        const loaded = await client.send('load', { text: saved.text });
        let refused = false;
        try { await client.send('cmd', { name: 'nope', args: [] }); } catch (e) { refused = /Unknown command/.test(e.message); }
        client.terminate();
        return { started: true, worker: h, mainThread, page: gameStateHash(copy, { page: true }), cmds, saveLoad: !!(loaded.snap && saved.text.length > 1000), refused };
      }, [opts, months]);
      if (!r.started) errors.push('The worker did not start over http');
      else {
        // Node runs another engine version whose Math functions can differ in the last digit, so Node is
        // shown for information; the worker must match the same browser's main thread exactly.
        const node = nodeHash('wk-browser', opts, months, r.cmds);
        if (r.worker !== r.mainThread) errors.push(`The worker's game differs from the page's own thread after ${months} months: ${r.worker} vs ${r.mainThread}`);
        if (r.page !== r.worker) errors.push(`The page's copy differs from the worker's game: ${r.page} vs ${r.worker}`);
        if (!r.saveLoad) errors.push('Save and load through the worker failed');
        if (!r.refused) errors.push('An unknown command should be refused');
        console.log(`worker         ${months} months + commands: worker ${r.worker}, page's own thread ${r.mainThread}, page copy ${r.page} (Node ${node}${node === r.worker ? '' : ', another engine'})`);
      }
      await page.close();
    }

    // 3. The game itself in the worker: the fastest speed, with the player's commands landing while steps
    //    are in flight, and events answered; at the end the page's copy and the worker's game are the same.
    {
      const page = await newPage();
      await page.goto(base + 'index.html?perf');
      await page.waitForFunction(() => typeof SimHost !== 'undefined' && SimHost.active, null, { timeout: 30000 });
      await startGame(page, 'wplay', { size: 'small', countries: 8 });
      const r = await page.evaluate(async () => {
        const sleep = ms => new Promise(res => setTimeout(res, ms));
        const g = App.game, c = g.countries[g.player];
        App.setSpeed(5);
        const t0 = performance.now();
        let k = 0;
        while (performance.now() - t0 < 6000) {
          // Answer whatever the months bring, as a player would (the dialogs' own buttons).
          const b = document.querySelector('.backdrop:last-child .modal-foot button:not([disabled])');
          if (b) b.click();
          // A slider moved now and then, often while a step is in flight.
          if (k++ % 3 === 0) setPolicy(g, 'tax', 0.2 + (k % 10) / 100);
          await sleep(37);
        }
        App.setSpeed(0);
        while (App._spreading) await sleep(20);
        while (UI.modalOpen()) { const b = document.querySelector('.backdrop:last-child .modal-foot button:not([disabled])'); if (!b) break; b.click(); await sleep(10); }
        while (App._spreading) await sleep(20);
        const page = gameStateHash(g, { page: true });
        const worker = (await SimHost.client.send('hash', { page: true })).hash;
        // Where they differ, if they do: the first few paths.
        const diffs = [];
        if (page !== worker) {
          const X = gameFromStatic(worldStatic(g), (await SimHost.client.send('snapshot')).snap);
          const J = v => { const seen = new Set(); return JSON.stringify(v, (k, x) => { if (x && typeof x === 'object') { if (seen.has(x)) return '[r]'; seen.add(x); } return x; }); };
          const walk = (a, b, p, d) => { if (diffs.length > 12 || J(a) === J(b)) return; if (d > 6 || !a || !b || typeof a !== 'object' || typeof b !== 'object') { diffs.push(p + ': ' + String(J(a)).slice(0, 100) + ' | ' + String(J(b)).slice(0, 100)); return; } for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) walk(a[k], b[k], p + '.' + k, d + 1); };
          for (const k of new Set([...Object.keys(g), ...Object.keys(X)])) if (k !== 'world' && k !== 'rng' && k !== 'log' && k !== '_provSpacing') walk(g[k], X[k], k, 0);
          g.world.provinces.forEach((p, i) => walk(p, X.world.provinces[i], 'prov' + i, 0));
          if (g.rng.getState() !== X.rng.getState()) diffs.push('rng');
        }
        return { diffs, months: g.month, stats: SimHost.stats, page, worker, same: SimHost.game === g, perf: Object.keys(Perf.stats).filter(x => /worker|page:/.test(x)) };
      });
      if (!r.same || r.page !== r.worker) errors.push('After play at the fastest speed the page\'s copy differs from the worker\'s game: ' + JSON.stringify(r, null, 1));
      if (r.stats.mismatches || r.stats.failures) errors.push('The worker disagreed or failed: ' + JSON.stringify(r.stats));
      if (r.months < 6) errors.push('The fastest speed should run months in the worker: ' + r.months);
      console.log(`play          ${r.months} months at the fastest speed, ${r.stats.commands} commands (${r.stats.redone} steps redone on the page after a command during them), page copy = worker ${r.page}; speed meter: ${r.perf.join(', ')}`);
      await page.close();
    }

    if (BENCH) await bench(newPage, base);
  } finally {
    server.close();
    await browser.close();
  }
  if (errors.length) { console.error('\nFAILED:\n' + errors.join('\n')); process.exit(1); }
  console.log('\nworker test passed');
})().catch(e => { console.error(e); process.exit(1); });

// The longest frames while a month is worked out: on the page (today, the fastest speed's spread
// month), and in the worker with the page applying its snapshot.
async function bench(newPage, base) {
  const page = await newPage();
  await page.goto(base + 'index.html?noworker');
  const seed = 'bench', opts = { size: 'large', model: 'earthCountries', countries: 40 };
  await page.waitForFunction(() => typeof App !== 'undefined' && App.renderer);
  await page.evaluate(([seed, opts]) => { App.newWorld(seed, opts); App.startAs(0); while (UI.modals.length) UI.closeModal(UI.modals[UI.modals.length - 1]); }, [seed, opts]);
  const MONTHS = 6;
  const r = await page.evaluate(async ([seed, opts, MONTHS]) => {
    const frames = [];
    let on = true, last = performance.now();
    const loop = t => { frames.push(t - last); last = t; if (on) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    const settle = () => new Promise(r => setTimeout(r, 300));
    const worst = list => list.slice().sort((a, b) => b - a);
    // Today: the fastest speed, the month spread over frames (App.stepSpread) with the interface refreshed.
    const pageMonths = [];
    await settle(); frames.length = 0;
    for (let m = 0; m < MONTHS; m++) {
      App.game.pending.length = 0;
      const t0 = performance.now();
      App.stepSpread();
      while (App._spreading) await new Promise(r => setTimeout(r, 5));
      pageMonths.push(performance.now() - t0);
      while (UI.modals.length) UI.closeModal(UI.modals[UI.modals.length - 1]);
    }
    const pageFrames = worst(frames);
    // The worker: the same world, the month in the background, the snapshot applied to a copy on the page.
    const client = await SimHost.start();
    const a = await client.send('load', { text: serializeGame(App.game) });
    const copy = gameFromStatic(a.world, a.snap);
    await settle(); frames.length = 0;
    const work = [], snapMs = [], arrive = [], apply = [], round = [];
    for (let m = 0; m < MONTHS; m++) {
      const t0 = performance.now();
      const s = await client.send('step', { mode: 'month' });
      const t1 = performance.now();
      applySnapshot(copy, s.snap);
      apply.push(performance.now() - t1); round.push(performance.now() - t0);
      work.push(s.ms.work); snapMs.push(s.ms.snapshot); arrive.push(client.lastArrival);
      await new Promise(r => requestAnimationFrame(() => r()));
    }
    const workerFrames = worst(frames);
    on = false;
    // The interface's refresh stays on the page either way.
    const tr = performance.now(); UI.refresh(); const refresh = performance.now() - tr;
    client.terminate();
    const avg = l => l.reduce((x, y) => x + y, 0) / l.length;
    return { pageMonth: avg(pageMonths), pageWorst: pageFrames.slice(0, 3), work: avg(work), snap: avg(snapMs), arrive: avg(arrive), apply: avg(apply), round: avg(round), refresh, workerWorst: workerFrames.slice(0, 3) };
  }, [seed, opts, MONTHS]);
  const f = l => l.map(x => x.toFixed(0)).join(', ');
  console.log(`\nbench: large Earth, 40 nations, ${MONTHS} months`);
  console.log(`  on the page (today, fastest speed): a month ${r.pageMonth.toFixed(0)} ms wall time; longest frames ${f(r.pageWorst)} ms`);
  console.log(`  in the worker: month ${r.work.toFixed(0)} ms + snapshot ${r.snap.toFixed(0)} ms (off the page); on the page: arrival ${r.arrive.toFixed(0)} ms, apply ${r.apply.toFixed(1)} ms; round trip ${r.round.toFixed(0)} ms; longest frames ${f(r.workerWorst)} ms`);
  console.log(`  the interface refresh, on the page either way: ${r.refresh.toFixed(0)} ms`);
  await page.close();
}
