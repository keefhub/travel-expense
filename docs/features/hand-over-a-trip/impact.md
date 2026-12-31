# Hand The Trip To Another Member — Impact

> Spec: [spec.md](spec.md). Date: 2026-12-30.

## Files

| Path | Class | Verified | Callers affected | Why |
| ---- | ----- | -------- | ---------------- | --- |
| `prisma/schema.prisma` | change | opened | generated client | Two columns on `Trip` |
| `prisma/migrations/20261231000000_add_trip_owner/migration.sql` | add | `git ls-files prisma`: free; in `Adds:` | design B8, older design B9 | Additive migration |
| `lib/tripOwner.ts` | add | `git ls-files lib`: free; in `Adds:` | routes, screens | Owner rule |
| `lib/invite.ts`, `components/InvitePanel.tsx`, `components/ConfirmDialog.tsx` | add | `git ls-files`: free; in `Adds:` | trip page, Settings, participants | Invite; dialog |
| `app/api/trips/[id]/owner/route.ts`, `app/api/trips/[id]/invite/route.ts` | add | `git ls-files app/api`: free; in `Adds:` | design B2 | New routes |
| `lib/tripAccess.ts` | change | opened; grep | every trip route | Owner guard, `creator-left`, `ownerId` |
| `lib/tripErrors.ts` | change | opened | `tripApi`, `TripLoadState`, routes | Four codes, one sentence |
| `lib/tripPeople.ts` | change | opened; grep | `tripAccess`, `tripLedger`, participants and expense routes | Trip row, departed founder |
| `lib/tripLedger.ts`, `lib/expenseRecord.ts` | change | opened | balances, settlement, rates, expense routes | `isDeparted`, `ownerId` |
| `lib/balances.ts` | change | opened; grep `maySettle` | two settlement routes, `TripBalances`, `SettlementHistory` | `maySettle`, `ownerId` |
| `lib/sharedExpenses.ts` | change | opened; grep | `SharedExpenseForm`, `SharedExpenseDetail`, expense route | Founder may be gone |
| `lib/types.ts` | change | opened | importers unaffected (optional fields) | Reply fields |
| `lib/membership.ts`, `lib/deviceTrips.ts`, `lib/storage.ts` | change | opened | `useSharedTrip`, `ManageParticipants`, `lib/invite.ts` | Forgetting a founder who left; one joined-entry update |
| `lib/participants.ts` | change | opened | `ManageParticipants` | `makeOwner` |
| `lib/sharedTrip.ts` | change | opened; grep `buildShareUrl`, `regenerateShareLink` | `ShareLinkPanel` only | Both move to `lib/invite.ts` |
| `lib/tripScreens.ts` | change | opened; grep `TripScreenRows` | `SharedTripHome`, `ShareTripLink` | Labels by ownership |
| `hooks/useSharedTrip.ts` | change | opened; grep | every shared screen; `accept` only in `SharedTripEdit` | Refusal rule, `setData` updater |
| `components/ConfirmPanel.tsx` | change | opened | settle, undo, rate, currency, share and reset panels | `ConfirmBody` taken out |
| `components/ConfirmParticipantAction.tsx` | change | opened; only `ManageParticipants` imports it | design B15 | Deleted |
| `components/ManageParticipants.tsx`, `ShareLinkPanel.tsx`, `ShareTripLink.tsx`, `SharedTripView.tsx`, `SharedTripHome.tsx`, `SharedTripEdit.tsx`, `JoinTrip.tsx`, `TripBalances.tsx`, `SettlementHistory.tsx` (all under `components/`) | change | opened | their pages under `app/` | Controls by ownership |
| `app/api/trips/[id]/route.ts`, `regenerate/route.ts`, `participants/route.ts`, `participants/[participantId]/route.ts`, `expenses/route.ts`, `expenses/[expenseId]/route.ts`, `settlements/route.ts`, `settlements/[settlementId]/undo/route.ts` (all under `app/api/trips/[id]/`) | change | opened | client calls; API calls in e2e | Spec §3 Routes |
| `e2e/hand-over-a-trip.spec.ts` | add | `git ls-files e2e`: free | none | This slice's tests |
| `e2e/support/sharedTrips.ts` | change | opened | many specs import it | Hand-over helper |
| `e2e/keep-trip-access.spec.ts`, `keep-trip-details-current.spec.ts`, `undo-a-settlement.spec.ts`, `shared-money-acceptance.spec.ts`, `shared-money-design.spec.ts`, `safety-batch-design.spec.ts` | change | opened the asserting lines | — | They assert creator-only replies and sentences, or guard names and migration folders |
| `features/OVERVIEW.md`, `REFERENCE.md` | change | grep "creator" | none | Creator-only rules now the owner's |
| `lib/tripApi.ts`, `lib/tripLock.ts`, `lib/requestBody.ts`, `lib/expenseDraft.ts`, `lib/trip.ts`, `components/Dialog.tsx`, `components/SharedExpenseDetail.tsx`, `app/api/join/**` | read-only | opened | — | `summaryOf` (`lib/trip.ts:94`) drops `ownerId` before storing |
| `e2e/019-manage-trip-participants.spec.ts`, `e2e/016-generate-shareable-trip-link.spec.ts`, `e2e/show-members-by-name.spec.ts`, `e2e/safety-batch-acceptance.spec.ts`, `e2e/safety-batch-thermos-b1.spec.ts` | read-only | opened the relevant tests | — | Must keep passing unchanged |
| `package.json`, merged folders under `prisma/migrations/`, `app/api/trips/route.ts` | don't-touch | — | — | No dependency or old-migration change |

## Safety facts

| Change | Safety fact | Level reached | Proof |
| ------ | ----------- | ------------- | ----- |
| Migration | Existing trips stay owned by their founder, and live code ignores the columns | 3 | Nullable and defaulted columns; Prisma selects named columns; `toTripSummary` picks fields (`lib/tripAccess.ts:73`) |
| `isDeparted` replaces `isDepartedShare` | For participants both answer the same | 3 | The only participant delete writes `FormerMember` in the same transaction (`participants/[participantId]/route.ts:108-111`); snapshots were backfilled (`20260918160954…/migration.sql`); the FK is `SetNull` |
| `isCurrent(null)` can be false | No caller may still assume the creator is always current | 2, unproven | `keepDeparted` and `checkSplitChange` assume it (`lib/expenseRecord.ts`, `lib/sharedExpenses.ts:118`); both are in Step 2; E2E-10 |
| Forgetting a creator access | Only a confirmed exit reaches it, never `not-a-member` for a creator | 2 | `stateAfterRefusal` (`hooks/useSharedTrip.ts:28`); `forgetAfterExit` has no other caller (grep) |
| Every creator-only check | All are `requireTripCreator` or `viewer.role` | 3 | grep: three route files (trip, regenerate, the role check of the participant DELETE); `SharedTripView`, `SharedTripEdit`, `ManageParticipants`, `TripScreenRows`, `maySettle` |
| `ownerId` never stored | Devices store `summaryOf` only | 2 | `lib/membership.ts:90`, `lib/join.ts` |

**Risks**

- A removal or rename reply rebuilds the list without `ownerId` (`components/ManageParticipants.tsx:116-134`): likely, would show the founder as owner. Spec §3 Participants screen.
- `founderLeft` turns the founder's shares into fixed (departed) ones, so their rounding follows the departed rule (`lib/balances.ts` `convertExpense`): the same as for any member who leaves; E2E-08 compares lines.
- During the deploy, an instance still running old code ignores `ownerId` and `founderLeft`: seconds, accepted.
- A device keeps an outdated stored share token after a hand-back; the Settings card shows the fetched one, and the stored one only until that read answers or when it fails: spec D11.
- The trip page now reads the invite from the server; an older test that fakes a trip reply for a missing trip would see it: run by Step 4's Verify.

**Cleared**

- Older specs counting earlier tests use "at least" (`shared-money-acceptance.spec.ts:1117`); no test is removed.
- Adding the "Owner" mark as its own element leaves exact "Trip creator" matches true (`show-members-by-name.spec.ts:869`).
- `show-members-by-name` E2E-07 keeps "Participant not found." for the founder record's own id.

**Before merge**

- Money reads the same across a hand-over (E2E-03); a departed founder's expense edits and saves (E2E-10); a creator refused without `creator-left` keeps the access (existing `keep-trip-access` tests).
