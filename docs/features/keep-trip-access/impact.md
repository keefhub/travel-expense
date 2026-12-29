# Members Keep Their Place In A Trip — Impact

> Spec: [spec.md](spec.md). Date: 2026-12-29.

## Files

"Free" means `git ls-files` shows no such path. "Read" means the file was opened. Callers come from a search for the
import path over `app`, `components`, `lib`, `hooks` and `e2e`.

| Path | Class | Verified | Callers affected | Why |
| ---- | ----- | -------- | ---------------- | --- |
| `lib/tripErrors.ts` | add | free | guard, routes, client | Refusal table |
| `lib/tripAccess.ts` | add | free | every `[id]` route, membership and join routes | One membership check |
| `lib/tripApi.ts` | add | free | the four wrapper modules, `lib/membership.ts` | One HTTP client |
| `lib/membership.ts` | add | free | the hook, `ManageParticipants` (Leave) | Viewer, check, forget |
| `hooks/useSharedTrip.ts` | add | free | five screens | Load, retry, out |
| `components/TripLoadState.tsx` | add | free | five screens, `JoinTrip` | Failed and out views |
| `app/api/join/membership/[tripId]/route.ts` | add | free | `loadMembership` | Member's own check |
| `e2e/keep-trip-access.spec.ts` | add | free | none | Test rows |
| `app/api/join/[token]/route.ts` | change | read | `resolveTripByToken`, `joinTrip`; e2e 017–022 call it directly | Coded 404 |
| `app/api/trips/[id]/route.ts` | change | read | `deleteSharedTrip` (`app/trip/new/page.tsx`, ignores the answer); e2e | Guard |
| `app/api/trips/[id]/regenerate/route.ts` | change | read | `regenerateShareLink` (checks `ok` only); e2e 016, 017 | Guard |
| `app/api/trips/[id]/participants/route.ts` | change | read | `getParticipants` | Guard |
| `app/api/trips/[id]/participants/[participantId]/route.ts` | change | read | `removeParticipant` | Guard before target |
| `app/api/trips/[id]/expenses/route.ts` | change | read | `createSharedExpense`; e2e 020–022 | Guard |
| `app/api/trips/[id]/expenses/[expenseId]/route.ts` | change | read | `getSharedExpense`, `updateSharedExpenseAttribution` | Guard before expense |
| `app/api/trips/[id]/balances/route.ts` | change | read | `fetchTripBalances` | Guard |
| `app/api/trips/[id]/exchange-rates/route.ts` | change | read | no client caller; e2e 021 | Guard |
| `app/api/trips/[id]/settlements/route.ts` | change | read | `settleBalance` | Guard |
| `lib/join.ts` | change | read | `JoinTrip`, `SharedTripView`, and `findJoinedTrip` in four screens | `TripResult` |
| `lib/participants.ts` | change | read | `ManageParticipants`, `SharedExpenseForm`, `SharedExpenseDetail`, `TripBalances` (type), `lib/balances.ts`, `lib/sharedExpenses.ts` (type) | `TripResult`; type moves |
| `lib/sharedExpenses.ts` | change | read | the form, the detail, `AttributionFields`, `TripBalances` (`TRIP_CREATOR_ID`), `lib/balances.ts`, the settlements route (pure exports unchanged) | `TripResult` |
| `lib/balances.ts` | change | read | `TripBalances`, `ConfirmSettleBalance`, balances and settlements routes (pure exports unchanged) | `TripResult` |
| `components/SharedTripView.tsx` | change | read | `app/trips/[token]/page.tsx` | Membership check |
| `components/JoinTrip.tsx` | change | read | `app/join/[token]/page.tsx` | New decision order |
| `components/ManageParticipants.tsx` | change | read | participants page | Shared hook |
| `components/SharedExpenseForm.tsx` | change | read | new shared expense page | Shared hook |
| `components/SharedExpenseDetail.tsx` | change | read | expense detail page | Shared hook |
| `components/TripBalances.tsx` | change | read | balances page | Shared hook |
| `REFERENCE.md` | change | read | none | Describes the above |
| `lib/storage.ts` | don't-touch | read | — | Keys and shapes unchanged; its reset is the next slice |
| `lib/sharedTrip.ts` | don't-touch | read | `ShareTripLink`, `app/trip/new/page.tsx` | Next slice |
| `lib/types.ts`, `prisma/schema.prisma` | read-only | read | — | No shape change |
| `components/JoinedTripSummary.tsx` | read-only | read | `SharedTripView`, `JoinTrip` | Unchanged view |
| `components/TripSwitcher.tsx`, `lib/tripSwitcher.ts`, `app/page.tsx` | read-only | read | — | Recompute from storage (D11) |
| `hooks/useUnsavedChangesWarning.ts` | read-only | read | the two expense forms | Listeners go on unmount |
| `e2e/016-*.spec.ts` to `e2e/022-*.spec.ts` | read-only | searched; 017 and 018 read | — | No assertion expects a member to be put out by a new link |
| `features/016.*.md`, `features/017.*.md` | read-only | searched; 017 read | — | "The old link no longer works" stays true for anyone not joined; 017's offline scenario still shows a connectivity message |

## Safety facts

| Change | Safety fact | Level reached (1–5) | Proof |
| ------ | ----------- | ------------------- | ----- |
| Forgetting a membership | Only `SharedTripView` (lines 31–33) and `ManageParticipants` (lines 118–120) remove one entry today; `resetAppData` removes the key | 2 | search for `saveJoinedTrips` and `joinedTrips` in `app`, `components`, `lib`, `hooks` |
| Identifying a removed member | Removal deletes the `Participant` row, and a trip deletion cascades to it, so the token stops matching; the trip is looked up first, so deletion is not reported as removal | 3 | `participants/[participantId]/route.ts` `db.participant.delete`; `prisma/schema.prisma` `onDelete: Cascade` |
| Surviving a new link | Regenerate updates only `Trip.shareToken`; `participantToken` and the stored `tripId` still match | 3 | `regenerate/route.ts` `data: { shareToken }` |
| Old entries still load | A stored joined entry already holds `tripId`, `participantToken` and `shareToken` | 2 | `lib/types.ts` `JoinedTrip`; `lib/join.ts` writes all of them |
| Refusal bodies | A page loaded before the release checks only `response.ok`, so an added `code`, and 403 in place of "Participant not found." for a non-member, read the same to it | 3 | the wrappers in `lib/join.ts`, `participants.ts`, `sharedExpenses.ts`, `balances.ts`, `sharedTrip.ts` |
| Old client and the new join route | A page loaded before the release still calls `GET /api/join/<token>` and prunes on any non-`ok`; this cannot be changed for it and lasts only until reload | 2 | `components/SharedTripView.tsx` lines 23–36 |
| New route path | A static `membership` segment wins over `[token]` | 2, unproven | Step 1 Stop-if; E2E-04 |
| Read time limit | An aborted signal rejects both the fetch and the body read | 1, unproven | Step 2 Stop-if; E2E-10 |
| Unsaved-input warning | Its listeners are removed when the form unmounts on the "out" state | 2 | `hooks/useUnsavedChangesWarning.ts` effect cleanups; E2E-19 |

**Risks**

- A non-confirmed reply read as a removal would lock a person out for good. Likelihood low, cost very high. Carried by D2 and E2E-09 to E2E-12.
- A creator sent down the member path would lose the only proof of ownership. Carried by D5, E2E-26 and E2E-27.
- A second mount or an older read forgetting after a newer answer. Carried by D9 and E2E-15.
- An unstable `load` would rerun the read after forgetting and redirect away from the message. Carried by the Contract; E2E-13 and E2E-19 show it.

**Before merge:** a member on an old link opens the trip after a new link (E2E-06), and a member survives a 500 and a bare 404 (E2E-09, E2E-12).
