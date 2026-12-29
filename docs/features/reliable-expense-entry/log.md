# Factory log: reliable-expense-entry

Rendered by `npm run factory -- close` (or `log`) from events.jsonl, the DONE worker reports and completion.md. Do not edit.

## Events

| Time | Type | Step | Station | Attempt | Outcome | Model | Tokens in/out/cache read/cache write | Duration |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-12-29T01:28:00.840Z | dispatch | - | story-write | 1 | done | claude-sonnet-5-6 | 12/5727/179896/56873 | 35.0s |
| 2026-12-29T01:31:05.954Z | dispatch | - | story-write | 2 | done | claude-sonnet-5-6 | 12/2434/138946/31578 | 16.4s |
| 2026-12-29T05:49:31.206Z | dispatch | - | spec-write | 1 | done | claude-sonnet-5-6 | 22/25925/915571/109777 | 152.6s |
| 2026-12-29T05:50:44.709Z | dispatch | - | spec-verify | 1 | fail | claude-sonnet-5-6 | 14/11527/335138/99859 | 71.0s |
| 2026-12-29T05:52:01.345Z | dispatch | - | spec-cold-read | 1 | fail | claude-sonnet-5-6 | 18/11842/316633/62354 | 75.6s |
| 2026-12-29T05:52:30.388Z | dispatch | - | spec-revise | 1 | done | claude-sonnet-5-6 | 16/4362/377866/48118 | 27.8s |
| 2026-12-29T05:53:21.102Z | dispatch | 1 | tests | 1 | done | claude-sonnet-5-6 | 10/4274/208171/45737 | 45.7s |
| 2026-12-29T05:53:41.966Z | red | 1 | - | - | pass | - | - | - |
| 2026-12-29T05:54:18.738Z | dispatch | 1 | implement | 1 | done | claude-sonnet-5-6 | 8/2023/140687/32658 | 36.1s |
| 2026-12-29T05:54:44.750Z | gate | 1 | - | - | pass | - | - | - |
| 2026-12-29T05:54:44.904Z | commit | 1 | - | 1 | committed | - | - | - |
| 2026-12-29T05:56:26.842Z | dispatch | 2 | tests | 1 | done | claude-sonnet-5-6 | 18/14151/528497/68408 | 98.8s |
| 2026-12-29T05:56:46.063Z | red | 2 | - | - | pass | - | - | - |
| 2026-12-29T05:57:34.188Z | dispatch | 2 | implement | 1 | done | claude-sonnet-5-6 | 10/2765/194108/35682 | 47.4s |
| 2026-12-29T05:58:08.730Z | gate | 2 | - | - | pass | - | - | - |
| 2026-12-29T05:58:41.873Z | dispatch | 2 | risk-review | 1 | pass | claude-sonnet-5-6 | 14/4660/242320/49209 | 32.4s |
| 2026-12-29T05:58:42.073Z | commit | 2 | - | 1 | committed | - | - | - |
| 2026-12-29T05:59:47.372Z | dispatch | 3 | tests | 1 | done | claude-sonnet-5-6 | 12/8547/268244/49697 | 62.5s |
| 2026-12-29T06:01:27.658Z | red | 3 | - | - | pass | - | - | - |
| 2026-12-29T06:03:45.661Z | dispatch | 3 | implement | 1 | done | claude-sonnet-5-6 | 14/5184/333255/53155 | 137.0s |
| 2026-12-29T06:05:38.388Z | gate | 3 | - | - | pass | - | - | - |
| 2026-12-29T06:05:38.555Z | commit | 3 | - | 1 | committed | - | - | - |
| 2026-12-29T06:05:59.849Z | completion | 3 | - | - | e2e-pass | - | - | - |
| 2026-12-29T06:07:00.131Z | dispatch | - | feature-review | 1 | pass | claude-sonnet-5-6 | 18/8637/582910/99548 | 59.4s |
| 2026-12-29T06:07:00.138Z | completion | 3 | - | - | review-pass | - | - | - |
| 2026-12-29T06:51:15.871Z | dispatch | - | spec-revise | 2 | done | claude-sonnet-5-6 | 30/7304/850288/54681 | 49.3s |
| 2026-12-29T06:55:17.829Z | dispatch | 4 | implement | 1 | done | claude-sonnet-5-6 | 10/2306/191013/33735 | 239.3s |
| 2026-12-29T06:58:59.828Z | gate | 4 | - | - | pass | - | - | - |
| 2026-12-29T06:59:26.104Z | dispatch | 4 | risk-review | 1 | pass | claude-sonnet-5-6 | 14/3891/193071/36377 | 25.5s |
| 2026-12-29T06:59:26.265Z | commit | 4 | - | 1 | committed | - | - | - |
| 2026-12-29T06:59:44.048Z | completion | 4 | - | - | e2e-pass | - | - | - |
| 2026-12-29T07:00:42.429Z | dispatch | - | feature-review | 2 | pass | claude-sonnet-5-6 | 12/8856/331936/101574 | 57.5s |
| 2026-12-29T07:00:42.435Z | completion | 4 | - | - | review-pass | - | - | - |

## Steps

| Step | Attempts | Outcome |
| --- | --- | --- |
| 1 | 1 | committed |
| 2 | 1 | committed |
| 3 | 1 | committed |
| 4 | 1 | committed |

## Decisions and deviations

### Step 1

- Decision (implement a1): [auto] Each form calls localToday() inside its useState initializer, so the date is read once when the form opens.

### Step 2

- Decision (implement a1): [auto] `EXPENSE_LIMIT_MESSAGE` is built from `MAX_EXPENSE_AMOUNT` with `toLocaleString("en-US")`, so the number is written only once.
- Deviation (implement a1): The Step lists `e2e/reliable-expense-entry.spec.ts` as a file to change, but I did not edit it: the locked E2E-07 to E2E-10 tests were already in it and pass as written.

### Step 3

- Decision (implement a1): [auto] Each form's former submit body is now a `save` function that answers "done" or "again", and `handleSubmit` only calls `preventDefault` and `run(save)`, so validation also runs inside the guard.
- Decision (implement a1): [auto] The shared form's try/finally was removed because useSubmitOnce already reopens the button when the task throws.

## Totals

- Events: 33
- Wall time: 5h 32m 42s (first to last event)

| Model | In | Out | Cache read | Cache write |
| --- | --- | --- | --- | --- |
| claude-sonnet-5-6 | 264 | 134415 | 6328550 | 1069020 |

## Completion

### Summary

Built through the factory:

- fef3cc5 feat(reliable-expense-entry): step 1 A new expense starts on the device's own date
- 09f213e feat(reliable-expense-entry): step 2 An amount above the limit is refused by both forms and the serv
- 829cf0c feat(reliable-expense-entry): step 3 One save per tap, on both forms

### Verification

- EXIT    0  (18.7s)
- [playwright] 12 passed, 0 failed, 0 flaky, 0 skipped (of 12)
- [build] build ok

### Manual checks pending

None.

### Follow-ups

- components/ExpenseForm.tsx: edge-case | note | components/ExpenseForm.tsx:60 | Task 3 | If `sessionStorage.setItem` threw after the expense was already stored, `useSubmitOnce` would reopen the button (spec D5) and a second tap would record the expense again (story: 'Tapping "Save expense" twice records one expense'). This is very unlikely, and the `setItem` line predates this slice. Fix if wanted: wrap only that flag write in try/catch, so the save still answers "done".
