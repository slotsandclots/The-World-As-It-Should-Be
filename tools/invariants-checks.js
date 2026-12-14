// Invariants: rules that must hold in every world at every moment, whatever the balance.
// This file runs inside the game's VM context (see tools/invariants.js), after the simulation files.
// It defines checkInvariants(game): an array of text lines, one per broken rule (empty when all hold).
//
// Why: systems feed each other (ROADMAP, "How the systems connect"). A balance report shows that
// averages drifted; these checks show that something is *impossible*: goods that appear from
// nowhere, a meter outside its range, a province owned by a dead nation. Add a rule here whenever a
// new system adds a quantity that must stay conserved, bounded or consistent with another.

function checkInvariants(game) {
  const bad = [];
  const fail = (rule, msg) => { if (bad.length < 40) bad.push(rule + ': ' + msg); };
  const num = v => typeof v === 'number' && isFinite(v);
  const near = (a, b, rel) => Math.abs(a - b) <= (rel || 1e-6) * Math.max(1, Math.abs(a), Math.abs(b));
  const alive = game.countries.filter(c => c.alive);

  // --- Goods are conserved in trade: what the world's exporters ship is what its importers receive.
  // The market clears weekly. A nation annexed later in the same tick leaves its flows in the books for
  // that moment, so the living nations alone look unbalanced while all nations together balance; either
  // sum balancing is enough. (The next market clearing starts from the living nations only.)
  const balanced = (field, g, key) => {
    let a1 = 0, b1 = 0, a2 = 0, b2 = 0;
    for (const c of game.countries) {
      const x = key === 'bloc' ? (c.econ.blocEx || {})[g] || 0 : c.econ.exports[g];
      const y = key === 'bloc' ? (c.econ.blocIm || {})[g] || 0 : c.econ.imports[g];
      a2 += x; b2 += y; if (c.alive) { a1 += x; b1 += y; }
    }
    return near(a1, b1, 1e-6) || near(a2, b2, 1e-6) ? null : `${g}: out ${a1.toFixed(3)} ≠ in ${b1.toFixed(3)}`;
  };
  for (const g of GOOD_KEYS) {
    const t = balanced('trade', g, 'world'), bl = balanced('bloc', g, 'bloc');
    if (t) fail('trade conserved', t);
    if (bl) fail('bloc trade conserved', bl);
  }
  // At one world price per good, the trade balances of all nations sum to zero (same allowance).
  { let tb1 = 0, tb2 = 0, scale = 0;
    for (const c of game.countries) { tb2 += c.econ.tradeBalance; if (c.alive) { tb1 += c.econ.tradeBalance; scale += Math.abs(c.econ.tradeBalance); } }
    const ok = v => Math.abs(v) <= 1e-6 * Math.max(1, scale);
    if (!ok(tb1) && !ok(tb2)) fail('trade balances sum to zero', `sum ${tb1.toFixed(6)} of ${scale.toFixed(3)} traded`); }

  for (const c of alive) {
    const E = c.econ, who = c.name;
    // --- Markets: supply and demand are never negative; a good is at most fully supplied.
    for (const g of GOOD_KEYS) {
      if (!(E.S[g] >= 0) || !(E.D[g] >= 0)) fail('supply and demand are non-negative', `${who} ${g} S=${E.S[g]} D=${E.D[g]}`);
      if (!(E.prices[g] > 0 && Number.isFinite(E.prices[g]))) fail('the price level is positive', `${who} prices.${g}=${E.prices[g]}`);
      if (!(E.fulfill[g] >= 0 && E.fulfill[g] <= 1 + 1e-9)) fail('fulfillment is within 0..1', `${who} ${g} ${E.fulfill[g]}`);
      if (!(E.exports[g] >= 0) || !(E.imports[g] >= 0)) fail('trade flows are non-negative', `${who} ${g}`);
      if (E.exports[g] > 1e-9 && E.imports[g] > 1e-9 && !(E.S[g] === 0 && E.D[g] === 0)) {
        // A nation does not both export and import the same good through the world market.
        const bothWorld = (E.exports[g] - (E.blocEx[g] || 0)) > 1e-9 && (E.imports[g] - (E.blocIm[g] || 0)) > 1e-9;
        if (bothWorld) fail('no good is exported and imported at once', `${who} ${g}`);
      }
      // A ban an AI nation imposes in answer to an event (events-more.js, E.banSince) is set after the month's markets
      // cleared, and stops exports from the next clearing.
      if (E.exportBans && E.exportBans[g] && !(E.banSince && game.month - E.banSince[g] <= 1) && E.exports[g] > 1e-9) fail('export bans stop exports', `${who} ${g} exports=${E.exports[g]}`);
    }
    if (E.stockpile) for (const gk in E.stockpile) if (!(E.stockpile[gk] >= 0 && isFinite(E.stockpile[gk]))) fail('stockpiles are finite and non-negative', `${who} ${gk}=${E.stockpile[gk]}`);
    if (E.subsidyCost != null && !(E.subsidyCost >= 0 && isFinite(E.subsidyCost))) fail('subsidy costs are finite and non-negative', `${who} subsidyCost=${E.subsidyCost}`);
    // --- Meters stay on their scales.
    for (const k of ['stability', 'approval', 'unrest', 'freedom', 'corruption', 'legitimacy'])
      if (!(c[k] >= -1e-9 && c[k] <= 100 + 1e-9)) fail('meters are within 0..100', `${who} ${k}=${c[k]}`);
    if (!(E.unemployment >= 0 && E.unemployment <= 1 + 1e-9)) fail('unemployment is a share', `${who} ${E.unemployment}`);
    if (typeof mandateOf === 'function') { const m = mandateOf(game, c); if (!(m >= -1 - 1e-9 && m <= 1 + 1e-9)) fail('mandate is within -1..1', `${who} ${m}`); }
    // --- Money and credit are finite, and the price level is positive.
    for (const k of ['money', 'pl', 'rate', 'conf', 'bankCap', 'reserves', 'fx']) if (!num(E[k])) fail('money and credit are finite', `${who} econ.${k}=${E[k]}`);
    if (!(E.pl > 0)) fail('the price level is positive', `${who} ${E.pl}`);
    if (!(E.conf >= 0 && E.conf <= 2)) fail('business confidence is bounded', `${who} ${E.conf}`);
    for (const k of ['treasury', 'gdp', 'gdpNom', 'gdpPerCap', 'army']) if (!num(c[k])) fail('national accounts are finite', `${who} ${k}=${c[k]}`);
    if (!(c.gdp >= 0) || !(c.army >= 0)) fail('output and armies are not negative', `${who} gdp=${c.gdp} army=${c.army}`);
    // --- The budget books what it spends: no line is negative or not a number.
    if (c.policy) for (const k of Object.keys(c.policy)) if (typeof c.policy[k] === 'number' && !(c.policy[k] >= -1e-9)) fail('policy sliders are not negative', `${who} ${k}=${c.policy[k]}`);
    // --- A nation's people are the people in its provinces.
    let sum = 0; for (const p of provincesOf(game, c.id)) for (const t of POP_KEYS) sum += p.pops[t];
    if (Math.abs(sum - c.pop) > 0.02 * Math.max(1, c.pop)) fail('population adds up', `${who}: provinces hold ${Math.round(sum)}, the nation reports ${Math.round(c.pop)}`);
    // --- The capital is ours.
    const cap = game.world.provinces[c.capital];
    if (!cap || cap.owner !== c.id) fail('the capital belongs to its nation', `${who} capital ${c.capital}`);
    if (!provincesOf(game, c.id).length) fail('a living nation owns land', who);
  }

  // --- Land: every province has a living owner; pops are non-negative.
  for (const p of game.world.provinces) {
    // Unclaimed land (owner -1, ROADMAP 14f): no owner, no buildings, no core; its people are still counted.
    if (p.owner === -1) {
      if (p.core !== -1 || (p.buildings && p.buildings.length)) fail('unclaimed land has no core and no buildings', `${p.name} core=${p.core} buildings=${(p.buildings || []).length}`);
      for (const t of POP_KEYS) if (!(p.pops[t] >= 0)) fail('pops are non-negative', `${p.name} ${t}=${p.pops[t]}`);
      continue;
    }
    if (p.owner == null || !game.countries[p.owner] || !game.countries[p.owner].alive) fail('provinces have living owners', `${p.name} owner=${p.owner}`);
    for (const t of POP_KEYS) {
      if (!(p.pops[t] >= 0)) fail('pops are non-negative', `${p.name} ${t}=${p.pops[t]}`);
      if (p.wealth && !(p.wealth[t] >= 0)) fail('pops are non-negative', `${p.name} wealth.${t}=${p.wealth[t]}`);
    }
    for (const b of p.buildings || []) {
      const sl = b.stateLvl || 0;
      if (!(b.level >= 0 && sl >= 0 && sl <= b.level)) fail('building ownership stays within levels', `${p.name} ${b.t} stateLvl=${sl} level=${b.level}`);
    }
    if (!(p.housing >= 0)) fail('housing is non-negative', `${p.name} ${p.housing}`);
    if (typeof carryingCapacityOf === 'function') {
      const ownerC = game.countries[p.owner];
      const cap = carryingCapacityOf(p, ownerC);
      if (!(cap > 0 && Number.isFinite(cap))) fail('carrying capacity is positive and finite', `${p.name} cap=${cap}`);
      const ng = naturalGrowth(p, (p.fb && p.fb.peasants) || 1, ownerC);
      if (!(ng.birth >= 0 && ng.death >= 0 && Number.isFinite(ng.net))) fail('natural growth rates are finite and non-negative', `${p.name} birth=${ng.birth} death=${ng.death}`);
    }
  }

  // --- Alliances, wars and blocs refer to living nations, and a nation is not its own enemy or ally.
  for (const w of game.wars) {
    if (w.over || w.ended) continue;
    const both = w.a.filter(id => w.b.includes(id));
    if (both.length) fail('no nation fights on both sides', `${w.name}: ${both.join(',')}`);
    for (const id of [...w.a, ...w.b]) if (!game.countries[id] || !game.countries[id].alive) fail('wars involve living nations', `${w.name}: ${id}`);
  }
  for (const b of game.blocs || []) for (const m of b.members) if (!game.countries[m] || !game.countries[m].alive) fail('blocs have living members', `${b.type}: ${m}`);
  for (const c of alive) {
    if (c.overlord != null && (c.overlord === c.id || !game.countries[c.overlord] || !game.countries[c.overlord].alive)) fail('overlords are other living nations', `${c.name} → ${c.overlord}`);
    for (const a of c.allies || []) if (a === c.id) fail('no nation allies itself', c.name);
  }

  // --- The world market's prices stay inside their clamp.
  for (const g of GOOD_KEYS) { const r = game.worldMarket.prices[g] / GOODS[g].base; if (!(r >= 0.24 && r <= 4.01)) fail('world prices stay in their band', `${g} ${r}`); }
  // --- Who holds which class (classmix.js): each class's shares are shares, and the classes sum, head for head,
  // to the province's mix of peoples and faiths (fitted each month after the month's moves; four passes of raking
  // fit classes that differ to within about a millionth).
  if (typeof classMixOf === 'function') for (const p of game.world.provinces) {
    if (!p.cm || !p.pops) continue;
    let tot = 0;
    for (const t of POP_KEYS) tot += p.pops[t] || 0;
    if (!(tot > 0)) continue;
    for (const [dim, key] of [['cult', 'cu'], ['rel', 'fa']]) {
      const tab = p.cm[key];
      if (!tab || !p[dim]) continue;
      for (const t in tab.s) { const r = tab.s[t]; if (r.some(x => !(x >= 0)) || !near(r.reduce((a, b) => a + b, 0), 1, 1e-9)) { fail('class mixes are shares', `${p.name} ${dim} ${t}: ${r.join(',')}`); break; } }
      const sum = {};
      for (const t of POP_KEYS) { const m = classMixOf(p, t, dim); for (const k in m) sum[k] = (sum[k] || 0) + m[k] * (p.pops[t] || 0) / tot; }
      for (const k in p[dim]) if (Math.abs((sum[k] || 0) - p[dim][k]) > 1e-4) { fail('classes sum to the province mix', `${p.name} ${dim} ${k}: ${(sum[k] || 0).toFixed(5)} vs ${p[dim][k].toFixed(5)}`); break; }
    }
  }
  return bad;
}
