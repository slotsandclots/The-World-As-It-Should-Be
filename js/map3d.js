'use strict';
// The WebGL 2 cartographic & 3D relief map (ROADMAP, "The graphics-card map" & "World scale").
//
// Province geometry, heights, vector rivers, mountain ranges, road/rail networks,
// instanced 3D forests and city skylines upload to the GPU once per world; each
// month, map-mode switch or selection updates only a 32 KB per-province lookup
// table (<0.05 ms). GLSL3 shaders evaluate resolution-independent coastlines,
// borders, biomes, living ocean and an antique parchment atlas that crossfade
// smoothly with zoom.
//
// Interface only: reads world and game state without altering the simulation.
// Without WebGL 2 (or via the "2D" button) the flat 2D canvas renderer stays available.

const MAP3D = {
  RELIEF: 4.2,        // height of the highest smooth summit, in tiles
  RIDGES: 1.45,       // extra height of alpine ridges and peaks (visual only)
  RELIEF_POW: 1.45,   // flatter lowlands, sculpted mountain ranges
  DEPTH: 2.0,         // depth of the deepest sea floor, in tiles
  SHORE: 0.05,        // small shoreline lift so land stays dry above sea level
  MAX_VERTS: 260000,  // terrain mesh vertex budget
  MAX_PROVS: 2048,    // GPU per-province lookup table capacity
  FOV: 38,
  PITCH_FAR: 68,      // degrees above horizon zoomed out (near-top-down atlas)
  PITCH_NEAR: 32,     // degrees above horizon zoomed in (Imperator tabletop angle)
  TILT_RANGE: 24,     // right-/shift-drag tilt offset range
  MIN_DIST: 11,       // deep regional close-up for cities, forests, rivers & roads
  EASE: 11,           // responsive camera smoothing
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
    this.riverLabels = [];
    this.mountainLabels = [];
    this._citySig = null;
    this.keys = new Set();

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
    this.bgColor = new THREE.Color(0x9fb0b2);
    this.scene.background = this.bgColor;
    this.camera = new THREE.PerspectiveCamera(MAP3D.FOV, 1, 0.4, 4500);
    this.ray = new THREE.Raycaster();
    this.cam = { tx: 0, tz: 0, d: 100, tilt: 0 };
    this.goal = { tx: 0, tz: 0, d: 100, tilt: 0 };
    this.dirty = true;
    this.labelsDirty = true;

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
    this.fogColor = new THREE.Color(0xb8c5c6);
    this.fogRange = new THREE.Vector2(300, 900);
    this.sharedUniforms = null;
    this._lastAnimRender = 0;
    try { this.seasonsEnabled = localStorage.getItem('twaisb_seasons') !== '0'; } catch (e) { this.seasonsEnabled = true; }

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

  setSeasonsEnabled(on) {
    this.seasonsEnabled = !!on;
    try { localStorage.setItem('twaisb_seasons', this.seasonsEnabled ? '1' : '0'); } catch (e) {}
    if (this.sharedUniforms && this.sharedUniforms.uSeasonAmp) {
      this.sharedUniforms.uSeasonAmp.value = this.seasonsEnabled ? 1 : 0;
    }
    this.dirty = true;
  }

  // 0 = sculpted Imperator physical relief, 1 = antique Victoria parchment atlas.
  paperBlend() {
    if (this.styleMode === 'paper') return 1;
    if (this.styleMode === 'relief') return 0;
    if (!this.world) return 1;
    const span = Math.max(1, this.maxDist() - MAP3D.MIN_DIST);
    const z = clamp((this.cam.d - MAP3D.MIN_DIST) / span, 0, 1);
    const t = clamp((z - 0.30) / 0.36, 0, 1);
    return t * t * (3 - 2 * t);
  }

  reliefScale() {
    return 1 - this.paperBlend() * 0.66;
  }

  // ------------------------------------------------------------------ world upload (once per world)
  disposeMesh(prop) {
    if (!this[prop]) return;
    this.scene.remove(this[prop]);
    this[prop].geometry.dispose();
    if (this[prop].material) this[prop].material.dispose();
    this[prop] = null;
  }

  setWorld(world) {
    this.world = world;
    this._ownerSig = null;
    this._citySig = null;
    const { W, H, height, provOf } = world;
    const N = W * H;
    this.seed = hashString(String(world.seed)) & 0xffff;

    this.disposeMesh('terrain');
    this.disposeMesh('ocean');
    this.disposeMesh('riversMesh');
    this.disposeMesh('roadsMesh');
    this.disposeMesh('forestsMesh');
    this.disposeMesh('citiesMesh');
    this.disposeMesh('portsMesh');
    if (this.tileStaticTex) this.tileStaticTex.dispose();
    if (this.tileFieldsTex) this.tileFieldsTex.dispose();
    if (this.borderDistTex) this.borderDistTex.dispose();

    // 1. Static tile & geography hierarchy fields (once per world).
    const { seaD, landD } = buildCoastFields(world);
    this.landD = landD;
    this.seaD = seaD;
    this.oceanBasins = findOceanBasins(world, seaD);
    const riverData = traceVectorRivers(world, landD, this.seed);
    this.riverLabels = riverData.labels;
    this.mountainLabels = findMountainRanges(world, this.seed);
    this.roadEdges = buildRoadNetwork(world);
    const biome = buildBiomeField(world, landD, this.seed);
    this.biomeArr = biome;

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
      fieldsData[o4 + 2] = riverData.valley[i];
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

    // 2. Smooth 3D terrain mesh (two-pass smoothed heights & smooth coastal bevel — zero sawtooth cliffs).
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
    this.fogRange.set(maxSpan * 0.95, maxSpan * 2.4);

    const common = {
      uWorldSize: { value: new THREE.Vector2(W, H) },
      uMaxTile: { value: new THREE.Vector2(W - 1, H - 1) },
      uSeed: { value: this.seed },
      uTime: { value: 0 },
      uPaperBlend: { value: 1 },
      uReliefScale: { value: 0.34 },
      uSeason: { value: 0 },
      uSeasonAmp: { value: this.seasonsEnabled ? 1 : 0 },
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

    // 3. Ocean plane at sea level.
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

    // 4. Crisp vector river ribbons, road/railway network, and instanced 3D forest groves.
    this.buildRiversMesh(riverData.paths);
    this.buildRoadsMesh(this.roadEdges);
    this.buildForestsMesh(world);

    this.resetView(true);
  }

  // Two-pass smooth heightfield so mountain slopes look sculpted rather than faceted.
  smoothHeights(world) {
    const { W, H, height } = world, N = W * H;
    let src = Float32Array.from(height), dst = new Float32Array(N);
    for (let pass = 0; pass < 2; pass++) {
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        let s = 0, n = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
          const w = (!dx && !dy) ? 4 : (dx && dy ? 1 : 2);
          s += src[yy * W + xx] * w; n += w;
        }
        dst[y * W + x] = s / n;
      }
      const tmp = src; src = dst; dst = tmp;
    }
    return src;
  }

  // Unscaled smooth elevation with gentle coastal transition (zero sawtooth cliffs).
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
      const r = ridge(0.26, 71) * 0.65 + ridge(0.65, 72) * 0.35;
      const k = clamp((h - 0.25) / 0.52, 0, 1);
      y += r * r * k * k * MAP3D.RIDGES;
    }
    if (y > 0 && this.landD) {
      const ld = this.landD[clamp(Math.floor(z), 0, H - 1) * W + clamp(Math.floor(x), 0, W - 1)];
      y *= clamp((ld - 0.2) / 2.8, 0.16, 1);
    }
    // Smooth coastal bevel across the warped shoreline instead of a hard step.
    const lw = sampleWarpLandWeight(this.world, this.seed, x, z);
    const ct = clamp((lw - 0.42) / 0.20, 0, 1);
    const smoothCoast = ct * ct * (3 - 2 * ct);
    const landY = Math.max(y, MAP3D.SHORE);
    const seaY = Math.min(y, -MAP3D.SHORE * 1.4);
    return seaY + (landY - seaY) * smoothCoast;
  }

  elevation(x, z) {
    return this.rawElevation(x, z) * this.reliefScale();
  }

  // ------------------------------------------------------------------ 3D vector rivers, roads, forests & cities
  buildRiversMesh(paths) {
    if (!paths || !paths.length) return;
    const positions = [], sides = [], flows = [], indices = [];
    let vOff = 0;
    for (const pts of paths) {
      if (pts.length < 2) continue;
      let acc = 0;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], prev = pts[Math.max(0, i - 1)], next = pts[Math.min(pts.length - 1, i + 1)];
        if (i > 0) acc += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
        let tx = next[0] - prev[0], ty = next[1] - prev[1];
        const tl = Math.hypot(tx, ty) || 1;
        tx /= tl; ty /= tl;
        const nx = -ty, ny = tx;
        const halfW = p[2] * 1.25;
        const rawY = Math.max(0.03, this.rawElevation(p[0], p[1]));
        positions.push(p[0] - nx * halfW, rawY, p[1] - ny * halfW);
        positions.push(p[0] + nx * halfW, rawY, p[1] + ny * halfW);
        sides.push(-1, 1);
        flows.push(acc, acc);
        if (i > 0) {
          const a = vOff + (i - 1) * 2, b = a + 1, c = a + 2, d = a + 3;
          indices.push(a, c, b, b, c, d);
        }
      }
      vOff += pts.length * 2;
    }
    if (!indices.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('aSide', new THREE.Float32BufferAttribute(sides, 1));
    geo.setAttribute('aFlow', new THREE.Float32BufferAttribute(flows, 1));
    geo.setIndex(indices);
    const mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: MAP3D_RIVER_VERT,
      fragmentShader: MAP3D_RIVER_FRAG,
      uniforms: Object.assign({}, this.sharedUniforms),
      transparent: true,
      depthWrite: false,
    });
    this.riversMesh = new THREE.Mesh(geo, mat);
    this.riversMesh.renderOrder = 2;
    this.scene.add(this.riversMesh);
  }

  buildRoadsMesh(edges) {
    if (!edges || !edges.length) return;
    const positions = [], sides = [], dists = [], rails = [], indices = [];
    this._roadVertRanges = [];
    let vOff = 0;
    const halfW = 0.135;
    for (const e of edges) {
      const pts = e.pts;
      if (pts.length < 2) continue;
      const startV = vOff;
      let acc = 0;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], prev = pts[Math.max(0, i - 1)], next = pts[Math.min(pts.length - 1, i + 1)];
        if (i > 0) acc += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
        let tx = next[0] - prev[0], ty = next[1] - prev[1];
        const tl = Math.hypot(tx, ty) || 1;
        tx /= tl; ty /= tl;
        const nx = -ty, ny = tx;
        const rawY = Math.max(0.03, this.rawElevation(p[0], p[1]));
        positions.push(p[0] - nx * halfW, rawY, p[1] - ny * halfW);
        positions.push(p[0] + nx * halfW, rawY, p[1] + ny * halfW);
        sides.push(-1, 1);
        dists.push(acc, acc);
        rails.push(0, 0);
        if (i > 0) {
          const a = vOff + (i - 1) * 2, b = a + 1, c = a + 2, d = a + 3;
          indices.push(a, c, b, b, c, d);
        }
      }
      vOff += pts.length * 2;
      this._roadVertRanges.push({ a: e.a, b: e.b, start: startV, end: vOff });
    }
    if (!indices.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('aSide', new THREE.Float32BufferAttribute(sides, 1));
    geo.setAttribute('aDist', new THREE.Float32BufferAttribute(dists, 1));
    this._roadRailAttr = new THREE.Float32BufferAttribute(rails, 1);
    geo.setAttribute('aRail', this._roadRailAttr);
    geo.setIndex(indices);
    const mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: MAP3D_ROAD_VERT,
      fragmentShader: MAP3D_ROAD_FRAG,
      uniforms: Object.assign({}, this.sharedUniforms),
      transparent: true,
      depthWrite: false,
    });
    this.roadsMesh = new THREE.Mesh(geo, mat);
    this.roadsMesh.renderOrder = 2;
    this.scene.add(this.roadsMesh);
  }

  // Stylized 3-tree woodland copse cluster (single draw call) for lush Imperator-style forests.
  makeTreeGeometry() {
    const pos = [], norm = [];
    const addCone = (ox, oz, y0, y1, r, segs) => {
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        const cm = Math.cos((a0 + a1) * 0.5), sm = Math.sin((a0 + a1) * 0.5);
        const ny = 0.50, nx = cm * 0.866, nz = sm * 0.866;
        pos.push(ox + c0 * r, y0, oz + s0 * r, ox + c1 * r, y0, oz + s1 * r, ox, y1, oz);
        norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
      }
    };
    const trees = [
      { ox: 0.0, oz: 0.0, h: 0.86, r: 0.30 },
      { ox: 0.30, oz: 0.16, h: 0.68, r: 0.25 },
      { ox: -0.26, oz: 0.22, h: 0.60, r: 0.24 },
    ];
    for (const tr of trees) {
      addCone(tr.ox, tr.oz, 0.0, tr.h * 0.62, tr.r, 4);
      addCone(tr.ox, tr.oz, tr.h * 0.34, tr.h, tr.r * 0.72, 4);
    }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    return g;
  }

  // Stylized gabled classical city block geometry for instanced 3D town/capital skylines.
  makeBuildingGeometry() {
    const pos = [], norm = [];
    const pushQuad = (a, b, c, d, n) => {
      pos.push(...a, ...b, ...c, ...a, ...c, ...d);
      for (let k = 0; k < 6; k++) norm.push(...n);
    };
    const r = 0.26, h = 0.64, top = 1.0;
    // 4 walls
    pushQuad([-r, 0, r], [r, 0, r], [r, h, r], [-r, h, r], [0, 0, 1]);
    pushQuad([r, 0, -r], [-r, 0, -r], [-r, h, -r], [r, h, -r], [0, 0, -1]);
    pushQuad([r, 0, r], [r, 0, -r], [r, h, -r], [r, h, r], [1, 0, 0]);
    pushQuad([-r, 0, -r], [-r, 0, r], [-r, h, r], [-r, h, -r], [-1, 0, 0]);
    // Pyramid pitched roof
    const addTri = (a, b, c, n) => { pos.push(...a, ...b, ...c); norm.push(...n, ...n, ...n); };
    addTri([-r, h, r], [r, h, r], [0, top, 0], [0, 0.7, 0.7]);
    addTri([r, h, -r], [-r, h, -r], [0, top, 0], [0, 0.7, -0.7]);
    addTri([r, h, r], [r, h, -r], [0, top, 0], [0.7, 0.7, 0]);
    addTri([-r, h, -r], [-r, h, r], [0, top, 0], [-0.7, 0.7, 0]);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    return g;
  }

  buildForestsMesh(world) {
    const { W, H, height, provOf, provinces } = world;
    const offsets = [], scaleRots = [], colors = [];
    const maxTrees = 2200;
    // Deterministic jittered grid sampling over moist/forested land tiles.
    const step = Math.max(1.35, Math.sqrt((W * H) / 11000));
    for (let y = 1; y < H - 1 && offsets.length / 3 < maxTrees; y += step) {
      for (let x = 1; x < W - 1 && offsets.length / 3 < maxTrees; x += step) {
        const ix = Math.floor(x), iy = Math.floor(y);
        const ti = iy * W + ix, p = provOf[ti];
        if (p < 0) continue;
        const h = height[ti];
        if (h < 0.04 || h > 0.54) continue;
        const pr = provinces[p];
        const fRes = pr && pr.res ? clamp((pr.res.forest || 0) / 14, 0, 1) : 0.25;
        const moist = this.biomeArr ? this.biomeArr[ti] / 255 : 0.5;
        const prob = clamp(fRes * 0.68 + (moist - 0.36) * 0.85, 0, 0.92);
        const rnd = hash2(ix, iy, this.seed + 211);
        if (rnd > prob) continue;
        // Keep clear of province label/city centers.
        if (pr && Math.hypot(x - (pr.lx + 0.5), y - (pr.ly + 0.5)) < 1.1) continue;
        const jx = x + (hash2(ix, iy, this.seed + 223) - 0.5) * step * 0.85;
        const jz = y + (hash2(ix, iy, this.seed + 227) - 0.5) * step * 0.85;
        if (sampleWarpLandWeight(world, this.seed, jx, jz) < 0.65) continue;
        const rawY = Math.max(0.04, this.rawElevation(jx, jz));
        const sc = 0.28 + hash2(ix, iy, this.seed + 229) * 0.24;
        const rot = hash2(ix, iy, this.seed + 233) * Math.PI * 2;
        offsets.push(jx, rawY, jz);
        scaleRots.push(sc, sc * 0.88, rot);
        const tint = hash2(ix, iy, this.seed + 239);
        colors.push(0.15 + tint * 0.11, 0.29 + tint * 0.14, 0.16 + tint * 0.07);
      }
    }
    if (!offsets.length) return;
    const geo = this.makeTreeGeometry();
    geo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(new Float32Array(offsets), 3));
    geo.setAttribute('aScaleRot', new THREE.InstancedBufferAttribute(new Float32Array(scaleRots), 3));
    geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(new Float32Array(colors), 3));
    geo.instanceCount = offsets.length / 3;
    const mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: MAP3D_PROP_VERT,
      fragmentShader: MAP3D_PROP_FRAG,
      uniforms: Object.assign({}, this.sharedUniforms, { uIsFoliage: { value: 1.0 } }),
      transparent: true,
    });
    this.forestsMesh = new THREE.Mesh(geo, mat);
    this.forestsMesh.frustumCulled = false;
    this.forestsMesh.renderOrder = 3;
    this.scene.add(this.forestsMesh);
  }

  // Stylized miniature coastal harbor (stone pier, timber wharf, warehouse, and lighthouse).
  makePortGeometry() {
    const pos = [], norm = [];
    const pushBox = (x0, x1, y0, y1, z0, z1) => {
      const q = (a, b, c, d, n) => { pos.push(...a, ...b, ...c, ...a, ...c, ...d); for (let k = 0; k < 6; k++) norm.push(...n); };
      q([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
      q([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]);
      q([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]);
      q([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]);
      q([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0]);
    };
    // Main stone breakwater jetty extending along +Z (rotated toward open water)
    pushBox(-0.18, 0.18, 0.0, 0.14, -0.10, 0.85);
    // Side dock finger pier
    pushBox(0.18, 0.56, 0.0, 0.11, 0.15, 0.40);
    // Harbor customs warehouse at quay base
    pushBox(-0.34, 0.04, 0.12, 0.42, -0.26, 0.12);
    // Slender stone lighthouse tower at pier tip
    pushBox(-0.08, 0.08, 0.14, 0.78, 0.66, 0.82);
    // Lantern crown
    pushBox(-0.10, 0.10, 0.78, 0.92, 0.64, 0.84);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    return g;
  }

  // Build delicate miniature 3D settlement & capital clusters scaled by urban population,
  // with climate/cultural roof palettes and industrial chimneys in factory hubs.
  buildCitiesMesh(game) {
    this.disposeMesh('citiesMesh');
    if (!this.world || !game) return;
    const { W, H, provinces: provs } = this.world;
    const caps = new Set();
    for (const c of game.countries) if (c.alive && c.capital >= 0) caps.add(c.capital);
    const offsets = [], scaleRots = [], colors = [];
    for (const p of provs) {
      if (p.owner < 0) continue;
      const isCap = caps.has(p.id);
      const u = p.pops ? urbanPop(p) : (p.pop || 0) * 0.2;
      if (!isCap && u < 140000) continue;
      const ind = typeof provinceIndustry === 'function' ? provinceIndustry(p) : 0;
      const lat = Math.abs((p.ly / Math.max(1, H)) - 0.5) * 2;
      const ti = clamp(Math.floor(p.ly), 0, H - 1) * W + clamp(Math.floor(p.lx), 0, W - 1);
      const moist = this.biomeArr ? this.biomeArr[ti] / 255 : 0.5;
      const isArid = moist < 0.34 && lat < 0.65;
      const isNorth = lat > 0.56;
      const count = isCap ? 10 : clamp(Math.floor(3 + Math.sqrt(u / 300000) * 2.8), 3, 7);
      const cx = p.lx + 0.5, cz = p.ly + 0.5;
      // Subtle low stone plaza foundation under the city center so clusters feel grounded.
      if (sampleWarpLandWeight(this.world, this.seed, cx, cz) >= 0.55) {
        const py = Math.max(0.04, this.rawElevation(cx, cz));
        offsets.push(cx, py, cz);
        scaleRots.push(isCap ? 0.74 : 0.50, 0.08, 0.4);
        colors.push(isArid ? 0.80 : 0.75, isArid ? 0.73 : 0.70, isArid ? 0.58 : 0.60);
      }
      for (let k = 0; k < count; k++) {
        const ang = (k / Math.max(1, count - 1)) * Math.PI * 2 + hash2(p.id, k, 307);
        const rad = k === 0 ? 0 : (0.19 + hash2(p.id, k, 311) * (isCap ? 0.38 : 0.29));
        const bx = cx + Math.cos(ang) * rad, bz = cz + Math.sin(ang) * rad;
        if (sampleWarpLandWeight(this.world, this.seed, bx, bz) < 0.55) continue;
        const rawY = Math.max(0.05, this.rawElevation(bx, bz));
        const mainTower = k === 0 && isCap;
        const isChimney = !mainTower && ind > 0.14 && k >= count - (ind > 0.28 ? 2 : 1);
        const sx = mainTower ? 0.35 : isChimney ? 0.10 : (0.17 + hash2(p.id, k, 313) * 0.13);
        const sy = mainTower ? 0.76 : isChimney ? (0.58 + clamp(ind, 0, 0.5) * 0.45) : (0.22 + hash2(p.id, k, 317) * 0.24 + clamp(u / 4e6, 0, 0.20));
        const rot = hash2(p.id, k, 331) * Math.PI * 2;
        offsets.push(bx, rawY, bz);
        scaleRots.push(sx, sy, rot);
        if (mainTower) {
          // Gilded ivory/sandstone citadel spire
          colors.push(0.95, 0.89, 0.72);
        } else if (isChimney) {
          // Dark brick industrial smokestack
          colors.push(0.46, 0.32, 0.28);
        } else if (isArid) {
          // Sun-baked ochre, limestone domes, and cream stucco
          if (k % 3 === 0) colors.push(0.86, 0.75, 0.57);
          else if (k % 3 === 1) colors.push(0.92, 0.86, 0.73);
          else colors.push(0.76, 0.62, 0.45);
        } else if (isNorth) {
          // Northern slate-blue, granite, and copper-patina gables
          if (k % 3 === 0) colors.push(0.55, 0.60, 0.66);
          else if (k % 3 === 1) colors.push(0.78, 0.75, 0.69);
          else colors.push(0.62, 0.58, 0.54);
        } else {
          // Classical terracotta, warm sandstone, and slate townhouses
          if (k % 3 === 0) colors.push(0.76, 0.43, 0.31);
          else if (k % 3 === 1) colors.push(0.85, 0.79, 0.67);
          else colors.push(0.68, 0.64, 0.58);
        }
      }
    }
    if (!offsets.length) return;
    const geo = this.makeBuildingGeometry();
    geo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(new Float32Array(offsets), 3));
    geo.setAttribute('aScaleRot', new THREE.InstancedBufferAttribute(new Float32Array(scaleRots), 3));
    geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(new Float32Array(colors), 3));
    geo.instanceCount = offsets.length / 3;
    const mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: MAP3D_PROP_VERT,
      fragmentShader: MAP3D_PROP_FRAG,
      uniforms: Object.assign({}, this.sharedUniforms, { uIsFoliage: { value: 0.0 } }),
      transparent: true,
    });
    this.citiesMesh = new THREE.Mesh(geo, mat);
    this.citiesMesh.frustumCulled = false;
    this.citiesMesh.renderOrder = 3;
    this.scene.add(this.citiesMesh);
  }

  // Build instanced miniature coastal ports & lighthouses along maritime capitals and major coastal cities.
  buildPortsMesh(game) {
    this.disposeMesh('portsMesh');
    if (!this.world || !game) return;
    const { W, H, provOf, provinces: provs } = this.world;
    const caps = new Set();
    for (const c of game.countries) if (c.alive && c.capital >= 0) caps.add(c.capital);
    const offsets = [], scaleRots = [], colors = [];
    for (const p of provs) {
      if (p.owner < 0) continue;
      const isCap = caps.has(p.id);
      const u = p.pops ? urbanPop(p) : (p.pop || 0) * 0.2;
      if (!isCap && u < 180000) continue;
      // Search around the province center for a shoreline tile belonging to this province bordering ocean.
      const cx = Math.floor(p.lx), cy = Math.floor(p.ly);
      let best = null, bestD = 999;
      const rad = 5;
      for (let dy = -rad; dy <= rad; dy++) {
        for (let dx = -rad; dx <= rad; dx++) {
          const x = cx + dx, y = cy + dy;
          if (x <= 0 || y <= 0 || x >= W - 1 || y >= H - 1) continue;
          if (provOf[y * W + x] !== p.id) continue;
          // Check 4-neighbor ocean tiles for pier orientation
          let sx = 0, sy = 0, seaN = 0;
          if (provOf[y * W + (x + 1)] < 0) { sx += 1; seaN++; }
          if (provOf[y * W + (x - 1)] < 0) { sx -= 1; seaN++; }
          if (provOf[(y + 1) * W + x] < 0) { sy += 1; seaN++; }
          if (provOf[(y - 1) * W + x] < 0) { sy -= 1; seaN++; }
          if (!seaN) continue;
          const d = dx * dx + dy * dy;
          if (d < bestD) { bestD = d; best = { x: x + 0.5, y: y + 0.5, sx, sy }; }
        }
      }
      if (!best) continue;
      const dirLen = Math.hypot(best.sx, best.sy) || 1;
      const nx = best.sx / dirLen, nz = best.sy / dirLen;
      const px = best.x + nx * 0.34, pz = best.y + nz * 0.34;
      const rot = Math.atan2(nx, nz);
      const sc = isCap ? 0.44 : clamp(0.28 + Math.sqrt(u / 1.8e6) * 0.14, 0.28, 0.40);
      offsets.push(px, 0.02, pz);
      scaleRots.push(sc, sc * 0.85, rot);
      colors.push(0.84, 0.78, 0.66); // pale harbor stone & timber
    }
    if (!offsets.length) return;
    const geo = this.makePortGeometry();
    geo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(new Float32Array(offsets), 3));
    geo.setAttribute('aScaleRot', new THREE.InstancedBufferAttribute(new Float32Array(scaleRots), 3));
    geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(new Float32Array(colors), 3));
    geo.instanceCount = offsets.length / 3;
    const mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: MAP3D_PROP_VERT,
      fragmentShader: MAP3D_PROP_FRAG,
      uniforms: Object.assign({}, this.sharedUniforms, { uIsFoliage: { value: 0.0 } }),
      transparent: true,
    });
    this.portsMesh = new THREE.Mesh(geo, mat);
    this.portsMesh.frustumCulled = false;
    this.portsMesh.renderOrder = 3;
    this.scene.add(this.portsMesh);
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

    if (this._ownerSig !== vis.ownerSig) {
      this._ownerSig = vis.ownerSig;
      const bd = buildBorderDistance(this.world, vis.owner, this.landD);
      this.borderDistData.set(bd);
      this.borderDistTex.needsUpdate = true;
    }

    // Build/refresh 3D city skylines, coastal ports & road-vs-rail state when game year or capitals change.
    const citySig = `${Math.floor((game.month || 0) / 12)}|${game.countries.map(c => c.alive ? c.capital : -1).join(',')}`;
    if (this._citySig !== citySig) {
      this._citySig = citySig;
      this.buildCitiesMesh(game);
      this.buildPortsMesh(game);
      if (this._roadRailAttr && this._roadVertRanges) {
        const arr = this._roadRailAttr.array;
        const caps = new Set();
        for (const c of game.countries) if (c.alive && c.capital >= 0) caps.add(c.capital);
        for (const rg of this._roadVertRanges) {
          const pa = provs[rg.a], pb = provs[rg.b];
          const ind = ((typeof provinceIndustry === 'function' ? provinceIndustry(pa) + provinceIndustry(pb) : 0) > 0.16) || caps.has(rg.a) || caps.has(rg.b);
          const v = ind ? 1 : 0;
          for (let k = rg.start; k < rg.end; k++) arr[k] = v;
        }
        this._roadRailAttr.needsUpdate = true;
      }
    }

    // Update seasonal atmosphere phase and subtle annual sun inclination shift.
    if (this.sharedUniforms) {
      const season = (((game.month || 0) % 12) + 12) % 12 / 12;
      this.sharedUniforms.uSeason.value = season;
      this.sharedUniforms.uSeasonAmp.value = this.seasonsEnabled ? 1 : 0;
      const sRad = season * Math.PI * 2;
      const amp = this.seasonsEnabled ? 1 : 0;
      this.sunDir.set(-0.56 + Math.sin(sRad) * 0.08 * amp, 0.72 - Math.cos(sRad) * 0.11 * amp, -0.42 + Math.cos(sRad) * 0.10 * amp).normalize();
    }

    if (this.terrainMat) {
      const u = this.terrainMat.uniforms;
      u.uSelectedOwner.value = vis.selected;
      u.uPlayerOwner.value = vis.player;
      u.uMapModeType.value = vis.modeType;
    }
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
    this.clampGoal();
    this.dirty = true;
    this.labelsDirty = true;
  }

  // ------------------------------------------------------------------ jank-free camera & horizon framing
  // Fit map height cleanly so wide worlds like Earth fill the viewport vertically
  // with a real horizon to pan across instead of giant empty gray margins.
  maxDist() {
    if (!this.world) return 200;
    const { W, H } = this.world;
    const t = Math.tan(MAP3D.FOV * Math.PI / 360);
    const byH = H / (2 * t) * 0.96;
    const byW = W / (2 * t * Math.max(0.4, this.camera.aspect)) * 0.96;
    // Allow full fit on compact maps (1.6:1), cap at height-fit on panoramic maps (2.65:1 Earth).
    return Math.min(byH * 1.12, Math.max(byH, byW));
  }

  pitchFor(d, tilt) {
    const k = clamp((d - MAP3D.MIN_DIST) / Math.max(1, this.maxDist() - MAP3D.MIN_DIST), 0, 1);
    const ease = Math.pow(k, 0.65);
    return clamp(MAP3D.PITCH_NEAR + (MAP3D.PITCH_FAR - MAP3D.PITCH_NEAR) * ease + tilt, 22, 86) * Math.PI / 180;
  }

  // Camera glides smoothly on the sea-level plane (zero vertical bobbing over hills!).
  placeCamera(s) {
    const ph = this.pitchFor(s.d, s.tilt);
    this.camera.position.set(s.tx, s.d * Math.sin(ph), s.tz + s.d * Math.cos(ph));
    this.camera.lookAt(s.tx, 0, s.tz);
    this.camera.updateMatrixWorld();
  }

  clampGoal() {
    if (!this.world) return;
    const g = this.goal, { W, H } = this.world;
    const maxD = this.maxDist();
    g.d = clamp(g.d, MAP3D.MIN_DIST, maxD);
    g.tilt = clamp(g.tilt, -MAP3D.TILT_RANGE, MAP3D.TILT_RANGE);
    // Keep the viewport inside the world neatly so panning never drags into empty void.
    const t = Math.tan(MAP3D.FOV * Math.PI / 360);
    const visH = g.d * t * 0.78;
    const visW = visH * Math.max(0.5, this.camera.aspect);
    const padX = Math.min(W * 0.44, Math.max(4, visW * 0.72));
    const padZ = Math.min(H * 0.44, Math.max(4, visH * 0.72));
    g.tx = clamp(g.tx, padX, W - padX);
    g.tz = clamp(g.tz, padZ, H - padZ);
  }

  resetView(instant) {
    if (!this.world) return;
    const { W, H } = this.world;
    Object.assign(this.goal, { tx: W / 2, tz: H / 2, d: this.maxDist() * 0.94, tilt: 0 });
    this.clampGoal();
    if (instant) Object.assign(this.cam, this.goal);
    this.dirty = true;
    this.labelsDirty = true;
  }

  // Frame a nation's homeland at a rich regional zoom so distant continents sit beyond the horizon.
  focusNation(game, countryId, instant) {
    if (!this.world || !game) return;
    const c = game.countries[countryId];
    if (!c || !c.alive) return;
    const spines = this.painter.countrySpines(game);
    const sp = spines.find(a => a.c.id === countryId);
    const cap = this.world.provinces[c.capital];
    const tx = sp ? sp.x : (cap ? cap.lx + 0.5 : this.world.W / 2);
    const tz = sp ? sp.y : (cap ? cap.ly + 0.5 : this.world.H / 2);
    const span = sp ? Math.max(sp.span, sp.thick * 1.4) : 14;
    const d = clamp(span * 2.4 + 18, 32, this.maxDist() * 0.64);
    Object.assign(this.goal, { tx, tz, d, tilt: 0 });
    this.clampGoal();
    if (instant) Object.assign(this.cam, this.goal);
    this.dirty = true;
    this.labelsDirty = true;
  }

  zoomBy(factor, clientX, clientY) {
    const g = this.goal, old = g.d;
    g.d = clamp(g.d * factor, MAP3D.MIN_DIST, this.maxDist());
    if (clientX != null) {
      const p = this.groundAt(clientX, clientY, this.cam);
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
    const dt = Math.min(0.08, ((t - (this.last || t)) || 16) / 1000);
    this.last = t;
    // Smooth WASD / Arrow-key panning proportional to camera height.
    if (this.keys.size && !(typeof UI !== 'undefined' && UI.modalOpen())) {
      const speed = this.cam.d * 0.95 * dt;
      let dx = 0, dz = 0;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) dx -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) dx += 1;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) dz -= 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) dz += 1;
      if (dx || dz) {
        const len = Math.hypot(dx, dz);
        this.goal.tx += (dx / len) * speed;
        this.goal.tz += (dz / len) * speed;
        this.clampGoal();
        this.dirty = true;
        this.labelsDirty = true;
      }
    }

    const c = this.cam, g = this.goal, k = this.softwareGL ? 1 : 1 - Math.exp(-dt * MAP3D.EASE);
    let moving = false;
    for (const key of ['tx', 'tz', 'd', 'tilt']) {
      const diff = g[key] - c[key];
      if (Math.abs(diff) > 1e-3 * (key === 'd' ? c.d : 1)) { c[key] += diff * k; moving = k < 1; }
      else c[key] = g[key];
    }

    const paper = this.paperBlend();
    const tradeAnim = typeof UI !== 'undefined' && UI.mapMode === 'trade';
    const animWait = Math.max(100, (this._renderMs || 0) * 6);
    const glAnim = !this.softwareGL && paper < 0.65 && (this._renderMs || 0) < 40;
    const needGL = moving || this.dirty || (glAnim && (t - this._lastAnimRender >= animWait));
    const needLabels = moving || this.labelsDirty || (tradeAnim && (!this._lastTradeDraw || t - this._lastTradeDraw >= 80));
    if (!needGL && !needLabels) return;

    if (needGL) {
      this.dirty = false;
      const rScale = this.reliefScale();
      if (this.terrain) this.terrain.scale.y = rScale;
      // Skip vertex work completely for close-zoom 3D props & roads when zoomed out in paper atlas view.
      const showProps = paper < 0.64;
      if (this.forestsMesh) this.forestsMesh.visible = showProps;
      if (this.citiesMesh) this.citiesMesh.visible = showProps;
      if (this.portsMesh) this.portsMesh.visible = showProps;
      if (this.roadsMesh) this.roadsMesh.visible = paper < 0.58;

      if (this.sharedUniforms) {
        this.sharedUniforms.uTime.value = t * 0.001;
        this.sharedUniforms.uPaperBlend.value = paper;
        this.sharedUniforms.uReliefScale.value = rScale;
        this.bgColor.setRGB(
          0.045 + (0.60 - 0.045) * paper,
          0.115 + (0.64 - 0.115) * paper,
          0.180 + (0.64 - 0.180) * paper
        );
        this.fogColor.setRGB(
          0.26 + (0.76 - 0.26) * paper,
          0.40 + (0.80 - 0.40) * paper,
          0.50 + (0.80 - 0.50) * paper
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

  // Project tile coordinates cleanly onto gently damped terrain height (zero label bounce!).
  project(x, y, flat) {
    const elev = flat ? 0 : Math.min(1.4, Math.max(0, this.elevation(x, y) * 0.55));
    const v = new THREE.Vector3(x, elev, y).project(this.camera);
    if (v.z > 1 || v.z < -1) return null;
    const r = this.wrap.getBoundingClientRect();
    return [(v.x + 1) / 2 * r.width, (1 - v.y) / 2 * r.height];
  }

  scaleAt(x, y) {
    const a = this.project(x, y, true), b = this.project(x + 1, y, true);
    return a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : 0;
  }

  // ------------------------------------------------------------------ input (mouse + keyboard)
  bindInput() {
    const cv = this.canvas;
    let drag = null;
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('wheel', e => {
      e.preventDefault(); e.stopPropagation();
      this.zoomBy(Math.exp(e.deltaY * 0.0014), e.clientX, e.clientY);
    }, { passive: false });
    cv.addEventListener('pointerdown', e => {
      if (!this.world) return;
      const tilt = e.button === 2 || e.shiftKey;
      const startCam = Object.assign({}, this.cam);
      drag = {
        x: e.clientX, y: e.clientY, tilt, moved: false,
        tilt0: this.goal.tilt,
        startCam,
        ground: tilt ? null : this.groundAt(e.clientX, e.clientY, startCam),
      };
      cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener('pointermove', e => {
      if (typeof UI !== 'undefined' && !drag) UI.onMapMove(e);
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 4) return;
      drag.moved = true;
      this.wrap.classList.add('panning');
      if (drag.tilt) {
        this.goal.tilt = drag.tilt0 - dy * 0.16;
        this.clampGoal();
        this.dirty = true;
        this.labelsDirty = true;
        return;
      }
      if (!drag.ground) return;
      // Compute offset against the stable drag-start camera so dragging never slips or jitters.
      const now = this.groundAt(e.clientX, e.clientY, drag.startCam);
      if (!now) return;
      this.goal.tx = drag.startCam.tx + (drag.ground.x - now.x);
      this.goal.tz = drag.startCam.tz + (drag.ground.z - now.z);
      this.clampGoal();
      this.dirty = true;
      this.labelsDirty = true;
    });
    const end = () => {
      if (drag && drag.moved && typeof UI !== 'undefined') { UI.suppressClick = true; setTimeout(() => { UI.suppressClick = false; }, 0); }
      drag = null; this.wrap.classList.remove('panning');
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    cv.addEventListener('click', e => { if (typeof UI !== 'undefined') UI.onMapClick(e); });
    cv.addEventListener('mouseleave', () => { const t = document.getElementById('map-tooltip'); if (t) t.classList.add('hidden'); });

    // Smooth WASD / Arrow key map panning.
    const panCodes = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
    window.addEventListener('keydown', e => {
      if (!this.active || !panCodes.has(e.code)) return;
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', e => { this.keys.delete(e.code); });
    window.addEventListener('blur', () => { this.keys.clear(); });
  }
}
