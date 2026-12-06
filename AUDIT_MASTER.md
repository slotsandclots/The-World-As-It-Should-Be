# Master Audit Index — *The World As It Should Be*

> [!IMPORTANT]
> Initial baseline documentation branch (`main` @ `7b4aec7`). Updated at each milestone through verified PR merges, visual inspections, and multi-century stress runs.

## Executive Summary
*The World As It Should Be* is a structurally deep, DOM-free grand-strategy simulation engine (38.6k LOC across core simulation, 2D/3D canvas/Three.js presentation, procedural art/portraits, and Node/Playwright test harnesses) grounded in causal supply-demand markets, money/credit cycles, pop living standards, fiscal debt holders, internal movements/civil wars, and multipolar geopolitics.

The codebase has strong engineering discipline (shared `time.js` rate conversions, read-only UI enforcement, duplicate-global check, deterministic seeded world fingerprints) alongside concrete bugs uncovered in this baseline audit:
1. **Nightly Blocker (Issue `#127`):** Verified negative-wealth clamping bug in [js/economy.js](file:///home/antigravity/slotsandclots/The-World-As-It-Should-Be/js/economy.js#L573) producing negative grain demand and world-wide `NaN` cascade (`prudence-3`, month 378).
2. **Broken Baseline Invariants (`tools/invariants.js`):** Fails 3 of 3 worlds on `trade conserved` (`fish: out 241.720 ≠ in 240.637`), `trade balances sum to zero`, and `money and credit are finite` (`econ.reserves=null`) across 8 × 20-year simulations on `main`.
3. **PR Pipeline Block (PR `#126`):** Verified post-`nations` treasury deduction in `tickDiplomacy` violating `closed loop: state debt has real holders`.
4. **Simulation & Event Bugs:** Outgoing-vs-incoming leader `termLimit` flag inversion (`js/events.js:570`), resource-limit bypass in events (`js/events-more.js`), and silent `gdpPerCap = 0` masking `pop = NaN` (`js/sim.js:113`).
5. **UI/UX & Accessibility Bugs:** Colorblind map legend ramp mismatch (`js/ui.js:883`), Parliament coalition partner object ID bug (`js/screencharts.js:26`), Watch List `unemp` field mismatch (`js/workspace.js:92`), missing `Trade` tab icon (`js/art.js`), ignored `Settings.isReducedMotion()` (`js/render.js`, `js/warvisuals.js`), and 1280px topbar/Trade/Ledger/setup layout defects.

## Documentation Map
- [ARCHITECTURE.md](./ARCHITECTURE.md) — Module topology, dependency order, and `SYSTEMS` tick ordering.
- [BUG_TRACKER.md](./BUG_TRACKER.md) — Exhaustive bug ledger (`BUG-001`..`BUG-016`) with verification status.
- [SIMULATION_REPORT.md](./SIMULATION_REPORT.md) — Simulation suite, `balance-report.js` baseline, `invariants.js` failures, and `prudence.js` diagnosis.
- [VISUAL_AUDIT.md](./VISUAL_AUDIT.md) — Chromium screenshot visual inspection findings (`VIS-01`..`VIS-10`).
- [TECHNICAL_DEBT.md](./TECHNICAL_DEBT.md) — Ordering hazards, numerical robustness gaps, and testing debt.
- [CHANGELOG_DEV.md](./CHANGELOG_DEV.md) — Chronological engineering log.
- [NEXT_STEPS.md](./NEXT_STEPS.md) — Prioritized execution roadmap.
