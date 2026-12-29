# Expense Entry That Records What Was Meant — Impact

> Spec: [spec.md](spec.md). Date: 2026-12-29.

## Files

| Path | Class | Verified | Callers affected | Why |
| ---- | ----- | -------- | ---------------- | --- |
| `lib/localDate.ts` | add | `git ls-files lib`: path free | the two forms | Device-local date |
| `lib/expenses.ts` | change | opened | `ExpenseForm`, `SharedExpenseForm`; `components/Dashboard.tsx` imports the list helpers only; `app/page.tsx` imports the flag key only | Limit, message, initial-values parameter |
| `lib/tripErrors.ts` | change | opened | `TRIP_ERRORS` readers: `lib/tripApi.ts`, `components/JoinTrip.tsx`, `refuse`, `leavesTrip`, `leftMessage` | New code |
| `app/api/trips/[id]/expenses/route.ts` | change | opened | `createSharedExpense`; e2e specs that post expenses | Server check |
| `components/ExpenseForm.tsx` | change | opened | `app/expenses/new/page.tsx` | Date, single save |
| `components/SharedExpenseForm.tsx` | change | opened | `app/trips/[token]/expenses/new/page.tsx` | Date, single save |
| `REFERENCE.md` | change | searched | none | Describes the files above |
| `e2e/reliable-expense-entry.spec.ts` | add | `git ls-files e2e`: path free | none | Tests |
| `hooks/useSubmitOnce.ts` | read-only | opened | — | Reused |
| `hooks/useUnsavedChangesWarning.ts` | read-only | opened | — | Reused |
| `lib/countries.ts` | read-only | grep: no imports | — | Loaded by `lib/expenses.ts` |
| `lib/sharedExpenses.ts`, `lib/tripApi.ts` | read-only | opened | — | Send and error mapping as today |
| `app/api/trips/[id]/expenses/[expenseId]/route.ts` | don't-touch | opened | — | Split editing does not apply the limit |
| `lib/storage.ts` | don't-touch | grep | — | No stored shape changes |

Older tests under the tightened rule: a search of `e2e/` for numbers of ten or more digits found no amount (only
migration folder names), so no test data changes.

## Safety facts

| Change | Safety fact | Level reached | Proof |
| ------ | ----------- | ------------- | ----- |
| Limit in `validateExpenseForm` | Stored expenses are never re-validated | 3 | `git grep validateExpenseForm`: the two forms and `submitExpense`, which validates only the new values and appends to the stored list unread (`lib/expenses.ts`, `submitExpense`) |
| New trip error code | It can never make a device forget a trip | 2 | `leaves: null`; `leavesTrip` in `lib/tripErrors.ts` returns the row's `leaves` |
| Device-local date | The present UTC date is the wrong day in both story cases | 3 | Walked: 07:00 on 15 March at +08:00 is 23:00 UTC on the 14th; 21:00 on 15 March at -04:00 (US daylight time) is 01:00 UTC on the 16th. Both forms take `toISOString().slice(0, 10)` today |
| `useSubmitOnce` on both forms | A second call in the same tick is ignored, and `"done"` stays closed | 2 | `hooks/useSubmitOnce.ts`, `run` and `attempt` |
| `lib/tripErrors.ts` imports `lib/expenses.ts` | No import cycle and nothing server-only reaches the client | 3 | `lib/expenses.ts` has one runtime import, `lib/countries.ts`, which has none |

**Risks**

- A guard left closed after a refusal would strand the form: spec D5; E2E-07, E2E-08, E2E-13.
- The shared form's present guard reopens in `finally` before the next page appears (`components/SharedExpenseForm.tsx`, `handleSubmit`), so a late tap records twice: E2E-12.
- The number written anywhere else in app code fails design B9: spec Must not, Step 2 Verify.

**Cleared**

- The route's membership check runs before field checks and is not moved.
- 999999999 in cents is far inside the exact integer range used by the split sum check.

**Before merge**: the date on both forms (E2E-01 to E2E-04), the server refusal (E2E-09), a late second tap (E2E-12).
