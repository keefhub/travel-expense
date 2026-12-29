# Thermos review: shared-money

## Round 1

Reports: `.run-logs/shared-money/reports/thermos-bugs-goal-a1.json` (PASS) and `thermos-quality-goal-a1.json` (FAIL).
Coverage was partial: neither reviewer read the whole diff; both worked from the changed source files.

| Id | Class | Finding | Reason | Outcome |
| -- | ----- | ------- | ------ | ------- |
| Q0 | blocking | The expense `[expenseId]` route holds the persistence rules for writing an expense | A module has taken on a second job | open |
| Q1 | blocking | The two expense routes map refusals twice | Duplicated logic | open |
| Q2 | blocking | The "did the write happen" test is written three times | Duplicated logic | open |
| Q3 | blocking | The start and end date fields are duplicated in the setup and edit forms | Duplicated markup | open |
| Q4 | blocking | Test helpers are copied between the new specs | Duplicated logic | open |
| B0 | note | A save or delete with no reply is reported as not done | Wording the spec asks for | note |
| B1 | note | A deleted expense's page offers only Retry | The bottom bar still leaves | note |
| Q5-Q10 | note | Smaller simplifications in members, draft, shared-expense, balances and rates code | Not blocking | note |
