// Events audit (ROADMAP, Foundations, "Events audit"): what does each event option really change?
//
// Each option of each event is played on a copy of a real game, as the player would choose it
// (resolveEvent), and the nation is compared before and after. An option is:
//   real   it changes something in the simulation itself: a policy, a law, a person, a party,
//          the government, relations, the economy, the pops and their provinces (homes, businesses,
//          savings), a story's state (the memory of defeat)
//   chain  it changes no real quantity, but schedules a follow-up or sets a story flag
//   flat   it only moves the flat numbers: interest-group loyalty, approval, legitimacy, unrest,
//          stability, freedom, corruption, ideology, political capital, the treasury, or a timed
//          modifier (addMod)
// The roadmap's rule: an option should change real things, and keep a quick number only where a
// choice needs one (political capital, the treasury). Every event also declares its kind (see
// EVENT_KINDS in events.js): an expression of the simulation, a substitute for it, or an outside shock.
//
//   node tools/events-audit.js            the table and the share of real options
//   node tools/events-audit.js --json     the same as JSON (the test reads it)
const { loadGame } = require('./load');

// Some options have uncertain outcomes (a cover-up may unravel, a plotter may strike), and
// which nation can face an event depends on the world, so each option is played in a few
// worlds and counts as real if it changes something real in any of them.
const WORLDS = ['events-audit-1', 'events-audit-2', 'events-audit-3'];

function audit() {
  const per = WORLDS.map(auditWorld);
  return per[0].map((r, i) => {
    const all = per.map(p => p[i]);
    return Object.assign({}, r, {
      condHeld: all.some(x => x.condHeld), staged: all.every(x => !x.condHeld || x.staged),
      opts: r.opts.map((o, j) => {
        // Worlds where the option is not on offer (its own condition fails) do not count.
        const offered = all.map(x => x.opts[j]).filter(x => !x.na), os = offered.length ? offered : all.map(x => x.opts[j]);
        const real = [...new Set(os.flatMap(x => x.real))], flat = [...new Set(os.flatMap(x => x.flat))];
        const kind = real.length ? 'real' : os.some(x => x.kind === 'chain') ? 'chain' : 'flat';
        // Errors count only where the event could really fire (its condition held there).
        const live = all.map(x => (x.condHeld ? x.opts[j] : null)).filter(x => x && !x.na);
        return { label: o.label, kind, real, flat, error: live.map(x => x.error).find(Boolean) || null };
      }),
    });
  });
}

function auditWorld(seed) {
  const { ctx, run } = loadGame();
  ctx.structuredClone = structuredClone;
  return run(`(() => {
    const FLAT = new Set(['factions', 'approval', 'legitimacy', 'unrest', 'stability', 'freedom', 'corruption', 'pc', 'treasury', 'ideo', 'mods', 'relations']);
    const base = createGame(${JSON.stringify(seed)}, { size: 'small', countries: 12 });
    setPlayer(base, 0);
    for (let m = 0; m < 36; m++) { tick(base); base.pending.length = 0; }
    const saved = serializeGame(base);
    const snap = deserializeGame(saved); snap.pending.length = 0;
    const snapRng = snap.rng, snapRngState = snapRng.getState();
    const fresh = () => {
      snap.rng = null;
      const g = structuredClone(snap);
      snap.rng = snapRng;
      g.rng = makeRng(0); g.rng.setState(snapRngState);
      return g;
    };
    // Plain JSON of a value, skipping caches (keys starting with "_") and functions.
    const plain = v => JSON.stringify(v, (k, x) => (k && k[0] === '_') || typeof x === 'function' ? undefined : x);
    const diffKeys = (a, b) => {
      const out = [];
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (k[0] !== '_' && plain(a[k]) !== plain(b[k])) out.push(k);
      return out;
    };
    // A context for events that are only ever triggered by another (they have no setup of their own).
    const genericCtx = (g, c) => {
      const ns = getNeighbors(g, c.id), opp = free(c) ? strongestOpposition(c) : null;
      const other = ns.length ? ns[0] : g.countries.find(o => o.alive && o.id !== c.id).id;
      const min = POST_KEYS.map(p => c.cabinet[p]).find(Boolean);
      return { other, min: min && min.id, gen: c.generals && c.generals[0] && c.generals[0].id, dis: c.dissidents && c.dissidents[0] && c.dissidents[0].id, party: opp && opp.id };
    };
    // Rare constitutional moments seldom happen in a 3-year-old world, so their answers could not be
    // seen to change anything. Where no nation meets the condition, the audit stages it on one that
    // could (an emergency declared, a long-serving leader, a collapsing approval, an old monarch, a
    // demagogue elected), and plays the answers from there.
    const STAGE = {
      exception: (g, c) => { c.emergency = true; },
      termLimit: (g, c) => { c.leader.since = g.month - 100; },
      impeachment: (g, c) => { c.approval = 25; c.legitimacy = 50; },
      succession: (g, c) => { c.leader.age = 70; },
      enablingAct: (g, c) => { c.leader.demagogue = true; },
      breadShortage: (g, c) => { c.econ.prices.grain = GOODS.grain.base * 1.4; },
      // The story breaks: denying it turns the independent papers against us, shutting them halves their
      // readers. A 3-year-old world may have no independent paper, or only free states that cannot shut one
      // without an emergency, so the audit gives the nation a paper (as tickPress, arena.js, founds them) and,
      // in a free state, the emergency that lets it close one.
      scandalBreaks: (g, c) => {
        if (!pressStrength(c)) return;
        c.barons = c.barons || [];
        if (!c.barons.some(b => b.attitude < 0.3)) { const b = makeBaron(g, c); b.attitude = 0; c.barons.push(b); }
        if (free(c)) c.emergency = true;
      },
      languageSchools: (g, c) => {
        const ps = provincesOf(g, c.id).filter(p => p.id !== c.capital), o = g.countries.find(x => x.id !== c.id && x.culture != null && x.culture !== c.culture);
        if (ps.length && o) ps[0].culture = o.culture;
      },
      // Contraband freighter needs an active external war between two other nations; whether one is under way on
      // month 36 of a 3-year-old world depends on its history, so stage one as armsPlea and mediation do.
      contrabandShip: (g, c) => { stageWar(g, c, false); },
    };
    // The world's approaches (approaches.js) come from a nation in need: one at war, one that fears a
    // neighbor, one in famine, one strong enough to demand tribute. A 3-year-old world seldom has the
    // asker the event needs, so the audit stages it: it starts the war, or names the asker and the
    // threat, and plays the answers with that context.
    const otherNations = (g, c) => g.countries.filter(o => o.alive && o.id !== c.id && !atWarWith(g, o.id, c.id) && !isAtWar(g, o.id));
    const stageWar = (g, c, tired) => {
      if (isAtWar(g, c.id)) return null;
      const os = otherNations(g, c);
      if (os.length < 2) return null;
      const w = declareWar(g, os[0].id, os[1].id);
      if (!w) return null;
      if (tired) { w.start = g.month - 12; w.exA = 80; w.exB = 80; }
      return { from: os[0].id, enemy: os[1].id, war: w.id };
    };
    const STAGE_CTX = {
      armsPlea: (g, c) => stageWar(g, c, false),
      mediation: (g, c) => stageWar(g, c, true),
      // A war between two other nations, for a freighter carrying one side's shells to put into our port: whether
      // one is going in a 3-year-old world is chance, so the audit starts it where none is.
      contrabandShip: (g, c) => { const x = stageWar(g, c, false); return x ? { buyer: x.from, foe: x.enemy } : null; },
      commonThreat: (g, c) => { const os = otherNations(g, c).filter(o => !c.allies.includes(o.id)); return os.length >= 2 ? { from: os[0].id, threat: os[1].id } : null; },
      // A neighbor in real famine (famine.js): a province of theirs, with peasants and laborers to feed, starving,
      // so the relief's path (the money reaching the hungry's savings there) is exercised, not only the goodwill.
      famineAid: (g, c) => {
        for (const F of otherNations(g, c)) {
          const p = provincesOf(g, F.id).find(q => q.pops && (q.pops.peasants || 0) + (q.pops.laborers || 0) >= 1);
          if (!p) continue;
          p.hunger = Math.max(p.hunger || 0, FAMINE.AT);
          p.famine = { since: g.month, cause: 'drought', dead: 0 };
          return { from: F.id };
        }
        return null;
      },
      // A neighbor with a claim on a province of ours (peoples.js): whether one exists in a 3-year-old world
      // depends on its history, so the audit lays the claim, and the answers act on a real province.
      borderClaim: (g, c) => {
        const p = provincesOf(g, c.id).find(q => q.id !== c.capital && q.pops);
        const F = p && otherNations(g, c).find(o => !o.allies.includes(c.id));
        if (!F) return null;
        F.claims = F.claims || [];
        if (!F.claims.includes(p.id)) F.claims.push(p.id);
        return { from: F.id, prov: p.id };
      },
      tributeDemand: (g, c) => { const os = otherNations(g, c); return os.length ? { from: os[0].id } : null; },
      // An offer of marriage (matches.js): the two nations made monarchies, a son and a daughter of their houses
      // of age, and the other's envoy waiting for our answer.
      royalMatch: (g, c) => {
        const F = otherNations(g, c)[0];
        if (!F) return null;
        for (const X of [c, F]) if (X.gov !== 'absMonarchy') changeGovernment(g, X, 'absMonarchy', 'coup');
        ensureHouses(g); for (const X of [c, F]) syncNation(g, X);
        setRel(g, c.id, F.id, 50);
        const kid = (X, female, age) => { const h = royalHouseOf(g, X), R = personOfChar(g, X.leader), s = kinPerson(g, R.spouse) || makeSpouse(g, R, R.born); return birth(g, h, R.female ? s : R, R.female ? R : s, g.month - age * RHYTHM.YEAR, female); };
        const M = proposeMatchFor(g, F, c, kid(F, false, 23), kid(c, true, 21));
        return { from: F.id, match: M.id };
      },
      // A friend with no treaty with us yet: whether one is friendly enough after three years depends on the
      // world's history, so the audit names one, and the answers act on the two nations' trade.
      tradeTreaty: (g, c) => { const F = otherNations(g, c).find(o => !c.trade.includes(o.id) && o.trade.length < 6); return F ? { from: F.id } : null; },
      // A nation researching what we already know asks for our know-how.
      knowHow: (g, c) => {
        const tech = c.research && c.research.done && c.research.done[0];
        const F = tech && otherNations(g, c).find(o => o.research && !o.research.done.includes(tech));
        if (!F) return null;
        F.research.current = tech;
        return { from: F.id, tech };
      },
      // A breakthrough of ours (stirrings.js) that a nation abroad is working on, so selling licenses has a buyer:
      // whether one is researching just that technology in a 3-year-old world depends on its history.
      techMastered: (g, c) => {
        const done = c.research && c.research.done, tech = done && done[done.length - 1];
        const F = tech && otherNations(g, c).find(o => o.research && !o.research.done.includes(tech) && relation(g, c.id, o.id) >= -10);
        if (!F) return null;
        F.research.current = tech;
        return { tech };
      },
    };
    // Events with no condition of their own whose answers act only where something exists (an independent
    // paper to turn or shut): a nation counts as fitting only where it does; otherwise it is staged.
    const FIT = {
      scandalBreaks: (g, c) => (c.barons || []).some(b => b.attitude < 0.3) && (!free(c) || !!c.emergency),
    };
    const holds = (g, c, ev, extra) => { try { return (!ev.cond || !!ev.cond(g, c, Object.assign(genericCtx(g, c), extra || {}))) && (!FIT[ev.id] || !!FIT[ev.id](g, c)); } catch (e) { return false; } };
    // A nation the event could fire for (its condition holds), with its context; otherwise one where it
    // can be staged; otherwise the first nation.
    const pick = (g, ev) => {
      const alive = g.countries.filter(c => c.alive);
      for (const c of alive) {
        g.player = c.id;
        if (holds(g, c, ev)) return { c, cond: true };
      }
      if (STAGE_CTX[ev.id]) for (const c0 of alive) {
        const t = fresh(), c = t.countries[c0.id]; t.player = c.id;
        let x = null;
        try { x = STAGE_CTX[ev.id](t, c); } catch (e) { continue; }
        if (x && holds(t, c, ev, x)) return { c: c0, cond: true, staged: true };
      }
      if (STAGE[ev.id]) for (const c0 of alive) {
        const t = fresh(), c = t.countries[c0.id]; t.player = c.id;
        try { STAGE[ev.id](t, c); } catch (e) { continue; } // a nation the staging cannot fit (no leader, say) is skipped
        if (holds(t, c, ev)) return { c: c0, cond: true, staged: true };
      }
      g.player = alive[0].id;
      return { c: alive[0], cond: false };
    };
    const rows = [];
    for (const ev of EVENTS) {
      const probe = fresh(), P = pick(probe, ev);
      const opts = [];
      ev.options.forEach((o, i) => {
        const g = fresh(); g.player = P.c.id;
        const c = g.countries[P.c.id];
        if (P.staged && STAGE[ev.id]) STAGE[ev.id](g, c);
        const staged = P.staged && STAGE_CTX[ev.id] ? STAGE_CTX[ev.id](g, c) || {} : {};
        let ctx = Object.assign(genericCtx(g, c), staged);
        try { if (ev.setup) ctx = Object.assign(ctx, ev.setup(g, c, ctx), staged); } catch (e) { /* keep the generic context */ }
        let na = false;
        try { na = !!(o.cond && !o.cond(g, c, ctx)); } catch (e) { na = true; }
        // The nation's provinces: homes, businesses, the classes' savings and local grievance are real quantities too;
        // and those of a nation that approached it (relief reaching its hungry, say).
        const pids = [c.id].concat(ctx.from != null && ctx.from !== c.id ? [ctx.from] : []);
        const provs = () => plain(pids.flatMap(id => provincesOf(g, id)).map(p => ({ h: p.housing, b: (p.buildings || []).map(b => b.level), w: p.wealth, g: p.grievance })));
        // The royal houses' matches and marriages (matches.js) are real too: a betrothal, a refusal, a wedding.
        const kin = () => plain(g.kin ? { m: g.kin.matches || [], t: g.kin.ties || [] } : null);
        // Loans between states (approaches.js, loanterms.js) and embargoes are real obligations and cuts too.
        const ties = () => plain([(g.reparations || []).filter(r => r.from === c.id || r.to === c.id), (g.embargoes || []).filter(e => e.by === c.id || e.on === c.id)]);
        const before = JSON.parse(plain(c)), others = g.countries.map(o => plain(o.relations)), provs0 = provs(), kin0 = kin(), ties0 = ties();
        const sched = (g.scheduled || []).length, flags = plain(g.flags || {}), gov = c.gov;
        let error = null;
        try { resolveEvent(g, { id: ev.id, ctx }, i); } catch (e) { error = String(e.message || e); }
        const after = JSON.parse(plain(c));
        const changed = diffKeys(before, after);
        const real = changed.filter(k => !FLAT.has(k));
        if (provs() !== provs0) real.push('provinces');
        if (kin() !== kin0) real.push('kin');
        if (ties() !== ties0) real.push('loans and embargoes');
        if (g.countries.some((o, j) => o.id !== c.id && plain(o.relations) !== others[j])) real.push('relations');
        else if (plain(before.relations) !== plain(after.relations)) real.push('relations');
        const chain = (g.scheduled || []).length > sched || plain(g.flags || {}) !== flags;
        opts.push({ label: o.label, kind: real.length ? 'real' : chain ? 'chain' : 'flat', real, flat: changed.filter(k => FLAT.has(k) && k !== 'relations'), error, na });
      });
      rows.push({ id: ev.id, title: ev.title, kind: ev.kind || null, triggered: !!ev.triggered, condHeld: P.cond, staged: !!P.staged, opts });
    }
    return rows;
  })()`);
}

function summarize(rows) {
  const all = rows.flatMap(r => r.opts);
  const n = k => all.filter(o => o.kind === k).length;
  const kinds = {};
  for (const r of rows) kinds[r.kind || 'unsorted'] = (kinds[r.kind || 'unsorted'] || 0) + 1;
  return { events: rows.length, options: all.length, real: n('real'), chain: n('chain'), flat: n('flat'), realShare: n('real') / Math.max(1, all.length), kinds, errors: all.filter(o => o.error).length };
}

if (require.main === module) {
  const rows = audit(), S = summarize(rows);
  if (process.argv.includes('--json')) { console.log(JSON.stringify({ summary: S, rows }, null, 1)); process.exit(0); }
  for (const r of rows) {
    console.log(`\n${r.title} (${r.id}) · ${r.kind || 'UNSORTED'}${r.triggered ? ' · triggered' : ''}${!r.condHeld ? ' · (condition not met in the test world)' : r.staged ? ' · (condition staged in the test world)' : ''}`);
    for (const o of r.opts) console.log(`  ${o.kind.padEnd(5)} ${o.label}${o.real.length ? '  → ' + o.real.join(', ') : ''}${o.flat.length ? '  [flat: ' + o.flat.join(', ') + ']' : ''}${o.error ? '  ERROR ' + o.error : ''}`);
  }
  console.log(`\n${S.events} events, ${S.options} options: ${S.real} change something real (${(S.realShare * 100).toFixed(0)}%), ${S.chain} only start a chain, ${S.flat} are flat numbers only.`);
  console.log('Events by kind: ' + Object.entries(S.kinds).map(([k, v]) => `${k} ${v}`).join(', ') + (S.errors ? ` · ${S.errors} options threw` : ''));
}

module.exports = { audit, summarize };
