'use strict';
// The arsenal: the arms an army really holds (ROADMAP 14l step 3, "Arms in stages", with Order item 15's
// "strength follows the men and the arms really there").
//
// The one "arms" good is three: small arms (rifles, side arms, machine guns), ammunition (cartridges and
// shells, made from explosives and steel) and artillery (guns, from a heavy works). The state orders them with
// the arms share of its military budget; what the market delivers goes into the nation's arsenal
// (c.econ.arsenal = { smallArms, ammunition, artillery }, in goods units, saved) and is paid for; what is not
// needed or not delivered is not spent and stays in the treasury (E.armsUnspent, read by projectBudget).
// Stocks are used up: rifles and guns wear out slowly, the army fires ammunition in practice each month (while
// its magazines hold more than half a campaign's reserve), every battle fires far more, and the rifles and
// guns of the fallen are lost with them, more on the losing side. An army's strength reads what its men hold (equipmentOf): the share of the
// men with a rifle, the ammunition against what the riflemen and the guns need for a campaign, and the guns
// per thousand men. A nation that cannot make or buy shells has an army of men without fire.
//
// The same rules for every nation, the player's and the AI's: no nation's army is armed by a formula.
// Arms sent abroad (approaches.js, civilwar.js) leave the sender's arsenal and arrive in the receiver's.

const ARMS_GOODS = ['smallArms', 'ammunition', 'artillery'];
const ARSENAL = {
  BUDGET: 0.35,        // share of the military budget that buys arms (half is pay, the rest fuel: economy.js)
  POLICE_SHARE: 0.3,   // share of the police budget spent on carbines and cartridges (bought and used, not stocked)
  POLICE: { smallArms: 0.4, ammunition: 0.6 },
  RIFLES: 12,          // small arms for 1000 men: rifles, side arms and their machine guns
  GUNS: 60,            // artillery for 1000 men at the standard establishment
  GUN_MAX: 3,          // the guns an army's men can serve, in standards: more stay in the parks
  GUN_EXTRA: 0.5,      // a gun beyond the standard adds this much of what a standard gun does (the best targets are taken)
  AMMO_MEN: 30,        // the ammunition 1000 riflemen need for a campaign (the reserve)
  AMMO_GUN: 0.8,       // ... and a unit of artillery
  DEEP: 2,             // magazines are filled up to this many reserves
  // What a month takes from each stock: rifles and guns worn out or lost (they last some twenty years), powder spoiled.
  WEAR: { smallArms: 0.005, ammunition: 0.002, artillery: 0.005 },
  PRACTICE: 0.03,      // share of its campaign reserve an army fires on the ranges in a month
  KEEP: 0.5,           // ... while its magazines hold more than this share of the reserve: the last shells are kept for war
  FILL_MONTHS: 6,      // a shortfall is ordered over this many months (contracts are let, not conjured)
  FIRE: 0.04,          // share of its campaign reserve an army fires in one battle
  // The arms of the fallen, as a multiple of the share of the men lost: the side that holds the field gathers
  // up rifles and drags its guns off; the beaten side leaves them.
  LOST: { smallArms: [0.5, 1.5], artillery: [0.5, 2] },
  UNARMED: 0.15,       // a man without a rifle, against a rifleman with cartridges
  BAYONET: 0.4,        // a rifleman without cartridges
  GUN_WEIGHT: 0.5,     // what the guns of a standard establishment add to its riflemen's weight, with shells
  SEND_MAX: 0.25,      // at most this share of each stock leaves the arsenal in one sale or gift
};

function zeroArms() { return { smallArms: 0, ammunition: 0, artillery: 0 }; }

// What an army of `men` needs, with the stocks A it holds: rifles for the men, the guns it can serve, and the
// ammunition its riflemen and its guns need for a campaign.
function arsenalNeeds(men, A) {
  const k = Math.max(0, men) / 1000, K = ARSENAL;
  const rifles = k * K.RIFLES, armed = rifles > 0 ? Math.min(1, (A.smallArms || 0) / rifles) : 0;
  const gunStd = k * K.GUNS, served = Math.min(A.artillery || 0, gunStd * K.GUN_MAX);
  return { rifles, armed, gunStd, served, gunCap: gunStd * K.GUN_MAX, ammo: k * armed * K.AMMO_MEN + served * K.AMMO_GUN };
}

// The arsenal a steady arms budget keeps (k$ a month, at prices P or the base prices): where each stock's
// purchases just replace what a month uses up. Rifles first, then cartridges for the riflemen, then guns each
// with their shells, then deeper magazines. Used to lay down a new world's arsenals and industries (its
// pre-history), and for a nation that appears with an army. Returns the stocks and what a month uses of each.
function arsenalPlan(men, budgetK, P) {
  const K = ARSENAL, W = K.WEAR, k = Math.max(0, men) / 1000, A = zeroArms();
  const price = g => (P && P[g] > 0 ? P[g] : GOODS[g].base);
  let left = Math.max(0, budgetK);
  if (k > 0) {
    const rifles = k * K.RIFLES, rCost = rifles * W.smallArms * price('smallArms');
    const armed = rCost > 0 ? Math.min(1, left / rCost) : 0;
    A.smallArms = rifles * armed; left -= rCost * armed;
    // A month's ammunition for a reserve kept full: the practice fired and the powder spoiled. A budget that
    // cannot pay for the practice keeps half a reserve and fires what it can buy.
    const perAmmo = (K.PRACTICE + W.ammunition) * price('ammunition');
    const need = k * armed * K.AMMO_MEN, aCost = need * perAmmo;
    const fire = aCost > 0 ? Math.min(1, left / aCost) : 0;
    A.ammunition = need * (K.KEEP + (1 - K.KEEP) * fire); left -= aCost * fire;
    const perGun = W.artillery * price('artillery') + K.AMMO_GUN * perAmmo;
    const guns = fire >= 1 ? Math.min(k * K.GUNS * K.GUN_MAX, left / perGun) : 0;
    A.artillery = guns; A.ammunition += guns * K.AMMO_GUN; left -= guns * perGun;
    const deep = Math.min((K.DEEP - 1) * A.ammunition, left / (W.ammunition * price('ammunition')));
    A.ammunition += deep; left -= deep * W.ammunition * price('ammunition');
  }
  return { stock: A, use: arsenalUse(A, arsenalNeeds(men, A)), unspent: Math.max(0, left) };
}

// What a month uses of each stock (goods units a month): wear, spoiled powder, and the practice the army
// fires while its magazines hold more than KEEP of the campaign reserve N.ammo.
function arsenalUse(A, N) {
  const K = ARSENAL, W = K.WEAR;
  return {
    smallArms: A.smallArms * W.smallArms, artillery: A.artillery * W.artillery,
    ammunition: A.ammunition * W.ammunition + Math.min(K.PRACTICE * N.ammo, Math.max(0, A.ammunition * (1 - W.ammunition) - K.KEEP * N.ammo)),
  };
}

// A nation's arsenal. One that has none yet (a new world, a save from before the arsenals, a nation that
// appears with an army) is given what its budget would have kept: its pre-history.
function arsenalOf(c) {
  const E = c.econ;
  if (!E) return zeroArms();
  if (!E.arsenal) E.arsenal = arsenalPlan(c.army || 0, armsBudget(c), E.prices).stock;
  return E.arsenal;
}

// The arms share of the military budget, k$ a month (the economy's own money).
function armsBudget(c) {
  const E = c.econ;
  if (!E) return 0;
  if (E.gov) return E.gov.military * ARSENAL.BUDGET;
  return (E.gdpM || 0) * ((c.policy && c.policy.military) || 0) / 100 * ARSENAL.BUDGET;
}

// This month's orders (goods units), by what the army lacks and uses up, in the order an ordnance board would
// place them: rifles for the men; ammunition for the riflemen and the guns it has; more guns, up to what its
// men can serve; deeper magazines. Each as far as the arms budget reaches at this month's prices.
function armsOrders(game, c, warmup) {
  const E = c.econ, K = ARSENAL, A = arsenalOf(c), P = E.prices, q = zeroArms();
  const N = arsenalNeeds(c.army || 0, A), U = arsenalUse(A, N);
  let left = armsBudget(c);
  const fill = perStep(1 / K.FILL_MONTHS);
  const order = (g, have, target, used) => {
    // Enough to stand at the target after this month's use, but a shortfall only a share at a time.
    const use = perStep(used), gap = target - (have - use);
    if (!(gap > 0) || !(left > 0)) return;
    const want = Math.min(gap, use + Math.max(0, target - have) * fill), spend = Math.min(left, want * P[g]);
    q[g] += spend / P[g]; left -= spend;
  };
  order('smallArms', A.smallArms, N.rifles, U.smallArms);
  order('ammunition', A.ammunition, N.ammo, Math.max(U.ammunition, K.PRACTICE * N.ammo));
  order('artillery', A.artillery, N.gunCap, U.artillery);
  order('ammunition', A.ammunition + q.ammunition, N.ammo * K.DEEP, 0);
  // Each order is a contract on the army's line (contracts.js): recorded for the firms that fill it, and where a
  // contract was bought, its premium comes out of the money before it reaches the market (and is spent all the same).
  let graft = 0;
  if (!warmup && typeof contractBuy === 'function') for (const g of ARMS_GOODS) {
    if (!(q[g] > 0)) continue;
    const k = q[g] * P[g], k2 = contractBuy(E, g, k, 'military');
    graft += k - k2; q[g] = k2 / P[g];
  }
  E._armsGraft = graft;
  E._armsOrder = q;
  return q;
}

// After the market: what was delivered goes into the arsenal and is paid for; what the budget did not need, or
// the market could not deliver, is not spent. Then the month's wear.
function settleArsenal(game, c, warmup) {
  const E = c.econ, A = arsenalOf(c), q = E._armsOrder || zeroArms(), got = zeroArms();
  let spent = 0;
  for (const g of ARMS_GOODS) {
    got[g] = (q[g] || 0) * (E.fulfill[g] == null ? 1 : E.fulfill[g]);
    spent += got[g] * E.prices[g];
  }
  spent += E._armsGraft || 0;
  const budget = armsBudget(c), U = arsenalUse(A, arsenalNeeds(c.army || 0, A));
  for (const g of ARMS_GOODS) A[g] = Math.max(0, A[g] - perStep(U[g]) + perStep(got[g]));
  E._armsGot = got;
  // The arms money not spent this month, as the budget books it ($ a month, as subsidies are: projectBudget).
  E.armsUnspent = warmup ? 0 : Math.max(0, budget - spent) / 1e6;
  E.armsSpent = Math.min(budget, spent) / 1e6;
}

// What the army's men hold, and what it makes of them in a fight. armed: the share of the men with a rifle;
// fire: the ammunition against the campaign reserve of its riflemen and guns; guns: artillery against the
// standard establishment; factor: a soldier's weight, 1 for a rifleman with cartridges and a standard park of
// guns behind him.
function equipmentOf(c) {
  if (!c.econ) return { armed: 1, fire: 1, guns: 1, factor: 1 };
  const K = ARSENAL, A = arsenalOf(c), N = arsenalNeeds(c.army || 0, A);
  if (!(c.army > 0)) return { armed: 1, fire: 1, guns: 0, factor: 1 };
  const fire = N.ammo > 0 ? Math.min(1, A.ammunition / N.ammo) : 0;
  const guns = N.gunStd > 0 ? N.served / N.gunStd : 0, gunsEff = guns <= 1 ? guns : 1 + (guns - 1) * K.GUN_EXTRA;
  const foot = K.UNARMED + (1 - K.UNARMED) * N.armed * (K.BAYONET + (1 - K.BAYONET) * fire);
  return { armed: N.armed, fire, guns, factor: (foot + K.GUN_WEIGHT * gunsEff * fire) / (1 + K.GUN_WEIGHT) };
}
function armsFactor(c) { return equipmentOf(c).factor; }

// A battle's cost in arms (warfare.js): the army fires a share of its campaign reserve (less if its magazines
// are short: it rations), and loses the rifles and guns of the men it lost, more of them if it lost the field.
function arsenalBattle(c, loss, won) {
  if (!c.econ) return;
  const K = ARSENAL, A = arsenalOf(c), N = arsenalNeeds(c.army || 0, A), i = won ? 0 : 1;
  A.ammunition = Math.max(0, A.ammunition - K.FIRE * Math.min(A.ammunition, N.ammo));
  A.smallArms *= 1 - Math.min(1, loss * K.LOST.smallArms[i]);
  A.artillery *= 1 - Math.min(1, loss * K.LOST.artillery[i]);
}

// Arms sent from one nation's arsenal to another's, worth up to valueK (k$, at the sender's prices), each stock
// in proportion to what the sender holds and never more than SEND_MAX of it. Returns what moved and its value.
function sendArms(from, to, valueK) {
  const moved = zeroArms();
  if (!from.econ || !to.econ || !(valueK > 0)) return { moved, valueK: 0 };
  const A = arsenalOf(from), B = arsenalOf(to), P = from.econ.prices;
  let spare = 0;
  for (const g of ARMS_GOODS) spare += A[g] * ARSENAL.SEND_MAX * P[g];
  const share = spare > 0 ? Math.min(1, valueK / spare) : 0;
  let value = 0;
  for (const g of ARMS_GOODS) {
    const x = A[g] * ARSENAL.SEND_MAX * share;
    A[g] -= x; B[g] += x; moved[g] = x; value += x * P[g];
  }
  return { moved, valueK: value };
}

// A nation splits (civilwar.js): the arms go with the land, by the share of the people who leave.
function splitArsenal(parent, child, share) {
  if (!parent.econ || !child.econ || !parent.econ.arsenal) return;
  const A = parent.econ.arsenal, B = child.econ.arsenal = zeroArms(), s = clamp(share, 0, 1);
  for (const g of ARMS_GOODS) { B[g] = A[g] * s; A[g] -= B[g]; }
}
// ... and reunites: the beaten side's arms pass to the winner.
function mergeArsenal(W, L) {
  if (!W.econ || !L.econ || !L.econ.arsenal) return;
  const A = arsenalOf(W), B = L.econ.arsenal;
  for (const g of ARMS_GOODS) { if (isFinite(B[g]) && B[g] > 0) A[g] += B[g]; B[g] = 0; }
}

// The arsenal for the interface (read-only): what the men hold against what they need, this month's orders
// and deliveries, and the arms money left unspent.
function arsenalSummary(game, c) {
  const E = c.econ, K = ARSENAL, A = arsenalOf(c), N = arsenalNeeds(c.army || 0, A), eq = equipmentOf(c);
  const q = E._armsOrder || zeroArms(), got = E._armsGot || zeroArms();
  const rows = ARMS_GOODS.map(g => ({
    g, name: GOODS[g].name, held: A[g],
    need: g === 'smallArms' ? N.rifles : g === 'ammunition' ? N.ammo : N.gunStd,
    ordered: q[g] || 0, got: got[g] || 0, met: E.fulfill && E.fulfill[g] != null ? E.fulfill[g] : 1,
    price: E.prices && E.prices[g] ? E.prices[g] / GOODS[g].base : 1,
    made: (E.S && E.S[g]) || 0, imported: (E.imports && E.imports[g]) || 0,
  }));
  const works = { armsFactory: 0, munitionsWorks: 0, gunFoundry: 0 };
  for (const p of game.world.provinces) if (p.owner === c.id && p.buildings) for (const b of p.buildings) if (b.t in works) works[b.t] += b.level || 0;
  return {
    men: c.army || 0, armedMen: (c.army || 0) * N.armed, armed: eq.armed, fire: eq.fire, guns: eq.guns, factor: eq.factor,
    // Battles the magazines would last at the full rate of fire.
    battles: N.ammo > 0 ? A.ammunition / (K.FIRE * N.ammo) : 0,
    rows, works, budget: armsBudget(c) / 1e6, spent: E.armsSpent || 0, unspent: E.armsUnspent || 0,
  };
}

// Saves from before the arsenals: the one "arms" good becomes three. Prices and market figures of the new goods
// start from the old good's; a state stockpile of arms goes into the arsenal as rifles, cartridges and guns of
// the same value; export bans and subsidies carry over; and part of each nation's arms factories become
// munitions works and gun foundries, in the shares its army's orders will need, so the new goods are made from
// the first month (as seedNewIndustries does for 14l's goods).
function migrateArms(game) {
  const old = game.countries.filter(c => c.econ && c.econ.prices && 'arms' in c.econ.prices);
  const PRICE = { prices: 1, pprod: 1, pFree: 1 }, SHARE = { fulfill: 1, fulfillS: 1 };
  const move = (o, key) => {
    if (!o || typeof o !== 'object' || Array.isArray(o) || !('arms' in o)) return;
    const v = o.arms;
    delete o.arms;
    if (typeof v !== 'number') return;
    for (const g of ARMS_GOODS) if (!(g in o)) o[g] = PRICE[key] ? v / 60 * GOODS[g].base : SHARE[key] ? v : 0;
  };
  for (const c of game.countries) {
    const E = c.econ;
    if (!E) continue;
    for (const k in E) if (k !== 'stockpile' && k !== 'exportBans' && k !== 'banSince' && k !== 'subsidies') move(E[k], k);
    if (E.exportBans && E.exportBans.arms) { delete E.exportBans.arms; for (const g of ARMS_GOODS) E.exportBans[g] = true; }
    if (E.banSince && E.banSince.arms != null) { const m = E.banSince.arms; delete E.banSince.arms; for (const g of ARMS_GOODS) E.banSince[g] = m; }
    for (const k of ['stockBuy', 'stockRelease', 'stockPending']) if (E[k]) delete E[k].arms;
    if (E.subsidies && E.subsidies.armsFactory && !E.subsidies.munitionsWorks && Object.keys(E.subsidies).length < MAX_SUBSIDIES) E.subsidies.munitionsWorks = true;
    delete E.armsRatio;
  }
  if (game.worldMarket) for (const k in game.worldMarket) move(game.worldMarket[k], k === 'prices' ? 'prices' : k);
  for (const b of game.blocs || []) if (b.prices) move(b.prices, 'prices');
  if (game.priceHist && game.priceHist.arms) { for (const g of ARMS_GOODS) if (!game.priceHist[g]) game.priceHist[g] = game.priceHist.arms.map(v => typeof v === 'number' ? v / 60 * GOODS[g].base : v); delete game.priceHist.arms; }
  // Embargoes on arms (embargo.js) become embargoes on each of the three, standing since the same month; the trade
  // they stopped is shared out among them.
  if (game.embargoes && game.embargoes.some(e => e.g === 'arms')) {
    const out = [];
    for (const e of game.embargoes) {
      if (e.g !== 'arms') { out.push(e); continue; }
      for (const g of ARMS_GOODS) if (!game.embargoes.some(x => x.by === e.by && x.on === e.on && x.g === g && x.dir === e.dir)) out.push(Object.assign({}, e, { g, v0: +((e.v0 || 0) / ARMS_GOODS.length).toPrecision(4) }));
    }
    game.embargoes = out;
  }
  // A trust in the arms trade (firms.js) sells what its works now make: the arms factories' rifles.
  for (const c of game.countries) for (const f of c.firms || []) if (f.trust) for (const t in f.trust) {
    if (f.trust[t].g !== 'arms') continue;
    const made = BUILDINGS[t] && BUILDINGS[t].out ? ARMS_GOODS.find(g => BUILDINGS[t].out[g]) : null;
    f.trust[t].g = made || 'smallArms';
  }
  for (const c of old) {
    if (!c.alive) continue;
    const E = c.econ, plan = arsenalPlan(c.army || 0, armsBudget(c), null);
    // The arsenal its budget kept, and the old stockpile on top, as arms of the same value in the same mix.
    E.arsenal = plan.stock;
    const held = (E.stockpile && E.stockpile.arms) || 0;
    if (E.stockpile) delete E.stockpile.arms;
    let mixV = 0;
    for (const g of ARMS_GOODS) mixV += plan.stock[g] * GOODS[g].base;
    if (held > 0 && mixV > 0) for (const g of ARMS_GOODS) E.arsenal[g] += plan.stock[g] * held * 60 / mixV;
    // Its arms factories, by the value of what a month's orders take of each good (the police's included).
    const G = E.gov || {}, want = {};
    for (const g of ARMS_GOODS) want[g] = plan.use[g] * GOODS[g].base + (G.police || 0) * ARSENAL.POLICE_SHARE * (ARSENAL.POLICE[g] || 0);
    const tot = ARMS_GOODS.reduce((s, g) => s + want[g], 0);
    if (!(tot > 0)) continue;
    const bs = [];
    for (const p of game.world.provinces) if (p.owner === c.id && p.buildings) for (const b of p.buildings) if (b.t === 'armsFactory' && b.level > 0) bs.push([p, b]);
    const levels = bs.reduce((s, x) => s + x[1].level, 0);
    // Levels for each new works, by what a level makes at base prices; at least one of each where there are three levels.
    const per = { munitionsWorks: BUILDINGS.munitionsWorks.out.ammunition * GOODS.ammunition.base, gunFoundry: BUILDINGS.gunFoundry.out.artillery * GOODS.artillery.base, armsFactory: BUILDINGS.armsFactory.out.smallArms * GOODS.smallArms.base };
    const wantLv = { munitionsWorks: want.ammunition / per.munitionsWorks, gunFoundry: want.artillery / per.gunFoundry, armsFactory: want.smallArms / per.armsFactory };
    const sumLv = wantLv.munitionsWorks + wantLv.gunFoundry + wantLv.armsFactory;
    let toM = Math.round(levels * wantLv.munitionsWorks / sumLv), toG = Math.round(levels * wantLv.gunFoundry / sumLv);
    if (levels >= 3) { toM = Math.max(1, toM); toG = Math.max(1, toG); }
    while (toM + toG > levels - (levels >= 3 ? 1 : 0)) { if (toM >= toG && toM > 0) toM--; else if (toG > 0) toG--; else break; }
    const convert = (t, n) => {
      for (const [p, b] of bs) {
        if (n <= 0) break;
        if (b.t !== 'armsFactory' || b.level <= 0) continue;
        const k = Math.min(n, b.level);
        n -= k;
        if (k === b.level) { b.t = t; continue; }
        // Part of a works: the levels taken become a works of their own in the same province, the state's and the
        // firms' levels staying with the old one as far as it still has room for them.
        const nb = Object.assign({}, b, { t, level: k });
        delete nb.own; delete nb.stateLvl; delete nb.worn; delete nb.wornS;
        // Its wear (economy.js, WEAR) is shared by levels: each works keeps no more wear than it has levels, and the
        // state's part of it no more than the state's levels (only a save that already had wear would carry any here).
        const worn = b.worn > 0 ? b.worn : 0, wornS = b.wornS > 0 ? b.wornS : 0, lv0 = b.level;
        b.level -= k;
        if (b.stateLvl > b.level) { nb.stateLvl = b.stateLvl - b.level; b.stateLvl = b.level; }
        if (worn > 0) {
          nb.worn = worn * k / lv0; b.worn = worn - nb.worn;
          const sS = Math.min(wornS, b.stateLvl || 0, b.worn), nS = Math.min(wornS - sS, nb.stateLvl || 0, nb.worn);
          b.wornS = sS > 1e-9 ? sS : undefined; nb.wornS = nS > 1e-9 ? nS : undefined;
          if (!(b.worn > 1e-9)) b.worn = undefined;
          if (!(nb.worn > 1e-9)) nb.worn = undefined;
        }
        if (b.own) {
          let over = Object.values(b.own).reduce((s, v) => s + v, 0) + (b.stateLvl || 0) - b.level;
          for (const id in b.own) { if (over <= 0) break; const x = Math.min(b.own[id], over); b.own[id] -= x; over -= x; (nb.own = nb.own || {})[id] = x; if (b.own[id] <= 0) delete b.own[id]; }
        }
        const same = p.buildings.find(x => x.t === t && (x.m || 0) === (nb.m || 0));
        if (same && same !== b) {
          same.level += k; if (nb.stateLvl) same.stateLvl = (same.stateLvl || 0) + nb.stateLvl; if (nb.own) for (const id in nb.own) (same.own = same.own || {})[id] = (same.own[id] || 0) + nb.own[id];
          if (nb.worn) same.worn = (same.worn || 0) + nb.worn;
          if (nb.wornS) same.wornS = (same.wornS || 0) + nb.wornS;
        }
        else p.buildings.push(nb);
      }
    };
    convert('munitionsWorks', toM);
    convert('gunFoundry', toG);
  }
}
