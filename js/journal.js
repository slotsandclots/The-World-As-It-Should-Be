'use strict';
// The national goals journal (ROADMAP, "Content density", step 5; pulled forward from Milestone 6).
//
// Goals come from the simulation, not from a script: when the numbers call for one (unemployment
// up, prices running away, a nation of peasants, slums, unrest, a heavy debt, poverty), the
// government is offered a goal with a target read from those same numbers and a deadline. It can
// pledge it in public, pledge it and act at once (a real policy step: public works, state
// investment, schools, police, taxes, homes), work toward it quietly, or set it aside. Progress is
// read from the real numbers every month. A third and two thirds of the way through the time given,
// a goal that is falling behind comes back as a choice.
// At the end a pledged goal met raises legitimacy, the mandate (laws.js, mandateParts) and the
// loyalty of the interest group that wanted it; a pledged goal missed costs the same, and the
// government chooses who carries the blame. A quiet goal risks little and earns little.
//
// The choices are events (events.js) marked `journal: true` and triggered only from here, so the
// player sees them as dialogs and the density tool counts them; AI nations get the same goals on
// the same rules and answer them by their own weights (arena.js, aiCrisis), rule 6.
// DOM-free: the Journal window (ui-journal.js) reads it.

const JOURNAL = {
  MAX_ACTIVE: 3,     // goals open at once
  FIRST: 6,          // months into a game before the first goal is offered
  SPACING: 8,        // months between two goals offered to a nation
  COOLDOWN: 72,      // months before a goal of the same kind can be offered again after it ends
  ASIDE: 36,         // ... or after it was set aside
  HISTORY: 24,       // goals kept in the record of met and missed
  PLEDGE_LEGIT: 6,   // legitimacy a pledged goal met earns (and a missed one costs)
  QUIET_LEGIT: 2,    // legitimacy a quiet goal met earns
  LOYALTY: 6,        // the sponsoring group's loyalty when a pledged goal is met or missed
  MANDATE: 0.25,     // the mandate a pledged goal met adds (or a missed one takes), fading
  MANDATE_HALF: 18,  // months for that to halve
  HOLD: 3,           // months a target must hold before the goal counts as met
  SLIP_AT: [0.34, 0.67], // shares of the time gone when a lagging goal comes back as a choice
  SLIP_BELOW: 0.7,   // ... if less of the way is done than this share of the time gone
  EASE: 0.7,         // a target lowered keeps this share of the way still to go
  CELEBRATE: 0.003,  // a celebration's cost, as a share of a year's output, spent in the capital
  HOMES: 0.004,      // a housing programme's cost, as a share of a year's output
};

// How much of a year's output a policy step takes, within the slider's limits.
function journalPolicy(c, key, by) {
  const L = POLICY_LIMITS[key], before = c.policy[key] || 0;
  c.policy[key] = clamp(Math.round((before + by) / L.step) * L.step, L.min, L.max);
  return c.policy[key] - before;
}
function journalPop(c, keys) { const pt = (c.econ && c.econ.popType) || {}; let n = 0; for (const k of keys) n += pt[k] || 0; return n / Math.max(1, c.pop); }
function journalDebt(c) { return Math.max(0, -c.treasury) / Math.max(1e-6, c.gdpNom || c.gdp || 1); }
const jPct = (v, d) => (v * 100).toFixed(d == null ? 1 : d) + '%';

// Homes built by the state in its most crowded provinces: real housing, paid from the treasury.
function journalBuildHomes(game, c, share) {
  const E = c.econ, provs = provincesOf(game, c.id).filter(p => p.pops && (p.occupancy || 0) > 1).sort((a, b) => (b.occupancy || 0) - (a.occupancy || 0)).slice(0, 3);
  if (!provs.length || !E) return 0;
  const cost = share * (c.gdpNom || c.gdp);
  const unitCost = (E.gdpRealM || E.gdpM || 1) / Math.max(1, c.pop) * 4;
  const units = cost * 1e6 / Math.max(1e-9, unitCost);
  let U = 0; for (const p of provs) U += urbanPop(p);
  for (const p of provs) p.housing = (p.housing || 1) + units * urbanPop(p) / Math.max(1, U);
  if (typeof adjustTreasury === 'function') adjustTreasury(game, c, -cost); else c.treasury -= cost;
  return Math.round(units);
}

// The goals. value: the real number the goal reads; better: +1 if higher is better, -1 if lower;
// when: the situation that calls for it; target: from the value when it is offered; months: the time
// given; group: the interest group that wants it; post: the cabinet post that answers for it; push: the
// policy step a government can take with it; again: it can be raised once met.
const NATION_GOALS = {
  recovery: {
    title: 'Put the Jobless Back to Work', icon: '⚒', group: 'workers', post: 'finance', months: 36, better: -1, weight: 1.4,
    value: (game, c) => c.econ.unemployment || 0,
    when: (game, c) => (c.econ.unemployment || 0) > 0.05,
    target: (game, c, s) => Math.max(0.015, s - Math.max(0.02, (s - 0.015) * 0.7)),
    fmt: v => jPct(v), measure: 'Unemployment',
    why: (game, c, s) => `${jPct(s)} of the workforce is out of work, and the halls of the labor exchange are full.`,
    push: { label: 'start public works for the jobless', run: (game, c) => `Public works rise by ${journalPolicy(c, 'publicWorks', 1).toFixed(1)}% of GDP.` },
  },
  inflation: {
    title: 'Tame the Rising Prices', icon: '⚖', group: 'business', post: 'finance', months: 30, better: -1, weight: 1.3,
    value: (game, c) => inflationYoY(c),
    when: (game, c) => inflationYoY(c) > 0.10,
    target: (game, c, s) => Math.max(0.025, s * 0.3),
    fmt: v => jPct(v), measure: 'Inflation over the year',
    why: (game, c, s) => `Prices rose ${jPct(s, 0)} in a year. Savers are losing what they put by, and wages are always a step behind.`,
    push: { label: 'raise taxes to cool the economy', run: (game, c) => `The income tax rises ${Math.round(journalPolicy(c, 'tax', 0.02) * 100)} points.` },
  },
  industry: {
    title: 'Industrialize', icon: '🏭', group: 'business', post: 'finance', months: 120, better: 1, weight: 0.6, again: true,
    value: (game, c) => journalPop(c, ['workers', 'clerks', 'capitalists']),
    when: (game, c) => game.month >= 24 && journalPop(c, ['peasants']) > 0.7 && journalPop(c, ['workers', 'clerks', 'capitalists']) < 0.13,
    target: (game, c, s) => s + 0.015,
    fmt: v => jPct(v), measure: 'People in factories and offices',
    why: (game, c, s) => `${jPct(journalPop(c, ['peasants']), 0)} of our people still work the land for their own bread; only ${jPct(s)} work in factories and offices.`,
    push: { label: 'raise state investment', run: (game, c) => `State investment rises by ${journalPolicy(c, 'investment', 1.5).toFixed(1)}% of GDP.` },
  },
  literacy: {
    title: 'Teach the Nation to Read', icon: '✎', group: 'intelligentsia', post: 'chief', months: 96, better: 1, weight: 0.7, again: true,
    value: (game, c) => c.econ.literacy || 0,
    when: (game, c) => game.month >= 12 && (c.econ.literacy || 0) < 0.45,
    target: (game, c, s) => Math.min(0.98, s + 0.07),
    fmt: v => jPct(v, 0), measure: 'Literacy',
    why: (game, c, s) => `Only ${jPct(s, 0)} of our people can read. Clerks, teachers and engineers are scarce, and the papers reach few.`,
    push: { label: 'spend more on schools', run: (game, c) => `Education spending rises by ${journalPolicy(c, 'education', 1).toFixed(1)}% of GDP.` },
  },
  slums: {
    title: 'Clear the Slums', icon: '⌂', group: 'workers', post: 'interior', months: 72, better: -1, weight: 1.2,
    value: (game, c) => c.slumShare || 0,
    when: (game, c) => (c.slumShare || 0) > 0.04,
    target: (game, c, s) => s * 0.7,
    fmt: v => jPct(v), measure: 'People in slums',
    why: (game, c, s) => `${jPct(s)} of our people live in slums, crowded into rooms the cities never built enough of.`,
    push: { label: 'build homes in the worst cities', run: (game, c) => { const n = journalBuildHomes(game, c, JOURNAL.HOMES); return n > 0 ? `The state builds homes for about ${fmtCount(n)} people.` : 'There are no crowded cities to build in.'; } },
  },
  order: {
    title: 'Restore Order', icon: '⚑', group: 'military', post: 'interior', months: 36, better: -1, weight: 1.2,
    value: (game, c) => c.unrest,
    when: (game, c) => c.unrest > 40,
    target: (game, c, s) => Math.max(15, s - 12),
    fmt: v => Math.round(v) + '', measure: 'Unrest',
    why: (game, c, s) => `Unrest stands at ${Math.round(s)}. Strikes, riots and marches have become a weekly affair.`,
    push: { label: 'strengthen the police', run: (game, c) => `Police spending rises by ${journalPolicy(c, 'police', 1).toFixed(1)}% of GDP.` },
  },
  debt: {
    title: 'Put the Finances in Order', icon: '¤', group: 'business', post: 'finance', months: 96, better: -1, weight: 0.9,
    value: (game, c) => journalDebt(c),
    when: (game, c) => journalDebt(c) > 0.3,
    target: (game, c, s) => s - 0.1,
    fmt: v => jPct(v, 0) + ' of GDP', measure: 'State debt',
    why: (game, c, s) => `The state owes ${jPct(s, 0)} of a year's output, and the interest eats into every budget.`,
    push: { label: 'raise taxes', run: (game, c) => `The income tax rises ${Math.round(journalPolicy(c, 'tax', 0.02) * 100)} points.` },
  },
  prosperity: {
    title: 'Raise the Standard of Living', icon: '☀', group: 'workers', post: 'chief', months: 96, better: 1, weight: 0.5, again: true,
    value: (game, c) => c.econ.avgSol || 0,
    when: (game, c) => game.month >= 12 && (c.econ.avgSol || 0) < 40,
    target: (game, c, s) => s + 3,
    fmt: v => v.toFixed(1), measure: 'Living standards',
    why: (game, c, s) => `Our people live poorly: living standards stand at ${s.toFixed(1)}. They want more bread, better homes and a little to put by.`,
    push: { label: 'raise welfare', run: (game, c) => `Welfare rises by ${journalPolicy(c, 'welfare', 1.5).toFixed(1)}% of GDP.` },
  },
};
const NATION_GOAL_KEYS = Object.keys(NATION_GOALS);

function fmtCount(n) { return n >= 1e6 ? (n / 1e6).toFixed(1) + ' million' : n >= 1e3 ? Math.round(n / 1e3) + ' thousand' : String(n); }

function ensureJournal(c) {
  return c.journal || (c.journal = { active: [], done: [], cool: {}, last: -1e9, mandate: [], uid: 1 });
}

// How far along a goal is (0..1, and above 1 when met).
function goalProgress(game, c, e) {
  const G = NATION_GOALS[e.kind];
  if (!G) return 0;
  const now = G.value(game, c), span = e.target - e.start;
  return Math.abs(span) < 1e-9 ? 1 : Math.max(0, (now - e.start) / span);
}
function goalMet(game, c, e) { const G = NATION_GOALS[e.kind], now = G.value(game, c); return G.better > 0 ? now >= e.target : now <= e.target; }

// Goals the situation calls for now, not already open or cooling down.
function journalCandidates(game, c) {
  const J = ensureJournal(c);
  return NATION_GOAL_KEYS.filter(k => !J.active.some(e => e.kind === k) && !(J.cool[k] > game.month) && NATION_GOALS[k].when(game, c));
}

function newGoal(game, c, kind, pledged, opts) {
  const J = ensureJournal(c), G = NATION_GOALS[kind], start = +G.value(game, c).toPrecision(4);
  const open = J.active.find(x => x.kind === kind);
  if (open) return open; // one goal of a kind at a time
  const e = { uid: J.uid++, kind, start, target: +G.target(game, c, start).toPrecision(4), from: game.month, until: game.month + Math.round(G.months * ((opts && opts.time) || 1)), pledged: !!pledged };
  J.active.push(e);
  return e;
}
function findGoal(c, uid) { const J = ensureJournal(c); return J.active.find(e => e.uid === uid) || J.done.find(e => e.uid === uid) || null; }

// The mandate a goal met or missed gives, fading (read by mandateParts, laws.js).
function journalMandate(game, c) {
  const J = c.journal;
  if (!J || !J.mandate || !J.mandate.length) return 0;
  return J.mandate.reduce((s, x) => s + x.v * Math.pow(0.5, (game.month - x.m) / JOURNAL.MANDATE_HALF), 0);
}

function goalSettle(game, c, e, met) {
  const J = ensureJournal(c), G = NATION_GOALS[e.kind];
  J.active = J.active.filter(x => x !== e);
  e.end = game.month; e.met = met; e.final = +G.value(game, c).toPrecision(4); delete e.hold; delete e.checks;
  J.done.unshift(e);
  if (J.done.length > JOURNAL.HISTORY) J.done.length = JOURNAL.HISTORY;
  J.cool[e.kind] = game.month + JOURNAL.COOLDOWN;
  if (e.pledged) {
    const s = met ? 1 : -1;
    adjust(c, { legitimacy: s * JOURNAL.PLEDGE_LEGIT });
    c.factions[G.group] = clamp(c.factions[G.group] + s * JOURNAL.LOYALTY, 0, 100);
    J.mandate = J.mandate.filter(x => game.month - x.m < JOURNAL.MANDATE_HALF * 6);
    J.mandate.push({ m: game.month, v: s * JOURNAL.MANDATE });
  } else if (met) adjust(c, { legitimacy: JOURNAL.QUIET_LEGIT });
  logNews(game, `${c.name} ${met ? 'meets' : 'misses'} ${e.pledged ? 'its pledged' : 'its'} goal: ${G.title.toLowerCase()} (${G.measure.toLowerCase()} ${G.fmt(e.final)} against a target of ${G.fmt(e.target)}).`, met ? 'info' : 'gov', [c.id]);
}

// Put a journal choice to the nation: a dialog for the player, a weighed answer for an AI government.
function journalAsk(game, c, id, ctx) {
  const ev = eventById(id);
  if (!ev) return;
  ctx = Object.assign({}, ev.setup ? ev.setup(game, c, ctx) : {}, ctx, { _setup: true });
  if (isPlayer(game, c)) presentEvent(game, c, ev, ctx);
  else if (typeof aiCrisis === 'function') aiCrisis(game, c, ev, ctx);
}

// Monthly, for every nation (tickPolitics): goals met, missed or slipping, and new goals offered.
function tickJournal(game, c) {
  const J = ensureJournal(c);
  for (const e of J.active.slice()) {
    if (goalMet(game, c, e)) e.hold = (e.hold || 0) + 1; else delete e.hold;
    if (e.hold >= JOURNAL.HOLD) { goalSettle(game, c, e, true); journalAsk(game, c, 'goalMet', { uid: e.uid }); continue; }
    if (game.month >= e.until) {
      goalSettle(game, c, e, false);
      if (e.pledged) journalAsk(game, c, 'goalMissed', { uid: e.uid });
      continue;
    }
    const used = (game.month - e.from) / Math.max(1, e.until - e.from);
    const at = JOURNAL.SLIP_AT[e.checks || 0];
    if (at != null && used >= at) {
      e.checks = (e.checks || 0) + 1;
      if (goalProgress(game, c, e) < used * JOURNAL.SLIP_BELOW) journalAsk(game, c, 'goalSlipping', { uid: e.uid });
    }
  }
  if (game.month < JOURNAL.FIRST || J.active.length >= JOURNAL.MAX_ACTIVE || game.month - J.last < JOURNAL.SPACING) return;
  if (isPlayer(game, c) && game.campaign && !game.campaign.ended && game.campaign.step < 7) return; // not while the campaign teaches the basics
  const cands = journalCandidates(game, c);
  if (!cands.length) return;
  const kind = game.rng.weighted(cands, k => NATION_GOALS[k].weight);
  J.last = game.month;
  journalAsk(game, c, 'goalProposed', { goal: kind });
}

// ------------------------------------------------------------------ the choices

// An entry to act on: the one named, or (for the events audit and tests, which play the choices
// without a journal behind them) one made up on the spot from whatever goal fits best.
function journalEntry(game, c, ctx, settled) {
  let e = ctx && ctx.uid != null ? findGoal(c, ctx.uid) : null;
  if (!e) {
    const kind = (ctx && ctx.goal) || journalCandidates(game, c)[0] || 'literacy';
    e = newGoal(game, c, kind, true);
    if (settled) { const J = c.journal; J.active = J.active.filter(x => x !== e); e.end = game.month; e.final = e.start; J.done.unshift(e); }
  }
  return e;
}
const jGoal = ctx => NATION_GOALS[ctx.goal] || NATION_GOALS.literacy;
const jLeader = (c, f) => c.igLeaders && c.igLeaders[f];
// How sure a government feels of itself: legitimacy and the mandate (AI weights).
function jConfidence(game, c) { return c.legitimacy / 100 + (typeof mandateOf === 'function' ? mandateOf(game, c) * 0.5 : 0); }

EVENTS.push(
  {
    id: 'goalProposed', journal: true, triggered: true, kind: 'expression', title: 'A Goal for the Nation', weight: 0,
    cond: () => true,
    setup: (game, c, ctx) => {
      const kind = (ctx && NATION_GOALS[ctx.goal] ? ctx.goal : null) || journalCandidates(game, c)[0] || 'literacy';
      const G = NATION_GOALS[kind], start = G.value(game, c);
      return { goal: kind, start, target: G.target(game, c, start) };
    },
    text: (game, c, ctx) => {
      const G = jGoal(ctx), ld = jLeader(c, G.group);
      return `${G.why(game, c, ctx.start)} ${ld ? `${ld.name} of the ${FACTIONS[G.group].name.toLowerCase()}` : `The ${FACTIONS[G.group].name.toLowerCase()}`} urge the government to make it a national goal: "${G.title}", bringing ${G.measure.toLowerCase()} from ${G.fmt(ctx.start)} to ${G.fmt(ctx.target)} by ${gameDate(game, game.month + G.months)}. A goal pledged in public and met will strengthen the government; a pledge broken will cost it.${G.push ? ` To act at once, we could ${G.push.label}.` : ''}`;
    },
    options: [
      { label: 'Pledge it as a national goal', ai: (game, c) => 0.3 + jConfidence(game, c) + (GOVS[c.gov].elections === 'free' ? 0.2 : 0),
        run: (game, c, ctx) => { const e = newGoal(game, c, ctx.goal || 'literacy', true); return `The goal is in the journal: ${NATION_GOALS[e.kind].measure.toLowerCase()} ${NATION_GOALS[e.kind].fmt(e.target)} by ${gameDate(game, e.until)}.`; } },
      { label: 'Pledge it, and act at once', cond: (game, c, ctx) => !!jGoal(ctx).push,
        ai: (game, c) => 0.2 + jConfidence(game, c) * 0.6 + (c.treasury > 0 ? 0.3 : 0),
        run: (game, c, ctx) => { newGoal(game, c, ctx.goal || 'literacy', true); return jGoal(ctx).push.run(game, c); } },
      { label: 'Work toward it quietly', ai: () => 0.7,
        run: (game, c, ctx) => { newGoal(game, c, ctx.goal || 'literacy', false); return 'The goal goes in the journal without a public pledge: little to win, nothing to lose.'; } },
      { label: 'Not now', ai: (game, c) => 0.35 + Math.max(0, 0.5 - jConfidence(game, c)),
        run: (game, c, ctx) => { const J = ensureJournal(c); J.cool[ctx.goal || 'literacy'] = game.month + JOURNAL.ASIDE; return 'It is set aside for a few years.'; } },
    ],
  },
  {
    id: 'goalSlipping', journal: true, triggered: true, kind: 'expression', title: 'A Goal Slipping Away', weight: 0,
    cond: () => true,
    setup: (game, c, ctx) => { const e = journalEntry(game, c, ctx); return { uid: e.uid, goal: e.kind }; },
    text: (game, c, ctx) => {
      const e = findGoal(c, ctx.uid), G = jGoal(ctx);
      if (!e) return `Our goal "${G.title}" is falling behind.`;
      return `${Math.round((game.month - e.from) / Math.max(1, e.until - e.from) * 100)}% of the time given to "${G.title}" has passed, and we are only ${Math.round(goalProgress(game, c, e) * 100)}% of the way: ${G.measure.toLowerCase()} is ${G.fmt(G.value(game, c))} against a target of ${G.fmt(e.target)} by ${gameDate(game, e.until)}.${e.pledged ? ' The goal was pledged in public, and the press is counting the months.' : ''}`;
    },
    options: [
      { label: 'Act now to make up the ground', cond: (game, c, ctx) => !!jGoal(ctx).push, ai: (game, c) => 0.4 + (c.treasury > 0 ? 0.4 : 0),
        run: (game, c, ctx) => { return jGoal(ctx).push.run(game, c); } },
      { label: 'Lower the target', cond: (game, c, ctx) => { const e = findGoal(c, ctx.uid); return !!(e && e.pledged); }, fx: { legitimacy: -2 }, ai: (game, c) => 0.3 + Math.max(0, 0.6 - jConfidence(game, c)),
        run: (game, c, ctx) => { const e = findGoal(c, ctx.uid), G = jGoal(ctx); if (!e) return ''; e.target = e.start + (e.target - e.start) * JOURNAL.EASE; e.eased = true; return `The new target is ${G.fmt(e.target)}. The opposition calls it a retreat.`; } },
      { label: 'Stay the course', ai: () => 0.6,
        run: (game, c, ctx) => { const e = findGoal(c, ctx.uid); if (e) e.held = true; return 'The government says the numbers will turn.'; } },
    ],
  },
  {
    id: 'goalMet', journal: true, triggered: true, kind: 'expression', title: 'A Goal Achieved', weight: 0,
    cond: () => true,
    setup: (game, c, ctx) => { const e = journalEntry(game, c, ctx, true); return { uid: e.uid, goal: e.kind }; },
    text: (game, c, ctx) => {
      const e = findGoal(c, ctx.uid), G = jGoal(ctx);
      if (!e) return `We have met our goal: "${G.title}".`;
      return `We have met our goal "${G.title}": ${G.measure.toLowerCase()} is ${G.fmt(G.value(game, c))}, from ${G.fmt(e.start)} when we set out${e.end != null ? `, ${Math.max(0, Math.round((e.until - e.end) / 12 * 10) / 10)} years ahead of the deadline` : ''}. ${e.pledged ? 'The pledge is kept: legitimacy, the mandate and the ' + FACTIONS[G.group].name.toLowerCase() + ' all gain.' : 'The goal was never pledged, so the credit is modest.'} How shall we mark it?`;
    },
    options: [
      { label: 'Hold a celebration in the capital', ai: (game, c) => 0.4 + (c.treasury > 0 ? 0.4 : 0) + Math.max(0, (50 - c.approval) / 60),
        run: (game, c) => { const spent = spendInCapital(game, c, JOURNAL.CELEBRATE, ['workers', 'laborers', 'clerks']); if (spent > 0) { if (typeof adjustTreasury === 'function') adjustTreasury(game, c, -spent); else c.treasury -= spent; } return spent > 0 ? 'Bands, bunting and a day off: the money lands with the capital\'s shopkeepers and workers.' : 'The capital is not ours to celebrate in.'; } },
      { label: 'Credit the group that pressed for it', ai: (game, c, ctx) => 0.4 + (GOVS[c.gov].base[jGoal(ctx).group] || 0),
        run: (game, c, ctx) => { const G = jGoal(ctx), ld = jLeader(c, G.group); c.factions[G.group] = clamp(c.factions[G.group] + 4, 0, 100); if (ld && c.leader && typeof rememberDeed === 'function') rememberDeed(game, ld, 'promiseKept', c.leader, 12); return `${ld ? ld.name + ' and the ' : 'The '}${FACTIONS[G.group].name.toLowerCase()} take a bow.`; } },
      { label: 'Raise the bar: set the next goal now', cond: (game, c, ctx) => !!jGoal(ctx).again && !ensureJournal(c).active.some(e => e.kind === ctx.goal), ai: (game, c) => 0.2 + jConfidence(game, c) * 0.5,
        run: (game, c, ctx) => { const e = newGoal(game, c, ctx.goal || 'literacy', true); ensureJournal(c).cool[e.kind] = 0; return `A new pledge: ${NATION_GOALS[e.kind].measure.toLowerCase()} ${NATION_GOALS[e.kind].fmt(e.target)} by ${gameDate(game, e.until)}.`; } },
    ],
  },
  {
    id: 'goalMissed', journal: true, triggered: true, kind: 'expression', title: 'A Pledge Broken', weight: 0,
    cond: () => true,
    setup: (game, c, ctx) => { const e = journalEntry(game, c, ctx, true); return { uid: e.uid, goal: e.kind }; },
    speaker: (game, c, ctx) => { const G = jGoal(ctx); return c.cabinet && c.cabinet[G.post] || null; },
    text: (game, c, ctx) => {
      const e = findGoal(c, ctx.uid), G = jGoal(ctx), m = c.cabinet && c.cabinet[G.post];
      return `The deadline for "${G.title}" has passed. ${e ? `${G.measure} stands at ${G.fmt(e.final != null ? e.final : G.value(game, c))}, short of the ${G.fmt(e.target)} we pledged.` : ''} The ${FACTIONS[G.group].name.toLowerCase()} feel betrayed, the opposition has its headline, and someone must answer for it${m ? `: all eyes are on ${m.name}, our ${CABINET_POSTS[G.post].name}` : ''}.`;
    },
    options: [
      { label: 'Take the blame and own it', fx: { legitimacy: -2 }, ai: (game, c) => 0.4 + (GOVS[c.gov].elections === 'free' ? 0.3 : 0),
        run: (game, c, ctx) => { const G = jGoal(ctx); c.factions[G.group] = clamp(c.factions[G.group] + JOURNAL.LOYALTY / 2, 0, 100); return `The candor softens the ${FACTIONS[G.group].name.toLowerCase()}' anger.`; } },
      { label: 'Dismiss the minister responsible', cond: (game, c, ctx) => !!(c.cabinet && c.cabinet[jGoal(ctx).post]), fx: { legitimacy: 3 }, ai: (game, c) => 0.4 + Math.max(0, c.ideo.auth) * 0.5,
        run: (game, c, ctx) => {
          const post = jGoal(ctx).post, m = c.cabinet[post];
          if (!m) return '';
          c.cabinet[post] = null;
          if (typeof onDismissed === 'function') onDismissed(game, c, m);
          if (m.faction && c.factions[m.faction] != null) c.factions[m.faction] = clamp(c.factions[m.faction] - 5, 0, 100);
          return `${m.name} is gone, and the post is vacant.`;
        } },
      { label: 'Pledge to try again', fx: { legitimacy: -2 }, cond: (game, c, ctx) => NATION_GOALS[ctx.goal] && NATION_GOALS[ctx.goal].when(game, c), ai: (game, c) => 0.2 + jConfidence(game, c) * 0.5,
        run: (game, c, ctx) => { const e = newGoal(game, c, ctx.goal || 'literacy', true, { time: 0.75 }); ensureJournal(c).cool[e.kind] = 0; return `A fresh pledge with less time: ${NATION_GOALS[e.kind].measure.toLowerCase()} ${NATION_GOALS[e.kind].fmt(e.target)} by ${gameDate(game, e.until)}.`; } },
    ],
  },
);

// ------------------------------------------------------------------ for the interface (read-only)

// The journal as the Journal window and the outliner show it: each open goal with its numbers, how far
// along it is against the time gone (onTrack), and the record of goals met and missed.
function journalView(game, c) {
  const J = c.journal || { active: [], done: [], cool: {} };
  const row = e => {
    const G = NATION_GOALS[e.kind];
    if (!G) return null;
    const span = Math.max(1, e.until - e.from), used = clamp((game.month - e.from) / span, 0, 1);
    const prog = e.met == null ? clamp(goalProgress(game, c, e), 0, 1) : e.met ? 1 : clamp(e.final != null ? (e.final - e.start) / ((e.target - e.start) || 1) : 0, 0, 1);
    return {
      uid: e.uid, kind: e.kind, title: G.title, icon: G.icon, measure: G.measure, pledged: e.pledged, eased: !!e.eased,
      start: G.fmt(e.start), target: G.fmt(e.target), now: G.fmt(e.met == null ? G.value(game, c) : e.final),
      progress: prog, used, left: Math.max(0, e.until - game.month), from: e.from, until: e.until, end: e.end, met: e.met,
      onTrack: prog >= used - 0.1 ? 'good' : prog >= used - 0.35 ? 'warn' : 'bad',
      group: G.group, post: G.post,
      stakes: e.pledged ? `Met: legitimacy +${JOURNAL.PLEDGE_LEGIT}, the mandate +${JOURNAL.MANDATE}, ${FACTIONS[G.group].name} +${JOURNAL.LOYALTY}. Missed: the same lost.` : `Met: legitimacy +${JOURNAL.QUIET_LEGIT}. Missed: nothing lost.`,
    };
  };
  const horizon = NATION_GOAL_KEYS.filter(k => !J.active.some(e => e.kind === k) && NATION_GOALS[k].when(game, c))
    .map(k => ({ kind: k, title: NATION_GOALS[k].title, icon: NATION_GOALS[k].icon, now: NATION_GOALS[k].fmt(NATION_GOALS[k].value(game, c)), measure: NATION_GOALS[k].measure, back: J.cool[k] > game.month ? J.cool[k] : null }));
  const next = Math.max(JOURNAL.FIRST, (J.last != null ? J.last : -1e9) + JOURNAL.SPACING);
  return { active: J.active.map(row).filter(Boolean), done: J.done.map(row).filter(Boolean), horizon, next: J.active.length >= JOURNAL.MAX_ACTIVE ? null : Math.max(game.month, next), max: JOURNAL.MAX_ACTIVE };
}
