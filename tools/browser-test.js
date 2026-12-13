// Browser smoke test: node tools/browser-test.js
// Opens the game in headless Chromium, plays a few years in a generated world
// and the start of the campaign, visits every tab and map mode, and fails on
// any page error. Needs Playwright (npm install; npx playwright install chromium).
const path = require('path');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message + '\n' + e.stack));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); if (process.argv.includes('--http') && /\[worker\]/.test(m.text())) console.log(m.text()); });
  let yearPaper = null, globe = 'not run';
  const checkYearPaper = async () => {
    if (yearPaper) return;
    yearPaper = await page.evaluate(() => { const m = document.querySelector('.backdrop .modal.paper'); return m ? m.textContent.slice(0, 200) : null; });
  };
  // The launcher (Windows instead of tabs): a page opens through its category, then its row beneath when the category has several.
  const openTab = async t => {
    const cat = await page.evaluate(t => tabGroupOf(t)[0], t);
    await page.click(`#tabs [data-cat="${cat}"]`);
    if (await page.evaluate(() => UI.tab) !== t) await page.click(`#subtabs [data-tab="${t}"]`);
  };
  const drain = async () => {
    for (let k = 0; k < 10; k++) {
      await checkYearPaper();
      const b = await page.$('.backdrop:last-child .modal-foot button:not([disabled])');
      if (!b) return;
      await b.click();
    }
  };
  // --http: the game over a local server, where the simulation runs in the background worker (js/simhost.js);
  // without it, from file:// as the README's double-click opens it, on the page.
  const HTTP = process.argv.includes('--http');
  const server = HTTP ? await require('./serve-static').serve() : null;
  await page.goto(HTTP ? server.url + 'index.html' : 'file://' + path.resolve(__dirname, '..', 'index.html'));
  if (HTTP) await page.waitForFunction(() => SimHost.active, null, { timeout: 30000 });
  // The checks below set up their cases by changing App.game directly; the worker is handed the page's game
  // again after each of them. The clicks themselves go through the command door like a player's.
  if (HTTP) { const ev = page.evaluate.bind(page); page.evaluate = async (...a) => { const r = await ev(...a); await ev(() => SimHost.resync()); return r; }; }
  // A step in the worker finishes after the click returns: wait for it (and its dialogs) before going on.
  const settle = () => page.waitForFunction(() => !App._spreading, null, { timeout: 60000 });

  // The new world's settings, grouped: Generated or Earth switches the list between land shapes and borders,
  // and coming back finds the shape picked before.
  {
    const groups = await page.$$eval('.setup-group-h', hs => hs.map(h => h.textContent));
    if (groups.join('|') !== 'The map|The nations|The start|The challenge') errors.push('The new-world settings should be grouped as map, nations, start, challenge: ' + groups.join('|'));
    // The start (14d, the 1900 start): picking 1900 shows its end year and previews a 1900 world; 1950 goes back.
    await page.click('[data-setup-era="1900"]');
    await page.waitForFunction(() => App.game && App.game.startYear === 1900, null, { timeout: 90000 }).catch(() => {});
    const era19 = await page.evaluate(() => ({ end: document.querySelector('#setup-end-year').textContent, year: App.game && App.game.startYear, endYear: App.game && App.game.endYear }));
    if (era19.end !== '2000' || era19.year !== 1900 || era19.endYear !== 2000) errors.push('Picking 1900 should preview a 1900 world ending in 2000: ' + JSON.stringify(era19));
    await page.click('[data-setup-era="1950"]');
    await page.waitForFunction(() => App.game && App.game.startYear === 1950, null, { timeout: 90000 }).catch(() => {});
    await page.selectOption('#setup-model', 'archipelago');
    await page.click('[data-setup-kind=earth]');
    const earth = await page.evaluate(() => ({ model: document.querySelector('#setup-model').value, label: document.querySelector('#setup-model-lbl').textContent, n: document.querySelectorAll('#setup-model option').length }));
    if (earth.model !== 'earth' || earth.label !== 'Borders' || earth.n !== 3) errors.push('Earth should offer its three kinds of borders: ' + JSON.stringify(earth));
    await page.waitForTimeout(500);
    await page.click('[data-setup-kind=generated]');
    const back = await page.$eval('#setup-model', s => s.value);
    if (back !== 'archipelago') errors.push('Switching back to a generated map should keep the land shape picked before: ' + back);
    await page.selectOption('#setup-model', 'continents');
  }

  // Unclaimed land (14f step 1): the nations group offers none / some / much, hidden for Earth's real borders;
  // a preview with "much" shows native states, and the setting goes back to "none" for the sandbox below.
  {
    await page.click('[data-setup-kind=earth]');
    await page.selectOption('#setup-model', 'earthCountries');
    await page.waitForTimeout(300);
    if (await page.isVisible('[data-setup-unclaimed=much]')) errors.push('Earth with real borders should not offer unclaimed land');
    // The globe (13e step 1), on the Earth map previewed behind the title: off until its button is clicked; then
    // the 3D map's camera, clicking and projection are the ball's (the paper look, a place under the camera in the
    // middle of the view, the far side nowhere on screen), it turns, spins, zooms and goes round the world, and
    // leaving it brings back the flat view as it was.
    await page.waitForFunction(() => App.game && App.game.world.model === 'earthCountries', null, { timeout: 90000 }).catch(() => {});
    globe = await page.evaluate(async () => {
      if (!App.map3d) return 'no WebGL';
      const m = App.map3d, g = m.globe, out = [], btn = document.getElementById('map-globe'), w = App.game.world;
      const frames = n => new Promise(r => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); });
      if (!g || !g.available || btn.disabled || btn.classList.contains('hidden')) return 'the globe is not offered for an Earth map';
      if (g.on) out.push('the globe should be off until asked for');
      const was = m.active, flatCam = m.cam, flatD = m.goal.d;
      btn.click();
      if (!g.on || !m.active || !btn.classList.contains('active')) out.push('the globe button did not show the globe');
      if (m.paperBlend() !== 1) out.push('the globe should keep the paper look');
      if (MapLife.active()) out.push('life on the map is not on the globe yet and should not draw over it');
      m.dirty = true; await frames(3);
      if (m.gl.info.render.calls !== 3) out.push(`a globe frame should draw the wall, the land and the sea (${m.gl.info.render.calls} draw calls)`);
      // Straight over a province's seat, zoomed right out.
      const p = w.provinces.find(p => p.owner >= 0 && p.ly > w.H * 0.25 && p.ly < w.H * 0.6);
      Object.assign(g.goal, { tx: p.lx + 0.5, tz: p.ly + 0.5, d: g.maxDist() }); g.clampGoal(); Object.assign(g.cam, g.goal); m.placeCamera(m.cam);
      const r = m.canvas.getBoundingClientRect(), q = m.project(p.lx + 0.5, p.ly + 0.5);
      if (!q || Math.hypot(q[0] - r.width / 2, q[1] - r.height / 2) > 1.5) out.push('the place under the camera should fall in the middle of the view: ' + JSON.stringify(q));
      if (m.project(p.lx + 0.5 + w.W / 2, p.ly + 0.5) !== null || m.scaleAt(p.lx + 0.5 + w.W / 2, p.ly + 0.5) !== 0) out.push('the far side of the ball should have no place on screen');
      if (!(m.scaleAt(p.lx + 0.5, p.ly + 0.5) > m.scaleAt(p.lx + 0.5 + w.W * 0.17, p.ly + 0.5))) out.push('cells should shrink toward the edge of the ball');
      const hit = App.renderer.provinceAt(r.left + r.width / 2, r.top + r.height / 2);
      if (hit !== sampleWarpProvince(w, m.seed, p.lx + 0.5, p.ly + 0.5) || hit < 0) out.push('clicking the middle of the ball should find the province under the camera: ' + hit);
      if (App.renderer.provinceAt(r.left + 3, r.top + 3) !== -1) out.push('beside the ball there is no province');
      // Zooming keeps the place under the cursor; turning by hand moves the view, and a release mid-turn spins on.
      const cx = r.left + r.width * 0.56, cy = r.top + r.height * 0.44, d0 = m.goal.d;
      const p0 = m.groundAt(cx, cy, Object.assign({}, m.goal));
      m.zoomBy(0.7, cx, cy); m.zoomBy(0.7, cx, cy);
      const p1 = m.groundAt(cx, cy, Object.assign({}, m.goal)); m.placeCamera(m.cam);
      if (!(m.goal.d < d0)) out.push('zooming in did not bring the camera closer to the ball');
      if (!p0 || !p1 || Math.hypot(g.around(p0.x, p1.x), p1.z - p0.z) > 0.05) out.push('zooming slid the ball under the cursor: ' + JSON.stringify([p0, p1]));
      const tx0 = g.goal.tx, drag = g.dragStart({ clientX: cx, clientY: cy });
      drag.moved = true;
      g.dragMove(drag, { clientX: cx - 60, clientY: cy, timeStamp: 1000 });
      g.dragMove(drag, { clientX: cx - 90, clientY: cy, timeStamp: 1040 });
      if (!(g.around(tx0, g.goal.tx) > 0.5)) out.push('dragging the ball to the left should turn it toward the east');
      g.dragEnd(drag, { timeStamp: 1050 });
      if (!g.spin || !(g.spin.vx > 0)) out.push('a ball let go mid-turn should keep spinning');
      const tx1 = g.goal.tx; await frames(4);
      if (!(g.around(tx1, g.goal.tx) > 0)) out.push('the spin should carry the ball on');
      g.spin = null;
      g.goal.tx += w.W * 1.5; g.clampGoal();
      if (!(g.goal.tx >= 0 && g.goal.tx < w.W)) out.push('going round the world should come back inside the map');
      m.zoomButton('reset');
      if (Math.abs(m.goal.d - g.maxDist()) > 1e-6) out.push('the reset button should show the whole ball');
      // The 2D/3D button names the flat view it leaves the globe for; the globe button leaves it too.
      const b3 = document.getElementById('map-3d');
      if (b3.textContent !== (was ? '3D' : '2D')) out.push('from the globe the 2D/3D button should name the flat view it was left for: ' + b3.textContent);
      btn.click();
      if (g.on || m.active !== was || m.cam !== flatCam || m.goal.d !== flatD || btn.classList.contains('active')) out.push('leaving the globe did not bring back the flat view as it was');
      if (MapLife.active() !== MapLife.on) out.push('life on the map should come back with the flat view');
      return out.join('; ') || 'ok';
    });
    if (globe !== 'ok' && globe !== 'no WebGL') errors.push('Globe: ' + globe);
    await page.click('[data-setup-kind=generated]');
    await page.selectOption('#setup-model', 'continents');
    await page.click('[data-setup-unclaimed=much]');
    await page.waitForFunction(() => /native states/.test(document.querySelector('#setup-note').textContent), null, { timeout: 15000 }).catch(() => {});
    const un = await page.evaluate(() => ({ note: document.querySelector('#setup-note').textContent, free: App.game.world.provinces.filter(p => p.owner < 0).length, opt: App.game.opts.unclaimed }));
    if (!/native states/.test(un.note) || !(un.free > 0) || un.opt !== 'much') errors.push('A preview with much unclaimed land should leave land unclaimed and name its native states: ' + JSON.stringify(un));
    await page.click('[data-setup-unclaimed=none]');
    await page.waitForTimeout(600);
  }

  // Sandbox: a generated world, two years of play, every tab and map mode.
  await page.fill('#setup-seed', 'smoke');
  await page.click('text=Generate world');
  await page.click('#tab-body tr.click >> nth=0');
  await page.click('[data-act=lead]');
  for (let i = 0; i < 24; i++) {
    await drain(); await page.click('#btn-next'); await settle();
    // The newspaper's year in review opens on the first of January.
    await checkYearPaper();
  }
  await drain();
  if (!yearPaper || !/The year in review/.test(yearPaper)) errors.push('The year in review did not open in January: ' + yearPaper);
  // What changed and why: the top-bar button opens the month's report as a window, with its entries.
  if (!(await page.$('#tb-stats .tb-changes'))) errors.push('The top bar has no Changes button');
  else {
    await page.click('#tb-stats .tb-changes');
    const chg = await page.evaluate(() => { const b = document.querySelector('.chg'); return b ? { months: b.querySelectorAll('.chg-month').length, items: b.querySelectorAll('.chg-item').length } : null; });
    if (!chg || chg.months < 10) errors.push('The Changes window should list the months\' reports: ' + JSON.stringify(chg));
    const ol = await page.evaluate(() => !!document.querySelector('#outliner [data-ol-sec="changes"]') || !latestChanges(App.game) || !latestChanges(App.game).items.length);
    if (!ol) errors.push('The outliner should show the month\'s changes');
    // A change that belongs somewhere points to its province (step 3): a planted movement entry is placed where
    // its people live, and a click shows that province in the left panel.
    const pl = await page.evaluate(() => {
      const g = App.game, c = UI.player(), P = UI.chgPlace(g, c, { key: 'mv:labor', d: 2 });
      if (!P || g.world.provinces[P.prov].owner !== c.id) return 'no place for a movement: ' + JSON.stringify(P);
      const P2 = UI.chgPlace(g, c, { key: 'approval', d: -3 });
      if (P2) return 'approval should have no place';
      const html = UI.chgEntryHtml({ key: 'mv:labor', d: 2, text: 'x', short: '+3', _latest: true });
      return /data-act="chgplace"/.test(html) ? 'ok:' + P.prov : 'the entry has no place link';
    });
    if (!/^ok:/.test(pl)) errors.push('Changes should point to their province: ' + pl);
    // A staple short or dearer ('short:grain', 'price:grain', the keys changes.js builds) points to a province in
    // famine when there is one, else to the largest; clothes go to the largest even then; steel and falling
    // prices have no place.
    const st = await page.evaluate(() => {
      const g = App.game, c = UI.player(), out = [];
      const provs = g.world.provinces.filter(p => p.owner === c.id && p.pops && p.occ == null);
      if (provs.length < 2) return 'skip';
      if (!isStapleGood('grain') || !isStapleGood('clothes') || isStapleGood('steel')) out.push('isStapleGood should follow NEEDS.basic');
      const saved = provs.map(p => [p, p.famine, p.hunger, p.harvest]);
      provs.forEach(p => { p.famine = undefined; p.hunger = undefined; p.harvest = undefined; });
      const largest = provs.reduce((b, p) => ((p.pop || 0) > (b.pop || 0) ? p : b), provs[0]);
      const target = provs.find(p => p !== largest);
      try {
        for (const key of ['short:grain', 'price:grain']) {
          const P = UI.chgPlace(g, c, { key, d: 1 });
          if (!P || P.prov !== largest.id) out.push(key + ' with no hunger should point to the largest province: ' + JSON.stringify(P));
        }
        target.famine = { since: g.month, cause: 'test', dead: 0 };
        for (const key of ['short:grain', 'price:grain']) {
          const P = UI.chgPlace(g, c, { key, d: 1 });
          if (!P || P.prov !== target.id || P.why !== 'in famine') out.push(key + ' should point to the province in famine: ' + JSON.stringify(P));
        }
        const html = UI.chgEntryHtml({ key: 'short:grain', d: 1, text: 'x', short: 'shortage', _latest: true });
        if (!html.includes(`data-prov="${target.id}"`)) out.push('a planted grain shortage should link to the province in famine');
        const Pc = UI.chgPlace(g, c, { key: 'short:clothes', d: 1 });
        if (!Pc || Pc.prov !== largest.id) out.push('a clothes shortage should point to the largest province: ' + JSON.stringify(Pc));
        if (UI.chgPlace(g, c, { key: 'price:steel', d: 1 })) out.push('steel is no staple and should have no place');
        if (UI.chgPlace(g, c, { key: 'price:grain', d: -1 })) out.push('cheaper grain should have no place');
      } finally { saved.forEach(([p, f, h, hv]) => { p.famine = f; p.hunger = h; p.harvest = hv; }); }
      return out.length ? out.join('; ') : 'ok';
    });
    if (st !== 'ok' && st !== 'skip') errors.push('Staple changes should point to their province: ' + st);
    else {
      await page.evaluate(pid => UI.handleAct('chgplace', { prov: pid }), pl.slice(3));
      const sel = await page.evaluate(() => UI.selProv);
      if (String(sel) !== pl.slice(3)) errors.push('Clicking a change\'s place should select its province: ' + sel + ' vs ' + pl.slice(3));
      await page.keyboard.press('Escape');
    }
    await page.evaluate(() => { document.querySelectorAll('[data-ws-win-close]').forEach(b => b.click()); });
    // The month in one line (step 4): under the date while the game runs fast, hidden when paused.
    const ml = await page.evaluate(() => {
      const E = UI.monthLineEntry(App.game);
      App.speed = 3; UI.renderMonthLine();
      const el = document.getElementById('month-line'), shown = !el.hidden, text = el.textContent;
      // In the alert bar's flow, at its right end, so it covers neither the alerts nor the outliner.
      const bar = document.getElementById('alertbar'), inBar = el.parentElement === bar && !bar.classList.contains('hidden');
      App.speed = 0; UI.renderMonthLine();
      return { has: !!E, shown, text, inBar, hiddenAfter: el.hidden, expect: E ? E.it.text : null };
    });
    if (ml.has && !ml.inBar) errors.push('The month line should show in the alert bar: ' + JSON.stringify(ml));
    if (ml.has && (!ml.shown || !ml.text.includes(ml.expect))) errors.push('The month line should show the month\'s biggest change at speed: ' + JSON.stringify(ml));
    if (!ml.hiddenAfter) errors.push('The month line should hide when the game is paused: ' + JSON.stringify(ml));
  }
  // ... and it can be opened again from the News tab.
  await openTab('news');
  const yb = await page.$('[data-act="yearpaper"]');
  if (!yb) errors.push('The News tab has no button for the year in review');
  else { await yb.click(); if (!(await page.$('.backdrop .modal.paper'))) errors.push('The year in review did not open from the News tab'); await drain(); }
  const tabs = await page.evaluate(() => TABS.map(t => t[0]));
  for (const t of tabs) { await openTab(t); await drain(); }
  // Tycoons and named firms: the Business page lists the firms, a firm opens its card, and its works show on the Ownership map.
  await openTab('business'); await drain();
  const firmRow = await page.$('#tab-body .biz-table tr.click');
  if (!firmRow) errors.push('The Business page lists no firms');
  else {
    await firmRow.click(); await drain();
    if (!(await page.$('#tab-body .biz-card'))) errors.push('A firm did not open its card');
    const works = await page.$('#tab-body .biz-card [data-act="firmmap"]');
    if (works) { await works.click(); await drain(); if (await page.evaluate(() => UI.mapMode) !== 'ownership') errors.push('A firm\'s works did not open the Ownership map'); }
  }
  // Ruling houses: the head of state's portrait sits in the corner and opens the House page with its tree.
  if (!(await page.$('#tb-ruler'))) errors.push('The top bar shows no portrait of the head of state');
  else {
    await openTab('news'); await page.click('#tb-ruler'); await drain();
    if (await page.evaluate(() => UI.tab) !== 'house') errors.push('The ruler\'s portrait did not open the House page');
    if (!(await page.$('#tab-body .house-tree .ht-node'))) errors.push('The House page shows no family tree');
  }
  // The launcher: seven categories, Economy's five pages beneath it, and a category reopens the page last seen in it.
  const cats = await page.$$eval('#tabs [data-cat]', els => els.length);
  if (cats !== 7) errors.push('The launcher should show 7 categories: ' + cats);
  await openTab('market');
  const econPages = await page.$$eval('#subtabs [data-tab]', els => els.map(e => e.dataset.tab).join(','));
  if (econPages !== 'economy,market,trade,pops,business,ledger') errors.push('The Economy category should list its pages beneath: ' + econPages);
  await openTab('news'); await page.click('#tabs [data-cat="economy"]');
  if (await page.evaluate(() => UI.tab) !== 'market') errors.push('A category should reopen the page last seen in it');
  await openTab('military');
  if (!(await page.$eval('#subtabs', el => el.classList.contains('hidden')))) errors.push('A category with one page should hide the row beneath');
  // Life on the map (2D): ships and trains carry the real trade, works smoke, building sites rise,
  // migrants walk; hovering one says what it is, and the zoom bar's button turns it off.
  {
    const was3d = await page.evaluate(() => !!(App.map3d && App.map3d.active));
    if (was3d) await page.click('#map-3d');
    const life = await page.evaluate(() => {
      for (let i = 0; i < 30; i++) MapLife.draw(MapLife.clock, MapLife.active());
      const s = MapLife.snap, kinds = [...new Set(MapLife.hits.map(h => h.kind))];
      const tips = kinds.map(k => MapLife.tipHtml(MapLife.hits.find(h => h.kind === k)));
      MapLife.toggle(false); MapLife.draw(MapLife.clock, MapLife.active());
      const offHits = MapLife.hits.length; MapLife.toggle(true);
      // A layer turned off draws none of its kind; news becomes a vignette where it happened.
      MapLife.setLayer('trade', false); MapLife.draw(MapLife.clock, true);
      const tradeOff = MapLife.hits.some(h => h.kind === 'trade'); MapLife.setLayer('trade', true);
      const g = App.game, c = g.countries[g.player];
      g.log.push({ m: g.month, text: `Bank run in ${c.name}! Banks close their doors and savers lose a fifth of their money.`, kind: 'crisis', ids: [c.id] });
      MapLife.draw(MapLife.clock, true);
      const vig = MapLife.vignettes.find(v => v.cap === 'Bank run' && v.cid === c.id);
      g.log.pop();
      return { lanes: s ? s.lanes.length : 0, works: s ? s.works.length : 0, kinds, tips, offHits, tradeOff, vig: vig ? vig.prov === c.capital : null,
        btn: !!document.getElementById('life-btn'), menu: document.querySelectorAll('#life-menu input[data-life]').length };
    });
    if (!life.btn) errors.push('The map has no button for life on the map');
    if (!life.lanes || !life.works) errors.push('Life on the map has no trade lanes or works: ' + JSON.stringify(life));
    for (const k of ['trade', 'works']) if (!life.kinds.includes(k)) errors.push(`Life on the map draws no ${k}: ` + life.kinds.join(','));
    if (life.tips.some(t => !t || /undefined|NaN/.test(t))) errors.push('A life-on-the-map tooltip is empty or broken: ' + life.tips.join(' || '));
    if (life.offHits) errors.push('Life on the map still draws when turned off');
    if (life.tradeOff) errors.push('Life on the map still draws trade with its layer turned off');
    if (life.menu < 9) errors.push('The life-on-the-map menu should list everything and each of its 8 layers: ' + life.menu);
    if (life.vig !== true) errors.push('A bank run in the player\'s nation should show as a vignette at its capital: ' + life.vig);
    // Crowds where unrest runs high, recruits marching in to the depot, an expedition on its way and villages burning
    // in reprisal, each read from the game's own state (planted here) and saying what it is when hovered; a town
    // gains a block of houses as its townspeople grow.
    const unrest = await page.evaluate(() => {
      const g = App.game, c = g.countries[g.player], P = g.world.provinces, mine = P.filter(p => p.owner === c.id);
      let out0 = null;
      const saved = { unrest: c.unrest, colonies: c.colonies, mon: MapLife.mon, musters: MapLife.musters, z: Object.assign({}, UI.view) };
      c.unrest = 70;
      const gp = mine[0], free = P.find(p => p.owner < 0) || mine[mine.length - 1];
      c.colonies = { exp: [{ prov: free.id, by: 'land', from: gp.id, men: 900, men0: 1000, left: 1, landing: 3, killed: 0, civilians: 0, lost: 0, m: g.month - 1 }],
        gar: { [gp.id]: { men: 500, m: g.month - 10, people: [], spirit: 0.5, killed: 4000, lost: 50, seasonKilled: 1500 } } };
      MapLife.snap = null; MapLife.snapKey = '';
      MapLife.draw(MapLife.clock, true);
      const prev = MapLife.mon.soldiers.slice(); prev[gp.id] -= 2000;
      MapLife.musters = lifeMusters(g, prev);
      // Soldiers who died abroad this month (c._warDead) are not drawn as men going home.
      const before = MapLife.mon.soldiers.slice(); let lost = 0;
      for (const p of mine) { const s0 = (p.pops.soldiers || 0) * 1.25; lost += s0 - (p.pops.soldiers || 0); before[p.id] = s0; }
      const deadHome = lifeMusters(g, before, { [c.id]: lost }).filter(m => m.owner === c.id).length, aliveHome = lifeMusters(g, before, {}).filter(m => m.owner === c.id && m.men < 0).length;
      UI.view.z = 6; UI.applyView();
      out0 = { day: App.day, mon: MapLife.mon.month, month: g.month, far: MapLife.far };
      const s = MapLife.snap, out = { crowds: s.crowds.filter(x => x.owner === c.id).length, burning: s.burning.length, exp: s.expeditions.length, musters: MapLife.musters.length };
      // Everything drawn somewhere: hits gathered over the whole map at a close zoom, panned province by province.
      const kinds = new Set(), tips = [];
      const wrap = document.getElementById('map-wrap').getBoundingClientRect();
      for (const p of [gp, free, P[c.capital]]) {
        const mr = App.renderer.canvas.getBoundingClientRect();
        UI.view.x += wrap.width / 2 - (mr.left - wrap.left + (p.lx + 0.5) * mr.width / g.world.W);
        UI.view.y += wrap.height / 2 - (mr.top - wrap.top + (p.ly + 0.5) * mr.height / g.world.H);
        UI.applyView(); MapLife.draw(MapLife.clock, true);
        for (const h of MapLife.hits) if (!kinds.has(h.kind)) { kinds.add(h.kind); tips.push(MapLife.tipHtml(h)); }
      }
      out.kinds = [...kinds]; out.tips = tips; out.at = out0; out.deadHome = deadHome; out.aliveHome = aliveHome;
      // Towns: a block more as the townspeople grow by a fifth.
      out.blocks = [lifeTownBlocks(MAPLIFE.TOWN_MIN * 2), lifeTownBlocks(MAPLIFE.TOWN_MIN * 2 * (1 + MAPLIFE.TOWN_STEP))];
      // The people are blitted from a sprite sheet (lifefigures.js): made once for a zoom step, not again on the
      // next frames, and thrown away when the zoom step changes.
      // (Six seconds of life first, so every frame of every walk has been seen once.)
      for (let i = 0; i < 60; i++) MapLife.draw(MapLife.clock + i * 100, true);
      const made0 = LifeFigures.made, bucket0 = LifeFigures.bucket;
      for (let i = 0; i < 60; i++) MapLife.draw(MapLife.clock + i * 100, true);
      out.sheet = { n: LifeFigures.cache.size, remade: LifeFigures.made - made0 };
      UI.view.z = 2; UI.applyView(); MapLife.draw(MapLife.clock, true);
      out.sheet.rebucket = LifeFigures.bucket !== bucket0 && LifeFigures.cache.size < out.sheet.n + 200;
      UI.view.z = 6; UI.applyView();
      MapLife.setLayer('unrest', false); MapLife.setLayer('soldiers', false); MapLife.draw(MapLife.clock, true);
      out.off = MapLife.hits.filter(h => /crowd|march|muster|expedition|burning/.test(h.kind)).length;
      MapLife.setLayer('unrest', true); MapLife.setLayer('soldiers', true);
      c.unrest = saved.unrest; c.colonies = saved.colonies; MapLife.musters = saved.musters;
      UI.view = saved.z; UI.applyView(); MapLife.snap = null; MapLife.snapKey = '';
      return out;
    });
    if (!unrest.crowds || !unrest.burning || !unrest.exp || !unrest.musters) errors.push('Life on the map should read crowds, burning villages, expeditions and recruits from the game: ' + JSON.stringify(unrest));
    if (!(unrest.sheet.n > 5) || unrest.sheet.remade !== 0 || !unrest.sheet.rebucket) errors.push('The people of the map should be drawn from a sprite sheet kept per zoom step: ' + JSON.stringify(unrest.sheet));
    for (const k of ['crowd', 'burning', 'muster', 'expedition']) if (!unrest.kinds.includes(k)) errors.push(`Life on the map draws no ${k}: ` + unrest.kinds.join(',') + ' ' + JSON.stringify(unrest.at) + ' ' + JSON.stringify(unrest.musters));
    if (unrest.tips.some(t => !t || /undefined|NaN/.test(t))) errors.push('A life-on-the-map tooltip is empty or broken: ' + unrest.tips.join(' || '));
    if (!(unrest.blocks[1] - unrest.blocks[0] > 0.99 && unrest.blocks[1] - unrest.blocks[0] < 1.01)) errors.push('A town should gain a block of houses for every step of growth: ' + unrest.blocks);
    if (unrest.off) errors.push('Crowds and soldiers still draw with their layers off');
    if (unrest.deadHome || (!unrest.aliveHome && !(await page.evaluate(() => isAtWar(App.game, App.game.player))))) errors.push('Soldiers who died abroad should not be drawn as men going home (and men discharged should): ' + JSON.stringify([unrest.deadHome, unrest.aliveHome]));
    // The windows: a decision taken is stamped as its dialog goes, and a law just passed is inked in on the politics screen.
    const ink = await page.evaluate(async () => {
      const back = UI.openModal({ title: 'A test decision', body: '<p>Choose.</p>', buttons: [{ cls: 'opt', label: '<div class="lbl">Yes</div>', fn: () => {} }, { cls: 'opt', label: '<div class="lbl">No</div>' }] });
      back.querySelector('.modal-foot button').click();
      const stamped = !!document.querySelector('.ink-ghost .ink-stamp') && !document.body.contains(back);
      const chosen = !!document.querySelector('.ink-ghost .ink-chosen');
      await new Promise(r => setTimeout(r, INKFX.STAMP_MS + 200));
      return { stamped, chosen, gone: !document.querySelector('.ink-ghost') };
    });
    if (!ink.stamped || !ink.chosen) errors.push('A decision should be stamped as its dialog closes: ' + JSON.stringify(ink));
    if (!ink.gone) errors.push('The stamped sheet should go away after a moment');
    // Life keeps the game's time: paused, nothing moves however long the frames run; at a speed it moves,
    // and faster at a faster speed.
    const pace = await page.evaluate(() => {
      const speed = App.speed, clearTimer = () => { clearInterval(App.timer); App.timer = null; };
      const run = (s, frames) => { App.speed = s; MapLife.lastT = 0; const c0 = MapLife.clock; for (let i = 0; i <= frames; i++) MapLife.tick(1000 + i * 16); return MapLife.clock - c0; };
      clearTimer();
      const paused = run(0, 60), normal = run(2, 60), fast = run(4, 60);
      // Ships stand still while paused: the same frame twice draws them in the same place.
      App.speed = 0;
      const spots = () => { MapLife.frame(performance.now()); return MapLife.hits.filter(h => h.kind === 'trade').map(h => Math.round(h.x) + ',' + Math.round(h.y)).join(' '); };
      const a = spots(); const t = performance.now(); while (performance.now() - t < 120) { /* wall time passes */ }
      const b = spots();
      App.setSpeed(speed);
      return { paused, normal, fast, still: a === b && a.length > 0 };
    });
    if (pace.paused !== 0) errors.push('Life on the map moves while the game is paused: ' + JSON.stringify(pace));
    if (!(pace.normal > 0) || !(pace.fast > pace.normal)) errors.push('Life on the map should move at speed, faster at a faster speed: ' + JSON.stringify(pace));
    if (!pace.still) errors.push('Ships and trains should stand still while the game is paused: ' + JSON.stringify(pace));
    if (was3d) await page.click('#map-3d');
  }
  // Sound (14r): the clicks so far have started it; what life on the map draws is what is heard (but never
  // ships, ports, works or building sites: the owner found them too distracting), the world falls silent while paused, the mute is remembered, and Settings has the volumes.
  {
    const snd = await page.evaluate(async () => {
      const A = GameAudio, out = { ctx: !!A.ctx && A.ctx.state === 'running', btn: !!document.getElementById('sound-btn'), music: !!A.bus('music') };
      for (let i = 0; i < 5; i++) MapLife.draw(MapLife.clock, MapLife.active());
      const sc = audioSceneOf(MapLife.hits, A.view());
      out.kinds = Object.keys(sc.src);
      out.trains = MapLife.hits.some(h => h.kind === 'trade' && !h.sea && h.vh && h.vh.leg !== 'port' && h.vh.leg !== 'sea') === !!((sc.src.train || []).length + (sc.src.wagon || []).length);
      const wasMuted = A.state.muted;
      A.setMuted(true); out.saved = JSON.parse(localStorage.getItem('twaisb-audio-v1')).muted === true; A.setMuted(wasMuted); await A.ctx.resume();
      const speed = App.speed; App.setSpeed(2); out.runLive = A.isLive(); App.setSpeed(0); out.pausedLive = A.isLive();
      // Paused, the map's and the mood's buses fade to nothing.
      { A.tick(); await new Promise(r => setTimeout(r, 1600)); out.pausedGain = Math.max(A.buses.map.gain.value, A.buses.mood.gain.value); }
      App.setSpeed(speed);
      UI.showSettingsModal();
      out.sliders = [...document.querySelectorAll('[data-audio-vol]')].map(r => r.dataset.audioVol).join(',');
      UI.closeAllModals();
      return out;
    });
    if (!snd.ctx || !snd.btn || !snd.music) errors.push('Sound should start (running) on the first click, with a mute button on the map and a music bus: ' + JSON.stringify(snd));
    if (snd.kinds.some(k => ['works', 'site', 'ship', 'port'].includes(k))) errors.push('Ships, ports, works and building sites should be silent: ' + snd.kinds.join(','));
    if (!snd.trains) errors.push('Trains and wagons on screen, and only those, should be heard: ' + JSON.stringify(snd));
    if (!snd.saved) errors.push('The mute should be remembered');
    if (snd.pausedLive !== false || snd.runLive !== true || !(snd.pausedGain < 0.02)) errors.push('The world should be heard while the game runs and fall silent while paused: ' + JSON.stringify(snd));
    if (snd.sliders !== 'master,map,mood,ui,music') errors.push('Settings should have the sound volumes: ' + snd.sliders);
  }
  // Life on the 3D tabletop: zoomed in, the same trade lanes drive the ships and goods trains, the same works
  // smoke and the same building sites rise, as instanced models; zoomed out to the paper atlas it is all ink.
  if (await page.evaluate(() => !!(App.map3d && App.map3d.active && App.map3d.life))) {
    const life3d = await page.evaluate(() => {
      const m = App.map3d, g = App.game, snap = MapLife.snap, cam = Object.assign({}, m.goal), style = m.styleMode;
      const p = g.world.provinces[g.countries[g.player].capital];
      const step = () => { m.placeCamera(m.cam); MapLife.frame3d(performance.now()); return m.updateLife(performance.now()); };
      const n = k => m.life[k].mesh.geometry.instanceCount;
      m.setStyleMode('relief');
      m.goal.tx = p.lx; m.goal.tz = p.ly; m.goal.d = 40; m.cam = Object.assign({}, m.goal);
      for (let i = 0; i < 40; i++) step();
      const near = { ships: n('ships'), trains: n('locos'), cars: n('cars'), wagons: n('wagons'), smoke: m.smokeMesh.geometry.instanceCount, sites: n('scaffolds'),
        works: m.life.works.size, relief: MapLife.relief, vehicles: MapLife.vehicles(g, MapLife.time(performance.now())).length };
      near.kinds = [...new Set(MapLife.hits.map(h => h.kind))];
      // Paused, the ships and trains stand still however long the frames run.
      const speed = App.speed; App.speed = 0;
      const pose = () => ['ships', 'locos', 'wagons'].map(k => Array.from(m.life[k].posArr.slice(0, 4 * n(k))).concat(Array.from(m.life[k].scArr.slice(0, n(k)))).map(v => v.toFixed(4)).join(',')).join('|');
      step(); const pose0 = pose(); const w0 = performance.now(); while (performance.now() - w0 < 120) { /* wall time passes */ }
      step(); const still3d = pose() === pose0;
      App.speed = speed;
      MapLife.setLayer('trade', false); step();
      const tradeOff = n('ships') + n('locos') + n('wagons'); MapLife.setLayer('trade', true);
      MapLife.toggle(false); const offAll = step(); MapLife.toggle(true);
      m.setStyleMode('paper'); step();
      const paper = { relief: MapLife.relief, kinds: [...new Set(MapLife.hits.map(h => h.kind))] };
      m.setStyleMode(style); Object.assign(m.goal, cam); m.cam = Object.assign({}, cam); m.dirty = true;
      return { near, tradeOff, offAll, paper, still3d, sites: Object.keys(snap.sites).length };
    });
    const nr = life3d.near;
    if (!(nr.ships + nr.trains > 0) || nr.ships + nr.trains + nr.wagons !== nr.vehicles) errors.push('The 3D map should carry every shipment on the trade lanes (ships, trains, wagons): ' + JSON.stringify(nr));
    if (nr.cars !== nr.trains * 2) errors.push('Each 3D goods train should pull two wagons: ' + JSON.stringify(nr));
    if (!nr.works || !nr.smoke) errors.push('The 3D map should smoke at the industrial centres: ' + JSON.stringify(nr));
    if (life3d.sites && !nr.sites) errors.push('The 3D map should show building sites: ' + JSON.stringify(nr));
    if (nr.relief < 0.99 || nr.kinds.indexOf('trade') < 0) errors.push('Ships and trains on the 3D map should say what they are when hovered: ' + JSON.stringify(nr));
    if (!life3d.still3d) errors.push('Ships and trains on the 3D map should stand still while the game is paused');
    if (life3d.tradeOff) errors.push('The 3D map still draws ships or trains with the trade layer off');
    if (life3d.offAll) errors.push('The 3D map still draws life with it turned off: ' + life3d.offAll);
    if (life3d.paper.relief > 0.01 || life3d.paper.kinds.indexOf('trade') < 0) errors.push('Zoomed out to the paper atlas, the 3D map should draw life in ink: ' + JSON.stringify(life3d.paper));
  }
  // Visual rework: national coat of arms on Nation tab, and 3x3 constitution matrix on the Legislature page.
  await openTab('overview');
  if (!(await page.$('#tab-body .nh-coa .coa'))) errors.push('Nation overview header should render the national coat of arms');
  // Manpower from the pops: the Army figure says how many serve, how many are wanted and where recruits come from.
  const armyTip = await page.evaluate(() => { const row = [...document.querySelectorAll('#tab-body .kv')].find(k => /^Army/.test(k.textContent)); return row ? row.getAttribute('title') || '' : null; });
  if (!armyTip || !/enlisted/.test(armyTip) || !/Recruits come first from the jobless/.test(armyTip)) errors.push('The Army figure should explain the men serving and where recruits come from: ' + JSON.stringify(armyTip));
  await page.evaluate(() => { UI.tab = 'legislature'; UI.renderTab(); });
  const constCells = await page.$$eval('#tab-body .const-grid .const-cell', els => els.length);
  if (constCells < 9) errors.push('The Legislature page should render the 9-cell constitution visual matrix: ' + constCells);
  // The Politics page keeps a pointer to the Constitution on the Legislature page.
  await openTab('politics');
  if (!(await page.$('#tab-body [data-act="tab"][data-tab="legislature"]'))) errors.push('The Politics page should point to the Constitution on the Legislature page');
  // The politics screen: a window with every law as a ladder, one option ticked in each, and a law to weigh on a click.
  await page.click('#tab-body [data-act="govscreen"]'); await drain();
  const gsLadders = await page.$$eval('.ws-win .gs-ladder', els => els.map(e => e.querySelectorAll('.gs-rung.cur').length));
  if (gsLadders.length !== await page.evaluate(() => LAW_KEYS.length) || gsLadders.some(n => n !== 1)) errors.push('The politics screen should show every law with exactly one option in force: ' + gsLadders.join(','));
  {
    const inked = await page.evaluate(async () => {
      const g = App.game, c = g.countries[g.player];
      InkFx.watch(g);
      const cat = LAW_KEYS.find(k => Object.keys(LAW_CATS[k].opts).length > 1), was = c.laws[cat];
      c.laws[cat] = Object.keys(LAW_CATS[cat].opts).find(o => o !== was);
      UI.refresh();
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const el = document.querySelector(`.ws-win .gs-rung.cur.ink-fresh[data-cat="${cat}"]`);
      c.laws[cat] = was; InkFx.watch(g); UI.refresh();
      return !!el;
    });
    if (!inked) errors.push('A law just passed should be inked in on the politics screen');
  }
  await page.click('.ws-win .gs-rung:not(.cur) >> nth=0'); await drain();
  if (!(await page.$('.ws-win .gs-drawer [data-act="propose"]'))) errors.push('Clicking an option on the politics screen should open it with a Propose button');
  // Social-reform laws (step 1): their own group, and weighing one says what it would cost.
  if (!(await page.evaluate(() => [...document.querySelectorAll('.ws-win .gs-group-title')].some(e => e.textContent === 'Social reforms')))) errors.push('The politics screen should have a Social reforms group');
  await page.click('.ws-win .gs-rung[data-cat="pensions"]:not(.cur) >> nth=0'); await drain();
  const penOut = await page.$eval('.ws-win .gs-drawer', e => e.textContent).catch(() => '');
  if (!/of GDP/.test(penOut)) errors.push('Weighing a pensions law should say what the pensions would cost: ' + penOut.slice(0, 200));
  for (const k of ['movements', 'groups', 'laws']) { await page.click(`.ws-win [data-act="gstab"][data-k="${k}"]`); await drain(); }
  await page.evaluate(() => { const w = Workspace.prefs.windows.find(x => x.tab === 'govscreen'); if (w) Workspace.closeWindow(w.id); });
  // The economy screen: a tile for every kind of building, every good on the Goods tab, and the classes.
  await openTab('economy');
  await page.click('#tab-body [data-act="econscreen"]'); await drain();
  if ((await page.$$('.ws-win .es-chart svg.chart')).length < 4) errors.push('The economy screen should open on its overview of charts');
  await page.click('.ws-win [data-act="estab"][data-k="industry"]'); await drain();
  const esTiles = await page.$$eval('.ws-win .es-tile', els => els.length), nB = await page.evaluate(() => BUILDING_KEYS.length);
  if (esTiles !== nB) errors.push(`The economy screen should show a tile for each of the ${nB} kinds of building: ` + esTiles);
  const esIcons = await page.$$eval('.ws-win .es-tile .bicon', els => els.length);
  if (esIcons !== nB) errors.push(`Each building's tile should carry its icon: ${esIcons} of ${nB}`);
  await page.click('.ws-win [data-act="estab"][data-k="goods"]'); await drain();
  const esGoods = await page.$$eval('.ws-win .es-tile', els => els.length), nG = await page.evaluate(() => GOOD_KEYS.length);
  if (esGoods !== nG) errors.push(`The economy screen's Goods tab should show all ${nG} goods: ` + esGoods);
  await page.click('.ws-win [data-act="estab"][data-k="classes"]'); await drain();
  await page.evaluate(() => { UI.es = null; const w = Workspace.prefs.windows.find(x => x.tab === 'econscreen'); if (w) Workspace.closeWindow(w.id); });
  // The journal of national goals: a window opened from the Politics page, with a card for each open goal
  // (one is made here, as the simulation would offer it), and the outliner lists it.
  await page.evaluate(() => { const g = App.game, c = g.countries[g.player]; newGoal(g, c, 'literacy', true); newGoal(g, c, 'rails', true); UI.renderOutliner(); });
  await openTab('politics');
  await page.click('#tab-body [data-act="journal"]'); await drain();
  if (!(await page.$('.ws-win .jr .jr-card .jr-bar'))) errors.push('The journal window should show a card with a progress bar for each open goal');
  // Ambitions (14k): marked as such, and a goal shows the rung it leads to.
  if (!(await page.$('.ws-win .jr .jr-pl.amb'))) errors.push('The journal window should mark an ambition');
  if (!(await page.$('.ws-win .jr .jr-next'))) errors.push('A goal should show the rung it leads to');
  if (!(await page.$('#outliner [data-ol-tab="journal"]'))) errors.push('The outliner should list the open national goals');
  await page.evaluate(() => { const w = Workspace.prefs.windows.find(x => x.tab === 'journal'); if (w) Workspace.closeWindow(w.id); });
  await page.click('#outliner [data-ol-tab="journal"]').catch(() => {}); await drain();
  if (!(await page.$('.ws-win .jr'))) errors.push('Clicking a goal in the outliner should open the journal window');
  await page.evaluate(() => { const w = Workspace.prefs.windows.find(x => x.tab === 'journal'); if (w) Workspace.closeWindow(w.id); });
  // The trade screen: its overview, a tile for every good, a good's partners on a click, and the partners.
  await openTab('trade');
  await page.click('#tab-body [data-act="tradescreen"]'); await drain();
  if (!(await page.$('.ws-win .es-chart svg.chart'))) errors.push('The trade screen should open on its overview with the balance chart');
  await page.click('.ws-win [data-act="tstab"][data-k="goods"]'); await drain();
  const tsGoods = await page.$$eval('.ws-win .es-tile', els => els.length), nG2 = await page.evaluate(() => GOOD_KEYS.length);
  if (tsGoods !== nG2) errors.push(`The trade screen's Goods tab should show all ${nG2} goods: ` + tsGoods);
  const tsIcons = await page.$$eval('.ws-win .es-tile .gicon', els => els.length);
  if (tsIcons !== nG2) errors.push(`Each good's tile should carry its icon: ${tsIcons} of ${nG2}`);
  await page.click('.ws-win .es-tile [data-act="tsgood"] >> nth=0'); await drain();
  if (!(await page.$('.ws-win .gs-drawer'))) errors.push('Clicking a good on the trade screen should show where it comes from and goes');
  await page.click('.ws-win [data-act="tstab"][data-k="partners"]'); await drain();
  // Our merchant fleet (14o step 3): the box is on the Partners tab, and where we have a port the state line can
  // commission a ship, which goes on the stocks.
  {
    const box = await page.evaluate(() => [...document.querySelectorAll('.ws-win .gs-box .gs-sub')].some(e => e.textContent === 'Our merchant fleet'));
    if (!box) errors.push('The trade screen\'s Partners tab should show our merchant fleet');
    const btn = await page.$('.ws-win [data-act="ordership"]');
    if (btn) {
      const before = await page.evaluate(() => App.game.countries[App.game.player].econ.fleet.yard.length);
      await btn.click(); await drain(); await settle();
      const after = await page.evaluate(() => App.game.countries[App.game.player].econ.fleet.yard.length);
      if (!(after > before) && !(await page.evaluate(() => /slipways are full|cannot pay/.test(document.body.textContent)))) errors.push('Commissioning a ship should lay one down: ' + [before, after]);
    }
  }
  // Big moments (js/vignettes.js): a record of the player's in the chronicle plays a vignette with the real
  // words, over the game without stopping it (no dialog opens for it), and a click skips it.
  {
    await page.evaluate(() => { const g = App.game, C = g.countries[g.player], p = g.world.provinces[C.capital]; Vignettes.check(g); chronicle(g, 'famine', [C.id], 0.5, { cause: 'drought', province: p.name }, [p.id]); UI.processPending(); });
    await page.waitForTimeout(300);
    const vg = await page.evaluate(() => { const v = document.querySelector('.vignette'); return v ? { title: v.querySelector('.vg-title').textContent, lines: v.querySelectorAll('.vg-line').length, flag: !!v.querySelector('.vg-flag svg'), modal: UI.modalOpen() } : null; });
    if (!vg || !/^Famine in /.test(vg.title) || vg.lines < 2 || !vg.flag || vg.modal) errors.push('A famine should play its vignette, named and with its numbers, without opening a dialog: ' + JSON.stringify(vg));
    await page.click('.vignette').catch(() => {});
    await page.waitForTimeout(600);
    if (await page.$('.vignette')) errors.push('A click should skip the vignette');
    // Two moments in one month play one after the other, never two at once, even when the interface checks
    // for news in the gap between them; and each closes.
    await page.waitForTimeout(500);
    await page.evaluate(() => { const g = App.game, C = g.countries[g.player], p = g.world.provinces[C.capital];
      chronicle(g, 'firstRailway', [C.id], 0.4, { prov: p.name }, [p.id]); chronicle(g, 'succession', [C.id], 0.4, { died: 'Old Ruler', age: 70, leader: C.leader.name, gov: C.gov }); UI.processPending(); });
    let most = 0, seen = 0;
    for (let k = 0; k < 4; k++) {
      await page.waitForTimeout(250);
      const n = await page.evaluate(() => document.querySelectorAll('.vignette:not(.off)').length);
      most = Math.max(most, n); if (n) seen++;
      await page.click('.vignette:not(.off)').catch(() => {});
      for (let j = 0; j < 4; j++) { await page.evaluate(() => UI.processPending()); await page.waitForTimeout(60); }
      most = Math.max(most, await page.evaluate(() => document.querySelectorAll('.vignette:not(.off)').length));
    }
    await page.waitForTimeout(800);
    const left = await page.evaluate(() => document.querySelectorAll('.vignette').length);
    if (most !== 1 || seen < 2 || left) errors.push(`Two moments should play one at a time and both close: at most ${most} at once, ${seen} seen, ${left} left over`);
  }
  // How our goods travel (real freight): each lane's way, distance, days and carriage.
  const freightRows = await page.$$eval('.ws-win .ts-freight tr', els => els.map(e => e.textContent));
  if (!freightRows.length || freightRows.some(t => /undefined|NaN/.test(t))) errors.push('The trade screen\'s partners should say how our goods travel: ' + freightRows.slice(0, 3).join(' | '));
  // Embargoes (embargo.js): one declared from the interface shows on the trade screen with its Lift button.
  {
    const r = await page.evaluate(() => { const g = App.game, t = g.countries.find(c => c.alive && c.id !== g.player && !atWarWith(g, g.player, c.id)); return t ? performTradeAction(g, 'embargo', t.id, 'steel') : null; });
    await page.evaluate(() => App.afterAction()); await drain();
    await page.click('.ws-win [data-act="tstab"][data-k="overview"]').catch(() => {}); await drain();
    const box = await page.$eval('.ws-win [data-card="ts-embargo"]', e => ({ text: e.textContent, lift: !!e.querySelector('[data-act="tradeact"][data-id="lift"]') })).catch(() => null);
    if (!r || !r.ok || !box || !box.lift || /undefined|NaN/.test(box.text)) errors.push('An embargo should show on the trade screen with its Lift button: ' + JSON.stringify({ r, box }));
    await page.click('.ws-win [data-card="ts-embargo"] [data-act="tradeact"][data-id="lift"]').catch(() => {}); await drain();
    if (await page.evaluate(() => (App.game.embargoes || []).some(e => e.by === App.game.player))) errors.push('Lift should end our embargo');
  }
  await page.evaluate(() => { UI.ts = null; const w = Workspace.prefs.windows.find(x => x.tab === 'tradescreen'); if (w) Workspace.closeWindow(w.id); });
  // The people screen: the talk of the country, a household card for each class, the wants, the provinces.
  await openTab('pops');
  await page.click('#tab-body [data-act="peoplescreen"]'); await drain();
  if (!(await page.$('.ws-win .ps-voices li'))) errors.push('The people screen should tell the talk of the country');
  // It opens on the families to follow (households.js): four of ours, each with a story.
  const psFams = await page.$$eval('.ws-win .ps-fam', els => els.map(e => e.textContent));
  if (psFams.length < 3 || psFams.some(t => /undefined|NaN/.test(t))) errors.push('The people screen should open on our families to follow: ' + psFams.length + ' ' + psFams.filter(t => /undefined|NaN/.test(t)).slice(0, 1).join(''));
  if (!(await page.$('.ws-win .ps-fam .ps-story li'))) errors.push('Each family to follow should have a story');
  await page.click('.ws-win [data-act="pstab"][data-k="families"]'); await drain();
  const psCards = await page.$$eval('.ws-win .ps-card', els => els.length);
  if (psCards < 4) errors.push('The people screen should show a household card for each class: ' + psCards);
  await page.click('.ws-win [data-act="pstab"][data-k="wants"]'); await drain();
  if (!(await page.$('.ws-win .ps-want'))) errors.push('The people screen should list what the people want');
  await page.click('.ws-win [data-act="pstab"][data-k="places"]'); await drain();
  const psRows = await page.$$eval('.ws-win .ps-places tr.click', els => els.length), nP = await page.evaluate(() => App.game.world.provinces.filter(p => p.owner === App.game.player && p.pops).length);
  if (psRows !== nP) errors.push(`The people screen should list all ${nP} of our provinces: ` + psRows);
  await page.click('.ws-win .ps-places tr.click >> nth=0'); await drain();
  if (await page.evaluate(() => UI.selProv) == null) errors.push('Clicking a province on the people screen should select it');
  await page.click('.ws-win [data-act="pstab"][data-k="peoples"]'); await drain();
  // The church and the schools (faith.js): who teaches the children, and the church's books.
  await page.click('.ws-win [data-act="pstab"][data-k="schools"]'); await drain();
  const schoolText = await page.$eval('.ws-win .gs-right', e => e.textContent).catch(() => '');
  if (!/Who teaches the children/.test(schoolText) || !/Tithes/.test(schoolText) || /undefined|NaN/.test(schoolText)) errors.push('The people screen\'s church and schools tab should show who teaches the children and the church\'s tithes: ' + schoolText.slice(0, 200));
  await page.evaluate(() => { UI.ps = null; UI.selProv = null; if (typeof MapSide !== 'undefined') MapSide.close(); const w = Workspace.prefs.windows.find(x => x.tab === 'peoplescreen'); if (w) Workspace.closeWindow(w.id); });
  // Refugees: the Peoples card shows the border buttons, and choosing one sets the player's stance.
  await openTab('pops');
  if ((await page.$$('#tab-body [data-act="refstance"]')).length !== 4) errors.push('The Peoples card should offer four refugee border choices');
  else {
    await page.click('#tab-body [data-act="refstance"][data-s="close"]'); await drain();
    const st = await page.evaluate(() => App.game.countries[App.game.player].refugeeStance);
    if (st !== 'close') errors.push('Choosing to close the border should set the stance: ' + st);
    await page.click('#tab-body [data-act="refstance"][data-s="auto"]'); await drain();
  }
  // Refugee aid: appeal, terms on the aid we get, give, money or goods (three choices each) and terms on the aid
  // we give (two); choosing one sets it, and it can be put back.
  const aidBtns = await page.$$eval('#tab-body [data-act="refaid"]', els => els.reduce((o, e) => { o[e.dataset.k] = (o[e.dataset.k] || 0) + 1; return o; }, {}));
  if (aidBtns.refAppeal !== 3 || aidBtns.refGive !== 3 || aidBtns.refTermsOk !== 3 || aidBtns.refAidKind !== 3 || aidBtns.refTerms !== 2) errors.push('The Peoples card should offer the refugee aid choices (appeal, terms we take, give, money or goods, terms we ask): ' + JSON.stringify(aidBtns));
  else {
    await page.click('#tab-body [data-act="refaid"][data-k="refAppeal"][data-v="0"]'); await drain();
    const ap = await page.evaluate(() => App.game.countries[App.game.player].refAppeal);
    if (ap !== false) errors.push('Choosing never to appeal for refugee aid should set it: ' + ap);
    await page.click('#tab-body [data-act="refaid"][data-k="refAppeal"][data-v="auto"]'); await drain();
    await page.click('#tab-body [data-act="refaid"][data-k="refAidKind"][data-v="goods"]'); await drain();
    const kind = await page.evaluate(() => App.game.countries[App.game.player].refAidKind);
    if (kind !== 'goods') errors.push('Choosing to give grain and clothing should set it: ' + kind);
    await page.click('#tab-body [data-act="refaid"][data-k="refAidKind"][data-v="auto"]'); await drain();
    await page.click('#tab-body [data-act="refaid"][data-k="refTerms"][data-v="0"]'); await drain();
    const strings = await page.evaluate(() => App.game.countries[App.game.player].refTerms);
    if (strings !== false) errors.push('Choosing to give without strings should set it: ' + strings);
    await page.click('#tab-body [data-act="refaid"][data-k="refTerms"][data-v="auto"]'); await drain();
    const back = await page.evaluate(() => { const c = App.game.countries[App.game.player]; return [c.refAppeal, c.refAidKind, c.refTerms]; });
    if (back.some(v => v != null)) errors.push('The refugee aid choices should go back to "by our politics": ' + JSON.stringify(back));
  }
  // Who gains, who loses: moving the tax slider shows the interest groups' stakes, and the sliders can be put back.
  await openTab('economy');
  // Pie charts: revenue and spending at least, with a legend; a click on a slice says what is behind it.
  const pies = await page.$$eval('#tab-body .pie', els => els.map(e => ({ id: e.dataset.pie, slices: e.querySelectorAll('.pie-slice').length, rows: e.querySelectorAll('.pie-row').length })));
  if (!pies.some(p => p.id === 'revenue') || !pies.some(p => p.id === 'spending') || pies.some(p => !p.slices || p.slices !== p.rows)) errors.push('The Economy tab should show revenue and spending charts with a legend row per slice: ' + JSON.stringify(pies));
  else {
    await page.click('.pie[data-pie="spending"] .pie-slice >> nth=0');
    const det = await page.$eval('.pie[data-pie="spending"] .pie-detail', el => el.textContent);
    if (!/\(\d+%\)/.test(det)) errors.push('Clicking a slice should show what is behind it: ' + det);
  }
  await page.screenshot({ path: process.env.PIE_SHOT || '/dev/null', fullPage: false }).catch(() => {});
  if (!(await page.$('#tab-body .econ-pulse .mflow-svg'))) errors.push('The Economy tab should render the Business Cycle & Money Flow diagram');
  await openTab('pops');
  if (!(await page.$('#tab-body .pops-vis .sol-chart'))) errors.push('The Pops tab should render the Living Standard vs. Expectation chart');
  await openTab('economy');
  // Wage bargaining (economy.js): the bargained share of value added and its causes are shown.
  const barg = await page.evaluate(() => { const row = [...document.querySelectorAll('#tab-body .kv')].find(k => /Wages' share of value added/.test(k.textContent)); return row ? { text: row.textContent, tip: row.getAttribute('title') || '' } : null; });
  if (!barg || !/bargained/.test(barg.text) || !/labor law/.test(barg.tip)) errors.push('The Economy tab should show wages\' bargained share of value added and its causes: ' + JSON.stringify(barg));
  // Social-reform laws (step 1): a pensions law puts a floor under the welfare slider, and the slider says so.
  const floorNote = await page.evaluate(() => { const c = App.game.countries[App.game.player]; c.laws.pensions = 'state'; c.econ.pensionFloor = Math.max(c.econ.pensionFloor || 0, 1); UI.renderTab(); const el = document.querySelector('#tab-body [data-floor="welfare"]'); return el ? el.textContent : null; });
  if (!floorNote || !/Floor set by law/.test(floorNote)) errors.push('The welfare slider should show the floor the pensions law sets: ' + JSON.stringify(floorNote));
  // Step 2: the schooling and health-care laws put floors under education and health.
  const eduNote = await page.evaluate(() => { const c = App.game.countries[App.game.player]; c.laws.schooling = 'secondary'; c.laws.healthcare = 'public'; UI.renderTab(); const e = document.querySelector('#tab-body [data-floor="education"]'), h = document.querySelector('#tab-body [data-floor="health"]'); return [e && e.textContent, h && h.textContent]; });
  if (!eduNote[0] || !/universal secondary school/.test(eduNote[0]) || !eduNote[1] || !/public health service/.test(eduNote[1])) errors.push('The education and health sliders should show the floors the schooling and health-care laws set: ' + JSON.stringify(eduNote));
  // The jobless stay jobless (4c, step 1): who is out of work, where, and where they go.
  const jobless = await page.evaluate(() => { const row = [...document.querySelectorAll('#tab-body .kv')].find(k => /^Out of work/.test(k.textContent)); return row ? { text: row.textContent, tip: row.getAttribute('title') || '' } : null; });
  if (!jobless || !/Laborers: .* out of work/.test(jobless.tip) || !/back to farming/.test(jobless.tip)) errors.push('The Economy tab should show who is out of work and where they go: ' + JSON.stringify(jobless));
  const pw = await page.evaluate(() => {
    const el = document.querySelector('input[data-policy="tax"]'), c = App.game.countries[App.game.player], tax0 = c.policy.tax;
    if (!el) return { err: 'no tax slider' };
    // Toward the middle: a 10-point rise from a moderate tax, a 10-point cut from a high one (where business's
    // loyalty target may already sit at its floor, so a further rise moves nothing).
    el.value = String(tax0 > 0.4 ? tax0 - 0.1 : tax0 + 0.1); el.dispatchEvent(new Event('input', { bubbles: true }));
    const text = (document.querySelector('#policy-winners') || {}).textContent || '';
    const back = document.querySelector('[data-act="policyreset"]'); if (back) back.click();
    return { text, reset: Math.abs(c.policy.tax - tax0) < 1e-9 };
  });
  if (!pw.err && !/Take-home income at once/.test(pw.text)) errors.push('Who gains, who loses did not show what each class takes home after the tax change: ' + pw.text.slice(0, 200));
  if (pw.err || !/Business/.test(pw.text) || !/heading for/.test(pw.text)) errors.push('Who gains, who loses did not show the tax change\'s stakes: ' + (pw.err || pw.text.slice(0, 160)));
  if (!pw.reset) errors.push('"Put the sliders back" did not restore the tax rate');
  // A tariff change: dearer imports for each class against shelter for home producers.
  const tw = await page.evaluate(() => {
    const g = App.game, c = g.countries[g.player], el = document.querySelector('input[data-policy="tariff"]'), t0 = c.policy.tariff;
    if (!el || el.disabled) return { skip: true };
    el.value = String(Math.min(0.5, t0 + 0.1)); el.dispatchEvent(new Event('input', { bubbles: true }));
    const text = (document.querySelector('#policy-winners') || {}).textContent || '';
    const back = document.querySelector('[data-act="policyreset"]'); if (back) back.click();
    return { text, expected: !!tariffWinners(g, c, Object.assign({}, c.policy), Object.assign({}, c.policy, { tariff: Math.min(0.5, t0 + 0.1) })) };
  });
  if (!tw.skip && tw.expected && !/The tariff up:/.test(tw.text)) errors.push('Who gains, who loses did not show what a tariff rise does to buyers and home producers: ' + tw.text.slice(0, 200));
  // What actually happened: a month after the sliders move, the Policy card says what has changed since.
  const since = await page.evaluate(() => {
    const g = App.game, c = g.countries[g.player], tax0 = c.policy.tax;
    const el = document.querySelector('input[data-policy="tax"]');
    if (!el) return { err: 'no tax slider' };
    el.value = String(tax0 > 0.4 ? tax0 - 0.05 : tax0 + 0.05); el.dispatchEvent(new Event('input', { bubbles: true }));
    // The month runs on the page here: the worker stands aside for it, or the AI's own choices in that month
    // (a referendum) would reach it as the player's commands and give other answers there.
    const host = typeof SimHost !== 'undefined' ? SimHost : null;
    if (host) host.pause();
    try { tick(g); } finally { if (host) host.resume(); }
    g.pending.length = 0; UI.tab = 'economy'; UI.renderTab();
    const text = (document.querySelector('#tab-body') || {}).textContent || '';
    c.policy.tax = tax0; c.policyChoice = null; c.budgetDraft = null; UI.renderTab();
    return { text: (text.match(/What actually happened[^]*?doing/) || [''])[0] };
  });
  if (since.err || !/What actually happened/.test(since.text) || !/income tax/.test(since.text)) errors.push('A month after the tax slider moved, the Policy card did not say what actually happened: ' + (since.err || since.text.slice(0, 200)));
  // The Legislature page: the chamber named for the regime, who decides, and every bill before the house.
  const leg = await page.evaluate(() => {
    UI.tab = 'legislature'; UI.renderTab();
    const c = App.game.countries[App.game.player], text = (document.querySelector('#tab-body') || {}).textContent || '';
    return { text, name: UI.chamberName(c), group: tabGroupOf('legislature')[0] };
  });
  if (leg.group !== 'politics' || !leg.text.includes(leg.name) || !/Bills before/.test(leg.text) || !/Budget bill/.test(leg.text)) errors.push('The Legislature page did not show its chamber and the bills before it: ' + leg.text.slice(0, 200));
  // ... and a reform can be proposed from it: pick a law, propose an alternative, and it is before the house.
  const legReform = await page.evaluate(() => {
    const c = App.game.countries[App.game.player], had = c.reform;
    if (had) return { skip: true };
    UI.tab = 'legislature'; UI.renderTab();
    const tile = document.querySelector('#tab-body [data-act="lawpick"][data-cat]'); if (!tile) return { err: 'no law tile' };
    tile.click(); UI.tab = 'legislature'; UI.renderTab();
    const btn = document.querySelector('#tab-body [data-act="propose"]:not([disabled])'); if (!btn) return { err: 'no propose button' };
    btn.click();
    const ok = !!c.reform; UI.tab = 'legislature'; UI.renderTab();
    const shown = /Bill under debate/.test((document.querySelector('#tab-body') || {}).textContent || '');
    // In a parliament, the reform card shows each party's vote (and a promise beside a party against that would take one).
    const free = GOVS[c.gov].elections === 'free' && c.lastElection && !c.lastElection.sham;
    const votes = free ? lawVoters(App.game, c, c.reform.cat, c.reform.opt) : [];
    const card = document.querySelector('#tab-body .law-voters');
    const rows = card ? [...card.querySelectorAll('.kv')].filter(r => /seats/.test(r.textContent)).length : 0;
    const promiseOk = !free || votes.every(v => v.yes || lawPromiseRefusal(App.game, c, v) || !lawPromiseTerm(App.game, c, v)) || !!(card && card.querySelector('[data-act="lawact"][data-a="promise"]'));
    lawAction(App.game, 'abandon'); UI.lawPick = null; UI.renderTab();
    return { ok, shown, free, parties: votes.length, rows, promiseOk };
  });
  if (!legReform.skip && (legReform.err || !legReform.ok || !legReform.shown)) errors.push('A reform could not be proposed from the Legislature: ' + JSON.stringify(legReform));
  if (!legReform.skip && legReform.free && (legReform.rows !== legReform.parties || !legReform.promiseOk)) errors.push('The reform card should show each party\'s vote and the promises on offer: ' + JSON.stringify(legReform));
  // The minimum wage (4c, step 4): its reform card shows who the floor would lift, and the Economy tab shows the law in force.
  const minW = await page.evaluate(() => {
    const c = App.game.countries[App.game.player];
    UI.tab = 'legislature'; UI.lawPick = { cat: 'minWage' }; UI.renderTab();
    const card = (document.querySelector('#tab-body .law-drawer') || {}).textContent || '';
    UI.lawPick = null; UI.tab = 'economy'; UI.renderTab();
    const econ = (document.querySelector('#tab-body') || {}).textContent || '';
    return { card: card.slice(0, 600), drawer: /Minimum wage/.test(card), lowest: /The lowest-paid/.test(card), econ: /Minimum wage/.test(econ), hasAvg: c.econ.wageAvg > 0 };
  });
  if (!minW.drawer || (minW.hasAvg && !minW.lowest) || !minW.econ) errors.push('The minimum wage is not shown on its reform card or the Economy tab: ' + JSON.stringify(minW));
  // The budget bill: a big move of a slider is drafted, shown with who backs it, and put to the vote.
  const bill = await page.evaluate(() => {
    const g = App.game, c = g.countries[g.player], p0 = Object.assign({}, c.policy), em = c.emergency;
    c.emergency = false; c.budgetDraft = null; c.budgetBill = null; UI.tab = 'economy'; UI.renderTab();
    const el = document.querySelector('input[data-policy="welfare"]');
    if (!el) return { err: 'no welfare slider' };
    el.value = String(Math.min(POLICY_LIMITS.welfare.max, p0.welfare + 2)); el.dispatchEvent(new Event('input', { bubbles: true }));
    const drafted = ((document.querySelector('#budget-bill') || {}).textContent || '');
    const put = document.querySelector('[data-act="budgetact"][data-a="propose"]'); if (put) put.click();
    UI.tab = 'economy'; UI.renderTab();
    const before = ((document.querySelector('#budget-bill') || {}).textContent || '');
    budgetAction(g, 'withdraw'); budgetAction(g, 'discard'); Object.assign(c.policy, p0); c.emergency = em; c.policyChoice = null; UI.renderTab();
    return { drafted, before, put: !!put };
  });
  if (bill.err || !/drafted/.test(bill.drafted) || !bill.put || !/Force the budget through|Decree the budget/.test(bill.before)) errors.push('The budget bill did not show a drafted budget and its vote: ' + (bill.err || (bill.drafted + ' | ' + bill.before).slice(0, 300)));
  // Public works (4c, step 2): moving its slider shows the jobs it makes and the multiplier where the economy stands.
  const works = await page.evaluate(() => {
    const g = App.game, c = g.countries[g.player], p0 = Object.assign({}, c.policy);
    UI.tab = 'economy'; UI.renderTab();
    const el = document.querySelector('input[data-policy="publicWorks"]');
    if (!el) return { err: 'no public works slider' };
    el.value = '1.5'; el.dispatchEvent(new Event('input', { bubbles: true }));
    const text = (document.querySelector('#policy-winners') || {}).textContent || '';
    budgetAction(g, 'withdraw'); budgetAction(g, 'discard'); Object.assign(c.policy, p0); c.policyChoice = null; UI.renderTab();
    return { text };
  });
  if (!works.err) console.log('Public works: ' + works.text.slice(Math.max(0, works.text.indexOf('Public works 0.0 →'))).replace(/\s+/g, ' ').slice(0, 300));
  if (works.err || !/Public works 0\.0 → 1\.5% of GDP/.test(works.text) || !/raises output by about/.test(works.text)) errors.push('Public works did not show its jobs and multiplier: ' + (works.err || works.text.slice(0, 300)));
  // Who gains, who loses from money growth: a printing government's slider shows savers, wage earners and debtors.
  const mwin = await page.evaluate(() => {
    const c = App.game.countries[App.game.player], law0 = c.laws.monetary, mg0 = c.policy.moneyGrowth;
    c.laws.monetary = 'state'; UI.renderTab();
    const el = document.querySelector('input[data-policy="moneyGrowth"]');
    if (!el) { c.laws.monetary = law0; return { err: 'no money growth slider' }; }
    const idle = (document.querySelector('#money-winners') || {}).textContent || '';
    el.value = '25'; el.dispatchEvent(new Event('input', { bubbles: true }));
    const text = (document.querySelector('#money-winners') || {}).textContent || '';
    c.laws.monetary = law0; c.policy.moneyGrowth = mg0; UI.renderTab();
    return { idle, text };
  });
  if (!mwin.err) console.log('Money growth card: ' + mwin.text.replace(/\s+/g, ' ').slice(0, 400));
  if (mwin.err || !/heading for/.test(mwin.idle) || !/Savers/.test(mwin.text) || !/faster/.test(mwin.text)) errors.push('Who gains, who loses from money growth did not show: ' + (mwin.err || (mwin.idle + ' | ' + mwin.text).slice(0, 200)));
  // A banking crisis asks the player to choose: the dialog lists the three answers with their costs and stakes.
  const br = await page.evaluate(() => {
    const g = App.game, c = g.countries[g.player]; ensureCredit(c); c.laws.banking = 'regulated'; c.pc = 50;
    UI.closeAllModals(); g.pending.length = 0;
    c.econ.bankCap = c.econ.credit * 0.02; bankingCrisis(g, c, 'regulated');
    g.pending = g.pending.filter(p => p.type === 'bankRescue');
    UI.processPending();
    const modal = document.querySelector('#modal-root .modal:last-child');
    const text = modal ? modal.textContent : '', buttons = modal ? modal.querySelectorAll('.modal-foot button').length : 0;
    const fail = modal && [...modal.querySelectorAll('.modal-foot button')].find(b => /Let them fail/.test(b.textContent));
    if (fail) fail.click();
    return { text, buttons, choice: c.econ.rescue && c.econ.rescue.choice };
  });
  if (br.buttons !== 4 || !/Nationalize the banks/.test(br.text) || !/support/.test(br.text)) errors.push('The banking crisis dialog did not show its three answers: ' + br.buttons + ' ' + br.text.slice(0, 160));
  if (br.choice !== 'fail') errors.push('Choosing "Let them fail" in the banking crisis dialog did nothing: ' + br.choice);
  await drain();
  // A run on the currency: the dialog shows both answers with their winners and losers, and defending is recorded.
  const cr = await page.evaluate(() => {
    const g = App.game, c = g.countries[g.player], law0 = c.laws.monetary;
    UI.closeAllModals(); g.pending.length = 0;
    c.laws.monetary = 'gold'; c.econ.attack = { since: g.month, flight: 0, low: c.econ.reserves };
    g.pending.push({ type: 'currencyRun' }); UI.processPending();
    const modal = document.querySelector('#modal-root .modal:last-child');
    const text = modal ? modal.textContent : '', buttons = modal ? modal.querySelectorAll('.modal-foot button').length : 0;
    const def = modal && [...modal.querySelectorAll('.modal-foot button')].find(b => /Defend the parity/.test(b.textContent));
    if (def) def.click();
    const vowed = c.econ.attack && c.econ.attack.defend != null;
    c.econ.attack = null; c.laws.monetary = law0;
    return { text, buttons, vowed };
  });
  if (cr.buttons !== 3 || !/Leave the gold standard/.test(cr.text) || !/Savers and creditors/.test(cr.text)) errors.push('The currency run dialog did not show its two answers: ' + cr.buttons + ' ' + cr.text.slice(0, 160));
  if (!cr.vowed) errors.push('Choosing "Defend the parity" did not record the decision');
  await drain();
  // Tabletop theme: warm linen panel & ivory cards with light color-scheme and walnut topbar.
  const tt = await page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    return {
      scheme: cs.colorScheme,
      panel: cs.getPropertyValue('--panel').trim(),
      cardBg: getComputedStyle(document.querySelector('.card') || document.body).backgroundImage,
      topBg: getComputedStyle(document.getElementById('topbar')).backgroundImage
    };
  });
  if (!/light/i.test(tt.scheme) || !tt.panel || !tt.topBg) errors.push('Tabletop theme stylesheet did not apply: ' + JSON.stringify(tt));
  // A sovereign debt crisis: the dialog shows cut, print and default with who pays, and austerity cuts the budget.
  const dc = await page.evaluate(() => {
    const g = App.game, c = g.countries[g.player], D = ensureDebt(c), pol0 = Object.assign({}, c.policy), crisis0 = D.crisis;
    UI.closeAllModals(); g.pending.length = 0;
    D.crisis = 1; if (!(D.savers + D.banks > 0)) D.savers = (c.gdpNom || c.gdp) * 0.3;
    g.pending.push({ type: 'debtCrisis' }); UI.processPending();
    const modal = document.querySelector('#modal-root .modal:last-child');
    const text = modal ? modal.textContent : '', buttons = modal ? modal.querySelectorAll('.modal-foot button').length : 0;
    const cut = modal && [...modal.querySelectorAll('.modal-foot button')].find(b => /Cut spending/.test(b.textContent));
    const before = c.policy.welfare; if (cut) cut.click();
    const cutDone = c.policy.welfare < before || before === 0;
    // Two months on, the Economy tab says what actually happened since the cut.
    UI.closeAllModals(); const m0 = g.month; g.month += 2; UI.tab = 'economy'; UI.renderTab();
    const since = /What actually happened/.test(document.body.textContent); g.month = m0;
    Object.assign(c.policy, pol0); D.crisis = crisis0; D.answer = null;
    UI.renderTab();
    return { text, buttons, cutDone, since };
  });
  if (!dc.since) errors.push('After a crisis choice the Economy tab should say what actually happened since');
  // A balance-of-payments crisis: ration, protect or stop paying abroad.
  const pcr = await page.evaluate(() => {
    const g = App.game, c = g.countries[g.player], E = c.econ, pc0 = E.payCrisis, t0 = c.policy.tariff;
    UI.closeAllModals(); g.pending.length = 0;
    E.payCrisis = g.month; g.pending.push({ type: 'payCrisis' }); UI.processPending();
    const modal = document.querySelector('#modal-root .modal:last-child');
    const text = modal ? modal.textContent : '', buttons = modal ? modal.querySelectorAll('.modal-foot button').length : 0;
    const rat = modal && [...modal.querySelectorAll('.modal-foot button')].find(b => /Ration imports/.test(b.textContent));
    if (rat) rat.click();
    const chosen = E.payChoice && E.payChoice.key;
    E.payCrisis = pc0; E.payChoice = null; c.policy.tariff = t0; UI.closeAllModals();
    return { text, buttons, chosen };
  });
  if (pcr.buttons !== 4 || !/Raise tariffs/.test(pcr.text) || !/Stop paying our foreign debts/.test(pcr.text)) errors.push('The payments crisis dialog did not show its three answers: ' + pcr.buttons + ' ' + pcr.text.slice(0, 160));
  if (pcr.chosen !== 'ration') errors.push('Choosing to ration imports was not recorded: ' + pcr.chosen);
  if (dc.buttons !== 4 || !/Bondholders pay/.test(dc.text) || !/Print money/.test(dc.text)) errors.push('The debt crisis dialog did not show its three answers: ' + dc.buttons + ' ' + dc.text.slice(0, 160));
  if (!dc.cutDone) errors.push('Choosing spending cuts in the debt crisis dialog did not cut spending');
  await drain();
  // Put the history systems on screen: a lost war's wound, a treaty, notable people and a world war.
  await page.evaluate(() => {
    const g = App.game, c = g.countries[g.player];
    const others = g.countries.filter(x => x.alive && x.id !== c.id);
    const W = woundOf(c); W.since = g.month; W.by = [others[0].id]; W.myth = 0.5; W.humiliation = 0.3; W.armyIntact = true;
    c.revanchism = 0.45; c.treaty = { until: g.month + 100, milCap: 1.5, by: W.by.slice(), since: g.month };
    c.figures.push(makeFigure(g, c, 'writer'), makeFigure(g, c, 'inventor'));
    const war = declareWar(g, others[0].id, others[1].id);
    for (const x of others.slice(2, 6)) joinWar(g, war, x.id, 'b');
    becomeWorldWar(g, war, 3);
  });
  await drain();
  for (const t of ['leader', 'politics', 'military', 'world', 'research']) { await openTab(t); await drain(); }
  // The record of a war: the player at war shows its dead, the casualty chart and the latest battles.
  await page.evaluate(() => {
    // The strongest neighbour at peace with us, so the war cannot end in a capitulation within the four test battles.
    const g = App.game, c = g.countries[g.player];
    const n = getNeighbors(g, c.id).filter(id => !atWarWith(g, c.id, id) && g.countries[id].alive).sort((a, b) => g.countries[b].army - g.countries[a].army)[0];
    if (n == null) return;
    g.truces = {}; const w = declareWar(g, c.id, n);
    for (let i = 0; i < 4 && g.wars.includes(w); i++) fightFronts(g, w), warToll(g, w), g.month++;
    g.month -= 4;
  });
  await openTab('military'); await drain();
  const warText = await page.$eval('#tab-body', el => el.textContent);
  if (!/Our dead/.test(warText) || !/Battles\s*\d+ fought/.test(warText)) errors.push('The war card should show the dead and the battles fought: ' + warText.slice(0, 200));
  // War on the Map overlay, Military Command Screen, and Seasonal atmosphere controls.
  const wvCheck = await page.evaluate(() => {
    const g = App.game, c = g.countries[g.player];
    const nb = getNeighbors(g, c.id).find(id => g.countries[id] && g.countries[id].alive);
    if (nb != null && !atWarWith(g, c.id, nb)) declareWar(g, c.id, nb);
    UI.tab = 'military';
    UI.refresh();
    UI.drawLabels();
    const body = document.getElementById('tab-body');
    const warBtn = document.getElementById('wv-war-btn');
    const seaBtn = document.getElementById('wv-season-btn');
    const focusBtn = body && body.querySelector('.wv-focus-front');
    if (focusBtn) focusBtn.click();
    if (warBtn) { warBtn.click(); warBtn.click(); }
    if (seaBtn) { seaBtn.click(); seaBtn.click(); }
    return {
      hasWarBtn: !!warBtn,
      hasSeaBtn: !!seaBtn,
      hasGauge: !!(body && body.querySelector('.mil-gauge-track')),
      hasSupply: !!(body && body.querySelector('.mil-supply-grid')),
      hasCommander: !!(body && body.querySelector('.mil-gen-card.commander')),
      hasFrontViz: !!(body && body.querySelector('.mil-front-viz .mil-tug-svg')),
      hasFocusBtn: !!focusBtn,
    };
  });
  if (!wvCheck.hasWarBtn || !wvCheck.hasSeaBtn) errors.push('War overlay / Season buttons missing from #map-zoom: ' + JSON.stringify(wvCheck));
  if (!wvCheck.hasGauge || !wvCheck.hasSupply || !wvCheck.hasCommander || !wvCheck.hasFrontViz) errors.push('Military Command Screen visuals incomplete: ' + JSON.stringify(wvCheck));
  await openTab('politics');
  if (!(await page.$('#tab-body .pie[data-pie="clout"]'))) errors.push('The Politics tab should show interest groups by clout');
  await page.hover('[data-tip="revanchism"]');
  // Hear an interest group's price: the dialog names their bill or policy, with no political capital.
  await page.click('[data-act="price"] >> nth=0');
  const priceText = await page.$eval('.backdrop:last-child .modal', el => el.textContent).catch(() => '');
  if (!/The Price of the/.test(priceText) || !/(Put their bill forward|Their policy|ask nothing)/.test(priceText)) errors.push('The "Hear their price" dialog did not show a price: ' + priceText.slice(0, 200));
  if (/Propose \(/.test(await page.$eval('#tab-body', el => el.textContent))) errors.push('Bills should no longer show a political capital cost');
  await page.click('.backdrop:last-child .modal-foot button:has-text("Not now")');
  await drain();
  // Economic pain: each interest group lists what the economy is doing to it, by cause.
  const painShown = await page.evaluate(() => {
    const g = App.game, c = g.countries[g.player], H = c.hist.pl;
    const keep = H[H.length - 13]; H[H.length - 13] = H[H.length - 1] / 1.4;
    c._pain = economicPain(c); H[H.length - 13] = keep;
    UI.renderTab(); return document.getElementById('tab-body').textContent;
  });
  if (!/Economy: Inflation eats savings \(\d+% a year\) −?-?\d/.test(painShown)) errors.push('The Politics tab should list the economic pain each interest group carries');
  // A bill under debate can be forced: the Legislature page shows its cost and the rivals it makes.
  const billUp = await page.evaluate(() => {
    const g = App.game, c = g.countries[g.player];
    if (!c.reform) for (const cat of LAW_KEYS) { const o = Object.keys(LAW_CATS[cat].opts).find(x => x !== c.laws[cat] && !(cat === 'monetary' && x === 'gold')); if (o && proposeLaw(g, c, cat, o).ok) break; }
    UI.tab = 'legislature'; UI.renderTab(); return !!c.reform;
  });
  if (billUp) {
    const pol = await page.$eval('#tab-body', el => el.textContent);
    if (!/(Decree it|Force the vote) \(−\d+ legitimacy\)/.test(pol) || !/Forcing it costs no political capital/.test(pol)) errors.push('The bill under debate should show what forcing it costs');
    if (!/Mandate: (strong|fair|thin|weak|exhausted)/.test(pol)) errors.push('The Legislature page should show the mandate and its causes');
  }
  await page.evaluate(() => { UI.tab = 'politics'; UI.renderTab(); });
  // A price paid is a promise, listed under the Economy tab's sliders.
  const promised = await page.evaluate(() => {
    const g = App.game, c = g.countries[g.player];
    for (const f of FACTION_KEYS) { const P = interestPrices(g, c, f).find(o => o.kind === 'policy'); if (P) { payInterestPrice(g, c, f, 'policy'); return true; } }
    return false;
  });
  if (promised) {
    await openTab('economy');
    const econ = await page.$eval('#tab-body', el => el.textContent);
    if (!/Promises:/.test(econ)) errors.push('A paid price should be listed as a promise under the sliders');
    await openTab('politics');
  }
  // Workspace: Watch List pin/unpin, floating window pop-out, and per-tab card customization.
  await page.click('[data-ws-watch-toggle]');
  await page.click('input[data-ws-watch-id="inflation"]');
  await page.click('[data-ws-watch-close]');
  const wsCheck = await page.evaluate(() => ({
    pins: document.querySelectorAll('#ws-watch .ws-pin').length,
    nanPin: [...document.querySelectorAll('#ws-watch .ws-pin')].some(el => /NaN|undefined/.test(el.textContent))
  }));
  if (wsCheck.pins !== 1 || wsCheck.nanPin) errors.push('Workspace Watch List failed: ' + JSON.stringify(wsCheck));
  await page.click('[data-ws-act="popout"]');
  await page.click('[data-ws-act="customize"]');
  const wsWinOk = await page.evaluate(() => {
    const wins = document.querySelectorAll('.ws-win').length;
    const ctrls = document.querySelectorAll('#tab-body .ws-card-ctrl').length;
    return { wins, ctrls };
  });
  if (wsWinOk.wins !== 1 || wsWinOk.ctrls < 1) errors.push('Workspace floating window / card customization failed: ' + JSON.stringify(wsWinOk));
  await page.click('[data-ws-act="reset-all"]');
  await openTab('leader');
  const fig = await page.$('[data-act="figure"][data-a="patronize"]:not([disabled])');
  if (fig) { await fig.click(); await drain(); }
  for (let i = 0; i < 3; i++) { await drain(); await page.click('#btn-next'); await settle(); }
  await drain();
  await openTab('world');
  // The trade map mode: filter by a good, then hover a trade line.
  await page.click('[data-mode="trade"]');
  await page.selectOption('#trade-good', '0');
  await page.selectOption('#trade-good', '-1');
  const seg = await page.evaluate(() => {
    const wr = document.querySelector('#map-wrap').getBoundingClientRect();
    // Every point on a trade line where the map is under the cursor (a news marker can sit on one line).
    const pick = () => {
      const pts = [];
      for (const s of (UI._tradeSegs || [])) {
        for (const t of [0.5, 0.35, 0.65, 0.25, 0.75]) {
          const lx = (1 - t) * (1 - t) * s.x1 + 2 * (1 - t) * t * s.cx + t * t * s.x2;
          const ly = (1 - t) * (1 - t) * s.y1 + 2 * (1 - t) * t * s.cy + t * t * s.y2;
          // Not where life on the map has a ship, works or site drawn: its hover comes first there.
          if (lx > 20 && lx < wr.width - 20 && ly > 48 && ly < wr.height - 48 && !(typeof MapLife !== 'undefined' && MapLife.active() && MapLife.hitAt(lx, ly))) {
            const el = document.elementFromPoint(wr.left + lx, wr.top + ly);
            if (el && (el.id === 'map3d' || el.id === 'map')) { pts.push({ x: wr.left + lx, y: wr.top + ly }); break; }
          }
        }
        if (pts.length >= 8) break;
      }
      return pts;
    };
    let pts = pick();
    if (!pts.length && App.map3d && App.map3d.active) { App.map3d.resetView(true); App.map3d.placeCamera(App.map3d.cam); UI.drawLabels(); pts = pick(); }
    return pts;
  });
  if (seg && seg.length) {
    // The first of up to eight lines whose hover is not taken by a news marker or a label on top of it.
    let tipText = '';
    for (const pt of seg) { await page.mouse.move(pt.x, pt.y); tipText = await page.textContent('#map-tooltip'); if (/Trade:/.test(tipText)) break; }
    if (!/Trade:/.test(tipText)) errors.push('Hovering a trade line shows no trade tooltip: ' + tipText.slice(0, 80));
  }
  else errors.push('The trade map mode drew no trade lines.');
  // A world war thins the sea lanes and the legend says why: drawn with the world's wars as they
  // are (with a stand-in world war if none rages), then with none raging, and put back.
  {
    const r = await page.evaluate(() => {
      const g = App.game, ids = g.countries.filter(c => c.alive).map(c => c.id);
      const width = () => { UI.drawLabels(); return (UI._tradeSegs || []).reduce((s, x) => s + x.w, 0); };
      const stand = worldWarRaging(g) ? null : { id: 99999, a: [ids[0]], b: [ids[1]], world: 1, name: 'Test World War', front: [], start: g.month, dead: {} };
      if (stand) g.wars.push(stand);
      UI.renderMapModes();
      const legend = document.querySelector('#map-legend').textContent, during = width();
      const ww = g.wars.filter(w => w.world), keep = ww.map(w => w.world);
      ww.forEach(w => { w.world = 0; });
      const calm = width();
      ww.forEach((w, i) => { w.world = keep[i]; });
      if (stand) g.wars.splice(g.wars.indexOf(stand), 1);
      UI.renderMapModes(); UI.drawLabels();
      return { calm, during, legend };
    });
    if (!/Shipping is disrupted by the /.test(r.legend)) errors.push('The trade legend should say a world war disrupts shipping');
    if (r.calm > 0 && !(r.during < r.calm)) errors.push(`A world war should thin the trade lanes (${r.calm.toFixed(1)} → ${r.during.toFixed(1)})`);
  }
  // Diplomatic Web: rendered in Diplomacy & Blocs with interactive filters and expandable modal.
  await openTab('diplomacy');
  const dwInfo = await page.evaluate(() => ({
    svg: !!document.querySelector('#tab-body .dw-svg'),
    nodes: document.querySelectorAll('#tab-body .dw-node').length
  }));
  if (!dwInfo.svg || dwInfo.nodes < 1) errors.push('Diplomatic Web did not render in Diplomacy tab: ' + JSON.stringify(dwInfo));
  await openTab('blocs');
  await page.click('#tab-body [data-dw-expand]');
  const dwModalOk = await page.evaluate(() => !!document.querySelector('.modal.dw-modal .dw-svg'));
  if (!dwModalOk) errors.push('Diplomatic Web expanded modal did not open from Blocs tab');
  await page.evaluate(() => UI.closeAllModals());
  // The daily clock runs the weekly steps on their days, and each week's news comes in its week.
  // This check walks a month day by day in one go, so the simulation runs on the page for it.
  await settle();
  await page.evaluate(() => { if (typeof SimHost !== 'undefined') SimHost.pause(); });
  const clock = await page.evaluate(() => {
    const g = App.game, keep = UI.modalOpen;
    UI.modalOpen = () => false;
    try {
      App.setSpeed(0);
      UI.tab = 'economy'; UI.renderTab();
      App.step(false, true);
      const m = g.month, days = monthDays(m), weeks = [], grain = [];
      weeks.push([App.day, g.week]);
      grain.push(g.countries[g.player].econ.prices.grain);
      // Numbers that slide: the top bar's approval, stability and treasury between the monthly updates.
      const bar = () => ['approval', 'stability', 'treasury'].map(k => { const el = document.querySelector(`#tb-stats [data-tip="${k}"] b`); return el ? el.textContent.split(/ [▲▼]/)[0] : ''; }).join('|'); // the value, without the month's arrow beside it
      const shownBars = [bar()], tabFigures = [], tabFigure = () => { const el = document.querySelector('#tab-body [data-slide="reserves"]'), sl = UI.slides && UI.slides['tab:reserves']; if (!el || !sl) return ''; const v = UI.slideAt(sl, App.calIndex()); return el.textContent === UI.slideFmt.reserves(v) ? String(v) : 'text not redrawn'; };
      while (App.day < days) { App.nextDay(); weeks.push([App.day, g.week]); shownBars.push(bar()); if (![8, 15, 22].includes(App.day)) tabFigures.push(tabFigure()); if ([8, 15, 22].includes(App.day)) grain.push(g.countries[g.player].econ.prices.grain); }
      const c = g.countries[g.player];
      var slid = new Set(shownBars).size, settled = Math.round(c.approval) + '|' + Math.round(c.stability);
      const lines = g.log.filter(l => l.m === m);
      const misplaced = lines.filter(l => l.w != null && l.d != null && (l.d < [1, 8, 15, 22][l.w] || (l.w < 3 && l.d >= [1, 8, 15, 22][l.w + 1]))).length;
      return { m, month: g.month, weeks, grain, lines: lines.length, weekly: lines.filter(l => l.w > 0).length, misplaced, text: App.dateText(), slid, tabSlid: new Set(tabFigures).size, tabText: tabFigures.includes('text not redrawn'), tabHas: tabFigures.some(Boolean), last: shownBars[shownBars.length - 1], settled };
    } finally { UI.modalOpen = keep; }
  });
  const wk = Object.fromEntries(clock.weeks);
  if (clock.month !== clock.m) errors.push('The daily clock left the month early: ' + JSON.stringify(clock.weeks));
  if (!(wk[1] === 0 && wk[7] === 0 && wk[8] === 1 && wk[14] === 1 && wk[15] === 2 && wk[22] === 3 && wk[28] === 3)) errors.push('Weekly steps should fall on the 1st, 8th, 15th and 22nd: ' + JSON.stringify(clock.weeks));
  if (new Set(clock.grain).size < 3) errors.push('Prices should move from week to week: ' + clock.grain.join(', '));
  if (clock.misplaced) errors.push(clock.misplaced + ' news lines were shown outside their week');
  if (clock.tabText) errors.push('The Economy tab\'s sliding figures were not redrawn day by day');
  if (!clock.tabHas || clock.tabSlid < 2) errors.push('The Economy tab\'s weekly figures (reserves) should slide between updates: ' + clock.tabSlid + ' different values');
  if (clock.slid < 2) errors.push('The top bar should move between updates: ' + clock.slid + ' different readings in a month');
  if (!clock.last.startsWith(clock.settled + '|')) errors.push('By the end of the month the top bar should show the real values: ' + clock.last + ' vs ' + clock.settled);
  console.log(`Sliding top bar: ${clock.slid} different readings over the month, ending at ${clock.last}.`);
  console.log(`Daily clock: ${clock.lines} news lines in ${clock.text.replace(/^\d+ /, '')}, ${clock.weekly} of them from weeks 2–4; grain price by week ${clock.grain.map(x => x.toFixed(3)).join(' → ')}.`);
  await page.evaluate(() => { if (typeof SimHost !== 'undefined') SimHost.resume(); });
  // The month just walked may have raised dialogs (an event, a peace offer): answer them before moving on.
  await page.evaluate(() => UI.processPending());
  await drain();
  // Outliner HUD: visible, lists sections, and collapses/expands cleanly.
  const ol = await page.evaluate(() => {
    const el = document.getElementById('outliner');
    if (!el || el.classList.contains('hidden')) return 'hidden';
    const items0 = el.querySelectorAll('.ol-item').length;
    el.querySelector('.ol-head').click();
    const col = el.classList.contains('collapsed');
    el.querySelector('.ol-head').click();
    const exp = !el.classList.contains('collapsed');
    return col && exp && items0 > 0 ? 'ok' : `items=${items0},col=${col},exp=${exp}`;
  });
  if (ol !== 'ok') errors.push('Outliner HUD check failed: ' + ol);
  // New hover breakdowns: growth, faction loyalty, market price, pop needs, and spending-by-cause pie chart.
  await openTab('economy');
  if (!(await page.$('#tab-body .pie[data-pie="cause"]'))) errors.push('The Economy tab should show the Spending by cause pie chart');
  await page.hover('#tab-body [data-tip="growth"]');
  if (!/Trend growth/.test((await page.textContent('#tip')) || '')) errors.push('Growth hover breakdown did not show trend growth');
  await openTab('politics');
  await page.hover('#tab-body [data-tip^="faction:"] >> nth=0');
  if (!/Heading toward/.test((await page.textContent('#tip')) || '')) errors.push('Faction loyalty hover breakdown did not show target');
  await openTab('market');
  await page.hover('#tab-body [data-tip^="price:"] >> nth=0');
  if (!/Domestic supply/.test((await page.textContent('#tip')) || '')) errors.push('Market price hover breakdown did not show supply/demand');
  await openTab('pops');
  await page.hover('#tab-body [data-tip^="pop:"] >> nth=0');
  if (!/Basic needs/.test((await page.textContent('#tip')) || '')) errors.push('Pop needs hover breakdown did not show basic needs');
  // Arrows on the pages' numbers (ui-trends.js): the figures as last month began are remembered by the
  // interface, and a figure that moved since shows which way. Plant a baseline that differs, and check.
  { const tr = await page.evaluate(() => {
      const g = App.game, c = UI.player();
      // The months played so far (by the worker where one runs) left a baseline as each month began.
      const lived = UI._trend && UI._trend.g === g && UI._trend.prev && UI._trend.prevM != null && UI._trend.prevM < g.month;
      if (!lived) return 'no baseline was kept as the months went by: ' + JSON.stringify(UI._trend && { m: UI._trend.m, prevM: UI._trend.prevM, same: UI._trend.g === g });
      const T = UI.trendUpdate(g, c);
      if (!T || !T.cur || T.cur.unemp == null) return 'no snapshot';
      const prev = Object.assign({}, T.cur);
      prev.unemp = T.cur.unemp + 1.5;
      const someClass = Object.keys(T.cur).find(k => k.startsWith('sol:'));
      prev[someClass] = T.cur[someClass] - 4;
      const keep = { prev: T.prev, prevM: T.prevM };
      T.prev = prev; T.prevM = g.month - 1;
      UI.renderTab();
      const un = document.querySelector('#tab-body .page-trend[data-trend="unemp"]');
      const cl = document.querySelector(`#tab-body .page-trend[data-trend="${someClass}"]`);
      T.prev = keep.prev; T.prevM = keep.prevM;
      UI.renderTab();
      if (!un || !/▼1\.5/.test(un.textContent) || !un.classList.contains('good')) return 'unemployment arrow: ' + (un ? un.outerHTML : 'missing');
      if (!cl || !/▲4/.test(cl.textContent) || !cl.classList.contains('good')) return 'class arrow: ' + (cl ? cl.outerHTML : 'missing');
      return 'ok';
    });
    if (tr !== 'ok') errors.push('The Pops page should show arrows for figures that moved since last month: ' + tr); }
  await openTab('trade');
  if (!(await page.$('#tab-body table.list'))) errors.push('The Trade screen should list our trade by good');
  { const tt = await page.$eval('#tab-body', el => el.textContent);
    if (!/Trade actions/.test(tt) || !/Set tariffs/.test(tt) || !/Export bans & stockpiles/.test(tt)) errors.push('The Trade tab should show Trade actions with tariffs, bans, and stockpiles');
    // Each shortage carries what the player can do about it, beside the trouble itself.
    if (/met/.test(tt) && (await page.$('#tab-body .alert-row')) && !(await page.$('#tab-body .alert-row .trade-fix button'))) errors.push('Each shortage should offer what we can do about it (build, an agreement, tariffs)'); }
  // A good in the trading partners table opens its buyers and sellers as charts.
  const goodLink = await page.$('#tab-body [data-act="piegood"]');
  if (goodLink) { await goodLink.click(); if (!(await page.$('#tab-body .pie[data-pie^="good-"]'))) errors.push('Clicking a good should show who we buy it from and sell it to'); }
  // Windows instead of tabs, step 1 (the Trade trial): the page's Windows menu opens its cards as small windows,
  // side by side; a pinned window stays when H hides the others; "Set tariffs" in a window opens the Economy
  // card with the tariff slider beside it; a tick keeps a window's scroll; a narrow screen shows one sheet.
  {
    const snap = await page.evaluate(() => wsSnapBox({ x: 13, y: 70, w: 300, h: 200 }, { left: 8, top: 60, right: 1000, bottom: 800 }, [{ x: 600, y: 300, w: 300, h: 200 }]));
    if (snap.x !== 8 || snap.y !== 60) errors.push('A window dragged near the screen edge should snap to it: ' + JSON.stringify(snap));
    await page.click('[data-ws-act="cards-menu"]');
    const menu = await page.$$eval('#ws-cards-pop [data-ws-menu="card"]', els => els.map(e => e.dataset.key));
    for (const k of ['overview', 'actions', 'shortages', 'goods', 'balance']) if (!menu.includes(k)) errors.push('The Trade Windows menu should list the card ' + k + ': ' + menu.join(','));
    await page.click('#ws-cards-pop [data-ws-menu="all"]');
    const tiled = await page.evaluate(() => {
      const wins = [...document.querySelectorAll('.ws-win')].map(el => el.getBoundingClientRect());
      const panel = document.getElementById('panel').getBoundingClientRect();
      const overlap = wins.some((a, i) => wins.some((b, j) => i < j && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1));
      return { n: wins.length, overlap, overPanel: wins.some(r => r.right > panel.left + 1) };
    });
    if (tiled.n !== menu.length || tiled.overlap || tiled.overPanel) errors.push('Open all side by side should open every Trade card as windows that neither overlap nor cover the panel: ' + JSON.stringify(tiled));
    await page.keyboard.press('Escape');
    await page.click('.ws-win[data-ws-win="trade::shortages"] [data-ws-win-pin]');
    await page.keyboard.press('h');
    const shown = await page.$$eval('.ws-win', els => els.filter(el => getComputedStyle(el).display !== 'none').map(el => el.dataset.wsWin));
    if (shown.length !== 1 || shown[0] !== 'trade::shortages') errors.push('H should hide every window but the pinned one: ' + shown.join(','));
    await page.keyboard.press('h');
    const back = await page.$$eval('.ws-win', els => els.filter(el => getComputedStyle(el).display !== 'none').length);
    if (back !== menu.length) errors.push('Pressing H again should bring the windows back: ' + back);
    await page.click('.ws-win[data-ws-win="trade::actions"] [data-act="wincard"]');
    const tariffWin = await page.$('.ws-win [data-policy="tariff"]');
    if (!tariffWin) errors.push('Set tariffs in a Trade window should open the Economy card with the tariff slider as a window');
    const scroll = await page.evaluate(() => { const b = document.querySelector('.ws-win[data-ws-win="trade::goods"] .ws-body'); b.scrollTop = 40; UI.refresh(); return b.scrollTop; });
    if (scroll < 30) errors.push('A window should keep its scroll position when the game refreshes: ' + scroll);
    await page.setViewportSize({ width: 800, height: 900 });
    const sheets = await page.$$eval('.ws-win', els => els.filter(el => getComputedStyle(el).display !== 'none').map(el => el.getBoundingClientRect().width));
    if (sheets.length !== 1 || sheets[0] < 790) errors.push('On a narrow screen windows should show as one full-width sheet: ' + JSON.stringify(sheets));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.click('[data-ws-act="reset-all"]');
    if (await page.$('.ws-win')) errors.push('Reset layout should close the windows');
  }
  const modes = await page.$$eval('#map-modes [data-mode]', els => els.map(e => e.dataset.mode));
  for (const m of modes) { await page.click(`[data-mode="${m}"]`); }
  // Capital & Debt flow view + interactive gradient legends.
  await page.click('#map-modes [data-mode="capital"]');
  if (!(await page.$('#capital-kind')) || !(await page.$('#map-legend .lg-grad'))) {
    errors.push('Capital map mode should show instrument filter and gradient legend');
  } else {
    await page.selectOption('#capital-kind', 'loans');
    await page.selectOption('#capital-kind', 'bonds');
    await page.selectOption('#capital-kind', 'all');
  }
  // The Wars map mode: a war between two AI nations shows in the legend with both sides, and a side's name opens that nation.
  const warIds = await page.evaluate(() => {
    const g = App.game, alive = g.countries.filter(c => c.alive && c.id !== g.player);
    for (const x of alive) for (const n of getNeighbors(g, x.id)) { const y = g.countries[n]; if (y && y.alive && y.id !== g.player && !atWarWith(g, x.id, y.id)) { declareWar(g, x.id, y.id); return [x.id, y.id]; } }
    return null;
  });
  await page.click('#map-modes [data-mode="wars"]');
  if (warIds) {
    const lgText = await page.$eval('#map-legend', el => el.textContent);
    if (!/since/.test(lgText) || !(await page.$(`#map-legend [data-act="select"][data-id="${warIds[0]}"]`))) errors.push('Wars map mode should list the war and its sides: ' + lgText.slice(0, 200));
    else {
      await page.click(`#map-legend [data-act="select"][data-id="${warIds[0]}"]`);
      const sel = await page.evaluate(() => UI.selected);
      if (sel !== warIds[0]) errors.push('Clicking a side in the Wars legend should open that nation, got ' + sel);
    }
    // The war screen opens from the legend's war name, with both sides and the battle log (or "No battles yet").
    await page.click('#map-modes [data-mode="wars"]');
    const wl = await page.$('#map-legend [data-act="warscreen"]');
    if (!wl) errors.push('The Wars legend should link each war to its war screen');
    else {
      await wl.click();
      const ws = await page.evaluate(() => { const m = document.querySelector('#modal-root .modal:last-child'); return m ? m.textContent : ''; });
      if (!/The attackers/.test(ws) || !/The defenders/.test(ws) || !/(Battles|No battles yet)/.test(ws)) errors.push('The war screen should show both sides and the battles: ' + ws.slice(0, 200));
      await drain();
    }
    const colors = await page.evaluate(ids => ids.map(id => App.renderer.countryColor(App.game, App.game.countries[id], 'wars', App.game.player).join(',')), warIds);
    if (colors[0] === colors[1] || colors[0] === '95,98,110') errors.push('The two sides of a war should have their own colours: ' + colors.join(' | '));
  }
  await page.click('#map-modes [data-mode="stability"]');
  if (!(await page.$('#map-legend .lg-grad'))) errors.push('Stability map mode should show an interactive gradient legend');
  await page.click('#map-modes [data-mode="political"]');
  // The WebGL 2 cartographic & 3D relief map (where WebGL 2 works): picking, zooming, style cycling, and the flat map one click away.
  const map3d = await page.evaluate(async () => {
    if (!App.map3d) return 'no WebGL';
    const m = App.map3d, out = [];
    if (!m.active) out.push('3D map is not on by default');
    if (!m.gl.capabilities.isWebGL2) out.push('3D map is not using WebGL 2');
    const r = m.canvas.getBoundingClientRect();
    const d0 = m.goal.d; m.zoomButton('in');
    if (!(m.goal.d < d0)) out.push('zooming in did not move the camera closer');
    m.zoomButton('reset');
    // Smooth zoom: a line-scrolling mouse's notch is a real step, a flick is capped, and several wheel steps in a
    // row (before the camera catches up) keep the point under the cursor where it was.
    if (!(wheelPixels({ deltaY: 3, deltaMode: 1 }) === 48 && wheelPixels({ deltaY: 5000, deltaMode: 0 }) === 300)) out.push('wheel steps are not scaled by deltaMode or capped');
    // From a middle zoom, away from the map's edges where the view is held in place.
    m.goal.d = m.goal.d * 0.4; m.clampGoal(); Object.assign(m.cam, m.goal);
    const cx = r.left + r.width * 0.58, cy = r.top + r.height * 0.5;
    const p0 = m.groundAt(cx, cy, Object.assign({}, m.goal));
    m.zoomBy(0.8, cx, cy); m.zoomBy(0.8, cx, cy); m.zoomBy(0.8, cx, cy);
    const p1 = m.groundAt(cx, cy, Object.assign({}, m.goal)); m.placeCamera(m.cam);
    if (p0 && p1 && Math.hypot(p1.x - p0.x, p1.z - p0.z) > 0.05) out.push(`zooming slid the map under the cursor by ${Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(2)}`);
    m.zoomButton('reset');
    let hit = -1;
    for (let k = 0; k < 40 && hit < 0; k++) hit = App.renderer.provinceAt(r.left + r.width * (0.3 + (k % 8) * 0.06), r.top + r.height * (0.3 + Math.floor(k / 8) * 0.1));
    if (hit < 0) out.push('no province under the 3D map');
    // The globe is for worlds that go round a ball: a generated world keeps the flat map, and its button says so.
    const gb = document.getElementById('map-globe');
    if (m.globe && (m.globe.available || m.globe.on || !gb.disabled || !/flat map/.test(gb.title))) out.push('a generated world should keep the flat map, with the globe button off');
    // The railways on the tabletop are the network the nations built (railnet.js), the same one the 2D map draws.
    m.updateState(App.game);
    const net = railNetwork(App.game);
    if (net.edges.length && !(m.railsMesh && m.railEdges === net.edges)) out.push('the 3D map does not lay the railway network the nations built');
    // A new year's towns are built over several frames, the old ones shown meanwhile, into the same geometry as at once.
    if (m.citiesMesh) {
      const attrs = () => Object.entries(m.citiesMesh.geometry.attributes).map(([k, a]) => k + ':' + a.array.length + ':' + a.array.reduce((x, v, i) => (x + v * ((i % 97) + 1)) % 1e9, 0));
      const old = m.citiesMesh;
      m._startCityJob(App.game);
      if (m.citiesMesh !== old) out.push('the old towns should stay on the map while the new ones are built');
      // Another rebuild asked for meanwhile (a railway changing every month at the fastest speed) waits, and runs after.
      const first = m._cityJob;
      m._stepCityJob();
      m._startCityJob(App.game);
      if (m._cityJob !== first) out.push('a rebuild asked for during another should not throw the one under way away');
      let steps = 0, seen = new Set();
      while (m._cityJob && steps < 10000) { seen.add(m._cityJob); m._stepCityJob(); steps++; }
      if (seen.size !== 2) out.push(`the waiting rebuild should run once the first finishes (${seen.size} rebuilds ran)`);
      m._startCityJob(App.game);
      while (m._cityJob && steps < 10000) { m._stepCityJob(); steps++; }
      const sliced = attrs().join('|');
      m.buildCitiesMesh(App.game);
      if (sliced !== attrs().join('|')) out.push('the towns built over several frames differ from the towns built at once');
    }
    const sb = document.getElementById('map-style');
    if (sb) {
      const s0 = m.styleMode; sb.click(); const s1 = m.styleMode; sb.click(); const s2 = m.styleMode; sb.click(); const s3 = m.styleMode;
      if (!(s0 === 'auto' && s1 === 'paper' && s2 === 'relief' && s3 === 'auto')) out.push(`map-style cycle failed: ${s0},${s1},${s2},${s3}`);
    }
    document.getElementById('map-3d').click();
    if (m.active || document.getElementById('map-inner').style.visibility === 'hidden') out.push('the 2D button did not bring back the flat map');
    document.getElementById('map-3d').click();
    if (!m.active) out.push('the 3D button did not bring back the 3D map');
    return out.join('; ') || 'ok';
  });
  if (map3d !== 'ok' && map3d !== 'no WebGL') errors.push('3D map: ' + map3d);
  // The flat map repaints only what changed after a month: provinces that change hands, an occupation, another
  // nation selected and another map mode come out pixel for pixel as a whole repaint would draw them.
  {
    const was3d = await page.evaluate(() => !!(App.map3d && App.map3d.active));
    if (was3d) await page.click('#map-3d');
    const flat = await page.evaluate(async () => {
      const R = App.renderer, g = App.game, provs = g.world.provinces, out = [];
      const owners = provs.map(p => p.owner), occs = provs.map(p => p.occ), sel = UI.selected, mode = UI.mapMode, view = Object.assign({}, UI.view);
      const land = provs.filter(p => p.owner >= 0);
      // Zoomed in, so the sharp detail layer is drawn too and both rasters are checked.
      const w = document.getElementById('map-wrap').getBoundingClientRect();
      UI.view = { z: 4, x: -w.width * 1.5, y: -w.height * 1.2 }; UI.applyView(); R.viewChanged(UI.view, true);
      for (let k = 0; k < 200 && (R._dJob || R._dTimer || !R.detail); k++) await new Promise(r => setTimeout(r, 50));
      if (!R.detail) out.push('no sharp detail layer when zoomed in');
      // Against a whole pass: a forced repaint works out the owners, border pixels and glow distances afresh.
      const same = (label, F, img, opts) => {
        const a = img.data.slice(), own = F.own.slice(), gd = F.gd.slice();
        F.pkey = null;
        R._paint(F, img, g, opts, true);
        let diff = 0, fields = 0;
        for (let i = 0; i < a.length; i++) if (a[i] !== img.data[i]) diff++;
        for (let i = 0; i < own.length; i++) if (own[i] !== F.own[i] || gd[i] !== F.gd[i]) fields++;
        if (diff || fields) out.push(`${label}: ${diff} values and ${fields} border fields differ from a whole repaint`);
      };
      App.redraw();
      let partial = 0;
      for (let m = 0; m < 4; m++) {
        land[(m * 37) % land.length].owner = land[(m * 91 + 5) % land.length].owner;
        if (m % 2) land[(m * 13) % land.length].occ = land[(m * 7) % land.length].owner;
        UI.selected = m % 2 ? land[(m * 11) % land.length].owner : null;
        if (m === 3) UI.mapMode = 'stability';
        const opts = { mode: UI.mapMode, selected: UI.selected, player: g.player };
        if (R._paint(R.base, R.img, g, opts)) partial++;
        same('month ' + m, R.base, R.img, opts);
        if (R.detail) {
          if (R._paint(R.detail.F, R.detail.img, g, opts)) partial++;
          same('month ' + m + ', zoomed in', R.detail.F, R.detail.img, opts);
        }
      }
      if (!partial) out.push('the flat map repainted everything every time');
      provs.forEach((p, i) => { p.owner = owners[i]; p.occ = occs[i]; });
      UI.selected = sel; UI.mapMode = mode; UI.view = view; UI.applyView(); R.viewChanged(UI.view, true);
      g.mapDirty = true; App.redraw();
      return out.join('; ') || 'ok';
    });
    if (flat !== 'ok') errors.push('Flat map repaint: ' + flat);
    if (was3d) await page.click('#map-3d');
  }
  await page.mouse.move(500, 400);
  await page.mouse.wheel(0, -500);
  await page.click('#btn-menu'); await page.click('text=Save game');
  await page.click('.backdrop button:has-text("Save as new")');
  await page.waitForTimeout(300);
  await page.keyboard.press('Control+s');
  await page.waitForSelector('.backdrop #save-name');
  await page.fill('.backdrop #save-name', 'My Exported Empire');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.click('.backdrop button:has-text("Save & export")'),
  ]);
  const dlName = download.suggestedFilename();
  if (!/^twaisb-my-exported-empire-.*\.json$/.test(dlName)) errors.push('Save & export download filename mismatch: ' + dlName);
  await page.waitForTimeout(250);
  await page.click('#btn-menu'); await page.click('.backdrop button:has-text("Load game")');
  // Wait for the dialog to render before checking it (on a busy machine it can take longer than the click).
  await page.waitForSelector('.backdrop #save-dropzone', { timeout: 5000 }).catch(() => {});
  await page.waitForSelector('.backdrop .ss-exp', { timeout: 5000 }).catch(() => {});
  if (!(await page.$('.backdrop #save-dropzone')) || !(await page.$('.backdrop .ss-exp'))) errors.push('Load modal missing dropzone or Export slot button');
  await page.click('.backdrop [data-slot]');
  await page.waitForFunction(() => !document.querySelector('.backdrop'));
  const loaded = await page.textContent('#toast-root');
  if (!/Loaded game/.test(loaded)) errors.push('Loading a save slot failed: ' + loaded);
  await drain();

  // History Book modal, Settings & accessibility, and save JSON export/import validation.
  await openTab('news');
  await page.click('#tab-body [data-act="historybook"]');
  if (!(await page.$('.modal.hbook .hb-verdict'))) errors.push('History Book modal did not render the Verdict of History');
  await page.click('.modal.hbook [data-hb-scope="world"]');
  await drain();
  await page.click('#btn-menu'); await page.click('.backdrop button:has-text("Settings")');
  await page.click('[data-set-scale="110"]');
  await page.check('#set-cb');
  await page.check('#set-hc');
  const setOk = await page.evaluate(() => document.body.classList.contains('cb') && document.body.classList.contains('hc') && document.body.classList.contains('ui-scaled'));
  if (!setOk) errors.push('Settings modal did not apply colorblind, high-contrast, and UI scale classes');
  await page.click('[data-set-scale="90"]');
  await page.check('#set-hc');
  const hcScaledCheck = await page.evaluate(() => {
    const mb = document.querySelector('#map-modes button');
    const lg = document.getElementById('map-legend');
    const tip = document.getElementById('map-tooltip');
    return {
      modeFont90: mb ? parseFloat(getComputedStyle(mb).fontSize) : 0,
      lgBg: lg ? getComputedStyle(lg).backgroundColor : '',
      lgBorder: lg ? getComputedStyle(lg).borderColor : '',
      tipBg: tip ? getComputedStyle(tip).backgroundColor : '',
      tipBorder: tip ? getComputedStyle(tip).borderColor : '',
    };
  });
  if (!(hcScaledCheck.modeFont90 > 0 && hcScaledCheck.modeFont90 < 8.4)) errors.push('90% scale did not shrink #map-modes button font: ' + JSON.stringify(hcScaledCheck));
  if (hcScaledCheck.lgBg !== 'rgb(255, 255, 255)' || hcScaledCheck.tipBg !== 'rgb(255, 255, 255)' || hcScaledCheck.lgBorder !== 'rgb(36, 24, 12)') {
    errors.push('High contrast failed to style #map-legend / #map-tooltip: ' + JSON.stringify(hcScaledCheck));
  }
  const uiRegressionCheck = await page.evaluate(() => {
    const out = {};
    const tb = document.getElementById('topbar');
    const parseRgb = s => (s.match(/\d+/g) || []).slice(0, 3).map(Number);
    const luma = rgb => 0.2126 * (rgb[0] || 0) + 0.7152 * (rgb[1] || 0) + 0.0722 * (rgb[2] || 0);
    if (tb) {
      const pGood = document.createElement('span'); pGood.style.color = 'var(--good)';
      const pBad = document.createElement('span'); pBad.style.color = 'var(--bad)';
      tb.append(pGood, pBad);
      out.hcTopbarGoodColor = getComputedStyle(pGood).color;
      out.hcTopbarBadColor = getComputedStyle(pBad).color;
      out.hcTopbarGoodLuma = luma(parseRgb(out.hcTopbarGoodColor));
      out.hcTopbarBadLuma = luma(parseRgb(out.hcTopbarBadColor));
      pGood.remove(); pBad.remove();
    }
    out.dateTip = typeof tipHtml === 'function' ? tipHtml('date') : '';
    out.onePtText = typeof tariffAnswerText === 'function' ? tariffAnswerText({ econ: { tariffAnswer: 0.01 } }) : '';
    const g = App.game, c = g.countries[g.player];
    const origBlocs = g.blocs, origTariff = c.policy.tariff;
    c.policy.tariff = 0.05;
    g.blocs = [{ id: 9999, name: 'Test Union', type: 'customs', members: [c.id], tariff: 0.25 }];
    out.blocAnswer = UI.tariffAnswerHtml(c, g, { tariff: 0.35 });
    g.blocs = origBlocs; c.policy.tariff = origTariff;
    const origSub = c.econ.fuelSub && c.econ.fuelSub.applianceFactory;
    if (!c.econ.fuelSub) c.econ.fuelSub = {};
    c.econ.fuelSub.applianceFactory = 0.2;
    const indHtml = UI.industryHtml(c, g);
    if (origSub === undefined) delete c.econ.fuelSub.applianceFactory; else c.econ.fuelSub.applianceFactory = origSub;
    out.hasCoalTip = /Appliance Factory: makes Appliances from [^"]*Coal/.test(indHtml);
    return out;
  });
  if (!(uiRegressionCheck.hcTopbarGoodLuma > 130 && uiRegressionCheck.hcTopbarBadLuma > 130)) errors.push('High contrast #topbar semantic colors are too dark on #120c07: ' + JSON.stringify(uiRegressionCheck));
  if (!/1.?5 set the speed/.test(uiRegressionCheck.dateTip)) errors.push('Date tooltip missing 1-5 speed shortcut note: ' + uiRegressionCheck.dateTip);
  if (!/1 point more/.test(uiRegressionCheck.onePtText)) errors.push('tariffAnswerText pluralized 1 point: ' + uiRegressionCheck.onePtText);
  if (uiRegressionCheck.blocAnswer !== '') errors.push('tariffAnswerHtml rendered for customs union member: ' + uiRegressionCheck.blocAnswer);
  if (!uiRegressionCheck.hasCoalTip) errors.push('Appliance Factory tooltip omitted substituted Coal input');
  await page.click('.backdrop button:has-text("Reset defaults")');
  await page.click('.backdrop button:has-text("Done")');
  await drain();

  // Help modal speed string & Escape dismissal + Workspace floating window ID uniqueness & sync.
  await page.click('#btn-menu'); await page.click('.backdrop button:has-text("How to play")');
  const helpBody = await page.textContent('.modal .modal-body');
  if (!/1.?5 for speed/.test(helpBody || '')) errors.push('Help modal missing "1–5 for speed" text');
  await page.keyboard.press('Escape');
  if (await page.$('#modal-root .backdrop')) errors.push('Escape did not close dismissible Help modal');
  await openTab('economy');
  const wsSyncCheck = await page.evaluate(() => {
    if (typeof Workspace === 'undefined' || !Workspace.openWindow) return { skip: true };
    Workspace.openWindow('economy', 'monthly-budget', 'Monthly budget');
    Workspace.openWindow('economy', 'policy', 'Policy');
    const counts = {};
    for (const el of document.querySelectorAll('[id]')) counts[el.id] = (counts[el.id] || 0) + 1;
    const dups = Object.entries(counts).filter(([, n]) => n > 1);
    const floatTax = document.querySelector('.ws-win [data-policy="tax"]');
    let synced = false;
    if (floatTax) {
      floatTax.value = String(Math.min(parseFloat(floatTax.max), parseFloat(floatTax.value) + 0.01));
      floatTax.dispatchEvent(new Event('input', { bubbles: true }));
      const a = document.querySelector('#pv-tax'), b = document.querySelector('[data-ws-id="pv-tax"]');
      synced = !!(a && b && a.textContent === b.textContent);
    }
    document.querySelectorAll('.ws-win [data-ws-win-close]').forEach(btn => btn.click());
    return { dups, synced };
  });
  if (!wsSyncCheck.skip && (wsSyncCheck.dups.length || !wsSyncCheck.synced)) errors.push('Workspace floating window ID uniqueness/sync failed: ' + JSON.stringify(wsSyncCheck));
  // The map follows the open window: opening a Trade window shows the trade map; the player's own map mode then
  // wins over focusing a window, until another window is opened.
  const follow = await page.evaluate(() => {
    if (typeof Workspace === 'undefined' || !Workspace.followMap) return { skip: true };
    const before = UI.mapMode;
    Workspace.openWindow('trade', null, 'Trade');
    const opened = UI.mapMode;
    document.querySelector('#map-modes [data-mode="political"]').click();
    const manual = UI.mapMode;
    const win = [...document.querySelectorAll('.ws-win')].pop();
    Workspace.focusedId = null; if (win) win.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    const afterFocus = UI.mapMode;
    Workspace.openWindow('military', null, 'Military');
    const second = UI.mapMode;
    // A card names its own story: the Peoples and faiths card opens the culture map.
    UI.tab = 'pops'; UI.renderTab();
    const peoples = [...document.querySelectorAll('#tab-body [data-ws-card]')].find(el => el.dataset.mapMode === 'culture');
    if (peoples) Workspace.openWindow('pops', peoples.dataset.wsCard, 'Peoples and faiths');
    const card = peoples ? UI.mapMode : 'no Peoples card';
    document.querySelectorAll('.ws-win [data-ws-win-close]').forEach(btn => btn.click());
    document.querySelector('#map-modes [data-mode="' + before + '"]').click();
    return { opened, manual, afterFocus, second, card };
  });
  if (!follow.skip && (follow.opened !== 'trade' || follow.manual !== 'political' || follow.afterFocus !== 'political' || follow.second !== 'wars' || follow.card !== 'culture')) errors.push('The map should follow the open window, and the player\'s own map mode should win until another window opens: ' + JSON.stringify(follow));
  await drain();
  // The map comes first (mapside.js): a click on another nation opens it in the panel on the left while the page on
  // the right stays; Escape closes it; trouble shows as markers on the map, and a marker's card holds the actions.
  const foreignAt = await page.evaluate(() => {
    const g = App.game, wr = document.getElementById('map-wrap').getBoundingClientRect();
    UI.tab = 'economy'; UI.renderTab();
    for (let y = wr.top + 120; y < wr.bottom - 120; y += 23) for (let x = wr.left + 420; x < wr.right - 260; x += 23) {
      const p = App.renderer.provinceAt(x, y);
      if (p >= 0 && g.world.provinces[p].owner !== g.player && g.world.provinces[p].owner >= 0) return [x, y, g.world.provinces[p].owner];
    }
    return null;
  });
  if (!foreignAt) errors.push('Found no other nation on the map to click');
  else {
    await page.mouse.click(foreignAt[0], foreignAt[1]);
    const side = await page.evaluate(id => {
      const lp = document.getElementById('lpanel');
      const r = { open: !lp.classList.contains('hidden'), tab: UI.tab, selected: UI.selected === id, actions: lp.querySelectorAll('[data-act="diplo"]').length, areaLeft: Workspace.mapArea().left };
      // Its own changes (14h step 5): the card is there, and lists the changes its months hold.
      const card = lp.querySelector('.lp-changes'), held = typeof changesOf === 'function' ? changesOf(App.game, id).reduce((t, m) => t + m.items.length, 0) : -1;
      r.changes = !!card && card.querySelectorAll('.chg-item').length === held;
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      r.closed = lp.classList.contains('hidden') && UI.selected == null;
      return r;
    }, foreignAt[2]);
    if (!side.changes) errors.push("Another nation's panel should show what changed in it lately, every change its reports hold: " + JSON.stringify(side));
    if (!side.open || side.tab !== 'economy' || !side.selected || !side.actions || side.areaLeft < 300 || !side.closed) errors.push('A click on another nation should open it in the panel on the left, keep the page on the right, shrink the windows\' area, and close with Escape: ' + JSON.stringify(side));
  }
  // A trouble of our own, made for the test and taken away after it: a failed harvest in our largest province.
  const mark = await page.evaluate(() => {
    const g = App.game, home = g.world.provinces.filter(p => p.owner === g.player).sort((a, b) => b.pop - a.pop)[0];
    home._testHarvest = home.harvest;
    home.harvest = { loss: 0.3, months: 6, cause: 'drought', since: g.month };
    if (App.map3d && App.map3d.active) App.map3d.focusNation(g, g.player, false);
    MapSide.refresh();
    const h = MapSide.hits.find(x => x.prov === home.id), wr = document.getElementById('map-wrap').getBoundingClientRect();
    return { prov: home.id, marker: MapSide.markers.some(m => m.prov === home.id), at: h ? [wr.left + h.x, wr.top + h.y] : null };
  });
  if (!mark.marker) errors.push('A bad harvest should show as a trouble marker on its province');
  if (mark.at) {
    await page.mouse.click(mark.at[0], mark.at[1]);
    const pop = await page.evaluate(() => ({ open: MapSide.pop, items: document.querySelectorAll('#ms-pop:not(.hidden) .ms-item').length, acts: document.querySelectorAll('#ms-pop .ms-acts button').length }));
    if (pop.open !== mark.prov || !pop.items || !pop.acts) errors.push('A click on a trouble marker should open its card with what can be done: ' + JSON.stringify(pop));
    await page.click('#ms-pop [data-ms="prov"]');
    const own = await page.evaluate(() => ({ open: MapSide.isOpen(), troubles: document.querySelectorAll('#lpanel .lp-troubles .ms-item').length }));
    if (!own.open || !own.troubles) errors.push('Opening a troubled province of our own should list its troubles in the panel on the left: ' + JSON.stringify(own));
  } else if (mark.marker) errors.push('The trouble marker on our largest province was not drawn on the map');
  await page.evaluate(p => { const pr = App.game.world.provinces[p]; pr.harvest = pr._testHarvest; delete pr._testHarvest; MapSide.close(); MapSide.refresh(); }, mark.prov);
  // Control of the provinces on the map (13g): a province of ours held well below its level of the last year gets a
  // trouble marker that says what has grown, its card switches to the Control map, and the Control map marks every
  // weakly held province with what holds it back most. Made for the test and put back after it.
  const slip = await page.evaluate(() => {
    const g = App.game, p = g.world.provinces.filter(x => x.owner === g.player && x.id !== g.countries[g.player].capital && x._control != null).sort((a, b) => b.pop - a.pop)[0];
    if (!p) return { skip: true };
    p._testCtl = { _control: p._control, _ctlWas: p._ctlWas, _ctlWhy: p._ctlWhy, _ctlWasWhy: p._ctlWasWhy, _ctlWasOwner: p._ctlWasOwner, mode: UI.mapMode, manual: UI.mapModeManual };
    p._control = 55; p._ctlWas = 70; p._ctlWasOwner = p.owner; p._ctlWhy = [['unrest', 12, 80], ['distance', 8, 3.3]]; p._ctlWasWhy = { unrest: 2, distance: 8 };
    MapSide.refresh();
    const t = MapSide.troubles.find(x => x.prov === p.id && x.kind === 'control');
    const r = { prov: p.id, marker: !!t, text: t ? t.text : '', before: UI.mapMode };
    if (t) MapSide.openPop(p.id);
    return r;
  });
  if (!slip.skip) {
    if (!slip.marker || !/unrest has risen/.test(slip.text) || !/down from 70%/.test(slip.text)) errors.push('A province whose control is slipping should get a trouble marker that says what has grown: ' + JSON.stringify(slip));
    else {
      await page.click('#ms-pop [data-ms="mode"]');
      const ctlMap = await page.evaluate(id => {
        MapSide.refresh();
        const m = MapSide.causeMarks.find(x => x.prov === id);
        return { mode: UI.mapMode, mark: m ? m.cause : null, slipping: !!m && m.fall >= CONTROL.SLIP, own: !!m && m.own, legend: /mark for what holds it back/.test(MAP_MODES.reach.legend) };
      }, slip.prov);
      if (ctlMap.mode !== 'reach' || ctlMap.mark !== 'unrest' || !ctlMap.slipping || !ctlMap.own || !ctlMap.legend) errors.push('The card of a slipping province should open the Control map, which marks it with its main cause: ' + JSON.stringify(ctlMap));
    }
    await page.evaluate(id => {
      const p = App.game.world.provinces[id], k = p._testCtl;
      delete p._testCtl;
      UI.mapMode = k.mode; UI.mapModeManual = k.manual; delete k.mode; delete k.manual;
      Object.assign(p, k);
      MapSide.closePop(); MapSide.refresh(); App.redraw(); if (UI.renderMapModes) UI.renderMapModes();
    }, slip.prov);
  }
  await drain();
  const impOk = await page.evaluate(async () => {
    const bad = await App.importSaveText('not json');
    const good = await App.importSaveText(serializeGame(App.game), 'roundtrip');
    return !bad.ok && good.ok;
  });
  if (!impOk) errors.push('Save JSON import validation/round-trip failed');
  await drain();

  // Campaign: the first briefing and objective.
  await page.click('#btn-menu'); await page.click('.backdrop button:has-text("Play the campaign")');
  await drain();
  const objective = await page.textContent('#campaign-box .cb-obj');
  // A new world started from the campaign leaves the campaign's card behind; going back to the campaign shows it again.
  const cbHidden = () => page.evaluate(() => document.getElementById('campaign-box').classList.contains('hidden'));
  // The title screen charts a preview world after a short pause (slower on CI): wait for it.
  const hiddenSoon = () => page.waitForFunction(() => document.getElementById('campaign-box').classList.contains('hidden'), null, { timeout: 15000 }).then(() => true, () => false);
  await page.evaluate(() => UI.showSetup(false));
  if (!(await hiddenSoon())) errors.push('The campaign card stays on screen over the title screen');
  await page.evaluate(() => { UI.closeAllModals(); App.cancelPreview(); });
  if (await cbHidden()) errors.push('Back in the campaign from the title screen, its card should show again');
  await page.evaluate(() => UI.showSetup(false)); await page.waitForFunction(() => App.preview, null, { timeout: 15000 });
  await page.click('text=Generate world'); await page.evaluate(() => App.startAs(App.game.countries[0].id)); await drain();
  await page.evaluate(() => App.step(true)); await drain();
  if (!(await hiddenSoon())) errors.push('A new world started from the campaign still shows the campaign\'s card');

  // Claiming unclaimed land (14f step 2): an unclaimed province's card offers expeditions, and one click sends one.
  {
    const r = await page.evaluate(() => {
      UI.closeAllModals();
      App.newWorld('colony-bt', { model: 'continents', countries: 12, unclaimed: 'much' });
      const g = App.game, P = g.world.provinces;
      let c = null, p = null;
      for (const x of g.countries) { if (!x.alive || x.native) continue; const t = P.find(q => q.owner < 0 && !expeditionBlocked(g, x, q) && !expeditionPlan(g, x, q, 'light').tooMany); if (t) { c = x; p = t; break; } }
      if (!c) return { none: true };
      App.startAs(c.id); UI.closeAllModals();
      MapSide.openProvince(p.id);
      return { pid: p.id, buttons: document.querySelectorAll('#lpanel [data-act=expedition]').length };
    });
    if (r.none || r.buttons !== 2) errors.push('An unclaimed province in reach should offer a light and a strong expedition: ' + JSON.stringify(r));
    else {
      await page.click('#lpanel [data-act=expedition][data-size=light]'); await settle();
      const sent = await page.evaluate(pid => { const c = App.game.countries[App.game.player]; return !!(c.colonies && c.colonies.exp.some(e => e.prov === pid)); }, r.pid);
      if (!sent) errors.push('Clicking an expedition button should send one');
    }
    await drain();
  }

  // Power in homes, trams and railways (wave 2 brief 12): the province panel shows the trains and offers to
  // electrify a main line; the power good's tooltip lists who draws it; a blackout is a want of the people.
  {
    const r = await page.evaluate(() => {
      UI.closeAllModals();
      const g = App.game, c = g.countries[g.player], E = c.econ;
      ensureResearch(c); if (!c.research.done.includes('electrification')) c.research.done.push('electrification');
      const p = provincesOf(g, c.id).filter(x => railCarried({ rail: 2, buildings: x.buildings }) > 0)[0];
      if (!p) return { none: true };
      const was = { rail: p.rail, elec: p.elec, wired: E.homeWired, by: E._powBy, fP: E.fulfill.power, fund: E.lineFund };
      p.rail = Math.max(2, p.rail || 0); p.elec = 0; E.lineFund = 1e12;
      MapSide.openProvince(p.id);
      const panel = document.querySelector('#lpanel') ? document.querySelector('#lpanel').textContent : '';
      E.homeWired = 0.3; E._powBy = { homes: 10, works: 20, trams: 5, rail: 2 }; E.fulfill.power = 0.5;
      const tip = tipHtml('price:power');
      const wants = POP_KEYS.map(t => classLife(g, c, t)).filter(Boolean).flatMap(L => classWants(g, c, L)).map(w => w.text);
      p.rail = was.rail; p.elec = was.elec; E.homeWired = was.wired; E._powBy = was.by; E.fulfill.power = was.fP; E.lineFund = was.fund;
      MapSide.close && MapSide.close();
      return { trains: /Trains/.test(panel), offer: /Electrify the line/.test(panel), tip: /Drawn by/.test(tip) && /homes on the mains/.test(tip), want: wants.includes('Power that stays on') };
    });
    console.log('Power in homes, trams and railways: ' + JSON.stringify(r));
    if (r.none || !(r.trains && r.offer && r.tip && r.want)) errors.push('Power in homes, trams and railways should show in the province panel, the power tooltip and the people\'s wants: ' + JSON.stringify(r));
  }

  // The people already there (14f step 3): a colony's card shows its people, whose land it is, a rising, and a
  // button that sends a relief column; the map side panel marks the rising.
  {
    const r = await page.evaluate(() => {
      const g = App.game, c = g.countries[g.player], P = g.world.provinces;
      const p = P.find(q => q.owner < 0 && !expeditionBlocked(g, c, q)) || null;
      if (!p) return { none: true };
      // Claimed as an expedition would claim it (claimed, colonize.js), without waiting for the landing.
      const e = { prov: p.id, men: 3000, men0: 3000, killed: 0, civilians: 0, lost: 0, warriors: 1 };
      claimed(g, c, e, p);
      const G = c.colonies.gar[p.id];
      startRising(g, c, p, G, colonyState(g, c, p, G), colonyStateOf(g, c, p, G) || g.countries[p.core]);
      g.mapDirty = true; App.afterAction();
      MapSide.openProvince(p.id);
      const card = document.querySelector('#lpanel') ? document.querySelector('#lpanel').textContent : '';
      return { pid: p.id, people: /people live here/.test(card), rising: /Rising/.test(card), relief: document.querySelectorAll('#lpanel [data-act=reinforcegarrison]').length, marked: mapTroubles(g, c).some(t => t.kind === 'rising' && t.prov === p.id) };
    });
    if (r.none) errors.push('No unclaimed province in reach for the colony card check');
    else {
      if (!r.people || !r.rising) errors.push('A colony\'s card should show its people and a rising: ' + JSON.stringify(r));
      if (!r.marked) errors.push('The map side panel should mark a colony that has risen');
      if (r.relief) {
        const before = await page.evaluate(() => (App.game.countries[App.game.player].colonies.exp || []).length);
        const why = await page.evaluate(pid => { const g = App.game, c = g.countries[g.player], pl = reliefPlan(g, c, g.world.provinces[pid]); const f = pl && queueFunding(g, c, pl.cost); return !pl ? 'no plan' : pl.coming ? 'coming' : pl.tooMany ? 'too many' : !f.ok ? 'money' : null; }, r.pid);
        const clicked = await page.evaluate(() => { const b = document.querySelector('#lpanel [data-act=reinforcegarrison]:not([disabled])'); if (b) { b.scrollIntoView(); b.click(); } return !!b; }); await settle();
        const after = await page.evaluate(() => (App.game.countries[App.game.player].colonies.exp || []).length);
        if (!why && after <= before) errors.push('Sending soldiers to a colony should start a relief column: ' + JSON.stringify({ clicked, before, after }));
      } else errors.push('A colony\'s card should offer to send soldiers');
    }
    await drain();
  }

  // Music (14q): every era plays every mood, offline, without errors, silence or clipping; the settings say what plays.
  {
    const m = await page.evaluate(async () => {
      const bad = [];
      for (const era of MUSIC_ERAS) for (const mood of Object.keys(MUSIC_MOODS)) {
        const buf = await GameMusic.render(era.key, [[mood, 6]], 22050), d = buf.getChannelData(0);
        let s = 0, pk = 0, nan = 0;
        for (let i = 0; i < d.length; i++) { const x = d[i]; if (!Number.isFinite(x)) nan++; else { s += x * x; pk = Math.max(pk, Math.abs(x)); } }
        const rms = Math.sqrt(s / d.length);
        if (nan || rms < 0.005 || pk >= 1) bad.push(`${era.key}/${mood}: rms ${rms.toFixed(4)} peak ${pk.toFixed(2)} nan ${nan}`);
      }
      UI.showSettingsModal();
      const now = (document.querySelector('#set-music-now') || {}).textContent || '';
      UI.closeAllModals();
      return { bad, now };
    });
    if (m.bad.length) errors.push('Music should sound in every era and mood, below clipping: ' + m.bad.join('; '));
    if (!/^(Playing .* on .*\(\d{4}\): .+\.|Music is off\.)$/.test(m.now)) errors.push('The settings should say what music plays and why: ' + m.now);
  }

  // Royal marriages (14c step 3): the House page lists who of the player's house is free to marry abroad and
  // the candidates, and sends an envoy; the Diplomacy page offers the match too.
  {
    await page.evaluate(() => {
      const g = App.game, P = g.countries[g.player];
      const F = g.countries.find(c => c.alive && c.id !== P.id && !atWarWith(g, c.id, P.id));
      for (const X of [P, F]) if (X.gov !== 'absMonarchy') changeGovernment(g, X, 'absMonarchy', 'coup');
      ensureHouses(g); syncNation(g, P); syncNation(g, F); setRel(g, P.id, F.id, 60); setRel(g, F.id, P.id, 60);
      const kid = (X, female, age) => { const h = royalHouseOf(g, X), R = personOfChar(g, X.leader), s = kinPerson(g, R.spouse) || makeSpouse(g, R, R.born); return birth(g, h, R.female ? s : R, R.female ? R : s, g.month - age * RHYTHM.YEAR, female); };
      const a = kid(P, false, 23); kid(F, true, 21);
      UI.houseMatchFor = a.id; UI.houseSel = null;
    });
    await openTab('house'); await drain();
    const card = await page.evaluate(() => [...document.querySelectorAll('#tab-body .card h3')].some(h => h.textContent === 'Marriages and claims'));
    if (!card) errors.push('The House page should show its marriages and claims');
    const send = await page.$('#tab-body .house-cands [data-hpropose]:not([disabled])');
    if (!send) errors.push('The House page should list candidates abroad for a member free to marry');
    else {
      await send.click(); await drain();
      const sent = await page.evaluate(() => (App.game.kin.matches || []).some(M => M.a === App.game.player && M.st === 'asked'));
      if (!sent) errors.push('Sending an envoy from the House page should put an offer of marriage abroad');
    }
  }

  // Recorded music: a track listed for the mood plays in place of the generated score, and Settings says so.
  {
    await page.mouse.click(5, 5);
    const m = await page.evaluate(async () => {
      // Three seconds of quiet tone as a WAV, standing in for a recording. It must outlast the check (about 1.4 s):
      // a track near its end hands over to the deck's other player, and the one read at 700 ms is then fading out.
      const n = 24000, dv = new DataView(new ArrayBuffer(44 + n * 2)), w = (o, t) => { for (let i = 0; i < t.length; i++) dv.setUint8(o + i, t.charCodeAt(i)); };
      w(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
      dv.setUint32(24, 8000, true); dv.setUint32(28, 16000, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); w(36, 'data'); dv.setUint32(40, n * 2, true);
      for (let i = 0; i < n; i++) dv.setInt16(44 + i * 2, Math.sin(i / 6) * 3000, true);
      const u = new Uint8Array(dv.buffer); let b = ''; for (let i = 0; i < u.length; i++) b += String.fromCharCode(u[i]);
      if (!GameMusic.playing) GameMusic.start();
      const before = GameMusic.playing;
      for (const k of Object.keys(MUSIC_MOODS)) (MUSIC_TRACKS.any || (MUSIC_TRACKS.any = {}))[k] = ['data:audio/wav;base64,' + btoa(b)];
      await new Promise(r => setTimeout(r, 700));
      const el = MusicDeck.els && MusicDeck.els[MusicDeck.cur], step = GameMusic.step;
      await new Promise(r => setTimeout(r, 400));
      const r = { before, active: MusicDeck.active, playing: !!el && !el.paused && el.volume > 0, rests: GameMusic.step === step, says: GameMusic.describe() };
      delete MUSIC_TRACKS.any; await new Promise(r => setTimeout(r, 300));
      r.back = !MusicDeck.active;
      return r;
    });
    if (!m.before || !m.active || !m.playing || !m.rests || !/a recording/.test(m.says) || !m.back) errors.push('A recorded track should play in place of the generated score, and give way when it is gone: ' + JSON.stringify(m));
  }

  console.log(`3D map: ${map3d}. Globe: ${globe}.`);
  console.log(`Visited ${tabs.length} tabs and ${modes.length} map modes; campaign objective: ${objective.trim()}`);
  if (HTTP) {
    // The worker ran the game, and its game and the page's copy are the same at the end.
    const w = await page.evaluate(async () => {
      while (App._spreading) await new Promise(r => setTimeout(r, 20));
      const r = { stats: SimHost.stats, active: SimHost.active, page: gameStateHash(App.game, { page: true }) };
      r.worker = SimHost.active && SimHost.game === App.game ? (await SimHost.client.send('hash', { page: true })).hash : null;
      return r;
    });
    if (!w.active || w.stats.failures) errors.push('The background worker stopped: ' + JSON.stringify(w));
    else if (!w.stats.steps) errors.push('The background worker ran no step: ' + JSON.stringify(w));
    else if (w.worker && w.worker !== w.page) errors.push(`The page's copy differs from the worker's game: ${w.page} vs ${w.worker}`);
    if (w.stats.mismatches) errors.push('Commands gave other answers in the worker than on the page: ' + JSON.stringify(w.stats));
    console.log(`Background worker: ${w.stats.steps} steps, ${w.stats.commands} commands (${w.stats.redone} steps redone on the page after a command during them), page copy ${w.page}, worker ${w.worker}.`);
    server.close();
  }
  await browser.close();
  if (errors.length) { console.error('Page errors:\n' + errors.join('\n')); process.exit(1); }
  console.log('Browser smoke test passed.');
})().catch(e => { console.error(e); process.exit(1); });
