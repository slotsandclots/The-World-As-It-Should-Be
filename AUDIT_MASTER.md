# Master Audit Index — *The World As It Should Be*

> [!IMPORTANT]
> Updated post-fix audit on branch `docs/audit-sync` reflecting merged `main` @ `4d6a350` (PRs `#190` and `#191` layered cleanly atop PRs `#169`, `#172`, `#175`, `#178`, and `#187`).

## Executive Summary
*The World As It Should Be* is a zero-bundler, DOM-free grand-strategy simulation engine (`44,155` LOC across `92` non-vendor JS/CSS/tool files; `94` files / `44,298` LOC including `index.html` and `js/vendor/three.min.js`) coupling supply-and-demand markets, money/credit cycles, pop living standards, closed-loop sovereign debt holders, political movements/civil wars, `11` distinct government forms (`js/regimes.js`), `7` economic/ownership models, 2D parchment/3D Three.js cartography, and Playwright/Node automated verification.

Since `765fb01` (`#178` / `#187`), PR `#190` (`2755bff`) closed five simulation/event/naming defects (`outliner` separatist region keys, `evShiftGrievance` 0..1 scaling, `addBuilding` state-ownership flags, `federalFormal` newer-regime names, event null/trait guards, and immediate `pruneBlocMembers` cleanup), while PR `#191` (`4d6a350`) resolved visual/UI/accessibility issues across High Contrast surfaces, UI font scaling, 720p setup spacing, Help hotkeys/`Escape` dismissal, zero console errors (`/favicon.ico`), and floating `.ws-win` DOM ID deduplication:

| Area | Baseline (`7f537fa`) | Current (`main` @ `4d6a350`) | Status |
| --- | --- | --- | --- |
| **Prudent Nation (`prudence.js`, `12` seeds)** | Stability `50.13 -> 47.87`; growth `1.90% -> 1.22%`; banking crises `0.75 -> 1.92` (`worse 6/12`); bk waves `12.25 -> 23.00` (`worse 7/12`) | **Post-PR `#169` (`12` seeds, verified through `#190`):** Stability `48.733 -> 50.112`; growth `1.693% -> 2.039%`; banking crises `0.167 -> 0.083` (`worse 0`); pay crises `0.417 -> 0.333` (`worse 0`); bk waves `6.583 -> 6.583`; `0` hyperinflation yrs | **VERIFIED** |
| **Multi-Century Stress (`stress-test.js`)** | `stress-0` `250y` debtMax `28,278,497,015.2%`; `stress-1` `119,977.2%` (`D.arrears` spiral) | **`1,000y` single-seed (`4d6a350`):** `325.6s` (`27.13 ms/mo`), **`0` broken invariants**, end pop `50.07B`, rgdp `$45.05M B`, `debtMean=16.7%` / `max=50.2%` (transient `500y` `69.39M%` outlier self-cleared by `1000y`); `500y` (`2755bff`): `181.2s`, `debtMean=0%`, `0` broken invariants | **VERIFIED** |
| **Balance Report (`balance-report.js`, `6 × 40y`)** | Growth `1.628%/yr`; inflation `5.045%/yr` (`5.667` >50% yrs); banking crises `9.333`; defaults `7`; `171.833 ms/mo` | Growth `1.688%/yr`; inflation `2.868%/yr` (`0.5` >50% yrs); banking crises `5.167`; defaults `3.5`; stability `47.817`; `69.083 ms/mo` (`207s`) | **VERIFIED** |
| **World Invariants (`invariants.js`)** | `8 of 8` worlds × 25y clean | `8 of 8` worlds × 25y clean on `4d6a350` (`All rules held in 8 worlds × 25 years.`) | **VERIFIED** |
| **Core Suite (`tools/test.js`)** | `159 / 159` PASS across 3 shards | **`163 / 163` PASS** on `main` (`4d6a350` CI `47939710435`: `simulation` `6m 39s` PASS) | **VERIFIED** |
| **Events, Naming, Empire & Blocs** | `federalFormal` fell back on newer govs; separatist keys fell back to `'Regional'`; `evShiftGrievance` 100x off; bloc pruning delayed | **PR `#190` (`2755bff`):** All fixed + regression test; `events-audit.js` `79` events / `231` ops / `219` real (`94.8%`), `0` errors on `4d6a350` | **VERIFIED** |
| **Out-of-Budget Treasury & Cooperative Pain** | Direct `c.treasury` writes delayed sync; `foreignDefault` negative `bankCap`; `cooperative` blamed `'business'` | **PR `#175` (`b7c52c7`):** Shared `adjustTreasury()` + immediate `reconcileDebtHolders()`, `bankCap >= 0`, `privateOwnersAllowed()`, `yearlyOf()` | **VERIFIED** |
| **UI, Workspace Sync & Accessibility (`VIS-01`..`VIS-26`)** | `/favicon.ico` 404; `body.hc` omitted legend/tooltip/`.ws-win` & flashed dark `#tabs`; `ui-scaled` mismatch; `1280×720` modal tightness; duplicate `.ws-win` IDs; `Escape` & Help `1–3` drift | **PR `#191` (`4d6a350`):** CI `browser` `2m 03s` PASS + Playwright Chromium audit (`0` console/page errors, `0` duplicate IDs, `0` card/horizontal overflow, live `.ws-win` slider sync verified) | **VERIFIED** |

## Documentation Map
- [ARCHITECTURE.md](./ARCHITECTURE.md) — Module topology (`92` JS/CSS/tool files, `55` `SIM_FILES`, `11` govs, `7` economic models), `SYSTEMS` tick pipeline, and `adjustTreasury` debt synchronization.
- [BUG_TRACKER.md](./BUG_TRACKER.md) — Full defect ledger (`BUG-001`..`BUG-043`) with exact fixes, PR links, and verification statuses.
- [SIMULATION_REPORT.md](./SIMULATION_REPORT.md) — Before/after metrics, `balance-report.js`, `prudence.js` (`12` seeds), `events-audit.js`, `invariants.js`, `fingerprint.js`, and `500y–1,000y` `stress-test.js` analysis.
- [VISUAL_AUDIT.md](./VISUAL_AUDIT.md) — Chromium visual inspection results (`1440×900`, `1280×720`, `860×900`, High Contrast, UI scale 90%/120%, floating `.ws-win`, History Book) across PR `#131`, `#178`, and `#191` (`VIS-01`..`VIS-26`).
- [TECHNICAL_DEBT.md](./TECHNICAL_DEBT.md) — Closed debt items plus remaining multi-century balance/architecture observations.
- [CHANGELOG_DEV.md](./CHANGELOG_DEV.md) — Chronological engineering log through PR `#191` (`4d6a350`).
- [NEXT_STEPS.md](./NEXT_STEPS.md) — Completed milestone checklist and prioritized future roadmap items.
