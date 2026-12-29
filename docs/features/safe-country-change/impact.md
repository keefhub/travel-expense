# A New Currency Never Reuses Old Money — Impact

> Spec: [spec.md](spec.md). Date: 2026-12-29.

## Files

Callers were found with `git grep` for each export over `app`, `components`, `hooks` and `lib`; `e2e/` was searched with `Grep`.

| Path | Class | Verified | Callers affected | Why |
| ---- | ----- | -------- | ---------------- | --- |
| `lib/trip.ts` | change | opened | `TripEditForm` moves from `submitTripSetup` to `submitTripEdit`; `TripSetupForm` (`submitTripSetup`) and `app/trip/new/page.tsx` (`submitNewTrip`) unchanged | ask before a currency change |
| `lib/currency.ts` | change | opened | `ExchangeRateForm`; `Dashboard` and `CategoryPieChart` use other exports, unchanged | refuse an outdated rate |
| `components/TripEditForm.tsx` | change | opened | `app/trip/edit/page.tsx`, same props | confirmation, budget |
| `components/ExchangeRateForm.tsx` | change | opened | `app/settings/page.tsx`, same props | calls `submitExchangeRate` |
| `e2e/safe-country-change.spec.ts` | add | `git ls-files`: free | — | this slice's rows |
| `features/002.edit-active-trip.md` | change | opened | — | says a new country just updates the currency |
| `features/007.exchange-rate-management.md` | change | opened | — | says a valid rate is saved |
| `REFERENCE.md` | change | `grep` for the names above | — | file map |
| `components/ConfirmPanel.tsx` | read-only | opened | — | reused |
| `hooks/useSubmitOnce.ts` | read-only | opened | — | reused |
| `lib/storage.ts` | read-only | opened | — | `getTrip`, `saveTrip`, `saveExchangeRates`, `isStorageAvailable` |
| `lib/countries.ts` | read-only | opened | — | `getCurrencyForCountry` |
| `app/trip/edit/page.tsx`, `app/settings/page.tsx` | read-only | opened | — | pass the trip read at page load |
| `components/Dashboard.tsx` | read-only | opened | — | labels budget and totals with `trip.currency` |
| `lib/membership.ts`, `components/SharedExpenseForm.tsx` | read-only | `git grep localTrip` | — | a creator's shared expense form starts on the local trip's currency |
| `e2e/016-generate-shareable-trip-link.spec.ts` | read-only | `grep` around `/trip/edit` | — | only older test that saves trip settings: budget only, Japan and JPY |
| `e2e/safety-batch-design.spec.ts` | don't-touch | read | — | design boundaries |

## Safety facts

| Change | Safety fact | Level reached (1–5) | Proof |
| ------ | ----------- | ------------------- | ----- |
| `submitTripEdit` | It is the only path from a saved trip that can put a new currency beside an existing rate or budget | 2 | `git grep` for `saveTrip`: `TripSetupForm` (first run, when no trip is saved), `submitNewTrip` (saves empty rates first, `lib/trip.ts:169`), `TripEditForm`. Rate writers: `ExchangeRateForm`, `submitNewTrip`, `resetAppData` (`lib/storage.ts:120`) |
| `submitTripEdit` | Rates cleared first, then one trip write: every partial failure leaves no old rate or budget beside the new currency | 3 | currency and budget are fields of one stored value (`buildAndSaveTrip`, `lib/trip.ts:76-84`); E2E-09, E2E-10 |
| saved-trip read | With storage refusing writes, `getTrip()` answers null although a trip is stored, so the read needs a fallback | 2 | `lib/storage.ts:29`: `safeGetItem` returns the fallback when the write probe fails; E2E-08 |
| `submitExchangeRate` | A rate is stored only while the saved trip has the currency shown on screen | 3 | one rate writer on screen (`components/ExchangeRateForm.tsx:43`), moved into the function; E2E-19, E2E-21 |
| stored shapes | No shape or key changes, so saved data loads as before | 2 | `lib/storage.ts` is not edited |

**Risks**:

- Broken storage read as "no saved trip" would skip the confirmation or give the wrong message (`lib/storage.ts:29`). Certain without the fallback; Contract, E2E-08, E2E-22.
- A settings screen left open holds an old budget string. It is always in the currency of the country that screen shows, so it is never relabelled (D6, E2E-11).
- A creator who changes country then gets the new currency preselected on the shared expense form (`components/SharedExpenseForm.tsx:100`). The currency is a visible field stored with the expense, so nothing is relabelled (D10).

- Not covered (D16): a first-run form left open since before any trip existed (`app/page.tsx` reads the trip once) still calls `submitTripSetup` (`components/TripSetupForm.tsx:48`), which replaces the trip without clearing rates saved meanwhile in another tab. The budget is replaced by the one typed on that form, not relabelled.

**Cleared**: `submitTripSetup` and `submitNewTrip` keep their behaviour. `Dashboard` reads storage at each mount. `next.config.ts` enables no state-preserving navigation, so a form left after `"done"` is mounted afresh next time. No older spec saves a rate through the screen or changes a trip's currency (`Grep` over `e2e/`).

**Before merge**: confirming leaves no old rate or budget (E2E-01); a refused save shows nothing relabelled (E2E-08 to E2E-10); an outdated rate is not stored (E2E-19).
