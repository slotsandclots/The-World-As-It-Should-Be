// Invariants: rules that must hold in every world at every moment (see invariants-checks.js).
//   node tools/invariants.js [--seeds 8] [--years 25] [--every 3] [--unclaimed none|some|much]
// Plays AI-run worlds with a player set (so the player's systems run too) and checks the rules every
// few months. Prints the first example of each broken rule; exits 1 if any broke. `npm test` runs a
// shorter version; run this one after a change that touches the economy, money, trade or the map.
const fs = require('fs');
const path = require('path');

// Loads checkInvariants into a game context made by loadGame().
function installInvariants(run) {
  run(fs.readFileSync(path.join(__dirname, 'invariants-checks.js'), 'utf8'));
}

// Plays one world and returns { rule: { n, first } } for every rule broken.
function playAndCheck(run, seed, years, every, unclaimed) {
  return JSON.parse(run(`(() => {
    const g = createGame(${JSON.stringify('inv-' + seed)}, { size: 'small', countries: 12${unclaimed && unclaimed !== 'none' ? `, unclaimed: ${JSON.stringify(unclaimed)}` : ''} }); setPlayer(g, 0);
    const seen = {};
    for (let i = 0; i < 12 * ${years}; i++) {
      tick(g); g.pending.length = 0;
      if (i % ${every} === 0) for (const b of checkInvariants(g)) { const k = b.split(':')[0]; if (!seen[k]) seen[k] = { n: 0, first: b + ' (month ' + i + ')' }; seen[k].n++; }
    }
    return JSON.stringify(seen);
  })()`));
}

module.exports = { installInvariants, playAndCheck };

if (require.main === module) {
  const arg = (name, d) => { const i = process.argv.indexOf('--' + name); return i > 0 ? +process.argv[i + 1] : d; };
  const seeds = arg('seeds', 8), years = arg('years', 25), every = arg('every', 3);
  const ui = process.argv.indexOf('--unclaimed'), unclaimed = ui > 0 ? process.argv[ui + 1] : 'none';
  const { run } = require('./load').loadGame();
  installInvariants(run);
  const broken = {};
  for (let s = 0; s < seeds; s++) {
    const seen = playAndCheck(run, 'cli' + s, years, every, unclaimed);
    const keys = Object.keys(seen);
    console.log(`world ${s + 1}/${seeds}: ${keys.length ? keys.join(' | ') : 'clean'}`);
    for (const k of keys) { broken[k] = broken[k] || { worlds: 0, first: seen[k].first }; broken[k].worlds++; }
  }
  const keys = Object.keys(broken);
  for (const k of keys) console.log(`\n✗ ${k} (${broken[k].worlds} of ${seeds} worlds)\n   ${broken[k].first}`);
  console.log(keys.length ? `\n${keys.length} rule(s) broken.` : `\nAll rules held in ${seeds} worlds × ${years} years.`);
  process.exit(keys.length ? 1 : 0);
}
