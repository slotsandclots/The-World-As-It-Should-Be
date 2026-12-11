// The simulation's background worker in a real browser (ROADMAP 16c): node tools/worker-test.js [--bench]
// 1. From file:// (the README's double-click) a worker cannot start: the game must run on the page as
//    always, with ?worker asked for, and no error.
// 2. From a small local server, the worker starts, runs a game month by month, takes a command, saves
//    and loads, and the page's copy of the game gives the same state hash as the worker and as Node.
// 3. With ?worker the measuring twin follows the page's game through a few months without errors.
// --bench: on a large Earth of 40 nations, the month on the page (today) against the worker: the
//    worker's month, its snapshot, the snapshot's arrival and application on the page, and the
//    longest frame the page draws in each case.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { loadGame } = require('./load');

const ROOT = path.resolve(__dirname, '..');
const BENCH = process.argv.includes('--bench');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2' };

function serve() {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html';
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

// The same game in Node: the hash the worker and the page's copy must give.
function nodeHash(seed, opts, months, cmds) {
  const { run } = loadGame();
  return run(`(() => { const g = createGame(${JSON.stringify(seed)}, ${JSON.stringify(opts)}); setPlayer(g, 0);
    for (let m = 0; m < ${months}; m++) { if (m === 2) for (const [n, ...a] of ${JSON.stringify(cmds)}) simCommand(g, n, a); tick(g); while ((g.week || 0) < 3) stepGame(g); }
    return gameStateHash(g); })()`);
}

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}/`;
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
        const h = (await client.send('hash')).hash;
        // The same game on the page's own thread: the worker must match it exactly.
        const direct = createGame('wk-browser', opts); setPlayer(direct, 0);
        for (let m = 0; m < months; m++) { if (m === 2) for (const [name, ...args] of cmds) simCommand(direct, name, args); tick(direct); while ((direct.week || 0) < 3) stepGame(direct); }
        const mainThread = gameStateHash(direct);
        const saved = await client.send('save');
        const loaded = await client.send('load', { text: saved.text });
        let refused = false;
        try { await client.send('cmd', { name: 'nope', args: [] }); } catch (e) { refused = /Unknown command/.test(e.message); }
        client.terminate();
        return { started: true, worker: h, mainThread, page: gameStateHash(copy), cmds, saveLoad: !!(loaded.snap && saved.text.length > 1000), refused };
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

    // 3. ?worker: the measuring twin follows the page's game.
    {
      const page = await newPage();
      await page.goto(base + 'index.html?worker&perf');
      await startGame(page, 'wshadow', { size: 'small', countries: 8 });
      await page.waitForFunction(() => SimHost.shadow, null, { timeout: 30000 });
      for (let i = 0; i < 5; i++) { await drainPending(page); await page.click('#btn-next'); await page.waitForFunction(() => !SimHost.shadow.busy, null, { timeout: 30000 }); }
      const s = await page.evaluate(() => ({ months: SimHost.shadow.months, synced: !!SimHost.shadow.game, stats: Object.keys(Perf.stats).filter(k => /worker|page:/.test(k)) }));
      if (!s.synced || s.months < 2) errors.push('The twin should follow the page through the months: ' + JSON.stringify(s));
      console.log(`?worker twin   followed ${s.months} months; speed meter shows: ${s.stats.join(', ')}`);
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
  await page.goto(base + 'index.html');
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
