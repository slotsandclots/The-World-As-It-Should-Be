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

  // 5. Victoria-inspired clean warm Parchment Paper Atlas (zoomed out).
  float effBorderDist = min(natDistTiles, coastDistTiles * 1.15);
  float wideWash = pow(1.0 - clamp(effBorderDist / 3.9, 0.0, 1.0), 1.50);
  float tightRim = (secondOW > 0.0 ? smoothstep(0.45, 0.0, natMargin) : 0.0) * 0.58;
  float coastRim = smoothstep(0.62, 0.50, landW) * 0.46;
  float washAmt = clamp(wideWash * 0.86 + max(tightRim, coastRim) * 0.55, 0.0, 1.0);

  vec3 paperCol = vec3(0.0);
  if (paper > 0.01) {
    float pGrain = nLo.b * 0.60 + nHi.b * 0.40;
    vec3 vellum = vec3(0.945, 0.922, 0.862) * (0.94 + 0.10 * pGrain);
    vec3 paperInterior = mix(vellum, fillCol * (0.97 + 0.06 * pGrain), uMapModeType == 1 ? 0.68 : 0.44);
    vec3 paperEdge = mix(borderBandCol, borderBandCol * 0.84, 0.22) * (0.95 + 0.08 * pGrain);
    paperCol = mix(paperInterior, paperEdge, washAmt * (uMapModeType == 1 ? 0.50 : 0.84));
    // Gentle engraved relief embossing over mountain ranges without muddying pastel fills.
    paperCol *= (1.0 + (ndl - 0.58) * smoothstep(0.26, 0.76, hLand) * 0.12);
  }

  vec3 col = mix(physFinal, paperCol, paper);

  // 6. Selected nation highlight & crisp resolution-independent hatching.
  if (isSelected) {
    col = mix(col, vec3(1.0, 0.985, 0.92), 0.11 + 0.08 * washAmt);
  }
  if (isOccupied) {
    float stripe = smoothstep(0.38 - diagFW, 0.38 + diagFW, fract(diag)) * (1.0 - smoothstep(0.76 - diagFW, 0.76 + diagFW, fract(diag)));
    col = mix(col, mix(occCol, occCol * 0.85, paper * 0.3), stripe * 0.72);
  } else if (isEnemy) {
    float estripe = smoothstep(0.72 - eFW, 0.72 + eFW, fract(ed)) * (1.0 - smoothstep(0.92 - eFW, 0.92 + eFW, fract(ed)));
    col = mix(col, vec3(0.78, 0.16, 0.16), estripe * 0.42);
  }

  // 7. Razor-sharp anti-aliased province hairlines, national frontiers, and ink coastlines.
  if (secondPW > 0.0 && secondOW == 0.0) {
    float pDist = provMargin / provFW;
    float pLine = 1.0 - smoothstep(0.35, 1.15, pDist);
    float pVis = mix(0.28, 0.13, paper);
    vec3 pInk = mix(vec3(0.14, 0.11, 0.09), vec3(0.36, 0.30, 0.25), paper);
    col = mix(col, pInk, pLine * pVis);
  }

  if (secondOW > 0.0) {
    float nDist = natMargin / natFW;
    bool touchesSel = (bestOwn == uSelectedOwner || secondOwn == uSelectedOwner) && uSelectedOwner >= 0;
    bool touchesPly = (bestOwn == uPlayerOwner || secondOwn == uPlayerOwner) && uPlayerOwner >= 0;
    float bw = touchesSel ? 2.15 : (touchesPly ? 1.9 : mix(1.65, 1.38, paper));
    float nLine = 1.0 - smoothstep(bw * 0.55, bw * 1.15, nDist);
    vec3 bInk = mix(vec3(0.11, 0.08, 0.07), vec3(0.21, 0.17, 0.14), paper);
    if (touchesPly) bInk = vec3(0.95, 0.76, 0.28);
    if (touchesSel) bInk = vec3(1.0, 0.97, 0.86);
    float bAlpha = (touchesSel || touchesPly) ? 0.96 : mix(0.88, 0.84, paper);
    col = mix(col, bInk, nLine * bAlpha);
  }

  float coastPx = abs(landW - 0.5) / coastFW;
  float coastStroke = 1.0 - smoothstep(0.55, 1.45, coastPx);
  vec3 coastInk = mix(vec3(0.14, 0.12, 0.10), vec3(0.25, 0.23, 0.20), paper);
  col = mix(col, coastInk, coastStroke * mix(0.48, 0.76, paper));

  vec2 edge = min(uvNorm, 1.0 - uvNorm);
  float vig = smoothstep(0.0, 0.035, min(edge.x, edge.y));
  col *= mix(0.92, 1.0, vig);

  float camDist = length(cameraPosition - vWorldPos);
  float fogF = smoothstep(uFogRange.x, uFogRange.y, camDist) * mix(0.42, 0.14, paper);
  col = mix(col, uFogColor, clamp(fogF, 0.0, 0.50));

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
  bool inBounds = wp.x >= 0.0 && wp.x <= uWorldSize.x && wp.y >= 0.0 && wp.y <= uWorldSize.y;
  vec2 uvNorm = clamp(wp / uWorldSize, 0.0, 1.0);

  vec4 fields = texture(uTileFields, uvNorm);
  vec2 inEdge = min(uvNorm, 1.0 - uvNorm);
  float edgeFade = inBounds ? smoothstep(0.0, 0.035, min(inEdge.x, inEdge.y)) : 0.0;
  float seaDist = mix(36.0, fields.g * 36.0, edgeFade);
  float depth = mix(1.0, clamp(-(fields.r * 2.0 - 1.0), 0.0, 1.0), edgeFade);
  float ringFW = max(fwidth(seaDist * 0.85), 0.02);
  float gridStep = 18.0;
  vec2 gCoord = wp / gridStep;
  vec2 gFW = max(fwidth(gCoord), vec2(1e-4));
  float eqFW = max(fwidth(wp.y), 1e-4);
  vec2 boxD = max(vec2(0.0) - wp, wp - uWorldSize);
  float frameSigned = length(max(boxD, vec2(0.0))) + min(max(boxD.x, boxD.y), 0.0);
  float frameFW = max(fwidth(frameSigned), 1e-4);

  float landW = 0.0;
  if (inBounds && seaDist < 2.2) {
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

  // 2. Zoomed-out Victoria-inspired luminous antique parchment chart ocean.
  vec3 seaPaper = vec3(0.0);
  if (paper > 0.01) {
    float pGrain = nLo.b * 0.60 + nHi.b * 0.40;
    vec3 paperSeaBase = vec3(0.815, 0.858, 0.852) * (0.95 + 0.09 * pGrain);
    float coastHalo = exp(-seaDist * 0.25) * edgeFade;
    seaPaper = mix(paperSeaBase, vec3(0.675, 0.775, 0.810), coastHalo * 0.68);

    if (inBounds && seaDist < 4.5) {
      float ringWave = abs(fract(seaDist * 0.85) - 0.5);
      float ringLine = (1.0 - smoothstep(0.0, ringFW * 1.4, ringWave)) * smoothstep(3.8, 0.4, seaDist) * smoothstep(0.05, 0.35, seaDist) * edgeFade;
      seaPaper = mix(seaPaper, vec3(0.50, 0.61, 0.67), ringLine * 0.24);
    }

    if (inBounds) {
      vec2 gDist = abs(fract(gCoord - 0.5) - 0.5) / gFW;
      float gLine = 1.0 - min(smoothstep(0.4, 1.3, gDist.x), smoothstep(0.4, 1.3, gDist.y));
      seaPaper = mix(seaPaper, vec3(0.52, 0.58, 0.59), gLine * 0.20);

      float eqDist = abs(wp.y - uWorldSize.y * 0.5) / eqFW;
      float eqLine = 1.0 - smoothstep(0.4, 1.4, eqDist);
      seaPaper = mix(seaPaper, vec3(0.46, 0.51, 0.52), eqLine * 0.16);
    } else {
      float outDist = max(0.0, frameSigned);
      seaPaper = mix(vec3(0.75, 0.785, 0.775), vec3(0.60, 0.64, 0.64), smoothstep(0.0, 55.0, outDist)) * (0.95 + 0.09 * pGrain);
    }

    float innerRule = 1.0 - smoothstep(0.4, 1.4, abs(frameSigned) / frameFW);
    float outerRule = 1.0 - smoothstep(0.5, 1.6, abs(frameSigned - 1.5) / frameFW);
    seaPaper = mix(seaPaper, vec3(0.34, 0.37, 0.37), max(innerRule * 0.40, outerRule * 0.26));
  }
  float outDistP = max(0.0, frameSigned);
  seaPhys *= mix(0.58, 1.0, exp(-outDistP * 0.025));

  vec3 col = mix(seaPhys, seaPaper, paper);
  float alpha = mix(clamp(alphaPhys, 0.0, 0.96), 0.985, paper);
  float shoreFeather = 1.0 - smoothstep(0.485, 0.512, landW);
  alpha *= shoreFeather;

  float fogF = smoothstep(uFogRange.x, uFogRange.y, camDist) * mix(0.42, 0.16, paper);
  col = mix(col, uFogColor, clamp(fogF, 0.0, 0.60));

  fragColor = vec4(clamp(col, 0.0, 1.0), clamp(alpha, 0.0, 1.0));
}
`;

// ------------------------------------------------------------------ Crisp Vector River Ribbon Shaders
const MAP3D_RIVER_VERT = /* glsl */ `
uniform float uReliefScale;
in float aSide;
in float aFlow;
out float vSide;
out float vFlow;
out vec2 vWorldXZ;
out vec3 vWorldPos;

void main() {
  vSide = aSide;
  vFlow = aFlow;
  vec3 pos = vec3(position.x, max(0.02, position.y * uReliefScale) + 0.068, position.z);
  vWorldXZ = vec2(pos.x, pos.z);
  vec4 wp = modelMatrix * vec4(pos, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const MAP3D_RIVER_FRAG = /* glsl */ `
uniform float uPaperBlend;
uniform float uTime;
uniform vec3 uFogColor;
uniform vec2 uFogRange;

in float vSide;
in float vFlow;
in vec2 vWorldXZ;
in vec3 vWorldPos;

out vec4 fragColor;

void main() {
  float edge = abs(vSide);
  float fw = max(fwidth(edge), 0.05);
  float mask = 1.0 - smoothstep(0.75 - fw, 1.0, edge);
  if (mask <= 0.01) discard;

  // Center sheen & subtle downstream shimmer in 3D relief; engraved slate-blue ink in paper atlas.
  float center = 1.0 - edge * edge;
  float shimmer = 0.5 + 0.5 * sin(vFlow * 26.0 - uTime * 2.2);
  vec3 physCol = mix(vec3(0.11, 0.34, 0.46), vec3(0.24, 0.56, 0.68), center * 0.72 + shimmer * 0.16);
  vec3 paperCol = mix(vec3(0.44, 0.59, 0.66), vec3(0.54, 0.68, 0.74), center * 0.5);
  vec3 col = mix(physCol, paperCol, uPaperBlend);
  float alpha = mask * mix(0.90, 0.66, uPaperBlend);

  float camDist = length(cameraPosition - vWorldPos);
  float fogF = smoothstep(uFogRange.x, uFogRange.y, camDist) * mix(0.40, 0.14, uPaperBlend);
  col = mix(col, uFogColor, clamp(fogF, 0.0, 0.55));
  fragColor = vec4(col, alpha);
}
`;

// ------------------------------------------------------------------ Zoom-Revealed Road & Railway Shaders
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
  vec3 pos = vec3(position.x, max(0.02, position.y * uReliefScale) + 0.052, position.z);
  vec4 wp = modelMatrix * vec4(pos, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const MAP3D_ROAD_FRAG = /* glsl */ `
uniform float uPaperBlend;
uniform vec3 uFogColor;
uniform vec2 uFogRange;

in float vSide;
in float vDist;
in float vRail;
in vec3 vWorldPos;

out vec4 fragColor;

void main() {
  // Smoothly fade in as you zoom down into the 3D physical landscape.
  float vis = smoothstep(0.56, 0.12, uPaperBlend);
  if (vis <= 0.01) discard;
  float edge = abs(vSide);
  float fw = max(fwidth(edge), 0.08);
  float mask = 1.0 - smoothstep(0.72 - fw, 1.0, edge);
  if (mask <= 0.01) discard;

  // Rural road: warm stone/ochre ribbon with dark verge; Railway: dark iron ties & twin rails.
  vec3 roadCol = mix(vec3(0.40, 0.34, 0.25), vec3(0.76, 0.68, 0.54), 1.0 - smoothstep(0.2, 0.85, edge));
  float tie = step(0.45, fract(vDist * 4.5));
  float track = smoothstep(0.35, 0.55, edge) * (1.0 - smoothstep(0.65, 0.82, edge));
  vec3 railCol = mix(vec3(0.22, 0.20, 0.19), vec3(0.58, 0.54, 0.48), max(tie * 0.48, track * 0.88));
  vec3 col = mix(roadCol, railCol, vRail);

  float camDist = length(cameraPosition - vWorldPos);
  float fogF = smoothstep(uFogRange.x, uFogRange.y, camDist) * 0.40;
  col = mix(col, uFogColor, clamp(fogF, 0.0, 0.50));
  fragColor = vec4(col, mask * vis * mix(0.74, 0.90, vRail));
}
`;

// ------------------------------------------------------------------ Instanced 3D Forests & Cities Shaders
const MAP3D_PROP_VERT = /* glsl */ `
uniform float uReliefScale;
uniform float uPaperBlend;
in vec3 aOffset;   // x, rawY, z
in vec3 aScaleRot; // sx, sy, rotY
in vec3 aColor;
out vec3 vNormalW;
out vec3 vColor;
out float vHeightF;
out float vVis;
out vec3 vWorldPos;

void main() {
  // Rise smoothly out of the map as paper atlas transitions into 3D physical relief.
  float vis = smoothstep(0.62, 0.12, uPaperBlend);
  vVis = vis;
  float c = cos(aScaleRot.z), s = sin(aScaleRot.z);
  vec3 lp = vec3(position.x * aScaleRot.x, position.y * aScaleRot.y * vis, position.z * aScaleRot.x);
  vec3 rp = vec3(lp.x * c - lp.z * s, lp.y, lp.x * s + lp.z * c);
  vec3 worldBase = vec3(aOffset.x, max(0.03, aOffset.y * uReliefScale), aOffset.z);
  vec3 wp = worldBase + rp;
  vWorldPos = wp;
  vec3 rn = vec3(normal.x * c - normal.z * s, normal.y, normal.x * s + normal.z * c);
  vNormalW = normalize(rn);
  vColor = aColor;
  vHeightF = clamp(position.y, 0.0, 1.0);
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
in float vHeightF;
in float vVis;
in vec3 vWorldPos;

out vec4 fragColor;

void main() {
  if (vVis <= 0.02) discard;
  vec3 N = normalize(vNormalW);
  float ndl = max(0.0, dot(N, normalize(uSunDir)));
  float lit = ndl * 0.72 + 0.28;
  // Hemispheric seasonal tinting for 3D forests (autumn amber, winter frost) & winter eaves on roofs.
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
    float frost = winterW * smoothstep(0.42, 0.80, lat) * smoothstep(0.35, 0.90, vHeightF);
    baseCol = mix(baseCol, vec3(0.88, 0.92, 0.96), frost * 0.68);
  } else {
    float roofSnow = winterW * smoothstep(0.52, 0.86, lat) * smoothstep(0.62, 0.96, vHeightF);
    baseCol = mix(baseCol, vec3(0.92, 0.94, 0.97), roofSnow * 0.62);
  }
  // Subtle ambient occlusion at tree/building base, warmer sunlit tips/roofs.
  float ao = 0.72 + 0.34 * vHeightF;
  vec3 sunCol = vec3(1.12, 1.04, 0.92) + vec3(0.07, 0.02, -0.05) * autumnW + vec3(-0.08, -0.02, 0.10) * winterW;
  vec3 col = baseCol * (sunCol * lit * 0.82 + vec3(0.40, 0.48, 0.58) * 0.42) * ao;
  float camDist = length(cameraPosition - vWorldPos);
  float fogF = smoothstep(uFogRange.x, uFogRange.y, camDist) * 0.42;
  col = mix(col, uFogColor, clamp(fogF, 0.0, 0.52));
  fragColor = vec4(clamp(col, 0.0, 1.0), vVis);
}
`;
