'use strict';
// Ruling houses and dynasties (ROADMAP "Ruling houses and dynasties", steps 1 and 2: houses and
// families, and the crown passes within the family).
//
// Every reigning monarch belongs to a royal house, and every other head of government to a political
// family. A house is world-level (game.kin.houses), so it outlives a regime or a nation. Its people are
// kin records (game.kin.people): parents, spouse, children, birth and death, traits and skills that
// pass down, and genes for the portrait. A record linked to a character in office (charId) mirrors that
// character while it is in office; the rest are simulated here: they marry, have children, age and die.
//
// Kin draw from their own random stream (seeded from the world seed plus "|kin"), have their own ids and
// keep their own records (game.kin.records, capped apart from the chronicle).
//
// Step 2: the crown passes within the family. The heir of an absolute monarchy is the first living member
// in the line of succession (lineOfSuccession), made a character when they become heir; when a monarch dies
// the next in line takes the throne (crownPasses). A monarch under sixteen reigns through a regent, the chief
// minister, who sits in c.leader while the child is held in c.monarch (c.regency). With no one of the blood
// left, the old disputed succession decides (characters.js, leaderDies) and a new house takes the throne.
// The crowned head keeps the crown when the monarchy changes its form (crownedLeader, crownedMonarch).
//
// house:  { id, name, kind: 'royal'|'political', seat (nation id), founded (month), founder, arms,
//           status: 'reigning'|'deposed'|'inOffice'|'political'|'extinct', members: [person ids], lastInOffice,
//           head (person id of the member who holds or last held the crown) }
// record: { m (month), t (type), h (house id), c (nation id), who: [person ids], d: { ... } }
// person: { id, first, last, female, born, died, cause, house, father, mother, spouse, children: [],
//           traits: [], skills: {}, health, look, genes: { head, skin, hair }, fert, charId, distant, lastBirth }

const HOUSE = {
  KIN_ID0: 1000000,        // kin ids start here, apart from the characters' ids
  ROYAL_CAP: 30,           // living people simulated per royal house; the farthest beyond it become distant
  POLITICAL_CAP: 8,        // ... per political family
  DORMANT_YEARS: 3,        // a political family out of office this long is forgotten
  RECORDS_KEEP: 1500,      // the houses' own records, apart from the chronicle's
  MAJORITY: 16,            // a monarch younger than this reigns through a regent
  CLAIM_YEARS: 40,         // a deposed house is remembered this long: a new monarchy calls its head back
  CRISIS_STABILITY: 15,    // a throne with no heir of the blood: what the struggle for it costs (as leaderDies)
  STRANGER_CROWN: 15,      // a constitutional crown offered to a new house: points of the crown's popularity lost
};

// The records that are kept longest when the store is full.
const HOUSE_MAJOR = { founded: 1, succession: 1, regency: 1, majority: 1, crisis: 1, fall: 1, restored: 1, extinct: 1, newHouse: 1, wedding: 1, invited: 1, annulled: 1, tieBroken: 1 };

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

// The houses' own records: what happened (t), to which house, in which nation, to whom (kin ids) and a
// few facts (d). Data, not sentences: houseRecordText writes the sentence when it is read. When the store
// is full the oldest everyday record (a birth, a marriage, a death) goes first.
function houseRecord(game, h, t, who, d) {
  const L = game.kin.records;
  const r = { m: game.month, t, h: h ? h.id : null, c: h ? h.seat : null, who: (who || []).map(p => (p && p.id != null ? p.id : p)).filter(x => x != null) };
  if (d) r.d = d;
  L.push(r);
  if (L.length > HOUSE.RECORDS_KEEP) { const i = L.findIndex(x => !HOUSE_MAJOR[x.t]); L.splice(i >= 0 ? i : 0, 1); }
  return r;
}

// Reads the records: by house, nation, type (a string or a list) and since a month.
function houseRecordsOf(game, f) {
  f = f || {};
  if (!game.kin) return [];
  const types = f.t == null ? null : Array.isArray(f.t) ? f.t : [f.t];
  return game.kin.records.filter(r => (f.h == null || r.h === f.h) && (f.c == null || r.c === f.c) && (!types || types.includes(r.t)) && (f.since == null || r.m >= f.since));
}

function houseRecordText(game, r) {
  const K = game.kin, d = r.d || {};
  const P = i => K.people[r.who[i]];
  const nm = p => (p ? `${p.first} ${p.last}` : 'someone');
  const h = K.houses[r.h], hn = h ? h.name : d.house || '?';
  const c = game.countries[r.c], cn = c ? c.name : 'the realm';
  switch (r.t) {
    case 'founded': return `The House of ${hn} holds the throne of ${cn}.`;
    case 'rises': return `The ${hn} family rises in ${cn}.`;
    case 'accession': return `${nm(P(0))} comes to the throne of ${cn}.`;
    case 'heir': return P(1) ? `${nm(P(0))} is now heir to the throne of ${cn}, ahead of ${nm(P(1))}.` : `${nm(P(0))} is now heir to the throne of ${cn}.`;
    case 'noHeir': return `The throne of ${cn} has no heir of the blood.`;
    case 'death': return d.child ? `${P(0) ? P(0).first : 'A child'}, a child of the House of ${hn}, has died.` : `${nm(P(0))} has died at ${d.age}.`;
    case 'marriage': return P(1) ? `${nm(P(0))} marries ${nm(P(1))}.` : `${nm(P(0))} marries.`;
    case 'birth': return `A ${P(0) && P(0).female ? 'daughter' : 'son'}, ${P(0) ? P(0).first : '?'}, is born to ${nm(P(1))}.`;
    case 'fall': return `The House of ${hn} has lost the throne of ${cn}.`;
    case 'succession': return `${nm(P(0))}${d.rel ? ', ' + d.rel + ' of ' + nm(P(1)) + ',' : ''} succeeds to the throne of ${cn}${d.age != null ? ' at ' + d.age : ''}${d.rel ? '' : ' after ' + nm(P(1))}.`;
    case 'regency': return `A regency: ${d.regent || 'the chief minister'} governs ${cn} for ${nm(P(0))}, aged ${d.age}.`;
    case 'regent': return `${d.regent || 'A new regent'} takes over the regency for ${nm(P(0))}.`;
    case 'majority': return `${nm(P(0))} comes of age and takes the government of ${cn} in hand. The regency ends.`;
    case 'crisis': return `No one of the blood is left to follow ${nm(P(0))}: the line of the House of ${hn} has failed${d.winner ? ', and ' + d.winner + ' takes the throne' : ''}.`;
    case 'newHouse': return `The crown of ${cn} is offered to ${d.name || 'a new house'}.`;
    case 'restored': return `${nm(P(0))} of the House of ${hn} is called back to the throne of ${cn}.`;
    case 'keeps': return `${nm(P(0))} keeps the crown of ${cn} under the new order.`;
    case 'note': return d.text || '';
    // Marriages between houses and the crowns they bring (matches.js).
    default: return typeof matchRecordText === 'function' ? matchRecordText(game, r) : '';
  }
}

// The genes a portrait shows: the first three draws of the portrait's own random stream (portrait.js,
// portraitResolveSpec: head, skin tint, hair colour), so a character's children inherit what you see.
function genesFromLook(look, id) {
  const r = makeRng((look || id || 1) ^ 0x5f3759df);
  return { head: +r().toFixed(4), skin: +r().toFixed(4), hair: +r().toFixed(4) };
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
function birth(game, h, father, mother, born, female) {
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
  return newPerson(game, {
    female, last: blood ? blood.last : (h ? h.surname || h.name : undefined), born, house: h ? h.id : null,
    father: father ? father.id : null, mother: mother ? mother.id : null, skills, traits, genes,
  });
}

// ------------------------------------------------------------------ generating a family at the start

const YR = () => RHYTHM.YEAR;

// The ruler's family when a royal house first appears: parents, siblings and their children, a spouse,
// children and grandchildren, with ages that fit. The heir is then whoever stands first in line (syncHeir).
function generateRoyalFamily(game, c, h, R) {
  const rng = kinRng(game), Y = YR(), now = game.month;
  const ra = personAge(game, R);
  // Parents
  const fBorn = R.born - rng.int(22, 38) * Y, mBorn = Math.min(fBorn + rng.int(-2, 10) * Y, R.born - 17 * Y); // a mother at least 17 at the birth
  const mAge = (now - mBorn) / Y;
  // The father is dead: the crown came from him.
  const father = newPerson(game, { female: false, last: R.last, born: fBorn, house: h.id,
    died: Math.min(now - 1, R.born + rng.int(15, Math.max(16, ra)) * Y) });
  const mother = newPerson(game, { female: true, born: mBorn, died: mAge > 82 || rng.chance(0.55) ? Math.min(now - 1, R.born + rng.int(10, Math.max(11, ra)) * Y) : null });
  marry(game, father, mother);
  R.father = father.id; R.mother = mother.id; father.children.push(R.id); mother.children.push(R.id);
  h.founder = father.id;
  // Siblings (born while the mother was 18–42). No one who would have had the crown before the ruler:
  // under male preference a queen has no brothers and a king no elder brother; no elder sibling of the
  // same sex, and under primogeniture none at all.
  const sibFrom = mBorn + 18 * Y, sibTo = mBorn + 42 * Y;
  const nSib = rng.int(0, 3), eldest = successionRule(c) === 'primogeniture';
  for (let i = 0; i < nSib; i++) {
    const s = birth(game, h, father, mother, rng.int(sibFrom, sibTo), !eldest && R.female ? true : undefined);
    if (s.born > now - 1) { s.born = now - rng.int(1, 5) * Y; }
    if (s.born <= R.born && (eldest || s.female === R.female || !s.female)) s.born = Math.min(now - 1, R.born + rng.int(1, 6) * Y);
    const sa = personAge(game, s);
    if (sa >= 20 && rng.chance(0.7)) {
      const sp = makeSpouse(game, s, s.born + rng.int(-4, 4) * Y);
      const fa = s.female ? sp : s, mo = s.female ? s : sp;
      makeChildren(game, h, fa, mo, rng.int(0, 3), mo.born + 19 * Y, Math.min(now - 1, mo.born + 40 * Y));
    }
  }
  // The ruler's own spouse, children and grandchildren
  if (ra >= 22 && rng.chance(0.85)) makeSpouse(game, R, R.born + rng.int(-8, 4) * Y);
  const sp = kinPerson(game, R.spouse);
  if (sp) {
    const fa = R.female ? sp : R, mo = R.female ? R : sp;
    const kids = makeChildren(game, h, fa, mo, rng.int(1, 3), mo.born + 19 * Y, Math.min(now - 1, mo.born + 41 * Y));
    for (const k of kids) {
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
  if (c.gov === 'absMonarchy') return c.regency && c.monarch ? { ruler: c.monarch, heir: c.heir, kind: 'royal', regent: c.leader } : { ruler: c.leader, heir: c.heir, kind: 'royal' };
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
    if (kind === 'royal' && role === 'ruler') generateRoyalFamily(game, c, h, p);
    else if (kind === 'political') generatePoliticalFamily(game, c, h, p);
    if (h.founder == null) h.founder = p.id;
    if (kind === 'royal') h.head = p.id;
    houseRecord(game, h, kind === 'royal' ? 'founded' : 'rises', [p]);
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
  }
  houseRecord(game, h, 'accession', [p]);
  return p;
}

// Called from characters.js when a character in office dies (no random draws). Returns their kin record.
function houseCharDied(game, ch, cause) {
  if (!game.kin || !ch) return null;
  const p = personOfChar(game, ch);
  if (!p || p.died != null) return null;
  p.died = game.month; p.cause = cause || null;
  syncFromChar(p, ch);
  delete game.kin.byChar[ch.id];
  p.charId = null;
  const h = kinHouse(game, p.house);
  houseRecord(game, h, 'death', [p], { age: personAge(game, p) });
  if (game.player != null && h && h.seat === game.player) toastPlayer(game, `${p.first} ${p.last} of the House of ${h.name} has died.`, 'bad');
  return p;
}

function syncFromChar(p, ch) {
  p.first = ch.first; p.traits = (ch.traits || []).slice(); p.skills = Object.assign({}, ch.skills); p.health = Math.round(ch.health);
}

function findChar(c, id) {
  if (id == null) return null;
  for (const ch of [c.leader, c.heir, c.monarch]) if (ch && ch.id === id) return ch;
  return null;
}

// ------------------------------------------------------------------ the crown passes within the family (step 2)

// A member of a house as a character, for the throne or as heir: what they are comes from the kin record
// (name, age, traits, skills, health, looks); their politics and temper are drawn on the families' stream.
function charFromPerson(game, c, p, role) {
  const K = game.kin, rng = kinRng(game);
  if (p.charId != null) delete K.byChar[p.charId];
  const base = role === 'monarch' && c.gov === 'constMonarchy' ? { econ: 0.2, auth: 0.2 } : GOVS[c.gov];
  let loyalty = rng.range(45, 72), ambition = rng.range(15, 85);
  for (const t of p.traits) if (TRAITS[t]) { loyalty += TRAITS[t].loyalty || 0; ambition += TRAITS[t].ambition || 0; }
  const ch = {
    id: game.nextCharId++, first: p.first, last: p.last, name: `${p.first} ${p.last}`, female: p.female, age: personAge(game, p),
    traits: p.traits.slice(), trait: p.traits[0] || 'cautious', skills: Object.assign({}, p.skills),
    ideo: { econ: clamp(base.econ + rng.normal() * 0.25, -1, 1), auth: clamp(base.auth + rng.normal() * 0.25, -1, 1) },
    faction: null, party: null, role, post: null,
    loyalty: clamp(loyalty, 0, 100), ambition: clamp(ambition, 0, 100), health: p.health,
    popularity: 0, favor: 0, look: p.look, genes: p.genes, since: game.month,
  };
  // What they want (agency.js), drawn on the families' stream.
  if (typeof goalWeights === 'function') { const w = goalWeights(ch); ch.goal = rng.weighted(GOAL_KEYS, k => w[k]); ch.goalSince = game.month; ch.goalSat = 0; ch.frust = 0; }
  if (typeof ensureAgency === 'function') ensureAgency(game, ch);
  p.charId = ch.id; p.distant = false;
  K.byChar[ch.id] = p.id;
  return ch;
}

// The order of succession: sons before daughters, elder before younger under an absolute monarchy; the
// eldest child whatever its sex under a constitutional one (the owner's decision; a law from step 4).
function successionRule(c) { return c.gov === 'constMonarchy' ? 'primogeniture' : 'malePreference'; }

// The parent through whom a member belongs to the house.
function bloodParent(game, p, h) {
  const f = kinPerson(game, p.father), m = kinPerson(game, p.mother);
  return f && f.house === h.id ? f : m && m.house === h.id ? m : null;
}

// Who wears the crown here: the monarch, also while a regent governs for them.
function crownedChar(c) {
  if (c.gov === 'constMonarchy') return c.monarch;
  if (c.gov === 'absMonarchy') return c.regency && c.monarch ? c.monarch : c.leader;
  return null;
}

// The heir of an absolute monarchy is the first in line. Called every month after the family's births and
// deaths, and when the throne changes hands. An heir named by decree from outside the family (the disputed
// succession event) stands while they live.
function syncHeir(game, c, quiet) {
  const K = game.kin;
  if (!K || c.gov !== 'absMonarchy') return;
  const R = personOfChar(game, crownedChar(c));
  if (!R) return;
  const h = kinHouse(game, R.house);
  if (!h) return;
  const cur = c.heir ? personOfChar(game, c.heir) : null;
  if (c.heir && !cur) return;
  const first = lineOfSuccession(game, h, c, 1)[0] || null;
  if ((first && cur && first.id === cur.id) || (!first && !cur)) return;
  if (cur) { delete K.byChar[cur.charId]; cur.charId = null; }
  c.heir = first ? charFromPerson(game, c, first, 'heir') : null;
  if (quiet) return;
  const isP = game.player === c.id;
  if (first) {
    houseRecord(game, h, 'heir', cur && cur.died == null ? [first, cur] : [first]);
    if (isP) toastPlayer(game, `${first.first} ${first.last} (${personAge(game, first)}) is now heir to the throne${cur && cur.died == null ? `, ahead of ${cur.first}` : ''}.`, 'info');
  } else {
    houseRecord(game, h, 'noHeir', []);
    logNews(game, `${c.name}: the throne has no heir of the blood. The court looks to the next succession with dread.`, 'gov', [c.id]);
    if (isP) toastPlayer(game, 'The throne has no heir of the blood: if the monarch dies now, the succession will be fought over.', 'bad');
  }
}

// The chief minister governs for a child on the throne; without one, the best administrator in the cabinet,
// or someone from the court.
function pickRegent(game, c) {
  const cab = c.cabinet || {};
  let r = cab.chief && cab.chief.age < 75 ? cab.chief : null;
  if (!r) r = POST_KEYS.map(k => cab[k]).filter(Boolean).sort((a, b) => b.skills.admin - a.skills.admin || a.id - b.id)[0] || null;
  if (r) { for (const k of POST_KEYS) if (cab[k] === r) cab[k] = null; r.post = null; }
  else r = makeLeader(game, c);
  r.role = 'leader'; r.since = game.month;
  return r;
}

function startRegency(game, c, ward) {
  ward.role = 'monarch';
  c.monarch = ward;
  c.leader = pickRegent(game, c);
  c.regency = { since: game.month, regent: c.leader.id };
  const p = personOfChar(game, ward);
  houseRecord(game, p ? kinHouse(game, p.house) : null, 'regency', [p], { regent: c.leader.name, age: ward.age });
}

// The crown passes when its wearer dies: the king or queen of an absolute monarchy (old is c.leader), the
// child for whom a regent governs, or a constitutional monarch (old is c.monarch). oldP is their kin record
// (from houseCharDied). Returns the sentence for the news, or null when an absolute monarch leaves no one
// of the blood (characters.js then lets the strongest at court take the throne, as before).
function crownPasses(game, c, old, oldP) {
  const K = game.kin;
  if (!K) return null;
  const h = oldP ? kinHouse(game, oldP.house) : null;
  const abs = c.gov === 'absMonarchy', ward = abs && c.regency && c.monarch === old;
  let heir = abs ? c.heir : null, heirP = heir ? personOfChar(game, heir) : null;
  if (!heir && h) {
    heirP = lineOfSuccession(game, h, c, 1, oldP)[0] || null;
    // The line has failed at home: the crown goes to the house's blood abroad, who founds a branch here (matches.js).
    if (!heirP && typeof foreignHeir === 'function') heirP = foreignHeir(game, h, c, oldP);
    if (heirP) heir = charFromPerson(game, c, heirP, abs ? 'heir' : 'monarch');
  }
  const crown = old.female ? 'Queen' : 'King';
  if (!heir) {
    houseRecord(game, h, 'crisis', [oldP], ward ? { winner: c.leader.name } : null);
    if (ward) {
      // The child has died and no one of the blood is left: the regent keeps what he holds.
      c.monarch = null; c.regency = null; c.dynasty = c.leader.last; c.leader.since = game.month;
      adjust(c, { stability: -HOUSE.CRISIS_STABILITY });
      return `The line of the House of ${h ? h.name : old.last} is spent, and the regent, ${c.leader.name}, takes the crown.`;
    }
    if (!abs) {
      // A constitutional crown with no heir is offered to a new house: a stranger the people have yet to take to.
      c.monarch = makeCharacter(game, c, { role: 'monarch', ageRange: [20, 50], traitCount: 1, ideo: { econ: 0.2, auth: 0.2 } });
      if (c.crownPop != null) c.crownPop = Math.max(0, c.crownPop - HOUSE.STRANGER_CROWN);
      adjust(c, { stability: -4 });
      houseRecord(game, h, 'newHouse', [], { name: c.monarch.name });
      return `The House of ${h ? h.name : old.last} has no heir of the blood, and the crown is offered to ${c.monarch.name}, of a new house.`;
    }
    return null;
  }
  const named = abs && !heirP; // a successor named from outside the family founds a new dynasty
  const rel = heirP && oldP ? kinLabel(game, oldP, heirP) : '';
  const who = `${rel && rel !== 'cousin' ? (old.female ? 'her ' : 'his ') + rel + ' ' : rel === 'cousin' ? 'a cousin, ' : ''}${heir.name}`;
  heir.since = game.month;
  let note;
  if (!abs) {
    heir.role = 'monarch'; c.monarch = heir;
    note = `The crown passes to ${who}, aged ${heir.age}${heir.age < HOUSE.MAJORITY ? `: the government acts in the child's name` : ''}.`;
  } else {
    c.heir = null;
    if (named) c.dynasty = heir.last;
    if (heir.age < HOUSE.MAJORITY) {
      if (ward) { heir.role = 'monarch'; c.monarch = heir; houseRecord(game, h, 'regency', [heirP], { regent: c.leader.name, age: heir.age }); }
      else startRegency(game, c, heir);
      note = `The crown passes to ${who}, a child of ${heir.age}: ${c.leader.name} governs as regent.`;
    } else {
      const regent = ward ? c.leader : null;
      heir.role = 'leader'; c.leader = heir;
      if (ward) { c.monarch = null; c.regency = null; regentSteps(c, regent); }
      note = `The crown passes to ${who}, aged ${heir.age}${ward ? ', and the regency ends' : ''}.`;
    }
    adjust(c, { stability: -6 });
  }
  const hh = heirP ? kinHouse(game, heirP.house) || h : h; // a branch founded by the blood abroad keeps its own head
  if (hh && heirP) { hh.head = heirP.id; houseRecord(game, hh, 'succession', [heirP, oldP], { rel: rel || null, age: heir.age }); }
  syncHeir(game, c);
  return note;
}

// The regent goes back to the chief minister's desk if it stands empty, else leaves public life.
function regentSteps(c, regent) {
  if (regent && regent.age < 72 && c.cabinet && !c.cabinet.chief) installMinister(c, 'chief', regent);
}

// A regent who dies is replaced; the child on the throne still reigns.
function regentDies(game, c) {
  const old = c.leader, ward = c.monarch;
  c.leader = pickRegent(game, c);
  c.regency.regent = c.leader.id;
  adjust(c, { stability: -3 });
  const p = personOfChar(game, ward);
  houseRecord(game, p ? kinHouse(game, p.house) : null, 'regent', [p], { regent: c.leader.name });
  logNews(game, `The Regent of ${c.name}, ${old.name}, has died at ${old.age}. ${c.leader.name} now governs for the young ${ward.female ? 'Queen' : 'King'} ${ward.name}.`, 'gov', [c.id]);
  if (isPlayer(game, c)) notify(game, `The Regent ${old.name} Has Died`, `Our regent has died at the age of ${old.age}. ${c.leader.name} takes up the regency for ${ward.name}, who is ${ward.age}.`, { charId: c.leader.id });
}

// Once a month: a regency ends when the child comes of age, or with the monarchy.
function tickRegency(game, c) {
  if (!c.regency) return;
  if (c.gov !== 'absMonarchy' || !c.monarch) { c.regency = null; return; }
  const ward = c.monarch;
  if (ward.age < HOUSE.MAJORITY) return;
  const regent = c.leader;
  ward.role = 'leader'; ward.since = game.month;
  c.leader = ward; c.monarch = null; c.regency = null;
  regentSteps(c, regent);
  const p = personOfChar(game, ward);
  houseRecord(game, p ? kinHouse(game, p.house) : null, 'majority', [p]);
  logNews(game, `${c.name}: ${ward.female ? 'Queen' : 'King'} ${ward.name} comes of age at ${ward.age} and takes the government in hand. The regency of ${regent.name} ends.`, 'gov', [c.id]);
  if (isPlayer(game, c)) notify(game, 'The Regency Ends', `${ward.name} has come of age and rules in ${ward.female ? 'her' : 'his'} own right. ${regent.name} ${c.cabinet && c.cabinet.chief === regent ? 'returns to the chief minister\'s desk' : 'leaves public life'}.`, { charId: ward.id });
}

// What a regency does to the government's mandate (laws.js, mandateParts): decrees in a child's name
// carry less weight at court.
const REGENCY_MANDATE = 0.2;
function regencyMandate(game, c) { return c.regency && c.gov === 'absMonarchy' ? -REGENCY_MANDATE : 0; }

// What the succession does to an absolute monarchy's legitimacy (regimes.js, regimeLegitimacyParts).
function crownLegitimacyParts(game, c) {
  const parts = [];
  if (c.gov !== 'absMonarchy' || !game.kin) return parts;
  if (c.regency) parts.push(['A child on the throne: a regent governs', -6]);
  if (!c.heir) parts.push(['No heir to the throne', -4]);
  return parts;
}

// The member of a royal house who holds or last held the crown, or the next after them by blood.
function houseHead(game, h, c) {
  const p = kinPerson(game, h.head);
  if (!p) return null;
  if (p.died == null) return p;
  return lineOfSuccession(game, h, c, 1, p)[0] || null;
}

// The royal house of this nation that reigns, or reigned within living memory, and has someone to crown.
function crownClaimant(game, c) {
  const K = game.kin;
  if (!K) return null;
  let best = null;
  for (const id of K.bySeat[c.id] || []) {
    const h = K.houses[id];
    if (!h || h.kind !== 'royal' || h.status === 'extinct') continue;
    if (h.status !== 'reigning' && game.month - h.lastInOffice > HOUSE.CLAIM_YEARS * RHYTHM.YEAR) continue;
    const p = houseHead(game, h, c);
    if (p && (!best || h.lastInOffice > best.h.lastInOffice)) best = { h, p };
  }
  return best;
}

// An absolute monarchy is proclaimed and no one has taken the throne for himself (sim.js, changeGovernment):
// the crowned head of the constitutional monarchy takes the government into their own hands, or the head of
// the deposed house is called back. Children are passed over (a regency is not set up from here).
function crownedLeader(game, c) {
  if (!game.kin) return null;
  if (c.monarch) {
    if (c.monarch.age < HOUSE.MAJORITY) return null;
    const m = c.monarch, p = personOfChar(game, m);
    m.role = 'leader'; m.since = game.month;
    if (p) houseRecord(game, kinHouse(game, p.house), 'keeps', [p]);
    return m;
  }
  const cl = crownClaimant(game, c);
  if (!cl || cl.h.status !== 'deposed' || personAge(game, cl.p) < HOUSE.MAJORITY) return null;
  houseRecord(game, cl.h, 'restored', [cl.p]);
  return charFromPerson(game, c, cl.p, 'leader');
}

// A constitutional monarchy is proclaimed (characters.js, initCharacters): an absolute monarch who is still
// in the leader's seat keeps the crown and hands the government to the chief minister; otherwise the head
// of the house that reigns or reigned here is crowned.
function crownedMonarch(game, c) {
  if (!game.kin) return null;
  const lp = personOfChar(game, c.leader), lh = lp ? kinHouse(game, lp.house) : null;
  if (c.prevGov === 'absMonarchy' && lh && lh.kind === 'royal' && lh.head === lp.id) {
    const king = c.leader;
    const cab = c.cabinet || {};
    let pm = cab.chief && cab.chief.age < 72 ? cab.chief : null;
    if (pm) { cab.chief = null; pm.post = null; } else pm = makeLeader(game, c);
    pm.role = 'leader'; pm.since = game.month;
    c.leader = pm;
    king.role = 'monarch';
    houseRecord(game, lh, 'keeps', [lp]);
    return king;
  }
  const cl = crownClaimant(game, c);
  if (!cl) return null;
  houseRecord(game, cl.h, cl.h.status === 'deposed' ? 'restored' : 'keeps', [cl.p]);
  return charFromPerson(game, c, cl.p, 'monarch');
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
  // Saves from before step 2 kept sentences in kin.log, and no head of the house.
  if (!kin.records) kin.records = (kin.log || []).map(e => ({ m: e.m, t: 'note', h: e.h, c: (kin.houses[e.h] || {}).seat, who: [], d: { text: e.text } }));
  delete kin.log;
  return kin;
}

function ensureHouses(game) {
  if (game.kin) return game.kin;
  game.kin = { houses: {}, people: {}, byChar: {}, bySeat: {}, next: HOUSE.KIN_ID0, nextHouse: 1, records: [], rs: null };
  for (const c of game.countries) if (c.alive) { syncNation(game, c); syncHeir(game, c, true); }
  game.kin.rs = kinRng(game).getState();
  return game.kin;
}

function syncNation(game, c) {
  const S = houseSeatsOf(c);
  const R = linkChar(game, c, S.ruler, S.kind, 'ruler');
  if (S.pm) linkChar(game, c, S.pm, 'political', 'ruler');
  const K = game.kin;
  // A family whose head takes a crown becomes a royal house.
  const rh = R ? kinHouse(game, R.house) : null;
  if (rh && S.kind === 'royal' && rh.kind === 'political') { rh.kind = 'royal'; houseRecord(game, rh, 'founded', [R]); }
  if (rh && S.kind === 'royal') rh.head = R.id;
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
    const ruling = R && R.house === h.id && S.kind === 'royal';
    if (h.kind === 'royal') {
      const was = h.status;
      h.status = ruling ? 'reigning' : livingMembers(game, h).length ? 'deposed' : 'extinct';
      if (ruling) h.lastInOffice = game.month;
      if (was === 'reigning' && h.status !== 'reigning') houseRecord(game, h, 'fall', []);
      if (was !== 'extinct' && h.status === 'extinct') houseRecord(game, h, 'extinct', []);
    } else {
      h.status = inOffice ? 'inOffice' : livingMembers(game, h).length ? 'political' : 'extinct';
    }
    if (inOffice) h.lastInOffice = game.month;
  }
}

function firstAliveId(game) { for (const c of game.countries) if (c.alive) return c.id; return -1; }

function livingMembers(game, h) { return h.members.map(id => game.kin.people[id]).filter(p => p.died == null); }

// ------------------------------------------------------------------ the monthly life of a family

// Children under five and the frail die more often, the robust less (characters.js, deathChance).
function kinDeathChance(game, p) {
  return perStepChance(deathChance({ age: personAge(game, p), health: p.health, traits: p.traits }));
}

function yearlyBirthChance(age) {
  return age < 16 || age > 45 ? 0 : age < 20 ? 0.2 : age < 30 ? 0.25 : age < 35 ? 0.15 : age < 40 ? 0.08 : 0.03;
}

function tickHouses(game, c) {
  const K = ensureHouses(game);
  const rng = kinRng(game), Y = YR(), yearly = game.month % RHYTHM.YEAR === 0;
  if (c.id === firstAliveId(game)) for (const sid in K.bySeat) if (!(game.countries[sid] || {}).alive) {
    for (const hid of K.bySeat[sid].slice()) {
      const h = K.houses[hid];
      if (h) housesOfDeadSeat(game, h, rng, yearly);
    }
  }
  syncNation(game, c);
  const isP = game.player === c.id;
  for (const hid of (K.bySeat[c.id] || []).slice()) {
    const h = K.houses[hid];
    if (!h) continue;
    if (h.status === 'extinct') { if (h.kind === 'political') forgetHouse(game, h); continue; }
    if (h.kind === 'political' && h.status !== 'inOffice' && game.month - h.lastInOffice > HOUSE.DORMANT_YEARS * Y) { forgetHouse(game, h); continue; }
    const all = livingMembers(game, h), living = all.filter(p => !p.distant);
    // Distant cousins are no longer followed (no marriages, no children), but they still grow old and die,
    // so a house's last hope is never a cousin of a hundred and twenty.
    for (const p of all) if (p.distant && p.charId == null && rng.chance(kinDeathChance(game, p))) { p.died = game.month; p.cause = null; }
    // Spouses from outside live with them: they age, die and bear children too.
    const people = living.slice();
    // A spouse from another house is simulated by their own house (matches.js), not here as well: by its own
    // tick while its seat stands, and, for a royal house in exile, by housesOfDeadSeat. Only a political house
    // whose nation is gone (forgotten, never rolled) leaves its consort to the court they live at.
    const ownHouse = s => { const x = kinHouse(game, s.house); return !!x && (x.kind === 'royal' || !!(game.countries[x.seat] || {}).alive); };
    for (const p of living) { const s = kinPerson(game, p.spouse); if (s && s.died == null && s.house !== h.id && !ownHouse(s)) people.push(s); }
    // Those nearest the throne wait for a match abroad before marrying at home (matches.js).
    const near = h.kind === 'royal' && h.status === 'reigning' && typeof throneOrder === 'function' ? throneOrder(game, h) : null;
    for (const p of people) {
      if (p.charId != null) continue; // in office: characters.js decides their health and death
      const age = personAge(game, p);
      if (yearly && age > 60) p.health = Math.max(0, Math.round(p.health - rng.range(0, p.traits.includes('sickly') ? 5 : 3)));
      if (rng.chance(kinDeathChance(game, p))) {
        p.died = game.month; p.cause = age < 5 ? 'in childhood' : null;
        if (p.house === h.id && (age >= 5 || isP || h.kind === 'royal')) houseRecord(game, h, 'death', [p], age < 5 ? { child: 1 } : { age });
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
        if (p.court != null || (typeof matchPending === 'function' && matchPending(game, p.id))) continue;
        if (near && age < MATCH.LOCAL_AFTER && (near.get(p.id) != null && near.get(p.id) <= MATCH.NEAR)) continue;
        if (age >= 18 && age <= 45 && rng.chance(perYear(age < 30 ? 0.14 : 0.05))) {
          const ns = makeSpouse(game, p, p.born + rng.int(-6, 5) * Y);
          houseRecord(game, h, 'marriage', [p, ns]);
        }
        continue;
      }
      // Births, counted once per couple, on the wife's side; a couple of two houses at the court they live at.
      if (p.court != null && p.court !== h.id) continue;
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
        houseRecord(game, h, 'birth', [kid, parent]);
        if (isP && (parent.charId != null || h.kind === 'royal')) toastPlayer(game, `A ${kid.female ? 'daughter' : 'son'}, ${kid.first}, is born to ${parent.first} ${parent.last}.`, 'good');
      }
    }
    trimHouse(game, h, c);
  }
  // The crown: a child on the throne comes of age, and the heir is whoever now stands first in line.
  tickRegency(game, c);
  syncHeir(game, c);
  K.rs = rng.getState();
}

// The houses of a nation that no longer exists (annexed, conquered, reunited after a civil war): nobody holds its
// offices any more, so its members leave them; a reigning royal house falls and lives on in exile, growing old and
// dying (it can be called back if the nation is restored, crownClaimant); once a year its political families are
// forgotten.
function housesOfDeadSeat(game, h, rng, yearly) {
  const K = game.kin;
  for (const pid of h.members) { const p = K.people[pid]; if (p && p.charId != null) { delete K.byChar[p.charId]; p.charId = null; } }
  if (h.kind !== 'royal') { if (yearly) forgetHouse(game, h); return; }
  if (h.status === 'extinct') return;
  if (h.status === 'reigning') { h.status = 'deposed'; houseRecord(game, h, 'fall', []); }
  for (const p of livingMembers(game, h)) if (rng.chance(kinDeathChance(game, p))) { p.died = game.month; p.cause = null; }
  if (!livingMembers(game, h).length) { h.status = 'extinct'; houseRecord(game, h, 'extinct', []); }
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
  K.records = K.records.filter(r => r.h !== h.id);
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

// The line of succession by blood, from the wearer of the crown (or from `from`, a member alive or dead):
// their children and each child's line, then the lines of their brothers and sisters, then of their
// parent's brothers and sisters, and so on up the house. Sons come before daughters under male preference,
// the eldest first under primogeniture (successionRule). Only living members of the house stand in it;
// those who came before (a parent, a grandparent) do not come back. This is the rule the crown follows.
function lineOfSuccession(game, h, c, max, from) {
  max = max || 8;
  const ruler = from || personOfChar(game, crownedChar(c));
  if (!ruler || ruler.house !== h.id) return [];
  const eldest = successionRule(c) === 'primogeniture';
  const out = [], seen = new Set([ruler.id]);
  const kids = p => p.children.map(id => game.kin.people[id]).filter(q => q && q.house === h.id)
    .sort((a, b) => (eldest ? 0 : a.female - b.female) || (a.born - b.born) || (a.id - b.id));
  const walk = p => {
    for (const k of kids(p)) {
      if (out.length >= max) return;
      if (seen.has(k.id)) continue;
      seen.add(k.id);
      if (k.died == null) out.push(k);
      walk(k);
    }
  };
  walk(ruler);
  let up = bloodParent(game, ruler, h);
  for (let g = 0; g < 6 && up && out.length < max; g++) { seen.add(up.id); walk(up); up = bloodParent(game, up, h); }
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
