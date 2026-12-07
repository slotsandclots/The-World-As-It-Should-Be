# Architecture Overview — *The World As It Should Be*

## 1. Runtime & Module Architecture
- **Stack:** Zero-bundler vanilla ES6/strict-mode browser application loaded via classic `<script>` tags in [index.html](index.html) and executed in headless Node via `vm.createContext` in [tools/load.js](tools/load.js).
- **Strict Separation (Enforced by [tools/test.js](tools/test.js)):**
  - Simulation scripts (`50` `SIM_FILES` in `tools/load.js`, matching script order in `index.html`) are strictly DOM-free so the engine runs identically in browser and Node harnesses.
  - UI scripts (`js/ui*.js`, `js/render.js`, `js/map3d*.js`, `js/workspace.js`, `js/diploweb.js`, `js/econvisuals.js`, `js/warvisuals.js`, `js/screencharts.js`, `js/main.js`) remain read-only with respect to game state (automated mutation-boundary checks).
  - No top-level symbol may be defined across two script files (enforced on `main`).
  - Simulation caches that do not represent persistent model state use module-local structures (such as `_TECH_CACHE` `WeakMap` in [js/tech.js](js/tech.js)) rather than enumerable `_`-prefixed fields on state objects so `tools/fingerprint.js` deterministic hashes remain unaffected.

## 2. File & Subsystem Map (`44,155` LOC across `92` non-vendor JS, CSS & Tool files; `94` / `44,298` incl. `index.html` & Three.js)
### Core Clock, PRNG, Formatting & Unified Actions
- [js/time.js](js/time.js): `TIME` calendar constants (monthly clock + weekly `RHYTHM.WEEK` economic step `0.25` months), rate helpers (`perStep`, `perYear`, `yearlyOf`, `monthlyOf`, `annualize`, `rateOf`, `decay`, `smooth`), and `SYSTEMS` scheduler (`runSchedule`).
- [js/rng.js](js/rng.js): Mulberry32 seeded PRNG (`RNG`), hardened `clamp` (defending `NaN` and inverted bounds), `lerp`, `pick`.
- [js/format.js](js/format.js), [js/names.js](js/names.js): HTML escaping (`esc`), money/flow/pop formatters (`fmtMoney`, `fmtFlow`, `fmtPop`), procedural naming & Roman numerals.
- [js/actions.js](js/actions.js): Unified Step 0 action registry (`ACTION_REGISTRY`, `checkAction`, `listActions`, `performAction`, `mandateWait`) consolidating 13 action tables on country-stored cooldowns and political mandate (`political capital` retired across Steps 0–6).

### World Generation & Geography
- [js/earth-data.js](js/earth-data.js), [js/countries-data.js](js/countries-data.js), [js/country-mask.js](js/country-mask.js): Earth coastline raster and country boundary presets.
- [js/mapgen.js](js/mapgen.js): Tectonic/Voronoi map generator (`Continents`, `Pangaea`, `Archipelago`, `Earth`), province terrain/coastal/river/mountain graphs, arable land and raw resource endowments, initial country territories, neighbor adjacency, and sea-lane caches.

### Economic, Financial & Trade Engine
- [js/economy.js](js/economy.js): Weekly production/consumption (`tickProduction`), accounting/labor hiring/demographics/construction (`tickAccounts`), bloc + world market clearing (`clearMarkets`), `7` economic/ownership models (`ECON_MODELS`, `ownersAllowed`, `privateOwnersAllowed`), per-sector nationalization/privatization/subsidies/export bans/strategic stockpiles, construction queue (`runQueue`), and `absorbTradeAccounts`.
- [js/money.js](js/money.js): Central bank interest-rate rules, money supply growth, Fisher-style price-level expectations (`pl`, `pi`, `piE`), sticky nominal wages (`wIdx`), hyperinflation tightening guard (`aiMoney`), and inflation erosion of debt/savings.
- [js/credit.js](js/credit.js): Corporate credit (`rateL` in real terms, law-relative `capRef` & regulated `capLev`), leverage cycles, business defaults (`bkPending`), bank equity (`bankCap >= 0`), recovery cooldown (`lastCrisis`), banking crises, and bailouts.
- [js/fiscal.js](js/fiscal.js): Closed-loop sovereign debt holders (`debtTotal`, `reconcileDebtHolders`, `adjustTreasury`), arrears write-down on `defaultOnDebt`, interest spread & lending refusals, UI/unemployment insurance, and fiscal stance rules (`aiDebt` excludes non-interest arrears from bonded thresholds).
- [js/payments.js](js/payments.js): Exchange rates (`fx`, `fxNom`), foreign currency reserves, foreign borrowing, capital flight, balance-of-payments crises, foreign default `bankCap >= 0` floor, and `fxWeights` trade squeeze.
- [js/tradeflows.js](js/tradeflows.js), [js/tradeview.js](js/tradeview.js), [js/capitalview.js](js/capitalview.js): Bilateral trade & capital flow estimation and read-only diagnostic breakdowns.
- [js/pain.js](js/pain.js), [js/winners.js](js/winners.js), [js/exposure.js](js/exposure.js): Attributing economic shocks (inflation, slumps, tariffs, currency swings) to pop classes and interest groups (`privateOwnersAllowed` gate excludes `cooperative` from private-owner `business` blame).

### Population & Society
- [js/peoples.js](js/peoples.js): Cultural/religious demographics, minority citizenship laws, assimilation, internal/external migration (`journeyLoss`), and irredentist claims.
- [js/society.js](js/society.js): Urban housing stock & slums (`stepCities`), demographic transition (`developmentOf`, `naturalGrowth`), healthcare, inequality (`giniOf`), and regional harvest shocks.

### Politics, Governments, Regimes, Laws, Movements & Characters
- [js/governments.js](js/governments.js): **11** government forms (`democracy`, `constMonarchy`, `absMonarchy`, `junta`, `communist`, `fascist`, `theocracy`, `technocracy`, `oligarchy`, `councilRepublic`, `corporateState`), political compass targets, faction bases, and traits.
- [js/regimes.js](js/regimes.js): Regime-specific governing mechanisms (`REGIME_ACTIONS` shared by player and AI): Communist Five-Year Plans (`regimeInvestWeight`), Junta officer cohesion & coup-proofing, Constitutional Monarchy royal prerogative, Theocracy literacy-vs-faith legitimacy, Fascist cult & autarky drives, Technocratic performance legitimacy, Oligarchy property franchise, Council Republic workplace democracy, and Corporate State syndicate boards.
- [js/laws.js](js/laws.js): Constitutional categories (including emergent `constitutionLabel`), mandate calculation (`mandateOf`), interest-group targets (`interestDemand`), and parliamentary/decree bill negotiation.
- [js/coalitions.js](js/coalitions.js), [js/arena.js](js/arena.js): Proportional/majoritarian/property parliamentary coalitions, press barons, court politics, AI crisis resolution (`resolveEventFor`).
- [js/movements.js](js/movements.js), [js/ideas.js](js/ideas.js), [js/figures.js](js/figures.js): Political movements & street uprisings (`coopt` on `adjustTreasury`), intellectual currents/pan-national unification, and thinkers/writers/inventors (`country: c.id` Hall attribution).
- [js/characters.js](js/characters.js): Leaders, cabinet ministers (departmental hooks across police, press, audits, army, embassies), generals, dissidents, opposition leaders.
- [js/dilemmas.js](js/dilemmas.js), [js/tech.js](js/tech.js): Structural regime dilemmas (bank rescues, debt/BoP crises) and technology tree (`Industry`, `Land`, `Society`, `Military`) with cached research aggregation (`WeakMap`).

### Diplomacy, Empire, War & Internal Conflict
- [js/sim.js](js/sim.js): Top-level game creation (`createGame`), `SYSTEMS` tick schedule, province cession scaling (`transferProvince`), country elimination (`eliminateCountry` + `pruneBlocMembers`), approval/stability/unrest/election updates (`tickCountry`, `c._why.legitimacy`), diplomacy (`tickDiplomacy`, `performDiplo`), peace negotiation, AI automation (`aiHeedBackers`), history recording (`recordHistory`), and JSON save serialization (`serializeGame`, `deserializeGame`).
- [js/empire.js](js/empire.js), [js/federal.js](js/federal.js), [js/blocs.js](js/blocs.js): Vassals/puppets/protectorates/colonies (`freeSubject`, `makeSubject` + `pruneBlocMembers`, `tickSubjects`, `investSubject` on `adjustTreasury`), federal regions/autonomy/separatism/SEZs (`federalFormal` formatting across all 11 govs), international military/trade blocs (`pruneBlocMembers`).
- [js/warfare.js](js/warfare.js), [js/worldwar.js](js/worldwar.js), [js/revanchism.js](js/revanchism.js): Frontline warfare, mobilization, war casualties fed back to soldier/peasant pops, coalition/world wars, post-defeat revanchism.
- [js/civilwar.js](js/civilwar.js), [js/agency.js](js/agency.js): Multilateral civil wars & wars of secession (province split, defections, foreign aid `backCivilWar`, reunification `reconcileDebtHolders`), AI strategic agency & cabinet skimming (`adjustTreasury`).

### Narrative, Events, Verification Harnesses & Presentation
- [js/events.js](js/events.js), [js/events-more.js](js/events-more.js): `79` weighted contextual events with `231` options (`219` / `94.8%` causing simulation-real changes), chains, `resolveEvent` debt reconciliation, `evShiftGrievance` `0..1` normalization, `addBuilding` state-enterprise flags, null/trait guards, and painted plate tags.
- [js/campaign.js](js/campaign.js), [js/balance.js](js/balance.js): *The First Republic* guided campaign (endings covering all `11` regimes) and difficulty scaling.
- [js/alerts.js](js/alerts.js), [js/outliner.js](js/outliner.js), [js/newspaper.js](js/newspaper.js), [js/historybook.js](js/historybook.js), [js/pies.js](js/pies.js): HUD alerts, outliner groups (`c<id>` / `s<id>` separatist region resolution), annual newspaper editions, historical chronicle (attributing deceased Hall of Memory figures by `country` ID), donut breakdowns.
- [js/render.js](js/render.js), [js/map3d.js](js/map3d.js), [js/map3d-models.js](js/map3d-models.js), [js/map3d-shaders.js](js/map3d-shaders.js): 2D canvas atlas/labels renderer + Three.js tabletop terrain/seasonal 3D map.
- [js/art.js](js/art.js), [js/portrait.js](js/portrait.js): Procedural flags, SVG icons, event illustrations, modular 2.5D portrait compositor.
- [js/ui.js](js/ui.js), [js/ui-views.js](js/ui-views.js), [js/ui-dialogs.js](js/ui-dialogs.js), [js/ui-charts.js](js/ui-charts.js), [js/ui-trade.js](js/ui-trade.js): Main HUD, 14 inspection tabs, modals (`data-dismiss="1"` `Escape` close), shared `id` / `data-ws-id` label counters (`updatePolicyLabels`, `handleAct`), charts, tooltips.
- [js/diploweb.js](js/diploweb.js), [js/econvisuals.js](js/econvisuals.js), [js/warvisuals.js](js/warvisuals.js), [js/screencharts.js](js/screencharts.js), [js/workspace.js](js/workspace.js): Interactive SVG visualizations (elliptical World Web with radial labels, war lanes & animation) and floating multi-window workspace (converting mirrored `[id]` attributes inside `.ws-win` to `data-ws-id` so DOM IDs remain unique while controls stay live-synced).
- [js/saves.js](js/saves.js), [js/settings.js](js/settings.js), [js/main.js](js/main.js): IndexedDB + localStorage persistence, accessibility prefs (`isColorblind`, `isReducedMotion`, high contrast `body.hc`), game loop controller.
- **Verification Harnesses (`tools/`):** [tools/test.js](tools/test.js) (`163` unit/integration tests using `structuredClone` base fixtures), [tools/browser-test.js](tools/browser-test.js) (Playwright Chromium smoke suite), [tools/stress-test.js](tools/stress-test.js) (`1y–1,000y` headless multi-seed stress benchmark), [tools/invariants.js](tools/invariants.js) + [tools/invariants-checks.js](tools/invariants-checks.js), [tools/prudence.js](tools/prudence.js), [tools/events-audit.js](tools/events-audit.js), [tools/balance-report.js](tools/balance-report.js), [tools/fingerprint.js](tools/fingerprint.js), [tools/simtest.js](tools/simtest.js), [tools/econtest.js](tools/econtest.js), [tools/load.js](tools/load.js), [tools/worldgen-eval.js](tools/worldgen-eval.js).

## 3. Simulation Tick Pipeline (`SYSTEMS` in `js/sim.js`)
Monthly time orchestrates fast weekly economic/financial subsystems alongside monthly and yearly slow systems via `runSchedule`:
1. **Economy (`every: RHYTHM.WEEK`):** `tickEconomy` (`tickProduction`, `clearMarkets` bloc-then-world, `tickAccounts` income/spending/wealth/SOL/hiring/growth/investment, `stepCities`) and `tickTradeFlows` (`tradeflows`).
2. **Money, Credit & Payments (`every: RHYTHM.WEEK`):** `tickMoney` -> `tickCredit` -> `tickPayments` balance of payments / exchange rates / reserves.
3. **Nations & Fiscal (`every: RHYTHM.MONTH`):** `tickCountry` (`financeBudget` synchronizes `-treasury` with `debtTotal(debt)` holders, checks bonded default thresholds, plus approval/stability/unrest/elections/legitimacy).
4. **Post-`nations` Monthly Systems & Immediate Reconciliation (`PR #126` & `PR #175`):** `wars`, `worldwars`, `balance`, `subjects`, `empire`, `blocs`, `federal`, `civilwars`, `reparations`, `diplomacy`, `politics`, `player`, `debtSync` (`reconcileDebtHolders` + `tau`), and `history`. Since PR `#175`, out-of-budget runtime treasury writes (`runQueue`, `backCivilWar`, `tickSubjects` tributes, `investSubject`, `tickAgency` skimming, `coopt` salary, reparations fallback, anticorruption recovery, flood relief, insured bank rescues, and event resolutions `resolveEvent`/`resolveEventFor`) also route through `adjustTreasury()` (`js/fiscal.js`) or invoke `reconcileDebtHolders()` immediately so `debtTotal(c.debt) === Math.max(0, -c.treasury)` holds mid-step as well as at month-end `debtSync`.
