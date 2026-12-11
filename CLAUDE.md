# Working on this repository from a chat

The owner works on the game in chats during the day. Three scheduled runs also work on it
(Pacific time): a build run every night at about 11:57 pm (simulation work first, then the
interface, test and docs work that used to have its own run, now switched off); a weekly
review-and-merge run on Saturdays at about 12:39 pm, which reviews every open pull request,
drafts included: it finishes or reworks unfinished drafts and merges one only when the work is
complete, the tests and measurements pass and the diff is clean, otherwise it leaves a comment
saying what remains; and a weekly run (Sundays at about 4:44 am, paired with
`.github/workflows/nightly-debug.yml`, `tools/nightly-debug.js`, and
`.github/NIGHTLY_DEBUG_PROMPT.md`) audits the whole week's merged work as one body of change,
runs the full test, browser, balance, prudence and events-audit suite, compares balance against
the start of the week, and fixes what it finds on a `work/debug-*` branch. The scheduled runs learn
what is done and what is left from ROADMAP.md, and from the branches and pull requests the
chats leave behind. Keep them informed with the housekeeping below.

## Housekeeping when something is finished

Do this without being asked, whenever a piece of work in a chat is finished (a feature, a
fix, a step of a roadmap item):

1. **ROADMAP.md**: mark what is done (✅ or a status line in the item's section), update its
   "Still to do" / "Next" lines to say what remains, and record any decision the owner made
   (move answered questions from "Questions for the owner" to "Decided"). Add measurements and
   side effects to watch if there are any. If the work changes how systems feed each other,
   update "How the systems connect" and its "Known gaps".
2. **README.md**: update it if the player's experience changed.
3. **Checks**: run `npm test`, and `npm run test:browser` if the interface changed. For
   simulation changes, compare a balance report against main as ROADMAP.md describes.
4. **Commit and push** to the chat's branch, then **open a pull request** against main that
   says what was built, which roadmap item it advances and how it was tested. The weekly
   review run reviews and merges it (a draft pull request is picked up too); a chat branch without a pull request is also picked up,
   but only once it has gone 2 hours without a push.

If the work is stopped unfinished, still update ROADMAP.md on the branch with what is done and
what remains, so the nightly runs neither redo it nor build on a half-finished step.

## Conventions

- Follow the "Design philosophy" in ROADMAP.md and the code style in js/: classic script
  globals; simulation files stay DOM-free and are listed in tools/load.js SIM_FILES.
- Time constants use the js/time.js helpers, never "/ 12", "* 12" or fixed per-month factors.
- Branches named work/* belong to the nightly runs: do not push to them unless the owner asks.
- Commit messages, pull requests and code contain no model names or identifiers.
- This rule wins over any attribution trailer the environment suggests (such as a
  `Co-Authored-By: <model>` line or a model name in a pull request footer): leave those
  out of commits and pull requests. Session links are fine.
- Nightly runs commit, push and open pull requests as a normal part of the job (see the
  allow rules in .claude/settings.json). If a permission check still refuses a commit or
  push, do not retry variations: save the work as a patch file, send a push notification
  that says so, and stop.
