// Pie charts (Visuals and presentation, Order item 13b): the shares the simulation already keeps,
// as data for the donut charts (ui-charts.js). Read-only and DOM-free, so a test can check that every
// chart's slices add up to the total it shows. Each returns { title, unit, total, slices: [{ key,
// label, value, detail }] } with values in the chart's unit ('share' 0..1, 'money' $B a year,
// 'debt' $B, 'seats', 'people').

function pieOf(title, unit, slices, total) {
  slices = slices.filter(s => s.value > 1e-12).sort((a, b) => b.value - a.value);
  return { title, unit, slices, total: total != null ? total : slices.reduce((s, x) => s + x.value, 0) };
}

// Who holds power? Interest groups by clout (laws.js, interestClout).
function pieClout(game, c) {
  const cl = interestClout(c);
  return pieOf('Interest groups by clout', 'share', FACTION_KEYS.map(f => {
    const ld = c.igLeaders && c.igLeaders[f];
    return { key: f, label: FACTIONS[f].name, value: cl[f] || 0, detail: `Loyalty ${Math.round(c.factions[f] == null ? 50 : c.factions[f])}${GOVS[c.gov].base[f] ? ', part of the power base' : ''}${ld ? `; led by ${ld.name} (${ld.stance})` : ''}. Clout comes from the classes behind the group.` };
  }), 1);
}

// Who sits in parliament? Seats by party at the last election.
function pieSeats(game, c) {
  const E = c.lastElection;
  if (!E || !E.results || E.sham) return null;
  return pieOf('Seats in parliament', 'seats', E.results.map(r => ({ key: 'p' + r.id, label: r.name, value: r.seats || 0, color: r.color, detail: `${(r.vote * 100).toFixed(1)}% of the vote${r.id === c.rulingParty ? '; in government' : ''}.` })));
}

// Where does the money come from? Revenue by source, a year at the rate the budget runs now (projectBudget).
function pieRevenue(game, c) {
  if (!c.budget) return null;
  const B = projectBudget(c);
  const rows = [['taxes', 'Income tax', B.incomeTax != null ? B.incomeTax : B.taxes, 'The income tax on wages and profits (with its progression), less corruption and what the regions keep.'], ['landTax', 'Land and property tax', B.landTaxRev || 0, 'On landowners\' income and every owner\'s rents.'], ['excise', 'Excise on goods', B.exciseRev || 0, 'On what people buy.'], ['tariffs', 'Tariffs', B.tariffs, 'The tariff on imports.'], ['stateProfit', 'State enterprises', B.stateProfit, 'Profits of the buildings the state owns.'], ['uiContrib', 'Unemployment insurance', B.uiContrib || 0, 'Contributions to the unemployment fund.']];
  return pieOf('Revenue', 'money', rows.map(([key, label, v, detail]) => ({ key, label, value: annualize(v || 0), detail })));
}

// ... and where does it go? Spending by line, unemployment benefits and interest.
function pieSpending(game, c) {
  if (!c.budget) return null;
  const B = projectBudget(c); // as the economy stands now, so the lines and the total agree
  const gN = c.gdpNom || c.gdp, p = c.policy, pay = B.payFrac != null ? B.payFrac : 1;
  const line = pctGdp => perYear(gN * pctGdp / 100) * pay;
  // The arms money the arsenal did not need, or the market could not deliver, stays in the treasury (arsenal.js).
  const armsKept = annualize(B.armsUnspent || 0);
  const rows = SPEND_KEYS.map(k => ({ key: k, label: POLICY_LIMITS[k].label, value: annualize(line(p[k] || 0)) - (k === 'military' ? armsKept : 0), detail: `${(p[k] || 0).toFixed(1)}% of GDP${pay < 1 ? `, of which ${Math.round(pay * 100)}% is paid` : ''}${k === 'military' && armsKept > 0 ? `, less ${fmtMoney(armsKept)} a year of arms money not spent` : ''}.` }));
  rows.push({ key: 'admin', label: 'Running the state', value: annualize(line(ADMIN_COST)), detail: `${ADMIN_COST}% of GDP, whatever the policy.` });
  rows.push({ key: 'ui', label: 'Unemployment benefits', value: annualize(B.ui || 0), detail: 'Paid to the jobless on top of the budget.' });
  rows.push({ key: 'subsidies', label: 'Industrial subsidies', value: annualize(B.subsidies || 0), detail: 'Wage shortfalls covered for subsidized sectors.' });
  rows.push({ key: 'interest', label: 'Interest on the debt', value: annualize(B.interest || 0), detail: 'Paid to whoever holds the state\'s debt.' });
  return pieOf('Spending', 'money', rows, annualize((B.spend || 0) + (B.interest || 0)));
}

// Who holds the state's debt? (fiscal.js, debtHolders)
function pieDebt(game, c) {
  if (!(c.treasury < 0) || typeof debtHolders !== 'function') return null;
  const rows = debtHolders(game, c);
  if (!rows.length) return null;
  return pieOf('Who holds our debt', 'debt', rows.map(([label, v, id]) => ({ key: id != null ? 'n' + id : label, label, value: v, detail: id != null ? 'A foreign lender: it earns our interest, and a default makes it hostile.' : label === 'Banks' ? 'Our banks: a default eats their capital and may start a banking crisis.' : label === 'Domestic savers' ? 'Mostly the owning classes\' savings.' : label === 'War bonds (the people)' ? 'Bought out of every class\'s savings in wartime: the coupons go back to them, and a default costs them.' : 'Bills the state has not paid.' })));
}

// What does the economy make? Value added by sector (economy.js, nationalIndustry).
function pieOutput(game, c) {
  const ind = nationalIndustry(game, c), by = {};
  for (const t in ind) {
    const o = ind[t];
    if (!o.levels) continue;
    const kind = BUILDINGS[t].kind || 'Other', va = Math.max(0, o.va * o.levels) / 1e6;
    if (!by[kind]) by[kind] = { key: kind, label: kind, value: 0, n: [] };
    by[kind].value += va;
    if (va > 0) by[kind].n.push([BUILDINGS[t].name, va]);
  }
  const rows = Object.values(by).map(x => ({ key: x.key, label: x.label, value: x.value, detail: x.n.sort((a, b) => b[1] - a[1]).slice(0, 3).map(n => n[0]).join(', ') + ' lead it.' }));
  if (!rows.some(r => r.value > 0)) return null;
  return pieOf('Output by sector (value added)', 'output', rows);
}

// Where do they work? Jobs filled in the buildings, by sector (economy.js, nationalIndustry).
function pieJobs(game, c) {
  const ind = nationalIndustry(game, c), by = {};
  for (const t in ind) {
    const o = ind[t];
    if (!o.levels || !(o.employed > 0)) continue;
    const kind = BUILDINGS[t].kind || 'Other';
    if (!by[kind]) by[kind] = { key: kind, label: kind, value: 0, jobs: 0 };
    by[kind].value += o.employed; by[kind].jobs += o.jobs;
  }
  const rows = Object.values(by).map(x => ({ key: x.key, label: x.label, value: x.value, detail: `${Math.round(x.value / Math.max(1, x.jobs) * 100)}% of its ${Math.round(x.jobs).toLocaleString('en')} jobs filled.` }));
  if (!rows.length) return null;
  return pieOf('Jobs by sector', 'people', rows);
}

// Who are our people? Population by class.
function piePops(game, c) {
  const n = {};
  for (const p of provincesOf(game, c.id)) for (const t of POP_KEYS) n[t] = (n[t] || 0) + ((p.pops && p.pops[t]) || 0);
  return pieOf('Population by class', 'people', POP_KEYS.map(t => ({ key: t, label: POP_TYPES[t].name, value: n[t] || 0, detail: POP_TYPES[t].desc || '' })));
}

// Who do we trade with? Exports and imports by partner (tradeflows.js).
function pieTrade(game, c) {
  if (typeof tradeOf !== 'function') return null;
  const T = tradeOf(game, c.id), by = {};
  for (const id in T.to) by[id] = { out: T.to[id].v, in: 0 };
  for (const id in T.from) (by[id] = by[id] || { out: 0, in: 0 }).in = T.from[id].v;
  const rows = Object.keys(by).map(id => ({ key: 'n' + id, label: game.countries[id] ? game.countries[id].name : 'Abroad', value: by[id].out + by[id].in, detail: `We sell them ${(by[id].out / Math.max(1e-12, by[id].out + by[id].in) * 100).toFixed(0)}% of this trade and buy the rest.` }));
  if (!rows.length) return null;
  return pieOf('Trade by partner', 'trade', rows, T.out + T.in);
}

// One good: who we buy it from, or sell it to (tradeflows.js, goodPartners). side: 'buy' or 'sell'.
function pieGoodTrade(game, c, gi, side) {
  if (typeof goodPartners !== 'function' || !GOOD_KEYS[gi]) return null;
  const gp = goodPartners(game, c.id, gi), list = side === 'buy' ? gp.buy : gp.sell;
  if (!list.length) return null;
  const name = GOODS[GOOD_KEYS[gi]].name;
  return pieOf(side === 'buy' ? `We buy ${name.toLowerCase()} from` : `We sell ${name.toLowerCase()} to`, 'trade',
    list.map(([id, v, s]) => ({ key: 'n' + id, label: game.countries[id] ? game.countries[id].name : 'Abroad', value: v, detail: `${Math.round(s * 100)}% of our ${side === 'buy' ? 'imports' : 'exports'} of ${name.toLowerCase()} (12-month average).` })),
    side === 'buy' ? gp.buyTotal : gp.sellTotal);
}

// Spending grouped by which interest group's cause each line serves (same budget basis as pieSpending).
function pieSpendingByCause(game, c) {
  if (!c.budget) return null;
  const B = projectBudget(c);
  const gN = c.gdpNom || c.gdp, p = c.policy, pay = B.payFrac != null ? B.payFrac : 1;
  const line = pctGdp => annualize(perYear(gN * pctGdp / 100) * pay);
  const rows = [
    { key: 'military', label: 'Military', value: line(p.military || 0) - annualize(B.armsUnspent || 0), detail: `Military spending (${(p.military || 0).toFixed(1)}% of GDP). Directly lifts the military's loyalty.` },
    { key: 'workers', label: 'Workers & poor', value: line((p.welfare || 0) + (p.health || 0) + (p.publicWorks || 0)) + annualize(B.ui || 0), detail: `Welfare (${(p.welfare || 0).toFixed(1)}%), healthcare (${(p.health || 0).toFixed(1)}%), public works (${(p.publicWorks || 0).toFixed(1)}%) and unemployment benefits. Supports workers and lower-class living standards.` },
    { key: 'business', label: 'Business & industry', value: line((p.infrastructure || 0) + (p.investment || 0)) + annualize(B.subsidies || 0), detail: `Infrastructure (${(p.infrastructure || 0).toFixed(1)}%), state investment (${(p.investment || 0).toFixed(1)}%), and industrial subsidies. Boosts productivity, construction, and protected sectors.` },
    { key: 'intelligentsia', label: 'Intelligentsia', value: line(p.education || 0), detail: `Education (${(p.education || 0).toFixed(1)}% of GDP). Lifts literacy, research and the intelligentsia.` },
    { key: 'state', label: 'State & policing', value: line((p.police || 0) + ADMIN_COST), detail: `Administration (${ADMIN_COST}%) and police (${(p.police || 0).toFixed(1)}%). Keeps order; heavy policing alienates workers and intellectuals.` },
    { key: 'bondholders', label: 'Bondholders', value: annualize(B.interest || 0), detail: 'Interest paid to domestic savers, banks and foreign lenders holding state debt.' },
  ];
  return pieOf('Spending by cause', 'money', rows, annualize((B.spend || 0) + (B.interest || 0)));
}

const PIES = { clout: pieClout, seats: pieSeats, revenue: pieRevenue, spending: pieSpending, cause: pieSpendingByCause, debt: pieDebt, output: pieOutput, pops: piePops, jobs: pieJobs, trade: pieTrade };
