# Design: safety-batch

Status: reviewed
Intent: docs/requirements/safety-batch-intent.md
Decomposition: docs/requirements/safety-batch.md

## Shape

Five ideas carry the goal; every slice builds on them.

1. **One table of confirmed refusals.** A server reply counts as "the trip is gone" or "you are not a member" only when
   it carries a known `code`. A bare 404, a 500, an HTML page or no reply never does. The table is shared by the routes
   that send a code and the client that reads it.
2. **One way to call the API and one way to load a shared-trip screen.** Today five modules each hold a copy of the
   headers and the error text, and five screens each resolve the viewer, load, and fail with no way to try again. Those
   copies become one client, one hook and one component, which own the timeout, "Retry", overtaken reads and the
   forgetting of a membership.
3. **One membership check on the server**, by trip id and token, never by share link.
4. **One lock.** Everything that must be recorded once runs inside one transaction holding the trip row.
5. **One confirmation panel**, used for New trip, Reset, first share and a currency change.

New test files (`e2e/<slice>.spec.ts`) are not listed under `Adds:`. Paths under `app/` and `prisma/` are exact.

## Modules

New:

- `lib/tripErrors.ts`: the table of refusals shared by server and client (see Extension points). Pure. May import: `lib/expenses.ts`. Must not import: `lib/storage.ts`, `lib/db.ts`, React.
- `lib/tripApi.ts`: the only HTTP client for trip and join routes. Owns the auth headers, `ParticipantAuth` (moved from `lib/participants.ts`), JSON parsing, the timeout and `TripResult`. May import: `lib/tripErrors.ts`. Must not import: `lib/storage.ts`, `lib/db.ts`, React.
- `lib/membership.ts`: who this device is on a shared trip, checking it with the server, and forgetting it. May import: `lib/storage.ts`, `lib/join.ts`, `lib/tripApi.ts`, `lib/sharedExpenses.ts` (for `TRIP_CREATOR_ID`). Must not import: `lib/db.ts`, React.
- `hooks/useSharedTrip.ts`: loads one shared-trip screen. May import: `lib/membership.ts`, `lib/tripApi.ts`, `next/navigation`. Must not import: `lib/storage.ts`, `lib/db.ts`.
- `components/TripLoadState.tsx`: what every shared-trip screen shows when it is not ready. May import: `hooks/useSharedTrip.ts` (types), `next/link`. Must not import: `lib/storage.ts`.
- `lib/tripAccess.ts`: server-only membership check and trip summary. Takes the Prisma client or transaction as an argument. May import: `lib/tripErrors.ts`, types of `@prisma/client`. Must not import: `lib/db.ts`, `lib/storage.ts`.
- `app/api/join/membership/[tripId]/route.ts`: `GET`, the caller's own membership; answers the trip summary. May import: `lib/db.ts`, `lib/tripAccess.ts`.
- `components/ConfirmPanel.tsx`: the one full-width "say what happens, then confirm or cancel" panel. Must not import: anything under `lib/`.
- `hooks/useSubmitOnce.ts`: the one guard against a second tap. Must not import: anything under `lib/`.
- `lib/tripLock.ts`: server-only; runs work in one transaction that holds the trip row. Takes the Prisma client as an argument. Must not import: `lib/db.ts`, `lib/storage.ts`.
- `lib/tripLedger.ts`: server-only; loads a trip's expenses, rates and settlements and nets them. Takes the client or transaction as an argument. May import: `lib/balances.ts`. Must not import: `lib/db.ts`, `lib/storage.ts`.
- `lib/paymentRetry.ts`: client-only; remembers the retry key of a payment whose outcome is unknown. Pure. Must not import: `lib/storage.ts`.
- `lib/localDate.ts`: today's date where the device is. Pure, no imports.

Existing, with the role they keep:

- `lib/storage.ts`: still the only reader and writer of saved app data; no new key and no changed shape.
- `lib/join.ts`, `lib/participants.ts`, `lib/sharedExpenses.ts`, `lib/balances.ts`, `lib/sharedTrip.ts`: keep their function names and pure logic; their fetch wrappers become thin calls to `lib/tripApi.ts` that return `TripResult`. Their own `FRIENDLY_ERROR` and `authHeaders` copies are deleted.
- `lib/trip.ts`, `lib/expenses.ts`, `lib/currency.ts`: domain rules with injected storage functions, as today.

## Shared helpers

- `tripRequest<T>(path, { method, auth, body, timeoutMs })` in `lib/tripApi.ts`: returns `TripResult<T>` = `{ ok: true; data: T }` or `{ ok: false; failure: TripFailure }`. `TripFailure` is `{ kind: "no-reply" | "server-error" | TripErrorCode; message: string }`. A thrown fetch or a timeout is `no-reply`; an unreadable body, a 5xx, or a refusal without a known code (or with a code whose status does not match the table) is `server-error`. For those two `message` is the existing "Could not reach the server. Check your connection and try again."; for a known code it is the table's. `REPLY_TIMEOUT_MS` (10 000) is passed for every read and for deleting a trip; it is not passed for joining, creating a trip or creating an expense, where giving up early would invite a duplicate. Used by: `keep-trip-access`, `warn-before-affecting-friends`, `record-shared-money-once`, `reliable-expense-entry`.
- `resolveViewer(token)` in `lib/membership.ts`: reads this device's role for a `/trips/<token>` address. Returns `TripViewer` (`role`, `tripId`, `auth`, `optionId`, plus `localTrip` for the creator or `joined` for a member) or null. Replaces the four copies in `ManageParticipants`, `TripBalances`, `SharedExpenseForm` and `SharedExpenseDetail`. The token in the address is only a local name for the trip: a member keeps the one stored when they joined, so old addresses keep working after a new link. Used by: `keep-trip-access`.
- `loadMembership(viewer)` and `forgetMembership(tripId, participantToken)` in `lib/membership.ts`: the first calls the membership route and refreshes the saved trip summary; the second removes exactly that entry, matched on both values. `forgetMembership` is the only code that removes a membership, called after a `trip-gone` or `not-a-member` reply or a successful Leave. Used by: `keep-trip-access`.
- `useSharedTrip<T>(token, load, accept?)` in `hooks/useSharedTrip.ts`: state is `loading`, `failed` (with `kind`), `out` (`removed` or `deleted`) or `ready` (`viewer`, `data`). Returns also `reload()` (keeps showing the current data until the answer arrives; also what "Retry" calls), `setData(data)` for a write that returns fresh data, and `reportFailure(failure)`, which a screen calls after a failed write: it moves to `out` for a confirmed code and returns true, otherwise returns false and the screen shows `failure.message`. A counter makes a read that a newer read or `setData` has overtaken change nothing. No viewer, or one `accept` rejects, redirects to `/`. Only a member is forgotten; for a creator, `trip-gone` shows the message and keeps the stored link, and `not-a-member` is treated as `failed`. `load` and `accept` must be stable (module-level or `useCallback`). Used by: `keep-trip-access`, `record-shared-money-once`.
- `TripLoadState` in `components/TripLoadState.tsx`: `{ heading, state, onRetry }`. Nothing while loading, as today. `failed`: heading, one `role="alert"` paragraph and a "Retry" button. `out`: heading, one `role="alert"` paragraph and "Back to home". The failed text starts "This trip could not be loaded." For `no-reply` it goes on "Could not reach the server. Check your internet connection and try again." (existing tests look for both phrases); for `server-error`, "The server had a problem. Try again." Used by: `keep-trip-access`.
- `requireTripMember(client, request, tripId)` and `requireTripCreator(client, request, tripId)` in `lib/tripAccess.ts`: return `{ ok: true; trip; member }` (`member` is `{ role: "creator" }` or `{ role: "participant"; participantId }`) or `{ ok: false; response }`, trip lookup first, then the token, and always before a field is validated. They replace the nine inline copies. A member's token on a creator-only route gets a plain 403 with no code, because that person has not been removed. Used by: `keep-trip-access`, `record-shared-money-once`.
- `toTripSummary(trip)` in `lib/tripAccess.ts`: the public trip fields; replaces the two copies in the join route and serves the membership route. Used by: `keep-trip-access`.
- `refuse(code)` in `lib/tripErrors.ts`: the `Response` for a code: `{ error, code }` with the table's status. Used by: `keep-trip-access`, `record-shared-money-once`, `reliable-expense-entry`.
- `ConfirmPanel` in `components/ConfirmPanel.tsx`: `{ title, headingLevel, children, confirmLabel, tone, pending, error, onConfirm, onCancel }`; the body is a `role="alert"` block, `error` a second one. `NewTripConfirm` and `ResetAppDataConfirm` become text-only wrappers of it. The dialogs that sit over a list (`ConfirmParticipantAction`, `ConfirmSettleBalance`, `AddCategoryModal`) stay as they are. Used by: `warn-before-affecting-friends`, `safe-country-change`.
- `useSubmitOnce()` in `hooks/useSubmitOnce.ts`: `{ pending, run(task) }`. A ref is set before the task starts, so a second tap in the same tick is ignored. The task answers `"done"` (stay closed, the screen is leaving) or `"again"` (open for another try); a throw also reopens. Used by: `warn-before-affecting-friends`, `record-shared-money-once`, `safe-country-change`, `reliable-expense-entry`.
- `withTripLock(client, tripId, run)` in `lib/tripLock.ts`: one interactive transaction that first selects the trip row `FOR UPDATE`, then calls `run(tx)`. It sets `maxWait` and `timeout` to 10 s, since the defaults are short for a cold Neon connection. The membership check, every read the decision depends on and the write all happen inside `run`, on `tx`. A missing trip row is not an error here: `requireTripMember` answers it. Used by: `record-shared-money-once`.
- `loadTripBalances(client, trip)` in `lib/tripLedger.ts`: the balances of a trip; replaces the copy shared by the balances and settlements routes. It marks a share `departed` when `participantId` is null and `participantIdSnapshot` is not. Used by: `record-shared-money-once`.
- `partitionShares(shares, options)` and `remainingAmount(total, fixedShares)` in `lib/sharedExpenses.ts`: split an expense's shares into departed (fixed) and current, and the amount, in cents, left to divide. Used by: `record-shared-money-once`.
- `createPaymentRetry()` in `lib/paymentRetry.ts`: `keyFor({ fromId, toId, amount })` gives the same key until `clear()`; a different amount or balance gets its own. The balances screen holds one in a ref and clears it whenever fresh balances arrive. Used by: `record-shared-money-once`.
- `localToday(now?)` in `lib/localDate.ts`: `YYYY-MM-DD` from the device's local year, month and day. Used by: `reliable-expense-entry`.
- `MAX_EXPENSE_AMOUNT` and `EXPENSE_LIMIT_MESSAGE` in `lib/expenses.ts`: 999,999,999 and "Enter an amount of 999,999,999 or less.", the text built from the number. `validateExpenseForm`, the expense route and the refusal table all use them. Used by: `reliable-expense-entry`.

## Extension points

- Trip refusals: `lib/tripErrors.ts`. `TRIP_ERRORS` is a `Record<TripErrorCode, { status; error; message; leaves: "removed" | "deleted" | null }>`: `error` is what the route sends, `message` what the client shows, `leaves` whether it proves the person is out. A slice extends it by adding a code to the `TripErrorCode` union, and then a missing row is a compile error. `keep-trip-access` creates it with `trip-gone` (404, "This trip is no longer available.", deleted), `not-a-member` (403, "You have been removed from this trip.", removed) and `link-invalid` (404, the existing invalid-link sentence); `record-shared-money-once` adds `balance-changed` (409, "This balance has changed. Nothing was recorded.") and `members-changed` (409, "The people on this trip have changed. Nothing was saved. Check the split and save again."); `reliable-expense-entry` adds `expense-amount-too-large` (400). Used by: `keep-trip-access`, `record-shared-money-once`, `reliable-expense-entry`.
- Shared-trip screen: `hooks/useSharedTrip.ts` with `components/TripLoadState.tsx`. A slice extends it by passing its own `load` function and rendering only the `ready` state. Used by: `keep-trip-access`, `record-shared-money-once`.
- Trip route guard: `lib/tripAccess.ts`. A route extends it by calling `requireTripMember` or `requireTripCreator` before anything else. Used by: `keep-trip-access`, `record-shared-money-once`.
- Record-once write: `lib/tripLock.ts`. A route extends it by doing its check and its write inside `withTripLock`. Used by: `record-shared-money-once`.
- Confirmation panel: `components/ConfirmPanel.tsx`. A slice extends it by passing its own title, text and labels. Used by: `warn-before-affecting-friends`, `safe-country-change`.
- Trip setup submit (existing): the `submit` prop of `components/TripSetupForm.tsx`. A slice extends it by passing another submit function; it may now return a promise. Used by: `warn-before-affecting-friends`.

## Boundaries

- B1: `lib/db.ts` is imported only by files under `app/api/`.
- B2: No file under `components/` or `hooks/`, and no file under `app/` outside `app/api/`, imports `lib/db`, `@prisma/client`, `lib/tripAccess`, `lib/tripLock` or `lib/tripLedger`.
- B3: No file under `components/` or `hooks/`, and no file under `app/` outside `app/api/`, calls `fetch(`.
- B4: In `app/`, `components/`, `hooks/` and `lib/`, `localStorage.` is used only in `lib/storage.ts`, `lib/theme.ts` and `app/layout.tsx`, comments aside.
- B5: `STORAGE_KEYS` in `lib/storage.ts` holds exactly the seven keys `trip`, `expenses`, `categories`, `exchangeRates`, `sharedTripLink`, `joinedTrips` and `createdTrips`, with their present values.
- B6: In `app/`, `components/`, `hooks/` and `lib/`, raw SQL (`$queryRaw`, `$executeRaw` or `FOR UPDATE`) appears only in `lib/tripLock.ts`.
- B7: The name `clearSharedTripLink` appears only in `lib/storage.ts`, `lib/trip.ts` and `app/trip/new/page.tsx` among the files of `app/`, `components/`, `hooks/` and `lib/`.
- B8: Every `route.ts` under `app/api/trips/[id]/` and `app/api/join/membership/` names `x-creator-token`, `requireTripMember` or `requireTripCreator`.
- B9: In `app/`, `components/`, `hooks/` and `lib/`, the number 999999999, with or without `_` or `,` between its digits, appears only in `lib/expenses.ts`.
- B10: `prisma/migrations/` holds the seven existing migration folders and at most one more, `20261229000000_add_settlement_retry_key`, whose SQL has no `DROP`, `DELETE`, `UPDATE`, `TRUNCATE`, `RENAME` or `SET NOT NULL`.
- B11: `package.json` names `next` and `eslint-config-next` at one same exact version, with no range sign.
- B12: None of `lib/tripErrors.ts`, `lib/tripApi.ts`, `lib/tripAccess.ts`, `lib/tripLock.ts`, `lib/tripLedger.ts`, `lib/paymentRetry.ts` and `lib/localDate.ts`, where it exists, imports `lib/storage` or `react`.

## Slices

### patched-framework-fresh-install

Adds:

Changes:
- `package.json`
- `package-lock.json`
- `prisma.config.ts`
- `.github/workflows/cicd.yml`
- `AGENTS.md`
- `REFERENCE.md`

Uses: nothing shared.

- `prisma.config.ts` gives a `datasource` only when `DATABASE_URL`, read after `.env.local` is loaded and trimmed, is not empty. No placeholder address. `lib/db.ts` needs no change: it connects on the first query.
- Prove that `prisma migrate deploy` without an address fails and names the missing address. If Prisma's own message does not, the config throws a plain one for commands that need a database, and still not for `generate`.
- In the workflow only the job that installs, lints and builds runs without an address, so CI proves the fresh install; the comment saying `prisma generate` needs one is corrected.
- `AGENTS.md` is listed because `next dev` rewrites its managed block after an upgrade; commit it only if it does.

### keep-trip-access

Adds:
- `lib/tripErrors.ts`
- `lib/tripApi.ts`
- `lib/membership.ts`
- `lib/tripAccess.ts`
- `hooks/useSharedTrip.ts`
- `components/TripLoadState.tsx`
- `app/api/join/membership/[tripId]/route.ts`

Changes:
- `lib/join.ts`
- `lib/participants.ts`
- `lib/sharedExpenses.ts`
- `lib/balances.ts`
- `components/SharedTripView.tsx`
- `components/JoinTrip.tsx`
- `components/ManageParticipants.tsx`
- `components/TripBalances.tsx`
- `components/SharedExpenseForm.tsx`
- `components/SharedExpenseDetail.tsx`
- `app/api/join/[token]/route.ts`
- `app/api/trips/[id]/route.ts`
- `app/api/trips/[id]/regenerate/route.ts`
- `app/api/trips/[id]/participants/route.ts`
- `app/api/trips/[id]/participants/[participantId]/route.ts`
- `app/api/trips/[id]/expenses/route.ts`
- `app/api/trips/[id]/expenses/[expenseId]/route.ts`
- `app/api/trips/[id]/balances/route.ts`
- `app/api/trips/[id]/exchange-rates/route.ts`
- `app/api/trips/[id]/settlements/route.ts`
- `REFERENCE.md`

Uses: `tripRequest`, `resolveViewer`, `loadMembership`, `forgetMembership`, `useSharedTrip`, `TripLoadState`, `requireTripMember`, `requireTripCreator`, `toTripSummary`, `refuse`, the trip refusals table. Existing: `findJoinedTrip`, `getJoinedTrips`, `saveJoinedTrips`, `JoinedTripSummary`, `buildAttributionOptions`.

- Route changes stop at the token check and the join route's coded 404; validation and response bodies stay as they are. In the single-expense route the token is now checked before the expense is looked up, so "Expense not found." (no code) goes only to members. In participant removal, a removed person choosing Leave gets `not-a-member`.
- The membership route sits under `/api/join/` because an existing test (018, "while offline") simulates a lost connection by blocking `/api/join/**`; anywhere else would force a change to a test whose behaviour stays. It accepts a member's token only.
- `SharedTripView` accepts only a member; a creator still goes home, as today.
- `JoinTrip` decides in this order. The current link of this device's own shared trip: go to `/`. A token this device joined with: go to `/trips/<token>`, which checks it. Otherwise resolve the link: `link-invalid` shows the invalid sentence, with no "Back to home" link (existing tests count it); any other failure shows `TripLoadState` with "Retry"; a trip whose id is this device's own shared trip goes to `/`; one whose id matches a joined entry goes to that entry's address; else the name form. It keeps its own small state, with the same overtaken-read rule, because it has no viewer yet.
- `SharedExpenseForm` and `SharedExpenseDetail` each render an inner component, in the same file, once `ready`, whose state starts from the loaded data. This removes the effect that re-seeds a form the person has begun to fill.
- A failed write keeps what was typed unless `reportFailure` returns true.

### warn-before-affecting-friends

Adds:
- `components/ConfirmPanel.tsx`
- `hooks/useSubmitOnce.ts`

Changes:
- `lib/sharedTrip.ts`
- `lib/trip.ts`
- `lib/storage.ts`
- `components/NewTripConfirm.tsx`
- `components/ResetAppDataConfirm.tsx`
- `components/ShareTripLink.tsx`
- `components/TripSetupForm.tsx`
- `app/trip/new/page.tsx`
- `app/settings/page.tsx`
- `e2e/016-generate-shareable-trip-link.spec.ts`
- `REFERENCE.md`

Uses: `ConfirmPanel`, `useSubmitOnce`, `tripRequest`, the trip setup submit point. Existing: `getSharedTripLink`, `clearSharedTripLink`, `getJoinedTrips`, `isStorageAvailable`, `generateShareLink`.

- `deleteSharedTrip(link)` returns `TripResult` and waits. Success and `trip-gone` both mean gone; every other answer, including a 403, is a failed delete.
- `submitNewTrip` becomes async and takes the id of the shared trip the creator was told about (or null). In order: validate; read the stored link again and answer `needs-confirmation`, changing nothing, if it is not the one told about; check that storage works; delete and wait; only then clear the link, the expenses and the rates, and save the trip. A failed delete answers `delete-failed` and changes nothing. The page shows the warning again for the first and the setup form keeps its values for the second.
- `resetAppData()` never removes the shared link or the joined trips. It removes expenses, categories and rates, and the trip only when no shared link is stored. The settings page compares the stored link with what its warning said before calling it, and shows the shared warning instead when they differ. The warning mentions joined trips only when there are any.
- `ShareTripLink` shows `ConfirmPanel` in its own section after "Invite friends"; the request goes out on confirm. `generateShareLink` reads the stored link first and returns it when one exists, so a share made in another tab is never overwritten and its creator token never lost. Its two hand-written in-flight guards become `useSubmitOnce`.
- Existing test changes: only the tests of 016 that create a link through the screen gain the confirm step. The new-trip test there needs no change.

### record-shared-money-once

Adds:
- `lib/tripLock.ts`
- `lib/tripLedger.ts`
- `lib/paymentRetry.ts`
- `prisma/migrations/20261229000000_add_settlement_retry_key/migration.sql`

Changes:
- `prisma/schema.prisma`
- `lib/types.ts`
- `lib/tripErrors.ts`
- `lib/balances.ts`
- `lib/sharedExpenses.ts`
- `components/TripBalances.tsx`
- `components/ConfirmSettleBalance.tsx`
- `components/SharedExpenseDetail.tsx`
- `components/AttributionFields.tsx`
- `app/api/trips/[id]/settlements/route.ts`
- `app/api/trips/[id]/balances/route.ts`
- `app/api/trips/[id]/expenses/[expenseId]/route.ts`
- `app/api/trips/[id]/participants/[participantId]/route.ts`
- `REFERENCE.md`

Uses: `withTripLock`, `loadTripBalances`, `createPaymentRetry`, `partitionShares`, `remainingAmount`, `requireTripMember`, `refuse`, `useSharedTrip`, `useSubmitOnce`, `tripRequest`, the trip refusals table. Existing: `getTripBalances`, `calculateEvenSplit`, `validateAttribution`, `toSharesPayload`.

- Migration: a nullable `Settlement.retryKey` and a unique index on `(tripId, retryKey)`. Old rows, and code already live, leave it null. Create it with `prisma migrate dev --create-only` and rename the folder to the path above.
- Settling, all under the lock: membership, field checks, then the retry key. A key already stored for the same two people and amount answers the current balances and records nothing; the same key with anything else is a 400. Then an amount above what is outstanding is `balance-changed`. The key is optional in the request, so a page opened before the release still works.
- After `balance-changed` the screen shows the message and calls `reload()`; the message stays while the balances refresh.
- A split save sends the whole split: departed shares at their stored amount plus the current members' shares. Under the lock the server answers `members-changed` when a departed share is missing or differs, or when the payer or a new share names someone no longer on the trip; then it checks the sum. It leaves the departed rows untouched and replaces only the others. A page opened before the release leaves departed shares out and is therefore refused, not obeyed.
- After `members-changed` the detail screen reloads, leaves edit mode and keeps the message on view.
- Removing a participant takes the same lock, so a removal and a split save happen one after the other.
- `AttributionFields` gets an optional `fixedShares` list, shown as name and amount with no control, and is given the remaining amount to divide. With nothing left to divide, no current member needs to be selected; the other callers are unchanged.
- `getTripBalances` today gives the rounding remainder of a converted expense to whichever share is last, so an edit could move a departed person's debt by a cent. New rule: a `departed` share is always its own rounded conversion; the remainder goes to the last current share, or, when there is none, to the payer's credit. Expenses with no departed share give the same result as today.
- The two expense routes each keep their own validation and response code, as today; merging them is outside this goal.

### safe-country-change

Adds:

Changes:
- `lib/trip.ts`
- `lib/currency.ts`
- `components/TripEditForm.tsx`
- `components/ExchangeRateForm.tsx`
- `REFERENCE.md`

Uses: `ConfirmPanel`, `useSubmitOnce`. Existing: `getTripFormValues`, `validateTripForm`, `getCurrencyForCountry`, `saveExchangeRates`, `setExchangeRate`, `validateExchangeRateInput`.

- `changeTripCountry(values, country, savedTrip)` in `lib/trip.ts`: empties the budget whenever the chosen currency changes, puts the saved budget back when it returns to the saved currency, and leaves it alone when the currency is the same.
- `submitTripEdit(values, confirmed, deps)` in `lib/trip.ts`: validates, reads the saved trip again, and when the currency differs from it answers `needs-currency-confirmation` with both currencies, unless `confirmed` names exactly that pair. Once confirmed it clears the rates first and then saves the trip and its new budget in one write, so a failure half way can lose rates but never leaves an old rate or budget beside the new currency.
- `TripEditForm` keeps its state and shows `ConfirmPanel` in place of the form. The field keeps the label "Budget (optional)", which an existing test uses, and a hint under it names the currency to enter.
- `submitExchangeRate` in `lib/currency.ts` reads the saved trip's currency at the moment of saving and refuses the rate when it is not the one on screen. `ExchangeRateForm` calls it.

### reliable-expense-entry

Adds:
- `lib/localDate.ts`

Changes:
- `lib/expenses.ts`
- `lib/tripErrors.ts`
- `components/ExpenseForm.tsx`
- `components/SharedExpenseForm.tsx`
- `app/api/trips/[id]/expenses/route.ts`
- `REFERENCE.md`

Uses: `localToday`, `MAX_EXPENSE_AMOUNT`, `EXPENSE_LIMIT_MESSAGE`, `useSubmitOnce`, `refuse`, `tripRequest`, the trip refusals table. Existing: `validateExpenseForm`, `submitExpense`, `getInitialExpenseFormValues`, `useUnsavedChangesWarning`.

- Both forms take their first date from `getInitialExpenseFormValues` and `localToday`; the shared form stops building its own starting values.
- The limit is checked in `validateExpenseForm`, after "greater than 0", so both forms get it, and in the expense route after its own amount check. Stored expenses are never checked, and split editing does not apply the limit.
- Both forms use `useSubmitOnce` and answer `"done"` after a successful save. The shared form's present guard reopens before the next page appears, so a late second tap could record twice.
