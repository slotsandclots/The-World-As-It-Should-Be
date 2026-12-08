# Technical Debt Inventory

> Updated for `main` @ `4d6a350` after merging PRs `#190` and `#191` atop PRs `#169`, `#172`, `#175`, `#178`, and `#187`.

## 1. Closed Debt Since Previous Audit (`28fface` / `7f537fa`)
- **Negative Wealth Clamping & Demand `NaN` Cascade (`BUG-001`, `BUG-003`):** Resolved in PR `#129`; `invariants-checks.js` enforces finite/non-negative pop wealth and demand bounds.
- **Invariants Trade/Reserve Leaks (`BUG-016`):** Resolved in PR `#129`; `invariants.js` passes `8 of 8` worlds × 25y cleanly.
- **Political Capital Retirement Scope (`Step 0–6`):** Retired `c.pc`, `pcIncome`, and PC costs across all 13 action tables, laws, techs, and diplomacy (`mandateOf` + real costs/cooldowns); removed leftover test/UI expectations in PR `#169`.
- **Prudence Credit-Money Loops & 250y `D.arrears` Spiral (`BUG-030`..`BUG-032`):** Fixed `capRef`, regulated `capLev`, real `rateL`, bounded `dsr`, `bankCap >= 0`, recovery cooldown, hyperinflation tightening, arrears write-downs/`payFrac` relaxation, and province cession scaling in PR `#169` (`12`-seed prudence stability `50.112 > 48.733`, banking crises `0.083 < 0.167`).
- **Event Conditions, Hall Attribution, `freeSubject` & Endings (`BUG-033`..`BUG-035`):** Fixed in PR `#172` (`events-audit.js` `219/231` real options = `94.8%`, `0` errors).
- **Direct `c.treasury` Writes Outside `financeBudget` (`BUG-036`, `BUG-037`):** Added shared `adjustTreasury(game, c, delta)` in `js/fiscal.js` and immediate `reconcileDebtHolders` across runtime outlays and event handlers, floored `foreignDefault` `bankCap >= 0`, fixed `cooperative` `business` pain via `privateOwnersAllowed()`, and converted remaining `* 12`/`* 1200` rates to `yearlyOf()` in PR `#175`.
- **UI Accessibility Contrast & Responsive Collisions (`VIS-15`..`VIS-19`):** Fixed narrow `#outliner`/`#map-zoom` overlap, `#topbar` wrapping, `body.hc` high-contrast styling, `.kv .badge` contrast (`Fascist`), World Web radial labels, World table 4px overflow, Trade `12m`/Latest clarity, and Pops line wrap/faith casing in PR `#178`.
- **Separatist Outliner Keys, Event Grievance/Ownership, Federal Naming & Bloc Pruning (`BUG-039`..`BUG-043`):** Resolved in PR `#190` (`2755bff`) with automated regression tests.
- **High Contrast Map Legend/Tooltip, UI Scaling Parity, 720p Modal Spacing, Console Favicon, Help/Esc & Floating Window ID Deduplication (`VIS-20`..`VIS-26`):** Resolved in PR `#191` (`4d6a350`), alongside clean single-word `<select>` `DIFFICULTY` labels (`VIS-09` closed).

## 2. Remaining Architectural & Structural Debt
- **Absence of Static Type Checking:** Vanilla browser globals without TypeScript or checked JSDoc interfaces mean property renames or shape drift are caught by runtime coverage in `tools/test.js` (`163` tests) and Playwright smoke checks rather than compile-time checks.
- **Large Inline UI Template Builders:** `js/ui-views.js` and `js/ui-dialogs.js` construct rich view markup via large template strings rather than smaller reusable view helpers.
- **Enumerate-Safe Caching Convention:** Because `tools/fingerprint.js` hashes all enumerable keys (including `_`-prefixed fields), future performance caches on world/country objects must continue using module `WeakMap`s or non-enumerable symbols rather than plain `_cache` properties.
- **Direct Runtime Setup vs Mid-Tick Treasury Writes:** Country creation and civil-war spawning (`sim.js:165`, `empire.js:232`, `campaign.js:77`, `civilwar.js:581`) still assign initial `treasury` directly before the first tick, which is intentional setup behavior rather than mid-tick outlays (`adjustTreasury` covers all runtime mutations).

## 3. Multi-Century Balance & Long-Horizon Research Items
- **Unbounded Compound Growth & Transient `500y` Debt-Ratio Spike:** Under fixed 1950 demographic/industrial assumptions, the `1,000y` run on `4d6a350` held zero broken invariants across `12,000` months and closed at `max=50.2%` debt-to-GDP, yet showed a single-nation transient `500y` spike (`debtMaxPct=69,393,887%`) under severe rump-state contraction before resolving/absorption, alongside unbounded compound scale (`50.07B` pop, `1.317e+125B` nominal GDP at `priceMaxRel=4.0`).
- **Remaining Prudence Sovereign-Debt Outlier (`prudence-0` Communist Loss):** Aggregate 12-seed prudence beats usual play on stability (`50.112` vs `48.733`), growth (`2.039%` vs `1.693%`), banking crises (`0.083` vs `0.167`), and payments crises (`0.333` vs `0.417`), though `prudence-0` (`from=0` communist centrally planned budget with `centralBank`) triggers `debtCrises` (`1.5` vs `0.5` across seeds 0–3) prior to conquest before year 40.
