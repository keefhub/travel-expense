# Trip Dashboard And CSV Download — Feature Specification

> Story: [story.md](story.md). Impact: [impact.md](impact.md). Design: docs/requirements/retire-solo-design.md.
> Version 3 · 2026-12-30

## 1. Scenarios

The story's Gherkin scenarios are the acceptance criteria. They are not copied here; each is named and given the
test rows that prove it.

| Scenario (story.md) | Test rows |
| --- | --- |
| A member sees the trip's total, budget left, categories and recent expenses | E2E-01, E2E-02, E2E-06, E2E-07, E2E-08, E2E-09, E2E-10, E2E-12, E2E-23, E2E-24 |
| A member opens a trip that has no expenses yet | E2E-03, E2E-18 |
| An expense in a currency with no rate is left out of the figures, which say they are incomplete | E2E-04, E2E-05 |
| A member downloads every expense with who paid and who shares it | E2E-14, E2E-20, E2E-21 |
| Text another member typed cannot run as a formula in the spreadsheet | E2E-15, E2E-16, E2E-17 |
| A person who is not a member sees no figures and gets no file | E2E-13, E2E-22 |
| The expenses cannot be fetched on a poor connection | E2E-11, E2E-19 |

## 2. Decisions

The numbers in "story A<n>" are the story's assumptions.

- D1 — The dashboard and "Export expenses" are on the shared trip's page, with no new navigation item, in the design's page order; "Export expenses" stands after the screen links and before the invite (story A1). [auto]
- D2 — Owner and members see the same dashboard and download the same file. [human: intent §2.4]
- D3 — Total spending counts each live expense once; settlements are not spending. Each expense is converted with the trip's saved rate, rounded to the unit the trip currency shows, then added in whole units (story A3, A4). [auto]
- D4 — Without a needed rate, the expense is left out of every converted figure; total, remaining and category figures are each marked incomplete in words, and the total section names every missing currency. A category with nothing convertible has no entry; with no entry at all the category section is not shown; if nothing converts the total is zero (story A5). [auto]
- D5 — No budget, no "Budget" section. Over budget shows a negative remaining amount and the words "Over budget." (story A6). [auto]
- D6 — "Recent transactions" is the start of the server's list (the order of the "Expenses" screen), five at first, with "Show more" (ten more) and "Show less"; a row opens that expense (story A7). [auto]
- D7 — Categories are grouped by `categoryKey`. An offered category shows its listed spelling; one that is not offered shows the spelling of its newest expense. Recent rows read as recorded. Entries are ordered largest first, then by name (story A8). [auto]
- D8 — The page reads trip, expenses, rates and categories as one load with one failure state; no figure is shown for data not loaded. Figures are as of the load; reload shows later records (story A9). [auto]
- D9 — A member who has just joined sees the same page as any member; when the device could not save the membership, the plain trip page and its warning stay, as today and with its "Budget:" line, with no dashboard or download. [auto: narrows intent §2.4]
- D10 — "Export expenses" reads the expenses again when pressed. Any failure that does not prove the person is out shows one sentence and leaves the page; a confirmed removal or deletion replaces the page as other actions do, and a creator answered `not-a-member` (a server fault) gets the load-failure screen with "Retry", access kept, as with other actions. [auto]
- D11 — The file is `expenses.csv`, starts with a byte order mark, has the columns of the Contract, one row per expense, newest expense date first, amounts in the entered currency (story A10, A11, A14). [auto]
- D12 — "Paid by" and "Split among" hold `<name> <currency> <amount>` entries joined by `; `, with current names as the "Expenses" screen gives them, people who left included; two members with one name are two entries (story A12). [auto]
- D13 — A cell that begins with `=`, `+`, `-`, `@`, a tab or a line break gets a leading apostrophe, then is quoted as needed. [human: intent §8]
- D14 — Yen, won and dong amounts are written as whole numbers; a stored fraction keeps two decimals. [human: intent §8]
- D15 — The solo "Export expenses" goes through the same writer and download, so it gains the byte order mark, the guard and whole yen, won and dong; the solo dashboard looks and reads as before. [auto]
- D16 — A deleted trip behaves as `delete-a-shared-trip` describes: no dashboard, no download. [auto]

## 3. Contract

No stored shape, route or storage key changes. Everything is worked out on the device from
`loadTrip`, `listSharedExpenses`, `fetchTripRates` and `fetchTripCategories`.

### Data

```ts
// lib/money.ts
toUnits(amount: number, currency: string): number   // JPY, KRW, VND: Math.round(amount); else Math.round(amount * 100)
fromUnits(units: number, currency: string): number  // the inverse

// lib/tripCategories.ts — from each name given to the name it is totalled under
categoryGroupNames(names: string[], categories: Category[]): Map<string, string>

// lib/tripDashboard.ts — pure
tripFigures(
  trip: Pick<SharedTripDetails, "currency" | "budget">,
  expenses: SharedExpense[],      // in the server's order
  rates: TripRate[],              // `rate: null` means none saved
  categories: Category[]
): {
  total: number;
  remaining: number | null;       // null only when the trip has no budget
  categoryTotals: { category: string; amount: number }[];
  byCurrency: CurrencyTotal[];    // getExpenseTotalsByCurrency
  missingCurrencies: string[];    // sorted by code; non-empty means incomplete
}
```

`tripFigures` is the one home of the shared trip's conversion and incompleteness rule; no component re-derives it.

The trip and the rates are two reads, and the currency can change between them. When the rates reply's
`tripCurrency` differs from the trip's `currency`, the load function of `SharedTripView` answers a `server-error`
failure, so `TripLoadState` shows "This trip could not be loaded. The server had a problem. Try again." with "Retry"
and no figure is shown.

### Visible text

Amounts are `formatMoney` text, for example `SGD 250.00`, `JPY 450`, `SGD -50.00`.

- Page, in order: heading and details (without the "Budget:" line where the dashboard is shown; the plain page of D9 keeps it), "Add expense", the dashboard, screen links, "Export expenses", invite, "New trip", "Delete trip", "Back to home".
- Total section, heading "Total spending": the total; one line per currency spent (`SGD 160.00`, `JPY 10000`); when incomplete, a `role="status"` line "Converted total is incomplete. Missing a rate for USD." (several: "USD, THB" style, sorted by code).
- Budget section, heading "Budget": the bar, "Remaining: SGD 750.00", "Budget: SGD 1000.00"; over budget "Over budget."; incomplete "Remaining budget is incomplete."
- Category section, heading "Spending by category": one list item per category with its name, amount and whole percent; incomplete "Category totals are incomplete." The list shows also when every amount is zero; then each item shows `0%` and no ring is drawn.
- Recent section, heading "Recent transactions": each row a link to `/trips/<token>/expenses/<id>` with category, date and amount; with none, "No expenses recorded yet."; "Show more", "Show less".
- Export: button "Export expenses", disabled while it runs. With no expenses, `role="status"` "This trip has no expenses to export." On failure, `role="alert"` "The expenses could not be downloaded. Check your connection and try again." Either message goes away at the next press.

### CSV

Header: `Date,Category,Currency,Amount,Payment Method,Location,Description,Paid by,Split among`.
Rows end with CRLF between them; a cell with `"`, `,`, CR or LF is quoted with quotes doubled. `Amount` is
`formatAmount(amount, currency)`.

### Shared pieces

- `lib/export.ts`: `csvOf(header: string[], rows: string[][]): string` (the only code that guards and quotes a cell; adds the byte order mark), `expenseCells(expense): string[]` (the seven first columns), `sharedExpensesCsv(expenses: SharedExpense[]): string`, `formatExpensesAsCsv(expenses: Expense[]): string` (the solo file, header unchanged). It imports at runtime by relative path only, because a test loads it in plain Node.
- `lib/download.ts`: `downloadCsv(filename: string, text: string): void`, moved from the Settings page.
- `components/DashboardSections.tsx`: `TotalSection`, `BudgetSection`, `CategorySection`, `RecentExpenses`, taken out of `components/Dashboard.tsx`. They take prepared text and marks, not trips. `Dashboard` renders through them with its present texts.
- `components/CategoryPieChart.tsx`: each entry takes an optional `amountText`; when the amounts add to zero, entries with it are still listed (0%, no ring). Without it the chart behaves as today.
- `components/TripDashboard.tsx`: the four sections for a shared trip. `components/ExportExpenses.tsx`: the button and its messages, given `viewer` and `reportFailure`. `components/SharedTripHome.tsx` gains `dashboard` and `exportExpenses` slots.
- Reused: `loadAll`, `useSharedTrip` with `TripLoadState` (failure, "Retry", overtaken reads ignored), `useSubmitOnce`, `formatMoney`, `formatAmount`, `getExpenseTotalsByCurrency`, `RECENT_EXPENSE_LIMIT`, `EXPENSE_BATCH_SIZE`.

### Standing documents

`features/OVERVIEW.md` §2 gains: "Every member of a shared trip sees its dashboard on the trip's page and may download every expense as CSV." `REFERENCE.md` lists the new files.

### Must not

No new route, dependency, storage key, navigation item or database change. No DOM replaced or moved by hand, no
patched browser globals, no module-level mutable state; the visible count is React state. The only DOM work outside
React is the temporary anchor inside `downloadCsv`.

## 4. Test rows

"Trip S" is a trip in Singapore, SGD, 2026-03-01 to 2026-03-10, budget 1000, created through the API with real
expenses and rates. "Member" is a joined participant's device. Text expected "in <section>" is looked for under
that section's heading.

| ID | Scenario | Method | Start | Action | Expected |
| --- | --- | --- | --- | --- | --- |
| E2E-01 | total, budget, categories, recent | e2e | Trip S, rate JPY 0.009. Expenses: 03-01 Food SGD 10; 03-02 food SGD 60; 03-03 Transport SGD 20; 03-04 Accommodation JPY 10000; 03-05 Transport SGD 30; 03-06 Food SGD 40 | A member opens the trip page | Total: `SGD 250.00`, lines `JPY 10000` and `SGD 160.00`. Budget: `Remaining: SGD 750.00`, `Budget: SGD 1000.00` (that text once on the page). Category items in order: Food `SGD 110.00`, Accommodation `SGD 90.00`, Transport `SGD 50.00`; three items. Recent: five links in order 03-06 Food `SGD 40.00`, 03-05 Transport `SGD 30.00`, 03-04 Accommodation `JPY 10000`, 03-03 Transport `SGD 20.00`, 03-02 food `SGD 60.00` |
| E2E-02 | total, budget, categories, recent | e2e | As E2E-01 | "Show more", then "Show less", then choose the first row | Six rows after "Show more", the sixth 03-01 `SGD 10.00`; five after "Show less"; the address is `/trips/<token>/expenses/<id of the 03-06 expense>` |
| E2E-03 | no expenses yet | e2e | Trip S, no expenses | A member opens the trip page | `SGD 0.00`; `Remaining: SGD 1000.00`; "No expenses recorded yet."; no "Spending by category" heading; no text containing "incomplete" |
| E2E-04 | no rate | e2e | Trip S; Food SGD 50 (03-01), Transport USD 20 (03-02); no USD rate | A member opens the trip page | Total: `SGD 50.00`, lines `SGD 50.00` and `USD 20.00`, "Converted total is incomplete. Missing a rate for USD.". Budget: `Remaining: SGD 950.00`, `Budget: SGD 1000.00`, "Remaining budget is incomplete.". Category: one item Food `SGD 50.00`, "Category totals are incomplete.". Recent: two rows, `USD 20.00` then `SGD 50.00` |
| E2E-05 | no rate | e2e | Trip S; Food USD 20 and Food THB 30, no rates | A member opens the trip page | Total `SGD 0.00` with "Converted total is incomplete. Missing a rate for THB, USD."; `Remaining: SGD 1000.00` with "Remaining budget is incomplete."; no "Spending by category" heading |
| E2E-06 | total, budget, categories, recent | e2e | Trip S, rate JPY 0.009; Food JPY 1006 and Transport JPY 1006 | A member opens the trip page | Total `SGD 18.10` (not 18.11); Food `SGD 9.05`, Transport `SGD 9.05` |
| E2E-07 | total, budget, categories, recent | e2e | A JPY trip, budget 1000, rate USD 150.4; three Food expenses of USD 1.00 | A member opens the trip page | Total `JPY 450` (not 451); `Remaining: JPY 550`; Food `JPY 450` |
| E2E-08 | total, budget, categories, recent | e2e | An SGD trip, budget 100; one expense SGD 150 | A member opens the trip page | `Remaining: SGD -50.00` and "Over budget." |
| E2E-09 | total, budget, categories, recent | e2e | An SGD trip with no budget; one Food expense SGD 5 | A member opens the trip page | Total `SGD 5.00`; no "Budget" heading; no text starting "Budget:" or "Remaining:" |
| E2E-10 | total, budget, categories, recent | e2e | Trip S. Categories "Souvenirs" and "Dives" added through the API. Expenses: Souvenirs SGD 20 (03-03), Dives SGD 10 (03-01), dives SGD 5 (03-02). Then Souvenirs is renamed to "Gifts" and Dives deleted | A member opens the trip page | Category items: `Gifts` `SGD 20.00`, `dives` `SGD 15.00`, two only. Recent rows read `Gifts`, `dives`, `Dives` in that order |
| E2E-11 | poor connection | e2e | Trip S with one expense SGD 5; requests for `**/api/trips/*/expenses` are aborted | A member opens the trip page; then the abort is lifted and "Retry" is pressed | First: alert "This trip could not be loaded. Could not reach the server. Check your internet connection and try again.", no "Total spending" heading, no `SGD 0.00`. After Retry: Total `SGD 5.00`, without a reload |
| E2E-12 | total, budget, categories, recent | e2e | Trip S with one expense SGD 5; a new browser | Open `/join/<token>`, type "Ben", press "Join" | "Joined as Ben.", Total `SGD 5.00`, and `Budget: SGD 1000.00` |
| E2E-13 | not a member | e2e | Trip S with one expense; the member has been removed; the device still holds the membership. Title `[guard]` | Open `/trips/<token>` | "You have been removed from this trip."; no heading "Total spending", "Spending by category" or "Recent transactions"; no "Export expenses" button |
| E2E-14 | download | e2e | Trip S; members Aisha, Ben, Cara. 03-02 Food SGD 100, Cash, "Bugis", "Dinner", paid Aisha 60 and Ben 40, split Aisha 33.33, Ben 33.33, Cara 33.34. 03-01 Transport JPY 1200, Cash, "Tokyo", no description, paid and owed by Cara alone | Aisha presses "Export expenses" | A download named `expenses.csv` whose first character is U+FEFF, with the Contract's header and two rows in this order. Row 1 starts `2026-03-02,Food,SGD,100.00,Cash,Bugis,Dinner,`; "Paid by" split on `; ` is exactly `Aisha SGD 60.00`, `Ben SGD 40.00` in any order; "Split among" is exactly `Aisha SGD 33.33`, `Ben SGD 33.33`, `Cara SGD 33.34`. Row 2 is `2026-03-01,Transport,JPY,1200,Cash,Tokyo,,Cara JPY 1200,Cara JPY 1200` |
| E2E-15 | formula text | e2e | Trip S; four expenses with locations `=SUM(A1:A9)`, `+65 9000 0000`, `-airport`, `@hotel` | A member presses "Export expenses" | The Location cells are `'=SUM(A1:A9)`, `'+65 9000 0000`, `'-airport`, `'@hotel` |
| E2E-16 | formula text | e2e | Trip S; one member named `=Mei`; her expense SGD 5 with category `+Extra`, payment method `Cash`, location `Café 東京, "west"`, description of two lines `first` / `second` | A member presses "Export expenses" | The file holds `'+Extra`; `"Café 東京, ""west"""`; the description quoted with its line break kept; both people cells `'=Mei SGD 5.00` |
| E2E-17 | formula text | e2e | `lib/export.ts` imported in Node | `csvOf(["A"], [["\tx"], ["\ny"], ["\rz"], ["a=b"]])` | Exactly `"\uFEFFA\r\n'\tx\r\n\"'\ny\"\r\n\"'\rz\"\r\na=b"` as a JavaScript string |
| E2E-18 | no expenses yet | e2e | Trip S, no expenses, the creator's device | Press "Export expenses" and wait for the reply | "This trip has no expenses to export."; no download event |
| E2E-19 | poor connection | e2e | Trip S with one expense SGD 5; the page is showing its figures; then requests for `**/api/trips/*/expenses` are aborted | Press "Export expenses"; then lift the abort and press it again | First: alert "The expenses could not be downloaded. Check your connection and try again.", no download, Total still `SGD 5.00`. Second: `expenses.csv` downloads and the alert is gone |
| E2E-20 | download | e2e | Trip S with one expense; the page is open; then a second expense is added through the API | Press "Export expenses" | The file has two data rows |
| E2E-21 | download | e2e | A device with a solo JPY trip and one expense of amount 1200, location `=x` | Settings, "Export expenses" | `expenses.csv` starts with U+FEFF; header `Date,Category,Currency,Amount,Payment Method,Location,Description`; the row holds `JPY,1200,` and `'=x` |
| E2E-22 | not a member | e2e | Trip S with one expense; the member's page is open; then the creator removes them | Press "Export expenses" | "You have been removed from this trip."; no download; no "Total spending" heading |
| E2E-23 | total, budget, categories, recent | e2e | Trip S with one expense JPY 1000; `GET **/api/trips/*/exchange-rates` is answered with `{"tripCurrency":"USD","rates":[{"currency":"JPY","rate":0.007}]}` | A member opens the trip page; then the stub is removed and "Retry" is pressed | First: alert "This trip could not be loaded. The server had a problem. Try again.", no "Total spending" heading, no `SGD 7.00`. After Retry: the "Total spending" heading shows |
| E2E-24 | total, budget, categories, recent | e2e | Trip S, rate JPY 0.001; one Food expense JPY 1 | A member opens the trip page | Total `SGD 0.00`; one category item with `Food`, `SGD 0.00` and `0%`; no element with role `img` whose name starts "Spending by category"; no text `NaN` |

## 8. Steps

### Step 1 — A shared trip's page shows its dashboard

- **Tests:** E2E-01, E2E-02, E2E-03, E2E-04, E2E-05, E2E-06, E2E-07, E2E-08, E2E-09, E2E-10, E2E-11, E2E-12, E2E-13, E2E-23, E2E-24
- **Depends on:** none
- **Files:**
  - change `lib/money.ts`
  - change `lib/currency.ts`
  - change `lib/tripCategories.ts`
  - add `lib/tripDashboard.ts`
  - add `components/DashboardSections.tsx`
  - add `components/TripDashboard.tsx`
  - change `components/Dashboard.tsx`
  - change `components/CategoryPieChart.tsx`
  - change `components/SharedTripView.tsx`
  - change `components/SharedTripHome.tsx`
  - change `components/JoinTrip.tsx`
  - add `e2e/see-trip-dashboard-and-csv.spec.ts`
  - change `e2e/017-join-a-shared-trip-via-link.spec.ts`
  - change `e2e/start-a-shared-trip.spec.ts`
  - change `e2e/support/sharedTrips.ts`
- **Risk:** low — reads only, through routes that already check membership.
- **Verify:**
  - `npx playwright test e2e/see-trip-dashboard-and-csv.spec.ts -g "E2E-(0[1-9]|1[0-3]|2[34])"` → 15 passed
  - `npx playwright test e2e/017-join-a-shared-trip-via-link.spec.ts e2e/start-a-shared-trip.spec.ts e2e/keep-trip-access.spec.ts --workers=1` → all passed
  - `npx playwright test e2e/safety-batch-acceptance.spec.ts e2e/keep-trip-details-current.spec.ts e2e/safe-country-change.spec.ts e2e/009-dashboard-show-more.spec.ts e2e/patched-framework-fresh-install.spec.ts --workers=1` → all passed
  - `npx playwright test e2e/018-switch-between-multiple-trips.spec.ts e2e/shared-money-acceptance.spec.ts e2e/warn-before-affecting-friends.spec.ts e2e/delete-a-shared-trip.spec.ts e2e/hand-over-a-trip.spec.ts e2e/keep-trip-categories.spec.ts --workers=1` → all passed
- **Stop-if:** `SharedTripHome` has a user other than `SharedTripView` and `JoinTrip`, or `Dashboard` one other than `app/page.tsx`.
- **Notes:** Take the sections out of `Dashboard` into `DashboardSections` first and use them for both; no second copy of the section markup or of the "Show more" logic. `SharedTripView` loads with `loadAll` through `useSharedTrip`. `JoinTrip` renders `SharedTripView` once the membership is saved, else `SharedTripHome` as today; `SharedTripHome` leaves out the "Budget:" line only when it is given a dashboard. A test edit in the older specs is test setup or waiting only, never an assertion.

### Step 2 — Members download every expense as CSV

- **Tests:** E2E-14, E2E-15, E2E-16, E2E-17, E2E-18, E2E-19, E2E-20, E2E-21, E2E-22
- **Depends on:** Step 1
- **Files:**
  - change `lib/export.ts`
  - change `lib/tripApi.ts`
  - add `lib/download.ts`
  - add `components/ExportExpenses.tsx`
  - change `components/SharedTripView.tsx`
  - change `components/SharedTripHome.tsx`
  - change `app/settings/page.tsx`
  - change `e2e/see-trip-dashboard-and-csv.spec.ts`
  - change `e2e/start-a-shared-trip.spec.ts`
  - change `e2e/support/sharedTrips.ts`
  - change `features/OVERVIEW.md`
  - change `REFERENCE.md`
- **Risk:** high — implements the "no typed text runs as a formula" and "a removed person gets no file" safety facts of impact.md.
- **Verify:**
  - `npx playwright test e2e/see-trip-dashboard-and-csv.spec.ts -g "E2E-(1[4-9]|2[0-2])"` → 9 passed
  - `npx playwright test e2e/see-trip-dashboard-and-csv.spec.ts e2e/start-a-shared-trip.spec.ts e2e/retire-solo-design.spec.ts --workers=1` → all passed
  - `npx playwright test e2e/009-dashboard-show-more.spec.ts e2e/016-generate-shareable-trip-link.spec.ts e2e/redesign.spec.ts e2e/safe-country-change.spec.ts e2e/safety-batch-acceptance.spec.ts e2e/safety-batch-thermos-b1.spec.ts e2e/shared-money-acceptance.spec.ts e2e/warn-before-affecting-friends.spec.ts e2e/patched-framework-fresh-install.spec.ts e2e/hand-over-a-trip.spec.ts e2e/keep-trip-details-current.spec.ts --workers=1` → all passed
- **Stop-if:** code other than `app/settings/page.tsx` calls `formatExpensesAsCsv`, a CSV cell can reach a file without passing through `csvOf`, or `GET /api/trips/[id]/expenses` answers without `requireTripMember`.
- **Notes:** Both files go through `csvOf` and `downloadCsv`; the Settings page keeps no download or quoting code of its own.

## Version history

| Version | Date | Change |
| --- | --- | --- |
| 3 | 2026-12-30 | Plan correction: `lib/tripApi.ts` added to Step 2's Files (no rule, test row or decision changed) |
