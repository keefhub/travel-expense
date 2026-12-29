# Stop shared trips losing people's access and showing wrong money: decomposition

- **Intent:** `docs/requirements/safety-batch-intent.md`
- **Date:** 2026-12-29

## Restatement

Fix the existing app so that nobody loses their place in a trip by accident, no amount is shown under the wrong
currency, nothing is recorded twice, and an action that affects friends says so first.

## Impact analysis

### Touched modules

| Path | read / write | Why |
| --- | --- | --- |
| `package.json`, `package-lock.json` | write | `next` and `eslint-config-next` 16.3.3 to 16.5.3, exact |
| `prisma.config.ts` | write | `env("DATABASE_URL")` is required while `postinstall` runs `prisma generate`, so a fresh install has no default |
| `lib/join.ts`, `components/SharedTripView.tsx` | write | Every non-2xx reply is read as "not found" and the stored membership is pruned |
| `app/api/join/[token]/route.ts`, `app/api/trips/[id]/**` | read / write | Membership can only be checked through the share token today; settlement and split writes take no lock |
| `components/JoinTrip.tsx` | write | No check for the creator opening their own link |
| `lib/trip.ts`, `lib/sharedTrip.ts`, `app/trip/new/page.tsx`, `components/NewTripConfirm.tsx` | write | The delete is fired without waiting and the creator token is cleared whatever the result |
| `app/settings/page.tsx`, `components/ResetAppDataConfirm.tsx`, `lib/storage.ts` | write | Reset removes the creator and participant tokens without asking the server |
| `components/ShareTripLink.tsx` | write | No notice before the first share |
| `components/TripBalances.tsx`, `components/ConfirmSettleBalance.tsx`, `lib/balances.ts` | write | A repeated payment cannot be recognised |
| `components/SharedExpenseDetail.tsx`, `app/api/trips/[id]/expenses/[expenseId]/route.ts` | write | A departed person's share is filtered out and rejected on save; concurrent saves are not serialised |
| `components/TripEditForm.tsx`, `lib/trip.ts` | write | A new country keeps the old rates and budget |
| `components/ExpenseForm.tsx`, `components/SharedExpenseForm.tsx`, `lib/expenses.ts`, `app/api/trips/[id]/expenses/route.ts` | write | UTC default date, no amount limit, no second-tap guard on the solo form |
| `prisma/schema.prisma`, `prisma/migrations/` | write | Additive retry key for payments |
| `e2e/`, `REFERENCE.md` | write | Proof of each fix; keep the map true |

### New surface

- One additive migration for the payment retry key.
- A way for a member's device to confirm its membership by trip and participant token, independent of the share link.
- New confirmations: currency-changing country edit, first share, and the shared-trip wording on New trip and Reset.
- No new storage key, screen, dependency, environment variable or service is required.
- Persisted today: local storage keys `trip`, `expenses`, `categories`, `exchange-rates`, `shared-trip-link`,
  `joined-trips`; Postgres `Trip`, `Participant`, `Expense`, `ExpenseShare`, `ExchangeRate`, `Settlement`.

### Migration risk

The new database change must be additive and safe for the code already live; existing `Settlement` rows have no retry
key. No local storage shape has to change: a joined trip already holds `tripId` and `participantToken`. A membership
already pruned from a device by the current fault cannot be recovered.

### What already covers part of this

- The shared expense form already ignores a second tap; the solo form does not.
- Participants, balances and settle calls already refuse a removed participant token with 403.
- A missing rate already marks converted totals incomplete, so cleared rates show as "needs a rate".
- A split's sum is already checked against the expense amount on the server.
- CI already exists.

## Slices

| Slug | Title | User goal | Intent lines served | Scenarios (est.) | Depends on | Needs (intent §4) |
| --- | --- | --- | --- | --- | --- | --- |
| `patched-framework-fresh-install` | Patched Next.js and a clean fresh install | The app runs on a patched release, and a fresh copy installs with no database address | §2.2; §5 existing tests pass; §6 "builds and runs on 16.5.3", "installing on a fresh copy" | 2 | none | Next.js and lint config upgrade (approved) |
| `keep-trip-access` | Members keep their place in a trip | A member stays in through errors and new links, is told when really removed, and a creator is never added to their own trip | §1; §2.4 membership and forgetting access; §5 access never discarded, non-members cannot read or change, saved data loads; §6 server error, new link, removed or deleted, own link | 6 | `patched-framework-fresh-install` | none |
| `warn-before-affecting-friends` | Say what happens to friends before doing it | A creator knows the effect of sharing, New trip and Reset before confirming, and keeps access if a delete fails | §2.4 creator access, sharing notice; §5 never deleted or abandoned untold; §6 "New trip" and "Reset", delete fails, before first share | 7 | `keep-trip-access` | none |
| `record-shared-money-once` | Payments and splits recorded once and complete | Friends see one payment and one complete split however often or simultaneously it is sent | §2.4 recorded once, departed share; §5 payment twice, shares add up, departed share unchanged; §6 simultaneous payments, lost reply, simultaneous splits, departed person | 6 | `patched-framework-fresh-install` | One additive migration (approved) |
| `safe-country-change` | A new currency never reuses old money | A solo traveller changing country never sees an old rate or budget under the new currency | §2.4 country change; §5 never shown under another currency; §6 confirmation, cancel | 4 | `patched-framework-fresh-install` | none |
| `reliable-expense-entry` | Expense entry that records what was meant | A new expense starts on the local date, refuses an absurd amount and saves once | §2.4 local date, upper limit; §2.3 tapping twice; §6 07:00 Singapore, above the limit, double tap | 5 | `patched-framework-fresh-install` | none |

## Run order

Dependency order, earliest first. Status is one of `pending`, `written`, `BLOCKED: <what it needs>`.

| # | Slug | Why here | Status |
| --- | --- | --- | --- |
| 1 | `patched-framework-fresh-install` | Every later slice is built and tested on the patched release | written |
| 2 | `keep-trip-access` | Settles what counts as a confirmed removal or deletion, which the next slice relies on | written |
| 3 | `warn-before-affecting-friends` | Its delete path ends in members being told, which slice 2 provides | written |
| 4 | `record-shared-money-once` | Carries the only migration; its routes reuse slice 2's membership rule | written |
| 5 | `safe-country-change` | Solo only, independent of the shared-trip slices | written |
| 6 | `reliable-expense-entry` | Small independent fixes to the two expense forms and one route | written |

## Coverage of the intent

| Intent line (§5 constraint or §6 definition of done) | Slice(s) |
| --- | --- |
| §5 Access never discarded after error, timeout, lost connection or new link | `keep-trip-access`, `warn-before-affecting-friends` |
| §5 Amount, rate or budget never shown under another currency | `safe-country-change` |
| §5 Same payment twice never records more than outstanding | `record-shared-money-once` |
| §5 Shares add up after any split change | `record-shared-money-once` |
| §5 Departed person's share never changed or removed | `record-shared-money-once` |
| §5 Never deleted or abandoned without the creator being told | `warn-before-affecting-friends` |
| §5 Non-members cannot read or change a trip | `keep-trip-access`, `record-shared-money-once` |
| §5 Saved trips, expenses and memberships still load | all slices |
| §5 Every existing end-to-end test passes | all slices |
| §6 Server error shows retry, trip stays, opens on recovery | `keep-trip-access` |
| §6 Member opens after new link; old link admits nobody new | `keep-trip-access` |
| §6 Removed or deleted member is told; trip leaves list | `keep-trip-access` |
| §6 Currency change confirms, clears rates and budget | `safe-country-change` |
| §6 Cancel changes nothing | `safe-country-change` |
| §6 Simultaneous payments leave one | `record-shared-money-once` |
| §6 Payment resent after lost reply recorded once | `record-shared-money-once` |
| §6 Simultaneous split changes leave one complete split | `record-shared-money-once` |
| §6 Departed person's share kept on edit | `record-shared-money-once` |
| §6 "New trip" and "Reset" tell the creator first | `warn-before-affecting-friends` |
| §6 Failed delete is told; access kept | `warn-before-affecting-friends` |
| §6 Creator's own link lands on their trip | `keep-trip-access` |
| §6 Local date at 07:00 in Singapore | `reliable-expense-entry` |
| §6 Amount limit on both forms and server | `reliable-expense-entry` |
| §6 Double tap records one solo expense | `reliable-expense-entry` |
| §6 Notice before first share, can cancel | `warn-before-affecting-friends` |
| §6 Builds and runs on Next.js 16.5.3 | `patched-framework-fresh-install` |
| §6 Fresh install without a database address | `patched-framework-fresh-install` |

## Decisions

1. [auto: orchestrator] What New trip and Reset do to a shared trip. New trip says friends will lose it, deletes it, and
   clears anything only after the server confirms (or says it is already gone); otherwise nothing changes and the creator
   is told. Reset never deletes a shared trip: it clears the private data on the device (expenses, exchange rates, custom
   categories) and keeps the shared trip and the creator's access to it, and its warning says so. Why: Reset deleting
   friends' records was never approved, and it would be worse than today; New trip follows `features/OVERVIEW.md` §2.
   A creator with no shared trip sees Reset work as today.
2. [auto] Reset and joined trips: Reset keeps this device's joined memberships and its warning says so. Why: CLAUDE.md
   invariant 1 forbids discarding a participant token the server has not confirmed gone.
3. [human: intent §2.4] Membership: keyed on trip and participant token, not on the current share link.
4. [auto] A failed membership check (server error, timeout, offline): show a retry and keep the entry. Only a
   confirmed "trip gone" or "not a member" reply removes it. Why: intent §2.4.
5. [auto] Creator opening their own current link: go to their own trip without joining. Why: intent §6.
6. [auto] Sharing notice: shown before every first share, with or without recorded expenses. Why: one behaviour.
7. [auto] Recording once: lock the trip row in one transaction; payments also carry a retry key, split changes need
   none because resending a replacement is harmless. Why: intent §4 and §8.
8. [auto] Departed person on a split edit: their share stays at its stored amount and only the rest is divided among
   current members; a departed payer is handled as today. Why: intent §5.
9. [auto] Currency-changing country edit: confirm, clear all rates, empty the budget for optional re-entry; expenses
   keep their own currency. Why: intent §2.4; budget is optional.
10. [auto] Amount limit: 999,999,999 in any currency, on expense amounts. Why: intent §8.
11. [auto] Slice count: intent §8's four groups become six by splitting access from warnings, and currency change from
    expense entry. Why: each then passes the sizing tests and stays within six.

## Human-only

- Apply the new database migration to production (`npx prisma migrate deploy`) before merging, if this work adds one.
- Merge the pull request.
- Require the `CI passed` check for `master` in the repository rules.

## Rejected splits

- One slice per amendment item (13): over the six-slice limit, and several items share one path.
- A "shared foundations" slice (membership check, API client) first: layer-only and a later step of the approved order.
- A single "shared-trip safety" slice: too large to review or act out as one.
- Migration as its own slice: nobody could act it out.

## Open findings

- Amendment decision 9 ("New trip never deletes a shared trip") is not met yet: New trip still deletes it, after a clear
  warning and a confirmed delete. Keeping it needs the multi-trip storage that comes with feature 023. The owner should
  confirm this at review.
- Intent §5 existing tests: the first-share notice (016 onward, wherever "Invite friends" is clicked), members kept
  after a new link (016 to 018) and the awaited delete on New trip (016) change behaviour that existing specs may assert.
- Intent §3 (later edits are not sent to a shared trip): after a creator changes a shared trip's country, friends still
  see the old country and currency. Nothing is relabelled, so this is left as is.
- Intent §4: that 16.5.3 installs cleanly was not checked at this stage; slice 1 proves it.
