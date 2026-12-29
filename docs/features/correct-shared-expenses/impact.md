# List, Edit And Delete Shared Expenses — Impact

> Spec: [spec.md](spec.md). Date: 2026-12-29.

## Files

`Verified`: **o** = file opened; **g** = `git grep` / `grep` for its callers or asserted text; **free** = path not in `git ls-files`.

| Path | Class | Verified | Callers affected | Why |
| ---- | ----- | -------- | ---------------- | --- |
| `prisma/schema.prisma` | change | o | every Prisma read and write of `Expense` | Five new `Expense` columns |
| `prisma/migrations/20261230020000_add_expense_corrections/migration.sql` | add | free | the live app | Additive columns only |
| `lib/expenseRecord.ts` | add | free | both expense routes, `lib/tripLedger.ts` | Only reads and serializer of expenses |
| `lib/expenseInput.ts` | add | free | both expense routes | One body parser |
| `lib/expenseDraft.ts` | add | free | editor | Draft, checks, payload |
| `components/SharedExpenseEditor.tsx` | add | free | record and detail screens | One expense form |
| `components/SharedExpenseList.tsx` | add | free | list page | The list |
| `app/trips/[token]/expenses/page.tsx` | add | free | trip screen row | List route |
| `lib/types.ts` | change | o | `SharedExpense` users | `version`, `evenSplit`, `editedByName` |
| `lib/money.ts` | change | o | shared screens, `lib/expenseInput.ts` | Whole-unit helpers |
| `lib/sharedExpenses.ts` | change | o, g | `AttributionFields`, both expense components, `lib/tripAccess.ts`, `lib/tripPeople.ts`, `lib/balances.ts`; constant only: `lib/membership.ts`, the settlements and participant routes | Money rule, currency-aware even split, list/edit/delete calls |
| `lib/balances.ts` | change | o, g | `lib/tripLedger.ts`, settlements route, `TripBalances`, `ConfirmSettleBalance` | Whole-unit netting and payments |
| `lib/tripLedger.ts` | change | o | balances, settlements, exchange-rates, trip routes | Reads through `findExpenses` |
| `lib/tripErrors.ts` | change | o | `lib/tripApi.ts`, `TripLoadState` | Three codes, none leaves the trip |
| `lib/tripScreens.ts` | change | o, g | `SharedTripHome`, `ShareTripLink` (Settings) | "Expenses" row |
| `components/SharedExpenseForm.tsx` | change | o | `app/trips/[token]/expenses/new/page.tsx` | Uses the editor |
| `components/SharedExpenseDetail.tsx` | change | o | detail page | Edit, delete, editor shown by |
| `components/AttributionFields.tsx` | change | o, g | the two expense components only | Currency format, payer options |
| `components/ExpenseSummary.tsx` | change | o, g | shared detail, `app/expenses/[id]/page.tsx` | Heading takes the amount as text |
| `components/TripBalances.tsx` | change | o | balances page | Whole-unit display |
| `components/ConfirmSettleBalance.tsx` | change | o | `TripBalances` | Whole-unit prefill and check |
| `components/TripLoadState.tsx` | change | o | every shared screen | Expense-not-found sentence |
| `app/expenses/[id]/page.tsx` | change | o | none | Passes today's text to the heading |
| `app/api/trips/[id]/expenses/route.ts` | change | o | record screen, many specs | List `GET`; record under lock |
| `app/api/trips/[id]/expenses/[expenseId]/route.ts` | change | o | detail screen, specs | Full `PATCH`, `DELETE` |
| `app/api/trips/[id]/settlements/route.ts` | change | o | balances screen | Whole payments |
| `app/api/trips/[id]/exchange-rates/route.ts` | read-only | o | none | Its rate list comes from `lib/tripLedger.ts` |
| `lib/tripAccess.ts`, `lib/tripLock.ts`, `lib/tripPeople.ts`, `lib/requestBody.ts`, `lib/membership.ts`, `lib/tripApi.ts`, `hooks/useSharedTrip.ts`, `components/ConfirmPanel.tsx`, `components/ExpenseFields.tsx`, `components/Field.tsx` | read-only | o | none | Reused as they are |
| `lib/storage.ts`, `lib/export.ts`, `components/ExpenseForm.tsx` | don't-touch | g | none | Solo data and screens |
| `e2e/correct-shared-expenses.spec.ts` | add | free | none | This slice's rows |
| `e2e/support/sharedTrips.ts`, `e2e/support/database.ts` | change / read-only | o | all shared specs | Helpers for new rows; `database.ts` is used as is |
| `e2e/020-attribute-an-expense-to-payer-and-split.spec.ts` | change | o | none | Yen trip: decimals, yen split, button names, departed payer |
| `e2e/keep-trip-access.spec.ts` | change | g, o | none | "JPY 1200.00", settle prefill "500.00", "Edit split" |
| `e2e/keep-trip-details-current.spec.ts` | change | g, o | none | "JPY 2250.00" |
| `e2e/show-members-by-name.spec.ts` | change | g, o | none | "500.00", "JPY 500.00", "JPY 300.00", "Edit split" |
| `e2e/start-a-shared-trip.spec.ts` | change | g, o | none | "JPY 500.00" |
| `e2e/reliable-expense-entry.spec.ts` | change | g, o | none | Shared detail "VND 999999999.00" |
| `e2e/record-shared-money-once.spec.ts` | change | o | none | "Edit split" / "Save split" |
| `e2e/safety-batch-acceptance.spec.ts` | change | o | none | Button names; E2E-ACC-13 second save is refused |
| `e2e/shared-money-design.spec.ts` | change | o | none | DESIGN-B7 expects `lib/tripLedger.ts` to call `.expense.findMany(` |
| `REFERENCE.md` | change | g | none | Describes "Edit split" and the expense routes |

## Safety facts

| Change | Safety fact | Level reached (1–5) | Proof |
| ------ | ----------- | ------------------- | ----- |
| Migration | Every new column is nullable or has a default, so rows and inserts of the live code stay valid | 3 | `Expense` in `prisma/schema.prisma`; the five columns are `editedBy?`, `deletedBy?`, `version default 0`, `wholeUnits default false`, `evenSplit default false` |
| Netting | A row with `wholeUnits` false goes through today's `convertExpense` unchanged, so old balances read the same | 2, **unproven** until E2E-05 and E2E-06 pass | `lib/balances.ts`, `convertExpense` |
| Delete is a mark | The only reads of expense rows are in `lib/tripLedger.ts` (rates, balances, `isCurrencyFixed`) and the two expense routes | 2 | `git grep "expense\.find"` over `app lib` |
| `PATCH` widened | A body with only payer and shares still works, because a field left out keeps its stored value | 3 | `parseSplit` in the `[expenseId]` route accepts exactly those two today |
| `PATCH` resend | An expense already as asked writes nothing, so a lost reply can be repeated | 3 | Compare before the version check, under `withTripLock` |
| Trip screens row | `TripScreenRows` is the only renderer; no spec asserts the full list of rows | 2 | `grep -rn TripScreenRows`; `start-a-shared-trip.spec.ts:173` loops over named links only |
| Date warning on the shared form | `Field` draws a warning as `role="status"`, so specs that list the form's alerts are unaffected | 2 | `components/Field.tsx` |

**Risks**

- Yen shown without decimals breaks older specs that the design does not list (`keep-trip-details-current`, `show-members-by-name`, `start-a-shared-trip`), certain × low. Carried in Step 1 Files (D17).
- The split method is not stored today, so two scenarios with the same "15.00 / 15.00" data expect different results after an amount change. Carried by D9, E2E-16, E2E-18.
- A past double save left two rows for one departed person (`[expenseId]` route, the duplicate check); sending shares would block every edit. Carried by the Contract (unchanged split is not sent) and E2E-ACC style `safety-batch-thermos-b2` in Step 3's Verify.

**Cleared**

- No spec compares a whole `SharedExpense` object, so added fields break none (`grep toStrictEqual` over `e2e/`).
- `DESIGN-B2` and `B9` hold: bodies are read through `readBody`, the migration only adds.

**Before merge**: old rows read the same (E2E-05, E2E-06); a removed member can neither list nor delete (E2E-04, E2E-36); a resent edit or delete applies once (E2E-26, E2E-34).
