'use strict';
// The world reaches out (ROADMAP, "Content density", step 4): other nations approach a nation with a
// request or a demand that grows out of their own situation, and the nation they approach decides.
//
// Each approach is an event (`approach: true`, triggered: it never comes from the random draw). The
// nation asking is the initiator (`ctx.from`); the nation asked is the one deciding (`c` in the event's
// functions). Every alive nation other than the player can ask, and every nation can be asked, the
// player included: the player gets the approach as a dialog, an AI nation answers it by weighing the
// same options (aiCrisis, arena.js), so the world runs by one rule (rule 6, the owner's decision).
//
// The approaches, each read from what the simulation already records:
//   loanPlea      a nation short of foreign currency or in a debt crisis asks a richer one for a loan
//                 (paid out in foreign currency; repaid over five years through the reparations ledger,
//                 sim.js tickReparations, so a borrower that cannot find the currency falls into arrears)
//   armsPlea      a nation at war asks a neutral friend for arms (rifles, shells and guns move from one arsenal to the other)
//   mediation     a nation losing a war asks a neutral friend to broker a white peace
//   borderClaim   a nation with claims on our provinces (peoples.js) presses them
//   commonThreat  a nation next to an infamous power proposes an alliance to another of its neighbors
//   famineAid     a nation with a province in famine (famine.js) asks for relief
//   tradeTreaty   a nation proposes a commercial treaty to a friend (the bar of tickDiplomacy, sim.js)
//   knowHow       a nation researching what another already knows asks for its engineers (tech.js)
//   tributeDemand a much stronger neighbor demands payment
//
// Pace: every month each nation has APPROACH.CHANCE of acting on each need it has, at most once per
// kind every APPROACH.COOLDOWN months. Whom it asks is weighed by relations and by who can help.

const APPROACH = {
  CHANCE: 0.08,     // monthly chance that a nation with a need acts on it
  COOLDOWN: 24,     // months before the same nation makes the same kind of approach again
  LOAN: 0.012,      // a loan: this share of the lender's yearly GDP
  LOAN_MONTHS: 60,  // repaid over five years
  LEND_GAP: 24,     // a lender is asked again at most this often
  LOAN_COOLDOWN: 36, // a borrower asks again at most this often
  RATE_FRIEND: 0.08, RATE_HARD: 0.30, // the total interest on a friendly and on a hard loan
  ARMS_PAY: 0.004,  // arms sold: worth this share of the buyer's yearly GDP, out of the seller's arsenal
  ARMS_GIFT: 0.003, // arms given: worth this share of the giver's yearly GDP, out of its arsenal
  AID: 0.003,       // famine relief: this share of the giver's yearly GDP
  COMPENSATION: 0.006, // compensation for an old border: this share of the payer's yearly GDP
  KNOWHOW_SOLD: 4, KNOWHOW_FREE: 6, // months of research a nation gains from licenses bought or know-how shared
  LICENSE: 0.0015,  // licenses: this share of the buyer's yearly GDP
  BORDER_TRUCE: 24, // months of peace a border commission buys
  BORDER_COOLDOWN: 48, // a claim is pressed again at most this often
};

function apFrom(game, ctx) { const F = ctx && ctx.from != null ? game.countries[ctx.from] : null; return F && F.alive ? F : null; }
function apGdp(c) { return c.gdpNom || c.gdp || 0; }
function apPl(c) { return (c.econ && c.econ.pl) || 1; }
// Arms worth `world` (world money) sent from A's arsenal to B's; returns the share of that value A could supply.
function apSendArms(A, B, world) {
  if (!(world > 0)) return 0;
  return clamp(sendArms(A, B, world * 1e6).valueK / (world * 1e6), 0, 1);
}

// Money from one state to another (amt in the payer's money): out of one treasury and into the other,
// in foreign currency where the payer's state has it, as reparations are paid (payments.js).
function apTransfer(game, A, B, amt) {
  if (!(amt > 0) || !A || !B) return 0;
  const world = amt / apPl(A);
  adjustTreasury(game, A, -amt);
  adjustTreasury(game, B, world * apPl(B));
  if (A.econ && B.econ && A.econ.reserves != null && B.econ.reserves != null && typeof statePaysFx === 'function') {
    B.econ.stateFx = (B.econ.stateFx || 0) + statePaysFx(A, world);
  }
  return world;
}

// A loan from lender L to borrower B: paid out now, repaid with interest over five years.
// What a lender can spare: a share of its yearly GDP, but no more than a quarter of its reserves above their target,
// so lending never starts a run on its own currency.
function apLoanAmount(L) {
  const E = L.econ, cap = E && E.reserves != null ? Math.max(0, E.reserves - reserveTarget(L)) * 0.25 * apPl(L) : Infinity;
  return Math.max(0, Math.min(APPROACH.LOAN * apGdp(L), cap));
}
function apLend(game, L, B, rate) {
  // Every state loan is kept by the same rules: its arrears, its default, its conditions (loanterms.js).
  if (typeof makeLoan === 'function') return makeLoan(game, L, B, rate, null);
  const amt = apLoanAmount(L);
  const world = apTransfer(game, L, B, amt);
  if (!(world > 0)) return 0;
  L.lentAt = game.month;
  game.reparations = game.reparations || [];
  game.reparations.push({ from: B.id, to: L.id, months: APPROACH.LOAN_MONTHS, amount: world * apPl(B) * (1 + rate) / APPROACH.LOAN_MONTHS, loan: true });
  return amt;
}

function apEnemyOf(game, F) {
  const w = game.wars.find(x => !x.civil && !x.secession && (x.a.includes(F.id) || x.b.includes(F.id)));
  if (!w) return null;
  // A war whose other side has emptied (its members fell or made peace) has no enemy to name.
  const enemy = game.countries[(w.a.includes(F.id) ? w.b : w.a)[0]];
  return enemy ? { war: w, enemy } : null;
}
function apInFamine(game, c) { return provincesOf(game, c.id).filter(p => p.famine); }
function apThreat(game, c) {
  let best = null;
  for (const n of getNeighbors(game, c.id)) {
    const T = game.countries[n];
    if (T.alive && (T.infamy || 0) > 25 && !c.allies.includes(n) && (!best || T.infamy > best.infamy)) best = T;
  }
  return best;
}
function apClaimedProvince(game, F, c) {
  const pid = (F.claims || []).find(id => game.world.provinces[id].owner === c.id);
  return pid == null ? null : game.world.provinces[pid];
}
function apAllies(game, a, b) { if (!a.allies.includes(b.id)) a.allies.push(b.id); if (!b.allies.includes(a.id)) b.allies.push(a.id); }

// What a nation needs from abroad, kind by kind: true when it would ask.
const APPROACH_NEEDS = {
  loanPlea: (game, F) => {
    const E = F.econ;
    return !!((F.debt && (F.debt.crisis > 0 || F.debt.fxArrears > 0)) || (E && E.payCrisis) || (E && E.reserves != null && E.avgBill > 0 && E.reserves < reserveTarget(F) * 0.25));
  },
  armsPlea: (game, F) => { const x = apEnemyOf(game, F); return !!x && warScore(game, x.war, F.id) < 15; },
  mediation: (game, F) => { const x = apEnemyOf(game, F); return !!x && !x.war.world && game.month - x.war.start > 9 && warScore(game, x.war, F.id) < -15; },
  borderClaim: (game, F) => F.stability > 30 && !isAtWar(game, F.id) && (F.claims || []).length > 0,
  commonThreat: (game, F) => !!apThreat(game, F),
  famineAid: (game, F) => apInFamine(game, F).length > 0,
  tradeTreaty: (game, F) => !isAtWar(game, F.id) && F.trade.length < 6,
  knowHow: (game, F) => !!(F.research && F.research.current),
  tributeDemand: (game, F) => !isAtWar(game, F.id) && F.overlord == null && F.stability > 40 && (GOVS[F.gov].aggression || 0) * leaderAggression(F) > 0.8,
};

// How much a nation would rather ask this one (0: not at all).
const APPROACH_TARGETS = {
  loanPlea: (game, F, c) => {
    const E = c.econ;
    if (c.lentAt != null && game.month - c.lentAt < APPROACH.LEND_GAP) return 0;
    // A lender defaulted on lends nothing more for ten years (loanterms.js).
    if (F.loanBan && F.loanBan[c.id] != null && game.month - F.loanBan[c.id] < LOAN_TERMS.NO_LEND) return 0;
    if (!E || E.reserves == null || E.payCrisis || (c.debt && c.debt.crisis > 0) || E.reserves < reserveTarget(c) * 1.3 || apGdp(c) < apGdp(F) * 0.3) return 0;
    const rel = relation(game, F.id, c.id);
    // A nation in a power's sphere asks its patron first (spheres.js).
    const stake = typeof sphereStake === 'function' ? sphereStake(game, c, F) : 0;
    return rel < -15 ? 0 : (rel + 40) * Math.min(2, Math.sqrt(apGdp(c) / Math.max(1e-9, apGdp(F)))) * (1 + (SPHERE.LOAN_ASK - 1) * stake);
  },
  armsPlea: (game, F, c) => {
    const x = apEnemyOf(game, F);
    if (!x || isAtWar(game, c.id) || c.allies.includes(x.enemy.id) || relation(game, F.id, c.id) < 5 || c.army < 1000) return 0;
    return relation(game, F.id, c.id) + 10 + c.army / 20000;
  },
  mediation: (game, F, c) => {
    const x = apEnemyOf(game, F);
    if (!x || isAtWar(game, c.id) || relation(game, F.id, c.id) < 10 || relation(game, c.id, x.enemy.id) < -10) return 0;
    return relation(game, F.id, c.id) + relation(game, c.id, x.enemy.id) + 30;
  },
  borderClaim: (game, F, c) => {
    if (atWarWith(game, F.id, c.id) || hasTruce(game, F.id, c.id) || F.allies.includes(c.id) || relation(game, F.id, c.id) > 40) return 0;
    return claimsOn(game, F, c.id) * 10;
  },
  commonThreat: (game, F, c) => {
    const T = apThreat(game, F);
    if (!T || T.id === c.id || F.allies.includes(c.id) || c.allies.includes(T.id)) return 0;
    if (!getNeighbors(game, c.id).includes(T.id) || relation(game, F.id, c.id) < 10 || relation(game, c.id, T.id) > 30) return 0;
    return relation(game, F.id, c.id) + 10;
  },
  famineAid: (game, F, c) => {
    if (apInFamine(game, c).length || atWarWith(game, F.id, c.id) || relation(game, F.id, c.id) < -20) return 0;
    return (relation(game, F.id, c.id) + 30) * Math.min(2, Math.sqrt(apGdp(c) / Math.max(1e-9, apGdp(F))));
  },
  tradeTreaty: (game, F, c) => {
    if (F.trade.includes(c.id) || isAtWar(game, c.id) || hasTruce(game, F.id, c.id)) return 0;
    // The same bar as the treaties AI nations sign among themselves (tickDiplomacy, sim.js).
    const rel = relation(game, F.id, c.id);
    return rel <= 30 ? 0 : rel;
  },
  knowHow: (game, F, c) => {
    if (!F.research || !F.research.current || !hasTech(c, F.research.current) || atWarWith(game, F.id, c.id)) return 0;
    // A technology the nation chose to keep for its own firms is not shared (stirrings.js).
    if (typeof techSecret === 'function' && techSecret(game, c, F.research.current)) return 0;
    const rel = relation(game, F.id, c.id);
    return rel < 0 ? 0 : rel + 10;
  },
  tributeDemand: (game, F, c) => {
    if (!getNeighbors(game, F.id).includes(c.id) || F.allies.includes(c.id) || c.overlord != null || hasTruce(game, F.id, c.id) || isAtWar(game, c.id)) return 0;
    const rel = relation(game, F.id, c.id), ratio = strength(F) / Math.max(1e-6, strength(c) + c.allies.reduce((t, a) => t + (game.countries[a].alive ? strength(game.countries[a]) * 0.5 : 0), 0));
    return rel > 10 || ratio < 1.8 ? 0 : (ratio - 1) * (20 - rel);
  },
};

// For the events audit and the tests: a nation that would make this approach to c, if any.
function apFindAsker(game, c, kind) {
  let best = null, bw = 0;
  for (const F of game.countries) {
    if (!F.alive || F.id === c.id || !APPROACH_NEEDS[kind](game, F)) continue;
    const w = APPROACH_TARGETS[kind](game, F, c);
    if (w > bw) { bw = w; best = F; }
  }
  return best;
}
function apSetup(kind) {
  return (game, c, ctx) => {
    const F = ctx && ctx.from != null ? game.countries[ctx.from] : apFindAsker(game, c, kind);
    const out = { from: F ? F.id : null };
    const x = F && apEnemyOf(game, F);
    if (x) { out.enemy = x.enemy.id; out.war = x.war.id; }
    if (kind === 'commonThreat' && F) { const T = apThreat(game, F); out.threat = T ? T.id : null; }
    if (kind === 'knowHow' && F && F.research) out.tech = F.research.current;
    if (kind === 'borderClaim' && F) { const p = apClaimedProvince(game, F, c); out.prov = p ? p.id : null; }
    return out;
  };
}
const apName = (game, id) => id != null && game.countries[id] ? formalName(game.countries[id]) : 'a foreign power';
const apLeader = (game, ctx) => { const F = apFrom(game, ctx); return F && F.leader ? F.leader : null; };

EVENTS.push(
  {
    id: 'loanPlea', approach: true, triggered: true, kind: 'expression', title: 'A Plea for a Loan', weight: 1,
    cond: (game, c, ctx) => !!apFrom(game, ctx), setup: apSetup('loanPlea'), speaker: apLeader,
    text: (game, c, ctx) => {
      const F = apFrom(game, ctx);
      return `The ${apName(game, ctx.from)} has run short of foreign currency${F && F.debt && F.debt.crisis > 0 ? ' and cannot meet its debts' : ''}. Its envoy asks us for a loan of ${fmtMoney(apLoanAmount(c))} in hard currency, to be repaid over five years. Our bankers ask what we get in return.`;
    },
    options: [
      { label: 'Lend at a friendly rate', fx: { business: -1 }, cond: (game, c) => apLoanAmount(c) > 0,
        // A patron lends to a nation in its sphere on friendly terms, to keep it there (spheres.js).
        ai: (game, c, ctx) => 0.3 + Math.max(0, relation(game, c.id, ctx.from)) / 60 + (c.treasury > 0 ? 0.2 : 0) + (typeof sphereStake === 'function' ? SPHERE.LOAN_LEND * sphereStake(game, c, ctx.from) : 0),
        run: (game, c, ctx) => { const F = apFrom(game, ctx); if (!F) return ''; const a = apLend(game, c, F, APPROACH.RATE_FRIEND); addRel(game, c.id, F.id, 14); if (a > 0) chronicle(game, 'loan', [c.id, F.id], 0.4); return `We lend ${fmtMoney(a)}, to be repaid with ${Math.round(APPROACH.RATE_FRIEND * 100)}% over five years. Relations +14.`; } },
      { label: 'Lend, but at a hard price', fx: { business: 3 }, cond: (game, c) => apLoanAmount(c) > 0,
        ai: (game, c) => 0.4 + Math.max(0, c.ideo.econ) * 0.8,
        run: (game, c, ctx) => { const F = apFrom(game, ctx); if (!F) return ''; const a = apLend(game, c, F, APPROACH.RATE_HARD); addRel(game, c.id, F.id, 3); if (a > 0) chronicle(game, 'loan', [c.id, F.id], 0.15); return `We lend ${fmtMoney(a)} at ${Math.round(APPROACH.RATE_HARD * 100)}% over five years. They pay, and remember the terms. Relations +3.`; } },
      { label: 'Refuse: our reserves are our own', fx: {},
        ai: (game, c, ctx) => 0.5 + (c.treasury < 0 ? 0.6 : 0) + Math.max(0, -relation(game, c.id, ctx.from)) / 40,
        run: (game, c, ctx) => { if (ctx.from == null) return ''; addRel(game, c.id, ctx.from, -8); return 'Their envoy leaves empty-handed. Relations −8.'; } },
      // Loans with conditions (loanterms.js): the lender asks one condition, chosen by its own interest; the borrower
      // accepts or refuses it (the player on a dialog, an AI nation by its need and its politics).
      ...['customs', 'open', 'tied', 'austerity'].map(term => ({
        label: { customs: 'Lend, against their customs revenue', open: 'Lend, if our goods enter duty-free', tied: 'Lend, half of it in our own works\' goods', austerity: 'Lend, if they hold down their deficit' }[term],
        fx: { business: term === 'austerity' ? 1 : 2 },
        cond: (game, c, ctx) => apLoanAmount(c) > 0 && typeof loanTermOpen === 'function' && !!apFrom(game, ctx) && loanTermOpen(game, c, apFrom(game, ctx), term),
        ai: (game, c, ctx) => loanTermWish(game, c, apFrom(game, ctx), term),
        run: (game, c, ctx) => { const F = apFrom(game, ctx); if (!F) return ''; return offerLoanTerms(game, c, F, term, false); },
      })),
    ],
  },
  {
    id: 'armsPlea', approach: true, triggered: true, kind: 'expression', title: 'They Ask Us for Arms', weight: 1,
    cond: (game, c, ctx) => !!apFrom(game, ctx) && ctx.enemy != null && !isAtWar(game, c.id), setup: apSetup('armsPlea'), speaker: apLeader,
    text: (game, c, ctx) => `The ${apName(game, ctx.from)} is at war with the ${apName(game, ctx.enemy)} and its armies are short of rifles and shells. It asks to buy from our arsenals, or better, to be given them. The ${apName(game, ctx.enemy)} will hear of whatever we decide.`,
    options: [
      { label: 'Sell them arms', fx: { business: 3, intelligentsia: -2 },
        ai: (game, c, ctx) => 0.4 + Math.max(0, c.ideo.econ) * 0.5 + Math.max(0, relation(game, c.id, ctx.from)) / 100,
        run: (game, c, ctx) => {
          const F = apFrom(game, ctx); if (!F) return '';
          // Rifles, shells and guns out of our arsenal into theirs (arsenal.js), paid for as far as we can supply them.
          const ask = APPROACH.ARMS_PAY * apGdp(F), sent = apSendArms(c, F, ask / apPl(F));
          apTransfer(game, F, c, ask * sent);
          addRel(game, c.id, F.id, 8); if (ctx.enemy != null) addRel(game, c.id, ctx.enemy, -8);
          chronicle(game, 'armsSent', [c.id, F.id], 0.25);
          return `The crates ship and the payment arrives. Relations +8 with them, −8 with their enemy.`;
        } },
      { label: 'Send arms as a gift', fx: { military: 3 },
        ai: (game, c, ctx) => 0.1 + Math.max(0, relation(game, c.id, ctx.from) - 30) / 40 + (ctx.enemy != null && relation(game, c.id, ctx.enemy) < -30 ? 0.5 : 0),
        run: (game, c, ctx) => {
          const F = apFrom(game, ctx); if (!F) return '';
          // The gift is the arms themselves, out of our arsenal (arsenal.js): what they cost us is what we must buy again.
          apSendArms(c, F, APPROACH.ARMS_GIFT * apGdp(c) / apPl(c));
          addRel(game, c.id, F.id, 20); if (ctx.enemy != null) addRel(game, c.id, ctx.enemy, -15);
          chronicle(game, 'armsSent', [c.id, F.id], 0.5);
          return `Our arsenals send them a gift they will remember. Relations +20 with them, −15 with their enemy.`;
        } },
      { label: 'Stay neutral', fx: {},
        ai: (game, c) => 0.6 + (evTrait(c, 'cautious') ? 0.4 : 0),
        run: (game, c, ctx) => { if (ctx.from == null) return ''; addRel(game, c.id, ctx.from, -4); return 'We stay out of it. Relations −4 with them.'; } },
    ],
  },
  {
    id: 'mediation', approach: true, triggered: true, kind: 'expression', title: 'A Request to Mediate', weight: 1,
    cond: (game, c, ctx) => !!apFrom(game, ctx) && ctx.war != null && game.wars.some(w => w.id === ctx.war) && !isAtWar(game, c.id), setup: apSetup('mediation'), speaker: apLeader,
    text: (game, c, ctx) => `The war is going badly for the ${apName(game, ctx.from)}. Its leaders will not sue for peace in their own name, but they ask us to bring the ${apName(game, ctx.enemy)} to the table for a peace in which both sides keep what they hold.`,
    options: [
      { label: 'Host a peace conference', fx: { intelligentsia: 3 },
        ai: (game, c) => 0.5 + Math.max(0, -c.ideo.auth) * 0.4 + (evTrait(c, 'diplomat') ? 0.5 : 0),
        run: (game, c, ctx) => {
          const F = apFrom(game, ctx), war = game.wars.find(w => w.id === ctx.war);
          if (!F || !war) return '';
          const E = game.countries[ctx.enemy];
          // The winning side agrees more readily the better it thinks of us and the more tired it is.
          const tired = (war.a.includes(E.id) ? war.exA : war.exB) || 0;
          const p = clamp(0.3 + relation(game, c.id, E.id) / 200 + tired / 200, 0.1, 0.85);
          // A war the player fights ends only with the player's own word: they get the offer.
          // (Unless the player asked for the mediation: then their word is given.)
          if ((war.a.includes(game.player) || war.b.includes(game.player)) && F.id !== game.player) {
            if (E.id === game.player) game.pending.push({ type: 'peaceOffer', warId: war.id, from: F.id, terms: {} });
            addRel(game, c.id, F.id, 6);
            return 'Our envoys carry the offer to the front.';
          }
          addRel(game, c.id, F.id, 6);
          if (game.rng.chance(p)) {
            endWar(game, war, 'peace');
            addRel(game, c.id, E.id, 4); adjust(c, { legitimacy: 3 });
            chronicle(game, 'mediated', [c.id, F.id, E.id], 0.4, { war: war.id });
            logNews(game, `${game.countries[c.id].name} brokers peace between ${F.name} and ${E.name}.`, 'diplo', [c.id, F.id, E.id]);
            return `The ${war.name} ends at our conference table. Relations +6 with them, +4 with their enemy; legitimacy +3.`;
          }
          addRel(game, c.id, E.id, -3);
          return `The ${apName(game, E.id)} walks out of our conference. Relations +6 with them, −3 with their enemy.`;
        } },
      { label: 'Speak for their cause abroad', fx: {},
        ai: (game, c, ctx) => 0.2 + Math.max(0, relation(game, c.id, ctx.from) - relation(game, c.id, ctx.enemy)) / 80,
        run: (game, c, ctx) => { if (ctx.from == null) return ''; addRel(game, c.id, ctx.from, 8); if (ctx.enemy != null) addRel(game, c.id, ctx.enemy, -8); return 'We condemn their enemy in every chancellery. Relations +8 with them, −8 with their enemy.'; } },
      { label: 'Not our war', fx: {},
        ai: () => 0.5,
        run: (game, c, ctx) => { if (ctx.from == null) return ''; addRel(game, c.id, ctx.from, -3); return 'We keep out of it. Relations −3 with them.'; } },
    ],
  },
  {
    id: 'borderClaim', approach: true, triggered: true, kind: 'expression', title: 'A Claim on Our Border', weight: 1,
    cond: (game, c, ctx) => !!apFrom(game, ctx) && !atWarWith(game, ctx.from, c.id), setup: apSetup('borderClaim'), speaker: apLeader,
    text: (game, c, ctx) => {
      const p = ctx.prov != null ? game.world.provinces[ctx.prov] : null;
      return `The ${apName(game, ctx.from)} presses its claim to ${p ? p.name : 'our border provinces'}, where its people live under our flag. Its note is polite; its newspapers are not. Our generals say it is testing us.`;
    },
    options: [
      { label: 'Pay compensation for the old border', fx: { military: -3, approval: -1 },
        ai: (game, c, ctx) => { const F = apFrom(game, ctx); return 0.2 + (F && strength(F) > strength(c) * 1.3 ? 0.6 : 0) + (c.treasury > 0 ? 0.2 : 0); },
        run: (game, c, ctx) => { const F = apFrom(game, ctx); if (!F) return ''; apTransfer(game, c, F, APPROACH.COMPENSATION * apGdp(c)); addRel(game, c.id, F.id, 15); return `We pay, and the claim goes quiet for now. Relations +15.`; } },
      { label: 'Open a border commission', fx: { intelligentsia: 2 },
        ai: (game, c) => 0.5 + Math.max(0, -c.ideo.auth) * 0.4 + (evTrait(c, 'cautious') || evTrait(c, 'diplomat') ? 0.3 : 0),
        run: (game, c, ctx) => { const F = apFrom(game, ctx); if (!F) return ''; game.truces[truceKey(c.id, F.id)] = Math.max(truceUntil(game, c.id, F.id), game.month + APPROACH.BORDER_TRUCE); addRel(game, c.id, F.id, 5); return `The commissioners will talk for years, and neither side may fight while they do: no war between us for ${APPROACH.BORDER_TRUCE / RHYTHM.YEAR} years. Relations +5.`; } },
      { label: 'Reject the claim outright', fx: { military: 3, approval: 2 },
        ai: (game, c, ctx) => { const F = apFrom(game, ctx); return 0.4 + Math.max(0, c.ideo.auth) * 0.6 + (F && strength(c) > strength(F) ? 0.4 : 0); },
        run: (game, c, ctx) => { if (ctx.from == null) return ''; addRel(game, c.id, ctx.from, -12); return 'Not one village. Relations −12.'; } },
    ],
  },
  {
    id: 'commonThreat', approach: true, triggered: true, kind: 'expression', title: 'An Alliance Against a Common Threat', weight: 1,
    cond: (game, c, ctx) => !!apFrom(game, ctx) && ctx.threat != null && !c.allies.includes(ctx.from), setup: apSetup('commonThreat'), speaker: apLeader,
    text: (game, c, ctx) => `The ${apName(game, ctx.threat)} has grown bold, and both of us border it. The ${apName(game, ctx.from)} proposes a defensive alliance: if either is attacked, the other marches.`,
    options: [
      { label: 'Sign the alliance', fx: { military: 2 },
        ai: (game, c, ctx) => 0.3 + Math.max(0, relation(game, c.id, ctx.from) - 20) / 50 + Math.max(0, -relation(game, c.id, ctx.threat)) / 60,
        run: (game, c, ctx) => {
          const F = apFrom(game, ctx); if (!F) return '';
          apAllies(game, c, F); addRel(game, c.id, F.id, 10); if (ctx.threat != null) addRel(game, c.id, ctx.threat, -6);
          chronicle(game, 'alliance', [c.id, F.id], 0.4);
          logNews(game, `${c.name} and ${F.name} sign a defensive alliance.`, 'diplo', [c.id, F.id]);
          return `We are now allied with ${F.name}. Relations +10, and −6 with the ${apName(game, ctx.threat)}.`;
        } },
      { label: 'A private understanding, nothing on paper', fx: {},
        ai: () => 0.5,
        run: (game, c, ctx) => { if (ctx.from == null) return ''; addRel(game, c.id, ctx.from, 6); return 'Our staffs will talk. Relations +6.'; } },
      { label: 'Decline: we will not be drawn in', fx: {},
        ai: (game, c, ctx) => 0.4 + (evTrait(c, 'cautious') ? 0.3 : 0) + Math.max(0, relation(game, c.id, ctx.threat)) / 60,
        run: (game, c, ctx) => { if (ctx.from == null) return ''; addRel(game, c.id, ctx.from, -4); if (ctx.threat != null) addRel(game, c.id, ctx.threat, 3); return 'We stay out of their quarrel. Relations −4 with them, +3 with the power they fear.'; } },
    ],
  },
  {
    id: 'famineAid', approach: true, triggered: true, kind: 'expression', title: 'Hunger Across the Border', weight: 1,
    cond: (game, c, ctx) => !!apFrom(game, ctx), setup: apSetup('famineAid'), speaker: apLeader,
    text: (game, c, ctx) => {
      const F = apFrom(game, ctx), ps = F ? apInFamine(game, F) : [];
      return `Famine grips ${ps.length ? ps.map(p => p.name).slice(0, 2).join(' and ') : 'the provinces'} of the ${apName(game, ctx.from)}. Its government asks the world for grain and money; pictures of the starving fill our newspapers.`;
    },
    options: [
      { label: 'Send relief', fx: { intelligentsia: 3, workers: 1 },
        ai: (game, c, ctx) => 0.4 + Math.max(0, relation(game, c.id, ctx.from)) / 60 + (c.treasury > 0 ? 0.3 : 0) + Math.max(0, -c.ideo.econ) * 0.3,
        run: (game, c, ctx) => {
          const F = apFrom(game, ctx); if (!F) return '';
          // Relief goes only where there are hungry to feed: if the famine has passed by the time we answer,
          // nothing is sent and nothing is spent, and the offer alone is remembered.
          const hungry = apInFamine(game, F).filter(p => p.pops && ((p.pops.peasants || 0) + (p.pops.laborers || 0)) >= 1);
          if (!hungry.length) { addRel(game, c.id, F.id, 4); return 'The famine has passed before our relief could leave; the money stays home. Relations +4 for the offer.'; }
          const world = apTransfer(game, c, F, APPROACH.AID * apGdp(c));
          // The money reaches the hungry: their savings buy food in the stricken provinces. Their government
          // passes on what it received, and only what really landed leaves its treasury.
          const spent = spendAmong(hungry, world * apPl(F), ['peasants', 'laborers']);
          if (spent > 0) adjustTreasury(game, F, -spent);
          addRel(game, c.id, F.id, 15); chronicle(game, 'aid', [c.id, F.id], 0.6);
          return `Our relief reaches the stricken provinces. Relations +15.`;
        } },
      { label: 'Sell them grain on credit', fx: { business: 2 }, cond: (game, c) => apLoanAmount(c) > 0,
        ai: (game, c) => 0.4 + Math.max(0, c.ideo.econ) * 0.6,
        run: (game, c, ctx) => { const F = apFrom(game, ctx); if (!F) return ''; if (apLend(game, c, F, 0) > 0) chronicle(game, 'loan', [c.id, F.id], 0.25); addRel(game, c.id, F.id, 5); return 'Grain on credit, repaid over five years without interest. Relations +5.'; } },
      { label: 'Our own people come first', fx: {},
        ai: (game, c) => 0.3 + (c.treasury < 0 ? 0.6 : 0),
        run: (game, c, ctx) => { if (ctx.from == null) return ''; addRel(game, c.id, ctx.from, -6); return 'We send our sympathy and nothing else. Relations −6.'; } },
    ],
  },
);
EVENTS.push(
  {
    id: 'tradeTreaty', approach: true, triggered: true, kind: 'expression', title: 'A Commercial Treaty Proposed', weight: 1,
    cond: (game, c, ctx) => !!apFrom(game, ctx) && !c.trade.includes(ctx.from), setup: apSetup('tradeTreaty'), speaker: apLeader,
    text: (game, c, ctx) => `The ${apName(game, ctx.from)} proposes a commercial treaty: its merchants and ours would trade on easier terms. Our exporters are keen; the producers who face their goods are not.`,
    options: [
      { label: 'Sign the treaty', fx: { business: 3 },
        ai: (game, c, ctx) => 0.4 + Math.max(0, c.ideo.econ) * 0.6 + Math.max(0, relation(game, c.id, ctx.from)) / 80,
        run: (game, c, ctx) => { const F = apFrom(game, ctx); if (!F) return ''; if (!c.trade.includes(F.id)) { c.trade.push(F.id); F.trade.push(c.id); } addRel(game, c.id, F.id, 5); return `A trade agreement with ${F.name}. Relations +5.`; } },
      { label: 'Decline, to shelter our own producers', fx: { landowners: 2, workers: 1, business: -2 },
        ai: (game, c) => 0.4 + Math.max(0, -c.ideo.econ) * 0.6 + Math.max(0, c.ideo.auth) * 0.3,
        run: (game, c, ctx) => { if (ctx.from == null) return ''; addRel(game, c.id, ctx.from, -3); return 'Our markets stay closed to them. Relations −3.'; } },
    ],
  },
  {
    id: 'knowHow', approach: true, triggered: true, kind: 'expression', title: 'They Want Our Know-How', weight: 1,
    cond: (game, c, ctx) => { const F = apFrom(game, ctx); return !!F && !!F.research && F.research.current === ctx.tech && hasTech(c, ctx.tech); }, setup: apSetup('knowHow'), speaker: apLeader,
    text: (game, c, ctx) => `The ${apName(game, ctx.from)} is working on ${ctx.tech && TECHS[ctx.tech] ? TECHS[ctx.tech].name.toLowerCase() : 'something we mastered years ago'}, and asks for our engineers and our patents. Our firms would rather keep their edge; our professors would rather share.`,
    options: [
      { label: 'Sell them licenses', fx: { business: 2 },
        ai: (game, c) => 0.5 + Math.max(0, c.ideo.econ) * 0.6,
        run: (game, c, ctx) => { const F = apFrom(game, ctx); if (!F) return ''; academyMonths(F, APPROACH.KNOWHOW_SOLD); apTransfer(game, F, c, APPROACH.LICENSE * apGdp(F)); addRel(game, c.id, F.id, 4); return `Their academy gains ${APPROACH.KNOWHOW_SOLD} months, and our firms are paid for it. Relations +4.`; } },
      { label: 'Share it freely', fx: { intelligentsia: 3, business: -2 },
        ai: (game, c, ctx) => 0.2 + Math.max(0, relation(game, c.id, ctx.from) - 20) / 50 + Math.max(0, -c.ideo.econ) * 0.4,
        run: (game, c, ctx) => { const F = apFrom(game, ctx); if (!F) return ''; academyMonths(F, APPROACH.KNOWHOW_FREE); addRel(game, c.id, F.id, 10); return `Our engineers go to teach. Their academy gains ${APPROACH.KNOWHOW_FREE} months. Relations +10.`; } },
      { label: 'Keep our secrets', fx: { business: 2, intelligentsia: -1 },
        ai: (game, c) => 0.4 + Math.max(0, c.ideo.auth) * 0.5,
        run: (game, c, ctx) => { if (ctx.from == null) return ''; addRel(game, c.id, ctx.from, -3); return 'Our patents stay ours. Relations −3.'; } },
    ],
  },
  {
    id: 'tributeDemand', approach: true, triggered: true, kind: 'expression', title: 'A Demand for Tribute', weight: 1,
    cond: (game, c, ctx) => !!apFrom(game, ctx) && !atWarWith(game, ctx.from, c.id), setup: apSetup('tributeDemand'), speaker: apLeader,
    text: (game, c, ctx) => {
      const F = apFrom(game, ctx);
      return `The ${apName(game, ctx.from)}, whose army ${F ? `is ${(strength(F) / Math.max(1e-6, strength(c))).toFixed(1)} times the size of ours` : 'far outnumbers ours'}, demands a payment "for the security of the border". Its ambassador lets it be known that a refusal will be remembered.`;
    },
    options: [
      { label: 'Pay the tribute', fx: { legitimacy: -3, military: -4 },
        ai: (game, c, ctx) => { const F = apFrom(game, ctx); return 0.2 + (F ? Math.min(1.2, (strength(F) / Math.max(1e-6, strength(c)) - 1.8) * 0.4) : 0) + (evTrait(c, 'cautious') ? 0.3 : 0); },
        run: (game, c, ctx) => { const F = apFrom(game, ctx); if (!F) return ''; apTransfer(game, c, F, APPROACH.COMPENSATION * apGdp(c)); addRel(game, c.id, F.id, 12); chronicle(game, 'tributePaid', [F.id, c.id], 0.5); return `We pay ${fmtMoney(APPROACH.COMPENSATION * apGdp(c))}. They are satisfied, for now. Relations +12.`; } },
      { label: 'Refuse, and say so publicly', fx: { military: 3, approval: 3 },
        ai: (game, c) => 0.4 + Math.max(0, c.ideo.auth) * 0.5 + (evTrait(c, 'cautious') ? 0 : 0.2),
        run: (game, c, ctx) => { if (ctx.from == null) return ''; addRel(game, c.id, ctx.from, -15); return 'The demand is published and rejected. Relations −15.'; } },
      { label: 'Turn to our allies for protection', fx: { military: 1 },
        cond: (game, c) => c.allies.some(a => game.countries[a].alive),
        ai: (game, c) => 0.5 + c.allies.length * 0.2,
        run: (game, c, ctx) => { if (ctx.from == null) return ''; addRel(game, c.id, ctx.from, -8); for (const a of c.allies) if (game.countries[a].alive) { addRel(game, c.id, a, 5); addRel(game, a, ctx.from, -5); } return 'Our allies stand with us in public. Relations −8 with them; our allies grow closer to us and cooler to them.'; } },
    ],
  },
);
const APPROACH_KINDS = Object.keys(APPROACH_NEEDS);

// Each month, every nation that needs something from abroad may ask for it: whom it asks is weighed
// by relations and by who can help. The player answers in a dialog, an AI nation by its weights.
function tickApproaches(game) {
  const rng = game.rng;
  for (const F of game.countries) {
    if (!F.alive || F.id === game.player) continue;
    F.approached = F.approached || {};
    for (const kind of APPROACH_KINDS) {
      if (F.approached[kind] != null && game.month - F.approached[kind] < (kind === 'borderClaim' ? APPROACH.BORDER_COOLDOWN : kind === 'loanPlea' ? APPROACH.LOAN_COOLDOWN : APPROACH.COOLDOWN)) continue;
      if (!rng.chance(perStepChance(APPROACH.CHANCE)) || !APPROACH_NEEDS[kind](game, F)) continue;
      const cands = [];
      for (const c of game.countries) {
        if (!c.alive || c.id === F.id || c.overlord === F.id) continue;
        const w = APPROACH_TARGETS[kind](game, F, c);
        if (w > 0) cands.push({ c, w });
      }
      if (!cands.length) continue;
      const c = rng.weighted(cands, x => x.w).c;
      const ev = eventById(kind);
      const ctx = Object.assign(ev.setup(game, c, { from: F.id }), { from: F.id, _setup: true });
      if (!ev.cond(game, c, ctx)) continue;
      // One approach to the player at a time: another waits its turn (the asker tries again later, uncounted).
      if (c.id === game.player && game.pending.some(p => p.type === 'event' && (eventById(p.id) || {}).approach)) continue;
      F.approached[kind] = game.month;
      const st = (game.stats = game.stats || {}).approaches = game.stats.approaches || {};
      st[kind] = (st[kind] || 0) + 1;
      if (c.id === game.player) {
        presentEvent(game, c, ev, ctx);
      } else aiCrisis(game, c, ev, ctx);
    }
  }
}

// ------------------------------------------------------------------ the player asks too
// (ROADMAP "Deeper diplomacy and trade", step 1.) From the Diplomacy page the player asks an AI nation for
// what AI nations ask each other: the same approach, the same needs, the same cooldowns, answered by the
// nation asked through the same weights it uses for any approach (rule 6).
const PLAYER_ASKS = [
  { kind: 'loanPlea', name: 'Ask for a Loan',
    desc: 'Ask for a loan in hard currency, repaid with interest over five years. Only when we are short of foreign currency or in a debt crisis; a rich, friendly nation with reserves to spare is likeliest to lend.',
    no: (g, c, t) => 'They have no reserves to spare, have lent recently, or think too little of us.',
    answers: [
      (g, c, t) => `${t.name} lends at a friendly rate: the money arrives now, repaid with ${Math.round(APPROACH.RATE_FRIEND * 100)}% over five years.`,
      (g, c, t) => `${t.name} lends, but at ${Math.round(APPROACH.RATE_HARD * 100)}% over five years.`,
      (g, c, t) => `${t.name} refuses: its reserves are its own.`,
      ...['customs', 'open', 'tied', 'austerity'].map(term => (g, c, t) => `${t.name} will lend, but on a condition: ${LOAN_TERM_NAMES[term]}. Their offer awaits our answer.`)] },
  { kind: 'armsPlea', name: 'Ask for Arms',
    desc: 'Ask a neutral friend to sell or give us arms while the war goes badly. Our enemy will hear of what they decide.',
    no: (g, c, t) => 'They are at war, allied with our enemy, have too small an army, or think too little of us.',
    answers: [
      (g, c, t) => `${t.name} sells us arms: rifles, shells and guns from its arsenal reach our army, and we pay for the crates.`,
      (g, c, t) => `${t.name} sends arms as a gift.`,
      (g, c, t) => `${t.name} stays neutral.`] },
  { kind: 'mediation', name: 'Ask Them to Mediate',
    desc: 'Ask a neutral friend to broker a white peace in a war we are losing. If our enemy agrees, the war ends with both sides keeping what they hold.',
    no: (g, c, t) => 'They are at war, think too little of us, or are on bad terms with our enemy.',
    answers: [
      (g, c, t, ctx) => g.wars.some(w => w.id === ctx.war) ? `${t.name} hosted a peace conference, but our enemy walked out.` : `${t.name} hosted a peace conference, and the war is over.`,
      (g, c, t) => `${t.name} will not host talks, but condemns our enemy in every chancellery.`,
      (g, c, t) => `${t.name} says it is not their war.`] },
  { kind: 'knowHow', name: 'Ask for Their Know-How',
    desc: 'Ask a nation that already knows what our academy is researching for its engineers and patents.',
    no: (g, c, t) => 'They have not mastered what we are researching, or think too little of us.',
    answers: [
      (g, c, t) => `${t.name} sells us licenses: our academy gains ${APPROACH.KNOWHOW_SOLD} months.`,
      (g, c, t) => `${t.name} shares its know-how freely: our academy gains ${APPROACH.KNOWHOW_FREE} months.`,
      (g, c, t) => `${t.name} keeps its secrets.`] },
  { kind: 'famineAid', name: 'Appeal for Famine Relief',
    desc: 'Ask for money and grain while famine grips our provinces.',
    no: (g, c, t) => 'They are hungry themselves, at war with us, or think too little of us.',
    answers: [
      (g, c, t) => `${t.name} sends relief to our stricken provinces.`,
      (g, c, t) => `${t.name} sells us grain on credit, repaid over five years.`,
      (g, c, t) => `${t.name} sends sympathy and nothing else.`] },
  { kind: 'borderClaim', name: 'Press Our Claim',
    desc: 'Press our claim to provinces of theirs where our people live. They may pay compensation, open a border commission (no war between us while it sits) or reject the claim.',
    no: (g, c, t) => 'We are allied, under a truce, or on too good terms to press a claim.',
    answers: [
      (g, c, t) => `${t.name} pays compensation for the old border.`,
      () => `A border commission opens: no war between us for ${APPROACH.BORDER_TRUCE / RHYTHM.YEAR} years.`,
      (g, c, t) => `${t.name} rejects our claim outright.`] },
];
const ASK_ACCEPTED = { loanPlea: [0, 1, 3, 4, 5, 6], armsPlea: [0, 1], mediation: [0], knowHow: [0, 1], famineAid: [0, 1], borderClaim: [0, 1] };
function askCooldown(kind) { return kind === 'borderClaim' ? APPROACH.BORDER_COOLDOWN : kind === 'loanPlea' ? APPROACH.LOAN_COOLDOWN : APPROACH.COOLDOWN; }

// Ask nation t for something, as nation c: t answers by its approach weights. Returns { ok, msg }.
function askNation(game, c, t, kind) {
  const ev = eventById(kind), A = PLAYER_ASKS.find(x => x.kind === kind);
  if (!ev || !A || !t || !t.alive || t.id === c.id) return { ok: false, msg: 'Not available.' };
  const ctx = Object.assign(ev.setup(game, t, { from: c.id }), { from: c.id, _setup: true });
  if (!ev.cond(game, t, ctx)) return { ok: false, msg: A.no(game, c, t) };
  (c.approached = c.approached || {})[kind] = game.month;
  const st = (game.stats = game.stats || {}).asks = game.stats.asks || {};
  st[kind] = (st[kind] || 0) + 1;
  const opts = ev.options.map((o, i) => ({ i, w: aiOptionWeight(game, t, ev, o, i, ctx) })).filter(x => x.w > 0);
  if (!opts.length) return { ok: false, msg: A.no(game, c, t) };
  const i = game.rng.weighted(opts, x => x.w).i;
  t.lastEvent = game.month;
  resolveEventFor(game, t, ev, i, ctx);
  const ok = ASK_ACCEPTED[kind].includes(i) && !(kind === 'mediation' && game.wars.some(w => w.id === ctx.war));
  return { ok, msg: A.answers[i](game, c, t, ctx) };
}

// The asks join the Diplomacy page's actions. An ask shows only while we have the need; it is greyed out
// with the reason when this nation will not or cannot help, and waits as an AI nation's approach waits.
for (const A of PLAYER_ASKS) {
  DIPLO_ACTIONS.push({
    id: 'ask_' + A.kind, name: A.name, desc: A.desc, scope: 'diplo', ask: A.kind,
    targetKey: t => t && t.id,
    check: (game, c, t) => {
      if (!t || atWarWith(game, c.id, t.id) || !APPROACH_NEEDS[A.kind](game, c)) return 'hidden';
      const last = c.approached && c.approached[A.kind];
      if (last != null && game.month - last < askCooldown(A.kind)) return `We asked for this ${game.month - last} month${game.month - last === 1 ? '' : 's'} ago: available in ${askCooldown(A.kind) - (game.month - last)} months.`;
      if (!(APPROACH_TARGETS[A.kind](game, c, t) > 0)) return A.no(game, c, t);
      return null;
    },
    run: (game, c, t) => askNation(game, c, t, A.kind),
  });
}
