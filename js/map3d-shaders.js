'use strict';
// WebGL 2 GLSL3 shaders and deterministic cartographic / 3D world-detail builders.
// Interface only: reads world geometry and game colors without touching simulation state.

// ------------------------------------------------------------------ shared domain warp (JS + GLSL3)
function warpCoords(nx, ny, seed) {
  const w1x = (vnoise(nx * 1.3, ny * 1.3, seed) - 0.5) * 0.52;
  const w1y = (vnoise(nx * 1.3 + 31.7, ny * 1.3 + 17.3, seed) - 0.5) * 0.52;
  const w2x = (vnoise(nx * 4.2 + 7.1, ny * 4.2 + 13.9, seed + 3) - 0.5) * 0.14;
  const w2y = (vnoise(nx * 4.2 + 43.3, ny * 4.2 + 29.1, seed + 5) - 0.5) * 0.14;
  return [nx - 0.5 + w1x + w2x, ny - 0.5 + w1y + w2y];
}

function sampleWarpProvince(world, seed, nx, ny) {
  const { W, H, provOf } = world;
  const [u, v] = warpCoords(nx, ny, seed);
  const x0 = Math.floor(u), y0 = Math.floor(v);
  const fu = u - x0, fv = v - y0;
  const xa = clamp(x0, 0, W - 1), xb = clamp(x0 + 1, 0, W - 1);
  const ya = clamp(y0, 0, H - 1), yb = clamp(y0 + 1, 0, H - 1);
  const p00 = provOf[ya * W + xa], p10 = provOf[ya * W + xb];
  const p01 = provOf[yb * W + xa], p11 = provOf[yb * W + xb];
  const w00 = (1 - fu) * (1 - fv), w10 = fu * (1 - fv), w01 = (1 - fu) * fv, w11 = fu * fv;
  const landW = (p00 >= 0 ? w00 : 0) + (p10 >= 0 ? w10 : 0) + (p01 >= 0 ? w01 : 0) + (p11 >= 0 ? w11 : 0);
  if (landW < 0.5) return -1;
  let bestP = -1, bestW = -1;
  const ids = [p00, p10, p01, p11], ws = [w00, w10, w01, w11];
  for (let i = 0; i < 4; i++) {
    const id = ids[i];
    if (id < 0) continue;
    let sum = 0;
    for (let j = 0; j < 4; j++) if (ids[j] === id) sum += ws[j];
    if (sum > bestW) { bestW = sum; bestP = id; }
  }
  return bestP;
}

function sampleWarpLandWeight(world, seed, nx, ny) {
  const { W, H, provOf } = world;
  const [u, v] = warpCoords(nx, ny, seed);
  const x0 = Math.floor(u), y0 = Math.floor(v);
  const fu = u - x0, fv = v - y0;
  const xa = clamp(x0, 0, W - 1), xb = clamp(x0 + 1, 0, W - 1);
  const ya = clamp(y0, 0, H - 1), yb = clamp(y0 + 1, 0, H - 1);
  const w00 = (1 - fu) * (1 - fv), w10 = fu * (1 - fv), w01 = (1 - fu) * fv, w11 = fu * fv;
  return (provOf[ya * W + xa] >= 0 ? w00 : 0) + (provOf[ya * W + xb] >= 0 ? w10 : 0) +
         (provOf[yb * W + xa] >= 0 ? w01 : 0) + (provOf[yb * W + xb] >= 0 ? w11 : 0);
}

// ------------------------------------------------------------------ procedural geography fields (once per world)
function buildCoastFields(world) {
  const { W, H, provOf } = world, N = W * H;
  const seaD = new Float32Array(N).fill(255);
  const landD = new Float32Array(N).fill(255);
  const qSea = [], qLand = [];
  for (let i = 0; i < N; i++) {
    if (provOf[i] >= 0) { seaD[i] = 0; qSea.push(i); }
    else { landD[i] = 0; qLand.push(i); }
  }
  const bfs = (dist, q) => {
    for (let k = 0; k < q.length; k++) {
      const t = q[k], x = t % W, y = (t / W) | 0, nd = dist[t] + 1;
      if (nd > 36) continue;
      if (x > 0 && dist[t - 1] > nd) { dist[t - 1] = nd; q.push(t - 1); }
      if (x < W - 1 && dist[t + 1] > nd) { dist[t + 1] = nd; q.push(t + 1); }
      if (y > 0 && dist[t - W] > nd) { dist[t - W] = nd; q.push(t - W); }
      if (y < H - 1 && dist[t + W] > nd) { dist[t + W] = nd; q.push(t + W); }
    }
  };
  bfs(seaD, qSea);
  bfs(landD, qLand);
  return { seaD, landD };
}

// Smooth Chaikin corner-cutting for organic river and road polylines.
function smoothPolyline(pts, passes) {
  let cur = pts;
  for (let p = 0; p < (passes || 2); p++) {
    if (cur.length < 3) break;
    const next = [cur[0]];
    for (let i = 0; i < cur.length - 1; i++) {
      const a = cur[i], b = cur[i + 1];
      next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25, (a[2] || 0) * 0.75 + (b[2] || 0) * 0.25]);
      next.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75, (a[2] || 0) * 0.25 + (b[2] || 0) * 0.75]);
    }
    next.push(cur[cur.length - 1]);
    cur = next;
  }
  return cur;
}

const EARTH_RIVER_NAMES = [
  { name: 'Danube', lon: 21, lat: 45 }, { name: 'Rhine', lon: 7, lat: 50 }, { name: 'Elbe', lon: 12, lat: 52 },
  { name: 'Vistula', lon: 20, lat: 52 }, { name: 'Seine', lon: 2.5, lat: 49 }, { name: 'Loire', lon: 2, lat: 47 },
  { name: 'Po', lon: 11, lat: 45 }, { name: 'Dnieper', lon: 32, lat: 49 }, { name: 'Don', lon: 41, lat: 49 },
  { name: 'Volga', lon: 46, lat: 52 }, { name: 'Nile', lon: 31, lat: 21 }, { name: 'Niger', lon: 2, lat: 14 },
  { name: 'Congo', lon: 21, lat: 0 }, { name: 'Zambezi', lon: 28, lat: -16 }, { name: 'Mississippi', lon: -91, lat: 36 },
  { name: 'Missouri', lon: -102, lat: 45 }, { name: 'St. Lawrence', lon: -72, lat: 47 }, { name: 'Mackenzie', lon: -124, lat: 64 },
  { name: 'Yukon', lon: -152, lat: 64 }, { name: 'Colorado', lon: -112, lat: 36 }, { name: 'Columbia', lon: -120, lat: 46 },
  { name: 'Amazon', lon: -62, lat: -4 }, { name: 'Orinoco', lon: -65, lat: 7 }, { name: 'Paraná', lon: -58, lat: -27 },
  { name: 'Yangtze', lon: 112, lat: 30 }, { name: 'Yellow River', lon: 110, lat: 36 }, { name: 'Amur', lon: 129, lat: 49 },
  { name: 'Ganges', lon: 83, lat: 25 }, { name: 'Indus', lon: 70, lat: 29 }, { name: 'Mekong', lon: 105, lat: 15 },
  { name: 'Irrawaddy', lon: 95, lat: 21 }, { name: 'Euphrates', lon: 41, lat: 35 }, { name: 'Tigris', lon: 44, lat: 34 },
  { name: 'Ob', lon: 72, lat: 60 }, { name: 'Yenisei', lon: 90, lat: 60 }, { name: 'Lena', lon: 126, lat: 62 },
  { name: 'Kolyma', lon: 154, lat: 66 }, { name: 'Murray', lon: 143, lat: -35 },
];

const PROC_RIVER_NAMES = [
  'Vaelor', 'Aurelia', 'Solvane', 'Caledon', 'Mirel', 'Thalor', 'Oren', 'Kestrel', 'Alder', 'Vespera',
  'Linden', 'Corvan', 'Elowen', 'Bramwell', 'Sable', 'Veren', 'Tarn', 'Norell', 'Iskra', 'Dorian',
  'Maren', 'Rovik', 'Selene', 'Kaldor', 'Lorian', 'Fenn', 'Galen', 'Hesper', 'Arden', 'Velis',
];

// Trace crisp vector rivers from highland springs down to estuaries (visual only).
// Also returns a soft moisture-boost array so river valleys look lush and green.
function traceVectorRivers(world, landD, seed) {
  const { W, H, height, provOf, model } = world, N = W * H;
  const eff = new Float32Array(N);
  const order = [];
  for (let i = 0; i < N; i++) {
    if (provOf[i] < 0) { eff[i] = -1; continue; }
    const x = i % W, y = (i / W) | 0;
    eff[i] = Math.max(0, height[i]) + landD[i] * 0.015 + (hash2(x, y, seed + 41) - 0.5) * 0.005;
    order.push(i);
  }
  order.sort((a, b) => eff[b] - eff[a]);
  const down = new Int32Array(N).fill(-1);
  const flow = new Float32Array(N);
  for (let k = 0; k < order.length; k++) {
    const i = order[k], x = i % W, y = (i / W) | 0;
    flow[i] += 0.65 + Math.max(0, height[i]) * 1.4;
    let best = -1, bestH = eff[i];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const ni = ny * W + nx;
      if (eff[ni] < bestH) { bestH = eff[ni]; best = ni; }
    }
    down[i] = best;
    if (best >= 0 && provOf[best] >= 0) flow[best] += flow[i];
  }

  // Soft river-valley fertility boost (NOT sharp blurry blue smudges — just greener valley grass).
  const valley = new Uint8Array(N);
  const mouthThresh = Math.max(36, Math.sqrt(N) * 0.30);
  const mouths = [];
  for (let i = 0; i < N; i++) {
    if (provOf[i] < 0 || flow[i] < mouthThresh) continue;
    const d = down[i];
    if (d < 0 || provOf[d] < 0) mouths.push(i);
  }
  mouths.sort((a, b) => flow[b] - flow[a]);

  // Walk upstream from each major river mouth, following the highest-flow tributary to build clean river trunks.
  const used = new Uint8Array(N);
  const upBest = new Int32Array(N).fill(-1);
  const upFlow = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const d = down[i];
    if (d >= 0 && provOf[i] >= 0 && flow[i] > upFlow[d]) { upFlow[d] = flow[i]; upBest[d] = i; }
  }

  const paths = [];
  const rawLabels = [];
  const maxRivers = Math.min(40, Math.max(18, Math.floor(Math.sqrt(N) * 0.18)));
  for (const m of mouths) {
    if (paths.length >= maxRivers) break;
    if (used[m]) continue;
    const chain = [];
    let cur = m;
    while (cur >= 0 && !used[cur] && chain.length < 90) {
      used[cur] = 1;
      const x = cur % W, y = (cur / W) | 0;
      const w = clamp(Math.log(Math.max(1, flow[cur]) / 12) * 0.085 + 0.06, 0.055, 0.28);
      chain.push([x + 0.5, y + 0.5, w]);
      // Mark valley greenness around river cells.
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = clamp(x + dx, 0, W - 1), ny = clamp(y + dy, 0, H - 1);
        const ni = ny * W + nx;
        const val = (!dx && !dy) ? 230 : 120;
        if (val > valley[ni]) valley[ni] = val;
      }
      const next = upBest[cur];
      if (next < 0 || flow[next] < 9) break;
      cur = next;
    }
    if (chain.length < 5) continue;
    chain.reverse(); // source -> mouth
    // Extend mouth half a tile into sea so river meets coastline cleanly.
    const d = down[m];
    if (d >= 0) {
      const mx = (d % W) + 0.5, my = ((d / W) | 0) + 0.5;
      const last = chain[chain.length - 1];
      chain.push([last[0] * 0.4 + mx * 0.6, last[1] * 0.4 + my * 0.6, last[2] * 1.15]);
    }
    const smoothed = smoothPolyline(chain, 2);
    paths.push(smoothed);
    if (chain.length >= 8) {
      const i0 = Math.floor(smoothed.length * 0.28);
      const i1 = Math.floor(smoothed.length * 0.52);
      const i2 = Math.floor(smoothed.length * 0.76);
      rawLabels.push({ p0: smoothed[i0], pMid: smoothed[i1], p2: smoothed[i2], len: chain.length, flow: flow[m] });
    }
  }

  // Name the longest rivers (real names only on Earth, deterministic names on generated worlds).
  const isEarth = model === 'earth' || model === 'earthRegions' || model === 'earthCountries';
  const usedNames = new Set();
  const labels = [];
  rawLabels.sort((a, b) => b.len - a.len);
  for (let i = 0; i < Math.min(20, rawLabels.length); i++) {
    const r = rawLabels[i];
    let name = null;
    if (isEarth && typeof EARTH_VIEW !== 'undefined') {
      const V = EARTH_VIEW;
      let best = null, bd = 16;
      for (const er of EARTH_RIVER_NAMES) {
        if (usedNames.has(er.name)) continue;
        const ex = ((er.lon - V.lon0 + 720) % 360) / 360 * W;
        const ey = (V.latTop - er.lat) / V.latSpan * H;
        const d = Math.hypot(r.pMid[0] - ex, r.pMid[1] - ey);
        if (d < bd) { bd = d; best = er.name; }
      }
      if (best) name = best;
    } else {
      for (let k = 0; k < PROC_RIVER_NAMES.length; k++) {
        const cand = PROC_RIVER_NAMES[(seed + i * 7 + k) % PROC_RIVER_NAMES.length] + ' River';
        if (!usedNames.has(cand)) { name = cand; break; }
      }
    }
    if (!name) continue;
    usedNames.add(name);
    const p0 = r.p0[0] <= r.p2[0] ? r.p0 : r.p2;
    const p2 = r.p0[0] <= r.p2[0] ? r.p2 : r.p0;
    const pc = [2 * r.pMid[0] - 0.5 * (p0[0] + p2[0]), 2 * r.pMid[1] - 0.5 * (p0[1] + p2[1])];
    labels.push({ name, p0, pc, p2, x: r.pMid[0], y: r.pMid[1], len: r.len });
  }
  return { paths, labels, valley };
}

// Named mountain ranges (Earth real ranges or deterministic highland spines for procedural worlds).
const MAP3D_EARTH_MOUNTAINS = [
  { name: 'Alps', lon: 10, lat: 46.5 }, { name: 'Pyrenees', lon: 0.5, lat: 42.6 },
  { name: 'Apennines', lon: 13.5, lat: 42.5 }, { name: 'Balkans', lon: 23, lat: 42.7 },
  { name: 'Carpathians', lon: 24, lat: 47.5 }, { name: 'Urals', lon: 60, lat: 60 },
  { name: 'Caucasus', lon: 44, lat: 42.5 }, { name: 'Himalayas', lon: 86, lat: 28.5 },
  { name: 'Tibetan Plateau', lon: 88, lat: 33.5 }, { name: 'Kunlun Mts.', lon: 86, lat: 36.5 },
  { name: 'Hindu Kush', lon: 70, lat: 36 }, { name: 'Iranian Plateau', lon: 55, lat: 33 },
  { name: 'Andes', lon: -70, lat: -18 }, { name: 'Brazilian Highlands', lon: -45, lat: -16 },
  { name: 'Rocky Mountains', lon: -110, lat: 44 }, { name: 'Sierra Madre', lon: -104, lat: 24 },
  { name: 'Appalachians', lon: -80, lat: 38 }, { name: 'Atlas Mountains', lon: -4, lat: 32 },
  { name: 'Drakensberg', lon: 29, lat: -29 }, { name: 'Scandinavian Mts.', lon: 13, lat: 63 },
  { name: 'Zagros', lon: 49, lat: 33 }, { name: 'Altai', lon: 88, lat: 49 },
  { name: 'Siberian Plateau', lon: 104, lat: 64 }, { name: 'Stanovoy Range', lon: 128, lat: 56 },
  { name: 'Verkhoyansk Range', lon: 134, lat: 66 }, { name: 'Ethiopian Highlands', lon: 39, lat: 9 },
  { name: 'Tien Shan', lon: 78, lat: 42 }, { name: 'Great Dividing Range', lon: 148, lat: -30 },
];

const PROC_MOUNTAIN_NAMES = [
  'Ironspine Mts.', 'Crown Peaks', 'Whitecrest Range', 'Ashen Highlands',
  'Frostveil Peaks', 'Gilded Alps', 'Dawnridge Mts.', 'Shatterback Range',
  'Stormwatch Peaks', 'Silverhorn Mts.', 'Highreach Range', 'Redstone Crags',
];

function findMountainRanges(world, seed) {
  const { W, H, height, provOf, model } = world, N = W * H;
  const vis = new Uint8Array(N);
  const comps = [];
  const stack = [];
  for (let i = 0; i < N; i++) {
    if (vis[i] || provOf[i] < 0 || height[i] < 0.44) continue;
    vis[i] = 1; stack.push(i);
    const comp = [];
    while (stack.length) {
      const t = stack.pop(); comp.push(t);
      const x = t % W, y = (t / W) | 0;
      for (const n of [x > 0 ? t - 1 : -1, x < W - 1 ? t + 1 : -1, y > 0 ? t - W : -1, y < H - 1 ? t + W : -1]) {
        if (n >= 0 && !vis[n] && provOf[n] >= 0 && height[n] >= 0.40) { vis[n] = 1; stack.push(n); }
      }
    }
    if (comp.length >= 14) comps.push(comp);
  }
  comps.sort((a, b) => b.length - a.length);
  const isEarth = model === 'earth' || model === 'earthRegions' || model === 'earthCountries';
  const used = new Set();
  const ranges = [];
  for (let idx = 0; idx < Math.min(18, comps.length); idx++) {
    const comp = comps[idx], n = comp.length;
    let mx = 0, my = 0;
    for (let k = 0; k < n; k++) { mx += (comp[k] % W) + 0.5; my += ((comp[k] / W) | 0) + 0.5; }
    mx /= n; my /= n;
    let cxx = 0, cxy = 0, cyy = 0;
    for (let k = 0; k < n; k++) {
      const dx = (comp[k] % W) + 0.5 - mx, dy = ((comp[k] / W) | 0) + 0.5 - my;
      cxx += dx * dx; cxy += dx * dy; cyy += dy * dy;
    }
    const theta = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
    let ux = Math.cos(theta), uy = Math.sin(theta);
    if (ux < 0) { ux = -ux; uy = -uy; }
    const vx = -uy, vy = ux;
    let tMin = Infinity, tMax = -Infinity;
    for (let k = 0; k < n; k++) {
      const t = ((comp[k] % W) + 0.5 - mx) * ux + (((comp[k] / W) | 0) + 0.5 - my) * uy;
      if (t < tMin) tMin = t;
      if (t > tMax) tMax = t;
    }
    const half = clamp((tMax - tMin) * 0.36, 3.5, 16);
    const p0 = [mx - ux * half, my - uy * half];
    const p2 = [mx + ux * half, my + uy * half];
    const pc = [mx + vx * half * 0.14, my + vy * half * 0.14];

    let name = null;
    if (isEarth && typeof EARTH_VIEW !== 'undefined') {
      const V = EARTH_VIEW;
      let best = null, bd = 18;
      for (const em of MAP3D_EARTH_MOUNTAINS) {
        if (used.has(em.name)) continue;
        const ex = ((em.lon - V.lon0 + 720) % 360) / 360 * W;
        const ey = (V.latTop - em.lat) / V.latSpan * H;
        const d = Math.hypot(mx - ex, my - ey);
        if (d < bd) { bd = d; best = em.name; }
      }
      if (best) name = best;
    } else {
      for (let k = 0; k < PROC_MOUNTAIN_NAMES.length; k++) {
        const cand = PROC_MOUNTAIN_NAMES[(seed + idx * 5 + k) % PROC_MOUNTAIN_NAMES.length];
        if (!used.has(cand)) { name = cand; break; }
      }
    }
    if (!name) continue;
    used.add(name);
    ranges.push({ name, x: mx, y: my, p0, pc, p2, tiles: n });
  }
  return ranges;
}

// Land road/railway topology connecting neighboring provinces via clean minimum spanning forest + urban links.
function buildRoadNetwork(world) {
  const { W, H, provOf, provinces, seaLinks } = world;
  const seaSet = new Set();
  for (const [a, b] of (seaLinks || [])) { seaSet.add(a + ',' + b); seaSet.add(b + ',' + a); }
  const edges = [];
  for (const p of provinces) {
    for (const qid of p.neighbors) {
      if (qid <= p.id || seaSet.has(p.id + ',' + qid)) continue;
      const q = provinces[qid];
      const d = Math.hypot(p.lx - q.lx, p.ly - q.ly);
      if (d > 22) continue;
      // Verify midpoint is mostly on land so roads never cut across wide bays.
      const mx = clamp(Math.floor((p.lx + q.lx) * 0.5), 0, W - 1);
      const my = clamp(Math.floor((p.ly + q.ly) * 0.5), 0, H - 1);
      if (provOf[my * W + mx] < 0) continue;
      edges.push({ a: p.id, b: qid, d });
    }
  }
  edges.sort((x, y) => x.d - y.d);
  // Kruskal MST + a sparse set of short secondary loops for natural road networks.
  const par = provinces.map((_, i) => i);
  const find = x => par[x] === x ? x : (par[x] = find(par[x]));
  const kept = [];
  for (const e of edges) {
    const ra = find(e.a), rb = find(e.b);
    if (ra !== rb) { par[ra] = rb; kept.push(e); }
    else if (e.d < 6.5 && ((e.a * 17 + e.b * 31) % 5 === 0)) kept.push(e);
  }
  // Curve each road link slightly for organic cartographic feel.
  return kept.map(e => {
    const A = provinces[e.a], B = provinces[e.b];
    const x1 = A.lx + 0.5, y1 = A.ly + 0.5, x2 = B.lx + 0.5, y2 = B.ly + 0.5;
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
    const wob = ((hash2(e.a, e.b, 91) - 0.5) * 0.24) * len;
    const cx = (x1 + x2) * 0.5 - (dy / len) * wob, cy = (y1 + y2) * 0.5 + (dx / len) * wob;
    const pts = [];
    const steps = Math.max(4, Math.min(10, Math.round(len * 0.9)));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps, mt = 1 - t;
      pts.push([mt * mt * x1 + 2 * mt * t * cx + t * t * x2, mt * mt * y1 + 2 * mt * t * cy + t * t * y2]);
    }
    return { a: e.a, b: e.b, pts };
  });
}

// Smoothed moisture / vegetation richness field for natural biome transitions across provinces.
function buildBiomeField(world, landD, seed) {
  const { W, H, height, provOf, provinces } = world, N = W * H;
  const a = new Float32Array(N), b = new Float32Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, p = provOf[i];
    if (p < 0) { a[i] = 0.5; continue; }
    const pr = provinces[p], res = pr && pr.res;
    const lat = Math.abs(y / H - 0.5) * 2;
    const subtropDry = Math.exp(-(((lat - 0.34) / 0.19) ** 2)) * 0.34;
    const coastMoist = Math.exp(-landD[i] / 9.5) * 0.35;
    const n1 = vnoise(x * 0.055, y * 0.055, seed + 19) * 0.45 + vnoise(x * 0.14, y * 0.14, seed + 23) * 0.2;
    const forestBoost = res ? clamp((res.forest || 0) / 18, 0, 1) * 0.34 : 0;
    const arableBoost = res ? clamp((res.arable || 0) / 28, 0, 1) * 0.14 : 0;
    a[i] = clamp(0.32 + coastMoist + n1 + forestBoost + arableBoost - subtropDry - Math.max(0, height[i]) * 0.18, 0, 1);
  }
  for (let pass = 0; pass < 2; pass++) {
    const src = pass === 0 ? a : b, dst = pass === 0 ? b : a;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let s = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = clamp(x + dx, 0, W - 1), ny = clamp(y + dy, 0, H - 1);
        const w = (!dx && !dy) ? 2 : 1;
        s += src[ny * W + nx] * w; n += w;
      }
      dst[y * W + x] = s / n;
    }
  }
  const out = new Uint8Array(N);
  for (let i = 0; i < N; i++) out[i] = Math.round(clamp(a[i], 0, 1) * 255);
  return out;
}

function buildBorderDistance(world, owners, landD) {
  const { W, H, provOf } = world, N = W * H;
  const ownTile = new Int32Array(N);
  for (let i = 0; i < N; i++) {
    const p = provOf[i];
    ownTile[i] = p >= 0 ? owners[p] : -1;
  }
  const seed = new Uint8Array(N), landM = new Uint8Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, o = ownTile[i];
    if (o < 0) continue;
    landM[i] = 1;
    if ((x < W - 1 && ownTile[i + 1] >= 0 && ownTile[i + 1] !== o) ||
        (x > 0 && ownTile[i - 1] >= 0 && ownTile[i - 1] !== o) ||
        (y < H - 1 && ownTile[i + W] >= 0 && ownTile[i + W] !== o) ||
        (y > 0 && ownTile[i - W] >= 0 && ownTile[i - W] !== o)) {
      seed[i] = 1;
    }
  }
  const cap = 10;
  const cd = chamferDist(W, H, seed, cap, landM);
  const rgba = new Uint8Array(N * 4);
  for (let i = 0; i < N; i++) {
    const o4 = i * 4;
    const nd = cd[i] === 65535 ? cap : cd[i] / 3;
    const ld = landM[i] ? Math.min(cap, Math.max(0, landD[i] - 0.5)) : 0;
    rgba[o4] = Math.round(clamp(nd / cap, 0, 1) * 255);
    rgba[o4 + 1] = Math.round(clamp(ld / cap, 0, 1) * 255);
    rgba[o4 + 2] = 0;
    rgba[o4 + 3] = 255;
  }
  return rgba;
}

const EARTH_SEAS = [
  { name: 'NORTH ATLANTIC OCEAN', lon: -36, lat: 37, major: true },
  { name: 'SOUTH ATLANTIC OCEAN', lon: -16, lat: -22, major: true },
  { name: 'NORTH PACIFIC OCEAN', lon: -142, lat: 30, major: true },
  { name: 'SOUTH PACIFIC OCEAN', lon: -125, lat: -24, major: true },
  { name: 'INDIAN OCEAN', lon: 78, lat: -16, major: true },
  { name: 'ARCTIC OCEAN', lon: 15, lat: 75, major: false },
  { name: 'Mediterranean Sea', lon: 18, lat: 35, major: false },
  { name: 'North Sea', lon: 3, lat: 56, major: false },
  { name: 'Baltic Sea', lon: 19, lat: 57, major: false },
  { name: 'Black Sea', lon: 34, lat: 43, major: false },
  { name: 'Red Sea', lon: 38.5, lat: 20, major: false },
  { name: 'Arabian Sea', lon: 64, lat: 15, major: false },
  { name: 'Bay of Bengal', lon: 88, lat: 14, major: false },
  { name: 'South China Sea', lon: 114, lat: 13, major: false },
  { name: 'Caribbean Sea', lon: -75, lat: 15, major: false },
  { name: 'Sea of Japan', lon: 135, lat: 40, major: false },
];

const PROC_SEA_NAMES = [
  'GREAT WESTERN OCEAN', 'AZURE OCEAN', 'BOREAL SEA', 'MERIDIONAL OCEAN',
  'EASTERN EXPANSE', 'SAPPHIRE GULF', 'TEMPEST SEA', 'HALCYON OCEAN',
  'SOLAR STRAITS', 'AURELIAN SEA', 'PELAGIC BASIN', 'SILVER SEA',
];

function findOceanBasins(world, seaD) {
  const { W, H, provOf, model } = world;
  const isEarth = model === 'earth' || model === 'earthRegions' || model === 'earthCountries';
  const labels = [];
  let compass = null;
  let ship = null;

  if (isEarth && typeof EARTH_VIEW !== 'undefined') {
    const V = EARTH_VIEW;
    for (const s of EARTH_SEAS) {
      const x = ((s.lon - V.lon0 + 720) % 360) / 360 * W;
      const y = (V.latTop - s.lat) / V.latSpan * H;
      const ix = clamp(Math.floor(x), 0, W - 1), iy = clamp(Math.floor(y), 0, H - 1);
      if (provOf[iy * W + ix] >= 0) continue;
      labels.push({ name: s.name, x, y, major: s.major, depth: seaD[iy * W + ix] });
    }
    const cx = ((-26 - V.lon0 + 720) % 360) / 360 * W, cy = (V.latTop - 10) / V.latSpan * H;
    const ix = clamp(Math.floor(cx), 0, W - 1), iy = clamp(Math.floor(cy), 0, H - 1);
    if (provOf[iy * W + ix] < 0 && seaD[iy * W + ix] >= 5) compass = { x: cx, y: cy, r: Math.min(10, seaD[iy * W + ix] * 0.65) };
    // Engraved vintage steamship vignette in North Atlantic below the label (like an 1800s sea chart).
    const sx = ((-38 - V.lon0 + 720) % 360) / 360 * W, sy = (V.latTop - 27) / V.latSpan * H;
    const six = clamp(Math.floor(sx), 0, W - 1), siy = clamp(Math.floor(sy), 0, H - 1);
    if (provOf[siy * W + six] < 0 && seaD[siy * W + six] >= 5) ship = { x: sx, y: sy };
  } else {
    const cands = [];
    const padX = Math.max(14, Math.floor(W * 0.15)), padY = Math.max(10, Math.floor(H * 0.14));
    for (let y = padY; y < H - padY; y += 3) for (let x = padX; x < W - padX; x += 3) {
      const d = seaD[y * W + x];
      if (d >= 6) cands.push({ x: x + 0.5, y: y + 0.5, d });
    }
    cands.sort((a, b) => b.d - a.d);
    const picked = [];
    const minSep = Math.min(W, H) * 0.24;
    for (const c of cands) {
      if (picked.length >= 6) break;
      if (picked.some(p => Math.hypot(p.x - c.x, p.y - c.y) < minSep)) continue;
      picked.push(c);
    }
    const seed = hashString(String(world.seed || '0')) >>> 0;
    for (let i = 0; i < picked.length; i++) {
      const p = picked[i];
      if (i === picked.length - 1 && picked.length >= 3 && !compass) {
        compass = { x: p.x, y: p.y, r: clamp(p.d * 0.52, 5, 10) };
        continue;
      }
      if (i === picked.length - 2 && picked.length >= 4 && !ship) {
        ship = { x: p.x, y: p.y };
        continue;
      }
      const name = PROC_SEA_NAMES[(seed + i * 5) % PROC_SEA_NAMES.length];
      labels.push({ name, x: p.x, y: p.y, major: i < 2 && p.d >= 11, depth: p.d });
    }
  }
  if (!compass && labels.length) {
    const top = labels[0];
    const cy = clamp(top.y + 12, 8, H - 8);
    if (provOf[Math.floor(cy) * W + Math.floor(top.x)] < 0) compass = { x: top.x, y: cy, r: 7.5 };
  }
  return { labels, compass, ship };
}

// Seamless tileable 256x256 procedural RGBA noise texture:
// R = smooth fBm, G = ridged mountain strata, B = paper fiber + linen weave, A = fine grain.
function buildProceduralNoiseData(size) {
  size = size || 256;
  const pnoise = (x, y, period, seed) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = x - xi, fy = y - yi;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const x0 = ((xi % period) + period) % period, x1 = (x0 + 1) % period;
    const y0 = ((yi % period) + period) % period, y1 = (y0 + 1) % period;
    const a = hash2(x0, y0, seed), b = hash2(x1, y0, seed);
    const c = hash2(x0, y1, seed), d = hash2(x1, y1, seed);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    const fbm = pnoise(u * 8, v * 8, 8, 11) * 0.54 + pnoise(u * 16, v * 16, 16, 17) * 0.30 + pnoise(u * 32, v * 32, 32, 23) * 0.16;
    const r1 = 1 - Math.abs(pnoise(u * 10, v * 10, 10, 31) * 2 - 1);
    const r2 = 1 - Math.abs(pnoise(u * 20, v * 20, 20, 37) * 2 - 1);
    const ridge = r1 * r1 * 0.65 + r2 * r2 * 0.35;
    const pCoarse = pnoise(u * 6, v * 6, 6, 43), pMid = pnoise(u * 18, v * 18, 18, 53), pFine = pnoise(u * 48, v * 48, 48, 59);
    const weave = 0.5 + 0.25 * Math.sin(u * Math.PI * 64) + 0.25 * Math.sin(v * Math.PI * 64);
    const paper = pCoarse * 0.42 + pMid * 0.32 + pFine * 0.18 + weave * 0.08;
    const fine = pnoise(u * 32, v * 32, 32, 71) * 0.65 + pnoise(u * 64, v * 64, 64, 79) * 0.35;
    const o4 = (y * size + x) * 4;
    data[o4] = Math.round(clamp(fbm, 0, 1) * 255);
    data[o4 + 1] = Math.round(clamp(ridge, 0, 1) * 255);
    data[o4 + 2] = Math.round(clamp(paper, 0, 1) * 255);
    data[o4 + 3] = Math.round(clamp(fine, 0, 1) * 255);
  }
  return data;
}

// ------------------------------------------------------------------ GLSL ES 3.00 shared chunk
const MAP3D_GLSL_COMMON = /* glsl */ `
uniform vec2 uWorldSize;
uniform ivec2 uMaxTile;
uniform uint uSeed;
uniform float uTime;
uniform float uPaperBlend;
uniform float uSeason;
uniform float uSeasonAmp;
uniform sampler2D uTileStatic;
uniform sampler2D uTileFields;
uniform sampler2D uNoiseTex;

float hash2u(ivec2 p, uint s) {
  uint h = uint(p.x) * 374761393u + uint(p.y) * 668265263u + s * 2246822519u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  return float(h ^ (h >> 16u)) * (1.0 / 4294967296.0);
}

float vnoise(vec2 p, uint s) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 u = f * f * (3.0 - 2.0 * f);
  ivec2 ip = ivec2(i);
  float a = hash2u(ip, s);
  float b = hash2u(ip + ivec2(1, 0), s);
  float c = hash2u(ip + ivec2(0, 1), s);
  float d = hash2u(ip + ivec2(1, 1), s);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

vec2 warpPos(vec2 n) {
  vec2 w1 = vec2(
    vnoise(n * 1.3, uSeed) - 0.5,
    vnoise(n * 1.3 + vec2(31.7, 17.3), uSeed) - 0.5
  ) * 0.52;
  vec2 w2 = vec2(
    vnoise(n * 4.2 + vec2(7.1, 13.9), uSeed + 3u) - 0.5,
    vnoise(n * 4.2 + vec2(43.3, 29.1), uSeed + 5u) - 0.5
  ) * 0.14;
  return n - 0.5 + w1 + w2;
}

int fetchProv(ivec2 tc) {
  vec4 t = texelFetch(uTileStatic, tc, 0);
  int lo = int(t.r * 255.0 + 0.5);
  int hi = int(t.g * 255.0 + 0.5);
  return (lo + hi * 256) - 1;
}

vec4 sampleNoise(vec2 wp, float scale) {
  return texture(uNoiseTex, wp * scale);
}

// Subtle physical 4x3 antique chart fold creases across the parchment sheet.
float mapFoldShade(vec2 uv) {
  float cx = uv.x < 0.375 ? 0.25 : (uv.x < 0.625 ? 0.50 : 0.75);
  float cz = uv.y < 0.50 ? 0.3333 : 0.6667;
  float dx = uv.x - cx;
  float dz = uv.y - cz;
  float fx = smoothstep(0.011, 0.0, abs(dx)) * (-0.018 + 0.026 * smoothstep(-0.008, 0.008, -dx));
  float fz = smoothstep(0.014, 0.0, abs(dz)) * (-0.018 + 0.026 * smoothstep(-0.010, 0.010, -dz));
  return fx + fz;
}

// Warm overhead brass study-lamp light pool falling gently across the desk and parchment.
float studyLampLight(vec2 wp, vec2 worldSize) {
  vec2 lampXZ = worldSize * vec2(0.34, 0.26);
  vec2 d = (wp - lampXZ) / max(worldSize.x, worldSize.y);
  return mix(1.06, 0.85, clamp(dot(d, d) * 1.15, 0.0, 1.0));
}
`;

// ------------------------------------------------------------------ Terrain & Paper Atlas Shaders
const MAP3D_TERRAIN_VERT = /* glsl */ `
out vec2 vWorldXZ;
out vec3 vWorldPos;
out vec3 vNormalW;

void main() {
  vWorldXZ = vec2(position.x, position.z);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const MAP3D_TERRAIN_FRAG = /* glsl */ `
${MAP3D_GLSL_COMMON}

uniform sampler2D uBorderDist;
uniform sampler2D uProvTable;
uniform int uSelectedOwner;
uniform int uPlayerOwner;
uniform int uMapModeType; // 0 = political, 1 = analytical/data, 2 = pure terrain
uniform vec3 uSunDir;
uniform vec3 uFogColor;
uniform vec2 uFogRange;

in vec2 vWorldXZ;
in vec3 vWorldPos;
in vec3 vNormalW;

out vec4 fragColor;

int fetchOwner(int prov) {
  if (prov < 0) return -1;
  vec4 r2 = texelFetch(uProvTable, ivec2(prov, 2), 0);
  vec4 r3 = texelFetch(uProvTable, ivec2(prov, 3), 0);
  int lo = int(r2.a * 255.0 + 0.5);
  int hi = int(r3.r * 255.0 + 0.5);
  return (lo + hi * 256) - 1;
}

vec3 biomeColor(float h, float slope, float moisture, float forest, float arable, float valley, float lat, float winterW, float springW, float summerW, float autumnW, vec4 nLo, vec4 nHi, vec4 nMicro) {
  float micro = nLo.r;
  float canopy = nHi.a * 0.65 + nMicro.a * 0.35;
  // Lush Mediterranean & temperate lowlands with fine micro-grain so close zooms stay crisp.
  vec3 meadow = mix(vec3(0.41, 0.54, 0.30), vec3(0.54, 0.62, 0.37), smoothstep(0.03, 0.25, h));
  meadow *= 0.92 + 0.16 * nMicro.r;
  // Spring freshens meadows; summer deepens lushness; autumn warms pastures slightly.
  meadow = mix(meadow, meadow * vec3(0.95, 1.09, 0.91), springW * 0.45);
  meadow = mix(meadow, meadow * vec3(1.07, 0.97, 0.84), autumnW * 0.35);
  // Subtle cultivated farmland patchwork where arable is high
  float farmPat = smoothstep(0.32, 0.72, nHi.r * 0.6 + nMicro.b * 0.4);
  vec3 farmland = mix(vec3(0.61, 0.63, 0.37), vec3(0.70, 0.64, 0.40), farmPat);
  farmland = mix(farmland, vec3(0.77, 0.63, 0.32), autumnW * 0.42);
  vec3 lowland = mix(meadow, farmland, arable * smoothstep(0.36, 0.05, h) * 0.48);
  // River-valley fertile greenness
  lowland = mix(lowland, vec3(0.34, 0.52, 0.28), valley * smoothstep(0.45, 0.0, h) * 0.34);
  // Warm arid / sandstone drylands (Imperator Mediterranean / North Africa feel)
  vec3 arid = mix(vec3(0.75, 0.65, 0.48), vec3(0.65, 0.54, 0.39), micro * 0.65 + nMicro.a * 0.35);
  float aridMix = smoothstep(0.42, 0.16, moisture) * smoothstep(0.78, 0.32, lat);
  vec3 ground = mix(lowland, arid, aridMix * 0.85);
  // Deep dappled woodland floor where forest & moisture are strong (underneath 3D instanced trees)
  vec3 woods = mix(vec3(0.20, 0.34, 0.20), vec3(0.30, 0.44, 0.26), canopy);
  // Autumn deciduous woodland blush (amber, russet, and copper) in temperate latitudes.
  vec3 autumnWoods = mix(vec3(0.56, 0.33, 0.15), vec3(0.74, 0.50, 0.20), canopy);
  woods = mix(woods, autumnWoods, autumnW * 0.58 * (1.0 - aridMix * 0.8) * smoothstep(0.20, 0.55, lat));
  float woodMask = smoothstep(0.22, 0.65, forest * 0.72 + moisture * 0.38) * smoothstep(0.60, 0.22, h) * (1.0 - aridMix * 0.75);
  ground = mix(ground, woods, woodMask * (0.45 + 0.38 * canopy));
  // Sandy coastal beaches on gentle low shores
  float beach = smoothstep(0.065, 0.008, h) * smoothstep(0.35, 0.08, slope);
  ground = mix(ground, vec3(0.78, 0.72, 0.57), beach * 0.46);
  // Uplands & rugged limestone/granite rock strata on steep slopes and highlands
  vec3 highland = mix(vec3(0.55, 0.49, 0.38), vec3(0.46, 0.42, 0.37), micro);
  ground = mix(ground, highland, smoothstep(0.32, 0.62, h));
  vec3 rock = mix(vec3(0.42, 0.39, 0.36), vec3(0.59, 0.55, 0.50), nHi.g * 0.65 + nMicro.g * 0.35);
  ground = mix(ground, rock, smoothstep(0.22, 0.52, slope + max(0.0, h - 0.50) * 0.55));
  // Subtle winter chill desaturation before snow settles
  ground = mix(ground, ground * vec3(0.87, 0.90, 0.96), winterW * 0.34 * (1.0 - aridMix * 0.7));
  // Latitude- and season-aware snow line: descends into northern/southern highlands & plains in winter, retreats in summer.
  float seasonSnowShift = -0.34 * winterW * smoothstep(0.26, 0.80, lat) + 0.07 * summerW + 0.02 * springW;
  float snowLine = mix(0.65, 0.39, smoothstep(0.50, 0.92, lat)) + seasonSnowShift - (micro - 0.5) * 0.07;
  float snow = smoothstep(snowLine, snowLine + 0.13, h) * smoothstep(0.84, 0.22, slope * 0.65);
  // High-latitude winter lowland frost & snow blanket
  float plainSnow = winterW * smoothstep(0.56, 0.88, lat) * (1.0 - aridMix * 0.85) * smoothstep(0.28, 0.72, micro + 0.22) * smoothstep(0.78, 0.20, slope);
  snow = max(snow, plainSnow * 0.78);
  return mix(ground, vec3(0.93, 0.95, 0.98), clamp(snow, 0.0, 1.0) * 0.90);
}

void main() {
  vec2 wp = vWorldXZ;
  vec2 uvNorm = clamp(wp / uWorldSize, 0.0, 1.0);

  vec4 fields = texture(uTileFields, uvNorm);
  vec4 nLo = sampleNoise(wp, 0.032);
  float hRaw = fields.r * 2.0 - 1.0;
  float seaDepth = clamp(-hRaw, 0.0, 1.0);
  float shelf = smoothstep(0.0, 0.35, seaDepth);
  vec3 bed = mix(vec3(0.50, 0.58, 0.52), vec3(0.05, 0.14, 0.24), pow(shelf, 0.65)) * (0.88 + 0.22 * nLo.r);

  // Fast skip for deep seabed pixels far from land (>2.9 tiles).
  if (fields.g > 0.08) {
    fragColor = vec4(bed, 1.0);
    return;
  }

  // 1. Exact domain-warped 4-tile vote for resolution-independent borders & coasts.
  vec2 wuv = warpPos(wp);
  ivec2 i0 = ivec2(floor(wuv));
  vec2 f = wuv - vec2(i0);
  ivec2 tc[4];
  tc[0] = clamp(i0, ivec2(0), uMaxTile);
  tc[1] = clamp(i0 + ivec2(1, 0), ivec2(0), uMaxTile);
  tc[2] = clamp(i0 + ivec2(0, 1), ivec2(0), uMaxTile);
  tc[3] = clamp(i0 + ivec2(1, 1), ivec2(0), uMaxTile);
  float w[4];
  w[0] = (1.0 - f.x) * (1.0 - f.y);
  w[1] = f.x * (1.0 - f.y);
  w[2] = (1.0 - f.x) * f.y;
  w[3] = f.x * f.y;

  int pr[4];
  int ow[4];
  float landW = 0.0;
  for (int k = 0; k < 4; k++) {
    pr[k] = fetchProv(tc[k]);
    ow[k] = fetchOwner(pr[k]);
    if (pr[k] >= 0) landW += w[k];
  }

  vec4 nHi = sampleNoise(wp, 0.115);
  vec4 nMicro = sampleNoise(wp, 0.36);
  float hLand = max(0.0, hRaw);
  float valleyVal = fields.b;
  float moisture = fields.a;
  float lat = abs(uvNorm.y - 0.5) * 2.0;
  float coastFW = max(fwidth(landW), 1e-4);

  // 2. Winning province & province border margin (among land corners).
  int bestProv = -1;
  float bestPW = -1.0, secondPW = 0.0;
  for (int i = 0; i < 4; i++) {
    int id = pr[i];
    if (id < 0) continue;
    bool seen = false;
    for (int j = 0; j < i; j++) if (pr[j] == id) seen = true;
    if (seen) continue;
    float sum = 0.0;
    for (int j = i; j < 4; j++) if (pr[j] == id) sum += w[j];
    if (sum > bestPW) { secondPW = max(secondPW, bestPW); bestPW = sum; bestProv = id; }
    else if (sum > secondPW) { secondPW = sum; }
  }
  bestPW = max(bestPW, 0.0);
  secondPW = max(secondPW, 0.0);

  // 3. Winning owner & national border margin (among land corners).
  int bestOwn = -1, secondOwn = -1;
  float bestOW = -1.0, secondOW = 0.0;
  for (int i = 0; i < 4; i++) {
    int id = ow[i];
    if (id < 0) continue;
    bool seen = false;
    for (int j = 0; j < i; j++) if (ow[j] == id) seen = true;
    if (seen) continue;
    float sum = 0.0;
    for (int j = i; j < 4; j++) if (ow[j] == id) sum += w[j];
    if (sum > bestOW) { secondOW = max(secondOW, bestOW); secondOwn = bestOwn; bestOW = sum; bestOwn = id; }
    else if (sum > secondOW) { secondOW = sum; secondOwn = id; }
  }
  bestOW = max(bestOW, 0.0);
  secondOW = max(secondOW, 0.0);

  float normL = max(landW, 0.001);
  float provMargin = (bestPW - secondPW) / normL;
  float natMargin = (bestOW - secondOW) / normL;
  float provFW = max(fwidth(provMargin), 1e-4);
  float natFW = max(fwidth(natMargin), 1e-4);
  float diag = (wp.x - wp.y) * 1.9;
  float diagFW = max(fwidth(diag), 0.04);
  float ed = (wp.x + wp.y) * 2.1;
  float eFW = max(fwidth(ed), 0.04);

  if (landW < 0.485) {
    fragColor = vec4(bed, 1.0);
    return;
  }

  vec4 row0 = texelFetch(uProvTable, ivec2(max(bestProv, 0), 0), 0);
  vec4 row1 = texelFetch(uProvTable, ivec2(max(bestProv, 0), 1), 0);
  vec4 row2 = texelFetch(uProvTable, ivec2(max(bestProv, 0), 2), 0);
  vec4 row3 = texelFetch(uProvTable, ivec2(max(bestProv, 0), 3), 0);
  vec3 fillCol = row0.rgb;
  vec3 borderBandCol = row1.rgb;
  vec3 occCol = row2.rgb;
  int flags = int(row0.a * 255.0 + 0.5);
  bool isSelected = (flags & 1) != 0;
  bool isEnemy = (flags & 4) != 0;
  bool isOccupied = (flags & 8) != 0;
  float urban = row1.a;
  float forest = row3.g;
  float arable = row3.b;

  vec2 bdist = texture(uBorderDist, uvNorm).rg;
  float natDistTiles = bdist.r * 10.0;
  float coastDistTiles = bdist.g * 10.0;
  float paperRaw = (uMapModeType == 2) ? uPaperBlend * 0.18 : uPaperBlend;
  float paper = smoothstep(0.03, 0.94, paperRaw);

  // 4. Sculpted Imperator-style physical terrain: velvety lowlands, crisp alpine crags.
  vec3 sunDir = normalize(uSunDir);
  float mountainMask = smoothstep(0.18, 0.56, hLand);
  vec3 N = vNormalW;
  if (paper < 0.98) {
    float eps = 0.014;
    vec4 nC = texture(uNoiseTex, wp * 0.062);
    vec4 nX = texture(uNoiseTex, wp * 0.062 + vec2(eps, 0.0));
    vec4 nZ = texture(uNoiseTex, wp * 0.062 + vec2(0.0, eps));
    float dC = nC.r * 0.10 + nC.g * mountainMask * 0.95 + nMicro.g * mountainMask * 0.25;
    float dX = nX.r * 0.10 + nX.g * mountainMask * 0.95 + texture(uNoiseTex, wp * 0.36 + vec2(0.02, 0.0)).g * mountainMask * 0.25;
    float dZ = nZ.r * 0.10 + nZ.g * mountainMask * 0.95 + texture(uNoiseTex, wp * 0.36 + vec2(0.0, 0.02)).g * mountainMask * 0.25;
    float bumpAmp = mix(3.4, 0.7, paper) * (0.18 + 0.82 * mountainMask);
    vec3 dN = normalize(vec3((dC - dX) * bumpAmp, 1.0, (dC - dZ) * bumpAmp));
    N = normalize(vec3(vNormalW.x + dN.x * 0.48, max(0.38, vNormalW.y), vNormalW.z + dN.z * 0.48));
  }
  float slope = 1.0 - clamp(N.y, 0.0, 1.0);
  float ndl = max(0.0, dot(N, sunDir));

  vec3 physFinal = vec3(0.0);
  if (paper < 0.995) {
    float latSigned = (0.5 - uvNorm.y) * 2.0;
    float seasonLat = smoothstep(0.14, 0.50, abs(latSigned)) * uSeasonAmp;
    float phi = uSeason * 6.2831853 + (latSigned < 0.0 ? 3.14159265 : 0.0);
    float winterW = max(0.0, cos(phi)) * seasonLat;
    float springW = max(0.0, sin(phi)) * seasonLat;
    float summerW = max(0.0, -cos(phi)) * seasonLat;
    float autumnW = max(0.0, -sin(phi)) * seasonLat;

    vec3 physBiome = biomeColor(hLand, slope, moisture, forest, arable, valleyVal, lat, winterW, springW, summerW, autumnW, nLo, nHi, nMicro);
    if (urban > 0.15) {
      float uPat = smoothstep(0.45, 0.8, nMicro.a);
      physBiome = mix(physBiome, vec3(0.72, 0.65, 0.54), urban * uPat * 0.22);
    }
    float halfLit = ndl * 0.70 + 0.30;
    float valleyAO = clamp(0.88 + hLand * 0.20 - slope * 0.12, 0.74, 1.08);
    vec3 sunCol = vec3(1.14, 1.05, 0.92) + vec3(0.08, 0.03, -0.06) * autumnW + vec3(-0.09, -0.02, 0.11) * winterW + vec3(0.04, 0.03, -0.02) * summerW;
    vec3 skyCol = vec3(0.42, 0.50, 0.60) + vec3(0.02, 0.04, 0.08) * winterW + vec3(0.04, 0.02, -0.02) * autumnW;
    vec3 litTerrain = physBiome * (sunCol * halfLit * 0.80 + skyCol * (0.48 + 0.52 * N.y) * 0.46) * valleyAO;
    // Gentle drifting high-altitude cloud shadows in 3D relief zoom.
    float cloudA = texture(uNoiseTex, wp * 0.0082 + vec2(uTime * 0.0032, uTime * 0.0014)).r;
    float cloudB = texture(uNoiseTex, wp * 0.0175 + vec2(-uTime * 0.0020, uTime * 0.0018)).a;
    float cloudShadow = smoothstep(0.55, 0.80, cloudA * 0.65 + cloudB * 0.35) * (1.0 - paper) * 0.13 * uSeasonAmp;
    litTerrain *= (1.0 - cloudShadow);
    physFinal = litTerrain;
    if (uMapModeType == 0) {
      float glaze = mix(0.28, 0.44, smoothstep(0.75, 0.0, hLand));
      float edgeRibbon = smoothstep(0.62, 0.0, natMargin) * (secondOW > 0.0 ? 1.0 : 0.0);
      float innerWashPhys = pow(1.0 - clamp(min(natDistTiles, coastDistTiles * 1.35) / 2.2, 0.0, 1.0), 1.8);
      vec3 glazeCol = mix(fillCol, borderBandCol, clamp(innerWashPhys * 0.65 + edgeRibbon * 0.5, 0.0, 1.0));
      vec3 tinted = mix(litTerrain, litTerrain * (0.48 + 0.86 * glazeCol), glaze);
      physFinal = mix(tinted, glazeCol * (0.74 + 0.36 * halfLit), innerWashPhys * 0.32 + edgeRibbon * 0.36);
    } else if (uMapModeType == 1) {
      physFinal = mix(litTerrain, fillCol * (0.64 + 0.44 * halfLit * valleyAO), 0.76);
    }
  }

  // 5. Victoria/CK3-inspired physical antique cotton-rag Parchment Paper Atlas (zoomed out).
  float effBorderDist = min(natDistTiles, coastDistTiles * 1.15);
  float wideWash = pow(1.0 - clamp(effBorderDist / 4.2, 0.0, 1.0), 1.45);
  float tightRim = (secondOW > 0.0 ? smoothstep(0.45, 0.0, natMargin) : 0.0) * 0.62;
  float coastRim = smoothstep(0.62, 0.50, landW) * 0.48;
  float washAmt = clamp(wideWash * 0.88 + max(tightRim, coastRim) * 0.56, 0.0, 1.0);

  vec3 paperCol = vec3(0.0);
  if (paper > 0.01) {
    float pGrain = nLo.b * 0.48 + nHi.b * 0.34 + nMicro.b * 0.18;
    float pMottle = nLo.r * 0.65 + nHi.r * 0.35;
    vec3 vellum = vec3(0.935, 0.892, 0.798) * (0.92 + 0.11 * pGrain) * (0.96 + 0.07 * pMottle);
    // Warm vintage lithograph ink absorption into heavy cotton paper (harmonizes bright colors into tactile watercolor).
    vec3 warmFill = mix(fillCol, fillCol * vec3(1.02, 0.96, 0.85), 0.42);
    vec3 warmEdge = mix(borderBandCol, borderBandCol * vec3(1.00, 0.92, 0.80), 0.38) * 0.90;
    vec3 paperInterior = mix(vellum, warmFill * (0.94 + 0.10 * pGrain), uMapModeType == 1 ? 0.64 : 0.38);
    vec3 paperEdge = mix(vellum * 0.88, warmEdge * (0.94 + 0.10 * pGrain), 0.92);
    paperCol = mix(paperInterior, paperEdge, washAmt * (uMapModeType == 1 ? 0.52 : 0.82));
    // Engraved copperplate mountain hachures & sepia relief shading on highlands.
    float mtnH = smoothstep(0.22, 0.74, hLand);
    float hachure = smoothstep(0.32, 0.78, nHi.g * 0.68 + nMicro.g * 0.32);
    paperCol = mix(paperCol, paperCol * vec3(0.76, 0.69, 0.59), mtnH * hachure * 0.42);
    paperCol *= (1.0 + (ndl - 0.55) * mtnH * 0.18);
    // Subtle physical chart fold creases and warm overhead desk-lamp light.
    paperCol *= (1.0 + mapFoldShade(uvNorm));
    paperCol *= studyLampLight(wp, uWorldSize);
  }

  vec3 col = mix(physFinal, paperCol, paper);

  // 6. Selected nation highlight & crisp resolution-independent hatching.
  if (isSelected) {
    col = mix(col, vec3(1.0, 0.985, 0.91), 0.12 + 0.09 * washAmt);
  }
  if (isOccupied) {
    float stripe = smoothstep(0.38 - diagFW, 0.38 + diagFW, fract(diag)) * (1.0 - smoothstep(0.76 - diagFW, 0.76 + diagFW, fract(diag)));
    col = mix(col, mix(occCol, occCol * 0.85, paper * 0.3), stripe * 0.72);
  } else if (isEnemy) {
    float estripe = smoothstep(0.72 - eFW, 0.72 + eFW, fract(ed)) * (1.0 - smoothstep(0.92 - eFW, 0.92 + eFW, fract(ed)));
    col = mix(col, vec3(0.78, 0.16, 0.16), estripe * 0.42);
  }

  // 7. Razor-sharp anti-aliased province hairlines, national frontiers, and sepia ink coastlines.
  if (secondPW > 0.0 && secondOW == 0.0) {
    float pDist = provMargin / provFW;
    float pLine = 1.0 - smoothstep(0.35, 1.15, pDist);
    float pVis = mix(0.28, 0.16, paper);
    vec3 pInk = mix(vec3(0.14, 0.11, 0.09), vec3(0.34, 0.25, 0.18), paper);
    col = mix(col, pInk, pLine * pVis);
  }

  if (secondOW > 0.0) {
    float nDist = natMargin / natFW;
    bool touchesSel = (bestOwn == uSelectedOwner || secondOwn == uSelectedOwner) && uSelectedOwner >= 0;
    bool touchesPly = (bestOwn == uPlayerOwner || secondOwn == uPlayerOwner) && uPlayerOwner >= 0;
    float bw = touchesSel ? 2.15 : (touchesPly ? 1.9 : mix(1.65, 1.42, paper));
    float nLine = 1.0 - smoothstep(bw * 0.55, bw * 1.15, nDist);
    vec3 bInk = mix(vec3(0.12, 0.09, 0.07), vec3(0.22, 0.15, 0.10), paper);
    if (touchesPly) bInk = vec3(0.95, 0.74, 0.24);
    if (touchesSel) bInk = vec3(1.0, 0.96, 0.84);
    float bAlpha = (touchesSel || touchesPly) ? 0.96 : mix(0.88, 0.86, paper);
    col = mix(col, bInk, nLine * bAlpha);
  }

  float coastPx = abs(landW - 0.5) / coastFW;
  float coastStroke = 1.0 - smoothstep(0.55, 1.55, coastPx);
  vec3 coastInk = mix(vec3(0.14, 0.12, 0.10), vec3(0.24, 0.17, 0.11), paper);
  col = mix(col, coastInk, coastStroke * mix(0.48, 0.82, paper));

  vec2 edge = min(uvNorm, 1.0 - uvNorm);
  float vig = smoothstep(0.0, 0.045, min(edge.x, edge.y));
  col *= mix(0.90, 1.0, vig);

  float camDist = length(cameraPosition - vWorldPos);
  float fogF = smoothstep(uFogRange.x, uFogRange.y, camDist) * mix(0.30, 0.06, paper);
  col = mix(col, uFogColor, clamp(fogF, 0.0, 0.36));

  col = col / (1.0 + max(vec3(0.0), col - 0.90) * 0.40);
  float landMask = smoothstep(0.492, 0.505, landW);
  col = mix(bed, col, landMask);
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

// ------------------------------------------------------------------ Ocean & Parchment Chart Sea Shaders
const MAP3D_OCEAN_VERT = /* glsl */ `
out vec2 vWorldXZ;
out vec3 vWorldPos;

void main() {
  vWorldXZ = vec2(position.x, position.z);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const MAP3D_OCEAN_FRAG = /* glsl */ `
${MAP3D_GLSL_COMMON}

uniform vec3 uSunDir;
uniform vec3 uFogColor;
uniform vec2 uFogRange;

in vec2 vWorldXZ;
in vec3 vWorldPos;

out vec4 fragColor;

void main() {
  vec2 wp = vWorldXZ;
  if (wp.x < 0.0 || wp.x > uWorldSize.x || wp.y < 0.0 || wp.y > uWorldSize.y) discard;
  vec2 uvNorm = clamp(wp / uWorldSize, 0.0, 1.0);

  vec4 fields = texture(uTileFields, uvNorm);
  vec2 inEdge = min(uvNorm, 1.0 - uvNorm);
  float edgeFade = smoothstep(0.0, 0.030, min(inEdge.x, inEdge.y));
  float seaDist = fields.g * 36.0;
  float depth = clamp(-(fields.r * 2.0 - 1.0), 0.0, 1.0);
  float ringFW = max(fwidth(seaDist * 1.15), 0.02);
  float gridStep = 18.0;
  vec2 gCoord = wp / gridStep;
  vec2 gFW = max(fwidth(gCoord), vec2(1e-4));
  float eqFW = max(fwidth(wp.y), 1e-4);

  float landW = 0.0;
  if (seaDist < 2.2) {
    vec2 wuv = warpPos(wp);
    ivec2 i0 = ivec2(floor(wuv));
    vec2 f = wuv - vec2(i0);
    ivec2 p00 = clamp(i0, ivec2(0), uMaxTile);
    ivec2 p10 = clamp(i0 + ivec2(1, 0), ivec2(0), uMaxTile);
    ivec2 p01 = clamp(i0 + ivec2(0, 1), ivec2(0), uMaxTile);
    ivec2 p11 = clamp(i0 + ivec2(1, 1), ivec2(0), uMaxTile);
    if (fetchProv(p00) >= 0) landW += (1.0 - f.x) * (1.0 - f.y);
    if (fetchProv(p10) >= 0) landW += f.x * (1.0 - f.y);
    if (fetchProv(p01) >= 0) landW += (1.0 - f.x) * f.y;
    if (fetchProv(p11) >= 0) landW += f.x * f.y;
    if (landW > 0.515) discard;
  }

  float paper = smoothstep(0.03, 0.94, uPaperBlend);
  vec4 nLo = sampleNoise(wp, 0.032);
  vec4 nHi = sampleNoise(wp, 0.115);
  vec4 nMicro = sampleNoise(wp, 0.34);
  float camDist = length(cameraPosition - vWorldPos);

  // 1. Zoomed-in Imperator-inspired living sunlit Mediterranean sea.
  vec3 seaPhys = vec3(0.0);
  float alphaPhys = 0.85;
  if (paper < 0.995) {
    float shallowK = exp(-seaDist * 0.34);
    vec3 seaBase = mix(vec3(0.055, 0.175, 0.295), vec3(0.105, 0.315, 0.435), smoothstep(0.85, 0.15, depth));
    seaPhys = mix(seaBase, vec3(0.22, 0.56, 0.60), shallowK * 0.80);

    float t = uTime * 0.022;
    vec2 wuv1 = wp * 0.048 + vec2(t * 0.65, t * 0.38);
    vec2 wuv2 = wp * 0.110 + vec2(-t * 0.48, t * 0.72);
    float w1 = texture(uNoiseTex, wuv1).r;
    float w2 = texture(uNoiseTex, wuv2).a;
    float w1x = texture(uNoiseTex, wuv1 + vec2(0.018, 0.0)).r;
    float w1z = texture(uNoiseTex, wuv1 + vec2(0.0, 0.018)).r;
    float waveAmp = mix(1.7, 0.40, smoothstep(20.0, 120.0, camDist));
    vec3 waveN = normalize(vec3((w1 - w1x) * waveAmp, 1.0, (w1 - w1z) * waveAmp));

    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);
    vec3 H = normalize(L + V);
    float fresnel = pow(1.0 - max(0.0, dot(waveN, V)), 3.2);
    float spec = pow(max(0.0, dot(waveN, H)), 42.0) * mix(0.36, 0.12, smoothstep(20.0, 120.0, camDist));
    seaPhys = mix(seaPhys, vec3(0.48, 0.68, 0.80), fresnel * 0.32);
    seaPhys += vec3(1.0, 0.92, 0.76) * spec;
    seaPhys *= 0.95 + 0.08 * (w1 * 0.6 + w2 * 0.4);

    float surfWave = 0.5 + 0.5 * sin(seaDist * 4.5 - uTime * 2.0 + w1 * 3.5);
    float surfBand = smoothstep(0.35, 0.50, landW) * (0.42 + 0.58 * surfWave);
    seaPhys = mix(seaPhys, vec3(0.86, 0.94, 0.96), surfBand * 0.46);
    alphaPhys = mix(0.88, 0.56, shallowK) + surfBand * 0.20;
  }

  // 2. Zoomed-out Victoria/CK3-inspired warm antique cotton-rag parchment chart ocean.
  vec3 seaPaper = vec3(0.0);
  if (paper > 0.01) {
    float pGrain = nLo.b * 0.46 + nHi.b * 0.34 + nMicro.b * 0.20;
    float pMottle = nLo.r * 0.62 + nHi.r * 0.38;
    // Warm aged ivory-parchment sea with subtle organic tea-stain mottling (no cold blue void!).
    vec3 paperSeaBase = vec3(0.882, 0.838, 0.742) * (0.92 + 0.10 * pGrain) * (0.95 + 0.08 * pMottle);
    // Warm antique sea-slate coastal wash hugging every shore.
    float coastHalo = exp(-seaDist * 0.26);
    seaPaper = mix(paperSeaBase, vec3(0.718, 0.752, 0.712), coastHalo * 0.58);

    // Copperplate engraved coastal bathymetry ripple lines (classic 19th-century sea chart).
    if (seaDist < 4.8) {
      float ringWave = abs(fract(seaDist * 1.15) - 0.5);
      float ringLine = (1.0 - smoothstep(0.0, ringFW * 1.45, ringWave)) * smoothstep(4.2, 0.35, seaDist) * smoothstep(0.05, 0.32, seaDist);
      seaPaper = mix(seaPaper, vec3(0.45, 0.39, 0.31), ringLine * 0.34);
    }

    // Crisp warm-sepia latitude/longitude graticule lines.
    vec2 gDist = abs(fract(gCoord - 0.5) - 0.5) / gFW;
    float gLine = 1.0 - min(smoothstep(0.4, 1.3, gDist.x), smoothstep(0.4, 1.3, gDist.y));
    seaPaper = mix(seaPaper, vec3(0.46, 0.38, 0.29), gLine * 0.22);

    // Equator and Tropics subtle engraved reference parallels.
    float eqDist = abs(wp.y - uWorldSize.y * 0.5) / eqFW;
    float eqLine = 1.0 - smoothstep(0.4, 1.4, eqDist);
    seaPaper = mix(seaPaper, vec3(0.38, 0.30, 0.22), eqLine * 0.24);
    float tropDist = min(abs(wp.y - uWorldSize.y * 0.28), abs(wp.y - uWorldSize.y * 0.72)) / eqFW;
    float tropDash = step(0.45, fract(wp.x * 0.38));
    float tropLine = (1.0 - smoothstep(0.35, 1.2, tropDist)) * tropDash;
    seaPaper = mix(seaPaper, vec3(0.46, 0.38, 0.29), tropLine * 0.16);

    // Subtle portolan rhumb lines radiating across open ocean basins.
    vec2 rhC = wp - uWorldSize * vec2(0.24, 0.68);
    float rhR = length(rhC);
    if (rhR > 4.0) {
      float ang = atan(rhC.y, rhC.x);
      float spoke = abs(fract(ang / 0.39269908 + 0.5) - 0.5) * rhR * 0.39269908;
      float spokeFW = max(fwidth(spoke), 0.04);
      float rhLine = (1.0 - smoothstep(0.35, 1.2, spoke / spokeFW)) * smoothstep(4.0, 9.0, rhR);
      seaPaper = mix(seaPaper, vec3(0.50, 0.42, 0.32), rhLine * 0.09);
    }

    // Antique sheet edge patina, 4x3 chart fold creases, and warm study-lamp lighting.
    seaPaper *= mix(0.89, 1.0, edgeFade);
    seaPaper *= (1.0 + mapFoldShade(uvNorm));
    seaPaper *= studyLampLight(wp, uWorldSize);
  }

  vec3 col = mix(seaPhys, seaPaper, paper);
  float alpha = mix(clamp(alphaPhys, 0.0, 0.96), 0.992, paper);
  float shoreFeather = 1.0 - smoothstep(0.485, 0.512, landW);
  alpha *= shoreFeather;

  float fogF = smoothstep(uFogRange.x, uFogRange.y, camDist) * mix(0.30, 0.06, paper);
  col = mix(col, uFogColor, clamp(fogF, 0.0, 0.36));

  fragColor = vec4(clamp(col, 0.0, 1.0), clamp(alpha, 0.0, 1.0));
}
`;

// ------------------------------------------------------------------ Modeled 3D Carved River & Embankment Shaders
const MAP3D_RIVER_VERT = /* glsl */ `
uniform float uReliefScale;
in float aSide;  // -1..1 across water, +-1.6 on outer sculpted bank lip
in float aFlow;  // cumulative downstream distance
in float aBank;  // 0 = flowing water channel, 1 = sculpted mossy embankment
in float aSlope; // local downhill slope for white-water rapids
out float vSide;
out float vFlow;
out float vBank;
out float vSlope;
out vec2 vWorldXZ;
out vec3 vWorldPos;

void main() {
  vSide = aSide;
  vFlow = aFlow;
  vBank = aBank;
  vSlope = aSlope;
  // River water sits cleanly inside the carved valley floor; embankments frame both outer shoulders.
  float yBase = max(0.015, position.y * uReliefScale);
  float bankLift = aBank > 0.5 ? (0.036 + 0.018 * uReliefScale) : (0.056 + 0.026 * uReliefScale);
  vec3 pos = vec3(position.x, yBase + bankLift, position.z);
  vWorldXZ = vec2(pos.x, pos.z);
  vec4 wp = modelMatrix * vec4(pos, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const MAP3D_RIVER_FRAG = /* glsl */ `
uniform float uPaperBlend;
uniform float uTime;
uniform vec3 uSunDir;
uniform sampler2D uNoiseTex;
uniform vec3 uFogColor;
uniform vec2 uFogRange;

in float vSide;
in float vFlow;
in float vBank;
in float vSlope;
in vec2 vWorldXZ;
in vec3 vWorldPos;

out vec4 fragColor;

void main() {
  float edge = abs(vSide);
  float paper = smoothstep(0.05, 0.92, uPaperBlend);
  float camDist = length(cameraPosition - vWorldPos);

  if (vBank > 0.5) {
    // Sculpted lush & stony riverbanks along the channel (fades out cleanly in paper atlas mode).
    float bankVis = 1.0 - smoothstep(0.15, 0.70, paper);
    if (bankVis <= 0.02) discard;
    float outerFade = 1.0 - smoothstep(1.18, 1.58, edge);
    float wetBand = 1.0 - smoothstep(0.92, 1.18, edge);
    float n = texture(uNoiseTex, vWorldXZ * 0.28).r;
    vec3 grassBank = mix(vec3(0.24, 0.38, 0.20), vec3(0.34, 0.46, 0.25), n);
    vec3 wetStone  = mix(vec3(0.26, 0.22, 0.17), vec3(0.42, 0.37, 0.29), n);
    vec3 col = mix(grassBank, wetStone, wetBand * 0.82);
    float fogF = smoothstep(uFogRange.x, uFogRange.y, camDist) * 0.32;
    col = mix(col, uFogColor, clamp(fogF, 0.0, 0.45));
    fragColor = vec4(col, outerFade * bankVis * 0.92);
    return;
  }

  float fw = max(fwidth(edge), 0.04);
  float mask = 1.0 - smoothstep(0.84 - fw, 1.0, edge);
  if (mask <= 0.01) discard;

  // Flowing animated 3D water with downstream ripples, sun glints, Fresnel sky reflection & rapids foam.
  float center = clamp(1.0 - edge * edge, 0.0, 1.0);
  vec2 flowUv1 = vec2(vSide * 0.55, vFlow * 0.65 - uTime * 0.42);
  vec2 flowUv2 = vec2(vSide * 1.10 + 0.3, vFlow * 1.35 - uTime * 0.75);
  float r1 = texture(uNoiseTex, flowUv1).r;
  float r2 = texture(uNoiseTex, flowUv2).a;
  float r1x = texture(uNoiseTex, flowUv1 + vec2(0.03, 0.0)).r;
  float r1z = texture(uNoiseTex, flowUv1 + vec2(0.0, 0.03)).r;
  vec3 waterN = normalize(vec3((r1 - r1x) * 1.6, 1.0, (r1 - r1z) * 1.6));
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunDir);
  vec3 H = normalize(L + V);
  float fresnel = pow(1.0 - max(0.0, dot(waterN, V)), 3.0);
  float spec = pow(max(0.0, dot(waterN, H)), 38.0) * 0.58;

  vec3 deepWater = vec3(0.07, 0.25, 0.37);
  vec3 midWater  = vec3(0.16, 0.44, 0.55);
  vec3 physCol = mix(deepWater, midWater, center * 0.72 + (r1 * 0.5 + r2 * 0.5) * 0.25);
  // Subtle dark bank contact AO at water's edge
  physCol *= mix(0.68, 1.05, smoothstep(0.95, 0.45, edge));
  physCol = mix(physCol, vec3(0.56, 0.74, 0.84), fresnel * 0.38);
  physCol += vec3(1.0, 0.94, 0.80) * spec;

  // White-water rapids on steep highland streams + fine edge ripple foam.
  float rapidNoise = smoothstep(0.42, 0.82, r1 * 0.55 + r2 * 0.45);
  float rapids = smoothstep(0.08, 0.28, vSlope) * rapidNoise * 0.65;
  float bankFoam = smoothstep(0.70, 0.92, edge) * smoothstep(0.45, 0.85, r2) * 0.34;
  physCol = mix(physCol, vec3(0.88, 0.94, 0.96), clamp(rapids + bankFoam, 0.0, 0.78));

  // Antique engraved sepia-teal river line in parchment atlas view.
  vec3 paperCol = mix(vec3(0.40, 0.49, 0.50), vec3(0.52, 0.60, 0.59), center * 0.55);
  vec3 col = mix(physCol, paperCol, paper);
  float alpha = mask * mix(0.96, 0.64, paper);

  float fogF = smoothstep(uFogRange.x, uFogRange.y, camDist) * mix(0.32, 0.08, paper);
  col = mix(col, uFogColor, clamp(fogF, 0.0, 0.42));
  fragColor = vec4(clamp(col, 0.0, 1.0), alpha);
}
`;

// ------------------------------------------------------------------ Raised Ballast Railway & Road Embankment Shaders
const MAP3D_ROAD_VERT = /* glsl */ `
uniform float uReliefScale;
in float aSide;
in float aDist;
in float aRail;
out float vSide;
out float vDist;
out float vRail;
out vec3 vWorldPos;

void main() {
  vSide = aSide;
  vDist = aDist;
  vRail = aRail;
  // Subtle crowned embankment lift so rail beds sit visibly proud above meadow grass.
  float crown = (1.0 - aSide * aSide) * mix(0.022, 0.052, aRail);
  vec3 pos = vec3(position.x, max(0.02, position.y * uReliefScale) + 0.042 + crown, position.z);
  vec4 wp = modelMatrix * vec4(pos, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const MAP3D_ROAD_FRAG = /* glsl */ `
uniform float uPaperBlend;
uniform vec3 uSunDir;
uniform vec3 uFogColor;
uniform vec2 uFogRange;

in float vSide;
in float vDist;
in float vRail;
in vec3 vWorldPos;

out vec4 fragColor;

void main() {
  // Smoothly fade in as you zoom down into the 3D physical landscape.
  float vis = smoothstep(0.62, 0.14, uPaperBlend);
  if (vis <= 0.01) discard;
  float edge = abs(vSide);
  float fw = max(fwidth(edge), 0.06);
  float mask = 1.0 - smoothstep(0.82 - fw, 1.0, edge);
  if (mask <= 0.01) discard;

  // Rural macadam/cobblestone road: warm ochre crown with dark stone curb verges.
  vec3 roadCol = mix(vec3(0.36, 0.30, 0.22), vec3(0.78, 0.70, 0.56), 1.0 - smoothstep(0.18, 0.82, edge));

  // Victorian railway: crushed-granite ballast bed, dark timber crossties & gleaming twin steel rails.
  float tieMask = step(0.44, fract(vDist * 7.2)) * (1.0 - smoothstep(0.54, 0.68, edge));
  float railMask = (1.0 - smoothstep(0.04, 0.11, abs(edge - 0.36)));
  vec3 ballast = mix(vec3(0.28, 0.25, 0.22), vec3(0.52, 0.48, 0.43), 1.0 - smoothstep(0.25, 0.90, edge));
  vec3 railCol = mix(ballast, vec3(0.21, 0.15, 0.10), tieMask * 0.82);
  railCol = mix(railCol, vec3(0.84, 0.82, 0.78), railMask * 0.94);

  vec3 col = mix(roadCol, railCol, vRail);

  float camDist = length(cameraPosition - vWorldPos);
  float fogF = smoothstep(uFogRange.x, uFogRange.y, camDist) * 0.32;
  col = mix(col, uFogColor, clamp(fogF, 0.0, 0.45));
  fragColor = vec4(col, mask * vis * mix(0.82, 0.96, vRail));
}
`;

// ------------------------------------------------------------------ Multi-Material Instanced 3D Forests Shaders
const MAP3D_PROP_VERT = /* glsl */ `
uniform float uReliefScale;
uniform float uPaperBlend;
in vec3 aPartColor; // per-vertex part color (brown trunk bark vs foliage base)
in vec2 aPartMat;   // x = instance-tint strength (0 bark, 1 leaves), y = ambient occlusion
in vec3 aOffset;    // x, rawY, z
in vec3 aScaleRot;  // sx, sy, rotY
in vec3 aColor;     // per-instance foliage tint
out vec3 vNormalW;
out vec3 vColor;
out float vAO;
out float vVis;
out vec3 vWorldPos;

void main() {
  float vis = smoothstep(0.64, 0.14, uPaperBlend);
  vVis = vis;
  float c = cos(aScaleRot.z), s = sin(aScaleRot.z);
  vec3 lp = vec3(position.x * aScaleRot.x, position.y * aScaleRot.y * vis, position.z * aScaleRot.x);
  vec3 rp = vec3(lp.x * c - lp.z * s, lp.y, lp.x * s + lp.z * c);
  vec3 worldBase = vec3(aOffset.x, max(0.03, aOffset.y * uReliefScale), aOffset.z);
  vec3 wp = worldBase + rp;
  vWorldPos = wp;
  vec3 rn = vec3(normal.x * c - normal.z * s, normal.y, normal.x * s + normal.z * c);
  vNormalW = normalize(rn);
  vColor = mix(aPartColor, aPartColor * aColor * 2.1, aPartMat.x);
  vAO = aPartMat.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

const MAP3D_PROP_FRAG = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uFogColor;
uniform vec2 uFogRange;
uniform vec2 uWorldSize;
uniform float uSeason;
uniform float uSeasonAmp;
uniform float uIsFoliage;

in vec3 vNormalW;
in vec3 vColor;
in float vAO;
in float vVis;
in vec3 vWorldPos;

out vec4 fragColor;

void main() {
  if (vVis <= 0.02) discard;
  vec3 N = normalize(vNormalW);
  float ndl = max(0.0, dot(N, normalize(uSunDir)));
  float lit = ndl * 0.72 + 0.28;
  // Hemispheric seasonal tinting for 3D forests (autumn amber, winter frost) & winter snow on tops.
  float latSigned = (0.5 - clamp(vWorldPos.z / max(1.0, uWorldSize.y), 0.0, 1.0)) * 2.0;
  float lat = abs(latSigned);
  float seasonLat = smoothstep(0.16, 0.50, lat) * uSeasonAmp;
  float phi = uSeason * 6.2831853 + (latSigned < 0.0 ? 3.14159265 : 0.0);
  float winterW = max(0.0, cos(phi)) * seasonLat;
  float springW = max(0.0, sin(phi)) * seasonLat;
  float autumnW = max(0.0, -sin(phi)) * seasonLat;

  vec3 baseCol = vColor;
  if (uIsFoliage > 0.5) {
    float vari = fract(sin(dot(floor(vWorldPos.xz * 2.5), vec2(12.9898, 78.233))) * 43758.5453);
    vec3 autumnLeaf = mix(vec3(0.62, 0.34, 0.14), vec3(0.80, 0.56, 0.19), vari);
    baseCol = mix(baseCol, baseCol * vec3(0.96, 1.12, 0.90), springW * 0.40);
    baseCol = mix(baseCol, autumnLeaf, autumnW * (0.42 + 0.34 * vari) * smoothstep(0.22, 0.55, lat));
    float frost = winterW * smoothstep(0.42, 0.80, lat) * smoothstep(0.35, 0.90, vAO);
    baseCol = mix(baseCol, vec3(0.88, 0.92, 0.96), frost * 0.68);
  } else {
    float roofSnow = winterW * smoothstep(0.52, 0.86, lat) * smoothstep(0.62, 0.96, vAO);
    baseCol = mix(baseCol, vec3(0.92, 0.94, 0.97), roofSnow * 0.62);
  }
  float ao = mix(0.62, 1.08, clamp(vAO, 0.0, 1.0));
  vec3 sunCol = vec3(1.14, 1.05, 0.92) + vec3(0.07, 0.02, -0.05) * autumnW + vec3(-0.08, -0.02, 0.10) * winterW;
  vec3 col = baseCol * (sunCol * lit * 0.84 + vec3(0.38, 0.46, 0.54) * 0.40) * ao;
  float camDist = length(cameraPosition - vWorldPos);
  float fogF = smoothstep(uFogRange.x, uFogRange.y, camDist) * 0.34;
  col = mix(col, uFogColor, clamp(fogF, 0.0, 0.45));
  fragColor = vec4(clamp(col, 0.0, 1.0), vVis);
}
`;

// ------------------------------------------------------------------ Batched Multi-Material 3D Architecture & Landmarks
const MAP3D_MODEL_VERT = /* glsl */ `
uniform float uReliefScale;
uniform float uPaperBlend;
in vec3 aAnchor; // worldBase (x, rawGroundY, z)
in vec3 aColor;  // per-part RGB (limestone, terracotta, brick, verdigris copper, iron, brass)
in vec3 aMat;    // x = metalness, y = emissive (lit windows/beacons), z = vertical AO
out vec3 vNormalW;
out vec3 vColor;
out vec3 vMat;
out float vVis;
out vec3 vWorldPos;

void main() {
  float vis = smoothstep(0.64, 0.14, uPaperBlend);
  vVis = vis;
  vec3 worldBase = vec3(aAnchor.x, max(0.02, aAnchor.y * uReliefScale), aAnchor.z);
  vec3 wp = worldBase + vec3(position.x, position.y * vis, position.z);
  vWorldPos = wp;
  vNormalW = normalize(normal);
  vColor = aColor;
  vMat = aMat;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

// ------------------------------------------------------------------ Dynamic Moving 3D Steam Trains & Ocean Steamships
const MAP3D_TRAFFIC_VERT = /* glsl */ `
uniform float uReliefScale;
uniform float uPaperBlend;
in vec3 aColor;
in vec3 aMat;
in vec4 aInstPos; // x, rawY, z, yaw
in float aInstScale;
out vec3 vNormalW;
out vec3 vColor;
out vec3 vMat;
out float vVis;
out vec3 vWorldPos;

void main() {
  float vis = smoothstep(0.62, 0.14, uPaperBlend);
  vVis = vis;
  float yaw = aInstPos.w;
  float c = cos(yaw), s = sin(yaw);
  float sc = aInstScale * vis;
  vec3 lp = position * sc;
  vec3 rp = vec3(lp.x * c - lp.z * s, lp.y, lp.x * s + lp.z * c);
  float baseY = aInstPos.y >= 0.0 ? max(0.02, aInstPos.y * uReliefScale) + 0.065 : 0.015;
  vec3 wp = vec3(aInstPos.x, baseY, aInstPos.z) + rp;
  vWorldPos = wp;
  vec3 rn = vec3(normal.x * c - normal.z * s, normal.y, normal.x * s + normal.z * c);
  vNormalW = normalize(rn);
  vColor = aColor;
  vMat = aMat;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

const MAP3D_MODEL_FRAG = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uFogColor;
uniform vec2 uFogRange;

in vec3 vNormalW;
in vec3 vColor;
in vec3 vMat;
in float vVis;
in vec3 vWorldPos;

out vec4 fragColor;

void main() {
  if (vVis <= 0.02) discard;
  vec3 N = normalize(vNormalW);
  vec3 L = normalize(uSunDir);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 H = normalize(L + V);

  float metal = clamp(vMat.x, 0.0, 1.0);
  float emis  = clamp(vMat.y, 0.0, 1.0);
  float ao    = mix(0.58, 1.08, clamp(vMat.z, 0.0, 1.0));

  float ndl = max(0.0, dot(N, L));
  float wrap = ndl * 0.72 + 0.28;
  vec3 amb = mix(vec3(0.32, 0.30, 0.26), vec3(0.46, 0.52, 0.58), N.y * 0.5 + 0.5);

  vec3 diff = vColor * (vec3(1.16, 1.06, 0.92) * wrap * 0.86 + amb * 0.44);
  float specPow = pow(max(0.0, dot(N, H)), mix(22.0, 56.0, metal));
  vec3 specTint = mix(vec3(1.0, 0.95, 0.85), vColor * 1.25 + vec3(0.20, 0.16, 0.08), metal);
  vec3 col = (diff + specTint * specPow * mix(0.12, 0.78, metal)) * ao;
  // Warm glowing architectural windows, firebox glints & lighthouse lanterns.
  col = mix(col, vColor * 1.35 + vec3(0.28, 0.18, 0.04), emis);

  float camDist = length(cameraPosition - vWorldPos);
  float fogF = smoothstep(uFogRange.x, uFogRange.y, camDist) * 0.32;
  col = mix(col, uFogColor, clamp(fogF, 0.0, 0.45));
  fragColor = vec4(clamp(col, 0.0, 1.0), vVis);
}
`;

// ------------------------------------------------------------------ Animated 3D Steam & Chimney Smoke Puffs
const MAP3D_SMOKE_VERT = /* glsl */ `
uniform float uReliefScale;
uniform float uPaperBlend;
uniform float uTime;
in vec4 aEmitter; // x, rawY, z, localLiftY
in vec4 aParam;   // x = speed, y = phase, z = maxSize, w = smokeTint (0 dark factory, 1 white steam)
out float vAlpha;
out float vTint;
out vec3 vNormalW;

void main() {
  float vis = smoothstep(0.56, 0.14, uPaperBlend);
  float life = fract(uTime * aParam.x + aParam.y);
  // Rise gently and drift softly downwind (+X, +Z) as each puff expands and dissipates.
  float size = mix(aParam.z * 0.32, aParam.z * 1.35, pow(life, 0.65)) * vis;
  float rise = life * aParam.z * 5.2;
  vec3 drift = vec3(life * aParam.z * 2.8, rise, life * aParam.z * 1.4);
  float baseY = aEmitter.y >= 0.0 ? max(0.02, aEmitter.y * uReliefScale) + aEmitter.w * vis : aEmitter.w * vis;
  vec3 wp = vec3(aEmitter.x, baseY, aEmitter.z) + drift + position * size;
  vNormalW = normalize(normal);
  vTint = aParam.w;
  vAlpha = vis * smoothstep(0.0, 0.14, life) * pow(1.0 - life, 1.55) * 0.62;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

const MAP3D_SMOKE_FRAG = /* glsl */ `
uniform vec3 uSunDir;
in float vAlpha;
in float vTint;
in vec3 vNormalW;

out vec4 fragColor;

void main() {
  if (vAlpha <= 0.01) discard;
  float ndl = max(0.0, dot(normalize(vNormalW), normalize(uSunDir))) * 0.45 + 0.55;
  vec3 soot = vec3(0.36, 0.35, 0.34);
  vec3 steam = vec3(0.95, 0.94, 0.91);
  vec3 col = mix(soot, steam, vTint) * ndl;
  fragColor = vec4(col, vAlpha);
}
`;


// ------------------------------------------------------------------ Physical Walnut Plank Tabletop Shaders
const MAP3D_TABLE_VERT = /* glsl */ `
out vec2 vWorldXZ;
out vec3 vWorldPos;

void main() {
  vWorldXZ = vec2(position.x, position.z);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const MAP3D_TABLE_FRAG = /* glsl */ `
uniform vec2 uWorldSize;
uniform float uMapMargin;
uniform sampler2D uNoiseTex;
uniform vec3 uSunDir;
uniform int uPropShadowCount;
uniform vec4 uPropShadows[12]; // cx, cz, rx, rz

in vec2 vWorldXZ;
in vec3 vWorldPos;

out vec4 fragColor;

float hash1f(float p) {
  return fract(sin(p * 127.1 + 311.7) * 43758.5453123);
}

float sdBox2D(vec2 p, vec2 b) {
  vec2 d = abs(p) - b;
  return length(max(d, vec2(0.0))) + min(max(d.x, d.y), 0.0);
}

void main() {
  vec2 wp = vWorldXZ;
  if (wp.x > 0.0 && wp.x < uWorldSize.x && wp.y > 0.0 && wp.y < uWorldSize.y) discard;

  // Hand-planed walnut / mahogany desk planks running horizontally along X.
  float plankW = max(12.0, uWorldSize.y * 0.145);
  float zShift = wp.y + 512.0;
  float pIdx = floor(zShift / plankW);
  float pV = fract(zShift / plankW);
  float pSeed = hash1f(pIdx);
  float pSeed2 = hash1f(pIdx * 1.73 + 19.4);

  // Staggered plank end butt joints along X.
  float plankL = max(68.0, uWorldSize.x * 0.62);
  float xShift = wp.x + pSeed * plankL + 512.0;
  float segIdx = floor(xShift / plankL);
  float segU = fract(xShift / plankL);
  float boardSeed = hash1f(pIdx * 31.7 + segIdx * 13.3);
  float boardWarm = hash1f(pIdx * 7.1 + segIdx * 43.9);

  // Flowing organic wood grain & subtle cathedral rings stretched along the plank length.
  vec2 gUvLo = vec2(wp.x * 0.0065 + boardSeed * 5.7, wp.y * 0.052 + pSeed2 * 4.3);
  vec2 gUvHi = vec2(wp.x * 0.024 + pSeed * 3.1, wp.y * 0.20 + boardSeed * 2.9);
  vec2 poreUv = vec2(wp.x * 0.055, wp.y * 0.72);
  vec4 nLo = texture(uNoiseTex, gUvLo);
  vec4 nHi = texture(uNoiseTex, gUvHi);
  float pores = texture(uNoiseTex, poreUv).a;

  float ringField = (pV - 0.5) * 7.2 + (nLo.r - 0.5) * 4.6 + (nHi.r - 0.5) * 1.35 + boardSeed * 6.283;
  float rings = 0.5 + 0.5 * sin(ringField * 3.14159);
  float grain = clamp(rings * 0.58 + nLo.b * 0.24 + nHi.a * 0.18, 0.0, 1.0);

  // Hand-rubbed dark walnut & warm mahogany palette with subtle board-to-board variation.
  vec3 woodDark = vec3(0.112, 0.062, 0.032);
  vec3 woodMid  = vec3(0.228, 0.135, 0.074);
  vec3 woodWarm = vec3(0.312, 0.190, 0.106);
  vec3 col = mix(woodDark, woodMid, smoothstep(0.12, 0.78, grain));
  col = mix(col, woodWarm, smoothstep(0.68, 0.98, grain) * 0.58);
  col *= mix(0.86, 1.13, boardWarm);
  col *= (0.93 + 0.11 * pores);

  // Beveled plank seams (horizontal board joints + staggered butt joints).
  float hEdge = min(pV, 1.0 - pV) * plankW;
  float hFW = max(fwidth(hEdge), 0.04);
  float hGroove = 1.0 - smoothstep(0.05, 0.24 + hFW * 0.8, hEdge);
  float hBevelHi = smoothstep(0.16, 0.34, pV * plankW) * (1.0 - smoothstep(0.34, 0.72, pV * plankW));

  float vEdge = min(segU, 1.0 - segU) * plankL;
  float vFW = max(fwidth(vEdge), 0.04);
  float vGroove = 1.0 - smoothstep(0.04, 0.20 + vFW * 0.8, vEdge);

  float seam = max(hGroove, vGroove * 0.88);
  col = mix(col, vec3(0.042, 0.022, 0.011), seam * 0.86);
  col += vec3(0.042, 0.026, 0.014) * hBevelHi * (1.0 - seam);

  // Warm overhead study-lamp illumination & subtle satin-varnish wood sheen.
  vec2 cMap = uWorldSize * 0.5;
  vec2 lampXZ = uWorldSize * vec2(0.34, 0.26);
  float span = max(uWorldSize.x, uWorldSize.y);
  vec2 ld = (wp - lampXZ) / span;
  float lampFalloff = mix(1.18, 0.42, clamp(dot(ld, ld) * 0.92, 0.0, 1.0));

  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(vec3(lampXZ.x - wp.x, span * 0.78, lampXZ.y - wp.y));
  vec3 H = normalize(L + V);
  vec3 woodN = normalize(vec3((nHi.r - 0.5) * 0.06, 1.0, (nHi.a - 0.5) * 0.10 + hBevelHi * 0.08));
  float spec = pow(max(0.0, dot(woodN, H)), 22.0) * (1.0 - seam) * (0.55 + 0.45 * grain);
  float fresnel = pow(1.0 - max(0.0, dot(woodN, V)), 3.0);

  col *= vec3(1.06, 0.98, 0.88) * lampFalloff;
  col += vec3(0.42, 0.30, 0.18) * spec * 0.26 * lampFalloff;
  col += vec3(0.18, 0.12, 0.07) * fresnel * 0.10 * lampFalloff;

  // Soft directional drop shadow + tight contact occlusion cast by the raised physical map board.
  vec2 halfBoard = uWorldSize * 0.5 + vec2(uMapMargin);
  float sdRim = sdBox2D(wp - cMap, halfBoard);
  vec2 shOff = vec2(2.4, 2.0);
  float sdDrop = sdBox2D((wp - shOff) - cMap, halfBoard);
  float dropSh = mix(0.36, 1.0, smoothstep(-0.8, 5.8, sdDrop));
  float contactSh = mix(0.42, 1.0, smoothstep(-0.3, 1.6, sdRim));
  col *= min(dropSh, contactSh);

  // Soft contact + cast shadows on the wood beneath all 3D desk props.
  float propSh = 1.0;
  for (int i = 0; i < 12; i++) {
    if (i >= uPropShadowCount) break;
    vec4 s = uPropShadows[i];
    vec2 dp = (wp - (s.xy + vec2(0.85, 0.75))) / max(s.zw, vec2(0.5));
    float d2 = dot(dp, dp);
    float castS = mix(0.44, 1.0, smoothstep(0.42, 1.38, d2));
    vec2 dp0 = (wp - s.xy) / max(s.zw * 0.82, vec2(0.4));
    float aoS = mix(0.48, 1.0, smoothstep(0.25, 1.05, dot(dp0, dp0)));
    propSh = min(propSh, min(castS, aoS));
  }
  col *= propSh;

  // Cozy far-desk dark walnut vignette so outer edges blend smoothly into the table background.
  vec2 dv = (wp - cMap) / (span * 1.15);
  float edgeVig = mix(1.0, 0.32, smoothstep(0.45, 1.45, length(dv)));
  col *= edgeVig;

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

// ------------------------------------------------------------------ Physical Parchment Map Margin & Beveled Board Frame
const MAP3D_FRAME_VERT = /* glsl */ `
in float aFaceType; // 0 = top parchment neatline border, 1 = beveled outer board sidewall
out vec2 vWorldXZ;
out vec3 vWorldPos;
out vec3 vNormalW;
out float vFaceType;

void main() {
  vFaceType = aFaceType;
  vWorldXZ = vec2(position.x, position.z);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const MAP3D_FRAME_FRAG = /* glsl */ `
${MAP3D_GLSL_COMMON}

uniform float uMapMargin;
uniform vec3 uSunDir;

in vec2 vWorldXZ;
in vec3 vWorldPos;
in vec3 vNormalW;
in float vFaceType;

out vec4 fragColor;

void main() {
  vec2 wp = vWorldXZ;
  vec4 nLo = sampleNoise(wp, 0.032);
  vec4 nHi = sampleNoise(wp, 0.115);
  vec4 nMicro = sampleNoise(wp, 0.34);
  float paper = smoothstep(0.03, 0.94, uPaperBlend);
  float lamp = studyLampLight(wp, uWorldSize);

  // Beveled outer slab sidewall (layered cotton-paper stack over dark carved walnut board rim).
  if (vFaceType > 0.5) {
    vec3 N = normalize(vNormalW);
    float ndl = max(0.0, dot(N, normalize(uSunDir))) * 0.65 + 0.35;
    float yNorm = clamp((vWorldPos.y + 0.58) / 0.60, 0.0, 1.0);
    // Top ~30% is the thick parchment paper sheet stack; bottom ~70% is carved walnut/brass backing board.
    float stackLines = 0.92 + 0.08 * sin(vWorldPos.y * 120.0);
    vec3 paperEdge = vec3(0.84, 0.78, 0.66) * stackLines;
    vec3 woodLip = mix(vec3(0.14, 0.082, 0.044), vec3(0.26, 0.16, 0.09), nHi.r);
    float brassTrim = smoothstep(0.64, 0.70, yNorm) * (1.0 - smoothstep(0.73, 0.78, yNorm));
    vec3 baseCol = mix(woodLip, paperEdge, smoothstep(0.68, 0.76, yNorm));
    baseCol = mix(baseCol, vec3(0.68, 0.52, 0.24), brassTrim * 0.85);
    vec3 col = baseCol * ndl * lamp * mix(0.62, 1.0, yNorm);
    fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    return;
  }

  // Top physical parchment margin with classic 19th-century cartographic degree-bar neatline.
  vec2 outXY = max(vec2(0.0) - wp, wp - uWorldSize);
  float d = max(outXY.x, outXY.y);
  float fw = max(fwidth(d), 0.015);
  float pGrain = nLo.b * 0.46 + nHi.b * 0.34 + nMicro.b * 0.20;
  float pMottle = nLo.r * 0.60 + nHi.r * 0.40;

  // Heavy cream cotton-rag parchment border, gently darkening toward the outer deckle edge.
  vec3 parchment = vec3(0.908, 0.862, 0.762) * (0.92 + 0.10 * pGrain) * (0.95 + 0.07 * pMottle);
  float outerAge = smoothstep(uMapMargin * 0.55, uMapMargin, d);
  parchment = mix(parchment, vec3(0.755, 0.685, 0.562) * (0.94 + 0.08 * pGrain), outerAge * 0.55);

  // Subtle walnut-and-brass inlay warmth when zoomed into 3D relief diorama mode.
  vec3 dioramaFrame = mix(vec3(0.28, 0.18, 0.10) * (0.90 + 0.14 * nHi.r), parchment * 0.86, 0.52);
  vec3 col = mix(dioramaFrame, parchment, mix(0.45, 1.0, paper));

  vec3 ink = vec3(0.21, 0.15, 0.10);
  vec3 creamBar = vec3(0.945, 0.905, 0.812) * (0.95 + 0.07 * pGrain);
  vec3 brassInk = vec3(0.64, 0.48, 0.22);

  float barIn = uMapMargin * 0.10;
  float barOut = uMapMargin * 0.40;
  float outerHair = uMapMargin * 0.54;

  // Alternating degree-bar blocks along all four sides, and ornate rosette squares in the 4 corners.
  bool inCorner = (outXY.x > 0.001 && outXY.y > 0.001);
  if (d >= barIn && d <= barOut) {
    if (inCorner) {
      // Corner medallion square with engraved diamond rosette.
      vec2 cLoc = (outXY - vec2((barIn + barOut) * 0.5)) / max(0.01, (barOut - barIn) * 0.5);
      float diam = abs(cLoc.x) + abs(cLoc.y);
      col = mix(creamBar, ink, smoothstep(0.62, 0.54, diam) * 0.85);
      col = mix(col, brassInk, smoothstep(0.32, 0.24, diam) * 0.9);
    } else {
      float degStep = max(6.0, uWorldSize.x / 18.0);
      float coord = (outXY.y > outXY.x) ? wp.x : wp.y;
      float seg = floor(coord / degStep);
      float odd = mod(seg, 2.0);
      vec3 barCol = mix(creamBar, ink, odd * 0.86);
      // Fine degree tick subdivision halfway through cream blocks.
      float subTick = abs(fract(coord / degStep) - 0.5);
      float tickLine = 1.0 - smoothstep(0.015, 0.04, subTick);
      barCol = mix(barCol, ink, tickLine * (1.0 - odd) * 0.35);
      col = barCol;
    }
  }

  // Crisp neatline rules (map boundary, degree bar inner/outer, outer ornamental hairline).
  float r0 = 1.0 - smoothstep(0.35, 1.35, abs(d) / fw);
  float r1 = 1.0 - smoothstep(0.35, 1.35, abs(d - barIn) / fw);
  float r2 = 1.0 - smoothstep(0.45, 1.55, abs(d - barOut) / fw);
  float r3 = 1.0 - smoothstep(0.35, 1.30, abs(d - outerHair) / fw);
  // Corner square divider lines cleanly framing each corner box.
  float cLine = 0.0;
  if (d <= barOut && d >= 0.0) {
    float cxD = abs(outXY.x) / fw;
    float cyD = abs(outXY.y) / fw;
    if (outXY.y >= barIn) cLine = max(cLine, 1.0 - smoothstep(0.35, 1.3, cxD));
    if (outXY.x >= barIn) cLine = max(cLine, 1.0 - smoothstep(0.35, 1.3, cyD));
  }
  col = mix(col, ink, clamp(max(max(r0 * 0.88, r1 * 0.78), max(r2 * 0.88, cLine * 0.78)), 0.0, 1.0));
  col = mix(col, mix(brassInk, ink, 0.55), r3 * 0.62);

  // Outer parchment sheet edge bevel & deckle shadow.
  float deckle = smoothstep(uMapMargin - 0.55, uMapMargin, d);
  col = mix(col, vec3(0.42, 0.33, 0.22), deckle * 0.46);

  // Continue subtle chart fold creases across the paper margin & apply study-lamp lighting.
  vec2 uvNorm = clamp(wp / uWorldSize, 0.0, 1.0);
  col *= (1.0 + mapFoldShade(uvNorm) * paper);
  col *= lamp;

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

// ------------------------------------------------------------------ 3D Physical Desk Props (Brass Instruments, Books, Scrolls)
const MAP3D_DESK_PROP_VERT = /* glsl */ `
in vec3 aColor;
in vec3 aMat; // x = metalness (brass), y = roughness, z = vertical AO
out vec3 vNormalW;
out vec3 vColor;
out vec3 vMat;
out vec3 vWorldPos;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vColor = aColor;
  vMat = aMat;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const MAP3D_DESK_PROP_FRAG = /* glsl */ `
uniform vec2 uWorldSize;
uniform vec3 uSunDir;

in vec3 vNormalW;
in vec3 vColor;
in vec3 vMat;
in vec3 vWorldPos;

out vec4 fragColor;

void main() {
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec2 lampXZ = uWorldSize * vec2(0.34, 0.26);
  float span = max(uWorldSize.x, uWorldSize.y);
  vec3 L = normalize(vec3(lampXZ.x - vWorldPos.x, span * 0.72, lampXZ.y - vWorldPos.z));
  vec3 H = normalize(L + V);

  float metal = clamp(vMat.x, 0.0, 1.0);
  float rough = clamp(vMat.y, 0.08, 1.0);
  float ao = mix(0.62, 1.06, clamp(vMat.z, 0.0, 1.0));

  float ndl = max(0.0, dot(N, L));
  float wrap = ndl * 0.74 + 0.26;
  // Warm desk bounce fill from below + soft cool study room skylight.
  vec3 amb = mix(vec3(0.24, 0.16, 0.10), vec3(0.38, 0.34, 0.28), N.y * 0.5 + 0.5);

  vec3 diff = vColor * (vec3(1.16, 1.04, 0.88) * wrap * 0.86 + amb * 0.52);
  float shininess = mix(72.0, 10.0, rough);
  float specPow = pow(max(0.0, dot(N, H)), shininess);
  vec3 specTint = mix(vec3(1.0, 0.94, 0.82), vColor * 1.35 + vec3(0.25, 0.18, 0.06), metal);
  float specAmt = mix(0.22, 0.92, metal) * (1.15 - rough * 0.75);
  float fresnel = pow(1.0 - max(0.0, dot(N, V)), 3.2) * (0.14 + 0.40 * metal);

  vec2 ld = (vWorldPos.xz - lampXZ) / span;
  float lampFalloff = mix(1.12, 0.62, clamp(dot(ld, ld) * 0.85, 0.0, 1.0));

  vec3 col = (diff + specTint * (specPow * specAmt + fresnel * 0.35)) * ao * lampFalloff;
  // Subtle filmic highlight rolloff so brass gleams without harsh clipping.
  col = col / (1.0 + max(vec3(0.0), col - 0.88) * 0.45);
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

