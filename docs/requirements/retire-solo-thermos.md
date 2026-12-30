# Thermos review: retire-solo

## Round 1

Reports: `.run-logs/retire-solo/reports/thermos-bugs-goal-a1.json` (PASS) and `thermos-quality-goal-a1.json` (FAIL).
Coverage was partial: neither reviewer read the whole diff; both worked from the changed source files.

| Id | Class | Finding | Reason | Outcome |
| -- | ----- | ------- | ------ | ------- |
| R1 (a) | blocking | After a changed-category refusal, a failed re-read unmounts the expense form and loses what was typed | A bug | open |
| R1 (b) | blocking | After an owner-only refusal the former owner's page keeps the owner controls | A control the server refuses stays shown | open |
| R1 (c) | blocking | The category retry key has no length limit | A missing input cap | open |
| S1 (a) | blocking | Removing a participant is a second hand-rolled confirm-and-send; Cancel closes while the removal goes on | Duplicated logic | open |
| S1 (b) | blocking | The usable-exchange-rate rule is written in two places | Duplicated money rule | open |
| T1 | blocking | Test helpers are copied between the new specs, and two new specs exceed 1,000 lines | Marked blocking by the reviewer | open |
| B2 | note | On a slow network the share menu may be refused after the invite check | Not verified; Copy link remains | note |
| Q4-Q10 | note | Smaller simplifications in expense detail, categories, draft, shared-expense, invite, routes and duration text | Not blocking | note |
