# Hand The Trip To Another Member — Feature Specification

> Story: [story.md](story.md). Impact: [impact.md](impact.md). Design: [docs/requirements/retire-solo-design.md](../../requirements/retire-solo-design.md).
> Version 2 · 2026-12-30

## 1. Scenarios

The story's Gherkin scenarios are the acceptance criteria.

| Scenario (story.md) | Test rows |
| --- | --- |
| The owner hands the trip to a member | E2E-01, E2E-07, E2E-13, E2E-19, E2E-23 |
| The former owner leaves and their records keep their name | E2E-08, E2E-09, E2E-10, E2E-15, E2E-24 |
| Nobody but the owner can hand the trip over | E2E-02, E2E-14 |
| Handing over changes no money and no history | E2E-03 |
| The chosen member leaves before the owner confirms | E2E-04, E2E-16 |
| The former owner acts from a screen opened before the hand-over | E2E-20, E2E-18 |
| The reply to a hand-over is lost | E2E-04, E2E-17 |
| A trip saved on a phone before this change keeps its owner | E2E-05, E2E-12 |

## 2. Decisions

- D1 — `Trip.ownerId` (null = the founder) and `Trip.founderLeft` are added by one additive migration; nothing is filled. [human: intent §4]
- D2 — This story replaces the creator-only rules of `features/OVERVIEW.md` §2 and of older tests: every such power follows the owner. [auto]
- D3 — Creator and participant tokens do not move. "Creator" keeps meaning the founder in every null id and `__creator__`. [auto]
- D4 — Replies carry `ownerId` only when the owner is not the founder, so replies about existing trips are unchanged. It is never stored on a device. [auto]
- D5 — A founder who left is refused with its own code, `creator-left`. A creator refused `not-a-member` is still treated as a fault and keeps the access. [auto]
- D6 — `forgetCreatorAccess(tripId, reason)` removes the old single link only for `"removed"` (the founder left); a `trip-gone` keeps it in this slice. The design's signature gains `reason` so the rule has one home. [auto]
- D7 — Removal check order: target exists, then the caller may act on it, then the target is not the owner. So a member who tries to remove the owner reads `owner-only`, and the owner reads `owner-stays`. [auto]
- D8 — After `new-owner-left`, `owner-only` or `owner-stays` on the participants screen, the dialog closes, the sentence stays above the list and the list is read again, because its controls are out of date. Any other failed hand-over keeps the dialog open. [auto]
- D9 — "Remove" and "Leave" keep today's behaviour (no text, no "Working...", the dialog closes on the reply). Only "Make owner" shows pending, and its request has the usual time limit because sending it again is safe. [auto]
- D10 — The replacement of the share link and the deletion of a trip run under the trip lock, so neither can cross a hand-over. [auto]
- D11 — Settings' "Invite friends" card stays as today unless its one read of the trip answers that someone else owns it; then it shows the invite through `InvitePanel` (current link, "Copy link" only) and the member rows. While the founder owns the trip, the card's link is the one `fetchInvite` answers, so a hand-back shows the current link; until it answers, or when it fails, the stored link stays, as today. [auto]
- D12 — A founder who never gave a name reads "Trip creator" in the dialog title and text, like any other place. [auto]
- D13 — A settle refused `not-your-settlement` only shows its sentence, as today. [auto]

## 3. Contract

### Data

- `Trip.ownerId String?` (no foreign key) and `Trip.founderLeft Boolean @default(false)`. Migration `prisma/migrations/20261231000000_add_trip_owner/migration.sql` holds only `ADD COLUMN` statements.
- `SharedTripDetails`, `TripMembers` and `TripBalancesData` gain `ownerId?: string` (a participant id), left out while the founder owns the trip. `TripMembers` also gains `creatorLeft?: true`, left out otherwise.
- No storage key or stored shape changes.

### Who may do what

`lib/tripOwner.ts` (pure; imports only `lib/sharedExpenses.ts` and types) is the one home:

- `ownerIdOf(trip: { ownerId?: string | null }): string` — the owner's actor id, `TRIP_CREATOR_ID` when absent or null.
- `isOwner(viewerId: string, trip): boolean` — every screen and route decides by this, never by `viewer.role`.
- `ownerFieldOf(trip): { ownerId?: string }` — the reply field of D4.

`requireTripOwner(client, request, tripId)` in `lib/tripAccess.ts` replaces `requireTripCreator` (which is deleted): `requireTripMember`, then `refuse("owner-only")` unless `isOwner(actorOf(member), trip)`. `maySettle(actor, line, ownerId)` in `lib/balances.ts`: either person of the line, or `ownerId`.

### Routes

- `PUT /api/trips/[id]/owner`, body `{ ownerId }` (a participant id or `"__creator__"`, stored as null). Under `withTripLock`, in this order: `requireTripMember`; unreadable body or blank `ownerId` → 400 `{ error: "Invalid owner." }`; `ownerId` already owns the trip → 200; caller not the owner → `owner-only`; `ownerId` not on the trip (`people.isCurrent`; an unknown id, the founder's record id and a departed founder included) → `new-owner-left`; write `ownerId` only. 200 answers `TripMembers`. Failure: 500 `{ error: "Could not change the owner." }`.
- `GET /api/trips/[id]/invite` → `{ shareToken }` to any member. 500 `{ error: "Could not load the invite link." }`.
- `POST …/regenerate`, `PATCH` and `DELETE /api/trips/[id]`: `requireTripOwner`, inside `withTripLock`.
- `DELETE …/participants/[participantId]`, under the lock: `__creator__` addresses the founder (404 `Participant not found.` once left; the founder record's own id still answers that too). Then, per D7: caller neither the target nor the owner → `owner-only`; target is the owner → `owner-stays`. The founder's removal sets `founderLeft` and keeps the record with their name.
- `requireTripMember`: a creator token on a trip with `founderLeft` → `creator-left`.
- Settlement record and undo pass `ownerIdOf(trip)` to `maySettle`.

### Refusals (`lib/tripErrors.ts`)

| Code | Status | `error` | `message` | `leaves` |
| --- | --- | --- | --- | --- |
| `owner-only` | 403 | Only the trip owner can do this. | same | null |
| `owner-stays` | 409 | The trip owner cannot leave. Make someone else the owner first. | same | null |
| `new-owner-left` | 409 | The people on this trip have changed. Nothing was saved. | same | null |
| `creator-left` | 403 | Not authorized. | You have been removed from this trip. | `"removed"` |

`not-your-settlement` reads "Only the two people involved or the trip owner can do this."

### People who left (`lib/tripPeople.ts`)

`loadTripPeople(client, trip)` takes the trip row. With `founderLeft`: `isCurrent(null)` is false and `isFormer(null)` true. `isDeparted(id: string | null)` is `!isCurrent(id)` and replaces `isDepartedShare` everywhere, asked with the row's snapshot id. `toTripMembers(people, trip): TripMembers` builds the reply of both routes that answer it. `checkSplitChange`'s current ids and `departed` ids are `string | null`; current ids include null only while the founder is on the trip, and a null share is accepted when null is among the current or the departed ids. `buildAttributionOptions` leaves the founder out when `creatorLeft` is set; the expense forms then treat them as any person who left.

### Forgetting

- `useSharedTrip`: only `not-a-member` for a creator is a fault. `forgetAfterExit` forgets a creator's access on either exit, through `forgetCreatorAccess` in `lib/deviceTrips.ts` (replaces `forgetCreatedTrip`; D6). `removeSharedTripLink()` in `lib/storage.ts` removes only the old link, and only when it is that trip's.
- A founder who leaves on screen is forgotten through `forgetAfterExit(viewer, "removed")`, the same call a member uses, then goes to `/`.

### Participants screen

- Rows: the founder (absent once `creatorLeft`), then participants. Marks: "Trip creator" as today on a named founder; "Owner" on the owner's row; a named founder who owns the trip has two separate marks, "Trip creator" then "Owner".
- The owner sees "Make owner" and "Remove" on every row but their own. A non-owner sees "Leave" on their own row only, the founder included. "Change name" is unchanged.
- Owner with nobody else on the trip, below the list: "Someone has to join before you can hand the trip over." Removing `__creator__` also sets `creatorLeft` on the shown list.
- Dialog (`ConfirmDialog`, tone `primary`): title "Make {name} the owner?"; text "This happens at once. Only {name} can hand the trip back to you. If {name} has lost access to this trip on their phone, nobody can manage it."; buttons "Make owner" and "Cancel". While pending, "Working..." and Escape does nothing.
- Unconfirmed (`isUnconfirmed`): "The hand-over could not be confirmed. Check your connection and try again." in the dialog. Other refusals: per D8, or `failure.message`. A confirmed exit goes to `reportFailure`.
- Success shows the reply's list and clears the screen's message.
- The list is read by `useSharedTrip` (failure and "Retry" as today; overtaken reads ignored). While it is read again (D8), the row actions are disabled (`isStale`). Every change to the shown list is applied to the newest data (`setData` also accepts `(previous: T) => T`), keeping `ownerId` and `creatorLeft`, so a late removal or rename reply never restores an old owner.

### Shared pieces

- `ConfirmBody` (export of `components/ConfirmPanel.tsx`): `{ children?, confirmLabel, tone, pending, confirmDisabled?, error, onConfirm, onCancel }`. No `children`, no text box. "Cancel" carries `data-initial-focus`. `ConfirmPanel` is a heading over it; its callers do not change.
- `components/ConfirmDialog.tsx`: `{ title, ...ConfirmBody props }` in `Dialog`; draws no button itself. Replaces `ConfirmParticipantAction.tsx`.
- `lib/participants.ts`: `makeOwner(tripId, ownerId, auth): Promise<TripResult<TripMembers>>`.
- `lib/invite.ts` (no React): `buildShareUrl(shareToken)` (moved from `lib/sharedTrip.ts`); `fetchInvite(viewer)`; `replaceInvite(viewer)` → `{ ok: true; shareToken } | { ok: false; error: string; failure: TripFailure | null }` (replaces `regenerateShareLink`); `copyInviteLink(shareToken): Promise<string | null>` with "Could not copy the link. Copy it manually instead." `viewer` is `{ tripId, auth }`. `replaceInvite` writes nothing when the trip is no longer held or storage is broken, and writes the token back to the entry `auth.role` names (creator access, or the joined entry, through `updateJoinedEntry(tripId, participantToken, patch)`, exported by `lib/membership.ts` and also used by `loadTrip`). Its `error`: `failure.message` for a confirmed refusal (`owner-only` reads "Only the trip owner can do this."); `UNREACHABLE_MESSAGE` for no reply or a server error, and for a trip no longer held (`failure: null`); `SAVE_ERROR_MESSAGE` for broken storage or a failed write (`failure: null`). Reading never writes.
- `components/ShareLinkPanel.tsx`: `{ url, onCopy(): Promise<string | null>, onReplace?(): Promise<string | null> }`; no "Generate new link" without `onReplace`. Visible texts unchanged.
- `components/InvitePanel.tsx`: `{ viewer, isOwner, onReplaced(shareToken), reportFailure? }`. Loads by `fetchInvite` with `useNewestRead`. The "Share link" heading shows in every state; while loading, nothing else does. The trip page renders the panel for the owner only; every other member sees no link, as today. Failed: "The invite link could not be loaded." and "Try again", no link. A failed replace shows its sentence and reads the invite again. A confirmed exit goes to `reportFailure`.
- `TripScreen` label keys are `owner` and `member`; `TripScreenRows` takes `as: "owner" | "member"`. `SharedTripHome` takes `isOwner`.
- Reused as they are: `actorOf`, `withTripLock`, `readBody`, `readText`, `Dialog`, `useSubmitOnce`, `useNewestRead`, `resolveViewer`, `loadTrip`, `updateCreatorAccess`, `partitionShares`, `localDatabase`.

### Must not

No new dependency, storage key or environment variable; no token moved or rewritten; no history entry and no change to `editedBy` on a hand-over; no file outside the design's lists. `founderLeft` appears only where boundary B4 allows. Client state lives in React: no DOM manipulation, patched globals or module-level mutable state. No function or component over about 60 lines.

## 4. Test rows

**F** = a trip `J` (`e2e/support/sharedTrips.ts`) created through the API with `creatorName: "Ana"`, joined by Ben then Chloe. **Handed** = F after Ana made Ben the owner. Devices are seeded: Ana with a `createdTrips` entry, Ben and Chloe with `joinedTrips` entries.

| ID | Scenario | Method | Start | Action | Expected |
| --- | --- | --- | --- | --- | --- |
| E2E-01 | The owner hands the trip to a member | e2e (API) | F; Chloe paid 300 JPY shared by Dana (a fourth member) | Ana `PUT /owner` Ben. Then Ben: PATCH the end date to 2026-10-11, regenerate, record 300 Dana→Chloe, DELETE Chloe. Then Ana: PATCH, regenerate, DELETE Dana, DELETE trip, `PUT /owner` Ana | The hand-over answers 200 with `ownerId` = Ben's id; trip, participants and balances replies carry it. All of Ben's calls succeed. All of Ana's answer 403 `{ code: "owner-only" }`, changing nothing |
| E2E-02 | Nobody but the owner can hand the trip over | e2e (API) | F; another trip X | `PUT /owner` `{ ownerId: <Chloe> }` by Chloe; by no token; by X's creator token. GET invite by no token | 403 `owner-only`; 403 `not-a-member`; 403 `not-a-member`; 403 `not-a-member`. The stored `ownerId` is null |
| E2E-03 | Handing over changes no money and no history | e2e (API) | F; Ana paid 900 JPY shared 300 each by Ana, Ben, Chloe; Ben recorded a 100 payment to Ana; a second payment of 50 recorded and undone | Read expenses, balances and participants; Ana makes Ben owner; read again | Expenses identical; `balances` and `settlements` identical, undone entry included; the balances reply differs only by `ownerId`; the trip has no `editedByName` |
| E2E-04 | The reply to a hand-over is lost | e2e (API) | F | Ana makes Ben owner twice; Ana sends `ownerId` of a removed Chloe to F before any hand-over (fresh F); `{}` by Ana; `__creator__` by Ben after Handed, then GET trip | Both 200, `ownerId` Ben. 409 `new-owner-left`, owner unchanged. 400 `Invalid owner.` Hand-back answers 200 without `ownerId`, and the trip reply has none |
| E2E-05 | A trip saved on a phone before this change keeps its owner | e2e (API) [guard] | F, never handed over | GET trip, participants, balances | None has `ownerId` or `creatorLeft` |
| E2E-06 | The owner hands the trip to a member | e2e (API) | Handed | Ben DELETE Ben; Chloe DELETE Ben; Ben GET invite; Chloe GET invite after Ben regenerates | 409 `owner-stays`; 403 `owner-only`; both invites answer the token `regenerate` returned |
| E2E-07 | The owner hands the trip to a member | e2e | Handed; Chloe paid 300 JPY shared by Dana | Ben, then Ana, open `/trips/{token}/balances` | Ben sees "Settle" on "Dana owes Chloe" and settling it gives "Everyone is settled up."; before that, Ana sees no "Settle" button |
| E2E-08 | The former owner leaves and their records keep their name | e2e (API) | Handed; Ana paid 900 JPY shared 300 each by the three | Ana DELETE `__creator__`; then Ana GET trip and POST an expense; Ben GET participants, expenses, balances | 200. Ana reads 403 `creator-left` both times. `creatorLeft: true`; the expense's `payerName` is "Ana"; balance lines equal those before; DELETE `__creator__` again by Ben answers 404 |
| E2E-09 | The former owner leaves and their records keep their name | e2e | Handed; Ana's device holds both the old `sharedTripLink` and a `createdTrips` entry for F, and a second created trip | Ben DELETEs `__creator__` by API; Ana opens `/trips/{token}` | "You have been removed from this trip."; `sharedTripLink` is gone and `createdTrips` holds only the second trip |
| E2E-10 | The former owner leaves and their records keep their name | e2e | Handed; Ana paid 900 JPY shared 300 each; Ana then left by API | Ben opens the record screen; then opens that expense and "Edit expense", changes Location to "Kyoto" and saves | The record form offers no "Ana" as payer or in the split; the editor shows "Ana (left the trip)" as payer; after saving, the expense still reads paid by Ana with her 300 share. A POST with a null share answers 409 `members-changed` |
| E2E-11 | The former owner leaves and their records keep their name | e2e (API) | F, never handed over | Ana, then Ben, DELETE `__creator__` | 409 `owner-stays`; 403 `owner-only`; Ana's GET trip still answers 200 |
| E2E-12 | A trip saved on a phone before this change keeps its owner | e2e | F held only by the old `sharedTripLink`; a solo `trip` stored | Ana opens `/trips/{token}/participants` | "Owner" and "Trip creator" on Ana's row; "Make owner" on Ben's and Chloe's rows; no "Leave" |
| E2E-13 | The owner hands the trip to a member | e2e, 375px wide | F | Ana presses "Make owner" beside Ben, reads the dialog, presses Enter with focus on "Cancel", reopens, confirms | The dialog shows the Contract's title and text; Cancel saves nothing. After confirming: "Owner" only on Ben's row, no "Make owner" or "Remove" anywhere, "Leave" on Ana's row; no horizontal scroll |
| E2E-14 | Nobody but the owner can hand the trip over | e2e | F | Chloe opens "View participants" | No "Make owner"; "Owner" on Ana's row |
| E2E-15 | The former owner leaves and their records keep their name | e2e | Handed; Ana paid 900 JPY | Ana presses "Leave" on her row and confirms; then Ben opens participants | Ana is on `/` and `createdTrips` is `[]`. Ben sees no row for Ana, no "Leave", and the expense list shows Ana as payer |
| E2E-16 | The chosen member leaves before the owner confirms | e2e | F; Ana has the "Make Ben the owner?" dialog open | Ben leaves by API; Ana confirms. Second part: a trip with nobody else | Dialog closed; "The people on this trip have changed. Nothing was saved." above the list; Ben's row gone; "Remove" still on Chloe's. The lone owner reads "Someone has to join before you can hand the trip over." and has no "Make owner" |
| E2E-17 | The reply to a hand-over is lost | e2e | F; the first `PUT /owner` reaches the server and its reply is aborted | Ana confirms, then presses "Make owner" in the dialog again | First the unconfirmed sentence in the open dialog; then "Owner" only on Ben's row; `createdTrips` still holds F |
| E2E-18 | The former owner acts from a screen opened before the hand-over | e2e | F; Ana has participants open; Ben then made owner by API | Ana removes Chloe | "Only the trip owner can do this."; after the re-read no "Remove", "Owner" on Ben's row, Chloe listed |
| E2E-19 | The owner hands the trip to a member | e2e | F; Ana replaced the link after Ben joined, then made Ben owner | Ben opens the trip page on his old address, presses "Generate new link", then opens "Manage participants" and "Edit trip details", saves a new end date. Ana opens the trip page | Ben first sees `/join/{current token}`, then a different one, the address changes to it and Ben's joined entry holds it; the date is saved. Ana has no share link, "View participants" and no "Edit trip details", and is sent to `/` from `/trips/{token}/edit` |
| E2E-20 | The former owner acts from a screen opened before the hand-over | e2e | F; Ana has "Edit trip details" open; Ben then made owner by API | Ana changes the end date and saves | "The trip details could not be saved. Only the trip owner can do this."; the stored end date is 2026-10-10; `createdTrips` still holds F |
| E2E-21 | The owner hands the trip to a member | e2e | F on Ana's trip page; `GET …/invite` aborted | Open the page, then allow the request and press "Try again" | First "The invite link could not be loaded." and no `/join/` text; then `/join/{token}` with "Copy link" and "Generate new link" |
| E2E-22 | The owner hands the trip to a member | e2e | Ana's device: a solo `trip` and the old link to F; Ben owner and Ben has replaced the link | Ana opens `/settings` | "Copy link" and the current `/join/{token}`; no "Generate new link", no "Edit trip details"; "View participants" |
| E2E-23 | The owner hands the trip to a member | e2e | Ana's device: a solo `trip`, the old link and a `createdTrips` entry for F; Ben was made owner, replaced the link and handed the trip back | Ana opens `/settings` | "Invite friends" shows `/join/{current token}` and "Generate new link" |
| E2E-24 | The former owner leaves and their records keep their name | e2e | Handed | Ben opens participants, presses "Remove" on Ana's row and confirms | No row for Ana and no error; Chloe's row stays |

## 8. Steps

### Step 1 — The server records an owner and every owner power follows it

- **Tests:** E2E-01, E2E-02, E2E-03, E2E-04, E2E-05, E2E-06, E2E-07, E2E-20
- **Depends on:** none
- **Files:**
  - add `prisma/migrations/20261231000000_add_trip_owner/migration.sql`
  - add `lib/tripOwner.ts`
  - add `app/api/trips/[id]/owner/route.ts`
  - add `app/api/trips/[id]/invite/route.ts`
  - change `prisma/schema.prisma`
  - change `lib/types.ts`
  - change `lib/tripAccess.ts`
  - change `lib/tripErrors.ts`
  - change `lib/tripPeople.ts`
  - change `lib/tripLedger.ts`
  - change `lib/balances.ts`
  - change `components/TripBalances.tsx`
  - change `components/SettlementHistory.tsx`
  - change `app/api/trips/[id]/route.ts`
  - change `app/api/trips/[id]/regenerate/route.ts`
  - change `app/api/trips/[id]/participants/route.ts`
  - change `app/api/trips/[id]/participants/[participantId]/route.ts`
  - change `app/api/trips/[id]/settlements/route.ts`
  - change `app/api/trips/[id]/settlements/[settlementId]/undo/route.ts`
  - add `e2e/hand-over-a-trip.spec.ts`
  - change `e2e/support/sharedTrips.ts`
  - change `e2e/keep-trip-access.spec.ts`
  - change `e2e/keep-trip-details-current.spec.ts`
  - change `e2e/undo-a-settlement.spec.ts`
  - change `e2e/shared-money-acceptance.spec.ts`
  - change `e2e/shared-money-design.spec.ts`
  - change `e2e/safety-batch-design.spec.ts`
- **Risk:** high — who may change a trip, and a migration on live data.
- **Verify:**
  - `npx playwright test e2e/hand-over-a-trip.spec.ts --workers=1 -g "E2E-01|E2E-02|E2E-03|E2E-04|E2E-05|E2E-06|E2E-07|E2E-20"` → 8 passed
  - `npx playwright test e2e/keep-trip-access.spec.ts e2e/keep-trip-details-current.spec.ts e2e/undo-a-settlement.spec.ts e2e/shared-money-acceptance.spec.ts e2e/shared-money-design.spec.ts e2e/safety-batch-design.spec.ts e2e/safety-batch-acceptance.spec.ts e2e/show-members-by-name.spec.ts e2e/retire-solo-design.spec.ts --workers=1` → all passed
- **Stop-if:** an older test other than those in Notes fails; or `migrate dev --create-only` produces a statement other than `ADD COLUMN`.
- **Notes:** One migration adds both columns; `founderLeft` is used from Step 2. Older tests, new behaviour only: in `keep-trip-access` E2E-03 the member's three calls and in `keep-trip-details-current` E2E-03 the member's PATCH now answer `owner-only` (the membership route's `CREATOR_ONLY` in E2E-04 stays); the `NOT_YOURS` sentence in `undo-a-settlement` and `shared-money-acceptance`; in the two design specs `requireTripOwner` counts as a guard, and B9 of `shared-money-design` ignores migration folders dated after `20261230040000` (B8 of `retire-solo` checks them). `e2e/support/sharedTrips.ts` gains a hand-over helper. `loadTripPeople` keeps its signature here; it changes to take the trip row in Step 2.

### Step 2 — The founder can leave or be removed, and their records keep their name

- **Tests:** E2E-08, E2E-09, E2E-10, E2E-11
- **Depends on:** Step 1
- **Files:**
  - change `lib/tripAccess.ts`
  - change `lib/tripErrors.ts`
  - change `lib/tripPeople.ts`
  - change `lib/tripLedger.ts`
  - change `lib/types.ts`
  - change `app/api/trips/[id]/owner/route.ts`
  - change `app/api/trips/[id]/participants/route.ts`
  - change `lib/expenseRecord.ts`
  - change `lib/sharedExpenses.ts`
  - change `lib/membership.ts`
  - change `lib/deviceTrips.ts`
  - change `lib/storage.ts`
  - change `hooks/useSharedTrip.ts`
  - change `app/api/trips/[id]/participants/[participantId]/route.ts`
  - change `app/api/trips/[id]/expenses/route.ts`
  - change `app/api/trips/[id]/expenses/[expenseId]/route.ts`
  - change `e2e/hand-over-a-trip.spec.ts`
  - change `e2e/support/sharedTrips.ts`
- **Risk:** high — ends an access, forgets a stored token and changes who counts as departed in the money rules.
- **Verify:**
  - `npx playwright test e2e/hand-over-a-trip.spec.ts --workers=1 -g "E2E-08|E2E-09|E2E-10|E2E-11"` → 4 passed
  - `npx playwright test e2e/keep-trip-access.spec.ts e2e/correct-shared-expenses.spec.ts e2e/record-several-payers.spec.ts e2e/shared-money-acceptance.spec.ts e2e/shared-money-thermos-r2.spec.ts e2e/safety-batch-acceptance.spec.ts e2e/warn-before-affecting-friends.spec.ts e2e/retire-solo-design.spec.ts --workers=1` → all passed
- **Stop-if:** a participant row can be deleted anywhere but the participants route (then `isDeparted` would differ from the old column test); or a creator access can reach `forgetAfterExit` for `not-a-member`.
- **Notes:** `lib/tripLedger.ts` loads the people before it nets. `keepDeparted` must treat a null snapshot id as a kept person.

### Step 3 — The owner hands the trip over, and a former founder leaves, on the participants screen

- **Tests:** E2E-12, E2E-13, E2E-14, E2E-15, E2E-16, E2E-17, E2E-18, E2E-24
- **Depends on:** Step 2
- **Files:**
  - add `components/ConfirmDialog.tsx`
  - delete `components/ConfirmParticipantAction.tsx`
  - change `components/ConfirmPanel.tsx`
  - change `components/ManageParticipants.tsx`
  - change `lib/participants.ts`
  - change `hooks/useSharedTrip.ts`
  - change `e2e/hand-over-a-trip.spec.ts`
- **Risk:** high — offers controls by ownership and forgets an access after "Leave".
- **Verify:**
  - `npx playwright test e2e/hand-over-a-trip.spec.ts --workers=1 -g "E2E-12|E2E-13|E2E-14|E2E-15|E2E-16|E2E-17|E2E-18|E2E-24"` → 8 passed
  - `npx playwright test e2e/019-manage-trip-participants.spec.ts e2e/show-members-by-name.spec.ts e2e/keep-trip-access.spec.ts e2e/start-a-shared-trip.spec.ts e2e/safety-batch-acceptance.spec.ts e2e/shared-money-acceptance.spec.ts e2e/undo-a-settlement.spec.ts e2e/retire-solo-design.spec.ts --workers=1` → all passed
- **Stop-if:** an older test needs other text or a changed assertion for "Remove", "Leave" or a `ConfirmPanel` caller.
- **Notes:** `ManageParticipants` is one long component already: take `ConfirmBody` out first, then split the removal, the hand-over and the list inside the same file, with one function that says which actions a row offers.

### Step 4 — The invite, the trip page, the edit screen and Settings follow the owner

- **Tests:** E2E-19, E2E-21, E2E-22, E2E-23
- **Depends on:** Step 3
- **Files:**
  - add `lib/invite.ts`
  - add `components/InvitePanel.tsx`
  - change `lib/sharedTrip.ts`
  - change `lib/membership.ts`
  - change `lib/tripScreens.ts`
  - change `components/ShareLinkPanel.tsx`
  - change `components/ShareTripLink.tsx`
  - change `components/SharedTripView.tsx`
  - change `components/SharedTripHome.tsx`
  - change `components/SharedTripEdit.tsx`
  - change `components/JoinTrip.tsx`
  - change `hooks/useSharedTrip.ts`
  - change `features/OVERVIEW.md`
  - change `REFERENCE.md`
  - change `e2e/hand-over-a-trip.spec.ts`
- **Risk:** high — who is shown the invite and the owner's screens, and a write to stored entries.
- **Verify:**
  - `npx playwright test e2e/hand-over-a-trip.spec.ts --workers=1` → 24 passed
  - `npx playwright test e2e/016-generate-shareable-trip-link.spec.ts e2e/017-join-a-shared-trip-via-link.spec.ts e2e/start-a-shared-trip.spec.ts e2e/keep-trip-details-current.spec.ts e2e/keep-trip-access.spec.ts e2e/safety-batch-acceptance.spec.ts e2e/safety-batch-thermos-b1.spec.ts e2e/warn-before-affecting-friends.spec.ts e2e/show-members-by-name.spec.ts e2e/retire-solo-design.spec.ts --workers=1` → all passed
- **Stop-if:** an older test can pass only if the trip page builds its link from the stored token.
- **Notes:** `SharedTripEdit` judges ownership once the trip is loaded (no role check beforehand, so the `accept` argument of `useSharedTrip` goes); a failed save never re-runs that judgement. The late-reply cases of `safety-batch-thermos-b1` stay true on Settings: when the replaced trip is no longer held and another link is stored, the card shows that link, else the sentence. On Settings the fetched token changes only the link `ShareLinkPanel` shows and copies (the card's rows keep the stored token, which `resolveViewer` matches), and a replacement overtakes an older invite read. `features/OVERVIEW.md` §2: the creator-only lines (link, details, removal, "the creator cannot leave") become the owner's, and add that only the owner hands the trip over, at once. `REFERENCE.md`: the entries for the files this spec changes, the two routes and the two columns.

### Step 5 — thermos fix (F1): A removal or a leave that gets no reply stops waiting

- **Tests:** none
- **Depends on:** Step 4
- **Files:**
  - change `lib/participants.ts`
  - add `e2e/retire-solo-thermos-f1.spec.ts`
- **Risk:** high — a request that ends a membership now gives up, and an unconfirmed end must keep the stored token.
- **Verify:**
  - `npm run typecheck` → no errors
  - `npm run lint:new` → no errors
  - `npx playwright test e2e/retire-solo-thermos-f1.spec.ts --workers=1` → all passed
  - `npx playwright test e2e/019-manage-trip-participants.spec.ts e2e/hand-over-a-trip.spec.ts e2e/show-members-by-name.spec.ts e2e/keep-trip-access.spec.ts e2e/retire-solo-mode.spec.ts e2e/retire-solo-acceptance.spec.ts e2e/safety-batch-acceptance.spec.ts --workers=1` → all passed
- **Stop-if:** an existing test needs a change to pass.
- **Notes:** `removeParticipant` takes the `REPLY_TIMEOUT_MS` the file already imports, as its other calls do. A timeout is the existing `no-reply` failure, which `RemovalDialog` in `components/ManageParticipants.tsx` already handles, so no component changes. This supersedes, for the time limit only, the sentence "The request's time limit is not changed." in Step 4 of `docs/features/retire-solo-mode/spec.md`. The new test file is self-contained apart from `e2e/support/sharedTrips.ts`, which it imports unchanged; it holds the DELETE without ever answering it, and waits out the real limit (`test.setTimeout`, as `keep-trip-access` E2E-10 does).
- **Done when:**
  - `removeParticipant` in `lib/participants.ts` passes `timeoutMs: REPLY_TIMEOUT_MS` on its DELETE.
  - A removal whose request gets no reply closes its window after `REPLY_TIMEOUT_MS`, shows "Could not reach the server. Check your connection and try again." above the list, and keeps the stored creator or participant token and the member in the list.
  - A leave whose request gets no reply does the same, for a member and for a founder who is no longer the owner, and stays on the participants screen.
  - A removal or a leave that is answered behaves as before: `removeParticipant` still returns the failure of a refused request and `{ ok: true, data: null }` otherwise, and `components/ManageParticipants.tsx` is unchanged.
  - `e2e/retire-solo-thermos-f1.spec.ts` has a test for each of the three: the owner removes a member, a member leaves, and the founder leaves after a hand-over. Each fails on the tree Step 4 leaves, with no `E2E-` id in its title.

## Version history

| Version | Date | Change |
| --- | --- | --- |
| 3 | 2026-12-30 | Step 5 added: thermos fix F1 (no earlier rule, test row, decision or Step changed) |
