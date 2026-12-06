# Simulation Audit & Stress Report (Baseline)

> [!NOTE]
> Baseline captured on `main` (`7b4aec7`) prior to bug-fix branches. Exact local VM metrics recorded directly from test runs.

## 1. Baseline Verification Runs (`main` @ `7b4aec7`)
- **Browser Smoke Suite (`CHROMIUM_PATH=/usr/bin/google-chrome npm run test:browser`):** **PASSED**
  - Visited 14 tabs & 17 map modes; WebGL 3D map ok; daily clock (`5 news lines in Jun 1952`, grain price `15.455 -> 15.471 -> 15.487 -> 15.501`); money growth card & sliding topbar verified; campaign objective verified.
- **50-Year World Test (`node tools/simtest.js`):** **PASSED** (`48.1s` runtime; save `914KB` reload ok; month `601`; alive `11/14`; regime changes `19`; wars `11`).
- **20-Year Economy Diagnostics (`node tools/econtest.js`):** **PASSED** (`avg 79.2 ms/month`; save `844KB` reload ok; regime changes `10`; wars `6`; alive `13/14`).
- **Events Audit (`node tools/events-audit.js`):** **PASSED** (`79` events, `231` options: `213` real / `92%`, `2` chain, `16` flat only; `0` errors).
- **Balance Report (`node tools/balance-report.js`, 6 worlds × 40y, `229s`):**
  - Speed (VM single-core): `76.683 ms/month` (CI runner baseline: `27.083 ms/month`).
  - Stability, mean: `45.733` | Share of nation-months in crisis: `0.102`
  - GDP/person growth: `1.27 %/yr` (std dev `4.975 pp`) | Calm years falling GDP/person: `0.253` (target `< 0.2`)
  - Living standard (end): `42.767` (upper/lower ratio `2.007`) | Unemployment: `1.84%` (worst `23.75%`)
  - Inflation, mean: `6.198 %/yr` (std dev `22.61 pp`) | Deflation share: `0.222`
  - Banking crises/world: `15.5` | Bankruptcy waves/world: `201.167` | Sovereign debt crises/world: `46.5` | Sovereign defaults/world: `20.333`
  - Surviving nations: `12.667 / 14` | Regime changes/world: `15` | Wars/world: `12.667` | Civil wars/world: `2.5`
- **Core Suite (`node tools/test.js`):** Timed out locally at `590s` (`code -1`, buffered stdout) due to single-core VM speed vs CI (`7m 36s` on CI runner; `132/132` on CI in Nightly Debug #127). Will run partitioned verification locally and optimize simulation hot paths (`Step 7`).
- **Invariants Check (`node tools/invariants.js`, 8 worlds × 20y):** **FAILED — 3 broken rules (3 of 8 worlds):**
  - `trade conserved`: e.g. `fish: out 241.720 ≠ in 240.637 (month 129)` (worlds 1, 5, 6 of 8)
  - `trade balances sum to zero`: e.g. `sum 0.002660 of 0.062 traded (month 129)` (worlds 1, 5, 6 of 8)
  - `money and credit are finite`: e.g. `Delara econ.reserves=null (month 159)` (worlds 1, 4, 6 of 8)
- **Prudent-Nation Check (`tools/prudence.js`, Issue `#127`):** **FAILED**
  - Reproduced directly on seed `prudence-3` (`Thalica`, month 378): `Stability, mean = NaN`, `Growth per person = -15.62%/yr` (vs `1.32%`), `Bankruptcy waves = 29.50` (vs `9.00`).

## 2. System-by-System Audit Findings
### Economy, Markets, Credit, Payments & Trade
- **Critical Defect (`BUG-001` / Issue `#127`):** Unprofitable corporate/enterprise months give `incPC < 0` (Free Rhauria capitalists `incPC = -4.78125` on `prudence-3` month 378), driving `yearlyOf(incPC) * 2 + 5 < 0` as the upper bound of `clamp(..., 0, b)` in [js/economy.js](file:///home/antigravity/slotsandclots/The-World-As-It-Should-Be/js/economy.js#L573). Inverted-bound `clamp()` in [js/rng.js](file:///home/antigravity/slotsandclots/The-World-As-It-Should-Be/js/rng.js#L54) returns negative pop wealth (`-113.24`), producing negative consumption `fb = -240.18` -> `E.D.grain = -1439.47` -> `Math.pow(neg, 0.7) = NaN` in `clearMarkets`, setting `prices.grain = NaN` and cascading across the world via trade/migration.
- **Critical Defect (`BUG-016` / `invariants.js`):** Non-finite `econ.reserves` (`Delara econ.reserves=null` at month 159 in 3/8 worlds) AND trade non-conservation (`fish: out ≠ in` at month 129 in 3/8 worlds even before any `NaN` in world 5/8) indicate additional conservation/numerical defects in `clearMarkets` (`js/economy.js`) and `payments.js`.
- **Balance Observation:** `Calm years with falling GDP/person = 0.253` (above `< 0.2` target) and `Bankruptcy waves/world = 201.167` merit AI fiscal/credit stabilization analysis after `NaN`/trade conservation bugs are fixed.

### Diplomacy, Politics, Civil Wars & Events
- **PR Pipeline Defects:** Open PR `#126` introduces a post-`nations` treasury mutation (`payCost` inside `tickDiplomacy`), breaking `closed loop: state debt has real holders`.
- **Event Defects (`BUG-007`, `BUG-008`):** `termLimit` tags incoming leader rather than outgoing leader; `ruralExodus` & `merchantFleetBoom` can construct farms/fisheries on provinces lacking arable/fish/coastline.

### Multi-Century Stress Testing (1y – 1,000y)
- Planned via dedicated headless `tools/stress-test.js` (`1y`, `10y`, `50y`, `100y`, `250y`, `500y`, `1,000y`) once `#127`, `invariants.js`, `#125`, and `#126` are resolved.
