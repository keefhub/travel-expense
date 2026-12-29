# Members Keep Their Place In A Trip — Feature Specification

> Story: [story.md](story.md). Impact: [impact.md](impact.md). Design: docs/requirements/safety-batch-design.md.
> Version 2 · 2026-12-29

## 1. Scenarios

The story's Gherkin scenarios are the acceptance criteria. They are not copied here; each is named and given the
test rows that prove it.

| Scenario (story.md) | Test rows |
| --- | --- |
| Member opens the trip after the creator makes a new link | E2E-06 |
| Member who opens the new link is not added a second time | E2E-07 |
| An old link admits nobody new | E2E-05, E2E-08 |
| A trip that cannot be checked is kept | E2E-09, E2E-10, E2E-11, E2E-12, E2E-15, E2E-16, E2E-24, E2E-25, E2E-29 |
| Member is told when they are really out | E2E-01, E2E-02, E2E-13, E2E-14, E2E-20, E2E-21, E2E-22, E2E-23, E2E-28, E2E-30, E2E-31 |
| Member is removed while adding an expense | E2E-19 |
| Creator opens their own link | E2E-17, E2E-18 |

## 2. Decisions

- D1 — Membership is found by trip id and participant token, never by share link. [human: intent §2.4]
- D2 — A device forgets a trip only on a reply carrying a known refusal `code` with that code's status. A bare 404 or 403, a 5xx, an unreadable body, a failed request and no reply all keep it. [human: intent §2.4]
- D3 — There are three codes (`trip-gone`, `not-a-member`, `link-invalid`). Existing statuses and `error` texts stay; `code` is added beside them. [auto]
- D4 — Every read gives up after 10 seconds. No write in this slice does, because giving up on a write whose outcome is unknown invites a duplicate. [auto]
- D5 — A creator told `trip-gone` sees the message and keeps the stored link. A creator told `not-a-member` sees the failed state with "Retry", never the removal message. [auto]
- D6 — A removal or deletion is noticed when the member opens one of the trip's screens or acts in it; nothing is checked in the background. [auto]
- D7 — A device that already holds the trip and opens its new link goes to the address it already has. If that membership has since been removed, that screen says so, and opening the link again offers joining. [auto]
- D8 — The membership route answers members only; a creator token alone gets a 403 with no code. [auto]
- D9 — A read that a newer read or a write's answer has overtaken changes nothing and forgets nothing. A `reload` that fails on a screen already showing data moves to the failed or out state. [auto]
- D10 — The creator is recognised by their device holding the trip's current link; an older link of their own shows the invalid-link message and adds nobody. [auto]
- D11 — The header's trip switcher is not changed. Its closed button may keep the old label on the "removed" screen until the next render; the list it opens, and every later screen, no longer holds the trip. [auto]
- D12 — Joining and saving a shared expense keep no time limit; their failure messages stay under the form with what was typed. [auto]

## 3. Contract

### Refusals (`lib/tripErrors.ts`, new, pure)

`type TripErrorCode = "trip-gone" | "not-a-member" | "link-invalid"`.
`TRIP_ERRORS: Record<TripErrorCode, { status: number; error: string; message: string; leaves: "removed" | "deleted" | null }>`:

| code | status | `error` (sent) | `message` (shown) | `leaves` |
| --- | --- | --- | --- | --- |
| `trip-gone` | 404 | `Trip not found.` | `This trip is no longer available.` | `deleted` |
| `not-a-member` | 403 | `Not authorized.` | `You have been removed from this trip.` | `removed` |
| `link-invalid` | 404 | `This link isn't valid.` | `This link isn't valid or the trip is no longer available.` | `null` |

`refuse(code): Response` answers `{ error, code }` with the table's status. Later slices add codes to the union.

### Server guard (`lib/tripAccess.ts`, new, server only)

```ts
type TripMember = { role: "creator" } | { role: "participant"; participantId: string };
type TripAccess = { ok: true; trip: Trip; member: TripMember } | { ok: false; response: Response }; // Trip: Prisma's
requireTripMember(client: Prisma.TransactionClient, request: Request, tripId: string): Promise<TripAccess>
requireTripCreator(client: Prisma.TransactionClient, request: Request, tripId: string): Promise<TripAccess>
toTripSummary(trip: Trip): SharedTripSummary
```

Order, in both: the trip is looked up first (missing: `refuse("trip-gone")`); then the headers `x-creator-token` and
`x-participant-token`; a caller who is neither the creator nor a participant of this trip gets `refuse("not-a-member")`.
`requireTripCreator` answers a participant of the trip with status 403 and `{ error: "Not authorized." }`, no code.
The guard runs before any field is validated and before anything else of the trip is read.

### Routes

| Route | Guard | Change |
| --- | --- | --- |
| `GET`, `POST /api/join/[token]` | none | unknown token: `refuse("link-invalid")`; summary from `toTripSummary` |
| `GET /api/join/membership/[tripId]` (new) | `requireTripMember` | member: 200, the `SharedTripSummary` object itself; creator: 403 `{ error: "Not authorized." }`; failure of the server: 500 `{ error: "Could not load the trip." }` |
| `DELETE /api/trips/[id]`, `POST /api/trips/[id]/regenerate` | `requireTripCreator` | refusals only |
| `GET .../participants`, `POST .../expenses`, `GET`, `PATCH .../expenses/[expenseId]`, `GET .../balances`, `PUT .../exchange-rates`, `POST .../settlements` | `requireTripMember` | refusals only; in the single-expense route the guard runs before the expense is looked up, so `Expense not found.` (404, no code) reaches members only |
| `DELETE .../participants/[participantId]` | `requireTripMember` | then the target (404 `Participant not found.`, no code), then: a participant removing someone else gets 403 `{ error: "Not authorized." }`, no code |

Validation, success bodies and 500 bodies stay as they are.

### Client call (`lib/tripApi.ts`, new, the HTTP client for the calls below; `lib/sharedTrip.ts` keeps its own until the next slice)

```ts
type ParticipantAuth = { role: "creator"; token: string } | { role: "participant"; token: string };
type TripFailure = { kind: "no-reply" | "server-error" | TripErrorCode; message: string };
type TripResult<T> = { ok: true; data: T } | { ok: false; failure: TripFailure };
REPLY_TIMEOUT_MS = 10_000
UNREACHABLE_MESSAGE = "Could not reach the server. Check your connection and try again."
tripRequest<T>(path, options?: { method?; auth?: ParticipantAuth; body?: unknown; timeoutMs?: number }): Promise<TripResult<T>>
```

- A thrown fetch or a timeout (which also covers reading the body) is `no-reply`.
- An unreadable body, a 5xx, or a refusal with no known code, or with a status that differs from the code's, is `server-error`.
- Both of those carry `UNREACHABLE_MESSAGE`; a known code carries the table's `message`. `tripRequest` never throws.
- `ParticipantAuth` lives here (moved from `lib/participants.ts`).

The wrappers keep their names and return `TripResult`: `resolveTripByToken` (`SharedTripSummary`), `joinTrip`
(`{ joined: JoinedTrip; persisted: boolean }`), `getParticipants` (`ParticipantSummary[]`), `removeParticipant`
(`null`), `fetchTripBalances` and `settleBalance` (`{ balances; tripCurrency }`), `createSharedExpense`,
`getSharedExpense` and `updateSharedExpenseAttribution` (`SharedExpense`). The reads (`resolveTripByToken`,
`getParticipants`, `fetchTripBalances`, `getSharedExpense`, the membership call) pass `REPLY_TIMEOUT_MS`. The
`FRIENDLY_ERROR` and `authHeaders` copies in these four modules go.

### Membership on the device (`lib/membership.ts`, new)

```ts
type TripViewer =
  | { role: "creator"; tripId: string; auth: ParticipantAuth; optionId: string; localTrip: Trip | null }
  | { role: "participant"; tripId: string; auth: ParticipantAuth; optionId: string; joined: JoinedTrip };
resolveViewer(token: string): TripViewer | null
loadMembership(viewer: the participant TripViewer): Promise<TripResult<JoinedTrip>>
forgetMembership(tripId: string, participantToken: string): void
```

`resolveViewer`: the creator when the stored shared link's `shareToken` equals `token` (`optionId` is
`TRIP_CREATOR_ID`), else the joined entry with that `shareToken`. `loadMembership` calls the membership route and, on
success, saves the new summary into the matching entry and returns it. `forgetMembership` removes exactly the entry
matching both values and is the only code that removes one. No stored key or shape changes.

### Shared-trip screen (`hooks/useSharedTrip.ts`, `components/TripLoadState.tsx`, new)

```ts
type SharedTripState<T> =
  | { status: "loading" }
  | { status: "failed"; kind: TripFailure["kind"] }
  | { status: "out"; reason: "removed" | "deleted" }
  | { status: "ready"; viewer: TripViewer; data: T };
useSharedTrip<T>(token, load: (viewer: TripViewer) => Promise<TripResult<T>>, accept?: (viewer: TripViewer) => boolean):
  { state: SharedTripState<T>; reload(): void; setData(data: T): void; reportFailure(failure: TripFailure): boolean }
TripLoadState: { heading: string; state: SharedTripState<unknown>; onRetry(): void }
```

- No viewer, or one `accept` rejects: redirect to `/`. `load` and `accept` are stable (module level or `useCallback`).
- A read or write failure whose code has `leaves` set: state `out`; a participant is forgotten with `forgetMembership`. `reportFailure` then returns `true`.
- Creator: `trip-gone` gives `out`, `deleted`, and nothing stored is touched; `not-a-member` gives `failed` with kind `server-error` (`reportFailure` returns `true`).
- Any other failed read: `failed`. Any other failed write: `reportFailure` returns `false`, the screen stays and shows `failure.message`.
- `reload` keeps what is on screen until the answer arrives; "Retry" calls it. Only the newest read counts (D9).
- `TripLoadState` renders nothing for `loading` and `ready`. `failed`: the `<h1>` heading, one `role="alert"` paragraph, a "Retry" button. `out`: heading, one `role="alert"` paragraph, a "Back to home" link to `/`. Layout and classes as the screens' present error blocks, per `design.md`.

### Screens

| Screen | Heading | `load` | `accept` |
| --- | --- | --- | --- |
| `SharedTripView` | `Trip` | `loadMembership` | participants only |
| `ManageParticipants` | `Participants` | `getParticipants` | any |
| `TripBalances` | `Balances` | `fetchTripBalances` | any |
| `SharedExpenseForm` | `Record an expense` | `getParticipants` | participant, or creator with a `localTrip` |
| `SharedExpenseDetail` | `Expense details` | expense and participants; a failure with a `leaves` code from either wins, otherwise the expense read's failure wins | any |

`SharedExpenseForm` and `SharedExpenseDetail` each render an inner component, in the same file, only when `ready`; its
state starts from the loaded data, and no effect copies loaded data into form state. Every write on these screens
(save expense, save split, remove or leave, settle) passes its failure to `reportFailure` and, on `false`, keeps what
was typed and shows the message where it shows it today. A successful Leave calls `forgetMembership`, then goes to `/`.

`JoinTrip` (heading `Join a trip`) keeps its own state, with the same only-the-newest-read rule, and decides in order:

1. `token` is the current link of this device's own shared trip: go to `/`, with no request.
2. This device joined with `token`: go to `/trips/<token>`.
3. Else resolve the link. `link-invalid`: the invalid sentence, with no "Back to home" link. Any other failure: `TripLoadState` failed, with "Retry".
4. The resolved trip is this device's own shared trip: go to `/`. It matches a joined entry's `tripId`: go to `/trips/<that entry's shareToken>`. Else the name form, as today.

A failed join shows `failure.message` under the form.

### Visible text

- `This link isn't valid or the trip is no longer available.`
- `This trip is no longer available.`
- `You have been removed from this trip.`
- Failed, `no-reply`: `This trip could not be loaded. Could not reach the server. Check your internet connection and try again.`
- Failed, any other kind: `This trip could not be loaded. The server had a problem. Try again.`
- Buttons and links: `Retry`, `Back to home`.
- Failed write with no code: `Could not reach the server. Check your connection and try again.`

The two "requires an internet connection" sentences of `SharedTripView` and `JoinTrip` are replaced by the failed state.

### Must not

No new dependency, environment variable, storage key, stored field or database change. No `fetch(` in `components/`,
`hooks/` or `app/` outside `app/api/` (design B3). No `window.location.reload`, DOM manipulation, patched browser
global or module-level mutable state for any of the above. `lib/storage.ts` and `lib/sharedTrip.ts` are not changed.

## 4. Test rows

Terms used below. **T**: a shared trip made with `POST /api/trips` (Japan, JPY, 2026-01-01 to 2026-01-10).
**Alex**: a participant who joined T through the API. **Alex's device**: browser storage holding Alex's joined entry for
T under T's link at that time, written once, so a reload or later navigation does not write it again. **Own trip**: a
solo trip to France (EUR) in the same storage. **Removed**: the creator deletes Alex with `DELETE .../participants/<id>`.
**Deleted**: the creator deletes T. **New link**: `POST .../regenerate`. Alert text is looked for in the screen's own
content, not the Next.js route announcer.

| ID | Scenario | Method | Start | Action | Expected |
| --- | --- | --- | --- | --- | --- |
| E2E-01 | Member is told when they are really out | e2e | T with Alex, then deleted | With Alex's token call participants GET, expenses POST, one expense GET and PATCH, balances GET, exchange-rates PUT, settlements POST, participant DELETE and membership GET; with the creator token call regenerate and trip DELETE (writes send `{}`) | Each: 404, body `{"error":"Trip not found.","code":"trip-gone"}` |
| E2E-02 | Member is told when they are really out | e2e | T with Alex, one expense, then Alex removed | With Alex's token call the nine member calls of E2E-01 (bodies `{}`; participant DELETE on Alex's own id), plus GET of expense id `nope`, and regenerate and trip DELETE | Each: 403, `{"error":"Not authorized.","code":"not-a-member"}`; T still exists for the creator |
| E2E-03 | Permissions | e2e | [guard] T with Alex and Blair | With Alex's token: trip DELETE, regenerate, DELETE Blair | Each: 403, body exactly `{"error":"Not authorized."}`; creator still lists Alex and Blair |
| E2E-04 | Membership route | e2e | T with Alex, then new link | GET `/api/join/membership/<T id>` with Alex's token; again with only the creator token; again with no token | 200 with `id`, `destinationCountry` "Japan", `currency` "JPY", `startDate` "2026-01-01", `endDate` "2026-01-10" and no other key; then 403 `{"error":"Not authorized."}`; then 403 with `code` "not-a-member" |
| E2E-05 | An old link admits nobody new | e2e | No trip for token `no-such-token` | GET, then POST `{"name":"Sam"}`, to `/api/join/no-such-token` | Each: 404, `{"error":"This link isn't valid.","code":"link-invalid"}` |
| E2E-06 | Member opens the trip after the creator makes a new link | e2e | Alex's device with own trip; the stored entry's destination says "Korea"; T then gets a new link | Open the trip from the switcher; use "View participants"; go back, use "Add expense", save 1200 (all fields valid); go to the trip again, use "View balances" | Trip screen shows heading "Japan" and "Joined as Alex."; stored destination is now "Japan"; participants list shows Alex once; the saved expense's detail shows "JPY 1200.00"; balances screen shows heading "Balances" and a line naming Alex; one joined entry with the same participant id |
| E2E-07 | Member who opens the new link is not added a second time | e2e | Alex's device with own trip; T then gets a new link | Open `/join/<new token>`; open the switcher; then "View participants" | Address is `/trips/<old token>`; "Joined as Alex."; no name field; no POST to `/api/join/`; the switcher lists "Japan — Joined" once; one stored entry; participants list shows Alex once |
| E2E-08 | An old link admits nobody new | e2e | [guard] T gets a new link; a browser with empty storage | Open `/join/<old token>` | "This link isn't valid or the trip is no longer available."; no "Your name" field, no "Join" button, no "Back to home" link; creator lists no participant |
| E2E-09 | A trip that cannot be checked is kept | e2e | Alex's device with own trip; every `/api/join/**` request answers 500 `{"error":"x"}` | Open `/trips/<token>`; then stop failing requests and choose "Retry" | First: heading "Trip", alert "This trip could not be loaded. The server had a problem. Try again.", button "Retry", stored joined entries 1, switcher lists "Japan — Joined". After: "Joined as Alex." |
| E2E-10 | A trip that cannot be checked is kept | e2e | Alex's device; `/api/join/**` requests are held and never answered | Open `/trips/<token>`; wait 8 s; wait up to 7 s more; stop holding and choose "Retry" | At 8 s: no "Retry" button. By 15 s: the alert "This trip could not be loaded. Could not reach the server. Check your internet connection and try again." and "Retry"; 1 stored entry. After: "Joined as Alex." |
| E2E-11 | A trip that cannot be checked is kept | e2e | Alex's device; `/api/join/**` requests are aborted | Open `/trips/<token>`; then stop aborting and choose "Retry" | First: the `no-reply` alert of E2E-10 and "Retry"; 1 stored entry. After: "Joined as Alex." |
| E2E-12 | A trip that cannot be checked is kept | e2e | Alex's device; `/api/join/**` answers 404 with an HTML body | Open `/trips/<token>`; then make it answer 403 `{"error":"Not authorized."}` and choose "Retry"; then stop stubbing and choose "Retry" | Both times before the last: the "server had a problem" alert and 1 stored entry. After: "Joined as Alex." |
| E2E-13 | Member is told when they are really out | e2e | Alex's device with own trip; Alex removed | Open `/trips/<token>`; choose "Back to home"; reload; open `/trips/<token>` again | Alert "You have been removed from this trip."; stored entries 0; after "Back to home" no "Switch trip" button, also after reload; the last open lands on `/` |
| E2E-14 | Member is told when they are really out | e2e | Alex's device with own trip; T deleted | Open `/trips/<token>`; choose "Back to home"; reload | Alert "This trip is no longer available."; no "Joined as"; stored entries 0; no "Switch trip" button, also after reload |
| E2E-15 | A trip that cannot be checked is kept | e2e | Alex's device; every `/api/join/**` request answers 500 until "Retry" shows | Open `/trips/<token>`; hold the next request and let later ones through; choose "Retry" twice; once the trip shows, answer the held request with 500 | "Joined as Alex." appears and is still shown 1 s after the held answer; no "Retry" button |
| E2E-16 | A trip that cannot be checked is kept | e2e | Empty storage; `/api/join/**` answers 500; T exists | Open `/join/<token>`; then stop failing and choose "Retry" | First: heading "Join a trip", the "server had a problem" alert, "Retry", no invalid-link sentence. After: "Your name" field |
| E2E-17 | Creator opens their own link | e2e | Storage holds own trip and T's creator link | Open `/join/<current token>` | Address is `/`; heading "Home"; no "Your name" field; no request to `/api/join/`; creator lists no participant |
| E2E-18 | Creator opens their own link | e2e | [guard] As E2E-17, but T has a new link and storage holds that new link, as regenerating on this device leaves it | Open `/join/<old token>` | The invalid-link sentence; no "Your name" field; creator lists no participant; the stored link is unchanged |
| E2E-19 | Member is removed while adding an expense | e2e | Alex's device; `/trips/<token>/expenses/new` open and filled (amount 500); then Alex removed | Choose "Save expense"; then "Back to home" | Alert "You have been removed from this trip."; no form; stored entries 0; no confirm dialog on leaving; creator's balances have `lines` `[]`; "Back to home" ends on trip setup (field "Destination country") |
| E2E-20 | Member is told when they are really out | e2e | Alex's device; Alex removed | Open `/trips/<token>/participants`; reload | Heading "Participants", the removal alert, "Back to home"; no participant names; stored entries 0; the reload lands on `/` |
| E2E-21 | Member is told when they are really out | e2e | One device holding Alex-like entries for two trips, each removed; trip B has one expense | Open trip A's `/expenses/new`; then open trip B's expense detail | Each: the removal alert under "Record an expense" and "Expense details" respectively; no form and no amount shown; stored entries 1 after the first, 0 after the second |
| E2E-22 | Member is told when they are really out | e2e | Alex's device on an expense detail with "Edit split" chosen; then Alex removed | Choose "Save split" | The removal alert; no "Save split"; stored entries 0; the expense's shares read with the creator token are unchanged |
| E2E-23 | Member is told when they are really out | e2e | Alex's device on the participants screen; then Alex removed | Choose "Leave", confirm "Leave" | The removal alert; stored entries 0 |
| E2E-24 | A trip that cannot be checked is kept | e2e | Alex's device; participants GET is aborted | Open `/trips/<token>/participants`; then stop aborting and choose "Retry" | First: the `no-reply` alert and "Retry", 1 stored entry. After: the list with Alex |
| E2E-25 | A trip that cannot be checked is kept | e2e | Alex's device; participants GET answers 500; T has one expense of 1200 | Open `/expenses/new` under the trip, stop failing, choose "Retry"; then fail the single-expense GET with 500, open that expense's detail, stop failing, choose "Retry" | Each first shows the "server had a problem" alert and "Retry"; after it the form with an "Amount" field, then "JPY 1200.00"; 1 stored entry throughout |
| E2E-26 | Creator keeps the link to a deleted trip | e2e | Storage holds T's creator link; T deleted | Open `/trips/<token>/participants` | Alert "This trip is no longer available." and "Back to home"; the stored link is unchanged |
| E2E-27 | Creator is never told they were removed | e2e | Storage holds T's creator link with `creatorToken` "wrong" | Open `/trips/<token>/participants` | The "server had a problem" alert and "Retry"; no "removed" text; the stored link is unchanged |
| E2E-28 | Member is told when they are really out | e2e | Alex's device; Alex removed | Open `/trips/<token>/balances` | Heading "Balances", the removal alert; stored entries 0 |
| E2E-29 | A trip that cannot be checked is kept | e2e | Alex's device; balances GET answers 500 | Open `/trips/<token>/balances`; then stop failing and choose "Retry" | First: the "server had a problem" alert and "Retry", 1 stored entry. After: "Everyone is settled up." |
| E2E-30 | Member is told when they are really out | e2e | T with an expense of 1000 paid by the creator, split 500 and 500 with Alex; Alex's device on balances with "Settle" open; then Alex removed | Confirm the settlement | The removal alert; stored entries 0; creator's balances still show Alex owing 500 |
| E2E-31 | Member is told when they are really out | e2e | As E2E-30, but T is deleted instead | Confirm the settlement | Alert "This trip is no longer available."; stored entries 0 |

## 8. Steps

### Step 1 — Every trip route refuses with a confirmed code, and a member can ask for their own membership

- **Tests:** E2E-01, E2E-02, E2E-03, E2E-04, E2E-05
- **Depends on:** none
- **Files:**
  - add `lib/tripErrors.ts`
  - add `lib/tripAccess.ts`
  - add `app/api/join/membership/[tripId]/route.ts`
  - change `app/api/join/[token]/route.ts`
  - change `app/api/trips/[id]/route.ts`
  - change `app/api/trips/[id]/regenerate/route.ts`
  - change `app/api/trips/[id]/participants/route.ts`
  - change `app/api/trips/[id]/participants/[participantId]/route.ts`
  - change `app/api/trips/[id]/expenses/route.ts`
  - change `app/api/trips/[id]/expenses/[expenseId]/route.ts`
  - change `app/api/trips/[id]/balances/route.ts`
  - change `app/api/trips/[id]/exchange-rates/route.ts`
  - change `app/api/trips/[id]/settlements/route.ts`
  - add `e2e/keep-trip-access.spec.ts`
- **Risk:** high — decides who may read or change a trip, and what counts as a confirmed removal.
- **Verify:**
  - `npx playwright test e2e/keep-trip-access.spec.ts -g "E2E-0[1-5]"` → 5 passed
  - `npx playwright test e2e/016-generate-shareable-trip-link.spec.ts e2e/019-manage-trip-participants.spec.ts e2e/020-attribute-an-expense-to-payer-and-split.spec.ts e2e/021-view-trip-balances.spec.ts e2e/022-settle-up-a-balance.spec.ts --workers=1` → all pass
- **Stop-if:** `/api/join/membership/<id>` is answered by the `[token]` route instead of the new one.
- **Notes:** the two copies of the trip summary in the join route become `toTripSummary`; every inline token check in the listed routes becomes a guard call. `lib/tripAccess.ts` takes the client as an argument and does not import `lib/db.ts`.

### Step 2 — The member's trip screen and the join screen keep a member in the trip

- **Tests:** E2E-06, E2E-07, E2E-08, E2E-09, E2E-10, E2E-11, E2E-12, E2E-13, E2E-14, E2E-15, E2E-16, E2E-17, E2E-18
- **Depends on:** Step 1
- **Files:**
  - add `lib/tripApi.ts`
  - add `lib/membership.ts`
  - add `hooks/useSharedTrip.ts`
  - add `components/TripLoadState.tsx`
  - change `lib/join.ts`
  - change `lib/participants.ts`
  - change `components/SharedTripView.tsx`
  - change `components/JoinTrip.tsx`
  - change `e2e/keep-trip-access.spec.ts`
- **Risk:** high — implements the only rule that discards a stored participant token.
- **Verify:**
  - `npx playwright test e2e/keep-trip-access.spec.ts -g "E2E-0[6-9]|E2E-1[0-8]"` → 13 passed
  - `npx playwright test e2e/017-join-a-shared-trip-via-link.spec.ts e2e/018-switch-between-multiple-trips.spec.ts --workers=1` → all pass
- **Stop-if:** a request given an `AbortSignal` timeout does not reject in the browser after the time (E2E-10 cannot pass).
- **Notes:** `lib/participants.ts` only re-exports `ParticipantAuth` from `lib/tripApi.ts` in this Step.

### Step 3 — The participants, new-expense and expense screens use the same loading, retry and removal

- **Tests:** E2E-19, E2E-20, E2E-21, E2E-22, E2E-23, E2E-24, E2E-25, E2E-26, E2E-27
- **Depends on:** Step 2
- **Files:**
  - change `lib/participants.ts`
  - change `lib/sharedExpenses.ts`
  - change `components/ManageParticipants.tsx`
  - change `components/SharedExpenseForm.tsx`
  - change `components/SharedExpenseDetail.tsx`
  - change `e2e/keep-trip-access.spec.ts`
- **Risk:** high — forgets memberships after failed reads and writes, and must keep a creator's link.
- **Verify:**
  - `npx playwright test e2e/keep-trip-access.spec.ts -g "E2E-19|E2E-2[0-7]"` → 9 passed
  - `npx playwright test e2e/019-manage-trip-participants.spec.ts e2e/020-attribute-an-expense-to-payer-and-split.spec.ts --workers=1` → all pass
- **Stop-if:** an existing 019 or 020 test needs a changed assertion to pass.
- **Notes:** every `ParticipantAuth` import in the files of this Step moves to `lib/tripApi.ts`. The three hand-written viewer resolutions here become `useSharedTrip`. The existing double-tap guards and the departed-payer rule stay as they are.

### Step 4 — The balances screen does the same, and the reference describes it

- **Tests:** E2E-28, E2E-29, E2E-30, E2E-31
- **Depends on:** Step 3
- **Files:**
  - change `lib/balances.ts`
  - change `lib/participants.ts`
  - change `components/TripBalances.tsx`
  - change `REFERENCE.md`
  - change `e2e/keep-trip-access.spec.ts`
- **Risk:** high — `lib/balances.ts` is a high-risk path and the screen can discard a membership.
- **Verify:**
  - `npx playwright test e2e/keep-trip-access.spec.ts -g "E2E-28|E2E-29|E2E-30|E2E-31"` → 4 passed
  - `npx playwright test e2e/021-view-trip-balances.spec.ts e2e/022-settle-up-a-balance.spec.ts --workers=1` → all pass
- **Stop-if:** an existing 021 or 022 test needs a changed assertion to pass.
- **Notes:** remove the `ParticipantAuth` re-export from `lib/participants.ts`. `getTripBalances` and the settlement validation are not changed. In `REFERENCE.md`: add the new modules and the membership route to the file map; rewrite the entries for the screens and wrappers changed by Steps 1 to 4; in section 6 say that a joined trip is checked by trip id and token, and is forgotten only on a confirmed refusal.

### Step 5 — thermos fix (Q1): One copy of the viewer decision and of the failure kinds

- **Tests:** none
- **Depends on:** Step 4
- **Files:**
  - change `components/JoinTrip.tsx`
  - change `lib/tripErrors.ts`
  - change `lib/tripApi.ts`
- **Risk:** high — changes how the join screen decides that a device already holds a trip.
- **Verify:**
  - `npm run typecheck` → passes
  - `npm run lint:new` → passes
  - `npx playwright test e2e/keep-trip-access.spec.ts e2e/017-join-a-shared-trip-via-link.spec.ts e2e/018-switch-between-multiple-trips.spec.ts --workers=1` → all pass
- **Stop-if:** `resolveViewer` in `lib/membership.ts` no longer decides as the Contract says (creator by the stored link's `shareToken`, else the joined entry with that `shareToken`); or an existing test needs a change to pass.
- **Notes:** structure only; behaviour, texts and requests stay as they are.
- **Done when:**
  - `components/JoinTrip.tsx` calls `resolveViewer(token)` from `lib/membership.ts` before the link is looked up, going to `/` for the role `creator` and to `/trips/<token>` for `participant`.
  - `components/JoinTrip.tsx` no longer names `findJoinedTrip` and no longer compares a `shareToken` with `token`.
  - `components/JoinTrip.tsx` still matches the resolved trip's id against the stored shared link and the joined entries, as before.
  - `lib/tripErrors.ts` exports `type TripFailureKind` as `"no-reply" | "server-error" | TripErrorCode`, and `leavesTrip` takes `{ kind: TripFailureKind }`.
  - `lib/tripApi.ts` imports `TripFailureKind` from `lib/tripErrors.ts` and types `TripFailure["kind"]` with it; it no longer spells out `"no-reply" | "server-error" | TripErrorCode`.
  - The `failed` variant of `ViewState` in `components/JoinTrip.tsx` is `Extract<SharedTripState<never>, { status: "failed" }>`, with `SharedTripState` imported as a type from `hooks/useSharedTrip.ts`; the file no longer imports `TripFailure`.

## Version history

| Version | Date | Change |
| --- | --- | --- |
| 3 | 2026-12-29 | Step 5 added: thermos fix Q1 (structure only; no rule, test row or earlier Step changed) |
