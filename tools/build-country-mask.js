#!/usr/bin/env node
'use strict';
// Builds js/country-mask.js: Earth's real country borders as a 0.5° raster (720×360, from 90°N and 180°W),
// run-length encoded, plus each country's population and capital.
//
//   node tools/build-country-mask.js <ne_50m_admin_0_countries.geojson> <ne_50m_populated_places_simple.geojson>
//
// Both inputs are Natural Earth (public domain), e.g. from
// https://github.com/nvkelso/natural-earth-vector/tree/master/geojson
// Territories count as part of their sovereign state (Greenland is Denmark's, Puerto Rico is America's),
// and three disputed areas are folded into the state that governs them.
const fs = require('fs');
const path = require('path');

const [, , countriesPath, placesPath] = process.argv;
if (!countriesPath || !placesPath) {
  console.error('usage: node tools/build-country-mask.js <countries.geojson> <populated_places.geojson>');
  process.exit(1);
}
const countries = JSON.parse(fs.readFileSync(countriesPath, 'utf8')).features;
const places = JSON.parse(fs.readFileSync(placesPath, 'utf8')).features;

const MW = 720, MH = 360;
// Governed as part of another state in practice.
const FOLD = { Somaliland: 'Somalia', 'Northern Cyprus': 'Cyprus', 'Western Sahara': 'Morocco' };

// ---- Group Natural Earth features by sovereign state.
const sovOf = p => FOLD[p.SOVEREIGNT] || FOLD[p.ADMIN] || p.SOVEREIGNT;
const groups = new Map(); // sovereign name -> { feats, main }
for (const f of countries) {
  const p = f.properties;
  if (p.ADMIN === 'Antarctica') continue;
  const sov = sovOf(p);
  if (!groups.has(sov)) groups.set(sov, { name: sov, feats: [], main: null });
  const g = groups.get(sov);
  g.feats.push(f);
  if (p.ADMIN === sov) g.main = p;
}
for (const g of groups.values()) if (!g.main) g.main = g.feats[0].properties;

const list = [...groups.values()].map(g => {
  const m = g.main;
  const iso = /^[A-Z]{2}$/.test(m.ISO_A2_EH) ? m.ISO_A2_EH : (m.ADM0_A3 || m.ISO_A3_EH || '').slice(0, 3);
  // Capital: the sovereign's own capital in the populated places file.
  const caps = places.filter(pl => pl.properties.adm0cap === 1 && pl.properties.adm0_a3 === m.ADM0_A3)
    .sort((a, b) => b.properties.pop_max - a.properties.pop_max);
  const cap = caps[0] ? caps[0].geometry.coordinates : null;
  // The sovereign state's population, with its territories'.
  const pop = g.feats.reduce((s, f) => s + (f.properties.POP_EST || 0), 0);
  return { name: m.NAME || g.name, iso, pop, cap, feats: g.feats };
});
list.sort((a, b) => a.iso.localeCompare(b.iso));

// ---- Rasterize: even-odd scanline fill at the centers of 0.5° cells.
const raster = new Uint16Array(MW * MH);
const polysOf = f => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates);
const bboxArea = poly => {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const [x, y] of poly[0]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return (x1 - x0) * (y1 - y0);
};
const jobs = [];
list.forEach((c, i) => { for (const f of c.feats) for (const poly of polysOf(f)) jobs.push({ id: i + 1, poly, area: bboxArea(poly) }); });
jobs.sort((a, b) => b.area - a.area); // small polygons paint last, so enclaves win

for (const { id, poly } of jobs) {
  const rows = new Map();
  for (const ring of poly) {
    for (let k = 0; k + 1 < ring.length; k++) {
      const [ax, ay] = ring[k], [bx, by] = ring[k + 1];
      if (ay === by) continue;
      const lo = Math.min(ay, by), hi = Math.max(ay, by);
      const r0 = Math.max(0, Math.ceil((90 - hi) / 180 * MH - 0.5)), r1 = Math.min(MH - 1, Math.floor((90 - lo) / 180 * MH - 0.5));
      for (let r = r0; r <= r1; r++) {
        const lat = 90 - (r + 0.5) / MH * 180;
        if (lat < lo || lat >= hi) continue;
        const x = ax + (lat - ay) / (by - ay) * (bx - ax);
        if (!rows.has(r)) rows.set(r, []);
        rows.get(r).push(x);
      }
    }
  }
  for (const [r, xs] of rows) {
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const c0 = Math.max(0, Math.ceil((xs[k] + 180) / 360 * MW - 0.5)), c1 = Math.min(MW - 1, Math.floor((xs[k + 1] + 180) / 360 * MW - 0.5));
      for (let c = c0; c <= c1; c++) raster[r * MW + c] = id;
    }
  }
}

// ---- Drop countries too small to cover a single cell and renumber, keeping what's left.
const used = new Set(raster);
const keep = list.map((c, i) => ({ c, old: i + 1 })).filter(x => used.has(x.old));
const renum = new Map(keep.map((x, i) => [x.old, i + 1]));
for (let i = 0; i < raster.length; i++) if (raster[i]) raster[i] = renum.get(raster[i]);

// ---- Encode: one row per line of latitude, as base-36 pairs of (run length, country id; 0 = sea).
const rowsOut = [];
for (let y = 0; y < MH; y++) {
  const toks = [];
  let x = 0;
  while (x < MW) {
    const v = raster[y * MW + x];
    let n = 1;
    while (x + n < MW && raster[y * MW + x + n] === v) n++;
    toks.push(n.toString(36), v.toString(36));
    x += n;
  }
  rowsOut.push(toks.join(','));
}

const round1 = v => Math.round(v * 10) / 10;
const info = keep.map(({ c }) => `  [${JSON.stringify(c.iso)}, ${JSON.stringify(c.name)}, ${Math.round(c.pop / 1000)}, ${c.cap ? `${round1(c.cap[0])}, ${round1(c.cap[1])}` : 'null, null'}],`);

const out = `'use strict';
// Earth's real country borders at 0.5° resolution (720×360, from 90°N and 180°W), run-length encoded:
// one row per line of latitude, as base-36 pairs of (run length, country id), id 0 being open sea.
// Generated by tools/build-country-mask.js from Natural Earth 1:50m admin-0 countries and populated places
// (public domain). Territories belong to their sovereign state.
const COUNTRY_MASK_RLE = '${rowsOut.join(';')}';
// Country id (1-based position in this list) -> [ISO 3166-1 alpha-2 code, name, population in thousands, capital lon, capital lat].
const COUNTRY_MASK_INFO = [
${info.join('\n')}
];
`;
const dest = path.join(__dirname, '..', 'js', 'country-mask.js');
fs.writeFileSync(dest, out);
console.log(`wrote ${dest}: ${keep.length} countries, ${(out.length / 1024).toFixed(1)} KB`);
