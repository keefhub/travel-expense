# Factory log: correct-shared-expenses

Rendered by `npm run factory -- close` (or `log`) from events.jsonl, the DONE worker reports and completion.md. Do not edit.

## Events

| Time | Type | Step | Station | Attempt | Outcome | Model | Tokens in/out/cache read/cache write | Duration |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-12-29T09:30:59.361Z | dispatch | - | story-write | 1 | done | claude-sonnet-5-6 | 16/10597/379690/81618 | 66.6s |
| 2026-12-29T09:35:45.467Z | dispatch | - | story-write | 2 | done | claude-sonnet-5-6 | 12/9233/176437/51929 | 59.5s |
| 2026-12-29T17:13:54.469Z | dispatch | - | spec-write | 1 | done | claude-sonnet-5-6 | 32/63103/2714159/276215 | 401.9s |
| 2026-12-29T17:16:49.858Z | dispatch | - | spec-verify | 1 | pass | claude-sonnet-5-6 | 26/28200/1949575/237417 | 174.2s |
| 2026-12-29T17:19:52.377Z | dispatch | - | spec-cold-read | 1 | pass | claude-sonnet-5-6 | 20/27938/808534/181129 | 181.2s |
| 2026-12-29T17:20:53.235Z | dispatch | - | spec-revise | 1 | done | claude-sonnet-5-6 | 20/9460/714169/107339 | 59.6s |
| 2026-12-29T17:23:48.697Z | dispatch | 1 | tests | 1 | done | claude-sonnet-5-6 | 42/19377/1768864/116808 | 167.1s |
| 2026-12-29T17:27:51.994Z | red | 1 | - | - | pass | - | - | - |
| 2026-12-29T17:40:26.162Z | dispatch | 1 | implement | 1 | done | claude-sonnet-5-6 | 18/16875/772792/110542 | 753.1s |
| 2026-12-29T17:43:45.270Z | gate | 1 | - | - | pass | - | - | - |
| 2026-12-29T17:45:01.742Z | dispatch | 1 | risk-review | 1 | fail | claude-sonnet-5-6 | 18/10789/541515/102382 | 75.4s |
| 2026-12-29T17:47:27.605Z | dispatch | 1 | fix | 2 | done | claude-sonnet-5-6 | 8/1563/146674/31114 | 144.9s |
| 2026-12-29T17:50:46.108Z | gate | 1 | - | - | pass | - | - | - |
| 2026-12-29T17:51:47.342Z | dispatch | 1 | risk-review | 2 | fail | claude-sonnet-5-6 | 16/8924/470117/96869 | 60.4s |
| 2026-12-29T17:51:47.344Z | stop | - | - | - | risk-review-failed | - | - | - |
| 2026-12-29T17:53:30.100Z | dispatch | 1 | tests | 1 | done | claude-sonnet-5-6 | 20/5142/493548/50853 | 71.3s |
| 2026-12-29T17:56:43.166Z | gate | 1 | - | - | pass | - | - | - |
| 2026-12-29T17:57:59.697Z | dispatch | 1 | risk-review | 2 | pass | claude-sonnet-5-6 | 18/11669/570996/98301 | 75.8s |
| 2026-12-29T17:57:59.888Z | commit | 1 | - | 2 | committed | - | - | - |
| 2026-12-29T17:59:35.090Z | dispatch | 2 | tests | 1 | done | claude-sonnet-5-6 | 20/9619/688478/82492 | 86.7s |
| 2026-12-29T18:04:14.424Z | red | 2 | - | - | pass | - | - | - |
| 2026-12-29T18:11:38.250Z | dispatch | 2 | implement | 1 | done | claude-sonnet-5-6 | 16/27275/658153/127926 | 442.6s |
| 2026-12-29T18:16:11.335Z | gate | 2 | - | - | pass | - | - | - |
| 2026-12-29T18:17:41.946Z | dispatch | 2 | risk-review | 1 | fail | claude-sonnet-5-6 | 16/13346/489756/100645 | 89.5s |
| 2026-12-29T18:23:02.182Z | dispatch | 2 | fix | 2 | done | claude-sonnet-5-6 | 10/4993/202266/37990 | 319.3s |
| 2026-12-29T18:27:52.249Z | gate | 2 | - | - | pass | - | - | - |
| 2026-12-29T18:29:09.935Z | dispatch | 2 | risk-review | 2 | pass | claude-sonnet-5-6 | 10/11938/192570/94192 | 76.8s |
| 2026-12-29T18:29:10.128Z | commit | 2 | - | 2 | committed | - | - | - |
| 2026-12-29T18:36:15.856Z | dispatch | 3 | tests | 1 | done | claude-sonnet-5-6 | 38/35075/1705608/136534 | 422.4s |
| 2026-12-29T18:55:31.417Z | red | 3 | - | - | pass | - | - | - |
| 2026-12-29T19:01:54.442Z | dispatch | 3 | implement | 1 | done | claude-sonnet-5-6 | 20/20394/896951/125321 | 381.8s |
| 2026-12-29T19:06:34.409Z | gate | 3 | - | - | pass | - | - | - |
| 2026-12-29T19:08:41.312Z | dispatch | 3 | risk-review | 1 | pass | claude-sonnet-5-6 | 14/18445/550698/152719 | 126.0s |
| 2026-12-29T19:08:41.631Z | commit | 3 | - | 1 | committed | - | - | - |
| 2026-12-29T19:12:10.748Z | dispatch | 4 | tests | 1 | done | claude-sonnet-5-6 | 20/11993/787051/95953 | 205.3s |
| 2026-12-29T19:13:23.645Z | red | 4 | - | - | pass | - | - | - |
| 2026-12-29T19:16:21.051Z | dispatch | 4 | implement | 1 | done | claude-sonnet-5-6 | 20/14574/715713/90365 | 176.4s |
| 2026-12-29T19:17:03.152Z | gate | 4 | - | - | pass | - | - | - |
| 2026-12-29T19:18:12.598Z | dispatch | 4 | risk-review | 1 | fail | claude-sonnet-5-6 | 18/10276/537834/97254 | 68.7s |
| 2026-12-29T19:20:21.271Z | dispatch | 4 | fix | 2 | done | claude-sonnet-5-6 | 12/2986/274827/44413 | 127.8s |
| 2026-12-29T19:21:02.703Z | gate | 4 | - | - | pass | - | - | - |
| 2026-12-29T19:22:05.365Z | dispatch | 4 | risk-review | 2 | fail | claude-sonnet-5-6 | 14/9274/343692/86288 | 61.7s |
| 2026-12-29T19:22:05.366Z | stop | - | - | - | risk-review-failed | - | - | - |
| 2026-12-29T19:23:55.150Z | dispatch | 4 | fix | 3 | done | claude-sonnet-5-6 | 12/4611/272549/42829 | 62.3s |
| 2026-12-29T19:24:40.596Z | gate | 4 | - | - | pass | - | - | - |
| 2026-12-29T19:25:25.795Z | dispatch | 4 | risk-review | 2 | pass | claude-sonnet-5-6 | 14/6636/383695/80005 | 44.5s |
| 2026-12-29T19:25:25.985Z | commit | 4 | - | 2 | committed | - | - | - |
| 2026-12-29T19:26:29.640Z | completion | 4 | - | - | e2e-pass | - | - | - |

## Steps

| Step | Attempts | Outcome |
| --- | --- | --- |
| 1 | 2 | committed |
| 2 | 2 | committed |
| 3 | 1 | committed |
| 4 | 3 | committed |

Stops: risk-review-failed, risk-review-failed

## Decisions and deviations

### Step 1

- Decision (implement a1): [auto] The divide-into-whole-units rule is a private `spreadUnits` helper in `lib/sharedExpenses.ts`, because `lib/money.ts` is not in this Step's files; a later step that needs it for `apportion` should move it to `lib/money.ts`, where the Contract puts it.
- Decision (implement a1): [auto] `toSharedExpense` keeps using `withCurrentNames`, so `lib/tripPeople.ts` is unchanged.
- Decision (implement a1): [auto] The list route orders by date by reversing the oldest-first rows from `findExpenses` and then applying a stable sort, so there is one query for both the list and the balances.
- Deviation (implement a1): The Contract places `spreadUnits` in `lib/money.ts`, but it is currently in `lib/sharedExpenses.ts` as described under decisions.
- Deviation (implement a1): Only the `expense-not-found` and `expense-deleted` refusals were added; `expense-changed` belongs with the editing work that raises it.
- Deviation (implement a1): The Contract's new `POST` behaviour (trip lock, accepting `evenSplit`, writing `wholeUnits`, refusing fractions) and the whole-unit netting and edit rules are not built here, because this Step's rows and files do not cover them; a later step must add them.
- Deviation (implement a1): The existing split-only `PATCH` now refuses a deleted expense with `expense-deleted`, but it does not yet raise `version` or record `editedBy`.
- Deviation (fix a2): I changed six assertion regexes from `(?!\.)` to `(?![\d.])` in four old specs, as the review's blocking finding asked; this only makes them stricter.
- Deviation (fix a2): I left the note about e2e/correct-shared-expenses.spec.ts as it is: its `JPY 1000` checks would still accept `JPY 10000`, and tightening them would change assertions in this Step's locked test file.
- Deviation (fix a2): I left the note about spreadUnits being private in lib/sharedExpenses.ts, because lib/money.ts is not in this Step's Files; the Step that adds apportion should move it there.
- Deviation (fix a2): I left the two outdated `2dp` and `SGD 10.00` test titles in e2e/020-attribute-an-expense-to-payer-and-split.spec.ts, because test titles may not be changed.

### Step 2

- Decision (implement a1): [auto] lib/expenseDraft already implements the contract's edit path (draftOf, and checkDraft with a stored expense), but no screen calls it yet, so no test exercises it.
- Decision (implement a1): [auto] SharedExpenseEditor takes its check function, payload type, submit label and save handler from the caller, so it holds no record-only or edit-only branches.
- Decision (implement a1): [auto] The record screen's unsaved-changes warning now covers the payer and split as well as the seven fields, because the contract says it applies while the draft differs from its start.
- Decision (implement a1): [auto] checkSplitChange takes the stored payer as an optional fourth argument, which the PATCH route does not pass yet because it still writes the payer to a column that cannot hold a departed person.
- Decision (implement a1): [auto] On an edit that leaves the amount input as seeded, checkDraft keeps the stored amount, so a value finer than two decimals is not rewritten.
- Deviation (implement a1): components/TripBalances.tsx, e2e/support/sharedTrips.ts and e2e/020-attribute-an-expense-to-payer-and-split.spec.ts are listed in the Step but needed no change, and the 020 yen assertion already expects whole yen.
- Deviation (implement a1): The uncommitted change to e2e/correct-shared-expenses.spec.ts was already in the tree when this Step started, and I did not edit it.
- Deviation (implement a1): lib/expenseInput.ts replaces only the POST route's parser for now, because the [expenseId] route is not in this Step's files.
- Decision (fix a2): [auto] `checkDraft` now delegates to four unexported helpers: `fieldErrors`, `addFixedRefusal`, `buildShares` and `buildPayload`.

### Step 3

- Decision (implement a1): [auto] The details screen now always shows the "Back to expenses" link from the Contract, and that same link serves the state after an expense-deleted refusal.
- Decision (implement a1): [auto] SharedExpenseEditor gained optional onCancel and onSubmitPress props; when onCancel is given it drops the full-page wrapper and adds the Cancel button.
- Decision (implement a1): [auto] A PATCH writes the payer columns only when the payer changes, because a departed payer has no participant row to point at.
- Decision (implement a1): [auto] toExpenseInput in lib/expenseRecord and sameExpenseInput in lib/expenseInput support the partial-edit and already-stored checks, and sameMoney is now exported from lib/sharedExpenses.
- Decision (implement a1): [auto] A PATCH with a non-integer version is refused as malformed (400) before the already-stored check.
- Deviation (implement a1): lib/expenseDraft.ts, components/SharedExpenseForm.tsx and e2e/support/sharedTrips.ts are listed by the Step but I did not change them, since they already did what this Step needs.
- Deviation (implement a1): I did not edit any test; the e2e changes already in the working tree were there before this work.

### Step 4

- Decision (implement a1): [auto] The details screen holds one state for the open editor or delete panel, so the two can never be open together.
- Decision (implement a1): [auto] A successful delete uses `router.replace` to reach the list, so Back does not return to the deleted expense.
- Decision (implement a1): [auto] Pressing "Yes, delete" clears an earlier refusal notice on the details screen, as pressing "Save changes" already does.
- Decision (implement a1): [auto] `ExpenseDelete`, a private component in `SharedExpenseDetail.tsx`, holds the panel's pending and error state using `ConfirmPanel` and `useSubmitOnce`.
- Deviation (implement a1): `e2e/support/sharedTrips.ts` is listed in the Step's Files but needed no change.
- Deviation (implement a1): `e2e/correct-shared-expenses.spec.ts` shows as modified only because the locked E2E-32 to E2E-38 tests were already uncommitted in the tree; I did not edit it.
- Decision (fix a2): [auto] The useExpenseActions hook and the ExpenseButtons component stay in components/SharedExpenseDetail.tsx, because the Step's file list has no new hook or component file.
- Decision (fix a3): [auto] `useExpenseActions` now holds only the open, deleted and notice state and `showDeleted`; `useExpenseDelete` returns `remove`, and `useExpenseSave` holds `refusedSave` and returns `save`.
- Decision (fix a3): [auto] `ExpenseView`'s props are now a named `ExpenseViewProps` type, so the component stays under 60 lines with three hook calls.

## Totals

- Events: 48
- Wall time: 9h 55m 30s (first to last event)

| Model | In | Out | Cache read | Cache write |
| --- | --- | --- | --- | --- |
| claude-sonnet-5-6 | 520 | 424305 | 20206911 | 2937442 |
