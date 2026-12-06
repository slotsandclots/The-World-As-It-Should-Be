# Technical Debt Inventory

## 1. Architectural & Ordering Debt
- **Post-`nations` Treasury Mutation Desync:** `SYSTEMS` runs `nations` (`financeBudget`, which matches `debtTotal(c.debt)` to `Math.max(0, -c.treasury)`) before `subjects`, `civilwars`, `diplomacy`, and player/event handlers. Every caller that modifies `c.treasury` outside `tickCountry` (e.g., `backCivilWar`, PR #126 `payCost` in `tickDiplomacy`, event `fx.money`, bank bailouts) risks transient or test-visible divergence between `-c.treasury` and `debtTotal(c.debt)` unless routed through a single treasury/borrowing reconciliation helper (`syncDebt` / `spendTreasury`).
- **Missing Type Checking / JSDoc Contracts:** Zero-build JS without TypeScript or JSDoc type checks allows property typos (`econ.unemp` vs `econ.unemployment` in `js/workspace.js`) and object-vs-ID mismatches (`coalition.partners` objects treated as strings in `js/screencharts.js`) to ship silently.

## 2. Numerical Stability & Defensive Guards
- **Unbounded `clamp(v, a, b)` and Negative Wealth/Demand:** `clamp(v, a, b)` in [js/rng.js](file:///home/antigravity/slotsandclots/The-World-As-It-Should-Be/js/rng.js#L54) has no guard for `NaN` or `a > b`, allowing negative income caps in [js/economy.js](file:///home/antigravity/slotsandclots/The-World-As-It-Should-Be/js/economy.js#L573) to create negative pop wealth -> negative demand -> fractional `Math.pow(neg, 0.7)` -> `NaN`.
- **Silent `NaN` Masking in Derived Aggregates:** `c.gdpPerCap` returns `0` when `pop` is `NaN`, delaying detection until `stability` or `average` aggregates become `NaN`.
- **No End-of-Tick Finiteness Sentinel in `invariants-checks.js`:** Current invariant checks validate conservation and bounded meters after multi-year runs, but need explicit checks on `pop.wealth[*] >= 0`, `E.D[*] >= 0`, `Number.isFinite(E.prices[*])`, and `Number.isFinite(c.stability)` every month so `NaN` is caught at its exact origin tick.

## 3. UI & Action Table Fragmentation
- **Two Open Overlapping PRs (`#125`, `#126`):** `main` (`7b4aec7`) still uses 13 separate ad-hoc action tables before `#125` (`feat/one-action-system`) and `#126` (`feat/retire-pc-step1-diplo`, stacked on `#125`) land. Stale `c.pc` references remain in event/UI help copy until Steps 1–5 complete.
- **Settings Propagation Gaps:** `Settings.isColorblind()` does not update CSS legend ramps in `js/ui.js`; `Settings.isReducedMotion()` is ignored by 2D canvas and war-overlay renderers (`js/render.js`, `js/warvisuals.js`).
- **Inline Style & Tooltip Coupling:** Large template-literal strings inside `js/ui-views.js` and `js/ui-dialogs.js` mix layout markup with business-derived numbers; Constitution matrix cards truncate multi-word law labels without clean compact formatting.

## 4. Test Suite & Stress-Test Gaps
- **Simulation Test Runtime:** `tools/test.js` runs 132 tests sequentially in ~7.5+ minutes in a single VM context, creating feedback latency.
- **Long-Horizon Stability Unverified:** Existing automated checks run at most 12–50 years (`tools/invariants.js`: 12y, `tools/prudence.js`: 40y, `tools/simtest.js`: 50y). No 100y / 250y / 500y / 1,000y stability, memory, or tick-latency stress benchmark currently exists.
- **Prudent-Nation Bankruptcy Spike:** Even setting aside the `NaN` in `prudence-3`, Issue `#127` reports prudent nations averaging `29.50` bankruptcy waves vs `9.00` as usual — requiring investigation into why `banking: 'regulated'` + `monetary: 'centralBank'` + `monetize: false` triggers excessive corporate insolvencies under stress.
