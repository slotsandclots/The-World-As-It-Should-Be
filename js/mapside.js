'use strict';
// The map comes first (ROADMAP, "Windows instead of tabs", steps 2 and 3; the owner's decision, December 2026).
// Two things live here, both interface only:
//  1. The panel on the left: a nation or province clicked on the map opens in a panel of its own on the left of
//     the map, and the right-hand panel stays on the page the player had open (two screens at once). Close it with
//     ✕, Escape, or a click on empty sea; clicking another nation replaces it; it refreshes on the tick.
//  2. Trouble on the map: famine, hunger, failed harvests, restless provinces, movements in the streets,
//     separatist regions, enemy occupation and shortages of the staples show as markers on the provinces where
//     they happen. A click opens a small card there, with what can be done about it (the actions themselves,
//     or the window that holds the control).
//  3. Marks on the Control map (ROADMAP 13g): in the Control map mode every province held below the level
//     at which taxes are collected in full carries a small mark for the biggest thing holding it back (the
//     road to the capital, a thin administration, a conquest, a people who do not belong, separatists, the
//     mood, its status), ringed in red where control is slipping; a click on the province opens it. Where one
//     of our own provinces is slipping, a trouble marker says so in every map mode, with what has grown.
// Nothing here changes the game state except through the same actions the pages use (UI.handleAct).

const MS_PANEL_W = 380;

// What each kind of trouble looks like on the map: its glyph and how it is named.
const MS_KINDS = {
  famine: { glyph: 'wheat', name: 'Famine' },
  hunger: { glyph: 'wheat', name: 'Hunger' },
  harvest: { glyph: 'wheat', name: 'Bad harvest' },
  unrest: { glyph: 'flame', name: 'Unrest' },
  streets: { glyph: 'flame', name: 'In the streets' },
  movement: { glyph: 'flame', name: 'A movement organizes' },
  separatists: { glyph: 'flag', name: 'Separatists' },
  occupied: { glyph: 'swords', name: 'Occupied' },
  shortage: { glyph: 'bowl', name: 'Shortage' },
  inputs: { glyph: 'crate', name: 'Factories short' },
  regime: { glyph: 'flag', name: 'Remaking the state' },
  removal: { glyph: 'swords', name: 'Police and soldiers at work' },
  crackdown: { glyph: 'swords', name: 'A crackdown' },
  purge: { glyph: 'swords', name: 'A general strikes' },
  control: { glyph: 'slip', name: 'Control slipping' },
  rising: { glyph: 'swords', name: 'A colony rises' },
  colonyLabor: { glyph: 'crate', name: 'Worked to death' },
};
// The mark for each cause of weak control (control.js, controlMainCause), on the Control map.
const MS_CAUSE_GLYPH = { distance: 'road', admin: 'quill', conquest: 'chain', separatism: 'flag', culture: 'people', faith: 'people', unrest: 'flame', grievance: 'flame', autonomous: 'crown', occupied: 'swords' };
const MS_CAUSE_NAME = { distance: 'far from the capital', admin: 'the administration spread thin', conquest: 'a conquest not yet integrated', separatism: 'separatists', culture: 'a people of another culture', faith: 'a people of another faith', unrest: 'unrest', grievance: "its minorities' grievance", autonomous: 'autonomous: local rulers govern', occupied: 'occupied by the enemy' };
// Our own provinces whose control is slipping worth a marker: the worst few.
const MS_CONTROL = { max: 4 };
// Where each movement organizes: the province with most of the classes it grows from (movements.js, MOVEMENTS.support).
const MS_MOVEMENT_BASE = { labor: ['workers', 'laborers'], agrarian: ['peasants'], liberal: ['clerks', 'capitalists'], nationalist: ['soldiers', 'officials'], clerical: ['clergy'], monarchist: ['landowners'] };
// Factory inputs worth a marker: under this share of demand met, the worst few.
const MS_INPUTS = { below: 0.6, max: 2 };
const MS_COLORS = { bad: '#a3301d', warn: '#b8730f' };
// Province unrest (0–100, balance.js provinceUnrest) worth a marker, and worth a red one (revolts above 55).
const MS_UNREST = { warn: 40, bad: 55, max: 4 };

// The troubles of a nation, by province: [{ prov, kind, level, title, text, acts: [html] }].
function mapTroubles(game, c) {
  const out = [];
  if (!game || !c || !c.alive) return out;
  const provs = game.world.provinces.filter(p => p.owner === c.id && p.pops);
  const add = (p, kind, level, title, text, acts) => { if (p) out.push({ prov: p.id, kind, level, title, text, acts: acts || [] }); };
  const wincard = (tab, has, label, title) => `<button class="micro" data-act="wincard" data-tab="${tab}" data-has="${esc(has)}" title="${esc(title || '')}">${label}</button>`;
  const relief = () => {
    if (typeof famineRelief !== 'function') return [];
    const cur = famineRelief(game, c), auto = !c.famineRelief;
    const b = (k, label) => `<button class="micro${(auto ? k === 'auto' : cur === k) ? ' primary' : ''}" data-act="famrelief" data-s="${k}" title="${esc(k === 'auto' ? 'Choose by our politics and purse, as other countries do' : FAMINE_RELIEF[k].desc)}">${label}</button>`;
    return [b('buy', 'Buy grain'), b('requisition', 'Requisition'), b('none', 'Do nothing'), b('auto', 'By our politics')];
  };
  const why = { drought: 'drought', blight: 'blight', floods: 'floods', war: 'the war', 'no money for imports': 'no money to buy grain abroad' };

  // Hunger: famine, the poor going hungry, failed harvests (famine.js, society.js).
  for (const p of provs) {
    if (p.famine) add(p, 'famine', 'bad', `Famine in ${p.name}`, `Since ${gameDate(game, p.famine.since)}, from ${why[p.famine.cause] || p.famine.cause}: ${fmtPop(p.famine.dead || 0)} dead so far. The poor get ${pct(poorFood(p))} of their basic food. Relief:`, relief());
    else if ((p.hunger || 0) >= 0.5) add(p, 'hunger', 'warn', `Hunger in ${p.name}`, `The poor get ${pct(poorFood(p))} of their basic food; hunger stands at ${Math.round(p.hunger / FAMINE.AT * 100)}% of the famine line. Relief, if it comes to famine:`, relief());
    if (p.harvest && !p.famine) add(p, 'harvest', 'warn', `Bad harvest in ${p.name}`, `${p.harvest.cause === 'drought' ? 'Drought' : p.harvest.cause === 'blight' ? 'Blight' : 'Floods'}: its farms grow ${pct(p.harvest.loss)} less for ${Math.max(1, Math.round(p.harvest.months))} more month${Math.round(p.harvest.months) === 1 ? '' : 's'}. Grain stockpiles soften the next one.`,
      [wincard('economy', '[data-card="stockpiles"]', 'Stockpiles', 'The strategic stockpiles, in a window')]);
  }

  // Unrest: the most restless provinces, and the movement that would lead them.
  const stirring = typeof MOVEMENT_KEYS !== 'undefined' && c.movements ? MOVEMENT_KEYS.filter(k => c.movements[k]).sort((a, b) => c.movements[b].support * c.movements[b].radicalism - c.movements[a].support * c.movements[a].radicalism) : [];
  const movActs = k => k && typeof movementActionList === 'function' ? movementActionList(game, c, k).map(({ a, reason }) => UI.compactActionBtn(c, 'move', a, reason, `data-k="${k}"`, { cls: 'micro', showCost: false })) : [];
  const unrestActs = [wincard('economy', '[data-policy="police"]', 'Police budget', 'The police and security budget, in a window'), wincard('politics', '.card[data-map-mode="unrest"]', 'Movements', 'The political movements, in a window')];
  const restless = provs.map(p => [p, provinceUnrest(game, p)]).filter(([, u]) => u >= MS_UNREST.warn).sort((a, b) => b[1] - a[1]).slice(0, MS_UNREST.max);
  for (const [p, u] of restless) {
    const causes = (p._unrestWhy || []).slice(0, 3).map(x => String(x[0]).toLowerCase()).join(', ');
    add(p, 'unrest', u >= MS_UNREST.bad ? 'bad' : 'warn', `Unrest in ${p.name}: ${Math.round(u)}`, `${u >= MS_UNREST.bad ? 'High enough for revolt. ' : ''}${causes ? `Its causes: ${causes}. ` : ''}${p.unrestRel ? `Its people are ${(p.unrestRel).toFixed(1)}× as restless as the nation's.` : ''}`, unrestActs);
  }
  // A movement large and radical enough to act (movementStirring) organizes where its people are; one that has
  // taken to the streets marches in the capital.
  for (const k of stirring) {
    const m = c.movements[k];
    const out = typeof movementWarned === 'function' && movementWarned(game, m);
    if (!out && !(typeof movementStirring === 'function' && movementStirring(c, k))) continue;
    const base = MS_MOVEMENT_BASE[k];
    const where = out || !base ? provs.find(p => p.id === c.capital) || provs[0]
      : provs.slice().sort((a, b) => base.reduce((s2, t) => s2 + (b.pops[t] || 0), 0) - base.reduce((s2, t) => s2 + (a.pops[t] || 0), 0))[0];
    const demand = `Its demand: ${esc(demandText(c, k))}.`;
    if (out) add(where, 'streets', 'bad', `${MOVEMENTS[k].name} in the streets`, `${Math.round(m.support)}% support, radicalism ${Math.round(m.radicalism)}. While stability is below ${UPRISING.stability} it can try to seize power. ${demand}`, movActs(k));
    else add(where, 'movement', 'warn', `${MOVEMENTS[k].name} organizes here`, `${Math.round(m.support)}% support, radicalism ${Math.round(m.radicalism)}, strongest among the ${base ? base.map(t => POP_TYPES[t].name.toLowerCase()).join(' and ') : 'people'} of ${esc(where.name)}. At ${UPRISING.support}% and radicalism ${UPRISING.radicalism} it takes to the streets. ${demand}`, movActs(k));
  }

  // A bid to remake the state (regimebid.js), marked on the capital: preparing, or consolidating while people leave.
  const RB = c.regimeBid;
  if (RB && typeof regimeBidLine === 'function') {
    const cap = provs.find(p => p.id === c.capital) || provs[0];
    const left = RB.fled ? RB.fled.clerks + RB.fled.capitalists : 0;
    add(cap, 'regime', RB.stage === 'prepare' ? 'warn' : 'bad', esc(regimeBidLine(game, c)), RB.stage === 'prepare'
      ? `${RB.kind === 'force' ? 'The officers and the police are being paid to carry it out' : 'A commission drafts the new constitution'}; ${fmtMoney(RB.spent)} spent so far.`
      : `The ${esc(GOVS[RB.to].name)} is settling in.${left > 0 ? ` ${fmtPopPlain(left)} people have left the country rather than live under it.` : ''}`,
      [`<button class="micro" data-act="regime">Details</button>`]);
  }

  // A deportation, expulsion or massacre under way (removal.js), marked where it is carried out.
  const RO = c.removalOp;
  if (RO && typeof removalOpLine === 'function') {
    const p = game.world.provinces[RO.p];
    add(p, 'removal', 'bad', esc(removalOpLine(game, c)), `${removalMen(RO)} are at work here. ${fmtPopPlain(RO.dead)} dead so far; ${fmtPopPlain(RO.fled)} fled ahead of them${RO.hidden >= 100 ? `, ${fmtPopPlain(RO.hidden)} hide` : ''}${RO.refusals ? `; ${RO.refusals} officer${RO.refusals === 1 ? ' has' : 's have'} refused` : ''}. ${fmtMoney(RO.spent)} paid out.`,
      [`<button class="micro danger" data-act="haltremoval">Call it off</button>`]);
  }

  // A crackdown under way (crackdown.js), marked where the police last made arrests, or the movement's seat.
  const CD = c.crackdown;
  if (CD && typeof crackdownLine === 'function') {
    const pid = CD.last && CD.last.p != null ? CD.last.p : CD.seat[CD.keys[0]], p = game.world.provinces[pid];
    if (p && p.owner === c.id) add(p, 'crackdown', 'warn', esc(crackdownLine(game, c)), `${fmtPopPlain(CD.police)} police are at work, paid ${fmtMoney(CD.spent)} so far.${CD.last && CD.last.p === pid ? ` This month they arrested ${fmtPopPlain(CD.last.n)} here.` : ''}${CD.dead >= 1 ? ` ${fmtPopPlain(CD.dead)} killed in clashes.` : ''} Where our hold on a province is weak, the organizers stay out of reach.`,
      [`<button class="micro danger" data-act="haltcrackdown">Call it off</button>`]);
  }
  // A general who struck first, marching on the capital.
  if (c.counterBid && typeof counterBidLine === 'function') {
    const cap = provs.find(p => p.id === c.capital) || provs[0];
    const g = (c.generals || []).find(x => x.id === c.counterBid.general), pr = charPron(g);
    add(cap, 'purge', 'bad', esc(counterBidLine(game, c)), `${pr.He} got word that the security police were coming for ${pr.him}, and called out ${fmtPopPlain(c.counterBid.soldiers)} soldiers who follow ${pr.him}. It is decided within a month.`, []);
  }

  // Control slipping (control.js): a province held well below its level of the last year, with what has grown.
  if (typeof controlFall === 'function') {
    const slipping = provs.filter(p => (p.occ == null || p.occ === c.id) && controlFall(p) >= CONTROL.SLIP).sort((a, b) => controlFall(b) - controlFall(a)).slice(0, MS_CONTROL.max);
    for (const p of slipping) {
      const ctl = provControl(p), fall = controlFall(p), grown = controlFallText(p, 3);
      add(p, 'control', fall >= CONTROL.SLIP_FAST || ctl < 50 ? 'bad' : 'warn', `Control is slipping in ${p.name}`,
        `We hold it at ${Math.round(ctl)}%, down from ${Math.round(p._ctlWas)}% over the last year${grown.length ? `: ${esc(grown.join(', '))}` : ''}. ${ctl < CONTROL.FULL ? `We collect ${pct(provReach(p))} of its taxes, can call up ${pct(provDraft(p))} of its men, and our police reach ${pct(provBite(p))} of its people; what we do not hold is ungoverned, which breeds unrest and gives separatists their ground.` : 'It is still held in full.'}`,
        [`<button class="micro" data-ms="mode" data-mode="reach" title="The Control map: every province by how firmly it is held, with a mark for what holds it back">Control map</button>`,
          wincard('economy', '[data-policy="police"]', 'Police budget', 'The police and administration budget, in a window')]);
    }
  }
  // Colonies (colonize.js): a people risen against the garrison, or strong enough to rise.
  if (c.colonies && c.colonies.gar && typeof colonyState === 'function') for (const k in c.colonies.gar) {
    const G = c.colonies.gar[k], p = game.world.provinces[+k];
    if (!p || p.owner !== c.id) continue;
    const S = colonyState(game, c, p, G), odds = S.force / Math.max(1, S.resist), who = S.cu != null ? esc(cultureName(game, S.cu)) : 'native';
    const btn = [`<button class="micro" data-act="reinforcegarrison" data-prov="${p.id}">Send soldiers</button>`];
    if (G.rising) add(p, 'rising', 'bad', `The ${who} of ${p.name} have risen`, `${fmtPopPlain(G.rising.warriors)} under arms against ${fmtPopPlain(G.men)} soldiers and ${fmtPopPlain(S.police)} police, since ${gameDate(game, G.rising.m)}. If the garrison is broken the land is theirs. Equal citizenship or autonomy ends it.`, btn);
    else if (S.warriors >= COLONIZE.RISING_MIN && odds < 1.5) add(p, 'rising', 'warn', `The ${who} of ${p.name} could rise`, `${fmtPopPlain(S.warriors)} would take up arms now, against ${fmtPopPlain(G.men)} soldiers and ${fmtPopPlain(S.police)} police (${odds.toFixed(1)} to 1).`, btn);
    // The dead of a colony's labour (14f step 4): a year's toll on its works under plantation or forced labour.
    if (typeof COLONY_PAY !== 'undefined' && G.deadY >= 100) {
      const co = G.co != null && typeof firmById === 'function' ? firmById(game, G.co) : null;
      add(p, 'colonyLabor', 'bad', `${fmtPopPlain(G.deadY)} worked to death in ${p.name}`, `In the last year, under ${esc(COLONY_PAY.LABOR[colonyLabor(c, G)].name.toLowerCase())}${co ? ` on the works of ${esc(co.name)}` : ''}. The colony's card sets its labour${co ? ' or takes it back from the company' : ''}.`, []);
    }
  }

  // Separatist regions (federal.js), marked on their largest province.
  if (typeof separatistRegions === 'function') for (const r of separatistRegions(game, c)) {
    const s = (c.separatists || {})[r.key];
    if (!s || s.support <= 45) continue;
    const big = r.provs.slice().sort((a, b) => b.pop - a.pop)[0];
    add(big, 'separatists', s.support > 55 && s.radicalism > 65 ? 'bad' : 'warn', `Separatists in ${regionName(game, c, r)}`, `${Math.round(s.support)}% want independence, radicalism ${Math.round(s.radicalism)}, across ${r.provs.length} province${r.provs.length > 1 ? 's' : ''}. Above 55% and 65 the region may break away.${typeof separatistWhyText === 'function' ? ` ${esc(separatistWhyText(game, c, r))}` : ''}`,
      separatismActionList(game, c, r).map(({ a, reason }) => UI.compactActionBtn(c, 'separatism', a, reason, `data-key="${r.key}"`, { cls: 'micro', showCost: false })));
  }

  // Enemy occupation (warfare.js), with the war it belongs to.
  for (const p of provs) {
    if (p.occ == null || p.occ === c.id) continue;
    const by = game.countries[p.occ];
    const w = (game.wars || []).find(x => (x.a.includes(c.id) && x.b.includes(p.occ)) || (x.b.includes(c.id) && x.a.includes(p.occ)));
    add(p, 'occupied', 'bad', `${p.name} is occupied`, `Held by ${by ? esc(by.name) : 'the enemy'}${w ? ` in the ${esc(w.name)}` : ''}. Its taxes, soldiers and harvest are lost to us while they hold it.`,
      w ? [`<button class="micro" data-act="warscreen" data-war="${w.id}">War screen</button>`] : []);
  }

  // Shortages of the staples (the alert bar's rule, alerts.js), where the most mouths go without: the largest province.
  if (typeof shortGoods === 'function' && c.econ && c.econ.D) {
    const home = provs.filter(p => p.occ == null).sort((a, b) => b.pop - a.pop)[0];
    const L = typeof tradeLevers === 'function' ? tradeLevers(game, c) : { builds: [] };
    const tradeA = DIPLO_ACTIONS.find(a => a.id === 'trade');
    for (const s of shortGoods(game, c).filter(x => x.met < ALERT_SHORT && ALERT_STAPLES.includes(GOOD_KEYS[x.gi]))) {
      const acts = [], b = L.builds.find(x => x.gi === s.gi), top = goodPartners(game, c.id, s.gi).buy[0];
      const btn = (attrs, label, whyNot) => `<button class="micro" ${attrs} ${whyNot ? `disabled title="${esc(whyNot)}"` : ''}>${label}</button>`;
      if (b) acts.push(btn(`data-act="build" data-t="${b.t}"`, `Build ${esc(BUILDINGS[b.t].name)}`, b.why));
      const sup = top && game.countries[top[0]];
      if (sup && sup.alive && !c.trade.includes(top[0]) && tradeA) {
        const whyNot = checkAction(game, c, tradeA, sup, { scope: 'diplo' });
        if (whyNot !== 'hidden') acts.push(btn(`data-act="diplo" data-id="trade" data-target="${top[0]}"`, `Trade agreement with ${esc(sup.name)}`, whyNot));
      }
      acts.push(wincard('economy', '[data-policy="tariff"]', 'Set tariffs'), wincard('economy', '[data-card="stockpiles"]', 'Stockpiles'));
      acts.push(`<button class="micro" data-act="mstrade" data-gi="${s.gi}" title="The Trade page on this good: who sells it to us, and who depends on us">Who sells it</button>`);
      const cause = s.causes[0] ? s.causes[0].text : '';
      add(home, 'shortage', s.met < 0.6 ? 'bad' : 'warn', `Short of ${GOODS[GOOD_KEYS[s.gi]].name.toLowerCase()}`, `Only ${pct(s.met)} of demand met, and the poor go without first. ${esc(cause)}`, acts);
    }
    // Factory inputs badly short, marked where the buildings that use them stand: their output stalls there.
    let inputsShown = 0;
    for (const s of shortGoods(game, c)) {
      const gk = GOOD_KEYS[s.gi];
      if (inputsShown >= MS_INPUTS.max || s.met >= MS_INPUTS.below || ALERT_STAPLES.includes(gk)) continue;
      const use = p => p.buildings.reduce((n, b) => n + (BUILDINGS[b.t] && recipeOf(b).in[gk] ? b.level * recipeOf(b).in[gk] : 0), 0);
      const where = provs.filter(p => p.occ == null).map(p => [p, use(p)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1])[0];
      if (!where) continue;
      inputsShown++;
      const p = where[0], users = p.buildings.filter(b => BUILDINGS[b.t] && recipeOf(b).in[gk]).sort((a, b) => b.level - a.level).slice(0, 3);
      const acts = [], b = L.builds.find(x => x.gi === s.gi), top = goodPartners(game, c.id, s.gi).buy[0];
      const btn = (attrs, label, whyNot) => `<button class="micro" ${attrs} ${whyNot ? `disabled title="${esc(whyNot)}"` : ''}>${label}</button>`;
      if (b) acts.push(btn(`data-act="build" data-t="${b.t}"`, `Build ${esc(BUILDINGS[b.t].name)}`, b.why));
      const sup = top && game.countries[top[0]];
      if (sup && sup.alive && !c.trade.includes(top[0]) && tradeA) {
        const whyNot = checkAction(game, c, tradeA, sup, { scope: 'diplo' });
        if (whyNot !== 'hidden') acts.push(btn(`data-act="diplo" data-id="trade" data-target="${top[0]}"`, `Trade agreement with ${esc(sup.name)}`, whyNot));
      }
      acts.push(wincard('economy', '[data-policy="tariff"]', 'Set tariffs'), `<button class="micro" data-act="mstrade" data-gi="${s.gi}">Who sells it</button>`);
      const cause = s.causes[0] ? s.causes[0].text : '';
      add(p, 'inputs', s.met < 0.35 ? 'bad' : 'warn', `Factories short of ${GOODS[gk].name.toLowerCase()}`, `Only ${pct(s.met)} of the ${GOODS[gk].name.toLowerCase()} we need is to be had, and the ${users.map(x => `${esc(BUILDINGS[x.t].name)} ${x.level}`).join(', ')} here use the most of it: they work below capacity for want of it. ${esc(cause)}`, acts);
    }
  }
  return out;
}

// The Control map's marks (control.js): every province held below the level at which taxes are collected in
// full, any nation's, with the biggest thing holding it back and how far it has slipped over the last year.
function controlMarks(game) {
  const out = [];
  if (!game || typeof controlMainCause !== 'function') return out;
  for (const p of game.world.provinces) {
    if (p.owner < 0 || p._control == null || p._control >= CONTROL.FULL - 0.5) continue;
    const cause = controlMainCause(p);
    if (cause) out.push({ prov: p.id, cause, fall: controlFall(p), own: p.owner === game.player });
  }
  return out;
}

// The troubles grouped into one marker per province, worst first.
function mapTroubleMarkers(list) {
  const by = new Map();
  for (const t of list) { if (!by.has(t.prov)) by.set(t.prov, []); by.get(t.prov).push(t); }
  const rank = t => (t.level === 'bad' ? 0 : 1);
  return [...by.entries()].map(([prov, items]) => {
    items.sort((a, b) => rank(a) - rank(b));
    return { prov, items, level: items[0].level, kind: items[0].kind };
  });
}

// A glyph drawn into a marker, centred at (0, 0), about r across.
function msDrawGlyph(ctx, glyph, r, color) {
  ctx.save();
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(1.3, r * 0.16);
  if (glyph === 'wheat') {
    ctx.beginPath(); ctx.moveTo(0, r * 0.62); ctx.lineTo(0, -r * 0.62); ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const y = -r * 0.42 + i * r * 0.34;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * r * 0.2, y, r * 0.13, r * 0.24, s * 0.6, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.beginPath(); ctx.ellipse(0, -r * 0.66, r * 0.11, r * 0.2, 0, 0, Math.PI * 2); ctx.fill();
  } else if (glyph === 'flame') {
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.72);
    ctx.bezierCurveTo(r * 0.18, -r * 0.34, r * 0.6, -r * 0.12, r * 0.42, r * 0.34);
    ctx.bezierCurveTo(r * 0.3, r * 0.66, -r * 0.3, r * 0.7, -r * 0.44, r * 0.36);
    ctx.bezierCurveTo(-r * 0.56, r * 0.02, -r * 0.24, -r * 0.08, -r * 0.18, -r * 0.4);
    ctx.bezierCurveTo(-r * 0.06, -r * 0.2, -r * 0.02, -r * 0.5, 0, -r * 0.72);
    ctx.fill();
    ctx.fillStyle = '#f6ecd2';
    ctx.beginPath(); ctx.ellipse(0, r * 0.3, r * 0.16, r * 0.26, 0, 0, Math.PI * 2); ctx.fill();
  } else if (glyph === 'swords') {
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(-s * r * 0.55, r * 0.55); ctx.lineTo(s * r * 0.55, -r * 0.55); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-s * r * 0.48, r * 0.18); ctx.lineTo(-s * r * 0.18, r * 0.48); ctx.stroke();
    }
  } else if (glyph === 'flag') {
    ctx.beginPath(); ctx.moveTo(-r * 0.42, r * 0.66); ctx.lineTo(-r * 0.42, -r * 0.66); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-r * 0.36, -r * 0.62); ctx.lineTo(r * 0.56, -r * 0.34); ctx.lineTo(-r * 0.36, -r * 0.04); ctx.closePath(); ctx.fill();
  } else if (glyph === 'crate') {
    ctx.lineWidth = Math.max(1.2, r * 0.13);
    ctx.strokeRect(-r * 0.52, -r * 0.46, r * 1.04, r * 0.92);
    ctx.beginPath(); ctx.moveTo(-r * 0.52, -r * 0.46); ctx.lineTo(r * 0.52, r * 0.46); ctx.moveTo(-r * 0.52, r * 0.46); ctx.lineTo(r * 0.52, -r * 0.46); ctx.stroke();
  } else if (glyph === 'slip') {
    // A hand losing its hold: an arrow falling away from a bar.
    ctx.beginPath(); ctx.moveTo(-r * 0.56, -r * 0.56); ctx.lineTo(r * 0.56, -r * 0.56); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -r * 0.3); ctx.lineTo(0, r * 0.5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-r * 0.36, r * 0.2); ctx.lineTo(0, r * 0.62); ctx.lineTo(r * 0.36, r * 0.2); ctx.stroke();
  } else if (glyph === 'road') {
    // A road running to the horizon.
    ctx.beginPath(); ctx.moveTo(-r * 0.56, r * 0.62); ctx.lineTo(-r * 0.12, -r * 0.62); ctx.moveTo(r * 0.56, r * 0.62); ctx.lineTo(r * 0.12, -r * 0.62); ctx.stroke();
    ctx.lineWidth = Math.max(1, r * 0.1);
    for (const y of [0.38, -0.02, -0.36]) { ctx.beginPath(); ctx.moveTo(0, r * y); ctx.lineTo(0, r * (y - 0.16)); ctx.stroke(); }
  } else if (glyph === 'quill') {
    // A clerk's pen.
    ctx.beginPath(); ctx.moveTo(-r * 0.58, r * 0.62); ctx.lineTo(r * 0.1, -r * 0.06); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(r * 0.02, r * 0.02); ctx.quadraticCurveTo(r * 0.1, -r * 0.56, r * 0.62, -r * 0.66); ctx.quadraticCurveTo(r * 0.56, -r * 0.1, r * 0.02, r * 0.02); ctx.fill();
  } else if (glyph === 'chain') {
    // Two links.
    ctx.lineWidth = Math.max(1.2, r * 0.15);
    ctx.beginPath(); ctx.ellipse(-r * 0.24, 0, r * 0.36, r * 0.24, -0.5, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(r * 0.24, 0, r * 0.36, r * 0.24, -0.5, 0, Math.PI * 2); ctx.stroke();
  } else if (glyph === 'people') {
    // Two figures.
    for (const [x, k] of [[-0.26, 1], [0.3, 0.86]]) {
      ctx.beginPath(); ctx.arc(r * x, -r * 0.34 * k, r * 0.19 * k, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(r * (x - 0.3 * k), r * 0.6); ctx.quadraticCurveTo(r * x, -r * 0.3 * k, r * (x + 0.3 * k), r * 0.6); ctx.closePath(); ctx.fill();
    }
  } else if (glyph === 'crown') {
    ctx.beginPath(); ctx.moveTo(-r * 0.6, r * 0.46); ctx.lineTo(-r * 0.6, -r * 0.36); ctx.lineTo(-r * 0.28, 0); ctx.lineTo(0, -r * 0.56); ctx.lineTo(r * 0.28, 0); ctx.lineTo(r * 0.6, -r * 0.36); ctx.lineTo(r * 0.6, r * 0.46); ctx.closePath(); ctx.fill();
  } else if (glyph === 'bowl') {
    ctx.beginPath(); ctx.moveTo(-r * 0.62, -r * 0.08); ctx.lineTo(r * 0.62, -r * 0.08); ctx.arc(0, -r * 0.08, r * 0.62, 0, Math.PI); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-r * 0.26, r * 0.62); ctx.lineTo(r * 0.26, r * 0.62); ctx.stroke();
  }
  ctx.restore();
}

const MapSide = {
  troubles: [],     // mapTroubles for the player, refreshed with the pages
  markers: [],      // grouped by province
  hits: [],         // screen positions of the markers drawn last
  causeMarks: [],   // the Control map's marks: [{ prov, cause, fall, own }] (every nation's weakly held provinces)
  pop: null,        // the province whose trouble card is open
  side: null,       // what the left panel shows: { nation, prov } (ids or null)

  // The left panel is for wide screens; on narrow ones (≤900px, where windows are sheets) a click still opens
  // the Diplomacy page as before.
  enabled() {
    return typeof UI !== 'undefined' && !UI.choosing && typeof window !== 'undefined' && window.innerWidth > 900 && !!document.getElementById('lpanel');
  },

  isOpen() { return !!this.side; },

  init() {
    if (this.initialized || typeof document === 'undefined') return;
    this.initialized = true;
    const wrap = document.getElementById('map-wrap');
    if (!wrap) return;
    const panel = document.createElement('aside');
    panel.id = 'lpanel';
    panel.className = 'hidden';
    panel.setAttribute('aria-label', 'What you clicked on the map');
    panel.innerHTML = '<div class="lp-head"><span class="lp-title"></span><button class="lp-close" data-ms="close" title="Close (Esc)">✕</button></div><div class="lp-body"></div>';
    wrap.appendChild(panel);
    const pop = document.createElement('div');
    pop.id = 'ms-pop';
    pop.className = 'hidden';
    wrap.appendChild(pop);
    const onAct = e => {
      const own = e.target.closest('[data-ms]');
      if (own) { e.preventDefault(); this.ownAct(own.dataset); return; }
      const el = e.target.closest('[data-act]');
      if (!el || el.disabled) return;
      if (el.tagName === 'A') e.preventDefault();
      UI.handleAct(el.dataset.act, el.dataset, el);
    };
    panel.addEventListener('click', onAct);
    pop.addEventListener('click', onAct);
    for (const el of [panel, pop]) for (const ev of ['pointerdown', 'wheel', 'mousemove']) el.addEventListener(ev, e => e.stopPropagation());

    // A marker takes the click before the map does (capture, as the war counters do, warvisuals.js).
    wrap.addEventListener('click', e => {
      if (!this.hits.length || UI.suppressClick || UI.choosing) return;
      if (e.target.closest && e.target.closest('#lpanel, #ms-pop, #map-zoom, #map-modes, #map-legend, #outliner, #campaign-box, #choose-banner')) return;
      const h = this.hitAt(e.clientX, e.clientY);
      if (!h) { if (this.pop != null) this.closePop(); return; }
      e.stopPropagation();
      this.openPop(h.prov);
    }, true);
    wrap.addEventListener('mousemove', e => {
      if (e.target.closest && e.target.closest('#lpanel, #ms-pop')) return;
      const h = this.hits.length ? this.hitAt(e.clientX, e.clientY) : null;
      wrap.classList.toggle('ms-over', !!h);
      if (!h) return;
      // Over a marker, the tooltip names its troubles instead of the province.
      const tip = document.getElementById('map-tooltip'), m = this.markers.find(x => x.prov === h.prov);
      if (!tip || !m) return;
      tip.innerHTML = `<b>${esc(App.game.world.provinces[m.prov].name)}</b>${m.items.map(x => `<br><span class="${x.level === 'bad' ? 'bad' : 'warn'}">● ${esc(x.title)}</span>`).join('')}<br><span class="muted small">Click for what can be done</span>`;
      tip.classList.remove('hidden');
      const wr = wrap.getBoundingClientRect();
      tip.style.left = Math.min(wr.width - tip.offsetWidth - 8, h.x + h.r + 10) + 'px';
      tip.style.top = Math.max(8, h.y - 12) + 'px';
    });
    window.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || UI.modalOpen() || (e.target.matches && e.target.matches('input, select, textarea'))) return;
      if (this.pop != null) { this.closePop(); e.preventDefault(); }
      else if (this.side) { this.close(); e.preventDefault(); }
    });
    window.addEventListener('resize', () => { if (this.side && !this.enabled()) this.close(); });
  },

  hitAt(clientX, clientY) {
    const wr = document.getElementById('map-wrap').getBoundingClientRect();
    const x = clientX - wr.left, y = clientY - wr.top;
    let best = null, bd = 1e9;
    for (const h of this.hits) { const d = Math.hypot(h.x - x, h.y - y); if (d <= h.r + 3 && d < bd) { best = h; bd = d; } }
    return best;
  },

  ownAct(ds) {
    if (ds.ms === 'close') this.close();
    else if (ds.ms === 'closepop') this.closePop();
    else if (ds.ms === 'mode' && MAP_MODES[ds.mode]) { UI.mapMode = ds.mode; UI.mapModeManual = true; App.redraw(); if (UI.renderMapModes) UI.renderMapModes(); if (UI.drawLabels) UI.drawLabels(); }
    else if (ds.ms === 'prov') { const p = App.game.world.provinces[+ds.prov]; this.closePop(); if (p) this.openProvince(p.id); }
  },

  // ---------- The panel on the left
  // A nation (and the province clicked in it, if any).
  openNation(id, prov) {
    const g = App.game;
    // Unclaimed land (owner -1) opens on its own: the province card, with no nation under it.
    const unclaimed = !!g && id === -1 && prov != null && !!g.world.provinces[prov] && g.world.provinces[prov].owner < 0;
    if (!g || id == null || (id < 0 && !unclaimed)) { this.close(); return; }
    if (id === g.player && prov == null) { this.close(); return; }
    UI.selected = id === g.player || unclaimed ? null : id;
    UI.selProv = prov != null && g.world.provinces[prov] && g.world.provinces[prov].owner === id ? prov : null;
    const same = this.side && this.side.nation === id && this.side.prov === UI.selProv;
    this.side = { nation: id, prov: UI.selProv };
    this.render(!same);
    App.redraw();
    UI.renderTab();
  },

  openProvince(pid) {
    const g = App.game, p = g && g.world.provinces[pid];
    if (!p) return;
    this.openNation(p.owner, pid);
  },

  close() {
    const was = !!this.side;
    this.side = null;
    UI.selected = null;
    UI.selProv = null;
    this.render();
    if (was && App.game) { App.redraw(); UI.renderTab(); }
  },

  render(toTop) {
    const el = document.getElementById('lpanel');
    if (!el) return;
    const g = App.game, c = UI.player && UI.player();
    const wrap = document.getElementById('map-wrap');
    if (!this.side || !g || !c || !this.enabled()) {
      if (!el.classList.contains('hidden')) { el.classList.add('hidden'); wrap.classList.remove('lp-open'); document.body.classList.remove('lp-open'); }
      if (this.side) { this.side = null; if (g && !UI.choosing) UI.selected = null; }
      return;
    }
    const t = g.countries[this.side.nation];
    const p = this.side.prov != null ? g.world.provinces[this.side.prov] : null;
    // The province changed hands, or the nation fell, since it was opened: show what is there now.
    if (p && p.owner !== this.side.nation) { this.side = { nation: p.owner, prov: p.id }; UI.selected = p.owner === g.player || p.owner < 0 ? null : p.owner; return this.render(true); }
    const body = el.querySelector('.lp-body');
    const st = toTop ? 0 : body.scrollTop;
    let h = '';
    if (p) {
      h += UI.provinceCard(p, p.owner === g.player).replace('<button class="small" data-act="closeprov">✕</button>', '');
      const here = this.troubles.filter(x => x.prov === p.id);
      if (here.length) h += `<div class="card lp-troubles"><h3>Trouble here</h3>${here.map(x => this.troubleHtml(x)).join('')}</div>`;
    }
    if (t && t.id !== g.player) h += UI.nationDetailHtml(c, g, t, true) + (UI.nationChangesHtml ? UI.nationChangesHtml(g, t) : '');
    else if (t && !p) h += `<div class="card">${UI.nationHeader(t)}</div>`;
    body.innerHTML = h;
    body.scrollTop = st;
    el.querySelector('.lp-title').innerHTML = p ? `${esc(p.name)} <span class="lp-sub">· ${esc(t ? t.name : 'Unclaimed land')}</span>` : esc(t ? t.name : '');
    if (el.classList.contains('hidden')) { el.classList.remove('hidden'); wrap.classList.add('lp-open'); document.body.classList.add('lp-open'); }
  },

  // ---------- Trouble markers
  troubleHtml(t) {
    return `<div class="ms-item ms-${t.level}"><div class="ms-item-head"><i class="ms-dot"></i><b>${esc(t.title)}</b></div><div class="small">${t.text}</div>${t.acts.length ? `<div class="ms-acts">${t.acts.join(' ')}</div>` : ''}</div>`;
  },

  update() {
    const g = App.game, c = g && !UI.choosing && g.player >= 0 ? g.countries[g.player] : null;
    try { this.troubles = c ? mapTroubles(g, c) : []; } catch (err) { this.troubles = []; console.error(err); }
    this.markers = mapTroubleMarkers(this.troubles);
    try { this.causeMarks = g && !UI.choosing ? controlMarks(g) : []; } catch (err) { this.causeMarks = []; console.error(err); }
    if (this.pop != null && !this.markers.some(m => m.prov === this.pop)) this.closePop();
  },

  openPop(prov) {
    this.pop = prov;
    this.renderPop();
    this.placePop();
  },

  closePop() {
    this.pop = null;
    const el = document.getElementById('ms-pop');
    if (el) el.classList.add('hidden');
  },

  renderPop() {
    const el = document.getElementById('ms-pop');
    if (!el) return;
    const m = this.markers.find(x => x.prov === this.pop);
    if (!m || !App.game) { this.closePop(); return; }
    const p = App.game.world.provinces[m.prov];
    const st = el.scrollTop;
    el.innerHTML = `<div class="ms-pop-head"><span>${esc(p.name)}</span><button data-ms="closepop" title="Close (Esc)">✕</button></div>
      <div class="ms-pop-body">${m.items.map(x => this.troubleHtml(x)).join('')}</div>
      <div class="ms-pop-foot"><a href="#" data-ms="prov" data-prov="${p.id}">Open ${esc(p.name)} →</a></div>`;
    el.scrollTop = st;
    el.classList.remove('hidden');
  },

  // Keep the card beside its marker as the map moves.
  placePop() {
    const el = document.getElementById('ms-pop');
    if (!el || this.pop == null) return;
    const h = this.hits.find(x => x.prov === this.pop);
    const wr = document.getElementById('map-wrap').getBoundingClientRect();
    if (!h) { el.style.visibility = 'hidden'; return; }
    el.style.visibility = '';
    const lp = this.side ? MS_PANEL_W : 0;
    const w = el.offsetWidth, ht = el.offsetHeight;
    let x = h.x + h.r + 10, y = h.y - 24;
    if (x + w > wr.width - 10) x = h.x - h.r - 10 - w;
    x = Math.max(lp + 10, x);
    y = Math.max(10, Math.min(wr.height - ht - 10, y));
    el.style.left = x + 'px'; el.style.top = y + 'px';
  },

  // Drawn on the label layer after the labels, in 2D and 3D alike.
  draw() {
    this.hits = [];
    const L = UI.labels, g = App.game;
    const marks = UI.mapMode === 'reach' ? this.causeMarks : [];
    if (!L || !g || UI.choosing || (!this.markers.length && !marks.length) || !L.r || !L.r.world) { this.placePop(); return; }
    const r = L.r, wr = L.wrap.getBoundingClientRect();
    const v3 = r.view3d && r.view3d.active ? r.view3d : null;
    const mr = r.canvas.getBoundingClientRect();
    const fx = mr.width / r.world.W, fy = mr.height / r.world.H;
    const P = v3 ? (x, y) => v3.project(x, y, true) : (x, y) => [mr.left - wr.left + x * fx, mr.top - wr.top + y * fy];
    const ctx = L.ctx, dpr = window.devicePixelRatio || 1;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // The Control map's marks, under the trouble markers: a small disc at the province's centre with the glyph
    // of what holds it back most, ringed in red where control is slipping. Other nations' show once the map is
    // close enough for their provinces to hold one (a province's side, the root of its count of map cells, about
    // 34 pixels), on the flat map and the 3D map alike (in 3D the scale is read at the province, since it changes
    // across a tilted view). A click there is a click on the province.
    const flatPx = Math.min(fx, fy), pxAt = v3 ? p => v3.scaleAt(p.lx + 0.5, p.ly + 0.5) || 0 : () => flatPx;
    for (const m of marks) {
      const p = g.world.provinces[m.prov];
      if (!p || (!m.own && pxAt(p) * Math.sqrt(p.tiles > 0 ? p.tiles : 400) < 34)) continue;
      const q = P(p.lx + 0.5, p.ly + 0.5);
      if (!q || q[0] < -20 || q[1] < -20 || q[0] > wr.width + 20 || q[1] > wr.height + 20) continue;
      const r2 = m.own ? 8.5 : 7, x = q[0], y = q[1] + (m.own ? 0 : 0), slip = m.fall >= CONTROL.SLIP;
      ctx.fillStyle = 'rgba(246, 236, 210, 0.92)';
      ctx.beginPath(); ctx.arc(x, y, r2, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = slip ? 2 : 1; ctx.strokeStyle = slip ? MS_COLORS.bad : '#3a2614';
      ctx.beginPath(); ctx.arc(x, y, r2, 0, Math.PI * 2); ctx.stroke();
      ctx.save(); ctx.translate(x, y); msDrawGlyph(ctx, MS_CAUSE_GLYPH[m.cause] || 'slip', r2 * 0.92, slip ? MS_COLORS.bad : '#3a2614'); ctx.restore();
    }
    const R = 12.5;
    for (const m of this.markers) {
      const p = g.world.provinces[m.prov];
      if (!p) continue;
      const q = P(p.lx + 0.5, p.ly + 0.5);
      if (!q || q[0] < -20 || q[1] < -20 || q[0] > wr.width + 20 || q[1] > wr.height + 20) continue;
      // Lifted above the province's centre on a short pin, so the city label beneath stays readable.
      const x = q[0], y = q[1] - 16, col = MS_COLORS[m.level];
      ctx.strokeStyle = 'rgba(40, 24, 10, 0.85)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.lineTo(x, y + R); ctx.stroke();
      ctx.fillStyle = 'rgba(40, 24, 10, 0.85)';
      ctx.beginPath(); ctx.arc(q[0], q[1], 2, 0, Math.PI * 2); ctx.fill();
      if (m.level === 'bad') { ctx.fillStyle = 'rgba(163, 48, 29, 0.22)'; ctx.beginPath(); ctx.arc(x, y, R + 5, 0, Math.PI * 2); ctx.fill(); }
      ctx.shadowColor = 'rgba(20, 10, 3, 0.55)'; ctx.shadowBlur = 5; ctx.shadowOffsetY = 1.5;
      ctx.fillStyle = '#f6ecd2';
      ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.fill();
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      ctx.lineWidth = 2.2; ctx.strokeStyle = col;
      ctx.beginPath(); ctx.arc(x, y, R - 1.6, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 1; ctx.strokeStyle = '#3a2614';
      ctx.beginPath(); ctx.arc(x, y, R + 0.4, 0, Math.PI * 2); ctx.stroke();
      ctx.save(); ctx.translate(x, y); msDrawGlyph(ctx, MS_KINDS[m.kind].glyph, R * 0.95, col); ctx.restore();
      if (m.items.length > 1) {
        const bx = x + R * 0.78, by = y - R * 0.78;
        ctx.fillStyle = '#3a2614'; ctx.beginPath(); ctx.arc(bx, by, 6.2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#f6ecd2'; ctx.font = '700 9px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(m.items.length), bx, by + 0.5);
      }
      if (this.pop === m.prov) { ctx.lineWidth = 2; ctx.strokeStyle = '#e8c36a'; ctx.beginPath(); ctx.arc(x, y, R + 3.5, 0, Math.PI * 2); ctx.stroke(); }
      this.hits.push({ prov: m.prov, x, y, r: R });
    }
    ctx.restore();
    this.placePop();
  },

  // Called by UI.refresh: new troubles, the panel and the card brought up to date.
  refresh() {
    this.update();
    this.render();
    if (this.pop != null) this.renderPop();
    if (UI.drawLabels) UI.drawLabels();
  },
};

// Hook into the interface the way workspace.js does: after the original, do ours.
(function msInstall() {
  if (typeof UI === 'undefined' || typeof document === 'undefined') return;
  const origInit = UI.init.bind(UI), origRefresh = UI.refresh.bind(UI), origDraw = UI.drawLabels.bind(UI);
  UI.init = function () { origInit(); MapSide.init(); };
  UI.refresh = function () { origRefresh(); MapSide.refresh(); };
  UI.drawLabels = function () { origDraw(); MapSide.draw(); };
})();
