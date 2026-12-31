# Factory log: retire-solo-mode

Rendered by `npm run factory -- close` (or `log`) from events.jsonl, the DONE worker reports and completion.md. Do not edit.

## Events

| Time | Type | Step | Station | Attempt | Outcome | Model | Tokens in/out/cache read/cache write | Duration |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-12-30T01:54:37.590Z | dispatch | - | story-write | 1 | done | claude-sonnet-5-6 | 12/8835/186438/59746 | 55.9s |
| 2026-12-30T13:38:07.853Z | dispatch | - | spec-write | 1 | done | claude-sonnet-5-6 | 58/73856/6811507/380073 | 452.3s |
| 2026-12-30T13:41:22.404Z | dispatch | - | spec-verify | 1 | fail | claude-sonnet-5-6 | 44/29279/3761798/285170 | 193.0s |
| 2026-12-30T13:44:08.479Z | dispatch | - | spec-cold-read | 1 | fail | claude-sonnet-5-6 | 34/26113/1966162/210476 | 164.9s |
| 2026-12-30T13:46:21.297Z | dispatch | - | spec-revise | 1 | done | claude-sonnet-5-6 | 28/20216/1332029/138779 | 131.6s |
| 2026-12-30T13:48:22.441Z | dispatch | 1 | tests | 1 | done | claude-sonnet-5-6 | 16/9954/422589/54323 | 117.2s |
| 2026-12-30T13:49:11.860Z | red | 1 | - | - | pass | - | - | - |
| 2026-12-30T13:50:33.635Z | dispatch | 1 | implement | 1 | done | claude-sonnet-5-6 | 14/7092/334247/53144 | 80.8s |
| 2026-12-30T13:51:10.375Z | gate | 1 | - | - | pass | - | - | - |
| 2026-12-30T13:52:22.630Z | dispatch | 1 | risk-review | 1 | pass | claude-sonnet-5-6 | 22/9812/508946/70494 | 71.5s |
| 2026-12-30T13:52:22.775Z | commit | 1 | - | 1 | committed | - | - | - |
| 2026-12-30T13:58:41.260Z | dispatch | 2 | tests | 1 | done | claude-sonnet-5-6 | 62/54985/4366979/214145 | 375.4s |
| 2026-12-30T13:58:43.945Z | red | 2 | - | - | fail | - | - | - |
| 2026-12-30T14:01:32.421Z | dispatch | 2 | tests | 2 | done | claude-sonnet-5-6 | 22/5169/622809/56161 | 167.5s |
| 2026-12-30T14:18:06.395Z | red | 2 | - | - | pass | - | - | - |
| 2026-12-30T14:48:07.094Z | fault | 2 | implement | 1 | timeout | - | - | - |
| 2026-12-30T15:18:07.973Z | fault | 2 | implement | 1 | timeout | - | - | - |
| 2026-12-30T15:18:07.976Z | stop | - | - | - | station-fault | - | - | - |
| 2026-12-30T15:35:01.212Z | dispatch | 2 | implement | 1 | done | claude-sonnet-5-6 | 10/2053/241489/3295 | 11.8s |
| 2026-12-30T15:51:53.912Z | gate | 2 | - | - | fail | - | - | - |
| 2026-12-30T16:21:54.491Z | fault | 2 | fix | 2 | timeout | - | - | - |
| 2026-12-30T16:51:55.324Z | fault | 2 | fix | 2 | timeout | - | - | - |
| 2026-12-30T16:51:55.326Z | stop | - | - | - | station-fault | - | - | - |
| 2026-12-30T17:07:56.968Z | gate | 2 | - | - | fail | - | - | - |
| 2026-12-30T17:08:38.213Z | dispatch | 2 | diagnose | 1 | done | claude-sonnet-5-6 | 16/5802/455345/87554 | 40.4s |
| 2026-12-30T17:08:38.232Z | diagnosis | 2 | diagnose | 1 | replace-test | - | - | - |
| 2026-12-30T17:08:38.232Z | diagnosis | 2 | diagnose | 1 | replace-test | - | - | - |
| 2026-12-30T17:09:43.919Z | dispatch | 2 | test-update | 1 | done | claude-sonnet-5-6 | 14/4170/349708/67317 | 65.0s |
| 2026-12-30T17:26:15.087Z | gate | 2 | - | - | fail | - | - | - |
| 2026-12-30T17:26:46.123Z | dispatch | 2 | fix | 2 | blocked | claude-sonnet-5-6 | 14/4236/351217/36302 | 30.2s |
| 2026-12-30T17:28:15.987Z | dispatch | 2 | tests | 1 | done | claude-sonnet-5-6 | 16/4140/453705/64296 | 53.5s |
| 2026-12-30T17:42:58.829Z | red | 2 | - | - | fail | - | - | - |
| 2026-12-30T17:43:27.264Z | dispatch | 2 | tests | 2 | blocked | claude-sonnet-5-6 | 18/3845/548133/78021 | 27.5s |
| 2026-12-30T17:59:45.807Z | gate | 2 | - | - | pass | - | - | - |
| 2026-12-30T18:01:17.491Z | dispatch | 2 | risk-review | 3 | pass | claude-sonnet-5-6 | 20/13694/1293607/197549 | 90.8s |
| 2026-12-30T18:01:17.721Z | commit | 2 | - | 3 | committed | - | - | - |
| 2026-12-30T18:04:32.988Z | dispatch | 3 | implement | 1 | done | claude-sonnet-5-6 | 22/21565/1125249/156590 | 190.5s |
| 2026-12-30T18:05:27.130Z | gate | 3 | - | - | pass | - | - | - |
| 2026-12-30T18:05:27.330Z | commit | 3 | - | 1 | committed | - | - | - |
| 2026-12-30T18:19:12.007Z | completion | 3 | - | - | e2e-pass | - | - | - |
| 2026-12-30T18:21:01.628Z | dispatch | - | feature-review | 1 | pass | claude-sonnet-5-6 | 20/17097/1867854/269985 | 108.5s |
| 2026-12-30T18:21:01.634Z | completion | 3 | - | - | review-pass | - | - | - |
| 2026-12-30T19:45:06.916Z | dispatch | - | spec-revise | 2 | done | claude-sonnet-5-6 | 28/16128/1145657/114974 | 116.1s |
| 2026-12-30T19:58:47.471Z | dispatch | 4 | implement | 1 | done | claude-sonnet-5-6 | 20/8642/593446/81080 | 817.5s |
| 2026-12-30T20:10:38.424Z | gate | 4 | - | - | pass | - | - | - |
| 2026-12-30T20:11:12.580Z | dispatch | 4 | risk-review | 1 | pass | claude-sonnet-5-6 | 12/5058/180702/64351 | 33.2s |
| 2026-12-30T20:11:12.794Z | commit | 4 | - | 1 | committed | - | - | - |
| 2026-12-30T20:28:01.202Z | completion | 4 | - | - | e2e-pass | - | - | - |
| 2026-12-30T20:30:10.222Z | dispatch | - | feature-review | 2 | fail | claude-sonnet-5-6 | 18/19479/1727289/341996 | 128.1s |
| 2026-12-30T20:30:10.225Z | completion | 4 | - | - | review-fix | - | - | - |
| 2026-12-30T20:34:13.942Z | dispatch | 4 | fix | 2 | done | claude-sonnet-5-6 | 14/3096/333828/46251 | 242.7s |
| 2026-12-30T20:46:06.768Z | gate | 4 | - | - | fail | - | - | - |
| 2026-12-30T20:46:06.770Z | stop | - | - | - | completion-fix-failed | - | - | - |
| 2026-12-30T21:17:18.251Z | completion | 4 | - | - | e2e-pass | - | - | - |
| 2026-12-30T21:19:06.841Z | dispatch | - | feature-review | 3 | pass | claude-sonnet-5-6 | 28/16919/2886572/292106 | 107.7s |
| 2026-12-30T21:19:06.846Z | completion | 4 | - | - | review-pass | - | - | - |

## Steps

| Step | Attempts | Outcome |
| --- | --- | --- |
| 1 | 1 | committed |
| 2 | 3 | committed |
| 3 | 1 | committed |
| 4 | 2 | committed |

Stops: station-fault, station-fault, completion-fix-failed

## Decisions and deviations

### Step 1

- Decision (implement a1): [auto] After the old trip is gone, Settings uses the card's onGone callback to hide the other solo controls (rate card, trip currency, export), so none of them can act on erased data before Step 2 removes them.
- Decision (implement a1): [auto] OldTripCard keeps the first read and replaces it only with what a later read or the erase finds, and it uses no useSubmitOnce because erasing is synchronous.
- Decision (implement a1): [auto] A JSON array is not accepted where the shape check expects an object.

### Step 2

- Decision (implement a1): [auto] The switcher and the home list share `components/TripEntryList.tsx`, which also exports the name-and-role part.
- Decision (implement a1): [auto] `TripSetupForm` takes an `embedded` prop so that on `/`, beside the old-trip card, its title is an h2 under the page's own "Home" heading.
- Decision (implement a1): [auto] `lib/sharedTrip.ts` still calls `getTrip()` inside `generateShareLink`, which no longer has a caller; the spec leaves its removal to a later step, so the Stop-if about shared screens does not apply.
- Deviation (implement a1): The working tree differs from the locked copy of `e2e/018-switch-between-multiple-trips.spec.ts`: the earlier tries seeded a second created trip in place of the solo trip, and the dirty-form test now visits and expects `/trips/<token>/expenses/new` instead of `/expenses/new`. That changes an expected URL, so it needs independent review.
- Deviation (implement a1): The working tree differs from the locked copy of `e2e/reliable-expense-entry.spec.ts`: E2E-05 now uses a shared record form, its expected URL after saving is the trip page instead of `/`, the `Amount` selector is exact, and the unused `seedSoloTrip` helper is gone. The changed expected URL needs independent review.
- Deviation (implement a1): The working tree differs from the locked copy of `e2e/keep-trip-access.spec.ts`: a second created trip is seeded where the solo trip was.
- Deviation (implement a1): The working tree differs from the locked copy of `e2e/safety-batch-acceptance.spec.ts`: one test seeds a second shared trip as the old link instead of the solo trip, two visit the trip page instead of `/settings`, and one removes its failing trip-load route before that visit.
- Deviation (implement a1): The working tree differs from the locked copy of `e2e/warn-before-affecting-friends.spec.ts`: two helpers visit the trip page instead of `/settings`.

### Step 3

- Decision (implement a1): [auto] All eight trip, expense, category and exchange-rate getters and savers in `lib/storage.ts` were removed because none had a caller left.
- Decision (implement a1): [auto] The now-unused `ExchangeRate` type and the `ConvertedTotalsResult`, `CategoryTotalsResult` and `SubmitRateResult` types were removed with their functions.
- Decision (implement a1): [auto] Props that every remaining caller passes are now required: `add` in `CategoryManager` (with delete always confirmed), `onAddCategory` in `ExpenseFields`, `hint` and `disabled` in `RateEditor`, `amountText` in the pie chart entries, and the bar and remaining text in `BudgetSection`.
- Decision (implement a1): [auto] `postTrip` now requires the creator's name, since the only caller that sent none was `generateShareLink`.
- Deviation (implement a1): `components/SharedTripEdit.tsx` and `components/SharedTripHome.tsx` are listed in the Step but were left unchanged: they have no solo-only prop and no comment saying solo or shared.
- Deviation (implement a1): The empty-category sentence in `CategoryManager` still says to add a category from the record-expense page, although the categories screen has its own Add button; it is visible text the Step does not ask to change.

### Step 4

- Decision (implement a1): [auto] RemovalDialog closes the window as soon as any reply arrives and then handles the result; useRowActions gives it showRemoval and showFailure in place of the old remove function.
- Decision (implement a1): [auto] useRowActions no longer takes reportFailure, because only the dialogs use it now.
- Decision (implement a1): [auto] usableRate accepts a null rate, because the dashboard's TripRate list can hold a currency with no saved rate.
- Decision (implement a1): [auto] getTripBalances no longer filters out the trip currency before looking for missing rates, because usableRate returns 1 for it.
- Decision (implement a1): [auto] REFERENCE.md's tripDashboard.ts entry and the imports listed in its balances.ts entry were updated along with the two entries the step names.
- Decision (fix a2): [auto] The five findings marked as notes were left unfixed, because the factory's rule is that notes are listed in the pull request and not fixed unasked: no createdTrips seed in E2E-25, the stale JoinTrip.tsx entry in REFERENCE.md, typed setup values lost on erase, the empty-category sentence, and the unused HeldTrip fields.
- Deviation (fix a2): The Step 4 note in spec.md still says "The request's time limit is not changed", which the code no longer follows; I did not edit spec.md, so that sentence needs amending as the finding asks.
- Deviation (fix a2): `lib/participants.ts` is not in Step 4's Files; it was changed because the blocking finding names it.

## Totals

- Events: 56
- Wall time: 19h 24m 29s (first to last event)

| Model | In | Out | Cache read | Cache write |
| --- | --- | --- | --- | --- |
| claude-sonnet-5-6 | 582 | 391235 | 33867305 | 3424178 |

## Completion

### Summary
There is now one kind of trip. Solo screens are removed; a device that still holds an old solo trip is offered a
download and a confirmed erase on `/` and Settings, and the old addresses lead to `/`. Access to shared trips is kept.

### Verification
- 30 of 30 feature tests and 557 of 557 older tests passed at the last re-verification; feature review passed.
- Step 2 was gated and committed with `step --fix --no-code`: its tests had gone red before the code, and a later plan
  correction (naming E2E-25) would have made the factory redo that check with the code already present.

### Manual checks pending
None.

### Follow-ups
- REFERENCE.md still says a device's own shared trip goes to "/" in the JoinTrip entry.
- No test erases old data with a created trip stored (the code keeps it).
- On `/`, erasing the old trip while typing in the setup form clears what was typed.
- The empty-category sentence still points at the record-expense page.
- The "switcher trigger is not shown with only one trip" test now holds with zero trips, so it proves little.
- Step 4 (thermos fix S1) is only half in the code: the one usable-rate rule stays, the shared removal window was
  restored to its earlier form, because the new one could not be closed while a request went unanswered.
