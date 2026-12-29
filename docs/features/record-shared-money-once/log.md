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
| 2026-12-29T05:02:10.623Z | dispatch | - | feature-review | 1 | fail | claude-sonnet-5-6 | 14/19782/611134/154298 | 131.8s |
| 2026-12-29T05:02:10.625Z | completion | 3 | - | - | review-fix | - | - | - |
| 2026-12-29T05:05:55.559Z | dispatch | 3 | fix | 2 | done | claude-sonnet-5-6 | 12/11881/342344/73631 | 224.0s |
| 2026-12-29T05:07:51.205Z | gate | 3 | - | - | pass | - | - | - |
| 2026-12-29T05:08:55.298Z | dispatch | 3 | risk-review | 2 | fail | claude-sonnet-5-6 | 16/9050/490154/101986 | 63.3s |
| 2026-12-29T05:08:55.299Z | stop | - | - | - | risk-review-failed | - | - | - |
| 2026-12-29T05:11:45.121Z | dispatch | - | spec-revise | 2 | done | claude-sonnet-5-6 | 28/14384/1254120/124974 | 100.8s |
| 2026-12-29T05:12:53.600Z | dispatch | 4 | tests | 1 | done | claude-sonnet-5-6 | 16/6419/391195/53195 | 65.5s |
| 2026-12-29T05:14:26.444Z | red | 4 | - | - | pass | - | - | - |
| 2026-12-29T05:17:01.149Z | dispatch | 4 | implement | 1 | done | claude-sonnet-5-6 | 20/5698/570585/59792 | 153.8s |
| 2026-12-29T05:18:52.837Z | gate | 4 | - | - | pass | - | - | - |
| 2026-12-29T05:19:32.784Z | dispatch | 4 | risk-review | 1 | pass | claude-sonnet-5-6 | 10/6020/177900/75753 | 39.1s |
| 2026-12-29T05:19:32.996Z | commit | 4 | - | 1 | committed | - | - | - |
| 2026-12-29T05:20:09.799Z | completion | 4 | - | - | e2e-pass | - | - | - |
| 2026-12-29T05:21:32.225Z | dispatch | - | feature-review | 2 | pass | claude-sonnet-5-6 | 12/12738/500655/159491 | 81.6s |
| 2026-12-29T05:21:32.231Z | completion | 4 | - | - | review-pass | - | - | - |
| 2026-12-29T06:39:19.639Z | dispatch | - | spec-revise | 3 | done | claude-sonnet-5-6 | 20/7979/579281/69483 | 52.2s |
| 2026-12-29T06:43:38.768Z | dispatch | 5 | implement | 1 | done | claude-sonnet-5-6 | 14/3704/323132/42976 | 256.3s |
| 2026-12-29T06:47:35.338Z | gate | 5 | - | - | pass | - | - | - |
| 2026-12-29T06:48:06.210Z | dispatch | 5 | risk-review | 1 | pass | claude-sonnet-5-6 | 10/4281/138833/43879 | 29.9s |
| 2026-12-29T06:48:06.382Z | commit | 5 | - | 1 | committed | - | - | - |
| 2026-12-29T06:48:39.439Z | completion | 5 | - | - | e2e-pass | - | - | - |
| 2026-12-29T06:50:22.034Z | dispatch | - | feature-review | 3 | pass | claude-sonnet-5-6 | 10/14716/357813/162884 | 101.8s |
| 2026-12-29T06:50:22.039Z | completion | 5 | - | - | review-pass | - | - | - |

## Steps

| Step | Attempts | Outcome |
| --- | --- | --- |
| 1 | 2 | committed |
| 2 | 1 | committed |
| 3 | 2 | committed |
| 4 | 1 | committed |
| 5 | 1 | committed |

Stops: risk-review-failed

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
- Decision (fix a2): [auto] The balances screen remembers the data object that was on screen at a "balance-changed" refusal and disables the row Settle buttons while it is still the current one, as the expense detail screen already does.
- Decision (fix a2): [auto] The new split editor and route helpers stay in their existing files, so the step's file list did not grow.
- Decision (fix a2): [auto] The split route still deletes the replaced share rows in a separate statement before creating the new ones, inside the same transaction.
- Deviation (fix a2): In e2e/record-shared-money-once.spec.ts only the setup changed: a shared seedJoinedTrip helper replaces three copies of the localStorage seeding, and createUsdSplit now calls createGroup. No title, assertion or expected value changed.
- Deviation (fix a2): No new test covers the stale read after "balance-changed" (finding 1), because the spec has no test row for it.
- Deviation (fix a2): The note about two departed rows with equal amounts was not changed, because refusing it would add a rule to checkSplitChange that the Contract does not list. The vacuous-test and spec-defect notes were also left as they are.

### Step 4

- Decision (implement a1): [auto] I started from the earlier attempt's patch, as the Step's Notes direct, and added the shared types, the disabled style and the server refusal on top.
- Decision (implement a1): [auto] The repeated-departed-rows check sits inline in PATCH just before checkSplitChange, and every 400 'Invalid expense data.' reply in that route now goes through a local invalidExpense() function.
- Deviation (implement a1): The test file e2e/safety-batch-thermos-b2.spec.ts was already in the working tree, untracked, when this Step was dispatched, so I ran it unchanged and did not write it.

### Step 5

- Decision (implement a1): [auto] The hook stores the marked data with a functional state update (`setStaleData(() => data)`), so a generic `data` value that happens to be a function is stored rather than called.

## Totals

- Events: 51
- Wall time: 5h 23m 51s (first to last event)

| Model | In | Out | Cache read | Cache write |
| --- | --- | --- | --- | --- |
| claude-sonnet-5-6 | 458 | 325881 | 13678097 | 2347273 |

## Completion

### Completion of record-shared-money-once

The slice was re-verified after thermos fix B2 (step 4).
