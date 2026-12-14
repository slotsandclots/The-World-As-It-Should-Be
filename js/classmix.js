'use strict';
// Who holds which class (ROADMAP "People with lives of their own", step 1): class crossed with people and faith.
//
// Each province keeps, for each class (POP_TYPES, p.pops), its own mix of peoples and of faiths, where before
// the province had one mix for everyone (p.cult, p.rel, peoples.js). To keep the cost bounded only the largest
// few peoples (CLASS_MIX.CULTS) and faiths (CLASS_MIX.FAITHS) of the province are named in each class; the rest
// are "others", spread like the province's own remainder. A province of one people and one faith keeps no
// table at all: every class there holds the province's mix.
//
//   p.cm = { cu: table, fa: table, n: { clerks, officials } }   (n: the desk classes' heads at the last fitting)
//   table = { k: [id, ...], s: { class: [share of each named one ..., share of the others] } }
//
// The province's mix stays the sum of its classes: every system that moves people (migration, removal,
// refugees, settlers, assimilation, conversion) still writes p.cult and p.rel, and once a month (tickClassMix)
// the classes are fitted to those totals by raking (iterative proportional fitting): each named people's
// heads across the classes are scaled to the province's, then each class's shares to one, a few times over.
// Raking keeps what sets one class apart from another (the odds of a people being in one class rather than
// another) and takes the totals from the province, so a class whose mix the month has moved keeps its
// difference while the province's peoples come and go around it.
//
// What sets the classes apart (the readers, one at a time). The first: who gets the clerks' and officials'
// desks. Under a citizenship law that bars minorities from office (and in a colony, citizenshipIn), the barred
// among the clerks and officials hold no desk (deskBarred, read by the month's production and the officials'
// posts, in place of one exclusion figure for the whole province). Like the jobless of any trade they leave it
// over the years (JOBLESS.SKILL_MONTHS); careers end; the class grows or shrinks with the month's hiring and
// laying off. The desks that open go to the people the law lets in, drawn from the working classes as they
// stand. So discrimination changes who holds which jobs: the desks become the ruling people's, and the
// minorities pushed out of them are found, after the fitting, on the land and the work sites.
//
// classMixOf(p, t, 'cult' | 'rel') reads one class's mix for any other code (the families, households.js).

const CLASS_MIX = {
  CULTS: 4,         // peoples named in each class's mix; the rest are "others"
  FAITHS: 3,        // faiths named in each class's mix
  RAKE: 4,          // passes of fitting the classes to the province's totals, each month
  DIGITS: 1e5,      // shares in a save are kept to five places
  DESKS: ['clerks', 'officials'], // the classes whose desks a citizenship law can close
  CAREER_YEARS: 30, // a desk falls vacant when a career ends, after about this long on average
  POOL: ['peasants', 'laborers', 'workers'], // whom new clerks and officials are drawn from
  POOL_RATE: 0.02,  // at most this share of those among them whom the law lets in take a desk in a month
};

const CLASS_MIX_DIMS = { cult: 'cu', rel: 'fa' };

// The named ones of a province's mix: its largest few, by share.
function classMixKeys(shares, K) {
  return Object.keys(shares || {}).map(Number).sort((a, b) => (shares[b] - shares[a]) || (a - b)).slice(0, K);
}

// The province's share held by the peoples (or faiths) a table does not name.
function classMixRest(shares, keys) {
  let r = 1;
  for (const k of keys) r -= shares[k] || 0;
  return Math.max(0, r);
}

// One class's row of a table as { id: share }, with the others spread like the province's remainder.
function classMixRow(table, row, shares) {
  const out = {};
  const n = table.k.length, rest = classMixRest(shares, table.k), oth = row[n] || 0;
  for (let i = 0; i < n; i++) if (row[i] > 0) out[table.k[i]] = row[i];
  if (oth > 0 && rest > 0) {
    for (const k in shares) {
      if (table.k.includes(+k)) continue;
      out[k] = (out[k] || 0) + oth * shares[k] / rest;
    }
  }
  return out;
}

// One class's mix of peoples (dim 'cult') or faiths (dim 'rel') in a province, as { id: share }. Where the
// province keeps no table, or none for the class, it is the province's own mix (the object itself: read it,
// do not change it).
function classMixOf(p, t, dim) {
  const key = dim === 'rel' ? 'rel' : 'cult', shares = p && p[key];
  const tab = p && p.cm && p.cm[CLASS_MIX_DIMS[key]];
  const row = tab && tab.s[t];
  return row ? classMixRow(tab, row, shares || {}) : shares || {};
}

// A table's row for a class, from the province's mix over its named ones and the others.
function classMixFresh(shares, keys) {
  const r = keys.map(k => shares[k] || 0);
  r.push(classMixRest(shares, keys));
  return r;
}

// Bring a table into line with the province's mix: made where the province has more than one people (or
// faith), dropped where it has one, renamed when its largest few change (a class's share of a people who leave
// the named few joins its others; a people who enter them take their share of each class's others).
function classMixTable(tab, shares, K) {
  const keys = classMixKeys(shares, K);
  if (keys.length <= 1) return undefined;
  if (!tab) {
    const s = {};
    for (const t of POP_KEYS) s[t] = classMixFresh(shares, keys);
    return { k: keys, s };
  }
  for (const t of POP_KEYS) if (!tab.s[t]) tab.s[t] = classMixFresh(shares, tab.k);
  if (keys.length === tab.k.length && keys.every((k, i) => k === tab.k[i])) return tab;
  const same = keys.length === tab.k.length && keys.every(k => tab.k.includes(k));
  if (same) {
    // The same peoples in another order: the rows follow.
    for (const t in tab.s) { const row = tab.s[t]; tab.s[t] = keys.map(k => row[tab.k.indexOf(k)]).concat([row[tab.k.length] || 0]); }
    tab.k = keys;
    return tab;
  }
  // The others as they were, before the renaming: the province's share of those the old table did not name.
  // A people that joins the named few takes its province share of each class's others; one that leaves them
  // goes into the others (raking puts the totals right afterwards).
  const oldRest = classMixRest(shares, tab.k);
  for (const t in tab.s) {
    const row = tab.s[t], o = {};
    for (let i = 0; i < tab.k.length; i++) o[tab.k[i]] = row[i];
    const oth = row[tab.k.length] || 0;
    const r = keys.map(k => o[k] != null ? o[k] : oldRest > 0 ? oth * (shares[k] || 0) / oldRest : (shares[k] || 0));
    let named = 0;
    for (const x of r) named += x;
    r.push(Math.max(0, (named < 1 ? 1 - named : 0)));
    tab.s[t] = r;
  }
  tab.k = keys;
  return tab;
}

// Fit a table's classes to the province's totals (iterative proportional fitting). pops: the class heads.
function classMixRake(tab, shares, pops) {
  const n = tab.k.length + 1;
  const target = classMixFresh(shares, tab.k);
  let total = 0;
  for (const t of POP_KEYS) total += Math.max(0, pops[t] || 0);
  if (!(total > 0)) return;
  const col = new Array(n);
  for (let pass = 0; pass < CLASS_MIX.RAKE; pass++) {
    col.fill(0);
    for (const t of POP_KEYS) {
      const w = Math.max(0, pops[t] || 0) / total, row = tab.s[t];
      for (let j = 0; j < n; j++) col[j] += w * row[j];
    }
    for (const t in tab.s) {
      const row = tab.s[t];
      let sum = 0;
      for (let j = 0; j < n; j++) {
        // A people the province has that no class holds yet (a column emptied by rounding) is given to every class at its share.
        row[j] = col[j] > 1e-12 ? row[j] * target[j] / col[j] : target[j];
        sum += row[j];
      }
      if (sum > 0) for (let j = 0; j < n; j++) row[j] /= sum;
      // A class held only by peoples the province no longer has: it takes the province's mix.
      else for (let j = 0; j < n; j++) row[j] = target[j];
    }
  }
}

// The share of each column of the culture table (the named peoples, then the others) barred from the desks:
// none of the nation's own people, the law's exclusion of every other. The others hold the nation's people
// only where it is not among the named few.
function classMixBar(tab, p, c, ex) {
  const bar = tab.k.map(k => k === c.culture ? 0 : ex);
  const rest = classMixRest(p.cult, tab.k);
  const mineOut = !tab.k.includes(c.culture) && rest > 0 ? clamp(((p.cult && p.cult[c.culture]) || 0) / rest, 0, 1) : 0;
  bar.push(ex * (1 - mineOut));
  return bar;
}

// The share of a class's heads in a province that the citizenship law bars from its desks (clerks and
// officials; nobody in the other classes): those of its people who are not the nation's own, as far as the law
// shuts them out. Read by the month's production (economy.js, the clerks' and officials' fill) and the
// officials at their posts (stateservices.js). c: the nation that holds the province.
function deskBarred(c, p, t) {
  if (!c || !p.cult || (t !== 'clerks' && t !== 'officials') || typeof citizenshipIn !== 'function') return 0;
  const ex = citizenshipIn(c, p).exclude;
  if (!(ex > 0)) return 0;
  const tab = p.cm && p.cm.cu, row = tab && tab.s[t];
  if (!row) return clamp((1 - (p.cult[c.culture] || 0)) * ex, 0, 1);
  const bar = classMixBar(tab, p, c, ex);
  let b = 0;
  for (let j = 0; j < bar.length; j++) b += (row[j] || 0) * bar[j];
  return clamp(b, 0, 1);
}

// Who gets the desks this month, in a province of more than one people. Only each desk class's mix changes
// here: how many clerks and officials there are is the economy's (hiring and laying off, economy.js).
function classMixDesks(p, c, tab) {
  const n = tab.k.length + 1;
  const ex = typeof citizenshipIn === 'function' ? citizenshipIn(c, p).exclude : 0;
  const bar = classMixBar(tab, p, c, ex);
  // The candidates: the working classes, by heads, as far as the law lets each people in.
  const cand = new Array(n).fill(0);
  let pool = 0;
  for (const s of CLASS_MIX.POOL) {
    const h = Math.max(0, p.pops[s] || 0), row = tab.s[s];
    for (let j = 0; j < n; j++) { const v = h * row[j] * (1 - bar[j]); cand[j] += v; pool += v; }
  }
  const career = smooth(monthlyOf(1 / CLASS_MIX.CAREER_YEARS)), quit = smooth(1 / JOBLESS.SKILL_MONTHS);
  const prev = p.cm.n || {}, now = {};
  for (const t of CLASS_MIX.DESKS) {
    const N = Math.max(0, p.pops[t] || 0), row = tab.s[t];
    now[t] = N;
    if (!(N >= 1) || !row) continue;
    const was = prev[t] > 0 ? prev[t] : N;
    // Last month's heads by people. Leaving: careers that end, and the barred, who hold no desk, giving up the trade.
    const H = row.map(x => x * was);
    const out = H.map((h, j) => h * Math.min(1, career + bar[j] * quit));
    // A class that shrank let go of the barred still in it first (they are its jobless), then of anyone.
    const shrink = Math.max(0, was - N);
    if (shrink > 0) {
      const stay = H.map((h, j) => h - out[j]);
      const bs = stay.map((s, j) => s * bar[j]);
      const B = bs.reduce((a, b) => a + b, 0), a = Math.min(shrink, B);
      if (B > 0) for (let j = 0; j < n; j++) { out[j] += bs[j] * a / B; stay[j] -= bs[j] * a / B; }
      const S = stay.reduce((x, y) => x + y, 0), rest = shrink - a;
      if (rest > 0 && S > 0) for (let j = 0; j < n; j++) out[j] += stay[j] * Math.min(1, rest / S);
    }
    let gone = 0, kept = 0;
    for (let j = 0; j < n; j++) { gone += out[j]; kept += H[j] - out[j]; }
    // The desks to fill: the month's heads less those who stay. Those the law lets in take them, as far as there
    // are any among the working classes; the rest stay with those who would have left (or, for new desks, the
    // class as it stands).
    const open = Math.max(0, N - kept);
    const fill = pool > 0 ? Math.min(open, pool * smooth(CLASS_MIX.POOL_RATE)) : 0;
    let short = open - fill;
    const heads = new Array(n);
    const back = gone > 0 ? Math.min(1, short / gone) : 0;
    short -= back * gone;
    let sum = 0;
    for (let j = 0; j < n; j++) {
      heads[j] = Math.max(0, H[j] - out[j] + out[j] * back + (pool > 0 ? fill * cand[j] / pool : 0) + Math.max(0, short) * row[j]);
      sum += heads[j];
    }
    if (sum > 0) for (let j = 0; j < n; j++) row[j] = heads[j] / sum;
  }
  p.cm.n = now;
}

// Once a month, after the month's moves: every province's classes fitted to its mix of peoples and faiths, and
// the desks given out first where the province holds more than one people.
function tickClassMix(game) {
  for (const p of game.world.provinces) {
    if (!p.pops || !p.cult) continue;
    const cm = p.cm || {};
    cm.cu = classMixTable(cm.cu, p.cult, CLASS_MIX.CULTS);
    cm.fa = p.rel ? classMixTable(cm.fa, p.rel, CLASS_MIX.FAITHS) : undefined;
    if (!cm.cu && !cm.fa) { if (p.cm) delete p.cm; continue; }
    if (!cm.cu) delete cm.cu;
    if (!cm.fa) delete cm.fa;
    p.cm = cm;
    if (cm.cu && p.owner >= 0 && game.countries[p.owner]) classMixDesks(p, game.countries[p.owner], cm.cu);
    else if (cm.n) delete cm.n;
    if (cm.cu) classMixRake(cm.cu, p.cult, p.pops);
    if (cm.fa) classMixRake(cm.fa, p.rel, p.pops);
  }
}

// ------------------------------------------------------------------ saves

// A province's tables for a save: shares to five places.
function classMixForSave(p, exact) {
  const cm = p.cm;
  if (!cm) return undefined;
  // An exact save (copyGame) keeps every share as it is, so the copy goes on as the game itself.
  const r = exact ? (x => x) : (x => Math.round(x * CLASS_MIX.DIGITS) / CLASS_MIX.DIGITS);
  const tab = T => {
    if (!T) return undefined;
    const s = {};
    for (const t in T.s) s[t] = T.s[t].map(r);
    return { k: T.k.slice(), s };
  };
  const o = { cu: tab(cm.cu), fa: tab(cm.fa) };
  if (cm.n) { o.n = {}; for (const t in cm.n) o.n[t] = exact ? cm.n[t] : Math.round(cm.n[t] * 10) / 10; }
  if (exact) o.ex = 1;
  return o;
}

// A saved province's tables back; a save from before them has none, and its first month makes them from the
// province's mix.
function classMixFromSave(p, e) {
  if (e && (e.cu || e.fa)) {
    // Shares rounded to five places no longer sum to one: each row is made whole again (an exact save's are as they were).
    if (e.ex) delete e.ex;
    else for (const T of [e.cu, e.fa]) if (T && T.s) for (const t in T.s) {
      const row = T.s[t].map(x => x > 0 ? x : 0);
      const sum = row.reduce((a, b) => a + b, 0);
      T.s[t] = sum > 0 ? row.map(x => x / sum) : row;
    }
    p.cm = e;
  } else delete p.cm;
}

// ------------------------------------------------------------------ for the screens

// A nation's peoples (dim 'cult') or faiths (dim 'rel') in one class, as [[id, share], ...] largest first.
function nationClassMix(game, c, t, dim) {
  const tot = {};
  let N = 0;
  for (const p of game.world.provinces) {
    if (p.owner !== c.id || !p.pops) continue;
    const n = p.pops[t] || 0;
    if (!(n > 0)) continue;
    const mix = classMixOf(p, t, dim);
    for (const k in mix) tot[k] = (tot[k] || 0) + mix[k] * n;
    N += n;
  }
  return Object.entries(tot).map(([k, v]) => [+k, N > 0 ? v / N : 0]).sort((a, b) => b[1] - a[1]);
}

// The share of a class across a nation who are not of its own people, against the share of all its people.
function classMinorityShare(game, c, t) {
  const mix = nationClassMix(game, c, t, 'cult');
  if (!mix.length) return null;
  const own = mix.find(([k]) => k === c.culture);
  return 1 - (own ? own[1] : 0);
}
