'use strict';
// Ruling houses and dynasties (ROADMAP "Ruling houses and dynasties", step 1: houses and families,
// and nothing else changes).
//
// Every reigning monarch belongs to a royal house, and every other head of government to a political
// family. A house is world-level (game.kin.houses), so it outlives a regime or a nation. Its people are
// kin records (game.kin.people): parents, spouse, children, birth and death, traits and skills that
// pass down, and genes for the portrait. A record linked to a character in office (charId) mirrors that
// character while it is in office; the rest are simulated here: they marry, have children, age and die.
//
// The rule for this step: nothing outside game.kin changes. Kin draw from their own random stream
// (seeded from the world seed plus "|kin"), have their own ids, write their own log, and only read the
// nations. The heir is still chosen by characters.js as before, so the fingerprints match main.
//
// house:  { id, name, kind: 'royal'|'political', seat (nation id), founded (month), founder, arms,
//           status: 'reigning'|'deposed'|'inOffice'|'political'|'extinct', members: [person ids], lastInOffice }
// person: { id, first, last, female, born, died, cause, house, father, mother, spouse, children: [],
//           traits: [], skills: {}, health, look, genes: { head, skin, hair }, face (facepack genes, see faceOf),
//           fert, charId, distant, lastBirth }

const HOUSE = {
  KIN_ID0: 1000000,        // kin ids start here, apart from the characters' ids
  ROYAL_CAP: 30,           // living people simulated per royal house; the farthest beyond it become distant
  POLITICAL_CAP: 8,        // ... per political family
  DORMANT_YEARS: 3,        // a political family out of office this long is forgotten
  LOG_KEEP: 400,
  CHILD_DEATH: 0.0008,     // monthly, under five: about one child in twenty (1950)
};

// Two inheritable traits that act only on health and death. Added after TRAIT_KEYS is built, so ordinary
// characters never draw them (as figures.js does with its command traits).
TRAITS.sickly = { name: 'Sickly', desc: 'Frail since childhood: poor health that fails early', inherit: 0.33, conflicts: ['robust'] };
TRAITS.robust = { name: 'Robust', desc: 'Strong constitution: rarely ill, ages well', inherit: 0.33, conflicts: ['sickly'] };

// The stream lives on the game as a hidden (non-enumerable) property, so copies of a game (structuredClone,
// saves) carry only its state, kin.rs, which is brought up to date after every month.
function kinRng(game) {
  if (!game._kinRng) {
    const r = makeRng(String(game.seed) + '|kin');
    if (game.kin && game.kin.rs != null) r.setState(game.kin.rs);
    Object.defineProperty(game, '_kinRng', { value: r, writable: true, configurable: true, enumerable: false });
  }
  return game._kinRng;
}

function kinPerson(game, id) { return id == null || !game.kin ? null : game.kin.people[id] || null; }
function kinHouse(game, id) { return id == null || !game.kin ? null : game.kin.houses[id] || null; }
function personOfChar(game, ch) { return ch && game.kin ? kinPerson(game, game.kin.byChar[ch.id]) : null; }
function personAge(game, p) { return Math.max(0, Math.floor(((p.died != null ? p.died : game.month) - p.born) / RHYTHM.YEAR)); }
function personAlive(p) { return p && p.died == null; }

function houseLog(game, h, text) {
  const L = game.kin.log;
  L.push({ m: game.month, h: h ? h.id : null, text });
  if (L.length > HOUSE.LOG_KEEP) L.splice(0, L.length - HOUSE.LOG_KEEP);
}

// The genes a portrait shows: the first three draws of the portrait's own random stream (portrait.js,
// portraitResolveSpec: head, skin tint, hair colour), so a character's children inherit what you see.
function genesFromLook(look, id) {
  const r = makeRng((look || id || 1) ^ 0x5f3759df);
  return { head: +r().toFixed(4), skin: +r().toFixed(4), hair: +r().toFixed(4) };
}

// The face a portrait is built from (facepack.js): which painted head gives the skull, the eyes, the nose
// and the mouth, the face's proportions, the eye colour, the hair's texture and the tendency to bald. Kept as
// a short string, one base-36 digit per gene (0..35), so a family of thousands stays small in a save.
// Someone with no recorded parents has a face drawn from their own look seed; a child is made from its
// parents' faces (inheritFace), so families resemble one another down the generations.
const FACE_GENE_KEYS = ['skull', 'eyes', 'nose', 'mouth', 'jaw', 'chin', 'cheek', 'noseL', 'noseW', 'eyeS', 'eyeGap', 'brow', 'mouthW', 'lips', 'ear', 'crown', 'eyeCol', 'curl', 'bald'];
const FACE_DISCRETE = { skull: 1, eyes: 1, nose: 1, mouth: 1 };
function faceFromLook(look) {
  const r = makeRng(((look || 1) ^ 0x3c6ef372) >>> 0);
  let s = '';
  for (let i = 0; i < FACE_GENE_KEYS.length; i++) s += Math.floor(r() * 36).toString(36);
  return s;
}
function faceGenes(str) {
  const g = {};
  for (let i = 0; i < FACE_GENE_KEYS.length; i++) g[FACE_GENE_KEYS[i]] = (parseInt(str[i] || 'i', 36) + 0.5) / 36;
  return g;
}
// The face string of a kin record or a character.
function faceOf(p) { return (p && p.face) || faceFromLook(p ? (p.look || p.id || 1) : 1); }
// A child's face from its parents': each painted part from one parent or the other, each proportion
// somewhere between the two, and now and then something of neither. Drawn from the child's own look seed,
// not the families' random stream, so nothing else about the family changes.
function inheritFace(look, father, mother, id) {
  look = look || id || 1;   // the same seed faceOf would use for this person
  const r = makeRng((look ^ 0x7f4a7c15) >>> 0);
  const a = father ? faceOf(father) : null, b = mother ? faceOf(mother) : null;
  const own = faceFromLook(look);
  let s = '';
  for (let i = 0; i < FACE_GENE_KEYS.length; i++) {
    const k = FACE_GENE_KEYS[i];
    const va = a ? parseInt(a[i], 36) : null, vb = b ? parseInt(b[i], 36) : null;
    const mine = parseInt(own[i], 36);
    let v;
    if (va == null && vb == null) v = mine;
    else if (va == null || vb == null) v = r() < 0.5 ? (va != null ? va : vb) : mine;
    else if (r() < 0.05) v = mine;
    else if (FACE_DISCRETE[k] || k === 'eyeCol') v = r() < 0.5 ? va : vb;
    else { const w = r(); v = Math.round(va * w + vb * (1 - w) + (r() - 0.5) * 4); }
    s += clamp(v, 0, 35).toString(36);
  }
  return s;
}

function makeArms(rng) {
  const tinct = ['#b8202a', '#1f4fa3', '#1d7a3a', '#5b2a86', '#141414', '#d9b233', '#e8e4da', '#8a3b12'];
  const t1 = rng.int(0, tinct.length - 1);
  let t2 = rng.int(0, tinct.length - 2); if (t2 >= t1) t2++;
  return { t1: tinct[t1], t2: tinct[t2], div: rng.pick(['plain', 'pale', 'fess', 'quarterly', 'bend', 'chevron']), charge: rng.pick(['none', 'star', 'cross', 'roundel', 'crown', 'lozenge']) };
}

function newPerson(game, o) {
  const K = game.kin, rng = kinRng(game);
  const female = o.female != null ? o.female : rng.chance(0.5);
  const p = {
    id: K.next++, first: o.first || makeFirstName(rng, female), last: o.last || makeSurname(rng), female,
    born: o.born, died: o.died != null ? o.died : null, cause: o.cause || null,
    house: o.house != null ? o.house : null, father: o.father != null ? o.father : null, mother: o.mother != null ? o.mother : null,
    spouse: null, children: [], traits: o.traits || [], skills: o.skills || {}, health: o.health != null ? o.health : Math.round(rng.range(70, 100)),
    look: o.look || rng.int(1, 2e9), genes: o.genes || null, fert: o.fert != null ? o.fert : (rng.chance(0.08) ? 0 : +rng.range(0.5, 1.3).toFixed(2)),
    charId: o.charId != null ? o.charId : null, distant: false, lastBirth: null,
  };
  if (!p.genes) p.genes = genesFromLook(p.look, p.id);
  if (!o.skills) for (const k of SKILL_KEYS) p.skills[k] = rng.int(2, 8);
  if (p.traits.includes('sickly')) p.health = Math.min(p.health, 70);
  K.people[p.id] = p;
  const h = kinHouse(game, p.house);
  if (h) h.members.push(p.id);
  if (p.father != null) { const f = kinPerson(game, p.father); if (f) f.children.push(p.id); }
  if (p.mother != null) { const m = kinPerson(game, p.mother); if (m) m.children.push(p.id); }
  return p;
}

// A kin record for a character in office: it copies what the character is, and follows it while linked.
function personFromChar(game, ch, o) {
  const rng = kinRng(game);
  const p = newPerson(game, Object.assign({
    first: ch.first, last: ch.last, female: !!ch.female, born: game.month - ch.age * RHYTHM.YEAR - rng.int(0, RHYTHM.YEAR - 1),
    traits: (ch.traits || []).slice(), skills: Object.assign({}, ch.skills), health: ch.health, look: ch.look, genes: genesFromLook(ch.look, ch.id),
    charId: ch.id,
  }, o || {}));
  game.kin.byChar[ch.id] = p.id;
  return p;
}

function marry(game, a, b) {
  a.spouse = b.id; b.spouse = a.id;
}

// A spouse from outside the house: from the nation's own upper classes, no house of their own.
function makeSpouse(game, p, born) {
  const s = newPerson(game, { female: !p.female, born, house: null });
  marry(game, p, s);
  return s;
}

function foundHouse(game, c, kind, name, ch) {
  const K = game.kin;
  const h = { id: K.nextHouse++, name, kind, seat: c.id, founded: game.month, founder: null, arms: makeArms(kinRng(game)),
    status: kind === 'royal' ? 'reigning' : 'inOffice', members: [], lastInOffice: game.month };
  K.houses[h.id] = h;
  return h;
}

// Children for a couple, born between two months, with ages that fit both parents.
function makeChildren(game, h, father, mother, n, fromBorn, toBorn) {
  const rng = kinRng(game), out = [];
  // Neither parent younger than sixteen at a birth, whichever of them the window was drawn from.
  for (const q of [father, mother]) if (q) fromBorn = Math.max(fromBorn, q.born + 16 * RHYTHM.YEAR);
  if (toBorn < fromBorn) return out;
  for (let i = 0; i < n; i++) {
    const born = rng.int(fromBorn, toBorn);
    out.push(birth(game, h, father, mother, born));
  }
  return out;
}

// A new person born to two parents (either may be null): skills, traits and genes partly from them.
function birth(game, h, father, mother, born) {
  const rng = kinRng(game);
  const parents = [father, mother].filter(Boolean);
  const blood = parents.find(q => q.house === (h && h.id)) || parents[0] || null;
  const skills = {};
  for (const k of SKILL_KEYS) {
    const avg = parents.length ? parents.reduce((s, q) => s + (q.skills[k] || 5), 0) / parents.length : 5;
    skills[k] = clamp(Math.round(0.4 * avg + 0.6 * rng.range(2, 8)), 1, 10);
  }
  const traits = [];
  for (const q of parents) for (const t of q.traits || []) {
    if (traits.includes(t) || !TRAITS[t]) continue;
    if (!rng.chance(TRAITS[t].inherit || 0.2)) continue;
    if (traits.some(o => (TRAITS[o].conflicts || []).includes(t) || (TRAITS[t].conflicts || []).includes(o))) continue;
    traits.push(t);
  }
  if (rng.chance(0.06)) { const t = rng.chance(0.5) ? 'sickly' : 'robust'; if (!traits.some(o => (TRAITS[o].conflicts || []).includes(t))) traits.push(t); }
  if (traits.length < 2 && rng.chance(0.5)) for (const t of pickTraits(rng, 1)) if (!traits.includes(t) && !traits.some(o => (TRAITS[o].conflicts || []).includes(t) || (TRAITS[t].conflicts || []).includes(o))) traits.push(t);
  const gene = k => {
    if (rng.chance(0.1) || !parents.length) return +rng().toFixed(4);
    return rng.pick(parents).genes[k];
  };
  const genes = { head: gene('head'), skin: gene('skin'), hair: gene('hair') };
  const child = newPerson(game, {
    last: blood ? blood.last : (h ? h.surname || h.name : undefined), born, house: h ? h.id : null,
    father: father ? father.id : null, mother: mother ? mother.id : null, skills, traits, genes,
  });
  child.face = inheritFace(child.look, father, mother, child.id);
  return child;
}

// ------------------------------------------------------------------ generating a family at the start

const YR = () => RHYTHM.YEAR;

// The ruler's family when a royal house first appears: parents, siblings and their children, a spouse,
// children and grandchildren, with ages that fit. The heir (a character already chosen) is placed in it:
// the ruler's eldest child where the ages allow, otherwise a younger brother or sister.
function generateRoyalFamily(game, c, h, R, heirCh) {
  const rng = kinRng(game), Y = YR(), now = game.month;
  const ra = personAge(game, R);
  // Parents
  const fBorn = R.born - rng.int(22, 38) * Y, mBorn = Math.min(fBorn + rng.int(-2, 10) * Y, R.born - 17 * Y); // a mother at least 17 at the birth
  const fAge = (now - fBorn) / Y, mAge = (now - mBorn) / Y;
  const father = newPerson(game, { female: false, last: R.last, born: fBorn, house: h.id,
    died: fAge > 78 || rng.chance(0.75) ? Math.min(now - 1, R.born + rng.int(15, Math.max(16, ra)) * Y) : null });
  const mother = newPerson(game, { female: true, born: mBorn, died: mAge > 82 || rng.chance(0.55) ? Math.min(now - 1, R.born + rng.int(10, Math.max(11, ra)) * Y) : null });
  marry(game, father, mother);
  R.father = father.id; R.mother = mother.id; father.children.push(R.id); mother.children.push(R.id);
  R.face = inheritFace(R.look, father, mother, R.id);
  h.founder = father.id;
  // Siblings (born while the mother was 18–42)
  const sibFrom = mBorn + 18 * Y, sibTo = mBorn + 42 * Y;
  const nSib = rng.int(0, 3);
  for (let i = 0; i < nSib; i++) {
    const s = birth(game, h, father, mother, rng.int(sibFrom, sibTo));
    if (s.born > now - 1) { s.born = now - rng.int(1, 5) * Y; }
    const sa = personAge(game, s);
    if (sa >= 20 && rng.chance(0.7)) {
      const sp = makeSpouse(game, s, s.born + rng.int(-4, 4) * Y);
      const fa = s.female ? sp : s, mo = s.female ? s : sp;
      makeChildren(game, h, fa, mo, rng.int(0, 3), mo.born + 19 * Y, Math.min(now - 1, mo.born + 40 * Y));
    }
  }
  // The heir
  let heirP = null;
  if (heirCh) {
    heirP = personFromChar(game, heirCh, { house: h.id, last: heirCh.last });
    if (heirCh.age <= ra - 17) {
      // the ruler's eldest child
      let sp = kinPerson(game, R.spouse);
      if (!sp) sp = makeSpouse(game, R, R.born + rng.int(-8, 4) * Y);
      const fa = R.female ? sp : R, mo = R.female ? R : sp;
      if (heirP.born < Math.max(mo.born, fa.born) + 16 * Y) heirP.born = Math.max(mo.born, fa.born) + 16 * Y;
      heirP.father = fa.id; heirP.mother = mo.id; fa.children.push(heirP.id); mo.children.push(heirP.id);
      heirP.face = inheritFace(heirP.look, fa, mo, heirP.id);
    } else {
      heirP.father = father.id; heirP.mother = mother.id; father.children.push(heirP.id); mother.children.push(heirP.id);
      heirP.face = inheritFace(heirP.look, father, mother, heirP.id);
      if (heirP.born < mBorn + 16 * Y) heirP.born = mBorn + 16 * Y;
    }
  }
  // The ruler's own spouse and children (younger than the heir when the heir is one of them)
  if (!kinPerson(game, R.spouse) && ra >= 22 && rng.chance(0.85)) makeSpouse(game, R, R.born + rng.int(-8, 4) * Y);
  const sp = kinPerson(game, R.spouse);
  if (sp) {
    const fa = R.female ? sp : R, mo = R.female ? R : sp;
    const first = heirP && heirP.father === fa.id ? heirP.born + Y : mo.born + 19 * Y;
    const kids = makeChildren(game, h, fa, mo, rng.int(heirP && heirP.father === fa.id ? 0 : 1, 3), first, Math.min(now - 1, mo.born + 41 * Y));
    for (const k of kids.concat(heirP && heirP.father === fa.id ? [heirP] : [])) {
      if (personAge(game, k) >= 21 && k.spouse == null && rng.chance(0.6)) {
        const ks = makeSpouse(game, k, k.born + rng.int(-4, 4) * Y);
        const kf = k.female ? ks : k, km = k.female ? k : ks;
        makeChildren(game, h, kf, km, rng.int(0, 2), km.born + 19 * Y, Math.min(now - 1, km.born + 38 * Y));
      }
    }
  }
}

// A political family: the leader, a spouse and their children.
function generatePoliticalFamily(game, c, h, L) {
  const rng = kinRng(game), Y = YR(), now = game.month;
  const la = personAge(game, L);
  if (la >= 25 && rng.chance(0.75)) {
    const sp = makeSpouse(game, L, L.born + rng.int(-6, 4) * Y);
    const fa = L.female ? sp : L, mo = L.female ? L : sp;
    makeChildren(game, h, fa, mo, rng.int(0, 3), mo.born + 20 * Y, Math.min(now - 1, mo.born + 40 * Y));
  }
}

// ------------------------------------------------------------------ keeping up with the nations

// Who holds the crown or office in a nation, by regime: { ruler, heir, kind }.
function houseSeatsOf(c) {
  if (c.gov === 'absMonarchy') return { ruler: c.leader, heir: c.heir, kind: 'royal' };
  if (c.gov === 'constMonarchy') return { ruler: c.monarch, heir: null, kind: 'royal', pm: c.leader };
  return { ruler: c.leader, heir: null, kind: 'political' };
}

function houseNameFor(c, ch, kind) {
  if (kind === 'royal') return (c.gov === 'absMonarchy' && c.dynasty) || ch.last;
  return ch.last;
}

// Links a character in office to a house: an existing house of the same name in this nation, or a new one.
// A character who has just come into office in an existing house is placed as the previous holder's child
// where the ages allow, otherwise as a younger sibling or a nephew.
function linkChar(game, c, ch, kind, role) {
  if (!ch) return null;
  const known = personOfChar(game, ch);
  if (known) return known;
  const K = game.kin, Y = YR();
  const name = houseNameFor(c, ch, kind);
  let h = null;
  for (const id of K.bySeat[c.id] || []) { const x = K.houses[id]; if (x.kind === kind && x.name === name && x.status !== 'extinct') { h = x; break; } }
  if (!h) {
    h = foundHouse(game, c, kind, name, ch);
    (K.bySeat[c.id] = K.bySeat[c.id] || []).push(h.id);
    const p = personFromChar(game, ch, { house: h.id });
    if (kind === 'royal' && role === 'ruler') generateRoyalFamily(game, c, h, p, c.gov === 'absMonarchy' ? c.heir : null);
    else if (kind === 'political') generatePoliticalFamily(game, c, h, p);
    if (h.founder == null) h.founder = p.id;
    houseLog(game, h, `The House of ${h.name} ${kind === 'royal' ? 'holds the throne of' : 'rises in'} ${c.name}.`);
    return p;
  }
  const p = personFromChar(game, ch, { house: h.id });
  // Place them in the tree: a child of the eldest living member at least 17 years older, else a sibling's line.
  const cands = h.members.map(id => K.people[id]).filter(q => q.id !== p.id && q.born <= p.born - 17 * Y && q.born >= p.born - 50 * Y);
  cands.sort((a, b) => (personAlive(b) - personAlive(a)) || (a.born - b.born));
  const par = cands[0];
  if (par) {
    let other = kinPerson(game, par.spouse);
    if (!other) other = makeSpouse(game, par, Math.min(par.born + kinRng(game).int(-5, 5) * Y, p.born - 17 * Y)); // old enough to be the parent
    const fa = par.female ? other : par, mo = par.female ? par : other;
    p.father = fa.id; p.mother = mo.id; fa.children.push(p.id); mo.children.push(p.id);
    p.face = inheritFace(p.look, fa, mo, p.id);
  }
  houseLog(game, h, `${p.first} ${p.last} ${role === 'heir' ? 'is named heir' : 'comes to the throne'} of ${c.name}.`);
  return p;
}

// Called from characters.js when a character in office dies (no random draws, nothing else changes).
function houseCharDied(game, ch, cause) {
  if (!game.kin || !ch) return;
  const p = personOfChar(game, ch);
  if (!p || p.died != null) return;
  p.died = game.month; p.cause = cause || null;
  syncFromChar(p, ch);
  delete game.kin.byChar[ch.id];
  p.charId = null;
  const h = kinHouse(game, p.house);
  houseLog(game, h, `${p.first} ${p.last} has died at ${personAge(game, p)}.`);
  if (game.player != null && h && h.seat === game.player) toastPlayer(game, `${p.first} ${p.last} of the House of ${h.name} has died.`, 'bad');
}

function syncFromChar(p, ch) {
  p.first = ch.first; p.traits = (ch.traits || []).slice(); p.skills = Object.assign({}, ch.skills); p.health = Math.round(ch.health);
}

function findChar(c, id) {
  if (id == null) return null;
  for (const ch of [c.leader, c.heir, c.monarch]) if (ch && ch.id === id) return ch;
  return null;
}

// Saves leave out the fields that are at their defaults (most of a family's records), and loading puts them back.
const KIN_DEFAULTS = { died: null, cause: null, house: null, father: null, mother: null, spouse: null, charId: null, distant: false, lastBirth: null };
function kinForSave(game) {
  const K = game.kin;
  if (!K) return null;
  const people = {};
  for (const id in K.people) {
    const p = K.people[id], o = {};
    for (const k in p) {
      if (k in KIN_DEFAULTS && p[k] === KIN_DEFAULTS[k]) continue;
      if ((k === 'children' || k === 'traits') && !p[k].length) continue;
      o[k] = p[k];
    }
    people[id] = o;
  }
  return Object.assign({}, K, { people, rs: game._kinRng ? game._kinRng.getState() : K.rs });
}
function kinFromSave(kin) {
  if (!kin) return null;
  for (const id in kin.people) {
    const p = kin.people[id];
    for (const k in KIN_DEFAULTS) if (!(k in p)) p[k] = KIN_DEFAULTS[k];
    if (!p.children) p.children = [];
    if (!p.traits) p.traits = [];
  }
  return kin;
}

function ensureHouses(game) {
  if (game.kin) return game.kin;
  game.kin = { houses: {}, people: {}, byChar: {}, bySeat: {}, next: HOUSE.KIN_ID0, nextHouse: 1, log: [], rs: null };
  for (const c of game.countries) if (c.alive) syncNation(game, c);
  game.kin.rs = kinRng(game).getState();
  return game.kin;
}

function syncNation(game, c) {
  const S = houseSeatsOf(c);
  const R = linkChar(game, c, S.ruler, S.kind, 'ruler');
  if (S.heir) linkChar(game, c, S.heir, 'royal', 'heir');
  if (S.pm) linkChar(game, c, S.pm, 'political', 'ruler');
  const K = game.kin;
  // Who is in office now; who has left it.
  const holders = new Set([S.ruler, S.heir, S.pm].filter(Boolean).map(ch => ch.id));
  for (const id of K.bySeat[c.id] || []) {
    const h = K.houses[id];
    let inOffice = false;
    for (const pid of h.members) {
      const p = K.people[pid];
      if (p.charId == null) continue;
      if (holders.has(p.charId) && p.died == null) {
        inOffice = true;
        const ch = findChar(c, p.charId) || (S.pm && S.pm.id === p.charId ? S.pm : null);
        if (ch) syncFromChar(p, ch);
      } else if (p.died == null) {
        // Left office alive (a coup, a lost election, a revolution): from now on simulated here.
        delete K.byChar[p.charId];
        p.charId = null;
      }
    }
    const ruling = R && R.house === h.id;
    if (h.kind === 'royal') {
      const was = h.status;
      h.status = ruling ? 'reigning' : livingMembers(game, h).length ? 'deposed' : 'extinct';
      if (was === 'reigning' && h.status === 'deposed') houseLog(game, h, `The House of ${h.name} has lost the throne of ${c.name}.`);
    } else {
      h.status = inOffice ? 'inOffice' : livingMembers(game, h).length ? 'political' : 'extinct';
    }
    if (inOffice) h.lastInOffice = game.month;
  }
}

function firstAliveId(game) { for (const c of game.countries) if (c.alive) return c.id; return -1; }

function livingMembers(game, h) { return h.members.map(id => game.kin.people[id]).filter(p => p.died == null); }

// ------------------------------------------------------------------ the monthly life of a family

function kinDeathChance(game, p) {
  const age = personAge(game, p);
  let d = deathChance({ age, health: p.health });
  if (age < 5) d += HOUSE.CHILD_DEATH;
  if (p.traits.includes('sickly')) d *= 2.2;
  if (p.traits.includes('robust')) d *= 0.6;
  return perStepChance(d);
}

function yearlyBirthChance(age) {
  return age < 16 || age > 45 ? 0 : age < 20 ? 0.2 : age < 30 ? 0.25 : age < 35 ? 0.15 : age < 40 ? 0.08 : 0.03;
}

function tickHouses(game, c) {
  const K = ensureHouses(game);
  // Once a year, political families of nations that no longer exist are forgotten.
  if (game.month % RHYTHM.YEAR === 0 && c.id === firstAliveId(game)) {
    for (const sid in K.bySeat) if (!(game.countries[sid] || {}).alive) for (const hid of K.bySeat[sid].slice()) { const h = K.houses[hid]; if (h && h.kind === 'political') forgetHouse(game, h); }
  }
  syncNation(game, c);
  const rng = kinRng(game), Y = YR(), yearly = game.month % RHYTHM.YEAR === 0;
  const isP = game.player === c.id;
  for (const hid of (K.bySeat[c.id] || []).slice()) {
    const h = K.houses[hid];
    if (!h) continue;
    if (h.status === 'extinct') { if (h.kind === 'political') forgetHouse(game, h); continue; }
    if (h.kind === 'political' && h.status !== 'inOffice' && game.month - h.lastInOffice > HOUSE.DORMANT_YEARS * Y) { forgetHouse(game, h); continue; }
    const living = livingMembers(game, h).filter(p => !p.distant);
    // Spouses from outside live with them: they age, die and bear children too.
    const people = living.slice();
    for (const p of living) { const s = kinPerson(game, p.spouse); if (s && s.died == null && s.house !== h.id) people.push(s); }
    for (const p of people) {
      if (p.charId != null) continue; // in office: characters.js decides their health and death
      const age = personAge(game, p);
      if (yearly && age > 60) p.health = Math.max(0, Math.round(p.health - rng.range(0, p.traits.includes('sickly') ? 5 : 3)));
      if (rng.chance(kinDeathChance(game, p))) {
        p.died = game.month; p.cause = age < 5 ? 'in childhood' : null;
        if (p.house === h.id && (age >= 5 || isP)) houseLog(game, h, age < 5 ? `${p.first}, a child of the House of ${h.name}, has died.` : `${p.first} ${p.last} has died at ${age}.`);
        if (isP && p.house === h.id && age >= 16) toastPlayer(game, `${p.first} ${p.last} of the House of ${h.name} has died at ${age}.`, 'info');
      }
    }
    for (const p of living) {
      if (p.died != null) continue;
      // A political family is the office holder's household: only their own couple marries and has children
      // here (political dynasties come with step 7).
      if (h.kind === 'political' && p.charId == null && !(kinPerson(game, p.spouse) || {}).charId) continue;
      const age = personAge(game, p);
      // Marriage: most marry by thirty, to a spouse from the nation's upper classes.
      if (p.spouse == null || !personAlive(kinPerson(game, p.spouse))) {
        if (age >= 18 && age <= 45 && rng.chance(perYear(age < 30 ? 0.14 : 0.05))) {
          makeSpouse(game, p, p.born + rng.int(-6, 5) * Y);
          houseLog(game, h, `${p.first} ${p.last} marries.`);
        }
        continue;
      }
      // Births, counted once per couple, on the wife's side.
      const s = kinPerson(game, p.spouse);
      const wife = p.female ? p : s, husband = p.female ? s : p;
      if (wife === s && s.house === h.id) continue; // both in the house: counted from the wife
      if (!personAlive(wife) || !personAlive(husband)) continue;
      if (wife.lastBirth != null && game.month - wife.lastBirth < Y) continue;
      const chance = yearlyBirthChance(personAge(game, wife)) * Math.min(1.3, wife.fert * husband.fert);
      if (chance > 0 && rng.chance(perYear(chance))) {
        const kid = birth(game, h, husband, wife, game.month);
        wife.lastBirth = game.month;
        if (rng.chance(1 / 80)) birth(game, h, husband, wife, game.month);
        const parent = p.house === h.id ? p : s;
        houseLog(game, h, `A ${kid.female ? 'daughter' : 'son'}, ${kid.first}, is born to ${parent.first} ${parent.last}.`);
        if (isP && (parent.charId != null || h.kind === 'royal')) toastPlayer(game, `A ${kid.female ? 'daughter' : 'son'}, ${kid.first}, is born to ${parent.first} ${parent.last}.`, 'good');
      }
    }
    trimHouse(game, h, c);
  }
  K.rs = rng.getState();
}

// A political family long out of office is forgotten: its records go, so saves stay small. Royal houses
// are kept for good (their claims will matter, step 4).
function forgetHouse(game, h) {
  const K = game.kin;
  for (const pid of h.members) {
    const p = K.people[pid];
    if (!p) continue;
    if (p.charId != null) return; // someone still in office: keep it
  }
  for (const pid of h.members) {
    const p = K.people[pid];
    if (!p) continue;
    const s = K.people[p.spouse];
    if (s && s.house == null) delete K.people[s.id];
    delete K.people[pid];
  }
  delete K.houses[h.id];
  K.bySeat[h.seat] = (K.bySeat[h.seat] || []).filter(id => id !== h.id);
}

// Kinship distance from the house's ruler or office holder (parents, children and spouses are one step).
function kinDistances(game, h, from) {
  const dist = new Map([[from.id, 0]]), queue = [from];
  while (queue.length) {
    const p = queue.shift(), d = dist.get(p.id);
    for (const id of [p.father, p.mother, p.spouse].concat(p.children)) {
      if (id == null || dist.has(id)) continue;
      const q = game.kin.people[id];
      if (!q) continue;
      dist.set(id, d + 1); queue.push(q);
    }
  }
  return dist;
}

function houseAnchor(game, h, c) {
  const S = houseSeatsOf(c);
  for (const ch of [S.ruler, S.pm]) { const p = personOfChar(game, ch); if (p && p.house === h.id) return p; }
  const living = livingMembers(game, h);
  return living.sort((a, b) => a.born - b.born)[0] || null;
}

function trimHouse(game, h, c) {
  const cap = h.kind === 'royal' ? HOUSE.ROYAL_CAP : HOUSE.POLITICAL_CAP;
  const living = livingMembers(game, h).filter(p => !p.distant);
  if (living.length <= cap) return;
  const anchor = houseAnchor(game, h, c);
  if (!anchor) return;
  const dist = kinDistances(game, h, anchor);
  living.filter(p => p.charId == null).sort((a, b) => (dist.get(b.id) || 99) - (dist.get(a.id) || 99) || a.born - b.born)
    .slice(0, living.length - cap).forEach(p => { p.distant = true; });
}

// ------------------------------------------------------------------ reading a house (for the interface)

function housesOf(game, c) {
  if (!game.kin) return [];
  return (game.kin.bySeat[c.id] || []).map(id => game.kin.houses[id]);
}

function reigningHouse(game, c) {
  const S = houseSeatsOf(c);
  const p = personOfChar(game, S.ruler);
  return p ? kinHouse(game, p.house) : null;
}

// The line by blood under male-preference (sons before daughters, elder before younger, a line's children
// before the next sibling), for display only in this step: the heir characters.js chose comes first.
function lineOfSuccession(game, h, c, max) {
  max = max || 8;
  const S = houseSeatsOf(c);
  const ruler = personOfChar(game, S.ruler);
  if (!ruler || ruler.house !== h.id) return [];
  const out = [], seen = new Set([ruler.id]);
  const heir = personOfChar(game, S.heir);
  if (heir && heir.died == null) { out.push(heir); seen.add(heir.id); }
  const kids = p => p.children.map(id => game.kin.people[id]).filter(q => q && q.house === h.id)
    .sort((a, b) => (a.female - b.female) || (a.born - b.born));
  const walk = p => {
    for (const k of kids(p)) {
      if (out.length >= max) return;
      if (!seen.has(k.id)) { seen.add(k.id); if (k.died == null) out.push(k); }
      walk(k);
    }
  };
  walk(ruler);
  // Then the ruler's siblings' lines, then the parents' siblings'.
  let up = kinPerson(game, ruler.father) || kinPerson(game, ruler.mother);
  for (let g = 0; g < 3 && up && out.length < max; g++) { walk(up); up = kinPerson(game, up.father) || kinPerson(game, up.mother); }
  return out.slice(0, max);
}

// "son", "granddaughter", "brother", "nephew", "aunt", "cousin": how p is related to the anchor.
function kinLabel(game, anchor, p) {
  if (!anchor || !p) return '';
  if (p.id === anchor.id) return 'head of the house';
  if (p.id === anchor.spouse) return p.female ? 'wife' : 'husband';
  const g = p.female;
  const par = q => [q.father, q.mother].filter(x => x != null);
  if (par(anchor).includes(p.id)) return g ? 'mother' : 'father';
  if (par(p).includes(anchor.id)) return g ? 'daughter' : 'son';
  const anchorPar = par(anchor), pPar = par(p);
  if (pPar.some(x => anchorPar.includes(x))) return g ? 'sister' : 'brother';
  if (pPar.some(x => { const q = kinPerson(game, x); return q && par(q).includes(anchor.id); })) return g ? 'granddaughter' : 'grandson';
  if (pPar.some(x => { const q = kinPerson(game, x); return q && par(q).some(y => anchorPar.includes(y)); })) return g ? 'niece' : 'nephew';
  if (anchorPar.some(x => { const q = kinPerson(game, x); return q && par(q).some(y => pPar.includes(y)); })) return g ? 'aunt' : 'uncle';
  if (anchorPar.some(x => { const q = kinPerson(game, x); return q && par(q).includes(p.id); })) return g ? 'grandmother' : 'grandfather';
  const sp = kinPerson(game, p.spouse);
  if (sp && sp.house === anchor.house && sp.id !== anchor.id) { const l = kinLabel(game, anchor, sp); return l ? `${l}'s ${g ? 'wife' : 'husband'}` : ''; }
  return p.house === anchor.house ? 'cousin' : '';
}
