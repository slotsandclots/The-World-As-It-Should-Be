// The railways drawn on the map, in 2D and 3D, from the lines the nations have built (infra.js, p.rail).
//
// A province's railway level is what exists; this file decides where its track runs on the ground, so the
// map shows one network and both views show the same one. Two neighbouring provinces that both have a
// railway are joined by a track, routed over the land tiles like a surveyor would: around mountains
// and along valleys, never over the sea. Not every such pair gets its own track: the cheapest tracks
// join each group of railed provinces into one network (a branch line runs to its nearest railed
// neighbour), and a main or trunk line (level 2 or more at both ends) adds a direct track only where
// the network would otherwise make a long detour. So the map shows lines, not a mesh of triangles.
// The tracks depend only on the terrain (cached per world); the network is rebuilt when the levels
// change. No simulation state is changed here.

const RAILNET = {
  CLIMB: 18,      // cost of a step per unit of height climbed or descended (gradients are dear)
  HIGH: 0.45,     // above this height the ground is mountain (the tabletop's snow begins about here) ...
  HIGH_COST: 30,  // ... and a step there costs this much more per unit of height above it
  FOREIGN: 0.6,   // extra cost of a step through a third province's land (tracks keep to the two they join)
  MARGIN: 10,     // tiles searched beyond the box around the two towns, for a way around a range
  DETOUR: 1.6,    // a main line gets its own track when the network's way round is this much longer
  EPS: 1.2,       // the tile path is straightened where it stays within this many tiles of the route found
  SMOOTH: 3,      // passes of corner-cutting on the straightened path
};

// Straighten a tile path (Douglas-Peucker): long straight runs instead of a staircase of 45-degree steps,
// never further from the route found than eps tiles, so it still keeps off the heights it went around,
// and never across water.
function simplifyTrack(pts, eps, world) {
  const { W, provOf } = world;
  const dry = (a, b) => {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2);
    for (let s = 1; s < n; s++) {
      const x = Math.floor(a[0] + (b[0] - a[0]) * s / n), y = Math.floor(a[1] + (b[1] - a[1]) * s / n);
      if (provOf[y * W + x] < 0) return false;
    }
    return true;
  };
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    const [ax, ay] = pts[i], [bx, by] = pts[j];
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1;
    let far = -1, fd = eps;
    for (let k = i + 1; k < j; k++) {
      const d = Math.abs((pts[k][0] - ax) * dy - (pts[k][1] - ay) * dx) / L;
      if (d > fd) { fd = d; far = k; }
    }
    if (far < 0 && j - i > 1 && !dry(pts[i], pts[j])) far = (i + j) >> 1;
    if (far >= 0) { keep[far] = 1; stack.push([i, far], [far, j]); }
  }
  return pts.filter((_, k) => keep[k]);
}

const _railTracks = new WeakMap(); // world -> Map('a,b' -> track or null)

// The cheapest way over the land from the town of province a to the town of province b (A* on tiles).
// Returns { pts: [[x, y], ...] in map units, cost, maxH } or null when there is no way by land nearby.
function railTrack(world, aId, bId) {
  let cache = _railTracks.get(world);
  if (!cache) { cache = new Map(); _railTracks.set(world, cache); }
  const lo = Math.min(aId, bId), hi = Math.max(aId, bId), key = lo + ',' + hi;
  if (cache.has(key)) {
    const t = cache.get(key);
    if (!t || aId === lo) return t;
    return { pts: t.pts.slice().reverse(), cost: t.cost, maxH: t.maxH };
  }
  const t = routeTrack(world, lo, hi);
  cache.set(key, t);
  return t && aId !== lo ? { pts: t.pts.slice().reverse(), cost: t.cost, maxH: t.maxH } : t;
}

function routeTrack(world, aId, bId) {
  const { W, H, provOf, height, provinces } = world;
  const A = provinces[aId], B = provinces[bId];
  if (!A || !B) return null;
  const x0 = Math.max(0, Math.min(A.lx, B.lx) - RAILNET.MARGIN), x1 = Math.min(W - 1, Math.max(A.lx, B.lx) + RAILNET.MARGIN);
  const y0 = Math.max(0, Math.min(A.ly, B.ly) - RAILNET.MARGIN), y1 = Math.min(H - 1, Math.max(A.ly, B.ly) + RAILNET.MARGIN);
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1, n = bw * bh;
  const g = new Float64Array(n).fill(Infinity), from = new Int32Array(n).fill(-1), closed = new Uint8Array(n);
  const hAt = t => (height ? Math.max(0, height[t]) : 0);
  const loc = (x, y) => (y - y0) * bw + (x - x0);
  const start = loc(A.lx, A.ly), goal = loc(B.lx, B.ly);
  const gx = B.lx, gy = B.ly;
  // A binary heap of [f, index].
  const heap = [];
  const push = (f, i) => {
    heap.push([f, i]);
    let k = heap.length - 1;
    while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1, r = l + 1;
        let m = k;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]]; k = m;
      }
    }
    return top;
  };
  g[start] = 0;
  push(Math.hypot(gx - A.lx, gy - A.ly), start);
  while (heap.length) {
    const [, i] = pop();
    if (closed[i]) continue;
    closed[i] = 1;
    if (i === goal) break;
    const x = (i % bw) + x0, y = ((i / bw) | 0) + y0, t = y * W + x, h = hAt(t);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < x0 || nx > x1 || ny < y0 || ny > y1) continue;
      const nt = ny * W + nx, np = provOf[nt];
      if (np < 0) continue;
      // A diagonal step may not squeeze between two water tiles (a strait).
      if (dx && dy && provOf[y * W + nx] < 0 && provOf[ny * W + x] < 0) continue;
      const j = loc(nx, ny);
      if (closed[j]) continue;
      const nh = hAt(nt), len = dx && dy ? Math.SQRT2 : 1;
      let c = len * (1 + RAILNET.CLIMB * Math.abs(nh - h) + RAILNET.HIGH_COST * Math.max(0, nh - RAILNET.HIGH));
      if (np !== aId && np !== bId) c += len * RAILNET.FOREIGN;
      const ng = g[i] + c;
      if (ng < g[j]) { g[j] = ng; from[j] = i; push(ng + Math.hypot(gx - nx, gy - ny), j); }
    }
  }
  if (!isFinite(g[goal])) return null;
  let tiles = [];
  let maxH = 0;
  for (let i = goal; i >= 0; i = from[i]) {
    const x = (i % bw) + x0, y = ((i / bw) | 0) + y0;
    maxH = Math.max(maxH, hAt(y * W + x));
    tiles.push([x + 0.5, y + 0.5]);
    if (i === start) break;
  }
  tiles.reverse();
  tiles = simplifyTrack(tiles, RAILNET.EPS, world);
  // Cut the staircase corners of the tile path into a smooth line, keeping its two ends on the towns.
  for (let s = 0; s < RAILNET.SMOOTH && tiles.length > 2; s++) {
    const out = [tiles[0]];
    for (let k = 0; k < tiles.length - 1; k++) {
      const p = tiles[k], q = tiles[k + 1];
      out.push([p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25], [p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]);
    }
    out.push(tiles[tiles.length - 1]);
    tiles = out;
  }
  return { pts: tiles, cost: g[goal], maxH };
}

const _railNets = new WeakMap(); // game -> { sig, net }

// The railway network as it stands: { edges: [{ a, b, level, pts, cost }], sig }. The level of a track is
// the lesser of its two ends (a branch line to a trunk line is a branch line).
function railNetwork(game) {
  const world = game && game.world;
  if (!world) return { edges: [], sig: '' };
  const provs = world.provinces;
  let sig = '';
  for (const p of provs) sig += (p.owner >= 0 && p.rail > 0) ? p.rail : 0;
  const was = _railNets.get(game);
  if (was && was.sig === sig) return was.net;
  const net = buildRailNetwork(game, world, provs);
  net.sig = sig;
  _railNets.set(game, { sig, net });
  return net;
}

function buildRailNetwork(game, world, provs) {
  const railed = p => p && p.owner >= 0 && p.rail > 0;
  const sea = (a, b) => typeof isSeaLink === 'function' && isSeaLink(game, a, b);
  const cands = [];
  for (const p of provs) {
    if (!railed(p)) continue;
    for (const q of p.neighbors || []) {
      if (q <= p.id || !railed(provs[q]) || sea(p.id, q)) continue;
      const t = railTrack(world, p.id, q);
      if (t) cands.push({ a: p.id, b: q, level: Math.min(p.rail, provs[q].rail), pts: t.pts, cost: t.cost });
    }
  }
  cands.sort((x, y) => x.cost - y.cost || x.a - y.a || x.b - y.b);
  const par = new Map();
  const find = x => { let r = x; while (par.has(r) && par.get(r) !== r) r = par.get(r); par.set(x, r); return r; };
  const adj = new Map();
  const link = e => {
    for (const [u, v] of [[e.a, e.b], [e.b, e.a]]) { if (!adj.has(u)) adj.set(u, []); adj.get(u).push([v, e.cost]); }
  };
  // The cost of the way already built between two towns, searched no further than `limit`.
  const wayRound = (s, t, limit) => {
    const dist = new Map([[s, 0]]), done = new Set(), open = [[0, s]];
    while (open.length) {
      let bi = 0;
      for (let k = 1; k < open.length; k++) if (open[k][0] < open[bi][0]) bi = k;
      const [d, u] = open.splice(bi, 1)[0];
      if (done.has(u)) continue;
      if (u === t) return d;
      if (d > limit) return Infinity;
      done.add(u);
      for (const [v, c] of adj.get(u) || []) {
        const nd = d + c;
        if (nd < (dist.has(v) ? dist.get(v) : Infinity)) { dist.set(v, nd); open.push([nd, v]); }
      }
    }
    return Infinity;
  };
  const edges = [];
  for (const e of cands) {
    const ra = find(e.a), rb = find(e.b);
    if (ra !== rb) { par.set(ra, rb); link(e); edges.push(e); continue; }
    if (e.level >= 2 && wayRound(e.a, e.b, e.cost * RAILNET.DETOUR) > e.cost * RAILNET.DETOUR) { link(e); edges.push(e); }
  }
  return { edges };
}
