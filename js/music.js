'use strict';
// Music that follows the era and the country's mood (ROADMAP 14q, "Sound and music").
//
// The score is generated as it plays, with Web Audio, and nothing is recorded or commissioned.
// What it plays comes from the game: the mood from the player's own nation as it stands (a war it
// is in, famine in its provinces, unrest, mass strikes and riots in its news, its real output
// rising or falling), and the instruments from the year on the calendar (strings and a flute before
// 1870, a brass band and piano to 1914, clarinet and piano between the wars, vibraphone and electric
// piano after 1945, synthesizers after 1975). GameMusic.describe() says in words what is playing
// and why, so the music is never a mystery.
//
// Recorded tracks come first where they exist: assets/music/<era or any>/<mood>-*.mp3, listed in
// js/music-tracks.js (tools/music-tracks.js writes it from the folder). The same mood and year choose the
// track; the generated score plays only for a mood that has no recording yet (MusicDeck, below).
//
// It plays on the "music" channel of the game's mixer (js/audio.js, GameAudio): that mixer owns the
// volume, the sliders and the mute. Where the mixer is not loaded, it makes its own quiet channel
// and remembers an on/off switch (MUSIC_FALLBACK_KEY).
// Interface only: it reads App.game and never changes the game or its random generator.

const MUSIC_FALLBACK_KEY = 'twaisb-music-v1';

// Eras by calendar year: which instrument plays which part.
const MUSIC_ERAS = [
  { key: 'romantic', from: -Infinity, name: 'strings and a flute', lead: 'flute', chords: 'strings', comp: 'harp', bass: 'cello', drums: 'field' },
  { key: 'brass', from: 1870, name: 'a brass band and piano', lead: 'cornet', chords: 'piano', comp: 'piano', bass: 'tuba', drums: 'field' },
  { key: 'interwar', from: 1914, name: 'clarinet and piano', lead: 'clarinet', chords: 'piano', comp: 'piano', bass: 'upright', drums: 'brushes' },
  { key: 'midcentury', from: 1945, name: 'vibraphone and electric piano', lead: 'vibes', chords: 'epiano', comp: 'epiano', bass: 'upright', drums: 'kit' },
  { key: 'modern', from: 1975, name: 'synthesizers', lead: 'synlead', chords: 'pad', comp: 'arp', bass: 'synbass', drums: 'machine' },
];

const MUSIC_SCALES = {
  ionian: [0, 2, 4, 5, 7, 9, 11], lydian: [0, 2, 4, 6, 7, 9, 11], dorian: [0, 2, 3, 5, 7, 9, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10], harmonic: [0, 2, 3, 5, 7, 8, 11],
};

// Moods: tempo, mode, chord progressions (scale degrees, one chord a bar) and how busy each part is.
// lead: chance a phrase has a melody; notes: onsets a bar; bass: pattern; drums: pattern; comp: arpeggio rate.
const MUSIC_MOODS = {
  calm: { name: 'calm music', bpm: 72, modes: ['ionian', 'lydian'], prog: [[0, 4, 5, 3], [0, 3, 4, 0], [0, 5, 3, 4], [3, 0, 4, 0]], lead: 0.65, notes: 3, bass: 'whole', drums: null, comp: 4, chordVel: 0.8 },
  boom: { name: 'busy, bright music', bpm: 98, modes: ['ionian', 'lydian'], prog: [[0, 3, 4, 0], [0, 5, 3, 4], [0, 1, 4, 0], [3, 4, 2, 5]], lead: 0.85, notes: 5, bass: 'walk', drums: 'light', comp: 8, chordVel: 0.9 },
  hard: { name: 'thin, slow music', bpm: 58, modes: ['aeolian', 'dorian'], prog: [[0, 5, 3, 4], [0, 3, 0, 4], [0, 6, 5, 4]], lead: 0.45, notes: 2, bass: 'sparse', drums: null, comp: 2, chordVel: 0.6 },
  crisis: { name: 'tense music', bpm: 86, modes: ['dorian', 'aeolian'], prog: [[0, 6, 5, 6], [0, 5, 6, 4], [0, 0, 5, 4]], lead: 0.7, notes: 4, bass: 'ostinato', drums: 'pulse', comp: 8, chordVel: 0.85 },
  war: { name: 'a march', bpm: 104, modes: ['harmonic', 'aeolian'], prog: [[0, 5, 4, 0], [0, 3, 4, 4], [0, 5, 3, 4]], lead: 0.8, notes: 4, bass: 'march', drums: 'march', comp: 4, chordVel: 1 },
};

function musicYear(game) {
  // With no game yet, the year a new game would start in (eras.js).
  if (!game || !Number.isFinite(game.startYear)) return ERAS[DEFAULT_ERA].startYear;
  return game.startYear + Math.floor(yearsOf(game.month || 0));
}

function musicEra(year) {
  let e = MUSIC_ERAS[0];
  for (const x of MUSIC_ERAS) if (year >= x.from) e = x;
  return e;
}

// The mood of the player's nation as it stands, with the reason in words.
// Order of weight: a war it is in, famine in its land, unrest or a fresh crisis, its output falling, its output rising.
function musicMood(game) {
  if (!game || !game.countries || game.player == null || game.player < 0) return { key: 'calm', why: 'no nation chosen yet' };
  const c = game.countries[game.player];
  if (!c) return { key: 'calm', why: 'no nation chosen yet' };
  if (!c.alive) return { key: 'hard', why: `${c.name} is no more` };
  const wars = (game.wars || []).filter(w => (w.a || []).includes(c.id) || (w.b || []).includes(c.id));
  if (wars.length) {
    const w = wars[0];
    if (w.civil) return { key: 'war', why: `${c.name} is in a civil war` };
    const side = (w.a || []).includes(c.id) ? w.b : w.a;
    const foe = side && side.length ? game.countries[side[0]] : null;
    return { key: 'war', why: foe ? `${c.name} is at war with ${foe.name}` : `${c.name} is at war` };
  }
  const provs = game.world && game.world.provinces ? game.world.provinces.filter(p => p.owner === c.id) : [];
  const starving = provs.filter(p => p.famine);
  if (starving.length) {
    const pop = provs.reduce((s, p) => s + (p.pop || 0), 0), hungry = starving.reduce((s, p) => s + (p.pop || 0), 0);
    if (starving.length >= 2 || hungry > pop * 0.05) return { key: 'hard', why: `famine in ${starving[0].name}${starving.length > 1 ? ` and ${starving.length - 1} more province${starving.length > 2 ? 's' : ''}` : ''}` };
  }
  const recent = (game.log || []).filter(l => l.kind === 'crisis' && (l.ids || []).includes(c.id) && game.month - l.m <= 1);
  if (recent.length) { const t = recent[recent.length - 1].text || ''; return { key: 'crisis', why: t ? `in the news: "${t.length > 90 ? t.slice(0, 87) + '…' : t}"` : 'a crisis in the news' }; }
  if ((c.unrest || 0) >= 55) return { key: 'crisis', why: `unrest at ${Math.round(c.unrest)}` };
  if (Number.isFinite(c.stability) && c.stability <= 25) return { key: 'crisis', why: `stability down to ${Math.round(c.stability)}` };
  const H = c.hist || {}, r = H.rgdp && H.rgdp.length >= 13 ? H.rgdp : null;
  const growth = r && r[r.length - 13] > 0 ? r[r.length - 1] / r[r.length - 13] - 1 : 0;
  const unemp = c.econ ? c.econ.unemployment || 0 : 0;
  if (growth <= -0.03) return { key: 'hard', why: `output down ${Math.round(-growth * 100)}% in a year` };
  if (unemp >= 0.14) return { key: 'hard', why: `${Math.round(unemp * 100)}% out of work` };
  if (growth >= 0.04 && unemp < 0.08) return { key: 'boom', why: `output up ${Math.round(growth * 100)}% in a year` };
  return { key: 'calm', why: 'a quiet time' };
}

// ---- Instruments: small Web Audio voices, each fire-and-forget. ----
const MusicSynth = {
  noise: null,
  noiseBuf(ctx) {
    if (this.noise && this.noise.ctx === ctx) return this.noise.buf;
    const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = { ctx, buf };
    return buf;
  },
  osc(ctx, type, f, t, end, out, detune) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
    if (detune) o.detune.setValueAtTime(detune, t);
    o.connect(out); o.start(t); o.stop(end + 0.05);
    return o;
  },
  gain(ctx, out) { const g = ctx.createGain(); g.gain.value = 0; g.connect(out); return g; },
  // Sustained envelope: rise, hold, fall. Returns the time the voice is silent.
  sus(g, t, peak, a, dur, rel) {
    const p = g.gain, hold = t + Math.max(a, dur);
    p.setValueAtTime(0.0001, t); p.linearRampToValueAtTime(peak, t + a); p.setValueAtTime(peak, hold);
    p.exponentialRampToValueAtTime(0.0001, hold + rel);
    return hold + rel;
  },
  // Struck envelope: instant attack, exponential decay.
  hit(g, t, peak, decay) {
    const p = g.gain; p.setValueAtTime(0.0001, t); p.linearRampToValueAtTime(peak, t + 0.005);
    p.exponentialRampToValueAtTime(0.0001, t + decay);
    return t + decay;
  },
  lowpass(ctx, f, out, q) { const b = ctx.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = f; b.Q.value = q || 0.7; b.connect(out); return b; },
  vibrato(ctx, oscs, t, end, rate, cents) {
    const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = rate; lg.gain.value = cents;
    l.connect(lg); for (const o of oscs) lg.connect(o.detune);
    l.start(t); l.stop(end + 0.05);
  },
  noiseBurst(ctx, t, out, type, f, q, peak, decay) {
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf(ctx);
    const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q;
    const g = this.gain(ctx, out); s.connect(b); b.connect(g);
    const end = this.hit(g, t, peak, decay); s.start(t, Math.random() * 0.5); s.stop(end + 0.05);
  },

  // Pitched voices: (ctx, out, t, freq, dur, vel).
  strings(ctx, out, t, f, dur, v) {
    const lp = this.lowpass(ctx, Math.min(5000, f * 6), out), g = this.gain(ctx, lp);
    const end = this.sus(g, t, 0.05 * v, 0.35, dur, 0.7);
    const os = [this.osc(ctx, 'sawtooth', f, t, end, g, -7), this.osc(ctx, 'sawtooth', f, t, end, g, 7)];
    this.vibrato(ctx, os, t, end, 5.2, 6);
  },
  cello(ctx, out, t, f, dur, v) {
    const lp = this.lowpass(ctx, 900, out), g = this.gain(ctx, lp);
    const end = this.sus(g, t, 0.09 * v, 0.12, dur, 0.4);
    this.vibrato(ctx, [this.osc(ctx, 'sawtooth', f, t, end, g)], t, end, 4.8, 5);
  },
  flute(ctx, out, t, f, dur, v) {
    const g = this.gain(ctx, out), end = this.sus(g, t, 0.09 * v, 0.07, dur, 0.15);
    const os = [this.osc(ctx, 'sine', f, t, end, g)];
    const h = this.gain(ctx, out); h.gain.setValueAtTime(0.012 * v, t); h.gain.setTargetAtTime(0, end, 0.05);
    os.push(this.osc(ctx, 'triangle', f * 2, t, end, h));
    this.vibrato(ctx, os, t + 0.15, end, 5, 9);
    this.noiseBurst(ctx, t, out, 'bandpass', f * 2, 1.5, 0.02 * v, 0.08);
  },
  harp(ctx, out, t, f, dur, v) {
    const g = this.gain(ctx, out), end = this.hit(g, t, 0.08 * v, 1.6);
    this.osc(ctx, 'triangle', f, t, end, g);
    const g2 = this.gain(ctx, out); this.osc(ctx, 'sine', f * 2, t, this.hit(g2, t, 0.025 * v, 0.6), g2);
  },
  piano(ctx, out, t, f, dur, v) {
    const len = Math.min(2.8, 0.6 + dur * 1.5);
    [[1, 0.09, len], [2, 0.03, len * 0.5], [3, 0.012, len * 0.3]].forEach(([m, p, d]) => {
      const g = this.gain(ctx, out); this.osc(ctx, 'sine', f * m, t, this.hit(g, t, p * v, d), g, m === 1 ? 2 : 0);
    });
  },
  cornet(ctx, out, t, f, dur, v) {
    const lp = this.lowpass(ctx, f * 2, out, 1.2), g = this.gain(ctx, lp);
    const end = this.sus(g, t, 0.07 * v, 0.04, dur, 0.12);
    lp.frequency.setValueAtTime(f * 1.5, t); lp.frequency.linearRampToValueAtTime(f * 5, t + 0.07); lp.frequency.setTargetAtTime(f * 3, t + 0.08, 0.2);
    this.vibrato(ctx, [this.osc(ctx, 'sawtooth', f, t, end, g)], t + 0.2, end, 5.5, 7);
  },
  tuba(ctx, out, t, f, dur, v) {
    const lp = this.lowpass(ctx, f * 3, out, 1), g = this.gain(ctx, lp);
    this.osc(ctx, 'sawtooth', f, t, this.sus(g, t, 0.1 * v, 0.03, Math.min(dur, 0.5), 0.15), g);
  },
  clarinet(ctx, out, t, f, dur, v) {
    const lp = this.lowpass(ctx, f * 4, out), g = this.gain(ctx, lp);
    const end = this.sus(g, t, 0.05 * v, 0.05, dur, 0.15);
    this.vibrato(ctx, [this.osc(ctx, 'square', f, t, end, g)], t + 0.25, end, 4.5, 6);
  },
  upright(ctx, out, t, f, dur, v) {
    const lp = this.lowpass(ctx, 600, out), g = this.gain(ctx, lp), end = this.hit(g, t, 0.16 * v, Math.min(1.2, 0.4 + dur));
    this.osc(ctx, 'triangle', f, t, end, g);
    const g2 = this.gain(ctx, lp); this.osc(ctx, 'sine', f * 2, t, this.hit(g2, t, 0.04 * v, 0.15), g2);
  },
  vibes(ctx, out, t, f, dur, v) {
    const trem = ctx.createGain(); trem.gain.value = 0.8; trem.connect(out);
    const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 5.5; lg.gain.value = 0.2; l.connect(lg); lg.connect(trem.gain);
    const g = this.gain(ctx, trem), end = this.hit(g, t, 0.08 * v, 2.2);
    this.osc(ctx, 'sine', f, t, end, g);
    const g2 = this.gain(ctx, trem); this.osc(ctx, 'sine', f * 4, t, this.hit(g2, t, 0.015 * v, 0.3), g2);
    l.start(t); l.stop(end + 0.05);
  },
  epiano(ctx, out, t, f, dur, v) {
    const g = this.gain(ctx, out), end = this.hit(g, t, 0.07 * v, Math.min(2.5, 0.8 + dur));
    const car = this.osc(ctx, 'sine', f, t, end, g);
    const mod = ctx.createOscillator(), mg = ctx.createGain(); mod.frequency.value = f;
    mg.gain.setValueAtTime(f * 1.6, t); mg.gain.exponentialRampToValueAtTime(f * 0.1, t + 0.6);
    mod.connect(mg); mg.connect(car.frequency); mod.start(t); mod.stop(end + 0.05);
  },
  pad(ctx, out, t, f, dur, v) {
    const lp = this.lowpass(ctx, 1100, out), g = this.gain(ctx, lp), end = this.sus(g, t, 0.035 * v, 0.9, dur, 1.2);
    for (const d of [-9, 0, 9]) this.osc(ctx, 'sawtooth', f, t, end, g, d);
  },
  synlead(ctx, out, t, f, dur, v) {
    const lp = this.lowpass(ctx, 2600, out, 2), g = this.gain(ctx, lp), end = this.sus(g, t, 0.045 * v, 0.02, dur, 0.2);
    this.osc(ctx, 'square', f, t, end, g); this.osc(ctx, 'sawtooth', f, t, end, g, 6);
  },
  arp(ctx, out, t, f, dur, v) {
    const lp = this.lowpass(ctx, 1800, out, 3), g = this.gain(ctx, lp);
    this.osc(ctx, 'square', f, t, this.hit(g, t, 0.035 * v, 0.18), g);
  },
  synbass(ctx, out, t, f, dur, v) {
    const lp = this.lowpass(ctx, 300, out, 4), g = this.gain(ctx, lp), end = this.sus(g, t, 0.11 * v, 0.01, Math.min(dur, 0.4), 0.1);
    lp.frequency.setValueAtTime(900, t); lp.frequency.exponentialRampToValueAtTime(220, t + 0.2);
    this.osc(ctx, 'sawtooth', f, t, end, g);
  },

  // Drums: (ctx, out, t, vel).
  timpani(ctx, out, t, v, f) {
    const g = this.gain(ctx, out), end = this.hit(g, t, 0.22 * v, 1.4);
    const o = this.osc(ctx, 'sine', (f || 73) * 1.04, t, end, g); o.frequency.exponentialRampToValueAtTime(f || 73, t + 0.15);
    this.noiseBurst(ctx, t, out, 'lowpass', 400, 0.7, 0.06 * v, 0.12);
  },
  snare(ctx, out, t, v) {
    this.noiseBurst(ctx, t, out, 'bandpass', 2200, 0.8, 0.09 * v, 0.16);
    const g = this.gain(ctx, out); this.osc(ctx, 'triangle', 190, t, this.hit(g, t, 0.05 * v, 0.07), g);
  },
  bassdrum(ctx, out, t, v) {
    const g = this.gain(ctx, out), end = this.hit(g, t, 0.25 * v, 0.45);
    const o = this.osc(ctx, 'sine', 70, t, end, g); o.frequency.exponentialRampToValueAtTime(42, t + 0.3);
  },
  kick(ctx, out, t, v) {
    const g = this.gain(ctx, out), end = this.hit(g, t, 0.3 * v, 0.3);
    const o = this.osc(ctx, 'sine', 130, t, end, g); o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
  },
  hat(ctx, out, t, v) { this.noiseBurst(ctx, t, out, 'highpass', 7500, 0.7, 0.03 * v, 0.05); },
  brush(ctx, out, t, v) { this.noiseBurst(ctx, t, out, 'bandpass', 3500, 0.6, 0.025 * v, 0.14); },
};

// Drum kits by era: which voice plays the kick, the snare and the time.
const MUSIC_KITS = {
  field: { low: 'bassdrum', snare: 'snare', time: null, roll: 'timpani' },
  brushes: { low: 'bassdrum', snare: 'brush', time: 'brush', roll: 'timpani' },
  kit: { low: 'kick', snare: 'snare', time: 'hat', roll: 'timpani' },
  machine: { low: 'kick', snare: 'snare', time: 'hat', roll: 'kick' },
};

// ---- Recorded tracks ----
// The folders a mood's recording is looked for in, in order: the era's own, "any" (one orchestral set for
// every era), then the nearest other eras; then the same for the moods nearest it. No recording at all:
// the generated score plays.
// A mood with no recording borrows a neighbouring mood's before the generated score is used.
const MUSIC_MOOD_NEAR = { calm: ['boom'], boom: ['calm'], hard: ['crisis', 'calm'], crisis: ['hard', 'war'], war: ['crisis'] };
function musicTracksFor(tracks, eraKey, mood) {
  if (!tracks) return [];
  const i = MUSIC_ERAS.findIndex(e => e.key === eraKey);
  for (const m of [mood].concat(MUSIC_MOOD_NEAR[mood] || [])) {
    const at = k => (tracks[k] && tracks[k][m] && tracks[k][m].length ? tracks[k][m] : null);
    let t = at(eraKey) || at('any');
    for (let d = 1; !t && d < MUSIC_ERAS.length; d++) for (const j of [i - d, i + d]) if (!t && MUSIC_ERAS[j]) t = at(MUSIC_ERAS[j].key);
    if (t) return t;
  }
  return [];
}

// Two <audio> elements, cross-faded. Plain elements, not Web Audio nodes, so files play from file:// too
// (the README's double-click); their volume follows the mixer's master and music sliders and its mute.
const MusicDeck = {
  els: null, fade: [0, 0], target: [0, 0], cur: -1, src: null, mood: null, secs: 4, bad: {}, lastTick: 0, active: false,
  tracks() { return typeof MUSIC_TRACKS !== 'undefined' ? MUSIC_TRACKS : null; },
  level(M) {
    const A = M.mixer(), st = A && A.state;
    if (typeof document !== 'undefined' && document.hidden) return 0;
    if (A) return st && !st.muted ? Math.max(0, Math.min(1, (st.master == null ? 1 : st.master) * (st.music == null ? 1 : st.music))) : 0;
    return M.on ? 0.5 : 0;
  },
  // The elements are made in the first gesture, so later tracks may start without one.
  prime() {
    if (this.els || typeof Audio === 'undefined') return;
    this.els = [new Audio(), new Audio()];
    this.els.forEach(el => { el.preload = 'auto'; el.volume = 0; el.addEventListener('error', () => { if (el.dataset.src) this.bad[el.dataset.src] = true; }); });
  },
  // Called ten times a second. True while a recording carries the music (the generated score rests).
  tick(M) {
    const now = Date.now(), dt = Math.min(0.5, (now - (this.lastTick || now)) / 1000); this.lastTick = now;
    const list = this.els ? musicTracksFor(this.tracks(), M.era.key, M.mood.key).filter(u => !this.bad[u]) : [];
    const level = this.level(M), el = this.cur >= 0 ? this.els[this.cur] : null;
    if (!list.length) { this.target = [0, 0]; this.mood = null; this.active = false; }
    else {
      this.active = true;
      const over = !el || el.ended || this.bad[this.src] || (el.duration > 0 && el.currentTime > el.duration - 0.25);
      if (level > 0 && (over || this.mood !== M.mood.key)) {
        // A new track: another one than the last where the mood has several; a war cuts in fast.
        const pool = list.length > 1 ? list.filter(u => u !== this.src) : list, src = pool[Math.floor(Math.random() * pool.length)];
        const n = this.cur === 0 ? 1 : 0, next = this.els[n];
        this.secs = !el ? 2 : M.mood.key === 'war' && this.mood !== 'war' ? 1 : over ? 0.5 : 4;
        next.dataset.src = src; next.src = src; next.currentTime = 0;
        this.fade[n] = 0; this.target = n === 0 ? [1, 0] : [0, 1];
        this.cur = n; this.src = src; this.mood = M.mood.key;
      }
    }
    if (!this.els) return false;
    for (let i = 0; i < 2; i++) {
      const e = this.els[i], step = dt / Math.max(0.1, this.secs);
      this.fade[i] += Math.max(-step, Math.min(step, this.target[i] - this.fade[i]));
      e.volume = Math.max(0, Math.min(1, this.fade[i] * level * 0.9));
      const want = level > 0 && (this.target[i] > 0 || this.fade[i] > 0.001) && !!e.dataset.src && !this.bad[e.dataset.src] && !e.ended;
      if (want && e.paused) { const r = e.play(); if (r && r.catch) r.catch(() => {}); }
      else if (!want && !e.paused) e.pause();
    }
    return this.active;
  },
  stop() { if (this.els) this.els.forEach(e => e.pause()); this.active = false; this.mood = null; },
};

const GameMusic = {
  ctx: null, out: null, wet: null, on: true, playing: false, timer: null, poll: null,
  mood: { key: 'calm', why: 'no nation chosen yet' }, era: musicEra(ERAS[DEFAULT_ERA].startYear), year: ERAS[DEFAULT_ERA].startYear,
  pending: null, pendingSeen: 0,
  // Score state.
  step: 0, nextTime: 0, phrase: null, bar: 0, phrasesPlayed: 0,

  // Read the game: the mood and era the next phrase will take.
  readGame() {
    const game = typeof App !== 'undefined' ? App.game : null;
    const choosing = typeof UI !== 'undefined' && UI.choosing;
    const m = choosing ? { key: 'calm', why: 'no nation chosen yet' } : musicMood(game);
    this.year = musicYear(game);
    this.era = musicEra(this.year);
    // A mood must hold over two readings before the music turns, so one bad month does not jerk it about;
    // a war turns it at once.
    if (m.key === this.mood.key) { this.mood = m; this.pending = null; return; }
    if (m.key === 'war' || (this.pending && this.pending.key === m.key)) { this.mood = m; this.pending = null; return; }
    this.pending = m;
  },

  // What is playing and why, in words.
  describe() {
    const A = this.mixer(), st = A && A.state;
    if (A ? st && (st.muted || !(st.music > 0)) : !this.on) return 'Music is off.';
    if (!this.playing) return 'Music starts with your first click.';
    const M = MUSIC_MOODS[this.mood.key];
    if (MusicDeck.active) return `Playing ${M.name}, a recording (${this.year}): ${this.mood.why}.`;
    return `Playing ${M.name} on ${this.era.name} (${this.year}): ${this.mood.why}.`;
  },

  // The fallback switch, used only when the game's mixer (GameAudio) is not loaded.
  loadFallback() {
    try { const s = JSON.parse(localStorage.getItem(MUSIC_FALLBACK_KEY) || '{}'); this.on = s.on !== false; } catch (e) { this.on = true; }
  },
  setOn(on) {
    this.on = !!on;
    try { localStorage.setItem(MUSIC_FALLBACK_KEY, JSON.stringify({ on: this.on })); } catch (e) { /* private window */ }
    if (this.out && !this.mixer()) this.out.gain.setTargetAtTime(this.on ? 0.35 : 0, this.ctx.currentTime, 0.3);
    if (this.on && !this.playing) this.start();
    this.syncRunning();
  },
  mixer() { return typeof GameAudio !== 'undefined' && GameAudio && typeof GameAudio.bus === 'function' ? GameAudio : null; },

  init() {
    if (typeof window === 'undefined') return;
    const A = this.mixer();
    if (A && typeof A.onUnlock === 'function') { A.onUnlock(() => this.start()); return; }
    this.loadFallback();
    // Browsers count different events as the gesture that may start sound (touch: pointerup, touchend or click),
    // so listen for all of them until the context really runs.
    const GESTURES = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'];
    const go = () => {
      this.start();
      if (this.ctx && this.ctx.state === 'running') for (const e of GESTURES) window.removeEventListener(e, go, true);
    };
    for (const e of GESTURES) window.addEventListener(e, go, true);
    // Without the mixer, the context is ours to suspend: in a hidden tab, and while music is off.
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => this.syncRunning());
  },

  // Fallback only (the mixer suspends its own context): run the context while music is on and the tab is shown.
  syncRunning() {
    if (this.mixer() || !this.ctx) return;
    const want = this.on && !(typeof document !== 'undefined' && document.hidden);
    try {
      if (want && this.ctx.state === 'suspended') { const r = this.ctx.resume(); if (r && r.catch) r.catch(() => {}); }
      else if (!want && this.ctx.state === 'running') { const r = this.ctx.suspend(); if (r && r.catch) r.catch(() => {}); }
    } catch (e) { /* closed */ }
  },

  // Called from a user gesture (browsers start sound only after one).
  start() {
    if (this.playing) { this.syncRunning(); return; }
    const A = this.mixer();
    let ctx = A ? (typeof A.context === 'function' ? A.context() : A.ctx) : this.ctx;
    if (!ctx && !A) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC || !this.on) return;
      try { ctx = new AC(); } catch (e) { return; }
    }
    if (!ctx) return;
    if (!A && !this.on) return;
    if (ctx.state === 'suspended' && ctx.resume) { try { const r = ctx.resume(); if (r && r.catch) r.catch(() => {}); } catch (e) { /* not allowed yet */ } }
    this.ctx = ctx;
    // Our own level under the channel, so the score sits under the map's sounds; the mixer's music slider scales it.
    this.out = ctx.createGain();
    this.out.gain.value = A ? 0.6 : 0.35;
    this.out.connect(A ? A.bus('music') : ctx.destination);
    this.dry = this.hall(ctx, this.out);
    MusicDeck.prime();
    this.playing = true;
    this.readGame();
    this.mood = this.pending || this.mood; this.pending = null;
    this.nextTime = ctx.currentTime + 0.2;
    this.step = 0; this.phrase = null;
    this.timer = setInterval(() => this.schedule(), 100);
    this.poll = setInterval(() => this.readGame(), 4000);
  },

  // A small hall: the voices' input, sent dry and through a reverb made from decaying noise into out.
  hall(ctx, out) {
    const conv = ctx.createConvolver(), len = Math.floor(ctx.sampleRate * 2.4), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    conv.buffer = ir;
    const wet = ctx.createGain(); wet.gain.value = 0.28;
    const dry = ctx.createGain(); dry.gain.value = 1;
    dry.connect(out); dry.connect(conv); conv.connect(wet); wet.connect(out);
    return dry;
  },

  // Render the score for a mood and era into an offline buffer (the tests, and samples to listen to).
  // moods: [[moodKey, seconds], ...] played one after another.
  async render(eraKey, moods, rate) {
    const sr = rate || 44100, total = moods.reduce((a, m) => a + m[1], 0) + 3;
    const ctx = new OfflineAudioContext(2, Math.ceil(sr * total), sr);
    const M = Object.create(GameMusic), out = ctx.createGain(); out.gain.value = 0.6; out.connect(ctx.destination);
    M.ctx = ctx; M.dry = M.hall(ctx, out); M.era = MUSIC_ERAS.find(e => e.key === eraKey) || MUSIC_ERAS[0];
    M.phrase = null; M.step = 0; M.phrasesPlayed = 0;
    let t = 0.05, until = 0;
    for (const [key, secs] of moods) {
      M.mood = { key, why: 'a sample' }; until += secs;
      while (t < until) { M.playStep(t); t += 60 / M.phrase.M.bpm / 4; }
    }
    return ctx.startRendering();
  },

  stop() {
    clearInterval(this.timer); clearInterval(this.poll);
    this.timer = this.poll = null; this.playing = false;
    MusicDeck.stop();
    if (this.out) { try { this.out.disconnect(); } catch (e) { /* already gone */ } }
    this.out = null;
  },

  // ---- Composition ----
  rand(a) { return a[Math.floor(Math.random() * a.length)]; },

  newPhrase() {
    const M = MUSIC_MOODS[this.mood.key], E = this.era, P = this.phrase;
    // The key wanders now and then, by a fourth or fifth, staying in a comfortable range (C3..A3 for the bass's root).
    let root = P ? P.root : 48 + Math.floor(Math.random() * 7);
    if (P && Math.random() < 0.25) root += this.rand([5, -5, 7, -7, 2, -2]);
    while (root > 57) root -= 12; while (root < 45) root += 12;
    const mode = P && P.mood === this.mood.key && Math.random() < 0.7 ? P.mode : this.rand(M.modes);
    const prog = this.rand(M.prog);
    // A two-bar motif, repeated and answered: rhythm onsets in 16ths and steps on the scale.
    const motif = this.makeMotif(M);
    // Breathing: now and then a phrase has no melody, and in calm times a phrase may thin to chords alone.
    const lead = Math.random() < M.lead && this.phrasesPlayed % 5 !== 4;
    this.phrase = { mood: this.mood.key, era: E, M, root, mode, scale: MUSIC_SCALES[mode], prog, motif, lead, bars: 8, bar: 0, last: 4 };
    this.phrasesPlayed++;
  },

  makeMotif(M) {
    const onsets = new Set([0]);
    const grid = M.bpm >= 95 ? [0, 2, 4, 6, 8, 10, 12, 14] : [0, 4, 6, 8, 10, 12];
    while (onsets.size < Math.min(M.notes * 2, grid.length * 2)) {
      const bar = onsets.size % 2;
      onsets.add(bar * 16 + this.rand(grid));
    }
    const times = [...onsets].sort((a, b) => a - b);
    let deg = this.rand([0, 2, 4]);
    return times.map((s, i) => {
      if (i) deg += this.rand([-2, -1, -1, 1, 1, 2, 0, 3]);
      deg = Math.max(-2, Math.min(9, deg));
      const next = i + 1 < times.length ? times[i + 1] : 32;
      return { s, deg, len: Math.max(1, next - s) };
    });
  },

  midi(n) { return 440 * Math.pow(2, (n - 69) / 12); },
  // Scale degree (may run past 7 or below 0) to a midi note over a root.
  degNote(P, deg, octave) {
    const sc = P.scale, o = Math.floor(deg / 7), i = ((deg % 7) + 7) % 7;
    return P.root + octave * 12 + o * 12 + sc[i];
  },

  play(name, t, note, dur, v) {
    const f = MusicSynth[name];
    if (f) f.call(MusicSynth, this.ctx, this.dry, t, this.midi(note), dur, v);
  },
  drum(name, t, v, f) {
    const d = MusicSynth[name];
    if (d) d.call(MusicSynth, this.ctx, this.dry, t, v, f);
  },

  schedule() {
    if (!this.ctx || !this.playing) return;
    // A recording for this mood carries the music; the generated score plays only where there is none.
    if (MusicDeck.tick(this)) return;
    if (!this.mixer() && !this.on) return;
    const ahead = this.ctx.currentTime + 0.35;
    // After a long stall (a hidden tab), do not try to catch up.
    if (this.nextTime < this.ctx.currentTime - 0.5) this.nextTime = this.ctx.currentTime + 0.05;
    while (this.nextTime < ahead) {
      this.playStep(this.nextTime);
      const P = this.phrase;
      this.nextTime += 60 / P.M.bpm / 4;
    }
  },

  playStep(t) {
    const s = this.step % 16;
    if (s === 0) {
      // A new bar: a new phrase after eight, or at once when a war breaks out.
      const P = this.phrase;
      if (!P || P.bar >= P.bars || (this.mood.key === 'war' && P.mood !== 'war')) {
        const wasWar = P && P.mood === 'war';
        this.newPhrase();
        if (this.mood.key === 'war' && !wasWar) this.roll(t);
      }
    }
    const P = this.phrase, M = P.M, E = P.era, sixteenth = 60 / M.bpm / 4, bar = P.bar;
    const chordDeg = P.prog[bar % P.prog.length];
    const chord = [0, 2, 4].map(k => chordDeg + k);
    // Chords: held a bar on sustained instruments, struck on the beats on keys.
    if (s === 0) {
      const held = E.chords === 'strings' || E.chords === 'pad';
      if (held) for (const d of chord) this.play(E.chords, t, this.degNote(P, d, 1), sixteenth * 16, M.chordVel);
      else for (const d of chord) this.play(E.chords, t, this.degNote(P, d, 1), sixteenth * 8, M.chordVel * 0.8);
    }
    if (s === 8 && E.chords !== 'strings' && E.chords !== 'pad' && M.bpm >= 80) for (const d of chord) this.play(E.chords, t, this.degNote(P, d, 1), sixteenth * 6, M.chordVel * 0.6);
    // Broken chords (harp, piano, arpeggiator) at the mood's rate.
    const every = 16 / M.comp;
    if (E.comp !== E.chords || E.comp === 'piano' || E.comp === 'epiano') {
      if (s % every === 0 && !(s === 0 && E.comp === E.chords)) {
        const k = (s / every) % 4, d = [chord[0], chord[1], chord[2], chord[1] + 0][k] + (k === 2 && M.comp >= 8 ? 7 : 0);
        this.play(E.comp, t, this.degNote(P, d, 1), sixteenth * every, 0.55);
      }
    }
    // Bass.
    const root = this.degNote(P, chordDeg, -1), fifth = this.degNote(P, chordDeg + 4, -1);
    const bp = M.bass;
    if (bp === 'whole' && s === 0) this.play(E.bass, t, root, sixteenth * 15, 0.9);
    else if (bp === 'sparse' && s === 0 && bar % 2 === 0) this.play(E.bass, t, root, sixteenth * 30, 0.8);
    else if (bp === 'walk' && s % 4 === 0) this.play(E.bass, t, [root, this.degNote(P, chordDeg + 2, -1), fifth, this.degNote(P, chordDeg + 5, -1)][s / 4], sixteenth * 3.5, 0.85);
    else if (bp === 'ostinato' && s % 2 === 0) this.play(E.bass, t, s % 8 === 6 ? fifth : root, sixteenth * 1.6, s % 4 === 0 ? 0.9 : 0.6);
    else if (bp === 'march' && s % 4 === 0) this.play(E.bass, t, s % 8 === 0 ? root : fifth, sixteenth * 3, 0.95);
    // Melody: the motif on bars 1-2 and 5-6, answered a step up on 3-4 and closed on the tonic in 7-8.
    if (P.lead) {
      const half = bar % 4 < 2 ? 0 : 1, within = (bar % 2) * 16 + s;
      const shift = half ? (bar < 4 ? 1 : 0) : 0;
      const n = P.motif.find(x => x.s === within);
      if (n && !(bar === 7 && s > 8)) {
        let d = n.deg + shift;
        if (bar === 7 && s === 0) d = 7;
        // Land on a chord tone at the start of a bar.
        if (s === 0) d = this.nearestChordTone(chord, d);
        this.play(E.lead, t, this.degNote(P, d, P.root + 24 > 75 ? 1 : 2), sixteenth * Math.min(n.len, 8) * 0.95, 0.75 + Math.random() * 0.2);
      }
    }
    // Drums.
    const K = MUSIC_KITS[E.drums];
    if (M.drums === 'march') {
      if (s === 0 || s === 8) this.drum(K.low, t, 0.9);
      if ([4, 12].includes(s)) this.drum(K.snare, t, 0.9);
      if ([10, 11, 14].includes(s) && bar % 2 === 1) this.drum(K.snare, t, 0.45);
      if (K.time && s % 2 === 0) this.drum(K.time, t, 0.5);
    } else if (M.drums === 'pulse') {
      if (s === 0 && bar % 2 === 0) this.drum('timpani', t, 0.55, this.midi(P.root - 12));
      if (K.time && s % 4 === 2) this.drum(K.time, t, 0.35);
    } else if (M.drums === 'light' && K.time) {
      if (s === 0) this.drum(K.low, t, 0.5);
      if (s === 8 && E.drums === 'machine') this.drum(K.snare, t, 0.5);
      if (s % 4 === 2) this.drum(K.time, t, 0.4);
    }
    if (s === 15) P.bar++;
    this.step++;
  },

  // The chord tone (in any octave) nearest a scale degree.
  nearestChordTone(chord, d) {
    let best = d, bd = Infinity;
    for (const c of chord) for (let o = -2; o <= 2; o++) { const x = c + 7 * o, dist = Math.abs(x - d); if (dist < bd) { bd = dist; best = x; } }
    return best;
  },

  // The turn into war: a timpani roll.
  roll(t) {
    for (let i = 0; i < 10; i++) this.drum('timpani', t + i * 0.06, 0.2 + i * 0.05, 65);
  },
};

if (typeof window !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => GameMusic.init());
  else GameMusic.init();
}
