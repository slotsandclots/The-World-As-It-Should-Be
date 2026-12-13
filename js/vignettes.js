'use strict';
// Big moments: a few seconds of painted vignette when something great happens to the player's nation
// (ROADMAP "Look and sound", vignettes). Each one is composed from the game as it stands: the nation's
// flag and arms, its ruler's portrait, its capital, and the real numbers of the moment (soldiers under
// arms, the dead, the people of a starving province). Nothing is a canned film.
//
// What counts as a big moment is read from the chronicle (js/chronicle.js), where the simulation records
// it: war declared, a world war, a war's end, a revolution, coup or new constitution, a ruler's death and
// the heir's crowning, civil war, famine, the nation's first railway, and land taken from its people.
//
// A vignette never stops the game: the clock runs on beneath it. A click, a key or Esc skips it, it ends
// by itself after VIGNETTE.MS, and the Settings window turns them off. Painted backdrops go in
// assets/vignettes/<kind>.webp (assets/ART_BRIEF_SCENES.md); until then the event plates and the
// drawn scenes stand in.

const VIGNETTE = { MS: 6500, QUEUE: 3, GAP_MS: 420 };
// Moments that can come often at speed: at most one of a kind in this many months (game time).
const VIGNETTE_COOLDOWN = { famine: RHYTHM.YEAR, colonized: RHYTHM.YEAR, civilWar: RHYTHM.YEAR };

// The moments, by chronicle record type: which records are the player's, the scene beneath, and the words.
const VIGNETTE_KINDS = ['war', 'worldWar', 'warEnd', 'regime', 'succession', 'civilWar', 'famine', 'firstRailway', 'colonized'];

function vgGov(k) { return typeof GOVS !== 'undefined' && GOVS[k] ? GOVS[k].name : k; }
function vgNum(n) { return Math.round(n || 0).toLocaleString('en-US'); }
function vgSoldiers(n) { return typeof fmtSoldiers === 'function' ? fmtSoldiers(n).replace(/^About /, '') : vgNum(n); }
function vgWarOf(g, id) { return (g.wars || []).find(w => w.id === id) || (g.pastWars || []).find(w => w.id === id) || null; }

// The vignette a chronicle record makes for player `pid`, or null when the record is not the player's
// big moment. Pure: reads the game, changes nothing (the tests call it headless).
// Returns { kind, scene, title, kicker, lines: [text], flags: [nation ids], leader: character or null }.
function vignetteOf(g, r, pid) {
  if (!r || !VIGNETTE_KINDS.includes(r.t) || !(r.a || []).includes(pid)) return null;
  const C = g.countries[pid];
  if (!C) return null;
  const d = r.d || {}, other = id => g.countries[id];
  const cap = g.world && g.world.provinces[C.capital] ? g.world.provinces[C.capital].name : C.name;
  const when = typeof gameDate === 'function' ? gameDate(g, r.m) : '';
  const v = { kind: r.t, scene: 'city', title: '', kicker: `${C.name} · ${cap} · ${when}`, lines: [], flags: [pid], leader: C.leader || null };
  switch (r.t) {
    case 'war': {
      const foeId = r.a[0] === pid ? r.a[1] : r.a[0], F = other(foeId), w = vgWarOf(g, d.war);
      if (!F) return null;
      v.scene = 'war'; v.flags = [pid, foeId];
      v.title = r.a[0] === pid ? `War on ${F.name}` : `${F.name} Declares War`;
      const ours = w && w.armyStart ? w.armyStart[pid] : C.army, theirs = w && w.armyStart ? w.armyStart[foeId] : F.army;
      v.lines.push(`${vgSoldiers(ours)} of ours under arms against ${vgSoldiers(theirs)} of theirs.`);
      v.lines.push(r.a[0] === pid ? `${C.leader ? C.leader.name : 'The government'} sends the army over the border.` : `Their army marches on ${cap}.`);
      if (d.coalition) v.lines.push('A coalition of nations takes the field.');
      break;
    }
    case 'worldWar': {
      v.scene = 'war'; v.title = d.name || 'The World at War';
      const side = (d.a || []).includes(pid) ? d.a : (d.b || []), foes = (d.a || []).includes(pid) ? (d.b || []) : (d.a || []);
      v.flags = [pid].concat(foes.slice(0, 2));
      // d.n is the war's number (the first, the second), not how many fight it.
      v.lines.push(`${side.length + foes.length} nations at war: ${side.length} on our side, ${foes.length} against us.`);
      const men = r.a.reduce((s, id) => s + ((other(id) && other(id).army) || 0), 0);
      if (men > 0) v.lines.push(`${vgSoldiers(men)} soldiers under arms across the world.`);
      break;
    }
    case 'warEnd': {
      const w = vgWarOf(g, d.war);
      v.scene = 'peace'; v.title = w ? `The ${w.name} Ends` : 'The War Is Over';
      if (w) v.flags = [pid].concat((w.a.includes(pid) ? w.b : w.a).slice(0, 1));
      v.lines.push(`${d.months || 0} months of war${d.fallen ? `, ${vgSoldiers(d.fallen)} soldiers dead` : ''}.`);
      v.lines.push(d.reason === 'peace' ? 'A peace is signed.' : d.reason ? `It ends in ${d.reason}.` : 'The guns fall silent.');
      break;
    }
    case 'regime': {
      const how = d.how || 'reform';
      v.scene = how === 'coup' ? 'army' : how === 'reform' ? 'parliament' : 'revolution';
      v.title = { coup: 'Coup d’État', revolution: 'Revolution', 'civil war': 'Victory in the Civil War', conquest: 'A Regime Imposed', reform: 'A New Constitution' }[how] || 'A New Regime';
      // A civil war's victors record no regime they replaced.
      v.lines.push(d.from ? `The ${vgGov(d.from)} is no more. The ${vgGov(d.to)} is proclaimed.` : `The ${vgGov(d.to || C.gov)} is proclaimed.`);
      if (C.leader) v.lines.push(`${typeof leaderLine === 'function' ? leaderLine(C) : C.leader.name} takes power in ${cap}.`);
      break;
    }
    case 'succession': {
      const crown = ['absMonarchy', 'constMonarchy'].includes(d.gov || C.gov);
      v.scene = crown ? 'palace' : 'parliament';
      v.title = crown ? `The Crowning of ${d.leader}` : `${d.leader} Takes Office`;
      v.lines.push(`${d.died} has died at the age of ${d.age}.`);
      v.lines.push(crown ? `${d.leader} is crowned in ${cap}.` : `${d.leader} now leads ${C.name}.`);
      if (d.regent) v.lines.push(`The new monarch is a child: ${d.regent} governs as regent.`);
      break;
    }
    case 'civilWar': {
      const w = vgWarOf(g, d.war);
      v.scene = 'war'; v.title = 'Civil War';
      if (w) {
        const foes = w.a.includes(pid) ? w.b : w.a, F = other(foes[0]);
        v.flags = [pid].concat(foes.slice(0, 1));
        if (F) v.lines.push(`${F.name} has risen against ${cap}.`);
        const ours = C.army, theirs = foes.reduce((s, id) => s + ((other(id) && other(id).army) || 0), 0);
        v.lines.push(`${vgSoldiers(ours)} soldiers stand with the government, ${vgSoldiers(theirs)} with the rebels.`);
      } else v.lines.push('The nation has split in two.');
      break;
    }
    case 'famine': {
      const p = r.p && g.world ? g.world.provinces[r.p[0]] : null;
      v.scene = 'harvest'; v.title = `Famine in ${d.province || (p && p.name) || 'the Provinces'}`;
      const why = { drought: 'The drought burned the harvest.', blight: 'Blight rotted the crop in the fields.', floods: 'The floods drowned the fields.', war: 'The war has taken the harvest.', 'no money for imports': 'There is no money to buy grain abroad.', 'prices beyond the poor': 'Bread costs more than the poor can pay.' }[d.cause];
      if (why) v.lines.push(why);
      if (p) v.lines.push(`${typeof fmtPopPlain === 'function' ? fmtPopPlain(p.pop) : vgNum(p.pop)} people in ${p.name} go hungry.`);
      break;
    }
    case 'firstRailway': {
      v.scene = 'rail'; v.title = 'The First Railway';
      v.lines.push(`The first line opens in ${d.prov || cap}.`);
      v.lines.push('Its farms, mines and works can now send their goods by rail.');
      break;
    }
    case 'colonized': {
      if (r.a[0] !== pid || d.killed == null) return null;
      const p = d.prov != null && g.world ? g.world.provinces[d.prov] : null;
      v.scene = 'war'; v.title = `${p ? p.name : 'New Land'} Is Taken`;
      // killed: those who took up arms; civilians: the dead of the villages, counted apart (colonize.js).
      v.lines.push(`${vgNum(d.killed)} of its people were killed resisting${d.civilians ? `, and ${vgNum(d.civilians)} more who never took up arms` : ''}.`);
      if (d.soldiers) v.lines.push(`${vgNum(d.soldiers)} of our soldiers died taking it.`);
      break;
    }
    default: return null;
  }
  return v;
}

// The page's player: watches the chronicle after each step and plays the player's big moments in turn.
const Vignettes = {
  game: null, seen: null, from: 0, queue: [], playing: null, timer: 0, nextTimer: 0, last: {},

  enabled() { return typeof Settings === 'undefined' || Settings.get('vignettes') !== false; },

  keyOf(r) { return `${r.t}|${r.m}|${(r.a || []).join(',')}|${r.d ? JSON.stringify(r.d).slice(0, 80) : ''}`; },

  // After each step: the new records since last time. A game newly started or loaded counts what it holds
  // as seen, so a loaded save does not replay its history.
  check(g) {
    if (!g || g.player == null || g.player < 0) return;
    // A new game has no chronicle until its first record.
    const recs = g.chronicle || [];
    if (this.game !== g) {
      // Another game started or loaded: whatever was playing belongs to the old one.
      this.queue = [];
      this.close();
      this.game = g; this.seen = new Set(recs.map(r => this.keyOf(r))); this.from = g.month; this.last = {};
      return;
    }
    const fresh = [];
    for (let i = recs.length - 1; i >= 0; i--) {
      const r = recs[i];
      if (r.m < this.from - 1) break;
      const k = this.keyOf(r);
      if (this.seen.has(k)) continue;
      this.seen.add(k);
      fresh.unshift(r);
    }
    this.from = g.month;
    if (!this.enabled() || g.campaign && g.campaign.step === 0) return;
    for (const r of fresh) {
      const v = vignetteOf(g, r, g.player);
      if (!v) continue;
      // One moment of a kind at a time (a world war is also a war), and a short queue: the largest kept.
      if (this.queue.some(q => q.kind === v.kind) || (this.playing && this.playing.kind === v.kind && this.playing.m === r.m)) continue;
      const cd = VIGNETTE_COOLDOWN[v.kind];
      if (cd && this.last[v.kind] != null && r.m - this.last[v.kind] < cd) continue;
      this.last[v.kind] = r.m;
      v.m = r.m; v.x = r.x;
      this.queue.push(v);
    }
    if (this.queue.length > VIGNETTE.QUEUE) this.queue = this.queue.sort((a, b) => (b.x || 0) - (a.x || 0)).slice(0, VIGNETTE.QUEUE);
    // One vignette at a time: none while one plays or the gap after one is running (close() starts the next).
    if (!this.playing && !this.nextTimer) this.next();
  },

  next() {
    this.nextTimer = 0;
    if (this.playing) return;
    const v = this.queue.shift();
    if (!v) return;
    this.play(v);
  },

  // The painted backdrop of the moment (assets/vignettes/<kind>.webp) over the event plate of its scene, over the drawn scene.
  backdrop(v) {
    const own = typeof artPath === 'function' ? artPath('vignettes', v.kind) : null;
    const scene = typeof sceneSVG === 'function' ? sceneSVG(v.scene, v.kind + ':' + v.m) : '';
    return `<div class="vg-art">${scene}${own ? `<img class="vg-img" src="${own}" alt="" decoding="async" onload="this.classList.add('loaded')" onerror="this.remove()">` : ''}</div>`;
  },

  html(v) {
    const g = this.game, C = g.countries[g.player];
    const flags = v.flags.map(id => g.countries[id]).filter(Boolean).map((n, i) =>
      `<div class="vg-flag${i ? ' foe' : ''}" style="animation-delay:${0.5 + i * 0.25}s">${typeof flagSVG === 'function' ? flagSVG(n, 66, 44) : ''}<span>${esc(n.name)}</span></div>`).join('');
    const ruler = v.leader && typeof portraitSVG === 'function'
      ? `<div class="vg-ruler">${portraitSVG(v.leader, { size: 112, gov: C.gov })}<span>${esc(v.leader.name)}</span></div>` : '';
    const arms = typeof coatOfArmsSVG === 'function' ? `<div class="vg-arms">${coatOfArmsSVG(C, 46)}</div>` : '';
    return `${this.backdrop(v)}<div class="vg-shade"></div>
      <div class="vg-top">${arms}<div class="vg-kicker">${esc(v.kicker)}</div></div>
      <div class="vg-body"><div class="vg-flags">${flags}</div>
        <h2 class="vg-title">${esc(v.title)}</h2>
        ${v.lines.map((l, i) => `<p class="vg-line" style="animation-delay:${1.3 + i * 0.7}s">${esc(l)}</p>`).join('')}</div>
      ${ruler}<div class="vg-skip">Click or press a key to go on</div><div class="vg-timer"><i style="animation-duration:${VIGNETTE.MS}ms"></i></div>`;
  },

  play(v) {
    if (typeof document === 'undefined') return;
    this.playing = v;
    const el = document.createElement('div');
    el.className = 'vignette vg-' + v.kind;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', v.title);
    el.innerHTML = `<div class="vg-frame">${this.html(v)}</div>`;
    document.body.appendChild(el);
    const done = () => this.close();
    el.addEventListener('click', done);
    // A key ends the vignette and still does its work (Space pauses, the number keys set the speed, Ctrl+S
    // saves), since the game runs on beneath it; Esc only ends it. Typing in a field is left alone.
    this._key = e => {
      if (!this.playing) return;
      const t = e.target, tag = t && t.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
      if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); }
      done();
    };
    window.addEventListener('keydown', this._key, true);
    this.el = el;
    requestAnimationFrame(() => el.classList.add('on'));
    this.timer = setTimeout(done, VIGNETTE.MS);
  },

  close() {
    if (!this.playing) return;
    clearTimeout(this.timer); this.timer = 0;
    window.removeEventListener('keydown', this._key, true);
    const el = this.el;
    this.playing = null; this.el = null;
    if (el) { el.classList.remove('on'); el.classList.add('off'); setTimeout(() => el.remove(), 380); }
    clearTimeout(this.nextTimer);
    this.nextTimer = setTimeout(() => this.next(), VIGNETTE.GAP_MS);
  },
};
