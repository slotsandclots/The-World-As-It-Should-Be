'use strict';
// The 3D tabletop map (ROADMAP, "The graphics-card map", first pass).
//
// It wraps the 2D painter rather than replacing it: MapRenderer keeps painting
// every map mode, border, glow and occupation stripe into its canvas, and that
// canvas becomes the texture of a terrain mesh raised by the world's heights.
// Borders are part of the texture on the one surface, so switching map modes
// only re-uploads the texture: nothing can z-fight or flicker. Land rises with
// height, the sea floor sinks with depth, and a translucent ocean sits at sea
// level. The camera looks down at a tilt that grows shallower as it zooms in.
//
// Interface only: it reads the world and the painted canvas and changes nothing.
// Without WebGL (or without Three.js) the game keeps the flat 2D map.

const MAP3D = {
  RELIEF: 8,          // height of the highest smooth summit, in tiles (exaggerated, as on a tabletop map)
  RIDGES: 3.2,        // extra height of ridges and peaks in the highlands (decoration: the simulation never sees it)
  RELIEF_POW: 1.6,    // flatter lowlands, steeper mountains
  DEPTH: 3.5,         // depth of the deepest sea floor, in tiles
  SHORE: 0.06,        // land is lifted, and sea pushed down, this far near the coast so the painted coast stays dry
  MAX_VERTS: 260000,  // terrain resolution cap (up to three vertices per tile)
  FOV: 38,
  PITCH_FAR: 56,      // degrees above the horizon, zoomed out
  PITCH_NEAR: 30,     // ... and zoomed all the way in
  TILT_RANGE: 22,     // how far right-drag can tilt from that
  MIN_DIST: 24,       // closest zoom, in tiles from the ground
  EASE: 9,            // camera smoothing (higher is snappier)
  RELIEF_SHADE: 0.3,  // how much of the painted hill-shading to keep in 3D (real light does the rest)
};

function map3dAvailable() {
  if (typeof THREE === 'undefined') return false;
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch (e) { return false; }
}

class Map3D {
  constructor(wrap, painter) {
    this.wrap = wrap; this.painter = painter;
    this.active = false; this.world = null;
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'map3d';
    this.canvas.className = 'hidden';
    wrap.appendChild(this.canvas);
    const R = this.gl = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    R.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    R.outputColorSpace = THREE.SRGBColorSpace;
    R.toneMapping = THREE.ACESFilmicToneMapping;
    R.toneMappingExposure = 1.05;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0c1a27);
    this.scene.fog = new THREE.Fog(0x0c1a27, 400, 1200);
    this.camera = new THREE.PerspectiveCamera(MAP3D.FOV, 1, 0.5, 4000);
    // Warm low sun from the south-west, cool sky light, a little bounce from the ground.
    const sun = this.sun = new THREE.DirectionalLight(0xffdcaa, 2.6);
    this.scene.add(sun); this.scene.add(sun.target);
    this.scene.add(new THREE.HemisphereLight(0xbfd6ff, 0x3a2f22, 0.6));
    this.scene.environment = this.skyEnvironment();
    this.ray = new THREE.Raycaster();
    this.cam = { tx: 0, tz: 0, d: 100, tilt: 0 };   // where the camera is
    this.goal = { tx: 0, tz: 0, d: 100, tilt: 0 };  // where it is easing to
    this.dirty = true;
    this.bindInput();
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => this.resize()).observe(wrap);
    window.addEventListener('resize', () => this.resize());
    const loop = t => { this.frame(t); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  // A soft gradient sky as the environment, so the sea has something to reflect.
  skyEnvironment() {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128;
    const x = c.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, '#9fbfe0'); gr.addColorStop(0.48, '#e8dcc0'); gr.addColorStop(0.52, '#3a4a58'); gr.addColorStop(1, '#141c24');
    x.fillStyle = gr; x.fillRect(0, 0, 256, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping; tex.colorSpace = THREE.SRGBColorSpace;
    const pm = new THREE.PMREMGenerator(this.gl);
    const env = pm.fromEquirectangular(tex).texture;
    tex.dispose(); pm.dispose();
    return env;
  }

  // ------------------------------------------------------------------ world
  setWorld(world) {
    this.world = world;
    const { W, H } = world;
    if (this.terrain) { this.scene.remove(this.terrain); this.terrain.geometry.dispose(); }
    if (this.ocean) { this.scene.remove(this.ocean); this.ocean.geometry.dispose(); }
    // A new texture per world: the painted canvas changes size with the world.
    if (this.tex) this.tex.dispose();
    if (this.terrain) this.terrain.material.dispose();
    this.tex = new THREE.CanvasTexture(this.painter.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = Math.min(8, this.gl.capabilities.getMaxAnisotropy());
    this.tex.minFilter = THREE.LinearMipmapLinearFilter;
    this.tex.needsUpdate = true;
    // Terrain resolution: up to three vertices per tile, fewer on big maps.
    let per = 3;
    while ((W * per + 1) * (H * per + 1) > MAP3D.MAX_VERTS && per > 1) per -= 0.25;
    const GX = Math.round(W * per), GZ = Math.round(H * per);
    const hs = this.smoothHeights(world);
    this.hs = hs;
    const pos = new Float32Array((GX + 1) * (GZ + 1) * 3), uv = new Float32Array((GX + 1) * (GZ + 1) * 2);
    let k = 0, u = 0;
    for (let j = 0; j <= GZ; j++) for (let i = 0; i <= GX; i++) {
      const x = i / GX * W, z = j / GZ * H;
      pos[k++] = x; pos[k++] = this.elevation(x, z); pos[k++] = z;
      uv[u++] = i / GX; uv[u++] = 1 - j / GZ;
    }
    const idx = new Uint32Array(GX * GZ * 6);
    let q = 0;
    for (let j = 0; j < GZ; j++) for (let i = 0; i < GX; i++) {
      const a = j * (GX + 1) + i, b = a + 1, c = a + GX + 1, d = c + 1;
      idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    this.terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: this.tex, roughness: 0.93, metalness: 0, envMapIntensity: 0.35 }));
    this.scene.add(this.terrain);
    // The sea at sea level: translucent, glossy, slightly tinted; the painted sea floor shows through.
    const og = new THREE.PlaneGeometry(W * 1.6, H * 1.6);
    og.rotateX(-Math.PI / 2); og.translate(W / 2, 0, H / 2);
    this.ocean = new THREE.Mesh(og, new THREE.MeshStandardMaterial({ color: 0x1d4a66, transparent: true, opacity: 0.42, roughness: 0.16, metalness: 0.05, envMapIntensity: 1.0, depthWrite: false }));
    this.ocean.renderOrder = 1;
    this.scene.add(this.ocean);
    // From the north-west, low, as on a shaded relief map: across the slopes, not from behind the viewer.
    this.sun.position.set(W * 0.5 - Math.max(W, H) * 0.55, Math.max(W, H) * 0.42, H * 0.5 - Math.max(W, H) * 0.45);
    this.sun.target.position.set(W / 2, 0, H / 2);
    this.scene.fog.near = Math.max(W, H) * 1.4; this.scene.fog.far = Math.max(W, H) * 3.2;
    this.resetView(true);
  }

  // Heights per tile, softened once so slopes read as terrain rather than steps.
  smoothHeights(world) {
    const { W, H, height } = world, out = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let s = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        const w = dx || dy ? 1 : 2;
        s += height[yy * W + xx] * w; n += w;
      }
      out[y * W + x] = s / n;
    }
    return out;
  }

  // Height of the ground at a point in tile coordinates (x across, z down the map).
  elevation(x, z) {
    const { W, H } = this.world, hs = this.hs;
    const fx = clamp(x - 0.5, 0, W - 1), fz = clamp(z - 0.5, 0, H - 1);
    const x0 = Math.floor(fx), z0 = Math.floor(fz), x1 = Math.min(W - 1, x0 + 1), z1 = Math.min(H - 1, z0 + 1);
    const ax = fx - x0, az = fz - z0;
    const h = (hs[z0 * W + x0] * (1 - ax) + hs[z0 * W + x1] * ax) * (1 - az) + (hs[z1 * W + x0] * (1 - ax) + hs[z1 * W + x1] * ax) * az;
    let y = h > 0 ? Math.pow(h, MAP3D.RELIEF_POW) * MAP3D.RELIEF : h * MAP3D.DEPTH;
    // Ridged detail, growing with altitude, so highlands read as ranges rather than domes.
    if (h > 0.28) {
      const ridge = (f, sd) => 1 - Math.abs(vnoise(x * f, z * f, sd) * 2 - 1);
      const r = ridge(0.28, 71) * 0.65 + ridge(0.7, 72) * 0.35;
      const k = clamp((h - 0.28) / 0.5, 0, 1);
      y += r * r * k * k * MAP3D.RIDGES;
    }
    // Follow the painted coastline: land pixels stay above the water, sea pixels below it.
    const P = this.painter;
    if (P.pix) {
      const px = clamp(Math.floor(x / W * P.FW), 0, P.FW - 1), py = clamp(Math.floor(z / H * P.FH), 0, P.FH - 1);
      y = P.pix[py * P.FW + px] >= 0 ? Math.max(y, MAP3D.SHORE) : Math.min(y, -MAP3D.SHORE * 1.5);
    }
    return y;
  }

  // The painter repainted (a new month, a new map mode): upload the texture.
  textureChanged() { if (this.tex) { this.tex.needsUpdate = true; this.dirty = true; } }

  // ------------------------------------------------------------------ on and off
  setActive(on) {
    this.active = !!on;
    this.canvas.classList.toggle('hidden', !this.active);
    const inner = document.getElementById('map-inner');
    if (inner) inner.style.visibility = this.active ? 'hidden' : '';
    this.painter.reliefShade = this.active ? MAP3D.RELIEF_SHADE : 1;
    this.resize();
    this.dirty = true;
  }

  resize() {
    const r = this.wrap.getBoundingClientRect();
    if (!r.width || !r.height) return;
    this.gl.setSize(r.width, r.height, false);
    this.canvas.style.width = r.width + 'px'; this.canvas.style.height = r.height + 'px';
    this.camera.aspect = r.width / r.height;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  // ------------------------------------------------------------------ camera
  maxDist() {
    if (!this.world) return 200;
    const { W, H } = this.world, t = Math.tan(MAP3D.FOV * Math.PI / 360);
    return Math.max(H / (2 * t), W / (2 * t * Math.max(0.3, this.camera.aspect))) * 1.02;
  }

  // Zooming in lowers the camera toward the ground; right-drag adds or removes tilt.
  pitchFor(d, tilt) {
    const k = clamp((d - MAP3D.MIN_DIST) / (this.maxDist() - MAP3D.MIN_DIST), 0, 1);
    const ease = Math.sqrt(k);
    return clamp(MAP3D.PITCH_NEAR + (MAP3D.PITCH_FAR - MAP3D.PITCH_NEAR) * ease + tilt, 18, 88) * Math.PI / 180;
  }

  placeCamera(s) {
    const ph = this.pitchFor(s.d, s.tilt);
    const ground = this.world ? Math.max(0, this.elevation(s.tx, s.tz)) : 0;
    this.camera.position.set(s.tx, ground + s.d * Math.sin(ph), s.tz + s.d * Math.cos(ph));
    this.camera.lookAt(s.tx, ground, s.tz);
    this.camera.updateMatrixWorld();
  }

  clampGoal() {
    if (!this.world) return;
    const g = this.goal, { W, H } = this.world;
    g.d = clamp(g.d, MAP3D.MIN_DIST, this.maxDist());
    g.tx = clamp(g.tx, 0, W); g.tz = clamp(g.tz, 0, H);
    g.tilt = clamp(g.tilt, -MAP3D.TILT_RANGE, MAP3D.TILT_RANGE);
  }

  resetView(instant) {
    if (!this.world) return;
    const { W, H } = this.world;
    Object.assign(this.goal, { tx: W / 2, tz: H / 2 + H * 0.06, d: this.maxDist() * 0.92, tilt: 0 });
    if (instant) Object.assign(this.cam, this.goal);
    this.dirty = true;
  }

  zoomBy(factor, clientX, clientY) {
    const g = this.goal, old = g.d;
    g.d = clamp(g.d * factor, MAP3D.MIN_DIST, this.maxDist());
    // Zoom toward the point under the cursor, so it stays put.
    if (clientX != null) {
      const p = this.groundAt(clientX, clientY);
      if (p) { const k = 1 - g.d / old; g.tx += (p.x - g.tx) * k; g.tz += (p.z - g.tz) * k; }
    }
    this.clampGoal(); this.dirty = true;
  }

  zoomButton(which) {
    const r = this.wrap.getBoundingClientRect();
    if (which === 'reset') this.resetView(false);
    else this.zoomBy(which === 'in' ? 1 / 1.5 : 1.5, r.left + r.width / 2, r.top + r.height / 2);
  }

  frame(t) {
    if (!this.active || !this.world) { this.last = t; return; }
    const dt = Math.min(0.1, ((t - (this.last || t)) || 16) / 1000); this.last = t;
    const c = this.cam, g = this.goal, k = 1 - Math.exp(-dt * MAP3D.EASE);
    let moving = false;
    for (const key of ['tx', 'tz', 'd', 'tilt']) {
      const diff = g[key] - c[key];
      if (Math.abs(diff) > 1e-3 * (key === 'd' ? c.d : 1)) { c[key] += diff * k; moving = true; } else c[key] = g[key];
    }
    if (!moving && !this.dirty) return;
    this.dirty = false;
    this.placeCamera(c);
    this.gl.render(this.scene, this.camera);
    if (this.onView) this.onView();
  }

  // ------------------------------------------------------------------ picking and projection
  ndc(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    return new THREE.Vector2((clientX - r.left) / r.width * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
  }

  // The point on the sea-level plane under the cursor (for panning and zooming).
  groundAt(clientX, clientY, camState) {
    if (camState) this.placeCamera(camState);
    this.ray.setFromCamera(this.ndc(clientX, clientY), this.camera);
    const o = this.ray.ray.origin, d = this.ray.ray.direction;
    if (Math.abs(d.y) < 1e-6) return null;
    const t = -o.y / d.y;
    if (t < 0) return null;
    return { x: o.x + d.x * t, z: o.z + d.z * t };
  }

  // Which province is under the cursor, by finding where the ray meets the terrain.
  provinceAt(clientX, clientY) {
    if (!this.terrain) return -1;
    this.placeCamera(this.cam);
    this.ray.setFromCamera(this.ndc(clientX, clientY), this.camera);
    const hit = this.ray.intersectObject(this.terrain, false)[0];
    if (!hit || !hit.uv) return -1;
    const P = this.painter;
    const px = clamp(Math.floor(hit.uv.x * P.FW), 0, P.FW - 1), py = clamp(Math.floor((1 - hit.uv.y) * P.FH), 0, P.FH - 1);
    return P.pix[py * P.FW + px];
  }

  // Map tile coordinates to the label overlay (pixels inside the map area), on the ground.
  project(x, y) {
    const v = new THREE.Vector3(x, Math.max(0, this.elevation(x, y)), y).project(this.camera);
    if (v.z > 1 || v.z < -1) return null;
    const r = this.wrap.getBoundingClientRect();
    return [(v.x + 1) / 2 * r.width, (1 - v.y) / 2 * r.height];
  }

  // Screen pixels per map tile near a point, for sizing labels with perspective.
  scaleAt(x, y) {
    const a = this.project(x, y), b = this.project(x + 1, y);
    return a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : 0;
  }

  // ------------------------------------------------------------------ input
  bindInput() {
    const cv = this.canvas;
    let drag = null;
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('wheel', e => {
      e.preventDefault(); e.stopPropagation();
      this.zoomBy(Math.exp(e.deltaY * 0.0015), e.clientX, e.clientY);
    }, { passive: false });
    cv.addEventListener('pointerdown', e => {
      if (!this.world) return;
      const tilt = e.button === 2 || e.shiftKey;
      drag = { x: e.clientX, y: e.clientY, tilt, moved: false, tilt0: this.goal.tilt, ground: tilt ? null : this.groundAt(e.clientX, e.clientY, this.cam) };
      cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener('pointermove', e => {
      if (typeof UI !== 'undefined' && !drag) UI.onMapMove(e);
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      drag.moved = true;
      this.wrap.classList.add('panning');
      if (drag.tilt) { this.goal.tilt = drag.tilt0 - dy * 0.15; this.clampGoal(); this.dirty = true; return; }
      // Keep the ground point that was grabbed under the cursor.
      if (!drag.ground) return;
      const now = this.groundAt(e.clientX, e.clientY, this.cam);
      if (!now) return;
      const sx = drag.ground.x - now.x, sz = drag.ground.z - now.z;
      this.cam.tx += sx; this.cam.tz += sz; this.goal.tx = this.cam.tx; this.goal.tz = this.cam.tz;
      this.clampGoal(); this.cam.tx = this.goal.tx; this.cam.tz = this.goal.tz;
      this.dirty = true;
    });
    const end = e => {
      if (drag && drag.moved && typeof UI !== 'undefined') { UI.suppressClick = true; setTimeout(() => { UI.suppressClick = false; }, 0); }
      drag = null; this.wrap.classList.remove('panning');
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    cv.addEventListener('click', e => { if (typeof UI !== 'undefined') UI.onMapClick(e); });
    cv.addEventListener('mouseleave', () => { const t = document.getElementById('map-tooltip'); if (t) t.classList.add('hidden'); });
  }
}
