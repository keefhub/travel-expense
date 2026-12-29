# Design: shared-money

Status: reviewed
Intent: docs/requirements/shared-money-intent.md
Decomposition: docs/requirements/shared-money.md

## Shape

Seven ideas carry the goal; every slice builds on them.

1. **The device's trips have one home.** `lib/deviceTrips.ts` answers which trips this device holds, as whom, and which
   one opening the app shows. New creator accesses go into a new storage key beside the old single one, which is never
   moved.
2. **One convention for people.** In a payer, a share or a settlement's two people, a null id still means the trip
   creator, in old and new records alike. The creator's member record exists to hold a name; its id is never written to
   another row and never leaves the server.
3. **One convention for who did it.** An actor column is a plain nullable string: null is "nobody, or not recorded",
   `TRIP_CREATOR_ID` is the creator, anything else is a participant id. This is not the convention of point 2, where
   null is the creator, so one column never mixes the two.
4. **Names are looked up, not rewritten.** `lib/tripPeople.ts` turns any id into the name to show. A rename changes one
   row. A person who leaves is kept in a small table with the last name they had.
5. **One money module, and a mark on each expense for the rule it was recorded under.** Old rows have no mark and keep
   today's calculation to the cent. Nothing stored is converted.
6. **One parser, one serializer, one draft and one editor for an expense**, used by record and edit alike, so several
   payers are added in one place.
7. **The existing shared-trip screen, guard, lock, refusals table and confirmation panel carry every new screen and
   write.** No slice makes its own loader, retry, auth check or refusal text.

Paths under `app/` and `prisma/` are exact. Each slice's own `e2e/<slice>.spec.ts` is not listed. Existing tests are
listed where the intent changes what they assert.

## Modules

New:

- `lib/deviceTrips.ts`: the trips this device holds (see Shared helpers). May import: `lib/storage.ts`, `lib/tripSwitcher.ts`, `lib/types.ts`. Must not import: `lib/db.ts`, React.
- `lib/tripScreens.ts`: the table of screens a shared trip links to. Pure. Must not import: `lib/storage.ts`, `lib/db.ts`, React.
- `lib/money.ts`: currency units, formatting, dividing an amount. Pure. Must not import: anything.
- `lib/names.ts`: the rules for a person's name. Pure. Must not import: anything.
- `lib/requestBody.ts`: server only; reads a route's JSON body. Must not import: `lib/db.ts`, `lib/storage.ts`.
- `lib/tripInput.ts`: server only; checks the trip fields of a body, for create and edit. May import: `lib/requestBody.ts`, `lib/countries.ts`. Must not import: `lib/db.ts`, `lib/storage.ts`.
- `lib/tripPeople.ts`: server only; the people of a trip and their names. Takes the Prisma client or transaction as an argument. May import: `lib/names.ts`, `lib/sharedExpenses.ts` (for `TRIP_CREATOR_ID`), types of `@prisma/client`. Must not import: `lib/db.ts`, `lib/storage.ts`.
- `lib/sharedRates.ts`: client calls for a shared trip's rates. May import: `lib/tripApi.ts`, `lib/currency.ts`. Must not import: `lib/storage.ts`, `lib/db.ts`, React.
- `lib/expenseInput.ts`: server only; checks the expense fields of a body, for record and edit, and gives the reply that refuses them. May import: `lib/requestBody.ts`, `lib/expenses.ts`, `lib/money.ts`, `lib/sharedExpenses.ts`, `lib/tripErrors.ts`. Must not import: `lib/db.ts`, `lib/storage.ts`.
- `lib/expenseRecord.ts`: server only; reads and writes stored expenses and turns one into what the API sends. Takes the client as an argument. May import: `lib/tripPeople.ts`, `lib/sharedExpenses.ts`, types of `lib/expenseInput.ts` and `@prisma/client`. Must not import: `lib/db.ts`, `lib/storage.ts`.
- `lib/expenseDraft.ts`: what an expense form holds, starts from, checks and sends. Pure. May import: `lib/expenses.ts`, `lib/sharedExpenses.ts`, `lib/money.ts`. Must not import: `lib/storage.ts`, `lib/db.ts`, React.
- `hooks/useStoredOnce.ts`: reads device data once after hydration. Must not import: anything under `lib/`.
- `components/SharedTripHome.tsx`: the page of one shared trip, for the creator and for members. Must not import: `lib/storage.ts`.
- `components/ShareLinkPanel.tsx`: a link with "Copy link" and "Generate new link". Must not import: `lib/storage.ts`.
- `components/NameField.tsx`: the one name input. Must not import: `lib/storage.ts`.
- `components/ChangeNameForm.tsx`: a person's own name change. Must not import: `lib/storage.ts`.
- `components/SharedTripEdit.tsx`: loads a shared trip for its creator and shows `TripEditForm`. Must not import: `lib/storage.ts`.
- `components/RateEditor.tsx`: the currency list, the rate input and its messages, for solo and shared trips. Must not import: `lib/storage.ts`.
- `components/SharedExchangeRates.tsx`: loads a shared trip's rates and shows `RateEditor`. Must not import: `lib/storage.ts`.
- `components/SharedExpenseList.tsx`: the list of a shared trip's expenses. Must not import: `lib/storage.ts`.
- `components/SharedExpenseEditor.tsx`: the one form of a shared expense, for record and edit. Must not import: `lib/storage.ts`.
- `components/PersonAmounts.tsx`: rows of people with a tick box and an amount, plus fixed rows. Must not import: `lib/storage.ts`.
- `components/PayerFields.tsx`: who paid, one person or several. Must not import: `lib/storage.ts`.
- `components/SettlementHistory.tsx`: the settlements of a trip and "Undo". Must not import: `lib/storage.ts`.

Existing, with the role they keep:

- `lib/storage.ts`: the only reader and writer of saved app data. It gains one key, `createdTrips`.
- `lib/membership.ts`: who this device is on a trip, and the only code that forgets one.
- `lib/tripLedger.ts`: server only; nets a trip's money, and answers whether its currency is fixed.
- `lib/balances.ts`: pure netting, the settle rules, and the client calls for balances and settlements.
- `lib/sharedExpenses.ts`: split rules and the client calls for expenses.
- `hooks/useSharedTrip.ts` and `components/TripLoadState.tsx`: every new screen loads through them. They give the one failure state, "Retry" without a reload, and the rule that an overtaken read changes nothing.

## Shared helpers

Device and navigation:

- `creatorAccesses()`, `findCreatorAccess(token)`, `heldTrip(tripId)`, `addCreatedTrip(entry)`, `updateCreatorAccess(tripId, changes)` and `forgetCreatedTrip(tripId)` in `lib/deviceTrips.ts`: the old single link and the `createdTrips` entries as one list, each marked with its `source` (`link` or `created`). A write goes back to the key the access came from. `heldTrip` finds a trip by id among created and joined ones, so an own trip met under another link is recognised. `forgetCreatedTrip` never touches the old single link. Used by: `start-a-shared-trip`.
- `deviceEntries()` and `homeEntry()` in `lib/deviceTrips.ts`: the switcher's entries, and the one that opening the app shows: the local trip, else the newest created trip, else the first joined one, else null. Used by: `start-a-shared-trip`.
- `viewedTripToken(pathname)` in `lib/tripSwitcher.ts`: the token of a `/trips/<token>` address or of any screen under it, else null. The switcher's active entry and the navigation both use it. Used by: `start-a-shared-trip`.
- `useStoredOnce(read)` in `hooks/useStoredOnce.ts`: undefined on the server and at first paint, then the value read once. It replaces the hand-made stores in the pages this goal changes and the mount flag in `TripSwitcher`. Used by: `start-a-shared-trip`.
- `loadTrip(viewer)` in `lib/membership.ts`: the server's `SharedTripDetails` for a creator or a member, saving only the plain summary into the device's entry. It replaces `loadMembership`. A member asks the membership route and a creator `GET /api/trips/[id]`, because existing tests cut a member's connection by blocking `/api/join/**`. Used by: `start-a-shared-trip`, `keep-trip-details-current`, `correct-shared-expenses`.
- `loadAll(reads)` in `lib/tripApi.ts`: runs several reads as one. A confirmed removal or deletion from any of them wins, otherwise the first failure in order. It is the rule now written inside `SharedExpenseDetail`. Used by: `start-a-shared-trip`, `correct-shared-expenses`.
- `createSharedTrip(values)` in `lib/sharedTrip.ts`: validates, checks that storage works, posts, stores the access. It shares one private `postTrip` with `generateShareLink`. Used by: `start-a-shared-trip`, `show-members-by-name`.

Server:

- `readBody(request)` in `lib/requestBody.ts`: the body as `Record<string, unknown>`, `{}` when it is not an object, null when it is not JSON. With it: `readText(value)` (trimmed, null when blank or not text), `readAmount(value)` (a finite number, else null) and `readDate(value)`. Each route keeps its own error sentence. Used by: `start-a-shared-trip`, `show-members-by-name`, `keep-trip-details-current`, `correct-shared-expenses`.
- `parseTripInput(body)` in `lib/tripInput.ts`: destination, dates and budget, or null. The end is not before the start and a budget is above zero. Used by: `start-a-shared-trip`, `keep-trip-details-current`.
- `toTripDetails(trip)` in `lib/tripAccess.ts`: `toTripSummary` plus the budget, left out when there is none. For members only; the public link look-up keeps answering `toTripSummary`. Used by: `start-a-shared-trip`, `keep-trip-details-current`.
- `actorOf(member)` in `lib/tripAccess.ts`: the actor-column value of the caller. Used by: `keep-trip-details-current`, `correct-shared-expenses`, `undo-a-settlement`.
- `loadTripPeople(client, tripId)` in `lib/tripPeople.ts`: `{ creatorName, participants, isCurrent(id), nameOf(id, stored?), actorName(actor) }`. `participants` never holds the creator's record. `nameOf` takes null or `TRIP_CREATOR_ID` for the creator, then looks among current people, then people who left, then uses the stored name, then "Former member". Used by: `show-members-by-name`, `keep-trip-details-current`, `correct-shared-expenses`, `record-several-payers`, `undo-a-settlement`.
- `isCurrencyFixed(client, tripId)` in `lib/tripLedger.ts`: true when the trip has any expense row, deleted ones included, or any settlement row, undone ones included. Used by: `keep-trip-details-current`, `correct-shared-expenses`, `undo-a-settlement`.
- `findExpenses(client, tripId)` and `findExpense(client, tripId, expenseId)` in `lib/expenseRecord.ts`: the only reads of expenses. The first leaves out deleted ones and orders by creation, then id. The second says whether the expense is `live`, `deleted` or `unknown`. Used by: `correct-shared-expenses`, `record-several-payers`.
- `toSharedExpense(row, people)` in `lib/expenseRecord.ts`: an expense as the API sends it, with current names, `version` and `editedByName`. It replaces the two copies in the routes. Used by: `correct-shared-expenses`, `record-several-payers`.
- `parseExpenseInput(body, stored?)` in `lib/expenseInput.ts`: every field of an expense, or a refusal. With `stored`, a field the body leaves out keeps its stored value. It replaces the two copies in the routes. Used by: `correct-shared-expenses`, `record-several-payers`.
- `payersOf(row)` in `lib/expenseRecord.ts`: the payer rows when there are any, else the one payer of the expense's own columns with the whole amount. The only place that knows both forms. Used by: `record-several-payers`.

Money and names:

- `formatAmount(amount, currency)` and `formatMoney(amount, currency)` in `lib/money.ts`: two decimals, or none for a whole number of JPY, KRW or VND; a stored fraction of those keeps its two decimals. The second puts the code in front. Shared-trip screens use them in place of `toFixed(2)`. Solo screens keep their present format. Used by: `start-a-shared-trip`, `keep-trip-details-current`, `correct-shared-expenses`, `record-several-payers`, `undo-a-settlement`.
- `isWholeUnitCurrency(currency)` in `lib/money.ts`: true for JPY, KRW and VND, the one list of them. Used by: `start-a-shared-trip`, `correct-shared-expenses`, `record-several-payers`.
- `amountProblem(amount, currency)`, `spreadUnits(total, count)` and `apportion(parts, total, converted)` in `lib/money.ts`: the sentence for an amount finer than its currency allows; an even split in units with the leftover going one each to the last ones; and a converted total divided in the parts' proportion, where a fixed part keeps its own rounding and the leftover goes one each to the last of the others. Used by: `correct-shared-expenses`, `record-several-payers`.
- `cleanName(value)`, `nameProblem(value)`, `MAX_NAME_LENGTH` and `UNNAMED_CREATOR` ("Trip creator") in `lib/names.ts`: trimmed and cut to 50, or null when blank. They replace the copies in the join route, `lib/join.ts` and `JoinTrip`. Used by: `show-members-by-name`.
- `newDraft(viewer, trip, options)`, `draftOf(expense, options)` and `checkDraft(draft, context)` in `lib/expenseDraft.ts`: the start of a new and of an edited expense, and either the errors by field or the payload to send. They take over `seedSplit` and `checkEditor` from `SharedExpenseDetail` and the checks inside `ExpenseEntry`. Used by: `correct-shared-expenses`, `record-several-payers`.
- `maySettle(actor, line)` in `lib/balances.ts`: true for either person of the line and for the trip creator. The route refuses by it and the screen offers buttons by it. Used by: `undo-a-settlement`.

Components:

- `NameField` in `components/NameField.tsx`: label "Your name", stops at 50 characters. Setup, joining and the name change use it. Used by: `show-members-by-name`.
- `ShareLinkPanel` in `components/ShareLinkPanel.tsx`: taken out of `ShareTripLink`, which keeps the "Invite friends" step for an old solo trip and shows this panel once a link exists. Used by: `start-a-shared-trip`.
- `SharedExpenseEditor` in `components/SharedExpenseEditor.tsx`: `ExpenseFields`, who paid and the split over one draft, with its errors, saving state and unsaved-changes warning. Used by: `correct-shared-expenses`, `record-several-payers`.
- `PersonAmounts` in `components/PersonAmounts.tsx`: taken out of `AttributionFields` when payers become its second user. Used by: `record-several-payers`.
- `RateEditor` in `components/RateEditor.tsx`: taken out of `ExchangeRateForm`, which becomes the solo wrapper that reads and writes storage. Used by: `keep-trip-details-current`.

Tests:

- `createTrip`, `join`, `addExpense`, `removeMember`, `asCreator`, `asMember`, `seedDevice` and `fillTripSetup` in `e2e/support/sharedTrips.ts`: the helpers now copied from spec to spec. New specs import them, and so does an existing test a slice rewrites. `fillTripSetup` is the only code that fills the setup form in those tests, so the name field of the second slice is added once. Used by: `start-a-shared-trip`, `show-members-by-name`, `keep-trip-details-current`, `correct-shared-expenses`, `record-several-payers`, `undo-a-settlement`.
- `localDatabase()` in `e2e/support/database.ts`: moved from `e2e/safety-batch-thermos-b2.spec.ts`. It writes rows as they were before a slice, for the "reads the same" scenarios, and refuses a database that is not local. Used by: `show-members-by-name`, `keep-trip-details-current`, `correct-shared-expenses`, `record-several-payers`, `undo-a-settlement`.

## Extension points

New:

- Trip screens: `lib/tripScreens.ts`. `TRIP_SCREENS` is a `Record<TripScreen, { path; label: { creator; participant } }>`, where a null label hides the link from that role. A slice extends it by adding to the `TripScreen` union, and then a missing row is a compile error; the trip page lists every row. `start-a-shared-trip` creates it with balances and participants; `keep-trip-details-current` adds edit (creator only) and rates; `correct-shared-expenses` adds expenses. Used by: `start-a-shared-trip`, `keep-trip-details-current`, `correct-shared-expenses`.
- Trip people: `lib/tripPeople.ts`. A slice extends it by storing an actor id in a nullable column and showing `actorName` of it; no slice resolves a name itself. Used by: `show-members-by-name`, `keep-trip-details-current`, `correct-shared-expenses`, `undo-a-settlement`.
- Expense draft: `lib/expenseDraft.ts` with `components/SharedExpenseEditor.tsx`. A slice extends it by adding a required field to `ExpenseDraft`; `newDraft` and `draftOf` then do not compile until they fill it, and record and edit both get it. Used by: `correct-shared-expenses`, `record-several-payers`.
- Request bodies: `lib/requestBody.ts`. A route extends it by calling `readBody` and the field readers. Used by: `start-a-shared-trip`, `show-members-by-name`, `keep-trip-details-current`, `correct-shared-expenses`.

Existing, reused:

- Trip refusals: `lib/tripErrors.ts`. A slice extends it by adding a code to `TripErrorCode` with its row. `keep-trip-details-current` adds `trip-currency-fixed` (409), `trip-currency-changed` (409) and `rate-needs-confirmation` (409). `correct-shared-expenses` adds `expense-not-found` (404), `expense-deleted` (404) and `expense-changed` (409). `undo-a-settlement` adds `not-your-settlement` (403, "Only the two people involved or the trip creator can do this."). None of them says the person is out. Used by: `keep-trip-details-current`, `correct-shared-expenses`, `undo-a-settlement`.
- Shared-trip screen: `hooks/useSharedTrip.ts` with `components/TripLoadState.tsx`. A slice extends it by passing a stable `load`. Used by: `start-a-shared-trip`, `show-members-by-name`, `keep-trip-details-current`, `correct-shared-expenses`, `undo-a-settlement`.
- Trip route guard: `lib/tripAccess.ts`. A route calls `requireTripMember` or `requireTripCreator` before anything else. Used by: `start-a-shared-trip`, `show-members-by-name`, `keep-trip-details-current`, `correct-shared-expenses`, `undo-a-settlement`.
- Record-once write: `lib/tripLock.ts`. A route does its check and its write inside `withTripLock`. Used by: `show-members-by-name`, `keep-trip-details-current`, `correct-shared-expenses`, `record-several-payers`, `undo-a-settlement`.
- Confirmation panel: `components/ConfirmPanel.tsx`. A slice passes its own title, text and labels. Used by: `keep-trip-details-current`, `correct-shared-expenses`, `undo-a-settlement`.
- Trip setup submit: the `submit` prop of `components/TripSetupForm.tsx`, whose default becomes `createSharedTrip`. Used by: `start-a-shared-trip`, `show-members-by-name`.

## Boundaries

- B1: No file under `components/` or `hooks/`, and no file under `app/` outside `app/api/`, imports `@prisma/client`, `lib/db`, `lib/tripAccess`, `lib/tripLock`, `lib/tripLedger`, `lib/tripPeople`, `lib/requestBody`, `lib/tripInput`, `lib/expenseInput` or `lib/expenseRecord`.
- B2: In `app/api/`, `request.json(` is called in no file other than `app/api/trips/route.ts`, `app/api/join/[token]/route.ts`, `app/api/trips/[id]/expenses/route.ts`, `app/api/trips/[id]/expenses/[expenseId]/route.ts`, `app/api/trips/[id]/exchange-rates/route.ts` and `app/api/trips/[id]/settlements/route.ts`.
- B3: Every `route.ts` under `app/api/trips/[id]/` calls `requireTripMember` or `requireTripCreator`.
- B4: `STORAGE_KEYS` in `lib/storage.ts` holds the six keys `trip`, `expenses`, `categories`, `exchangeRates`, `sharedTripLink` and `joinedTrips` with their present values, and at most one more, `createdTrips`, with the value `travel-expense:created-trips`.
- B5: In `app/`, `components/`, `hooks/` and `lib/`, the names `getCreatedTrips` and `saveCreatedTrips` appear only in `lib/storage.ts` and `lib/deviceTrips.ts`.
- B6: In `app/`, `components/`, `hooks/` and `lib/`, the string literals `"KRW"` and `"VND"` appear only in `lib/countries.ts` and `lib/money.ts`.
- B7: In `app/` and `lib/`, `.expense.findMany(` is called only in `lib/tripLedger.ts` and `lib/expenseRecord.ts`.
- B8: In `app/` and `lib/`, Prisma's `.settlement.` is used only in `lib/tripLedger.ts` and in files under `app/api/trips/[id]/settlements/`.
- B9: `prisma/migrations/` holds the eight folders that exist today and no other folder than those listed under an `Adds:` of this design, and the SQL of those has no statement starting with `DROP`, `DELETE`, `UPDATE` or `TRUNCATE` and no `DROP COLUMN`, `DROP CONSTRAINT`, `ALTER COLUMN` or `RENAME`.
- B10: None of `lib/money.ts`, `lib/names.ts`, `lib/tripScreens.ts`, `lib/expenseDraft.ts`, `lib/requestBody.ts`, `lib/tripInput.ts`, `lib/tripPeople.ts`, `lib/expenseInput.ts` and `lib/expenseRecord.ts`, where it exists, imports `lib/storage`, `lib/db` or `react`.
- B11: The `dependencies` of `package.json` are exactly `@neondatabase/serverless`, `@prisma/adapter-neon`, `@prisma/client`, `next`, `react` and `react-dom`.

## Slices

### start-a-shared-trip

Adds:
- `lib/deviceTrips.ts`
- `lib/tripScreens.ts`
- `lib/money.ts`
- `lib/requestBody.ts`
- `lib/tripInput.ts`
- `hooks/useStoredOnce.ts`
- `components/SharedTripHome.tsx`
- `components/ShareLinkPanel.tsx`
- `e2e/support/sharedTrips.ts`

Changes:
- `lib/types.ts`
- `lib/storage.ts`
- `lib/trip.ts`
- `lib/sharedTrip.ts`
- `lib/membership.ts`
- `lib/tripSwitcher.ts`
- `lib/tripAccess.ts`
- `lib/tripApi.ts`
- `hooks/useSharedTrip.ts`
- `components/TripSetupForm.tsx`
- `components/NewTripConfirm.tsx`
- `components/JoinedTripSummary.tsx`
- `components/SharedTripView.tsx`
- `components/SharedExpenseForm.tsx`
- `components/SharedExpenseDetail.tsx`
- `components/ShareTripLink.tsx`
- `components/JoinTrip.tsx`
- `components/TripSwitcher.tsx`
- `components/BottomNav.tsx`
- `components/ResetAppDataConfirm.tsx`
- `app/page.tsx`
- `app/trip/new/page.tsx`
- `app/settings/page.tsx`
- `app/expenses/new/page.tsx`
- `app/api/trips/route.ts`
- `app/api/trips/[id]/route.ts`
- `app/api/trips/[id]/expenses/route.ts`
- `app/api/trips/[id]/expenses/[expenseId]/route.ts`
- `app/api/trips/[id]/exchange-rates/route.ts`
- `app/api/trips/[id]/settlements/route.ts`
- `app/api/join/[token]/route.ts`
- `app/api/join/membership/[tripId]/route.ts`
- `e2e/016-generate-shareable-trip-link.spec.ts`
- `e2e/redesign.spec.ts`
- `e2e/reliable-expense-entry.spec.ts`
- `e2e/warn-before-affecting-friends.spec.ts`
- `e2e/safety-batch-acceptance.spec.ts`
- `e2e/safety-batch-design.spec.ts`
- `e2e/safety-batch-thermos-b3.spec.ts`
- `e2e/safety-batch-thermos-b4.spec.ts`
- `README.md`
- `REFERENCE.md`

Uses: the `lib/deviceTrips.ts` helpers, `viewedTripToken`, `useStoredOnce`, `loadTrip`, `loadAll`, `createSharedTrip`, `readBody`, `parseTripInput`, `toTripDetails`, `formatMoney`, `ShareLinkPanel`, `fillTripSetup`, trip screens, request bodies, shared-trip screen, trip route guard, trip setup submit. Existing: `validateTripForm`, `calculateTripDurationDays`, `getCurrencyForCountry`, `useSubmitOnce`, `useUnsavedChangesWarning`, `useNewestRead`, `PageSkeleton`, `buildShareUrl`, `regenerateShareLink`, `Dialog`.

- **Storage.** `createdTrips` holds `{ tripId, shareToken, creatorToken, trip: SharedTripSummary }[]`, newest last. `sharedTripLink` stays the access that belongs to the local trip; nothing is copied from it. An old link with no local trip is listed as a created trip.
- **Saving.** `createSharedTrip` answers `invalid`, `storage-error`, `failed` or `saved`. It checks storage before the request, so a device that cannot save creates nothing. It has no time limit, like the other creating calls. `failed` says that the server could not be reached for `no-reply`, and otherwise that the trip could not be created. After `saved` the form goes to `/trips/<token>`.
- **What goes.** `submitTripSetup`, `submitNewTrip`, their messages, `deleteSharedTrip` and `clearSharedTripLink` have no caller left and are deleted, and so is `NewTripConfirm.tsx`. The delete endpoint stays. `/trip/new` shows the setup form at once, on any device.
- **The trip page.** `SharedTripHome` replaces `JoinedTripSummary.tsx`, which is deleted; `SharedTripView` and `JoinTrip` both show it. For everyone: destination, dates, days, currency, budget, "Add expense", the trip screens and "New trip". For the creator also `ShareLinkPanel`; for a member "Joined as" and "Back to home", as today. After "Generate new link" the creator's page replaces its own address, since the old token no longer names the trip.
- **`TripViewer`** loses `localTrip`, and its creator form gains `source`. `SharedExpenseForm` reads the trip's dates and currency from the server with `loadAll`, beside the participants, so a creator needs no local trip.
- **Forgetting.** After a confirmed `trip-gone` a `created` access is forgotten, or opening the app would keep leading to a trip that is gone. The old single link is kept, as an existing test requires. `not-a-member` never forgets a creator's access.
- **Own link.** A creator who opens it goes to `/` when it is the old single link (existing test) and to `/trips/<token>` for a created trip. The old link's owner reaches the shared page by a new "View shared trip" row in `ShareTripLink`.
- **Navigation.** On a `/trips/<token>` screen, "Home" is that trip and "Add Expense" its form. Elsewhere they stay `/` and `/expenses/new`, which send a device with no local trip to `homeEntry`. "Categories", and on Settings the export, invite and rate parts, show only with a local trip. Settings no longer redirects.
- **Switcher.** Dates come after the role in an entry's name ("Japan — Joined", then the dates), because existing tests match that text.
- **Reset** says that created trips stay, beside the sentence about joined ones, and does not claim to delete a trip when there is no local one.
- **Routes.** The six routes that read a body move to `readBody` with the same answers. `POST /api/trips` also moves to `parseTripInput` and keeps the currency it is sent. `GET /api/trips/[id]` is new, for any member. The budget is never cached on the device.
- **Tests.** Tests of the deleting warning, of "already set up" and of `/trip/new` asking first now assert that nothing is deleted and both trips stay. They are rewritten in place, since `E2E-ACC-25` counts the tests of the numbered specs. In `safety-batch-design.spec.ts`, B5 allows `createdTrips` and B7 expects no file to name `clearSharedTripLink`. In `reliable-expense-entry` E2E-02, "Home" leads to the trip.

### show-members-by-name

Adds:
- `lib/names.ts`
- `lib/tripPeople.ts`
- `components/NameField.tsx`
- `components/ChangeNameForm.tsx`
- `prisma/migrations/20261230000000_add_member_names/migration.sql`
- `e2e/support/database.ts`

Changes:
- `prisma/schema.prisma`
- `lib/types.ts`
- `lib/trip.ts`
- `lib/sharedTrip.ts`
- `lib/join.ts`
- `lib/membership.ts`
- `lib/participants.ts`
- `lib/sharedExpenses.ts`
- `lib/tripLedger.ts`
- `components/TripSetupForm.tsx`
- `components/JoinTrip.tsx`
- `components/ManageParticipants.tsx`
- `components/SharedExpenseForm.tsx`
- `components/SharedExpenseDetail.tsx`
- `app/api/trips/route.ts`
- `app/api/join/[token]/route.ts`
- `app/api/trips/[id]/participants/route.ts`
- `app/api/trips/[id]/participants/[participantId]/route.ts`
- `app/api/trips/[id]/expenses/route.ts`
- `app/api/trips/[id]/expenses/[expenseId]/route.ts`
- `e2e/support/sharedTrips.ts`
- `e2e/safety-batch-design.spec.ts`
- `e2e/safety-batch-thermos-b2.spec.ts`
- `REFERENCE.md`

Uses: `loadTripPeople`, `cleanName`, `nameProblem`, `NameField`, `readBody`, `createSharedTrip`, `fillTripSetup`, `localDatabase`, trip people, request bodies, shared-trip screen, trip route guard, record-once write, trip setup submit. Existing: `useSubmitOnce`, `reportFailure`, `setData`, `buildAttributionOptions`, `isDepartedShare`.

- **Migration.** `Participant.isCreator` (boolean, default false), and a table `FormerMember` (participant id as key, `tripId` with cascade, `name`). The migration fills `FormerMember` with one row per person who already left, from the names stored on expenses and shares, by `INSERT … SELECT`; no existing row changes.
- **Creator's record.** Created in the same write as the trip when a name is sent, or under the lock at the first name change; there is at most one. Its token is random and never sent. `creatorName` stays optional in `POST /api/trips`, because "Invite friends" on an old solo trip and existing tests send none; the setup form requires it. A trip without one shows "Trip creator".
- **`GET participants`** answers `{ participants, creatorName }`, with `participants` still without the creator, so older pages and tests read it as before. The client type is `TripMembers`, and `buildAttributionOptions` takes it.
- **Rename** is `PATCH /api/trips/[id]/participants/[participantId]`, where the creator's own address is `TRIP_CREATOR_ID`. A caller may name only themselves; anything else is a 403 with no code, also from the creator. `DELETE` answers "Participant not found." for the creator's record, by its real id too.
- **Leaving** writes the `FormerMember` row in the same transaction as the delete. The hard delete and the emptied foreign keys stay, since "departed" is read from them.
- **Expenses.** Both expense routes take the payer's and shares' names from `nameOf`, in what they send and in what they store on a new row.
- **Balances.** `loadTripBalances` still nets with the names stored on the expenses, because equal debts are matched by name and a rename must not change who owes whom. It orders expenses by creation, then id, puts the names to show on the finished lines, then sorts those. A line whose person is on no expense still gets a name.
- **Screen.** The creator's row shows the name with a "Trip creator" mark, or only "Trip creator" when unnamed, so that text appears once. "Change name" is on the viewer's own row only. A member's saved entry gets the new name through `lib/membership.ts`.
- **Tests.** `safety-batch-design.spec.ts` B10 checks its own migration and leaves later folders to B9 of this design.

### keep-trip-details-current

Adds:
- `lib/sharedRates.ts`
- `components/SharedTripEdit.tsx`
- `components/RateEditor.tsx`
- `components/SharedExchangeRates.tsx`
- `app/trips/[token]/edit/page.tsx`
- `app/trips/[token]/rates/page.tsx`
- `prisma/migrations/20261230010000_add_trip_editors/migration.sql`

Changes:
- `prisma/schema.prisma`
- `lib/types.ts`
- `lib/trip.ts`
- `lib/currency.ts`
- `lib/sharedTrip.ts`
- `lib/tripErrors.ts`
- `lib/tripAccess.ts`
- `lib/tripLedger.ts`
- `lib/tripScreens.ts`
- `components/TripEditForm.tsx`
- `components/ExchangeRateForm.tsx`
- `components/SharedTripHome.tsx`
- `components/TripBalances.tsx`
- `app/trip/edit/page.tsx`
- `app/api/trips/[id]/route.ts`
- `app/api/trips/[id]/exchange-rates/route.ts`
- `app/api/join/membership/[tripId]/route.ts`
- `app/api/join/[token]/route.ts`
- `REFERENCE.md`

Uses: `loadTrip`, `parseTripInput`, `toTripDetails`, `actorOf`, `loadTripPeople`, `isCurrencyFixed`, `readBody`, `readText`, `readAmount`, `formatMoney`, `RateEditor`, `localDatabase`, trip screens, trip people, request bodies, trip refusals, shared-trip screen, trip route guard, record-once write, confirmation panel. Existing: `changeTripCountry`, `getTripFormValues`, `validateTripForm`, `validateExchangeRateInput`, `getCurrencyForCountry`, `DateField`, `CountryField`, `BudgetField`, `useSubmitOnce`, `reloadStale`.

- **Migration.** `Trip.editedBy` and `ExchangeRate.setBy`, both actor columns.
- **One edit form.** `TripEditForm` takes its `submit`, its texts and whether it links to a new trip as props; the solo page passes today's. `submitTripEdit` keeps its order, and its "ask before a currency change" check becomes a function both use. `SharedTripEdit` accepts only a creator; a member is sent home.
- **`PATCH /api/trips/[id]`** is creator only and runs under the lock. The body holds the fields and `fromCurrency`, the currency on screen. The server derives the new currency from the destination. In order: everything already as asked answers 200, so a lost reply can be sent again; a trip currency other than `fromCurrency` is `trip-currency-changed`; a new currency when `isCurrencyFixed` is `trip-currency-fixed`; then a new currency deletes the rates and stores the budget sent, in the same transaction.
- **Rates.** `GET exchange-rates` answers the trip currency and one entry per currency in use or saved, with rate and `setByName`. `PUT` runs under the lock and takes two optional fields. `tripCurrency`, when it is not the trip's, gives `trip-currency-changed`. When the trip has a settlement and the value differs from the stored one, a body without `confirmed: true` gives `rate-needs-confirmation`; the screen then shows `ConfirmPanel` and sends again. The same value again writes nothing and keeps who set it.
- **Who.** `toTripDetails` gains `editedByName`, left out when there is none. The join reply carries the details too, now that the person is a member. The balances screen links to the rates when a rate is missing.
- After `trip-currency-changed` the screen shows the message and reloads with `reloadStale`; what was typed for the old currency is not carried over. After `trip-currency-fixed` the form keeps what was typed and shows the message.

### correct-shared-expenses

Adds:
- `lib/expenseInput.ts`
- `lib/expenseRecord.ts`
- `lib/expenseDraft.ts`
- `components/SharedExpenseEditor.tsx`
- `components/SharedExpenseList.tsx`
- `app/trips/[token]/expenses/page.tsx`
- `prisma/migrations/20261230020000_add_expense_corrections/migration.sql`

Changes:
- `prisma/schema.prisma`
- `lib/types.ts`
- `lib/money.ts`
- `lib/balances.ts`
- `lib/sharedExpenses.ts`
- `lib/tripLedger.ts`
- `lib/tripErrors.ts`
- `lib/tripScreens.ts`
- `components/SharedExpenseForm.tsx`
- `components/SharedExpenseDetail.tsx`
- `components/AttributionFields.tsx`
- `components/ExpenseSummary.tsx`
- `components/TripBalances.tsx`
- `components/ConfirmSettleBalance.tsx`
- `components/TripLoadState.tsx`
- `app/expenses/[id]/page.tsx`
- `app/api/trips/[id]/expenses/route.ts`
- `app/api/trips/[id]/expenses/[expenseId]/route.ts`
- `app/api/trips/[id]/exchange-rates/route.ts`
- `app/api/trips/[id]/settlements/route.ts`
- `e2e/020-attribute-an-expense-to-payer-and-split.spec.ts`
- `e2e/keep-trip-access.spec.ts`
- `e2e/record-shared-money-once.spec.ts`
- `e2e/reliable-expense-entry.spec.ts`
- `e2e/safety-batch-acceptance.spec.ts`
- `REFERENCE.md`

Uses: `findExpenses`, `findExpense`, `toSharedExpense`, `parseExpenseInput`, `newDraft`, `draftOf`, `checkDraft`, `SharedExpenseEditor`, the `lib/money.ts` helpers, `loadTrip`, `loadAll`, `loadTripPeople`, `actorOf`, `isCurrencyFixed`, `readBody`, `localDatabase`, expense draft, trip screens, trip people, request bodies, trip refusals, shared-trip screen, trip route guard, record-once write, confirmation panel. Existing: `ExpenseFields`, `AttributionFields`, `ExpenseHeading`, `FieldList`, `partitionShares`, `remainingAmount`, `checkSplitChange`, `validateExpenseForm`, `getAllCategories`, `useUnsavedChangesWarning`, `useSubmitOnce`, `reloadStale`.

- **Migration.** On `Expense`: `editedBy` and `deletedBy` (actor columns; a set `deletedBy` is what makes an expense deleted), `version` (integer, default 0) and `wholeUnits` (boolean, default false).
- **List.** `GET expenses` answers every live expense in the shape of the single read, newest date first, then newest entry first.
- **`PATCH`** takes any of the fields, so a page or test that sends only payer and shares still works, and an optional `version`, which the app always sends. Under the lock, in order: guard, `findExpense`, parse; then an expense already as asked answers 200 and writes nothing; a `version` that is not the stored one is `expense-changed`; then people, sums and units; then the write, with `version` one higher and `editedBy`.
- **`DELETE`** sets `deletedBy`. Again by the same person answers 200; by someone else, `expense-deleted`. It ignores `version`. A read of a deleted or unknown expense is `expense-not-found`; `TripLoadState` shows the table's sentence for such a code in place of "could not be loaded". Recording an expense now also runs under the lock.
- **Balances and rates** read expenses through `findExpenses`, so a deleted one counts in neither. `isCurrencyFixed` still counts it.
- **People who left.** Their shares stay fixed rows. The stored payer stays valid after leaving: `checkSplitChange` accepts the stored payer, and the select shows that person, marked as having left, only while they are the payer. `checkDraft` refuses a new currency, or an amount below the fixed shares, with a sentence naming the person and the amount; if they left meanwhile the server answers `members-changed`.
- **Which rule nets an expense.** `wholeUnits` is true on every expense recorded from now on. An edit of amount, currency or split sets it, unless the expense involves someone who has left, whose converted share would move. An edit of anything else leaves it. `convertExpense` counts in whole units, with `apportion`, only when it is true and the trip currency is JPY, KRW or VND; otherwise it is today's code, unchanged. Netting stays in hundredths throughout, so both kinds add up in one trip.
- **Whole amounts.** A new or changed amount or share in those currencies must be whole, on the form and on the server. The exception is a share that must carry the fraction a fixed share leaves. A payment in them must be whole or exactly the outstanding amount. `calculateEvenSplit` takes the currency and uses `spreadUnits` for every currency; stored splits are not touched.
- **Editor.** "Edit expense" replaces "Edit split", and "Save changes" replaces "Save split", in place on the details screen. The record screen becomes `SharedExpenseEditor` with a new draft. A category this device does not have is offered while the expense holds it. After `expense-changed` or `members-changed` the screen does what it does today for the second: it closes the editor, keeps the message and reloads. After `expense-deleted` it shows the message with a link to the list. Every other failure keeps what was typed.
- **Delete** is confirmed in `ConfirmPanel` and then goes to the list.
- `ExpenseHeading` takes the amount as text; the solo screen passes the text it shows today.
- **Tests.** The five specs change for the new button names, for yen and dong without decimals on shared screens, for a departed payer who stays without a new choice, for yen split in whole units, and for the second of two edits made on screen at once being told the expense has changed.

### record-several-payers

Adds:
- `components/PersonAmounts.tsx`
- `components/PayerFields.tsx`
- `prisma/migrations/20261230030000_add_expense_payers/migration.sql`

Changes:
- `prisma/schema.prisma`
- `lib/types.ts`
- `lib/expenseInput.ts`
- `lib/expenseRecord.ts`
- `lib/expenseDraft.ts`
- `lib/sharedExpenses.ts`
- `lib/balances.ts`
- `lib/tripLedger.ts`
- `components/AttributionFields.tsx`
- `components/SharedExpenseEditor.tsx`
- `components/SharedExpenseDetail.tsx`
- `components/SharedExpenseList.tsx`
- `app/api/trips/[id]/expenses/route.ts`
- `app/api/trips/[id]/expenses/[expenseId]/route.ts`
- `REFERENCE.md`

Uses: `payersOf`, `PersonAmounts`, `SharedExpenseEditor`, `apportion`, `amountProblem`, `formatMoney`, `parseExpenseInput`, `findExpenses`, `toSharedExpense`, `newDraft`, `draftOf`, `checkDraft`, `loadTripPeople`, `localDatabase`, expense draft, record-once write. Existing: `isDepartedShare`, `partitionShares`, `remainingAmount`, `Field`.

- **Migration.** A table `ExpensePayer` with the columns of `ExpenseShare`. One payer writes no rows and uses the expense's own columns, as today. With several, those columns hold the first payer, and only `payersOf` reads them.
- **API.** `SharedExpense` gains `payers`, always filled; `payerParticipantId` and `payerName` stay. A body may send `payers`; without it the single payer applies. A `PATCH` without `payers` on an expense that has several is `expense-changed`, so a page opened earlier cannot drop them. One entry holding the whole total is stored as one payer.
- **Checks.** Each amount is above zero, and the sum equals the total exactly, in the currency's units. An older yen, won or dong total with a fraction may have amounts that carry it.
- **People who left.** With several payers, what a departed one paid is a fixed row under the same rule and sentence as a fixed share: no change, no removal, no total below those amounts, no new currency. With one payer the previous slice's rule stays: that person remains payer of the whole amount, or the editor picks someone else.
- **Balances.** `BalanceExpenseInput` gains an optional `payers`; without it nothing changes. Credits are divided with `apportion`, like shares, and always add up to what the shares owe: the leftover goes to payers still on the trip, or to the last payer when none is left.
- **Form.** The payer select moves from `AttributionFields` to `PayerFields`, which keeps its `#payer` id and "Payer" label, and adds "Several people paid". `PersonAmounts` serves both that list and "Split among". Changing the currency, or going back to one payer, clears the typed amounts; that rule is in `lib/expenseDraft.ts`.

### undo-a-settlement

Adds:
- `components/SettlementHistory.tsx`
- `app/api/trips/[id]/settlements/[settlementId]/undo/route.ts`
- `prisma/migrations/20261230040000_add_settlement_history/migration.sql`

Changes:
- `prisma/schema.prisma`
- `lib/types.ts`
- `lib/balances.ts`
- `lib/tripLedger.ts`
- `lib/tripErrors.ts`
- `components/TripBalances.tsx`
- `app/api/trips/[id]/balances/route.ts`
- `app/api/trips/[id]/settlements/route.ts`
- `REFERENCE.md`

Uses: `maySettle`, `actorOf`, `loadTripPeople`, `isCurrencyFixed`, `formatMoney`, `localDatabase`, trip people, trip refusals, shared-trip screen, trip route guard, record-once write, confirmation panel. Existing: `loadTripBalances`, `decidePayment`, `createPaymentRetry`, `settleBalance`, `useSubmitOnce`, `reloadStale`, `reportFailure`.

- **Migration.** On `Settlement`: `recordedBy` and `undoneBy` (actor columns) and `undoneAt`. Old rows show no recorder.
- **One read.** The balances reply gains `settlements`, newest first, and settling and undoing answer the same shape, built by one function in `lib/tripLedger.ts`. The screen keeps one load, one failure state and one `setData`; no second request can disagree with the first.
- **Undo** is a `POST` with no body, under the lock: guard, look-up within the trip, `maySettle`, then the write. An entry already undone answers 200 and keeps who undid it first. Netting leaves undone rows out.
- **Settling** checks `maySettle` after the field checks and records `recordedBy`. The retry key is looked up among undone rows too, so a late repeat of an undone payment records nothing.
- **Screen.** "Settle" and "Undo" are offered only where `maySettle` allows. Undo is confirmed in `ConfirmPanel` in place of its row, naming the people and the amount. The history is a section after the balances container, not inside it, because existing tests count the list items there. An undone entry says so in words.
- A lost reply shows that the undo could not be confirmed; sending it again is safe.
- The currency lock needs no new code: `isCurrencyFixed` already counts settlements. This slice proves it.
