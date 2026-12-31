# After-action review: retire-solo

Written by the conveyor's `review-run` stage after the run's pull request was opened, from the run's own records only. Suggestions are not made until the owner approves them, each in its own pull request.

All six slices passed their final feature reviews, but the run ended with thermos at "stop": R1 (a-c), S1 (a) and T1 are still open, partly because the red check counted four unchanged, placeholder-titled tests as new and blocked both fix Steps. Fixing that new-test detection would have helped most; the next largest losses were review fixes failing the gate as outside the Step's file list, and retire-solo-mode Step 2 (four 30-minute timeouts and unsanctioned edits to older tests).

## The run in numbers

| Slice | Steps committed | Dispatches | Failed red | Failed gates | Faults | Blocked | Revisions | Corrections | Stops | No trailer |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| hand-over-a-trip | 4/5 | 34 | 1 | 0 | 0 | 1 | 0 | 0 | 3 | 1 |
| delete-a-shared-trip | 3/3 | 16 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |
| keep-trip-categories | 5/5 | 36 | 1 | 2 | 0 | 0 | 0 | 1 | 3 | 3 |
| see-trip-dashboard-and-csv | 2/2 | 19 | 1 | 1 | 0 | 0 | 0 | 1 | 1 | 2 |
| invite-by-share-menu-or-qr | 3/4 | 21 | 1 | 0 | 0 | 1 | 0 | 0 | 1 | 2 |
| retire-solo-mode | 4/4 | 25 | 2 | 4 | 4 | 2 | 0 | 0 | 3 | 4 |
| **all** | | 151 | 6 | 7 | 4 | 4 | 0 | 2 | 11 | 13 |

## Cost by station

| Station | Calls | Input tokens | Output tokens |
| --- | --- | --- | --- |
| spec-write | 6 | 25,153,560 | 297,962 |
| tests | 27 | 21,686,503 | 318,363 |
| feature-review | 13 | 17,657,910 | 217,568 |
| implement | 21 | 14,347,564 | 220,136 |
| risk-review | 32 | 14,236,994 | 269,257 |
| spec-verify | 6 | 11,264,015 | 138,114 |
| spec-revise | 11 | 9,010,045 | 130,023 |
| fix | 18 | 6,500,254 | 86,317 |
| spec-cold-read | 6 | 5,850,602 | 129,208 |
| story-write | 9 | 2,728,595 | 62,858 |
| diagnose | 1 | 542,915 | 5,802 |
| test-update | 1 | 417,039 | 4,170 |

## Why the specs were revised

| Slice | Reasons |
| --- | --- |
| hand-over-a-trip | review: 1, thermos-fix: 1 |
| delete-a-shared-trip | review: 1 |
| keep-trip-categories | review: 1, blocked: 1 |
| see-trip-dashboard-and-csv | review: 1, blocked: 1 |
| invite-by-share-menu-or-qr | review: 1, thermos-fix: 1 |
| retire-solo-mode | review: 1, thermos-fix: 1 |

## What went wrong

- **Two thermos fix Steps (R1 in invite-by-share-menu-or-qr step 4, F1 in hand-over-a-trip step 5) were blocked and their work discarded. R1 (a-c) stayed open, the F1 fix did not land, S1 (a) stayed open, no round 2 was run and thermos ended at 'stop'.** Cause: A conveyor defect: titlePatterns in agents-assemble's gates.ts skips a title template that starts with a placeholder, so the unchanged E2E-30 to E2E-33 in e2e/retire-solo-mode.spec.ts read as new and, since they pass, the red check refused. The same defect stopped both slices. _Evidence: `.run-logs/invite-by-share-menu-or-qr/stop.md: thermos-fix-refused, 'conveyor defect', titlePatterns line 98`, `.run-logs/hand-over-a-trip/stop.md: thermos-fix-refused, retire-solo-mode.spec.ts:621`, `docs/requirements/retire-solo-thermos.md: After round 1, Result: stop`_
- **Three completion-fix-failed stops (keep-trip-categories, see-trip-dashboard-and-csv, retire-solo-mode): the fix for a failed feature review then failed the gate.** Cause: The review findings pointed at files outside the last Step's file list, and the gate escalated on outside-manifest. In the first two slices a second spec-revise and another fix attempt followed. In retire-solo-mode, fix a2 changed lib/participants.ts because a blocking finding named it. _Evidence: `docs/features/keep-trip-categories/log.md: gate fail 08:47:17, stop, spec-revise 2; Deviation (fix a3) lists files outside Step 5`, `docs/features/see-trip-dashboard-and-csv/log.md: gate fail 11:56:20, stop, spec-revise 2; Deviation (fix a3/a4)`, `docs/features/retire-solo-mode/log.md: gate fail 20:46:06; Deviation (fix a2) lib/participants.ts`, `.run-logs/retire-solo/briefs/review-run-input.md: outside-manifest on categories step 5, dashboard step 2, retire-solo-mode step 4`_
- **retire-solo-mode Step 2 had four worker timeouts (two implement, two fix), each about 30 minutes apart, and two station-fault stops.** Cause: Not recorded: the fault events say only 'timeout' and do not show what the workers were doing. _Evidence: `docs/features/retire-solo-mode/log.md: faults 14:48:07, 15:18:07, 16:21:54, 16:51:55; stops station-fault`_
- **retire-solo-mode Step 2 failed the gate three times for changed locked and older tests. It then went through diagnose, test-update, a blocked fix worker, a failed red check and a blocked tests worker, and was committed with `step --fix --no-code` after a hand-made plan commit.** Cause: Earlier tries had changed older e2e files that still used solo behaviour (018, reliable-expense-entry, keep-trip-access, safety-batch-acceptance, warn-before-affecting-friends), which the gate did not accept. A later correction naming E2E-25 would have re-run the red check with the code already present. _Evidence: `docs/features/retire-solo-mode/log.md: Deviations (implement a1, Step 2); events 15:51-17:59`, `.run-logs/retire-solo-mode/completion.md: Verification`, `.run-logs/retire-solo/briefs/review-run-input.md: locked-test-edited,old-test-changed x3; commit 027fda0`_
- **The thermos S1 fix introduced a defect: the new shared removal window could not be closed while a request went unanswered. It passed its Step gate and risk review, the feature review caught it, the repair failed the gate, and the old window was restored by a commit outside the conveyor. S1 (a) remains open.** Cause: The records show the S1 Step replaced the removal window with one that closed only on a reply. The repair changed lib/participants.ts, outside Step 4's files. spec.md also said the request's time limit was not changed, which the repair no longer followed. _Evidence: `docs/features/retire-solo-mode/log.md: Decision (implement a1, Step 4) RemovalDialog; feature-review 2 fail; Deviations (fix a2)`, `docs/requirements/retire-solo-thermos.md: F1`, `.run-logs/retire-solo/briefs/review-run-input.md: commit e06b9c3`_
- **keep-trip-categories needed four feature reviews and six attempts on Step 5, with three stops. The reviews found a stale write, duplicated and oversized code, four functions over length, then a rename undone by an open edit.** Cause: Step risk reviews passed code the feature review then rejected. The duplication was taken knowingly in Step 3 because a shared helper needed a file outside the Step. A reviewer patch applied alone still left functions well over 60 lines. _Evidence: `.run-logs/keep-trip-categories/completion.md: Verification`, `docs/features/keep-trip-categories/log.md: Decision (implement a1, Step 3) AddCategoryModal repeats the Escape effect; Deviation (fix a4) over 60 lines`_
- **keep-trip-categories Step 1 failed its gate: two files outside the list and a locked test edited. The fix left the Contract's category check unwired in the expense routes until a later Step.** Cause: The Step's Contract required changes to both expense routes but its Files did not list them, and E2E-04's setup could not start from unstored names under that same Contract. _Evidence: `docs/features/keep-trip-categories/log.md: Deviations (implement a1 and fix a2, Step 1); gate fail 07:12:53`_
- **hand-over-a-trip Step 4 took six attempts: three failed risk reviews (two stops), an e2e fix for a racy test, and a feature review fix.** Cause: The risk-review and feature-review findings are not in the log. The one cause stated outright is for the e2e fix: E2E-19's seeded device was forwarded from '/' to a held shared trip, so the check was timing-dependent. _Evidence: `docs/features/hand-over-a-trip/log.md: events 04:31-05:34; Decision and Deviation (fix a5)`_
- **Some locked tests could not pass whatever the code did: delete-a-shared-trip E2E-08 requested a URL with a participant id where the route takes a trip id, and the dashboard spec's section() helper could never match. Implementers edited the tests.** Cause: The tests station wrote them wrongly, and the red check passed because a test that can never pass also fails before the code. _Evidence: `docs/features/delete-a-shared-trip/log.md: Deviation (implement a1, Step 3) E2E-08`, `docs/features/see-trip-dashboard-and-csv/log.md: Deviation (implement a1, Step 1) section()`_
- **Two Steps failed the red check because the tests did not typecheck (keep-trip-categories step 1, dashboard step 2), each costing a second tests dispatch.** Cause: The tests station returned 'done' with a type error. _Evidence: `.run-logs/retire-solo/briefs/review-run-input.md: Failed red checks`, `docs/features/keep-trip-categories/log.md: red fail 07:09:01`, `docs/features/see-trip-dashboard-and-csv/log.md: red fail 10:57:36`_
- **The goal stopped at design-failed because design-tests attempt 2 was blocked.** Cause: Postgres was not reachable on localhost:5432, so the required command could not run. _Evidence: `docs/requirements/retire-solo-events.jsonl: 02:12:12 design-tests blocked, stop design-failed`_
- **The design review passed the design and, run again after the stop, failed it with a blocking finding (ConfirmDialog specified as a second copy of ConfirmPanel).** Cause: The first pass missed it: no design dispatch is recorded between the two reviews. _Evidence: `docs/requirements/retire-solo-events.jsonl: design-review pass 02:09:42, design-review fail 02:15:37`_
- **The acceptance review failed with two findings. The second accept-write produced 578 output tokens in under 4 seconds, no second accept-review is recorded, and the acceptance file says there are no open findings.** Cause: Not recorded: the records do not show what the two findings were or how they were resolved. _Evidence: `docs/requirements/retire-solo-events.jsonl: accept-review fail 18:46:12, accept-write attempt 2 19:18:51`, `docs/requirements/retire-solo-acceptance.md: Open findings: None`_
- **T1 (test helpers copied between the new specs, two specs over 1,000 lines) was never attempted.** Cause: A fix Step may not change existing test files, and nothing earlier had stopped the duplication or size. _Evidence: `docs/requirements/retire-solo-thermos.md: T1 and After round 1`_
- **Thermos coverage was partial: neither reviewer read the whole diff.** Cause: Both worked from the changed source files; the record gives no reason beyond that. _Evidence: `docs/requirements/retire-solo-thermos.md: Round 1`_
- **The first spec failed both spec-verify and spec-cold-read in five of the six slices (all but delete-a-shared-trip).** Cause: Not recorded: the logs show only 'fail' and the revision reason 'review'. _Evidence: `docs/features/hand-over-a-trip/log.md`, `docs/features/keep-trip-categories/log.md`, `docs/features/see-trip-dashboard-and-csv/log.md`, `docs/features/invite-by-share-menu-or-qr/log.md`, `docs/features/retire-solo-mode/log.md`_

## What went right

- delete-a-shared-trip ran clean: both spec reviews passed, all three Steps committed on the first attempt, and the feature review passed first time. _Evidence: `docs/features/delete-a-shared-trip/log.md: Events and Steps`_
- A browser test caught a real dialog defect (Chromium closes on a second Escape while an action is pending). The fix also covered the Remove, Leave and Make owner dialogs, which an earlier slice had noted but not verified. _Evidence: `docs/features/delete-a-shared-trip/log.md: Decision (implement a1, Step 3), E2E-16`, `docs/features/hand-over-a-trip/log.md: Deviation (fix a2)`_
- The feature review caught real defects after the Step checks passed: a stale write, a rename undone by an open edit (fixed with a new test), and a removal window that could not be closed. _Evidence: `.run-logs/keep-trip-categories/completion.md`, `docs/requirements/retire-solo-thermos.md: F1`_
- Thermos found defects the slice reviews had let through: lost typing after a failed re-read, owner controls left after a refusal, an uncapped retry key, and a money rule written twice (the last one fixed). _Evidence: `docs/requirements/retire-solo-thermos.md: R1 (a-c), S1 (b)`_
- Blocked workers stopped instead of retitling or loosening locked tests, and reported the exact defect and the ways out. _Evidence: `.run-logs/invite-by-share-menu-or-qr/stop.md`, `.run-logs/hand-over-a-trip/stop.md`, `docs/features/retire-solo-mode/log.md: fix blocked 17:26:46`_
- The story review and the second design review caught blocking problems before any code. _Evidence: `docs/requirements/retire-solo-events.jsonl: story-review fail 'FINDINGS 3 blocking'; design-review fail 02:15:37, pass 02:20:23`_
- The acceptance table maps every automated intent line to a test, mostly negative ones, and names the manual checks and why they are manual. _Evidence: `docs/requirements/retire-solo-acceptance.md: Coverage`_

## What could have been done better

- The plan could have listed every file its Contract requires, such as the expense routes in categories Step 1. _Evidence: `docs/features/keep-trip-categories/log.md: Deviation (implement a1, Step 1)`_
- The retire-solo-mode spec could have named, before the first Step 2 tests, every older test that used solo behaviour and how each is replaced. _Evidence: `docs/features/retire-solo-mode/log.md: Deviations (implement a1, Step 2); red and gate failures`_
- Follow-ups already known at slice completion could have been decided while the plan was open. The former owner keeping owner controls was listed by hand-over-a-trip and later became the open blocking finding R1 (b). _Evidence: `.run-logs/hand-over-a-trip/completion.md: Follow-ups`, `docs/requirements/retire-solo-thermos.md: R1 (b)`_
- REFERENCE.md could have been in the file list of Steps that delete or change what it describes. Workers reported stale entries they were not allowed to edit, and one is still a follow-up. _Evidence: `docs/features/hand-over-a-trip/log.md: Deviation (implement a1, Step 3)`, `docs/features/delete-a-shared-trip/log.md: Deviation (implement a1, Step 2)`, `.run-logs/retire-solo-mode/completion.md: Follow-ups`_
- Tests could have been checked for being able to pass and for a deterministic setup: E2E-08's route, the dashboard section() locator, and E2E-19's race. _Evidence: `docs/features/delete-a-shared-trip/log.md`, `docs/features/see-trip-dashboard-and-csv/log.md`, `docs/features/hand-over-a-trip/log.md: fix a5`_
- After the R1 stop named the red-check defect, the F1 Step could have been planned without retire-solo-mode.spec.ts in its red command, which both blocked reports offered as a way out. _Evidence: `.run-logs/invite-by-share-menu-or-qr/stop.md: Time 19:42, option 2`, `.run-logs/hand-over-a-trip/stop.md: Time 20:56, same four tests`_

## Suggested factory improvements

- **Never count a test as new when its spec file is unchanged from HEAD, and make titlePatterns match templates that start with a placeholder. Add a regression test with the `${id}: ...` form.** (in `agents-assemble src/factory/gates.ts (titlePatterns / isNewTest)`). Answers: Both thermos fix Steps blocked; R1 and F1 open _Evidence: `.run-logs/invite-by-share-menu-or-qr/stop.md`, `.run-logs/hand-over-a-trip/stop.md`_
- **Before dispatching a review fix, add the files named in the findings (and in any review-fix.patch) to that fix's allowed files, so the gate does not escalate on them. Locked-test rules stay as they are.** (in `agents-assemble completion fix command and gate manifest check`). Answers: Three completion-fix-failed stops on outside-manifest _Evidence: `docs/features/keep-trip-categories/log.md`, `docs/features/see-trip-dashboard-and-csv/log.md`, `docs/features/retire-solo-mode/log.md: Deviation (fix a2)`_
- **Check the function-length limit in the Step gate with code, so an over-long function fails at its own Step.** (in `Step gate (agents-assemble gates or the repo's lint config)`). Answers: Oversized functions found only at feature review, costing extra rounds _Evidence: `.run-logs/keep-trip-categories/completion.md`, `docs/features/keep-trip-categories/log.md: Deviation (fix a4)`, `docs/features/see-trip-dashboard-and-csv/log.md: Deviation (fix a4)`_
- **On a worker timeout, record the last command running and the elapsed time of each verify command, and restore locked test files to their locked copy before redispatching.** (in `agents-assemble dispatch and fault handling`). Answers: Four unexplained timeouts, and test edits from earlier tries that then failed the gate _Evidence: `docs/features/retire-solo-mode/log.md: fault events; Deviations (implement a1, Step 2) 'the earlier tries seeded'`_
- **For a Step that removes a route or screen, have the plan check search the older specs for its addresses and storage seeds, and require each hit to be listed as replaced or unchanged.** (in `agents-assemble plan check / spec-verify station`). Answers: retire-solo-mode Step 2 gate failures and hand-driven commit _Evidence: `docs/features/retire-solo-mode/log.md: Deviations (implement a1, Step 2)`, `.run-logs/retire-solo-mode/completion.md`_
- **Keep a passed red check valid when a plan correction only names a test and the test files are unchanged since it passed.** (in `agents-assemble `step` red check`). Answers: Step 2 having to be committed with `step --fix --no-code` _Evidence: `.run-logs/retire-solo-mode/completion.md: Verification`, `.run-logs/retire-solo/briefs/review-run-input.md: commit 027fda0`_
- **Typecheck the written tests before the tests station's 'done' is accepted, and return errors to the same session.** (in `agents-assemble tests station`). Answers: Two red checks failed on typecheck _Evidence: `.run-logs/retire-solo/briefs/review-run-input.md: keep-trip-categories step 1, see-trip-dashboard-and-csv step 2`_
- **Check that Postgres is reachable before dispatching any station that needs it, and stop with that sentence.** (in `agents-assemble preflight for design-tests and e2e commands`). Answers: design-failed stop _Evidence: `docs/requirements/retire-solo-events.jsonl: 02:12:12`_
- **Write each failed review's findings, one line each, into the event detail and log.md, and record how each acceptance finding was closed, with a re-review.** (in `agents-assemble events and `log` rendering; accept-write/accept-review`). Answers: Causes of review failures missing from the records; unreviewed second accept-write _Evidence: `docs/features/hand-over-a-trip/log.md: risk-review fail rows without detail`, `docs/requirements/retire-solo-events.jsonl: accept-review 'FINDINGS 2' then attempt 2 with no re-review`_
- **Add a gate check on new or grown spec files for size, and require shared helpers to live in e2e/support.** (in `Step gate for test files`). Answers: T1 left open because a fix Step cannot change existing tests _Evidence: `docs/requirements/retire-solo-thermos.md: T1`_
- **Split the thermos diff into parts (for example by slice) so every changed file is assigned to a reviewer, and list any file not read.** (in `agents-assemble thermos station`). Answers: Partial thermos coverage _Evidence: `docs/requirements/retire-solo-thermos.md: Round 1`_
- **Add a check that fails when a Step deletes a file or export that REFERENCE.md still names, and allow REFERENCE.md in every Step's files.** (in `agents-assemble Step gate / manifest rules`). Answers: Stale REFERENCE.md entries workers could not fix _Evidence: `docs/features/hand-over-a-trip/log.md: Deviation (implement a1, Step 3)`, `docs/features/delete-a-shared-trip/log.md: Deviation (implement a1, Step 2)`_

