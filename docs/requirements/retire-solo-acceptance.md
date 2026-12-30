# Finish the shared trip and retire solo mode: intent acceptance

- **Intent:** `docs/requirements/retire-solo-intent.md`
- **Tests:** `e2e/retire-solo-acceptance.spec.ts`

§5 and §6 lines are numbered in the order they appear in the intent, and so are the §7 items. The tests need
`DATABASE_URL` to name a local database.

## Coverage

| Intent line | Outcome (one line) | Test id | Kind |
| --- | --- | --- | --- |
| §5.1 | A lost connection, a server error and a refusal that confirms nothing leave every saved access in place | E2E-ACC-10 | automated (negative) |
| §5.2 | A single creator link, a created-trip entry and a membership saved earlier still open and manage, also after the old trip is erased | E2E-ACC-11 | automated (negative) |
| §5.3 | Payers, shares, settlements, balances and history read the same after a hand-over | E2E-ACC-12 | automated (negative) |
| §5.4 | Leaving, removal, a second hand-over and two at once never leave a trip with no owner or two | E2E-ACC-13 | automated (negative) |
| §5.5 | A stranger, a removed person, another trip's people and forged tokens can neither read nor change | E2E-ACC-14 | automated (negative) |
| §5.6 | Rows stored without the newer columns and names typed before trip categories read the same | E2E-ACC-15 | automated (negative) |
| §5.7 | Cancel, Escape, reload, a new trip and unreadable data all keep the old solo data | E2E-ACC-16 | automated (negative) |
| §5.8 | A hand-over, a category add, rename and delete, and a trip delete sent twice are each applied once | E2E-ACC-17 | automated (negative) |
| §5.9 | No request leaves the app's origin; the share menu, QR code and copy carry only the join address | E2E-ACC-18 | automated (negative) |
| §5.10 | Yen without a rate is never shown or downloaded as the trip's currency | E2E-ACC-19 | automated (negative) |
| §5.11 | No test is skipped, narrowed or expected to fail; the whole suite passes | E2E-ACC-20 | automated (negative), with the full suite run |
| §5.11 | An earlier test was changed or removed only where it asserted a behaviour the intent changes | — | manual: a judgement of each change in the diff of `e2e/` |
| §6.1 | A member adds a category while recording, and every member sees it and is offered it | E2E-ACC-01 | automated |
| §6.2 | A renamed category shows on past expenses; a deleted one stays on them and leaves the choices | E2E-ACC-02 | automated |
| §6.3 | A member sees the total, budget left, totals by category and recent expenses | E2E-ACC-03 | automated |
| §6.4 | The CSV holds every expense with who paid and who shares it | E2E-ACC-04 | automated |
| §6.5 | The new owner edits the trip details and the former owner cannot | E2E-ACC-05 | automated |
| §6.6 | After a warning the trip is deleted, every member is told, and it leaves their device | E2E-ACC-06 | automated |
| §6.7 | A member shares the invite from the share menu or shows its QR code, and a friend joins by it | E2E-ACC-07 | automated |
| §6.8 | Neither a new nor a returning visitor is offered solo mode | E2E-ACC-08 | automated |
| §6.9 | An old solo trip downloads as CSV and is erased only after confirming | E2E-ACC-09 | automated |
| §7.1 | The pull request is merged | — | manual: the owner's action on GitHub |
| §7.2 | The QR code is scanned, and the share menu tried, on a real phone | — | manual: needs a phone's camera and its own share menu; the tests use a stand-in menu and compare the code's squares |
| §7.3 | The migration workflow succeeded after merging | — | manual: a check of the workflow run on GitHub |

## Test fixes

None.

## Open findings

None.
