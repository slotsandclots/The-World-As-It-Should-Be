'use strict';
// War on the map. Armies fight along the fronts where the two sides' land
// meets. Provinces are occupied, not annexed, until a peace treaty; terrain
// favors the defender; cut-off provinces are hard to hold; posture and
// mobilization are the player's main levers.
//
// p.occ = id of the occupying nation (wartime control) or undefined
// war.posture = { [countryId]: 'offensive' | 'balanced' | 'defensive' }

const POSTURES = {
  offensive: { name: 'Offensive', attack: 1.2, defense: 0.95, tempo: 1.5, losses: 1.4, desc: 'Push hard: more battles, heavier losses.' },
  balanced: { name: 'Balanced', attack: 1, defense: 1, tempo: 1, losses: 1, desc: 'Attack where the odds are good.' },
  defensive: { name: 'Defensive', attack: 0.85, defense: 1.3, tempo: 0.35, losses: 0.7, desc: 'Dig in: hold the line and bleed the attacker.' },
};

function controller(p) { return p.occ != null ? p.occ : p.owner; }

function posture(war, id) { return POSTURES[(war.posture && war.posture[id]) || 'balanced']; }

// Front sectors for one side: enemy-held provinces next to land it holds.
function frontSectors(game, war, side) {
  const provs = game.world.provinces, mine = new Set(side), theirs = new Set(side === war.a ? war.b : war.a);
  const out = [];
  for (const p of provs) {
    if (p.owner < 0 || !theirs.has(controller(p))) continue;
    let adj = 0, land = 0, from = -1;
    for (const q of p.neighbors) {
      const cq = controller(provs[q]);
      if (mine.has(cq)) { adj++; from = cq; if (!(game.world.seaLinks && isSeaLink(game, p.id, q))) land++; }
    }
    if (adj) out.push({ p, adj, land, from, n: p.neighbors.length });
  }
  return out;
}

// The war dead leave the people. Soldiers who fall come out of the soldier pops, spread over the
// provinces by where the soldiers live; if the army is larger than its soldier pops (it was raised
// faster than the barracks filled), the rest fall from the young men of the countryside: peasants,
// then laborers. Before this, a fallen soldier came home as a peasant when his post was cut.
// Returns the dead actually taken out of the pops; c.warDeadYear counts them for the Society card.
// They are men of working age, and leave a hole in their province's ages (ageTakeMen, ages.js).
function buryTheDead(game, c, n) {
  if (!(n > 0)) return 0;
  const provs = game.world.provinces.filter(p => p.owner === c.id && p.pops);
  let left = n;
  for (const t of ['soldiers', 'peasants', 'laborers']) {
    const total = provs.reduce((s, p) => s + (p.pops[t] || 0), 0);
    if (total <= 0 || left <= 0) continue;
    const share = Math.min(t === 'soldiers' ? 1 : 0.5, left / total);
    for (const p of provs) { const d = (p.pops[t] || 0) * share; if (typeof ageTakeMen === 'function') ageTakeMen(p, d); p.pops[t] -= d; p.pop -= d; left -= d; }
  }
  const taken = n - Math.max(0, left);
  if (taken > 0) c.pop = Math.max(0, (c.pop || 0) - taken);
  c._warDead = (c._warDead || 0) + taken;
  return taken;
}

function isSeaLink(game, a, b) {
  const L = game.world.seaLinks;
  if (!L) return false;
  if (!game._seaSet) { game._seaSet = new Set(); for (const [x, y] of L) { game._seaSet.add(x + ':' + y); game._seaSet.add(y + ':' + x); } }
  return game._seaSet.has(a + ':' + b);
}

function sideMight(game, ids, war) {
  return ids.reduce((s, id) => s + strength(game.countries[id]) * posture(war, id).attack, 0) + 0.001;
}

// One month of fighting along every front of a war. Returns events for news.
function fightFronts(game, war) {
  const rng = game.rng, provs = game.world.provinces;
  for (const [side, other, key] of [[war.a, war.b, 'A'], [war.b, war.a, 'B']]) {
    if (!game.wars.includes(war)) return;
    const sectors = frontSectors(game, war, side);
    if (!sectors.length) continue;
    const defSectors = Math.max(1, frontSectors(game, war, other).length);
    const lead = game.countries[side[0]], P = posture(war, side[0]);
    const mA = sideMight(game, side, war), mD = sideMight(game, other, war);
    // Bigger, stronger sides fight more battles each month.
    // Battles per step: about this many a month.
    const tempo = perStep(clamp(sectors.length / 10, 0.3, 1.6) * P.tempo * clamp(mA / mD, 0.5, 1.5));
    let n = Math.floor(tempo) + (rng.chance(tempo % 1) ? 1 : 0);
    for (let k = 0; k < n; k++) {
      // Generals pick soft targets: flat land, already half-surrounded.
      const s = rng.weighted(sectors, x => (x.adj / x.n + 0.2) * (1.4 - (x.p.rough || 0.3)) * (x.land ? 1 : 0.35));
      const p = s.p, defId = controller(p), def = game.countries[defId];
      const supply = 0.55 + 0.45 * s.adj / s.n * (s.land ? 1 : 0.6);
      const home = p.owner === defId && p.core === defId ? 1.15 : 1;
      const terrain = 1 + (p.rough || 0.3) * 0.9;
      const dP = posture(war, defId);
      // Generals who have learned their trade in battle command better (figures.js).
      const cmdA = typeof commandBonus === 'function' ? commandBonus(lead, 'attack') : 0, cmdD = typeof commandBonus === 'function' ? commandBonus(def, 'defense') : 0;
      const atk = mA / sectors.length * supply * P.attack * (1 + cmdA);
      // A border demilitarized by treaty holds no troops: the army needs months to march in (treaties.js).
      const dmz = typeof dmzDefense === 'function' ? dmzDefense(game, war, p.id, defId) : 1;
      const dfn = mD / defSectors * terrain * home * dP.defense * (1 + techSum(def, 'defense')) * (1 + cmdD) * dmz;
      const odds = atk / (atk + dfn);
      const win = rng.chance(clamp(odds * 0.9, 0.04, 0.85));
      const lossA = 0.006 * P.losses * (win ? 0.8 : 1.3), lossD = 0.006 * dP.losses * (win ? 1.3 : 0.8);
      // The dead are counted: they are mourned, and remembered (revanchism.js).
      war.dead = war.dead || {};
      let deadA = 0, deadD = 0;
      // Each army fires its ammunition and loses the rifles and guns of its fallen (arsenal.js), before the men are counted out.
      for (const id of side) { const x = game.countries[id], d = x.army * lossA; deadA += d; war.dead[id] = (war.dead[id] || 0) + d; arsenalBattle(x, lossA, win); x.army *= 1 - lossA; buryTheDead(game, x, d); }
      for (const id of other) { const x = game.countries[id], d = x.army * lossD; deadD += d; war.dead[id] = (war.dead[id] || 0) + d; arsenalBattle(x, lossD, !win); x.army *= 1 - lossD; buryTheDead(game, x, d); }
      recordBattle(game, war, { p: p.id, at: s.from, df: defId, side: key, win, deadA, deadD });
      game.mapDirty = true;
      if (typeof battleFought === 'function') battleFought(game, win ? s.from : defId, win ? defId : s.from, win);
      if (!win) continue;
      const taker = s.from;
      const liberated = side.includes(p.owner);
      if (liberated) p.occ = undefined; else p.occ = taker;
      sectors.splice(sectors.indexOf(s), 1);
      war['gains' + key]++;
      war['ex' + (key === 'A' ? 'B' : 'A')] += 2;
      const loser = game.countries[defId], winner = game.countries[taker];
      adjust(loser, { approval: -1, stability: -0.8 });
      loser.warExhaustion = clamp(loser.warExhaustion + 2, 0, 100);
      winner.warMomentum = 3; loser.warMomentum = -3;
      if (taker === game.player) toastPlayer(game, `Our forces ${liberated ? 'liberate' : 'occupy'} ${p.name}.`, 'good');
      else if (defId === game.player) toastPlayer(game, `${winner.name} ${liberated ? 'retakes' : 'occupies'} ${p.name}!`, 'bad');
      if (!sectors.length) break;
    }
  }
  // Collapse: a nation that has lost most of its land, or its capital, sues for peace.
  for (const id of war.a.concat(war.b)) {
    const c = game.countries[id];
    if (!c.alive || !game.wars.includes(war)) continue;
    const share = occupiedOf(game, c);
    const capLost = provs[c.capital] && provs[c.capital].occ != null;
    if (share >= 0.75 || (capLost && share >= 0.45)) {
      const enemies = war.a.includes(id) ? war.b : war.a;
      // The capital's occupier takes the tribute if it is a living enemy in this war (an occupation
      // left behind by a nation that has since died must not receive land).
      const occ = provs[c.capital] ? provs[c.capital].occ : null;
      const taker = occ != null && enemies.includes(occ) && game.countries[occ].alive ? occ : enemies.find(e => game.countries[e].alive);
      if (taker == null) continue;
      capitulate(game, war, id, taker);
    }
  }
}

// ------------------------------------------------------------------ the record of a war
// Every battle is written down, so the war screen and the news can say where the war was
// fought, who commanded, and what it cost. Recording reads the simulation and changes nothing.
// war.battles = [{ m, w, p, at, df, gA, gD, side, win, deadA, deadD }] (the latest BATTLE_LOG kept)
// war.fought = { A, B } battles fought by each side's attacks · war.won = { A, B } battles won
// war.lost = { A, B } the dead on each side · war.toll = [[month, dead on side a, dead on side b]], one row a month (warToll)
const BATTLE_LOG = 40;

function recordBattle(game, war, b) {
  const genName = id => { const c = game.countries[id], g = c && c.generals && typeof bestGeneral === 'function' ? bestGeneral(c) : null; return g ? g.name : null; };
  const rec = { m: game.month, p: b.p, at: b.at, df: b.df, gA: genName(b.at), gD: genName(b.df), side: b.side, win: b.win, deadA: Math.round(b.deadA), deadD: Math.round(b.deadD) };
  if (game.week != null) rec.w = game.week;
  (war.battles = war.battles || []).push(rec);
  if (war.battles.length > BATTLE_LOG) war.battles.splice(0, war.battles.length - BATTLE_LOG);
  war.fought = war.fought || { A: 0, B: 0 }; war.won = war.won || { A: 0, B: 0 };
  war.fought[b.side]++; if (b.win) war.won[b.side]++;
  // The toll by side, kept apart from war.dead so nations that capitulate or die still count.
  const T = war.lost = war.lost || { A: 0, B: 0 }, other = b.side === 'A' ? 'B' : 'A';
  T[b.side] += b.deadA; T[other] += b.deadD;
}

// A round number of soldiers to open a sentence in the news: 1,240 → "About 1,200", 48,700 → "About 49,000".
function fmtSoldiers(n) {
  const r = n >= 1e6 ? Math.round(n / 1e5) * 1e5 : n >= 1e4 ? Math.round(n / 1e3) * 1e3 : Math.round(n / 100) * 100;
  return 'About ' + r.toLocaleString('en-US');
}

// Once a month: the running toll on each side, for the casualty chart.
function warToll(game, war) {
  const L = war.lost || { A: 0, B: 0 }, row = [game.month, Math.round(L.A), Math.round(L.B)];
  const T = war.toll = war.toll || [];
  if (T.length && T[T.length - 1][0] === game.month) T[T.length - 1] = row; else T.push(row);
  if (T.length > 600) T.splice(0, T.length - 600);
}

// Share of a nation's population under enemy occupation.
function occupiedOf(game, c) {
  let o = 0, t = 0;
  for (const p of game.world.provinces) if (p.owner === c.id) { t += p.pop; if (p.occ != null) o += p.pop; }
  return t ? o / t : 0;
}

// War score from occupation: how much of the enemy we hold vs. they hold of us.
function occupationScore(game, war, id) {
  const mine = war.a.includes(id) ? war.a : war.b, theirs = mine === war.a ? war.b : war.a;
  const held = (owners, by) => {
    let o = 0, t = 0;
    for (const p of game.world.provinces) if (owners.includes(p.owner)) { t += p.pop; if (p.occ != null && by.includes(p.occ)) o += p.pop; }
    return t ? o / t : 0;
  };
  return (held(theirs, mine) - held(mine, theirs)) * 160;
}

// When a war ends, armies go home.
function clearOccupation(game, war) {
  const ids = new Set(war.a.concat(war.b));
  for (const p of game.world.provinces) if (p.occ != null && (ids.has(p.occ) || ids.has(p.owner))) p.occ = undefined;
  game.mapDirty = true;
}

// ------------------------------------------------------------------ mobilization

// Mobilizing costs no political capital (stage 5): it costs the factories their workers, the
// workers' loyalty, and war weariness every month it lasts.

function setMobilized(game, c, on) {
  if (!!c.mobilized === on) return { ok: false, msg: on ? 'Already mobilized.' : 'Not mobilized.' };
  if (on) {
    c.mobilized = game.month + 1;
    adjust(c, { military: 6, workers: -5 });
    logNews(game, `${c.name} orders a general mobilization.`, 'war', [c.id]);
    return { ok: true, msg: 'General mobilization: the army swells, but the factories lose their workers.' };
  }
  c.mobilized = false;
  return { ok: true, msg: 'The reserves are sent home.' };
}

function tickMobilization(game, c) {
  const war = isAtWar(game, c.id);
  if (!war && c.mobilized) { c.mobilized = false; if (isPlayer(game, c)) toastPlayer(game, 'With peace, the army demobilizes.', 'info'); }
  if (c.mobilized) c.warExhaustion = clamp(c.warExhaustion + perStep(0.6), 0, 100);
  // AI: mobilize when the war is going badly or the enemy is stronger; pick a posture.
  if (!isPlayer(game, c) && war) {
    for (const w of warsOf(game, c.id)) {
      const mine = w.a.includes(c.id) ? w.a : w.b, theirs = mine === w.a ? w.b : w.a;
      const r = sideStrength(game, mine) / sideStrength(game, theirs);
      w.posture = w.posture || {};
      const nextP = r > 1.25 ? 'offensive' : r < 0.8 ? 'defensive' : 'balanced';
      if (w.posture[c.id] !== nextP) { w.posture[c.id] = nextP; game.mapDirty = true; }
      if (!c.mobilized && (r < 1 || warScore(game, w, c.id) < -15) && game.rng.chance(perStepChance(0.15))) { c.mobilized = game.month + 1; adjust(c, { military: 4, workers: -4 }); game.mapDirty = true; }
    }
  }
}

function setPosture(game, warId, p) {
  const w = game.wars.find(x => x.id === warId);
  if (!w || !POSTURES[p]) return { ok: false, msg: 'No such war.' };
  w.posture = w.posture || {};
  w.posture[game.player] = p;
  return { ok: true, msg: `${POSTURES[p].name} posture: ${POSTURES[p].desc}` };
}
