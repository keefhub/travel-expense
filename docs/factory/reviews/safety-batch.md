# After-action review: safety-batch

Written by the conveyor's `review-run` stage after the run's pull request was opened, from the run's own records only. Suggestions are not made until the owner approves them, each in its own pull request.

All six slices were built, the acceptance record has no open findings and thermos passed in round 3, but the run hit four stops and several failed reviews, and three stopped slices were recovered through `thermos-fix` steps that left one-line completion records. The change that would have helped most is a proper recovery path for review and completion-fix stops that records why the stop happened and keeps the slice's completion summary.

## The run in numbers

| Slice | Steps committed | Dispatches | Failed red | Failed gates | Faults | Blocked | Revisions | Corrections | Stops | No trailer |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| patched-framework-fresh-install | 2/2 | 15 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 2 |
| keep-trip-access | 5/5 | 28 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 1 |
| warn-before-affecting-friends | 4/4 | 28 | 0 | 2 | 0 | 1 | 0 | 0 | 2 | 1 |
| record-shared-money-once | 5/5 | 28 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 2 |
| safe-country-change | 4/4 | 23 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |
| reliable-expense-entry | 4/4 | 18 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |
| **all** | | 140 | 0 | 2 | 0 | 1 | 0 | 0 | 4 | 8 |

## Cost by station

| Station | Calls | Input tokens | Output tokens |
| --- | --- | --- | --- |
| tests | 22 | 12,117,107 | 205,273 |
| implement | 25 | 10,949,450 | 152,499 |
| spec-write | 6 | 9,872,436 | 196,574 |
| risk-review | 28 | 9,700,336 | 181,319 |
| feature-review | 17 | 8,777,786 | 199,147 |
| spec-revise | 13 | 8,431,613 | 92,202 |
| spec-verify | 6 | 3,659,438 | 103,197 |
| story-write | 9 | 2,462,264 | 56,409 |
| spec-cold-read | 6 | 2,423,358 | 89,244 |
| fix | 8 | 2,091,740 | 39,943 |

## Why the specs were revised

| Slice | Reasons |
| --- | --- |
| patched-framework-fresh-install | review: 1 |
| keep-trip-access | review: 1, thermos-fix: 1 |
| warn-before-affecting-friends | review: 1, thermos-fix: 1 |
| record-shared-money-once | review: 1, thermos-fix: 2 |
| safe-country-change | review: 1, thermos-fix: 2 |
| reliable-expense-entry | review: 1, thermos-fix: 1 |

## What went wrong

- **keep-trip-access stopped with feature-review-failed after its second feature review failed. It was recovered with a new Step 5 labelled thermos-fix Q1, whose feature review (the third) failed again before the fourth passed.** Cause: The text of the failed reviews is not recorded. The Step 4 fix notes show the first review's findings were about code from Steps 2 and 3, and the Step 5 fix notes show a later finding asked for a hook to be shared. _Evidence: `docs/features/keep-trip-access/log.md: events 02:55 feature-review 1 fail, 03:01 feature-review 2 fail and stop, 03:09 feature-review 3 fail, 03:14 pass`, `docs/features/keep-trip-access/log.md: Step 4 and Step 5 Decisions and deviations`, `docs/requirements/safety-batch-events.jsonl: 03:14:53 'Q1 step=5 sha=414cf06'`_
- **warn-before-affecting-friends stopped twice. The fix for the first feature review failed its gate (completion-fix-failed). In the recovery Step 4 the gate failed, the fix worker reported blocked (thermos-fix-refused), and Step 4 was run again from its tests.** Cause: Not recorded: neither failed gate's output nor the blocked worker's reason is in these records. The committed Step 4 found its thermos test file already in the working tree. _Evidence: `docs/features/warn-before-affecting-friends/log.md: 03:47 gate 3 fail and stop, 03:53 gate 4 fail, fix blocked and stop, 03:57 tests 4 again`, `docs/features/warn-before-affecting-friends/log.md: Step 4 deviation (implement a1)`_
- **record-shared-money-once stopped with risk-review-failed: the fix for the first feature review passed its gate but failed risk review. The work was recovered in a new Step 4, built from the earlier attempt's patch.** Cause: The risk reviewer's finding is not recorded. _Evidence: `docs/features/record-shared-money-once/log.md: 05:02 feature-review fail, 05:08 risk-review 2 fail and stop`, `docs/features/record-shared-money-once/log.md: Step 4 decision (implement a1) 'I started from the earlier attempt's patch'`_
- **The completion records of keep-trip-access, warn-before-affecting-friends and record-shared-money-once hold only 'The slice was re-verified after thermos fix ...'. They have no summary, verification result, manual checks or follow-ups. The completions of safe-country-change and reliable-expense-entry do not list the commits of their later fix steps.** Cause: The records show the three one-line files were left by a thermos-fix re-verification, and the other two summaries stop at the commits made before the fix steps. Why the conveyor writes them this way is not recorded. _Evidence: `.run-logs/keep-trip-access/completion.md`, `.run-logs/warn-before-affecting-friends/completion.md`, `.run-logs/record-shared-money-once/completion.md`, `.run-logs/safe-country-change/completion.md: lists steps 1 and 2 only; its log commits steps 3 and 4`, `.run-logs/reliable-expense-entry/completion.md: lists steps 1 to 3 only; its log commits step 4`_
- **The fixes labelled Q1, B1 and B2 were made during the slice builds, before the goal's thermos review ran, and the thermos record does not list them. What each found is not written there.** Cause: `thermos-fix` was the mechanism used after the feature-review, completion-fix and risk-review stops, so ordinary build recoveries carry thermos ids. _Evidence: `docs/requirements/safety-batch-events.jsonl: Q1 03:14, B1 04:09, B2 05:21; first thermos-bugs dispatch at 06:25`, `docs/requirements/safety-batch-thermos.md: Round 1 starts at B3, Q3, Q4`_
- **Three locked end-to-end tests could not pass as written, and implement workers edited them: a link name that also matched the bottom bar and saved a solo expense, a list locator that counted the navigation items, and a fixture that read the wrong reply shape.** Cause: Errors in the tests as the tests station wrote them. The red checks passed for those Steps. _Evidence: `docs/features/keep-trip-access/log.md: Step 2 and Step 3 deviations (implement a1); red 2 and red 3 pass`, `docs/features/warn-before-affecting-friends/log.md: Step 2 deviation (implement a1) on friendMei; red 2 pass`_
- **The first feature review of patched-framework-fresh-install failed on two blocking findings, an unwanted `fastq` change in package-lock.json and an over-long test body, after Step 2 had passed its gate and risk review.** Cause: The records do not say why the lock entry moved; npm alone produced the lock file changes. The per-Step gate and risk review did not catch either finding. _Evidence: `docs/features/patched-framework-fresh-install/log.md: 02:04 risk-review 2 pass, 02:06 feature-review fail, Step 2 decisions`, `.run-logs/patched-framework-fresh-install/completion.md: 'I fixed both blocking findings'`_
- **The AGENTS.md block that Next.js 16.5 rewrote was left out of Step 2's commit and had to be committed outside the conveyor.** Cause: The Step Notes said to commit it if rewritten, but the file was not in the slice's diff. The fix worker reported it was still uncommitted. _Evidence: `docs/features/patched-framework-fresh-install/log.md: Step 2 deviation (fix a2)`, `.run-logs/patched-framework-fresh-install/completion.md: AGENTS.md conformance follow-up`, `review-run-input.md: commit bfe1d79 with no Factory-Run trailer`_
- **safe-country-change passed its spec checks and first feature review while a narrowed decision (D16) broke a hard constraint: a stale first-run form could replace a trip and keep rates of another currency. After that fix, a second thermos round found the 'already set up in another tab' state had no way out short of reloading.** Cause: B3: the spec narrowed the constraint, and the orchestrator caught it from the list of narrowed decisions. B4: the Step 3 risk and feature reviews passed it; why they missed it is not recorded. _Evidence: `docs/requirements/safety-batch-thermos.md: B3 (fixed 94d482c), B4 (fixed 900f65e)`, `docs/features/safe-country-change/log.md: spec-verify, spec-cold-read and feature-review 1 pass; feature-review 2 pass after Step 3`_
- **Duplicated logic and repeated test helpers got through the per-slice reviews and were found only at goal level. They cost three fix Steps across thermos rounds (Q3, Q4, then W1, which was waived).** Cause: A lock-after-refusal rule was written in two screens and a second double-tap guard sat in JoinTrip. The new specs each carry their own setup helpers, as older specs do. _Evidence: `docs/requirements/safety-batch-thermos.md: Q3, Q4, W1`, `docs/requirements/safety-batch-events.jsonl: thermos-quality attempts 1 and 2 fail`_
- **The repo's sensitive-file check had gaps: a renamed migration passed it, and new sensitive files were not listed. The listing gap came up again in round 2 for lib/sharedExpenses.ts.** Cause: `.claude/check-task.local.sh` relies on a list of files that was not updated as the goal added sensitive ones. _Evidence: `docs/requirements/safety-batch-thermos.md: Round 1 and Round 2 notes on .claude/check-task.local.sh, fixed by the orchestrator`_
- **First-pass spec checks failed on four of the six slices, each followed by one spec revision.** Cause: The findings are not recorded. _Evidence: `docs/features/keep-trip-access/log.md: spec-verify and spec-cold-read fail`, `docs/features/warn-before-affecting-friends/log.md: spec-cold-read fail`, `docs/features/record-shared-money-once/log.md: spec-verify fail`, `docs/features/reliable-expense-entry/log.md: spec-verify and spec-cold-read fail`_

## What went right

- Feature review caught defects the Step gates had passed, including a late link regeneration that broke Invariant 1 and a share reply applied to a replaced trip. Both fixes added tests. _Evidence: `docs/features/warn-before-affecting-friends/log.md: Step 3 decisions (fix a2) and Step 4 deviations (fix a2)`, `docs/features/patched-framework-fresh-install/log.md: feature-review 1 fail, then pass`_
- The stops held: after each failed review or gate, nothing was committed until a later gate and review passed. _Evidence: `docs/features/keep-trip-access/log.md: stop at 03:01`, `docs/features/warn-before-affecting-friends/log.md: stops at 03:47 and 03:53, commit at 04:02`, `docs/features/record-shared-money-once/log.md: stop at 05:08, commit at 05:19`_
- The goal-level thermos review found real problems the slices had passed: a broken hard constraint, a dead-end failure state and duplicated guards. The third round passed. _Evidence: `docs/requirements/safety-batch-thermos.md: B3, B4, Q3, Q4; 'Result: pass'`_
- Raising narrowed decisions for the goal review is worth keeping: it is how B3 was found. _Evidence: `docs/requirements/safety-batch-thermos.md: B3 'raised by the orchestrator from the list of narrowed decisions'`_
- Story review and acceptance review each sent work back before it was built on, and both second attempts went through. The acceptance record maps every §5 and §6 line to a test, with no test fixes and no open findings. _Evidence: `docs/requirements/safety-batch-events.jsonl: story-review fail 'FINDINGS 2 blocking', accept-review fail 'FINDINGS 1', accept-write attempt 2`, `docs/requirements/safety-batch-acceptance.md`_
- safe-country-change and reliable-expense-entry built every Step on the first attempt, with no worker faults or stops. _Evidence: `docs/features/safe-country-change/log.md: Steps table`, `docs/features/reliable-expense-entry/log.md: Steps table`_

## What could have been done better

- Decide in the spec that a stale first-run form must not replace a trip, rather than narrowing it (D16) and reopening the slice after its feature review had passed. _Evidence: `docs/requirements/safety-batch-thermos.md: B3`, `docs/features/safe-country-change/log.md: spec-revise 2 and Step 3 after review-pass`_
- Name the shared guard and the shared lock-after-refusal hook in the design, so the slices reuse them instead of writing second copies. _Evidence: `docs/requirements/safety-batch-thermos.md: Q3, Q4`_
- Start the goal with a shared e2e helper file for seeding and API calls. This would have avoided W1 and its waiver. _Evidence: `docs/requirements/safety-batch-thermos.md: W1 'A shared helper file is a good follow-up'`_
- Write tests with exact accessible names, locators scoped to the main region, and fixtures checked against the route's real reply shape. _Evidence: `docs/features/keep-trip-access/log.md: Step 2 and Step 3 deviations`, `docs/features/warn-before-affecting-friends/log.md: Step 2 deviation`_
- Do not say a function body is unchanged in a recovery Step when an open review finding requires changing it (regenerateShareLink). _Evidence: `docs/features/warn-before-affecting-friends/log.md: Step 4 deviation (fix a2)`_
- Give each defect fixed after a review its own test. The stale read after 'balance-changed' was fixed without one. _Evidence: `docs/features/record-shared-money-once/log.md: Step 3 deviation (fix a2) 'No new test covers the stale read'`_
- Record the flaky older test in e2e/016 as a follow-up or fix it. It failed once, passed on rerun, and appears only in a Step deviation. _Evidence: `docs/features/keep-trip-access/log.md: Step 1 deviation (implement a1)`_

## Suggested factory improvements

- **Give the conveyor its own recovery command for feature-review, risk-review and completion-fix stops. It should use its own reason label and keep the finding that caused the stop, instead of reusing `thermos-fix`.** (in `Conveyor: stop recovery and the `thermos-fix` command`). Answers: Q1, B1 and B2 recorded as thermos fixes that the thermos record does not contain; the four stops _Evidence: `docs/requirements/safety-batch-events.jsonl: Q1, B1, B2 before the first thermos dispatch`, `docs/requirements/safety-batch-thermos.md`_
- **On re-verification, append to completion.md and keep the earlier summary and follow-ups. Regenerate the commit list and verification result so later fix Steps are included, and fail if the Summary or Follow-ups sections would be lost.** (in `Conveyor: completion / re-verify after a fix Step`). Answers: One-line and stale completion records _Evidence: `.run-logs/keep-trip-access/completion.md`, `.run-logs/warn-before-affecting-friends/completion.md`, `.run-logs/record-shared-money-once/completion.md`, `.run-logs/safe-country-change/completion.md`_
- **Put the reason on every failed gate, failed review and blocked-worker event (the failing command and output tail, or the finding titles), and render it in log.md.** (in `Conveyor: events.jsonl `detail` and the `log` renderer`). Answers: Causes of the stops and failed spec checks are not recorded _Evidence: `docs/features/warn-before-affecting-friends/log.md: gate fail and blocked rows carry no reason`, `docs/features/record-shared-money-once/log.md: risk-review fail carries no reason`, `docs/requirements/safety-batch-events.jsonl: thermos-quality 'detail' is cut off mid-sentence`_
- **After a Step commit, have the conveyor list tracked files still modified in the tree and stop or require them to be staged.** (in `Conveyor: commit command`). Answers: AGENTS.md left uncommitted and committed outside the conveyor _Evidence: `docs/features/patched-framework-fresh-install/log.md: Step 2 deviation (fix a2)`, `review-run-input.md: bfe1d79`_
- **Check the test-body line limit in the per-Step gate, for example with ESLint's built-in `max-lines-per-function` on e2e files (applied to changed tests).** (in `Per-Step gate check / ESLint config`). Answers: Feature review failing on an over-long test body after the Step gate passed _Evidence: `docs/features/patched-framework-fresh-install/log.md: Step 2 decision (fix a2) on the 60-line limit`_
- **Have spec-verify list each decision that narrows a hard constraint or invariant of the intent and fail it unless the owner or orchestrator has accepted it.** (in `spec-verify station instructions`). Answers: D16 passing the spec checks and becoming blocker B3 _Evidence: `docs/requirements/safety-batch-thermos.md: B3`_
- **Tell the tests station to use exact or region-scoped locators, to check fixtures against the route's reply shape, and to put shared seeding and API helpers in one e2e helper file.** (in `tests station instructions`). Answers: Three locked tests that could not pass as written; repeated helpers (W1) _Evidence: `docs/features/keep-trip-access/log.md: Step 2 and Step 3 deviations`, `docs/features/warn-before-affecting-friends/log.md: Step 2 deviation`, `docs/requirements/safety-batch-thermos.md: W1`_
- **Make the sensitive-file check match by path pattern (the whole of lib/, app/api/ and prisma/migrations/, including renames) rather than a list of named files.** (in `.claude/check-task.local.sh`). Answers: Renamed migration passing the check and new sensitive files not listed _Evidence: `docs/requirements/safety-batch-thermos.md: Round 1 and Round 2 notes`_

