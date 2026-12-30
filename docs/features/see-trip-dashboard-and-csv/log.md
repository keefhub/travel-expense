# Factory log: see-trip-dashboard-and-csv

Rendered by `npm run factory -- close` (or `log`) from events.jsonl, the DONE worker reports and completion.md. Do not edit.

## Events

| Time | Type | Step | Station | Attempt | Outcome | Model | Tokens in/out/cache read/cache write | Duration |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-12-30T01:53:01.400Z | dispatch | - | story-write | 1 | done | claude-sonnet-5-6 | 16/9738/338613/69877 | 61.9s |
| 2026-12-30T01:57:17.767Z | dispatch | - | story-write | 2 | done | claude-sonnet-5-6 | 12/4510/147836/37719 | 28.4s |
| 2026-12-30T10:13:14.625Z | dispatch | - | spec-write | 1 | done | claude-sonnet-5-6 | 52/39860/4093193/237578 | 272.0s |
| 2026-12-30T10:15:40.234Z | dispatch | - | spec-verify | 1 | fail | claude-sonnet-5-6 | 28/21817/1480497/178351 | 144.2s |
| 2026-12-30T10:17:36.890Z | dispatch | - | spec-cold-read | 1 | fail | claude-sonnet-5-6 | 14/18140/293415/112160 | 115.2s |
| 2026-12-30T10:18:50.912Z | dispatch | - | spec-revise | 1 | done | claude-sonnet-5-6 | 20/12378/727769/94526 | 72.9s |
| 2026-12-30T10:21:02.579Z | dispatch | 1 | tests | 1 | done | claude-sonnet-5-6 | 20/12671/559644/91346 | 127.8s |
| 2026-12-30T10:30:37.353Z | red | 1 | - | - | pass | - | - | - |
| 2026-12-30T10:44:16.241Z | dispatch | 1 | implement | 1 | done | claude-sonnet-5-6 | 36/19132/1550972/99758 | 817.7s |
| 2026-12-30T10:54:18.685Z | gate | 1 | - | - | pass | - | - | - |
| 2026-12-30T10:55:34.823Z | dispatch | 1 | risk-review | 1 | pass | claude-sonnet-5-6 | 16/10691/453634/93171 | 75.1s |
| 2026-12-30T10:55:35.018Z | commit | 1 | - | 1 | committed | - | - | - |
| 2026-12-30T10:57:33.780Z | dispatch | 2 | tests | 1 | done | claude-sonnet-5-6 | 20/14175/648322/71889 | 115.4s |
| 2026-12-30T10:57:36.367Z | red | 2 | - | - | fail | - | - | - |
| 2026-12-30T10:58:40.695Z | dispatch | 2 | tests | 2 | done | claude-sonnet-5-6 | 16/3280/366049/39760 | 63.6s |
| 2026-12-30T11:07:10.993Z | red | 2 | - | - | pass | - | - | - |
| 2026-12-30T11:16:01.543Z | dispatch | 2 | implement | 1 | done | claude-sonnet-5-6 | 22/8521/870015/98271 | 529.4s |
| 2026-12-30T11:23:51.953Z | gate | 2 | - | - | pass | - | - | - |
| 2026-12-30T11:24:41.419Z | dispatch | 2 | risk-review | 1 | pass | claude-sonnet-5-6 | 16/7239/354429/71744 | 48.6s |
| 2026-12-30T11:24:41.575Z | commit | 2 | - | 1 | committed | - | - | - |
| 2026-12-30T11:38:22.284Z | completion | 2 | - | - | e2e-pass | - | - | - |
| 2026-12-30T11:40:03.205Z | dispatch | - | feature-review | 1 | fail | claude-sonnet-5-6 | 18/14498/764225/132767 | 100.0s |
| 2026-12-30T11:40:03.206Z | completion | 2 | - | - | review-fix | - | - | - |
| 2026-12-30T11:48:37.284Z | dispatch | 2 | fix | 3 | done | claude-sonnet-5-6 | 14/5764/340429/46382 | 513.1s |
| 2026-12-30T11:56:20.091Z | gate | 2 | - | - | fail | - | - | - |
| 2026-12-30T11:56:20.092Z | stop | - | - | - | completion-fix-failed | - | - | - |
| 2026-12-30T11:57:18.251Z | dispatch | - | spec-revise | 2 | done | claude-sonnet-5-6 | 22/4412/593797/70040 | 35.1s |
| 2026-12-30T12:05:24.620Z | dispatch | 2 | fix | 4 | done | claude-sonnet-5-6 | 16/5066/398986/49353 | 481.7s |
| 2026-12-30T12:13:13.268Z | gate | 2 | - | - | pass | - | - | - |
| 2026-12-30T12:13:50.978Z | dispatch | 2 | risk-review | 4 | pass | claude-sonnet-5-6 | 14/5896/208793/50949 | 36.9s |
| 2026-12-30T12:13:51.158Z | commit | 2 | - | 4 | committed | - | - | - |
| 2026-12-30T12:28:29.421Z | completion | 2 | - | - | e2e-pass | - | - | - |
| 2026-12-30T12:30:13.342Z | dispatch | - | feature-review | 2 | pass | claude-sonnet-5-6 | 18/15489/863395/162400 | 103.0s |
| 2026-12-30T12:30:13.348Z | completion | 2 | - | - | review-pass | - | - | - |

## Steps

| Step | Attempts | Outcome |
| --- | --- | --- |
| 1 | 1 | committed |
| 2 | 4 | committed |

Stops: completion-fix-failed

## Decisions and deviations

### Step 1

- Decision (implement a1): [auto] The show-more state now lives in `RecentExpenses`, and both dashboards give it every expense already in display order.
- Decision (implement a1): [auto] A saved rate that is not a finite number above zero counts as no rate, the same rule the balances use.
- Decision (implement a1): [auto] The budget's "Over budget." and "Remaining budget is incomplete." lines and the category incompleteness line are `role="status"`, like the existing dashboard warnings.
- Decision (implement a1): [auto] `SharedTripHome` already has the `exportExpenses` slot from the Contract, but nothing passes it in this Step.
- Deviation (implement a1): In e2e/see-trip-dashboard-and-csv.spec.ts, the `section()` helper passed `has:` a locator starting at `getByRole('main')`. Playwright resolves that inside each section, so it could never match. It now uses `page.getByRole('heading', { name, exact: true })`, which names the same heading; no title, assertion or expected value changed.
- Deviation (implement a1): The Step lists edits to e2e/017-join-a-shared-trip-via-link.spec.ts, e2e/start-a-shared-trip.spec.ts and e2e/support/sharedTrips.ts, but none was needed because the older specs pass unchanged.
- Deviation (implement a1): The Stop-if did not hold: components/ShareTripLink.tsx imports only the named `TripScreenRows` export from the SharedTripHome file, not the `SharedTripHome` component.

### Step 2

- Decision (implement a1): [auto] ExportExpenses ignores a second press while a read is running, using useSubmitOnce, and disables the button meanwhile.
- Decision (implement a1): [auto] The "nothing to export" line is styled like the one on Settings, and the failure line uses the danger notice.
- Decision (implement a1): [auto] REFERENCE.md now also lists the files Step 1 added (lib/tripDashboard.ts, DashboardSections.tsx and TripDashboard.tsx), because they were missing from it.
- Deviation (implement a1): The Step lists components/SharedTripHome.tsx, e2e/start-a-shared-trip.spec.ts and e2e/support/sharedTrips.ts as changed, but none needed a change: the exportExpenses slot was already there and the older tests pass as they are.
- Deviation (implement a1): e2e/see-trip-dashboard-and-csv.spec.ts shows as modified only because of the tests written for this step before this attempt; I did not edit it.
- Decision (fix a3): [auto] A category legend entry with an amount shows the amount and percent under the name at every screen width, and a very long amount may wrap; the solo dashboard, which passes no amount, looks as before.
- Decision (fix a3): [auto] `CategoryLegend` stays in components/CategoryPieChart.tsx beside the chart, so no new file was added.
- Decision (fix a3): [auto] The review note about quoting cells that contain `;` was not applied, because it would change the spec's CSV quoting rule; it is a question for the owner.
- Deviation (fix a3): The fix changes files from Step 1 (components/CategoryPieChart.tsx, components/DashboardSections.tsx, lib/tripDashboard.ts) and lib/tripApi.ts, which Step 2 does not list, because the review findings point at them.
- Decision (fix a4): [auto] A category legend entry with an amount shows the amount and percent under the name at every screen width, and the solo dashboard, which passes no amount, looks as before.
- Decision (fix a4): [auto] The show-more buttons are now a private `ShowMoreControls` component in components/DashboardSections.tsx, with the same texts and behaviour.
- Decision (fix a4): [auto] The review note about quoting CSV cells that contain `;` was not applied, because it would change the spec's quoting rule; it is a question for the owner.
- Deviation (fix a4): The fix changes files from Step 1 (components/CategoryPieChart.tsx, components/DashboardSections.tsx, lib/tripDashboard.ts) and lib/tripApi.ts, because the review findings point at them.
- Deviation (fix a4): Beyond review-fix.patch, `RecentExpenses` was split and the rate check in `tripFigures` was condensed so that both are under 60 lines, as the brief requires.

## Totals

- Events: 34
- Wall time: 10h 37m 12s (first to last event)

| Model | In | Out | Cache read | Cache write |
| --- | --- | --- | --- | --- |
| claude-sonnet-5-6 | 390 | 233277 | 15054013 | 1808041 |

## Completion

### Summary
A shared trip has its own dashboard (total, budget left, category chart) and a CSV export. A missing rate marks figures
incomplete instead of hiding them or converting wrongly.

### Verification
Both Steps passed their gates and reviews first time; the feature review failed once (phone layout of the category list,
two code-shape points), was fixed and passed.

### Manual checks pending
Open a shared trip's dashboard on a real phone and check the category list with large amounts.

### Follow-ups
- A spreadsheet that uses ";" as its list separator could read part of an unquoted cell as a formula; quoting cells that
  contain ";" would close this.
