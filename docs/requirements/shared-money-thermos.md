# Thermos review: shared-money

## Round 1

Reports: `.run-logs/shared-money/reports/thermos-bugs-goal-a1.json` (PASS) and `thermos-quality-goal-a1.json` (FAIL).
Coverage was partial: neither reviewer read the whole diff; both worked from the changed source files.

| Id | Class | Finding | Reason | Outcome |
| -- | ----- | ------- | ------ | ------- |
| Q0 | blocking | The expense `[expenseId]` route holds the persistence rules for writing an expense | A module has taken on a second job | fixed in 03c310c, 3ec1210 |
| Q1 | blocking | The two expense routes map refusals twice | Duplicated logic | fixed in 03c310c, 3ec1210 |
| Q2 | blocking | The "did the write happen" test is written three times | Duplicated logic | fixed in 03c310c, 3ec1210 |
| Q3 | blocking | The start and end date fields are duplicated in the setup and edit forms | Duplicated markup | fixed in 03c310c, 3ec1210 |
| Q4 | blocking | Test helpers are copied between the new specs | Duplicated logic | fixed in d47e405 |
| B0 | note | A save or delete with no reply is reported as not done | Wording the spec asks for | note |
| B1 | note | A deleted expense's page offers only Retry | The bottom bar still leaves | note |
| Q5-Q10 | note | Smaller simplifications in members, draft, shared-expense, balances and rates code | Not blocking | note |

## Round 2

Reports: `thermos-bugs-goal-a2.json` (PASS) and `thermos-quality-goal-a2.json` (FAIL).

| Id | Class | Finding | Reason | Outcome |
| -- | ----- | ------- | ------ | ------- |
| R2 (a) | blocking | The participant route re-implements `actorOf` | Duplicated logic in a permission check | fixed in a4ac05b, 85a362f |
| R2 (b) | blocking | Recording an expense with a just-removed person reports "Could not reach the server" | A bug (also on master) | fixed in a4ac05b, 85a362f |
| R2 (c) | blocking | Settle and Undo can be in flight together, so an older reply could overwrite a newer one | An async result can overwrite a newer one | fixed in a4ac05b, 85a362f |
| R2-n | note | Hand-made stores, money-check shape, `RadioBoxes` home, smaller test helpers, long spec files | Not blocking | note |

## Round 3

Reports: `thermos-bugs-goal-a3.json` (PASS) and `thermos-quality-goal-a3.json` (PASS). No blocking finding.

| Id | Class | Finding | Outcome |
| -- | ----- | ------- | ------- |
| 3a | note | A failed reload after `members-changed` unmounts the record form, so the typed expense is lost | note |
| 3b | note | Cancel stays enabled in the settle dialog; a first reply can close a newer dialog | note |
| 3c | note | A deleted expense's page offers only Retry (same as B1) | note |
| 3d | note | Small simplifications: removed-person rule in two routes, hand-made store, id conversion, `RadioBoxes`, `toCents` | note |

Result: pass
