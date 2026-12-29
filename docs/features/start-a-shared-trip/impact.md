# Create A Trip As A Shared Trip — Impact

> Spec: [spec.md](spec.md). Date: 2026-12-29.

## Files

"Opened" means the file was read for this spec. "ls-files" means `git ls-files` shows it (for `add`: shows the path is free). "grep" means `git grep`.

| Path | Class | Verified | Callers affected | Why |
| ---- | ----- | -------- | ---------------- | --- |
| `lib/deviceTrips.ts` | add | ls-files | new | The device's trips in one place |
| `lib/tripScreens.ts` | add | ls-files | new | Table of trip screen links |
| `lib/money.ts` | add | ls-files | new | Budget on the trip page |
| `lib/requestBody.ts` | add | ls-files | new | One body reader for six routes |
| `lib/tripInput.ts` | add | ls-files | new | Trip field rule |
| `hooks/useStoredOnce.ts` | add | ls-files | new | Replaces hand-made stores |
| `components/SharedTripHome.tsx` | add | ls-files | new | Trip page for creator and member |
| `components/ShareLinkPanel.tsx` | add | ls-files | new | Link, copy, regenerate |
| `e2e/support/sharedTrips.ts` | add | ls-files | new specs | Shared test helpers |
| `e2e/start-a-shared-trip.spec.ts` | add | ls-files | none | This slice's tests |
| `lib/types.ts` | change | design, grep | storage, membership | `CreatedTrip`, `SharedTripDetails` |
| `lib/storage.ts` | change | opened | `deviceTrips`, all storage users | New key; `clearSharedTripLink` removed |
| `lib/trip.ts` | change | opened | `TripSetupForm`, `app/trip/new`, `TripEditForm` | Setup and new-trip submits removed |
| `lib/sharedTrip.ts` | change | opened | `ShareTripLink`, `app/trip/new` | `createSharedTrip`, shared post, regenerate write-back |
| `lib/membership.ts` | change | opened | `useSharedTrip`, `SharedTripView`, `SharedExpenseForm`, `JoinTrip` | `loadTrip`; creator viewer from either source |
| `lib/tripSwitcher.ts` | change | opened | `TripSwitcher`, `BottomNav` | Created entries, dates, `viewedTripToken` |
| `lib/tripAccess.ts` | change | opened | every trip route | `toTripDetails` |
| `lib/tripApi.ts` | change | opened | shared-trip screens | `loadAll` |
| `hooks/useSharedTrip.ts` | change | opened | every shared-trip screen | Forget a created trip that is gone |
| `hooks/useUnsavedChangesWarning.ts` | change | opened; grep of callers | `ExpenseForm`, `SharedExpenseForm` | Option to warn on unload only |
| `components/TripSetupForm.tsx` | change | opened | `app/page.tsx`, `app/trip/new` | Creates a shared trip |
| `components/NewTripConfirm.tsx` | change | opened; grep | `app/trip/new` only | Deleted |
| `components/JoinedTripSummary.tsx` | change | opened; grep | `SharedTripView`, `JoinTrip` | Deleted |
| `components/SharedTripView.tsx` | change | opened | `/trips/[token]` | Creators too |
| `components/SharedExpenseForm.tsx` | change | opened | `/trips/[token]/expenses/new` | Trip read from the server |
| `components/SharedExpenseDetail.tsx` | change | opened | expense page | Uses `loadAll` |
| `components/ShareTripLink.tsx` | change | opened | `/settings` | Uses the panel; "View shared trip" |
| `components/JoinTrip.tsx` | change | opened | `/join/[token]` | Own-trip redirect, new trip page |
| `components/TripSwitcher.tsx` | change | opened | `app/layout.tsx` | Created entries, dates |
| `components/BottomNav.tsx` | change | opened | `app/layout.tsx` | Trip-aware links |
| `components/ResetAppDataConfirm.tsx` | change | opened | `/settings` | New wording |
| `app/page.tsx` | change | opened | — | Opens the home entry |
| `app/trip/new/page.tsx` | change | opened | — | Form at once |
| `app/layout.tsx` | change | opened | every page | Wraps the shell in the save signal (D20), removed in Step 5 |
| `app/settings/page.tsx` | change | opened | — | No redirect; shows on any device |
| `app/expenses/new/page.tsx` | change | opened | — | Sends to the home entry |
| `app/api/trips/route.ts` | change | opened | `generateShareLink`, older specs | `readBody`, `parseTripInput` |
| `app/api/trips/[id]/route.ts` | change | opened | — | New `GET` |
| `app/api/trips/[id]/expenses/route.ts` | change | opened | — | `readBody` |
| `app/api/trips/[id]/expenses/[expenseId]/route.ts` | change | opened | — | `readBody` |
| `app/api/trips/[id]/exchange-rates/route.ts` | change | opened | — | `readBody` |
| `app/api/trips/[id]/settlements/route.ts` | change | opened | — | `readBody` |
| `app/api/join/[token]/route.ts` | change | opened | — | `readBody` |
| `app/api/join/membership/[tripId]/route.ts` | change | opened | `lib/membership.ts`, keep-trip-access | Answers details |
| `e2e/016-generate-shareable-trip-link.spec.ts` | change | opened (line 168) | — | New trip no longer deletes |
| `e2e/warn-before-affecting-friends.spec.ts` | change | opened | — | E2E-01 to E2E-10 assert deletion |
| `e2e/safety-batch-acceptance.spec.ts` | change | opened | — | ACC-03, 04, 06, 07, 08, 28 use the warning |
| `e2e/safety-batch-thermos-b3.spec.ts` | change | opened | — | "already set up" goes |
| `e2e/safety-batch-thermos-b4.spec.ts` | change | opened | — | "Show the trip" goes |
| `e2e/safety-batch-design.spec.ts` | change | opened | — | B5 six keys, B7 `clearSharedTripLink` |
| `e2e/redesign.spec.ts` | change | opened | — | `/trip/new` heading |
| `e2e/reliable-expense-entry.spec.ts` | change | opened (E2E-02) | — | "Home" leads to the trip |
| `docs/requirements/safety-batch-design.md` | change | grep | B5, B7 tests | The two boundaries these tests quote |
| `features/OVERVIEW.md` | change | opened | standing context | "New trip deletes" statements |
| `README.md` | change | opened | — | Stale "no backend" |
| `REFERENCE.md` | change | grep | — | Stale statements and module map |
| `app/trips/[token]/page.tsx` | read-only | opened | — | Already renders `SharedTripView` |
| `components/TripEditForm.tsx` | read-only | grep | — | Its "Start a new trip" link still works |
| `components/ManageParticipants.tsx`, `components/TripBalances.tsx`, `components/TripLoadState.tsx` | read-only | opened | — | Work for a created creator through `resolveViewer` |
| `e2e/017-join-a-shared-trip-via-link.spec.ts`, `e2e/018-switch-between-multiple-trips.spec.ts`, `e2e/keep-trip-access.spec.ts`, `e2e/safety-batch-thermos-b1.spec.ts` | read-only | grep | — | Must pass unchanged |
| `prisma/schema.prisma`, `prisma/migrations/**` | don't-touch | design | — | No stored server shape changes |

## Safety facts

| Change | Safety fact | Level reached (1–5) | Proof |
| ------ | ----------- | ------------------- | ----- |
| New `createdTrips` key | No existing key changes shape, so data saved earlier loads | 2 | `lib/storage.ts` `STORAGE_KEYS`; the new key is separate and its reader falls back to `[]` |
| Reset | Reset cannot remove a creator access | 2 | `lib/storage.ts` `resetAppData` removes only expenses, categories, rates, and the trip when there is no link |
| Forgetting | Only a confirmed `trip-gone` carries `leaves: "deleted"` | 2 | `lib/tripErrors.ts:28-33`; `lib/tripApi.ts` requires code and status to match |
| New `GET` and richer membership answer | The budget reaches members only | 2 | `requireTripMember` in `lib/tripAccess.ts`; public look-up keeps `toTripSummary` (`app/api/join/[token]/route.ts:22`) |
| Saving the summary | `loadTrip` must not put the budget into a stored entry | 2 (unproven until E2E-ACC-24 and E2E-07 run) | `lib/membership.ts` stores `result.data` whole today |
| Routes move to `readBody` | Same status and body for every input the older specs send | 3, unproven | Each route reads `rawBody ?? {}` today; `readBody` yields `{}` for a non-object and null for non-JSON |
| `POST /api/trips` tightened | Older specs post only trips the new rule accepts | 2, unproven for dates | grep of `destinationCountry:` in `e2e/`: every posted country is supported ("Korea" is device data only); every `budget:` is above 0 |
| Unsaved-changes option | The expense forms keep their behaviour | 2 | The option defaults to today's behaviour |

**Risks**

- `loadTrip` stores the whole server answer: the budget lands in storage and `E2E-ACC-24` fails (`lib/membership.ts:80`). Likely if copied; carried by Contract and E2E-07.
- `regenerateShareLink` writes only `sharedTripLink` (`lib/sharedTrip.ts:105`): a created trip would keep a dead share token. Likely; E2E-15.
- A dirty setup form's `beforeunload` cancels a test's `page.goto` (Playwright dismisses dialogs): affects only tests rewritten in Step 5.
- Dates shown in the header switcher would duplicate page text under strict locators: dates are in the dialog only (D9).

**Cleared**

- A creator visiting `/trips/<token>`: no older test expects a redirect for a creator (grep of `goto(` and `toHaveURL` in `e2e/`).
- Switcher entry names keep "Country — Role" as their start, so older substring locators still match.
- The delete endpoint stays; `e2e/keep-trip-access.spec.ts` uses it directly.

**Before merge**: E2E-07 (budget not stored), E2E-15 (new token kept), E2E-37 (old creator access untouched), and the whole suite.
