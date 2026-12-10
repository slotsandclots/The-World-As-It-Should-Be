'use strict';
// Handcrafted procedural 3D miniature world models, river-valley carving, bridges,
// multi-species grounded forests, Victorian cities/capitols/cathedrals/factories/ports/farms,
// and animated steam trains & ocean steamships.
// Interface only: reads world geometry and game state without modifying simulation state.

// ------------------------------------------------------------------ River valley carving & bridge crossings
// Rasterize smoothed vector river paths onto a 2x sub-tile depth field so the 3D terrain mesh
// genuinely carves sunken riverbeds into valleys and plains.
function buildRiverCarveField(world, paths) {
  const { W, H } = world;
  const CW = W * 2, CH = H * 2;
  const field = new Float32Array(CW * CH);
  if (!paths || !paths.length) return { CW, CH, field };
  for (const pts of paths) {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const steps = Math.max(1, Math.ceil(segLen * 3.5));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const x = a[0] + (b[0] - a[0]) * t;
        const z = a[1] + (b[1] - a[1]) * t;
        const r = Math.max(0.38, ((a[2] || 0.08) + ((b[2] || 0.08) - (a[2] || 0.08)) * t) * 2.1);
        const gx0 = clamp(Math.floor((x - r) * 2), 0, CW - 1);
        const gx1 = clamp(Math.ceil((x + r) * 2), 0, CW - 1);
        const gz0 = clamp(Math.floor((z - r) * 2), 0, CH - 1);
        const gz1 = clamp(Math.ceil((z + r) * 2), 0, CH - 1);
        for (let gz = gz0; gz <= gz1; gz++) {
          const dz = (gz + 0.5) * 0.5 - z;
          for (let gx = gx0; gx <= gx1; gx++) {
            const dx = (gx + 0.5) * 0.5 - x;
            const d = Math.hypot(dx, dz) / r;
            if (d < 1) {
              const v = (1 - d * d);
              const idx = gz * CW + gx;
              if (v > field[idx]) field[idx] = v;
            }
          }
        }
      }
    }
  }
  return { CW, CH, field };
}

function sampleRiverCarve(carve, x, z) {
  if (!carve || !carve.field) return 0;
  const { CW, CH, field } = carve;
  const fx = clamp(x * 2 - 0.5, 0, CW - 1.001);
  const fz = clamp(z * 2 - 0.5, 0, CH - 1.001);
  const x0 = Math.floor(fx), z0 = Math.floor(fz);
  const ax = fx - x0, az = fz - z0;
  const a = field[z0 * CW + x0] * (1 - ax) + field[z0 * CW + x0 + 1] * ax;
  const b = field[(z0 + 1) * CW + x0] * (1 - ax) + field[(z0 + 1) * CW + x0 + 1] * ax;
  return a * (1 - az) + b * az;
}

// Detect exact road/rail-over-river crossings to place arched stone & iron truss bridges.
function findRiverCrossings(roadEdges, riverPaths) {
  const bridges = [];
  if (!roadEdges || !riverPaths || !roadEdges.length || !riverPaths.length) return bridges;
  const segHit = (ax, ay, bx, by, cx, cy, dx, dy) => {
    const rX = bx - ax, rY = by - ay, sX = dx - cx, sY = dy - cy;
    const denom = rX * sY - rY * sX;
    if (Math.abs(denom) < 1e-6) return null;
    const qpx = cx - ax, qpy = cy - ay;
    const t = (qpx * sY - qpy * sX) / denom;
    const u = (qpx * rY - qpy * rX) / denom;
    if (t >= 0.05 && t <= 0.95 && u >= 0.02 && u <= 0.98) {
      return { x: ax + t * rX, z: ay + t * rY, yaw: Math.atan2(rY, rX) };
    }
    return null;
  };
  for (let ei = 0; ei < roadEdges.length; ei++) {
    const pts = roadEdges[ei].pts;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const minX = Math.min(a[0], b[0]) - 0.5, maxX = Math.max(a[0], b[0]) + 0.5;
      const minZ = Math.min(a[1], b[1]) - 0.5, maxZ = Math.max(a[1], b[1]) + 0.5;
      for (const rpts of riverPaths) {
        for (let j = 0; j < rpts.length - 1; j++) {
          const c = rpts[j], d = rpts[j + 1];
          if (Math.max(c[0], d[0]) < minX || Math.min(c[0], d[0]) > maxX ||
              Math.max(c[1], d[1]) < minZ || Math.min(c[1], d[1]) > maxZ) continue;
          const hit = segHit(a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1]);
          if (!hit) continue;
          if (bridges.some(br => Math.hypot(br.x - hit.x, br.z - hit.z) < 1.2)) continue;
          const rw = ((c[2] || 0.10) + (d[2] || 0.10)) * 0.5;
          bridges.push({ x: hit.x, z: hit.z, yaw: hit.yaw, span: clamp(rw * 3.4, 0.48, 1.05), edgeIdx: ei });
        }
      }
    }
  }
  return bridges;
}

// ------------------------------------------------------------------ Multi-Species Grounded 3D Forest Archetypes
// Conifer / Alpine Spruce 6-tree woodland cluster with dark forest-floor shadow disc, cedar trunks & 4-tier boughs.
function buildConiferTreeGeometry() {
  const pos = [], norm = [], pcol = [], pmat = [];
  const pushTri = (a, b, c, n, rgb, tintK, aoA, aoB, aoC) => {
    pos.push(...a, ...b, ...c);
    norm.push(...n, ...n, ...n);
    pcol.push(...rgb, ...rgb, ...rgb);
    pmat.push(tintK, aoA, tintK, aoB, tintK, aoC);
  };
  const addCyl = (ox, oz, y0, y1, r0, r1, segs, rgb, tintK, ao0, ao1) => {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const cm = Math.cos((a0 + a1) * 0.5), sm = Math.sin((a0 + a1) * 0.5);
      const b0 = [ox + c0 * r0, y0, oz + s0 * r0], b1 = [ox + c1 * r0, y0, oz + s1 * r0];
      const t0 = [ox + c0 * r1, y1, oz + s0 * r1], t1 = [ox + c1 * r1, y1, oz + s1 * r1];
      pushTri(b0, b1, t1, [cm, 0.25, sm], rgb, tintK, ao0, ao0, ao1);
      pushTri(b0, t1, t0, [cm, 0.25, sm], rgb, tintK, ao0, ao1, ao1);
    }
  };
  const addCone = (ox, oz, y0, y1, r, segs, rgb, aoBot, aoTop, phase) => {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2 + (phase || 0);
      const a1 = ((i + 1) / segs) * Math.PI * 2 + (phase || 0);
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const cm = Math.cos((a0 + a1) * 0.5), sm = Math.sin((a0 + a1) * 0.5);
      const n = [cm * 0.80, 0.60, sm * 0.80];
      pushTri([ox + c0 * r, y0, oz + s0 * r], [ox + c1 * r, y0, oz + s1 * r], [ox, y1, oz], n, rgb, 1.0, aoBot, aoBot, aoTop);
    }
  };
  // Grounded dark pine-needle forest floor shadow skirt so woodland clusters anchor visually to terrain.
  const FLOOR = [0.11, 0.16, 0.10];
  const fSegs = 10, fR = 0.78;
  for (let i = 0; i < fSegs; i++) {
    const a0 = (i / fSegs) * Math.PI * 2, a1 = ((i + 1) / fSegs) * Math.PI * 2;
    pushTri(
      [0, 0.025, 0],
      [Math.cos(a1) * fR, -0.02, Math.sin(a1) * fR],
      [Math.cos(a0) * fR, -0.02, Math.sin(a0) * fR],
      [0, 1, 0], FLOOR, 0.15, 0.28, 0.42, 0.42
    );
  }
  const BARK = [0.27, 0.17, 0.10];
  const F_LOW = [0.29, 0.41, 0.30];
  const F_MID = [0.36, 0.50, 0.36];
  const F_HI  = [0.44, 0.59, 0.42];
  const F_TOP = [0.52, 0.68, 0.48];
  const trees = [
    { ox:  0.00, oz:  0.00, h: 1.08, r: 0.34, ph: 0.1 },
    { ox:  0.34, oz:  0.17, h: 0.88, r: 0.30, ph: 0.5 },
    { ox: -0.32, oz:  0.22, h: 0.80, r: 0.28, ph: 1.1 },
    { ox: -0.25, oz: -0.29, h: 0.94, r: 0.31, ph: 0.8 },
    { ox:  0.27, oz: -0.27, h: 0.74, r: 0.27, ph: 0.3 },
    { ox:  0.03, oz:  0.40, h: 0.66, r: 0.24, ph: 1.4 },
  ];
  for (const tr of trees) {
    addCyl(tr.ox, tr.oz, -0.12, tr.h * 0.24, tr.r * 0.19, tr.r * 0.13, 5, BARK, 0.0, 0.32, 0.65);
    addCone(tr.ox, tr.oz, tr.h * 0.14, tr.h * 0.52, tr.r * 1.06, 6, F_LOW, 0.30, 0.78, tr.ph);
    addCone(tr.ox, tr.oz, tr.h * 0.34, tr.h * 0.72, tr.r * 0.86, 6, F_MID, 0.48, 0.90, tr.ph + 0.52);
    addCone(tr.ox, tr.oz, tr.h * 0.54, tr.h * 0.88, tr.r * 0.64, 6, F_HI,  0.64, 0.98, tr.ph + 1.04);
    addCone(tr.ox, tr.oz, tr.h * 0.72, tr.h * 1.03, tr.r * 0.42, 6, F_TOP, 0.78, 1.08, tr.ph + 0.26);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  g.setAttribute('aPartColor', new THREE.Float32BufferAttribute(pcol, 3));
  g.setAttribute('aPartMat', new THREE.Float32BufferAttribute(pmat, 2));
  return g;
}

// Temperate Broadleaf / European Oak & Beech 6-tree grove with dark shadow skirt, bark trunks & rich multi-lobe crowns.
function buildBroadleafTreeGeometry() {
  const pos = [], norm = [], pcol = [], pmat = [];
  const pushTri = (a, b, c, n, rgb, tintK, aoA, aoB, aoC) => {
    pos.push(...a, ...b, ...c);
    norm.push(...n, ...n, ...n);
    pcol.push(...rgb, ...rgb, ...rgb);
    pmat.push(tintK, aoA, tintK, aoB, tintK, aoC);
  };
  const addCyl = (ox, oz, y0, y1, r0, r1, segs, rgb) => {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const cm = Math.cos((a0 + a1) * 0.5), sm = Math.sin((a0 + a1) * 0.5);
      const b0 = [ox + c0 * r0, y0, oz + s0 * r0], b1 = [ox + c1 * r0, y0, oz + s1 * r0];
      const t0 = [ox + c0 * r1, y1, oz + s0 * r1], t1 = [ox + c1 * r1, y1, oz + s1 * r1];
      pushTri(b0, b1, t1, [cm, 0.2, sm], rgb, 0.0, 0.34, 0.34, 0.68);
      pushTri(b0, t1, t0, [cm, 0.2, sm], rgb, 0.0, 0.34, 0.68, 0.68);
    }
  };
  const addCanopy = (cx, cy, cz, rx, ry, rz, rgb) => {
    const segs = 7;
    const rings = [
      { y: -ry, r: 0.001, ao: 0.28 },
      { y: -ry * 0.40, r: 0.88, ao: 0.52 },
      { y: ry * 0.34, r: 0.94, ao: 0.90 },
      { y: ry, r: 0.001, ao: 1.08 },
    ];
    for (let k = 0; k < rings.length - 1; k++) {
      const rA = rings[k], rB = rings[k + 1];
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        const cm = Math.cos((a0 + a1) * 0.5), sm = Math.sin((a0 + a1) * 0.5);
        const p00 = [cx + c0 * rA.r * rx, cy + rA.y, cz + s0 * rA.r * rz];
        const p10 = [cx + c1 * rA.r * rx, cy + rA.y, cz + s1 * rA.r * rz];
        const p01 = [cx + c0 * rB.r * rx, cy + rB.y, cz + s0 * rB.r * rz];
        const p11 = [cx + c1 * rB.r * rx, cy + rB.y, cz + s1 * rB.r * rz];
        const ny = (rA.y + rB.y) * 0.5 / Math.max(0.01, ry);
        const nl = Math.hypot(cm, ny, sm) || 1;
        const n = [cm / nl, ny / nl, sm / nl];
        if (k > 0) pushTri(p00, p10, p11, n, rgb, 1.0, rA.ao, rA.ao, rB.ao);
        if (k < rings.length - 2) pushTri(p00, p11, p01, n, rgb, 1.0, rA.ao, rB.ao, rB.ao);
      }
    }
  };
  // Grounded mossy woodland floor shadow skirt
  const FLOOR = [0.13, 0.18, 0.10];
  const fSegs = 10, fR = 0.84;
  for (let i = 0; i < fSegs; i++) {
    const a0 = (i / fSegs) * Math.PI * 2, a1 = ((i + 1) / fSegs) * Math.PI * 2;
    pushTri(
      [0, 0.025, 0],
      [Math.cos(a1) * fR, -0.02, Math.sin(a1) * fR],
      [Math.cos(a0) * fR, -0.02, Math.sin(a0) * fR],
      [0, 1, 0], FLOOR, 0.18, 0.30, 0.44, 0.44
    );
  }
  const BARK = [0.29, 0.19, 0.11];
  const L1 = [0.34, 0.47, 0.28];
  const L2 = [0.42, 0.55, 0.33];
  const L3 = [0.48, 0.61, 0.36];
  const trees = [
    { ox:  0.00, oz:  0.00, h: 0.90, r: 0.40 },
    { ox:  0.38, oz:  0.15, h: 0.76, r: 0.34 },
    { ox: -0.32, oz:  0.27, h: 0.70, r: 0.31 },
    { ox: -0.27, oz: -0.28, h: 0.80, r: 0.35 },
    { ox:  0.27, oz: -0.31, h: 0.68, r: 0.30 },
    { ox: -0.02, oz:  0.42, h: 0.62, r: 0.27 },
  ];
  for (const tr of trees) {
    addCyl(tr.ox, tr.oz, -0.12, tr.h * 0.42, tr.r * 0.20, tr.r * 0.13, 5, BARK);
    addCanopy(tr.ox, tr.h * 0.58, tr.oz, tr.r, tr.r * 0.70, tr.r, L1);
    addCanopy(tr.ox + tr.r * 0.28, tr.h * 0.68, tr.oz - tr.r * 0.15, tr.r * 0.70, tr.r * 0.54, tr.r * 0.70, L2);
    addCanopy(tr.ox - tr.r * 0.22, tr.h * 0.74, tr.oz + tr.r * 0.18, tr.r * 0.58, tr.r * 0.48, tr.r * 0.58, L3);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  g.setAttribute('aPartColor', new THREE.Float32BufferAttribute(pcol, 3));
  g.setAttribute('aPartMat', new THREE.Float32BufferAttribute(pmat, 2));
  return g;
}

// ------------------------------------------------------------------ Shared Multi-Material 3D Model Builder
function createWorldModelBuilder(batched) {
  const pos = [], norm = [], col = [], mat = [], anchor = [];
  let curAnchor = [0, 0, 0], curRot = 0, curScale = 1, curOff = [0, 0, 0];

  // The hot path of every city rebuild: each corner turned by curRot, scaled and moved by curOff, and the normal
  // turned, written straight into the arrays (no temporary arrays or spreads).
  const pushTri = (a, b, c, n, rgb, m, aoA, aoB, aoC) => {
    const cr = Math.cos(curRot), sr = Math.sin(curRot), sc = curScale, o0 = curOff[0], o1 = curOff[1], o2 = curOff[2];
    let x = a[0] * sc, z = a[2] * sc;
    pos.push(o0 + x * cr - z * sr, o1 + a[1] * sc, o2 + x * sr + z * cr);
    x = b[0] * sc; z = b[2] * sc;
    pos.push(o0 + x * cr - z * sr, o1 + b[1] * sc, o2 + x * sr + z * cr);
    x = c[0] * sc; z = c[2] * sc;
    pos.push(o0 + x * cr - z * sr, o1 + c[1] * sc, o2 + x * sr + z * cr);
    const nl = Math.hypot(n[0], n[1], n[2]) || 1;
    const nx = n[0] / nl, ny = n[1] / nl, nz = n[2] / nl;
    const rx = nx * cr - nz * sr, rz = nx * sr + nz * cr;
    norm.push(rx, ny, rz, rx, ny, rz, rx, ny, rz);
    const r0 = rgb[0], r1 = rgb[1], r2 = rgb[2];
    col.push(r0, r1, r2, r0, r1, r2, r0, r1, r2);
    mat.push(m[0], m[1], aoA, m[0], m[1], aoB, m[0], m[1], aoC);
    if (batched) { const q0 = curAnchor[0], q1 = curAnchor[1], q2 = curAnchor[2]; anchor.push(q0, q1, q2, q0, q1, q2, q0, q1, q2); }
  };
  const quad = (a, b, c, d, n, rgb, m, ao0, ao1, ao2, ao3) => {
    pushTri(a, b, c, n, rgb, m, ao0, ao1, ao2);
    pushTri(a, c, d, n, rgb, m, ao0, ao2, ao3);
  };
  const addBox = (ox, oy, oz, sx, sy, sz, rgb, m, aoBot, aoTop) => {
    const hx = sx * 0.5, hz = sz * 0.5;
    const ab = aoBot == null ? 0.42 : aoBot, at = aoTop == null ? 1.0 : aoTop;
    const v = [
      [ox - hx, oy, oz + hz], [ox + hx, oy, oz + hz], [ox + hx, oy + sy, oz + hz], [ox - hx, oy + sy, oz + hz],
      [ox - hx, oy, oz - hz], [ox + hx, oy, oz - hz], [ox + hx, oy + sy, oz - hz], [ox - hx, oy + sy, oz - hz],
    ];
    quad(v[3], v[2], v[6], v[7], [0, 1, 0], rgb, m, at, at, at, at);
    quad(v[0], v[1], v[2], v[3], [0, 0, 1], rgb, m, ab, ab, at, at);
    quad(v[5], v[4], v[7], v[6], [0, 0, -1], rgb, m, ab, ab, at, at);
    quad(v[1], v[5], v[6], v[2], [1, 0, 0], rgb, m, ab, ab, at, at);
    quad(v[4], v[0], v[3], v[7], [-1, 0, 0], rgb, m, ab, ab, at, at);
  };
  // Pitched gable roof aligned along X (ridge along X, gables on +-X ends)
  const addGableRoof = (ox, oy, oz, sx, sy, sz, rgb, wallRgb, m) => {
    const hx = sx * 0.5, hz = sz * 0.5;
    const fl = [ox - hx, oy, oz + hz], fr = [ox + hx, oy, oz + hz];
    const bl = [ox - hx, oy, oz - hz], br = [ox + hx, oy, oz - hz];
    const rl = [ox - hx, oy + sy, oz], rr = [ox + hx, oy + sy, oz];
    const sl = Math.hypot(sy, hz) || 1;
    quad(fl, fr, rr, rl, [0, hz / sl, sy / sl], rgb, m, 0.74, 0.74, 1.05, 1.05);
    quad(br, bl, rl, rr, [0, hz / sl, -sy / sl], rgb, m, 0.74, 0.74, 1.05, 1.05);
    pushTri(fr, br, rr, [1, 0, 0], wallRgb || rgb, [0, 0], 0.80, 0.80, 0.96);
    pushTri(bl, fl, rl, [-1, 0, 0], wallRgb || rgb, [0, 0], 0.80, 0.80, 0.96);
  };
  // Four-sloped Haussmannian mansard / hip roof
  const addHipRoof = (ox, oy, oz, sx, sy, sz, topRatio, rgb, m) => {
    const hx = sx * 0.5, hz = sz * 0.5;
    const tx = hx * topRatio, tz = hz * topRatio;
    const b = [
      [ox - hx, oy, oz + hz], [ox + hx, oy, oz + hz],
      [ox + hx, oy, oz - hz], [ox - hx, oy, oz - hz],
    ];
    const t = [
      [ox - tx, oy + sy, oz + tz], [ox + tx, oy + sy, oz + tz],
      [ox + tx, oy + sy, oz - tz], [ox - tx, oy + sy, oz - tz],
    ];
    quad(t[0], t[1], t[2], t[3], [0, 1, 0], rgb, m, 1.02, 1.02, 1.02, 1.02);
    quad(b[0], b[1], t[1], t[0], [0, 0.55, 0.83], rgb, m, 0.72, 0.72, 1.0, 1.0);
    quad(b[1], b[2], t[2], t[1], [0.83, 0.55, 0], rgb, m, 0.72, 0.72, 1.0, 1.0);
    quad(b[2], b[3], t[3], t[2], [0, 0.55, -0.83], rgb, m, 0.72, 0.72, 1.0, 1.0);
    quad(b[3], b[0], t[0], t[3], [-0.83, 0.55, 0], rgb, m, 0.72, 0.72, 1.0, 1.0);
  };
  // Grounded circular/octagonal disc (shadow skirt or stone plaza)
  const addDisc = (ox, oy, oz, r, segs, rgb, m, aoCenter, aoEdge) => {
    const c = [ox, oy, oz];
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      pushTri(
        c,
        [ox + Math.cos(a1) * r, oy - 0.015, oz + Math.sin(a1) * r],
        [ox + Math.cos(a0) * r, oy - 0.015, oz + Math.sin(a0) * r],
        [0, 1, 0], rgb, m, aoCenter, aoEdge, aoEdge
      );
    }
  };
  const addCylY = (ox, oy, oz, rBot, rTop, h, segs, rgb, m, capTop) => {
    const topC = [ox, oy + h, oz];
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const cm = Math.cos((a0 + a1) * 0.5), sm = Math.sin((a0 + a1) * 0.5);
      const b0 = [ox + c0 * rBot, oy, oz + s0 * rBot], b1 = [ox + c1 * rBot, oy, oz + s1 * rBot];
      const t0 = [ox + c0 * rTop, oy + h, oz + s0 * rTop], t1 = [ox + c1 * rTop, oy + h, oz + s1 * rTop];
      const sl = Math.hypot(h, rBot - rTop) || 1;
      const sn = [cm * (h / sl), (rBot - rTop) / sl, sm * (h / sl)];
      pushTri(b0, b1, t1, sn, rgb, m, 0.42, 0.42, 0.98);
      pushTri(b0, t1, t0, sn, rgb, m, 0.42, 0.98, 0.98);
      if (capTop !== false && rTop > 0.002) pushTri(topC, t1, t0, [0, 1, 0], rgb, m, 1.05, 1.0, 1.0);
    }
  };
  const addCylZ = (ox, oy, oz, len, rF, rB, segs, rgb, m) => {
    const hl = len * 0.5;
    const cF = [ox, oy, oz + hl], cB = [ox, oy, oz - hl];
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      const x0 = Math.cos(a0), y0 = Math.sin(a0), x1 = Math.cos(a1), y1 = Math.sin(a1);
      const xm = Math.cos((a0 + a1) * 0.5), ym = Math.sin((a0 + a1) * 0.5);
      const f0 = [ox + x0 * rF, oy + y0 * rF, oz + hl], f1 = [ox + x1 * rF, oy + y1 * rF, oz + hl];
      const b0 = [ox + x0 * rB, oy + y0 * rB, oz - hl], b1 = [ox + x1 * rB, oy + y1 * rB, oz - hl];
      const ao0 = clamp(0.52 + y0 * 0.48, 0.25, 1.05), ao1 = clamp(0.52 + y1 * 0.48, 0.25, 1.05);
      pushTri(b0, f0, f1, [xm, ym, 0], rgb, m, ao0, ao0, ao1);
      pushTri(b0, f1, b1, [xm, ym, 0], rgb, m, ao0, ao1, ao1);
      pushTri(cF, f0, f1, [0, 0, 1], rgb, m, 0.85, ao0, ao1);
      pushTri(cB, b1, b0, [0, 0, -1], rgb, m, 0.75, ao1, ao0);
    }
  };
  const addDome = (ox, oy, oz, r, h, segs, rgb, m) => {
    const rings = [
      { y: 0, r: 1.0, ao: 0.72 },
      { y: 0.42, r: 0.88, ao: 0.90 },
      { y: 0.78, r: 0.54, ao: 1.02 },
      { y: 1.0, r: 0.001, ao: 1.08 },
    ];
    for (let k = 0; k < rings.length - 1; k++) {
      const a = rings[k], b = rings[k + 1];
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        const cm = Math.cos((a0 + a1) * 0.5), sm = Math.sin((a0 + a1) * 0.5);
        const p00 = [ox + c0 * a.r * r, oy + a.y * h, oz + s0 * a.r * r];
        const p10 = [ox + c1 * a.r * r, oy + a.y * h, oz + s1 * a.r * r];
        const p01 = [ox + c0 * b.r * r, oy + b.y * h, oz + s0 * b.r * r];
        const p11 = [ox + c1 * b.r * r, oy + b.y * h, oz + s1 * b.r * r];
        const ny = (a.y + b.y) * 0.5 + 0.35;
        pushTri(p00, p10, p11, [cm, ny, sm], rgb, m, a.ao, a.ao, b.ao);
        if (k < rings.length - 2) pushTri(p00, p11, p01, [cm, ny, sm], rgb, m, a.ao, b.ao, b.ao);
      }
    }
  };
  // Individual rhythmic architectural window bays along a Z-facing wall (eliminates flat solid stripes).
  const addWindowRowZ = (ox, oy, zFace, spanW, winH, count, warmMask, rgbWarm, rgbDark) => {
    const step = spanW / Math.max(1, count);
    const w = step * 0.46;
    const M_WIN = [0.15, 0.60], M_DARK = [0.08, 0.0];
    for (let i = 0; i < count; i++) {
      const wx = ox - spanW * 0.5 + step * (i + 0.5);
      const lit = ((warmMask >> i) & 1) !== 0;
      addBox(wx, oy, zFace, w, winH, 0.018, lit ? rgbWarm : rgbDark, lit ? M_WIN : M_DARK, 0.85, 1.0);
    }
  };

  return {
    setPose(ax, ay, az, rot, scale, offX, offY, offZ) {
      curAnchor = [ax, ay, az];
      curRot = rot || 0;
      curScale = scale == null ? 1 : scale;
      curOff = [offX || 0, offY || 0, offZ || 0];
    },
    pushTri, quad, addBox, addGableRoof, addHipRoof, addDisc, addCylY, addCylZ, addDome, addWindowRowZ,
    toGeometry(instanced) {
      const g = instanced ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
      g.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute('aMat', new THREE.Float32BufferAttribute(mat, 3));
      if (batched) g.setAttribute('aAnchor', new THREE.Float32BufferAttribute(anchor, 3));
      return g;
    },
    get count() { return pos.length / 3; },
  };
}

// ------------------------------------------------------------------ Handcrafted Victorian Architectural Landmarks
const M3D_PAL = {
  LIMESTONE:  [0.89, 0.84, 0.74],
  CREAM:      [0.92, 0.87, 0.76],
  SANDSTONE:  [0.81, 0.71, 0.55],
  OCHRE_WALL: [0.85, 0.74, 0.50],
  ROSE_WALL:  [0.80, 0.64, 0.56],
  PLASTER:    [0.86, 0.80, 0.69],
  BRICK:      [0.60, 0.27, 0.20],
  TERRACOTTA: [0.68, 0.32, 0.21],
  SLATE:      [0.27, 0.31, 0.38],
  SLATE_DARK: [0.20, 0.23, 0.28],
  COPPER:     [0.31, 0.56, 0.48], // patinated verdigris dome
  GOLD:       [0.84, 0.67, 0.26],
  IRON:       [0.19, 0.20, 0.23],
  TIMBER:     [0.40, 0.27, 0.16],
  COBBLES:    [0.54, 0.50, 0.43],
  PLAZA:      [0.63, 0.58, 0.49],
  SHADOW_PAD: [0.23, 0.22, 0.18],
  WIN_WARM:   [0.96, 0.78, 0.40],
  WIN_DARK:   [0.20, 0.24, 0.30],
  RED_BAND:   [0.74, 0.20, 0.17],
  WHITE:      [0.94, 0.91, 0.86],
};

// Grounded cobblestone urban plaza & soft ambient-occlusion skirt unifying every city cluster.
function stampUrbanPlaza(B, ax, ay, az, radius, isCapital) {
  B.setPose(ax, ay, az, 0, 1.0);
  const M_STONE = [0.03, 0.0];
  B.addDisc(0, 0.012, 0, radius * 1.05, 12, M3D_PAL.SHADOW_PAD, M_STONE, 0.46, 0.64);
  B.addDisc(0, 0.022, 0, radius * 0.90, 12, M3D_PAL.COBBLES, M_STONE, 0.76, 0.68);
  if (isCapital) {
    B.addDisc(0, 0.030, 0, radius * 0.48, 12, M3D_PAL.PLAZA, M_STONE, 0.90, 0.82);
  }
}

// Grand Classical Capitol / Parliament Hall with stepped plinth, 6-column portico, recessed windows & copper/gold dome.
function stampCapitol(B, ax, ay, az, rot, sc, gilded) {
  B.setPose(ax, ay, az, rot, sc);
  const M_STONE = [0.04, 0.0], M_SLATE = [0.16, 0.0], M_METAL = [0.86, 0.0];
  // Soft ground shadow pad + deep stepped marble plinth so it never floats on slopes
  B.addDisc(0, 0.015, 0, 0.92, 10, M3D_PAL.SHADOW_PAD, M_STONE, 0.36, 0.52);
  B.addBox(0, -0.26, 0, 1.42, 0.32, 0.94, M3D_PAL.COBBLES, M_STONE, 0.35, 0.86);
  B.addBox(0, 0.06, 0, 1.28, 0.07, 0.78, M3D_PAL.LIMESTONE, M_STONE, 0.72, 0.96);
  // Main classical palace wings
  B.addBox(0, 0.13, 0, 1.18, 0.35, 0.62, M3D_PAL.CREAM, M_STONE, 0.60, 0.98);
  // Classical cornice belt course & roofline parapet
  B.addBox(0, 0.46, 0, 1.23, 0.04, 0.67, M3D_PAL.LIMESTONE, M_STONE, 0.85, 1.04);
  // Rhythmic arched window bays across both facades
  B.addWindowRowZ(0, 0.21, 0.315, 1.04, 0.12, 7, 0b1011101, M3D_PAL.WIN_WARM, M3D_PAL.WIN_DARK);
  B.addWindowRowZ(0, 0.21, -0.315, 1.04, 0.12, 7, 0b0101010, M3D_PAL.WIN_WARM, M3D_PAL.WIN_DARK);
  // Wing Haussmannian mansard roofs
  B.addHipRoof(-0.37, 0.50, 0, 0.46, 0.15, 0.64, 0.55, M3D_PAL.SLATE, M_SLATE);
  B.addHipRoof(0.37, 0.50, 0, 0.46, 0.15, 0.64, 0.55, M3D_PAL.SLATE, M_SLATE);
  // Classical colonnade portico: 6 distinct columns + entablature + triangular pediment
  B.addBox(0, 0.06, 0.39, 0.54, 0.07, 0.20, M3D_PAL.LIMESTONE, M_STONE, 0.65, 0.95);
  for (let i = 0; i < 6; i++) {
    const cx = -0.21 + i * 0.084;
    B.addCylY(cx, 0.13, 0.44, 0.026, 0.022, 0.32, 6, M3D_PAL.WHITE, M_STONE);
  }
  B.addBox(0, 0.45, 0.39, 0.52, 0.05, 0.18, M3D_PAL.LIMESTONE, M_STONE, 0.82, 1.0);
  B.addGableRoof(0, 0.50, 0.39, 0.54, 0.14, 0.20, M3D_PAL.LIMESTONE, M3D_PAL.SANDSTONE, M_STONE);
  // Pillared rotunda drum + patinated verdigris-copper (or gilded imperial) ribbed dome + lantern spire
  B.addCylY(0, 0.46, 0, 0.28, 0.27, 0.26, 12, M3D_PAL.CREAM, M_STONE);
  B.addCylY(0, 0.70, 0, 0.295, 0.295, 0.035, 12, M3D_PAL.LIMESTONE, M_STONE);
  B.addDome(0, 0.73, 0, 0.265, 0.31, 12, gilded ? M3D_PAL.GOLD : M3D_PAL.COPPER, M_METAL);
  B.addCylY(0, 1.02, 0, 0.06, 0.05, 0.14, 8, M3D_PAL.CREAM, M_STONE);
  B.addCylY(0, 1.16, 0, 0.042, 0.006, 0.19, 6, M3D_PAL.GOLD, M_METAL);
}

// Grand European Cathedral / Civic Clocktower Spire for capitals & major cultural hubs.
function stampCathedral(B, ax, ay, az, rot, sc) {
  B.setPose(ax, ay, az, rot, sc);
  const M_STONE = [0.04, 0.0], M_ROOF = [0.16, 0.0], M_METAL = [0.85, 0.0];
  B.addDisc(0, 0.015, 0, 0.68, 8, M3D_PAL.SHADOW_PAD, M_STONE, 0.38, 0.52);
  B.addBox(0, -0.22, 0, 0.92, 0.26, 0.62, M3D_PAL.COBBLES, M_STONE, 0.35, 0.82);
  // Cruciform stone nave & transept
  B.addBox(0, 0.04, 0, 0.78, 0.34, 0.32, M3D_PAL.SANDSTONE, M_STONE, 0.56, 0.96);
  B.addBox(-0.04, 0.04, 0, 0.28, 0.32, 0.54, M3D_PAL.SANDSTONE, M_STONE, 0.56, 0.96);
  B.addGableRoof(0, 0.38, 0, 0.80, 0.16, 0.36, M3D_PAL.SLATE, M3D_PAL.SANDSTONE, M_ROOF);
  // Tall Gothic / Baroque west belltower & tapered copper spire
  B.addBox(0.30, 0.04, 0, 0.22, 0.64, 0.22, M3D_PAL.LIMESTONE, M_STONE, 0.55, 1.0);
  B.addBox(0.30, 0.68, 0, 0.25, 0.04, 0.25, M3D_PAL.LIMESTONE, M_STONE, 0.85, 1.02);
  B.addCylY(0.30, 0.72, 0, 0.11, 0.008, 0.48, 6, M3D_PAL.COPPER, M_METAL);
  B.addCylY(0.30, 1.18, 0, 0.016, 0.005, 0.12, 4, M3D_PAL.GOLD, M_METAL);
}

// Multi-story European Haussmannian / Victorian townhouse block with cornice, recessed windows & chimneys.
function stampTownhouse(B, ax, ay, az, rot, sc, variant) {
  B.setPose(ax, ay, az, rot, sc);
  const M_STONE = [0.03, 0.0], M_ROOF = [0.10, 0.0];
  const walls = [M3D_PAL.PLASTER, M3D_PAL.SANDSTONE, M3D_PAL.CREAM, M3D_PAL.OCHRE_WALL, M3D_PAL.ROSE_WALL];
  const wall = walls[variant % walls.length];
  const isMansard = variant % 3 === 1;
  const roof = isMansard ? M3D_PAL.SLATE : (variant % 2 === 0 ? M3D_PAL.TERRACOTTA : M3D_PAL.SLATE);
  const w = 0.48 + (variant % 3) * 0.07;
  const d = 0.34 + ((variant + 1) % 2) * 0.07;
  const h = 0.34 + (variant % 4) * 0.09;
  B.addDisc(0, 0.014, 0, Math.max(w, d) * 0.76, 8, M3D_PAL.SHADOW_PAD, M_STONE, 0.40, 0.54);
  // Grounded stone foundation skirt & shopfront plinth
  B.addBox(0, -0.22, 0, w * 1.04, 0.26, d * 1.04, M3D_PAL.COBBLES, M_STONE, 0.35, 0.78);
  // Main plaster/stone facade + upper cornice lip
  B.addBox(0, 0.04, 0, w, h, d, wall, M_STONE, 0.56, 0.98);
  B.addBox(0, 0.04 + h - 0.03, 0, w * 1.05, 0.035, d * 1.05, M3D_PAL.LIMESTONE, M_STONE, 0.85, 1.02);
  // Individual rhythmic lit/unlit window bays (front + rear)
  const wCols = w > 0.54 ? 4 : 3;
  B.addWindowRowZ(0, 0.04 + h * 0.54, d * 0.505, w * 0.80, h * 0.22, wCols, 0b1011 ^ (variant & 3), M3D_PAL.WIN_WARM, M3D_PAL.WIN_DARK);
  if (h > 0.44) {
    B.addWindowRowZ(0, 0.04 + h * 0.20, d * 0.505, w * 0.80, h * 0.18, wCols, 0b0110 ^ (variant & 5), M3D_PAL.WIN_WARM, M3D_PAL.WIN_DARK);
  }
  B.addWindowRowZ(0, 0.04 + h * 0.54, -d * 0.505, w * 0.80, h * 0.20, wCols, 0b0101, M3D_PAL.WIN_WARM, M3D_PAL.WIN_DARK);
  // Contrasting mansard or pitched gable roof + twin brick chimneys
  if (isMansard) {
    B.addHipRoof(0, 0.04 + h, 0, w * 1.05, 0.18, d * 1.06, 0.62, roof, M_ROOF);
  } else {
    B.addGableRoof(0, 0.04 + h, 0, w * 1.06, 0.19, d * 1.08, roof, wall, M_ROOF);
  }
  B.addBox(w * 0.24, 0.04 + h + 0.06, d * 0.16, 0.068, 0.21, 0.068, M3D_PAL.BRICK, M_STONE, 0.72, 1.0);
}

// Victorian red-brick industrial factory with sawtooth roof bays, coal bunker & tall smoking smokestack.
function stampFactory(B, ax, ay, az, rot, sc, emitters) {
  B.setPose(ax, ay, az, rot, sc);
  const M_BRICK = [0.04, 0.0], M_IRON = [0.60, 0.0];
  B.addDisc(0, 0.014, 0, 0.68, 8, M3D_PAL.SHADOW_PAD, M_BRICK, 0.36, 0.52);
  B.addBox(0, -0.22, 0, 0.96, 0.26, 0.66, M3D_PAL.COBBLES, M_BRICK, 0.35, 0.78);
  // Main brick mill hall + stone sill
  B.addBox(-0.10, 0.04, 0, 0.66, 0.34, 0.52, M3D_PAL.BRICK, M_BRICK, 0.54, 0.96);
  // Glowing factory clerestory window bays
  B.addWindowRowZ(-0.10, 0.15, 0.265, 0.56, 0.14, 4, 0b1111, M3D_PAL.WIN_WARM, M3D_PAL.WIN_DARK);
  // Sawtooth triple industrial roof bays
  for (const bx of [-0.30, -0.10, 0.10]) {
    B.addGableRoof(bx, 0.38, 0, 0.20, 0.14, 0.54, M3D_PAL.SLATE_DARK, M3D_PAL.BRICK, M_IRON);
  }
  // Adjacent iron boiler / coal storage drum
  B.addCylY(0.32, 0.04, 0.15, 0.11, 0.11, 0.28, 8, M3D_PAL.IRON, M_IRON);
  // Tall tapered brick smokestack with iron crown rings
  const sx = 0.34, sz = -0.14;
  B.addBox(sx, 0.04, sz, 0.16, 0.22, 0.16, M3D_PAL.BRICK, M_BRICK, 0.52, 0.92);
  B.addCylY(sx, 0.26, sz, 0.070, 0.044, 0.86, 8, M3D_PAL.BRICK, M_BRICK);
  B.addCylY(sx, 0.72, sz, 0.058, 0.056, 0.03, 8, M3D_PAL.IRON, M_IRON);
  B.addCylY(sx, 1.08, sz, 0.056, 0.056, 0.06, 8, M3D_PAL.IRON, M_IRON);
  if (emitters) {
    const c = Math.cos(rot), s = Math.sin(rot);
    const wx = ax + (sx * c - sz * s) * sc;
    const wz = az + (sx * s + sz * c) * sc;
    emitters.push({ x: wx, y: ay, z: wz, lift: 1.16 * sc, size: 0.20 * sc, tint: 0.26 });
  }
}

// Coastal harbor seawall quay, timber pier on pilings, customs warehouse, iron gantry crane & striped lighthouse.
function stampHarbor(B, ax, ay, az, seaYaw, sc) {
  B.setPose(ax, ay, az, seaYaw, sc);
  const M_STONE = [0.05, 0.0], M_WOOD = [0.04, 0.0], M_IRON = [0.65, 0.0], M_BEACON = [0.22, 0.95];
  // Stone seawall quay & timber pier deck extending toward open water (+X local)
  B.addBox(0.02, -0.24, 0, 0.52, 0.30, 0.64, M3D_PAL.COBBLES, M_STONE, 0.4, 0.92);
  B.addBox(0.62, -0.02, 0, 1.05, 0.07, 0.24, M3D_PAL.TIMBER, M_WOOD, 0.55, 0.94);
  // Pier support pilings down into the water
  for (const px of [0.32, 0.62, 0.92]) {
    B.addCylY(px, -0.26, -0.09, 0.028, 0.028, 0.26, 6, M3D_PAL.TIMBER, M_WOOD);
    B.addCylY(px, -0.26,  0.09, 0.028, 0.028, 0.26, 6, M3D_PAL.TIMBER, M_WOOD);
  }
  // Brick waterfront customs warehouse
  B.addBox(0.04, 0.04, -0.18, 0.42, 0.24, 0.24, M3D_PAL.BRICK, M_STONE, 0.52, 0.95);
  B.addGableRoof(0.04, 0.28, -0.18, 0.46, 0.11, 0.28, M3D_PAL.SLATE, M3D_PAL.BRICK, M_STONE);
  // Iron dockside cargo crane on the quay
  B.addBox(0.45, 0.05, 0.08, 0.06, 0.26, 0.06, M3D_PAL.IRON, M_IRON, 0.65, 0.96);
  B.addBox(0.56, 0.28, 0.08, 0.26, 0.035, 0.035, M3D_PAL.IRON, M_IRON, 0.80, 1.0);
  // Striped coastal lighthouse at pier end
  const lx = 1.08, lz = 0.0;
  B.addCylY(lx, -0.22, lz, 0.17, 0.15, 0.26, 10, M3D_PAL.COBBLES, M_STONE);
  B.addCylY(lx, 0.04, lz, 0.125, 0.105, 0.19, 10, M3D_PAL.WHITE, M_STONE);
  B.addCylY(lx, 0.23, lz, 0.105, 0.09, 0.17, 10, M3D_PAL.RED_BAND, M_STONE);
  B.addCylY(lx, 0.40, lz, 0.09, 0.076, 0.17, 10, M3D_PAL.WHITE, M_STONE);
  B.addCylY(lx, 0.57, lz, 0.082, 0.082, 0.11, 10, M3D_PAL.WIN_WARM, M_BEACON);
  B.addDome(lx, 0.68, lz, 0.092, 0.085, 10, M3D_PAL.RED_BAND, M_STONE);
}

// Whitewashed rural windmill with 4 wooden sails & grounded shadow skirt.
function stampWindmill(B, ax, ay, az, rot, sc) {
  B.setPose(ax, ay, az, rot, sc);
  const M_STONE = [0.03, 0.0], M_WOOD = [0.04, 0.0];
  B.addDisc(0, 0.014, 0, 0.36, 8, M3D_PAL.SHADOW_PAD, M_STONE, 0.38, 0.54);
  B.addCylY(0, -0.18, 0, 0.21, 0.115, 0.76, 8, M3D_PAL.WHITE, M_STONE);
  B.addDome(0, 0.58, 0, 0.125, 0.11, 8, M3D_PAL.TERRACOTTA, M_STONE);
  B.addBox(0, 0.54, 0.14, 0.62, 0.055, 0.025, M3D_PAL.TIMBER, M_WOOD, 0.85, 1.0);
  B.addBox(0, 0.54, 0.14, 0.055, 0.62, 0.025, M3D_PAL.TIMBER, M_WOOD, 0.85, 1.0);
}

// Quaint European rural farmstead (stone farmhouse + timber barn + pitched terracotta roofs).
function stampFarmstead(B, ax, ay, az, rot, sc, variant) {
  B.setPose(ax, ay, az, rot, sc);
  const M_STONE = [0.03, 0.0], M_ROOF = [0.08, 0.0];
  B.addDisc(0, 0.014, 0, 0.54, 8, M3D_PAL.SHADOW_PAD, M_STONE, 0.40, 0.55);
  const wall = variant % 2 === 0 ? M3D_PAL.PLASTER : M3D_PAL.SANDSTONE;
  const roof = variant % 3 === 0 ? M3D_PAL.SLATE : M3D_PAL.TERRACOTTA;
  // Farmhouse
  B.addBox(-0.14, -0.16, 0.06, 0.42, 0.36, 0.26, wall, M_STONE, 0.45, 0.96);
  B.addGableRoof(-0.14, 0.20, 0.06, 0.46, 0.15, 0.30, roof, wall, M_ROOF);
  B.addWindowRowZ(-0.14, 0.08, 0.195, 0.30, 0.08, 2, 0b11, M3D_PAL.WIN_WARM, M3D_PAL.WIN_DARK);
  // Adjacent timber/brick barn
  B.addBox(0.24, -0.16, -0.10, 0.26, 0.32, 0.34, M3D_PAL.TIMBER, M_STONE, 0.44, 0.92);
  B.addGableRoof(0.24, 0.16, -0.10, 0.30, 0.13, 0.38, M3D_PAL.TERRACOTTA, M3D_PAL.TIMBER, M_ROOF);
}

// Modeled 3D river crossing: dark iron truss railway bridge OR warm stone arched road bridge.
function stampBridge(B, ax, ay, az, yaw, span, isRail) {
  B.setPose(ax, ay, az, yaw, 1.0);
  const M_STONE = [0.05, 0.0], M_IRON = [0.72, 0.0];
  const half = span * 0.5;
  const w = isRail ? 0.24 : 0.22;
  // Twin stone river-bank abutments + central masonry pier anchored into the riverbed
  B.addBox(-half * 0.88, -0.34, 0, 0.20, 0.44, w * 1.32, M3D_PAL.COBBLES, M_STONE, 0.35, 0.9);
  B.addBox(half * 0.88, -0.34, 0, 0.20, 0.44, w * 1.32, M3D_PAL.COBBLES, M_STONE, 0.35, 0.9);
  B.addBox(0, -0.38, 0, 0.13, 0.46, w * 1.18, M3D_PAL.COBBLES, M_STONE, 0.30, 0.88);
  // Raised deck spanning cleanly over the modeled river water
  B.addBox(0, 0.07, 0, span * 1.06, 0.07, w, isRail ? M3D_PAL.IRON : M3D_PAL.SANDSTONE, isRail ? M_IRON : M_STONE, 0.68, 1.0);
  if (isRail) {
    for (const side of [-1, 1]) {
      const sz = side * (w * 0.48);
      B.addBox(0, 0.25, sz, span * 0.92, 0.036, 0.032, M3D_PAL.IRON, M_IRON, 0.85, 1.0);
      for (let k = -2; k <= 2; k++) {
        B.addBox((k / 2.4) * half, 0.12, sz, 0.032, 0.16, 0.032, M3D_PAL.IRON, M_IRON, 0.72, 1.0);
      }
    }
    for (const kx of [-0.52, 0, 0.52]) {
      B.addBox(kx * half, 0.26, 0, 0.032, 0.028, w, M3D_PAL.IRON, M_IRON, 0.85, 1.0);
    }
  } else {
    B.addBox(0, 0.13, w * 0.46, span * 1.02, 0.065, 0.038, M3D_PAL.LIMESTONE, M_STONE, 0.78, 1.0);
    B.addBox(0, 0.13, -w * 0.46, span * 1.02, 0.065, 0.038, M3D_PAL.LIMESTONE, M_STONE, 0.78, 1.0);
  }
}

// ------------------------------------------------------------------ Moving 3D Steam Trains & Ocean Steamships
// Victorian Steam Locomotive (+Z = forward travel direction, centered at local origin).
function buildLocomotiveGeometry() {
  const B = createWorldModelBuilder(false);
  B.setPose(0, 0, 0, 0, 1.0);
  const M_IRON = [0.65, 0.0], M_BRASS = [0.92, 0.0], M_RED = [0.22, 0.0], M_GLOW = [0.15, 0.90];
  B.addBox(0, 0.05, 0.0, 0.30, 0.07, 1.04, M3D_PAL.IRON, M_IRON, 0.4, 0.85);
  for (const wz of [-0.28, 0.0, 0.28]) {
    B.addBox(-0.16, 0.01, wz, 0.045, 0.13, 0.13, M3D_PAL.RED_BAND, M_RED, 0.4, 0.95);
    B.addBox(0.16, 0.01, wz, 0.045, 0.13, 0.13, M3D_PAL.RED_BAND, M_RED, 0.4, 0.95);
  }
  // Connecting side rods
  B.addBox(-0.185, 0.06, 0.0, 0.018, 0.024, 0.60, M3D_PAL.GOLD, M_BRASS, 0.7, 1.0);
  B.addBox(0.185, 0.06, 0.0, 0.018, 0.024, 0.60, M3D_PAL.GOLD, M_BRASS, 0.7, 1.0);
  // Cowcatcher plow at front (+Z)
  B.addBox(0, 0.04, 0.56, 0.28, 0.09, 0.11, M3D_PAL.RED_BAND, M_RED, 0.5, 0.95);
  // Cylindrical dark-iron boiler + gleaming brass bands + brass steam dome
  B.addCylZ(0, 0.23, 0.14, 0.70, 0.135, 0.135, 10, M3D_PAL.IRON, M_IRON);
  B.addCylZ(0, 0.23, 0.32, 0.045, 0.145, 0.145, 10, M3D_PAL.GOLD, M_BRASS);
  B.addCylZ(0, 0.23, -0.02, 0.045, 0.145, 0.145, 10, M3D_PAL.GOLD, M_BRASS);
  B.addDome(0, 0.34, 0.08, 0.08, 0.10, 8, M3D_PAL.GOLD, M_BRASS);
  // Tall flared Victorian smokestack + glowing brass headlamp
  B.addCylY(0, 0.34, 0.36, 0.05, 0.07, 0.24, 8, M3D_PAL.IRON, M_IRON);
  B.addCylY(0, 0.57, 0.36, 0.076, 0.07, 0.036, 8, M3D_PAL.GOLD, M_BRASS);
  B.addCylZ(0, 0.27, 0.50, 0.045, 0.05, 0.05, 8, M3D_PAL.WIN_WARM, M_GLOW);
  // British-racing-green engineer's cab at rear (-Z)
  B.addBox(0, 0.12, -0.33, 0.33, 0.32, 0.32, [0.16, 0.31, 0.22], [0.22, 0.0], 0.55, 0.98);
  B.addBox(0, 0.24, -0.33, 0.35, 0.10, 0.16, M3D_PAL.WIN_WARM, M_GLOW, 0.9, 1.0);
  B.addBox(0, 0.44, -0.33, 0.38, 0.045, 0.38, M3D_PAL.IRON, M_IRON, 0.85, 1.05);
  return B.toGeometry(true);
}

// Pullman-style Mahogany Passenger / Freight Railcar (+Z = travel direction).
function buildRailCarGeometry() {
  const B = createWorldModelBuilder(false);
  B.setPose(0, 0, 0, 0, 1.0);
  const M_WOOD = [0.12, 0.0], M_IRON = [0.55, 0.0], M_GLOW = [0.15, 0.68];
  B.addBox(0, 0.05, 0, 0.29, 0.065, 0.88, M3D_PAL.IRON, M_IRON, 0.4, 0.82);
  // Warm burgundy-mahogany carriage body
  B.addBox(0, 0.115, 0, 0.31, 0.26, 0.82, [0.46, 0.17, 0.14], M_WOOD, 0.55, 0.98);
  // Individual glowing passenger window panes along both sides
  for (const wz of [-0.26, -0.09, 0.09, 0.26]) {
    B.addBox(0, 0.22, wz, 0.325, 0.095, 0.11, M3D_PAL.WIN_WARM, M_GLOW, 0.9, 1.0);
  }
  // Clerestory arched carriage roof
  B.addBox(0, 0.375, 0, 0.35, 0.04, 0.86, M3D_PAL.SLATE, M_IRON, 0.85, 1.02);
  B.addBox(0, 0.415, 0, 0.20, 0.036, 0.72, M3D_PAL.COBBLES, M_WOOD, 0.9, 1.05);
  return B.toGeometry(true);
}

// Sculpted Victorian Ocean Steamship / Merchant Liner (+Z = bow/forward direction).
function buildSteamshipGeometry() {
  const B = createWorldModelBuilder(false);
  B.setPose(0, 0, 0, 0, 1.0);
  const M_HULL = [0.24, 0.0], M_WHITE = [0.06, 0.0], M_IRON = [0.50, 0.0], M_FOAM = [0.04, 0.05];
  const HULL_COL = [0.14, 0.18, 0.23];
  // Delicate subtle tapered seafoam V-wake trailing softly from stern
  const wakeCol = [0.70, 0.84, 0.88];
  B.pushTri([-0.10, 0.008, -0.58], [-0.04, 0.008, -0.58], [-0.24, 0.008, -1.28], [0, 1, 0], wakeCol, M_FOAM, 0.72, 0.72, 0.28);
  B.pushTri([ 0.04, 0.008, -0.58], [ 0.10, 0.008, -0.58], [ 0.24, 0.008, -1.28], [0, 1, 0], wakeCol, M_FOAM, 0.72, 0.72, 0.28);

  // Sculpted multi-station tapered ship hull (pointed bow + curved midship + rounded counter stern)
  const stations = [
    { z: -0.76, hw: 0.02, yBot: 0.03, yTop: 0.19 },
    { z: -0.52, hw: 0.14, yBot: 0.00, yTop: 0.19 },
    { z:  0.00, hw: 0.185, yBot: 0.00, yTop: 0.20 },
    { z:  0.48, hw: 0.155, yBot: 0.00, yTop: 0.21 },
    { z:  0.88, hw: 0.012, yBot: 0.02, yTop: 0.24 },
  ];
  for (let i = 0; i < stations.length - 1; i++) {
    const a = stations[i], b = stations[i + 1];
    const yMidA = a.yBot + (a.yTop - a.yBot) * 0.34;
    const yMidB = b.yBot + (b.yTop - b.yBot) * 0.34;
    // Teak main deck top
    B.quad(
      [-a.hw, a.yTop, a.z], [a.hw, a.yTop, a.z], [b.hw, b.yTop, b.z], [-b.hw, b.yTop, b.z],
      [0, 1, 0], M3D_PAL.TIMBER, M_WHITE, 0.85, 0.85, 0.96, 0.96
    );
    // Rust-red waterline lower hull (port & starboard)
    B.quad([-a.hw * 0.92, a.yBot, a.z], [-b.hw * 0.92, b.yBot, b.z], [-b.hw, yMidB, b.z], [-a.hw, yMidA, a.z], [-0.9, 0.15, 0], M3D_PAL.RED_BAND, M_HULL, 0.40, 0.40, 0.78, 0.78);
    B.quad([b.hw * 0.92, b.yBot, b.z], [a.hw * 0.92, a.yBot, a.z], [a.hw, yMidA, a.z], [b.hw, yMidB, b.z], [0.9, 0.15, 0], M3D_PAL.RED_BAND, M_HULL, 0.40, 0.40, 0.78, 0.78);
    // Dark steel upper freeboard (port & starboard)
    B.quad([-a.hw, yMidA, a.z], [-b.hw, yMidB, b.z], [-b.hw, b.yTop, b.z], [-a.hw, a.yTop, a.z], [-0.95, 0.2, 0], HULL_COL, M_HULL, 0.58, 0.58, 0.98, 0.98);
    B.quad([b.hw, yMidB, b.z], [a.hw, yMidA, a.z], [a.hw, a.yTop, a.z], [b.hw, b.yTop, b.z], [0.95, 0.2, 0], HULL_COL, M_HULL, 0.58, 0.58, 0.98, 0.98);
  }
  // White promenade deckhouse & upper wheelhouse bridge
  B.addBox(0, 0.20, -0.02, 0.26, 0.13, 0.58, M3D_PAL.WHITE, M_WHITE, 0.74, 1.02);
  B.addBox(0, 0.33, 0.08, 0.24, 0.09, 0.20, M3D_PAL.WHITE, M_WHITE, 0.85, 1.05);
  // Glowing bridge windows
  B.addBox(0, 0.36, 0.185, 0.18, 0.035, 0.012, M3D_PAL.WIN_WARM, [0.15, 0.75], 0.9, 1.0);
  // Twin Cunard-style ochre-and-black Victorian funnels
  for (const fz of [0.02, -0.17]) {
    B.addCylY(0, 0.33, fz, 0.056, 0.052, 0.24, 10, [0.80, 0.44, 0.18], M_HULL);
    B.addCylY(0, 0.57, fz, 0.054, 0.054, 0.07, 10, M3D_PAL.IRON, M_IRON);
  }
  // Fore & aft timber masts with delicate cross-yardarms
  B.addCylY(0, 0.20, 0.44, 0.018, 0.010, 0.46, 6, M3D_PAL.TIMBER, M_WHITE);
  B.addBox(0, 0.46, 0.44, 0.22, 0.014, 0.014, M3D_PAL.TIMBER, M_WHITE, 0.85, 1.0);
  B.addCylY(0, 0.19, -0.44, 0.018, 0.010, 0.40, 6, M3D_PAL.TIMBER, M_WHITE);
  return B.toGeometry(true);
}

// Soft low-poly billowed smoke puff sphere for instanced animated rising steam & factory smoke.
function buildSmokePuffGeometry() {
  const src = new THREE.IcosahedronGeometry(1.0, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', src.attributes.position);
  g.setAttribute('normal', src.attributes.normal);
  if (src.index) g.setIndex(src.index);
  return g;
}

// ------------------------------------------------------------------ Curved Arc-Length Route Builders (Trains & Ships)
function makeArcSpline(pts) {
  const lens = [0];
  for (let i = 1; i < pts.length; i++) {
    lens.push(lens[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  const total = lens[lens.length - 1];
  return { pts, lens, total };
}

function sampleArcSpline(sp, dist) {
  const { pts, lens, total } = sp;
  const d = clamp(dist, 0, total);
  let lo = 0, hi = lens.length - 1;
  while (lo + 1 < hi) { const m = (lo + hi) >> 1; if (lens[m] <= d) lo = m; else hi = m; }
  const seg = Math.max(1e-5, lens[hi] - lens[lo]);
  const t = (d - lens[lo]) / seg;
  const a = pts[lo], b = pts[hi];
  const x = a[0] + (b[0] - a[0]) * t;
  const z = a[1] + (b[1] - a[1]) * t;
  const dx = b[0] - a[0], dz = b[1] - a[1];
  return { x, z, yaw: Math.atan2(-dx, dz) };
}

// Chain connected road/rail segments into long continuous railway lines for animated 3D steam trains.
function buildTrainRoutes(world, roadEdges, game) {
  if (!roadEdges || !roadEdges.length) return [];
  const provs = world.provinces;
  const caps = new Set();
  if (game && game.countries) for (const c of game.countries) if (c.alive && c.capital >= 0) caps.add(c.capital);
  const adj = new Map();
  const addAdj = (u, ei) => { let l = adj.get(u); if (!l) { l = []; adj.set(u, l); } l.push(ei); };
  for (let i = 0; i < roadEdges.length; i++) {
    addAdj(roadEdges[i].a, i);
    addAdj(roadEdges[i].b, i);
  }
  const scoreEdge = ei => {
    const e = roadEdges[ei], pa = provs[e.a], pb = provs[e.b];
    const ind = typeof provinceIndustry === 'function' ? provinceIndustry(pa) + provinceIndustry(pb) : 0;
    return (caps.has(e.a) || caps.has(e.b) ? 3.0 : 0) + ind * 4.0 + Math.min(2, e.pts.length * 0.1);
  };
  const order = roadEdges.map((_, i) => i).sort((a, b) => scoreEdge(b) - scoreEdge(a));
  const used = new Uint8Array(roadEdges.length);
  const routes = [];
  const maxRoutes = 22;

  for (const startIdx of order) {
    if (routes.length >= maxRoutes) break;
    if (used[startIdx]) continue;
    used[startIdx] = 1;
    const e0 = roadEdges[startIdx];
    const chain = e0.pts.slice();
    let curNode = e0.b;
    for (let hop = 0; hop < 4; hop++) {
      const cands = (adj.get(curNode) || []).filter(idx => !used[idx]);
      if (!cands.length) break;
      cands.sort((a, b) => scoreEdge(b) - scoreEdge(a));
      const nextIdx = cands[0];
      used[nextIdx] = 1;
      const ne = roadEdges[nextIdx];
      const seg = ne.a === curNode ? ne.pts : ne.pts.slice().reverse();
      for (let k = 1; k < seg.length; k++) chain.push(seg[k]);
      curNode = ne.a === curNode ? ne.b : ne.a;
    }
    const smooth = smoothPolyline(chain, 1);
    const sp = makeArcSpline(smooth);
    if (sp.total >= 5.0) {
      routes.push({
        spline: sp,
        speed: 0.65 + (routes.length % 5) * 0.10,
        phase: hash2(startIdx, routes.length, 419),
      });
    }
  }
  return routes;
}

// Trace smooth ocean shipping routes between coastal ports across verified open-water tiles.
function buildShipRoutes(world, game) {
  const { W, H, provOf, provinces, seaLinks } = world;
  const routes = [];
  const portSeaPt = p => {
    let best = null, bd = 1e9;
    const r = 4;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const x = clamp(p.lx + dx, 0, W - 1), y = clamp(p.ly + dy, 0, H - 1);
      if (provOf[y * W + x] >= 0) continue;
      // Prefer open water with at least 1 neighbor sea tile so ships never scrape land.
      let open = 0;
      if (x > 0 && provOf[y * W + x - 1] < 0) open++;
      if (x < W - 1 && provOf[y * W + x + 1] < 0) open++;
      if (y > 0 && provOf[(y - 1) * W + x] < 0) open++;
      if (y < H - 1 && provOf[(y + 1) * W + x] < 0) open++;
      const d = Math.hypot(dx, dy) - open * 0.18;
      if (d < bd) { bd = d; best = [x + 0.5, y + 0.5]; }
    }
    return best;
  };
  const seen = new Set();
  const tryAddRoute = (aId, bId, sA, sB) => {
    const key = Math.min(aId, bId) + ',' + Math.max(aId, bId);
    if (seen.has(key)) return false;
    seen.add(key);
    const dist = Math.hypot(sB[0] - sA[0], sB[1] - sA[1]);
    if (dist < 5.5 || dist > Math.max(W, H) * 0.65) return false;
    const dx = sB[0] - sA[0], dz = sB[1] - sA[1];
    const wobBase = ((hash2(aId, bId, 521) - 0.5) * 0.24) * dist;
    const wobs = [wobBase, -wobBase, 0];
    for (const wob of wobs) {
      const cx = (sA[0] + sB[0]) * 0.5 - (dz / dist) * wob;
      const cz = (sA[1] + sB[1]) * 0.5 + (dx / dist) * wob;
      const pts = [];
      let wet = true;
      const steps = Math.max(10, Math.min(28, Math.round(dist * 1.4)));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps, mt = 1 - t;
        const x = mt * mt * sA[0] + 2 * mt * t * cx + t * t * sB[0];
        const z = mt * mt * sA[1] + 2 * mt * t * cz + t * t * sB[1];
        const ix = clamp(Math.floor(x), 0, W - 1), iz = clamp(Math.floor(z), 0, H - 1);
        if (s > 0 && s < steps && provOf[iz * W + ix] >= 0) { wet = false; break; }
        pts.push([x, z]);
      }
      if (wet) {
        const sp = makeArcSpline(pts);
        routes.push({
          spline: sp,
          speed: 0.36 + (routes.length % 4) * 0.07,
          phase: hash2(aId, bId, 547),
        });
        return true;
      }
    }
    return false;
  };

  if (seaLinks && seaLinks.length) {
    for (let i = 0; i < seaLinks.length && routes.length < 12; i++) {
      const [aId, bId] = seaLinks[i];
      const pA = provinces[aId], pB = provinces[bId];
      if (!pA || !pB) continue;
      const sA = portSeaPt(pA), sB = portSeaPt(pB);
      if (!sA || !sB) continue;
      tryAddRoute(aId, bId, sA, sB);
    }
  }

  if (routes.length < 11 && provinces && provinces.length) {
    const caps = new Set();
    if (game && game.countries) {
      for (const c of game.countries) if (c.alive && c.capital != null) caps.add(c.capital);
    }
    const coastal = [];
    for (const p of provinces) {
      const sp = portSeaPt(p);
      if (!sp) continue;
      const score = (caps.has(p.id) ? 1000 : 0) + ((p.pop && p.pop.total) || 0) * 1e-4;
      coastal.push({ id: p.id, sp, score });
    }
    coastal.sort((a, b) => b.score - a.score);
    const topPorts = coastal.slice(0, 36);
    const usedPort = new Map();
    for (let i = 0; i < topPorts.length && routes.length < 12; i++) {
      const a = topPorts[i];
      if ((usedPort.get(a.id) || 0) >= 2) continue;
      for (let j = i + 1; j < topPorts.length && routes.length < 12; j++) {
        const b = topPorts[j];
        if ((usedPort.get(b.id) || 0) >= 2) continue;
        const d = Math.hypot(b.sp[0] - a.sp[0], b.sp[1] - a.sp[1]);
        if (d < 8.0 || d > Math.max(W, H) * 0.45) continue;
        if (tryAddRoute(a.id, b.id, a.sp, b.sp)) {
          usedPort.set(a.id, (usedPort.get(a.id) || 0) + 1);
          usedPort.set(b.id, (usedPort.get(b.id) || 0) + 1);
          break;
        }
      }
    }
  }
  return routes;
}
