'use strict';
// Save slots. Games live in IndexedDB (plenty of room for many slots); if it
// is unavailable we fall back to localStorage. Each slot has a small metadata
// record (nation, date, flag) so the load screen does not have to open saves.

const SAVE_DB = 'twaisb', SAVE_LS_PREFIX = 'twaisb-slot-', SAVE_LS_INDEX = 'twaisb-slots';
const AUTOSAVE_ID = 'auto';

const Saves = {
  _db: null,

  open() {
    if (this._db) return this._db;
    this._db = new Promise((resolve) => {
      try {
        if (typeof indexedDB === 'undefined') return resolve(null);
        const req = indexedDB.open(SAVE_DB, 1);
        req.onupgradeneeded = () => { const db = req.result; db.createObjectStore('meta', { keyPath: 'id' }); db.createObjectStore('data'); };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch (e) { resolve(null); }
    });
    return this._db;
  },

  _tx(db, stores, mode, fn) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      const out = fn(tx);
      tx.oncomplete = () => resolve(out && out.result !== undefined ? out.result : out);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  },

  _lsIndex() { try { return JSON.parse(localStorage.getItem(SAVE_LS_INDEX) || '[]'); } catch (e) { return []; } },

  async list() {
    await this.migrateLegacy();
    const db = await this.open();
    let metas;
    if (db) metas = await this._tx(db, ['meta'], 'readonly', tx => tx.objectStore('meta').getAll());
    else metas = this._lsIndex();
    return (metas || []).sort((a, b) => b.savedAt - a.savedAt);
  },

  async put(meta, data) {
    meta.savedAt = Date.now();
    const db = await this.open();
    if (db) {
      await this._tx(db, ['meta', 'data'], 'readwrite', tx => { tx.objectStore('meta').put(meta); tx.objectStore('data').put(data, meta.id); });
      return;
    }
    localStorage.setItem(SAVE_LS_PREFIX + meta.id, data);
    const idx = this._lsIndex().filter(m => m.id !== meta.id);
    idx.push(meta);
    localStorage.setItem(SAVE_LS_INDEX, JSON.stringify(idx));
  },

  async get(id) {
    const db = await this.open();
    if (db) return this._tx(db, ['data'], 'readonly', tx => tx.objectStore('data').get(id));
    return localStorage.getItem(SAVE_LS_PREFIX + id);
  },

  async remove(id) {
    const db = await this.open();
    if (db) { await this._tx(db, ['meta', 'data'], 'readwrite', tx => { tx.objectStore('meta').delete(id); tx.objectStore('data').delete(id); }); return; }
    localStorage.removeItem(SAVE_LS_PREFIX + id);
    localStorage.setItem(SAVE_LS_INDEX, JSON.stringify(this._lsIndex().filter(m => m.id !== id)));
  },

  // Metadata shown on the load screen.
  metaFor(game, id, name) {
    const c = game.countries[game.player];
    return {
      id, name: name || (c ? c.name : 'Saved game'), auto: id === AUTOSAVE_ID, date: gameDate(game), month: game.month,
      nation: c ? c.name : '—', formal: c ? formalName(c) : '', color: c ? c.color : '#777', gov: c ? c.gov : 'democracy',
      model: game.world.model, seed: game.seed, campaign: !!game.campaign, v: SAVE_VERSION,
    };
  },

  // The single save slot from earlier versions becomes an ordinary slot.
  async migrateLegacy() {
    if (this._migrated) return;
    this._migrated = true;
    let str = null;
    try { str = localStorage.getItem('twaisb-save-v1'); } catch (e) { return; }
    if (!str) return;
    try {
      const d = JSON.parse(str);
      const c = d.countries && d.countries[d.player];
      const date = `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.month % 12]} ${d.startYear + Math.floor(d.month / 12)}`;
      await this.put({ id: 'legacy', name: c ? c.name : 'Saved game', auto: false, date, month: d.month, nation: c ? c.name : '—', formal: '', color: c ? c.color : '#777', gov: c ? c.gov : 'democracy', seed: d.seed, model: d.opts && d.opts.model, campaign: !!d.campaign, v: d.v }, str);
      localStorage.removeItem('twaisb-save-v1');
    } catch (e) { /* leave the old save alone */ }
  },

  // Validate an imported save JSON string before deserializing or touching the active game.
  validateSaveText(str) {
    if (typeof str !== 'string' || !str.trim()) return { ok: false, error: 'The selected file is empty.' };
    let d;
    try { d = JSON.parse(str); } catch (e) { return { ok: false, error: 'That file is not valid JSON.' }; }
    if (!d || typeof d !== 'object') return { ok: false, error: 'The save file format is invalid.' };
    if (typeof SAVE_VERSION !== 'undefined' && d.v !== SAVE_VERSION) {
      return { ok: false, error: `Save version mismatch (file is v${d.v != null ? d.v : '?'}, game expects v${SAVE_VERSION}).` };
    }
    if (typeof d.seed !== 'string' || !d.opts || typeof d.month !== 'number' || !isFinite(d.month)) {
      return { ok: false, error: 'Save file is missing world seed, options, or date.' };
    }
    if (!Array.isArray(d.countries) || !d.countries.length || !Array.isArray(d.owners) || !Array.isArray(d.provEcon) || d.owners.length !== d.provEcon.length) {
      return { ok: false, error: 'Save file is missing nation or province data.' };
    }
    if (!Number.isInteger(d.player) || d.player < -1 || d.player >= d.countries.length) {
      return { ok: false, error: 'Save file has an invalid player reference.' };
    }
    if (typeof d.rng !== 'number' || !isFinite(d.rng) || !Array.isArray(d.wars) || !Array.isArray(d.log) || !d.worldMarket || typeof d.worldMarket !== 'object') {
      return { ok: false, error: 'Save file is missing core simulation data.' };
    }
    const cn = d.countries[d.player];
    const startYear = d.startYear || 1950;
    const date = `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][((d.month % 12) + 12) % 12]} ${startYear + Math.floor(d.month / 12)}`;
    return {
      ok: true,
      data: d,
      meta: {
        nation: cn ? cn.name : 'Saved game',
        date,
        month: d.month,
        color: cn ? cn.color : '#777',
        gov: cn ? cn.gov : 'democracy',
        seed: d.seed,
        model: d.opts && d.opts.model,
        campaign: !!d.campaign,
        v: d.v,
      },
    };
  },

  exportFilename(name, date) {
    const base = String(name || 'save').trim();
    const dt = String(date || '').trim();
    const hasDate = dt && base.toLowerCase().includes(dt.toLowerCase());
    const raw = hasDate || !dt ? base : `${base}-${dt}`;
    const slug = raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'save';
    return `twaisb-${slug}.json`;
  },

  importLabel(filename, meta) {
    const clean = String(filename || '').replace(/\.json$/i, '').trim();
    if (!clean || /^twaisb-/i.test(clean)) {
      return `${meta && meta.nation ? meta.nation : 'Saved game'}${meta && meta.date ? ' ' + meta.date : ''} (imported)`;
    }
    return clean;
  },

  downloadJson(filename, text) {
    if (typeof Blob === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function' || typeof document === 'undefined') return false;
    try {
      const blob = new Blob([text], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      return true;
    } catch (e) {
      console.error(e);
      return false;
    }
  },
};
