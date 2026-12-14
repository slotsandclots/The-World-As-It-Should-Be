'use strict';
// War on the Map overlay (front lines, plan arrows, encircled pockets, battle clashes,
// army counters), Military Command Screen visuals (readiness, arms supply, general roster,
// front overviews), and seasonal atmosphere controls.
// Strictly interface-only & read-only: never mutates game state or simulation objects.

const WAR_VISUALS_PREF_KEY = 'twaisb_war_overlay';

// Module-local caches (never attached to `game`, keeping simulation state 100% read-only).
const _wvCache = { sig: '', data: null };
const _wvOccTrack = { seed: '', month: -1, occ: new Map(), recent: new Map() };
let _wvCounterHits = [];

// ------------------------------------------------------------------ pure read-only helpers

function wvSeaSet(game) {
  const set = new Set();
  const links = game && game.world && game.world.seaLinks;
  if (!links) return set;
  for (let i = 0; i < links.length; i++) {
    const a = links[i][0], b = links[i][1];
    set.add(a + ':' + b);
    set.add(b + ':' + a);
  }
  return set;
}

function wvController(p) {
  return p && p.occ != null ? p.occ : (p ? p.owner : -1);
}

// Pure read-only replica of frontSectors() that never writes `game._seaSet`.
function wvFrontSectors(game, war, side, seaSet) {
  const provs = game.world.provinces;
  const mine = new Set(side);
  const theirs = new Set(side === war.a ? war.b : war.a);
  const out = [];
  for (let i = 0; i < provs.length; i++) {
    const p = provs[i];
    if (p.owner < 0 || !theirs.has(wvController(p))) continue;
    let adj = 0, land = 0, from = -1, fromProv = null;
    for (let j = 0; j < p.neighbors.length; j++) {
      const q = p.neighbors[j];
      const qp = provs[q];
      if (!qp) continue;
      const cq = wvController(qp);
      if (mine.has(cq)) {
        adj++;
        const isSea = seaSet.has(p.id + ':' + q);
        if (!isSea) land++;
        if (!fromProv || (!isSea && seaSet.has(p.id + ':' + fromProv.id))) {
          from = cq;
          fromProv = qp;
        }
      }
    }
    if (adj) out.push({ p, adj, land, from, fromProv, n: Math.max(1, p.neighbors.length) });
  }
  return out;
}

// Compute current season info for a nation's capital hemisphere.
function warSeasonInfo(game, countryId) {
  const m = (((game && game.month) || 0) % 12 + 12) % 12;
  let south = false;
  if (game && game.world && game.countries) {
    const cid = countryId != null ? countryId : game.player;
    const c = game.countries[cid];
    const cap = c && c.capital >= 0 ? game.world.provinces[c.capital] : null;
    if (cap && game.world.H > 0) south = (cap.ly / game.world.H) > 0.52;
  }
  const sm = south ? (m + 6) % 12 : m;
  let name, icon;
  if (sm === 11 || sm <= 1) { name = 'Winter'; icon = '❄'; }
  else if (sm <= 4) { name = 'Spring'; icon = '✿'; }
  else if (sm <= 7) { name = 'Summer'; icon = '☀'; }
  else { name = 'Autumn'; icon = '🍂'; }
  return { name, icon, hemisphere: south ? 'Southern' : 'Northern', monthIndex: m, seasonMonth: sm };
}

// Map an unwarped tile-grid border vertex (tx, ty) onto the exact GLSL3 domain-warped border.
function wvSnapToWarpedBorder(tx, ty, seed) {
  if (typeof warpCoords !== 'function') return [tx, ty];
  const targetU = tx - 0.5, targetV = ty - 0.5;
  let wx = tx, wy = ty;
  for (let k = 0; k < 2; k++) {
    const w = warpCoords(wx, wy, seed);
    wx += targetU - w[0];
    wy += targetV - w[1];
  }
  return [wx, wy];
}

// Chain unit tile-edge segments into continuous polylines for crisp frontline ribbons.
function wvChainSegments(edges, seed) {
  if (!edges.length) return [];
  const adj = new Map();
  const key = (x, y) => x + ',' + y;
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    const k1 = key(e[0], e[1]), k2 = key(e[2], e[3]);
    if (!adj.has(k1)) adj.set(k1, []);
    if (!adj.has(k2)) adj.set(k2, []);
    adj.get(k1).push({ to: k2, x: e[2], y: e[3], idx: i });
    adj.get(k2).push({ to: k1, x: e[0], y: e[1], idx: i });
  }
  const used = new Uint8Array(edges.length);
  const lines = [];
  for (let i = 0; i < edges.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const e = edges[i];
    const chain = [[e[0], e[1]], [e[2], e[3]]];
    // Extend forward
    let curK = key(e[2], e[3]);
    while (true) {
      const list = adj.get(curK);
      let next = null;
      if (list) for (let j = 0; j < list.length; j++) if (!used[list[j].idx]) { next = list[j]; break; }
      if (!next) break;
      used[next.idx] = 1;
      chain.push([next.x, next.y]);
      curK = next.to;
    }
    // Extend backward
    curK = key(e[0], e[1]);
    while (true) {
      const list = adj.get(curK);
      let next = null;
      if (list) for (let j = 0; j < list.length; j++) if (!used[list[j].idx]) { next = list[j]; break; }
      if (!next) break;
      used[next.idx] = 1;
      chain.unshift([next.x, next.y]);
      curK = next.to;
    }
    // Subdivide & snap onto the exact GLSL domain-warped border, then smooth gently.
    let pts = chain;
    if (seed != null && typeof warpCoords === 'function') {
      const sub = [wvSnapToWarpedBorder(chain[0][0], chain[0][1], seed)];
      for (let k = 0; k < chain.length - 1; k++) {
        const a = chain[k], b = chain[k + 1];
        sub.push(wvSnapToWarpedBorder((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, seed));
        sub.push(wvSnapToWarpedBorder(b[0], b[1], seed));
      }
      pts = sub;
    }
    if (pts.length >= 3) {
      const sm = [pts[0]];
      for (let k = 0; k < pts.length - 1; k++) {
        const a = pts[k], b = pts[k + 1];
        sm.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
        sm.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
      sm.push(pts[pts.length - 1]);
      lines.push(sm);
    } else {
      lines.push(pts);
    }
  }
  return lines;
}

// Compute complete read-only War on the Map overlay data (fronts, pockets, arrows, clashes, counters).
function computeWarMapData(game) {
  if (!game || !game.world || !game.wars || !game.wars.length) {
    return { fronts: [], pockets: [], arrows: [], clashes: [], counters: [], warCenters: {} };
  }
  const world = game.world;
  const provs = world.provinces;
  const seedKey = String(world.seed || '');

  // Track recent occupation changes in module-local memory (never on `game`).
  if (_wvOccTrack.seed !== seedKey) {
    _wvOccTrack.seed = seedKey;
    _wvOccTrack.month = game.month;
    _wvOccTrack.occ = new Map();
    _wvOccTrack.recent = new Map();
    for (let i = 0; i < provs.length; i++) if (provs[i].occ != null) _wvOccTrack.occ.set(provs[i].id, provs[i].occ);
  } else {
    for (let i = 0; i < provs.length; i++) {
      const p = provs[i];
      const prev = _wvOccTrack.occ.get(p.id);
      const cur = p.occ != null ? p.occ : undefined;
      if (prev !== cur) {
        if (cur !== undefined) _wvOccTrack.occ.set(p.id, cur);
        else _wvOccTrack.occ.delete(p.id);
        _wvOccTrack.recent.set(p.id, game.month);
      }
    }
    for (const [pid, m] of _wvOccTrack.recent) {
      if (game.month - m > 3) _wvOccTrack.recent.delete(pid);
    }
  }

  // Signature for caching expensive grid border scan.
  let sig = `${seedKey}|${game.month}|${game.player}|`;
  for (let i = 0; i < game.wars.length; i++) {
    const w = game.wars[i];
    const pStr = w.posture ? Object.entries(w.posture).map(([k, v]) => k + ':' + v).join(',') : '';
    const fStr = w.fought ? `${w.fought.A || 0}-${w.fought.B || 0}` : '0-0';
    let aStr = '';
    const allIds = w.a.concat(w.b);
    for (let j = 0; j < allIds.length; j++) {
      const c = game.countries[allIds[j]];
      if (c) aStr += `${c.id}:${Math.round((c.army || 0) / 500)}${c.mobilized ? 'm' : ''},`;
    }
    sig += `${w.id}:${w.a.join('.')}/${w.b.join('.')}/${w.gainsA || 0}-${w.gainsB || 0}/${fStr}/${pStr}/${aStr};`;
  }
  for (let i = 0; i < provs.length; i++) {
    if (provs[i].occ != null) sig += provs[i].id + '=' + provs[i].occ + ',';
  }
  if (_wvCache.sig === sig && _wvCache.data) return _wvCache.data;

  const seaSet = wvSeaSet(game);
  const { W, H, provOf } = world;

  // Map countryId -> array of { war, sideKey ('a'|'b') }
  const warPairs = new Map(); // "c1:c2" (sorted) -> war
  const playerWarIds = new Set();
  for (let wi = 0; wi < game.wars.length; wi++) {
    const w = game.wars[wi];
    const isPlayerWar = w.a.includes(game.player) || w.b.includes(game.player);
    if (isPlayerWar) playerWarIds.add(w.id);
    for (let i = 0; i < w.a.length; i++) {
      for (let j = 0; j < w.b.length; j++) {
        const a = w.a[i], b = w.b[j];
        const k = a < b ? a + ':' + b : b + ':' + a;
        if (!warPairs.has(k) || isPlayerWar) warPairs.set(k, w);
      }
    }
  }

  // 1. Trace exact frontline border tile edges between opposing wartime controllers.
  const warEdges = new Map();
  const provCtrl = new Int32Array(provs.length);
  for (let i = 0; i < provs.length; i++) provCtrl[i] = wvController(provs[i]);

  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const p1 = provOf[row + x];
      if (p1 < 0) continue;
      const c1 = provCtrl[p1];
      if (c1 < 0) continue;
      if (x + 1 < W) {
        const p2 = provOf[row + x + 1];
        if (p2 >= 0 && p2 !== p1) {
          const c2 = provCtrl[p2];
          if (c2 >= 0 && c2 !== c1) {
            const k = c1 < c2 ? c1 + ':' + c2 : c2 + ':' + c1;
            const w = warPairs.get(k);
            if (w) {
              let list = warEdges.get(w.id);
              if (!list) { list = []; warEdges.set(w.id, list); }
              list.push([x + 1, y, x + 1, y + 1]);
            }
          }
        }
      }
      if (y + 1 < H) {
        const p3 = provOf[row + W + x];
        if (p3 >= 0 && p3 !== p1) {
          const c3 = provCtrl[p3];
          if (c3 >= 0 && c3 !== c1) {
            const k = c1 < c3 ? c1 + ':' + c3 : c3 + ':' + c1;
            const w = warPairs.get(k);
            if (w) {
              let list = warEdges.get(w.id);
              if (!list) { list = []; warEdges.set(w.id, list); }
              list.push([x, y + 1, x + 1, y + 1]);
            }
          }
        }
      }
    }
  }

  const fronts = [];
  const warCenters = {};
  const warpSeed = typeof hashString === 'function' ? (hashString(String(world.seed)) & 0xffff) : null;
  for (const [warId, edges] of warEdges) {
    const polylines = wvChainSegments(edges, warpSeed);
    const isPlayerWar = playerWarIds.has(warId);
    let sx = 0, sy = 0, cnt = 0;
    for (let i = 0; i < edges.length; i++) {
      sx += (edges[i][0] + edges[i][2]) * 0.5;
      sy += (edges[i][1] + edges[i][3]) * 0.5;
      cnt++;
    }
    if (cnt > 0) warCenters[warId] = [sx / cnt, sy / cnt];
    for (let i = 0; i < polylines.length; i++) {
      fronts.push({ warId, isPlayerWar, points: polylines[i] });
    }
  }

  // 2. Encircled / cut-off pockets, plan arrows, clashes, and army counters per war.
  const pockets = [];
  const pocketSeen = new Set();
  const arrows = [];
  const clashes = [];
  const clashSeen = new Set();
  const counters = [];
  const counterCountrySeen = new Set();

  for (let wi = 0; wi < game.wars.length; wi++) {
    const w = game.wars[wi];
    const isPlayerWar = playerWarIds.has(w.id);
    const sides = [
      { ids: w.a, enemyIds: w.b, key: 'a' },
      { ids: w.b, enemyIds: w.a, key: 'b' },
    ];
    const mightA = typeof sideMight === 'function' ? sideMight(game, w.a, w) : 1;
    const mightB = typeof sideMight === 'function' ? sideMight(game, w.b, w) : 1;

    // Fallback war center if no land border (e.g., purely maritime war)
    if (!warCenters[w.id]) {
      let cx = 0, cy = 0, cn = 0;
      const allIds = w.a.concat(w.b);
      for (let i = 0; i < allIds.length; i++) {
        const c = game.countries[allIds[i]];
        const cap = c && c.capital >= 0 ? provs[c.capital] : null;
        if (cap) { cx += cap.lx + 0.5; cy += cap.ly + 0.5; cn++; }
      }
      if (cn > 0) warCenters[w.id] = [cx / cn, cy / cn];
    }

    for (let si = 0; si < 2; si++) {
      const side = sides[si];
      const mineSet = new Set(side.ids);
      const enemySet = new Set(side.enemyIds);

      // Gather friendly-controlled provinces & supply anchors for pocket BFS.
      const held = [];
      const anchors = [];
      for (let i = 0; i < provs.length; i++) {
        const p = provs[i];
        if (p.owner < 0) continue;
        const ctrl = provCtrl[p.id];
        if (!mineSet.has(ctrl)) continue;
        held.push(p);
        const ownerC = game.countries[ctrl];
        if (ownerC && ownerC.capital === p.id) anchors.push(p.id);
      }
      if (!anchors.length && held.length) {
        let bestP = held[0];
        for (let i = 1; i < held.length; i++) if ((held[i].pop || 0) > (bestP.pop || 0)) bestP = held[i];
        anchors.push(bestP.id);
      }
      const reachable = new Set(anchors);
      const q = anchors.slice();
      for (let qi = 0; qi < q.length; qi++) {
        const cur = provs[q[qi]];
        if (!cur) continue;
        for (let j = 0; j < cur.neighbors.length; j++) {
          const nid = cur.neighbors[j];
          if (reachable.has(nid)) continue;
          if (mineSet.has(provCtrl[nid])) {
            reachable.add(nid);
            q.push(nid);
          }
        }
      }
      for (let i = 0; i < held.length; i++) {
        const p = held[i];
        if (pocketSeen.has(p.id)) continue;
        let enemyAdj = 0, landTotal = 0;
        for (let j = 0; j < p.neighbors.length; j++) {
          const nid = p.neighbors[j];
          if (seaSet.has(p.id + ':' + nid)) continue;
          landTotal++;
          if (enemySet.has(provCtrl[nid])) enemyAdj++;
        }
        const cutOff = held.length >= 2 && !reachable.has(p.id) && enemyAdj > 0;
        const surrounded = landTotal >= 2 && enemyAdj >= 2 && (enemyAdj / landTotal) >= 0.65;
        if (cutOff || surrounded) {
          pocketSeen.add(p.id);
          const ctrl = provCtrl[p.id];
          pockets.push({
            pid: p.id,
            name: p.name,
            x: p.lx + 0.5,
            y: p.ly + 0.5,
            warId: w.id,
            owner: p.owner,
            controller: ctrl,
            isPlayerWar,
            isPlayerSide: mineSet.has(game.player),
            cutOff,
            surrounded,
            ratio: landTotal ? enemyAdj / landTotal : 1,
          });
        }
      }

      // Operational advance arrows along offensive / pressing front sectors.
      const sectors = wvFrontSectors(game, w, side.ids, seaSet);
      const leadId = side.ids[0];
      const hasPlayer = mineSet.has(game.player);
      const sidePosture = (w.posture && (hasPlayer ? w.posture[game.player] : w.posture[leadId])) || 'balanced';
      const myMight = si === 0 ? mightA : mightB;
      const theirMight = si === 0 ? mightB : mightA;
      const shouldPush = sidePosture === 'offensive'
        || (sidePosture === 'balanced' && (myMight >= theirMight * 0.65 || hasPlayer));
      if (shouldPush && sectors.length) {
        const scored = sectors
          .filter(s => s.fromProv && Math.hypot(s.p.lx - s.fromProv.lx, s.p.ly - s.fromProv.ly) <= 36)
          .map(s => ({
            s,
            score: (s.adj / s.n + 0.25) * (1.4 - (s.p.rough || 0.3)) * (s.land ? 1 : 0.35),
          }))
          .sort((a, b) => b.score - a.score);
        const maxArrows = isPlayerWar
          ? (sidePosture === 'offensive' ? 3 : (myMight >= theirMight * 0.65 ? 2 : 1))
          : 1;
        const chosen = [];
        for (let i = 0; i < scored.length && chosen.length < maxArrows; i++) {
          const cand = scored[i].s;
          if (chosen.some(o => Math.hypot(o.p.lx - cand.p.lx, o.p.ly - cand.p.ly) < 5.5)) continue;
          chosen.push(cand);
          const attackerC = game.countries[cand.from] || game.countries[leadId];
          arrows.push({
            warId: w.id,
            fromId: cand.fromProv.id,
            toId: cand.p.id,
            fromX: cand.fromProv.lx + 0.5,
            fromY: cand.fromProv.ly + 0.5,
            toX: cand.p.lx + 0.5,
            toY: cand.p.ly + 0.5,
            color: (attackerC && attackerC.color) || '#d4483b',
            isPlayerWar,
            isPlayerAttack: hasPlayer,
            isSea: cand.land === 0,
            posture: sidePosture,
            targetName: cand.p.name,
          });
        }
      }

      // Battle / clash markers: recent flips, recent recorded battles (even if defender held), + hottest frontline sector.
      const recentBattleProvs = new Set();
      if (w.battles && w.battles.length) {
        for (let i = w.battles.length - 1; i >= 0; i--) {
          const b = w.battles[i];
          if (game.month - b.m > 1) break;
          recentBattleProvs.add(b.p);
        }
      }
      for (let i = 0; i < sectors.length; i++) {
        const s = sectors[i];
        if ((_wvOccTrack.recent.has(s.p.id) || recentBattleProvs.has(s.p.id)) && !clashSeen.has(s.p.id)) {
          clashSeen.add(s.p.id);
          clashes.push({
            pid: s.p.id,
            name: s.p.name,
            x: s.fromProv ? (s.p.lx + s.fromProv.lx) * 0.5 + 0.5 : s.p.lx + 0.5,
            y: s.fromProv ? (s.p.ly + s.fromProv.ly) * 0.5 + 0.5 : s.p.ly + 0.5,
            warId: w.id,
            isPlayerWar,
            recent: true,
          });
        }
      }
      if (sectors.length) {
        let hot = sectors[0];
        for (let i = 1; i < sectors.length; i++) {
          if (sectors[i].adj / sectors[i].n > hot.adj / hot.n) hot = sectors[i];
        }
        if (hot && !clashSeen.has(hot.p.id)) {
          clashSeen.add(hot.p.id);
          clashes.push({
            pid: hot.p.id,
            name: hot.p.name,
            x: hot.fromProv ? (hot.p.lx + hot.fromProv.lx) * 0.5 + 0.5 : hot.p.lx + 0.5,
            y: hot.fromProv ? (hot.p.ly + hot.fromProv.ly) * 0.5 + 0.5 : hot.p.ly + 0.5,
            warId: w.id,
            isPlayerWar,
            recent: false,
          });
        }
      }

      // Army counters per belligerent placed at their front hub(s).
      for (let ci = 0; ci < side.ids.length; ci++) {
        const cid = side.ids[ci];
        if (counterCountrySeen.has(cid)) continue;
        const c = game.countries[cid];
        if (!c || !c.alive || !(c.army > 0)) continue;
        // Collect this nation's provinces touching enemy-controlled provinces.
        const frontProvs = [];
        for (let i = 0; i < held.length; i++) {
          const p = held[i];
          if (provCtrl[p.id] !== cid) continue;
          for (let j = 0; j < p.neighbors.length; j++) {
            if (enemySet.has(provCtrl[p.neighbors[j]])) { frontProvs.push(p); break; }
          }
        }
        const hubs = [];
        if (frontProvs.length) {
          // Pick up to 2 theater hubs separated by >= 14 tiles.
          frontProvs.sort((a, b) => (b.pop || 0) - (a.pop || 0));
          for (let i = 0; i < frontProvs.length && hubs.length < (isPlayerWar ? 2 : 1); i++) {
            const fp = frontProvs[i];
            if (hubs.some(h => Math.hypot(h.x - (fp.lx + 0.5), h.y - (fp.ly + 0.5)) < 14)) continue;
            hubs.push({ x: fp.lx + 0.5, y: fp.ly + 0.5 });
          }
        } else if (c.capital >= 0 && provs[c.capital]) {
          hubs.push({ x: provs[c.capital].lx + 0.5, y: provs[c.capital].ly + 0.5 });
        }
        if (!hubs.length) continue;
        counterCountrySeen.add(cid);
        const post = (w.posture && w.posture[cid]) || 'balanced';
        const isEnemyOfPlayer = isPlayerWar && !mineSet.has(game.player);
        for (let hi = 0; hi < hubs.length; hi++) {
          counters.push({
            countryId: cid,
            name: c.name,
            color: c.color,
            army: c.army / hubs.length,
            totalArmy: c.army,
            strength: typeof strength === 'function' ? strength(c) : 0,
            posture: post,
            mobilized: !!c.mobilized,
            warId: w.id,
            isPlayerWar,
            isPlayer: cid === game.player,
            isEnemyOfPlayer,
            x: hubs[hi].x,
            y: hubs[hi].y,
          });
        }
      }
    }
  }

  const data = { fronts, pockets, arrows, clashes, counters, warCenters };
  _wvCache.sig = sig;
  _wvCache.data = data;
  return data;
}

// Pure read-only Military Command summary for the Military tab UI and unit tests.
function militarySummary(game, c) {
  const alive = game.countries.filter(x => x.alive).sort((a, b) => strength(b) - strength(a));
  const rank = alive.indexOf(c) + 1;
  const target = typeof armyTarget === 'function' ? armyTarget(c) : c.army;
  const fillRatio = target > 0 ? clamp(c.army / target, 0, 1.5) : 1;

  // Arms & fuel supply from c.econ (strictly read-only).
  const E = c.econ || {};
  // The arsenal: what the men really hold (arsenal.js): rifles, ammunition and guns, and what they make of them.
  const arsenal = typeof arsenalSummary === 'function' && c.econ ? arsenalSummary(game, c) : null;
  const armsRatio = arsenal ? arsenal.factor : 1;
  const fuelFulfill = E.fulfill && E.fulfill.fuel != null ? E.fulfill.fuel : 1;
  const armsFactories = arsenal ? arsenal.works.armsFactory + arsenal.works.munitionsWorks + arsenal.works.gunFoundry : 0;
  const supplyStatus = !arsenal || (arsenal.armed >= 0.95 && arsenal.fire >= 0.9 && arsenal.guns >= 0.6) ? 'supplied'
    : (arsenal.armed >= 0.8 && arsenal.fire >= 0.5) ? 'tight' : 'shortage';

  // High command & generals roster.
  const bestG = typeof bestGeneral === 'function' ? bestGeneral(c) : null;
  const atkBonus = typeof commandBonus === 'function' ? commandBonus(c, 'attack') : 0;
  const defBonus = typeof commandBonus === 'function' ? commandBonus(c, 'defense') : 0;
  const generals = (c.generals || []).slice().sort((a, b) => {
    if (a === bestG) return -1;
    if (b === bestG) return 1;
    return (b.skills ? b.skills.mil : 0) - (a.skills ? a.skills.mil : 0);
  }).map(g => ({
    ref: g,
    name: g.name,
    age: g.age,
    mil: g.skills ? g.skills.mil : 0,
    loyalty: g.loyalty || 0,
    ambition: g.ambition || 0,
    renown: g.renown || 0,
    won: g.won || 0,
    lost: g.lost || 0,
    traits: g.traits || [],
    isCommander: g === bestG,
    coupRisk: (g.loyalty || 0) < 28 && (g.ambition || 0) > 45,
  }));

  // Active fronts & war overviews.
  const warData = computeWarMapData(game);
  const seaSet = wvSeaSet(game);
  const wars = typeof warsOf === 'function' ? warsOf(game, c.id) : [];
  const fronts = wars.map(w => {
    const mine = w.a.includes(c.id) ? 'a' : 'b';
    const theirs = mine === 'a' ? 'b' : 'a';
    const us = w[mine].map(id => game.countries[id]).filter(Boolean);
    const them = w[theirs].map(id => game.countries[id]).filter(Boolean);
    const sU = (typeof sideStrength === 'function' ? sideStrength(game, w[mine]) : 1) * (mine === 'b' ? 1.3 : 1);
    const sT = (typeof sideStrength === 'function' ? sideStrength(game, w[theirs]) : 1) * (theirs === 'b' ? 1.3 : 1);
    const atkSectors = wvFrontSectors(game, w, w[mine], seaSet);
    const defSectors = wvFrontSectors(game, w, w[theirs], seaSet);
    const roughCount = atkSectors.filter(s => (s.p.rough || 0) >= 0.45).length;
    const seaCount = atkSectors.filter(s => s.land === 0).length;
    const mineSet = new Set(w[mine]);
    const warPockets = warData.pockets.filter(pk => pk.warId === w.id);
    const friendlyPockets = warPockets.filter(pk => mineSet.has(pk.controller)).length;
    const enemyPockets = warPockets.filter(pk => !mineSet.has(pk.controller)).length;
    let ourDead = 0, enemyDead = 0;
    if (w.dead) {
      for (const id of w[mine]) ourDead += w.dead[id] || 0;
      for (const id of w[theirs]) enemyDead += w.dead[id] || 0;
    }
    const ourOcc = game.world.provinces.filter(p => them.some(x => x.id === p.owner) && p.occ != null && us.some(x => x.id === p.occ)).length;
    const theirOcc = game.world.provinces.filter(p => us.some(x => x.id === p.owner) && p.occ != null).length;
    return {
      war: w,
      mine,
      theirs,
      us,
      them,
      sU,
      sT,
      shareU: sU / Math.max(0.01, sU + sT),
      warScore: typeof warScore === 'function' ? warScore(game, w, c.id) : 0,
      exU: w['ex' + mine.toUpperCase()] || 0,
      exT: w['ex' + theirs.toUpperCase()] || 0,
      ourOcc,
      theirOcc,
      attackSectors: atkSectors.length,
      exposedSectors: defSectors.length,
      roughCount,
      seaCount,
      friendlyPockets,
      enemyPockets,
      ourDead,
      enemyDead,
      center: warData.warCenters[w.id] || null,
    };
  });

  return {
    army: c.army,
    target,
    fillRatio,
    strength: typeof strength === 'function' ? strength(c) : 0,
    rank,
    totalNations: alive.length,
    isGP: typeof isGreatPower === 'function' ? isGreatPower(game, c.id) : false,
    mobilized: !!c.mobilized,
    warExhaustion: c.warExhaustion || 0,
    infamy: c.infamy || 0,
    milSpending: c.policy ? c.policy.military : 0,
    milLoyalty: c.factions ? c.factions.military : 50,
    defTech: typeof techSum === 'function' ? techSum(c, 'defense') : 0,
    armsRatio,
    arsenal,
    fuelFulfill,
    armsFactories,
    supplyStatus,
    atkBonus,
    defBonus,
    generals,
    fronts,
  };
}

// ------------------------------------------------------------------ map canvas overlay renderer

function wvEnabled() {
  try { return localStorage.getItem(WAR_VISUALS_PREF_KEY) !== '0'; } catch (e) { return true; }
}

function wvSetEnabled(on) {
  try { localStorage.setItem(WAR_VISUALS_PREF_KEY, on ? '1' : '0'); } catch (e) {}
}

function wvReducedMotion() {
  return !!((typeof Settings !== 'undefined' && Settings.isReducedMotion && Settings.isReducedMotion())
    || (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches));
}

function wvHasActiveAnim(game) {
  return !!(wvEnabled() && !wvReducedMotion() && game && game.wars && game.wars.length);
}

function wvFmtArmy(n) {
  if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e3) return Math.round(n / 1e3) + 'K';
  return String(Math.round(n));
}

function wvDrawUnder(ctx, P, paper, game, scaleAt) {
  if (!wvEnabled() || !game || !game.wars || !game.wars.length) return;
  const data = computeWarMapData(game);
  const now = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001;
  const reduced = wvReducedMotion();
  const dashOff = reduced ? 0 : -(now * 16) % 24;
  const arrowDashOff = reduced ? 0 : -(now * 22) % 18;

  // 1. Front lines along exact contested province borders.
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < data.fronts.length; i++) {
    const f = data.fronts[i];
    if (f.points.length < 2) continue;
    // Split on null projections (points behind camera in close 3D zoom) so lines never stretch across the screen.
    const runs = [];
    let cur = [];
    for (let j = 0; j < f.points.length; j++) {
      const q = P(f.points[j][0], f.points[j][1]);
      if (q) { cur.push(q); }
      else if (cur.length) { if (cur.length >= 2) runs.push(cur); cur = []; }
    }
    if (cur.length >= 2) runs.push(cur);
    if (!runs.length) continue;
    const drawPath = () => {
      ctx.beginPath();
      for (let r = 0; r < runs.length; r++) {
        const pts = runs[r];
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let j = 1; j < pts.length; j++) ctx.lineTo(pts[j][0], pts[j][1]);
      }
      ctx.stroke();
    };
    // Dark cartographic backing halo so fronts read clearly over any terrain/fill.
    ctx.setLineDash([]);
    ctx.lineWidth = f.isPlayerWar ? 5.2 : 3.4;
    ctx.strokeStyle = paper > 0.5 ? 'rgba(34, 18, 16, 0.42)' : 'rgba(18, 8, 8, 0.60)';
    drawPath();
    // Primary crimson frontline ribbon
    ctx.lineWidth = f.isPlayerWar ? 2.6 : 1.7;
    ctx.strokeStyle = f.isPlayerWar ? '#e03c31' : 'rgba(196, 72, 62, 0.72)';
    drawPath();
    // Animated gold/ivory frontline chevrons/dashes on player wars
    if (f.isPlayerWar) {
      ctx.setLineDash([6, 8]);
      ctx.lineDashOffset = dashOff;
      ctx.lineWidth = 1.3;
      ctx.strokeStyle = '#ffd97d';
      drawPath();
    }
  }
  ctx.setLineDash([]);
  ctx.restore();

  // 2. Encircled / isolated pocket rings.
  if (data.pockets.length) {
    ctx.save();
    for (let i = 0; i < data.pockets.length; i++) {
      const pk = data.pockets[i];
      const q = P(pk.x, pk.y);
      if (!q) continue;
      const sc = scaleAt ? scaleAt(pk.x, pk.y) : 10;
      const r = clamp(sc * 1.15, 9, 24);
      const pulse = reduced ? 1 : (0.85 + 0.15 * Math.sin(now * 4 + pk.pid));
      ctx.beginPath();
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = pk.isPlayerWar ? 2.2 : 1.5;
      ctx.strokeStyle = pk.isPlayerSide
        ? `rgba(235, 90, 48, ${(0.88 * pulse).toFixed(2)})`
        : `rgba(230, 168, 52, ${(0.80 * pulse).toFixed(2)})`;
      ctx.arc(q[0], q[1], r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = pk.isPlayerSide ? 'rgba(210, 48, 38, 0.14)' : 'rgba(220, 150, 40, 0.12)';
      ctx.fill();
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 3. Curved operational plan / advance arrows.
  if (data.arrows.length) {
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < data.arrows.length; i++) {
      const a = data.arrows[i];
      const p0 = P(a.fromX, a.fromY), p1 = P(a.toX, a.toY);
      if (!p0 || !p1) continue;
      const dx = p1[0] - p0[0], dy = p1[1] - p0[1];
      const len = Math.hypot(dx, dy);
      if (len < 12) continue;
      // Shorten slightly at both ends so arrow sits neatly between staging & target centers.
      const sx = p0[0] + dx * 0.12, sy = p0[1] + dy * 0.12;
      const ex = p1[0] - dx * 0.14, ey = p1[1] - dy * 0.14;
      const nx = -dy / len, ny = dx / len;
      const bend = Math.min(20, len * 0.18) * ((a.fromId % 2 === 0) ? 1 : -1);
      const cx = (sx + ex) * 0.5 + nx * bend;
      const cy = (sy + ey) * 0.5 + ny * bend;

      const strokeCol = a.isPlayerAttack ? '#f3b73f' : (a.isPlayerWar ? '#e34c40' : 'rgba(204, 96, 84, 0.68)');
      // Subtle dark outline
      ctx.setLineDash(a.isSea ? [6, 5] : []);
      ctx.lineDashOffset = 0;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(cx, cy, ex, ey);
      ctx.lineWidth = a.isPlayerWar ? 5.0 : 3.4;
      ctx.strokeStyle = 'rgba(22, 14, 12, 0.48)';
      ctx.stroke();
      // Main shaft
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(cx, cy, ex, ey);
      ctx.lineWidth = a.isPlayerWar ? 2.6 : 1.7;
      ctx.strokeStyle = strokeCol;
      ctx.stroke();
      // Animated marching flow dashes moving from staging province toward target
      if (!reduced) {
        ctx.setLineDash([5, 13]);
        ctx.lineDashOffset = arrowDashOff;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(cx, cy, ex, ey);
        ctx.lineWidth = a.isPlayerWar ? 1.8 : 1.1;
        ctx.strokeStyle = a.isPlayerAttack ? '#fff5cc' : 'rgba(255, 224, 210, 0.85)';
        ctx.stroke();
      }
      ctx.setLineDash([]);
      // Arrowhead along end tangent (ex - cx, ey - cy)
      const ang = Math.atan2(ey - cy, ex - cx);
      const head = a.isPlayerWar ? 9.5 : 6.8;
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.lineTo(ex - Math.cos(ang - 0.52) * head, ey - Math.sin(ang - 0.52) * head);
      ctx.lineTo(ex - Math.cos(ang + 0.52) * head, ey - Math.sin(ang + 0.52) * head);
      ctx.closePath();
      ctx.fillStyle = strokeCol;
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(22, 14, 12, 0.65)';
      ctx.stroke();
    }
    ctx.restore();
  }
}

function wvDrawOver(ctx, P, paper, game, wr) {
  _wvCounterHits = [];
  if (!wvEnabled() || !game || !game.wars || !game.wars.length) return;
  const data = computeWarMapData(game);
  const now = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001;
  const reduced = wvReducedMotion();

  // 1. Battle / clash medallions along contested sectors.
  ctx.save();
  for (let i = 0; i < data.clashes.length; i++) {
    const cl = data.clashes[i];
    const q = P(cl.x, cl.y);
    if (!q || q[0] < -20 || q[0] > wr.width + 20 || q[1] < -20 || q[1] > wr.height + 20) continue;
    const r = cl.isPlayerWar ? 10 : 7.5;
    if (cl.recent && !reduced) {
      const wave = (now * 0.8 + i * 0.37) % 1;
      ctx.beginPath();
      ctx.arc(q[0], q[1], r + wave * 12, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(235, 82, 56, ${((1 - wave) * 0.65).toFixed(2)})`;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(q[0], q[1], r, 0, Math.PI * 2);
    ctx.fillStyle = cl.isPlayerWar ? '#8d1f1a' : 'rgba(116, 36, 32, 0.85)';
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = cl.isPlayerWar ? '#f6d27a' : 'rgba(235, 200, 145, 0.75)';
    ctx.stroke();
    ctx.fillStyle = '#fff5dc';
    ctx.font = `700 ${cl.isPlayerWar ? 11 : 9}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⚔', q[0], q[1] + 0.5);
  }
  ctx.restore();

  // 2. Cartographic Army Counters (screen-space collision-free, player wars prioritized).
  const sortedCounters = data.counters.slice().sort((a, b) => {
    if (a.isPlayer !== b.isPlayer) return a.isPlayer ? -1 : 1;
    if (a.isPlayerWar !== b.isPlayerWar) return a.isPlayerWar ? -1 : 1;
    return b.army - a.army;
  });
  const placed = [];
  ctx.save();
  for (let i = 0; i < sortedCounters.length; i++) {
    const ct = sortedCounters[i];
    const q = P(ct.x, ct.y);
    if (!q || q[0] < 24 || q[0] > wr.width - 24 || q[1] < 24 || q[1] > wr.height - 24) continue;
    // Offset slightly upward so it doesn't hide capital stars directly underneath.
    const x = q[0], y = q[1] - 18;
    const glyph = ct.posture === 'offensive' ? '⚔' : ct.posture === 'defensive' ? '🛡' : '⚖';
    const label = wvFmtArmy(ct.army) + (ct.mobilized ? '★' : '');
    ctx.font = '600 10.5px system-ui, -apple-system, sans-serif';
    const tw = ctx.measureText(label).width;
    const w = Math.ceil(tw + 28), h = 18;
    const bx = x - w * 0.5, by = y - h * 0.5;
    if (placed.some(p => Math.abs(p.x - x) < (p.w + w) * 0.52 && Math.abs(p.y - y) < 20)) continue;
    placed.push({ x, y, w, h });
    _wvCounterHits.push({ x: bx, y: by, w, h, counter: ct });

    // Rounded military standard counter pill
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(bx, by, w, h, 4);
    else ctx.rect(bx, by, w, h);
    ctx.fillStyle = paper > 0.5 ? 'rgba(38, 28, 20, 0.88)' : 'rgba(18, 22, 30, 0.88)';
    ctx.fill();
    ctx.lineWidth = ct.isPlayer ? 1.6 : (ct.isEnemyOfPlayer ? 1.4 : 1.0);
    ctx.strokeStyle = ct.isPlayer ? '#f0c451' : (ct.isEnemyOfPlayer ? '#e25447' : 'rgba(210, 195, 165, 0.55)');
    ctx.stroke();

    // Left nation color band
    ctx.fillStyle = ct.color || '#c8a855';
    ctx.fillRect(bx + 2, by + 2, 5, h - 4);

    // Posture glyph + troop figure
    ctx.fillStyle = '#f5eedc';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(glyph, bx + 9, y + 0.5);
    ctx.fillStyle = ct.isPlayer ? '#ffe28a' : '#f5eedc';
    ctx.fillText(label, bx + 21, y + 0.5);
  }
  ctx.restore();
}

// ------------------------------------------------------------------ Military Command Screen renderer

function wvMiniBar(label, val, max, color, text) {
  const pctW = clamp((val / Math.max(1, max)) * 100, 0, 100).toFixed(1);
  return `<div class="mil-mini-stat">
    <div class="mil-mini-stat-top"><span>${label}</span><b>${text != null ? text : Math.round(val)}</b></div>
    <div class="mil-mini-bar"><i style="width:${pctW}%;background:${color}"></i></div>
  </div>`;
}

// The arsenal card: the three arms the army holds against what its men need, this month's orders and what
// came, where they are made, and the arms money. Everything is read from arsenalSummary (arsenal.js).
function renderArsenalCard(s, c, g) {
  const A = s.arsenal;
  if (!A) return '';
  const pl = (c.econ && c.econ.pl) || 1, num = v => v >= 100 ? Math.round(v).toLocaleString('en-US') : v.toFixed(1);
  const WHAT = {
    smallArms: `Rifles, side arms and machine guns. ${fmtPop(A.armedMen)} of our ${fmtPop(A.men)} men have one; a man without is worth little in a fight. They wear out, and the fallen lose theirs.`,
    ammunition: `Cartridges and shells, made from explosives and steel. The need is a campaign's reserve for our riflemen and guns; every battle fires some of it, and practice and spoiling take a little each month. Rifles and guns without it are silent.`,
    artillery: `Guns, cast and bored in a gun foundry from steel. The need is the standard park for an army our size; our men can serve up to twice that. Guns count only as far as they have shells.`,
  };
  let rows = '';
  for (const r of A.rows) {
    const share = r.need > 0 ? r.held / r.need : 1, cls = share >= 0.95 ? 'good' : share >= 0.6 ? 'warn' : 'bad';
    const src = r.made > 0.05 || r.imported > 0.05 ? `${num(r.made)}${r.imported > 0.05 ? `+${num(r.imported)}` : ''}` : '<span class="bad">none</span>';
    rows += `<tr title="${esc(WHAT[r.g])}"><td>${typeof goodIcon === 'function' ? goodIcon(r.g, 14) : ''} ${esc(r.name)}</td>
      <td class="num">${num(r.held)}</td><td class="num">${num(r.need)}</td><td class="num ${cls}">${pct0(share)}</td>
      <td class="num">${r.ordered > 0.05 ? `${num(r.got)}/${num(r.ordered)}` : '<span class="muted">none</span>'}</td>
      <td class="num">${src}</td><td class="num ${r.price > 1.3 ? 'bad' : r.price < 0.85 ? 'good' : ''}">${Math.round(r.price * 100)}%</td></tr>`;
  }
  const W = A.works, worksLine = `${W.armsFactory} small arms works, ${W.munitionsWorks} munitions works and ${W.gunFoundry} gun ${W.gunFoundry === 1 ? 'foundry' : 'foundries'} (levels)`;
  const last = A.battles >= 99 ? 'more than a hundred battles' : A.battles >= 1.5 ? `about ${Math.round(A.battles)} battles` : A.battles >= 0.5 ? 'one battle' : 'less than one battle';
  return `<div class="card">
    <h3 style="margin:0 0 4px">The arsenal</h3>
    <p class="small muted" style="margin:0 0 6px">What our army really holds. The state orders arms with ${Math.round(ARSENAL.BUDGET * 100)}% of the military budget: rifles for the men first, then ammunition, then guns; what the market delivers is paid for and goes into the arsenal.</p>
    <table class="list" style="width:100%;table-layout:auto;font-size:12px"><tr><th>Arms</th><th class="num">Held</th><th class="num">Need</th><th class="num"></th><th class="num" title="Delivered this month, of what was ordered">Got</th><th class="num" title="Made in our works this month (for every buyer), + brought in from abroad">Made</th><th class="num">Price</th></tr>${rows}</table>
    <div class="small" style="margin-top:6px">Our magazines would last <b>${last}</b> at the full rate of fire. We have ${worksLine}.</div>
    <div class="small muted">Arms budget ${fmtFlow(A.budget * pl)} a month: ${fmtFlow(A.spent * pl)} spent on what was delivered${A.unspent > 1e-9 ? `, ${fmtFlow(A.unspent * pl)} not spent (nothing more was needed, or the market had none to sell) and kept in the treasury` : ''}.</div>
  </div>`;
}

function renderMilitaryOverhaul(ui, c, g) {
  const s = militarySummary(g, c);
  const fillPct = clamp(s.fillRatio * 100, 0, 100);
  const supplyLabel = s.supplyStatus === 'supplied' ? 'Well armed' : s.supplyStatus === 'tight' ? 'Short of arms' : 'Badly armed';
  const supplyCls = s.supplyStatus === 'supplied' ? 'good' : s.supplyStatus === 'tight' ? 'warn' : 'bad';

  let h = `<div class="mil-dash">`;

  // 1. Force Readiness & Supply Dashboard
  h += `<div class="card">
    <div class="mil-readiness-head">
      <h3 style="margin:0">${icon('military', 16)} Army &amp; Supply Readiness</h3>
      <span class="mil-rank-pill${s.isGP ? ' gp' : ''}">#${s.rank} of ${s.totalNations}${s.isGP ? ' · ★ Great Power' : ''}</span>
    </div>
    <div class="mil-gauge-wrap">
      <div class="mil-gauge-label">
        <span>Standing army: <b>${fmtPop(s.army)}</b>${s.mobilized ? ' <span class="warn">(Mobilized)</span>' : ''}</span>
        <span class="muted">Target ${fmtPop(s.target)} (${Math.round(s.fillRatio * 100)}%)</span>
      </div>
      <div class="mil-gauge-track"><div class="mil-gauge-fill${s.mobilized ? ' mob' : ''}" style="width:${fillPct.toFixed(1)}%"></div></div>
    </div>
    <div class="mil-supply-grid">
      <div class="mil-kpi">
        <span class="mil-kpi-label">Combat strength</span>
        <div class="mil-kpi-val"><span>${ui.slideSpan ? ui.slideSpan('strength', s.strength, v => v.toFixed(0), false) : s.strength.toFixed(0)}</span><span class="small muted">+${Math.round(s.defTech * 100)}% def</span></div>
        <span class="mil-kpi-sub">Budget ${s.milSpending.toFixed(1)}% of GDP · ${c.allies.length} ${c.allies.length === 1 ? 'ally' : 'allies'}</span>
      </div>
      <div class="mil-kpi">
        <span class="mil-kpi-label">Arms in the men's hands</span>
        <div class="mil-kpi-val" title="A soldier's weight in a fight, from what the army really holds: 100% is every man with a rifle and cartridges and a standard park of guns with shells behind them. More guns raise it; men without rifles, or rifles without cartridges, cut it."><span><i class="mil-status-dot ${supplyCls}"></i> ${supplyLabel}</span><span class="small ${supplyCls}">${Math.round(s.armsRatio * 100)}%</span></div>
        <span class="mil-kpi-sub">${s.arsenal ? `rifles for ${pct0(s.arsenal.armed)} of the men · ammunition ${pct0(s.arsenal.fire)} · guns ${pct0(s.arsenal.guns)}` : ''} · fuel ${Math.round(s.fuelFulfill * 100)}%</span>
      </div>
      <div class="mil-kpi">
        <span class="mil-kpi-label">War exhaustion</span>
        <div class="mil-kpi-val"><span class="${s.warExhaustion > 40 ? 'bad' : s.warExhaustion > 20 ? 'warn' : ''}">${Math.round(s.warExhaustion)} / 100</span></div>
        <span class="mil-kpi-sub">Occupied land: ${pct(occupiedShare(g, c))} of pop</span>
      </div>
      <div class="mil-kpi">
        <span class="mil-kpi-label">Infamy &amp; Standing</span>
        <div class="mil-kpi-val"><span class="${s.infamy >= INFAMY.coalitionAt ? 'bad' : s.infamy >= INFAMY.coalitionAt * 0.7 ? 'warn' : ''}">${Math.round(s.infamy)} / ${INFAMY.coalitionAt}</span></div>
        <span class="mil-kpi-sub">${s.infamy >= INFAMY.coalitionAt ? 'Coalition danger!' : 'Coalition threshold'}</span>
      </div>
    </div>
    <div style="margin-top:8px">${bar('Officer corps loyalty', s.milLoyalty, { why: 'faction:military' })}</div>
    <div style="margin-top:6px"><button data-act="tab" data-tab="economy">Adjust military spending →</button></div>
  </div>`;

  h += renderArsenalCard(s, c, g);

  // Subject arms limit and disarmament treaty warnings (preserved)
  if (c.treaty && c.treaty.subject) {
    h += `<div class="alert ${c.treaty.broken ? 'bad' : 'warn'} small">${c.treaty.broken
      ? `We broke the limit our overlord set on our army in ${gameDate(g, c.treaty.broken)}.`
      : `As a subject of the ${esc(formalName(g.countries[c.treaty.by[0]]))}, our military spending may not exceed ${c.treaty.milCap}% of GDP. Going over it breaks the treaty (infamy, and our overlord's anger).`}</div>`;
  } else if (c.treaty && c.treaty.until > g.month) {
    h += `<div class="alert ${c.treaty.broken ? 'bad' : 'warn'} small">${c.treaty.broken
      ? `We repudiated the disarmament clauses in ${gameDate(g, c.treaty.broken)}. The victors (${c.treaty.by.map(id => esc(g.countries[id].name)).join(', ')}) watch us closely.`
      : `Disarmed by treaty until ${gameDate(g, c.treaty.until)}: military spending may not exceed ${c.treaty.milCap}% of GDP. Going over it breaks the treaty (infamy, and the victors' anger).`}</div>`;
  }

  // 2. High Command & General Roster
  const bonusStr = (s.atkBonus > 0 || s.defBonus > 0)
    ? `Command bonus: <b class="good">+${Math.round(s.atkBonus * 100)}%</b> atk · <b class="good">+${Math.round(s.defBonus * 100)}%</b> def`
    : `Battle traits earned in combat`;
  h += `<div class="card">
    <div class="mil-readiness-head">
      <h3 style="margin:0">High Command &amp; Generals</h3>
      <span class="small muted">${bonusStr}</span>
    </div>
    <div class="mil-roster">`;
  if (!s.generals.length) {
    h += `<p class="small muted" style="margin:4px 0">No generals currently commissioned.</p>`;
  } else {
    for (const gm of s.generals) {
      const port = typeof portraitSVG === 'function' ? portraitSVG(gm.ref, { size: 48 }) : '';
      const traitsHtml = gm.traits.map(t => {
        const td = typeof TRAITS !== 'undefined' && TRAITS[t];
        return `<span class="mil-trait-chip" title="${esc(td ? td.desc : t)}">${esc(td ? td.name : t)}</span>`;
      }).join('');
      const loyCol = gm.loyalty >= 60 ? 'var(--good)' : gm.loyalty >= 30 ? 'var(--warn)' : 'var(--bad)';
      const ambCol = gm.ambition >= 70 ? 'var(--bad)' : gm.ambition >= 45 ? 'var(--warn)' : 'var(--muted)';
      h += `<div class="mil-gen-card${gm.isCommander ? ' commander' : ''}${gm.coupRisk ? ' risk' : ''}">
        <div class="mil-gen-portrait">${port}</div>
        <div>
          <div class="mil-gen-top">
            <span class="mil-gen-name">${esc(gm.name)} <span class="muted small">(${gm.age})</span></span>
            <span>${gm.isCommander ? '<span class="mil-gen-tag">★ Commander</span>' : ''}${gm.coupRisk ? ' <span class="mil-gen-tag risk">⚠ Coup risk</span>' : ''}</span>
          </div>
          <div class="mil-gen-bars">
            ${wvMiniBar('Skill', gm.mil, 10, 'var(--gold)', gm.mil + '/10')}
            ${wvMiniBar('Loyalty', gm.loyalty, 100, loyCol, Math.round(gm.loyalty))}
            ${wvMiniBar('Ambition', gm.ambition, 100, ambCol, Math.round(gm.ambition))}
          </div>
          <div class="mil-gen-meta">
            ${traitsHtml}
            ${gm.won || gm.lost ? `<span>Battles: <b>${gm.won}W–${gm.lost}L</b></span>` : ''}
            ${gm.renown > 15 ? `<span>Renown <b>${Math.round(gm.renown)}</b></span>` : ''}
          </div>
        </div>
      </div>`;
    }
  }
  h += `</div>
    <div style="margin-top:8px"><button data-act="tab" data-tab="leader">Manage officers (honor, retire, arrest) →</button></div>
  </div>`;

  // 3. Mobilization & Active Wars with Visual Front Overviews
  h += `<h4>Active Wars &amp; Fronts</h4>`;
  if (!s.fronts.length) {
    h += `<div class="card"><p class="muted small" style="margin:0">We are at peace. Front lines, campaign arrows, and army counters appear automatically on the map whenever wars break out.</p></div>`;
  }
  if (isAtWar(g, c.id) || c.mobilized) {
    h += `<div class="card"><h3>${icon('military', 16)} Mobilization</h3><p class="small" style="margin-top:0">${c.mobilized
      ? `<b class="warn">The nation is mobilized</b> since ${gameDate(g, c.mobilized - 1)}: the army grows toward 160% of its peacetime size, but factories lose 10% of their output, approval suffers and war exhaustion builds faster.`
      : 'Call up the reserves: the army grows toward 160% of its peacetime size, at the cost of 10% of industrial output, approval and faster war exhaustion.'}</p>
      <button class="${c.mobilized ? '' : 'danger'}" data-act="mobilize" data-on="${c.mobilized ? 0 : 1}">${c.mobilized ? 'Demobilize' : 'General mobilization'}</button></div>`;
  }

  for (const f of s.fronts) {
    const w = f.war;
    const pctU = clamp(f.shareU * 100, 5, 95);
    const ws = Math.round(f.warScore);
    const wsW = clamp(Math.abs(ws), 0, 100) * 0.5;
    const wsLeft = ws >= 0 ? 50 : 50 - wsW;
    const wsCol = ws >= 0 ? 'var(--good)' : 'var(--bad)';
    const curPosture = (w.posture && w.posture[c.id]) || 'balanced';

    const badge = w.world ? ' <span class="badge" style="background:#8a2b2b">World war</span>'
      : w.civil ? ' <span class="badge" style="background:#a63d2d">Civil war</span>'
      : w.secession ? ' <span class="badge" style="background:#9a6b24">War of secession</span>' : '';
    let civilBanner = '';
    if (w.civil || w.secession) {
      const mine = w.a.includes(c.id) ? 'a' : 'b', theirs = mine === 'a' ? 'b' : 'a';
      const meta = w.civil || w.secession;
      const backed = Object.entries(meta.backed || {}).filter(([id]) => g.countries[+id] && g.countries[+id].alive);
      const ourBack = backed.filter(([, b]) => b.side === mine).map(([id]) => esc(g.countries[+id].name));
      const theirBack = backed.filter(([, b]) => b.side === theirs).map(([id]) => esc(g.countries[+id].name));
      const stakes = w.civil
        ? `Decisive victory reunites ${esc(w.civil.origName)}; defeat ends your game. An exhausted stalemate peace divides the country in two.`
        : `Victory restores ${esc(w.secession.name)} to the union; negotiated peace leaves it independent.`;
      civilBanner = `<p class="small" style="margin:3px 0 6px">${stakes}</p>` +
        (backed.length ? `<div class="kv small"><span>Foreign backers</span><span>${ourBack.length ? `<span class="good">Us: ${ourBack.join(', ')}</span>` : ''}${ourBack.length && theirBack.length ? ' · ' : ''}${theirBack.length ? `<span class="bad">Enemy: ${theirBack.join(', ')}</span>` : ''}</span></div>` : '');
    }

    h += `<div class="card war-card${w.world ? ' world-war' : w.civil || w.secession ? ' civil-war' : ''}">
      <h3>⚔ ${esc(w.name)}${badge}</h3>
      <div class="small muted">Since ${gameDate(g, w.start)} · ${g.month - w.start} months${w.world ? ` · began as the ${esc(w.oldName)}. The great powers will settle it at a peace conference.` : ''}</div>
      ${civilBanner}
      <div class="kv"><span>Our side</span><span>${f.us.map(x => swatch(x) + ' ' + esc(x.name)).join(', ')}</span></div>
      <div class="kv"><span>Enemy</span><span>${f.them.map(x => swatch(x) + ' ' + esc(x.name)).join(', ')}</span></div>

      <div class="mil-front-viz">
        <div class="mil-tug-head">
          <span class="good">Our front: ${f.sU.toFixed(0)} (${Math.round(f.shareU * 100)}%)</span>
          <span class="bad">Enemy: ${f.sT.toFixed(0)}</span>
        </div>
        <svg class="mil-tug-svg" viewBox="0 0 240 14" preserveAspectRatio="none" aria-label="Force balance">
          <rect x="0" y="2" width="${(pctU * 2.4).toFixed(1)}" height="10" rx="3" fill="var(--good)" opacity="0.85"/>
          <rect x="${(pctU * 2.4).toFixed(1)}" y="2" width="${(240 - pctU * 2.4).toFixed(1)}" height="10" rx="3" fill="var(--bad)" opacity="0.82"/>
          <line x1="120" y1="0" x2="120" y2="14" stroke="var(--text)" stroke-width="1.2" opacity="0.5"/>
        </svg>
        <div class="mil-score-wrap">
          <span class="muted">War score</span>
          <div class="mil-score-bar"><div class="mil-score-mid"></div><div class="mil-score-fill" style="left:${wsLeft.toFixed(1)}%;width:${wsW.toFixed(1)}%;background:${wsCol}"></div></div>
          <b class="${ws >= 0 ? 'good' : 'bad'}">${fmtSigned(ws, 0)}</b>
        </div>
        <div class="mil-front-pills">
          <span class="mil-fpill good">⚔ ${f.attackSectors} attack sectors</span>
          <span class="mil-fpill${f.exposedSectors > f.attackSectors ? ' warn' : ''}">🛡 ${f.exposedSectors} exposed</span>
          <span class="mil-fpill good">+${f.ourOcc} occupied</span>
          <span class="mil-fpill${f.theirOcc > 0 ? ' bad' : ''}">−${f.theirOcc} lost</span>
          ${f.roughCount > 0 ? `<span class="mil-fpill">⛰ ${f.roughCount} rough</span>` : ''}
          ${f.seaCount > 0 ? `<span class="mil-fpill">⚓ ${f.seaCount} naval</span>` : ''}
          ${f.friendlyPockets > 0 ? `<span class="mil-fpill bad">⊘ ${f.friendlyPockets} cut-off</span>` : ''}
          ${f.enemyPockets > 0 ? `<span class="mil-fpill good">⊘ ${f.enemyPockets} enemy pocket${f.enemyPockets > 1 ? 's' : ''}</span>` : ''}
          ${(f.ourDead + f.enemyDead) > 0 ? `<span class="mil-fpill">☠ ${fmtPop(f.ourDead)} vs ${fmtPop(f.enemyDead)}</span>` : ''}
        </div>
        <div class="kv small"><span>Exhaustion</span><span>${Math.round(f.exU)} vs ${Math.round(f.exT)}</span></div>
      </div>
      ${typeof UI !== 'undefined' && typeof UI.warRecordHtml === 'function' ? UI.warRecordHtml(g, w, w.a.includes(c.id) ? 'a' : 'b') : ''}

      <div class="small" style="margin:6px 0 2px">Posture: ${Object.entries(POSTURES).map(([k, P]) => `<button class="${curPosture === k ? 'active' : ''}" data-act="posture" data-war="${w.id}" data-p="${k}" title="${esc(P.desc)}">${P.name}</button>`).join(' ')}</div>
      <div class="mil-war-actions">
        ${f.center ? `<button class="wv-focus-front" data-fx="${f.center[0].toFixed(2)}" data-fy="${f.center[1].toFixed(2)}">◎ Focus front on map</button>` : ''}
        <button data-act="peace" data-war="${w.id}" ${peaceOfferWait(g, w) > 0 ? 'disabled' : ''}>Negotiate peace…</button>
      </div>
    </div>`;
  }

  // 4. Neighbors table (preserved)
  const ns = getNeighbors(g, c.id).map(id => g.countries[id]);
  h += `<h4>Neighbors</h4><table class="list"><tr><th>Nation</th><th>Gov</th><th>Strength</th><th>Rel.</th></tr>`;
  for (const n of ns.sort((a, b) => strength(b) - strength(a))) {
    const rel = relation(g, c.id, n.id);
    h += `<tr class="click" data-act="select" data-id="${n.id}"><td>${swatch(n)} ${esc(n.name)}${atWarWith(g, c.id, n.id) ? ' ⚔' : c.allies.includes(n.id) ? ' 🤝' : ''}</td><td>${govBadge(n.gov)}</td><td>${strength(n).toFixed(0)}</td><td class="${rel < 0 ? 'bad' : 'good'}">${Math.round(rel)}</td></tr>`;
  }
  h += `</table></div>`;
  return h;
}

// ------------------------------------------------------------------ Camera focus & UI wiring

function wvFocusPoint(x, y) {
  if (typeof App === 'undefined' || !App.renderer || !App.renderer.world) return;
  const v3 = App.map3d || App.renderer.view3d;
  if (v3 && v3.active) {
    v3.goal.tx = x;
    v3.goal.tz = y;
    const targetDist = Math.min(v3.goal.d, Math.max(v3.world.W, v3.world.H) * 0.28);
    v3.goal.d = clamp(targetDist, MAP3D.MIN_DIST * 1.4, v3.maxDist());
    v3.clampGoal();
    v3.dirty = true;
    v3.labelsDirty = true;
  } else if (typeof UI !== 'undefined' && UI.view && App.renderer.canvas) {
    const wr = document.getElementById('map-wrap').getBoundingClientRect();
    const mr = App.renderer.canvas.getBoundingClientRect();
    const z0 = UI.view.z || 1;
    const baseW = mr.width / z0, baseH = mr.height / z0;
    const ox = (mr.left - wr.left - UI.view.x) / z0;
    const oy = (mr.top - wr.top - UI.view.y) / z0;
    const z = Math.max(z0, 2.4);
    UI.view.z = z;
    UI.view.x = wr.width * 0.5 - (ox + (x / App.renderer.world.W) * baseW) * z;
    UI.view.y = wr.height * 0.5 - (oy + (y / App.renderer.world.H) * baseH) * z;
    if (UI.applyView) UI.applyView();
  }
}

function wvInstallHooks() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  // 1. Wrap LabelLayer.prototype.draw to render War on the Map seamlessly in both 3D & 2D.
  if (typeof LabelLayer !== 'undefined' && LabelLayer.prototype && !LabelLayer.prototype._wvWrapped) {
    const origDraw = LabelLayer.prototype.draw;
    LabelLayer.prototype._wvWrapped = true;
    LabelLayer.prototype.draw = function (game, selected, player, before) {
      const v3 = this.r && this.r.view3d && this.r.view3d.active ? this.r.view3d : null;
      const mr = this.r && this.r.canvas ? this.r.canvas.getBoundingClientRect() : null;
      const wr = this.wrap ? this.wrap.getBoundingClientRect() : null;
      const fx = (mr && this.r && this.r.world) ? mr.width / this.r.world.W : 1;
      const fy = (mr && this.r && this.r.world) ? mr.height / this.r.world.H : 1;
      const scaleAt = v3 ? (x, y) => v3.scaleAt(x, y) : () => fx;
      const flatP = v3
        ? (x, y) => v3.project(x, y, true)
        : (x, y) => (mr && wr ? [mr.left - wr.left + x * fx, mr.top - wr.top + y * fy] : null);

      const wrappedBefore = (ctx, P, paper) => {
        if (typeof before === 'function') before(ctx, P, paper);
        wvDrawUnder(ctx, flatP, paper, game, scaleAt);
      };
      origDraw.call(this, game, selected, player, wrappedBefore);
      if (game && this.r && this.r.world && wr) {
        const paper = v3 ? v3.paperBlend() : 0;
        const P = v3
          ? (x, y, flat) => v3.project(x, y, flat)
          : (x, y) => [mr.left - wr.left + x * fx, mr.top - wr.top + y * fy];
        wvDrawOver(this.ctx, P, paper, game, wr);
        // In 2D flat-map mode (no WebGL RAF loop), self-schedule throttled war overlay frames.
        if (!v3 && wvHasActiveAnim(game) && !this._wvAnimTimer && typeof requestAnimationFrame === 'function') {
          this._wvAnimTimer = setTimeout(() => {
            this._wvAnimTimer = 0;
            requestAnimationFrame(() => {
              if (typeof UI !== 'undefined' && UI.drawLabels) UI.drawLabels();
            });
          }, 65);
        }
      }
    };
  }

  // 2. Wrap UI.viewMilitary for the upgraded Military Command Screen.
  if (typeof UI !== 'undefined' && typeof UI.viewMilitary === 'function' && !UI._wvMilWrapped) {
    UI._wvMilWrapped = true;
    UI.viewMilitary = function (c, g) {
      return renderMilitaryOverhaul(this, c, g);
    };
  }

  // 3. Inject War Overlay (⚔) & Seasonal Atmosphere (❄/✿/☀/🍂) buttons into #map-zoom.
  const WV_SWORDS_SVG = '<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 16l3.2-3.2M16 4l-7.8 7.8M13.5 4H16v2.5M6.2 11.4l2.4 2.4"/><path d="M16 16l-3.2-3.2M4 4l7.8 7.8M6.5 4H4v2.5M13.8 11.4l-2.4 2.4"/></svg>';
  const wvSeasonSvg = name => {
    if (name === 'Winter') return '<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M10 2.5v15M2.5 10h15M4.7 4.7l10.6 10.6M15.3 4.7L4.7 15.3M8.2 4.3L10 6.1l1.8-1.8M8.2 15.7L10 13.9l1.8 1.8M4.3 8.2L6.1 10l-1.8 1.8M15.7 8.2L13.9 10l1.8 1.8"/></svg>';
    if (name === 'Spring') return '<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10" cy="10" r="2.1"/><path d="M10 3.2c1.8 0 2.4 2.6 0 4.5-2.4-1.9-1.8-4.5 0-4.5zM10 16.8c1.8 0 2.4-2.6 0-4.5-2.4 1.9-1.8 4.5 0 4.5zM3.2 10c0-1.8 2.6-2.4 4.5 0-1.9 2.4-4.5 1.8-4.5 0zM16.8 10c0-1.8-2.6-2.4-4.5 0 1.9 2.4 4.5 1.8 4.5 0z"/></svg>';
    if (name === 'Autumn') return '<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15.5 4.5C9.5 4.8 5.2 8.2 4.8 14.5c6.2-.4 9.9-4.2 10.7-10zM4.5 15.5L12 8M8.5 11.5h3.2M10.5 9.5V6.6"/></svg>';
    return '<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="3.4"/><path d="M10 2.6v2M10 15.4v2M2.6 10h2M15.4 10h2M4.8 4.8l1.4 1.4M13.8 13.8l1.4 1.4M15.2 4.8l-1.4 1.4M6.2 13.8l-1.4 1.4"/></svg>';
  };

  const zoomBar = document.getElementById('map-zoom');
  if (zoomBar && !document.getElementById('wv-war-btn')) {
    const warBtn = document.createElement('button');
    warBtn.id = 'wv-war-btn';
    warBtn.className = 'wv-btn';
    warBtn.innerHTML = WV_SWORDS_SVG;
    warBtn.setAttribute('aria-label', 'Toggle war overlay');
    warBtn.title = 'Toggle war overlay on the map (front lines, advance arrows, pockets, army counters)';
    zoomBar.appendChild(warBtn);

    const seaBtn = document.createElement('button');
    seaBtn.id = 'wv-season-btn';
    seaBtn.className = 'wv-btn';
    seaBtn.innerHTML = wvSeasonSvg('Summer');
    seaBtn.setAttribute('aria-label', 'Toggle seasonal atmosphere');
    seaBtn.title = 'Toggle seasonal atmosphere & dynamic lighting on the 3D map';
    zoomBar.appendChild(seaBtn);

    let lastSeasonName = '';
    const syncButtons = () => {
      const g = typeof App !== 'undefined' ? App.game : null;
      const on = wvEnabled();
      const hasWars = !!(g && g.wars && g.wars.length);
      warBtn.classList.toggle('active', on);
      warBtn.classList.toggle('war-live', on && hasWars);
      warBtn.title = on
        ? (hasWars ? `War overlay ON (${g.wars.length} active war${g.wars.length > 1 ? 's' : ''}) — click to hide` : 'War overlay ON (shows fronts & armies when wars begin) — click to hide')
        : 'War overlay OFF — click to show front lines, arrows & army counters';

      const v3 = typeof App !== 'undefined' && (App.map3d || (App.renderer && App.renderer.view3d));
      const sOn = !v3 || v3.seasonsEnabled !== false;
      const si = warSeasonInfo(g);
      if (si.name !== lastSeasonName) {
        lastSeasonName = si.name;
        seaBtn.innerHTML = wvSeasonSvg(si.name);
      }
      seaBtn.classList.toggle('active', sOn);
      seaBtn.title = `${si.name} (${si.hemisphere} Hemisphere) · Seasonal lighting ${sOn ? 'ON' : 'OFF'} — click to toggle`;
    };

    warBtn.addEventListener('click', () => {
      wvSetEnabled(!wvEnabled());
      syncButtons();
      if (typeof UI !== 'undefined' && UI.drawLabels) UI.drawLabels();
    });

    seaBtn.addEventListener('click', () => {
      const v3 = typeof App !== 'undefined' && (App.map3d || (App.renderer && App.renderer.view3d));
      if (v3 && typeof v3.setSeasonsEnabled === 'function') {
        v3.setSeasonsEnabled(!v3.seasonsEnabled);
        if (typeof App !== 'undefined' && App.game && App.redraw) App.redraw();
      }
      syncButtons();
    });

    // Keep button states synced on every UI refresh.
    if (typeof UI !== 'undefined' && typeof UI.refresh === 'function' && !UI._wvRefreshWrapped) {
      UI._wvRefreshWrapped = true;
      const origRefresh = UI.refresh;
      UI.refresh = function () {
        const res = origRefresh.apply(this, arguments);
        syncButtons();
        return res;
      };
    }
    syncButtons();
  }

  // 4. Delegated click handler for "Focus front on map" buttons and army counter clicks.
  document.addEventListener('click', e => {
    const btn = e.target && e.target.closest && e.target.closest('.wv-focus-front');
    if (btn) {
      const fx = parseFloat(btn.dataset.fx), fy = parseFloat(btn.dataset.fy);
      if (Number.isFinite(fx) && Number.isFinite(fy)) wvFocusPoint(fx, fy);
      return;
    }
  });

  // 5. Clicking an army counter on the map jumps cleanly to that nation's Military/Diplomacy view.
  const wrap = document.getElementById('map-wrap');
  if (wrap && !wrap._wvCounterBound) {
    wrap._wvCounterBound = true;
    wrap.addEventListener('click', e => {
      if (!_wvCounterHits.length || typeof UI === 'undefined' || UI.suppressClick) return;
      if (e.target && e.target.closest && e.target.closest('#map-zoom, #map-modes, #map-legend, #outliner, #campaign-box, #choose-banner')) return;
      const wr = wrap.getBoundingClientRect();
      const mx = e.clientX - wr.left, my = e.clientY - wr.top;
      for (let i = 0; i < _wvCounterHits.length; i++) {
        const h = _wvCounterHits[i];
        if (mx >= h.x && mx <= h.x + h.w && my >= h.y && my <= h.y + h.h) {
          e.stopPropagation();
          const ct = h.counter;
          if (ct.isPlayer) {
            UI.tab = 'military';
            UI.refresh();
          } else if (typeof MapSide !== 'undefined' && MapSide.enabled()) {
            MapSide.openNation(ct.countryId);
          } else {
            UI.selected = ct.countryId;
            UI.tab = 'diplomacy';
            UI.refresh();
          }
          return;
        }
      }
    }, true);
  }
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wvInstallHooks);
  else wvInstallHooks();
}

const WarVisuals = {
  warSeasonInfo,
  computeWarMapData,
  militarySummary,
  renderMilitaryOverhaul,
  wvEnabled,
  wvSetEnabled,
  wvHasActiveAnim,
  wvFocusPoint,
};
