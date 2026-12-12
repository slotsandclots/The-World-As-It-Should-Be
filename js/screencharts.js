'use strict';
// Visual screen charts (ROADMAP: Visuals -> Screens -> Politics):
// - Semicircle parliament seating hemicycle with coalition highlight & majority line
// - Compact 3x3 Constitution visual matrix showing traditional vs. reformed laws
// Strictly read-only and DOM-free.

function parliamentHemicycleSVG(nation, res) {
  if (!res || !res.results) return '';
  const seated = res.results.filter(r => r.seats > 0).map(r => {
    const partyObj = nation && nation.parties ? nation.parties.find(p => p.id === r.id) : null;
    return {
      id: r.id,
      name: r.name,
      color: r.color,
      seats: r.seats,
      econ: partyObj && partyObj.ideo ? partyObj.ideo.econ : 0,
    };
  });
  if (!seated.length) return '';
  // Order parties left-to-right across the hemicycle by economic ideology.
  seated.sort((a, b) => a.econ - b.econ || b.seats - a.seats);

  const govIds = new Set();
  if (nation && nation.rulingParty) govIds.add(nation.rulingParty);
  if (nation && nation.coalition && Array.isArray(nation.coalition.partners)) {
    for (const pid of nation.coalition.partners) govIds.add(typeof pid === 'object' && pid ? pid.id : pid);
  }
  if (!govIds.size && res.winner) govIds.add(res.winner);

  const totalSeats = seated.reduce((acc, r) => acc + r.seats, 0);
  const govSeats = seated.reduce((acc, r) => acc + (govIds.has(r.id) ? r.seats : 0), 0);

  // Build seat coordinates across 6 concentric semicircular rows (total capacity = totalSeats).
  const cx = 130, cy = 120;
  const radii = [52, 61.5, 71, 80.5, 90, 99.5];
  const rSum = radii.reduce((a, b) => a + b, 0);
  const counts = radii.map(r => Math.max(1, Math.round(totalSeats * r / rSum)));
  let diff = totalSeats - counts.reduce((a, b) => a + b, 0);
  for (let i = counts.length - 1; diff !== 0; i = (i - 1 + counts.length) % counts.length) {
    if (diff > 0) { counts[i]++; diff--; }
    else if (counts[i] > 1) { counts[i]--; diff++; }
  }

  // Generate all seat slots sorted by angle from left (PI) to right (0), inner-to-outer within ties.
  const slots = [];
  for (let row = 0; row < radii.length; row++) {
    const r = radii[row], n = counts[row];
    for (let k = 0; k < n; k++) {
      const frac = n === 1 ? 0.5 : k / (n - 1);
      const ang = Math.PI * (1 - frac);
      slots.push({
        x: cx + Math.cos(ang) * r,
        y: cy - Math.sin(ang) * r,
        ang,
        row,
      });
    }
  }
  slots.sort((a, b) => b.ang - a.ang || a.row - b.row);

  // Assign each seat slot to its party from left to right.
  let dots = '';
  let idx = 0;
  for (const p of seated) {
    const inGov = govIds.has(p.id);
    const label = `${esc(p.name)}: ${p.seats} seats${inGov ? ' (governing)' : ''}`;
    for (let k = 0; k < p.seats && idx < slots.length; k++, idx++) {
      const sl = slots[idx];
      dots += `<circle cx="${sl.x.toFixed(1)}" cy="${sl.y.toFixed(1)}" r="${inGov ? '3.0' : '2.6'}" fill="${p.color}"${inGov ? ' stroke="#f7e3a1" stroke-width="0.85"' : ' opacity="0.88"'}><title>${label}</title></circle>`;
    }
  }

  const majority = typeof MAJORITY !== 'undefined' ? MAJORITY : Math.floor(totalSeats / 2) + 1;
  const hasMaj = govSeats >= majority;
  const statusText = `${govSeats}/${totalSeats} ${hasMaj ? 'majority' : 'minority'}`;

  return `<div class="hemicycle-wrap">
    <svg class="hemicycle" viewBox="0 0 260 132" role="img" aria-label="Parliament seating chart: ${esc(statusText)}">
      <path d="M22 ${cy} A108 108 0 0 1 238 ${cy}" fill="none" stroke="#c9a45a" stroke-opacity=".22" stroke-width="1"/>
      <line x1="${cx}" y1="12" x2="${cx}" y2="${cy - 44}" stroke="#c9a45a" stroke-opacity=".45" stroke-width="1" stroke-dasharray="2.5 2.5"/>
      ${dots}
      <text x="${cx}" y="${cy - 18}" text-anchor="middle" class="hemi-num">${govSeats}</text>
      <text x="${cx}" y="${cy - 5}" text-anchor="middle" class="hemi-lbl">${hasMaj ? 'MAJORITY' : 'MINORITY'}</text>
    </svg>
    <div class="hemi-note small muted">Left → Right by ideology · gold-rimmed seats = governing bloc · dashed line = ${majority} majority</div>
  </div>`;
}

function constitutionMatrixHtml(nation, activeCat) {
  if (!nation || !nation.laws || typeof LAW_KEYS === 'undefined' || typeof LAW_CATS === 'undefined') return '';
  const preset = typeof LAW_PRESETS !== 'undefined' && LAW_PRESETS[nation.gov] ? LAW_PRESETS[nation.gov] : {};
  const SHORT_CAT = {
    head: 'Head of state', suffrage: 'Voting rights', press: 'Press freedom',
    assembly: 'Assembly', church: 'Church & state', labor: 'Labor rights', minWage: 'Minimum wage',
    economy: 'Economy', policing: 'Policing', conscription: 'Conscription',
    electoral: 'Electoral rules', monetary: 'Monetary system', banking: 'Banking',
    citizenship: 'Citizenship', migration: 'Migration',
    prices: 'Price controls',
    pensions: 'Pensions', unemployment: 'Jobless insurance', healthcare: 'Health care', schooling: 'Schooling', hours: 'Working hours', childLabor: 'Child labor',
  };
  const cells = LAW_KEYS.map(cat => {
    const def = LAW_CATS[cat];
    const cur = nation.laws[cat];
    const opt = def && def.opts ? def.opts[cur] : null;
    if (!def || !opt) return '';
    const drifted = preset[cat] != null && cur !== preset[cat];
    const active = activeCat === cat;
    return `<button type="button" class="const-cell${drifted ? ' drift' : ''}${active ? ' selected' : ''}" data-act="lawpick" data-cat="${cat}" data-opt="" title="${esc(def.name)}: ${esc(opt.name)} — ${esc(opt.desc || '')}${drifted ? ' (breaks with regime tradition)' : ' (regime tradition)'}">
      <span class="cc-cat">${esc(SHORT_CAT[cat] || def.name)}</span>
      <span class="cc-val">${esc(opt.name)}${drifted ? ' ◇' : ''}</span>
    </button>`;
  }).join('');
  return `<div class="const-grid">${cells}</div>`;
}
