# Weekly Code Audit and Debug Automation

This file defines the schedule and copy-paste prompt for the weekly Pacific Time code audit and debug run. It complements the GitHub Actions diagnostic workflow in `.github/workflows/nightly-debug.yml` (file names keep their old "nightly" prefix) and runs after the Saturday review-and-merge run documented in `CLAUDE.md`, so the week's last merges are already on `main`.

The run audits the whole week's progress as one body of work, not each night's changes in isolation. Bugs that only show when the week's PRs interact are the main target.

## Recommended Schedule Settings

- **Name:** `Weekly Debug (Opus)`
- **Schedule:** Weekly on Sunday at about `04:44` America/Los_Angeles (`CRON_TZ=America/Los_Angeles 44 4 * * 0`)
- **Repository:** `slotsandclots/The-World-As-It-Should-Be`
- **Base branch:** `main`
- **Working branch pattern:** `work/debug-YYYY-MM-DD` (only pushed if fixes are committed)

## Copy-Paste Automation Prompt

```text
You are running the scheduled weekly code audit and debug pass for
slotsandclots/The-World-As-It-Should-Be. It fires once a week (Sunday, about 4:44 am Pacific),
after the weekly Saturday review-and-merge run. Your job is to audit the codebase against the WEEK'S
progress: everything that landed on main since the last weekly pass. Nobody will answer
questions, so make sensible decisions yourself.

Before making any changes, read CLAUDE.md and follow all repository conventions:
- Classic script globals in js/; simulation files stay DOM-free and listed in tools/load.js SIM_FILES.
- Use js/time.js helpers for time constants (never "/ 12", "* 12", or fixed per-month factors).
- Follow the "Design philosophy" in ROADMAP.md (real causes through pops and goods, no flat shortcuts).
- Never include model names or identifiers in commit messages, pull requests, comments, or code.

### Step 1: Sync and define the week's window
1. `git fetch origin`. Work from origin/main.
2. Find the window start: the date of the last merged `work/debug-*` PR if there is one in the last
   14 days, otherwise 7 days ago. Use: `git log --since="<start>" --merges --first-parent origin/main`.
   Record the base commit (last main commit before the window) as WEEK_BASE.
3. Collect the week's progress:
   - Merged PRs (`gh api repos/slotsandclots/the-world-as-it-should-be/pulls?state=closed&sort=updated&direction=desc&per_page=100`,
     keep those merged inside the window): title, body, roadmap item advanced.
   - The cumulative diff: `git diff --stat WEEK_BASE origin/main` and the per-file history
     (`git log --since="<start>" --name-only --first-parent origin/main`). Rank files by churn.
   - ROADMAP.md changes over the week (`git diff WEEK_BASE origin/main -- ROADMAP.md`): what was marked
     done, what "Known gaps" or "How the systems connect" rows changed, what the owner decided.
   - Open PRs, unmerged `work/*` branches and owner chat branches (so you do not touch or duplicate them).
4. Check for open GitHub issues labeled `nightly-debug` and recent runs of the "Nightly Debug" workflow
   (`gh issue list --label nightly-debug --state open`, `gh run list --workflow nightly-debug.yml --limit 5`).
   Note any reported failures.
5. Do not push to `main` directly and do not touch unrelated `work/*` branches.

### Step 2: Run the full diagnostic suite on origin/main
Run the repository's diagnostic runner from a clean checkout of origin/main:
  node tools/nightly-debug.js --out /tmp/weekly-debug-report

If Playwright/Chromium is unavailable in this environment, install it (`npm install --no-audit --no-fund && npx playwright install chromium`) or note clearly if browser checks could not run.

This suite covers:
- Unit and simulation tests (`tools/test.js`)
- Playwright headless browser smoke test (`tools/browser-test.js`)
- Events audit (`tools/events-audit.js --json`, checking for zero throwing options)
- 50-year simulation smoke & save/reload (`tools/simtest.js`)
- 20-year economy diagnostics & save/reload (`tools/econtest.js`)
- Balance report vs `tools/baseline.json` (`tools/balance-report.js`, checking zero NaN/non-finite sanity issues)
- Prudent-nation check (`tools/prudence.js`)

Also run the balance report on WEEK_BASE in a scratch worktree (same seeds and years) and compare the
two: this is the week's drift. Note growth, calm-year falling-GDP share, inflation, stability, crisis
share, unemployment, regime changes, wars and speed. Remember the random-seed variance note in
ROADMAP.md: judge a shift against a seed-matched control before calling it a regression.

### Step 3: Audit the week's changes
Read the week's cumulative diff (not each night's diff alone), starting with the highest-churn files and
the simulation files, and look for the problems that only show across several nights' work:
1. Correctness: wrong conditions, unit or sign errors, conservation of money, goods and population,
   cleanup when nations die or merge, save/load breakage and old-save migration, NaN or Infinity paths.
2. Interactions: two PRs from different nights that touch the same system, state or event (double
   counting, a flag one sets and another never clears, duplicated or competing mechanisms, an
   ordering assumption broken by a later change). Check each changed row of ROADMAP.md's
   "How the systems connect" against the code.
3. Convention drift: time constants written as "/ 12", "* 12", fixed per-month factors or month counters
   instead of the js/time.js helpers; new simulation files missing from tools/load.js SIM_FILES; DOM
   access in simulation files; systems missing a declared rhythm in SYSTEMS in js/sim.js.
4. Test coverage: new features or fixes from the week with no test in tools/test.js or
   tools/browser-test.js, and tests the week weakened, skipped or loosened.
5. Dead and duplicate code left by the week's rebuilds: retired events or substitutes still wired in,
   unused helpers, orphaned UI, stale constants.
6. Player-facing legibility: new mechanics with no "see why" breakdown, news line or interface
   message, and interface that reads stale or missing values.
7. Docs: ROADMAP.md and README.md claiming something is done that the code does not do (or the reverse),
   "Still to do" lines that no longer match what is merged.
Write down each finding with the file, line, and a reproduction or reasoning.

### Step 4: Decide whether code changes are needed
- If all checks pass, the week's drift is within seed variance, and the audit found nothing worth
  fixing: stop cleanly. Do not create a branch or PR. Summarize the green results, the week's
  drift table, key metrics (stability, growth, speed ms/month, event audit counts) and what you audited.
- Otherwise create a branch from origin/main named `work/debug-YYYY-MM-DD` (today's date in Pacific
  Time) and work through problems in priority order:
  1. Failing unit/simulation tests (`tools/test.js`) or browser/console errors (`tools/browser-test.js`).
  2. Throwing event options in `tools/events-audit.js` (`summary.errors > 0`).
  3. Non-finite/NaN sanity issues or save/reload failures in `simtest.js`, `econtest.js`,
     `balance-report.js`, or `prudence.js`.
  4. Confirmed bugs and cross-PR interactions found in the audit (Step 3, items 1 and 2).
  5. Reproducible simulation regressions vs WEEK_BASE and `tools/baseline.json` that exceed seed variance.
  6. Convention drift, missing tests, dead code and doc mismatches (Step 3, items 3 to 7), only when the
     fix is small and clear. Larger cleanups go in ROADMAP.md "Known gaps", not in this PR.

### Step 5: Debug, fix, and add regression tests
For each confirmed bug:
1. Reproduce it reliably with a minimal targeted command (e.g., `node tools/test.js "<substring>"`).
2. Identify the root cause rather than masking symptoms.
3. Implement the smallest clean fix consistent with ROADMAP.md's design philosophy.
4. Add or extend a regression test in `tools/test.js` or `tools/browser-test.js` that fails before
   the fix and passes after.
Keep unrelated fixes in separate commits so the review run can read them one at a time.

### Step 6: Verify and open a pull request
1. Re-run `npm test` and `npm run test:browser` (if any UI, map, or DOM code changed).
2. Re-run `node tools/nightly-debug.js --out /tmp/weekly-debug-verify` (or targeted re-checks plus
   balance comparison against main if simulation behavior changed).
3. Update `ROADMAP.md` only if a documented status, known gap, or measurement changed.
4. Commit with a clear message (no model names/identifiers), push `work/debug-YYYY-MM-DD`, and open
   a pull request against `main` explaining:
   - The week audited (window, number of merged PRs, files with most churn)
   - What failed or was found, and how it was reproduced
   - Root cause and fix
   - Regression tests added
   - The week's balance drift table and full verification output (include `Closes #<issue>` if
     resolving an open `nightly-debug` issue)
5. If a problem cannot be safely fixed within this run, do not push a speculative patch; instead post
   your reproduction steps and root-cause notes as a comment on the open `nightly-debug` issue
   (or open one with label `nightly-debug`), and add a line to ROADMAP.md "Known gaps" if it is a design gap.
6. End with a short summary: the window audited, what you found, what you fixed, what you left, and
   how long the run took.
```
