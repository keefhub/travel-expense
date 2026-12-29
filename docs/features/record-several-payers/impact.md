# Record A Bill Paid By Several People — Impact

> Spec: [spec.md](spec.md). Date: 2026-12-29.

## Files

"Opened" means read in full or at the lines cited; "ls" means `ls` of the folder, which shows the path is free.

| Path | Class | Verified | Callers affected | Why |
| ---- | ----- | -------- | ---------------- | --- |
| `prisma/schema.prisma` | change | opened | generated client | `ExpensePayer` and its relations |
| `prisma/migrations/20261230030000_add_expense_payers/migration.sql` | add | ls; in the design's `Adds:` | `e2e/shared-money-design.spec.ts` B9 | new table |
| `lib/types.ts` | change | opened | readers of `SharedExpense` | `payers` |
| `lib/sharedExpenses.ts` | change | opened | `lib/expenseDraft.ts`, both expense routes, `lib/expenseInput.ts` | payer rules; two signatures change |
| `lib/expenseInput.ts` | change | opened | both expense routes | reads `payers` |
| `lib/expenseRecord.ts` | change | opened | both expense routes, `lib/tripLedger.ts` | includes rows, `payersOf`, writing |
| `lib/expenseDraft.ts` | change | opened | `SharedExpenseForm`, `SharedExpenseDetail`, `SharedExpenseEditor` | draft fields, payload |
| `lib/balances.ts` | change | opened | `lib/tripLedger.ts`, balances and settlement screens | credits per payer |
| `lib/tripLedger.ts` | change | opened | balances, settlements and rates routes | passes `payers` |
| `app/api/trips/[id]/expenses/route.ts` | change | opened | record screen, list, specs that `POST` | accepts and writes payers |
| `app/api/trips/[id]/expenses/[expenseId]/route.ts` | change | opened | details screen, specs that `PATCH` | same, and D14 |
| `components/AttributionFields.tsx` | change | opened | `SharedExpenseEditor` only | payer select leaves; list extracted |
| `components/SharedExpenseEditor.tsx` | change | opened | record and details screens | `PayerFields`, `applyDraftChange` |
| `components/SharedExpenseForm.tsx` | change | opened | record page | only if the editor's props change |
| `components/SharedExpenseDetail.tsx` | change | opened | expense page | `Paid by` section, editor seed |
| `components/SharedExpenseList.tsx` | change | opened | expenses page | all payer names |
| `components/PersonAmounts.tsx` | add | ls; in `Adds:` | — | shared list |
| `components/PayerFields.tsx` | add | ls; in `Adds:` | — | who paid |
| `e2e/record-several-payers.spec.ts` | add | ls | — | this slice's rows |
| `e2e/support/sharedTrips.ts`, `e2e/support/database.ts` | change | opened | every spec importing them | helpers, only if needed |
| `e2e/020-attribute-an-expense-to-payer-and-split.spec.ts`, `e2e/correct-shared-expenses.spec.ts`, `e2e/record-shared-money-once.spec.ts`, `e2e/reliable-expense-entry.spec.ts`, `e2e/safety-batch-thermos-b2.spec.ts`, `e2e/show-members-by-name.spec.ts` | change | `git grep` for payer, checkbox counts, `toEqual` | — | regression; no assertion found that becomes false (D18) |
| `REFERENCE.md` | change | grep | — | describes the slice |
| `lib/tripPeople.ts` | change | opened; `git grep withCurrentNames` | `lib/expenseRecord.ts` only | `withCurrentNames` renames payer rows |
| `lib/money.ts` | read-only | opened | — | `apportion`, `amountProblem`, `formatMoney` |
| `app/api/trips/[id]/participants/[participantId]/route.ts` | read-only | opened | — | removal deletes the row; set-null does the rest |
| `lib/storage.ts` | don't-touch | design B4 | — | no stored device shape changes |

## Safety facts

| Change | Safety fact | Level reached (1–5) | Proof |
| ------ | ----------- | ------------------- | ----- |
| New table | Additive: the code already live never reads or writes it, and no existing row changes | 3 | only `CREATE TABLE`, indexes and foreign keys; design-B9 test forbids anything else |
| Netting | An expense with no payer rows takes today's path, since `payers` is passed only for two or more | unproven | `lib/balances.ts:183-194` is the one credit line; Step 1 Stop-if, E2E-10 |
| Payer rows | Only the two expense routes write expenses, so rows and the expense's columns cannot drift | 2 | `git grep expense` writes: `expenses/route.ts:93`, `[expenseId]/route.ts:148` and `:248` (DELETE sets only `deletedBy`), and `expenseShare.deleteMany` at `:68`; removal only sets foreign keys null |
| Departed payer | Removing a participant leaves the snapshot and name, so `isDepartedShare` holds for a payer row | 2 | `lib/tripLedger.ts:13`; `participants/[participantId]/route.ts:111-114` |
| Money check signature | `checkExpenseMoney` and `checkSplitChange` have no caller outside the draft and the two routes | 2 | `git grep` of both names; the compiler fails a missed caller |
| Stored-side skip | A payers-only edit of an older yen record with 333.33 shares is not refused for its unchanged shares | 3 | spec Contract, "unless amount, currency and shares are all as stored" |

**Risks**

- A page opened before the deploy edits a several-payer expense and drops payers. Carried by D14, E2E-03.
- A payer-only change sends no split, so a payer sum checked only with the split would be skipped (`lib/expenseDraft.ts:247-253`). Carried by the Contract's Draft section, E2E-20, E2E-14.
- `apportion` gives no leftover when every part is fixed (`lib/money.ts:49-58`). Carried by D13, E2E-06.
- A total changed with unchanged payers: `samePayers` alone would skip the sum. Carried by the Contract's order, E2E-19.
- Rolling the deploy back after a several-payer expense exists would credit its first payer with the whole amount. Low likelihood; nothing is lost, and redeploying restores it.

**Cleared**

- Currency lock: `isCurrencyFixed` counts expense rows, not payers.
- Older specs that compare a whole stored expense compare two replies of the same code, so the added `payers` does not break them.
- Older tick-box counts (`show-members-by-name` 927, 1039; `020` 648): the new choice is radios (D5).

**Before merge**: E2E-10 (old money reads the same), E2E-05 and E2E-06 (credits), E2E-03 (old page). The owner applies the migration to production first (intent §7).
