'use strict';
// Populations in motion, step 3: famine as mass death and flight.
//
// Hunger is a quantity that builds. Every month each province measures how much of their basic food its
// poor (peasants and laborers) could get (p.fb, economy.js: their harvest, the market, the prices, what
// welfare pays). Below FAMINE.FB, hunger builds, faster the deeper the shortfall; when they eat again it
// eases. Past FAMINE.AT the province is in famine: the poor die in numbers (more as hunger deepens), and
// a share of the survivors take to the roads as refugees (refugees.js treats a famine province like one
// being fought over, and they go home once the famine ends).
//
// Relief is a real choice, made by the player and by AI governments by their politics:
// It begins with the famine and runs on for two years after it while the poor still go hungry, so the famine does
// not return the month relief stops:
//  - buy grain: the treasury pays for part of the poor's basic food;
//  - requisition: the owners of the province (landowners and capitalists) are made to feed them, out of
//    their savings, and business remembers it;
//  - do nothing: the famine runs its course, and the government's right to rule pays for the dead.
// The cause is named (a failed harvest, the war, a blockade that cut imports, or prices beyond the poor),
// and the famine is remembered (c.famines).

const FAMINE = {
  FB: 0.35,         // in a province struck by disaster, below this share of their basic food the poor go hungry
  SQUEEZE: 0.3,     // imports cut by more than this share (no foreign currency, a blockade) count as a disaster ...
  SQUEEZE_MONTHS: 24, // ... for this long after the cut begins: a nation long in arrears has rearranged what it eats
                      // and buys, and chronic want alone does not make a famine (the owner's decision)
  HUNGER_MAX: 3,    // hunger stops building here (deaths already peak at twice AT), so a famine can end within a year of its cause
  BUILD: 1,         // hunger added in a month with no food at all (in proportion to the shortfall)
  EASE: 0.15,       // share of hunger that eases each month once they eat (a famine outlasts its cause)
  AT: 1,            // hunger at which a famine begins
  END: 0.5,         // ... and below which it ends
  DEATH: 0.08,      // yearly share of the starving poor who die at the start of a famine (up to twice as many as it deepens)
  FLEE: 0.25,       // yearly share of a famine province's people who flee
  RELIEF: 0.3,      // share of a basic food basket that relief puts on the poor's table
  AFTER: 24,        // months relief runs on after a famine ends, while the poor still go hungry
  MEMORY: 0.994,    // monthly fading of a famine's memory (half gone in about ten years)
  BIRTHS: 0.6,      // births in a famine province, as a share of normal
  SCAR_DEAD: 3,     // each share of the province dead in a month adds three times that to its scar ...
  SCAR_MONTH: 0.01, // ... plus this much for every month of famine
  SCAR_MAX: 0.4,    // the deepest scar a famine leaves
  SCAR_FADE: 0.977, // monthly fading of the scar (half gone in about two and a half years)
  SCAR_WORK: 0.5,   // malnourished survivors: every point of scar takes half a point off the province's work
  SCAR_FARM: 0.6,   // fields gone fallow, seed eaten, oxen sold: farms lose this much more per point of scar
  SAVINGS: 0.15,    // share of their savings the starving poor spend on food each famine month
  POOR: ['peasants', 'laborers'],
};

const FAMINE_RELIEF = {
  buy: { name: 'Buy grain', desc: 'The treasury pays for food for the starving: fewer die, at a cost to the budget.' },
  requisition: { name: 'Requisition', desc: 'The landowners and capitalists of the famine provinces are made to feed the poor out of their savings: fewer die, and business resents it.' },
  none: { name: 'Do nothing', desc: 'The famine runs its course. More die, and the government\'s right to rule suffers for every death.' },
};

// What a government would choose by its politics and purse (AI countries, and the player's default).
function defaultFamineRelief(game, c) {
  const debtOk = c.treasury > -(c.gdpNom || c.gdp) * 0.6;
  if (debtOk && (c.ideo.econ < 0.5 || healthCare(c) > 0.3)) return 'buy';
  if (c.ideo.econ < -0.2 || c.ideo.auth > 0.4) return 'requisition';
  return debtOk ? 'buy' : 'none';
}
function famineRelief(game, c) { return c.famineRelief && FAMINE_RELIEF[c.famineRelief] ? c.famineRelief : defaultFamineRelief(game, c); }
function setFamineRelief(game, c, k) {
  if (k === 'auto') { delete c.famineRelief; return { ok: true, msg: `Famine relief follows our politics: ${FAMINE_RELIEF[defaultFamineRelief(game, c)].name.toLowerCase()}.` }; }
  if (!FAMINE_RELIEF[k]) return { ok: false, msg: 'No such choice.' };
  c.famineRelief = k;
  return { ok: true, msg: `Famine relief: ${FAMINE_RELIEF[k].name.toLowerCase()}.` };
}

// The share of their basic food the province's poor got last month.
function poorFood(p) {
  let n = 0, f = 0;
  for (const t of FAMINE.POOR) { const N = p.pops[t] || 0; if (N <= 0) continue; n += N; f += N * (p.fb && p.fb[t] != null ? p.fb[t] : 1); }
  return n > 0 ? f / n : 1;
}

// Why the poor of this province go hungry, in words.
// What can starve a province: a failed harvest, enemy occupation, or imports all but cut off. Chronic
// poverty alone does not (the owner's decision: famines are extreme cases, born of disasters).
function famineStricken(game, p) {
  if (p.harvest) return true;
  if (p.occ != null) return true;
  return squeezeStricken(game, game.countries[p.owner]);
}

// Imports cut off count as a disaster while the cut is new (E.squeezeFrom, kept by tickFamine).
function squeezeStricken(game, c) {
  const E = c && c.econ;
  return !!(E && (E.importSqueeze || 0) > FAMINE.SQUEEZE && E.squeezeFrom != null && game.month - E.squeezeFrom < FAMINE.SQUEEZE_MONTHS);
}

function famineCause(game, p) {
  const c = game.countries[p.owner];
  if (p.harvest) return p.harvest.cause === 'drought' ? 'drought' : p.harvest.cause === 'blight' ? 'blight' : 'floods';
  if (p.occ != null || (typeof isAtWar === 'function' && isAtWar(game, p.owner))) return 'war';
  if (squeezeStricken(game, c)) return 'no money for imports';
  return 'war';
}

// What a famine's scar leaves of a province's output (economy.js): all work, and the farms more.
function famineFactor(p, farm) {
  const s = p.famScar || 0;
  if (!s) return 1;
  return (1 - FAMINE.SCAR_WORK * s) * (farm ? 1 - FAMINE.SCAR_FARM * s : 1);
}

// Money spent on grain in a famine (relief, or the poor's last savings) becomes grain demand at the next
// production pass (economy.js): the grain is bought from the market, not conjured.
function famineGrainDemand(c, money) {
  const E = c && c.econ, P = E && E.prices && E.prices.grain;
  if (!(money > 0) || !(P > 0)) return;
  E.famineGrain = (E.famineGrain || 0) + money / P;
}

function famineYear(c) { return (c._fam = c._fam || { dead: 0, fled: 0, relief: 0, req: 0, months: 0 }); }

function tickFamine(game) {
  const provs = game.world.provinces, F = FAMINE;
  for (const c of game.countries) {
    c._famNow = null;
    // When the import cut began: cleared once imports flow again (half the disaster line), so a new cut is a new shock.
    const E = c.econ;
    if (!E) continue;
    const sq = E.importSqueeze || 0;
    if (sq > F.SQUEEZE) { if (E.squeezeFrom == null) E.squeezeFrom = game.month; }
    else if (sq < F.SQUEEZE / 2) E.squeezeFrom = undefined;
  }
  for (const p of provs) {
    if (p.owner < 0 || !p.pops) { p.hunger = undefined; p.famine = undefined; continue; }
    const c = game.countries[p.owner];
    let f = poorFood(p);
    // Relief runs through a famine and on for two years after it while the poor still go hungry, so it does not end only to return.
    const after = p.famineEnd != null && game.month - p.famineEnd < F.AFTER && (p.hunger || 0) > 0.05;
    const relief = p.famine || after ? famineRelief(game, c) : null;
    const poorN = F.POOR.reduce((s, t) => s + (p.pops[t] || 0), 0);
    if (relief && relief !== 'none' && poorN > 0) {
      // Relief: a share of a basic basket for every poor mouth, paid by the treasury or by the owners. The
      // money buys real grain: it goes on the nation's grain demand (famineGrainDemand), so the farms and
      // importers who sell it are paid and a famine's relief bids up the price of bread.
      const bill = poorN * ((c.econ && c.econ.cost && c.econ.cost.basic) || 0.12) * F.RELIEF;
      if (relief === 'buy') { const amt = perStep(bill) / 1e6; if (typeof adjustTreasury === 'function') adjustTreasury(game, c, -amt); else c.treasury -= amt; famineYear(c).relief += amt; f += F.RELIEF; famineGrainDemand(c, perStep(bill)); }
      else {
        let owed = perStep(bill);
        for (const t of ['landowners', 'capitalists']) {
          const N = p.pops[t] || 0, w = p.wealth ? p.wealth[t] || 0 : 0;
          if (N < 1 || w <= 0) continue;
          const take = Math.min(owed, w * N * 0.5);
          p.wealth[t] = w - take / N; owed -= take; famineYear(c).req += take / 1e6;
        }
        const paid = 1 - owed / Math.max(1e-9, perStep(bill));
        f += F.RELIEF * paid;
        famineGrainDemand(c, perStep(bill) - owed);
        adjust(c, { business: -perStep(1.5) });
      }
    }
    // Hunger builds below the line and eases above it.
    const h0 = p.hunger || 0;
    // Hunger builds only where a disaster strikes (famineStricken); there the line is higher, since the poor's usual
    // food is gone. Elsewhere it eases, however poor the province.
    const line = famineStricken(game, p) ? F.FB : 0;
    let h = f < line ? Math.min(F.HUNGER_MAX, h0 + perStep(F.BUILD * (line - f) / line)) : h0 * decay(1 - F.EASE);
    if (h < 0.01) h = 0;
    p.hunger = h || undefined;
    if (!p.famine && h >= F.AT) {
      p.famine = { since: game.month, cause: famineCause(game, p), dead: 0 };
      famineNews(game, c, p, true);
    } else if (p.famine && h < F.END) {
      famineEnded(game, c, p);
      p.famine = undefined; p.famineEnd = game.month;
    }
    if (!p.famine) continue;
    // The starving die: the poorest classes first, more as hunger deepens.
    const share = perYear(F.DEATH) * Math.min(2, h / F.AT);
    let dead = 0;
    for (const t of F.POOR) { const d = (p.pops[t] || 0) * share; p.pops[t] -= d; dead += d; }
    p.pop -= dead; p.famine.dead += dead;
    // The famine scars the province: survivors weakened, fields fallow, savings spent on bread.
    p.famScar = Math.min(F.SCAR_MAX, (p.famScar || 0) + F.SCAR_DEAD * dead / Math.max(1, p.pop + dead) + perStep(F.SCAR_MONTH));
    // What they spend on bread is bought on the market like any other grain.
    if (p.wealth) for (const t of F.POOR) { const w = p.wealth[t] || 0, s = w * perStep(F.SAVINGS); p.wealth[t] = w - s; famineGrainDemand(c, s * (p.pops[t] || 0)); }
    const Y = famineYear(c); Y.dead += dead;
    const N = c._famNow || (c._famNow = { dead: 0, provs: 0 }); N.dead += dead; N.provs++;
  }
  // The scar fades as the survivors recover and the fields are worked again.
  for (const p of provs) if (p.famScar && !p.famine) { p.famScar *= decay(F.SCAR_FADE); if (p.famScar < 0.005) p.famScar = undefined; }
  // Every death costs the government its right to rule, the more so if it did nothing.
  for (const c of game.countries) {
    const N = c._famNow;
    if (!N || !c.alive || c.pop <= 0) continue;
    famineYear(c).months++;
    const none = famineRelief(game, c) === 'none';
    // Remembered: the countryside's grievance grows with the dead (more if the state did nothing), fading over a decade.
    const share = N.dead / c.pop;
    c.famineMemory = Math.min(1, (c.famineMemory || 0) + share * 100 * (none ? 1.5 : 1));
    const AG = typeof ensureMovements === 'function' ? ensureMovements(c).agrarian : null;
    if (AG) AG.angry = Math.min(40, (AG.angry || 0) + share * 3000 * (none ? 1.5 : 1));
    adjust(c, { legitimacy: -Math.min(4, N.dead / c.pop * 3000 * (none ? 1.5 : 1)), stability: -Math.min(2, N.dead / c.pop * 1500) });
  }
  for (const c of game.countries) if (c.famineMemory) { c.famineMemory *= decay(FAMINE.MEMORY); if (c.famineMemory < 0.005) delete c.famineMemory; }
  if (game.month % 12 === 0) for (const c of game.countries) {
    const Y = c._fam;
    c.famYear = Y ? { dead: Y.dead, relief: Y.relief, req: Y.req, months: Y.months } : null;
    if (Y && Y.dead > 0) { const S = game.stats.famine = game.stats.famine || { dead: 0, nationMonths: 0 }; S.dead += Y.dead; S.nationMonths += Y.months; }
    c._fam = null;
  }
}

function famineNews(game, c, p, start) {
  const mine = c.id === game.player;
  const why = { drought: 'after the drought', blight: 'after the blight', floods: 'after the floods', war: 'in the war', 'no money for imports': 'with no money to buy grain abroad', 'prices beyond the poor': 'as food prices outrun the poor' }[p.famine.cause] || '';
  const text = `Famine in ${p.name} (${c.name}) ${why}: the peasants and laborers there can no longer feed themselves. People are dying, and the survivors take to the roads.`;
  logNews(game, text, mine ? 'crisis' : 'info', [c.id]);
  if (start !== false && typeof chronicle === 'function') chronicle(game, 'famine', [c.id], clamp(p.pop / Math.max(1, c.pop) * 4, 0.1, 1), { cause: p.famine.cause, province: p.name }, [p.id]);
  if (mine && typeof notify === 'function') notify(game, 'Famine', text + ` Relief: ${FAMINE_RELIEF[famineRelief(game, c)].name.toLowerCase()} (change it on the Peoples tab).`);
}

function famineEnded(game, c, p) {
  const F = p.famine;
  c.famines = c.famines || [];
  c.famines.push({ p: p.id, name: p.name, since: F.since, end: game.month, cause: F.cause, dead: Math.round(F.dead) });
  if (c.famines.length > 8) c.famines.shift();
  if (F.dead > 1000) logNews(game, `The famine in ${p.name} (${c.name}) is over. It killed ${fmtPopPlain(F.dead)}.`, c.id === game.player ? 'bad' : 'info', [c.id]);
}
