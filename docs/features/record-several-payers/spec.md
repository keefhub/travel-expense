# Record A Bill Paid By Several People — Feature Specification

> Story: [story.md](story.md). Impact: [impact.md](impact.md). Design: docs/requirements/shared-money-design.md.
> Version 3 · 2026-12-29 (plan correction: where shared test helpers live)

## 1. Scenarios

| Scenario (story.md) | Test rows |
| --- | --- |
| Member records a bill that two people paid | E2E-12 |
| One person is the payer unless the member says otherwise | E2E-13 |
| Amounts paid that do not add up to the total are refused | E2E-14, E2E-02 |
| A payer without a usable amount is refused | E2E-15, E2E-02 |
| The total changes and the amounts paid no longer match | E2E-19 |
| Member corrects who paid for a saved expense | E2E-20 |
| Several people pay in a currency other than the trip currency | E2E-01 |
| Changing the currency clears the amounts paid | E2E-22 |
| A removed member cannot see or change who paid | E2E-23 |
| Expenses recorded before several payers existed read the same | E2E-10, E2E-11 |

The other rows prove the story's Assumptions: 3, 8, 9, 10, 11, 12, 13 and 15.

## 2. Decisions

- D1 — The protection of Assumption 10 holds for an expense stored with several payers. An expense whose only payer has left, whether recorded so or left so when the others' amounts were removed, follows the one-payer rule of `correct-shared-expenses` D10: that person stays payer of the whole amount unless the member picks someone else (design, "People who left"). This narrows Assumption 10 for that one case. [auto: narrows story]
- D2 — The migration only adds one table, and no stored row is rewritten. [human: intent §4]
- D3 — The payers' amounts add up to the total exactly, in cents. [human: intent §5]
- D4 — One payer is stored on the expense's own columns as today; two or more are stored as payer rows, with the first row as read also in those columns. One entry holding the whole total is stored as one payer. [auto]
- D5 — "Who paid" is a pair of radio buttons, "One person paid" (default) and "Several people paid", not a tick box, so that the split's tick boxes stay the only ones on a one-payer form. [auto]
- D6 — Switching to "Several people paid" on a one-payer form starts with nobody ticked and no amounts, because the app fills none in. Unticking keeps what was typed for a re-tick. [auto]
- D7 — Changing the currency clears the typed amounts and keeps the ticks; choosing "One person paid" clears both. [auto]
- D8 — While a departed person's payment is on a several-payer expense, "One person paid" is disabled. [auto]
- D9 — The sentence naming a departed payment is `The amount <name> paid stays at <CUR> <amount>.`, since calling it a share would be false; the closing sentences are those for a share. [auto]
- D10 — An amount paid with more than 2 decimal places is refused, on the form and, among two or more payers, by the server. [auto]
- D11 — In JPY, KRW and VND, where the total less the departed payments holds a fraction, at most one other payer may carry it (the rule shares have). [auto]
- D12 — A change of only who paid does not move a record to whole-unit calculation, so nobody's converted share moves; it keeps the rule it had. [auto]
- D13 — Converted credits add up to what the shares owe. A departed payment converts on its own rounding; the leftover goes to payers still on the trip, or to the last payer when none is left. [auto]
- D14 — A page or client that sends no `payers` for an expense that has several is told the expense has changed, so it cannot drop them. [auto]
- D15 — The details screen lists the payments under "Paid by" only when there are several; the list screen reads `Paid by <name>, <name>`. [auto]
- D16 — Every trip route keeps its member check; nobody else reads or writes payers. [human: intent §5]
- D17 — An older test that this slice makes wrong is replaced by a test of the new behaviour (the owner's ruling). [human]
- D18 — None is expected to need it, since D5 keeps older tick-box counts and one-payer texts true. [auto]

## 3. Contract

### Data

Migration `20261230030000_add_expense_payers`: a new table `ExpensePayer` with the columns of `ExpenseShare` (`id`, `expenseId` cascade and indexed, `participantId?` to `Participant` with set-null, `participantIdSnapshot?`, `name`, `amount`). `Expense` gets the relation `payers`, `Participant` the back-relation. No existing column changes. Rows exist only when an expense has two or more payers; they are read ordered by `id`: departed rows that an edit kept come first, then the others in the order sent. The expense's own columns hold the first row as read.

`lib/types.ts`: `SharedExpense` gains `payers: SharedExpenseShare[]`, always at least one. `payerParticipantId` and `payerName` stay and are those of `payers[0]`. `payers[].name` in every reply is the current name, resolved as a share's is (`withCurrentNames` in `lib/tripPeople.ts` renames payer rows too), also for someone who has left.

### Routes

No new route. Guards, lock and order stay as `correct-shared-expenses` built them.

- `POST /api/trips/[id]/expenses` and `PATCH …/expenses/[expenseId]` accept `payers: { participantId: string | null; amount: number }[]`. When `payers` is sent, `payerParticipantId` is ignored. Without it, the single payer (`payerParticipantId`, on `PATCH` the stored one when left out) pays the whole amount.
- 400 `Invalid expense data.`: `payers` empty or not such a list, an amount that is not a finite number above zero, a person twice, in a list of two or more entries any amount with more than 2 decimals, amounts not adding up to the total, and on `POST` a person not on the trip.
- 400 `<CUR> amounts are whole numbers.`: `whole-paid` below.
- `PATCH` only: `payers` left out while the stored expense has two or more → 409 `expense-changed`, checked after the body parses and before "already stored".
- `PATCH` only: a departed payment changed or dropped, a new currency, a total below the departed payments, or a payer not on the trip who is not the stored one → 409 `members-changed`.
- "Already stored" (200, nothing written) now also needs the same payers, by person and cents.
- Every expense reply carries `payers`.

### Money rules

All in `lib/sharedExpenses.ts`; the draft and both routes call these and re-derive none. `PayerInput = Pick<SharedExpenseShare, "participantId" | "amount">`.

- `isPayerAmount(value: number): boolean`: finite and above zero. `hasAtMostCents(value: number): boolean`.
- `samePayers(a: PayerInput[], b: PayerInput[]): boolean`: by person and cents, any order. It and `sameMoney` use one private person-and-cents key.
- `fixedPayersOf<T>(stored: T[], isDeparted: (payer: T) => boolean): T[]`: the departed ones when `stored` has two or more, else none. This is D1.
- `ExpenseMoney` gains `payers: PayerInput[]`. `checkExpenseMoney(next, stored | null, fixed: { shares: ShareInput[]; payers: PayerInput[] })` answers as today with two more reasons, `whole-paid` and `paid-sum`. Order: `currency-fixed` (any fixed share or payment and another currency); `below-fixed` (total below the fixed shares, or below the fixed payments); `whole-amount`; then, unless amount, currency and shares are all as stored, `whole-share` and `sum`; then `checkPaidMoney`.
- `checkPaidMoney(next: Pick<ExpenseMoney, "amount" | "currency" | "payers">, stored | null, fixedPayers: PayerInput[])`: ok when amount, currency and payers are all as stored, else `whole-paid` (D11), then `paid-sum`. It is the only place these two are decided.
- `checkSplitChange(departed, change, currentIds, storedPayers: PayerInput[])`, with `SplitChange = { payers: PayerInput[]; shares: ShareInput[] }`: shares as today. Every fixed payment must be carried with the same cents. Any other payer must be on the trip, or be the only stored payer and the only one sent.
- `validatePayers(ids: string[], amounts: Record<string, string>, allowEmpty: boolean): string | undefined`: the form's entry errors, in this order: none ticked (unless `allowEmpty`), an amount blank, not a number or not above zero, then more than 2 decimals.

`lib/balances.ts`: `BalanceExpenseInput` gains optional `payers: { id: string | null; name: string; amount: number; departed?: boolean }[]`. Without it, netting is as today, code path and result. With it, what the payer column was credited is divided with `apportion(parts, amount, credit)`, departed parts `fixed`, except the last part when every payer has departed; in whole units when the record is netted in whole units, else in cents. `lib/tripLedger.ts` passes `payers` only for an expense with two or more, with stored names.

`wholeUnits` on edit: as today, "someone who has left is involved" counting every payer. A change of payers alone does not set it.

### Visible text

- Editor, radio group `Who paid`: `One person paid`, `Several people paid`.
- One person: the select labelled `Payer`, as today (`id="payer"`), with `<name> (left the trip)` as today.
- Several: a group headed `Amounts paid`: each current person, the creator included, with a tick box named by the person and, when ticked, an amount box named `<name> paid`. Departed payments are rows of name and amount with no tick box or input. The split's group keeps the heading `Split among`.
- Errors, under the payer controls: `Choose at least one person who paid`; `Enter an amount above zero for each person who paid`; `Amounts paid can have at most 2 decimal places.`; `<CUR> amounts are whole numbers.`; `The amounts paid must add up to <CUR> <total>` (`formatMoney`, shown only when the Amount field has no error of its own).
- `below-fixed` under Amount: the departed share sentences, then one D9 sentence per departed payment, then `The amount cannot be less than <CUR> <the larger of the two departed totals>.` `currency-fixed` under Currency: the same sentences, then `The currency cannot change.`
- Details with one payer: unchanged (the `Payer` row). With several: no `Payer` row; between the field list and the `Split` section, styled as `Split` is, a section `Paid by` with one row per payment, name and `<CUR> <amount>` (`formatMoney`).
- List: `Paid by <name>`, or names joined with `, `.

### Draft

`ExpenseDraft` gains `severalPayers: boolean`, `paidIds: string[]`, `paidAmounts: Record<string, string>`; `DraftErrors` gains `payers`. `applyDraftChange(draft, changes): ExpenseDraft` in `lib/expenseDraft.ts` holds D7, and the editor makes every change through it.

- `draftOf` of a several-payer expense: `severalPayers` true, current payers ticked, amounts written with `formatAmount`.
- The payload carries `payers` when the draft has several or the stored expense has several; otherwise it is as today. With several: the departed payments unchanged, then the ticked people in listed order with what was typed. With "who paid" untouched since `draftOf`, the stored payers go as stored.
- The payer rules run even when the split is not sent. The split error and the payer error are worked out separately and both show at once: the payer error is `validatePayers`, then `checkPaidMoney`, and a payer reason never becomes a split error. A `currency-fixed` or `below-fixed` refusal returns before the payer rules, so no payer error shows with it. `validatePayers` gets `allowEmpty` when the departed payments are the whole total.

### Shared pieces

- New `components/PersonAmounts.tsx`: taken out of `AttributionFields`: a titled `role="group"` of people with tick box and, per ticked person, either an amount box or a shown figure, plus fixed rows. Both "Split among" and "Amounts paid" use it; neither is a copy.
- New `components/PayerFields.tsx`: the radios, the `Payer` select (moved from `AttributionFields`) and the `Amounts paid` list.
- `lib/expenseRecord.ts`: `ExpenseRow` includes `payers`; `payersOf(row)` → `{ participantId, participantIdSnapshot, name, amount }[]` (the rows, else one from the expense's own columns with the whole amount) is the only reader of both forms. One exported function there turns entries of `{ participantId, amount }` into person rows (`participantId`, `participantIdSnapshot`, `name`, `amount`), for shares and payers alike, and another, built on it, turns a list of payers into the columns and rows to write. `POST` and `PATCH` both use them.
- `lib/expenseInput.ts`: `readShares` becomes the one reader of `{ participantId, amount }[]`, with the amount test passed in (shares: zero or more; payers: `isPayerAmount`), and reads both fields. The two-decimal rule is applied after it.
- The PATCH route: the keep-departed, delete-others, build-new-rows logic of `replaceShares` becomes one function that both the share and the payer rewrite call.
- `components/SharedExpenseDetail.tsx`: the `Split` list becomes one component in that file (title, rows, how the amount is written), used by `Split` (`formatAmount`) and `Paid by` (`formatMoney`).
- Reused: `isDepartedShare`, `partitionShares`, `remainingAmount`, `apportion`, `amountProblem`, `formatMoney`, `formatAmount`, `loadTripPeople`, `withTripLock`, `useSharedTrip`, `TripLoadState`.

### Must not

No new route, dependency, variable or refusal code. No change to solo screens or `lib/storage.ts`. No component imports `lib/expenseRecord` or `lib/expenseInput`. No DOM manipulation, patched browser globals or module-level mutable state: the form's state stays in the editor's draft. Functions and components stay under about 60 lines, and none takes a mutable out-parameter.

## 4. Test rows

In `e2e/record-several-payers.spec.ts`. Trip **S**: Singapore, SGD, 2026-03-01 to 2026-03-10; trip **Y**: Japan, JPY, same dates. Alex, Ben and Cara join by API (Blair where named); the creator is unnamed ("Trip creator"). An API expense is `Food`, `2026-03-01`, `Cash`, `Bugis`, trip currency unless said. "Paid A 60, B 30" means `payers` in that order. "Owed by X" means one share of the whole amount. "Stored" means read through the API.

| ID | Scenario | Method | Start | Action | Expected |
| --- | --- | --- | --- | --- | --- |
| E2E-01 | Several pay in another currency | e2e | S, rate MYR 0.30; `POST` MYR 100, paid Alex 60, Ben 40, shares Alex 50, Ben 50 | Alex opens the expense, the list, the balances | `Paid by` rows `Alex` `MYR 60.00` and `Ben` `MYR 40.00`, no `Payer` row; list `Paid by Alex, Ben`; only line `Ben owes Alex SGD 3.00` |
| E2E-02 | Refused by the server | e2e | S; also Y | `POST` SGD 90 with: paid Alex 60, Ben 20; Alex 90, Ben 0; Alex 100, Ben -10; `[]`; Alex twice 45; Alex 60.004, Ben 29.996; Alex 60.001, Ben 30; an unknown id (one entry of 90). Each request is owed by the creator for the whole total. In Y 1000: paid Alex 500.5, Ben 499.5 | SGD cases 400 `Invalid expense data.`; Y 400 `JPY amounts are whole numbers.`; both lists empty |
| E2E-03 | Sent twice, old page | e2e | S; 90 paid Alex 60, Ben 30, owed by Cara | `PATCH` `{ category: "Transport" }`; `PATCH` payers Alex 50, Ben 40 with `version` 0, twice; then payers Alex 40, Ben 50 with `version` 0 | 409 `expense-changed`, stored unchanged; 200 and 200, `version` 1 both; 409 `expense-changed`; stored Alex 50, Ben 40 |
| E2E-04 | Rounding of credits | e2e | Y with Alex, Blair; rate USD 150; USD 10.00 paid Alex 3.33, Blair 3.33, creator 3.34, owed by creator | Open the balances | Exactly `Trip creator owes Alex JPY 500` and `Trip creator owes Blair JPY 500` |
| E2E-05 | Departed credit | e2e | Y with Alex, Blair; rate USD 150; USD 10.00 paid Blair 3.33, creator 3.34, Alex 3.33, owed by creator; Alex removed | Open the balances | `Trip creator owes Alex JPY 500`, `Trip creator owes Blair JPY 500` |
| E2E-06 | All payers departed | e2e | Y with Alex, Ben, Cara; rate USD 150; USD 10.00 paid Alex 3.33, Ben 3.33, Cara 3.34, owed by creator; all three removed | Open the balances | Three lines, `Trip creator owes` Alex, Ben and Cara each `JPY 500` |
| E2E-07 | Server keeps departed payment | e2e | S, rate MYR 0.30; 90 paid Alex 60, Ben 30, owed by Cara; Alex removed. A second expense, 20 paid by creator, owed by creator | On the first `PATCH`: payers Ben 90; Alex 50, Ben 40; Alex 60, Ben 30 with `currency` `MYR`; `amount` 50 with Alex 50. On the second: payers Alex 10, Ben 10. Then `PATCH` the first with `amount` 100, payers Alex 60, Cara 40, shares Cara 100 | The first five 409 `members-changed`, both unchanged; the last 200, payers Alex 60, Cara 40 |
| E2E-08 | Settled, then payers change | e2e | S; 90 paid by Alex, owed by Cara; Cara settles 90 to Alex by API | `PATCH` payers Alex 50, Ben 40; open the balances | Only line `Alex owes Ben SGD 40.00` |
| E2E-09 | Payers only keeps the rule | e2e | Y with Alex, Blair; rate USD 150; database row without `wholeUnits`: USD 10.00 paid by creator, shares creator 3.34, Alex 3.33, Blair 3.33 | `PATCH` payers creator 5, Alex 5; open the balances | The database row's `wholeUnits` is false; lines `Blair owes Alex JPY 250.50` and `Blair owes Trip creator JPY 249` |
| E2E-10 | Old expenses read the same | e2e | S; database row with no payer rows: 30 paid by creator, shares creator 15, Alex 15; a settlement Alex→creator 5 | [guard] Alex opens the expense, list, balances | Row `Payer` `Trip creator`, no `Paid by` section; `Paid by Trip creator`; `Alex owes Trip creator SGD 10.00` |
| E2E-11 | Old expenses in the reply | e2e | As E2E-10 | `GET` the expense | `payers` is one entry: `participantId` null, `name` `Trip creator`, `amount` 30; `payerName` `Trip creator` |
| E2E-12 | Two people pay | e2e | S; Alex's device on the record screen | Enter 90 and the other fields, untick `Trip creator` in `Split among`, choose `Several people paid`, tick Alex `60`, Ben `30`, `Save expense`; open list and balances | `Paid by` rows `Alex` `SGD 60.00`, `Ben` `SGD 30.00`; list `Paid by Alex, Ben`; only line `Cara owes Alex SGD 30.00` |
| E2E-13 | One payer by default | e2e | S; Ben's device on the record screen | Enter 90 and the other fields, save without touching who paid | Before saving `One person paid` checked, `Payer` shows `Ben`, no `Amounts paid` group; after, row `Payer` `Ben`, no `Paid by` section; stored `payers` Ben 90 |
| E2E-14 | Sum refused | e2e | S; record screen, 90 filled, `Several people paid`, Alex `60` | With Ben `20.00`, then `29.99`, then `30.01`, press `Save expense` | Each: `The amounts paid must add up to SGD 90.00`; no `POST`; Amount, both ticks and both boxes keep what was typed |
| E2E-15 | Unusable amounts | e2e | As E2E-14 | Save with: Alex `90`, Ben ticked blank; Ben `0.00`; Alex `100`, Ben `-10.00`; nobody ticked; Alex `60.004`, Ben `29.996` | In turn: `Enter an amount above zero for each person who paid` (three times), `Choose at least one person who paid`, `Amounts paid can have at most 2 decimal places.`; no `POST` |
| E2E-16 | Yen are whole | e2e | Y; record screen, 1000 filled | Alex `500.5`, Ben `499.5`, save; then `600` and `400`, save | `JPY amounts are whole numbers.`, no `POST`; then details rows `JPY 600`, `JPY 400` |
| E2E-17 | Older yen fraction | e2e | Y; database row: JPY 1000.50 paid by creator, owed by creator | Creator edits: several, creator `500.25`, Alex `500.25`, save; then creator `500.50`, Alex `500`, save | `JPY amounts are whole numbers.`; then rows `JPY 500.50`, `JPY 500`, stored amount 1000.5 |
| E2E-18 | Payer need not share; exact split | e2e | S; record screen, 90 | `Exact amount`: only Cara ticked in the split with `90`; paid Alex `60`, Ben `30`; save; open balances | Saved; lines `Cara owes Alex SGD 60.00`, `Cara owes Ben SGD 30.00` |
| E2E-19 | Total changes | e2e | S; 90 paid Alex 60, Ben 30, owed by Cara; Cara's device | `Edit expense`, Amount `100`, Cara's share `100`, `Save changes` | `The amounts paid must add up to SGD 100.00`; stored 90, Alex 60, Ben 30, `version` 0 |
| E2E-20 | Correct who paid | e2e | S; 90 paid by Alex, owed by Cara; Cara's device | `Edit expense`, `Several people paid`, tick Alex `50`, Ben `40`, save; open balances | On switching nobody ticked; then rows `SGD 50.00`, `SGD 40.00`, `Last edited by Cara.`; lines `Cara owes Alex SGD 50.00`, `Cara owes Ben SGD 40.00` |
| E2E-21 | Back to one payer | e2e | S; 90 paid Alex 60, Ben 30 | `Edit expense`; then choose `One person paid`, `Payer` Ben, save | Editor opens with `Several people paid`, `Alex paid` `60.00`, `Ben paid` `30.00`; after, row `Payer` `Ben`; stored `payers` Ben 90. A second edit choosing `Several people paid` with only Cara `90` saves as row `Payer` `Cara` with no payer rows in the database |
| E2E-22 | Currency clears amounts | e2e | S, rate MYR 0.30; record screen: MYR 90, several, Alex `60`, Ben `30` | Change Currency to SGD; press `Save expense`; then choose `One person paid` and `Several people paid` again | Both boxes blank with ticks kept, no `60` or `30` in the group; `Enter an amount above zero for each person who paid`, no `POST`; then nobody ticked |
| E2E-23 | Removed member | e2e | S; 90 paid Alex 60, Ben 30; Ben's device in the editor; then the creator removes Ben | Ben changes `Alex paid` to `50`, `Ben paid` to `40`, `Save changes`; `GET` list and expense with Ben's token | `You have been removed from this trip.`; stored Alex 60, Ben 30; both `GET`s 403 `not-a-member` with no `payers` |
| E2E-24 | Departed payment on the form | e2e | S, rate MYR 0.30; 90 paid Alex 60, Ben 30, shares Ben 45, Cara 45 even; Alex removed; Cara's device | `Edit expense`, Currency `MYR`, save, `Cancel`; edit again, Amount `50`, save, `Cancel`; edit again, Category `Shopping`, save | Row `Alex` `60.00` with no tick box or box, `One person paid` disabled; `The amount Alex paid stays at SGD 60.00. The currency cannot change.`; `The amount Alex paid stays at SGD 60.00. The amount cannot be less than SGD 60.00.`; then saved, stored payers Alex 60, Ben 30 |
| E2E-25 | Departed payment, new total | e2e | As E2E-24 | Edit: Amount `100`, untick Ben, tick Cara `40`, save. Then edit: Amount `60`, untick Cara, save | Rows `Alex` `SGD 60.00`, `Cara` `SGD 40.00`; then row `Payer` `Alex` and stored `payers` Alex 60 |
| E2E-26 | Only payer has left | e2e | S; 90 paid by Alex, owed by Cara; Alex removed; Cara's device | `Edit expense`, `Several people paid`, tick Cara `90`, save | No `Alex` row in `Amounts paid`; row `Payer` `Cara` |
| E2E-27 | Save cannot reach | e2e | S; record screen, 90, several, Alex `60`, Ben `30`; `POST` aborted | `Save expense` | `Could not reach the server. Check your connection and try again.`; both boxes unchanged; list empty |
| E2E-28 | Long names on a phone | e2e | S with a member named `W` 50 times; viewport 360×740 | Open the record screen, choose `Several people paid`, tick that member | A textbox named `<the 50 Ws> paid`; document `scrollWidth` is 360 |

## 8. Steps

### Step 1 — Several payers are stored, checked, netted and shown

- **Tests:** E2E-01, E2E-02, E2E-03, E2E-04, E2E-05, E2E-06, E2E-07, E2E-08, E2E-09, E2E-10, E2E-11
- **Depends on:** none
- **Files:**
  - change `prisma/schema.prisma`
  - add `prisma/migrations/20261230030000_add_expense_payers/migration.sql`
  - change `lib/types.ts`
  - change `lib/sharedExpenses.ts`
  - change `lib/expenseInput.ts`
  - change `lib/expenseRecord.ts`
  - change `lib/expenseDraft.ts`
  - change `lib/balances.ts`
  - change `lib/tripLedger.ts`
  - change `lib/tripPeople.ts`
  - change `app/api/trips/[id]/expenses/route.ts`
  - change `app/api/trips/[id]/expenses/[expenseId]/route.ts`
  - change `components/SharedExpenseDetail.tsx`
  - change `components/SharedExpenseList.tsx`
  - add `e2e/record-several-payers.spec.ts`
  - change `e2e/support/sharedTrips.ts`
  - change `e2e/support/database.ts`
  - change `e2e/correct-shared-expenses.spec.ts`
  - change `e2e/record-shared-money-once.spec.ts`
  - change `e2e/safety-batch-thermos-b2.spec.ts`
  - change `e2e/show-members-by-name.spec.ts`
- **Risk:** high — adds the migration and changes netting; implements "an expense with no payer rows nets as today" and "a departed payment is never changed or removed".
- **Verify:**
  - `npx playwright test e2e/record-several-payers.spec.ts -g "E2E-(0[1-9]|1[01])"` → 11 passed
  - `npx playwright test e2e/correct-shared-expenses.spec.ts e2e/record-shared-money-once.spec.ts e2e/safety-batch-acceptance.spec.ts e2e/safety-batch-thermos-b2.spec.ts e2e/show-members-by-name.spec.ts e2e/021-view-trip-balances.spec.ts e2e/022-settle-up-a-balance.spec.ts e2e/shared-money-design.spec.ts --workers=1` → all passed
- **Stop-if:** an expense without payer rows nets or reads differently (E2E-10, or any existing balance), or expense rows are read or written somewhere other than `lib/expenseRecord.ts`, `lib/tripLedger.ts` and the two expense routes.
- **Notes:** `lib/expenseDraft.ts` changes here only as far as the new `checkExpenseMoney` signature needs, keeping today's payload. Make the shared pieces of Contract "Shared pieces" (the reader, the person-row mapping, the rewrite taken out of `replaceShares`, the list for `Split` and `Paid by`) and use each for both; no second copy. When payers change, payer rows go through that rewrite (departed rows stay); when the result is one payer, delete all rows and set the columns, with a null `participantId` and the snapshot for a departed person. When payers are unchanged, touch neither. The older specs listed change only if they assert something this Step makes false.

### Step 2 — Members say who paid what, when recording and editing

- **Tests:** E2E-12, E2E-13, E2E-14, E2E-15, E2E-16, E2E-17, E2E-18, E2E-19, E2E-20, E2E-21, E2E-22, E2E-23, E2E-24, E2E-25, E2E-26, E2E-27, E2E-28
- **Depends on:** Step 1
- **Files:**
  - add `components/PersonAmounts.tsx`
  - add `components/PayerFields.tsx`
  - change `components/AttributionFields.tsx`
  - change `components/SharedExpenseEditor.tsx`
  - change `components/SharedExpenseForm.tsx`
  - change `components/SharedExpenseDetail.tsx`
  - change `lib/expenseDraft.ts`
  - change `lib/sharedExpenses.ts`
  - change `e2e/record-several-payers.spec.ts`
  - change `e2e/support/sharedTrips.ts`
  - change `e2e/support/database.ts`
  - change `e2e/020-attribute-an-expense-to-payer-and-split.spec.ts`
  - change `e2e/correct-shared-expenses.spec.ts`
  - change `e2e/record-shared-money-once.spec.ts`
  - change `e2e/reliable-expense-entry.spec.ts`
  - change `e2e/show-members-by-name.spec.ts`
  - change `REFERENCE.md`
- **Risk:** high — decides which amounts are sent for a group's money, and keeps departed payments.
- **Verify:**
  - `npx playwright test e2e/record-several-payers.spec.ts -g "E2E-(1[2-9]|2[0-8])"` → 17 passed
  - `npx playwright test e2e/020-attribute-an-expense-to-payer-and-split.spec.ts e2e/correct-shared-expenses.spec.ts e2e/record-shared-money-once.spec.ts e2e/reliable-expense-entry.spec.ts e2e/show-members-by-name.spec.ts e2e/shared-money-design.spec.ts --workers=1` → all passed
- **Stop-if:** an older test that counts tick boxes or selects `#payer` / `Payer` on a one-payer form fails.
- **Notes:** Take `PersonAmounts` out of `AttributionFields` first and use it for both lists; the split block's heading stays a direct child of its block, which `record-shared-money-once` locates by. `checkDraft` is already long: the payer checks are their own function. `REFERENCE.md` gets the table, `payersOf`, `payers` in the routes, the two components and the payer rules. Test helpers that `record-several-payers` and `correct-shared-expenses` both need (`openEditor`, `saveChanges`, `fillRecordForm`, the `button` locator, the `writeOldExpense` fixture) live once, the UI ones in `e2e/support/sharedTrips.ts` and the database writer in `e2e/support/database.ts`, and both specs import them; no test title, step or assertion changes.
