# Technical Debt Inventory

> Updated for `main` @ `28fface` after merging PRs `#125`, `#126`, `#128`, `#129`, `#130`, `#131`, and `#132`.

## 1. Closed Debt Since Baseline (`7b4aec7`)
- **Negative Wealth Clamping & Demand `NaN` Cascade (`BUG-001`, `BUG-003`):** Resolved in PR `#129` (`a0c09b5`); `invariants-checks.js` enforces finite/non-negative pop wealth and demand bounds.
- **Invariants Trade/Reserve Leaks (`BUG-016`):** Resolved in PR `#129` (`absorbTradeAccounts`, split/reborn initialization); `invariants.js` now passes `8 of 8` worlds × 25y cleanly.
- **PR `#125` / `#126` Merge & Debt-Holder Desync (`BUG-002`):** Resolved via `reconcileDebtHolders` + monthly `debtSync` after `diplomacy` in `SYSTEMS`.
- **Event Guard & Leader Flag Defects (`BUG-007`, `BUG-008`):** Fixed in PR `#130` (`929d0e3`) with deterministic regression tests.
- **UI/Accessibility Propagation (`VIS-01`..`VIS-10`):** Colorblind legend, reduced-motion renderers, `Trade` SVG icon, hemicycle IDs, `unemployment` watch field, and responsive layouts fixed in PR `#131` (`2af13b5`).
- **Single-Core Feedback Loop & Multi-Century Numerics (`BUG-017`..`BUG-019`):** Optimized `SIM_FILES` hot paths (`-28%` `balance-report.js` runtime), converted `test.js` & `events-audit.js` fixtures to `structuredClone` (`test.js` down from `590s+` timeout to `8m 29s` locally / `4m 31s` in CI), added `tools/stress-test.js`, and fixed IEEE-754 negative `fe`, negative corporate `taxGross`, and perpetual non-interest `arrears` defaults in PR `#132` (`28fface`).

## 2. Remaining Architectural & Structural Debt
- **Direct `c.treasury` Writes Outside `financeBudget`:** While `debtSync` cleanly reconciles post-`nations` spending at month end, callers outside `tickCountry` (e.g., `backCivilWar`, event effects, emergency bailouts) still mutate `c.treasury` directly instead of routing through a single mandatory `spendTreasury(c, amt)` wrapper.
- **Absence of Static Type Checking:** Vanilla browser globals without TypeScript or checked JSDoc interfaces mean property renames or shape drift (`econ.unemployment`, `coalition.partners` `{ id }`) are caught only by runtime coverage in `tools/test.js` and Playwright smoke checks.
- **Political Capital Retirement Scope:** PR `#125` (`Step 0` shared action system) and PR `#126` (`Step 1` diplomacy/war actions) are merged, leaving Steps 2–5 of `ROADMAP.md` (domestic politics, parties, and removal of the `c.pc` meter) still ahead.
- **Enumerate-Safe Caching Convention:** Because `tools/fingerprint.js` hashes all enumerable keys (including `_`-prefixed fields), future performance caches on world/country objects must continue using module `WeakMap`s or non-enumerable symbols rather than plain `_cache` properties.

## 3. Multi-Century Balance & Long-Horizon Research Items
- **Unbounded Compound Growth Over 500y–1,000y:** Under fixed 1950 demographic/industrial assumptions, year-`1,000` runs in `stress-500` reach `89.95B` total population (`+132,923%`) and `7.22e25B` nominal GDP (`alive=2` survivors). Adding long-horizon ecological/arable ceilings and dynamic currency redenomination would make >250-year runs physically grounded.
- **Pure-Arrears Sovereign Ratios:** Excluding `D.arrears` from bonded forced-default (`>150%` of GDP) eliminated perpetual monthly default cascades (`BUG-019`), though a distressed nation running unfinanced `arrears` can temporarily spike above `1,000%` of GDP (observed at `y=250` in `stress-500`, clearing by `y=500`) without triggering forced resolution.
- **Tight-Credit Bankruptcy Waves & `calmFalling`:** On current `main` (`28fface`), `balance-report.js` measures `calmFalling = 0.237` (target `< 0.20`), and `prudence.js` measures `18.17` bankruptcy waves for prudent nations (`vs 13.17` as usual, improved from `29.50` pre-`#129`).
- **Minor UI Polish:** Native closed `<select>` width for `DIFFICULTY` on the title setup panel trims `"Normal: The world pushes back against c..."` near the right edge (`01_setup_modal.png`); `js/ui-views.js` and `js/ui-dialogs.js` retain large HTML template strings.
