# Architecture Overview — *The World As It Should Be*

## 1. Runtime & Module Architecture
- **Stack:** Zero-bundler vanilla ES6/strict-mode browser application loaded via classic `<script>` tags in [index.html](index.html) and executed in headless Node via `vm.createContext` in [tools/load.js](tools/load.js).
- **Strict Separation (Enforced by [tools/test.js](tools/test.js)):**
  - Simulation scripts (`SIM_FILES` in `tools/load.js`, matching script order in `index.html`) are strictly DOM-free so the engine runs identically in browser and Node harnesses.
  - UI scripts (`js/ui*.js`, `js/render.js`, `js/map3d*.js`, `js/workspace.js`, `js/diploweb.js`, `js/econvisuals.js`, `js/warvisuals.js`, `js/screencharts.js`, `js/main.js`) remain read-only with respect to game state (`9/9` automated mutation-boundary checks).
  - No top-level symbol may be defined across two script files (enforced on `main`).
  - Simulation caches that do not represent persistent model state use module-local structures (such as `_TECH_CACHE` `WeakMap` in [js/tech.js](js/tech.js)) rather than enumerable `_`-prefixed fields on state objects so `tools/fingerprint.js` deterministic hashes remain unaffected.

## 2. File & Subsystem Map (`39,802` LOC across `91` JS, CSS & Tool files)
### Core Clock, PRNG, Formatting & Unified Actions
- [js/time.js](js/time.js): `TIME` calendar constants (28 days/month, weekly economy step `STEP_DAYS = 7`), rate helpers (`perStep`, `perMonth`, `yearlyOf`, `decay`, `smooth`), `advanceClock`, and `SYSTEMS` scheduler (`runSchedule`).
- [js/rng.js](js/rng.js): Mulberry32 seeded PRNG (`RNG`), hardened `clamp` (defending `NaN` and inverted bounds), `lerp`, `pick`.
- [js/format.js](js/format.js), [js/names.js](js/names.js): HTML escaping (`esc`), money/flow/pop formatters (`fmtMoney`, `fmtFlow`, `fmtPop`), procedural naming & Roman numerals.
- [js/actions.js](js/actions.js): Unified Step 0 action registry & execution gateway added in PR `#125` (consolidating 13 former ad-hoc action tables).

### World Generation & Geography
- [js/earth-data.js](js/earth-data.js), [js/countries-data.js](js/countries-data.js), [js/country-mask.js](js/country-mask.js): Earth coastline raster and country boundary presets.
- [js/mapgen.js](js/mapgen.js): Tectonic/Voronoi map generator (`Continents`, `Pangaea`, `Archipelago`, `Earth`), province terrain/coastal/river/mountain graphs, arable land and raw resource endowments, initial country territories, neighbor adjacency, and sea-lane caches.

### Economic, Financial & Trade Engine
- [js/economy.js](js/economy.js): Weekly production/consumption (`tickProduction`), accounting/labor hiring/demographics/construction (`tickAccounts`), bloc + world market clearing (`clearMarkets`), price formation (`E.prices`, `E.pprod`), building profitability/idle closing, `buildingProspects`, private/state investment & build queue, and `absorbTradeAccounts`.
- [js/money.js](js/money.js): Central bank interest-rate rules, money supply growth, Fisher-style price-level expectations (`pl`, `pi`, `piE`), sticky nominal wages (`wIdx`), and inflation erosion of debt/savings.
- [js/credit.js](js/credit.js): Private corporate credit, leverage cycles, business defaults (`bkPending`), bank equity (`bankCap`), banking crises, and bailouts.
- [js/fiscal.js](js/fiscal.js): Closed-loop sovereign debt holders (`debtTotal`, `reconcileDebtHolders`), interest spread & lending refusals, default/haircuts, UI/unemployment insurance, and fiscal stance rules.
- [js/payments.js](js/payments.js): Exchange rates (`fx`, `fxNom`), foreign currency reserves, foreign borrowing, capital flight, balance-of-payments crises, and `fxWeights` trade squeeze.
- [js/tradeflows.js](js/tradeflows.js), [js/tradeview.js](js/tradeview.js), [js/capitalview.js](js/capitalview.js): Bilateral trade & capital flow estimation and read-only diagnostic breakdowns.
- [js/pain.js](js/pain.js), [js/winners.js](js/winners.js), [js/exposure.js](js/exposure.js): Attributing economic shocks (inflation, slumps, tariffs, currency swings) to pop classes and interest groups.

### Population & Society
- [js/peoples.js](js/peoples.js): Cultural/religious demographics, minority citizenship laws, assimilation, internal/external migration (with mortality risk in winter/flight), and irredentist claims.
- [js/society.js](js/society.js): Urban housing stock & slums (`stepCities`), demographic transition (`developmentOf`, `naturalGrowth`), healthcare, inequality (`giniOf`), and regional harvest shocks.

### Politics, Governments, Laws, Movements & Characters
- [js/governments.js](js/governments.js): **7** government forms (`democracy`, `constMonarchy`, `absMonarchy`, `junta`, `communist`, `fascist`, `theocracy`), political compass targets, faction bases, and traits.
- [js/laws.js](js/laws.js): Constitutional categories, interest-group targets (`interestDemand`), and parliamentary/decree bill negotiation.
- [js/coalitions.js](js/coalitions.js), [js/arena.js](js/arena.js): Proportional/majoritarian parliamentary coalitions, press barons, court politics.
- [js/movements.js](js/movements.js), [js/ideas.js](js/ideas.js), [js/figures.js](js/figures.js): Political movements & street uprisings, intellectual currents/pan-national unification, and thinkers/writers/inventors.
- [js/characters.js](js/characters.js): Leaders, cabinet ministers (departmental hooks across police, press, audits, army, embassies), generals, dissidents, opposition leaders.
- [js/dilemmas.js](js/dilemmas.js), [js/tech.js](js/tech.js): Structural regime dilemmas and technology tree (`Industry`, `Land`, `Society`, `Military`) with cached research aggregation (`WeakMap`).

### Diplomacy, Empire, War & Internal Conflict
- [js/sim.js](js/sim.js): Top-level game creation (`createGame`), `SYSTEMS` tick schedule, country approval/stability/unrest/election updates (`tickCountry`), diplomacy (`tickDiplomacy`, `performDiplo`), peace negotiation, AI automation (`aiHeedBackers`), history recording (`recordHistory`), and JSON save serialization (`serializeGame`, `deserializeGame`).
- [js/empire.js](js/empire.js), [js/federal.js](js/federal.js), [js/blocs.js](js/blocs.js): Vassals/puppets, federal regions/autonomy/separatism/SEZs, international military/trade blocs.
- [js/warfare.js](js/warfare.js), [js/worldwar.js](js/worldwar.js), [js/revanchism.js](js/revanchism.js): Frontline warfare, mobilization, war casualties fed back to soldier/peasant pops, coalition/world wars, post-defeat revanchism.
- [js/civilwar.js](js/civilwar.js), [js/agency.js](js/agency.js): Multilateral civil wars & wars of secession (province split, defections, foreign aid), AI strategic agency & cabinet scandals.

### Narrative, Events, Verification Harnesses & Presentation
- [js/events.js](js/events.js), [js/events-more.js](js/events-more.js): `79` weighted contextual events with `231` options (`214` / `93%` causing simulation-real changes), chains, and painted plate tags.
- [js/campaign.js](js/campaign.js), [js/balance.js](js/balance.js): *The First Republic* guided campaign and difficulty scaling.
- [js/alerts.js](js/alerts.js), [js/outliner.js](js/outliner.js), [js/newspaper.js](js/newspaper.js), [js/historybook.js](js/historybook.js), [js/pies.js](js/pies.js): HUD alerts, outliner groups, annual newspaper editions, historical chronicle, donut breakdowns.
- [js/render.js](js/render.js), [js/map3d.js](js/map3d.js), [js/map3d-models.js](js/map3d-models.js), [js/map3d-shaders.js](js/map3d-shaders.js): 2D canvas atlas/labels renderer + Three.js tabletop terrain/seasonal 3D map.
- [js/art.js](js/art.js), [js/portrait.js](js/portrait.js): Procedural flags, SVG icons (including `'trade'`), event illustrations, modular 2.5D portrait compositor.
- [js/ui.js](js/ui.js), [js/ui-views.js](js/ui-views.js), [js/ui-dialogs.js](js/ui-dialogs.js), [js/ui-charts.js](js/ui-charts.js), [js/ui-trade.js](js/ui-trade.js): Main HUD, 14 inspection tabs, modals, charts, tooltips.
- [js/diploweb.js](js/diploweb.js), [js/econvisuals.js](js/econvisuals.js), [js/warvisuals.js](js/warvisuals.js), [js/screencharts.js](js/screencharts.js), [js/workspace.js](js/workspace.js): Interactive SVG visualizations and floating multi-window workspace.
- [js/saves.js](js/saves.js), [js/settings.js](js/settings.js), [js/main.js](js/main.js): IndexedDB + localStorage persistence, accessibility prefs (`isColorblind`, `isReducedMotion`), game loop controller.
- **Verification Harnesses (`tools/`):** [tools/test.js](tools/test.js) (`142` unit/integration tests using `structuredClone` base fixtures), [tools/browser-test.js](tools/browser-test.js) (Playwright Chromium smoke suite), [tools/stress-test.js](tools/stress-test.js) (`1y–1,000y` headless multi-seed stress benchmark), [tools/invariants.js](tools/invariants.js) + [tools/invariants-checks.js](tools/invariants-checks.js), [tools/prudence.js](tools/prudence.js), [tools/events-audit.js](tools/events-audit.js), [tools/balance-report.js](tools/balance-report.js), [tools/fingerprint.js](tools/fingerprint.js), [tools/simtest.js](tools/simtest.js), [tools/econtest.js](tools/econtest.js).

## 3. Simulation Tick Pipeline (`SYSTEMS` in `js/sim.js`)
Monthly time runs on 28 daily ticks across 4 weekly economic intervals (`STEP_DAYS = 7`). `runSchedule` orchestrates systems on distinct cadences:
1. **Economy (`step: 7`):** `tickEconomy` -> `tickProduction` -> `clearMarkets` (bloc then world markets) -> `tickAccounts` (pop income, spending, wealth, SOL, labor hiring/firing, natural growth, private/state investment) -> `stepCities`.
2. **Money, Credit & Payments (`step: 7 / 28`):** Monetary policy/inflation expectations -> private credit/defaults -> balance of payments / exchange rates / reserves.
3. **Nations & Fiscal (`month`):** `tickCountry` (`financeBudget` runs here, synchronizing `-treasury` with `debtTotal(debt)` holders, checking bonded default thresholds, plus approval/stability/unrest/elections/legitimacy).
4. **Post-`nations` Monthly Systems & Reconciliation:** `subjects`, `civilwars`, `diplomacy` (`tickDiplomacy` treaties/wars), `debtSync` (reconciles sovereign debt holders via `reconcileDebtHolders` after post-`nations` spending such as diplomacy actions in PR `#126`), `politics`, `events`, `tech`, `blocs`, `federal`, `movements`, `characters`, `figures`, `revanchism`, `history`.
> [!NOTE]
> **Post-`nations` Ordering Resolution (PR `#126`):** Adding the monthly `debtSync` pass (`reconcileDebtHolders`) after diplomacy resolved the PR `#126` `closed loop: state debt has real holders` failure (`BUG-002`). Future systems adding direct mid-tick or post-`nations` treasury deductions should still route through a shared treasury-reconciliation helper so holder totals remain invariant everywhere.
