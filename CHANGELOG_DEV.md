# Development Changelog

## 2026-12-05 — Baseline Audit & Root-Cause Discovery (`main` @ `7b4aec7`)
- **Environment Verified:** Installed Node dependencies (`playwright@1.49.1`), configured `/usr/bin/google-chrome` headless Chromium.
- **Verified Baseline Diagnostics (`main` @ `7b4aec7`):**
  - `npm run test:browser`: PASS (14 tabs, 17 map modes, WebGL 3D map, campaign objective).
  - `node tools/simtest.js`: PASS (48.1s, 50y to month 601, save 914KB reload ok, 11/14 alive).
  - `node tools/econtest.js`: PASS (79.2 ms/mo avg, 20y, save 844KB reload ok, 13/14 alive).
  - `node tools/events-audit.js`: PASS (79 events, 231 options: 213 real / 92%, 2 chain, 16 flat, 0 errors).
  - `node tools/balance-report.js`: PASS (229s, 76.683 ms/mo, Stability 45.733, Growth 1.27%/yr, Bankruptcy waves 201.167/world).
  - `node tools/invariants.js`: FAIL (3 of 8 worlds broke `trade conserved`, `trade balances sum to zero`, `money and credit are finite` with `econ.reserves = null`).
  - `node tools/test.js`: Timed out locally at 590s (CI reference in #127: 132/132 in 456s).
- **Captured & Visually Audited UI Screenshots (`1440x900` + `1280x720`):** Identified colorblind legend mismatch (`VIS-01`), missing `Trade` tab icon (`VIS-04`), `1280px` topbar wrapping (`VIS-06`), Trade "Make it at home" inline layout (`VIS-07`), and World table/Constitution/setup clipping (`VIS-08`, `VIS-09`).
- **Root-Caused Issue `#127` (`Stability = NaN` in `prudence.js`):** Replayed `prudence-3` (Thalica / Free Rhauria, month 378) and traced `NaN` from `clamp(..., 0, yearlyOf(incPC) * 2 + 5)` returning `-113.24` negative pop wealth -> `fb = -240.18` -> `E.D.grain = -1439.47` -> `Math.pow(neg, 0.7) = NaN` in `clearMarkets`.
- **Root-Caused PR `#126` CI Failure:** `payCost()` inside `tickDiplomacy` runs after `nations` (`financeBudget`), breaking `closed loop: state debt has real holders`.
