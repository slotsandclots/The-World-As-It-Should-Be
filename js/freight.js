'use strict';
// Real freight, step 1 (ROADMAP 14o, "Real freight: goods that travel"): lanes and distance, as accounting.
//
// Every bilateral trade flow (tradeflows.js) is given the way its goods physically go, from the seller's
// market (its capital) to the buyer's: overland by railway where the lines are built (railnet.js, the same
// network the map draws) and by road where they are not; or by sea, from a port the seller's goods can
// reach by land (its own, or a neighbour's for a landlocked nation) to a port near the buyer, over the
// water, through the straits and canals on the way. The way chosen is the cheapest to carry a ton.
// Each lane gets its distance, its days on the way and its cost of carriage per ton, by the era's ships,
// trains and roads; and the tons it carries, from what each good weighs for its value.
//
// Accounting only (step 1): nothing here is charged or delayed yet, the economy reads none of it, it draws
// no random numbers, and fingerprints are unchanged (a test checks). Step 2 charges the carriage into prices
// and holds goods in transit; until then the map's ships and trains (maplife.js) are these shipments,
// sailing the lanes worked out here with what they carry.
//
// game._freight = { m, year, level, lanes: [lane], straits: [{ id, name, v, t, share }], tot }   (monthly; tot.unrouted counts
//   the value of flows with no way to go, which the economy still trades: step 2 will stop them)
//   lane = { a, b, mode: 'sea'|'rail'|'road', km, days, perTon, t, v, cost, goods: { gi: tons }, pa, pb, ch: [ids], via: [names],
//            seaKm, landKm, railKm, roadKm }
//   t tons a month, v value a month (billions, at world prices), cost carriage a month (billions).
// Transient: rebuilt from the first month after a game is loaded. Routes over the world are cached per world.

const FREIGHT = {
  // A generated map's scale comes from its people: the game settles a land tile as densely on a generated map as on
  // the Earth maps (about 10,000 people a land tile on both), and the Earth maps put about 113 million people on
  // Earth's 149 million km² of land at their start. So a generated tile covers people-per-tile / this many km².
  EARTH_DENSITY: 0.76,   // people per km² of land on the Earth maps (measured December 2026)
  WIND: 1.25,            // a road winds this much longer than the straight line between two towns
  ROUGH: 1.5,            // and rough country makes it this much dearer and slower again, at its roughest
  PORTS: 3,              // ports weighed at each end of a sea lane (the cheapest to reach by land)
  OCEAN: 30,             // a port loads onto water joined to at least this many tiles (not a lake)
  NARROW: 2,             // a strait: water with land within this many tiles on two opposite sides
  STRAIT_MAX: 60,        // narrow water bigger than this is a sea of channels, not one strait
  ICE_N: 70, ICE_S: -62, // on Earth, the pack ice: no merchant lanes beyond these latitudes
  // The era's carriage, by year (interpolated). Rates are dollars a ton-kilometre at base prices; speeds are
  // kilometres a day under way; loads are tons a ship, a goods train and a road convoy carry.
  YEARS:     [1830,  1870,  1910,  1950,  1990],
  SEA_KMD:   [160,   300,   380,   450,   560],
  RAIL_KMD:  [200,   300,   350,   400,   500],
  ROAD_KMD:  [25,    30,    60,    250,   450],
  SEA_RATE:  [0.005, 0.0025, 0.0013, 0.0008, 0.0006],
  RAIL_RATE: [0.04,  0.02,  0.012, 0.009, 0.006],
  ROAD_RATE: [0.20,  0.18,  0.12,  0.04,  0.03],
  HOLD:      [400,   2000,  5000,  9000,  20000],
  TRAIN:     [150,   300,   600,   1200,  2500],
  CONVOY:    [40,    40,    60,    150,   300],
  // Loading or unloading at a port, by its level (1 a harbor, 2 a port, 3 a great port): days and dollars a ton.
  PORT_DAYS: [0, 4, 3, 2],
  PORT_FEE:  [0, 3, 2, 1.2],
  // What a ton of each good is worth at its base price, in dollars (about 1950): bulky goods weigh more for their value.
  PER_TON: { grain: 70, fish: 300, meat: 600, fiber: 400, timber: 35, coal: 15, iron: 12, oil: 20, cotton: 700, wool: 1200,
    salt: 15, sulfur: 25, stone: 5, lumber: 60, cloth: 2000, paper: 200, cement: 25, chemicals: 150, fertilizer: 50,
    explosives: 700, steel: 100, tools: 1500, fuel: 40, clothes: 4000, furniture: 800, consumer: 1500, luxuries: 15000,
    cannedFood: 400, fineClothes: 10000, smallArms: 3000, ammunition: 1500, artillery: 2500 },
  // Real straits on the Earth maps, [name, lon, lat], and canals, [name, lon, lat, lon, lat, km, year opened].
  EARTH_STRAITS: [['Strait of Gibraltar', -5.6, 36], ['Strait of Dover', 1.4, 51], ['the Bosporus', 29, 41.1], ['the Dardanelles', 26.4, 40.2],
    ['Strait of Malacca', 100.5, 3], ['Strait of Hormuz', 56.4, 26.5], ['Bab-el-Mandeb', 43.4, 12.6], ['the Danish straits', 11.5, 56],
    ['Taiwan Strait', 119.5, 24.5], ['Korea Strait', 129, 34.5], ['Florida Straits', -80.5, 24.3], ['Strait of Messina', 15.6, 38.2],
    ['Strait of Otranto', 19, 40.2], ['Sunda Strait', 105.8, -6], ['Bass Strait', 146, -39.5], ['Mozambique Channel', 41, -18],
    ['Strait of Magellan', -70.5, -53.3], ['Bering Strait', -169, 66], ['Palk Strait', 79.6, 9.9], ['Kerch Strait', 36.5, 45.3]],
  EARTH_CANALS: [['Suez Canal', 32.3, 31.3, 32.55, 29.95, 193, 1869], ['Panama Canal', -79.9, 9.35, -79.55, 8.95, 82, 1914],
    ['Kiel Canal', 9.15, 54.35, 10.15, 54.35, 98, 1895]],
};

// The era's value of one of the tables above, by year.
function freightEra(key, year) {
  const Y = FREIGHT.YEARS, v = FREIGHT[key];
  if (year <= Y[0]) return v[0];
  for (let i = 1; i < Y.length; i++) if (year <= Y[i]) { const u = (year - Y[i - 1]) / (Y[i] - Y[i - 1]); return v[i - 1] + (v[i] - v[i - 1]) * u; }
  return v[v.length - 1];
}

// Days in an average month: the shipments' timetables run in days of the calendar (time.js counts in months).
const FREIGHT_MONTH_DAYS = 365.25 / yearlyOf(1);

function freightYear(game) { return startYearOf(game) + yearsOf(game.month || 0); }

// Tons in one unit of each good (the economy counts goods in units worth their price in thousands of dollars).
let _freightTons = null;
function freightTonsPerUnit(gi) {
  if (!_freightTons) _freightTons = GOOD_KEYS.map(g => (GOODS[g].base * 1000) / (FREIGHT.PER_TON[g] || 500));
  return _freightTons[gi] || 1;
}

function freightIsEarth(game, world) {
  const m = (game && game.opts && game.opts.model) || world.model;
  return typeof worldKind === 'function' ? worldKind(m) === 'earth' : /^earth/.test(m || '');
}

// ------------------------------------------------------------------ the world's water, cached per world
const _freightWorlds = new WeakMap();

function freightWorld(game) {
  const world = game.world;
  let F = _freightWorlds.get(world);
  if (F) return F;
  const { W, H, land, provOf, provinces } = world, N = W * H;
  const earth = freightIsEarth(game, world);
  // Kilometres a tile: on Earth from the globe (narrower toward the poles); on a generated map from how many people
  // live on a land tile there, at the Earth maps' density (FREIGHT.EARTH_DENSITY).
  // The scale is set once, from the people when freight is first reckoned, and kept with the game (and its saves).
  let genKm = 0;
  if (!earth) {
    if (!(game.freightKm > 0)) {
      let lt = 0, pop = 0;
      for (let t = 0; t < N; t++) if (land[t]) lt++;
      for (const p of provinces) pop += p.pop || 0;
      game.freightKm = Math.round(Math.sqrt(Math.max(1, lt > 0 ? pop / lt : 1e4) / FREIGHT.EARTH_DENSITY));
    }
    genKm = game.freightKm;
  }
  const kmY = earth ? (EARTH_VIEW.latSpan * 111.2) / H : genKm;
  const kmXrow = new Float32Array(H);
  for (let y = 0; y < H; y++) {
    if (!earth) { kmXrow[y] = genKm; continue; }
    const lat = EARTH_VIEW.latTop - ((y + 0.5) / H) * EARTH_VIEW.latSpan;
    kmXrow[y] = Math.max(8, (40075 * Math.cos(lat * Math.PI / 180)) / W);
  }
  // The pack ice on Earth is no place for a merchant lane: it counts as shore.
  const ice = new Uint8Array(H);
  if (earth) for (let y = 0; y < H; y++) { const lat = EARTH_VIEW.latTop - ((y + 0.5) / H) * EARTH_VIEW.latSpan; ice[y] = lat > FREIGHT.ICE_N || lat < FREIGHT.ICE_S ? 1 : 0; }
  const isLand = t => !!land[t] || !!ice[(t / W) | 0];
  // Bodies of water, so a port loads onto the sea and not a lake.
  const comp = new Int32Array(N).fill(-1), compSize = [];
  for (let s = 0; s < N; s++) {
    if (isLand(s) || comp[s] >= 0) continue;
    const id = compSize.length, stack = [s];
    comp[s] = id;
    let n = 0;
    while (stack.length) {
      const t = stack.pop(); n++;
      const x = t % W, y = (t / W) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        let nx = x + dx; const ny = y + dy;
        if (ny < 0 || ny >= H) continue;
        if (nx < 0 || nx >= W) { if (!earth) continue; nx = (nx + W) % W; }
        const u = ny * W + nx;
        if (!isLand(u) && comp[u] < 0) { comp[u] = id; stack.push(u); }
      }
    }
    compSize.push(n);
  }
  // Each coastal province loads at the open water nearest its town.
  const portTile = new Int32Array(provinces.length).fill(-1);
  for (const p of provinces) {
    if (!p.coastal) continue;
    let best = -1, bd = Infinity, bestLake = -1, bdl = Infinity;
    const R = 14;
    for (let y = Math.max(0, p.ly - R); y <= Math.min(H - 1, p.ly + R); y++) for (let x = Math.max(0, p.lx - R); x <= Math.min(W - 1, p.lx + R); x++) {
      const t = y * W + x;
      if (isLand(t)) continue;
      // Water next to this province's own land.
      let touches = false;
      for (let k = 0; k < 4 && !touches; k++) {
        const nx = x + [1, -1, 0, 0][k], ny = y + [0, 0, 1, -1][k];
        if (nx >= 0 && ny >= 0 && nx < W && ny < H && provOf[ny * W + nx] === p.id) touches = true;
      }
      if (!touches) continue;
      const d = Math.hypot(x - p.lx, y - p.ly);
      if (compSize[comp[t]] >= FREIGHT.OCEAN) { if (d < bd) { bd = d; best = t; } } else if (d < bdl) { bdl = d; bestLake = t; }
    }
    portTile[p.id] = best >= 0 ? best : bestLake;
  }
  const straits = [];
  // Canals on Earth: a short cut between two waters, open from the year it was dug.
  const canals = [], named = [];
  // Two water tiles a canal would join, already joined within a few tiles: the map leaves the isthmus open.
  const F_sameWater = (a, b) => {
    if (comp[a] !== comp[b]) return false;
    // A short way by water (a few tiles longer than the straight line), searched in a small box.
    const ax = a % W, ay = (a / W) | 0, bx = b % W, by = (b / W) | 0, lim = Math.hypot(ax - bx, ay - by) + 4;
    const seen = new Map([[a, 0]]), queue = [a];
    while (queue.length) {
      const t = queue.shift(), d = seen.get(t);
      if (t === b) return true;
      if (d >= lim) continue;
      const x = t % W, y = (t / W) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const u = ny * W + nx;
        if (isLand(u) || seen.has(u)) continue;
        seen.set(u, d + 1); queue.push(u);
      }
    }
    return false;
  };
  if (earth) {
    const V = EARTH_VIEW;
    const tileOf = (lon, lat) => [((lon - V.lon0 + 720) % 360) / 360 * W, (V.latTop - lat) / V.latSpan * H];
    // The open water nearest a point, skipping water the other end already reaches by a short way.
    const nearWater = (fx, fy, other) => {
      const list = [];
      for (let y = Math.max(0, Math.floor(fy) - 6); y <= Math.min(H - 1, Math.floor(fy) + 6); y++) for (let x = Math.max(0, Math.floor(fx) - 6); x <= Math.min(W - 1, Math.floor(fx) + 6); x++) {
        const t = y * W + x;
        if (isLand(t) || compSize[comp[t]] < FREIGHT.OCEAN) continue;
        list.push([Math.hypot(x + 0.5 - fx, y + 0.5 - fy), t]);
      }
      list.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
      for (const [, t] of list) if (other == null || (t !== other && !F_sameWater(other, t))) return t;
      return -1;
    };
    for (const [name, lo1, la1, lo2, la2, km, year] of FREIGHT.EARTH_CANALS) {
      const [x1, y1] = tileOf(lo1, la1), [x2, y2] = tileOf(lo2, la2);
      const a = nearWater(x1, y1), b = a < 0 ? -1 : nearWater(x2, y2, a);
      // Where the map already has water through the isthmus, the canal is that water: it names the strait there.
      if (a >= 0 && b < 0) { named.push([name, (x1 + x2) / 2, (y1 + y2) / 2]); continue; }
      if (a < 0) continue;
      const id = straits.length;
      straits.push({ id, n: 0, x: (x1 + x2) / 2, y: (y1 + y2) / 2, name, canal: true });
      canals.push({ a, b, km, year, id, name });
    }
  }
  F = { world, W, H, N, earth, ice, named, kmY, kmXrow, comp, compSize, portTile, strait: null, straits, canals, sea: new Map(), seaKey: '' };
  _freightWorlds.set(world, F);
  return F;
}

// Straits: water with land close on two opposite sides, grouped; a group too big is a sea of channels.
// Worked out when the lanes are first routed (the map's drawing does not need them).
function freightStraits(F) {
  if (F.strait) return F.strait;
  const { W, H, N, earth, ice } = F, land = F.world.land, straits = F.straits;
  const isLand = t => !!land[t] || !!ice[(t / W) | 0];
  const narrow = new Uint8Array(N), R = FREIGHT.NARROW;
  const landAt = (x, y) => { if (y < 0 || y >= H) return false; if (x < 0 || x >= W) { if (!earth) return false; x = (x + W) % W; } return isLand(y * W + x); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (isLand(y * W + x)) continue;
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      let a = false, b = false;
      for (let k = 1; k <= R && !(a && b); k++) { if (!a && landAt(x + dx * k, y + dy * k)) a = true; if (!b && landAt(x - dx * k, y - dy * k)) b = true; }
      if (a && b) { narrow[y * W + x] = 1; break; }
    }
  }
  const strait = new Int32Array(N).fill(-1), canals = straits.splice(0);
  for (let s = 0; s < N; s++) {
    if (!narrow[s] || strait[s] >= 0) continue;
    const id = straits.length, stack = [s], tiles = [];
    strait[s] = id;
    while (stack.length) {
      const t = stack.pop(); tiles.push(t);
      const x = t % W, y = (t / W) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const u = ny * W + nx;
        if (narrow[u] && strait[u] < 0) { strait[u] = id; stack.push(u); }
      }
    }
    let sx = 0, sy = 0;
    for (const t of tiles) { sx += t % W; sy += (t / W) | 0; }
    straits.push({ id, n: tiles.length, x: sx / tiles.length + 0.5, y: sy / tiles.length + 0.5, name: '' });
    if (tiles.length > FREIGHT.STRAIT_MAX) for (const t of tiles) strait[t] = -2;
  }
  // The canals keep their ids after the straits.
  for (const c of canals) { const id = straits.length; c.id = id; straits.push(c); }
  for (const c of F.canals) c.id = straits.find(s => s.canal && s.name === c.name).id;
  F.strait = strait;
  return strait;
}

// A strait's name: the real one on Earth, else after the province whose coast it runs along.
function freightStraitName(game, F, s) {
  if (s.name) return s.name;
  const provs = game.world.provinces;
  if (F.earth) {
    const V = EARTH_VIEW;
    for (const [name, x, y] of F.named) if (Math.hypot(x - s.x, y - s.y) < 4 + Math.sqrt(s.n)) return (s.name = name);
    for (const [name, lon, lat] of FREIGHT.EARTH_STRAITS) {
      const x = ((lon - V.lon0 + 720) % 360) / 360 * F.W, y = (V.latTop - lat) / V.latSpan * F.H;
      if (Math.hypot(x - s.x, y - s.y) < 4 + Math.sqrt(s.n)) return (s.name = name);
    }
  }
  let best = null, bd = Infinity;
  for (const p of provs) {
    if (!p.coastal || !p.name) continue;
    const d = Math.hypot(p.lx + 0.5 - s.x, p.ly + 0.5 - s.y);
    if (d < bd) { bd = d; best = p; }
  }
  return (s.name = best ? best.name + ' Strait' : 'a strait');
}

// The canals open this year (their ids), as a key.
function freightCanalKey(F, year) { return F.canals.filter(c => year >= c.year).map(c => c.name).join(','); }

// The water at a coarser grain for routing the world's lanes (cells of C x C tiles; water where any tile is),
// so working out every port's lanes stays cheap on big maps. The ship's drawn course (freightSeaPath) keeps the fine tiles.
function freightCoarse(F) {
  if (F.coarse) return F.coarse;
  // Full resolution: a coarser grain joins seas across one-tile isthmuses (Panama, Kra).
  const C = 1, { W, H, earth } = F, land = F.world.land;
  const cW = Math.ceil(W / C), cH = Math.ceil(H / C), n = cW * cH;
  const fineStrait = freightStraits(F);
  const wet = new Uint8Array(n), strait = new Int32Array(n).fill(-1), kmX = new Float32Array(cH);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = y * W + x;
    if (land[t] || F.ice[y]) continue;
    const c = ((y / C) | 0) * cW + ((x / C) | 0);
    wet[c] = 1;
    const s = fineStrait[t];
    if (s >= 0 && strait[c] < 0) strait[c] = s;
  }
  for (let cy = 0; cy < cH; cy++) kmX[cy] = F.kmXrow[Math.min(H - 1, cy * C)] * C;
  const cellOf = t => (((t / W) | 0) / C | 0) * cW + (((t % W) / C) | 0);
  F.coarse = { C, cW, cH, n, wet, strait, kmX, kmY: F.kmY * C, earth, cellOf };
  return F.coarse;
}

// From one coastal province's port, the way over water to every other coastal province's port:
// Map(prov -> { km, ch: [strait ids crossed] }). Dijkstra over the water, cached per world and canals open.
function freightSeaFrom(F, srcProv, year, knownKey) {
  const key = knownKey != null ? knownKey : freightCanalKey(F, year);
  if (F.seaKey !== key) { F.sea.clear(); F.seaKey = key; }
  let R = F.sea.get(srcProv);
  if (R) return R;
  R = new Map();
  F.sea.set(srcProv, R);
  if (F.portTile[srcProv] < 0) return R;
  const G = freightCoarse(F), { cW, cH, n, wet, kmX, kmY, earth, cellOf } = G;
  const s = cellOf(F.portTile[srcProv]);
  const dist = new Float32Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n);
  const extra = new Map(), canalAt = new Map();
  for (const c of F.canals) if (year >= c.year) {
    const a = cellOf(c.a), b = cellOf(c.b);
    if (!extra.has(a)) extra.set(a, []); if (!extra.has(b)) extra.set(b, []);
    extra.get(a).push([b, c.km]); extra.get(b).push([a, c.km]);
    canalAt.set(a + ':' + b, c.id); canalAt.set(b + ':' + a, c.id);
  }
  // Every port's cell: the search stops once all of them are reached.
  // (only the ports on the same body of water can be reached, so only they are counted).
  if (!G.portCells) {
    G.portCells = new Uint8Array(n); G.portsIn = new Map();
    for (const p of F.world.provinces) {
      const t = F.portTile[p.id];
      if (t < 0) continue;
      const c = cellOf(t);
      if (G.portCells[c]) continue;
      G.portCells[c] = 1;
      G.portsIn.set(F.comp[t], (G.portsIn.get(F.comp[t]) || 0) + 1);
    }
  }
  // Canals join bodies of water: then every port may be reached.
  const hasCanals = extra.size > 0;
  let left = 0;
  if (hasCanals) for (const v of G.portsIn.values()) left += v;
  else left = G.portsIn.get(F.comp[F.portTile[srcProv]]) || 0;
  // Step lengths by row and direction, worked out once per world.
  if (!G.steps) {
    G.steps = new Float32Array(cH * 9);
    for (let y = 0; y < cH; y++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const ny = Math.max(0, Math.min(cH - 1, y + dy));
      G.steps[y * 9 + (dy + 1) * 3 + dx + 1] = Math.hypot(dx * (kmX[y] + kmX[ny]) / 2, dy * kmY);
    }
  }
  const steps = G.steps;
  let hasEx = null;
  if (hasCanals) { hasEx = new Uint8Array(n); for (const k of extra.keys()) hasEx[k] = 1; }
  const heap = new FreightHeap();
  dist[s] = 0; heap.push(0, s);
  while (heap.size && left > 0) {
    const t = heap.pop();
    if (done[t]) continue;
    done[t] = 1;
    if (G.portCells[t]) left--;
    const x = t % cW, y = (t / cW) | 0, d0 = dist[t], row = y * 9;
    for (let dy = -1; dy <= 1; dy++) {
      const ny = y + dy;
      if (ny < 0 || ny >= cH) continue;
      const nyW = ny * cW, rowDy = row + (dy + 1) * 3 + 1;
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        let nx = x + dx;
        if (nx < 0 || nx >= cW) { if (!earth) continue; nx = (nx + cW) % cW; }
        const u = nyW + nx;
        if (!wet[u] || done[u]) continue;
        // Water touching water at a corner is a strait (Bab-el-Mandeb, the Bosporus are one diagonal tile on Earth):
        // the map's seas are joined the same way.
        const nd = d0 + steps[rowDy + dx];
        if (nd < dist[u]) { dist[u] = nd; prev[u] = t; heap.push(nd, u); }
      }
    }
    if (hasEx && hasEx[t]) for (const [u, km] of extra.get(t)) { const nd = d0 + km; if (!done[u] && nd < dist[u]) { dist[u] = nd; prev[u] = t; heap.push(nd, u); } }
  }
  const hasCanalAt = canalAt.size > 0;
  for (const p of F.world.provinces) {
    if (F.portTile[p.id] < 0 || p.id === srcProv) continue;
    const t = cellOf(F.portTile[p.id]);
    if (!isFinite(dist[t])) continue;
    const ch = [];
    for (let u = t; u >= 0 && u !== s; u = prev[u]) {
      const v = prev[u];
      const id = hasCanalAt && v >= 0 && canalAt.has(u + ':' + v) ? canalAt.get(u + ':' + v) : G.strait[u];
      if (id >= 0 && !ch.includes(id)) ch.push(id);
    }
    R.set(p.id, { km: dist[t], ch });
  }
  return R;
}

class FreightHeap {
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

// ------------------------------------------------------------------ overland: railways and roads
// The links between neighbouring provinces this month: a railway where the network (railnet.js) lays a track,
// else a road. Map('a:b' -> { km, rail }), with the era's rates.
function freightLinks(game, F) {
  const net = typeof railNetwork === 'function' ? railNetwork(game) : { edges: [], sig: '' };
  const cache = F.links;
  if (cache && cache.net === net) return cache;
  const provs = game.world.provinces;
  const railKm = new Map();
  for (const e of net.edges) {
    let km = 0;
    for (let i = 1; i < e.pts.length; i++) {
      const [x0, y0] = e.pts[i - 1], [x1, y1] = e.pts[i];
      const kx = F.kmXrow[Math.max(0, Math.min(F.H - 1, Math.floor((y0 + y1) / 2)))];
      km += Math.hypot((x1 - x0) * kx, (y1 - y0) * F.kmY);
    }
    railKm.set(e.a + ':' + e.b, km); railKm.set(e.b + ':' + e.a, km);
  }
  const roadKm = (a, b) => {
    const kx = F.kmXrow[Math.max(0, Math.min(F.H - 1, Math.floor((a.ly + b.ly) / 2)))];
    return Math.hypot((a.lx - b.lx) * kx, (a.ly - b.ly) * F.kmY) * FREIGHT.WIND;
  };
  const adj = new Array(provs.length);
  for (const p of provs) {
    const list = [];
    for (const q of p.neighbors || []) {
      const o = provs[q];
      if (!o || (typeof isSeaLink === 'function' && isSeaLink(game, p.id, q))) continue;
      const rk = railKm.get(p.id + ':' + q);
      if (rk != null) list.push(q, rk, 1);
      else list.push(q, roadKm(p, o) * (1 + FREIGHT.ROUGH * Math.max(0, Math.min(1, ((p.rough || 0) + (o.rough || 0)) / 2))), 0);
    }
    adj[p.id] = list;
  }
  F.links = { net, adj };
  return F.links;
}

// From one province, the cheapest way overland to every province: { cost (dollars a ton at base), days, km, railKm, prev, mode }.
function freightLandTree(game, F, from, era, knownLinks) {
  const provs = game.world.provinces, n = provs.length;
  const { adj } = knownLinks || freightLinks(game, F);
  const cost = new Float64Array(n).fill(Infinity), days = new Float64Array(n), km = new Float64Array(n), rkm = new Float64Array(n);
  const prev = new Int32Array(n).fill(-1), viaRail = new Uint8Array(n), done = new Uint8Array(n);
  const heap = new FreightHeap();
  const railRate = era.railRate, roadRate = era.roadRate, railKmd = era.railKmd, roadKmd = era.roadKmd;
  cost[from] = 0; heap.push(0, from);
  while (heap.size) {
    const u = heap.pop();
    if (done[u]) continue;
    done[u] = 1;
    const list = adj[u];
    if (!list) continue;
    const cu = cost[u], du = days[u], ku = km[u], rku = rkm[u];
    for (let i = 0; i < list.length; i += 3) {
      const v = list[i];
      if (done[v]) continue;
      const k = list[i + 1], rail = list[i + 2];
      const c = cu + k * (rail ? railRate : roadRate);
      if (c < cost[v]) {
        cost[v] = c; prev[v] = u; viaRail[v] = rail;
        days[v] = du + k / (rail ? railKmd : roadKmd);
        km[v] = ku + k; rkm[v] = rku + (rail ? k : 0);
        heap.push(c, v);
      }
    }
  }
  return { from, cost, days, km, rkm, prev, viaRail };
}

// The era's carriage this year.
function freightEraNow(year) {
  return {
    seaKmd: freightEra('SEA_KMD', year), railKmd: freightEra('RAIL_KMD', year), roadKmd: freightEra('ROAD_KMD', year),
    seaRate: freightEra('SEA_RATE', year), railRate: freightEra('RAIL_RATE', year), roadRate: freightEra('ROAD_RATE', year),
    hold: freightEra('HOLD', year), train: freightEra('TRAIN', year), convoy: freightEra('CONVOY', year),
  };
}

// A nation's market: its capital (regional markets, 14n, will give it several).
function freightHub(game, c) {
  const provs = game.world.provinces;
  const p = provs[c.capital];
  if (p && p.owner === c.id) return p.id;
  let best = null;
  for (const q of c._provs || provs) if (q.owner === c.id && (!best || (q.pop || 0) > (best.pop || 0))) best = q;
  return best ? best.id : -1;
}

// The world price level (world prices against base, weighted by base), to turn base-dollar rates into today's money.
function freightPriceLevel(game) {
  const W = game.worldMarket;
  if (!W || !W.prices) return 1;
  let a = 0, b = 0;
  for (const g of GOOD_KEYS) { const base = GOODS[g].base; a += (W.prices[g] || base); b += base; }
  return b > 0 ? a / b : 1;
}

// The cheapest way for a ton from province `ha` (tree A) to province `hb` (tree B): overland, or by sea between
// the ports each end reaches cheapest. Returns a lane's route fields, or null.
function freightRoute(game, F, A, B, hb, era, year, portsOf, canalKey) {
  const provs = game.world.provinces;
  let best = null;
  if (isFinite(A.cost[hb])) {
    const railKm = A.rkm[hb], km = A.km[hb];
    best = { mode: railKm >= km / 2 ? 'rail' : 'road', km, days: A.days[hb], perTon: A.cost[hb], pa: -1, pb: -1, ch: [], seaKm: 0, landKm: km, railKm, roadKm: km - railKm };
  }
  const PA = portsOf(A), PB = portsOf(B);
  const key = canalKey != null ? canalKey : freightCanalKey(F, year);
  for (let i = 0; i < PA.length; i++) {
    const pa = PA[i], la = provs[pa].port, costA = A.cost[pa] + FREIGHT.PORT_FEE[la];
    if (best && costA >= best.perTon) continue;
    let seaMap = null;
    for (let j = 0; j < PB.length; j++) {
      const pb = PB[j];
      if (pa === pb) continue;
      const lb = provs[pb].port, landFee = costA + B.cost[pb] + FREIGHT.PORT_FEE[lb];
      // Overland to and from the ports alone already dearer than the best way found: no need to look at the sea.
      if (best && landFee >= best.perTon) continue;
      // Always from the seller's port, whatever is cached already, so the result never depends on what was worked out before.
      if (!seaMap) seaMap = freightSeaFrom(F, pa, year, key);
      const s = seaMap.get(pb);
      if (!s) continue;
      const perTon = landFee + s.km * era.seaRate;
      if (best && perTon >= best.perTon) continue;
      const landKm = A.km[pa] + B.km[pb], railKm = A.rkm[pa] + B.rkm[pb];
      best = { mode: 'sea', km: landKm + s.km, days: A.days[pa] + B.days[pb] + FREIGHT.PORT_DAYS[la] + FREIGHT.PORT_DAYS[lb] + s.km / era.seaKmd,
        perTon, pa, pb, ch: s.ch, seaKm: s.km, landKm, railKm, roadKm: landKm - railKm };
    }
  }
  return best;
}

// The ports a market weighs for its sea trade: the few cheapest to reach overland (its own or a neighbour's), and the
// cheapest on each of its coasts (each body of water, and each quarter of the compass from the market), so a nation with
// two coasts ships from the one facing its partner: the lane takes whichever pair of ports is cheapest end to end.
function freightPorts(game, F, tree) {
  const provs = game.world.provinces, list = [], hub = provs[tree.from];
  for (const p of provs) {
    if (!(p.port > 0) || p.owner < 0 || F.portTile[p.id] < 0 || !isFinite(tree.cost[p.id])) continue;
    list.push([tree.cost[p.id] + FREIGHT.PORT_FEE[p.port], p.id]);
  }
  list.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  const out = list.slice(0, FREIGHT.PORTS).map(x => x[1]), coasts = new Set();
  for (const [, id] of list) {
    const p = provs[id], t = F.portTile[id];
    const quarter = Math.round(Math.atan2(p.ly - hub.ly, p.lx - hub.lx) / (Math.PI / 2)) & 3;
    const k = F.comp[t] + ':' + quarter;
    if (coasts.has(k)) continue;
    coasts.add(k);
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

// ------------------------------------------------------------------ the month's freight
function tickFreight(game) {
  const T = game._flowAvg;
  if (!T || !game.world || !game.world.land) return;
  const F = freightWorld(game), year = freightYear(game), era = freightEraNow(year), level = freightPriceLevel(game);
  const canalKey = freightCanalKey(F, year);
  if (F.seaKey !== canalKey) { F.sea.clear(); F.seaKey = canalKey; }
  const links = freightLinks(game, F);
  // Each direction of each pair: tons, value and the goods carried.
  const pairs = new Map();
  for (const k in T) {
    const e = T[k];
    const i1 = k.indexOf(':'), i2 = k.indexOf(':', i1 + 1);
    const a = +k.slice(0, i1), b = +k.slice(i1 + 1, i2), gi = +k.slice(i2 + 1);
    const tons = e[0] * freightTonsPerUnit(gi);
    if (!(tons > 0)) continue;
    const pk = a * 4096 + b;
    let P = pairs.get(pk);
    if (!P) { P = { a, b, t: 0, v: 0, goods: {} }; pairs.set(pk, P); }
    P.t += tons; P.v += e[1]; P.goods[gi] = (P.goods[gi] || 0) + tons;
  }
  const trees = new Map(), ports = new Map();
  const treeOf = id => {
    if (trees.has(id)) return trees.get(id);
    const c = game.countries[id], h = c && c.alive ? freightHub(game, c) : -1;
    const t = h >= 0 ? freightLandTree(game, F, h, era, links) : null;
    trees.set(id, t);
    return t;
  };
  const portsOf = tree => { if (!ports.has(tree.from)) ports.set(tree.from, freightPorts(game, F, tree)); return ports.get(tree.from); };
  // Nations that share a border (read here, not from the game's neighbour cache, which this must not fill).
  const near = new Set(), provs = game.world.provinces;
  for (const p of provs) if (p.owner >= 0) for (const q of p.neighbors || []) { const o = provs[q] && provs[q].owner; if (o >= 0 && o !== p.owner) near.add(p.owner * 4096 + o); }
  const lanes = [], byStrait = new Map(), routeCache = new Map();
  const tot = { t: 0, v: 0, cost: 0, tkm: 0, sea: 0, rail: 0, road: 0, days: 0, near: 0, unrouted: 0, unroutedT: 0, unroutedPairs: 0 };
  for (const P of pairs.values()) {
    const lo = P.a < P.b ? P.a : P.b, hi = P.a < P.b ? P.b : P.a, rk = lo * 4096 + hi;
    let r = routeCache.get(rk);
    if (r === undefined) {
      const A = treeOf(lo), B = treeOf(hi);
      r = A && B ? freightRoute(game, F, A, B, B.from, era, year, portsOf, canalKey) : null;
      routeCache.set(rk, r);
    }
    if (r && P.a !== lo) {
      // Routes are worked out once per pair, from the lower id's side, and reversed for the return direction. Where
      // two ways by sea are equally long, the reversed one may name different straits than a route from this seller
      // would (the strait shares and the drawn ships only; the economy never reads freight).
      r = { mode: r.mode, km: r.km, days: r.days, perTon: r.perTon, pa: r.pb, pb: r.pa, ch: r.ch.length > 1 ? r.ch.slice().reverse() : r.ch, seaKm: r.seaKm, landKm: r.landKm, railKm: r.railKm, roadKm: r.roadKm };
    }
    // A flow with no way to go (no land route and no port either side reaches) is counted, not drawn.
    if (!r) { tot.unrouted += P.v; tot.unroutedT += P.t; tot.unroutedPairs++; continue; }
    const cost = (P.t * r.perTon * level) / 1e9;
    const lane = Object.assign({ a: P.a, b: P.b, t: P.t, v: P.v, cost, goods: P.goods }, r);
    lane.via = [];
    lanes.push(lane);
    tot.t += P.t; tot.v += P.v; tot.cost += cost; tot.tkm += P.t * r.km; tot[r.mode] += P.v; tot.days += P.v * r.days;
    if (near.has(P.a * 4096 + P.b)) tot.near += P.v;
    // By name: two stretches of narrow water may be one strait (the Bosporus and its approaches).
    if (r.ch.length) {
      const named = new Set();
      for (const id of r.ch) {
        const S = F.straits[id], name = freightStraitName(game, F, S);
        if (named.has(name)) continue;
        named.add(name); lane.via.push(name);
        let s = byStrait.get(name);
        if (!s) { s = { id, name, canal: !!S.canal, x: S.x, y: S.y, v: 0, t: 0 }; byStrait.set(name, s); }
        s.v += P.v; s.t += P.t;
      }
    }
  }
  lanes.sort((x, y) => y.t - x.t || x.a - y.a || x.b - y.b);
  const straits = [];
  for (const s of byStrait.values()) straits.push(Object.assign(s, { share: tot.v > 0 ? s.v / tot.v : 0 }));
  straits.sort((x, y) => y.v - x.v || x.id - y.id);
  if (tot.v > 0) tot.days /= tot.v;
  game._freight = { m: game.month, year, level, era, lanes, straits, tot };
}

// ------------------------------------------------------------------ for the interface
// The lane carrying a's goods to b this month, or null.
function freightLane(game, a, b) {
  const Fr = game._freight;
  if (!Fr) return null;
  for (const L of Fr.lanes) if (L.a === a && L.b === b) return L;
  return null;
}

// The way a lane's goods go, as legs over the map: [{ mode: 'rail'|'road'|'sea', pts: [[x, y], ...] (tile units), km, days }].
// Overland legs follow the railway's own track where there is one (the one the map draws) and the surveyor's way
// between towns where there is a road; the sea leg sails from port to port. Worked out on demand (the map's
// drawing), cached per world, month and lane.
function freightLegs(game, lane) {
  const F = freightWorld(game), Fr = game._freight;
  if (!Fr || !lane) return null;
  const key = Fr.m + ':' + lane.a + ':' + lane.b + ':' + lane.mode + ':' + lane.pa + ':' + lane.pb + ':' + (F.links && F.links.net.sig);
  F.legs = F.legs || new Map();
  if (F.legsMonth !== Fr.m) { F.legs.clear(); F.legsMonth = Fr.m; F.trees = new Map(); }
  if (F.legs.has(key)) return F.legs.get(key);
  const era = Fr.era, provs = game.world.provinces;
  const treeOf = id => {
    if (F.trees.has(id)) return F.trees.get(id);
    const c = game.countries[id], h = c ? freightHub(game, c) : -1;
    const t = h >= 0 ? freightLandTree(game, F, h, era) : null;
    F.trees.set(id, t);
    return t;
  };
  const A = treeOf(lane.a), B = treeOf(lane.b);
  if (!A || !B) { F.legs.set(key, null); return null; }
  const { adj } = freightLinks(game, F);
  const net = F.links.net;
  const trackOf = (u, v) => {
    for (const e of net.edges) {
      if (e.a === u && e.b === v) return e.pts;
      if (e.a === v && e.b === u) return e.pts.slice().reverse();
    }
    return null;
  };
  // The provinces on the way from a tree's root to `to`, in order.
  const chain = (tree, to) => { const out = []; for (let u = to; u >= 0; u = tree.prev[u]) { out.push(u); if (u === tree.from) break; } return out.reverse(); };
  const overland = (ids, legs) => {
    for (let i = 1; i < ids.length; i++) {
      // Each province's links are a flat list: neighbour, km, rail (1) or road (0), in threes.
      const u = ids[i - 1], v = ids[i], L = adj[u] || [];
      let j = 0;
      while (j < L.length && L[j] !== v) j += 3;
      if (j >= L.length) continue;
      const link = [v, L[j + 1], L[j + 2]], rail = !!link[2];
      let pts = rail ? trackOf(u, v) : null;
      if (!pts) { const t = typeof railTrack === 'function' ? railTrack(game.world, u, v) : null; pts = t ? t.pts : [[provs[u].lx + 0.5, provs[u].ly + 0.5], [provs[v].lx + 0.5, provs[v].ly + 0.5]]; }
      const mode = rail ? 'rail' : 'road', km = link[1];
      const last = legs[legs.length - 1];
      if (last && last.mode === mode) { last.pts = last.pts.concat(pts.slice(1)); last.km += km; last.days += km / (rail ? era.railKmd : era.roadKmd); }
      else legs.push({ mode, pts: pts.slice(), km, days: km / (rail ? era.railKmd : era.roadKmd) });
    }
  };
  const legs = [];
  if (lane.mode !== 'sea') overland(chain(A, B.from), legs);
  else {
    overland(chain(A, lane.pa), legs);
    const sea = freightSeaPath(F, lane.pa, lane.pb, Fr.year);
    if (!sea) { F.legs.set(key, null); return null; }
    const pa = provs[lane.pa], pb = provs[lane.pb];
    // Loading and unloading: the ship lies at the quay, a little off the town, while its cargo comes aboard or ashore.
    const near = (p, q) => [p[0] + (q[0] - p[0]) * 0.12, p[1] + (q[1] - p[1]) * 0.12];
    const s0 = sea[0], s1 = sea[Math.min(1, sea.length - 1)], e0 = sea[sea.length - 1], e1 = sea[Math.max(0, sea.length - 2)];
    // From the port town down to the quay and back up from it, by its railway or its road.
    const dock = (p, q, from) => {
      const kx = F.kmXrow[Math.max(0, Math.min(F.H - 1, Math.floor(p.ly)))], km = Math.hypot((q[0] - p.lx - 0.5) * kx, (q[1] - p.ly - 0.5) * F.kmY);
      const rail = (p.rail || 0) > 0, town = [p.lx + 0.5, p.ly + 0.5];
      return { mode: rail ? 'rail' : 'road', pts: from ? [town, q] : [q, town], km, days: km / (rail ? era.railKmd : era.roadKmd), dock: true };
    };
    const addLeg = leg => { const last = legs[legs.length - 1]; if (last && last.mode === leg.mode && !last.at) { last.pts = last.pts.concat(leg.pts.slice(1)); last.km += leg.km; last.days += leg.days; } else legs.push(leg); };
    addLeg(dock(pa, s0, true));
    legs.push({ mode: 'port', pts: [s0, near(s0, s1)], km: 0, days: FREIGHT.PORT_DAYS[pa.port || 1], at: pa.id });
    legs.push({ mode: 'sea', pts: [near(s0, s1)].concat(sea.slice(1, -1), [near(e0, e1)]), km: lane.seaKm, days: lane.seaKm / era.seaKmd });
    legs.push({ mode: 'port', pts: [near(e0, e1), e0], km: 0, days: FREIGHT.PORT_DAYS[pb.port || 1], at: pb.id });
    legs.push(dock(pb, e0, false));
    const back = chain(B, lane.pb).reverse();
    overland(back, legs);
  }
  F.legs.set(key, legs);
  return legs;
}

// The ship's course between two ports, in tile units (x unwrapped across the Earth map's edge), smoothed. A* over water.
function freightSeaPath(F, pa, pb, year) {
  F.paths = F.paths || new Map();
  const key = pa + ':' + pb + ':' + freightCanalKey(F, year);
  if (F.paths.has(key)) return F.paths.get(key);
  const s = F.portTile[pa], g = F.portTile[pb];
  if (s < 0 || g < 0) { F.paths.set(key, null); return null; }
  const { W, H, N, kmY, kmXrow, earth, ice } = F, wl = F.world.land;
  const blocked = t => wl[t] || ice[(t / W) | 0];
  const dist = new Float32Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N);
  const extra = new Map();
  for (const c of F.canals) if (year >= c.year) {
    if (!extra.has(c.a)) extra.set(c.a, []); if (!extra.has(c.b)) extra.set(c.b, []);
    extra.get(c.a).push([c.b, c.km]); extra.get(c.b).push([c.a, c.km]);
  }
  const gx = g % W, gy = (g / W) | 0, kmin = Math.min(...kmXrow);
  const hfun = t => {
    let dx = Math.abs((t % W) - gx); if (earth) dx = Math.min(dx, W - dx);
    return Math.hypot(dx * kmin, (((t / W) | 0) - gy) * kmY) * (extra.size ? 0 : 1);
  };
  const heap = new FreightHeap();
  dist[s] = 0; heap.push(hfun(s), s);
  while (heap.size) {
    const t = heap.pop();
    if (t === g) break;
    if (done[t]) continue;
    done[t] = 1;
    const x = t % W, y = (t / W) | 0, d0 = dist[t], kx = kmXrow[y];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      let nx = x + dx; const ny = y + dy;
      if (ny < 0 || ny >= H) continue;
      if (nx < 0 || nx >= W) { if (!earth) continue; nx = (nx + W) % W; }
      const u = ny * W + nx;
      if (blocked(u) || done[u]) continue;
      const nd = d0 + Math.hypot(dx * (kx + kmXrow[ny]) / 2, dy * kmY);
      if (nd < dist[u]) { dist[u] = nd; prev[u] = t; heap.push(nd + hfun(u), u); }
    }
    const ex = extra.get(t);
    if (ex) for (const [u, km] of ex) { const nd = d0 + km; if (!done[u] && nd < dist[u]) { dist[u] = nd; prev[u] = t; heap.push(nd + hfun(u), u); } }
  }
  if (!isFinite(dist[g])) { F.paths.set(key, null); return null; }
  const raw = [];
  for (let t = g; t >= 0; t = prev[t]) { raw.push([(t % W) + 0.5, ((t / W) | 0) + 0.5]); if (t === s) break; }
  raw.reverse();
  // Unwrap across the Earth map's edge, so the course is one continuous line.
  for (let i = 1; i < raw.length; i++) {
    while (raw[i][0] - raw[i - 1][0] > W / 2) raw[i][0] -= W;
    while (raw[i - 1][0] - raw[i][0] > W / 2) raw[i][0] += W;
  }
  let pts = raw.filter((p, i) => i % 2 === 0 || i === raw.length - 1);
  for (let pass = 0; pass < 2 && pts.length > 2; pass++) {
    const out = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1];
      // A canal is a straight cut: keep it.
      if (Math.hypot(q[0] - p[0], q[1] - p[1]) > 3) { out.push(q); continue; }
      out.push([p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25], [p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]);
    }
    out.push(pts[pts.length - 1]);
    pts = out;
  }
  F.paths.set(key, pts);
  return pts;
}

// What one shipment on a lane carries: by sea a ship's hold, by rail a goods train, by road a convoy.
// Returns { kind, tons, n (shipments a month), cargo: [[gi, tons], ...] biggest first }.
function freightShipment(game, lane) {
  const era = game._freight ? game._freight.era : freightEraNow(freightYear(game));
  const kind = lane.mode === 'sea' ? 'ship' : lane.mode === 'rail' ? 'train' : 'convoy';
  const cap = kind === 'ship' ? era.hold : kind === 'train' ? era.train : era.convoy;
  const n = Math.max(1, Math.ceil(lane.t / cap));
  const tons = lane.t / n;
  const cargo = Object.entries(lane.goods).map(([gi, t]) => [+gi, t / n]).sort((x, y) => y[1] - x[1]);
  return { kind, tons, n, cap, cargo };
}

// One nation's freight: the lanes that carry its exports and imports (the most tons first), the straits and canals
// its trade passes (share of its trade's value), and its carriage against the value carried.
function freightOf(game, id) {
  const Fr = game._freight;
  const r = { out: [], in: [], straits: [], cost: 0, v: 0, days: 0 };
  if (!Fr) return r;
  const by = new Map();
  for (const L of Fr.lanes) {
    if (L.a !== id && L.b !== id) continue;
    (L.a === id ? r.out : r.in).push(L);
    r.cost += L.cost; r.v += L.v; r.days += L.days * L.v;
    for (const name of L.via || []) by.set(name, (by.get(name) || 0) + L.v);
  }
  if (r.v > 0) r.days /= r.v;
  r.straits = [...by.entries()].map(([name, v]) => ({ name, share: r.v > 0 ? v / r.v : 0 })).sort((a, b) => b.share - a.share);
  return r;
}
