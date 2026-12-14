'use strict';
// What they have lived through (ROADMAP "People with lives of their own", step 4: beliefs and expectations
// that are learned).
//
// Two constants become memories kept per class in each nation (c.lived):
//
//  * Expectations. What a class expects of life (SOL_EXPECT, by strata, was a constant) follows the best it has
//    known and what it sees its neighbours and its kin abroad living on. The best it has known catches up with a
//    better life within a year or two and fades only slowly, by half in twenty years, as the generation that knew
//    it ages out (a simple fade for now; with step 3's ages per province it will follow the age bands). What it
//    sees abroad counts only when it is better than what it knows, and only as far as the class reads (literacy).
//    Its expectation moves from the starting point by LEARN of the rise (or fall) of that reference since the
//    class was first remembered, so a nation starts exactly where the constants put it. Contentment is life
//    against expectation (economy.js), so a boom that ends leaves a class expecting more than it has, which is
//    more dangerous than poverty that never lifted.
//
//  * Leanings. A class's politics (POP_TYPES[t].econ and .auth, now the starting points) drift with what
//    happened to it: a slump with no relief (the jobless and the poor to the left, and wanting a strong hand),
//    its movement's organizers arrested or its uprising crushed (away from the regime that did it, and the
//    owners toward order), a war lost (everyone toward authority, the poor to the left) or won (toward the
//    regime that won it), a reform granted (toward the order that granted it, if they wanted it; away, if not),
//    and the papers it reads (toward the press barons' slant, as far as the class reads). What is learned fades
//    by half in twenty years (the generation again).
//
// No new meter: the readers are the paths that exist. The class leanings make public opinion (popIdeo → c.ideo,
// economy.js and sim.js: the regime's mismatch with the people, the nationalist and religious movements), the
// votes (arena.js, regimes.js) and the laws' public support (arena.js); expectations make contentment
// (approval), the interest groups' judgement of how their people live and the movements' grievance (sim.js,
// movements.js); and each interest group judges the regime by how far its people have moved toward or away
// from it (livedLoyalty, sim.js).
//
// LIVED.ON is the switch: with it off nothing is remembered (no c.lived is written), every reader gets the old
// constants and the game is the same, bit for bit, as before this file. Everything is keyed by POP_TYPES, so a
// new class is remembered as soon as it exists. No random draws.

const LIVED = {
  ON: true,
  // Expectations.
  RISE_YEARS: 2,        // half-life in which the best a class has known catches up with a better life (a boom has to last to be known)
  FADE_YEARS: 20,       // half-life in which it fades toward the life it has (a generation ages out; step 3)
  LEARN: 0.5,           // share of the change in what they have known or seen, since they were first remembered, that their expectation follows
  SEEN: 0.5,            // how far a better life abroad counts beyond what they know, times the share of them who read
  KIN: 0.01,            // a nation that holds this share of our people counts as much as a neighbour (at most twice)
  SETTLE_YEARS: 1,      // half-life in which an expectation follows its target
  WARMUP: 12,           // months after a nation is first remembered (a new game, an older save) in which the starting point is still being set
  RANGE: [5, 95],       // expectations stay within this
  // Leanings: how far each experience moves a class (in the units of POP_TYPES econ/auth, −1 to 1).
  LEAN_FADE_YEARS: 20,  // what is learned fades by half in this many years
  MAX_SHIFT: 0.6,       // at most this far from the starting point on either axis
  SLUMP: 0.006,         // a month of the worst slump with no relief at all
  BROKEN: 0.2,          // a crackdown that takes its whole goal of a movement's organizers, or an uprising crushed
  LOST: 0.3,            // per unit of humiliation of a lost war (revanchism.js)
  WON: 0.06,            // a war won: toward the regime that won it
  REFORM: 0.06,         // per unit of what a law reform gains (or costs) the class, by the distance it moves the law
  PRESS: 0.0015,        // a month, per unit of a press baron's reach, for a class that reads
  // Blame: what a class holds against the regime in power (0–1). It gathers when the regime lets a slump go
  // unrelieved, loses a war or breaks the class's movement, fades by half in BLAME_YEARS, and is gone when the
  // regime changes: a new order is not blamed for the old one's failures. It sours the interest groups and feeds
  // the labour movement and the agrarian league, so the storm comes after the failure, not spread over the years.
  BLAME_YEARS: 4,
  BLAME_SLUMP: 0.03,    // a month of the worst slump with no relief at all
  BLAME_LOST: 1.5,      // per unit of humiliation of a lost war
  BLAME_BROKEN: 0.3,    // a crackdown that takes its whole goal of a movement's organizers, or an uprising crushed
};

// Which classes each movement and interest group speaks for (keys of POP_TYPES; an unknown key is skipped).
const LIVED_MOVEMENT_CLASSES = { labor: ['workers', 'laborers'], agrarian: ['peasants'], liberal: ['clerks', 'capitalists'], nationalist: ['soldiers', 'officials'], clerical: ['clergy'], monarchist: ['landowners'], minority: [] };
const LIVED_IG_CLASSES = { workers: ['workers', 'laborers'], business: ['capitalists', 'landowners'], clergy: ['clergy'], military: ['soldiers', 'officials'], intelligentsia: ['clerks'], minorities: [] };
const LIVED_OWNERS = ['capitalists', 'landowners'];

function livedOn(c) { return LIVED.ON && !!(c && c.lived); }
function livedHalf(years) { return Math.pow(0.5, 1 / (years * RHYTHM.YEAR)); } // per month

// What a class expects of life (a living standard, 0–100).
function classExpect(c, t) {
  if (livedOn(c)) { const v = c.lived.exp[t]; if (v != null) return v; }
  return SOL_EXPECT[POP_TYPES[t].strata];
}
// What a stratum expects, weighed by its people.
function strataExpect(c, s) {
  if (livedOn(c)) { const v = c.lived.strata && c.lived.strata[s]; if (v != null) return v; }
  return SOL_EXPECT[s];
}
// A class's politics: { econ, auth }. With the drift off, the constants themselves.
function classLean(c, t) {
  if (livedOn(c)) { const v = c.lived.leanC && c.lived.leanC[t]; if (v) return v; }
  return POP_TYPES[t];
}
// How far a class has moved from its starting point: [econ, auth].
function classShift(c, t) {
  return livedOn(c) && c.lived.shift[t] ? c.lived.shift[t] : [0, 0];
}

// What a class holds against the regime in power (0–1), and the mean over several classes weighed by their people.
function livedBlame(c, t) { return livedOn(c) && c.lived.blame && c.lived.blame.gov === c.gov ? c.lived.blame.v[t] || 0 : 0; }
function livedBlameOf(c, classes) {
  if (!livedOn(c) || !c.econ || !c.econ.popType) return 0;
  let s = 0, n = 0;
  for (const t of classes) { const N = c.econ.popType[t] || 0; if (N < 1) continue; s += N * livedBlame(c, t); n += N; }
  return n > 0 ? s / n : 0;
}
function livedBlames(L, t, v) { if (POP_TYPES[t] && v > 0) L.blame.v[t] = Math.min(1, (L.blame.v[t] || 0) + v); }

function livedEnsure(game, c) {
  if (c.lived) return c.lived;
  return (c.lived = { v: 1, since: game.month, known: {}, base: {}, exp: {}, seen: {}, shift: {}, leanC: {}, strata: {}, marks: [], sup: {}, cd: null, hum: (c.wound && c.wound.humiliation) || 0 });
}

// Monthly, for every nation, after the month's politics and wars.
function tickLived(game) {
  if (!LIVED.ON) return;
  const yearly = game.month % RHYTHM.YEAR === 0;
  let kin = null;
  for (const c of game.countries) {
    if (!c.alive || !c.econ || !c.econ.popType) continue;
    const L = livedEnsure(game, c);
    if (yearly || !L.seenAt) { if (!kin) kin = livedKin(game); livedSeen(game, c, L, kin); }
    livedExpectations(game, c, L);
    livedLeanings(game, c, L);
  }
}

// ------------------------------------------------------------------ expectations

// The same class's living standard in the nations it can see: its neighbours, and where its kin live abroad.
// kin[h][o]: people of nation h's culture living in nation o.
function livedKin(game) {
  const out = {};
  for (const p of game.world.provinces) {
    if (p.owner == null || p.owner < 0 || !p.cult || !p.pop) continue;
    for (const cu in p.cult) {
      const k = game.cultures && game.cultures[cu], h = k ? k.homeland : null;
      if (h == null || h < 0 || h === p.owner) continue;
      const m = out[h] || (out[h] = {});
      m[p.owner] = (m[p.owner] || 0) + p.pop * p.cult[cu];
    }
  }
  return out;
}
function livedSeen(game, c, L, kin) {
  L.seenAt = game.month;
  const w = {};
  for (const id of getNeighbors(game, c.id)) w[id] = 1;
  // kin is keyed by the homeland (a nation), not by the culture: a people's state born later (colonize.js) has an id
  // of its own, and its culture's homeland points to it.
  const K = c.culture != null && game.cultures ? game.cultures[c.culture] : null;
  const abroad = kin[K && K.homeland != null && K.homeland >= 0 ? K.homeland : c.id];
  if (abroad) for (const id in abroad) { const o = game.countries[id]; if (o && o.alive && o !== c) w[id] = (w[id] || 0) + Math.min(2, abroad[id] / Math.max(1, c.pop * LIVED.KIN)); }
  for (const t of POP_KEYS) {
    let s = 0, n = 0;
    for (const id in w) {
      const E = game.countries[id].econ;
      if (!E || !E.popType || !(E.popType[t] > 0)) continue;
      s += w[id] * E.solType[t]; n += w[id];
    }
    L.seen[t] = n > 0 ? s / n : null;
  }
}
// The share of a class that reads.
function livedReads(c, t) { return POP_TYPES[t].literate ? 1 : clamp((c.econ && c.econ.literacy) || 0, 0, 1); }

function livedExpectations(game, c, L) {
  const E = c.econ, rise = 1 - livedHalf(LIVED.RISE_YEARS), fade = 1 - livedHalf(LIVED.FADE_YEARS), settle = 1 - livedHalf(LIVED.SETTLE_YEARS);
  const st = {};
  for (const t of POP_KEYS) {
    const N = E.popType[t] || 0, norm = SOL_EXPECT[POP_TYPES[t].strata];
    if (N < 1) { if (L.exp[t] == null) continue; }
    else {
      const sol = E.solType[t] || 0;
      // The best they have known: up fast, down slowly (the generation that knew it ages out).
      const k0 = L.known[t] == null ? sol : L.known[t];
      L.known[t] = k0 + (sol - k0) * smooth(sol > k0 ? rise : fade);
      // And what they see abroad, where it is better, as far as they read of it.
      const seen = L.seen[t], ref = L.known[t] + (seen != null ? LIVED.SEEN * livedReads(c, t) * Math.max(0, seen - L.known[t]) : 0);
      // The starting point: what they had when first remembered (set through the first months, while a new game settles).
      if (L.base[t] == null || game.month - L.since < LIVED.WARMUP) { L.base[t] = ref; if (L.exp[t] == null) L.exp[t] = norm; }
      const target = clamp(norm + LIVED.LEARN * (ref - L.base[t]), LIVED.RANGE[0], LIVED.RANGE[1]);
      L.exp[t] += (target - L.exp[t]) * smooth(settle);
    }
    const s = POP_TYPES[t].strata, o = st[s] || (st[s] = [0, 0]);
    o[0] += L.exp[t] * N; o[1] += N;
  }
  for (const s in SOL_EXPECT) L.strata[s] = st[s] && st[s][1] > 0 ? st[s][0] / st[s][1] : SOL_EXPECT[s];
}

// ------------------------------------------------------------------ leanings

function livedMove(L, t, de, da) {
  if (!POP_TYPES[t]) return;
  const s = L.shift[t] || (L.shift[t] = [0, 0]), m = LIVED.MAX_SHIFT;
  s[0] = clamp(s[0] + de, -m, m); s[1] = clamp(s[1] + da, -m, m);
}
// Move a class toward (k > 0) or away from (k < 0) a point, by k (in units of distance, at most the distance).
function livedToward(c, L, t, pos, k) {
  const cur = livedLeanNow(L, t), dx = pos[0] - cur[0], dy = pos[1] - cur[1], d = Math.hypot(dx, dy);
  if (d < 1e-6) return;
  const step = k > 0 ? Math.min(k, d) : k;
  livedMove(L, t, dx / d * step, dy / d * step);
}
function livedLeanNow(L, t) {
  const T = POP_TYPES[t], s = L.shift[t] || [0, 0];
  return [clamp(T.econ + s[0], -1, 1), clamp(T.auth + s[1], -1, 1)];
}
// Remember the month's experience for the people screen (the last few).
function livedMark(game, L, kind, text, who) {
  L.marks.push({ m: game.month, k: kind, text, who });
  if (L.marks.length > 8) L.marks.splice(0, L.marks.length - 8);
}

function livedLeanings(game, c, L) {
  const E = c.econ, p = c.policy || {}, g = GOVS[c.gov] || { econ: 0, auth: 0 }, regime = [g.econ || 0, g.auth || 0];
  const keep = decay(livedHalf(LIVED.LEAN_FADE_YEARS));
  for (const t in L.shift) { L.shift[t][0] *= keep; L.shift[t][1] *= keep; }
  // Blame belongs to the regime in power: a new regime starts with none.
  if (!L.blame || L.blame.gov !== c.gov) L.blame = { gov: c.gov, v: {} };
  else { const kb = decay(livedHalf(LIVED.BLAME_YEARS)); for (const t in L.blame.v) { L.blame.v[t] *= kb; if (L.blame.v[t] < 1e-4) delete L.blame.v[t]; } }
  // While a new game settles (or an older save is first read), nothing is learned yet.
  if (game.month - L.since < LIVED.WARMUP) { L.hum = (c.wound && c.wound.humiliation) || 0; L.cd = c.crackdown && c.crackdown.keys ? { start: c.crackdown.start, done: Object.assign({}, c.crackdown.done) } : null; if (c.igSuppressed) for (const ig in c.igSuppressed) L.sup[ig] = c.igSuppressed[ig] || 0; livedLeanCache(L); return; }

  // A slump with no relief: the jobless and the poor to the left, the middle for order; and both blame the regime
  // that let it happen.
  const growthA = yearlyOf(c.growthAvg || 0) * 100;
  const ui = c.laws && c.laws.unemployment === 'generous' ? 0.6 : c.laws && c.laws.unemployment === 'basic' ? 0.3 : 0;
  const relief = clamp(((p.welfare || 0) - 6) / 10 + (p.publicWorks || 0) / 3 + ui, 0, 1);
  const slump = clamp(-growthA / 4, 0, 1);
  if (slump > 0 || E.unemployment > 0.06) {
    for (const t of POP_KEYS) {
      const N = E.popType[t] || 0; if (N < 1) continue;
      const s = POP_TYPES[t].strata, jobless = t === 'peasants' ? 0 : clamp((E.unempType[t] || 0) / N * 5, 0, 1);
      const h = (slump * 0.5 + jobless * 0.5) * (1 - relief);
      if (h <= 0) continue;
      if (s === 'lower') livedMove(L, t, -perStep(LIVED.SLUMP) * h, 0);
      else if (s === 'middle') livedMove(L, t, 0, perStep(LIVED.SLUMP) * h * 0.5);
      if (s !== 'upper') livedBlames(L, t, perStep(LIVED.BLAME_SLUMP) * h);
    }
    if (slump > 0.5 && relief < 0.2 && !(L.lastSlump > game.month - 24)) { L.lastSlump = game.month; livedMark(game, L, 'slump', 'a slump with no relief', 'lower'); }
  }

  // A movement's organizers arrested (crackdown.js) or its uprising crushed (civilwar.js): those it speaks for move
  // away from the regime that did it; the owners learn that order pays.
  const broken = {};
  const op = c.crackdown;
  if (op && op.keys) {
    if (!L.cd || L.cd.start !== op.start) L.cd = { start: op.start, done: {} };
    for (const k of op.keys) {
      const took = (op.done[k] || 0) - (L.cd.done[k] || 0);
      L.cd.done[k] = op.done[k] || 0;
      if (took > 0 && op.goal[k] > 0) broken[k] = (broken[k] || 0) + took / op.goal[k];
    }
  } else L.cd = null;
  if (c.igSuppressed) for (const ig in c.igSuppressed) {
    const v = c.igSuppressed[ig] || 0;
    if (v > (L.sup[ig] || 0) + 1) {
      const mk = Object.keys(MOVEMENT_IG).find(k => MOVEMENT_IG[k] === ig);
      if (mk) broken[mk] = (broken[mk] || 0) + 1;
    }
    L.sup[ig] = v;
  }
  for (const k in broken) {
    const f = Math.min(1.5, broken[k]), who = LIVED_MOVEMENT_CLASSES[k] || [];
    for (const t of who) { livedToward(c, L, t, regime, -LIVED.BROKEN * f); livedBlames(L, t, LIVED.BLAME_BROKEN * f); }
    for (const t of LIVED_OWNERS) if (!who.includes(t)) livedMove(L, t, 0, LIVED.BROKEN * f * 0.25);
    if (f >= 0.2 && !(L.lastBroken > game.month - 12)) { L.lastBroken = game.month; livedMark(game, L, 'broken', `the ${MOVEMENTS[k] ? MOVEMENTS[k].name : k} broken by the state`, who.join(',')); }
  }

  // A war lost (a new humiliation, revanchism.js): the regime that lost it is blamed by everyone; the soldiers and
  // officials want a stronger hand (the rest of the revanchist turn is revanchism.js's), the poor turn left.
  const hum = (c.wound && c.wound.humiliation) || 0, dh = hum - (L.hum || 0);
  L.hum = hum;
  if (dh > 0.01) {
    for (const t of POP_KEYS) {
      const s = POP_TYPES[t].strata;
      livedMove(L, t, s === 'lower' && t !== 'soldiers' ? -LIVED.LOST * dh * 0.4 : 0, t === 'soldiers' || t === 'officials' ? LIVED.LOST * dh * 1.5 : 0);
      livedBlames(L, t, LIVED.BLAME_LOST * dh);
    }
    livedMark(game, L, 'lost', 'a war lost', 'all');
  }
  // A war won: those that ended this month with our side ahead, and no humiliation for us.
  else if (game.pastWars && game.pastWars.length) {
    for (let i = game.pastWars.length - 1; i >= 0; i--) {
      const w = game.pastWars[i];
      if (w.end !== game.month) { if (w.end < game.month) break; continue; }
      const side = w.a.includes(c.id) ? 'A' : w.b.includes(c.id) ? 'B' : null;
      if (!side) continue;
      const mine = w.won ? w.won[side] || 0 : 0, theirs = w.won ? w.won[side === 'A' ? 'B' : 'A'] || 0 : 0;
      if (mine > theirs) {
        for (const t of POP_KEYS) livedToward(c, L, t, regime, LIVED.WON);
        livedMark(game, L, 'won', 'a war won', 'all');
      }
    }
  }

  // A reform granted: a law enacted this month (chronicle.js) moves the classes it pleased toward the order that
  // granted it, and those it hurt away.
  const ch = game.chronicle;
  if (ch && ch.length && typeof lawOpt === 'function') {
    for (let i = ch.length - 1; i >= 0 && ch[i].m === game.month; i--) {
      const r = ch[i];
      if (r.t !== 'law' || r.a[0] !== c.id || !r.d || !LAW_CATS[r.d.cat]) continue;
      const a = r.d.from && LAW_CATS[r.d.cat].opts[r.d.from], b = LAW_CATS[r.d.cat].opts[r.d.opt];
      if (!a || !b || !a.pos || !b.pos) continue;
      let best = null, bestG = 0;
      for (const t of POP_KEYS) {
        if (!(E.popType[t] >= 1)) continue;
        const cur = livedLeanNow(L, t), gain = Math.hypot(cur[0] - a.pos[0], cur[1] - a.pos[1]) - Math.hypot(cur[0] - b.pos[0], cur[1] - b.pos[1]);
        livedToward(c, L, t, regime, LIVED.REFORM * clamp(gain, -1, 1));
        if (gain > bestG) { bestG = gain; best = t; }
      }
      if (best && bestG > 0.3) livedMark(game, L, 'reform', `${b.name.toLowerCase()} granted`, best);
    }
  }

  // The papers they read (arena.js, the press barons): toward each paper's slant, by its reach and how many read.
  if (c.barons && c.barons.length) {
    for (const t of POP_KEYS) {
      const r = livedReads(c, t);
      if (r <= 0) continue;
      for (const bn of c.barons) if (bn.slant) {
        const cur = livedLeanNow(L, t), k = perStep(LIVED.PRESS) * (bn.reach || 0) * r;
        livedMove(L, t, (bn.slant.econ - cur[0]) * k, (bn.slant.auth - cur[1]) * k);
      }
    }
  }

  livedLeanCache(L);
}
function livedLeanCache(L) {
  for (const t of POP_KEYS) {
    const v = livedLeanNow(L, t), o = L.leanC[t] || (L.leanC[t] = { econ: 0, auth: 0 });
    o.econ = v[0]; o.auth = v[1];
  }
}

// Each interest group judges the regime by how far its people have moved toward or away from it, since they
// started (sim.js, interestTargets). null when nothing is remembered.
function livedLoyalty(c) {
  if (!livedOn(c) || !c.econ || !c.econ.popType) return null;
  const g = GOVS[c.gov] || { econ: 0, auth: 0 }, E = c.econ, out = {};
  for (const f in LIVED_IG_CLASSES) {
    let s = 0, n = 0;
    for (const t of LIVED_IG_CLASSES[f]) {
      const N = (POP_TYPES[t] && E.popType[t]) || 0; if (N < 1) continue;
      // How much nearer to the regime (or further from it) the class has moved: its shift along the line from
      // where it started to the regime, so that shifts at random do not, on average, sour the groups.
      const T = POP_TYPES[t], sh = classShift(c, t), dx = T.econ - g.econ, dy = T.auth - g.auth, d = Math.hypot(dx, dy);
      if (d > 1e-6) s += N * (sh[0] * dx + sh[1] * dy) / d;
      n += N;
    }
    // And what its people hold against the regime in power.
    out[f] = (n > 0 ? -LIVED_LOYALTY * s / n : 0) - LIVED_BLAME_LOYALTY * livedBlameOf(c, LIVED_IG_CLASSES[f]);
  }
  return out;
}
const LIVED_LOYALTY = 15; // loyalty points for each unit its people moved away from the regime
const LIVED_BLAME_LOYALTY = 25; // loyalty points for all of its people's blame of the regime

// ------------------------------------------------------------------ for the people screen

// What a class remembers, in words and numbers. null when nothing is remembered.
function livedView(c, t) {
  if (!livedOn(c) || !POP_TYPES[t]) return null;
  const L = c.lived, T = POP_TYPES[t], s = classShift(c, t), norm = SOL_EXPECT[T.strata];
  const lean = [];
  if (Math.abs(s[0]) >= 0.05) lean.push(s[0] < 0 ? 'further left' : 'further right');
  if (Math.abs(s[1]) >= 0.05) lean.push(s[1] > 0 ? 'more for authority' : 'more for liberty');
  const marks = L.marks.filter(m => m.who === 'all' || (m.who || '').split(',').includes(t) || (m.who === 'lower' && T.strata === 'lower')).slice(-2);
  const known = L.known[t] == null ? null : L.known[t], seen = L.seen[t] == null ? null : L.seen[t];
  const ref = known == null ? null : known + (seen != null ? LIVED.SEEN * livedReads(c, t) * Math.max(0, seen - known) : 0);
  return {
    expect: classExpect(c, t), norm, known, seen, since: L.since + LIVED.WARMUP,
    // How far what they have known and seen has moved since they were first remembered; how much better abroad is.
    gain: ref != null && L.base[t] != null ? ref - L.base[t] : null, abroad: known != null && seen != null ? seen - known : null,
    shift: s, lean: lean.join(' and '), marks, blame: livedBlame(c, t),
  };
}
