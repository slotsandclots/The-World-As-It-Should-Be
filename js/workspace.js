// Phase 7: Floating draggable/resizable windows, top-bar watch list, and per-tab card customization.
// Strictly read-only on simulation state; persists UI layout preferences in localStorage.
// ROADMAP "Windows instead of tabs", step 1: a page's cards open from its "Windows" menu as small windows
// that snap to the screen's and each other's edges, can be pinned (locked in place, kept when the others
// are hidden with H), refresh on each tick without losing scroll, focus or open sections, and become
// full-screen sheets, one at a time, on a narrow screen. The Trade page is the trial: its cards carry
// stable keys (data-card), and its "Set tariffs" and "Stockpiles" buttons open the Economy card that
// holds them beside it instead of leaving the page.

const WORKSPACE_STORAGE_KEY = 'twaisb_workspace_v1';

const TAB_VIEW_METHODS = {
  overview: 'viewOverview',
  leader: 'viewLeader',
  house: 'viewHouse',
  politics: 'viewPolitics',
  legislature: 'viewLegislature',
  economy: 'viewEconomy',
  market: 'viewMarket',
  trade: 'viewTrade',
  pops: 'viewPops',
  business: 'viewBusiness',
  research: 'viewResearch',
  military: 'viewMilitary',
  diplomacy: 'viewDiplomacy',
  blocs: 'viewBlocs',
  world: 'viewWorld',
  ledger: 'viewLedger',
  news: 'viewNews',
  govscreen: 'viewGovScreen',
  econscreen: 'viewEconScreen',
  tradescreen: 'viewTradeScreen',
  peoplescreen: 'viewPeopleScreen',
  changes: 'viewChanges',
  journal: 'viewJournal',
};
// Windows that are not a page of the side panel: they open only as windows (no "open in side panel").
const WS_WINDOW_ONLY = { govscreen: 'Politics screen', econscreen: 'Economy screen', tradescreen: 'Trade screen', peoplescreen: 'The people', changes: 'What changed', journal: 'Journal' };

// The map follows the open window (Windows instead of tabs, step 1b, "the map comes first"): opening or
// focusing a window switches the map to the mode that tells the same story. The player's own choice of
// map mode wins until they open another window. Pages without a story on the map leave it alone.
const WS_TAB_MAP = { politics: 'ideology', govscreen: 'ideology', econscreen: 'industry', tradescreen: 'trade', peoplescreen: 'sol', legislature: 'elections', economy: 'industry', market: 'industry', trade: 'trade', pops: 'sol', business: 'ownership', military: 'wars', diplomacy: 'relations', blocs: 'blocs' };
function wsMapModeFor(cfg) {
  if (!cfg) return null;
  const m = cfg.mapMode || WS_TAB_MAP[cfg.tab];
  return m && typeof MAP_MODES !== 'undefined' && MAP_MODES[m] ? m : null;
}

function wsSlug(text, fallback) {
  const cleaned = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);
  return cleaned || fallback;
}

function wsApplyOrderKeys(defaultKeys, savedOrder) {
  const seen = new Set();
  const out = [];
  if (Array.isArray(savedOrder)) {
    for (const key of savedOrder) {
      if (defaultKeys.includes(key) && !seen.has(key)) {
        seen.add(key);
        out.push(key);
      }
    }
  }
  for (const key of defaultKeys) {
    if (!seen.has(key)) {
      seen.add(key);
      out.push(key);
    }
  }
  return out;
}

// Snap a window's box to the nearest edge within `dist` pixels: the screen's (bounds) and other windows'
// (each {x, y, w, h}), sitting flush against them or a small gap apart. Returns the new {x, y}.
function wsSnapBox(box, bounds, others, dist) {
  const gap = 6, d = dist == null ? 14 : dist;
  const xs = [bounds.left, bounds.right - box.w], ys = [bounds.top, bounds.bottom - box.h];
  for (const o of others || []) {
    xs.push(o.x, o.x + o.w + gap, o.x - box.w - gap, o.x + o.w - box.w);
    ys.push(o.y, o.y + o.h + gap, o.y - box.h - gap, o.y + o.h - box.h);
  }
  const near = (v, list) => {
    let best = v, bd = d + 1;
    for (const t of list) { const dd = Math.abs(t - v); if (dd <= d && dd < bd) { best = t; bd = dd; } }
    return best;
  };
  return { x: near(box.x, xs), y: near(box.y, ys) };
}

function wsDefaultPrefs() {
  return {
    watch: [],
    windows: [],
    cardOrder: {},
    cardHidden: {},
  };
}

function wsLoadPrefs() {
  try {
    if (typeof localStorage === 'undefined') return wsDefaultPrefs();
    const raw = localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (!raw) return wsDefaultPrefs();
    const parsed = JSON.parse(raw);
    return {
      watch: Array.isArray(parsed.watch) ? parsed.watch.filter(x => typeof x === 'string') : [],
      windows: Array.isArray(parsed.windows) ? parsed.windows.filter(w => w && typeof w.tab === 'string') : [],
      cardOrder: parsed.cardOrder && typeof parsed.cardOrder === 'object' ? parsed.cardOrder : {},
      cardHidden: parsed.cardHidden && typeof parsed.cardHidden === 'object' ? parsed.cardHidden : {},
    };
  } catch (_) {
    return wsDefaultPrefs();
  }
}

function wsSavePrefs(prefs) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(prefs));
  } catch (_) {
    /* ignore storage quota / private mode errors */
  }
}

function wsWatchCatalog(worldState, nation) {
  if (!worldState || !nation) return [];
  const econ = nation.econ || {};
  const infl = typeof inflationYoY === 'function' ? inflationYoY(nation) : 0;
  const grow = typeof yearlyOf === 'function' ? yearlyOf(Number(nation.growthAvg || 0)) : Number(nation.growthAvg || 0) * 12;
  const unemp = Number(econ.unemployment != null ? econ.unemployment : (econ.unemp || 0));
  let totalDebt = Math.max(0, -Number(nation.treasury || 0));
  if (nation.debt) {
    if (typeof debtTotal === 'function') totalDebt = debtTotal(nation.debt);
    else {
      let s = Number(nation.debt.savers || 0) + Number(nation.debt.banks || 0) + Number(nation.debt.arrears || 0);
      if (nation.debt.foreign && typeof nation.debt.foreign === 'object') {
        for (const k of Object.keys(nation.debt.foreign)) s += Number(nation.debt.foreign[k] || 0);
      }
      totalDebt = s;
    }
  }
  const gdpNom = Math.max(1e-6, Number(nation.gdpNom || nation.gdp || 1));
  const debtRatio = Math.max(0, totalDebt / gdpNom);
  const reserves = Number(econ.reserves || 0);
  const netBudget = nation.budget ? Number(nation.budget.net || 0) : 0;
  const avgSol = Number(econ.avgSol || 0);
  const unrest = Number(nation.unrest || 0);
  const freedom = Number(nation.freedom || 0);
  const legit = Number(nation.legitimacy || 0);
  const army = Number(nation.army || 0);
  const infamy = Number(nation.infamy || 0);

  const fmtPctSigned = v => (typeof fmtSigned === 'function' ? fmtSigned(v * 100, 1) + '%' : (v >= 0 ? '+' : '') + (v * 100).toFixed(1) + '%');
  const fmtM = v => (typeof fmtMoney === 'function' ? fmtMoney(v) : '$' + Math.round(v));
  const fmtArmy = v => (typeof fmtPop === 'function' ? fmtPop(v) : Math.round(v / 1000) + 'k');

  const items = [
    {
      id: 'inflation', group: 'Economy', label: 'Inflation', short: 'Infl', tab: 'economy',
      text: fmtPctSigned(infl),
      cls: Math.abs(infl) >= 0.12 ? 'bad' : (Math.abs(infl) >= 0.06 || infl < -0.01 ? 'warn' : 'good'),
    },
    {
      id: 'growth', group: 'Economy', label: 'Real GDP growth', short: 'GDP', tab: 'economy',
      text: fmtPctSigned(grow),
      cls: grow < 0 ? 'bad' : (grow >= 0.02 ? 'good' : ''),
    },
    {
      id: 'unemployment', group: 'Economy', label: 'Unemployment', short: 'Unemp', tab: 'economy',
      text: (unemp * 100).toFixed(1) + '%',
      cls: unemp >= 0.15 ? 'bad' : (unemp >= 0.09 ? 'warn' : (unemp < 0.05 ? 'good' : '')),
    },
    {
      id: 'debt_gdp', group: 'Economy', label: 'Debt / GDP', short: 'Debt', tab: 'economy',
      text: Math.round(debtRatio * 100) + '%',
      cls: debtRatio >= 1.2 ? 'bad' : (debtRatio >= 0.8 ? 'warn' : ''),
    },
    {
      id: 'reserves', group: 'Economy', label: 'Foreign reserves', short: 'Res', tab: 'economy',
      text: fmtM(reserves),
      cls: reserves <= 0 ? 'bad' : '',
    },
    {
      id: 'net_budget', group: 'Economy', label: 'Monthly balance', short: 'Net', tab: 'economy',
      text: (netBudget >= 0 ? '+' : '−') + fmtM(Math.abs(netBudget)),
      cls: netBudget < 0 ? 'bad' : 'good',
    },
    {
      id: 'sol', group: 'Society & State', label: 'Living standard', short: 'SoL', tab: 'pops',
      text: avgSol.toFixed(1),
      cls: avgSol >= 30 ? 'good' : (avgSol < 15 ? 'bad' : ''),
    },
    {
      id: 'unrest', group: 'Society & State', label: 'Unrest', short: 'Unrest', tab: 'overview',
      text: String(Math.round(unrest)),
      cls: unrest >= 60 ? 'bad' : (unrest >= 35 ? 'warn' : 'good'),
    },
    {
      id: 'freedom', group: 'Society & State', label: 'Freedom', short: 'Free', tab: 'overview',
      text: String(Math.round(freedom)),
      cls: '',
    },
    {
      id: 'legitimacy', group: 'Society & State', label: 'Legitimacy', short: 'Legit', tab: 'overview',
      text: String(Math.round(legit)),
      cls: legit < 35 ? 'bad' : (legit >= 60 ? 'good' : 'warn'),
    },
    {
      id: 'army', group: 'Society & State', label: 'Standing army', short: 'Army', tab: 'military',
      text: fmtArmy(army),
      cls: '',
    },
    {
      id: 'infamy', group: 'Society & State', label: 'Infamy', short: 'Infamy', tab: 'diplomacy',
      text: String(Math.round(infamy)),
      cls: infamy >= 50 ? 'bad' : (infamy >= 25 ? 'warn' : ''),
    },
  ];

  const factions = nation.factions || {};
  const factionDefs = typeof FACTIONS !== 'undefined' ? FACTIONS : {};
  for (const fid of Object.keys(factions)) {
    const fdata = factions[fid];
    const rawLoy = typeof fdata === 'number' ? fdata : (fdata && typeof fdata.loyalty === 'number' ? fdata.loyalty : null);
    if (rawLoy == null || !isFinite(rawLoy)) continue;
    const def = factionDefs[fid];
    const fname = def ? def.name : fid;
    const loy = Math.round(rawLoy);
    items.push({
      id: 'ig:' + fid,
      group: 'Interest Groups',
      label: fname + ' loyalty',
      short: fname.split(/\s+/)[0].slice(0, 8),
      tab: 'politics',
      text: String(loy),
      cls: loy < 25 ? 'bad' : (loy < 45 ? 'warn' : (loy >= 65 ? 'good' : '')),
    });
  }
  return items;
}

const Workspace = {
  prefs: wsLoadPrefs(),
  customizing: false,
  watchOpen: false,
  zTop: 36,
  installed: false,
  initialized: false,
  winEls: new Map(),
  hideAll: false,
  menuOpen: false,
  focusedId: null,

  tabLabel(tabId) {
    if (WS_WINDOW_ONLY[tabId]) return WS_WINDOW_ONLY[tabId];
    if (typeof TABS !== 'undefined') {
      const hit = TABS.find(entry => entry[0] === tabId);
      if (hit) return hit[1];
    }
    return tabId.charAt(0).toUpperCase() + tabId.slice(1);
  },

  install() {
    if (this.installed || typeof UI === 'undefined') return;
    this.installed = true;

    const origInit = UI.init.bind(UI);
    const origTopbar = UI.renderTopbar.bind(UI);
    const origTab = UI.renderTab.bind(UI);
    const origRefresh = UI.refresh.bind(UI);

    UI.init = () => {
      origInit();
      this.init();
    };
    UI.renderTopbar = (light) => {
      origTopbar(light);
      this.renderWatchBar();
    };
    UI.renderTab = () => {
      origTab();
      this.onTabRendered();
    };
    UI.refresh = () => {
      origRefresh();
      this.renderWindows();
      this.renderWatchBar();
    };
  },

  init() {
    if (this.initialized || typeof document === 'undefined') return;
    this.initialized = true;

    // 1. Panel workspace toolbar (#ws-bar) between #tabs and #tab-body
    const panel = document.getElementById('panel');
    const tabBody = document.getElementById('tab-body');
    if (panel && tabBody && !document.getElementById('ws-bar')) {
      const bar = document.createElement('div');
      bar.id = 'ws-bar';
      bar.className = 'hidden';
      bar.setAttribute('aria-label', 'Workspace controls');
      panel.insertBefore(bar, tabBody);
      bar.addEventListener('click', e => {
        const btn = e.target.closest('[data-ws-act]');
        if (!btn) return;
        const act = btn.dataset.wsAct;
        if (act === 'popout') this.openWindow(UI.tab);
        else if (act === 'customize') {
          this.customizing = !this.customizing;
          this.onTabRendered();
        } else if (act === 'reset-tab') {
          this.resetTabCards(UI.tab);
        } else if (act === 'reset-all') {
          this.resetLayout();
        } else if (act === 'cards-menu') {
          e.stopPropagation();
          this.toggleCardsMenu(btn);
        } else if (act === 'hide-all') {
          this.toggleHideAll();
        }
      });
    }

    // 2. Card customization button delegation inside #tab-body
    if (tabBody) {
      tabBody.addEventListener('click', e => {
        const btn = e.target.closest('[data-ws-card-act]');
        if (!btn) return;
        e.stopPropagation();
        const act = btn.dataset.wsCardAct;
        const cardKey = btn.dataset.wsCardKey;
        const cardTitle = btn.dataset.wsCardTitle || '';
        if (act === 'up') this.moveCard(UI.tab, cardKey, -1);
        else if (act === 'down') this.moveCard(UI.tab, cardKey, 1);
        else if (act === 'hide') this.toggleHideCard(UI.tab, cardKey);
        else if (act === 'popcard') this.openWindow(UI.tab, cardKey, cardTitle);
      });
    }

    // 3. Top-bar Watch List container + popover
    const topbar = document.getElementById('topbar');
    const tbStats = document.getElementById('tb-stats');
    if (topbar && tbStats && !document.getElementById('ws-watch')) {
      const watchEl = document.createElement('div');
      watchEl.id = 'ws-watch';
      watchEl.className = 'hidden';
      watchEl.setAttribute('aria-label', 'Pinned watch list');
      tbStats.insertAdjacentElement('afterend', watchEl);
      watchEl.addEventListener('click', e => {
        const unpin = e.target.closest('[data-ws-unpin]');
        if (unpin) {
          e.stopPropagation();
          this.toggleWatch(unpin.dataset.wsUnpin);
          return;
        }
        const pin = e.target.closest('[data-ws-pin-tab]');
        if (pin && !UI.choosing) {
          UI.tab = pin.dataset.wsPinTab;
          const tb = document.getElementById('tab-body');
          if (tb) tb.scrollTop = 0;
          UI.renderTab();
          return;
        }
        const btn = e.target.closest('[data-ws-watch-toggle]');
        if (btn) {
          e.stopPropagation();
          this.toggleWatchPopover(btn);
        }
      });
    }

    if (!document.getElementById('ws-watch-pop')) {
      const pop = document.createElement('div');
      pop.id = 'ws-watch-pop';
      pop.className = 'hidden';
      pop.setAttribute('role', 'dialog');
      pop.setAttribute('aria-label', 'Pin metrics to top bar');
      document.body.appendChild(pop);
      pop.addEventListener('change', e => {
        const cb = e.target.closest('input[data-ws-watch-id]');
        if (!cb) return;
        this.toggleWatch(cb.dataset.wsWatchId, cb.checked);
      });
      pop.addEventListener('click', e => {
        if (e.target.closest('[data-ws-watch-close]')) this.closeWatchPopover();
      });
      document.addEventListener('click', e => {
        if (!this.watchOpen) return;
        if (e.target.closest('#ws-watch-pop') || e.target.closest('[data-ws-watch-toggle]')) return;
        this.closeWatchPopover();
      });
    }

    // 3b. The page's "Windows" menu: each card of the page, opened or closed as its own window.
    if (!document.getElementById('ws-cards-pop')) {
      const pop = document.createElement('div');
      pop.id = 'ws-cards-pop';
      pop.className = 'hidden';
      pop.setAttribute('role', 'dialog');
      pop.setAttribute('aria-label', 'Open this page\'s cards as windows');
      document.body.appendChild(pop);
      pop.addEventListener('click', e => {
        const b = e.target.closest('[data-ws-menu]');
        if (!b) return;
        const act = b.dataset.wsMenu;
        if (act === 'close') { this.closeCardsMenu(); return; }
        if (act === 'card') {
          const id = `${UI.tab}::${b.dataset.key}`;
          if (this.prefs.windows.some(w => w.id === id)) this.closeWindow(id);
          else this.openWindow(UI.tab, b.dataset.key, b.dataset.title);
        } else if (act === 'all') this.tileTab(UI.tab);
        else if (act === 'none') this.closeTabWindows(UI.tab);
        this.renderCardsMenu();
      });
      document.addEventListener('click', e => {
        if (!this.menuOpen) return;
        // The menu redraws itself on a click, so the clicked button may be gone by now: use the event's path.
        const path = e.composedPath ? e.composedPath() : [];
        if (path.includes(pop) || e.target.closest('#ws-cards-pop') || e.target.closest('[data-ws-act="cards-menu"]')) return;
        this.closeCardsMenu();
      });
    }

    // H hides every window that is not pinned (and shows them again); Escape closes the Windows menu.
    window.addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target && e.target.matches && e.target.matches('input, select, textarea')) return;
      if (typeof UI !== 'undefined' && (UI.choosing || (UI.modalOpen && UI.modalOpen()))) return;
      if (e.key === 'Escape' && this.menuOpen) { this.closeCardsMenu(); return; }
      if ((e.key === 'h' || e.key === 'H') && this.prefs.windows.length) { e.preventDefault(); this.toggleHideAll(); }
    });
    // Keep every window on screen when the browser window shrinks.
    window.addEventListener('resize', () => {
      let moved = false;
      for (const cfg of this.prefs.windows) moved = this.clampCfg(cfg) || moved;
      if (moved) { this.placeAll(); wsSavePrefs(this.prefs); }
    });

    // 4. Floating windows overlay layer
    if (!document.getElementById('ws-layer')) {
      const layer = document.createElement('div');
      layer.id = 'ws-layer';
      layer.setAttribute('aria-label', 'Floating windows');
      document.body.appendChild(layer);
    }

    this.renderWatchBar();
    this.renderWindows();
  },

  /* ---------- Watch List ---------- */
  toggleWatch(metricId, forceState) {
    const list = this.prefs.watch.slice();
    const idx = list.indexOf(metricId);
    const shouldHave = forceState != null ? !!forceState : idx === -1;
    if (shouldHave && idx === -1) list.push(metricId);
    else if (!shouldHave && idx !== -1) list.splice(idx, 1);
    this.prefs.watch = list;
    wsSavePrefs(this.prefs);
    this.renderWatchBar();
    if (this.watchOpen) this.renderWatchPopover();
  },

  toggleWatchPopover(anchor) {
    this.watchOpen = !this.watchOpen;
    const pop = document.getElementById('ws-watch-pop');
    if (!pop) return;
    if (!this.watchOpen) { pop.classList.add('hidden'); return; }
    this.renderWatchPopover();
    pop.classList.remove('hidden');
    const rect = anchor.getBoundingClientRect();
    const left = Math.max(8, Math.min(window.innerWidth - 292, rect.left));
    const top = Math.min(window.innerHeight - 120, rect.bottom + 6);
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
  },

  closeWatchPopover() {
    this.watchOpen = false;
    const pop = document.getElementById('ws-watch-pop');
    if (pop) pop.classList.add('hidden');
  },

  renderWatchBar() {
    const el = document.getElementById('ws-watch');
    if (!el) return;
    const worldState = typeof App !== 'undefined' ? App.game : null;
    const nation = typeof UI !== 'undefined' ? UI.player() : null;
    if (!worldState || !nation || UI.choosing) {
      el.classList.add('hidden');
      this.closeWatchPopover();
      return;
    }
    el.classList.remove('hidden');
    const catalog = wsWatchCatalog(worldState, nation);
    const byId = new Map(catalog.map(item => [item.id, item]));
    const chips = this.prefs.watch
      .map(id => byId.get(id))
      .filter(Boolean)
      .map(item =>
        `<span class="ws-pin" data-ws-pin-tab="${item.tab}" title="${esc(item.label)} — click to open ${esc(this.tabLabel(item.tab))}">` +
        `<small>${esc(item.short)}</small><b class="${item.cls}">${esc(item.text)}</b>` +
        `<span class="ws-unpin" data-ws-unpin="${esc(item.id)}" title="Unpin">×</span></span>`
      )
      .join('');
    el.innerHTML = chips +
      `<button class="ws-watch-btn" data-ws-watch-toggle="1" title="Pin key metrics to the top bar">${this.prefs.watch.length ? '+ Pin' : '+ Watch'}</button>`;
  },

  renderWatchPopover() {
    const pop = document.getElementById('ws-watch-pop');
    const worldState = typeof App !== 'undefined' ? App.game : null;
    const nation = typeof UI !== 'undefined' ? UI.player() : null;
    if (!pop || !worldState || !nation) return;
    const catalog = wsWatchCatalog(worldState, nation);
    const pinned = new Set(this.prefs.watch);
    const groups = [];
    for (const item of catalog) {
      let grp = groups.find(entry => entry.name === item.group);
      if (!grp) { grp = { name: item.group, items: [] }; groups.push(grp); }
      grp.items.push(item);
    }
    let html = `<div class="wsp-head"><b>Watch List</b><button data-ws-watch-close="1" style="padding:1px 7px;font-size:11px">Done</button></div>`;
    for (const grp of groups) {
      html += `<div class="wsp-grp">${esc(grp.name)}</div>`;
      for (const item of grp.items) {
        html += `<label class="wsp-opt"><span class="wsp-l"><input type="checkbox" data-ws-watch-id="${esc(item.id)}" ${pinned.has(item.id) ? 'checked' : ''}><span>${esc(item.label)}</span></span><small class="${item.cls}">${esc(item.text)}</small></label>`;
      }
    }
    pop.innerHTML = html;
  },

  /* ---------- Card Customization ---------- */
  tagCards(container) {
    const cards = Array.from(container.children).filter(el => el.classList && el.classList.contains('card'));
    const used = new Map();
    const infos = [];
    cards.forEach((card, idx) => {
      const heading = card.querySelector('h3, h4, .formal, .paper-title');
      // A card may name itself (data-card, data-card-title) so its key stays the same when its heading
      // changes (a count, or the good it shows); otherwise the key comes from the heading.
      const rawTitle = card.dataset.cardTitle || (heading ? heading.textContent.trim().replace(/\s+/g, ' ') : `Card ${idx + 1}`);
      const base = card.dataset.card ? wsSlug(card.dataset.card, `card-${idx + 1}`) : wsSlug(rawTitle, `card-${idx + 1}`);
      const count = (used.get(base) || 0) + 1;
      used.set(base, count);
      const key = count === 1 ? base : `${base}-${count}`;
      card.dataset.wsCard = key;
      card.dataset.wsCardTitle = rawTitle.slice(0, 48);
      infos.push({ key, title: rawTitle.slice(0, 48), el: card });
    });
    return infos;
  },

  applyCardLayout(container, tabId, showControls) {
    const infos = this.tagCards(container);
    if (!infos.length) return { total: 0, hiddenCount: 0 };

    const defaultKeys = infos.map(i => i.key);
    const orderedKeys = wsApplyOrderKeys(defaultKeys, this.prefs.cardOrder[tabId]);
    const hiddenSet = new Set(Array.isArray(this.prefs.cardHidden[tabId]) ? this.prefs.cardHidden[tabId] : []);
    const byKey = new Map(infos.map(i => [i.key, i]));

    // Find insertion anchor right before the first .card (so top-level alerts above cards stay on top)
    const firstCard = infos[0].el;
    const anchor = document.createComment('ws-card-anchor');
    container.insertBefore(anchor, firstCard);

    let hiddenCount = 0;
    orderedKeys.forEach((key, idx) => {
      const info = byKey.get(key);
      if (!info) return;
      const isHidden = hiddenSet.has(key);
      if (isHidden) hiddenCount++;
      info.el.classList.toggle('ws-card-hidden', isHidden);
      const oldCtrl = info.el.querySelector(':scope > .ws-card-ctrl');
      if (oldCtrl) oldCtrl.remove();
      if (showControls) {
        const ctrl = document.createElement('div');
        ctrl.className = 'ws-card-ctrl';
        ctrl.innerHTML =
          `<span class="ws-card-name">${esc(info.title)}</span>` +
          `<span class="ws-card-btns">` +
          `<button data-ws-card-act="up" data-ws-card-key="${esc(key)}" title="Move card up" ${idx === 0 ? 'disabled' : ''}>↑</button>` +
          `<button data-ws-card-act="down" data-ws-card-key="${esc(key)}" title="Move card down" ${idx === orderedKeys.length - 1 ? 'disabled' : ''}>↓</button>` +
          `<button data-ws-card-act="popcard" data-ws-card-key="${esc(key)}" data-ws-card-title="${esc(info.title)}" title="Pop out this card in its own window">⧉</button>` +
          `<button data-ws-card-act="hide" data-ws-card-key="${esc(key)}" title="${isHidden ? 'Show card' : 'Hide card'}">${isHidden ? 'Show' : 'Hide'}</button>` +
          `</span>`;
        info.el.insertBefore(ctrl, info.el.firstChild);
      }
      container.insertBefore(info.el, anchor);
    });
    anchor.remove();
    return { total: infos.length, hiddenCount };
  },

  moveCard(tabId, cardKey, delta) {
    const body = document.getElementById('tab-body');
    if (!body) return;
    const keys = Array.from(body.children)
      .filter(el => el.classList && el.classList.contains('card') && el.dataset.wsCard)
      .map(el => el.dataset.wsCard);
    const idx = keys.indexOf(cardKey);
    const nextIdx = idx + delta;
    if (idx < 0 || nextIdx < 0 || nextIdx >= keys.length) return;
    const swapped = keys.slice();
    const tmp = swapped[idx];
    swapped[idx] = swapped[nextIdx];
    swapped[nextIdx] = tmp;
    this.prefs.cardOrder[tabId] = swapped;
    wsSavePrefs(this.prefs);
    this.onTabRendered();
    this.renderWindows();
  },

  toggleHideCard(tabId, cardKey) {
    const cur = new Set(Array.isArray(this.prefs.cardHidden[tabId]) ? this.prefs.cardHidden[tabId] : []);
    if (cur.has(cardKey)) cur.delete(cardKey);
    else cur.add(cardKey);
    this.prefs.cardHidden[tabId] = Array.from(cur);
    wsSavePrefs(this.prefs);
    this.onTabRendered();
    this.renderWindows();
  },

  resetTabCards(tabId) {
    delete this.prefs.cardOrder[tabId];
    delete this.prefs.cardHidden[tabId];
    wsSavePrefs(this.prefs);
    this.onTabRendered();
    this.renderWindows();
  },

  hasCustomLayout() {
    const hasWins = this.prefs.windows.length > 0;
    const hasOrder = Object.keys(this.prefs.cardOrder).length > 0;
    const hasHidden = Object.values(this.prefs.cardHidden).some(arr => Array.isArray(arr) && arr.length > 0);
    return hasWins || hasOrder || hasHidden;
  },

  resetLayout() {
    this.prefs.windows = [];
    this.prefs.cardOrder = {};
    this.prefs.cardHidden = {};
    this.customizing = false;
    wsSavePrefs(this.prefs);
    this.renderWindows();
    if (typeof UI !== 'undefined') UI.renderTab();
    if (typeof UI !== 'undefined' && UI.toast) UI.toast('Workspace layout reset.', 'good');
  },

  onTabRendered() {
    const bar = document.getElementById('ws-bar');
    const body = document.getElementById('tab-body');
    const nation = typeof UI !== 'undefined' ? UI.player() : null;
    if (!bar || !body) return;

    if (!nation || UI.choosing) {
      bar.classList.add('hidden');
      body.classList.remove('ws-customizing');
      this.renderWindows();
      return;
    }

    bar.classList.remove('hidden');
    body.classList.toggle('ws-customizing', this.customizing);
    const stats = this.applyCardLayout(body, UI.tab, this.customizing);
    const tabCustomized = Boolean(
      (this.prefs.cardOrder[UI.tab] && this.prefs.cardOrder[UI.tab].length) ||
      (this.prefs.cardHidden[UI.tab] && this.prefs.cardHidden[UI.tab].length)
    );

    const openHere = this.prefs.windows.filter(w => w.tab === UI.tab && w.cardKey).length;
    bar.innerHTML =
      `<button data-ws-act="cards-menu" title="Open this page's cards as small windows over the map">▦ Windows${openHere ? ` <span class="ws-count">${openHere}</span>` : ''}</button>` +
      `<button data-ws-act="popout" title="Open ${esc(this.tabLabel(UI.tab))} in a floating draggable window">⧉ Pop out</button>` +
      `<button data-ws-act="customize" class="${this.customizing ? 'active' : ''}" title="Hide, reorder, or pop out individual cards in this tab">⚙ ${this.customizing ? 'Done' : 'Cards'}</button>` +
      (stats.hiddenCount > 0 && !this.customizing
        ? `<span class="ws-hidden-pill" data-ws-act="customize" title="Click to manage hidden cards">${stats.hiddenCount} hidden</span>`
        : '') +
      `<span class="ws-sep"></span>` +
      (this.prefs.windows.length
        ? `<button data-ws-act="hide-all" class="${this.hideAll ? 'active' : ''}" title="${this.hideAll ? 'Show the hidden windows' : 'Hide every window that is not pinned'} (H)">${this.hideAll ? 'Show (H)' : 'Hide (H)'}</button>`
        : '') +
      (this.customizing && tabCustomized
        ? `<button data-ws-act="reset-tab" title="Restore default cards for this tab">Reset tab</button>`
        : '') +
      (this.hasCustomLayout()
        ? `<button data-ws-act="reset-all" title="Close floating windows and restore default card layouts">↺ Reset</button>`
        : '');

    this.renderWindows();
    if (this.menuOpen) this.renderCardsMenu();
  },

  /* ---------- The page's Windows menu ---------- */
  toggleCardsMenu(anchor) {
    if (this.menuOpen) { this.closeCardsMenu(); return; }
    const pop = document.getElementById('ws-cards-pop');
    if (!pop) return;
    this.menuOpen = true;
    this.renderCardsMenu();
    pop.classList.remove('hidden');
    const rect = anchor.getBoundingClientRect();
    pop.style.left = Math.max(8, Math.min(window.innerWidth - 300, rect.left)) + 'px';
    pop.style.top = Math.min(window.innerHeight - 160, rect.bottom + 6) + 'px';
  },

  closeCardsMenu() {
    this.menuOpen = false;
    const pop = document.getElementById('ws-cards-pop');
    if (pop) pop.classList.add('hidden');
  },

  // The cards of the page in the side panel, as #tab-body shows them (tagged by applyCardLayout).
  pageCards() {
    const body = document.getElementById('tab-body');
    if (!body) return [];
    return Array.from(body.children)
      .filter(el => el.classList && el.classList.contains('card') && el.dataset.wsCard)
      .map(el => ({ key: el.dataset.wsCard, title: el.dataset.wsCardTitle || el.dataset.wsCard }));
  },

  renderCardsMenu() {
    const pop = document.getElementById('ws-cards-pop');
    if (!pop || typeof UI === 'undefined') return;
    const cards = this.pageCards();
    const open = new Set(this.prefs.windows.filter(w => w.tab === UI.tab).map(w => w.cardKey));
    let html = `<div class="wsp-head"><b>${esc(this.tabLabel(UI.tab))} windows</b><button data-ws-menu="close" style="padding:1px 7px;font-size:11px">Done</button></div>`;
    html += '<p class="wsp-note">Each card opens as a small window over the map. Drag it by its title, pin it to keep it in place, and press H to hide the others.</p>';
    if (!cards.length) html += '<p class="wsp-note">This page has no cards to open.</p>';
    for (const c of cards) {
      const on = open.has(c.key);
      html += `<button class="wsp-card ${on ? 'on' : ''}" data-ws-menu="card" data-key="${esc(c.key)}" data-title="${esc(c.title)}" title="${on ? 'Close this window' : 'Open as a window'}"><span>${esc(c.title)}</span><small>${on ? 'open ✓' : 'open'}</small></button>`;
    }
    if (cards.length > 1) {
      html += `<div class="wsp-foot"><button data-ws-menu="all" title="Open every card of this page as windows, side by side over the map">Open all side by side</button>` +
        (open.size ? `<button data-ws-menu="none">Close these</button>` : '') + '</div>';
    }
    pop.innerHTML = html;
  },

  // The free part of the screen: everything left of the side panel, below the top bar.
  mapArea() {
    const vw = window.innerWidth, vh = window.innerHeight;
    const panel = document.getElementById('panel');
    const top = document.getElementById('topbar');
    const pr = panel ? panel.getBoundingClientRect() : null;
    const right = pr && pr.width && pr.left > vw * 0.4 ? pr.left - 8 : vw - 8;
    const tb = top ? top.getBoundingClientRect().bottom : 54;
    // The panel on the left of the map (mapside.js), while it is open.
    const lp = document.getElementById('lpanel');
    const lr = lp && !lp.classList.contains('hidden') ? lp.getBoundingClientRect() : null;
    const left = lr && lr.width ? Math.round(lr.right) + 8 : 8;
    return { left, top: Math.max(54, Math.round(tb) + 6), right: Math.max(300, right), bottom: vh - 8 };
  },

  // Open every card of a page as windows, in columns across the map from the left.
  tileTab(tabId) {
    const cards = tabId === UI.tab ? this.pageCards() : [];
    if (!cards.length) return;
    const A = this.mapArea(), w = 330, gap = 8;
    const cols = Math.max(1, Math.floor((A.right - A.left + gap) / (w + gap)));
    const perCol = Math.ceil(cards.length / cols);
    const h = Math.max(220, Math.floor((A.bottom - A.top - gap * (perCol - 1)) / perCol));
    this.batching = true;
    cards.forEach((c, i) => {
      const col = Math.floor(i / perCol), row = i % perCol;
      const box = { x: A.left + col * (w + gap), y: A.top + row * (h + gap), w, h };
      const id = `${tabId}::${c.key}`;
      const cfg = this.prefs.windows.find(x => x.id === id);
      if (cfg) { Object.assign(cfg, box); this.clampCfg(cfg); }
      else this.openWindow(tabId, c.key, c.title, box);
    });
    this.batching = false;
    wsSavePrefs(this.prefs);
    this.renderWindows();
    this.placeAll();
    this.followMap(`${tabId}::${cards[0].key}`, true);
    this.onTabRendered();
  },

  closeTabWindows(tabId) {
    for (const w of this.prefs.windows.filter(x => x.tab === tabId && x.cardKey)) this.closeWindow(w.id);
  },

  toggleHideAll() {
    this.hideAll = !this.hideAll;
    const layer = document.getElementById('ws-layer');
    if (layer) layer.classList.toggle('ws-hide-unpinned', this.hideAll);
    if (!this.hideAll) this.renderWindows();
    this.onTabRendered();
    if (typeof UI !== 'undefined' && UI.toast) {
      const n = this.prefs.windows.filter(w => !w.pinned).length;
      UI.toast(this.hideAll ? `${n} window${n === 1 ? '' : 's'} hidden. Press H to bring ${n === 1 ? 'it' : 'them'} back.` : 'Windows shown.', 'good');
    }
  },

  // Open the card of another page that holds `selector` (a slider, a table) as a window, beside the
  // window it was asked from when there is one. Falls back to opening that page in the side panel.
  openCardWith(tabId, selector, title, srcEl) {
    const methodName = TAB_VIEW_METHODS[tabId];
    const nation = UI.player(), g = App.game;
    let hit = null;
    if (methodName && nation && typeof document !== 'undefined') {
      const tmp = document.createElement('div');
      tmp.innerHTML = UI[methodName].call(UI, nation, g);
      hit = this.tagCards(tmp).find(info => (info.el.matches && info.el.matches(selector)) || info.el.querySelector(selector));
    }
    if (!hit) {
      UI.tab = tabId;
      const tb = document.getElementById('tab-body');
      if (tb) tb.scrollTop = 0;
      UI.renderTab();
      return null;
    }
    const existing = this.prefs.windows.find(w => w.id === `${tabId}::${hit.key}`);
    if (existing) {
      if (this.hideAll) this.toggleHideAll();
      this.focusWindow(existing.id);
      return existing;
    }
    let box = null;
    const from = srcEl && srcEl.closest ? srcEl.closest('.ws-win') : null;
    const fromCfg = from && this.prefs.windows.find(w => w.id === from.dataset.wsWin);
    if (fromCfg) {
      const A = this.mapArea(), w = Math.max(320, fromCfg.w), h = Math.max(300, fromCfg.h);
      const right = fromCfg.x + fromCfg.w + 6;
      box = { x: right + w <= A.right ? right : Math.max(A.left, fromCfg.x - w - 6), y: fromCfg.y, w, h };
    }
    return this.openWindow(tabId, hit.key, title || hit.title, box);
  },

  /* ---------- Floating Windows ---------- */
  // Keep a window's box on screen; true when it moved.
  clampCfg(cfg) {
    const vw = window.innerWidth, vh = window.innerHeight, ox = cfg.x, oy = cfg.y, ow = cfg.w, oh = cfg.h;
    cfg.w = Math.max(280, Math.min(vw - 16, cfg.w));
    cfg.h = Math.max(220, Math.min(vh - 62, cfg.h));
    cfg.x = Math.max(8, Math.min(vw - Math.min(cfg.w, 160), cfg.x));
    cfg.y = Math.max(54, Math.min(vh - 64, cfg.y));
    return cfg.x !== ox || cfg.y !== oy || cfg.w !== ow || cfg.h !== oh;
  },

  placeAll() {
    for (const cfg of this.prefs.windows) {
      const el = this.winEls.get(cfg.id);
      if (!el) continue;
      el.style.left = cfg.x + 'px'; el.style.top = cfg.y + 'px';
      el.style.width = cfg.w + 'px'; el.style.height = cfg.h + 'px';
    }
  },

  openWindow(tabId, cardKey, cardTitle, box) {
    const winKey = cardKey ? `${tabId}::${cardKey}` : tabId;
    const existing = this.prefs.windows.find(w => w.id === winKey);
    if (this.hideAll) this.toggleHideAll();
    if (existing) {
      this.focusWindow(winKey);
      if (!this.batching) this.followMap(winKey, true);
      return existing;
    }
    const offset = (this.prefs.windows.length % 6) * 28;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const w = Math.min(410, Math.max(300, Math.round(vw * 0.31)));
    const h = Math.min(cardKey ? 360 : 520, Math.max(260, Math.round(vh * 0.62)));
    const x = Math.max(16, Math.min(vw - w - 450, 42 + offset));
    const y = Math.max(72, Math.min(vh - h - 24, 108 + offset));

    const cfg = {
      id: winKey,
      tab: tabId,
      cardKey: cardKey || null,
      cardTitle: cardTitle || null,
      x,
      y,
      w,
      h,
      pinned: false,
    };
    if (box) { Object.assign(cfg, box); this.clampCfg(cfg); }
    // A card may name the map mode that tells its story (data-map-mode), over its page's.
    if (cardKey && typeof document !== 'undefined') {
      const cardEl = Array.from(document.querySelectorAll('#tab-body [data-ws-card]')).find(el => el.dataset.wsCard === cardKey);
      if (cardEl && cardEl.dataset.mapMode) cfg.mapMode = cardEl.dataset.mapMode;
    }
    this.prefs.windows.push(cfg);
    if (this.batching) return cfg;
    wsSavePrefs(this.prefs);
    this.renderWindows();
    this.focusWindow(winKey);
    this.followMap(winKey, true);
    this.onTabRendered();
    return cfg;
  },

  // Switch the map to the window's story: always when the player opens a window, on focus only while the
  // player has not picked a map mode of their own since.
  followMap(winId, opened) {
    if (typeof UI === 'undefined' || typeof App === 'undefined') return;
    const mode = wsMapModeFor(this.prefs.windows.find(w => w.id === winId));
    if (!mode) return;
    if (opened) UI.mapModeManual = false;
    else if (UI.mapModeManual) return;
    if (UI.mapMode === mode) return;
    UI.mapMode = mode;
    if (App.redraw) App.redraw();
    if (UI.renderMapModes) UI.renderMapModes();
  },

  closeWindow(winId) {
    const wasFocused = this.focusedId === winId;
    this.prefs.windows = this.prefs.windows.filter(w => w.id !== winId);
    wsSavePrefs(this.prefs);
    const el = this.winEls.get(winId);
    if (el) { el.remove(); this.winEls.delete(winId); }
    // The next window comes to the front (on a narrow screen, the next sheet).
    const rest = this.prefs.windows;
    if (wasFocused && rest.length) this.focusWindow(rest[rest.length - 1].id);
    if (this.hideAll && !rest.some(w => !w.pinned)) {
      this.hideAll = false;
      const layer = document.getElementById('ws-layer');
      if (layer) layer.classList.remove('ws-hide-unpinned');
    }
    this.onTabRendered();
  },

  togglePin(winId) {
    const cfg = this.prefs.windows.find(w => w.id === winId);
    if (!cfg) return;
    cfg.pinned = !cfg.pinned;
    wsSavePrefs(this.prefs);
    const el = this.winEls.get(winId);
    if (el) {
      el.classList.toggle('ws-pinned', cfg.pinned);
      const b = el.querySelector('[data-ws-win-pin]');
      if (b) { b.classList.toggle('active', cfg.pinned); b.title = this.pinTitle(cfg); }
    }
  },

  pinTitle(cfg) {
    return cfg.pinned ? 'Unpin: let it move again, and hide with the others' : 'Pin: lock it in place and keep it when the others are hidden (H)';
  },

  // On a narrow screen only the front window shows, as a full-screen sheet; this brings the next one up.
  nextSheet(winId) {
    const ids = this.prefs.windows.map(w => w.id);
    if (ids.length < 2) return;
    const i = ids.indexOf(winId);
    this.focusWindow(ids[(i + 1) % ids.length]);
  },

  focusWindow(winId) {
    this.focusedId = winId;
    this.zTop += 1;
    for (const [id, el] of this.winEls.entries()) {
      el.classList.toggle('ws-focused', id === winId);
      if (id === winId) el.style.zIndex = String(this.zTop);
    }
  },

  buildWindowElement(cfg) {
    const el = document.createElement('section');
    el.className = 'ws-win';
    el.dataset.wsWin = cfg.id;
    el.style.left = cfg.x + 'px';
    el.style.top = cfg.y + 'px';
    el.style.width = cfg.w + 'px';
    el.style.height = cfg.h + 'px';
    el.style.zIndex = String(++this.zTop);
    if (cfg.pinned) el.classList.add('ws-pinned');

    const titleText = cfg.cardTitle ? `${this.tabLabel(cfg.tab)} · ${cfg.cardTitle}` : this.tabLabel(cfg.tab);
    el.innerHTML =
      `<div class="ws-head">` +
      `<span class="ws-title">${esc(titleText)}</span>` +
      `<span class="ws-hbtns">` +
      `<button class="ws-next" data-ws-win-next="${esc(cfg.id)}" title="Next window">⇆</button>` +
      `<button data-ws-win-pin="${esc(cfg.id)}" class="ws-pin-btn ${cfg.pinned ? 'active' : ''}" title="${this.pinTitle(cfg)}">📌</button>` +
      (WS_WINDOW_ONLY[cfg.tab] ? '' : `<button data-ws-win-dock="${esc(cfg.id)}" title="Open in side panel">⇥</button>`) +
      `<button data-ws-win-close="${esc(cfg.id)}" title="Close window">✕</button>` +
      `</span></div>` +
      `<div class="ws-body"></div>` +
      `<div class="ws-resize" title="Drag to resize"></div>`;

    el.addEventListener('pointerdown', () => { const was = this.focusedId; this.focusWindow(cfg.id); if (was !== cfg.id) this.followMap(cfg.id, false); });

    // Title-bar drag
    const head = el.querySelector('.ws-head');
    head.addEventListener('pointerdown', e => {
      if (e.target.closest('button') || cfg.pinned || this.narrow()) return;
      e.preventDefault();
      head.setPointerCapture(e.pointerId);
      const startX = e.clientX;
      const startY = e.clientY;
      const origX = cfg.x;
      const origY = cfg.y;
      // Edges to snap to: the screen below the top bar, the side panel, and the other windows in view.
      // Holding Alt moves the window freely.
      const A = this.mapArea();
      const bounds = { left: 8, top: A.top, right: window.innerWidth - 8, bottom: window.innerHeight - 8 };
      const others = this.prefs.windows.filter(o => o.id !== cfg.id && !(this.hideAll && !o.pinned));
      if (A.right < bounds.right - 8) others.push({ x: A.right + 8, y: -1e5, w: 0, h: 0 });
      if (A.left > 16) others.push({ x: A.left - 14, y: -1e5, w: 0, h: 0 });
      const onMove = ev => {
        let x = Math.max(8, Math.min(window.innerWidth - 120, origX + (ev.clientX - startX)));
        let y = Math.max(54, Math.min(window.innerHeight - 64, origY + (ev.clientY - startY)));
        if (!ev.altKey) {
          const snapped = wsSnapBox({ x, y, w: cfg.w, h: cfg.h }, bounds, others);
          x = snapped.x;
          y = Math.max(54, snapped.y);
        }
        cfg.x = x;
        cfg.y = y;
        el.style.left = cfg.x + 'px';
        el.style.top = cfg.y + 'px';
      };
      const onUp = () => {
        head.removeEventListener('pointermove', onMove);
        head.removeEventListener('pointerup', onUp);
        head.removeEventListener('pointercancel', onUp);
        wsSavePrefs(this.prefs);
      };
      head.addEventListener('pointermove', onMove);
      head.addEventListener('pointerup', onUp);
      head.addEventListener('pointercancel', onUp);
    });

    // Corner resize
    const resizer = el.querySelector('.ws-resize');
    resizer.addEventListener('pointerdown', e => {
      if (cfg.pinned) return;
      e.preventDefault();
      e.stopPropagation();
      resizer.setPointerCapture(e.pointerId);
      const startX = e.clientX;
      const startY = e.clientY;
      const origW = cfg.w;
      const origH = cfg.h;
      const onMove = ev => {
        cfg.w = Math.max(280, Math.min(window.innerWidth - cfg.x - 10, origW + (ev.clientX - startX)));
        cfg.h = Math.max(220, Math.min(window.innerHeight - cfg.y - 10, origH + (ev.clientY - startY)));
        el.style.width = cfg.w + 'px';
        el.style.height = cfg.h + 'px';
      };
      const onUp = () => {
        resizer.removeEventListener('pointermove', onMove);
        resizer.removeEventListener('pointerup', onUp);
        resizer.removeEventListener('pointercancel', onUp);
        wsSavePrefs(this.prefs);
      };
      resizer.addEventListener('pointermove', onMove);
      resizer.addEventListener('pointerup', onUp);
      resizer.addEventListener('pointercancel', onUp);
    });

    // Header buttons
    head.addEventListener('click', e => {
      const closeBtn = e.target.closest('[data-ws-win-close]');
      if (closeBtn) { this.closeWindow(cfg.id); return; }
      if (e.target.closest('[data-ws-win-pin]')) { this.togglePin(cfg.id); return; }
      if (e.target.closest('[data-ws-win-next]')) { this.nextSheet(cfg.id); return; }
      const dockBtn = e.target.closest('[data-ws-win-dock]');
      if (dockBtn) {
        UI.tab = cfg.tab;
        this.closeWindow(cfg.id);
        UI.renderTab();
      }
    });

    // Interactive body delegation matching #tab-body
    const body = el.querySelector('.ws-body');
    body.addEventListener('click', e => {
      const actEl = e.target.closest('[data-act]');
      if (!actEl || actEl.disabled) return;
      if (actEl.tagName === 'A') e.preventDefault();
      UI.handleAct(actEl.dataset.act, actEl.dataset, actEl);
    });
    body.addEventListener('input', e => {
      const inp = e.target;
      if (inp.dataset.bloctariff) {
        setBlocTariff(App.game, +inp.dataset.bloctariff, parseFloat(inp.value));
        const bid = 'bt-' + inp.dataset.bloctariff;
        document.querySelectorAll('#' + bid + ', [data-ws-id="' + bid + '"]').forEach(lb => { lb.textContent = pct(+inp.value); });
        return;
      }
      if (!inp.dataset.policy) return;
      if (setPolicy(App.game, inp.dataset.policy, parseFloat(inp.value))) {
        UI.updatePolicyLabels();
        UI.renderTopbar();
      }
    });
    body.addEventListener('change', e => {
      const sel = e.target;
      const key = sel.id || sel.dataset.wsId;
      if (sel.dataset.qprov) { setQueuedProvince(App.game, sel.dataset.qprov, sel.value); UI.refresh(); return; }
      if (key === 'build-t') { UI.buildT = sel.value; UI.refresh(); return; }
      if (key === 'build-p') { UI.buildP = sel.value; return; }
    });
    body.addEventListener('pointerdown', e => { if (e.target.matches('input[type=range]')) UI.dragging = true; });

    return el;
  },

  renderWindows() {
    const layer = document.getElementById('ws-layer');
    if (!layer) return;
    const worldState = typeof App !== 'undefined' ? App.game : null;
    const nation = typeof UI !== 'undefined' ? UI.player() : null;
    const active = Boolean(worldState && nation && !UI.choosing);

    layer.style.display = active ? '' : 'none';
    if (!active) return;

    layer.classList.toggle('ws-hide-unpinned', this.hideAll);
    const wantedIds = new Set(this.prefs.windows.map(w => w.id));
    const viewCache = new Map(); // one render of each page per refresh, however many of its cards are open
    const focusEl = typeof document !== 'undefined' ? document.activeElement : null;
    for (const [id, el] of this.winEls.entries()) {
      if (!wantedIds.has(id)) {
        el.remove();
        this.winEls.delete(id);
      }
    }

    for (const cfg of this.prefs.windows) {
      const methodName = TAB_VIEW_METHODS[cfg.tab];
      if (!methodName || typeof UI[methodName] !== 'function') continue;

      let el = this.winEls.get(cfg.id);
      if (!el) {
        el = this.buildWindowElement(cfg);
        layer.appendChild(el);
        this.winEls.set(cfg.id, el);
      }
      const body = el.querySelector('.ws-body');
      // Leave alone a window that is hidden, or that the player is typing in or dragging a slider in:
      // redrawing it would take their focus or their slider away. It catches up on the next refresh.
      if (body.childElementCount) {
        if (this.hideAll && !cfg.pinned) continue;
        const busy = focusEl && body.contains(focusEl) && (UI.dragging || focusEl.matches('input, select, textarea'));
        if (busy) continue;
      }
      const scrollTop = body.scrollTop;
      const openDetails = Array.from(body.querySelectorAll('details')).map(d => d.open);
      if (!viewCache.has(cfg.tab)) viewCache.set(cfg.tab, UI[methodName].call(UI, nation, worldState));
      body.innerHTML = viewCache.get(cfg.tab);

      if (cfg.cardKey) {
        const infos = this.tagCards(body);
        const match = infos.find(info => info.key === cfg.cardKey);
        if (match) {
          body.innerHTML = '';
          body.appendChild(match.el);
        } else {
          body.innerHTML = `<p class="small muted" style="padding:8px">${esc(cfg.cardTitle || 'This card')} has nothing to show right now. <a href="#" data-act="tab" data-tab="${esc(cfg.tab)}">Open ${esc(this.tabLabel(cfg.tab))}</a></p>`;
        }
      } else {
        this.applyCardLayout(body, cfg.tab, false);
      }
      body.querySelectorAll('[id]').forEach(node => {
        node.dataset.wsId = node.id;
        node.removeAttribute('id');
      });
      body.querySelectorAll('details').forEach((d, i) => { if (i < openDetails.length) d.open = openDetails[i]; });
      body.scrollTop = scrollTop;
    }
    // Exactly one window is in front (on a narrow screen it is the only one shown, as a sheet).
    const ws = this.prefs.windows;
    if (ws.length && !ws.some(w => w.id === this.focusedId)) this.focusWindow(ws[ws.length - 1].id);
  },

  narrow() { return typeof window !== 'undefined' && window.innerWidth <= 900; },
};

if (typeof window !== 'undefined') {
  window.addEventListener('DOMContentLoaded', () => Workspace.install());
}
