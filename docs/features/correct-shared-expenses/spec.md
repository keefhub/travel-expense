# List, Edit And Delete Shared Expenses — Feature Specification

> Story: [story.md](story.md). Impact: [impact.md](impact.md). Design: docs/requirements/shared-money-design.md.
> Version 3 · 2026-12-29

## 1. Scenarios

| Scenario (story.md) | Test rows |
| --- | --- |
| Member sees all the trip's expenses and opens one | E2E-01 |
| Member corrects the amount, category and date of an expense | E2E-16, E2E-29 |
| Member deletes an expense after confirming | E2E-32, E2E-37, E2E-38 |
| Member cancels a delete | E2E-33 |
| Trip with no expenses left | E2E-02, E2E-32 |
| Yen expense split three ways is in whole yen | E2E-09, E2E-12 |
| Edit whose shares do not add up to the amount is refused | E2E-18 |
| Cents are refused for a currency that has none | E2E-19, E2E-10, E2E-11 |
| Correcting details of an expense paid by someone who has left | E2E-20 |
| Changing the amount of an expense that involves someone who has left | E2E-21, E2E-31 |
| A change that would alter the share of someone who has left is refused | E2E-22, E2E-23, E2E-24 |
| Two members edit the same expense | E2E-25 |
| Member saves or deletes an expense that someone else has deleted | E2E-35 |
| A change sent twice is applied once | E2E-26, E2E-34 |
| Edit cannot reach the trip | E2E-27 |
| Expense list cannot be loaded | E2E-03 |
| Person who is not a member tries to see or change expenses | E2E-04, E2E-28, E2E-36 |
| Expenses recorded before this change read the same | E2E-05, E2E-07 |
| Yen balances with fractions read the same as before | E2E-06, E2E-13, E2E-30 |

E2E-08, E2E-14 and E2E-17 also prove the story's Assumptions 8, 16 and 6.

## 2. Decisions

- D1 — Any member, the creator included, may edit or delete any expense, and the app records who did it. [human: intent §2.4]
- D2 — The list shows newest dates first, newest entry first within a day, all on one page with no search or filter. [human: intent §2.4]
- D3 — The migration only adds columns, and no stored amount is rewritten; whole units are handled in calculation. [human: intent §4]
- D4 — One "Edit expense" action replaces "Edit split" and edits every field, the payer and the split, in place on the details screen. [auto]
- D5 — A deleted expense is kept, marked with who deleted it, and shown nowhere; its address says "Expense not found."; it still fixes the trip currency. [auto]
- D6 — An edit of a version that changed since it was opened is refused; a request that asks for what is already stored counts as saved and records no editor. [auto]
- D7 — A delete ignores the version. The same person deleting again succeeds; anyone else is told it has been deleted. [auto]
- D8 — Editing or deleting after a settlement needs no warning; balances are recalculated and may show money owed back. [auto]
- D9 — Whether a split was even is stored with the expense (`evenSplit`, one column more than the design lists), because an amount change must re-divide an even split but refuse unchanged exact shares of the same numbers. Older rows count as exact, which is what today's editor shows. [auto]
- D10 — A payer who has left stays the payer through any edit unless another person is picked; only people still on the trip can be picked. [auto]
- D11 — A share of someone who has left is never changed or removed: the currency cannot change and the amount cannot go below the total of such shares. Deleting the whole expense stays allowed. [auto]
- D12 — JPY, KRW and VND: a new or changed amount or share is whole; new records and money edits (amount, currency or split) are netted in whole units, except under D19; a record with a fraction keeps today's calculation until its money changes. [auto]
- D13 — Where what the current shares divide holds a fraction, at most one of them may carry it. [auto]
- D14 — Only whole-unit currencies get an "amount too fine" rule; other currencies keep today's acceptance. [auto]
- D15 — A payment in a whole-unit currency is whole or exactly the outstanding amount; the server answers any other fraction with "This balance has changed", since the app's own form never sends one. [auto]
- D16 — Editing follows the recording rules, including the amount limit and the date warning, which the shared record screen now shows too. A category this device lacks stays offered while the expense holds it. [auto]
- D17 — Older specs that assert two decimals for yen or dong on shared screens, the old button names, the forced new payer, two silent simultaneous saves, or the old reader of expenses are replaced by assertions of the new behaviour (the owner's ruling: replace old tests the new implementation breaks). [human]
- D18 — A failed edit or delete says it was not done even when only the reply was lost, because pressing again is safe. [auto]
- D19 — A money edit of an expense involving someone who has left keeps the rule the expense already had, fraction or not, so an older one stays outside whole-unit calculation, because moving it would change that person's converted share (design, "Which rule nets an expense"). [auto: narrows intent §2.4]

## 3. Contract

### Data

`Expense` gains, in migration `20261230020000_add_expense_corrections` (only `ADD COLUMN`):

| Column | Type | Meaning |
| --- | --- | --- |
| `editedBy` | `String?` | actor id of the last editor |
| `deletedBy` | `String?` | actor id; set = deleted |
| `version` | `Int @default(0)` | raised by one by each edit that writes |
| `wholeUnits` | `Boolean @default(false)` | netted in whole units of a whole-unit trip currency |
| `evenSplit` | `Boolean @default(false)` | the current people's shares were divided evenly |

`SharedExpense` (`lib/types.ts`) gains `version: number`, `evenSplit: boolean`, `editedByName?: string` (left out when never edited). All names come from `loadTripPeople`.

### Routes

All under `/api/trips/[id]`. Each calls `requireTripMember` before reading or changing anything (403 `not-a-member`, 404 `trip-gone`). Writes run inside `withTripLock`.

| Route | Answers |
| --- | --- |
| `GET expenses` | 200 `{ expenses: SharedExpense[] }`, live only, newest date first, then newest created first |
| `POST expenses` | as today (201 `{ expense }`), now under the lock; accepts `evenSplit` (default false); writes `wholeUnits` true; a fraction in a whole-unit amount or share is 400 `{ error: "<CUR> amounts are whole numbers." }` |
| `GET expenses/[expenseId]` | 200 `{ expense }`; deleted or unknown, or another trip's, is 404 `expense-not-found` |
| `PATCH expenses/[expenseId]` | body: any of `amount`, `currency`, `category`, `date`, `paymentMethod`, `location`, `description` (`""` clears), `payerParticipantId`, `shares`, `evenSplit`, `version`. 200 `{ expense }` |
| `DELETE expenses/[expenseId]` | no body; 200 `{ deleted: true }`; by the same actor again 200; by another, 404 `expense-deleted`; unknown, 404 `expense-not-found` |

`PATCH` order: guard; `findExpense` (deleted → `expense-deleted`, unknown → `expense-not-found`); parse; everything asked already stored → 200, nothing written; a `version` sent that differs from the stored one → `expense-changed`; people (`checkSplitChange`); `checkExpenseMoney`; write with `version + 1` and `editedBy`. A field left out keeps its stored value. `shares` sent without `evenSplit` stores false. Share rows are rewritten only when `shares` is sent; the existing refusal of two stored rows for one departed person then still applies. `description` is compared trimmed, shares as a set of person and cents.

Refusals of `PATCH`: a malformed field 400 `Invalid expense data.`; above the limit `expense-amount-too-large`; people → `members-changed`; `checkExpenseMoney` `currency-fixed` / `below-fixed` → `members-changed`, `whole-amount` / `whole-share` → 400 `<CUR> amounts are whole numbers.`, `sum` → 400 `Invalid expense data.`.

New rows of `TRIP_ERRORS`, each `leaves: null`, `error` equal to `message`:

| Code | Status | Message |
| --- | --- | --- |
| `expense-not-found` | 404 | `Expense not found.` |
| `expense-deleted` | 404 | `This expense has been deleted.` |
| `expense-changed` | 409 | `This expense has changed. Nothing was saved.` |

### Money rules

- `lib/money.ts` (imports nothing): `amountProblem(amount, currency): string | null` (`"<CUR> amounts are whole numbers."` for a fraction of JPY, KRW, VND, else null); `spreadUnits(total, count): number[]` (integer units divided evenly, one extra each to the last ones); `apportion(parts: { amount: number; fixed?: boolean }[], total: number, converted: number): number[]`: each part is `Math.round(amount / total * converted)`; the difference from `converted` is given or taken one unit at a time from the last non-fixed parts whose amount is above 0 (the last non-fixed part if none is); fixed parts never take it.
- `calculateEvenSplit(total, ids, currency)` uses `spreadUnits`: in whole units for a whole-unit currency (a fraction of `total` goes to the last one), else in cents.
- **The one home of the money rule**, `lib/sharedExpenses.ts`:
  `checkExpenseMoney(next, stored | null, fixed): { ok: true } | { ok: false; reason: "currency-fixed" | "below-fixed" | "whole-amount" | "whole-share" | "sum" }`, where `next` and `stored` are `{ amount, currency, shares }` and `fixed` the departed shares. Equal amount, currency and shares (by person and cents) to `stored` is `ok`. Checked in this order: `currency-fixed` (fixed shares and another currency); `below-fixed`; `whole-amount` (fraction in a whole-unit currency, unless amount and currency equal the stored ones); `whole-share` (a non-fixed share with a fraction in a whole-unit currency, when amount minus fixed is whole; when it is not, more than one such share); `sum`. The draft and both routes use it; none re-derives it.
- `checkSplitChange` also accepts the stored payer, though departed.
- Netting: when `BalanceExpenseInput.wholeUnits` is true and the trip currency is whole-unit, the converted total is `Math.round(amount * rate)` units and shares come from `apportion` (departed = fixed), then times 100; with every share departed the payer is credited their sum, as today. Otherwise `convertExpense` is unchanged.
- Payments: `validateSettlementAmount` and `decidePayment` take the currency. In a whole-unit currency a fraction is allowed only when it equals the outstanding cents. Form: the over-balance message is checked first, then `"<CUR> amounts are whole numbers."` for a fraction that is not the outstanding amount; `decidePayment`: `balance-changed` (a repeat of a stored retry key is still `repeat`).
- `wholeUnits` on edit: set true when amount, currency or the shares change and no departed share or departed payer is stored; otherwise kept.

### Visible text

- Trip screen row (both roles, first in the table): `Expenses` → `/trips/<token>/expenses`.
- List: title `Expenses`; one list item per expense, a link to its details, holding date, category, `Paid by <name>` and `<CUR> <amount>`. Empty: `No expenses yet.` and a link `Record an expense` to the record screen.
- Details: today's content; `Last edited by <name>.` when edited; buttons `Edit expense`, `Delete expense`; link `Back to expenses`.
- Editor: the record screen's fields; buttons `Save changes` and `Cancel` (record screen: `Save expense`). A departed stored payer's option: `<name> (left the trip)`.
- Delete panel (`ConfirmPanel`, level 2, tone danger): title `Delete this expense?`; text `<CUR> <amount> for <category> on <date> will be removed from the list and the balances. It cannot be restored.`; confirm `Yes, delete`, `Cancel`.
- Sum error: `The amounts must add up to the total.` Whole: `<CUR> amounts are whole numbers.`
- `below-fixed`, under Amount: one `The share of <name> stays at <CUR> <amount>.` per departed share, then `The amount cannot be less than <CUR> <total of those shares>.`, space-separated. `currency-fixed`, under Currency: the same sentences, then `The currency cannot change.` `<CUR>` and amounts are the stored ones.
- Unreachable or server-error failures: edit `Your change was not saved. ` + the failure message; delete `The expense was not deleted. ` + the failure message. The record screen keeps today's.
- `Choose who paid - the previous payer has left the trip.` is removed.
- Shared screens write amounts with `formatAmount` / `formatMoney` (list, details, split rows, editor previews and seeded inputs, balances, settle dialog and its prefill). Solo screens are unchanged.

### Screen behaviour

- List, details and record screens load through `useSharedTrip` + `TripLoadState` (one `load` each; details reads expense, members and `loadTrip` with `loadAll`), so failure, `Retry`, overtaken reads and removal come with them.
- `TripLoadState` shows the `TRIP_ERRORS` message in place of its "could not be loaded" sentence when the failure is `expense-not-found` or `expense-deleted`; `Retry` stays.
- After `expense-changed` or `members-changed`: what `members-changed` does today (close the editor, keep the message, `reloadStale`). After `expense-deleted` from a save or delete: show its message and `Back to expenses`, with no edit or delete button. Other failures keep the editor and what was typed, or the open panel. After a delete: go to the list.
- Details screen: the heading, fields and split stay while the editor or the delete panel is open, and `Edit expense` and `Delete expense` are then both hidden; both are disabled while the data is stale, as `Edit split` is today. After `expense-deleted` the old details stay, with the message, the one `Back to expenses` link and neither button.
- `updateSharedExpense` and `deleteSharedExpense` use `REPLY_TIMEOUT_MS`.

### Shared pieces

New, with the design's module rules:

- `lib/expenseRecord.ts`: `findExpenses(client, tripId)` (live rows with shares ordered by id; ordered by `createdAt`, `id`); `findExpense(client, tripId, expenseId)` → `{ status: "live" | "deleted"; expense }` or `{ status: "unknown" }`; `toSharedExpense(row, people)`. Replaces `serialize`, the inline literal in `POST`, and `withCurrentNames` if it then has no caller.
- `lib/expenseInput.ts`: `parseExpenseInput(body, stored?)` → every field, or `invalid` / `too-large`; replaces the two route parsers.
- `lib/expenseDraft.ts`: `ExpenseDraft` (the seven `ExpenseFormValues`, `payerId`, `splitMethod`, `selectedIds`, `exactAmounts`), `newDraft`, `draftOf`, `checkDraft` → field errors (the `ExpenseFormValues` keys and `split`) or the payload, plus the even preview amounts, so preview and payload are one computation. It takes over `seedSplit`, `checkEditor` and the record form's checks.
  - `checkDraft` order: field checks; then `amountProblem`, only when the amount has no field error (so the limit message wins); then `currency-fixed` / `below-fixed`, shown alone, before any split error; then `validateAttribution`; then the rest of `checkExpenseMoney`, where `whole-share` shows as the `split` error. A payload with `shares` carries `evenSplit` (true when the method is even), on record and edit.
  - `draftOf`: method `even` if `evenSplit`, else `exact`; selected = current sharers in option order; exact inputs seeded with `formatAmount`.
  - `checkDraft` on edit: when amount, currency, method, selection and exact inputs are all as seeded, the payload has no `shares` and no `evenSplit`. Otherwise it sends departed shares unchanged plus the current ones. It sends `description` (possibly `""`) and `version`.
- `components/SharedExpenseEditor.tsx`: `ExpenseFields` (with the live date warning) and `AttributionFields` over one draft, with errors, saving state (`useSubmitOnce`) and `useUnsavedChangesWarning` while the draft differs from its start.
- `AttributionFields` takes the currency, the even amounts, and payer options separate from split options.
- `ExpenseHeading({ currency, amount: string })`.

Reused unchanged: `partitionShares`, `remainingAmount`, `validateAttribution`, `validateExpenseForm`, `getAllCategories`, `actorOf`, `loadTripPeople`, `readBody` and readers, `withTripLock`, `ConfirmPanel`, `FieldList`.

### Must not

No new dependency, variable or route outside the table. No second loader, retry, auth check or refusal text. `lib/storage.ts` and solo screens are not touched. No DOM manipulation, patched browser globals or module-level mutable state: editor, panel and message state live in React. No component imports `lib/expenseInput` or `lib/expenseRecord` (design B1).

## 4. Test rows

In `e2e/correct-shared-expenses.spec.ts`. Trip **U**: currency USD, 2026-03-01 to 2026-03-10; trip **Y**: currency JPY, same dates. Members join by API; the creator is unnamed ("Trip creator"). Unless said otherwise an expense is made by API: `Food`, `2026-03-01`, `Cash`, `Bugis`, the trip currency, no `evenSplit`. "Stored" means the row read through the API or the local database.

| ID | Scenario | Method | Start | Action | Expected |
| --- | --- | --- | --- | --- | --- |
| E2E-01 | Member sees all expenses | e2e | U with Alex; in this order: A (2026-03-02, Food, USD 10, paid by Alex), B (2026-03-01, Transport, 20), C (2026-03-02, Shopping, 30), all paid by and owed by Alex | Alex opens the trip page, follows `Expenses`, then opens B | Three list items in order C, A, B; A shows `2026-03-02`, `Food`, `USD 10.00`, `Paid by Alex`; B's details show `USD 20.00`, `Transport` |
| E2E-02 | No expenses | e2e | U, no expense, Alex's device | Open the list, follow `Record an expense` | `No expenses yet.`; then the address is `/trips/<token>/expenses/new` |
| E2E-03 | List cannot load | e2e | U with one expense; `GET …/expenses` aborted | Open the list; lift the block; press `Retry` | An alert with `This trip could not be loaded. Could not reach the server.`, a `Retry` button, no `No expenses yet.`; then one list item |
| E2E-04 | Not a member lists | e2e | U with one expense; Blair joined then removed; a member of another trip | `GET` the list and the expense with no token, Blair's and the other member's; a browser with nothing stored opens the list address | Each answer 403 `not-a-member` with no `expenses` or `expense`; the browser ends at `/` |
| E2E-05 | Old records read the same | e2e | U with Alex; rows written to the local database without the new columns: USD 30.00 paid by creator, shares creator 15 and Alex 15, and a settlement Alex→creator 5 | Alex opens the list, the expense, the balances | `USD 30.00`; split rows `15.00` and `15.00`; no `Last edited by`; `Alex owes Trip creator USD 10.00` |
| E2E-06 | Yen fractions read the same | e2e | Y with Alex, Blair; database row without new columns: JPY 1000 paid by creator, shares creator 333.33, Alex 333.33, Blair 333.34 | Open the list, the expense, the balances | `JPY 1000`; `333.33`, `333.33`, `333.34`; `Alex owes Trip creator JPY 333.33`, `Blair owes Trip creator JPY 333.34` |
| E2E-07 | Old records, whole yen shown | e2e | Y with Alex; JPY 1000 paid by creator, owed by Alex | Open the list, the expense, the balances, press `Settle` | `JPY 1000`; split row `1000`; `JPY 1000` on the balance line; `Amount to settle` holds `1000` |
| E2E-08 | Unknown address | e2e | U, creator's device | Open `/trips/<token>/expenses/nope` | Alert `Expense not found.`, no "could not be loaded" text |
| E2E-09 | Yen three ways | e2e | Y with Alex, Blair; creator's device | On the record screen enter 1000, fill the other fields, save with the default even split; open balances | Before saving the previews read `333`, `333`, `334`; details the same; `Alex owes Trip creator JPY 333`, `Blair owes Trip creator JPY 334` |
| E2E-10 | Cents refused on record | e2e | Y, creator's device | Enter `1000.50`, fill the rest, press `Save expense` | `JPY amounts are whole numbers.`; no `POST` sent; the field still `1000.50` |
| E2E-11 | Server refuses cents | e2e | Y with Alex | `POST`: (a) amount 10.5 owed by creator; (b) amount 1000, shares 500.5 and 499.5; (c) KRW 10.5; (d) USD 10.5 | (a), (b) 400 `JPY amounts are whole numbers.`; (c) 400 `KRW amounts are whole numbers.`; (d) 201 |
| E2E-12 | Converted yen is whole | e2e | Y with Alex, Blair; rate USD 150; `POST` USD 10.00 paid by creator, shares in order Alex 3.33, Blair 3.33, creator 3.34 | Open balances | `Alex owes Trip creator JPY 500`, `Blair owes Trip creator JPY 500` |
| E2E-13 | Payment on a fraction | e2e | The E2E-06 data; creator's device on balances | Settle the `333.33` line: type `100.5`, press `Settle`; then `POST` 100.5 by API; then type `333.33` and settle | `JPY amounts are whole numbers.` and nothing sent; API 409 `balance-changed`; then that line is gone |
| E2E-14 | Fraction of a departed share | e2e | Y with Alex, Blair; database row: JPY 1000 paid by creator, shares creator 333.33, Alex 333.33, Blair 333.34, `evenSplit` true; Alex removed | Creator edits the amount to 1200 and saves | Split rows: Alex `333.33`, Trip creator `433`, Blair `433.67` |
| E2E-16 | Correct amount, category, date | e2e | U with Alex, Blair; Alex records USD 30 `Food` 2026-03-01 on the record screen, `Trip creator` unticked, even | Blair opens it, `Edit expense`, 40, `Transport`, `2026-03-02`, `Save changes`; opens list, balances; reloads | Details and list show `USD 40.00`, `Transport`, `2026-03-02`; `Last edited by Blair.`; split `20.00`, `20.00`; `Blair owes Alex USD 20.00`; same after reload |
| E2E-17 | Every field; unknown category | e2e | U, creator's device; one expense of 30 paid and owed by the creator, category `Souvenirs`, description `Boat` | `Edit expense`; check Category; set date `2026-04-01`, payment `Debit Card`, location `Hanoi`, clear description, currency `EUR`; save | `Souvenirs` is selected in the editor; `This date is outside your trip dates.` is shown; details show `EUR 30.00`, `Souvenirs`, `Debit Card`, `Hanoi`, `No description entered.` |
| E2E-18 | Shares do not add up | e2e | U with Alex, Blair; 30 paid by Alex, shares 15 and 15 | Change Amount to 40 only, `Save changes` | `The amounts must add up to the total.`; Amount still `40`; stored 30 |
| E2E-19 | Cents on edit | e2e | Y; JPY 1000 expense | Change Amount to `1000.50`, save | `JPY amounts are whole numbers.`; stored 1000, version 0 |
| E2E-20 | Departed payer, category only | e2e | U with Alex, Blair; 30 paid by Alex, shares 15/15, `evenSplit` true; Alex removed; Blair's device | `Edit expense`; check Payer; change category to `Shopping`; save; open balances | Payer option `Alex (left the trip)` selected; Payer `Alex`, split `15.00`, `15.00`; `Blair owes Alex USD 15.00` |
| E2E-21 | Departed, new amount | e2e | As E2E-20 | Change Amount to 40, save | Payer `Alex`; Alex `15.00`, Blair `25.00`; `Blair owes Alex USD 25.00` |
| E2E-22 | Refused currency | e2e | U with Alex, Blair; 30 paid by creator, shares Alex 15, Blair 15; Alex removed | Change currency to EUR, save | `The share of Alex stays at USD 15.00. The currency cannot change.`; list, details, balances still USD 30.00 figures |
| E2E-23 | Refused amount and boundary | e2e | As E2E-22 | Save amount `10.00`; then amount `15.00` with Blair's share `0` | First: `The share of Alex stays at USD 15.00. The amount cannot be less than USD 15.00.`, stored 30. Then saved: Alex `15.00`, Blair `0.00` |
| E2E-24 | Server keeps departed share | e2e | As E2E-22 | `PATCH` `{ currency: "EUR" }`; `PATCH` `{ amount: 10, shares: [Alex 15, Blair 0] }` | Both 409 `members-changed`; stored USD 30, shares 15/15 |
| E2E-25 | Two editors | e2e | U; one expense of 30, owed by creator; two browser contexts both in the editor | First saves 40 (owes all, split method `Even`); second enters 50 with `Even` and saves | Second sees `This expense has changed. Nothing was saved.`, no `Save changes`, heading `USD 40.00`; stored 40 |
| E2E-26 | Edit sent twice | e2e | U; 30 owed by creator; first `PATCH` reaches the server and its reply is dropped | Change the location to `Orchard`, save; save again | First: `Your change was not saved. Could not reach the server.`; then the editor closes with no alert, `Orchard`; stored version 1 |
| E2E-27 | Edit cannot reach | e2e | U; one expense; `PATCH` aborted | Change location to `Orchard`, save | `Your change was not saved. Could not reach the server.`; Location still `Orchard`; stored `Bugis` |
| E2E-28 | Not a member edits | e2e | U with one expense; Blair removed | [guard] `PATCH` with no token and with Blair's | 403 `not-a-member`; expense unchanged |
| E2E-29 | Server applies each rule | e2e | U with Alex; 30 owed by creator | `PATCH` `{ category: "Transport" }` with Alex's token; then `{ amount: 40 }` without shares; then `{ amount: 1000000000 }` | 200 with `editedByName` `Alex`, version 1; 400 `Invalid expense data.`; 400 `expense-amount-too-large`; stored 30, `Transport` |
| E2E-30 | Fraction record, category only | e2e | E2E-06 data | Change only the category to `Shopping`, save; open balances | Lines `JPY 333.33` and `JPY 333.34` as before; split unchanged |
| E2E-31 | Money edit moves to whole units | e2e | Y with Alex, Blair; rate USD 150; database row without new columns: USD 10.00 paid by creator, shares creator 3.34, Alex 3.33, Blair 3.33 | Open balances; edit only the category; open balances; then edit: amount `10`, currency JPY, `Even`; save | `JPY 499.50` twice, both times; then split `3`, `3`, `4` and lines `JPY 3` and `JPY 4` |
| E2E-32 | Delete | e2e | U with Alex; one expense of 30 paid by creator, owed by Alex | Creator: `Delete expense`, `Yes, delete`; open balances | Panel title `Delete this expense?` and its text with `USD 30.00 for Food on 2026-03-01`; address is the list, showing `No expenses yet.`; `Everyone is settled up.` |
| E2E-33 | Cancel delete | e2e | As E2E-32 | `Delete expense`, `Cancel` | Panel gone, `Delete expense` shown; list has the expense; `Alex owes Trip creator USD 30.00` |
| E2E-34 | Delete sent twice | e2e | As E2E-32; first `DELETE` reaches the server and its reply is dropped | `Delete expense`, `Yes, delete`; press `Yes, delete` again | First: `The expense was not deleted. Could not reach the server.`; then the list, `No expenses yet.`, no alert |
| E2E-35 | Deleted by someone else | e2e | U with Alex; expenses P and Q; creator has P in the editor and Q's details open in a second tab | Alex deletes both by API; creator saves a change to P, confirms delete on Q; reopens P's address; `PATCH` P by API | Both screens: `This expense has been deleted.`, link `Back to expenses`, no edit or delete button; then `Expense not found.`; API 404 `expense-deleted`; list empty |
| E2E-36 | Not a member deletes | e2e | U with one expense; Blair removed; a member of another trip | `DELETE` with no token, Blair's, the other member's; then the creator `DELETE`s an unknown id | 403 `not-a-member` and the expense still listed; unknown 404 `expense-not-found` |
| E2E-37 | Deleted leaves rates and keeps the currency | e2e | Y; one USD expense, no rate | Delete it; open balances and rates; creator `PATCH`es the trip to destination `Singapore`, same dates, `fromCurrency` `JPY` | No "Missing a rate"; rates screen lists no USD; 409 `trip-currency-fixed` |
| E2E-38 | Delete after a settlement | e2e | U with Alex; 30 paid by creator, shares creator 15, Alex 15; Alex settles 15 | Delete the expense; open balances | `Trip creator owes Alex USD 15.00` |

## 8. Steps

### Step 1 — Members see every expense, in whole yen where the currency has no cents

- **Tests:** E2E-01, E2E-02, E2E-03, E2E-04, E2E-05, E2E-06, E2E-07, E2E-08
- **Depends on:** none
- **Files:**
  - change `prisma/schema.prisma`
  - add `prisma/migrations/20261230020000_add_expense_corrections/migration.sql`
  - add `lib/expenseRecord.ts`
  - change `lib/types.ts`
  - change `lib/sharedExpenses.ts`
  - change `lib/tripLedger.ts`
  - change `lib/tripErrors.ts`
  - change `lib/tripScreens.ts`
  - add `components/SharedExpenseList.tsx`
  - add `app/trips/[token]/expenses/page.tsx`
  - change `app/api/trips/[id]/expenses/route.ts`
  - change `app/api/trips/[id]/expenses/[expenseId]/route.ts`
  - change `components/TripLoadState.tsx`
  - change `components/SharedExpenseDetail.tsx`
  - change `components/SharedExpenseForm.tsx`
  - change `components/AttributionFields.tsx`
  - change `components/ExpenseSummary.tsx`
  - change `components/TripBalances.tsx`
  - change `components/ConfirmSettleBalance.tsx`
  - change `app/expenses/[id]/page.tsx`
  - add `e2e/correct-shared-expenses.spec.ts`
  - change `e2e/support/sharedTrips.ts`
  - change `e2e/020-attribute-an-expense-to-payer-and-split.spec.ts`
  - change `e2e/keep-trip-access.spec.ts`
  - change `e2e/keep-trip-details-current.spec.ts`
  - change `e2e/show-members-by-name.spec.ts`
  - change `e2e/start-a-shared-trip.spec.ts`
  - change `e2e/reliable-expense-entry.spec.ts`
  - change `e2e/shared-money-design.spec.ts`
- **Risk:** high — adds the migration and implements "a delete is a mark": every read goes through `findExpenses`.
- **Verify:**
  - `npx playwright test e2e/correct-shared-expenses.spec.ts -g "E2E-0[1-8]"` → 8 passed
  - `npx playwright test e2e/020-attribute-an-expense-to-payer-and-split.spec.ts e2e/keep-trip-access.spec.ts e2e/keep-trip-details-current.spec.ts e2e/show-members-by-name.spec.ts e2e/start-a-shared-trip.spec.ts e2e/reliable-expense-entry.spec.ts e2e/shared-money-design.spec.ts --workers=1` → all passed
- **Stop-if:** a row written without the new columns reads or nets differently from before (E2E-05, E2E-06), or an expense row is read somewhere `git grep "expense\.find"` did not show.
- **Notes:** The migration carries all five columns; `deletedBy` is filtered from the start. Old specs change only their asserted yen and dong text (`1200`, `500`, `2250`, `999999999`, yen split rows and prefills) and DESIGN-B7's expected caller, now `lib/expenseRecord.ts`.

### Step 2 — Recording and paying follow the whole-unit rules, through the one editor

- **Tests:** E2E-09, E2E-10, E2E-11, E2E-12, E2E-13
- **Depends on:** Step 1
- **Files:**
  - change `lib/money.ts`
  - change `lib/sharedExpenses.ts`
  - change `lib/balances.ts`
  - change `lib/tripLedger.ts`
  - add `lib/expenseInput.ts`
  - add `lib/expenseDraft.ts`
  - add `components/SharedExpenseEditor.tsx`
  - change `components/SharedExpenseForm.tsx`
  - change `components/SharedExpenseDetail.tsx`
  - change `components/AttributionFields.tsx`
  - change `components/ConfirmSettleBalance.tsx`
  - change `components/TripBalances.tsx`
  - change `app/api/trips/[id]/expenses/route.ts`
  - change `app/api/trips/[id]/settlements/route.ts`
  - change `e2e/correct-shared-expenses.spec.ts`
  - change `e2e/support/sharedTrips.ts`
  - change `e2e/020-attribute-an-expense-to-payer-and-split.spec.ts`
- **Risk:** high — changes netting and payment rules; implements "a row with `wholeUnits` false nets as today".
- **Verify:**
  - `npx playwright test e2e/correct-shared-expenses.spec.ts -g "E2E-(09|1[0-3])"` → 5 passed
  - `npx playwright test e2e/correct-shared-expenses.spec.ts e2e/020-attribute-an-expense-to-payer-and-split.spec.ts e2e/021-view-trip-balances.spec.ts e2e/022-settle-up-a-balance.spec.ts e2e/record-shared-money-once.spec.ts e2e/reliable-expense-entry.spec.ts e2e/safety-batch-acceptance.spec.ts e2e/show-members-by-name.spec.ts e2e/start-a-shared-trip.spec.ts e2e/shared-money-design.spec.ts --workers=1` → all passed
- **Stop-if:** E2E-06 stops passing, or any existing SGD balance changes.
- **Notes:** The record screen becomes `SharedExpenseEditor` with `newDraft`. The details screen's split editor keeps working and only passes the currency on; Step 3 replaces it. `lib/expenseDraft` and `lib/expenseInput` import no `lib/storage`, `lib/db` or React, so the caller passes `checkDraft` the category names. The one old assertion here is 020's "SGD 10.00 split 3 ways", which records in yen.

### Step 3 — Members correct any expense

- **Tests:** E2E-14, E2E-16, E2E-17, E2E-18, E2E-19, E2E-20, E2E-21, E2E-22, E2E-23, E2E-24, E2E-25, E2E-26, E2E-27, E2E-28, E2E-29, E2E-30, E2E-31
- **Depends on:** Step 2
- **Files:**
  - change `lib/sharedExpenses.ts`
  - change `lib/expenseInput.ts`
  - change `lib/expenseDraft.ts`
  - change `lib/expenseRecord.ts`
  - change `lib/tripErrors.ts`
  - change `components/SharedExpenseEditor.tsx`
  - change `components/SharedExpenseForm.tsx`
  - change `components/SharedExpenseDetail.tsx`
  - change `components/AttributionFields.tsx`
  - change `app/api/trips/[id]/expenses/[expenseId]/route.ts`
  - change `e2e/correct-shared-expenses.spec.ts`
  - change `e2e/support/sharedTrips.ts`
  - change `e2e/020-attribute-an-expense-to-payer-and-split.spec.ts`
  - change `e2e/keep-trip-access.spec.ts`
  - change `e2e/record-shared-money-once.spec.ts`
  - change `e2e/safety-batch-acceptance.spec.ts`
  - change `e2e/show-members-by-name.spec.ts`
- **Risk:** high — who may change money, and the fixed share of someone who has left.
- **Verify:**
  - `npx playwright test e2e/correct-shared-expenses.spec.ts -g "E2E-(14|1[6-9]|2[0-9]|3[01])"` → 17 passed
  - `npx playwright test e2e/020-attribute-an-expense-to-payer-and-split.spec.ts e2e/keep-trip-access.spec.ts e2e/record-shared-money-once.spec.ts e2e/safety-batch-acceptance.spec.ts e2e/safety-batch-thermos-b2.spec.ts e2e/show-members-by-name.spec.ts --workers=1` → all passed
- **Stop-if:** a `PATCH` carrying only `payerParticipantId` and `shares` is no longer accepted.
- **Notes:** Old specs: the buttons become "Edit expense" / "Save changes". In 020, a departed stored payer is now offered and kept (replace "not offered" and "blocked until a new payer is chosen"). In E2E-ACC-13 one of the two screens now shows "This expense has changed. Nothing was saved." and the stored split is the other's.

### Step 4 — Members delete an expense

- **Tests:** E2E-32, E2E-33, E2E-34, E2E-35, E2E-36, E2E-37, E2E-38
- **Depends on:** Step 3
- **Files:**
  - change `lib/sharedExpenses.ts`
  - change `components/SharedExpenseDetail.tsx`
  - change `app/api/trips/[id]/expenses/[expenseId]/route.ts`
  - change `e2e/correct-shared-expenses.spec.ts`
  - change `e2e/support/sharedTrips.ts`
  - change `REFERENCE.md`
  - change `components/SharedExpenseEditor.tsx`
- **Risk:** high — removes money from a group's balances.
- **Verify:**
  - `npx playwright test e2e/correct-shared-expenses.spec.ts -g "E2E-3[2-8]"` → 7 passed
- **Stop-if:** a deleted expense still counts in balances or rates, or no longer fixes the trip currency.
- **Notes:** `REFERENCE.md` describes the list route and page, the `PATCH`/`DELETE` routes, the new modules and columns, and the whole-unit rule, replacing its "Edit split" and split-only `PATCH` text. The editor's draft, errors, save error, unsaved-changes warning and submit handling may move into a `useExpenseDraft` hook to keep the component short; it stays unexported in `components/SharedExpenseEditor.tsx`, with no `hooks/` file (the design lists none), and `REFERENCE.md` says so.
