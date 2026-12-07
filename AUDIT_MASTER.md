# Master Audit Index — *The World As It Should Be*

> [!IMPORTANT]
> Updated post-fix audit on branch `docs/audit-update` reflecting merged `main` @ `765fb01` (PRs `#169`, `#172`, `#175`, `#178` following the earlier stabilization series `#125`–`#132`, Political Capital removal, `regimes.js`, and 11 government types).

## Executive Summary
*The World As It Should Be* is a zero-bundler, DOM-free grand-strategy simulation engine (`43,957` LOC across `92` non-vendor JS/CSS/tool files; `94` files / `44,092` LOC including `index.html` and `js/vendor/three.min.js`) coupling supply-and-demand markets, money/credit cycles, pop living standards, closed-loop sovereign debt holders, political movements/civil wars, `11` distinct government forms (`js/regimes.js`), `7` economic/ownership models, 2D parchment/3D Three.js cartography, and Playwright/Node automated verification.

Since the `7f537fa` checkpoint (`159` tests, prudent-nation macro regressions, and `D.arrears` 250-year explosion), four pull requests resolved prudence credit/money feedback loops, Hall of Memory and event/campaign bugs, out-of-budget treasury/debt desync, and UI layout/contrast issues:

| Area | Baseline (`7f537fa`) | Current (`main` @ `765fb01`) | Status |
| --- | --- | --- | --- |
| **Prudent Nation (`prudence.js`, `12` seeds)** | Stability `50.13 -> 47.87`; growth `1.90% -> 1.22%`; banking crises `0.75 -> 1.92` (`worse 6/12`); bk waves `12.25 -> 23.00` (`worse 7/12`) | **PR `#169` (`facb281`):** Stability `48.733 -> 50.112`; growth `1.693% -> 2.039%`; banking crises `0.167 -> 0.083` (`worse 0`); pay crises `0.417 -> 0.333` (`worse 0`); bk waves `6.583 -> 6.583`; `0` hyperinflation yrs | **VERIFIED** |
| **Multi-Century Stress (`stress-test.js --years 250`)** | `stress-0` debtMax `28,278,497,015.2%`; `stress-1` `119,977.2%` (`D.arrears` growth spiral) | **3/3 PASS (`0` broken invariants):** max debt `8.9%` (`stress-0`), `18.7%` (`stress-1`), `24.8%` (`stress-2`) | **VERIFIED** |
| **Balance Report (`balance-report.js`, `6 × 40y`)** | Growth `1.628%/yr`; inflation `5.045%/yr` (`5.667` >50% yrs); banking crises `9.333`; defaults `7`; `171.833 ms/mo` | Growth `1.688%/yr`; inflation `2.868%/yr` (`0.5` >50% yrs); banking crises `5.167`; defaults `3.5`; `67.717 ms/mo` (`203s`) | **VERIFIED** |
| **World Invariants (`invariants.js`)** | `8 of 8` worlds × 25y clean | `8 of 8` worlds × 25y clean (`All rules held`) | **VERIFIED** |
| **Core Suite (`tools/test.js`)** | `159 / 159` PASS across 3 shards | **`162 / 162` PASS** across 3 shards (`54 + 54 + 54`); PR `#178` CI `simulation` `6m 22s` PASS | **VERIFIED** |
| **Events, History Book, Empire & Endings** | Deceased Hall figures unattributed by ID; `provocativeBook`/`brainDrain`/`radioBroadcast`/`veteransMarch` stale reads; `freeSubject` blank type; newer gov endings `'A Holy Republic'` | **PR `#172` (`66fe780`):** Hall `country: c.id`, live condition fields, `freeSubject` type preserved, all 11 gov endings distinct; `events-audit.js` `79` events / `231` ops / `219` real (`94.8%`), `0` errors | **VERIFIED** |
| **Out-of-Budget Treasury & Cooperative Pain** | Direct `c.treasury` writes (`runQueue`, `backCivilWar`, skimming, events) delayed sync until `debtSync`; `foreignDefault` negative `bankCap`; `cooperative` blamed `'business'` in `pain.js` | **PR `#175` (`b7c52c7`):** Shared `adjustTreasury()` + immediate `reconcileDebtHolders()`, `bankCap >= 0` floor, `privateOwnersAllowed()`, `yearlyOf()` helpers | **VERIFIED** |
| **UI, Layout & Accessibility (`VIS-15`..`VIS-19`)** | `860px` `#outliner`/`#map-zoom` collision & ragged `#topbar`, muted `body.hc`, dark `Fascist` badge text, World ring label overlaps, Trade/Pops clarity (`4px` World overX) | **PR `#178` (`765fb01`):** `test:browser` PASS (`3D map: ok`, `14` tabs, `18` modes); `capture-ui.js` `0` page errors, `overX: false` across all `14` tabs | **VERIFIED** |

## Documentation Map
- [ARCHITECTURE.md](./ARCHITECTURE.md) — Module topology (`92` JS/CSS/tool files, `50` `SIM_FILES`, `11` govs, `7` economic models), `SYSTEMS` tick pipeline, and `adjustTreasury` debt synchronization.
- [BUG_TRACKER.md](./BUG_TRACKER.md) — Full defect ledger (`BUG-001`..`BUG-038`) with exact fixes, PR links, and verification statuses.
- [SIMULATION_REPORT.md](./SIMULATION_REPORT.md) — Before/after metrics, `balance-report.js`, `prudence.js` (`12` seeds), `events-audit.js`, `invariants.js`, `fingerprint.js`, and `250y–1,000y` `stress-test.js` analysis.
- [VISUAL_AUDIT.md](./VISUAL_AUDIT.md) — Chromium visual inspection results (`1440×900`, `1280×720`, `860×900`, High Contrast) across PR `#131` and PR `#178`.
- [TECHNICAL_DEBT.md](./TECHNICAL_DEBT.md) — Closed debt items plus remaining multi-century balance/architecture observations.
- [CHANGELOG_DEV.md](./CHANGELOG_DEV.md) — Chronological engineering log through PR `#178` (`765fb01`).
- [NEXT_STEPS.md](./NEXT_STEPS.md) — Completed milestone checklist and prioritized future roadmap items.
