# Factory log: record-shared-money-once

Rendered by `npm run factory -- close` (or `log`) from events.jsonl, the DONE worker reports and completion.md. Do not edit.

## Events

| Time | Type | Step | Station | Attempt | Outcome | Model | Tokens in/out/cache read/cache write | Duration |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-12-29T01:26:31.426Z | dispatch | - | story-write | 1 | done | claude-sonnet-5-6 | 14/9940/268990/72349 | 64.0s |
| 2026-12-29T04:16:38.042Z | dispatch | - | spec-write | 1 | done | claude-sonnet-5-6 | 24/43148/1223866/158533 | 281.6s |
| 2026-12-29T04:18:52.710Z | dispatch | - | spec-verify | 1 | fail | claude-sonnet-5-6 | 16/20337/400586/115681 | 131.4s |
| 2026-12-29T04:21:01.586Z | dispatch | - | spec-cold-read | 1 | pass | claude-sonnet-5-6 | 16/19021/327720/83961 | 127.4s |
| 2026-12-29T04:21:57.525Z | dispatch | - | spec-revise | 1 | done | claude-sonnet-5-6 | 18/8931/573560/90260 | 54.9s |
| 2026-12-29T04:25:20.347Z | dispatch | 1 | tests | 1 | done | claude-sonnet-5-6 | 16/11714/479792/65383 | 197.2s |
| 2026-12-29T04:28:24.762Z | red | 1 | - | - | pass | - | - | - |
| 2026-12-29T04:31:22.648Z | dispatch | 1 | implement | 1 | done | claude-sonnet-5-6 | 14/9707/368356/58286 | 176.8s |
| 2026-12-29T04:33:16.076Z | gate | 1 | - | - | pass | - | - | - |
| 2026-12-29T04:34:37.877Z | dispatch | 1 | risk-review | 1 | fail | claude-sonnet-5-6 | 22/11052/539351/67955 | 81.0s |
| 2026-12-29T04:36:38.093Z | dispatch | 1 | fix | 2 | done | claude-sonnet-5-6 | 8/1402/143439/31097 | 119.2s |
| 2026-12-29T04:38:34.091Z | gate | 1 | - | - | pass | - | - | - |
| 2026-12-29T04:39:46.200Z | dispatch | 1 | risk-review | 2 | pass | claude-sonnet-5-6 | 22/10655/581114/80813 | 71.3s |
| 2026-12-29T04:39:46.372Z | commit | 1 | - | 2 | committed | - | - | - |
| 2026-12-29T04:40:50.751Z | dispatch | 2 | tests | 1 | done | claude-sonnet-5-6 | 20/6395/509049/47347 | 61.1s |
| 2026-12-29T04:41:40.360Z | red | 2 | - | - | pass | - | - | - |
| 2026-12-29T04:42:53.580Z | dispatch | 2 | implement | 1 | done | claude-sonnet-5-6 | 10/3143/193778/35556 | 72.3s |
| 2026-12-29T04:43:53.485Z | gate | 2 | - | - | pass | - | - | - |
| 2026-12-29T04:44:44.546Z | dispatch | 2 | risk-review | 1 | pass | claude-sonnet-5-6 | 14/7257/215262/48193 | 50.3s |
| 2026-12-29T04:44:44.721Z | commit | 2 | - | 1 | committed | - | - | - |
| 2026-12-29T04:49:10.610Z | dispatch | 3 | tests | 1 | done | claude-sonnet-5-6 | 24/21123/900204/91287 | 262.5s |
| 2026-12-29T04:52:37.839Z | red | 3 | - | - | pass | - | - | - |
| 2026-12-29T04:56:13.208Z | dispatch | 3 | implement | 1 | done | claude-sonnet-5-6 | 26/16137/908122/82212 | 214.6s |
| 2026-12-29T04:58:14.207Z | gate | 3 | - | - | pass | - | - | - |
| 2026-12-29T04:59:20.883Z | dispatch | 3 | risk-review | 1 | pass | claude-sonnet-5-6 | 12/9267/307762/96018 | 65.6s |
| 2026-12-29T04:59:21.052Z | commit | 3 | - | 1 | committed | - | - | - |
| 2026-12-29T04:59:57.991Z | completion | 3 | - | - | e2e-pass | - | - | - |

## Steps

| Step | Attempts | Outcome |
| --- | --- | --- |
| 1 | 2 | committed |
| 2 | 1 | committed |
| 3 | 1 | committed |

## Decisions and deviations

### Step 1

- Decision (implement a1): [auto] The balances screen clears its retry keys in an effect that runs whenever a new balances object arrives, whether from a settle reply or a reload; the keys live in component state.
- Decision (implement a1): [auto] After recording a payment, the settlements route reloads the balances through loadTripBalances inside the same transaction instead of appending the new payment in memory.
- Decision (implement a1): [auto] Only the balance-changed refusal was added to lib/tripErrors.ts; members-changed is left to the step that uses it.
- Decision (fix a2): [auto] lib/paymentRetry.ts takes `BalanceSettlementInput` from lib/balances.ts through a type-only import, so it adds no runtime dependency.
- Decision (fix a2): The reviewer's deploy note still applies and the pull request should say it: apply migration 20261229000000_add_settlement_retry_key to Neon before this code is deployed, or balances and settling will fail with a 500.

### Step 2

- Decision (implement a1): [auto] getTripBalances now computes every share's converted cents first and then overwrites the last current share with the remainder, because departed shares can sit anywhere in the order.
- Decision (implement a1): [auto] An expense with no shares at all still credits the payer the full converted total, as it did before, and is not treated as all departed.

### Step 3

- Decision (implement a1): [auto] The split editor is now a separate `SplitEditor` component in `SharedExpenseDetail.tsx`, mounted by each press of "Edit split", so it is seeded from the latest data and "Cancel" discards what was typed without any effect.
- Decision (implement a1): [auto] After "members changed", the "Edit split" button stays disabled until the reload delivers fresh data, so an editor cannot open on the old participant list.
- Decision (implement a1): [auto] The split route reads all of the trip's current participants once and uses them both for `checkSplitChange` and for the name snapshots, which replaces the earlier lookup of only the referenced ids.

## Totals

- Events: 27
- Wall time: 3h 33m 27s (first to last event)

| Model | In | Out | Cache read | Cache write |
| --- | --- | --- | --- | --- |
| claude-sonnet-5-6 | 276 | 209229 | 7940951 | 1224931 |
