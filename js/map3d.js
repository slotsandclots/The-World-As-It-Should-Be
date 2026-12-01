'use strict';
// The WebGL 2 cartographic & 3D relief map (ROADMAP, "The graphics-card map").
//
// Province geometry, heights, rivers and biomes upload to the GPU once per world;
// each month, map-mode switch or selection only updates a tiny 32 KB per-province
// lookup table (<0.05 ms). GLSL3 shaders evaluate exact sub-pixel domain-warped
// coastlines, razor-sharp borders, biomes, relief lighting, living sunlit ocean
// and an antique parchment atlas that smoothly crossfade with zoom (Victoria-style
// paper atlas zoomed out <-> Imperator-style sculpted physical relief zoomed in).
//
// Interface only: reads world and game state without altering the simulation.
// Without WebGL 2 (or via the "2D" button) the flat 2D canvas renderer stays available.

const MAP3D = {
  RELIEF: 4.5,        // height of the highest smooth summit, in tiles
  RIDGES: 1.6,        // extra height of alpine ridges and peaks (visual only)
  RELIEF_POW: 1.45,   // flatter lowlands, natural mountain slopes
  DEPTH: 2.2,         // depth of the deepest sea floor, in tiles
  SHORE: 0.06,        // small shoreline lift/drop so painted land stays dry above sea level
  MAX_VERTS: 260000,  // terrain mesh vertex budget
  MAX_PROVS: 2048,    // GPU per-province lookup table capacity
  FOV: 38,
  PITCH_FAR: 66,      // degrees above horizon zoomed out (near-top-down atlas view)
  PITCH_NEAR: 30,     // degrees above horizon zoomed in (tactical relief tabletop view)
  TILT_RANGE: 24,     // right-/shift-drag tilt offset range
  MIN_DIST: 20,       // closest zoom, in tiles from ground
  EASE: 9.5,          // camera smoothing
};

function map3dAvailable() {
  if (typeof THREE === 'undefined' || typeof MAP3D_TERRAIN_FRAG === 'undefined') return false;
  try {
    const c = document.createElement('canvas');
    return !!c.getContext('webgl2');
  } catch (e) { return false; }
}

class Map3D {
  constructor(wrap, painter) {
    this.wrap = wrap;
    this.painter = painter;
    this.active = false;
    this.world = null;
    this.seed = 0;
    this.styleMode = 'auto'; // 'auto' | 'paper' | 'relief'
    this.lastOpts = null;
    this.lastGame = null;
    this._ownerSig = null;
    this.oceanBasins = null;

    this.canvas = document.createElement('canvas');
    this.canvas.id = 'map3d';
    this.canvas.className = 'hidden';
    wrap.appendChild(this.canvas);

    const R = this.gl = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    if (!R.capabilities.isWebGL2) {
      R.dispose();
      this.canvas.remove();
      throw new Error('WebGL 2 is required for the shader map');
    }
    const glCtx = R.getContext(), dbg = glCtx && glCtx.getExtension('WEBGL_debug_renderer_info');
    const renStr = dbg ? String(glCtx.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
    this.softwareGL = /SwiftShader|llvmpipe|Software|Basic Render/i.test(renStr);
    R.setPixelRatio(this.softwareGL ? 0.5 : Math.min(2, window.devicePixelRatio || 1));

    this.scene = new THREE.Scene();
    this.bgColor = new THREE.Color(0x6e8187);
    this.scene.background = this.bgColor;
    this.camera = new THREE.PerspectiveCamera(MAP3D.FOV, 1, 0.5, 4500);
    this.ray = new THREE.Raycaster();
    this.cam = { tx: 0, tz: 0, d: 100, tilt: 0 };
    this.goal = { tx: 0, tz: 0, d: 100, tilt: 0 };
    this.dirty = true;
    this.labelsDirty = true;
    this.hasSelection = false;

    // Reusable 32 KB per-province lookup texture (2048 x 4 RGBA8).
    this.provTableData = new Uint8Array(MAP3D.MAX_PROVS * 4 * 4);
    this.provTableTex = new THREE.DataTexture(this.provTableData, MAP3D.MAX_PROVS, 4, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.provTableTex.minFilter = THREE.NearestFilter;
    this.provTableTex.magFilter = THREE.NearestFilter;
    this.provTableTex.wrapS = THREE.ClampToEdgeWrapping;
    this.provTableTex.wrapT = THREE.ClampToEdgeWrapping;
    this.provTableTex.generateMipmaps = false;
    this.provTableTex.flipY = false;
    this.provTableTex.needsUpdate = true;

    // Seamless 256x256 procedural noise texture (fBm, ridged strata, paper fiber, fine grain).
    const noiseData = buildProceduralNoiseData(256);
    this.noiseTex = new THREE.DataTexture(noiseData, 256, 256, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.noiseTex.minFilter = THREE.LinearFilter;
    this.noiseTex.magFilter = THREE.LinearFilter;
    this.noiseTex.wrapS = THREE.RepeatWrapping;
    this.noiseTex.wrapT = THREE.RepeatWrapping;
    this.noiseTex.generateMipmaps = false;
    this.noiseTex.flipY = false;
    this.noiseTex.needsUpdate = true;

    this.sunDir = new THREE.Vector3(-0.56, 0.72, -0.42).normalize();
    this.fogColor = new THREE.Color(0x9fb0b4);
    this.fogRange = new THREE.Vector2(300, 900);
    this.sharedUniforms = null;
    this._lastAnimRender = 0;

    this.bindInput();
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => this.resize()).observe(wrap);
    window.addEventListener('resize', () => this.resize());
    const loop = t => { this.frame(t); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  // ------------------------------------------------------------------ style & zoom blend
  setStyleMode(mode) {
    if (mode !== 'auto' && mode !== 'paper' && mode !== 'relief') mode = 'auto';
    this.styleMode = mode;
    this.dirty = true;
    this.labelsDirty = true;
  }

  // 0 = sculpted Imperator physical relief, 1 = antique Victoria parchment atlas.
  paperBlend() {
    if (this.styleMode === 'paper') return 1;
    if (this.styleMode === 'relief') return 0;
    if (!this.world) return 1;
    const span = Math.max(1, this.maxDist() - MAP3D.MIN_DIST);
    const z = clamp((this.cam.d - MAP3D.MIN_DIST) / span, 0, 1);
    const t = clamp((z - 0.24) / 0.34, 0, 1);
    return t * t * (3 - 2 * t);
  }

  // Vertical relief gently embosses down as you zoom out into the flat paper chart.
  reliefScale() {
    return 1 - this.paperBlend() * 0.62;
  }

  // ------------------------------------------------------------------ world upload (once per world)
  setWorld(world) {
    this.world = world;
    this._ownerSig = null;
    const { W, H, height, provOf } = world;
    const N = W * H;
    this.seed = hashString(String(world.seed)) & 0xffff;

    // Dispose previous world's GPU meshes and textures.
    if (this.terrain) { this.scene.remove(this.terrain); this.terrain.geometry.dispose(); this.terrain.material.dispose(); }
    if (this.ocean) { this.scene.remove(this.ocean); this.ocean.geometry.dispose(); this.ocean.material.dispose(); }
    if (this.tileStaticTex) this.tileStaticTex.dispose();
    if (this.tileFieldsTex) this.tileFieldsTex.dispose();
    if (this.borderDistTex) this.borderDistTex.dispose();

    // 1. Static tile fields computed once per world: coasts, rivers, biomes, ocean basins.
    const { seaD, landD } = buildCoastFields(world);
    this.landD = landD;
    this.oceanBasins = findOceanBasins(world, seaD);
    const rivers = buildRiverField(world, landD, this.seed);
    const biome = buildBiomeField(world, landD, this.seed);

    const staticData = new Uint8Array(N * 4);
    const fieldsData = new Uint8Array(N * 4);
    for (let i = 0; i < N; i++) {
      const o4 = i * 4;
      const enc = provOf[i] >= 0 ? provOf[i] + 1 : 0;
      staticData[o4] = enc & 0xff;
      staticData[o4 + 1] = (enc >> 8) & 0xff;
      staticData[o4 + 2] = 0;
      staticData[o4 + 3] = 255;

      fieldsData[o4] = Math.round(clamp((height[i] + 1) * 0.5, 0, 1) * 255);
      fieldsData[o4 + 1] = Math.round(clamp(seaD[i] / 36, 0, 1) * 255);
      fieldsData[o4 + 2] = rivers[i];
      fieldsData[o4 + 3] = biome[i];
    }

    const mkTex = (data, filter) => {
      const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
      tex.minFilter = filter;
      tex.magFilter = filter;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.generateMipmaps = false;
      tex.flipY = false;
      tex.needsUpdate = true;
      return tex;
    };
    this.tileStaticTex = mkTex(staticData, THREE.NearestFilter);
    this.tileFieldsTex = mkTex(fieldsData, THREE.LinearFilter);
    this.borderDistData = new Uint8Array(N * 4);
    this.borderDistData.fill(255);
    this.borderDistTex = mkTex(this.borderDistData, THREE.LinearFilter);

    // 2. Raised 3D terrain mesh aligned with warped coastlines.
    let per = 3;
    while ((W * per + 1) * (H * per + 1) > MAP3D.MAX_VERTS && per > 1) per -= 0.25;
    const GX = Math.round(W * per), GZ = Math.round(H * per);
    this.hs = this.smoothHeights(world);
    const pos = new Float32Array((GX + 1) * (GZ + 1) * 3);
    let k = 0;
    for (let j = 0; j <= GZ; j++) for (let i = 0; i <= GX; i++) {
      const x = i / GX * W, z = j / GZ * H;
      pos[k++] = x;
      pos[k++] = this.rawElevation(x, z);
      pos[k++] = z;
    }
    const idx = new Uint32Array(GX * GZ * 6);
    let q = 0;
    for (let j = 0; j < GZ; j++) for (let i = 0; i < GX; i++) {
      const a = j * (GX + 1) + i, b = a + 1, c = a + GX + 1, d = c + 1;
      idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();

    const maxSpan = Math.max(W, H);
    this.fogRange.set(maxSpan * 1.15, maxSpan * 2.8);

    const common = {
      uWorldSize: { value: new THREE.Vector2(W, H) },
      uMaxTile: { value: new THREE.Vector2(W - 1, H - 1) },
      uSeed: { value: this.seed },
      uTime: { value: 0 },
      uPaperBlend: { value: 1 },
      uTileStatic: { value: this.tileStaticTex },
      uTileFields: { value: this.tileFieldsTex },
      uNoiseTex: { value: this.noiseTex },
      uSunDir: { value: this.sunDir },
      uFogColor: { value: this.fogColor },
      uFogRange: { value: this.fogRange },
    };
    this.sharedUniforms = common;

    this.terrainMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: MAP3D_TERRAIN_VERT,
      fragmentShader: MAP3D_TERRAIN_FRAG,
      uniforms: Object.assign({}, common, {
        uBorderDist: { value: this.borderDistTex },
        uProvTable: { value: this.provTableTex },
        uSelectedOwner: { value: -1 },
        uPlayerOwner: { value: -1 },
        uMapModeType: { value: 0 },
      }),
    });
    this.terrain = new THREE.Mesh(geo, this.terrainMat);
    this.scene.add(this.terrain);

    // 3. Ocean plane at sea level extending generously beyond the map borders.
    const og = new THREE.PlaneGeometry(W * 2.4, H * 2.4);
    og.rotateX(-Math.PI / 2);
    og.translate(W / 2, 0, H / 2);
    this.oceanMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: MAP3D_OCEAN_VERT,
      fragmentShader: MAP3D_OCEAN_FRAG,
      uniforms: Object.assign({}, common),
      transparent: true,
      depthWrite: false,
    });
    this.ocean = new THREE.Mesh(og, this.oceanMat);
    this.ocean.renderOrder = 1;
    this.scene.add(this.ocean);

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

  // Unscaled terrain elevation at tile coordinates (x across, z down).
  rawElevation(x, z) {
    const { W, H } = this.world, hs = this.hs;
    const fx = clamp(x - 0.5, 0, W - 1), fz = clamp(z - 0.5, 0, H - 1);
    const x0 = Math.floor(fx), z0 = Math.floor(fz), x1 = Math.min(W - 1, x0 + 1), z1 = Math.min(H - 1, z0 + 1);
    const ax = fx - x0, az = fz - z0;
    const h = (hs[z0 * W + x0] * (1 - ax) + hs[z0 * W + x1] * ax) * (1 - az) +
              (hs[z1 * W + x0] * (1 - ax) + hs[z1 * W + x1] * ax) * az;
    let y = h > 0 ? Math.pow(h, MAP3D.RELIEF_POW) * MAP3D.RELIEF : h * MAP3D.DEPTH;
    if (h > 0.25) {
      const ridge = (f, sd) => 1 - Math.abs(vnoise(x * f, z * f, sd) * 2 - 1);
      const r = ridge(0.28, 71) * 0.65 + ridge(0.7, 72) * 0.35;
      const k = clamp((h - 0.25) / 0.52, 0, 1);
      y += r * r * k * k * MAP3D.RIDGES;
    }
    if (y > 0 && this.landD) {
      const ld = this.landD[clamp(Math.floor(z), 0, H - 1) * W + clamp(Math.floor(x), 0, W - 1)];
      y *= clamp((ld - 0.25) / 2.6, 0.22, 1);
    }
    const lw = sampleWarpLandWeight(this.world, this.seed, x, z);
    y = lw >= 0.5 ? Math.max(y, MAP3D.SHORE) : Math.min(y, -MAP3D.SHORE * 1.6);
    return y;
  }

  elevation(x, z) {
    return this.rawElevation(x, z) * this.reliefScale();
  }

  // ------------------------------------------------------------------ fast per-province state upload (<0.05 ms)
  updateState(game, opts) {
    if (!this.world || !game) return;
    this.lastGame = game;
    this.lastOpts = opts || {};
    const vis = this.painter.computeProvinceVisuals(game, this.lastOpts);
    const provs = this.world.provinces;
    const n = Math.min(provs.length, MAP3D.MAX_PROVS);
    const stride = MAP3D.MAX_PROVS * 4;
    const buf = this.provTableData;

    for (let i = 0; i < n; i++) {
      const fill = vis.fill[i], band = vis.band[i], occ = vis.occ[i];
      const r0 = i * 4, r1 = stride + r0, r2 = stride * 2 + r0, r3 = stride * 3 + r0;
      buf[r0] = clamp(Math.round(fill[0]), 0, 255);
      buf[r0 + 1] = clamp(Math.round(fill[1]), 0, 255);
      buf[r0 + 2] = clamp(Math.round(fill[2]), 0, 255);
      buf[r0 + 3] = vis.flags[i];

      buf[r1] = clamp(Math.round(band[0]), 0, 255);
      buf[r1 + 1] = clamp(Math.round(band[1]), 0, 255);
      buf[r1 + 2] = clamp(Math.round(band[2]), 0, 255);
      buf[r1 + 3] = vis.urban[i];

      buf[r2] = occ ? clamp(Math.round(occ[0]), 0, 255) : 0;
      buf[r2 + 1] = occ ? clamp(Math.round(occ[1]), 0, 255) : 0;
      buf[r2 + 2] = occ ? clamp(Math.round(occ[2]), 0, 255) : 0;
      const ownEnc = vis.owner[i] >= 0 ? vis.owner[i] + 1 : 0;
      buf[r2 + 3] = ownEnc & 0xff;

      buf[r3] = (ownEnc >> 8) & 0xff;
      buf[r3 + 1] = vis.forest[i];
      buf[r3 + 2] = vis.arable[i];
      buf[r3 + 3] = 255;
    }
    this.provTableTex.needsUpdate = true;

    // Update wide border distance texture ONLY when ownership actually changes.
    if (this._ownerSig !== vis.ownerSig) {
      this._ownerSig = vis.ownerSig;
      const bd = buildBorderDistance(this.world, vis.owner, this.landD);
      this.borderDistData.set(bd);
      this.borderDistTex.needsUpdate = true;
    }

    if (this.terrainMat) {
      const u = this.terrainMat.uniforms;
      u.uSelectedOwner.value = vis.selected;
      u.uPlayerOwner.value = vis.player;
      u.uMapModeType.value = vis.modeType;
    }
    this.hasSelection = vis.selected >= 0;
    this.dirty = true;
    this.labelsDirty = true;
  }

  // ------------------------------------------------------------------ on and off
  setActive(on) {
    this.active = !!on;
    this.canvas.classList.toggle('hidden', !this.active);
    const inner = document.getElementById('map-inner');
    if (inner) inner.style.visibility = this.active ? 'hidden' : '';
    this.resize();
    this.dirty = true;
    this.labelsDirty = true;
  }

  resize() {
    const r = this.wrap.getBoundingClientRect();
    if (!r.width || !r.height) return;
    this.gl.setSize(r.width, r.height, false);
    this.canvas.style.width = r.width + 'px';
    this.canvas.style.height = r.height + 'px';
    this.camera.aspect = r.width / r.height;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
    this.labelsDirty = true;
  }

  // ------------------------------------------------------------------ camera
  maxDist() {
    if (!this.world) return 200;
    const { W, H } = this.world, t = Math.tan(MAP3D.FOV * Math.PI / 360);
    return Math.max(H / (2 * t), W / (2 * t * Math.max(0.3, this.camera.aspect))) * 1.04;
  }

  pitchFor(d, tilt) {
    const k = clamp((d - MAP3D.MIN_DIST) / Math.max(1, this.maxDist() - MAP3D.MIN_DIST), 0, 1);
    const ease = Math.pow(k, 0.65);
    return clamp(MAP3D.PITCH_NEAR + (MAP3D.PITCH_FAR - MAP3D.PITCH_NEAR) * ease + tilt, 20, 86) * Math.PI / 180;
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
    g.tx = clamp(g.tx, 0, W);
    g.tz = clamp(g.tz, 0, H);
    g.tilt = clamp(g.tilt, -MAP3D.TILT_RANGE, MAP3D.TILT_RANGE);
  }

  resetView(instant) {
    if (!this.world) return;
    const { W, H } = this.world;
    Object.assign(this.goal, { tx: W / 2, tz: H / 2 + H * 0.04, d: this.maxDist() * 0.90, tilt: 0 });
    if (instant) Object.assign(this.cam, this.goal);
    this.dirty = true;
    this.labelsDirty = true;
  }

  zoomBy(factor, clientX, clientY) {
    const g = this.goal, old = g.d;
    g.d = clamp(g.d * factor, MAP3D.MIN_DIST, this.maxDist());
    if (clientX != null) {
      const p = this.groundAt(clientX, clientY);
      if (p) { const k = 1 - g.d / old; g.tx += (p.x - g.tx) * k; g.tz += (p.z - g.tz) * k; }
    }
    this.clampGoal();
    this.dirty = true;
    this.labelsDirty = true;
  }

  zoomButton(which) {
    const r = this.wrap.getBoundingClientRect();
    if (which === 'reset') this.resetView(false);
    else this.zoomBy(which === 'in' ? 1 / 1.55 : 1.55, r.left + r.width / 2, r.top + r.height / 2);
  }

  frame(t) {
    if (!this.active || !this.world) { this.last = t; return; }
    const dt = Math.min(0.1, ((t - (this.last || t)) || 16) / 1000);
    this.last = t;
    const c = this.cam, g = this.goal, k = this.softwareGL ? 1 : 1 - Math.exp(-dt * MAP3D.EASE);
    let moving = false;
    for (const key of ['tx', 'tz', 'd', 'tilt']) {
      const diff = g[key] - c[key];
      if (Math.abs(diff) > 1e-3 * (key === 'd' ? c.d : 1)) { c[key] += diff * k; moving = k < 1; }
      else c[key] = g[key];
    }

    const paper = this.paperBlend();
    const tradeAnim = typeof UI !== 'undefined' && UI.mapMode === 'trade';
    const animWait = Math.max(50, (this._renderMs || 0) * 8);
    const glAnim = !this.softwareGL && paper < 0.96 && (this._renderMs || 0) < 40;
    const needGL = moving || this.dirty || (glAnim && (t - this._lastAnimRender >= animWait));
    const needLabels = moving || this.labelsDirty || (tradeAnim && (!this._lastTradeDraw || t - this._lastTradeDraw >= 60));
    if (!needGL && !needLabels) return;

    if (needGL) {
      this.dirty = false;
      if (this.terrain) this.terrain.scale.y = this.reliefScale();

      if (this.sharedUniforms) {
        this.sharedUniforms.uTime.value = t * 0.001;
        this.sharedUniforms.uPaperBlend.value = paper;
        this.bgColor.setRGB(
          0.045 + (0.455 - 0.045) * paper,
          0.105 + (0.515 - 0.105) * paper,
          0.165 + (0.530 - 0.165) * paper
        );
        this.fogColor.setRGB(
          0.24 + (0.68 - 0.24) * paper,
          0.37 + (0.74 - 0.37) * paper,
          0.47 + (0.75 - 0.47) * paper
        );
      }

      const t0 = performance.now();
      this.placeCamera(c);
      this.gl.render(this.scene, this.camera);
      const t1 = performance.now();
      this._renderMs = this._renderMs == null ? t1 - t0 : this._renderMs * 0.7 + (t1 - t0) * 0.3;
      this._lastAnimRender = t1;
    }

    if (needLabels) {
      this.labelsDirty = false;
      if (tradeAnim) this._lastTradeDraw = t;
      if (this.onView) this.onView();
    }
  }

  // ------------------------------------------------------------------ picking and projection
  ndc(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    return new THREE.Vector2((clientX - r.left) / r.width * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
  }

  groundAt(clientX, clientY, camState) {
    if (camState) this.placeCamera(camState);
    this.ray.setFromCamera(this.ndc(clientX, clientY), this.camera);
    const o = this.ray.ray.origin, d = this.ray.ray.direction;
    if (Math.abs(d.y) < 1e-6) return null;
    const t = -o.y / d.y;
    if (t < 0) return null;
    return { x: o.x + d.x * t, z: o.z + d.z * t };
  }

  // Pixel-exact picking using the identical domain-warped 4-tile vote as the GLSL3 shader.
  provinceAt(clientX, clientY) {
    if (!this.terrain || !this.world) return -1;
    this.placeCamera(this.cam);
    this.ray.setFromCamera(this.ndc(clientX, clientY), this.camera);
    const hit = this.ray.intersectObject(this.terrain, false)[0];
    if (!hit) return -1;
    const { W, H } = this.world;
    if (hit.point.x < 0 || hit.point.x > W || hit.point.z < 0 || hit.point.z > H) return -1;
    return sampleWarpProvince(this.world, this.seed, hit.point.x, hit.point.z);
  }

  project(x, y) {
    const v = new THREE.Vector3(x, Math.max(0, this.elevation(x, y)), y).project(this.camera);
    if (v.z > 1 || v.z < -1) return null;
    const r = this.wrap.getBoundingClientRect();
    return [(v.x + 1) / 2 * r.width, (1 - v.y) / 2 * r.height];
  }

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
      if (drag.tilt) { this.goal.tilt = drag.tilt0 - dy * 0.15; this.clampGoal(); this.dirty = true; this.labelsDirty = true; return; }
      if (!drag.ground) return;
      const now = this.groundAt(e.clientX, e.clientY, this.cam);
      if (!now) return;
      const sx = drag.ground.x - now.x, sz = drag.ground.z - now.z;
      this.cam.tx += sx; this.cam.tz += sz; this.goal.tx = this.cam.tx; this.goal.tz = this.cam.tz;
      this.clampGoal(); this.cam.tx = this.goal.tx; this.cam.tz = this.goal.tz;
      this.dirty = true; this.labelsDirty = true;
    });
    const end = () => {
      if (drag && drag.moved && typeof UI !== 'undefined') { UI.suppressClick = true; setTimeout(() => { UI.suppressClick = false; }, 0); }
      drag = null; this.wrap.classList.remove('panning');
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    cv.addEventListener('click', e => { if (typeof UI !== 'undefined') UI.onMapClick(e); });
    cv.addEventListener('mouseleave', () => { const t = document.getElementById('map-tooltip'); if (t) t.classList.add('hidden'); });
  }
}
