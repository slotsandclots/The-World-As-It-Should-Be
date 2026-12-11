'use strict';
// Life on the map (ROADMAP 14i, "The map comes alive"): the flat map shows the simulation moving,
// in the paper atlas's ink. Everything drawn here is read from the simulation, never invented:
//   - ships and goods trains carry the real trade flows (tradeflows.js), from seller to buyer,
//     by sea where the sea is shorter, more of them on a busier lane;
//   - factory chimneys smoke while their works run (buildings' `active`), and go cold when they stand idle;
//   - building sites rise where projects are under way (econ.projects), and a flag goes up when one opens;
//   - columns of people walk where this season's migrants go (peoples.js migrate(), game._moves):
//     ink for moves at home, rust for emigrants, dark red for people fleeing occupation.
// Hovering any of them says what it is. Its own canvas under the labels; 2D map only (the 3D
// tabletop has its own trains and ships). A button on the map's zoom bar turns it off; it holds
// still under "reduced motion". DOM-side: not a simulation file.

const MAPLIFE = {
  LANES: 26,        // trade lanes drawn (busiest first)
  TREKS: 30,        // migrant columns drawn (largest first)
  WORKS: 40,        // industrial centres drawn (largest first)
  TREK_MIN: 300,    // people in a season's journey before it shows
  SEA_COST: 0.32,   // a sea tile costs this much against a land tile when routing goods
  PORT_COST: 2.5,   // and changing between land and sea (loading at a port) costs this
  ROUTE_BUDGET_MS: 6, // routing work per frame, so a new world never stalls a frame
  OPENING_MS: 3200, // how long the flag of a newly opened works flies
};

const LIFE_INK = [62, 44, 30];
const LIFE_MINE = [150, 88, 18];

// A small binary heap for routing.
class LifeHeap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(key, val) {
    const k = this.k, v = this.v; let i = k.length; k.push(key); v.push(val);
    while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
    k[i] = key; v[i] = val;
  }
  pop() {
    const k = this.k, v = this.v, top = v[0], lk = k.pop(), lv = v.pop(), n = k.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1; if (c >= n) break;
        if (c + 1 < n && k[c + 1] < k[c]) c++;
        if (k[c] >= lk) break;
        k[i] = k[c]; v[i] = v[c]; i = c;
      }
      k[i] = lk; v[i] = lv;
    }
    return top;
  }
}

// The cheapest way for goods between two tiles: overland, by sea, or both (8-way, tile costs above).
// Returns { pts: [[x, y, sea]], lens, total } in tile coordinates, or null.
function lifeRoute(world, a, b) {
  const { W, H, land } = world, N = W * H;
  const dist = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N);
  const heap = new LifeHeap();
  dist[a] = 0; heap.push(0, a);
  const bx = b % W, by = (b / W) | 0;
  const SEA = MAPLIFE.SEA_COST, PORT = MAPLIFE.PORT_COST;
  const h = t => Math.hypot((t % W) - bx, ((t / W) | 0) - by) * SEA;
  const DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1];
  while (heap.size) {
    const t = heap.pop();
    if (t === b) break;
    if (done[t]) continue; // a stale entry: this tile was already settled
    done[t] = 1;
    const x = t % W, y = (t / W) | 0;
    for (let k = 0; k < 8; k++) {
      const nx = x + DX[k], ny = y + DY[k];
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const u = ny * W + nx, step = k < 4 ? 1 : 1.4142;
      let c = (land[u] ? 1 : SEA) * step;
      if (land[u] !== land[t]) c += PORT;
      const d = dist[t] + c;
      if (d < dist[u]) { dist[u] = d; prev[u] = t; heap.push(d + h(u), u); }
    }
  }
  if (prev[b] < 0 && a !== b) return null;
  const raw = [];
  for (let t = b; t >= 0; t = prev[t]) { raw.push([(t % W) + 0.5, ((t / W) | 0) + 0.5, land[t] ? 0 : 1]); if (t === a) break; }
  raw.reverse();
  // Thin out and round the tile steps into a smooth course (two Chaikin passes).
  let pts = raw.filter((p, i) => i % 2 === 0 || i === raw.length - 1);
  for (let pass = 0; pass < 2 && pts.length > 2; pass++) {
    const out = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1];
      out.push([p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25, p[2]]);
      out.push([p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75, q[2]]);
    }
    out.push(pts[pts.length - 1]);
    pts = out;
  }
  const lens = new Float32Array(pts.length);
  for (let i = 1; i < pts.length; i++) lens[i] = lens[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return { pts, lens, total: lens[pts.length - 1] || 0 };
}

// Point, heading and whether it is at sea, at distance d along a route.
function lifeSample(r, d) {
  const { pts, lens, total } = r;
  d = Math.max(0, Math.min(total, d));
  let lo = 0, hi = pts.length - 1;
  while (lo + 1 < hi) { const m = (lo + hi) >> 1; if (lens[m] <= d) lo = m; else hi = m; }
  const a = pts[lo], b = pts[hi], seg = Math.max(1e-6, lens[hi] - lens[lo]), u = (d - lens[lo]) / seg;
  return { x: a[0] + (b[0] - a[0]) * u, y: a[1] + (b[1] - a[1]) * u, dx: b[0] - a[0], dy: b[1] - a[1], sea: u < 0.5 ? a[2] : b[2] };
}

function lifeHash(a, b) { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); }

// What the map should show this week, read from the game.
function lifeSnapshot(game) {
  const provs = game.world.provinces, now = game.month + ((typeof App !== 'undefined' && App.day) ? (App.day - 1) / 30 : 0);
  const BM = typeof ECON !== 'undefined' && ECON.BUILD_MONTHS ? ECON.BUILD_MONTHS : 6;
  // Building sites, one per province.
  const sites = {}, keys = new Set();
  for (const c of game.countries) {
    if (!c.alive || !c.econ || !c.econ.projects) continue;
    for (const pr of c.econ.projects) {
      const p = provs[pr.prov];
      if (!p) continue;
      keys.add(c.id + ':' + pr.prov + ':' + pr.t + ':' + pr.done);
      const s = sites[pr.prov] || (sites[pr.prov] = { prov: pr.prov, owner: c.id, n: 0, types: {}, prog: 0, left: Infinity });
      s.n++; s.types[pr.t] = (s.types[pr.t] || 0) + 1;
      const prog = Math.max(0, Math.min(1, 1 - (pr.done - now) / BM));
      if (prog > s.prog) s.prog = prog;
      s.left = Math.min(s.left, Math.max(0, pr.done - game.month));
    }
  }
  // Works: industry smokes while it runs; extraction and farms are not drawn here.
  const works = [];
  for (const p of provs) {
    if (p.owner < 0 || !p.buildings || !p.buildings.length) continue;
    let run = 0, idle = 0; const types = {};
    for (const b of p.buildings) {
      const def = BUILDINGS[b.t];
      if (!def || def.kind !== 'Industry' || !(b.level > 0)) continue;
      const a = b.active == null ? 1 : b.active;
      run += b.level * a; idle += b.level * (1 - a);
      types[b.t] = (types[b.t] || 0) + b.level;
    }
    if (run + idle < 0.5) continue;
    works.push({ prov: p.id, owner: p.owner, run, idle, types });
  }
  // Industry is everywhere in a modern world: draw the industrial centres, the biggest fifth or so.
  works.sort((a, b) => (b.run + b.idle) - (a.run + a.idle));
  const keep = Math.max(8, Math.min(MAPLIFE.WORKS, Math.round(works.length * 0.22)));
  works.length = Math.min(works.length, keep);
  // Trade lanes, both ways.
  const lanes = [];
  if (typeof tradePairs === 'function') {
    const pairs = tradePairs(game, -1).filter(p => game.countries[p.a].alive && game.countries[p.b].alive).slice(0, MAPLIFE.LANES);
    const vmax = pairs.length ? pairs[0].v : 1;
    for (const p of pairs) lanes.push({ a: p.a, b: p.b, ab: p.ab, ba: p.ba, goodsAB: p.goodsAB, goodsBA: p.goodsBA, share: p.v / vmax });
  }
  // This season's journeys.
  const treks = [];
  const mv = game._moves;
  if (mv && mv.by) {
    const list = Object.values(mv.by).filter(m => m.n >= MAPLIFE.TREK_MIN && provs[m.from] && provs[m.to]);
    list.sort((x, y) => y.n - x.n);
    for (const m of list.slice(0, MAPLIFE.TREKS)) {
      const abroad = provs[m.from].owner !== provs[m.to].owner;
      treks.push(Object.assign({ abroad, since: mv.month }, m));
    }
  }
  return { game, month: game.month, week: game.week, sites, keys, works, lanes, treks };
}

const MapLife = {
  canvas: null, ctx: null, on: true, raf: 0, snap: null, snapKey: '',
  routes: new Map(), routeWorld: null, routeQueue: [], openings: [], hits: [], t0: 0,

  init() {
    if (typeof document === 'undefined' || this.canvas) return;
    const wrap = document.getElementById('map-wrap'), labels = document.getElementById('labels');
    if (!wrap || !labels) return;
    try { this.on = localStorage.getItem('mapLife') !== 'off'; } catch (e) { /* private window */ }
    const cv = document.createElement('canvas');
    cv.id = 'map-life';
    cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2';
    wrap.insertBefore(cv, labels);
    this.canvas = cv; this.ctx = cv.getContext('2d');
    this.t0 = performance.now();
    const bar = document.getElementById('map-zoom');
    if (bar && !document.getElementById('life-btn')) {
      const b = document.createElement('button');
      b.id = 'life-btn'; b.className = 'wv-btn';
      b.setAttribute('aria-label', 'Life on the map');
      b.innerHTML = '<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 17.5V10l4 2.5V10l4 2.5V6.5h3v11z"/><path d="M13 4.5c.8-1.6 2.6-1.8 3.4-.8M14.6 2.2c.9-.8 2.2-.6 2.9.3"/></svg>';
      b.addEventListener('click', () => this.toggle());
      bar.appendChild(b);
      this.btn = b;
    }
    this.syncBtn();
    this.kick();
  },

  syncBtn() {
    if (!this.btn) return;
    this.btn.classList.toggle('active', this.on);
    this.btn.title = this.on
      ? 'Life on the map ON: ships and trains carry real trade, factories smoke while they run, building sites rise, migrants walk. Click to hide'
      : 'Life on the map OFF. Click to show trade traffic, factory smoke, building sites and people on the move';
  },

  toggle(v) {
    this.on = v == null ? !this.on : !!v;
    try { localStorage.setItem('mapLife', this.on ? 'on' : 'off'); } catch (e) { /* private window */ }
    this.syncBtn();
    this.kick();
  },

  reduced() {
    if (typeof Settings !== 'undefined' && Settings.isReducedMotion && Settings.isReducedMotion()) return true;
    return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  },

  active() {
    if (!this.on || typeof App === 'undefined' || !App.game || !App.renderer || !App.renderer.world) return false;
    return !(App.map3d && App.map3d.active);
  },

  // Starts the frame loop if it is not running.
  kick() {
    if (this.raf || typeof requestAnimationFrame !== 'function') return;
    this.raf = requestAnimationFrame(t => { this.raf = 0; this.frame(t); });
  },

  frame(t) {
    const live = this.active();
    this.draw(t, live);
    // Keep moving while there is something to move; reduced motion draws once per change instead.
    // When off, in 3D or before a game starts, look again twice a second.
    if (live && !this.reduced() && !document.hidden) this.kick();
    else if (!this._wait) this._wait = setTimeout(() => { this._wait = 0; this.kick(); }, 500);
  },

  refresh(game) {
    const key = game.month + ':' + (game.week || 0) + ':' + (game._moves ? game._moves.month : -1);
    if (this.snap && this.snap.game === game && this.snapKey === key) return;
    const prev = this.snap && this.snap.game === game ? this.snap : null;
    this.snap = lifeSnapshot(game);
    this.snapKey = key;
    // A project that is gone and was due is a works that just opened: raise its flag.
    if (prev && !this.reduced()) {
      for (const k of prev.keys) {
        if (this.snap.keys.has(k)) continue;
        const [cid, prov, , done] = k.split(':').map(Number);
        if (done <= game.month && !this.openings.some(o => o.prov === prov)) this.openings.push({ prov, cid, born: performance.now() });
      }
      if (this.openings.length > 24) this.openings.splice(0, this.openings.length - 24);
    }
    if (this.routeWorld !== game.world) { this.routeWorld = game.world; this.routes.clear(); }
  },

  route(game, a, b) {
    const key = a + ':' + b, r = this.routes.get(key);
    if (r !== undefined) return r;
    if (!this.routeQueue.includes(key)) this.routeQueue.push(key);
    return null;
  },

  // Works out a few queued routes within the frame's budget.
  routeSome(game) {
    const start = performance.now(), provs = game.world.provinces, W = game.world.W;
    while (this.routeQueue.length && performance.now() - start < MAPLIFE.ROUTE_BUDGET_MS) {
      const key = this.routeQueue.shift();
      const [a, b] = key.split(':').map(Number), A = game.countries[a], B = game.countries[b];
      const pa = A && provs[A.capital], pb = B && provs[B.capital];
      if (!pa || !pb) { this.routes.set(key, false); continue; }
      const r = lifeRoute(game.world, Math.floor(pa.ly) * W + Math.floor(pa.lx), Math.floor(pb.ly) * W + Math.floor(pb.lx));
      this.routes.set(key, r && r.total > 2 ? r : false);
    }
  },

  draw(now, live) {
    const cv = this.canvas;
    if (!cv) return;
    const wrap = cv.parentElement, wr = wrap.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(wr.width * dpr) || cv.height !== Math.round(wr.height * dpr)) {
      cv.width = Math.round(wr.width * dpr); cv.height = Math.round(wr.height * dpr);
    }
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, wr.width, wr.height);
    this.hits = [];
    if (!live) return;
    const game = App.game, world = App.renderer.world;
    if (game.world !== world) return;
    this.refresh(game);
    this.routeSome(game);
    const mr = App.renderer.canvas.getBoundingClientRect();
    const fx = mr.width / world.W, fy = mr.height / world.H;
    const ox = mr.left - wr.left, oy = mr.top - wr.top;
    const P = (x, y) => [ox + x * fx, oy + y * fy];
    const vis = (x, y, m) => x > -m && y > -m && x < wr.width + m && y < wr.height + m;
    const T = this.reduced() ? 0 : (now - this.t0) / 1000;
    // Glyph size follows the zoom, within reason; at the widest view things are small and few.
    const zs = Math.max(0.75, Math.min(2.4, fx / 4.5));
    const me = UI && !UI.choosing ? game.player : -1;
    const spacing = typeof provinceSpacing === 'function' ? provinceSpacing(game) : 8;
    const provs = world.provinces, snap = this.snap;
    // Each province's glyphs sit a little away from its centre (capital stars and city rings are there).
    const spot = (prov, slot) => {
      const p = provs[prov], ang = lifeHash(prov, slot) * Math.PI * 2, rr = spacing * (0.22 + 0.1 * slot);
      return [p.lx + 0.5 + Math.cos(ang) * rr, p.ly + 0.5 + Math.sin(ang) * rr * 0.8];
    };
    const ink = (rgb, a) => `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a.toFixed(3)})`;

    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    this.drawLanes(ctx, game, snap, P, vis, T, zs, me, ink);
    this.drawTreks(ctx, game, snap, P, vis, T, zs, ink);
    this.drawWorks(ctx, game, snap, P, vis, T, zs, me, ink, spot);
    this.drawSites(ctx, game, snap, P, vis, T, zs, me, ink, spot);
    this.drawOpenings(ctx, game, P, vis, now, zs, ink, spot);
    ctx.restore();
  },

  // Ships at sea and goods trains on land, along each lane, from seller to buyer.
  drawLanes(ctx, game, snap, P, vis, T, zs, me, ink) {
    for (const L of snap.lanes) {
      const r = this.route(game, L.a, L.b);
      if (!r) continue;
      const mine = L.a === me || L.b === me, col = mine ? LIFE_MINE : LIFE_INK;
      // A faint dotted sea-lane where ships sail, as an atlas marks its packet routes.
      ctx.setLineDash([1.2, 4.5]);
      ctx.strokeStyle = ink(col, 0.14 + 0.16 * L.share);
      ctx.lineWidth = 1;
      ctx.beginPath();
      let pen = false;
      for (const pt of r.pts) {
        if (!pt[2]) { pen = false; continue; }
        const q = P(pt[0], pt[1]);
        if (pen) ctx.lineTo(q[0], q[1]); else { ctx.moveTo(q[0], q[1]); pen = true; }
      }
      ctx.stroke();
      ctx.setLineDash([]);
      const tot = L.ab + L.ba;
      for (const dir of [1, -1]) {
        const v = dir > 0 ? L.ab : L.ba;
        if (!(v > 0)) continue;
        // More traffic on a busier lane: 1 to 5 each way.
        const n = Math.max(1, Math.min(5, Math.round(1 + 4 * Math.sqrt(L.share * v / tot))));
        const speed = 2.2; // tiles a second
        for (let i = 0; i < n; i++) {
          const ph = lifeHash(L.a * 31 + L.b, i * 7 + (dir > 0 ? 1 : 2));
          const u = ((T * speed / r.total) + ph + i / n) % 1;
          const d = (dir > 0 ? u : 1 - u) * r.total;
          const s = lifeSample(r, d);
          const q = P(s.x, s.y);
          if (!vis(q[0], q[1], 20)) continue;
          // Fade in at the quay and out at arrival.
          const fade = Math.min(1, u * 8, (1 - u) * 8);
          const hx = s.dx * dir, hy = s.dy * dir;
          if (s.sea) this.ship(ctx, q[0], q[1], hx, 4.2 * zs, ink(col, 0.82 * fade), ink([244, 236, 216], 0.7 * fade));
          else this.train(ctx, q[0], q[1], Math.atan2(hy, hx), 3.6 * zs, ink(col, 0.85 * fade));
          const from = dir > 0 ? L.a : L.b, to = dir > 0 ? L.b : L.a;
          this.hits.push({ x: q[0], y: q[1], r: 6 * zs, kind: 'trade', from, to, v, goods: dir > 0 ? L.goodsAB : L.goodsBA, sea: s.sea });
        }
      }
    }
  },

  // A small ink steamer, bow toward its heading (mirrored only: an atlas never tilts its ships).
  ship(ctx, x, y, hx, s, col, paper) {
    ctx.save();
    ctx.translate(x, y);
    if (hx < 0) ctx.scale(-1, 1);
    ctx.fillStyle = paper; ctx.strokeStyle = col; ctx.lineWidth = Math.max(0.8, s * 0.2);
    ctx.beginPath();
    ctx.moveTo(-s * 1.4, -s * 0.15); ctx.lineTo(s * 1.5, -s * 0.15); ctx.lineTo(s * 1.0, s * 0.55); ctx.lineTo(-s * 1.15, s * 0.55); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = col;
    ctx.fillRect(-s * 0.3, -s * 0.85, s * 0.45, s * 0.7);
    ctx.beginPath(); ctx.moveTo(-s * 0.95, -s * 0.15); ctx.lineTo(-s * 0.95, -s * 1.25); ctx.stroke();
    // A wake behind it.
    ctx.lineWidth = Math.max(0.6, s * 0.12);
    ctx.beginPath(); ctx.moveTo(-s * 1.6, s * 0.75); ctx.lineTo(-s * 3.0, s * 0.75); ctx.moveTo(-s * 1.8, s * 1.05); ctx.lineTo(-s * 2.6, s * 1.05); ctx.stroke();
    ctx.restore();
  },

  // An engine and two wagons, along the heading.
  train(ctx, x, y, ang, s, col) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(ang);
    ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = Math.max(0.6, s * 0.14);
    // Engine: boiler, cab and stack; then two wagons, with couplings.
    ctx.fillRect(-s * 0.1, -s * 0.42, s * 1.25, s * 0.84);
    ctx.fillRect(-s * 0.55, -s * 0.55, s * 0.5, s * 1.1);
    ctx.beginPath(); ctx.arc(s * 0.85, 0, s * 0.3, 0, Math.PI * 2); ctx.fillStyle = 'rgba(244,236,216,0.8)'; ctx.fill();
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.moveTo(-s * 0.55, 0); ctx.lineTo(-s * 0.9, 0); ctx.moveTo(-s * 2.2, 0); ctx.lineTo(-s * 2.45, 0); ctx.stroke();
    ctx.strokeRect(-s * 2.2, -s * 0.42, s * 1.3, s * 0.84);
    ctx.fillRect(-s * 3.75, -s * 0.42, s * 1.3, s * 0.84);
    ctx.restore();
  },

  // People on foot along this season's moves: ink at home, rust abroad, dark red in flight.
  drawTreks(ctx, game, snap, P, vis, T, zs, ink) {
    const provs = game.world.provinces;
    // A season's moves walk for three months, then the column thins away.
    const age = Math.max(0, game.month + ((App.day || 1) - 1) / 30 - (snap.treks.length ? snap.treks[0].since : game.month));
    const life = Math.max(0, Math.min(1, 1.25 - age / 3));
    if (life <= 0) return;
    for (const m of snap.treks) {
      const A = provs[m.from], B = provs[m.to];
      const ax = A.lx + 0.5, ay = A.ly + 0.5, bx = B.lx + 0.5, by = B.ly + 0.5;
      const len = Math.hypot(bx - ax, by - ay);
      if (len < 1) continue;
      const nx = -(by - ay) / len, ny = (bx - ax) / len, bend = (lifeHash(m.from, m.to) - 0.5) * len * 0.3;
      const cx = (ax + bx) / 2 + nx * bend, cy = (ay + by) / 2 + ny * bend;
      const col = m.fleeing ? [128, 26, 20] : m.abroad ? [150, 70, 34] : LIFE_INK;
      const n = Math.max(2, Math.min(7, Math.round(Math.log10(m.n) * 1.6 - 2)));
      const speed = 0.9 / len;
      for (let i = 0; i < n; i++) {
        const u = (T * speed + i / n + lifeHash(m.to, i)) % 1, w = 1 - u;
        const x = w * w * ax + 2 * w * u * cx + u * u * bx, y = w * w * ay + 2 * w * u * cy + u * u * by;
        const q = P(x, y);
        if (!vis(q[0], q[1], 10)) continue;
        const fade = Math.min(1, u * 6, (1 - u) * 6) * life;
        this.walker(ctx, q[0], q[1], 3 * zs, T * 7 + i, ink(col, 0.85 * fade), bx < ax);
        if (i === 0) this.hits.push({ x: q[0], y: q[1], r: 6 * zs, kind: 'trek', m });
      }
    }
  },

  walker(ctx, x, y, s, step, col, left) {
    const sw = Math.sin(step) * s * 0.45;
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = Math.max(0.8, s * 0.32);
    ctx.beginPath(); ctx.arc(x, y - s * 1.55, s * 0.36, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x, y - s * 1.15); ctx.lineTo(x, y - s * 0.2);
    ctx.moveTo(x, y - s * 0.2); ctx.lineTo(x + sw, y + s * 0.6);
    ctx.moveTo(x, y - s * 0.2); ctx.lineTo(x - sw, y + s * 0.6);
    ctx.stroke();
    // A bundle on a stick over the shoulder.
    const k = left ? -1 : 1;
    ctx.beginPath(); ctx.moveTo(x, y - s * 0.95); ctx.lineTo(x - k * s * 0.7, y - s * 1.7); ctx.stroke();
    ctx.beginPath(); ctx.arc(x - k * s * 0.8, y - s * 1.75, s * 0.3, 0, Math.PI * 2); ctx.fill();
  },

  // Factory roofs with chimneys; smoke while the works run, none when they stand idle.
  drawWorks(ctx, game, snap, P, vis, T, zs, me, ink, spot) {
    const maxRun = snap.works.reduce((m, w) => Math.max(m, w.run + w.idle), 1);
    for (const w of snap.works) {
      const [tx, ty] = spot(w.prov, 1), q = P(tx, ty);
      if (!vis(q[0], q[1], 40)) continue;
      const size = w.run + w.idle, s = (2.4 + 2.6 * Math.sqrt(size / maxRun)) * zs;
      // At the widest view, only the bigger works show.
      if (zs < 0.95 && size < maxRun * 0.3) continue;
      const col = w.owner === me ? LIFE_MINE : LIFE_INK;
      const share = w.run / size;
      // Smoke first, so the roofs sit over it.
      const puffs = Math.round(Math.min(9, 3 + w.run * 0.08) * share);
      const wind = 0.55 + 0.25 * Math.sin(T * 0.13 + w.prov);
      for (let i = 0; i < puffs; i++) {
        const a = (T * 0.22 + i / puffs + lifeHash(w.prov, i) * 0.08) % 1;
        const px = q[0] + s * 0.92 + a * s * 3.4 * wind + Math.sin(a * 6 + i) * s * 0.15, py = q[1] - s * 1.6 - a * s * 2.8;
        ctx.beginPath(); ctx.arc(px, py, s * (0.22 + a * 0.62), 0, Math.PI * 2);
        ctx.fillStyle = ink([86, 76, 66], 0.42 * Math.pow(1 - a, 1.3) * (0.4 + 0.6 * share));
        ctx.fill();
      }
      // Sawtooth roof and chimney.
      ctx.fillStyle = ink([244, 236, 216], 0.75); ctx.strokeStyle = ink(col, share > 0.15 ? 0.85 : 0.45);
      ctx.lineWidth = Math.max(0.8, s * 0.16);
      ctx.beginPath();
      ctx.moveTo(q[0] - s * 1.2, q[1] + s * 0.5); ctx.lineTo(q[0] - s * 1.2, q[1] - s * 0.1);
      ctx.lineTo(q[0] - s * 0.6, q[1] - s * 0.6); ctx.lineTo(q[0] - s * 0.6, q[1] - s * 0.1);
      ctx.lineTo(q[0], q[1] - s * 0.6); ctx.lineTo(q[0], q[1] - s * 0.1);
      ctx.lineTo(q[0] + s * 0.7, q[1] - s * 0.1); ctx.lineTo(q[0] + s * 0.7, q[1] - s * 1.5);
      ctx.lineTo(q[0] + s * 1.15, q[1] - s * 1.5); ctx.lineTo(q[0] + s * 1.15, q[1] + s * 0.5);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      this.hits.push({ x: q[0], y: q[1] - s * 0.4, r: s * 1.4, kind: 'works', w });
    }
  },

  // Building sites: a crane over a frame that fills in as the work goes on.
  drawSites(ctx, game, snap, P, vis, T, zs, me, ink, spot) {
    for (const k in snap.sites) {
      const st = snap.sites[k];
      const [tx, ty] = spot(st.prov, 2), q = P(tx, ty);
      if (!vis(q[0], q[1], 30)) continue;
      if (zs < 0.95 && st.owner !== me && st.n < 3) continue;
      const s = (2.6 + Math.min(2, Math.sqrt(st.n) * 0.5)) * zs, col = st.owner === me ? LIFE_MINE : LIFE_INK;
      const [x, y] = q;
      ctx.strokeStyle = ink(col, 0.8); ctx.lineWidth = Math.max(0.7, s * 0.14);
      // The rising frame: walls fill up to the work done.
      const fw = s * 1.6, fh = s * 1.3;
      ctx.fillStyle = ink(col, 0.32);
      ctx.fillRect(x - fw / 2, y - fh * st.prog, fw, fh * st.prog);
      ctx.strokeRect(x - fw / 2, y - fh, fw, fh);
      ctx.beginPath(); ctx.moveTo(x - fw / 2, y - fh); ctx.lineTo(x + fw / 2, y); ctx.moveTo(x + fw / 2, y - fh); ctx.lineTo(x - fw / 2, y); ctx.stroke();
      // The crane, its jib slowly swinging and the hook bobbing.
      const mx = x + fw / 2 + s * 0.35, top = y - fh - s * 1.4;
      ctx.beginPath(); ctx.moveTo(mx, y); ctx.lineTo(mx, top); ctx.stroke();
      const sw = Math.cos(T * 0.5 + st.prov) * 0.85, jx = mx - s * 2.0 * sw, cx2 = mx + s * 0.6 * sw;
      ctx.beginPath(); ctx.moveTo(cx2, top); ctx.lineTo(jx, top); ctx.stroke();
      const hook = top + s * (0.7 + 0.35 * Math.sin(T * 1.3 + st.prov));
      ctx.lineWidth = Math.max(0.5, s * 0.08);
      ctx.beginPath(); ctx.moveTo(jx, top); ctx.lineTo(jx, hook); ctx.stroke();
      ctx.fillStyle = ink(col, 0.85); ctx.fillRect(jx - s * 0.18, hook, s * 0.36, s * 0.3);
      if (st.n > 1 && zs > 1.05) {
        ctx.font = `italic ${Math.round(Math.max(9, s * 1.5))}px 'EB Garamond', Georgia, serif`;
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.lineWidth = 2.4; ctx.strokeStyle = 'rgba(244,236,216,0.8)';
        ctx.strokeText('×' + st.n, mx + s * 0.6, y - s * 0.3);
        ctx.fillStyle = ink(col, 0.9); ctx.fillText('×' + st.n, mx + s * 0.6, y - s * 0.3);
      }
      this.hits.push({ x, y: y - fh / 2, r: s * 1.8, kind: 'site', st });
    }
  },

  // A pennant run up the pole where works just opened, with a ring like a cheer.
  drawOpenings(ctx, game, P, vis, now, zs, ink, spot) {
    this.openings = this.openings.filter(o => now - o.born < MAPLIFE.OPENING_MS);
    for (const o of this.openings) {
      const [tx, ty] = spot(o.prov, 2), q = P(tx, ty);
      if (!vis(q[0], q[1], 30)) continue;
      const u = (now - o.born) / MAPLIFE.OPENING_MS, s = 3.2 * zs;
      const col = o.cid === (UI && !UI.choosing ? game.player : -1) ? LIFE_MINE : [40, 96, 60];
      const a = Math.min(1, (1 - u) * 3);
      ctx.strokeStyle = ink(col, 0.5 * a * (1 - u)); ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(q[0], q[1] - s, s * (1 + u * 4), 0, Math.PI * 2); ctx.stroke();
      const rise = Math.min(1, u * 2.5);
      ctx.strokeStyle = ink(LIFE_INK, 0.9 * a); ctx.lineWidth = Math.max(0.8, s * 0.18);
      ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.lineTo(q[0], q[1] - s * 3.2); ctx.stroke();
      const fy = q[1] - s * (0.6 + 2.6 * rise), flap = Math.sin(now / 120) * s * 0.25;
      ctx.fillStyle = ink(col, 0.95 * a);
      ctx.beginPath(); ctx.moveTo(q[0], fy); ctx.lineTo(q[0] + s * 1.5, fy + s * 0.35 + flap); ctx.lineTo(q[0], fy + s * 0.8); ctx.closePath(); ctx.fill();
    }
  },

  // What is under the mouse, in overlay coordinates.
  hitAt(x, y) {
    let best = null, bd = Infinity;
    for (const h of this.hits) {
      const d = Math.hypot(x - h.x, y - h.y);
      if (d < h.r && d < bd) { bd = d; best = h; }
    }
    return best;
  },

  tipHtml(h) {
    const g = App.game, provs = g.world.provinces, C = id => g.countries[id];
    const bname = t => (BUILDINGS[t] && BUILDINGS[t].name) || t;
    const list = (o, f) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => f(k) + (n > 1 ? ' ×' + Math.round(n) : '')).join(', ');
    if (h.kind === 'trade') {
      const tot = Object.values(h.goods || {}).reduce((s, v) => s + v, 0) || 1;
      const goods = Object.entries(h.goods || {}).sort((a, b) => b[1] - a[1]).slice(0, 3)
        .map(([gi, v]) => `${esc(GOODS[GOOD_KEYS[gi]].name.toLowerCase())} ${Math.round(v / tot * 100)}%`).join(', ');
      return `<b>${h.sea ? 'A ship' : 'A goods train'}: ${esc(C(h.from).name)} → ${esc(C(h.to).name)}</b><br>${esc(C(h.from).name)} sells ${esc(C(h.to).name)} ${fmtFlow(h.v)}/mo${goods ? ': ' + goods : ''}.<br><span class="muted">More ships on a busier lane. Trade map mode shows every partner.</span>`;
    }
    if (h.kind === 'works') {
      const w = h.w, p = provs[w.prov], share = w.run / (w.run + w.idle);
      const state = share > 0.85 ? 'working' : share > 0.15 ? `running at ${Math.round(share * 100)}%` : 'standing idle: no smoke';
      return `<b>Works in ${esc(p.name)}</b> <span class="muted">· ${esc(C(w.owner).name)}</span><br>${list(w.types, bname)}<br>${state}<br><span class="muted">Smoke means the works run; it stops when they lack inputs, buyers or money.</span>`;
    }
    if (h.kind === 'site') {
      const st = h.st, p = provs[st.prov];
      const left = st.left <= 0 ? 'opens this month' : `first opens in ${st.left} month${st.left === 1 ? '' : 's'}`;
      return `<b>Building in ${esc(p.name)}</b> <span class="muted">· ${esc(C(st.owner).name)}</span><br>${list(st.types, bname)}<br>${left}`;
    }
    if (h.kind === 'trek') {
      const m = h.m, A = provs[m.from], B = provs[m.to];
      const why = m.fleeing ? 'fleeing occupation' : m.abroad ? `emigrating from ${esc(C(A.owner).name)} to ${esc(C(B.owner).name)}` : 'moving for work and better living';
      return `<b>On the move: ${esc(A.name)} → ${esc(B.name)}</b><br>${fmtPopPlain(m.n)} people this season, ${why}.${m.dead >= 1 ? `<br><span class="bad">${fmtPopPlain(m.dead)} died on the way.</span>` : ''}`;
    }
    return '';
  },
};

// Installed when the page is ready (this file loads before ui.js), ahead of main.js starting the game.
function lifeInstall() {
  if (typeof UI === 'undefined' || UI._lifeWrapped) return;
  UI._lifeWrapped = true;
  const origInit = UI.init.bind(UI), origMove = UI.onMapMove.bind(UI);
  UI.init = function () { origInit(); MapLife.init(); };
  // Hovering a ship, a works, a building site or a column of migrants says what it is.
  UI.onMapMove = function (e) {
    if (MapLife.active() && App.game) {
      const wr = document.getElementById('map-wrap').getBoundingClientRect();
      const x = e.clientX - wr.left, y = e.clientY - wr.top, h = MapLife.hitAt(x, y);
      if (h) {
        const tip = document.getElementById('map-tooltip');
        tip.innerHTML = MapLife.tipHtml(h);
        tip.classList.remove('hidden');
        let tx = x + 14, ty = y + 14;
        if (tx + tip.offsetWidth > wr.width - 8) tx = x - tip.offsetWidth - 14;
        if (ty + tip.offsetHeight > wr.height - 8) ty = y - tip.offsetHeight - 14;
        tip.style.left = tx + 'px'; tip.style.top = ty + 'px';
        return;
      }
    }
    return origMove(e);
  };
}
if (typeof window !== 'undefined' && typeof document !== 'undefined') window.addEventListener('DOMContentLoaded', lifeInstall);
