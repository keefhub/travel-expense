# Finish the shared trip and retire solo mode: decomposition

- **Intent:** `docs/requirements/retire-solo-intent.md`
- **Date:** 2026-12-30

## Restatement

Every trip becomes a shared trip with its own categories, dashboard and CSV export, can be handed to another member or
deleted and shared by share menu or QR code, and solo mode is removed.

## Impact analysis

### Touched modules

| Path | read / write | Why |
| --- | --- | --- |
| `prisma/schema.prisma`, `prisma/migrations/` | write | The owner record and trip categories, additive only |
| `lib/tripAccess.ts`, `app/api/trips/[id]/**` | write | Authority moves from "creator token" to "owner"; identity stays |
| `app/api/join/membership/[tripId]/route.ts` | write | It refuses the creator token and returns no ownership or current join address |
| `app/api/trips/[id]/participants/[participantId]/route.ts` | write | Protects `isCreator`, not the owner, from removal and leaving |
| `lib/balances.ts` (`maySettle`), settlement routes | write | The "creator may settle" authority follows the owner |
| `lib/membership.ts`, `lib/deviceTrips.ts`, `lib/storage.ts` | write | Role on a trip is no longer implied by which token is held; solo keys go |
| `lib/tripScreens.ts`, `lib/tripErrors.ts` | write | New screens and any new confirmed refusal |
| `lib/categories.ts`, `lib/export.ts`, `lib/currency.ts` | write | Solo-bound category and CSV logic moves to trip data; conversion maths is reused |
| `components/SharedTripView.tsx`, `SharedTripHome.tsx`, `ShareLinkPanel.tsx`, `ManageParticipants.tsx`, `SharedExpenseForm.tsx` | write | Owner controls, dashboard, invite, trip categories |
| `components/Dashboard.tsx`, `CategoryPieChart.tsx`, `ExpenseSummary.tsx`, `CategoryManager.tsx` | read, then write or delete | Existing dashboard and category UI to reuse |
| `app/page.tsx`, `app/settings/page.tsx`, `app/categories`, `app/expenses/**`, `app/trip/edit`, `components/BottomNav.tsx`, `lib/tripSwitcher.ts` | write or delete | Solo mode removal |
| `e2e/` | write | Tests that assert solo or creator-only behaviour are replaced |

### New surface

- **Database, additive:** who owns a trip (empty means the founder); a per-trip category table, filled for existing trips
  from custom names already on their expenses.
- **Endpoints:** hand over the trip; list, add, rename and delete categories. `DELETE /api/trips/[id]` already exists
  behind the creator check and has no screen.
- **Screens:** categories, dashboard, CSV download, hand over, delete, QR code, old solo trip download and erase.
- **Dependency:** one QR code library, exact version.
- **Persisted today on the device:** `travel-expense:trip`, `:expenses`, `:categories`, `:exchange-rates` (solo);
  `:shared-trip-link`, `:joined-trips`, `:created-trips` (accesses, kept unchanged).

### Migration risk

- Existing trips must have an owner without any data write: an empty owner means the founder.
- Custom category names on existing shared expenses must become trip categories; expense rows are not rewritten.
- The migrations reach production on merge while the earlier code is still live, so each must be safe for it.
- Old solo data stays on the device until the person confirms erasing it.

### What already covers part of this

- Delete: the route and the "trip is gone" handling on members' devices (`lib/tripErrors.ts`, `useSharedTrip`) exist.
- Share link: copy and replace exist for the creator (`ShareLinkPanel`); members see no invite.
- Dashboard and CSV: built for solo only (`Dashboard`, `CategoryPieChart`, `lib/export.ts`).
- Categories: built for solo only; the shared expense form offers this device's local list.
- Retiring solo: new trips are already shared, and a new visitor already gets the shared setup form.

## Slices

| Slug | Title | User goal | Intent lines served | Scenarios (est.) | Depends on | Needs (intent §4) |
| --- | --- | --- | --- | --- | --- | --- |
| `hand-over-a-trip` | Hand the trip to another member | As the owner, I hand the trip to a joined member, who then manages it while I stay an ordinary member | §1; §2.4 hand-over, former owner, lost access; §5 access kept, single creator access, who paid unchanged, one owner, no outsiders, sent twice; §6 line 5 | 7 | none | Additive migration |
| `delete-a-shared-trip` | Delete a trip after a warning | As the owner, I delete the trip after being told what is unsettled, and it leaves every member's device | §2.4 delete; §2.5; §5 access kept, no outsiders, sent twice, money under its currency; §6 line 6 | 5 | `hand-over-a-trip` | None |
| `keep-trip-categories` | Categories that belong to the trip | As a member, I add, rename and delete the trip's categories and everyone sees them | §2.4 categories; §5 reads the same after migration, no outsiders, sent twice; §6 lines 1, 2 | 7 | `hand-over-a-trip` | Additive migration |
| `see-trip-dashboard-and-csv` | Trip dashboard and CSV download | As a member, I see where the trip's money went and download every expense | §1; §2.4 dashboard and CSV; §5 money under its currency, no outsiders; §6 lines 3, 4 | 7 | `keep-trip-categories` | None |
| `invite-by-share-menu-or-qr` | Invite from the share menu or a QR code | As a member, I send a friend the invite from my phone's share menu or show a QR code | §2.4 invite; §5 link never sent to another company, carries only the invite link, no outsiders; §6 line 7 | 5 | `hand-over-a-trip` | QR code library (approved) |
| `retire-solo-mode` | One kind of trip, old solo data handled safely | As a traveller, I am only offered shared trips, and can download my old solo trip before choosing to erase it | §1; §2.2; §2.4 old solo trip; §5 access kept, single creator access, never erased without confirmation, tests; §6 lines 8, 9 | 7 | `keep-trip-categories`, `see-trip-dashboard-and-csv` | Removal of solo mode (approved) |

## Run order

Dependency order, earliest first. Status is one of `pending`, `written`, `BLOCKED: <what it needs>`.

| # | Slug | Why here | Status |
| --- | --- | --- | --- |
| 1 | `hand-over-a-trip` | Separates owner from founder, which every later permission check uses | written |
| 2 | `delete-a-shared-trip` | Only the owner deletes, so the owner must exist | written |
| 3 | `keep-trip-categories` | The dashboard and CSV group and list by the trip's categories | written |
| 4 | `see-trip-dashboard-and-csv` | Solo mode's dashboard and export need a shared equivalent before removal | written |
| 5 | `invite-by-share-menu-or-qr` | Needs only the owner rule for replacing the link; placed as the owner accepted | written |
| 6 | `retire-solo-mode` | Nothing a traveller had may be missing when solo goes | written |

## Coverage of the intent

| Intent line (§5 constraint or §6 definition of done) | Slice(s) |
| --- | --- |
| §5 Stored access never discarded without server confirmation or the person | `hand-over-a-trip`, `delete-a-shared-trip`, `retire-solo-mode` |
| §5 A saved access from before still works, single creator access included | `hand-over-a-trip`, `retire-solo-mode` |
| §5 Handing over never changes who paid, owes or did anything | `hand-over-a-trip` |
| §5 Exactly one owner | `hand-over-a-trip` |
| §5 A non-member can neither read nor change | Every slice that adds or changes a route: `hand-over-a-trip`, `delete-a-shared-trip`, `keep-trip-categories`, `see-trip-dashboard-and-csv` |
| §5 Existing expenses, splits, settlements, balances read the same | `hand-over-a-trip`, `keep-trip-categories` |
| §5 Old solo data never erased without confirmation | `retire-solo-mode` |
| §5 An action sent twice is applied once | `hand-over-a-trip`, `delete-a-shared-trip`, `keep-trip-categories` |
| §5 Invite link never sent to another company; carries only the invite link | `invite-by-share-menu-or-qr` |
| §5 Money only under its own or a rated currency | `delete-a-shared-trip`, `see-trip-dashboard-and-csv` |
| §5 Tests changed only where behaviour changes | All slices |
| §6 1 Member adds a category, records with it, all see it | `keep-trip-categories` |
| §6 2 Rename shows on past expenses; delete keeps the name | `keep-trip-categories` |
| §6 3 Total, budget left, by category, recent | `see-trip-dashboard-and-csv` |
| §6 4 CSV with every expense, payer and sharers | `see-trip-dashboard-and-csv` |
| §6 5 Hand over; new owner edits, former cannot | `hand-over-a-trip` |
| §6 6 Delete after warning; members told; leaves device | `delete-a-shared-trip` |
| §6 7 Share menu or QR code | `invite-by-share-menu-or-qr` |
| §6 8 Solo mode never offered | `retire-solo-mode` |
| §6 9 Old solo CSV, erase after confirming | `retire-solo-mode` |

## Decisions

1. [auto] `OVERVIEW.md` §2 still says solo trips stay local and only the creator manages a trip: the intent replaces those lines, not a contradiction. Why: the owner-approved build order amendment already directs retiring solo; each slice updates the lines it changes, and "No screen deletes a shared trip" in `docs/features/OVERVIEW.md` ends with slice 2.
2. [human: intent §8] Six slices in the accepted order, one pull request.
3. [human: intent §8] Ownership is its own record, tokens do not move, and an empty payer, share or settlement id still means the founder.
4. [auto] Every power the creator has today (edit details, remove people, replace the link, settle or undo for others, delete) follows the owner. Why: §2.4 says hand-over changes who may manage.
5. [auto] A founder who handed over may leave like any member, and their records keep their name. Why: §2.4 "stays as an ordinary member and may leave".
6. [auto] Only a current member can receive the trip; the founder counts while still a member, and the owner cannot leave or be removed until they hand over. Why: §5 exactly one owner.
7. [auto] A member holding an old join address is given the current one when sharing. Why: after the owner replaces the link, a member's stored token is dead and the invite would not work.
8. [auto] The delete warning names unsettled balances in the trip currency, and says so when a missing rate leaves them incomplete. Why: invariant 2 and the existing balances rule.
9. [human: intent §8] Custom category names already on shared expenses are kept as trip categories.
10. [auto] Default categories stay fixed and cannot be renamed or deleted. Why: `OVERVIEW.md` §3 item 1.
11. [auto] A device's local custom category list is not copied into shared trips. Why: names already used are on the expenses, and solo data is only downloaded or erased.
12. [auto] The dashboard sits on the trip's own page, with no new navigation item. Why: it is where the solo dashboard sat relative to its trip.
13. [auto] A missing rate hides the figures that need it and says why; it is never guessed. Why: §5 money rule and `OVERVIEW.md` §3 item 10.
14. [human: intent §8] CSV guards against spreadsheet formulas in typed text and shows whole units for yen, won and dong.
15. [human: intent §8] Only the join address is shared or encoded.
16. [auto] "Reset app data" goes with solo mode; erasing the old solo trip replaces it, and stored accesses are untouched. Why: reset only ever removed solo data.
17. [auto] A solo trip that was once link-shared is still an old solo trip for its local expenses: offered as CSV and erased on confirmation, its access kept. Why: §8 and §5.
18. [auto] The old solo CSV stays available until the person confirms erasing, and nothing blocks using shared trips meanwhile. Why: §5 no erase without confirmation.
19. [auto] The numbered features 024, 027, 028, 029 and 031 in the older breakdown are covered by these slices; 030 (automatic migration) is not built. Why: §3 non-goal.

## Human-only

- Merge the pull request.
- Scan the QR code with a real phone and try the share menu on a real phone.
- Check the migration workflow succeeded after merging.

## Rejected splits

- A separate "owner record and permission check" foundation slice: nobody could act it out.
- Dashboard and CSV as two slices: the intent fixes six, and both only read the same trip data.
- Removing solo mode inside each replacing slice: leaves half-removed states and risks old data before its download exists.

## Open findings

None.
