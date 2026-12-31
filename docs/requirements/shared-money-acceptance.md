# Make a shared trip the place where the group's money is recorded and corrected: intent acceptance

- **Intent:** `docs/requirements/shared-money-intent.md`
- **Tests:** `e2e/shared-money-acceptance.spec.ts`, since replaced by the files that
  `docs/test-consolidation.md` lists for each test id

§5 and §6 lines are numbered in the order they appear in the intent, and so are the §7 items. The tests that write or
read rows directly need `DATABASE_URL` to name a local database.

## Coverage

| Intent line | Outcome (one line) | Test id | Kind |
| --- | --- | --- | --- |
| §5.1 | A server error, a lost connection and a refusal that confirms nothing leave every saved access in place | E2E-ACC-14 | automated (negative) |
| §5.2 | A creator link saved earlier survives a new trip and a reset, unchanged, and still works | E2E-ACC-15 | automated (negative) |
| §5.3 | Rows stored without the new columns read the same, also after names, other expenses and a category edit | E2E-ACC-16 | automated (negative) |
| §5.4 | A stranger, a removed person, another trip's people and a forged token can neither read nor change | E2E-ACC-17 | automated (negative) |
| §5.5 | Shares or amounts paid that miss the total are refused and nothing changes | E2E-ACC-18 | automated (negative) |
| §5.6 | A payment, an edit and an undo sent again after a lost reply are each applied once | E2E-ACC-19 | automated (negative) |
| §5.7 | The old budget and a rate typed for the old currency never appear under the new one | E2E-ACC-20 | automated (negative) |
| §5.7 | A trip with an expense cannot move currency, and typed amounts are cleared when the currency changes | E2E-ACC-21 | automated (negative) |
| §5.8 | No earlier end-to-end test was removed, skipped or expected to fail; the whole suite passes | E2E-ACC-22 | automated (negative), with the full suite run |
| §5.8 | An earlier test was changed only where it asserted a behaviour the intent changes | — | manual: a judgement of each change in the diff of `e2e/` |
| §6.1 | Setup lands on a shared trip whose copied link lets a friend join | E2E-ACC-01 | automated |
| §6.2 | A second trip is created and the user switches between both | E2E-ACC-02 | automated |
| §6.3 | A new name shows in the members list, past expenses and balances, on another device too | E2E-ACC-03 | automated |
| §6.4 | The creator's new dates and budget reach a member, who cannot change them | E2E-ACC-04 | automated |
| §6.5 | A member's rate completes the balances for everyone | E2E-ACC-05 | automated |
| §6.6 | A member sees the list of all expenses and opens each one | E2E-ACC-06 | automated |
| §6.7 | An edit shows in the list and balances, with who edited | E2E-ACC-07 | automated |
| §6.8 | A confirmed delete leaves the list and the balances; a cancelled one does not | E2E-ACC-08 | automated |
| §6.9 | A bill two people paid credits each for what they paid | E2E-ACC-09 | automated |
| §6.10 | Amounts paid that miss the total are refused with a plain message | E2E-ACC-10 | automated |
| §6.11 | One of the two undoes a settlement; the balance returns and the history says so | E2E-ACC-11 | automated |
| §6.12 | A third member is offered neither action and is refused if they try | E2E-ACC-12 | automated |
| §6.13 | JPY 1000 split three ways shows 333, 333 and 334 | E2E-ACC-13 | automated |
| §7.1 | The new migrations are applied to production before the merge | — | manual: the owner's action on the production database |
| §7.2 | The earlier settlement retry-key migration is confirmed applied to production | — | manual: a check of the production database |
| §7.3 | The pull request is merged | — | manual: the owner's action on GitHub |

## Test fixes

None.

## Open findings

None.
