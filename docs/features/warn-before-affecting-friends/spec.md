# Say What Happens To Friends Before Doing It — Feature Specification

> Story: [story.md](story.md). Impact: [impact.md](impact.md). Design: docs/requirements/safety-batch-design.md.
> Version 2 · 2026-12-29

## 1. Scenarios

The story's Gherkin scenarios are the acceptance criteria. They are not copied here; each is named and given the
test rows that prove it.

| Scenario (story.md) | Test rows |
| --- | --- |
| Creator reads what stays private before sharing a trip for the first time | E2E-16, E2E-18, E2E-19, E2E-20 |
| Creator cancels before sharing | E2E-17 |
| Starting a new trip deletes the shared trip only after the creator is told | E2E-01, E2E-07, E2E-08, E2E-09 |
| Reset clears private data and keeps the shared trip | E2E-11, E2E-12, E2E-13, E2E-14, E2E-15, E2E-21 |
| A shared trip that cannot be deleted is kept | E2E-02, E2E-03, E2E-04, E2E-05, E2E-10 |
| A shared trip that is already gone does not block a new trip | E2E-06 |

## 2. Decisions

- D1 — New trip deletes a shared trip for everyone in it, and the warning says so first. [auto]
- D2 — Only a 2xx reply or a confirmed `trip-gone` counts as deleted. Every other answer keeps the creator's access and everything on the device. [human: intent §2.4]
- D3 — Reset never deletes a shared trip. A creator with one loses only this device's expenses, exchange rates and own categories. [auto]
- D4 — Reset keeps joined memberships for everyone, and mentions them only when there are any. [auto]
- D5 — A creator without a shared trip who has a joined trip lands, after Reset, on the first joined trip and is not offered trip setup, as for anyone who joined first (intent §3 leaves that unchanged). [auto]
- D6 — The private-expenses notice appears before every first share, with or without expenses, and again after a cancel or a failure. A trip that already has a link gets no notice, also when the link was made in another tab. [auto]
- D7 — A trip counts as shared once this device holds a link, whether or not anyone joined. [auto]
- D8 — Solo warnings do not mention a shared trip, and New trip and Reset work for a solo trip without the server. Reset needs no server for anyone. [auto]
- D9 — New trip deletes nothing until the new trip is submitted. A failed delete keeps what was typed. [auto]
- D10 — If the stored link no longer matches what the warning on screen was about, nothing is deleted or cleared and the current warning is shown; for New trip the setup form starts empty afterwards. After a delete has succeeded, only a link of another trip stops the save; no link counts as unchanged. [auto]
- D11 — New trip and Reset check that storage works before they compare links (and New trip before it asks the server), so broken storage shows the storage message and deletes nothing. [auto]
- D12 — Deleting a shared trip gives up after 10 seconds. Creating and regenerating a link keep no time limit, as giving up on them invites a duplicate. [auto]
- D13 — While a delete waits, "Start tracking" (the tap that completes the confirmation) reads "Working..." and is disabled; so is the share confirm button while the link is made. [auto]
- D14 — If another tab stored a link while this one's share request was waiting, the stored link is kept and shown, so no creator token is overwritten (`CLAUDE.md` Invariant 1). [auto]
- D15 — A failed share closes the notice and shows the existing "Could not reach the server" sentence above "Invite friends". Creating and regenerating show that sentence for every server failure, and the storage sentence when the link cannot be saved, as today. Tapping "Invite friends" clears the earlier failure message. [auto]
- D16 — The shared creator's Reset button reads "Delete private data", since it does not delete all app data. [auto]
- D17 — Warnings and failure messages are `role="alert"` text, so they are announced and do not rely on colour. No step adds a typed field or changes a limit other than D12. [auto]
- D18 — Features 013 and 016 are amended: Reset keeps shared and joined trips, and sharing has a confirm step. [auto]

## 3. Contract

"Shared" below means `getSharedTripLink()` is not null. No stored shape or key changes.

### Visible text

New trip warning (heading `Start a new trip?`, buttons `Delete and start new trip` and `Cancel`):

- Solo, unchanged: `Starting a new trip deletes your current trip, its expenses, and its exchange rates. This cannot be undone.`
- Shared: `Starting a new trip deletes your current trip, its expenses, and its exchange rates. Your shared trip and its expenses will be deleted for every friend in it. This cannot be undone.`

Failed delete, on the setup form (`SHARED_TRIP_NOT_DELETED_MESSAGE`, exported by `lib/trip.ts`):
`The shared trip could not be deleted, so nothing was changed. Check your connection and try again.`

Reset warning (heading `Reset app data?`, second button `Cancel`):

- Solo, unchanged: `Resetting deletes your trip, expenses, categories, and exchange rates. This cannot be undone.`; button `Delete all app data`.
- Shared: `Resetting deletes the expenses, exchange rates and your own categories on this device. Your shared trip stays, for you and for your friends. This cannot be undone.`; button `Delete private data`.
- Added to either, only when this device has a joined trip: `Trips you joined stay on this device.`

Share notice (heading `Share this trip?`, buttons `Share trip` and `Cancel`):

- `Expenses you have already recorded stay private to you. Friends will not see them.`
- `Your dashboard will not include shared expenses.`

While pending, a confirm button or "Start tracking" reads `Working...`. A share or regeneration that the server
refuses or does not answer shows `UNREACHABLE_MESSAGE` of `lib/tripApi.ts`, whatever the failure kind; a failed local
save still shows the storage sentence, as today. No heading other than the existing h2 may contain "Invite friends".

### Shared pieces

New:

- `components/ConfirmPanel.tsx`: `{ title: string; headingLevel: 1 | 2 | 3; children: ReactNode; confirmLabel: string; tone: "danger" | "primary"; pending: boolean; error: string | null; onConfirm(): void; onCancel(): void }`. Heading; `children` inside one `role="alert"` block; `error`, when set, in a second `role="alert"`; confirm button (`.btn-danger` or `.btn-primary`) then `Cancel` (`.btn-secondary`). `pending` disables both and shows `Working...` on the confirm button. Imports nothing under `lib/`.
- `hooks/useSubmitOnce.ts`: `useSubmitOnce(): { pending: boolean; run(task: () => "done" | "again" | Promise<"done" | "again">): void }`. A ref is set before the task starts, so a second call in the same tick is ignored. `"done"` stays closed; `"again"` or a throw reopens. Imports nothing under `lib/`.

`NewTripConfirm` and `ResetAppDataConfirm` become text-only wrappers of `ConfirmPanel` (heading level 1, tone danger).

### New trip

`lib/sharedTrip.ts`: `deleteSharedTrip(link: SharedTripLink): Promise<TripResult<null>>`, a `DELETE` through
`tripRequest` with the creator's auth and `timeoutMs: REPLY_TIMEOUT_MS`.

`lib/trip.ts`:

```ts
type SubmitNewTripResult =
  | SubmitTripResult
  | { status: "needs-confirmation"; sharedTripId: string | null }
  | { status: "delete-failed" };
submitNewTrip(values, toldTripId: string | null, deps): Promise<SubmitNewTripResult>
```

`toldTripId` is the `tripId` of the link the warning on screen was rendered with (null for the solo warning).
`deps` is today's, with `isStorageAvailable: () => boolean` added and `deleteSharedTrip` as above. Order:

1. Validate (`invalid`).
2. Storage check (`storage-error`, with `lib/storage.ts`'s existing storage sentence, exported as `SAVE_ERROR_MESSAGE`).
3. Read the link; if its `tripId` (or null) differs from `toldTripId`: `needs-confirmation`.
4. With a link: await the delete. A success, or a failure of kind `trip-gone`, means gone; anything else is `delete-failed`.
5. After the wait, read the link again; a non-null link with another `tripId` is `needs-confirmation`. No link counts as unchanged, and step 6 runs.
6. Only now clear the link, save empty expenses and rates, and save the trip.

Every outcome before step 6 changes nothing on the device.

`TripSetupForm`: `submit` may return `SubmitTripResult`, `SubmitNewTripResult` or a promise of one; the form runs it
through `useSubmitOnce`, clearing the earlier save message as an attempt starts. `delete-failed` shows the message in
the form's save-error alert and keeps the values. `needs-confirmation` is passed to the page, which shows the warning
for the link stored now. A save answers `"done"`.

### Reset

`resetAppData(): SaveResult` never removes `sharedTripLink` or `joinedTrips`. It removes expenses, categories and
exchange rates, and then the trip only when no link is stored.

The settings page reads the link's `tripId` and whether there are joined trips when it opens the warning. On confirm it
first checks `isStorageAvailable()`: if false, `ConfirmPanel`'s `error` shows `SAVE_ERROR_MESSAGE`, the warning stays
as it is and nothing is removed. Only then does it read the link again; if the `tripId` (or null) differs, it shows the
warning for the current state and removes nothing. A reset failure is shown through `ConfirmPanel`'s `error`. Success goes to `/`, as today.

### Sharing

- Tapping "Invite friends" clears the earlier failure message. It shows the stored link if there is one; otherwise `ShareTripLink` shows `ConfirmPanel` (heading level 3, tone primary) inside its own section, in place of the button. No request until `Share trip`.
- `generateShareLink(trip)` keeps `ShareLinkResult`. It returns a stored link without a request; otherwise it posts through `tripRequest` (no time limit), reads the stored link again after the reply, and keeps and returns it if one is there.
- `regenerateShareLink` also goes through `tripRequest`, with no time limit; the file's `FRIENDLY_ERROR` is deleted.
- Both of `ShareTripLink`'s in-flight guards are one `useSubmitOnce`; both tasks answer `"again"`, since the component stays on screen.

### Must not

No new route, dependency, environment variable, storage key or stored shape. No change under `app/api/` or `prisma/`.
No `window.confirm`, no DOM manipulation, no patched browser globals, no module-level mutable state: pending, told
link and notice live in React state.

## 4. Test rows

Fixtures. **S**: a real server trip made with `POST /api/trips` (Japan, JPY, 2026-01-01 to 2026-01-10); the creator's
device holds it as trip and shared link. **F**: friend `Mei`, joined to S, in a second browser context that holds the
membership, with one shared expense at location `Shibuya` recorded on S. **P**: on the creator's device, one expense
(1200 USD, category `Souvenirs`, 2026-01-02, `Cash`, location `Tokyo`), rate USD 150, own category `Souvenirs`. **B**:
a second server trip the creator's device has joined as `Ana`. **N**: new trip France, 2026-03-01 to 2026-03-10.
Storage is seeded once per context; a reload or a later `goto` does not seed it again.

"Kept" means: stored trip, expenses, rates, categories and shared link all equal what was seeded, also after a reload;
`/settings` shows S's share link; and `GET /api/trips/{S}/participants` with the creator token answers 200.

| ID | Scenario | Method | Start | Action | Expected |
| --- | --- | --- | --- | --- | --- |
| E2E-01 | Starting a new trip deletes | e2e | S, F, P | Creator opens `/trip/new`; F opens its trip; creator confirms; F reloads; creator enters N and taps "Start tracking"; F reloads | Alert has the shared New trip text; F sees `Japan` both before and after the confirm tap; then the creator is on `/` with `France`, no stored link, empty expenses and rates, `/settings` offers "Invite friends", S's `/trips/{token}/participants` ends on `/`; F reads `This trip is no longer available.` |
| E2E-02 | A shared trip that cannot be deleted | e2e | S, F, P; `DELETE` answered 500 | Confirm, enter N, "Start tracking"; check Kept; remove the stub; confirm, enter N, submit again | Failed-delete message in an alert, form still holds N; Kept; second attempt lands on `/` with `France`, and F reads `This trip is no longer available.` |
| E2E-03 | A shared trip that cannot be deleted | e2e | S, P; `DELETE` aborted | Confirm, enter N, submit; check Kept; remove the stub; repeat | Failed-delete message; Kept; second attempt lands on `/` with `France` |
| E2E-04 | A shared trip that cannot be deleted | e2e | S, P; `DELETE` never answered | Confirm, enter N, dispatch two clicks on the submit button in one tick | Button reads `Working...` and is disabled; exactly 1 `DELETE` sent; within 15 s the failed-delete message shows, the button reads `Start tracking`, is enabled; Kept |
| E2E-05 | A shared trip that cannot be deleted | e2e | S, P; `DELETE` answered first 403 `{"error":"Not authorized.","code":"not-a-member"}`, then bare 404 `{"error":"Trip not found."}` | Confirm, enter N, submit; submit again | After each reply: the failed-delete message; after both: Kept |
| E2E-06 | A shared trip that is already gone | e2e | S, P; S deleted through the API before the page opens | Confirm, enter N, "Start tracking" | Warning had the shared text; creator lands on `/` with `France`, no stored link, empty expenses |
| E2E-07 | Starting a new trip deletes | e2e | S's row exists, but the device holds only trip and P, no link | Open `/trip/new` (solo text), confirm, enter N, then write S's link to storage and submit | No `DELETE` sent; alert has the shared New trip text; trip, expenses and link in storage unchanged |
| E2E-08 | Starting a new trip deletes | e2e | S, P; `DELETE` held | Confirm, enter N, submit; while held, write a link with another `tripId` to storage; answer 200 | Shared warning shown again; the other link, the seeded trip and expenses are still stored |
| E2E-09 | Starting a new trip deletes | e2e | Solo trip with P; every `/api/**` request aborted and counted | `/trip/new`, confirm, enter N, submit | `[guard]` Warning is exactly the solo text; `France` on `/`; 0 `/api/` requests |
| E2E-10 | A shared trip that cannot be deleted | e2e | S, P, form filled with N | Make `Storage.prototype.setItem` throw, then submit | `[guard]` No `DELETE` sent; stored link, trip and expenses unchanged; an alert reads `Your data could not be saved. Local storage may be full or unavailable.`; the setup form still shows N; no New trip warning is shown |
| E2E-11 | Reset clears private data | e2e | S, F, P, B; `/settings` | "Reset app data"; read; "Delete private data"; reload; open `/settings`, S's participants screen; F opens its trip and the `Shibuya` expense; creator opens B | Alert has the shared Reset text and the joined sentence; expenses, rates and categories are empty or absent; trip and link as seeded; settings shows S's link; participants lists `Mei`; F sees `Japan` and `Shibuya`; B shows `Joined as Ana.` |
| E2E-12 | Reset clears private data | e2e | S, P, no joined trip; every `/api/**` request aborted and counted before the warning opens | On `/settings`, "Reset app data", "Delete private data" | Alert has the shared Reset text without the joined sentence; `/` shows `Japan`; expenses empty; link stored; the confirm made 0 `/api/trips/{S}` requests other than `GET` |
| E2E-13 | Reset clears private data | e2e | Solo trip with P, B | "Reset app data", "Delete all app data" | Alert has the solo text and the joined sentence; trip, expenses, rates, categories gone; joined entry unchanged; address is `/trips/{B token}` with `Joined as Ana.` |
| E2E-14 | Reset clears private data | e2e | Solo trip with P; `/settings` with the solo warning open | Write S's link to storage, then tap "Delete all app data" | Alert now has the shared Reset text, button "Delete private data"; trip, expenses, rates, categories, link unchanged |
| E2E-15 | Reset clears private data | e2e | Solo trip with P, no joined trip | "Reset app data", "Delete all app data" | `[guard]` Alert is exactly the solo text; all app keys gone; `/` shows "Set up your trip" |
| E2E-16 | Creator reads what stays private | e2e | Solo trip, no expenses; `POST /api/trips` counted | "Invite friends"; read; "Share trip" | Both notice sentences in an alert; before the confirm 0 posts and no stored link; after it 1 post and a `/join/` link in the section |
| E2E-17 | Creator cancels before sharing | e2e | Solo trip with P; `POST /api/trips` counted | "Invite friends", "Cancel", reload, "Invite friends" | After cancel and reload: 0 posts, no link stored, expenses equal the seeded ones; the second tap shows the notice again |
| E2E-18 | Creator reads what stays private | e2e | Solo trip; `POST /api/trips` aborted | "Invite friends", "Share trip", then "Invite friends" | After the failure: one alert in the section with the unreachable sentence, no link, no notice; the second tap shows the notice again, and the section has no alert but the notice |
| E2E-19 | Creator reads what stays private | e2e | Solo trip; S's row exists, its link not stored; notice open | Write S's link to storage, then "Share trip" | S's `/join/` link shown; 0 posts; stored link equals S's |
| E2E-20 | Creator reads what stays private | e2e | Solo trip; S's row exists, its link not stored; `POST /api/trips` held | "Invite friends", "Share trip"; while held, write S's link to storage; release | S's `/join/` link shown; stored link equals S's |
| E2E-21 | Reset clears private data | e2e | S, P; `/settings` with the shared warning open | Make `Storage.prototype.setItem` throw, then tap "Delete private data" | A second alert reads `Your data could not be saved. Local storage may be full or unavailable.`; the first still has the shared Reset text; trip, expenses, rates, categories and link unchanged |

## 8. Steps

### Step 1 — A new trip deletes a shared trip only after saying so and only once the server confirms

- **Tests:** E2E-01, E2E-02, E2E-03, E2E-04, E2E-05, E2E-06, E2E-07, E2E-08, E2E-09, E2E-10
- **Depends on:** none
- **Files:**
  - add `components/ConfirmPanel.tsx`
  - add `hooks/useSubmitOnce.ts`
  - change `components/NewTripConfirm.tsx`
  - change `components/TripSetupForm.tsx`
  - change `app/trip/new/page.tsx`
  - change `lib/trip.ts`
  - change `lib/sharedTrip.ts`
  - change `lib/storage.ts`
  - add `e2e/warn-before-affecting-friends.spec.ts`
- **Risk:** high — implements the "access is dropped only after a confirmed delete" safety fact of impact.md
- **Verify:**
  - `npx playwright test e2e/warn-before-affecting-friends.spec.ts -g "E2E-01|E2E-02|E2E-03|E2E-04|E2E-05|E2E-06|E2E-07|E2E-08|E2E-09|E2E-10"` → 10 passed
  - `npx playwright test e2e/016-generate-shareable-trip-link.spec.ts -g "starting a new trip"` → 1 passed
- **Stop-if:** `tripRequest` can answer `trip-gone` for anything but a 404 carrying that code, or `submitNewTrip` / `deleteSharedTrip` has a caller other than `app/trip/new/page.tsx`.
- **Notes:** `lib/storage.ts` only exports the existing sentence here. Only `deleteSharedTrip` changes in `lib/sharedTrip.ts`. `TripSetupForm` also serves `app/page.tsx` with the synchronous default submit. `clearSharedTripLink` is named in no file beyond those that name it today (design B7).

### Step 2 — Reset clears private data and keeps shared and joined trips

- **Tests:** E2E-11, E2E-12, E2E-13, E2E-14, E2E-15, E2E-21
- **Depends on:** Step 1
- **Files:**
  - change `lib/storage.ts`
  - change `components/ResetAppDataConfirm.tsx`
  - change `app/settings/page.tsx`
  - change `features/013.reset-app-data.md`
  - change `e2e/warn-before-affecting-friends.spec.ts`
- **Risk:** high — implements the "Reset never drops a token" safety fact of impact.md
- **Verify:**
  - `npx playwright test e2e/warn-before-affecting-friends.spec.ts -g "E2E-11|E2E-12|E2E-13|E2E-14|E2E-15|E2E-21"` → 6 passed
- **Stop-if:** `resetAppData` has a caller other than `app/settings/page.tsx`.
- **Notes:** In feature 013 add an `## Amendments` section stating D3, D4 and D5; leave its Gherkin.

### Step 3 — The first share says what stays private and never overwrites a link

- **Tests:** E2E-16, E2E-17, E2E-18, E2E-19, E2E-20
- **Depends on:** Step 1, Step 2
- **Files:**
  - change `components/ShareTripLink.tsx`
  - change `lib/sharedTrip.ts`
  - change `e2e/016-generate-shareable-trip-link.spec.ts`
  - change `e2e/warn-before-affecting-friends.spec.ts`
  - change `features/016.generate-shareable-trip-link.md`
  - change `REFERENCE.md`
- **Risk:** high — implements the "a stored creator token is never overwritten" safety fact of impact.md
- **Verify:**
  - `npx playwright test e2e/warn-before-affecting-friends.spec.ts -g "E2E-16|E2E-17|E2E-18|E2E-19|E2E-20"` → 5 passed
  - `npx playwright test e2e/016-generate-shareable-trip-link.spec.ts --workers=1` → all passed
- **Stop-if:** an existing spec other than 016 creates a link by clicking "Invite friends".
- **Notes:** In 016's spec only the tests "generates a link the first time", "friendly error when generation fails offline" and "double-clicking generate" gain the `Share trip` confirm (the double click moves to that button); no assertion changes. In its new-trip test, correct the comment that says the delete is not awaited; that test is otherwise unchanged. Feature 016 gets an `## Amendments` line for the confirm step. `REFERENCE.md`: the two new files, and the changed lines for `lib/trip.ts`, `lib/sharedTrip.ts`, `resetAppData`, the two confirm panels, `TripSetupForm` and Reset, and the lines for `lib/tripApi.ts`, `components/ShareTripLink.tsx`, `app/settings/page.tsx` and `app/trip/new/page.tsx`.

### Step 4 — thermos fix (B1): A share reply for a replaced or removed trip saves no link

- **Tests:** none
- **Depends on:** Step 3
- **Files:**
  - change `lib/sharedTrip.ts`
  - change `REFERENCE.md`
  - add `e2e/safety-batch-thermos-b1.spec.ts`
- **Risk:** high — a late reply must not attach one trip's creator link to another trip, which friends would then be sent to.
- **Verify:**
  - `npm run typecheck` → passes
  - `npm run lint:new` → passes
  - `npx playwright test e2e/safety-batch-thermos-b1.spec.ts --workers=1` → 5 passed
  - `npx playwright test e2e/warn-before-affecting-friends.spec.ts e2e/016-generate-shareable-trip-link.spec.ts --workers=1` → all passed
- **Stop-if:** `generateShareLink` has a caller other than `components/ShareTripLink.tsx`, or an existing test needs a change to pass.
- **Notes:** The new file is self-contained. Each test seeds the stored trip once, holds `POST /api/trips` after "Invite friends" and "Share trip", changes storage, then lets the request reach the server. The three "replaced" tests change one field each (country and its currency; start date; end date).
- **Done when:**
  - `generateShareLink` in `lib/sharedTrip.ts`, after the reply and after the stored-link check, reads the stored trip with `getTrip` from `lib/storage.ts` and saves the new link only when that trip exists and its `destinationCountry`, `startDate` and `endDate` all equal those of the posted trip.
  - Otherwise it saves nothing and returns `{ ok: false, error: UNREACHABLE_MESSAGE }`, the answer of a share that did not finish.
  - A link stored while the request waited is still returned and left unchanged, whatever the stored trip is.
  - `budget` is not compared: a trip whose budget alone changed while the request waited gets the link saved.
  - The signature of `generateShareLink`, the body of `regenerateShareLink` and `components/ShareTripLink.tsx` are unchanged.
  - The `sharedTrip.ts` entry in `REFERENCE.md` says that a new link is saved only if the stored trip still has the posted destination and dates.
  - `e2e/safety-batch-thermos-b1.spec.ts` has three tests, one per field, in which the stored trip is replaced during the held request, and each expects no stored link and the unreachable sentence in an alert.
  - It has a test in which the stored trip is removed during the held request, and it expects no stored link.
  - It has a test titled `[guard]` in which only the budget changes during the held request, and it expects the link stored and its `/join/` address shown.

## Version history

| Version | Date | Change |
| --- | --- | --- |
| 3 | 2026-12-29 | Step 4 added: thermos fix B1 (no earlier rule, test row, decision or Step changed) |
