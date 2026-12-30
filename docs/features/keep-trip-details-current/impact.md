# Keep Shared Trip Details And Rates Current — Impact

> Spec: [spec.md](spec.md). Date: 2026-12-29.

## Files

Paths checked with `git ls-files`; "opened" means read in full, "grep" a `git grep` of the name or path.

| Path | Class | Verified | Callers affected | Why |
| ---- | ----- | -------- | ---------------- | --- |
| `prisma/migrations/20261230010000_add_trip_editors/migration.sql` | add | free; in the design's Adds | none | two nullable columns |
| `lib/sharedRates.ts` | add | free | new rates screen | client rate calls |
| `components/SharedTripEdit.tsx`, `components/RateEditor.tsx`, `components/SharedExchangeRates.tsx` | add | free | new | screens and the one rate card |
| `app/trips/[token]/edit/page.tsx`, `app/trips/[token]/rates/page.tsx` | add | free | new | the two screens |
| `e2e/keep-trip-details-current.spec.ts` | add | free | none | test rows |
| `prisma/schema.prisma` | change | opened | generated client | two columns |
| `lib/types.ts` | change | opened | importers of the types | `editedByName`, rate types |
| `lib/trip.ts` | change | opened | `TripEditForm`, `app/trip/edit/page.tsx` | shared currency-change check |
| `lib/sharedTrip.ts` | change | opened; grep | `TripSetupForm`, `ShareTripLink`, `ShareLinkPanel` (unchanged exports) | shared details save |
| `lib/tripErrors.ts` | change | opened | `lib/tripApi.ts`, routes | three codes |
| `lib/tripAccess.ts` | change | opened; grep `toTripDetails` | the trip and membership routes | async details, `actorOf` |
| `lib/tripLedger.ts` | change | opened | balances, settlements and single-expense routes (unchanged exports) | `hasSettlement`, `isCurrencyFixed`, `loadTripRates` |
| `lib/currency.ts` | change | opened; grep `getCurrenciesNeedingRates` | `ExchangeRateForm` (same result) | the filter takes anything with a currency |
| `lib/tripScreens.ts` | change | opened; grep `TripScreenRows` | `SharedTripHome`, `ShareTripLink` (Settings gains both rows for an old-link creator) | two screens |
| `lib/join.ts` | change | opened | `JoinTrip` | store the summary only |
| `app/api/trips/[id]/route.ts` | change | opened | `loadTrip` | `PATCH`, names in `GET` |
| `app/api/trips/[id]/exchange-rates/route.ts` | change | opened; grep `exchange-rates` (no client caller; e2e 021, record-shared-money-once, keep-trip-access, safety-batch-acceptance) | those specs | `GET`, guarded `PUT` |
| `app/api/join/membership/[tripId]/route.ts`, `app/api/join/[token]/route.ts` | change | opened | `loadTrip`, `lib/join.ts` | details |
| `components/TripEditForm.tsx` | change | opened; grep | `app/trip/edit/page.tsx` | submit and texts as props |
| `components/ExchangeRateForm.tsx` | change | opened; grep | `app/settings/page.tsx` | solo wrapper |
| `components/SharedTripHome.tsx` | change | opened | `SharedTripView`, `JoinTrip` | "last edited" line |
| `components/JoinTrip.tsx` | change | opened | `/join/[token]` | show details after joining |
| `components/TripBalances.tsx` | change | opened | balances page | link to rates |
| `app/trip/edit/page.tsx` | change | opened; grep `trip/edit` (e2e 016, safe-country-change, safety-batch-acceptance, redesign) | those specs | passes the solo submit; `useStoredOnce` |
| `REFERENCE.md` | change | grep | none | orientation |
| `lib/membership.ts`, `hooks/useSharedTrip.ts`, `components/TripLoadState.tsx`, `components/ConfirmPanel.tsx`, `lib/tripLock.ts`, `lib/tripPeople.ts`, `lib/tripInput.ts`, `lib/countries.ts`, `hooks/useStoredOnce.ts` | read-only | opened | — | reused as they are |
| `lib/storage.ts`, merged migrations, existing `e2e/` files | don't-touch | — | — | no storage or old-test change |

## Safety facts

| Change | Safety fact | Level reached (1–5) | Proof |
| ------ | ----------- | ------------------- | ----- |
| Changing `Trip.currency` | No stored amount is relabelled: each expense carries its own `currency`; rates are deleted in the same transaction; settlements (stored in trip currency) block the change | 3 | `prisma/schema.prisma` (`Expense.currency`), `lib/tripLedger.ts` `loadTripBalances`; rate and settlement writers take the same row lock (`app/api/trips/[id]/settlements/route.ts`, the new `PUT`). Expense `POST` takes no lock, but its insert's foreign-key row lock conflicts with `FOR UPDATE`; an expense that lands just after keeps its own currency and shows as missing a rate |
| Rate write under the lock with `tripCurrency` | A number typed against JPY is never saved into an SGD trip by the app | 3 | the app always sends `tripCurrency`; only one writer of `ExchangeRate` exists (grep `exchangeRate.upsert`) |
| `PUT` needs `confirmed` after a settlement | No deployed client calls this route today | 2 | grep `exchange-rates` in `app`, `components`, `lib` finds only the route and solo storage |
| `budget` and `editedByName` in the join reply | The device stores only the summary | 3 | `lib/join.ts` stores `data.trip` today, so it must pass `summaryOf` (`lib/trip.ts`) |
| Migration | Old code ignores two nullable columns | 3 | no `select *` consumer sends a whole `Trip` row: `lib/tripAccess.ts` builds replies field by field |

**Risks**

- The join reply's extra fields reach local storage: `lib/join.ts` `joinTrip`. Carried by D11, E2E-14.
- `toTripDetails` becomes async; a missed `await` sends `{}`. Carried by E2E-14 and `start-a-shared-trip` E2E-01 (strict body).
- Moving the solo rate card breaks its stale-currency guard: `components/ExchangeRateForm.tsx`. Carried by Step 4's Verify and Stop-if.
- A lost `PATCH` reply followed by the same send is refused as stale. Carried by D6, E2E-08.

**Cleared**

- Old spec bodies for `GET /api/trips/[id]` stay equal: the new field is left out when unset.
- Older specs save rates only before any settlement or with no settlement (021, record-shared-money-once); Step 3's Stop-if checks it by running them.
- Design boundaries B2, B3, B7, B8, B9 hold as the Contract places the reads and the migration.

**Before merge**: the rows E2E-06, E2E-14, E2E-24 and E2E-33. The owner applies the migration to production before merging (intent §7).
