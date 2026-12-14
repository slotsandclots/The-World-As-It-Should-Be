'use strict';
// Events for the player's nation.
//
// An event: { id, title, weight, cond(game,c), setup(game,c) -> ctx,
//   text(game,c,ctx), speaker(game,c,ctx) -> character (shown with portrait),
//   once (fires at most once per game), triggered (never random: only fired by
//   scheduleEvent or another event's `next`), options: [...] }
// An option: { label, fx (instant changes shown to the player), run(game,c,ctx)
//   -> extra outcome text, cond(game,c,ctx) (option only shown if true),
//   flag ('name' sets a story flag), next: { id, delay, ctx } (schedules a follow-up) }
// An event marked `chance: true` is an opportunity to take rather than a problem to manage (ROADMAP,
// "Content density": tools/density.js counts them per year).
// Every event declares its kind (the events audit, ROADMAP "Foundations"; tools/events-audit.js
// plays every option and reports what it really changes).

const EVENT_KINDS = {
  expression: 'Fires because the simulation got somewhere: a scandal because corruption is high, a coup plot because a general is disloyal.',
  substitute: 'Stands in for something a system already does (credit.js makes booms, money.js makes inflation), and can fire against what that system is doing. To be retired or rebuilt from the system it duplicates.',
  shock: 'Comes from outside what the simulation models: a natural disaster, a spy ring, a royal wedding.',
};

function capitalName(game, c) { return game.world.provinces[c.capital].name; }
// Money the court spends lands with real people in the capital: a share of the nation's output (as fx.money is
// counted) added to the savings of the given classes there, in proportion to their numbers. Returns the amount.
function spendInCapital(game, c, share, classes) {
  const p = game.world.provinces[c.capital];
  if (!p || p.owner !== c.id || !p.pops) return 0;
  return spendAmong([p], share * (c.gdpNom || c.gdp), classes);
}
// An amount of money (in the treasury's units) added to the savings of the given classes in the given
// provinces, in proportion to their numbers there, so it lands with real people. Returns the amount placed.
function spendAmong(provs, amt, classes) {
  let N = 0;
  for (const p of provs) if (p && p.pops) for (const t of classes) N += p.pops[t] || 0;
  if (!(amt > 0) || N < 1) return 0;
  const per = amt * 1e6 / N;
  for (const p of provs) {
    if (!p || !p.pops) continue;
    p.wealth = p.wealth || {};
    for (const t of classes) if ((p.pops[t] || 0) >= 1) p.wealth[t] = (p.wealth[t] || 0) + per;
  }
  return amt;
}
function randomProvince(game, c) { return game.rng.pick(provincesOf(game, c.id)).name; }
function strongestOpposition(c) {
  const polls = computePolls(c);
  let best = null, bv = -1;
  c.parties.forEach((p, i) => { if (p.id !== c.rulingParty && polls[i] > bv) { bv = polls[i]; best = p; } });
  return best;
}

function setFlag(game, k, v) { game.flags = game.flags || {}; game.flags[k] = v === undefined ? true : v; }
function getFlag(game, k) { return game.flags ? game.flags[k] : undefined; }

function scheduleEvent(game, id, delay, ctx) {
  game.scheduled = game.scheduled || [];
  game.scheduled.push({ id, month: game.month + (delay || 0), ctx: ctx || {}, cid: game._actor != null ? game._actor : undefined });
}

// The Great Debate: the chance our leader wins it, and whether the economy is a record to run on.
function debateWinChance(c, ctx) {
  const p = (ctx && c.parties.find(x => x.id === ctx.party)) || strongestOpposition(c);
  return clamp(0.5 + (c.leader.skills.cha - (p && p.leader ? p.leader.skills.cha : 5)) * 0.08, 0.1, 0.9);
}
function debateGoodRecord(c) { return c.growthAvg > 0.001 && c.econ.unemployment < 0.06; }
function minister(c, pred) { return POST_KEYS.map(p => c.cabinet[p]).filter(Boolean).find(pred) || null; }
function postOf(c, ch) { return POST_KEYS.find(p => c.cabinet[p] === ch) || null; }
function charById(c, id) { return findCharacter(c, id); }

// What protesting students ask for: the next step toward a free press, else the right to protest.
function studentsDemand(c) {
  const L = c.laws || {};
  if (L.press === 'state') return { cat: 'press', opt: 'licensed', what: 'a licensed press instead of state media' };
  if (L.press === 'licensed') return { cat: 'press', opt: 'free', what: 'a free press' };
  if (L.assembly === 'banned') return { cat: 'assembly', opt: 'restricted', what: 'the right to meet' };
  if (L.assembly === 'restricted') return { cat: 'assembly', opt: 'protected', what: 'the right to protest' };
  return null;
}

// What an AI government reads in a boom: how far private debt runs above its long-run level, and the state's debt
// as a share of output.
function boomCreditOver(c) { const E = c.econ || {}; return E.creditTrend > 0 ? Math.max(0, E.credit / E.creditTrend - 1) : 0; }
function boomDebt(c) { return Math.max(0, -c.treasury) / Math.max(1e-6, c.gdpNom || c.gdp || 1); }

// The minister the press catches: a corrupt one if there is one, else the least loyal.
function scandalMinister(c) {
  const all = POST_KEYS.map(p => c.cabinet[p]).filter(Boolean);
  if (!all.length) return null;
  return all.find(m => m.traits && m.traits.includes('corrupt')) || all.slice().sort((a, b) => (a.loyalty || 50) - (b.loyalty || 50))[0];
}

// A flood in one of the nation's provinces (the most populous of a few drawn at random): a share of
// its homes and some of its businesses are destroyed. Returns the event's context.
const FLOOD = { HOMES: 0.12, CLOSE: 0.15, BITTER: 6 }; // grievance points in the stricken province when the state leaves the homeless to fend for themselves
function floodProvince(game, c) {
  const ps = provincesOf(game, c.id);
  if (!ps.length) return {};
  const picks = [game.rng.pick(ps), game.rng.pick(ps), game.rng.pick(ps)];
  const p = picks.sort((a, b) => (b.pop || 0) - (a.pop || 0))[0];
  const lost = Math.max(0, (p.housing || 0) * FLOOD.HOMES);
  if (p.housing != null) p.housing = Math.max(1, p.housing - lost);
  let closed = 0;
  for (const b of p.buildings || []) if (b.level > 0 && game.rng.chance(FLOOD.CLOSE)) { b.level--; b.stateLvl = Math.min(b.stateLvl || 0, b.level); shedWear(b, 1); closed++; }
  return { prov: p.id, lost, homeless: lost, closed, cost: floodRebuildCost(c, lost) };
}
// What rebuilding the lost homes costs the treasury ($B): society.js's price of a home.
function floodRebuildCost(c, lost) {
  const E = c.econ;
  if (!E || !(lost > 0)) return 0;
  const unitCost = (E.gdpRealM || E.gdpM || 0) / Math.max(1, c.pop) * 4;
  return lost * unitCost / 1e6 * (E.pl || 1);
}
function rebuildAfterFlood(game, c, ctx) {
  const p = ctx.prov != null ? game.world.provinces[ctx.prov] : null;
  if (!p || p.owner !== c.id || !(ctx.lost > 0)) return '';
  const cost = floodRebuildCost(c, ctx.lost);
  if (typeof adjustTreasury === 'function') adjustTreasury(game, c, -cost);
  else c.treasury -= cost;
  p.housing = (p.housing || 1) + ctx.lost;
  // The money goes to builders, as housing construction does (economy.js reads it).
  if (c.econ) c.econ.housingSpend = (c.econ.housingSpend || 0) + rateOf(toEcon(c, cost));
  return `The state rebuilds the lost homes for ${fmtMoney(cost)}.`;
}

// What meeting a movement's spending demand costs, in points of GDP a year (the rise in that budget
// line), and how much an AI government minds each point when it weighs the option: a demand that
// would double the welfare budget is rarely met on the spot.
function demandCost(c, key, to) { return Math.max(0, to - ((c.policy && c.policy[key]) || 0)); }
const DEMAND_COST_AI = 0.15;
// The Inflation Spiral fires when prices have risen this much in a year; tightening cuts the money
// supply's growth by this many points a year.
const INFLATION_SPIRAL = 0.10, INFLATION_TIGHTEN = 4;
// Flat answers rebuilt (events audit): how far a denial turns the papers not already friendly,
// how much a call for unity cools every movement, how much bolder a plotter left alone grows.
const DENIAL_TURN = 0.25, UNITY_COOL = 5, PLOT_IGNORED = 8;

const EVENTS = [
  {
    id: 'strike', kind: 'expression', title: 'General Strike', weight: 1.2,
    // Pay falling behind prices is what sends workers out; an angry labour movement can strike without it.
    // Free unions also strike when workers are scarce and the contracts lag what they could win (unionClaim, economy.js).
    cond: (game, c) => (c.econ.realWage || 1) < 0.98 || c.factions.workers < 35 || unionClaim(c) > 0.008,
    text: (game, c) => {
      const rw = c.econ.realWage || 1, claim = unionClaim(c);
      const why = rw < 0.98 ? `Wages have fallen ${Math.round((1 - rw) * 100)}% behind prices, and`
        : claim > 0.008 ? `Workers are scarce (${((c.econ.unemployment || 0) * 100).toFixed(1)}% out of work) and the unions want a bigger share of what the factories make (about ${(claim * 100).toFixed(1)}% more for wages than the contracts pay), and`
        : 'Their unions are at war with the government, and';
      return `Dockworkers and factory hands in ${capitalName(game, c)} have walked off the job. ${why} they demand higher pay. The unions threaten to shut the country down.`;
    },
    options: [
      // Employers pay: nominal wages rise 4%, which raises wage incomes and cuts profits (until inflation erodes it).
      // AI governments choose by their politics: the left and union laws give the raise, the authoritarian right breaks the strike.
      { label: 'Press employers to meet the pay demand', fx: { workers: 6, business: -4 }, ai: (game, c) => 1 - c.ideo.econ * 0.8 + (c.laws.labor === 'unions' ? 0.5 : 0) + (GOVS[c.gov].elections === 'free' ? 0.2 : 0),
        // Pay behind prices: a 4% raise. Unions claiming a bigger share while workers are scarce: the new contracts meet the claim instead.
        run: (game, c) => {
          if ((c.econ.realWage || 1) >= 0.98 && unionClaim(c) > 0.008) { const won = settleUnionClaim(c, 1); return `The new contracts give wages ${(won * 100).toFixed(1)}% more of what businesses make. Profits take the cost.`; }
          c.econ.wIdx = (c.econ.wIdx || 1) * 1.04; c.econ.realWage = clamp(c.econ.wIdx / (c.econ.pl || 1), 0.5, 1.5); return 'Pay rises 4%. Profits take the cost; prices may follow.'; } },
      // No raise; the labour movement radicalizes (movements.js), which drags the workers' loyalty down over time.
      { label: 'Break the strike', fx: { workers: -8, unrest: -6, freedom: -3, business: 3 }, ai: (game, c) => 0.5 + Math.max(0, c.ideo.auth) * 1.2 + Math.max(0, c.ideo.econ) * 0.6 + (c.laws.labor === 'none' ? 0.6 : 0),
        run: (game, c) => { const L = c.movements && c.movements.labor; if (L) L.radicalism = clamp(L.radicalism + 10, 0, 100); return 'The strikers go back to work. The labour movement grows more radical.'; } },
      // The strikers live off their savings for a fortnight, then settle for half the raise.
      { label: 'Wait it out', fx: { workers: -3 }, ai: () => 0.7,
        run: (game, c) => {
          for (const p of provincesOf(game, c.id)) if (p.wealth && p.inc && p.wealth.workers != null) p.wealth.workers = Math.max(0, p.wealth.workers - 0.5 * (p.inc.workers || 0));
          if ((c.econ.realWage || 1) >= 0.98 && unionClaim(c) > 0.008) { settleUnionClaim(c, 0.5); return 'After two weeks without pay the strikers settle for half their claim on the contracts.'; }
          c.econ.wIdx = (c.econ.wIdx || 1) * 1.02; c.econ.realWage = clamp(c.econ.wIdx / (c.econ.pl || 1), 0.5, 1.5);
          return 'After two weeks without pay the strikers settle for a 2% raise.';
        } },
    ],
  },
  {
    id: 'scandal', kind: 'expression', title: 'Ministry Scandal', weight: 1,
    // A corrupt state with a minister to catch: the press goes after the worst of them.
    cond: (game, c) => c.corruption > 25 && !!scandalMinister(c),
    setup: (game, c) => ({ min: scandalMinister(c).id }),
    speaker: (game, c, ctx) => charById(c, ctx.min),
    text: (game, c, ctx) => { const m = charById(c, ctx.min); const post = m && postOf(c, m); return `Journalists have uncovered ${m ? `${m.name}, our ${post ? CABINET_POSTS[post].name : 'minister'},` : 'a minister'} siphoning state funds into foreign bank accounts. The story is spreading fast.`; },
    options: [
      // The minister goes: the post falls vacant and their faction resents it.
      { label: 'Fire the minister', fx: { corruption: -6, approval: 2 }, ai: (game, c) => 0.5 + (evTrait(c, 'honest') || evTrait(c, 'reformer') ? 0.6 : 0) + (GOVS[c.gov].elections === 'free' ? 0.4 : 0),
        run: (game, c, ctx) => { const m = charById(c, ctx.min); const post = m && postOf(c, m); if (post) c.cabinet[post] = null; if (m && m.faction && c.factions[m.faction] != null) c.factions[m.faction] = clamp(c.factions[m.faction] - 5, 0, 100); return post ? 'The post is now vacant.' : ''; } },
      // The minister stays and owes you; whether the story breaks depends on how free the press is.
      { label: 'Cover it up', fx: { corruption: 4 }, ai: (game, c) => 0.1 + (evTrait(c, 'corrupt') ? 0.9 : 0) + c.corruption / 150 + Math.max(0, c.ideo.auth) * 0.3,
        run: (game, c, ctx) => { const m = charById(c, ctx.min); if (m) m.favor = (m.favor || 0) + 10; return free(c) ? 'The papers keep digging.' : 'The censors kill the story, for now.'; },
        next: (game, c) => (game.rng.chance(clamp(c.freedom / 100, 0.1, 0.9)) ? { id: 'scandalBreaks', delay: game.rng.int(2, 6) } : null) },
    ],
  },
  {
    id: 'generals', kind: 'expression', title: 'The Generals Demand More', weight: 1,
    cond: (game, c) => c.factions.military < 55,
    // The officers' loyalty is set mostly by what the army gets (32 + 4.5 points per point of GDP, sim.js), so this
    // fires when the army is underfunded: in 93% of the months it can fire, spending is below what keeps them content.
    text: (game, c) => `A delegation of senior officers warns that the armed forces are underfunded and morale is collapsing: the army gets ${(Math.round(c.policy.military * 10) / 10)}% of GDP${isAtWar(game, c.id) && c.warMomentum < 0 ? ', in a war we are losing' : ''}. They want a bigger budget, and they make clear they are not asking.`,
    options: [
      // Paid: the army's loyalty follows its budget over the months (interestTargets), on top of the thanks on the day.
      // AI governments weigh the two answers as before, by how much the army counts in their power base.
      { label: 'Raise military spending by 1.5% of GDP', fx: { military: 15 }, ai: (game, c) => 1 + 0.6 * (GOVS[c.gov].base.military || 0),
        run: (game, c) => { c.policy.military = clamp(c.policy.military + 1.5, 0, 12); return 'The officers will see it in their budgets.'; } },
      // Refused: the generals who came take it personally (their favor falls, so their loyalty sinks over the
      // months toward where disloyal generals strike, characters.js), and the officers' group is slighted.
      { label: 'Refuse', fx: { military: -5 }, ai: (game, c) => Math.max(0.05, 1 - 0.48 * (GOVS[c.gov].base.military || 0)),
        run: (game, c) => { for (const g of c.generals || []) g.favor = (g.favor || 0) - 12; const worst = (c.generals || []).slice().sort((a, b) => a.loyalty - b.loyalty)[0]; return worst ? `The generals leave in silence. ${worst.name} (loyalty ${Math.round(worst.loyalty)}) is the one to watch.` : ''; } },
    ],
  },
  {
    id: 'students', kind: 'expression', title: 'Student Protests', weight: 1,
    // A censored press, an alienated intelligentsia or a growing, angry liberal movement brings the students out.
    cond: (game, c) => c.factions.intelligentsia < 45 || c.freedom < 40 || (!!c.movements && !!c.movements.liberal && c.movements.liberal.support > 12 && c.movements.liberal.radicalism > 45),
    text: (game, c) => `Thousands of students have occupied the main square of ${capitalName(game, c)}, demanding ${studentsDemand(c) ? `${studentsDemand(c).what} and an end to censorship` : 'free speech and an end to censorship'}.`,
    options: [
      // Heard, the liberal movement grows but calms down (movements.js).
      { label: 'Allow the protests', fx: { intelligentsia: 5, unrest: 3 }, ai: (game, c) => 0.4 + Math.max(0, -c.ideo.auth) * 1.2 + (GOVS[c.gov].elections === 'free' ? 0.4 : 0),
        run: (game, c) => { const L = c.movements && c.movements.liberal; if (L) { L.support = clamp(L.support + 3, 0, 100); L.radicalism = clamp(L.radicalism - 8, 0, 100); } return 'The liberal movement grows, and its mood cools.'; } },
      // Clubbed off the square, the movement shrinks a little and radicalizes.
      { label: 'Disperse them', fx: { intelligentsia: -10, unrest: -6, freedom: -3 }, ai: (game, c) => 0.3 + Math.max(0, c.ideo.auth) * 1.4,
        run: (game, c) => { const L = c.movements && c.movements.liberal; if (L) { L.support = clamp(L.support - 1, 0, 100); L.radicalism = clamp(L.radicalism + 12, 0, 100); } return 'The square is cleared. The liberal movement grows more radical.'; } },
      // A bill to loosen the press or assembly law goes to parliament, as any reform does (laws.js).
      { label: 'Promise reforms', fx: { intelligentsia: 6, unrest: -4 }, cond: (game, c) => !c.reform && !!studentsDemand(c), ai: (game, c) => 0.3 + Math.max(0, -c.ideo.auth) + Math.max(0, -c.ideo.econ) * 0.3,
        run: (game, c) => { const d = studentsDemand(c); if (!d) return ''; const r = proposeLaw(game, c, d.cat, d.opt, true); return r.ok ? `A bill for "${LAW_CATS[d.cat].opts[d.opt].name}" goes before ${GOVS[c.gov].elections === 'free' ? 'parliament' : 'the government'}.` : ''; } },
    ],
  },
  {
    // An expression of the credit cycle (credit.js): it fires when the economy runs above its trend
    // and is still growing (cyclePhase 'boom'), says how far above and how fast lending is piling up,
    // and every answer acts on what the boom is made of: the banks' law, the tax, or public works.
    id: 'boom', chance: true, kind: 'expression', title: 'Economic Boom', weight: 0.8,
    cond: (game, c) => typeof cyclePhase === 'function' && cyclePhase(c) === 'boom',
    text: (game, c) => {
      const E = c.econ, credit = E.creditTrend > 0 ? E.credit / E.creditTrend - 1 : 0;
      const law = c.laws && c.laws.banking;
      return `The economy runs ${Math.round(E.gap * 100)}% above its trend. Order books are full, ${credit > 0.02 ? `private debt stands ${Math.round(credit * 100)}% above its long-run level, ` : ''}and advisors debate what to do while it lasts. ${law === 'unregulated' ? 'Under free banking, the bigger the boom, the harder the fall.' : 'Booms built on credit end in busts.'}`;
    },
    options: [
      // Rein in the banks: a bill for regulated banking goes forward (only under free banking).
      { label: 'Rein in the banks: a bill to regulate them', fx: { business: -2 },
        cond: (game, c) => c.laws && c.laws.banking === 'unregulated' && !c.reform,
        // AI: the left, and any government watching private debt run far ahead of its long-run level.
        ai: (game, c) => Math.max(0, 0.6 - c.ideo.econ * 0.8 + boomCreditOver(c) * 3),
        run: (game, c) => { const r = proposeLaw(game, c, 'banking', 'regulated'); return r.ok ? 'A bill to cap leverage and insure deposits goes forward. The banks lobby against it.' : r.msg; } },
      // Save the windfall: a higher tax while the economy is hot builds a surplus and cools demand.
      { label: 'Save the windfall: raise the tax 2 points', fx: { business: -2 },
        cond: (game, c) => c.policy.tax <= POLICY_LIMITS.tax.max - 0.02,
        // AI: a treasury in debt saves the windfall; one in surplus has less reason to.
        ai: (game, c) => 0.4 + Math.min(1.5, boomDebt(c) * 1.5),
        run: (game, c) => { c.policy.tax = clamp(c.policy.tax + 0.02, POLICY_LIMITS.tax.min, POLICY_LIMITS.tax.max); return `The tax rises to ${Math.round(c.policy.tax * 100)}%. The treasury fills while times are good.`; } },
      // Build while it lasts: public works, paid by the budget, that raise every building's output.
      { label: 'Build while it lasts: infrastructure +1% of GDP', fx: { business: 2 },
        cond: (game, c) => (c.policy.infrastructure || 0) <= POLICY_LIMITS.infrastructure.max - 1,
        // AI: a government that spends (the left) and can afford it, more so where little is being built.
        ai: (game, c) => Math.max(0, 0.6 - c.ideo.econ * 0.3 - boomDebt(c) * 0.8 + Math.max(0, 2 - (c.policy.infrastructure || 0)) * 0.15),
        run: (game, c) => { c.policy.infrastructure = clamp((c.policy.infrastructure || 0) + 1, 0, POLICY_LIMITS.infrastructure.max); return 'Roads, rails and ports are built. They will outlast the boom.'; } },
      // Ride it: nothing changes; the cycle runs its course.
      { label: 'Ride it', fx: {}, ai: (game, c) => 0.5 + Math.max(0, c.ideo.econ) * 0.8, run: () => 'The good times roll on, for now.' },
    ],
  },
  {
    id: 'disaster', kind: 'shock', title: 'Natural Disaster', weight: 0.7,
    cond: (game, c) => provincesOf(game, c.id).length > 0,
    // The flood itself: homes and some businesses in one province are gone before the government answers.
    setup: (game, c) => floodProvince(game, c),
    text: (game, c, ctx) => { const p = ctx.prov != null ? game.world.provinces[ctx.prov] : null; return `Devastating floods have swept through ${p ? p.name : randomProvince(game, c)}. ${ctx.homeless ? `${ctx.homeless >= 1e6 ? (ctx.homeless / 1e6).toFixed(1) + ' million' : ctx.homeless >= 1e3 ? Math.round(ctx.homeless / 1e3) + ' thousand' : Math.round(ctx.homeless)} people have lost their homes` : 'Tens of thousands are homeless'}${ctx.closed ? `, and ${ctx.closed} businesses are under water` : ''}. ${ctx.cost ? `Rebuilding the homes would cost ${fmtMoney(ctx.cost)}.` : ''}`; },
    options: [
      // The state rebuilds the lost homes at once: the treasury pays builders, and no one ends up in the slums.
      { label: 'Full relief effort', fx: { approval: 3, workers: 2 }, ai: (game, c) => 0.6 + Math.max(0, -c.ideo.econ) + (GOVS[c.gov].elections === 'free' ? 0.4 : 0) - Math.max(0, -c.treasury / Math.max(1e-6, c.gdpNom || c.gdp) - 0.8),
        run: (game, c, ctx) => rebuildAfterFlood(game, c, ctx) },
      // Families find shelter where they can: crowding and rents rise until builders catch up.
      { label: 'Minimal relief', fx: { approval: -4, workers: -3 }, ai: (game, c) => 0.5 + Math.max(0, c.ideo.econ) + Math.max(0, -c.treasury / Math.max(1e-6, c.gdpNom || c.gdp) - 0.5),
        // The stricken province remembers who did not come: its grievance rises (society.js reads it into unrest and migration).
        run: (game, c, ctx) => {
          const p = ctx.prov != null ? game.world.provinces[ctx.prov] : null;
          if (p && p.owner === c.id) { p.grievance = clamp((p.grievance || 0) + FLOOD.BITTER / 100, 0, 1); if (typeof evShiftGrievance === 'function') evShiftGrievance(game, c, 0, p.id); }
          return `The homeless crowd in with relatives and into the slums${p ? ` of ${p.name}` : ''}, and the province remembers who did not come. Builders will take years to catch up.`; } },
      {
        label: 'Blame foreign saboteurs', fx: { approval: 2, freedom: -2 }, ai: (game, c) => Math.max(0, c.ideo.auth) * 0.5,
        run: (game, c) => {
          const ns = getNeighbors(game, c.id);
          if (!ns.length) return '';
          const n = game.countries[game.rng.pick(ns)];
          addRel(game, c.id, n.id, -20);
          return `Relations with ${n.name} −20. The homeless are left to find shelter on their own.`;
        },
      },
    ],
  },
  {
    // An expression of the religious movement (movements.js) and the traditionalist current (ideas.js):
    // it fires when the movement is large and radical, names its leader and its demand, and every
    // answer acts on the movement or on the law of church and state.
    id: 'revival', kind: 'expression', title: 'Religious Revival', weight: 0.7,
    cond: (game, c) => c.gov !== 'theocracy' && !!movementStirring(c, 'clerical'),
    text: (game, c) => {
      const m = movementStirring(c, 'clerical') || { support: 0, radicalism: 0 }, trad = (c.currents && c.currents.traditionalism) || 0;
      return `Charismatic preachers${m.leader ? ` led by ${m.leader.name}` : ''} are drawing vast crowds across the countryside. The religious movement speaks for ${Math.round(m.support)}% of the people, its radicalism is ${Math.round(m.radicalism)}, and it demands: "${demandText(c, 'clerical')}".${trad >= 0.1 ? ' Traditionalist ideas from abroad feed it.' : ''}`;
    },
    options: [
      // Their demand, met: the clergy run the schools (clergy loyalty up, the intelligentsia's down, for good).
      { label: 'Give the clergy charge of the schools', fx: {},
        ai: (game, c) => 0.1 + (c.laws.church === 'state' ? 1.2 : c.laws.church === 'tolerant' ? 0.5 : 0) + Math.max(0, c.ideo.auth) * 0.4 + ((c.currents && c.currents.traditionalism) || 0) * 0.01,
        cond: (game, c) => !MOVEMENTS.clerical.demand.met(c),
        run: (game, c) => { enactDemand(game, c, 'clerical'); return 'The clergy take charge of the schools. The movement has what it wanted; the intelligentsia will not forget it.'; } },
      // Tolerated, the preachers feel heard (less radical) but recruit in the open (more support).
      { label: 'Let them preach', fx: {},
        ai: (game, c) => 0.5 + (c.laws.church === 'tolerant' ? 0.6 : 0) + (GOVS[c.gov].elections === 'free' ? 0.4 : 0) + Math.max(0, -c.ideo.auth) * 0.3,
        run: (game, c) => { const m = c.movements.clerical; m.radicalism = clamp(m.radicalism - 8, 0, 100); m.support = clamp(m.support + 2, 0, 60); return 'The revival runs its course in the open. Its anger cools; its congregations grow.'; } },
      // Church and state kept apart: a bill for a secular state goes forward where there is none, and the movement is rebuffed.
      { label: 'Keep church and state apart', fx: { intelligentsia: 2 },
        ai: (game, c) => 0.2 + (c.laws.church === 'secular' ? 1.5 : 0) + Math.max(0, -c.ideo.auth) * 0.5 - ((c.currents && c.currents.traditionalism) || 0) * 0.005,
        run: (game, c) => {
          const m = c.movements.clerical; m.radicalism = clamp(m.radicalism + 8, 0, 100);
          if (c.laws && c.laws.church !== 'secular' && !c.reform) { const r = proposeLaw(game, c, 'church', 'secular'); if (r.ok) return 'A bill for a secular state goes forward. The preachers denounce it from every pulpit.'; }
          return 'The government holds the line. The preachers denounce it from every pulpit.';
        } },
    ],
  },
  {
    id: 'opposition', kind: 'expression', title: 'A Rising Opposition Star', weight: 1,
    cond: (game, c) => free(c) && !!strongestOpposition(c) && !!strongestOpposition(c).leader,
    speaker: (game, c) => strongestOpposition(c).leader,
    text: (game, c) => `${strongestOpposition(c).leader.name}, leader of the ${strongestOpposition(c).name}, is drawing record crowds and climbing in the polls. Their speeches are the talk of every café.`,
    options: [
      { label: 'Let democracy run its course', fx: { legitimacy: 3 }, ai: (game, c) => 0.3 + Math.max(0, -c.ideo.auth) * 1.4 + (GOVS[c.gov].elections === 'free' ? 0.4 : 0), run: (game, c) => { strongestOpposition(c).boost += 0.3; } },
      // Paid writers and planted stories cost money, and a free press may trace them back to us (as discrediting a leader can).
      { label: 'Run a smear campaign', fx: { freedom: -3, money: -0.001 }, ai: (game, c) => 0.3 + (evTrait(c, 'cunning') || evTrait(c, 'corrupt') ? 0.6 : 0) + Math.max(0, c.ideo.auth) * 0.3, run: (game, c) => { strongestOpposition(c).boost += 0.08; if (game.rng.chance(clamp(c.freedom / 100, 0, 1) / 3)) { adjust(c, { legitimacy: -8 }); return 'The press traces the smear back to the government: legitimacy −8.'; } return 'The stories stick, for now.'; } },
      { label: 'Have them arrested', fx: { freedom: -12, intelligentsia: -20, legitimacy: -15, approval: -8 }, ai: (game, c) => 0.02 + Math.max(0, c.ideo.auth) * 1.0 + (evTrait(c, 'paranoid') || evTrait(c, 'cruel') ? 0.5 : 0) - (GOVS[c.gov].elections === 'free' ? 0.02 : 0), run: (game, c) => { const p = strongestOpposition(c); p.leader = makeOpposition(game, c, p); return 'A new leader takes over the party.'; } },
    ],
  },
  {
    id: 'assassination', kind: 'expression', title: 'Assassination Attempt', weight: 0.8,
    cond: (game, c) => c.stability < 45,
    speaker: (game, c) => c.leader,
    text: (game, c) => `Shots ring out at a parade in ${capitalName(game, c)}. ${leaderLine(c)} survives, shaken but unhurt. The nation holds its breath.`,
    options: [
      // In a free nation, martial law is the state of emergency (freedom and legitimacy fall while it lasts,
      // elections wait, and in ten months parliament asks whether to lift it). Elsewhere the police grow.
      { label: 'Declare martial law', fx: { unrest: -12, military: 5, intelligentsia: -6 },
        run: (game, c) => {
          if (GOVS[c.gov].elections === 'free' && !c.emergency) { declareEmergency(game, c, { bill: false, relief: false }); scheduleEvent(game, 'exception', 10, {}); return 'A state of emergency is declared. Elections are postponed.'; }
          c.policy.police = clamp((c.policy.police || 0) + 1, POLICY_LIMITS.police.min, POLICY_LIMITS.police.max);
          return 'Police and security spending rises by 1% of GDP.';
        } },
      // The nation rallies and the radicals lose sympathy: every movement cools (movements.js), and unrest follows
      // through the movements' pressure in the months after, instead of a flat bonus on the day.
      { label: 'Call for national unity', fx: { approval: 3 },
        run: (game, c) => { const M = ensureMovements(c); let n = 0; for (const k in M) if (M[k].support > 1) { evMoveShift(c, k, 0, -UNITY_COOL); n++; }
          return n ? `The nation rallies behind ${c.leader.name}; the radicals of every movement lose sympathy (radicalism −${UNITY_COOL}).` : 'The nation rallies.'; } },
    ],
  },
  {
    id: 'border', kind: 'shock', title: 'Border Incident', weight: 1,
    cond: (game, c) => getNeighbors(game, c.id).some(n => !atWarWith(game, c.id, n)),
    setup: (game, c) => ({ other: game.rng.pick(getNeighbors(game, c.id).filter(n => !atWarWith(game, c.id, n))) }),
    text: (game, c, ctx) => `Soldiers of the ${formalName(game.countries[ctx.other])} and our border guards exchanged fire overnight. Each side blames the other.`,
    options: [
      { label: 'Demand an apology', fx: { approval: 3 }, ai: (game, c) => 0.5 + (evTrait(c, 'populist') || evTrait(c, 'charismatic') ? 0.4 : 0), run: (game, c, ctx) => { addRel(game, c.id, ctx.other, -15); return 'Relations −15.'; } },
      { label: 'Let it go', fx: { military: -5 }, ai: (game, c) => 0.3 + (evTrait(c, 'diplomat') || evTrait(c, 'cautious') ? 0.8 : 0) + Math.max(0, -c.ideo.auth) * 0.4, run: (game, c, ctx) => { addRel(game, c.id, ctx.other, 5); return 'Relations +5.'; } },
      { label: 'Mobilize the army', fx: { military: 8, money: -0.003 }, ai: (game, c) => 0.1 + (evTrait(c, 'militarist') ? 0.9 : 0) + Math.max(0, c.ideo.auth) * 0.5, run: (game, c, ctx) => { addRel(game, c.id, ctx.other, -30); return 'Relations −30.'; } },
    ],
  },
  {
    id: 'spy', kind: 'shock', title: 'Spy Ring Uncovered', weight: 0.7,
    cond: (game, c) => game.countries.filter(o => o.alive && o.id !== c.id).length > 0,
    setup: (game, c) => ({ other: game.rng.pick(game.countries.filter(o => o.alive && o.id !== c.id)).id }),
    text: (game, c, ctx) => `Counter-intelligence has arrested a ring of agents working for the ${formalName(game.countries[ctx.other])}.`,
    options: [
      // AI governments: a rival or an authoritarian regime expels; a leader with a taste for intrigue, or a
      // state whose secret police work unwatched, plays them back; a friend's spies are quietly returned.
      { label: 'Expel their diplomats', fx: { approval: 2 }, ai: (game, c, ctx) => 0.4 + Math.max(0, c.ideo.auth) * 0.6 + (ctx.other != null && relation(game, c.id, ctx.other) < -10 ? 0.6 : 0),
        run: (game, c, ctx) => { addRel(game, c.id, ctx.other, -25); return 'Relations −25.'; } },
      // No flat reward: their government never learns why its plans keep failing, unless it finds out.
      { label: 'Turn them into double agents', fx: {}, ai: (game, c) => 0.3 + (evTrait(c, 'cunning') ? 0.7 : 0) + (!free(c) ? 0.3 : 0), run: (game, c, ctx) => { if (game.rng.chance(0.25)) { addRel(game, c.id, ctx.other, -15); return 'They discover the trick: relations −15.'; } return 'Their reports now say what we want them to say.'; } },
      { label: 'Quietly trade them back', fx: {}, ai: (game, c, ctx) => 0.3 + (ctx.other != null && relation(game, c.id, ctx.other) > 20 ? 0.8 : 0) + Math.max(0, -c.ideo.auth) * 0.4, run: (game, c, ctx) => { addRel(game, c.id, ctx.other, 10); return 'Relations +10.'; } },
    ],
  },
  {
    // An expression of money (money.js): it fires when prices have risen fast over the past year,
    // says how fast and what is driving it (inflationParts), and every answer acts on what makes
    // inflation: the money supply where the state controls it, the deficit it prints for, or nothing.
    id: 'inflation', kind: 'expression', title: 'Inflation Spiral', weight: 1,
    cond: (game, c) => inflationYoY(c) >= INFLATION_SPIRAL,
    text: (game, c) => {
      const top = inflationParts(c).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1])[0];
      const law = c.laws && c.laws.monetary;
      return `Prices have risen ${Math.round(inflationYoY(c) * 100)}% in a year${top ? `, driven most by ${top[0].toLowerCase()} (${top[1].toFixed(0)} points)` : ''}. Wages lag behind prices and savings melt away. ${law === 'state' ? `The treasury controls the money supply, now growing ${Math.round(c.policy.moneyGrowth == null ? 4 : c.policy.moneyGrowth)}% a year${c.policy.monetize ? ', and prints to cover the deficit' : ''}.` : law === 'centralBank' ? 'The central bank is raising rates; the government is asked to close the deficit.' : 'Gold flows decide the money supply; the government can only close the deficit.'}`;
    },
    options: [
      // Slow the money supply: inflation falls over the following months, as do lending and growth for a while.
      { label: 'Tighten: slow the money supply and stop printing', fx: { business: -2 },
        cond: (game, c) => c.laws && c.laws.monetary === 'state',
        run: (game, c) => { const p = c.policy; p.moneyGrowth = Math.max(0, (p.moneyGrowth == null ? 4 : p.moneyGrowth) - INFLATION_TIGHTEN); p.monetize = false;
          return `Money growth falls to ${Math.round(p.moneyGrowth)}% a year and the presses stop. Prices will cool over the coming months; credit will tighten.`; } },
      // Austerity: a smaller deficit, less to print or borrow.
      { label: 'Austerity: cut welfare by 2% of GDP', fx: { workers: -4 },
        cond: (game, c) => (c.policy.welfare || 0) >= 2,
        run: (game, c) => { c.policy.welfare = clamp(c.policy.welfare - 2, 0, POLICY_LIMITS.welfare.max); return 'Welfare is cut. The deficit narrows, and the poorest feel it first.'; } },
      // Let it run: inflation keeps eroding the debt and the savings; nothing changes but the cost of waiting.
      { label: 'Let it run: inflation erodes the debt', fx: { approval: -2 },
        run: () => 'Nothing is done. The debt shrinks in real terms; so do wages and savings.' },
    ],
  },
  {
    id: 'royalWedding', kind: 'shock', title: 'A Royal Wedding', weight: 0.8,
    cond: (game, c) => c.gov === 'absMonarchy' || c.gov === 'constMonarchy',
    text: () => 'The heir to the throne is to be married. The court is planning the celebrations.',
    options: [
      // The lavish ceremony's money goes to the capital's tailors, caterers, decorators and servants; the
      // modest affair gives a little of what it saves to the capital's poor as wedding alms.
      // AI courts: a crown that needs the legitimacy, an absolute monarch, or a full treasury celebrates; a
      // court deep in debt or in a debt crisis, a parliament that votes the money, or hungry streets keep it modest.
      { label: 'A lavish ceremony', fx: { money: -0.004, approval: 6, legitimacy: 5 },
        ai: (game, c) => Math.max(0.05, 0.5 + (c.gov === 'absMonarchy' ? 0.4 : 0) + Math.max(0, 60 - c.legitimacy) / 30 + (c.treasury > 0 ? 0.3 : 0) - (c.debt && c.debt.crisis > 0 ? 1 : 0) - Math.max(0, -c.treasury / Math.max(1e-6, c.gdpNom || c.gdp) - 0.5)),
        run: (game, c) => spendInCapital(game, c, 0.004, ['workers', 'clerks', 'laborers']) > 0 ? `The money is spent in ${capitalName(game, c)}: its tailors, caterers and servants have a good season.` : '' },
      { label: 'A modest affair', fx: { money: -0.001, legitimacy: 1 },
        ai: (game, c) => 0.5 + (c.gov === 'constMonarchy' ? 0.4 : 0) + (c.debt && c.debt.crisis > 0 ? 1 : 0) + Math.max(0, -c.treasury / Math.max(1e-6, c.gdpNom || c.gdp) - 0.3) + (c.econ && c.econ.strataSol && c.econ.strataSol.lower < 30 ? 0.4 : 0),
        run: (game, c) => spendInCapital(game, c, 0.001, ['laborers']) > 0 ? `The court gives wedding alms to the poor of ${capitalName(game, c)}.` : '' },
    ],
  },
  {
    id: 'plot', kind: 'expression', title: 'Officers Plotting', weight: 1,
    cond: (game, c) => !free(c) && c.generals.some(g => g.loyalty < 30),
    setup: (game, c) => ({ gen: c.generals.slice().sort((a, b) => a.loyalty - b.loyalty)[0].id }),
    speaker: (game, c, ctx) => charById(c, ctx.gen),
    text: (game, c, ctx) => { const g = charById(c, ctx.gen); return `Our secret police report that ${g ? `General ${g.name}` : 'a senior commander'} has been meeting colonels in secret. They may be planning a coup.`; },
    options: [
      { label: 'Arrest the general', fx: { military: -6, stability: -3 }, ai: (game, c) => 0.2 + (evTrait(c, 'paranoid') || evTrait(c, 'cruel') ? 0.8 : 0) + Math.max(0, c.ideo.auth) * 0.4, run: (game, c, ctx) => { const g = charById(c, ctx.gen); if (g) { c.generals = c.generals.filter(x => x !== g); c.generals.push(makeGeneral(game, c)); c.army *= 0.95; } return 'The plot is broken up.'; } },
      { label: 'Buy their loyalty', fx: { money: -0.006 }, ai: (game, c) => 0.4 + (c.treasury > 0 ? 0.4 : 0) + (evTrait(c, 'cautious') ? 0.3 : 0), run: (game, c, ctx) => { const g = charById(c, ctx.gen); if (g) { g.favor += 25; g.loyalty += 20; } return 'The general is suddenly very well off.'; } },
      {
        label: 'Ignore the rumors', fx: {}, ai: (game, c) => 0.1 + (evTrait(c, 'loyal') ? 0.2 : 0),
        // Left unchecked, the general grows bolder (loyalty falls), and he strikes by the same rule as any disloyal,
        // ambitious general (coupAttempt, characters.js): his skill and the officers' loyalty decide whether it succeeds.
        run: (game, c, ctx) => {
          const g = charById(c, ctx.gen);
          if (!g) return 'Nothing comes of it.';
          g.loyalty = clamp(g.loyalty - PLOT_IGNORED, 0, 100);
          if (g.loyalty < COUP_LOYALTY && g.ambition > COUP_AMBITION) return coupAttempt(game, c, g) ? 'The rumors were true.' : `General ${g.name} moves on the capital, and the coup is crushed.`;
          return `Nothing comes of it, for now. General ${g.name} grows bolder (loyalty ${Math.round(g.loyalty)}).`;
        },
      },
    ],
  },
  {
    // An expression of the labour movement (movements.js): it fires when the movement is large and
    // growing radical, names its leader and its demand, and every answer acts on the movement itself
    // or on a real law or policy. AI governments answer by their politics.
    id: 'agitation', kind: 'expression', title: 'Socialist Agitation', weight: 0.8,
    cond: (game, c) => c.gov !== 'communist' && c.gov !== 'councilRepublic' && !!movementStirring(c, 'labor'),
    text: (game, c) => {
      const m = movementStirring(c, 'labor') || { support: 0, radicalism: 0 };
      return `Radical pamphlets and workers' councils are spreading through the industrial districts${m.leader ? `, organized by ${m.leader.name}` : ''}. The Labor Movement now speaks for ${Math.round(m.support)}% of the people, and it is turning radical (${Math.round(m.radicalism)} of 100). Its demand: "${demandText(c, 'labor')}". Left alone, a radical movement this size can bring the country to a standstill, or try to seize power.`;
    },
    options: [
      // A bill for free unions goes forward; the movement sees a lawful road and cools.
      { label: 'Put forward a bill for free unions', fx: { workers: 3, business: -3 },
        cond: (game, c) => c.laws && c.laws.labor !== 'unions' && !c.reform,
        ai: (game, c) => 0.8 - c.ideo.econ * 0.8 + (GOVS[c.gov].elections === 'free' ? 0.3 : 0),
        run: (game, c) => { const r = proposeLaw(game, c, 'labor', 'unions'); const m = c.movements.labor; m.radicalism = clamp(m.radicalism - 10, 0, 100); return r.ok ? 'A bill for free unions goes before the lawmakers. The movement waits to see it pass.' : r.msg; } },
      // Their demand is met (enactDemand): the next social law, or welfare; the movement shrinks and cools.
      { label: `Meet their demand`, fx: {},
        cond: (game, c) => !MOVEMENTS.labor.demand.met(c),
        ai: (game, c) => 0.6 - c.ideo.econ * 0.6 - Math.max(0, -c.treasury / Math.max(1e-6, c.gdpNom || c.gdp)) * 0.5 - laborDemandCost(c) * DEMAND_COST_AI,
        run: (game, c) => { const t = demandText(c, 'labor'); enactDemand(game, c, 'labor'); return `We meet the movement's demand: ${t.toLowerCase()}. Its radicals lose their argument, for now.`; } },
      // A ban, enforced by a crackdown (suppressMovement, crackdown.js): the police are sent after the organizers for
      // months, and the movement is angered at once by the ban itself.
      { label: 'Ban the agitators', fx: {},
        ai: (game, c) => 0.4 + Math.max(0, c.ideo.auth) * 1.2 + Math.max(0, c.ideo.econ) * 0.5 + (repressionOf(c) >= 1 ? 0.3 : 0),
        run: (game, c) => banMovement(game, c, 'labor', 'The councils are banned and the police are sent after their organizers', 'The councils are banned, but the police are busy elsewhere: the ban stays on paper for now') },
    ],
  },
  {
    // An expression of the nationalist movement (movements.js), built the same way.
    id: 'march', kind: 'expression', title: 'Nationalist March', weight: 0.8,
    cond: (game, c) => c.gov !== 'fascist' && !!movementStirring(c, 'nationalist'),
    text: (game, c) => {
      const m = movementStirring(c, 'nationalist') || { support: 0, radicalism: 0 };
      return `Columns of uniformed nationalists march through ${capitalName(game, c)}${m.leader ? ` behind ${m.leader.name}` : ''}, demanding "strong leadership" and the return of lost glory. The Nationalist Movement speaks for ${Math.round(m.support)}% of the people (radicalism ${Math.round(m.radicalism)} of 100). Its demand: "${demandText(c, 'nationalist')}".`;
    },
    options: [
      // Tolerated, the marchers feel heard (less radical) but they recruit in the open (more support).
      { label: 'Tolerate them', fx: { military: 2, intelligentsia: -2 },
        ai: (game, c) => 0.6 + Math.max(0, c.ideo.auth) * 0.8 + (GOVS[c.gov].base.military ? 0.3 : 0),
        run: (game, c) => { const m = c.movements.nationalist; m.radicalism = clamp(m.radicalism - 8, 0, 100); m.support = clamp(m.support + 2, 0, 60); return 'The marchers go home feeling heard. Their ranks swell.'; } },
      { label: 'Meet their demand', fx: {},
        cond: (game, c) => !MOVEMENTS.nationalist.demand.met(c),
        ai: (game, c) => 0.4 + Math.max(0, c.ideo.auth) * 0.6 + (c.revanchism || 0) * 0.5 - Math.max(0, -c.treasury / Math.max(1e-6, c.gdpNom || c.gdp)) * 0.5 - demandCost(c, 'military', 5) * DEMAND_COST_AI,
        run: (game, c) => { enactDemand(game, c, 'nationalist'); return `We meet the movement's demand: ${demandText(c, 'nationalist').toLowerCase()}.`; } },
      { label: 'Ban paramilitary groups', fx: {},
        ai: (game, c) => 0.5 - Math.max(0, c.ideo.auth) * 0.6 + (GOVS[c.gov].elections === 'free' ? 0.3 : 0),
        run: (game, c) => banMovement(game, c, 'nationalist', 'The paramilitary groups are banned and the police are sent after their leaders', 'The paramilitary groups are banned, but the police are busy elsewhere: the ban stays on paper for now') },
    ],
  },
  // ---------------------------------------------------- character-driven events
  {
    id: 'ministerScandal', kind: 'expression', title: 'A Minister Caught Out', weight: 1.1,
    cond: (game, c) => !!minister(c, m => m.traits.includes('corrupt') || m.loyalty < 35),
    setup: (game, c) => ({ min: minister(c, m => m.traits.includes('corrupt') || m.loyalty < 35).id }),
    speaker: (game, c, ctx) => charById(c, ctx.min),
    text: (game, c, ctx) => { const m = charById(c, ctx.min), p = m && postOf(c, m); return `Investigators have found that ${m ? m.name : 'a minister'}${p ? `, our ${CABINET_POSTS[p].name},` : ''} has been steering state contracts to friends. Only a handful of officials know, so far.`; },
    options: [
      { label: 'Dismiss them quietly', fx: { corruption: -4 }, ai: (game, c) => 0.5 + (evTrait(c, 'honest') || evTrait(c, 'reformer') ? 0.6 : 0), run: (game, c, ctx) => { const m = charById(c, ctx.min); const p = m && postOf(c, m); if (p) c.cabinet[p] = null; if (m && m.faction) c.factions[m.faction] = clamp(c.factions[m.faction] - 6, 0, 100); return 'The post is now vacant.'; } },
      { label: 'Make them pay it back', fx: { money: 0.002 }, ai: (game, c) => 0.5 + (c.treasury < 0 ? 0.3 : 0), run: (game, c, ctx) => { const m = charById(c, ctx.min); if (m) m.favor -= 10; } },
      { label: 'Protect them', fx: { corruption: 4 }, ai: (game, c) => 0.1 + (evTrait(c, 'corrupt') ? 0.9 : 0) + c.corruption / 150, run: (game, c, ctx) => { const m = charById(c, ctx.min); if (m) m.favor += 15; }, next: (game) => (game.rng.chance(0.45) ? { id: 'scandalBreaks', delay: game.rng.int(2, 6) } : null) },
    ],
  },
  {
    id: 'scandalBreaks', kind: 'expression', title: 'The Story Breaks', weight: 0, triggered: true,
    speaker: (game, c, ctx) => charById(c, ctx.min),
    text: (game, c, ctx) => { const m = charById(c, ctx.min); return `Every newspaper carries the same front page: the contracts scandal${m ? ` around ${m.name}` : ''}, and the government's cover-up. Opposition deputies demand answers.`; },
    options: [
      { label: 'Throw them to the wolves', fx: { approval: -4, corruption: -3 }, run: (game, c, ctx) => { const m = charById(c, ctx.min); const p = m && postOf(c, m); if (p) c.cabinet[p] = null; } },
      // A denial the papers can disprove: every paper not already friendly turns against the government, and the
      // approval follows through the press (arena.js), so a free press makes the lie dearer than a muzzled one.
      { label: 'Deny everything', fx: { approval: -3, legitimacy: -3 },
        run: (game, c) => { const B = (c.barons || []).filter(b => b.attitude < 0.3); for (const b of B) b.attitude = clamp(b.attitude - DENIAL_TURN, -1, 1);
          return B.length ? `${B.map(b => b.paper).join(', ')} ${B.length > 1 ? 'print' : 'prints'} the documents the next morning and ${B.length > 1 ? 'turn' : 'turns'} against us.` : 'No independent paper is left to disprove it.'; } },
      // The papers that ran the story lose half their readers and turn hostile, as censoring one does (arena.js).
      { label: 'Shut down the papers', fx: { freedom: -10, intelligentsia: -15, approval: -3 }, cond: (game, c) => !free(c) || c.emergency,
        run: (game, c) => { const B = (c.barons || []).filter(b => b.attitude < 0.3); for (const b of B) { b.reach *= 0.5; b.attitude = clamp(b.attitude - 0.3, -1, 1); } return B.length ? `${B.map(b => b.paper).join(', ')} ${B.length > 1 ? 'are' : 'is'} shut down; ${B.length > 1 ? 'they' : 'it'} will be back, angrier.` : 'There is no independent paper left to shut down.'; } },
    ],
  },
  {
    id: 'generalUltimatum', kind: 'expression', title: 'The General\'s Ultimatum', weight: 1,
    cond: (game, c) => c.generals.some(g => g.loyalty < 32),
    setup: (game, c) => ({ gen: c.generals.slice().sort((a, b) => a.loyalty - b.loyalty)[0].id }),
    speaker: (game, c, ctx) => charById(c, ctx.gen),
    text: (game, c, ctx) => { const g = charById(c, ctx.gen); return `General ${g ? g.name : 'commanding the garrison'} arrives unannounced with a list of demands. "The army has been neglected long enough. Give us what we need, or I cannot answer for my officers."`; },
    options: [
      { label: 'Make them Minister of Defense', fx: {}, ai: (game, c) => 0.3 + (evTrait(c, 'cautious') || evTrait(c, 'diplomat') ? 0.4 : 0), run: (game, c, ctx) => { const g = charById(c, ctx.gen); if (!g) return ''; c.generals = c.generals.filter(x => x !== g); const old = c.cabinet.defense; if (old && old.faction) c.factions[old.faction] = clamp(c.factions[old.faction] - 4, 0, 100); g.loyalty = 70; g.since = game.month; installMinister(c, 'defense', g); c.generals.push(makeGeneral(game, c)); return `${g.name} joins the cabinet.`; } },
      { label: 'Raise military spending by 1.5% of GDP', fx: { military: 10 }, ai: (game, c) => 0.4 + (evTrait(c, 'militarist') ? 0.8 : 0) + Math.max(0, c.ideo.auth) * 0.5, run: (game, c, ctx) => { c.policy.military = clamp(c.policy.military + 1.5, 0, 12); const g = charById(c, ctx.gen); if (g) g.favor += 25; } },
      // AI governments rarely pledge a bill their power base is against (they would have to break it).
      { label: 'Promise to consider it', fx: {}, ai: (game, c) => 0.3 + (evTrait(c, 'cunning') ? 0.4 : 0), run: (game, c, ctx) => { const g = charById(c, ctx.gen); if (g) g.favor += 10; }, next: { id: 'generalReturns', delay: 4 } },
      {
        label: 'Retire them on the spot', fx: { military: -8 }, ai: (game, c) => 0.1 + (evTrait(c, 'paranoid') || evTrait(c, 'cruel') ? 0.8 : 0) + Math.max(0, c.ideo.auth) * 0.4,
        run: (game, c, ctx) => {
          const g = charById(c, ctx.gen);
          if (!g) return '';
          if (c.factions.military < 45 && game.rng.chance(0.35)) { generalCoup(game, c, g); return 'The general refuses and marches on the capital!'; }
          c.generals = c.generals.filter(x => x !== g); c.generals.push(makeGeneral(game, c));
          return 'The general salutes stiffly and leaves.';
        },
      },
    ],
  },
  {
    id: 'generalReturns', kind: 'expression', title: 'The General Returns', weight: 0, triggered: true,
    speaker: (game, c, ctx) => charById(c, ctx.gen),
    text: (game, c, ctx) => { const g = charById(c, ctx.gen); return g ? `General ${g.name} is back. "You asked for time. Time is up."` : 'The general who threatened us has left the army.'; },
    options: [
      { label: 'Give the army its budget', fx: { military: 12 }, run: (game, c, ctx) => { c.policy.military = clamp(c.policy.military + 1.5, 0, 12); const g = charById(c, ctx.gen); if (g) g.favor += 25; } },
      {
        label: 'Call their bluff', fx: {},
        run: (game, c, ctx) => {
          const g = charById(c, ctx.gen);
          if (g && g.loyalty < 30 && game.rng.chance(0.45)) { generalCoup(game, c, g); return 'It was not a bluff.'; }
          if (g) g.favor -= 10;
          return 'The general backs down, for now.';
        },
      },
    ],
  },
  {
    id: 'ministerResigns', kind: 'expression', title: 'A Threat to Resign', weight: 0.8,
    cond: (game, c) => !!minister(c, m => m.loyalty < 25 || (m.frust || 0) >= 5),
    setup: (game, c) => ({ min: minister(c, m => m.loyalty < 25 || (m.frust || 0) >= 5).id }),
    speaker: (game, c, ctx) => charById(c, ctx.min),
    text: (game, c, ctx) => {
      const m = charById(c, ctx.min);
      if (!m) return 'A disaffected minister has drafted a resignation letter attacking the government\'s direction. Released to the press, it would be embarrassing.';
      const cause = m.goal && typeof goalSatisfaction === 'function' && (m.frust || 0) >= 5 ? ` The grievance is plain: ${goalSatisfaction(game, c, m)[1].toLowerCase()}.` : '';
      return `${m.name} has drafted a resignation letter attacking the government's direction.${cause} Released to the press, it would be embarrassing.`;
    },
    options: [
      // AI governments let a poor or hopelessly disloyal minister go, and buy back an able one, or one whose
      // interest group is part of the power base.
      { label: 'Accept the resignation', fx: { approval: -3 }, ai: (game, c, ctx) => { const m = charById(c, ctx.min); return 0.3 + (m ? Math.max(0, 6 - (m.skills.admin || 5)) * 0.15 + (m.loyalty < 15 ? 0.4 : 0) : 0.5); }, run: (game, c, ctx) => { const m = charById(c, ctx.min); const p = m && postOf(c, m); if (p) c.cabinet[p] = null; } },
      { label: 'Win them back with concessions', fx: { money: -0.001 }, ai: (game, c, ctx) => { const m = charById(c, ctx.min); return 0.3 + (m ? Math.max(0, (m.skills.admin || 5) - 4) * 0.15 + (m.faction && GOVS[c.gov].base[m.faction] ? 0.5 : 0) : 0); }, run: (game, c, ctx) => { const m = charById(c, ctx.min); if (m) { m.favor += 25; m.loyalty += 15; m.frust = 0; if (typeof rememberDeed === 'function') rememberDeed(game, m, 'goalMet', c.leader, 12); if (m.faction) c.factions[m.faction] = clamp(c.factions[m.faction] + 4, 0, 100); } } },
    ],
  },
  {
    id: 'debate', kind: 'expression', title: 'The Great Debate', weight: 1.2,
    cond: (game, c) => free(c) && !c.emergency && c.nextElection - game.month <= 8 && c.nextElection - game.month >= 1 && !!strongestOpposition(c) && !!strongestOpposition(c).leader,
    setup: (game, c) => ({ party: strongestOpposition(c).id }),
    speaker: (game, c, ctx) => { const p = c.parties.find(x => x.id === ctx.party) || strongestOpposition(c); return p ? p.leader : null; },
    text: (game, c, ctx) => { const p = c.parties.find(x => x.id === ctx.party) || strongestOpposition(c); return `With the election approaching, ${p && p.leader ? p.leader.name : 'the opposition leader'} of the ${p ? p.name : 'opposition'} challenges ${c.leader.name} to a live radio debate. The whole country will be listening.`; },
    options: [
      // AI governments weigh their chances: a leader who would win the debate attacks, one with a good
      // record defends it, and one who would lose on both counts declines.
      {
        label: 'Go on the attack', fx: {}, ai: (game, c, ctx) => 0.2 + Math.max(0, debateWinChance(c, ctx) - 0.4) * 3,
        run: (game, c, ctx) => {
          const p = c.parties.find(x => x.id === ctx.party) || strongestOpposition(c), mine = rulingPartyObj(c);
          if (!p) return '';
          const win = game.rng.chance(debateWinChance(c, ctx));
          if (win) { mine.boost += 0.25; return `${c.leader.name} wins the debate decisively.`; }
          p.boost += 0.25; return `${c.leader.name} is outclassed. The opposition surges.`;
        },
      },
      {
        label: 'Stick to the economic record', fx: {}, ai: (game, c) => 0.2 + (debateGoodRecord(c) ? 1.2 : 0),
        run: (game, c, ctx) => {
          const p = c.parties.find(x => x.id === ctx.party) || strongestOpposition(c), mine = rulingPartyObj(c);
          if (debateGoodRecord(c)) { mine.boost += 0.2; return 'Voters like what they hear about the economy.'; }
          if (p) p.boost += 0.15;
          return 'The record is hard to defend.';
        },
      },
      { label: 'Decline the debate', fx: { approval: -2 }, ai: (game, c, ctx) => 0.1 + (!debateGoodRecord(c) && debateWinChance(c, ctx) < 0.35 ? 0.8 : 0), run: (game, c, ctx) => { const p = c.parties.find(x => x.id === ctx.party) || strongestOpposition(c); if (p) p.boost += 0.1; } },
    ],
  },
  {
    id: 'manifesto', kind: 'expression', title: 'A Dissident\'s Manifesto', weight: 1,
    cond: (game, c) => (c.dissidents || []).some(d => d.popularity > 25),
    setup: (game, c) => ({ dis: c.dissidents.slice().sort((a, b) => b.popularity - a.popularity)[0].id }),
    speaker: (game, c, ctx) => charById(c, ctx.dis),
    text: (game, c, ctx) => { const d = charById(c, ctx.dis); return `Copies of a manifesto by ${d ? d.name : 'a prominent dissident'} are passing from hand to hand, demanding ${d && d.ideo.auth < 0 ? 'free elections and a free press' : 'an end to the regime\'s corruption'}. Students are reading it aloud in the squares.`; },
    options: [
      { label: 'Arrest the author', fx: { intelligentsia: -10, freedom: -6 }, ai: (game, c) => 0.05 + Math.max(0, c.ideo.auth) * 1.2 + (evTrait(c, 'paranoid') ? 0.5 : 0), run: (game, c, ctx) => { const d = charById(c, ctx.dis); if (!d) return ''; c.dissidents = c.dissidents.filter(x => x !== d); adjust(c, { unrest: d.popularity > 45 ? 10 : -5 }); return d.popularity > 45 ? 'Their followers riot.' : 'The movement loses its voice.'; } },
      { label: 'Open a dialogue', fx: { freedom: 4, intelligentsia: 6 }, ai: (game, c) => 0.3 + Math.max(0, -c.ideo.auth) * 1.4 + (evTrait(c, 'reformer') ? 0.5 : 0) + (GOVS[c.gov].elections === 'free' ? 0.4 : 0), run: (game, c, ctx) => { const d = charById(c, ctx.dis); if (d) d.popularity *= 0.6; }, next: { id: 'dialogue', delay: 6 } },
      { label: 'Ignore it', fx: {}, ai: (game, c) => 0.5, run: (game, c, ctx) => { const d = charById(c, ctx.dis); if (d) d.popularity += 10; } },
    ],
  },
  {
    id: 'dialogue', kind: 'expression', title: 'The Round Table', weight: 0, triggered: true,
    speaker: (game, c, ctx) => charById(c, ctx.dis),
    text: (game, c, ctx) => { const d = charById(c, ctx.dis); return `${d ? d.name : 'The dissidents'} and the government's delegates have talked for months. They now propose a deal: legal opposition parties and elections within a year, in exchange for an end to the protests.`; },
    options: [
      { label: 'Accept: begin a democratic transition', fx: { approval: 8, intelligentsia: 15 }, run: (game, c) => { const to = c.gov === 'absMonarchy' ? 'constMonarchy' : 'democracy'; startCarriedBid(game, c, to, { months: 6, name: 'The government that agreed to it, and the crowds that asked', w: 0.35 }); return `A commission begins drafting the constitution of a ${GOVS[to].name}: in six months it goes to a vote, if the old order does not stop it.`; } },
      // A gesture: the liberal movement cools a little, and the dissident keeps the stage.
      { label: 'Offer token reforms', fx: { freedom: 5 }, run: (game, c) => { evMoveShift(c, 'liberal', 0, -6); return 'The liberal movement waits to see whether the reforms are real.'; } },
      // The opposition learns that talking gets nowhere: the liberal movement grows angrier and the dissident more popular.
      { label: 'Break off the talks', fx: { unrest: 8, intelligentsia: -15 }, run: (game, c, ctx) => { evMoveShift(c, 'liberal', 2, 12); const d = charById(c, ctx.dis); if (d) d.popularity = clamp((d.popularity || 0) + 10, 0, 100); return 'The liberal movement concludes that talking gets nowhere.'; } },
    ],
  },
  {
    id: 'petition', kind: 'expression', title: 'A Petition to the Government', weight: 1.1,
    cond: (game, c) => !c.reform && !!petitionTarget(c),
    text: (game, c) => { const t = petitionTarget(c); return `Leaders of the ${FACTIONS[t.f].name.toLowerCase()} have delivered a petition with thousands of signatures. They demand a new law: ${LAW_CATS[t.cat].opts[t.opt].name.toLowerCase()} (${LAW_CATS[t.cat].opts[t.opt].desc.toLowerCase()}) and warn that their patience is wearing thin.`; },
    options: [
      { label: 'Put their bill before the government', fx: {}, run: (game, c) => { const t = petitionTarget(c); if (!t) return ''; proposeLaw(game, c, t.cat, t.opt, true); c.factions[t.f] = clamp(c.factions[t.f] + 8, 0, 100); return 'The bill is introduced at no cost in political capital. Follow it in the Politics tab.'; } },
      // A real promise (laws.js): the group waits a year for the bill. Putting it forward keeps it, even if the vote fails;
      // no bill by the deadline breaks it (loyalty, the leader's memory, a higher price next time).
      // AI governments rarely pledge a bill their power base is against (they would have to break it).
      { label: 'Promise to consider it', fx: {}, ai: (game, c) => { const t = petitionTarget(c); return t && pledgeWelcome(c, t.cat, t.opt) ? 1 : 0.25; }, run: (game, c) => { const t = petitionTarget(c); if (!t) return ''; c.factions[t.f] = clamp(c.factions[t.f] + 3, 0, 100);
          makePromise(game, c, t.f, { kind: 'law', cat: t.cat, opt: t.opt, until: game.month + PROMISE.CONSIDER });
          return `The ${FACTIONS[t.f].name} will wait until ${gameDate(game, game.month + PROMISE.CONSIDER)} for the bill. If none comes by then, they will count it a broken promise.`; } },
      // The group's own movement (labour for the workers, the liberals for the intelligentsia, ...) takes the refusal to heart.
      { label: 'Refuse', fx: {}, run: (game, c) => { const t = petitionTarget(c); if (!t) return ''; c.factions[t.f] = clamp(c.factions[t.f] - 10, 0, 100); c.unrest = clamp(c.unrest + 4, 0, 100); const k = Object.keys(MOVEMENT_IG).find(m => MOVEMENT_IG[m] === t.f); if (k) { evMoveShift(c, k, 1, 8); return `The ${MOVEMENTS[k].name} takes the refusal to heart.`; } return ''; } },
    ],
  },
  // ---- Constitutional crises
  {
    id: 'termLimit', kind: 'expression', title: 'The Question of a Third Term', weight: 3,
    cond: (game, c) => GOVS[c.gov].elections === 'free' && c.leader.role === 'leader' && game.month - (c.leader.since || 0) >= 96 && !getFlag(game, 'term:' + c.leader.id),
    speaker: (game, c) => c.cabinet.chief || null,
    text: (game, c) => `${c.leader.name} has led the nation for ${Math.floor((game.month - (c.leader.since || 0)) / 12)} years, and the constitution allows no more. Loyalists are drafting an amendment; the courts and the press are watching.`,
    options: [
      { label: 'Respect the limit: step aside for a successor', ai: (game, c) => 2.2 - (c.leader.ambition || 50) / 50, fx: { legitimacy: 8, intelligentsia: 6 }, run: (game, c) => { const old = c.leader.name, oldId = c.leader.id; c.leader = makeLeader(game, c); setFlag(game, 'term:' + oldId); return `${old} retires to applause. ${c.leader.name} takes over.`; } },
      { label: 'Amend the constitution', ai: (game, c) => (c.leader.ambition || 50) / 60 * c.approval / 55, fx: { legitimacy: -12, intelligentsia: -15 }, run: (game, c) => { const lib = ensureMovements(c).liberal; if (lib) { lib.support = clamp(lib.support + 2, 0, 100); lib.radicalism = clamp(lib.radicalism + 10, 0, 100); } setFlag(game, 'term:' + c.leader.id); scheduleEvent(game, 'impeachment', 8, { why: 'term' }); return 'The amendment passes, narrowly. The opposition vows to fight on.'; } },
      { label: 'Suspend the limit under emergency powers', ai: (game, c) => (c.leader.ambition || 50) / 100 * c.factions.military / 70 * (c.ideo.auth + 1) * 0.6, fx: { legitimacy: -20, freedom: -10, military: 5 }, run: (game, c) => { setFlag(game, 'term:' + c.leader.id); c.emergency = true; scheduleEvent(game, 'exception', 10, {}); return 'A state of emergency is declared. Elections are postponed.'; } },
    ],
  },
  {
    id: 'impeachment', kind: 'expression', title: 'Impeachment Proceedings', weight: 1.5,
    cond: (game, c) => GOVS[c.gov].elections === 'free' && c.approval < 30 && c.legitimacy < 55,
    speaker: (game, c) => { const p = c.parties.find(x => x.id !== c.rulingParty && x.leader); return p ? p.leader : null; },
    text: (game, c, ctx) => `${ctx.why === 'term' ? 'Outraged by the term-limit amendment, the' : 'With the government\'s approval collapsing, the'} opposition has moved to impeach ${c.leader.name}. Parliament will vote within weeks.`,
    options: [
      { label: 'Fight the vote in parliament', fx: {}, run: (game, c) => {
        const seats = c.lastElection && !c.lastElection.sham ? seatsOf(c.lastElection) : {};
        const mine = (seats[c.rulingParty] || 0) + ((c.coalition && c.coalition.partners) || []).reduce((t, p) => t + (seats[p.id] || 0), 0);
        const chance = clamp(mine / 200 + 0.15 + (c.approval - 30) / 100, 0.1, 0.9);
        if (game.rng.chance(chance)) { adjust(c, { legitimacy: -5 }); return `The motion fails: ${c.leader.name} survives, bruised.`; }
        const old = c.leader.name; c.leader = makeLeader(game, c); adjust(c, { stability: -8, legitimacy: 5 });
        return `Impeached. ${old} is removed from office; ${c.leader.name} takes over.`;
      } },
      { label: 'Resign with dignity', fx: { stability: 4, approval: 6 }, run: (game, c) => { const old = c.leader.name; c.leader = makeLeader(game, c); return `${old} resigns. ${c.leader.name} forms a new government.`; } },
      { label: 'Dissolve parliament and call elections', fx: { legitimacy: -10, stability: -4 }, run: (game, c) => { c.nextElection = Math.min(c.nextElection, game.month + 3); return 'Parliament is dissolved. The country votes in three months.'; } },
    ],
  },
  {
    id: 'succession', kind: 'expression', title: 'A Disputed Succession', weight: 2,
    cond: (game, c) => c.gov === 'absMonarchy' && !c.regency && c.leader.age >= 66 && c.heir && (c.generals || []).length > 0 && !getFlag(game, 'succ:' + c.leader.id),
    speaker: (game, c) => c.heir,
    text: (game, c) => { const gen = (c.generals || []).slice().sort((a, b) => b.ambition - a.ambition)[0]; return `${c.leader.name} is ${c.leader.age} and failing. The court whispers that ${c.heir.name}, aged ${c.heir.age}, is not ready, and ${gen.name} lets it be known that the army would prefer a firmer hand.`; },
    options: [
      { label: 'Confirm the heir before the court', fx: { legitimacy: 6, military: -6, clergy: 4 }, run: (game, c) => { setFlag(game, 'succ:' + c.leader.id); if (c.heir) c.heir.loyalty = clamp(c.heir.loyalty + 15, 0, 100); } },
      { label: 'Name the general as successor', fx: { military: 12, legitimacy: -10, clergy: -8 }, run: (game, c) => { setFlag(game, 'succ:' + c.leader.id); const gen = (c.generals || []).slice().sort((a, b) => b.ambition - a.ambition)[0]; if (!gen) return ''; c.generals = c.generals.filter(x => x !== gen); gen.role = 'heir'; c.heir = gen; return `${gen.name} is proclaimed heir. The old dynasty's partisans seethe.`; } },
      { label: 'Grant a constitution to secure the throne', fx: { intelligentsia: 12, legitimacy: 4 }, run: (game, c) => { setFlag(game, 'succ:' + c.leader.id); startCarriedBid(game, c, 'constMonarchy', { months: 4, name: 'The crown, which grants it', w: 0.45 }); return 'The crown promises a constitution: in four months a charter is to be drafted and proclaimed, and the court that would lose by it has that long to stop it.'; } },
    ],
  },
  {
    id: 'exception', kind: 'expression', title: 'The State of Exception', weight: 2,
    cond: (game, c) => c.emergency && GOVS[c.gov].elections === 'free',
    speaker: (game, c) => c.cabinet.interior || null,
    text: () => 'The emergency was meant to last weeks. It has lasted months. Judges are refusing to sign decrees, and generals ask whether the constitution still binds them.',
    options: [
      { label: 'Lift the emergency and restore the constitution', ai: (game, c) => 0.6 + c.legitimacy / 80, fx: { legitimacy: 8, intelligentsia: 8, unrest: 4 }, run: (game, c) => { c.emergency = false; } },
      { label: 'Extend it another year', fx: { legitimacy: -6, freedom: -5 }, run: (game, c) => { scheduleEvent(game, 'exception', 12, {}); } },
      { label: 'Suspend the constitution for good', ai: (game, c) => c.factions.military / 100 * (c.ideo.auth + 1) * 0.7 * (c.leader.ambition || 50) / 60, fx: { military: 8, intelligentsia: -20 }, run: (game, c) => { c.emergency = false; const to = c.ideo.econ < -0.3 ? 'communist' : c.ideo.econ > 0.3 ? 'fascist' : 'junta'; startCarriedBid(game, c, to, { months: 2, kind: 'force', name: 'The officers and police already in the streets under the emergency', w: 0.35 }); return `The constitution is to be suspended for good: the officers and police have two months to make a ${GOVS[to].name} of the republic, against those who will resist.`; } },
    ],
  },
  {
    id: 'summit', chance: true, kind: 'shock', title: 'An Invitation to a Summit', weight: 0.9,
    cond: (game, c) => game.countries.some(o => o.alive && o.id !== c.id && relation(game, c.id, o.id) > 0 && !atWarWith(game, c.id, o.id)),
    setup: (game, c) => ({ other: game.rng.pick(game.countries.filter(o => o.alive && o.id !== c.id && relation(game, c.id, o.id) > 0 && !atWarWith(game, c.id, o.id))).id }),
    speaker: (game, c, ctx) => { const o = game.countries[ctx.other]; return o ? o.leader : null; },
    text: (game, c, ctx) => { const o = game.countries[ctx.other]; return `${o ? leaderLine(o) : 'A foreign leader'} of the ${o ? formalName(o) : 'neighboring state'} invites ${c.leader.name} to a summit at a lakeside villa. "Our nations have more in common than our newspapers admit."`; },
    options: [
      {
        label: 'Attend and negotiate', fx: { money: -0.0005 }, ai: (game, c) => 0.4 + (evTrait(c, 'diplomat') || evTrait(c, 'charismatic') ? 0.6 : 0),
        run: (game, c, ctx) => {
          const o = game.countries[ctx.other];
          if (!o || !o.alive) return 'Their government has since fallen.';
          const good = game.rng.chance(clamp(0.45 + (c.leader.skills.diplo - 5) * 0.07 + (o.leader.skills.diplo - 5) * 0.04, 0.1, 0.9));
          if (!good) { addRel(game, c.id, o.id, 5); return 'Pleasant, but nothing comes of it.'; }
          addRel(game, c.id, o.id, 20);
          if (!c.trade.includes(o.id)) { c.trade.push(o.id); o.trade.push(c.id); return 'A breakthrough: relations +20 and a trade agreement.'; }
          return 'A breakthrough: relations +20.';
        },
      },
      { label: 'Send the Foreign Minister', fx: {}, ai: (game, c) => 0.5 + (evTrait(c, 'cautious') ? 0.3 : 0), cond: (game, c) => !!c.cabinet.foreign, run: (game, c, ctx) => { const o = game.countries[ctx.other], fm = c.cabinet.foreign; if (!o || !o.alive || !fm) return ''; addRel(game, c.id, ctx.other, 4 + fm.skills.diplo); return `Relations +${4 + fm.skills.diplo}.`; } },
      { label: 'Decline', fx: {}, ai: (game, c) => 0.2 + (evTrait(c, 'paranoid') ? 0.5 : 0) + Math.max(0, c.ideo.auth) * 0.3, run: (game, c, ctx) => { const o = game.countries[ctx.other]; if (!o || !o.alive) return ''; addRel(game, c.id, ctx.other, -8); return 'Relations −8.'; } },
    ],
  },
  {
    id: 'heirTrouble', kind: 'shock', title: 'The Heir Misbehaves', weight: 0.8,
    cond: (game, c) => !!c.heir && c.heir.age >= 16,
    speaker: (game, c) => c.heir,
    text: (game, c) => `${c.heir ? c.heir.name : 'The heir'} has been seen in gambling dens and has run up debts across the capital. The court is scandalized.`,
    options: [
      // The heir's creditors in the capital (moneylenders, landlords and the owners of the gambling dens) are paid.
      // AI courts: a corrupt ruler, or a court with money and a muzzled press, pays and hushes it up; a
      // martial or authoritarian one sends the heir to the academy; only a corrupt court lets the heir be.
      { label: 'Pay the debts and hush it up', fx: { money: -0.002, legitimacy: -2 }, ai: (game, c) => 0.3 + (evTrait(c, 'corrupt') ? 0.6 : 0) + (c.treasury > 0 ? 0.3 : 0) + (!free(c) ? 0.2 : 0),
        run: (game, c) => spendInCapital(game, c, 0.002, ['capitalists', 'landowners', 'clerks']) > 0 ? `The moneylenders of ${capitalName(game, c)} are paid in full, and keep quiet.` : '' },
      { label: 'Send them to military academy', fx: { legitimacy: 2 }, ai: (game, c) => 0.6 + Math.max(0, c.ideo.auth) * 0.6 + 0.5 * (GOVS[c.gov].base.military || 0), run: (game, c) => { if (!c.heir) return ''; if (!c.heir.traits.includes('militarist') && !c.heir.traits.includes('cautious') && c.heir.traits.length < 3) c.heir.traits.push('militarist'); c.heir.skills.mil = clamp(c.heir.skills.mil + 2, 1, 10); return 'The heir returns disciplined and martial.'; } },
      { label: 'Let them be', fx: { legitimacy: -4 }, ai: (game, c) => 0.05 + (evTrait(c, 'corrupt') ? 0.3 : 0), run: (game, c) => { if (!c.heir) return ''; if (!c.heir.traits.includes('corrupt') && !c.heir.traits.includes('honest') && c.heir.traits.length < 3) c.heir.traits.push('corrupt'); return 'The heir grows up spoiled.'; } },
    ],
  },
];

function eventById(id) { return EVENTS.find(e => e.id === id); }

function presentEvent(game, c, ev, ctx) {
  ctx = ctx || {};
  if (ev.setup && !ctx._setup) ctx = Object.assign({}, ev.setup(game, c, ctx), ctx, { _setup: true });
  const sp = ev.speaker ? ev.speaker(game, c, ctx) : null;
  game.pending.push({ type: 'event', id: ev.id, ctx, text: ev.text(game, c, ctx), charId: sp ? sp.id : null });
  if (ev.once) setFlag(game, 'seen:' + ev.id);
}

// Scheduled and chained events fire first; otherwise there is a chance of a random one.
function runScheduledEvents(game, c) {
  if (!game.scheduled || !game.scheduled.length) return;
  const mine = e => e.cid == null || e.cid === game.player;
  const due = game.scheduled.filter(e => mine(e) && e.month <= game.month);
  game.scheduled = game.scheduled.filter(e => !due.includes(e));
  for (const d of due) {
    const ev = eventById(d.id);
    if (ev && (!ev.cond || !ev.condOnSchedule || ev.cond(game, c, d.ctx))) presentEvent(game, c, ev, d.ctx);
  }
}

// Event cadence (ROADMAP, "Content density", step 2): a quiet nation hears from the world more
// often. The chance of an everyday event each month starts at the old 8% and rises once a nation
// has gone a few months with nothing to decide, so a stable, well-run nation no longer sits for
// years with no choice to make. The player's count resets on anything put to them (an event, an
// election, a crisis, an offer); an AI nation's on any event it answers (arena.js). Same rule for
// both (rule 6, the owner's decision).
// CHANCE_BOOST: once a nation is quiet, chances to take (`chance: true`) weigh this much more in the draw.
const EVENT_CADENCE = { BASE: 0.08, QUIET_AFTER: 3, RAMP: 0.03, MAX: 0.35, CHANCE_BOOST: 3 };
// What the player is asked to decide (the pending items with a choice in them).
const DECISION_TYPES = new Set(['event', 'election', 'movement', 'uprising', 'civilWarChoice', 'secession', 'deposed', 'allyCall', 'peaceOffer', 'blocInvite', 'payCrisis', 'debtCrisis', 'currencyRun', 'bankRescue', 'firmRescue', 'diploOffer', 'powerCrisis']);
// Months since the player last had something to decide.
function quietMonths(game) { return Math.max(0, game.month - (game.lastDecision != null ? game.lastDecision : 0)); }
// The monthly chance of an everyday event after this many quiet months.
function cadenceChance(quiet) {
  const q = quiet - EVENT_CADENCE.QUIET_AFTER;
  return q > 0 ? Math.min(EVENT_CADENCE.MAX, EVENT_CADENCE.BASE + EVENT_CADENCE.RAMP * q) : EVENT_CADENCE.BASE;
}
function playerEventChance(game) { return cadenceChance(quietMonths(game)); }
// An AI nation's: months since it last answered an event.
function aiEventChance(game, c) { return cadenceChance(aiQuietMonths(game, c)); }
// An event's weight in the draw: a quiet nation meets chances to take more often than fires to put out.
function cadenceWeight(ev, quiet) { return ev.weight * (ev.chance && quiet > EVENT_CADENCE.QUIET_AFTER ? EVENT_CADENCE.CHANCE_BOOST : 1); }
function aiQuietMonths(game, c) { return Math.max(0, game.month - (c.lastEvent != null ? c.lastEvent : 0)); }
// Called at the end of each step: a decision put to the player this step resets the quiet count.
function noteDecisions(game) {
  if (game.player < 0) return;
  for (const p of game.pending) if (DECISION_TYPES.has(p.type)) { game.lastDecision = game.month; return; }
}

function maybeEvent(game, c) {
  const cands = EVENTS.filter(e => !e.triggered && !game.lastEvents.includes(e.id) && !(e.once && getFlag(game, 'seen:' + e.id)) && e.cond(game, c));
  if (!cands.length) return;
  const quiet = quietMonths(game);
  const ev = game.rng.weighted(cands, e => cadenceWeight(e, quiet));
  game.lastEvents.push(ev.id);
  if (game.lastEvents.length > 26) game.lastEvents.shift();
  presentEvent(game, c, ev, {});
}

function eventOptions(game, c, item) {
  const ev = eventById(item.id);
  return ev.options.map((o, i) => ({ o, i })).filter(x => !x.o.cond || x.o.cond(game, c, item.ctx));
}

function resolveEvent(game, item, optIndex) {
  const ev = eventById(item.id);
  const c = game.countries[game.player];
  const opt = ev.options[optIndex];
  adjust(c, opt.fx || {});
  const extra = opt.run ? opt.run(game, c, item.ctx) : '';
  if (typeof reconcileDebtHolders === 'function') reconcileDebtHolders(game, c);
  if (opt.flag) setFlag(game, opt.flag);
  const next = typeof opt.next === 'function' ? opt.next(game, c, item.ctx) : opt.next;
  if (next) scheduleEvent(game, next.id, next.delay || 0, Object.assign({}, item.ctx, next.ctx || {}, { _setup: false }));
  logNews(game, `${ev.title}: ${opt.label}.${extra ? ' ' + extra : ''}`, 'event', [c.id]);
  return extra || '';
}
