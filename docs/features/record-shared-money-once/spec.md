# Payments And Splits Recorded Once And Complete — Feature Specification

> Story: [story.md](story.md). Impact: [impact.md](impact.md). Design: docs/requirements/safety-batch-design.md.
> Version 2 · 2026-12-29

## 1. Scenarios

The story's Gherkin scenarios are the acceptance criteria. They are not copied here; each is named and given the
test rows that prove it.

| Scenario (story.md) | Test rows |
| --- | --- |
| A member edits a split that includes a person who has left | E2E-12, E2E-13, E2E-14, E2E-15, E2E-19, E2E-20 |
| Two payments for the same balance are sent at the same moment | E2E-01, E2E-02, E2E-09, E2E-11 |
| A payment is sent again after its reply was lost | E2E-03, E2E-04, E2E-06, E2E-07, E2E-08 |
| Two equal part payments made one after the other are both recorded | E2E-05 |
| Two members change the same split at the same moment | E2E-16, E2E-22 |
| A person leaves while their share is being edited | E2E-17, E2E-18, E2E-21 |
| A person removed from the trip tries to record money | E2E-10 |

## 2. Decisions

The story's Assumptions 1 to 22 hold as written and keep their tags there. The lines below settle what they leave open.

- D1 — A payment is recognised as sent again only by a retry key stored with it, never by amount or time. [human: intent §4]
- D2 — The key is optional in the request, so a balances page opened before the release can still settle. [auto]
- D3 — A key already stored for the same two people and amount answers the current balances and records nothing; a stored key with anything else is a plain 400. [auto]
- D4 — The screen keeps a key until it receives fresh balances; a failed attempt never drops it. [auto]
- D5 — Any amount above what is outstanding when the request arrives, including when nothing is outstanding or a rate is now missing, answers "balance changed" in place of today's "more than the outstanding balance" reply. The dialog's own check of a too-large entry is unchanged. [auto]
- D6 — A departed share always converts on its own rounding and the remainder goes to the last current share, or to the payer's credit when there is none, so a departed person's figure may move by one cent at the moment they leave, but not at an edit. [auto]
- D7 — A split save carries the whole split, so a page opened before the release, which leaves departed shares out, is refused with "members changed" rather than obeyed. [auto]
- D8 — A payer or new share that names anyone not on the trip now answers "members changed", which includes ids that were never on it. [auto]
- D9 — Each press of "Edit split" takes the member options, the departed/current partition and the editor's values from the latest loaded expense and participants, so "Cancel" discards what was typed and a reload is never edited from old values. [auto]
- D10 — The departed-share and "amounts must add up to the total" texts are not reworded; a departed row shows only the name and amount. [auto]
- D11 — An expense that already holds two departed rows for one person (a past double save) cannot be re-split, nor its payer changed, and keeps what it has, since Assumption 18 repairs nothing. [auto: narrows story]
- D12 — Recording a new expense does not take the trip lock: it cannot make a payment exceed what was outstanding in either order. [auto]

## 3. Contract

### Data

- `Settlement.retryKey String?` with `@@unique([tripId, retryKey])`, added by
  `prisma/migrations/20261229000000_add_settlement_retry_key/migration.sql` (one nullable column, one unique index).
  Existing rows and the live code leave it null, and null values never collide. No other stored shape changes, in the
  database or in the browser.
- A **departed share** is an `ExpenseShare` row with `participantId` null and `participantIdSnapshot` not null. The
  trip creator's share has both null and is never departed.

### Routes

All three check membership first (`requireTripMember`, on the transaction) and do their reads and writes inside
`withTripLock`. A non-member gets the existing `trip-gone` or `not-a-member` reply and nothing changes.

`POST /api/trips/[id]/settlements`, body `{ fromId, toId, amount, retryKey? }`. In this order:

1. Membership.
2. The existing field checks and their 400 replies, including "Enter a valid amount greater than zero." for an amount
   that rounds to 0 cents, answered before `decidePayment` runs. `retryKey`, when present, must be a string of 1 to 100
   characters, else 400 `{ "error": "Invalid settlement." }`.
3. `decidePayment` (below): `record` writes the row with the key and answers 200; `repeat` writes nothing and answers
   200; `key-reused` answers 400 `{ "error": "Invalid settlement." }`; `balance-changed` answers
   `refuse("balance-changed")`. Both 200 replies have today's shape, `{ balances, tripCurrency }`, with current balances.

`PATCH /api/trips/[id]/expenses/[expenseId]`, body `{ payerParticipantId, shares }` where `shares` is the whole split:
departed shares at their stored amounts plus the current members' shares. In this order:

1. Membership, then the expense lookup (404 as today).
2. The existing shape checks on the body, including the duplicate-person check.
3. `checkSplitChange` (below): `members-changed` answers `refuse("members-changed")`.
4. The existing sum check against the stored amount (400 "Invalid expense data.").
5. Departed rows are left untouched; only the other rows are deleted and recreated from the non-departed entries, with
   the payer. The 200 reply keeps its shape and lists every share.

`DELETE /api/trips/[id]/participants/[participantId]`: same replies as today, under the lock.

`GET /api/trips/[id]/balances`: same shape; it reads through `loadTripBalances` and takes no lock.

### Refusals (`lib/tripErrors.ts`)

| Code | Status | `error` and `message` | `leaves` |
| --- | --- | --- | --- |
| `balance-changed` | 409 | "This balance has changed. Nothing was recorded." | null |
| `members-changed` | 409 | "The people on this trip have changed. Nothing was saved. Check the split and save again." | null |

### Screens and visible text

The two messages above are the only new text.

- **Balances.** While a settlement is in flight the dialog's "Settle" button is disabled and a second tap sends nothing.
  After `balance-changed` the dialog closes, the message shows as `role="alert"` above the balances, and the screen
  calls `reload()`. The message stays until a later settlement succeeds. If that reload fails, the existing
  `TripLoadState` shows with "Retry", and the message is still shown after a successful retry. Other failures behave as
  today. An older read that answers late is ignored (`useSharedTrip`).
- **Expense details.** After `members-changed` the screen calls `reload()`, leaves edit mode and shows the message as
  `role="alert"` in view mode. It stays visible, above the "Edit split" button and then in the editor, until the next
  press of "Save split"; "Cancel" does not clear it. If that reload fails, `TripLoadState` shows with "Retry" (the
  message need not survive it). Other failures keep the editor and what was typed, as today.
- **Split editor.** Under "Split among", each departed share is a row with its name and amount (two decimals, mono), with
  no checkbox and no input, inside the same block as the "Split among" label. Departed rows come after the current
  members' rows. Current members' rows divide only the
  remainder. A departed person is never a payer option. With nothing left to divide, a save with no current member
  selected is allowed. When the editor opens, the members selected are those holding a share on the expense.

### Balance rounding

In `getTripBalances`, `BalanceExpenseInput.shares[]` gains `departed?: boolean`. A departed share is
`round(shareCents / totalCents × convertedTotalCents)`. The last share that is **not** departed takes the converted
total less all other shares. When every share is departed, the payer is credited the sum of the departed shares instead
of the converted total. An expense with no departed share gives the same result as today.

### Shared pieces

New, at the design's paths:

- `lib/tripLock.ts`: `withTripLock<T>(client: PrismaClient, tripId: string, run: (tx: Prisma.TransactionClient) =>
  Promise<T>): Promise<T>`. One interactive transaction, `maxWait` and `timeout` 10 000 ms, that first selects the trip
  row `FOR UPDATE`. A missing row is not an error.
- `lib/tripLedger.ts`: `loadTripBalances(client: Prisma.TransactionClient, trip: Trip): Promise<TripBalancesResult>`
  (the loading and netting now copied in the balances and settlements routes, shares ordered by `id`), and
  `isDepartedShare(share): boolean`, the one test of the definition above.
- `lib/paymentRetry.ts`: `createPaymentRetry(): { keyFor(payment: { fromId: string | null; toId: string | null;
  amount: number }): string; clear(): void }`. The same balance and amount in cents gets the same key until `clear()`;
  keys come from `crypto.randomUUID()`.

The one home of each rule:

- `decidePayment(payment: { fromId; toId; amount }, stored: { fromId; toId; amount } | null, balances:
  TripBalancesResult): { ok: true; action: "record" | "repeat" } | { ok: false; reason: "key-reused" |
  "balance-changed" }` in `lib/balances.ts`. `stored` is the settlement already holding the request's key.
- `checkSplitChange(departed: { participantId: string; amount: number }[], change: { payerParticipantId: string | null;
  shares: { participantId: string | null; amount: number }[] }, currentIds: string[]): { ok: true } |
  { ok: false; reason: "members-changed" }` in `lib/sharedExpenses.ts`. It refuses when a departed share is missing
  from `shares` or differs by a cent or more, or when the payer or any other share names an id not in `currentIds`
  (null, the creator, is always current).

Also new in `lib/sharedExpenses.ts`: `partitionShares(shares: SharedExpenseShare[], options: AttributionOption[]):
{ departed: SharedExpenseShare[]; current: SharedExpenseShare[] }` and `remainingAmount(total: number, fixedShares:
{ amount: number }[]): number` (computed in cents). `validateAttribution` takes an optional last argument that allows an
empty selection; only the detail screen passes it, and only when departed shares leave nothing to divide.
`AttributionFields` gains optional `fixedShares: { name: string; amount: number }[]`; its `totalAmount` is then the
remainder. `ConfirmSettleBalance` gains `pending: boolean`. `SettleBalanceInput` gains `retryKey?: string`.

Reused: `requireTripMember`, `refuse`, `useSharedTrip`, `useSubmitOnce` (replaces the `useRef` guards of
`TripBalances` and `SharedExpenseDetail`), `tripRequest`, `getTripBalances`, `calculateEvenSplit`, `toSharesPayload`.

### Must not

No new route, dependency, environment variable or browser storage key. No change to who may settle or edit. No timeout
added to settling or saving. No change to the new-expense route or form. No repair of stored rows. Client code must not
patch browser globals, move rendered DOM by hand, keep the retry keys in module-level or stored state, or re-seed an
open editor with an effect.

## 4. Test rows

Every trip is a new shared trip in SGD, set up through the API. Participants are joined as "Ana", "Ben", "Chen".
Shorthand:

- **D20:** Ana and Ben joined; expense SGD 20.00 paid by Ana, share Ben 20.00, so "Ben owes Ana SGD 20.00".
- **S30:** all three joined; expense SGD 30.00 paid by Ana, shares Ana, Ben, Chen 10.00 each.
- **U10:** all three joined; rate USD 1.35 (exchange-rates PUT); expense USD 10.00 paid by Ana, shares in the order Ana
  3.33, Ben 3.33, Chen 3.34; then Chen is removed.

"Settles N" means: opens "Settle" on the balances screen, fills "Amount to settle" with N and presses "Settle". "Lost
reply" means the settlements request reaches the server and its response is then aborted in the browser.

| ID | Scenario | Method | Start | Action | Expected |
| --- | --- | --- | --- | --- | --- |
| E2E-01 | Two payments at once | e2e | Five separate D20 trips | On each, two settlement POSTs of 20 (Ana's token and Ben's, different retry keys) sent together | Statuses are one 200 and one 409 every time; the 409 body has `code` "balance-changed" and `error` "This balance has changed. Nothing was recorded."; balances `lines` is empty |
| E2E-02 | Two payments at once | e2e | D20; Ana's and Ben's browsers, both on balances with the dialog open at 20.00 | Both press "Settle" together | Both show "Everyone is settled up." and no "owes" row; exactly one shows the alert "This balance has changed. Nothing was recorded."; the other shows no alert in the screen |
| E2E-03 | Sent again after a lost reply | e2e | D20; Ben on balances; the first settlement gets a lost reply | Ben settles 20.00, sees "Could not reach the server", then settles 20.00 again | "Everyone is settled up.", no alert in the screen; balances `lines` is empty; both requests carried the same non-empty `retryKey` |
| E2E-04 | Sent again after a lost reply | e2e | As E2E-03 | Ben settles 5.00 (lost reply), then 5.00 again | "Ben owes Ana SGD 15.00" on screen and after a reload; both requests carried the same `retryKey` |
| E2E-05 | Two equal part payments | e2e | D20; Ben on balances | Ben settles 5.00, sees 15.00, settles 5.00 again | "Ben owes Ana SGD 10.00" after a reload; the two requests carried different, non-empty `retryKey`s |
| E2E-06 | Sent again after a lost reply | e2e | D20; Ben on balances; the first settlement gets a lost reply | Ben settles 5.00 (lost), then settles 7.00 | "Ben owes Ana SGD 8.00"; the two `retryKey`s differ |
| E2E-07 | Sent again after a lost reply | e2e | D20; Ben on balances; the first settlement gets a lost reply | Ben settles 5.00 (lost), reloads the page (shows 15.00), settles 5.00 | "Ben owes Ana SGD 10.00"; the two `retryKey`s differ |
| E2E-08 | Sent again after a lost reply | e2e | D20 | As Ben, POST in turn: 20 with key "k1"; the same again; 5 with key "k1"; 5 with key "" | 200 with empty `lines`; 200 with empty `lines`; 400 "Invalid settlement."; 400 "Invalid settlement."; balances stay empty |
| E2E-09 | Two payments at once | e2e | D20; Ben on balances; then, with the dialog open, 5.00 is settled by API and balances GETs are stubbed to 500 until "Retry" | Ben settles 20.00 (his line is out of date), then presses "Retry" | First "This trip could not be loaded. The server had a problem. Try again." with "Retry"; after it, "Ben owes Ana SGD 15.00" with the alert "This balance has changed. Nothing was recorded." |
| E2E-10 | Removed person [guard] | e2e | D20; Ben on balances with the dialog open; Ben is then removed by the creator | Ben presses "Settle" | "You have been removed from this trip."; balances read by the creator still show one line, Ben owes Ana 20 |
| E2E-11 | Two payments at once | e2e | D20; Ben on balances; the settlements request is held for 1 s before continuing | Two click events reach the dialog's "Settle" in the same tick | While the request is held, the dialog's "Settle" is disabled; exactly one settlement request is sent; then "Everyone is settled up." |
| E2E-12 | Split with a departed person | e2e | U10 | Ana opens balances | Rows "Ben owes Ana SGD 4.49" and "Chen owes Ana SGD 4.51" |
| E2E-13 | Split with a departed person | e2e | All three joined; rate USD 1.35; expense USD 10.00 paid by the creator, shares Ana 3.33, Ben 3.33, Chen 3.34; all three are then removed | The creator opens balances | Rows "Ana owes Trip creator SGD 4.50", "Ben owes Trip creator SGD 4.50", "Chen owes Trip creator SGD 4.51" |
| E2E-14 | Split with a departed person | e2e | S30; Chen removed; Ana on the expense | "Edit split": sees Chen 10.00 with no "Chen" checkbox and no "Chen share" input; chooses "Even"; "Save split" | The view split lists Ana 10.00, Ben 10.00, Chen 10.00, also after a reload; balances show "Ben owes Ana SGD 10.00" and "Chen owes Ana SGD 10.00" |
| E2E-15 | Split with a departed person | e2e | U10; Ana on the expense | "Edit split": unticks "Ben", fills "Ana share" 6.66, "Save split" | View split is Ana 6.66, Chen 3.34; balances are the single row "Chen owes Ana SGD 4.51" |
| E2E-16 | Two split changes at once | e2e | Twenty S30 expenses | As the creator, on each, two PATCHes sent together: (payer Ana; Ana 30.00) and (payer Ben; Ben 15.00, Chen 15.00) | Both answer 200; each stored expense is exactly one of the two, payer and shares, with shares adding to 30.00 |
| E2E-17 | Leaves while being edited | e2e | S30; Ana on the expense, "Edit split" open; then Chen is removed | Ana fills "Ana share" 5.00 and "Chen share" 15.00, "Save split" | The alert "The people on this trip have changed. Nothing was saved. Check the split and save again."; no "Save split" button; split shows 10.00 three times, payer Ana; the API shows the same; "Edit split" then shows Chen 10.00 with no "Chen" checkbox |
| E2E-18 | Leaves while being edited | e2e | S30; Chen removed | As the creator, PATCH in turn (payer Ana unless said): without Chen (Ana 15, Ben 15); Chen 5 (Ana 15, Ben 10); Chen 10, payer Chen (Ana 10, Ben 10); Ana 10, Ben 10, Chen 10 plus an unknown id at 0; Chen 10, Ana 10, Ben 5 | The first four answer 409 with `code` "members-changed"; the fifth answers 400 "Invalid expense data."; the stored expense is unchanged |
| E2E-19 | Split with a departed person | e2e | All three joined; expense SGD 30.00 paid by Ana, one share Chen 30.00; Chen removed; Ana on the expense | "Edit split" (no member is ticked), selects payer "Ben", "Save split" | No alert; payer Ben; the split is only Chen 30.00 |
| E2E-20 | Split with a departed person | e2e | S30; Chen removed; Ana on the expense | "Edit split": fills "Ana share" 15.00 and "Ben share" 15.00, "Save split"; then 5.00 and 15.00, "Save split" | First "The amounts must add up to the total." and no PATCH; then saved: Ana 5.00, Ben 15.00, Chen 10.00 |
| E2E-21 | Leaves while being edited | e2e | As E2E-17, and expense GETs are stubbed to 500 from before "Save split" until "Retry" | Ana fills "Ana share" 5.00 and "Chen share" 15.00, "Save split", then "Retry" | "This trip could not be loaded. The server had a problem. Try again." with "Retry"; after it, the split shows 10.00 three times and "Edit split" |
| E2E-22 | Two split changes at once [guard] | e2e | S30; Ana on the expense; the PATCH is held for 1 s before continuing | "Edit split", "Even", then two click events reach "Save split" in the same tick | Exactly one PATCH is sent; the view shows 10.00 three times |

## 8. Steps

### Step 1 — A payment is recorded once, under the trip lock

- **Tests:** E2E-01, E2E-02, E2E-03, E2E-04, E2E-05, E2E-06, E2E-07, E2E-08, E2E-09, E2E-10, E2E-11
- **Depends on:** none
- **Files:**
  - add `prisma/migrations/20261229000000_add_settlement_retry_key/migration.sql`
  - change `prisma/schema.prisma`
  - add `lib/tripLock.ts`
  - add `lib/tripLedger.ts`
  - add `lib/paymentRetry.ts`
  - change `lib/tripErrors.ts`
  - change `lib/balances.ts`
  - change `app/api/trips/[id]/settlements/route.ts`
  - change `app/api/trips/[id]/balances/route.ts`
  - change `components/TripBalances.tsx`
  - change `components/ConfirmSettleBalance.tsx`
  - add `e2e/record-shared-money-once.spec.ts`
- **Risk:** high — database change and the "one payment per balance" safety fact of impact.md
- **Verify:**
  - `npx playwright test e2e/record-shared-money-once.spec.ts -g "E2E-01|E2E-02|E2E-03|E2E-04|E2E-05|E2E-06|E2E-07|E2E-08|E2E-09|E2E-10|E2E-11" --workers=1` → 11 passed
  - `npx playwright test e2e/021-view-trip-balances.spec.ts e2e/022-settle-up-a-balance.spec.ts e2e/keep-trip-access.spec.ts e2e/safety-batch-design.spec.ts --workers=1` → all passed
- **Stop-if:** the database the tests run on does not have the new migration applied (`playwright.config.ts` applies it only to a localhost database); or, with the lock in place, E2E-01 still records both payments.
- **Notes:** Move the two routes' copied loading into `loadTripBalances`; neither keeps its own copy. The departed-share rounding and `isDepartedShare` belong to Step 2. The migration may be written by hand (`ADD COLUMN "retryKey" TEXT`, `CREATE UNIQUE INDEX "Settlement_tripId_retryKey_key"`); run `npx prisma generate` after the schema change.

### Step 2 — A departed person's converted debt has its own rounding

- **Tests:** E2E-12, E2E-13
- **Depends on:** Step 1
- **Files:**
  - change `lib/balances.ts`
  - change `lib/tripLedger.ts`
  - change `e2e/record-shared-money-once.spec.ts`
- **Risk:** high — changes what people are told they owe
- **Verify:**
  - `npx playwright test e2e/record-shared-money-once.spec.ts -g "E2E-12|E2E-13"` → 2 passed
  - `npx playwright test e2e/021-view-trip-balances.spec.ts e2e/022-settle-up-a-balance.spec.ts --workers=1` → all passed
- **Stop-if:** a share of a removed participant does not have `participantId` null with `participantIdSnapshot` kept.

### Step 3 — A split change keeps departed shares and lands whole

- **Tests:** E2E-14, E2E-15, E2E-16, E2E-17, E2E-18, E2E-19, E2E-20, E2E-21, E2E-22
- **Depends on:** Step 1, Step 2
- **Files:**
  - change `lib/tripErrors.ts`
  - change `lib/sharedExpenses.ts`
  - change `app/api/trips/[id]/expenses/[expenseId]/route.ts`
  - change `app/api/trips/[id]/participants/[participantId]/route.ts`
  - change `components/SharedExpenseDetail.tsx`
  - change `components/AttributionFields.tsx`
  - change `REFERENCE.md`
  - change `e2e/record-shared-money-once.spec.ts`
- **Risk:** high — implements the "departed shares are never rewritten" and "one split at a time" safety facts of impact.md
- **Verify:**
  - `npx playwright test e2e/record-shared-money-once.spec.ts -g "E2E-14|E2E-15|E2E-16|E2E-17|E2E-18|E2E-19|E2E-20|E2E-21|E2E-22" --workers=1` → 9 passed
  - `npx playwright test e2e/020-attribute-an-expense-to-payer-and-split.spec.ts e2e/019-manage-trip-participants.spec.ts e2e/keep-trip-access.spec.ts e2e/safety-batch-design.spec.ts --workers=1` → all passed
- **Stop-if:** `SharedExpenseForm` needs a change to keep passing 020 (the new `AttributionFields` and `validateAttribution` arguments are optional).
- **Notes:** The server and the screen ship in one Step: the new route refuses the old screen's payload for an expense with a departed share. `REFERENCE.md` records the whole slice: the lock, the ledger module, the retry key, the two refusals and the departed-share rule.

### Step 4 — thermos fix (B2): No payment from old balances, and no re-split of repeated departed rows

- **Tests:** none
- **Depends on:** Step 3
- **Files:**
  - change `components/TripBalances.tsx`
  - change `app/globals.css`
  - change `app/api/trips/[id]/expenses/[expenseId]/route.ts`
  - change `components/SharedExpenseDetail.tsx`
  - change `lib/balances.ts`
  - change `lib/sharedExpenses.ts`
  - change `REFERENCE.md`
  - add `e2e/safety-batch-thermos-b2.spec.ts`
- **Risk:** high — friends could pay twice, or an expense could be left with shares adding to more than it.
- **Verify:**
  - `npm run typecheck` → passes
  - `npm run lint:new` → passes
  - `npx playwright test e2e/safety-batch-thermos-b2.spec.ts --workers=1` → 2 passed
  - `npx playwright test e2e/record-shared-money-once.spec.ts e2e/020-attribute-an-expense-to-payer-and-split.spec.ts e2e/021-view-trip-balances.spec.ts e2e/022-settle-up-a-balance.spec.ts e2e/safety-batch-design.spec.ts --workers=1` → all passed
- **Stop-if:** the test process has no `DATABASE_URL` on `localhost` or `127.0.0.1` (the second test must write one row straight to the database, and must write to no other host); or an existing test needs a change to pass.
- **Notes:** Start from `.run-logs/record-shared-money-once/briefs/fix-B2-earlier-attempt.patch` (`git apply`); it does the screen fix, the extractions and most of `REFERENCE.md`, but not the shared types, the style, the server refusal or the tests. The new test file is self-contained, because the helpers of `e2e/record-shared-money-once.spec.ts` are not exported and that file is locked. Repeated departed rows cannot be made through the API, so the second test loads `.github/cicd/local-postgres.mjs` by its resolved path (as `playwright.config.ts` names it) and uses its own `PrismaClient` with `PrismaNeon`, never `lib/db.ts` (DESIGN-B1); it disconnects when done.
- **Done when:**
  - `components/TripBalances.tsx` keeps in React state the data that was shown at a `balance-changed` refusal, and each row "Settle" button is disabled while the shown data is that object, as `staleData` does in `components/SharedExpenseDetail.tsx`; a failed reload still shows `TripLoadState` with "Retry", and the data it then loads enables the buttons.
  - `app/globals.css` has a `.btn-text:disabled` rule that sets `color: var(--muted)` and the default cursor and shows no underline on hover or focus; it comes after `.btn-text.danger`, so a disabled danger button is muted too.
  - In the expense route, `PATCH` answers 400 `{ "error": "Invalid expense data." }`, the reply its duplicate-person check gives a D11 expense, when two stored departed shares have the same `participantIdSnapshot`; this is decided before `checkSplitChange` and before any write, and the route builds that reply in one local function used by every place that sends it.
  - `components/SharedExpenseDetail.tsx` has a `useSplitEditor` hook that holds the editor's seeding, state and submit checks; `SplitEditor` calls no `useState` and is markup plus its save handler.
  - The expense route parses the body in `parseSplit` and writes in `writeSplit`; the `PATCH` function itself reads no `body.shares` and calls no `expenseShare.deleteMany`.
  - `getTripBalances` in `lib/balances.ts` calls `convertExpense` for the per-expense conversion and `matchDebts` for the debt matching.
  - `lib/sharedExpenses.ts` exports `type ShareInput` and, beside it, `type SplitChange = { payerParticipantId: string | null; shares: ShareInput[] }`; `checkSplitChange` types `change` as `SplitChange`, so its `shares` are `ShareInput[]`.
  - The expense route imports `ShareInput` and `SplitChange` from `@/lib/sharedExpenses` and declares no `ShareInput` of its own; `parseSplit`'s result and `writeSplit`'s parameter are `SplitChange`, and so is the split the editor's submit check returns in `components/SharedExpenseDetail.tsx`.
  - In `REFERENCE.md`, the `lib/balances.ts` and balances-route entries say the remainder goes to the last share of someone still on the trip, and no longer say the last share takes it; the entries for the expense route, `TripBalances.tsx`, `SharedExpenseDetail.tsx` and `sharedExpenses.ts` describe the refusal, the disabled buttons, the hook and the two types.
  - `e2e/safety-batch-thermos-b2.spec.ts` has a test in which Ben, with "Settle" open on "Ben owes Ana SGD 20.00", confirms after 5.00 was settled through the API, while the balances reload is held: the alert "This balance has changed. Nothing was recorded." shows and the row "Settle" is disabled; once released, the row reads "Ben owes Ana SGD 15.00" and "Settle" is enabled.
  - It has a test with SGD 30.00 paid by Ana and shared 10.00 each by Ana, Ben and Chen, Chen then removed and a second departed row of 10.00 for Chen written to the database: a creator `PATCH` with payer Ben and Ana 10, Ben 10, Chen 10 answers 400 `{ "error": "Invalid expense data." }`, and the stored payer and four shares are unchanged.

### Step 5 — thermos fix (Q3): One home for the lock after a refused write

- **Tests:** none
- **Depends on:** Step 4
- **Files:**
  - change `hooks/useSharedTrip.ts`
  - change `components/TripBalances.tsx`
  - change `components/SharedExpenseDetail.tsx`
  - change `REFERENCE.md`
- **Risk:** high — the lock stops a payment being recorded twice.
- **Verify:**
  - `npm run typecheck` → passes
  - `npm run lint:new` → passes
  - `npx playwright test e2e/record-shared-money-once.spec.ts e2e/safety-batch-thermos-b2.spec.ts e2e/keep-trip-access.spec.ts e2e/safety-batch-design.spec.ts e2e/safety-batch-acceptance.spec.ts --workers=1` → all passed
  - `npx playwright test e2e/018-switch-between-multiple-trips.spec.ts e2e/019-manage-trip-participants.spec.ts e2e/020-attribute-an-expense-to-payer-and-split.spec.ts e2e/021-view-trip-balances.spec.ts e2e/022-settle-up-a-balance.spec.ts --workers=1` → all passed
- **Stop-if:** `useSharedTrip` no longer keeps the same `data` object until a read or `setData` answers (the lock compares object references); or an existing test needs a change to pass.
- **Notes:** This is a move with no change of behaviour: what each screen shows, disables and requests stays exactly the same. The hook already owns `reload()` and `data`, so it is the home; no new file. `reloadStale` marks the `data` of the render that produced it, as both screens do today with the `data` their save closure holds; it does not read the newest state through an updater, a ref or an effect. A failed reload leaves `ready`, and the data a retry loads is a new object, so it is not stale.
- **Done when:**
  - `useSharedTrip` in `hooks/useSharedTrip.ts` also returns `reloadStale(): void` and `isStale: boolean`: `reloadStale()` keeps the current ready `data` in React state (`useState`) and calls `reload()`; `isStale` is true only while the state is `ready` and its `data` is that same object.
  - The comment saying why stale data is locked (nothing is written from what was on screen at a refusal; the reload's answer replaces it) is in `hooks/useSharedTrip.ts`, and neither component repeats that mechanism's explanation.
  - `components/TripBalances.tsx` has no `staleData` or `setStaleData`; after a `balance-changed` failure it calls `reloadStale()` and does not call `reload()` there; each row "Settle" button has `disabled={isStale}`; `TripLoadState` still gets `onRetry={reload}`, and the effect that calls `paymentRetry.clear()` on new `data` is unchanged.
  - `components/SharedExpenseDetail.tsx` has no `staleData` or `setStaleData`; `ExpenseView` receives `isStale` and `reloadStale` and no `reload` prop; after a `members-changed` failure it sets the notice, leaves edit mode and calls `reloadStale()`; "Edit split" has `disabled={isStale}`; `TripLoadState` still gets `onRetry={reload}`.
  - In `REFERENCE.md`, the `useSharedTrip.ts` entry lists `reloadStale` and `isStale` and what they do, and the `TripBalances.tsx` and `SharedExpenseDetail.tsx` entries say their buttons are disabled through the hook's `isStale`.

## Version history

| Version | Date | Change |
| --- | --- | --- |
| 3 | 2026-12-29 | Step 4 added: thermos fix B2 (no earlier rule, test row, decision or Step changed) |
| 4 | 2026-12-29 | Step 5 added: thermos fix Q3 (no earlier rule, test row, decision or Step changed) |
