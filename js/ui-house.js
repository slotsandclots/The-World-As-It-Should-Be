'use strict';
// The House page (ROADMAP "Ruling houses and dynasties", step 1): the ruling house or the leader's family,
// its line of succession, its members and a family tree. Read-only on the simulation (houses.js).

function houseYear(game, m) { return game.startYear + Math.floor(m / RHYTHM.YEAR); }

// A kin record as something portraitSVG can draw: the character itself while in office, else the record
// with its own age, traits and inherited genes.
function personFace(game, c, p) {
  if (!p) return null;
  if (p.charId != null) {
    for (const ch of [c.leader, c.heir, c.monarch]) if (ch && ch.id === p.charId) return ch;
  }
  const h = kinHouse(game, p.house) || kinHouse(game, (kinPerson(game, p.spouse) || {}).house);
  const seat = h ? game.countries[h.seat] : c;
  return { id: p.id, first: p.first, last: p.last, name: `${p.first} ${p.last}`, female: p.female, age: personAge(game, p),
    traits: p.traits, look: p.look, genes: p.genes, role: 'kin', loyalty: 60,
    culture: seat ? game.seed + '|' + (seat.culture != null ? seat.culture : seat.id) : null };
}

// Portraits by people (portrait.js, cultureLooks): every character of a nation is drawn with the looks of
// the nation's people. Rebuilt once a month from the characters each nation holds.
const _portraitPeople = { game: null, month: -1, map: new Map() };
portraitCultureOf = function (ch) {
  const g = typeof App !== 'undefined' ? App.game : null;
  if (!g || !ch) return null;
  const P = _portraitPeople;
  if (P.game !== g || P.month !== g.month) {
    P.game = g; P.month = g.month; P.map = new Map();
    for (const c of g.countries) {
      if (!c.leader) continue;
      const key = g.seed + '|' + (c.culture != null ? c.culture : c.id); // a nation's own people (peoples.js) shares its id
      for (const x of allCharacters(c)) if (x && !P.map.has(x.id)) P.map.set(x.id, key);
    }
  }
  return P.map.get(ch.id) || null;
};
portraitYearOf = function () {
  const g = typeof App !== 'undefined' ? App.game : null;
  return g ? startYearOf(g) + Math.floor(g.month / RHYTHM.YEAR) : null;
};

function armsSVG(arms, size) {
  if (!arms) return '';
  const w = size || 28, h = Math.round(w * 1.15), id = 'ar' + Math.abs((arms.t1 + arms.t2 + arms.div + arms.charge).split('').reduce((s, ch) => (s * 31 + ch.charCodeAt(0)) | 0, 7));
  const shield = 'M2 2 H30 V16 C30 26 22 32 16 35 C10 32 2 26 2 16 Z';
  const div = {
    plain: '',
    pale: `<rect x="16" y="0" width="16" height="36" fill="${arms.t2}"/>`,
    fess: `<rect x="0" y="16" width="32" height="20" fill="${arms.t2}"/>`,
    quarterly: `<rect x="16" y="0" width="16" height="16" fill="${arms.t2}"/><rect x="0" y="16" width="16" height="20" fill="${arms.t2}"/>`,
    bend: `<path d="M0 4 L4 0 L32 28 L32 36 L28 36 Z" fill="${arms.t2}"/>`,
    chevron: `<path d="M0 26 L16 12 L32 26 L32 34 L16 20 L0 34 Z" fill="${arms.t2}"/>`,
  }[arms.div] || '';
  const cc = arms.div === 'plain' ? arms.t2 : '#e9d9a6';
  const charge = {
    none: '',
    star: `<path d="M16 9 l2.2 4.6 5 .7 -3.6 3.5 .9 5 -4.5 -2.4 -4.5 2.4 .9 -5 -3.6 -3.5 5 -.7z" fill="${cc}" stroke="#0006" stroke-width=".6"/>`,
    cross: `<path d="M14 8 h4 v6 h6 v4 h-6 v9 h-4 v-9 h-6 v-4 h6z" fill="${cc}" stroke="#0006" stroke-width=".6"/>`,
    roundel: `<circle cx="16" cy="17" r="5.5" fill="${cc}" stroke="#0006" stroke-width=".6"/>`,
    crown: `<path d="M9 21 L9 13 L12.5 17 L16 11 L19.5 17 L23 13 L23 21 Z" fill="${cc}" stroke="#0006" stroke-width=".6"/>`,
    lozenge: `<path d="M16 9 L22 17 L16 25 L10 17 Z" fill="${cc}" stroke="#0006" stroke-width=".6"/>`,
  }[arms.charge] || '';
  return `<svg class="house-arms" viewBox="0 0 32 36" width="${w}" height="${h}" aria-hidden="true"><defs><clipPath id="${id}"><path d="${shield}"/></clipPath></defs><g clip-path="url(#${id})"><rect width="32" height="36" fill="${arms.t1}"/>${div}${charge}</g><path d="${shield}" fill="none" stroke="#d6b076" stroke-width="1.4"/></svg>`;
}

Object.assign(UI, {
  houseSel: null,
  houseZoom: 1,

  // The portraits in the top-left corner: the head of state and, where there is one, the heir.
  topbarHouseHtml(c, g) {
    if (!c || typeof houseSeatsOf !== 'function') return '';
    const S = houseSeatsOf(c);
    if (!S.ruler) return '';
    const h = g.kin ? (typeof reigningHouse === 'function' ? reigningHouse(g, c) : null) : null;
    let heir = S.heir;
    if (!heir && h && h.kind === 'royal') { const line = lineOfSuccession(g, h, c, 1); heir = line[0] ? personFace(g, c, line[0]) : null; }
    const tip = ch => `${ch.name}, ${ch.age}${(ch.traits || []).length ? ' · ' + ch.traits.map(t => TRAITS[t] ? TRAITS[t].name : t).join(', ') : ''}`;
    const rulerTitle = S.kind === 'royal' ? (S.ruler.female ? 'Queen' : 'King') : leaderTitle(c);
    if (S.regent) heir = S.regent;
    return `<button id="tb-ruler" class="tb-ruler" title="${esc(rulerTitle + ' ' + tip(S.ruler))}${h ? esc(' · House of ' + h.name + ': open the House page') : ''}">${portraitSVG(S.ruler, { size: 40, gov: c.gov })}${heir ? `<span class="tb-heir" title="${esc((S.regent ? 'Regent: ' : 'Heir: ') + tip(heir))}">${portraitSVG(heir, { size: 24, gov: c.gov })}</span>` : ''}</button>`;
  },

  viewHouse(c, g) {
    if (!g.kin && typeof ensureHouses === 'function') ensureHouses(g);
    const houses = typeof housesOf === 'function' ? housesOf(g, c) : [];
    if (!houses.length) return '<p class="muted">No house holds office here yet.</p>';
    const reign = reigningHouse(g, c);
    let h = houses.find(x => x.id === this.houseSel) || reign || houses[houses.length - 1];
    const S = houseSeatsOf(c);
    const status = { reigning: `Reigning in ${c.name}`, deposed: 'Deposed', inOffice: 'In office', political: 'Out of office', extinct: 'Extinct' }[h.status] || h.status;
    const living = livingMembers(g, h);
    let out = `<div class="card house-head"><div class="hh-arms">${armsSVG(h.arms, 46)}</div><div><h3>${h.kind === 'royal' ? 'The House of ' : 'The '}${esc(h.name)}${h.kind === 'political' ? ' family' : ''}</h3>
      <div class="small">${esc(status)} · ${h.kind === 'royal' ? 'royal house' : 'political family'} · ${living.length} living member${living.length === 1 ? '' : 's'}${h.founder != null && kinPerson(g, h.founder) ? ` · since ${esc(kinPerson(g, h.founder).first)} ${esc(kinPerson(g, h.founder).last)} (born ${houseYear(g, kinPerson(g, h.founder).born)})` : ''}</div>
      <div class="small muted">Families marry, have children, age and die, and the crown passes to the next in line by blood. Royal houses marry across borders: a match binds two courts while the couple lives, and their children carry a claim on both crowns.</div></div></div>`;
    if (h.status === 'reigning' && S.regent) out += `<div class="card"><h3>A regency</h3><p class="small">${esc(S.ruler.name)} is ${S.ruler.age}, too young to rule: ${esc(S.regent.name)} governs as regent until the ${S.ruler.female ? 'Queen' : 'King'} comes of age at ${HOUSE.MAJORITY}. While a child reigns the government's mandate is weaker and the crown's legitimacy lower.</p></div>`;
    if (houses.length > 1) {
      out += `<div class="house-tabs">${houses.slice().sort((a, b) => (b === reign) - (a === reign) || (a.kind === 'royal' ? 0 : 1) - (b.kind === 'royal' ? 0 : 1) || b.lastInOffice - a.lastInOffice).map(x =>
        `<button class="chip${x === h ? ' active' : ''}" data-house="${x.id}">${armsSVG(x.arms, 14)} ${esc(x.name)}${x.kind === 'political' ? ' family' : ''}</button>`).join('')}</div>`;
    }
    const anchor = houseAnchor(g, h, c);
    // The line of succession
    if (h.kind === 'royal' && h.status === 'reigning') {
      const line = lineOfSuccession(g, h, c, 6);
      out += `<div class="card"><h3>Line of succession</h3>${line.length ? '<ol class="house-line">' + line.map((p, i) => {
        const f = personFace(g, c, p);
        return `<li>${portraitSVG(f, { size: 34, gov: c.gov })}<div><b>${esc(f.name)}</b>, ${f.age} <span class="muted">${esc(kinLabel(g, anchor, p))}</span>${i === 0 && S.heir && p.charId === S.heir.id ? ' <span class="trait">Heir</span>' : ''}<div>${this.traitChips(f)}</div></div></li>`;
      }).join('') + '</ol>' : '<p class="muted">No one stands in line: the next succession will be disputed.</p>'}
      <div class="small muted">${successionRule(c) === 'primogeniture' ? 'By blood, the eldest child first, whatever their sex' : 'By blood, sons before daughters, the elder first'}: the ruler's children and their lines, then the ruler's brothers and sisters and theirs. The first in line takes the crown when the monarch dies.</div></div>`;
    }
    if (h.kind === 'royal' && typeof dynasticClaim === 'function') out += this.houseMatchesHtml(g, c, h);
    // Members
    const members = living.filter(p => !p.distant).sort((a, b) => (b.charId != null) - (a.charId != null) || a.born - b.born);
    out += `<div class="card"><h3>Members</h3><div class="house-members">${members.map(p => {
      const f = personFace(g, c, p);
      const sp = kinPerson(g, p.spouse);
      const role = p.charId != null ? (S.ruler && p.charId === S.ruler.id ? (h.kind === 'royal' ? (p.female ? 'Queen' : 'King') + (S.regent ? ' (a regent governs)' : '') : leaderTitle(c)) : S.heir && p.charId === S.heir.id ? (p.female ? 'Crown Princess' : 'Crown Prince') : S.pm && p.charId === S.pm.id ? leaderTitle(c) : '') : '';
      const health = p.health < 35 ? 'in failing health' : p.traits.includes('sickly') ? 'frail' : '';
      return `<div class="person house-person">${portraitSVG(f, { size: 46, gov: h.kind === 'royal' ? c.gov : null })}<div class="pinfo"><div><b>${esc(f.name)}</b>, ${f.age}${role ? ` · <span style="color:var(--gold)">${esc(role)}</span>` : ''}</div>
        <div class="small muted">${esc(kinLabel(g, anchor, p))}${sp && sp.died == null ? ` · married to ${esc(sp.first)} ${esc(sp.last)}${this.foreignOf(g, sp, h)}` : sp ? ' · widowed' : ''}${p.court != null && kinHouse(g, p.court) && g.countries[kinHouse(g, p.court).seat] ? ` · lives at the court of ${esc(g.countries[kinHouse(g, p.court).seat].name)}` : ''}${health ? ' · ' + health : ''}</div>
        <div>${this.traitChips(f)}</div><div class="small">${SKILL_KEYS.map(k => `${SKILLS[k].slice(0, 3)} ${(f.skills || p.skills)[k]}`).join(' · ')}</div></div></div>`;
    }).join('')}</div></div>`;
    // The tree
    out += `<div class="card"><h3>Family tree <span class="house-zoom"><button class="chip" data-hzoom="-1" title="Zoom out">−</button><button class="chip" data-hzoom="1" title="Zoom in">+</button></span></h3>${this.houseTreeHtml(g, c, h, anchor)}</div>`;
    // The house's own chronicle
    const log = houseRecordsOf(g, { h: h.id }).slice(-12).reverse();
    if (log.length) out += `<div class="card"><h3>Family news</h3>${log.map(e => `<div class="small"><span class="muted">${esc(gameDate(g, e.m))}</span> ${esc(houseRecordText(g, e))}</div>`).join('')}</div>`;
    return out;
  },

  // ", of the House of X (Nation)" for someone of another house.
  foreignOf(g, p, h) {
    const x = p && p.house != null && p.house !== h.id ? kinHouse(g, p.house) : null;
    if (!x) return '';
    const n = g.countries[x.seat];
    return ` · of the House of ${esc(x.name)}${n ? ' (' + esc(n.name) + ')' : ''}`;
  },

  // Marriages abroad, offers under way, claims on other crowns and theirs on ours (matches.js); for the
  // player's own reigning house, who is free to marry and the candidates abroad.
  houseMatchesHtml(g, c, h) {
    const K = g.kin, yr = m => houseYear(g, m), nm = p => (p ? `${esc(p.first)} ${esc(p.last)}` : '?');
    const cn = id => (g.countries[id] ? esc(g.countries[id].name) : '?');
    const mine = id => { const p = K.people[id]; return p && p.house === h.id; };
    const rows = [];
    for (const T of K.ties || []) {
      if (!mine(T.pa) && !mine(T.pb)) continue;
      const our = mine(T.pa) ? K.people[T.pa] : K.people[T.pb], their = our.id === T.pa ? K.people[T.pb] : K.people[T.pa];
      const at = courtNation(g, K.people[T.mover] === our ? their : our);
      rows.push(`<div class="small">💍 ${nm(our)} and ${nm(their)}${this.foreignOf(g, their, h)}, married ${yr(T.m)}${at ? `, at the court of ${esc(at.name)}` : ''}. <span class="good">The two courts are kin.</span></div>`);
    }
    for (const M of K.matches || []) {
      if (!mine(M.pa) && !mine(M.pb)) continue;
      const a = K.people[M.pa], b = K.people[M.pb];
      rows.push(`<div class="small">✉ ${M.st === 'asked' ? `An envoy of ${cn(M.a)} offers ${nm(a)} for ${nm(b)}${M.wait == null ? `; the answer is due ${esc(gameDate(g, M.due))}` : '; the answer waits on us'}.` : `${nm(a)} and ${nm(b)} are betrothed; the wedding is set for ${esc(gameDate(g, M.due))}.`}</div>`);
    }
    if (h.status === 'reigning' && h.seat === c.id) {
      for (const B of g.countries) {
        if (!B.alive || B === c) continue;
        const x = dynasticClaim(g, c, B);
        if (x) rows.push(`<div class="small ${x.cause ? 'warn' : ''}">⚜ Our claim on the crown of ${esc(B.name)}: ${esc(x.why)} (strength ${Math.round(x.strength * 100)}%)${x.cause ? ' — the crown went to another house past us: a cause for war' : ''}.</div>`);
      }
      for (const x of claimsOnCrown(g, c)) rows.push(`<div class="small ${x.cause ? 'bad' : 'muted'}">⚜ ${cn(x.nation)} holds a claim on our crown: ${esc(x.why)} (strength ${Math.round(x.strength * 100)}%)${x.cause ? ' — they have a cause for war' : ''}.</div>`);
    }
    let out = `<div class="card"><h3>Marriages and claims</h3>${rows.join('') || '<p class="small muted">No marriages abroad, offers or claims on other crowns.</p>'}`;
    // The player's own house: who is free to marry abroad, and the candidates for one of them.
    if (c.id === g.player && h.status === 'reigning' && h.seat === c.id && royalHouseOf(g, c) === h) {
      const free = livingMembers(g, h).filter(p => matchEligible(g, p)).sort((a, b) => placeOf(g, a) - placeOf(g, b) || a.born - b.born);
      if (free.length) {
        out += `<div class="small" style="margin-top:6px"><b>Free to marry abroad:</b> ${free.map(p => `<button class="chip${this.houseMatchFor === p.id ? ' active' : ''}" data-hmatch="${p.id}">${nm(p)}, ${personAge(g, p)}</button>`).join(' ')}</div>`;
        const sel = free.find(p => p.id === this.houseMatchFor);
        if (sel) {
          const cands = matchCandidates(g, sel.id).slice(0, 6);
          const busy = (K.matches || []).some(M => M.a === c.id && M.st === 'asked');
          out += cands.length ? `<div class="house-cands">${cands.map(x => `<div class="person house-person">${portraitSVG(personFace(g, x.nation, x.p), { size: 40 })}<div class="pinfo"><div><b>${esc(x.words)}</b> of ${esc(x.nation.name)}</div>
            <div class="small muted">${x.w >= 1.2 ? 'Their court would welcome it' : x.w >= 0.6 ? 'Their court may accept' : x.w > 0 ? `Their court is cool: ${esc(x.why)}` : `They would refuse: ${esc(x.why)}`}${x.dowry && x.dowry.amt > 0 ? ` · ${esc(x.dowry.mover.first)} would move, with a dowry of ${fmtMoney(x.dowry.amt)} from ${esc(x.dowry.payer.name)}` : ''}</div>
            <button class="small" data-hpropose="${sel.id}:${x.p.id}" ${busy || !(x.w > 0) ? 'disabled' : ''}>Send an envoy</button></div></div>`).join('')}</div>${busy ? '<div class="small muted">Our envoy is already abroad with an offer.</div>' : ''}` : '<p class="small muted">No one abroad is free and suited to marry them.</p>';
        }
      }
    }
    return out + '</div>';
  },

  // Royal kin, and claims either way, between us and another nation (the Diplomacy page).
  dynastyLineHtml(g, c, t) {
    if (!g.kin || typeof dynasticTies !== 'function') return '';
    const K = g.kin, out = [];
    for (const T of dynasticTies(g, c.id, t.id)) { const a = K.people[T.pa], b = K.people[T.pb]; if (a && b) out.push(`<span class="good">💍 ${esc(a.first)} ${esc(a.last)} and ${esc(b.first)} ${esc(b.last)} are married (${houseYear(g, T.m)}): our courts are kin</span>`); }
    const ours = dynasticClaim(g, c, t), theirs = dynasticClaim(g, t, c);
    if (ours) out.push(`<span class="${ours.cause ? 'warn' : 'muted'}">⚜ We hold a claim on their crown (${Math.round(ours.strength * 100)}%)${ours.cause ? ': it passed us by' : ''}</span>`);
    if (theirs) out.push(`<span class="${theirs.cause ? 'bad' : 'muted'}">⚜ They hold a claim on our crown (${Math.round(theirs.strength * 100)}%)${theirs.cause ? ': it passed them by' : ''}</span>`);
    return out.length ? `<div class="small" style="margin-top:4px">${out.join(' · ')}</div>` : '';
  },

  // Generations top to bottom from the house's earliest kept ancestor: each member with their spouse beside
  // them, children below. Laid out by subtree width; lines in an SVG beneath absolutely placed portraits.
  houseTreeHtml(g, c, h, anchor) {
    const K = g.kin;
    const inHouse = id => { const p = K.people[id]; return p && p.house === h.id; };
    let root = anchor || K.people[h.founder];
    if (!root) return '<p class="muted">No tree yet.</p>';
    for (let i = 0; i < 4; i++) {
      const up = [root.father, root.mother].map(id => K.people[id]).find(q => q && q.house === h.id);
      if (!up) break;
      root = up;
    }
    const NODE = 74, SP = 64, GAP = 12, ROW = 118, MAXD = 6;
    const nodes = [], links = [];
    const kids = p => p.children.filter(inHouse).map(id => K.people[id]).sort((a, b) => a.born - b.born);
    const width = (p, d) => {
      const own = NODE + (p.spouse != null && K.people[p.spouse] ? SP : 0);
      if (d >= MAXD) return own;
      const ks = kids(p);
      const kw = ks.reduce((s, k) => s + width(k, d + 1), 0) + Math.max(0, ks.length - 1) * GAP;
      return Math.max(own, kw);
    };
    const place = (p, d, x0) => {
      const w = width(p, d);
      const ks = d < MAXD ? kids(p) : [];
      const sp = K.people[p.spouse];
      const own = NODE + (sp ? SP : 0);
      const px = x0 + (w - own) / 2;
      nodes.push({ p, x: px, y: d * ROW, big: true });
      if (sp) nodes.push({ p: sp, x: px + NODE, y: d * ROW + 10, big: false });
      let cx = x0 + (w - (ks.reduce((s, k) => s + width(k, d + 1), 0) + Math.max(0, ks.length - 1) * GAP)) / 2;
      const midX = px + (sp ? NODE : NODE / 2), topY = d * ROW + 96;
      for (const k of ks) {
        const kw = width(k, d + 1);
        const kn = place(k, d + 1, cx);
        links.push(`M${midX} ${topY} V${topY + 10} H${kn.x + NODE / 2} V${(d + 1) * ROW}`);
        cx += kw + GAP;
      }
      return nodes.find(n => n.p === p);
    };
    place(root, 0, 0);
    const W = Math.max(...nodes.map(n => n.x + NODE)) + 8, H = Math.max(...nodes.map(n => n.y)) + ROW;
    const S = houseSeatsOf(c);
    const z = this.houseZoom || 1;
    const html = nodes.map(n => {
      const p = n.p, f = personFace(g, c, p), dead = p.died != null;
      const born = houseYear(g, p.born), dates = dead ? `${born}–${houseYear(g, p.died)}` : `b. ${born}`;
      const ruling = p.charId != null && S.ruler && p.charId === S.ruler.id;
      const tip = `${f.name}${dead ? '' : ', ' + f.age}${p.house !== h.id && p.house != null ? this.foreignOf(g, p, h).replace(' · ', ', ') : ''}${p.cause ? ', died ' + p.cause : ''}${(f.traits || []).length ? ' · ' + f.traits.map(t => TRAITS[t] ? TRAITS[t].name : t).join(', ') : ''}`;
      return `<div class="ht-node${n.big ? '' : ' ht-spouse'}${dead ? ' ht-dead' : ''}${p.distant ? ' ht-distant' : ''}${ruling ? ' ht-ruler' : ''}" style="left:${n.x}px;top:${n.y}px" title="${esc(tip)}">${portraitSVG(f, { size: n.big ? 50 : 40, gov: ruling ? c.gov : null })}<div class="ht-name">${esc(p.first)}</div><div class="ht-dates">${dates}</div></div>`;
    }).join('');
    return `<div class="house-tree-wrap"><div class="house-tree" style="width:${W}px;height:${H}px;transform:scale(${z});transform-origin:0 0"><svg class="ht-lines" width="${W}" height="${H}"><path d="${links.join(' ')}" fill="none" stroke="#b89a64" stroke-width="1.4"/></svg>${html}</div></div>`;
  },
});

// Clicks on the House page: switching between houses and zooming the tree.
document.addEventListener('click', e => {
  const hb = e.target.closest('[data-house]');
  if (hb && document.getElementById('tab-body') && document.getElementById('tab-body').contains(hb)) { UI.houseSel = +hb.dataset.house; UI.renderTab(); return; }
  const hm = e.target.closest('[data-hmatch]');
  if (hm) { UI.houseMatchFor = UI.houseMatchFor === +hm.dataset.hmatch ? null : +hm.dataset.hmatch; UI.renderTab(); return; }
  const hp = e.target.closest('[data-hpropose]');
  if (hp && App.game) { const [a, b] = hp.dataset.hpropose.split(':').map(Number); const r = proposeMatch(App.game, a, b); UI.toast(r.msg, r.ok ? 'good' : 'bad'); if (r.ok) UI.houseMatchFor = null; App.afterAction(); return; }
  const zb = e.target.closest('[data-hzoom]');
  if (zb) { UI.houseZoom = clamp((UI.houseZoom || 1) * (+zb.dataset.hzoom > 0 ? 1.2 : 1 / 1.2), 0.4, 2); UI.renderTab(); return; }
  const tr = e.target.closest('#tb-ruler');
  if (tr && !UI.choosing && App.game) { UI.tab = 'house'; UI.houseSel = null; document.getElementById('tab-body').scrollTop = 0; UI.renderTab(); }
});
