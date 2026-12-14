'use strict';
// State contracts and lobbying on budgets (ROADMAP "Tycoons and named firms": the state's purchases routed
// to named firms, bribes for contracts, and firms lobbying on budget bills; wave 2 of December 12, 2026).
//
// What the state buys is bought from someone. Each month the state's purchases of a good (arms for the army
// and the police, fuel, the steel, cement and timber of the infrastructure line, the materials of the
// state's own building and of public works, the colonies' supplies) are split among the nation's named
// firms that make it, by their share of what the nation makes of it and as far as it is made at home rather
// than imported. Each firm keeps a record of its contracts (f.ctr: by budget line, the money a month and the
// goods). With no bribe, a contract is the market price: the money already reaches the firm's works through
// the market, and the record is what the firm knows about where its sales come from.
//
// Where the state is corrupt, a firm can buy a premium. The minister over the line (defense for the army
// and the colonies, interior for the police, the lines and the state's building) or, with no minister in the
// post, the clerks who sign the orders, take a bribe out of it. The premium is taken from the line's own
// money before it reaches the market (economy.js, the state's purchase point, contractBuy), so the state
// gets fewer rifles or less steel for its budget, and the money goes to the firm's cash, less the bribe,
// which goes into the official's pocket (ch.wealth, as the court's skimming does: an anti-corruption drive
// takes it back) or the clerks' savings. Every bribe is recorded (c.ctrDeals while it runs, c.bribes after),
// and counts in the firm's secret (f.bribes) that a scandal can bring out (tycoonpower.js).
//
// Firms lobby on budget bills too, not only on law bills. Each firm weighs the bill before the house by what
// each line does to its profit: a spending line by its contracts on that line (an arms maker for the army,
// steel and cement for the lines and the state's building), the income tax, excise and land tax by what its
// owner keeps, the tariff by the imports it competes with, the exports the world's answer would cost it and
// the imported inputs it buys. It spends its cash for or against the bill as it does on a law (6% of cash
// per unit of view), the money reaches deputies', officials' and agents' savings, and the net sways the
// bill's support through the same channel and limits as a law's (budgetSupport, budgetbill.js). Where no
// free parliament decides, lobbying is bribery and raises corruption. When the bill passes or fails, the
// firms that fought it remember. AI nations' firms do all of this by the same rules.
//
// Runs from the firms' month (tickFirms, firms.js), after the month's market, on the firms' own random stream.

const CONTRACTS = {
  BRIBE_Q: 0.2,          // a quarter's chance a firm and an official strike a deal, at full pull
  CORR0: 10,             // corruption below this: nobody dares
  CORR_SPAN: 40,         // ... and the pull grows over this span above it
  PREM0: 0.05,           // the premium over market a bribe buys: this ...
  PREM_K: 1 / 300,       // ... plus this per point of corruption
  PREM_MAX: 0.3,
  BRIBE_SHARE: 0.4,      // the official's share of the premium
  DEAL_MONTHS: 12,       // a deal runs this long, then must be struck again
  MIN_SALES: 0.03,       // a contract worth this share of the firm's sales is worth bribing for
  GRAFT_MAX: 0.3,        // at most this share of a line's money on a good is premium
  KEEP: 24,              // bribes kept in the record
  LOBBY_MIN: 0.05,       // a firm lobbies on a budget bill when it moves its profit by this share or more
  SHELTER: 1,            // a tariff point shifts this share of a point of the imports' value to home makers
  ANSWER: 0.5,           // ... and costs exporters this share of a point of their exports, as the world answers
  MARGIN: [0.05, 0.6],   // the firm's margin (profit over sales), for what extra sales are worth to it
  MEM: 10,               // a tycoon's memory of a budget won or lost, per unit of view
  NEWS: 0.0005,          // lobbying on a budget this share of a year's GDP is news in our own nation
};

// The lines of state purchases, who signs the orders, and the budget line each comes out of.
const CONTRACT_LINES = {
  military: { name: 'the army', post: 'defense', policy: 'military' },
  police: { name: 'the police', post: 'interior', policy: 'police' },
  infrastructure: { name: 'railways and roads', post: 'interior', policy: 'infrastructure' },
  construction: { name: 'the state\'s building', post: 'interior', policy: 'investment' },
  publicWorks: { name: 'public works', post: 'interior', policy: 'publicWorks' },
  colony: { name: 'the colonies', post: 'defense', policy: null },
  // Goods a tied loan abroad pays for, ordered from our works (loanterms.js).
  loans: { name: 'loans abroad paid in goods', post: 'foreign', policy: null },
};

// What a unit of each budget line buys, by good (a share of the line's money), as economy.js spends it.
function contractLineGoods(L) {
  if (L === 'military') {
    if (GOODS.arms) return { arms: 0.35, fuel: 0.15 };
    // Arms in stages (arsenal.js), where merged: the arms budget spread over the arsenal's goods.
    const o = { fuel: 0.15 }, A = typeof ARMS_GOODS !== 'undefined' ? ARMS_GOODS : [];
    for (const g of A) o[g] = 0.35 / A.length;
    return o;
  }
  if (L === 'police') {
    if (GOODS.arms) return { arms: 0.3 };
    const o = {};
    if (typeof ARSENAL !== 'undefined' && ARSENAL.POLICE) for (const g in ARSENAL.POLICE) o[g] = ARSENAL.POLICE_SHARE * ARSENAL.POLICE[g];
    return o;
  }
  if (L === 'infrastructure') return STATE_WORKS;
  if (L === 'construction') { const o = {}; for (const g in STATE_WORKS) if (BUILD_MATERIALS[g]) o[g] = BUILD_MATERIALS[g]; return o; }
  if (L === 'publicWorks') return PUBLIC_WORKS.GOODS;
  return {};
}
const CONTRACT_POLICY = {};
for (const L in CONTRACT_LINES) if (CONTRACT_LINES[L].policy) CONTRACT_POLICY[CONTRACT_LINES[L].policy] = L;

// ------------------------------------------------------------------ the state's purchase point (economy.js)

// The state's own share of the month's construction: its projects, the machines it installs and the railways
// under way; the rest is private building (the pool's, the firms', housing), which is no state contract.
function stateBuildShare(E) {
  if (!(E.construction > 0)) return 0;
  let s = 0;
  for (const pr of E.projects || []) if (pr.funder !== 'private') s += pr.cost / ECON.BUILD_MONTHS;
  for (const r of E.retools || []) if (r.funder === 'state') s += rateOf(r.paid || 0);
  if (E.lines && E.lines.length && typeof lineSpend === 'function') s += lineSpend(E);
  return clamp(s / E.construction, 0, 1);
}

// Called where the state buys a good (economy.js, tickProduction): records what each line spent on it,
// and takes out the premium that bribed contracts on this line and good carry. Returns the money left for
// the market. `k` is the line's money for the good this month; for construction, only the state's share
// is a contract.
function contractBuy(E, g, k, L) {
  if (!(k > 0) || !L) return k;
  const st = L === 'construction' ? k * stateBuildShare(E) : k;
  if (!(st > 0)) return k;
  const rec = E.ctrBuy || (E.ctrBuy = {}), row = rec[L] || (rec[L] = {});
  row[g] = (row[g] || 0) + st;
  const G = E.graft && E.graft[L] && E.graft[L][g];
  if (!G || !(G.r > 0)) return k;
  const take = st * Math.min(CONTRACTS.GRAFT_MAX, G.r);
  const pot = E.graftPot || (E.graftPot = {}), key = L + '|' + g;
  pot[key] = (pot[key] || 0) + take;
  return k - take;
}

// ------------------------------------------------------------------ the month's contracts

// The share of what the nation uses of a good that is made at home (the rest is imported).
function homeShareOf(E, g) {
  const home = Math.max(0, (E.S[g] || 0) - ((E.exports && E.exports[g]) || 0)), im = (E.imports && E.imports[g]) || 0;
  return home + im > 0 ? home / (home + im) : 1;
}

// A firm's sales a month (its output at home prices).
function firmSalesM(c, f) {
  const P = c.econ.prices;
  let s = 0;
  for (const g in f._out || {}) s += f._out[g] * (P[g] || GOODS[g].base);
  return s;
}

function contractsActive(c) {
  return c.firms && c.firms.length && privateOwnersAllowed(c) && ownersAllowed(c);
}

// The month: pay last month's premiums, split this month's purchases among the firms, strike and end deals,
// and set the premium each line will carry next month.
function tickContracts(game, c, rng) {
  const E = c.econ;
  if (!E) return;
  const bought = E.ctrBuy || {}, pot = E.graftPot || {};
  E.ctrBuy = {}; E.graftPot = {};
  payGraft(game, c, pot);
  const F = firmsOf(c);
  for (const f of F) f.ctr = null;
  if (!contractsActive(c)) { E.graft = null; if (c.ctrDeals && c.ctrDeals.length) endDeals(game, c, c.ctrDeals, 'the firms lost their works'); return; }
  firmShares(game, c);
  const home = {};
  for (const L in bought) for (const g in bought[L]) {
    if (home[g] == null) home[g] = homeShareOf(E, g) * (E.fulfill && E.fulfill[g] != null ? E.fulfill[g] : 1);
    const spend = bought[L][g] * home[g];
    if (!(spend > 0)) continue;
    for (const f of F) {
      const s = f._share && f._share[g];
      if (!s) continue;
      const v = spend * s;
      if (v < 1) continue;
      const C = f.ctr || (f.ctr = {}), row = C[L] || (C[L] = { v: 0, g: {} });
      row.v += v; row.g[g] = (row.g[g] || 0) + v;
    }
  }
  for (const f of F) if (f.ctr) for (const L in f.ctr) { f.ctr[L].v = Math.round(f.ctr[L].v); for (const g in f.ctr[L].g) f.ctr[L].g[g] = Math.round(f.ctr[L].g[g]); }
  // Deals run out, or end with the firm or the official who took the money.
  if (c.ctrDeals && c.ctrDeals.length) {
    const gone = c.ctrDeals.filter(d => game.month >= d.until || !F.some(f => f.id === d.f) || (d.by != null && !dealOfficial(c, d)));
    if (gone.length) endDeals(game, c, gone, null);
  }
  if (game.month % 3 === 0) strikeDeals(game, c, F, rng);
  setGraft(c, F, home);
}

// The official who signed a deal, if still in the post (null for the clerks).
function dealOfficial(c, d) {
  if (d.by == null || !c.cabinet) return null;
  const ch = c.cabinet[d.post];
  return ch && ch.id === d.by ? ch : null;
}

// Who signs the orders on a line: the minister in the post, or the clerks of the ministry when it is empty.
function lineOfficial(c, L) { return (c.cabinet && c.cabinet[CONTRACT_LINES[L].post]) || null; }

// How ready each side is: an honest minister or owner will not; a corrupt one, or a minister out for riches, is eager.
function officialPull(ch) {
  if (!ch) return 0.5;
  const t = ch.traits || [];
  if (t.includes('honest')) return 0;
  return t.includes('corrupt') || ch.goal === 'wealth' ? 1.5 : 0.5;
}
function tycoonPull(f) {
  const t = f.ch.traits || [];
  if (t.includes('honest')) return 0;
  return (t.includes('corrupt') ? 1.5 : t.includes('cunning') ? 1.2 : 1) * (f.board ? 0.5 : 1);
}
function dealPremium(c) { return clamp(CONTRACTS.PREM0 + (c.corruption || 0) * CONTRACTS.PREM_K, 0, CONTRACTS.PREM_MAX); }

// Each quarter, a firm with a contract worth having and an official ready to take money may strike a deal.
function strikeDeals(game, c, F, rng) {
  const pull = clamp(((c.corruption || 0) - CONTRACTS.CORR0) / CONTRACTS.CORR_SPAN, 0, 1.5);
  if (!(pull > 0)) return;
  const D = c.ctrDeals || (c.ctrDeals = []);
  for (const f of F) {
    if (!f.ctr || !(f.cash > 0)) continue;
    const sales = firmSalesM(c, f);
    for (const L in f.ctr) {
      if (D.some(d => d.f === f.id && d.L === L)) continue;
      if (f.ctr[L].v < CONTRACTS.MIN_SALES * sales) continue;
      const ch = lineOfficial(c, L);
      const p = CONTRACTS.BRIBE_Q * pull * officialPull(ch) * tycoonPull(f);
      if (!(p > 0) || !rng.chance(perStepChance(Math.min(0.9, p)))) continue;
      const d = { f: f.id, L, prem: Math.round(dealPremium(c) * 1000) / 1000, from: game.month, until: game.month + CONTRACTS.DEAL_MONTHS, by: ch ? ch.id : null, post: CONTRACT_LINES[L].post, paid: 0, kept: 0 };
      D.push(d);
      firmLog(game, c, f, `${f.name} wins its orders from ${CONTRACT_LINES[L].name} at ${pct0(d.prem)} over market.`, false);
      if (game.stats) game.stats.ctrDeals = (game.stats.ctrDeals || 0) + 1;
    }
  }
}

// Deals that end go into the record of bribes (newest last), for scandals to find.
function endDeals(game, c, gone, why) {
  const B = c.bribes || (c.bribes = []);
  for (const d of gone) {
    if (d.paid > 0) {
      const f = firmsOf(c).find(x => x.id === d.f), ch = d.by != null ? findOfficialAnywhere(c, d.by) : null;
      B.push({ f: d.f, firm: f ? f.name : '', L: d.L, by: d.by, who: ch ? ch.name : null, post: d.post, from: d.from, to: game.month, paid: Math.round(d.paid), kept: Math.round(d.kept), prem: d.prem });
    }
  }
  if (B.length > CONTRACTS.KEEP) B.splice(0, B.length - CONTRACTS.KEEP);
  c.ctrDeals = (c.ctrDeals || []).filter(d => !gone.includes(d));
}
function findOfficialAnywhere(c, id) {
  for (const k of (typeof POST_KEYS !== 'undefined' ? POST_KEYS : [])) if (c.cabinet && c.cabinet[k] && c.cabinet[k].id === id) return c.cabinet[k];
  return typeof findCharacter === 'function' ? findCharacter(c, id) : null;
}

// The premium each line and good will carry next month: the deals on it, by the firm's part of the contracts.
function setGraft(c, F, home) {
  const E = c.econ, D = c.ctrDeals || [];
  if (!D.length) { E.graft = null; return; }
  const G = {};
  for (const d of D) {
    const f = F.find(x => x.id === d.f);
    if (!f || !f._share) continue;
    for (const g in contractLineGoods(d.L)) {
      const s = f._share[g];
      if (!s) continue;
      const w = d.prem * s * (home[g] == null ? homeShareOf(E, g) : home[g]);
      if (!(w > 0)) continue;
      const row = (G[d.L] || (G[d.L] = {}))[g] || (G[d.L][g] = { r: 0, w: {} });
      row.r += w; row.w[f.id] = (row.w[f.id] || 0) + w;
    }
  }
  E.graft = G;
}

// Last month's premiums reach the firms, and the bribes the officials. Money that finds no deal (the firm
// or the deal is gone) goes to the sellers' savings, as the market money would have.
function payGraft(game, c, pot) {
  const E = c.econ, G = E.graft;
  let any = false;
  for (const key in pot) { if (pot[key] > 0) { any = true; break; } }
  if (!any) return;
  const F = firmsOf(c), D = c.ctrDeals || [], Y = firmGdpMoney(c), cap = game.world.provinces[c.capital];
  let bribes = 0, prem = 0, lost = 0;
  for (const key in pot) {
    const amt = pot[key];
    if (!(amt > 0)) continue;
    const [L, g] = key.split('|'), row = G && G[L] && G[L][g];
    let tot = 0;
    if (row) for (const id in row.w) tot += row.w[id];
    let left = amt;
    if (row && tot > 0) for (const id in row.w) {
      const f = F.find(x => x.id === +id), d = D.find(x => x.f === +id && x.L === L);
      if (!f || !d) continue;
      const a = amt * row.w[id] / tot, b = a * CONTRACTS.BRIBE_SHARE;
      // The premium reaches the firm's cash, and the bribe leaves it for the official's pocket.
      f.cash = (f.cash || 0) + a - b;
      f.ctrPrem = (f.ctrPrem || 0) + a;
      const ch = dealOfficial(c, d);
      if (ch) ch.wealth = (ch.wealth || 0) + b / 1e6;
      else if (!(spendAmong(cap && cap.owner === c.id ? [cap] : [], b / 1e6, ['officials']) > 0)) E.investPool += b;
      d.paid += b; d.kept += a - b;
      // A bribe is a secret that can come out (tycoonpower.js, scandals), as a law's bribes are (firmLobby).
      f.bribes = (f.bribes || 0) + b;
      bribes += b; prem += a; left -= a;
    }
    if (left > 1e-9) { E.investPool += left; lost += left; }
  }
  if (bribes > 0) c.corruption = clamp((c.corruption || 0) + bribes / Y * FIRM_POLITICS.CORRUPT, 0, 100);
  if (game.stats) {
    game.stats.ctrPremium = (game.stats.ctrPremium || 0) + prem / Y;
    game.stats.ctrBribes = (game.stats.ctrBribes || 0) + bribes / Y;
  }
}

// ------------------------------------------------------------------ lobbying on budget bills

// What a budget does to a firm's profit, as a share of it, line by line (positive: it gains).
// { v, parts: { line key: share } }. `from`, `to`: the policy now and as the bill would make it.
function firmBudgetView(game, c, f, from, to) {
  const E = c.econ, P = E.prices, parts = {};
  const salesM = firmSalesM(c, f);
  if (!(salesM > 0)) return { v: 0, parts };
  const salesY = yearlyOf(salesM), m = clamp(Math.max(0, f.profitY || 0) / salesY, CONTRACTS.MARGIN[0], CONTRACTS.MARGIN[1]);
  const profitY = m * salesY;
  const share = g => (f._share && f._share[g]) || 0;
  // Spending: the firm's contracts on each line grow or shrink with it.
  const yearBudget = yearlyOf(E.budgetBase || 0);
  for (const k in CONTRACT_POLICY) {
    const d = (to[k] || 0) - (from[k] || 0);
    if (!d) continue;
    const LG = contractLineGoods(CONTRACT_POLICY[k]);
    let coef = 0;
    for (const g in LG) { const s = share(g); if (s) coef += LG[g] * s * homeShareOf(E, g); }
    if (k === 'investment') coef *= 0.5; // half of the state's building money buys materials
    if (!coef) continue;
    parts[k] = d / 100 * yearBudget * coef / salesY;
  }
  // Taxes on the owners' incomes: what the owner keeps of the profit.
  const fe0 = taxFelt(from, 'upper'), fe1 = taxFelt(to, 'upper');
  if (Math.abs(fe1 - fe0) > 1e-9) {
    const k = ['tax', 'landTax', 'excise', 'taxProgression'].find(x => Math.abs((to[x] || 0) - (from[x] || 0)) > 1e-9) || 'tax';
    parts[k] = -(fe1 - fe0) / Math.max(0.05, 1 - fe0);
  }
  // Tariffs: shelter for what it makes against imports, the world's answer to its exports, dearer imported inputs.
  const dt = (to.tariff || 0) - (from.tariff || 0);
  if (dt && !(typeof effectiveTariff === 'function' && effectiveTariff(game, c) !== c.policy.tariff)) {
    let gain = 0, cost = 0;
    for (const g in f._out || {}) {
      const s = share(g);
      if (!s) continue;
      gain += dt * CONTRACTS.SHELTER * ((E.imports && E.imports[g]) || 0) * P[g] * s;
      gain -= dt * CONTRACTS.ANSWER * ((E.exports && E.exports[g]) || 0) * P[g] * s;
    }
    for (const t in f._byType || {}) {
      const ins = BUILDINGS[t].in;
      for (const g in ins) cost += dt * ins[g] * f._byType[t] * P[g] * (1 - homeShareOf(E, g));
    }
    const dP = yearlyOf(m * gain - cost);
    if (dP) parts.tariff = dP / profitY;
  }
  let v = 0;
  for (const k in parts) v += parts[k];
  return { v: clamp(v, -1, 1), parts };
}

// The line that moves a firm most, for the record of who lobbied for what.
function topBudgetLine(parts) {
  let best = null;
  for (const k in parts) if (best == null || Math.abs(parts[k]) > Math.abs(parts[best])) best = k;
  return best;
}

// Each month a budget bill is before the house, the firms spend on it (firms.js calls this beside firmLobby).
function firmBudgetLobby(game, c, F) {
  const B = c.budgetBill;
  if (!B || !F.length) return;
  const L = B.lobby || (B.lobby = { for: 0, against: 0, by: {}, line: {} });
  firmShares(game, c);
  const from = c.policy, to = budgetDraftPolicy(c, B.to), free = freeParliament(c);
  let spent = 0;
  for (const f of F) {
    if (!(f.cash > 0)) continue;
    const V = firmBudgetView(game, c, f, from, to);
    if (Math.abs(V.v) < CONTRACTS.LOBBY_MIN) continue;
    const k = perStep(Math.min(FIRM_POLITICS.LOBBY_MAX, FIRM_POLITICS.LOBBY_CASH * Math.abs(V.v) * (FIRM_POLITICS.LOBBY_GOAL[f.ch.bizGoal] || 1)));
    const amt = Math.round(f.cash * k);
    if (amt <= 0) continue;
    f.cash -= amt;
    f.lobbied = (f.lobbied || 0) + amt;
    // Where no free parliament decides, it is bribery: a secret that can come out (scandals), as on a law.
    if (!free) f.bribes = (f.bribes || 0) + amt;
    if (V.v > 0) L.for += amt; else L.against += amt;
    L.by[f.id] = (L.by[f.id] || 0) + (V.v > 0 ? amt : -amt);
    L.line[f.id] = topBudgetLine(V.parts);
    (L.view || (L.view = {}))[f.id] = Math.round(V.v * 1000) / 1000;
    spent += amt;
  }
  if (!spent) return;
  c.econ.investPool += spent; // deputies', officials' and agents' pockets: savings again
  const Y = firmGdpMoney(c);
  if (!free) c.corruption = clamp((c.corruption || 0) + spent / Y * FIRM_POLITICS.CORRUPT, 0, 100);
  if (game.stats) game.stats.firmBudgetLobby = (game.stats.firmBudgetLobby || 0) + spent / Y;
  // In our own nation the papers notice once the money is real.
  if (c.id === game.player && !L.told && (L.for + L.against) / Y >= CONTRACTS.NEWS) {
    L.told = true;
    const top = budgetLobbyRows(c, B)[0];
    if (top) logNews(game, `${c.name}: ${top.f.name} ${F.length > 1 && Object.keys(L.by).length > 1 ? `and ${Object.keys(L.by).length - 1} other firm${Object.keys(L.by).length > 2 ? 's' : ''} ` : ''}spend ${fmtMoney((L.for + L.against) / 1e6)} lobbying ${top.spent > 0 ? 'for' : 'against'} the budget${top.line ? `, over ${budgetLineName(top.line)}` : ''}.`, 'econ', [c.id]);
  }
}

// How far the firms' money moves support for the budget bill (budgetSupport, budgetbill.js): only the bill
// before the house, and only what has really been spent on it, through the same limits as a law's.
function budgetFirmSway(game, c, to) {
  const B = c.budgetBill;
  if (!B || !B.lobby || !to) return 0;
  for (const k in B.to) if (to[k] == null || Math.abs(to[k] - B.to[k]) > 1e-12) return 0;
  const net = (B.lobby.for - B.lobby.against) / firmGdpMoney(c);
  if (!net) return 0;
  let max;
  if (freeParliament(c)) max = FIRM_POLITICS.SWAY_FREE;
  else {
    const g = GOVS[c.gov];
    let tot = 0;
    for (const f in g.base) tot += g.base[f];
    max = FIRM_POLITICS.SWAY_BASE * ((g.base.business || 0) / Math.max(1e-9, tot)) + FIRM_POLITICS.SWAY_BRIBE;
  }
  return max * Math.tanh(net / FIRM_POLITICS.SCALE);
}

// When the budget passes or fails, the firms that fought over it remember (budgetbill.js calls this).
function budgetLobbyEnds(game, c, B, passed) {
  if (!B || !B.lobby || !c.leader || !c.firms) return;
  for (const f of c.firms) {
    const s = B.lobby.by[f.id];
    if (!s) continue;
    const won = passed ? s > 0 : s < 0;
    // How much it minded: what the budget did to its profit, as for a law (firmsBillEnds).
    const view = B.lobby.view && B.lobby.view[f.id] != null ? B.lobby.view[f.id] : CONTRACTS.LOBBY_MIN;
    const v = Math.round((won ? 0.6 : -1) * CONTRACTS.MEM * Math.min(1, Math.abs(view) * 2));
    if (v && (passed || won) && typeof rememberDeed === 'function') rememberDeed(game, f.ch, !won ? 'budgetLost' : passed ? 'budgetWon' : 'budgetBeaten', c.leader, v);
    const line = B.lobby.line && B.lobby.line[f.id];
    firmLog(game, c, f, `${f.name} ${won ? 'wins' : 'loses'} its fight over the budget${line ? ` (${budgetLineName(line)})` : ''}: it spent ${fmtMoney(Math.abs(s) / 1e6)}.`, false);
  }
  if (game.stats && (B.lobby.for || B.lobby.against)) {
    const S = game.stats.budgetsVsFirms || (game.stats.budgetsVsFirms = { n: 0, won: 0 });
    S.n++;
    if (passed === (B.lobby.for >= B.lobby.against)) S.won++;
  }
}

// ------------------------------------------------------------------ for the interface and other systems (read-only)

function budgetLineName(k) {
  if (CONTRACT_POLICY[k]) return `${(POLICY_LIMITS[k] ? POLICY_LIMITS[k].label : k).toLowerCase()} spending`;
  return POLICY_LIMITS[k] ? POLICY_LIMITS[k].label.toLowerCase() : k;
}

// The firms that have spent on the budget bill, largest first: { f, spent (signed), line }.
function budgetLobbyRows(c, B) {
  B = B || c.budgetBill;
  if (!B || !B.lobby) return [];
  const rows = [];
  for (const id in B.lobby.by) {
    const f = firmsOf(c).find(x => x.id === +id);
    if (f) rows.push({ f, spent: B.lobby.by[id], line: B.lobby.line ? B.lobby.line[id] : null });
  }
  return rows.sort((a, b) => Math.abs(b.spent) - Math.abs(a.spent));
}

// The state's contracts to named firms, a year, and the share at a premium.
function contractTotals(c) {
  let v = 0, mil = 0, firms = 0;
  for (const f of firmsOf(c)) if (f.ctr) { firms++; for (const L in f.ctr) { v += f.ctr[L].v; if (L === 'military') mil += f.ctr[L].v; } }
  return { yearly: yearlyOf(v), military: yearlyOf(mil), firms, deals: (c.ctrDeals || []).length };
}

// The arms lobby (for the AI's war aims): the named firms that live on the army's orders, the share of their
// sales those orders are, and the jobs in their works. A nation that buys its guns at home grows one.
function armsLobby(game, c) {
  const rows = [];
  let jobs = 0, orders = 0;
  for (const f of firmsOf(c)) {
    const o = f.ctr && f.ctr.military ? f.ctr.military.v : 0;
    if (!(o > 0)) continue;
    const sales = firmSalesM(c, f), sh = sales > 0 ? o / sales : 0;
    if (sh < CONTRACTS.MIN_SALES) continue;
    rows.push({ f, share: sh, jobs: f.jobs || 0 });
    jobs += (f.jobs || 0) * sh; orders += o;
  }
  return { firms: rows, jobs, orders: yearlyOf(orders), ofGdp: yearlyOf(orders) / firmGdpMoney(c) };
}
