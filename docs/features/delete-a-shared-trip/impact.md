# Delete A Trip After A Warning — Impact

> Spec: [spec.md](spec.md). Date: 2026-12-30.

## Files

Paths were checked with `ls`, `Grep` and by opening the files; `add` paths are free.

| Path | Class | Verified | Callers affected | Why |
| ---- | ----- | -------- | ---------------- | --- |
| `app/api/trips/[id]/unsettled/route.ts` | add | `ls "app/api/trips/[id]"` | new `fetchUnsettled` | owner's warning data |
| `components/DeleteTrip.tsx` | add | `ls components` | `SharedTripView` | button and warning |
| `lib/types.ts` | change | grep | type users only | two added types |
| `lib/balances.ts` | change | opened | balances, settlement routes, `TripBalances` | grouped totals, shared sentences, client read |
| `lib/tripLedger.ts` | change | opened | balances and settlement routes (`loadBalancesReply`) | shared read and naming, new reply |
| `lib/sharedTrip.ts` | change | opened | trip setup, edit, Settings card | `deleteTrip` |
| `lib/deviceTrips.ts` | change | opened; grep `forgetCreatorAccess` | `lib/membership.ts` only | D2, D3 |
| `lib/membership.ts` | change | opened; grep `forgetAfterExit` | `useSharedTrip`, `ManageParticipants` | D3 |
| `hooks/useSharedTrip.ts` | change | opened | every shared-trip screen | D3 call |
| `components/ManageParticipants.tsx` | change | grep (line 348) | participants screen | D3 call |
| `components/TripBalances.tsx`, `components/ConfirmSettleBalance.tsx` | change | opened | balances screen | use the shared sentences |
| `components/ConfirmPanel.tsx`, `components/ConfirmDialog.tsx` | change | opened; grep | `ManageParticipants` (its dialogs), other `ConfirmPanel` screens | scrolling text box |
| `components/SharedTripHome.tsx` | change | opened; grep | `SharedTripView`, `JoinTrip`, `ShareTripLink` (`TripScreenRows`) | optional slot |
| `components/SharedTripView.tsx` | change | opened | `app/trips/[token]/page.tsx` | fills the slot |
| `features/OVERVIEW.md`, `REFERENCE.md` | change | grep | none | new rule and files |
| `e2e/delete-a-shared-trip.spec.ts` | add | `ls e2e` | none | the rows |
| `e2e/support/sharedTrips.ts` | change | opened | shared-trip specs | helpers added only |
| `e2e/keep-trip-access.spec.ts`, `e2e/start-a-shared-trip.spec.ts` | change | opened | none | one test each replaced (D2) |
| `app/api/trips/[id]/route.ts` | read-only | opened | — | `DELETE` already does the job; the design lists it, no change is needed |
| `lib/tripAccess.ts`, `lib/tripOwner.ts`, `lib/tripPeople.ts`, `lib/tripLock.ts`, `lib/expenseRecord.ts`, `lib/tripErrors.ts`, `lib/tripApi.ts` | read-only | opened | — | reused |
| `lib/storage.ts` | read-only | grep (`removeSharedTripLink`) | — | already removes only that trip's link |
| `prisma/schema.prisma`, `prisma/migrations/` | don't-touch | opened; grep `ON DELETE` | — | cascades exist |

Earlier documents: `docs/features/hand-over-a-trip/spec.md` D6 says a deleted trip keeps the old link; D2 replaces that,
and only the two tests above assert it. That spec is history and is not edited.

## Older specs

`npm run factory -- affected --slug delete-a-shared-trip` lists 33 specs. It was compared by searching all of `e2e/` for
what the Decisions change (deleted trips, `trip-gone`, `sharedTripLink`, the forget functions, "Delete" buttons, the
confirmation pieces and the ledger) and opening the hits.

- Contradicted (replaced in Step 2): `keep-trip-access` E2E-26, `start-a-shared-trip` E2E-09.
- Opened or searched at the hits, must keep passing: `keep-trip-access` (E2E-01, 14, 31), `start-a-shared-trip`
  (E2E-02), `017-join-a-shared-trip-via-link`, `018-switch-between-multiple-trips`, `warn-before-affecting-friends`
  (E2E-06 never opens the gone trip), `safety-batch-acceptance` (ACC-03), `retire-solo-design`, `safety-batch-design`,
  `shared-money-design`, `010-categories` and `correct-shared-expenses` ("Delete" buttons on other screens).
- Searched, not read through, with no contradicting hit: `e2e/009-dashboard-show-more.spec.ts`,
  `e2e/010-categories.spec.ts`, `e2e/016-generate-shareable-trip-link.spec.ts`,
  `e2e/019-manage-trip-participants.spec.ts`, `e2e/020-attribute-an-expense-to-payer-and-split.spec.ts`,
  `e2e/021-view-trip-balances.spec.ts`, `e2e/022-settle-up-a-balance.spec.ts`, `e2e/correct-shared-expenses.spec.ts`,
  `e2e/hand-over-a-trip.spec.ts`, `e2e/keep-trip-details-current.spec.ts`,
  `e2e/patched-framework-fresh-install.spec.ts`, `e2e/record-several-payers.spec.ts`,
  `e2e/record-shared-money-once.spec.ts`, `e2e/redesign.spec.ts`, `e2e/reliable-expense-entry.spec.ts`,
  `e2e/safe-country-change.spec.ts`, `e2e/safety-batch-thermos-b1.spec.ts`, `e2e/safety-batch-thermos-b2.spec.ts`,
  `e2e/safety-batch-thermos-b3.spec.ts`, `e2e/safety-batch-thermos-b4.spec.ts`,
  `e2e/shared-money-thermos-r2.spec.ts`, `e2e/show-members-by-name.spec.ts`, `e2e/undo-a-settlement.spec.ts`.

## Safety facts

| Change | Safety fact | Level reached | Proof |
| ------ | ----------- | ------------- | ----- |
| Delete (existing route, now on screen) | Every trip-owned table cascades from `Trip`, directly or through `Expense` | 2; unproven until E2E-03 | `prisma/schema.prisma` `onDelete: Cascade` on `Participant`, `FormerMember`, `Expense`, `ExpenseShare`, `ExpensePayer`, `ExchangeRate`, `Settlement`; the `ON DELETE CASCADE` lines of the migrations (Step 1 Stop-if) |
| Forgetting on `trip-gone` | `trip-gone` is accepted only with its code and status, from a trip route that found no trip | 3 | `lib/tripApi.ts` (code and status must match `TRIP_ERRORS`, else `server-error`); `lib/tripAccess.ts` `requireTripMember`; an uncoded 404 keeps access (`keep-trip-access` E2E-12) |
| Forgetting the old link | Only that trip's link is removed | 2 | `removeSharedTripLink` in `lib/storage.ts` |
| Ledger refactor | The balances reply is unchanged | 3 | same reads and netting; the name fallback reads expense names only, so an id that is on a settlement alone (its expense deleted) is named as today (current, former, else "Former member"). Older balances specs in Step 1 Verify |
| Scrolling text box | Panels are unaffected | 3 | only `ConfirmDialog` passes `scrollText` |

**Risks**

- A device forgets a trip that still exists: needs a coded reply from our own server; low likelihood, total cost. Step 2 Stop-if.
- A non-owner reads balances or deletes: both routes call `requireTripOwner` first. E2E-11.
- A debt is missing from the warning, or shown in the wrong currency: D5. E2E-05, E2E-06, E2E-07.
- A change saved by someone else between opening and confirming is not shown: accepted (story assumption 9).

**Cleared**

- Delete crossing an expense or payment write: both take `withTripLock`; the later one is answered `trip-gone`.
- A second delete: `requireTripMember` answers `trip-gone` for a missing trip (`lib/tripAccess.ts`).
- Solo data: the delete writes only the access keys (E2E-13).

**Before merge**: E2E-02, E2E-03, E2E-11 and E2E-13.
