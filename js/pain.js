// Economic pain lands on specific groups (Political economy, step 3).
//
// The economy already moves each class's living standard. This file names the
// rest of the pain, the part a class's living standard does not show, and lays it
// on the interest group whose people carry it, traced to its cause:
// - inflation eats savings faster than interest pays on them: the owning classes
//   (business) and the middle classes (intelligentsia) lose; firms in debt gain a
//   little, since their debts shrink with the money;
// - wages that lag behind prices hurt the wage earners (workers);
// - falling prices make firms' debts weigh more (business);
// - a falling currency makes imports dearer for everyone who buys them (workers)
//   and helps the firms that sell abroad (business); a rising one the other way;
// - a credit bust, firms defaulting on their loans, ruins owners (business).
// Every term reads values the simulation already keeps (money.js, credit.js,
// payments.js); there is no new meter. interestTargets (sim.js) adds the terms to
// the groups' loyalty targets, for AI nations as for the player, and the Politics
// tab and the news say which group is hurt by what.

const PAIN = {
  SAVE_FREE: 0.03,     // savers shrug off a real loss on savings up to 3% a year
  SAVE_K: { business: 25, intelligentsia: 15 },
  DEBT_RELIEF_K: 40,   // owners' gain from inflation, per unit of (inflation x firms' debt / output)
  WAGE_FREE: 0.01,     // real wages 1% behind prices go unnoticed
  WAGE_K: 50,
  DEFL_FREE: 0.02,     // prices falling up to 2% a year hurt no one much
  DEFL_K: 200,         // per unit of (deflation x firms' debt / output)
  FX_FREE: 0.05,       // currency moves within 5% a year go unnoticed
  FX_CONSUMER_K: 25,
  FX_EXPORT_K: 10,
  FX_TYPICAL_IM: 0.012,   // a typical (median) nation's imports as a share of its output: the scale for consumers
  FX_TYPICAL_EX: 0.004,   // and its exports: the scale for exporters
  FX_SHARE_MAX: 3,        // a nation that lives by trade feels a swing at most three times as much
  BUST_K: 400,         // per unit of the monthly default rate on loans
  BOND_K: 160,         // a default on war bonds: per unit of the people's loss as a share of output (fading, fiscal.js)
  CAP: 8,              // no single cause moves a group's target more than this
  NEWS_AT: 5,          // the news reports a group's pain past this many points
  NEWS_GAP_MONTHS: 36,
};

// The pain each interest group feels from the economy, by cause:
// { parts: { faction: [{ cause, label, v }] }, total: { faction: v } }. v is in loyalty-target points.
function economicPain(c) {
  const parts = {}, total = {};
  for (const f of FACTION_KEYS) { parts[f] = []; total[f] = 0; }
  const E = c.econ;
  if (!E || !E.pl || typeof inflationYoY !== 'function') return { parts, total };
  const add = (f, cause, label, v) => {
    v = clamp(v, -PAIN.CAP, PAIN.CAP);
    if (Math.abs(v) < 0.05 || !parts[f]) return;
    parts[f].push({ cause, label, v }); total[f] += v;
  };
  const pi = inflationYoY(c);
  const owners = typeof privateOwnersAllowed === 'function' ? privateOwnersAllowed(c) : (typeof ownersAllowed !== 'function' || ownersAllowed(c));
  const Y = Math.max(1, E.gdpRealM || E.gdpM || 1);
  const lev = owners ? (E.credit || 0) / yearlyOf(Y) : 0;
  // Savings: money.js pays savers half the interest rate and takes inflation off.
  const realSave = (E.rate == null ? 0.04 : E.rate) * 0.5 - pi;
  const saveLoss = Math.max(0, -realSave - PAIN.SAVE_FREE);
  if (saveLoss > 0) {
    const txt = `Inflation eats savings (${Math.round(-realSave * 100)}% a year)`;
    if (owners) add('business', 'savings', txt, -saveLoss * PAIN.SAVE_K.business);
    add('intelligentsia', 'savings', txt, -saveLoss * PAIN.SAVE_K.intelligentsia);
  }
  if (pi > 0 && lev > 0) add('business', 'debtRelief', `Inflation shrinks firms' debts (${Math.round(pi * 100)}% a year)`, pi * lev * PAIN.DEBT_RELIEF_K);
  // Wages behind prices (money.js: nominal wages chase the price level).
  const lag = 1 - (E.realWage == null ? 1 : E.realWage) - PAIN.WAGE_FREE;
  if (lag > 0) add('workers', 'wages', `Wages lag behind prices (${Math.round((1 - E.realWage) * 100)}% behind)`, -lag * PAIN.WAGE_K);
  // Falling prices: the debts stay as they were, the takings shrink.
  const defl = -pi - PAIN.DEFL_FREE;
  if (defl > 0 && lev > 0) add('business', 'deflation', `Falling prices make debts weigh more (prices ${Math.round(pi * 100)}% in a year)`, -defl * lev * PAIN.DEFL_K);
  // The currency over the last year (payments.js keeps a year of the real exchange rate).
  const H = E.fxHist;
  if (H && H.length > 12 && H[0] > 0 && E.fx > 0) {
    const ch = E.fx / H[0] - 1, move = Math.abs(ch) - PAIN.FX_FREE;
    // Who feels it depends on how much the nation buys and sells abroad (against its output).
    const sh = tradeShares(E.prices, E);
    const imW = clamp(sh.im / PAIN.FX_TYPICAL_IM, 0, PAIN.FX_SHARE_MAX), exW = clamp(sh.ex / PAIN.FX_TYPICAL_EX, 0, PAIN.FX_SHARE_MAX);
    const tail = (w, s) => ` (${s}; ${w >= 1.5 ? 'we trade a lot' : w < 0.5 ? 'we trade little' : 'we trade a fair amount'})`;
    if (move > 0 && ch < 0) {
      add('workers', 'currency', `A falling currency makes imports dearer${tail(imW, `down ${Math.round(-ch * 100)}% in a year`)}`, -move * PAIN.FX_CONSUMER_K * imW);
      if (owners) add('business', 'currency', `A falling currency helps exporters${tail(exW, `down ${Math.round(-ch * 100)}% in a year`)}`, move * PAIN.FX_EXPORT_K * exW);
    } else if (move > 0 && owners) add('business', 'currency', `A rising currency undercuts exporters${tail(exW, `up ${Math.round(ch * 100)}% in a year`)}`, -move * PAIN.FX_EXPORT_K * exW);
  }
  // A credit bust: firms defaulting on their loans (credit.js).
  if (owners && (E.defaults || 0) > 0.001) add('business', 'bust', `Firms default on their loans (${(yearlyOf(E.defaults) * 100).toFixed(1)}% of loans a year)`, -E.defaults * PAIN.BUST_K);
  // A default on the people's war bonds (fiscal.js): each group whose classes bought them, by its share of the loss.
  const BL = c.debt && c.debt.bondLoss;
  if (BL && BL.share > 0) for (const f in BL.by) add(f, 'warBonds', `The state defaulted on the war bonds our people bought (${(BL.share * 100).toFixed(1)}% of output, fading)`, -BL.share * BL.by[f] * PAIN.BOND_K);
  return { parts, total };
}

// What pain makes a group want from the monetary law: savers whose savings inflation eats want sound
// money (a central bank or gold, in preference points per point of pain); owners whose debts weigh more as
// prices fall under gold want to leave it. lawPreference (laws.js) reads it, so the group's demand, its
// reaction to a monetary reform and its backing of the bill all follow its pain.
const PAIN_PULL = { savings: { gold: 1, centralBank: 1 }, deflation: { gold: -1 } };
function painPull(c, opt, f) {
  if (f !== 'business' && f !== 'intelligentsia') return 0;
  const P = economicPain(c).parts[f];
  let v = 0;
  for (const x of P) { const w = PAIN_PULL[x.cause]; if (w && w[opt]) v += -x.v * w[opt]; }
  return v;
}

const PAIN_WHO = { military: 'officers', workers: 'workers', business: 'owners', clergy: 'clergy', intelligentsia: 'middle classes', minorities: 'minorities' };

// Imports and exports as shares of output, at home prices (economy.js keeps both per good).
function tradeShares(W, E) {
  let im = 0, ex = 0;
  if (!W || !E.imports || !E.exports) return { im: PAIN.FX_TYPICAL_IM, ex: PAIN.FX_TYPICAL_EX };
  for (const g of GOOD_KEYS) { im += (E.imports[g] || 0) * W[g]; ex += (E.exports[g] || 0) * W[g]; }
  const Y = Math.max(1e-9, E.gdpM || 1);
  return { im: im / Y, ex: ex / Y };
}

// The news, when a group's pain passes the mark (sim.js, tickCountry, monthly).
function painNews(game, c, P) {
  c.painNewsAt = c.painNewsAt || {};
  for (const f of FACTION_KEYS) {
    if (!(P.total[f] <= -PAIN.NEWS_AT)) continue;
    if (c.painNewsAt[f] != null && game.month - c.painNewsAt[f] < PAIN.NEWS_GAP_MONTHS) continue;
    c.painNewsAt[f] = game.month;
    const worst = P.parts[f].slice().sort((a, b) => a.v - b.v)[0];
    if (!worst) continue;
    logNews(game, `${c.name}: ${worst.label.replace(/^./, x => x.toLowerCase())}, and the ${PAIN_WHO[f]} turn against the government.`, 'gov', [c.id]);
  }
}
