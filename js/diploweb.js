// Phase 8: Interactive Diplomatic Web & Blocs Constellation (ROADMAP: Flow views #5).
// Strictly read-only on simulation state; works both in browser DOM and DOM-free Node tests.
//
// Future-milestone integration API:
//   Register new diplomatic edge types (e.g. Spheres of Influence, Arms Supply, Guarantees)
//   without editing this file:
//     DIPLO_EDGE_TYPES.sphere = {
//       id: 'sphere', group: 'pacts', label: 'Sphere of influence',
//       color: '#7a5896', dash: '5 3', width: 1.8, directed: true, priority: 4,
//     };
//     DiploWeb.registerEdgeSource('spheres', (worldState, aliveSet) => [
//       { from: patronId, to: clientId, type: 'sphere', label: 'Sphere of influence' },
//     ]);

const DIPLO_EDGE_TYPES = {
  worldwar: {
    id: 'worldwar', group: 'wars', label: 'World war',
    color: '#b8251e', dash: '8 3', width: 2.9, directed: false, priority: 10,
  },
  war: {
    id: 'war', group: 'wars', label: 'War',
    color: '#c93b2b', dash: '', width: 2.4, directed: false, priority: 9,
  },
  revisionist: {
    id: 'revisionist', group: 'pacts', label: 'Revisionist pact',
    color: '#8c2d5c', dash: '9 3 2 3', width: 2.2, directed: false, priority: 8,
  },
  pact: {
    id: 'pact', group: 'pacts', label: 'Military pact',
    color: '#2b5b84', dash: '', width: 2.1, directed: false, priority: 7,
  },
  ally: {
    id: 'ally', group: 'pacts', label: 'Alliance',
    color: '#3f76a8', dash: '', width: 1.8, directed: false, priority: 6,
  },
  subject: {
    id: 'subject', group: 'subjects', label: 'Overlord → Subject',
    color: '#6e448a', dash: '', width: 1.9, directed: true, priority: 7,
  },
  economic: {
    id: 'economic', group: 'economy', label: 'Economic bloc',
    color: '#9c6a1c', dash: '5 3', width: 1.7, directed: false, priority: 5,
  },
  trade: {
    id: 'trade', group: 'economy', label: 'Trade pact',
    color: '#b58432', dash: '4 3', width: 1.4, directed: false, priority: 4,
  },
  rival: {
    id: 'rival', group: 'rivals', label: 'Rivalry / hostile',
    color: '#c4621d', dash: '2 3', width: 1.4, directed: false, priority: 3,
  },
};

const DIPLO_FILTER_GROUPS = [
  { id: 'all', label: 'All', color: '' },
  { id: 'wars', label: 'Wars', color: '#c93b2b' },
  { id: 'pacts', label: 'Pacts', color: '#2b5b84' },
  { id: 'subjects', label: 'Subjects', color: '#6e448a' },
  { id: 'economy', label: 'Economy', color: '#9c6a1c' },
  { id: 'rivals', label: 'Rivals', color: '#c4621d' },
];

const _dwEdgeSources = new Map();

function _dwPairKey(a, b, directed) {
  if (directed) return `${a}->${b}`;
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

function _dwBuiltInSources(worldState, aliveSet) {
  const raw = [];
  const countries = worldState.countries || [];
  const wars = worldState.wars || [];
  const blocs = worldState.blocs || [];

  // 1. Active wars (World Wars, Coalition Wars, bilateral wars)
  for (const war of wars) {
    const sideA = (war.a || []).filter(id => aliveSet.has(id));
    const sideB = (war.b || []).filter(id => aliveSet.has(id));
    const type = war.world ? 'worldwar' : 'war';
    const tag = war.world
      ? (war.name || 'World War')
      : (war.coalition ? 'Coalition war' : (war.name || 'War'));
    for (const aId of sideA) {
      for (const bId of sideB) {
        raw.push({ from: aId, to: bId, type, label: tag });
      }
    }
  }

  // 2. Blocs (Military Pacts, Revisionist Axes, Confederations, Free-Trade Zones, Customs Unions)
  // Connect each bloc cleanly through its leader (hub-and-spoke) so large blocs stay readable.
  const blocPairSet = new Set();
  for (const bloc of blocs) {
    const members = (bloc.members || []).filter(id => aliveSet.has(id));
    if (members.length < 2) continue;
    const leaderId = aliveSet.has(bloc.leader) ? bloc.leader : members[0];
    const bdef = typeof BLOC_TYPES !== 'undefined' ? BLOC_TYPES[bloc.type] : null;
    const isMil = bloc.type === 'pact' || bloc.type === 'confederation' || (bdef && bdef.military);
    const isEcon = bloc.type === 'ftz' || bloc.type === 'customs' || bloc.type === 'confederation' || (bdef && bdef.economic);
    for (const mId of members) {
      if (mId === leaderId) continue;
      if (isMil) {
        const type = bloc.revisionist ? 'revisionist' : 'pact';
        const suffix = bloc.revisionist ? ' (revisionist)' : (bloc.victors ? ' (victors)' : '');
        raw.push({ from: leaderId, to: mId, type, label: `${bloc.name || 'Military pact'}${suffix}` });
        blocPairSet.add(`mil:${_dwPairKey(leaderId, mId, false)}`);
      }
      if (isEcon) {
        raw.push({ from: leaderId, to: mId, type: 'economic', label: bloc.name || 'Economic bloc' });
        blocPairSet.add(`econ:${_dwPairKey(leaderId, mId, false)}`);
      }
    }
  }

  // 3. Subjects / Overlords (directed overlord -> subject)
  for (const nation of countries) {
    if (!nation || !nation.alive || nation.overlord == null || !aliveSet.has(nation.overlord)) continue;
    const sdef = typeof SUBJECT_TYPES !== 'undefined' && SUBJECT_TYPES[nation.subjectType];
    const sname = sdef ? sdef.name : 'Subject';
    const lib = Math.round(Number(nation.liberty || 0));
    raw.push({
      from: nation.overlord,
      to: nation.id,
      type: 'subject',
      label: `${sname} (liberty ${lib})`,
    });
  }

  // 4. Bilateral allies & trade agreements (skip pairs already covered by a bloc link of the same kind)
  for (const nation of countries) {
    if (!nation || !nation.alive) continue;
    for (const allyId of (nation.allies || [])) {
      if (!aliveSet.has(allyId) || allyId <= nation.id) continue;
      if (blocPairSet.has(`mil:${_dwPairKey(nation.id, allyId, false)}`)) continue;
      raw.push({ from: nation.id, to: allyId, type: 'ally', label: 'Bilateral alliance' });
    }
    for (const trId of (nation.trade || [])) {
      if (!aliveSet.has(trId) || trId <= nation.id) continue;
      if (blocPairSet.has(`econ:${_dwPairKey(nation.id, trId, false)}`)) continue;
      raw.push({ from: nation.id, to: trId, type: 'trade', label: 'Trade agreement' });
    }
  }

  // 5. Great Power rivalries & hostile tensions
  const gpSet = new Set(typeof greatPowers === 'function' ? greatPowers(worldState) : []);
  if (typeof relation === 'function') {
    const aliveList = countries.filter(n => n && n.alive);
    for (let i = 0; i < aliveList.length; i++) {
      for (let j = i + 1; j < aliveList.length; j++) {
        const nA = aliveList[i];
        const nB = aliveList[j];
        const rel = relation(worldState, nA.id, nB.id);
        const bothGp = gpSet.has(nA.id) && gpSet.has(nB.id);
        if ((bothGp && rel <= -25) || rel <= -45) {
          raw.push({
            from: nA.id,
            to: nB.id,
            type: 'rival',
            label: `${bothGp ? 'Great power rival' : 'Hostile'} (rel ${Math.round(rel)})`,
          });
        }
      }
    }
  }

  return raw;
}

function buildDiploGraph(worldState, opts) {
  const options = opts || {};
  const mode = options.mode === 'world' ? 'world' : 'focused';
  const countries = (worldState && worldState.countries) || [];
  const alive = countries.filter(n => n && n.alive);
  const aliveSet = new Set(alive.map(n => n.id));
  const gpSet = new Set(typeof greatPowers === 'function' ? greatPowers(worldState) : []);

  const focusId = options.focusId != null && aliveSet.has(options.focusId)
    ? options.focusId
    : (worldState && worldState.player >= 0 && aliveSet.has(worldState.player)
      ? worldState.player
      : (alive[0] ? alive[0].id : null));

  // Collect edges from built-in + any future-milestone registered edge sources
  const collected = _dwBuiltInSources(worldState, aliveSet);
  for (const sourceFn of _dwEdgeSources.values()) {
    try {
      const extra = sourceFn(worldState, aliveSet);
      if (Array.isArray(extra)) {
        for (const edge of extra) collected.push(edge);
      }
    } catch (_) { /* keep UI resilient to extension errors */ }
  }

  // Deduplicate by (type, pair) and drop invalid endpoints
  const seenEdge = new Set();
  const allEdges = [];
  for (const edge of collected) {
    if (!edge || !aliveSet.has(edge.from) || !aliveSet.has(edge.to) || edge.from === edge.to) continue;
    const def = DIPLO_EDGE_TYPES[edge.type];
    if (!def) continue;
    const key = `${edge.type}|${_dwPairKey(edge.from, edge.to, def.directed)}`;
    if (seenEdge.has(key)) continue;
    seenEdge.add(key);
    allEdges.push({
      from: edge.from,
      to: edge.to,
      type: edge.type,
      group: def.group,
      label: edge.label || def.label,
      directed: !!def.directed,
      priority: def.priority || 1,
    });
  }

  // Determine which nodes and edges belong in this view
  let edges = allEdges;
  let visibleIds;
  if (mode === 'focused' && focusId != null) {
    edges = allEdges.filter(e => e.from === focusId || e.to === focusId);
    visibleIds = new Set([focusId]);
    for (const e of edges) {
      visibleIds.add(e.from);
      visibleIds.add(e.to);
    }
    // If the focused nation has few direct ties, include its neighbors / top great powers for context
    if (visibleIds.size < 4) {
      const neigh = typeof getNeighbors === 'function' ? getNeighbors(worldState, focusId) : [];
      for (const nId of neigh) if (aliveSet.has(nId) && visibleIds.size < 7) visibleIds.add(nId);
      for (const gpId of gpSet) if (aliveSet.has(gpId) && visibleIds.size < 7) visibleIds.add(gpId);
    }
  } else {
    visibleIds = aliveSet;
  }

  // Map each nation to its primary bloc id for clean visual clustering in World Web mode
  const primaryBloc = new Map();
  for (const bloc of ((worldState && worldState.blocs) || [])) {
    for (const mId of (bloc.members || [])) {
      if (!primaryBloc.has(mId) || bloc.type === 'pact' || bloc.type === 'confederation') {
        primaryBloc.set(mId, bloc.id);
      }
    }
  }

  const counts = { all: edges.length, wars: 0, pacts: 0, subjects: 0, economy: 0, rivals: 0 };
  for (const e of edges) {
    if (counts[e.group] != null) counts[e.group] += 1;
  }

  const nodes = alive
    .filter(n => visibleIds.has(n.id))
    .map(n => {
      const str = typeof strength === 'function' ? strength(n) : Math.sqrt(Math.max(1, n.gdp || 1));
      const rel = focusId != null && n.id !== focusId && typeof relation === 'function'
        ? Math.round(relation(worldState, focusId, n.id))
        : null;
      const col = Array.isArray(n.color) ? `rgb(${n.color.join(',')})` : (n.color || '#8c6e45');
      return {
        id: n.id,
        name: n.name || `Nation ${n.id}`,
        gov: n.gov || '',
        color: col,
        strength: Number.isFinite(str) ? str : 1,
        gp: gpSet.has(n.id),
        isFocus: n.id === focusId,
        isPlayer: worldState && n.id === worldState.player,
        blocId: primaryBloc.has(n.id) ? primaryBloc.get(n.id) : null,
        rel,
      };
    });

  // Active World Wars summary
  const worldWars = ((worldState && worldState.wars) || [])
    .filter(w => w && w.world)
    .map(w => ({
      name: w.name || 'World War',
      a: (w.a || []).filter(id => aliveSet.has(id)).map(id => countries[id].name),
      b: (w.b || []).filter(id => aliveSet.has(id)).map(id => countries[id].name),
    }));

  return { mode, focusId, nodes, edges, counts, worldWars };
}

function layoutDiploGraph(graph, width, height) {
  const cx = width / 2;
  const cy = height / 2;
  const maxR = Math.min(width, height) * 0.37;
  const positions = new Map();
  const maxStr = Math.max(1, ...graph.nodes.map(n => n.strength));

  const nodeRadius = node => {
    const base = graph.mode === 'focused' && node.isFocus ? 15 : 9.5;
    const scale = Math.sqrt(Math.max(0.05, node.strength / maxStr));
    return Math.round((base + scale * (graph.mode === 'focused' ? 4.5 : 5.5)) * 10) / 10;
  };

  if (graph.mode === 'focused') {
    const focusNode = graph.nodes.find(n => n.isFocus);
    const others = graph.nodes.filter(n => !n.isFocus);
    if (focusNode) positions.set(focusNode.id, { x: cx, y: cy, r: nodeRadius(focusNode) });

    // Split direct partners into inner ring (wars / pacts / subjects) and outer ring (trade / rivals / neighbors)
    const maxPri = new Map();
    for (const e of graph.edges) {
      const otherId = e.from === graph.focusId ? e.to : e.from;
      maxPri.set(otherId, Math.max(maxPri.get(otherId) || 0, e.priority));
    }
    const inner = others.filter(n => (maxPri.get(n.id) || 0) >= 6).sort((a, b) => (maxPri.get(b.id) || 0) - (maxPri.get(a.id) || 0));
    const outer = others.filter(n => (maxPri.get(n.id) || 0) < 6).sort((a, b) => (b.rel || 0) - (a.rel || 0));

    const placeRing = (list, rx, ry, phase) => {
      const count = list.length;
      if (!count) return;
      list.forEach((node, idx) => {
        const ang = phase + (idx / count) * Math.PI * 2 - Math.PI / 2;
        positions.set(node.id, {
          x: Math.round((cx + Math.cos(ang) * rx) * 10) / 10,
          y: Math.round((cy + Math.sin(ang) * ry) * 10) / 10,
          r: nodeRadius(node),
        });
      });
    };

    const rxBase = Math.min(width * 0.38, maxR * 1.38);
    if (inner.length && outer.length) {
      placeRing(inner, rxBase * 0.68, maxR * 0.68, 0);
      placeRing(outer, rxBase * 1.04, maxR * 1.04, Math.PI / Math.max(2, outer.length));
    } else {
      placeRing(inner.length ? inner : outer, rxBase * 0.94, maxR * 0.94, 0);
    }
  } else {
    // World Web: sort nations by bloc cluster on an ellipse sized to leave outer margins for radial labels
    const sorted = graph.nodes.slice().sort((a, b) => {
      const ba = a.blocId == null ? 99999 : a.blocId;
      const bb = b.blocId == null ? 99999 : b.blocId;
      if (ba !== bb) return ba - bb;
      return b.strength - a.strength;
    });
    const count = sorted.length;
    const rx = Math.min(width * 0.30, height * 0.45);
    const ry = Math.min(height * 0.35, width * 0.25);
    sorted.forEach((node, idx) => {
      const ang = (idx / Math.max(1, count)) * Math.PI * 2 - Math.PI / 2;
      positions.set(node.id, {
        x: Math.round((cx + Math.cos(ang) * rx) * 10) / 10,
        y: Math.round((cy + Math.sin(ang) * ry) * 10) / 10,
        r: nodeRadius(node),
      });
    });
  }

  return positions;
}

const DiploWeb = {
  stateByKey: new Map(),
  installed: false,

  registerEdgeSource(id, sourceFn) {
    if (typeof id === 'string' && typeof sourceFn === 'function') _dwEdgeSources.set(id, sourceFn);
  },

  unregisterEdgeSource(id) {
    _dwEdgeSources.delete(id);
  },

  getState(key, defaultMode) {
    if (!this.stateByKey.has(key)) {
      this.stateByKey.set(key, { mode: defaultMode || 'focused', filter: 'all' });
    }
    return this.stateByKey.get(key);
  },

  svgHtml(graph, width, height, activeFilter, uid) {
    const positions = layoutDiploGraph(graph, width, height);
    const cx = width / 2;
    const cy = height / 2;
    const escFn = typeof esc === 'function' ? esc : s => String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));

    // Group edges between the same unordered pair so parallel ties fan apart cleanly
    const pairBuckets = new Map();
    graph.edges.forEach((edge, idx) => {
      const pk = _dwPairKey(edge.from, edge.to, false);
      if (!pairBuckets.has(pk)) pairBuckets.set(pk, []);
      pairBuckets.get(pk).push(idx);
    });

    const arrowId = `dw-arrow-${uid}`;
    let out = `<svg class="dw-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Diplomatic web">`;
    out += `<defs><marker id="${arrowId}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M1 1.5L7 4L1 6.5z" fill="#6e448a"/></marker></defs>`;

    // Subtle cartographic reference guide
    if (graph.mode === 'world') {
      const refRx = Math.min(width * 0.30, height * 0.45);
      const refRy = Math.min(height * 0.35, width * 0.25);
      out += `<ellipse cx="${cx}" cy="${cy}" rx="${refRx.toFixed(1)}" ry="${refRy.toFixed(1)}" fill="none" stroke="var(--line-soft)" stroke-dasharray="2 4" opacity="0.55"/>`;
    } else {
      out += `<circle cx="${cx}" cy="${cy}" r="${(Math.min(width, height) * 0.37).toFixed(1)}" fill="none" stroke="var(--line-soft)" stroke-dasharray="2 4" opacity="0.55"/>`;
    }

    // Render edges first
    graph.edges.forEach((edge, idx) => {
      const p1 = positions.get(edge.from);
      const p2 = positions.get(edge.to);
      if (!p1 || !p2) return;
      const def = DIPLO_EDGE_TYPES[edge.type];
      const bucket = pairBuckets.get(_dwPairKey(edge.from, edge.to, false)) || [idx];
      const slot = bucket.indexOf(idx) - (bucket.length - 1) / 2;

      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const dist = Math.hypot(dx, dy) || 1;
      const ux = dx / dist;
      const uy = dy / dist;
      const sx = p1.x + ux * (p1.r + 2);
      const sy = p1.y + uy * (p1.r + 2);
      const ex = p2.x - ux * (p2.r + (edge.directed ? 5 : 2));
      const ey = p2.y - uy * (p2.r + (edge.directed ? 5 : 2));

      // Gentle curve toward center in world mode, or fanned out when multiple ties connect two nations
      const mx = (sx + ex) / 2;
      const my = (sy + ey) / 2;
      const nx = -uy;
      const ny = ux;
      const baseCurve = graph.mode === 'world' ? 14 : 0;
      const bend = slot * 16 + (slot === 0 ? baseCurve : 0);
      const qx = mx + nx * bend + (graph.mode === 'world' && slot === 0 ? (cx - mx) * 0.14 : 0);
      const qy = my + ny * bend + (graph.mode === 'world' && slot === 0 ? (cy - my) * 0.14 : 0);

      const hiddenCls = activeFilter !== 'all' && edge.group !== activeFilter ? ' hidden-edge' : '';
      const dashAttr = def.dash ? ` stroke-dasharray="${def.dash}"` : '';
      const markAttr = edge.directed ? ` marker-end="url(#${arrowId})"` : '';
      out += `<path class="dw-edge${hiddenCls}" data-dw-from="${edge.from}" data-dw-to="${edge.to}" data-dw-group="${edge.group}" d="M${sx.toFixed(1)} ${sy.toFixed(1)} Q${qx.toFixed(1)} ${qy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}" stroke="${def.color}" stroke-width="${def.width}"${dashAttr}${markAttr}><title>${escFn(edge.label)}</title></path>`;
    });

    // Render nodes on top
    for (const node of graph.nodes) {
      const pos = positions.get(node.id);
      if (!pos) continue;
      const shortName = node.name.length > 13 ? node.name.slice(0, 12) + '…' : node.name;
      const ties = graph.edges
        .filter(e => e.from === node.id || e.to === node.id)
        .slice(0, 4)
        .map(e => e.label);
      const govName = typeof GOVS !== 'undefined' && GOVS[node.gov] ? GOVS[node.gov].name : node.gov;
      const dxC = pos.x - cx;
      const dyC = pos.y - cy;
      const distC = Math.hypot(dxC, dyC);
      let lblX = pos.x;
      let lblY = pos.y + pos.r + 11;
      let anchor = 'middle';
      if (distC > 8) {
        const ux = dxC / distC;
        const uy = dyC / distC;
        if (Math.abs(ux) > 0.22) {
          anchor = ux > 0 ? 'start' : 'end';
          lblX = pos.x + ux * (pos.r + 4) + (ux > 0 ? 2 : -2);
          lblY = pos.y + uy * (pos.r + 4) + 3;
        } else {
          lblX = pos.x + ux * 4;
          lblY = uy >= 0 ? pos.y + pos.r + 11 : pos.y - pos.r - 5;
        }
        lblX = Math.max(4, Math.min(width - 4, lblX));
        lblY = Math.max(10, Math.min(height - 4, lblY));
      }

      out += `<g class="dw-node${node.isFocus ? ' focus' : ''}" data-act="select" data-id="${node.id}" data-dw-node="${node.id}" data-dw-name="${escFn(node.name)}" data-dw-gov="${escFn(govName)}" data-dw-str="${Math.round(node.strength)}" data-dw-rel="${node.rel == null ? '' : node.rel}" data-dw-ties="${escFn(ties.join(' · ') || 'No active treaties')}">`;
      if (node.isFocus) out += `<circle class="dw-halo" cx="${pos.x}" cy="${pos.y}" r="${(pos.r + 4).toFixed(1)}"/>`;
      out += `<circle class="dw-ring" cx="${pos.x}" cy="${pos.y}" r="${pos.r}"/>`;
      out += `<circle cx="${pos.x}" cy="${pos.y}" r="${Math.max(4, pos.r - 2.6).toFixed(1)}" fill="${node.color}"/>`;
      if (node.gp) out += `<text class="dw-gp" x="${pos.x}" y="${(pos.y + 3).toFixed(1)}" text-anchor="middle">★</text>`;
      out += `<text class="dw-lbl" x="${lblX.toFixed(1)}" y="${lblY.toFixed(1)}" text-anchor="${anchor}">${escFn(shortName)}</text>`;
      out += `<title>${escFn(node.name)} (${escFn(govName)})</title></g>`;
    }

    out += '</svg>';
    return out;
  },

  legendHtml(edges) {
    const present = new Set(edges.map(e => e.type));
    const list = Object.values(DIPLO_EDGE_TYPES).filter(def => present.has(def.id));
    if (!list.length) return '';
    const escFn = typeof esc === 'function' ? esc : s => String(s);
    return `<div class="dw-legend">${list.map(def =>
      `<span class="dw-leg-item"><svg class="dw-leg-line" viewBox="0 0 18 8"><line x1="1" y1="4" x2="17" y2="4" stroke="${def.color}" stroke-width="${Math.min(2.4, def.width)}" ${def.dash ? `stroke-dasharray="${def.dash}"` : ''} stroke-linecap="round"/></svg>${escFn(def.label)}</span>`
    ).join('')}</div>`;
  },

  cardHtml(worldState, viewerNation, opts) {
    const options = opts || {};
    const key = options.key || (options.mode === 'world' ? 'blocs' : 'diplomacy');
    const st = this.getState(key, options.mode || 'focused');
    const mode = options.forceMode || st.mode;
    const filter = st.filter || 'all';
    const focusId = options.focusId != null ? options.focusId : (viewerNation ? viewerNation.id : null);
    const graph = buildDiploGraph(worldState, { mode, focusId });
    const width = options.width || 376;
    const height = options.height || (mode === 'world' ? 268 : 244);
    const uid = `${key}-${mode}-${focusId == null ? 'x' : focusId}`;
    const escFn = typeof esc === 'function' ? esc : s => String(s);

    const pills = DIPLO_FILTER_GROUPS.map(grp => {
      const cnt = graph.counts[grp.id] || 0;
      const dot = grp.color ? `<span class="dw-dot" style="background:${grp.color}"></span>` : '';
      return `<button class="dw-pill${filter === grp.id ? ' active' : ''}" data-dw-filter="${grp.id}" data-dw-key="${escFn(key)}">${dot}${escFn(grp.label)} <span class="dw-cnt">${cnt}</span></button>`;
    }).join('');

    const wwHtml = graph.worldWars.map(ww =>
      `<div class="dw-ww"><b>⚔ ${escFn(ww.name)}:</b> ${escFn(ww.a.join(', '))} <b>vs.</b> ${escFn(ww.b.join(', '))}</div>`
    ).join('');

    const focusNode = graph.nodes.find(n => n.isFocus);
    const defaultInfo = focusNode
      ? `<div class="dw-info-top"><b>${escFn(focusNode.name)}</b><span class="small muted">${graph.edges.length} active tie${graph.edges.length === 1 ? '' : 's'} · ★ great power</span></div><div class="dw-info-ties">Hover a nation to spotlight its network · click any nation to open diplomacy.</div>`
      : `<div class="dw-info-ties">Hover a nation to spotlight its alliances, pacts, subjects and rivalries.</div>`;

    const modeBtn = options.inModal
      ? ''
      : `<button data-dw-expand="${escFn(key)}" data-dw-focus="${focusId == null ? '' : focusId}" title="Open full-size diplomatic web">⤢ Expand</button>`;

    const body =
      `<div class="dw-head">` +
      (options.inModal ? `<span class="small muted">Click a nation to inspect · hover to spotlight</span>` : `<h3>🕸 Diplomatic Web</h3>`) +
      `<div class="dw-ctrls">` +
      `<button class="${mode === 'focused' ? 'active' : ''}" data-dw-mode="focused" data-dw-key="${escFn(key)}">Focused</button>` +
      `<button class="${mode === 'world' ? 'active' : ''}" data-dw-mode="world" data-dw-key="${escFn(key)}">World</button>` +
      modeBtn +
      `</div></div>` +
      wwHtml +
      `<div class="dw-filters">${pills}</div>` +
      `<div class="dw-stage">${this.svgHtml(graph, width, height, filter, uid)}</div>` +
      `<div class="dw-info" data-dw-info="1">${defaultInfo}</div>` +
      this.legendHtml(graph.edges);

    if (options.inModal) return `<div class="dw-card" data-dw-root="${escFn(key)}" data-dw-focus="${focusId == null ? '' : focusId}">${body}</div>`;
    return `<div class="card dw-card" data-dw-root="${escFn(key)}" data-dw-focus="${focusId == null ? '' : focusId}">${body}</div>`;
  },

  openModal(key, focusId) {
    if (typeof UI === 'undefined' || typeof App === 'undefined' || !App.game) return;
    const nation = UI.player();
    const html = this.cardHtml(App.game, nation, {
      key: key + '-modal',
      focusId: focusId != null && focusId !== '' ? +focusId : (nation ? nation.id : null),
      mode: 'world',
      width: 680,
      height: 440,
      inModal: true,
    });
    UI.openModal({
      title: 'The Diplomatic Web',
      kicker: 'World Alignments & Power Blocs',
      cls: 'dw-modal',
      body: html,
      buttons: [{ label: 'Close', cls: 'primary' }],
    });
  },

  rerenderRoot(rootEl) {
    if (!rootEl || typeof App === 'undefined' || !App.game) return;
    const key = rootEl.dataset.dwRoot;
    const focusAttr = rootEl.dataset.dwFocus;
    const inModal = Boolean(rootEl.closest('.modal.dw-modal'));
    const html = this.cardHtml(App.game, typeof UI !== 'undefined' ? UI.player() : null, {
      key,
      focusId: focusAttr !== '' ? +focusAttr : null,
      width: inModal ? 680 : 376,
      height: inModal ? 440 : undefined,
      inModal,
    });
    const wrap = document.createElement('div');
    wrap.innerHTML = html;
    const fresh = wrap.firstElementChild;
    if (fresh) rootEl.replaceWith(fresh);
  },

  applySpotlight(rootEl, nodeId) {
    const svg = rootEl.querySelector('.dw-svg');
    if (!svg) return;
    const edges = svg.querySelectorAll('.dw-edge');
    const nodes = svg.querySelectorAll('.dw-node');
    if (nodeId == null) {
      edges.forEach(e => { e.classList.remove('dim', 'hl'); });
      nodes.forEach(n => { n.classList.remove('dim', 'hl'); });
      return;
    }
    const connected = new Set([String(nodeId)]);
    edges.forEach(e => {
      if (e.classList.contains('hidden-edge')) return;
      const hit = e.dataset.dwFrom === String(nodeId) || e.dataset.dwTo === String(nodeId);
      e.classList.toggle('hl', hit);
      e.classList.toggle('dim', !hit);
      if (hit) {
        connected.add(e.dataset.dwFrom);
        connected.add(e.dataset.dwTo);
      }
    });
    nodes.forEach(n => {
      const hit = connected.has(n.dataset.dwNode);
      n.classList.toggle('hl', n.dataset.dwNode === String(nodeId));
      n.classList.toggle('dim', !hit);
    });
  },

  install() {
    if (this.installed || typeof document === 'undefined') return;
    this.installed = true;

    // Mode toggle, filter pills, and expand modal (works in #tab-body, floating windows, and modals)
    document.addEventListener('click', e => {
      const modeBtn = e.target.closest('[data-dw-mode]');
      if (modeBtn) {
        const key = modeBtn.dataset.dwKey;
        const st = this.getState(key);
        st.mode = modeBtn.dataset.dwMode;
        this.rerenderRoot(modeBtn.closest('[data-dw-root]'));
        return;
      }
      const filterBtn = e.target.closest('[data-dw-filter]');
      if (filterBtn) {
        const key = filterBtn.dataset.dwKey;
        const st = this.getState(key);
        st.filter = filterBtn.dataset.dwFilter;
        this.rerenderRoot(filterBtn.closest('[data-dw-root]'));
        return;
      }
      const expBtn = e.target.closest('[data-dw-expand]');
      if (expBtn) {
        this.openModal(expBtn.dataset.dwExpand, expBtn.dataset.dwFocus);
        return;
      }
      // Clicking a node inside the expanded modal closes the modal and selects the nation
      const modalNode = e.target.closest('.modal.dw-modal .dw-node[data-id]');
      if (modalNode && typeof UI !== 'undefined') {
        const targetId = +modalNode.dataset.id;
        UI.closeAllModals();
        UI.handleAct('select', { id: String(targetId) });
      }
    });

    // Smooth hover spotlight + live inspector strip
    document.addEventListener('pointerover', e => {
      const nodeEl = e.target.closest('.dw-node');
      if (!nodeEl) return;
      const rootEl = nodeEl.closest('[data-dw-root]');
      if (!rootEl) return;
      this.applySpotlight(rootEl, nodeEl.dataset.dwNode);
      const infoEl = rootEl.querySelector('[data-dw-info]');
      if (infoEl) {
        const escFn = typeof esc === 'function' ? esc : s => String(s);
        const relStr = nodeEl.dataset.dwRel !== '' ? ` · rel ${nodeEl.dataset.dwRel}` : '';
        infoEl.innerHTML =
          `<div class="dw-info-top"><b>${escFn(nodeEl.dataset.dwName)}</b><span class="small muted">${escFn(nodeEl.dataset.dwGov)} · str ${escFn(nodeEl.dataset.dwStr)}${escFn(relStr)}</span></div>` +
          `<div class="dw-info-ties">${escFn(nodeEl.dataset.dwTies)}</div>`;
      }
    });

    document.addEventListener('pointerout', e => {
      const nodeEl = e.target.closest('.dw-node');
      if (!nodeEl) return;
      const related = e.relatedTarget && e.relatedTarget.closest ? e.relatedTarget.closest('.dw-node') : null;
      if (related === nodeEl) return;
      const rootEl = nodeEl.closest('[data-dw-root]');
      if (rootEl && !related) this.applySpotlight(rootEl, null);
    });
  },
};

function diploWebCardHtml(worldState, viewerNation, opts) {
  return DiploWeb.cardHtml(worldState, viewerNation, opts);
}

if (typeof window !== 'undefined') {
  window.addEventListener('DOMContentLoaded', () => DiploWeb.install());
}
