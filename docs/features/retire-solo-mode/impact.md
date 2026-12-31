# One Kind Of Trip, Old Solo Data Handled Safely — Impact

> Spec: [spec.md](spec.md). Date: 2026-12-30.

## Files

Verified with `git ls-files`, `git grep` on imports and names, and by opening the files. Test files of Step 2 are listed in the spec's Step.

| Path | Class | Verified | Callers affected | Why |
| ---- | ----- | -------- | ---------------- | --- |
| `lib/oldTrip.ts` | add | path free | card, `/`, navigation | Old trip reader, CSV, eraser |
| `components/OldTripCard.tsx` | add | path free | `/`, Settings | The offer |
| `components/TripEntryList.tsx` | add | path free | switcher, `/` | Rows out of `TripSwitcher` |
| `lib/storage.ts` | change | opened | deviceTrips, membership, invite, sharedTrip, join, participants, JoinTrip, BottomNav, `/`, settings, the solo pages and components | Raw solo reader, `removeSoloData`; solo writers go |
| `app/page.tsx` | change | opened | — | D11 |
| `app/settings/page.tsx` | change | opened | — | D5 |
| `app/layout.tsx` | change | opened | — | D15 |
| `next.config.ts` | change | opened (empty config) | — | D13 |
| `components/BottomNav.tsx` | change | opened | layout | D12 |
| `components/TripSwitcher.tsx` | change | opened | layout | D7 |
| `components/JoinTrip.tsx` | change | opened | join page | D7: `heldTripHref` |
| `components/TripSetupForm.tsx` | change | opened | `/`, `/trip/new` | Title level under an old trip |
| `lib/deviceTrips.ts`, `lib/tripSwitcher.ts` | change | opened | switcher, `/`, navigation, join | No solo entry |
| `lib/expenses.ts`, `lib/currency.ts`, `lib/trip.ts`, `lib/sharedTrip.ts`, `lib/types.ts` | change | opened, `git grep` of each name | shared forms, rates, `tripDashboard`, ledger | Dead solo functions; the shared ones stay |
| `components/CategoryManager.tsx`, `TripCategories.tsx` (passes `confirmDelete`), `CategoryPieChart.tsx`, `DashboardSections.tsx`, `ExpenseFields.tsx`, `RateEditor.tsx`, `SharedTripEdit.tsx`, `SharedTripHome.tsx`, `TripEditForm.tsx` | change | opened | shared screens | Props and comments only solo used |
| the four solo pages, `Dashboard`, `ExpenseForm`, `ExchangeRateForm`, `ShareTripLink`, `ResetAppDataConfirm`, `lib/categories.ts` | change (delete) | `git grep` of imports: only solo pages, Settings and `/` | — | Design B13 |
| `CLAUDE.md`, `REFERENCE.md`, `features/OVERVIEW.md`, `design.md`, `README.md` | change | `git grep` for solo | — | One kind of trip |
| `lib/export.ts`, `lib/download.ts`, `components/ConfirmDialog.tsx`, `hooks/useStoredOnce.ts` | read-only | opened | — | Reused as they are |
| `app/api/**`, `prisma/**`, `package.json` | don't-touch | — | — | No server change |

## Safety facts

| Change | Safety fact | Level reached (1–5) | Proof |
| ------ | ----------- | ------------------- | ----- |
| Erasing | Shared accesses live only under `sharedTripLink`, `createdTrips` and `joinedTrips`, never in the four solo values | 3 | `lib/storage.ts` `STORAGE_KEYS`; `creatorAccesses` and `heldTrip` (`lib/deviceTrips.ts`) read only the link and created trips; joined trips separate. E2E-25, E2E-26 observe it |
| Erasing the solo trip while an old link is held | Nothing shared reads the solo trip record. Today `resetAppData` keeps it when a link exists; its readers are `deviceEntries`, `homeEntry`, `heldTripHref`, `BottomNav`, `generateShareLink`, `/`, Settings, `ExchangeRateForm` and the solo pages, all changed or deleted | 3 | `git grep -n "getTrip\b" -- app components lib`. Step 2 Stop-if; E2E-26 |
| Reading old data | Every release wrote the fields the shape check requires | 2 | `git log -L` of `Trip` and `Expense` in `lib/types.ts`: unchanged since `e2ce609`; writers are `submitExpense`, `renameCategory`, `buildAndSaveTrip` |
| Deleting solo code | Shared screens import none of the deleted files | 2 | `git grep` of each import path; `TripScreenRows` is exported for `ShareTripLink` only |
| Redirects | `/expenses/:id` does not match `/trips/<token>/expenses/...` | 2 | path patterns anchor at the start; the Next.js guide is `node_modules/next/dist/docs/app/api-reference/config/next-config-js/redirects.md`. Unproven for in-app navigation: Step 2 Stop-if |

**Risks**

- Damaged data read as "nothing" and then erased: today's reads turn damage into a fallback (`lib/storage.ts` `safeGetItem`). Carried by D9 and E2E-05, E2E-07.
- A full device hides the old trip because `isStorageAvailable` writes a probe: D10, E2E-08.
- A device with one solo trip and one joined trip loses the switcher (one entry left); `/` then lists the joined trip (E2E-21).
- Existing tests seeding a solo trip as their setting: listed in Step 2's Notes. Two build tests that read the solo dashboard (patched E2E-02, ACC-27) are replaced in Step 2.

**Cleared**: access tokens (no write to them); the server (no route changes); money under a wrong currency (the CSV writes each expense's own currency, E2E-01).

**Before merge**: run the whole suite with `--workers=1`; E2E-25 and E2E-36 cover the data invariants.

## Older specs opened

Changed or retired: `009`, `010`, `016`, `018`, `020`, `hand-over-a-trip`, `keep-trip-access`, `keep-trip-details-current`, `patched-framework-fresh-install`, `redesign`, `reliable-expense-entry`, `safe-country-change`, `safety-batch-acceptance`, `safety-batch-thermos-b1`, `see-trip-dashboard-and-csv`, `shared-money-acceptance`, `start-a-shared-trip`, `warn-before-affecting-friends`.

Opened or searched and expected to pass unchanged (`017`'s solo-trip test still holds, as joining leaves the stored value alone): `e2e/017-join-a-shared-trip-via-link.spec.ts`, `e2e/019-manage-trip-participants.spec.ts`, `e2e/021-view-trip-balances.spec.ts`, `e2e/022-settle-up-a-balance.spec.ts`, `e2e/correct-shared-expenses.spec.ts`, `e2e/delete-a-shared-trip.spec.ts`, `e2e/invite-by-share-menu-or-qr.spec.ts`, `e2e/keep-trip-categories.spec.ts`, `e2e/record-several-payers.spec.ts`, `e2e/record-shared-money-once.spec.ts`, `e2e/safety-batch-design.spec.ts`, `e2e/safety-batch-thermos-b2.spec.ts`, `e2e/safety-batch-thermos-b3.spec.ts`, `e2e/safety-batch-thermos-b4.spec.ts`, `e2e/shared-money-design.spec.ts`, `e2e/shared-money-thermos-r2.spec.ts`, `e2e/show-members-by-name.spec.ts`, `e2e/undo-a-settlement.spec.ts`, `e2e/retire-solo-design.spec.ts`.
