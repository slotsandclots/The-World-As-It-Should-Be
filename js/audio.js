'use strict';
// Sound (ROADMAP 14r, "The world you can hear"). Every sound on the map has a source in the simulation,
// the same rule as life on the map (maplife.js): nothing is decorative.
//   - The map: what life on the map draws on screen now (MapLife.hits) is what you hear. Hammering at real
//     building sites (econ.projects); mill clatter from works that are running (buildings' `active`; an idle
//     works is silent); the sea, ship's bells and gulls at ports where real shipments load; steamers' horns
//     once steam has come; goods trains (steam, then diesel) and their whistles on real railway legs; wagons
//     on the roads; footsteps of this season's migrants; crows over famine land and wind over parched fields;
//     the murmur of the big towns zoomed in; an envoy's horse. Each is placed left or right where it is on
//     screen, nearer the middle is louder, and everything fades as you zoom out.
//   - News where it happens: a strike's crowd, a riot, a drum when war is declared, bells for an election or a
//     peace, a crowd at a bank run, a fire: played once, as the map's own news vignette appears on screen.
//   - The country's mood: guns from the battles the wars actually recorded this month (warfare.js war.battles),
//     placed where they were fought, distant when off screen; a restless crowd at your capital as unrest rises.
//   - The interface: paper and ink. A soft tap for a button, a page turned for the next month, a sheet unfolded
//     for a window, and a pen and a stamp when a decision is signed.
// While the game stands still (paused, a dialog holding the clock) the map and the mood fall silent; the
// interface still answers. All of it is synthesised here with Web Audio: no recordings are used.
// Volumes (master, map, mood, interface, music) and the mute are remembered (localStorage). M mutes.
// Music (js/music.js) plays through this file's 'music' bus: GameAudio.context(), GameAudio.bus('music'),
// GameAudio.onUnlock(fn).
// DOM-side: not a simulation file; it reads the game and never changes it.

const AUDIO = {
  KEY: 'twaisb-audio-v1',
  DEFAULTS: { master: 0.7, map: 0.8, mood: 0.7, ui: 0.5, music: 0.6, muted: false },
  BUSES: ['map', 'mood', 'ui', 'music'],
  TICK_MS: 125,       // how often the map's sounds are worked out again
  MAX_GRAINS: { map: 16, mood: 8, ui: 6 }, // short sounds playing at once on each bus, at most (the interface keeps its own)
  MAX_GUNS: 1.2,      // gun reports a second at most, however many battles
  NEWS_PER_TICK: 2,   // new news sounds started at once, at most (the rest are let go)
  NEAR_PXT: [4, 40],  // pixels per map tile from which sound starts to come up, and at which it is full
                      // (a small world fills the screen at about 13, the Earth at about 2; zoomed all in is 100+)
  FAR_GAIN: 0.12,     // how loud the world is zoomed all the way out
  EDGE: 0.6,          // how much quieter the edge of the screen is than its middle
  // Sound beds: how much of a kind on screen makes it full (sum of each source's loudness).
  BED_FULL: { works: 1.5, sea: 3, train: 1.6, town: 2, wind: 1.5 },
  // Short sounds per second at full loudness, for each kind of source.
  RATE: { site: 1.1, port: 0.22, ship: 0.035, train: 0.07, wagon: 0.5, trek: 0.45, famine: 0.4, envoy: 0.7 },
  STEAMERS: 1865,     // steamships sound their horns from this year (the sailing ships before ring bells)
  DIESEL: 1955,       // goods trains chuff under steam until this year, then hum
  BATTLE_RATE: 0.3,
  GRAIN_GAIN: 2.2,    // short sounds against the beds   // gun reports a second for each battle fought this month
};

const audioClamp = v => (v < 0 ? 0 : v > 1 ? 1 : v);

// How loud the world is at this zoom (pixels per map tile): faint zoomed out, full zoomed in.
function audioZoomGain(pxt) {
  const [a, b] = AUDIO.NEAR_PXT;
  const u = audioClamp(((pxt || 0) - a) / (b - a));
  return AUDIO.FAR_GAIN + (1 - AUDIO.FAR_GAIN) * u * u * (3 - 2 * u);
}

// What is on screen to be heard: MapLife.hits (each a drawn thing at its screen spot) turned into sound
// sources by kind, each with its loudness (zoom, distance from the middle) and place left or right, and the
// beds (continuous sounds) they add up to. view = { w, h, pxt, year }. Pure: reads its arguments only.
function audioSceneOf(hits, view) {
  const w = Math.max(1, view.w || 1), h = Math.max(1, view.h || 1), cx = w / 2, cy = h / 2, half = Math.hypot(cx, cy);
  const near = audioZoomGain(view.pxt);
  const year = view.year || 1950;
  const src = {};
  const add = (k, x, y, weight, extra) => {
    const d = Math.min(1, Math.hypot(x - cx, y - cy) / half);
    // w: how much of the sound this source makes (its size, nearer the middle more); g: how loud it is at this zoom.
    const wt = weight * (1 - AUDIO.EDGE * d), g = near * wt;
    if (!(wt > 0.01)) return;
    const pan = Math.max(-1, Math.min(1, (x - cx) / cx)) * 0.85;
    (src[k] || (src[k] = [])).push(Object.assign({ x, y, pan, g, w: wt }, extra));
  };
  for (const s of hits || []) {
    switch (s.kind) {
      case 'works': {
        // Only works that run make a noise, as loud as their running levels.
        const run = s.w ? s.w.run || 0 : 0;
        if (run > 0.05) add('works', s.x, s.y, Math.min(1, 0.3 + 0.18 * Math.log2(1 + run)), { run });
        break;
      }
      case 'site': add('site', s.x, s.y, Math.min(1, 0.55 + 0.15 * ((s.st && s.st.n) || 1)), { n: (s.st && s.st.n) || 1 }); break;
      case 'trade': {
        const vh = s.vh || {}, k = vh.leg === 'port' ? 'port' : s.sea ? 'ship' : vh.road ? 'wagon' : 'train';
        add(k, s.x, s.y, (vh.mine ? 1 : 0.8) * (vh.fade == null ? 1 : audioClamp(vh.fade)), { mine: !!vh.mine });
        break;
      }
      case 'trek': add('trek', s.x, s.y, Math.min(1, 0.25 + ((s.m && s.m.n) || 0) / 6000)); break;
      case 'land':
        if (s.l && s.l.famine) add('famine', s.x, s.y, 1);
        else if (s.l && s.l.harvest) add('dry', s.x, s.y, 0.7);
        break;
      case 'town': add('town', s.x, s.y, Math.min(1, ((s.t && s.t.urban) || 0) / 1.5e6) * (1 + Math.min(1, ((s.t && s.t.slum) || 0) * 2) * 0.3)); break;
      case 'news': if (s.v) add('news', s.x, s.y, 1, { v: s.v }); break;
      case 'envoy': if (s.v) add('envoy', s.x, s.y, 0.8, { v: s.v }); break;
      default: break;
    }
  }
  // A bed: the sum of its sources, levelling off as more come in, as loud as the zoom lets it be, heard
  // where most of it is. Zoomed out the whole world is on screen, but far away.
  const bed = (kinds, full) => {
    let sum = 0, pan = 0;
    for (const k of kinds) for (const s of src[k] || []) { sum += s.w; pan += s.pan * s.w; }
    return { level: sum > 0 ? near * (1 - Math.exp(-sum / full)) : 0, pan: sum > 0 ? pan / sum : 0, sum };
  };
  const B = AUDIO.BED_FULL;
  const beds = {
    works: bed(['works'], B.works),
    sea: bed(['ship', 'port'], B.sea),
    train: bed(['train'], B.train),
    town: bed(['town'], B.town),
    wind: bed(['famine', 'dry'], B.wind),
  };
  return { near, year, steam: year < AUDIO.DIESEL, steamers: year >= AUDIO.STEAMERS, src, beds };
}

// The mood of the country from the simulation: the battles the wars recorded this month (the player's wars,
// and any other the screen shows), and the player's unrest. Pure: reads the game, changes nothing.
function audioMoodOf(game, me) {
  const out = { battles: [], unrest: 0, capital: -1 };
  if (!game || !game.countries) return out;
  for (const w of game.wars || []) {
    if (!w.battles || !w.battles.length) continue;
    const mine = me >= 0 && ((w.a && w.a.includes(me)) || (w.b && w.b.includes(me)));
    for (let i = w.battles.length - 1; i >= 0; i--) {
      const b = w.battles[i];
      if (game.month - b.m > 0) break;
      out.battles.push({ prov: b.p, mine, dead: (b.deadA || 0) + (b.deadD || 0) });
    }
  }
  const c = me >= 0 ? game.countries[me] : null;
  if (c && c.alive) { out.unrest = c.unrest || 0; out.capital = c.capital; }
  return out;
}

// A loudness for unrest: silent while the country is calm, a full crowd at the capital past 85.
function audioUnrestLevel(unrest) { return audioClamp(((unrest || 0) - 35) / 50); }

const GameAudio = {
  ctx: null, state: Object.assign({}, AUDIO.DEFAULTS), buses: {}, master: null, beds: null,
  grains: { map: 0, mood: 0, ui: 0 }, unlocks: [], seen: null, timer: 0, lastTick: 0, scene: null, mood: null,

  init() {
    this.load();
    if (typeof document === 'undefined') return;
    const unlock = () => this.unlock();
    // Touch browsers count only some events as a gesture that may start sound: listen to all of them.
    for (const ev of ['pointerdown', 'pointerup', 'click', 'touchend', 'keydown']) document.addEventListener(ev, unlock, true);
    // The interface: paper and ink.
    document.addEventListener('click', e => this.onClick(e), true);
    window.addEventListener('keydown', e => {
      if ((e.key === 'm' || e.key === 'M') && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target.matches && e.target.matches('input, select, textarea'))) this.setMuted(!this.state.muted);
    });
    document.addEventListener('visibilitychange', () => this.syncRunning());
    this.observeWindows();
    this.addButton();
  },

  load() {
    try {
      const raw = JSON.parse(localStorage.getItem(AUDIO.KEY) || '{}');
      for (const k in AUDIO.DEFAULTS) {
        if (k === 'muted') this.state.muted = !!raw.muted;
        else if (Number.isFinite(+raw[k])) this.state[k] = audioClamp(+raw[k]);
      }
    } catch (e) { /* private window */ }
  },

  save() {
    try { localStorage.setItem(AUDIO.KEY, JSON.stringify(this.state)); } catch (e) { /* private window */ }
  },

  get(k) { return k ? this.state[k] : Object.assign({}, this.state); },

  set(k, v) {
    if (!(k in AUDIO.DEFAULTS)) return;
    this.state[k] = k === 'muted' ? !!v : audioClamp(+v);
    this.save();
    this.applyVolumes();
    if (k === 'muted') { this.syncButton(); this.syncRunning(); }
  },

  setMuted(v) { this.set('muted', v); },

  reset() {
    this.state = Object.assign({}, AUDIO.DEFAULTS);
    this.save();
    this.applyVolumes(); this.syncButton(); this.syncRunning();
  },

  context() { return this.ctx; },
  bus(name) { return this.buses[name] || null; },
  onUnlock(fn) { if (this.ctx) { try { fn(this.ctx); } catch (e) { console.error(e); } } else this.unlocks.push(fn); },

  // The game's clock stands still: the world falls silent (life on the map stands still then too).
  paused() {
    if (typeof MapLife !== 'undefined' && MapLife.rate) return !(MapLife.rate() > 0);
    return typeof App === 'undefined' || !(App.speed > 0);
  },

  // The world is heard: a game is on, a nation chosen, and its clock running.
  isLive() {
    return typeof App !== 'undefined' && !!App.game && !this.paused() && !(typeof UI !== 'undefined' && UI.choosing);
  },

  // Browsers start sound only from a click or a key: the first one makes the sound graph.
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended' && this.wantRunning()) this.ctx.resume().catch(() => {}); return; }
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return;
    let ctx;
    try { ctx = new AC({ latencyHint: 'playback' }); } catch (e) { return; }
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.01; comp.release.value = 0.25;
    comp.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.connect(comp);
    for (const b of AUDIO.BUSES) { const g = ctx.createGain(); g.connect(this.master); this.buses[b] = g; }
    // The world and its mood start silent and come up once the game runs.
    this.buses.map.gain.value = 0; this.buses.mood.gain.value = 0;
    this.makeNoise();
    this.applyVolumes();
    this.makeBeds();
    this.timer = setInterval(() => this.tick(), AUDIO.TICK_MS);
    this.syncRunning();
    for (const fn of this.unlocks.splice(0)) { try { fn(ctx); } catch (e) { console.error(e); } }
  },

  wantRunning() { return !this.state.muted && !(typeof document !== 'undefined' && document.hidden); },

  // Muted or in a hidden tab, the sound graph stops altogether (no work for the computer).
  syncRunning() {
    if (!this.ctx) return;
    if (this.wantRunning()) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); }
    else if (this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
  },

  applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, s = this.state;
    this.master.gain.setTargetAtTime(s.muted ? 0 : s.master, t, 0.05);
    this.buses.ui.gain.setTargetAtTime(s.ui, t, 0.05);
    this.buses.music.gain.setTargetAtTime(s.music, t, 0.05);
    // The map and mood buses follow the game's clock too (tick).
    this.lastLive = null;
  },

  makeNoise() {
    const ctx = this.ctx, n = ctx.sampleRate * 2;
    const white = ctx.createBuffer(1, n, ctx.sampleRate), brown = ctx.createBuffer(1, n, ctx.sampleRate);
    const W = white.getChannelData(0), Br = brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) {
      W[i] = Math.random() * 2 - 1;
      last = (last + 0.02 * W[i]) / 1.02;
      Br[i] = last * 3.5;
    }
    this.white = white; this.brown = brown;
  },

  noise(brown, loop) {
    const s = this.ctx.createBufferSource();
    s.buffer = brown ? this.brown : this.white;
    s.loop = loop !== false;
    return s;
  },

  filter(type, freq, q) {
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; if (q != null) f.Q.value = q;
    return f;
  },

  // A slow wobble on a parameter: lfo(rate, depth) connected into param (which keeps its own value as centre).
  // A short sound passes the time it ends (stopAt), so the wobble stops and its nodes can go; the beds' run on.
  lfo(param, rate, depth, type, stopAt) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type || 'sine'; o.frequency.value = rate; g.gain.value = depth;
    o.connect(g); g.connect(param); o.start();
    if (stopAt != null) o.stop(stopAt);
    return o;
  },

  chain(...nodes) { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); return nodes[nodes.length - 1]; },

  // The continuous sounds: each its own little graph ending in a gain (its level) and a panner, kept running.
  makeBeds() {
    const ctx = this.ctx, mk = (bus, build) => {
      const level = ctx.createGain(), pan = ctx.createStereoPanner();
      level.gain.value = 0;
      build(level);
      level.connect(pan); pan.connect(this.buses[bus]);
      return { level, pan };
    };
    this.beds = {
      // Works running: the low rumble of engines and the clatter of machines.
      works: mk('map', out => {
        const n0 = this.noise(true), rumble = this.chain(n0, this.filter('lowpass', 150), ctx.createGain());
        rumble.gain.value = 0.55; rumble.connect(out);
        n0.start(0, Math.random());
        const clat = ctx.createGain(); clat.gain.value = 0.5;
        const n = this.noise(); this.chain(n, this.filter('bandpass', 1300, 2.5), clat); clat.connect(out);
        this.lfo(clat.gain, 4.6, 0.45, 'square');
        const n2 = this.noise(); const th = ctx.createGain(); th.gain.value = 0.3;
        this.chain(n2, this.filter('bandpass', 420, 4), th); th.connect(out);
        this.lfo(th.gain, 1.5, 0.3, 'triangle');
        n.start(0, Math.random()); n2.start(0, Math.random());
      }),
      // The sea where ships sail and lie at port: waves coming in and going out.
      sea: mk('map', out => {
        const g = ctx.createGain(); g.gain.value = 0.6;
        const n = this.noise(); this.chain(n, this.filter('lowpass', 700), g); g.connect(out);
        this.lfo(g.gain, 0.11, 0.4);
        const g2 = ctx.createGain(); g2.gain.value = 0.25;
        const n2 = this.noise(true); this.chain(n2, this.filter('lowpass', 260), g2); g2.connect(out);
        this.lfo(g2.gain, 0.07, 0.2);
        n.start(0, Math.random()); n2.start(0, Math.random());
      }),
      // Goods trains on the line: steam's chuff, later a diesel's hum (set by the year in tick).
      train: mk('map', out => {
        const steam = ctx.createGain(), diesel = ctx.createGain();
        steam.connect(out); diesel.connect(out);
        const ch = ctx.createGain(); ch.gain.value = 0.45;
        const n = this.noise(); this.chain(n, this.filter('bandpass', 480, 1.3), ch); ch.connect(steam);
        this.lfo(ch.gain, 3.4, 0.45, 'sawtooth');
        const rail = ctx.createGain(); rail.gain.value = 0.35;
        const n2 = this.noise(true); this.chain(n2, this.filter('lowpass', 220), rail); rail.connect(steam); rail.connect(diesel);
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 47;
        const dg = ctx.createGain(); dg.gain.value = 0.22; this.chain(o, this.filter('lowpass', 180), dg); dg.connect(diesel);
        this.lfo(o.frequency, 0.2, 1.5);
        n.start(0, Math.random()); n2.start(0, Math.random()); o.start();
        this._steam = steam; this._diesel = diesel;
      }),
      // A big town's streets, zoomed in: voices and wheels.
      town: mk('map', out => this.babble(out, [320, 560, 880, 1250], 0.3, [0.9, 1.3, 0.7, 1.7])),
      // Wind over parched fields and famine land.
      wind: mk('map', out => {
        const f = this.filter('bandpass', 420, 0.9), g = ctx.createGain(); g.gain.value = 0.8;
        const n = this.noise(); this.chain(n, f, g); g.connect(out);
        this.lfo(f.frequency, 0.06, 180); this.lfo(g.gain, 0.13, 0.35);
        n.start(0, Math.random());
      }),
      // The people restless: a crowd at the capital as unrest rises (mood).
      crowd: mk('mood', out => this.babble(out, [300, 520, 840, 1300, 1900], 0.38, [3.1, 4.3, 5.7, 2.6, 6.2])),
    };
  },

  // Voices heard together: bands of noise around a voice's formants, each coming and going at its own pace.
  babble(out, freqs, each, rates) {
    const ctx = this.ctx;
    freqs.forEach((f, i) => {
      const g = ctx.createGain(); g.gain.value = each;
      const n = this.noise(); this.chain(n, this.filter('bandpass', f, 3), g); g.connect(out);
      this.lfo(g.gain, rates[i % rates.length], each * 0.9);
      n.start(0, Math.random() * 1.8);
    });
  },

  // The view: screen size and pixels per map tile, as life on the map last drew it.
  view() {
    const wrap = typeof document !== 'undefined' && document.getElementById('map-wrap');
    const r = wrap ? wrap.getBoundingClientRect() : { width: 1, height: 1 };
    const g = typeof App !== 'undefined' ? App.game : null;
    const year = g ? (typeof freightYear === 'function' ? freightYear(g) : (g.startYear || 1950) + (typeof yearsOf === 'function' ? Math.floor(yearsOf(g.month || 0)) : 0)) : 1950;
    return { w: r.width, h: r.height, pxt: typeof MapLife !== 'undefined' ? MapLife.pxt || 0 : 0, year };
  },

  // Where a province is on screen, if it is: the flat map's scale, or the tabletop's camera.
  screenOf(prov) {
    const g = App.game, p = g && g.world.provinces[prov];
    if (!p) return null;
    const wrap = document.getElementById('map-wrap'), wr = wrap.getBoundingClientRect();
    let q = null;
    if (App.map3d && App.map3d.active && App.map3d.world) {
      const v3 = App.map3d; q = v3.project(p.lx + 0.5, p.ly + 0.5, v3.paperBlend() > 0.98);
    } else if (App.renderer && App.renderer.canvas) {
      const mr = App.renderer.canvas.getBoundingClientRect();
      q = [mr.left - wr.left + (p.lx + 0.5) * mr.width / g.world.W, mr.top - wr.top + (p.ly + 0.5) * mr.height / g.world.H];
    }
    if (!q || q[0] < 0 || q[1] < 0 || q[0] > wr.width || q[1] > wr.height) return { on: false, x: wr.width / 2, y: wr.height / 2 };
    return { on: true, x: q[0], y: q[1] };
  },

  tick() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime, dt = Math.min(0.5, this.lastTick ? now - this.lastTick : AUDIO.TICK_MS / 1000);
    this.lastTick = now;
    const game = typeof App !== 'undefined' ? App.game : null;
    const live = this.isLive();
    if (live !== this.lastLive) {
      this.buses.map.gain.setTargetAtTime(live ? this.state.map : 0, now, live ? 0.5 : 0.25);
      this.buses.mood.gain.setTargetAtTime(live ? this.state.mood : 0, now, live ? 0.5 : 0.25);
      this.lastLive = live;
    }
    if (!live) return;
    const lifeOn = typeof MapLife !== 'undefined' && MapLife.active && MapLife.active();
    const view = this.view();
    const scene = this.scene = audioSceneOf(lifeOn ? MapLife.hits : [], view);
    // Faster game speeds are busier, but less than the calendar (as on the map).
    const pace = typeof MapLife !== 'undefined' && MapLife.rate ? Math.sqrt(Math.max(0.3, MapLife.rate())) : 1;
    const B = this.beds;
    const setBed = (bed, level, pan) => { bed.level.gain.setTargetAtTime(level, now, 0.7); bed.pan.pan.setTargetAtTime(pan, now, 0.7); };
    setBed(B.works, scene.beds.works.level * 1.3, scene.beds.works.pan);
    setBed(B.sea, scene.beds.sea.level * 1.4, scene.beds.sea.pan);
    setBed(B.train, scene.beds.train.level * 1.1, scene.beds.train.pan);
    setBed(B.town, scene.beds.town.level * 1.0, scene.beds.town.pan);
    setBed(B.wind, scene.beds.wind.level * 1.2, scene.beds.wind.pan);
    this._steam.gain.setTargetAtTime(scene.steam ? 1 : 0, now, 1);
    this._diesel.gain.setTargetAtTime(scene.steam ? 0 : 1, now, 1);
    // The short sounds, each from one of the things on screen that makes it.
    const R = AUDIO.RATE;
    for (const k in R) {
      const list = scene.src[k];
      if (!list || !list.length) continue;
      let sum = 0;
      for (const s of list) sum += s.w;
      const rate = R[k] * Math.min(3, sum) * pace;
      if (Math.random() >= rate * dt) continue;
      let pick = Math.random() * sum, s = list[0];
      for (const x of list) { pick -= x.w; if (pick <= 0) { s = x; break; } }
      this.play(k, s, scene);
    }
    // News as it appears on the map.
    let started = 0;
    for (const s of scene.src.news || []) {
      const v = s.v;
      if (!this.seen) this.seen = new WeakSet();
      if (this.seen.has(v)) continue;
      this.seen.add(v);
      if (typeof MapLife !== 'undefined' && MapLife.clock - v.born > 1500) continue;
      if (started++ < AUDIO.NEWS_PER_TICK) this.news(v, s);
    }
    this.tickMood(game, dt, now, pace);
  },

  tickMood(game, dt, now, pace) {
    const me = typeof UI !== 'undefined' && !UI.choosing ? game.player : -1;
    const key = game.month + ':' + me + ':' + (game.wars ? game.wars.length : 0);
    if (key !== this._moodKey || !this.mood || this.mood.game !== game) { this.mood = audioMoodOf(game, me); this.mood.game = game; this._moodKey = key; }
    const M = this.mood;
    // A crowd at the capital: near when the capital is on screen, further off when not.
    const lvl = audioUnrestLevel(M.unrest);
    let pan = 0, g = 0;
    if (lvl > 0 && M.capital >= 0) {
      const q = this.screenOf(M.capital), view = this.view();
      if (q) { pan = q.on ? Math.max(-1, Math.min(1, (q.x - view.w / 2) / (view.w / 2))) * 0.8 : 0; g = lvl * (q.on ? 0.3 + 0.7 * (this.scene ? this.scene.near : 1) : 0.3); }
    }
    this.beds.crowd.level.gain.setTargetAtTime(g * 1.1, now, 1.2);
    this.beds.crowd.pan.pan.setTargetAtTime(pan, now, 1.2);
    // Guns from the battles fought this month: on screen where they were, or far off for your own wars.
    // More battles, more reports, up to a ceiling; one battle drawn at random each time.
    const nb = M.battles.length;
    if (nb && Math.random() < Math.min(AUDIO.MAX_GUNS, AUDIO.BATTLE_RATE * nb) * pace * dt) {
      const b = M.battles[Math.floor(Math.random() * nb)];
      const q = this.screenOf(b.prov);
      if (!q || (!q.on && !b.mine)) return;
      const big = Math.min(1, 0.4 + Math.log10(1 + b.dead) / 6);
      const view = this.view();
      const s = { pan: q.on ? Math.max(-1, Math.min(1, (q.x - view.w / 2) / (view.w / 2))) * 0.85 : 0, g: q.on ? big * (0.35 + 0.65 * (this.scene ? this.scene.near : 1)) : big * 0.35 };
      this.guns(s, !q.on, this.scene ? this.scene.year : 1950);
    }
  },

  // ---- Short sounds ----
  // Each makes a few nodes, plays and lets them go; at most MAX_GRAINS at once.
  voice(bus, pan, gain, dur) {
    if (!this.ctx || this.grains[bus] >= (AUDIO.MAX_GRAINS[bus] || 8)) return null;
    const ctx = this.ctx, g = ctx.createGain(), p = ctx.createStereoPanner();
    g.gain.value = gain * AUDIO.GRAIN_GAIN; p.pan.value = Math.max(-1, Math.min(1, pan || 0));
    g.connect(p); p.connect(this.buses[bus]);
    this.grains[bus]++;
    setTimeout(() => { this.grains[bus]--; try { p.disconnect(); } catch (e) { /* gone */ } }, (dur + 0.3) * 1000);
    return g;
  },

  env(param, t, a, peak, d) {
    param.setValueAtTime(0.0001, t);
    param.exponentialRampToValueAtTime(peak, t + a);
    param.exponentialRampToValueAtTime(0.0001, t + a + d);
  },

  burst(out, t, type, freq, q, a, d, peak, brown) {
    const n = this.noise(brown, false), f = this.filter(type, freq, q), g = this.ctx.createGain();
    this.chain(n, f, g); g.connect(out);
    this.env(g.gain, t, a, peak, d);
    n.start(t, Math.random() * 1.5, a + d + 0.05);
    return f;
  },

  tone(out, t, type, f0, f1, a, d, peak) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + a + d);
    o.connect(g); g.connect(out);
    this.env(g.gain, t, a, peak, d);
    o.start(t); o.stop(t + a + d + 0.05);
    return o;
  },

  bell(out, t, f, peak, d) {
    [[1, 1], [2.01, 0.5], [2.76, 0.4], [5.4, 0.18]].forEach(([m, a], i) => this.tone(out, t, 'sine', f * m, null, 0.004, d / (1 + i * 0.6), peak * a));
  },

  play(kind, s, scene) {
    const t = this.ctx.currentTime + 0.02 + Math.random() * 0.05;
    switch (kind) {
      case 'site': {
        const out = this.voice('map', s.pan, s.g * 0.55, 2.2);
        if (!out) return;
        if (Math.random() < 0.18) { // a saw
          const f = this.burst(out, t, 'bandpass', 2100, 2.2, 0.05, 1.1, 0.35);
          this.lfo(f.frequency, 2.6, 500, 'triangle', t + 1.25);
          return;
        }
        const blows = 2 + Math.floor(Math.random() * 3), gap = 0.26 + Math.random() * 0.12, metal = Math.random() < 0.4;
        for (let i = 0; i < blows; i++) {
          const ti = t + i * gap;
          this.tone(out, ti, 'sine', 190, 95, 0.002, 0.09, 0.6);
          this.burst(out, ti, 'bandpass', metal ? 3200 : 1800, 4, 0.001, metal ? 0.12 : 0.04, 0.5);
          if (metal) this.tone(out, ti, 'sine', 1240, null, 0.002, 0.18, 0.12);
        }
        return;
      }
      case 'port': {
        const out = this.voice('map', s.pan, s.g * 0.4, 2.5);
        if (!out) return;
        if (Math.random() < 0.55) { this.bell(out, t, 1180, 0.25, 1.4); this.bell(out, t + 0.45, 1180, 0.22, 1.4); } else this.gull(out, t);
        return;
      }
      case 'ship': {
        const out = this.voice('map', s.pan, s.g * 0.35, 3);
        if (!out) return;
        if (scene.steamers) { // a steamer's horn
          const lp = this.filter('lowpass', 700); lp.connect(out);
          this.tone(lp, t, 'sawtooth', 108, 106, 0.15, 1.8, 0.3); this.tone(lp, t, 'sawtooth', 162, 160, 0.15, 1.8, 0.2);
        } else { this.bell(out, t, 990, 0.2, 1.2); }
        return;
      }
      case 'train': {
        const out = this.voice('map', s.pan, s.g * 0.3, 1.8);
        if (!out) return;
        if (scene.steam) { // a steam whistle
          [880, 1108, 1320].forEach(f => this.tone(out, t, 'sine', f * 0.97, f, 0.08, 0.9, 0.12));
          this.burst(out, t, 'bandpass', 2500, 1.5, 0.05, 0.9, 0.08);
        } else { // a diesel's two-tone horn
          const lp = this.filter('lowpass', 1400); lp.connect(out);
          this.tone(lp, t, 'square', 311, null, 0.05, 1.0, 0.08); this.tone(lp, t, 'square', 370, null, 0.05, 1.0, 0.07);
        }
        return;
      }
      case 'wagon': case 'envoy': {
        const out = this.voice('map', s.pan, s.g * 0.3, 1.6);
        if (!out) return;
        const n = kind === 'envoy' ? 6 : 4;
        for (let i = 0; i < n; i++) {
          const ti = t + i * 0.21 + (i % 2) * 0.05;
          this.burst(out, ti, 'bandpass', 950, 3, 0.002, 0.04, 0.6);
          this.tone(out, ti, 'sine', 300, 180, 0.002, 0.05, 0.25);
        }
        if (kind === 'wagon') this.burst(out, t, 'lowpass', 260, 0.7, 0.2, 0.9, 0.35, true);
        return;
      }
      case 'trek': {
        const out = this.voice('map', s.pan, s.g * 0.3, 2.2);
        if (!out) return;
        for (let i = 0; i < 7; i++) this.burst(out, t + i * 0.27 + Math.random() * 0.06, 'lowpass', 600, 0.8, 0.003, 0.07, 0.4);
        return;
      }
      case 'famine': {
        const out = this.voice('map', s.pan, s.g * 0.35, 1.6);
        if (!out) return;
        this.caw(out, t); if (Math.random() < 0.6) this.caw(out, t + 0.35);
        return;
      }
      default: return;
    }
  },

  caw(out, t) {
    const f = this.filter('bandpass', 1250, 3); f.connect(out);
    this.tone(f, t, 'sawtooth', 640, 470, 0.01, 0.24, 0.5);
  },

  gull(out, t) {
    const f = this.filter('bandpass', 1800, 2); f.connect(out);
    for (let i = 0; i < 3; i++) this.tone(f, t + i * 0.22, 'triangle', 1900, 1300, 0.02, 0.18, 0.25);
  },

  guns(s, far, year) {
    const out = this.voice('mood', s.pan, s.g * 0.6, 2.5);
    if (!out) return;
    const t = this.ctx.currentTime + 0.02;
    const lp = this.filter('lowpass', far ? 220 : 520); lp.connect(out);
    this.burst(lp, t, 'lowpass', 900, 0.7, 0.005, far ? 1.6 : 1.1, 0.9, true);
    this.tone(lp, t, 'sine', 70, 38, 0.005, 1.2, 0.7);
    // From the Great War on, machine guns between the guns.
    if (!far && year >= 1914 && Math.random() < 0.4) for (let i = 0; i < 8; i++) this.burst(out, t + 0.6 + i * 0.075, 'bandpass', 1500, 1.5, 0.001, 0.03, 0.25);
  },

  // A news vignette on screen: its sound, once.
  news(v, s) {
    const out = this.voice('mood', s.pan, s.g * 0.5, 5);
    if (!out) return;
    const t = this.ctx.currentTime + 0.03;
    switch (v.glyph) {
      case 'crowd': case 'riot': case 'bank': { // voices rising and falling away
        const g = this.ctx.createGain(); g.connect(out);
        const dur = v.glyph === 'bank' ? 2.5 : 4;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v.glyph === 'riot' ? 1 : 0.7, t + 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        [300, 520, 840, 1300].forEach((f, i) => { const b = this.burst(g, t, 'bandpass', f, 3, 0.4, dur - 0.4, 0.6); this.lfo(b.frequency, 3 + i * 1.3, f * 0.08, 'sine', t + dur + 0.1); });
        if (v.glyph === 'riot') for (let i = 0; i < 4; i++) { const f = this.filter('bandpass', 900, 2); f.connect(out); this.tone(f, t + 0.5 + i * 0.6 + Math.random() * 0.3, 'sawtooth', 420 + Math.random() * 200, 300, 0.03, 0.35, 0.25); }
        return;
      }
      case 'swords': { // drums when war is declared
        for (let i = 0; i < 9; i++) { const ti = t + i * (i < 6 ? 0.12 : 0.36); this.tone(out, ti, 'sine', 120, 70, 0.003, 0.25, 0.7); this.burst(out, ti, 'bandpass', 220, 1.2, 0.002, 0.12, 0.4); }
        return;
      }
      case 'flag': // a capture or a new government: a gun, or a bell
        if (v.red) { this.tone(out, t, 'sine', 70, 38, 0.005, 1.2, 0.7); this.burst(out, t, 'lowpass', 700, 0.7, 0.005, 1, 0.8, true); } else this.bell(out, t, 520, 0.4, 2.5);
        return;
      case 'ballot': case 'dove': // bells for an election, a peace
        for (let i = 0; i < 4; i++) this.bell(out, t + i * 0.55, [660, 588, 524, 440][i], 0.32, 2.2);
        return;
      case 'flame': // a fire's crackle
        for (let i = 0; i < 26; i++) this.burst(out, t + Math.random() * 2.5, 'highpass', 2200, 0.7, 0.001, 0.02 + Math.random() * 0.04, 0.4);
        this.burst(out, t, 'lowpass', 500, 0.7, 0.4, 2.3, 0.35, true);
        return;
      case 'crows': this.caw(out, t); this.caw(out, t + 0.4); this.caw(out, t + 1.1); return;
      case 'scroll': case 'pact': this.ink(out, t); return;
      case 'shut': this.tone(out, t, 'sine', 160, 70, 0.005, 0.5, 0.6); this.burst(out, t, 'lowpass', 1200, 0.7, 0.003, 0.3, 0.5, true); return; // a door shut
      case 'gear': for (let i = 0; i < 4; i++) this.burst(out, t + i * 0.18, 'bandpass', 2600, 6, 0.001, 0.08, 0.5); return;
      case 'book': this.paper(out, t, 0.3); return;
      default: return;
    }
  },

  // ---- The interface: paper and ink ----
  tap() {
    const out = this.voice('ui', 0, 0.35, 0.2);
    if (out) this.burst(out, this.ctx.currentTime, 'bandpass', 3400, 1.6, 0.001, 0.025, 0.5);
  },

  paper(out, t, dur) {
    const f = this.burst(out, t, 'bandpass', 1600, 1.1, 0.03, dur, 0.5);
    f.frequency.setValueAtTime(1400, t); f.frequency.exponentialRampToValueAtTime(4200, t + dur);
  },

  turn() { const out = this.voice('ui', 0.2, 0.5, 0.6); if (out) this.paper(out, this.ctx.currentTime, 0.32); },
  unfold() { const out = this.voice('ui', 0, 0.35, 0.5); if (out) this.paper(out, this.ctx.currentTime, 0.2); },

  ink(out, t) {
    // A pen across the paper, then the stamp.
    const f = this.burst(out, t, 'bandpass', 3000, 2, 0.02, 0.32, 0.25);
    this.lfo(f.frequency, 23, 600, 'sine', t + 0.4);
    this.tone(out, t + 0.42, 'sine', 110, 60, 0.002, 0.14, 0.8);
    this.burst(out, t + 0.42, 'lowpass', 900, 0.7, 0.001, 0.08, 0.6, true);
  },

  sign() { const out = this.voice('ui', 0, 0.55, 1); if (out) this.ink(out, this.ctx.currentTime); },

  onClick(e) {
    if (!this.ctx || !e.target || !e.target.closest) return;
    const b = e.target.closest('button, [data-act], [data-tab], [data-cat], .click');
    if (!b || b.disabled) return;
    if (b.id === 'btn-next') return this.turn();
    // A choice in a dialog with more than one (an event, a decision): signed and stamped.
    const foot = b.closest('.modal-foot');
    if (foot && foot.querySelectorAll('button').length > 1 && !b.closest('.modal').querySelector('.set-group') && !/^(close|cancel|done|back|not now)$/i.test(b.textContent.trim())) return this.sign();
    if (b.dataset && b.dataset.act && /^(enact|pass|sign|lead|declare|accept|approve)/i.test(b.dataset.act)) return this.sign();
    this.tap();
  },

  // A dialog or a window opening: a sheet unfolded.
  observeWindows() {
    if (typeof MutationObserver === 'undefined') return;
    const watch = () => {
      for (const id of ['modal-root', 'ws-layer']) {
        const root = document.getElementById(id);
        if (!root || root._audioWatched) continue;
        root._audioWatched = true;
        new MutationObserver(ms => {
          if (!this.ctx) return;
          for (const m of ms) for (const n of m.addedNodes) if (n.classList && (n.classList.contains('backdrop') || n.classList.contains('ws-win'))) { this.unfold(); return; }
        }).observe(root, { childList: true });
      }
    };
    watch();
    setTimeout(watch, 1500);
  },

  // The mute button on the map's bar.
  addButton() {
    const bar = document.getElementById('map-zoom');
    if (!bar || document.getElementById('sound-btn')) return;
    const b = document.createElement('button');
    b.id = 'sound-btn'; b.className = 'wv-btn';
    b.addEventListener('click', e => { e.stopPropagation(); this.unlock(); this.setMuted(!this.state.muted); });
    bar.appendChild(b);
    this.btn = b;
    this.syncButton();
  },

  syncButton() {
    const b = this.btn;
    if (!b) return;
    const off = this.state.muted;
    b.classList.toggle('active', !off);
    b.setAttribute('aria-label', off ? 'Sound is muted' : 'Sound is on');
    b.setAttribute('aria-pressed', off ? 'true' : 'false');
    b.title = off ? 'Sound is muted. Click (or M) to hear the world again. Volumes are in Settings'
      : 'Sound: what is on screen is what you hear, and the world falls silent while paused. Click (or M) to mute. Volumes are in Settings';
    b.innerHTML = '<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h3l4-3.5v11L6 12H3z"/>' +
      (off ? '<path d="M13 8l4 4M17 8l-4 4"/>' : '<path d="M13 7.5c1 .8 1 4.2 0 5M15.3 5.5c2 1.8 2 7.2 0 9"/>') + '</svg>';
  },

  // The Sound group of the Settings window.
  settingsHtml() {
    const s = this.state, row = (k, label, hint) => `<label class="set-slider" style="display:grid;grid-template-columns:110px 1fr 38px;align-items:center;gap:8px;margin:4px 0">
        <b>${label}</b><input type="range" min="0" max="100" step="1" data-audio-vol="${k}" value="${Math.round(s[k] * 100)}" aria-label="${label} volume"><span data-audio-val="${k}">${Math.round(s[k] * 100)}%</span></label>${hint ? `<p class="small muted" style="margin:-2px 0 6px 118px">${hint}</p>` : ''}`;
    return `<div class="set-group">
        <h4>Sound</h4>
        <label class="set-check"><input type="checkbox" id="set-mute" ${s.muted ? 'checked' : ''}><div><b>Mute all sound</b><span>Also the speaker button on the map, or the M key. Remembered between games.</span></div></label>
        ${row('master', 'Master')}
        ${row('map', 'The map', 'What is on screen: building sites, running works, ports, trains, migrants, famine land. Silent while paused.')}
        ${row('mood', 'The country', 'News where it happens, guns from real battles, a restless crowd as unrest rises.')}
        ${row('ui', 'Interface', 'Paper and ink: buttons, pages, windows, decisions stamped.')}
        ${row('music', 'Music')}
      </div>`;
  },

  bindSettings(el) {
    const mute = el.querySelector('#set-mute');
    if (mute) mute.addEventListener('change', () => { this.unlock(); this.setMuted(mute.checked); });
    for (const r of el.querySelectorAll('[data-audio-vol]')) {
      r.addEventListener('input', () => {
        const k = r.dataset.audioVol;
        this.set(k, r.value / 100);
        const v = el.querySelector(`[data-audio-val="${k}"]`);
        if (v) v.textContent = r.value + '%';
      });
      r.addEventListener('change', () => { if (r.dataset.audioVol === 'ui' || r.dataset.audioVol === 'master') this.tap(); });
    }
  },
};

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.GameAudio = GameAudio;
  window.addEventListener('DOMContentLoaded', () => GameAudio.init());
}
