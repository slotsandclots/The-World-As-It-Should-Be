'use strict';
// Draws the world map onto a canvas. Each map tile is S×S pixels; borders are
// drawn per pixel so provinces get thin lines and nations get thick ones.

function hexToRgb(hex) {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function mixRgb(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

// Red → amber → green ramp for 0..100 (or Okabe-Ito vermilion → cream → cerulean when colorblind palette is active).
function rampRgb(v) {
  v = clamp(v, 0, 100) / 100;
  if (typeof Settings !== 'undefined' && Settings.isColorblind && Settings.isColorblind()) {
    return v < 0.5 ? mixRgb([213, 94, 0], [240, 224, 170], v * 2) : mixRgb([240, 224, 170], [0, 114, 178], (v - 0.5) * 2);
  }
  return v < 0.5 ? mixRgb([200, 55, 50], [225, 185, 60], v * 2) : mixRgb([225, 185, 60], [70, 170, 90], (v - 0.5) * 2);
}

// The Wars map mode (read-only): every war gets its own pair of colours, a world war first, then the
// wars with the most nations in them. A nation fighting several wars shows the first of them in that order.
const WAR_SIDE_COLORS = [
  [[205, 60, 50], [55, 105, 200]], [[225, 140, 35], [45, 160, 125]],
  [[165, 70, 170], [95, 175, 210]], [[190, 160, 40], [125, 95, 70]],
];
const WAR_NEUTRAL = [95, 98, 110];
function warMapSides(game) {
  const wars = (game.wars || []).slice().sort((x, y) => (y.world ? 1 : 0) - (x.world ? 1 : 0) || (y.a.length + y.b.length) - (x.a.length + x.b.length) || x.start - y.start);
  const side = new Map();
  wars.forEach((w, i) => {
    const pal = WAR_SIDE_COLORS[i % WAR_SIDE_COLORS.length];
    for (const id of w.a) if (!side.has(id)) side.set(id, { war: w, side: 'a', rgb: pal[0] });
    for (const id of w.b) if (!side.has(id)) side.set(id, { war: w, side: 'b', rgb: pal[1] });
  });
  return { wars, side };
}

// Land no nation holds yet (owner -1): one muted parchment-olive tone, the blank of an old atlas, shared by the
// flat map, the 3D map and the legend. Modes that show the land itself (terrain, resources, peoples, faiths) paint it
// as usual; every mode that measures a nation's condition paints it in this tone instead.
const UNCLAIMED_RGB = [204, 197, 163];
const UNCLAIMED_OWN_MODES = { terrain: 1, resources: 1, culture: 1, religion: 1 };
function unclaimedPaint(pr, mode) { return pr.owner < 0 && !UNCLAIMED_OWN_MODES[mode || 'political']; }

const MAP_MODES = {
  political: { name: 'Political', legend: 'Nations' },
  government: { name: 'Government', legend: 'Form of government' },
  stability: { name: 'Stability', legend: 'Red = collapsing, green = stable' },
  ideology: { name: 'Public Opinion', legend: 'Red = left, blue = right; darker = authoritarian' },
  terrain: { name: 'Terrain', legend: 'Lowlands green, highlands brown, peaks white', tile: true },
  resources: { name: 'Resources', legend: 'Each province\'s richest resource', province: p => resourceColor(p), key: true },
  unrest: { name: 'Unrest', legend: 'Unrest by province: green = calm, red = restless. Each nation\'s unrest, raised where its causes are (poverty, conquest, slums, minorities, separatists)', province: (p, game) => rampRgb(100 - provinceUnrest(game, p) * 1.4) },
  sol: { name: 'Living Standard', legend: 'Standard of living by province: red = destitute, green = prosperous', province: p => rampRgb((provinceSol(p) - 15) / 50 * 100) },
  blocs: { name: 'Blocs', legend: '', blocMode: true },
  admin: { name: 'Administration', legend: 'Gold = special economic zone · teal = autonomous · brown = colonial · orange = non-core · stripes of color = federal states', province: (p, game) => adminColor(p, game) },
  reach: { name: 'Control', legend: 'Control of the provinces: green = held firmly, red = slipping away. It comes from the distance to the capital (railways and ports shorten it), the administration spread over the land, whether the people belong (conquest, culture, faith, separatists), the local mood and the province\'s status. Below 80% the state collects less of the taxes owed (the people keep the rest), calls up fewer men, and what it does not hold is ungoverned: unrest and separatists grow there. Each province held below 80% carries a mark for what holds it back most (a road: distance · a pen: the administration · links: a conquest · figures: another culture or faith · a flag: separatists · a flame: the mood · a crown: autonomy · swords: occupied), ringed in red where control is slipping. Hover a province for why, click to open it', province: p => (p.owner >= 0 && typeof provControl === 'function' ? rampRgb((provControl(p) - 30) / 70 * 100) : [70, 70, 80]) },
  hunger: { name: 'Hunger', legend: 'How well the poor eat: green = fed, orange = going hungry, red = near famine, dark red = famine. Blue where refugees are more than 3% of the people', province: p => hungerColor(p) },
  ownership: { name: 'Ownership', legend: '', province: (p, game) => ownershipColor(p, game) },
  industry: { name: 'Industry', legend: 'Share of each province working in factories: grey = rural, orange = industrial', province: p => mixRgb([75, 78, 92], [240, 130, 40], clamp(provinceIndustry(p) / 0.4, 0, 1)) },
  elections: { name: 'Elections', legend: 'Which party carried each province at the last free election', province: (p, game) => electionColor(p, game) },
  culture: { name: 'Culture', legend: 'Each province\'s largest people; paler where it is mixed', province: (p, game) => peopleColor(p, game, 'cult') },
  religion: { name: 'Religion', legend: 'Each province\'s largest faith; paler where it is mixed', province: (p, game) => peopleColor(p, game, 'rel') },
  relations: { name: 'Relations', legend: 'Your relations: red = hostile, green = friendly' },
  trade: { name: 'Trade', legend: '' },
  wars: { name: 'Wars', legend: '' },
  capital: { name: 'Capital', legend: '' },
  spheres: { name: 'Spheres', legend: '' },
};

// Hunger map mode: famine dark red; else how near famine hunger has come, from the poor's food; blue where refugees shelter.
function hungerColor(p) {
  if (!p.pops) return [70, 72, 80];
  if (p.famine) return [120, 16, 20];
  const refs = p.refugees ? Object.values(p.refugees).reduce((s, r) => s + r[0], 0) : 0;
  if (refs > 0.03 * Math.max(1, p.pop)) return mixRgb([70, 120, 200], [40, 70, 170], clamp(refs / Math.max(1, p.pop) / 0.15, 0, 1));
  const h = clamp((p.hunger || 0) / (typeof FAMINE !== 'undefined' ? FAMINE.AT : 1), 0, 1);
  if (h > 0) return mixRgb([235, 160, 50], [205, 40, 30], h);
  const f = typeof poorFood === 'function' ? poorFood(p) : 1;
  return mixRgb([225, 200, 70], [70, 165, 85], clamp((f - 0.3) / 0.5, 0, 1));
}

// Smooth value noise in [0,1], used for paper texture and wobbly borders.
function hash2(x, y, s) {
  let h = (x * 374761393 + y * 668265263 + s * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s), c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// Chamfer distance (in pixels, capped) from every pixel to the nearest seed pixel.
function chamferDist(FW, FH, seed, cap, within) {
  const BIG = 65535, d = new Uint16Array(FW * FH);
  for (let i = 0; i < d.length; i++) d[i] = seed[i] ? 0 : BIG;
  const c = cap * 3;
  for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
    const i = y * FW + x;
    if (!d[i] || (within && !within[i])) continue;
    let m = d[i];
    if (x > 0 && d[i - 1] + 3 < m) m = d[i - 1] + 3;
    if (y > 0) {
      const j = i - FW;
      if (d[j] + 3 < m) m = d[j] + 3;
      if (x > 0 && d[j - 1] + 4 < m) m = d[j - 1] + 4;
      if (x < FW - 1 && d[j + 1] + 4 < m) m = d[j + 1] + 4;
    }
    d[i] = m > c ? BIG : m;
  }
  for (let y = FH - 1; y >= 0; y--) for (let x = FW - 1; x >= 0; x--) {
    const i = y * FW + x;
    if (!d[i] || (within && !within[i])) continue;
    let m = d[i];
    if (x < FW - 1 && d[i + 1] + 3 < m) m = d[i + 1] + 3;
    if (y < FH - 1) {
      const j = i + FW;
      if (d[j] + 3 < m) m = d[j] + 3;
      if (x < FW - 1 && d[j + 1] + 4 < m) m = d[j + 1] + 4;
      if (x > 0 && d[j - 1] + 4 < m) m = d[j - 1] + 4;
    }
    d[i] = m > c ? BIG : m;
  }
  return d; // units of 1/3 px; BIG = beyond cap
}

// Museum-grade 19th-century chromolithograph cartographic pigments (Victoria 3 / Victorian atlas aesthetic).
// Purely visual presentation layer — never mutates simulation state or touches RNG.
const VICTORIA_PALETTE = [
  [184, 72, 74],   // British Imperial Crimson
  [78, 114, 168],  // French Royal Ultramarine
  [84, 108, 128],  // Prussian Slate-Blue
  [104, 146, 104], // Russian Imperial Forest
  [212, 184, 108], // Habsburg Cream-Gold
  [208, 152, 82],  // Spanish Ochre-Saffron
  [136, 158, 102], // Italian Tuscan Olive
  [114, 154, 134], // Ottoman Sage-Jade
  [162, 92, 112],  // Venetian Rose-Claret
  [196, 120, 74],  // Dutch Burnished Terracotta
  [132, 114, 158], // Byzantine Wisteria-Plum
  [184, 162, 126], // Antique Sand-Vellum
  [92, 142, 152],  // Baltic Teal-Slate
  [198, 136, 118], // Salmon-Rose Lithograph
  [148, 132, 86],  // Brass-Khaki Umber
  [112, 128, 168], // Nordic Cornflower
  [166, 110, 88],  // Anatolian Sienna
  [124, 158, 118], // Emerald Meadow Wash
  [182, 124, 142], // Antique Mauve-Rose
  [142, 148, 132], // Alpine Lichen Grey-Green
];

// Iconic historical Victoria 3 cartographic pigments for real-world Earth nations (keyed by ISO alpha-2).
const EARTH_ISO_COLORS = {
  GB: [188, 74, 78],   // British Crimson
  FR: [76, 112, 172],  // French Royal Blue
  DE: [92, 104, 116],  // Prussian Iron-Slate
  RU: [96, 142, 98],   // Russian Imperial Green
  AT: [216, 198, 138], // Austrian Habsburg Cream-Gold
  ES: [212, 162, 78],  // Spanish Ochre
  IT: [122, 156, 98],  // Italian Olive
  PT: [84, 136, 108],  // Portuguese Sea-Green
  NL: [204, 126, 66],  // Dutch Orange-Ochre
  BE: [198, 172, 98],  // Belgian Brass
  SE: [86, 126, 174],  // Swedish Azure
  NO: [164, 92, 104],  // Norwegian Claret
  DK: [176, 98, 92],   // Danish Brick-Rose
  FI: [172, 186, 198], // Finnish Frost-Blue
  PL: [196, 124, 134], // Polish Rose
  TR: [122, 158, 136], // Ottoman Jade-Sage
  GR: [112, 150, 184], // Greek Aegean Blue
  CH: [186, 86, 82],   // Swiss Vermilion
  UA: [196, 174, 96],  // Ukrainian Wheat-Gold
  RO: [186, 154, 92],  // Wallachian Amber
  HU: [168, 114, 92],  // Hungarian Paprika-Sienna
  CZ: [152, 116, 142], // Bohemian Plum
  IE: [96, 152, 104],  // Irish Emerald
  US: [96, 132, 178],  // American Federal Blue
  CA: [194, 108, 104], // Canadian Maple-Rose
  MX: [108, 152, 116], // Mexican Agave Green
  BR: [118, 162, 102], // Brazilian Imperial Green
  AR: [124, 162, 192], // Argentine Celeste
  CL: [174, 104, 94],  // Chilean Copper-Rose
  CO: [204, 174, 94],  // Gran Colombian Gold
  PE: [184, 118, 104], // Peruvian Terracotta
  VE: [166, 122, 146], // Venezuelan Orchid-Plum
  CN: [208, 168, 76],  // Qing Imperial Saffron
  JP: [194, 94, 96],   // Japanese Carmine
  IN: [198, 134, 88],  // Indian Marigold-Ochre
  KR: [118, 144, 174], // Joseon Slate-Blue
  VN: [168, 136, 94],  // Dai Nam Bronze
  TH: [148, 112, 152], // Siamese Royal Plum
  ID: [162, 118, 86],  // Archipelago Clove-Brown
  AU: [198, 154, 104], // Australian Ochre-Sand
  NZ: [108, 146, 148], // Tasman Teal
  EG: [204, 174, 112], // Egyptian Nile-Gold
  IR: [118, 152, 128], // Persian Turquoise-Sage
  SA: [162, 154, 108], // Arabian Desert-Olive
  ET: [142, 116, 156], // Ethiopian Highland Plum
  ZA: [186, 144, 96],  // Cape Amber-Ochre
  MA: [178, 96, 86],   // Moroccan Red-Clay
  DZ: [132, 158, 122], // Maghreb Olive
  NG: [104, 146, 114], // Niger Forest
  CD: [168, 142, 92],  // Congo Ochre
  PK: [102, 146, 116], // Indus Emerald
  AF: [158, 132, 102], // Afghan Sandstone
  IQ: [152, 136, 108], // Mesopotamian Clay
  SY: [168, 118, 108], // Levantine Rose
  SD: [188, 158, 114], // Nubian Sand
  KE: [164, 112, 92],  // Rift Sienna
  TZ: [116, 154, 138], // Tanganyika Jade
  AO: [162, 104, 112], // Benguela Rose
  MZ: [134, 152, 112], // Zambezi Olive
  MG: [178, 128, 106], // Madagascar Coral
  PH: [122, 148, 178], // Philippine Azure
  MY: [186, 146, 88],  // Malayan Gold
  MM: [176, 124, 98],  // Burmese Amber
};

function colorDistSq(a, b) {
  const dr = a[0] - b[0], dg = a[1] - b[1], db = a[2] - b[2];
  return dr * dr * 2.2 + dg * dg * 4.0 + db * db * 2.5;
}

// Each province's box on a raster of the flat map ([x0, y0, x1, y1) in pixels; x0 = -1 when it has no pixel).
function provinceBoxes(pix, FW, FH, n) {
  const bb = new Int32Array(n * 4);
  for (let p = 0; p < n; p++) { bb[p * 4] = -1; bb[p * 4 + 1] = FH; bb[p * 4 + 2] = -1; bb[p * 4 + 3] = -1; }
  for (let py = 0; py < FH; py++) {
    let i = py * FW;
    for (let px = 0; px < FW; px++, i++) {
      const p = pix[i];
      if (p < 0) continue;
      const b = p * 4;
      if (bb[b] < 0 || px < bb[b]) bb[b] = px;
      if (py < bb[b + 1]) bb[b + 1] = py;
      if (px + 1 > bb[b + 2]) bb[b + 2] = px + 1;
      bb[b + 3] = py + 1;
    }
  }
  return bb;
}

// Copy a painted raster to its canvas: only the boxes repainted, or all of it.
function putPainted(ctx, img, rects) {
  if (!rects) { ctx.putImageData(img, 0, 0); return; }
  for (const r of rects) ctx.putImageData(img, 0, 0, r[0], r[1], r[2], r[3]);
}

// Join boxes ([x0, y0, x1, y1)) that overlap or touch, so no pixel is repainted twice.
function mergeBoxes(list) {
  const out = list.map(r => r.slice());
  for (let again = true; again;) {
    again = false;
    for (let a = 0; a < out.length; a++) for (let b = out.length - 1; b > a; b--) {
      const A = out[a], B = out[b];
      if (A[0] <= B[2] && B[0] <= A[2] && A[1] <= B[3] && B[1] <= A[3]) {
        A[0] = Math.min(A[0], B[0]); A[1] = Math.min(A[1], B[1]); A[2] = Math.max(A[2], B[2]); A[3] = Math.max(A[3], B[3]);
        out.splice(b, 1); again = true;
      }
    }
  }
  return out;
}

// Draws the world as a painted map in 2D fallback mode, and supplies per-province
// visual tables and curved label geometry to the WebGL 2 Map3D shader engine.
class MapRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    // A lost and restored canvas is blank: the next paint must cover all of it, not only what changed.
    if (canvas.addEventListener) canvas.addEventListener('contextrestored', () => { if (this.base) this.base.pkey = null; });
    this.world = null;
    this._2dReady = false;
  }

  setWorld(world) {
    this.world = world;
    this._sig = null;
    this._spineSig = null;
    this._spines = null;
    this._palSig = null;
    this._palColors = null;
    this.oceanBasins = null;
    this._2dReady = false;
    if (this.view3d) this.view3d.setWorld(world);
    // Defer the expensive 2.5M-pixel CPU rasterization until 2D mode is actually shown.
    if (!(this.view3d && this.view3d.active)) this._ensure2D();
  }

  _ensure2D() {
    if (this._2dReady || !this.world) return;
    this._2dReady = true;
    const { W, H } = this.world;
    const S = this.S = clamp(Math.floor(Math.sqrt(2.6e6 / (W * H))), 4, 10);
    const FW = this.FW = W * S, FH = this.FH = H * S;
    this.canvas.width = FW;
    this.canvas.height = FH;
    this.img = this.ctx.createImageData(FW, FH);
    this.detail = null;
    // The whole map at S pixels per tile: shown at every zoom, and under the sharp detail layer while it catches up.
    const F = this.base = this._rasterFields(0, 0, S, FW, FH, 1);
    this.pix = F.pix;
    if (!this.oceanBasins && typeof findOceanBasins === 'function') {
      this.oceanBasins = findOceanBasins(this.world, this._tileFields().seaD);
    }
  }

  // Tile fields shared by every raster of the flat map: land height, its gradient, and distance from land at sea.
  _tileFields() {
    const world = this.world;
    if (this._tf && this._tf.world === world) return this._tf;
    const { W, H, height, provOf } = world;
    const N = W * H;
    const hl = new Float32Array(N), gx = new Float32Array(N), gy = new Float32Array(N);
    for (let i = 0; i < N; i++) hl[i] = Math.max(0, height[i]);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      gx[i] = (hl[y * W + Math.min(W - 1, x + 1)] - hl[y * W + Math.max(0, x - 1)]) / 2;
      gy[i] = (hl[Math.min(H - 1, y + 1) * W + x] - hl[Math.max(0, y - 1) * W + x]) / 2;
    }
    const seaD = new Float32Array(N).fill(99);
    const q = [];
    for (let i = 0; i < N; i++) if (provOf[i] >= 0) { seaD[i] = 0; q.push(i); }
    for (let k = 0; k < q.length; k++) {
      const t = q[k], x = t % W, y = (t / W) | 0;
      for (const n of [x > 0 ? t - 1 : -1, x < W - 1 ? t + 1 : -1, y > 0 ? t - W : -1, y < H - 1 ? t + W : -1]) {
        if (n >= 0 && seaD[n] > seaD[t] + 1) { seaD[n] = seaD[t] + 1; q.push(n); }
      }
    }
    this._tf = { world, hl, gx, gy, seaD };
    return this._tf;
  }

  // Rasterize the painted map's fields for a window of the world: output pixel (px, py) shows the
  // tile point (x0 + px / sc, y0 + py / sc). The whole-map image uses sc = S; the zoomed detail layer
  // uses the screen's own resolution, so coasts, borders and grain are drawn sharp instead of enlarged.
  // Noise, folds and graticules are anchored to the map (in whole-map pixels), so both rasters match.
  // `dpr` caps line widths at the detail layer's pixels per CSS pixel.
  _rasterFields(x0, y0, sc, FW, FH, dpr) {
    const F = this._rasterStart(x0, y0, sc, FW, FH, dpr);
    this._rasterRows(F, 0, FH);
    return this._rasterFinish(F);
  }

  _rasterStart(x0, y0, sc, FW, FH, dpr) {
    const N = FW * FH;
    return {
      x0, y0, sc, k: sc / this.S, dpr, FW, FH,
      pix: new Int32Array(N), shade: new Float32Array(N), hgt: new Float32Array(N),
      sea: new Uint8ClampedArray(N * 3), terr: new Uint8ClampedArray(N * 3), coast: null,
    };
  }

  // Rows [ya, yb) of the per-pixel pass: province under each pixel, relief shade, terrain tint and the parchment sea.
  _rasterRows(F, ya, yb) {
    const world = this.world;
    const { W, H, provOf } = world;
    const { x0, y0, sc, k, dpr, FW, pix, shade, hgt, sea, terr } = F;
    const S = this.S, BW = W * S, BH = H * S;
    const seed = hashString(String(world.seed)) & 0xffff;
    const { hl, gx, gy, seaD } = this._tileFields();
    const lab = [0, 0, 0, 0], wt = [0, 0, 0, 0];
    const L = [-0.62, -0.62, 0.48];
    const gs = S * 18;
    const kg = Math.max(1, k);
    // Graticule and equator ink: one pixel on the whole map, a fine hairline when zoomed.
    const gridHalf = k > 1 ? clamp(k * 0.35, 0.5, 0.75 * dpr) : 0.5;
    for (let py = ya; py < yb; py++) {
      const ny = y0 + py / sc, bpy = ny * S;
      for (let px = 0; px < FW; px++) {
        const i = py * FW + px;
        const nx = x0 + px / sc, bpx = nx * S;
        const u = nx - 0.5 + (vnoise(nx * 1.3, ny * 1.3, seed) - 0.5) * 0.55;
        const v = ny - 0.5 + (vnoise(nx * 1.3 + 31.7, ny * 1.3 + 17.3, seed) - 0.5) * 0.55;
        const xf = Math.floor(u), yf = Math.floor(v);
        const fu = u - xf, fv = v - yf;
        const xa = clamp(xf, 0, W - 1), xb = clamp(xf + 1, 0, W - 1), ya = clamp(yf, 0, H - 1), yb = clamp(yf + 1, 0, H - 1);
        const t00 = ya * W + xa, t10 = ya * W + xb, t01 = yb * W + xa, t11 = yb * W + xb;
        const w00 = (1 - fu) * (1 - fv), w10 = fu * (1 - fv), w01 = (1 - fu) * fv, w11 = fu * fv;
        let n = 0;
        const add = (l, w) => { for (let m = 0; m < n; m++) if (lab[m] === l) { wt[m] += w; return; } lab[n] = l; wt[n] = w; n++; };
        add(provOf[t00], w00); add(provOf[t10], w10); add(provOf[t01], w01); add(provOf[t11], w11);
        let best = 0;
        for (let m = 1; m < n; m++) if (wt[m] > wt[best]) best = m;
        const p = lab[best];
        pix[i] = p;
        const h = hl[t00] * w00 + hl[t10] * w10 + hl[t01] * w01 + hl[t11] * w11;
        // Paper grain: the fine tooth keeps its size on screen (enlarged noise shows as soft squares); the mottling stays on the map.
        const grain = vnoise(bpx * 0.35 * kg, bpy * 0.35 * kg, seed + 7) * 0.6 + vnoise(bpx * 0.08, bpy * 0.08, seed + 9) * 0.4;
        if (p >= 0) {
          const ggx = (gx[t00] * w00 + gx[t10] * w10 + gx[t01] * w01 + gx[t11] * w11) * 9;
          const ggy = (gy[t00] * w00 + gy[t10] * w10 + gy[t01] * w01 + gy[t11] * w11) * 9;
          const len = Math.sqrt(ggx * ggx + ggy * ggy + 1);
          const dot = (-ggx * L[0] - ggy * L[1] + L[2]) / len;
          let s = 0.72 + 0.30 * dot / L[2] + h * 0.06;
          if (h > 0.50) s += (vnoise(bpx * 0.5, bpy * 0.5, seed + 3) - 0.5) * (h - 0.50) * 0.65;
          shade[i] = s * (0.91 + grain * 0.10);
          hgt[i] = h;
          const tc = terrainRgb(h);
          terr[i * 3] = tc[0]; terr[i * 3 + 1] = tc[1]; terr[i * 3 + 2] = tc[2];
        } else {
          // Warm antique cotton-rag parchment sea (harmonized with the 3D paper atlas and walnut tabletop).
          const d = seaD[t00] * w00 + seaD[t10] * w10 + seaD[t01] * w01 + seaD[t11] * w11;
          const coastWash = Math.exp(-d * 0.28);
          let r = 225 + (182 - 225) * coastWash * 0.58;
          let g = 213 + (190 - 213) * coastWash * 0.58;
          let b = 188 + (179 - 188) * coastWash * 0.58;
          const paperTex = 0.93 + grain * 0.11;
          const ex = Math.min(bpx, BW - 1 - bpx) / BW, ey = Math.min(bpy, BH - 1 - bpy) / BH;
          const vig = clamp(0.89 + Math.min(ex, ey) * 2.2, 0.89, 1.0);
          // Warm upper-left study lamp falloff
          const ldx = (bpx / BW - 0.34), ldy = (bpy / BH - 0.26);
          const lamp = clamp(1.04 - (ldx * ldx + ldy * ldy) * 0.24, 0.88, 1.05);
          r *= paperTex * vig * lamp; g *= paperTex * vig * lamp; b *= paperTex * vig * lamp;
          // Warm sepia latitude/longitude graticules & Equator
          const mx = ((bpx % gs) + gs) % gs, my = ((bpy % gs) + gs) % gs;
          const gridD = Math.min(mx, gs - mx, my, gs - my) * k;
          if (gridD < gridHalf) { r = r * 0.82 + 115 * 0.18; g = g * 0.82 + 95 * 0.18; b = b * 0.82 + 72 * 0.18; }
          else if (Math.abs(bpy - (BH >> 1)) * k < gridHalf) { r = r * 0.78 + 98 * 0.22; g = g * 0.78 + 78 * 0.22; b = b * 0.78 + 56 * 0.22; }
          // Subtle 4x3 antique chart fold creases
          const ux = bpx / BW, uy = bpy / BH;
          const fxDist = Math.min(Math.abs(ux - 0.25), Math.abs(ux - 0.5), Math.abs(ux - 0.75));
          const fyDist = Math.min(Math.abs(uy - 0.3333), Math.abs(uy - 0.6667));
          // (the crease keeps about its whole-map width on screen when zoomed, instead of becoming a broad band)
          const kc = Math.min(k, 1.5) / k;
          if (fxDist < 0.005 * kc || fyDist < 0.007 * kc) { r *= 0.975; g *= 0.975; b *= 0.975; }
          sea[i * 3] = r; sea[i * 3 + 1] = g; sea[i * 3 + 2] = b;
        }
      }
    }
  }

  // Whole-raster passes once every row is in: engraved coast rings and the coastline ink.
  _rasterFinish(F) {
    const { k, dpr, FW, FH, pix, sea } = F;
    const S = this.S, N = FW * FH;
    // Engraved contour rings around the coasts (spacing and fade measured in whole-map pixels).
    const land = new Uint8Array(N), seaMask = new Uint8Array(N);
    for (let i = 0; i < N; i++) { land[i] = pix[i] >= 0 ? 1 : 0; seaMask[i] = 1 - land[i]; }
    const ringCap = Math.max(12, S * 3);
    const cd = chamferDist(FW, FH, land, Math.ceil(ringCap * k), seaMask);
    const sp = Math.max(2.5, S * 0.75);
    const ringHalf = 0.09 * sp * Math.min(k, 1.6);
    for (let i = 0; i < N; i++) {
      if (land[i] || cd[i] === 65535) continue;
      const d = cd[i] / 3 / k;
      if (d > S * 2.8 || d <= 1.5) continue;
      const ringOut = Math.abs((d / sp) % 1 - 0.5) * sp * k;
      const a = k > 1 ? clamp(ringHalf - ringOut + 0.5, 0, 1) : (ringOut < ringHalf ? 1 : 0);
      if (a <= 0) continue;
      const m = clamp(1 - d / (S * 2.8), 0, 1) * 0.28 * a;
      sea[i * 3] = sea[i * 3] * (1 - m) + 112 * m;
      sea[i * 3 + 1] = sea[i * 3 + 1] * (1 - m) + 96 * m;
      sea[i * 3 + 2] = sea[i * 3 + 2] * (1 - m) + 74 * m;
    }
    // Coastline ink, as coverage 0-255: one pixel on the whole map, a line about a screen pixel wide when zoomed.
    const coast = new Uint8Array(N);
    if (k > 1) {
      const coastW = clamp(k, 1, 1.4 * dpr);
      const ld = chamferDist(FW, FH, seaMask, Math.ceil(coastW) + 2, land);
      for (let i = 0; i < N; i++) {
        if (!land[i] || ld[i] === 65535) continue;
        coast[i] = Math.round(clamp(coastW - ld[i] / 3 + 1, 0, 1) * 255);
      }
    } else {
      for (let py = 0; py < FH; py++) for (let px = 0; px < FW; px++) {
        const i = py * FW + px;
        if (!land[i]) continue;
        if ((px > 0 && !land[i - 1]) || (px < FW - 1 && !land[i + 1]) || (py > 0 && !land[i - FW]) || (py < FH - 1 && !land[i + FW])) coast[i] = 255;
      }
    }
    F.coast = coast;
    return F;
  }

  // Deterministic neighbor-aware Victorian cartographic pigment table (pure presentation, zero RNG).
  harmonizedPoliticalColors(game) {
    const nC = game && game.countries ? game.countries.length : 0;
    const sig = `${this.world ? this.world.seed : ''}|${nC}`;
    if (this._palSig === sig && this._palColors) return this._palColors;
    this._palSig = sig;
    const out = new Array(nC);
    const seeds = (this.world && this.world.countrySeeds) || [];
    const provs = (this.world && this.world.provinces) || [];
    const adj = Array.from({ length: nC }, () => new Set());
    for (let i = 0; i < provs.length; i++) {
      const p = provs[i], o = p.owner;
      if (o < 0 || o >= nC) continue;
      for (let j = 0; j < p.neighbors.length; j++) {
        const q = provs[p.neighbors[j]];
        if (q && q.owner >= 0 && q.owner < nC && q.owner !== o) {
          adj[o].add(q.owner);
          adj[q.owner].add(o);
        }
      }
    }
    // 1. Assign curated iconic historical pigments on Earth maps first.
    for (let i = 0; i < nC; i++) {
      const iso = seeds[i] && seeds[i].iso;
      if (iso && EARTH_ISO_COLORS[iso]) out[i] = EARTH_ISO_COLORS[iso];
    }
    // 2. Greedily assign remaining countries (largest degree first) to maximize perceptual contrast vs neighbors.
    const order = [];
    for (let i = 0; i < nC; i++) if (!out[i]) order.push(i);
    order.sort((a, b) => adj[b].size - adj[a].size || a - b);
    const seedSalt = hashString(String((this.world && this.world.seed) || 'atlas')) & 0xffff;
    const usedCount = new Int32Array(VICTORIA_PALETTE.length);
    for (let k = 0; k < order.length; k++) {
      const i = order[k];
      const orig = (game.countries[i] && game.countries[i].rgb) || [140, 140, 140];
      const nbs = [];
      for (const nb of adj[i]) if (out[nb]) nbs.push(out[nb]);
      let bestIdx = 0, bestScore = -1e12;
      for (let pi = 0; pi < VICTORIA_PALETTE.length; pi++) {
        const cand = VICTORIA_PALETTE[pi];
        let minNb = 1e9;
        for (let m = 0; m < nbs.length; m++) {
          const d2 = colorDistSq(cand, nbs[m]);
          if (d2 < minNb) minNb = d2;
        }
        // Favor high minimum contrast against all neighbors, even global usage, and mild affinity to original hue.
        const origAff = -Math.sqrt(colorDistSq(cand, orig)) * 0.14;
        const reusePen = -usedCount[pi] * 2400;
        const tieBreak = hash2(i + 13, pi + 7, seedSalt) * 180;
        const score = Math.min(minNb, 65000) + reusePen + origAff + tieBreak;
        if (score > bestScore) { bestScore = score; bestIdx = pi; }
      }
      usedCount[bestIdx]++;
      out[i] = VICTORIA_PALETTE[bestIdx];
    }
    this._palColors = out;
    return out;
  }

  politicalColor(game, c) {
    if (!c) return [140, 140, 140];
    const pal = this.harmonizedPoliticalColors(game);
    return (pal && pal[c.id]) || c.rgb;
  }

  countryColor(game, c, mode, player) {
    switch (mode) {
      case 'government': return hexToRgb(GOVS[c.gov].color);
      case 'stability': return rampRgb(c.stability);
      case 'ideology': {
        const base = mixRgb([215, 60, 60], [60, 110, 220], (c.ideo.econ + 1) / 2);
        return mixRgb(base, [40, 30, 50], clamp(c.ideo.auth, 0, 1) * 0.55);
      }
      case 'relations': {
        if (c.id === player) return [235, 200, 90];
        if (player < 0) return [150, 150, 150];
        if (atWarWith(game, c.id, player)) return [230, 40, 40];
        const me = game.countries[player];
        if (me.allies.includes(c.id)) return [60, 150, 230];
        return rampRgb((relation(game, player, c.id) + 100) / 2);
      }
      case 'trade': {
        const pc = this.politicalColor(game, c);
        return c.id === player ? mixRgb(pc, [235, 200, 90], 0.35) : mixRgb(pc, [62, 66, 78], 0.62);
      }
      case 'capital': {
        const pos = typeof capitalNetPosition === 'function' ? capitalNetPosition(game, c) : { netRatio: 0 };
        const neutral = [92, 96, 108];
        return pos.netRatio >= 0 ? mixRgb(neutral, [58, 172, 126], pos.netRatio) : mixRgb(neutral, [208, 72, 64], -pos.netRatio);
      }
      case 'wars': { const s = warMapSides(game).side.get(c.id); return s ? s.rgb : WAR_NEUTRAL; }
      case 'spheres': {
        // Each power in its own colour; the nations in its sphere in a wash of it, deeper the more it holds them (spheres.js).
        const grey = [95, 98, 110];
        if (typeof spherePatron !== 'function') return grey;
        const rec = sphereRecord(game, c.id);
        if (rec) return mixRgb(grey, this.politicalColor(game, game.countries[rec.by]), rec.formal ? 0.8 : 0.35 + 0.45 * clamp((rec.inf || 0) / 60, 0, 1));
        if (isGreatPower(game, c.id) || sphereOf(game, c.id).length) return this.politicalColor(game, c);
        return grey;
      }
      case 'blocs': {
        const eb = economicBloc(game, c.id), mb = militaryBloc(game, c.id);
        if (eb) return eb.color;
        if (mb) return mixRgb([95, 98, 110], mb.color, 0.45);
        return [95, 98, 110];
      }
      default: {
        const pc = this.politicalColor(game, c);
        return c.overlord != null && game.countries[c.overlord]
          ? mixRgb(pc, this.politicalColor(game, game.countries[c.overlord]), 0.44)
          : pc;
      }
    }
  }

  // Per-province color & metadata tables uploaded to the WebGL 2 GPU shader (<0.05 ms).
  computeProvinceVisuals(game, opts) {
    opts = opts || {};
    const mode = opts.mode || 'political';
    const selected = opts.selected == null ? -1 : opts.selected;
    const player = opts.player == null ? -1 : opts.player;
    const { provinces } = this.world;
    const PAPER = [237, 228, 205];
    const pmode = MAP_MODES[mode] && MAP_MODES[mode].province;
    const tileMode = !!(MAP_MODES[mode] && MAP_MODES[mode].tile);
    const modeType = tileMode ? 2 : (mode === 'political' ? 0 : 1);

    const rawCountry = game.countries.map(c => this.countryColor(game, c, mode, player));
    const enemies = new Set();
    if (player >= 0) for (const w of warsOf(game, player)) for (const id of (w.a.includes(player) ? w.b : w.a)) enemies.add(id);
    const capitals = new Set();
    for (const c of game.countries) if (c.alive && c.capital >= 0) capitals.add(c.capital);

    // Enrich a color slightly for the Victoria-style inner watercolor border wash.
    const enrich = rgb => {
      const avg = (rgb[0] + rgb[1] + rgb[2]) / 3;
      return [
        clamp((avg + (rgb[0] - avg) * 1.28) * 0.86, 0, 255),
        clamp((avg + (rgb[1] - avg) * 1.28) * 0.86, 0, 255),
        clamp((avg + (rgb[2] - avg) * 1.28) * 0.86, 0, 255),
      ];
    };

    const n = provinces.length;
    const fill = new Array(n), band = new Array(n), occ = new Array(n), owner = new Int32Array(n);
    const flags = new Uint8Array(n), urban = new Uint8Array(n), forest = new Uint8Array(n), arable = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const pr = provinces[i], o = pr.owner;
      owner[i] = o;
      const base = unclaimedPaint(pr, mode) ? UNCLAIMED_RGB : pmode ? pmode(pr, game) : (rawCountry[o] || UNCLAIMED_RGB);
      fill[i] = mixRgb(base, PAPER, modeType === 0 ? 0.14 : 0.08);
      band[i] = enrich(base);
      const oc = pr.occ != null && game.countries[pr.occ] ? this.politicalColor(game, game.countries[pr.occ]) : null;
      occ[i] = oc;
      let fl = 0;
      if (o >= 0 && o === selected) fl |= 1;
      if (o >= 0 && o === player) fl |= 2;
      if (enemies.has(o)) fl |= 4;
      if (oc) fl |= 8;
      if (capitals.has(i)) fl |= 16;
      flags[i] = fl;
      const up = pr.pops ? urbanPop(pr) : 0;
      urban[i] = Math.round(clamp(Math.sqrt(up / 1.5e6), 0, 1) * 255);
      forest[i] = Math.round(clamp(((pr.res && pr.res.forest) || 0) / 16, 0, 1) * 255);
      arable[i] = Math.round(clamp(((pr.res && pr.res.arable) || 0) / 26, 0, 1) * 255);
    }
    return { fill, band, occ, owner, flags, urban, forest, arable, modeType, selected, player, ownerSig: owner.join(',') };
  }

  render(game, opts) {
    opts = opts || {};
    // Fast WebGL 2 path: upload 32 KB per-province lookup table instead of repainting 2.5M pixels on CPU.
    if (this.view3d && this.view3d.active) {
      this._hideDetail();
      this.view3d.updateState(game, opts);
      if (this.onRender) this.onRender();
      return;
    }
    this._ensure2D();
    this._last = { game, opts };
    putPainted(this.ctx, this.img, this._paint(this.base, this.img, game, opts));
    if (this.dCanvas) {
      // Up to date: repaint the sharp layer with this month's colours. Otherwise rebuild it, unless a pan or zoom already will.
      if (this.detail && this.detail.key === this._detailKey()) this._paintDetail();
      else if (!this._dTimer && !this._dJob) this._scheduleDetail(this.detail ? 140 : 0);
    }
    if (this.onRender) this.onRender();
  }

  // Paint one raster of the flat map (the whole map, or the zoomed detail window) into an ImageData.
  // After the first paint only what changed is repainted: each province's paint (its colour, occupier,
  // owner, and whether it is the player's, the selected nation's or an enemy's) is remembered, and a new
  // month repaints the boxes around the provinces whose paint changed, with the borders, the frontier glow
  // and the province lines around them; a pixel outside those boxes would come out the same.
  // Returns the boxes repainted ([x, y, w, h]), or null when the whole raster was painted.
  _paint(F, img, game, opts, forceFull) {
    const mode = opts.mode || 'political';
    const selected = opts.selected == null ? -1 : opts.selected;
    const player = opts.player == null ? -1 : opts.player;
    const reliefK = this.reliefShade == null ? 1 : this.reliefShade;
    const { provinces } = this.world;
    const { FW, FH, pix, k } = F;
    const n = provinces.length;
    const PAPER = [238, 226, 200];
    const ccol = game.countries.map(c => mixRgb(this.countryColor(game, c, mode, player), PAPER, 0.30));
    const pmode = MAP_MODES[mode] && MAP_MODES[mode].province;
    const UNC = mixRgb(UNCLAIMED_RGB, PAPER, 0.22);
    const tileMode = !!(MAP_MODES[mode] && MAP_MODES[mode].tile);
    const enemies = new Set();
    if (player >= 0) for (const w of warsOf(game, player)) for (const id of (w.a.includes(player) ? w.b : w.a)) enemies.add(id);

    // Each province's paint, as eight numbers: its colour, its occupier's colour (or -1), its owner, and its flags.
    const KS = 8, key = new Float64Array(n * KS), owner = new Int32Array(n);
    for (let p = 0; p < n; p++) {
      const pr = provinces[p], o = pr.owner, b = p * KS;
      owner[p] = o;
      if (!tileMode) {
        const col = unclaimedPaint(pr, mode) ? UNC : pmode ? mixRgb(pmode(pr, game), PAPER, 0.22) : (ccol[o] || UNC);
        key[b] = col[0]; key[b + 1] = col[1]; key[b + 2] = col[2];
      }
      const oc = pr.occ != null && game.countries[pr.occ] ? this.politicalColor(game, game.countries[pr.occ]) : null;
      if (oc) { key[b + 3] = oc[0]; key[b + 4] = oc[1]; key[b + 5] = oc[2]; } else key[b + 3] = -1;
      key[b + 6] = o;
      key[b + 7] = o < 0 ? 0 : (o === selected ? 1 : 0) | (o === player ? 2 : 0) | (enemies.has(o) ? 4 : 0);
    }

    // Nation borders: a two-pixel line on the whole map; widened (and softened at its edge) when zoomed.
    const borderW = k > 1 ? clamp(2 * k, 2, 3.2 * F.dpr) : 2;
    const ext = (borderW - 2) / 2;
    const glowR = Math.max(8, this.S * 2.2), cap = Math.ceil(glowR * k);
    const look = `${tileMode ? 1 : 0}|${reliefK}`;
    let rects = null;
    const prev = F.pkey;
    if (!forceFull && prev && F.pimg === img && F.plook === look && prev.length === key.length) {
      if (!F.bb) F.bb = provinceBoxes(pix, FW, FH, n);
      // The provinces whose paint changed, and among them those that changed hands.
      const bb = F.bb, colourBoxes = [], ownerBoxes = [];
      for (let p = 0; p < n; p++) {
        const b = p * KS;
        let same = true;
        for (let j = 0; j < KS; j++) if (key[b + j] !== prev[b + j]) { same = false; break; }
        if (same || bb[p * 4] < 0) continue;
        const box = [bb[p * 4], bb[p * 4 + 1], bb[p * 4 + 2], bb[p * 4 + 3]];
        (key[b + 6] !== prev[b + 6] ? ownerBoxes : colourBoxes).push(box);
      }
      const grow = (list, m) => list.map(r => [Math.max(0, r[0] - m), Math.max(0, r[1] - m), Math.min(FW, r[2] + m), Math.min(FH, r[3] + m)]);
      const owned = mergeBoxes(ownerBoxes);
      // Borders read the next pixel's owner and the frontier glow reaches `cap` pixels from a border: repaint that far.
      rects = mergeBoxes(grow(colourBoxes, 2).concat(grow(owned, cap + 3)));
      let area = 0;
      for (const r of rects) area += (r[2] - r[0]) * (r[3] - r[1]);
      if (area > FW * FH * 0.6) rects = null;
      else if (owned.length) this._updateBorders(F, owner, owned, cap);
    }
    if (!rects) {
      // The whole raster: where owners changed, the owner of each pixel, the border pixels and the distance from a
      // border; then every pixel.
      let moved = forceFull || !prev || !F.own || prev.length !== key.length;
      for (let p = 0; p < n && !moved; p++) if (key[p * KS + 6] !== prev[p * KS + 6]) moved = true;
      if (moved) this._updateBorders(F, owner, null, cap);
      rects = [[0, 0, FW, FH]];
      F.pkey = key; F.pimg = img; F.plook = look;
      this._paintRect(F, img.data, key, rects[0], selected, player, reliefK, tileMode, ext, glowR);
      return null;
    }
    F.pkey = key;
    for (const r of rects) this._paintRect(F, img.data, key, r, selected, player, reliefK, tileMode, ext, glowR);
    return rects.map(r => [r[0], r[1], r[2] - r[0], r[3] - r[1]]);
  }

  // The owner under each pixel (-1 sea, -2 unclaimed land), the pixels on a border between owners, and each land
  // pixel's distance from a border (capped at `cap` pixels): for the whole raster, or only around the boxes given
  // (the provinces that changed hands). The distance is worked out on a window `cap` pixels wider than the part
  // rewritten, so every border that could reach a rewritten pixel is in it and the numbers match a whole pass.
  _updateBorders(F, owner, boxes, cap) {
    const { FW, FH, pix } = F;
    if (!F.landM) {
      F.landM = new Uint8Array(FW * FH);
      for (let i = 0; i < pix.length; i++) F.landM[i] = pix[i] >= 0 ? 1 : 0;
    }
    if (!boxes || !F.own) {
      F.own = new Int32Array(FW * FH);
      F.nb = new Uint8Array(FW * FH);
      boxes = [[0, 0, FW, FH]];
    }
    const own = F.own, nb = F.nb, landM = F.landM;
    const whole = boxes.length === 1 && boxes[0][2] - boxes[0][0] === FW && boxes[0][3] - boxes[0][1] === FH;
    for (const [x0, y0, x1, y1] of boxes) {
      for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) {
        const i = py * FW + px, p = pix[i];
        // -1 is sea; unclaimed land is -2, so a nation's edge where it meets unclaimed land is drawn as a frontier too.
        own[i] = p >= 0 ? (owner[p] >= 0 ? owner[p] : -2) : -1;
      }
    }
    for (const b of boxes) {
      const x0 = Math.max(0, b[0] - 1), y0 = Math.max(0, b[1] - 1), x1 = Math.min(FW, b[2] + 1), y1 = Math.min(FH, b[3] + 1);
      for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) {
        const i = py * FW + px, o = own[i];
        let e = 0;
        if (o !== -1) {
          if (px > 0 && own[i - 1] !== -1 && own[i - 1] !== o) e = 1;
          else if (px < FW - 1 && own[i + 1] !== -1 && own[i + 1] !== o) e = 1;
          else if (py > 0 && own[i - FW] !== -1 && own[i - FW] !== o) e = 1;
          else if (py < FH - 1 && own[i + FW] !== -1 && own[i + FW] !== o) e = 1;
        }
        nb[i] = e;
      }
    }
    if (whole) { F.gd = chamferDist(FW, FH, nb, cap, landM); return; }
    const gd = F.gd;
    for (const b of boxes) {
      // Rewritten: the box, one pixel for its borders, and `cap` for the glow. Worked out on `cap` + 1 more.
      const r0 = Math.max(0, b[0] - 1 - cap), q0 = Math.max(0, b[1] - 1 - cap), r1 = Math.min(FW, b[2] + 1 + cap), q1 = Math.min(FH, b[3] + 1 + cap);
      const wx0 = Math.max(0, r0 - cap - 1), wy0 = Math.max(0, q0 - cap - 1), wx1 = Math.min(FW, r1 + cap + 1), wy1 = Math.min(FH, q1 + cap + 1);
      const ww = wx1 - wx0, wh = wy1 - wy0;
      const snb = new Uint8Array(ww * wh), sl = new Uint8Array(ww * wh);
      for (let y = 0; y < wh; y++) {
        const src = (wy0 + y) * FW + wx0;
        snb.set(nb.subarray(src, src + ww), y * ww);
        sl.set(landM.subarray(src, src + ww), y * ww);
      }
      const d = chamferDist(ww, wh, snb, cap, sl);
      for (let y = q0; y < q1; y++) {
        const src = (y - wy0) * ww + (r0 - wx0);
        gd.set(d.subarray(src, src + (r1 - r0)), y * FW + r0);
      }
    }
  }

  // Paint the pixels of one box [x0, y0, x1, y1) of a raster from the provinces' paint (`key`, see _paint).
  _paintRect(F, data, key, rect, selected, player, reliefK, tileMode, ext, glowR) {
    const { FW, FH, pix, shade, hgt, sea, coast, terr, k, own, nb, gd } = F;
    const S = this.S, bx0 = F.x0 * S, by0 = F.y0 * S;
    const SEL = [255, 250, 232], PLY = [242, 188, 60], BORDER = [56, 40, 26];
    const [x0, y0, x1, y1] = rect;
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        const i = py * FW + px, o4 = i * 4, p = pix[i];
        if (p < 0) { data[o4] = sea[i * 3]; data[o4 + 1] = sea[i * 3 + 1]; data[o4 + 2] = sea[i * 3 + 2]; data[o4 + 3] = 255; continue; }
        const o = own[i], kb = p * 8;
        const hh = hgt[i], t3 = i * 3;
        let r, g, b;
        if (tileMode) { r = terr[t3]; g = terr[t3 + 1]; b = terr[t3 + 2]; }
        else {
          r = key[kb]; g = key[kb + 1]; b = key[kb + 2];
          if (hh > 0.48) { const m = (hh - 0.48) * 0.42; r += (terr[t3] - r) * m; g += (terr[t3 + 1] - g) * m; b += (terr[t3 + 2] - b) * m; }
        }
        let s = 1 + (shade[i] - 1) * reliefK * 0.85;
        if (o >= 0 && o === selected) s *= 1.09;
        r *= s; g *= s; b *= s;
        const d = gd[i];
        if (d !== 65535 && !tileMode) {
          const m = Math.max(0, 1 - d / 3 / k / glowR) ** 1.7 * 0.34;
          r *= 1 - m * 0.72; g *= 1 - m * 0.82; b *= 1 - m * 0.90;
        }
        // Province lines inside a nation: one pixel on the whole map; when zoomed, both sides, so diagonal lines stay unbroken.
        if ((px < FW - 1 && pix[i + 1] !== p && pix[i + 1] >= 0 && own[i + 1] === o) || (py < FH - 1 && pix[i + FW] !== p && pix[i + FW] >= 0 && own[i + FW] === o)
          || (k > 1 && ((px > 0 && pix[i - 1] !== p && pix[i - 1] >= 0 && own[i - 1] === o) || (py > 0 && pix[i - FW] !== p && pix[i - FW] >= 0 && own[i - FW] === o)))) {
          r *= 0.86; g *= 0.84; b *= 0.81;
        }
        // Occupation and enemy hatching, anchored to the map so the stripes keep their place when zoomed.
        const hx = bx0 + px / k, hy = by0 + py / k;
        if (key[kb + 3] >= 0 && (((hx - hy) % 10) + 10) % 10 < 4) { r = r * 0.25 + key[kb + 3] * 0.75; g = g * 0.25 + key[kb + 4] * 0.75; b = b * 0.25 + key[kb + 5] * 0.75; }
        else if ((key[kb + 7] & 4) && (hx + hy) % 9 < 2) { r = r * 0.6 + 200 * 0.4; g *= 0.6; b *= 0.6; }
        let ba = 0, bc = BORDER;
        if (nb[i]) {
          let o2 = -1;
          if (px > 0 && own[i - 1] !== -1 && own[i - 1] !== o) o2 = own[i - 1];
          else if (px < FW - 1 && own[i + 1] !== -1 && own[i + 1] !== o) o2 = own[i + 1];
          else if (py > 0 && own[i - FW] !== -1 && own[i - FW] !== o) o2 = own[i - FW];
          else if (py < FH - 1 && own[i + FW] !== -1 && own[i + FW] !== o) o2 = own[i + FW];
          bc = (o >= 0 && o === selected) || (o2 >= 0 && o2 === selected) ? SEL : (o >= 0 && o === player) || (o2 >= 0 && o2 === player) ? PLY : BORDER;
          ba = 1;
        } else if (ext > 0 && d !== 65535) {
          ba = clamp(ext - d / 3 + 1, 0, 1);
          bc = o >= 0 && o === selected ? SEL : o >= 0 && o === player ? PLY : BORDER;
        }
        if (ba > 0) {
          const a = (bc === BORDER ? 0.82 : 0.95) * ba;
          r = r * (1 - a) + bc[0] * a; g = g * (1 - a) + bc[1] * a; b = b * (1 - a) + bc[2] * a;
        }
        if (coast[i] && !nb[i]) { const a = 0.66 * coast[i] / 255; r = r * (1 - a) + 58 * a; g = g * (1 - a) + 42 * a; b = b * (1 - a) + 28 * a; }
        data[o4] = r; data[o4 + 1] = g; data[o4 + 2] = b; data[o4 + 3] = 255;
      }
    }
  }

  // ---- The sharp detail layer: the part of the flat map on screen, redrawn at the screen's own resolution.
  attachDetail(canvas, wrap) {
    this.dCanvas = canvas;
    this.dCtx = canvas.getContext('2d');
    canvas.addEventListener('contextrestored', () => { if (this.detail) this.detail.F.pkey = null; });
    this.dWrap = wrap;
    this.dView = { z: 1, x: 0, y: 0 };
    this.detail = null;
    window.addEventListener('resize', () => this._scheduleDetail(160));
  }

  // The flat map panned or zoomed: keep the last sharp layer glued to the map, and redraw it once the view settles.
  viewChanged(view, settled) {
    if (!this.dCanvas) return;
    this.dView = { z: view.z, x: view.x, y: view.y };
    if (!settled) this._dJob = null;
    const d = this.detail;
    if (d) {
      // A point p under the old view lands on x + k (p - x0) under the new one; the layer turns about its own corner.
      const k = view.z / d.view.z;
      const tx = view.x - d.view.x * k + (k - 1) * d.left, ty = view.y - d.view.y * k + (k - 1) * d.top;
      this.dCanvas.style.transform = `translate(${tx}px, ${ty}px) scale(${k})`;
    }
    if (!settled) this._scheduleDetail(140);
    else if (d && d.key !== this._detailKey()) this._scheduleDetail(140);
  }

  _detailKey() {
    const v = this.dView, wr = this.dWrap.getBoundingClientRect(), mr = this.canvas.getBoundingClientRect();
    return [v.z, v.x, v.y, wr.width, wr.height, mr.left - wr.left, mr.top - wr.top, mr.width, mr.height, window.devicePixelRatio || 1].map(n => Math.round(n * 100)).join(',');
  }

  _scheduleDetail(ms) {
    if (!this.dCanvas) return;
    clearTimeout(this._dTimer);
    this._dTimer = setTimeout(() => { this._dTimer = 0; this._buildDetail(); }, ms);
  }

  _hideDetail() {
    if (!this.dCanvas) return;
    clearTimeout(this._dTimer);
    this._dTimer = 0;
    this._dJob = null;
    this.detail = null;
    this.dCanvas.style.display = 'none';
  }

  // Rebuild the sharp layer for the current view in slices of rows, a few milliseconds each, so zooming never
  // freezes the game; the previous layer stays glued to the map until the new one is ready.
  _buildDetail() {
    if (!this.dCanvas || !this.world || !this._2dReady || !this._last || (this.view3d && this.view3d.active)) { this._hideDetail(); return; }
    const dpr = window.devicePixelRatio || 1;
    const wr = this.dWrap.getBoundingClientRect(), mr = this.canvas.getBoundingClientRect();
    const { W } = this.world;
    // Device pixels per tile on screen; the whole-map image already has S, so a sharper layer only pays when it would add detail.
    let sc = mr.width / W * dpr;
    const vx0 = Math.max(mr.left, wr.left), vx1 = Math.min(mr.right, wr.right);
    const vy0 = Math.max(mr.top, wr.top), vy1 = Math.min(mr.bottom, wr.bottom);
    if (!mr.width || vx1 - vx0 < 2 || vy1 - vy0 < 2 || sc <= this.S * 1.1) { this._hideDetail(); return; }
    // Keep the work bounded on very large or dense screens: past the budget the layer is drawn slightly below screen resolution.
    const area = (vx1 - vx0) * (vy1 - vy0) * dpr * dpr;
    const q = Math.min(1, Math.sqrt(4.5e6 / area));
    const ps = dpr * q;                       // layer pixels per CSS pixel
    sc *= q;
    const cssPerTile = mr.width / W;
    const tx0 = (vx0 - mr.left) / cssPerTile, ty0 = (vy0 - mr.top) / cssPerTile;
    const FW = Math.max(1, Math.ceil((vx1 - vx0) * ps)), FH = Math.max(1, Math.ceil((vy1 - vy0) * ps));
    const F = this._rasterStart(tx0, ty0, sc, FW, FH, ps);
    const job = this._dJob = { F, view: { ...this.dView }, left: vx0 - wr.left, top: vy0 - wr.top, css: [vx1 - vx0, vy1 - vy0], key: this._detailKey(), row: 0 };
    const step = () => {
      if (this._dJob !== job) return;
      const t0 = performance.now();
      let rows = Math.max(8, Math.round(60000 / FW));
      while (job.row < FH && performance.now() - t0 < 12) {
        const yb = Math.min(FH, job.row + rows);
        this._rasterRows(F, job.row, yb);
        job.row = yb;
      }
      if (job.row < FH) { this._dRaf = requestAnimationFrame(step); return; }
      this._dJob = null;
      this._rasterFinish(F);
      const c = this.dCanvas;
      c.width = FW; c.height = FH;
      c.style.left = job.left + 'px'; c.style.top = job.top + 'px';
      c.style.width = job.css[0] + 'px'; c.style.height = job.css[1] + 'px';
      this.detail = { F, img: this.dCtx.createImageData(FW, FH), view: job.view, left: job.left, top: job.top, key: job.key };
      this._paintDetail();
      // The view may have moved while the rows were drawn: glue the new layer to where the map is now.
      this.viewChanged(this.dView, true);
      c.style.display = 'block';
    };
    step();
  }

  _paintDetail() {
    const d = this.detail, last = this._last;
    if (!d || !last) return;
    putPainted(this.dCtx, d.img, this._paint(d.F, d.img, last.game, last.opts));
  }

  // Curved quadratic-Bezier label spine along each nation's primary landmass (cached by border signature).
  countrySpines(game) {
    const { W, H, provOf, provinces } = this.world;
    const ownerSig = provinces.map(p => p.owner).join(',');
    if (this._spineSig === ownerSig && this._spines) return this._spines;
    this._spineSig = ownerSig;
    const N = W * H;
    const ownTile = new Int32Array(N);
    for (let i = 0; i < N; i++) ownTile[i] = provOf[i] >= 0 ? provinces[provOf[i]].owner : -1;

    // Group tiles into contiguous landmass components per country; prefer the component holding
    // the nation's capital (whenever it has at least 6 tiles) so polar-stretched overseas territories
    // like Greenland never steal the mainland's name.
    const vis = new Uint8Array(N);
    const compsByOwner = new Map();
    const stack = [];
    for (let i = 0; i < N; i++) {
      const o = ownTile[i];
      if (o < 0 || vis[i]) continue;
      vis[i] = 1;
      stack.push(i);
      const comp = [];
      while (stack.length) {
        const t = stack.pop();
        comp.push(t);
        const x = t % W, y = (t / W) | 0;
        if (x > 0 && !vis[t - 1] && ownTile[t - 1] === o) { vis[t - 1] = 1; stack.push(t - 1); }
        if (x < W - 1 && !vis[t + 1] && ownTile[t + 1] === o) { vis[t + 1] = 1; stack.push(t + 1); }
        if (y > 0 && !vis[t - W] && ownTile[t - W] === o) { vis[t - W] = 1; stack.push(t - W); }
        if (y < H - 1 && !vis[t + W] && ownTile[t + W] === o) { vis[t + W] = 1; stack.push(t + W); }
      }
      let list = compsByOwner.get(o);
      if (!list) { list = []; compsByOwner.set(o, list); }
      list.push(comp);
    }

    const out = [];
    for (const c of game.countries) {
      if (!c.alive) continue;
      const list = compsByOwner.get(c.id);
      if (!list || !list.length) continue;
      list.sort((a, b) => b.length - a.length);
      let comp = list[0];
      const capP = provinces[c.capital];
      if (capP && list.length > 1) {
        const capTile = capP.ly * W + capP.lx;
        const capComp = list.find(cm => cm.length >= 6 && cm.includes(capTile));
        if (capComp) comp = capComp;
      }
      const n = comp.length;
      let mx = 0, my = 0;
      for (let k = 0; k < n; k++) { mx += (comp[k] % W) + 0.5; my += ((comp[k] / W) | 0) + 0.5; }
      mx /= n; my /= n;
      let cxx = 0, cxy = 0, cyy = 0;
      for (let k = 0; k < n; k++) {
        const dx = (comp[k] % W) + 0.5 - mx, dy = ((comp[k] / W) | 0) + 0.5 - my;
        cxx += dx * dx; cxy += dx * dy; cyy += dy * dy;
      }
      // Principal axis from 2x2 covariance eigenvector.
      const theta = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
      let ux = Math.cos(theta), uy = Math.sin(theta);
      // Keep text reading comfortably left-to-right; clamp steep vertical tilts for Victoria-style readability.
      if (ux < 0) { ux = -ux; uy = -uy; }
      const tr = cxx + cyy, det = Math.sqrt(Math.max(0, (cxx - cyy) ** 2 + 4 * cxy * cxy));
      const aspect = Math.sqrt(Math.max(1, (tr + det) / Math.max(1e-3, tr - det)));
      const maxSin = aspect < 1.45 ? 0.18 : (aspect < 2.2 ? 0.46 : 0.58);
      if (aspect < 1.38) { ux = 1; uy = 0; }
      else if (Math.abs(uy) > maxSin) {
        const sgn = uy >= 0 ? 1 : -1;
        uy = sgn * maxSin;
        ux = Math.sqrt(Math.max(0.01, 1 - uy * uy));
      }
      const vx = -uy, vy = ux;
      const ts = new Float32Array(n), ss = new Float32Array(n);
      for (let k = 0; k < n; k++) {
        const dx = (comp[k] % W) + 0.5 - mx, dy = ((comp[k] / W) | 0) + 0.5 - my;
        ts[k] = dx * ux + dy * uy;
        ss[k] = dx * vx + dy * vy;
      }
      const tSorted = Float32Array.from(ts).sort();
      const sSorted = Float32Array.from(ss).sort();
      const t0 = tSorted[Math.floor(n * 0.14)], t2 = tSorted[Math.min(n - 1, Math.floor(n * 0.86))];
      const span = Math.max(1, t2 - t0);
      const thick = Math.max(1, sSorted[Math.min(n - 1, Math.floor(n * 0.84))] - sSorted[Math.floor(n * 0.16)]);
      // Sample mean perpendicular offset in 3 bins along the major axis for a gentle medial curve.
      const sumS = [0, 0, 0], cntS = [0, 0, 0];
      const cut1 = t0 + span / 3, cut2 = t0 + span * 2 / 3;
      for (let k = 0; k < n; k++) {
        if (ts[k] < t0 || ts[k] > t2) continue;
        const bin = ts[k] < cut1 ? 0 : (ts[k] < cut2 ? 1 : 2);
        sumS[bin] += ss[k]; cntS[bin]++;
      }
      const s0 = cntS[0] ? sumS[0] / cntS[0] : 0;
      const s1 = cntS[1] ? sumS[1] / cntS[1] : 0;
      const s2 = cntS[2] ? sumS[2] / cntS[2] : 0;
      // Clamp curvature so the arc stays graceful and never kinks.
      const midAvg = (s0 + s2) * 0.5;
      const bend = clamp(s1 - midAvg, -span * 0.14, span * 0.14);
      const s1c = midAvg + bend;
      const pt = (t, s) => [mx + ux * t + vx * s, my + uy * t + vy * s];
      const p0 = pt(t0, s0), pMid = pt((t0 + t2) * 0.5, s1c), p2 = pt(t2, s2);
      // Quadratic Bezier control point so curve passes cleanly through pMid at t = 0.5.
      const pc = [2 * pMid[0] - 0.5 * (p0[0] + p2[0]), 2 * pMid[1] - 0.5 * (p0[1] + p2[1])];
      out.push({ c, x: pMid[0], y: pMid[1], p0, pc, p2, span, thick, tiles: n });
    }
    this._spines = out.sort((a, b) => b.tiles - a.tiles);
    return this._spines;
  }

  labelAnchors(game) {
    return this.countrySpines(game);
  }

  provinceAt(clientX, clientY) {
    if (!this.world) return -1;
    if (this.view3d && this.view3d.active) return this.view3d.provinceAt(clientX, clientY);
    this._ensure2D();
    const rect = this.canvas.getBoundingClientRect();
    const x = Math.floor((clientX - rect.left) / rect.width * this.FW);
    const y = Math.floor((clientY - rect.top) / rect.height * this.FH);
    if (x < 0 || y < 0 || x >= this.FW || y >= this.FH) return -1;
    return this.pix[y * this.FW + x];
  }
}

function terrainRgb(h) {
  if (h < 0.15) return mixRgb([92, 150, 78], [128, 165, 88], h / 0.15);
  if (h < 0.45) return mixRgb([128, 165, 88], [168, 150, 96], (h - 0.15) / 0.3);
  if (h < 0.75) return mixRgb([168, 150, 96], [128, 98, 72], (h - 0.45) / 0.3);
  return mixRgb([128, 98, 72], [235, 235, 240], clamp((h - 0.75) / 0.25, 0, 1));
}

const RESOURCE_COLORS = {
  arable: [214, 196, 82], pasture: [140, 200, 110], forest: [40, 120, 60], coal: [70, 70, 78], iron: [178, 90, 60], oil: [120, 60, 150], fish: [70, 150, 210],
  salt: [235, 235, 225], sulfur: [220, 210, 40], stone: [160, 150, 140], water: [60, 110, 200],
};
const RESOURCE_TYPICAL = { arable: 22, pasture: 8, forest: 12, coal: 24, iron: 20, oil: 30, fish: 16, salt: 14, sulfur: 14, stone: 20, water: 4 };
function resourceColor(p) {
  if (!p.res) return [120, 120, 120];
  let best = null, bv = 0;
  for (const k in RESOURCE_COLORS) { const v = (p.res[k] || 0) / RESOURCE_TYPICAL[k]; if (v > bv) { bv = v; best = k; } }
  if (!best) return [110, 110, 115];
  return mixRgb([110, 110, 115], RESOURCE_COLORS[best], clamp(0.45 + bv * 0.4, 0, 1));
}

// Cartographic typography & emblem overlay at native screen DPR: curved serif
// country names, engraved ocean names & compass rose in paper-atlas view,
// capitals, growing cities, and zoom-revealed province names.
class LabelLayer {
  constructor(canvas, wrap, renderer) {
    this.canvas = canvas; this.wrap = wrap; this.r = renderer;
    this.ctx = canvas.getContext('2d');
    this._pulses = [];
    this._pulseSeen = new WeakSet();
    this._pulseGame = null;
    this._pulseRaf = 0;
  }

  // Railways between connected neighbours and anchors at ports (infra.js). Fades in as the map zooms in.
  drawLines(ctx, game, P, scaleAt, wr, smoothstep, v3, paper) {
    const world = this.r.world, provs = world.provinces;
    const cap = game.countries[game.player >= 0 ? game.player : 0], cp = cap && provs[cap.capital];
    const fx = cp ? scaleAt(cp.lx, cp.ly) : scaleAt(world.W / 2, world.H / 2);
    const a = smoothstep(2.2, 4.5, fx);
    if (a <= 0.02) return;
    const on = (q) => q && q[0] > -40 && q[0] < wr.width + 40 && q[1] > -40 && q[1] < wr.height + 40;
    ctx.save();
    ctx.lineCap = 'round';
    // The tracks themselves (railnet.js): the same network the 3D tabletop lays in ballast and steel, routed
    // over the land around the mountains. On the tabletop this symbol gives way to the 3D track up close.
    const ra = a * (v3 ? smoothstep(0.30, 0.55, paper) : 1);
    const net = ra > 0.02 && typeof railNetwork === 'function' ? railNetwork(game) : null;
    for (const e of net ? net.edges : []) {
      const qs = [];
      let seen = false;
      for (const pt of e.pts) { const q = P(pt[0], pt[1]); if (!q) { qs.length = 0; break; } if (on(q)) seen = true; qs.push(q); }
      if (!seen || qs.length < 2) continue;
      const w = clamp(fx * (0.18 + 0.12 * e.level), 1.2, 5);
      const trace = () => { ctx.beginPath(); ctx.moveTo(qs[0][0], qs[0][1]); for (let k = 1; k < qs.length; k++) ctx.lineTo(qs[k][0], qs[k][1]); ctx.stroke(); };
      ctx.lineJoin = 'round';
      ctx.strokeStyle = `rgba(52, 38, 28, ${(0.75 * ra).toFixed(2)})`; ctx.lineWidth = w; ctx.setLineDash([]);
      trace();
      // The cross-ties of the old railway-map symbol.
      ctx.strokeStyle = `rgba(238, 226, 200, ${(0.85 * ra).toFixed(2)})`; ctx.lineWidth = Math.max(0.8, w * 0.45);
      ctx.setLineDash([Math.max(2, w * 1.6), Math.max(2, w * 1.6)]);
      trace();
    }
    ctx.setLineDash([]);
    const spots = this.portSpots(world);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const p of provs) {
      if (!(p.port > 0) || p.owner < 0 || !spots[p.id]) continue;
      const q = P(spots[p.id][0] + 0.5, spots[p.id][1] + 0.5);
      if (!on(q)) continue;
      const fs = clamp(fx * (1.6 + 0.5 * p.port), 9, 22);
      ctx.font = `${fs.toFixed(1)}px serif`;
      ctx.fillStyle = `rgba(30, 44, 70, ${(0.85 * a).toFixed(2)})`;
      ctx.fillText('⚓', q[0], q[1]);
    }
    ctx.restore();
  }

  // Each coastal province's port sits on its coast tile nearest its label point; computed once per world.
  portSpots(world) {
    if (this._portWorld === world && this._portSpots) return this._portSpots;
    const { W, H, land, provOf, provinces } = world, best = {};
    for (let t = 0; t < provOf.length; t++) {
      const pid = provOf[t];
      if (pid < 0 || !land[t] || !provinces[pid].coastal) continue;
      const x = t % W, y = (t / W) | 0;
      if (!((x > 0 && !land[t - 1]) || (x < W - 1 && !land[t + 1]) || (y > 0 && !land[t - W]) || (y < H - 1 && !land[t + W]))) continue;
      const P = provinces[pid], d = (x - P.lx) ** 2 + (y - P.ly) ** 2;
      if (!best[pid] || d < best[pid][2]) best[pid] = [x, y, d];
    }
    this._portWorld = world; this._portSpots = best;
    return best;
  }

  // Draw a string gracefully along a quadratic Bezier curve (s0 -> sc -> s2) with centered tracking.
  drawCurvedText(ctx, text, s0, sc, s2, tracking, strokeStyle, strokeW, fillStyle, shadowBlur) {
    const N = 24;
    const pts = new Array(N + 1);
    const lens = new Float32Array(N + 1);
    for (let i = 0; i <= N; i++) {
      const t = i / N, mt = 1 - t;
      const x = mt * mt * s0[0] + 2 * mt * t * sc[0] + t * t * s2[0];
      const y = mt * mt * s0[1] + 2 * mt * t * sc[1] + t * t * s2[1];
      pts[i] = [x, y];
      if (i > 0) lens[i] = lens[i - 1] + Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1]);
    }
    const totalLen = lens[N];
    if (totalLen < 4) return;
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    // Letter widths only change with the font: measured once per font and letter, not every frame.
    const wc = this._charW || (this._charW = new Map());
    if (wc.size > 4000) wc.clear();
    const font = ctx.font;
    const widths = [];
    let textW = 0;
    for (let i = 0; i < text.length; i++) {
      const wk = font + '|' + text[i];
      let cw = wc.get(wk);
      if (cw === undefined) { cw = ctx.measureText(text[i]).width; wc.set(wk, cw); }
      widths.push(cw);
      textW += cw + (i < text.length - 1 ? tracking : 0);
    }
    const sampleAt = dist => {
      const d = clamp(dist, 0, totalLen);
      let lo = 0, hi = N;
      while (lo + 1 < hi) { const m = (lo + hi) >> 1; if (lens[m] <= d) lo = m; else hi = m; }
      const seg = Math.max(1e-4, lens[hi] - lens[lo]);
      const t = (lo + (d - lens[lo]) / seg) / N;
      const mt = 1 - t;
      const x = mt * mt * s0[0] + 2 * mt * t * sc[0] + t * t * s2[0];
      const y = mt * mt * s0[1] + 2 * mt * t * sc[1] + t * t * s2[1];
      const tx = 2 * mt * (sc[0] - s0[0]) + 2 * t * (s2[0] - sc[0]);
      const ty = 2 * mt * (sc[1] - s0[1]) + 2 * t * (s2[1] - sc[1]);
      return [x, y, Math.atan2(ty, tx)];
    };
    let cursor = (totalLen - textW) * 0.5;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    // Each letter is placed with one setTransform from the layer's own transform (no save/restore per letter),
    // and the stroke, fill and shadow are set once per pass.
    const m = ctx.getTransform();
    ctx.save();
    for (let pass = 0; pass < 2; pass++) {
      if (pass === 0) {
        ctx.lineWidth = strokeW;
        ctx.strokeStyle = strokeStyle;
        if (shadowBlur > 0) { ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = shadowBlur; }
      } else {
        ctx.shadowBlur = 0;
        ctx.fillStyle = fillStyle;
      }
      let d = cursor;
      for (let i = 0; i < text.length; i++) {
        const ch = text[i], cw = widths[i];
        const mid = d + cw * 0.5;
        d += cw + tracking;
        if (ch === ' ') continue;
        const [x, y, ang] = sampleAt(mid);
        const c = Math.cos(ang), sn = Math.sin(ang);
        ctx.setTransform(m.a * c + m.c * sn, m.b * c + m.d * sn, m.c * c - m.a * sn, m.d * c - m.b * sn,
          m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f);
        if (pass === 0) ctx.strokeText(ch, 0, 0);
        else ctx.fillText(ch, 0, 0);
      }
    }
    ctx.restore();
  }

  // Subtle vintage 16-point cartographic compass rose drawn in vector paths (paper atlas mode).
  drawCompassRose(ctx, x, y, r, alpha) {
    if (alpha <= 0.02 || r < 14) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = alpha;
    const ink = 'rgba(72, 52, 34, 0.78)';
    const fillInk = 'rgba(76, 54, 34, 0.40)';
    // Outer double azimuth ring
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 0.7;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.54, 0, Math.PI * 2); ctx.stroke();
    // Faint rhumb rays extending outward
    ctx.lineWidth = 0.6;
    ctx.strokeStyle = 'rgba(84, 62, 42, 0.28)';
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8;
      const len = (i % 4 === 0) ? r * 1.9 : (i % 2 === 0 ? r * 1.35 : r * 0.9);
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62); ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len); ctx.stroke();
    }
    // 8-point star (cardinals longer than intercardinals)
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4 - Math.PI / 2;
      const len = i % 2 === 0 ? r : r * 0.66;
      const w = i % 2 === 0 ? r * 0.14 : r * 0.095;
      const ca = Math.cos(a), sa = Math.sin(a), px = -sa * w, py = ca * w;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(px, py); ctx.lineTo(ca * len, sa * len); ctx.closePath();
      ctx.fillStyle = fillInk; ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = 0.8; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-px, -py); ctx.lineTo(ca * len, sa * len); ctx.closePath();
      ctx.fillStyle = 'rgba(244, 234, 212, 0.42)'; ctx.fill();
      ctx.stroke();
    }
    // Cardinal N marker
    ctx.font = `600 ${Math.max(8, r * 0.26).toFixed(1)}px Cinzel, Georgia, serif`;
    ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillText('N', 0, -r * 1.06);
    ctx.restore();
  }

  // Subtle copperplate-style 19th-century steamship silhouette drawn in vector paths (paper atlas mode).
  drawShipVignette(ctx, x, y, sc, alpha) {
    if (alpha <= 0.02 || sc < 14) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(sc / 36, sc / 36);
    ctx.globalAlpha = alpha;
    const ink = 'rgba(74, 54, 36, 0.76)';
    ctx.strokeStyle = ink;
    ctx.fillStyle = 'rgba(74, 54, 36, 0.24)';
    ctx.lineWidth = 1.2;
    // Water ripples under hull
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(-36 + i * 6, 11 + i * 3.5);
      ctx.quadraticCurveTo(0, 9.5 + i * 3.5, 36 - i * 6, 11 + i * 3.5);
      ctx.stroke();
    }
    // Hull
    ctx.beginPath();
    ctx.moveTo(-28, 2); ctx.lineTo(26, 2); ctx.lineTo(21, 9.5); ctx.lineTo(-24, 9.5); ctx.closePath();
    ctx.fill(); ctx.stroke();
    // Superstructure deck
    ctx.strokeRect(-15, -4, 28, 6);
    // Twin steamship funnels
    for (const fx of [-7, 4]) {
      ctx.fillRect(fx, -14, 4.5, 10);
      ctx.strokeRect(fx, -14, 4.5, 10);
    }
    // Masts & rigging lines
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-19, 2); ctx.lineTo(-19, -18);
    ctx.moveTo(16, 2); ctx.lineTo(16, -15);
    ctx.moveTo(-28, 2); ctx.lineTo(-19, -17); ctx.lineTo(16, -14); ctx.lineTo(26, 2);
    ctx.stroke();
    // Drifting smoke plume
    ctx.strokeStyle = 'rgba(88, 66, 46, 0.44)';
    ctx.beginPath();
    ctx.moveTo(-4.5, -15); ctx.bezierCurveTo(-2, -21, 10, -21, 22, -23);
    ctx.moveTo(6.5, -15); ctx.bezierCurveTo(10, -19, 18, -19, 27, -20);
    ctx.stroke();
    ctx.restore();
  }

  // Draw a crisp 5-point capital star inside a ringed medallion.
  drawCapitalStar(ctx, x, y, r, isPlayer, paper) {
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = isPlayer ? '#ffd24a' : (paper > 0.5 ? '#f5ecd4' : '#ffffff');
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = isPlayer ? '#3b2406' : '#241c17';
    ctx.stroke();
    const sr = r * 0.68, ir = sr * 0.44;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = i * Math.PI / 5 - Math.PI / 2;
      const rad = i % 2 === 0 ? sr : ir;
      const px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = isPlayer ? '#4a2b04' : '#8a2720';
    ctx.fill();
    ctx.restore();
  }

  // Victoria 3-style translucent smoked-walnut & antique-brass city/capital plaque for close 3D relief zoom.
  drawCityPlaque(ctx, x, y, text, fs, isCapital, isPlayer, vis, paper) {
    const plaqueAmt = clamp((0.68 - paper) / 0.36, 0, 1);
    const padX = isCapital ? 6.5 : 5;
    const padY = isCapital ? 2.6 : 2.0;
    const tw = ctx.measureText(text).width;
    const bx = x, by = y - fs * 0.5 - padY;
    const bw = tw + padX * 2, bh = fs + padY * 2;
    const rad = Math.min(4.5, bh * 0.42);
    if (plaqueAmt > 0.04) {
      ctx.save();
      ctx.globalAlpha = vis * plaqueAmt;
      ctx.beginPath();
      ctx.moveTo(bx + rad, by);
      ctx.lineTo(bx + bw - rad, by);
      ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + rad);
      ctx.lineTo(bx + bw, by + bh - rad);
      ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw - rad, by + bh);
      ctx.lineTo(bx + rad, by + bh);
      ctx.quadraticCurveTo(bx, by + bh, bx, by + bh - rad);
      ctx.lineTo(bx, by + rad);
      ctx.quadraticCurveTo(bx, by, bx + rad, by);
      ctx.closePath();
      ctx.fillStyle = isCapital ? 'rgba(32, 22, 13, 0.86)' : 'rgba(36, 26, 17, 0.74)';
      ctx.fill();
      ctx.lineWidth = isCapital ? 1.1 : 0.85;
      ctx.strokeStyle = isPlayer ? 'rgba(238, 198, 110, 0.92)' : (isCapital ? 'rgba(202, 166, 98, 0.72)' : 'rgba(182, 152, 102, 0.46)');
      ctx.stroke();
      ctx.restore();
    }
    const tx = bx + padX * plaqueAmt;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    if (plaqueAmt < 0.92) {
      const inkT = clamp((paper - 0.34) / 0.36, 0, 1);
      const halo = mixRgb([14, 10, 8], [245, 237, 218], inkT);
      ctx.lineWidth = isCapital ? 2.8 : 2.4;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = `rgba(${Math.round(halo[0])},${Math.round(halo[1])},${Math.round(halo[2])},${(vis * (1 - plaqueAmt * 0.78) * 0.80).toFixed(2)})`;
      ctx.strokeText(text, tx, y);
    }
    const inkT = clamp((paper - 0.34) / 0.36, 0, 1);
    const ink = mixRgb(
      isPlayer ? [252, 226, 148] : (isCapital ? [248, 239, 218] : [236, 228, 208]),
      isCapital ? [36, 25, 16] : [48, 36, 26],
      inkT
    );
    ctx.fillStyle = `rgba(${Math.round(ink[0])},${Math.round(ink[1])},${Math.round(ink[2])},${(vis * 0.95).toFixed(2)})`;
    ctx.fillText(text, tx, y);
  }

  // `before(ctx, project, paper)` draws under the labels; project(x, y) maps world tiles to the overlay.
  draw(game, selected, player, before) {
    const dpr = window.devicePixelRatio || 1;
    const wr = this.wrap.getBoundingClientRect();
    if (this.canvas.width !== Math.round(wr.width * dpr) || this.canvas.height !== Math.round(wr.height * dpr)) {
      this.canvas.width = Math.round(wr.width * dpr); this.canvas.height = Math.round(wr.height * dpr);
    }
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, wr.width, wr.height);
    if (!game || !this.r.world) return;
    const v3 = this.r.view3d && this.r.view3d.active ? this.r.view3d : null;
    const paper = v3 ? v3.paperBlend() : 1;
    const mr = this.r.canvas.getBoundingClientRect();
    const fx = mr.width / this.r.world.W, fy = mr.height / this.r.world.H;
    const P = v3 ? (x, y, flat) => v3.project(x, y, flat) : (x, y) => [mr.left - wr.left + x * fx, mr.top - wr.top + y * fy];
    const scaleAt = v3 ? (x, y) => v3.scaleAt(x, y) : () => fx;
    const smoothstep = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };

    // 1. Cartographic ocean embellishments (paper-atlas zoom & 2D parchment map): compass rose, ship vignette & engraved sea names.
    const basins = v3 ? v3.oceanBasins : this.r.oceanBasins;
    if (basins && paper > 0.12) {
      const seaAlpha = smoothstep(0.12, 0.72, paper);
      const { labels: seaLabels, compass, ship } = basins;
      if (compass) {
        const cq = P(compass.x, compass.y, true);
        if (cq && cq[0] > -50 && cq[0] < wr.width + 50 && cq[1] > -50 && cq[1] < wr.height + 50) {
          const sx = scaleAt(compass.x, compass.y);
          this.drawCompassRose(ctx, cq[0], cq[1], clamp(compass.r * sx * 0.42, 16, 46), seaAlpha * 0.58);
        }
      }
      if (ship) {
        const sq = P(ship.x, ship.y, true);
        if (sq && sq[0] > -60 && sq[0] < wr.width + 60 && sq[1] > -60 && sq[1] < wr.height + 60) {
          const sx = scaleAt(ship.x, ship.y);
          this.drawShipVignette(ctx, sq[0], sq[1], clamp(sx * 4.6, 18, 48), seaAlpha * 0.50);
        }
      }
      ctx.save();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const seaPlaced = [];
      for (const s of seaLabels) {
        const sq = P(s.x, s.y, true);
        if (!sq || sq[0] < -110 || sq[0] > wr.width + 110 || sq[1] < -40 || sq[1] > wr.height + 40) continue;
        const sx = scaleAt(s.x, s.y);
        const vis = s.major ? 1 : smoothstep(3.2, 5.2, sx);
        if (vis <= 0.02) continue;
        const fs = s.major ? clamp(sx * 2.35, 11, 22) : clamp(sx * 1.45, 9, 14.5);
        ctx.font = s.major
          ? `600 ${fs.toFixed(1)}px Cinzel, Georgia, serif`
          : `italic 500 ${fs.toFixed(1)}px 'EB Garamond', Georgia, serif`;
        if ('letterSpacing' in ctx) ctx.letterSpacing = s.major ? `${(fs * 0.26).toFixed(1)}px` : `${(fs * 0.08).toFixed(1)}px`;
        const tw = ctx.measureText(s.name).width;
        const sb = [sq[0] - tw * 0.55 - 8, sq[1] - fs * 0.7, sq[0] + tw * 0.55 + 8, sq[1] + fs * 0.7];
        if (seaPlaced.some(b => sb[0] < b[2] && sb[2] > b[0] && sb[1] < b[3] && sb[3] > b[1])) continue;
        seaPlaced.push(sb);
        ctx.fillStyle = `rgba(74, 54, 36, ${(seaAlpha * vis * (s.major ? 0.62 : 0.54)).toFixed(2)})`;
        ctx.fillText(s.name, sq[0], sq[1]);
      }
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
      ctx.restore();
    }

    // Trade sea-lanes or other pre-label overlays.
    // A point the 3D camera cannot see comes out far off screen; one hidden behind the globe comes out as
    // no number at all, so a line to it is not drawn (a canvas path skips a point that is not a number).
    const hidden = v3 && v3.globe && v3.globe.on ? [NaN, NaN] : [-1e4, -1e4];
    if (before) before(ctx, v3 ? (x, y) => P(x, y, true) || hidden : P, paper);

    // Railways and ports the nations have built (infra.js): the railway network (railnet.js), heavier for a
    // main or trunk line, and an anchor on each port's coast.
    this.drawLines(ctx, game, v3 ? (x, y) => P(x, y, true) : P, scaleAt, wr, smoothstep, v3, paper);

    const placed = [];
    const overlaps = box => placed.some(b => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]);
    const provs = this.r.world.provinces;
    const capSet = new Set();
    const capMarkers = [];
    const cityMarkers = [];

    // 2. Capital star medallions & city rings (drawn under text labels).
    for (const c of game.countries) {
      if (!c.alive || !provs[c.capital]) continue;
      capSet.add(c.capital);
      const p = provs[c.capital];
      const q = P(p.lx + 0.5, p.ly + 0.5);
      if (!q || q[0] < -16 || q[0] > wr.width + 16 || q[1] < -16 || q[1] > wr.height + 16) continue;
      const sx = scaleAt(p.lx + 0.5, p.ly + 0.5);
      const rad = c.id === player ? clamp(3.6 + sx * 0.12, 4.0, 6.4) : clamp(2.6 + sx * 0.10, 2.8, 5.2);
      this.drawCapitalStar(ctx, q[0], q[1], rad, c.id === player, paper);
      if (sx > 6.2) capMarkers.push({ p, x: q[0], y: q[1], r: rad, sx, isPlayer: c.id === player });
    }

    const big = [];
    for (const p of provs) { if (p.owner < 0 || !p.pops) continue; const u = urbanPop(p); if (u > 150000) big.push([p, u]); }
    big.sort((a, b) => b[1] - a[1]);
    for (const [p, u] of big.slice(0, 80)) {
      if (capSet.has(p.id)) continue;
      const q = P(p.lx + 0.5, p.ly + 0.5);
      if (!q || q[0] < -20 || q[0] > wr.width + 20 || q[1] < -20 || q[1] > wr.height + 20) continue;
      const [x, y] = q, sx = scaleAt(p.lx + 0.5, p.ly + 0.5);
      const r = clamp(Math.sqrt(u / 1e6) * 2.6 * Math.sqrt(sx / 4), 1.5, 7.2);
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = p.slum > 0.08 ? 'rgba(155,112,82,0.52)' : (paper > 0.5 ? 'rgba(85,68,52,0.22)' : 'rgba(242,226,188,0.40)');
      ctx.fill();
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = paper > 0.5 ? 'rgba(42,32,24,0.72)' : 'rgba(22,18,16,0.85)';
      ctx.stroke();
      if (sx > 7.4 && u > 300000) cityMarkers.push({ p, x, y, r, sx });
    }

    // 3. Curved nation names — stately uppercase Cinzel serif with crisp contrast across all zooms.
    const inkT = smoothstep(0.32, 0.72, paper);
    for (const a of this.r.countrySpines(game)) {
      const qMid = P(a.x, a.y);
      if (!qMid) continue;
      const sx = scaleAt(a.x, a.y);
      const q0 = P(a.p0[0], a.p0[1]), qc = P(a.pc[0], a.pc[1]), q2 = P(a.p2[0], a.p2[1]);
      const screenSpan = (q0 && q2) ? Math.hypot(q2[0] - q0[0], q2[1] - q0[1]) : Math.sqrt(a.tiles) * sx;
      const screenThick = a.thick * sx;
      const nameStr = a.c.name.toUpperCase();
      const charCount = Math.max(4, nameStr.length);
      const fitBySpan = (screenSpan * 0.90) / (charCount * 0.76);
      const fitByThick = screenThick * 0.52;
      const rawSize = Math.min(fitBySpan, Math.max(fitByThick, sx * 1.04), 28);
      const isFocus = a.c.id === selected || a.c.id === player;
      const alphaVis = isFocus ? 1 : smoothstep(5.6, 8.8, rawSize);
      if (alphaVis <= 0.03) continue;
      const fs = clamp(rawSize, 8.8, 27);
      const weight = a.c.id === selected ? '700' : '600';
      ctx.font = `${weight} ${fs.toFixed(1)}px Cinzel, 'EB Garamond', Georgia, serif`;
      const tracking = fs * (0.10 + (1 - paper) * 0.05);
      if ('letterSpacing' in ctx) ctx.letterSpacing = `${tracking.toFixed(1)}px`;
      const tw = ctx.measureText(nameStr).width;
      const box = [qMid[0] - tw * 0.42 - 3, qMid[1] - fs * 0.56, qMid[0] + tw * 0.42 + 3, qMid[1] + fs * 0.56];
      if (box[2] < -60 || box[0] > wr.width + 60 || box[3] < -30 || box[1] > wr.height + 30) continue;
      if (!isFocus && overlaps(box)) continue;
      placed.push(box);

      const inkFill = mixRgb(
        a.c.id === player ? [255, 224, 130] : (a.c.id === selected ? [255, 253, 245] : [250, 244, 228]),
        a.c.id === player ? [54, 28, 4] : (a.c.id === selected ? [14, 9, 6] : [24, 17, 11]),
        inkT
      );
      const haloRgb = mixRgb([14, 10, 8], [249, 242, 224], inkT);
      const haloAlpha = (0.88 - inkT * 0.06) * alphaVis;
      const fillStyle = `rgba(${Math.round(inkFill[0])},${Math.round(inkFill[1])},${Math.round(inkFill[2])},${(0.97 * alphaVis).toFixed(2)})`;
      const strokeStyle = `rgba(${Math.round(haloRgb[0])},${Math.round(haloRgb[1])},${Math.round(haloRgb[2])},${haloAlpha.toFixed(2)})`;
      const strokeW = Math.max(2.4, fs * (0.23 - inkT * 0.03));
      const shadowBlur = (1 - inkT) * 5.2 * alphaVis;

      // Always follow the country's smooth spline when endpoints project cleanly (zero curved/flat snap!).
      if (q0 && qc && q2 && screenSpan > 26) {
        const s0 = q0[0] <= q2[0] ? q0 : q2;
        const s2 = q0[0] <= q2[0] ? q2 : q0;
        for (const t of [0.22, 0.5, 0.78]) {
          const mt = 1 - t;
          const bx = mt * mt * s0[0] + 2 * mt * t * qc[0] + t * t * s2[0];
          const by = mt * mt * s0[1] + 2 * mt * t * qc[1] + t * t * s2[1];
          placed.push([bx - fs * 0.85, by - fs * 0.6, bx + fs * 0.85, by + fs * 0.6]);
        }
        this.drawCurvedText(ctx, nameStr, s0, qc, s2, tracking, strokeStyle, strokeW, fillStyle, shadowBlur);
      } else {
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineWidth = strokeW; ctx.lineJoin = 'round';
        ctx.strokeStyle = strokeStyle;
        if (shadowBlur > 0) { ctx.shadowColor = 'rgba(0,0,0,0.48)'; ctx.shadowBlur = shadowBlur; }
        ctx.strokeText(nameStr, qMid[0], qMid[1]);
        ctx.shadowBlur = 0;
        ctx.fillStyle = fillStyle;
        ctx.fillText(nameStr, qMid[0], qMid[1]);
      }
    }

    // 4. Geographic hierarchy labels (mid-to-close zoom): named mountain ranges & major rivers.
    if (v3 && v3.mountainLabels && v3.mountainLabels.length) {
      for (const m of v3.mountainLabels) {
        const qMid = P(m.x, m.y);
        if (!qMid || qMid[0] < -80 || qMid[0] > wr.width + 80 || qMid[1] < -30 || qMid[1] > wr.height + 30) continue;
        const sx = scaleAt(m.x, m.y);
        const vis = smoothstep(4.2, 7.6, sx) * (1 - smoothstep(26, 40, sx));
        if (vis <= 0.04) continue;
        const q0 = P(m.p0[0], m.p0[1]), qc = P(m.pc[0], m.pc[1]), q2 = P(m.p2[0], m.p2[1]);
        const fs = clamp(9 + sx * 0.28, 9.5, 14);
        ctx.font = `italic 500 ${fs.toFixed(1)}px 'EB Garamond', Georgia, serif`;
        const tw = ctx.measureText(m.name).width;
        const box = [qMid[0] - tw * 0.45, qMid[1] - fs * 0.55, qMid[0] + tw * 0.45, qMid[1] + fs * 0.55];
        if (overlaps(box)) continue;
        placed.push(box);
        const ink = mixRgb([230, 224, 210], [82, 68, 54], inkT);
        const halo = mixRgb([16, 14, 18], [244, 237, 220], inkT);
        const fill = `rgba(${Math.round(ink[0])},${Math.round(ink[1])},${Math.round(ink[2])},${(vis * 0.72).toFixed(2)})`;
        const stroke = `rgba(${Math.round(halo[0])},${Math.round(halo[1])},${Math.round(halo[2])},${(vis * 0.55).toFixed(2)})`;
        if (q0 && qc && q2 && Math.hypot(q2[0] - q0[0], q2[1] - q0[1]) > tw * 0.65) {
          const s0 = q0[0] <= q2[0] ? q0 : q2, s2 = q0[0] <= q2[0] ? q2 : q0;
          this.drawCurvedText(ctx, m.name, s0, qc, s2, fs * 0.14, stroke, 2.2, fill, 0);
        } else {
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 2.2; ctx.strokeStyle = stroke; ctx.strokeText(m.name, qMid[0], qMid[1]);
          ctx.fillStyle = fill; ctx.fillText(m.name, qMid[0], qMid[1]);
        }
      }
    }

    if (v3 && v3.riverLabels && v3.riverLabels.length) {
      for (const rv of v3.riverLabels) {
        const qMid = P(rv.x, rv.y);
        if (!qMid || qMid[0] < -80 || qMid[0] > wr.width + 80 || qMid[1] < -30 || qMid[1] > wr.height + 30) continue;
        const sx = scaleAt(rv.x, rv.y);
        const vis = smoothstep(6.2, 10.5, sx);
        if (vis <= 0.04) continue;
        const q0 = P(rv.p0[0], rv.p0[1]), qc = P(rv.pc[0], rv.pc[1]), q2 = P(rv.p2[0], rv.p2[1]);
        const fs = clamp(8.5 + sx * 0.20, 9.2, 13);
        ctx.font = `italic 500 ${fs.toFixed(1)}px 'EB Garamond', Georgia, serif`;
        const tw = ctx.measureText(rv.name).width;
        const box = [qMid[0] - tw * 0.45, qMid[1] - fs * 0.55, qMid[0] + tw * 0.45, qMid[1] + fs * 0.55];
        if (overlaps(box)) continue;
        placed.push(box);
        const ink = mixRgb([155, 212, 236], [52, 92, 114], inkT);
        const halo = mixRgb([10, 18, 26], [244, 237, 220], inkT);
        const fill = `rgba(${Math.round(ink[0])},${Math.round(ink[1])},${Math.round(ink[2])},${(vis * 0.80).toFixed(2)})`;
        const stroke = `rgba(${Math.round(halo[0])},${Math.round(halo[1])},${Math.round(halo[2])},${(vis * 0.62).toFixed(2)})`;
        if (q0 && qc && q2 && Math.hypot(q2[0] - q0[0], q2[1] - q0[1]) > tw * 0.6) {
          const s0 = q0[0] <= q2[0] ? q0 : q2, s2 = q0[0] <= q2[0] ? q2 : q0;
          this.drawCurvedText(ctx, rv.name, s0, qc, s2, fs * 0.06, stroke, 2.2, fill, 0);
        } else {
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 2.2; ctx.strokeStyle = stroke; ctx.strokeText(rv.name, qMid[0], qMid[1]);
          ctx.fillStyle = fill; ctx.fillText(rv.name, qMid[0], qMid[1]);
        }
      }
    }

    // 5. Capital & major city names (Victoria 3 walnut-and-brass plaques in 3D relief, crisp ink in Paper Atlas).
    for (const m of capMarkers) {
      const vis = smoothstep(6.2, 9.6, m.sx);
      if (vis <= 0.04) continue;
      const cfs = clamp(9.4 + (m.sx - 6.2) * 0.18, 9.8, 13.4);
      ctx.font = `600 ${cfs.toFixed(1)}px Cinzel, 'EB Garamond', Georgia, serif`;
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0.4px';
      const tw = ctx.measureText(m.p.name).width;
      const box = [m.x + m.r + 3, m.y - cfs * 0.68 - 2, m.x + m.r + 18 + tw, m.y + cfs * 0.68 + 2];
      if (overlaps(box)) continue;
      placed.push(box);
      this.drawCityPlaque(ctx, m.x + m.r + 5, m.y, m.p.name, cfs, true, m.isPlayer, vis, paper);
    }
    for (const m of cityMarkers) {
      const vis = smoothstep(7.4, 11.2, m.sx);
      if (vis <= 0.04) continue;
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
      const cfs = clamp(8.8 + (m.sx - 7.4) * 0.16, 9.2, 12.6);
      ctx.font = `600 ${cfs.toFixed(1)}px 'EB Garamond', Georgia, serif`;
      const tw = ctx.measureText(m.p.name).width;
      const box = [m.x + m.r + 2, m.y - cfs * 0.65 - 2, m.x + m.r + 14 + tw, m.y + cfs * 0.65 + 2];
      if (overlaps(box)) continue;
      placed.push(box);
      this.drawCityPlaque(ctx, m.x + m.r + 4, m.y, m.p.name, cfs, false, false, vis, paper);
    }

    // 6. Zoom-revealed province names (smooth fade-in at regional/tactical zoom).
    if (v3 && paper < 0.55) {
      const pFade = smoothstep(0.55, 0.15, paper);
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0.3px';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const p of provs) {
        if (capSet.has(p.id)) continue;
        const q = P(p.lx + 0.5, p.ly + 0.5);
        if (!q || q[0] < 10 || q[0] > wr.width - 10 || q[1] < 10 || q[1] > wr.height - 10) continue;
        const sx = scaleAt(p.lx + 0.5, p.ly + 0.5);
        const vis = pFade * smoothstep(9.5, 14.0, sx);
        if (vis <= 0.04) continue;
        const pfs = clamp(8.8 + (sx - 9.5) * 0.22, 9.2, 12.8);
        ctx.font = `italic 500 ${pfs.toFixed(1)}px 'EB Garamond', Georgia, serif`;
        const tw = ctx.measureText(p.name).width;
        const box = [q[0] - tw / 2 - 4, q[1] - pfs * 0.6, q[0] + tw / 2 + 4, q[1] + pfs * 0.6];
        if (overlaps(box)) continue;
        placed.push(box);
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = `rgba(12, 12, 18, ${(vis * 0.66).toFixed(2)})`;
        ctx.strokeText(p.name, q[0], q[1]);
        ctx.fillStyle = `rgba(238, 230, 208, ${(vis * 0.84).toFixed(2)})`;
        ctx.fillText(p.name, q[0], q[1]);
      }
    }
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    this.drawMapPulses(ctx, game, P, !!v3, paper);
  }

  _reducedMotion() {
    if (typeof Settings !== 'undefined' && Settings.isReducedMotion && Settings.isReducedMotion()) return true;
    return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  // Classify non-combat game.log entries into subtle map-pulse visuals (combat pulses stay for Milestone 5).
  _classifyPulse(entry) {
    if (!entry || !entry.ids || !entry.ids.length) return null;
    const text = entry.text || '';
    if (entry.kind === 'election') return { tag: 'election', color: [96, 172, 244] };
    if (entry.kind === 'gov' && /proclaimed|coup|collapses|breaks away|abdicates|comes to power/i.test(text)) {
      return { tag: 'regime', color: [204, 102, 222] };
    }
    if (entry.kind === 'crisis') {
      return /bank|harvest|famine|crop|drought|credit/i.test(text)
        ? { tag: 'shock', color: [242, 162, 62] }
        : { tag: 'crisis', color: [232, 86, 74] };
    }
    if (entry.kind === 'econ' && /defaults|collapses|bankruptcies|cannot pay|gold parity|runs out of foreign/i.test(text)) {
      return { tag: 'econ', color: [242, 168, 66] };
    }
    return null;
  }

  syncPulses(game) {
    if (!game || !game.log) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (this._pulseGame !== game) {
      this._pulseGame = game;
      this._pulses = [];
      this._pulseSeen = new WeakSet();
      for (let i = 0; i < game.log.length; i++) this._pulseSeen.add(game.log[i]);
      return;
    }
    const reduced = this._reducedMotion();
    const start = Math.max(0, game.log.length - 40);
    for (let i = start; i < game.log.length; i++) {
      const entry = game.log[i];
      if (!entry || this._pulseSeen.has(entry)) continue;
      this._pulseSeen.add(entry);
      if (reduced) continue;
      const spec = this._classifyPulse(entry);
      if (!spec) continue;
      const cid = entry.ids[0];
      const nation = game.countries && game.countries[cid];
      if (!nation || !nation.alive || nation.capital == null) continue;
      if (this._pulses.some(q => q.cid === cid && q.tag === spec.tag && now - q.born < 600)) continue;
      this._pulses.push({ cid, color: spec.color, tag: spec.tag, born: now, dur: 2600 });
      if (this._pulses.length > 12) this._pulses.shift();
    }
    this._pulses = this._pulses.filter(q => now - q.born < q.dur);
  }

  hasActivePulses() {
    if (this._reducedMotion() || !this._pulses.length) return false;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this._pulses = this._pulses.filter(q => now - q.born < q.dur);
    return this._pulses.length > 0;
  }

  drawMapPulses(ctx, game, P, is3D, paper) {
    this.syncPulses(game);
    if (!this._pulses.length || this._reducedMotion() || !this.r || !this.r.world) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const provs = this.r.world.provinces;
    const wr = this.wrap.getBoundingClientRect();
    ctx.save();
    for (const pulse of this._pulses) {
      const u = clamp((now - pulse.born) / pulse.dur, 0, 1);
      if (u >= 1) continue;
      const nation = game.countries && game.countries[pulse.cid];
      const prov = nation && nation.alive ? provs[nation.capital] : null;
      if (!prov) continue;
      const pt = P(prov.lx + 0.5, prov.ly + 0.5);
      if (!pt || pt[0] < -40 || pt[0] > wr.width + 40 || pt[1] < -40 || pt[1] > wr.height + 40) continue;
      const rgb = paper > 0.5 ? mixRgb(pulse.color, [55, 36, 28], 0.25) : pulse.color;
      const r0 = Math.round(rgb[0]), g0 = Math.round(rgb[1]), b0 = Math.round(rgb[2]);
      // Primary expanding ring + trailing echo ring.
      for (let ring = 0; ring < 2; ring++) {
        const t = ring === 0 ? u : (u - 0.22) / 0.78;
        if (t <= 0 || t >= 1) continue;
        const ease = 1 - Math.pow(1 - t, 3);
        const rad = 5 + ease * (ring === 0 ? 28 : 22);
        const alpha = Math.sin(Math.min(1, t * 4.5) * Math.PI * 0.5) * Math.pow(1 - t, 1.45) * (ring === 0 ? 0.88 : 0.58);
        ctx.beginPath();
        ctx.arc(pt[0], pt[1], rad, 0, Math.PI * 2);
        ctx.lineWidth = (ring === 0 ? 2.4 : 1.6) * (1 - t * 0.35);
        ctx.strokeStyle = `rgba(${r0},${g0},${b0},${alpha.toFixed(3)})`;
        ctx.stroke();
      }
      // Brief soft flash at the capital epicenter.
      if (u < 0.35) {
        const fa = (1 - u / 0.35) * 0.42;
        ctx.beginPath();
        ctx.arc(pt[0], pt[1], 4 + u * 18, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${r0},${g0},${b0},${fa.toFixed(3)})`;
        ctx.fill();
      }
    }
    ctx.restore();
    // In 2D flat-map mode (no WebGL RAF loop), self-schedule animation frames while pulses are active.
    if (!is3D && this._pulses.length && !this._pulseRaf && typeof requestAnimationFrame === 'function') {
      this._pulseRaf = requestAnimationFrame(() => {
        this._pulseRaf = 0;
        if (typeof UI !== 'undefined' && UI.drawLabels) UI.drawLabels();
      });
    }
  }
}

function adminColor(p, game) {
  if (p.designation === 'sez') return [235, 190, 60];
  if (p.designation === 'autonomous') return [60, 190, 175];
  if (p.designation === 'colonial') return [150, 100, 60];
  if (p.core !== undefined && p.core !== p.owner) return [220, 130, 60];
  const c = game && game.countries[p.owner];
  if (c && c.federal && p.state != null) { const h = (p.state * 137.5) % 360; return hslToRgb(h, 35, 45); }
  return [90, 94, 108];
}

function electionColor(p, game) {
  const c = game && game.countries[p.owner], E = c && c.lastElection;
  if (!E || E.sham || !E.prov || !E.prov[p.id]) return [70, 72, 82];
  const party = c.parties.find(x => x.id === E.prov[p.id]);
  return party ? hexToRgb(party.color) : [70, 72, 82];
}

function peopleColor(p, game, key) {
  if (!p[key] || !game) return [90, 92, 100];
  const [k, v] = topShare(p[key]);
  const list = key === 'cult' ? game.cultures : game.faiths;
  const col = list && list[k] ? list[k].color : [120, 120, 120];
  return mixRgb([210, 205, 195], col, clamp(0.35 + v * 0.65, 0, 1));
}
