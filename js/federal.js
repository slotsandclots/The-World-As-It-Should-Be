'use strict';
// Internal structure: province designations, separatism and federations.
//
// p.designation: null | 'sez' | 'autonomous' | 'colonial'
// p.state: id of the former nation a federal state came from (or a region index for a federalized nation)
// c.federal: true for federations; c.separatists = { key: { support, radicalism, leaderId } }

const DESIGNATIONS = registerActionTable('designation', {
  sez: {
    name: 'Special Economic Zone', short: 'SEZ', money: 0.002, wait: (game, c) => mandateWait(game, c, 24), max: 3, tax: 0.4, prod: 1.12, buildCost: 0.7,
    desc: 'Low taxes and light rules draw investment: buildings here are 12% more productive and 30% cheaper to build, and capital flows here first. Income taxes are only 40% of normal. Workers elsewhere resent it. Setting it up costs 0.2% of GDP (customs posts, roads); every 24 months per province.',
    targetKey: p => p && p.id,
    check: (game, c, p) => (!p || p.owner !== c.id ? 'Not our province.' : p.designation === 'sez' ? 'Current designation.' : sezCount(game, c) >= 3 ? 'We can run at most 3 special economic zones.' : null),
    run(game, c, p) { p.designation = 'sez'; return `${p.name} becomes a special economic zone.`; },
  },
  autonomous: {
    name: 'Autonomous Region', short: 'Autonomy', wait: (game, c) => mandateWait(game, c, 24),
    desc: 'Local self-rule: its own rulers govern the province, so none of it is left ungoverned: the separatists lose the ground that distance, a thin administration and foreign rule give them, and weak control there breeds no unrest. But the centre\'s control is at most 65%: it collects about four fifths of the taxes, enlists as many of the men and its police reach as many of the people. Every 24 months per province.',
    targetKey: p => p && p.id,
    check: (game, c, p) => (!p || p.owner !== c.id ? 'Not our province.' : p.designation === 'autonomous' ? 'Current designation.' : null),
    run(game, c, p) { p.designation = 'autonomous'; return `${p.name} becomes an autonomous region.`; },
  },
  colonial: {
    name: 'Colonial Administration', short: 'Colony', wait: (game, c) => mandateWait(game, c, 24), rawProd: 1.25, onlyNonCore: true,
    desc: 'Extraction above all: farms, mines and wells produce 25% more and the state rules directly (control +12). Its people who are not of our culture become subjects, not citizens: barred from office and from the vote, whatever our citizenship law says. Their grievance rises, and with it unrest and support for the separatists; and with the offices closed to them, only our own people there fill the posts, so the administration is thin where few of ours live (which can cost more control than direct rule adds). Every 24 months per province.',
    targetKey: p => p && p.id,
    check: (game, c, p) => (!p || p.owner !== c.id ? 'Not our province.' : p.designation === 'colonial' ? 'Current designation.' : p.core === c.id ? 'Only conquered land can be run as a colony.' : null),
    run(game, c, p) { p.designation = 'colonial'; return `${p.name} becomes a colonial administration.`; },
  },
});
const DESIGNATION_KEYS = Object.keys(DESIGNATIONS);

function designationOf(p) { return p.designation ? DESIGNATIONS[p.designation] : null; }
function provProdFactor(p, def) {
  const d = designationOf(p);
  if (!d) return 1;
  if (d.prod) return d.prod;
  if (d.rawProd && def.kind !== 'Industry' && def.kind !== 'Services') return d.rawProd;
  return 1;
}
function sezCount(game, c) { return game.world.provinces.filter(p => p.owner === c.id && p.designation === 'sez').length; }

function designationActionList(game, c, p) {
  return listActions(game, c, DESIGNATIONS, p, { scope: 'designation' });
}

function setDesignation(game, pid, key) {
  const c = game.countries[game.player], p = game.world.provinces[pid];
  if (!p || p.owner !== c.id) return { ok: false, msg: 'Not our province.' };
  if (!key) { p.designation = null; return { ok: true, msg: `${p.name} returns to ordinary administration.` }; }
  return performAction(game, c, DESIGNATIONS, key, p, { scope: 'designation' });
}

// ------------------------------------------------------------------ separatism

// Regions with their own identity: unintegrated conquests, grouped by original owner,
// and the states of a federation.
function separatistRegions(game, c) {
  const regions = {};
  for (const p of game.world.provinces) {
    if (p.owner !== c.id || p.id === c.capital) continue;
    let key = null;
    if (p.core !== undefined && p.core >= 0 && p.core !== c.id) key = 'c' + p.core;
    else if (c.federal && p.state !== undefined && p.state !== null) key = 's' + p.state;
    if (!key) continue;
    (regions[key] = regions[key] || { key, provs: [], core: p.core !== c.id ? p.core : null, state: p.state }).provs.push(p);
  }
  return Object.values(regions);
}

function regionName(game, c, r) {
  if (r.core != null) return game.countries[r.core].name;
  const capital = r.provs.slice().sort((a, b) => b.pop - a.pop)[0];
  return capital.name;
}

// What a region's support for independence is heading to, and why: { target, parts: [[label, points]] }.
// Its ground is control (control.js, step 3): the share of the region nobody governs, from the distance to
// the capital (or the state's seat), an administration spread thin, a conquest not yet integrated and a
// people of another culture or faith. A movement grows where the state is absent; where the state holds a
// region in full it has only the people's own reasons (poverty, grievance, a homeland across the border,
// an unpopular government). This takes the place of the fixed level for conquered land that fell with the
// years, the fixed level for a federal state, and the designations' multipliers: an autonomous region is
// governed by its own rulers, so it has no ungoverned ground, and a colonial administration holds its
// subjects more tightly while it makes them subjects (their grievance, peoples.js).
function separatistWhy(game, c, r) {
  let pop = 0, sol = 0, gr = 0;
  for (const p of r.provs) { pop += p.pop; sol += provinceSol(p) * p.pop; gr += (p.grievance || 0) * p.pop; }
  if (pop <= 0) return null;
  sol /= pop; gr /= pop;
  const ground = typeof sepGroundOver === 'function' ? sepGroundOver(r.provs) : 0;
  const parts = [[`Weak control: ${Math.round(ground * 100)}% of the region is ungoverned`, ground * CONTROL.SEP_GROUND]];
  if (r.core != null && game.countries[r.core].alive && getNeighbors(game, c.id).includes(r.core)) parts.push(['A homeland next door', 12]);
  parts.push(['Poverty', Math.max(0, 32 - sol) * 0.8], [c.approval >= 50 ? 'A popular government' : 'An unpopular government', -(c.approval - 50) * 0.2], ["Minorities' grievance", gr * 40]);
  const ml = c.movements && c.movements.minority;
  if (ml) parts.push(['The minority movement', ml.support * ml.radicalism / 100 * 0.6]);
  let t = parts.reduce((a, x) => a + x[1], 0);
  // In a federation the states govern themselves in much: half of every cause is answered at home.
  if (c.federal) { parts.push(['A federation: the states govern themselves', -t * 0.5]); t *= 0.5; }
  return { target: t, parts, ground };
}

// The same in a sentence, largest causes first ("Why: weak control: 22% of the region is ungoverned +33, poverty +6").
function separatistWhyText(game, c, r) {
  const w = separatistWhy(game, c, r);
  if (!w) return '';
  const parts = w.parts.filter(x => Math.abs(x[1]) >= 1).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 4);
  return parts.length ? `Why: ${parts.map(x => `${x[0].charAt(0).toLowerCase() + x[0].slice(1)} ${x[1] > 0 ? '+' : '−'}${Math.round(Math.abs(x[1]))}`).join(', ')}; it is heading for ${Math.round(clamp(w.target, 0, 95))}%.` : `It is heading for ${Math.round(clamp(w.target, 0, 95))}%.`;
}

function tickSeparatism(game, c) {
  c.separatists = c.separatists || {};
  const regions = separatistRegions(game, c);
  const keys = new Set(regions.map(r => r.key));
  for (const k in c.separatists) if (!keys.has(k)) delete c.separatists[k];
  for (const r of regions) {
    const s = c.separatists[r.key] = c.separatists[r.key] || { support: 10, radicalism: 20, leaderId: null };
    const w = separatistWhy(game, c, r);
    if (!w) continue;
    s.support += (clamp(w.target, 0, 95) - s.support) * 0.04;
    const repressive = c.policy.police > 3.5 || c.freedom < 30;
    s.radicalism += (clamp(s.support * 0.9 + (repressive ? 12 : 0) + (s.angry || 0), 0, 100) - s.radicalism) * 0.04;
    s.angry = (s.angry || 0) * 0.95;
    // Secession: the government can concede autonomy, let them go, or fight a war of secession.
    if (s.support > 55 && s.radicalism > 65 && game.rng.chance(0.015)) {
      if (typeof triggerSecession === 'function') triggerSecession(game, c, r);
      else secede(game, c, r);
    }
  }
}

function secede(game, c, r) {
  const name = regionName(game, c, r);
  delete c.separatists[r.key];
  if (r.core != null) {
    const N = game.countries[r.core];
    const res = releaseNation(game, c.id, r.core, { gov: N.alive ? N.gov : rngGov(game) });
    if (!res.ok) return;
    adjust(c, { stability: -10, legitimacy: -8 });
    logNews(game, `${name} breaks away from ${c.name}!`, 'gov', [c.id, r.core]);
    if (c.id === game.player) notify(game, `${name} Secedes`, `Separatists have taken control of ${r.provs.length} province${r.provs.length > 1 ? 's' : ''} and declared ${N.alive ? 'their return to ' + N.name : 'the rebirth of ' + N.name}. Granting autonomy or integrating land faster might have kept them.`);
  }
}

function rngGov(game) { const W = eraOf(game).govWeights; return game.rng.weighted(GOV_ORDER, k => W[k] || 0); }

const SEPARATISM_ACTIONS = registerActionTable('separatism', {
  autonomy: {
    name: 'Grant autonomy', wait: (game, c) => mandateWait(game, c, 24),
    desc: 'Make every province of the region autonomous: its own rulers govern it, so none of it is left ungoverned and the movement loses that ground (and cools at once); but the state\'s control there is capped at 65%: it collects fewer taxes and enlists fewer soldiers. Every 24 months per region.',
    targetKey: r => r && r.key,
    check: (game, c, r) => (!r || !(c.separatists && c.separatists[r.key]) ? 'The movement is gone.' : null),
    run(game, c, r) {
      const s = c.separatists[r.key], name = regionName(game, c, r);
      for (const p of r.provs) p.designation = 'autonomous';
      s.radicalism *= 0.6;
      return `${name} becomes an autonomous region.`;
    },
  },
  suppress: {
    name: 'Suppress', money: 0.001, wait: (game, c) => mandateWait(game, c, 12),
    desc: 'Arrest the leaders (0.1% of GDP for the police): support falls as far as the police reach there (the state\'s control of the region), but their anger builds, freedom suffers and the intelligentsia objects. Every 12 months per region.',
    targetKey: r => r && r.key,
    check: (game, c, r) => (!r || !(c.separatists && c.separatists[r.key]) ? 'The movement is gone.' : null),
    run(game, c, r) {
      const s = c.separatists[r.key], name = regionName(game, c, r);
      // The police arrest whom they can reach: as far as the state holds the region (control, step 2).
      const bite = typeof biteOver === 'function' ? biteOver(r.provs) : 1;
      s.support *= 1 - 0.25 * bite; s.angry = (s.angry || 0) + 15;
      adjust(c, { freedom: -5, intelligentsia: -4 });
      return bite < 0.6 ? `The police reach only part of ${name}: some separatist leaders are arrested, the rest go to ground.` : `Separatist leaders in ${name} are arrested.`;
    },
  },
  referendum: {
    name: 'Hold a referendum', wait: (game, c) => mandateWait(game, c, 60),
    desc: 'Let them vote. If more than half support independence, the region leaves peacefully; if not, the movement loses its fire. The risk of losing is the cost; once in five years per region.',
    targetKey: r => r && r.key,
    check: (game, c, r) => (!r || !(c.separatists && c.separatists[r.key]) ? 'The movement is gone.' : r.core == null ? 'Only regions with a homeland can vote on independence.' : null),
    run(game, c, r) {
      const s = c.separatists[r.key], name = regionName(game, c, r);
      const yes = clamp(s.support / 100 + game.rng.normal() * 0.06, 0, 1);
      if (yes > 0.5 && r.core != null) {
        const N = game.countries[r.core];
        releaseNation(game, c.id, r.core, { gov: N.alive ? N.gov : c.gov });
        adjust(c, { legitimacy: 5 });
        addRel(game, c.id, r.core, 30);
        return `${name} votes ${(yes * 100).toFixed(0)}% for independence and leaves peacefully.`;
      }
      s.support *= 0.5; s.radicalism *= 0.4;
      adjust(c, { legitimacy: 4 });
      return `${name} votes ${(yes * 100).toFixed(0)}% for independence: the union holds.`;
    },
  },
});

// AI governments answer a stirring, radical separatist movement by the player's rules (SEPARATISM_ACTIONS:
// the same costs and waits). Free, liberal governments grant the region autonomy; closed or authoritarian ones
// arrest the leaders. A referendum, which can lose the region, is left to the player.
const AI_SEPARATISM = { CONSIDER: 0.05, SUPPORT: 35, RADICAL: 50, AUTH: 0.3 };

function aiSeparatistChoice(game, c, r, s) {
  if (!s || s.support < AI_SEPARATISM.SUPPORT || s.radicalism < AI_SEPARATISM.RADICAL) return null;
  const can = id => !checkAction(game, c, SEPARATISM_ACTIONS[id], r, { scope: 'separatism' });
  const hard = GOVS[c.gov].elections !== 'free' || ((c.ideo && c.ideo.auth) || 0) > AI_SEPARATISM.AUTH;
  if (hard) return can('suppress') ? 'suppress' : null;
  if (!r.provs.every(p => p.designation === 'autonomous') && can('autonomy')) return 'autonomy';
  return null;
}

function aiSeparatists(game, c) {
  if (!c.separatists) return;
  for (const r of separatistRegions(game, c)) {
    const s = c.separatists[r.key];
    if (!s || !game.rng.chance(AI_SEPARATISM.CONSIDER)) continue;
    const id = aiSeparatistChoice(game, c, r, s);
    if (!id) continue;
    const res = performAction(game, c, SEPARATISM_ACTIONS, id, r, { scope: 'separatism' });
    if (res.ok) logNews(game, `${c.name}: ${res.msg}`, 'gov', [c.id]);
  }
}

// AI governments designate provinces by the player's rules (DESIGNATIONS: the same costs and waits). A closed or
// authoritarian government puts quiet conquered land (its separatists under 30% support) under colonial
// administration: more extraction under direct rule, at the price of a people made subjects (their grievance,
// unrest and separatism: peoples.js, citizenshipIn).
const AI_DESIGNATE = { CONSIDER: 0.02, QUIET: 30, AUTH: 0.3 };

function aiDesignations(game, c) {
  if (!game.rng.chance(AI_DESIGNATE.CONSIDER)) return;
  const hard = GOVS[c.gov].elections !== 'free' || ((c.ideo && c.ideo.auth) || 0) > AI_DESIGNATE.AUTH;
  if (!hard) return;
  const regions = separatistRegions(game, c);
  const quiet = p => { const r = regions.find(x => x.provs.includes(p)); const s = r && c.separatists && c.separatists[r.key]; return !s || s.support < AI_DESIGNATE.QUIET; };
  const p = (c._provs || provincesOf(game, c.id)).filter(x => x.core !== c.id && !x.designation && x.occ == null && quiet(x)).sort((a, b) => b.pop - a.pop)[0];
  if (!p) return;
  const res = performAction(game, c, DESIGNATIONS, 'colonial', p, { scope: 'designation' });
  if (res.ok) logNews(game, `${c.name}: ${res.msg}`, 'gov', [c.id]);
}

function separatismActionList(game, c, r) {
  return listActions(game, c, SEPARATISM_ACTIONS, r, { scope: 'separatism' });
}

function separatismAction(game, key, action) {
  const c = game.countries[game.player];
  const r = separatistRegions(game, c).find(x => x.key === key);
  const s = c.separatists && c.separatists[key];
  if (!r || !s) return { ok: false, msg: 'The movement is gone.' };
  return performAction(game, c, SEPARATISM_ACTIONS, action, r, { scope: 'separatism' });
}

// ------------------------------------------------------------------ federations

function federalFormal(c, formal) {
  if (!c.federal) return formal;
  if (formal.startsWith('Federated Councils of ')) return 'Federal ' + formal.slice('Federated '.length);
  if (/^(Republic|Kingdom|Realm|Empire|State|Holy State|People's Republic|Grand Duchy|Directorate|Merchant Republic|Corporate Directorate) of /.test(formal)) return 'Federal ' + formal;
  return formal + ' Federation';
}

function federateCheck(game, b) {
  if (b.type !== 'confederation') return 'Only a confederation can become a federation.';
  const L = game.countries[b.leader];
  for (const m of b.members) {
    if (m === b.leader) continue;
    const o = game.countries[m];
    if (relation(game, m, b.leader) < 50) return `${o.name} does not trust ${L.name} enough (relations below 50).`;
    const sameFamily = (GOVS[o.gov].elections === 'free') === (GOVS[L.gov].elections === 'free');
    if (!sameFamily) return `${o.name}'s system is incompatible with ${L.name}'s.`;
  }
  return null;
}

// The confederation's members merge into its leader as federal states.
function federate(game, b) {
  const L = game.countries[b.leader];
  const members = b.members.filter(m => m !== b.leader);
  for (const p of game.world.provinces) if (p.owner === L.id && p.state == null) p.state = L.id;
  for (const m of members) {
    const o = game.countries[m];
    for (const x of subjectsOf(game, m)) x.overlord = L.id;
    for (const p of provincesOf(game, m)) {
      transferProvince(game, p.id, L.id);
      p.core = L.id; p.conquered = null; p.state = m;
    }
    logNews(game, `${o.name} joins the ${federalFormal(Object.assign({}, L, { federal: true }), formalName(L))} as a federal state.`, 'gov', [L.id, m]);
  }
  L.federal = true;
  adjust(L, { legitimacy: 8, stability: 5 });
  dissolveBloc(game, b);
  logNews(game, `The ${b.name} becomes the ${formalName(L)}.`, 'gov', [L.id, ...members]);
  if (members.includes(game.player)) game.pending.push({ type: 'gameover', reason: `Our nation has merged into the ${formalName(L)} as a federal state. You can choose another nation in this world.` });
  game.mapDirty = true;
}

function playerFederate(game, blocId) {
  const c = game.countries[game.player], b = blocById(game, blocId);
  return performAction(game, c, FEDERAL_ACTIONS, 'federate', b, { scope: 'federal' });
}

// Split a large unitary nation into federal regions.
function federalize(game, c) {
  const provs = provincesOf(game, c.id);
  const k = clamp(Math.round(provs.length / 5), 2, 6);
  const rng = makeRng(game.seed + '|fed' + c.id);
  let centers = rng.shuffle(provs).slice(0, k).map(p => [p.lx, p.ly]);
  let assign = new Map();
  for (let it = 0; it < 6; it++) {
    for (const p of provs) {
      let best = 0, bd = Infinity;
      centers.forEach((ct, i) => { const d = (p.lx - ct[0]) ** 2 + (p.ly - ct[1]) ** 2; if (d < bd) { bd = d; best = i; } });
      assign.set(p.id, best);
    }
    centers = centers.map((ct, i) => {
      const ps = provs.filter(p => assign.get(p.id) === i);
      return ps.length ? [ps.reduce((s, p) => s + p.lx, 0) / ps.length, ps.reduce((s, p) => s + p.ly, 0) / ps.length] : ct;
    });
  }
  for (const p of provs) if (p.state == null) p.state = 1000 + c.id * 10 + assign.get(p.id);
  c.federal = true;
}

const FEDERAL_ACTIONS = registerActionTable('federal', {
  federalize: {
    name: 'Federalize the nation', wait: (game, c) => mandateWait(game, c, 60),
    desc: 'Divide the nation into self-governing states: separatism halves, stability +4 and legitimacy +5, but tax collection falls 5%. The constitution can be changed again only after five years.',
    check: (game, c) => (c.federal ? 'Already a federation.' : c.provinceCount < 6 ? 'Too small to federalize (needs 6 provinces).' : constitutionWait(game, c)),
    run(game, c) { federalize(game, c); adjust(c, { stability: 4, legitimacy: 5 }); return `The ${formalName(c)} is proclaimed.`; },
  },
  centralize: {
    name: 'Centralize the state', wait: (game, c) => mandateWait(game, c, 60),
    desc: 'Abolish the federal states. Taxes recover, but stability −8 and the old states remember. The constitution can be changed again only after five years.',
    check: (game, c) => (!c.federal ? 'Not a federation.' : constitutionWait(game, c)),
    run(game, c) {
      c.federal = false; adjust(c, { stability: -8 });
      for (const p of provincesOf(game, c.id)) if (p.state != null && p.state >= 1000) p.state = null;
      return `The federation is abolished. ${c.name} is a unitary state again.`;
    },
  },
  federate: {
    name: 'Propose federation', money: 0.002,
    desc: 'Merge every member into one federal state led by us (0.2% of GDP for the constitutional convention). Every member must trust us (relations 50+) and share our kind of system.',
    targetKey: b => b && b.id,
    check: (game, c, b) => (!b || b.leader !== c.id ? 'Only the leader can propose federation.' : federateCheck(game, b)),
    run(game, c, b) { federate(game, b); return `The ${formalName(c)} is born.`; },
  },
});

// Federalizing and centralizing share one wait: the constitution is not remade back and forth.
function constitutionWait(game, c) {
  const w = Math.max(actionWait(game, c, FEDERAL_ACTIONS.federalize, null, { scope: 'federal' }), actionWait(game, c, FEDERAL_ACTIONS.centralize, null, { scope: 'federal' }));
  return w > 0 ? actionWaitText(w) : null;
}

function federalActionCheck(game, c, id, target) {
  return checkAction(game, c, FEDERAL_ACTIONS[id], target, { scope: 'federal' });
}

function federalAction(game, action) {
  return performAction(game, game.countries[game.player], FEDERAL_ACTIONS, action, null, { scope: 'federal' });
}

function tickFederal(game) {
  for (const c of game.countries) {
    if (!c.alive) continue;
    tickSeparatism(game, c);
    if (c.id !== game.player) { aiSeparatists(game, c); aiDesignations(game, c); }
  }
  // AI confederations occasionally federate.
  for (const b of (game.blocs || []).slice()) {
    if (b.type !== 'confederation' || b.leader === game.player || b.members.includes(game.player)) continue;
    if (game.month - b.founded > 120 && game.rng.chance(0.002) && !federateCheck(game, b)) federate(game, b);
  }
}
