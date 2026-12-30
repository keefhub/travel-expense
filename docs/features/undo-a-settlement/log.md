# Factory log: undo-a-settlement

Rendered by `npm run factory -- close` (or `log`) from events.jsonl, the DONE worker reports and completion.md. Do not edit.

## Events

| Time | Type | Step | Station | Attempt | Outcome | Model | Tokens in/out/cache read/cache write | Duration |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-12-29T09:32:54.950Z | dispatch | - | story-write | 1 | done | claude-sonnet-5-6 | 16/8578/289130/61671 | 55.3s |
| 2026-12-29T21:31:22.479Z | dispatch | - | spec-write | 1 | done | claude-sonnet-5-6 | 42/40913/3041315/205970 | 277.8s |
| 2026-12-29T21:33:32.414Z | dispatch | - | spec-verify | 1 | pass | claude-sonnet-5-6 | 24/20566/1235144/187689 | 128.5s |
| 2026-12-29T21:35:36.861Z | dispatch | - | spec-cold-read | 1 | pass | claude-sonnet-5-6 | 20/18826/651440/132306 | 123.2s |
| 2026-12-29T21:36:14.321Z | dispatch | - | spec-revise | 1 | done | claude-sonnet-5-6 | 10/5415/214804/48410 | 36.3s |
| 2026-12-29T21:37:36.413Z | dispatch | 1 | tests | 1 | done | claude-sonnet-5-6 | 12/9546/305315/64109 | 74.0s |
| 2026-12-29T21:37:38.908Z | red | 1 | - | - | fail | - | - | - |
| 2026-12-29T21:38:17.313Z | dispatch | 1 | tests | 2 | done | claude-sonnet-5-6 | 14/3041/340337/45729 | 37.7s |
| 2026-12-29T21:44:04.097Z | red | 1 | - | - | pass | - | - | - |
| 2026-12-29T21:51:22.293Z | dispatch | 1 | implement | 1 | done | claude-sonnet-5-6 | 16/9931/457632/66203 | 437.1s |
| 2026-12-29T21:57:45.978Z | gate | 1 | - | - | pass | - | - | - |
| 2026-12-29T21:58:40.626Z | dispatch | 1 | risk-review | 1 | pass | claude-sonnet-5-6 | 16/7485/324540/59357 | 53.6s |
| 2026-12-29T21:58:40.824Z | commit | 1 | - | 1 | committed | - | - | - |
| 2026-12-29T22:03:27.547Z | dispatch | 2 | tests | 1 | done | claude-sonnet-5-6 | 16/25265/590301/105539 | 283.4s |
| 2026-12-29T22:11:38.309Z | red | 2 | - | - | pass | - | - | - |
| 2026-12-29T22:19:30.964Z | dispatch | 2 | implement | 1 | done | claude-sonnet-5-6 | 22/9966/701877/79127 | 471.9s |
| 2026-12-29T22:26:25.991Z | gate | 2 | - | - | pass | - | - | - |
| 2026-12-29T22:27:23.591Z | dispatch | 2 | risk-review | 1 | pass | claude-sonnet-5-6 | 14/8294/323023/71494 | 56.8s |
| 2026-12-29T22:27:23.755Z | commit | 2 | - | 1 | committed | - | - | - |
| 2026-12-29T22:27:55.441Z | completion | 2 | - | - | e2e-pass | - | - | - |
| 2026-12-29T22:29:48.273Z | dispatch | - | feature-review | 1 | fail | claude-sonnet-5-6 | 14/16286/511064/127333 | 112.0s |
| 2026-12-29T22:29:48.274Z | completion | 2 | - | - | review-fix | - | - | - |
| 2026-12-29T22:37:16.918Z | dispatch | 2 | fix | 2 | done | claude-sonnet-5-6 | 14/3387/309726/38053 | 447.6s |
| 2026-12-29T22:44:38.041Z | gate | 2 | - | - | pass | - | - | - |
| 2026-12-29T22:45:15.503Z | dispatch | 2 | risk-review | 2 | pass | claude-sonnet-5-6 | 14/5458/228840/56279 | 36.6s |
| 2026-12-29T22:45:15.714Z | commit | 2 | - | 2 | committed | - | - | - |
| 2026-12-29T22:46:51.902Z | dispatch | - | feature-review | 2 | pass | claude-sonnet-5-6 | 10/9334/269754/118829 | 62.1s |
| 2026-12-29T22:46:51.910Z | completion | 2 | - | - | review-pass | - | - | - |
| 2026-12-29T23:13:49.978Z | dispatch | - | spec-revise | 2 | done | claude-sonnet-5-6 | 26/18030/1148144/134256 | 112.5s |
| 2026-12-29T23:22:23.288Z | dispatch | 3 | implement | 1 | done | claude-sonnet-5-6 | 14/13632/409790/76946 | 510.3s |
| 2026-12-29T23:29:55.958Z | gate | 3 | - | - | pass | - | - | - |
| 2026-12-29T23:30:32.385Z | dispatch | 3 | risk-review | 1 | pass | claude-sonnet-5-6 | 14/5338/323720/75502 | 35.7s |
| 2026-12-29T23:30:32.573Z | commit | 3 | - | 1 | committed | - | - | - |
| 2026-12-29T23:31:06.049Z | completion | 3 | - | - | e2e-pass | - | - | - |
| 2026-12-29T23:32:42.550Z | dispatch | - | feature-review | 3 | fail | claude-sonnet-5-6 | 14/14329/642941/160770 | 95.7s |
| 2026-12-29T23:32:42.551Z | completion | 3 | - | - | review-fix | - | - | - |
| 2026-12-29T23:40:17.745Z | dispatch | 3 | fix | 2 | done | claude-sonnet-5-6 | 10/1901/194487/32121 | 454.2s |
| 2026-12-29T23:47:22.311Z | gate | 3 | - | - | pass | - | - | - |
| 2026-12-29T23:48:04.921Z | dispatch | 3 | risk-review | 2 | pass | claude-sonnet-5-6 | 18/6111/325639/60602 | 41.9s |
| 2026-12-29T23:48:05.093Z | commit | 3 | - | 2 | committed | - | - | - |
| 2026-12-29T23:49:31.795Z | dispatch | - | feature-review | 4 | pass | claude-sonnet-5-6 | 10/8041/317274/143246 | 54.4s |
| 2026-12-29T23:49:31.800Z | completion | 3 | - | - | review-pass | - | - | - |
| 2026-12-30T00:05:40.405Z | dispatch | - | spec-revise | 3 | done | claude-sonnet-5-6 | 42/23338/2461480/153782 | 159.3s |
| 2026-12-30T00:07:27.351Z | dispatch | 4 | tests | 1 | done | claude-sonnet-5-6 | 26/10678/895748/117445 | 104.2s |
| 2026-12-30T00:15:16.154Z | red | 4 | - | - | pass | - | - | - |
| 2026-12-30T00:32:40.879Z | dispatch | 4 | implement | 1 | done | claude-sonnet-5-6 | 24/13199/883305/83525 | 1043.7s |
| 2026-12-30T00:40:31.953Z | gate | 4 | - | - | pass | - | - | - |
| 2026-12-30T00:41:22.159Z | dispatch | 4 | risk-review | 1 | pass | claude-sonnet-5-6 | 12/7245/260429/92713 | 49.1s |
| 2026-12-30T00:41:22.341Z | commit | 4 | - | 1 | committed | - | - | - |
| 2026-12-30T00:41:55.916Z | completion | 4 | - | - | e2e-pass | - | - | - |
| 2026-12-30T00:43:18.912Z | dispatch | - | feature-review | 5 | fail | claude-sonnet-5-6 | 16/12545/858195/172715 | 82.0s |
| 2026-12-30T00:43:18.914Z | completion | 4 | - | - | review-fix | - | - | - |
| 2026-12-30T00:52:11.949Z | dispatch | 4 | fix | 2 | done | claude-sonnet-5-6 | 10/3045/212586/42818 | 532.1s |
| 2026-12-30T01:00:53.655Z | gate | 4 | - | - | pass | - | - | - |
| 2026-12-30T01:01:28.791Z | dispatch | 4 | risk-review | 2 | pass | claude-sonnet-5-6 | 12/5014/212080/63055 | 34.3s |
| 2026-12-30T01:01:28.964Z | commit | 4 | - | 2 | committed | - | - | - |
| 2026-12-30T01:03:55.921Z | dispatch | - | feature-review | 6 | pass | claude-sonnet-5-6 | 20/16159/1339481/199157 | 107.5s |
| 2026-12-30T01:03:55.926Z | completion | 4 | - | - | review-pass | - | - | - |

## Steps

| Step | Attempts | Outcome |
| --- | --- | --- |
| 1 | 2 | committed |
| 2 | 2 | committed |
| 3 | 2 | committed |
| 4 | 2 | committed |

## Decisions and deviations

### Step 1

- Decision (implement a1): [auto] `loadBalancesReply` replaces `loadTripBalances`, so there is one function that reads and nets the settlement rows.
- Decision (implement a1): [auto] A history entry for a person with no member or former-member record uses the name stored on an expense, and shows "Former member" only when no record names them (D10).
- Decision (implement a1): [auto] The settlements route's field checks moved into a private `readPayment` function, which returns the payment and retry key or a `Response`.

### Step 2

- Decision (implement a1): [auto] `TripBalances` wraps the heading and balances in an inner `div`, so the history sits outside the element that holds the "Balances" heading while keeping the page's spacing.
- Decision (implement a1): [auto] The balance lines and the incomplete or settled-up messages moved into `BalanceList` and `BalanceSummary` in `components/TripBalances.tsx`.
- Decision (implement a1): [auto] `SettlementHistory` has its own `useSubmitOnce`, so sending an undo disables the other "Undo" buttons but not "Settle".
- Decision (implement a1): [auto] A confirmation is shown only while its entry is not undone, so it closes when new data shows the entry undone.
- Deviation (implement a1): `lib/balances.ts` is listed in the Step's files but needed no change, because `maySettle`, `undoSettlement` and the `settlements` field were already there.
- Deviation (implement a1): I made no edits to the listed `e2e/` files; the uncommitted changes in `e2e/undo-a-settlement.spec.ts` and `e2e/show-members-by-name.spec.ts`, including the D14 change, were in the working tree before I started.
- Decision (fix a2): [auto] The new `SettlementItem` component takes the viewer's id and this entry's confirmation state (or null), and works out for itself whether the entry is undone and whether it offers Undo.

### Step 3

- Decision (implement a1): [auto] DateRangeFields passes onChange one object, { startDate, endDate }, so each form spreads it into its values.
- Decision (implement a1): [auto] The hook that now holds TripSetupForm's state and submit is named useTripSetup.
- Decision (implement a1): [auto] leavesTrip casts failure.kind to TripErrorCode after isUnconfirmed, because the required boolean signature does not narrow the type.
- Decision (implement a1): [auto] In the design's Modules lines I also listed lib/tripErrors.ts as an import of lib/expenseInput.ts, and lib/sharedExpenses.ts and the types of lib/expenseInput.ts as imports of lib/expenseRecord.ts, because the moved code needs them.
- Deviation (fix a2): The fix changes app/api/trips/[id]/settlements/route.ts, which is not in Step 3's Files list, because the blocking finding names that file.
- Deviation (fix a2): The note about an undo reply clearing a pending settle's retry key was not fixed; the review calls the fix optional and it is already listed in the log's Follow-ups.
- Deviation (fix a2): The note about the unused `CREATOR` constant was not fixed, because Step 3 allows no change under e2e/; it still shows as one lint warning.

### Step 4

- Decision (implement a1): [auto] The function that drops people who are no longer offered is `withoutGonePeople(draft, payerOptions, fallbackPayerId)`, and it also drops their typed exact amounts.
- Decision (implement a1): [auto] `SharedExpenseEditor` derives the shown draft from the held one on each render, and the unsaved-changes check filters the starting draft the same way, so a removal alone does not count as an edit.
- Decision (implement a1): [auto] The settle state and submit moved to a `useSettlement` hook, and the heading, balances and dialog moved to a `CurrentBalances` component, both in `components/TripBalances.tsx`.
- Decision (implement a1): [auto] `SettlementHistory` receives the screen's gate as a `write` prop holding `pending` and `run`.
- Decision (implement a1): [auto] Because `ConfirmPanel` is reused unchanged, an open undo confirmation shows its pending state while a settlement is being sent.
- Deviation (implement a1): `e2e/shared-money-thermos-r2.spec.ts` was already in the working tree, untracked, when this Step started, so it was run as it stood and not edited.
- Deviation (implement a1): Three changed functions are slightly over 60 lines: `useSettlement` (64), the `SettlementHistory` component (63) and `useExpenseDraft` (62).
- Decision (fix a2): [auto] `handleUndone` closes the "Settle" dialog instead of re-seeding it from the new balances, so the user reopens it on the current line and anything typed in it is discarded.
- Deviation (fix a2): As the finding asked, I added one assertion to the Step 4 test "the Settle dialog cannot send a payment while an undo is being sent": the dialog is hidden after the held undo is released. No existing title or assertion changed.
- Deviation (fix a2): The note about `useSettlement`, `SettlementHistory` and `useExpenseDraft` being slightly over 60 lines is left as it is, because the review read them as within "about 60".
- Deviation (fix a2): The note that an open undo confirmation reads "Working..." and disables "Cancel" while a payment is being sent is left as it is.
- Deviation (fix a2): The note about the unused `CREATOR` constant in `e2e/undo-a-settlement.spec.ts` is left as it is, because Step 4 allows no other change under `e2e/`; it is the one lint warning.

## Totals

- Events: 58
- Wall time: 15h 31m 1s (first to last event)

| Model | In | Out | Cache read | Cache write |
| --- | --- | --- | --- | --- |
| claude-sonnet-5-6 | 542 | 360896 | 20279541 | 3076751 |

## Completion

### Summary

The Balances screen of a shared trip now keeps a history of settlements. The two people involved, or the creator, can
settle and undo; an undone entry stays visible.

### Verification

Build and the slice's Playwright spec passed, both Steps had a risk review, and the final feature review passed.

### Manual checks pending

- Apply this goal's migrations to production before merging (`npx prisma migrate deploy`), and confirm the earlier
  settlement retry-key migration is applied.

### Follow-ups

- "Settle" stays enabled while an undo is in flight; with a very slow network and exact timing, a retried settle could
  use a new retry key. The server still checks the outstanding amount.
- `e2e/undo-a-settlement.spec.ts` declares an unused `CREATOR` constant (lint warning).
