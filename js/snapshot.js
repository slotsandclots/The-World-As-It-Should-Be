'use strict';
// The game as a copy the page can read (ROADMAP 16c, "The simulation in a background thread").
//
// snapshotGame(game) turns the game's moving state into plain data that postMessage can carry
// (a structured clone): no functions (the random generator travels as its state), and no
// references into the world. The page's renderer, 3D map and windows hold on to the world and
// its province objects, so a province reached from anywhere else in the game (a nation's
// _provs, a front, an occupation) is sent as a hole: the copied object, the key and the
// province's id, which applySnapshot fills with the page's own province. A structured clone
// keeps one object shared where the game shares it (a character who leads a movement and a
// party), so the holes point into the same copied tree.
//
// applySnapshot(target, snap) writes a snapshot into a game in place: the same game object, the
// same world and province objects, new numbers. Everything else in the game is replaced.
//
// worldStatic(game) and worldFromStatic(s) carry the world that never changes after generation
// (heightmap, tiles, province shapes and neighbors), sent once when a game starts or loads.
//
// Nothing here changes the game it reads; the tests check that a copy made this way gives the
// same fingerprint as the original and steps on to the same game.

const SNAPSHOT_VERSION = 1;
// Province fields fixed at generation: sent with the world, not with every snapshot.
const PROV_STATIC = { id: 1, tiles: 1, coastal: 1, lx: 1, ly: 1, neighbors: 1, rough: 1 };
// Game keys that do not travel in a snapshot: the world (sent once) and the random generator (its state does).
const GAME_SKIP = { world: 1, rng: 1 };
// Caches worked out from the world alone, the same on the page and in the worker: kept on the page when a
// snapshot (from a worker that has not needed them yet) lacks them.
const SNAPSHOT_KEEP = { _provSpacing: 1 };
// This month's worked-out answers (the great powers, a nation's standing against them, the world's exports of a
// good): the page's screens work them out again whenever they are shown, the worker only when its own step asks,
// so the two can hold them for different months while the game itself is the same. Not part of the page's hash.
const MONTH_CACHES = { _gp: 1, _gpMonth: 1, _jgp: 1, _jgpMonth: 1, _jgpS: 1, _jx: 1, _jxMonth: 1 };
// The game's private random streams (families, firms, regime bids, removals, great-power crises, households: houses.js,
// firms.js, regimebid.js, removal.js, greatcrises.js, households.js): hidden generators on the game object, which a copy of the game does not carry. A snapshot takes
// their states along, as it does the main generator's, so the page's copy draws what the worker's game draws
// (a command's answer on the page, a save made from the page).
const GAME_STREAMS = ['_kinRng', '_firmRng', '_bidRng', '_removalRng', '_crisisRng', '_homeRng', '_crackRng', '_wantRng'];
function streamStates(game) {
  const o = {};
  for (const k of GAME_STREAMS) if (game[k]) o[k] = game[k].getState();
  return o;
}

function isTypedArray(v) { return ArrayBuffer.isView(v) && !(v instanceof DataView); }
// Sets and Maps by their tag, so a copy made in another realm (a test's structured clone) is still seen as one.
function isSetLike(v) { return Object.prototype.toString.call(v) === '[object Set]'; }
function isMapLike(v) { return Object.prototype.toString.call(v) === '[object Map]'; }

// Copy a value into plain data. Provinces, the world and the game itself become holes.
// opts.dropCaches: leave out keys that start with "_" (transient caches), to measure how much they weigh.
function snapshotCopier(game, holes, opts) {
  const provIndex = new Map();
  for (const p of game.world.provinces) provIndex.set(p, p.id);
  const done = new Map();
  const drop = !!(opts && opts.dropCaches);
  const ref = (container, key, kind, id) => {
    // A province (or the world) held in a Set or a Map has no key to fill on the page: refuse it rather than lose it.
    if (!container) throw new Error('snapshotGame: a province or the world is held in a Set or Map; keep ids there instead');
    holes.push([container, key, kind, id]);
  };
  const copy = (v, container, key) => {
    if (v === null || typeof v !== 'object') return typeof v === 'function' ? undefined : v;
    if (provIndex.has(v)) { ref(container, key, 'p', provIndex.get(v)); return null; }
    if (v === game.world) { ref(container, key, 'w', 0); return null; }
    if (v === game) { ref(container, key, 'g', 0); return null; }
    if (v === game.world.provinces) { ref(container, key, 'P', 0); return null; }
    const seen = done.get(v);
    if (seen !== undefined) return seen;
    if (isTypedArray(v)) { const t = v.slice(); done.set(v, t); return t; }
    if (Array.isArray(v)) {
      const a = new Array(v.length);
      done.set(v, a);
      for (let i = 0; i < v.length; i++) a[i] = copy(v[i], a, i);
      return a;
    }
    if (isSetLike(v)) { const s = new Set(); done.set(v, s); for (const x of v) s.add(copy(x, null, null)); return s; }
    if (isMapLike(v)) { const m = new Map(); done.set(v, m); for (const [k, x] of v) m.set(k, copy(x, null, null)); return m; }
    const o = {};
    done.set(v, o);
    const keys = Object.keys(v);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (drop && k.charCodeAt(0) === 95) continue;
      const x = v[k];
      if (typeof x === 'function') continue;
      o[k] = copy(x, o, k);
    }
    return o;
  };
  return copy;
}

function snapshotGame(game, opts) {
  const holes = [];
  const copy = snapshotCopier(game, holes, opts);
  const g = {};
  for (const k in game) {
    if (!Object.prototype.hasOwnProperty.call(game, k) || GAME_SKIP[k]) continue;
    if (opts && opts.dropCaches && k.charCodeAt(0) === 95) continue;
    if (typeof game[k] === 'function') continue;
    g[k] = copy(game[k], g, k);
  }
  const provs = game.world.provinces.map(p => {
    const o = {};
    for (const k in p) {
      if (PROV_STATIC[k] || !Object.prototype.hasOwnProperty.call(p, k)) continue;
      if (opts && opts.dropCaches && k.charCodeAt(0) === 95) continue;
      if (typeof p[k] === 'function') continue;
      o[k] = copy(p[k], o, k);
    }
    return o;
  });
  // opts.extra: other objects to carry with the game, references into it kept (the page's command handles).
  const extra = opts && opts.extra ? copy(opts.extra, null, null) : undefined;
  return { v: SNAPSHOT_VERSION, rng: game.rng.getState(), streams: streamStates(game), game: g, provs, holes, extra };
}

// Write a snapshot into a game in place. The target keeps its world and province objects.
// A snapshot is used once: the target takes over its objects (each postMessage delivers a fresh clone).
function applySnapshot(target, snap) {
  if (!snap || snap.v !== SNAPSHOT_VERSION) throw new Error('Snapshot from another version of the game');
  const world = target.world, provinces = world.provinces;
  if (provinces.length !== snap.provs.length) throw new Error('Snapshot is for another world');
  // References back into the world, filled with the page's own objects first, so that a key of the
  // game or of a province pointing straight at a province is copied with its hole filled.
  for (const [container, key, kind, id] of snap.holes) {
    container[key] = kind === 'p' ? provinces[id] : kind === 'w' ? world : kind === 'g' ? target : provinces;
  }
  // The game: replace every moving key, drop the ones that are gone.
  for (const k of Object.keys(target)) if (!GAME_SKIP[k] && !SNAPSHOT_KEEP[k] && !(k in snap.game)) delete target[k];
  for (const k in snap.game) target[k] = snap.game[k];
  if (!target.rng) target.rng = makeRng(0);
  target.rng.setState(snap.rng);
  // The private streams: at the snapshot's state; one the snapshot's game has not opened yet is dropped here
  // too, so that its first draw starts, as there, from the state the game holds (kin.rs, biz.rs, bidRs, removalRs).
  for (const k of GAME_STREAMS) {
    const st = snap.streams ? snap.streams[k] : undefined;
    if (st === undefined) { if (target[k]) delete target[k]; continue; }
    if (!target[k]) Object.defineProperty(target, k, { value: makeRng(0), writable: true, configurable: true, enumerable: false });
    target[k].setState(st);
  }
  // The provinces, in place.
  for (let i = 0; i < provinces.length; i++) {
    const p = provinces[i], s = snap.provs[i];
    for (const k of Object.keys(p)) if (!PROV_STATIC[k] && !(k in s)) delete p[k];
    for (const k in s) p[k] = s[k];
  }
  return target;
}

// The world that never changes after generation, for the page to draw from.
function worldStatic(game) {
  const w = game.world, o = {};
  for (const k in w) if (k !== 'provinces' && typeof w[k] !== 'function') o[k] = w[k];
  o.provinces = w.provinces.map(p => {
    const s = {};
    for (const k in PROV_STATIC) if (k in p) s[k] = p[k];
    return s;
  });
  return o;
}

// A game shell around a world sent by worldStatic, ready for applySnapshot.
function gameFromStatic(ws, snap) {
  const world = {};
  for (const k in ws) if (k !== 'provinces') world[k] = ws[k];
  world.provinces = ws.provinces.map(s => Object.assign({}, s));
  const game = { world, rng: makeRng(0) };
  if (snap) applySnapshot(game, snap);
  return game;
}

// A hash of the game's whole state at full precision (every number, the caches, the provinces and
// the random generators' states), to check that two copies of a game are the same: the page's copy
// against the worker's game, or the worker against Node. Objects reached twice are written once.
// opts.page: leave out what only the page keeps (the day each news line is shown on, SNAPSHOT_KEEP, and
// mapDirty, which the page clears once it has redrawn the map), to
// compare the page's copy with the worker's game.
function gameStateHash(game, opts) {
  const page = !!(opts && opts.page);
  const seen = new Set();
  const walk = v => {
    if (v === null || typeof v !== 'object') return typeof v === 'number' && !isFinite(v) ? String(v) : v;
    if (seen.has(v)) return '[ref]';
    seen.add(v);
    if (Array.isArray(v) || isTypedArray(v)) return Array.prototype.map.call(v, walk);
    if (isSetLike(v)) return [...v].map(walk);
    if (isMapLike(v)) return [...v.entries()].map(walk);
    const o = {};
    for (const k of Object.keys(v).sort()) if (typeof v[k] !== 'function') o[k] = walk(v[k]);
    return o;
  };
  const state = {};
  for (const k of Object.keys(game).sort()) if (!GAME_SKIP[k] && !(page && (SNAPSHOT_KEEP[k] || MONTH_CACHES[k] || k === 'mapDirty')) && typeof game[k] !== 'function') state[k] = game[k];
  if (page && state.log) state.log = state.log.map(l => { if (!l || l.d === undefined) return l; const o = Object.assign({}, l); delete o.d; return o; });
  const json = JSON.stringify(walk({ state, rng: game.rng.getState(), streams: streamStates(game), provinces: game.world.provinces }));
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < json.length; i++) {
    const c = json.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = Math.imul(h2 ^ c, 2246822519);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}
