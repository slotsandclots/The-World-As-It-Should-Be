# Next Development Steps

## Completed in `7b4aec7` → `28fface`
1. **Resolve Issue `#127` & `invariants.js` Failures** — **DONE (PR `#129`):** Fixed negative wealth clamp/demand `NaN` cascade, split/reborn reserves/fx/money initialization, and `absorbTradeAccounts`; `Issue #127` closed.
2. **Unblock & Merge PR `#125` and PR `#126`** — **DONE (PRs `#125`, `#126`):** Unified shared action system (`Step 0`), added monthly `debtSync` + `reconcileDebtHolders` retiring diplomacy political capital (`Step 1`), verified CI, and merged cleanly.
3. **Simulation, Event & Save/Load Fixes** — **DONE (PR `#130`):** Fixed `termLimit` outgoing-leader flag (`js/events.js#L570`), `ruralExodus`/`merchantFleetBoom` resource guards (`js/events-more.js`), audited save/load round-trips, and documented empirical `expInF` rejection.
4. **UI/UX & Accessibility Polish** — **DONE (PR `#131`):** Fixed colorblind legend ramp, reduced-motion canvas renderers, `Trade` tab icon, hemicycle partner IDs, `unemployment` Watch List readout, Trade row alignment, `1280px` topbar spacing, and setup overlay overlap.
5. **Performance & Multi-Century Stress Testing** — **DONE (PR `#132`):** Cut `balance-report.js` `ms/mo` by `-28%` and CI `simulation` job to `4m 31s`, added `tools/stress-test.js`, fixed 3 long-horizon bugs (`D < 0` ULP underflow, negative `taxGross`, `arrears` default loop), and verified zero broken invariants across `3×250y` and `1,000y`.

## Recommended Next Priorities
1. **Political Capital Retirement Steps 2–5 (`ROADMAP.md` Order 13):** Continue moving remaining domestic/party/constitutional actions onto cooldown + legitimacy/promised-cost mechanisms and retire the `c.pc` meter once Step 5 is ready.
2. **Unified `spendTreasury` Helper (`js/fiscal.js`, `js/sim.js`):** Route all post-`nations` treasury deductions (`civilwars`, events, bank rescues) through a shared helper that reconciles sovereign debt holders immediately rather than relying on end-of-month `debtSync`.
3. **Tight-Credit Bankruptcy & Multi-Century Ceilings:** Investigate why `prudence.js` sees elevated `bankruptcyWaves` (`18.17` vs `13.17` as usual) and `calmFalling = 0.237` (target `< 0.20`), and consider optional multi-century carrying-capacity/nominal-scale guardrails for `>250y` sandboxes.
4. **Milestone 4c–4e & Play-Test Roadmap Items:** Regional labor markets, Wars map mode, battle-log screen, and Worker offload when weekly military turns are introduced.
5. **Minor UI Refinements:** Shorten closed Difficulty option text on the Setup drawer (`VIS-09` minor trim) and incrementally extract inline HTML string builders in `js/ui-views.js` / `js/ui-dialogs.js`.
