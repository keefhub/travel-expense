# A New Currency Never Reuses Old Money — Feature Specification

> Story: [story.md](story.md). Impact: [impact.md](impact.md). Design: docs/requirements/safety-batch-design.md.
> Version 2 · 2026-12-29

## 1. Scenarios

The story's Gherkin scenarios are the acceptance criteria. They are not copied here; each is named and given the
test rows that prove it.

| Scenario (story.md) | Test rows |
| --- | --- |
| Traveller confirms a country with another currency | E2E-01, E2E-11, E2E-12, E2E-14, E2E-15, E2E-16, E2E-17, E2E-18 |
| Traveller is asked for the budget again in the new currency | E2E-02, E2E-03, E2E-07 |
| Traveller cancels the currency change | E2E-04, E2E-05 |
| Traveller changes to a country with the same currency | E2E-06, E2E-13 |
| The device cannot save a confirmed currency change | E2E-08, E2E-09, E2E-10 |
| A rate typed before the currency changed elsewhere is not saved | E2E-19, E2E-20, E2E-21, E2E-22 |

## 2. Decisions

- D1 — A currency change is confirmed, clears every saved exchange rate (one for the new currency too) and does not carry the old budget over; recorded expenses keep their own currency. A same-currency change keeps rates and budget. [human: intent §2.4]
- D2 — The confirmation appears whenever the chosen country's currency differs from the saved one, even with nothing to lose. [auto]
- D3 — Choosing another currency empties the budget field at once; returning to the currency of the trip the screen opened with puts that budget back. The budget stays optional, and an invalid one is refused before any confirmation. [auto]
- D4 — Cancel, reload or leaving saves nothing; after Cancel the form keeps what was chosen. [auto]
- D5 — The comparison is with the trip as saved at the moment of saving. A confirmation covers one exact pair of currencies; if the saved currency has changed meanwhile, the new pair is asked. [auto]
- D6 — A screen left open may save its own country and budget after confirming: the budget it holds was entered in that country's currency, so nothing is relabelled. Same-currency saves stay last-write-wins, as today. [auto]
- D7 — Rates are cleared before the trip is written, so a half-failed save may lose rates but never pairs an old rate or budget with the new currency. [auto]
- D8 — When the saved trip cannot be read (storage refuses writes), trip settings compare with the trip the screen opened with, so the traveller is still asked and then told the save failed. [auto]
- D9 — Changing back is another currency change: it asks again and brings nothing back. [auto]
- D10 — A creator of a shared trip gets the same confirmation for the local copy and nothing is sent to the server. Their shared expense form then starts on the new local currency, which is visible and stored with each expense, so it is left as is. [auto]
- D11 — A rate is refused when the saved trip's currency is not the one on screen, or the trip is gone; the screen stays and says to reload. [auto]
- D12 — Trips, expenses and rates already on the device load as before; nothing is cleared until a change is confirmed. [human: intent §5]
- D13 — Tapping confirm twice makes the change once; a same-currency country already saved from another tab is not asked again. [auto]
- D14 — The confirmation is the app's `ConfirmPanel` in place of the form, in the danger tone; the work is on the device, so it needs no connection and reads the same however many expenses exist. [auto]
- D15 — Features 002 and 007 are amended for the confirmation and the refused rate. [auto]
- D16 — A first-run form left open in a second tab since before any trip existed is not covered: submitting it replaces the trip without asking and keeps rates saved meanwhile, which can then sit beside another currency; it needs two such tabs and is not the trip settings path the story changes. [auto: narrows intent §5]

## 3. Contract

No stored shape or key changes.

### Visible text

Confirmation (`USD` and `JPY` stand for the saved and chosen currency codes):

- Heading (level 1): `Change the trip currency?`
- `Your trip currency will change from USD to JPY.`
- `Your saved exchange rates will be cleared, and the old budget will not carry over.`
- `Expenses you have already recorded keep their own currency.`
- Buttons: `Change currency` and `Cancel`.

A failed confirmed save shows `SAVE_ERROR_MESSAGE` (`lib/storage.ts`) in the panel.

Budget hint under the field, only while the chosen country's currency differs from that of the trip the screen opened
with: `Enter the budget in JPY.` It is the field's `aria-describedby` text; a budget error replaces it, as `DateField`
does. With no country chosen there is no hint. The label stays `Budget (optional)`.

Refused rate (`role="alert"`, in the rate form):
`The trip currency has changed, so this rate was not saved. Reload the page to enter a rate for the new currency.`

### Shared pieces

Reused: `components/ConfirmPanel.tsx` (`title`, `headingLevel`, `children`, `confirmLabel`, `tone`, `pending`,
`error`, `onConfirm`, `onCancel`); `hooks/useSubmitOnce.ts` (`run(task)` answering `"done"` or `"again"`);
`getTripFormValues`, `validateTripForm` and the trip builder `submitTripSetup` already uses (`lib/trip.ts`);
`getCurrencyForCountry`; `validateExchangeRateInput` and `setExchangeRate` (`lib/currency.ts`).

New in `lib/trip.ts`:

```ts
changeTripCountry(values: TripFormValues, country: string, openedTrip: Trip): TripFormValues

type CurrencyChange = { from: string; to: string };
type SubmitTripEditResult =
  | SubmitTripResult
  | ({ status: "needs-currency-confirmation" } & CurrencyChange);

submitTripEdit(values: TripFormValues, confirmed: CurrencyChange | null, deps: {
  getSavedTrip: () => Trip;
  getCurrencyForCountry: (country: string) => string | null;
  saveTrip: (trip: Trip) => SaveResult;
  saveExchangeRates: (rates: ExchangeRate[]) => SaveResult;
}): SubmitTripEditResult
```

`changeTripCountry` sets the country. If the currency of the new choice equals that of the old one, the budget is left
alone; otherwise it becomes the opened trip's budget when the new currency is the opened trip's, else empty. No
country counts as its own currency.

`submitTripEdit`, in order: validate (`invalid`); read the saved trip; if its currency equals the chosen one, save the
trip only; else, unless `confirmed` has exactly this `from` and `to`, answer `needs-currency-confirmation` and write
nothing; else save empty rates, stop on failure (`storage-error`), then save the trip with its new budget in one write.

`TripEditForm` passes `getSavedTrip: () => getTrip() ?? trip`. The form submit and the confirm button share one
`useSubmitOnce`: a save answers `"done"` and goes to `/`; every other outcome answers `"again"`. The confirmation and
its error are React state beside the form values, so Cancel returns to the form as it was, with the error cleared. A
new `needs-currency-confirmation` while confirming updates the panel's codes and clears its error.

New in `lib/currency.ts`:

```ts
type SubmitRateResult =
  | { status: "invalid"; error: string }
  | { status: "currency-changed" }
  | { status: "storage-error"; error: string }
  | { status: "saved" };

submitExchangeRate(currency: string, rateInput: string, shownTripCurrency: string, deps: {
  getSavedTripCurrency: () => string | null;
  getExchangeRates: () => ExchangeRate[];
  saveExchangeRates: (rates: ExchangeRate[]) => SaveResult;
}): SubmitRateResult
```

In order: `validateExchangeRateInput`; `currency-changed` when the saved currency is not `shownTripCurrency`; then
save. `ExchangeRateForm` passes `getSavedTripCurrency` answering `getTrip()`'s currency (null without a trip) while
`isStorageAvailable()`, and the shown currency otherwise, so broken storage still shows the storage sentence. Every
outcome but `saved` clears `Exchange rate saved.` and keeps what was typed. `lib/currency.ts` takes its storage
functions through `deps` and imports only types.

### Must not

No new route, request, dependency, environment variable, storage key or stored shape; `lib/storage.ts` is unchanged.
No `window.confirm`, no DOM manipulation, no patched browser globals, no `storage` event listener, no module-level
mutable state.

## 4. Test rows

Fixtures, seeded once per context (a reload or later `goto` does not seed again). All trips run 2026-01-01 to
2026-01-10. **U**: United States, USD, budget 2000. **X**: expenses of 50 USD (location `Boston`) and 3000 JPY
(location `Osaka`), category `Food`, `Cash`, dated 2026-01-02. **R**: rates `[{JPY, 0.0067}]`. **F**: France, EUR,
budget 1500, rates `[{USD, 0.9}]`. "Choose Japan" means selecting it under `Destination country` on `/trip/edit`;
"save" is `Save changes`. "Unchanged" means the stored trip and rates equal what was seeded.

| ID | Scenario | Method | Start | Action | Expected |
| --- | --- | --- | --- | --- | --- |
| E2E-01 | Traveller confirms | e2e | U, X, R | Choose Japan, save, read the panel, `Change currency` | Panel has the heading and the three sentences with USD and JPY; then `/`; stored trip is Japan, JPY, without a `budget` key; stored rates `[]`; the first line under `Total spending` is `JPY 3000.00`; `Converted total is incomplete. Missing a rate for USD.`; no `Budget` heading; recent rows show `USD 50.00` and `JPY 3000.00`; on `/settings` the field `Rate (1 USD = ? JPY)` is empty |
| E2E-02 | Asked for the budget again | e2e | U | Choose Japan; read the field; enter 300000, save, confirm | Field empty with accessible description `Enter the budget in JPY.`; home shows `Budget: JPY 300000.00` |
| E2E-03 | Asked for the budget again | e2e | U | Choose Japan; choose United States; choose France, type 100, choose Germany; choose Japan | Budget empty; then `2000` with no hint; then still `100` with `Enter the budget in EUR.`; then empty |
| E2E-04 | Cancels | e2e | U, `[{JPY, 0.0067}]` | Choose Japan, enter 300000, save, `Cancel`; then reload | Form shows Japan and 300000; unchanged, before and after the reload, which shows United States and 2000 |
| E2E-05 | Cancels | e2e | U without budget, no expenses or rates | Choose Japan, save; reload while the panel is up | The panel appeared; after reload the form shows United States; unchanged |
| E2E-06 | Same currency | e2e | F | Title carries `[guard]`. Choose Germany, save | `/` with no confirmation; stored Germany, EUR, budget 1500; rates still `[{USD, 0.9}]` |
| E2E-07 | Asked for the budget again | e2e | U | Choose Japan, enter 0, save; then empty the field, save, confirm | First: `Enter a budget greater than 0.`, no heading `Change the trip currency?`, unchanged. Then: stored Japan without a `budget` key |
| E2E-08 | Cannot save | e2e | U, X, R; after `/trip/edit` has loaded, `Storage.prototype.setItem` is made to throw | Choose Japan, save, confirm; then reload and open `/` | Panel shows the storage sentence, address stays `/trip/edit`; unchanged; home shows `Budget: USD 2000.00` and no text `JPY 2000.00` or `JPY 50.00` |
| E2E-09 | Cannot save | e2e | U, R; after load, `setItem` throws for `travel-expense:trip` only | Choose Japan, save, confirm | Storage sentence in the panel; stored trip unchanged; stored rates `[]` |
| E2E-10 | Cannot save | e2e | U, R; after load, `setItem` throws for `travel-expense:exchange-rates` only | Choose Japan, save, confirm | Storage sentence in the panel; unchanged |
| E2E-11 | Traveller confirms | e2e | U, R | With `/trip/edit` loaded, set the stored trip to Japan, JPY, no budget; save the untouched form; confirm | Panel reads `from JPY to USD`; then stored United States, USD, budget 2000, rates `[]` |
| E2E-12 | Traveller confirms | e2e | U, R | Choose Japan, save; set the stored trip to Thailand, THB; `Change currency`; then `Change currency` again | After the first tap the panel reads `from THB to JPY`, stored trip still Thailand and rates unchanged; after the second, Japan and rates `[]` |
| E2E-13 | Same currency | e2e | U | Title carries `[guard]`. With `/trip/edit` loaded, set the stored trip to Japan, JPY and rates to `[{USD, 150}]`; choose Japan, save | `/` with no confirmation; rates still `[{USD, 150}]` |
| E2E-14 | Traveller confirms | e2e | U, R | Choose Japan, save; count writes of the trip key, then click `Change currency` twice within one script tick | Exactly one trip write; stored Japan |
| E2E-15 | Traveller confirms | e2e | U, R | Choose Japan, save, confirm; open `/trip/edit` again, choose United States, read the budget field, save, confirm | Field empty with accessible description `Enter the budget in USD.`; the panel reads `from JPY to USD`; then stored United States, USD, without a `budget` key, rates `[]` |
| E2E-16 | Traveller confirms | e2e | U plus a shared trip link `{tripId:"t1", shareToken:"s1", creatorToken:"c1"}` | Record non-GET requests to `/api/`; choose Japan, save, confirm | Stored Japan; stored link equals the seed; no such request |
| E2E-17 | Traveller confirms | e2e | U, viewport 375 × 667 | Choose Japan, save; focus `Cancel` and press Enter; save; focus `Change currency` and press Enter | Panel sentences are inside a `role="alert"`, the page is no wider than 375; first Enter returns the form, second lands on `/` |
| E2E-18 | Traveller confirms | e2e | U, R | Choose Japan, save, `Cancel`; choose France, save | Second panel reads `from USD to EUR`; unchanged |
| E2E-19 | Outdated rate | e2e | United States trip, one 20 EUR expense; page A on `/settings` with `Rate (1 EUR = ? USD)` | A types 1.10; page B of the same context changes the trip to Japan and confirms; A taps `Save exchange rate` | The refused-rate sentence; no `Exchange rate saved.`; A's field still 1.10; stored rates `[]` |
| E2E-20 | Outdated rate | e2e | France trip, one 20 USD expense, on `/settings` | Title carries `[guard]`. Set the stored trip to Germany, EUR; type 0.9, save | `Exchange rate saved.`; stored rates `[{USD, 0.9}]` |
| E2E-21 | Outdated rate | e2e | United States trip, one 20 EUR expense, on `/settings` | Remove the stored trip; type 1.10, save | The refused-rate sentence; no stored rate |
| E2E-22 | Outdated rate | e2e | As E2E-21 | Title carries `[guard]`. Make `setItem` throw; type 1.10, save | The storage sentence, not the refused-rate one |

## 8. Steps

### Step 1 — A currency change is confirmed and takes no rate or budget with it

- **Tests:** E2E-01, E2E-02, E2E-03, E2E-04, E2E-05, E2E-06, E2E-07, E2E-08, E2E-09, E2E-10, E2E-11, E2E-12, E2E-13, E2E-14, E2E-15, E2E-16, E2E-17, E2E-18
- **Depends on:** none
- **Files:**
  - change `lib/trip.ts`
  - change `components/TripEditForm.tsx`
  - change `features/002.edit-active-trip.md`
  - add `e2e/safe-country-change.spec.ts`
- **Risk:** high — `lib/trip.ts`, and it implements the "rates cleared first, then one trip write" safety fact.
- **Verify:**
  - `npx playwright test e2e/safe-country-change.spec.ts -g "E2E-0[1-9]|E2E-1[0-8]"` → 18 passed
  - `npx playwright test e2e/016-generate-shareable-trip-link.spec.ts` → all pass, unchanged
- **Stop-if:** something besides trip settings, first-run setup and New trip writes the trip's currency.
- **Notes:** Build on `ConfirmPanel`, `useSubmitOnce` and the existing private trip builder in `lib/trip.ts`; do not copy any of them. The panel replaces the form through React state; the values stay in `TripEditForm`. In feature 002 add a note under the Gherkin: a country with another currency needs a confirmation, clears exchange rates and asks for the budget again.

### Step 2 — A rate typed for an old currency is not saved

- **Tests:** E2E-19, E2E-20, E2E-21, E2E-22
- **Depends on:** Step 1
- **Files:**
  - change `lib/currency.ts`
  - change `components/ExchangeRateForm.tsx`
  - change `features/007.exchange-rate-management.md`
  - change `REFERENCE.md`
  - change `e2e/safe-country-change.spec.ts`
- **Risk:** high — implements the "rate stored only while the currency shown is the saved one" safety fact.
- **Verify:**
  - `npx playwright test e2e/safe-country-change.spec.ts -g "E2E-19|E2E-2[0-2]"` → 4 passed
- **Stop-if:** the rate form is not the only screen that stores an exchange rate on the device.
- **Notes:** Move the form's validate-and-save into `submitExchangeRate`; keep no second copy. In feature 007 add a note: a rate is refused when the trip currency has changed since the screen opened. In `REFERENCE.md` update the lines for `lib/trip.ts`, `lib/currency.ts`, `TripEditForm.tsx` and `ExchangeRateForm.tsx`.

### Step 3 — thermos fix (B3): A first-run form never replaces a saved trip

- **Tests:** none
- **Depends on:** Step 2
- **Files:**
  - change `lib/trip.ts`
  - change `components/TripSetupForm.tsx`
  - change `REFERENCE.md`
  - add `e2e/safety-batch-thermos-b3.spec.ts`
- **Risk:** high — a form left open from before a trip existed must not replace that trip and leave its rates beside another currency.
- **Verify:**
  - `npm run typecheck` → passes
  - `npm run lint:new` → passes
  - `npx playwright test e2e/safety-batch-thermos-b3.spec.ts --workers=1` → 2 passed
  - `npx playwright test e2e/safe-country-change.spec.ts e2e/warn-before-affecting-friends.spec.ts e2e/016-generate-shareable-trip-link.spec.ts e2e/safety-batch-acceptance.spec.ts --workers=1` → all passed
- **Stop-if:** `submitTripSetup` has a user other than the default `submit` of `components/TripSetupForm.tsx`, or an existing test needs a change to pass.
- **Notes:** This Step replaces decision D16, and with it the "Not covered (D16)" line of `impact.md`; neither is edited. The rule lives in `submitTripSetup` only, not in the trip builder it shares with `submitTripEdit` and `submitNewTrip`. Reuse `getTrip` from `lib/storage.ts` and the form's existing error alert; add no `storage` listener and no second read in `app/page.tsx`. The new test file is self-contained: it opens `/` with no trip, and storage is changed only after the form is on screen.
- **Done when:**
  - `submitTripSetup` in `lib/trip.ts` takes `getSavedTrip: () => Trip | null` in its `deps` and, for valid values, answers `{ status: "trip-exists" }` without calling `saveTrip` when that returns a trip. Invalid values still answer `invalid`.
  - `lib/trip.ts` types that answer as `SubmitTripSetupResult = SubmitTripResult | { status: "trip-exists" }`, and `SubmitTripResult` itself has no new member.
  - `lib/trip.ts` exports `TRIP_ALREADY_SET_UP_MESSAGE` with exactly `A trip was already set up in another tab. Reload the page to see it.`
  - `components/TripSetupForm.tsx` passes `getTrip` from `lib/storage.ts` as `getSavedTrip` in the deps of `submit`, whose type includes it.
  - On `trip-exists` the form shows that message in its existing `saveError` alert, clears the field errors, keeps every typed value, does not call `onSaved` and answers `"again"`.
  - On that path nothing on the device is written: the stored trip, exchange rates, expenses and shared trip link stay as they were.
  - `submitNewTrip` and `submitTripEdit` do not call `submitTripSetup` or read the new rule, so "New trip" (after its confirmation) and trip settings save as before; `app/trip/new/page.tsx`, `components/TripEditForm.tsx` and `app/page.tsx` are unchanged.
  - With no saved trip, first-run setup saves the trip and calls `onSaved` as before.
  - The `trip.ts` and `TripSetupForm.tsx` entries in `REFERENCE.md` say that first-run setup refuses to replace a saved trip.
  - `e2e/safety-batch-thermos-b3.spec.ts` has a test that opens the setup form, fills it, then stores a trip with another currency and a rate, submits, and expects the message in an alert, the typed values still in the form, and the stored trip and rates unchanged.
  - It has a test titled `[guard]` in which no trip is stored and submitting the form creates one.

### Step 4 — thermos fix (B4): The "already set up" message has a way to the saved trip

- **Tests:** none
- **Depends on:** Step 3
- **Files:**
  - change `components/TripSetupForm.tsx`
  - change `REFERENCE.md`
  - add `e2e/safety-batch-thermos-b4.spec.ts`
- **Risk:** high — after that message every submit is refused, so without a way on the form is a dead end until a reload.
- **Verify:**
  - `npm run typecheck` → passes
  - `npm run lint:new` → passes
  - `npx playwright test e2e/safety-batch-thermos-b4.spec.ts --workers=1` → 2 passed
  - `npx playwright test e2e/safety-batch-thermos-b3.spec.ts e2e/safe-country-change.spec.ts e2e/warn-before-affecting-friends.spec.ts e2e/safety-batch-acceptance.spec.ts --workers=1` → all passed, unchanged
- **Stop-if:** `onSaved` of `components/TripSetupForm.tsx`, as `app/page.tsx` passes it, does not show the dashboard without a reload, or an existing test needs a change to pass.
- **Notes:** Reuse the form's `onSaved` prop (`store.setSnapshot` in `app/page.tsx` already swaps the form for the dashboard), `getTrip` from `lib/storage.ts` and the existing `btn-secondary` class. No new prop, component, helper, `storage` listener or `window.location` call. Whether the button shows is React state set from the `trip-exists` status, never read back from the message text. The new test file is self-contained: it opens `/` with no trip, stores the other tab's trip only after the form is on screen, and reaches the message by submitting.
- **Done when:**
  - `components/TripSetupForm.tsx` renders a `type="button"` button labelled exactly `Show the trip`, with the `btn-secondary` class, directly under the `saveError` alert, only while the last submit answered `trip-exists`; a new submit hides it until that answer comes again, without any comparison of message text.
  - Tapping it reads `getTrip()` and, when a trip is saved, calls `onSaved` with that trip; it calls no `submit`, `saveTrip` or other storage write, and no `window.location` or router method.
  - When `getTrip()` answers null, the tap does not call `onSaved`; it hides the message and the button, keeps every typed value, and the form can be submitted again.
  - `TRIP_ALREADY_SET_UP_MESSAGE` in `lib/trip.ts` keeps its text, and `lib/trip.ts`, `app/page.tsx` and `app/trip/new/page.tsx` are unchanged.
  - No other form shows the button: the string `Show the trip` appears in no other file under `app/` or `components/`, and `submitNewTrip`, the `submit` of `/trip/new`, never answers `trip-exists`.
  - Until the button is tapped, the typed values stay in the form.
  - The `TripSetupForm.tsx` entry in `REFERENCE.md` says that the refusal offers "Show the trip".
  - `e2e/safety-batch-thermos-b4.spec.ts` has a test that reaches the message, taps `Show the trip`, and expects the saved trip's dashboard at `/` with no page reload, and the stored trip and rates unchanged.
  - It has a test that reaches the message, removes the stored trip, taps `Show the trip`, submits, and expects the typed trip to be created and its dashboard shown.

## Version history

| Version | Date | Change |
| --- | --- | --- |
| 3 | 2026-12-29 | Step 3 added: thermos fix B3, replacing D16 (no earlier rule, test row, decision or Step changed) |
| 4 | 2026-12-29 | Step 4 added: thermos fix B4, a way out of the "already set up" message (no earlier rule, test row, decision or Step changed) |
