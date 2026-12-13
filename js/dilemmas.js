'use strict';
// Crises as political dilemmas (ROADMAP, "Political economy", step 2). A crisis is
// not settled by a fixed rule: the government chooses, and every option costs
// someone. The player chooses in a dialog that shows who gains and who loses; AI
// governments choose by their politics, from the same numbers.
//
// First dilemma: the banks fail (credit.js, bankingCrisis). Once in each crisis,
// while lending is frozen, a government with private banks chooses:
// - bail them out: the treasury recapitalizes the banks and lending resumes in a
//   third of the time. Bankers and owners are relieved; workers ask why the banks
//   were rescued and they were not.
// - nationalize them: the state takes the banks over (the "State banks" law, with
//   every interest group's reaction to that law), recapitalizes them, and their
//   owners lose their stake. Lending resumes in half the time, directed by the
//   state from then on.
// - let them fail: no public money. The failed banks' owners lose their stake and
//   lending stays frozen for the whole crisis, so the slump runs its course and
//   lands on whoever loses their job.

const RESCUE = {
  BAIL_FASTER: 3,    // a bailout cuts the months of frozen lending to a third
  NAT_FASTER: 2,     // nationalization cuts them to a half
  OWNER_LOSS: 0.15,  // the share of the owning classes' savings lost with the banks they own
  BAIL_FX: { workers: -6, business: 6 },
  OWNERS: ['capitalists', 'landowners'],
};
const RESCUE_OPTS = {
  bailout: { name: 'Bail out the banks', short: 'bails out its banks' },
  nationalize: { name: 'Nationalize the banks', short: 'nationalizes its banks' },
  fail: { name: 'Let them fail', short: 'lets its failing banks go under' },
};

// What actually happened after a choice (Political economy, step 1c): the player's choices keep a
// picture of the nation as it was when they were made, so the Economy tab can show what has
// changed since: each interest group's loyalty, support, stability, jobs and living standards.
function choiceSnapshot(game, c) {
  if (!isPlayer(game, c)) return undefined;
  const E = c.econ || {};
  return { factions: Object.assign({}, c.factions), support: c.support, stability: c.stability, unemployment: E.unemployment || 0, sol: E.avgSol || 0 };
}

// The changes since a snapshot, the biggest by clout first. Read-only.
function sinceChoice(game, c, then) {
  if (!then || !then.factions) return null;
  const E = c.econ || {}, clout = interestClout(c), groups = [];
  for (const f of FACTION_KEYS) {
    if (then.factions[f] == null || c.factions[f] == null) continue;
    const d = c.factions[f] - then.factions[f];
    if (Math.abs(d) >= 0.5) groups.push({ key: f, name: FACTIONS[f].name, icon: FACTIONS[f].icon, then: then.factions[f], now: c.factions[f], delta: d, clout: clout[f] || 0 });
  }
  groups.sort((a, b) => Math.abs(b.delta) * b.clout - Math.abs(a.delta) * a.clout);
  return { groups, support: [then.support, c.support], stability: [then.stability, c.stability], unemployment: [then.unemployment, E.unemployment || 0], sol: [then.sol, E.avgSol || 0] };
}

// Is there a choice to make? A banking crisis, private banks, and no choice made yet in this crisis.
function rescueOpen(c) {
  const E = c && c.econ;
  return !!(E && E.bankCrisis > 0 && c.laws && c.laws.banking !== 'state' && E.credit != null && E.bankCap != null && !(E.rescue && E.rescue.at === E.lastCrisis));
}

// What recapitalizing the banks costs the treasury (in the national currency, $B).
function rescueCost(c) {
  const E = c.econ;
  return Math.max(0, E.credit * CREDIT.CAP_TARGET - E.bankCap) / 1e6 * (E.pl || 1);
}

// The owning classes' savings (raw units), which they lose a share of when their banks go.
function ownersWealth(game, c) {
  let w = 0;
  for (const p of provincesOf(game, c.id)) if (p.wealth && p.pops) for (const t of RESCUE.OWNERS) w += (p.wealth[t] || 0) * (p.pops[t] || 0);
  return w;
}

// Each option as the government sees it before choosing: what it costs, how soon lending
// resumes, and how each interest group's loyalty moves at once (the support meter's change
// included). Read-only.
function rescueOptions(game, c) {
  if (!rescueOpen(c)) return [];
  const E = c.econ, clout = interestClout(c), cost = rescueCost(c), gdp = Math.max(1e-6, c.gdpNom || c.gdp);
  const months = Math.ceil(E.bankCrisis);
  const reaction = fx => {
    const after = Object.assign({}, c.factions), groups = [];
    for (const f of FACTION_KEYS) {
      const d = fx[f] || 0;
      if (!d) continue;
      const now = c.factions[f] == null ? 50 : c.factions[f];
      after[f] = clamp(now + d, 0, 100);
      groups.push({ key: f, name: FACTIONS[f].name, icon: FACTIONS[f].icon, clout: clout[f] || 0, now, after: after[f], delta: after[f] - now });
    }
    groups.sort((a, b) => Math.abs(b.delta) * b.clout - Math.abs(a.delta) * a.clout);
    return { groups, support: winnersMeter(c, after, clout) - winnersMeter(c, c.factions, clout) };
  };
  // Nationalization moves loyalty as the law change does (enactLaw: 0.6 of each group's preference).
  const natFx = {};
  for (const f of FACTION_KEYS) natFx[f] = lawPreference(c, 'banking', 'state', f) * WINNERS.REACTION;
  const owners = ownersWealth(game, c) > 0;
  return [
    Object.assign({ key: 'bailout', cost, months: Math.ceil(months / RESCUE.BAIL_FASTER), ownersLose: false }, reaction(RESCUE.BAIL_FX)),
    Object.assign({ key: 'nationalize', cost, months: Math.ceil(months / RESCUE.NAT_FASTER), ownersLose: owners }, reaction(natFx)),
    Object.assign({ key: 'fail', cost: 0, months, ownersLose: owners }, reaction({})),
  ].map(o => Object.assign(o, RESCUE_OPTS[o.key], { costShare: o.cost / gdp }));
}

// Carry out the choice. Its cost is the money and the losses themselves, for the player and the AI alike
// (free is kept for callers' compatibility and changes nothing).
function rescueBanks(game, c, key, free) {
  if (!rescueOpen(c)) return { ok: false, msg: c && c.econ && c.econ.bankCrisis > 0 ? 'The choice has been made for this crisis.' : 'The banks are not in crisis.' };
  if (!RESCUE_OPTS[key]) return { ok: false, msg: 'No such option.' };
  const E = c.econ, player = isPlayer(game, c);
  E.rescue = { at: E.lastCrisis, choice: key, month: game.month, then: choiceSnapshot(game, c) };
  let msg;
  if (key === 'fail') {
    loseOwnersStake(game, c);
    if (E.credit > 0) E.credit *= 0.9;
    if (E.bankCap != null && E.credit > 0) E.bankCap = Math.max(E.bankCap, E.credit * 0.045);
    // The banks no one saves shut their doors for good (14b step 6): real counters, real clerks.
    const shut = typeof closeBankCounters === 'function' ? closeBankCounters(game, c, BANK_SHUT.LET_FAIL[c.laws.banking] || BANK_SHUT.LET_FAIL.regulated, 'as the failed banks are wound up') : 0;
    msg = `No public money for the banks. Their owners lose their stake${shut ? `, ${shut} bank counter${shut === 1 ? '' : 's'} close for good` : ''}, and lending stays frozen for ${Math.ceil(E.bankCrisis)} more months.`;
  } else {
    const need = Math.max(0, E.credit * CREDIT.CAP_TARGET - E.bankCap), cost = need / 1e6 * (E.pl || 1);
    E.bankCap += need;
    if (typeof adjustTreasury === 'function') adjustTreasury(game, c, -cost);
    else {
      c.treasury -= cost;
      if (typeof reconcileDebtHolders === 'function') reconcileDebtHolders(game, c);
    }
    if (key === 'bailout') {
      E.bankCrisis = Math.ceil(E.bankCrisis / RESCUE.BAIL_FASTER);
      adjust(c, RESCUE.BAIL_FX);
      msg = `The banks are recapitalized for ${fmtMoney(cost)}. Lending will resume soon. Workers ask why bankers were rescued and they weren't.`;
    } else {
      loseOwnersStake(game, c);
      // The counters themselves become the state's (14b step 6): every bank's levels, a named firm's too.
      banksToState(game, c);
      E.bankCrisis = Math.ceil(E.bankCrisis / RESCUE.NAT_FASTER);
      // The takeover is a decree, not a bill: a reform in parliament on another law carries on.
      const reform = c.reform && c.reform.cat !== 'banking' ? c.reform : null;
      enactLaw(game, c, 'banking', 'state');
      if (reform) c.reform = reform;
      msg = `The state takes over the banks and recapitalizes them for ${fmtMoney(cost)}. Their owners lose their stake; from now on the state directs lending.`;
    }
  }
  logNews(game, `${c.name} ${RESCUE_OPTS[key].short}.`, 'econ', [c.id]);
  if (player) toastPlayer(game, msg, key === 'fail' ? 'bad' : 'info');
  return { ok: true, msg };
}

// Nationalizing the banks takes the banks: each bank building's levels become the state's, and the
// named firms that held counters lose them (their owners' stake is what loseOwnersStake takes).
function banksToState(game, c) {
  let n = 0;
  for (const p of provincesOf(game, c.id)) for (const b of p.buildings) if (b.t === 'bank' && b.level > 0) {
    n += b.level - (b.stateLvl || 0);
    b.stateLvl = b.level;
    delete b.own;
  }
  if (game.stats && n) game.stats.bankCountersTaken = (game.stats.bankCountersTaken || 0) + n;
  return n;
}

function loseOwnersStake(game, c) {
  for (const p of provincesOf(game, c.id)) if (p.wealth) for (const t of RESCUE.OWNERS) if (p.wealth[t] != null) p.wealth[t] *= 1 - RESCUE.OWNER_LOSS;
}

// The AI's choice, by its politics: the change in support each option brings (through
// its power base and the groups by clout), the cost to a treasury that may already be
// deep in debt, the ruling ideology (the left takes the banks over, market liberals let
// them fail), and how much a long credit freeze would hurt.
function rescueScores(game, c) {
  const opts = rescueOptions(game, c);
  if (!opts.length) return [];
  const lean = econLean(c), debt = Math.max(0, -c.treasury) / Math.max(1e-6, c.gdpNom || c.gdp);
  // Lending frozen for longer: worse the more the economy runs on credit.
  const E = c.econ, credit = E.credit / Math.max(1, yearlyOf(E.gdpRealM || E.gdpM));
  return opts.map(o => {
    let s = o.support - o.costShare * 100 * (0.6 + debt * 1.5) - o.months * credit * 0.6;
    if (o.key === 'nationalize') s += -lean * 6 - 1.5;
    if (o.key === 'fail') s += Math.max(0, lean) * 3;
    if (o.key !== 'fail' && debt > 1.1) s -= 20; // no one lends to rescue the banks of a state this indebted
    return { key: o.key, score: s, opt: o };
  }).sort((a, b) => b.score - a.score);
}

// AI governments decide within a few months of the crash (monthly, from aiPolicy).
function aiBankRescue(game, c) {
  if (!rescueOpen(c) || !game.rng.chance(perStepChance(0.35))) return;
  const S = rescueScores(game, c);
  if (S.length) rescueBanks(game, c, S[0].key, true);
}

// The player's alert and dialog: once per crisis, when it breaks.
function offerRescue(game, c) {
  if (isPlayer(game, c) && rescueOpen(c) && !game.pending.some(p => p.type === 'bankRescue')) game.pending.push({ type: 'bankRescue' });
}

// Third dilemma (14b step 6): a firm too big to fail is failing (firms.js, firmTooBig: a large share of
// the nation's jobs outside farming, of its bank counters, or loans whose loss would wipe out the banks'
// capital). The government chooses, the player in a dialog and AI governments by their politics, from
// the same numbers:
// - bail it out: the treasury pays its creditors and covers its overdraft; in return the state takes
//   works worth what it paid (at what a level costs to build, up to half the firm). The firm goes on.
// - nationalize it: the treasury pays its creditors and the whole firm becomes the state's; its owner,
//   whose stake is worth nothing in a failing firm, gets nothing.
// - let it fail: no public money. Its losing works close, the banks sell the rest or small owners take
//   them, and the banks bear what it still owed (failFirm).
// The banks wait FIRM_FAIL.WAIT months for the answer; with none, the firm fails.
const FIRM_RESCUE = {
  STAKE_MAX: 0.5,                         // the state takes at most this share of a bailed-out firm's works
  BAIL_FX: { workers: -3, business: 3 },  // at a bailout costing 0.5% of GDP (scaled by the cost)
  NAT_FX: { business: -5, workers: 2 },
  OPTS: {
    bailout: { name: 'Bail it out', short: 'bails out' },
    nationalize: { name: 'Nationalize it', short: 'nationalizes the failing' },
    fail: { name: 'Let it fail', short: 'lets go under' },
  },
};

function firmRescueOpen(c, f) { return !!(c && f && !f.gone && f.rescue && privateOwnersAllowed(c) && firmsOf(c).includes(f)); }
// The firms waiting for the government's answer.
function firmsAwaitingRescue(c) { return firmsOf(c).filter(f => firmRescueOpen(c, f)); }

// What paying its creditors and covering its overdraft costs, in the firms' own money units (real, like the
// investment pool and the banks' loans; times the price level for the treasury). Its own loans and its share
// of the nation's business loans (firmBankLoans), less the cash it still has, or plus its overdraft.
function firmRescueCost(c, f) { return Math.max(0, Math.max(0, f.debt || 0) + firmBankLoans(c, f) - (f.cash || 0)); }

// How many works the state takes for a bailout: what it paid, at what a level of each costs to build.
function bailoutStake(game, c, f, cost) {
  let lv = 0, val = 0;
  for (const p of provsOfNation(game, c)) for (const b of p.buildings) if (b.own && b.own[f.id]) { lv += b.own[f.id]; val += b.own[f.id] * constructionCost(c, b.t); }
  if (lv < 2 || val <= 0) return 0;
  return Math.min(Math.floor(lv * FIRM_RESCUE.STAKE_MAX), Math.max(1, Math.round(cost / (val / lv))));
}

// Each option as the government sees it before choosing. Read-only.
function firmRescueOptions(game, c, f) {
  if (!firmRescueOpen(c, f)) return [];
  const clout = interestClout(c), costR = firmRescueCost(c, f), cost = costR * ((c.econ && c.econ.pl) || 1), Y = firmGdpMoney(c);
  const big = firmBigness(game, c, f), pv = firmFailPreview(game, c, f);
  const reaction = fx => {
    const after = Object.assign({}, c.factions), groups = [];
    for (const k of FACTION_KEYS) {
      const d = fx[k] || 0;
      if (!d) continue;
      const now = c.factions[k] == null ? 50 : c.factions[k];
      after[k] = clamp(now + d, 0, 100);
      groups.push({ key: k, name: FACTIONS[k].name, icon: FACTIONS[k].icon, clout: clout[k] || 0, now, after: after[k], delta: after[k] - now });
    }
    groups.sort((a, b) => Math.abs(b.delta) * b.clout - Math.abs(a.delta) * a.clout);
    return { groups, support: winnersMeter(c, after, clout) - winnersMeter(c, c.factions, clout), fx };
  };
  const scale = clamp(cost / Y / 0.005, 0.3, 1.5);
  const bailFx = {};
  for (const k in FIRM_RESCUE.BAIL_FX) bailFx[k] = Math.round(FIRM_RESCUE.BAIL_FX[k] * scale * 10) / 10;
  return [
    Object.assign({ key: 'bailout', cost, stake: bailoutStake(game, c, f, costR), jobsLost: 0 }, reaction(bailFx)),
    Object.assign({ key: 'nationalize', cost, stake: f.levels || 0, jobsLost: 0 }, reaction(FIRM_RESCUE.NAT_FX)),
    Object.assign({ key: 'fail', cost: 0, stake: 0, jobsLost: pv.jobs, bankLoss: pv.loss, crisis: pv.crisis }, reaction({})),
  ].map(o => Object.assign(o, FIRM_RESCUE.OPTS[o.key], { costShare: o.cost / Y, big, preview: pv }));
}

// The banks call in a great firm's loans: the choice is opened (firms.js, firmQuarter).
function openFirmRescue(game, c, f) {
  f.rescue = { at: game.month, until: game.month + FIRM_FAIL.WAIT };
  if (game.stats) game.stats.firmTooBig = (game.stats.firmTooBig || 0) + 1;
  const pv = firmFailPreview(game, c, f);
  logNews(game, `${c.name}: ${f.name} cannot pay its banks. With ${fmtPop(f.jobs || 0)} jobs and ${fmtMoney((Math.max(0, f.debt || 0) + firmBankLoans(c, f)) * (c.econ.pl || 1) / 1e6)} of loans at stake, the government must decide whether to save it.`, 'econ', [c.id]);
  if (isPlayer(game, c)) {
    if (!game.pending.some(p => p.type === 'firmRescue' && p.firm === f.id)) game.pending.push({ type: 'firmRescue', firm: f.id });
  } else aiFirmRescue(game, c, f, pv);
}

// Carry out the choice, for the player and the AI alike. late: the banks' patience ran out (no answer).
function rescueFirm(game, c, f, key, late) {
  if (!firmRescueOpen(c, f)) return { ok: false, msg: 'There is nothing to decide.' };
  if (!FIRM_RESCUE.OPTS[key]) return { ok: false, msg: 'No such option.' };
  const E = c.econ, S = game.stats || {}, Y = firmGdpMoney(c), player = isPlayer(game, c);
  const o = firmRescueOptions(game, c, f).find(x => x.key === key);
  f.rescue = null;
  let msg;
  if (key === 'fail') {
    S.firmLetFail = (S.firmLetFail || 0) + 1;
    failFirm(game, c, f);
    msg = late ? `No answer came, and ${f.name}'s banks have called in its loans: it has failed.` : `No public money for ${f.name}: it fails.`;
  } else {
    // The treasury pays the firm's creditors (the savers who lent it) and covers its overdraft.
    // Its bank loans are repaid too: the banks have the money back to lend (the savers' deposits).
    // What cash the firm still has pays first; the treasury pays the rest (real units, times the price level).
    const bankLoans = firmBankLoans(c, f), owed = Math.max(0, f.debt || 0) + bankLoans;
    const costR = firmRescueCost(c, f), cost = costR * (E.pl || 1);
    adjustTreasury(game, c, -cost / 1e6);
    E.credit = Math.max(0, E.credit - bankLoans);
    E.investPool += owed;
    f.cash = Math.max(0, (f.cash || 0) - owed); f.debt = 0; f.distress = 0;
    if (key === 'bailout') {
      // The state takes works worth what it paid, the firm's least profitable first.
      let n = bailoutStake(game, c, f, costR), took = 0;
      const held = [];
      for (const p of provsOfNation(game, c)) for (const b of p.buildings) if (b.own && b.own[f.id]) held.push(b);
      held.sort((a, b) => (a._op || 0) / Math.max(1, privLevels(a)) - (b._op || 0) / Math.max(1, privLevels(b)));
      for (const b of held) {
        while (n > 0 && b.own && b.own[f.id] > 0) {
          b.own[f.id]--; b.stateLvl = Math.min(b.level, (b.stateLvl || 0) + 1); n--; took++;
        }
        if (b.own && !(b.own[f.id] > 0)) { delete b.own[f.id]; if (!Object.keys(b.own).length) delete b.own; }
      }
      f.bailout = { m: game.month, cost, stake: took };
      adjust(c, o ? o.fx : FIRM_RESCUE.BAIL_FX);
      rememberDeed(game, f.ch, 'bailedOut', c.leader, 15);
      S.firmBailouts = (S.firmBailouts || 0) + 1;
      S.firmBailoutCost = (S.firmBailoutCost || 0) + cost / Y;
      firmLog(game, c, f, `${f.name} is bailed out: the treasury pays its creditors ${fmtMoney(cost / 1e6)} and the state takes ${took} of its works.`, false);
      msg = `${f.name} is saved: the treasury pays ${fmtMoney(cost / 1e6)} to its creditors and the state takes ${took} of its works. Its ${fmtPop(f.jobs || 0)} jobs are kept; workers ask why the rich were rescued.`;
      logNews(game, `${c.name} bails out ${f.name}, paying its creditors ${fmtMoney(cost / 1e6)} and taking ${took} of its works.`, 'econ', [c.id]);
    } else {
      const jobs = f.jobs || 0;
      firmToState(game, c, f);
      adjust(c, FIRM_RESCUE.NAT_FX);
      firmsRemember(game, c, 'rivalNationalized', -10, f);
      S.firmRescueNat = (S.firmRescueNat || 0) + 1;
      S.firmBailoutCost = (S.firmBailoutCost || 0) + cost / Y;
      msg = `The state takes over ${f.name} and pays its creditors ${fmtMoney(cost / 1e6)}. Its ${fmtPop(jobs)} jobs are kept; ${f.ch.name}, whose stake was worth nothing, gets nothing.`;
      logNews(game, `${c.name} nationalizes the failing ${f.name}, paying its creditors ${fmtMoney(cost / 1e6)}; ${f.ch.name} is ruined.`, 'econ', [c.id]);
    }
    if (typeof chronicle === 'function') chronicle(game, 'firmRescued', [c.id], 0.3, { firm: f.name, how: key, cost: +(cost / Y).toFixed(4) });
  }
  if (player) toastPlayer(game, msg, key === 'fail' ? 'bad' : 'info');
  return { ok: true, msg };
}

// The AI's choice, by its politics and the same numbers: the support each option brings, the cost to a
// treasury that may already be deep in debt, the jobs that would go and whether the banks would follow
// the firm down, and the ruling ideology (the left takes it over, market liberals let it go).
function firmRescueScores(game, c, f) {
  const opts = firmRescueOptions(game, c, f);
  if (!opts.length) return [];
  const lean = econLean(c), debt = Math.max(0, -c.treasury) / Math.max(1e-6, c.gdpNom || c.gdp);
  return opts.map(o => {
    const pv = o.preview, jobs = o.big.jobs;
    let s = o.support - o.costShare * 100 * (0.6 + debt * 1.5);
    if (o.key === 'fail') s -= (pv.close / Math.max(1, pv.close + pv.keep)) * jobs * 80 + (pv.crisis ? 6 : 0) - Math.max(0, lean) * 3;
    if (o.key === 'nationalize') s += -lean * 6 - 1.5;
    if (o.key !== 'fail' && debt > 1.1) s -= 20; // no one lends a state this indebted the money to save a firm
    return { key: o.key, score: s, opt: o };
  }).sort((a, b) => b.score - a.score);
}

// The player's answer (a command: the firm by its id).
function playerRescueFirm(game, firmId, key) {
  const c = game.countries[game.player];
  const f = c && firmsOf(c).find(x => x.id === +firmId);
  if (!f) return { ok: false, msg: 'That firm is gone.' };
  return rescueFirm(game, c, f, key);
}

function aiFirmRescue(game, c, f) {
  const S = firmRescueScores(game, c, f);
  if (S.length) rescueFirm(game, c, f, S[0].key);
}

// Second dilemma: a run on the currency (payments.js). Speculators attack a gold parity; the
// government either defends it (interest rates carry a premium while capital flees, which deepens
// the slump and lands on borrowers and the jobless) or leaves gold (the monetary law changes, with
// every group's reaction to that law, and the currency falls: imports dearer for consumers, exports
// cheaper abroad). AI governments decide when to leave by who they answer to (aiLeavesGold); the
// player gets the same two answers in a dialog, with the numbers, when the attack begins.

// The law a nation leaves gold for (as leaveGold does).
function goldExitLaw(c) { return GOVS[c.gov] && GOVS[c.gov].elections === 'free' ? 'centralBank' : 'state'; }

// The two answers as the government sees them. Read-only.
function currencyOptions(game, c) {
  const E = c && c.econ;
  if (!E || !E.attack || !onGold(c)) return [];
  const clout = interestClout(c), to = goldExitLaw(c), gdp = Math.max(0.01, c.gdp);
  const reaction = fx => {
    const after = Object.assign({}, c.factions), groups = [];
    for (const f of FACTION_KEYS) {
      const d = fx[f] || 0;
      if (Math.abs(d) < 0.05) continue;
      const now = c.factions[f] == null ? 50 : c.factions[f];
      after[f] = clamp(now + d, 0, 100);
      groups.push({ key: f, name: FACTIONS[f].name, icon: FACTIONS[f].icon, clout: clout[f] || 0, now, after: after[f], delta: after[f] - now });
    }
    groups.sort((a, b) => Math.abs(b.delta) * b.clout - Math.abs(a.delta) * a.clout);
    return { groups, support: winnersMeter(c, after, clout) - winnersMeter(c, c.factions, clout) };
  };
  const leaveFx = {};
  for (const f of FACTION_KEYS) leaveFx[f] = lawPreference(c, 'monetary', to, f) * WINNERS.REACTION;
  const imports = typeof importBill === 'function' ? yearlyOf(importBill(game, c)) / gdp : 0;
  return [
    Object.assign({ key: 'defend', name: 'Defend the parity', premium: PAY.DEFEND_PREMIUM, flight: E.attack.flight || 0, reserves: E.reserves, reservesShare: E.reserves / gdp, unemployment: E.unemployment || 0, months: game.month - E.attack.since }, reaction({})),
    Object.assign({ key: 'leave', name: 'Leave the gold standard', law: to, lawName: LAW_CATS.monetary.opts[to].name, imports }, reaction(leaveFx)),
  ];
}

// The player's answer. Defending is a decision too: it is recorded, and the attack runs its course.
function answerCurrencyRun(game, c, key) {
  const E = c && c.econ;
  if (!E || !E.attack || !onGold(c)) return { ok: false, msg: 'There is no attack on the currency.' };
  if (key !== 'defend' && key !== 'leave') return { ok: false, msg: 'No such option.' };
  E.goldChoice = { key, month: game.month, then: choiceSnapshot(game, c) };
  if (key === 'leave') return leaveGold(game, c);
  E.attack.defend = game.month;
  logNews(game, `${c.name} vows to defend its gold parity.`, 'econ', [c.id]);
  return { ok: true, msg: `We hold the parity. Interest rates stay ${pct0(PAY.DEFEND_PREMIUM)} higher while the attack lasts; the Economy tab can still take us off gold.` };
}

// Third dilemma: a sovereign debt crisis (fiscal.js). Lenders will not cover the deficit; the state
// is falling behind on its bills. The government answers with austerity (spending cut across the
// budget: each interest group's loyalty target moves as policyWinners computes it), printing (only
// under government-controlled money: the deficit is paid with new money, and inflation follows), or
// default (bondholders take the haircut: the owning classes' savings, the banks' capital, which may
// start a banking crisis, and foreign lenders, who turn hostile). AI governments keep their own rule
// (aiDebt: populists default sooner, orthodox governments squeeze harder first).
const DEBT_CUT = 0.15; // austerity: each spending line cut by this share

// The policy after austerity: every spending line cut by DEBT_CUT.
function austerityPolicy(c) {
  const p = Object.assign({}, c.policy);
  for (const k of SPEND_KEYS) if (typeof p[k] === 'number') p[k] = Math.max(POLICY_LIMITS[k] ? POLICY_LIMITS[k].min : 0, p[k] * (1 - DEBT_CUT));
  return p;
}

// The three answers as the government sees them. Read-only.
function debtOptions(game, c) {
  const D = c && c.debt;
  if (!D || !(D.crisis > 0)) return [];
  const E = c.econ, h = FISCAL.HAIRCUT, owed = debtTotal(D) - D.arrears, gdp = Math.max(1e-6, c.gdpNom || c.gdp);
  const cutTo = austerityPolicy(c);
  // The cut, as a share of GDP a year (the spending lines are % of GDP).
  let cutShare = 0;
  for (const k of SPEND_KEYS) cutShare += ((c.policy[k] || 0) - (cutTo[k] || 0)) / 100;
  const aust = policyWinners(game, c, c.policy, cutTo);
  const lossBanks = D.banks * h;
  const bankRun = E.bankCap != null && E.credit > 0 && !(E.bankCrisis > 0) && E.bankCap - toEcon(c, lossBanks) < E.credit * CREDIT.CAP_MIN;
  const foreign = Object.keys(D.foreign).filter(id => D.foreign[id] > 1e-9).map(id => ({ id: +id, name: game.countries[id] ? game.countries[id].name : 'Abroad', owed: D.foreign[id], loss: D.foreign[id] * h })).sort((a, b) => b.owed - a.owed);
  const canPrint = c.laws.monetary === 'state';
  return [
    { key: 'austerity', name: `Cut spending by ${Math.round(DEBT_CUT * 100)}%`, cutShare, cut: cutShare * gdp, groups: aust.groups, support: aust.support, unpaid: D.arrears, payFrac: D.payFrac },
    { key: 'print', name: 'Print money to pay the bills', available: canPrint, shortfall: D.last ? D.last.shortfall || 0 : 0, monetize: !!c.policy.monetize },
    { key: 'default', name: `Default: holders lose ${Math.round(h * 100)}%`, written: owed * h, savers: D.savers * h, people: (D.people || 0) * h, banks: lossBanks, bankRun, foreign, pc: DEFAULT_PC, debtShare: owed / gdp },
  ];
}

// The player's answer.
function answerDebtCrisis(game, c, key) {
  const D = c && c.debt;
  if (!D || !(D.crisis > 0)) return { ok: false, msg: 'There is no debt crisis.' };
  if (key === 'austerity') {
    D.answer = { key, month: game.month, then: choiceSnapshot(game, c) };
    Object.assign(c.policy, austerityPolicy(c));
    logNews(game, `${c.name} announces sweeping spending cuts to win back its lenders.`, 'econ', [c.id]);
    return { ok: true, msg: `Every spending line is cut by ${Math.round(DEBT_CUT * 100)}%. The interest groups that lose will turn against us over the coming months.` };
  }
  if (key === 'print') {
    if (c.laws.monetary !== 'state') return { ok: false, msg: 'Only government-controlled money can be printed: the monetary law would have to change first.' };
    D.answer = { key, month: game.month, then: choiceSnapshot(game, c) };
    c.policy.monetize = true;
    logNews(game, `${c.name} starts printing money to pay its bills.`, 'econ', [c.id]);
    return { ok: true, msg: 'The printing presses will cover the deficit. Prices will follow.' };
  }
  if (key === 'default') {
    const then = choiceSnapshot(game, c);
    const r = playerDefault(game);
    if (r.ok) D.answer = { key, month: game.month, then };
    return r;
  }
  return { ok: false, msg: 'No such option.' };
}

// Has this crisis been answered? (D.began: the month the current debt crisis broke.)
function debtAnswered(D) { return !!(D && D.answer && D.began != null && D.answer.month >= D.began); }

// The AI's answer to a debt crisis, by its politics, from the same numbers as the player's dialog:
// the support its interest groups would give or withdraw over a spending cut (through its power
// base), its ideology (the right cuts, the left prints or defaults), a slump that cuts would deepen,
// inflation that printing would feed, and what a default would cost (a banking crisis at home,
// hostile foreign lenders). Default is only an answer for a state deep in debt or interest.
function debtScores(game, c) {
  const opts = debtOptions(game, c);
  if (!opts.length) return [];
  const lean = econLean(c), E = c.econ, D = c.debt;
  const debt = Math.max(0, -c.treasury) / Math.max(1e-6, c.gdpNom || c.gdp);
  const burden = c.budget && c.budget.revenue > 0 ? c.budget.interest / c.budget.revenue : 0;
  const infl = typeof inflationYoY === 'function' ? inflationYoY(c) : 0;
  const out = [];
  for (const o of opts) {
    let s;
    if (o.key === 'austerity') s = o.support + lean * 3 - ((E.unemployment || 0) - (typeof U_USUAL === 'number' ? U_USUAL - 0.015 : 0)) * 30; // cuts hurt more with more out of work than usual
    else if (o.key === 'print') { if (!o.available) continue; s = 1 - lean * 2 - Math.max(0, infl) * 30; }
    else { if (!(debt > 0.5 || burden > 0.25)) continue; s = -2 - lean * 3 + burden * 12 - (o.bankRun ? 4 : 0) - o.foreign.length * 0.5; }
    out.push({ key: o.key, score: s, opt: o });
  }
  return out.sort((a, b) => b.score - a.score);
}

// AI governments answer within a few months of the crisis breaking (monthly, from aiDebt).
function aiDebtAnswer(game, c) {
  const D = c.debt;
  if (!D || !(D.crisis > 0) || debtAnswered(D) || D.crisis < 2 || !game.rng.chance(perStepChance(0.35))) return false;
  // Default stays with the old rule (aiDebt: the deeply indebted, populists sooner, after months of crisis):
  // scored as an answer, it made defaults six times as common. The politics choose between cutting and printing.
  const S = debtScores(game, c).filter(x => x.key !== 'default');
  if (!S.length) return false;
  const key = S[0].key;
  if (key === 'print') { c.policy.monetize = true; D.answer = { key, month: game.month }; logNews(game, `${c.name} starts printing money to pay its bills.`, 'econ', [c.id]); }
  else { Object.assign(c.policy, austerityPolicy(c)); D.answer = { key, month: game.month }; logNews(game, `${c.name} announces sweeping spending cuts to win back its lenders.`, 'econ', [c.id]); }
  return true;
}

// Fourth dilemma: a balance-of-payments crisis (payments.js). The nation is out of foreign currency
// and no one will lend: imports are being cut. The player chooses between rationing (shortages land on
// whoever buys the imported goods), protection (tariffs up 10 points: dearer imports for consumers,
// shelter for home producers; each interest group's target moves as policyWinners computes it, and
// trade partners lose sales), and defaulting on the foreign debts (payments abroad stop; the lenders
// lose half and turn hostile, and their banks may be hit). AI governments keep their rules (rationing
// is automatic, and the deepest debtors default, payments.js).
const PAY_TARIFF_UP = 0.1;

function paymentsOptions(game, c) {
  const E = c && c.econ;
  if (!E || !E.payCrisis) return [];
  const W = game.worldMarket, imports = [];
  for (const g of GOOD_KEYS) { const v = (E.imports && E.imports[g] || 0) * (W && W.prices ? W.prices[g] : 0); if (v > 0) imports.push({ key: g, name: GOODS[g].name, value: v }); }
  imports.sort((a, b) => b.value - a.value);
  const bloc = typeof effectiveTariff === 'function' && effectiveTariff(game, c) !== c.policy.tariff;
  const to = Object.assign({}, c.policy, { tariff: Math.min(POLICY_LIMITS.tariff.max, (c.policy.tariff || 0) + PAY_TARIFF_UP) });
  const tw = bloc ? { groups: [], support: 0 } : policyWinners(game, c, c.policy, to);
  const lenders = Object.keys(c.extDebt || {}).filter(k => c.extDebt[k] > 1e-6).map(k => ({ id: +k, name: game.countries[k] ? game.countries[k].name : 'Abroad', owed: c.extDebt[k], loss: c.extDebt[k] * 0.5 })).sort((a, b) => b.owed - a.owed);
  const recent = c.extDefaulted != null && game.month - c.extDefaulted < PAY.DEFAULT_MEMORY;
  return [
    { key: 'ration', name: 'Ration imports', squeeze: E.importSqueeze || 0, imports: imports.slice(0, 4) },
    { key: 'tariff', name: `Raise tariffs by ${Math.round(PAY_TARIFF_UP * 100)} points`, available: !bloc, from: c.policy.tariff || 0, to: to.tariff, groups: tw.groups, support: tw.support },
    { key: 'default', name: 'Stop paying our foreign debts', available: lenders.length > 0 && !recent, debt: extDebtOf(c), lenders, recent },
  ];
}

function answerPaymentsCrisis(game, c, key) {
  const E = c && c.econ;
  if (!E || !E.payCrisis) return { ok: false, msg: 'There is no balance-of-payments crisis.' };
  const opt = paymentsOptions(game, c).find(o => o.key === key);
  if (!opt) return { ok: false, msg: 'No such option.' };
  if (opt.available === false) return { ok: false, msg: key === 'tariff' ? 'Our bloc sets the tariff.' : 'We have no foreign debts to stop paying, or defaulted too recently.' };
  E.payChoice = { key, month: game.month, then: choiceSnapshot(game, c) };
  if (key === 'tariff') { c.policy.tariff = opt.to; logNews(game, `${c.name} raises its tariffs to save foreign currency.`, 'econ', [c.id]); return { ok: true, msg: `Tariffs rise to ${pct0(opt.to)}. Imports grow dearer; home producers gain shelter.` }; }
  if (key === 'default') { foreignDefault(game, c); return { ok: true, msg: 'We stop paying abroad. Our lenders lose half of what we owed and will remember it.' }; }
  logNews(game, `${c.name} rations its imports.`, 'econ', [c.id]);
  return { ok: true, msg: 'Imports are rationed until exports recover or the debts are paid. Expect shortages.' };
}
