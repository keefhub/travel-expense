# The Creator And Members Appear By Name — Feature Specification

> Story: [story.md](story.md). Impact: [impact.md](impact.md). Design: docs/requirements/shared-money-design.md.
> Version 3 · 2026-12-29

## 1. Scenarios

The story's Gherkin scenarios are the acceptance criteria. They are not copied here.

| Scenario (story.md) | Test rows |
| --- | --- |
| A member changes their name and it shows on past records | E2E-03, E2E-10, E2E-14, E2E-17, E2E-26, E2E-27 |
| A new trip's creator appears under the name entered at setup | E2E-01, E2E-12, E2E-24, E2E-28 |
| The creator of an older trip sets a name for the first time | E2E-11, E2E-15, E2E-23 |
| A trip is not created without a creator name | E2E-02, E2E-29, E2E-30, E2E-31 |
| A name change that cannot be saved leaves the old name | E2E-05, E2E-19, E2E-20 |
| Nobody can change another person's name | E2E-04, E2E-07, E2E-16, E2E-22 |
| A person who has left keeps the name they had | E2E-08, E2E-09, E2E-13 |
| Someone who is not a member can neither see nor change names | E2E-06, E2E-21 |

E2E-25 covers the story's assumption 17.

## 2. Decisions

- D1 — The creator gets a member record that only holds a name; in payers, shares and settlements a null id still means the creator (design, Shape 2). [auto]
- D2 — One additive migration: a creator mark, a table of people who left, and its filling from stored names. No existing row changes. [human: intent §4]
- D3 — `POST /api/trips` takes `creatorName` as optional, so "Invite friends" on an old solo trip and older callers still work; a sent name that is blank is refused. Only the setup form requires it. [auto]
- D4 — An unnamed creator shows as "Trip creator"; the server says so with `creatorName: null`, so a creator may type those words as a name. [auto]
- D5 — "Your name" is the first field of the setup card, and it counts towards the unsaved-changes warning. [auto]
- D6 — "Change name" is on the viewer's own row and opens a form in that row, not a dialog. For an unnamed creator the field starts empty. Focus goes to the field on opening and back to "Change name" on closing. [auto]
- D7 — A successful change shows the new name and closes the form, with no extra success message. [auto]
- D8 — Saving a name has the ordinary reply time limit, since sending it again is safe. While it waits, "Save name" and "Cancel" are both disabled. Any failure that is not a confirmed removal or deletion keeps the form open with what was typed. [auto]
- D9 — A member's device also refreshes its saved name whenever the participants screen loads, so a lost reply does not leave "Joined as" stale. [auto]
- D10 — Renaming another person is a 403 with no code, so no device takes it as being out of the trip. [auto]
- D11 — Balances keep netting with the names stored on expenses and only show current names, so a rename by itself never changes who owes whom. Lines are ordered by the shown names, so their order may change. A split saved after a rename stores the new name, so it may re-pair exactly equal debts, with each person's net unchanged; accepted. [auto]
- D12 — A person on no expense and no record of names shows as "Former member". [auto]

## 3. Contract

### Data

- `Participant.isCreator Boolean @default(false)`. At most one such row per trip, made in the trip-creating write when a name is sent, else under the trip lock at the first name change. Its token is random and never sent; its id is never written to another row and never sent.
- `model FormerMember { participantId String @id; tripId String; name String; trip … onDelete: Cascade; @@index([tripId]) }`, with the back-relation on `Trip`.
- The migration folder is exactly `20261230000000_add_member_names`. Besides the schema changes it inserts into `FormerMember` one row per participant who already left (a payer or share whose snapshot id is set and whose live id is null), with the stored name, by one `INSERT … SELECT … ON CONFLICT DO NOTHING` statement. No `UPDATE`, `DELETE` or `DROP`.
- `lib/types.ts`: `TripMembers = { participants: ParticipantSummary[]; creatorName: string | null }`.
- `lib/trip.ts`: `SetupValues = TripFormValues & { creatorName: string }`. The edit form keeps `TripFormValues`.
- Stored local data keeps its shape; a member's `participantName` takes the new value.

### Routes

| Route | Change |
| --- | --- |
| `POST /api/trips` | optional `creatorName`. Present and `cleanName` null: 400 `{ "error": "Enter your name." }`, no trip. The trip fields are checked first. |
| `POST /api/join/[token]` | stores `cleanName(name)`; answers and "Enter your name to join." as today |
| `GET …/participants` | 200 `TripMembers`; `participants` never holds the creator |
| `PATCH …/participants/[participantId]` (new) | body `{ name }`; the creator's address is `__creator__`. Under `withTripLock`: `requireTripMember`; then a target other than the caller: 403 `{ "error": "Not authorized." }`, the creator's included; then an unreadable body or `cleanName` null: 400 `{ "error": "Enter your name." }`; then 200 `{ "name": <stored> }`, also when unchanged. Fault: 500 `{ "error": "Could not change the name." }`. The last write wins. |
| `DELETE …/participants/[participantId]` | the creator's record answers 404 `Participant not found.` to anyone; a removal writes the `FormerMember` row in the same transaction |
| expense `GET`, `POST`, `PATCH` | `payerName` and share names come from `nameOf`, in replies and on new rows. A payer or share id must pass `isCurrent`, else the refusal each route gives today |
| balances, settlements replies | `fromName` and `toName` are the names to show |

### Visible text

| Where | Text |
| --- | --- |
| Name input (setup, join, change) | label `Your name`, stops at 50 characters |
| Setup and change, blank | `Enter your name.` under the field; nothing is sent |
| Participants, creator's row | the name, and a separate mark `Trip creator`; unnamed: only `Trip creator`, once |
| Participants, own row | `Change name`, before a member's `Leave`; in the form `Save name`, `Cancel`. While the form is open the name, the creator's mark and `Leave` stay, and `Change name` is hidden |
| Change failed | `Your name could not be changed. Could not reach the server. Check your connection and try again.` as an alert (the second part is the failure's own message) |
| Payer list, split list, expense page, balances | the current name; an unnamed creator `Trip creator` |

### Shared pieces

- `lib/names.ts` (imports nothing): `MAX_NAME_LENGTH = 50`; `UNNAMED_CREATOR = "Trip creator"`; `cleanName(value: unknown): string | null` (trimmed and cut to 50, null when blank or not text), the one decider of a valid name; `nameProblem(value: string): string | null` (`Enter your name.` when `cleanName` is null). Every former copy of the trim, cut and "Trip creator" text uses these.
- `lib/tripPeople.ts` (server only): `loadTripPeople(client: Prisma.TransactionClient, tripId)` returns
  - `creatorName: string | null`;
  - `participants: { id; name }[]`, current, in join order, never the creator record;
  - `isCurrent(id: string | null)`: true for null and a current participant id; false for `__creator__` and the creator record's id;
  - `nameOf(id: string | null, stored?: string): string`: null or `__creator__` is the creator (`UNNAMED_CREATOR` when unnamed); else the current name, else the `FormerMember` name, else `stored` when not empty, else `Former member`;
  - `actorName(actor: string | null): string | null`: null for null, else `nameOf(actor)`. Later slices use it.
  - Also exported: `withCurrentNames(people, expense)`, which returns a stored expense row with `payerName` and each share's `name` replaced through `nameOf` by their snapshot ids. Both expense routes apply it to the stored row before building the reply (`serialize` in the single-expense route, the inline object in `POST`).
- `lib/balances.ts` exports the comparator its lines are sorted by; `lib/tripLedger.ts` re-sorts with it after putting names on. `loadTripBalances` keeps its signature and reads expenses ordered by creation, then id.
- `lib/participants.ts`: `getParticipants` and `loadParticipants` answer `TripMembers`; `renameParticipant(tripId, participantId, name, auth): Promise<TripResult<{ name: string }>>`. `loadParticipants`, for a member, saves the listed name of the viewer.
- `lib/membership.ts`: `saveMemberName(tripId, participantToken, name)`, the one place that changes a joined entry's name.
- `lib/sharedExpenses.ts`: `buildAttributionOptions(members: TripMembers)`.
- `components/NameField.tsx`: the one name input (`Field` with `id`, value, change and error).
- `components/ChangeNameForm.tsx`: the form of D6 to D8, using `NameField`, `useSubmitOnce` and the screen's `reportFailure`.
- `e2e/support/database.ts`: `localDatabase()`, moved from `safety-batch-thermos-b2.spec.ts`.
- Reused: `useSharedTrip`, `TripLoadState`, `requireTripMember`, `withTripLock`, `readBody`, `createSharedTrip`, `partitionShares`, `isDepartedShare`, `fillTripSetup`.

### Must not

No dependency, environment variable or change to a merged migration. No file under `components/` or `hooks/` imports `lib/tripPeople`. No stored payer, share or settlement name is rewritten by a rename. No second loader, retry, name rule or name input. The list is updated through React state only.

## 4. Test rows

"T" is a trip made by `POST /api/trips` with J (Japan, JPY, 2026-10-01 to 2026-10-10) and `creatorName: "Amira"`; "U" is the same without `creatorName`. "Split X 500, Y 500" is a JPY 1000 expense with those shares. Members join by the API. "Device of X" means X's access is in local storage.

| ID | Scenario | Method | Start | Action | Expected |
| --- | --- | --- | --- | --- | --- |
| E2E-01 | New creator | e2e | `POST /api/trips` with `creatorName: "  Amira  "`; one with 60 × "a"; U | `GET` participants of each, then join Ben to the first and `GET` as Ben | `{participants: [], creatorName: "Amira"}`; `creatorName` of 50 "a"; `creatorName: null`; Ben gets only Ben in `participants` and `creatorName: "Amira"` |
| E2E-02 | Not created without a name | e2e | none | `POST /api/trips` with start and end `1903-01-01` and `creatorName` `""`, `"   "`, `7` | each 400 `{error: "Enter your name."}`; the database holds no trip starting 1903-01-01 |
| E2E-03 | Member changes name | e2e | T with Ben; U twice | Ben `PATCH` own id `"  Benji "` twice; creator `PATCH __creator__` of T `"Amy"`; on one U, `"Amira"` twice in turn; on the other, two such calls at once | all 200 with the trimmed name; T lists only Benji, `creatorName: "Amy"`; each U has exactly one `isCreator` row and `participants: []` |
| E2E-04 | Nobody renames another | e2e | T with Ben, Chen | `PATCH "X"`: Ben on Chen; Ben on `__creator__`; creator on Ben; creator on the creator record's own id (read from the database) | four 403 `{error: "Not authorized."}` with no `code`; names stay Amira, Ben, Chen |
| E2E-05 | Cannot be saved | e2e | T with Ben | Ben `PATCH` own id with `""`, `"   "`, `{}`, and the raw text `nope` | each 400 `{error: "Enter your name."}`; still Ben |
| E2E-06 | Not a member | e2e | T with Ben, Chen; Chen removed; a second trip | `GET` participants and `PATCH` (own old id, Ben, `__creator__`) with no token, the second trip's creator token, Chen's token | all 403 `not-a-member`; no body holds "Amira" or "Ben"; names unchanged |
| E2E-07 | Nobody renames another | e2e | T with Ben; creator record id read from the database | `DELETE` that id as creator, then as Ben | both 404 `{error: "Participant not found."}`; `creatorName` stays "Amira" |
| E2E-08 | Left | e2e | T with Ben, renamed Benji | Ben `DELETE`s himself | `GET` participants lacks him; `FormerMember` has one row with his id, this trip, name "Benji" |
| E2E-09 | Left | e2e | U with Ben, who paid and shares an expense; Ben removed; his `FormerMember` row then deleted in the database (the state before this change) | run, from the migration file, its `INSERT` statement | exactly one `FormerMember` row for Ben's id, name "Ben", this trip; the expense's stored rows are unchanged |
| E2E-10 | Member changes name | e2e | T with Ben; Ben paid, split creator 500, Ben 500; Ben renamed Benji by `PATCH` | creator `GET`s the expense and balances; `PATCH`es the same split | expense `payerName: "Benji"`, share names "Amira" and "Benji", 500 each, in both replies before and after; one line, fromName "Amira", toName "Benji", amount 500 |
| E2E-11 | Older trip | e2e | U with Alex; creator paid, split creator 500, Alex 500; Alex's payment of 200 to the creator recorded | creator `PATCH __creator__` "Amira"; `GET` expense and balances; then settle 300 from Alex | `payerName` "Amira", shares 500 and 500 named Amira and Alex; line "Alex" to "Amira" 300 (before the rename: to "Trip creator", 300); after settling, `lines: []` |
| E2E-12 | New creator | e2e | T with Ben; U | on each, `POST` an expense the creator paid and owes | reply and stored `payerName` and share name are "Amira" on T, "Trip creator" on U |
| E2E-13 | Left | e2e | T with Ben; Ben paid, split creator 500, Ben 500; Ben renamed Benji, then removed | `GET` expense and balances | `payerName` "Benji", his share "Benji" 500; line "Amira" to "Benji" 500 |
| E2E-14 | Member changes name | e2e | T with members Ann, Bob, Cat, Dan; Ann paid 100 owed by Cat; then Bob paid 100 owed by Dan | rename Ann to "Zed"; `GET` balances | two lines of 100 in this order: Cat to Zed, Dan to Bob |
| E2E-15 | Older trip | e2e | T with Ana and Ben; Ana paid, split Ben 1000; Ben's payment of 1000 to Ana recorded; the split then `PATCH`ed to Ana 1000 | `GET` balances | one line: fromName "Ana", toName "Ben", 1000 |
| E2E-16 | Nobody renames another | e2e | T; creator record id from the database | `POST` an expense with that id as payer, with it as a share, and with payer `"__creator__"`; then `POST` a valid expense and `PATCH` it with that id as payer, then as a share, the sum unchanged | the first three each 400 `{error: "Invalid expense data."}`, nothing stored; both `PATCH`es 409 `members-changed`, the stored rows unchanged |
| E2E-17 | Member changes name | e2e | T with Ben; Ben paid, split creator 500, Ben 500; device of Ben | on participants press "Change name", clear, type "  Benji  ", "Save name"; open the expense, balances, trip page; open participants on the creator's device | before: one "Change name", on Ben's row, and on pressing it "Your name" holds "Ben" with focus. After: row "Benji", form gone, focus on "Change name"; payer and split "Benji"; "Amira owes Benji" with "JPY 500.00"; "Joined as Benji."; stored `participantName` "Benji"; creator sees "Benji" |
| E2E-19 | Cannot be saved | e2e | device of Ben | "Change name", submit `""`, then `"   "` | "Enter your name." each time; no `PATCH` sent; server and row "Ben" |
| E2E-20 | Cannot be saved | e2e | device of Ben; `PATCH` aborted | save "Benji"; unblock; press "Save name" again | the failed alert, form holding "Benji", row "Ben", stored name "Ben", server "Ben"; then row "Benji" |
| E2E-21 | Not a member | e2e | device of Ben, form open; Ben then removed by the API | press "Save name" | "You have been removed from this trip."; no participant name on the page; the joined entry is gone; no `FormerMember` name changes |
| E2E-22 | Nobody renames another | e2e | T with Ben, Chen; device of the creator, then of Ben | open participants | creator: row "Amira" with "Trip creator" exactly once on the page, one "Change name", in that row, no "Remove" there. Ben: "Amira" with the mark, one "Change name", on Ben's row, no button on the others |
| E2E-23 | Older trip | e2e | U with Alex; creator paid, split 500 each; Alex's payment of 200 recorded; device of the creator | see participants; "Change name", save "Amira"; open the expense and balances | first a row "Trip creator" and an empty "Your name" field; then "Amira" with the mark; expense payer and split "Amira"; "Alex owes Amira", "JPY 300.00", no "Trip creator" on balances |
| E2E-24 | New creator | e2e | T with Ben; device of the creator; one expense | open the new-expense form; open the expense and press "Edit split" | both: payer options "Amira", "Ben"; split check boxes "Amira", "Ben" |
| E2E-25 | Story assumption 17 | e2e | U with Ben; device of the creator; width 375 | by keyboard only: Enter on "Change name", type 50 × "W", Enter | the name is listed; `scrollWidth` at most 375 with the form open and after saving |
| E2E-26 | Member changes name | e2e | device of Ben storing "Ben"; server renamed to "Benji" by `PATCH` | open participants | row "Benji"; stored `participantName` "Benji" |
| E2E-27 | Member changes name | e2e | T with Chen; device of the creator; the `PATCH` held | save "Amy"; while held, remove Chen and confirm; release | while held, "Save name" and "Cancel" are disabled; after release, the list shows "Amy" and no "Chen" |
| E2E-28 | New creator | e2e | empty device | on `/` fill name "Amira" and J, "Start tracking"; "Manage participants"; then the new-expense form | list shows "Amira" with "Trip creator"; payer is "Amira"; split offers "Amira" |
| E2E-29 | Not created without a name | e2e | empty device, twice | fill J with budget 200000 and name `""` or `"   "`; "Start tracking" | "Enter your name." under the field; no `POST`; no `createdTrips`; address `/`; all four trip fields keep their values |
| E2E-30 | Not created without a name | e2e | device with a created trip | open `/trip/new`; type 60 × "a"; fill J; `POST` answers 500; submit | the field starts empty; it holds 50; after the failure name and trip fields are kept |
| E2E-31 | Not created without a name | e2e | empty device | submit the untouched form; then type only a name and reload | first "Enter your name." together with "Enter a start date."; then one `beforeunload` dialog |

## 8. Steps

### Step 1 — The server keeps a name for everyone on a trip and lets each change their own

- **Tests:** E2E-01, E2E-02, E2E-03, E2E-04, E2E-05, E2E-06, E2E-07, E2E-08, E2E-09
- **Depends on:** none
- **Files:**
  - add `prisma/migrations/20261230000000_add_member_names/migration.sql`
  - add `lib/names.ts`
  - add `lib/tripPeople.ts`
  - add `e2e/support/database.ts`
  - add `e2e/show-members-by-name.spec.ts`
  - change `prisma/schema.prisma`
  - change `lib/types.ts`
  - change `lib/join.ts`
  - change `app/api/trips/route.ts`
  - change `app/api/join/[token]/route.ts`
  - change `app/api/trips/[id]/participants/route.ts`
  - change `app/api/trips/[id]/participants/[participantId]/route.ts`
  - change `e2e/safety-batch-thermos-b2.spec.ts`
  - change `e2e/safety-batch-design.spec.ts`
  - change `docs/requirements/safety-batch-design.md`
- **Risk:** high — a migration, and who may read and change names.
- **Verify:**
  - `npx playwright test e2e/show-members-by-name.spec.ts -g "E2E-0[1-9]:"` → 9 passed
  - `npx playwright test e2e/safety-batch-design.spec.ts e2e/shared-money-design.spec.ts e2e/safety-batch-thermos-b2.spec.ts e2e/017-join-a-shared-trip-via-link.spec.ts e2e/019-manage-trip-participants.spec.ts e2e/keep-trip-access.spec.ts --workers=1` → all passed
- **Stop-if:** an existing row would have to change for the migration to apply, or the local database is not on `localhost`.
- **Notes:** Test titles start with the row id and a colon. Write the migration as `.claude/repo-profile.md` § Environment says, then give its folder the exact name above. In the safety-batch design and test, B10 checks that the seven folders exist and checks its own migration's SQL, and leaves later folders to B9 of the shared-money design; its title follows. That B10 change is the only assertion edited in older tests. `localDatabase` is moved, not copied.

### Step 2 — Expenses and balances show each person's current name

- **Tests:** E2E-10, E2E-11, E2E-12, E2E-13, E2E-14, E2E-15, E2E-16
- **Depends on:** Step 1
- **Files:**
  - change `lib/tripPeople.ts`
  - change `lib/tripLedger.ts`
  - change `lib/balances.ts`
  - change `app/api/trips/[id]/expenses/route.ts`
  - change `app/api/trips/[id]/expenses/[expenseId]/route.ts`
  - change `e2e/show-members-by-name.spec.ts`
- **Risk:** high — money records; netting must not move, and the creator record must never reach a row.
- **Verify:**
  - `npx playwright test e2e/show-members-by-name.spec.ts -g "E2E-10:|E2E-11:|E2E-12:|E2E-13:|E2E-14:|E2E-15:|E2E-16:"` → 7 passed
  - `npx playwright test e2e/020-attribute-an-expense-to-payer-and-split.spec.ts e2e/021-view-trip-balances.spec.ts e2e/022-settle-up-a-balance.spec.ts e2e/record-shared-money-once.spec.ts e2e/reliable-expense-entry.spec.ts e2e/safety-batch-thermos-b2.spec.ts e2e/shared-money-design.spec.ts --workers=1` → all passed
- **Stop-if:** showing current names would need them inside the netting or matching of `getTripBalances`, or an older spec's amounts change.

### Step 3 — People see names and change their own on the participants screen

- **Tests:** E2E-17, E2E-19, E2E-20, E2E-21, E2E-22, E2E-23, E2E-24, E2E-25, E2E-26, E2E-27
- **Depends on:** Step 2
- **Files:**
  - add `components/NameField.tsx`
  - add `components/ChangeNameForm.tsx`
  - change `lib/participants.ts`
  - change `lib/membership.ts`
  - change `lib/sharedExpenses.ts`
  - change `components/ManageParticipants.tsx`
  - change `components/JoinTrip.tsx`
  - change `components/SharedExpenseForm.tsx`
  - change `components/SharedExpenseDetail.tsx`
  - change `e2e/show-members-by-name.spec.ts`
- **Risk:** high — rewrites a stored joined entry, which holds a participant token.
- **Verify:**
  - `npx playwright test e2e/show-members-by-name.spec.ts -g "E2E-17:|E2E-19:|E2E-20:|E2E-21:|E2E-22:|E2E-23:|E2E-24:|E2E-25:|E2E-26:|E2E-27:"` → 10 passed
  - `npx playwright test e2e/017-join-a-shared-trip-via-link.spec.ts e2e/019-manage-trip-participants.spec.ts e2e/020-attribute-an-expense-to-payer-and-split.spec.ts e2e/keep-trip-access.spec.ts e2e/safety-batch-acceptance.spec.ts e2e/start-a-shared-trip.spec.ts e2e/safety-batch-design.spec.ts e2e/shared-money-design.spec.ts --workers=1` → all passed
- **Stop-if:** saving a member's name would have to rewrite anything of the entry other than `participantName`.
- **Notes:** `JoinTrip` uses `NameField` and keeps its own blank message. Every update of the participants list applies both the removals made here and the saved name to the latest list, as `removedRef` does for removals; no hand-made DOM change or module-level state.

### Step 4 — Trip setup asks the creator's name

- **Tests:** E2E-28, E2E-29, E2E-30, E2E-31
- **Depends on:** Step 3
- **Files:**
  - change `components/TripSetupForm.tsx`
  - change `lib/sharedTrip.ts`
  - change `lib/trip.ts`
  - change `e2e/support/sharedTrips.ts`
  - change `e2e/show-members-by-name.spec.ts`
  - change `e2e/016-generate-shareable-trip-link.spec.ts`
  - change `e2e/safety-batch-acceptance.spec.ts`
  - change `e2e/safety-batch-thermos-b3.spec.ts`
  - change `e2e/safety-batch-thermos-b4.spec.ts`
  - change `e2e/warn-before-affecting-friends.spec.ts`
  - change `e2e/keep-trip-access.spec.ts`
  - change `e2e/start-a-shared-trip.spec.ts`
  - change `lib/participants.ts`
  - change `hooks/useSharedTrip.ts`
  - change `REFERENCE.md`
- **Risk:** high — the only path that creates a trip and stores its creator access.
- **Verify:**
  - `npx playwright test e2e/show-members-by-name.spec.ts -g "E2E-28:|E2E-29:|E2E-30:|E2E-31:"` → 4 passed
  - `npx playwright test e2e/start-a-shared-trip.spec.ts e2e/016-generate-shareable-trip-link.spec.ts e2e/safety-batch-thermos-b3.spec.ts e2e/safety-batch-thermos-b4.spec.ts e2e/warn-before-affecting-friends.spec.ts e2e/safety-batch-acceptance.spec.ts e2e/keep-trip-access.spec.ts --workers=1` → all passed
  - `npx playwright test --workers=1` → all passed
- **Stop-if:** an older test fails for anything but the missing name in the setup form.
- **Notes:** `createSharedTrip` takes `SetupValues` and reports a blank name in `errors.creatorName` beside the trip errors, before it checks storage or sends; `generateShareLink` sends no name. In the older specs add the typing of a name where they fill the setup form (test data). Test helpers that the new spec copies from earlier specs (`countCreates`, `summaryOf`, the created and joined entries, `storedJoined`) move into `e2e/support/sharedTrips.ts`, and every spec holding a copy imports them; no test title or assertion changes. A participants read that answers after the member's saved name has changed must not put the old name back (D9): fix it in `lib/participants.ts`, touching `hooks/useSharedTrip.ts` only if that is not enough. `REFERENCE.md` records the two new modules, the two components, the `PATCH` route, the `creatorName` fields, the creator record and `FormerMember`.
