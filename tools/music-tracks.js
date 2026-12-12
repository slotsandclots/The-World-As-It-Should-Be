// Lists the recorded music the game may play: node tools/music-tracks.js [--check]
// Reads assets/music/<era or any>/<mood>*.mp3|ogg|m4a|opus and writes js/music-tracks.js, the only files
// js/music.js asks for. Folders: any, romantic (before 1870), brass (1870-1914), interwar (1914-1945),
// midcentury (1945-1975), modern (after 1975). Moods: calm, boom, hard, crisis, war. See assets/music/README.md.
// --check: exit 1 if js/music-tracks.js is not what the folder holds (npm test runs it).
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'assets', 'music');
const OUT = path.join(ROOT, 'js', 'music-tracks.js');
const FOLDERS = ['any', 'romantic', 'brass', 'interwar', 'midcentury', 'modern'];
const MOODS = ['calm', 'boom', 'hard', 'crisis', 'war'];

function build() {
  const tracks = {}, strays = [];
  for (const f of FOLDERS) {
    const d = path.join(DIR, f);
    if (!fs.existsSync(d)) continue;
    for (const name of fs.readdirSync(d).sort()) {
      if (!/\.(mp3|ogg|m4a|opus)$/i.test(name)) continue;
      const mood = MOODS.find(m => name.toLowerCase().startsWith(m));
      if (!mood) { strays.push(f + '/' + name); continue; }
      ((tracks[f] || (tracks[f] = {}))[mood] || (tracks[f][mood] = [])).push(`assets/music/${f}/${name}`);
    }
  }
  const src = `'use strict';\n// Written by tools/music-tracks.js from assets/music/. Do not edit by hand.\nconst MUSIC_TRACKS = ${JSON.stringify(tracks, null, 2)};\nif (typeof module !== 'undefined') module.exports = MUSIC_TRACKS;\n`;
  return { tracks, strays, src };
}

if (require.main === module) {
  const { tracks, strays, src } = build();
  for (const s of strays) console.warn(`Skipped ${s}: a track's name starts with its mood (${MOODS.join(', ')}).`);
  if (process.argv.includes('--check')) {
    const cur = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (cur !== src) { console.error('js/music-tracks.js is out of date: run node tools/music-tracks.js'); process.exit(1); }
  } else fs.writeFileSync(OUT, src);
  const n = Object.values(tracks).reduce((a, e) => a + Object.values(e).reduce((b, l) => b + l.length, 0), 0);
  console.log(`${n} recorded track${n === 1 ? '' : 's'} in ${Object.keys(tracks).length} folder${Object.keys(tracks).length === 1 ? '' : 's'}.`);
}

module.exports = { build, FOLDERS, MOODS };
