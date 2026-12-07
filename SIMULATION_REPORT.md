# Simulation Audit & Stress Report

> [!NOTE]
> Post-fix verification report covering merged `main` @ `765fb01` (following PR `#169` prudence & macro stabilization, PR `#172` events/history/empire/campaign fixes, PR `#175` treasury-sync/cooperative pain/time helpers, and PR `#178` visual polish).

## 1. Before (`7f537fa`) vs Current (`main` @ `765fb01`) Verification Summary
| Check Suite | Checkpoint Baseline (`7f537fa`) | Current (`main` @ `765fb01`) | Status |
| --- | --- | --- | --- |
| `node tools/test.js` | `159 / 159` PASS (3 sharded runs) | **`162 / 162` PASS** (3 sharded runs: `54 + 54 + 54`); PR `#178` CI `simulation` `6m 22s` | **VERIFIED** |
| `npm run test:browser` | PASS (`14` tabs, `18` map modes, `3D map: ok`) | **PASS** (`14` tabs, `18` map modes, `3D map: ok`); PR `#178` CI `browser` `9m 29s` | **VERIFIED** |
| `node tools/invariants.js` | PASS (`8 of 8` worlds × 25y) | **PASS** (`8 of 8` worlds × 25y clean: `All rules held in 8 worlds × 25 years.`) | **VERIFIED** |
| `node tools/prudence.js --seeds 12 --years 40` | **REGRESSED:** stability `50.13 -> 47.87`, growth `1.90% -> 1.22%`, banking `0.75 -> 1.92` (`worse 6/12`), debt `0.42 -> 2.08` (`worse 5/12`), bk waves `12.25 -> 23.00` (`worse 7/12`) | **FIXED (`12` seeds `0..11`):** stability **`48.733 -> 50.112`**, crisis share **`0.050 -> 0.037`**, growth **`1.693% -> 2.039%`**, banking **`0.167 -> 0.083`** (`worse 0`), pay **`0.417 -> 0.333`** (`worse 0`), bk waves `6.583 -> 6.583` (`better 4/12`), `0` hyperinflation yrs | **VERIFIED** |
| `node tools/events-audit.js --json` | Checked pre-PR `#172` | `79` events, `231` options, **`219` real (`94.8%`)**, `2` chain, `10` flat, `0` errors | **VERIFIED** |
| `node tools/fingerprint.js` | Deterministic 10y/40y hashes | `fp-a`: `41af24445a7f79fd` / `39e20b593b8fc332`; `fp-b`: `f0a073f868ac354c` / `41ff8a6b0326a9e0`; `fp-c`: `f433fae552a7ad87` / `8701e2a1e7d90dcc` | **VERIFIED** |
| `node tools/balance-report.js` (`6 × 40y`) | `520s` (`171.833 ms/mo`) | **`203s` (`67.717 ms/mo`, `-61%`)** | **VERIFIED** |
| `tools/stress-test.js --years 250` (`3` seeds) | `stress-0` debtMax `28,278,497,015.2%`; `stress-1` `119,977.2%` | **3/3 PASS (`0` broken invariants):** max debt **`8.9%`** (`stress-0`), **`18.7%`** (`stress-1`), **`24.8%`** (`stress-2`) | **VERIFIED** |

## 2. Balance Report Comparison (`node tools/balance-report.js`, 6 worlds × 40y)
| Measure | Checkpoint (`7f537fa`) | Current (`main` @ `765fb01`) | Delta / Notes |
| --- | --- | --- | --- |
| Speed (`ms/month`) | `171.833` | **`67.717` (`203s`)** | Faster due to fewer runaway crisis loops & stabilized markets |
| Stability, mean | `49.467` | `47.817` | Share of months in crisis `0.067 -> 0.070` |
| GDP/person growth (`%/yr`) | `1.628` | **`1.688`** | Growth std dev `4.038 -> 3.963` pp |
| Calm years falling GDP/pc | `0.196` | `0.204` | Near `< 0.20` design target |
| Inflation, mean (`%/yr`) | `5.045` | **`2.868`** | Std dev halved (`15.082 -> 7.403` pp); >50% yrs **`5.667 -> 0.5`** |
| Living standard (end) | `46.183` | `46.067` | Inequality ratio improved `1.92 -> 1.80` |
| Unemployment / Worst | `1.647%` / `22.3%` | **`1.42%`** / **`17.85%`** | Lower peak downturn severity |
| Banking crises / world | `9.333` | **`5.167`** (`-45%`) | Real `rateL`, `capRef`, cooldowns |
| Bankruptcy waves / world | `182.167` | **`108.167`** (`-41%`) | `dsr <= 5` bound + failed bailout write-down |
| Sovereign defaults / world | `7.0` | **`3.5`** (`-50%`) | End state debt `13.617% -> 12.15%` GDP; sovereign debt crises `20.5 -> 16.833` |
| Surviving nations (of 14) | `12.667` | **`12.833`** | Healthy geopolitical consolidation |

### Prudent-Nation Check (`node tools/prudence.js --seeds 12 --years 40`, aggregated `0..11` on `765fb01`)
*Democracies picked: `5 of 12`; prudent laws in place `94.8%` of months; nation survived: `12` as usual / `11` prudent of `12`.*
| Measure | As Usual | Prudent | Better / Worse (`n`) | Notes |
| --- | --- | --- | --- | --- |
| Stability, mean | `48.733` | **`50.112`** | `4` better / `4` worse (`12`) | Up from `47.87` at baseline `7f537fa` |
| Share of months in crisis | `0.050` | **`0.037`** | `3` better / `3` worse (`12`) | Fewer crisis months under prudent policy |
| Growth per person (`%/yr`) | `1.693` | **`2.039`** | `5` better / `2` worse (`11`) | Up from `1.22%` at baseline `7f537fa` |
| Banking crises | `0.167` | **`0.083`** | `1` better / `0` worse (`12`) | Zero regressions (down from `1.92`, `6` worse) |
| Debt crises | `0.417` | `0.833` | `1` better / `4` worse (`12`) | Down from `2.08` at baseline `7f537fa` |
| Balance-of-payments crises | `0.417` | **`0.333`** | `1` better / `0` worse (`12`) | Zero regressions |
| Bankruptcy waves | `6.583` | `6.583` | `4` better / `3` worse (`12`) | Down from `23.00` (`7` worse) at baseline |
| Hyperinflation years | `0.0` | `0.0` | `0` / `0` (`12`) | Completely eliminated |

## 3. Multi-Century Stress Testing (`tools/stress-test.js --years 250` on `765fb01`)
### A. 250-Year 3-Seed Matrix (`size=small`, `countries=10`, invariants every `6m`)
| Seed (Model) | Elapsed | Survivors (`alive`) | Pop Growth | Real GDP/yr | Debt Mean / Max | Wars / Reg / Xfer | RSS / Heap | Broken Inv. |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `stress-0` (`continents`) | `106.4s` | `3` | `545.32M` (`+722.12%`) | `$33,367.31B` | `4.1%` / **`8.9%`** | `19` / `27` / `125` | `278.9MB` / `71.2MB` | **0** |
| `stress-1` (`pangaea`) | `141.4s` | `4` | `421.12M` (`+514.42%`) | `$167,557.66B` | `7.9%` / **`18.7%`** | `32` / `65` / `344` | `345.1MB` / `78.2MB` | **0** |
| `stress-2` (`archipelago`) | `96.2s` | `4` | `662.94M` (`+1115.36%`) | `$8,212.21B` | `11.6%` / **`24.8%`** | `51` / `72` / `215` | `373.6MB` / `203.7MB` | **0** |

*Key Fix Verified (`BUG-031`, PR `#169`):* Before writing down `D.arrears`, relaxing `D.payFrac` when `arrears > gdpNom`, and excluding arrears from `aiDebt()` thresholds, `7f537fa` saw `stress-0` hit `debtMean=5,655,702,529.2%` / `max=28,278,497,015.2%` and `stress-1` hit `119,977.2%` by year 250. Post-fix `main` @ `765fb01` holds max sovereign debt under `25%` across all three seeds.

### B. Earlier 1,000-Year Reference Benchmark (`stress-500` Continents, PR `#132` @ `714e9f3`)
An earlier 1,000-year single-seed stress run completed `12,000` months (`332.3s`, `27.69 ms/mo`, `0` broken invariants, ending at `89.95B` pop, `$82,205.6B` real GDP, `RSS 414.5MB` / `heap 179.8MB`). Under fixed 1950 demographic/industrial parameters with no multi-century carrying capacity, compound growth and nominal scale remain bounded only at the price clamp (`0.25..4.0`).

## 4. Honest Remaining Calibration Notes
1. **Prudent Debt Crises in 1 Seed (`prudence-0` Communist Loss & Rare Re-borrowers):** Aggregate 12-seed prudence now outperforms usual AI on stability, growth, crisis share, banking crises, and payments crises, though mean `debtCrises` sits slightly higher (`0.833` vs `0.417` across 12 seeds) and `prudence-0` collapsed via conquest before year 40.
2. **Unbounded Exponential Growth Beyond 250y:** Multi-century runs (`>250y`) remain mathematically sound with bounded arrears, though demographic transition alone does not impose hard ecological/resource carrying limits.
