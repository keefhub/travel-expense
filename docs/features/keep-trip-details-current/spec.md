# Keep Shared Trip Details And Rates Current — Feature Specification

> Story: [story.md](story.md). Impact: [impact.md](impact.md). Design: docs/requirements/shared-money-design.md.
> Version 2 · 2026-12-29

## 1. Scenarios

The story's Gherkin scenarios are the acceptance criteria. They are not copied here.

| Scenario (story.md) | Test rows |
| --- | --- |
| Creator changes the dates and budget and a member sees them | E2E-01, E2E-14 |
| A member's exchange rate completes the balances | E2E-20, E2E-21, E2E-30 |
| A member opens exchange rates before any other currency is used | E2E-20, E2E-31 |
| An invalid value is refused | E2E-02, E2E-03, E2E-32 |
| Creator changes to a country with another currency before any expense exists | E2E-05, E2E-07 |
| The trip currency is fixed once an expense exists | E2E-06, E2E-07 |
| A rate entered for a currency the trip no longer uses is not saved | E2E-23, E2E-33 |
| Changing a rate after a settlement shows a warning | E2E-24, E2E-34 |
| Details and rates saved before this change read the same | E2E-38 |
| A save that fails keeps the input and saving again records it once | E2E-08, E2E-10, E2E-35 |
| A member cannot change the trip details | E2E-03, E2E-04 |
| Someone who is not a member can neither read nor change the trip | E2E-03, E2E-22, E2E-37 |

E2E-09, E2E-11, E2E-36 and E2E-39 cover the Contract's stale-screen, load-failure and phone behaviour. E2E-12 covers
story assumption 3.

## 2. Decisions

- D1 — One additive migration adds two nullable actor columns, `Trip.editedBy` and `ExchangeRate.setBy`; old rows stay null and show no name. No stored amount changes. [human: intent §4]
- D2 — Only the creator changes destination, dates and budget; the trip currency is fixed once an expense exists; any member sets a rate and is recorded. [human: intent §2.4]
- D3 — Changing or adding a rate on a trip with a settlement needs a confirmation, enforced by the server. [human: intent §2.4]
- D4 — "An expense exists" also counts a settlement row (the design's `isCurrencyFixed`). [auto]
- D5 — The server derives the new currency from the destination; a currency change deletes the shared rates and stores only the budget sent with it, in one transaction. [auto]
- D6 — Saving details or a rate that are already as asked writes nothing, answers success and keeps the recorded name, so a lost reply can be sent again. [auto]
- D7 — `tripCurrency` and `confirmed` are optional on the rate write, and a rate for the trip's own currency is not newly refused by the server: it is ignored by balances and left out of the list, so older callers keep working. [auto]
- D8 — The trip page shows "Details last edited by {name}." and the rates screen "Set by {name}." under the rate field; nothing is shown when no name is recorded. [auto]
- D9 — The links are "Exchange rates" (everyone) and "Edit trip details" (creator), after the two existing rows; a member who types the edit address is sent to "/". [auto]
- D10 — Incomplete balances get an "Enter exchange rates" link. Balance amounts keep their two-decimal form; `correct-shared-expenses` changes it. [auto]
- D11 — The join reply carries the details, and the device still stores only the five summary fields. This changes `lib/join.ts` and `JoinTrip`, which the design's Changes list does not name. [auto]
- D12 — Both writes have the ordinary reply time limit, since sending again is safe. [auto]
- D13 — The shared edit screen has no "Start a new trip" link (the trip page has "New trip"); solo screens look and behave as before. [auto]
- D14 — No unsaved-changes warning on these screens (story assumption 13). [auto]

## 3. Contract

### Data

- `Trip.editedBy String?`, `ExchangeRate.setBy String?`: actor values (`__creator__` or a participant id). Migration folder exactly `20261230010000_add_trip_editors`, two `ADD COLUMN` statements only.
- `lib/types.ts`: `SharedTripDetails` gains `editedByName?: string`. New `TripRate = { currency: string; rate: number | null; setByName?: string }` and `TripRates = { tripCurrency: string; rates: TripRate[] }`.
- `rates` holds every currency of a shared expense and every saved rate, never the trip currency, sorted by code; `rate` is null when none is saved.
- Local storage keeps its shape. Neither `budget` nor `editedByName` is ever stored on the device.

### Routes

| Route | Contract |
| --- | --- |
| `GET /api/trips/[id]`, `GET /api/join/membership/[tripId]`, the `trip` of `POST /api/join/[token]` | `SharedTripDetails`; `editedByName` and `budget` left out when there is none. The join names are read before the participant is created, so a failed read leaves no member. `GET /api/join/[token]` stays the public summary |
| `PATCH /api/trips/[id]` (new) | creator only. Body `{ destinationCountry, startDate, endDate, budget?, fromCurrency }`; a left-out `budget` removes it |
| `GET /api/trips/[id]/exchange-rates` (new) | any member; 200 `TripRates`; fault 500 `{ "error": "Could not load the exchange rates." }` |
| `PUT /api/trips/[id]/exchange-rates` | any member. Body `{ currency, rate, tripCurrency?, confirmed? }`; 200 `{ exchangeRate, tripCurrency, rates }`, `exchangeRate` as today |

Both writes run inside `withTripLock` with the guard first, on the transaction.

`PATCH`, in order: `requireTripCreator` (member: 403 `{ "error": "Not authorized." }`, no code); `parseTripInput` and a
text `fromCurrency`, else 400 `{ "error": "Invalid trip data." }`; destination, dates and budget all equal to the stored
ones: 200, nothing written; stored currency other than `fromCurrency`: `trip-currency-changed`; the destination's
currency differs and `isCurrencyFixed`: `trip-currency-fixed`; else write, with `editedBy`, deleting the trip's rates
when the currency changes. 200 `SharedTripDetails`. Fault: 500 `{ "error": "Could not save the trip." }`.

`PUT`, in order: guard; `currency` text and `rate` a number above 0, else 400 `{ "error": "Invalid exchange rate." }`;
a `tripCurrency` other than the stored one: `trip-currency-changed`; `rate` equal to the stored one: 200, nothing
written; the trip has a settlement row and `confirmed !== true`: `rate-needs-confirmation`; else upsert with `setBy`.

New `TRIP_ERRORS` rows, all status 409, `leaves: null`, `error` and `message` the same sentence:

| Code | Sentence |
| --- | --- |
| `trip-currency-fixed` | `The trip currency cannot change once an expense exists.` |
| `trip-currency-changed` | `The trip currency has changed. Nothing was saved.` |
| `rate-needs-confirmation` | `A payment has been settled on this trip. Confirm the new rate to save it.` |

### Visible text and screen behaviour

| Where | Text and behaviour |
| --- | --- |
| Trip page | rows `Exchange rates`, `Edit trip details` (creator); `Details last edited by {name}.` as the last line of the block under the title, after the budget and `Joined as` |
| `/trips/<token>/edit` | today's trip settings form: heading `Trip settings`, its fields, errors, `Save changes`; success goes to `/trips/<token>` |
| Currency change confirmation | `Change the trip currency?`, button `Change currency`, `Cancel`; `Your trip currency will change from JPY to SGD.` and `The trip's saved exchange rates will be cleared for everyone, and the old budget will not carry over.` The shared panel has these two sentences only (no third one about recorded expenses) |
| Details save failed (no confirmed code) | alert `The trip details could not be saved. ` + the failure's message; typed values stay. A save sent from the confirmation panel keeps the panel open with the alert in it |
| `trip-currency-fixed` on save | its sentence as an alert on the form, panel closed, typed values stay |
| `trip-currency-changed` on either screen | its sentence as an alert; `reloadStale()`; saving is disabled until the fresh data is in; the form restarts from it |
| `/trips/<token>/rates` | heading `Exchange rates`; the card as in Settings today: `Currency`, `Rate (1 USD = ? JPY)` holding the saved rate, `Save exchange rate`, `Exchange rate saved.`, `No other currencies recorded yet.`, the messages of `validateExchangeRateInput` (nothing sent) |
| Rate save failed (no confirmed code) | alert `The rate could not be saved. ` + the failure's message; typed value stays |
| Rate warning | a `ConfirmPanel` that replaces the `Currency` select, the rate field and `Save exchange rate`; the card's heading stays. `Recalculate balances?`, `A payment has already been settled on this trip. Saving 1 USD = 140 JPY recalculates the balances.` (the rate as typed, trimmed), buttons `Save new rate`, `Cancel`. `Cancel` sends nothing and brings the form back with the same currency and typed text. Any answer to `Save new rate`, success or failure, closes the panel and shows its message on the form |
| Balances, incomplete | link `Enter exchange rates` to the rates screen, outside the status notice |

Both new screens load through `useSharedTrip` with `TripLoadState` (headings `Trip settings` and `Exchange rates`): a failed read shows its `Retry` (no reload), an
overtaken read changes nothing, removal and deletion show the existing sentences and forget what is proved gone. A
refused write goes to `reportFailure` first. A successful rate save shows the reply's list through `setData`.

### Shared pieces

- `lib/tripAccess.ts`: `actorOf(member: TripMember): string`; `toTripDetails` becomes `async (client, trip) => Promise<SharedTripDetails>` and takes the name from `loadTripPeople(...).actorName`. It is the one builder of details.
- `lib/tripLedger.ts`: `hasSettlement(client, tripId): Promise<boolean>`, used by the rate `PUT`; `isCurrencyFixed(client, tripId): Promise<boolean>` (any expense row, or `hasSettlement`); `loadTripRates(client, trip): Promise<TripRates>`, used by both rate handlers. All new `expense` and `settlement` reads stay in this file (design B7, B8).
- `lib/currency.ts`: `getCurrenciesNeedingRates` takes `{ currency: string }[]`; `loadTripRates` passes it the expenses and the saved rates, so the list is filtered and sorted in one place.
- `lib/trip.ts`: the "ask before a currency change" check of `submitTripEdit` becomes an exported function that it and the shared save both use.
- `lib/sharedTrip.ts`: the shared details save: `validateTripForm`, that check, then the `PATCH`.
- `lib/sharedRates.ts`: `fetchTripRates(tripId, auth)` and `saveTripRate(tripId, auth, body)` over `tripRequest`.
- `components/TripEditForm.tsx`: the one details form; its submit, confirmation texts, new-trip link and disabled state are props. The solo page passes today's behaviour (`submitTripEdit` with storage, then "/").
- `components/RateEditor.tsx`: the one rate card for solo and shared. Given the currencies, the trip currency, each saved rate and hint, and a `save(currency, rateInput, confirmed)` whose outcome is saved, refused with a message, or needs confirmation (never for solo). It owns the input, the messages, the `ConfirmPanel` and `useSubmitOnce`.
- Reused: `ConfirmPanel`, `CountryField`, `BudgetField`, `DateField`, `changeTripCountry`, `getTripFormValues`, `loadTrip`, `parseTripInput`, `formatMoney`, `readBody`, `readText`, `readAmount`, `TRIP_SCREENS`.

### Must not

No new dependency, environment variable or storage key. No second rate card, details form, loader or refusal text. No
DOM moved by hand, patched browser globals or module-level state shared between components. Solo trip storage is never
written from a `/trips/` screen.

## 4. Test rows

"Trip T" is created through `POST /api/trips`: Japan, JPY, 2027-03-01 to 2027-03-05, `creatorName` "Mei", no budget;
"Sam" joins it. "Mei's device" holds it in `createdTrips`, "Sam's device" in `joinedTrips`. "USD dinner" is an expense
of USD 30 paid by Mei, split USD 15 each between Mei and Sam. "Settled" is a settlement POST from Sam to Mei of 1000.
Database checks and writes use `localDatabase()`.

| ID | Scenario | Method | Start | Action | Expected |
| --- | --- | --- | --- | --- | --- |
| E2E-01 | Creator changes the dates and budget | e2e | T; both devices | Mei follows "Edit trip details", sets end 2027-03-08 and budget 200000, "Save changes"; then Sam opens the trip | Both trip pages: URL `/trips/<token>`, "2027-03-01 to 2027-03-08", "8 days", "Budget: JPY 200000", "Details last edited by Mei." |
| E2E-02 | An invalid value is refused | e2e | T; Mei on the edit screen | End 2027-02-28, save; then end 2027-03-05 and budget "0", save | First "End date cannot be earlier than the start date." with the field still 2027-02-28; then "Enter a budget greater than 0." with "0" still there; no PATCH sent; `GET /api/trips/[id]` unchanged |
| E2E-03 | Refused writes | e2e | T; a second trip U; "Kim" joined T and was removed | `PATCH` T: Mei with end 2027-02-28; Mei with budget 0; Sam with a valid change; then the same with Kim's token, U's creator token and no token | 400 "Invalid trip data." twice; Sam 403 exactly `{ error: "Not authorized." }`; the other three 403 code `not-a-member`; the trip still equals its first reading, without `editedByName` |
| E2E-04 | A member cannot change the trip details | e2e | T with budget 1000; Sam's device | Sam opens the trip, then types the `/edit` address | Trip page shows Japan, "2027-03-01 to 2027-03-05", "Budget: JPY 1000" and no "Edit trip details" link; the address ends on `/trips/<token>` and no "Trip settings" heading shows |
| E2E-05 | Currency change before any expense | e2e | T with budget 200000; a USD rate 150 PUT by Mei; Mei on the edit screen | Choose Singapore, "Save changes", "Cancel", "Save changes"; with `PATCH` aborted, "Change currency"; lift the abort, "Change currency" | Budget field empties on choosing; the panel has no "Expenses you have already recorded keep their own currency."; after Cancel the server is unchanged; after the aborted send the panel is still open with the alert "The trip details could not be saved. Could not reach the server. Check your connection and try again."; at the end both members' trip pages show "Singapore" and "Currency: SGD" with no "Budget:" line, and the trip has 0 rate rows |
| E2E-06 | The trip currency is fixed | e2e | T with budget 200000 and a USD rate 150; Mei on the edit screen | Sam POSTs a JPY 1000 expense; Mei chooses Singapore, saves, "Change currency" | Alert "The trip currency cannot change once an expense exists."; the select still says Singapore; server: Japan, JPY, 200000, one rate of 150 |
| E2E-07 | Same currency stays editable | e2e | A France (EUR) trip, 2027-03-01 to 2027-03-05, budget 500, with one EUR 20 expense the creator paid and owes | Creator `PATCH`es `{ destinationCountry: "Germany", startDate: "2027-03-01", endDate: "2027-03-08", fromCurrency: "EUR" }`; then the same body with "Japan" | First 200: Germany, EUR, end 2027-03-08, no `budget`; second 409 `trip-currency-fixed` |
| E2E-08 | A lost reply is sent again | e2e | T, no expense | `PATCH` to Singapore with `fromCurrency` "JPY", the identical request again, then France with `fromCurrency` "JPY" | 200, 200 with the same body, 409 `trip-currency-changed`; currency SGD |
| E2E-09 | A stale edit screen | e2e | T; Mei on the edit screen | Another request changes T to Singapore; Mei sets end 2027-03-09 and saves | Alert "The trip currency has changed. Nothing was saved."; the form then shows Singapore and end 2027-03-05; stored end unchanged |
| E2E-10 | A details save that fails | e2e | T; Mei on the edit screen; `PATCH` aborted | Set budget 5000, save; lift the abort, save | First the alert "The trip details could not be saved. Could not reach the server. Check your connection and try again." with 5000 in the field; then the trip page with "Budget: JPY 5000" |
| E2E-11 | The edit screen cannot load | e2e | T; Mei's device; `GET /api/trips/<id>` aborted | Open `/edit`; lift the abort; "Retry" | "This trip could not be loaded. Could not reach the server." and "Retry"; then the form with end 2027-03-05, without a page reload |
| E2E-12 | An older creator's private data stays | e2e | A device with a solo Japan trip, one expense, one saved rate, and `sharedTripLink` for T (no `createdTrips`) | `/settings`, "Edit trip details", set budget 7000, save | T's budget is 7000; the stored solo trip, expenses and exchange rates are byte-for-byte as before |
| E2E-14 | A new member sees the change | e2e | T with end 2027-03-08 and budget 200000 set by `PATCH` | A new device joins through `/join/<shareToken>` as "Ana" | The page shows "8 days", "Budget: JPY 200000", "Details last edited by Mei."; the stored `joinedTrips` entry's `trip` has exactly `id`, `destinationCountry`, `currency`, `startDate`, `endDate` |
| E2E-20 | Rates list | e2e | T with USD dinner and a JPY expense; a second trip V with no expense | Member `GET exchange-rates` on both | T: exactly `{ tripCurrency: "JPY", rates: [{ currency: "USD", rate: null }] }`; V: `rates: []` |
| E2E-21 | A member's rate completes the balances | e2e | T with USD dinner | Sam `PUT`s USD 150 with `tripCurrency` "JPY"; Mei reads rates and balances | 200; rates `[{ currency: "USD", rate: 150, setByName: "Sam" }]`; balances complete, one line Sam owes Mei 2250 |
| E2E-22 | Non-members read and save nothing | e2e | T with USD rate 150; "Kim" joined and was removed | `GET` and `PUT` (rate 1) with Kim's token and with none | All 403 code `not-a-member`, no rate or currency in any body; the stored rate is 150 |
| E2E-23 | A currency the trip no longer uses | e2e | T with USD rate 150, no expense; then `PATCH`ed to Singapore | Sam `PUT`s USD 160 with `tripCurrency` "JPY"; then reads | 409 `trip-currency-changed`; `tripCurrency` "SGD", `rates: []` |
| E2E-24 | Rate change after a settlement | e2e | T with USD dinner, Sam's rate 150, settled | Mei `PUT`s 140; then 150; then 140 with `confirmed: true`; then EUR 160 | 409 `rate-needs-confirmation`, rate still 150; 200 with `setByName` "Sam"; 200 with 140 and "Mei"; 409 `rate-needs-confirmation` and no EUR rate |
| E2E-30 | A member's rate completes the balances | e2e | T with USD dinner; both devices | Sam opens balances, "Enter exchange rates", types 150, "Save exchange rate"; returns to balances; Mei opens balances and rates | Before: "Missing a rate for USD." After: "Exchange rate saved.", "Set by Sam."; both balances show "Sam owes Mei" with "JPY 2250.00"; Mei's rate screen shows 150 and "Set by Sam." |
| E2E-31 | Rates before another currency | e2e | T with one JPY expense; Sam's device | Sam follows "Exchange rates" on the trip page | "No other currencies recorded yet."; no "Save exchange rate" button |
| E2E-32 | An invalid rate is refused | e2e | T with USD dinner; Sam on the rates screen | Save "0"; then "abc" | Each time "Enter an exchange rate greater than 0." with the typed text kept; no PUT sent; no rate row |
| E2E-33 | A rate for a currency no longer used | e2e | T with USD rate 150, no expense; Sam on the rates screen | Mei `PATCH`es to Singapore; Sam types 160 and saves | Alert "The trip currency has changed. Nothing was saved."; then "No other currencies recorded yet."; no rate row |
| E2E-34 | The settlement warning | e2e | T with USD dinner, rate 150, settled; Sam on the rates screen | Type "140.50", save, "Cancel"; save, "Save new rate" | The "Recalculate balances?" panel with "A payment has already been settled on this trip. Saving 1 USD = 140.50 JPY recalculates the balances." and neither the rate field nor "Save exchange rate"; after Cancel the field says 140.50 and the stored rate is 150; at the end no panel, "Exchange rate saved.", stored 140.5 |
| E2E-35 | A rate save that fails | e2e | T with USD dinner; Sam on the rates screen; `PUT` aborted | Type 150, save; lift the abort, save | First the alert "The rate could not be saved. Could not reach the server. Check your connection and try again." with 150 kept; then "Exchange rate saved."; exactly one USD rate row |
| E2E-36 | The rates screen cannot load | e2e | T with USD dinner; Sam's device; the rates `GET` aborted | Open `/rates`; lift the abort; "Retry" | "This trip could not be loaded. Could not reach the server." and "Retry"; then the field "Rate (1 USD = ? JPY)" |
| E2E-37 | A removed member on the screen | e2e | T with USD dinner; Sam on the rates screen | Mei removes Sam; Sam types 150 and saves | "You have been removed from this trip."; no rate field; `joinedTrips` is `[]`; no rate row |
| E2E-38 | Records from before read the same | e2e | T created with budget 200000; USD dinner; a USD 150 rate row written to the database without `setBy`; Sam's device | Sam opens the trip, the rates and the balances | "2027-03-01 to 2027-03-05", "5 days", "Budget: JPY 200000", no "Details last edited by"; field 150 and no "Set by"; "JPY 2250.00" |
| E2E-39 | Phone and keyboard | e2e | T with USD dinner; Mei's device; viewport 360×740 | On the rates screen fill the labelled field "0", press Enter; then open the edit screen | The error has role `alert`; on both screens the document is no wider than 360 |

## 8. Steps

### Step 1 — The server takes a creator's change of details and tells every member

- **Tests:** E2E-03, E2E-07, E2E-08, E2E-14
- **Depends on:** none
- **Files:**
  - add `prisma/migrations/20261230010000_add_trip_editors/migration.sql`
  - change `prisma/schema.prisma`
  - change `lib/types.ts`
  - change `lib/tripErrors.ts`
  - change `lib/tripAccess.ts`
  - change `lib/tripLedger.ts`
  - change `app/api/trips/[id]/route.ts`
  - change `app/api/join/membership/[tripId]/route.ts`
  - change `app/api/join/[token]/route.ts`
  - change `lib/join.ts`
  - change `components/JoinTrip.tsx`
  - change `components/SharedTripHome.tsx`
  - add `e2e/keep-trip-details-current.spec.ts`
- **Risk:** high — who may change a trip, the currency lock, and what a device stores.
- **Verify:**
  - `npx playwright test e2e/keep-trip-details-current.spec.ts -g "E2E-03|E2E-07|E2E-08|E2E-14"` → 4 passed
  - `npx playwright test e2e/start-a-shared-trip.spec.ts e2e/keep-trip-access.spec.ts e2e/017-join-a-shared-trip-via-link.spec.ts e2e/shared-money-design.spec.ts e2e/safety-batch-design.spec.ts --workers=1` → all passed
- **Stop-if:** `requireTripCreator` or `withTripLock` cannot be used on the transaction as the settlements route uses them.
- **Notes:** The migration holds both columns. `JoinTrip` shows the reply's details; `joinTrip` stores `summaryOf` of them.

### Step 2 — The creator edits a shared trip on its own screen

- **Tests:** E2E-01, E2E-02, E2E-04, E2E-05, E2E-06, E2E-09, E2E-10, E2E-11, E2E-12
- **Depends on:** Step 1
- **Files:**
  - change `lib/trip.ts`
  - change `lib/sharedTrip.ts`
  - change `lib/tripScreens.ts`
  - change `components/TripEditForm.tsx`
  - add `components/SharedTripEdit.tsx`
  - change `app/trip/edit/page.tsx`
  - add `app/trips/[token]/edit/page.tsx`
  - change `e2e/keep-trip-details-current.spec.ts`
- **Risk:** high — a creator-only screen, and the solo form it shares guards rates and budget on a currency change.
- **Verify:**
  - `npx playwright test e2e/keep-trip-details-current.spec.ts -g "E2E-01|E2E-02|E2E-04|E2E-05|E2E-06|E2E-09|E2E-10|E2E-11|E2E-12"` → 9 passed
  - `npx playwright test e2e/safe-country-change.spec.ts e2e/start-a-shared-trip.spec.ts e2e/016-generate-shareable-trip-link.spec.ts e2e/safety-batch-acceptance.spec.ts e2e/redesign.spec.ts --workers=1` → all passed
- **Stop-if:** the solo form cannot take `submitTripEdit` as its `submit` without changing what it does.
- **Notes:** `SharedTripEdit` accepts only a creator through `useSharedTrip`'s `accept`, loads with `loadTrip`, and keys the form by the loaded currency. `app/trip/edit/page.tsx` reads the trip with `useStoredOnce(getTrip)` in place of its own store.

### Step 3 — The server lists a trip's rates and guards each rate write

- **Tests:** E2E-20, E2E-21, E2E-22, E2E-23, E2E-24
- **Depends on:** Step 1
- **Files:**
  - change `lib/types.ts`
  - change `lib/tripErrors.ts`
  - change `lib/tripLedger.ts`
  - change `lib/currency.ts`
  - change `app/api/trips/[id]/exchange-rates/route.ts`
  - change `e2e/keep-trip-details-current.spec.ts`
- **Risk:** high — implements the lock-and-guard fact of impact.md for rates.
- **Verify:**
  - `npx playwright test e2e/keep-trip-details-current.spec.ts -g "E2E-2[0-4]"` → 5 passed
  - `npx playwright test e2e/021-view-trip-balances.spec.ts e2e/record-shared-money-once.spec.ts e2e/keep-trip-access.spec.ts e2e/safety-batch-acceptance.spec.ts e2e/shared-money-design.spec.ts --workers=1` → all passed
- **Stop-if:** an older spec changes a saved rate after a settlement without `confirmed`, or a client file already calls the rate `PUT`.

### Step 4 — Members read and set rates on their own screen

- **Tests:** E2E-30, E2E-31, E2E-32, E2E-33, E2E-34, E2E-35, E2E-36, E2E-37, E2E-38, E2E-39
- **Depends on:** Steps 2 and 3
- **Files:**
  - add `lib/sharedRates.ts`
  - add `components/RateEditor.tsx`
  - add `components/SharedExchangeRates.tsx`
  - change `components/ExchangeRateForm.tsx`
  - add `app/trips/[token]/rates/page.tsx`
  - change `lib/tripScreens.ts`
  - change `components/TripBalances.tsx`
  - change `REFERENCE.md`
  - change `e2e/keep-trip-details-current.spec.ts`
- **Risk:** low — screens over routes Step 3 guards; the solo card moves and is held by existing specs.
- **Verify:**
  - `npx playwright test e2e/keep-trip-details-current.spec.ts -g "E2E-3[0-9]"` → 10 passed
  - `npx playwright test e2e/safe-country-change.spec.ts e2e/safety-batch-acceptance.spec.ts e2e/safety-batch-thermos-b3.spec.ts e2e/safety-batch-thermos-b4.spec.ts e2e/021-view-trip-balances.spec.ts e2e/022-settle-up-a-balance.spec.ts --workers=1` → all passed
- **Stop-if:** `submitExchangeRate` cannot serve as the solo wrapper's `save` unchanged.
- **Notes:** `ExchangeRateForm` becomes the solo wrapper over `RateEditor`, with today's texts. The currency-changed alert lives in `SharedExchangeRates`, so it survives the card restarting. `REFERENCE.md` records the two screens, the new routes and modules, and the two columns.
