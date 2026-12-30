# Trip Dashboard And CSV Download — Impact

> Spec: [spec.md](spec.md). Date: 2026-12-30.

## Files

| Path | Class | Verified | Callers affected | Why |
| ---- | ----- | -------- | ---------------- | --- |
| `lib/tripDashboard.ts` | add | `git ls-files`: free | none yet | The figures |
| `components/DashboardSections.tsx` | add | `git ls-files`: free | `Dashboard`, `TripDashboard` | Sections shared by solo and shared |
| `components/TripDashboard.tsx` | add | `git ls-files`: free | `SharedTripView` | |
| `components/ExportExpenses.tsx` | add | `git ls-files`: free | `SharedTripView` | |
| `lib/download.ts` | add | `git ls-files`: free | `ExportExpenses`, Settings | Download moved out of Settings |
| `lib/money.ts` | change | opened; imports nothing | existing exports unchanged | `toUnits`, `fromUnits` |
| `lib/currency.ts` | change | opened | `Dashboard`, `tripDashboard` | `getExpenseTotalsByCurrency` takes amount and currency only |
| `lib/tripCategories.ts` | change | opened | imported by server routes, `categoryRecord`, the category and expense components, `useCategoryActions`, `categories`, `expenseDraft`, `expenseRecord`; existing exports unchanged | `categoryGroupNames` |
| `lib/export.ts` | change | opened; `git grep`: one caller, Settings | `app/settings/page.tsx` | `csvOf`, shared file |
| `components/Dashboard.tsx` | change | opened; one caller, `app/page.tsx` | solo home | Renders through the sections |
| `components/CategoryPieChart.tsx` | change | opened; one caller, `Dashboard` | | Optional amount text |
| `components/SharedTripView.tsx` | change | opened; one caller, `app/trips/[token]/page.tsx` | | Loads four reads; dashboard and export |
| `components/SharedTripHome.tsx` | change | opened; `SharedTripView`, `JoinTrip`; `ShareTripLink` imports `TripScreenRows` only | `TripScreenRows` unchanged | Two slots; "Budget:" line moves |
| `components/JoinTrip.tsx` | change | opened | `app/join/[token]/page.tsx` | Shows the full page after joining |
| `app/settings/page.tsx` | change | opened | | Uses `downloadCsv` |
| `e2e/see-trip-dashboard-and-csv.spec.ts` | add | `git ls-files`: free | | Test rows |
| `e2e/017-join-a-shared-trip-via-link.spec.ts` | change | opened in part | | Setup or waiting only, if the fuller joined page needs it |
| `e2e/start-a-shared-trip.spec.ts` | change | opened in part | | As above |
| `e2e/support/sharedTrips.ts` | change | opened | every shared spec | Helpers a second spec needs |
| `features/OVERVIEW.md`, `REFERENCE.md` | change | opened OVERVIEW; `git ls-files` | | Standing text |
| `app/api/trips/[id]/expenses/route.ts` | read-only | opened | | Member check; order newest date, then newest entry |
| `app/api/trips/[id]/exchange-rates/route.ts`, `app/api/trips/[id]/route.ts` | read-only | opened, grep | | Rates deleted when the currency changes |
| `hooks/useSharedTrip.ts`, `components/TripLoadState.tsx`, `lib/tripApi.ts` | read-only | opened | | Load, failure, retry |
| `lib/storage.ts`, `prisma/**`, `package.json` | don't-touch | design B6, B8, B9 | | |

## Older specs

`npm run factory -- affected --slug see-trip-dashboard-and-csv` lists 35. No Decision contradicts a test in any of
them, so nothing is retired. Each was checked by opening the lines that reach the trip page, the join flow, the
Settings export or the solo dashboard, or by searching it for locators (amount texts, `listitem`, `status`, links)
and request stubs or counters; they were not all read in full.

- Reach the trip page or the join flow, must keep passing:
  `e2e/017-join-a-shared-trip-via-link.spec.ts`, `e2e/018-switch-between-multiple-trips.spec.ts`,
  `e2e/start-a-shared-trip.spec.ts`, `e2e/keep-trip-access.spec.ts`, `e2e/keep-trip-details-current.spec.ts`,
  `e2e/safety-batch-acceptance.spec.ts`, `e2e/shared-money-acceptance.spec.ts`,
  `e2e/warn-before-affecting-friends.spec.ts`, `e2e/delete-a-shared-trip.spec.ts`, `e2e/hand-over-a-trip.spec.ts`,
  `e2e/keep-trip-categories.spec.ts`, `e2e/patched-framework-fresh-install.spec.ts`.
- Solo dashboard or solo Settings, unchanged in text:
  `e2e/009-dashboard-show-more.spec.ts`, `e2e/016-generate-shareable-trip-link.spec.ts`, `e2e/redesign.spec.ts`,
  `e2e/reliable-expense-entry.spec.ts`, `e2e/safe-country-change.spec.ts`, `e2e/safety-batch-thermos-b1.spec.ts`,
  `e2e/safety-batch-thermos-b3.spec.ts`, `e2e/safety-batch-thermos-b4.spec.ts`.
- Shared screens this slice does not change (expense, balances, participants, categories), searched only:
  `e2e/010-categories.spec.ts`, `e2e/019-manage-trip-participants.spec.ts`,
  `e2e/020-attribute-an-expense-to-payer-and-split.spec.ts`, `e2e/021-view-trip-balances.spec.ts`,
  `e2e/022-settle-up-a-balance.spec.ts`, `e2e/correct-shared-expenses.spec.ts`,
  `e2e/record-several-payers.spec.ts`, `e2e/record-shared-money-once.spec.ts`,
  `e2e/safety-batch-thermos-b2.spec.ts`, `e2e/shared-money-thermos-r2.spec.ts`,
  `e2e/show-members-by-name.spec.ts`, `e2e/undo-a-settlement.spec.ts`.
- File checks: `e2e/retire-solo-design.spec.ts`, `e2e/safety-batch-design.spec.ts`, `e2e/shared-money-design.spec.ts`.

## Safety facts

| Change | Safety fact | Level reached | Proof |
| ------ | ----------- | ------------- | ----- |
| CSV writing | No typed text can start a cell unguarded: `csvOf` is the only quoting code and guards every cell | unproven until E2E-15 to E2E-17 | Today the only writer is `lib/export.ts`, with no guard; one caller (`git grep formatExpensesAsCsv`) |
| Export and dashboard reads | A non-member gets nothing: every read goes through a route that calls `requireTripMember` | 2 | `app/api/trips/[id]/expenses/route.ts`, `exchange-rates/route.ts`; categories and trip by design B2, run in `retire-solo-design.spec.ts` |
| Conversion on the dashboard | A saved rate always converts into the trip's present currency | 2 | `app/api/trips/[id]/route.ts` deletes rates on a currency change; the rate route refuses a stale `tripCurrency` when one is sent, and the app's client always sends it |
| Trip and rates read apart | Rates for another currency are never applied: the load fails when `tripCurrency` differs from the trip's `currency` | unproven until E2E-23 | `lib/types.ts` `TripRates` carries `tripCurrency`; `loadAll` runs the reads in parallel |
| `Dashboard` split into sections | Solo texts stay the same | 1, held by older specs | `safe-country-change`, `009-dashboard-show-more`, `patched-framework-fresh-install` in Step 1's Verify |

**Risks**

- The trip page now needs four reads, so a failure of any one hides "Add expense" too until "Retry": accepted, design "see-trip-dashboard-and-csv" loading rule; E2E-11.
- Join request stubs on `**/api/join/**` also match the membership read the joined page now makes; `017` counts only `POST` (`e2e/017-join-a-shared-trip-via-link.spec.ts`, double-tap test). Low; Step 1 Verify.
- Old text locators on the trip page could match twice: searched, the exact-amount lookups found are on expense, list and balance screens. Low; Step 1 Verify.

**Cleared**

- Stored data: nothing new is written; `loadTrip` refreshes the device's entry as it does today.
- A creator told `not-a-member` keeps access: `useSharedTrip` handles it, and `reportFailure` uses the same path.
- `lib/money.ts` imports nothing, so `lib/export.ts` can import it by relative path and E2E-17 can load it in Node.

**Before merge**: E2E-14, E2E-15, E2E-22, E2E-04, E2E-23.
