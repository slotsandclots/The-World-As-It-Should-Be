'use strict';
// Regime-specific governing mechanics (ROADMAP: "Governments that play differently").
//
// Each government form shapes how power actually works rather than differing only in
// flat modifiers:
// - Technocratic Republic: performance legitimacy from growth, inflation and living
//   standards; meritocratic cabinet hiring and orderly specialist succession.
// - Merchant Oligarchy & Property Franchise: wealth-weighted electorate and open ports.
// - Workers' Council Republic: workplace franchise giving workers and laborers full weight.
// - Corporate State: syndicate boardroom succession and higher private reinvestment.
// - Communist State (and planned economies): Five-Year Plans that steer real state
//   investment into chosen sectors and judge fulfillment against real output.
// - Military Junta: officer cohesion, return-to-barracks legitimacy clock, rotating
//   presidency, and coup-proofing that trades officer skill/readiness for loyalty.
// - Constitutional Monarchy: crown popularity and royal reserve powers.
// - Theocracy: faith-based legitimacy that literacy erodes, and clerical council rule.
// - Fascist State: leader cult fed by renown and war momentum, plus autarky drives.
// - Absolute Monarchy & Liberal Democracy: noble diets and bipartisan reform commissions.

const FIVE_YEAR_PLANS = {
  heavy: {
    key: 'heavy', name: 'Heavy Industry Plan', goods: ['steel', 'coal', 'tools'],
    buildings: ['steelMill', 'coalMine', 'toolWorks'], goal: 0.25, months: 60,
    desc: 'Direct state investment into steel mills, coal mines and tool works (+25% output in 5 years).',
  },
  agri: {
    key: 'agri', name: 'Agricultural Expansion Plan', goods: ['grain', 'fiber', 'meat'],
    buildings: ['farm', 'plantation', 'ranch'], goal: 0.22, months: 60,
    desc: 'Direct state investment into farms, plantations and ranches (+22% output in 5 years).',
  },
  defense: {
    key: 'defense', name: 'Defense Mobilization Plan', goods: ['smallArms', 'ammunition', 'artillery', 'fuel', 'steel'],
    buildings: ['armsFactory', 'munitionsWorks', 'gunFoundry', 'refinery', 'steelMill'], goal: 0.30, months: 60,
    desc: 'Direct state investment into small arms works, munitions works, gun foundries, refineries and steel mills (+30% output in 5 years).',
  },
};

const AUTARKY_BUILDINGS = { coalMine: true, ironMine: true, oilWell: true, farm: true, plantation: true, logging: true };

// Real base-price output of a Five-Year Plan's target goods across a nation.
function planOutputNow(game, c, key) {
  const def = FIVE_YEAR_PLANS[key];
  if (!def || !c || !c.econ) return 0;
  let tot = 0;
  const provs = c._provs || provincesOf(game, c.id);
  for (let i = 0; i < provs.length; i++) {
    const p = provs[i];
    if (p.buildings) {
      for (let j = 0; j < p.buildings.length; j++) {
        const outQ = p.buildings[j].outQ;
        if (!outQ) continue;
        for (let k = 0; k < def.goods.length; k++) {
          const g = def.goods[k];
          if (outQ[g]) tot += outQ[g] * GOODS[g].base;
        }
      }
    }
    if (def.goods.includes('grain') && p.subsist) tot += p.subsist * GOODS.grain.base;
  }
  return tot;
}

function canFiveYearPlan(c) {
  return !!(c && (c.gov === 'communist' || (c.laws && c.laws.economy === 'planned')));
}

function startFiveYearPlan(game, c, key) {
  const def = FIVE_YEAR_PLANS[key];
  if (!def) return { ok: false, msg: 'Unknown plan.' };
  if (!canFiveYearPlan(c)) return { ok: false, msg: 'Five-Year Plans require a Communist state or Planned economy.' };
  if (c.fyp && game.month < c.fyp.end) return { ok: false, msg: `The ${FIVE_YEAR_PLANS[c.fyp.key].name} is already under way.` };
  const base = Math.max(100, planOutputNow(game, c, key));
  c.fyp = { key, start: game.month, end: game.month + def.months, baseline: base, target: base * (1 + def.goal) };
  logNews(game, `${c.name} launches a Five-Year ${def.name} (target: +${Math.round(def.goal * 100)}% output by ${gameDate(game, c.fyp.end)}).`, 'gov', [c.id]);
  return { ok: true, msg: `${def.name} launched. State ministries will prioritize ${def.buildings.map(b => BUILDINGS[b].name.toLowerCase()).join(', ')} for five years.` };
}

// State investment priority multiplier for a building type from active regime programmes.
function regimeInvestWeight(game, c, buildingType) {
  if (!c) return 1;
  let w = 1;
  if (c.fyp && game.month < c.fyp.end) {
    const def = FIVE_YEAR_PLANS[c.fyp.key];
    if (def && def.buildings.includes(buildingType)) w *= 2.4;
  }
  if (c.flags && c.flags.autarkyUntil > game.month && AUTARKY_BUILDINGS[buildingType]) w *= 2.2;
  return w;
}

// Regime-specific contributions to trade openness (shared identically by economy.js and tradeview.js).
function regimeTradeOpenness(game, c) {
  const out = [];
  if (!c) return out;
  if (c.gov === 'oligarchy') out.push(['Merchant oligarchy', 0.05]);
  if (c.flags && c.flags.charterUntil > game.month) out.push(['Commercial exchange charter', 0.04]);
  if (c.flags && c.flags.autarkyUntil > game.month) out.push(['Autarky campaign', -0.06]);
  return out;
}

// Electoral franchise weights by pop strata: who carries weight at the ballot box.
function franchiseWeights(c) {
  if (c && c.gov === 'councilRepublic') {
    return { lower: 1.5, middle: 1.2, upper: 0.6, label: 'Workplace council franchise' };
  }
  if (c && (c.gov === 'oligarchy' || (c.laws && c.laws.suffrage === 'property'))) {
    return { lower: 0.2, middle: 2.2, upper: 14, label: 'Property & wealth franchise' };
  }
  return { lower: 1, middle: 2.5, upper: 8, label: 'Universal franchise' };
}

// Franchise-weighted national electorate ideology used in polls and elections.
// National public opinion (c.ideo) still reflects everyone; this reflects who votes.
function voterIdeo(game, c) {
  if (!c || !c.econ || !c.econ.popType) return c.ideo;
  const fw = franchiseWeights(c);
  if (c.gov !== 'oligarchy' && c.gov !== 'councilRepublic' && !(c.laws && c.laws.suffrage === 'property')) return c.ideo;
  let ie = 0, ia = 0, iw = 0;
  const E = c.econ;
  for (const t of POP_KEYS) {
    const N = E.popType[t] || 0;
    if (N <= 0) continue;
    const T = POP_TYPES[t];
    const sol = (E.solType && E.solType[t]) || 40;
    const misery = Math.max(0, 45 - sol) / 45;
    const w = N * fw[T.strata], lean = classLean(c, t);
    ie += w * (lean.econ - misery * 0.4);
    ia += w * (lean.auth + misery * 0.3);
    iw += w;
  }
  if (iw <= 0) return c.ideo;
  const lit = E.literacy || 0.3;
  const fe = clamp(ie / iw - lit * 0.1, -1, 1);
  const fa = clamp(ia / iw - lit * 0.35, -1, 1);
  return {
    econ: clamp(c.ideo.econ * 0.35 + fe * 0.65, -1, 1),
    auth: clamp(c.ideo.auth * 0.35 + fa * 0.65, -1, 1),
  };
}

// The charisma the crown shows the public: a monarch still a child (houses.js) has no public manner yet,
// and counts as an ordinary one until they come of age.
function crownCharisma(c) {
  const m = c.monarch;
  if (!m || !m.skills) return 5;
  return m.age < (typeof HOUSE !== 'undefined' ? HOUSE.MAJORITY : 16) ? 5 : m.skills.cha;
}

// Regime-specific dynamic legitimacy terms feeding tickCountry's legT and UI breakdowns.
function regimeLegitimacyParts(game, c) {
  const parts = [];
  if (!c) return { total: 0, parts };
  const E = c.econ || {};
  const growthA = yearlyOf(c.growthAvg || 0) * 100;

  if (c.gov === 'technocracy') {
    const grTerm = clamp((growthA - 1.0) * 3.5, -18, 16);
    const inf = typeof inflationYoY === 'function' ? Math.abs(inflationYoY(c)) : 0.02;
    const infTerm = inf < 0.05 ? 6 : -clamp((inf - 0.05) * 80, 0, 15);
    const solTerm = clamp(((E.avgSol || 45) - 45) * 0.4, -12, 12);
    parts.push(['Technocratic growth record', grTerm]);
    parts.push(['Price stability', infTerm]);
    parts.push(['Living standards', solTerm]);
  } else if (c.gov === 'theocracy') {
    const faithTerm = clamp(((c.factions && c.factions.clergy != null ? c.factions.clergy : 50) - 50) * 0.25, -12, 12);
    const secDrag = -clamp(((E.literacy || 0.3) - 0.45) * 28, 0, 16);
    parts.push(['Clerical devotion', faithTerm]);
    if (secDrag < -0.2) parts.push(['Secularization from literacy', secDrag]);
  } else if (c.gov === 'constMonarchy' && c.monarch) {
    const pop = c.crownPop == null ? 60 : c.crownPop;
    const crownTerm = clamp((crownCharisma(c) - 5) * 2.2 + (pop - 55) * 0.22, -10, 12);
    parts.push(['Crown popularity', crownTerm]);
  } else if (c.gov === 'absMonarchy') {
    // The succession (houses.js): a child on the throne, a throne with no heir.
    if (typeof crownLegitimacyParts === 'function') for (const p of crownLegitimacyParts(game, c)) parts.push(p);
  } else if (c.gov === 'fascist') {
    const warBonus = typeof isAtWar === 'function' && isAtWar(game, c.id) ? (c.warMomentum || 0) * 10 : 0;
    const cult = clamp(((c.leader && c.leader.skills ? c.leader.skills.cha : 5) - 5) * 2 + ((c.leader && c.leader.renown) || 0) * 0.12 + warBonus, -12, 14);
    parts.push(['Leader cult & spectacle', cult]);
    if (c.wound && c.wound.since >= 0 && game.month - c.wound.since < 60) parts.push(['Humiliation of defeat', -8]);
  } else if (c.gov === 'junta') {
    const gens = c.generals || [];
    const avgOff = gens.length ? gens.reduce((s, g) => s + (g.loyalty || 50), 0) / gens.length : (c.factions.military || 50);
    parts.push(['Officer corps cohesion', clamp((avgOff - 55) * 0.22, -12, 10)]);
    const due = c.juntaPromise == null ? 72 : c.juntaPromise;
    if (c.monthsInRegime > due) parts.push(['Overdue return to civilian rule', -Math.min(14, (c.monthsInRegime - due) * 0.15)]);
  } else if (c.gov === 'oligarchy') {
    const comm = clamp(((E.conf || 1) - 1) * 14 + Math.min(8, (c.trade ? c.trade.length : 0) * 1.5), -10, 10);
    parts.push(['Commercial confidence & trade', comm]);
  } else if (c.gov === 'corporateState') {
    const syn = clamp(((c.factions && c.factions.business != null ? c.factions.business : 50) - 55) * 0.2 + clamp(growthA, -10, 10) * 0.6, -12, 10);
    parts.push(['Syndicate performance', syn]);
  } else if (c.gov === 'councilRepublic') {
    const lowSol = (E.strataSol && E.strataSol.lower) || 40;
    parts.push(['Workers\' living standards', clamp((lowSol - 38) * 0.35, -10, 10)]);
  }
  if (c.fypResult && game.month < c.fypResult.until) {
    parts.push([c.fypResult.met ? 'Five-Year Plan fulfilled' : 'Five-Year Plan missed', c.fypResult.met ? 8 : -8]);
  }

  let total = 0;
  for (let i = 0; i < parts.length; i++) total += parts[i][1];
  return { total, parts };
}

// Read-only regime governance summary for the Politics tab.
function regimeStatusSummary(game, c) {
  const E = c.econ || {};
  const leg = regimeLegitimacyParts(game, c);
  const fw = franchiseWeights(c);
  const attachPlan = res => {
    const fyp = c.fyp && game.month < c.fyp.end ? c.fyp : null;
    if (fyp && c.gov !== 'communist') {
      const def = FIVE_YEAR_PLANS[fyp.key];
      const now = planOutputNow(game, c, fyp.key);
      const ratio = clamp(now / Math.max(1, fyp.target), 0, 1.25);
      res.metrics = (res.metrics || []).concat([
        { label: `Active plan (${def.name})`, val: `${Math.round(ratio * 100)}% · ${Math.max(0, fyp.end - game.month)} mo`, cls: ratio >= 1 ? 'good' : ratio >= 0.85 ? 'warn' : 'bad' },
      ]);
      if (!res.bar) res.bar = { label: `${def.name} vs. target`, pct: Math.min(100, ratio * 100), color: ratio >= 1 ? 'var(--good)' : 'var(--gold)' };
    }
    return res;
  };
  if (c.gov === 'technocracy') {
    const inf = typeof inflationYoY === 'function' ? inflationYoY(c) : 0;
    return attachPlan({
      title: 'Performance Mandate & Meritocracy',
      desc: 'Legitimacy comes from measurable results — growth, price stability and living standards — rather than ballots. Cabinet succession elevates the highest-skill specialist.',
      metrics: [
        { label: 'Net performance legitimacy', val: `${leg.total >= 0 ? '+' : ''}${leg.total.toFixed(1)}`, cls: leg.total >= 0 ? 'good' : 'bad' },
        { label: 'Annual real growth', val: `${(yearlyOf(c.growthAvg || 0) * 100).toFixed(1)}%`, cls: yearlyOf(c.growthAvg || 0) * 100 >= 1 ? 'good' : 'bad' },
        { label: 'Annual inflation', val: `${(inf * 100).toFixed(1)}%`, cls: Math.abs(inf) < 0.05 ? 'good' : 'warn' },
      ],
    });
  }
  if (c.gov === 'oligarchy') {
    return attachPlan({
      title: 'Commercial Franchise',
      desc: 'Property requirements give capitalists and landowners decisive weight in elections while keeping trade ports open (+5% trade openness).',
      metrics: [
        { label: 'Electorate rule', val: fw.label, cls: '' },
        { label: 'Commercial legitimacy', val: `${leg.total >= 0 ? '+' : ''}${leg.total.toFixed(1)}`, cls: leg.total >= 0 ? 'good' : 'bad' },
        { label: 'Trade agreements', val: String((c.trade || []).length), cls: '' },
      ],
    });
  }
  if (c.gov === 'councilRepublic') {
    return attachPlan({
      title: 'Federated Workplace Councils',
      desc: 'Delegates are elected every three years under workplace suffrage where workers and laborers vote with full weight alongside clerks.',
      metrics: [
        { label: 'Electorate rule', val: fw.label, cls: 'good' },
        { label: 'Lower-strata SOL', val: ((E.strataSol && E.strataSol.lower) || 0).toFixed(0), cls: ((E.strataSol && E.strataSol.lower) || 0) >= 38 ? 'good' : 'bad' },
        { label: 'Council legitimacy', val: `${leg.total >= 0 ? '+' : ''}${leg.total.toFixed(1)}`, cls: leg.total >= 0 ? 'good' : 'bad' },
      ],
    });
  }
  if (c.gov === 'corporateState') {
    return attachPlan({
      title: 'Syndicate Directorate',
      desc: 'Industrial cartels reinvest 70% of capitalist savings into private capital formation and settle leadership in the boardroom without palace coups.',
      metrics: [
        { label: 'Capitalist reinvestment', val: '70% of savings', cls: 'good' },
        { label: 'Business confidence', val: `${Math.round((E.conf || 1) * 100)}%`, cls: (E.conf || 1) >= 0.9 ? 'good' : 'bad' },
        { label: 'Syndicate legitimacy', val: `${leg.total >= 0 ? '+' : ''}${leg.total.toFixed(1)}`, cls: leg.total >= 0 ? 'good' : 'bad' },
      ],
    });
  }
  if (c.gov === 'communist') {
    const fyp = c.fyp && game.month < c.fyp.end ? c.fyp : null;
    if (fyp) {
      const def = FIVE_YEAR_PLANS[fyp.key];
      const now = planOutputNow(game, c, fyp.key);
      const ratio = clamp(now / Math.max(1, fyp.target), 0, 1.25);
      return {
        title: `Active Five-Year Plan: ${def.name}`,
        desc: `State investment prioritizes ${def.buildings.map(b => BUILDINGS[b].name.toLowerCase()).join(', ')}. ${Math.max(0, fyp.end - game.month)} months remaining.`,
        metrics: [
          { label: 'Target fulfillment', val: `${Math.round(ratio * 100)}%`, cls: ratio >= 1 ? 'good' : ratio >= 0.85 ? 'warn' : 'bad' },
          { label: 'Deadline', val: gameDate(game, fyp.end), cls: '' },
        ],
        bar: { label: 'Plan output vs. target', pct: Math.min(100, ratio * 100), color: ratio >= 1 ? 'var(--good)' : 'var(--gold)' },
      };
    }
    return {
      title: 'Central Planning & Party Plenum',
      desc: 'No Five-Year Plan is active. Launch a plan below to steer state construction into heavy industry, agriculture or defense.',
      metrics: c.fypResult && game.month < c.fypResult.until
        ? [{ label: 'Last plan', val: c.fypResult.met ? 'Fulfilled (+8 legitimacy)' : 'Missed (−8 legitimacy)', cls: c.fypResult.met ? 'good' : 'bad' }]
        : [],
    };
  }
  if (c.gov === 'junta') {
    const gens = c.generals || [];
    const avgOff = gens.length ? gens.reduce((s, g) => s + (g.loyalty || 50), 0) / gens.length : 50;
    const due = c.juntaPromise == null ? 72 : c.juntaPromise;
    const left = due - c.monthsInRegime;
    return attachPlan({
      title: 'Supreme Officer Council',
      desc: 'The junta relies on officer cohesion. Rotate the presidency to keep generals loyal, or coup-proof command at the cost of battlefield skill.',
      metrics: [
        { label: 'Avg. officer loyalty', val: `${Math.round(avgOff)}`, cls: avgOff >= 55 ? 'good' : 'bad' },
        { label: 'Civilian rule promise', val: left > 0 ? `${left} mo remaining` : `Overdue (${-left} mo)`, cls: left > 0 ? '' : 'bad' },
        ...(c.coupProofMonths > 0 ? [{ label: 'Coup-proofing active', val: `${Math.ceil(c.coupProofMonths)} mo (−8% army)`, cls: 'warn' }] : []),
      ],
    });
  }
  if (c.gov === 'constMonarchy') {
    const pop = c.crownPop == null ? 60 : c.crownPop;
    return attachPlan({
      title: 'Crown Reserve Powers',
      desc: 'The monarch\'s standing lends constitutional legitimacy and allows the Crown to dissolve a deadlocked parliament.',
      metrics: [
        { label: 'Crown popularity', val: `${Math.round(pop)}`, cls: pop >= 55 ? 'good' : 'warn' },
        { label: 'Legitimacy contribution', val: `${leg.total >= 0 ? '+' : ''}${leg.total.toFixed(1)}`, cls: leg.total >= 0 ? 'good' : 'bad' },
      ],
    });
  }
  if (c.gov === 'theocracy') {
    return attachPlan({
      title: 'Clerical Council & Sacred Law',
      desc: 'Sacred legitimacy is sustained by a devoted clergy and eroded as literacy spreads secular ideas. The Council of the Faithful chooses each successor.',
      metrics: [
        { label: 'National literacy', val: `${Math.round((E.literacy || 0) * 100)}%`, cls: (E.literacy || 0) > 0.55 ? 'warn' : '' },
        { label: 'Faith legitimacy net', val: `${leg.total >= 0 ? '+' : ''}${leg.total.toFixed(1)}`, cls: leg.total >= 0 ? 'good' : 'bad' },
      ],
    });
  }
  if (c.gov === 'fascist') {
    return attachPlan({
      title: 'Leader Cult & Autarky',
      desc: 'The regime draws legitimacy from charisma, military renown and victories; defeat shatters the myth. Autarky drives redirect state construction into raw materials.',
      metrics: [
        { label: 'Leader cult effect', val: `${leg.total >= 0 ? '+' : ''}${leg.total.toFixed(1)}`, cls: leg.total >= 0 ? 'good' : 'bad' },
        ...(c.flags && c.flags.autarkyUntil > game.month ? [{ label: 'Autarky drive', val: `${c.flags.autarkyUntil - game.month} mo left`, cls: 'warn' }] : []),
      ],
    });
  }
  if (c.gov === 'absMonarchy') {
    return attachPlan({
      title: 'The Royal Court & Succession',
      desc: 'Hereditary rule rests on the loyalty of clergy, officers and landowners. Summoning the Noble Diet shores up traditional fealty.',
      metrics: [
        { label: 'Dynasty', val: c.dynasty || (c.leader && c.leader.last) || 'Royal House', cls: '' },
        { label: 'Heir', val: c.heir ? `${c.heir.name} (${c.heir.age})` : 'None', cls: c.heir ? 'good' : 'bad' },
      ],
    });
  }
  return attachPlan({
    title: 'Parliamentary Institutions',
    desc: 'Free elections renew the government\'s mandate. Bipartisan commissions can break legislative deadlock on contentious reforms.',
    metrics: [
      { label: 'Electorate rule', val: fw.label, cls: '' },
      { label: 'Mandate', val: typeof mandateOf === 'function' ? `${Math.round(mandateOf(game, c) * 100)}%` : '0%', cls: '' },
    ],
  });
}

// ------------------------------------------------------------------ regime actions

const REGIME_ACTIONS = registerActionTable('regime', {
  royalDissolve: {
    name: 'Royal Dissolution', wait: 36,
    desc: 'Invoke the Crown\'s reserve power to dissolve parliament and call snap elections in 2 months. Eases unrest (−6), costs Crown popularity (−10) and intelligentsia (−5).',
    check: (game, c) => {
      if (c.gov !== 'constMonarchy') return 'hidden';
      if (c.emergency) return 'Suspended under emergency rule.';
      if (c.nextElection != null && c.nextElection <= game.month + 3) return 'Elections are already imminent.';
      return null;
    },
    run(game, c) {
      c.nextElection = game.month + 2;
      c.crownPop = clamp((c.crownPop == null ? 60 : c.crownPop) - 10, 10, 100);
      adjust(c, { unrest: -6, intelligentsia: -5 });
      return 'The monarch dissolves parliament. Snap elections will be held in two months.';
    },
    ai: (game, c) => (c.coalition && c.coalition.minority && c.stability < 45 ? 0.08 : 0),
    log: true,
  },
  royalTour: {
    name: 'Royal Progress', money: 0.0006, wait: 36,
    desc: 'The monarch tours the provinces (0.06% of GDP). Raises Crown popularity (+10) and legitimacy (+4).',
    check: (game, c) => (c.gov !== 'constMonarchy' || !c.monarch ? 'hidden' : null),
    run(game, c) {
      const bonus = c.monarch && c.monarch.skills ? Math.round((crownCharisma(c) - 5) * 0.6) : 0;
      c.crownPop = clamp((c.crownPop == null ? 60 : c.crownPop) + 10 + bonus, 10, 100);
      adjust(c, { legitimacy: 4 + Math.max(0, bonus), approval: 2 });
      return `${c.monarch.name} is warmly received across the realm. Crown popularity rises.`;
    },
    ai: (game, c) => (c.legitimacy < 55 || (c.crownPop != null && c.crownPop < 45) ? 0.05 : 0),
    log: true,
  },
  rotateJunta: {
    name: 'Rotate Junta Presidency', wait: 48,
    desc: 'Hand the chairmanship to the most loyal senior general. Resets the return-to-barracks clock, raises officer & military loyalty (+10 / +8), at a minor transition dip (−3 stability).',
    check: (game, c) => {
      if (c.gov !== 'junta') return 'hidden';
      if (!(c.generals && c.generals.length)) return 'No senior general available.';
      return null;
    },
    run(game, c) {
      const pick = c.generals.slice().sort((a, b) => (b.loyalty + b.skills.mil * 3) - (a.loyalty + a.skills.mil * 3))[0];
      const old = c.leader;
      c.generals = c.generals.filter(g => g !== pick);
      old.role = 'general'; old.loyalty = clamp((old.loyalty == null ? 65 : old.loyalty) + 5, 45, 95);
      c.generals.push(old);
      pick.role = 'leader'; pick.since = game.month;
      c.leader = pick;
      c.juntaPromise = c.monthsInRegime + 60;
      for (const g of c.generals) g.loyalty = clamp(g.loyalty + 10, 0, 100);
      adjust(c, { military: 8, legitimacy: 5, stability: -3 });
      return `General ${pick.name} assumes the rotating presidency of the council; ${old.name} returns to high command.`;
    },
    ai: (game, c) => (c.monthsInRegime > (c.juntaPromise == null ? 72 : c.juntaPromise) ? 0.12 : 0),
    log: true,
  },
  coupProof: {
    name: 'Coup-Proof Command', wait: 36,
    desc: 'Replace the most disloyal general with a loyalist officer and tighten internal command checks. Reduces coup risk, but trims army effectiveness by 8% for two years.',
    check: (game, c) => (c.gov !== 'junta' || !(c.generals && c.generals.length) ? 'hidden' : null),
    run(game, c) {
      const worst = c.generals.slice().sort((a, b) => a.loyalty - b.loyalty)[0];
      c.generals = c.generals.filter(g => g !== worst);
      const loyalist = makeGeneral(game, c);
      loyalist.loyalty = clamp(loyalist.loyalty + 25, 65, 98);
      loyalist.skills.mil = clamp(loyalist.skills.mil - 2, 1, 10);
      c.generals.push(loyalist);
      c.coupProofMonths = 24;
      adjust(c, { stability: 4, military: -3 });
      return `General ${worst.name} is sidelined; loyalist General ${loyalist.name} takes command. Army effectiveness −8% for two years.`;
    },
    ai: (game, c) => ((c.generals || []).some(g => g.loyalty < 30) ? 0.15 : 0),
    log: true,
  },
  meritAudit: {
    name: 'Meritocratic Review', money: 0.0005, wait: 24,
    desc: 'Audit ministries and recruit specialist candidates (0.05% of GDP). Refreshes cabinet pools with high-skill technocrats, cuts corruption (−4), intelligentsia +4.',
    check: (game, c) => (c.gov !== 'technocracy' ? 'hidden' : null),
    run(game, c) {
      c.candidates = {};
      for (const post of POST_KEYS) candidatesFor(game, c, post);
      adjust(c, { corruption: -4, intelligentsia: 4, workers: -2 });
      return 'The Directorate completes a civil-service review. Specialist candidates are ready for appointment.';
    },
    ai: (game, c) => (c.corruption > 22 ? 0.08 : 0.02),
    log: true,
  },
  fypHeavy: {
    name: '5-Year Plan: Heavy Industry', wait: 12,
    desc: FIVE_YEAR_PLANS.heavy.desc,
    check: (game, c) => {
      if (!canFiveYearPlan(c)) return 'hidden';
      if (c.fyp && game.month < c.fyp.end) return `Another Five-Year Plan runs until ${gameDate(game, c.fyp.end)}.`;
      return null;
    },
    run: (game, c) => startFiveYearPlan(game, c, 'heavy'),
    ai: (game, c) => (!c.fyp || game.month >= c.fyp.end ? 0.18 : 0),
  },
  fypAgri: {
    name: '5-Year Plan: Agriculture', wait: 12,
    desc: FIVE_YEAR_PLANS.agri.desc,
    check: (game, c) => {
      if (!canFiveYearPlan(c)) return 'hidden';
      if (c.fyp && game.month < c.fyp.end) return `Another Five-Year Plan runs until ${gameDate(game, c.fyp.end)}.`;
      return null;
    },
    run: (game, c) => startFiveYearPlan(game, c, 'agri'),
    ai: (game, c) => ((!c.fyp || game.month >= c.fyp.end) && c.econ && c.econ.fulfill && c.econ.fulfill.grain < 0.92 ? 0.35 : 0.06),
  },
  fypDefense: {
    name: '5-Year Plan: Defense', wait: 12,
    desc: FIVE_YEAR_PLANS.defense.desc,
    check: (game, c) => {
      if (!canFiveYearPlan(c)) return 'hidden';
      if (c.fyp && game.month < c.fyp.end) return `Another Five-Year Plan runs until ${gameDate(game, c.fyp.end)}.`;
      return null;
    },
    run: (game, c) => startFiveYearPlan(game, c, 'defense'),
    ai: (game, c) => ((!c.fyp || game.month >= c.fyp.end) && (isAtWar(game, c.id) || (c.revanchism || 0) > 0.25) ? 0.35 : 0.04),
  },
  moralCrusade: {
    name: 'Sacred Convocation', money: 0.0005, wait: 36,
    desc: 'Convene the clerical hierarchy to renew public devotion (0.05% of GDP). Clergy +8, legitimacy +5, unrest −5; intelligentsia −8, minorities −6.',
    check: (game, c) => (c.gov !== 'theocracy' ? 'hidden' : null),
    run(game, c) {
      adjust(c, { clergy: 8, legitimacy: 5, unrest: -5, intelligentsia: -8, minorities: -6 });
      return 'The Council of the Faithful proclaims a nationwide spiritual renewal.';
    },
    ai: (game, c) => (c.legitimacy < 55 || c.unrest > 35 ? 0.08 : 0),
    log: true,
  },
  autarkyDrive: {
    name: 'Autarky Campaign', wait: 48,
    desc: 'Steer state investment into raw materials (mines, oil wells, farms) for three years. Cuts trade openness (−6%) while boosting military (+5) and legitimacy (+4).',
    check: (game, c) => {
      if (c.gov !== 'fascist') return 'hidden';
      if (c.flags && c.flags.autarkyUntil > game.month) return `Active for ${c.flags.autarkyUntil - game.month} more months.`;
      return null;
    },
    run(game, c) {
      c.flags = c.flags || {};
      c.flags.autarkyUntil = game.month + 36;
      adjust(c, { military: 5, legitimacy: 4, business: -3 });
      return 'The state launches an autarky drive to secure domestic ore, fuel and grain.';
    },
    ai: (game, c) => (isAtWar(game, c.id) || (c.revanchism || 0) > 0.2 ? 0.1 : 0.03),
    log: true,
  },
  charterExchange: {
    name: 'Charter Commercial Exchange', money: 0.001, wait: 48,
    desc: 'Sponsor port bourses and merchant clearing houses (0.1% of GDP). Raises business confidence (+12%), trade openness (+4% for 3 years) and business loyalty (+6); workers −4.',
    check: (game, c) => (c.gov !== 'oligarchy' ? 'hidden' : null),
    run(game, c) {
      c.flags = c.flags || {};
      c.flags.charterUntil = game.month + 36;
      if (c.econ && c.econ.conf != null) c.econ.conf = clamp(c.econ.conf + 0.12, 0.3, 1.8);
      adjust(c, { business: 6, workers: -4 });
      return 'A new commercial exchange opens, drawing merchant capital and foreign trade.';
    },
    ai: (game, c) => (c.econ && c.econ.conf < 0.95 ? 0.1 : 0.03),
    log: true,
  },
  workersCongress: {
    name: 'All-Councils Congress', wait: 36,
    desc: 'Convene delegates from every factory and municipal council to renew the social pact. Workers +8, legitimacy +5, unrest −5; business −6.',
    check: (game, c) => (c.gov !== 'councilRepublic' ? 'hidden' : null),
    run(game, c) {
      adjust(c, { workers: 8, legitimacy: 5, unrest: -5, business: -6 });
      return 'Workplace delegates gather in national congress, reaffirming the federated councils.';
    },
    ai: (game, c) => (c.unrest > 30 || c.factions.workers < 55 ? 0.09 : 0.02),
    log: true,
  },
  syndicateCompact: {
    name: 'Syndicate Industrial Pact', wait: 36,
    desc: 'Channel a quarter of the state investment fund into private industrial syndicates. Boosts business confidence (+10%) and business loyalty (+6); workers −5.',
    check: (game, c) => {
      if (c.gov !== 'corporateState') return 'hidden';
      if (!(c.econ && c.econ.statePool > 1000)) return 'The state investment fund is empty.';
      return null;
    },
    run(game, c) {
      const move = (c.econ.statePool || 0) * 0.25;
      c.econ.statePool -= move;
      c.econ.investPool = (c.econ.investPool || 0) + move;
      if (c.econ.conf != null) c.econ.conf = clamp(c.econ.conf + 0.10, 0.3, 1.8);
      adjust(c, { business: 6, workers: -5 });
      return `The Syndicate Board redirects ${fmtMoney(move / 1e6)} into private industrial syndicates.`;
    },
    ai: (game, c) => (c.econ && c.econ.statePool > 20000 ? 0.08 : 0),
    log: true,
  },
  royalCourtDiet: {
    name: 'Summon Noble Diet', money: 0.0006, wait: 36,
    desc: 'Convene landed magnates and bishops at court (0.06% of GDP). Legitimacy +5, clergy +5, business +5, unrest −3; intelligentsia −4.',
    check: (game, c) => (c.gov !== 'absMonarchy' ? 'hidden' : null),
    run(game, c) {
      adjust(c, { legitimacy: 5, clergy: 5, business: 5, unrest: -3, intelligentsia: -4 });
      return 'The estates of the realm assemble at court and renew their oath to the throne.';
    },
    ai: (game, c) => (c.legitimacy < 52 || c.stability < 48 ? 0.07 : 0),
    log: true,
  },
  bipartisanCommission: {
    name: 'Bipartisan Commission', wait: 36,
    desc: 'Form a cross-party commission to break legislative gridlock. Advances an active bill (+20 progress), or restores legitimacy (+4) and calms unrest (−4).',
    check: (game, c) => (c.gov !== 'democracy' ? 'hidden' : null),
    run(game, c) {
      if (c.reform) {
        c.reform.progress = Math.min(99, c.reform.progress + 20);
        adjust(c, { legitimacy: 2 });
        return `Cross-party compromise advances the "${LAW_CATS[c.reform.cat].opts[c.reform.opt].name}" bill (+20 progress).`;
      }
      adjust(c, { legitimacy: 4, unrest: -4 });
      return 'A cross-party commission calms partisan tensions and reinforces parliamentary legitimacy.';
    },
    ai: (game, c) => (c.reform && c.reform.months >= 3 ? 0.14 : (c.legitimacy < 55 ? 0.04 : 0)),
    log: true,
  },
});

function regimeActionList(game, c) {
  return listActions(game, c, REGIME_ACTIONS, null, { scope: 'regime' });
}

function performRegimeAction(game, id) {
  const c = game.countries[game.player];
  return performAction(game, c, REGIME_ACTIONS, id, null, { scope: 'regime' });
}

// Monthly regime tick (called from tickPolitics in sim.js).
function tickRegimes(game, c) {
  if (c.coupProofMonths > 0) c.coupProofMonths = Math.max(0, countdown(c.coupProofMonths));
  // Constitutional monarchy: Crown popularity drifts with the monarch's charisma and national stability.
  if (c.gov === 'constMonarchy' && c.monarch) {
    const target = clamp(52 + (crownCharisma(c) - 5) * 4 + (c.stability - 50) * 0.25, 15, 95);
    c.crownPop = (c.crownPop == null ? target : c.crownPop) + (target - (c.crownPop == null ? target : c.crownPop)) * smooth(0.04);
  }
  // Evaluate active Five-Year Plan at its deadline.
  if (c.fyp && game.month >= c.fyp.end) {
    const def = FIVE_YEAR_PLANS[c.fyp.key];
    const actual = planOutputNow(game, c, c.fyp.key);
    const met = actual >= c.fyp.target * 0.98;
    const pctDone = Math.round(actual / Math.max(1, c.fyp.target) * 100);
    c.fypResult = { key: c.fyp.key, met, until: game.month + 60, pct: pctDone };
    c.fyp = null;
    if (met) {
      adjust(c, { legitimacy: 8, workers: 8, stability: 4 });
      logNews(game, `${c.name} fulfills its Five-Year ${def.name} (${pctDone}% of target)!`, 'gov', [c.id]);
      if (isPlayer(game, c)) notify(game, 'Five-Year Plan Fulfilled', `The ${def.name} reached ${pctDone}% of its production target. Legitimacy +8, workers +8, stability +4.`);
    } else {
      adjust(c, { legitimacy: -8, workers: -6, unrest: 6 });
      logNews(game, `${c.name} falls short of its Five-Year ${def.name} (${pctDone}% of target).`, 'crisis', [c.id]);
      if (isPlayer(game, c)) notify(game, 'Five-Year Plan Missed', `The ${def.name} reached only ${pctDone}% of its production target. Legitimacy −8, workers −6, unrest +6.`);
    }
  }
  // A bid to remake the state, the player's or an AI government's, goes on month by month (regimebid.js).
  if (typeof tickRegimeBid === 'function') tickRegimeBid(game, c);
  // AI nations use the exact same regime actions and plans.
  if (!isPlayer(game, c) && game.rng.chance(perStepChance(0.25))) {
    const cands = [];
    for (const a of actionEntries(REGIME_ACTIONS)) {
      const w = aiActionWeight(game, c, a, null, { scope: 'regime' });
      if (w > 0) cands.push({ a, w });
    }
    if (cands.length) {
      const chosen = game.rng.weighted(cands, x => x.w).a;
      performAction(game, c, REGIME_ACTIONS, chosen.id, null, { scope: 'regime' });
    }
  }
}
