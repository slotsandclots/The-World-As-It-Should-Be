'use strict';
// Modular 2.5D painted character portraits (PORTRAIT_PACKS) with procedural SVG
// fallback. Everything is derived deterministically from the character's look
// seed, age, sex, traits, loyalty, kind and role, so a portrait evolves
// naturally as a character ages, rises to power, or falls under stress.
//
// Adding more variety or a new theme pack (e.g. Fantasy Mode) requires no
// renderer changes: drop pixel-aligned transparent .webp layers into
// assets/portraits/<pack>/ and call PORTRAIT_PACKS.extend(...) or
// PORTRAIT_PACKS.register(...).

const SKIN_TONES = ['#f6d7c3', '#eec3a3', '#e0ac85', '#c98d64', '#a8704a', '#8a5636', '#6b4128', '#4f2f1d'];
const HAIR_COLORS = ['#1c1410', '#2e1f16', '#4a3020', '#6b4528', '#8c5a2c', '#b07a3c', '#d1a35b', '#9a3a1f'];

let _portraitUid = 0;

// ------------------------------------------------------------------ pack registry

const PORTRAIT_CANVAS_W = 270;
const PORTRAIT_CANVAS_H = 360;

const PORTRAIT_LIGHTS = {
  piltover: { bg0: '#352b22', bg1: '#12151c', key: '#f2c374', rim: '#5b8ec4', amb: '#1c1816' },
  imperial: { bg0: '#3b211a', bg1: '#120a08', key: '#f0a856', rim: '#9e2a2b', amb: '#21130e' },
  martial:  { bg0: '#242d24', bg1: '#0e1310', key: '#d9b566', rim: '#5a7f96', amb: '#151b16' },
  crimson:  { bg0: '#2d1c1c', bg1: '#0f0a0b', key: '#8ea8bd', rim: '#d43a44', amb: '#1c1113' },
  foundry:  { bg0: '#33201b', bg1: '#120d0c', key: '#e89558', rim: '#4f8e99', amb: '#1d1310' },
  cathedral:{ bg0: '#281f38', bg1: '#100c18', key: '#e6c173', rim: '#8f69c9', amb: '#181224' },
  zaun:     { bg0: '#1c333b', bg1: '#0a1016', key: '#58c4d6', rim: '#d9384a', amb: '#10222b' },
};

const PORTRAIT_HAIR_PALETTE = [
  '#232024', '#38251a', '#523421', '#6e4527', '#8c4422', '#b38947', '#302924',
];

// Natural eye iris colours ordered dark to light so cultureLooks weights darker peoples naturally toward
// dark brown / chestnut / amber and lighter peoples across blue / green / hazel / grey / brown.
const PORTRAIT_EYE_PALETTE = [
  { id: 'dark_brown', hex: '#2e1b10' },
  { id: 'chestnut',   hex: '#5c351a' },
  { id: 'amber',      hex: '#9a6e28' },
  { id: 'hazel',      hex: '#7c7634' },
  { id: 'green',      hex: '#3f7f52' },
  { id: 'grey',       hex: '#6f8794' },
  { id: 'steel_blue', hex: '#487da8' },
  { id: 'blue',       hex: '#5c98c9' },
];

const PORTRAIT_PACKS = (function () {
  const registry = {};
  let activeId = 'historical';

  function register(id, def) {
    registry[id] = def;
    return def;
  }

  function extend(id, patch) {
    const pack = registry[id];
    if (!pack || !patch) return pack;
    if (patch.heads) {
      if (patch.heads.male) pack.heads.male = pack.heads.male.concat(patch.heads.male);
      if (patch.heads.female) pack.heads.female = pack.heads.female.concat(patch.heads.female);
      if (patch.heads.young) {
        pack.heads.young = pack.heads.young || { male: [], female: [] };
        if (patch.heads.young.male) pack.heads.young.male = pack.heads.young.male.concat(patch.heads.young.male);
        if (patch.heads.young.female) pack.heads.young.female = pack.heads.young.female.concat(patch.heads.young.female);
      }
      if (patch.heads.child) {
        pack.heads.child = pack.heads.child || { male: [], female: [] };
        if (patch.heads.child.male) pack.heads.child.male = pack.heads.child.male.concat(patch.heads.child.male);
        if (patch.heads.child.female) pack.heads.child.female = pack.heads.child.female.concat(patch.heads.child.female);
      }
    }
    if (patch.outfits) Object.assign(pack.outfits, patch.outfits);
    if (patch.outfitsEarly) {
      pack.outfitsEarly = pack.outfitsEarly || {};
      Object.assign(pack.outfitsEarly, patch.outfitsEarly);
    }
    if (patch.hair) {
      if (patch.hair.male) pack.hair.male = pack.hair.male.concat(patch.hair.male);
      if (patch.hair.female) pack.hair.female = pack.hair.female.concat(patch.hair.female);
    }
    if (patch.beards) pack.beards = pack.beards.concat(patch.beards);
    if (patch.aging) pack.aging = (pack.aging || []).concat(patch.aging);
    if (patch.eyes) pack.eyes = Object.assign({}, pack.eyes || {}, patch.eyes);
    if (patch.lights) Object.assign(pack.lights, patch.lights);
    return pack;
  }

  function get(id) { return registry[id] || registry[activeId]; }
  function getActive() { return activeId; }
  function setActive(id) {
    if (registry[id] && activeId !== id) {
      activeId = id;
      _portraitCache.clear();
    }
    return activeId;
  }
  function list() { return Object.keys(registry); }

  return { register, extend, get, getActive, setActive, list };
})();

const _FAIR_TINTS_M = [null, { mul: '#f2dccb' }, { mul: '#dfb89b' }];
const _FAIR_TINTS_F = [null, { mul: '#f5e1d2' }, { mul: '#e0bc9e' }];

// Register the default Historical (turn-of-the-century 1900 through mid-century 2.5D) modular pack.
PORTRAIT_PACKS.register('historical', {
  basePath: 'assets/portraits/historical',
  heads: {
    male: [
      { id: 'm1',  file: 'heads/m1.webp',  tints: _FAIR_TINTS_M, eyeShift: [1, -1] },
      { id: 'm2',  file: 'heads/m2.webp',  tints: [null, { mul: '#d8b6a2' }, { mul: '#f2e0d4' }], eyeShift: [0, -1] },
      { id: 'm3',  file: 'heads/m3.webp',  tints: [null, { mul: '#f4e3d2' }, { mul: '#dfc2a4' }], eyeShift: [1, -1] },
      { id: 'm4',  file: 'heads/m4.webp',  tints: _FAIR_TINTS_M, eyeShift: [0, 0] },
      { id: 'm5',  file: 'heads/m5.webp',  tints: _FAIR_TINTS_M, eyeShift: [0, 0] },
      { id: 'm6',  file: 'heads/m6.webp',  tints: _FAIR_TINTS_M, eyeShift: [0, 0] },
      { id: 'm7',  file: 'heads/m7.webp',  tints: _FAIR_TINTS_M, eyeShift: [1, 0] },
      { id: 'm8',  file: 'heads/m8.webp',  tints: _FAIR_TINTS_M, eyeShift: [0, 0] },
      { id: 'm9',  file: 'heads/m9.webp',  tints: _FAIR_TINTS_M, eyeShift: [-1, -1] },
      { id: 'm10', file: 'heads/m10.webp', tints: _FAIR_TINTS_M, eyeShift: [0, 0] },
    ],
    female: [
      { id: 'f1', file: 'heads/f1.webp', tints: _FAIR_TINTS_F, eyeShift: [0, 1] },
      { id: 'f2', file: 'heads/f2.webp', tints: [null, { mul: '#dcb9a6' }, { mul: '#f4e2d6' }], eyeShift: [1, 1] },
      { id: 'f3', file: 'heads/f3.webp', tints: [null, { mul: '#f4e4d6' }, { mul: '#e2c5a8' }], eyeShift: [1, 1] },
      { id: 'f4', file: 'heads/f4.webp', tints: _FAIR_TINTS_F, eyeShift: [0, 1] },
      { id: 'f5', file: 'heads/f5.webp', tints: _FAIR_TINTS_F, eyeShift: [0, 1] },
      { id: 'f6', file: 'heads/f6.webp', tints: _FAIR_TINTS_F, eyeShift: [-1, 0] },
      { id: 'f7', file: 'heads/f7.webp', tints: _FAIR_TINTS_F, eyeShift: [0, 1] },
      { id: 'f8',  file: 'heads/f8.webp',  tints: _FAIR_TINTS_F, eyeShift: [-1, 1] },
      { id: 'f9',  file: 'heads/f9.webp',  tints: _FAIR_TINTS_F, eyeShift: [0, 1] },
      { id: 'f10', file: 'heads/f10.webp', tints: _FAIR_TINTS_F, eyeShift: [1, 1] },
    ],
    young: {
      male: [
        { id: 'm_young1', file: 'heads/m_young1.webp', tints: _FAIR_TINTS_M, eyeShift: [-3, 0] },
        { id: 'm_young2', file: 'heads/m_young2.webp', tints: _FAIR_TINTS_M, eyeShift: [0, 0] },
      ],
      female: [
        { id: 'f_young1', file: 'heads/f_young1.webp', tints: _FAIR_TINTS_F, eyeShift: [1, 1] },
        { id: 'f6_young', file: 'heads/f6.webp',       tints: _FAIR_TINTS_F, eyeShift: [-1, 0] },
      ],
    },
    child: {
      male: [
        { id: 'm_child1', file: 'heads/m_child1.webp', tints: _FAIR_TINTS_M, eyeShift: [-1, 2] },
        { id: 'm_child2', file: 'heads/m_child2.webp', tints: _FAIR_TINTS_M, eyeShift: [1, -1] },
      ],
      female: [
        { id: 'f_child1', file: 'heads/f_child1.webp', tints: _FAIR_TINTS_F, eyeShift: [-1, 2] },
        { id: 'f_child2', file: 'heads/f_child2.webp', tints: _FAIR_TINTS_F, eyeShift: [0, 0] },
      ],
    },
  },
  outfits: {
    general: 'outfits/general.webp',
    monarch: 'outfits/monarch.webp',
    f_monarch: 'outfits/f_monarch.webp',
    suit: 'outfits/suit.webp',
    f_stateswoman: 'outfits/f_stateswoman.webp',
    writer: 'outfits/writer.webp',
    clergy: 'outfits/clergy.webp',
    worker: 'outfits/worker.webp',
    frockcoat: 'outfits/frockcoat.webp',
    court_dress: 'outfits/court_dress.webp',
    uniform_1836: 'outfits/uniform_1836.webp',
    f_gown_1836: 'outfits/f_gown_1836.webp',
    clergy_1836: 'outfits/clergy_1836.webp',
    child_dress: 'outfits/child_dress.webp',
  },
  // Period outfit overrides used automatically for early starts (1900 Belle Epoque / 1836, year < 1930).
  outfitsEarly: {
    suit: 'frockcoat',
    monarch: 'court_dress',
    general: 'uniform_1836',
    f_stateswoman: 'f_gown_1836',
    clergy: 'clergy_1836',
  },
  hair: {
    male: [
      { id: 'swept',      front: 'hair/swept.webp',      back: null },
      { id: 'parted',     front: 'hair/parted.webp',     back: null },
      { id: 'waves',      front: 'hair/waves.webp',      back: null },
      { id: 'm_crop',     front: 'hair/m_crop.webp',     back: null },
      { id: 'm_receding', front: 'hair/m_receding.webp', back: null, minAge: 42 },
    ],
    female: [
      { id: 'long_waves',  front: 'hair/waves.webp',  back: 'hair/long_back.webp' },
      { id: 'long_swept',  front: 'hair/swept.webp',  back: 'hair/long_back.webp' },
      { id: 'short_waves', front: 'hair/waves.webp',  back: null },
      { id: 'crop_parted', front: 'hair/parted.webp', back: null },
      { id: 'bob_waves',   front: 'hair/waves.webp',  back: 'hair/f_bob_back.webp', minYear: 1918 },
      { id: 'bob_swept',   front: 'hair/swept.webp',  back: 'hair/f_bob_back.webp', minYear: 1918 },
    ],
  },
  beards: [
    { id: 'mustache',  file: 'beards/mustache.webp',  weight: 1.4, earlyWeight: 1.8 },
    { id: 'full',      file: 'beards/full.webp',      weight: 1.0, earlyWeight: 1.4, minAge: 28 },
    { id: 'sideburns', file: 'beards/sideburns.webp', weight: 0.7, earlyWeight: 2.0, minAge: 26 },
    { id: 'goatee',    file: 'beards/goatee.webp',    weight: 0.9, earlyWeight: 1.6, minAge: 24 },
    { id: 'chin',      file: 'beards/chin.webp',      weight: 0.6, earlyWeight: 1.3, minAge: 30 },
    { id: 'stubble',   file: 'beards/stubble.webp',   weight: 0.9, earlyWeight: 0.5, maxAge: 62 },
  ],
  aging: [
    { id: 'mature',    minAge: 46, maxAge: 59, file: 'aging/mature.webp',    minAlpha: 0.42, maxAlpha: 0.85 },
    { id: 'elder',     minAge: 60, maxAge: 74, file: 'aging/elder.webp',     minAlpha: 0.62, maxAlpha: 0.92 },
    { id: 'venerable', minAge: 75, maxAge: 95, file: 'aging/venerable.webp', minAlpha: 0.78, maxAlpha: 1.00 },
  ],
  eyes: {
    file: 'eyes/iris.webp',
    alpha: 0.64,
  },
  lights: PORTRAIT_LIGHTS,
});

// ------------------------------------------------------------------ deterministic spec resolver

// Optional hook set by the UI (ui-house.js) returning the current game year so outfits and hairstyles
// follow the era (1900 Belle Epoque / 1836 vs mid-century 1930+) without touching every call site.
let portraitYearOf = null;

function outfitKeyFor(ch, gov, year, pack) {
  const female = !!ch.female;
  const age = ch.age != null ? ch.age : 40;
  if (age < 12 && pack && pack.outfits) {
    const ck = female ? 'child_dress' : 'child_sailor';
    if (pack.outfits[ck]) return ck;
  }
  let baseKey;
  if (ch.role === 'monarch' || ch.role === 'heir' || (ch.role === 'leader' && gov === 'absMonarchy')) {
    baseKey = female ? 'f_monarch' : 'monarch';
  } else if (ch.role === 'general' || (ch.role === 'leader' && (gov === 'junta' || gov === 'fascist')) || ch.faction === 'military') {
    baseKey = 'general';
  } else if ((ch.role === 'leader' && gov === 'theocracy') || ch.faction === 'clergy') {
    baseKey = 'clergy';
  } else if ((ch.role === 'leader' && (gov === 'communist' || gov === 'councilRepublic')) || ch.faction === 'workers') {
    baseKey = 'worker';
  } else if ((ch.role === 'leader' && gov === 'technocracy') || ch.kind === 'writer' || ch.kind === 'thinker' || ch.kind === 'inventor' || ch.faction === 'intelligentsia') {
    baseKey = 'writer';
  } else {
    baseKey = female ? 'f_stateswoman' : 'suit';
  }
  // Early-era (1900 start / 19th-century) period outfits when registered in the pack.
  if (year != null && year < 1930 && pack && pack.outfitsEarly && pack.outfitsEarly[baseKey]) {
    return pack.outfitsEarly[baseKey];
  }
  return baseKey;
}

function lightKeyFor(ch, gov, stressed) {
  if (stressed) return 'zaun';
  if (ch.role === 'general' || gov === 'junta') return 'martial';
  switch (gov) {
    case 'absMonarchy': case 'constMonarchy': return 'imperial';
    case 'fascist': case 'corporateState': return 'crimson';
    case 'communist': case 'councilRepublic': return 'foundry';
    case 'theocracy': return 'cathedral';
    case 'technocracy': return 'zaun';
    case 'oligarchy': return 'imperial';
    default: return 'piltover';
  }
}

// ------------------------------------------------------------------ looks by people (more variety)

// Each people (culture) has its own range of skin tones, hair colours and eye colours, drawn once from
// the world seed and the culture's id: peoples look different from one another, and within a people faces
// still vary. Tones run from fair to dark brown. The interface tells the portraits which people a character
// belongs to (portraitCultureOf, set from ui-house.js); without one a portrait is drawn as before.
let portraitCultureOf = null;
const _cultureLooks = new Map();
function cultureLooks(key) {
  if (key == null) return null;
  let L = _cultureLooks.get(key);
  if (!L) {
    const r = makeRng(hashString('looks|' + key));
    const tone = r();                      // 0 fair ... 1 dark
    L = { tone, spread: 0.07 + r() * 0.1, hairDark: clamp(0.35 + tone * 0.9 + (r() - 0.5) * 0.5, 0, 1), red: r() < 0.18 };
    _cultureLooks.set(key, L);
  }
  return L;
}
// A multiply tint for the painted head from a tone (0 fair, 1 dark).
function skinTintForTone(t) {
  if (t < 0.12) return null;
  return { mul: mixHex('#fbe9dc', '#5e3a24', clamp((t - 0.12) / 0.88, 0, 1)) };
}
// Hair: darker peoples draw mostly from the dark end of the palette (ordered dark to fair, with red apart).
const PORTRAIT_HAIR_BY_SHADE = ['#1c1a1d', '#232024', '#302924', '#38251a', '#523421', '#6e4527', '#8a6436', '#b38947', '#c9a463'];
function hairForLooks(L, u, v) {
  if (L.red && v < 0.12) return '#8c4422';
  const k = Math.pow(u, 0.5 + L.hairDark * 2.5);       // a dark people pushes the draw towards 0
  return PORTRAIT_HAIR_BY_SHADE[Math.min(PORTRAIT_HAIR_BY_SHADE.length - 1, Math.floor(k * PORTRAIT_HAIR_BY_SHADE.length))];
}
// Eye colour: darker peoples draw mostly brown/chestnut/amber; lighter peoples span brown, hazel, green, grey and blue.
function eyeColorForLooks(L, u) {
  const darkBias = L ? clamp(0.35 + L.tone * 2.2 + L.hairDark * 0.7, 0.35, 3.2) : 1.05;
  const k = Math.pow(clamp(u, 0, 0.9999), darkBias);
  return PORTRAIT_EYE_PALETTE[Math.min(PORTRAIT_EYE_PALETTE.length - 1, Math.floor(k * PORTRAIT_EYE_PALETTE.length))];
}
function resolveEyeOverride(val) {
  if (!val) return null;
  if (typeof val === 'string' && val[0] === '#') return { id: val, hex: val };
  return PORTRAIT_EYE_PALETTE.find(e => e.id === val) || null;
}

function resolveAgingLayer(pack, age) {
  if (!pack.aging || !pack.aging.length || age < 46) return null;
  for (let i = pack.aging.length - 1; i >= 0; i--) {
    const a = pack.aging[i];
    if (age >= a.minAge) {
      const span = Math.max(1, (a.maxAge || a.minAge + 14) - a.minAge);
      const t = clamp((age - a.minAge) / span, 0, 1);
      const alpha = +((a.minAlpha != null ? a.minAlpha : 0.5) + t * ((a.maxAlpha != null ? a.maxAlpha : 0.9) - (a.minAlpha != null ? a.minAlpha : 0.5))).toFixed(2);
      return { id: a.id, file: a.file, alpha };
    }
  }
  return null;
}

function portraitResolveSpec(ch, opts) {
  opts = opts || {};
  const packId = opts.pack || ch.pack || PORTRAIT_PACKS.getActive();
  const pack = PORTRAIT_PACKS.get(packId);
  const gov = opts.gov || null;
  const year = opts.year != null ? opts.year : (portraitYearOf ? portraitYearOf(ch) : null);
  const earlyEra = year != null && year < 1930;
  const rng = makeRng((ch.look || ch.id || 1) ^ 0x5f3759df);
  const female = !!ch.female;
  const age = ch.age != null ? ch.age : 40;
  const traits = ch.traits || [];
  const stressed = (ch.loyalty != null && ch.loyalty < 30) || ch.stance === 'radical'
    || traits.includes('paranoid') || traits.includes('cruel');

  // Inherited looks (houses.js): a family member's genes stand in for the first three draws, which are the
  // head, the skin tint and the hair colour. The draws are still made, so the rest of the face is unchanged.
  const G = ch.genes || null;
  const gpick = (u, n) => (G ? Math.min(n - 1, Math.floor(u * n)) : null);
  const sexKey = female ? 'female' : 'male';
  const childHeads = pack.heads.child && pack.heads.child[sexKey] && pack.heads.child[sexKey].length ? pack.heads.child[sexKey] : null;
  const youngHeads = pack.heads.young && pack.heads.young[sexKey] && pack.heads.young[sexKey].length ? pack.heads.young[sexKey] : null;
  const isChildHead = age < 12 && !!childHeads;
  const isYoungHead = !isChildHead && age >= 12 && age < 18 && !!youngHeads;
  const headPool = isChildHead ? childHeads : (isYoungHead ? youngHeads : pack.heads[sexKey]);

  let hi = rng.int(0, headPool.length - 1);
  if (G) hi = gpick(G.head, headPool.length);
  const headOverride = opts.head || ch.head;
  const headEntry = (headOverride && headPool.find(h => h.id === headOverride)) || headPool[hi];
  let skinTint = null;
  if (headEntry.tints && headEntry.tints.length) {
    let ti = rng.int(0, headEntry.tints.length - 1);
    if (G) ti = gpick(G.skin, headEntry.tints.length);
    skinTint = headEntry.tints[ti];
  }

  let hairI = rng.int(0, PORTRAIT_HAIR_PALETTE.length - 1);
  if (G) hairI = gpick(G.hair, PORTRAIT_HAIR_PALETTE.length);
  let baseHairHex = PORTRAIT_HAIR_PALETTE[hairI];
  // A known people sets the skin and hair instead (from the same genes, so families still share them).
  const cult = ch.culture != null ? ch.culture : opts.culture != null ? opts.culture : (portraitCultureOf ? portraitCultureOf(ch) : null);
  const L = cultureLooks(cult);
  let tone = null;
  if (L) {
    const uS = G ? G.skin : makeRng((ch.look || ch.id || 1) ^ 0x2545f491)();
    const uH = G ? G.hair : makeRng((ch.look || ch.id || 1) ^ 0x68e31da4)();
    tone = clamp(L.tone + (uS - 0.5) * 2 * L.spread, 0, 1);
    skinTint = skinTintForTone(tone);
    baseHairHex = hairForLooks(L, uH, (uS * 7.31) % 1);
  }
  const grayness = clamp((age - 44) / 32, 0, 1) * rng.range(0.55, 0.95);
  const hairHex = grayness > 0.10 ? mixHex(baseHairHex, '#dedbd3', grayness) : baseHairHex;

  // Modular eye colour (inherited via genes when present, weighted by cultureLooks, overridable via opts/ch).
  const eyeOver = resolveEyeOverride(opts.eyeColor || ch.eyeColor);
  const eyeStream = makeRng((ch.look || ch.id || 1) ^ 0x3c6ef372);
  const uEye = G ? (G.eye != null ? G.eye : clamp(G.hair * 0.6 + G.skin * 0.4 + (eyeStream() - 0.5) * 0.25, 0, 0.9999)) : eyeStream();
  const eyeEntry = eyeOver || eyeColorForLooks(L, uEye);

  const rawHairPool = pack.hair[sexKey] || [];
  const hairPool = rawHairPool.filter(h =>
    (h.minAge == null || age >= h.minAge) &&
    (h.maxAge == null || age <= h.maxAge) &&
    (year == null || ((h.minYear == null || year >= h.minYear) && (h.maxYear == null || year <= h.maxYear)))
  );
  const effHairPool = hairPool.length ? hairPool : rawHairPool;
  const child = age < 16;
  const bald = !female && age > 55 && rng.chance(0.22);
  const hairOverride = opts.hair || ch.hair;
  let hairEntry = null;
  if (hairOverride === 'bald' || hairOverride === 'none') {
    hairEntry = null;
  } else if (hairOverride) {
    hairEntry = rawHairPool.find(h => h.id === hairOverride) || effHairPool[0] || null;
  } else if (!bald && effHairPool.length) {
    // Mature men (age 50+) have a natural chance to transition to receding hair as they age.
    const receding = !female && age >= 50 ? effHairPool.find(h => h.id === 'm_receding') : null;
    const basePick = effHairPool[rng.int(0, effHairPool.length - 1)];
    hairEntry = (receding && makeRng((ch.look || ch.id || 1) ^ 0x7f4a7c15)() < clamp((age - 46) / 65, 0, 0.42))
      ? receding : basePick;
  }

  let beardEntry = null;
  const beardOverride = opts.beard || ch.beard;
  if (beardOverride === 'none') {
    beardEntry = null;
  } else if (beardOverride && pack.beards) {
    beardEntry = pack.beards.find(b => b.id === beardOverride) || null;
  } else if (!female && age >= 19 && pack.beards && pack.beards.length) {
    const roll = rng.range(0, 1);
    const beardChance = (age > 36 ? 0.58 : 0.44) + (earlyEra ? 0.14 : 0);
    if (roll < beardChance) {
      const avail = pack.beards.filter(b => (b.minAge == null || age >= b.minAge) && (b.maxAge == null || age <= b.maxAge));
      const pool = avail.length ? avail : pack.beards;
      const br = makeRng((ch.look || ch.id || 1) ^ 0x9e3779b9);
      let totalW = 0;
      for (const b of pool) totalW += (earlyEra && b.earlyWeight != null ? b.earlyWeight : (b.weight != null ? b.weight : 1));
      let pickW = br() * totalW;
      for (const b of pool) {
        pickW -= (earlyEra && b.earlyWeight != null ? b.earlyWeight : (b.weight != null ? b.weight : 1));
        if (pickW <= 0) { beardEntry = b; break; }
      }
      if (!beardEntry) beardEntry = pool[0];
    }
  }

  const outfitKey = opts.outfit || ch.outfit || outfitKeyFor(ch, gov, year, pack);
  const outfitFile = pack.outfits[outfitKey] || pack.outfits.suit;

  const glassesChance = (ch.kind === 'writer' || ch.kind === 'thinker' || ch.kind === 'inventor' || gov === 'technocracy' ? 0.44 : 0.16)
    + (age > 54 ? 0.18 : 0);
  let eyewear = null;
  if (rng.chance(glassesChance)) eyewear = rng.chance(0.55) ? 'wire' : 'tortoise';
  else if (!female && (ch.role === 'general' || gov === 'absMonarchy' || gov === 'oligarchy' || gov === 'corporateState') && rng.chance(earlyEra ? 0.24 : 0.16)) eyewear = 'monocle';

  if (child) eyewear = eyewear === 'monocle' ? null : (age < 8 ? null : eyewear);
  const scar = !child && (ch.role === 'general' || traits.includes('warHero') || traits.includes('cruel')) && rng.chance(0.32);
  const crowned = (ch.role === 'leader' && gov === 'absMonarchy') || ch.role === 'monarch';
  // More faces from the same layers: mirrored, and a little wider or narrower, longer or shorter. Drawn
  // from a stream of their own, so nothing above changes.
  const vr = makeRng((ch.look || ch.id || 1) ^ 0x1b873593);
  const flip = vr() < 0.5;
  const faceW = +(0.94 + vr() * 0.12).toFixed(2), faceH = +(0.96 + vr() * 0.08).toFixed(2);
  // Children are drawn smaller in the frame, with no beard, scars or aging.
  const childScale = child ? +(0.7 + clamp(age, 0, 15) / 15 * 0.22).toFixed(2) : 1;
  const lightKey = lightKeyFor(ch, gov, stressed);

  // Quantize age band & aging overlay so cache keys stay compact while still aging visibly.
  const ageBand = child ? (age < 12 ? 8 : 15) : Math.floor(clamp(age, 20, 85) / 5) * 5;
  const agingLayer = (!child && !isYoungHead) ? resolveAgingLayer(pack, ageBand) : null;
  const eyeFile = pack.eyes && pack.eyes.file ? pack.eyes.file : null;
  const eyeAlpha = pack.eyes && pack.eyes.alpha != null ? pack.eyes.alpha : 0.64;
  const eyeShift = headEntry.eyeShift || [0, 0];

  const key = [
    packId, headEntry.id, skinTint ? skinTint.mul : '0', outfitKey,
    hairEntry ? hairEntry.id : 'bald', hairHex,
    beardEntry ? beardEntry.id : '0', eyeEntry ? eyeEntry.id : '0',
    agingLayer ? (agingLayer.id + ':' + agingLayer.alpha) : '0',
    eyewear || '0', scar ? 's' : '0', crowned ? 'cr' : '0', lightKey, ageBand,
    flip ? 'f' : '0', faceW, faceH, childScale,
  ].join('|');

  return {
    key, packId, basePath: pack.basePath,
    headFile: headEntry.file, skinTint,
    outfitFile,
    hairFront: hairEntry ? hairEntry.front : null,
    hairBack: hairEntry ? hairEntry.back : null,
    hairHex,
    beardFile: beardEntry ? beardEntry.file : null,
    eyeFile, eyeHex: eyeEntry ? eyeEntry.hex : null, eyeId: eyeEntry ? eyeEntry.id : null, eyeAlpha, eyeShift,
    agingFile: agingLayer ? agingLayer.file : null, agingAlpha: agingLayer ? agingLayer.alpha : 0,
    eyewear, scar, crowned, flip, faceW, faceH, childScale,
    light: pack.lights[lightKey] || PORTRAIT_LIGHTS.piltover,
    ageBand,
  };
}

// ------------------------------------------------------------------ async 2.5D browser compositor

const _layerImgCache = new Map();
const _portraitCache = new Map();
const _pendingSpecs = new Map();
let _scratchCan = null;
let _charCan = null;
let _toDataUrlBlocked = false;

function loadLayerImage(src) {
  if (!src) return Promise.resolve(null);
  if (_layerImgCache.has(src)) return _layerImgCache.get(src);
  const prom = new Promise(resolve => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
  _layerImgCache.set(src, prom);
  return prom;
}

function drawTintedLayer(ctx, img, mulHex, dx, dy) {
  if (!img) return;
  const ox = dx || 0, oy = dy || 0;
  if (!mulHex) { ctx.drawImage(img, ox, oy, PORTRAIT_CANVAS_W, PORTRAIT_CANVAS_H); return; }
  if (!_scratchCan) {
    _scratchCan = document.createElement('canvas');
    _scratchCan.width = PORTRAIT_CANVAS_W;
    _scratchCan.height = PORTRAIT_CANVAS_H;
  }
  const sctx = _scratchCan.getContext('2d');
  sctx.clearRect(0, 0, PORTRAIT_CANVAS_W, PORTRAIT_CANVAS_H);
  sctx.globalCompositeOperation = 'source-over';
  sctx.drawImage(img, 0, 0, PORTRAIT_CANVAS_W, PORTRAIT_CANVAS_H);
  sctx.globalCompositeOperation = 'multiply';
  sctx.fillStyle = mulHex;
  sctx.fillRect(0, 0, PORTRAIT_CANVAS_W, PORTRAIT_CANVAS_H);
  sctx.globalCompositeOperation = 'destination-in';
  sctx.drawImage(img, 0, 0, PORTRAIT_CANVAS_W, PORTRAIT_CANVAS_H);
  sctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(_scratchCan, ox, oy);
}

// Perspective-matched 3/4 accessories anchored to the canonical 270x360 head coordinates
// (near eye: x=142, y=109; far eye: x=192, y=109; forehead crown line: y=50..64).
function drawOverlays25D(ctx, spec) {
  if (spec.scar) {
    ctx.save();
    ctx.strokeStyle = 'rgba(118, 36, 32, 0.72)';
    ctx.lineWidth = 2.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(131, 90); ctx.lineTo(138, 129);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 224, 200, 0.36)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(132.5, 91); ctx.lineTo(139.5, 129);
    ctx.stroke();
    ctx.restore();
  }

  if (spec.eyewear === 'wire' || spec.eyewear === 'tortoise') {
    const rim = spec.eyewear === 'wire' ? '#c9a34c' : '#352014';
    ctx.save();
    ctx.strokeStyle = rim;
    ctx.lineWidth = spec.eyewear === 'wire' ? 1.8 : 3.0;
    ctx.fillStyle = 'rgba(225, 240, 255, 0.13)';
    ctx.beginPath(); ctx.ellipse(142, 110, 17, 14, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(193, 110, 14, 13.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(159, 108); ctx.quadraticCurveTo(170, 103, 179, 108); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(125, 108); ctx.lineTo(95, 112); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.38)';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(132, 102); ctx.lineTo(139, 109); ctx.stroke();
    ctx.restore();
  } else if (spec.eyewear === 'monocle') {
    ctx.save();
    ctx.strokeStyle = '#d4ae54';
    ctx.lineWidth = 2.1;
    ctx.fillStyle = 'rgba(225, 240, 255, 0.14)';
    ctx.beginPath(); ctx.ellipse(142, 110, 17, 14.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.setLineDash([2.5, 2]);
    ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(125, 114); ctx.quadraticCurveTo(116, 170, 126, 224); ctx.stroke();
    ctx.restore();
  }

  if (spec.crowned) {
    ctx.save();
    // Contact shadow on brow/hair so crown sits naturally on the 3/4 head.
    ctx.fillStyle = 'rgba(20, 10, 6, 0.42)';
    ctx.beginPath();
    ctx.moveTo(91, 63); ctx.quadraticCurveTo(150, 72, 200, 60);
    ctx.lineTo(199, 55); ctx.quadraticCurveTo(150, 65, 92, 57);
    ctx.closePath(); ctx.fill();

    // Sculpted 3/4 antique-gold imperial diadem/crown with bevel shading.
    const gGrad = ctx.createLinearGradient(88, 34, 204, 66);
    gGrad.addColorStop(0, '#f3d988');
    gGrad.addColorStop(0.38, '#d4a33e');
    gGrad.addColorStop(0.76, '#8f6218');
    gGrad.addColorStop(1, '#58390c');
    ctx.fillStyle = '#4e111b';
    ctx.beginPath();
    ctx.moveTo(98, 56); ctx.quadraticCurveTo(151, 32, 196, 53); ctx.closePath(); ctx.fill();

    ctx.fillStyle = gGrad;
    ctx.strokeStyle = '#3c2407';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(92, 59); ctx.lineTo(91, 39); ctx.lineTo(118, 50);
    ctx.lineTo(151, 30); ctx.lineTo(175, 48); ctx.lineTo(200, 36);
    ctx.lineTo(198, 57); ctx.quadraticCurveTo(150, 66, 92, 59);
    ctx.closePath(); ctx.fill(); ctx.stroke();

    // Specular gold rim along the band & recessed enamel jewels.
    ctx.strokeStyle = 'rgba(255, 245, 200, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(96, 55); ctx.quadraticCurveTo(150, 62, 194, 54);
    ctx.stroke();

    ctx.fillStyle = '#991827'; ctx.strokeStyle = '#4a2e08'; ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.ellipse(151, 51, 4.2, 5.0, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ff9aa4';
    ctx.beginPath(); ctx.arc(149.8, 49.4, 1.1, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#25539e';
    ctx.beginPath(); ctx.arc(121, 55, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(180, 53, 2.3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

function paintCompositeOnto(targetCan, spec, loaded) {
  const W = PORTRAIT_CANVAS_W, H = PORTRAIT_CANVAS_H;
  const ctx = targetCan.getContext('2d');
  const lt = spec.light;

  // 1. Moody Arcane atmospheric backdrop with dual bokeh glow.
  const bgG = ctx.createRadialGradient(W * 0.36, H * 0.30, 14, W * 0.5, H * 0.5, W * 0.94);
  bgG.addColorStop(0, lt.bg0);
  bgG.addColorStop(1, lt.bg1);
  ctx.fillStyle = bgG;
  ctx.fillRect(0, 0, W, H);

  const glowL = ctx.createRadialGradient(W * 0.14, H * 0.32, 8, W * 0.14, H * 0.32, W * 0.65);
  glowL.addColorStop(0, lt.key + '36');
  glowL.addColorStop(1, lt.key + '00');
  ctx.fillStyle = glowL;
  ctx.fillRect(0, 0, W, H);

  const glowR = ctx.createRadialGradient(W * 0.90, H * 0.44, 8, W * 0.90, H * 0.44, W * 0.60);
  glowR.addColorStop(0, lt.rim + '42');
  glowR.addColorStop(1, lt.rim + '00');
  ctx.fillStyle = glowR;
  ctx.fillRect(0, 0, W, H);

  // 2. Stack aligned modular layers onto reusable offscreen character canvas.
  if (!_charCan) {
    _charCan = document.createElement('canvas');
    _charCan.width = W;
    _charCan.height = H;
  }
  const cctx = _charCan.getContext('2d');
  cctx.clearRect(0, 0, W, H);
  cctx.globalCompositeOperation = 'source-over';

  // The figure: mirrored for half of all faces, smaller for a child; the head and hair a little wider or
  // longer, anchored at the neck so they still sit on the collar.
  cctx.save();
  if (spec.flip) { cctx.translate(W, 0); cctx.scale(-1, 1); }
  const cs = spec.childScale || 1;
  if (cs !== 1) { cctx.translate(W * 0.5, H); cctx.scale(cs, cs); cctx.translate(-W * 0.5, -H); }
  const NECK_X = W * 0.55, NECK_Y = H * 0.56;
  const headOn = () => { cctx.save(); cctx.translate(NECK_X, NECK_Y); cctx.scale(spec.faceW || 1, spec.faceH || 1); cctx.translate(-NECK_X, -NECK_Y); };
  headOn();
  if (loaded.hairBack) drawTintedLayer(cctx, loaded.hairBack, spec.hairHex);
  drawTintedLayer(cctx, loaded.head, spec.skinTint ? spec.skinTint.mul : null);
  if (loaded.eyes && spec.eyeHex) {
    cctx.save();
    cctx.globalAlpha = spec.eyeAlpha != null ? spec.eyeAlpha : 0.64;
    const sh = spec.eyeShift || [0, 0];
    drawTintedLayer(cctx, loaded.eyes, spec.eyeHex, sh[0], sh[1]);
    cctx.restore();
  }
  if (loaded.aging && spec.agingAlpha > 0) {
    cctx.save();
    cctx.globalAlpha = spec.agingAlpha;
    cctx.drawImage(loaded.aging, 0, 0, W, H);
    cctx.restore();
  }
  cctx.restore();
  if (loaded.outfit) cctx.drawImage(loaded.outfit, 0, 0, W, H);
  headOn();
  if (loaded.beard) drawTintedLayer(cctx, loaded.beard, spec.hairHex);
  if (loaded.hairFront) drawTintedLayer(cctx, loaded.hairFront, spec.hairHex);
  drawOverlays25D(cctx, spec);
  cctx.restore();
  cctx.restore();

  // Subtle aging contrast pass for elders (age 55+).
  if (spec.ageBand >= 55) {
    cctx.save();
    cctx.globalCompositeOperation = 'multiply';
    cctx.globalAlpha = clamp((spec.ageBand - 50) / 160, 0.04, 0.14);
    const ag = cctx.createRadialGradient(W * 0.56, H * 0.36, 10, W * 0.56, H * 0.36, W * 0.45);
    ag.addColorStop(0, '#c8b4a4');
    ag.addColorStop(1, '#ffffff');
    cctx.fillStyle = ag;
    cctx.fillRect(0, 0, W, H);
    cctx.restore();
  }

  // 3. Shared Arcane 2.5D dual-light pass unifying all swapped layers.
  cctx.save();
  cctx.globalCompositeOperation = 'multiply';
  cctx.globalAlpha = 0.22;
  const moodG = cctx.createLinearGradient(0, 0, W, H);
  moodG.addColorStop(0, '#ffffff');
  moodG.addColorStop(0.6, '#dad5de');
  moodG.addColorStop(1, lt.amb);
  cctx.fillStyle = moodG;
  cctx.fillRect(0, 0, W, H);

  cctx.globalCompositeOperation = 'soft-light';
  cctx.globalAlpha = 0.50;
  const kG = cctx.createRadialGradient(W * 0.16, H * 0.24, 16, W * 0.26, H * 0.36, W * 0.85);
  kG.addColorStop(0, lt.key);
  kG.addColorStop(0.6, lt.key + '33');
  kG.addColorStop(1, 'rgba(0,0,0,0)');
  cctx.fillStyle = kG;
  cctx.fillRect(0, 0, W, H);

  cctx.globalCompositeOperation = 'screen';
  cctx.globalAlpha = 0.30;
  const rG = cctx.createLinearGradient(W * 0.58, H * 0.20, W * 0.98, H * 0.46);
  rG.addColorStop(0, 'rgba(0,0,0,0)');
  rG.addColorStop(0.55, lt.rim + '33');
  rG.addColorStop(1, lt.rim);
  cctx.fillStyle = rG;
  cctx.fillRect(0, 0, W, H);
  cctx.restore();

  // Preserve top headroom for crowns & full-bleed shoulder fit at the bottom.
  ctx.drawImage(_charCan, 0, 0, W, H - 10, 0, 0, W, H);

  // 4. Studio vignette + subtle brass bevel frame.
  const vig = ctx.createRadialGradient(W * 0.48, H * 0.40, W * 0.30, W * 0.5, H * 0.5, W * 0.82);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(8,5,4,0.52)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = 'rgba(208, 170, 92, 0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(2.5, 2.5, W - 5, H - 5);
}

function applyPortraitToDOM(key, entry) {
  if (typeof document === 'undefined') return;
  const nodes = document.querySelectorAll('.portrait-wrap[data-pkey="' + key.replace(/"/g, '\\"') + '"]');
  for (let i = 0; i < nodes.length; i++) {
    const wrap = nodes[i];
    if (wrap.querySelector('.portrait-25d')) continue;
    if (entry.dataUrl) {
      const img = document.createElement('img');
      img.className = 'portrait portrait-25d loaded';
      img.src = entry.dataUrl;
      img.alt = wrap.getAttribute('data-pname') || '';
      img.decoding = 'async';
      wrap.appendChild(img);
    } else if (entry.loaded) {
      const cvs = document.createElement('canvas');
      cvs.className = 'portrait portrait-25d loaded';
      cvs.width = PORTRAIT_CANVAS_W;
      cvs.height = PORTRAIT_CANVAS_H;
      // Painted once per portrait and copied after that: the interface redraws the same faces many times a month.
      if (!entry.painted) {
        entry.painted = document.createElement('canvas');
        entry.painted.width = PORTRAIT_CANVAS_W;
        entry.painted.height = PORTRAIT_CANVAS_H;
        paintCompositeOnto(entry.painted, entry.spec, entry.loaded);
      }
      cvs.getContext('2d').drawImage(entry.painted, 0, 0);
      wrap.appendChild(cvs);
    }
  }
}

function hydratePortraitSpec(spec) {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return;
  const key = spec.key;
  if (_portraitCache.has(key)) {
    const cached = _portraitCache.get(key);
    if (!cached.dataUrl) {
      queueMicrotask(() => applyPortraitToDOM(key, cached));
      setTimeout(() => applyPortraitToDOM(key, cached), 0);
    }
    return;
  }
  if (_pendingSpecs.has(key)) return;

  const base = spec.basePath + '/';
  const prom = Promise.all([
    loadLayerImage(base + spec.headFile),
    loadLayerImage(spec.outfitFile ? base + spec.outfitFile : null),
    loadLayerImage(spec.hairFront ? base + spec.hairFront : null),
    loadLayerImage(spec.hairBack ? base + spec.hairBack : null),
    loadLayerImage(spec.beardFile ? base + spec.beardFile : null),
    loadLayerImage(spec.eyeFile ? base + spec.eyeFile : null),
    loadLayerImage(spec.agingFile ? base + spec.agingFile : null),
  ]).then(([head, outfit, hairFront, hairBack, beard, eyes, aging]) => {
    _pendingSpecs.delete(key);
    if (!head) return; // Missing asset: keep procedural SVG fallback visible.
    const loaded = { head, outfit, hairFront, hairBack, beard, eyes, aging };
    let dataUrl = null;
    if (!_toDataUrlBlocked) {
      try {
        const off = document.createElement('canvas');
        off.width = PORTRAIT_CANVAS_W;
        off.height = PORTRAIT_CANVAS_H;
        paintCompositeOnto(off, spec, loaded);
        dataUrl = off.toDataURL('image/webp', 0.88);
        if (!dataUrl || dataUrl.indexOf('data:image/') !== 0) dataUrl = off.toDataURL('image/png');
      } catch (err) {
        // Opening index.html directly via file:// can taint toDataURL; fall back to direct canvas.
        _toDataUrlBlocked = true;
      }
    }
    const entry = { dataUrl, spec, loaded };
    _portraitCache.set(key, entry);
    applyPortraitToDOM(key, entry);
  });

  _pendingSpecs.set(key, prom);
}

// ------------------------------------------------------------------ procedural SVG fallback

// Outfit by role and regime: [main color, accent color, style].
function outfitFor(ch, gov) {
  if (ch.role === 'general' || (ch.role === 'leader' && gov === 'junta')) return ['#3f4c2c', '#d2af4e', 'uniform'];
  if (ch.role === 'leader' && gov === 'fascist') return ['#342f2c', '#b42b2b', 'uniform'];
  if (ch.role === 'leader' && (gov === 'communist' || gov === 'councilRepublic')) return ['#585c54', '#c53830', 'tunic'];
  if ((ch.role === 'leader' && gov === 'theocracy') || ch.faction === 'clergy') return ['#292136', '#e9dfc6', 'robe'];
  if (ch.role === 'monarch' || ch.role === 'heir' || (ch.role === 'leader' && gov === 'absMonarchy')) return ['#5c1c36', '#f3ecd9', 'royal'];
  if (ch.faction === 'military') return ['#344254', '#d2af4e', 'uniform'];
  if (ch.faction === 'workers') return ['#425062', '#8fa6be', 'workwear'];
  return [['#21293a', '#2b3040', '#382c26', '#233638'][Math.abs(ch.look || 0) % 4], '#f3efe6', 'suit'];
}

function backdropFor(gov, opts) {
  if (opts && opts.bg) return opts.bg;
  switch (gov) {
    case 'absMonarchy': case 'constMonarchy': case 'oligarchy': return '#2a1a28';
    case 'junta': return '#1e2824';
    case 'communist': case 'councilRepublic': return '#2a1b1c';
    case 'fascist': case 'corporateState': return '#251e1b';
    case 'theocracy': return '#221c30';
    case 'technocracy': return '#162930';
    default: return '#192336';
  }
}

function portraitFallbackSVG(ch, opts) {
  opts = opts || {};
  const size = opts.size || 72;
  const gov = opts.gov || null;
  const rng = makeRng(ch.look || ch.id || 1);
  const G = ch.genes || null;
  let si = rng.int(0, SKIN_TONES.length - 1);
  if (G) si = Math.min(SKIN_TONES.length - 1, Math.floor(G.skin * SKIN_TONES.length));
  const FL = cultureLooks(ch.culture != null ? ch.culture : opts.culture != null ? opts.culture : (portraitCultureOf ? portraitCultureOf(ch) : null));
  if (FL) {
    const uS = G ? G.skin : makeRng((ch.look || ch.id || 1) ^ 0x2545f491)();
    si = Math.round(clamp(FL.tone + (uS - 0.5) * 2 * FL.spread, 0, 1) * (SKIN_TONES.length - 1));
  }
  const skin = SKIN_TONES[si];
  const age = ch.age || 40;
  let hci = rng.int(0, HAIR_COLORS.length - 1);
  if (G) hci = Math.min(HAIR_COLORS.length - 1, Math.floor(G.hair * HAIR_COLORS.length));
  const baseHair = HAIR_COLORS[hci];
  const grayness = clamp((age - 46) / 30, 0, 1) * rng.range(0.55, 1);
  const hair = grayness > 0.14 ? mixHex(baseHair, '#dcdad4', grayness) : baseHair;
  const hairHi = mixHex(hair, '#ffffff', 0.18);
  const hairLo = mixHex(hair, '#000000', 0.28);
  const female = !!ch.female;
  const faceW = rng.range(25.5, 30), faceH = rng.range(32.5, 37.5), jaw = rng.range(0.83, 0.97);
  const eyeY = 52 + rng.range(-1.4, 1.4), eyeGap = rng.range(10.5, 12.6);
  const eyeColor = ['#3d2a18', '#466a8a', '#536c3e', '#281910', '#5e4b38'][rng.int(0, 4)];
  const [cloth, accent, style] = outfitFor(ch, gov);
  const clothLo = mixHex(cloth, '#000000', 0.34);
  const clothHi = mixHex(cloth, '#ffffff', 0.14);
  const bg = backdropFor(gov, opts);
  const id = 'p' + (ch.id || 0) + '_' + (++_portraitUid);

  const skinHi = mixHex(skin, '#fff7ed', 0.20);
  const skinSh = mixHex(skin, '#38190d', 0.26);
  const skinDeep = mixHex(skin, '#240f08', 0.40);
  const traits = ch.traits || [];
  const stressed = (ch.loyalty != null && ch.loyalty < 30) || ch.stance === 'radical' || traits.includes('paranoid') || traits.includes('cruel');
  const warm = traits.includes('charismatic') || traits.includes('populist') || traits.includes('reformist');

  let s = `<svg class="portrait portrait-fb" width="${size}" height="${Math.round(size * 1.2)}" viewBox="0 0 100 120" role="img" aria-label="${esc(ch.name || '')}">`;
  s += `<defs>
    <clipPath id="${id}c"><rect x="1.5" y="1.5" width="97" height="117" rx="8.5"/></clipPath>
    <radialGradient id="${id}bg" cx="38%" cy="28%" r="76%">
      <stop offset="0" stop-color="${mixHex(bg, '#f2ddb2', 0.18)}"/>
      <stop offset=".65" stop-color="${bg}"/>
      <stop offset="1" stop-color="${mixHex(bg, '#000000', 0.45)}"/>
    </radialGradient>
    <radialGradient id="${id}sk" cx="38%" cy="32%" r="68%">
      <stop offset="0" stop-color="${skinHi}"/>
      <stop offset=".62" stop-color="${skin}"/>
      <stop offset="1" stop-color="${skinSh}"/>
    </radialGradient>
    <linearGradient id="${id}cl" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${clothHi}"/>
      <stop offset=".45" stop-color="${cloth}"/>
      <stop offset="1" stop-color="${clothLo}"/>
    </linearGradient>
    <linearGradient id="${id}hr" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${hairHi}"/>
      <stop offset=".45" stop-color="${hair}"/>
      <stop offset="1" stop-color="${hairLo}"/>
    </linearGradient>
  </defs>`;
  s += `<g clip-path="url(#${id}c)"><rect width="100" height="120" fill="url(#${id}bg)"/>`;

  const hairStyle = female
    ? rng.pick(['long', 'wavy', 'bob', 'bun', 'updo', 'short'])
    : (age > 56 && rng.chance(0.38) ? 'bald' : rng.pick(['short', 'side', 'slick', 'curly', 'receding', 'side']));
  if (hairStyle === 'long' || hairStyle === 'wavy') {
    const flare = hairStyle === 'wavy' ? 8 : 5;
    s += `<path d="M${50 - faceW - 3} 48 Q${50 - faceW - flare} 84 ${50 - faceW + 1} 104 L${50 + faceW - 1} 104 Q${50 + faceW + flare} 84 ${50 + faceW + 3} 48 Z" fill="${hairLo}"/>`;
  }

  s += `<path d="M6 120 Q9 94 33 89 L67 89 Q91 94 94 120 Z" fill="url(#${id}cl)"/>`;
  s += `<path d="M6 120 Q9 94 33 89 L39 91 Q20 98 18 120 Z" fill="#ffffff" opacity=".06"/>`;
  s += `<rect x="42" y="77" width="16" height="17" rx="5" fill="${skin}"/>`;
  s += `<path d="M42 78 Q50 86 58 78 L58 87 Q50 93 42 87 Z" fill="${skinDeep}" opacity=".45"/>`;

  if (style === 'suit') {
    s += `<path d="M39 89 L50 109 L61 89 Z" fill="${accent}"/>`;
    if (female && rng.chance(0.55)) {
      for (let i = -3; i <= 3; i++) s += `<circle cx="${50 + i * 3.1}" cy="${95.5 + (9 - i * i) * 0.35}" r="1.45" fill="#f7f2e4" stroke="#b9ad92" stroke-width="0.3"/>`;
    } else {
      const tie = ['#8a1f2d', '#1f3f85', '#24583b', '#684c1c', '#4b2a52'][rng.int(0, 4)];
      s += `<path d="M47.5 91 L52.5 91 L51.5 95 L48.5 95 Z" fill="${mixHex(tie, '#000000', 0.2)}"/>`;
      s += `<path d="M48.5 95 L51.5 95 L53.2 114 L50 119 L46.8 114 Z" fill="${tie}"/>`;
    }
    s += `<path d="M33 89 L46 113 L41 113 L29 94 Z M67 89 L54 113 L59 113 L71 94 Z" fill="${clothLo}"/>`;
    s += `<path d="M34 89 L44 108 L40 91 Z M66 89 L56 108 L60 91 Z" fill="${clothHi}" opacity=".35"/>`;
  } else if (style === 'uniform') {
    s += `<rect x="41" y="86" width="18" height="7" rx="1.5" fill="${clothLo}" stroke="${accent}" stroke-width="0.9"/>`;
    s += `<path d="M24 94 L66 120 L56 120 L18 98 Z" fill="${accent}" opacity=".35"/>`;
    s += `<rect x="13" y="92" width="19" height="5.5" rx="2.2" fill="${accent}" stroke="#5f4915" stroke-width="0.6"/>`;
    s += `<rect x="68" y="92" width="19" height="5.5" rx="2.2" fill="${accent}" stroke="#5f4915" stroke-width="0.6"/>`;
  } else if (style === 'tunic') {
    s += `<rect x="41" y="86" width="18" height="7.5" rx="1.5" fill="${clothLo}" stroke="${mixHex(cloth, '#ffffff', 0.15)}" stroke-width="0.6"/>`;
    s += `<rect x="43" y="88" width="4" height="2.4" fill="${accent}"/><rect x="53" y="88" width="4" height="2.4" fill="${accent}"/>`;
  } else if (style === 'robe') {
    s += `<path d="M37 89 Q50 99 63 89 L61 95 Q50 104 39 95 Z" fill="${accent}"/>`;
    s += `<path d="M40 94 L46 97 L44 120 L37 120 Z M60 94 L54 97 L56 120 L63 120 Z" fill="${accent}" opacity=".85"/>`;
    s += `<path d="M48.5 101 h3 v9 h-3 z M45.5 104 h9 v2.6 h-9 z" fill="#d4af37"/>`;
  } else if (style === 'royal') {
    s += `<path d="M27 91 Q50 103 73 91 L78 102 Q50 115 22 102 Z" fill="${accent}" stroke="#cbbd9c" stroke-width="0.7"/>`;
    s += `<path d="M35 104 Q50 114 65 104" stroke="#d4af37" stroke-width="2" fill="none" stroke-dasharray="3 2"/>`;
  } else {
    s += `<path d="M39 89 L50 100 L61 89 L58 95 L50 103 L42 95 Z" fill="${mixHex(cloth, '#e8e2d4', 0.28)}"/>`;
  }

  const earL = 50 - faceW + 0.8, earR = 50 + faceW - 0.8;
  s += `<ellipse cx="${earL}" cy="${eyeY + 3.5}" rx="3.8" ry="6.2" fill="${skin}" stroke="${skinSh}" stroke-width="0.6"/>`;
  s += `<ellipse cx="${earR}" cy="${eyeY + 3.5}" rx="3.8" ry="6.2" fill="${skinSh}" stroke="${skinDeep}" stroke-width="0.5"/>`;
  const chinY = 48 + faceH * jaw + 3.5;
  const top = 48 - faceH * 0.74;
  s += `<path d="M${50 - faceW} 48 Q${50 - faceW} ${48 + faceH * 0.94} 50 ${chinY} Q${50 + faceW} ${48 + faceH * 0.94} ${50 + faceW} 48 Q${50 + faceW} ${top} 50 ${top} Q${50 - faceW} ${top} ${50 - faceW} 48 Z" fill="url(#${id}sk)"/>`;

  if (hairStyle === 'bald') {
    s += `<path d="M${50 - faceW} 51 Q${50 - faceW - 1.5} 40 ${50 - faceW + 5} 37 L${50 - faceW + 3.5} 55 Z M${50 + faceW} 51 Q${50 + faceW + 1.5} 40 ${50 + faceW - 5} 37 L${50 + faceW - 3.5} 55 Z" fill="url(#${id}hr)"/>`;
  } else if (hairStyle === 'curly') {
    for (let i = 0; i < 10; i++) {
      const a = Math.PI * (0.04 + i / 9 * 0.92);
      s += `<circle cx="${50 - Math.cos(a) * (faceW - 1.5)}" cy="${47 - Math.sin(a) * (faceH * 0.71)}" r="${rng.range(5.6, 7.8)}" fill="url(#${id}hr)"/>`;
    }
  } else {
    const sideLen = hairStyle === 'bob' ? 74 : (hairStyle === 'long' || hairStyle === 'wavy') ? 70 : 54;
    const crownDrop = hairStyle === 'receding' ? 7 : 12;
    s += `<path d="M${50 - faceW - 1.5} ${sideLen} Q${50 - faceW - 4} ${top - 2} 50 ${top - 3.5} Q${50 + faceW + 4} ${top - 2} ${50 + faceW + 1.5} ${sideLen} L${50 + faceW - 1.5} ${sideLen} Q${50 + faceW - 1} ${top + crownDrop + 2} ${50 + faceW - 7} ${top + crownDrop - 1} L${50 - faceW + 7} ${top + crownDrop - 1} Q${50 - faceW + 1} ${top + crownDrop + 2} ${50 - faceW + 1.5} ${sideLen} Z" fill="url(#${id}hr)"/>`;
  }

  const browTilt = stressed ? 2.6 : warm ? -1.1 : rng.range(-0.9, 1.3);
  const browColor = mixHex(hair, '#000000', 0.25);
  for (const side of [-1, 1]) {
    const ex = 50 + side * eyeGap;
    s += `<path d="M${ex - 5.2} ${eyeY - 5.2 + (side < 0 ? browTilt : 0)} Q${ex} ${eyeY - 8.2} ${ex + 5.2} ${eyeY - 5.2 + (side > 0 ? browTilt : 0)}" stroke="${browColor}" stroke-width="2.1" fill="none" stroke-linecap="round"/>`;
    s += `<ellipse cx="${ex}" cy="${eyeY}" rx="4.4" ry="${stressed ? 2.2 : 2.7}" fill="#faf8f2"/>`;
    s += `<circle cx="${ex}" cy="${eyeY}" r="2.1" fill="${eyeColor}"/><circle cx="${ex}" cy="${eyeY}" r="0.95" fill="#121010"/><circle cx="${ex - 0.7}" cy="${eyeY - 0.7}" r="0.65" fill="#ffffff"/>`;
  }

  const noseLen = rng.range(9, 12.6);
  s += `<path d="M50 ${eyeY + 1.8} Q${48.5 - rng.range(0, 1.6)} ${eyeY + noseLen * 0.72} 46.8 ${eyeY + noseLen} Q50 ${eyeY + noseLen + 2.2} 53.2 ${eyeY + noseLen}" stroke="${skinSh}" stroke-width="1.15" fill="none" stroke-linecap="round"/>`;
  const mouthY = eyeY + noseLen + 7.8;
  const curve = stressed ? -2.2 : warm ? 2.8 : rng.range(-1.1, 1.8);
  const lipColor = female ? mixHex(skin, '#9c323a', 0.62) : mixHex(skin, '#622320', 0.52);
  s += `<path d="M43.5 ${mouthY} Q50 ${mouthY + curve} 56.5 ${mouthY}" stroke="${lipColor}" stroke-width="${female ? 2.3 : 1.7}" fill="none" stroke-linecap="round"/>`;

  s += `<rect x="1.5" y="1.5" width="97" height="117" rx="8.5" fill="none" stroke="#c9a45a" stroke-opacity=".42" stroke-width="1.6"/>`;
  s += '</g></svg>';
  return s;
}

// ------------------------------------------------------------------ public API

// Young children are shown as a cut-paper silhouette in a cameo, as families of the age had them made,
// until there are painted layers for children: the painted heads are adult faces.
const PORTRAIT_CHILD_AGE = 12;
const PORTRAIT_INFANT_AGE = 4;
function portraitHasChildHead(ch, opts) {
  if (!ch || ch.age == null || ch.age < PORTRAIT_INFANT_AGE) return false;
  const pack = PORTRAIT_PACKS.get((opts && opts.pack) || ch.pack || PORTRAIT_PACKS.getActive());
  const sex = ch.female ? 'female' : 'male';
  return !!(pack && pack.heads && pack.heads.child && pack.heads.child[sex] && pack.heads.child[sex].length);
}
function portraitChildSVG(ch, size) {
  const h = Math.round(size * 1.2), f = !!ch.female, a = clamp(ch.age || 0, 0, 11);
  const s = 0.82 + a / 11 * 0.18; // the figure grows with age
  const hair = f
    ? 'M38 30 C38 18 60 14 70 24 C76 30 76 40 72 46 C78 46 82 52 78 58 C74 62 68 58 68 54 L66 48 Z'
    : 'M38 30 C40 18 60 16 68 24 C72 28 72 34 70 38 L40 34 Z';
  const ribbon = f ? '<path d="M76 46 l8 -5 l-1 10 z" fill="#1b1512"/>' : '';
  return `<svg class="portrait portrait-child" viewBox="0 0 100 120" width="${size}" height="${h}" aria-hidden="true">
    <rect width="100" height="120" rx="6" fill="#2a2320"/><ellipse cx="50" cy="60" rx="40" ry="52" fill="#eadcc0" stroke="#b89a64" stroke-width="2.2"/>
    <g transform="translate(50 108) scale(${s.toFixed(2)}) translate(-50 -108)" fill="#1b1512">
      <path d="M44 28 C56 22 68 30 68 44 C68 50 66 54 64 58 L62 66 C62 70 64 72 70 74 C84 80 88 96 88 108 L18 108 C18 94 24 82 36 76 C42 73 44 70 44 66 L44 62 C40 62 38 60 38 57 L36 54 C35 52 36 51 37 50 L37 46 L34 44 C34 42 36 40 37 39 C37 33 39 30 44 28 Z"/>
      <path d="${hair}"/>${ribbon}
    </g></svg>`;
}

function portraitSVG(ch, opts) {
  opts = opts || {};
  const size = opts.size || 72;
  const h = Math.round(size * 1.2);
  if (ch && ch.age != null && ch.age < PORTRAIT_CHILD_AGE && !portraitHasChildHead(ch, opts)) {
    return `<span class="portrait-wrap" style="width:${size}px;height:${h}px" data-pname="${esc(ch.name || '')}" title="${esc((ch.name || '') + ', ' + ch.age)}">${portraitChildSVG(ch, size)}</span>`;
  }
  const svg = portraitFallbackSVG(ch, opts);
  const spec = portraitResolveSpec(ch, opts);

  if (typeof document === 'undefined') return svg;

  const cached = _portraitCache.get(spec.key);
  let overlay = '';
  if (cached && cached.dataUrl) {
    overlay = `<img class="portrait portrait-25d loaded" src="${cached.dataUrl}" alt="${esc(ch.name || '')}" decoding="async"/>`;
  } else {
    hydratePortraitSpec(spec);
  }
  return `<span class="portrait-wrap" style="width:${size}px;height:${h}px" data-pkey="${esc(spec.key)}" data-pname="${esc(ch.name || '')}">${svg}${overlay}</span>`;
}

function mixHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const chan = (p, sh) => (p >> sh) & 255;
  const m = sh => Math.round(chan(pa, sh) + (chan(pb, sh) - chan(pa, sh)) * t);
  return '#' + ((m(16) << 16) | (m(8) << 8) | m(0)).toString(16).padStart(6, '0');
}
