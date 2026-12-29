# Payments And Splits Recorded Once And Complete — Impact

> Spec: [spec.md](spec.md). Date: 2026-12-29.

## Files

| Path | Class | Verified | Callers affected | Why |
| ---- | ----- | -------- | ---------------- | --- |
| `prisma/migrations/20261229000000_add_settlement_retry_key/migration.sql` | add | `ls prisma/migrations`: seven folders, this one free | the deployed database | retry key column and index |
| `prisma/schema.prisma` | change | opened | generated client | `Settlement.retryKey` |
| `lib/tripLock.ts` | add | not in the tree (opened `lib/` modules; named new in the design) | the three write routes | one lock |
| `lib/tripLedger.ts` | add | as above | settlements and balances routes | one loader, one departed test |
| `lib/paymentRetry.ts` | add | as above | `TripBalances` | retry keys |
| `lib/tripErrors.ts` | change | opened | `tripApi`, `tripAccess`, `useSharedTrip`, `TripLoadState`, `JoinTrip`, the join route (additive union) | two codes |
| `lib/balances.ts` | change | opened; grep of `getTripBalances` | the two routes, `TripBalances`, `ConfirmSettleBalance` | rounding, `decidePayment`, `retryKey` input |
| `lib/sharedExpenses.ts` | change | opened | `SharedExpenseForm`, `SharedExpenseDetail`, `AttributionFields`, `TripBalances`, `lib/balances`, `lib/membership`, routes using `TRIP_CREATOR_ID` | split rules |
| `app/api/trips/[id]/settlements/route.ts` | change | opened | `settleBalance`; `keep-trip-access` spec calls it | lock, key, refusal |
| `app/api/trips/[id]/balances/route.ts` | change | opened | `fetchTripBalances` | shared loader |
| `app/api/trips/[id]/expenses/[expenseId]/route.ts` | change | opened | `updateSharedExpenseAttribution`, `getSharedExpense` | lock, departed shares |
| `app/api/trips/[id]/participants/[participantId]/route.ts` | change | opened | `ManageParticipants` | lock |
| `components/TripBalances.tsx` | change | opened | `/trips/[token]/balances` | retry, refusal, guard |
| `components/ConfirmSettleBalance.tsx` | change | opened; only `TripBalances` imports it | — | `pending` |
| `components/SharedExpenseDetail.tsx` | change | opened | `/trips/[token]/expenses/[expenseId]` | fixed shares, refusal, guard |
| `components/AttributionFields.tsx` | change | opened; grep | `SharedExpenseForm` (passes no new prop) | fixed rows |
| `REFERENCE.md` | change | grep | — | file map and facts |
| `e2e/record-shared-money-once.spec.ts` | add | `ls e2e`: free | — | the rows |
| `lib/tripAccess.ts`, `hooks/useSharedTrip.ts`, `hooks/useSubmitOnce.ts`, `lib/tripApi.ts` | read-only | opened | — | reused as they are |
| `components/SharedExpenseForm.tsx`, `app/api/trips/[id]/expenses/route.ts` | don't-touch | grep / opened | — | recording a new expense is out of scope |
| `e2e/020-…`, `e2e/021-…`, `e2e/022-…`, `e2e/keep-trip-access.spec.ts` | read-only | opened or grepped | — | must keep passing |

Older tests under the tightened rules: grep of `e2e/` for settlement and split writes finds `020` (split saves, one on an
expense with a departed payer, around line 713), `022` (settles; its too-large case is the dialog's own check) and
`keep-trip-access` (route replies and one split save by a removed member). None needs a data change. Walked for `020`
line 713: Alex's share becomes fixed, Blair stays ticked, the payer check still fires first, and the later even split
gives Blair the remainder.

## Safety facts

| Change | Safety fact | Level reached (1–5) | Proof |
| ------ | ----------- | ------------------- | ----- |
| Trip lock | A second transaction waits at `FOR UPDATE` and its later statements see what the first committed (Postgres default Read Committed) | 1, **unproven** | to be shown by E2E-01 and E2E-16; Step 1 Stop-if |
| Interactive transactions on the Neon driver | The WebSocket adapter supports them, and the app already uses one | 2 | `node_modules/@prisma/adapter-neon/dist/index.js:640`; `app/api/trips/[id]/expenses/[expenseId]/route.ts` (`db.$transaction(async (tx) => …)`) |
| Departed-share definition | A removed participant's rows keep the snapshot while the foreign key goes null, including rows older than the snapshot column | 2 | `prisma/schema.prisma` (`onDelete: SetNull`); `20260918160954_add_participant_id_snapshots/migration.sql` backfills; `e2e/021` line 410 |
| Migration | A nullable column with a unique index over nulls is safe for the live code, which never writes it | 3 | Postgres treats nulls as distinct; the live insert lists no `retryKey` (settlements route) |
| New refusal codes | Neither has `leaves`, so no device forgets a trip on them | 2 | `lib/tripErrors.ts` `leavesTrip` returns the row's `leaves`; `hooks/useSharedTrip.ts` acts only on non-null |
| Rounding change | An expense with no departed share computes as before | 3 | the last share is then the last non-departed one; `lib/balances.ts` loop |

**Risks**

- The test or deployed database lacks the column: every settlement answers 500. Owner applies the migration before the
  merge (intent §7); Step 1 Stop-if.
- The split editor's state is seeded once on mount today (`components/SharedExpenseDetail.tsx`, the `initial` state), so
  after a reload it would still offer a removed member. Carried by D9, E2E-17.
- A page from before the release saving a split with a departed share: refused (D7, E2E-18).
- A removed member's payer or share id on an old editor: refused under the lock (E2E-17, E2E-18).

**Cleared**

- Deleting a trip while a write waits: the lock finds no row and `requireTripMember` answers `trip-gone`.
- Browser storage: no key or shape changes.

**Before merge:** the concurrent payment (E2E-01), lost-reply (E2E-03) and departed-share (E2E-14) rows.
