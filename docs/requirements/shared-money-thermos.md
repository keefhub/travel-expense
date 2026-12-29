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
