'use strict';
// Interface settings & accessibility (ROADMAP: Polish -> Settings, QoL -> Settings).
// Strictly UI-only: persists preferences in localStorage and never touches simulation state.

const SETTINGS_KEY = 'twaisb-settings-v1';
const SETTINGS_DEFAULTS = {
  scale: 100,
  colorblind: false,
  highContrast: false,
  reducedMotion: false,
  vignettes: true, // the few seconds of painted vignette for the player's big moments (js/vignettes.js)
};
const SETTINGS_SCALES = [90, 100, 110, 120];

const Settings = {
  _state: Object.assign({}, SETTINGS_DEFAULTS),

  init() {
    this.load();
    this.apply();
  },

  load() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) { this._state = Object.assign({}, SETTINGS_DEFAULTS); return; }
      const parsed = JSON.parse(raw);
      const scale = SETTINGS_SCALES.includes(+parsed.scale) ? +parsed.scale : 100;
      this._state = {
        scale,
        colorblind: !!parsed.colorblind,
        highContrast: !!parsed.highContrast,
        reducedMotion: !!parsed.reducedMotion,
        vignettes: parsed.vignettes !== false,
      };
    } catch (e) {
      this._state = Object.assign({}, SETTINGS_DEFAULTS);
    }
  },

  save() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this._state)); } catch (e) { /* private window */ }
  },

  get(key) {
    return key ? this._state[key] : Object.assign({}, this._state);
  },

  set(key, val) {
    if (!(key in SETTINGS_DEFAULTS)) return;
    if (key === 'scale') {
      const n = +val;
      this._state.scale = SETTINGS_SCALES.includes(n) ? n : 100;
    } else {
      this._state[key] = !!val;
    }
    this.save();
    this.apply(key === 'colorblind');
  },

  reset() {
    const prevCb = this._state.colorblind;
    this._state = Object.assign({}, SETTINGS_DEFAULTS);
    this.save();
    this.apply(prevCb !== this._state.colorblind);
  },

  isColorblind() {
    return !!this._state.colorblind;
  },

  isReducedMotion() {
    if (this._state.reducedMotion) return true;
    return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  },

  apply(redrawMap) {
    if (typeof document === 'undefined' || !document.body) return;
    const s = this._state;
    document.body.classList.toggle('cb', !!s.colorblind);
    document.body.classList.toggle('hc', !!s.highContrast);
    document.body.classList.toggle('rm', !!s.reducedMotion);
    document.body.classList.toggle('ui-scaled', s.scale !== 100);
    document.documentElement.style.setProperty('--ui-scale', (s.scale / 100).toFixed(2));
    if (redrawMap && typeof App !== 'undefined' && App.game) {
      App.redraw();
      if (typeof UI !== 'undefined' && UI.renderMapModes) UI.renderMapModes();
    }
  },
};
