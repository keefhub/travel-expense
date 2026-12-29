# Make a shared trip the place where the group's money is recorded and corrected: decomposition

- **Intent:** `docs/requirements/shared-money-intent.md`
- **Date:** 2026-12-29

## Restatement

A traveller creates a trip that friends can join from the start, and its members can see, correct and remove every
expense, record several payers for one, and undo a settlement made by mistake.

## Impact analysis

### Touched modules

| Path | read / write | Why |
| --- | --- | --- |
| `app/page.tsx`, `components/TripSetupForm.tsx`, `lib/trip.ts`, `lib/sharedTrip.ts` | write | Setup creates a local trip today. It has to create a shared one |
| `app/trip/new/page.tsx`, `components/NewTripConfirm.tsx` | write | A new trip deletes the current one today. It has to add to the device's trips |
| `lib/storage.ts`, `lib/types.ts` | write | The device holds one creator access today (`sharedTripLink`). It has to hold several |
| `lib/membership.ts`, `lib/tripSwitcher.ts`, `components/TripSwitcher.tsx`, `components/SharedTripView.tsx` | write | Only participants have a trip page, and the switcher lists one created trip at most |
| `components/BottomNav.tsx`, `app/settings/page.tsx`, `app/expenses/new/page.tsx` | write | These assume a local trip, which a new user no longer has |
| `prisma/schema.prisma`, `prisma/migrations/` | write | Creator as a member, who changed what, several payers, undone settlements |
| `app/api/trips/`, `app/api/join/` | write | Trip details, rates, expense list, edit, delete, names, payers, undo |
| `lib/tripAccess.ts`, `lib/tripLock.ts`, `lib/tripErrors.ts`, `hooks/useSharedTrip.ts` | read / write | Existing guard, record-once lock, refusals and shared-screen loader are reused |
| `lib/sharedExpenses.ts`, `lib/balances.ts`, `lib/tripLedger.ts`, `lib/currency.ts` | write | Money is calculated in cents everywhere today |
| `components/SharedExpenseForm.tsx`, `components/SharedExpenseDetail.tsx`, `components/AttributionFields.tsx`, `components/TripBalances.tsx`, `components/ManageParticipants.tsx` | write | Editing, payers, settlement history, names |
| `README.md`, `REFERENCE.md` | write | Both still say there is no backend |
| `e2e/` | write | Tests that set up a local trip through the form, or expect a new trip to delete the old one |

### New surface

- **Persisted today:** `travel-expense:trip`, `expenses`, `categories`, `exchange-rates`, `shared-trip-link` (one
  creator access) and `joined-trips`. In Postgres: `Trip`, `Participant`, `Expense`, `ExpenseShare`, `ExchangeRate`,
  `Settlement`.
- **Device:** a place for more than one creator access. The saved single access keeps working.
- **Database, additive only:** the creator's member record, who edited or deleted an expense, who set a rate or edited
  trip details, the payers of an expense with their amounts, settlement history and undo state.
- **Endpoints:** read and edit trip details, list and delete expenses, edit all expense fields, change a member's name,
  list and undo settlements.
- **Screens:** the creator's shared trip page, trip details edit, shared exchange rates, expense list, settlement
  history.
- **Modules:** one money module for whole-unit and cent calculation, one API request parser.

### Migration risk

Existing rows are not converted and no column is changed or removed. Three points need care:

- A null payer or share id means the creator today. It keeps that meaning after the creator gets a member record.
- Expenses with one payer have no payer rows. They are read from the columns they already have.
- Creator accesses saved before this change stay readable. Their local trip, private expenses and rates stay as they are.

### What already covers part of this

Create a server trip and its link (016), join (017), switch trips (018), members (019), add a shared expense and change
its split (020), balances and a rate write endpoint (021), settle with a retry key (022). The safety batch added the trip
guard, the record-once lock and the confirmed-removal rule.

## Slices

| Slug | Title | User goal | Intent lines served | Scenarios (est.) | Depends on | Needs (intent §4) |
| --- | --- | --- | --- | --- | --- | --- |
| `start-a-shared-trip` | Create a trip as a shared trip | As a traveller, I want every new trip to be shared with its link ready, so that friends can join at once | §1; §2.4 new trip; §6 lines 1, 2; §5 saved access, existing tests | 13 (from `features/023`) | None | None |
| `show-members-by-name` | The creator and members appear by name | As a member, I want everyone, me included, to appear under the name they chose, so that I know who paid and owes | §2.4 creator name, name change; §6 line 3; §5 reads the same, non-members | 8 | `start-a-shared-trip` | Additive migration |
| `keep-trip-details-current` | Shared trip details and exchange rates | As a member, I want the trip's dates, budget and rates to be right for everyone, so that totals can be trusted | §2.4 creator-only details, currency fixed, anyone sets rates, rate warning; §6 lines 4, 5; §5 currency, non-members | 10 | `show-members-by-name` | Additive migration |
| `correct-shared-expenses` | List, edit and delete shared expenses | As a member, I want to see every expense and fix or remove a wrong one, so that the records match what was spent | §2.1; §2.4 edit and delete, ordering, whole units; §6 lines 6, 7, 8, 13; §5 sent twice, sums | 12 | `show-members-by-name` | Additive migration |
| `record-several-payers` | Record a bill paid by several people | As a member, I want to record what each person paid, so that each is credited | §2.4 several payers; §6 lines 9, 10; §5 sums, reads the same | 7 | `correct-shared-expenses` | Additive migration |
| `undo-a-settlement` | Settlement history and undo | As a person in a payment, I want to undo a settlement made by mistake, so that the balance is right again | §2.4 who settles and undoes; §6 lines 11, 12; §5 sent twice | 8 | `correct-shared-expenses` | Additive migration |

## Run order

Positions follow row 6 of the `CLAUDE.md` factory order table.

| # | Slug | Why here | Status |
| --- | --- | --- | --- |
| 1 | `start-a-shared-trip` | Every later slice acts on a shared trip the creator can open | written |
| 2 | `show-members-by-name` | "Who did it" and the two-person settlement rule need the creator as a member | written |
| 3 | `keep-trip-details-current` | Records who changed details and rates, and gives balances their missing rates | written |
| 4 | `correct-shared-expenses` | Brings the money module and the expense list the last two slices use | written |
| 5 | `record-several-payers` | Extends the record and edit forms and the money module | written |
| 6 | `undo-a-settlement` | Uses the member record and the money module | written |

## Coverage of the intent

| Intent line (§5 constraint or §6 definition of done) | Slice(s) |
| --- | --- |
| §5 Stored access never discarded without server confirmation | `start-a-shared-trip`; all others inherit it |
| §5 A saved trip access still works, including a single creator access | `start-a-shared-trip` |
| §5 Existing trips, expenses, splits, settlements and balances read the same | `show-members-by-name`, `correct-shared-expenses`, `record-several-payers`, `undo-a-settlement` |
| §5 A non-member can neither read nor change | `show-members-by-name`, `keep-trip-details-current`, `correct-shared-expenses`, `undo-a-settlement` |
| §5 Payers' amounts and shares each add up | `correct-shared-expenses`, `record-several-payers` |
| §5 A payment, edit or undo sent twice is applied once | `correct-shared-expenses`, `undo-a-settlement` |
| §5 No amount under the wrong currency | `keep-trip-details-current`, `correct-shared-expenses` |
| §5 Every existing end-to-end test passes | all |
| §6.1 Setup lands on a shared trip with a link | `start-a-shared-trip` |
| §6.2 Create another trip and switch | `start-a-shared-trip` |
| §6.3 Name change shows in members and past expenses | `show-members-by-name` |
| §6.4 Creator changes dates and budget; member cannot | `keep-trip-details-current` |
| §6.5 A rate completes balances | `keep-trip-details-current` |
| §6.6 List all expenses and open any | `correct-shared-expenses` |
| §6.7 Edit, with new values and who edited | `correct-shared-expenses` |
| §6.8 Delete after confirming | `correct-shared-expenses` |
| §6.9 Two payers credited | `record-several-payers` |
| §6.10 Wrong payer total refused | `record-several-payers` |
| §6.11 Undo a settlement, shown as undone | `undo-a-settlement` |
| §6.12 A third member cannot settle or undo | `undo-a-settlement` |
| §6.13 Yen split three ways in whole yen | `correct-shared-expenses` |

## Decisions

1. [human: intent §8] Six slices, as the owner accepted them.
2. [auto] Sizing: `start-a-shared-trip`, `keep-trip-details-current` and `correct-shared-expenses` exceed the seven-scenario guide, the middle two each hold two or three goals, and some slices add more than one column: kept as they are. Why: the owner accepted this split and a goal has at most six slices.
3. [auto] Several payers extends the single "payer" in `features/OVERVIEW.md` §2, and the creator settling for others extends its "either party" rule: the intent is followed. Why: the intent asks for both, and the build order amendment already rules the second.
4. [human: intent §2.4] A new trip adds to the device's trips and deletes nothing, including a local solo trip. The "delete and start new trip" confirmation goes, and tests of it are changed.
5. [human: intent §3] No screen deletes a shared trip after `start-a-shared-trip`. The delete endpoint stays as it is.
6. [auto] A device with a saved creator access or a local trip keeps them where they are; new creator accesses are stored beside them. Why: no saved data has to move.
7. [auto] A new user's navigation: Add Expense acts on the shared trip being viewed, and Settings opens without a local trip for theme and reset. A shared trip page offers "New trip". Why: otherwise a new user reaches dead ends and cannot create a second trip.
8. [human: intent §3] Solo screens, "Invite friends" on an old solo trip and solo records stay. No old trip is moved.
9. [auto] The creator's name is asked at setup from `show-members-by-name` on. A creator of an older trip shows as "Trip creator" until they set one. Why: the name needs the member record, and no name can be guessed.
10. [auto] "Past expenses show the new name" covers payer and share names; a person who has left keeps the name stored at the time. Why: intent §2.4.
11. [auto] The shared trip page shows the server's details. An older creator edits shared details there, and the device's local copy and private records are left alone. Why: the local edit form never reached the server.
12. [auto] Changing the destination before any expense exists, when it changes the currency, clears the shared rates and asks for the budget again. Why: intent §5 currency line and amendment decision 3.
13. [auto] A deleted expense is kept and hidden, with who deleted it; no screen restores it. Why: the app records who did it, and restore is not asked for.
14. [auto] "Who edited" is the last editor only, with no change log. Why: enough for a handful of friends.
15. [auto] Two edits of one expense: the second is refused with a plain message if the expense changed since it was opened. Why: a silent overwrite loses a record.
16. [auto] Whole units: stored amounts are never rewritten and stored expense and share amounts read as stored; balances in JPY, KRW and VND are calculated in whole units, leftover units spread one each. Why: intent §4 puts whole-unit handling in calculation.
17. [human: intent §4] Migrations are additive only.
18. [auto] The one request parser is extracted in the first slice that touches the routes, and the stale "no backend" text in `README.md` and `REFERENCE.md` is corrected there. Why: intent §8.

## Human-only

- Apply the new database migrations to production (`npx prisma migrate deploy`) before merging.
- Confirm the earlier settlement retry-key migration was applied to production.
- Merge the pull request.

## Rejected splits

- A separate "data model and member record" slice: a layer with nothing a user can act out.
- A separate money module slice: same reason. It ships inside `correct-shared-expenses`.
- Trip details and exchange rates apart, or list, edit and delete apart: passes sizing better but goes over six slices.
- Several payers inside expense editing: makes the largest slice larger, and it has its own migration and checks.
- Name changes inside `start-a-shared-trip`: that slice needs no migration and is already the widest.

## Open findings

- Intent §2.5 and §5 ("balances read the same") against §2.4 whole units: an existing yen, won or dong trip with fractional stored shares or conversions can show balances that differ by a few units once they are calculated in whole units. Decision 16 takes the calculation rule; the owner should confirm it at review. Fractional amounts already settled must not leave a balance line of zero.
