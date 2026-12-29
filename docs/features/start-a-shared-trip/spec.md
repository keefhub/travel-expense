# Create A Trip As A Shared Trip — Feature Specification

> Story: [story.md](story.md). Impact: [impact.md](impact.md). Design: docs/requirements/shared-money-design.md.
> Version 4 · 2026-12-29

## 1. Scenarios

The story's Gherkin scenarios are the acceptance criteria. They are not copied here.

| Scenario (story.md) | Test rows |
| --- | --- |
| A new traveller completes trip setup and lands on a shared trip | E2E-05, E2E-13, E2E-28 |
| Creating a trip without a budget | E2E-06, E2E-29 |
| Trip setup accepts boundary values | E2E-03, E2E-30 |
| Invalid setup input is refused | E2E-03, E2E-31 |
| Trip dates outside the ordinary range are accepted | E2E-32 |
| A new trip can have the same destination and dates as an existing one | E2E-25, E2E-33, E2E-43 |
| Double-tapping submit does not create two trips | E2E-34 |
| A traveller who already has a shared trip creates another | E2E-12, E2E-35 |
| A new trip does not delete a solo trip and its expenses | E2E-36 |
| A creator who shared a trip before this change keeps it | E2E-10, E2E-18, E2E-37 |
| The server refuses to create the trip | E2E-38 |
| The server cannot be reached when submitting trip setup | E2E-39 |
| The device cannot save access to a new trip | E2E-40, E2E-41 |
| Refreshing mid-form loses unsaved input | E2E-42 |
| Opening the app returns to a trip I created | E2E-20 |
| A server problem on the trip page does not lose the creator's access | E2E-08, E2E-09 |
| A new traveller adds an expense from the navigation | E2E-16, E2E-21, E2E-22, E2E-27, E2E-44, E2E-46 |
| A new traveller opens Settings without a solo trip | E2E-23, E2E-45 |
| The share link is usable on a narrow phone | E2E-14, E2E-15 |
| Resetting app data keeps access to shared trips | E2E-24, E2E-26 |
| Someone who is not a member cannot see the trip's page | E2E-02, E2E-04, E2E-07, E2E-11, E2E-17, E2E-19 |

## 2. Decisions

- D1 — Every new trip is shared and adds to the device's trips; no new trip deletes anything. This replaces the "new trip deletes the old one" statements of `features/OVERVIEW.md` §1 and §2. [human: intent §2.4]
- D2 — No screen deletes a shared trip; the delete endpoint stays. [human: intent §3]
- D3 — No database migration, and stored amounts keep their present form. [human: intent §4]
- D4 — The share link is created with the trip, so the trip page shows it at once under "Share link"; "Invite friends" stays only for an unshared solo trip on Settings. [auto]
- D5 — "Add expense", the trip screen links and "New trip" show for creators and members; the link panel for the creator only. [auto]
- D6 — New creator accesses go in the new key `createdTrips`; the old single link is never moved or copied. An old link with no solo trip is listed as a created trip named "Shared trip", as it stores no destination. [auto]
- D7 — Opening the app shows the solo trip, else the newest created trip, else the old link, else the first joined trip. [auto]
- D8 — On a `/trips/<token>` screen, "Home" and "Add Expense" act on that trip; elsewhere on the entry of D7. "Categories", export, invite and rates show only with a solo trip. With a solo trip and the old link, `/expenses/new` still redirects to `/trips/<linkToken>/expenses/new`. [auto]
- D9 — Dates appear in the switcher's list, not on its header button, so page text is not repeated there. [auto]
- D10 — A confirmed "trip gone" forgets a `created` access; the old single link is kept. "Not a member" never forgets a creator access. [auto]
- D11 — A creator opening their own link goes to `/` when it is the old link and a solo trip exists, else to `/trips/<token>`. [auto]
- D12 — The setup form warns through the browser on refresh or close once a field is filled. It does not prompt on in-app links, since the story asks for the browser warning only and the expense prompt's wording would be wrong. [auto]
- D13 — Creating checks storage before the request, has no time limit, and may be submitted again after a failure; a trip whose access could not be saved stays unused on the server. [auto]
- D14 — The server now refuses a new trip with an unsupported destination, an end before the start or a budget not above 0; the currency sent is kept. [auto]
- D15 — The budget is read from the server and never stored on the device. Straight after joining, the join reply carries no budget, so the line appears on the next opening; `keep-trip-details-current` adds it to the reply. [auto]
- D16 — Only the trip page's budget uses the new money format here; other shared screens change with `correct-shared-expenses`. [auto]
- D17 — Reset keeps created trips, says so, and names no trip as deleted when there is no solo trip. [auto]
- D18 — Trips created in two tabs are both kept; "already set up in another tab" goes. [auto]
- D19 — `/settings` no longer redirects: it shows the theme control and "Reset app data" on any device, one holding no trip included, as the design rules. [auto]
- D20 — The bottom bar follows a trip saved without a change of address. Until setup navigates to the new trip, `/` announces its save through React context; that signal is removed with the solo setup, its only user. [auto]

## 3. Contract

### Data

- `lib/types.ts`: `CreatedTrip = SharedTripLink & { trip: SharedTripSummary }`; `SharedTripDetails = SharedTripSummary & { budget?: number }`.
- `lib/storage.ts`: `STORAGE_KEYS.createdTrips = "travel-expense:created-trips"`, holding `CreatedTrip[]`, newest last; `getCreatedTrips(): CreatedTrip[]`, `saveCreatedTrips(trips): SaveResult`. Only `lib/deviceTrips.ts` calls them. `clearSharedTripLink` is deleted. `resetAppData` removes the same keys as today.
- The six older keys keep their names and shapes. A successful `loadTrip` rewrites `trip`, with the `SharedTripSummary` fields only, in the member's entry or the created entry; the old link is never rewritten.

### Routes

- `GET /api/trips/[id]` (new): any member (`requireTripMember`). 200 `SharedTripDetails` with `budget` left out when none; 403 `not-a-member`; 404 `trip-gone`; 500 `{ "error": "Could not load the trip." }`.
- `GET /api/join/membership/[tripId]`: callers and refusals as today (a participant only; the creator still gets 403 `Not authorized.` with no code); answers `SharedTripDetails`.
- `GET /api/join/[token]` and the join `POST` keep answering the summary, without a budget.
- `POST /api/trips`: 400 `{ "error": "Invalid trip data." }` also for D14; otherwise unchanged.
- The six routes that read a body do so through `readBody`, with today's statuses and sentences.

### Visible text

| Where | Text |
| --- | --- |
| Trip page | heading = destination; `<start> to <end>`; `10 days` (`1 day`); `Currency: JPY`; `Budget: JPY 200000` (no line without a budget; never "remaining") |
| Trip page, member only | `Joined as <name>.`, `Back to home` |
| Trip page | `Add expense`, `New trip` (to `/trip/new`) |
| `/` and `/trip/new` setup | h1 `Set up your trip`; `/trip/new` shows the form on any device, with or without a solo trip |
| Trip screen links | creator `View balances`, `Manage participants`; member `View balances`, `View participants` |
| Link panel (creator) | h2 `Share link`; the URL `<origin>/join/<shareToken>`; `Copy link`, `Generate new link`, `Link copied.`, and today's copy and regenerate failure sentences |
| Settings, with a link | the "Invite friends" card: h2 `Invite friends`, then the panel with its own h2 `Share link`, then the rows `View shared trip`, `View balances`, `Manage participants` |
| Switcher list | `<destination> — <Own trip, Created or Joined>` then `<start> to <end>` |
| Setup, refused | `The trip could not be created. Try again.` |
| Setup, no reply | `Could not reach the server. Check your connection and try again.` |
| Setup, cannot save | `The trip could not be saved on this device. Local storage may be full or unavailable.` |
| Setup button | `Start tracking`, `Working...` while sending |
| Reset, no solo trip | `Resetting deletes the expenses, exchange rates and your own categories on this device. This cannot be undone.`, button `Delete private data` |
| Reset, with a created trip to keep | also `Trips you created stay on this device.` (when `createdTrips` is not empty, or an old link has no solo trip) |

The two reset texts for a solo trip, the joined-trips sentence and both button labels stay as today.

### Shared pieces

- `lib/deviceTrips.ts`: `creatorAccesses()` (old link first, then created trips in storage order, each with `source: "link" | "created"`), `findCreatorAccess(shareToken)`, `heldTrip(tripId)` (creator or joined, with its stored share token), `addCreatedTrip(entry): SaveResult`, `updateCreatorAccess(tripId, { shareToken?, trip? }): SaveResult` (writes back to the key it came from), `forgetCreatedTrip(tripId)` (never the old link), `deviceEntries()`, `homeEntry()` (D7, or null).
- `lib/tripSwitcher.ts`: `getSwitcherEntries` also takes the created trips and gives each entry its dates when known; order is solo trip (or the old link without one), created, joined. `viewedTripToken(pathname): string | null` for `/trips/<token>` and every screen under it.
- Switcher button: the active entry is the one whose token is `viewedTripToken(pathname)` (the old link's token matches the solo entry); on any other address, or when none matches, it is the `homeEntry()` entry, the one D8 acts on.
- A refused "Generate new link", `trip-gone` included, shows today's sentence and forgets nothing; the next load of the trip applies D10.
- `lib/membership.ts`: `TripViewer`'s creator form loses `localTrip` and gains `source`. `loadTrip(viewer): Promise<TripResult<SharedTripDetails>>` replaces `loadMembership`; a member asks the membership route, a creator `GET /api/trips/[id]`, both with `REPLY_TIMEOUT_MS`.
- `lib/tripApi.ts`: `loadAll(reads)` returns all results, else a confirmed removal or deletion from any read, else the first failure in order (the rule now inside `SharedExpenseDetail`).
- `lib/sharedTrip.ts`: `createSharedTrip(values: TripFormValues)` returns `{ status: "invalid"; errors }`, `{ status: "storage-error"; error }`, `{ status: "failed"; error }` or `{ status: "saved"; access: SharedTripLink }`. It validates with `validateTripForm`, checks `isStorageAvailable`, posts through the private `postTrip` it shares with `generateShareLink`, then `addCreatedTrip`. `regenerateShareLink` writes the new token with `updateCreatorAccess`; when no access holds that trip it keeps today's two answers.
- `lib/requestBody.ts`: `readBody(request): Promise<Record<string, unknown> | null>` (`{}` for a non-object, null for non-JSON), `readText(value)` (trimmed, null when blank or not text), `readAmount(value)` (finite number or null), `readDate(value): Date | null`.
- `lib/tripInput.ts`: `parseTripInput(body)` returns `{ destinationCountry, startDate, endDate, budget? }` or null. It is the one server rule of D14.
- `lib/tripAccess.ts`: `toTripDetails(trip)`.
- `lib/tripScreens.ts`: `TripScreen = "balances" | "participants"`; `TRIP_SCREENS: Record<TripScreen, { path; label: { creator: string | null; participant: string | null } }>`. The trip page and `ShareTripLink` build their links from it.
- `lib/money.ts` (imports nothing): `isWholeUnitCurrency(currency)` (JPY, KRW, VND), `formatAmount(amount, currency)` (two decimals, none for a whole number of those three), `formatMoney` (code in front).
- `hooks/useStoredOnce.ts`: `useStoredOnce<T>(read: () => T): T | undefined`, undefined on the server and at first paint.
- Until Step 5 only (D20), in the same file: `StoredChangesProvider`, which wraps the switcher, the page and the bar in `app/layout.tsx` and holds a save count in React state; `useAnnounceStoredChange(): () => void`, called by `/` once setup has saved; `useStoredChanges(): void`, which re-renders the bar on each announcement.
- `hooks/useUnsavedChangesWarning.ts`: `useUnsavedChangesWarning(isDirty, options?: { links?: boolean })`; `links` defaults to true.
- `components/ShareLinkPanel.tsx`: the link, copy and regenerate, taken out of `ShareTripLink`; tells its owner the new link.
- `components/SharedTripHome.tsx`: the trip page, used by `SharedTripView` and `JoinTrip`.
- Reused as they are: `useSharedTrip`, `TripLoadState`, `useNewestRead`, `useSubmitOnce`, `requireTripMember`, `buildShareUrl`, `calculateTripDurationDays`, `getCurrencyForCountry`, `Dialog`, `PageSkeleton`.

### Must not

No migration, dependency or environment variable. No file under `components/` or `hooks/` imports server modules (design B1). No second trip page, loader, retry or copy of the link panel. The bottom bar and switcher read storage on each render after mounting, never a value cached at first mount.

## 4. Test rows

"Device with C" means storage holds `createdTrips` with that real trip (made by `POST /api/trips`); "old link" means `sharedTripLink`, with `trip` as the solo trip unless said otherwise. J = Japan, JPY, 2026-10-01 to 2026-10-10, budget 200000.

| ID | Scenario | Method | Start | Action | Expected |
| --- | --- | --- | --- | --- | --- |
| E2E-01 | Lands on a shared trip | e2e | J with a member; another J without budget | `GET /api/trips/[id]` as creator and as member; membership route as member | 200; all three carry `budget: 200000`; the trip without one has no `budget` key |
| E2E-02 | Not a member | e2e | two trips | `GET` trip A with no token, with B's creator token; then A deleted, with its creator token | 403 `not-a-member` twice, body names no destination; 404 `trip-gone` |
| E2E-03 | Boundaries; invalid input | e2e | none | `POST /api/trips` with: end 2026-09-30 before start 2026-10-01; budget 0; budget -5; destination "Atlantis"; then end = start, no budget | four 400 `Invalid trip data.`; the last 201 |
| E2E-04 | Not a member | e2e | J | `GET /api/join/<shareToken>` [guard] | 200 without a `budget` key |
| E2E-05 | Lands on a shared trip | e2e | device with J, no solo trip | open `/trips/<token>` | heading "Japan", "2026-10-01 to 2026-10-10", "10 days", "Currency: JPY", "Budget: JPY 200000", links "Add expense", "View balances", "Manage participants", "New trip" |
| E2E-06 | Without a budget | e2e | device with a J without budget | open its page | heading "Japan"; no text "Budget" or "remaining" |
| E2E-07 | Not a member | e2e | member Ana's device; trip Singapore, SGD, one day 2027-03-01, budget 1500 | open the page | "Joined as Ana.", "1 day", "Budget: SGD 1500.00", "View participants"; no "Manage participants"; the stored joined entry has no `budget` |
| E2E-08 | Server problem | e2e | device with J; `GET /api/trips/<id>` answers 500 | open the page; unblock; press "Retry" | "This trip could not be loaded." with "Retry", `createdTrips` unchanged; then "Budget: JPY 200000" |
| E2E-09 | Server problem | e2e | device with two created trips and an old link to a third; the first and third deleted on the server | open each deleted trip's page | "This trip is no longer available."; the first leaves `createdTrips`, the second stays; `sharedTripLink` unchanged |
| E2E-10 | Shared before | e2e | old link device, solo trip | open `/trips/<token>` | the page shows the server trip with "New trip"; `sharedTripLink` string unchanged; no `createdTrips` |
| E2E-11 | Not a member | e2e | empty device; trip J | open `/trips/<token>` [guard] | address `/`; no "Japan" heading |
| E2E-12 | Creates another | e2e | device with J, member Mei | open `/trips/<token>/participants`, remove Mei | Mei is gone from the list and from the server |
| E2E-13 | Lands on a shared trip | e2e | device with J, clipboard allowed | open the page, press "Copy link" | h2 "Share link" with `<origin>/join/<shareToken>`; clipboard holds it; "Link copied." |
| E2E-14 | Narrow phone | e2e | device with J, 375×760, clipboard allowed | open the page, tap "Copy link" once | page no wider than 375; link box inside the viewport and not overlapping either button; clipboard holds the URL |
| E2E-15 | Narrow phone | e2e | device with J | press "Generate new link" | address and link show a new token; `createdTrips[0].shareToken` is it; reload keeps the page; no `sharedTripLink` |
| E2E-16 | Expense from navigation | e2e | device with J, no solo trip | open `/trips/<token>/expenses/new`, save JPY 900, Food, Cash, location "Ueno" | the form's currency is JPY; the expense page shows "Ueno" |
| E2E-17 | Not a member | e2e | device with J and a solo trip | open `/join/<shareToken>` | address `/trips/<shareToken>`; no "Your name"; the server lists no participant |
| E2E-18 | Shared before | e2e | old link device | on `/settings` press "View shared trip" | address `/trips/<token>`, "Share link" shown; "Manage participants" and "View balances" were on Settings |
| E2E-19 | Not a member | e2e | old link with no solo trip | open `/join/<shareToken>` | address `/trips/<shareToken>`; no "Your name" |
| E2E-20 | Opening the app | e2e | two created trips, J then Thailand, no solo trip | open `/` | address is Thailand's `/trips/<token>`; no "Set up your trip" |
| E2E-21 | Expense from navigation | e2e | device with J and Thailand | on J's page press "Add Expense"; on J's participants press "Home" | J's `/expenses/new` under its token; then J's page; no "Categories" link |
| E2E-22 | Expense from navigation | e2e | device with J only | open `/expenses/new` | address `/trips/<token>/expenses/new` |
| E2E-23 | Settings | e2e | device with J only | press "Settings" | stays `/settings`; theme control and "Reset app data" shown; no "Invite friends", "Export expenses", "Trip currency" or "Exchange rate"; no "Categories" link |
| E2E-24 | Reset | e2e | two created trips, J then Thailand | Settings, "Reset app data" | on Settings, before the press, the header button reads "Thailand — Created"; then the no-solo-trip text and "Trips you created stay on this device."; after "Delete private data" `createdTrips` is unchanged and both pages open with "Share link" |
| E2E-25 | Same destination and dates | e2e | solo Japan trip; two created J trips of different dates | open "Switch trip", pick the second J | rows "Japan — Own trip" and two "Japan — Created", each with its dates; address is that trip; header button shows no date |
| E2E-26 | Reset | e2e | solo trip with one expense, plus a created trip | reset and confirm | today's solo text plus "Trips you created stay on this device."; solo trip and expense gone; the created trip opens |
| E2E-27 | Expense from navigation | e2e | solo trip only | open `/`, press "Add Expense" [guard] | address `/expenses/new`; "Home" links `/`; "Categories" shown; no "Switch trip" |
| E2E-28 | Lands on a shared trip | e2e | empty device | open `/`, fill J's four fields, "Start tracking" | address `/trips/<token>`; all E2E-05 texts; "Share link" with "Copy link"; one `createdTrips` entry; no `travel-expense:trip` |
| E2E-29 | Without a budget | e2e | empty device | create J with budget blank | on the trip page; no "Budget"; server trip has no `budget` |
| E2E-30 | Boundaries | e2e | empty device, twice | create 2026-10-01 to 2026-10-01 budget 500; then 2026-10-01 to 2026-10-10 budget 99999999 | each lands on its page: "1 day", "Budget: JPY 500"; "Budget: JPY 99999999" |
| E2E-31 | Invalid input | e2e | empty device | submit with end before start; budget "0"; "-5"; "abc" [guard] | a field message each time; no `POST`; no `createdTrips` |
| E2E-32 | Outside the ordinary range | e2e | empty device | create 2000-01-01 to 2099-12-31 | on the trip page, both dates shown, no alert or status message |
| E2E-33 | Same destination and dates | e2e | device with a created J | create the same J through "New trip" | a new address; no warning; two `createdTrips` entries; the switcher lists two |
| E2E-34 | Double tap | e2e | valid input, `POST` held | click "Start tracking" twice in one tick, release | "Working...", disabled; exactly one `POST`; one entry |
| E2E-35 | Creates another | e2e | J created through setup | "New trip", create Thailand; switch to Japan | Thailand has its own link; Japan's page copies its original link and opens "Manage participants" |
| E2E-36 | Solo trip kept | e2e | solo France trip with expense at "Lyon" | open `/trip/new`, create J, switch to France | the form shows at once, no confirmation; France's Home lists the Lyon expense; `travel-expense:trip` and `:expenses` strings unchanged |
| E2E-37 | Shared before | e2e | old link device, solo trip J and server trip J; member Mei; one expense JPY 1000 paid by the creator, split creator 500, Mei 500 | create Thailand; pick "Japan — Created" in the switcher; on Settings use "Manage participants", then "View balances" | `sharedTripLink` string unchanged; Settings shows `<origin>/join/<old shareToken>`; Mei listed; balances reads "Mei owes Trip creator" with "JPY 500.00" |
| E2E-38 | Server refuses | e2e | valid input; `POST` answers 500 | submit; unblock; submit again | "The trip could not be created. Try again.", all four values kept, no `createdTrips`; then the trip page |
| E2E-39 | Unreachable | e2e | valid input; `POST` aborted | submit | the no-reply sentence; values kept; no `createdTrips`; button enabled |
| E2E-40 | Cannot save | e2e | every `setItem` throws | submit valid input at `/` | the cannot-save sentence; no `POST`; address `/` |
| E2E-41 | Cannot save | e2e | only writing `travel-expense:created-trips` throws | submit valid input | one `POST`; the cannot-save sentence; still on the form with values |
| E2E-42 | Refresh | e2e | `/` with destination and budget filled | reload, accepting the dialog; then fill again and press "Settings"; then open `/` and reload the untouched form | one `beforeunload` dialog and empty fields; no confirm on the link; no dialog for the untouched form |
| E2E-43 | Same destination and dates | e2e | two tabs on the empty setup form | create J in the first, then in the second | the second reaches its trip with no "already set up"; two `createdTrips` entries |
| E2E-44 | Expense from navigation | e2e | old link device, solo trip | open `/expenses/new` [guard] | address `/trips/<linkToken>/expenses/new` |
| E2E-45 | Settings | e2e | empty device | open `/settings` | stays `/settings`; theme control and "Reset app data" shown |
| E2E-46 | Expense from navigation | e2e | empty device | open `/`, fill J's four fields, then "Start tracking"; no other navigation or reload | before the press no "Categories" link. After it, until Step 5: stays `/`, "Categories" shown. From Step 5: address `/trips/<token>`, "Home" links it, "Add Expense" links `/trips/<token>/expenses/new`, no "Categories" link |

## 8. Steps

### Step 1 — The server describes a trip to its members and checks new trips

- **Tests:** E2E-01, E2E-02, E2E-03, E2E-04
- **Depends on:** none
- **Files:**
  - add `lib/requestBody.ts`
  - add `lib/tripInput.ts`
  - add `e2e/support/sharedTrips.ts`
  - add `e2e/start-a-shared-trip.spec.ts`
  - change `lib/types.ts`
  - change `lib/tripAccess.ts`
  - change `app/api/trips/route.ts`
  - change `app/api/trips/[id]/route.ts`
  - change `app/api/trips/[id]/expenses/route.ts`
  - change `app/api/trips/[id]/expenses/[expenseId]/route.ts`
  - change `app/api/trips/[id]/exchange-rates/route.ts`
  - change `app/api/trips/[id]/settlements/route.ts`
  - change `app/api/join/[token]/route.ts`
  - change `app/api/join/membership/[tripId]/route.ts`
- **Risk:** high — who may read a trip, and every body-reading route.
- **Verify:**
  - `npx playwright test e2e/start-a-shared-trip.spec.ts -g "E2E-0[1-4]:"` → 4 passed
  - `npx playwright test e2e/016-generate-shareable-trip-link.spec.ts e2e/017-join-a-shared-trip-via-link.spec.ts e2e/019-manage-trip-participants.spec.ts e2e/020-attribute-an-expense-to-payer-and-split.spec.ts e2e/021-view-trip-balances.spec.ts e2e/022-settle-up-a-balance.spec.ts e2e/keep-trip-access.spec.ts e2e/record-shared-money-once.spec.ts e2e/reliable-expense-entry.spec.ts e2e/shared-money-design.spec.ts --workers=1` → all passed
- **Stop-if:** an older spec gets a different status or body from a route moved to `readBody`, or posts a trip that D14 refuses.
- **Notes:** `e2e/support/sharedTrips.ts` holds `createTrip`, `join`, `addExpense`, `removeMember`, `asCreator`, `asMember`, `seedDevice`, `fillTripSetup`. The membership client keeps working: its stored entry gets the budget until Step 2, which no test of this Step observes. Test titles start with the row id and a colon, any `[guard]` after it (`E2E-04: [guard] …`).

### Step 2 — The device remembers created trips and each has a trip page

- **Tests:** E2E-05, E2E-06, E2E-07, E2E-08, E2E-09, E2E-10, E2E-11, E2E-12, E2E-16, E2E-17, E2E-19
- **Depends on:** Step 1
- **Files:**
  - add `lib/deviceTrips.ts`
  - add `lib/tripScreens.ts`
  - add `lib/money.ts`
  - add `components/SharedTripHome.tsx`
  - change `lib/types.ts`
  - change `lib/storage.ts`
  - change `lib/membership.ts`
  - change `lib/tripApi.ts`
  - change `hooks/useSharedTrip.ts`
  - change `components/SharedTripView.tsx`
  - change `components/JoinTrip.tsx`
  - change `components/SharedExpenseForm.tsx`
  - change `components/SharedExpenseDetail.tsx`
  - remove `components/JoinedTripSummary.tsx`
  - change `e2e/start-a-shared-trip.spec.ts`
  - change `e2e/safety-batch-design.spec.ts`
  - change `docs/requirements/safety-batch-design.md`
- **Risk:** high — stores and forgets creator accesses (CLAUDE.md invariant 1).
- **Verify:**
  - `npx playwright test e2e/start-a-shared-trip.spec.ts -g "E2E-(0[5-9]|1[0-2]):|E2E-16|E2E-17|E2E-19"` → 11 passed
  - `npx playwright test e2e/017-join-a-shared-trip-via-link.spec.ts e2e/018-switch-between-multiple-trips.spec.ts e2e/020-attribute-an-expense-to-payer-and-split.spec.ts e2e/keep-trip-access.spec.ts e2e/safety-batch-design.spec.ts e2e/shared-money-design.spec.ts --workers=1` → all passed
- **Stop-if:** a refusal other than confirmed `trip-gone` reaches the point where a `created` access would be forgotten.
- **Notes:** Test titles start `E2E-nn:`, any `[guard]` after the colon. `deviceEntries` and `homeEntry` wait for Step 4. `SharedExpenseForm` reads the trip and the participants with `loadAll`, which is taken out of `SharedExpenseDetail` and used by both. In `safety-batch-design` and its test, B5 allows the seventh key `createdTrips`.

### Step 3 — The creator shares from the trip page and records without a solo trip

- **Tests:** E2E-13, E2E-14, E2E-15, E2E-18
- **Depends on:** Step 2
- **Files:**
  - add `components/ShareLinkPanel.tsx`
  - change `components/ShareTripLink.tsx`
  - change `components/SharedTripHome.tsx`
  - change `components/SharedTripView.tsx`
  - change `lib/sharedTrip.ts`
  - change `e2e/start-a-shared-trip.spec.ts`
- **Risk:** high — rewrites a stored access on regeneration.
- **Verify:**
  - `npx playwright test e2e/start-a-shared-trip.spec.ts -g "E2E-13|E2E-14|E2E-15|E2E-18"` → 4 passed
  - `npx playwright test e2e/016-generate-shareable-trip-link.spec.ts e2e/keep-trip-access.spec.ts e2e/safety-batch-thermos-b1.spec.ts --workers=1` → all passed
- **Stop-if:** none.
- **Notes:** Test titles start `E2E-nn:`, any `[guard]` after the colon. After regeneration the creator's page replaces its own address. `ShareTripLink` keeps its "Invite friends" heading around the panel.

### Step 4 — The app opens, navigates, switches and resets around any held trip

- **Tests:** E2E-20, E2E-21, E2E-22, E2E-23, E2E-24, E2E-25, E2E-26, E2E-27, E2E-44, E2E-45, E2E-46
- **Depends on:** Step 3
- **Files:**
  - add `hooks/useStoredOnce.ts`
  - change `lib/deviceTrips.ts`
  - change `lib/tripSwitcher.ts`
  - change `components/TripSwitcher.tsx`
  - change `components/BottomNav.tsx`
  - change `components/ResetAppDataConfirm.tsx`
  - change `app/page.tsx`
  - change `app/settings/page.tsx`
  - change `app/expenses/new/page.tsx`
  - change `app/layout.tsx`
  - change `e2e/start-a-shared-trip.spec.ts`
  - change `e2e/reliable-expense-entry.spec.ts`
- **Risk:** high — reset must keep every access.
- **Verify:**
  - `npx playwright test e2e/start-a-shared-trip.spec.ts -g "E2E-2[0-7]:|E2E-4[4-6]:"` → 11 passed
  - `npx playwright test e2e/009-dashboard-show-more.spec.ts e2e/010-categories.spec.ts e2e/018-switch-between-multiple-trips.spec.ts e2e/redesign.spec.ts e2e/reliable-expense-entry.spec.ts e2e/safety-batch-thermos-b3.spec.ts e2e/safety-batch-thermos-b4.spec.ts e2e/warn-before-affecting-friends.spec.ts e2e/safety-batch-acceptance.spec.ts --grep-invert "E2E-ACC-2[67]" --workers=1` → all passed
- **Stop-if:** none.
- **Notes:** Test titles start `E2E-nn:`, any `[guard]` after the colon. The solo setup form on `/` keeps working as today until Step 5, "Show the trip" included: `app/page.tsx` keeps the trip the form hands back in its own state, over the value `useStoredOnce` read. `useStoredOnce` replaces the hand-made stores of the pages changed here and the switcher's mount flag. In `reliable-expense-entry` E2E-02 only the address after "Home" changes, to the trip's page. The bar learns of the save on `/` through the context of D20: no module-level listeners or counters, no window or storage events, no reload, no DOM changes by hand. E2E-46 is titled `E2E-46: finishing setup on the opening screen updates the bottom bar at once`, which stays true in Step 5.

### Step 5 — Trip setup creates a shared trip and deletes nothing

- **Tests:** E2E-28, E2E-29, E2E-30, E2E-31, E2E-32, E2E-33, E2E-34, E2E-35, E2E-36, E2E-37, E2E-38, E2E-39, E2E-40, E2E-41, E2E-42, E2E-43
- **Depends on:** Step 4
- **Files:**
  - change `components/SharedTripHome.tsx`
  - change `components/ShareTripLink.tsx`
  - change `lib/membership.ts`
  - change `lib/sharedTrip.ts`
  - change `lib/trip.ts`
  - change `lib/storage.ts`
  - change `hooks/useUnsavedChangesWarning.ts`
  - change `components/TripSetupForm.tsx`
  - remove `components/NewTripConfirm.tsx`
  - change `app/page.tsx`
  - change `app/trip/new/page.tsx`
  - change `app/layout.tsx`
  - change `components/BottomNav.tsx`
  - change `hooks/useStoredOnce.ts`
  - change `e2e/start-a-shared-trip.spec.ts`
  - change `e2e/016-generate-shareable-trip-link.spec.ts`
  - change `e2e/warn-before-affecting-friends.spec.ts` (retitles its E2E-09)
  - change `e2e/safety-batch-acceptance.spec.ts`
  - change `e2e/safety-batch-thermos-b3.spec.ts`
  - change `e2e/safety-batch-thermos-b4.spec.ts`
  - change `e2e/safety-batch-design.spec.ts`
  - change `e2e/redesign.spec.ts`
  - change `docs/requirements/safety-batch-design.md`
  - change `features/OVERVIEW.md`
  - change `README.md`
  - change `REFERENCE.md`
- **Risk:** high — stores the only proof that someone is a trip's creator, and removes the deleting path.
- **Verify:**
  - `npx playwright test e2e/start-a-shared-trip.spec.ts -g "E2E-28|E2E-29|E2E-30|E2E-31|E2E-32|E2E-33|E2E-34|E2E-35|E2E-36|E2E-37|E2E-38|E2E-39|E2E-40|E2E-41|E2E-42|E2E-43|E2E-46"` → 17 passed
  - `npx playwright test --workers=1` → all passed
- **Stop-if:** an older test fails for a behaviour other than: a new trip deleting or asking first, "already set up", setup creating a shared trip instead of a solo one, `/trip/new`'s heading, or the `clearSharedTripLink` boundary.
- **Notes:**
  - Test titles start `E2E-nn:`, any `[guard]` after the colon.
  - Delete `submitTripSetup`, `submitNewTrip`, their messages and result types, `deleteSharedTrip` and `clearSharedTripLink`. The form keeps its `submit` prop, defaulting to `createSharedTrip`, and both pages go to `/trips/<token>` on `saved`.
  - Older tests are rewritten in place, none removed: each keeps its title id and its condition (server error, abort, no answer, double tap, broken storage, link stored meanwhile) and asserts the new behaviour, that creating deletes nothing and old trip and solo data stay. In `E2E-ACC-03` the trip is deleted by the API; in `E2E-ACC-04` the creator's failures are on `GET /api/trips/[id]`. `E2E-09 [guard]` of `warn-before-affecting-friends` can no longer create offline: it asserts the no-reply sentence and unchanged solo data, without `[guard]`, retitled `E2E-09: without the server no trip is created and the solo data stays` with no assertion changed. That id is this older file's own, not row E2E-09 of Section 4 (written by Step 2), so it stays off the Tests line. In the design test, B7 expects no file to name `clearSharedTripLink`.
  - E2E-46, written in Step 4, is changed in place to its "From Step 5" expectation and keeps its title; it is in this Step's Verify and is not removed or weakened. The change of address now re-renders the bar, so `StoredChangesProvider`, `useAnnounceStoredChange` and `useStoredChanges` are deleted (D20).
  - One copy of each: the trip-screen rows are a `TripScreenRows` component exported by `components/SharedTripHome.tsx` (no new file) and also used by `ShareTripLink`, each keeping its container and row classes; `lib/trip.ts` exports the form-values-to-`Trip` builder and the stored-summary builder (never the budget), used by the solo submit, `createSharedTrip` and `loadTrip`.
  - `/trip/new` shows the form also on a device whose only entry is the old link to a deleted trip, where `/` leads to "This trip is no longer available.": it never redirects to the home entry.
  - Standing documents: `features/OVERVIEW.md` §1 and §2, `README.md` and `REFERENCE.md` say that new trips are shared and server-backed and add to the device's trips, that solo trips stay local, and that there is an API and a database. `REFERENCE.md` also lists the new modules and the `createdTrips` key and drops the removed ones.

## Version history

| Version | Date | What changed |
| --- | --- | --- |
| 3 | 2026-12-29 | After Step 4 was blocked: D20, the temporary shared piece and row E2E-46 for the bottom bar after setup on `/`; Step 4 gains `app/layout.tsx` and the row; Step 5 rewrites that test for the shared setup, removes the signal and keeps `/trip/new` reachable |
| 4 | 2026-12-29 | Plan correction after the blocked completion fix (Section 8 only): Step 5 lists the files of the shared rows and builders, and names the retitled E2E-09 of `warn-before-affecting-friends` |
