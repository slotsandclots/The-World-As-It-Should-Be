// Budget bills (Political economy, step 4: getting policy through politics; the owner's decision,
// December 2026: taxes and spending are put to legislation). The tax, spending and tariff sliders no
// longer change policy at once beyond a small band: the ministries may shift each line a little in a
// budget year (BUDGET_BILL.BAND), and anything more is drafted into a budget bill. In a free state the
// bill goes to parliament, where each party votes by how the budget moves against its own views
// (more social spending and taxes please the left, more for the army and police the authoritarian,
// tariffs the protectionist right) and the governing parties back their own government unless the
// budget goes too far against them. Elsewhere it goes to the power base (the army, the court, the
// party, the clergy), each group weighing how the budget moves its loyalty target (interestTargets,
// the same numbers the "who gains, who loses" card shows) and how loyal it is. A bill with a majority
// passes in a few months; a stalled one fails, leaves the budget in force and costs the mandate; any
// bill can be forced through at the price of forcing a law (laws.js, FORCE). In a state of emergency,
// and for the army in a war, the sliders still act at once.
// AI governments put their budgets to the same vote (design rule 6): what their budget rule (aiPolicy)
// wants beyond the band is drafted and put, and a stalled budget is forced when what it gives the power
// base outweighs the backlash. When lenders will not fund the deficit, the cuts and taxes that close it
// act at once (the bond market's emergency), as the army's budget does in a war.
const BUDGET_BILL = {
  BAND: { tax: 0.01, tariff: 0.02, spend: 0.3, prog: 0.05 }, // what each line may move in a budget year without a vote
  YEAR: 12,             // months before the band resets around the budget then in force
  PASS: [25, 60],       // progress a month with a majority: base + per unit of support over half
  STALL: 3,             // progress a month without one
  FAIL_AFTER: 2,        // months before a stalled bill can be voted down
  FAIL_CHANCE: 0.25,    // per month, once stalled
  LEGIT_FAIL: 2,        // legitimacy lost when the budget is voted down
  CONFIDENCE: 24,       // months: a second budget voted down in parliament within this brings the government down
  GOV_LOYALTY: 0.3,     // a governing party backs its government's budget unless it goes this far against its views
  DEMAND: 0.6,          // a coalition partner's view of a budget that meets (or undoes) the demand it joined on
  DEAL: 0.005,          // a deal for a party's votes: money for its regions, as a share of GDP per unit share of the seats
  DEAL_REACH: -1,       // a party whose view of the budget is worse than this will not deal at any price
  BASE_REACH: -4,       // a power-base group whose loyalty target the budget lowers by more than this will not deal
  AI_DEAL_MAX: 0.003,   // the most an AI government spends on deals for one budget, as a share of GDP
  AI_RETRY: 6,          // months an AI government waits after its budget was voted down
  AI_TRIM: 0.5,         // after a refusal, an AI government's next draft goes only this far from the budget in force
  AI_TRIM_MONTHS: 24,   // ... for this long after the refusal
  AI_FORCE: 0.3,        // monthly chance an AI government weighs forcing a stalled budget
  PROMISE_REACH: -0.5,  // a party whose view of the budget is worse than this will not take a promise for its votes
  BASE_PROMISE_REACH: -2, // ... nor a power-base group whose loyalty target the budget lowers by more than this
  PARTY_BROKEN: 3,      // legitimacy a free state's government loses when it breaks a promise made to a party
};

function budgetBand(k) { return k === 'taxProgression' ? BUDGET_BILL.BAND.prog : k === 'tax' || k === 'landTax' || k === 'excise' ? BUDGET_BILL.BAND.tax : k === 'tariff' ? BUDGET_BILL.BAND.tariff : BUDGET_BILL.BAND.spend; }

// The top of the band for a line: the budget in force plus the band, or the floor a social-reform law sets
// under it (welfare, health, education; spendFloor, economy.js) if that is higher. Paying what a law already
// requires is not a new budget: it needs no vote, for the player and the AI alike.
function budgetTop(c, law, k) {
  const hi = law[k] + budgetBand(k), f = typeof spendFloor === 'function' ? spendFloor(c, k) : 0;
  return f > hi ? f : hi;
}

// Does a change to this line need a vote? Not in a state of emergency, nor for the army in a war.
function budgetNeedsVote(game, c, k) {
  if (!POLICY_LIMITS[k] || c.emergency) return false;
  if (k === 'military' && typeof isAtWar === 'function' && isAtWar(game, c.id)) return false;
  return true;
}

// The budget in force, around which the band is measured (read-only): the last one passed or the policy
// as the budget year began; a line that something else moved since (an event, a crisis) counts where it is.
function budgetLawOf(game, c) {
  const L = c.budgetLaw, fresh = L && L.p && game.month - L.month < BUDGET_BILL.YEAR;
  const p = {};
  for (const k in POLICY_LIMITS) {
    const now = c.policy[k] || 0, was = fresh && L.p[k] != null ? L.p[k] : now;
    // The band is measured from the budget in force, unless the line was moved past it by something other than the sliders.
    p[k] = Math.abs(now - was) > budgetBand(k) + 1e-9 ? now : was;
  }
  return { p, month: fresh ? L.month : game.month };
}

function noteBudgetLaw(game, c) { c.budgetLaw = budgetLawOf(game, c); return c.budgetLaw; }

// The player's slider: within the band it acts at once; beyond it the wish is drafted for a bill, and
// the policy moves only to the edge of the band. While a bill is before the house, the draft is frozen.
function budgetSlider(game, c, k, v) {
  if (!budgetNeedsVote(game, c, k)) { if (c.budgetDraft) { delete c.budgetDraft[k]; if (!Object.keys(c.budgetDraft).length) c.budgetDraft = null; } return v; }
  const law = noteBudgetLaw(game, c).p, lo = law[k] - budgetBand(k), hi = budgetTop(c, law, k);
  const inBand = clamp(v, lo, hi);
  if (c.budgetBill) return inBand;
  if (Math.abs(inBand - v) < 1e-9) { if (c.budgetDraft) { delete c.budgetDraft[k]; if (!Object.keys(c.budgetDraft).length) c.budgetDraft = null; } return v; }
  c.budgetDraft = c.budgetDraft || {};
  c.budgetDraft[k] = v;
  return inBand;
}

// The budget as the draft would make it (read-only).
function budgetDraftPolicy(c, draft) { return Object.assign({}, c.policy, draft || c.budgetDraft || {}); }

// How a party sees a change of budget, in points of GDP weighed by its views (positive: it likes it).
function partyBudgetView(party, from, to) {
  const d = k => (to[k] || 0) - (from[k] || 0), e = party.econ, a = party.auth;
  let v = 0;
  for (const k of ['welfare', 'health', 'education', 'publicWorks']) v += d(k) * -e;
  v += d('infrastructure') * (0.2 - e * 0.3);
  v += d('investment') * -e * 0.8;
  v += (d('military') + d('police')) * a * 0.8;
  v += d('tax') * 100 * -e * 0.6;
  // Who pays (4c, step 3): the left wants the rich and the landed to pay, the right the buyer.
  v += d('taxProgression') * 10 * -e * 0.6 + d('landTax') * 100 * -e * 0.8 + d('excise') * 100 * (e * 0.4 - 0.2);
  // Tariffs: the authoritarian right protects, the liberal free-traders open the borders.
  v += d('tariff') * 100 * (a * 0.3 - Math.max(0, e) * Math.max(0, -a) * 0.8);
  return v;
}

// A coalition partner judges a budget also by the demand it joined the government on (coalitions.js):
// meeting it wins the partner over, undoing it turns the partner against.
function partnerDemandView(c, partyId, from, to) {
  const pt = c.coalition && (c.coalition.partners || []).find(p => p.id === partyId), d = pt && pt.demand;
  if (!d || from[d.key] == null || to[d.key] == null) return 0;
  const met = p => d.op === '>=' ? p[d.key] >= d.value - 1e-9 : p[d.key] <= d.value + 1e-9;
  return met(to) && !met(from) ? BUDGET_BILL.DEMAND : !met(to) && met(from) ? -BUDGET_BILL.DEMAND : 0;
}

// Who votes for the budget: the parties by their seats, or the power base by its weight. Returns
// { support (0..1), voters: [{ name, weight, yes, view }] , free }. `bought`: parties whose votes a deal won.
function budgetSupport(game, c, to, bought) {
  bought = bought || (c.budgetBill && c.budgetBill.bought) || {};
  const g = GOVS[c.gov], from = c.policy, voters = [];
  if (g.elections === 'free' && c.lastElection && !c.lastElection.sham) {
    const gov = new Set([c.rulingParty, ...((c.coalition && c.coalition.partners) || []).map(p => p.id)]);
    let yes = 0, tot = 0;
    for (const r of c.lastElection.results) {
      const party = (c.parties || []).find(p => p.id === r.id);
      if (!party || !r.seats) continue;
      const inGov = gov.has(r.id), view = partyBudgetView(party, from, to) + partnerDemandView(c, r.id, from, to);
      const dealt = !!bought[r.id], ay = dealt || view + (inGov ? BUDGET_BILL.GOV_LOYALTY : 0) > 0;
      tot += r.seats;
      if (ay) yes += r.seats;
      voters.push({ id: r.id, name: party.name, weight: r.seats, yes: ay, view, gov: inGov, dealt, color: party.color });
    }
    if (tot) { for (const v of voters) v.share = v.weight / tot; return budgetSwayed(game, c, to, { support: yes / tot, voters, free: true }); }
  }
  // The power base: each group by how the budget moves its loyalty target, and how loyal it is.
  const A = interestTargets(game, c, from).target, B = interestTargets(game, c, to).target;
  let yes = 0, tot = 0;
  for (const f in g.base) {
    const w = g.base[f], shift = (B[f] || 0) - (A[f] || 0);
    const dealt = !!bought[f], share = dealt ? 1 : clamp(0.5 + shift / 8 + ((c.factions[f] == null ? 50 : c.factions[f]) - 50) / 200, 0, 1);
    tot += w; yes += w * share;
    voters.push({ id: f, name: FACTIONS[f].name, key: f, weight: w, yes: share >= 0.5, view: shift, inclined: share, dealt });
  }
  for (const v of voters) v.share = tot ? v.weight / tot : 0;
  return budgetSwayed(game, c, to, { support: tot ? yes / tot : 0.5, voters, free: false });
}

// The firms' money on the bill before the house (contracts.js, budgetFirmSway) moves its support, as their
// lobbying moves a law's (firmSway): only that bill, and only what has been spent on it.
function budgetSwayed(game, c, to, S) {
  const sw = typeof budgetFirmSway === 'function' ? budgetFirmSway(game, c, to) : 0;
  if (sw) { S.firmSway = sw; S.support = clamp(S.support + sw, 0, 1); }
  return S;
}

// Put the draft to the vote.
function proposeBudget(game, c) {
  if (c.budgetBill) return { ok: false, msg: 'A budget bill is already before the house.' };
  const D = c.budgetDraft;
  if (!D || !Object.keys(D).length) return { ok: false, msg: 'Nothing beyond what the ministries may change by themselves: move a slider further first.' };
  const to = {}, from = {};
  for (const k in D) { to[k] = D[k]; from[k] = c.policy[k]; }
  const S = budgetSupport(game, c, budgetDraftPolicy(c));
  c.budgetBill = { to, from, months: 0, progress: 0, support: S.support, month: game.month };
  if (isPlayer(game, c)) logNews(game, `${c.name}: the government puts a budget bill before ${S.free ? 'parliament' : 'its backers'}.`, 'gov', [c.id]);
  return { ok: true, msg: `The budget bill goes to ${S.free ? 'parliament' : 'the power base'}. ${pct0(S.support)} support it today.` };
}

function enactBudget(game, c) {
  const B = c.budgetBill;
  if (!B) return;
  if (typeof budgetLobbyEnds === 'function') budgetLobbyEnds(game, c, B, true);
  settleBudgetPromises(game, c, true);
  // The player's budget is pictured for "what actually happened" (sim.js); AI governments keep no pictures.
  const mine = isPlayer(game, c);
  if (mine && typeof notePolicyChoice === 'function') notePolicyChoice(game, c);
  for (const k in B.to) c.policy[k] = B.to[k];
  clampPolicy(c.policy);
  if (mine && c.policyChoice) c.policyChoice.to = Object.assign({}, c.policy);
  c.budgetBill = null;
  c.budgetDraft = null;
  c.budgetLaw = { p: Object.assign({}, budgetLawOf(game, c).p, B.to), month: game.month };
  for (const k in B.to) c.budgetLaw.p[k] = c.policy[k];
  if (game.stats) game.stats.budgetsPassed = (game.stats.budgetsPassed || 0) + 1;
}

// Has a budget been voted down in parliament lately (so that another would bring the government down)?
function budgetOnNotice(game, c) {
  return GOVS[c.gov].elections === 'free' && c.budgetLostVote != null && game.month - c.budgetLostVote < BUDGET_BILL.CONFIDENCE;
}

function budgetFails(game, c, why, free) {
  const B = c.budgetBill;
  if (typeof budgetLobbyEnds === 'function') budgetLobbyEnds(game, c, B, false);
  settleBudgetPromises(game, c, false);
  c.budgetBill = null;
  // In parliament a budget is a matter of confidence: a second defeat within two years brings the government down.
  if (free) {
    const second = budgetOnNotice(game, c);
    c.budgetLostVote = game.month;
    if (second && typeof governmentFalls === 'function') {
      if (game.stats) game.stats.budgetFalls = (game.stats.budgetFalls || 0) + 1;
      logNews(game, `${c.name}'s government falls after losing a second budget vote. Early elections are called.`, 'election', [c.id]);
      c.budgetLostVote = null;
      governmentFalls(game, c, 'loses a second budget vote, and with it the confidence of parliament');
    }
  }
  c.budgetFailed = game.month;
  if (game.stats) game.stats.budgetsFailed = (game.stats.budgetsFailed || 0) + 1;
  if (!isPlayer(game, c)) logNews(game, `${c.name}: ${why.charAt(0).toLowerCase() + why.slice(1)}`, 'gov', [c.id]);
  c.billFails = (c.billFails || []).filter(m => game.month - m < MANDATE.FAIL_MONTHS).concat([game.month]);
  adjust(c, { legitimacy: -BUDGET_BILL.LEGIT_FAIL });
  if (isPlayer(game, c)) notify(game, 'The Budget Fails', `${why} Only ${pct0(B.support || 0)} supported it. The budget in force stays, and the government's mandate suffers. The draft is kept: amend it and try again, or force it through.`);
}

// Monthly, from tickLaws: the debate.
function tickBudgetBill(game, c) {
  const B = c.budgetBill;
  if (!B) return;
  B.months++;
  const S = budgetSupport(game, c, budgetDraftPolicy(c, B.to));
  B.support = S.support;
  B.progress += S.support >= 0.5 ? BUDGET_BILL.PASS[0] + (S.support - 0.5) * BUDGET_BILL.PASS[1] : BUDGET_BILL.STALL;
  if (B.progress >= 100) {
    enactBudget(game, c);
    if (isPlayer(game, c)) logNews(game, `${c.name} passes its budget.`, 'gov', [c.id]);
    if (isPlayer(game, c)) toastPlayer(game, 'The budget is passed: the new taxes and spending take effect.', 'good');
  } else if (!isPlayer(game, c) && S.support < 0.5 && !B.triedDeal && (B.triedDeal = true) && aiBudgetDeal(game, c)) {
    // the votes are bought (aiBudgetDeal); the bill moves next month
  } else if (!isPlayer(game, c) && S.support < 0.5 && B.months >= BUDGET_BILL.FAIL_AFTER && aiForceBudget(game, c)) {
    // forced through by an AI government (aiForceBudget)
  } else if (S.support < 0.5 && B.months > BUDGET_BILL.FAIL_AFTER && game.rng.chance(perStepChance(BUDGET_BILL.FAIL_CHANCE))) {
    budgetFails(game, c, S.free ? 'Parliament has voted the budget down.' : 'The regime\'s backers refuse the budget.', S.free);
  }
}

// What forcing the budget through would cost: as for a law (laws.js, FORCE), with the opponents the
// groups whose loyalty target the budget lowers.
function budgetForceCosts(game, c) {
  const B = c.budgetBill;
  if (!B) return null;
  const to = budgetDraftPolicy(c, B.to);
  const sup = budgetSupport(game, c, to).support, short = Math.max(0, 0.5 - sup);
  const decree = GOVS[c.gov].elections !== 'free' || !!c.emergency;
  const L = decree ? FORCE.LEGIT_DECREE : FORCE.LEGIT_FREE;
  const mandate = mandateOf(game, c), mf = 1 - MANDATE.FORCE * mandate;
  const A = interestTargets(game, c, c.policy).target, T = interestTargets(game, c, to).target, groups = [];
  for (const f of FACTION_KEYS) {
    const shift = (T[f] || 0) - (A[f] || 0);
    if (shift >= 0) continue;
    const drop = Math.min(FORCE.BACKLASH_MAX, -shift * (FORCE.BACKLASH[0] + FORCE.BACKLASH[1] * short) * mf);
    if (drop < 0.5) continue;
    const ld = c.igLeaders && c.igLeaders[f];
    groups.push({ key: f, name: FACTIONS[f].name, drop, leader: ld ? ld.name : null });
  }
  groups.sort((a, b) => b.drop - a.drop);
  return { support: sup, short, decree, legit: (L[0] + L[1] * short) * mf, stab: (FORCE.STAB[0] + FORCE.STAB[1] * short) * mf, groups };
}

function forceBudget(game, c) {
  const K = budgetForceCosts(game, c);
  if (!K) return { ok: false, msg: 'No budget bill is before the house.' };
  adjust(c, { legitimacy: -K.legit, stability: -K.stab });
  for (const x of K.groups) {
    c.factions[x.key] = clamp(c.factions[x.key] - x.drop, 0, 100);
    const ld = c.igLeaders && c.igLeaders[x.key];
    if (ld && c.leader && typeof rememberDeed === 'function') rememberDeed(game, ld, 'forced', c.leader, -2 * x.drop);
  }
  enactBudget(game, c);
  if (game.stats) game.stats.budgetsForced = (game.stats.budgetsForced || 0) + 1;
  logNews(game, `${c.name} ${K.decree ? 'decrees its budget' : 'forces its budget through'}${K.groups.length ? ` over the objections of ${K.groups.slice(0, 3).map(x => 'the ' + x.name.toLowerCase()).join(', ')}` : ''}.`, 'gov', [c.id]);
  return { ok: true, msg: `The budget is ${K.decree ? 'decreed' : 'forced through'}.` };
}

// The player's buttons: put the draft to the vote, force it, withdraw it, or discard the draft.
function budgetAction(game, action, partyId) {
  const c = game.countries[game.player];
  if (!c) return { ok: false, msg: 'No nation.' };
  if (action === 'propose') return proposeBudget(game, c);
  if (action === 'force') return forceBudget(game, c);
  if (action === 'deal') return budgetDeal(game, c, partyId);
  if (action === 'promise') return budgetPromise(game, c, partyId);
  if (action === 'withdraw') {
    if (!c.budgetBill) return { ok: false, msg: 'No budget bill is before the house.' };
    settleBudgetPromises(game, c, false);
    c.budgetBill = null;
    return { ok: true, msg: 'The budget bill is withdrawn. The draft is kept.' };
  }
  if (action === 'discard') {
    if (c.budgetBill) return { ok: false, msg: 'Withdraw the bill first.' };
    c.budgetDraft = null;
    return { ok: true, msg: 'The draft budget is discarded.' };
  }
  return { ok: false, msg: 'No such action.' };
}

// AI governments: the budget in force before their budget rule moves anything this month (aiPolicy).
function aiBudgetLaw(game, c) { return isPlayer(game, c) ? null : noteBudgetLaw(game, c).p; }

// After aiPolicy has set the budget it wants: what goes beyond the band is held at its edge and drafted;
// the draft is put to the vote unless a bill is already before the house, or the last one failed lately.
// `urgent`: lenders will not fund the deficit, so the budget acts at once.
function aiBudgetBill(game, c, law, urgent) {
  if (!law) return;
  // The bond market's emergency overrides the budget before the house: what in it would widen the
  // deficit (more spending, lower taxes or tariffs than now) is struck out, so the bill cannot pass
  // later and undo the cuts and taxes that close it; what in it tightens the budget stays.
  if (urgent) { aiStrikeLoosening(c, c.budgetBill && c.budgetBill.to); aiStrikeLoosening(c, c.budgetDraft); if (c.budgetBill && !Object.keys(c.budgetBill.to).length) c.budgetBill = null; if (c.budgetDraft && !Object.keys(c.budgetDraft).length) c.budgetDraft = null; return; }
  const draft = {};
  for (const k in POLICY_LIMITS) {
    if (!budgetNeedsVote(game, c, k)) continue;
    const v = c.policy[k] || 0, lo = law[k] - budgetBand(k), hi = budgetTop(c, law, k);
    if (v < lo - 1e-9 || v > hi + 1e-9) { draft[k] = v; c.policy[k] = clamp(v, lo, hi); }
  }
  if (c.budgetBill) return; // the bill before the house stays as it was put
  // A government whose budget was refused lately asks for less: its draft goes only part of the way.
  if (c.budgetFailed != null && game.month - c.budgetFailed < BUDGET_BILL.AI_TRIM_MONTHS) {
    for (const k in draft) {
      const t = law[k] + (draft[k] - law[k]) * BUDGET_BILL.AI_TRIM, lo = law[k] - budgetBand(k), hi = budgetTop(c, law, k);
      if (t >= lo - 1e-9 && t <= hi + 1e-9) { c.policy[k] = t; delete draft[k]; } else draft[k] = t;
    }
  }
  c.budgetDraft = Object.keys(draft).length ? draft : null;
  if (!c.budgetDraft || (c.budgetFailed != null && game.month - c.budgetFailed < BUDGET_BILL.AI_RETRY)) return;
  proposeBudget(game, c);
}

// Strike from a drafted budget the lines that would widen the deficit against the policy now in force.
function aiStrikeLoosening(c, to) {
  if (!to) return;
  for (const k in to) {
    if (k === 'taxProgression') continue; // who pays, not how much: it neither widens nor closes the deficit by itself
    const now = c.policy[k] || 0, revenue = !!REVENUE_KEYS[k];
    if (revenue ? to[k] < now - 1e-9 : to[k] > now + 1e-9) delete to[k];
  }
}

// A stalled budget is forced when what it gives the power base outweighs the backlash among them and
// the cost in legitimacy (which weighs more on a free state's government), as for a law (aiForce, laws.js).
function aiForceBudget(game, c) {
  if (!game.rng.chance(perStepChance(BUDGET_BILL.AI_FORCE))) return false;
  const B = c.budgetBill, g = GOVS[c.gov], K = budgetForceCosts(game, c);
  if (!B || !K) return false;
  const A = interestTargets(game, c, c.policy).target, T = interestTargets(game, c, budgetDraftPolicy(c, B.to)).target;
  let gain = 0, loss = 0;
  for (const f in g.base) gain += g.base[f] * Math.max(0, (T[f] || 0) - (A[f] || 0));
  for (const x of K.groups) if (g.base[x.key]) loss += g.base[x.key] * x.drop;
  loss += K.legit * (K.decree ? 0.2 : 0.6);
  if (gain <= loss) return false;
  return forceBudget(game, c).ok;
}

// Deals (Political economy, step 5's deals, for the budget): a party voting against can be won over
// with money for its regions, at a price by its share of the seats, unless the budget goes too far
// against its views. Outside parliament, a power-base group inclined against the budget can be won over
// the same way, with favors for its own (contracts, posts, privileges) priced by its weight, unless the
// budget costs it too much (BASE_REACH).
function budgetDealCost(c, v) { return BUDGET_BILL.DEAL * (v.share || 0) * (c.gdpNom || c.gdp); }
function budgetDealable(v) { return !v.yes && !v.dealt && v.view > (v.key ? BUDGET_BILL.BASE_REACH : BUDGET_BILL.DEAL_REACH); }

function budgetDeal(game, c, partyId) {
  const B = c.budgetBill;
  if (!B) return { ok: false, msg: 'No budget bill is before the house.' };
  const S = budgetSupport(game, c, budgetDraftPolicy(c, B.to));
  const v = S.voters.find(x => x.id === partyId);
  if (!v) return { ok: false, msg: S.free ? 'No such party in parliament.' : 'No such group in the power base.' };
  if (v.yes) return { ok: false, msg: `${v.name} already back the budget.` };
  if (!budgetDealable(v)) return { ok: false, msg: `${v.name} will not deal: the budget goes too far against their views.` };
  const cost0 = budgetDealCost(c, v);
  if (c.treasury - cost0 < -(c.gdpNom || c.gdp)) return { ok: false, msg: 'The treasury cannot borrow any more.' };
  const landed = v.key ? favorsForGroup(game, c, v.key, cost0) : moneyForRegions(game, c, partyId, cost0);
  // Out of the budget, so the debt holders are squared at once (fiscal.js), as for other outlays between budgets.
  // Only what reached people leaves the treasury (none of the class in those provinces: that share stays).
  if (!(landed.amt > 0)) return { ok: false, msg: `There is no one ${v.key ? 'of their own' : 'in their regions'} for the money to reach.` };
  const cost = dealPaid(game, c, landed);
  B.bought = Object.assign({}, B.bought, { [partyId]: true });
  if (game.stats) game.stats.budgetDeals = (game.stats.budgetDeals || 0) + 1;
  if (isPlayer(game, c)) logNews(game, `${c.name}: the ${v.name.toLowerCase()} back the budget in return for ${v.key ? 'favors for their own' : 'money for their regions'}${landed.where ? `, ${landed.where}` : ''}.`, 'gov', [c.id]);
  return { ok: true, msg: `${v.name} will back the budget: ${fmtMoney(cost)} ${v.key ? 'in favors for their own' : 'for their regions'}${landed.where ? ` (${landed.where})` : ''}.` };
}

// Where a deal's money goes, so it reaches real people instead of vanishing from the treasury.
// A party's money for its regions is spent in the provinces it won at the last election (all of the
// nation's if none): public works and contracts, so half goes in wages to the laborers and workers there
// and half to the owners who take the contracts. A power-base group's favors go to its own people.
const DEAL_CLASSES = {
  military: ['soldiers', 'officials'], workers: ['workers', 'artisans', 'laborers'], business: ['capitalists'],
  clergy: ['clergy'], intelligentsia: ['clerks'], minorities: ['peasants', 'laborers', 'workers'],
};
// A deal's money leaves the treasury only as far as it reached people (spendAmong lands nothing where
// none of the classes live): the rest is never paid out.
function dealPaid(game, c, landed) {
  const amt = Math.max(0, (landed && landed.amt) || 0);
  if (typeof adjustTreasury === 'function') adjustTreasury(game, c, -amt); else c.treasury -= amt;
  return amt;
}
function moneyForRegions(game, c, partyId, amt) {
  const own = provincesOf(game, c.id).filter(p => p.pops);
  const E = c.lastElection, won = E && !E.sham && E.prov ? own.filter(p => E.prov[p.id] === partyId) : [];
  const provs = won.length ? won : own;
  let paid = spendAmong(provs, amt * 0.5, ['laborers', 'workers']) + spendAmong(provs, amt * 0.5, ['capitalists', 'landowners']);
  // Where one half finds no one (no owners to take the contracts, or no hands to hire), it goes to the others there.
  if (paid < amt) paid += spendAmong(provs, amt - paid, ['laborers', 'workers', 'capitalists', 'landowners']);
  return { amt: paid, provs, where: won.length ? (won.length === 1 ? `spent in ${won[0].name}` : `spent in the ${won.length} provinces they won`) : '' };
}
function favorsForGroup(game, c, key, amt) {
  const classes = DEAL_CLASSES[key] || ['capitalists'];
  let provs = provincesOf(game, c.id).filter(p => p.pops);
  // Minorities' favors go to the provinces where a fifth or more are of another people (peoples.js).
  if (key === 'minorities') { const m = provs.filter(p => p.cult && 1 - (p.cult[c.culture] || 0) >= 0.2); if (m.length) provs = m; }
  const paid = spendAmong(provs, amt, classes);
  return { amt: paid, provs, where: paid > 0 ? `to the ${classes.map(t => POP_TYPES[t].name.toLowerCase()).join(' and ')}` : '' };
}

// An AI government short of a majority wins the nearest parties over, if the deals together cost no
// more than AI_DEAL_MAX of GDP and the treasury can borrow it. If money cannot do it, it tries promises:
// the nearest parties or groups that would take one, if together they make the majority.
function aiBudgetDeal(game, c) {
  const B = c.budgetBill;
  if (!B) return false;
  const S = budgetSupport(game, c, budgetDraftPolicy(c, B.to));
  if (S.support >= 0.5) return false;
  // A party's seats all turn; a power-base group's weight turns from where it was inclined to wholly for.
  const gain = v => v.share * (v.key ? 1 - v.inclined : 1);
  const cands = S.voters.filter(budgetDealable).sort((a, b) => b.view - a.view);
  let need = 0.5 - S.support, cost = 0;
  const pick = [];
  for (const v of cands) { if (need <= 0) break; pick.push(v); need -= gain(v); cost += budgetDealCost(c, v); }
  const gdp = c.gdpNom || c.gdp;
  if (need <= 0 && cost <= BUDGET_BILL.AI_DEAL_MAX * gdp && c.treasury - cost >= -gdp * 0.6) {
    for (const v of pick) budgetDeal(game, c, v.id);
    return true;
  }
  const to = budgetDraftPolicy(c, B.to), pro = S.voters.filter(v => budgetPromisable(game, c, v)).sort((a, b) => b.view - a.view);
  need = 0.5 - S.support;
  const terms = [];
  for (const v of pro) { if (need <= 0) break; const T = budgetPromiseTerm(game, c, v, to); if (!T) continue; terms.push(v); need -= gain(v); }
  if (need > 0) return false;
  for (const v of terms) budgetPromise(game, c, v.id);
  return terms.length > 0;
}

// Promises for a budget (step 4, promises with terms, as for laws): a party or power-base group voting
// against can be won over, instead of with money, with a promise on the line it cares about most: that
// line will be held for two years at no worse than this budget sets it (welfare at least 4% of GDP,
// tax at most 30%). The promise binds only once the budget passes; if the bill fails or is withdrawn
// it lapses, no betrayal. Kept, the sliders are bound like any other promise (laws.js); broken, a group
// loses loyalty and its leader remembers (breakPromise), a party will not take our word again for five
// years and, in a free state, the broken pledge costs legitimacy. Those betrayed lately take no promises.
// The step a line is weighed by: one point of a tax rate or tariff (a tenth of progression) against
// a point of GDP of spending, the scale partyBudgetView reads each line on.
function budgetLineStep(k) { return k === 'taxProgression' ? 0.1 : RATE_KEYS[k] ? 0.01 : 1; }
function budgetPromiseTerm(game, c, v, to) {
  let key = null, dir = 0;
  if (v.key) {
    const P = typeof interestPrices === 'function' ? interestPrices(game, c, v.key).find(x => x.kind === 'policy') : null;
    if (P) { key = P.key; dir = P.to >= P.from ? 1 : -1; }
  } else {
    const party = (c.parties || []).find(p => p.id === v.id);
    if (!party) return null;
    let best = 0;
    for (const k in POLICY_LIMITS) {
      if (to[k] == null) continue;
      const w = partyBudgetView(party, to, Object.assign({}, to, { [k]: to[k] + budgetLineStep(k) }));
      if (Math.abs(w) > Math.abs(best)) { best = w; key = k; }
    }
    dir = best >= 0 ? 1 : -1;
  }
  if (!key || to[key] == null) return null;
  return { key, dir, to: to[key], label: POLICY_LIMITS[key].label };
}
function partyDistrustOf(game, c, id) {
  const m = c.partyDistrust && c.partyDistrust[id];
  return m == null ? 0 : Math.max(0, 1 - (game.month - m) / PROMISE.DISTRUST_MONTHS);
}
function budgetPromisable(game, c, v) {
  if (v.yes || v.dealt) return false;
  if (v.view <= (v.key ? BUDGET_BILL.BASE_PROMISE_REACH : BUDGET_BILL.PROMISE_REACH)) return false;
  return (v.key ? distrustOf(game, c, v.key) : partyDistrustOf(game, c, v.id)) <= 0;
}
// Why a voter will not take a promise, for the interface (null if it would).
function budgetPromiseRefusal(game, c, v) {
  if (v.yes || v.dealt) return null;
  if ((v.key ? distrustOf(game, c, v.key) : partyDistrustOf(game, c, v.id)) > 0) return 'We broke a promise to them lately: they will not take our word.';
  if (v.view <= (v.key ? BUDGET_BILL.BASE_PROMISE_REACH : BUDGET_BILL.PROMISE_REACH)) return 'The budget goes too far against them for a promise to win them over.';
  return null;
}
function budgetPromise(game, c, id) {
  const B = c.budgetBill;
  if (!B) return { ok: false, msg: 'No budget bill is before the house.' };
  const to = budgetDraftPolicy(c, B.to), S = budgetSupport(game, c, to);
  const v = S.voters.find(x => x.id === id);
  if (!v) return { ok: false, msg: S.free ? 'No such party in parliament.' : 'No such group in the power base.' };
  if (v.yes) return { ok: false, msg: `${v.name} already back the budget.` };
  const no = budgetPromiseRefusal(game, c, v);
  if (no) return { ok: false, msg: `${v.name}: ${no}` };
  const T = budgetPromiseTerm(game, c, v, to);
  if (!T) return { ok: false, msg: `${v.name} ask nothing we can promise.` };
  const ld = v.key && c.igLeaders && c.igLeaders[v.key];
  // Only a pending promise for this same budget to the same party or group is replaced; any other promise
  // (one already binding, or one waiting for a law, laws.js lawPromise) stays beside it.
  c.promises = (c.promises || []).filter(x => !(x.kind === 'policy' && x.pending && x.budget === B.month && (v.key ? x.f === v.key : x.party === v.id)));
  const pr = { kind: 'policy', key: T.key, to: T.to, dir: T.dir, month: game.month, until: null, pending: true, budget: B.month, leader: ld ? ld.id : null };
  if (v.key) pr.f = v.key; else { pr.party = v.id; pr.who = v.name; }
  c.promises.push(pr);
  B.bought = Object.assign({}, B.bought, { [id]: true });
  B.promised = Object.assign({}, B.promised, { [id]: true });
  if (game.stats) game.stats.budgetPromises = (game.stats.budgetPromises || 0) + 1;
  const what = `${T.label.toLowerCase()} ${T.dir > 0 ? 'at least' : 'at most'} ${policyLabel(T.key, T.to)} for two years`;
  logNews(game, isPlayer(game, c) ? `${c.name}: the ${v.name.toLowerCase()} back the budget on our promise: ${what}.` : `${c.name}: the ${v.name.toLowerCase()} back the government's budget on its promise: ${what}.`, 'gov', [c.id]);
  return { ok: true, msg: `${v.name} will back the budget on our promise: ${what}, once it passes.` };
}
// When the bill passes, its promises start to bind; when it fails or is withdrawn, they lapse.
function settleBudgetPromises(game, c, passed) {
  if (!c.promises || !c.promises.length) return;
  const B = c.budgetBill;
  c.promises = c.promises.filter(pr => {
    if (!pr.pending || !B || pr.budget !== B.month) return true;
    if (!passed) return false;
    delete pr.pending; delete pr.budget;
    pr.until = game.month + PROMISE.MONTHS;
    return true;
  });
}
