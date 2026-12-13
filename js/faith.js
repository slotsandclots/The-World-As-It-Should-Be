'use strict';
// The church as an institution and the schools (ROADMAP 14m step 2, part 2, with "Faith as an institution"
// step 1). DOM-free: listed in SIM_FILES.
//
// Each nation's church (the church of its majority faith) has money of its own: tithes out of its believers'
// income, set by the church law (a church tax the state collects under a state church, what the devout give
// under freedom of worship, less again in a secular state), and, where the church runs the nation's schools,
// the state's grant for each child it teaches. It spends that money on its priests' stipends, on its teachers
// (clergy and the lay clerks it hires) and on its schoolrooms.
//
// Literacy comes from schoolrooms that exist. Every province has seats in schoolrooms run by the state, by the
// church and by private schools (p.sch = { s, c, v }). A seat is taught only if someone pays its teacher, at a
// clerk's going wage (a teacher takes SCHOOLS.PUPILS children), and its upkeep; new rooms are paid for and go up
// over years; rooms nobody pays for stand empty and fall out of use. The state's schools are paid from the
// education budget, the church's from its tithes and grants, private schools from the fees of the families
// whose children they teach. The children taught, out of the children of school age, set how far each
// province's literacy can rise (under the schooling law's ceiling), and it rises as schooled children grow up.
//
// Who the schools take: private schools the children of the well-off, the church's schools the children of its
// own faith (a state church that hounds other faiths has schools to keep them out of), the state's schools
// everyone left. Poor families who cannot feed their children keep them at work.
//
// Secularizing is a fight over real things: under a secular state with state schools, the state takes the
// church's schoolrooms over a couple of years; moving schools out of the church's charge ends its grants, so it
// keeps only the rooms its own money can staff. The clergy's loyalty reads the church's purse and its share of
// the schools, and the religious movement grows when they are taken (sim.js, movements.js).
//
// All of it is the same for every nation: the AI's church and schools run by the same rules as the player's.
//
// c.church = { cash, tithe, aid, grant, stip, teach, build, inc, incAvg, share, shareAvg, own, hurt }
// c.econ.school = { kids, taught, q, st, ch, pv, posts, ... } (the month's summary, for the screens)
// The money paid out (read by economy.js when it pays wages): E.school.pay = { budget, clerks, clergy, site }

const CHURCH = {
  // The share of believers' income that reaches the church, by the church law.
  TITHE: { state: 0.035, tolerant: 0.02, secular: 0.012 },
  SCHOOL_SHARE: 0.25,   // of its tithes, what the church puts into its own schools
  RESERVE: 6,           // months of spending it keeps in hand
  CLERGY_TEACH: 0.6,    // of the church's teachers, the share who are clergy; the rest are lay clerks it hires
  PURSE_MONTHS: 60,     // the clergy judge the church's income against what it had over about five years
  LOY_PURSE: 12,        // loyalty points for the church's income doubling (or halving) against that
  // The clergy's loyalty rises as the church's share of the nation's pupils runs above SCHOOLS_NORM, up to
  // LOY_SCHOOLS where it teaches SCHOOLS_FULL of them. The intelligentsia hold it against a government that hands
  // the state's schools to the clergy (INTEL_SCHOOLS); what the church built and pays for itself does not anger
  // them. (Tried: the intelligentsia's loyalty falling with the church's share of the pupils; regime changes rose
  // by 2.5 standard errors over 24 worlds, where the church already teaches a large share in many nations.)
  LOY_SCHOOLS: 10, SCHOOLS_NORM: 0.3, SCHOOLS_FULL: 0.9, INTEL_SCHOOLS: 6,
};

const SCHOOLS = {
  KIDS: 0.19, KIDS_DEV: 0.45, // children of school age per head: eight years of births, fewer where births fall
  PUPILS: 35,           // children a teacher teaches (more with Mass Literacy: techSum 'pupils')
  UPKEEP: 0.15,         // a schoolroom's fuel, books and caretaker, as a share of its teacher's pay
  BUILD_MONTHS: 12,     // a new seat costs a year of its running cost: the room, the desks, the schoolhouse
  BUILD_GAP: 1 / 60,    // at most this share of the seats missing goes up in a month (a building programme of years)
  WEAR: 0.001,          // rooms wear out
  IDLE: 0.02,           // rooms nobody pays a teacher for fall out of use, a share a month
  TRANSFER: 1 / 24,     // the share of the rooms handed over in a month when the schools change hands
  // Children sent to school: compulsory schooling sends more; poor families keep theirs at work.
  ATTEND: { church: 0.7, primary: 0.9, secondary: 0.94 },
  // The share of the education budget for primary schools (the rest pays secondary schools and universities).
  PRIMARY: { church: 1, primary: 0.55, secondary: 0.45 },
  // Children of the well-off sent to private schools: the upper classes', and the middle classes' (more where
  // the state runs no schools).
  PRIVATE: { upper: 0.8, middle: 0.25, middleNoState: 0.45 },
  HIGHER_PAY: 1.5,      // a secondary teacher or professor costs this many clerks' wages
  LEARN: 0.92,          // the share of schooled children who learn to read
  HOME: 0.04, HOME_TECH: 0.03, // the unschooled who learn at home or from print, more with technology
  LIT_MONTHS: 180,      // literacy follows the schooled as they grow up: a gap closes over about 15 years
};

const UPPER_POPS = ['capitalists', 'landowners'], MIDDLE_POPS = ['clerks', 'officials', 'clergy'];

function ensureChurch(c) {
  if (!c.church) c.church = { cash: 0, tithe: 0, aid: 0, grant: 0, stip: 0, teach: 0, build: 0, inc: 0, incAvg: 0, share: 0, shareAvg: 0, own: 0, hurt: 0 };
  return c.church;
}
// Does the church run the nation's schools, paid by the state for each child it teaches? Where the schooling law
// leaves the schools to the church, or the state has handed them to it (the Religious Revival's demand), and the
// state is not secular.
function churchRunsSchools(c) {
  const L = c.laws || {};
  return L.church !== 'secular' && (L.schooling === 'church' || !!(c.flags && c.flags.clericalSchools));
}
// Does the state run schools of its own?
function stateRunsSchools(c) { return !churchRunsSchools(c) && ((c.laws && c.laws.schooling) || 'primary') !== 'church'; }
// A teacher's pay a month: a clerk's going wage.
function teacherWage(E) {
  const w = E.wageW > 0 ? E.wageW * (typeof WAGE_WEIGHT !== 'undefined' ? WAGE_WEIGHT.clerks : 2.5) : (E.incType && E.incType.clerks) || 0;
  return Math.max(1e-6, w);
}
function pupilsPerTeacher(c) { return SCHOOLS.PUPILS * (1 + (typeof techSum === 'function' ? techSum(c, 'pupils') : 0)); }
// The children of school age (six to thirteen) are those the province's ages hold (ages.js): eight of the fifteen
// year-groups of its children, so a war's missing births leave empty seats a few years on.
function schoolKidsShare(p) {
  if (p.age && typeof AGES !== 'undefined') return p.age.k * CHILD_LABOR.SCHOOL_YEARS / AGES.CHILD_YEARS;
  return SCHOOLS.KIDS * (1 - SCHOOLS.KIDS_DEV * (typeof developmentOf === 'function' ? developmentOf(p) : 0));
}
// The share of a province's people of the nation's faith (all of them before peoples are set up).
function believersOf(p, c) { return p.rel && c.faith != null ? (p.rel[c.faith] || 0) : 1; }
// How well the poor eat: families short of food keep their children at work.
function poorFed(p) {
  const P = p.pops || {}, fb = p.fb || {};
  let n = 0, s = 0;
  for (const t of ['peasants', 'laborers', 'workers']) { const k = P[t] || 0; n += k; s += k * (fb[t] == null ? 1 : fb[t]); }
  return n > 0 ? s / n : 1;
}

// Tithes and school fees, out of a household class's income after taxes (economy.js, the month's accounts).
// Returns what the class pays; the church's and the private schools' takings are counted here.
function faithDues(c, p, t, net, N) {
  if (!(N >= 1)) return 0;
  const ch = ensureChurch(c), E = c.econ;
  let due = 0;
  if (t !== 'clergy' && net > 0) {
    const tithe = net * (CHURCH.TITHE[(c.laws && c.laws.church) || 'tolerant'] || 0) * believersOf(p, c);
    ch._acc = (ch._acc || 0) + tithe; due += tithe;
  }
  const fee = E.feePC && E.feePC[t] ? Math.min(E.feePC[t] * N, Math.max(0, net) * 0.5) : 0;
  if (fee > 0) { E._feeAcc = (E._feeAcc || 0) + fee; due += fee; }
  return due;
}

// Who is paid out of the schools' and the church's money this month (economy.js, state and church wages):
// budget: the education money paid to clerks (state teachers, secondary schools, universities);
// clerks, clergy: the church's and private schools' wages and stipends; site: upkeep and new rooms, paid to the
// laborers who build and keep them. Before the first month of schools, the old split of the education budget.
function schoolPay(c) {
  const E = c.econ, S = E && E.school;
  const ed = (E && E.gov && E.gov.education) || 0;
  // The budget's part follows this month's education money at once: what the schools' grants, upkeep and new rooms
  // took last month is set aside, and the rest pays the teachers and staff.
  if (S && S.pay) return Object.assign({}, S.pay, { budget: Math.max(0, ed - S.stateOther) });
  return { budget: ed * 0.7, clerks: 0, clergy: ed * 0.3, site: 0, out: 0 };
}

// The posts a province's schools give: teachers in its open seats, and its share of the secondary schools'
// and universities' staff (provinceJobs, economy.js).
function schoolPosts(c, p) {
  const j = p._schJ;
  if (j) return j;
  return { clerks: p.pop * c.policy.education * 0.0012, clergy: 0 };
}

// The literacy a province's schools lead to: the children taught (p.sch.q), learning to read, and those who learn
// at home, under the schooling law's ceiling (literacyTarget, economy.js).
function schoolLiteracy(c, p) {
  const q = p.sch.q || 0, T = (c.econ && c.econ.tech) || 1;
  const home = SCHOOLS.HOME + SCHOOLS.HOME_TECH * T;
  return q * SCHOOLS.LEARN + (1 - q * SCHOOLS.LEARN) * home;
}

// The month: who pays for which schools, which rooms are open, built, handed over or left empty, who is taught,
// and the church's accounts. Runs after the month's accounts (which collected the tithes and fees).
function tickFaith(game) {
  const byOwner = {};
  for (const p of game.world.provinces) if (p.owner >= 0 && p.pops) (byOwner[p.owner] || (byOwner[p.owner] = [])).push(p);
  for (const c of game.countries) {
    if (!c.alive || !c.econ || !c.econ.gov) continue;
    tickSchools(game, c, byOwner[c.id] || []);
  }
}

function tickSchools(game, c, provs) {
  const E = c.econ, G = E.gov, ch = ensureChurch(c), S = SCHOOLS, C = CHURCH;
  const L = c.laws || {}, law = L.schooling || 'primary';
  const tw = teacherWage(E), pup = pupilsPerTeacher(c);
  const run = tw / pup * (1 + S.UPKEEP), build = run * S.BUILD_MONTHS, teach = tw / pup;
  const chRuns = churchRunsSchools(c), stRuns = stateRunsSchools(c);
  const attendL = S.ATTEND[law] || 0.9;
  const midShare = stRuns ? S.PRIVATE.middle : S.PRIVATE.middleNoState;
  const first = !ch.init;

  // 1. Children, and who would take a seat where.
  const W = [];
  let kidsN = 0, popN = 0;
  const feeW = {};
  for (const p of provs) {
    if (!p.sch) p.sch = { s: 0, c: 0, v: 0, q: null };
    const kidsPH = schoolKidsShare(p), kids = p.pop * kidsPH, bel = believersOf(p, c);
    const P = p.pops;
    let up = 0, mid = 0;
    for (const t of UPPER_POPS) up += P[t] || 0;
    for (const t of MIDDLE_POPS) mid += P[t] || 0;
    const priv = Math.min(kids, kidsPH * (up * S.PRIVATE.upper + mid * midShare));
    const attending = Math.max(priv, kids * attendL * (0.4 + 0.6 * poorFed(p)));
    W.push({ p, kids, bel, priv, attending });
    kidsN += kids; popN += p.pop;
    for (const t of UPPER_POPS) feeW[t] = (feeW[t] || 0) + (P[t] || 0) * kidsPH * S.PRIVATE.upper;
    for (const t of MIDDLE_POPS) feeW[t] = (feeW[t] || 0) + (P[t] || 0) * kidsPH * midShare;
  }

  // The first month (a new game or an older save): the rooms that stand are what the money can staff, fewer
  // where few can read (a nation with few readers has few schools).
  if (first) {
    const estTithe = provs.reduce((s, p) => { let v = 0; for (const t of POP_KEYS) if (t !== 'clergy') v += Math.max(0, (p.inc && p.inc[t]) || 0) * (p.pops[t] || 0); return s + v * believersOf(p, c); }, 0) * (C.TITHE[L.church] || 0);
    let wantV = 0, wantC = 0, wantS = 0;
    for (const w of W) { wantV += w.priv; const cw = Math.max(0, (w.attending - w.priv) * w.bel); w.cw = cw; wantC += cw; wantS += w.attending - w.priv; }
    const P0 = G.education * (S.PRIMARY[law] || 0.5);
    const fC = chRuns ? Math.min(1, (P0 + estTithe * C.SCHOOL_SHARE) / Math.max(1e-9, wantC * run)) : Math.min(1, estTithe * C.SCHOOL_SHARE / Math.max(1e-9, wantC * run));
    for (const w of W) {
      const hist = clamp((w.p.lit || 0) * 1.4 + 0.15, 0.2, 1);
      w.p.sch.v = w.priv * hist;
      w.p.sch.c = w.cw * fC * hist;
      const left = Math.max(0, w.attending - w.p.sch.v - w.p.sch.c);
      w.p.sch.s = stRuns ? left * Math.min(1, P0 / Math.max(1e-9, Math.max(0, wantS - wantC * fC) * run)) * hist : 0;
    }
    ch.cash = estTithe * C.RESERVE * 0.5;
    ch.init = 1;
  }

  // 2. Rooms change hands: a secular state with schools of its own takes the church's; a state that leaves the
  // schools to the church hands it its own.
  let moved = 0;
  if (L.church === 'secular' && stRuns) for (const w of W) { const k = w.p.sch.c * S.TRANSFER; w.p.sch.c -= k; w.p.sch.s += k; moved -= k; }
  else if (chRuns) for (const w of W) { const k = w.p.sch.s * S.TRANSFER; w.p.sch.s -= k; w.p.sch.c += k; moved += k; }
  ch.moved = moved;
  // The news, when the schools start to change hands.
  const mode = moved < -1 ? 'toState' : moved > 1 ? 'toChurch' : null;
  if (!first && mode && mode !== ch.mode && typeof logNews === 'function') {
    logNews(game, mode === 'toState'
      ? `${c.name} takes over the church's schools: its schoolrooms pass to the state over the next two years, and the priests who taught in them lose their posts.`
      : `${c.name} hands its schools to the church: the state's schoolrooms pass to the clergy, and the state pays the church for every child it teaches.`, 'politics', [c.id]);
  }
  ch.mode = mode;

  // 3. Private schools: open where the families' fees pay a teacher, built toward the children wanting a seat.
  const feeIn = first ? null : (E._feeAcc || 0);
  E._feeAcc = 0;
  let vOpen = 0;
  for (const w of W) { w.vOpen = Math.min(w.p.sch.v, w.priv); vOpen += w.vOpen; }
  const vPaid = feeIn == null ? 1 : vOpen > 0 ? Math.min(1, feeIn / (vOpen * run)) : 1;
  let vBuild = 0, vRun = 0;
  for (const w of W) {
    w.vOpen *= vPaid; vRun += w.vOpen * run;
    const gap = w.priv - w.p.sch.v;
    if (gap > 0 && vPaid > 0.95) { const k = gap * S.BUILD_GAP; w.p.sch.v += k; vBuild += k * build; }
  }
  const vSpent = feeIn == null ? vRun : Math.min(feeIn, vRun) + Math.max(0, Math.min(vBuild, feeIn - vRun));
  // Next month's fees: the running cost and the building, shared among the families by their children.
  const feeTot = vRun / Math.max(vPaid, 1e-9) + vBuild, fw = Object.values(feeW).reduce((a, b) => a + b, 0);
  E.feePC = {};
  for (const t in feeW) { const n = (E.N && E.N[t]) || 0; E.feePC[t] = n > 0 && fw > 0 ? feeTot * feeW[t] / fw / n : 0; }

  // 4. The church's schools: its children of the faith not in private schools; run from its own school money
  // and, where it runs the nation's schools, the state's grant per child.
  const tithe = first ? 0 : (ch._acc || 0);
  ch._acc = 0;
  const P = G.education * (S.PRIMARY[law] || 0.5); // the education budget's primary schools
  let cWant = 0, cOpen = 0;
  for (const w of W) { w.cw = Math.max(0, (w.attending - w.vOpen) * w.bel); w.cOpen = Math.min(w.p.sch.c, w.cw); cWant += w.cw; cOpen += w.cOpen; }
  const own = tithe * C.SCHOOL_SHARE + (first ? ch.cash / C.RESERVE * C.SCHOOL_SHARE : 0);
  const cRunAll = cOpen * run;
  // Where the church runs the nation's schools the state pays for each child it teaches (its running cost).
  const aid = chRuns ? Math.min(P, cRunAll) : 0;
  const cPaid = cRunAll > 0 ? Math.min(1, (own + aid) / cRunAll) : 1;
  let cBuild = 0;
  // New church rooms: from the state's money left over where the church runs the schools, else from its own.
  const cMoneyLeft = Math.max(0, own + aid - cRunAll) + (chRuns ? Math.max(0, P - aid) : 0);
  // A secular state with schools of its own takes the church's schools and lets it open no new ones.
  const cMayBuild = !(L.church === 'secular' && stRuns);
  const cGap = cMayBuild ? W.reduce((s, w) => s + Math.max(0, w.cw - w.p.sch.c), 0) : 0;
  const cBuildK = cGap > 0 ? Math.min(1, cMoneyLeft / (cGap * S.BUILD_GAP * build)) : 0;
  for (const w of W) {
    w.cOpen *= cPaid;
    const gap = w.cw - w.p.sch.c;
    if (gap > 0 && cBuildK > 0) { const k = gap * S.BUILD_GAP * cBuildK; w.p.sch.c += k; cBuild += k * build; }
  }
  // New rooms are paid from the state's money left over first, then the church's own.
  const grant = chRuns ? Math.min(Math.max(0, P - aid), cBuild) : 0;
  const cRun = cOpen * cPaid * run;
  const ownUsed = Math.max(0, cRun + cBuild - aid - grant);

  // 5. The state's schools: everyone left, from the education budget's primary money.
  let sWant = 0, sOpen = 0, sBuild = 0;
  for (const w of W) { w.sw = Math.max(0, w.attending - w.vOpen - w.cOpen); w.sOpen = stRuns ? Math.min(w.p.sch.s, w.sw) : 0; sWant += w.sw; sOpen += w.sOpen; }
  const sRunAll = sOpen * run, sPaid = sRunAll > 0 ? Math.min(1, P / sRunAll) : 1;
  const sLeft = stRuns ? Math.max(0, P - sRunAll) : 0;
  const sGap = stRuns ? W.reduce((s, w) => s + Math.max(0, w.sw - w.p.sch.s), 0) : 0;
  const sBuildK = sGap > 0 ? Math.min(1, sLeft / (sGap * S.BUILD_GAP * build)) : 0;
  for (const w of W) {
    w.sOpen *= sPaid;
    const gap = w.sw - w.p.sch.s;
    if (stRuns && gap > 0 && sBuildK > 0) { const k = gap * S.BUILD_GAP * sBuildK; w.p.sch.s += k; sBuild += k * build; }
  }
  const sRun = sOpen * sPaid * run;

  // 6. Rooms wear out; rooms nobody pays a teacher for fall out of use.
  for (const w of W) {
    const sc = w.p.sch;
    sc.s = Math.max(0, sc.s - sc.s * S.WEAR - Math.max(0, sc.s - w.sOpen) * S.IDLE);
    sc.c = Math.max(0, sc.c - sc.c * S.WEAR - Math.max(0, sc.c - w.cOpen) * S.IDLE);
    sc.v = Math.max(0, sc.v - sc.v * S.WEAR - Math.max(0, sc.v - w.vOpen) * S.IDLE);
  }

  // 7. Who is taught, and the posts the schools give. A seat is taught only where its teacher is there:
  // clerks' and clergy's posts the province cannot fill leave classes without a teacher.
  const CT = C.CLERGY_TEACH;
  const stateTeach = sOpen * sPaid * teach;
  const eduClerks = Math.max(0, G.education - aid - grant - (sRun - stateTeach) - sBuild);
  const higherPosts = Math.max(0, eduClerks - stateTeach) / (tw * S.HIGHER_PAY);
  let taught = 0, tS = 0, tC = 0, tV = 0, postsK = 0, postsG = 0;
  for (const w of W) {
    const p = w.p, J = p.jobs || {}, P0 = p.pops;
    const fillK = J.clerks > 0 ? clamp((P0.clerks || 0) / J.clerks, 0, 1) : 1;
    const fillG = J.clergy > 0 ? clamp((P0.clergy || 0) / J.clergy, 0, 1) : 1;
    const ts = w.sOpen * fillK, tv = w.vOpen * fillK, tc = w.cOpen * (CT * fillG + (1 - CT) * fillK);
    const q = w.kids > 0 ? clamp((ts + tc + tv) / w.kids, 0, 1) : 0;
    p.sch.q = q;
    p.sch.qs = w.kids > 0 ? ts / w.kids : 0; p.sch.qc = w.kids > 0 ? tc / w.kids : 0; p.sch.qv = w.kids > 0 ? tv / w.kids : 0;
    const jk = (w.sOpen + w.vOpen + w.cOpen * (1 - CT)) / pup + (popN > 0 ? higherPosts * p.pop / popN : 0), jg = w.cOpen * CT / pup;
    p._schJ = { clerks: jk, clergy: jg };
    postsK += jk; postsG += jg;
    taught += ts + tc + tv; tS += ts; tC += tc; tV += tv;
  }

  // 8. The church's accounts: its priests are paid what is left of its tithes, keeping a reserve in hand.
  const cTeach = cOpen * cPaid * teach;
  const reserve = C.RESERVE * Math.max(ch.stip || 0, tithe * (1 - C.SCHOOL_SHARE));
  let stip = Math.max(0, tithe - ownUsed) + (ch.cash - reserve) / lagMonths(12);
  stip = clamp(stip, 0, Math.max(0, ch.cash + tithe + aid + grant - cRun - cBuild));
  ch.cash = Math.max(0, ch.cash + tithe + aid + grant - cRun - cBuild - stip);
  ch.tithe = tithe; ch.aid = aid; ch.grant = grant; ch.stip = stip; ch.teach = cTeach; ch.build = cBuild; ch.run = cRun;
  ch.inc = tithe + aid + grant;
  ch.incAvg = ch.incAvg > 0 ? ch.incAvg + (ch.inc - ch.incAvg) / lagMonths(C.PURSE_MONTHS) : ch.inc;
  ch.share = taught > 0 ? tC / taught : 0;
  ch.shareAvg = ch.shareAvg != null && !first ? ch.shareAvg + (ch.share - ch.shareAvg) / lagMonths(C.PURSE_MONTHS) : ch.share;
  // What the church has lost lately (its income and its schools against the last few years): the religious
  // movement's grievance (movements.js).
  const lostInc = ch.incAvg > 0 && ch.inc > 0 ? Math.max(0, -Math.log(ch.inc / ch.incAvg)) : 0;
  // (Small swings of a few percent are the tithes following incomes, not a loss.)
  ch.hurt = clamp(Math.max(0, lostInc - 0.1) + Math.max(0, ch.shareAvg - ch.share - 0.02) * 2, 0, 1);

  // 9. The money paid out, for the month's wages (economy.js): the state's teachers and staff are paid from the
  // budget; the church's priests and teachers and the private schools' teachers from their own money; upkeep and
  // new rooms are paid to the laborers who build and keep them.
  const vTeach = vRun / (1 + S.UPKEEP), vSite = vSpent - Math.min(vSpent, vTeach);
  E.school = {
    kids: kidsN, taught, q: kidsN > 0 ? taught / kidsN : 0, st: tS, ch: tC, pv: tV,
    seats: { s: provs.reduce((a, p) => a + p.sch.s, 0), c: provs.reduce((a, p) => a + p.sch.c, 0), v: provs.reduce((a, p) => a + p.sch.v, 0) },
    teachers: postsK + postsG, clergyTeach: postsG, pupils: pup, wage: tw, run, built: sBuild + cBuild + vBuild,
    stateRun: sRun, stateBuild: sBuild, eduClerks, fees: vSpent, moved, stateOther: aid + grant + (sRun - stateTeach) + sBuild,
    pay: {
      budget: eduClerks,
      clerks: cTeach * (1 - CT) + Math.min(vSpent, vTeach),
      clergy: cTeach * CT + stip,
      site: (sRun - stateTeach) + sBuild + (cRun - cTeach) + cBuild + vSite,
      // Spending out of the church's and families' own money (the state's part is the education budget). Not
      // counted in GDP: every budget line is set as a share of GDP, and counting it would lift them all.
      out: Math.max(0, cRun + cBuild + stip - aid - grant) + vSpent,
    },
  };
}

// The clergy's and the intelligentsia's loyalty from the church (sim.js interestTargets; outliner.js parts):
// the church's purse against the last years, its share of the schools.
function churchLoyalty(c) {
  const ch = c.church;
  if (!ch || !ch.init) return { purse: 0, schools: c.flags && c.flags.clericalSchools ? 10 : 0, intel: c.flags && c.flags.clericalSchools ? -6 : 0 };
  const C = CHURCH;
  const purse = ch.incAvg > 0 && ch.inc > 0 ? C.LOY_PURSE * clamp(Math.log(ch.inc / ch.incAvg), -0.7, 0.7) : 0;
  const held = clamp((ch.share - C.SCHOOLS_NORM) / (C.SCHOOLS_FULL - C.SCHOOLS_NORM), 0, 1);
  return { purse, schools: C.LOY_SCHOOLS * held, intel: c.flags && c.flags.clericalSchools ? -C.INTEL_SCHOOLS : 0 };
}

// The religious movement's grievance: the church's lost income and schools (movements.js).
function churchHurt(c) { return c.church ? c.church.hurt || 0 : 0; }

// What a change of the church or schooling law would do to the clergy's church, in loyalty points: the tithes and
// grants it would bring or take, and the schools it would gain or lose. The clergy's view of those laws comes from
// this, not from fixed points (laws.js lawPreference, interestDemand).
function churchPull(c, cat, opt, f) {
  if (f !== 'clergy' || (cat !== 'church' && cat !== 'schooling')) return 0;
  const ch = c.church, E = c.econ, L = c.laws || {};
  if (!ch || !ch.init || !E || !E.school) return 0;
  if (opt === L[cat]) return 0;
  const C = CHURCH, S = SCHOOLS;
  const lawsNew = Object.assign({}, L, { [cat]: opt });
  const flagNew = cat === 'schooling' && opt !== 'church' ? false : !!(c.flags && c.flags.clericalSchools);
  const runsNew = lawsNew.church !== 'secular' && (lawsNew.schooling === 'church' || flagNew);
  const runsNow = churchRunsSchools(c);
  const titheNew = ch.tithe * ((C.TITHE[lawsNew.church] || 0) / Math.max(1e-9, C.TITHE[L.church] || 0));
  // The grant: what the church would be paid for teaching the children the state now teaches, out of the
  // primary schools' money.
  const P = ((E.gov && E.gov.education) || 0) * (S.PRIMARY[lawsNew.schooling] || 0.5);
  const aidNew = runsNew ? (runsNow ? Math.min(P, ch.aid + ch.grant) : Math.min(P, (E.school.st || 0) * E.school.run)) : 0;
  const incNow = Math.max(1e-9, ch.tithe + ch.aid + ch.grant), incNew = Math.max(1e-9, titheNew + aidNew);
  const taught = Math.max(1e-9, E.school.taught);
  const shareNew = runsNew ? clamp((E.school.ch + E.school.st) / taught, 0, 1)
    : runsNow ? clamp(ch.share * (ch.tithe * C.SCHOOL_SHARE) / Math.max(1e-9, ch.run || 1e-9), 0, ch.share)
    : lawsNew.church === 'secular' && lawsNew.schooling !== 'church' ? 0 : ch.share;
  const held = v => clamp((v - C.SCHOOLS_NORM) / (C.SCHOOLS_FULL - C.SCHOOLS_NORM), 0, 1);
  return C.LOY_PURSE * clamp(Math.log(incNew / incNow), -1, 1) + C.LOY_SCHOOLS * (held(shareNew) - held(ch.share));
}

// The literacy breakdown of a province or a nation, by who runs the schools (screens).
function schoolLiteracyParts(c, p) {
  const sc = p ? p.sch : null, S = c.econ && c.econ.school;
  if (p && (!sc || sc.q == null)) return null;
  const qs = p ? sc.qs : S ? S.st / Math.max(1e-9, S.kids) : 0, qc = p ? sc.qc : S ? S.ch / Math.max(1e-9, S.kids) : 0, qv = p ? sc.qv : S ? S.pv / Math.max(1e-9, S.kids) : 0;
  return [['State schools', qs], ['Church schools', qc], ['Private schools', qv]];
}
