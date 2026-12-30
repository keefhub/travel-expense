# Categories That Belong To The Trip — Impact

> Spec: [spec.md](spec.md). Date: 2026-12-30.

## Files

"Opened" means read in this pass; "ls-files" means `git ls-files` shows it, or for `add` shows the path free.

| Path | Class | Verified | Callers affected | Why |
| ---- | ----- | -------- | ---------------- | --- |
| `prisma/migrations/20261231010000_add_trip_categories/migration.sql` | add | ls-files; newest is `20261231000000_add_trip_owner` | migration workflow on merge | New table |
| `prisma/schema.prisma` | change | opened | Prisma client | Model `TripCategory`, relation on `Trip` |
| `lib/tripCategories.ts` | add | ls-files | new | Defaults, name rules, client calls |
| `lib/categoryRecord.ts` | add | ls-files | category and expense routes | Stored categories |
| `app/api/trips/[id]/categories/route.ts` | add | ls-files | new | The route |
| `lib/expenseRecord.ts` | change | opened | expense routes, `lib/categoryRecord.ts` | Reads and renames category names |
| `lib/tripErrors.ts` | change | opened | every trip route and screen | Four codes |
| `lib/categories.ts` | change | opened | `CategoryManager`, `AddCategoryModal`, `ExpenseForm`, `SharedExpenseForm`, `SharedExpenseDetail` | Defaults move out |
| `app/api/trips/[id]/expenses/route.ts` | change | opened | record screen | Stores names, refuses a removed one |
| `app/api/trips/[id]/expenses/[expenseId]/route.ts` | change | opened | edit screen | Same |
| `lib/paymentRetry.ts` | change | opened | `components/TripBalances.tsx:132` | `createRetryKeys` (with `forget`) under the same wrapper |
| `lib/tripScreens.ts` | change | opened | `SharedTripHome`'s `TripScreenRows`, also used by `components/ShareTripLink.tsx:127`; `TripBalances` uses `rates` only | New row |
| `lib/types.ts` | change | ls-files | the editor and its two parents | `SaveOutcome` moves in |
| `hooks/useCategoryActions.ts`, `components/TripCategories.tsx`, `app/trips/[token]/categories/page.tsx` | add | ls-files | new | The screen |
| `components/CategoryManager.tsx` | change | opened | only `app/categories/page.tsx` | List and actions as props |
| `components/AddCategoryModal.tsx` | change | opened | only `components/ExpenseForm.tsx` | Action as a prop |
| `app/categories/page.tsx`, `components/ExpenseForm.tsx` | change | opened | solo screens | Pass the storage functions and today's sentences |
| `components/SharedExpenseEditor.tsx`, `components/SharedExpenseForm.tsx`, `components/SharedExpenseDetail.tsx` | change | opened | the record and detail pages | Trip categories, add while recording |
| `lib/expenseDraft.ts` | change | opened in part | the editor | `categoryChoices`: the option list and the emptying rule |
| `e2e/keep-trip-categories.spec.ts` | add | ls-files | — | This slice's rows |
| `e2e/start-a-shared-trip.spec.ts` | change | opened in part | — | Two tests replaced |
| `e2e/020-attribute-an-expense-to-payer-and-split.spec.ts` | change | opened in part | — | Helper picks the category by option index |
| `features/OVERVIEW.md`, `REFERENCE.md` | change | opened in part | — | Standing documents |
| `components/ExpenseFields.tsx` | read-only | opened | both forms | `onAddCategory` already exists |
| `hooks/useSharedTrip.ts`, `components/TripLoadState.tsx`, `components/ConfirmDialog.tsx`, `lib/tripAccess.ts`, `lib/tripLock.ts`, `lib/requestBody.ts` | read-only | opened | — | Reused as they are |
| `lib/storage.ts`, `lib/expenseInput.ts`, `lib/expenses.ts`, `package.json` | don't-touch | opened | — | No key, parse rule or dependency changes |

## Safety facts

| Change | Safety fact | Level reached (1–5) | Proof |
| ------ | ----------- | ------------------- | ----- |
| 1. Migration | A new table only, so the live code, which never names it, keeps working | 3 | No existing column or table is altered; `e2e/retire-solo-design.spec.ts` DESIGN-B8 checks the SQL |
| 2. Rename rewrites `Expense.category` | Nothing money depends on it, and only two writers set it | 2 | `git grep` for `createExpense\(\|updateExpense\(\|\.expense\.(create\|update)`: `expenses/route.ts:87`, `[expenseId]/route.ts:151`, and `:183`, which sets `deletedBy` only; a rename leaves `version` |
| 3. New route | Token checked before any read or write, inside the lock | 2 | `lib/tripAccess.ts` `requireTripMember`; E2E-09 |
| 4. Expense save rule | An identical re-send still answers 200, and a name with no row is stored before an edit can remove it | 2 | `[expenseId]/route.ts:142` returns before later checks; E2E-10, E2E-12 |
| 5. Editor stays open over reloaded data | `checkDraft` takes `stored` from the latest data today (`SharedExpenseDetail.tsx` `ExpenseEdit`), so a reload would send another member's new `version` with the old typed fields | 3, unproven until E2E-25 | The server compares `version` only (`[expenseId]/route.ts:143`); spec D18, Step 5 |

**Risks**

- A re-save silently overwrites another member's edit (`components/SharedExpenseDetail.tsx`, `ExpenseEdit`): likely if unhandled, high cost. D18, E2E-25.
- An edit changes the only expense under a row-less name and the name vanishes (`app/api/trips/[id]/expenses/[expenseId]/route.ts:151`). D5, E2E-12.
- A form open before the deploy offers the device's names; saving one creates a trip category (D9). Harmless, accepted.
- "+ Add New" becomes the first option of the shared category list: `e2e/020…:313` picks by index. Step 5.
- The "Categories" row appears on the trip page and the solo Settings card: two older tests count no such link. Step 4.

**Cleared**

- Balances, settlements and the ledger do not read `category` (`lib/tripLedger.ts`, `lib/balances.ts`).
- Deleting a trip removes its categories by cascade; `DELETE /api/trips/[id]` is unchanged.
- Solo category behaviour is unchanged; `lib/categories.ts` keeps its rules and storage key.
- `redesign.spec.ts` selects option 0 on the solo form only, which keeps its "+ Add New".

**Older specs opened**: `start-a-shared-trip` (E2E-21 and E2E-46 are replaced; E2E-20, 22 to 24 must keep passing), `correct-shared-expenses` (E2E-17, an unknown category stays offered: keeps passing), `020-attribute…` (helper only), `e2e/patched-framework-fresh-install.spec.ts` (E2E-06, solo list: keeps passing), `retire-solo-design` (B1 to B15 keep passing), `010-categories` (keeps passing, by its titles and locators). Not read in full: searched across `e2e/` for what this slice changes (category pickers chosen by position or option list, counted trip links, device categories on shared forms, request counts on the expense forms), found no contradiction, and they must keep passing: `e2e/009-dashboard-show-more.spec.ts`, `e2e/016-generate-shareable-trip-link.spec.ts`, `e2e/017-join-a-shared-trip-via-link.spec.ts`, `e2e/018-switch-between-multiple-trips.spec.ts`, `e2e/019-manage-trip-participants.spec.ts`, `e2e/021-view-trip-balances.spec.ts`, `e2e/022-settle-up-a-balance.spec.ts`, `e2e/delete-a-shared-trip.spec.ts`, `e2e/hand-over-a-trip.spec.ts`, `e2e/keep-trip-access.spec.ts`, `e2e/keep-trip-details-current.spec.ts`, `e2e/record-several-payers.spec.ts`, `e2e/record-shared-money-once.spec.ts`, `e2e/reliable-expense-entry.spec.ts`, `e2e/safe-country-change.spec.ts`, `e2e/safety-batch-acceptance.spec.ts`, `e2e/safety-batch-design.spec.ts`, `e2e/safety-batch-thermos-b1.spec.ts`, `e2e/safety-batch-thermos-b2.spec.ts`, `e2e/safety-batch-thermos-b3.spec.ts`, `e2e/safety-batch-thermos-b4.spec.ts`, `e2e/shared-money-acceptance.spec.ts`, `e2e/shared-money-design.spec.ts`, `e2e/shared-money-thermos-r2.spec.ts`, `e2e/show-members-by-name.spec.ts`, `e2e/undo-a-settlement.spec.ts`, `e2e/warn-before-affecting-friends.spec.ts`.

**Before merge**: E2E-25 (overwrite), E2E-05 and E2E-21 (balances unchanged by a rename), E2E-12.
