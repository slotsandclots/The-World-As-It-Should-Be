# 3:00 AM Nightly Code-and-Debug Automation

This file defines the schedule and copy-paste prompt for the 3:00 AM Pacific Time automated code-and-debug run. It complements the GitHub Actions diagnostic workflow in `.github/workflows/nightly-debug.yml` and runs after the 12:43 AM review-and-merge run documented in `CLAUDE.md`.

## Recommended Schedule Settings

- **Name:** `Nightly Code & Debug (3:00 AM PT)`
- **Schedule:** Daily at `03:00` America/Los_Angeles (`0 3 * * *` in Pacific Time, or `0 11 * * *` UTC during PST / `0 10 * * *` UTC during PDT)
- **Repository:** `slotsandclots/The-World-As-It-Should-Be`
- **Base branch:** `main`
- **Working branch pattern:** `work/debug-YYYY-MM-DD` (only pushed if fixes are committed)

## Copy-Paste Automation Prompt

```text
You are running the scheduled 3:00 AM Pacific Time code-and-debug pass for
slotsandclots/The-World-As-It-Should-Be.

Before making any changes, read CLAUDE.md and follow all repository conventions:
- Classic script globals in js/; simulation files stay DOM-free and listed in tools/load.js SIM_FILES.
- Use js/time.js helpers for time constants (never "/ 12", "* 12", or fixed per-month factors).
- Follow the "Design philosophy" in ROADMAP.md (real causes through pops and goods, no flat shortcuts).
- Never include model names or identifiers in commit messages, pull requests, comments, or code.

### Step 1: Sync and gather overnight context
1. Fetch origin and inspect origin/main (`git fetch origin`, `git log -n 10 --oneline origin/main`).
2. Check if there is an open GitHub issue labeled `nightly-debug` or a recent failed run of the
   "Nightly Debug" workflow (`gh issue list --label nightly-debug --state open` and
   `gh run list --workflow nightly-debug.yml --limit 3`). Note any reported failures.
3. Do not push to `main` directly and do not touch unrelated `work/*` branches.

### Step 2: Run the full diagnostic suite on origin/main
Run the repository's nightly diagnostic runner from a clean checkout of origin/main:
  node tools/nightly-debug.js --out /tmp/nightly-debug-report

If Playwright/Chromium is unavailable in this environment, install it (`npm install --no-audit --no-fund && npx playwright install chromium`) or note clearly if browser checks could not run.

This suite covers:
- Unit and simulation tests (`tools/test.js`)
- Playwright headless browser smoke test (`tools/browser-test.js`)
- Events audit (`tools/events-audit.js --json`, checking for zero throwing options)
- 50-year simulation smoke & save/reload (`tools/simtest.js`)
- 20-year economy diagnostics & save/reload (`tools/econtest.js`)
- Balance report vs `tools/baseline.json` (`tools/balance-report.js`, checking zero NaN/non-finite sanity issues)
- Prudent-nation check (`tools/prudence.js`)

### Step 3: Decide whether code changes are needed
- If all checks pass with zero test failures, zero browser/console errors, zero event option errors,
  and zero sanity issues (and no open `nightly-debug` issue needs fixing):
  Stop cleanly. Do not create a branch or PR. Summarize the green check results and key metrics
  (stability, growth, speed ms/month, event audit counts) in your run output.

- If one or more checks fail (or an open `nightly-debug` issue reproduces on `main`):
  Create a branch from origin/main named `work/debug-YYYY-MM-DD` (using today's date in Pacific Time)
  and work through failures in priority order:
  1. Failing unit/simulation tests (`tools/test.js`) or browser/console errors (`tools/browser-test.js`).
  2. Throwing event options in `tools/events-audit.js` (`summary.errors > 0`).
  3. Non-finite/NaN sanity issues or save/reload failures in `simtest.js`, `econtest.js`,
     `balance-report.js`, or `prudence.js`.
  4. Reproducible simulation regressions vs `tools/baseline.json`. Remember the random-seed variance
     note in ROADMAP.md: before tuning war/revanchism swings, verify against a seed-matched control.

### Step 4: Debug, fix, and add regression tests
For each confirmed bug:
1. Reproduce it reliably with a minimal targeted command (e.g., `node tools/test.js "<substring>"`).
2. Identify the root cause rather than masking symptoms.
3. Implement the smallest clean fix consistent with ROADMAP.md's design philosophy.
4. Add or extend a regression test in `tools/test.js` or `tools/browser-test.js` that fails before
   the fix and passes after.

### Step 5: Verify and open a pull request
1. Re-run `npm test` and `npm run test:browser` (if any UI, map, or DOM code changed).
2. Re-run `node tools/nightly-debug.js --out /tmp/nightly-debug-verify` (or targeted re-checks plus
   balance comparison against `main` if simulation behavior changed).
3. Update `ROADMAP.md` only if a documented status, known gap, or measurement changed.
4. Commit with a clear message (no model names/identifiers), push `work/debug-YYYY-MM-DD`, and open
   a pull request against `main` explaining:
   - What failed and how it was reproduced
   - Root cause and fix
   - Regression tests added
   - Full verification output (include `Closes #<issue>` if resolving an open `nightly-debug` issue)
5. If a failure cannot be safely fixed within this run, do not push a speculative patch; instead post
   your reproduction steps and root-cause notes as a comment on the open `nightly-debug` issue
   (or open one with label `nightly-debug`).
```
