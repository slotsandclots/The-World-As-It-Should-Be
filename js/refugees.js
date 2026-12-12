'use strict';
// Populations in motion, step 2: refugees from war.
//
// A war makes refugees. Every month a share of the people of the provinces being fought over (land the
// enemy holds, and our own land beside it) take to the roads. They go to the nearest safe province of
// their own country first; if none lies within a few provinces' walk, they cross the nearest border into
// a country at peace with both sides. On the road they die like any other mover, many more of them
// because they are fleeing (journeyLoss, peoples.js).
//
// The receiving country decides who gets in (its stance: admit, only our kin, or closed):
//  - Admitted refugees arrive with little (a quarter of their savings, as laborers): hands for the
//    factories, mouths for the granaries, lodgers in crowded cities, and a minority that the native-born
//    resent; a large refugee share feeds the nationalist movement (movements.js).
//  - Those turned back die at the wall in numbers (REFUGEES.WALL) and the rest go home to the war; the
//    country that sent them remembers who closed the border (relations).
// The player chooses the stance; AI countries choose it by their migration law and their politics, and
// close up as the burden grows. Refugees go home when the war around their home is over, quickly if it is
// still their country's, slowly if the peace gave it away; some settle for good each year.
//
// p.refugees = { [home province id]: [people, their nation id, flag, culture] } on the province that shelters
// them; persecuted people (key suffix 'p', flag 1) and the expelled (suffix 'x', flag 2) have records of their
// own, apart from the war's refugees from the same province.

const REFUGEES = {
  OCCUPIED: 0.06,   // share of an occupied province's people who flee in a year
  FRONT: 0.015,     // ... of a province of ours that borders land the enemy holds
  REACH: 4,         // how many provinces of road they search for safety
  WALL: 0.05,       // share of those turned back at a closed border who die there
  HOME: 0.5,        // share who go home in a year once their province is at peace and still their nation's
  LOST: 0.08,       // ... once the peace has given it to another nation
  SETTLE: 0.1,      // share who settle for good each year and stop being refugees
  CARRY: 0.25,      // share of their savings that reaches the border with them
  BURDEN: 0.04,        // an AI country hosting refugees above this share of its people tightens its stance
  KIN_FAITH: 0.3,      // under 'only our kin', the share of refugees of our faith (but not our culture) let in
  CLOSED_INFAMY: 0.25, // infamy a month for a country turning many refugees away at its border
  PERSECUTED: 0.03,    // share of a persecuted minority's people who flee abroad in a year (a law of persecution)
  CLASSES: ['peasants', 'laborers', 'workers', 'clerks'],
};

const REFUGEE_STANCES = {
  admit: { name: 'Admit them', short: 'admitted', desc: 'Every refugee may cross. They bring hands for our factories and fields, but they need food and housing, and the native-born resent a large refugee share (the nationalists grow).' },
  kin: { name: 'Only our kin', short: 'kin only', desc: 'Only refugees of our culture or faith may cross. Fewer burdens and less resentment; the rest are turned back, some die at the border, and their country remembers.' },
  close: { name: 'Close the border', short: 'closed', desc: 'No refugees may cross. Many of those turned back die at the border, the rest go home to the war, and their country remembers who closed the door.' },
};

// The stance a country's laws and politics point to (what AI countries do, and the player's default).
function defaultRefugeeStance(game, c) {
  ensureLaws(c);
  const order = ['admit', 'kin', 'close'];
  let i = c.laws.migration === 'open' ? 0 : c.laws.migration === 'limited' ? 1 : 2;
  // Strongman nationalism and a heavy burden close the door a step further.
  const nat = c.movements && c.movements.nationalist ? c.movements.nationalist.support : 0;
  if ((c.ideo && c.ideo.auth > 0.4) && nat > 10) i++;
  if ((c.refShare || 0) > REFUGEES.BURDEN) i++;
  if ((c.refShare || 0) > REFUGEES.BURDEN * 2) i++;
  return order[Math.min(2, i)];
}

function refugeeStance(game, c) {
  // A stance chosen in answer to a wave of refugees holds for a while (stirrings.js), then lapses.
  if (c.refugeeStanceUntil != null && game.month >= c.refugeeStanceUntil) {
    if (c.refugeeStancePrev) c.refugeeStance = c.refugeeStancePrev; else delete c.refugeeStance;
    delete c.refugeeStanceUntil; delete c.refugeeStancePrev;
  }
  return c.refugeeStance && REFUGEE_STANCES[c.refugeeStance] ? c.refugeeStance : defaultRefugeeStance(game, c);
}

// The player sets the stance (or 'auto' to follow the laws and politics as AI countries do).
function setRefugeeStance(game, c, stance) {
  // The player's own choice replaces a stance chosen in answer to a wave (stirrings.js) for good.
  delete c.refugeeStanceUntil; delete c.refugeeStancePrev;
  if (stance === 'auto') { delete c.refugeeStance; return { ok: true, msg: `Our border follows our migration law: refugees ${REFUGEE_STANCES[defaultRefugeeStance(game, c)].short}.` }; }
  if (!REFUGEE_STANCES[stance]) return { ok: false, msg: 'No such stance.' };
  c.refugeeStance = stance;
  return { ok: true, msg: `Refugees: ${REFUGEE_STANCES[stance].short}.` };
}

// Share of a province's people who would cross into country h under the stance.
function refugeeAdmitShare(game, from, h, stance) {
  if (stance === 'admit') return 1;
  if (stance === 'close') return 0;
  // Our own culture crosses; of the rest, only some of those who share our faith are let through (KIN_FAITH).
  const cu = (from.cult && from.cult[h.culture]) || 0, fa = (from.rel && from.rel[h.faith]) || 0;
  return clamp(cu + (1 - cu) * fa * REFUGEES.KIN_FAITH, 0, 1);
}

// Which provinces are being fought over this month, and how hard: { provId: yearly share who flee }.
function contestedProvinces(game) {
  const provs = game.world.provinces, out = {};
  // A famine drives people out too (famine.js); they go home when it ends.
  if (typeof FAMINE !== 'undefined') for (const p of provs) if (p.famine && p.owner >= 0 && p.pops) out[p.id] = FAMINE.FLEE;
  if (!game.wars.length) return out;
  const atWar = new Set();
  for (const w of game.wars) for (const id of w.a.concat(w.b)) atWar.add(id);
  for (const p of provs) {
    if (p.owner < 0 || !p.pops || !atWar.has(p.owner)) continue;
    if (p.occ != null && p.occ !== p.owner) { out[p.id] = Math.max(out[p.id] || 0, REFUGEES.OCCUPIED); continue; }
    for (const q of p.neighbors) {
      const d = provs[q], ctl = d.occ != null ? d.occ : d.owner;
      if (ctl >= 0 && ctl !== p.owner && atWarWith(game, p.owner, ctl)) { out[p.id] = Math.max(out[p.id] || 0, REFUGEES.FRONT); break; }
    }
  }
  return out;
}

// The nearest safe province: at home if any lies within reach, else across a border at peace with both sides.
function refugeeDestination(game, p, contested) {
  const provs = game.world.provinces, R = REFUGEES;
  const seen = new Set([p.id]);
  let frontier = [p.id], abroad = null;
  const safe = d => d.owner >= 0 && d.pops && d.occ == null && !contested[d.id];
  for (let depth = 1; depth <= R.REACH && frontier.length; depth++) {
    const next = [];
    let home = null, hv = -Infinity;
    for (const id of frontier) for (const q of provs[id].neighbors) {
      if (seen.has(q)) continue;
      seen.add(q); next.push(q);
      const d = provs[q];
      if (!safe(d)) continue;
      const v = provinceSol(d);
      if (d.owner === p.owner) { if (v > hv) { hv = v; home = d; } }
      else if (!abroad && !atWarWith(game, d.owner, p.owner) && (p.occ == null || !atWarWith(game, d.owner, p.occ))) abroad = d;
    }
    if (home) return home;
    frontier = next;
  }
  return abroad;
}

function refugeeYear(c) {
  return (c._ref = c._ref || { fled: 0, abroad: 0, home: 0, turned: 0, wall: 0, road: 0, back: 0, hostedIn: 0, from: {} });
}

// n people of class t arrive in province p, each with savings w: the class's savings per head become the
// average (as migrants' do, peoples.js), so arrivals neither take the hosts' savings nor lose their own.
function arriveWith(p, t, n, w) {
  const old = p.pops[t] || 0;
  if (p.wealth) p.wealth[t] = old + n > 0 ? ((p.wealth[t] || 0) * old + w * n) / (old + n) : 0;
  p.pops[t] = old + n;
}

// Move n people of class t from province `from` to `to` as refugees. Returns those who arrived.
function refugeeMove(game, from, to, t, n) {
  if (n <= 1 || !from.pops[t]) return 0;
  n = Math.min(n, from.pops[t] * 0.1);
  const { loss } = journeyLoss(game, from, to, t);
  const dead = n * loss, arrive = n - dead;
  const w = from.wealth ? from.wealth[t] || 0 : 0;
  from.pops[t] -= n; from.pop -= n;
  // The dead's savings, and what the living cannot carry, pass to those who stay.
  if (from.wealth && from.pops[t] > 1) from.wealth[t] += w * (dead + arrive * (1 - REFUGEES.CARRY)) / from.pops[t];
  // Abroad they start again as laborers; at home they keep their trade.
  const cls = from.owner === to.owner ? t : 'laborers';
  const carry = w * REFUGEES.CARRY, old = to.pops[cls] || 0;
  if (to.wealth) to.wealth[cls] = old + arrive > 0 ? ((to.wealth[cls] || 0) * old + carry * arrive) / (old + arrive) : 0;
  to.pops[cls] = old + arrive; to.pop += arrive;
  const cw = arrive / Math.max(1, to.pop);
  for (const k in from.cult) to.cult[k] = (to.cult[k] || 0) + from.cult[k] * cw;
  for (const k in from.rel) to.rel[k] = (to.rel[k] || 0) + from.rel[k] * cw;
  to.cult = normShares(to.cult); to.rel = normShares(to.rel);
  const home = game.countries[from.owner], Y = refugeeYear(home);
  Y.road += dead;
  home._qDead = (home._qDead || 0) + dead; home._qFled = (home._qFled || 0) + dead;
  home._migDead = (home._migDead || 0) + dead; home._migFledDead = (home._migFledDead || 0) + dead; home._migMoved = (home._migMoved || 0) + n;
  to.refugees = to.refugees || {};
  const rec = to.refugees[from.id] || (to.refugees[from.id] = [0, from.owner]);
  rec[0] += arrive;
  return arrive;
}

// Persecution drives minorities out (a law of persecution, peoples.js): each month a share of every people not
// of the nation's culture whose kin state's border is within reach flees there (others have nowhere to go and
// stay); the kin state's stance decides who crosses. They go home once the law of persecution is gone.
function persecutionFlight(game, flows) {
  const provs = game.world.provinces, R = REFUGEES;
  for (const c of game.countries) {
    if (!c.alive || !c.laws || c.laws.citizenship !== 'persecution') continue;
    for (const p of provs) {
      if (p.owner !== c.id || !p.pops || !p.cult || p.occ != null) continue;
      // A snapshot of the peoples: the mix is renormalized as each one leaves, and a small one can drop out of it.
      for (const k of Object.keys(p.cult)) {
        const cu = +k, share = p.cult[k];
        if (cu === c.culture || !(share >= 0.02)) continue;
        const kin = typeof kinState === 'function' ? kinState(game, cu) : null;
        if (!kin || kin.id === c.id) continue;
        // They flee to their own people: only to their kin state, if its border is within reach.
        const to = typeof expelDestination === 'function' ? expelDestination(game, c, p, kin) : null;
        if (!to || to.owner !== kin.id || atWarWith(game, c.id, to.owner)) continue;
        const h = game.countries[to.owner], stance = refugeeStance(game, h);
        const admit = stance === 'admit' || (stance === 'kin' && h.culture === cu) ? 1 : 0;
        // Enforced only as far as the police reach (removal.js).
        const n = p.pop * share * perYear(R.PERSECUTED) * (typeof persecutionReach === 'function' ? persecutionReach(c, p) : 1);
        if (n < 20) continue;
        const Y = refugeeYear(c);
        Y.fled += n; Y.persecuted = (Y.persecuted || 0) + n;
        if (!admit) {
          // Turned back: some die at the border; the rest stay, persecuted.
          const dead = n * R.WALL, f = dead / Math.max(1, p.pop);
          for (const t of POP_KEYS) { const had = p.pops[t] || 0; p.pops[t] -= had * f; if (p.wealth && p.pops[t] > 1) p.wealth[t] = (p.wealth[t] || 0) * had / p.pops[t]; }
          p.pop -= dead; p.cult[k] = Math.max(0, (share * (p.pop + dead) - dead) / Math.max(1, p.pop)); p.cult = normShares(p.cult);
          Y.turned += n; Y.wall += dead; refugeeYear(h).refused = (refugeeYear(h).refused || 0) + n;
          c._migDead = (c._migDead || 0) + dead;
          // The door closed on them is remembered, as for refugees from a war.
          const fk = c.id + ':' + h.id + ':p';
          const ft = flows[fk] || (flows[fk] = { c, h, n: 0, turned: 0, stance, persecuted: true });
          ft.turned += n;
          continue;
        }
        const taken = takePeople(p, cu, n, R.CARRY), moved = Object.values(taken).reduce((s, x) => s + x, 0);
        const dead = moved * Math.min(REMOVAL.expel.wall, journeyLoss(game, p, to, 'laborers').loss), arrive = moved - dead;
        // What the dead carried passes to those who reach the border with them.
        arriveWith(to, 'laborers', arrive, arrive > 0 ? (taken.savings || 0) / arrive : 0); to.pop += arrive;
        to.cult[cu] = (to.cult[cu] || 0) + arrive / Math.max(1, to.pop); to.cult = normShares(to.cult);
        to.refugees = to.refugees || {};
        // Persecuted people (flag 1) are kept apart from war refugees of the same province: they go home
        // only once the persecution ends, and as their own people.
        const rec = to.refugees[p.id + 'p'] || (to.refugees[p.id + 'p'] = [0, c.id, 1, cu]);
        rec[0] += arrive;
        Y.abroad += arrive; Y.road += dead; c._migDead = (c._migDead || 0) + dead;
        const HY = refugeeYear(h); HY.hostedIn += arrive; HY.from[c.id] = (HY.from[c.id] || 0) + arrive;
        const key = c.id + ':' + h.id + ':p';
        const fl = flows[key] || (flows[key] = { c, h, n: 0, turned: 0, stance, persecuted: true });
        fl.n += arrive;
      }
    }
  }
}

// Persecution by a state church: where one faith is the state's (the church law) and citizenship is restricted
// or persecuting, believers of other faiths are hounded (barred from office, their schools and temples closed)
// and some leave for a country of their own faith within reach (FAITH_FLIGHT a year, more under persecution).
// They are refugees like the others: the host's border stance decides (its own believers count as kin), they
// arrive as laborers with what they could carry, bring their faith, and go home only when the state church
// stops hounding them (the church law or citizenship changes). Kept apart from war refugees (flag 3, key 'f').
const FAITH_FLIGHT = { restricted: 0.005, persecution: 0.015, MIN: 0.02 };
function faithHounds(c) {
  return !!(c && c.alive && c.laws && c.laws.church === 'state' && FAITH_FLIGHT[c.laws.citizenship]);
}
// The nearest foreign province (within six provinces) of a country whose faith is fa, at peace with us.
function faithDestination(game, c, from, fa) {
  const provs = game.world.provinces, seen = new Set([from.id]);
  let frontier = [from.id];
  for (let depth = 1; depth <= 6 && frontier.length; depth++) {
    const next = [];
    for (const id of frontier) for (const q of provs[id].neighbors) {
      if (seen.has(q)) continue;
      seen.add(q); next.push(q);
      const d = provs[q], o = d.owner >= 0 ? game.countries[d.owner] : null;
      if (o && o !== c && o.alive && o.faith === fa && d.pops && !warBetween(game, c.id, o.id)) return d;
    }
    frontier = next;
  }
  return null;
}
// Take n believers of faith fa out of province p, across all classes (as takePeople does for a culture).
function takeBelievers(p, fa, n, carry) {
  const share = (p.rel && p.rel[fa]) || 0;
  if (share <= 0 || n <= 0) return {};
  n = Math.min(n, p.pop * share * 0.95);
  const f = n / Math.max(1, p.pop), taken = {};
  let savings = 0;
  for (const t of POP_KEYS) {
    const had = p.pops[t] || 0, x = had * f, w = p.wealth ? p.wealth[t] || 0 : 0;
    p.pops[t] -= x; taken[t] = x;
    savings += x * w * carry;
    // What they leave behind passes to those who stay.
    if (p.wealth && p.pops[t] > 1) p.wealth[t] = w * (had - x * carry) / p.pops[t];
  }
  const before = p.pop;
  p.pop -= n;
  p.rel[fa] = Math.max(0, (share * before - n) / Math.max(1, p.pop));
  p.rel = normShares(p.rel);
  return { n, savings };
}
function faithFlight(game, flows) {
  const provs = game.world.provinces, R = REFUGEES;
  for (const c of game.countries) {
    if (!faithHounds(c)) continue;
    const rate = perYear(FAITH_FLIGHT[c.laws.citizenship]);
    for (const p of provs) {
      if (p.owner !== c.id || !p.pops || !p.rel || p.occ != null) continue;
      for (const k of Object.keys(p.rel)) {
        const fa = +k, share = p.rel[k];
        if (fa === c.faith || !(share >= FAITH_FLIGHT.MIN)) continue;
        const to = faithDestination(game, c, p, fa);
        if (!to) continue;
        const h = game.countries[to.owner], stance = refugeeStance(game, h);
        // The host's own believers are its kin here: 'only our kin' lets them in.
        if (stance === 'close') continue;
        const n = p.pop * share * rate;
        if (n < 20) continue;
        const t = takeBelievers(p, fa, n, R.CARRY);
        if (!t.n) continue;
        const dead = t.n * Math.min(0.1, journeyLoss(game, p, to, 'laborers').loss), arrive = t.n - dead;
        arriveWith(to, 'laborers', arrive, arrive > 0 ? t.savings / arrive : 0); to.pop += arrive;
        to.rel[fa] = (to.rel[fa] || 0) + arrive / Math.max(1, to.pop); to.rel = normShares(to.rel);
        to.refugees = to.refugees || {};
        const rec = to.refugees[p.id + 'f'] || (to.refugees[p.id + 'f'] = [0, c.id, 3, fa]);
        rec[0] += arrive;
        const Y = refugeeYear(c);
        Y.fled += t.n; Y.abroad += arrive; Y.road += dead; Y.faith = (Y.faith || 0) + t.n;
        c._migDead = (c._migDead || 0) + dead;
        const HY = refugeeYear(h); HY.hostedIn += arrive; HY.from[c.id] = (HY.from[c.id] || 0) + arrive;
        const key = c.id + ':' + h.id + ':p';
        const fl = flows[key] || (flows[key] = { c, h, n: 0, turned: 0, stance, persecuted: true });
        fl.n += arrive;
      }
    }
  }
}

// Refugees go home once the fighting around their home is over, or settle where they are.
function refugeesReturn(game, contested) {
  const provs = game.world.provinces, R = REFUGEES;
  for (const p of provs) {
    if (!p.refugees) continue;
    for (const k in p.refugees) {
      const rec = p.refugees[k], home = provs[parseInt(k, 10)], nat = rec[1];
      rec[0] -= rec[0] * perYear(R.SETTLE);
      // The persecuted (flag 1) stay away while the persecution lasts; the expelled (flag 2) go home only if
      // their province has passed to their kin state.
      const hounded = rec[2] === 1 ? home.owner >= 0 && game.countries[home.owner].laws && game.countries[home.owner].laws.citizenship === 'persecution'
        : rec[2] === 2 ? home.owner !== nat
        : rec[2] === 3 ? home.owner >= 0 && faithHounds(game.countries[home.owner]) && game.countries[home.owner].faith !== rec[3] : false;
      if (!hounded && !contested[home.id] && home.occ == null && home.owner >= 0 && home.pops && p.owner >= 0) {
        const n = rec[0] * perYear(home.owner === nat ? R.HOME : R.LOST);
        // They come out of the shelter's ordinary classes, in proportion, and go home to their trades.
        const tot = R.CLASSES.reduce((s, t) => s + (p.pops[t] || 0), 0);
        if (n > 1 && tot > n * 4) {
          // Their culture and faith go home with them: the people persecuted for theirs, or their home's mix.
          const P = p.pop, H = home.pop, mix = rec[3] != null ? { [rec[3]]: 1 } : Object.assign({}, home.cult);
          // Believers driven out by a state church (flag 3) take their faith home; the rest their culture.
          if (rec[2] === 3) {
            if (p.rel && home.rel) {
              p.rel[rec[3]] = Math.max(0, ((p.rel[rec[3]] || 0) * P - n) / Math.max(1, P - n));
              home.rel[rec[3]] = ((home.rel[rec[3]] || 0) * H + n) / Math.max(1, H + n);
              p.rel = normShares(p.rel); home.rel = normShares(home.rel);
            }
          } else if (p.cult && home.cult) {
            for (const c2 in mix) {
              p.cult[c2] = Math.max(0, ((p.cult[c2] || 0) * P - mix[c2] * n) / Math.max(1, P - n));
              home.cult[c2] = ((home.cult[c2] || 0) * H + mix[c2] * n) / Math.max(1, H + n);
            }
            p.cult = normShares(p.cult); home.cult = normShares(home.cult);
          }
          for (const t of R.CLASSES) {
            const x = n * (p.pops[t] || 0) / tot;
            const w = p.wealth ? p.wealth[t] || 0 : 0;
            p.pops[t] -= x; p.pop -= x;
            const dest = home.pops[t] != null ? t : 'laborers';
            arriveWith(home, dest, x, w); home.pop += x;
          }
          rec[0] -= n;
          const hc = game.countries[home.owner];
          if (hc) refugeeYear(hc).back += n;
        }
      }
      if (rec[0] < 50) delete p.refugees[k];
    }
    if (!Object.keys(p.refugees).length) delete p.refugees;
  }
}

function tickRefugees(game) {
  const provs = game.world.provinces, R = REFUGEES;
  const contested = contestedProvinces(game);
  const flows = {}; // per sending nation and host, for the news
  for (const id in contested) {
    const p = provs[+id], to = refugeeDestination(game, p, contested);
    if (!to) continue;
    const c = game.countries[p.owner], Y = refugeeYear(c);
    const share = perYear(contested[id]);
    let admit = 1, h = null, stance = 'admit';
    if (to.owner !== p.owner) { h = game.countries[to.owner]; stance = refugeeStance(game, h); admit = refugeeAdmitShare(game, p, h, stance); }
    for (const t of R.CLASSES) {
      const n = (p.pops[t] || 0) * share;
      if (n <= 1) continue;
      Y.fled += n;
      const turned = n * (1 - admit);
      if (turned > 0) {
        // Turned back at the border: some die there, the rest go home to the war.
        const dead = turned * R.WALL;
        p.pops[t] -= dead; p.pop -= dead;
        Y.turned += turned; Y.wall += dead;
        c._qDead = (c._qDead || 0) + dead; c._qFled = (c._qFled || 0) + dead;
        c._migDead = (c._migDead || 0) + dead; c._migFledDead = (c._migFledDead || 0) + dead;
        refugeeYear(h).refused = (refugeeYear(h).refused || 0) + turned;
      }
      const arrived = refugeeMove(game, p, to, t, n * admit);
      if (h) { Y.abroad += arrived; const HY = refugeeYear(h); HY.hostedIn += arrived; HY.from[c.id] = (HY.from[c.id] || 0) + arrived; }
      else Y.home += arrived;
      const key = c.id + ':' + (h ? h.id : -1);
      const f = flows[key] || (flows[key] = { c, h, n: 0, turned: 0, stance });
      f.n += arrived; f.turned += turned;
    }
  }
  if (typeof takePeople === 'function') persecutionFlight(game, flows);
  faithFlight(game, flows);
  // A closed door is remembered by the country whose people were turned away.
  for (const k in flows) {
    const f = flows[k];
    if (f.h && f.turned > Math.max(500, f.c.pop * 0.0002)) {
      addRel(game, f.c.id, f.h.id, -perStep(1.5));
      // The world notices a closed door too, a little (the owner's decision).
      if (typeof addInfamy === 'function') addInfamy(game, f.h.id, perStep(REFUGEES.CLOSED_INFAMY), 'refugees');
    }
  }
  refugeesReturn(game, contested);
  // How many refugees each country shelters, and what share of its people they are.
  for (const c of game.countries) { c.refHosted = 0; c.refDisplaced = 0; }
  for (const p of provs) {
    if (!p.refugees || p.owner < 0) continue;
    const h = game.countries[p.owner];
    for (const k in p.refugees) { const rec = p.refugees[k]; if (rec[1] === p.owner) h.refDisplaced += rec[0]; else h.refHosted += rec[0]; }
  }
  for (const c of game.countries) c.refShare = c.pop > 0 ? c.refHosted / c.pop : 0;
  refugeeNews(game, flows);
  if (game.month % 12 === 0) for (const c of game.countries) {
    const Y = c._ref;
    c.refYear = Y ? { persecuted: Y.persecuted || 0, faith: Y.faith || 0, fled: Y.fled, abroad: Y.abroad, home: Y.home, turned: Y.turned, wall: Y.wall, road: Y.road, back: Y.back, hostedIn: Y.hostedIn, refused: Y.refused || 0, from: Y.from } : null;
    if (Y) {
      const S = game.stats.refugees = game.stats.refugees || { fled: 0, abroad: 0, turned: 0, wall: 0, road: 0, back: 0 };
      for (const k in S) S[k] += Y[k] || 0;
    }
    c._ref = null;
  }
  if (game.month % 12 === 0) tickRefugeeAid(game);
}

// The news: a season of flight from a country at war, a border closed, refugees arriving at our door.
function refugeeNews(game, flows) {
  for (const k in flows) {
    const f = flows[k], c = f.c, h = f.h;
    // Every host is asked what to do with the first wave (stirrings.js); the player who is not asked is told.
    if (h && f.n + f.turned > 500 && (h.id === game.player || !f.persecuted)) {
      const seen = (h._refFirst = h._refFirst || {})[c.id];
      const asked = (seen == null || game.month - seen > 12) && !f.persecuted && typeof stirRefugees === 'function' && stirRefugees(game, h, c, f.n + f.turned);
      if (!asked && h.id === game.player && typeof notify === 'function' && (seen == null || game.month - seen > 12)) notify(game, 'Refugees at Our Border', `${fmtPopPlain(f.n + f.turned)} people ${f.persecuted ? 'fleeing persecution' : 'fleeing the fighting'} in ${c.name} have reached our border this month. Our border is ${REFUGEE_STANCES[f.stance].name.toLowerCase()}: ${REFUGEE_STANCES[f.stance].desc} The choice is on the Peoples tab.`);
      h._refFirst[c.id] = game.month;
    }
    const mine = c.id === game.player || (h && h.id === game.player);
    const seen = (c._refNews && c._refNews[k]) || -99;
    if (game.month - seen < 6) continue;
    const big = f.n + f.turned;
    if (big < (mine ? 2000 : 20000) || big < c.pop * (mine ? 0.0005 : 0.003)) continue;
    (c._refNews = c._refNews || {})[k] = game.month;
    const S = REFUGEE_STANCES[f.stance];
    // A flight across a border big enough to be news is a record: taken in, or turned back at a closed border.
    if (h && typeof chronicle === 'function') chronicle(game, f.stance === 'close' ? 'borderClosed' : 'refugees', [c.id, h.id], clamp(big / Math.max(1, c.pop) * 50, 0.1, 1), { n: Math.round(f.n), turned: Math.round(f.turned), stance: f.stance, persecuted: !!f.persecuted });
    if (f.persecuted) logNews(game, `${fmtPopPlain(f.n)} people fled persecution in ${c.name} for ${h.name} this month.`, mine ? 'bad' : 'info', [c.id, h.id]);
    else if (!h) logNews(game, `War drives ${fmtPopPlain(f.n)} people of ${c.name} from their homes this month; they shelter in safer provinces at home.`, mine ? 'bad' : 'info', [c.id]);
    else if (f.stance === 'close') logNews(game, `${h.name} closes its border to refugees from ${c.name}: ${fmtPopPlain(f.turned)} were turned back this month, and many died at the border.`, mine ? 'bad' : 'info', [c.id, h.id]);
    else logNews(game, `${fmtPopPlain(f.n)} refugees from the war in ${c.name} crossed into ${h.name} this month${f.turned > 1 ? ` (${S.short}: ${fmtPopPlain(f.turned)} turned back)` : ''}.`, mine ? 'bad' : 'info', [c.id, h.id]);
  }
}

// Populations in motion, next step: an aid appeal for refugees. Once a year a country sheltering many
// refugees (REFUGEE_AID.AT of its people) may appeal to the world for help with their keep: a share of a
// basic food basket a year for every refugee. Countries at peace with it and on fair terms answer, each by
// its means (output), its terms with the host, its politics (the authoritarian give less) and its quarrel
// with the country the refugees fled (its enemies give more), never past REFUGEE_AID.CAP of its output.
// The money is real: it leaves the donor's treasury and foreign reserves, arrives in the host's reserves,
// and reaches the refugees' own hands (the laborers' savings in the provinces that shelter them), so they
// buy their bread from the host's farmers. Kept by others, they are resented less: the share of their keep
// paid from abroad lifts up to half of the nationalist stir a large refugee share causes (movements.js).
// Donors earn the host's goodwill (relations). The player chooses whether to appeal and whether to give on
// the Peoples card; AI countries appeal unless proud strongmen with strong nationalists, and give unless in
// a debt crisis or short of foreign currency.
const REFUGEE_AID = {
  AT: 0.015,   // refugees as a share of the host's people before it appeals
  KEEP: 0.3,   // share of a basic food basket a year asked for each refugee
  CAP: 0.002,  // most a donor gives in a year, as a share of its output
  RESENT: 0.5, // share of the native-born's resentment lifted when the whole keep is paid from abroad
  REL: 6,      // relations a donor gains with the host for a gift of a tenth or more of what it asked
};
function refugeeAppeals(game, c) {
  if (c.refAppeal != null) return !!c.refAppeal;
  const nat = c.movements && c.movements.nationalist ? c.movements.nationalist.support : 0;
  return !(c.ideo && c.ideo.auth > 0.5 && nat > 15);
}
function refugeeGives(game, d) {
  if (d.refGive != null) return !!d.refGive;
  return !(d.debt && d.debt.crisis > 0) && ((d.econ && d.econ.reserves) || 0) > 0;
}
// What a host asks for in a year, in billions.
function refugeeAidNeed(c) { return yearlyOf((c.refHosted || 0) * ((c.econ && c.econ.cost && c.econ.cost.basic) || 0.12)) * REFUGEE_AID.KEEP / 1e6; }
// Share of the refugees' keep paid from abroad in the last year (0-1), which softens the resentment.
function refugeeAidCover(c) { return c.refAidCover || 0; }
function setRefugeeAid(game, c, key, v) {
  if (key !== 'refAppeal' && key !== 'refGive') return { ok: false, msg: 'Unknown choice.' };
  c[key] = v == null ? null : !!v;
  const what = key === 'refAppeal' ? (v == null ? 'We appeal for refugee aid as our politics point' : v ? 'We will appeal for aid when we shelter many refugees' : 'We will not ask the world for refugee aid')
    : (v == null ? 'We answer refugee appeals as our politics and purse point' : v ? 'We will answer appeals for refugee aid' : 'We will refuse appeals for refugee aid');
  return { ok: true, msg: what + '.' };
}
function tickRefugeeAid(game) {
  const R = REFUGEE_AID, alive = game.countries.filter(o => o.alive && o.econ);
  for (const c of game.countries) c.refAidCover = 0;
  for (const h of alive) {
    if ((h.refShare || 0) < R.AT || !refugeeAppeals(game, h)) continue;
    const need = refugeeAidNeed(h);
    if (!(need > 0)) continue;
    // Where the refugees are, and the country most of them fled.
    let N = 0;
    const places = [], from = {};
    for (const p of game.world.provinces) {
      if (p.owner !== h.id || !p.refugees) continue;
      let n = 0;
      for (const k in p.refugees) { const rec = p.refugees[k]; if (rec[1] !== h.id) { n += rec[0]; from[rec[1]] = (from[rec[1]] || 0) + rec[0]; } }
      if (n > 0 && (p.pops.laborers || 0) >= 1) { places.push([p, n]); N += n; }
    }
    let origin = null, most = 0;
    for (const id in from) if (from[id] > most && game.countries[id]) { most = from[id]; origin = game.countries[id]; }
    const donors = [];
    let W = 0;
    for (const d of alive) {
      if (d === h || d === origin || (d.refShare || 0) >= R.AT || warBetween(game, d.id, h.id) || !refugeeGives(game, d)) continue;
      const rel = relation(game, d.id, h.id);
      if (rel < 0) continue;
      const foe = origin && origin.alive && (warBetween(game, d.id, origin.id) || relation(game, d.id, origin.id) < -30);
      const w = d.gdp * clamp((rel + 20) / 100, 0, 1) * (1 - 0.5 * Math.max(0, (d.ideo && d.ideo.auth) || 0)) * (foe ? 1.5 : 1);
      if (w > 0) { donors.push([d, w]); W += w; }
    }
    let got = 0;
    const gave = [];
    for (const [d, w] of donors) {
      // Never past its cap, nor past the foreign currency it holds (a gift abroad is paid in world money).
      const amt = Math.min(need * w / W, (d.gdpNom || d.gdp) * R.CAP, Math.max(0, d.econ.reserves || 0));
      if (!(amt > 0)) continue;
      adjustTreasury(game, d, -amt);
      d.econ.reserves -= amt; h.econ.reserves += amt;
      got += amt; gave.push([d, amt]);
      if (amt > need * 0.1) addRel(game, d.id, h.id, R.REL);
      d.refAidGiven = { month: game.month, to: h.id, amt };
    }
    // The money reaches the refugees: the laborers' savings in the provinces that shelter them.
    if (got > 0 && N > 0) for (const [p, n] of places) { p.wealth = p.wealth || {}; p.wealth.laborers = (p.wealth.laborers || 0) + got * 1e6 * (n / N) / p.pops.laborers; }
    gave.sort((a, b) => b[1] - a[1]);
    h.refAidCover = clamp(got / need, 0, 1);
    h.refAid = { month: game.month, need, got, donors: gave.slice(0, 4).map(([d, a]) => [d.id, a]), origin: origin ? origin.id : null };
    const names = gave.slice(0, 3).map(([d]) => d.name).join(', ') + (gave.length > 3 ? ' and others' : '');
    if (got > 0) logNews(game, `${h.name} appeals for help with the ${fmtPopPlain(h.refHosted)} refugees it shelters; ${names} send $${got.toFixed(2)}B.`, 'info', [h.id, ...gave.slice(0, 3).map(([d]) => d.id)]);
    if (isPlayer(game, h)) notify(game, 'Aid for the Refugees', got > 0 ? `We appealed for help with the refugees we shelter. ${names} sent $${got.toFixed(2)}B of the $${need.toFixed(2)}B a year their keep costs. It reaches the refugees' hands, and the native-born resent them less while others pay.` : 'We appealed for help with the refugees we shelter, but no one answered.');
    for (const [d, amt] of gave) if (isPlayer(game, d)) notify(game, 'Refugee Aid Sent', `${h.name} appealed for help with the ${fmtPopPlain(h.refHosted)} refugees it shelters${origin ? ` from ${origin.name}` : ''}. We sent $${amt.toFixed(2)}B from the treasury and our foreign reserves, and ${h.name} will remember it. We can refuse such appeals on the Peoples tab.`);
  }
}
