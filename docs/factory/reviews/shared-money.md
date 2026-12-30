# After-action review: shared-money

Written by the conveyor's `review-run` stage after the run's pull request was opened, from the run's own records only. Suggestions are not made until the owner approves them, each in its own pull request.

All six slices committed with no worker faults or blocked workers, but there were 9 stops, all in start-a-shared-trip and correct-shared-expenses, and correct-shared-expenses Step 4 took 8 attempts. Three thermos rounds then added Steps to undo-a-settlement. The change that would have helped most is letting a review fix add the files its blocking findings require, and checking size and duplication before the late reviews.

## The run in numbers

| Slice | Steps committed | Dispatches | Failed red | Failed gates | Faults | Blocked | Revisions | Corrections | Stops | No trailer |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| start-a-shared-trip | 5/5 | 33 | 0 | 4 | 0 | 0 | 1 | 1 | 3 | 2 |
| show-members-by-name | 4/4 | 24 | 1 | 0 | 0 | 0 | 0 | 1 | 0 | 1 |
| keep-trip-details-current | 4/4 | 19 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |
| correct-shared-expenses | 4/4 | 41 | 0 | 2 | 0 | 0 | 0 | 1 | 6 | 1 |
| record-several-payers | 2/2 | 19 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 1 |
| undo-a-settlement | 4/4 | 31 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |
| **all** | | 167 | 2 | 6 | 0 | 0 | 1 | 4 | 9 | 7 |

## Cost by station

| Station | Calls | Input tokens | Output tokens |
| --- | --- | --- | --- |
| tests | 26 | 22,645,028 | 425,908 |
| spec-write | 6 | 18,108,694 | 310,589 |
| feature-review | 18 | 17,067,576 | 292,332 |
| implement | 24 | 16,730,801 | 331,105 |
| risk-review | 38 | 16,099,553 | 313,613 |
| spec-revise | 13 | 12,222,626 | 146,401 |
| spec-verify | 6 | 8,356,858 | 142,263 |
| fix | 21 | 7,469,246 | 96,034 |
| spec-cold-read | 6 | 5,932,246 | 146,128 |
| story-write | 9 | 3,060,050 | 74,901 |

## Why the specs were revised

| Slice | Reasons |
| --- | --- |
| start-a-shared-trip | review: 1, blocked: 2 |
| show-members-by-name | review: 1, blocked: 1 |
| keep-trip-details-current | review: 1 |
| correct-shared-expenses | review: 1, blocked: 1 |
| record-several-payers | review: 1, blocked: 1 |
| undo-a-settlement | review: 1, thermos-fix: 2 |

## What went wrong

- **correct-shared-expenses Step 4 took 8 attempts and caused five of the slice's six stops: risk-review-failed, completion-fix-failed twice, feature-review-failed twice. The feature review failed three times before passing on round 4.** Cause: The fix notes show repeated size and duplication work: splitting hooks and components to stay near 60 lines, and merging rules written twice. The first review fix needed a new hook file and files outside Step 4's list, because the findings belonged to Tasks 2 and 3. Both failed gates are marked outside-manifest(1). The exact findings of each failed review round are not in these records. _Evidence: `docs/features/correct-shared-expenses/log.md: events 19:18:12 to 20:15:07; Step 4 attempts 8`, `docs/features/correct-shared-expenses/log.md: fix a2, a3, a4, a6 and a8 decisions and deviations`, `brief: correct-shared-expenses failed gates, step 4 outside-manifest(1) twice`_
- **On the second completion fix of correct-shared-expenses, the worker's packet said there was no hooks/ file, while the brief said hooks/useExpenseDraft.ts was now in Step 4's Files. The gate then failed and the run stopped again.** Cause: The packet's Step 4 notes were not updated when the file list changed. The records do not show that this mismatch caused the gate failure. _Evidence: `docs/features/correct-shared-expenses/log.md: fix a5 deviation 'The Step 4 notes in the packet say there is no hooks/ file'`, `docs/features/correct-shared-expenses/log.md: spec-revise 19:41:29, fix 5 19:42:53, gate fail and completion-fix-failed 19:43:28`_
- **correct-shared-expenses Step 1 failed risk review twice and stopped. A tests dispatch followed, and the next gate and review passed.** Cause: The first failure included a blocking finding that six assertions in four old specs were too loose. The fix worker also reported it could not tighten a weak JPY check in the Step's locked test file. The text of the second failure is not recorded. _Evidence: `docs/features/correct-shared-expenses/log.md: risk-review fail 17:45:01 and 17:51:47, stop 17:51:47, tests dispatch 17:53:30, commit 17:57:59`, `docs/features/correct-shared-expenses/log.md: Step 1 fix a2 deviations`_
- **start-a-shared-trip Step 4 failed risk review, then failed the gate on the fix, and stopped with task-failed-twice. It needed a spec revision and a fresh tests and implement cycle.** Cause: Not recorded. The log shows the failed review and gate but no findings or failing check. _Evidence: `docs/features/start-a-shared-trip/log.md: events 10:51:56 to 11:13:22`, `brief: spec revision reasons 'review, blocked:4, blocked'`_
- **start-a-shared-trip Step 5 failed its first gate, and the fix had to restore older tests' titles. The first attempt had also retitled tests that nobody had flagged, and several restored titles now describe behaviour that no longer exists.** Cause: The gate rejects a changed or added test title whose id the Step's Tests line does not name, while the Step also said E2E-09 should lose its [guard] marker. The two rules conflicted until the orchestrator ruled. _Evidence: `docs/features/start-a-shared-trip/log.md: gate fail 11:51:24; Step 5 fix a2 deviations`, `docs/features/start-a-shared-trip/log.md: fix a3 and a4 deviations on E2E-09`_
- **The review fix of start-a-shared-trip failed the gate twice, giving two completion-fix-failed stops before attempt 5 passed.** Cause: The review asked for one shared component, so the fix added components/TripScreenRows.tsx, which Step 5's Files did not list. Both failed gates are marked outside-manifest(1). The failing check's text is not recorded. _Evidence: `docs/features/start-a-shared-trip/log.md: events 12:10:48 to 12:57:33; fix a3 deviation on TripScreenRows.tsx`, `brief: start-a-shared-trip failed gates, step 5 outside-manifest(1) twice`_
- **The goal-level quality review failed twice. Its findings added Steps 3 and 4 to the last slice, each with a spec revision, and each then failed one feature review before passing.** Cause: Duplication and a structural fault had passed every slice review, in expense routes, date fields, test helpers and the participant route. Round 2 also found a wrong error message and two writes that could be in flight together. Round 1's coverage was partial: neither reviewer read the whole diff. _Evidence: `docs/requirements/shared-money-thermos.md: Round 1 Q0-Q4 and coverage note; Round 2 R2 (a)-(c)`, `docs/features/undo-a-settlement/log.md: spec-revise 23:13:49 and 00:05:40; feature-review fail 23:32:42 and 00:43:18`, `brief: undo-a-settlement spec revision reasons 'thermos-fix:Q0, thermos-fix:R2'`_
- **Feature reviews failed on the first round in show-members-by-name, keep-trip-details-current, record-several-payers and undo-a-settlement, after the Step gates had passed. The fixes included a participant-loading race and an unlocked currency and rate field during a save.** Cause: The Step-level checks and risk reviews did not catch them. keep-trip-details-current Step 4 also has no risk-review event before its commit, unlike Steps 1-3; the records do not say whether that was by design. _Evidence: `docs/features/show-members-by-name/log.md: feature-review fail 15:04:04; fix a2 decision on loadParticipants`, `docs/features/keep-trip-details-current/log.md: gate 16:49:23 and commit 16:49:23; feature-review fail 16:51:39; fix a2 deviation adding the in-flight test`, `docs/features/record-several-payers/log.md: feature-review fail 21:15:03`, `docs/features/undo-a-settlement/log.md: feature-review fail 22:29:48`_
- **The red check failed once each in show-members-by-name and undo-a-settlement, costing a second tests dispatch each.** Cause: In one, a new test already passed before the code existed. In the other, the tests did not typecheck. _Evidence: `brief: show-members-by-name failed red checks 'step 1: 1 passing'`, `brief: undo-a-settlement failed red checks 'step 1: tests do not typecheck: 1'`_
- **The undo-a-settlement completion summary is out of date. It says 'both Steps had a risk review' though the slice ended with four Steps, and it still lists Settle staying enabled during an undo, which the thermos record marks fixed.** Cause: The summary appears not to have been rewritten after the thermos-fix Steps; the records do not say why. _Evidence: `.run-logs/undo-a-settlement/completion.md: Verification and Follow-ups`, `docs/features/undo-a-settlement/log.md: Steps table with 4 Steps`, `docs/requirements/shared-money-thermos.md: R2 (c) fixed in a4ac05b, 85a362f`_
- **show-members-by-name Step 4 had about 45 minutes between the end of the tests dispatch and the red result, and about 10 minutes between implement and the gate result.** Cause: Not recorded: red and gate events carry no duration or detail. _Evidence: `docs/features/show-members-by-name/log.md: 13:54:02 tests done, 14:39:37 red pass, 14:51:13 implement done, 15:01:27 gate pass`_

## What went right

- The goal's story review and design review did their work before any code. The story review returned 6 blocking findings and three stories were rewritten; the design passed review first time. _Evidence: `docs/requirements/shared-money-events.jsonl: story-review fail 09:34:33, design-review pass 09:50:13`, `docs/features/correct-shared-expenses/log.md: story-write attempt 2`_
- The red check rejected a test that already passed and tests that did not typecheck, before any implement dispatch. _Evidence: `docs/features/show-members-by-name/log.md: red fail 13:14:35, pass 13:17:42`, `docs/features/undo-a-settlement/log.md: red fail 21:37:38, pass 21:44:04`_
- The risk review caught assertions in older specs that were too loose, and the fix made them stricter without changing titles. _Evidence: `docs/features/correct-shared-expenses/log.md: risk-review fail 17:45:01; Step 1 fix a2 deviation on (?![\d.])`_
- The thermos review caught real problems that every slice had passed: a permission check written twice, a misleading error on a removed person, and overlapping settle and undo writes. It passed on round 3. _Evidence: `docs/requirements/shared-money-thermos.md: Round 2 R2 (a)-(c), Round 3 pass`_
- Fix workers recorded what they left alone and why, instead of loosening locked tests or changing guard values. _Evidence: `docs/features/correct-shared-expenses/log.md: Step 1 fix a2 and Step 4 fix a4 deviations on locked tests and DESIGN-B7`, `docs/features/start-a-shared-trip/log.md: fix a3 deviation on E2E-09`_
- keep-trip-details-current ran all four Steps with no failed gate, stop or plan correction, and record-several-payers committed both Steps with no failed gate or stop. _Evidence: `brief: facts for keep-trip-details-current and record-several-payers`_
- The owner's pre-merge migration work is written down in the completion summaries and the acceptance record. _Evidence: `.run-logs/correct-shared-expenses/completion.md: Manual checks pending`, `docs/requirements/shared-money-acceptance.md: §7.1 and §7.2`_

## What could have been done better

- Step Files lists could have named the hook and component files the size rule would force, and lib/money.ts where the Contract put spreadUnits. A worker kept a hook inside a component because no hook file was listed. _Evidence: `docs/features/correct-shared-expenses/log.md: Step 1 deviation on spreadUnits; Step 4 fix a2 decision on useExpenseActions`_
- Steps that delete or rename exports could have listed the memory slices that name them. data.md and domain.md were left naming deleted functions. _Evidence: `docs/features/start-a-shared-trip/log.md: Step 5 implement a1 and fix a3, a4 deviations`_
- The spec could have decided up front what happens to older test titles whose behaviour the slice replaces, including E2E-09's [guard] marker. _Evidence: `docs/features/start-a-shared-trip/log.md: Step 5 fix a2 deviations`_
- Tests could have been written tighter and to what the screen shows. E2E-36 could not pass as written because Home rows show no location, and the yen checks would accept JPY 10000. _Evidence: `docs/features/start-a-shared-trip/log.md: Step 5 implement a1 deviation on E2E-36`, `docs/features/correct-shared-expenses/log.md: Step 1 fix a2 deviation`_
- The spec could have named the shared pieces from the start (expense write rules, date fields, the actorOf permission check, test helpers), which the thermos review later asked to be merged. _Evidence: `docs/requirements/shared-money-thermos.md: Q0-Q4 and R2 (a)`_

## Suggested factory improvements

- **On a review fix, add to the Step's allowed files every file a blocking finding names, and allow the new module a structural finding asks for. Rebuild the worker's packet from the same list.** (in `Conveyor review-fix and completion-fix path (manifest gate and packet builder)`). Answers: Completion-fix stops in start-a-shared-trip and correct-shared-expenses, and the stale packet note _Evidence: `docs/features/start-a-shared-trip/log.md: fix a3 deviation on TripScreenRows.tsx`, `docs/features/correct-shared-expenses/log.md: fix a4 and a5 deviations`, `docs/features/undo-a-settlement/log.md: Step 3 fix a2 deviation on the settlements route`_
- **Check function length in code at the Step gate, using a lint rule already available for changed files, with the same limit the reviewers apply.** (in `Step gate`). Answers: Repeated review rounds spent on 60-line limits _Evidence: `docs/features/correct-shared-expenses/log.md: fix a3 and a6 decisions`, `docs/features/undo-a-settlement/log.md: Step 4 deviation on functions over 60 lines`_
- **Have each slice's feature review look for duplication against code from earlier slices, and report every instance of a blocking rule in one round.** (in `Feature-review agent instructions`). Answers: Four feature-review rounds in correct-shared-expenses and the late thermos duplication findings _Evidence: `docs/features/correct-shared-expenses/log.md: feature reviews 19:29 to 20:15; fix a8 decisions`, `docs/requirements/shared-money-thermos.md: Q1-Q4, R2 (a)`_
- **Split the goal diff between thermos reviewers, or give them a file checklist, so every changed file is read in round 1, and have the conveyor record any files not covered.** (in `Thermos station dispatch`). Answers: Partial coverage in round 1 and a second failing round _Evidence: `docs/requirements/shared-money-thermos.md: 'neither reviewer read the whole diff'; Round 2 findings`_
- **Record on each failed gate, red and review event the failing check, the file and a one-line finding, and record gate and red durations. Render them in log.md.** (in `events.jsonl writer and `npm run factory -- log``). Answers: Unrecorded causes of the start-a-shared-trip Step 4 stop and other failures, and unexplained long gaps _Evidence: `docs/features/start-a-shared-trip/log.md: gate fail 10:57:39 and stop with no detail`, `docs/features/show-members-by-name/log.md: red 14:39:37 with duration '-'`_
- **When a blocking finding is in a locked test file, send it to the tests station rather than to a fix worker.** (in `Conveyor risk-review failure routing`). Answers: The correct-shared-expenses Step 1 stop, where the fix worker could not change the locked test _Evidence: `docs/features/correct-shared-expenses/log.md: Step 1 fix a2 deviation on the locked JPY checks; stop 17:51:47; tests dispatch 17:53:30`_
- **Rewrite completion.md after thermos-fix Steps, or have close fail when the summary is older than the last commit's Step.** (in ``npm run factory -- close` and the thermos-fix path`). Answers: Out-of-date undo-a-settlement completion summary _Evidence: `.run-logs/undo-a-settlement/completion.md`, `docs/requirements/shared-money-thermos.md: R2 (c)`_
- **Add a check that fails a Step when an export it removes is still named in memories/repo/slices, and count those slice files as allowed edits.** (in `Step gate`). Answers: Memory slices left naming deleted functions _Evidence: `docs/features/start-a-shared-trip/log.md: Step 5 deviations on data.md and domain.md`_
- **Fix the quoting of a grep pattern passed through the verify wrapper.** (in `Verify wrapper command`). Answers: A Verify run that found no tests in keep-trip-details-current Step 3 _Evidence: `docs/features/keep-trip-details-current/log.md: Step 3 implement a1 deviation`_
- **Run accept-review again after an accept-write fix, and record the acceptance and full-suite run result as a goal event.** (in `Conveyor acceptance stage`). Answers: Goal events show a failed accept-review and a rewrite, with no second review and no suite-run event _Evidence: `docs/requirements/shared-money-events.jsonl: accept-review fail 23:02:17, accept-write attempt 2 23:04:56, next event thermos-bugs 23:09:50`, `docs/requirements/shared-money-acceptance.md: E2E-ACC-22`_

