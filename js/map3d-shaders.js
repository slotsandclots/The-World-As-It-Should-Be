'use strict';
// WebGL 2 GLSL3 shaders and deterministic visual terrain helpers for the 3D/atlas map.
// Interface only: reads world geometry and game colors without touching simulation state.

// ------------------------------------------------------------------ shared domain warp (JS + GLSL3)
// Two-octave organic domain warp so coastlines and borders keep natural bays, headlands
// and meandering frontiers even at close zoom. Uses the exact same 32-bit hash as GLSL3.
function warpCoords(nx, ny, seed) {
  const w1x = (vnoise(nx * 1.3, ny * 1.3, seed) - 0.5) * 0.52;
  const w1y = (vnoise(nx * 1.3 + 31.7, ny * 1.3 + 17.3, seed) - 0.5) * 0.52;
  const w2x = (vnoise(nx * 4.2 + 7.1, ny * 4.2 + 13.9, seed + 3) - 0.5) * 0.14;
  const w2y = (vnoise(nx * 4.2 + 43.3, ny * 4.2 + 29.1, seed + 5) - 0.5) * 0.14;
  return [nx - 0.5 + w1x + w2x, ny - 0.5 + w1y + w2y];
}

// Exact 4-tile weighted vote matching the GLSL3 fragment shader (for pixel-exact picking).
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

// ------------------------------------------------------------------ procedural visual fields (once per world)
// Distance to nearest land (on sea) and nearest sea (on land), in tiles.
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

// Deterministic downhill river network derived purely from world.height (visual only).
function buildRiverField(world, landD, seed) {
  const { W, H, height, provOf } = world, N = W * H;
  // Slightly bias elevation by coastal distance so flat inland basins drain cleanly toward coasts.
  const eff = new Float32Array(N);
  const order = [];
  for (let i = 0; i < N; i++) {
    if (provOf[i] < 0) { eff[i] = -1; continue; }
    const x = i % W, y = (i / W) | 0;
    eff[i] = Math.max(0, height[i]) + landD[i] * 0.012 + (hash2(x, y, seed + 41) - 0.5) * 0.004;
    order.push(i);
  }
  order.sort((a, b) => eff[b] - eff[a]);
  const flow = new Float32Array(N);
  for (let k = 0; k < order.length; k++) {
    const i = order[k], x = i % W, y = (i / W) | 0;
    // Highland rainfall feeds springs more than flat dry plains.
    flow[i] += 0.65 + Math.max(0, height[i]) * 1.4;
    let best = -1, bestH = eff[i];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const ni = ny * W + nx;
      if (eff[ni] < bestH) { bestH = eff[ni]; best = ni; }
    }
    if (best >= 0 && provOf[best] >= 0) flow[best] += flow[i];
  }
  const thresh = Math.max(22, Math.sqrt(N) * 0.19);
  const raw = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    if (provOf[i] < 0 || flow[i] < thresh) continue;
    raw[i] = clamp(Math.log(flow[i] / thresh) / 2.6 + 0.25, 0, 1);
  }
  // Gentle 3x3 smoothing so rivers render as continuous channels on the GPU.
  const out = new Uint8Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (provOf[i] < 0) continue;
    let v = raw[i] * 0.68, w = 0.68;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const k = (dx && dy) ? 0.03 : 0.05;
      v += raw[ny * W + nx] * k; w += k;
    }
    out[i] = Math.round(clamp(v / w * 1.25, 0, 1) * 255);
  }
  return out;
}

// Smoothed moisture / vegetation richness field for natural biome transitions across provinces.
function buildBiomeField(world, landD, seed) {
  const { W, H, height, provOf, provinces } = world, N = W * H;
  const a = new Float32Array(N), b = new Float32Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, p = provOf[i];
    if (p < 0) { a[i] = 0.5; continue; }
    const pr = provinces[p], res = pr && pr.res;
    const lat = Math.abs(y / H - 0.5) * 2; // 0 = equator, 1 = poles
    // Subtle subtropical dry belt around mid-low latitudes, tempered by coast & noise.
    const subtropDry = Math.exp(-(((lat - 0.34) / 0.19) ** 2)) * 0.34;
    const coastMoist = Math.exp(-landD[i] / 9.5) * 0.35;
    const n1 = vnoise(x * 0.055, y * 0.055, seed + 19) * 0.45 + vnoise(x * 0.14, y * 0.14, seed + 23) * 0.2;
    const forestBoost = res ? clamp((res.forest || 0) / 18, 0, 1) * 0.34 : 0;
    const arableBoost = res ? clamp((res.arable || 0) / 28, 0, 1) * 0.14 : 0;
    a[i] = clamp(0.32 + coastMoist + n1 + forestBoost + arableBoost - subtropDry - Math.max(0, height[i]) * 0.18, 0, 1);
  }
  // Two smoothing passes so biome colors never snap along province seams.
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

// Fast tile-resolution chamfer distance to national borders and coastlines (<0.5 ms).
// Drives the Victoria-style wide watercolor inner border wash.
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

// Real oceans/seas for Earth models, or deterministic open-water basins for generated worlds.
const EARTH_SEAS = [
  { name: 'NORTH ATLANTIC OCEAN', lon: -36, lat: 37, major: true },
  { name: 'SOUTH ATLANTIC OCEAN', lon: -16, lat: -22, major: true },
  { name: 'NORTH PACIFIC OCEAN', lon: -145, lat: 30, major: true },
  { name: 'SOUTH PACIFIC OCEAN', lon: -130, lat: -24, major: true },
  { name: 'INDIAN OCEAN', lon: 78, lat: -16, major: true },
  { name: 'ARCTIC OCEAN', lon: 15, lat: 75, major: false },
  { name: 'Mediterranean Sea', lon: 18, lat: 35, major: false },
  { name: 'North Sea', lon: 3, lat: 56, major: false },
  { name: 'Baltic Sea', lon: 19, lat: 57, major: false },
  { name: 'Black Sea', lon: 34, lat: 43, major: false },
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

  if (isEarth && typeof EARTH_VIEW !== 'undefined') {
    const V = EARTH_VIEW;
    for (const s of EARTH_SEAS) {
      const x = ((s.lon - V.lon0 + 720) % 360) / 360 * W;
      const y = (V.latTop - s.lat) / V.latSpan * H;
      const ix = clamp(Math.floor(x), 0, W - 1), iy = clamp(Math.floor(y), 0, H - 1);
      if (provOf[iy * W + ix] >= 0) continue;
      labels.push({ name: s.name, x, y, major: s.major, depth: seaD[iy * W + ix] });
    }
    // Compass rose in open South/Mid Atlantic if clear, else widest sea tile.
    const cx = ((-28 - V.lon0 + 720) % 360) / 360 * W, cy = (V.latTop - 10) / V.latSpan * H;
    const ix = clamp(Math.floor(cx), 0, W - 1), iy = clamp(Math.floor(cy), 0, H - 1);
    if (provOf[iy * W + ix] < 0 && seaD[iy * W + ix] >= 5) compass = { x: cx, y: cy, r: Math.min(10, seaD[iy * W + ix] * 0.7) };
  } else {
    // Sample candidate deep-water peaks well away from world borders so names never clip.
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
        compass = { x: p.x, y: p.y, r: clamp(p.d * 0.55, 5, 11) };
        continue;
      }
      const name = PROC_SEA_NAMES[(seed + i * 5) % PROC_SEA_NAMES.length];
      labels.push({ name, x: p.x, y: p.y, major: i < 2 && p.d >= 11, depth: p.d });
    }
  }
  if (!compass && labels.length) {
    // Fallback compass offset slightly below the largest ocean label.
    const top = labels[0];
    const cy = clamp(top.y + 12, 8, H - 8);
    if (provOf[Math.floor(cy) * W + Math.floor(top.x)] < 0) compass = { x: top.x, y: cy, r: 7.5 };
  }
  return { labels, compass };
}

// Seamless tileable 256x256 procedural RGBA noise texture (computed once in ~3 ms):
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

// Fast seamless procedural noise lookups (R=fbm, G=ridged, B=paper+linen, A=fine grain).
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

vec3 biomeColor(float h, float slope, float moisture, float forest, float arable, float lat, vec4 nLo, vec4 nHi) {
  float micro = nLo.r;
  float canopy = nHi.a;
  // Warm Mediterranean / temperate lowlands
  vec3 meadow = mix(vec3(0.42, 0.55, 0.31), vec3(0.55, 0.63, 0.38), smoothstep(0.03, 0.24, h));
  // Subtle sunlit patchwork farmland where arable is rich
  float farmPat = smoothstep(0.35, 0.72, nHi.r);
  vec3 farmland = mix(vec3(0.62, 0.64, 0.38), vec3(0.71, 0.65, 0.41), farmPat);
  vec3 lowland = mix(meadow, farmland, arable * smoothstep(0.38, 0.06, h) * 0.45);
  // Warm arid / sandstone drylands (Imperator Mediterranean / North Africa feel)
  vec3 arid = mix(vec3(0.74, 0.64, 0.47), vec3(0.65, 0.54, 0.39), micro);
  float aridMix = smoothstep(0.42, 0.16, moisture) * smoothstep(0.78, 0.32, lat);
  vec3 ground = mix(lowland, arid, aridMix * 0.85);
  // Deep dappled woodland canopy where forest & moisture are strong
  vec3 woods = mix(vec3(0.21, 0.35, 0.21), vec3(0.31, 0.45, 0.27), canopy);
  float woodMask = smoothstep(0.22, 0.65, forest * 0.7 + moisture * 0.4) * smoothstep(0.62, 0.25, h) * (1.0 - aridMix * 0.75);
  ground = mix(ground, woods, woodMask * (0.45 + 0.38 * canopy));
  // Sandy coastal rim on gentle low shores
  float beach = smoothstep(0.07, 0.01, h) * smoothstep(0.35, 0.1, slope);
  ground = mix(ground, vec3(0.76, 0.70, 0.55), beach * 0.42);
  // Uplands & rugged limestone/granite rock on steep slopes and highlands
  vec3 highland = mix(vec3(0.54, 0.48, 0.37), vec3(0.45, 0.41, 0.36), micro);
  ground = mix(ground, highland, smoothstep(0.34, 0.64, h));
  vec3 rock = mix(vec3(0.43, 0.40, 0.37), vec3(0.57, 0.53, 0.48), nHi.g);
  ground = mix(ground, rock, smoothstep(0.24, 0.56, slope + max(0.0, h - 0.52) * 0.55));
  // Latitude-aware alpine snow line (crisp sunlit caps on high ranges)
  float snowLine = mix(0.66, 0.40, smoothstep(0.50, 0.92, lat)) - (micro - 0.5) * 0.07;
  float snow = smoothstep(snowLine, snowLine + 0.14, h) * smoothstep(0.84, 0.22, slope * 0.65);
  return mix(ground, vec3(0.93, 0.95, 0.97), snow * 0.90);
}

void main() {
  vec2 wp = vWorldXZ;
  vec2 uvNorm = clamp(wp / uWorldSize, 0.0, 1.0);

  // Smooth static fields (height, coastal distance, river, moisture) + fast hardware noise.
  vec4 fields = texture(uTileFields, uvNorm);
  vec4 nLo = sampleNoise(wp, 0.032);
  float hRaw = fields.r * 2.0 - 1.0;
  float seaDepth = clamp(-hRaw, 0.0, 1.0);
  float shelf = smoothstep(0.0, 0.35, seaDepth);
  vec3 bed = mix(vec3(0.48, 0.56, 0.50), vec3(0.05, 0.14, 0.24), pow(shelf, 0.65)) * (0.88 + 0.22 * nLo.r);

  // Open ocean far from any coastline (>2.9 tiles): skip domain-warp & province table fetches.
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
  float hLand = max(0.0, hRaw);
  float riverVal = fields.b;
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
  // Unconditional derivatives for clean 2x2 pixel quads along coastlines & borders.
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

  // Lookup per-province dynamic table (32 KB DataTexture).
  vec4 row0 = texelFetch(uProvTable, ivec2(max(bestProv, 0), 0), 0);
  vec4 row1 = texelFetch(uProvTable, ivec2(max(bestProv, 0), 1), 0);
  vec4 row2 = texelFetch(uProvTable, ivec2(max(bestProv, 0), 2), 0);
  vec4 row3 = texelFetch(uProvTable, ivec2(max(bestProv, 0), 3), 0);
  vec3 fillCol = row0.rgb;
  vec3 borderBandCol = row1.rgb;
  vec3 occCol = row2.rgb;
  int flags = int(row0.a * 255.0 + 0.5);
  bool isSelected = (flags & 1) != 0;
  bool isPlayer = (flags & 2) != 0;
  bool isEnemy = (flags & 4) != 0;
  bool isOccupied = (flags & 8) != 0;
  float urban = row1.a;
  float forest = row3.g;
  float arable = row3.b;

  vec2 bdist = texture(uBorderDist, uvNorm).rg;
  float natDistTiles = bdist.r * 10.0;
  float coastDistTiles = bdist.g * 10.0;
  float paper = (uMapModeType == 2) ? uPaperBlend * 0.20 : uPaperBlend;

  // 4. Sculpted physical terrain (Imperator: Rome style): smooth lowlands, crisp ridged highlands.
  vec3 sunDir = normalize(uSunDir);
  float mountainMask = smoothstep(0.18, 0.58, hLand);
  vec3 N = vNormalW;
  if (paper < 0.985) {
    float eps = 0.014;
    vec4 nX = texture(uNoiseTex, wp * 0.055 + vec2(eps, 0.0));
    vec4 nZ = texture(uNoiseTex, wp * 0.055 + vec2(0.0, eps));
    vec4 nC = texture(uNoiseTex, wp * 0.055);
    float dC = nC.r * 0.14 + nC.g * mountainMask * 0.95;
    float dX = nX.r * 0.14 + nX.g * mountainMask * 0.95;
    float dZ = nZ.r * 0.14 + nZ.g * mountainMask * 0.95;
    float bumpAmp = mix(3.6, 0.9, paper) * (0.28 + 0.72 * mountainMask);
    vec3 dN = normalize(vec3((dC - dX) * bumpAmp, 1.0, (dC - dZ) * bumpAmp));
    N = normalize(vec3(vNormalW.x + dN.x * 0.52, max(0.36, vNormalW.y), vNormalW.z + dN.z * 0.52));
  }
  float slope = 1.0 - clamp(N.y, 0.0, 1.0);
  float ndl = max(0.0, dot(N, sunDir));
  float riverMask = smoothstep(0.24, 0.66, riverVal) * smoothstep(0.51, 0.56, landW);

  vec3 physFinal = vec3(0.0);
  if (paper < 0.99) {
    vec3 physBiome = biomeColor(hLand, slope, moisture, forest, arable, lat, nLo, nHi);
    float bankLush = smoothstep(0.08, 0.42, riverVal) * (1.0 - riverMask);
    physBiome = mix(physBiome, vec3(0.38, 0.54, 0.30), bankLush * 0.34);
    vec3 riverPhys = vec3(0.16, 0.45, 0.58) + vec3(0.20, 0.24, 0.22) * pow(max(0.0, dot(N, normalize(sunDir + vec3(0.0, 0.7, 0.3)))), 6.0);
    physBiome = mix(physBiome, riverPhys, riverMask * 0.82);
    if (urban > 0.15) {
      float uPat = smoothstep(0.45, 0.8, nHi.a);
      physBiome = mix(physBiome, vec3(0.70, 0.63, 0.52), urban * uPat * 0.22);
    }
    // Luminous warm Mediterranean sun + cool azure shadow fill so leeward slopes keep rich detail.
    float halfLit = ndl * 0.72 + 0.28;
    float valleyAO = clamp(0.86 + hLand * 0.22 - slope * 0.12, 0.72, 1.08);
    vec3 litTerrain = physBiome * (vec3(1.14, 1.05, 0.91) * halfLit * 0.80 + vec3(0.40, 0.48, 0.58) * (0.48 + 0.52 * N.y) * 0.46) * valleyAO;
    physFinal = litTerrain;
    if (uMapModeType == 0) {
      float glaze = mix(0.32, 0.48, smoothstep(0.75, 0.0, hLand));
      float edgeRibbon = smoothstep(0.65, 0.0, natMargin) * (secondOW > 0.0 ? 1.0 : 0.0);
      float innerWashPhys = pow(1.0 - clamp(min(natDistTiles, coastDistTiles * 1.35) / 2.2, 0.0, 1.0), 1.8);
      vec3 glazeCol = mix(fillCol, borderBandCol, clamp(innerWashPhys * 0.65 + edgeRibbon * 0.5, 0.0, 1.0));
      vec3 tinted = mix(litTerrain, litTerrain * (0.46 + 0.88 * glazeCol), glaze);
      physFinal = mix(tinted, glazeCol * (0.72 + 0.38 * halfLit), innerWashPhys * 0.34 + edgeRibbon * 0.36);
    } else if (uMapModeType == 1) {
      physFinal = mix(litTerrain, fillCol * (0.62 + 0.46 * halfLit * valleyAO), 0.76);
    }
  }

  // 5. Victoria-inspired Parchment Paper Atlas surface (zoomed out).
  float effBorderDist = min(natDistTiles, coastDistTiles * 1.18);
  float wideWash = pow(1.0 - clamp(effBorderDist / 3.8, 0.0, 1.0), 1.55);
  float tightRim = (secondOW > 0.0 ? smoothstep(0.45, 0.0, natMargin) : 0.0) * 0.55;
  float coastRim = smoothstep(0.62, 0.50, landW) * 0.45;
  float washAmt = clamp(wideWash * 0.85 + max(tightRim, coastRim) * 0.55, 0.0, 1.0);

  vec3 paperCol = vec3(0.0);
  if (paper > 0.01) {
    float pGrain = nLo.b * 0.62 + nHi.b * 0.38;
    vec3 vellum = vec3(0.935, 0.905, 0.835) * (0.93 + 0.12 * pGrain);
    vec3 paperInterior = mix(vellum, fillCol * (0.96 + 0.08 * pGrain), uMapModeType == 1 ? 0.68 : 0.46);
    vec3 paperEdge = mix(borderBandCol, borderBandCol * 0.82, 0.25) * (0.94 + 0.10 * pGrain);
    paperCol = mix(paperInterior, paperEdge, washAmt * (uMapModeType == 1 ? 0.52 : 0.82));
    // Subtle engraved relief shading on mountain ranges in paper atlas mode.
    paperCol *= (1.0 + (ndl - 0.55) * smoothstep(0.22, 0.72, hLand) * 0.18);
    // Delicate slate-blue ink rivers on paper atlas.
    paperCol = mix(paperCol, vec3(0.46, 0.60, 0.67), riverMask * 0.46);
  }

  vec3 col = mix(physFinal, paperCol, paper);

  // 6. Selected nation subtle glow & occupation / war-enemy diagonal hatching.
  if (isSelected) {
    float selPulse = 0.09 + 0.03 * sin(uTime * 2.4);
    col = mix(col, vec3(1.0, 0.98, 0.90), selPulse + 0.08 * washAmt);
  }
  if (isOccupied) {
    float stripe = smoothstep(0.38 - diagFW, 0.38 + diagFW, fract(diag)) * (1.0 - smoothstep(0.76 - diagFW, 0.76 + diagFW, fract(diag)));
    col = mix(col, mix(occCol, occCol * 0.85, paper * 0.3), stripe * 0.72);
  } else if (isEnemy) {
    float estripe = smoothstep(0.72 - eFW, 0.72 + eFW, fract(ed)) * (1.0 - smoothstep(0.92 - eFW, 0.92 + eFW, fract(ed)));
    col = mix(col, vec3(0.78, 0.16, 0.16), estripe * 0.42);
  }

  // 7. Crisp anti-aliased province borders, national frontiers, and coastlines.
  if (secondPW > 0.0 && secondOW == 0.0) {
    float pDist = provMargin / provFW;
    float pLine = 1.0 - smoothstep(0.35, 1.15, pDist);
    float pVis = mix(0.28, 0.14, paper);
    vec3 pInk = mix(vec3(0.14, 0.11, 0.09), vec3(0.34, 0.28, 0.24), paper);
    col = mix(col, pInk, pLine * pVis);
  }

  if (secondOW > 0.0) {
    float nDist = natMargin / natFW;
    bool touchesSel = (bestOwn == uSelectedOwner || secondOwn == uSelectedOwner) && uSelectedOwner >= 0;
    bool touchesPly = (bestOwn == uPlayerOwner || secondOwn == uPlayerOwner) && uPlayerOwner >= 0;
    float bw = touchesSel ? 2.1 : (touchesPly ? 1.85 : mix(1.65, 1.35, paper));
    float nLine = 1.0 - smoothstep(bw * 0.55, bw * 1.15, nDist);
    vec3 bInk = mix(vec3(0.11, 0.08, 0.07), vec3(0.20, 0.16, 0.13), paper);
    if (touchesPly) bInk = vec3(0.95, 0.76, 0.28);
    if (touchesSel) bInk = vec3(1.0, 0.97, 0.86);
    float bAlpha = (touchesSel || touchesPly) ? 0.96 : mix(0.86, 0.82, paper);
    col = mix(col, bInk, nLine * bAlpha);
  }

  float coastPx = abs(landW - 0.5) / coastFW;
  float coastStroke = 1.0 - smoothstep(0.55, 1.45, coastPx);
  vec3 coastInk = mix(vec3(0.13, 0.12, 0.10), vec3(0.24, 0.22, 0.20), paper);
  col = mix(col, coastInk, coastStroke * mix(0.52, 0.78, paper));

  vec2 edge = min(uvNorm, 1.0 - uvNorm);
  float vig = smoothstep(0.0, 0.04, min(edge.x, edge.y));
  col *= mix(0.90, 1.0, vig);

  float camDist = length(cameraPosition - vWorldPos);
  float fogF = smoothstep(uFogRange.x, uFogRange.y, camDist) * mix(0.45, 0.18, paper);
  col = mix(col, uFogColor, clamp(fogF, 0.0, 0.55));

  col = col / (1.0 + max(vec3(0.0), col - 0.88) * 0.45);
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
  // Smoothly blend coastal distance to deep water at the map edges so there is no harsh seam outside the frame.
  vec2 inEdge = min(uvNorm, 1.0 - uvNorm);
  float edgeFade = inBounds ? smoothstep(0.0, 0.035, min(inEdge.x, inEdge.y)) : 0.0;
  float seaDist = mix(36.0, fields.g * 36.0, edgeFade);
  float depth = mix(1.0, clamp(-(fields.r * 2.0 - 1.0), 0.0, 1.0), edgeFade);
  float ringFW = max(fwidth(seaDist * 0.85), 0.02);
  float gridStep = 18.0;
  vec2 gCoord = wp / gridStep;
  vec2 gFW = max(fwidth(gCoord), vec2(1e-4));
  float eqFW = max(fwidth(wp.y), 1e-4);
  // Neatline frame distance (rectangle around world bounds).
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

  float paper = uPaperBlend;
  vec4 nLo = sampleNoise(wp, 0.032);
  vec4 nHi = sampleNoise(wp, 0.115);
  float camDist = length(cameraPosition - vWorldPos);

  // 1. Zoomed-in Imperator-inspired living sunlit Mediterranean sea (silky waves, turquoise shallows).
  vec3 seaPhys = vec3(0.0);
  float alphaPhys = 0.85;
  if (paper < 0.99) {
    float shallowK = exp(-seaDist * 0.34);
    vec3 seaBase = mix(vec3(0.055, 0.175, 0.295), vec3(0.100, 0.305, 0.425), smoothstep(0.85, 0.15, depth));
    seaPhys = mix(seaBase, vec3(0.22, 0.55, 0.59), shallowK * 0.78);

    float t = uTime * 0.024;
    vec2 wuv1 = wp * 0.048 + vec2(t * 0.65, t * 0.38);
    vec2 wuv2 = wp * 0.110 + vec2(-t * 0.48, t * 0.72);
    float w1 = texture(uNoiseTex, wuv1).r;
    float w2 = texture(uNoiseTex, wuv2).a;
    float w1x = texture(uNoiseTex, wuv1 + vec2(0.018, 0.0)).r;
    float w1z = texture(uNoiseTex, wuv1 + vec2(0.0, 0.018)).r;
    // Distance-damped wave normals so distant sea has a calm noble sheen without noisy speckles.
    float waveAmp = mix(1.9, 0.45, smoothstep(25.0, 140.0, camDist));
    vec3 waveN = normalize(vec3((w1 - w1x) * waveAmp, 1.0, (w1 - w1z) * waveAmp));

    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);
    vec3 H = normalize(L + V);
    float fresnel = pow(1.0 - max(0.0, dot(waveN, V)), 3.2);
    float spec = pow(max(0.0, dot(waveN, H)), 42.0) * mix(0.40, 0.14, smoothstep(25.0, 130.0, camDist));
    seaPhys = mix(seaPhys, vec3(0.48, 0.68, 0.80), fresnel * 0.34);
    seaPhys += vec3(1.0, 0.92, 0.76) * spec;
    seaPhys *= 0.95 + 0.09 * (w1 * 0.6 + w2 * 0.4);

    float surfWave = 0.5 + 0.5 * sin(seaDist * 4.5 - uTime * 2.0 + w1 * 3.5);
    float surfBand = smoothstep(0.34, 0.50, landW) * (0.42 + 0.58 * surfWave);
    seaPhys = mix(seaPhys, vec3(0.84, 0.93, 0.95), surfBand * 0.48);
    alphaPhys = mix(0.88, 0.58, shallowK) + surfBand * 0.20;
  }

  // 2. Zoomed-out Victoria-inspired antique parchment chart ocean + subtle double-neatline frame.
  vec3 seaPaper = vec3(0.0);
  if (paper > 0.01) {
    float pGrain = nLo.b * 0.62 + nHi.b * 0.38;
    vec3 paperSeaBase = vec3(0.765, 0.822, 0.828) * (0.94 + 0.11 * pGrain);
    float coastHalo = exp(-seaDist * 0.26) * edgeFade;
    seaPaper = mix(paperSeaBase, vec3(0.625, 0.735, 0.780), coastHalo * 0.66);

    if (inBounds && seaDist < 4.5) {
      float ringWave = abs(fract(seaDist * 0.85) - 0.5);
      float ringLine = (1.0 - smoothstep(0.0, ringFW * 1.4, ringWave)) * smoothstep(3.8, 0.4, seaDist) * smoothstep(0.05, 0.35, seaDist) * edgeFade;
      seaPaper = mix(seaPaper, vec3(0.46, 0.57, 0.63), ringLine * 0.26);
    }

    // Subtle latitude/longitude graticule inside the atlas neatline.
    if (inBounds) {
      vec2 gDist = abs(fract(gCoord - 0.5) - 0.5) / gFW;
      float gLine = 1.0 - min(smoothstep(0.4, 1.3, gDist.x), smoothstep(0.4, 1.3, gDist.y));
      seaPaper = mix(seaPaper, vec3(0.48, 0.54, 0.56), gLine * 0.22);

      float eqDist = abs(wp.y - uWorldSize.y * 0.5) / eqFW;
      float eqLine = 1.0 - smoothstep(0.4, 1.4, eqDist);
      seaPaper = mix(seaPaper, vec3(0.42, 0.47, 0.49), eqLine * 0.18);
    } else {
      // Soft antique parchment folio border outside the map neatline.
      float outDist = max(0.0, frameSigned);
      seaPaper = mix(vec3(0.69, 0.735, 0.740), vec3(0.54, 0.59, 0.61), smoothstep(0.0, 65.0, outDist)) * (0.94 + 0.10 * pGrain);
    }

    // Tasteful antique double neatline frame around the world chart.
    float innerRule = 1.0 - smoothstep(0.4, 1.4, abs(frameSigned) / frameFW);
    float outerRule = 1.0 - smoothstep(0.5, 1.6, abs(frameSigned - 1.6) / frameFW);
    seaPaper = mix(seaPaper, vec3(0.32, 0.35, 0.36), max(innerRule * 0.42, outerRule * 0.28));
  }
  float outDistP = max(0.0, frameSigned);
  seaPhys *= mix(0.58, 1.0, exp(-outDistP * 0.025));

  vec3 col = mix(seaPhys, seaPaper, paper);
  float alpha = mix(clamp(alphaPhys, 0.0, 0.96), 0.985, paper);
  float shoreFeather = 1.0 - smoothstep(0.485, 0.512, landW);
  alpha *= shoreFeather;

  float fogF = smoothstep(uFogRange.x, uFogRange.y, camDist) * mix(0.45, 0.20, paper);
  col = mix(col, uFogColor, clamp(fogF, 0.0, 0.65));

  fragColor = vec4(clamp(col, 0.0, 1.0), clamp(alpha, 0.0, 1.0));
}
`;
