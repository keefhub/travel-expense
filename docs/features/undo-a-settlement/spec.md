# Settlement History And Undo — Feature Specification

> Story: [story.md](story.md). Impact: [impact.md](impact.md). Design: docs/requirements/shared-money-design.md.
> Version 2 · 2026-12-29

## 1. Scenarios

The story's Gherkin scenarios are the acceptance criteria. They are not copied here; each is named and given the
test rows that prove it.

| Scenario (story.md) | Test rows |
| --- | --- |
| One of the two people involved undoes a settlement | E2E-01, E2E-11 |
| The two people involved and the trip creator can settle and undo | E2E-02, E2E-12 |
| A third member cannot settle or undo a settlement between two others | E2E-03, E2E-13 |
| A person who is not a member can neither see nor undo settlements | E2E-04, E2E-14 |
| An undo sent twice is applied once | E2E-05, E2E-06, E2E-15 |
| Undo cannot reach the server | E2E-16 |
| Settlements recorded before this change read the same | E2E-07, E2E-19 |
| A settlement is never shown under another currency | E2E-10, E2E-20, E2E-21 |

The story's assumptions are also proved: E2E-08 (11, 12), E2E-09 (9), E2E-17 (stale screen), E2E-18 (3), E2E-22 (16).

## 2. Decisions

The story's assumptions 1 to 16 bind as written and are not repeated.

- D1 — Three nullable columns on `Settlement` in one additive migration; existing columns and stored amounts stay, so old rows read the same. [human: intent §4]
- D2 — No new library, service, setting, page or screen; the history is part of the Balances screen. [human: intent §4]
- D3 — Settling is refused to anyone `maySettle` rejects, after the field checks and before the balance is looked at, so a third member is told who may do it. Undo checks it even on an undone entry. [auto]
- D4 — "Settle" is not shown (rather than shown disabled) on a line the viewer may not settle; "Undo" likewise. [auto]
- D5 — Undoing an undone entry answers 200 with the current data and changes nothing, so who undid it first is kept. [auto]
- D6 — A payment repeated with its retry key is matched against undone rows too: 200, nothing recorded. [human: intent §5]
- D7 — An undone settlement still fixes the trip currency and still makes a changed rate ask for confirmation, with the present sentence; `hasSettlement` is unchanged. [auto]
- D8 — An unknown settlement id, or another trip's, is 404 `{ error: "Settlement not found." }` with no code; entries are never deleted, so the app cannot produce it. [auto]
- D9 — A date is the calendar date on the viewer's own device, `YYYY-MM-DD`, as expense dates are written. [auto]
- D10 — A person no record names (left before names were kept, on no expense) shows "Former member", as `nameOf` answers. [auto]
- D11 — A failed undo keeps the confirmation open with its message, so the same button sends it again; "Cancel" drops it. [auto]
- D12 — While the screen waits for fresh data after a refused payment (`isStale`), "Undo" is disabled as "Settle" is; a confirmation already open stays usable, as a repeated undo changes nothing. [auto]
- D13 — One confirmation is open at a time; while an undo is being sent, the other "Undo" buttons are disabled and "Settle" is not, as the server takes one write at a time. [auto]
- D14 — `e2e/show-members-by-name.spec.ts` counts list items on the whole Balances page after a payment, so its row locator is narrowed to the balance lines; its assertions stay. The owner ruled that such an older test is replaced. [auto]

## 3. Contract

### Data

`prisma/schema.prisma`, model `Settlement`, gains:

- `recordedBy String?` — actor column (`actorOf`); null = not recorded.
- `undoneBy String?` — actor column.
- `undoneAt DateTime?` — set = undone; an undone row is never netted and never deleted.

Migration `prisma/migrations/20261230040000_add_settlement_history/migration.sql`: `ADD COLUMN` only, all nullable, no
default, no backfill.

`lib/types.ts`:

```ts
export interface SharedSettlement {
  id: string;
  fromId: string; // TRIP_CREATOR_ID or a participant id, as in BalanceLine
  fromName: string;
  toId: string;
  toName: string;
  amount: number; // trip currency, as stored
  recordedAt: string; // ISO 8601 instant (the row's createdAt)
  recordedByName?: string; // left out when not recorded
  undoneAt?: string; // ISO 8601 instant; left out unless undone
  undoneByName?: string; // present exactly when undoneAt is
}
```

`TripBalancesData` (in `lib/balances.ts`) gains `settlements: SharedSettlement[]`, newest first (`createdAt`
descending, then `id` descending), undone ones included. All names are current ones from `loadTripPeople`
(`nameOf`, `actorName`).

### Routes

All under `requireTripMember` first, with its present refusals.

- `GET /api/trips/[id]/balances` — 200 `TripBalancesData`. Any member.
- `POST /api/trips/[id]/settlements` — body and answers as today, the 200 being `TripBalancesData`. New: after the
  field checks, a caller `maySettle` rejects gets `refuse("not-your-settlement")`. A recorded row has
  `recordedBy = actorOf(member)`.
- `POST /api/trips/[id]/settlements/[settlementId]/undo` — new, no body, under `withTripLock`: guard; find the row by id
  within this trip (else D8); `maySettle` (else `refuse("not-your-settlement")`); if not yet undone set `undoneAt` and
  `undoneBy`; 200 `TripBalancesData`. A server fault is logged and answers 500
  `{ error: "Could not undo the settlement." }`.

`lib/tripErrors.ts` gains `not-your-settlement`: status 403, `error` and `message` both
"Only the two people involved or the trip creator can do this.", `leaves: null`.

### Visible text

On the Balances screen (`{from}`, `{to}`, `{name}` are names; `{amount}` is `formatMoney(amount, tripCurrency)`;
`{date}` is D9: of `recordedAt` in an entry and its confirmation, of `undoneAt` in "Undone by …"):

- Section heading (level 2): "Settlement history". Empty: "No settlements yet."
- Each entry, one list item: "{from} paid {to}", "{amount}", "{date}", "Recorded by {name}" (only when known) and, once
  undone, "Undone by {name} on {date}".
- Entry button, accessible name exactly "Undo" (older tests match any button whose name holds "Settle").
- Confirmation, `ConfirmPanel` in place of the entry, heading level 3, tone `danger`: title "Undo this settlement?";
  body "{from} paid {to} {amount} on {date}. Undoing it puts this amount back into the balances. The entry stays in
  the history as undone."; buttons "Yes, undo" and "Cancel".
- Undo failed with `no-reply` or `server-error`: "The undo could not be confirmed. Check your connection and try
  again." Any other failure that does not put the person out shows its `failure.message`.
- No history text holds the word "owes"; neither the empty line nor an entry is a `status` or `alert`.

### Screen behaviour

- The history is a section after the balances container (the element that directly holds the "Balances" heading), never
  inside it. It shows whenever the screen is ready, also when balances are incomplete or everyone is settled up.
- It comes with the balances from the one `useSharedTrip` load: a failed read shows `TripLoadState` with "Retry", an
  overtaken read changes nothing, and `setData` with an undo's reply overtakes an older read. No second request.
- A successful undo closes the confirmation, replaces the screen's data with the reply and clears any message above the
  balances. A confirmed removal or deletion goes to `reportFailure`.
- A confirmation closes when new data shows its entry undone.
- Long names wrap; an undone entry is told apart by its words, not by colour alone.

### Shared pieces

- `maySettle(actor: string, line: { fromId: string | null; toId: string | null }): boolean` in `lib/balances.ts` (new,
  pure): true when `actor` is `TRIP_CREATOR_ID`, or is `fromId` or `toId` (null read as `TRIP_CREATOR_ID`). The only
  statement of the rule. The routes pass `actorOf(member)`; the screen passes `viewer.optionId`.
- `loadBalancesReply(client, trip): Promise<TripBalancesData>` in `lib/tripLedger.ts` (new): the only builder of that
  reply, used by the three routes. Netting and history come from one read of the settlement rows.
- `undoSettlement(tripId, settlementId, auth): Promise<TripResult<TripBalancesData>>` in `lib/balances.ts` (new), with
  `timeoutMs: REPLY_TIMEOUT_MS`.
- `components/SettlementHistory.tsx` (new): the section, its "Undo" and its confirmation. No new hook or other file.
- Reused as they are: `ConfirmPanel`, `useSharedTrip`, `TripLoadState`, `useSubmitOnce`, `createPaymentRetry`,
  `requireTripMember`, `actorOf`, `withTripLock`, `loadTripPeople`, `isCurrencyFixed`, `formatMoney`, `localToday`
  (`lib/localDate.ts`, given the instant as a `Date`).

### Must not

- No delete, redo or edit of a settlement; no new package; no change to `decidePayment`, `isCurrencyFixed`,
  `hasSettlement`, netting arithmetic or local storage.
- No second copy of the "who may settle" rule and no second load of settlements.
- On screen: no DOM moved or replaced by hand, no patched browser globals, no module-level mutable state. State is
  React state.

## 4. Test rows

Terms. **S**: a shared trip to Singapore, SGD, 2026-10-01 to 2026-10-10, unnamed creator unless said. **D**: S with Ana
and Ben joined and an expense of 50 (or the stated amount) paid by Ana and owed by Ben. "Pays N" is
`POST …/settlements` Ben → Ana for N; the member named after "by" sends it. "Entry N" is the history entry of amount N.
"Unchanged" means `GET …/balances` as the creator returns the same body as before the action.

| ID | Scenario | Method | Start | Action | Expected |
| --- | --- | --- | --- | --- | --- |
| E2E-01 | One of the two… | e2e | D; Ben pays 20, then 5, by Ben (balance 25) | Ben undoes entry 20; Ana reads balances | Undo: 200; one line Ben owes Ana 45; `settlements` amounts `[5, 20]`; both `recordedByName` "Ben"; entry 20 has `undoneByName` "Ben" and an `undoneAt`; entry 5 has neither key. Ana's GET body deep-equals the undo reply |
| E2E-02 | The two people… | e2e | Three separate D with 30, each trip's creator named "Cara" | In one trip each, Ben, Ana and Cara (creator token): pays 30, then undoes it | Both 200 for each; after paying, no lines and `recordedByName` is that person; after undo, Ben owes Ana 30, one entry with `recordedByName` and `undoneByName` that person |
| E2E-03 | A third member… | e2e | D with 30, Dev joined; Ben pays 10 by Ben (balance 20) | As Dev: GET balances; pay 5; pay 500; pay 0; undo entry 10. Then add an expense of 8 paid by Ana and owed by Dev, and Dev pays Ana 8 | GET 200 with entry 10. Pay 5 and pay 500: 403 `{ error: "Only the two people involved or the trip creator can do this.", code: "not-your-settlement" }`. Pay 0: 400 `{ error: "Enter a valid amount greater than zero." }`. Undo: the same 403. Unchanged after these. Dev's own payment: 200, newest entry `recordedByName` "Dev" |
| E2E-04 | A person who is not… | e2e | D; Ben pays 20; Dev joined and then removed; a second trip T with one settlement of its own | On D: GET balances and undo entry 20 as removed Dev; undo with no token; undo with T's creator token. Then D's creator undoes T's settlement id, and the id `nope`, both on D's address | Dev GET and undo: 403, code `not-a-member`, no `settlements` key. No token and T's creator: 403 `not-a-member`. Both unknown ids: 404 with body exactly `{ error: "Settlement not found." }`. D and T unchanged |
| E2E-05 | An undo sent twice… | e2e | D; Ben pays 20 by Ben (balance 30) | Ana and Ben undo it at the same moment; then the creator undoes it again | All 200; one entry; its `undoneByName` and `undoneAt` are identical in all three replies and are Ana's or Ben's; balance 50 |
| E2E-06 | An undo sent twice… | e2e | D; Ben pays 20 with `retryKey` "k1"; Ben undoes it | Ben sends the same body with "k1" again; then pays 20 with "k2" | "k1": 200, one entry, still undone, balance 50. "k2": 200, two entries, only the newest not undone, balance 30 |
| E2E-07 | Settlements recorded before… | e2e | D; a `Settlement` row written straight to the database: Ben → Ana, 20, `createdAt` 2026-01-05T12:00:00.000Z, no other column | GET as the creator; Ana undoes it | GET: Ben owes Ana 30; entry names "Ben" → "Ana", amount 20, `recordedAt` "2026-01-05T12:00:00.000Z", no `recordedByName`, `undoneAt` or `undoneByName` key. Undo: 200, balance 50, `undoneByName` "Ana", still no `recordedByName` |
| E2E-08 | Story assumptions 11, 12 | e2e | D, unnamed creator; Ben pays 20 by Ben; Ben renames himself "Benji"; the creator removes him | Creator GET; creator undoes it | Entry: `fromName` and `recordedByName` "Benji" before and after. Undo: 200, line Benji owes Ana 50, `undoneByName` "Trip creator" |
| E2E-09 | Story assumption 9 | e2e | D; Ben pays 50 by Ben; then the expense's amount is edited to 10 | Ben undoes it | Before: Ana owes Ben 40. After: one line Ben owes Ana 10 |
| E2E-10 | …under another currency | e2e | D; Ben pays 20; Ben undoes it; the creator deletes the expense | Creator: `PATCH /api/trips/[id]` with destination Japan, S's dates and `fromCurrency` "SGD"; GET balances | PATCH 409 code `trip-currency-fixed`; GET: `tripCurrency` "SGD", no lines, one undone entry of amount 20 |
| E2E-11 | One of the two… | e2e | D; Ben pays 20 then 5; Ben's device | Open Balances; "Undo" on entry 20; "Cancel"; "Undo" again; "Yes, undo"; then open Balances on Ana's device | Entries in order SGD 5.00, SGD 20.00, each "Ben paid Ana" and "Recorded by Ben". Panel "Undo this settlement?" holds "Ben paid Ana SGD 20.00 on " and a `YYYY-MM-DD` date. After "Cancel" no undo request was sent. After confirm: "Ben owes Ana SGD 45.00"; entry 20 says "Undone by Ben on " a date and has no "Undo"; entry 5 has no "Undone" and keeps "Undo". Ana's screen shows the same line and entries |
| E2E-12 | The two people… | e2e | D with 30, creator named "Cara"; three runs, each a new trip, on Ben's, Ana's and Cara's device | "Settle" the line in full, then "Undo" the entry and "Yes, undo" | Each run: "Ben owes Ana SGD 30.00" returns; the entry shows "Recorded by {that person}" and "Undone by {that person}" |
| E2E-13 | A third member… | e2e | D with 40; Dev joined; an expense of 10 paid by Ana and owed by Dev; Ben pays 10 by Ben; Dev's device | Open Balances | Lines "Ben owes Ana SGD 30.00" (no "Settle" button) and "Dev owes Ana SGD 10.00" (one "Settle"); the history shows SGD 10.00 "Ben paid Ana" with no "Undo" button anywhere on the page |
| E2E-14 | A person who is not… | e2e | D with Dev joined; Ben pays 20; Dev's device, Balances open; second case: Ana's device, Balances open | Remove Dev through the API and reload Dev's page. Separately: remove Ana, then on her screen "Undo", "Yes, undo" | Both show "You have been removed from this trip.", no "Settlement history" and no "Ben paid Ana"; the settlement is not undone |
| E2E-15 | An undo sent twice… | e2e | D; Ben pays 20; Ana's device, Balances open showing it paid | Ben undoes through the API; Ana chooses "Undo", "Yes, undo" | The panel closes; one entry, "Undone by Ben on "; "Ben owes Ana SGD 50.00" |
| E2E-16 | Undo cannot reach… | e2e | D; Ben pays 20; Ben's device; the undo request is (1) aborted before the server, (2) delivered and its reply dropped, (3) answered by a stubbed 500, (4) let through | "Undo", then "Yes, undo" four times | After 1, 2 and 3 the panel stays open with "The undo could not be confirmed. Check your connection and try again."; after 1 the row is not undone in the database. After 4: panel closed, no message, one entry "Undone by Ben", "Ben owes Ana SGD 50.00" |
| E2E-17 | Stale screen (D12) | e2e | D; Ben pays 5; Ben's device; a "Settle" dialog open on the line | Ana pays 30 through the API; further `…/balances` reads are held; confirm the dialog for the full 45; then release | While held: the "This balance has changed. Nothing was recorded." message, and "Settle" and "Undo" both disabled. After release: both enabled, "Ben owes Ana SGD 15.00", two entries |
| E2E-18 | Story assumption 3 | e2e | S with Ana joined and no settlement; creator's device; the first balances read is a stubbed 500. Then add a USD 10 expense paid by Ana, owed by the creator, with no rate, and one database settlement creator → Ana 5 | Open Balances; "Retry"; after the additions, reload | After "Retry": heading "Settlement history" and "No settlements yet.". After reload: the incomplete-balances warning, and one entry SGD 5.00 with "Undo" |
| E2E-19 | Settlements recorded before… | e2e | D; a database row Ben → Ana 20 with `createdAt` 2026-01-05T23:30:00.000Z and no new column; Ana's device in time zone Asia/Singapore | Open Balances | Line "Ben owes Ana SGD 30.00"; entry "Ben paid Ana", "SGD 20.00", "2026-01-06", no "Recorded by", an enabled "Undo" |
| E2E-20 | …under another currency | e2e | D; Ben pays 20 by Ben; the creator deletes the expense; creator's device | `PATCH` the destination to Japan; open Balances | PATCH 409 `trip-currency-fixed`; the entry shows "SGD 20.00" and the page holds no "JPY" |
| E2E-21 | …under another currency | e2e | A JPY trip with Ana and Ben joined; database settlement rows Ben → Ana 500 and 333.33; Ben's device | Open Balances | Entries show "JPY 500" (not "JPY 500.00") and "JPY 333.33" |
| E2E-22 | Story assumption 16 | e2e | D with the two names each 50 letters with no space; a payment and its undo; Ana's device, viewport 360×740 | Open Balances, scroll to the entry | The entry is visible with "Undone by"; `document.documentElement.scrollWidth` is at most 360 |

## 8. Steps

### Step 1 — The server keeps the history, guards who settles, and undoes

- **Tests:** E2E-01, E2E-02, E2E-03, E2E-04, E2E-05, E2E-06, E2E-07, E2E-08, E2E-09, E2E-10
- **Depends on:** none
- **Files:**
  - change `prisma/schema.prisma`
  - add `prisma/migrations/20261230040000_add_settlement_history/migration.sql`
  - change `lib/types.ts`
  - change `lib/balances.ts`
  - change `lib/tripLedger.ts`
  - change `lib/tripErrors.ts`
  - change `app/api/trips/[id]/balances/route.ts`
  - change `app/api/trips/[id]/settlements/route.ts`
  - add `app/api/trips/[id]/settlements/[settlementId]/undo/route.ts`
  - add `e2e/undo-a-settlement.spec.ts`
  - change `e2e/support/sharedTrips.ts`
  - change `e2e/support/database.ts`
- **Risk:** high — a rule about who may change money records, and a database migration.
- **Verify:**
  - `npx playwright test e2e/undo-a-settlement.spec.ts -g "E2E-0[1-9]|E2E-10" --workers=1` → 10 passed
  - `npx playwright test e2e/022-settle-up-a-balance.spec.ts e2e/record-shared-money-once.spec.ts e2e/safety-batch-acceptance.spec.ts e2e/safety-batch-thermos-b2.spec.ts e2e/correct-shared-expenses.spec.ts e2e/keep-trip-details-current.spec.ts e2e/record-several-payers.spec.ts e2e/show-members-by-name.spec.ts e2e/keep-trip-access.spec.ts e2e/reliable-expense-entry.spec.ts e2e/shared-money-design.spec.ts e2e/safety-batch-design.spec.ts --workers=1` → all passed
- **Stop-if:** an older spec settles as a member who is neither person of the line nor the creator; or
  `loadTripBalances` is not the only path that nets stored settlements.
- **Notes:** `e2e/support/` files change only if a helper is shared by the new rows. The settlements route's handler is
  already long: move its field checks into a private function that returns the payment or a `Response`, so no function
  passes about 60 lines.

### Step 2 — The Balances screen shows the history and offers Settle and Undo to the right people

- **Tests:** E2E-11, E2E-12, E2E-13, E2E-14, E2E-15, E2E-16, E2E-17, E2E-18, E2E-19, E2E-20, E2E-21, E2E-22
- **Depends on:** Step 1
- **Files:**
  - add `components/SettlementHistory.tsx`
  - change `components/TripBalances.tsx`
  - change `lib/balances.ts`
  - change `e2e/undo-a-settlement.spec.ts`
  - change `e2e/show-members-by-name.spec.ts`
  - change `e2e/support/sharedTrips.ts`
  - change `e2e/support/database.ts`
  - change `REFERENCE.md`
- **Risk:** high — decides on screen who is offered to change money records.
- **Verify:**
  - `npx playwright test e2e/undo-a-settlement.spec.ts --workers=1` → 22 passed
  - `npx playwright test e2e/021-view-trip-balances.spec.ts e2e/022-settle-up-a-balance.spec.ts e2e/record-shared-money-once.spec.ts e2e/safety-batch-acceptance.spec.ts e2e/safety-batch-thermos-b2.spec.ts e2e/correct-shared-expenses.spec.ts e2e/keep-trip-details-current.spec.ts e2e/record-several-payers.spec.ts e2e/show-members-by-name.spec.ts e2e/start-a-shared-trip.spec.ts e2e/keep-trip-access.spec.ts e2e/shared-money-design.spec.ts --workers=1` → all passed
- **Stop-if:** `viewer.optionId` is not `TRIP_CREATOR_ID` for the creator and the participant id for a member; or an
  older test other than the one in D14 counts or matches something the history adds outside the balances container.
- **Notes:** D14's edit is `expectOneBalance` only: its rows are the balance lines, not every list item of the page.
  `TripBalances` is already well over 60 lines: split what it renders into smaller components in the same file.
  `REFERENCE.md`: add the undo route, `SettlementHistory`, the migration and its three columns; amend the lines for the
  settlements and balances routes (who may settle, the `settlements` reply), `lib/tripLedger.ts`, `lib/balances.ts`,
  `lib/tripErrors.ts` and `TripBalances`.

### Step 3 — thermos fix (Q0): one home for expense writes, refusals, the unconfirmed test and the date fields

- **Tests:** none
- **Depends on:** Step 2
- **Files:**
  - change `lib/expenseRecord.ts`
  - change `lib/expenseInput.ts`
  - change `lib/tripLedger.ts`
  - change `app/api/trips/[id]/expenses/route.ts`
  - change `app/api/trips/[id]/expenses/[expenseId]/route.ts`
  - change `lib/tripErrors.ts`
  - change `components/SharedExpenseDetail.tsx`
  - change `components/SettlementHistory.tsx`
  - change `components/TripFields.tsx`
  - change `components/TripSetupForm.tsx`
  - change `components/TripEditForm.tsx`
  - change `REFERENCE.md`
  - change `docs/requirements/shared-money-design.md`
- **Risk:** high — moves the code that writes money records.
- **Verify:**
  - `npm run typecheck` → exit 0
  - `npm run lint:new` → exit 0
  - `npx playwright test e2e/undo-a-settlement.spec.ts e2e/correct-shared-expenses.spec.ts e2e/record-several-payers.spec.ts e2e/record-shared-money-once.spec.ts e2e/reliable-expense-entry.spec.ts e2e/keep-trip-access.spec.ts e2e/020-attribute-an-expense-to-payer-and-split.spec.ts e2e/022-settle-up-a-balance.spec.ts --workers=1` → all passed
  - `npx playwright test e2e/start-a-shared-trip.spec.ts e2e/show-members-by-name.spec.ts e2e/keep-trip-details-current.spec.ts e2e/safe-country-change.spec.ts e2e/shared-money-acceptance.spec.ts e2e/shared-money-design.spec.ts e2e/safety-batch-design.spec.ts --workers=1` → all passed
- **Stop-if:** a file other than the two expense routes, `lib/expenseRecord.ts` and `lib/tripLedger.ts` uses
  `isDepartedShare`, `toPersonRows`, `toPayerWrite` or `EXPENSE_PEOPLE`; or the move cannot be made without a change
  of behaviour or of an e2e file.
- **Notes:** structure only: every status, body, stored row and visible text stays as it is, and no e2e file changes.
  No new module. `isDepartedShare` moves too, because `lib/tripLedger.ts` imports `lib/expenseRecord.ts`, which must
  not import it back. The routes keep the guard, the parsing, the checks (including `refusalOf` and the referential
  check) and the reply. Signatures other code depends on:
  - `createExpense(tx, tripId, input, people): Promise<ExpenseRow>`
  - `updateExpense(tx, row, next, people, { sendsShares, editedBy }): Promise<ExpenseRow>`
  - `parseRefusal(reason): Response`: `"too-large"` is `refuse("expense-amount-too-large")`, else `invalidExpense()`
  - `moneyRefusal(reason, currency): Response`: `whole-amount`, `whole-share` and `whole-paid` are 400 with
    `wholeAmountsMessage(currency)`, else `invalidExpense()`
  - `isUnconfirmed(failure: { kind: TripFailureKind }): boolean`: true for `no-reply` and `server-error`
  - `DateRangeFields({ startDate, endDate, errors, onChange })`, `onChange` giving both dates

  `SharedExpenseDetail` and `SettlementHistory` keep their own sentences. `lib/sharedTrip.ts` and `TripLoadState`
  test `no-reply` alone, a different question: leave them. In the design, amend only the `lib/expenseInput.ts` and
  `lib/expenseRecord.ts` lines under "Modules". In `REFERENCE.md`, amend the lines for the two expense routes,
  `lib/expenseRecord.ts`, `lib/expenseInput.ts`, `lib/tripErrors.ts` and `TripFields`.

Done when:

- `keepDeparted`, `replacePayers`, `replaceShares` and `writeExpense` are defined in no file under `app/`;
  `keepDeparted`, `replacePayers` and `replaceShares` are private to `lib/expenseRecord.ts`, and `writeExpense`'s
  rules are inside its `updateExpense`.
- `lib/expenseRecord.ts` exports `createExpense` and `updateExpense`; the POST route calls the first and the PATCH
  route the second, and neither route calls `.expense.create(`.
- `toPersonRows`, `toPayerWrite` and `EXPENSE_PEOPLE` are no longer exported.
- `isDepartedShare` is exported by `lib/expenseRecord.ts` only, and `lib/tripLedger.ts` imports it from there.
- The header comment of `lib/expenseRecord.ts` says it reads and writes stored expenses.
- `lib/expenseInput.ts` exports `parseRefusal` and `moneyRefusal`, and both expense routes use them.
- Neither expense route imports `wholeAmountsMessage` or names `"too-large"`, `"whole-amount"`, `"whole-share"` or
  `"whole-paid"`; the PATCH route's own money case is only `currency-fixed` and `below-fixed` to `members-changed`.
- `lib/tripErrors.ts` exports `isUnconfirmed`; `leavesTrip`, both places in `SharedExpenseDetail` and `messageOf`
  in `SettlementHistory` use it, and no other expression tests a failure for `"no-reply"` or `"server-error"`
  together.
- `components/TripFields.tsx` exports `DateRangeFields`; `TripSetupForm` and `TripEditForm` use it and no longer
  import `DateField`.
- No function or component this Step writes or changes is longer than about 60 lines: in particular the PATCH and
  POST handlers, and `TripSetupForm`, whose state and submit move to a hook in the same file as `useTripEdit` does.
- No function takes an argument only to write a result into it.
- The Step's commit touches nothing under `e2e/` and adds no file.

### Step 4 — thermos fix (R2): one actor id, a removed person on a new expense, one write in flight on Balances

- **Tests:** none
- **Depends on:** Step 3
- **Files:**
  - change `app/api/trips/[id]/participants/[participantId]/route.ts`
  - change `app/api/trips/[id]/expenses/route.ts`
  - change `lib/tripPeople.ts`
  - change `lib/expenseDraft.ts`
  - change `components/SharedExpenseForm.tsx`
  - change `components/SharedExpenseEditor.tsx`
  - change `components/TripBalances.tsx`
  - change `components/SettlementHistory.tsx`
  - change `REFERENCE.md`
  - add `e2e/shared-money-thermos-r2.spec.ts`
- **Risk:** high — touches who may rename whom, and the writing of money records.
- **Verify:**
  - `npm run typecheck` → exit 0
  - `npm run lint:new` → exit 0
  - `npx playwright test e2e/shared-money-thermos-r2.spec.ts --workers=1` → all passed
  - `npx playwright test e2e/undo-a-settlement.spec.ts e2e/022-settle-up-a-balance.spec.ts e2e/record-shared-money-once.spec.ts e2e/record-several-payers.spec.ts e2e/correct-shared-expenses.spec.ts e2e/show-members-by-name.spec.ts e2e/019-manage-trip-participants.spec.ts e2e/020-attribute-an-expense-to-payer-and-split.spec.ts --workers=1` → all passed
  - `npx playwright test e2e/reliable-expense-entry.spec.ts e2e/keep-trip-access.spec.ts e2e/safety-batch-acceptance.spec.ts e2e/safety-batch-thermos-b2.spec.ts e2e/shared-money-acceptance.spec.ts e2e/shared-money-design.spec.ts e2e/safety-batch-design.spec.ts --workers=1` → all passed
- **Stop-if:** an existing e2e test expects 400 from the expense `POST` for a person removed from the trip; or a successful
  reload of the members unmounts the record form, so that what was typed is lost.
- **Notes:** the refusal is `refuse("members-changed")` with its present text; no new code or sentence. The `POST`
  keeps 400 `{ error: "Invalid expense data." }` for an id that was never a member of this trip (the creator's record id
  included), which older tests expect. On the record screen the gone person leaves the split and the payers and the rest
  of what was typed stays; a gone single payer becomes the form's starting payer, the viewer, and the sentence asks for a
  check. A failed reload shows `TripLoadState` with "Retry", as on the edit screen, and an overtaken read changes nothing
  (`useSharedTrip`). The gone ids are dropped from the draft's React value: no DOM moved by hand, no patched browser
  globals, no module-level mutable state, and no remount of the form by a changing `key`. D13 stands: the line's "Settle"
  button stays enabled while an undo is being sent; only sending the settlement waits. In `REFERENCE.md`, amend the lines
  for the expense route, `lib/tripPeople.ts`, `lib/expenseDraft.ts`, `SharedExpenseForm`, `TripBalances` and
  `SettlementHistory`.

Done when:

- The participant route's `PATCH` takes the caller's id from `actorOf(member)`, imported from `lib/tripAccess.ts`, and the
  file no longer imports or names `TRIP_CREATOR_ID`; its statuses and bodies are unchanged.
- `loadTripPeople` in `lib/tripPeople.ts` returns `isFormer(id)`, true for an id with a `FormerMember` row of that trip,
  and no route queries `formerMember` itself for this refusal.
- The expense `POST` answers `refuse("members-changed")`, storing nothing, when some payer or share id is not current and
  every such id is former; with any other id that is not current it answers `invalidExpense()` as before.
- `lib/expenseDraft.ts` exports one pure function that drops from a draft the people no longer offered (ticked in the
  split, ticked as paying with their typed amounts, or chosen as the payer), and `SharedExpenseEditor` applies it to the
  draft it shows, checks and sends; the edit form's offered departed payer is kept.
- `SharedExpenseForm` builds its attribution options from the current `members` on each render, not from `useState`, and on
  a `members-changed` failure shows `result.failure.message` and calls `reloadStale()` of its `useSharedTrip`.
- `components/TripBalances.tsx` holds the only `useSubmitOnce` of the Balances screen and passes it to `SettlementHistory`,
  which does not call `useSubmitOnce`; so while one of the two writes is in flight the other's confirming button ("Settle" in the
  dialog, "Yes, undo" in the panel) is disabled, as are the "Undo" buttons while a settlement is being sent.
- No function or component this Step writes or changes is longer than about 60 lines; in particular the settle state and
  its submit leave the `TripBalances` component for a hook or function in the same file.
- `e2e/shared-money-thermos-r2.spec.ts` has these tests, each failing on the tree Step 3 leaves, with no `E2E-` id in a
  title:
  - A `POST` naming a removed member, once in the split and once as a payer, answers 409 with code `members-changed` and
    stores no expense; one naming `nobody` answers 400 `{ "error": "Invalid expense data." }`.
  - On a member's record screen, a ticked person is removed through the API and "Save expense" pressed: the
    `members-changed` sentence shows and not "Could not reach the server", that person is no longer offered, the typed
    amount stays, and "Save expense" again records the expense without them.
  - With an undo's reply held, the "Settle" dialog opened from a balance line has its "Settle" button disabled.
  - With a settlement's reply held and the dialog cancelled, the undo confirmation opened before it was sent cannot be
    confirmed, and no undo request is sent.
- No other file under `e2e/` changes.

## Version history

| Version | Date | Change |
| --- | --- | --- |
| 3 | 2026-12-29 | Step 3 added: thermos fix Q0, structure only (no earlier rule, test row, decision or Step changed) |
| 4 | 2026-12-30 | Step 4 added: thermos fix R2 (no earlier rule, test row, decision or Step changed) |
