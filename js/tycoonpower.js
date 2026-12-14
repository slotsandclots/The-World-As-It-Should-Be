'use strict';
// Tycoons answer the government (ROADMAP "Tycoons and named firms", step 4).
//
// A firm's owner does not wait for the player. When a bill it hates comes before the house, it threatens
// in public (the deputies count the jobs at stake); if the bill passes anyway it carries the threat out or
// is shown to have bluffed. A tycoon who thinks the government hostile stops building (an investment
// strike: its works age while it builds and buys nothing), moves the firm's cash abroad (through the nation's foreign
// reserves, to a named haven, as capital flight does) and brings it home when the climate turns. A tycoon
// whose fortune is threatened and who thinks little of the leader pays a general: the money buys the
// officers' favour away from the leader, and a general who no longer serves strikes by the rules of any
// coup (characters.js). In the player's nation this comes as a warning, never as a surprise. Tycoons who
// gain from a regime bid (regimebid.js) pay part of it; those who fear it pay the resistance.
//
// The government can answer: honour the owner, give the firm a state contract, investigate it, arrest
// the owner, nationalize the firm with compensation or seize it outright. Each is an action with its cost
// and its wait (actions.js), for the player and the AI alike. An owner driven out with money abroad lives
// on as an exile who pays the opposition from there.
//
// Every unit is real: a firm's own cash, paid to someone's savings (officers, deputies' agents, the
// treasury's contract), or moved through the reserves to another nation and back.
//
// firm fields: strike { until, why } · abroad (cash held abroad) · haven (nation id) · bluffs · kept ·
//              plot { gen (general id), since, spent } · threat (on c.reform.threats: { firmId: month })
// game.biz.exiles: [{ name, from (nation id), haven, money, firm (name), gov (the government they fled) }]

const TYCOON_POWER = {
  THREAT_VIEW: 0.3,      // a firm threatens over a bill it opposes at least this strongly
  THREAT_CHANCE: 0.35,   // ... each month the bill is before the house, until it has
  THREAT_SWAY: 0.03,     // most the threats move a bill's support: all the firms' jobs at stake, never bluffed
  STRIKE_MONTHS: 24,     // a threat carried out: no building or buying for this long
  STRIKE_HOSTILE: -35,   // an owner this hostile to the leader may stop investing on their own
  STRIKE_Q: 0.15,        // ... with this chance a quarter
  STRIKE_SELF_MONTHS: 12,
  STRIKE_END: -15,       // a strike ends early once the owner thinks better of the leader than this
  FLIGHT_HOSTILE: -30,   // an owner this hostile moves cash abroad (a fortune-seeker from -15)
  FLIGHT_Q: 0.2,         // ... with this chance a quarter
  FLIGHT_SHARE: 0.25,    // ... this share of the firm's cash
  FLIGHT_THREAT: 0.4,    // a threat carried out sends this share abroad
  FLIGHT_RES: 0.2,       // no more than this share of the nation's reserves at once
  HOME_OP: 5,            // money abroad comes home when the owner thinks this well of the leader
  HOME_SHARE: 0.25,      // ... this share a quarter
  PLOT_HOSTILE: -30,     // an owner whose fortune is threatened and who thinks this ill of the leader ...
  PLOT_ENRAGED: -50,     // ... or one this hostile, whatever the laws
  PLOT_Q: 0.12,          // ... looks for a general with this chance a quarter
  PLOT_CASH: 0.2,        // ... and pays out this share of the firm's cash a quarter
  PLOT_SCALE: 0.0004,    // ... a quarter's payment of this share of yearly GDP buys about three quarters of PLOT_FAVOR
  PLOT_FAVOR: 5,         // most a quarter's money takes from a general's favour with the leader
  PLOT_END: -20,         // the owner stops paying once they think better of the leader than this
  BID_PAY: 0.06,         // a tycoon backing a regime bid pays this share of its cash a month ...
  BID_SHARE: 0.5,        // ... the backers together at most this share of the bid's cost
  BID_RESIST: 0.03,      // a tycoon fearing a bid pays this share of its cash a month to the resistance
  BID_SCALE: 0.002,      // ... and that money, at this share of yearly GDP, stiffens the resistance most of RESIST_MAX
  RESIST_MAX: 0.12,
  EXILE_PAY: 0.2,        // an exile spends this share of their money abroad a year on the opposition at home
  AI_Q: 0.25,
  HONOUR: 12,            // most an honour adds to an owner's opinion ...
  HONOUR_SCALE: 0.05,    // ... when what is spent on it is this share of the firm's yearly profit or more
  SEIZE_MONTHS: 3,       // administrators take this long to take over a seized firm ...
  SEIZE_FLIGHT: 0.6,     // ... while its owner moves this share of its cash abroad            // an AI government considers its firms with this chance a quarter
};

function tpStat(game, k, n) { if (!game.stats) return; game.stats[k] = (game.stats[k] || 0) + (n == null ? 1 : n); }
// Draws on the firms' stream made outside their month keep its saved state up to date.
function tpSync(game) { if (game.biz) game.biz.rs = firmRng(game).getState(); }
function firmStriking(game, f) { return !!(f.strike && game.month < f.strike.until); }
function tycoonBold(f) {
  const has = t => (f.ch.traits || []).includes(t);
  return (has('ambitious') ? 0.15 : 0) + (has('cruel') ? 0.1 : 0) + (has('stubborn') ? 0.15 : 0) + (has('cunning') ? 0.05 : 0)
    - (has('cautious') ? 0.2 : 0) - (has('honest') ? 0.05 : 0) - (f.board ? 0.15 : 0);
}

// ------------------------------------------------------------------ threats over a bill

// Each month a bill is before the house, a firm that hates it may threaten, in public, to stop investing
// and take its money abroad if it passes. Called from the firms' month (firms.js tickFirms).
function firmThreats(game, c, F, rng) {
  const R = c.reform;
  if (!R || !F.length) return;
  const T = R.threats || (R.threats = {});
  for (const f of F) {
    if (T[f.id] != null || f.board || !(f.jobs > 0)) continue;
    const v = firmLawView(c, f, R.cat, R.opt);
    if (v > -TYCOON_POWER.THREAT_VIEW || !rng.chance(clamp(TYCOON_POWER.THREAT_CHANCE + tycoonBold(f), 0.05, 0.9))) continue;
    T[f.id] = game.month;
    const law = LAW_CATS[R.cat].opts[R.opt].name;
    firmLog(game, c, f, `${f.ch.name} warns that ${f.name} will stop investing and take its money abroad if "${law}" passes (${fmtPop(f.jobs)} jobs).`, true);
    if (isPlayer(game, c)) toastPlayer(game, `${f.ch.name} of ${f.name} threatens to stop investing and move money abroad if "${law}" passes.`, 'warn');
    tpStat(game, 'firmThreats');
  }
}

// How far the threats move a bill's support: the share of the great firms' jobs whose owners have
// threatened, less where an owner has bluffed before (firms.js firmSway adds this).
function firmThreatSway(game, c, R) {
  if (!R || !R.threats) return 0;
  let all = 0, at = 0;
  for (const f of firmsOf(c)) {
    all += f.jobs || 0;
    if (R.threats[f.id] != null) at += (f.jobs || 0) / (1 + (f.bluffs || 0));
  }
  return all > 0 ? -TYCOON_POWER.THREAT_SWAY * at / all : 0;
}

// The bill has ended. A firm that threatened carries it out or is shown to have bluffed; a threat
// against a bill that failed has worked. (firms.js firmsBillEnds calls this.)
function firmThreatsEnd(game, c, R, passed) {
  if (!R || !R.threats) return;
  const rng = firmRng(game), law = LAW_CATS[R.cat] ? LAW_CATS[R.cat].opts[R.opt].name : 'the bill';
  for (const id in R.threats) {
    const f = firmsOf(c).find(x => x.id === +id);
    if (!f) continue;
    if (!passed) { firmLog(game, c, f, `${f.name}'s threat over "${law}" has worked: the bill is dead.`, false); continue; }
    const v = Math.abs(firmLawView(c, f, R.cat, R.opt));
    if (rng.chance(clamp(0.35 + 0.4 * v + tycoonBold(f), 0.1, 0.9))) {
      f.kept = (f.kept || 0) + 1;
      firmStrike(game, c, f, TYCOON_POWER.STRIKE_MONTHS, `"${law}" passed`);
      const out = firmFlight(game, c, f, TYCOON_POWER.FLIGHT_THREAT);
      firmLog(game, c, f, `${f.ch.name} keeps the threat: ${f.name} stops investing${out > 0 ? ` and moves ${fmtMoney(out / 1e6)} abroad` : ''}.`, true);
      if (isPlayer(game, c)) toastPlayer(game, `${f.name} carries out its threat: it stops investing${out > 0 ? ' and moves money abroad' : ''}.`, 'bad');
      tpStat(game, 'firmThreatsKept');
    } else {
      f.bluffs = (f.bluffs || 0) + 1;
      firmLog(game, c, f, `"${law}" passes and ${f.name} stays: ${f.ch.name}'s threat was a bluff.`, true);
      tpStat(game, 'firmBluffs');
    }
  }
  tpSync(game);
}

// ------------------------------------------------------------------ strikes, flight, coming home

function firmStrike(game, c, f, months, why) {
  const until = game.month + months;
  if (!f.strike || f.strike.until < until) f.strike = { until, why };
  tpStat(game, 'firmStrikes');
}

// Where a tycoon's money goes: the nation with the most reserves to spare that is not in trouble, as
// capital flight goes (payments.js flee), unless it already has money in one.
function firmHaven(game, c, f) {
  if (f.haven != null) { const h = game.countries[f.haven]; if (h && h.alive && h.econ && h.id !== c.id) return h; }
  let best = null, bv = -Infinity;
  for (const o of game.countries) {
    if (!o.alive || !o.econ || o.id === c.id || o.econ.attack || o.econ.fxCrisis > 0 || atWarWith(game, c.id, o.id)) continue;
    const v = (o.econ.reserves || 0) / Math.max(0.01, o.gdp);
    if (v > bv) { bv = v; best = o; }
  }
  return best;
}

// A haven that is no more: its savings went, with its land, to whoever took it (transferProvince, sim.js), and
// the money held there went the same way. It is now held in the nation that has the old haven's capital; if that
// is the firm's own nation, the money is home (out of the savings that came with the land); if no one holds
// it, the money is lost.
function firmHavenGone(game, c, f) {
  if (!(f.abroad > 0) || f.haven == null) return;
  const h = game.countries[f.haven];
  if (h && h.alive && h.econ) return;
  const cap = h && game.world && game.world.provinces[h.capital];
  const heir = cap && cap.owner >= 0 ? game.countries[cap.owner] : null;
  const was = h ? h.name : 'its haven';
  if (heir && heir.alive && heir.econ && heir.id !== c.id) {
    f.haven = heir.id;
    firmLog(game, c, f, `${was} is no more: ${f.name}'s money there is now held in ${heir.name}.`, false);
    return;
  }
  let back = 0;
  if (heir && heir.id === c.id) {
    back = Math.floor(Math.min(f.abroad, Math.max(0, c.econ.investPool || 0)));
    if (back > 0) { c.econ.investPool -= back; f.cash += back; }
  }
  const lost = f.abroad - back;
  f.abroad = 0; f.haven = null;
  firmLog(game, c, f, `${was} is no more: ${back > 0 ? `${fmtMoney(back / 1e6)} of ${f.name}'s money there comes home with its land` : `${f.name}'s money there is lost`}${back > 0 && lost >= 1 ? `, ${fmtMoney(lost / 1e6)} is lost` : ''}.`, false);
}

// The firm's cash leaves through the nation's reserves for the haven, where it joins the savings.
// Returns what left (raw money units).
function firmFlight(game, c, f, share) {
  firmHavenGone(game, c, f);
  const E = c.econ, h = firmHaven(game, c, f);
  if (!h || !(f.cash > 0) || !(E.reserves > 0)) return 0;
  const amt = Math.floor(Math.min(f.cash * share, E.reserves * TYCOON_POWER.FLIGHT_RES * 1e6));
  if (amt <= 0) return 0;
  f.cash -= amt; E.reserves -= amt / 1e6;
  h.econ.investPool += amt; h.econ.reserves += amt / 1e6;
  f.abroad = (f.abroad || 0) + amt; f.haven = h.id;
  tpStat(game, 'firmFlight', amt / firmGdpMoney(c));
  return amt;
}

// Money held abroad comes home, as far as the haven's reserves and savings allow.
function firmHome(game, c, f, share) {
  const h = f.haven != null ? game.countries[f.haven] : null;
  if (!h || !h.alive || !h.econ) { f.abroad = 0; f.haven = null; return 0; }
  const amt = Math.floor(Math.min(f.abroad * share, Math.max(0, h.econ.investPool), Math.max(0, h.econ.reserves) * 1e6 * TYCOON_POWER.FLIGHT_RES));
  if (amt <= 0) return 0;
  h.econ.investPool -= amt; h.econ.reserves -= amt / 1e6;
  c.econ.reserves += amt / 1e6; f.cash += amt;
  f.abroad -= amt;
  if (f.abroad < 1) { f.abroad = 0; f.haven = null; }
  return amt;
}

// ------------------------------------------------------------------ paying a general

// Is the owner's fortune threatened by the laws: the law of a category they care about is one they hate?
function fortuneThreatened(c, f) {
  const prefs = firmLawPrefs(f);
  for (const cat of ['economy', 'labor', 'banking']) {
    const P = prefs[cat];
    if (P && c.laws && (P.opts[c.laws[cat]] || 0) <= -0.5 && firmStake(f, cat) >= 0.3) return cat;
  }
  return null;
}

// The general a tycoon would pay: the most ambitious of those who do not love the leader.
function plotGeneral(c) {
  let best = null;
  for (const g of c.generals || []) if (g.loyalty < 70 && (g.ambition || 0) > COUP_AMBITION && (!best || g.ambition - g.loyalty > best.ambition - best.loyalty)) best = g;
  return best;
}

function firmPays(game, c, f, g, amt) {
  f.cash -= amt;
  favorsForGroup(game, c, 'military', amt / 1e6); // the officers' savings
  g.favor = (g.favor || 0) - TYCOON_POWER.PLOT_FAVOR * Math.tanh(amt / firmGdpMoney(c) / TYCOON_POWER.PLOT_SCALE);
  tpStat(game, 'firmPlotPaid', amt / firmGdpMoney(c));
}

function firmPlotQuarter(game, c, f, rng) {
  const P = f.plot;
  if (P) {
    const g = (c.generals || []).find(x => x.id === P.gen);
    if (!g) {
      // The general is gone: arrested or dead, or he took power.
      if (c.leader && c.leader.id === P.gen) {
        rememberDeed(game, f.ch, 'putInPower', c.leader, 30);
        firmLog(game, c, f, `The general ${f.ch.name} paid, ${c.leader.name}, has taken power.`, true);
        tpStat(game, 'firmCoups');
      }
      f.plot = null;
      return;
    }
    if ((f.ch.opL || 0) > TYCOON_POWER.PLOT_END || !(f.cash > 0)) { f.plot = null; return; }
    const amt = Math.floor(Math.min(f.cash * TYCOON_POWER.PLOT_CASH, firmGdpMoney(c) * TYCOON_POWER.PLOT_SCALE * 2));
    if (amt > 0) { firmPays(game, c, f, g, amt); P.spent += amt; }
    return;
  }
  const op = f.ch.opL || 0;
  if (f.board || !(f.cash > 0) || (f.ch.traits || []).includes('cautious')) return;
  const threatened = fortuneThreatened(c, f);
  if (!(op < TYCOON_POWER.PLOT_ENRAGED || (threatened && op < TYCOON_POWER.PLOT_HOSTILE))) return;
  if (!rng.chance(clamp(TYCOON_POWER.PLOT_Q + tycoonBold(f) * 0.3, 0.02, 0.3))) return;
  const g = plotGeneral(c);
  if (!g) return;
  f.plot = { gen: g.id, since: game.month, spent: 0 };
  const amt = Math.floor(Math.min(f.cash * TYCOON_POWER.PLOT_CASH, firmGdpMoney(c) * TYCOON_POWER.PLOT_SCALE * 2));
  if (amt > 0) { firmPays(game, c, f, g, amt); f.plot.spent += amt; }
  firmLog(game, c, f, `${f.ch.name} of ${f.name} is paying General ${g.name}'s officers.`, false);
  tpStat(game, 'firmPlots');
  // In the player's nation it is never a surprise: the warning comes with the first payment.
  if (isPlayer(game, c)) notify(game, 'A Tycoon Pays the Officers', `Word reaches us that ${f.ch.name}, owner of ${f.name}, is paying General ${g.name} and his officers (${fmtMoney(amt / 1e6)} so far). ${f.ch.female ? 'She' : 'He'} thinks little of our government${threatened ? ` and fears for ${f.ch.female ? 'her' : 'his'} fortune under the ${LAW_CATS[threatened].name.toLowerCase()} law` : ''}. The general's loyalty will fall while the money flows. We can court the owner, investigate the firm, arrest its owner, or deal with the general (Business page).`);
}

// ------------------------------------------------------------------ the quarter

// Each quarter, on its own judgment, each owner decides whether to stop investing, move money abroad or
// bring it home, and whether to pay a general. Then an AI government may answer its firms.
function firmAnswerQuarter(game, c, F, rng) {
  if (!F.length) return;
  for (const f of F) {
    const op = f.ch.opL || 0;
    firmHavenGone(game, c, f);
    // Strikes end when the time is up, or early when the owner thinks better of the leader.
    if (f.strike && (game.month >= f.strike.until || op > TYCOON_POWER.STRIKE_END)) {
      if (game.month < f.strike.until) firmLog(game, c, f, `${f.name} starts investing again.`, false);
      f.strike = null;
    }
    if (!f.strike && !f.board && op < TYCOON_POWER.STRIKE_HOSTILE && rng.chance(TYCOON_POWER.STRIKE_Q)) {
      firmStrike(game, c, f, TYCOON_POWER.STRIKE_SELF_MONTHS, 'a hostile government');
      firmLog(game, c, f, `${f.ch.name} will not invest another penny while ${c.leader ? c.leader.name : 'this government'} governs: ${f.name}'s works are left to age.`, true);
    }
    const flightAt = f.ch.bizGoal === 'fortune' ? TYCOON_POWER.STRIKE_END : TYCOON_POWER.FLIGHT_HOSTILE;
    if (op < flightAt && f.cash > 0 && rng.chance(TYCOON_POWER.FLIGHT_Q)) {
      const out = firmFlight(game, c, f, TYCOON_POWER.FLIGHT_SHARE);
      if (out > 0) {
        const h = game.countries[f.haven];
        firmLog(game, c, f, `${f.ch.name} moves ${fmtMoney(out / 1e6)} of ${f.name}'s money to ${h ? h.name : 'abroad'}.`, out / firmGdpMoney(c) > 0.0005);
      }
    } else if (f.abroad > 0 && op > TYCOON_POWER.HOME_OP && !firmStriking(game, f)) {
      const back = firmHome(game, c, f, TYCOON_POWER.HOME_SHARE);
      if (back > 0) firmLog(game, c, f, `${f.ch.name} brings ${fmtMoney(back / 1e6)} home.`, false);
    }
    firmPlotQuarter(game, c, f, rng);
  }
  if (!isPlayer(game, c) && rng.chance(TYCOON_POWER.AI_Q)) aiFirmAction(game, c, rng);
}

// Exiles pay the opposition at home from abroad: the most ambitious general who does not love the
// leader, or the opposition's campaign in a free state. Yearly; the money comes home through the
// reserves of the nation where it is kept.
function tickExiles(game) {
  const B = game.biz;
  if (!B || !B.exiles || !B.exiles.length) return;
  B.exiles = B.exiles.filter(x => {
    const c = game.countries[x.from], h = game.countries[x.haven];
    if (!c || !c.alive || !h || !h.alive || !(x.money > 0)) return false;
    // A new kind of government at home: the exile's quarrel is over (they keep their money abroad).
    if (c.gov !== x.gov) return false;
    const amt = Math.floor(Math.min(x.money * TYCOON_POWER.EXILE_PAY, Math.max(0, h.econ.investPool), Math.max(0, h.econ.reserves) * 1e6 * TYCOON_POWER.FLIGHT_RES));
    if (amt <= 0) return true;
    h.econ.investPool -= amt; h.econ.reserves -= amt / 1e6; c.econ.reserves += amt / 1e6;
    x.money -= amt;
    const g = plotGeneral(c);
    if (GOVS[c.gov].elections === 'free' && c.parties && c.parties.length > 1) {
      // The opposition party nearest the exile's politics; the year's money buys one campaign push.
      const P = c.parties.filter(p => p.id !== c.rulingParty && p.id !== 'state');
      const p = x.ideo ? P.slice().sort((a, b) => ideoDist(x.ideo, a) - ideoDist(x.ideo, b))[0] : P[0];
      if (p) p.boost += FIRM_POLITICS.BOOST * Math.tanh(amt / firmGdpMoney(c) / FIRM_POLITICS.DONATE_SCALE);
      c.econ.investPool += amt;
    } else if (g) {
      favorsForGroup(game, c, 'military', amt / 1e6);
      g.favor = (g.favor || 0) - TYCOON_POWER.PLOT_FAVOR * Math.tanh(amt / firmGdpMoney(c) / TYCOON_POWER.PLOT_SCALE);
      if (isPlayer(game, c)) notify(game, 'Money From an Exile', `${x.name}, once of ${x.firm}, now living in ${h.name}, is sending money to General ${g.name}'s officers (${fmtMoney(amt / 1e6)} this year).`);
    } else c.econ.investPool += amt;
    tpStat(game, 'exilePaid', amt / firmGdpMoney(c));
    return true;
  });
}

// An owner driven out: if they have money abroad, they live on there as an exile.
function tycoonExiled(game, c, f) {
  if (!(f.abroad > 0) || f.haven == null || f.board) return;
  const B = game.biz;
  (B.exiles = B.exiles || []).push({ name: f.ch.name, from: c.id, haven: f.haven, money: f.abroad, firm: f.name, gov: c.gov, ideo: f.ch.ideo ? { econ: f.ch.ideo.econ, auth: f.ch.ideo.auth } : null });
  if (B.exiles.length > 40) B.exiles.shift();
  tpStat(game, 'exiles');
}

// ------------------------------------------------------------------ a regime bid's money (regimebid.js)

// Tycoons who would gain from the new order pay part of a bid's monthly cost; those who fear it pay the
// resistance (the old order's backers and officials). Returns what the backers paid (in millions).
// With dry set, only says what the backers would pay, and nothing moves (the bid checks first whether the
// treasury can pay the rest).
function tycoonsFundBid(game, c, B, cost, dry) {
  if (typeof bidTycoons !== 'function' || !privateOwnersAllowed(c)) return 0;
  const T = bidTycoons(game, c, B.to);
  let paid = 0;
  const cap = cost * 1e6 * TYCOON_POWER.BID_SHARE;
  for (const f of T.back) {
    if (!(f.cash > 0) || paid >= cap) continue;
    const amt = Math.floor(Math.min(f.cash * perStep(TYCOON_POWER.BID_PAY), cap - paid));
    if (amt <= 0) continue;
    paid += amt;
    if (!dry) { f.cash -= amt; B.tyFor = (B.tyFor || 0) + amt; }
  }
  if (dry) return paid / 1e6;
  let against = 0;
  for (const f of T.fear) {
    if (!(f.cash > 0)) continue;
    const amt = Math.floor(f.cash * perStep(TYCOON_POWER.BID_RESIST));
    if (amt <= 0) continue;
    f.cash -= amt; against += amt;
  }
  if (against > 0) { B.tyAgainst = (B.tyAgainst || 0) + against; c.econ.investPool += against; }
  return paid / 1e6;
}

// The resistance the fearful tycoons' money has bought (bidResistance adds it).
function tycoonBidResistance(c, B) {
  if (!B || !(B.tyAgainst > 0)) return 0;
  return TYCOON_POWER.RESIST_MAX * Math.tanh(B.tyAgainst / firmGdpMoney(c) / TYCOON_POWER.BID_SCALE);
}

// ------------------------------------------------------------------ what the government can do to a firm

// The firm's works pass to the state: its levels become the state's (the profit now reaches the treasury).
function firmToState(game, c, f) {
  for (const p of provsOfNation(game, c)) for (const b of p.buildings) if (b.own && b.own[f.id]) {
    b.stateLvl = Math.min(b.level, (b.stateLvl || 0) + b.own[f.id]);
    delete b.own[f.id];
    if (!Object.keys(b.own).length) delete b.own;
  }
  for (const b of c.barons || []) if (b.firm === f.id) delete b.firm;
  // Its works under construction are the state's when they open.
  for (const pr of c.econ.projects || []) if (pr.firm === f.id) { delete pr.firm; pr.funder = 'state'; }
  f.gone = true;
  c.firms = c.firms.filter(x => x !== f);
}

// Every other owner remembers what was done to one of them.
function firmsRemember(game, c, kind, v, except) {
  for (const x of firmsOf(c)) if (x !== except && c.leader) rememberDeed(game, x.ch, kind, c.leader, v);
}

function firmTarget(game, c, id) { return firmsOf(c).find(f => f.id === +id) || null; }
const policeFor = c => c.laws && (c.laws.policing === 'secret' || c.laws.policing === 'gendarmerie');

const FIRM_ACTIONS = registerActionTable('firm', {
  honour: {
    name: 'Honour the owner', money: 0.0001, wait: 12, targetKey: f => f.id,
    desc: (game, c, f) => `A medal, a dinner at the palace, a word in public. ${f.ch.name} thinks better of us, by how much was spent against what ${f.name} earns (once a year).`,
    check: (game, c, f) => f.board ? 'A board has no one to honour.' : null,
    run: (game, c, f) => {
      // The caterers, tailors and engravers are paid; what it means to the owner depends on what was spent
      // against what they earn: a banquet that flatters a workshop owner is nothing to a steel king.
      const spent = spendInCapital(game, c, 0.0001, ['workers', 'clerks']) * 1e6;
      const v = Math.round(TYCOON_POWER.HONOUR * Math.tanh(spent / Math.max(1, TYCOON_POWER.HONOUR_SCALE * Math.max(0, f.profitY || 0))));
      if (v > 0) rememberDeed(game, f.ch, 'honoured', c.leader, v);
      return `${f.ch.name} is honoured${v >= 6 ? ' and flattered' : v > 0 ? ', and politely grateful' : ', and unimpressed'}.`;
    },
    ai: (game, c, f) => ((f.ch.opL || 0) < -20 ? 1 : 0) * (GOVS[c.gov].base.business ? 1.5 : 0.6),
  },
  contract: {
    name: 'Give it a state contract', money: 0.001, wait: 24, targetKey: f => f.id,
    desc: (game, c, f) => `The state buys from ${f.name}: the money goes to the firm's cash. Its owner remembers it.`,
    run: (game, c, f) => {
      const amt = Math.round(0.001 * firmGdpMoney(c));
      f.cash = (f.cash || 0) + amt;
      rememberDeed(game, f.ch, 'contract', c.leader, 15);
      if (GOVS[c.gov].elections !== 'free') c.corruption = clamp((c.corruption || 0) + 0.5, 0, 100);
      return `${f.name} wins a state contract worth ${fmtMoney(amt / 1e6)}.`;
    },
    ai: (game, c, f) => (firmStriking(game, f) || f.plot ? 0.8 : 0) * (GOVS[c.gov].base.business ? 1.5 : 0.5) * (c.treasury > 0 ? 1 : 0.2),
  },
  investigate: {
    name: 'Investigate the firm', money: 0.0003, wait: 24, targetKey: f => f.id,
    desc: (game, c, f) => `The police and the tax inspectors go through ${f.name}'s books. They find what there is to find: money paid to officers, money sent abroad. Its owner resents it.`,
    run: (game, c, f) => {
      spendInCapital(game, c, 0.0003, ['officials']); // the inspectors' and detectives' pay
      rememberDeed(game, f.ch, 'investigated', c.leader, -12);
      const found = [];
      if (f.plot) {
        const g = (c.generals || []).find(x => x.id === f.plot.gen);
        found.push(`payments to ${g ? 'General ' + g.name : 'the officers'} (${fmtMoney(f.plot.spent / 1e6)})`);
        f.plot = null;
      }
      if (f.abroad > 0) found.push(`${fmtMoney(f.abroad / 1e6)} held abroad`);
      // A secret it keeps (step 6) comes out: the bribes, the rescue paid out, the owner's skimming.
      if (firmSecret(f) > 0) { const kind = SCANDAL_KINDS[f.bailPaid >= (f.bribes || 0) && f.bailPaid >= (f.skimmed || 0) ? 'bailout' : (f.bribes || 0) >= (f.skimmed || 0) ? 'bribes' : 'fraud']; if (exposeScandal(game, c, f, null, 'investigation')) found.push(kind); }
      return found.length ? `The investigation finds ${found.join(' and ')}. The payments stop.` : 'The investigation finds nothing.';
    },
    ai: (game, c, f) => (f.plot ? 1.2 : 0) * (policeFor(c) ? 1 : 0.5),
  },
  arrest: {
    name: 'Arrest the owner', wait: 24, targetKey: f => f.id,
    desc: (game, c, f) => `${f.ch.name} is taken from the office. A board takes over ${f.name}. Every other owner takes note; a free state's legitimacy suffers.`,
    check: (game, c, f) => f.board ? 'A board runs it: there is no owner to arrest.' : !policeFor(c) && GOVS[c.gov].elections === 'free' && !scandalCase(game, f) ? 'A civilian police answers to the courts: there is no case.' : null,
    run: (game, c, f) => {
      const old = f.ch;
      // What the owner had moved abroad is theirs, and leaves with them: the board cannot bring it home.
      tycoonExiled(game, c, f);
      f.abroad = 0; f.haven = null;
      f.plot = null; f.strike = null;
      f.ch = makeTycoon(game, c, { board: true, char: { traits: ['cautious'], ageRange: [48, 64] } });
      f.board = true;
      firmsRemember(game, c, 'ownerArrested', -10, f);
      c.factions.business = clamp(c.factions.business - 4, 0, 100);
      if (GOVS[c.gov].elections === 'free') adjust(c, { legitimacy: -4 });
      tpSync(game);
      firmLog(game, c, f, `${old.name} is arrested. A board takes ${f.name}, chaired by ${f.ch.name}.`, true);
      tpStat(game, 'ownersArrested');
      return `${old.name} is under arrest.`;
    },
    // A scandal (step 6) gives any government a case, and an owner caught is a cheap one to arrest.
    ai: (game, c, f) => ((f.plot ? 1 : 0) * (policeFor(c) ? 1.5 : 0) * (c.ideo.auth > 0.2 ? 1.5 : 0.5)) + (scandalCase(game, f) ? 0.15 : 0),
  },
  nationalize: {
    name: 'Nationalize with compensation', wait: 24,
    // The price is in the firms' own (real) money; the treasury pays it at the price level.
    money: (c, f) => firmPrice(c, f) * ((c.econ && c.econ.pl) || 1) / firmGdpMoney(c),
    desc: (game, c, f) => `The state buys ${f.name} at its price (${fmtMoney(firmPrice(c, f) * ((c.econ && c.econ.pl) || 1) / 1e6)}): its works become the state's, its profit the treasury's. Its owner is paid, into the savings of the owning class. Every other owner fears for their own.`,
    check: (game, c, f) => !privateOwnersAllowed(c) ? 'hidden' : f.seizure ? 'It is being seized.' : null,
    run: (game, c, f) => {
      // The treasury has paid the price (its profit capitalized, less its debts, plus its cash) to the
      // owner, whose fortune becomes savings; the firm's cash comes to the treasury, and the treasury pays
      // off its loans, so its banks are made whole.
      const price = firmPrice(c, f);
      c.econ.investPool += price + Math.max(0, f.debt || 0);
      c.treasury += (Math.max(0, f.cash || 0) - Math.max(0, f.debt || 0)) / 1e6 * ((c.econ && c.econ.pl) || 1);
      firmToState(game, c, f);
      firmsRemember(game, c, 'rivalNationalized', -10, f);
      c.factions.business = clamp(c.factions.business - 5, 0, 100);
      logNews(game, `${c.name} nationalizes ${f.name}, paying ${f.ch.name} ${fmtMoney(price * ((c.econ && c.econ.pl) || 1) / 1e6)}.`, 'econ', [c.id]);
      tpStat(game, 'firmsNationalized');
      return `${f.name} belongs to the state.`;
    },
    ai: (game, c, f) => (c.ideo.econ < -0.4 && (f.plot || firmStriking(game, f)) ? 0.6 : 0) * (c.treasury > 0 ? 1 : 0),
  },
  seize: {
    // Not a stroke of the pen (14p, "Power has to be carried out"): administrators are sent in and take
    // over the works over three months, and the owner, warned, gets what they can out of the country first.
    name: 'Seize it without payment', wait: 36, money: 0.0005,
    desc: (game, c, f) => `Administrators take over ${f.name} and the state pays nothing. It takes ${TYCOON_POWER.SEIZE_MONTHS} months (their pay is the cost), and ${f.ch.name} will get what they can abroad in the meantime. The owner is ruined or lives on in exile with what they moved out; every other owner's confidence falls and their money looks abroad. Business turns against us; a free state's legitimacy suffers.`,
    check: (game, c, f) => !privateOwnersAllowed(c) ? 'hidden' : f.seizure ? 'The administrators are already taking it over.' : null,
    run: (game, c, f) => {
      spendInCapital(game, c, 0.0005, ['officials']); // the administrators' pay
      f.seizure = { at: game.month + TYCOON_POWER.SEIZE_MONTHS, by: c.leader ? c.leader.id : null };
      f.plot = null;
      firmStrike(game, c, f, TYCOON_POWER.SEIZE_MONTHS + 1, 'the seizure');
      // Warned, the owner moves what they can abroad; the other owners take note at once.
      const out = firmFlight(game, c, f, TYCOON_POWER.SEIZE_FLIGHT);
      firmsRemember(game, c, 'rivalSeized', -25, f);
      logNews(game, `${c.name} sends administrators to take over ${f.name} from ${f.ch.name} without payment${out > 0 ? `; ${fmtMoney(out / 1e6)} of its money leaves the country first` : ''}.`, 'econ', [c.id]);
      return `Administrators move in on ${f.name}; the works will be the state's in ${TYCOON_POWER.SEIZE_MONTHS} months.${out > 0 ? ` ${f.ch.name} has moved ${fmtMoney(out / 1e6)} abroad.` : ''}`;
    },
    ai: (game, c, f) => (c.ideo.econ < -0.5 && c.ideo.auth > 0.3 && f.plot ? 0.8 : 0),
  },
  // Step 5 (trusts): the antitrust suit. Not a stroke of the pen: the state's lawyers file it, the firm's
  // lawyers drag it out as long as its cash pays them, and a year or two later the court breaks the firm up.
  breakup: {
    name: 'Sue to break up its trust', money: 0.0004, wait: 36, targetKey: f => f.id,
    desc: (game, c, f) => `The state takes ${f.name} to court under the antitrust law. The suit takes a year, and up to a year more while ${f.name}'s lawyers are paid to drag it out; meanwhile it sets its idle works going again. Then the court splits it into smaller firms under ${f.board ? 'its managers' : `${f.ch.name}'s heirs and managers`}. ${f.ch.name} will not forgive it, and every other owner takes note.`,
    check: (game, c, f) => !firmHasTrust(f) ? 'hidden'
      : competitionLaw(c) === 'cartels' ? 'The syndicates stand by law: no court can break one up.'
      : competitionLaw(c) !== 'antitrust' ? 'Free combination is the law: the courts will hear no suit against a trust. Pass an antitrust law first.'
      : f.suit ? 'The suit is before the courts.' : f.seizure ? 'It is being seized.' : !privateOwnersAllowed(c) ? 'hidden' : null,
    run: (game, c, f) => {
      spendInCapital(game, c, 0.0004, ['officials', 'clerks']); // the state's lawyers and the court's clerks
      const delay = Math.round(TRUST.SUIT_DELAY * Math.tanh(Math.max(0, f.cash || 0) / firmGdpMoney(c) / TRUST.SUIT_SCALE));
      f.suit = { at: game.month + TRUST.SUIT_MONTHS + delay, since: game.month, fees: 0 };
      rememberDeed(game, f.ch, 'sued', c.leader, -15);
      firmsRemember(game, c, 'rivalSued', -5, f);
      c.factions.business = clamp(c.factions.business - 3, 0, 100);
      logNews(game, `${c.name} takes ${f.name} to court to break up its trust.`, 'econ', [c.id]);
      tpStat(game, 'trustSuits');
      return `The suit against ${f.name} is filed. The court will rule by ${gameDate(game, f.suit.at)}.`;
    },
    ai: (game, c, f) => (trustHolding(f) > 0.02 ? 1 : 0.25) * (GOVS[c.gov].elections === 'free' ? 1.2 : c.ideo.econ < 0 ? 1 : 0.4) * (GOVS[c.gov].base.business ? 0.5 : 1),
  },
  // Under state cartels the state sits on each syndicate's board: it can overrule the quota.
  fullOutput: {
    name: 'Order its syndicate to full output', wait: 24, targetKey: f => f.id,
    desc: (game, c, f) => `The state's delegate on the board overrules the quota: for ${TRUST.ORDER_MONTHS} months the syndicate's works are set going again, a tenth of them a quarter, and their hands taken back on. ${f.ch.name} resents being overruled in ${f.ch.female ? 'her' : 'his'} own boardroom.`,
    check: (game, c, f) => !firmSyndicate(f) || competitionLaw(c) !== 'cartels' ? 'hidden' : f.seizure ? 'It is being seized.' : null,
    run: (game, c, f) => {
      for (const t in f.trust) if (f.trust[t].syn) f.trust[t].full = game.month + TRUST.ORDER_MONTHS;
      rememberDeed(game, f.ch, 'overruled', c.leader, -8);
      tpStat(game, 'trustOrders');
      return `${f.name}'s syndicate is ordered to full output until ${gameDate(game, game.month + TRUST.ORDER_MONTHS)}.`;
    },
    ai: (game, c, f) => (trustHolding(f) > 0.05 ? 1 : 0) * ((c.econ.trustCost || 0) > TRUST.PULL_AT / 2 || c.unrest > 40 ? 1.5 : 0.15) * (GOVS[c.gov].base.business ? 0.6 : 1.2),
  },
});

// The largest share of its works a firm's trusts leave idle, and whether it heads a syndicate.
function trustHolding(f) { let h = 0; if (f.trust) for (const t in f.trust) h = Math.max(h, f.trust[t].hold || 0); return h; }
function firmSyndicate(f) { if (f.trust) for (const t in f.trust) if (f.trust[t].syn) return true; return false; }

// Suits before the courts (monthly, from the firms' month): the firm pays its lawyers; a suit lapses when
// the law it stood on is repealed, or when the firm no longer controls a trade; when the court rules, the
// firm is broken up.
function firmSuits(game, c) {
  for (const f of firmsOf(c).slice()) {
    if (!f.suit) continue;
    if (f.cash > 0) {
      const fee = Math.floor(f.cash * perStep(TRUST.SUIT_FEES));
      if (fee > 0) { f.cash -= fee; c.econ.investPool += fee; f.suit.fees += fee; } // the lawyers' savings
    }
    if (competitionLaw(c) !== 'antitrust') {
      f.suit = null;
      firmLog(game, c, f, `The suit against ${f.name} lapses: the law it stood on is repealed.`, true);
    } else if (!firmHasTrust(f) || !privateOwnersAllowed(c)) {
      f.suit = null;
      firmLog(game, c, f, `The suit against ${f.name} is dismissed: it no longer controls its trade.`, true);
    } else if (game.month >= f.suit.at) breakUpFirm(game, c, f);
  }
}

// The court's ruling: the works of each trade the firm controlled are divided among two or three firms,
// the old one and new ones under the owner's heir and its managers, each with its part of the cash and the
// debts. Nothing is made or lost: the same works, the same money, under more names.
function breakUpFirm(game, c, f) {
  const rng = firmRng(game), B = game.biz, old = f.ch, made = [];
  const total = Math.max(1, f.levels || 0);
  for (const t of Object.keys(f.trust || {})) {
    const T = f.trust[t];
    const works = [];
    for (const p of provsOfNation(game, c)) for (const b of p.buildings) if (b.t === t && b.own && b.own[f.id]) works.push({ p, b, n: b.own[f.id] });
    const all = works.reduce((s, w) => s + w.n, 0);
    const n = Math.min(all, clamp(Math.ceil((T.sh || TRUST.SHARE) / TRUST.SPLIT_SHARE), 2, 3));
    delete f.trust[t];
    if (n < 2) continue;
    // Each successor gets works near each other where it can: whole buildings, largest first, to whoever has least.
    const parts = [];
    for (let i = 0; i < n; i++) parts.push({ lv: 0, works: [] });
    works.sort((a, b) => b.n - a.n || a.p.id - b.p.id);
    if (works.length >= n) for (const w of works) { const to = parts.reduce((m, x) => x.lv < m.lv ? x : m, parts[0]); to.lv += w.n; to.works.push({ p: w.p, b: w.b, n: w.n }); }
    else for (const w of works) for (let i = 0, left = w.n; i < n && left > 0; i++) { const k = Math.ceil(left / (n - i)); parts[i].lv += k; parts[i].works.push({ p: w.p, b: w.b, n: k }); left -= k; }
    const taken = new Set(firmsOf(c).map(x => x.name));
    for (let i = 1; i < n; i++) {
      const P = parts[i];
      if (!(P.lv > 0)) continue;
      // The first new firm goes to the owner's heir where there is a family, the rest to the firm's managers.
      const heir = i === 1 && !f.board;
      const ch = heir ? makeTycoon(game, c, { char: { surname: old.last, ageRange: [24, 46] } }) : makeTycoon(game, c, { board: true, char: { traits: ['cautious'], ageRange: [48, 64] } });
      const seat = P.works[0].p, share = P.lv / total;
      const nu = {
        id: B.next++, name: firmName(rng, c, game, ch, t, seat.id, taken), founded: game.month, seat: seat.id,
        sector: BUILDINGS[t].kind, core: t, color: firmColorFor(c, rng), ch,
        profit: 0, profitY: Math.round((f.profitY || 0) * share), jobs: 0, levels: P.lv, hist: [],
        cash: Math.round(Math.max(0, f.cash || 0) * share), debt: Math.round(Math.max(0, f.debt || 0) * share), distress: 0,
      };
      if (!heir) nu.board = true;
      taken.add(nu.name);
      f.cash -= nu.cash; f.debt -= nu.debt; f.profitY = Math.round((f.profitY || 0) - nu.profitY);
      for (const w of P.works) {
        w.b.own[f.id] -= w.n;
        if (!(w.b.own[f.id] > 0)) delete w.b.own[f.id];
        w.b.own[nu.id] = (w.b.own[nu.id] || 0) + w.n;
      }
      f.levels = Math.max(0, (f.levels || 0) - P.lv);
      c.firms.push(nu);
      made.push(nu);
      firmLog(game, c, nu, `${nu.name} is made out of ${f.name}'s works by order of the court, under ${ch.name}.`, false);
    }
  }
  if (!firmHasTrust(f)) delete f.trust;
  f.suit = null;
  if (!made.length) { firmLog(game, c, f, `The court rules against ${f.name}, but there is too little of it to divide.`, true); tpSync(game); return; }
  if (c.leader) rememberDeed(game, old, 'brokenUp', c.leader, -30);
  firmsRemember(game, c, 'rivalBrokenUp', -8, f);
  c.factions.business = clamp(c.factions.business - 5, 0, 100);
  firmAccounts(game, c, true);
  tpSync(game);
  firmLog(game, c, f, `The court breaks up ${f.name}: ${made.map(x => x.name).join(' and ')} ${made.length > 1 ? 'are' : 'is'} made out of its works.`, true);
  if (isPlayer(game, c)) toastPlayer(game, `The court breaks up ${f.name} into ${made.length + 1} firms.`, 'info');
  tpStat(game, 'trustsBroken');
}

// A seizure under way ends: the works, and what cash is left, are the state's; its banks lose what it
// owed; the owner is ruined, or an exile if they got money out. (Monthly, from the firms' month.)
function firmSeizures(game, c) {
  for (const f of firmsOf(c).slice()) {
    if (!f.seizure || game.month < f.seizure.at) continue;
    if (!privateOwnersAllowed(c)) { f.seizure = null; continue; }
    tycoonExiled(game, c, f);
    if (f.cash > 0) c.treasury += f.cash / 1e6 * ((c.econ && c.econ.pl) || 1);
    firmToState(game, c, f);
    c.factions.business = clamp(c.factions.business - 12, 0, 100);
    if (GOVS[c.gov].elections === 'free') adjust(c, { legitimacy: -8 });
    logNews(game, `${c.name}: ${f.name} now belongs to the state; ${f.ch.name} ${f.abroad > 0 ? 'lives on abroad' : 'is ruined'}.`, 'econ', [c.id]);
    if (isPlayer(game, c)) toastPlayer(game, `${f.name} is the state's.`, 'info');
    tpStat(game, 'firmsSeized');
  }
}

// The player's command (commands.js): an action on one of their nation's firms.
function firmAction(game, id, firmId) {
  const c = game.countries[game.player];
  const f = c && firmTarget(game, c, firmId);
  if (!f) return { ok: false, msg: 'No such firm.' };
  return performAction(game, c, 'firm', id, f);
}

// An AI government answers its firms by its politics: courts the hostile, deals with the plotters.
function aiFirmAction(game, c, rng) {
  const cand = [];
  for (const f of firmsOf(c)) for (const a of actionEntries(FIRM_ACTIONS)) {
    const w = aiActionWeight(game, c, a, f);
    if (w > 0) cand.push({ a, f, w });
  }
  if (!cand.length) return;
  const pick = rng.weighted(cand, x => x.w);
  const r = performAction(game, c, 'firm', pick.a.id, pick.f);
  if (r.ok) tpStat(game, 'aiFirmActions');
}

// ------------------------------------------------------------------ for the interface (read-only)

// What a firm is doing against (or for) the government, as lines for its card.
function firmStanceLines(game, c, f, own) {
  const out = [];
  const R = c.reform;
  if (R && R.threats && R.threats[f.id] != null) out.push({ cls: 'bad', text: `Threatens to stop investing and move money abroad if "${LAW_CATS[R.cat].opts[R.opt].name}" passes${f.bluffs ? ` (it has bluffed ${f.bluffs} time${f.bluffs === 1 ? '' : 's'} before)` : ''}` });
  if (f.suit) out.push({ cls: 'warn', text: `Before the courts under the antitrust law: the ruling is due by ${gameDate(game, f.suit.at)}${f.suit.fees > 0 ? ` (its lawyers have cost it ${fmtMoney(f.suit.fees / 1e6)})` : ''}` });
  if (f.seizure) out.push({ cls: 'bad', text: `Being seized: the state's administrators take it over by ${gameDate(game, f.seizure.at)}` });
  if (firmStriking(game, f)) out.push({ cls: 'bad', text: `On an investment strike over ${f.strike.why}: builds and buys nothing until ${gameDate(game, f.strike.until)}` });
  if (f.abroad > 0) { const h = game.countries[f.haven]; out.push({ cls: 'warn', text: `${fmtMoney(f.abroad / 1e6)} moved abroad${h ? ' to ' + h.name : ''}` }); }
  if (f.plot && own) { const g = (c.generals || []).find(x => x.id === f.plot.gen); out.push({ cls: 'bad', text: `Paying ${g ? 'General ' + g.name + "'s" : 'the'} officers (${fmtMoney(f.plot.spent / 1e6)} so far)` }); }
  if (f.kept) out.push({ cls: 'muted', text: `Has carried out ${f.kept} threat${f.kept === 1 ? '' : 's'}` });
  // Failure, rescue and scandal (step 6).
  if (f.rescue) out.push({ cls: 'bad', text: `Cannot pay its banks: the government must decide by ${gameDate(game, f.rescue.until)} whether to save it, or it fails` });
  if (f.bailout) out.push({ cls: 'warn', text: `Bailed out in ${gameDate(game, f.bailout.m)} for ${fmtMoney(f.bailout.cost / 1e6)}; the state took ${f.bailout.stake} of its works` });
  if (f.scandal) out.push({ cls: scandalCase(game, f) ? 'bad' : 'muted', text: `Scandal in ${gameDate(game, f.scandal.m)}: ${SCANDAL_KINDS[f.scandal.kind]} (${fmtMoney(f.scandal.amount / 1e6)}), fined ${fmtMoney(f.scandal.fine / 1e6)}${scandalCase(game, f) ? '; the courts have a case against its owner' : ''}` });
  if (f.noCredit > game.month) out.push({ cls: 'warn', text: `Its banks lend it nothing until ${gameDate(game, f.noCredit)}` });
  if (f.closedLv) out.push({ cls: 'muted', text: `Has closed ${f.closedLv} of its works in slumps` });
  return out;
}

// ------------------------------------------------------------------ scandals (step 6)

// A scandal is a secret that really happened coming out: bribes a firm paid officials where no free
// parliament decides (firmLobby), money paid out to its owners in the years after the taxpayers rescued
// it (firmMonthMoney), or what a corrupt owner quietly took out of the firm in a boom (below: the firm's
// cash becomes their savings). Each quarter a secret may come out, the more readily the larger it is
// against what the firm earns, under a free press with papers the firm does not own, and in a slump or
// when the firm is in trouble (busts bring frauds out); an investigation finds it at once. When it comes
// out: the courts fine the firm what it hid (out of its cash, to the treasury), its banks lend it nothing
// for two years, the courts have a case against its owner (an arrest is possible even under a civilian
// police), and the politics land where the money went: the party it paid loses ground, a regime whose
// officials took the bribes loses legitimacy, and workers resent a rescue paid out to the owners.
const SCANDAL = {
  SKIM: 0.02,       // a corrupt owner in a boom quietly takes this share of the firm's cash a quarter
  BASE: 0.0015,     // a quarter's chance a secret as large as a year's profit comes out without a press ...
  PRESS: 0.012,     // ... plus this under a free press whose independent papers reach half the readers
  MIN: 0.02,        // a secret smaller than this share of the firm's yearly profit is nobody's story ...
  MIN_GDP: 0.00002, // ... nor one smaller than this share of the nation's yearly output
  BUST: 2,          // a slump, a banking crisis or the firm's own distress multiplies it by this
  MAX_Q: 0.5,
  FINE: 1,          // the fine: this much of what it hid, as far as its cash goes
  NO_CREDIT: 24,    // months its banks lend it nothing
  CASE: 24,         // months a scandal gives the courts a case against its owner
  FULL: 0.001,      // a secret of this share of yearly GDP is a full-sized scandal for politics
  PARTY: 0.1,       // the boost the party it paid loses, at full size
  LEGIT: 4,         // legitimacy lost where officials took the bribes, at full size
  WORKERS: 3,       // workers' loyalty lost over a rescue paid out to the owners, at full size
};
const SCANDAL_KINDS = { bribes: 'bribes paid to officials', bailout: 'paying its owners out of a rescue', fraud: 'an owner taking money out of the firm' };

function firmSecret(f) { return (f.bribes || 0) + (f.bailPaid || 0) + (f.skimmed || 0); }
// The courts have a case against the owner for a while after a scandal.
function scandalCase(game, f) { return !!(f && f.scandal && game.month - f.scandal.m < SCANDAL.CASE); }

function firmScandalQuarter(game, c, F, rng) {
  const E = c.econ, press = typeof pressStrength === 'function' ? pressStrength(c) : 0;
  const boom = (E.gap || 0) > 0.02, bust = (E.gap || 0) < -0.03 || E.bankCrisis > 0;
  for (const f of F) {
    if (f.gone || f.seizure) continue;
    if (boom && !f.board && (f.ch.traits || []).includes('corrupt') && f.cash > 0) {
      const k = Math.round(f.cash * SCANDAL.SKIM);
      f.cash -= k; E.investPool += k; f.skimmed = (f.skimmed || 0) + k;
    }
    const S = firmSecret(f), P = Math.max(1, Math.abs(f.profitY || 0));
    if (!(S > 0) || S < SCANDAL.MIN * P || S < SCANDAL.MIN_GDP * firmGdpMoney(c)) continue;
    const size = Math.min(1, S / P);
    const papers = (c.barons || []).filter(b => b.firm !== f.id).sort((a, b) => b.reach - a.reach);
    const reach = papers.reduce((s, b) => s + b.reach, 0);
    const p = (SCANDAL.BASE + SCANDAL.PRESS * press * Math.min(1, reach * 2)) * size * (bust || f.distress > 0 ? SCANDAL.BUST : 1);
    if (rng.chance(Math.min(SCANDAL.MAX_Q, p))) exposeScandal(game, c, f, press > 0 ? papers[0] || null : null);
  }
}

// The secret comes out. by: 'investigation' when the state's own inspectors found it.
function exposeScandal(game, c, f, paper, by) {
  const S = firmSecret(f);
  if (!(S > 0)) return null;
  const Y = firmGdpMoney(c), free = GOVS[c.gov].elections === 'free';
  const kind = f.bailPaid >= (f.bribes || 0) && f.bailPaid >= (f.skimmed || 0) ? 'bailout' : (f.bribes || 0) >= (f.skimmed || 0) ? 'bribes' : 'fraud';
  const fine = Math.round(Math.min(Math.max(0, f.cash || 0), S * SCANDAL.FINE));
  if (fine > 0) { f.cash -= fine; adjustTreasury(game, c, fine / 1e6 * ((c.econ && c.econ.pl) || 1)); } // firm cash is real money
  f.noCredit = game.month + SCANDAL.NO_CREDIT;
  f.scandal = { m: game.month, kind, amount: S, fine };
  f.bribes = 0; f.bailPaid = 0; f.skimmed = 0;
  const w = Math.min(1, S / Y / SCANDAL.FULL);
  if (kind === 'bribes' && !free) adjust(c, { legitimacy: -SCANDAL.LEGIT * w });
  if (kind === 'bailout') adjust(c, { workers: -SCANDAL.WORKERS * w });
  let party = null;
  if (free && f.party) { party = (c.parties || []).find(x => x.id === f.party) || null; if (party) party.boost -= SCANDAL.PARTY * w; }
  tpStat(game, 'scandals');
  tpStat(game, 'scandal_' + kind);
  const money = fmtMoney(S / 1e6);
  const what = kind === 'bailout' ? `paid its owners ${money} out of a firm the taxpayers rescued`
    : kind === 'bribes' ? `paid officials ${money} in bribes`
    : `was quietly milked of ${money} by ${f.ch.name}`;
  const who = by === 'investigation' ? 'The state\'s inspectors find' : paper ? `${paper.paper} reveals` : 'The courts find';
  const text = `Scandal in ${c.name}: ${who} that ${f.name} ${what}. It is fined ${fmtMoney(fine / 1e6)} and its banks will lend it nothing for two years${party ? `; the ${party.name}, which it paid, is tarnished` : ''}.`;
  logNews(game, text, 'econ', [c.id]);
  firmLog(game, c, f, `Scandal: ${f.name} ${what}; fined ${fmtMoney(fine / 1e6)}.`, false);
  if (isPlayer(game, c)) toastPlayer(game, `${f.name} is caught: it ${what}. The courts have a case against ${f.ch.name} if we want an arrest.`, 'bad');
  return text;
}
