# Next Development Steps

1. **Resolve Issue `#127` (`fix/prudence-nan-and-stability`):**
   - Fix negative upper-bound clamping in [js/economy.js](file:///home/antigravity/slotsandclots/The-World-As-It-Should-Be/js/economy.js#L573), guard non-negative wealth draw in demand planning, and harden `clamp(v, a, b)` + `clearMarkets` demand/price bounds.
   - Add deterministic regression test in `tools/test.js` and finiteness/wealth/demand invariants in `tools/invariants-checks.js`.
   - Investigate elevated prudent-nation bankruptcy waves (`29.50` vs `9.00` in `#127`) across `prudence-0..5` once `NaN` cascade is removed.
2. **Audit, Fix & Merge PR `#125` and PR `#126`:**
   - Re-verify PR `#125` (`feat/one-action-system`) and merge cleanly into `main`.
   - Fix PR `#126` (`feat/retire-pc-step1-diplo`) treasury/debt synchronization for post-`nations` spending (`payCost` / `tickDiplomacy`), verify full suite (`tools/test.js`, `test:browser`), and merge cleanly.
3. **Simulation, Event, Save/Load & AI Fixes:**
   - Fix `termLimit` flag ordering in `js/events.js:570` and province resource checks in `js/events-more.js`.
   - Audit AI fiscal/economic stability, debt management, war selection, and save/load round-trip edge cases.
4. **UI & Visual Polish PR (`ui/...`):**
   - Fix `js/ui.js` colorblind legend gradient (`Settings.isColorblind()`).
   - Fix `js/screencharts.js:26` coalition partner ID extraction in Parliament hemicycle.
   - Fix `js/workspace.js:92` `unemployment` watch metric.
   - Add missing `'trade'` SVG icon in `js/art.js`, wire `Settings.isReducedMotion()` in `js/render.js` & `js/warvisuals.js`, guard `UI.closeModal`, fix `1280px` topbar wrapping, Trade "Make it at home" row formatting, World table wrapping, and setup drawer layout.
   - Re-capture after-screenshots in Chromium and inspect every updated screen.
5. **Extended Stress-Testing & Performance Harness (`testing/stress-harness`):**
   - Build headless `tools/stress-test.js` running `1y`, `10y`, `50y`, `100y`, `250y`, `500y`, and `1,000y` multi-seed simulations tracking population, GDP, prices, survival, wars, regimes, ms/month, RSS/heap, and invariants.
6. **Final Verification & Docs Refresh (`docs/...`):**
   - Update all audit docs, `ROADMAP.md`, and `README.md` with verified post-fix metrics and PR links.
