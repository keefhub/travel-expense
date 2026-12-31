# Stop shared trips losing people's access and showing wrong money: intent acceptance

- **Intent:** `docs/requirements/safety-batch-intent.md`
- **Tests:** `e2e/safety-batch-acceptance.spec.ts`, since replaced by the files that
  `docs/test-consolidation.md` lists for each test id

§5 and §6 lines are numbered in the order they appear in the intent, and so are the §7 items.

## Coverage

| Intent line | Outcome (one line) | Test id | Kind |
| --- | --- | --- | --- |
| §5.1 | A member's and a creator's access survive an error, a refusal, a lost connection, a timeout and a new link | E2E-ACC-04 | automated (negative) |
| §5.2 | The old budget and a rate typed for the old currency never appear under the new one | E2E-ACC-20 | automated (negative) |
| §5.3 | The same payment sent again, together or later, never pays more than is owed | E2E-ACC-12 | automated (negative) |
| §5.4 | A split that does not add up is refused and the old split stays | E2E-ACC-14 | automated (negative) |
| §5.5 | A request that drops or changes a departed person's share is refused | E2E-ACC-16 | automated (negative) |
| §5.6 | Looking, cancelling and Reset delete nothing, and a friend still has the trip | E2E-ACC-07 | automated (negative) |
| §5.6 | A trip shared in another tab after the solo warning is not deleted before the creator has been told | E2E-ACC-28 | automated (negative) |
| §5.7 | A stranger, a removed person, another trip's member and a forged token can neither read nor change the trip | E2E-ACC-17 | automated (negative) |
| §5.8 | A trip, expenses, categories, rates, a shared link and a membership saved earlier still load | E2E-ACC-24 | automated |
| §5.9 | No earlier end-to-end test was removed, skipped or expected to fail; the whole suite passes | E2E-ACC-25 | automated (negative), with the full suite run |
| §6.1 | A server error shows Retry, the trip stays listed and opens on recovery | E2E-ACC-01 | automated |
| §6.2 | A member opens the trip after a new link; the old link admits nobody new | E2E-ACC-02 | automated |
| §6.3 | A removed member, or a member of a deleted trip, is told and the trip leaves their list | E2E-ACC-03 | automated |
| §6.4 | A currency change asks first; old rates and budget go and old expenses need a rate | E2E-ACC-18 | automated |
| §6.5 | Cancelling that confirmation changes nothing | E2E-ACC-19 | automated |
| §6.6 | Two payments at the same moment leave one, with the balance at zero | E2E-ACC-10 | automated |
| §6.7 | A payment sent again after its reply was lost is recorded once | E2E-ACC-11 | automated |
| §6.8 | Two split changes at the same moment leave one complete split | E2E-ACC-13 | automated |
| §6.9 | Editing a split keeps a departed person's share and what they owe | E2E-ACC-15 | automated |
| §6.10 | New trip and Reset say what happens to the shared trip before confirming | E2E-ACC-06 | automated |
| §6.11 | A failed delete is told, and the creator keeps access | E2E-ACC-08 | automated |
| §6.12 | A creator's own link lands on their trip and adds no participant | E2E-ACC-05 | automated |
| §6.13 | At 07:00 in Singapore both forms start with that day's date | E2E-ACC-21 | automated |
| §6.14 | An amount above the limit is refused by both forms and the server | E2E-ACC-22 | automated |
| §6.15 | A double tap records one solo expense | E2E-ACC-23 | automated |
| §6.16 | The first share says what stays private, and can be cancelled | E2E-ACC-09 | automated |
| §6.17 | The app builds and the running build reports Next.js 16.5.3 | E2E-ACC-27 | automated |
| §6.18 | A fresh copy installs with no database address | E2E-ACC-26 | automated |
| §7.1 | The new migration is applied to production before the merge | — | manual: the owner's action on the production database |
| §7.2 | The pull request is merged | — | manual: the owner's action on GitHub |
| §7.3 | `CI passed` is required for `master` | — | manual: a repository setting outside the running app |

## Test fixes

None.

## Open findings

None.
