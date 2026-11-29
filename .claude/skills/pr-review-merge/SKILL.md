---
name: pr-review-merge
description: Review a pull request in this repo and, if it passes, merge it. Use when the user says "review and merge PR N", "merge this PR", "is this PR ready?", or asks to land a branch. Reviews the diff, checks CI and simulation tests, then merges only after the user confirms.
---

# PR review and merge

Takes a PR number (or the PR for the current branch) from review through to merge. Merging is outward-facing and hard to undo, so **never merge without an explicit yes from the user in this conversation**, even if every check is green.

Use the `mcp__github__*` tools (load with ToolSearch if needed). Repo: `slotsandclots/the-world-as-it-should-be`.

## 1. Gather state

- `pull_request_read` for: title, body, author, draft status, base branch, mergeable state, changed files, check runs.
- If the PR is a draft, or `mergeable` is false (conflicts), stop and report. Do not try to fix someone else's branch.

## 2. Review the diff

- Run the `code-review` skill on the PR (default effort `medium`; use what the user asks for). Do not pass `--comment` unless the user wants findings posted to GitHub.
- Also check the things this repo cares about:
  - The game is plain browser JS, no build step. Flag anything that adds a build step or a runtime dependency.
  - Simulation changes should come with a test in `tools/test.js` or an audit in `tools/events-audit.js`, `tools/econtest.js` or `tools/simtest.js`.
  - Balance-affecting changes: note whether `tools/baseline.json` needs updating (`npm run report` compares against it).
  - New or retired events: `npm run events-audit` should stay clean.
  - README or ROADMAP changes should match what the code does.

## 3. Verify

- Read CI results (`actions_list` / `get_check_run`). Required: both `simulation` and `browser` jobs green. If one failed, pull `get_job_logs` and say why. Never merge over red CI, and never skip or disable a test to get green.
- If CI hasn't run or is stale, check out the PR branch locally and run `node tools/test.js` (the browser test needs Playwright and is slower; run it only if CI can't).
- If the base branch moved and the PR is behind, offer `update_pull_request_branch`, then re-check CI.

## 4. Report, then ask

Give a short verdict: **ready**, **ready with nits**, or **blocked**, with:
- findings ranked by severity,
- CI status per job,
- anything unchecked.

If ready, ask the user to confirm the merge, naming the PR number and title. Default method is a **merge commit** (matches this repo's history); use squash or rebase only if the user asks.

## 5. Merge

Only after the user confirms:
- `merge_pull_request` with `merge_method: "merge"`.
- Report the resulting commit. Do not delete branches unless asked.
- If the merge fails (branch protection, new conflict), report the error as returned. Do not retry with a different method or force anything.

## Don'ts

- Don't approve or merge on the strength of the PR description alone; read the diff.
- Don't push to the PR branch unless the user asks and it is a branch you opened.
- Don't comment on GitHub unless asked; end any comment with the Claude Code footer.
