# Design: retire-solo

Status: reviewed
Intent: docs/requirements/retire-solo-intent.md
Decomposition: docs/requirements/retire-solo.md

## Shape

Eight ideas carry the goal; every slice builds on them.

1. **Identity and authority are separate.** Which token a person holds still says who they are, and "creator" keeps
   meaning the founder. Who may manage the trip is one nullable column, `Trip.ownerId`: null is the founder, anything
   else is a participant id. Handing over writes that column and nothing else, so no payer, share, settlement or "who
   did it" moves.
2. **The founder can leave.** `Trip.founderLeft` ends the founder's access while every null id keeps naming them. From
   then on "has this person left" is asked of the trip's people, for the founder too, never read from a row's columns.
3. **The server says who owns the trip, in the replies a screen already loads.** `ownerId` is left out while the
   founder owns the trip, so replies about every existing trip stay as they are. It is never stored on the device.
4. **One place gives the invite link, and it asks the server.** The token in an address or on a device may be an old one.
5. **Categories are names on expenses plus one small table.** Expenses keep the name as text. The table remembers which
   names are offered, removed or renamed. A name found on an expense and not in the table is a category of the trip.
6. **The dashboard and the CSV are worked out on the device** from the lists the server already gives. No new endpoint.
7. **A solo component that a shared screen also needs is given its data and actions as props**, so both use it until solo
   goes, and removing solo deletes only the wrapper.
8. **Old solo data has one reader and one eraser**, `lib/oldTrip.ts`. No storage key is renamed or moved.

Paths under `app/` and `prisma/` are exact. Each slice's own `e2e/<slice>.spec.ts` is not listed. A file under
`Changes:` that a slice deletes is marked in that slice's notes.

## Modules

New:

- `lib/tripOwner.ts`: who owns a trip, for server and browser. Pure. May import: `lib/sharedExpenses.ts` (for `TRIP_CREATOR_ID`), types. Must not import: `lib/storage.ts`, `lib/db.ts`, React.
- `lib/invite.ts`: the join address, reading and replacing the invite, and the share menu. May import: `lib/tripApi.ts`, `lib/membership.ts`, `lib/deviceTrips.ts`, `lib/storage.ts`, `lib/tripOwner.ts`. Must not import: `lib/db.ts`, React.
- `lib/tripCategories.ts`: the default categories, the name rules, and the client calls for a trip's categories. May import: `lib/tripApi.ts`, types. Must not import: `lib/storage.ts`, `lib/db.ts`, React.
- `lib/categoryRecord.ts`: server only; reads and writes a trip's categories. Takes the client as an argument. May import: `lib/tripCategories.ts`, `lib/expenseRecord.ts`, types of `@prisma/client`. Must not import: `lib/db.ts`, `lib/storage.ts`.
- `lib/tripDashboard.ts`: the figures of a trip's dashboard. Pure. May import: `lib/money.ts`, `lib/currency.ts`, `lib/tripCategories.ts`, types. Must not import: `lib/storage.ts`, `lib/db.ts`, React.
- `lib/download.ts`: saves a text file from the browser. Must not import: anything.
- `lib/oldTrip.ts`: the old solo trip on this device: reading, its CSV, erasing. May import: `lib/storage.ts`, `lib/export.ts`, types. Must not import: `lib/tripApi.ts`, `lib/deviceTrips.ts`, `lib/db.ts`, React.
- `components/ConfirmDialog.tsx`: a question asked over the screen: `Dialog` for the window and title, `ConfirmBody` for the rest. Draws no button, error or text box itself. May import: `components/Dialog.tsx`, `components/ConfirmPanel.tsx`. Must not import: anything under `lib/`.
- `components/InvitePanel.tsx`: the invite on the trip page. Must not import: `lib/storage.ts`.
- `components/QrCode.tsx`: a text drawn as a QR code; the only user of the QR library. Must not import: anything under `lib/`.
- `components/DeleteTrip.tsx`: "Delete trip" and its warning. Must not import: `lib/storage.ts`.
- `hooks/useCategoryActions.ts`: adding, renaming and deleting a trip's category from a screen. May import: `lib/tripCategories.ts`, `lib/paymentRetry.ts`, `lib/tripErrors.ts`, types. Must not import: `lib/storage.ts`.
- `components/TripCategories.tsx`: loads a trip's categories and shows `CategoryManager`. Must not import: `lib/storage.ts`.
- `components/DashboardSections.tsx`: the total, budget, category and recent-expense sections. Takes prepared text. Must not import: `lib/storage.ts`.
- `components/TripDashboard.tsx`: the sections for a shared trip. Must not import: `lib/storage.ts`.
- `components/ExportExpenses.tsx`: "Export expenses" of a shared trip. Must not import: `lib/storage.ts`.
- `components/OldTripCard.tsx`: the offer to download and erase the old solo trip. Must not import: `lib/storage.ts`.
- `components/TripEntryList.tsx`: the device's trips as links. Must not import: `lib/storage.ts`.

Existing, with the role they keep:

- `lib/tripAccess.ts`: the only code that decides who a caller is and whether they own the trip.
- `lib/tripPeople.ts`: the only code that says who is on a trip, who has left and what each is called.
- `lib/deviceTrips.ts` and `lib/membership.ts`: the only code that forgets an access.
- `lib/storage.ts`: the only reader and writer of saved app data. No key is added, removed or renamed.
- `lib/expenseRecord.ts`: the only reads and writes of expenses, the category names on them included.
- `components/ConfirmPanel.tsx`: the only code that draws the inside of a confirmation. It exports that part as `ConfirmBody` and keeps `ConfirmPanel`, the panel that stands in a screen, as a heading over it.
- `hooks/useSharedTrip.ts` with `components/TripLoadState.tsx`: every new screen loads through them, with one failure state, "Retry" without a reload, and overtaken reads ignored. A panel or dialog that loads by itself uses `useNewestRead` of the same file and shows its own sentence with "Try again".

## Shared helpers

Ownership and people:

- `ownerIdOf(trip)` and `isOwner(viewerId, trip)` in `lib/tripOwner.ts`: the owner's actor id, from any object with an optional or null `ownerId`, and whether a viewer's `optionId` is it. Every screen decides an owner's control by the second, never by `viewer.role`. Used by: `hand-over-a-trip`, `delete-a-shared-trip`, `keep-trip-categories`, `invite-by-share-menu-or-qr`.
- `requireTripOwner(client, request, tripId)` in `lib/tripAccess.ts`: replaces `requireTripCreator`; anyone else on the trip is refused `owner-only`. Used by: `hand-over-a-trip`, `delete-a-shared-trip`.
- `loadTripPeople(client, trip)` in `lib/tripPeople.ts`: now takes the trip row, not its id. `isCurrent(null)` is false once the founder has left, `isFormer(null)` is then true, and `isDeparted(id)` is the opposite of `isCurrent`. It replaces `isDepartedShare`. Used by: `hand-over-a-trip`, `delete-a-shared-trip`.
- `maySettle(actor, line, ownerId)` in `lib/balances.ts`: either person of the line, or the owner. The routes and the screen use it. Used by: `hand-over-a-trip`.
- `forgetCreatorAccess(tripId)` in `lib/deviceTrips.ts`: replaces `forgetCreatedTrip` and also removes the old single link when it is that trip's. Called only from `lib/membership.ts`. Used by: `hand-over-a-trip`, `delete-a-shared-trip`.

Invite:

- `buildShareUrl(shareToken)`, `fetchInvite(viewer)` and `replaceInvite(viewer)` in `lib/invite.ts`: the join address, the current token from the server, and a new one. The first and the last move from `lib/sharedTrip.ts`. Used by: `hand-over-a-trip`, `invite-by-share-menu-or-qr`.
- `ShareLinkPanel` in `components/ShareLinkPanel.tsx`: stays the one display of a link with "Copy link" and "Generate new link"; it is given what to do for each, and no second action when the viewer is not the owner. Used by: `hand-over-a-trip`, `invite-by-share-menu-or-qr`.

Confirming, retrying, balances:

- `ConfirmBody` in `components/ConfirmPanel.tsx`: the text box with its tone, the error notice, the confirm button with "Working..." and "Cancel", taken out of `ConfirmPanel` as it stands. Its props are `children`, `confirmLabel`, `tone`, `pending`, `confirmDisabled`, `error`, `onConfirm` and `onCancel`. With no `children` there is no text box. `confirmDisabled` is optional and closes the confirm button only. "Cancel" always carries `data-initial-focus`, which only `Dialog` reads, so nothing changes for a panel. `ConfirmPanel` and `ConfirmDialog` are its only users, and the present callers of `ConfirmPanel` do not change. Used by: `hand-over-a-trip`, `delete-a-shared-trip`.
- `ConfirmDialog` in `components/ConfirmDialog.tsx`: `Dialog` with `title`, around `ConfirmBody` with the props above. Focus starts on "Cancel". It replaces `ConfirmParticipantAction`; "Remove" and "Leave" pass no `children`, as they show no text today. Used by: `hand-over-a-trip`, `delete-a-shared-trip`, `keep-trip-categories`, `retire-solo-mode`.
- `createRetryKeys()` in `lib/paymentRetry.ts`: `{ keyFor(id), clear() }`, taken out of `createPaymentRetry`, which becomes a wrapper over it. Used by: `keep-trip-categories`.
- `balanceText(line, currency)` and `incompleteBalancesMessage(currencies)` in `lib/balances.ts`: "Ben owes Ana SGD 30.00" and the "Balances are incomplete" sentence, for the balances screen and the delete warning. Used by: `delete-a-shared-trip`.
- `getUnsettledTotals(expenses, tripCurrency, rates, settlements)` in `lib/balances.ts`: what is owed, one group of lines per currency, by calling `getTripBalances` for each group. Used by: `delete-a-shared-trip`.

Categories:

- `categoryKey(name)`, `DEFAULT_CATEGORIES`, `isDefaultCategoryName(name)`, `categoryNameProblem(name)` and `MAX_CATEGORY_LENGTH` in `lib/tripCategories.ts`: trimmed and lower case, the six defaults, and the sentence for a blank or too long name. The defaults move from `lib/categories.ts`, which imports them until it is deleted. Used by: `keep-trip-categories`, `see-trip-dashboard-and-csv`.
- `fetchTripCategories(viewer)` in `lib/tripCategories.ts`: the defaults, then the trip's own, as `Category[]`. With it `addTripCategory`, `renameTripCategory` and `deleteTripCategory`, which all answer the new list. Used by: `keep-trip-categories`, `see-trip-dashboard-and-csv`.
- `useCategoryActions({ viewer, setCategories, reload, reportFailure })` in `hooks/useCategoryActions.ts`: `add(name)`, `rename(from, to)` and `remove(name)`. It holds the retry keys, calls the client functions, hands the new list to `setCategories`, passes a failure to `reportFailure` first, and calls `reload` after `category-changed`. Each answers a `SaveOutcome`. Recording, editing and the "Categories" screen all use it, so none of them handles a failed category change itself. Used by: `keep-trip-categories`.
- `SaveOutcome` in `lib/types.ts`: `{ saved: true }`, or `{ saved: false, message }` where a null message means the screen has dealt with it. Moved from `components/SharedExpenseEditor.tsx`. Used by: `keep-trip-categories`.
- `categoryGroupNames(names, categories)` in `lib/tripCategories.ts`: from every category name on the expenses and the offered list, the name each is totalled under. Names are matched by `categoryKey`. An offered category gives its listed spelling; names that are not offered, such as a deleted category's, still form one entry per key, under the first spelling given. Used by: `see-trip-dashboard-and-csv`.
- `CategoryManager` in `components/CategoryManager.tsx` and `AddCategoryModal` in `components/AddCategoryModal.tsx`: extended in place to take the list and the actions as props; an action answers a `SaveOutcome`, at once or as a promise. The solo pages pass today's storage functions with today's sentences. Used by: `keep-trip-categories`.

Money, CSV, solo data:

- `toUnits(amount, currency)` and `fromUnits(units, currency)` in `lib/money.ts`: an amount in the smallest unit its currency shows, rounded, and back. Used by: `see-trip-dashboard-and-csv`.
- `tripFigures(trip, expenses, rates, categories)` in `lib/tripDashboard.ts`: total, amount left, totals by category, amounts by currency and the currencies without a rate. Used by: `see-trip-dashboard-and-csv`.
- `csvOf(header, rows)`, `expenseCells(expense)`, `sharedExpensesCsv(expenses)` and `formatExpensesAsCsv(expenses)` in `lib/export.ts`: the first is the only code that quotes and guards a cell; the second gives the seven columns both files start with; the last stays the solo file. Used by: `see-trip-dashboard-and-csv`, `retire-solo-mode`.
- `downloadCsv(filename, text)` in `lib/download.ts`: moved from the Settings page. Used by: `see-trip-dashboard-and-csv`, `retire-solo-mode`.
- `DashboardSections` in `components/DashboardSections.tsx`: `TotalSection`, `BudgetSection`, `CategorySection` and `RecentExpenses` with "Show more" and "Show less", taken out of `Dashboard`, which keeps its present texts through them. Used by: `see-trip-dashboard-and-csv`.
- `readOldTrip()`, `oldTripCsv(expenses)` and `eraseOldTrip()` in `lib/oldTrip.ts`. Used by: `retire-solo-mode`.
- `TripEntryList` in `components/TripEntryList.tsx`: the rows now inside `TripSwitcher`, for the switcher and the home page. Used by: `retire-solo-mode`.

Tests:

- The helpers of `e2e/support/sharedTrips.ts` and `localDatabase()` of `e2e/support/database.ts`. A helper that a second spec needs, such as handing a trip over, goes there. Used by: `hand-over-a-trip`, `delete-a-shared-trip`, `keep-trip-categories`, `see-trip-dashboard-and-csv`, `invite-by-share-menu-or-qr`, `retire-solo-mode`.

## Extension points

New:

- Trip owner: `lib/tripOwner.ts` with `requireTripOwner` in `lib/tripAccess.ts`. A slice extends it by guarding an owner's route with the second and showing its control where `isOwner` is true. Used by: `hand-over-a-trip`, `delete-a-shared-trip`, `invite-by-share-menu-or-qr`.
- Confirmation dialog: `components/ConfirmDialog.tsx`. A slice extends it by passing its title, text, label and action. Used by: `hand-over-a-trip`, `delete-a-shared-trip`, `keep-trip-categories`, `retire-solo-mode`.
- Invite: `lib/invite.ts` with `components/InvitePanel.tsx`. A slice extends it by adding an action that is handed the freshly checked address. Used by: `hand-over-a-trip`, `invite-by-share-menu-or-qr`.
- Trip categories: `lib/tripCategories.ts` with `lib/categoryRecord.ts`. A slice extends it by matching names with `categoryKey` and listing with `fetchTripCategories`. Used by: `keep-trip-categories`, `see-trip-dashboard-and-csv`.
- Retry keys: `createRetryKeys` in `lib/paymentRetry.ts`. A slice extends it by taking a key per thing being created, sending it with the request and storing it in the row. Used by: `keep-trip-categories`.
- CSV files: `lib/export.ts` with `lib/download.ts`. A slice extends it by building its rows and passing them to `csvOf`. Used by: `see-trip-dashboard-and-csv`, `retire-solo-mode`.

Existing, reused:

- Trip refusals: `lib/tripErrors.ts`. A slice extends it by adding a code to `TripErrorCode` with its row. `hand-over-a-trip` adds `owner-only` (403), `owner-stays` (409), `new-owner-left` (409) and `creator-left` (403, the only new one that says the person is out). `keep-trip-categories` adds `category-exists`, `category-in-use`, `category-changed` and `expense-category-changed` (all 409). Used by: `hand-over-a-trip`, `keep-trip-categories`.
- Trip screens: `lib/tripScreens.ts`. A slice extends it by adding to the `TripScreen` union and its row; a missing row does not compile. The label keys become `owner` and `member`. Used by: `hand-over-a-trip`, `keep-trip-categories`.
- Shared-trip screen: `hooks/useSharedTrip.ts` with `components/TripLoadState.tsx`. A slice extends it by passing a stable `load`. Used by: `hand-over-a-trip`, `delete-a-shared-trip`, `keep-trip-categories`, `see-trip-dashboard-and-csv`, `invite-by-share-menu-or-qr`.
- Trip route guard: `lib/tripAccess.ts`. A route calls `requireTripMember` or `requireTripOwner` before anything else. Used by: `hand-over-a-trip`, `delete-a-shared-trip`, `keep-trip-categories`.
- Record-once write: `lib/tripLock.ts`. A route does its check and its write inside `withTripLock`. Used by: `hand-over-a-trip`, `delete-a-shared-trip`, `keep-trip-categories`.
- Expense draft: `lib/expenseDraft.ts` with `components/SharedExpenseEditor.tsx`. Used by: `keep-trip-categories`.
- Confirmation panel: `components/ConfirmPanel.tsx`. A slice extends it by passing its title, text and labels; a change to how a confirmation looks or behaves goes into `ConfirmBody`, for panel and dialog alike. Used by: `hand-over-a-trip`, `delete-a-shared-trip`.
- Request bodies: `lib/requestBody.ts`. A route calls `readBody` and the field readers. Used by: `hand-over-a-trip`, `keep-trip-categories`.
- Trip people: `lib/tripPeople.ts`. Used by: `hand-over-a-trip`, `delete-a-shared-trip`.

## Boundaries

- B1: No file under `components/` or `hooks/`, and no file under `app/` outside `app/api/`, imports `@prisma/client`, `lib/db`, `lib/tripAccess`, `lib/tripLock`, `lib/tripLedger`, `lib/tripPeople`, `lib/requestBody`, `lib/tripInput`, `lib/expenseInput`, `lib/expenseRecord` or `lib/categoryRecord`.
- B2: Every `route.ts` under `app/api/trips/[id]/` and `app/api/join/membership/` calls `requireTripMember`, `requireTripCreator` or `requireTripOwner`.
- B3: In `app/api/`, the name `creatorToken` appears only in `app/api/trips/route.ts`, and in `app/` and `lib/` the string `x-creator-token` appears only in `lib/tripAccess.ts` and `lib/tripApi.ts`.
- B4: In `app/`, `components/`, `hooks/` and `lib/`, the name `founderLeft` appears only in `lib/tripAccess.ts`, `lib/tripPeople.ts` and `app/api/trips/[id]/participants/[participantId]/route.ts`.
- B5: In `app/` and `lib/`, Prisma's `.tripCategory.` is used only in `lib/categoryRecord.ts`.
- B6: `STORAGE_KEYS` in `lib/storage.ts` holds exactly the seven keys `trip`, `expenses`, `categories`, `exchangeRates`, `sharedTripLink`, `joinedTrips` and `createdTrips`, with their present values.
- B7: In `app/`, `components/`, `hooks/` and `lib/`, the name `removeSharedTripLink` appears only in `lib/storage.ts` and `lib/deviceTrips.ts`, and the name `removeSoloData` only in `lib/storage.ts` and `lib/oldTrip.ts`.
- B8: `prisma/migrations/` holds the thirteen folders that exist today and no other folder than those listed under an `Adds:` of this design, and the SQL of those has no statement starting with `DROP`, `DELETE`, `UPDATE` or `TRUNCATE` and no `DROP COLUMN`, `DROP CONSTRAINT`, `ALTER COLUMN` or `RENAME`.
- B9: The `dependencies` of `package.json` are `@neondatabase/serverless`, `@prisma/adapter-neon`, `@prisma/client`, `next`, `react` and `react-dom`, and at most one more, `uqr`, whose version is exact with no range sign.
- B10: In `app/`, `components/`, `hooks/` and `lib/`, the package `uqr` is imported only by `components/QrCode.tsx`, and `navigator.share` and `navigator.canShare` are used only in `lib/invite.ts`.
- B11: None of `lib/tripOwner.ts`, `lib/tripCategories.ts`, `lib/categoryRecord.ts`, `lib/tripDashboard.ts`, `lib/export.ts` and `lib/download.ts`, where it exists, imports `lib/storage`, `lib/db` or `react`.
- B12: In `app/`, `components/`, `hooks/` and `lib/`, `createObjectURL(` is called only in `lib/download.ts` and `app/settings/page.tsx`.
- B13: Where `components/Dashboard.tsx` does not exist, none of `components/ExpenseForm.tsx`, `components/ExchangeRateForm.tsx`, `components/ShareTripLink.tsx`, `components/ResetAppDataConfirm.tsx`, `lib/categories.ts`, `app/categories/page.tsx`, `app/expenses/new/page.tsx`, `app/expenses/[id]/page.tsx` and `app/trip/edit/page.tsx` exists.
- B14: `PATCH` and `DELETE` in `app/api/trips/[id]/route.ts`, `POST` in `app/api/trips/[id]/regenerate/route.ts` and, where the file exists, `GET` in `app/api/trips/[id]/unsettled/route.ts` each call `requireTripCreator` or `requireTripOwner` and not `requireTripMember`; and where `lib/tripOwner.ts` exists, no file under `app/` or `lib/` contains the name `requireTripCreator`.
- B15: `components/ConfirmDialog.tsx`, where it exists, imports `components/ConfirmPanel` and `components/Dialog` and contains no `<button`, and `components/ConfirmParticipantAction.tsx` does not exist beside it.

## Slices

### hand-over-a-trip

Adds:
- `lib/tripOwner.ts`
- `lib/invite.ts`
- `components/ConfirmDialog.tsx`
- `components/InvitePanel.tsx`
- `app/api/trips/[id]/owner/route.ts`
- `app/api/trips/[id]/invite/route.ts`
- `prisma/migrations/20261231000000_add_trip_owner/migration.sql`

Changes:
- `prisma/schema.prisma`
- `lib/types.ts`
- `lib/tripAccess.ts`
- `lib/tripErrors.ts`
- `lib/tripPeople.ts`
- `lib/tripLedger.ts`
- `lib/tripScreens.ts`
- `lib/balances.ts`
- `lib/expenseRecord.ts`
- `lib/sharedExpenses.ts`
- `lib/sharedTrip.ts`
- `lib/participants.ts`
- `lib/membership.ts`
- `lib/deviceTrips.ts`
- `lib/storage.ts`
- `hooks/useSharedTrip.ts`
- `components/ConfirmPanel.tsx`
- `components/ConfirmParticipantAction.tsx`
- `components/ManageParticipants.tsx`
- `components/ShareLinkPanel.tsx`
- `components/ShareTripLink.tsx`
- `components/SharedTripView.tsx`
- `components/SharedTripHome.tsx`
- `components/SharedTripEdit.tsx`
- `components/JoinTrip.tsx`
- `components/TripBalances.tsx`
- `components/SettlementHistory.tsx`
- `app/api/trips/[id]/route.ts`
- `app/api/trips/[id]/regenerate/route.ts`
- `app/api/trips/[id]/participants/route.ts`
- `app/api/trips/[id]/participants/[participantId]/route.ts`
- `app/api/trips/[id]/expenses/route.ts`
- `app/api/trips/[id]/expenses/[expenseId]/route.ts`
- `app/api/trips/[id]/settlements/route.ts`
- `app/api/trips/[id]/settlements/[settlementId]/undo/route.ts`
- `e2e/support/sharedTrips.ts`
- `e2e/keep-trip-access.spec.ts`
- `e2e/keep-trip-details-current.spec.ts`
- `e2e/undo-a-settlement.spec.ts`
- `e2e/shared-money-acceptance.spec.ts`
- `e2e/shared-money-design.spec.ts`
- `e2e/safety-batch-design.spec.ts`
- `features/OVERVIEW.md`
- `REFERENCE.md`

Uses: `ownerIdOf`, `isOwner`, `requireTripOwner`, `loadTripPeople`, `maySettle`, `forgetCreatorAccess`, `buildShareUrl`, `fetchInvite`, `replaceInvite`, `ShareLinkPanel`, `ConfirmBody`, `ConfirmDialog`, `localDatabase`, trip owner, confirmation dialog, confirmation panel, invite, trip refusals, trip screens, shared-trip screen, trip route guard, record-once write, request bodies, trip people. Existing: `actorOf`, `toTripDetails`, `loadTrip`, `resolveViewer`, `updateCreatorAccess`, `Dialog`, `useSubmitOnce`, `useNewestRead`, `reportFailure`, `isUnconfirmed`, `partitionShares`, `checkSplitChange`.

- **Migration.** `Trip.ownerId` (nullable text, no foreign key) and `Trip.founderLeft` (boolean, default false). Nothing is filled: an existing trip is owned by its founder. There is no foreign key because a cleared one would silently make the founder owner again.
- **Replies.** `SharedTripDetails`, `TripMembers` and the balances reply gain an optional `ownerId`, left out while the founder owns the trip. `TripMembers` gains `creatorLeft: true`, left out otherwise. The change is only seen on a trip that was handed over.
- **Hand over** is `PUT /api/trips/[id]/owner` with `{ ownerId }`, a participant id or `TRIP_CREATOR_ID`, which is stored as null. Under the lock, in order: `requireTripMember`; an unreadable body is 400; that person already owns the trip answers 200, so a lost reply can be sent again; the caller is not the owner is `owner-only`; the person is not on the trip is `new-owner-left`; then the write. It answers `TripMembers`.
- **Messages.** `owner-only`: "Only the trip owner can do this." `new-owner-left`: "The people on this trip have changed. Nothing was saved." `owner-stays`: "The trip owner cannot leave. Make someone else the owner first." `creator-left` has the sentence of `not-a-member`. `not-your-settlement` now says "trip owner".
- **Guard.** A founder's token on a trip with `founderLeft` is refused `creator-left`. It is a code of its own because `not-a-member` for a creator still means a fault: an existing test keeps a creator's access when the token is merely refused. `useSharedTrip` treats only `not-a-member` for a creator as a fault.
- **Leaving and removing** stay `DELETE` on the participant, with `TRIP_CREATOR_ID` as the founder's address, as for a rename. The owner, whoever it is, is refused `owner-stays`. The founder's leaving sets `founderLeft` and keeps the record that holds their name. That record's real id still answers "Participant not found." Removing another person without being the owner is `owner-only`. All of it is under the lock, so a hand-over and a leaving cannot cross.
- **People who left, the founder included.** `isDepartedShare` is deleted. `lib/tripLedger.ts`, `lib/expenseRecord.ts` and the expense route ask `people.isDeparted` with the row's snapshot id; for a participant the answer is the same as before. The ledger therefore loads the people before it nets. `checkSplitChange` accepts a null id among departed and current people, and `keepDeparted` no longer assumes that null is never kept. `buildAttributionOptions` leaves the founder out when `creatorLeft` is set; the forms then show them as they show any person who left.
- **Forgetting.** A founder who leaves, or is told `creator-left`, loses the access from the key that holds it: `storage.ts` gains `removeSharedTripLink`, used by `forgetCreatorAccess`. A `trip-gone` still keeps the old single link in this slice.
- **Invite.** `GET /api/trips/[id]/invite` answers `{ shareToken }` to any member. `InvitePanel` loads it by itself, says when it cannot with "Try again", and shows `ShareLinkPanel`. In this slice only the owner sees it. `replaceInvite` works with either kind of access, keeps today's rules (nothing is written when the trip is no longer held or storage is broken) and writes the new token back to the entry it came from. Reading an invite never changes a device's entry, because a member's own address must keep working.
- **Screens.** `SharedTripHome` takes `isOwner` beside `memberName`. `SharedTripEdit` no longer judges by role: once loaded, anyone but the owner goes to `/`. On the participants screen the founder's row keeps its "Trip creator" mark and is absent once they left; the owner's row also says "Owner". "Make owner" stands beside "Remove". A failed hand-over keeps the dialog open; an unconfirmed one says "The hand-over could not be confirmed. Check your connection and try again." After `new-owner-left` the message stays above the list and the list reloads. Remove and leave keep their present behaviour.
- **The solo "Invite friends" card** asks once through `loadTrip` and hides "Generate new link" and the owner's rows when someone else owns the trip. With no answer it stays as today, and the server refuses.
- **Confirming.** `ConfirmBody` is taken out of `ConfirmPanel` first and `ConfirmDialog` is built on it; `ConfirmParticipantAction.tsx` is deleted.
- **Tests.** The refusal of a member's owner action now carries a code and sentence, and the settle refusal names the owner. In the two design specs, `requireTripOwner` counts as a guard, and migration folders added after that goal are left to B8 here.

### delete-a-shared-trip

Adds:
- `components/DeleteTrip.tsx`
- `app/api/trips/[id]/unsettled/route.ts`

Changes:
- `lib/types.ts`
- `lib/balances.ts`
- `lib/tripLedger.ts`
- `lib/sharedTrip.ts`
- `lib/membership.ts`
- `components/ConfirmPanel.tsx`
- `components/ConfirmDialog.tsx`
- `components/TripBalances.tsx`
- `components/ConfirmSettleBalance.tsx`
- `components/SharedTripView.tsx`
- `components/SharedTripHome.tsx`
- `app/api/trips/[id]/route.ts`
- `e2e/keep-trip-access.spec.ts`
- `e2e/start-a-shared-trip.spec.ts`
- `features/OVERVIEW.md`
- `REFERENCE.md`

Uses: `isOwner`, `requireTripOwner`, `loadTripPeople`, `forgetCreatorAccess`, `ConfirmBody`, `ConfirmDialog`, `balanceText`, `incompleteBalancesMessage`, `getUnsettledTotals`, trip owner, confirmation dialog, confirmation panel, shared-trip screen, trip route guard, record-once write, trip people. Existing: `getTripBalances`, `formatMoney`, `findExpenses`, `compareBalanceLines`, `forgetAfterExit`, `useNewestRead`, `useSubmitOnce`, `reportFailure`, `REPLY_TIMEOUT_MS`.

- **Unsettled.** `GET /api/trips/[id]/unsettled`, owner only, answers `{ missingCurrencies, totals: { currency, lines }[] }`. Expenses in the trip currency or with a usable rate are one group, netted with the settlements; each currency without a rate is its own group, netted in that currency with none. The trip currency comes first, then the others by code; a group with no line is left out. The balances reply and screen do not change.
- **One read in the ledger.** The reading and the naming of lines now inside `loadBalancesReply` become private functions of `lib/tripLedger.ts` that both replies use.
- **Delete.** The route takes the lock and `requireTripOwner`; the cascades that exist remove the rest. `deleteTrip(viewer)` in `lib/sharedTrip.ts` has a time limit, since sending it again is safe. A second delete is `trip-gone`, which the trip page already shows as no longer available.
- **Warning.** `DeleteTrip` reads the balances each time it opens. Until they are read, "Delete trip" in the dialog is disabled through `confirmDisabled`; a failed read says so with "Try again" in the dialog's text. A lost or failed delete keeps the dialog and the access. Success forgets the trip and goes to `/`. A long text box scrolls by itself inside a dialog, so both buttons stay in reach; `ConfirmDialog` asks `ConfirmBody` for this and panels stay as they are.
- **Forgetting.** From this slice a confirmed `trip-gone` also removes the old single link, through `forgetAfterExit`. The server has confirmed it, so the invariant holds.
- **Tests.** E2E-26 of `keep-trip-access` and E2E-09 of `start-a-shared-trip` asserted that the old link outlives a deleted trip; they now assert that it goes and that the other trips stay.

### keep-trip-categories

Adds:
- `lib/tripCategories.ts`
- `lib/categoryRecord.ts`
- `hooks/useCategoryActions.ts`
- `components/TripCategories.tsx`
- `app/api/trips/[id]/categories/route.ts`
- `app/trips/[token]/categories/page.tsx`
- `prisma/migrations/20261231010000_add_trip_categories/migration.sql`

Changes:
- `prisma/schema.prisma`
- `lib/types.ts`
- `lib/categories.ts`
- `lib/paymentRetry.ts`
- `lib/tripErrors.ts`
- `lib/tripScreens.ts`
- `lib/expenseRecord.ts`
- `lib/expenseDraft.ts`
- `components/CategoryManager.tsx`
- `components/AddCategoryModal.tsx`
- `components/ExpenseForm.tsx`
- `components/SharedExpenseEditor.tsx`
- `components/SharedExpenseForm.tsx`
- `components/SharedExpenseDetail.tsx`
- `app/categories/page.tsx`
- `app/api/trips/[id]/expenses/route.ts`
- `app/api/trips/[id]/expenses/[expenseId]/route.ts`
- `e2e/start-a-shared-trip.spec.ts`
- `features/OVERVIEW.md`
- `REFERENCE.md`

Uses: `categoryKey`, `DEFAULT_CATEGORIES`, `isDefaultCategoryName`, `categoryNameProblem`, `fetchTripCategories`, `CategoryManager`, `AddCategoryModal`, `ConfirmDialog`, `createRetryKeys`, `useCategoryActions`, `SaveOutcome`, `localDatabase`, trip categories, retry keys, confirmation dialog, trip refusals, trip screens, shared-trip screen, trip route guard, record-once write, expense draft, request bodies. Existing: `ExpenseFields` and its `onAddCategory`, `loadAll`, `loadTrip`, `loadParticipants`, `reloadStale`, `isStale`, `setData`, `reportFailure`, `useSubmitOnce`, `readBody`, `readText`, `sameExpenseInput`.

- **Migration.** A table `TripCategory`: `id`, `tripId` with cascade, `name`, `key`, `removed` (default false), `renamedTo` (nullable key), `addKey` (nullable), `createdAt`, unique on `tripId` and `key`. It starts empty.
- **Names already on expenses** need no filling. A name on any expense of the trip, deleted ones included, that is no default and has no row is listed as a category; spellings that differ only in capitals or outer spaces are one, under the oldest spelling. This covers trips from before the migration and expenses an earlier page still sends, by one rule in one place. The first write under the lock that touches the trip's categories or expenses stores such names as rows, so editing an expense cannot lose one. A read writes nothing.
- **Which names expenses use** comes from one new function in `lib/expenseRecord.ts`, which also does the renaming of them.
- **The route** has `GET`, `POST { name, retryKey }`, `PATCH { from, to }` and `DELETE { name }`, for any member. Categories are addressed by name, since a listed one may have no row yet. Each write runs under the lock and answers the current list.
  - Add: a row of the trip with this `addKey` means it was already applied, 200. A name in use is `category-exists`. A removed name comes back. The client keeps one key per typed name until the add is answered.
  - Rename: a removed `from` whose `renamedTo` is `to` was already applied, 200. A `from` that is not offered is `category-changed`. A `to` that is offered, the same category aside, is `category-exists`. A `to` that is removed and still on a live expense is `category-in-use`. Then the row takes the new name, the old key stays as a removed row with `renamedTo`, and every spelling on the trip's expenses is rewritten, leaving `version` and `editedBy` alone.
  - Delete: marks the row removed. Already removed and not renamed is 200; renamed is `category-changed`.
  - A default or an unusable name is 400.
- **Saving an expense.** After the check that nothing changed, a removed category is `expense-category-changed`, unless the edited expense already holds it. An unknown name is accepted and becomes a category. The name is stored as sent; matching is always by key.
- **Messages.** The four are the sentences of the story; `category-changed` is "The categories have changed. Nothing was saved."
- **Forms.** Recording and editing load the categories with `loadAll`. The editor offers "+ Add New" and mounts `AddCategoryModal` outside its form. It takes one `addCategory(name)` that answers a `SaveOutcome`, and chooses the name once that says it was saved. `SharedExpenseForm` and `SharedExpenseDetail` both pass the `add` of `useCategoryActions`, whose `setCategories` calls their `setData` with only the list replaced. After `expense-category-changed` the form stays open with what was typed, the list reloads, and a category no longer offered becomes empty by a rule in `lib/expenseDraft.ts` beside `withoutGonePeople`. While editing, the choices follow the reloaded data, and the category the expense holds stays offered.
- **Screen.** `TripCategories` shows `CategoryManager` and confirms a delete in `ConfirmDialog`. Its actions are those of `useCategoryActions`. The solo page has no confirmation, as today. After `category-changed` the message stays and the list reloads.
- **Tests.** `start-a-shared-trip` E2E-21 expects no "Categories" link on a trip's page; it now looks in the navigation only.

### see-trip-dashboard-and-csv

Adds:
- `lib/tripDashboard.ts`
- `lib/download.ts`
- `components/DashboardSections.tsx`
- `components/TripDashboard.tsx`
- `components/ExportExpenses.tsx`

Changes:
- `lib/money.ts`
- `lib/currency.ts`
- `lib/export.ts`
- `lib/tripCategories.ts`
- `components/Dashboard.tsx`
- `components/CategoryPieChart.tsx`
- `components/SharedTripView.tsx`
- `components/SharedTripHome.tsx`
- `components/JoinTrip.tsx`
- `app/settings/page.tsx`
- `e2e/017-join-a-shared-trip-via-link.spec.ts`
- `e2e/start-a-shared-trip.spec.ts`
- `features/OVERVIEW.md`
- `REFERENCE.md`

Uses: `toUnits`, `fromUnits`, `tripFigures`, `categoryGroupNames`, `fetchTripCategories`, `csvOf`, `expenseCells`, `sharedExpensesCsv`, `downloadCsv`, `DashboardSections`, trip categories, CSV files, shared-trip screen. Existing: `loadAll`, `loadTrip`, `listSharedExpenses`, `fetchTripRates`, `getExpenseTotalsByCurrency`, `formatMoney`, `formatAmount`, `CategoryPieChart`, `RECENT_EXPENSE_LIMIT`, `EXPENSE_BATCH_SIZE`, `useSubmitOnce`, `reportFailure`.

- **Loading.** The trip page loads the trip, its expenses, rates and categories as one `loadAll`, so there is one failure state and never a zero for something not loaded.
- **Figures.** Each expense is converted with the trip's rate and rounded to the unit the trip currency shows, then added in whole units, so the categories add up to the total. An expense without a rate is left out of every converted figure, and its currency is named. The solo functions of `lib/currency.ts` keep their own rule until the last slice deletes them; `getExpenseTotalsByCurrency` serves both.
- **Sections** take text and marks, not trips: whether a figure is incomplete, whether the budget is passed, and where a row leads. The solo screen passes its present texts, and its tests stay. `CategoryPieChart` gets an optional amount text per category. The category section lists every category in text also when the chart has nothing to draw.
- **Recent** is the start of the server's list, whose order the "Expenses" screen uses. It is not sorted again.
- **Page.** `SharedTripHome` gains a `dashboard` slot between "Add expense" and the screen links. The "Budget:" line moves from the heading into the budget section, so that text appears once. The page stays one column.
- **After joining** and saving, `JoinTrip` shows `SharedTripView`, so a new member gets the same page. When the device could not save the membership it keeps the plain `SharedTripHome` with its warning.
- **CSV.** `csvOf` puts an apostrophe before a cell of typed text that starts with `=`, `+`, `-`, `@`, a tab or a line break, then quotes as today. The file starts with a byte order mark, so other scripts arrive intact. "Paid by" and "Split among" hold "Aisha SGD 60.00; Ben SGD 40.00". Amounts come from `formatAmount`. The solo file goes through the same functions from now on.
- **Export** reads the expenses again when pressed. A failure says "The expenses could not be downloaded." with what to do, and leaves the page as it is; a confirmed removal or deletion goes to `reportFailure`.

### invite-by-share-menu-or-qr

Adds:
- `components/QrCode.tsx`

Changes:
- `package.json`
- `package-lock.json`
- `lib/invite.ts`
- `components/InvitePanel.tsx`
- `components/ShareLinkPanel.tsx`
- `components/SharedTripView.tsx`
- `components/SharedTripHome.tsx`
- `e2e/shared-money-design.spec.ts`
- `e2e/start-a-shared-trip.spec.ts`
- `features/OVERVIEW.md`
- `REFERENCE.md`

Uses: `isOwner`, `buildShareUrl`, `fetchInvite`, `replaceInvite`, `ShareLinkPanel`, trip owner, invite, shared-trip screen. Existing: `useNewestRead`, `useSubmitOnce`, `reportFailure`, `UNREACHABLE_MESSAGE`.

- **Library.** `uqr`: no dependencies, its own types, and it returns the squares as data, so `QrCode` draws them itself as an SVG and no markup from a package enters the page. It is installed at the newest released version, pinned exactly.
- **Everyone sees the invite**; only the owner is given "Generate new link".
- **One check before every use.** Share, copy and show each first read the invite again, in one function of `InvitePanel`, and act on the address it gives. While that fails, the panel shows the sentence and "Try again" and no link, menu or code. A confirmed removal or deletion goes to `reportFailure`.
- **Share.** `lib/invite.ts` says whether the browser has a share menu and opens it with `{ url }` alone. It answers shared, closed or failed; closed shows nothing, failed asks to copy the link.
- **QR code.** It opens in place and closes. It is dark on white in both themes, with the quiet margin a scanner needs and a text label. The address stays readable beside it.
- **Tests.** B11 of `shared-money-design.spec.ts` allows the approved library. A member's trip page is no longer expected to have no share link.

### retire-solo-mode

Adds:
- `lib/oldTrip.ts`
- `components/OldTripCard.tsx`
- `components/TripEntryList.tsx`

Changes:
- `next.config.ts`
- `app/layout.tsx`
- `app/page.tsx`
- `app/settings/page.tsx`
- `app/categories/page.tsx`
- `app/expenses/new/page.tsx`
- `app/expenses/[id]/page.tsx`
- `app/trip/edit/page.tsx`
- `components/Dashboard.tsx`
- `components/ExpenseForm.tsx`
- `components/ExchangeRateForm.tsx`
- `components/ShareTripLink.tsx`
- `components/ResetAppDataConfirm.tsx`
- `components/BottomNav.tsx`
- `components/TripSwitcher.tsx`
- `components/JoinTrip.tsx`
- `components/TripEditForm.tsx`
- `components/SharedTripEdit.tsx`
- `components/SharedTripHome.tsx`
- `components/CategoryManager.tsx`
- `components/CategoryPieChart.tsx`
- `components/DashboardSections.tsx`
- `components/ExpenseFields.tsx`
- `components/RateEditor.tsx`
- `lib/categories.ts`
- `lib/currency.ts`
- `lib/deviceTrips.ts`
- `lib/expenses.ts`
- `lib/export.ts`
- `lib/sharedTrip.ts`
- `lib/storage.ts`
- `lib/trip.ts`
- `lib/tripSwitcher.ts`
- `lib/types.ts`
- `e2e/support/sharedTrips.ts`
- `e2e/009-dashboard-show-more.spec.ts`
- `e2e/010-categories.spec.ts`
- `e2e/016-generate-shareable-trip-link.spec.ts`
- `e2e/017-join-a-shared-trip-via-link.spec.ts`
- `e2e/018-switch-between-multiple-trips.spec.ts`
- `e2e/020-attribute-an-expense-to-payer-and-split.spec.ts`
- `e2e/redesign.spec.ts`
- `e2e/keep-trip-access.spec.ts`
- `e2e/keep-trip-details-current.spec.ts`
- `e2e/patched-framework-fresh-install.spec.ts`
- `e2e/reliable-expense-entry.spec.ts`
- `e2e/safe-country-change.spec.ts`
- `e2e/safety-batch-acceptance.spec.ts`
- `e2e/safety-batch-thermos-b1.spec.ts`
- `e2e/safety-batch-thermos-b3.spec.ts`
- `e2e/safety-batch-thermos-b4.spec.ts`
- `e2e/shared-money-acceptance.spec.ts`
- `e2e/start-a-shared-trip.spec.ts`
- `e2e/warn-before-affecting-friends.spec.ts`
- `features/OVERVIEW.md`
- `design.md`
- `README.md`
- `REFERENCE.md`

Uses: `readOldTrip`, `oldTripCsv`, `eraseOldTrip`, `csvOf`, `expenseCells`, `formatExpensesAsCsv`, `downloadCsv`, `ConfirmDialog`, `TripEntryList`, confirmation dialog, CSV files. Existing: `deviceEntries`, `homeEntry`, `isStorageAvailable`, `useStoredOnce`, `useSubmitOnce`, `TripSetupForm`, `ThemeToggle`, `PageSkeleton`.

- **Reading.** `readOldTrip` answers `none`, `unreadable` or `held` with the expenses. There is an old trip when a trip or at least one expense is stored. It is `unreadable` when any of the four solo values cannot be parsed or has the wrong shape. `lib/storage.ts` gives the raw values for this, since its usual reads turn damage into "nothing". Blocked storage is `none`.
- **Erasing.** `eraseOldTrip` reads again first and refuses when something is unreadable; nothing there is a success, for a second tap or tab. It removes the expenses, categories, rates and then the trip, which goes also when an old link is held. No access key is touched. `removeSoloData` replaces `resetAppData`. A failure keeps the offer and says so.
- **Offer.** `OldTripCard` shows on `/` and on Settings. For `unreadable` it says the old trip cannot be read and offers nothing. For no expenses it says there are none to download. The confirmation names what the file does not hold.
- **Home.** With an old trip on the device, `/` stays and shows the card, then `TripEntryList` with "New trip" when shared trips are held, or else the setup form. With no old trip it does what it does today. After erasing, the page reads the device again.
- **Old addresses** are redirects to `/` in `next.config.ts`, not permanent: `/expenses/:id` (which covers `/expenses/new`), `/categories` and `/trip/edit`. "Add Expense" in the navigation leads to the trip's form, and to `/` when the device holds no trip.
- **Switcher.** The solo entry and the "Own trip" label go. The old link is always its own entry, "Shared trip", with its own address, so `heldTripHref` has one answer.
- **Deleted files:** the four solo pages under `app/`, `Dashboard.tsx`, `ExpenseForm.tsx`, `ExchangeRateForm.tsx`, `ShareTripLink.tsx`, `ResetAppDataConfirm.tsx` and `lib/categories.ts`, all in one step (B13). With them go the functions and props nothing calls any more: `submitTripEdit`, `submitExpense`, `submitExchangeRate`, `generateShareLink`, `getRecentExpenses`, the solo totals of `lib/currency.ts`, the solo writers of `lib/storage.ts`, the saved-expense flag and `showNewTripLink`.
- **Tests.** A test that asserts solo behaviour is replaced by its shared equivalent, or deleted where the behaviour is gone. A test that only used a solo trip as its setting keeps its assertion. The two acceptance specs that count earlier tests get the new counts, with the intent named as the reason.

## Order of the trip page

So that slices do not move each other's parts, the page reads from top to bottom: heading and details, "Add expense",
dashboard, screen links, "Export expenses", invite, "New trip", "Delete trip", "Back to home".
