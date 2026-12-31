# Finish the shared trip and retire solo mode: intent acceptance

- **Intent:** `docs/requirements/retire-solo-intent.md`
- **Tests:** the files in `e2e/` named below. They replace `e2e/retire-solo-acceptance.spec.ts`; see
  `docs/test-consolidation.md`.

§5 and §6 lines are numbered in the order they appear in the intent, and so are the §7 items. The tests need
`DATABASE_URL` to name a local database.

## Coverage

| Intent line | Outcome (one line) | Test (file: title) | Kind |
| --- | --- | --- | --- |
| §5.1 | A lost connection, a server error and a refusal that confirms nothing leave every saved access in place | `trip-access`: a screen that cannot load keeps the trip, and Retry loads it<br>`trip-access`: the trip page is kept when the server fails or cannot be reached, and Retry loads it<br>`trip-access`: a creator's access survives an error, a refusal, a lost connection and no answer<br>`trip-access`: a 404 or 403 without a code does not make the device forget the trip<br>`delete-trip`: the server cannot be reached, and the owner tries again | automated (negative) |
| §5.2 | A single creator link, a created-trip entry and a membership saved earlier still open and manage, also after the old trip is erased | `old-trip`: erasing the old trip keeps the access to shared trips<br>`old-trip`: after erasing on / the shared trips open and the old link keeps its creator<br>`hand-over-trip`: a trip saved on a phone before this change keeps its owner | automated (negative) |
| §5.3 | Payers, shares, settlements, balances and history read the same after a hand-over | `hand-over-trip`: handing over changes no money and no history | automated (negative) |
| §5.4 | Leaving, removal, a second hand-over and two at once never leave a trip with no owner or two | `hand-over-trip`: two hand-overs at once leave one owner, and an outsider never becomes one<br>`hand-over-trip`: the founder who still owns the trip cannot leave or be removed<br>`hand-over-trip`: the new owner cannot leave, and every member reads the current invite | automated (negative) |
| §5.5 | A stranger, a removed person, another trip's people and forged tokens can neither read nor change | `trip-access`: nobody who is not on the trip can read or change anything in it<br>`categories`: a removed person is told, whatever they try to change | automated (negative) |
| §5.6 | Rows stored without the newer columns and names typed before trip categories read the same | `expenses`: an expense stored before the change reads the same<br>`expenses`: stored yen fractions read the same, also after a category edit<br>`undo-settlement`: a settlement from before the history shows on the viewer's own date with no recorder, and can be undone<br>`categories`: names already on expenses are listed without being stored | automated (negative) |
| §5.7 | Cancel, Escape, reload, a new trip and unreadable data all keep the old solo data | `old-trip`: the old trip is kept when the erase is not confirmed<br>`old-trip`: expenses that do not parse are reported and not erased<br>`old-trip`: an unreadable old trip does not block a joined trip<br>`trip-setup`: a new trip deletes nothing: the first one stays open to its friends and its creator | automated (negative) |
| §5.8 | A hand-over, a category add, rename and delete, and a trip delete sent twice are each applied once | `hand-over-trip`: a hand-over sent again succeeds, and a bad one changes nothing<br>`categories`: an add whose reply was lost is applied once when sent again<br>`categories`: a rename rewrites every spelling on the expenses and nothing else<br>`categories`: a deleted category stays on its expense and can come back<br>`delete-trip`: the owner confirms again after the reply to a delete was lost<br>`delete-trip`: the owner deletes a trip with one request however often it is pressed | automated (negative) |
| §5.9 | No request leaves the app's origin; the share menu, QR code and copy carry only the join address | `invite`: a member sends the join address alone to the share menu, and it lets a friend join<br>`invite`: Copy link claims the clipboard before the invite check answers<br>`invite`: a member shows the invite as a QR code drawn on the device and hides it | automated (negative) |
| §5.10 | Yen without a rate is never shown or downloaded as the trip's currency | `dashboard-and-export`: an expense without a rate marks the figures incomplete<br>`dashboard-and-export`: a member downloads every expense with who paid and who owes<br>`delete-trip`: the warning still names what it can when a rate is missing | automated (negative) |
| §5.11 | No test is skipped, narrowed or expected to fail; the whole suite passes | `architecture`: no test is skipped, focused or expected to fail | automated (negative), with the full suite run |
| §5.11 | An earlier test was changed or removed only where it asserted a behaviour the intent changes | — | manual: a judgement of each change in the diff of `e2e/` |
| §6.1 | A member adds a category while recording, and every member sees it and is offered it | `categories`: a category a member adds while recording is offered to everyone | automated |
| §6.2 | A renamed category shows on past expenses; a deleted one stays on them and leaves the choices | `categories`: a renamed or deleted category leaves the choices and stays on its expense<br>`dashboard-and-export`: categories are grouped under their current spelling | automated |
| §6.3 | A member sees the total, budget left, totals by category and recent expenses | `dashboard-and-export`: a member sees the total, budget, categories and recent expenses | automated |
| §6.4 | The CSV holds every expense with who paid and who shares it | `dashboard-and-export`: a member downloads every expense with who paid and who owes<br>`dashboard-and-export`: text that a spreadsheet would run as a formula is guarded<br>`dashboard-and-export`: guarded names and categories and quoted text stay as typed | automated |
| §6.5 | The new owner edits the trip details and the former owner cannot | `hand-over-trip`: every owner power moves to the new owner and leaves the former one<br>`hand-over-trip`: the owner's actions follow the new owner and the former owner keeps only the invite | automated |
| §6.6 | After a warning the trip is deleted, every member is told, and it leaves their device | `delete-trip`: deleting a trip leaves no row of it and no other trip changed<br>`delete-trip`: the warning groups what is unsettled by trip currency and missing rate<br>`delete-trip`: someone who is not the owner can neither read what is unsettled nor delete | automated |
| §6.7 | A member shares the invite from the share menu or shows its QR code, and a friend joins by it | `invite`: a member sends the join address alone to the share menu, and it lets a friend join<br>`invite`: a member shows the invite as a QR code drawn on the device and hides it | automated |
| §6.8 | Neither a new nor a returning visitor is offered solo mode | `old-trip`: / with an old trip and a joined trip stays put and links no solo screen<br>`old-trip`: an empty device is offered only a shared trip<br>`old-trip`: the old solo addresses lead to the old trip card, or to setup on an empty device | automated |
| §6.9 | An old solo trip downloads as CSV and is erased only after confirming | `old-trip`: / offers the old trip for download above the setup form<br>`old-trip`: erasing after a confirmation removes the four solo values for good<br>`old-trip`: erasing on / leaves only the setup form | automated |
| §7.1 | The pull request is merged | — | manual: the owner's action on GitHub |
| §7.2 | The QR code is scanned, and the share menu tried, on a real phone | — | manual: needs a phone's camera and its own share menu; the tests use a stand-in menu and compare the code's squares |
| §7.3 | The migration workflow succeeded after merging | — | manual: a check of the workflow run on GitHub |

## Test fixes

None.

## Open findings

None.
