'use strict';
// The globe you zoom out to (ROADMAP, "The flat map made sharp, and a globe to zoom out to", step 1).
//
// An Earth map is a plain grid of longitude and latitude (EARTH_VIEW in mapgen.js), so the same cells,
// provinces, borders and colours the 3D tabletop paints on a flat sheet can be pasted on a ball. The globe
// is a second way of looking through the 3D map's own renderer (js/map3d.js): it draws with the tabletop's
// canvas, textures and paper-atlas shaders (compiled with GLOBE defined, js/map3d-shaders.js), and Map3D
// hands its camera, clicking and projection to it while it is on. So the labels, capitals and markers
// that ask the 3D map where a cell falls on screen land on the ball, and get no answer for the far side.
//
// Step 1 is the globe alone: no relief, towns, models or traffic on it yet, and generated worlds, which do
// not wrap around, keep the flat map. It is behind the map bar's globe button and off until asked for.
//
// Interface only: reads the world, never the simulation's state.

const GLOBE = {
  SEG_LON: 288,     // facets around the ball
  SEG_LAT: 144,     // and from pole to pole
  NEAR: 0.30,       // the closest look: the camera this many radii above the paper
  FILL: 0.80,       // zoomed right out, the ball fills this much of the shorter side of the view
  LAT_N: 80,        // how far north and south the middle of the view may go, degrees
  LAT_S: -62,
  EASE: 11,         // the camera's smoothing, as the tabletop's
  SPIN_FADE: 2.6,   // a spin let go dies away at this rate a second
  SPIN_MIN: 0.6,    // a release slower than this many cells a second does not spin
  LIMB: 0.16,       // a point is hidden when its ground is turned this little (cosine) toward the eye
};

function globeAvailable(world) {
  return !!world && typeof worldKind === 'function' && typeof EARTH_VIEW !== 'undefined' && worldKind(world.model) === 'earth';
}

class Globe {
  constructor(map3d) {
    this.m = map3d;
    this.on = false;         // showing now
    this.available = false;  // this world can be shown on a ball
    this.world = null;
    this.R = 50;
    this.scene = new THREE.Scene();
    this.scene.background = map3d.bgColor;
    this.camera = new THREE.PerspectiveCamera(MAP3D.FOV, 1, 1, 1000);
    this.cam = { tx: 0, tz: 0, d: 100, tilt: 0 };
    this.goal = { tx: 0, tz: 0, d: 100, tilt: 0 };
    this.flatCam = null;
    this.flatGoal = null;
    this.onChange = null;    // set by the interface: called when a new world changes whether the globe can show, or does
    this.lamp = new THREE.Vector3(0, 1, 0);
    this.spin = null;
    this._v = new THREE.Vector3();
    this._w = new THREE.Vector3();
    this.land = null;
    this.sea = null;
    // The wall behind the ball: one sheet across the whole view, drawn first.
    this.ball = new THREE.Vector2(0.5, 1);
    const sheet = new THREE.BufferGeometry();
    sheet.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
    sheet.setIndex([0, 1, 2, 2, 1, 3]);
    this.back = new THREE.Mesh(sheet, new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: MAP3D_GLOBE_BACK_VERT,
      fragmentShader: MAP3D_GLOBE_BACK_FRAG,
      uniforms: { uNoiseTex: { value: map3d.noiseTex }, uBall: { value: this.ball } },
      depthTest: false,
      depthWrite: false,
    }));
    this.back.renderOrder = -1;
    this.back.frustumCulled = false;
    this.scene.add(this.back);
    try { this.wanted = localStorage.getItem('mapGlobe') === 'on'; } catch (e) { this.wanted = false; }
  }

  // ------------------------------------------------------------------ the ball (once per world)
  // Called by Map3D.setWorld once its textures and materials for the new world exist.
  setWorld(world) {
    const m = this.m;
    for (const k of ['land', 'sea']) {
      if (!this[k]) continue;
      this.scene.remove(this[k]);
      this[k].geometry.dispose();
      this[k].material.dispose();
      this[k] = null;
    }
    this.world = world;
    this.available = globeAvailable(world);
    if (!this.available) { this.show(false); if (this.onChange) this.onChange(); return; }

    const { W, H } = world, V = EARTH_VIEW;
    this.R = W / (2 * Math.PI); // a cell on the equator is as wide on the ball as on the tabletop
    this.yTop = (V.latTop - 90) / V.latSpan * H;     // the cell rows where the poles would lie
    this.yBottom = (V.latTop + 90) / V.latSpan * H;

    // The land: the map's own band of latitudes. The sea: the whole ball, the paper caps beyond the map included.
    const uniforms = Object.assign({}, m.terrainMat.uniforms, {
      uPaperBlend: { value: 1 },
      uReliefScale: { value: 0.12 },
      uGlobeLamp: { value: this.lamp },
      uGlobeGrid: { value: new THREE.Vector4(V.lon0, V.latTop, 360 / W, -V.latSpan / H) },
    });
    const landRows = Math.max(8, Math.round(GLOBE.SEG_LAT * V.latSpan / 180));
    this.land = new THREE.Mesh(this.ballGeometry(0, H, landRows), new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      defines: { GLOBE: 1 },
      vertexShader: MAP3D_GLOBE_VERT,
      fragmentShader: MAP3D_TERRAIN_FRAG,
      uniforms,
      depthTest: false,
    }));
    this.sea = new THREE.Mesh(this.ballGeometry(this.yTop, this.yBottom, GLOBE.SEG_LAT), new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      defines: { GLOBE: 1 },
      vertexShader: MAP3D_GLOBE_VERT,
      fragmentShader: MAP3D_OCEAN_FRAG,
      uniforms,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }));
    // The ball is convex and only its near faces are drawn, so nothing needs sorting by depth: land, then sea.
    this.land.renderOrder = 0;
    this.sea.renderOrder = 1;
    this.land.frustumCulled = this.sea.frustumCulled = false;
    this.scene.add(this.land);
    this.scene.add(this.sea);

    Object.assign(this.goal, { tx: W / 2, tz: (V.latTop - 20) / V.latSpan * H, d: this.maxDist(), tilt: 0 });
    this.clampGoal();
    Object.assign(this.cam, this.goal);
    this.spin = null;
    this.show(this.wanted);
    if (this.onChange) this.onChange();
  }

  // A strip of the ball between two cell rows, all the way round, each point carrying its cell.
  ballGeometry(y0, y1, rows) {
    const W = this.world.W, cols = GLOBE.SEG_LON;
    const pos = new Float32Array((cols + 1) * (rows + 1) * 3), uv = new Float32Array((cols + 1) * (rows + 1) * 2);
    const v = this._v;
    let k = 0, q = 0;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const x = i / cols * W, y = y0 + (y1 - y0) * j / rows;
      this.pointAt(x, y, v);
      pos[k++] = v.x; pos[k++] = v.y; pos[k++] = v.z;
      uv[q++] = x; uv[q++] = y;
    }
    const idx = new Uint32Array(cols * rows * 6);
    let n = 0;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1;
      idx[n++] = a; idx[n++] = c; idx[n++] = b; idx[n++] = b; idx[n++] = c; idx[n++] = d;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    return geo;
  }

  // ------------------------------------------------------------------ cells and the ball
  // Where a cell lies on the ball (east is to the right of a viewer who has north up).
  pointAt(x, y, out, radius) {
    const V = EARTH_VIEW, w = this.world;
    const lon = (V.lon0 + x / w.W * 360) * Math.PI / 180, lat = (V.latTop - y / w.H * V.latSpan) * Math.PI / 180;
    const r = radius == null ? this.R : radius, c = Math.cos(lat);
    return out.set(r * c * Math.sin(lon), r * Math.sin(lat), r * c * Math.cos(lon));
  }

  // The cell under a point of the ball's surface: x in 0..W around the world, y by latitude (outside 0..H on the caps).
  cellAt(p) {
    const V = EARTH_VIEW, w = this.world;
    const lat = Math.asin(clamp(p.y / Math.hypot(p.x, p.y, p.z), -1, 1)) * 180 / Math.PI;
    const lon = Math.atan2(p.x, p.z) * 180 / Math.PI;
    return { x: (((lon - V.lon0) % 360 + 360) % 360) / 360 * w.W, z: (V.latTop - lat) / V.latSpan * w.H };
  }

  // The shorter way round the world from cell column a to b.
  around(a, b) {
    const W = this.world.W;
    return ((b - a) % W + W * 1.5) % W - W / 2;
  }

  // ------------------------------------------------------------------ on and off
  // Shows or hides the globe, without touching what the player asked for (see want()).
  show(on) {
    const m = this.m;
    on = !!on && this.available;
    if (on === this.on) return;
    this.on = on;
    if (on) {
      // Start over the place the flat view was looking at, and hand the 3D map this view's camera.
      this.flatCam = m.cam; this.flatGoal = m.goal;
      const at = this.flatCentre();
      this.goal.tx = at.x; this.goal.tz = at.z; this.goal.d = this.maxDist();
      this.clampGoal();
      Object.assign(this.cam, this.goal);
      m.cam = this.cam; m.goal = this.goal;
    } else if (this.flatCam) {
      m.cam = this.flatCam; m.goal = this.flatGoal;
      this.flatCam = this.flatGoal = null;
      if (this.world && m.world === this.world) { m.goal.tx = this.goal.tx; m.goal.tz = this.goal.tz; m.clampGoal(); Object.assign(m.cam, m.goal); }
    }
    this.spin = null;
    m.keys.clear();
    m.dirty = true;
    m.labelsDirty = true;
  }

  // The cell in the middle of the flat view being left: the tabletop's camera, or the 2D map's place in its frame.
  flatCentre() {
    const m = this.m, w = this.world, cv = m.painter && m.painter.canvas;
    if (!m.active && cv) {
      const mr = cv.getBoundingClientRect(), wr = m.wrap.getBoundingClientRect();
      if (mr.width > 0 && mr.height > 0 && wr.width > 0) {
        return {
          x: clamp((wr.left + wr.width / 2 - mr.left) / mr.width, 0, 1) * w.W,
          z: clamp((wr.top + wr.height / 2 - mr.top) / mr.height, 0, 1) * w.H,
        };
      }
    }
    return { x: this.flatGoal.tx, z: this.flatGoal.tz };
  }

  // The player's choice, remembered for the next visit; it takes effect on worlds that can be shown on a ball.
  want(on) {
    this.wanted = !!on;
    try { localStorage.setItem('mapGlobe', this.wanted ? 'on' : 'off'); } catch (e) { /* private window */ }
    this.show(this.wanted);
  }

  // ------------------------------------------------------------------ the camera
  // d is the eye's height above the paper, in cells; (tx, tz) the cell straight beneath it.
  maxDist() {
    const t = Math.tan(MAP3D.FOV * Math.PI / 360) * Math.min(1, this.m.camera.aspect || 1);
    return this.R / Math.sin(Math.atan(t * GLOBE.FILL)) - this.R;
  }

  minDist() {
    return this.R * GLOBE.NEAR;
  }

  clampGoal() {
    if (!this.world) return;
    const g = this.goal, { W, H } = this.world, V = EARTH_VIEW;
    g.d = clamp(g.d, this.minDist(), this.maxDist());
    g.tilt = 0;
    g.tz = clamp(g.tz, (V.latTop - GLOBE.LAT_N) / V.latSpan * H, (V.latTop - GLOBE.LAT_S) / V.latSpan * H);
    // Keep the column inside the map by moving the camera and its goal together round the world.
    const turn = Math.floor(g.tx / W) * W;
    if (turn) { g.tx -= turn; this.cam.tx -= turn; }
  }

  placeCamera(s) {
    const cam = this.camera, aspect = this.m.camera.aspect || 1;
    this.pointAt(s.tx, s.tz, cam.position, this.R + s.d);
    cam.up.set(0, 1, 0);
    cam.lookAt(0, 0, 0);
    const near = Math.max(0.05, s.d * 0.5), far = s.d + this.R * 1.2;
    if (cam.aspect !== aspect || cam.near !== near || cam.far !== far) {
      cam.aspect = aspect; cam.near = near; cam.far = far;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
    // How large the ball stands in the view, for the wall behind it.
    this.ball.set(Math.tan(Math.asin(this.R / (this.R + s.d))) / Math.tan(MAP3D.FOV * Math.PI / 360), aspect);
    // The lamp hangs up and to the left of the viewer, and a little toward them.
    this.lamp.set(-0.52, 0.62, 0.59).normalize().transformDirection(cam.matrixWorld);
  }

  resetView(instant) {
    if (!this.world) return;
    const V = EARTH_VIEW;
    Object.assign(this.goal, { tz: (V.latTop - 20) / V.latSpan * this.world.H, d: this.maxDist(), tilt: 0 });
    this.spin = null;
    this.clampGoal();
    if (instant) Object.assign(this.cam, this.goal);
    this.m.dirty = true;
    this.m.labelsDirty = true;
  }

  // Turn the ball to a nation's homeland and come close enough to see it whole.
  focusNation(game, countryId, instant) {
    const m = this.m, c = game && game.countries[countryId];
    if (!this.world || !c || !c.alive) return;
    const sp = m.painter.countrySpines(game).find(a => a.c.id === countryId);
    const cap = this.world.provinces[c.capital];
    const tx = sp ? sp.x : (cap ? cap.lx + 0.5 : this.world.W / 2);
    const tz = sp ? sp.y : (cap ? cap.ly + 0.5 : this.world.H / 2);
    const span = sp ? Math.max(sp.span, sp.thick * 1.4) : 14;
    this.goal.tx = this.cam.tx + this.around(this.cam.tx, tx);
    this.goal.tz = tz;
    this.goal.d = clamp(span * 2.4 + 18, this.minDist(), this.maxDist() * 0.7);
    this.spin = null;
    this.clampGoal();
    if (instant) Object.assign(this.cam, this.goal);
    m.dirty = true;
    m.labelsDirty = true;
  }

  zoomBy(factor, clientX, clientY) {
    const g = this.goal;
    // Keep the place under the cursor where it is, as the tabletop does: turn the ball by however far that
    // place would slide.
    const p = clientX != null ? this.groundAt(clientX, clientY, Object.assign({}, g)) : null;
    g.d = clamp(g.d * factor, this.minDist(), this.maxDist());
    // (On a ball a turn does not carry every place by the same amount: a few rounds settle it.)
    for (let k = 0; p && k < 4; k++) {
      const q = this.groundAt(clientX, clientY, Object.assign({}, g));
      if (!q) break;
      g.tx += this.around(q.x, p.x); g.tz += p.z - q.z;
    }
    if (clientX != null) this.placeCamera(this.cam);
    this.spin = null;
    this.clampGoal();
    this.m.dirty = true;
    this.m.labelsDirty = true;
  }

  // ------------------------------------------------------------------ spinning by hand
  // How many cells east and south one pixel of the screen is worth, under the middle of the view.
  cellsPerPixel(s) {
    const r = this.m._wrapSize || this.m.measureWrap(), V = EARTH_VIEW, w = this.world;
    const world = 2 * s.d * Math.tan(MAP3D.FOV * Math.PI / 360) / Math.max(1, r.height); // on the paper, in cells at the equator
    const lat = (V.latTop - s.tz / w.H * V.latSpan) * Math.PI / 180;
    return { x: world / Math.max(0.2, Math.cos(lat)), z: world * (180 / Math.PI / this.R) * w.H / V.latSpan };
  }

  dragStart(e) {
    this.spin = null;
    return { globe: true, x: e.clientX, y: e.clientY, moved: false, tx: this.goal.tx, tz: this.goal.tz, k: this.cellsPerPixel(this.goal), trail: [] };
  }

  dragMove(drag, e) {
    const g = this.goal;
    // Where the drag has carried the view, not yet brought back inside the map's columns: the trail keeps
    // this, so a spin across the map's edge is measured rightly.
    const tx = drag.tx - (e.clientX - drag.x) * drag.k.x;
    g.tx = this.cam.tx + this.around(this.cam.tx, tx);
    g.tz = drag.tz - (e.clientY - drag.y) * drag.k.z;
    this.clampGoal();
    // By the events' own clock: a busy frame delays when a move is heard of, not when the hand moved.
    const now = e.timeStamp;
    drag.trail.push({ t: now, tx, tz: g.tz });
    while (drag.trail.length > 2 && now - drag.trail[0].t > 120) drag.trail.shift();
    this.m.dirty = true;
    this.m.labelsDirty = true;
  }

  // Let go while the hand is still moving and the ball keeps turning, slowing down.
  dragEnd(drag, e) {
    const tr = drag.trail, now = e ? e.timeStamp : performance.now();
    if (!drag.moved || tr.length < 2 || now - tr[tr.length - 1].t > 80) return;
    const a = tr[0], b = tr[tr.length - 1], dt = (b.t - a.t) / 1000;
    if (dt < 0.016) return;
    const vx = (b.tx - a.tx) / dt, vz = (b.tz - a.tz) / dt;
    if (Math.hypot(vx, vz) < GLOBE.SPIN_MIN) return;
    // With reduced motion the globe stops where it is let go, as the map's own motion does.
    if (typeof Settings !== 'undefined' && Settings.isReducedMotion && Settings.isReducedMotion()) return;
    this.spin = { vx, vz };
  }

  // ------------------------------------------------------------------ a frame
  // Stands in for Map3D.frameMap while the globe is on.
  frame(t) {
    const m = this.m;
    const dt = Math.min(0.08, ((t - (m.last || t)) || 16) / 1000);
    m.last = t;
    const g = this.goal, c = this.cam;

    // The same keys as the tabletop turn the ball.
    if (m.keys.size && !(typeof UI !== 'undefined' && UI.modalOpen())) {
      let dx = 0, dz = 0;
      if (m.keys.has('KeyA') || m.keys.has('ArrowLeft')) dx -= 1;
      if (m.keys.has('KeyD') || m.keys.has('ArrowRight')) dx += 1;
      if (m.keys.has('KeyW') || m.keys.has('ArrowUp')) dz -= 1;
      if (m.keys.has('KeyS') || m.keys.has('ArrowDown')) dz += 1;
      if (dx || dz) {
        const len = Math.hypot(dx, dz), k = this.cellsPerPixel(g), px = 520 * dt;
        g.tx += dx / len * px * k.x; g.tz += dz / len * px * k.z;
        this.spin = null;
        this.clampGoal();
        m.dirty = true; m.labelsDirty = true;
      }
    }
    if (this.spin) {
      const s = this.spin, fade = Math.exp(-dt * GLOBE.SPIN_FADE);
      g.tx += s.vx * dt; g.tz += s.vz * dt;
      s.vx *= fade; s.vz *= fade;
      const before = g.tz;
      this.clampGoal();
      if (g.tz !== before) s.vz = 0;
      if (Math.hypot(s.vx, s.vz) < GLOBE.SPIN_MIN * 0.5) this.spin = null;
      m.dirty = true; m.labelsDirty = true;
    }

    const k = m.softwareGL ? 1 : 1 - Math.exp(-dt * GLOBE.EASE);
    let moving = false;
    for (const key of ['tx', 'tz', 'd']) {
      const diff = g[key] - c[key];
      if (Math.abs(diff) > 1e-3 * (key === 'd' ? c.d : 1)) { c[key] += diff * k; moving = k < 1; }
      else c[key] = g[key];
    }
    if (!m.softwareGL) m.adaptResolution(moving, dt, t);

    // The label layer's moving overlays (trade lines, pulses, war) redraw at their own pace, as on the tabletop.
    const flowAnim = typeof UI !== 'undefined' && (UI.mapMode === 'trade' || UI.mapMode === 'capital');
    const pulseAnim = typeof UI !== 'undefined' && UI.labels && UI.labels.hasActivePulses && UI.labels.hasActivePulses();
    const warAnim = typeof wvHasActiveAnim === 'function' && typeof App !== 'undefined' && wvHasActiveAnim(App.game);
    const overlayAnim = flowAnim || pulseAnim || warAnim;
    const overlayStep = pulseAnim ? 40 : (warAnim ? 65 : 80);
    const needGL = moving || m.dirty;
    const needLabels = moving || m.labelsDirty || (overlayAnim && (!m._lastTradeDraw || t - m._lastTradeDraw >= overlayStep));
    if (!needGL && !needLabels) return;

    if (needGL) {
      m.dirty = false;
      if (m.sharedUniforms) m.sharedUniforms.uTime.value = t * 0.001;
      m.bgColor.setRGB(0.095, 0.056, 0.030);
      const t0 = performance.now();
      this.placeCamera(c);
      m.gl.render(this.scene, this.camera);
      const ms = performance.now() - t0;
      m._renderMs = m._renderMs == null ? ms : m._renderMs * 0.7 + ms * 0.3;
    }
    if (needLabels) {
      m.labelsDirty = false;
      if (overlayAnim) m._lastTradeDraw = t;
      if (m.onView) m.onView();
    }
  }

  // ------------------------------------------------------------------ picking and projection
  // Where the line of sight through a point of the screen meets the ball: its cell, or null beside the ball.
  groundAt(clientX, clientY, camState) {
    if (camState) this.placeCamera(camState);
    const m = this.m;
    m.ray.setFromCamera(m.ndc(clientX, clientY), this.camera);
    const o = m.ray.ray.origin, d = m.ray.ray.direction;
    const b = o.dot(d), disc = b * b - (o.lengthSq() - this.R * this.R);
    if (disc < 0) return null;
    const s = -b - Math.sqrt(disc);
    if (s < 0) return null;
    return this.cellAt(this._w.copy(d).multiplyScalar(s).add(o));
  }

  provinceAt(clientX, clientY) {
    if (!this.world) return -1;
    const p = this.groundAt(clientX, clientY, this.cam);
    if (!p || p.z < 0 || p.z > this.world.H) return -1;
    return sampleWarpProvince(this.world, this.m.seed, p.x, p.z);
  }

  // Where a cell falls on screen; null when the ball hides it (the far side, and the last sliver at the edge).
  project(x, y) {
    const v = this.pointAt(x, y, this._v), eye = this.camera.position;
    const ex = eye.x - v.x, ey = eye.y - v.y, ez = eye.z - v.z;
    if ((ex * v.x + ey * v.y + ez * v.z) / (Math.hypot(ex, ey, ez) * this.R) < GLOBE.LIMB) return null;
    v.project(this.camera);
    const r = this.m._wrapSize || this.m.measureWrap();
    return [(v.x + 1) / 2 * r.width, (1 - v.y) / 2 * r.height];
  }

  // Pixels to a cell at this place. Toward the ball's edge the ground turns away and a cell is squeezed
  // one way more than the other: the smaller of its two sides is given, so names and marks shrink and fade
  // there instead of piling up. (East to west is measured over a cell's width at the equator: cells narrow
  // toward the poles on the ball, and the map's own cells do with them.)
  scaleAt(x, y) {
    const a = this.project(x, y);
    if (!a) return 0;
    const ax = a[0], ay = a[1], V = EARTH_VIEW;
    const b = this.project(x, y + 0.5);
    if (!b) return 0;
    const ns = Math.hypot(b[0] - ax, b[1] - ay) * 2;
    const lat = (V.latTop - y / this.world.H * V.latSpan) * Math.PI / 180;
    const c = this.project(x + 0.5 / Math.max(0.05, Math.cos(lat)), y);
    return c ? Math.min(ns, Math.hypot(c[0] - ax, c[1] - ay) * 2) : 0;
  }
}
