'use strict';
// Technology travels along real ties (ROADMAP "Production methods and the era technology tree", step 6;
// "Technology as diffusion"). A nation learns what others already know only through things that cross
// the border: nothing here is a catch-up bonus for being behind.
//
//   Machines   the tools, appliances, chemicals, fertilizer and arms it buys from nations that know a
//              technology (the market's own flows, tradeflows.js): its fitters take them apart, its works
//              learn to keep them running. Each field of knowledge rides on its own goods; society and
//              statecraft ride on none.
//   Migrants   skilled workers who arrive from those nations (peoples.js counts them crossing the border).
//   Students   young people with secondary schooling sent to study at the universities of a nation that
//              knows more, paid for by the state (fees and keep go to the host's treasury), who come home
//              after four years knowing what their hosts knew.
//
// Each tie gives a share of "exposure" to every technology its source knows and we do not; know-how is
// banked toward that technology (c.research.learn), more where our own people can read and so take it in.
// When we research it the bank goes into the work; when the bank alone covers its cost, our works adopt
// it without our academy ever working on it. A nation that keeps a technology secret (stirrings.js) lets
// no machines carrying it abroad; its emigrants and its universities still teach it. Leaders gain
// nothing (no one knows their newest techniques before them), so the gap closes only as fast as the
// laggards trade, take in migrants and pay for students.
//
// c.research.learn { tech: points banked from abroad } · .from { tech: { 'm:id'|'p:id'|'s:id': points } }
// .origin { tech: { own: share of the cost from our own academy, by: [[source id, 'm'|'p'|'s', share]] } }
// .mig { source id: skilled workers arrived this year } · .migY (last year's) · .abroad [{ at, n, back }]
// .alumni { host id: { n, k: [techs the host knew when they came home] } } · .study (the player's toggle)
// ._in (not saved: this month's know-how by tie, for the Research tab)

const SPREAD = {
  YEARS: 16,             // years it takes to learn a technology from abroad alone, fully exposed and all literate
  E_MAX: 1.5,            // most exposure counted (machines, migrants and students together)
  W: { m: 1, p: 0.7, s: 0.6 }, // weight of each tie at full exposure
  ABSORB: [0.2, 0.8],    // share of the know-how taken in: base + literacy × this
  M_REF: 0.3,            // share of a field's machines and goods bought from knowing nations, for full exposure
  MIG_REF: 0.004,        // skilled arrivals a year from knowing nations, as a share of our workers, for full exposure
  STUDY_RATE: 2.5e-4,    // students sent a year per person with secondary schooling, at the usual education budget
  STUDY_EDU: 4,          // the education budget at which that many are sent (more spending, more scholarships)
  STUDY_YEARS: 4,        // years abroad
  STUDY_STAY: 0.15,      // share who stay abroad
  STUDY_COST: 2.5,       // a student's year abroad in the host's output per head (fees, keep, the passage)
  STUDY_REF: 0.06,       // alumni of a knowing nation's universities as a share of our graduates, for full exposure
  ALUMNI_FADE: 0.96,     // share of the alumni still working a year later
  STUDY_MONTH: 8,        // the academic year starts in September
  NEWS_SHARE: 0.25,      // a technology finished with at least this share learned abroad says where from
};
// Which goods carry which field of knowledge, and how much (machines are the main carrier).
const SPREAD_CARRY = {
  tools: { Industry: 1, Land: 0.5, Military: 0.2 },
  consumer: { Industry: 0.5 },
  chemicals: { Industry: 0.5, Land: 0.3 },
  fertilizer: { Land: 1 },
  arms: { Military: 1 },
  explosives: { Military: 0.5, Industry: 0.2 },
};
const SPREAD_TIES = { m: 'machines', p: 'migrants', s: 'students' };

function spreadState(c) {
  const R = ensureResearch(c);
  if (!R.learn) R.learn = {};
  if (!R.from) R.from = {};
  if (!R.origin) R.origin = {};
  if (!R.mig) R.mig = {};
  if (!R.abroad) R.abroad = [];
  if (!R.alumni) R.alumni = {};
  if (R.study == null) R.study = true;
  return R;
}

// peoples.js: skilled workers who crossed from one nation into another.
function spreadMigrants(game, toId, fromId, n) {
  if (!(n > 0) || toId === fromId || toId < 0 || fromId < 0) return;
  const c = game.countries[toId];
  if (!c || !c.research) return;
  const R = spreadState(c);
  R.mig[fromId] = (R.mig[fromId] || 0) + n;
}

// The month's machine trade: for each buyer, by seller and field, the share of what its works use of the
// field's carrier goods that came from that seller ({ buyer id: { field: { seller id: share } } }).
function spreadMachineShares(game) {
  const out = {}, F = game._flows && game._flows.map, W = game.worldMarket;
  if (!F || !W || !W.prices) return out;
  const gi = {};
  for (const g in SPREAD_CARRY) gi[GOOD_KEYS.indexOf(g)] = g;
  const use = {};
  for (const k in F) {
    const a = k.indexOf(':'), b = k.indexOf(':', a + 1);
    const g = gi[+k.slice(b + 1)];
    if (!g) continue;
    const from = +k.slice(0, a), to = +k.slice(a + 1, b), v = F[k][1];
    if (!(v > 0)) continue;
    const buyer = game.countries[to];
    if (!buyer || !buyer.alive || !buyer.econ || !buyer.econ.D) continue;
    if (!use[to]) {
      // What the buyer's works, people and state use of each field's goods (billions a month at world prices,
      // as the flows are).
      const u = {};
      for (const g2 in SPREAD_CARRY) {
        const val = (buyer.econ.D[g2] || 0) * W.prices[g2] / 1e6;
        for (const f in SPREAD_CARRY[g2]) u[f] = (u[f] || 0) + val * SPREAD_CARRY[g2][f];
      }
      use[to] = u;
    }
    const o = out[to] || (out[to] = {});
    for (const f in SPREAD_CARRY[g]) {
      if (!(use[to][f] > 0)) continue;
      const of = o[f] || (o[f] = {});
      of[from] = (of[from] || 0) + v * SPREAD_CARRY[g][f] / use[to][f];
    }
  }
  return out;
}

// A nation's own graduates and skilled workers (people), the base for the share of alumni and migrants.
function spreadBase(c) {
  const P = c.econ && c.econ.popType;
  return { workers: Math.max(1000, P ? (P.workers || 0) + (P.clerks || 0) : c.pop * 0.1), grads: Math.max(500, (c.uni || 0.01) * c.pop) };
}

// Exposure by tie to one technology: [[tie, source id, exposure]], before absorption.
function spreadExposure(game, c, tech, machines) {
  const R = c.research, T = TECHS[tech], base = spreadBase(c), ties = [];
  const field = machines && machines[T.cat];
  for (const o of game.countries) {
    if (!o.alive || o.id === c.id || !hasTech(o, tech)) continue;
    if (field && field[o.id] > 0 && !(typeof techSecret === 'function' && techSecret(game, o, tech))) ties.push(['m', o.id, Math.min(1, field[o.id] / SPREAD.M_REF) * SPREAD.W.m]);
    const mg = R.migY && R.migY[o.id];
    if (mg > 0) ties.push(['p', o.id, Math.min(1, mg / (base.workers * SPREAD.MIG_REF)) * SPREAD.W.p]);
    const al = R.alumni && R.alumni[o.id];
    if (al && al.n > 0 && al.k.includes(tech)) ties.push(['s', o.id, Math.min(1, al.n / (base.grads * SPREAD.STUDY_REF)) * SPREAD.W.s]);
  }
  return ties;
}

// The share of know-how from abroad our people take in: those who can read the manuals and the drawings.
function spreadAbsorb(c) {
  const lit = c.econ && c.econ.literacy != null ? c.econ.literacy : 0.3;
  return SPREAD.ABSORB[0] + SPREAD.ABSORB[1] * clamp(lit, 0, 1);
}

// Monthly, before the nations' research: know-how banked from every tie.
function tickTechSpread(game) {
  const machines = spreadMachineShares(game);
  const yearTurn = game.month % 12 === 0, studyTurn = game.month % 12 === SPREAD.STUDY_MONTH;
  for (const c of game.countries) {
    if (!c.alive || !c.research) continue;
    const R = spreadState(c);
    if (yearTurn) {
      R.migY = R.mig; R.mig = {};
      for (const id in R.alumni) {
        const a = R.alumni[id];
        a.n *= SPREAD.ALUMNI_FADE;
        if (a.n < 1 || !game.countries[id] || !game.countries[id].alive) delete R.alumni[id];
      }
    }
    spreadStudents(game, c, studyTurn);
    const absorb = spreadAbsorb(c), _in = { pts: 0, by: {} };
    for (const id of TECH_KEYS) {
      if (R.done.includes(id) || !techAvailable(c, id)) continue;
      const ties = spreadExposure(game, c, id, machines[c.id]);
      if (!ties.length) continue;
      let e = 0;
      for (const t of ties) e += t[2];
      if (!(e > 0)) continue;
      const pts = TECHS[id].cost * perYear(1 / SPREAD.YEARS) * absorb * Math.min(SPREAD.E_MAX, e);
      R.learn[id] = (R.learn[id] || 0) + pts;
      const fr = R.from[id] || (R.from[id] = {});
      for (const t of ties) {
        const k = t[0] + ':' + t[1], v = pts * t[2] / e;
        fr[k] = (fr[k] || 0) + v;
        if (id === R.current) { _in.pts += v; _in.by[k] = (_in.by[k] || 0) + v; }
      }
    }
    R._in = _in;
    // Our works adopt a technology the know-how from abroad has fully taught them, unless our academy is on it.
    for (const id of TECH_KEYS) {
      if (id === R.current || !(R.learn[id] >= TECHS[id].cost) || R.done.includes(id) || !techAvailable(c, id)) continue;
      spreadAdopt(game, c, id);
    }
  }
}

// The academy researching a technology takes up what was banked toward it (tech.js, monthly).
function spreadIntoResearch(c) {
  const R = c.research, id = R && R.current;
  if (!id || !R.learn || !(R.learn[id] > 0)) return;
  R.progress += R.learn[id];
  R.learn[id] = 0;
}

// Where a technology came from, once known: our academy's share and the ties abroad, largest first.
function spreadOrigin(c, id) {
  const R = c.research, fr = (R.from && R.from[id]) || {}, cost = TECHS[id].cost;
  const by = Object.keys(fr).map(k => [+k.slice(2), k[0], fr[k] / cost]).filter(x => x[2] > 0.01).sort((a, b) => b[2] - a[2]);
  let abroad = 0;
  for (const x of by) abroad += x[2];
  abroad = Math.min(1, abroad);
  if (abroad > 0) {
    // Shares of the cost, scaled so that ties abroad and our own academy add up to the whole.
    const s = by.reduce((t, x) => t + x[2], 0);
    for (const x of by) x[2] = Math.round(x[2] / s * abroad * 1000) / 1000;
  }
  return { own: Math.round((1 - abroad) * 1000) / 1000, by: by.slice(0, 4) };
}
function spreadClose(c, id) {
  const R = c.research;
  if (!R.origin) R.origin = {};
  R.origin[id] = spreadOrigin(c, id);
  if (R.learn) delete R.learn[id];
  if (R.from) delete R.from[id];
}
// A short phrase for where most of a technology came from: "the machines we buy from Varena".
function spreadPhrase(game, src) {
  const o = game.countries[src[0]], n = o ? o.name : 'abroad';
  return src[1] === 'm' ? `the machines we buy from ${n}` : src[1] === 'p' ? `skilled workers from ${n}` : `students home from ${n}`;
}
// The two largest ties, the nations of one kind of tie named together: "students home from Varena and Ostra".
function spreadFromText(game, c, id) {
  const O = c.research && c.research.origin && c.research.origin[id];
  if (!O || !O.by.length || O.own > 1 - SPREAD.NEWS_SHARE) return '';
  const top = O.by.slice(0, 2), kinds = [];
  for (const x of top) { const k = kinds.find(y => y[1] === x[1]); if (k) k.push(x[0]); else kinds.push([x[0], x[1]]); }
  const and = ids => ids.map(i => game.countries[i] ? game.countries[i].name : 'abroad').join(' and ');
  return kinds.map(k => { const ids = [k[0]].concat(k.slice(2)); return spreadPhrase(game, [0, k[1]]).replace(/ from .*$/, ' from ' + and(ids)); }).join(' and ');
}

// tech.js, when our academy finishes a technology: record where it came from.
function spreadResearched(game, c, id) { spreadClose(c, id); }

function spreadAdopt(game, c, id) {
  const R = c.research, T = TECHS[id];
  R.done.push(id);
  if (R.queue) R.queue = R.queue.filter(x => x !== id);
  spreadClose(c, id);
  const from = spreadFromText(game, c, id) || 'abroad';
  logNews(game, `${c.name} adopts ${T.name}, learned from ${from.replace(/\bwe buy\b/, 'it buys')}.`, 'tech', [c.id]);
  if (isPlayer(game, c)) toastPlayer(game, `Our works have learned ${T.name} from ${from}, without our academy working on it. ${T.desc}`, 'good');
}

// Students: each September the state sends a year's scholars to the universities of the nation that knows the
// most we do not, and pays their fees and keep there; those who went four years ago come home.
function spreadHost(game, c) {
  const R = c.research;
  let best = null, bv = 0;
  for (const o of game.countries) {
    if (!o.alive || o.id === c.id || !o.research || atWarWith(game, c.id, o.id) || relation(game, c.id, o.id) < -20) continue;
    let k = 0;
    for (const id of o.research.done) if (!R.done.includes(id)) k++;
    if (!k || (o.uni || 0) <= (c.uni || 0) * 0.8) continue;
    const v = k * (1 + (o.uni || 0) * 10) * (1 + Math.max(0, relation(game, c.id, o.id)) / 100);
    if (v > bv) { bv = v; best = o; }
  }
  return best;
}
function spreadStudyCost(host) { return SPREAD.STUDY_COST * apGdp(host) / Math.max(1, host.pop); } // billions a student-year, host money
function spreadStudents(game, c, studyTurn) {
  const R = c.research;
  // Those whose four years are up come home, knowing what their hosts know.
  for (let i = R.abroad.length - 1; i >= 0; i--) {
    const s = R.abroad[i];
    if (game.month < s.back) continue;
    R.abroad.splice(i, 1);
    const h = game.countries[s.at];
    if (!h || !h.alive || !h.research) continue;
    const back = s.n * (1 - SPREAD.STUDY_STAY);
    const a = R.alumni[s.at] || (R.alumni[s.at] = { n: 0, k: [] });
    a.n += back;
    for (const id of h.research.done) if (!a.k.includes(id)) a.k.push(id);
  }
  if (!studyTurn) return;
  // Fees and keep for every student abroad this year, to their hosts' treasuries.
  for (const s of R.abroad) {
    const h = game.countries[s.at];
    if (!h || !h.alive || atWarWith(game, c.id, h.id)) continue;
    apTransfer(game, c, h, s.n * spreadStudyCost(h) / apPl(h) * apPl(c));
  }
  if (isPlayer(game, c) && !R.study) return;
  if (c.treasury < 0 && c.debt && c.debt.crisis > 0) return;
  const h = spreadHost(game, c);
  if (!h) return;
  const edu = clamp((c.policy.education || 0) / SPREAD.STUDY_EDU, 0, 2);
  const n = Math.round(c.pop * (c.sec || 0) * SPREAD.STUDY_RATE * edu);
  if (n < 10) return;
  R.abroad.push({ at: h.id, n, back: game.month + SPREAD.STUDY_YEARS * RHYTHM.YEAR });
  apTransfer(game, c, h, n * spreadStudyCost(h) / apPl(h) * apPl(c));
}

// For the Research tab: the ties bringing know-how now, largest first.
function spreadTies(game, c) {
  const R = c.research;
  const base = spreadBase(c);
  const students = {};
  for (const s of R.abroad || []) students[s.at] = (students[s.at] || 0) + s.n;
  const alumni = Object.keys(R.alumni || {}).map(id => ({ id: +id, n: R.alumni[id].n, share: R.alumni[id].n / base.grads })).sort((a, b) => b.n - a.n);
  const mig = Object.keys(R.migY || {}).map(id => ({ id: +id, n: R.migY[id] })).filter(x => x.n >= 1).sort((a, b) => b.n - a.n);
  const mach = spreadMachineShares(game)[c.id] || {};
  return { students, alumni, mig, mach, base };
}

// The player's toggle: send scholarship students abroad or not.
function setStudyAbroad(game, on) {
  const c = game && game.countries[game.player];
  if (!c) return false;
  const R = spreadState(c);
  R.study = on == null ? !R.study : !!on;
  return R.study;
}
