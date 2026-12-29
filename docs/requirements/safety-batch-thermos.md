# Thermos review: safety-batch

## Round 1

Reviewed: the branch against `origin/master` after the acceptance tests passed.

| Id | Finding | Class | Reason | Outcome |
| --- | --- | --- | --- | --- |
| B3 | `lib/trip.ts`: a first-run form left open in a second tab replaces a trip and keeps rates of another currency (D16 of `safe-country-change`) | blocking | Breaks a hard constraint; raised by the orchestrator from the list of narrowed decisions | fixed in 94d482c |
| Q3 | `hooks/useSharedTrip.ts`: the lock after a refusal is written in two screens | blocking | Duplicated logic | fixed in 6784207 |
| Q4 | `components/JoinTrip.tsx`: a second copy of the double-tap guard | blocking | Duplicated logic | fixed in d346da5 |
| - | `package.json`: the factory is installed from GitHub; unverified that `npm ci` works in CI without credentials | note | CI's `npm ci` passes on this branch | not a fault |
| - | `components/SharedExpenseForm.tsx`: a person removed while the form is open makes the save fail with a misleading message | note | Unchanged from before this goal; no wrong amount is stored | note |
| - | `playwright.config.ts`: `URL.parse` needs a newer Node than Next.js does | note | Factory setup | fixed by the orchestrator |
| - | `.claude/check-task.local.sh`: a renamed migration passes the check; new sensitive files are not listed | note | Factory setup | fixed by the orchestrator |
| - | `components/SharedTripView.tsx`: `accept` does not narrow the viewer's type | note | No effect on behaviour | note |
| - | `app/api/trips/[id]/expenses/route.ts`: its own copy of `ShareInput` | note | Fixed with Q4 | fixed in d346da5 |
| - | `lib/sharedTrip.ts`: a share for a replaced trip says "Could not reach the server" | note | Rare; the wording is imprecise, nothing is lost | note |

## Round 2

Reviewed: the branch after the round 1 fixes. The bug review passed; it lists notes only.

| Id | Finding | Class | Reason | Outcome |
| --- | --- | --- | --- | --- |
| B4 | `components/TripSetupForm.tsx`: after "A trip was already set up in another tab" the form can only be left by reloading | blocking | A failure state with no way out | fixed in 900f65e |
| W1 | `e2e/*.spec.ts`: the seeding and API helpers are repeated in the specs this branch adds | blocking, raised by the quality review | Waived by the orchestrator: every older spec in this repository keeps its helpers in the file, nothing in the app is affected, and changing locked tests carries more risk than the repetition. A shared helper file is a good follow-up | waived, for the owner to see |
| - | `components/SharedExpenseForm.tsx`, `components/ManageParticipants.tsx`: when someone was removed meanwhile, the failure says "Could not reach the server" | note | Unchanged from before this goal; nothing wrong is stored | note |
| - | An expense that already holds two shares for one departed person cannot be re-split, and the message is misleading | note | Old data only (D11 of `record-shared-money-once`) | note |
| - | `components/JoinTrip.tsx`, `components/SharedExpenseDetail.tsx`: storage reading and split rules that would sit better in `lib/` | note | Structure only | note |
| - | The uncoded 403 answer, the creator id constant and the delete reply type are each written more than once | note | Structure only | note |
| - | `components/ManageParticipants.tsx`: its own guard per person | note | Its behaviour differs from the shared guard | note |
| - | `.claude/check-task.local.sh`: `lib/sharedExpenses.ts` is not listed as sensitive | note | Factory setup | fixed by the orchestrator |

## Round 3

Reviewed: the branch after the round 2 fix. Both reviews passed, with no blocking finding.

| Finding | Class | Outcome |
| --- | --- | --- |
| `lib/trip.ts`: the "already set up" message still says to reload, beside the new "Show the trip" button | note | open, wording only |
| `lib/paymentRetry.ts`: a part payment whose reply is lost, entered again after leaving the balances screen, is a second payment if it still fits the balance. The screen shows the first payment by then | note | open, stated in the story |
| `e2e/`: repeated helpers (W1) | note | waived in round 2; a shared helper file is a follow-up |
| `components/SharedExpenseDetail.tsx`, `components/TripSetupForm.tsx`, the expense routes, `lib/sharedTrip.ts`: places where a rule, a type or an answer could have one home | note | open, structure only |

Result: pass
