'use strict';
// Procedural art: line icons, national flags and illustrated scene banners
// for events. Everything is generated SVG, so it scales and needs no assets.

const ICON_PATHS = {
  nation: 'M5 21V4M5 4h11l-2 4 2 4H5',
  leader: 'M3 19h18M4 19L3 8l5 4 4-7 4 7 5-4-1 11',
  house: 'M12 3v5M5 8h14M5 8v4M19 8v4M12 8v4M3 12h4v4H3zM10 12h4v4h-4zM17 12h4v4h-4zM5 16v5',
  politics: 'M3 21h18M5 21v-9M9.7 21v-9M14.3 21v-9M19 21v-9M2.5 10L12 4l9.5 6z',
  economy: 'M12 4c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3zM4 7v5c0 1.7 3.6 3 8 3s8-1.3 8-3V7M4 12v5c0 1.7 3.6 3 8 3s8-1.3 8-3v-5',
  market: 'M12 3v18M7 21h10M4 7h16M4 7l-3 6c0 1.7 1.3 3 3 3s3-1.3 3-3zM20 7l-3 6c0 1.7 1.3 3 3 3s3-1.3 3-3z',
  trade: 'M4 8h14l-3-3m3 3l-3 3M20 16H6l3 3m-3-3l3-3',
  pops: 'M9 11a3 3 0 100-6 3 3 0 000 6zM3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16.5 11a2.5 2.5 0 100-5M18 14c2 .5 3.5 2.5 3.5 6',
  research: 'M9 3h6M10 3v6L4.5 19a1.5 1.5 0 001.3 2h12.4a1.5 1.5 0 001.3-2L14 9V3M7 15h10',
  military: 'M4 4l10 10M4 4v4M4 4h4M20 4L10 14M20 4v4M20 4h-4M7 17l-3 3M17 17l3 3M6 15l3 3M18 15l-3 3',
  diplomacy: 'M6 4h11a2 2 0 012 2v12a2 2 0 01-2 2H8M6 4a2 2 0 00-2 2v1h4V6a2 2 0 00-2-2zM8 7v13a2 2 0 01-4 0M11 9h5M11 13h5',
  blocs: 'M9 7a5 5 0 100 10 5 5 0 000-10zM15 7a5 5 0 100 10 5 5 0 000-10z',
  world: 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9M12 3C9.5 5.5 8.2 8.5 8.2 12s1.3 6.5 3.8 9',
  news: 'M4 5h13v14a2 2 0 002 2H6a2 2 0 01-2-2zM17 9h3v10a2 2 0 01-2 2M7 9h7M7 13h7M7 17h4',
  business: 'M3 21h18M4 21V11l5 3v-3l5 3v-3l5 3V4h-3v7M19 21v-6',
  ledger: 'M4 20h16M6 16l4-5 3 3 5-7M18 7h-3M18 7v3',
  coin: 'M12 3a9 9 0 100 18 9 9 0 000-18zM15 8.6c-.6-1-1.7-1.6-3-1.6-1.7 0-3 .9-3 2.2 0 3 6 1.6 6 4.6 0 1.3-1.3 2.2-3 2.2-1.4 0-2.6-.6-3.1-1.6M12 5v14',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
  approval: 'M12 3a9 9 0 100 18 9 9 0 000-18zM8 14c1 1.5 2.4 2.2 4 2.2s3-.7 4-2.2M9 9.5h.01M15 9.5h.01',
  stability: 'M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6zM9 12l2 2 4-4',
  infamy: 'M12 3a8 8 0 00-8 8c0 3 1.6 4.8 3 5.6V20h10v-3.4c1.4-.8 3-2.6 3-5.6a8 8 0 00-8-8zM9 11.5h.01M15 11.5h.01M10.5 20v-2M13.5 20v-2',
  alert: 'M12 3L2 20h20zM12 9v5M12 17h.01',
  hourglass: 'M6 3h12M6 21h12M7 3c0 5 10 4 10 9s-10 4-10 9M17 3c0 5-10 4-10 9s10 4 10 9',
  save: 'M5 3h11l3 3v15H5zM8 3v5h7V3M8 21v-7h8v7',
};

function icon(name, size) {
  const d = ICON_PATHS[name];
  if (!d) return '';
  size = size || 18;
  return `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
}

// ------------------------------------------------------------------ flags

const FLAG_TINCTURES = ['#efe6d2', '#1d2130', '#c9a03c', '#a3322c', '#23437c', '#2e6a3e', '#6b2b4d'];

function hexLum(hex) { const [r, g, b] = hexToRgb(hex); return (r * 0.3 + g * 0.59 + b * 0.11) / 255; }

function flagColors(c) {
  const h = hashString(c.name + '#flag');
  const primary = c.color;
  const lp = hexLum(primary);
  const pick = k => FLAG_TINCTURES.filter(t => Math.abs(hexLum(t) - lp) > 0.22)[k % 5] || '#efe6d2';
  const second = pick(h >>> 3);
  let third = pick((h >>> 7) + 2);
  if (third === second) third = pick((h >>> 7) + 3);
  return { h, primary, second, third };
}

function flagEmblem(gov, cx, cy, r, fill) {
  switch (gov) {
    case 'communist': {
      let pts = '';
      for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? r * 0.42 : r; pts += `${(cx + Math.cos(a) * rr).toFixed(2)},${(cy + Math.sin(a) * rr).toFixed(2)} `; }
      return `<polygon points="${pts}" fill="#e8c34a" stroke="#6b1a14" stroke-width="0.25"/>`;
    }
    case 'absMonarchy': case 'constMonarchy':
      return `<path d="M${cx - r} ${cy + r * 0.6}h${r * 2}l${r * 0.15} -${r * 1.4}l-${r * 0.6} ${r * 0.6}l-${r * 0.55} -${r * 0.9}l-${r * 0.55} ${r * 0.9}l-${r * 0.6} -${r * 0.6}z" fill="#e8c34a" stroke="#00000055" stroke-width="0.3"/>`;
    case 'theocracy': {
      let rays = '';
      for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; rays += `M${(cx + Math.cos(a) * r * 0.55).toFixed(2)} ${(cy + Math.sin(a) * r * 0.55).toFixed(2)}L${(cx + Math.cos(a) * r).toFixed(2)} ${(cy + Math.sin(a) * r).toFixed(2)}`; }
      return `<circle cx="${cx}" cy="${cy}" r="${r * 0.45}" fill="#f0d27a"/><path d="${rays}" stroke="#f0d27a" stroke-width="${r * 0.14}"/>`;
    }
    case 'fascist':
      return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="#111" stroke-width="${r * 0.24}"/><path d="M${cx - r * 0.52} ${cy}h${r * 1.04}M${cx} ${cy - r * 0.52}v${r * 1.04}" stroke="#111" stroke-width="${r * 0.28}"/>`;
    case 'junta':
      return `<path d="M${cx - r * 0.72} ${cy + r * 0.62}L${cx + r * 0.72} ${cy - r * 0.62}M${cx + r * 0.72} ${cy + r * 0.62}L${cx - r * 0.72} ${cy - r * 0.62}" stroke="#e8c34a" stroke-width="${r * 0.24}" stroke-linecap="round"/><circle cx="${cx}" cy="${cy - r * 0.68}" r="${r * 0.24}" fill="#e8c34a"/>`;
    case 'dictatorship':
      return `<path d="M${cx} ${cy - r * 0.85}L${cx + r * 0.72} ${cy}L${cx} ${cy + r * 0.85}L${cx - r * 0.72} ${cy}Z" fill="#e8c34a" stroke="#0006" stroke-width="0.28"/><circle cx="${cx}" cy="${cy}" r="${r * 0.28}" fill="${fill}"/>`;
    case 'democracy': {
      const a0 = `M${cx - r * 0.68} ${cy + r * 0.45}Q${cx - r * 0.92} ${cy - r * 0.15} ${cx - r * 0.36} ${cy - r * 0.68}`;
      const a1 = `M${cx + r * 0.68} ${cy + r * 0.45}Q${cx + r * 0.92} ${cy - r * 0.15} ${cx + r * 0.36} ${cy - r * 0.68}`;
      return `<path d="${a0}${a1}" fill="none" stroke="${fill}" stroke-width="${r * 0.22}" stroke-linecap="round"/><circle cx="${cx}" cy="${cy}" r="${r * 0.24}" fill="${fill}"/>`;
    }
    case 'technocracy': {
      let teeth = '';
      for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; teeth += `M${(cx + Math.cos(a) * r * 0.56).toFixed(2)} ${(cy + Math.sin(a) * r * 0.56).toFixed(2)}L${(cx + Math.cos(a) * r * 0.94).toFixed(2)} ${(cy + Math.sin(a) * r * 0.94).toFixed(2)}`; }
      return `<circle cx="${cx}" cy="${cy}" r="${r * 0.58}" fill="none" stroke="#e8c34a" stroke-width="${r * 0.2}"/><path d="${teeth}" stroke="#e8c34a" stroke-width="${r * 0.22}"/><circle cx="${cx}" cy="${cy}" r="${r * 0.2}" fill="${fill}"/>`;
    }
    case 'oligarchy':
      return `<path d="M${cx} ${cy - r * 0.78}v${r * 1.56}M${cx - r * 0.72} ${cy - r * 0.32}h${r * 1.44}M${cx - r * 0.5} ${cy + r * 0.78}h${r}" stroke="#e8c34a" stroke-width="${r * 0.18}" stroke-linecap="round"/><circle cx="${cx - r * 0.68}" cy="${cy + r * 0.12}" r="${r * 0.26}" fill="#e8c34a"/><circle cx="${cx + r * 0.68}" cy="${cy + r * 0.12}" r="${r * 0.26}" fill="#e8c34a"/>`;
    case 'councilRepublic': {
      let cog = '';
      for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; cog += `M${(cx + Math.cos(a) * r * 0.48).toFixed(2)} ${(cy + Math.sin(a) * r * 0.48).toFixed(2)}L${(cx + Math.cos(a) * r * 0.92).toFixed(2)} ${(cy + Math.sin(a) * r * 0.92).toFixed(2)}`; }
      return `<circle cx="${cx}" cy="${cy}" r="${r * 0.54}" fill="none" stroke="#e8c34a" stroke-width="${r * 0.22}"/><path d="${cog}" stroke="#e8c34a" stroke-width="${r * 0.22}"/><polygon points="${cx},${cy - r * 0.36} ${cx + r * 0.3},${cy + r * 0.24} ${cx - r * 0.3},${cy + r * 0.24}" fill="#e8c34a"/>`;
    }
    case 'corporateState': {
      let hex = '';
      for (let k = 0; k < 6; k++) { const a = -Math.PI / 2 + k * Math.PI / 3; hex += `${(cx + Math.cos(a) * r * 0.85).toFixed(2)},${(cy + Math.sin(a) * r * 0.85).toFixed(2)} `; }
      return `<polygon points="${hex}" fill="none" stroke="#e8c34a" stroke-width="${r * 0.22}"/><rect x="${(cx - r * 0.3).toFixed(2)}" y="${(cy - r * 0.3).toFixed(2)}" width="${(r * 0.6).toFixed(2)}" height="${(r * 0.6).toFixed(2)}" fill="#e8c34a"/>`;
    }
    default: return '';
  }
}

// A national flag, stable per nation; the emblem follows the regime.
function flagSVG(c, w, h) {
  w = w || 30; h = h || 20;
  const { h: hs, primary: P, second: S2, third: T } = flagColors(c);
  const pattern = hs % 8;
  const W = 30, H = 20;
  let body = '';
  let em = { x: 15, y: 10, r: 4.2, fill: S2 };
  switch (pattern) {
    case 0: body = `<rect width="10" height="20" fill="${P}"/><rect x="10" width="10" height="20" fill="${S2}"/><rect x="20" width="10" height="20" fill="${T}"/>`; em = { x: 15, y: 10, r: 3.6, fill: P }; break;
    case 1: body = `<rect width="30" height="7" fill="${P}"/><rect y="6.66" width="30" height="6.7" fill="${S2}"/><rect y="13.33" width="30" height="6.7" fill="${T}"/>`; em = { x: 6, y: 10, r: 3, fill: P }; break;
    case 2: body = `<rect width="30" height="10" fill="${P}"/><rect y="10" width="30" height="10" fill="${S2}"/>`; em = { x: 6, y: 5, r: 3, fill: S2 }; break;
    case 3: body = `<rect width="30" height="20" fill="${P}"/><rect x="8" width="4" height="20" fill="${S2}"/><rect y="8" width="30" height="4" fill="${S2}"/>`; em = { x: 22, y: 15, r: 0, fill: S2 }; break;
    case 4: body = `<rect width="30" height="20" fill="${P}"/><rect width="13" height="10" fill="${S2}"/><rect y="13.5" width="30" height="2.5" fill="${T}"/>`; em = { x: 6.5, y: 5, r: 3, fill: P }; break;
    case 5: body = `<rect width="30" height="20" fill="${P}"/><path d="M0 20L0 15 22 0 30 0 30 5 8 20z" fill="${S2}"/>`; em = { x: 24, y: 15, r: 3, fill: S2 }; break;
    case 6: body = `<rect width="30" height="20" fill="${P}"/><rect x="1.5" y="1.5" width="27" height="17" fill="none" stroke="${S2}" stroke-width="1.6"/><circle cx="15" cy="10" r="5.5" fill="${S2}"/>`; em = { x: 15, y: 10, r: 3.6, fill: P }; break;
    default: body = `<rect width="30" height="10" fill="${P}"/><rect y="10" width="30" height="10" fill="${T}"/><path d="M0 0L13 10 0 20z" fill="${S2}"/>`; em = { x: 4.5, y: 10, r: 2.8, fill: P }; break;
  }
  const emblem = em.r ? flagEmblem(c.gov, em.x, em.y, em.r, em.fill) : '';
  return `<svg class="flag" width="${w}" height="${h}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${body}${emblem}` +
    `<rect width="30" height="20" fill="url(#flag-sheen)"/><rect x=".25" y=".25" width="29.5" height="19.5" fill="none" stroke="#0008" stroke-width=".5"/></svg>`;
}

// Heraldic coat of arms (shield + regime crest + golden laurels), derived from nation & regime.
function coatOfArmsSVG(c, size) {
  size = size || 38;
  const { h: hs, primary: P, second: S2, third: T } = flagColors(c);
  const uid = 'coa' + (hs >>> 0) + '_' + size;
  const div = hs % 4;
  let field = '';
  if (div === 0) field = `<rect width="32" height="36" fill="${P}"/><rect x="16" width="16" height="18" fill="${S2}"/><rect y="18" width="16" height="18" fill="${S2}"/>`;
  else if (div === 1) field = `<rect width="32" height="36" fill="${P}"/><path d="M0 0L32 36L32 27L9 0Z" fill="${S2}"/><path d="M0 36L32 0L32 6L6 36Z" fill="${T}" opacity=".75"/>`;
  else if (div === 2) field = `<rect width="32" height="36" fill="${P}"/><rect y="14" width="32" height="8" fill="${S2}"/><rect x="13" width="6" height="36" fill="${S2}"/>`;
  else field = `<rect width="32" height="18" fill="${P}"/><rect y="18" width="32" height="18" fill="${S2}"/><path d="M0 16L16 26L32 16L32 20L16 30L0 20Z" fill="${T}"/>`;
  const shieldPath = 'M5 10 H27 V23 C27 31 16 36 16 36 C16 36 5 31 5 23 Z';
  const crest = flagEmblem(c.gov, 16, 6.2, 4.2, '#e8c34a');
  const charge = flagEmblem(c.gov, 16, 22, 4.4, '#f3ebd8');
  return `<svg class="coa" width="${size}" height="${Math.round(size * 1.15)}" viewBox="0 0 32 38" role="img" aria-label="${esc(c.name || '')} coat of arms">` +
    `<defs><clipPath id="${uid}"><path d="${shieldPath}"/></clipPath></defs>` +
    `<path d="M4 28 Q1 19 6 12 M28 28 Q31 19 26 12" fill="none" stroke="#c9a45a" stroke-width="1.3" stroke-linecap="round" opacity=".8"/>` +
    `${crest}<g clip-path="url(#${uid})">${field}${charge}<rect width="32" height="38" fill="url(#flag-sheen)"/></g>` +
    `<path d="${shieldPath}" fill="none" stroke="#d8b66a" stroke-width="1.3"/></svg>`;
}

// Shared SVG defs (the silk cloth fold & sheen on flags), injected once into the page.
function injectArtDefs() {
  if (typeof document === 'undefined' || document.getElementById('art-defs')) return;
  const d = document.createElement('div');
  d.id = 'art-defs';
  d.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
  d.innerHTML = '<svg width="0" height="0"><defs><linearGradient id="flag-sheen" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".32" stop-color="#fff" stop-opacity=".02"/>' +
    '<stop offset=".52" stop-color="#000" stop-opacity=".14"/><stop offset=".74" stop-color="#fff" stop-opacity=".10"/>' +
    '<stop offset="1" stop-color="#000" stop-opacity=".12"/></linearGradient></defs></svg>';
  document.body.appendChild(d);
}

// ------------------------------------------------------------------ scenes

const SCENE_SKIES = {
  dusk: ['#2a1d3a', '#7a3b4a', '#e0894f'], dawn: ['#1f2f52', '#6a6f9a', '#e8b27a'], night: ['#070b18', '#16224a', '#33416e'],
  storm: ['#101418', '#2c353d', '#56626a'], day: ['#3d6a9a', '#7fa6c4', '#d8d6c0'], fire: ['#1a0d0d', '#5a1c14', '#d8562a'],
  gold: ['#2a2238', '#7a5a4a', '#e8c27a'],
};

const EVENT_SCENES = {
  // Approaches from abroad (approaches.js)
  loanPlea: 'bank', loanTerms: 'bank', loanDefault: 'harbor', armsPlea: 'army', mediation: 'peace', borderClaim: 'army', commonThreat: 'diplomacy', famineAid: 'harvest', tradeTreaty: 'harbor', tributeDemand: 'palace', knowHow: 'university',
  // Core & character events
  strike: 'crowd', students: 'crowd', agitation: 'crowd', march: 'crowd',
  scandal: 'press', ministerScandal: 'press', scandalBreaks: 'press', manifesto: 'press', press: 'press',
  ministerResigns: 'parliament', opposition: 'parliament', debate: 'parliament', dialogue: 'parliament',
  petition: 'parliament', peoplesPetition: 'crowd', termLimit: 'parliament', impeachment: 'parliament', exception: 'courtroom', enablingAct: 'parliament',
  generals: 'army', plot: 'army', generalUltimatum: 'army', generalReturns: 'army', border: 'army', stabInBack: 'army',
  assassination: 'city', spy: 'spy',
  boom: 'factory', inflation: 'bank', crash: 'bank', bankCrisis: 'bank', debtCrisis: 'bank', payCrisis: 'bank', currencyRun: 'bank',
  harvest: 'harvest', famine: 'harvest', drought: 'harvest', disaster: 'storm', revival: 'temple',
  royalWedding: 'palace', royalMatch: 'palace', heirTrouble: 'palace', succession: 'palace',
  summit: 'diplomacy', treaty: 'diplomacy', alliance: 'diplomacy',
  // Expanded events (events-more.js)
  tenementFire: 'slums', choleraOutbreak: 'slums', ruralExodus: 'harvest', housingSpeculation: 'city', publicHospital: 'university',
  mineDisaster: 'mine', wildcatStrike: 'crowd', resourceDiscovery: 'mine', concessionDispute: 'harbor',
  breadShortage: 'crowd', steelTrust: 'factory', railwayMania: 'rail', viaductCollapse: 'rail',
  bondRevolt: 'bank', goldDrain: 'bank', smugglingRing: 'harbor', dockCongestion: 'harbor', armsProfiteers: 'factory',
  languageSchools: 'university', provocativeBook: 'press', immigrantQuarter: 'slums', worldFair: 'palace', brainDrain: 'university',
  breakthrough: 'university', pressWar: 'press', radioBroadcast: 'press',
  antiWarRally: 'crowd', warHero: 'war', veteransMarch: 'army', contrabandShip: 'harbor', diplomaticAsylum: 'spy',
  courtBlocksDecree: 'courtroom', backbencherRevolt: 'parliament', quotaFalsified: 'factory', partyCongressSplit: 'parliament',
  paramilitaryClash: 'army', hereticalSect: 'temple', nobleTaxPrivilege: 'palace',
  whistleblower: 'press', droughtHarvest: 'harvest', borderSmugglersKin: 'diplomacy', factoryFireSafety: 'factory',
  merchantFleetBoom: 'harbor', regionalFair: 'harvest', monumentProject: 'city', armsRaceProposal: 'army',
  // Silent systems get choices (stirrings.js).
  techMastered: 'university', researchRace: 'university', figureControversy: 'press', asylumPlea: 'diplomacy', exileReturn: 'press', inventorCourted: 'university',
  ideasAbroad: 'press', refugeeWave: 'crowd', emigration: 'harbor', newcomers: 'city',
  figurePatronage: 'press', inventorPatent: 'university', branchLine: 'rail', neighborWarArms: 'army', exportWindfall: 'harbor', foreignInvestors: 'factory',
  // The journal of national goals (journal.js).
  goalProposed: 'parliament', goalSlipping: 'press', goalMet: 'city', goalMissed: 'press',
};

// The painted plate each scene borrows until it has its own (assets/events/<scene>.webp; scenePlateSrc
// below asks for the scene's own plate first). Only plates listed in js/art-manifest.js are requested.
const SCENE_PLATES = {
  crowd: 'crowd', revolution: 'crowd', city: 'crowd',
  parliament: 'parliament', election: 'parliament', courtroom: 'parliament', university: 'parliament',
  army: 'army', war: 'army',
  factory: 'factory', mine: 'factory', rail: 'factory',
  bank: 'bank',
  harvest: 'harvest',
  storm: 'storm', slums: 'storm',
  temple: 'temple',
  palace: 'palace', diplomacy: 'palace', peace: 'palace',
  harbor: 'harbor',
  press: 'press', spy: 'press',
};

// An illustrated banner: painted plate (assets/events/*.webp) with procedural SVG underneath as instant fallback.
// eventId (optional): the event the banner is for, whose own painting is shown where there is one.
function sceneSVG(kind, seed, eventId) {
  const rng = makeRng(String(seed || kind));
  const W = 720, H = 200;
  const skyKey = { crowd: 'dusk', parliament: 'dawn', army: 'fire', factory: 'gold', city: 'night', storm: 'storm', temple: 'gold', palace: 'dusk', harbor: 'dawn', war: 'fire', election: 'dawn', peace: 'day', revolution: 'fire', bank: 'storm', harvest: 'gold', diplomacy: 'dawn', press: 'night', university: 'dawn', slums: 'storm', rail: 'gold', mine: 'dusk', courtroom: 'dawn', spy: 'night' }[kind] || 'dusk';
  const [s0, s1, s2] = SCENE_SKIES[skyKey];
  const id = 'sc' + Math.floor(rng() * 1e9);
  const ink = '#0d0f17';
  let g = `<defs><linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s0}"/><stop offset=".62" stop-color="${s1}"/><stop offset="1" stop-color="${s2}"/></linearGradient>` +
    `<radialGradient id="${id}g" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${s2}" stop-opacity=".9"/><stop offset="1" stop-color="${s2}" stop-opacity="0"/></radialGradient></defs>` +
    `<rect width="${W}" height="${H}" fill="url(#${id}s)"/>`;
  // Sun or moon, with a halo.
  const sx = 120 + rng() * 480, sy = skyKey === 'night' ? 50 : 120 + rng() * 20;
  if (skyKey !== 'storm') g += `<circle cx="${sx}" cy="${sy}" r="90" fill="url(#${id}g)"/><circle cx="${sx}" cy="${sy}" r="${skyKey === 'night' ? 14 : 26}" fill="${skyKey === 'night' ? '#e8e4d0' : '#f6dca0'}" opacity=".9"/>`;
  if (skyKey === 'night') for (let k = 0; k < 40; k++) g += `<circle cx="${rng() * W}" cy="${rng() * 110}" r="${rng() * 1.2 + 0.3}" fill="#fff" opacity="${0.3 + rng() * 0.6}"/>`;
  // Clouds.
  for (let k = 0; k < 4; k++) {
    const cx = rng() * W, cy = 25 + rng() * 60, cw = 80 + rng() * 140;
    g += `<ellipse cx="${cx}" cy="${cy}" rx="${cw}" ry="${6 + rng() * 6}" fill="${s1}" opacity="${skyKey === 'storm' ? 0.8 : 0.35}"/>`;
  }
  // Two layers of hills.
  const hills = (base, amp, col, op) => {
    let d = `M0 ${H}L0 ${base}`;
    for (let x = 0; x <= W; x += 40) d += `L${x} ${(base - Math.sin(x / 90 + rng() * 0.6) * amp - rng() * amp * 0.5).toFixed(1)}`;
    return `<path d="${d}L${W} ${H}z" fill="${col}" opacity="${op}"/>`;
  };
  g += hills(150, 18, ink, 0.35) + hills(165, 10, ink, 0.55);
  const ground = 178;
  const rect = (x, y, w, h) => `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}"/>`;
  const windows = (x, y, w, h, p) => {
    let o = '';
    for (let yy = y + 6; yy < y + h - 4; yy += 9) for (let xx = x + 4; xx < x + w - 4; xx += 7) if (rng() < p) o += `<rect x="${xx}" y="${yy}" width="2.5" height="4" fill="#f3c66a" opacity="${0.5 + rng() * 0.5}"/>`;
    return o;
  };
  const skyline = (x0, x1, minH, maxH, lit, op) => {
    let o = '', lights = '';
    for (let x = x0; x < x1;) {
      const w = 18 + rng() * 34, h = minH + rng() * (maxH - minH);
      o += rect(x, ground - h, w, h);
      if (rng() < 0.25) o += rect(x + w / 2 - 1.5, ground - h - 14, 3, 14);
      if (lit) lights += windows(x, ground - h, w, h, lit);
      x += w + rng() * 4;
    }
    return `<g fill="${ink}" opacity="${op || 0.85}">${o}</g>${lights}`;
  };
  const dome = (cx, base, w, h) => `<path d="M${cx - w / 2} ${base}a${w / 2} ${h} 0 0 1 ${w} 0z"/>` + rect(cx - 2, base - h - 16, 4, 16);
  const columns = (x, y, w, h, n) => {
    let o = rect(x - 6, y - 8, w + 12, 8) + `<path d="M${x - 8} ${y - 8}L${x + w / 2} ${y - 30}L${x + w + 8} ${y - 8}z"/>` + rect(x - 8, y + h, w + 16, 6);
    for (let k = 0; k < n; k++) o += rect(x + k * (w / (n - 1)) - 2.5, y, 5, h);
    return o;
  };
  const flag = (x, y, col) => `<path d="M${x} ${y}v-44" stroke="${ink}" stroke-width="2"/><path d="M${x} ${y - 44}q14 -5 26 2t26 -2v16q-14 5 -26 -2t-26 2z" fill="${col}"/>`;
  const banner = ['#a8322d', '#c9a03c', '#efe6d2', '#23437c'][Math.floor(rng() * 4)];
  let fg = '';
  switch (kind) {
    case 'crowd': case 'revolution': {
      fg += skyline(0, W, 30, 90, 0.12, 0.42);
      let people = '';
      for (let row = 0; row < 3; row++) for (let x = -10 + row * 6; x < W + 10; x += 15 + rng() * 8) {
        const y = 206 + row * 6, r = 7 + rng() * 2 - row;
        people += `<circle cx="${x.toFixed(1)}" cy="${(y - r * 3.6).toFixed(1)}" r="${r.toFixed(1)}"/><path d="M${(x - r * 1.8).toFixed(1)} ${H}q0 -${(r * 3.2).toFixed(1)} ${(r * 1.8).toFixed(1)} -${(r * 3.2).toFixed(1)}t${(r * 1.8).toFixed(1)} ${(r * 3.2).toFixed(1)}z"/>`;
        if (rng() < 0.08) people += `<path d="M${x + r} ${y - r * 3.4}l${8 + rng() * 6} -${22 + rng() * 8}" stroke="${ink}" stroke-width="${r * 0.6}" stroke-linecap="round"/>`;
      }
      for (let k = 0; k < 5; k++) fg += flag(40 + k * 140 + rng() * 60, 150 + rng() * 10, k % 2 ? banner : '#a8322d');
      fg += `<g fill="${ink}">${people}</g>`;
      break;
    }
    case 'parliament': case 'election': {
      fg += skyline(0, 230, 20, 60, 0.08) + skyline(490, W, 20, 60, 0.08);
      fg += `<g fill="${ink}">${dome(360, 110, 120, 52)}${columns(270, 110, 180, 62, 9)}${rect(230, 120, 40, 58)}${rect(450, 120, 40, 58)}</g>`;
      if (kind === 'election') for (let k = 0; k < 3; k++) fg += flag(250 + k * 110, 112, k === 1 ? banner : '#efe6d2');
      break;
    }
    case 'army': case 'war': {
      fg += hills(172, 6, ink, 0.7);
      for (let k = 0; k < 3; k++) fg += flag(140 + k * 220 + rng() * 40, 160, k === 1 ? '#a8322d' : banner);
      let men = '';
      for (let row = 0; row < 2; row++) for (let x = 6 + row * 11; x < W; x += 22) {
        const y = 184 + row * 10, hh = 30 - row * 3;
        men += `<path d="M${x - 6} ${y - hh}a6 4.5 0 0 1 12 0z"/><circle cx="${x}" cy="${y - hh + 2}" r="4"/>${rect(x - 5, y - hh + 5, 10, hh - 5)}<path d="M${x + 6} ${y - 8}l4 -${hh + 6}" stroke="${ink}" stroke-width="2"/>`;
      }
      // A field gun on the ridge.
      const gx = 520 + rng() * 120;
      men += `<circle cx="${gx}" cy="170" r="9"/><path d="M${gx - 4} 166l46 -14 2 6 -44 14z"/>`;
      if (kind === 'war') for (let k = 0; k < 5; k++) fg += `<circle cx="${rng() * W}" cy="${100 + rng() * 50}" r="${10 + rng() * 22}" fill="#3a2a2a" opacity=".55"/>`;
      fg += `<g fill="${ink}">${men}</g>`;
      break;
    }
    case 'factory': {
      let o = '', smoke = '';
      for (let x = 20; x < W; x += 70 + rng() * 40) {
        const w = 60 + rng() * 40, h = 30 + rng() * 25;
        o += rect(x, ground - h, w, h);
        for (let k = 0; k < 3; k++) o += `<path d="M${x + k * w / 3} ${ground - h}l${w / 3} -14v14z"/>`;
        if (rng() < 0.7) {
          const cx = x + w * 0.7, ch = 50 + rng() * 40;
          o += rect(cx, ground - h - ch, 7, ch);
          for (let k = 0; k < 6; k++) smoke += `<circle cx="${cx + 4 + k * 9 + rng() * 6}" cy="${ground - h - ch - 6 - k * 7}" r="${5 + k * 2.4}" fill="#5a5048" opacity="${0.5 - k * 0.07}"/>`;
        }
      }
      fg += smoke + `<g fill="${ink}">${o}</g>` + windows(0, ground - 30, W, 28, 0.04);
      break;
    }
    case 'city': fg += skyline(0, W, 40, 120, 0.22); break;
    case 'storm': {
      let rain = '';
      for (let k = 0; k < 120; k++) { const x = rng() * W, y = rng() * H; rain += `M${x} ${y}l-6 16`; }
      fg += `<path d="${rain}" stroke="#9fb0bc" stroke-width="1" opacity=".35"/>`;
      fg += `<path d="M${300 + rng() * 100} 0l-14 50 12 0-18 60" stroke="#f4f0d0" stroke-width="2.5" fill="none" opacity=".9"/>`;
      fg += skyline(0, W, 15, 45, 0.04);
      let waves = '';
      for (let k = 0; k < 3; k++) { let d = `M0 ${182 + k * 7}`; for (let x = 0; x <= W; x += 30) d += `q15 -6 30 0`; waves += `<path d="${d}" stroke="#7d8e99" stroke-width="2" fill="none" opacity="${0.6 - k * 0.15}"/>`; }
      fg += waves;
      break;
    }
    case 'temple': {
      for (let k = 0; k < 10; k++) { const a = -Math.PI + k * Math.PI / 9; fg += `<path d="M360 100L${360 + Math.cos(a) * 400} ${100 + Math.sin(a) * 400}" stroke="#f6dca0" stroke-width="10" opacity=".07"/>`; }
      fg += skyline(0, 250, 20, 50, 0.05) + skyline(470, W, 20, 50, 0.05);
      fg += `<g fill="${ink}">${dome(360, 115, 90, 60)}${rect(300, 115, 120, 63)}${rect(280, 70, 12, 108)}${rect(428, 70, 12, 108)}<path d="M280 70l6 -22 6 22zM428 70l6 -22 6 22z"/></g>`;
      break;
    }
    case 'palace': {
      fg += `<g fill="${ink}">${rect(180, 120, 360, 58)}`;
      for (const x of [180, 300, 420, 525]) fg += rect(x - 10, 92, 30, 86) + `<path d="M${x - 12} 92l17 -26 17 26z"/>`;
      fg += `${dome(360, 120, 70, 34)}</g>` + windows(180, 124, 360, 50, 0.35) + flag(365, 72, banner);
      break;
    }
    case 'harbor': case 'peace': {
      fg += skyline(380, W, 25, 70, 0.12);
      let ships = '';
      for (let k = 0; k < 3; k++) {
        const x = 40 + k * 110 + rng() * 30, y = 180;
        ships += `<path d="M${x} ${y}h60l-8 10h-44z"/>${rect(x + 26, y - 46, 2.5, 46)}<path d="M${x + 29} ${y - 44}l22 34h-22zM${x + 25} ${y - 40}l-18 30h18z" opacity=".85"/>`;
      }
      fg += `<g fill="${ink}">${ships}</g>`;
      let waves = '';
      for (let k = 0; k < 3; k++) { let d = `M0 ${186 + k * 6}`; for (let x = 0; x <= W; x += 24) d += `q12 -4 24 0`; waves += `<path d="${d}" stroke="${s2}" stroke-width="1.2" fill="none" opacity="${0.5 - k * 0.12}"/>`; }
      fg += waves;
      break;
    }
    case 'bank': {
      fg += skyline(0, 210, 25, 70, 0.14) + skyline(510, W, 25, 70, 0.14);
      fg += `<g fill="${ink}">${columns(250, 96, 220, 74, 8)}${rect(224, 114, 26, 64)}${rect(470, 114, 26, 64)}</g>`;
      fg += windows(260, 108, 200, 56, 0.25);
      // Anxious depositors gathered on the steps below.
      let crowd = '';
      for (let x = 215; x < 505; x += 12 + rng() * 6) {
        const r = 4.5 + rng() * 1.4;
        crowd += `<circle cx="${x.toFixed(1)}" cy="${(174 - r * 2.2).toFixed(1)}" r="${r.toFixed(1)}"/><path d="M${(x - r * 1.3).toFixed(1)} 188 q0 -${(r * 2.4).toFixed(1)} ${(r * 1.3).toFixed(1)} -${(r * 2.4).toFixed(1)} t${(r * 1.3).toFixed(1)} ${(r * 2.4).toFixed(1)} z"/>`;
      }
      fg += `<g fill="${ink}">${crowd}</g>`;
      break;
    }
    case 'harvest': {
      // Rolling fields, weathered windmill, farmhouse, and swaying grain stalks.
      fg += hills(158, 12, '#3a2b1c', 0.45) + hills(170, 7, ink, 0.72);
      const wx = 210, wy = 166;
      fg += `<g fill="${ink}"><path d="M${wx - 16} ${wy} L${wx - 9} ${wy - 56} H${wx + 9} L${wx + 16} ${wy} Z"/>` +
        `<path d="M${wx} ${wy - 52} l-34 -24 l5 -5 l29 24 l29 -24 l5 5 l-34 24 l34 24 l-5 5 l-29 -24 l-29 24 l-5 -5 Z"/>` +
        `${rect(460, 146, 72, 32)}<path d="M452 146 L496 122 L540 146 Z"/>${rect(518, 126, 8, 22)}</g>`;
      fg += `<rect x="478" y="156" width="8" height="10" fill="#f3c66a" opacity=".75"/><rect x="504" y="156" width="8" height="10" fill="#f3c66a" opacity=".75"/>`;
      let stalks = '';
      for (let x = 8; x < W; x += 11 + rng() * 6) {
        const h = 14 + rng() * 14, bend = 3 + rng() * 4;
        stalks += `M${x.toFixed(1)} ${H} Q${(x + bend).toFixed(1)} ${(H - h * 0.6).toFixed(1)} ${(x + bend * 1.4).toFixed(1)} ${(H - h).toFixed(1)}`;
      }
      fg += `<path d="${stalks}" stroke="${ink}" stroke-width="1.5" fill="none" opacity=".85"/>`;
      break;
    }
    case 'diplomacy': {
      // Grand hall arches, hanging chandelier glow, twin standards, and treaty table.
      let arches = '';
      for (let x = 70; x <= 650; x += 145) {
        arches += `<path d="M${x - 34} 178 V74 A34 34 0 0 1 ${x + 34} 74 V178 Z" fill="#f6dca0" opacity=".16"/>`;
      }
      fg += arches;
      fg += `<g fill="${ink}">${rect(0, 0, W, 24)}${rect(0, 152, W, 26)}`;
      for (let x = 0; x <= W; x += 145) fg += rect(x - 16, 20, 32, 140);
      // Chandelier + treaty table silhouette.
      fg += `<path d="M360 22 V52 M324 52 H396 M334 52 L360 66 L386 52" stroke="${ink}" stroke-width="2.5" fill="none"/>` +
        `${rect(235, 138, 250, 14)}${rect(252, 152, 10, 26)}${rect(458, 152, 10, 26)}</g>`;
      for (const cx of [332, 346, 360, 374, 388]) fg += `<circle cx="${cx}" cy="49" r="3" fill="#ffe194" opacity=".9"/>`;
      fg += flag(150, 136, banner) + flag(520, 136, '#c9a03c');
      break;
    }
    case 'press': {
      // Night city street with printing house tower, glowing telegraph lines, and gas lamps.
      fg += skyline(0, W, 38, 112, 0.28);
      fg += `<g fill="${ink}">${rect(290, 56, 140, 122)}<path d="M284 56 L360 32 L436 56 Z"/>${rect(356, 12, 8, 24)}</g>`;
      fg += windows(302, 66, 116, 98, 0.52);
      fg += `<path d="M0 78 Q180 96 360 72 T720 84 M0 86 Q180 104 360 80 T720 92" stroke="#8fa6c2" stroke-width="0.9" fill="none" opacity=".45"/>`;
      for (const lx of [120, 255, 465, 600]) {
        fg += `<rect x="${lx - 1.5}" y="132" width="3" height="48" fill="${ink}"/><circle cx="${lx}" cy="130" r="14" fill="#f3c66a" opacity=".24"/><circle cx="${lx}" cy="130" r="3.5" fill="#ffe49e"/>`;
      }
      break;
    }
    case 'university': {
      fg += skyline(0, 210, 20, 60, 0.08) + skyline(510, W, 20, 60, 0.08);
      fg += `<g fill="${ink}">${dome(360, 108, 96, 48)}${rect(255, 108, 210, 70)}${rect(235, 86, 28, 92)}${rect(457, 86, 28, 92)}<path d="M235 86l14 -24 14 24zM457 86l14 -24 14 24z"/></g>`;
      fg += windows(265, 118, 190, 52, 0.42);
      break;
    }
    case 'slums': {
      fg += skyline(0, W, 55, 130, 0.16, 0.92);
      for (let k = 0; k < 4; k++) fg += `<path d="M${80 + k * 170} 88 Q${165 + k * 170} 102 ${250 + k * 170} 88" stroke="${ink}" stroke-width="1" fill="none" opacity=".6"/>`;
      for (const lx of [160, 360, 560]) fg += `<circle cx="${lx}" cy="152" r="14" fill="#f3c66a" opacity=".2"/><circle cx="${lx}" cy="152" r="3" fill="#ffe49e"/>`;
      break;
    }
    case 'rail': {
      let arches = '';
      for (let x = 20; x < W; x += 90) arches += `<path d="M${x} 185 V124 A34 34 0 0 1 ${x + 68} 124 V185 H${x + 90} V110 H${x - 10} V185 Z"/>`;
      fg += `<g fill="${ink}">${arches}${rect(0, 104, W, 12)}${rect(280, 88, 130, 16)}${rect(392, 76, 10, 14)}</g>`;
      for (let k = 0; k < 7; k++) fg += `<circle cx="${388 - k * 18}" cy="${70 - k * 5}" r="${6 + k * 2.5}" fill="#d8cfc0" opacity="${0.45 - k * 0.05}"/>`;
      break;
    }
    case 'mine': {
      fg += hills(152, 22, ink, 0.72);
      fg += `<g fill="${ink}"><path d="M290 178 L320 68 L350 178 M302 126 H338 M320 68 L378 178" stroke="${ink}" stroke-width="4" fill="none"/><circle cx="320" cy="74" r="12" fill="none" stroke="${ink}" stroke-width="3"/>${rect(385, 140, 120, 38)}${rect(520, 118, 16, 60)}</g>`;
      fg += windows(395, 148, 100, 24, 0.45);
      break;
    }
    case 'courtroom': {
      fg += skyline(0, 220, 25, 65, 0.08) + skyline(500, W, 25, 65, 0.08);
      fg += `<g fill="${ink}">${columns(250, 96, 220, 76, 7)}${rect(236, 172, 248, 8)}</g>`;
      break;
    }
    case 'spy': {
      fg += skyline(0, W, 45, 120, 0.14);
      for (const lx of [180, 540]) fg += `<rect x="${lx - 1.5}" y="128" width="3" height="52" fill="${ink}"/><circle cx="${lx}" cy="126" r="18" fill="#f3c66a" opacity=".22"/><circle cx="${lx}" cy="126" r="3.5" fill="#ffe49e"/>`;
      fg += `<g fill="${ink}"><circle cx="342" cy="148" r="6"/><path d="M332 182 L336 156 H348 L352 182 Z"/><circle cx="378" cy="150" r="6"/><path d="M368 182 L372 158 H384 L388 182 Z"/></g>`;
      break;
    }
    default: fg += skyline(0, W, 30, 90, 0.1);
  }
  // Ground strip behind the figures, then a vignette that fades into the dialog.
  if (!['crowd', 'revolution'].includes(kind)) g += `<rect y="${ground}" width="${W}" height="${H - ground}" fill="${ink}" opacity=".6"/>`;
  g += fg;
  g += `<linearGradient id="${id}v" x1="0" y1="0" x2="0" y2="1"><stop offset=".8" stop-color="#121a26" stop-opacity="0"/><stop offset="1" stop-color="#121a26" stop-opacity=".9"/></linearGradient><rect width="${W}" height="${H}" fill="url(#${id}v)"/>`;
  const svg = `<svg class="scene scene-fb" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${g}</svg>`;
  const src = scenePlateSrc(kind, eventId);
  if (!src) return svg;
  return `<div class="scene-wrap">${svg}<img class="scene scene-img" src="${src}" alt="" decoding="async" onload="this.classList.add('loaded')" onerror="this.remove()"></div>`;
}

function sceneForEvent(id) { return EVENT_SCENES[id] || 'city'; }

// ------------------------------------------------------------------ painted art on disk

// The painted pictures that exist (js/art-manifest.js, made by tools/art-manifest.js from assets/), so the
// game asks only for files that are there. A slot without its picture shows the drawn placeholder.
const ART_HAVE = {};
function artHas(kind, key) {
  if (typeof ART_FILES === 'undefined' || !ART_FILES[kind]) return false;
  if (!ART_HAVE[kind]) ART_HAVE[kind] = new Set(ART_FILES[kind]);
  return ART_HAVE[kind].has(key);
}
function artPath(kind, key) { return artHas(kind, key) ? `${ART_DIRS[kind]}/${key}.webp` : null; }

// The picture an event's banner shows, most particular first: the event's own painting
// (assets/events/by-event/<id>.webp), the scene's own plate (assets/events/<scene>.webp), then the
// plate the scene borrows today (SCENE_PLATES). Null: the drawn scene alone.
function scenePlateSrc(kind, eventId) {
  return (eventId && artPath('events', eventId)) || artPath('plates', kind) || (SCENE_PLATES[kind] && artPath('plates', SCENE_PLATES[kind])) || null;
}

// ------------------------------------------------------------------ goods and buildings

// Drawn ink glyphs for every good (24 x 24, stroked): the placeholders until the painted icons
// (assets/goods/<good>.webp) exist. Each shows the thing itself: a sheaf, a fish, a lump of coal.
const GOOD_GLYPHS = {
  grain: 'M12 21V9M12 9c-2-2-2-5 0-7 2 2 2 5 0 7M12 13c-3 0-5-2-5-5 3 0 5 2 5 5M12 13c3 0 5-2 5-5-3 0-5 2-5 5M12 17c-3 0-5-2-5-5 3 0 5 2 5 5M12 17c3 0 5-2 5-5-3 0-5 2-5 5',
  fish: 'M3 12c3-4 8-5 12-3l5-3v12l-5-3c-4 2-9 1-12-3zM8 11h.01',
  meat: 'M14 4a6 6 0 016 6c0 4-4 7-8 7l-3 3a2 2 0 11-3-1 2 2 0 11-1-3l3-3c0-5 2-9 6-9z',
  fiber: 'M8 21c0-6 1-12 4-18M12 21V3M16 21c0-6-1-12-4-18M7 14h10',
  timber: 'M4 9h12a2 2 0 010 4H4a2 2 0 010-4zM6 15h12a2 2 0 010 4H6a2 2 0 010-4zM16 11h.01M18 17h.01',
  coal: 'M4 17l3-5 4 1 2-4 4 2 3 6-3 3H7zM9 14l2 2M14 12l1 3',
  iron: 'M5 18l2-8 5-4 6 3 2 7-4 3H8zM9 11l3 3 4-2',
  oil: 'M12 3c3 5 6 8 6 12a6 6 0 01-12 0c0-4 3-7 6-12zM9 15a3 3 0 003 3',
  cotton: 'M12 21v-7M9 10a3 3 0 113-3 3 3 0 113 3 3 3 0 11-3 3 3 3 0 11-3-3z',
  wool: 'M5 12a7 5 0 1014 0 7 5 0 10-14 0M7 9c3 2 7 2 10 0M7 15c3-2 7-2 10 0',
  salt: 'M4 19h16l-5-10-3 3-2-4zM12 5h.01M9 4h.01M15 4h.01',
  sulfur: 'M12 3l6 6-6 12-6-12zM6 9h12M12 3v18',
  stone: 'M3 20h8v-6H3zM13 20h8v-6h-8zM8 14h8V8H8z',
  lumber: 'M3 7h18v4H3zM3 13h18v4H3zM7 7v4M15 13v4',
  cloth: 'M7 3h11v14H7M5 5a2 2 0 014 0v14a2 2 0 01-4 0zM18 17l2 4H9',
  paper: 'M6 3h9l4 4v14H6zM15 3v4h4M9 11h7M9 15h7',
  cement: 'M7 4h10l2 4v12H5V8zM5 8h14M9 13h6',
  chemicals: 'M9 3h6M10 3v6L4.5 19a1.5 1.5 0 001.3 2h12.4a1.5 1.5 0 001.3-2L14 9V3M7 15h10',
  fertilizer: 'M12 21v-9M12 12c0-4 3-6 7-6 0 4-3 6-7 6zM12 15c0-3-2-5-6-5 0 3 2 5 6 5zM5 21h14',
  explosives: 'M8 9h8v12H8zM12 9V6c0-2 2-3 4-2M18 2v2M20 4h-2M8 13h8',
  steel: 'M3 6h18M3 18h18M12 6v12M8 6v2M16 6v2M8 18v-2M16 18v-2',
  tools: 'M14 4l6 6-3 3-6-6zM12 9l-8 8 3 3 8-8',
  fuel: 'M6 6h10l3 3v12H6zM9 6V3h4v3M9 12l6 5M15 12l-6 5',
  clothes: 'M8 4l4 2 4-2 5 4-3 3-2-1v11H8V10l-2 1-3-3z',
  furniture: 'M7 3v18M7 12h10v9M7 16h10',
  consumer: 'M4 7h16v12H4zM8 3l4 4 4-4M7 10h7v6H7zM17 11h.01M17 14h.01',
  luxuries: 'M6 9l3-5h6l3 5-6 11zM6 9h12M10 4l2 5 2-5',
  cannedFood: 'M6 6a6 2 0 0012 0 6 2 0 00-12 0v12a6 2 0 0012 0V6M6 11h12',
  fineClothes: 'M8 3h8v11H8zM4 14h16M8 10h8',
  // Arms in stages (14l step 3): a rifle, a cartridge beside a shell, a field gun on its wheel.
  smallArms: 'M3 17L16 4l2 2-3 3 3 3-2 2-3-3-6 6H4zM6 14l3 3',
  ammunition: 'M7 21V10c0-3 1-5 2.5-7C11 5 12 7 12 10v11zM7 17h5M15 21v-8c0-2 .7-3.5 2-5 1.3 1.5 2 3 2 5v8zM15 18h4',
  artillery: 'M3 9l13-4 1 3-12 5zM9 12l-4 8M14 19a4 4 0 100-8 4 4 0 000 8zM14 15h.01',
  // The services (14m): a shop's scales, a carter's wagon, a banker's coins, a doctor's bottle, a servant's bell.
  retail: 'M12 4v16M5 7h14M5 7l-3 7a3 3 0 006 0zM19 7l-3 7a3 3 0 006 0zM8 20h8',
  transport: 'M3 7h12v9H3zM15 10h4l2 3v3h-6M7 16a2 2 0 100 4 2 2 0 000-4M17 16a2 2 0 100 4 2 2 0 000-4',
  finance: 'M4 9a8 3 0 0016 0 8 3 0 00-16 0v4a8 3 0 0016 0V9M4 13v4a8 3 0 0016 0v-4',
  medicine: 'M9 3h6v4H9zM7 7h10v14H7zM12 11v6M9 14h6',
  domestic: 'M12 3v2M6 17a6 6 0 0112 0zM4 17h16M10 20a2 2 0 004 0',
  // Electric power (14j step 3): a lightning bolt.
  power: 'M13 2L5 13h6l-2 9 8-12h-6z',
};
// The roof over a building's glyph, by kind: a barn, a pithead frame, a works with a chimney.
const BUILDING_ROOFS = {
  Agriculture: 'M2 9l10-6 10 6',
  Extraction: 'M4 9l8-6 8 6M12 3v4',
  Industry: 'M2 9V5l5 3V5l5 3V5l5 3V2h3v7',
  Services: 'M2 9l2-6h16l2 6M2 9a2.5 2 0 005 0 2.5 2 0 005 0 2.5 2 0 005 0 2.5 2 0 005 0',
};

// A good's icon: its painted picture where there is one, otherwise the drawn glyph.
function goodIcon(gk, size) {
  size = size || 16;
  const name = typeof GOODS !== 'undefined' && GOODS[gk] ? GOODS[gk].name : gk;
  const src = artPath('goods', gk);
  if (src) return `<img class="gicon" src="${src}" width="${size}" height="${size}" alt="" title="${esc(name)}" decoding="async">`;
  const d = GOOD_GLYPHS[gk];
  if (!d) return '';
  return `<svg class="gicon ph" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><title>${esc(name)}</title><path d="${d}"/></svg>`;
}

// A building's icon: its painted picture, otherwise its roof over the glyph of what it makes.
function buildingIcon(t, size) {
  size = size || 18;
  const def = typeof BUILDINGS !== 'undefined' && BUILDINGS[t];
  if (!def) return '';
  const src = artPath('buildings', t);
  if (src) return `<img class="bicon" src="${src}" width="${size}" height="${size}" alt="" title="${esc(def.name)}" decoding="async">`;
  const out = Object.keys(def.out)[0], d = GOOD_GLYPHS[out] || '';
  return `<svg class="bicon ph" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><title>${esc(def.name)}</title>` +
    `<path d="${BUILDING_ROOFS[def.kind] || BUILDING_ROOFS.Industry}" opacity=".7"/><g transform="translate(5.5 9.5) scale(.55)"><path d="${d}"/></g><path d="M2 22h20" opacity=".5"/></svg>`;
}
