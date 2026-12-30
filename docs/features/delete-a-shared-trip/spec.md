# Delete A Trip After A Warning — Feature Specification

> Story: [story.md](story.md). Impact: [impact.md](impact.md). Design: [docs/requirements/retire-solo-design.md](../../requirements/retire-solo-design.md).
> Version 2 · 2026-12-30

## 1. Scenarios

The story's Gherkin scenarios are the acceptance criteria.

| Scenario (story.md) | Test rows |
| --- | --- |
| The owner deletes a trip that was handed to them, and every member is told | E2E-01, E2E-02, E2E-03, E2E-16 |
| The warning names the balances that are still unsettled | E2E-04, E2E-07, E2E-14, E2E-15 |
| The warning still names who owes what when a rate is missing | E2E-05, E2E-06 |
| The owner cancels at the warning | E2E-08 |
| Someone who is not the owner cannot delete the trip | E2E-09, E2E-10, E2E-11 |
| The server cannot be reached when the owner deletes | E2E-12 |
| The owner confirms again after the reply to the first delete was lost | E2E-13 |

## 2. Decisions

- D1 — Only the owner deletes, by `requireTripOwner`; deleting is permanent and removes everything stored for the trip. [human: intent §2.4]
- D2 — A confirmed `trip-gone`, like a confirmed removal, also removes the old single creator link when it is that trip's. This replaces "a deleted trip keeps the link" of earlier slices and their tests; the server has confirmed the trip is gone, so intent §5 holds. [auto]
- D3 — `forgetCreatorAccess(tripId)` and `forgetAfterExit(viewer)` lose their `reason` argument, since both exits now forget the same things. [auto]
- D4 — The warning reads an owner-only `GET …/unsettled`; the balances reply and screen do not change. [auto]
- D5 — Expenses in the trip currency or with a usable rate are one group, in the trip currency, with recorded (not undone) payments taken off. Each currency without a rate is its own group in that currency, with no payments taken off and nothing offset between groups. Trip currency first, then codes in order; a group with no line is left out. [auto]
- D6 — One dialog with "Delete trip" and "Cancel" is the whole confirmation; the owner types nothing. Unsettled balances never block it. [auto]
- D7 — "Delete trip" in the dialog is disabled until this opening's read of the balances has succeeded. The balances are read once per opening, and again only by "Try again". [auto]
- D8 — A refused `owner-only` (read or delete) shows its sentence in the dialog; closing the dialog then reads the trip again, so the control disappears. [auto]
- D9 — A delete with no confirmed answer keeps the dialog and the access; pressing "Delete trip" again is the retry. The request has the usual time limit, since sending it again is safe. [auto]
- D10 — A delete refused `trip-gone` (the reply to an earlier one was lost) shows the trip page's existing "no longer available" state and forgets the trip; nothing else is shown. [auto]
- D11 — Success forgets the trip and goes to `/`, which opens whatever the device's home trip now is. [auto]
- D12 — Inside a dialog a long text box scrolls by itself; panels do not change. [auto]
- D13 — The CSV download is not offered in the warning (story, Deferred). [auto]

## 3. Contract

### Data

No migration, storage key or stored shape changes. The `ON DELETE CASCADE` foreign keys that exist remove a deleted trip's rows.

`lib/types.ts`:

```ts
export type UnsettledTotals = { currency: string; lines: BalanceLine[] };
export type TripUnsettled = { missingCurrencies: string[]; totals: UnsettledTotals[] };
```

### Routes

- `GET /api/trips/[id]/unsettled` (new): `requireTripOwner` first; 200 `TripUnsettled` (`missingCurrencies` as the balances reply gives them; `totals` per D5; line names are the current names, ordered by `compareBalanceLines`). Refusals: `owner-only`, `not-a-member`, `creator-left`, `trip-gone`. Failure: 500 `{ error: "Could not load the balances." }`. It writes nothing.
- `DELETE /api/trips/[id]`: exists and does not change (`requireTripOwner` under `withTripLock`, 200 `{ ok: true }`).

### Visible text

- Trip page, owner only: a `btn-text danger` button "Delete trip", after "New trip" and before "Back to home".
- Dialog title: "Delete this trip?". Buttons: "Delete trip" (tone `danger`) and "Cancel". Pending: "Working..."; "Cancel" disabled and Escape does nothing.
- Text box, first: "Deleting is permanent. The trip, its expenses and its balances are removed for everyone, and nobody can get them back."
- While reading: "Checking the balances..."
- Read failed: "The balances could not be loaded. {failure.message}" and a button "Try again".
- With `missingCurrencies`: "Balances are incomplete. Missing a rate for JPY, KRW." (the balances screen's sentence).
- With at least one line: "Still unsettled:", then one list item per line, "{from} owes {to} {CUR} {amount}" (`formatMoney` in the line's group currency). With none: neither.
- Delete failed: `failure.message` (no reply and server error: "Could not reach the server. Check your connection and try again."; `owner-only`: "Only the trip owner can do this.").

### Shared pieces

- `lib/balances.ts`, the one home of these: `getUnsettledTotals(expenses, tripCurrency, rates, settlements): TripUnsettled`, by calling `getTripBalances` once per group; `owesText(line)` ("Ben owes Ana ", with the trailing space); `balanceText(line, currency)` (`owesText` then `formatMoney`); `incompleteBalancesMessage(currencies)`; `fetchUnsettled(tripId, auth): Promise<TripResult<TripUnsettled>>` with `REPLY_TIMEOUT_MS`. `TripBalances` and `ConfirmSettleBalance` use `owesText` and keep their styled amount; `TripBalances` uses `incompleteBalancesMessage`.
- `lib/tripLedger.ts`: the one read of expenses, rates, settlements and people, and the one naming and sorting of lines, become private functions used by `loadBalancesReply` and the new `loadUnsettledReply(client, trip)`. A name a line lacks falls back to the name stored on an expense.
- `lib/sharedTrip.ts`: `deleteTrip(viewer: { tripId; auth }): Promise<TripResult<{ ok: true }>>` with `REPLY_TIMEOUT_MS`.
- `ConfirmBody` gains `scrollText?: boolean` (D12). `ConfirmDialog` always asks for it and does not expose it; `ConfirmPanel` never does.
- `components/DeleteTrip.tsx`: `{ viewer, reportFailure, reload }` from `useSharedTrip`. It holds the button and the dialog (`ConfirmDialog`), reads with `useNewestRead`, sends with `useSubmitOnce`, offers every failure to `reportFailure` first, and after success calls `forgetAfterExit(viewer)` and replaces the address with `/`. It does not import `lib/storage.ts`.
- `SharedTripHome` gains a slot `deleteTrip?: React.ReactNode`; `SharedTripView` fills it when `isOwner(viewer.optionId, data)`. `JoinTrip` passes none.
- Reused as they are: `requireTripOwner`, `loadTripPeople`, `findExpenses`, `getTripBalances`, `compareBalanceLines`, `formatMoney`, `REPLY_TIMEOUT_MS`.

### Must not

No new dependency, storage key, migration or environment variable; no file beyond the design's two `Adds:` (tests excepted). The components decide the owner only by `isOwner`, never by `viewer.role`. No second copy of the confirmation markup: `DeleteTrip` draws no confirm or cancel button. Client state lives in React: no DOM manipulation, patched globals or module-level mutable state. No function or component over about 60 lines; no mutable out-parameter.

## 4. Test rows

People are named as in the story; "F" is the founder's name given as `creatorName`. An "SGD trip" is destination Singapore, currency SGD. "The dialog" is the one titled "Delete this trip?". Devices: a founder holds a `createdTrips` entry, a member a `joinedTrips` entry.

| ID | Scenario | Method | Start | Action | Expected |
| --- | --- | --- | --- | --- | --- |
| E2E-01 | The owner deletes a trip… | e2e | Trip J, F "Ben", Chen and Ana joined, one expense Ben paid and owes in full; handed to Ana. Ana's `joinedTrips`: this trip, then another | Ana opens the trip page, presses "Delete trip", reads the dialog, confirms | Dialog shows the permanent sentence, no "Still unsettled:" and no "Balances are incomplete". After confirming the address is `/trips/{other token}`, `joinedTrips` holds only the other trip and `GET /api/trips/{id}` answers 404 `trip-gone` |
| E2E-02 | The owner deletes a trip… | e2e | As E2E-01. Ben's device: `createdTrips` this and another, `sharedTripLink` this. Chen's: `joinedTrips` this and another. A third device: `createdTrips` this, `sharedTripLink` another trip. Then Ana deletes by API | Each device opens `/trips/{this token}` | Each reads "This trip is no longer available.". Ben keeps only the other created trip and no `sharedTripLink`; Chen only the other joined trip; the third keeps its `sharedTripLink` and has `createdTrips` `[]` |
| E2E-03 | The owner deletes a trip… | e2e (API) [guard] | Trip with two members, one removed; an expense with two payers and two shares; a JPY expense with a saved rate on an SGD trip; a recorded and an undone payment. A second trip with one expense | The owner deletes the first | 200. The local database holds no `Participant`, `FormerMember`, `Expense`, `ExchangeRate` or `Settlement` with its `tripId`, and no `ExpenseShare` or `ExpensePayer` of its expenses. `GET /api/join/{token}` answers `link-invalid`. The second trip's expense is unchanged |
| E2E-04 | The warning names the balances… | e2e | SGD trip, F "Ana", Ben and Chen; Ana paid SGD 42.50: Ben 30.00, Chen 12.50 | Ana presses "Delete trip" | The dialog lists "Ben owes Ana SGD 30.00" then "Chen owes Ana SGD 12.50" under "Still unsettled:"; "Delete trip" and "Cancel" enabled; "Cancel" has focus |
| E2E-05 | The warning still names… | e2e | SGD trip, F "Ana", Ben and Chen; Ana paid SGD 30.00 owed by Ben, and JPY 1500 owed by Chen; no rate | Ana presses "Delete trip" | "Balances are incomplete. Missing a rate for JPY.", "Ben owes Ana SGD 30.00", "Chen owes Ana JPY 1500"; the dialog has no "SGD 1500"; both buttons enabled |
| E2E-06 | The warning still names… | e2e (API) | SGD trip, F "Ana", Ben, Chen. Ana paid SGD 30.00 owed by Ben and USD 10.00 owed by Chen; USD rate 1.5; Chen's payment of SGD 2.50 to Ana recorded. Then Ben paid JPY 1000 owed by Ana, and Chen paid KRW 5000 owed by Ana | Ana `GET …/unsettled` | `missingCurrencies` `["JPY","KRW"]`; `totals` in order: SGD [Ben→Ana 30, Chen→Ana 12.5], JPY [Ana→Ben 1000], KRW [Ana→Chen 5000] |
| E2E-07 | The warning names the balances… | e2e (API) | SGD trip, F "Ana", Ben; Ana paid SGD 20.00 owed by Ben; Ben's payment of 20.00 recorded | Ana reads `…/unsettled`; undoes the payment and reads again; removes Ben and reads again | First `{ missingCurrencies: [], totals: [] }`. Then one SGD line, `fromName` "Ben", `toName` "Ana", amount 20; the same after the removal |
| E2E-08 | The owner cancels at the warning | e2e | As E2E-04, on Ana's device; Ben joined by API and the test keeps his participant token for the membership read | Ana opens the dialog, presses "Cancel"; records by API SGD 5.00 more owed by Ben; opens again, presses Escape | The second opening shows "Ben owes Ana SGD 35.00". After both the dialog is closed, `createdTrips` is unchanged, the trip has its expenses and Ben's `GET /api/join/membership/{id}` answers 200 |
| E2E-09 | Someone who is not the owner… | e2e | Trip J, F "Ben", Ana and Chen joined, handed to Ana | Ana, Chen and Ben each open the trip page | Ana has one button "Delete trip"; Chen and Ben (the former owner) have none, after the page has loaded |
| E2E-10 | Someone who is not the owner… | e2e | Trip J, F "Ana", Ben joined; Ana has the dialog open with the balances read | Ben is made owner by API; Ana confirms; then presses "Cancel" | "Only the trip owner can do this." in the open dialog; `createdTrips` still holds the trip and `GET` of the trip with Ana's token answers 200. After "Cancel" the page has no "Delete trip" button |
| E2E-11 | Someone who is not the owner… | e2e (API) | Trip J with Ben and Chen; another trip X | `DELETE` and `GET …/unsettled` on J with no token, X's creator token, and Chen's token; hand J to Ben, both again with J's creator token; Ben deletes; Ben reads `…/unsettled` | 403 `{ error: "Not authorized.", code: "not-a-member" }` twice for no token and for X; 403 `owner-only` for Chen and the former owner; no reply holds "Japan" and the trip stays. Delete 200; the last read 404 `trip-gone` |
| E2E-12 | The server cannot be reached… | e2e | Trip J, F "Ana", dialog open and read | The `DELETE` is aborted and Ana confirms; then it answers 500 and Ana confirms; then it passes and Ana confirms | Both failures show "Could not reach the server. Check your connection and try again." with the dialog open, "Delete trip" enabled and `createdTrips` unchanged. The third lands on `/` with `createdTrips` `[]` |
| E2E-13 | The owner confirms again… | e2e | Ana's device: a solo `trip`, `createdTrips` this and another, `sharedTripLink` this. The first `DELETE` reaches the server and its reply is aborted | Ana confirms, then presses "Delete trip" in the dialog again | First the unreachable sentence; then "This trip is no longer available.", no dialog and no other alert. `createdTrips` holds only the other trip, `sharedTripLink` is gone, the solo `trip` is unchanged |
| E2E-14 | The warning names the balances… | e2e | As E2E-04; the `unsettled` read is held, then aborted, then allowed | Ana presses "Delete trip", waits, presses "Try again" | While held: "Checking the balances...", "Delete trip" disabled. After the abort: "The balances could not be loaded. Could not reach the server. Check your connection and try again.", still disabled. After "Try again": both lines, enabled |
| E2E-15 | The warning names the balances… | e2e, 375×667 | SGD trip, F "Ana", 20 members who each owe Ana SGD 1.00 | Ana presses "Delete trip" | 20 list items; the text box scrolls (`scrollHeight` > `clientHeight`); both dialog buttons are inside the viewport without scrolling; no horizontal scroll |
| E2E-16 | The owner deletes a trip… | e2e | Trip J, F "Ana", dialog read; the `DELETE` is held | Ana double-clicks "Delete trip", presses Escape, then the request is released | "Working..." with "Cancel" disabled and the dialog still open; exactly one `DELETE` was sent; Ana lands on `/` |

## 8. Steps

### Step 1 — The owner can read what is still unsettled

- **Tests:** E2E-03, E2E-06, E2E-07, E2E-11
- **Depends on:** none
- **Files:**
  - add `app/api/trips/[id]/unsettled/route.ts`
  - change `lib/types.ts`
  - change `lib/balances.ts`
  - change `lib/tripLedger.ts`
  - change `components/TripBalances.tsx`
  - change `components/ConfirmSettleBalance.tsx`
  - add `e2e/delete-a-shared-trip.spec.ts`
  - change `e2e/support/sharedTrips.ts`
- **Risk:** high — a new route that shows a trip's debts, and the ledger the balances are built from.
- **Verify:**
  - `npx playwright test e2e/delete-a-shared-trip.spec.ts --workers=1 -g "E2E-03|E2E-06|E2E-07|E2E-11"` → 4 passed
  - `npx playwright test e2e/021-view-trip-balances.spec.ts e2e/022-settle-up-a-balance.spec.ts e2e/undo-a-settlement.spec.ts e2e/record-several-payers.spec.ts e2e/shared-money-acceptance.spec.ts e2e/shared-money-design.spec.ts e2e/safety-batch-design.spec.ts e2e/retire-solo-design.spec.ts --workers=1` → all passed
- **Stop-if:** E2E-03 finds a row left behind (a cascade is missing and needs a migration); or an older balances test needs a changed assertion.

### Step 2 — A device told that a trip is gone forgets every access to it

- **Tests:** E2E-02
- **Depends on:** Step 1
- **Files:**
  - change `lib/deviceTrips.ts`
  - change `lib/membership.ts`
  - change `hooks/useSharedTrip.ts`
  - change `components/ManageParticipants.tsx`
  - change `e2e/delete-a-shared-trip.spec.ts`
  - change `e2e/keep-trip-access.spec.ts`
  - change `e2e/start-a-shared-trip.spec.ts`
  - change `e2e/support/sharedTrips.ts`
- **Retires:**
  - replace `e2e/keep-trip-access.spec.ts` "E2E-26: the creator of a deleted trip is told it is gone and keeps the link" — D2
  - replace `e2e/start-a-shared-trip.spec.ts` "E2E-09: a deleted trip leaves the created trips, and the old link is kept" — D2
- **Risk:** high — discards a stored creator token.
- **Verify:**
  - `npx playwright test e2e/delete-a-shared-trip.spec.ts --workers=1 -g "E2E-02"` → 1 passed
  - `npx playwright test e2e/keep-trip-access.spec.ts e2e/start-a-shared-trip.spec.ts e2e/hand-over-a-trip.spec.ts e2e/warn-before-affecting-friends.spec.ts e2e/safety-batch-acceptance.spec.ts e2e/018-switch-between-multiple-trips.spec.ts e2e/retire-solo-design.spec.ts --workers=1` → all passed
- **Stop-if:** a creator's access can be forgotten on anything but a reply whose code `leavesTrip` accepts; or a test other than the two retired needs the old link kept.
- **Notes:** `removeSharedTripLink(tripId)` already removes the link only when it is that trip's (boundary B7: called from `lib/deviceTrips.ts` alone).

### Step 3 — The owner deletes the trip from its page after the warning

- **Tests:** E2E-01, E2E-04, E2E-05, E2E-08, E2E-09, E2E-10, E2E-12, E2E-13, E2E-14, E2E-15, E2E-16
- **Depends on:** Step 2
- **Files:**
  - add `components/DeleteTrip.tsx`
  - change `lib/sharedTrip.ts`
  - change `components/ConfirmPanel.tsx`
  - change `components/ConfirmDialog.tsx`
  - change `components/SharedTripHome.tsx`
  - change `components/SharedTripView.tsx`
  - change `features/OVERVIEW.md`
  - change `REFERENCE.md`
  - change `e2e/delete-a-shared-trip.spec.ts`
  - change `e2e/support/sharedTrips.ts`
- **Risk:** high — an irreversible action offered by ownership, and it discards a stored token.
- **Verify:**
  - `npx playwright test e2e/delete-a-shared-trip.spec.ts --workers=1` → 16 passed
  - `npx playwright test e2e/hand-over-a-trip.spec.ts e2e/019-manage-trip-participants.spec.ts e2e/start-a-shared-trip.spec.ts e2e/017-join-a-shared-trip-via-link.spec.ts e2e/keep-trip-details-current.spec.ts e2e/safety-batch-acceptance.spec.ts e2e/retire-solo-design.spec.ts --workers=1` → all passed
- **Stop-if:** `ConfirmBody` or `ConfirmDialog` is not as hand-over-a-trip left it (no `confirmDisabled`, or a panel would change).
- **Notes:** `features/OVERVIEW.md` §2: "Only the trip owner can delete a shared trip. Deleting is permanent, removes it for everyone, and first names any unsettled balances." `REFERENCE.md`: the new route, component and shared functions, and that a deleted trip now also loses the old link. Replace the two **Teardown** sentences of `REFERENCE.md` (the only deletion trigger is a new trip; no "delete this trip" action) with: a shared trip is deleted only by its owner, from the trip page, and the cascades remove its rows.
