'use strict';
// Handcrafted procedural 3D miniature world models, river-valley carving, bridges,
// multi-species forests, Victorian cities/factories/ports, and moving trains & steamships.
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
        const r = Math.max(0.45, ((a[2] || 0.1) + ((b[2] || 0.1) - (a[2] || 0.1)) * t) * 2.6);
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
          const rw = ((c[2] || 0.12) + (d[2] || 0.12)) * 0.5;
          bridges.push({ x: hit.x, z: hit.z, yaw: hit.yaw, span: clamp(rw * 4.4, 0.58, 1.35), edgeIdx: ei });
        }
      }
    }
  }
  return bridges;
}

// ------------------------------------------------------------------ Multi-Species 3D Forest Archetypes
// Conifer / Alpine Spruce 3-tree cluster with visible dark-brown trunks & 3-tiered 6-sided boughs.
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
  const addCone = (ox, oz, y0, y1, r, segs, rgb, aoBot, aoTop) => {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const cm = Math.cos((a0 + a1) * 0.5), sm = Math.sin((a0 + a1) * 0.5);
      const n = [cm * 0.84, 0.54, sm * 0.84];
      pushTri([ox + c0 * r, y0, oz + s0 * r], [ox + c1 * r, y0, oz + s1 * r], [ox, y1, oz], n, rgb, 1.0, aoBot, aoBot, aoTop);
    }
  };
  const BARK = [0.34, 0.22, 0.13];
  const F_DARK = [0.40, 0.52, 0.40];
  const F_MID = [0.49, 0.63, 0.47];
  const F_TOP = [0.58, 0.74, 0.54];
  const trees = [
    { ox: 0.00, oz: 0.00, h: 1.05, r: 0.34 },
    { ox: 0.36, oz: 0.18, h: 0.84, r: 0.29 },
    { ox: -0.30, oz: 0.24, h: 0.76, r: 0.27 },
    { ox: -0.24, oz: -0.30, h: 0.88, r: 0.30 },
    { ox: 0.28, oz: -0.26, h: 0.68, r: 0.25 },
  ];
  for (const tr of trees) {
    addCyl(tr.ox, tr.oz, -0.10, tr.h * 0.26, tr.r * 0.20, tr.r * 0.14, 5, BARK, 0.0, 0.40, 0.72);
    addCone(tr.ox, tr.oz, tr.h * 0.18, tr.h * 0.62, tr.r * 1.04, 6, F_DARK, 0.38, 0.85);
    addCone(tr.ox, tr.oz, tr.h * 0.42, tr.h * 0.82, tr.r * 0.82, 6, F_MID, 0.58, 0.96);
    addCone(tr.ox, tr.oz, tr.h * 0.64, tr.h * 1.02, tr.r * 0.56, 6, F_TOP, 0.74, 1.08);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  g.setAttribute('aPartColor', new THREE.Float32BufferAttribute(pcol, 3));
  g.setAttribute('aPartMat', new THREE.Float32BufferAttribute(pmat, 2));
  return g;
}

// Temperate Broadleaf / Oak 5-tree grove with dark bark trunks & sculpted rounded multi-lobe crowns.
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
      pushTri(b0, b1, t1, [cm, 0.2, sm], rgb, 0.0, 0.42, 0.42, 0.72);
      pushTri(b0, t1, t0, [cm, 0.2, sm], rgb, 0.0, 0.42, 0.72, 0.72);
    }
  };
  // Low-poly sculpted organic foliage puff (7-sided bipyramid-belt sphere)
  const addCanopy = (cx, cy, cz, rx, ry, rz, rgb) => {
    const segs = 7;
    const rings = [
      { y: -ry, r: 0.001, ao: 0.35 },
      { y: -ry * 0.42, r: 0.86, ao: 0.56 },
      { y: ry * 0.34, r: 0.94, ao: 0.92 },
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
  const BARK = [0.36, 0.24, 0.14];
  const L1 = [0.46, 0.60, 0.38];
  const L2 = [0.55, 0.69, 0.43];
  const trees = [
    { ox: 0.00, oz: 0.00, h: 0.92, r: 0.38 },
    { ox: 0.38, oz: 0.16, h: 0.76, r: 0.32 },
    { ox: -0.30, oz: 0.28, h: 0.68, r: 0.30 },
    { ox: -0.26, oz: -0.28, h: 0.80, r: 0.33 },
    { ox: 0.26, oz: -0.30, h: 0.66, r: 0.28 },
  ];
  for (const tr of trees) {
    addCyl(tr.ox, tr.oz, -0.10, tr.h * 0.44, tr.r * 0.22, tr.r * 0.15, 5, BARK);
    addCanopy(tr.ox, tr.h * 0.62, tr.oz, tr.r, tr.r * 0.76, tr.r, L1);
    addCanopy(tr.ox + tr.r * 0.26, tr.h * 0.70, tr.oz - tr.r * 0.16, tr.r * 0.68, tr.r * 0.56, tr.r * 0.68, L2);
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

  const xform = v => {
    const c = Math.cos(curRot), s = Math.sin(curRot);
    const x = v[0] * curScale, y = v[1] * curScale, z = v[2] * curScale;
    return [curOff[0] + x * c - z * s, curOff[1] + y, curOff[2] + x * s + z * c];
  };
  const rNorm = n => {
    const c = Math.cos(curRot), s = Math.sin(curRot);
    const nl = Math.hypot(n[0], n[1], n[2]) || 1;
    const nx = n[0] / nl, ny = n[1] / nl, nz = n[2] / nl;
    return [nx * c - nz * s, ny, nx * s + nz * c];
  };
  const pushTri = (a, b, c, n, rgb, m, aoA, aoB, aoC) => {
    const pa = xform(a), pb = xform(b), pc = xform(c), rn = rNorm(n);
    pos.push(...pa, ...pb, ...pc);
    norm.push(...rn, ...rn, ...rn);
    col.push(...rgb, ...rgb, ...rgb);
    mat.push(m[0], m[1], aoA, m[0], m[1], aoB, m[0], m[1], aoC);
    if (batched) anchor.push(...curAnchor, ...curAnchor, ...curAnchor);
  };
  const quad = (a, b, c, d, n, rgb, m, ao0, ao1, ao2, ao3) => {
    pushTri(a, b, c, n, rgb, m, ao0, ao1, ao2);
    pushTri(a, c, d, n, rgb, m, ao0, ao2, ao3);
  };
  const addBox = (ox, oy, oz, sx, sy, sz, rgb, m, aoBot, aoTop) => {
    const hx = sx * 0.5, hz = sz * 0.5;
    const ab = aoBot == null ? 0.45 : aoBot, at = aoTop == null ? 1.0 : aoTop;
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
    quad(fl, fr, rr, rl, [0, hz / sl, sy / sl], rgb, m, 0.78, 0.78, 1.05, 1.05);
    quad(br, bl, rl, rr, [0, hz / sl, -sy / sl], rgb, m, 0.78, 0.78, 1.05, 1.05);
    pushTri(fr, br, rr, [1, 0, 0], wallRgb || rgb, [0, 0], 0.82, 0.82, 0.96);
    pushTri(bl, fl, rl, [-1, 0, 0], wallRgb || rgb, [0, 0], 0.82, 0.82, 0.96);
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
      pushTri(b0, b1, t1, sn, rgb, m, 0.45, 0.45, 0.98);
      pushTri(b0, t1, t0, sn, rgb, m, 0.45, 0.98, 0.98);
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
      const ao0 = clamp(0.55 + y0 * 0.45, 0.25, 1.05), ao1 = clamp(0.55 + y1 * 0.45, 0.25, 1.05);
      pushTri(b0, f0, f1, [xm, ym, 0], rgb, m, ao0, ao0, ao1);
      pushTri(b0, f1, b1, [xm, ym, 0], rgb, m, ao0, ao1, ao1);
      pushTri(cF, f0, f1, [0, 0, 1], rgb, m, 0.85, ao0, ao1);
      pushTri(cB, b1, b0, [0, 0, -1], rgb, m, 0.75, ao1, ao0);
    }
  };
  const addDome = (ox, oy, oz, r, h, segs, rgb, m) => {
    const rings = [
      { y: 0, r: 1.0, ao: 0.75 },
      { y: 0.46, r: 0.86, ao: 0.92 },
      { y: 0.82, r: 0.50, ao: 1.02 },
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

  return {
    setPose(ax, ay, az, rot, scale, offX, offY, offZ) {
      curAnchor = [ax, ay, az];
      curRot = rot || 0;
      curScale = scale == null ? 1 : scale;
      curOff = [offX || 0, offY || 0, offZ || 0];
    },
    pushTri, quad, addBox, addGableRoof, addCylY, addCylZ, addDome,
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

// ------------------------------------------------------------------ Handcrafted Architectural Landmarks
const M3D_PAL = {
  LIMESTONE: [0.91, 0.87, 0.77],
  SANDSTONE: [0.83, 0.74, 0.58],
  PLASTER:   [0.88, 0.82, 0.71],
  BRICK:     [0.64, 0.30, 0.23],
  TERRACOTTA:[0.70, 0.33, 0.22],
  SLATE:     [0.32, 0.36, 0.42],
  COPPER:    [0.34, 0.59, 0.51], // verdigris patinated dome
  GOLD:      [0.84, 0.67, 0.28],
  IRON:      [0.20, 0.21, 0.23],
  TIMBER:    [0.42, 0.29, 0.18],
  COBBLES:   [0.62, 0.58, 0.50],
  WIN_WARM:  [0.95, 0.76, 0.38],
  WIN_DARK:  [0.22, 0.27, 0.33],
  RED_BAND:  [0.76, 0.20, 0.17],
  WHITE:     [0.95, 0.93, 0.89],
};

// Grand Classical Capitol / Parliament Hall with colonnade portico & patinated copper/gold dome.
function stampCapitol(B, ax, ay, az, rot, sc, gilded) {
  B.setPose(ax, ay, az, rot, sc);
  const M_STONE = [0.04, 0.0], M_WIN = [0.15, 0.65], M_METAL = [0.85, 0.0];
  // Deep foundation plinth so it never floats on slopes + grand cobblestone terrace
  B.addBox(0, -0.26, 0, 1.38, 0.36, 0.92, M3D_PAL.COBBLES, M_STONE, 0.35, 0.88);
  // Main classical wings
  B.addBox(0, 0.10, 0, 1.18, 0.36, 0.64, M3D_PAL.LIMESTONE, M_STONE, 0.58, 0.98);
  // Warm window bands along front & back facades
  B.addBox(0, 0.22, 0.325, 1.04, 0.11, 0.02, M3D_PAL.WIN_WARM, M_WIN, 0.9, 1.0);
  B.addBox(0, 0.22, -0.325, 1.04, 0.11, 0.02, M3D_PAL.WIN_WARM, M_WIN, 0.9, 1.0);
  // Wing pitched slate roofs
  B.addGableRoof(-0.36, 0.46, 0, 0.46, 0.14, 0.68, M3D_PAL.SLATE, M3D_PAL.LIMESTONE, [0.18, 0.0]);
  B.addGableRoof(0.36, 0.46, 0, 0.46, 0.14, 0.68, M3D_PAL.SLATE, M3D_PAL.LIMESTONE, [0.18, 0.0]);
  // Central classical portico & pediment
  B.addBox(0, 0.10, 0.37, 0.44, 0.38, 0.14, M3D_PAL.LIMESTONE, M_STONE, 0.65, 1.0);
  B.addGableRoof(0, 0.48, 0.38, 0.48, 0.14, 0.18, M3D_PAL.LIMESTONE, M3D_PAL.LIMESTONE, M_STONE);
  // Rotunda drum + grand patinated copper (or gilded) dome + spire lantern
  B.addCylY(0, 0.44, 0, 0.26, 0.25, 0.26, 12, M3D_PAL.LIMESTONE, M_STONE);
  B.addDome(0, 0.70, 0, 0.25, 0.30, 12, gilded ? M3D_PAL.GOLD : M3D_PAL.COPPER, M_METAL);
  B.addCylY(0, 0.98, 0, 0.055, 0.045, 0.14, 8, M3D_PAL.LIMESTONE, M_STONE);
  B.addCylY(0, 1.12, 0, 0.04, 0.005, 0.16, 6, M3D_PAL.GOLD, M_METAL);
}

// Multi-story European townhouse / civic block with distinct walls, glowing windows, roof & chimney.
function stampTownhouse(B, ax, ay, az, rot, sc, variant) {
  B.setPose(ax, ay, az, rot, sc);
  const M_STONE = [0.03, 0.0], M_WIN = [0.12, 0.55], M_ROOF = [0.08, 0.0];
  const wall = variant % 3 === 0 ? M3D_PAL.PLASTER : (variant % 3 === 1 ? M3D_PAL.SANDSTONE : M3D_PAL.LIMESTONE);
  const roof = variant % 2 === 0 ? M3D_PAL.TERRACOTTA : M3D_PAL.SLATE;
  const w = 0.52 + (variant % 3) * 0.08;
  const d = 0.36 + ((variant + 1) % 2) * 0.08;
  const h = 0.36 + (variant % 4) * 0.10;
  // Grounded stone foundation skirt
  B.addBox(0, -0.22, 0, w * 1.04, 0.26, d * 1.04, M3D_PAL.COBBLES, M_STONE, 0.35, 0.78);
  // Building facade
  B.addBox(0, 0.04, 0, w, h, d, wall, M_STONE, 0.58, 0.98);
  // Lit upper & lower window strips
  B.addBox(0, 0.04 + h * 0.58, d * 0.505, w * 0.78, h * 0.20, 0.015, M3D_PAL.WIN_WARM, M_WIN, 0.9, 1.0);
  B.addBox(0, 0.04 + h * 0.58, -d * 0.505, w * 0.78, h * 0.20, 0.015, M3D_PAL.WIN_DARK, M_STONE, 0.8, 0.95);
  // Contrasting pitched gable roof + tiny brick chimney
  B.addGableRoof(0, 0.04 + h, 0, w * 1.06, 0.20, d * 1.08, roof, wall, M_ROOF);
  B.addBox(w * 0.24, 0.04 + h + 0.08, d * 0.18, 0.075, 0.22, 0.075, M3D_PAL.BRICK, M_STONE, 0.75, 1.0);
}

// Victorian red-brick industrial factory with sawtooth roof bays & tall smoking chimney.
function stampFactory(B, ax, ay, az, rot, sc, emitters) {
  B.setPose(ax, ay, az, rot, sc);
  const M_BRICK = [0.04, 0.0], M_IRON = [0.55, 0.0], M_WIN = [0.15, 0.72];
  B.addBox(0, -0.22, 0, 0.92, 0.26, 0.64, M3D_PAL.COBBLES, M_BRICK, 0.35, 0.8);
  // Main brick mill hall
  B.addBox(-0.08, 0.04, 0, 0.68, 0.34, 0.52, M3D_PAL.BRICK, M_BRICK, 0.55, 0.96);
  // Warm glowing factory clerestory windows
  B.addBox(-0.08, 0.16, 0.265, 0.56, 0.12, 0.015, M3D_PAL.WIN_WARM, M_WIN, 0.9, 1.0);
  // Sawtooth triple industrial roof bays
  for (const bx of [-0.29, -0.08, 0.13]) {
    B.addGableRoof(bx, 0.38, 0, 0.21, 0.15, 0.54, M3D_PAL.SLATE, M3D_PAL.BRICK, M_IRON);
  }
  // Tall tapered brick smokestack with iron crown ring
  const sx = 0.34, sz = -0.14;
  B.addBox(sx, 0.04, sz, 0.16, 0.22, 0.16, M3D_PAL.BRICK, M_BRICK, 0.55, 0.92);
  B.addCylY(sx, 0.26, sz, 0.072, 0.046, 0.84, 8, M3D_PAL.BRICK, M_BRICK);
  B.addCylY(sx, 1.06, sz, 0.055, 0.055, 0.06, 8, M3D_PAL.IRON, M_IRON);
  if (emitters) {
    const c = Math.cos(rot), s = Math.sin(rot);
    const wx = ax + (sx * c - sz * s) * sc;
    const wz = az + (sx * s + sz * c) * sc;
    emitters.push({ x: wx, y: ay, z: wz, lift: 1.14 * sc, size: 0.22 * sc, tint: 0.28 });
  }
}

// Coastal harbor jetty pier, cargo warehouse & red-and-white striped lighthouse with glowing lantern.
function stampHarbor(B, ax, ay, az, seaYaw, sc) {
  B.setPose(ax, ay, az, seaYaw, sc);
  const M_STONE = [0.05, 0.0], M_WOOD = [0.04, 0.0], M_BEACON = [0.20, 0.95];
  // Timber/stone jetty extending toward the sea (+X local)
  B.addBox(0.55, -0.18, 0, 1.25, 0.24, 0.26, M3D_PAL.TIMBER, M_WOOD, 0.4, 0.92);
  // Waterfront cargo warehouse
  B.addBox(0.10, -0.14, -0.26, 0.44, 0.28, 0.26, M3D_PAL.BRICK, M_STONE, 0.5, 0.95);
  B.addGableRoof(0.10, 0.14, -0.26, 0.48, 0.12, 0.30, M3D_PAL.SLATE, M3D_PAL.BRICK, M_STONE);
  // Striped coastal lighthouse at end of jetty
  const lx = 1.05, lz = 0.0;
  B.addCylY(lx, -0.16, lz, 0.18, 0.16, 0.22, 10, M3D_PAL.COBBLES, M_STONE);
  B.addCylY(lx, 0.06, lz, 0.13, 0.11, 0.20, 10, M3D_PAL.WHITE, M_STONE);
  B.addCylY(lx, 0.26, lz, 0.11, 0.095, 0.18, 10, M3D_PAL.RED_BAND, M_STONE);
  B.addCylY(lx, 0.44, lz, 0.095, 0.08, 0.18, 10, M3D_PAL.WHITE, M_STONE);
  B.addCylY(lx, 0.62, lz, 0.085, 0.085, 0.12, 10, M3D_PAL.WIN_WARM, M_BEACON);
  B.addDome(lx, 0.74, lz, 0.095, 0.09, 10, M3D_PAL.RED_BAND, M_STONE);
}

// Whitewashed rural windmill with 4 angled wooden sails.
function stampWindmill(B, ax, ay, az, rot, sc) {
  B.setPose(ax, ay, az, rot, sc);
  const M_STONE = [0.03, 0.0], M_WOOD = [0.04, 0.0];
  B.addCylY(0, -0.18, 0, 0.22, 0.12, 0.78, 8, M3D_PAL.WHITE, M_STONE);
  B.addDome(0, 0.60, 0, 0.13, 0.12, 8, M3D_PAL.TERRACOTTA, M_STONE);
  // 4 sails mounted on the front face
  B.addBox(0, 0.56, 0.15, 0.64, 0.06, 0.03, M3D_PAL.TIMBER, M_WOOD, 0.85, 1.0);
  B.addBox(0, 0.56, 0.15, 0.06, 0.64, 0.03, M3D_PAL.TIMBER, M_WOOD, 0.85, 1.0);
}

// Modeled 3D river crossing: dark iron truss railway bridge OR warm stone arched road bridge.
function stampBridge(B, ax, ay, az, yaw, span, isRail) {
  B.setPose(ax, ay, az, yaw, 1.0);
  const M_STONE = [0.05, 0.0], M_IRON = [0.72, 0.0];
  const half = span * 0.5;
  const w = isRail ? 0.34 : 0.30;
  // Twin stone river-bank abutments + central masonry pier anchored into the riverbed
  B.addBox(-half * 0.88, -0.34, 0, 0.24, 0.44, w * 1.32, M3D_PAL.COBBLES, M_STONE, 0.35, 0.9);
  B.addBox(half * 0.88, -0.34, 0, 0.24, 0.44, w * 1.32, M3D_PAL.COBBLES, M_STONE, 0.35, 0.9);
  B.addBox(0, -0.38, 0, 0.16, 0.46, w * 1.18, M3D_PAL.COBBLES, M_STONE, 0.30, 0.88);
  // Raised deck spanning cleanly over the modeled river water
  B.addBox(0, 0.08, 0, span * 1.08, 0.08, w, isRail ? M3D_PAL.IRON : M3D_PAL.SANDSTONE, isRail ? M_IRON : M_STONE, 0.68, 1.0);
  if (isRail) {
    // Riveted dark-iron side truss girders & top crossbeams
    for (const side of [-1, 1]) {
      const sz = side * (w * 0.48);
      B.addBox(0, 0.30, sz, span * 0.92, 0.045, 0.04, M3D_PAL.IRON, M_IRON, 0.85, 1.0);
      for (let k = -2; k <= 2; k++) {
        B.addBox((k / 2.4) * half, 0.14, sz, 0.04, 0.20, 0.04, M3D_PAL.IRON, M_IRON, 0.72, 1.0);
      }
    }
    for (const kx of [-0.55, 0, 0.55]) {
      B.addBox(kx * half, 0.31, 0, 0.04, 0.035, w, M3D_PAL.IRON, M_IRON, 0.85, 1.0);
    }
  } else {
    // Warm limestone road bridge side parapets
    B.addBox(0, 0.15, w * 0.46, span * 1.04, 0.08, 0.045, M3D_PAL.LIMESTONE, M_STONE, 0.78, 1.0);
    B.addBox(0, 0.15, -w * 0.46, span * 1.04, 0.08, 0.045, M3D_PAL.LIMESTONE, M_STONE, 0.78, 1.0);
  }
}

// ------------------------------------------------------------------ Moving 3D Steam Trains & Ocean Steamships
// Victorian Steam Locomotive (+Z = forward travel direction, centered at local origin).
function buildLocomotiveGeometry() {
  const B = createWorldModelBuilder(false);
  B.setPose(0, 0, 0, 0, 1.0);
  const M_IRON = [0.65, 0.0], M_BRASS = [0.92, 0.0], M_RED = [0.22, 0.0], M_GLOW = [0.15, 0.90];
  // Chassis frame & red drive wheels
  B.addBox(0, 0.05, 0.0, 0.34, 0.08, 1.08, M3D_PAL.IRON, M_IRON, 0.4, 0.85);
  for (const wz of [-0.30, 0.0, 0.30]) {
    B.addBox(-0.18, 0.01, wz, 0.05, 0.14, 0.14, M3D_PAL.RED_BAND, M_RED, 0.4, 0.95);
    B.addBox(0.18, 0.01, wz, 0.05, 0.14, 0.14, M3D_PAL.RED_BAND, M_RED, 0.4, 0.95);
  }
  // Cowcatcher plow at front (+Z)
  B.addBox(0, 0.04, 0.58, 0.32, 0.10, 0.12, M3D_PAL.RED_BAND, M_RED, 0.5, 0.95);
  // Cylindrical dark-iron boiler + gleaming brass bands + brass steam dome
  B.addCylZ(0, 0.24, 0.14, 0.72, 0.145, 0.145, 10, M3D_PAL.IRON, M_IRON);
  B.addCylZ(0, 0.24, 0.32, 0.05, 0.156, 0.156, 10, M3D_PAL.GOLD, M_BRASS);
  B.addCylZ(0, 0.24, -0.02, 0.05, 0.156, 0.156, 10, M3D_PAL.GOLD, M_BRASS);
  B.addDome(0, 0.36, 0.08, 0.085, 0.11, 8, M3D_PAL.GOLD, M_BRASS);
  // Tall flared Victorian smokestack + glowing brass headlamp
  B.addCylY(0, 0.35, 0.38, 0.055, 0.075, 0.26, 8, M3D_PAL.IRON, M_IRON);
  B.addCylY(0, 0.59, 0.38, 0.082, 0.075, 0.04, 8, M3D_PAL.GOLD, M_BRASS);
  B.addCylZ(0, 0.28, 0.51, 0.05, 0.055, 0.055, 8, M3D_PAL.WIN_WARM, M_GLOW);
  // Engineer's cab at rear (-Z) with warm glowing firebox window
  B.addBox(0, 0.13, -0.34, 0.36, 0.34, 0.34, [0.18, 0.34, 0.24], [0.22, 0.0], 0.55, 0.98);
  B.addBox(0, 0.26, -0.34, 0.38, 0.11, 0.18, M3D_PAL.WIN_WARM, M_GLOW, 0.9, 1.0);
  B.addBox(0, 0.47, -0.34, 0.42, 0.05, 0.40, M3D_PAL.IRON, M_IRON, 0.85, 1.05);
  return B.toGeometry(true);
}

// Pullman-style Mahogany Passenger / Freight Railcar (+Z = travel direction).
function buildRailCarGeometry() {
  const B = createWorldModelBuilder(false);
  B.setPose(0, 0, 0, 0, 1.0);
  const M_WOOD = [0.12, 0.0], M_IRON = [0.55, 0.0], M_GLOW = [0.15, 0.72];
  B.addBox(0, 0.05, 0, 0.32, 0.07, 0.92, M3D_PAL.IRON, M_IRON, 0.4, 0.82);
  // Warm mahogany carriage body
  B.addBox(0, 0.12, 0, 0.34, 0.28, 0.86, [0.48, 0.18, 0.14], M_WOOD, 0.55, 0.98);
  // Warm glowing side passenger windows
  B.addBox(0, 0.23, 0, 0.355, 0.10, 0.68, M3D_PAL.WIN_WARM, M_GLOW, 0.9, 1.0);
  // Clerestory arched carriage roof
  B.addBox(0, 0.40, 0, 0.38, 0.045, 0.90, M3D_PAL.SLATE, M_IRON, 0.85, 1.02);
  B.addBox(0, 0.445, 0, 0.22, 0.04, 0.76, M3D_PAL.COBBLES, M_WOOD, 0.9, 1.05);
  return B.toGeometry(true);
}

// Victorian Ocean Steamship / Merchant Freighter (+Z = bow/forward direction).
function buildSteamshipGeometry() {
  const B = createWorldModelBuilder(false);
  B.setPose(0, 0, 0, 0, 1.0);
  const M_HULL = [0.22, 0.0], M_WHITE = [0.06, 0.0], M_IRON = [0.45, 0.0], M_FOAM = [0.05, 0.08];
  // Delicate twin V-wake foam streaks trailing gracefully from the stern
  const wakeCol = [0.54, 0.76, 0.82];
  B.quad([-0.14, 0.01, -0.52], [-0.07, 0.01, -0.52], [-0.26, 0.01, -1.45], [-0.36, 0.01, -1.45], [0, 1, 0], wakeCol, M_FOAM, 0.85, 0.85, 0.45, 0.45);
  B.quad([0.07, 0.01, -0.52], [0.14, 0.01, -0.52], [0.36, 0.01, -1.45], [0.26, 0.01, -1.45], [0, 1, 0], wakeCol, M_FOAM, 0.85, 0.85, 0.45, 0.45);
  // Rust-red waterline & dark steel hull
  B.addBox(0, 0.0, 0.0, 0.34, 0.07, 1.05, M3D_PAL.RED_BAND, M_HULL, 0.45, 0.85);
  B.addBox(0, 0.07, 0.02, 0.36, 0.14, 1.12, [0.16, 0.20, 0.25], M_HULL, 0.55, 0.96);
  // Pointed bow prow (+Z)
  B.pushTri([-0.18, 0.21, 0.58], [0.18, 0.21, 0.58], [0.0, 0.23, 0.92], [0, 1, 0], M3D_PAL.TIMBER, M_WHITE, 0.85, 0.85, 1.0);
  B.pushTri([-0.18, 0.02, 0.58], [0.0, 0.02, 0.88], [0.0, 0.23, 0.92], [-0.8, 0.2, 0.5], [0.16, 0.20, 0.25], M_HULL, 0.4, 0.5, 0.95);
  B.pushTri([-0.18, 0.02, 0.58], [0.0, 0.23, 0.92], [-0.18, 0.21, 0.58], [-0.8, 0.2, 0.5], [0.16, 0.20, 0.25], M_HULL, 0.4, 0.95, 0.95);
  B.pushTri([0.18, 0.02, 0.58], [0.0, 0.23, 0.92], [0.0, 0.02, 0.88], [0.8, 0.2, 0.5], [0.16, 0.20, 0.25], M_HULL, 0.4, 0.95, 0.5);
  B.pushTri([0.18, 0.02, 0.58], [0.18, 0.21, 0.58], [0.0, 0.23, 0.92], [0.8, 0.2, 0.5], [0.16, 0.20, 0.25], M_HULL, 0.4, 0.95, 0.95);
  // White bridge superstructure & cabins
  B.addBox(0, 0.21, -0.02, 0.28, 0.16, 0.58, M3D_PAL.WHITE, M_WHITE, 0.72, 1.02);
  B.addBox(0, 0.37, 0.10, 0.26, 0.10, 0.18, M3D_PAL.WHITE, M_WHITE, 0.85, 1.05);
  // Twin ochre-and-black banded Victorian steamship funnels
  for (const fz of [0.02, -0.18]) {
    B.addCylY(0, 0.37, fz, 0.068, 0.064, 0.26, 10, [0.82, 0.54, 0.22], M_HULL);
    B.addCylY(0, 0.63, fz, 0.066, 0.066, 0.08, 10, M3D_PAL.IRON, M_IRON);
  }
  // Fore & aft masts
  B.addCylY(0, 0.21, 0.44, 0.022, 0.012, 0.52, 6, M3D_PAL.TIMBER, M_WHITE);
  B.addCylY(0, 0.21, -0.44, 0.022, 0.012, 0.46, 6, M3D_PAL.TIMBER, M_WHITE);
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
  // Yaw so local +Z points along (dx, dz): x' = -z*sin(yaw) -> sin(yaw) = -dx/len? Check MAP3D_TRAFFIC_VERT:
  // rp.x = lp.x*c - lp.z*s, rp.z = lp.x*s + lp.z*c. For lp=(0,0,1), rp=(-s, 0, c).
  // So -sin(yaw) = dx/len, cos(yaw) = dz/len => yaw = atan2(-dx, dz)!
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
  // Score edges so trains strongly favor capital & industrial railway trunks.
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
    // Walk forward up to 4 connected hops to build a long scenic rail corridor.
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
        speed: 0.72 + (routes.length % 5) * 0.11,
        phase: hash2(startIdx, routes.length, 419),
      });
    }
  }
  return routes;
}

// Trace smooth ocean shipping routes between coastal ports across open water tiles.
function buildShipRoutes(world, game) {
  const { W, H, provOf, provinces, seaLinks } = world;
  const routes = [];
  // Find nearest sea tile adjacent to a coastal province center (pushed 1 tile out into open water).
  const portSeaPt = p => {
    let best = null, bd = 1e9;
    const r = 4;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const x = clamp(p.lx + dx, 0, W - 1), y = clamp(p.ly + dy, 0, H - 1);
      if (provOf[y * W + x] >= 0) continue;
      const d = Math.hypot(dx, dy);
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
    if (dist < 4.5 || dist > Math.max(W, H) * 0.65) return false;
    const dx = sB[0] - sA[0], dz = sB[1] - sA[1];
    // Try gentle arc both sides to clear headlands while staying strictly over water.
    const wobBase = ((hash2(aId, bId, 521) - 0.5) * 0.24) * dist;
    const wobs = [wobBase, -wobBase, 0];
    for (const wob of wobs) {
      const cx = (sA[0] + sB[0]) * 0.5 - (dz / dist) * wob;
      const cz = (sA[1] + sB[1]) * 0.5 + (dx / dist) * wob;
      const pts = [];
      let wet = true;
      const steps = Math.max(8, Math.min(24, Math.round(dist * 1.25)));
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
          speed: 0.42 + (routes.length % 4) * 0.08,
          phase: hash2(aId, bId, 547),
        });
        return true;
      }
    }
    return false;
  };

  if (seaLinks && seaLinks.length) {
    for (let i = 0; i < seaLinks.length && routes.length < 14; i++) {
      const [aId, bId] = seaLinks[i];
      const pA = provinces[aId], pB = provinces[bId];
      if (!pA || !pB) continue;
      const sA = portSeaPt(pA), sB = portSeaPt(pB);
      if (!sA || !sB) continue;
      tryAddRoute(aId, bId, sA, sB);
    }
  }

  // Supplement with coastal-to-coastal open-ocean trade lanes so busy seas have 10-14 steamships.
  if (routes.length < 12 && provinces && provinces.length) {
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
    for (let i = 0; i < topPorts.length && routes.length < 13; i++) {
      const a = topPorts[i];
      if ((usedPort.get(a.id) || 0) >= 2) continue;
      for (let j = i + 1; j < topPorts.length && routes.length < 13; j++) {
        const b = topPorts[j];
        if ((usedPort.get(b.id) || 0) >= 2) continue;
        const d = Math.hypot(b.sp[0] - a.sp[0], b.sp[1] - a.sp[1]);
        if (d < 7.5 || d > Math.max(W, H) * 0.45) continue;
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
