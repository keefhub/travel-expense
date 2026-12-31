# One Kind Of Trip, Old Solo Data Handled Safely — Feature Specification

> Story: [story.md](story.md). Impact: [impact.md](impact.md). Design: [docs/requirements/retire-solo-design.md](../../requirements/retire-solo-design.md).
> Version 2 · 2026-12-30

## 1. Scenarios

The story's Gherkin scenarios are the acceptance criteria.

| Scenario (story.md) | Test rows |
| --- | --- |
| Returning traveller downloads an old solo trip | E2E-01, E2E-02, E2E-08, E2E-09, E2E-20, E2E-21 |
| New visitor is offered only a shared trip | E2E-22, E2E-23 |
| Traveller erases the old trip after confirming | E2E-03, E2E-06, E2E-10, E2E-24 |
| Old trip is kept when the traveller does not confirm | E2E-04 |
| Erasing the old trip keeps the traveller's shared trips | E2E-25, E2E-26, E2E-27 |
| Old records cannot be read are not erased | E2E-05, E2E-07, E2E-28 |
| Traveller follows a saved address of a solo screen | E2E-30, E2E-31, E2E-32, E2E-33, E2E-34 |

## 2. Decisions

- D1 — Solo screens go (dashboard, expense form and details, categories screen and navigation item, trip edit, rate card, solo "Invite friends" card, solo switcher entry and "Own trip" label); the setup form for a shared trip stays. [human: intent §4]
- D2 — The old trip is offered on `/` and on Settings while it is on the device, and never blocks setting up, opening or joining a shared trip. [auto]
- D3 — Downloading is not required before erasing; a separate confirmation says the old trip cannot be recovered. [human: intent §2.4]
- D4 — The CSV is today's solo export (same columns, expenses only, `expenses.csv`), which already guards formulas and shows whole yen, won and dong as intent §8 asks. [auto]
- D5 — "Erase old trip" replaces "Reset app data", and the card's "Download CSV" replaces "Export expenses", on Settings; the theme choice stays. [auto]
- D6 — Erasing removes only the four solo values; every saved access to a shared trip stays, with or without the server. [human: intent §5]
- D7 — A trip shared through the old link stays listed as "Shared trip"; a device that already holds a trip opens `/trips/<token>` for it, never `/`. [auto]
- D8 — An old trip exists when a solo trip or at least one solo expense is stored; categories or rates alone are nothing to offer. [auto]
- D9 — If the trip or expenses value is damaged, or the categories or rates value is damaged while there is an old trip, nothing is erased and no erase or download is offered, as the design sets for `unreadable`; this narrows the CSV offer where the expenses still read but categories or rates do not. [auto: narrows intent §2.4]
- D10 — The stored values are read without a write test, so a full device still offers download and erase; a browser that refuses reads is treated as holding nothing. [auto]
- D11 — With an old trip, `/` stays put under the heading "Home" and shows the card, then the held trips with "New trip", or else the setup form; with none, `/` behaves as today. [auto]
- D12 — With an old trip, the navigation's "Home" leads to `/` unless a shared trip is on screen. [auto]
- D13 — The old addresses `/expenses/new`, `/expenses/<id>`, `/categories` and `/trip/edit` redirect (not permanently) to `/`, which without an old trip forwards to a held trip. [auto]
- D14 — A test is changed or removed only where it asserts a behaviour this goal changes. [human: intent §5]
- D15 — The page description drops "offline-capable", because offline use is a non-goal. [auto]
- D16 — An older test that only used a solo trip as its setting keeps its assertion with the setting moved, and the two tests that count earlier tests get the new counts. [auto]

## 3. Contract

### Data

No key, column or route is added, renamed or removed (design B6). `lib/storage.ts`:

```ts
export interface SoloValues { trip: string | null; expenses: string | null; categories: string | null; exchangeRates: string | null }
export function readSoloValues(): SoloValues | null; // raw strings; null when reading throws. No write test.
export function removeSoloData(): SaveResult;        // removes expenses, categories, exchangeRates, then trip. No write test. A throw is { ok: false }.
```

`lib/oldTrip.ts`:

```ts
export type OldTrip =
  | { status: "none" }
  | { status: "unreadable" }
  | { status: "held"; trip: Trip | null; expenses: Expense[] };
export function readOldTrip(): OldTrip;                 // never throws
export function oldTripCsv(expenses: Expense[]): string; // formatExpensesAsCsv
export function eraseOldTrip(): { ok: true } | { ok: false; reason: "unreadable" | "failed" };
```

`readOldTrip` is the one place that decides what is on the device (D8–D10):

- An absent value, or JSON `null` for the trip, means nothing. A value is damaged when it does not parse, or has the wrong shape: trip = object with strings `destinationCountry`, `currency`, `startDate`, `endDate` and `budget` absent or a number; expenses = array of objects with strings `id`, `currency`, `category`, `date`, `paymentMethod`, `location`, a number `amount`, `description` absent or a string; categories = array of objects with a string `name`; rates = array of objects with a string `currency` and a number `rate`. Extra fields are allowed.
- `unreadable`: trip or expenses damaged; or there is a trip or an expense, and categories or rates are damaged.
- `none`: otherwise, when there is no trip and no expense (or `readSoloValues` is null).

`eraseOldTrip` reads again first: `unreadable` refuses; `none` is `{ ok: true }` and removes nothing; `held` calls `removeSoloData`.

### Visible text

`components/OldTripCard.tsx`, shown on `/` and Settings, nothing at all for `none`:

- Heading (h2) "Old trip".
- `held`: "An old trip is saved on this device only. You can download its expenses, then erase it." With a stored trip also "<destination>, <start> to <end>". Buttons "Download CSV" and "Erase old trip". With no expenses it also shows "It has no expenses to download." and no "Download CSV".
- `unreadable`: "The old trip on this device cannot be read. Nothing has been erased." and no button.
- Dialog (`ConfirmDialog`, tone danger): title "Erase old trip?", confirm "Erase for good", "Cancel". Text, three paragraphs: "The old trip and its expenses are erased from this device and cannot be recovered." · "Its budget, exchange rates and categories are erased too, and are not in the CSV file." · "Your shared trips stay."
- Failure, in the open dialog: "The old trip could not be erased. Try again." An `unreadable` refusal closes the dialog and shows the `unreadable` card.

"Download CSV" reads again when pressed: it downloads what is stored then, and when that is `none` or `unreadable` the card changes and no file is made. Nothing is loaded from the server.

### Screens

- Settings: heading "Settings", the card, then the theme card (no "Trip currency").
- `/` (D11): while an old trip exists, one h1 "Home"; the card; then, when a shared trip is held, `TripEntryList` and the link "New trip" to `/trip/new`; else `TripSetupForm` with its title "Set up your trip" as an h2. After erasing, `/` reads the device again and does what it does with no old trip.
- Navigation: no "Categories". "Home" is the trip on screen, else `/` with an old trip, else the home entry, else `/`. "Add Expense" is `/trips/<token>/expenses/new` for the trip on screen, else for the home entry, else `/`; on `/` only "Home" is marked current.
- Home entry: the newest created trip, else the old link, else the first joined trip.
- Switcher and home list rows: "<destination> — Created" or "— Joined" with the dates; the old link is "Shared trip — Created" with no dates. The switcher marks its current row; on `/` no row is marked.
- Description in `app/layout.tsx`: "A mobile-first travel expense tracker for shared trips, with multi-currency expenses and manual exchange rates."

### Shared pieces

- `csvOf`, `expenseCells`, `formatExpensesAsCsv` (`lib/export.ts`), `downloadCsv(filename, text)` (`lib/download.ts`), `ConfirmDialog` (`components/ConfirmDialog.tsx`), `TripSetupForm`, `ThemeToggle`, `PageSkeleton`, `useStoredOnce`, `useSubmitOnce`, `deviceEntries`, `homeEntry`.
- New `components/TripEntryList.tsx`: the rows now inside `TripSwitcher`, with their name-and-role part, used by the switcher and `/`. It takes entries as props.
- `OldTripCard` holds its own state and takes an optional callback telling its screen that the old trip is gone.

### Must not

- No new route, dependency, API call, storage key or migration. Nothing of the old trip is sent anywhere.
- No component or hook imports `lib/storage` to reach the old trip (design, `lib/oldTrip.ts` is the reader and eraser; `removeSoloData` is named only there and in storage, B7). No module-level mutable state, no patched browser globals, no hand-edited DOM.
- Erasing never touches `sharedTripLink`, `joinedTrips` or `createdTrips`.

## 4. Test rows

Data used below. **O** = stored trip `{Japan, JPY, 2026-03-01, 2026-03-10, budget 100000}`; expenses e1 `{JPY 1200, Food, 2026-03-02, Cash, Tokyo}` and e2 `{SGD 12.5, Food, 2026-03-03, Cash, Changi}`; categories `[{name:"Souvenirs",isDefault:false}]`; rates `[{currency:"SGD",rate:110}]`. **FILE** = byte order mark, then `Date,Category,Currency,Amount,Payment Method,Location,Description`, `2026-03-02,Food,JPY,1200,Cash,Tokyo,`, `2026-03-03,Food,SGD,12.50,Cash,Changi,`, joined by CRLF. **L** = a real trip stored as the old link; **C** a created trip (Thailand); **J** a real trip (Korea) joined as Sam. "Kept" = the four solo values are the same strings as seeded.

| ID | Scenario | Method | Start | Action | Expected |
| --- | --- | --- | --- | --- | --- |
| E2E-01 | Returning traveller downloads an old solo trip | e2e | O | Open `/settings`, press "Download CSV" | Card shows "Japan, 2026-03-01 to 2026-03-10"; a file `expenses.csv` equal to FILE downloads; kept |
| E2E-02 | Returning traveller downloads an old solo trip | e2e | O with one expense only: `{JPY 2000000000, location "=x"}` | Same | Data line is `2026-03-02,Food,JPY,2000000000,Cash,'=x,`; kept |
| E2E-03 | Traveller erases the old trip after confirming | e2e | O, 375×667 | `/settings`, "Erase old trip" | Dialog "Erase old trip?" with the three paragraphs, focus on "Cancel", no horizontal scroll. Then Tab to "Erase for good" and press Enter: the dialog and card are gone, all four keys are absent, and after reload no "Old trip" heading |
| E2E-04 | Old trip is kept when the traveller does not confirm | e2e | O | `/settings`: "Erase old trip" then "Cancel"; again then Escape; again then reload; again then `goto /trip/new` and back | After each, "Old trip" with "Download CSV" is shown and the data is kept |
| E2E-05 | Old records cannot be read are not erased | e2e | (a) expenses raw `{bad`; (b) expenses raw `{"a":1}`; (c) O with rates raw `[{"currency":1}]` | Open `/settings` for each | "The old trip on this device cannot be read. Nothing has been erased."; no "Download CSV" or "Erase old trip" button; kept |
| E2E-06 | Traveller erases the old trip after confirming | e2e | O, `removeItem` throwing only for the expenses key | `/settings`: "Erase old trip", "Erase for good"; then restore `removeItem`, press "Erase for good" again | First: dialog stays with "The old trip could not be erased. Try again.", kept, card still behind. Second: card gone, keys absent |
| E2E-07 | Old records cannot be read are not erased | e2e | O, dialog open | Set expenses raw `{bad`, press "Erase for good" | Dialog closes, the cannot-be-read text shows, trip, categories and rates keys still present |
| E2E-08 | Returning traveller downloads an old solo trip | e2e | O, then `setItem` made to throw before load | Open `/settings` | "Download CSV" and "Erase old trip" are offered |
| E2E-09 | Returning traveller downloads an old solo trip | e2e | (a) expenses e1 only, no trip; (b) trip only, no expenses | `/settings` | (a) "Download CSV" offered, no "Japan," line. (b) "It has no expenses to download.", no "Download CSV", "Erase old trip" works and removes the trip key |
| E2E-10 | Traveller erases the old trip after confirming | e2e | O, `/settings` open in two tabs | (a) Erase in tab 2, then press "Download CSV" in tab 1. (b) Seed again; open the dialog in tab 1, erase in tab 2, then confirm in tab 1 | Tab 1's card disappears with no error; (a) makes no file |
| E2E-20 | Returning traveller downloads an old solo trip | e2e | O, no shared trip | Open `/`, press "Download CSV" | h1 "Home", card, "Set up your trip"; FILE downloads; kept |
| E2E-21 | Returning traveller downloads an old solo trip | e2e | O and J | Open `/` | Stays on `/`; "Add Expense" points to J's form; no link to `/trip/edit`, `/categories` or `/expenses/…`, no "Edit trip", no "Categories" in the navigation; "Korea — Joined" and "New trip" listed; no setup form |
| E2E-22 | New visitor is offered only a shared trip | e2e | empty device | Open `/`, then `/settings` | `/`: setup form; no "Old trip"; no "Categories"; "Add Expense" points to `/`. Settings: theme only, no "Old trip", no "Reset app data", no "Export expenses" |
| E2E-23 | New visitor is offered only a shared trip | e2e | C only | Open `/settings` from C's page | Theme only: no "Reset app data", "Invite friends", "Trip currency" or "Exchange rate" |
| E2E-24 | Traveller erases the old trip after confirming | e2e | O, no shared trip | On `/`, erase and confirm; reload | Only the setup form, h1 "Set up your trip", no "Old trip" |
| E2E-25 | Erasing the old trip keeps the traveller's shared trips | e2e | O, L, J, all `/api/**` aborted | On `/settings`, erase and confirm | Solo keys absent; the stored link and joined strings unchanged |
| E2E-26 | Erasing the old trip keeps the traveller's shared trips | e2e | O, L (with a member Mei), J | On `/`, erase and confirm; use the switcher to open each; on L open "Manage participants" | Lands on L's page; switcher lists "Shared trip — Created" and "Korea — Joined"; both open; on L, Mei's row has "Remove" |
| E2E-27 | Erasing the old trip keeps the traveller's shared trips | e2e | O, L, C | Open `/`; open the switcher | Rows "Shared trip — Created" and "Thailand — Created" only, none "Own trip"; `/join/<L's token>` ends on `/trips/<L's token>` |
| E2E-28 | Old records cannot be read are not erased | e2e | expenses raw `{bad`, trip raw `{}`, J | Open `/`, then the link "Korea — Joined" | The cannot-be-read text, no erase button; J's page opens; expenses raw still `{bad` |
| E2E-29 | Returning traveller downloads an old solo trip | e2e | O and C | Visit `/settings`, press "Home"; then open C's page and press "Settings", "Home" | From Settings "Home" is `/` with the card; on C's page "Home" points to C |
| E2E-30 | Traveller follows a saved address of a solo screen | e2e | O and J | `goto /expenses/new` | URL `/`, card with "Download CSV" |
| E2E-31 | Traveller follows a saved address of a solo screen | e2e | O and J | `goto /expenses/e1` | URL `/`, card with "Download CSV" |
| E2E-32 | Traveller follows a saved address of a solo screen | e2e | O and J | `goto /categories` | URL `/`, card with "Download CSV" |
| E2E-33 | Traveller follows a saved address of a solo screen | e2e | O and J | `goto /trip/edit` | URL `/`, card with "Download CSV" |
| E2E-34 | Traveller follows a saved address of a solo screen | e2e | C only | `goto /expenses/new` | Ends on `/trips/<C's token>`, not on its expense form |
| E2E-35 | Returning traveller downloads an old solo trip | e2e | O, `localStorage` reads throwing | Open `/` | [guard] setup form, no "Old trip" heading |
| E2E-36 | Returning traveller downloads an old solo trip | e2e | Old app's data: O with its category and rate, L, J | Open `/`, `/settings`, then J's row | Card on both with "Download CSV"; "Joined as Sam."; all stored strings unchanged |

## 8. Steps

### Step 1 — Settings offers the old trip for download and confirmed erasing

- **Tests:** E2E-01, E2E-02, E2E-03, E2E-04, E2E-05, E2E-06, E2E-07, E2E-08, E2E-09, E2E-10, E2E-25
- **Depends on:** none
- **Files:**
  - add `lib/oldTrip.ts`
  - add `components/OldTripCard.tsx`
  - change `lib/storage.ts`
  - change `app/settings/page.tsx`
  - add `e2e/retire-solo-mode.spec.ts`
- **Risk:** high — erases data for good; implements the "only the four solo values are removed" safety fact.
- **Verify:**
  - `npx playwright test e2e/retire-solo-mode.spec.ts` → all passed
- **Stop-if:** an expense or trip written by an earlier release can lack a field the Contract's shape check requires.
- **Notes:** Add the card beside what Settings has; "Reset app data" and "Export expenses" leave in Step 2, so no older test breaks here. `removeSoloData` is new; `resetAppData` stays until Step 2. The new spec may use `seedDevice` of `e2e/support/sharedTrips.ts`, writing damaged values with its own init script.

### Step 2 — Solo mode is gone and `/` offers the old trip

- **Tests:** E2E-20, E2E-21, E2E-22, E2E-23, E2E-24, E2E-25, E2E-26, E2E-27, E2E-28, E2E-29, E2E-30, E2E-31, E2E-32, E2E-33, E2E-34, E2E-35, E2E-36
- **Depends on:** Step 1
- **Files:**
  - add `components/TripEntryList.tsx`
  - change `app/page.tsx`
  - change `app/settings/page.tsx`
  - change `app/layout.tsx`
  - change `next.config.ts`
  - change `components/BottomNav.tsx`
  - change `components/TripSwitcher.tsx`
  - change `components/JoinTrip.tsx`
  - change `components/TripSetupForm.tsx`
  - change `components/OldTripCard.tsx`
  - change `components/TripEditForm.tsx`
  - change `lib/deviceTrips.ts`
  - change `lib/tripSwitcher.ts`
  - change `lib/storage.ts`
  - delete `app/categories/page.tsx`
  - delete `app/expenses/new/page.tsx`
  - delete `app/expenses/[id]/page.tsx`
  - delete `app/trip/edit/page.tsx`
  - delete `components/Dashboard.tsx`
  - delete `components/ExpenseForm.tsx`
  - delete `components/ExchangeRateForm.tsx`
  - delete `components/ShareTripLink.tsx`
  - delete `components/ResetAppDataConfirm.tsx`
  - delete `lib/categories.ts`
  - change `e2e/retire-solo-mode.spec.ts`
  - change `e2e/support/sharedTrips.ts`
  - delete `e2e/009-dashboard-show-more.spec.ts`
  - delete `e2e/010-categories.spec.ts`
  - delete `e2e/safe-country-change.spec.ts`
  - delete `e2e/safety-batch-thermos-b1.spec.ts`
  - change `e2e/016-generate-shareable-trip-link.spec.ts`
  - change `e2e/018-switch-between-multiple-trips.spec.ts`
  - change `e2e/020-attribute-an-expense-to-payer-and-split.spec.ts`
  - change `e2e/hand-over-a-trip.spec.ts`
  - change `e2e/keep-trip-access.spec.ts`
  - change `e2e/keep-trip-details-current.spec.ts`
  - change `e2e/patched-framework-fresh-install.spec.ts`
  - change `e2e/redesign.spec.ts`
  - change `e2e/reliable-expense-entry.spec.ts`
  - change `e2e/safety-batch-acceptance.spec.ts`
  - change `e2e/see-trip-dashboard-and-csv.spec.ts`
  - change `e2e/shared-money-acceptance.spec.ts`
  - change `e2e/start-a-shared-trip.spec.ts`
  - change `e2e/warn-before-affecting-friends.spec.ts`
- **Retires:**
  - remove `e2e/009-dashboard-show-more.spec.ts` "with 5 or fewer expenses, no Show more or Show less button renders" — D1
  - remove `e2e/009-dashboard-show-more.spec.ts` "Show more reveals in batches of 10 and Show less collapses back to 5" — D1
  - remove `e2e/010-categories.spec.ts` "lists the six default categories with no rename or delete action" — D1
  - remove `e2e/010-categories.spec.ts` "a custom category offers both rename and delete" — D1
  - remove `e2e/010-categories.spec.ts` "renaming a custom category to a blank name is rejected" — D1
  - remove `e2e/010-categories.spec.ts` "deleting a custom category removes it from the list" — D1
  - remove `e2e/016-generate-shareable-trip-link.spec.ts` "generates a link the first time you invite friends" — D1
  - remove `e2e/016-generate-shareable-trip-link.spec.ts` "reopening the invite action shows the same link" — D1
  - remove `e2e/016-generate-shareable-trip-link.spec.ts` "regenerating shows a new link" — D1
  - remove `e2e/016-generate-shareable-trip-link.spec.ts` "the previous link's token is genuinely replaced after regeneration" — D1
  - remove `e2e/016-generate-shareable-trip-link.spec.ts` "editing trip details keeps the same link" — D1
  - remove `e2e/016-generate-shareable-trip-link.spec.ts` "shows a friendly error when generation fails offline" — D1
  - remove `e2e/016-generate-shareable-trip-link.spec.ts` "shows a friendly error when regeneration fails, keeping the old link" — D1
  - remove `e2e/016-generate-shareable-trip-link.spec.ts` "double-clicking generate issues exactly one request" — D1
  - remove `e2e/016-generate-shareable-trip-link.spec.ts` "the link survives a refresh" — D1
  - remove `e2e/016-generate-shareable-trip-link.spec.ts` "copying the link shows a confirmation and puts it on the clipboard" — D1
  - remove `e2e/018-switch-between-multiple-trips.spec.ts` "selecting my own trip from the switcher returns to my dashboard" — D1
  - remove `e2e/018-switch-between-multiple-trips.spec.ts` "the trip switched away from is still listed after switching" — D1
  - remove `e2e/018-switch-between-multiple-trips.spec.ts` "my own trip survives a refresh" — D1
  - remove `e2e/018-switch-between-multiple-trips.spec.ts` "the switcher labels an unshared local trip Own trip" — D1
  - remove `e2e/018-switch-between-multiple-trips.spec.ts` "switching to my own trip never shows a connectivity message, even offline" — D1
  - remove `e2e/018-switch-between-multiple-trips.spec.ts` "the switcher labels a shared local trip Created" — D7
  - remove `e2e/020-attribute-an-expense-to-payer-and-split.spec.ts` "a solo trip's expense form has no payer or split fields" — D1
  - remove `e2e/hand-over-a-trip.spec.ts` "E2E-22: Settings shows the former owner the current link and no owner actions" — D1
  - remove `e2e/hand-over-a-trip.spec.ts` "E2E-23: Settings shows the current link to a founder who has the trip back" — D1
  - remove `e2e/keep-trip-access.spec.ts` "E2E-17: the creator who opens their own link goes home and joins nothing" — D7
  - replace `e2e/patched-framework-fresh-install.spec.ts` "E2E-02: the app builds and runs on the patched release with no database address" — D1
  - replace `e2e/patched-framework-fresh-install.spec.ts` "E2E-06: a traveller's saved data still loads after the upgrade" — D1
  - remove `e2e/reliable-expense-entry.spec.ts` "E2E-01: a new solo expense starts with the local date early in the morning" — D1
  - remove `e2e/reliable-expense-entry.spec.ts` "E2E-03: a new solo expense starts with the local date late in the evening" — D1
  - remove `e2e/reliable-expense-entry.spec.ts` "E2E-07: the solo form refuses an amount above the limit and saves one equal to it" — D1
  - remove `e2e/reliable-expense-entry.spec.ts` "E2E-10 [guard]: an expense already saved above the limit is still listed and unchanged" — D1
  - remove `e2e/reliable-expense-entry.spec.ts` "E2E-11: tapping Save expense twice on the solo form records one expense" — D1
  - remove `e2e/reliable-expense-entry.spec.ts` "E2E-13: the solo form saves again after the device could not store the expense" — D1
  - remove `e2e/safe-country-change.spec.ts` "E2E-01: confirming a currency change clears rates and budget and keeps expenses" — D1
  - remove `e2e/safe-country-change.spec.ts` "E2E-02: a new currency asks for the budget again" — D1
  - remove `e2e/safe-country-change.spec.ts` "E2E-03: the budget field follows the currency of the chosen country" — D1
  - remove `e2e/safe-country-change.spec.ts` "E2E-04: Cancel saves nothing and keeps what was chosen" — D1
  - remove `e2e/safe-country-change.spec.ts` "E2E-05: reloading while the confirmation is up saves nothing" — D1
  - remove `e2e/safe-country-change.spec.ts` "E2E-06 [guard]: a same-currency country keeps rates and budget without asking" — D1
  - remove `e2e/safe-country-change.spec.ts` "E2E-07: an invalid budget is refused before any confirmation" — D1
  - remove `e2e/safe-country-change.spec.ts` "E2E-08: when nothing can be written the panel says so and nothing changes" — D1
  - remove `e2e/safe-country-change.spec.ts` "E2E-09: a failed trip write leaves the trip as it was, with rates cleared" — D1
  - remove `e2e/safe-country-change.spec.ts` "E2E-10: a failed rates write changes nothing" — D1
  - remove `e2e/safe-country-change.spec.ts` "E2E-11: an untouched form is compared with the trip as saved now" — D1
  - remove `e2e/safe-country-change.spec.ts` "E2E-12: a saved currency that changed meanwhile is asked again" — D1
  - remove `e2e/safe-country-change.spec.ts` "E2E-13 [guard]: a currency already saved elsewhere is not asked and keeps rates" — D1
  - remove `e2e/safe-country-change.spec.ts` "E2E-14: tapping confirm twice writes the trip once" — D1
  - remove `e2e/safe-country-change.spec.ts` "E2E-15: changing back asks again and brings nothing back" — D1
  - remove `e2e/safe-country-change.spec.ts` "E2E-16: a shared trip creator changes only the local copy" — D1
  - remove `e2e/safe-country-change.spec.ts` "E2E-17: the confirmation fits a phone and works from the keyboard" — D1
  - remove `e2e/safe-country-change.spec.ts` "E2E-18: a second choice after Cancel is asked for its own currencies" — D1
  - remove `e2e/safe-country-change.spec.ts` "E2E-19: a rate typed before the currency changed elsewhere is refused" — D1
  - remove `e2e/safe-country-change.spec.ts` "E2E-20 [guard]: a same-currency change elsewhere does not refuse the rate" — D1
  - remove `e2e/safe-country-change.spec.ts` "E2E-21: a rate is refused when the saved trip is gone" — D1
  - remove `e2e/safe-country-change.spec.ts` "E2E-22 [guard]: broken storage shows the storage sentence, not the refused rate" — D1
  - remove `e2e/safety-batch-thermos-b1.spec.ts` "a share reply saves no link when the trip's ${field} was replaced" — D1
  - remove `e2e/safety-batch-thermos-b1.spec.ts` "a share reply saves no link when the trip was removed" — D1
  - remove `e2e/safety-batch-thermos-b1.spec.ts` "[guard] a share reply saves the link when only the budget changed" — D1
  - remove `e2e/safety-batch-thermos-b1.spec.ts` "a share reply shows the storage sentence when storage broke meanwhile" — D1
  - remove `e2e/safety-batch-thermos-b1.spec.ts` "a trip edited while the share notice is open is the one shared" — D1
  - remove `e2e/safety-batch-thermos-b1.spec.ts` "a late regeneration reply leaves another trip's link alone" — D1
  - remove `e2e/safety-batch-thermos-b1.spec.ts` "a late regeneration reply does not bring back a cleared link" — D1
  - remove `e2e/safety-batch-acceptance.spec.ts` "E2E-ACC-05: a creator who opens their own share link lands on their trip and is not added (§6.12)" — D7
  - remove `e2e/safety-batch-acceptance.spec.ts` "E2E-ACC-06: New trip and Reset tell the creator of a shared trip what happens to it before they confirm (§6.10)" — D5
  - remove `e2e/safety-batch-acceptance.spec.ts` "E2E-ACC-07: a shared trip is not deleted by looking, cancelling or resetting, and a friend still has it (§5.6)" — D5
  - remove `e2e/safety-batch-acceptance.spec.ts` "E2E-ACC-28: a trip shared in another tab after the form opened is not deleted by creating a new one (§5.6)" — D1
  - remove `e2e/safety-batch-acceptance.spec.ts` "E2E-ACC-09: before the first share the creator reads what stays private, and can cancel (§6.16)" — D1
  - remove `e2e/safety-batch-acceptance.spec.ts` "E2E-ACC-18: changing to another currency asks first, then old rates and budget are gone and old expenses need a rate (§6.4)" — D1
  - remove `e2e/safety-batch-acceptance.spec.ts` "E2E-ACC-19: cancelling the currency confirmation changes nothing (§6.5)" — D1
  - remove `e2e/safety-batch-acceptance.spec.ts` "E2E-ACC-20: the old budget and a rate typed for the old currency never appear under the new one (§5.2)" — D1
  - remove `e2e/safety-batch-acceptance.spec.ts` "E2E-ACC-21: at 07:00 a new expense, solo or shared, starts with that day's date (§6.13)" — D1
  - remove `e2e/safety-batch-acceptance.spec.ts` "E2E-ACC-22: an amount above the limit is refused with a plain message by both forms and by the server (§6.14)" — D1
  - remove `e2e/safety-batch-acceptance.spec.ts` "E2E-ACC-23: tapping Save twice quickly on the solo form records one expense (§6.15)" — D1
  - replace `e2e/safety-batch-acceptance.spec.ts` "E2E-ACC-27: the app builds, and the running build reports Next.js 16.5.3 (§6.17)" — D1
  - replace `e2e/safety-batch-acceptance.spec.ts` "E2E-ACC-24: a trip, expenses, a shared link and a membership saved by the earlier app still load (§5.8)" — D1
  - replace `e2e/safety-batch-acceptance.spec.ts` "E2E-ACC-25: no earlier end-to-end test was removed, skipped or expected to fail (§5.9)" — D16
  - remove `e2e/see-trip-dashboard-and-csv.spec.ts` "E2E-21: the solo file has the byte order mark, the guard and whole yen" — D5
  - remove `e2e/shared-money-acceptance.spec.ts` "E2E-ACC-15: an access saved before this change survives a new trip and a reset, and still works (§5.2)" — D5
  - replace `e2e/shared-money-acceptance.spec.ts` "E2E-ACC-22: no earlier end-to-end test was removed, skipped or expected to fail (§5.8)" — D16
  - remove `e2e/start-a-shared-trip.spec.ts` "E2E-18: a trip shared before opens its trip page from Settings" — D1
  - remove `e2e/start-a-shared-trip.spec.ts` "E2E-22: the new expense address opens the created trip's form" — D13
  - remove `e2e/start-a-shared-trip.spec.ts` "E2E-23: Settings with no solo trip offers the theme and reset only" — D5
  - remove `e2e/start-a-shared-trip.spec.ts` "E2E-24: a reset with no solo trip keeps the created trips" — D5
  - replace `e2e/start-a-shared-trip.spec.ts` "E2E-25: trips to the same destination are told apart by their dates" — D1
  - remove `e2e/start-a-shared-trip.spec.ts` "E2E-26: a reset removes the solo trip and keeps the created trip" — D5
  - remove `e2e/start-a-shared-trip.spec.ts` "E2E-27: [guard] a device with only a solo trip keeps its navigation" — D1
  - remove `e2e/start-a-shared-trip.spec.ts` "E2E-36: a new trip keeps the solo trip and its expenses" — D1
  - remove `e2e/start-a-shared-trip.spec.ts` "E2E-37: a trip shared before keeps its link, members and balances" — D7
  - remove `e2e/start-a-shared-trip.spec.ts` "E2E-44: [guard] an old link with a solo trip still redirects a new expense" — D13
  - remove `e2e/start-a-shared-trip.spec.ts` "E2E-45: an empty device can open Settings" — D5
  - remove `e2e/warn-before-affecting-friends.spec.ts` "E2E-11: reset on a shared trip clears private data and keeps the shared and joined trips" — D5
  - remove `e2e/warn-before-affecting-friends.spec.ts` "E2E-12: reset on a shared trip without joined trips needs no server" — D5
  - remove `e2e/warn-before-affecting-friends.spec.ts` "E2E-13: reset on a solo trip keeps joined trips, says so and lands on the first one" — D5
  - remove `e2e/warn-before-affecting-friends.spec.ts` "E2E-14: a link stored after the solo reset warning shows the shared warning and removes nothing" — D5
  - remove `e2e/warn-before-affecting-friends.spec.ts` "E2E-15 [guard]: reset on a solo trip deletes everything and returns to trip setup" — D5
  - remove `e2e/warn-before-affecting-friends.spec.ts` "E2E-21: broken storage on a shared reset removes nothing and says so" — D5
  - remove `e2e/warn-before-affecting-friends.spec.ts` "E2E-16: the first share says what stays private before any request" — D1
  - remove `e2e/warn-before-affecting-friends.spec.ts` "E2E-17: cancelling the share notice shares nothing, also after a reload" — D1
  - remove `e2e/warn-before-affecting-friends.spec.ts` "E2E-18: a failed share says so, and the next tap shows the notice again" — D1
  - remove `e2e/warn-before-affecting-friends.spec.ts` "E2E-19: a link stored while the notice is open is shown, not replaced" — D1
  - remove `e2e/warn-before-affecting-friends.spec.ts` "E2E-20: a link stored while the share request waits is kept and shown" — D1
- **Risk:** high — changes what an existing device is shown and reachable; implements the "no shared screen needs the solo trip record" safety fact.
- **Verify:**
  - `npx playwright test e2e/retire-solo-mode.spec.ts` → all passed
  - `npx playwright test --workers=1` → all passed, the whole suite
  - `npm run typecheck` → no errors
- **Stop-if:** any screen of a shared trip or any code that reads a saved access still needs `getTrip()` once the solo screens are deleted; or `next.config.ts` redirects do not apply to in-app navigation to the four addresses.
- **Notes:**
  - Delete `resetAppData`, the `trip` argument of `getSwitcherEntries`, the role `own` and `showNewTripLink`. No new test is owed for a `remove`.
  - Patched E2E-02 and ACC-27 keep their build, run and release checks; on `/` they expect the heading "Home" and the card line "Japan, 2026-01-01 to 2026-01-10" (E2E-02) or "Singapore, 2027-03-01 to 2027-03-31" (ACC-27).
  - The new `start-a-shared-trip` E2E-25 is titled with `[guard]`: no solo seed, the two created Japan trips are the only rows, told apart by dates, and the later one opens.
  - `replace` tests take new titles: patched E2E-06 and ACC-24 check the card, the joined trip and unchanged stored strings; The count tests (ACC-25, ACC-22) are titled with `[guard]`: lower each count by exactly the tests this Step removes from that file, and drop deleted files from the list.
  - Setting-only changes (same titles, assertions kept, D16): switcher tests of `018` (first, pruned trip, dirty form, offline) and `keep-trip-access` E2E-06, 07, 09 and `safety-batch-acceptance` ACC-01 seed a second shared entry instead of the solo trip (the dirty form is then a shared record form); ACC-02 and ACC-04 use the trip page's invite in place of Settings; `warn-before` helpers that check `/join/` on Settings check it on the trip page; `keep-trip-details-current` E2E-12 starts on the trip page; `redesign` drops the four solo addresses from `SCREENS`, and REDESIGN-03 and 04 use a shared record form; `reliable-expense-entry` E2E-05 uses a shared record form.

### Step 3 — Dead code and the standing documents

- **Tests:** none
- **Depends on:** Step 2
- **Files:**
  - change `lib/storage.ts`
  - change `lib/expenses.ts`
  - change `lib/currency.ts`
  - change `lib/trip.ts`
  - change `lib/sharedTrip.ts`
  - change `lib/types.ts`
  - change `components/CategoryManager.tsx`
  - change `components/CategoryPieChart.tsx`
  - change `components/DashboardSections.tsx`
  - change `components/ExpenseFields.tsx`
  - change `components/RateEditor.tsx`
  - change `components/SharedTripEdit.tsx`
  - change `components/SharedTripHome.tsx`
  - change `components/TripCategories.tsx`
  - change `CLAUDE.md`
  - change `REFERENCE.md`
  - change `features/OVERVIEW.md`
  - change `design.md`
  - change `README.md`
- **Risk:** low — removes code nothing calls; the compiler and the suite hold it.
- **Verify:**
  - `npm run typecheck` → no errors
  - `npx playwright test e2e/retire-solo-mode.spec.ts e2e/retire-solo-design.spec.ts --workers=1` → all passed
- **Stop-if:** a function listed for removal still has a caller.
- **Notes:** Remove `submitTripEdit` and its types, `buildAndSaveTrip`, `SubmitTripResult`, `submitExpense`, `getRecentExpenses`, `EXPENSE_SAVED_FLAG_KEY`, `submitExchangeRate`, `setExchangeRate`, `getConvertedTotals`, `getRemainingBudget`, `getCategoryTotals`, `generateShareLink` and `ShareLinkResult`, the solo writers and readers of `lib/storage.ts` with no caller, and props only solo screens passed (`CategoryManager` `add` and `confirmDelete` become always on). Documents say there is one kind of trip and that old solo data can only be downloaded or erased; `CLAUDE.md` changes only the "Domain facts" bullet about solo trips, to: "There is one kind of trip, shared: it lives in Postgres (Neon, connected through Vercel) and is reached through `app/api/`. Data of an old solo trip left in local storage can only be downloaded or erased." Comments that say "solo or shared" are corrected.

### Step 4 — thermos fix (S1): one confirmation form for removal and one usable-rate rule

After commit: the removal-window part was reverted (`components/ManageParticipants.tsx` is as before this Step), so its
Done-when lines about that window do not describe the code. The usable-rate part stands.

- **Tests:** none
- **Depends on:** Step 3
- **Files:**
  - change `components/ManageParticipants.tsx`
  - change `lib/currency.ts`
  - change `lib/tripDashboard.ts`
  - change `lib/balances.ts`
  - change `REFERENCE.md`
- **Risk:** high — changes how a removal or a leave is sent, after which this device's access may be forgotten, and the rule that decides which money is converted.
- **Verify:**
  - `npm run typecheck` → no errors
  - `npm run lint:new` → no errors
  - `npx playwright test e2e/019-manage-trip-participants.spec.ts e2e/hand-over-a-trip.spec.ts e2e/show-members-by-name.spec.ts e2e/keep-trip-access.spec.ts e2e/start-a-shared-trip.spec.ts --workers=1` → all passed
  - `npx playwright test e2e/see-trip-dashboard-and-csv.spec.ts e2e/keep-trip-categories.spec.ts e2e/keep-trip-details-current.spec.ts e2e/021-view-trip-balances.spec.ts e2e/022-settle-up-a-balance.spec.ts --workers=1` → all passed
  - `npx playwright test e2e/record-shared-money-once.spec.ts e2e/correct-shared-expenses.spec.ts e2e/record-several-payers.spec.ts e2e/undo-a-settlement.spec.ts e2e/delete-a-shared-trip.spec.ts --workers=1` → all passed
  - `npx playwright test e2e/retire-solo-mode.spec.ts e2e/retire-solo-design.spec.ts e2e/retire-solo-acceptance.spec.ts e2e/safety-batch-acceptance.spec.ts --workers=1` → all passed
- **Stop-if:** an existing test needs a change to pass; or a trip can hold two saved rates for one currency.
- **Notes:** The shapes to follow are `HandOverDialog` in the same file (`useSubmitOnce` with `ConfirmDialog`); no new file, hook or component. The one visible difference is that the removal window stays, with its buttons and Escape disabled and its confirm button reading "Working...", until the reply. Every reply closes it, and a failure is shown above the list as today, not in the window: the open window's title names the person, which an existing test of `019` does not allow beside their row. So its `error` is `null`. `removedRef` stays. The request's time limit is not changed. Functions and components stay under about 60 lines.
- **Done when:**
  - `RemovalDialog` in `components/ManageParticipants.tsx` has its own `useSubmitOnce`, and calls `removeParticipant` inside its `run`.
  - `RemovalDialog` passes that hook's `pending` to `ConfirmDialog` (no `pending={false}`), and passes `error`.
  - `components/ManageParticipants.tsx` has no `pendingRef`.
  - It has no `closeRemoval`.
  - No `close` callback is passed to a remove function, and `useRemoval` no longer exists.
  - Every reply to a removal closes its window. A removed person leaves the list and the sentence above it is cleared; a refusal goes to `reportFailure` first, an outdated one is shown and the list read again, and any other failure is shown above the list.
  - `forgetAfterExit` and the move to `/` happen only after an `ok` reply to the viewer's own removal.
  - `lib/currency.ts` exports `usableRate(rates, currency, tripCurrency): number | null`: 1 for the trip's own currency, else the saved rate of that currency when it is finite and above 0, else `null`.
  - `lib/tripDashboard.ts` takes each expense's rate from `usableRate` and states no rate condition of its own.
  - `lib/balances.ts` takes both its missing currencies and each expense's rate from `usableRate`, and states no rate condition of its own.
  - The header comment of `lib/tripDashboard.ts` no longer calls the file the one statement of conversion or of an incomplete figure; it says `usableRate` decides whether a rate is usable.
  - In `REFERENCE.md`, the entries of `currency.ts` and `balances.ts` say that `usableRate` is the one rule for a usable rate.

## Version history

| Version | Date | Change |
| --- | --- | --- |
| 3 | 2026-12-30 | Step 4 added: thermos fix S1, structure only (no earlier rule, test row, decision or Step changed) |
