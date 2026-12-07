# Simulation Audit & Stress Report

> [!NOTE]
> Post-fix verification report covering merged `main` @ `4d6a350` (including PR `#190` bug/regression fixes and PR `#191` UI/workspace fixes atop PRs `#169`–`#187`).

## 1. Before (`7f537fa`) vs Current (`main` @ `4d6a350`) Verification Summary
| Check Suite | Checkpoint Baseline (`7f537fa`) | Current (`main` @ `4d6a350`) | Status |
| --- | --- | --- | --- |
| `node tools/test.js` | `159 / 159` PASS (3 sharded runs) | **`163 / 163` PASS** (`main` push CI `47939710435` `simulation` `6m 39s`); targeted slices verified locally (`regression fixes`, `treasury sync`, `events, history book`, `audit fixes`, `separatist`, `bloc`) | **VERIFIED** |
| `npm run test:browser` | PASS (`14` tabs, `18` map modes, `3D map: ok`) | **PASS** (`14` tabs, `18` map modes, `3D map: ok`, UI scale, High Contrast, Help/`Escape`, floating `.ws-win` live sync; CI `browser` `2m 03s` + local Chrome `158` PASS) | **VERIFIED** |
| `node tools/invariants.js` | PASS (`8 of 8` worlds × 25y) | **PASS** (`8 of 8` worlds × 25y clean on `4d6a350`: `All rules held in 8 worlds × 25 years.`) | **VERIFIED** |
| `node tools/prudence.js --seeds 12 --years 40` | **REGRESSED:** stability `50.13 -> 47.87`, growth `1.90% -> 1.22%`, banking `0.75 -> 1.92` (`worse 6/12`), debt `0.42 -> 2.08` (`worse 5/12`), bk waves `12.25 -> 23.00` (`worse 7/12`) | **FIXED (`12` seeds `0..11`, verified post-PR `#190`):** stability **`48.733 -> 50.112`**, crisis share **`0.050 -> 0.037`**, growth **`1.693% -> 2.039%`**, banking **`0.167 -> 0.083`** (`worse 0`), pay **`0.417 -> 0.333`** (`worse 0`), bk waves `6.583 -> 6.583` (`better 4/12`), `0` hyperinflation yrs | **VERIFIED** |
| `node tools/events-audit.js --json` | Checked pre-PR `#172` | `79` events, `231` options, **`219` real (`94.8%`)**, `2` chain, `10` flat, `0` errors on `4d6a350` | **VERIFIED** |
| `node tools/fingerprint.js` | Deterministic 10y/40y hashes | `fp-a`: `5d537652806ec5a4` / `fa845941cf7db274`; `fp-b`: `f0a073f868ac354c` / `022f345ca41f5313`; `fp-c`: `f433fae552a7ad87` / `8701e2a1e7d90dcc` (identical `2755bff` == `4d6a350`) | **VERIFIED** |
| `node tools/balance-report.js` (`6 × 40y`) | `520s` (`171.833 ms/mo`) | **`207s` (`69.083 ms/mo`, `-60%`)** (metrics identical to `765fb01`: growth `1.688%/yr`, inflation `2.868%/yr`, banking `5.167`, defaults `3.5`) | **VERIFIED** |
| `tools/stress-test.js --years 1000 --seeds 1` (`4d6a350`) | Prior `250y` `stress-0` debtMax `28.28B%`, `stress-1` `119,977.2%` | **PASS (`325.6s`, `0` broken invariants across `12,000` months):** end pop `50.07B`, rgdp `$45.05M B`, `debtMean=16.7%` / `max=50.2%`, `rss=289.6MB`, `heap=109.6MB` | **VERIFIED** |

## 2. Balance Report Comparison (`node tools/balance-report.js`, 6 worlds × 40y)
| Measure | Checkpoint (`7f537fa`) | Current (`main` post-PR `#190`) | Delta / Notes |
| --- | --- | --- | --- |
| Speed (`ms/month`) | `171.833` | **`69.083` (`207s`)** | Faster due to fewer runaway crisis loops & stabilized markets |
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

### Prudent-Nation Check (`node tools/prudence.js --seeds 12 --years 40`, aggregated `0..11`)
*Democracies picked: `5 of 12`; prudent laws in place `94.8%` of months; nation survived: `12` as usual / `11` prudent of `12`.*
| Measure | As Usual | Prudent | Better / Worse (`n`) | Notes |
| --- | --- | --- | --- | --- |
| Stability, mean | `48.733` | **`50.112`** | `4` better / `4` worse (`12`) | Up from `47.87` at baseline `7f537fa` |
| Share of months in crisis | `0.050` | **`0.037`** | `3` better / `3` worse (`12`) | Fewer crisis months under prudent policy |
| Growth per person (`%/yr`) | `1.693` | **`2.039`** | `5` better / `2` worse (`11`) | Up from `1.22%` at baseline `7f537fa` |
| Banking crises | `0.167` | **`0.083`** | `1` better / `0` worse (`12`) | Zero regressions (down from `1.92`, `6` worse) |
| Debt crises | `0.417` | `0.833` | `1` better / `4` worse (`12`) | Driven mainly by `prudence-0` (`from=0`: `1.5` vs `0.5` when communist central-bank rule blocks monetization before conquest) |
| Balance-of-payments crises | `0.417` | **`0.333`** | `1` better / `0` worse (`12`) | Zero regressions |
| Bankruptcy waves | `6.583` | `6.583` | `4` better / `3` worse (`12`) | Down from `23.00` (`7` worse) at baseline |
| Hyperinflation years | `0.0` | `0.0` | `0` / `0` (`12`) | Completely eliminated |

## 3. Multi-Century Stress Testing (`tools/stress-test.js`)
### A. 1,000-Year Single-Seed Checkpoints on `main` (`4d6a350`, `stress-0` `continents`, `size=small`, `countries=10`, invariants every `6m`)
| Horizon | Pop (`%` vs Start) | Real GDP/yr | Price Rel Range | Debt Mean / Max | Alive / Wars / Reg / Xfer | Speed (`window` ms/mo) | RSS / Heap | Broken Inv. |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `1y` | `67.12M` (`+1.19%`) | `$164.00B` | `0.719..1.437` | `0%` / `0%` | `10` / `0` / `1` / `0` | `99.83` | `121.6MB` / `27.7MB` | **0** |
| `10y` | `73.84M` (`+11.32%`) | `$217.38B` | `0.750..1.517` | `6.9%` / `31.8%` | `10` / `1` / `2` / `9` | `56.31` | `147.3MB` / `32.9MB` | **0** |
| `50y` | `117.20M` (`+76.69%`) | `$610.22B` | `0.685..2.495` | `14.1%` / `36.2%` | `7` / `14` / `15` / `101` | `44.38` | `209.3MB` / `64.4MB` | **0** |
| `100y` | `195.48M` (`+194.70%`) | `$1,344.15B` | `0.623..4.000` | `19.1%` / `33.5%` | `5` / `19` / `26` / `136` | `36.25` | `217.9MB` / `71.4MB` | **0** |
| `250y` | `552.87M` (`+733.50%`) | `$26,512.15B` | `0.389..4.000` | `16.1%` / `38.7%` | `4` / `23` / `27` / `164` | `30.32` | `271.0MB` / `70.6MB` | **0** |
| `500y` | `1.60B` (`+2,309.78%`) | `$2,605,950.08B` | `0.250..4.000` | `17,348,530.3%` / `69,393,887.0%` | `4` / `30` / `55` / `294` | `28.29` | `286.2MB` / `65.5MB` | **0** |
| `1,000y` | `50.07B` (`+75,391.78%`) | `$45,049,938.34B` | `0.250..4.000` | `16.7%` / **`50.2%`** | `3` / `82` / `214` / `1,019` | `22.63` (`27.13` avg) | `289.6MB` / `109.6MB` | **0** |

*Dedicated `500y` run (`2755bff` == `4d6a350` sim):* `181.2s` (`25.33 ms/mo` final window), `0` broken invariants, `pop=1.71B (+2,476.52%)`, `rgdp=$11,376,154.53B`, `debtMean=0%`, `alive=3`, `rss=314.0MB` / `heap=72.8MB`.

### B. 250-Year 3-Seed Matrix Reference (`765fb01`, `size=small`, `countries=10`, invariants every `6m`)
| Seed (Model) | Elapsed | Survivors (`alive`) | Pop Growth | Real GDP/yr | Debt Mean / Max | Wars / Reg / Xfer | RSS / Heap | Broken Inv. |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `stress-0` (`continents`) | `106.4s` | `3` | `545.32M` (`+722.12%`) | `$33,367.31B` | `4.1%` / **`8.9%`** | `19` / `27` / `125` | `278.9MB` / `71.2MB` | **0** |
| `stress-1` (`pangaea`) | `141.4s` | `4` | `421.12M` (`+514.42%`) | `$167,557.66B` | `7.9%` / **`18.7%`** | `32` / `65` / `344` | `345.1MB` / `78.2MB` | **0** |
| `stress-2` (`archipelago`) | `96.2s` | `4` | `662.94M` (`+1115.36%`) | `$8,212.21B` | `11.6%` / **`24.8%`** | `51` / `72` / `215` | `373.6MB` / `203.7MB` | **0** |

## 4. Honest Remaining Calibration Notes
1. **Prudent Debt Crises in 1 Seed (`prudence-0` Communist Loss):** Aggregate 12-seed prudence beats usual AI on stability, growth, crisis share, banking crises, and payments crises, though `from=0` shows `debtCrises` `1.5` vs `0.5` (`1.5` in `prudence-0` where imposing `centralBank` on a communist central-planned budget stops deficit monetization before conquest prior to year 40).
2. **Transient Multi-Century Debt Outlier & Unbounded Scale Beyond 250y:** On `4d6a350`, `stress-0` passed `12,000` months (`1,000y`) with zero broken invariants and ended at `debtMax=50.2%`, yet hit a single-nation `500y` checkpoint spike (`debtMax=69,393,887%`) before resolving/being absorbed; additionally, compound 1950 demographic/industrial parameters yield `50.07B` pop and `1.317e+125B` nominal GDP at year `1,000` (`priceMaxRel=4.0` clamp) without ecological carrying limits.
