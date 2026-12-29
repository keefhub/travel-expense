# The Creator And Members Appear By Name — Impact

> Spec: [spec.md](spec.md). Date: 2026-12-29.

## Files

`Verified` is "opened" (read in full or at the lines used), "grep" (searched by import path or symbol) or "free" (Glob of `app`, `lib`, `components`, `hooks`, `prisma`, `e2e` shows no such file).

| Path | Class | Verified | Callers affected | Why |
| ---- | ----- | -------- | ---------------- | --- |
| `prisma/migrations/20261230000000_add_member_names/migration.sql` | add | free | the live database | creator mark and former members |
| `prisma/schema.prisma` | change | opened | Prisma client, every route | `Participant.isCreator`, `FormerMember` |
| `lib/names.ts` | add | free | join route, `lib/join.ts`, trip route, rename route, `NameField` users, `tripPeople` | the one name rule |
| `lib/tripPeople.ts` | add | free | expense routes, participant routes, `tripLedger` | people and names of a trip |
| `lib/types.ts` | change | opened | client libs | `TripMembers` |
| `app/api/trips/route.ts` | change | opened | `lib/sharedTrip.ts` `postTrip`, e2e `createTrip` | optional `creatorName` |
| `app/api/join/[token]/route.ts` | change | opened | `lib/join.ts` | `cleanName` |
| `lib/join.ts` | change | opened | `JoinTrip` (grep `validateJoinName`) | `cleanName` |
| `app/api/trips/[id]/participants/route.ts` | change | opened | `lib/participants.ts`; e2e helpers read `.participants` only | leaves out the creator record, adds `creatorName` |
| `app/api/trips/[id]/participants/[participantId]/route.ts` | change | opened | `removeParticipant`; e2e DELETE calls | `PATCH`; `DELETE` keeps former members and refuses the creator record |
| `app/api/trips/[id]/expenses/route.ts` | change | opened | `createSharedExpense`, e2e | names from `loadTripPeople` |
| `app/api/trips/[id]/expenses/[expenseId]/route.ts` | change | opened | `getSharedExpense`, split editor, e2e | same |
| `lib/tripLedger.ts` | change | opened | balances and settlements routes (grep `loadTripBalances`) | names on balance lines |
| `lib/balances.ts` | change | opened | `tripLedger`, settlements route, `TripBalances` | export the line order |
| `lib/sharedExpenses.ts` | change | opened | `SharedExpenseForm`, `SharedExpenseDetail` (grep) | creator option shows the name |
| `lib/participants.ts` | change | opened | `ManageParticipants`, `SharedExpenseForm`, `SharedExpenseDetail` (grep) | `TripMembers`, rename call |
| `lib/membership.ts` | change | opened | `useSharedTrip` users | save a member's new name |
| `components/NameField.tsx` | add | free | setup, join, rename | one name input |
| `components/ChangeNameForm.tsx` | add | free | `ManageParticipants` | rename form |
| `components/ManageParticipants.tsx` | change | opened | `app/trips/[token]/participants/page.tsx` | creator name, "Change name" |
| `components/JoinTrip.tsx` | change | opened | `app/join/[token]` | uses `NameField` |
| `components/SharedExpenseForm.tsx` | change | opened | new-expense page | takes `TripMembers` |
| `components/SharedExpenseDetail.tsx` | change | opened | expense page | takes `TripMembers` |
| `components/TripSetupForm.tsx` | change | opened | `app/page.tsx`, `app/trip/new/page.tsx` (neither passes `submit`) | name field |
| `lib/sharedTrip.ts` | change | opened | `TripSetupForm`, `ShareTripLink` (`generateShareLink`), `ShareLinkPanel` (other exports, unaffected) | sends `creatorName` |
| `lib/trip.ts` | change | opened | setup and edit forms | `SetupValues` |
| `e2e/support/database.ts` | add | free | this spec, `safety-batch-thermos-b2` | local database access, moved |
| `e2e/support/sharedTrips.ts` | change | opened | `start-a-shared-trip.spec.ts` | `fillTripSetup` fills the name |
| `e2e/safety-batch-thermos-b2.spec.ts` | change | opened | — | imports `localDatabase` |
| `e2e/safety-batch-design.spec.ts`, `docs/requirements/safety-batch-design.md` | change | opened, grep `B10` | — | B10 allows later folders |
| `e2e/016-generate-shareable-trip-link.spec.ts`, `e2e/safety-batch-acceptance.spec.ts`, `e2e/safety-batch-thermos-b3.spec.ts`, `e2e/safety-batch-thermos-b4.spec.ts`, `e2e/warn-before-affecting-friends.spec.ts` | change | grep `Start tracking`, opened at the fill lines | — | they submit setup; each needs a name typed (test data only) |
| `e2e/show-members-by-name.spec.ts` | add | free | — | this feature's rows |
| `REFERENCE.md` | change | grep | — | routes, modules, data |
| `lib/tripAccess.ts` | read-only | opened | — | guard unchanged |
| `components/TripBalances.tsx`, `hooks/useSharedTrip.ts`, `components/TripLoadState.tsx`, `components/SharedTripView.tsx` | read-only | opened | — | show server names and the saved member name as they do now |
| `e2e/start-a-shared-trip.spec.ts` | read-only | grep `Trip creator`, `fillTripSetup` | — | changes through the helper only |
| `app/api/trips/[id]/settlements/route.ts` | don't-touch | opened | — | gets names through `loadTripBalances` |

## Safety facts

| Change | Safety fact | Level reached | Proof |
| ------ | ----------- | ------------- | ----- |
| Migration | Live code keeps working before the deploy: the new column has a default and the new table is unread by it; `INSERT … SELECT` changes no existing row | 3 | `app/api/join/[token]/route.ts:58` creates participants without the column; no other writer (grep `participant.create`) |
| Creator record | Its id and token never leave the server, so no row refers to it and no one can act as it | 3 | Participants are read at `participants/route.ts:14`, both expense routes, `participants/[participantId]/route.ts:16` and `lib/tripAccess.ts:34` (grep). The first four must exclude it (E2E-01, E2E-07, E2E-16); the last matches by a random token sent nowhere |
| Names on balances | A rename cannot change who owes whom, because netting and matching still use ids and stored names | 3, **unproven** | `lib/balances.ts:81-110` sorts by cents then stored name; `addNet` keys by id (`:138`). Stop-if of Step 2; E2E-14 |
| Order of expenses in `loadTripBalances` | Ordering by creation then id changes no amount: share order (which takes the rounding remainder) is already fixed by `orderBy id` | 3 | `lib/tripLedger.ts:23-26`, `lib/balances.ts:53-62`; expense order only breaks ties between equal cents and equal names |
| `GET participants` gains a key | Every reader takes `.participants` | 3 | `lib/participants.ts:19`; e2e helpers (grep `participants:`), no whole-body equality |
| Setup requires a name | Only `TripSetupForm` requires it; `generateShareLink` and API callers send none and are unaffected | 3 | `lib/sharedTrip.ts:41-55`, `:112-148` |

**Risks**

- A stored name of `""` reaches `nameOf` for a person only in a settlement (`lib/balances.ts:162`): an empty name must count as absent. E2E-15 only shows that names are put on lines; the empty-stored fallback to "Former member" (someone neither current nor in `FormerMember`) is untested.
- A person who leaves between the migration and the deploy gets no `FormerMember` row: `nameOf` falls back to the stored name, which is then their only name. Cleared by the fallback.
- A rollback to the old code would list the creator record as a participant and let the creator remove it. Low likelihood; cost is the name only. Accepted.
- Rows of a participant removed before the id snapshots existed (`20260918160954`) read as the creator's and would take the creator's name. Those two migrations were made the same day, during development; cleared as negligible.
- `SharedExpenseDetail` and `ManageParticipants` set data from a render's closure: a rename and a removal in flight could undo each other on screen. E2E-27.

**Cleared**

- Settlement decisions compare ids and cents only (`lib/balances.ts:181-203`).
- Trip deletion cascades to `FormerMember` through `tripId`.
- The switcher does not read `participantName` (grep in `lib/` and `components/`).
- Stored local shapes are unchanged; only the value of `participantName` is rewritten.

**Before merge**: E2E-11 (an older trip reads the same), E2E-14 (netting unchanged by renames), and the full suite.
