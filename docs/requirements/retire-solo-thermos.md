# Thermos review: retire-solo

## Round 1

Reports: `.run-logs/retire-solo/reports/thermos-bugs-goal-a1.json` (PASS) and `thermos-quality-goal-a1.json` (FAIL).
Coverage was partial: neither reviewer read the whole diff; both worked from the changed source files.

| Id | Class | Finding | Reason | Outcome |
| -- | ----- | ------- | ------ | ------- |
| R1 (a) | blocking | After a changed-category refusal, a failed re-read unmounts the expense form and loses what was typed | A bug | fixed (commit 21a848e) |
| R1 (b) | blocking | After an owner-only refusal the former owner's page keeps the owner controls | A control the server refuses stays shown | fixed (commit 21a848e) |
| R1 (c) | blocking | The category retry key has no length limit | A missing input cap | fixed (commit 21a848e) |
| S1 (a) | blocking | Removing a participant is a second hand-rolled confirm-and-send; Cancel closes while the removal goes on | Duplicated logic | open: fixed, then reverted (see F1) |
| S1 (b) | blocking | The usable-exchange-rate rule is written in two places | Duplicated money rule | fixed (`usableRate` in `lib/currency.ts`) |
| T1 | blocking | Test helpers are copied between the new specs, and two new specs exceed 1,000 lines | Marked blocking by the reviewer | open: not attempted |
| B2 | note | On a slow network the share menu may be refused after the invite check | Not verified; Copy link remains | note |
| Q4-Q10 | note | Smaller simplifications in expense detail, categories, draft, shared-expense, invite, routes and duration text | Not blocking | note |

## After round 1

- F1 (blocking, from the feature review after S1): the shared removal window could not be closed while the request went
  unanswered. Its fix did not land. `components/ManageParticipants.tsx` was restored to its earlier form, which removes
  the defect and leaves S1 (a) open.
- R1 and F1: the fix Steps are written (invite-by-share-menu-or-qr, hand-over-a-trip) but not built. The red check reads
  four unchanged tests in `e2e/retire-solo-mode.spec.ts` as new, because their titles start with a placeholder.
- T1 was not attempted: a fix Step may not change existing test files.
- No round 2 was run: the open findings could not be fixed, so it would not change the result.

## 2026-12-31

- The owner allowed one run with a changed red check (a title that starts with a placeholder now counts when the rest of
  it is long and fixed). R1 was built with it: red, gate, risk review and CI passed. The factory file was put back after.
- The slice's feature review then found one new problem (F2 below). Its fix changed `hooks/useSharedTrip.ts`, which no
  Step lists, so the gate refused it and it was not committed.
- F2 (blocking for the reviewer, shown text only): after "categories changed", a slow older category read can replace a
  newer list. Open.
- F1 needs no fix: the defect left with the restored removal window.
- No round 2 was run: S1 (a) and T1 are still open.

Result: stop
