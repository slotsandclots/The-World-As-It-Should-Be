'use strict';
// Milestone 4b: credit, confidence and the business cycle.
//
// Business borrows to build when confidence is high and money is cheap, so
// private debt piles up through a boom and pays for real construction
// projects. New capacity arrives months later, often after demand has
// peaked; prices and profits fall just as the debts come due. When debt
// service eats too much of owners' profits, firms default: real buildings
// close and their workers lose their jobs. Defaults eat bank capital; when
// it runs thin, a banking crisis cuts lending, and (without deposit
// insurance) a bank run wipes out savings. Confidence ties it together:
// growth breeds optimism and more borrowing; defaults and crises breed fear.
//
// E.credit private debt (raw output units) · E.conf business confidence (0.3–1.8, 1 = normal)
// E.bankCap bank capital · E.bankCrisis months of banking crisis left · E.defaults monthly default rate

const BANKING_INFO = {
  unregulated: 'Banks lend freely: bigger booms, and when they fail, depositors lose their savings.',
  regulated: 'Leverage is capped and deposits are insured: smaller booms, and the state pays when banks fail.',
  state: 'State banks lend as the government directs: steadier credit, but less of it goes where it pays.',
};
const CREDIT = { LEND: 0.022, REPAY: 1 / 120, SPREAD: 0.02, CAP_MIN: 0.04, CAP_TARGET: 0.1, CRISIS_MONTHS: 18 };

function ensureCredit(c) {
  const E = c.econ;
  if (E.credit == null) {
    const Y = Math.max(1, E.gdpRealM || E.gdpM || 1);
    Object.assign(E, { credit: Y * 3, conf: 1, bankCap: Y * 0.3, bankCrisis: 0, defaults: 0, lending: 0, dsr: 0, trendY: Y, gap: 0, profitPrev: null, lastCrisis: -999 });
  }
  return E;
}

function ownerProfit(c) {
  let p = 0;
  for (const pr of c._provs || []) if (pr.gross) p += (pr.gross.capitalists || 0) + (pr.gross.landowners || 0);
  return p + Math.max(0, c.econ.stateProfitK || 0) + Math.max(0, c.econ.coopProfitK || 0);
}

function tickCredit(game, c) {
  const E = ensureCredit(c), rng = game.rng;
  ensureLaws(c);
  const law = c.laws.banking || 'regulated';
  const Y = Math.max(1, E.gdpRealM || E.gdpM || 1);
  // The trend grows with the economy, so a growing nation is not always "above trend".
  E.trendY = E.trendY * (1 + (E.gY || 0)) + (Y - E.trendY) / lagMonths(60);
  E.gap = Math.log(Y / E.trendY);
  const piEa = annual(E.piE || 0);
  const realRate = (E.rate == null ? 0.04 : E.rate) - piEa;
  const annualY = yearlyOf(Y);
  const lev = E.credit / annualY;

  // 1. New lending: confidence, the real interest rate, and how indebted firms already are.
  const capLev = law === 'regulated' ? 0.55 : law === 'state' ? 0.50 : 1.0;
  const levF = clamp(1 - (lev - capLev * 0.5) / (capLev * 0.5), 0, 1.3);
  const rateF = clamp(1 - (realRate - 0.02) * 6, 0.2, 2);
  const crisisF = E.bankCrisis > 0 ? 0.1 : 1;
  // Compare each bank system's capital against its own healthy buffer so regulated banks do not out-lend unregulated ones.
  const capRef = law === 'unregulated' ? 0.06 : CREDIT.CAP_TARGET;
  const capF = clamp((E.bankCap / Math.max(1, E.credit) - CREDIT.CAP_MIN) / (capRef - CREDIT.CAP_MIN), 0.1, 1.15);
  const stateF = law === 'state' ? 0.75 : law === 'unregulated' ? 1.15 : 1.0;
  E.lending = perStep(Y * CREDIT.LEND * Math.pow(E.conf, 2) * rateF * levF * crisisF * capF * stateF);
  // State banks lend steadily, whatever the mood.
  if (law === 'state') E.lending = E.lending * 0.5 + perStep(Y * CREDIT.LEND * 0.35 * crisisF);
  E.credit += E.lending;
  E.creditTrend = E.creditTrend == null ? E.credit : E.creditTrend + (E.credit - E.creditTrend) / lagMonths(120);

  // 2. Debt service out of owners' profits; interest goes to the savers who lent it.
  // Credit and profits are in real output units, so firms face the real interest rate rather than nominal inflation compensation.
  const rateL = clamp(realRate + CREDIT.SPREAD, 0.01, 0.22);
  const interest = perYear(E.credit * rateL), principal = perStep(E.credit * CREDIT.REPAY);
  E.credit -= principal;
  // Owners' profits are a monthly rate; debt service is paid over this step.
  const profit = perStep(ownerProfit(c));
  E.dsr = profit > 1e-6 ? clamp((interest + principal) / profit, 0, 5) : 5;
  // Borrowed money is spent building; repayments come out of what owners could invest.
  // Named firms carry the share of these loans that falls on their works (14b step 6): they pay it out of
  // their own cash, so the small owners' savings carry only the rest (firms.js, firmsServiceCredit).
  const firmsPay = ownersAllowed(c) && typeof firmsServiceCredit === 'function' ? firmsServiceCredit(game, c, principal + interest * 0.4) : 0;
  if (ownersAllowed(c)) E.investPool = Math.max(0, E.investPool + E.lending - principal - interest * 0.4 + firmsPay);
  else E.statePool = Math.max(0, (E.statePool || 0) + E.lending - principal - interest * 0.4);

  // 3. Defaults: when debts outrun profits, firms go under, closing real buildings.
  const distress = Math.max(0, E.dsr - 0.4);
  // The default rate is a share of loans per month; this step's share goes bad.
  E.defaults = clamp(distress * 0.03 / Math.max(0.5, E.conf), 0, 0.02);
  if (E.defaults > 0.001) {
    const loss = E.credit * perStep(E.defaults);
    E.credit -= loss;
    E.bankCap = Math.max(0, E.bankCap - loss * (law === 'unregulated' ? 0.8 : 0.55));
    // The firms behind the bad loans close at the end of the month (sim.js, tickCountry), all at once:
    // closing buildings belongs to production, which is monthly.
    E.bkPending = (E.bkPending || 0) + perStep(E.defaults);
  }
  // Banks earn the spread and build capital back up.
  E.bankCap += perYear(E.credit * CREDIT.SPREAD) * 0.5;
  // Free banks run thin buffers; regulated ones must hold more.
  E.bankCap = Math.min(E.bankCap, E.credit * (law === "unregulated" ? 0.065 : 0.12));

  // 4. Banking crises (with a 12-month recovery window after a freeze ends).
  if (E.bankCrisis > 0) {
    E.bankCrisis = countdown(E.bankCrisis);
    if (!(E.bankCrisis > 0)) logNews(game, `${c.name}'s banks are lending again.`, 'econ', [c.id]);
  } else if (E.bankCap < E.credit * CREDIT.CAP_MIN && lev > 0.15 && (E.lastCrisis == null || game.month - E.lastCrisis >= CREDIT.CRISIS_MONTHS + 12)) {
    bankingCrisis(game, c, law);
  }

  // 5. Confidence: growth breeds optimism, defaults and crises breed fear.
  const pg = E.profitPrev ? profit / E.profitPrev - 1 : 0;
  E.profitPrev = E.profitPrev == null ? profit : E.profitPrev + (profit - E.profitPrev) * smooth(0.15);
  const confT = clamp(1 + E.gap * 4 + pg * 1 - E.defaults * 40 - (E.bankCrisis > 0 ? 0.45 : 0) - (isAtWar(game, c.id) ? 0.15 : 0)
    - Math.max(0, c.unrest - 40) * 0.008 + rng.normal() * targetNoise(0.04), 0.3, 1.8);
  E.conf += (confT - E.conf) * smooth(0.1);
}

// Whose level closes when one level of a building goes: among the private owners, by what each holds
// there (a named firm's id, or null for the small owners) when rng is given, else the small owners'
// while they hold one, then the largest firm's; the state's only when no private level is left (null).
function levelOwnerFirm(b, rng) {
  const priv = b.level - (b.stateLvl || 0);
  if (priv < 1 || !b.own) return null;
  let held = 0, big = null;
  for (const k in b.own) { held += b.own[k]; if (big == null || b.own[k] > b.own[big]) big = k; }
  if (rng) {
    let r = rng() * priv;
    for (const k in b.own) { r -= b.own[k]; if (r < 0) return k; }
    return priv - held >= 1 ? null : big;
  }
  return priv - held < 1 ? big : null;
}

// Close capacity. The firms behind the bad loans are named where they can be (14b step 6): the levels of
// named firms whose own books are failing (failingFirms, firms.js) close first, each firm's least
// profitable works first and never more than half of what it holds in one wave; then the least
// profitable levels of the nation, as before. A level that closes is the small owners' while they hold
// one there, else a named firm's (the largest holder), else the state's, so every closure has an owner.
function bankruptcies(game, c, share) {
  const all = [];
  for (const p of c._provs || []) for (const b of p.buildings) if (b.level > 0) all.push(b);
  if (!all.length) return;
  all.sort((a, b) => (a.pva || 0) / Math.max(1, BUILDINGS[a.t].cost) - (b.pva || 0) / Math.max(1, BUILDINGS[b.t].cost));
  let levels = all.reduce((s, b) => s + b.level, 0) * share, closed = 0;
  const hit = {};
  const close = (b, fid) => {
    b.level--; b.stateLvl = Math.min(b.stateLvl || 0, b.level); if (typeof shedWear === 'function') shedWear(b, 1); levels--; closed++;
    if (fid == null || !b.own || !b.own[fid]) return;
    if (--b.own[fid] <= 0) delete b.own[fid];
    if (!Object.keys(b.own).length) delete b.own;
    const h = hit[fid] || (hit[fid] = { lv: 0, jobs: 0 });
    h.lv++; h.jobs += typeof FIRM_JOBS !== 'undefined' ? FIRM_JOBS[b.t] || 0 : 0;
  };
  // 1. Firms whose own books are failing: their works go first.
  const failing = typeof failingFirms === 'function' ? failingFirms(c) : [];
  for (const f of failing) {
    let room = 0;
    for (const b of all) if (b.own && b.own[f.id]) room += b.own[f.id];
    room = Math.floor(room / 2);
    for (const b of all) {
      if (levels < 0.5 || room < 1) break;
      if (!(b.level > 0) || !b.own || !b.own[f.id]) continue;
      if (game.rng.chance(Math.min(1, levels))) { close(b, f.id); room--; }
    }
  }
  // 2. The rest: the least profitable levels of the nation.
  for (const b of all) {
    if (levels < 0.5) break;
    if (!(b.level > 0) || !game.rng.chance(Math.min(1, levels))) continue;
    close(b, levelOwnerFirm(b, game.rng));
  }
  const named = typeof firmsHitByClosures === 'function' ? firmsHitByClosures(game, c, hit) : '';
  const wave = closed >= Math.max(4, all.length * 0.03);
  if (wave && isPlayer(game, c)) toastPlayer(game, `A wave of bankruptcies: ${closed} businesses close their doors${named ? `, among them ${named}` : ''}.`, 'bad');
  if (wave) logNews(game, `Bankruptcies sweep ${c.name}: ${closed} businesses fail${named ? `, among them ${named}` : ''}.`, 'econ', [c.id]);
}

// Bank failures close real bank counters (14b step 6, the services' banking gap): the Banks service's
// levels (economy.js) shut, the weakest first, and their clerks, porters and partners lose their places;
// a named firm that held them loses them. share is the share of the nation's counters that go.
const BANK_SHUT = {
  RUN: 0.25,                                   // a run on unprotected banks: a quarter of the counters close
  INSURED: 0.06,                               // insured banks the state recapitalizes: only the weakest merge away
  LET_FAIL: { unregulated: 0.2, regulated: 0.12 }, // more when the government lets the failing banks go under
  CALL: 0.15,                                  // the share of each named firm's loans the banks call in when lending stops
};
function closeBankCounters(game, c, share, why) {
  const banks = [];
  for (const p of c._provs || []) for (const b of p.buildings) if (b.t === 'bank' && b.level > 0) banks.push(b);
  const total = banks.reduce((s, b) => s + b.level, 0);
  let n = Math.round(total * share);
  if (n < 1) return 0;
  banks.sort((a, b) => (a.pva || 0) / a.level - (b.pva || 0) / b.level);
  let shut = 0, lost = {};
  while (n > 0) {
    let any = false;
    for (const b of banks) {
      if (n <= 0) break;
      if (!(b.level > 0)) continue;
      const fid = levelOwnerFirm(b);
      b.level--; b.stateLvl = Math.min(b.stateLvl || 0, b.level); if (typeof shedWear === 'function') shedWear(b, 1);
      if (fid != null) { if (--b.own[fid] <= 0) delete b.own[fid]; if (!Object.keys(b.own).length) delete b.own; lost[fid] = (lost[fid] || 0) + 1; }
      n--; shut++; any = true;
    }
    if (!any) break;
  }
  const E = c.econ, jobs = shut * Object.values(BUILDINGS.bank.jobs).reduce((a, x) => a + x, 0);
  E.bankShut = (E.bankShut || 0) + shut;
  if (game.stats) game.stats.bankCountersShut = (game.stats.bankCountersShut || 0) + shut;
  const names = Object.keys(lost).map(id => { const f = firmsOf(c).find(x => x.id === +id); return f ? `${f.name} (${lost[id]})` : null; }).filter(Boolean);
  logNews(game, `${c.name}: ${shut} bank counter${shut === 1 ? '' : 's'} close their doors ${why}; ${fmtPop(jobs)} clerks and staff lose their places${names.length ? `. Among them: ${names.join(', ')}` : ''}.`, 'econ', [c.id]);
  return shut;
}

function bankingCrisis(game, c, law) {
  const E = c.econ;
  E.bankCrisis = CREDIT.CRISIS_MONTHS;
  E.lastCrisis = game.month;
  E.conf = Math.min(E.conf, 0.6);
  const need = Math.max(0, E.credit * 0.08 - E.bankCap);
  if (law === 'unregulated') {
    // A run on the banks: depositors lose part of their savings.
    for (const p of c._provs || []) if (p.wealth) for (const t in p.wealth) p.wealth[t] *= 0.8;
    E.bankCap = E.credit * 0.05;
    chronicle(game, 'bankCrisis', [c.id], 0.7, { rescued: false });
    logNews(game, `Bank run in ${c.name}! Banks close their doors and savers lose a fifth of their money.`, 'crisis', [c.id]);
    if (isPlayer(game, c)) notify(game, 'A Run on the Banks', 'Panicked savers have emptied the banks. With no deposit insurance, families have lost a fifth of their savings, and lending has frozen. You must choose: bail out the banks, nationalize them, or let them fail.');
  } else {
    // Insured deposits: the state recapitalizes the banks.
    const cost = need / 1e6 * (E.pl || 1);
    E.bankCap += need;
    if (typeof adjustTreasury === 'function') adjustTreasury(game, c, -cost);
    else {
      c.treasury -= cost;
      if (typeof reconcileDebtHolders === 'function') reconcileDebtHolders(game, c);
    }
    chronicle(game, 'bankCrisis', [c.id], 0.5, { rescued: true });
    logNews(game, `Banking crisis in ${c.name}: the state spends ${fmtMoney(cost)} rescuing the banks.`, 'crisis', [c.id]);
    if (isPlayer(game, c)) notify(game, 'Banking Crisis', `Bad loans have wiped out the banks' capital. Deposits are insured, so the treasury has paid to keep them open, but lending will stay frozen for a while. You must choose: bail out the banks, nationalize them, or let them fail.`);
  }
  // Lending stops: the banks call in part of every named firm's loans, and a firm that cannot pay is in
  // distress (firms.js), the first step to failing.
  if (typeof firmsLoansCalled === 'function') firmsLoansCalled(game, c, BANK_SHUT.CALL);
  // The failed banks are real counters: a run closes a quarter of them, insured banks only the weakest.
  closeBankCounters(game, c, law === 'unregulated' ? BANK_SHUT.RUN : BANK_SHUT.INSURED, law === 'unregulated' ? 'in the run' : 'as the weakest banks are merged away');
  // The crisis is a political choice (dilemmas.js): the player gets the dialog, AI governments decide by their politics.
  offerRescue(game, c);
}

// Where the economy is in the cycle, for the interface.
function cyclePhase(c) {
  const E = c.econ;
  if (!E || E.gap == null) return 'steady';
  const H = c.hist && c.hist.rgdp, d = H && H.length > 13 ? H[H.length - 1] / H[H.length - 13] - 1 : 0;
  if (E.bankCrisis > 0) return 'crisis';
  if (E.gap > 0.03) return d > 0.01 ? 'boom' : 'peak';
  if (E.gap < -0.03) return d < -0.005 ? 'recession' : 'recovery';
  return d >= 0 ? 'expansion' : 'slowdown';
}
const CYCLE_NAMES = { steady: 'Steady', boom: 'Boom', peak: 'Overheating', recession: 'Recession', recovery: 'Recovery', expansion: 'Expansion', slowdown: 'Slowdown', crisis: 'Banking crisis' };

// What moves confidence, for the breakdown.
function confidenceParts(c) {
  const E = ensureCredit(c);
  return [
    ['Economy above / below trend', E.gap * 4], ['Defaults', -E.defaults * 40], ['Banking crisis', E.bankCrisis > 0 ? -0.45 : 0], ['Unrest', -Math.max(0, c.unrest - 40) * 0.008],
  ].map(([l, v]) => [l, v * 100]);
}

