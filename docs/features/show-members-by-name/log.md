# Factory log: show-members-by-name

Rendered by `npm run factory -- close` (or `log`) from events.jsonl, the DONE worker reports and completion.md. Do not edit.

## Events

| Time | Type | Step | Station | Attempt | Outcome | Model | Tokens in/out/cache read/cache write | Duration |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-12-29T09:28:54.128Z | dispatch | - | story-write | 1 | done | claude-sonnet-5-6 | 22/9197/563957/75250 | 61.0s |
| 2026-12-29T09:36:31.541Z | dispatch | - | story-write | 2 | done | claude-sonnet-5-6 | 12/2029/138223/30432 | 14.5s |
| 2026-12-29T13:05:29.426Z | dispatch | - | spec-write | 1 | done | claude-sonnet-5-6 | 32/47006/2393686/245650 | 295.3s |
| 2026-12-29T13:07:47.459Z | dispatch | - | spec-verify | 1 | pass | claude-sonnet-5-6 | 18/21965/756586/184866 | 137.0s |
| 2026-12-29T13:10:07.426Z | dispatch | - | spec-cold-read | 1 | pass | claude-sonnet-5-6 | 18/22061/541509/143388 | 138.6s |
| 2026-12-29T13:10:45.078Z | dispatch | - | spec-revise | 1 | done | claude-sonnet-5-6 | 16/5839/449501/68007 | 36.5s |
| 2026-12-29T13:13:07.303Z | dispatch | 1 | tests | 1 | done | claude-sonnet-5-6 | 18/18262/549339/89847 | 132.8s |
| 2026-12-29T13:14:35.768Z | red | 1 | - | - | fail | - | - | - |
| 2026-12-29T13:16:22.163Z | dispatch | 1 | tests | 2 | done | claude-sonnet-5-6 | 18/3611/456283/45515 | 105.3s |
| 2026-12-29T13:17:42.247Z | red | 1 | - | - | pass | - | - | - |
| 2026-12-29T13:20:25.368Z | dispatch | 1 | implement | 1 | done | claude-sonnet-5-6 | 18/11044/604426/93785 | 162.2s |
| 2026-12-29T13:22:13.718Z | gate | 1 | - | - | pass | - | - | - |
| 2026-12-29T13:23:07.404Z | dispatch | 1 | risk-review | 1 | pass | claude-sonnet-5-6 | 18/8011/373941/63237 | 52.7s |
| 2026-12-29T13:23:07.619Z | commit | 1 | - | 1 | committed | - | - | - |
| 2026-12-29T13:24:28.184Z | dispatch | 2 | tests | 1 | done | claude-sonnet-5-6 | 18/12603/487772/64959 | 77.2s |
| 2026-12-29T13:26:20.664Z | red | 2 | - | - | pass | - | - | - |
| 2026-12-29T13:29:09.300Z | dispatch | 2 | implement | 1 | done | claude-sonnet-5-6 | 12/5263/299931/59442 | 167.7s |
| 2026-12-29T13:31:20.022Z | gate | 2 | - | - | pass | - | - | - |
| 2026-12-29T13:32:10.141Z | dispatch | 2 | risk-review | 1 | pass | claude-sonnet-5-6 | 14/7091/259035/56835 | 49.3s |
| 2026-12-29T13:32:10.344Z | commit | 2 | - | 1 | committed | - | - | - |
| 2026-12-29T13:35:57.152Z | dispatch | 3 | tests | 1 | done | claude-sonnet-5-6 | 24/19830/915008/94270 | 223.6s |
| 2026-12-29T13:41:23.790Z | red | 3 | - | - | pass | - | - | - |
| 2026-12-29T13:46:51.543Z | dispatch | 3 | implement | 1 | done | claude-sonnet-5-6 | 14/12341/394396/73643 | 326.7s |
| 2026-12-29T13:51:02.253Z | gate | 3 | - | - | pass | - | - | - |
| 2026-12-29T13:52:04.461Z | dispatch | 3 | risk-review | 1 | pass | claude-sonnet-5-6 | 14/9077/259204/58553 | 61.4s |
| 2026-12-29T13:52:04.626Z | commit | 3 | - | 1 | committed | - | - | - |
| 2026-12-29T13:54:02.875Z | dispatch | 4 | tests | 1 | done | claude-sonnet-5-6 | 22/13812/783208/87262 | 115.0s |
| 2026-12-29T14:39:37.355Z | red | 4 | - | - | pass | - | - | - |
| 2026-12-29T14:51:13.111Z | dispatch | 4 | implement | 1 | done | claude-sonnet-5-6 | 26/8742/932133/82099 | 694.9s |
| 2026-12-29T15:01:27.835Z | gate | 4 | - | - | pass | - | - | - |
| 2026-12-29T15:01:57.279Z | dispatch | 4 | risk-review | 1 | pass | claude-sonnet-5-6 | 8/4316/93509/67724 | 28.5s |
| 2026-12-29T15:01:57.459Z | commit | 4 | - | 1 | committed | - | - | - |
| 2026-12-29T15:02:31.288Z | completion | 4 | - | - | e2e-pass | - | - | - |
| 2026-12-29T15:04:04.354Z | dispatch | - | feature-review | 1 | fail | claude-sonnet-5-6 | 14/14009/699318/178183 | 92.3s |
| 2026-12-29T15:04:04.355Z | completion | 4 | - | - | review-fix | - | - | - |
| 2026-12-29T15:11:58.457Z | dispatch | - | spec-revise | 2 | done | claude-sonnet-5-6 | 16/5839/400667/74846 | 40.6s |
| 2026-12-29T15:33:23.209Z | dispatch | 4 | fix | 2 | done | claude-sonnet-5-6 | 8/792/152607/1458 | 5.0s |
| 2026-12-29T15:44:52.341Z | gate | 4 | - | - | pass | - | - | - |
| 2026-12-29T15:45:39.265Z | dispatch | 4 | risk-review | 2 | pass | claude-sonnet-5-6 | 14/7186/253514/61846 | 46.0s |
| 2026-12-29T15:45:39.484Z | commit | 4 | - | 2 | committed | - | - | - |
| 2026-12-29T15:46:12.484Z | completion | 4 | - | - | e2e-pass | - | - | - |
| 2026-12-29T15:47:29.561Z | dispatch | - | feature-review | 2 | pass | claude-sonnet-5-6 | 10/11688/355454/167536 | 76.2s |
| 2026-12-29T15:47:29.566Z | completion | 4 | - | - | review-pass | - | - | - |

## Steps

| Step | Attempts | Outcome |
| --- | --- | --- |
| 1 | 2 | committed |
| 2 | 1 | committed |
| 3 | 1 | committed |
| 4 | 2 | committed |

## Decisions and deviations

### Step 1

- Decision (implement a1): [auto] The migration fills FormerMember with one row per departed person, taking the name on their newest expense when their stored names differ.
- Decision (implement a1): [auto] The rename route changes an existing creator record with updateMany and creates one only when none matched, inside the trip lock.
- Decision (implement a1): [auto] validateJoinName in lib/join.ts now uses cleanName, so the join form and the server share one rule for a blank name.
- Decision (implement a1): [auto] lib/tripPeople.ts already has the full contract, including withCurrentNames and actorName, although no route in this step calls those two yet.

### Step 2

- Decision (implement a1): [auto] `loadTripBalances` loads the trip's people after netting and matching, then renames only the finished lines and re-sorts them with the newly exported `compareBalanceLines`, so `getTripBalances` works on stored names as before.
- Decision (implement a1): [auto] Both expense routes now check payer and share ids through `loadTripPeople` in place of their own participant queries, so the creator's record id is refused.
- Deviation (implement a1): `lib/tripPeople.ts` is listed in the Step's files but was not changed, because Step 1 had already provided `nameOf`, `isCurrent` and `withCurrentNames` as the Contract describes them.
- Deviation (implement a1): `e2e/show-members-by-name.spec.ts` already held the uncommitted E2E-10 to E2E-16 tests when this step started, and I did not edit it.

### Step 3

- Decision (implement a1): [auto] A private ParticipantRow component in ManageParticipants holds the open or closed state of the name form and returns focus to "Change name" when the form closes.
- Decision (implement a1): [auto] saveMemberName writes to local storage only when this device holds that membership under a different name, so an unreadable or unrelated joined list is never rewritten.
- Decision (implement a1): [auto] The participants screen keeps the saved name in a ref keyed by trip and applies it, together with the removals, on every update of the list.
- Decision (implement a1): [auto] NameField takes an optional autoFocus, which the change-name form uses to focus the field on opening.

### Step 4

- Decision (implement a1): [auto] The setup form sends the name as typed, and the server's existing `cleanName` call trims and cuts it.
- Decision (implement a1): [auto] The name input has the id `creatorName`, matching the field it reports errors under.
- Deviation (implement a1): The typing of a name in `e2e/support/sharedTrips.ts` and the older specs, and tests E2E-28 to E2E-31, were already in the working tree as uncommitted changes, so I did not edit any file under `e2e/`.
- Decision (fix a2): [auto] The race is fixed inside `loadParticipants` in lib/participants.ts, so hooks/useSharedTrip.ts is unchanged.
- Decision (fix a2): [auto] lib/names.ts now exports `NAME_REQUIRED`, which `nameProblem` and the trip-creating and rename routes use.
- Decision (fix a2): [auto] `linkOf` moved to e2e/support/sharedTrips.ts together with `createdEntry`, which is built from it.
- Decision (fix a2): [auto] The `joinedEntry` in e2e/safety-batch-acceptance.spec.ts stays where it is, because it has its own trip and member types and was not named in the finding.

## Totals

- Events: 43
- Wall time: 6h 18m 35s (first to last event)

| Model | In | Out | Cache read | Cache write |
| --- | --- | --- | --- | --- |
| claude-sonnet-5-6 | 404 | 281614 | 13113207 | 2168633 |

## Completion

### Summary
Everyone on a shared trip, the creator included, appears under a name they chose. Each person can change their own name,
and past expenses and balances show the current one. Trip setup asks for the creator's name.

### Verification
Build passes; the feature's e2e spec and the final feature review pass (second round).

### Manual checks pending
None.

### Follow-ups
- No test fails if balance lines stop being ordered by the shown names.
