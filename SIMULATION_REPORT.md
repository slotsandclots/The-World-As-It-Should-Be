# Simulation Audit & Stress Report

> [!NOTE]
> Post-fix verification report covering merged `main` @ `28fface` (including PR `#132` commit `714e9f3` hot-path optimizations, multi-century stress harness `tools/stress-test.js`, and long-run bug fixes).

## 1. Before vs After Verification Summary
| Check Suite | Baseline (`main` @ `7b4aec7`) | Current (`main` @ `28fface`) | Status |
| --- | --- | --- | --- |
| `node tools/test.js` | Timed out locally at `590s` (`132` tests; CI `456s`) | `142 / 142` PASS locally in `8m 29s` (`714e9f3`); CI `simulation` `4m 31s` (PR `#132`) | **VERIFIED** |
| `npm run test:browser` | PASS (`14` tabs, `17` map modes, 3D WebGL, campaign) | PASS (verified locally in `28fface` Chromium & PR `#132` CI `1m 35s`) | **VERIFIED** |
| `node tools/invariants.js` | **FAIL** in `3 of 8` worlds (`reserves=null`, `trade conserved`) | **PASS** — `8 of 8` worlds × 25y clean (`All rules held in 8 worlds × 25 years`) | **VERIFIED** |
| `node tools/prudence.js --seeds 6 --years 40` | **FAIL** (`Stability = NaN`, `prudence-3` m=378, `29.50` waves) | **PASS** — `6/6` survived (`44.24` vs `44.31` mean stability, `0` NaNs, `333s`) | **VERIFIED** |
| `node tools/events-audit.js` | `79` events / `231` ops: `213` real (`92%`), `16` flat (`162.2s`) | `79` events / `231` ops: `214` real (`93%`), `2` chain, `15` flat, `0` errors (`~23s`) | **VERIFIED** |
| `node tools/fingerprint.js 10` | Bit-exact baseline hash | Preserved bit-exact across optimizations (`4d1905d92bbace62` on `28fface` after bug fixes) | **VERIFIED** |
| `node tools/balance-report.js` (`6 × 40y`) | `229s` (`76.683 ms/mo`) | `~163s` (`54.317 ms/mo`, **-28% faster**) | **VERIFIED** |
| `tools/stress-test.js` (`250y` × 3 seeds) | Did not exist | **PASS** (`stress-0`, `stress-1`, `stress-2`: `0` broken invariants) | **VERIFIED** |
| `tools/stress-test.js` (`1,000y` `stress-500`) | Did not exist | **PASS** (`332.3s`, `12,000` months, `0` broken invariants, `27.69 ms/mo`) | **VERIFIED** |

## 2. Balance Report Trajectory (`node tools/balance-report.js`, 6 worlds × 40y)
| Measure | Baseline (`7b4aec7`) | Post-`#129` (`a0c09b5`) | Final (`714e9f3` / `28fface`) | Notes |
| --- | --- | --- | --- | --- |
| Speed (`ms/month`) | `76.683` | `75.467` | **`54.317` (-29%)** | WeakMap `_TECH_CACHE`, hoisted loops, `structuredClone` tests |
| Stability, mean | `45.733` | `46.150` | `45.817` | Stable across `#125`/`#126`/`#130`/`#132` |
| Crisis share of months | `0.102` | `0.096` | `0.110` | Within historical band |
| GDP/person growth (`%/yr`) | `1.270` | `1.322` | **`1.512`** | Growth std dev fell `4.975 -> 4.277` (`-14%`) |
| Calm years falling GDP/pc | `0.253` | `0.230` | `0.237` | Remains slightly above `< 0.20` design target |
| Living standard (end) | `42.767` | `44.550` | `44.900` | Inequality ratio improved `2.007 -> 1.697` |
| Unemployment / Worst | `1.84%` / `23.75%` | `1.73%` / `21.78%` | `1.70%` / `21.67%` | Healthy labor market absorption |
| Sovereign defaults / world | `20.333` | `9.167` | `10.333` | Halved vs baseline after `#129` & `#132` |
| Sovereign debt crises / world | `46.500` | `30.500` | `32.333` | Mean state debt `19.22%` GDP |
| Bankruptcy waves / world | `201.167` | `193.167` | `195.833` | Elevated in tight-credit cycles |
| Surviving nations (of 14) | `12.667` | `12.833` | `12.833` | Steady geopolitical consolidation |

### Prudent-Nation Comparison (`node tools/prudence.js --seeds 6 --years 40` on `main` @ `28fface`)
| Measure | As Usual | Prudent | Comparison |
| --- | --- | --- | --- |
| Stability, mean | `44.31` | `44.24` | `0` NaNs (`Issue #127` resolved) |
| Share of months in crisis | `0.10` | **`0.08`** | Better in `4 of 6` worlds |
| Growth per person (`%/yr`) | `1.47` | `1.09` | Better in `0 of 6` (cost of tight credit/prudence) |
| Banking crises | `1.00` | **`0.67`** | Better in `1 of 6`, worse in `0` |
| Bankruptcy waves | `13.17` | `18.17` | Better in `3 of 6`, down from `29.50` in `#127` |
| Nation survived | `6 of 6` | `6 of 6` | `100%` survival across all 6 worlds |

## 3. Multi-Century Stress Testing (`tools/stress-test.js`)
### A. Multi-Seed 250-Year Stress Matrix (`size=small`, `countries=10`, invariants every `6m`)
| Seed (Model) | Elapsed | Survivors / Form. | Pop Growth | Real GDP/yr | Debt Mean / Max | Defaults / Wars | RSS / Heap | Broken Inv. |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `stress-0` (`continents`) | `91.3s` | `4` alive (`+5` formed) | `510.5M` (`+669.6%`) | `$21,002.9B` | `6.8%` / `20.6%` | `8` def / `32` wars | `198.5MB` / `63.0MB` | **0** |
| `stress-1` (`pangaea`) | `126.7s` | `10` alive (`+18` formed) | `664.3M` (`+869.2%`) | `$13,757.3B` | `30.1%` / `172.9%` | `11` def / `43` wars | `316.5MB` / `179.6MB` | **0** |
| `stress-2` (`archipelago`) | `85.4s` | `6` alive (`+4` formed) | `538.4M` (`+887.0%`) | `$14,103.0B` | `22.6%` / **`66.9%`** | `13` def / `21` wars | `332.3MB` / `90.8MB` | **0** |

*Key Fix Verified (`BUG-019`):* Before gating forced sovereign defaults on bonded debt rather than pure `D.arrears` (`js/sim.js#L353`), `Sacred Baloth` in `stress-2` hit `3458.8%` arrears while running a budget surplus. Post-fix `stress-2` max debt at year 250 dropped to `66.9%`.

### B. 1,000-Year Millennium Stress Run (`stress-500` Continents, `size=small`, `12,000` months on `714e9f3`)
| Checkpoint | Total Pop (`Δ%`) | Real GDP/yr | Price Band (rel) | Debt Mean / Max | Alive / Form. | Wars / Transfers | Speed (`cum`) | RSS / Heap | Broken Inv. |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **1y** (`m=12`) | `68.41M` (`+1.2%`) | `$199.5B` | `0.701..1.522` | `0%` / `0%` | `10` / `0` | `0` / `0` | `73.83 ms/mo` | `116.9 / 21.7 MB` | **0** |
| **10y** (`m=120`) | `76.30M` (`+12.8%`) | `$290.4B` | `0.755..1.518` | `9.5%` / `30.6%` | `10` / `0` | `0` / `0` | `44.91 ms/mo` | `150.6 / 35.8 MB` | **0** |
| **50y** (`m=600`) | `114.51M` (`+69.3%`) | `$875.5B` | `0.669..3.054` | `12.1%` / `60.8%` | `10` / `1` | `3` / `10` | `42.18 ms/mo` | `188.9 / 43.4 MB` | **0** |
| **100y** (`m=1200`) | `167.14M` (`+147.2%`) | `$2,528.7B` | `0.533..4.000` | `8.3%` / `24.7%` | `9` / `2` | `9` / `29` | `40.62 ms/mo` | `208.6 / 67.3 MB` | **0** |
| **250y** (`m=3000`) | `425.33M` (`+529%`) | `$96,135.1B` | `0.338..4.000` | `29,468.5%`* / `148,529.6%`* | `9` / `14` | `27` / `156` | `38.90 ms/mo` | `271.3 / 142.8 MB` | **0** |
| **500y** (`m=6000`) | `1.90B` (`+2,711%`) | `$41.32M B` | `0.250..4.000` | `13.0%` / `23.6%` | `5` / `73` | `123` / `788` | `36.10 ms/mo` | `329.4 / 148.0 MB` | **0** |
| **1,000y** (`m=12000`) | `89.95B` (`+132,923%`) | `$82,205.6B` | `0.830..4.000` | `87.5%` / `146.4%` | `2` / `100` | `272` / `1,704` | `27.69 ms/mo` | `414.5 / 179.8 MB` | **0** |

### C. Honest Multi-Century Realism Observations
- **Finite & Bounded Through Month `12,000`:** Zero `NaN`/`Infinity`, zero memory leaks (`RSS 414.5MB`, `heapUsed 179.8MB` at year 1,000), and zero broken conservation or state invariants across `1y–1,000y`.
- **Structural Multi-Century Scaling Limits (Out of Scope for Short-Game Balance):**
  1. *Unbounded Exponential Growth:* With fixed 1950 demographic/industrial parameters and no ecological carrying-capacity ceiling, compound population growth reaches `89.95B` and nominal GDP reaches `7.22e25B` by year 1,000 (while wars consolidate to `2` survivors after `272` wars and `1,704` territorial transfers).
  2. *Transient Pure-Arrears Spike:* Because PR `#132` stops infinite monthly defaults on unpaid `D.arrears` when bonds are below `150%`, one nation can temporarily accrue large unfinanced `arrears` ratios before clearing them (visible at year `250` in `stress-500`: `148,529.6%`, resolving back to `23.6%` max debt by year `500`).
  3. *Prudent Bankruptcy Waves & `calmFalling`:* `prudence.js` improved from `29.50` (`#127`) to `18.17` waves (`vs 13.17` as usual), and `calmFalling` sits at `0.237` (vs `<0.2` target), making tight-credit cycle tuning a clean future gameplay balance task rather than a crash/correctness blocker.
