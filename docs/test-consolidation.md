# Test consolidation

The end-to-end tests were organised by the slice that built them, with an acceptance suite and a design suite on top
that repeated the slice tests. They are now organised by what a traveller uses, one file per area, and a behaviour is
proved once. Nothing in the app changed.

| | Before | After |
| --- | --- | --- |
| Spec files | 36 | 23 |
| Tests | 591 | 391 |
| Lines in `e2e/` | 22,627 | 14,422 |
| Full run, 2 workers | 11.1 min | 6.3 min |

## Rules used

A test was removed or merged only when another remaining test proves the same behaviour, when it proved something about
a past build step, or when it asserted nothing a user or the code depends on. Titles lost their `E2E-NN` prefixes,
because the numbers repeated between files. Helpers that several files copied are in `e2e/support/sharedTrips.ts`.

## Tests kept as they were

They moved with their title (without the number) and their assertions. A few of them also gained assertions from a test
merged into them, as the last section shows.

| Old file | Tests | Now in |
| --- | --- | --- |
| `correct-shared-expenses` | 31 | `expenses` |
| `delete-a-shared-trip` | 16 | `delete-trip` |
| `hand-over-a-trip` | 20 | `hand-over-trip` |
| `invite-by-share-menu-or-qr` | 15 | `invite` |
| `keep-trip-access` | 19 | `trip-access` |
| `keep-trip-categories` | 26 | `categories` |
| `keep-trip-details-current` | 22 | `trip-details` (12), `exchange-rates` (10) |
| `record-several-payers` | 26 | `several-payers` |
| `record-shared-money-once` | 20 | `settle-up` (9), `balances` (2), `split-expense` (9) |
| `redesign` | 9 | `screens` |
| `reliable-expense-entry` | 3 | `record-expense` |
| `retire-solo-mode` | 25 | `old-trip` |
| `retire-solo-thermos-r1` | 4 | `categories` (3), `hand-over-trip` (1) |
| `safety-batch-thermos-b2` | 2 | `settle-up` (1), `split-expense` (1) |
| `see-trip-dashboard-and-csv` | 21 | `dashboard-and-export` |
| `shared-money-thermos-r2` | 4 | `split-expense` (2), `undo-settlement` (2) |
| `show-members-by-name` | 27 | `members` |
| `start-a-shared-trip` | 16 | `trip-page` (10), `trip-setup` (6) |
| `undo-a-settlement` | 16 | `undo-settlement` |

## Tests removed or merged

Each old test, and the remaining tests that cover it. File names are without `.spec.ts`.

### `016-generate-shareable-trip-link`

| Old test | Covered by |
| --- | --- |
| starting a new trip keeps the old link and gives the new trip a link of its own | `trip-setup`: a new trip deletes nothing: the first one stays open to its friends and its creator; `trip-page`: creating another trip leaves the first with its own link |

### `017-join-a-shared-trip-via-link`

| Old test | Covered by |
| --- | --- |
| joining via a valid link shows a confirming trip view | `join-trip`: a friend joins through the link under a trimmed name, and an old solo trip stays |
| joining with a name not yet used succeeds | `join-trip`: a friend joins through the link under a trimmed name, and an old solo trip stays |
| joining with a name already used by another participant still succeeds | `join-trip`: a name someone else has is accepted, also on a trip that has ended |
| a name longer than 50 characters is capped while typing | `join-trip`: a name stops at 50 characters while typing, and one of 50 joins |
| a regenerated link's old token shows the invalid-link message | `trip-access`: an old link admits nobody new |
| a deleted trip's link shows the invalid-link message | `join-trip`: a deleted trip's link and a made-up one are not valid |
| a malformed token shows the invalid-link message | `join-trip`: a deleted trip's link and a made-up one are not valid |
| joining succeeds when the trip's end date is in the past | `join-trip`: a name someone else has is accepted, also on a trip that has ended |
| joining a shared trip leaves the local solo trip untouched | `join-trip`: a friend joins through the link under a trimmed name, and an old solo trip stays |
| reopening the same link after already joining skips the name prompt | `join-trip`: a member who opens the link again is not asked for a name |
| submitting a blank name shows an inline error and makes no request | `join-trip`: a blank name is refused and nothing is sent |
| a join attempt shows a friendly error when the server is unreachable | `join-trip`: a join that cannot reach the server says so |
| opening the link while offline shows a connectivity-specific message | `join-trip`: opening the link offline blames the connection, not the link |
| double-tapping Join issues exactly one join request | `join-trip`: two taps on Join send one request |
| two friends joining at the same time both succeed as distinct participants | `join-trip`: two friends who join at the same time are two people |
| a name of exactly 50 characters is accepted | `join-trip`: a name stops at 50 characters while typing, and one of 50 joins |
| whitespace around a name is trimmed before joining | `join-trip`: a friend joins through the link under a trimmed name, and an old solo trip stays |

### `018-switch-between-multiple-trips`

| Old test | Covered by |
| --- | --- |
| selecting a joined trip in the switcher shows its own summary | `trip-access`: a member keeps the trip and every screen after the creator makes a new link; `trip-page`: switching trips from a half-filled expense form asks before it is lost |
| the switcher trigger is not shown with only one trip | `trip-page`: a device with no trip or a single one is not offered to switch |
| the switcher trigger is not shown before any trip exists | `trip-page`: a device with no trip or a single one is not offered to switch |
| a deleted shared trip is removed from the switcher after being selected | `trip-access`: a member of a deleted trip is told, and the device forgets it |
| switching trips from a dirty shared record form shows the unsaved-changes warning first | `trip-page`: switching trips from a half-filled expense form asks before it is lost |
| switching to a joined trip while offline shows a connectivity message | `trip-access`: the trip page is kept when the server fails or cannot be reached, and Retry loads it |
| a joined trip survives a refresh while online | `trip-access`: a member keeps the trip and every screen after the creator makes a new link |
| a device with only joined trips is shown one of them instead of trip setup | `trip-page`: a device with only a joined trip opens it instead of trip setup |

### `019-manage-trip-participants`

| Old test | Covered by |
| --- | --- |
| the participants screen lists everyone including a labeled creator | `members`: only your own row offers a name change; `hand-over-trip`: only the owner is offered to hand the trip over |
| the creator can remove a participant, who then disappears from the list | `members`: the creator removes one of two people with the same name, and nobody else |
| a participant sees no remove control on another participant's row | `members`: only your own row offers a name change; `hand-over-trip`: only the owner is offered to hand the trip over |
| a participant can leave, and is redirected home | `members`: a member leaves, lands on home and the device forgets the trip |
| the creator's own row offers no leave action | `hand-over-trip`: the founder who still owns the trip cannot leave or be removed; `members`: only your own row offers a name change |
| removing one participant leaves an unrelated participant's row unaffected | `members`: the creator removes one of two people with the same name, and nobody else |
| removing one of two same-named participants leaves the other intact | `members`: the creator removes one of two people with the same name, and nobody else |
| cancelling the confirmation leaves the list unchanged | `members`: a removal that is cancelled sends nothing, and one that is lost says so |
| confirming leave or remove while the request cannot complete shows one friendly error and leaves the list unchanged | `members`: a removal that is cancelled sends nothing, and one that is lost says so |
| visiting the participants screen for a trip I don't belong to redirects home | `trip-access`: a device that is not on the trip is sent to setup from every screen |

### `020-attribute-an-expense-to-payer-and-split`

| Old test | Covered by |
| --- | --- |
| an even split among 3 members saves SGD 10.00 each | `split-expense`: an even split gives the odd cent away and adds up to the total |
| the form pre-selects me as payer and everyone in the split | `several-payers`: one person paid is the default |
| an exact split saves each entered share | `split-expense`: exact parts are saved as entered, and refused until they add up or while nobody shares |
| JPY 10 split 3 ways rounds to whole yen and sums exactly | `expenses`: yen split three ways is recorded in whole yen |
| exact amounts under the total are refused | `split-expense`: exact parts are saved as entered, and refused until they add up or while nobody shares |
| deselecting everyone including the payer is refused | `split-expense`: exact parts are saved as entered, and refused until they add up or while nobody shares |
| switching exact to even recalculates the shares | `split-expense`: changing the split method starts the parts again |
| switching even to exact clears the computed shares | `split-expense`: changing the split method starts the parts again |
| a departed payer's name still shows on their past expense | `expenses`: a payer who has left stays when only the category changes; `several-payers`: a payer who left keeps their converted credit |
| editing payer and split saves the update | `expenses`: every field can change, and an unknown category stays offered; `several-payers`: a member corrects who paid |
| saving fails with a friendly error when the server is unreachable | `several-payers`: a save that cannot reach the server keeps the amounts paid |
| loading the form fails with a friendly error when the server is unreachable | `trip-access`: a screen that cannot load keeps the trip, and Retry loads it |
| a creator-only trip defaults to and saves a full self-split | `trip-page`: an expense on a trip of one is paid and owed by the creator in full |
| a departed payer is offered and kept, but not as a person in the split | `expenses`: a payer who has left stays when only the category changes; `several-payers`: an only payer who left can be replaced |
| a stray device is redirected home from both expense screens | `trip-access`: a device that is not on the trip is sent to setup from every screen |
| a departed payer is kept when the split changes, until another is picked | `expenses`: a new amount leaves the departed share and payer alone; `several-payers`: an only payer who left can be replaced |

### `021-view-trip-balances`

| Old test | Covered by |
| --- | --- |
| a SGD 30.00 expense split evenly among 3 shows 2 lines owing the creator 10.00 each | `balances`: everyone who shares a bill owes the payer their part, down to the cent |
| a USD expense on an SGD trip is shown converted once a rate exists | `exchange-rates`: a member's rate completes the balances |
| A owes B and B owes C the same amount simplifies to one line, A owes C | `balances`: a chain of debts becomes one line without the person in the middle |
| a trip with no expenses shows everyone settled up | `balances`: two debts that cancel leave everyone settled up |
| two expenses that exactly cancel between a pair produce no line for that pair | `balances`: two debts that cancel leave everyone settled up |
| an expense in a currency with no rate on file shows balances as incomplete | `exchange-rates`: a member's rate completes the balances |
| a removed participant's balance still appears under their retained name | `settle-up`: the balance of a person who has left can be settled |
| a friendly connectivity message is shown when the balances request fails | `trip-access`: a screen that cannot load keeps the trip, and Retry loads it |
| a SGD 10.00 expense split 3 ways rounds to 2dp and the group total reconciles | `balances`: everyone who shares a bill owes the payer their part, down to the cent |
| a stray device is redirected home from the balances view | `trip-access`: a device that is not on the trip is sent to setup from every screen |

### `022-settle-up-a-balance`

| Old test | Covered by |
| --- | --- |
| E2E-022-01 — settling the full 20.00 owed clears the line | `settle-up`: the person who owes settles in full on their own device, and it stays settled |
| E2E-022-02 — the debtor's own device can settle a line they owe | `settle-up`: the person who owes settles in full on their own device, and it stays settled |
| E2E-022-03 — the creditor's own device can settle a line owed to them | `undo-settlement`: the two people and the trip creator settle and undo on screen |
| E2E-022-04 — settling 5.00 of a 20.00 debt leaves a 15.00 line | `settle-up`: an expense after a part payment adds to what is left |
| E2E-022-05 — 0, -5, and abc are each refused with an inline error and no change | `settle-up`: an unusable amount, one above the balance and a cancelled payment send nothing |
| E2E-022-06 — entering 25.00 against a 20.00 balance is refused with an inline error | `settle-up`: an unusable amount, one above the balance and a cancelled payment send nothing |
| E2E-022-07 — a new expense after a 5.00 partial settlement nets against the remaining 15.00 | `settle-up`: an expense after a part payment adds to what is left |
| E2E-022-08 — a removed participant's balance can be settled and then disappears | `settle-up`: the balance of a person who has left can be settled |
| E2E-022-09 — clicking Settle without confirming leaves the balance unchanged | `settle-up`: an unusable amount, one above the balance and a cancelled payment send nothing |
| E2E-022-10 — a friendly connectivity message is shown when the settle request fails, and the balance stays unchanged | `settle-up`: a payment that cannot reach the server says so and the balance stays |

### `correct-shared-expenses`

| Old test | Covered by |
| --- | --- |
| E2E-03: a list that cannot load says so and loads on Retry | `trip-access`: a screen that cannot load keeps the trip, and Retry loads it |
| E2E-04: someone who is not a member cannot list or read expenses | `trip-access`: nobody who is not on the trip can read or change anything in it |
| E2E-06: stored yen fractions read the same | `expenses`: stored yen fractions read the same, also after a category edit |
| E2E-26: an edit whose reply was lost can be sent again | `expenses`: an edit whose reply was lost keeps what was typed and can be sent again |
| E2E-27: an edit that cannot reach the server keeps what was typed | `expenses`: an edit whose reply was lost keeps what was typed and can be sent again |
| E2E-28 [guard]: someone who is not a member cannot edit an expense | `trip-access`: nobody who is not on the trip can read or change anything in it |
| E2E-30: a category edit leaves a fraction record's money as it was | `expenses`: stored yen fractions read the same, also after a category edit |
| E2E-36: someone who is not a member cannot delete an expense | `trip-access`: nobody who is not on the trip can read or change anything in it |

### `hand-over-a-trip`

| Old test | Covered by |
| --- | --- |
| E2E-05 [guard]: a trip never handed over replies with no owner and no departed creator | `hand-over-trip`: a hand-over sent again succeeds, and a bad one changes nothing; `hand-over-trip`: two hand-overs at once leave one owner, and an outsider never becomes one |
| E2E-08: the former owner who leaves is shut out and their records keep their name | `hand-over-trip`: the server shuts out a former owner who leaves, and their records keep their name |

### `invite-by-share-menu-or-qr`

| Old test | Covered by |
| --- | --- |
| E2E-02: a member sends the join address alone to the share menu | `invite`: a member sends the join address alone to the share menu, and it lets a friend join |
| E2E-03: the shared address opens the join screen for a friend | `invite`: a member sends the join address alone to the share menu, and it lets a friend join |
| E2E-05: nothing is shared when the current invite cannot be checked | `invite`: an invite that cannot be checked is not shown or shared until trying again works |
| E2E-06: trying again brings the invite back and it can be shared | `invite`: an invite that cannot be checked is not shown or shared until trying again works |
| E2E-14: without a share menu the member can still copy the invite | `invite`: a phone without a share menu still shows the code and the copy action |

### `keep-trip-access`

| Old test | Covered by |
| --- | --- |
| E2E-01: every call on a deleted trip answers trip-gone | `trip-access`: every call on a deleted trip answers that the trip is gone |
| E2E-02: every call by a removed participant answers not-a-member | `trip-access`: nobody who is not on the trip can read or change anything in it |
| E2E-03 [guard]: a participant cannot delete the trip, replace its link or remove another | `trip-access`: a member cannot delete the trip, replace its link or remove another member |
| E2E-09: a trip is kept when the server fails, and Retry loads it | `trip-access`: the trip page is kept when the server fails or cannot be reached, and Retry loads it |
| E2E-11: a trip is kept when the request fails, and Retry loads it | `trip-access`: the trip page is kept when the server fails or cannot be reached, and Retry loads it |
| E2E-20: a removed member opening the participants is told, and the device forgets the trip | `trip-access`: a removed member is told on every screen, and only that trip is forgotten |
| E2E-21: a removed member is told on the new-expense and expense screens, one trip at a time | `trip-access`: a removed member is told on every screen, and only that trip is forgotten |
| E2E-24: the participants screen keeps the trip when the request fails, and Retry loads it | `trip-access`: a screen that cannot load keeps the trip, and Retry loads it |
| E2E-25: the new-expense and expense screens keep the trip when the server fails, and Retry loads them | `trip-access`: a screen that cannot load keeps the trip, and Retry loads it |
| E2E-28: a removed member opening the balances is told, and the device forgets the trip | `trip-access`: a removed member is told on every screen, and only that trip is forgotten |
| E2E-29: the balances screen keeps the trip when the server fails, and Retry loads it | `trip-access`: a screen that cannot load keeps the trip, and Retry loads it |

### `keep-trip-categories`

| Old test | Covered by |
| --- | --- |
| E2E-02: an add sent again with its retry key is applied once | `categories`: a member adds a category that only that trip lists; `categories`: an add whose reply was lost is applied once when sent again |
| E2E-08: a change of capitals alone renames the category | `categories`: an edit open during a rename of capitals only keeps the new name |
| E2E-09: a removed person and a stranger can neither read nor change categories | `trip-access`: nobody who is not on the trip can read or change anything in it |
| E2E-20: a screen that cannot load offers Retry and keeps the membership | `trip-access`: a screen that cannot load keeps the trip, and Retry loads it |

### `keep-trip-details-current`

| Old test | Covered by |
| --- | --- |
| E2E-03: a change of details that is invalid or not by the creator is refused | `trip-details`: a change of details that is invalid or by a member is refused; `trip-access`: nobody who is not on the trip can read or change anything in it |
| E2E-14: a new member sees the creator's change, and the device keeps the summary only | `trip-details`: a new member sees the changed trip and its spending, and the device keeps the summary only |
| E2E-11: an edit screen that cannot load offers Retry | `trip-access`: a creator's access survives an error, a refusal, a lost connection and no answer |
| E2E-20: the rates list holds the other currencies of the expenses | `exchange-rates`: a member's rate completes the balances; `exchange-rates`: the rates screen before another currency is used |
| E2E-22: a non-member reads and saves no rate | `trip-access`: nobody who is not on the trip can read or change anything in it |
| E2E-23: a rate for a currency the trip no longer uses is refused | `exchange-rates`: a rate for a currency no longer used saves nothing |
| E2E-36: a rates screen that cannot load offers Retry | `trip-access`: a screen that cannot load keeps the trip, and Retry loads it |

### `patched-framework-fresh-install`

| Old test | Covered by |
| --- | --- |
| E2E-01: a fresh copy installs and typechecks with no database address | `fresh-install`: a fresh copy installs, refuses a database change without an address, builds and runs |
| E2E-04: a database change is refused when no database address is set | `fresh-install`: a fresh copy installs, refuses a database change without an address, builds and runs |
| E2E-05: a blank address is refused, and an address from .env.local is used | `fresh-install`: a fresh copy installs, refuses a database change without an address, builds and runs |
| E2E-02: the patched release builds with no database address and offers a saved old trip | `fresh-install`: a fresh copy installs, refuses a database change without an address, builds and runs; `old-trip`: the old app's data is offered on / and Settings and left unchanged |
| E2E-03: lint passes on the patched lint rules | Ran `npm run lint`; the lint step of the CI does that. No user-facing behaviour. |
| E2E-06: after the upgrade saved data is offered as an old trip, a membership opens and nothing changes | `old-trip`: the old app's data is offered on / and Settings and left unchanged |
| E2E-07 [guard]: no spec file skips, focuses or expects a failure | `architecture`: no test is skipped, focused or expected to fail |

### `record-several-payers`

| Old test | Covered by |
| --- | --- |
| E2E-10 [guard]: an expense with no payer rows reads the same | `expenses`: an expense stored before the change reads the same |
| E2E-11: an old expense is reported with one payer | `expenses`: an expense stored before the change reads the same |

### `record-shared-money-once`

| Old test | Covered by |
| --- | --- |
| E2E-03: settling in full again after a lost reply records it once | `settle-up`: a part payment sent again after a lost reply is recorded once; `settle-up`: the route repeats a stored key, and refuses it for another amount or an empty one |
| E2E-10 [guard]: a removed person cannot record a payment | `trip-access`: a member removed while settling is told, and nothing is settled |

### `reliable-expense-entry`

| Old test | Covered by |
| --- | --- |
| E2E-02: a new shared expense starts with the local date and the untouched form leaves without a dialog | `record-expense`: in Asia/Singapore › a new expense starts with the local date, keeps it past midnight, and leaves without a question while untouched |
| E2E-05 [guard]: an untouched shared form is not unsaved and the date stays as it was when the form opened | `record-expense`: in Asia/Singapore › a new expense starts with the local date, keeps it past midnight, and leaves without a question while untouched |
| E2E-04: a new shared expense starts with the local date late in the evening | `record-expense`: in America/New_York › a new expense starts with the local date late in the evening |

### `retire-solo-acceptance`

| Old test | Covered by |
| --- | --- |
| E2E-ACC-01: a category a member adds while recording is seen and offered by every member (§6.1) | `categories`: a category a member adds while recording is offered to everyone |
| E2E-ACC-02: a renamed category shows on past expenses, a deleted one stays on them and leaves the choices (§6.2) | `categories`: a renamed or deleted category leaves the choices and stays on its expense; `dashboard-and-export`: categories are grouped under their current spelling |
| E2E-ACC-03: a member sees the total, the budget left, the totals by category and the recent expenses (§6.3) | `dashboard-and-export`: a member sees the total, budget, categories and recent expenses |
| E2E-ACC-04: a member downloads every expense with who paid and who shares it (§6.4) | `dashboard-and-export`: a member downloads every expense with who paid and who owes; `dashboard-and-export`: text that a spreadsheet would run as a formula is guarded; `dashboard-and-export`: guarded names and categories and quoted text stay as typed |
| E2E-ACC-05: after the hand-over the member edits the trip details and the former owner cannot (§6.5) | `hand-over-trip`: every owner power moves to the new owner and leaves the former one; `hand-over-trip`: the owner's actions follow the new owner and the former owner keeps only the invite |
| E2E-ACC-06: the new owner deletes after a warning and every member is told and loses only that trip (§6.6) | `delete-trip`: deleting a trip leaves no row of it and no other trip changed; `delete-trip`: the warning groups what is unsettled by trip currency and missing rate; `delete-trip`: someone who is not the owner can neither read what is unsettled nor delete |
| E2E-ACC-07: a member shares the invite from the share menu, shows it as a QR code, and a friend joins by it (§6.7) | `invite`: a member sends the join address alone to the share menu, and it lets a friend join; `invite`: a member shows the invite as a QR code drawn on the device and hides it |
| E2E-ACC-08: neither a new visitor nor a returning one is offered solo mode (§6.8) | `old-trip`: / with an old trip and a joined trip stays put and links no solo screen; `old-trip`: an empty device is offered only a shared trip; `old-trip`: the old solo addresses lead to the old trip card, or to setup on an empty device |
| E2E-ACC-09: an old solo trip downloads as CSV and is erased only after confirming (§6.9) | `old-trip`: / offers the old trip for download above the setup form; `old-trip`: erasing after a confirmation removes the four solo values for good; `old-trip`: erasing on / leaves only the setup form |
| E2E-ACC-10: no access is discarded on a lost connection, a server error or a refusal that confirms nothing (§5.1) | `trip-access`: a screen that cannot load keeps the trip, and Retry loads it; `trip-access`: the trip page is kept when the server fails or cannot be reached, and Retry loads it; `trip-access`: a creator's access survives an error, a refusal, a lost connection and no answer; `trip-access`: a 404 or 403 without a code does not make the device forget the trip; `delete-trip`: the server cannot be reached, and the owner tries again |
| E2E-ACC-11: an access saved before this change, a single creator link included, is kept and still manages the trip (§5.2) | `old-trip`: erasing the old trip keeps the access to shared trips; `old-trip`: after erasing on / the shared trips open and the old link keeps its creator; `hand-over-trip`: a trip saved on a phone before this change keeps its owner |
| E2E-ACC-12: handing the trip over changes no payer, share, settlement, balance or history (§5.3) | `hand-over-trip`: handing over changes no money and no history |
| E2E-ACC-13: a trip keeps exactly one owner against leaving, removal, a second hand-over and two at once (§5.4) | `hand-over-trip`: two hand-overs at once leave one owner, and an outsider never becomes one; `hand-over-trip`: the founder who still owns the trip cannot leave or be removed; `hand-over-trip`: the new owner cannot leave, and every member reads the current invite |
| E2E-ACC-14: a person who is not on the trip can neither read nor change anything in it (§5.5) | `trip-access`: nobody who is not on the trip can read or change anything in it; `categories`: a removed person is told, whatever they try to change |
| E2E-ACC-15: expenses, splits, settlements and balances stored before the change read the same (§5.6) | `expenses`: an expense stored before the change reads the same; `expenses`: stored yen fractions read the same, also after a category edit; `undo-settlement`: a settlement from before the history shows on the viewer's own date with no recorder, and can be undone; `categories`: names already on expenses are listed without being stored |
| E2E-ACC-16: old solo data stays through cancelling, leaving, a new trip and damage until confirmed (§5.7) | `old-trip`: the old trip is kept when the erase is not confirmed; `old-trip`: expenses that do not parse are reported and not erased; `old-trip`: an unreadable old trip does not block a joined trip; `trip-setup`: a new trip deletes nothing: the first one stays open to its friends and its creator |
| E2E-ACC-17: a hand-over, a category change and a delete sent twice are each applied once (§5.8) | `hand-over-trip`: a hand-over sent again succeeds, and a bad one changes nothing; `categories`: an add whose reply was lost is applied once when sent again; `categories`: a rename rewrites every spelling on the expenses and nothing else; `categories`: a deleted category stays on its expense and can come back; `delete-trip`: the owner confirms again after the reply to a delete was lost; `delete-trip`: the owner deletes a trip with one request however often it is pressed |
| E2E-ACC-18: the invite goes to no other company, and the share menu and QR code carry only the join address (§5.9) | `invite`: a member sends the join address alone to the share menu, and it lets a friend join; `invite`: Copy link claims the clipboard before the invite check answers; `invite`: a member shows the invite as a QR code drawn on the device and hides it |
| E2E-ACC-19: yen without a rate is never shown or downloaded as the trip's currency (§5.10) | `dashboard-and-export`: an expense without a rate marks the figures incomplete; `dashboard-and-export`: a member downloads every expense with who paid and who owes; `delete-trip`: the warning still names what it can when a rate is missing |
| E2E-ACC-20: no test is skipped, narrowed or expected to fail to get the suite through (§5.11) | `architecture`: no test is skipped, focused or expected to fail |

### `retire-solo-design`

| Old test | Covered by |
| --- | --- |
| DESIGN-B1: No file under `components/` or `hooks/`, and no file under `app/` outside `app/api/`, imports `@prisma/client`, `lib/db`, `lib/tripAccess`,... | `architecture`: no page, component or hook imports a server module or calls fetch itself |
| DESIGN-B2: Every `route.ts` under `app/api/trips/[id]/` and `app/api/join/membership/` calls `requireTripMember`, `requireTripCreator` or `requireTripOwner`. | `architecture`: every trip route checks who is asking, and the owner's routes check for the owner |
| DESIGN-B3: In `app/api/`, the name `creatorToken` appears only in `app/api/trips/route.ts`, and in `app/` and `lib/` the string `x-creator-token` appea... | `architecture`: each of these is used only in the files that own it |
| DESIGN-B4: In `app/`, `components/`, `hooks/` and `lib/`, the name `founderLeft` appears only in `lib/tripAccess.ts`, `lib/tripPeople.ts` and `app/api/... | `architecture`: each of these is used only in the files that own it |
| DESIGN-B5: In `app/` and `lib/`, Prisma's `.tripCategory.` is used only in `lib/categoryRecord.ts`. | `architecture`: each of these is used only in the files that own it |
| DESIGN-B6: `STORAGE_KEYS` in `lib/storage.ts` holds exactly the seven keys `trip`, `expenses`, `categories`, `exchangeRates`, `sharedTripLink`, `joined... | `architecture`: the storage keys of data already on people's devices do not change |
| DESIGN-B7: In `app/`, `components/`, `hooks/` and `lib/`, the name `removeSharedTripLink` appears only in `lib/storage.ts` and `lib/deviceTrips.ts`, an... | `architecture`: each of these is used only in the files that own it |
| DESIGN-B8: `prisma/migrations/` holds the thirteen folders that exist today and no other folder than those listed under an `Adds:` of this design, and... | `architecture`: migrations only add, so the code already live keeps working |
| DESIGN-B9: The `dependencies` of `package.json` are `@neondatabase/serverless`, `@prisma/adapter-neon`, `@prisma/client`, `next`, `react` and `react-do... | `architecture`: the app has only the approved dependencies, and Next.js and its lint rules share one exact version |
| DESIGN-B10: In `app/`, `components/`, `hooks/` and `lib/`, the package `uqr` is imported only by `components/QrCode.tsx`, and `navigator.share` and `nav... | `architecture`: each of these is used only in the files that own it |
| DESIGN-B11: None of `lib/tripOwner.ts`, `lib/tripCategories.ts`, `lib/categoryRecord.ts`, `lib/tripDashboard.ts`, `lib/export.ts` and `lib/download.ts`,... | `architecture`: the shared modules import neither React nor what belongs to the browser or the database |
| DESIGN-B12: In `app/`, `components/`, `hooks/` and `lib/`, `createObjectURL(` is called only in `lib/download.ts` and `app/settings/page.tsx`. | `architecture`: each of these is used only in the files that own it |
| DESIGN-B13: Where `components/Dashboard.tsx` does not exist, none of `components/ExpenseForm.tsx`, `components/ExchangeRateForm.tsx`, `components/ShareT... | Checked that solo files were deleted together: a past build step. What a visitor sees is covered by `old-trip`: the old solo addresses lead to the old trip card, or to setup on an empty device |
| DESIGN-B14: `PATCH` and `DELETE` in `app/api/trips/[id]/route.ts`, `POST` in `app/api/trips/[id]/regenerate/route.ts` and, where the file exists, `GET`... | `architecture`: every trip route checks who is asking, and the owner's routes check for the owner |
| DESIGN-B15: `components/ConfirmDialog.tsx`, where it exists, imports `components/ConfirmPanel` and `components/Dialog` and contains no `<button`, and `c... | Checked how one component replaced another: a past build step. Dialogs are covered by `screens`: a dialog keeps typed text on a press outside, and Escape closes it and gives focus back |

### `retire-solo-mode`

| Old test | Covered by |
| --- | --- |
| E2E-01: a stored old trip is shown on Settings and downloads as expenses.csv | `old-trip`: / offers the old trip for download above the setup form; `old-trip`: the CSV guards a formula and shows a large yen amount whole |
| E2E-30: the old address /expenses/new leads to the old trip card | `old-trip`: the old solo addresses lead to the old trip card, or to setup on an empty device |
| E2E-31: the old address /expenses/e1 leads to the old trip card | `old-trip`: the old solo addresses lead to the old trip card, or to setup on an empty device |
| E2E-32: the old address /categories leads to the old trip card | `old-trip`: the old solo addresses lead to the old trip card, or to setup on an empty device |
| E2E-33: the old address /trip/edit leads to the old trip card | `old-trip`: the old solo addresses lead to the old trip card, or to setup on an empty device |

### `safety-batch-acceptance`

| Old test | Covered by |
| --- | --- |
| E2E-ACC-01: a server error shows Retry, keeps the trip listed, and it opens once the server recovers (§6.1) | `trip-access`: the trip page is kept when the server fails or cannot be reached, and Retry loads it |
| E2E-ACC-02: after the creator makes a new link the member still opens the trip and the old link admits nobody (§6.2) | `trip-access`: a member keeps the trip and every screen after the creator makes a new link; `trip-access`: an old link admits nobody new |
| E2E-ACC-03: a member the creator removes, or whose trip the creator deletes, is told and the trip leaves the list (§6.3) | `trip-access`: a removed member is told, and the device forgets the trip; `trip-access`: a member of a deleted trip is told, and the device forgets it |
| E2E-ACC-04: a member's and a creator's access survive an error, a refusal, a lost connection, a timeout and a new link (§5.1) | `trip-access`: a creator's access survives an error, a refusal, a lost connection and no answer; `trip-access`: the trip page is kept when the server fails or cannot be reached, and Retry loads it; `trip-access`: a trip is kept when the server never answers, and the wait ends |
| E2E-ACC-08: creating a new trip sends no delete, even one that would fail, and the creator keeps access (§6.11) | `trip-setup`: a new trip deletes nothing: the first one stays open to its friends and its creator |
| E2E-ACC-10: two devices settling the same balance at the same moment leave one payment and zero (§6.6) | `settle-up`: two devices settling together end settled, and only one is told the balance changed |
| E2E-ACC-11: a payment sent again after its reply was lost is recorded once (§6.7) | `settle-up`: a part payment sent again after a lost reply is recorded once |
| E2E-ACC-12: the same payment sent again, together or later, never pays more than is owed (§5.3) | `settle-up`: two payments of one balance sent together record only one; `settle-up`: the route repeats a stored key, and refuses it for another amount or an empty one |
| E2E-ACC-13: two split changes saved at the same moment leave one complete split (§6.8) | `split-expense`: two split changes sent together leave one of them whole |
| E2E-ACC-14: a split that does not add up to the expense is refused and the old split stays (§5.4) | `expenses`: shares that no longer add up are refused; `split-expense`: exact parts are saved as entered, and refused until they add up or while nobody shares |
| E2E-ACC-15: editing a split keeps the share of a person who has left, and what they owe (§6.9) | `split-expense`: an even re-split keeps the departed person's share; `split-expense`: a re-split divides only what the departed share leaves |
| E2E-ACC-16: a request that drops or changes a departed person's share is refused (§5.5) | `split-expense`: the route refuses a split that changes a departed share or names someone gone |
| E2E-ACC-17: a stranger, a removed person and another trip's member can neither read nor change the trip (§5.7) | `trip-access`: nobody who is not on the trip can read or change anything in it |
| E2E-ACC-24: data saved by the earlier app is offered as an old trip, a membership opens and nothing changes (§5.8) | `old-trip`: the old app's data is offered on / and Settings and left unchanged |
| E2E-ACC-25 [guard]: no other earlier end-to-end test was removed, skipped or expected to fail (§5.9) | Counted the tests of earlier files: proves a build step only. The part about skipped tests is kept as `architecture`: no test is skipped, focused or expected to fail |
| E2E-ACC-26: a fresh copy installs with no database address set (§6.18) | `fresh-install`: a fresh copy installs, refuses a database change without an address, builds and runs |
| E2E-ACC-27: the running build reports Next.js 16.5.3 and offers a saved old trip (§6.17) | `fresh-install`: a fresh copy installs, refuses a database change without an address, builds and runs; `architecture`: the app has only the approved dependencies, and Next.js and its lint rules share one exact version |

### `safety-batch-design`

| Old test | Covered by |
| --- | --- |
| DESIGN-B1: `lib/db.ts` is imported only by files under `app/api/`. | `architecture`: the database is reached only by the API routes |
| DESIGN-B2: No file under `components/` or `hooks/`, and no file under `app/` outside `app/api/`, imports `lib/db`, `@prisma/client`, `lib/tripAccess`,... | `architecture`: no page, component or hook imports a server module or calls fetch itself |
| DESIGN-B3: No file under `components/` or `hooks/`, and no file under `app/` outside `app/api/`, calls `fetch(`. | `architecture`: no page, component or hook imports a server module or calls fetch itself |
| DESIGN-B4: In `app/`, `components/`, `hooks/` and `lib/`, `localStorage.` is used only in `lib/storage.ts`, `lib/theme.ts` and `app/layout.tsx`, comments aside. | `architecture`: each of these is used only in the files that own it |
| DESIGN-B5: `STORAGE_KEYS` in `lib/storage.ts` holds exactly the seven keys `trip`, `expenses`, `categories`, `exchangeRates`, `sharedTripLink`, `joined... | `architecture`: the storage keys of data already on people's devices do not change |
| DESIGN-B6: In `app/`, `components/`, `hooks/` and `lib/`, raw SQL (`$queryRaw`, `$executeRaw` or `FOR UPDATE`) appears only in `lib/tripLock.ts`. | `architecture`: each of these is used only in the files that own it |
| DESIGN-B7: The name `clearSharedTripLink` appears in no file of `app/`, `components/`, `hooks/` and `lib/`. | Checked that a renamed function is gone: a past build step. |
| DESIGN-B8: Every `route.ts` under `app/api/trips/[id]/` and `app/api/join/membership/` names `x-creator-token`, `requireTripMember` or `requireTripCreator`. | `architecture`: every trip route checks who is asking, and the owner's routes check for the owner |
| DESIGN-B9: In `app/`, `components/`, `hooks/` and `lib/`, the number 999999999, with or without `_` or `,` between its digits, appears only in `lib/expenses.ts`. | `architecture`: each of these is used only in the files that own it |
| DESIGN-B10 [guard]: `prisma/migrations/` holds the seven existing migration folders, and the SQL of `20261229000000_add_settlement_retry_key`, where it exists,... | `architecture`: migrations only add, so the code already live keeps working |
| DESIGN-B11: `package.json` names `next` and `eslint-config-next` at one same exact version, with no range sign. | `architecture`: the app has only the approved dependencies, and Next.js and its lint rules share one exact version |
| DESIGN-B12: None of `lib/tripErrors.ts`, `lib/tripApi.ts`, `lib/tripAccess.ts`, `lib/tripLock.ts`, `lib/tripLedger.ts`, `lib/paymentRetry.ts` and `lib/l... | `architecture`: the shared modules import neither React nor what belongs to the browser or the database |

### `safety-batch-thermos-b3`

| Old test | Covered by |
| --- | --- |
| a setup form left open does not replace a trip saved since | `trip-setup`: what another tab saves while the form is open or being sent is not touched |
| with no saved trip, the setup form creates one and refuses nothing | `trip-setup`: setup on an empty device lands on a shared trip and points the bottom bar at it |

### `safety-batch-thermos-b4`

| Old test | Covered by |
| --- | --- |
| a trip saved in another tab does not stop creating one, and nothing of it is written | `trip-setup`: what another tab saves while the form is open or being sent is not touched |
| with the trip saved in another tab gone again, the form creates one | `trip-setup`: what another tab saves while the form is open or being sent is not touched |

### `see-trip-dashboard-and-csv`

| Old test | Covered by |
| --- | --- |
| E2E-12: a member who has just joined sees the dashboard | `trip-details`: a new member sees the changed trip and its spending, and the device keeps the summary only |
| E2E-13 [guard]: a removed member sees no dashboard and no download | `trip-access`: a removed member is told on every screen, and only that trip is forgotten; `dashboard-and-export`: a member removed while the page is open gets no file |

### `shared-money-acceptance`

| Old test | Covered by |
| --- | --- |
| E2E-ACC-01: a new user completes trip setup and lands on a shared trip whose link can be copied and used (§6.1) | `trip-setup`: setup on an empty device lands on a shared trip and points the bottom bar at it; `trip-page`: on a narrow phone the share link fits and copies in one tap; `invite`: a member sends the join address alone to the share menu, and it lets a friend join |
| E2E-ACC-02: a user who has a trip creates another and switches between both (§6.2) | `trip-page`: creating another trip leaves the first with its own link; `trip-page`: switching trips from a half-filled expense form asks before it is lost |
| E2E-ACC-03: a member changes their name and the members list and past expenses show it to everyone (§6.3) | `members`: a member changes their name and sees it everywhere; `members`: a renamed member shows by the new name on an expense and in balances |
| E2E-ACC-04: the creator changes the dates and budget and a member sees it, and a member cannot change them (§6.4) | `trip-details`: the creator changes the dates and budget, and a member sees it; `trip-details`: a member cannot change the trip details |
| E2E-ACC-05: a member enters a rate and the incomplete balances become complete for everyone (§6.5) | `exchange-rates`: a member's rate completes the balances |
| E2E-ACC-06: a member opens a list of all the trip's expenses and opens each one (§6.6) | `expenses`: a member sees every expense, newest date and newest entry first |
| E2E-ACC-07: an edited amount, category and date show in the list and balances, with who edited (§6.7) | `expenses`: another member corrects the amount, category and date |
| E2E-ACC-08: a member deletes an expense after confirming and it leaves the list and the balances (§6.8) | `expenses`: a member deletes an expense and it leaves the list and balances; `expenses`: cancelling a delete keeps the expense |
| E2E-ACC-09: a bill two people paid is recorded and the balances credit each for what they paid (§6.9) | `several-payers`: two people pay for one bill |
| E2E-ACC-10: payer amounts that do not add up to the total are refused with a plain message (§6.10) | `several-payers`: amounts that do not add up are refused |
| E2E-ACC-11: one of the two people undoes a settlement, the balance returns and the history shows it as undone (§6.11) | `undo-settlement`: one of the two people undoes a payment on screen and both see it |
| E2E-ACC-12: a third member cannot settle or undo a settlement between two others (§6.12) | `undo-settlement`: a third member may read but not settle or undo another pair's payment; `undo-settlement`: a third member is offered neither Settle nor Undo for another pair |
| E2E-ACC-13: a yen expense split three ways shows whole yen that add up to the total (§6.13) | `expenses`: yen split three ways is recorded in whole yen |
| E2E-ACC-14: a server error, a lost connection or an unconfirmed refusal discards no saved access (§5.1) | `trip-access`: a creator's access survives an error, a refusal, a lost connection and no answer; `trip-access`: a screen that cannot load keeps the trip, and Retry loads it; `trip-access`: a 404 or 403 without a code does not make the device forget the trip |
| E2E-ACC-16: rows stored before the migrations read the same, and later changes elsewhere leave them so (§5.3) | `expenses`: an expense stored before the change reads the same; `expenses`: stored yen fractions read the same, also after a category edit; `undo-settlement`: a settlement from before the history shows on the viewer's own date with no recorder, and can be undone |
| E2E-ACC-17: a person who is not a member can neither read nor change anything in the trip (§5.4) | `trip-access`: nobody who is not on the trip can read or change anything in it; `trip-access`: a device that is not on the trip is sent to setup from every screen |
| E2E-ACC-18: an edit that leaves the shares or the amounts paid short of the total is refused and nothing changes (§5.5) | `expenses`: shares that no longer add up are refused; `several-payers`: a new total must match the amounts paid; `several-payers`: the server refuses payers that do not add up |
| E2E-ACC-19: a payment, an edit and an undo sent again after a lost reply are each applied once (§5.6) | `settle-up`: a part payment sent again after a lost reply is recorded once; `expenses`: an edit whose reply was lost keeps what was typed and can be sent again; `undo-settlement`: an undo that is not confirmed keeps the confirmation to send again |
| E2E-ACC-20: an old budget or a rate typed for the old currency never appears under the new one (§5.7) | `trip-details`: the creator changes the currency before any expense; `exchange-rates`: a rate for a currency no longer used saves nothing |
| E2E-ACC-21: a recorded trip cannot move currency, and amounts typed in one currency are not kept under another (§5.7) | `trip-details`: the trip currency is fixed once an expense exists; `several-payers`: changing the currency clears the amounts paid |
| E2E-ACC-22 [guard]: no other earlier end-to-end test was removed, skipped or expected to fail (§5.8) | Counted the tests of earlier files: proves a build step only. The part about skipped tests is kept as `architecture`: no test is skipped, focused or expected to fail |

### `shared-money-design`

| Old test | Covered by |
| --- | --- |
| DESIGN-B1: No file under `components/` or `hooks/`, and no file under `app/` outside `app/api/`, imports `@prisma/client`, `lib/db`, `lib/tripAccess`,... | `architecture`: no page, component or hook imports a server module or calls fetch itself |
| DESIGN-B2: In `app/api/`, `request.json(` is called in no file other than `app/api/trips/route.ts`, `app/api/join/[token]/route.ts`, `app/api/trips/[id... | `architecture`: each of these is used only in the files that own it |
| DESIGN-B3: Every `route.ts` under `app/api/trips/[id]/` calls `requireTripMember` or `requireTripCreator`. | `architecture`: every trip route checks who is asking, and the owner's routes check for the owner |
| DESIGN-B4: `STORAGE_KEYS` in `lib/storage.ts` holds the six keys `trip`, `expenses`, `categories`, `exchangeRates`, `sharedTripLink` and `joinedTrips`... | `architecture`: the storage keys of data already on people's devices do not change |
| DESIGN-B5: In `app/`, `components/`, `hooks/` and `lib/`, the names `getCreatedTrips` and `saveCreatedTrips` appear only in `lib/storage.ts` and `lib/deviceTrips.ts`. | `architecture`: each of these is used only in the files that own it |
| DESIGN-B6: In `app/`, `components/`, `hooks/` and `lib/`, the string literals `"KRW"` and `"VND"` appear only in `lib/countries.ts` and `lib/money.ts`. | `architecture`: each of these is used only in the files that own it |
| DESIGN-B7: In `app/` and `lib/`, `.expense.findMany(` is called only in `lib/tripLedger.ts` and `lib/expenseRecord.ts`. | `architecture`: each of these is used only in the files that own it |
| DESIGN-B8: In `app/` and `lib/`, Prisma's `.settlement.` is used only in `lib/tripLedger.ts` and in files under `app/api/trips/[id]/settlements/`. | `architecture`: each of these is used only in the files that own it |
| DESIGN-B9: `prisma/migrations/` holds the eight folders that exist today and no other folder than those listed under an `Adds:` of this design, and the... | `architecture`: migrations only add, so the code already live keeps working |
| DESIGN-B10: None of `lib/money.ts`, `lib/names.ts`, `lib/tripScreens.ts`, `lib/expenseDraft.ts`, `lib/requestBody.ts`, `lib/tripInput.ts`, `lib/tripPeop... | `architecture`: the shared modules import neither React nor what belongs to the browser or the database |
| DESIGN-B11: The `dependencies` of `package.json` are exactly `@neondatabase/serverless`, `@prisma/adapter-neon`, `@prisma/client`, `next`, `react`, `rea... | `architecture`: the app has only the approved dependencies, and Next.js and its lint rules share one exact version |

### `show-members-by-name`

| Old test | Covered by |
| --- | --- |
| E2E-09: the migration remembers members who had already left | Replayed the backfill of one migration on a copy of an old schema: a build step that has run and whose file may not change. |
| E2E-28: a new creator is listed, pays and is split with by their name | `members`: a new creator is offered by name as payer and in the split; `trip-setup`: setup on an empty device lands on a shared trip and points the bottom bar at it |
| E2E-31: the name is asked for with the trip fields and counts as unsaved input | `trip-setup`: the browser warns before a filled setup form is lost, a name alone included |

### `start-a-shared-trip`

| Old test | Covered by |
| --- | --- |
| E2E-02: only a member reads a trip, and a deleted trip is gone | `trip-access`: nobody who is not on the trip can read or change anything in it; `trip-access`: every call on a deleted trip answers that the trip is gone |
| E2E-03: a new trip with an unsupported country, dates or budget is refused | `trip-setup`: the server refuses a new trip with an unsupported country, dates or budget |
| E2E-05: a created trip has a trip page with its details and actions | `trip-setup`: setup on an empty device lands on a shared trip and points the bottom bar at it |
| E2E-06: a trip without a budget shows no budget line | `trip-setup`: a trip set up without a budget has none |
| E2E-11: [guard] a device that holds nothing is not shown the trip | `trip-access`: a device that is not on the trip is sent to setup from every screen |
| E2E-12: the creator of a created trip removes a member | `members`: the creator removes one of two people with the same name, and nobody else |
| E2E-16: an expense is recorded on a created trip with no solo trip | `trip-page`: an expense on a trip of one is paid and owed by the creator in full |
| E2E-17: the creator opening their own link is not asked to join | `trip-page`: the creator opening their own link is not asked to join, also with the old link |
| E2E-19: the old link with no solo trip opens its trip page, not the join form | `trip-page`: the creator opening their own link is not asked to join, also with the old link |
| E2E-13: the trip page of a new trip shows its share link and copies it | `trip-page`: on a narrow phone the share link fits and copies in one tap |
| E2E-20: the app opens on the newest created trip | `trip-page`: the app opens on the newest created trip, and the bottom bar acts on the trip on screen, with Categories on the trip page only |
| E2E-21: the bottom bar acts on the trip on screen, with Categories on the trip page only | `trip-page`: the app opens on the newest created trip, and the bottom bar acts on the trip on screen, with Categories on the trip page only |
| E2E-28: setup on an empty device lands on a shared trip | `trip-setup`: setup on an empty device lands on a shared trip and points the bottom bar at it |
| E2E-30: a one-day trip and the largest budget are accepted | `trip-setup`: a one-day trip, the largest budget and dates far from today are accepted |
| E2E-32: dates far from today are accepted without a message | `trip-setup`: a one-day trip, the largest budget and dates far from today are accepted |
| E2E-38: a refused creation says so, keeps the input and can be sent again | `trip-setup`: a creation that fails says so, keeps the input and everything saved, and can be sent again |
| E2E-39: an unreachable server is reported and nothing is stored | `trip-setup`: a creation that fails says so, keeps the input and everything saved, and can be sent again |
| E2E-40: a device that cannot save sends nothing and says so | `trip-setup`: a device that cannot save sends nothing, says so and loses nothing |
| E2E-42: the browser warns before a filled setup form is lost | `trip-setup`: the browser warns before a filled setup form is lost, a name alone included |
| E2E-46: finishing setup on the opening screen updates the bottom bar at once and lists Categories on the trip page | `trip-setup`: setup on an empty device lands on a shared trip and points the bottom bar at it |

### `undo-a-settlement`

| Old test | Covered by |
| --- | --- |
| E2E-01: one of the two people undoes a payment and the history keeps it | `undo-settlement`: one of the two people undoes a payment on screen and both see it |
| E2E-02: the two people and the trip creator may settle and undo | `undo-settlement`: the two people and the trip creator settle and undo on screen |
| E2E-04: a person who is not on the trip, and an unknown settlement, change nothing | `undo-settlement`: an unknown settlement and one of another trip cannot be undone; `trip-access`: nobody who is not on the trip can read or change anything in it |
| E2E-07: a settlement recorded before the history reads and undoes | `undo-settlement`: a settlement from before the history shows on the viewer's own date with no recorder, and can be undone |
| E2E-19: an older settlement shows on the viewer's own date with no recorder | `undo-settlement`: a settlement from before the history shows on the viewer's own date with no recorder, and can be undone |
| E2E-20: the history stays in the trip currency after a refused country change | `undo-settlement`: an undone settlement still keeps the trip from moving under another currency |

### `warn-before-affecting-friends`

| Old test | Covered by |
| --- | --- |
| E2E-01: a new trip deletes the shared trip for everyone, after saying so | `trip-setup`: a new trip deletes nothing: the first one stays open to its friends and its creator |
| E2E-02: a server error on delete changes nothing, and a retry deletes | `trip-setup`: a creation that fails says so, keeps the input and everything saved, and can be sent again |
| E2E-03: an aborted delete changes nothing, and a retry deletes | `trip-setup`: a creation that fails says so, keeps the input and everything saved, and can be sent again |
| E2E-04: an unanswered delete is sent once, gives up, and changes nothing | `trip-setup`: two taps on Start tracking create one trip; `trip-setup`: a creation that fails says so, keeps the input and everything saved, and can be sent again |
| E2E-05: a refusal that does not say the trip is gone changes nothing | `trip-setup`: a creation that fails says so, keeps the input and everything saved, and can be sent again |
| E2E-06: a shared trip that is already gone does not block a new trip | `trip-setup`: an old shared trip that is already gone does not block a new one |
| E2E-07: a link stored after the solo warning stops the save and shows the shared warning | `trip-setup`: what another tab saves while the form is open or being sent is not touched |
| E2E-08: another link stored while the delete waits stops the save | `trip-setup`: what another tab saves while the form is open or being sent is not touched |
| E2E-09: without the server no trip is created and the solo data stays | `trip-setup`: a creation that fails says so, keeps the input and everything saved, and can be sent again |
| E2E-10 [guard]: broken storage deletes nothing and says so | `trip-setup`: a device that cannot save sends nothing, says so and loses nothing |
