# Bug Tracker

Status values follow strict verification standards:
- **VERIFIED:** Reproduced/root-caused, fixed on `main`, and confirmed passing via automated test, script, CI, or post-fix visual inspection.
- **PARTIALLY VERIFIED:** Upstream trigger fixed or mitigated, but secondary fallback or balance tuning remains under observation.
- **NOT VERIFIED:** Identified via static audit without runtime reproduction.
- **BLOCKED:** External blocker prevents completion.

## Critical & High-Severity Bugs (`BUG-001`..`BUG-019`)
| ID | Area | Location | Description & Resolution | Status |
| --- | --- | --- | --- | --- |
| BUG-001 | Simulation / Economy | [js/economy.js](js/economy.js), [js/rng.js](js/rng.js) | **Issue `#127` (`Stability = NaN` in `prudence.js`):** Negative `incPC` made `yearlyOf(incPC) * 2 + 5 < 0` inside `clamp(..., 0, b)`, returning negative wealth (`-113.24`) -> negative grain demand -> `Math.pow(neg, 0.7) = NaN`. Fixed in PR `#129` (`a0c09b5`); `Issue #127` closed, `prudence.js` passes `6/6` with zero `NaN`. | **VERIFIED** (PR `#129`) |
| BUG-002 | Fiscal / Diplomacy | [js/sim.js](js/sim.js), [js/fiscal.js](js/fiscal.js) | **PR `#126` CI Failure (`closed loop: state debt has real holders`):** Post-`nations` `payCost()` inside `tickDiplomacy` desynchronized `-c.treasury` from `debtTotal(c.debt)`. Resolved via `reconcileDebtHolders` + monthly `debtSync` in PR `#126` (`4e89414`). | **VERIFIED** (PR `#126`) |
| BUG-003 | Core Helper | [js/rng.js](js/rng.js) | `clamp(v, a, b)` passed `NaN` through and returned `b < a` on inverted bounds. Hardened to normalize bounds and guard `NaN` in PR `#129`. | **VERIFIED** (PR `#129`) |
| BUG-004 | UI / Charts | [js/screencharts.js](js/screencharts.js) | `nation.coalition.partners` holds `{ id, ... }` objects, so `govIds.add(pid)` missed coalition partner seats and gold rings in `parliamentHemicycleSVG`. Fixed ID extraction in PR `#131` (`2af13b5`). | **VERIFIED** (PR `#131`) |
| BUG-005 | UI / Workspace | [js/workspace.js](js/workspace.js) | `wsWatchCatalog` read `econ.unemp` instead of `econ.unemployment`, displaying `0.0%` permanently. Fixed & tested in PR `#131`. | **VERIFIED** (PR `#131`) |
| BUG-006 | UI / Accessibility | [js/ui.js](js/ui.js) | `gradientLegendSpec()` kept red-amber-green CSS ramps when `Settings.isColorblind()` toggled Okabe-Ito vermilion-cream-blue on the map. Fixed and confirmed in Chromium `map_stability_colorblind.png` (PR `#131`). | **VERIFIED** (PR `#131`) |
| BUG-016 | Simulation / Invariants | [js/economy.js](js/economy.js), [js/civilwar.js](js/civilwar.js), [js/empire.js](js/empire.js) | **3 of 8 Broken Worlds in `invariants.js`:** `econ.reserves = null` and `trade conserved` / `trade balances sum to zero` failures on country split/rebirth/annexation. Fixed reserves/fx/money init + `absorbTradeAccounts` in PR `#129`; `8/8` worlds × 25y clean. | **VERIFIED** (PR `#129`) |
| BUG-017 | Multi-Century Numerics | [js/economy.js](js/economy.js#L414-L417) | **Discovered in `500y` stress run (`stress-500` m=2706):** `(B / Cb) * Cb > B` by 1 IEEE-754 ULP made `rem < 0` -> negative `fe` -> `E.D.furniture = -1.33755e-14`. Clamped `rem = Math.max(0, B - fb * Cb)` and `fe = clamp(rem / Ce, 0, 1)` + regression test in PR `#132` (`714e9f3` / `28fface`). | **VERIFIED** (PR `#132`) |
| BUG-018 | Multi-Century Fiscal | [js/economy.js](js/economy.js#L584-L585) | **Discovered in `1,000y` stress run:** Unclamped `E.taxGross += grossT * taxFac` turned deep corporate losses into negative government tax income (`-$8,153.65B` on `$15.76B` GDP in `Valaesh` m=1986), driving `189M%` debt at 1,000y. Gated tax collection to `grossT > 0` + regression test in PR `#132`. | **VERIFIED** (PR `#132`) |
| BUG-019 | Multi-Century Default Loop | [js/sim.js](js/sim.js#L353) | **Discovered in `250y` stress run (`stress-2` m=3000):** `sovereignDefault` checked `-c.treasury / c.gdpNom > 1.5`, triggering endless monthly `-12` stability defaults on non-interest `D.arrears` (`3458.8%` in `Sacred Baloth` despite surplus). Gated forced default on bonded debt (`debtTotal(c.debt) - arrears > 1.5 * gdpNom`) + regression test in PR `#132` (`stress-2` max debt `3458.8% -> 66.9%`). | **VERIFIED** (PR `#132`) |

## Medium & Low-Severity Bugs
| ID | Area | Location | Description & Resolution | Status |
| --- | --- | --- | --- | --- |
| BUG-007 | Events | [js/events.js](js/events.js#L570) | `termLimit` option 0 flagged incoming successor `'term:' + c.leader.id` instead of outgoing leader. Fixed (`oldId` captured before replacement) + regression test in PR `#130` (`929d0e3`). | **VERIFIED** (PR `#130`) |
| BUG-008 | Events / Economy | [js/events-more.js](js/events-more.js#L159-L165) | `ruralExodus` & `merchantFleetBoom` fell back to `evRichProvince` without arable/coastal/fish checks. Added `cond` resource guards & removed invalid fallbacks + regression test in PR `#130` (`events-audit.js` raised real options `213 -> 214`, `93%`). | **VERIFIED** (PR `#130`) |
| BUG-009 | Simulation | [js/sim.js](js/sim.js) | `c.gdpPerCap = pop > 0 ? c.gdp * 1e6 / pop : 0` silently returns `0` when `pop` is `NaN`. Upstream `pop = NaN` trigger (`BUG-001`) fixed and guarded by `invariants-checks.js` finiteness checks; zero fallback retained defensively. | **PARTIALLY VERIFIED** (upstream trigger closed; fallback retained) |
| BUG-010 | UI / Accessibility | [js/render.js](js/render.js), [js/warvisuals.js](js/warvisuals.js), [css/polish.css](css/polish.css) | Canvas/war animations checked only CSS media query, ignoring `Settings.isReducedMotion()`. Wired preference check in PR `#131`. | **VERIFIED** (PR `#131`) |
| BUG-011 | UI / Icons | [js/art.js](js/art.js) | Missing `'trade'` path in `ICON_PATHS` misaligned the `Trade` tab button text. Added SVG icon path in PR `#131` (confirmed in `tab_06_trade.png`). | **VERIFIED** (PR `#131`) |
| BUG-012 | UI / Layout | [js/ui-trade.js](js/ui-trade.js), [css/style.css](css/style.css) | Trade "Make it at home" rendered good labels inline with prior `Build a ...` buttons. Converted to structured row layout in PR `#131` (confirmed in `tab_06_trade.png`). | **VERIFIED** (PR `#131`) |
| BUG-013 | UI / Layout | [css/style.css](css/style.css) | At `1280×720`, `#tb-stats` wrapped `STABILITY` onto a second topbar row. Adjusted topbar responsive spacing in PR `#131` (confirmed single-row in `viewport_1280x720.png`). | **VERIFIED** (PR `#131`) |
| BUG-014 | UI / Defensive | [js/ui.js](js/ui.js) | `UI.closeModal(el)` threw `TypeError` on undefined argument. Added `!el` guard in PR `#131`. | **VERIFIED** (PR `#131`) |
| BUG-015 | UI / PR `#126` | [js/warvisuals.js](js/warvisuals.js) | Removed hardcoded `c.pc < 10` diplomatic check as part of PR `#125`/`#126` One Action System & diplomacy retirement. | **VERIFIED** (PR `#126`) |

## Empirically Rejected Hypothesis
- **`expInF` Investment Scaling in `buildingProspects` (PR `#130` Investigation):** Tested scaling private/state building prospects by expected profitability (`expInF`) to lift slow-growing worlds. While it helped `Continents` (`bal-0`), it sharply regressed `Archipelago` (`bal-2`: GDP/person growth `1.31% -> 0.81%/yr`, stability `46.5 -> 41.8`, sovereign defaults `3 -> 9`). Reverted without shipping and documented as empirical negative result.
