# Invite From The Share Menu Or A QR Code — Feature Specification

> Story: [story.md](story.md). Impact: [impact.md](impact.md). Design: docs/requirements/retire-solo-design.md.
> Version 2 · 2026-12-30

## 1. Scenarios

The story's Gherkin scenarios are the acceptance criteria. They are not copied here; each is named and given the
test rows that prove it.

| Scenario (story.md) | Test rows |
| --- | --- |
| Member sends the invite from the phone's share menu | E2E-02, E2E-03, E2E-09, E2E-10, E2E-11 |
| Member shows the invite as a QR code | E2E-15, E2E-18 |
| Phone without a share menu still lets the member copy the invite | E2E-12, E2E-14, E2E-17 |
| Member gets the current invite after the owner replaced the link | E2E-04, E2E-13, E2E-16, E2E-20 |
| Nothing is shared when the current invite cannot be checked | E2E-05, E2E-06, E2E-19 |
| Person removed from the trip cannot get the invite | E2E-07, E2E-08 |
| Member who is not the owner cannot replace the link | E2E-01, E2E-15 |

## 2. Decisions

- D1 — Every current member sees the invite on the trip page, the owner and a founder who handed the trip over included; only the owner is offered "Generate new link" [human: intent §2.4]
- D2 — The share menu is given `{ url }` alone, the join address; no title, text, trip name or person's name [human: intent §8]
- D3 — The QR code is drawn on the device with `uqr`, the newest released version pinned exactly, as SVG built by the app from the squares the library returns [human: intent §4]
- D4 — `package.json` gains that one dependency, so the older rule that the dependencies are exactly the six is replaced by the six plus `uqr` [human: intent §4]
- D5 — Share, copy and show each read the invite again first and act on that answer alone; while it fails the panel shows the failure and "Try again" and no link, menu or code [auto]
- D6 — A QR code left on screen is not polled. It redraws only when the app reads a newer link itself (through "Copy link" or "Share invite"), so a link known to be replaced is never shown [auto]
- D7 — "Copy link" hands the clipboard the address as a pending value inside the press, because some phone browsers refuse a copy made after a network wait [auto]
- D8 — A share menu that does not open, for any reason but the person closing it, says to copy the link; this includes a phone that refuses because the check took too long, and the link stays readable and copyable [auto]
- D9 — A browser has a share menu when `navigator.share` is a function; without one "Share invite" is not rendered at all [auto]
- D10 — While one of copy, share, show or replace is running, all of them are disabled, so a second tap does nothing [auto]
- D11 — "Show QR code" becomes "Hide QR code" while the code is open; hiding needs no check; the link stays as text beside the code [auto]
- D12 — The code is black on white in both themes, with a four-square quiet margin, error correction "M", as wide as the card up to 18rem [auto]
- D13 — The older hand-over check that a former owner's trip page has no invite is replaced: they are an ordinary member and see it, without "Generate new link" [human: intent §2.4]
- D14 — The solo "Invite friends" card on Settings is not changed by this slice; where it already shows `InvitePanel` (someone else owns the trip) it gets the new actions, and its owner branch gets none [auto]
- D15 — The card has one primary button: "Share invite" where the browser has a share menu, else "Copy link", as design.md allows one per area [auto]

The story's assumptions 6, 8 and 11 to 14 are taken as written; a confirmed removal or deletion goes to `reportFailure`.

## 3. Contract

### Data

No stored shape, table or storage key changes. No route is added or changed: `GET /api/trips/[id]/invite`
(`fetchInvite`, any member, 10 second limit) is read on mount and before each use.

### Visible text

- Heading "Share link" (unchanged).
- Buttons: "Share invite", "Copy link", "Show QR code", "Hide QR code", "Generate new link", "Try again".
- "Link copied." and "Could not copy the link. Copy it manually instead." (unchanged).
- "Could not open the share menu. Copy the link instead." (new, `role="alert"`).
- "The invite link could not be loaded." (unchanged), with "Try again".
- "You have been removed from this trip." and "This trip is no longer available." (unchanged, from the trip screen).
- Accessible name of the code: "QR code for the invite link".

### Layout of the card

Top to bottom: heading, the link as text, the code while open, messages, then the buttons in the order "Share invite",
"Copy link", "Show QR code" / "Hide QR code", "Generate new link" (each only when offered). "Share invite" is
`btn-primary` when rendered, otherwise "Copy link" is (D15); "Copy link" beside a rendered "Share invite", and the QR
button, are `btn-secondary`; "Generate new link" stays `btn-text`.

### Shared pieces

- `lib/invite.ts` (no React):
  - `buildShareUrl`, `fetchInvite`, `replaceInvite`: unchanged.
  - `canShareInvite(): boolean` (D9).
  - `shareInvite(shareToken: string): Promise<"shared" | "closed" | "failed">`: calls `navigator.share({ url: buildShareUrl(shareToken) })`; an `AbortError` is `"closed"`, any other rejection `"failed"`. The only user of `navigator.share` (design B10).
  - `copyInviteLink(shareToken: string | Promise<string | null>): Promise<string | null>`: must reach `navigator.clipboard.write` with a `ClipboardItem` whose `text/plain` is pending, synchronously when called (D7); without `ClipboardItem` it waits and uses `writeText`. Answers null once copied, the unchanged sentence when the clipboard refuses, and null when the pending token turned out null (the panel has already said why). Its other caller, `components/ShareTripLink.tsx`, passes a string as today.
- `components/InvitePanel.tsx`: same props. Its one read of the invite serves mount, "Try again", the re-read after a failed replacement and the check before a use; the check is `check(): Promise<string | null>` (null when it failed). The check overtakes any read still waiting (`overtake` of `useNewestRead`), so an older answer is ignored. A failed check sets the existing failed state, or goes to `reportFailure` for a confirmed refusal. Every action is handed only the address the check gave (D5). "Try again" brings the panel back with the code closed.
- `components/ShareLinkPanel.tsx`: stays the one display of a link. It takes optional `onShare` and `onShowCode`, each answering a sentence to show or null as `onCopy` and `onReplace` do; without them it shows what it shows today. It runs all four actions through one `useSubmitOnce` and one shared helper that clears the old messages first (D10); nothing may be awaited before `onCopy` is called. While the code is open it draws `QrCode` with its current `url` (D6, D11). Keep each component and function under about 60 lines.
- `components/QrCode.tsx` (new, the only importer of `uqr`, imports nothing under `lib/`): `QrCode({ text }: { text: string })`. From `encode(text, { ecc: "M", border: 4 })`, answering `{ size, data }` with `data[y][x]` true for a dark square, it renders:
  - `<svg role="img" aria-label="QR code for the invite link" viewBox="0 0 {size} {size}">`, square, full width up to 18rem;
  - `<rect width="{size}" height="{size}" fill="#fff">`;
  - one `<path fill="#000">` whose `d` is `M{x},{y}h1v1h-1z` for every dark square, row by row then left to right, joined with nothing.
- `components/SharedTripView.tsx`: `sharePanel` is `InvitePanel` for every viewer, with `isOwner={isOwner(viewer.optionId, trip)}`.

### Must not

- No new route, public page, environment variable, outside request or dependency but `uqr`.
- No QR image from a URL, `<img>`, canvas library or `dangerouslySetInnerHTML`.
- No replacing or moving rendered DOM by hand, no patched browser globals, no module-level mutable state; the open code and the invite are React state.
- The address of a trip page (`/trips/…`) is never shared, copied or encoded.

## 4. Test rows

Start terms: **T** is a fresh trip J (`createTrip`) with joined member Ben (`join`); **Ben's page** is `/trips/<shareToken>` on a device seeded with Ben's joined entry; **U** is `<origin>/join/<current token>`. **Share menu** means `navigator.share` is replaced before load by a stub that records its argument and resolves; **no share menu** means `navigator.share` is removed (from `navigator` and its prototype) before load. **Code of X** means the `d` of the path inside the image named "QR code for the invite link" equals the string the Contract describes, computed in the test from `uqr`'s `encode(X, { ecc: "M", border: 4 })`, and the `viewBox` is `0 0 size size`.

| ID | Scenario | Method | Start | Action | Expected |
| --- | --- | --- | --- | --- | --- |
| E2E-01 | Member who is not the owner cannot replace the link | e2e | T; share menu; Ben's page; then the creator's device on the same trip | look at the invite | Ben: heading "Share link", the text U, "Share invite" and "Copy link"; no "Generate new link". Creator: the same and "Generate new link" |
| E2E-02 | Member sends the invite from the phone's share menu | e2e | T; share menu; Ben's page | press "Share invite" | exactly one recorded call, its argument deep-equal to `{ url: U }`; no alert in main; Ben's device's stored joined entry unchanged |
| E2E-03 | Member sends the invite from the phone's share menu | e2e | as E2E-02, the shared `url` recorded | open that `url` in a new browser context | the field "Your name" is visible |
| E2E-04 | Member gets the current invite after the owner replaced the link | e2e | T; share menu; Ben's page loaded showing token A; then the creator replaces the link through the API (token B) | press "Share invite" | the one call's `url` is `<origin>/join/B`; the page shows that text; no text contains `/join/A` |
| E2E-05 | Nothing is shared when the current invite cannot be checked | e2e | T; share menu; Ben's page loaded; then every request to `/api/trips/<id>/invite` is aborted | press "Share invite" | "The invite link could not be loaded." and "Try again"; zero recorded calls; no "Share invite", no "Copy link", no text containing `/join/`, no image named "QR code for the invite link" |
| E2E-06 | Nothing is shared when the current invite cannot be checked | e2e | as E2E-05 after the press; then the requests are let through | press "Try again", then "Share invite" | the text U, "Share invite" and "Copy link" are back; one recorded call with `{ url: U }` |
| E2E-07 | Person removed from the trip cannot get the invite | e2e | T; share menu; Ben's page loaded; then the creator removes Ben | press "Share invite" | "You have been removed from this trip."; zero recorded calls; no text containing `/join/`; no "Copy link"; the stored joined entries are `[]` |
| E2E-08 | Person removed from the trip cannot get the invite | e2e | T; Ben's page loaded; then the creator deletes the trip through the API | press "Copy link" | "This trip is no longer available."; no text containing `/join/`; no "Copy link" |
| E2E-09 | Member sends the invite from the phone's share menu | e2e | T; a share menu stub that rejects with a `DOMException` named `AbortError`; Ben's page | press "Share invite" | after the stub has been called once: no alert and no status in main; "Share invite" enabled; the text U still shown |
| E2E-10 | Member sends the invite from the phone's share menu | e2e | T; a share menu stub that rejects with a `DOMException` named `NotAllowedError`; Ben's page | press "Share invite" | alert "Could not open the share menu. Copy the link instead."; the text U and "Copy link" still shown |
| E2E-11 | Member sends the invite from the phone's share menu | e2e | T; share menu; Ben's page loaded; then `/invite` replies are held | two clicks on "Share invite" in the same tick, then release | while held "Share invite" and "Copy link" are disabled; after release exactly one `/invite` request was sent since the press and exactly one call was recorded |
| E2E-12 | Phone without a share menu still lets the member copy the invite | e2e | T; clipboard permissions; `navigator.clipboard.write` wrapped before load to count calls and then call the original; Ben's page loaded; then `/invite` replies are held | press "Copy link"; read the count; release | the count is 1 while the reply is still held; after release "Link copied." and the clipboard text is U |
| E2E-13 | Member gets the current invite after the owner replaced the link | e2e | T; clipboard permissions; `/regenerate` aborted; the creator's device on the trip page with the invite shown; only from then on, the first `/invite` request (the re-read after the failed replacement) is held, to be fulfilled later with 200 `{ "shareToken": "stale-token" }`, and every later one continues | press "Generate new link", wait for the held request, press "Copy link", wait for "Link copied.", then fulfil the held one | the clipboard text is U; the page shows U; after the held reply has arrived no text contains `stale-token` |
| E2E-14 | Phone without a share menu still lets the member copy the invite | e2e | T; no share menu; clipboard permissions; Ben's page | look, then press "Copy link" | no "Share invite" button; "Copy link" present; "Link copied."; the clipboard text is U |
| E2E-15 | Member shows the invite as a QR code | e2e | T; Ben's page loaded; requests recorded from here on | press "Show QR code"; then "Hide QR code" | first: code of U, the text U still visible, no "Generate new link", every recorded request has the app's origin; after hiding: no image of that name and "Show QR code" is back |
| E2E-16 | Member gets the current invite after the owner replaced the link | e2e | T; Ben's page loaded showing token A; then the creator replaces the link through the API (token B) | press "Show QR code" | code of `<origin>/join/B`; the page shows that text; no text contains `/join/A` |
| E2E-17 | Phone without a share menu still lets the member copy the invite | e2e | T; no share menu; Ben's page | press "Show QR code" | code of U; "Copy link" still present; no "Share invite" |
| E2E-18 | Member shows the invite as a QR code | e2e | T; Ben's page; viewport 375×760; colour scheme dark | press "Show QR code" | the image's box is at least 240 wide, width and height differ by at most 1, lies within 0 to 375 across; the page's scroll width is at most 375; computed `fill` of its `rect` is `rgb(255, 255, 255)` and of its `path` `rgb(0, 0, 0)` |
| E2E-19 | Nothing is shared when the current invite cannot be checked | e2e | T; Ben's page loaded with the code open; then `/invite` requests are aborted | press "Copy link"; then let them through and press "Try again" | after the press: "The invite link could not be loaded.", no image of that name, no text containing `/join/`; after "Try again": the text U and "Show QR code", no image of that name |
| E2E-20 | Member gets the current invite after the owner replaced the link | e2e | T; share menu; the creator's device on the trip page showing token A | press "Generate new link", wait for the address `/trips/B`, press "Share invite", then "Show QR code" | the call's `url` is `<origin>/join/B`; code of `<origin>/join/B`; no text contains `/join/A` |

## 8. Steps

### Step 1 — The approved QR library is a dependency

- **Tests:** none
- **Depends on:** none
- **Files:**
  - change `package.json`
  - change `package-lock.json`
  - change `e2e/shared-money-design.spec.ts`
- **Retires:**
  - replace `e2e/shared-money-design.spec.ts` "DESIGN-B11: The `dependencies` of `package.json` are exactly `@neondatabase/serverless`, `@prisma/adapter-neon`, `@prisma/client`, `next`, `react` and `react-dom`." — D4
- **Risk:** low — one approved package, no code uses it yet
- **Verify:**
  - `npx playwright test e2e/shared-money-design.spec.ts -g "DESIGN-B11"` → 1 passed
  - `npx playwright test e2e/retire-solo-design.spec.ts -g "DESIGN-B9"` → 1 passed
- **Stop-if:** `uqr` cannot be installed; it brings a dependency of its own; or its installed types have no `encode(text, { ecc, border })` answering `{ size, data: boolean[][] }` (unproven fact F1 of impact.md)
- **Notes:** `npm install uqr@<newest released> --save-exact`. The replacement test is titled `DESIGN-B11: …` and requires the six names plus `uqr`, the latter at an exact version.

### Step 2 — Every member sees the invite, each use is checked, and it can go to the share menu

- **Tests:** E2E-01, E2E-02, E2E-03, E2E-04, E2E-05, E2E-06, E2E-07, E2E-08, E2E-09, E2E-10, E2E-11, E2E-12, E2E-13, E2E-14
- **Depends on:** Step 1
- **Files:**
  - change `lib/invite.ts`
  - change `components/InvitePanel.tsx`
  - change `components/ShareLinkPanel.tsx`
  - change `components/SharedTripView.tsx`
  - add `e2e/invite-by-share-menu-or-qr.spec.ts`
  - change `e2e/hand-over-a-trip.spec.ts`
  - change `e2e/support/sharedTrips.ts`
- **Retires:**
  - replace `e2e/hand-over-a-trip.spec.ts` "E2E-19: the invite and the owner's screens follow the new owner" — D13
- **Risk:** high — implements facts F2 (who is shown the invite) and F3 (no stale link) of impact.md
- **Verify:**
  - `npx playwright test e2e/invite-by-share-menu-or-qr.spec.ts -g "E2E-0[1-9]|E2E-1[0-4]"` → 14 passed
  - `npx playwright test e2e/hand-over-a-trip.spec.ts e2e/start-a-shared-trip.spec.ts e2e/016-generate-shareable-trip-link.spec.ts e2e/safety-batch-thermos-b1.spec.ts e2e/safety-batch-acceptance.spec.ts e2e/shared-money-acceptance.spec.ts e2e/retire-solo-design.spec.ts --workers=1` → all passed
- **Stop-if:** `GET /api/trips/[id]/invite` refuses a current member who is not the owner; or a confirmed refusal passed to `reportFailure` leaves the invite on screen
- **Notes:** The replacement of the hand-over test keeps every assertion about the new owner and the edit screen; only the former owner's trip page changes: it now shows "Share link", the current `/join/` link and "Copy link", still with no "Generate new link" and no "Edit trip details".

### Step 3 — A member shows the invite as a QR code

- **Tests:** E2E-15, E2E-16, E2E-17, E2E-18, E2E-19, E2E-20
- **Depends on:** Step 2
- **Files:**
  - add `components/QrCode.tsx`
  - change `components/ShareLinkPanel.tsx`
  - change `components/InvitePanel.tsx`
  - change `e2e/invite-by-share-menu-or-qr.spec.ts`
  - change `e2e/support/sharedTrips.ts`
  - change `features/OVERVIEW.md`
  - change `REFERENCE.md`
- **Risk:** high — implements fact F3 of impact.md for the code, and draws the link without sending it anywhere
- **Verify:**
  - `npx playwright test e2e/invite-by-share-menu-or-qr.spec.ts` → 20 passed
  - `npx playwright test e2e/retire-solo-design.spec.ts -g "DESIGN-B10"` → 1 passed
- **Stop-if:** `uqr` cannot be imported by the app build or by a Playwright spec
- **Notes:** OVERVIEW §2: after "every member can read the current one" add "and may send it from the phone's share menu, copy it or show it as a QR code", and change "manage the share link" to "replace the share link". REFERENCE: `uqr` in §2, `QrCode.tsx` and the new behaviour of `invite.ts`, `InvitePanel.tsx`, `ShareLinkPanel.tsx` and `SharedTripView.tsx` in §4.

### Step 4 — thermos fix (R1): Keep typed input, drop stale owner controls, cap the category retry key

- **Tests:** none
- **Depends on:** Step 3
- **Files:**
  - change `hooks/useCategoryActions.ts`
  - change `components/SharedExpenseForm.tsx`
  - change `components/SharedExpenseDetail.tsx`
  - change `components/SharedTripView.tsx`
  - change `lib/requestBody.ts`
  - change `app/api/trips/[id]/categories/route.ts`
  - change `app/api/trips/[id]/settlements/route.ts`
  - change `REFERENCE.md`
  - add `e2e/retire-solo-thermos-r1.spec.ts`
- **Risk:** high — a failed read after a refused save must not throw away a typed expense, and owner-only controls must not outlive ownership.
- **Verify:**
  - `npm run typecheck` → passes
  - `npm run lint:new` → passes
  - `npx playwright test e2e/retire-solo-thermos-r1.spec.ts --workers=1` → all passed
  - `npx playwright test e2e/keep-trip-categories.spec.ts e2e/correct-shared-expenses.spec.ts e2e/record-several-payers.spec.ts e2e/reliable-expense-entry.spec.ts --workers=1` → all passed
  - `npx playwright test e2e/invite-by-share-menu-or-qr.spec.ts e2e/hand-over-a-trip.spec.ts e2e/delete-a-shared-trip.spec.ts --workers=1` → all passed
  - `npx playwright test e2e/record-shared-money-once.spec.ts e2e/undo-a-settlement.spec.ts e2e/safety-batch-acceptance.spec.ts e2e/retire-solo-acceptance.spec.ts --workers=1` → all passed
  - `npx playwright test e2e/019-manage-trip-participants.spec.ts e2e/020-attribute-an-expense-to-payer-and-split.spec.ts e2e/021-view-trip-balances.spec.ts e2e/022-settle-up-a-balance.spec.ts e2e/safety-batch-thermos-b2.spec.ts e2e/shared-money-thermos-r2.spec.ts e2e/retire-solo-mode.spec.ts --workers=1` → all passed
- **Stop-if:** an existing test needs a change to pass.
- **Notes:** The category re-read after a refused save is its own read (`fetchTripCategories`, `lib/tripCategories.ts`), shared by both expense screens through `useCategoryActions`; it is not the page load. A failed one shows nothing new: the refusal message and everything typed stay, and pressing save again is the retry. `InvitePanel` keeps its props, so `components/InvitePanel.tsx` does not change. The new test file is self-contained.
- **Done when:**
  - `hooks/useCategoryActions.ts` also returns `refresh(): Promise<void>`, which reads with `fetchTripCategories(viewer)` and passes a successful answer to `setCategories`.
  - A failed `refresh` that is a confirmed refusal goes to `reportFailure`; any other failure changes nothing on screen, and `refresh` never calls `reload`.
  - A `refresh` answer is ignored when a later `refresh`, or a later successful add, rename or delete through the same hook, has happened.
  - On `expense-category-changed`, `components/SharedExpenseForm.tsx` calls that `refresh`, not `reload`; `useRecordSave` takes no `reload`.
  - On `expense-category-changed`, `components/SharedExpenseDetail.tsx` calls that `refresh`, not `reload`; it has no `rereadRef`, and `useExpenseSave` takes no `reload`.
  - Neither expense component calls `fetchTripCategories` outside its page load.
  - `components/SharedTripView.tsx` gives `InvitePanel` a `reportFailure` made with `useCallback` that calls the screen's `reload` when the failure's kind is `owner-only`, and answers what the screen's `reportFailure` answers; it is stable between renders, so the invite is not read in a loop.
  - `lib/requestBody.ts` exports `isRetryKey(value: unknown): value is string`, true for a non-empty string of at most 100 characters, and holds the only declaration of that limit.
  - `app/api/trips/[id]/settlements/route.ts` uses `isRetryKey`, declares no `MAX_RETRY_KEY_LENGTH`, and still accepts a payment with no `retryKey`.
  - The `POST` of `app/api/trips/[id]/categories/route.ts` uses `isRetryKey` and answers a longer key with its existing 400 "Invalid category data.", storing nothing.
  - In `REFERENCE.md`, the entries of `useCategoryActions.ts`, `requestBody.ts` and `SharedTripView.tsx` say what each now does.
  - `e2e/retire-solo-thermos-r1.spec.ts` has a test for the record form: the chosen category is deleted through the API, category reads are aborted, and after "Save expense" the refusal is shown with every typed value still there and no "This trip could not be loaded."; once reads pass again, saving again refreshes the category choices.
  - It has the same test for the editor on the expense screen, with "Save changes".
  - It has a test where the trip is handed over through the API while the former owner's trip page is open: after "Generate new link", "Only the trip owner can do this." is shown and there is no "Generate new link" and no "Delete trip".
  - It has a test that a category `POST` with a 101-character `retryKey` answers 400 and adds nothing, and one with 100 characters answers 200.

## Version history

| Version | Date | Change |
| --- | --- | --- |
| 3 | 2026-12-30 | Step 4 added: thermos fix R1 (no earlier rule, test row, decision or Step changed) |
