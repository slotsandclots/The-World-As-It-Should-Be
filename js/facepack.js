'use strict';
// The face pack: modular painted faces for every character, built in the browser from the painted heads of
// the "historical" pack (assets/portraits/historical/heads). Nothing here is decoration drawn at random:
//
// - Every base head is painted at eight ages (2, 6, 10, 14, grown, 45, 60 and 75: m1_age06.webp and so on),
//   the same person each time. A child is a painted child, not a reshaped adult, and the old are painted
//   old; a character is drawn from the painting nearest its age and grows through them.
// - The face is put together from parts of those heads (the skull and jaw of one, the eyes and brows of
//   another, a nose, a mouth), each part chosen by a gene and taken from the painting of the character's
//   age, then reshaped a little by more genes (jaw width, chin, cheekbones, nose length and width, eye size
//   and spacing, brow height, mouth, lips, ears, crown). Where each feature sits on each painting is
//   measured (tools/facepack-anchors.py), so a part lands where it belongs on any head at any age.
// - The genes come from the character's parents (houses.js, faceGenesFor / inheritFaceGenes): a child takes
//   each part from its father or its mother and has their proportions in between, so families look alike.
//   A character with no recorded parents has genes drawn from its own look seed.
// - The skin is repainted to the tone of the character's people, the eyes to an inherited colour that the
//   people makes darker or lighter, and the hair's texture (straight to tightly coiled) is inherited too.
// - Hair, beards and children's clothes are painted layers in the fashion of the years the character grew
//   up in, tinted to the character's hair and fitted to its skull and jaw; men whose genes carry it lose
//   their hair as they age. Where no painted layer exists (tightly coiled hair, a head with no painted
//   ages) the older strand-by-strand painter and reshaping below stand in.
//
// Browser only (canvas); the simulation never loads it. portrait.js calls FACEPACK.paintHead and
// FACEPACK.paintHair while compositing a portrait, and falls back to the plain painted layers if it is absent.

const FACEPACK = (function () {
  const W = 270, H = 360;
  const HIST = 'assets/portraits/historical';
  const ANCH = typeof FACEPACK_ANCHORS !== 'undefined' ? FACEPACK_ANCHORS : {};
  const LAYERS = typeof FACEPACK_LAYERS !== 'undefined' ? FACEPACK_LAYERS : { hair: [], beards: [], outfits: [] };
  // The base heads (grown adults), by sex; their painted ages are <id>_age02 ... <id>_age75.
  const SRC = { male: [], female: [] };
  for (const id of Object.keys(ANCH)) if (id.indexOf('_') < 0) SRC[id[0] === 'f' ? 'female' : 'male'].push(id);
  // [a character younger than this, is drawn from the painting with this suffix]
  const STAGES = [[4, '_age02'], [8, '_age06'], [12, '_age10'], [17, '_age14'], [38, ''], [53, '_age45'], [68, '_age60'], [999, '_age75']];
  // The painting of head `id` nearest to an age: its own stage where it is painted, else the nearest that is.
  function stageOf(id, age) {
    let k = 0;
    while (k < STAGES.length - 1 && age >= STAGES[k][0]) k++;
    for (let d = 0; d < STAGES.length; d++) {
      for (const j of d ? [k + (k < 4 ? d : -d), k + (k < 4 ? -d : d)] : [k]) {
        if (j >= 0 && j < STAGES.length && ANCH[id + STAGES[j][1]]) return { id: id + STAGES[j][1], exact: j === k, k: j };
      }
    }
    return { id, exact: false, k: 4 };
  }
  // Where the features sit on the average grown head: the frame the reshaping terms are written in.
  const CANON = { eL: [146, 109], eR: [192, 110], nose: [182.3, 144], mouth: [176.6, 165], chin: [171.5, 199], jawL: [114.5, 171.5],
    jawR: [190.5, 166], sideL: [97.8, 123], sideR: [196.4, 122.4], brow: [175, 72], crown: 33, headL: 75, headR: 205 };
  const CANON_D = CANON.eR[0] - CANON.eL[0];
  // Parts that can come from another head: feathered ellipses placed from that head's own features
  // ([anchor, dx, dy, rx, ry, feather], sizes for a grown head and scaled by the distance between the eyes).
  const REG = {
    eyes: ['eyes', -1, -6.5, 60, 21, 0.5],
    nose: ['nose', 0.7, -13, 17, 23, 0.55],
    mouth: ['mouth', -3.6, 2.5, 28, 13, 0.55],
  };
  function regionOf(A, part) {
    const [k, dx, dy, rx, ry, f] = REG[part], s = (A.eR[0] - A.eL[0]) / CANON_D;
    const c = k === 'eyes' ? [(A.eL[0] + A.eR[0]) / 2, (A.eL[1] + A.eR[1]) / 2] : A[k];
    return { cx: c[0] + dx * s, cy: c[1] + dy * s, rx: rx * s, ry: ry * s, f, s };
  }

  // id -> { raw: the painting's pixels, skin: its own skin colour at the cheek, A: its anchors }; the last
  // few dozen are kept, the rest read again when a face needs them.
  const maps = new Map();
  const MAPS_MAX = 72;
  const loadingId = new Map();
  let _readCan = null, _blocked = false;

  function smooth(e0, e1, x) { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); }

  // ------------------------------------------------------------------ loading the painted heads

  function loadId(id) {
    if (maps.has(id)) { const m = maps.get(id); maps.delete(id); maps.set(id, m); return Promise.resolve(m); }
    if (loadingId.has(id)) return loadingId.get(id);
    const prom = new Promise(res => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = () => res(null);
      // from the embedded copies (facepack-heads.js) where there are any: a page opened from the disk may
      // not read the pixels of an image file
      img.src = typeof FACEPACK_HEADS !== 'undefined' && FACEPACK_HEADS[id] ? FACEPACK_HEADS[id] : HIST + '/heads/' + id + '.webp';
    }).then(img => {
      loadingId.delete(id);
      if (!img || _blocked) return null;
      if (!_readCan) { _readCan = document.createElement('canvas'); _readCan.width = W; _readCan.height = H; }
      const ctx = _readCan.getContext('2d', { willReadFrequently: true });
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(img, 0, 0, W, H);
      let d;
      try { d = ctx.getImageData(0, 0, W, H).data; } catch (e) { _blocked = true; return null; } // file:// can taint the canvas
      // the head's own skin, measured on the far cheek under the eye
      const A = ANCH[id], s = (A.eR[0] - A.eL[0]) / CANON_D;
      const x0 = Math.round(A.eL[0] + 6 * s), x1 = Math.round(A.eR[0] + 6 * s), y0 = Math.round(A.eR[1] + 11 * s), y1 = Math.round(A.eR[1] + 33 * s);
      let sr = 0, sg = 0, sb = 0, n = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const i = (y * W + x) * 4; if (d[i + 3] < 250) continue; sr += d[i]; sg += d[i + 1]; sb += d[i + 2]; n++;
      }
      const m = { raw: new Uint8ClampedArray(d), skin: [sr / n, sg / n, sb / n], A, id };
      if (maps.size >= MAPS_MAX) maps.delete(maps.keys().next().value);
      maps.set(id, m);
      return m;
    });
    loadingId.set(id, prom);
    return prom;
  }
  // The paintings a face is built from: [skull, eyes, nose, mouth], each at the character's age.
  function idsFor(f) {
    const pool = f.female ? SRC.female : SRC.male;
    if (!pool.length) return null;
    const pick = u => pool[Math.min(pool.length - 1, Math.floor((u || 0) * pool.length))];
    const g = f.g;
    return [stageOf(pick(g.skull), f.age), stageOf(pick(g.eyes), f.age), stageOf(pick(g.nose), f.age), stageOf(pick(g.mouth), f.age)];
  }
  // Read what a face needs (and m1, whose outline the strand painter measures). Resolves true when the
  // face can be painted. With no face given, only checks that the pack is there.
  function load(basePath, f) {
    if (typeof document === 'undefined' || (basePath && basePath !== HIST) || !SRC.male.length || !SRC.female.length) return Promise.resolve(false);
    const ids = f ? idsFor(f).map(s => s.id) : [];
    ids.push('m1');
    return Promise.all(ids.map(loadId)).then(list => list.every(Boolean));
  }
  function ready(f) { if (!f) return maps.has('m1'); const ids = idsFor(f); return !!ids && maps.has('m1') && ids.every(s => maps.has(s.id)); }

  // ------------------------------------------------------------------ genes into a face description

  // Skin at the cheek, from fair (0) to very dark (1): the colour the painted shading is multiplied onto.
  const SKIN_RAMP = [[0, [214, 172, 146]], [0.25, [200, 152, 118]], [0.5, [170, 118, 84]], [0.72, [128, 82, 56]], [1, [82, 50, 34]]];
  function skinRGB(t) {
    for (let i = 1; i < SKIN_RAMP.length; i++) {
      const [t1, c1] = SKIN_RAMP[i], [t0, c0] = SKIN_RAMP[i - 1];
      if (t <= t1) { const k = (t - t0) / (t1 - t0); return c0.map((v, j) => v + (c1[j] - v) * k); }
    }
    return SKIN_RAMP[SKIN_RAMP.length - 1][1].slice();
  }
  // Eye colours from dark brown to pale blue; a dark people pushes the inherited draw to the dark end.
  const EYE_COLS = ['#2a1a10', '#3d2716', '#5a3a1e', '#6b5530', '#5d6a3c', '#4d6b5c', '#4f6f8e', '#7f9cb8'];
  function eyeHex(u, dark) {
    const k = Math.pow(u, 0.6 + dark * 3.2);
    return EYE_COLS[Math.min(EYE_COLS.length - 1, Math.floor(k * EYE_COLS.length))];
  }

  // face: { female, age, g: genes (faceGenes keys, 0..1), tone 0..1 or null, eyeDark 0..1 }
  function specKey(f) {
    const g = f.g, q = v => Math.round(v * 20);
    const ids = idsFor(f);
    // the painting it is drawn from; the year of age too where a head has no painting for the age
    const st = ids ? ids[0].k + (ids[0].exact ? '' : 'a' + (f.age < 16 ? Math.floor(f.age / 2) * 2 : Math.floor(f.age / 6) * 6)) : 'x';
    return [f.female ? 'F' : 'M', st, (f.dress || '') + (f.collar ? 'c' : ''), f.tone == null ? 'n' : q(f.tone), q(f.eyeDark || 0),
      FACE_GENE_KEYS.map(k => q(g[k] || 0)).join('')].join('.');
  }

  // ------------------------------------------------------------------ painting the head

  // A painting's shading as a ratio to its own skin, three per pixel.
  function ratioOf(m) {
    const R = new Float32Array(W * H * 3), d = m.raw, s = m.skin;
    for (let p = 0, i = 0; p < W * H; p++, i += 4) { R[p * 3] = d[i] / s[0]; R[p * 3 + 1] = d[i + 1] / s[1]; R[p * 3 + 2] = d[i + 2] / s[2]; }
    return R;
  }

  const _headCache = new Map();
  function paintHead(f) {
    const ids = idsFor(f);
    if (!ids || !ids.every(s => maps.has(s.id))) return null;
    const key = specKey(f);
    let can = _headCache.get(key);
    if (can) return can;
    can = document.createElement('canvas'); can.width = W; can.height = H;
    const g = f.g;
    const base = maps.get(ids[0].id), A = base.A, S = (A.eR[0] - A.eL[0]) / CANON_D;
    const painted = ids[0].exact;      // this head has a painting for the age: no child's or old reshaping needed
    const R = ratioOf(base), raw = base.raw;
    const Aa = new Uint8ClampedArray(W * H);
    for (let p = 0; p < W * H; p++) Aa[p] = raw[p * 4 + 3];
    let iris = [[A.eL[0], A.eL[1], 4.9 * S], [A.eR[0], A.eR[1], 4.2 * S]];

    // 1. Parts from other heads: each lifted from where it sits on its own painting to where it belongs here.
    for (const [part, k] of [['eyes', 1], ['nose', 2], ['mouth', 3]]) {
      const src = maps.get(ids[k].id);
      if (src === base) continue;
      const E = regionOf(A, part), Es = regionOf(src.A, part), z = Es.s / E.s;
      const sr = src.raw, sk = src.skin;
      for (let y = Math.floor(E.cy - E.ry); y <= E.cy + E.ry; y++) for (let x = Math.floor(E.cx - E.rx); x <= E.cx + E.rx; x++) {
        const d = Math.hypot((x - E.cx) / E.rx, (y - E.cy) / E.ry);
        const m = 1 - smooth(1 - E.f, 1, d);
        if (m <= 0 || x < 0 || y < 0 || x >= W || y >= H) continue;
        const fx = Es.cx + (x - E.cx) * z, fy = Es.cy + (y - E.cy) * z;
        const x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0;
        if (x0 < 0 || y0 < 0 || x0 >= W - 1 || y0 >= H - 1) continue;
        const i00 = (y0 * W + x0) * 4, i10 = i00 + 4, i01 = i00 + W * 4, i11 = i01 + 4;
        if (sr[i00 + 3] < 200 || sr[i11 + 3] < 200) continue;
        const p = y * W + x;
        for (let c = 0; c < 3; c++) {
          const v = (sr[i00 + c] * (1 - ax) * (1 - ay) + sr[i10 + c] * ax * (1 - ay) + sr[i01 + c] * (1 - ax) * ay + sr[i11 + c] * ax * ay) / sk[c];
          R[p * 3 + c] += (v - R[p * 3 + c]) * m;
        }
      }
      if (part === 'eyes') {
        const sA = src.A;
        iris = [[E.cx + (sA.eL[0] - Es.cx) / z, E.cy + (sA.eL[1] - Es.cy) / z, 4.9 * S], [E.cx + (sA.eR[0] - Es.cx) / z, E.cy + (sA.eR[1] - Es.cy) / z, 4.2 * S]];
      }
    }

    // 2. Eye colour: the iris pixels (darker than skin, lighter than the pupil) take the inherited colour.
    const eh = eyeHex(g.eyeCol, f.eyeDark || 0), ec = [parseInt(eh.slice(1, 3), 16), parseInt(eh.slice(3, 5), 16), parseInt(eh.slice(5, 7), 16)];
    const skin0 = skinRGB(f.tone == null ? 0.2 : f.tone);
    for (const [ix, iy, ir] of iris) {
      for (let y = Math.floor(iy - ir - 1); y <= iy + ir + 1; y++) for (let x = Math.floor(ix - ir - 1); x <= ix + ir + 1; x++) {
        const d = Math.hypot(x - ix, y - iy) / ir;
        if (d > 1.05) continue;
        const p = y * W + x;
        const lum = (R[p * 3] * skin0[0] + R[p * 3 + 1] * skin0[1] + R[p * 3 + 2] * skin0[2]) / 3;
        if (lum > 150 || lum < 22) continue;
        const k = (1 - smooth(0.75, 1.05, d)) * 0.75 * (1 - smooth(110, 150, lum));
        const shade = clamp(lum / 85, 0.35, 1.4);
        for (let c = 0; c < 3; c++) R[p * 3 + c] += ((ec[c] * shade) / skin0[c] - R[p * 3 + c]) * k;
      }
    }

    const age = f.age;
    if (!painted) {
      // A head with no painting for this age: the grown head's eyeliner and heavy brows lightened and its
      // skin softened for the young (the reshaping below does the rest).
      if (age < 14) {
        const k = clamp((14 - age) / 6, 0, 1) * 0.8;
        for (let y = 84; y < 122; y++) for (let x = 112; x < 216; x++) {
          const p = y * W + x, l = (R[p * 3] + R[p * 3 + 1] + R[p * 3 + 2]) / 3;
          if (l > 0.55) continue;
          if (iris.some(([ix, iy, ir]) => Math.hypot(x - ix, y - iy) < ir + 0.5)) continue;
          const m = k * (1 - l / 0.55);
          for (let c = 0; c < 3; c++) R[p * 3 + c] += (0.62 - R[p * 3 + c]) * m;
        }
      }
      const soft = age < 16 ? 1 : age < 30 ? 0.45 * (30 - age) / 14 : 0;
      if (soft > 0) blurFace(R, soft);
    }

    // 4. Reshaping: genes set the proportions (and, for a head with no painting of this age, the child's
    //    or the old face).
    const T = warpTerms(g, painted ? 30 : age, f.female, A);
    const out = new Float32Array(R), outA = new Uint8ClampedArray(Aa);
    const by1 = Math.min(H - 2, Math.round(A.chin[1] + 37 * S));
    for (let y = 18; y < by1; y++) for (let x = 20; x < 250; x++) {
      let dx = 0, dy = 0;
      for (const t of T) {
        const ux = (x - t.cx) / t.rx, uy = (y - t.cy) / t.ry, d2 = ux * ux + uy * uy;
        if (d2 > 4) continue;
        const w = Math.exp(-d2 * 1.4);
        dx += w * ((x - t.cx) * (1 - 1 / t.sx) + t.tx);
        dy += w * ((y - t.cy) * (1 - 1 / t.sy) + t.ty);
      }
      if (dx === 0 && dy === 0) continue;
      sample(R, Aa, x - dx, y - dy, out, outA, y * W + x);
    }

    // 5. Colour: the shading multiplied onto the skin of the character's people, a little paler and greyer
    //    with age.
    const old = clamp((age - 50) / 30, 0, 1);
    let sk = skin0.slice();
    if (old > 0) { const m = (sk[0] + sk[1] + sk[2]) / 3; sk = sk.map(v => v + (m - v) * 0.12 * old + 3 * old); }
    const ctx = can.getContext('2d');
    const img = ctx.createImageData(W, H), d = img.data;
    const dress = f.dress ? hexRGB(f.dress) : null;
    const topY = A.chin[1] + 2;       // the painted grey top lies below the chin
    for (let p = 0, i = 0; p < W * H; p++, i += 4) {
      const y = (p / W) | 0;
      if (y > topY && raw[i + 3] > 0 && isGreyTop(raw, i) && raw[i] + raw[i + 1] + raw[i + 2] < 300) {
        if (dress) {
          // the painted top, dyed: its own folds and light kept, the colour of the child's clothes
          const l = (raw[i] + raw[i + 1] + raw[i + 2]) / 3 / 52;
          d[i] = dress[0] * l; d[i + 1] = dress[1] * l; d[i + 2] = dress[2] * l; d[i + 3] = raw[i + 3];
        } else { d[i] = raw[i]; d[i + 1] = raw[i + 1]; d[i + 2] = raw[i + 2]; d[i + 3] = raw[i + 3]; }
        continue;
      }
      d[i] = out[p * 3] * sk[0]; d[i + 1] = out[p * 3 + 1] * sk[1]; d[i + 2] = out[p * 3 + 2] * sk[2]; d[i + 3] = outA[p];
    }
    ctx.putImageData(img, 0, 0);

    // 5b. A child's broad white collar (lace-edged for a girl) at the neckline, until the 1910s.
    if (dress && f.collar) paintCollar(ctx, f.female);
    // 6. The marks of age, painted over a reshaped head that has no painting of its old age.
    if (!painted && (old > 0 || age >= 40)) paintAge(ctx, age, f.female, sk);
    // The finished portraits are cached by portrait.js; this keeps only the last few heads, which a portrait
    // that differs only in its clothes, light or hair can reuse.
    if (_headCache.size >= 32) _headCache.delete(_headCache.keys().next().value);
    can.anchors = A;
    _headCache.set(key, can);
    return can;
  }
  function paintCollar(ctx, female) {
    ctx.save();
    const wing = (pts) => {
      ctx.beginPath(); ctx.moveTo(pts[0], pts[1]); ctx.quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]); ctx.quadraticCurveTo(pts[6], pts[7], pts[0], pts[1]); ctx.closePath();
      const g = ctx.createLinearGradient(pts[0], pts[1], pts[4], pts[5] + 20);
      g.addColorStop(0, '#f4efe4'); g.addColorStop(0.6, '#e2dccf'); g.addColorStop(1, '#a9a294');
      ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = 'rgba(70,60,50,0.45)'; ctx.lineWidth = 1; ctx.stroke();
    };
    wing([92, 232, 100, 270, 146, 272, 126, 246]);   // the near wing, lying on the chest
    wing([150, 262, 196, 266, 206, 222, 178, 244]);   // the far wing
    if (female) {
      ctx.fillStyle = 'rgba(250,248,240,0.9)';
      for (let i = 0; i < 9; i++) { const t = i / 8; ctx.beginPath(); ctx.arc(96 + t * 48, 254 + Math.sin(t * Math.PI) * 16, 1.8, 0, Math.PI * 2); ctx.fill(); }
      for (let i = 0; i < 7; i++) { const t = i / 6; ctx.beginPath(); ctx.arc(152 + t * 50, 266 - t * 40 + Math.sin(t * Math.PI) * 6, 1.8, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.restore();
  }
  function isGreyTop(raw, i) { const r = raw[i], g = raw[i + 1], b = raw[i + 2]; return Math.max(r, g, b) - Math.min(r, g, b) < 14; }

  function sample(R, A, sx, sy, out, outA, p) {
    const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0;
    if (x0 < 0 || y0 < 0 || x0 >= W - 1 || y0 >= H - 1) { outA[p] = 0; return; }
    const p00 = y0 * W + x0, p10 = p00 + 1, p01 = p00 + W, p11 = p01 + 1;
    const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
    const a = A[p00] * w00 + A[p10] * w10 + A[p01] * w01 + A[p11] * w11;
    outA[p] = a;
    // colour weighted by alpha, so the edge of the head does not pick up the empty background
    const wa00 = w00 * A[p00], wa10 = w10 * A[p10], wa01 = w01 * A[p01], wa11 = w11 * A[p11], s = wa00 + wa10 + wa01 + wa11;
    if (s <= 0) return;
    for (let c = 0; c < 3; c++) out[p * 3 + c] = (R[p00 * 3 + c] * wa00 + R[p10 * 3 + c] * wa10 + R[p01 * 3 + c] * wa01 + R[p11 * 3 + c] * wa11) / s;
  }

  // A box blur of the face's skin, kept off the eyes, brows and lips.
  function blurFace(R, k) {
    const x0 = 95, x1 = 215, y0 = 40, y1 = 215, rad = 3;
    const tmp = new Float32Array(R);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const de = Math.min(Math.hypot((x - 143) / 20, (y - 104) / 14), Math.hypot((x - 193) / 17, (y - 105) / 14));
      const dm = Math.hypot((x - 173) / 22, (y - 167) / 9);
      const m = k * smooth(0.8, 1.4, de) * smooth(0.8, 1.3, dm);
      if (m <= 0.01) continue;
      for (let c = 0; c < 3; c++) {
        let s = 0, n = 0;
        for (let yy = -rad; yy <= rad; yy += 1) for (let xx = -rad; xx <= rad; xx += 2) { s += R[((y + yy) * W + x + xx) * 3 + c]; n++; }
        tmp[(y * W + x) * 3 + c] = R[(y * W + x) * 3 + c] * (1 - m) + (s / n) * m;
      }
    }
    R.set(tmp);
  }

  // The reshaping terms: each one scales (sx, sy) and moves (tx, ty) the face around a centre, fading out
  // over its radius. Gene 0.5 is the painted head as it is.
  // The terms are written for the average grown head (CANON) and carried to where the same features sit on
  // this painting (A): each centre moves with the anchors around it, each size with the head's scale.
  function warpTerms(g, age, female, A) {
    const v = k => (g[k] == null ? 0 : g[k] * 2 - 1);
    const T = [];
    const S = A ? (A.eR[0] - A.eL[0]) / CANON_D : 1;
    const PTS = A ? ['eL', 'eR', 'nose', 'mouth', 'chin', 'jawL', 'jawR', 'sideL', 'sideR', 'brow'].map(k => [CANON[k], A[k]])
      .concat([[[140, CANON.crown], [(A.headL + A.headR) / 2, A.crown]]]) : null;
    const place = (cx, cy) => {
      if (!PTS) return [cx, cy];
      let sw = 0, dx = 0, dy = 0;
      for (const [c, h] of PTS) { const w = 1 / ((cx - c[0]) * (cx - c[0]) + (cy - c[1]) * (cy - c[1]) + 40); sw += w; dx += w * (h[0] - c[0]); dy += w * (h[1] - c[1]); }
      return [cx + dx / sw, cy + dy / sw];
    };
    const add = (cx, cy, rx, ry, sx, sy, tx, ty) => { const c = place(cx, cy); T.push({ cx: c[0], cy: c[1], rx: rx * S, ry: ry * S, sx, sy, tx: (tx || 0) * S, ty: (ty || 0) * S }); };
    add(165, 186, 62, 34, 1 + 0.08 * v('jaw'), 1, 0, 0);                  // jaw width
    add(172, 204, 30, 20, 1, 1, 0, 4.5 * v('chin'));                        // chin length
    add(165, 128, 70, 16, 1 + 0.05 * v('cheek'), 1, 0, 0);                 // cheekbones
    add(183, 130, 14, 20, 1 + 0.08 * v('noseW'), 1 + 0.12 * v('noseL'), 0, 2 * v('noseL'));
    add(184, 141, 11, 8, 1 + 0.16 * v('noseW'), 1, 0, 0);                   // the nostrils
    add(143, 107, 15, 10, 1 + 0.1 * v('eyeS'), 1 + 0.1 * v('eyeS'), -2.2 * v('eyeGap'), 0);
    add(193, 108, 13, 10, 1 + 0.1 * v('eyeS'), 1 + 0.1 * v('eyeS'), 1.6 * v('eyeGap'), 0);
    add(168, 93, 52, 7, 1, 1, 0, -2.6 * v('brow'));                         // brow height
    add(173, 167, 22, 9, 1 + 0.12 * v('mouthW'), 1 + 0.18 * v('lips'), 0, 0);
    add(88, 123, 14, 20, 1 + 0.12 * v('ear'), 1 + 0.12 * v('ear'), 0, 0);
    add(140, 52, 80, 26, 1 + 0.03 * v('crown'), 1 + 0.06 * v('crown'), 0, 0);
    if (age < 18) {
      // A child: the lower face small under a large brow, big eyes, a short nose, a round chin.
      const k = clamp((18 - age) / 14, 0, 1.25);   // past 1 for infants
      add(172, 180, 64, 48, 1 - 0.16 * k, 1 - 0.3 * k, 0, -13 * k);   // a small lower face, a short chin
      add(182, 134, 14, 18, 1 - 0.3 * k, 1 - 0.38 * k, 0, -3 * k);      // a small nose
      add(173, 168, 20, 9, 1 - 0.24 * k, 1 - 0.05 * k, 0, -5 * k);      // a small mouth
      add(143, 108, 15, 11, 1 + 0.26 * k, 1 + 0.26 * k, 0, 4 * k);      // large eyes, set lower on the head
      add(193, 109, 13, 11, 1 + 0.26 * k, 1 + 0.26 * k, 0, 4 * k);
      add(168, 93, 52, 7, 1, 1, 0, 4 * k);
      add(130, 60, 90, 40, 1 + 0.06 * k, 1 + 0.08 * k, 0, 0);
      add(150, 158, 70, 26, 1 + 0.07 * k, 1, 0, -2 * k);                // round cheeks
    } else if (age > 50) {
      // The old: jowls and cheeks sag, the nose and ears lengthen a little.
      const o = clamp((age - 50) / 30, 0, 1);
      add(140, 184, 22, 18, 1, 1, 0, 3.5 * o);
      add(204, 180, 18, 16, 1, 1, 0, 3 * o);
      add(183, 132, 14, 20, 1, 1 + 0.05 * o, 0, 0.8 * o);
      add(88, 123, 14, 20, 1.06 * o + (1 - o), 1 + 0.08 * o, 0, 0);
    }
    return T;
  }

  // Lines of age: brow furrows, crow's feet, lines from nose to mouth, bags under the eyes; deeper with age.
  function paintAge(ctx, age, female, sk) {
    const o = clamp((age - 38) / 40, 0, 1);
    if (o <= 0) return;
    const dark = `rgba(${Math.round(sk[0] * 0.45)},${Math.round(sk[1] * 0.35)},${Math.round(sk[2] * 0.32)},`;
    const lite = `rgba(255,236,220,`;
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.lineCap = 'round';
    const line = (pts, a, w, col) => {
      ctx.strokeStyle = (col || dark) + a + ')'; ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(pts[0], pts[1]);
      if (pts.length === 6) ctx.quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]); else ctx.lineTo(pts[2], pts[3]);
      ctx.stroke();
    };
    const f = female ? 0.7 : 1;
    // forehead
    line([128, 76, 160, 71, 196, 75], 0.18 * o * f, 1.2);
    if (o > 0.35) line([132, 68, 163, 63, 194, 67], 0.15 * o * f, 1.1);
    // brow furrow
    line([170, 92, 168, 86, 171, 80], 0.16 * o, 1);
    // crow's feet
    for (const [a, b] of [[-6, 0], [0, 4], [6, 9]]) line([121, 106 + a, 114, 107 + b * 0.6], 0.2 * o, 0.9);
    // under the eyes
    line([132, 117, 143, 121, 155, 117], 0.2 * o, 1.3);
    line([186, 117, 194, 120, 203, 116], 0.18 * o, 1.2);
    line([133, 119, 143, 123.5, 154, 119.5], 0.12 * o, 1.2, lite);
    // nose to mouth
    line([168, 143, 158, 158, 157, 175], 0.24 * o, 1.6);
    line([199, 143, 203, 156, 198, 170], 0.18 * o, 1.3);
    // jowl and neck
    if (o > 0.45) { line([146, 188, 158, 200, 172, 203], 0.16 * o, 1.4); line([150, 214, 165, 219, 180, 214], 0.14 * o, 1.2); }
    // age spots
    if (o > 0.55) {
      const r = makeRng(Math.round(age * 7919 + sk[0]));
      ctx.fillStyle = dark + (0.12 * o) + ')';
      for (let i = 0; i < 7; i++) { ctx.beginPath(); ctx.ellipse(110 + r() * 90, 55 + r() * 40, 1.2 + r() * 1.6, 1 + r() * 1.2, 0, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.restore();
  }

  // ------------------------------------------------------------------ painted hair, beards and clothes

  // A painted layer exists (assets/portraits/historical/<kind>/<name>.webp)?
  function has(kind, name) { return !!name && (LAYERS[kind] || []).indexOf(name) >= 0; }
  // The head a layer was painted on: children's layers on the six-year-olds, women's on f1, the rest on m1.
  function paintedOn(name) {
    if (/^(boy|girl)_/.test(name)) return name[0] === 'g' ? 'f1_age06' : 'm1_age06';
    return name.slice(0, 2) === 'f_' ? 'f1' : 'm1';
  }
  const eyeY = A => (A.eL[1] + A.eR[1]) / 2;
  let _tintCan = null;
  // Draw a painted layer on a face: tinted to the hair's colour (rgb, or null for clothes), and carried from
  // the head it was painted on to this one: hair fits the skull (crown to eye line, ear to ear), a beard
  // the jaw (mouth to chin, jaw corner to jaw corner), clothes the collar and the shoulders. rec (0..1)
  // thins hair back from the brow, as a man's hairline recedes.
  function drawPainted(ctx, img, kind, name, A, rgb, rec) {
    const S0 = ANCH[paintedOn(name)] || CANON;
    if (!_tintCan) { _tintCan = document.createElement('canvas'); _tintCan.width = W; _tintCan.height = H; }
    const t = _tintCan.getContext('2d');
    t.setTransform(1, 0, 0, 1, 0, 0); t.globalAlpha = 1; t.filter = 'none';
    t.globalCompositeOperation = 'source-over';
    t.clearRect(0, 0, W, H);
    t.drawImage(img, 0, 0, W, H);
    if (rgb) {
      // the layers are painted a neutral mid grey-brown: multiplied to the hair's colour, then light hair
      // lifted back towards its own brightness
      const lum = (rgb[0] + rgb[1] + rgb[2]) / 3;
      t.globalCompositeOperation = 'multiply';
      t.fillStyle = rgbStr(rgb.map(v => Math.min(255, v * 1.55 + 26)));
      t.fillRect(0, 0, W, H);
      if (lum > 120) { t.globalCompositeOperation = 'screen'; t.fillStyle = rgbStr(rgb, clamp((lum - 120) / 260, 0, 0.4)); t.fillRect(0, 0, W, H); }
      t.globalCompositeOperation = 'destination-in';
      t.drawImage(img, 0, 0, W, H);
    }
    if (rec > 0.04 && kind === 'hair') {
      const bx = S0.brow[0] - 14, by = S0.crown + (S0.brow[1] - S0.crown) * 0.55, r = 10 + rec * 46;
      const gr = t.createRadialGradient(bx, by, r * 0.45, bx, by, r);
      gr.addColorStop(0, 'rgba(0,0,0,' + clamp(0.35 + rec, 0, 1) + ')'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      t.globalCompositeOperation = 'destination-out';
      t.fillStyle = gr; t.save(); t.translate(bx, by); t.scale(1.5, 1); t.translate(-bx, -by); t.fillRect(0, 0, W, H); t.restore();
    }
    t.globalCompositeOperation = 'source-over';
    let ax, ay, bx, by, sx, sy;
    if (kind === 'hair') {
      ax = (S0.headL + S0.headR) / 2; ay = S0.crown; bx = (A.headL + A.headR) / 2; by = A.crown;
      sx = (A.headR - A.headL) / (S0.headR - S0.headL); sy = (eyeY(A) - A.crown) / (eyeY(S0) - S0.crown);
    } else if (kind === 'beard') {
      ax = S0.mouth[0]; ay = S0.mouth[1]; bx = A.mouth[0]; by = A.mouth[1];
      sx = (A.jawR[0] - A.jawL[0]) / (S0.jawR[0] - S0.jawL[0]); sy = (A.chin[1] - A.nose[1]) / (S0.chin[1] - S0.nose[1]);
    } else {
      ax = S0.collar[0]; ay = S0.collar[1]; bx = A.collar[0]; by = A.collar[1];
      sx = sy = (A.shR - A.shL) / (S0.shR - S0.shL);
    }
    ctx.save();
    ctx.translate(bx, by); ctx.scale(sx, sy); ctx.translate(-ax, -ay);
    ctx.drawImage(_tintCan, 0, 0);
    ctx.restore();
  }
  // Painted clothes (a child's, painted on the six-year-olds) on the head just painted.
  function paintOutfit(ctx, img, name, faceCan) {
    if (!img || !faceCan || !faceCan.anchors) return false;
    drawPainted(ctx, img, 'outfit', name, faceCan.anchors, null, 0);
    return true;
  }

  // ------------------------------------------------------------------ hair and beards, painted strand by strand

  // Hair is painted on a canvas of its own: a mass that hugs the skull (the painted heads share one
  // outline, measured once from their alpha), strands laid along the way the style is combed, shading for
  // its volume, and the face cut out along a soft hairline.
  const C0 = [146, 122];          // the centre the skull's outline is measured from
  let CONTOUR = null;              // radius of the skull at each of 180 angles
  let _m1 = null;
  function contour() {
    const m1 = maps.get('m1') || _m1;
    if (CONTOUR || !m1) return CONTOUR;
    _m1 = m1;
    const raw = m1.raw; CONTOUR = new Float32Array(180);
    for (let i = 0; i < 180; i++) {
      const t = i / 180 * Math.PI * 2, dx = Math.cos(t), dy = Math.sin(t);
      let r = 20;
      while (r < 140) {
        const x = Math.round(C0[0] + dx * r), y = Math.round(C0[1] + dy * r);
        if (x < 0 || y < 0 || x >= W || y >= 158 || raw[(y * W + x) * 4 + 3] < 100) break;   // the neck is not skull
        r += 1;
      }
      CONTOUR[i] = r;
    }
    return CONTOUR;
  }
  function skullAt(t) {
    const K = contour(); if (!K) return 90;
    let u = ((t / (Math.PI * 2)) % 1 + 1) % 1 * 180; const i = Math.floor(u) % 180, j = (i + 1) % 180, f = u - Math.floor(u);
    return K[i] * (1 - f) + K[j] * f;
  }
  // A path around the skull from angle a to b (canvas angles: -PI/2 is straight up), offset by thick(t).
  function skullArc(ctx, a, b, thick, first) {
    const n = 48;
    for (let i = 0; i <= n; i++) {
      const t = a + (b - a) * i / n, r = skullAt(t) + thick(t);
      const x = C0[0] + Math.cos(t) * r, y = C0[1] + Math.sin(t) * r;
      if (i === 0 && first) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
  }

  function hexRGB(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
  function rgbStr(c, a) { return `rgba(${Math.round(clamp(c[0], 0, 255))},${Math.round(clamp(c[1], 0, 255))},${Math.round(clamp(c[2], 0, 255))},${a == null ? 1 : a})`; }
  function shadeC(c, k) { return k < 0 ? c.map(v => v * (1 + k)) : c.map(v => v + (255 - v) * k); }

  let _hairCan = null;
  function hairCanvas() {
    if (!_hairCan) { _hairCan = document.createElement('canvas'); _hairCan.width = W; _hairCan.height = H; }
    const c = _hairCan.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.filter = 'none';
    c.clearRect(0, 0, W, H);
    return c;
  }

  // Strands along a flow field, inside the mass already on the canvas (source-atop keeps them in it).
  // field(x, y) -> angle. Light comes from the upper left as in the painted heads.
  function strands(hc, r, n, len, field, col, opt) {
    opt = opt || {};
    const box = opt.box || [40, 0, 240, 260];
    const wave = opt.wave || 0, coil = opt.coil || 0;
    hc.save();
    hc.globalCompositeOperation = 'source-atop';
    hc.lineCap = 'round'; hc.lineJoin = 'round';
    for (let s = 0; s < n; s++) {
      let x = box[0] + r() * (box[2] - box[0]), y = box[1] + r() * (box[3] - box[1]);
      const L = len * (0.5 + r() * 0.8), steps = Math.max(2, Math.round(L / 2.2));
      const lit = opt.lit ? opt.lit(x, y) : 0;
      hc.strokeStyle = rgbStr(shadeC(col, -0.4 + r() * 0.5 + lit * 0.55), 0.35 + r() * 0.45);
      hc.lineWidth = (opt.w || 1) * (0.6 + r() * 1.1);
      hc.beginPath(); hc.moveTo(x, y);
      const ph = r() * 6.28;
      for (let i = 0; i < steps; i++) {
        let a = field(x, y);
        if (wave) a += Math.sin(i * 0.55 + ph) * wave;
        if (coil) a += i * coil;
        x += Math.cos(a) * 2.2; y += Math.sin(a) * 2.2;
        hc.lineTo(x, y);
      }
      hc.stroke();
    }
    hc.restore();
  }
  function sweepAt(x, y) { return Math.atan2(x - C0[0], -(y - C0[1])); }
  // Volume: shadow towards the edges and underneath, a sheen where the key light falls.
  function volume(hc, col, sheen) {
    hc.save();
    hc.globalCompositeOperation = 'source-atop';
    const g = hc.createRadialGradient(150, 50, 8, 146, 110, 130);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.55, 'rgba(0,0,0,0.05)'); g.addColorStop(1, 'rgba(0,0,0,0.55)');
    hc.fillStyle = g; hc.fillRect(0, 0, W, H);
    if (sheen) {
      // a band of light catching the strands (visible on dark hair too)
      const hi = col.map(v => v + (196 - v) * 0.42);
      const rr = makeRng((Math.round(col[0] * 7 + col[1] * 3 + sheen[0]) >>> 0) || 1);
      hc.lineCap = 'round';
      for (let i = 0; i < 160; i++) {
        const a = rr() * 6.28, d = Math.sqrt(rr()) * sheen[2];
        const x = sheen[0] + Math.cos(a) * d * 1.3, y = sheen[1] + Math.sin(a) * d * 0.6;
        const k = 1 - d / sheen[2];
        hc.strokeStyle = rgbStr(hi, 0.15 + 0.45 * k * rr());
        hc.lineWidth = 0.6 + rr() * 0.8;
        const ang = sweepAt(x, y) + (rr() - 0.5) * 0.3;
        hc.beginPath(); hc.moveTo(x, y); hc.lineTo(x + Math.cos(ang) * (4 + rr() * 7), y + Math.sin(ang) * (4 + rr() * 7)); hc.stroke();
      }
      const s = hc.createRadialGradient(sheen[0], sheen[1], 2, sheen[0], sheen[1], sheen[2]);
      s.addColorStop(0, rgbStr(shadeC(col, 0.55), 0.32)); s.addColorStop(1, rgbStr(shadeC(col, 0.55), 0));
      hc.fillStyle = s; hc.fillRect(0, 0, W, H);
    }
    hc.restore();
  }
  // A lock of hair: a tapered curve from root to tip, filled and laid with strands along its length.
  // bend: how far the middle bows out (sideways, in pixels); w: width at the root.
  function lock(hc, r, x0, y0, x1, y1, w, bend, col, lit) {
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
    const cx = (x0 + x1) / 2 + nx * bend, cy = (y0 + y1) / 2 + ny * bend;
    // a point across the lock (k from -1 to 1) at the root, the bend and the blunt tip
    const edge = k => {
      const h = w * 0.5 * k;
      return [x0 + nx * h, y0 + ny * h, cx + nx * h * 0.85, cy + ny * h * 0.85, x1 + nx * h * 0.35, y1 + ny * h * 0.35];
    };
    const a = edge(-1), b = edge(1);
    hc.save();
    hc.filter = 'blur(0.5px)';
    hc.beginPath(); hc.moveTo(a[0], a[1]); hc.quadraticCurveTo(a[2], a[3], a[4], a[5]);
    hc.quadraticCurveTo(x1 + dx / L * w * 0.2, y1 + dy / L * w * 0.2, b[4], b[5]);
    hc.quadraticCurveTo(b[2], b[3], b[0], b[1]); hc.closePath();
    const g = hc.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, rgbStr(shadeC(col, -0.4))); g.addColorStop(0.5, rgbStr(shadeC(col, -0.14 + lit * 0.3))); g.addColorStop(1, rgbStr(shadeC(col, -0.28)));
    hc.fillStyle = g; hc.fill();
    hc.restore();
    hc.lineCap = 'round';
    const n = Math.max(5, Math.round(w * 1.2));
    for (let i = 0; i < n; i++) {
      const k = ((i + r() * 0.6) / n) * 2 - 1, e = edge(k * 0.9);
      hc.strokeStyle = rgbStr(shadeC(col, -0.34 + r() * 0.34 + lit * 0.5 * (1 - Math.abs(k) * 0.6)), 0.4 + r() * 0.35);
      hc.lineWidth = 0.6 + r() * 0.8;
      hc.beginPath(); hc.moveTo(e[0], e[1]); hc.quadraticCurveTo(e[2], e[3], e[4] + (r() - 0.5) * 1.5, e[5] + (r() - 0.5) * 1.5); hc.stroke();
    }
  }

  // Cut the face out of the hair along a soft hairline (and the ear, for hair worn above it).
  function carveFace(hc, HL, ear, extra) {
    hc.save();
    hc.globalCompositeOperation = 'destination-out';
    hc.filter = 'blur(1.2px)';
    hc.fillStyle = '#000';
    hc.beginPath();
    hc.moveTo(HL.sx, HL.sy);
    hc.lineTo(HL.tx, HL.ty);
    hc.bezierCurveTo(HL.tx + 12, HL.fy + 8, HL.fx - 26, HL.fy, HL.fx, HL.fy);
    hc.bezierCurveTo(HL.fx + 22, HL.fy, HL.ex - 8, HL.ey - 4, HL.ex, HL.ey);
    hc.lineTo(260, HL.ey - 10); hc.lineTo(260, 300); hc.lineTo(HL.sx, 300); hc.closePath();
    hc.fill();
    if (ear) { hc.beginPath(); hc.ellipse(89, 124, 11, 21, 0.08, 0, Math.PI * 2); hc.fill(); }
    if (extra) extra(hc);
    hc.restore();
  }

  // The front hairline, higher as it recedes: temple (tx,ty), middle of the brow (fx,fy), far temple (ex,ey),
  // and the bottom of the hair in front of the ear (sx,sy).
  function hairline(rec, female, sideburn) {
    const up = rec * 26;
    if (female) return { sx: 104, sy: 122, tx: 108, ty: 84, fx: 156, fy: 60, ex: 203, ey: 72 };
    return { sx: 103, sy: 112 + (sideburn || 0), tx: 109 + rec * 6, ty: 82 - up * 0.55, fx: 158, fy: 62 - up, ex: 202 - rec * 4, ey: 74 - up * 0.6 };
  }

  // Paint the hair (layer 'front'), what lies behind the head ('back'), or the beard ('beard').
  // h: { style, rgb, curl 0..1, rec 0..1 (receding), seed, beard, sideburns, female, age }
  // imgs: { hair, beard } the painted layers named by h.pHair and h.pBeard, where they exist and have
  // loaded; a part with no painted layer is painted strand by strand as before.
  function paintHair(ctx, h, layer, faceCan, imgs) {
    if (!h) return;
    const A = faceCan && faceCan.anchors;
    if (imgs && A) {
      if (layer === 'beard' && imgs.beard) { drawPainted(ctx, imgs.beard, 'beard', h.pBeard, A, h.rgb, 0); return; }
      if (layer === 'front' && imgs.hair) { drawPainted(ctx, imgs.hair, 'hair', h.pHair, A, h.rgb, h.pHair === 'm_balding' ? 0 : h.rec || 0); return; }
      if (layer === 'back' && imgs.hair) return;
    }
    if (h.pBeard && layer === 'beard') return;   // a painted beard that has not loaded: none, not a drawn one
    if (!contour()) return;
    const r = makeRng((h.seed >>> 0) || 1);
    const col = h.rgb, curl = h.curl || 0;
    const coily = curl >= 0.72, wavy = curl > 0.32 && !coily;
    if (layer === 'beard') { if (h.beard) paintBeard(ctx, makeRng(((h.seed >>> 0) ^ 0x9e37) || 1), h, col, curl, faceCan); return; }
    if (layer === 'back') { paintBack(ctx, r, h, col, wavy, coily); return; }
    if (h.style === 'bald') return;
    const hc = hairCanvas();
    if (h.female) paintFemale(hc, r, h, col, wavy, coily);
    else paintMale(hc, r, h, col, wavy, coily);
    ctx.drawImage(_hairCan, 0, 0);
  }

  const UP = -Math.PI / 2;
  // Angles: a field that combs away from a point, one that sweeps round the skull, one that falls.
  const away = (px, py, bias) => (x, y) => Math.atan2(y - py, x - px) + (bias || 0);
  const sweepBack = (x, y) => Math.atan2(-(x - C0[0]), (y - C0[1])) - 0.15;

  function paintMale(hc, r, h, col, wavy, coily) {
    const st = h.style, rec = h.rec || 0;
    const sb = h.sideburns ? 22 : 0;
    const HL = hairline(rec, false, sb);
    const vol = { crop: 3, sidepart: 6, pomade: 4, swept: 6, brushed: 9, long: 7 }[st] || 5;
    const thick = t => {
      // thicker on top, thinner over the ears and at the nape
      const up = Math.max(0, -Math.sin(t));
      return 1 + vol * up + (coily ? 2 + up * 3 : 0) + (st === 'long' ? 6 * Math.max(0, Math.cos(t + 0.3)) : 0)
        + (st === 'pomade' || coily ? 0 : up * 1.6 * Math.sin(t * 11 + (h.seed % 7)));
    };
    hc.beginPath(); skullArc(hc, Math.PI * 0.86, Math.PI * 2.0, thick, true);
    hc.lineTo(190, 104); hc.lineTo(112, 112); hc.lineTo(100, 148); hc.closePath();
    hc.fillStyle = rgbStr(shadeC(col, -0.3)); hc.fill();
    if (st === 'long') { hc.beginPath(); hc.moveTo(70, 100); hc.quadraticCurveTo(62, 160, 78, 196); hc.lineTo(108, 190); hc.lineTo(104, 110); hc.closePath(); hc.fill(); }
    const lit = (x, y) => clamp(1 - Math.hypot(x - 140, y - 46) / 60, 0, 1);
    if (coily) {
      coils(hc, r, col, 1500, [70, 18, 220, 160], lit);
    } else {
      let field, sheen;
      if (st === 'sidepart' || st === 'pomade') {
        const P = [126, 40];
        const f = away(P[0], P[1]);
        field = (x, y) => (x < P[0] + 6 ? Math.atan2(y - P[1] + 40, x - P[0] - 30) : f(x, y + 30));
        sheen = [168, 46, 34];
      } else if (st === 'swept') { field = sweepBack; sheen = [150, 44, 40]; }
      else if (st === 'brushed') { field = away(118, 50, 0.25); sheen = [150, 46, 36]; }
      else if (st === 'long') { field = (x, y) => (y < 70 ? away(140, 36)(x, y) : Math.PI / 2 + (x < 140 ? 0.25 : -0.25)); sheen = [150, 44, 40]; }
      else { field = away(124, 44); sheen = [150, 48, 30]; }
      const len = st === 'crop' ? 7 : st === 'long' ? 30 : 16;
      strands(hc, r, 900, len, field, col, { wave: wavy ? 0.5 + h.curl : 0.08, lit, w: st === 'pomade' ? 0.8 : 1 });
      volume(hc, col, st === 'pomade' ? [160, 46, 48] : sheen);
    }
    carveFace(hc, HL, st !== 'long', null);
    // a few hairs breaking the line at the brow, so it is not cut too clean
    if (!coily) {
      hc.save(); hc.lineCap = 'round';
      for (let i = 0; i < 40; i++) {
        const t = r(), x = HL.tx + (HL.ex - HL.tx) * t, y = t < 0.5 ? HL.ty + (HL.fy - HL.ty) * t * 2 : HL.fy + (HL.ey - HL.fy) * (t - 0.5) * 2;
        hc.strokeStyle = rgbStr(shadeC(col, -0.3 + r() * 0.3), 0.25 + r() * 0.3); hc.lineWidth = 0.6 + r() * 0.6;
        hc.beginPath(); hc.moveTo(x, y - 3); hc.lineTo(x + (r() - 0.5) * 2, y + 1 + r() * 2.5); hc.stroke();
      }
      hc.restore();
    }
    // locks over the brow and temples, the shape of the fashion
    if (!coily && rec < 0.6) {
      const lk = (x0, y0, x1, y1, w, b) => lock(hc, r, x0, y0, x1, y1, w, b, col, lit(x0, y0));
      const jitter = () => (r() - 0.5) * 6;
      if (st === 'brushed') {
        // the 1830s: brushed forward from the crown, locks falling on the brow and the temples
        for (let i = 0; i < 5; i++) { const t = i / 4; lk(122 + t * 36 + jitter(), 44 + t * 4, 118 + t * 82 + jitter(), (t < 0.45 ? HL.ty + (HL.fy - HL.ty) * t / 0.45 : HL.fy + (HL.ey - HL.fy) * (t - 0.45) / 0.55) + 3 + r() * 4, 20 + r() * 6, -5 - r() * 4); }
        lk(110, 62, 106, HL.sy - 4, 14, 3);
      } else if (st === 'sidepart') {
        // combed across from the parting, a wave lifting over the far brow
        for (let i = 0; i < 4; i++) { const t = i / 3; lk(124 + t * 12, 44 + t * 6, 170 + t * 34 + jitter(), HL.fy + 1 + t * 11 + r() * 2, 20 + r() * 5, -8 - r() * 4); }
        lk(122, 48, HL.tx, HL.ty + 4, 14, 3);
      } else if (st === 'swept') {
        for (let i = 0; i < 6; i++) { const t = i / 5; lk(HL.tx + 8 + t * (HL.ex - HL.tx - 12), (t < 0.5 ? HL.ty : HL.ey) - 2 + (HL.fy - (t < 0.5 ? HL.ty : HL.ey)) * (1 - Math.abs(t - 0.5) * 2), 112 + t * 30 + jitter(), 34 + r() * 6, 12 + r() * 4, 8 + r() * 6); }
      } else if (st === 'long') {
        for (let i = 0; i < 5; i++) { const t = i / 4; lk(140 + jitter(), 34, 108 + t * 100 + jitter(), HL.fy + 10 + r() * 10, 12, -6); }
        lk(104, 70, 100, 150, 12, 4);
      } else if (st === 'crop') {
        lk(118, 54, HL.tx + 1, HL.ty + 4, 7, 2);
      }
    }
    if (rec > 0.45) {
      const k = clamp((rec - 0.45) * 1.8, 0, 1);
      hc.save(); hc.globalCompositeOperation = 'destination-out';
      const g = hc.createRadialGradient(168, 52, 2, 166, 54, 18 + 36 * k);
      g.addColorStop(0, `rgba(0,0,0,${0.95 * k})`); g.addColorStop(0.6, `rgba(0,0,0,${0.7 * k})`); g.addColorStop(1, 'rgba(0,0,0,0)');
      hc.fillStyle = g; hc.fillRect(0, 0, W, H); hc.restore();
    }
  }

  function coils(hc, r, col, n, box, lit) {
    hc.save(); hc.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < n; i++) {
      const x = box[0] + r() * (box[2] - box[0]), y = box[1] + r() * (box[3] - box[1]);
      hc.strokeStyle = rgbStr(shadeC(col, -0.45 + r() * 0.35 + lit(x, y) * 0.45), 0.6);
      hc.lineWidth = 0.7 + r() * 0.7;
      hc.beginPath(); hc.arc(x, y, 1 + r() * 1.6, r() * 6.28, r() * 6.28 + 3.6); hc.stroke();
    }
    hc.restore();
    volume(hc, col, [146, 44, 38]);
  }

  function paintFemale(hc, r, h, col, wavy, coily) {
    const st = h.style;
    const HL = hairline(0, true);
    const P = [152, 34];                      // the centre parting
    const lit = (x, y) => clamp(1 - Math.hypot(x - 128, y - 44) / 62, 0, 1);
    const fill = () => { hc.fillStyle = rgbStr(shadeC(col, -0.3)); hc.fill(); };
    const tight = st === 'bun' || st === 'ringlets' || st === 'braids';
    if (coily && !tight && st !== 'updo') {
      // a full crown of coils
      hc.beginPath(); skullArc(hc, Math.PI * 0.8, Math.PI * 2.08, t => 10 + 12 * Math.max(0, -Math.sin(t)) + (r() - 0.5) * 3, true); hc.closePath(); fill();
      coils(hc, r, col, 2200, [40, 0, 240, 190], lit);
      carveFace(hc, HL, false, null);
      return;
    }
    const vol = { bun: 3, ringlets: 4, braids: 3, updo: 9, bob: 7, waves: 7, loose: 5 }[st] || 4;
    hc.beginPath(); skullArc(hc, Math.PI * 0.84, Math.PI * 2.02, t => 1.5 + vol * Math.max(0, -Math.sin(t)), true);
    hc.lineTo(196, 104); hc.lineTo(112, 116); hc.lineTo(100, 146); hc.closePath(); fill();
    // the sides: to the jaw for a bob, the waves to the ear, the long hair to the shoulders
    if (st === 'bob' || st === 'waves') {
      const bot = st === 'bob' ? 168 : 140;
      hc.beginPath(); hc.moveTo(84, 70); hc.quadraticCurveTo(64, 120, 78, bot); hc.lineTo(110, bot); hc.lineTo(112, 92); hc.closePath(); fill();
      hc.beginPath(); hc.moveTo(204, 64); hc.quadraticCurveTo(222, 110, 212, bot - 10); hc.lineTo(204, bot - 10); hc.lineTo(200, 84); hc.closePath(); fill();
    } else if (st === 'loose') {
      hc.beginPath(); hc.moveTo(86, 64); hc.quadraticCurveTo(58, 150, 70, 236); hc.lineTo(112, 236); hc.lineTo(110, 100); hc.closePath(); fill();
      hc.beginPath(); hc.moveTo(204, 62); hc.quadraticCurveTo(226, 140, 216, 230); hc.lineTo(206, 230); hc.lineTo(202, 90); hc.closePath(); fill();
    } else if (st === 'updo') {
      hc.beginPath(); hc.ellipse(140, 34, 46, 22, -0.15, 0, Math.PI * 2); fill();
    }
    // combed from the parting down and back towards where it is gathered (bun at the nape, or falling)
    const gather = st === 'updo' ? [130, 22] : [86, 108];
    let field;
    if (tight || st === 'updo') field = (x, y) => { const a = Math.atan2(gather[1] - y, gather[0] - x); return x > P[0] ? Math.atan2(y - P[1] + 10, x - P[0]) * 0.5 + (Math.PI * 0.42) * 0.5 : a; };
    else field = (x, y) => (y < 66 ? Math.atan2(y - P[1] + 12, x - P[0]) : Math.PI / 2 + (x < P[0] ? 0.18 : -0.12));
    const waveAmt = st === 'waves' ? 0.9 : st === 'updo' ? 0.4 : wavy ? 0.3 + h.curl * 0.8 : 0.06;
    strands(hc, r, 1200, st === 'loose' || st === 'bob' ? 34 : 22, field, col, { wave: waveAmt, lit });
    volume(hc, col, [126, 46, 34]);
    // the parting itself
    hc.save(); hc.globalCompositeOperation = 'source-atop'; hc.strokeStyle = rgbStr(shadeC(col, -0.55), 0.6); hc.lineWidth = 1.1;
    hc.beginPath(); hc.moveTo(P[0] - 6, P[1] - 4); hc.quadraticCurveTo(P[0], P[1] + 14, P[0] + 2, HL.fy - 2); hc.stroke(); hc.restore();
    if (st !== 'loose' || !coily) {
      const lk = (x0, y0, x1, y1, w, b) => lock(hc, r, x0, y0, x1, y1, w, b, col, lit(x0, y0));
      if (tight || st === 'updo') {
        // smoothed from the centre parting down over the temples and the tops of the ears
        for (let i = 0; i < 4; i++) lk(P[0] - 2 - i * 3, P[1] + 4 + i * 6, 104 - i * 2, 102 + i * 6, 14, 14 + i * 3);
        for (let i = 0; i < 3; i++) lk(P[0] + 4 + i * 3, P[1] + 4 + i * 6, 206 + i * 2, 76 + i * 8, 12, -12 - i * 3);
      } else if (st === 'bob' || st === 'waves') {
        for (let i = 0; i < 4; i++) lk(P[0] - 4 - i * 4, P[1] + 6 + i * 5, 98 - i * 4, 120 + i * 12, 16, 12);
        for (let i = 0; i < 3; i++) lk(P[0] + 6 + i * 4, P[1] + 6 + i * 5, 210 + i * 2, 96 + i * 14, 14, -10);
      } else {
        for (let i = 0; i < 4; i++) lk(P[0] - 4 - i * 4, P[1] + 6 + i * 5, 94 - i * 6, 150 + i * 20, 16, 10);
        for (let i = 0; i < 3; i++) lk(P[0] + 6 + i * 4, P[1] + 6 + i * 5, 212 + i * 2, 130 + i * 24, 14, -8);
      }
    }
    carveFace(hc, HL, false, st === 'bun' || st === 'braids' || st === 'updo' ? (c) => { c.beginPath(); c.ellipse(90, 128, 9, 17, 0.08, 0, Math.PI * 2); c.fill(); } : null);
    if (st === 'ringlets') {
      // ringlets hanging by the ear (1830s–40s): each a column of small curls catching the light
      for (let i = 0; i < 3; i++) {
        const x0 = 94 + i * 8, y0 = 100 + (i % 2) * 6;
        for (let j = 0; j < 6; j++) {
          const x = x0 + Math.sin(j * 1.3 + i) * 1.5, y = y0 + j * 7;
          const g = hc.createRadialGradient(x - 1.5, y - 1.5, 0.5, x, y, 5);
          g.addColorStop(0, rgbStr(shadeC(col, 0.1 + lit(x, y) * 0.3))); g.addColorStop(0.6, rgbStr(shadeC(col, -0.2))); g.addColorStop(1, rgbStr(shadeC(col, -0.5)));
          hc.fillStyle = g;
          hc.beginPath(); hc.ellipse(x, y, 4.6 - j * 0.25, 4.2, 0.5, 0, Math.PI * 2); hc.fill();
          hc.strokeStyle = rgbStr(shadeC(col, -0.55), 0.5); hc.lineWidth = 0.7;
          hc.beginPath(); hc.ellipse(x, y, 3 - j * 0.15, 2.6, 0.5, 0.4, Math.PI * 1.5); hc.stroke();
        }
      }
    }
    if (st === 'braids') {
      // a braid wound over the crown
      for (let i = 0; i < 11; i++) {
        const t = i / 10, a = Math.PI * (1.2 + t * 0.62), rr = skullAt(a) - 2;
        const x = C0[0] + Math.cos(a) * rr, y = C0[1] + Math.sin(a) * rr + 14;
        hc.fillStyle = rgbStr(shadeC(col, -0.28 + (i % 2) * 0.16 + lit(x, y) * 0.3));
        hc.beginPath(); hc.ellipse(x, y, 7.5, 4.6, a + Math.PI / 2 + (i % 2 ? 0.5 : -0.5), 0, Math.PI * 2); hc.fill();
        hc.strokeStyle = rgbStr(shadeC(col, -0.6), 0.5); hc.lineWidth = 0.8; hc.stroke();
      }
    }
  }

  // Behind the head: a bun at the nape, hair down the back.
  function paintBack(ctx, r, h, col, wavy, coily) {
    const st = h.style;
    const lit = (x, y) => clamp(1 - Math.hypot(x - 80, y - 90) / 40, 0, 1);
    if (!h.female) {
      if (st !== 'long') return;
      const hc = hairCanvas();
      hc.beginPath(); hc.moveTo(84, 96); hc.quadraticCurveTo(64, 160, 80, 214); hc.lineTo(112, 210); hc.lineTo(110, 110); hc.closePath();
      hc.fillStyle = rgbStr(shadeC(col, -0.4)); hc.fill();
      strands(hc, r, 300, 30, () => Math.PI / 2 + 0.1, col, { wave: wavy ? 0.5 : 0.05, lit });
      ctx.drawImage(_hairCan, 0, 0); return;
    }
    if (st === 'bun' || st === 'braids') {
      const hc = hairCanvas();
      const bx = 82, by = st === 'braids' ? 96 : 110;
      hc.beginPath(); hc.ellipse(bx, by, 19, 17, -0.3, 0, Math.PI * 2); hc.fillStyle = rgbStr(shadeC(col, -0.35)); hc.fill();
      hc.save(); hc.globalCompositeOperation = 'source-atop'; hc.lineCap = 'round';
      for (let i = 0; i < 70; i++) {
        const a = r() * 6.28, rr = 3 + r() * 15;
        hc.strokeStyle = rgbStr(shadeC(col, -0.45 + r() * 0.4 + lit(bx + Math.cos(a) * rr, by + Math.sin(a) * rr) * 0.4), 0.6);
        hc.lineWidth = 0.8 + r();
        hc.beginPath(); hc.ellipse(bx, by, rr * 1.1, rr * 0.9, -0.3, a, a + 1.2 + r()); hc.stroke();
      }
      hc.restore();
      volume(hc, col, null);
      ctx.drawImage(_hairCan, 0, 0);
    } else if (st === 'loose') {
      const hc = hairCanvas();
      const bot = 250;
      hc.beginPath(); hc.moveTo(88, 70); hc.quadraticCurveTo(48, 140, 56, bot); hc.lineTo(118, bot); hc.lineTo(116, 90); hc.closePath();
      hc.fillStyle = rgbStr(shadeC(col, -0.45)); hc.fill();
      if (coily) coils(hc, r, col, 900, [40, 60, 130, bot], lit);
      else strands(hc, r, 500, 40, (x, y) => Math.PI / 2 + 0.15, col, { wave: wavy ? 0.5 : 0.05, lit, box: [40, 60, 130, bot] });
      ctx.drawImage(_hairCan, 0, 0);
    }
  }

  // Beards: a mass over the jaw in the fashion's shape, whiskers combed down, the lips left clear.
  function paintBeard(ctx, r, h, col, curl, faceCan) {
    const b = h.beard;
    const hc = hairCanvas();
    const down = (x, y) => Math.PI / 2 + (x - 174) * 0.012;
    const lit = (x, y) => clamp(1 - Math.hypot(x - 150, y - 150) / 70, 0, 1) * 0.5;
    const shapes = {
      // whiskers down the cheek in front of the ear, to the jaw
      sideburns: c => { c.moveTo(103, 104); c.lineTo(112, 106); c.quadraticCurveTo(118, 140, 132, 166); c.quadraticCurveTo(128, 180, 118, 176); c.quadraticCurveTo(104, 150, 103, 104); },
      chops: c => { c.moveTo(103, 104); c.lineTo(112, 106); c.quadraticCurveTo(122, 146, 150, 166); c.quadraticCurveTo(150, 180, 136, 186); c.quadraticCurveTo(110, 170, 103, 104); },
      goatee: c => { c.ellipse(176, 189, 14, 14, 0, 0, Math.PI * 2); },
      full: c => {
        c.moveTo(103, 104); c.lineTo(112, 106); c.quadraticCurveTo(120, 150, 150, 170); c.quadraticCurveTo(176, 176, 200, 166);
        c.quadraticCurveTo(208, 156, 209, 142); c.lineTo(213, 146); c.quadraticCurveTo(218, 196, 186, 222);
        c.quadraticCurveTo(160, 234, 136, 214); c.quadraticCurveTo(106, 180, 103, 104);
      },
    };
    const mous = c => { c.moveTo(152, 164); c.quadraticCurveTo(160, 151, 180, 152); c.quadraticCurveTo(200, 150, 206, 162); c.quadraticCurveTo(196, 159, 182, 160); c.quadraticCurveTo(166, 158, 152, 164); };
    if (b === 'stubble') {
      hc.beginPath(); shapes.full(hc); hc.fillStyle = rgbStr(shadeC(col, -0.2), 0.18); hc.fill();
      hc.save(); hc.globalCompositeOperation = 'source-atop';
      for (let i = 0; i < 1600; i++) { hc.fillStyle = rgbStr(shadeC(col, -0.45), 0.3); hc.fillRect(100 + r() * 120, 100 + r() * 130, 0.8, 0.8); }
      hc.restore();
    } else {
      if (b === 'sideburns' || b === 'chops') {
        // whiskers grown down the cheek in front of the ear: locks combed down and a little forward
        const reach = b === 'chops' ? 1 : 0;
        for (let i = 0; i < 6; i++) {
          const t = i / 5;
          lock(hc, r, 102 + t * 11, 98 + t * 4, 106 + t * (14 + reach * 6) + (r() - 0.5) * 3, 156 + t * (6 + reach * 14) + r() * 6, 11 + r() * 3, -2 - r() * 2, col, 0.35 + lit(110, 130));
        }
        hc.save(); hc.globalCompositeOperation = 'source-atop';
        const g = hc.createLinearGradient(100, 100, 140, 180); g.addColorStop(0, 'rgba(0,0,0,0.25)'); g.addColorStop(1, 'rgba(0,0,0,0)');
        hc.fillStyle = g; hc.fillRect(0, 0, W, H); hc.restore();
      } else if (shapes[b]) {
        hc.beginPath(); shapes[b](hc); hc.fillStyle = rgbStr(shadeC(col, -0.32), 0.92); hc.fill();
        strands(hc, r, b === 'full' ? 900 : 420, 9, down, col, { wave: 0.15 + curl * 0.6, coil: curl > 0.7 ? 0.35 : 0, lit, box: [96, 96, 224, 236] });
        hc.save(); hc.globalCompositeOperation = 'source-atop';
        const g = hc.createLinearGradient(0, 150, 0, 232); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.35)');
        hc.fillStyle = g; hc.fillRect(0, 0, W, H); hc.restore();
      }
      if (b === 'full' || b === 'chops' || b === 'goatee' || b === 'moustache') {
        hc.beginPath(); mous(hc); hc.fillStyle = rgbStr(shadeC(col, -0.3), 0.95); hc.fill();
        strands(hc, r, 160, 6, (x, y) => (x < 180 ? Math.PI * 0.68 : Math.PI * 0.3), col, { lit, box: [148, 148, 210, 168] });
      }
      if (b === 'full' || b === 'goatee') {
        // the lower lip shows through
        hc.save(); hc.globalCompositeOperation = 'destination-out'; hc.filter = 'blur(1px)';
        hc.fillStyle = 'rgba(0,0,0,0.9)'; hc.beginPath(); hc.ellipse(176, 169, 12, 3.4, 0.04, 0, Math.PI * 2); hc.fill(); hc.restore();
      }
      // soft outer edge
      hc.save(); hc.globalCompositeOperation = 'destination-in'; hc.filter = 'blur(0.6px)'; hc.drawImage(_hairCan, 0, 0); hc.restore();
    }
    // a beard grows on the face: kept within the face's outline, a few pixels beyond it at most
    if (faceCan) {
      hc.save(); hc.globalCompositeOperation = 'destination-in'; hc.filter = 'blur(2px)';
      for (const [ox, oy] of [[-3, 0], [3, 0], [0, 3], [2, 2], [-2, 2]]) hc.drawImage(faceCan, ox, oy);
      hc.restore();
    }
    ctx.drawImage(_hairCan, 0, 0);
  }

  return { load, ready, paintHead, paintHair, paintOutfit, has, specKey, skinRGB, eyeHex, stageOf, W, H };
})();
