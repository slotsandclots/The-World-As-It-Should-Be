'use strict';
// Silent systems get choices (ROADMAP, "Content density", step 6).
//
// Research, notable people, ideas from abroad and migration used to run on their own and report a line
// in the news. Here each raises a short choice when something happens in it, and every answer changes
// something real in that system. Each choice is an event marked `stirring: true` (triggered, never drawn
// at random). The player gets it as a dialog; an AI nation answers the same options by its weights
// (aiCrisis, arena.js), so the world runs by one rule (rule 6, the owner's decision).
//
//   techMastered       our scientists finish a technology: keep it for our firms, sell licenses, or publish it
//   researchRace       a rival is ahead of us on the same project: a crash programme, work together, or let them win
//   figureControversy  a famous writer or thinker far from the regime's ideas: honour them, let them write, or silence them
//   asylumPlea         a banned writer from abroad asks us for asylum: grant it, grant it on terms, or turn them away
//   exileReturn        one of our own in exile for years: pardon them, leave them abroad, or strip their citizenship
//   inventorCourted    a richer nation courts one of our inventors: a laboratory to keep them, let them go, or no passport
//   ideasAbroad        an idea foreign to the regime spreads from abroad: let the debate run, answer it, or censor it
//   refugeeWave        refugees from a war reach our border: open it, admit only our kin, or close it (for three years)
//   emigration         many of our people leave for abroad: help them go, works where they leave, or forbid it
//   newcomers          many people settle among us from abroad: schools and papers for them, quotas, or let them be
//
// Pace: each kind comes at most once per STIR.COOLDOWN[kind] months for a nation, and any two at least
// STIR.GAP months apart; only one waits for the player at a time.

const STIR = {
  GAP: 3,               // months between any two of these choices for one nation
  COOLDOWN: { techMastered: 18, researchRace: 30, figureControversy: 36, asylumPlea: 24, exileReturn: 48, inventorCourted: 48, ideasAbroad: 24, refugeeWave: 24, emigration: 36, newcomers: 36 },
  BREAKTHROUGH: 0.7,    // chance a finished technology raises the choice
  RACE_CHANCE: 0.06,    // monthly chance a nation notices a rival ahead on its own project
  RACE_AHEAD: 1.15,     // the rival's share of the work done must be this many times ours
  CRASH: 0.0012, CRASH_MONTHS: 5, JOINT_MONTHS: 3, // a crash programme's cost (share of yearly GDP) and gain; work done together
  SECRET: 60,           // months a technology kept for our firms is refused to foreign requests (approaches.js, know-how)
  LICENSE: 0.0012,      // licenses: this share of each buyer's yearly GDP
  BUYERS: 3,            // at most this many nations buy licenses
  LICENSE_MONTHS: 4, PUBLISH_MONTHS: 5, // months of research a buyer, or a nation working on it, gains
  RENOWN: 30,           // renown at which a writer or thinker far from the regime becomes a question
  FAR: 0.6,             // how far from the regime's ideas counts as far
  EXILE_MONTHS: 48,     // months in exile before the question of a return
  IDEAS_CHANCE: 0.1,   // monthly chance a strong foreign current raises the question
  IDEAS_SHOCK: 0.1, IDEAS_CURRENT: 0.2,
  BRAIN_CHANCE: 0.25,   // yearly chance a richer nation courts a renowned inventor
  WAVE: 0.0003,         // refugees at the border: this share of our people (and at least 1,000)
  WAVE_MONTHS: 36,      // the stance chosen holds this long, then the border follows the law again
  MIGRANTS: 0.003,      // a year's emigrants or immigrants above this share of the people raises the question
  EMIG_MONTHS: 36,      // how long a ban, help with passage, quotas or schooling last
};

// ------------------------------------------------------------------ asking

function stirReady(game, c, kind) {
  const S = c.stirred || {};
  if (S.last != null && game.month - S.last < STIR.GAP) return false;
  return S[kind] == null || game.month - S[kind] >= STIR.COOLDOWN[kind];
}

// Put the choice to the nation: a dialog for the player, a weighed answer for an AI government.
// Returns true when it was put.
function stirAsk(game, c, id, ctx) {
  if (!c || !c.alive || !stirReady(game, c, id)) return false;
  const ev = eventById(id);
  if (!ev) return false;
  ctx = Object.assign({}, ev.setup ? ev.setup(game, c, ctx || {}) : {}, ctx || {}, { _setup: true });
  if (ev.cond && !ev.cond(game, c, ctx)) return false;
  if (isPlayer(game, c)) {
    if (game.campaign && !game.campaign.ended && game.campaign.step < 7) return false; // not while the campaign teaches the basics
    if (game.pending.some(p => p.type === 'event' && (eventById(p.id) || {}).stirring)) return false;
  }
  c.stirred = c.stirred || {};
  c.stirred[id] = game.month; c.stirred.last = game.month;
  const st = (game.stats = game.stats || {}).stirrings = game.stats.stirrings || {};
  st[id] = (st[id] || 0) + 1;
  if (isPlayer(game, c)) presentEvent(game, c, ev, ctx);
  else if (typeof aiCrisis === 'function') aiCrisis(game, c, ev, ctx);
  return true;
}

const stNation = (game, id) => (id != null && game.countries[id] && game.countries[id].alive ? game.countries[id] : null);
const stName = (game, id) => (id != null && game.countries[id] ? formalName(game.countries[id]) : 'a foreign power');
const stGdp = c => c.gdpNom || c.gdp || 0;
function stFigure(game, ctx) {
  const o = stNation(game, ctx && ctx.owner);
  return o ? (o.figures || []).find(f => f.id === ctx.fig) || null : null;
}

// ------------------------------------------------------------------ hooks the systems call

// tech.js: a technology is finished.
function stirResearch(game, c, tech) {
  if (!stirReady(game, c, 'techMastered') || !game.rng.chance(STIR.BREAKTHROUGH)) return;
  stirAsk(game, c, 'techMastered', { tech });
}
// tech.js, monthly: a rival is ahead of us on the project we are working on.
function stirResearchRace(game, c) {
  if (!stirReady(game, c, 'researchRace')) return;
  const rival = stRival(game, c);
  if (rival && game.rng.chance(perStepChance(STIR.RACE_CHANCE))) stirAsk(game, c, 'researchRace', { tech: c.research.current, from: rival.id });
}
// The nation furthest ahead on our current project, if it is clearly ahead of us.
function stRival(game, c) {
  const R = c.research, id = R && R.current;
  if (!id || !TECHS[id]) return null;
  const mine = R.progress / TECHS[id].cost;
  let best = null, bv = 0;
  for (const o of game.countries) {
    if (!o.alive || o.id === c.id || !o.research || o.research.current !== id) continue;
    const v = o.research.progress / TECHS[id].cost;
    if (v > Math.max(0.1, mine * STIR.RACE_AHEAD) && v > bv) { bv = v; best = o; }
  }
  return best;
}
// A technology kept for our own firms: foreign requests for it are refused (approaches.js).
function techSecret(game, c, tech) {
  const s = c.research && c.research.secret;
  return !!(s && s.tech === tech && s.until > game.month);
}

// figures.js, after a work is published: a famous writer or thinker far from the regime.
function stirFigure(game, c, f) {
  if (f.kind === 'inventor' || f.exile != null || f.banned || f.asked || f.renown < STIR.RENOWN) return;
  if (ideoDist(f.ideo, GOVS[c.gov]) < STIR.FAR) return;
  if (stirAsk(game, c, 'figureControversy', { owner: c.id, fig: f.id })) f.asked = true;
}

// figures.js, when a banned figure flees to a host: the host decides whether to keep them.
function stirAsylum(game, c, f, host) {
  stirAsk(game, host, 'asylumPlea', { from: c.id, owner: c.id, fig: f.id });
}

// Yearly (figures.js): exiles who have been away for years, and inventors courted from abroad.
function stirFiguresYearly(game, c) {
  for (const f of c.figures || []) {
    if (f.exile != null && f.exiledAt != null && game.month - f.exiledAt >= STIR.EXILE_MONTHS && stNation(game, f.exile)) {
      if (stirAsk(game, c, 'exileReturn', { owner: c.id, fig: f.id, from: f.exile })) return;
    }
  }
  const inv = (c.figures || []).filter(f => f.kind === 'inventor' && f.exile == null && f.renown >= 35).sort((a, b) => b.renown - a.renown)[0];
  if (inv && stirReady(game, c, 'inventorCourted') && game.rng.chance(STIR.BRAIN_CHANCE)) {
    const host = stRichSuitor(game, c);
    if (host) stirAsk(game, c, 'inventorCourted', { owner: c.id, fig: inv.id, from: host.id });
  }
}
// A richer nation at peace with us, whose academy would want our inventor.
function stRichSuitor(game, c) {
  const per = x => stGdp(x) / Math.max(1, x.pop);
  const os = game.countries.filter(o => o.alive && o.id !== c.id && !atWarWith(game, c.id, o.id) && per(o) > per(c) * 1.3 && (o.figures || []).length < FIGURE_CAP);
  return os.length ? os.sort((a, b) => per(b) - per(a))[0] : null;
}

// ideas.js, monthly: a current foreign to the regime grows strong.
function stirIdeas(game, c) {
  if (!stirReady(game, c, 'ideasAbroad')) return;
  const k = stForeignCurrent(game, c);
  if (k && game.rng.chance(perStepChance(STIR.IDEAS_CHANCE))) stirAsk(game, c, 'ideasAbroad', { k, from: stIdeaSource(game, c, k) });
}
function stForeignCurrent(game, c) {
  const own = CURRENT_OF_GOV[c.gov];
  let best = null, bv = 0;
  for (const k of CURRENT_KEYS) {
    if (k === own) continue;
    const s = (c.ideaShock && c.ideaShock[k]) || 0, cur = (c.currents && c.currents[k]) || 0;
    if (s < STIR.IDEAS_SHOCK && cur < STIR.IDEAS_CURRENT) continue;
    const v = s * 2 + cur;
    if (v > bv) { bv = v; best = k; }
  }
  return best;
}
// The neighbor or partner whose regime carries the idea, if any.
function stIdeaSource(game, c, k) {
  const near = getNeighbors(game, c.id).concat(c.trade || []).map(id => game.countries[id]).filter(o => o && o.alive && CURRENT_OF_GOV[o.gov] === k);
  return near.length ? near.sort((a, b) => b.gdp - a.gdp)[0].id : null;
}

// refugees.js: the first wave of refugees at a nation's border. Returns true when the choice was put.
function stirRefugees(game, h, from, n) {
  if (!(n > Math.max(1000, h.pop * STIR.WAVE))) return false;
  return stirAsk(game, h, 'refugeeWave', { from: from.id });
}

// peoples.js, yearly: many leaving, or many arriving.
function stirMigration(game, c) {
  const Y = c.migYear;
  if (!c.alive || !Y || isAtWar(game, c.id)) return;
  if (Y.out > c.pop * STIR.MIGRANTS && Y.out > Y.in) stirAsk(game, c, 'emigration', {});
  else if (Y.in > c.pop * STIR.MIGRANTS) stirAsk(game, c, 'newcomers', {});
}
// How the choices act on migration (peoples.js reads these).
function emigrationFactor(game, c) { return c.emigBan > game.month ? 0 : c.emigHelp > game.month ? 1.5 : 1; }
function immigrationFactor(game, c) { return c.immigQuota > game.month ? 0.4 : 1; }
function assimilationFactor(game, c) { return c.assimUntil > game.month ? 1.5 : 1; }

// ------------------------------------------------------------------ helpers for the answers

// Nations working on a technology we have, who would pay for licenses: at peace with us and not hostile, richest first.
function stBuyers(game, c, tech) {
  return game.countries.filter(o => o.alive && o.id !== c.id && o.research && o.research.current === tech && !atWarWith(game, c.id, o.id) && relation(game, c.id, o.id) >= -10)
    .sort((a, b) => stGdp(b) - stGdp(a)).slice(0, STIR.BUYERS);
}
// Research gained toward a technology: months of the nation's own rate if it is working on it.
function stResearchToward(o, tech, months) {
  if (!o.research || o.research.current !== tech) return 0;
  o.research.progress += researchRate(o) * months;
  return months;
}
// The poorest provinces of a nation (where emigrants come from).
function stPoorest(game, c, n) {
  return provincesOf(game, c.id).filter(p => p.pops && p.pop > 0).sort((a, b) => provinceSol(a) - provinceSol(b)).slice(0, n || 3);
}
// Spend out of the treasury into the savings of these classes in these provinces.
function stSpend(game, c, provs, share, classes) {
  const amt = share * stGdp(c);
  if (!(amt > 0) || !provs.length) return 0;
  // Only what reaches someone leaves the treasury (as with relief, dealPaid in budgetbill.js).
  const paid = spendAmong(provs, amt, classes);
  adjustTreasury(game, c, -paid);
  return paid;
}
// Move a figure from one nation to another (an inventor who leaves for good, an exile who stays abroad).
function stMoveFigure(game, from, to, f) {
  from.figures = (from.figures || []).filter(x => x !== f);
  if (to && (to.figures || []).length < FIGURE_CAP + 2) { f.exile = null; f.banned = false; delete f.exiledAt; (to.figures = to.figures || []).push(f); }
}
function stTechName(ctx) { return ctx.tech && TECHS[ctx.tech] ? TECHS[ctx.tech].name : 'the new technique'; }

// ------------------------------------------------------------------ the choices

EVENTS.push(
  {
    id: 'techMastered', stirring: true, triggered: true, kind: 'expression', title: 'A Breakthrough in Our Laboratories', weight: 1,
    cond: (game, c, ctx) => !!ctx.tech && hasTech(c, ctx.tech),
    setup: (game, c, ctx) => ({ tech: ctx && ctx.tech ? ctx.tech : (c.research && c.research.done.length ? c.research.done[c.research.done.length - 1] : null) }),
    text: (game, c, ctx) => {
      const buyers = stBuyers(game, c, ctx.tech);
      return `Our scientists have mastered ${stTechName(ctx).toLowerCase()}. Our manufacturers want it kept at home, where it gives them an edge. ${buyers.length ? `${formalName(buyers[0])}${buyers.length > 1 ? ' and others' : ''} are working on it and would pay for licenses.` : 'No one abroad is working on it yet, so there is no one to sell licenses to.'} The professors would publish it for the whole world and take the credit.`;
    },
    options: [
      { label: 'Keep it for our own industry', fx: { business: 3, intelligentsia: -1 },
        ai: (game, c) => 0.4 + Math.max(0, c.ideo.auth) * 0.5 + (GOVS[c.gov].aggression || 0) * 0.3,
        run: (game, c, ctx) => {
          const R = ensureResearch(c);
          R.secret = { tech: ctx.tech, until: game.month + STIR.SECRET };
          return `Our firms keep ${stTechName(ctx).toLowerCase()} to themselves: for ${yearsOf(STIR.SECRET)} years no foreign request for it will be granted.`;
        } },
      { label: 'Sell licenses abroad', fx: { business: 1 }, cond: (game, c, ctx) => stBuyers(game, c, ctx.tech).length > 0,
        ai: (game, c) => 0.5 + Math.max(0, c.ideo.econ) * 0.6 + (c.treasury < 0 ? 0.3 : 0),
        run: (game, c, ctx) => {
          const names = [];
          for (const o of stBuyers(game, c, ctx.tech)) {
            apTransfer(game, o, c, STIR.LICENSE * stGdp(o));
            stResearchToward(o, ctx.tech, STIR.LICENSE_MONTHS);
            addRel(game, c.id, o.id, 3);
            names.push(o.name);
          }
          return `${names.join(', ')} buy licenses. The fees come into our treasury; relations +3 with each.`;
        } },
      { label: 'Publish it for all the world', fx: { intelligentsia: 4, legitimacy: 2, business: -2 },
        ai: (game, c) => 0.25 + Math.max(0, -c.ideo.auth) * 0.5 + Math.max(0, -c.ideo.econ) * 0.3,
        run: (game, c, ctx) => {
          let helped = 0;
          for (const o of game.countries) {
            if (!o.alive || o.id === c.id) continue;
            if (stResearchToward(o, ctx.tech, STIR.PUBLISH_MONTHS)) helped++;
            if (o.research && !hasTech(o, ctx.tech) && relation(game, c.id, o.id) > 10) addRel(game, c.id, o.id, 2);
          }
          return `The papers appear in every journal. ${helped ? `${helped} nation${helped > 1 ? 's' : ''} working on it gain ${STIR.PUBLISH_MONTHS} months, and ` : ''}friends abroad think better of us.`;
        } },
    ],
  },
  {
    id: 'researchRace', stirring: true, triggered: true, kind: 'expression', title: 'A Race to the Same Discovery', weight: 1,
    cond: (game, c, ctx) => !!ctx.tech && !!c.research && c.research.current === ctx.tech && !!stNation(game, ctx.from),
    setup: (game, c, ctx) => {
      if (ctx && ctx.tech) return {};
      const R = c.research, id = R && R.current;
      if (!id) return {};
      const o = stRival(game, c) || game.countries.find(x => x.alive && x.id !== c.id && x.research);
      if (o && o.research.current !== id) { o.research.current = id; o.research.progress = Math.max(o.research.progress, R.progress * 2 + 1); }
      return { tech: id, from: o ? o.id : null };
    },
    text: (game, c, ctx) => `Our attachés report that the ${stName(game, ctx.from)} is working on ${stTechName(ctx).toLowerCase()} too, and is further along than we are. Whoever gets there first will sell it to the rest. The academy asks for money to catch up; the foreign ministry suggests working together.`,
    options: [
      { label: 'Fund a crash programme', fx: { money: -STIR.CRASH, intelligentsia: 2 },
        ai: (game, c) => 0.3 + (c.treasury > 0 ? 0.4 : 0) + (GOVS[c.gov].aggression || 0) * 0.3,
        run: (game, c, ctx) => { stResearchToward(c, ctx.tech, STIR.CRASH_MONTHS); spendInCapital(game, c, STIR.CRASH, ['clerks', 'workers']); return `Laboratories run day and night: ${STIR.CRASH_MONTHS} months of research gained.`; } },
      { label: 'Propose to work on it together', fx: { intelligentsia: 1 },
        ai: (game, c, ctx) => 0.3 + Math.max(0, relation(game, c.id, ctx.from)) / 50,
        run: (game, c, ctx) => {
          const o = stNation(game, ctx.from); if (!o) return '';
          if (relation(game, c.id, o.id) >= 0 && !atWarWith(game, c.id, o.id)) {
            stResearchToward(c, ctx.tech, STIR.JOINT_MONTHS); stResearchToward(o, ctx.tech, STIR.JOINT_MONTHS); addRel(game, c.id, o.id, 6);
            return `They agree. Both academies gain ${STIR.JOINT_MONTHS} months, and relations +6.`;
          }
          addRel(game, c.id, o.id, -2);
          return 'They refuse to share with us. Relations −2.';
        } },
      { label: 'Let them win, and buy it later', fx: { business: 1 },
        ai: () => 0.4,
        run: (game, c, ctx) => {
          const R = c.research, o = stNation(game, ctx.from);
          // The academy turns to the cheapest other project; switching wastes half the work (as setResearch does).
          const alt = TECH_KEYS.filter(id => id !== ctx.tech && techAvailable(c, id)).sort((x, y) => TECHS[x].cost - TECHS[y].cost)[0];
          if (!alt) return 'There is nothing else to work on: our scientists carry on.';
          R.progress *= 0.5; R.current = alt;
          return `Our scientists turn to ${TECHS[alt].name.toLowerCase()}. When the ${o ? formalName(o) : 'rival'} gets there, we can ask for its know-how.`;
        } },
    ],
  },
  {
    id: 'figureControversy', stirring: true, triggered: true, kind: 'expression', title: 'A Famous Voice Against Us', weight: 1,
    cond: (game, c, ctx) => { const f = stFigure(game, ctx); return !!f && f.exile == null && !f.banned; },
    setup: (game, c, ctx) => {
      if (ctx && ctx.fig != null) return { owner: c.id };
      const f = (c.figures || []).filter(x => x.kind !== 'inventor' && x.exile == null && !x.banned).sort((a, b) => ideoDist(b.ideo, GOVS[c.gov]) - ideoDist(a.ideo, GOVS[c.gov]))[0];
      return { owner: c.id, fig: f ? f.id : null };
    },
    text: (game, c, ctx) => {
      const f = stFigure(game, ctx);
      return `${f ? f.name : 'Our most famous writer'}${f ? `, ${FIGURE_KINDS[f.kind].name.toLowerCase()},` : ''} is read in every café of ${capitalName(game, c)}${f && f.works.length ? `, and "${f.works[f.works.length - 1].title}" is the talk of the season` : ''}. Their ideas are far from the government's. The ministers ask what is to be done.`;
    },
    options: [
      { label: 'Win them over with honours', fx: { money: -0.0005, intelligentsia: 3 },
        ai: (game, c) => 0.4 + Math.max(0, -c.ideo.auth) * 0.3 + (evTrait(c, 'cunning') || evTrait(c, 'diplomat') ? 0.4 : 0),
        run: (game, c, ctx) => {
          const f = stFigure(game, ctx); if (!f) return '';
          const G = GOVS[c.gov];
          f.patron = game.month + 36;
          spendInCapital(game, c, 0.0005, ['clerks']);
          f.ideo = { econ: (f.ideo.econ + G.econ) / 2, auth: (f.ideo.auth + G.auth) / 2 };
          return `${f.name} accepts a chair at the academy, and their next work is noticeably milder.`;
        } },
      { label: 'Let them write', fx: { intelligentsia: 2, freedom: 1 },
        ai: (game, c) => 0.3 + Math.max(0, -c.ideo.auth) * 0.8,
        run: (game, c, ctx) => {
          const f = stFigure(game, ctx); if (!f) return '';
          f.renown = clamp(f.renown + 4, 0, 100);
          const k = f.kind === 'thinker' ? f.field : (CURRENT_KEYS.map(x => [x, ideoDist(f.ideo, { econ: CURRENTS[x].pos[0], auth: CURRENTS[x].pos[1] })]).sort((a, b) => a[1] - b[1])[0] || [])[0];
          if (k) { c.ideaShock = c.ideaShock || {}; c.ideaShock[k] = (c.ideaShock[k] || 0) + 0.05; }
          return `The controversy sells books. ${f.name}'s ideas travel further${k ? `, and ${CURRENTS[k].name.toLowerCase()} gains readers` : ''}.`;
        } },
      { label: 'Ban their works', fx: {}, cond: (game, c) => repressionOf(c) >= 1 && pressStrength(c) < 1,
        ai: (game, c) => 0.2 + Math.max(0, c.ideo.auth) * 0.9,
        run: (game, c, ctx) => { const f = stFigure(game, ctx); return f ? banFigure(game, c, f) : ''; } },
      { label: 'Denounce them in the papers', fx: { intelligentsia: -3, legitimacy: -1 }, cond: (game, c) => pressStrength(c) === 1 || repressionOf(c) < 1,
        ai: (game, c) => 0.2 + Math.max(0, c.ideo.auth) * 0.6,
        run: (game, c, ctx) => { const f = stFigure(game, ctx); if (!f) return ''; f.renown = clamp(f.renown - 8, 0, 100); return `Ministers attack ${f.name} in every interview. Some readers drift away; the rest call it persecution.`; } },
    ],
  },
  {
    id: 'asylumPlea', stirring: true, triggered: true, kind: 'expression', title: 'A Banned Writer Asks for Asylum', weight: 1,
    cond: (game, c, ctx) => { const f = stFigure(game, ctx); return !!f && ctx.owner !== c.id && f.exile === c.id; },
    setup: (game, c, ctx) => {
      if (ctx && ctx.fig != null) return {};
      // For the audit and tests: a famous figure abroad, as if they had just fled to us.
      for (const o of game.countries) {
        if (!o.alive || o.id === c.id) continue;
        const f = (o.figures || []).find(x => x.kind !== 'inventor' && x.exile == null);
        if (f) { f.banned = true; f.exile = c.id; return { owner: o.id, from: o.id, fig: f.id }; }
      }
      return {};
    },
    text: (game, c, ctx) => {
      const f = stFigure(game, ctx);
      return `${f ? f.name : 'A famous writer'}, whose works are banned in the ${stName(game, ctx.owner)}, has crossed into our country and asks for asylum. Their government demands that we send them back, or at least keep them quiet.`;
    },
    options: [
      { label: 'Grant asylum', fx: { intelligentsia: 3, freedom: 1 },
        ai: (game, c, ctx) => 0.3 + Math.max(0, -c.ideo.auth) * 0.6 + Math.max(0, -relation(game, c.id, ctx.owner)) / 60,
        run: (game, c, ctx) => {
          const f = stFigure(game, ctx); if (!f) return '';
          f.renown = clamp(f.renown + 3, 0, 100); f.exiledAt = game.month;
          addRel(game, c.id, ctx.owner, -8);
          return `${f.name} stays, and writes on from among us. Relations −8 with the ${stName(game, ctx.owner)}.`;
        } },
      { label: 'Grant it, on condition of silence', fx: {},
        ai: (game, c) => 0.4 + (evTrait(c, 'cautious') ? 0.4 : 0),
        run: (game, c, ctx) => {
          const f = stFigure(game, ctx); if (!f) return '';
          f.nextWork = Math.max(f.nextWork || 0, game.month) + 36; f.exiledAt = game.month;
          addRel(game, c.id, ctx.owner, -2);
          return `${f.name} may stay but must publish nothing for three years. Relations −2 with the ${stName(game, ctx.owner)}.`;
        } },
      { label: 'Turn them away', fx: { intelligentsia: -3 },
        ai: (game, c, ctx) => 0.2 + Math.max(0, c.ideo.auth) * 0.6 + Math.max(0, relation(game, c.id, ctx.owner)) / 50,
        run: (game, c, ctx) => {
          const f = stFigure(game, ctx); if (!f) return '';
          f.exile = null; delete f.exiledAt;
          addRel(game, c.id, ctx.owner, 5);
          return `${f.name} is put back across the border and goes underground at home. Relations +5 with the ${stName(game, ctx.owner)}.`;
        } },
    ],
  },
  {
    id: 'exileReturn', stirring: true, triggered: true, kind: 'expression', title: 'An Exile Asks to Come Home', weight: 1,
    cond: (game, c, ctx) => { const f = stFigure(game, ctx); return !!f && ctx.owner === c.id && f.exile != null; },
    setup: (game, c, ctx) => {
      if (ctx && ctx.fig != null) return { owner: c.id };
      const f = (c.figures || []).find(x => x.exile != null) || (c.figures || []).find(x => x.kind !== 'inventor');
      const host = game.countries.find(o => o.alive && o.id !== c.id);
      if (f && f.exile == null && host) { f.banned = true; f.exile = host.id; f.exiledAt = game.month - 60; }
      return { owner: c.id, fig: f ? f.id : null, from: f ? f.exile : null };
    },
    text: (game, c, ctx) => {
      const f = stFigure(game, ctx);
      return `${f ? f.name : 'One of our writers'} has lived in exile in the ${stName(game, f ? f.exile : ctx.from)} for years, and their books still pass from hand to hand at home. Friends at court say they would come back if pardoned. Others say they are more useful to our enemies abroad than to us at home.`;
    },
    options: [
      { label: 'Pardon them and welcome them home', fx: { intelligentsia: 4, freedom: 1 },
        ai: (game, c, ctx) => { const f = stFigure(game, ctx); return 0.3 + Math.max(0, -c.ideo.auth) * 0.6 + (f ? Math.max(0, 0.8 - ideoDist(f.ideo, GOVS[c.gov])) : 0); },
        run: (game, c, ctx) => {
          const f = stFigure(game, ctx); if (!f) return '';
          f.exile = null; f.banned = false; delete f.exiledAt; f.renown = clamp(f.renown + 4, 0, 100);
          return `${f.name} comes home to crowds at the station. Their books are sold openly again.`;
        } },
      { label: 'Let them stay where they are', fx: {},
        ai: () => 0.5,
        run: (game, c, ctx) => { const f = stFigure(game, ctx); if (!f) return ''; f.exiledAt = game.month; f.renown = clamp(f.renown - 2, 0, 100); return `No answer is sent. ${f.name} writes on, a little more forgotten each year.`; } },
      { label: 'Strip them of their citizenship', fx: { intelligentsia: -3, legitimacy: 1 },
        ai: (game, c) => 0.1 + Math.max(0, c.ideo.auth) * 0.6,
        run: (game, c, ctx) => {
          const f = stFigure(game, ctx); if (!f) return '';
          const host = stNation(game, f.exile);
          stMoveFigure(game, c, host, f);
          if (host) addRel(game, c.id, host.id, -3);
          return `${f.name} is no longer one of ours${host ? `: the ${formalName(host)} counts them as its own now` : ''}.`;
        } },
    ],
  },
  {
    id: 'inventorCourted', stirring: true, triggered: true, kind: 'expression', title: 'An Inventor Courted Abroad', weight: 1,
    cond: (game, c, ctx) => { const f = stFigure(game, ctx); return !!f && ctx.owner === c.id && f.exile == null && !!stNation(game, ctx.from); },
    setup: (game, c, ctx) => {
      if (ctx && ctx.fig != null) return { owner: c.id };
      const f = (c.figures || []).filter(x => x.kind === 'inventor' && x.exile == null).sort((a, b) => b.renown - a.renown)[0];
      const host = stRichSuitor(game, c) || game.countries.find(o => o.alive && o.id !== c.id);
      return { owner: c.id, fig: f ? f.id : null, from: host ? host.id : null };
    },
    text: (game, c, ctx) => {
      const f = stFigure(game, ctx);
      return `The ${stName(game, ctx.from)} has offered ${f ? f.name : 'our best inventor'} a laboratory, assistants and three times their salary. ${f ? 'They' : 'The inventor'} would rather stay, they say, if the state made it worth their while.`;
    },
    options: [
      { label: 'Match the offer: a laboratory of their own', fx: { money: -0.0008, intelligentsia: 2 },
        ai: (game, c) => 0.4 + (c.treasury > 0 ? 0.4 : 0) + Math.max(0, -c.ideo.econ) * 0.3,
        run: (game, c, ctx) => {
          const f = stFigure(game, ctx); if (!f) return '';
          f.lab = 48; f.renown = clamp(f.renown + 2, 0, 100);
          spendInCapital(game, c, 0.0008, ['clerks', 'workers']);
          return `${f.name} stays, with a laboratory of their own for four years.`;
        } },
      { label: 'Let them go, with our good wishes', fx: { intelligentsia: -1 },
        ai: (game, c) => 0.3 + Math.max(0, c.ideo.econ) * 0.3 + (c.treasury < 0 ? 0.4 : 0),
        run: (game, c, ctx) => {
          const f = stFigure(game, ctx), host = stNation(game, ctx.from); if (!f) return '';
          stMoveFigure(game, c, host, f);
          if (host) addRel(game, c.id, host.id, 4);
          return `${f.name} sails for the ${stName(game, ctx.from)}, and their work goes with them. Relations +4.`;
        } },
      { label: 'Refuse them a passport', fx: { intelligentsia: -4, freedom: -2 }, cond: (game, c) => repressionOf(c) >= 1,
        ai: (game, c) => 0.1 + Math.max(0, c.ideo.auth) * 0.8,
        run: (game, c, ctx) => {
          const f = stFigure(game, ctx); if (!f) return '';
          f.renown = clamp(f.renown - 5, 0, 100);
          if (ctx.from != null) addRel(game, c.id, ctx.from, -3);
          return `${f.name} stays, because they must. Their heart is no longer in the work.`;
        } },
    ],
  },
  {
    id: 'ideasAbroad', stirring: true, triggered: true, kind: 'expression', title: 'Ideas From Abroad', weight: 1,
    cond: (game, c, ctx) => !!ctx.k && CURRENTS[ctx.k] && CURRENT_OF_GOV[c.gov] !== ctx.k,
    setup: (game, c, ctx) => {
      if (ctx && ctx.k) return {};
      const own = CURRENT_OF_GOV[c.gov];
      const k = stForeignCurrent(game, c) || CURRENT_KEYS.filter(x => x !== own).sort((a, b) => ((c.currents || {})[b] || 0) - ((c.currents || {})[a] || 0))[0];
      return { k, from: stIdeaSource(game, c, k) };
    },
    text: (game, c, ctx) => {
      const K = CURRENTS[ctx.k] || { name: 'A foreign creed' };
      const from = stNation(game, ctx.from);
      return `${K.name} is spreading among us${from ? `, carried from the ${formalName(from)} by its newspapers, its pamphlets and its students` : ' from abroad'}. Its books sell out in the cities, and the ${c.movements && CURRENTS[ctx.k] && c.movements[CURRENTS[ctx.k].movement] ? 'movement that shares its ideas holds meetings in their name' : 'young are taken with it'}. It is not the creed of our government.`;
    },
    options: [
      { label: 'Let the debate run in the open', fx: { intelligentsia: 3, freedom: 1 },
        ai: (game, c) => 0.3 + Math.max(0, -c.ideo.auth) * 0.8,
        run: (game, c, ctx) => {
          const mv = CURRENTS[ctx.k] && CURRENTS[ctx.k].movement;
          evMoveShift(c, mv, 2, -8);
          return 'In the open, the new ideas find more followers but lose their sharpest edge: the movement grows a little and grows calmer.';
        } },
      { label: 'Answer it with our own ideas', fx: { money: -0.0005, legitimacy: 1 },
        ai: (game, c) => 0.4 + (CURRENT_OF_GOV[c.gov] ? 0.3 : 0),
        run: (game, c, ctx) => {
          const own = CURRENT_OF_GOV[c.gov];
          c.ideaShock = c.ideaShock || {}; c.currents = c.currents || {};
          if (own) c.ideaShock[own] = (c.ideaShock[own] || 0) + 0.1;
          c.currents[ctx.k] = (c.currents[ctx.k] || 0) * 0.93;
          spendInCapital(game, c, 0.0005, ['clerks']);
          return `Lecture tours, cheap editions and prizes for our own ${own ? CURRENTS[own].name.toLowerCase() : 'national writers'}. The foreign creed loses a little ground.`;
        } },
      { label: 'Censor the foreign papers and books', fx: { intelligentsia: -4, freedom: -3 },
        ai: (game, c) => 0.15 + Math.max(0, c.ideo.auth) * 0.9,
        run: (game, c, ctx) => {
          c.ideaShock = c.ideaShock || {}; c.currents = c.currents || {};
          c.ideaShock[ctx.k] = (c.ideaShock[ctx.k] || 0) * 0.3;
          c.currents[ctx.k] = (c.currents[ctx.k] || 0) * 0.85;
          const mv = CURRENTS[ctx.k] && CURRENTS[ctx.k].movement;
          evMoveShift(c, mv, 0, 5);
          if (pressStrength(c) === 1) { adjust(c, { legitimacy: -3 }); return 'Customs men seize the papers at the border. Under a free press the outcry is loud: legitimacy −3. The movement goes underground and grows more radical.'; }
          return 'Customs men seize the papers at the border. The idea fades from the bookshops, and its followers grow more radical in private.';
        } },
    ],
  },
  {
    id: 'refugeeWave', stirring: true, triggered: true, kind: 'expression', title: 'Refugees at Our Border', weight: 1,
    cond: (game, c, ctx) => !!stNation(game, ctx.from) && ctx.from !== c.id,
    setup: (game, c, ctx) => {
      if (ctx && ctx.from != null) return {};
      const n = getNeighbors(game, c.id).find(id => game.countries[id].alive);
      return { from: n != null ? n : null };
    },
    text: (game, c, ctx) => `Columns of people fleeing the fighting in the ${stName(game, ctx.from)} have reached our border posts: families with carts, the wounded, children. Our border is ${REFUGEE_STANCES[refugeeStance(game, c)].name.toLowerCase()} today. The ministers want a decision for the months ahead. (It holds for ${yearsOf(STIR.WAVE_MONTHS)} years; the Peoples tab can change it.)`,
    options: [
      { label: 'Open the border to all of them', fx: { intelligentsia: 2 },
        ai: (game, c) => 0.3 + Math.max(0, -c.ideo.auth) * 0.6 + (c.laws && c.laws.migration === 'open' ? 0.4 : 0),
        run: (game, c, ctx) => { stSetStance(game, c, 'admit'); addRel(game, c.id, ctx.from, 4); return `Every refugee may cross. Relations +4 with the ${stName(game, ctx.from)}.`; } },
      { label: 'Admit only our own kin and faith', fx: {},
        ai: () => 0.5,
        run: (game, c, ctx) => { stSetStance(game, c, 'kin'); return 'Our kin and co-religionists may cross; the rest are turned back.'; } },
      { label: 'Close the border', fx: { landowners: 1, intelligentsia: -2 },
        ai: (game, c) => 0.2 + Math.max(0, c.ideo.auth) * 0.6 + (c.refShare || 0) * 10,
        run: (game, c, ctx) => { stSetStance(game, c, 'close'); addRel(game, c.id, ctx.from, -4); return `The border is closed. Relations −4 with the ${stName(game, ctx.from)}.`; } },
    ],
  },
  {
    id: 'emigration', stirring: true, triggered: true, kind: 'expression', title: 'Our People Are Leaving', weight: 1,
    cond: (game, c) => provincesOf(game, c.id).length > 0,
    text: (game, c) => {
      const Y = c.migYear || {}, ps = stPoorest(game, c, 2);
      return `${Y.out ? fmtPopPlain(Y.out) : 'Thousands of'} people left our country for good last year, most of them from ${ps.length ? ps.map(p => p.name).join(' and ') : 'the poorest provinces'}. The landowners complain that the fields empty; the emigrants' letters say there is work abroad.`;
    },
    options: [
      { label: 'Help them on their way', fx: { money: -0.0003, landowners: -2 },
        ai: (game, c) => 0.3 + Math.max(0, c.ideo.econ) * 0.4 + ((c.econ && c.econ.unemployment) || 0) * 4,
        // The passages are paid to the shipping lines, whose owners live in the capital.
        run: (game, c) => { c.emigHelp = game.month + STIR.EMIG_MONTHS; spendInCapital(game, c, 0.0003, ['capitalists']); return `Assisted passages for ${yearsOf(STIR.EMIG_MONTHS)} years: more leave, and fewer go hungry at home.`; } },
      { label: 'Public works in the provinces they leave', fx: { workers: 2, landowners: 1 },
        ai: (game, c) => 0.4 + Math.max(0, -c.ideo.econ) * 0.5 + (c.treasury > 0 ? 0.3 : 0),
        run: (game, c) => { const ps = stPoorest(game, c, 3); stSpend(game, c, ps, 0.0015, ['peasants', 'laborers']); return `Roads, drains and schools are built in ${ps.map(p => p.name).join(', ')}, and the wages stay there.`; } },
      { label: 'Forbid them to leave', fx: { freedom: -3, landowners: 3, intelligentsia: -2 },
        ai: (game, c) => 0.1 + Math.max(0, c.ideo.auth) * 0.8,
        run: (game, c) => { c.emigBan = game.month + STIR.EMIG_MONTHS; return `No one may emigrate for ${yearsOf(STIR.EMIG_MONTHS)} years. The ports are watched.`; } },
    ],
  },
  {
    id: 'newcomers', stirring: true, triggered: true, kind: 'expression', title: 'Newcomers in Our Cities', weight: 1,
    cond: (game, c) => provincesOf(game, c.id).length > 0,
    text: (game, c) => {
      const Y = c.migYear || {};
      return `${Y.in ? fmtPopPlain(Y.in) : 'Many thousands of'} people from abroad settled among us last year. Factory owners are glad of the hands; in the crowded quarters, the native-born mutter about wages and rents.`;
    },
    options: [
      { label: 'Schools and papers in our language for them', fx: { money: -0.0008, intelligentsia: 2 },
        ai: (game, c) => 0.3 + Math.max(0, -c.ideo.econ) * 0.4 + (c.treasury > 0 ? 0.3 : 0),
        run: (game, c) => { c.assimUntil = game.month + STIR.EMIG_MONTHS; spendInCapital(game, c, 0.0008, ['clerks']); return `For ${yearsOf(STIR.EMIG_MONTHS)} years, newcomers and minorities take on our language and ways half again as fast.`; } },
      { label: 'Quotas at the border', fx: { workers: 2, business: -2 },
        ai: (game, c) => 0.2 + Math.max(0, c.ideo.auth) * 0.5 + (c.movements && c.movements.nationalist ? c.movements.nationalist.support / 50 : 0),
        run: (game, c) => { c.immigQuota = game.month + STIR.EMIG_MONTHS; return `For ${yearsOf(STIR.EMIG_MONTHS)} years, far fewer may settle among us.`; } },
      { label: 'Let them settle where they will', fx: { business: 2 },
        ai: (game, c) => 0.4 + Math.max(0, c.ideo.econ) * 0.5,
        run: (game, c) => { evMoveShift(c, 'nationalist', 2, 2); return 'The factories fill. So do the nationalists\' meetings.'; } },
    ],
  },
);

// A refugee stance chosen in answer to a wave: it holds for a while, then the border follows the law
// again (or the stance the player had set before).
function stSetStance(game, c, stance) {
  if (c.refugeeStanceUntil == null) c.refugeeStancePrev = c.refugeeStance || null;
  c.refugeeStance = stance;
  c.refugeeStanceUntil = game.month + STIR.WAVE_MONTHS;
}
