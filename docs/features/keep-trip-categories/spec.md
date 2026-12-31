# Categories That Belong To The Trip — Feature Specification

> Story: [story.md](story.md). Impact: [impact.md](impact.md). Design: [docs/requirements/retire-solo-design.md](../../requirements/retire-solo-design.md).
> Version 3 · 2026-12-30

## 1. Scenarios

The story's Gherkin scenarios are the acceptance criteria.

| Scenario (story.md) | Test rows |
| --- | --- |
| Member adds a category and everyone can use it | E2E-01, E2E-13, E2E-14, E2E-22, E2E-28 |
| Member renames a category that past expenses use | E2E-05, E2E-08, E2E-15, E2E-23 |
| Member deletes a category that past expenses use | E2E-07, E2E-10, E2E-16, E2E-23 |
| A category name that cannot be used is refused | E2E-03, E2E-06, E2E-14, E2E-15 |
| Member tries again after the connection drops while adding a category | E2E-02, E2E-17 |
| Category is renamed or deleted while another member is recording an expense | E2E-10, E2E-11, E2E-18, E2E-24, E2E-25 |
| Trip that already has expenses under its own category names | E2E-04, E2E-12, E2E-21, E2E-27 |
| Person who is no longer a member tries to change the categories | E2E-09, E2E-19 |

## 2. Decisions

- D1 — Any member, the owner and founder alike, adds, renames and deletes, guarded by `requireTripMember`; no category action is the owner's alone. [human: intent §2.4]
- D2 — A deleted category stays on its expenses and leaves the choices. [human: intent §2.4]
- D3 — The new table is an additive migration that starts empty; no expense row is rewritten by it. [human: intent §4]
- D4 — Category names already on a trip's expenses, deleted expenses included, are that trip's categories, also when an earlier page sends them after the migration. [human: intent §8]
- D5 — A name on an expense with no row is listed by reading it; the first category or expense write under the trip's lock stores such names as rows. A read writes nothing. [auto]
- D6 — Names match by `categoryKey` (trimmed, lower case). Spellings of one key are one category under the oldest spelling; one that matches a default is the default. Each expense reads as stored until a rename rewrites all spellings. [auto]
- D7 — The defaults come first in their usual order, then the trip's own ordered by key. [auto]
- D8 — A new name is at most 50 characters after trimming: "Category names can be at most 50 characters." Longer names already on expenses stay. [auto]
- D9 — An expense save accepts a name the trip has never seen (it becomes a category) and stores it as sent; only a removed one is refused, unless the edited expense already holds it. [auto]
- D10 — Sending the same add, rename or delete again applies it once and reports success. An add is recognised by a retry key kept per exact typed name until a confirmed answer; a reload of the page forgets it. [human: intent §5]
- D11 — A rename or delete of a name that someone else has already renamed or deleted is refused `category-changed`: the first change stands, the message stays and the list reloads. [auto]
- D12 — Adding a deleted category's name brings it back under the newly typed spelling; renaming to a deleted name is refused only while a live expense shows it. [auto]
- D13 — A change of capitals or outer spaces alone is a rename of the same category, not a duplicate. [auto]
- D14 — A rename leaves each expense's `version` and "Last edited by" alone. [auto]
- D15 — Other members' changes appear when a screen is opened or reloaded. [auto]
- D16 — The device's solo category list is neither copied into a trip nor offered on a shared trip's forms; solo screens behave as before, delete without confirmation included. [auto]
- D17 — The trip's "Categories" screen has its own "Add category" button, so it can add as well as rename and delete. [auto]
- D18 — An open editor keeps the expense as it was when "Edit expense" was pressed for what it compares and sends (its `version` included); only the category choices and the category the expense holds follow a reload. So re-saving after `expense-category-changed` cannot overwrite another member's edit. [auto]
- D19 — If the re-read after `expense-category-changed` itself fails, the screen shows its usual load failure with "Retry", and what was typed is lost, as after `members-changed` today. The story's "everything else she typed should still be there" is met when that re-read answers; a second failure is outside the scenario. [auto]
- D20 — Because the trip screens come from one table, the "Categories" row also shows on the solo Settings "Invite friends" card, for that shared trip. [auto]
- D21 — A retry key is dropped on any confirmed answer to its name's add (success or refusal), and all are dropped after a confirmed rename or delete, so a later add of that name is not mistaken for the old one; an unconfirmed answer keeps it. This adds `forget(id)` to the design's `createRetryKeys`. [auto]
- D22 — A form never rewrites the spelling of the category it holds: where the list spells the same key differently, that one option shows and sends the held spelling (on an edit, the expense's stored spelling). [auto]

## 3. Contract

### Data

Migration `prisma/migrations/20261231010000_add_trip_categories/migration.sql`, only `CREATE TABLE`, its indexes and its foreign key:

`TripCategory`: `id` (cuid), `tripId` (FK to `Trip`, `ON DELETE CASCADE`), `name`, `key`, `removed` (boolean, default false), `renamedTo` (nullable key), `addKey` (nullable), `createdAt`; unique on `(tripId, key)`. `Trip` gains the relation in `prisma/schema.prisma`. No column of another table changes; no storage key changes.

`SaveOutcome` moves from `components/SharedExpenseEditor.tsx` to `lib/types.ts`, unchanged: `{ saved: true } | { saved: false; message: string | null }`, where a null message means the screen has dealt with it.

### Routes

`app/api/trips/[id]/categories/route.ts`, any member. Every success is 200 `{ categories: string[] }`: the trip's own offered names (D7), no defaults. Each write runs inside `withTripLock`, calls `requireTripMember` first, then stores the row-less names (D5).

| Method and body | Rule, in order |
| --- | --- |
| `GET` | the list; writes nothing |
| `POST { name, retryKey }` | unusable name: 400 with `categoryNameProblem`'s sentence. A row of the trip with this `addKey`: 200. A default or an offered key: `category-exists`. A removed row: comes back (D12) with the typed name, this `addKey`, `removed` false and `renamedTo` null. Else a new row. |
| `PATCH { from, to }` | `from` a default: 400 "Invalid category data."; `to` unusable: 400 with its sentence. `from` removed with `renamedTo` = key of `to`: 200. `from` not offered: `category-changed`. `to` a default or another offered category: `category-exists`. `to` removed and on a live expense: `category-in-use`. Else the row takes the new name; when the key changes, the old key stays as a removed row with `renamedTo` (a removed row of the new key gives way), and every spelling of the old key on the trip's expenses, deleted ones included, is rewritten (D14). |
| `DELETE { name }` | a default: 400 "Invalid category data.". Offered: marked removed. Removed without `renamedTo`: 200. Renamed, or no such row: `category-changed`. |

A body that is not JSON, a name field that is not text, or an empty `retryKey`: 400 `{ error: "Invalid category data." }` (a blank text name gets "Enter a category name."; a blank `from` or `DELETE` `name` is "Invalid category data."). A server fault: 500 `{ error: "Could not load the categories." }` or `"Could not save the category."`.

`POST /api/trips/[id]/expenses` and `PATCH …/expenses/[expenseId]`: inside the lock, after every existing check (for `PATCH`, after "already stored" answers 200 and the version check), they store the row-less names, apply `checkExpenseCategory`, then write.

New codes in `lib/tripErrors.ts`, all 409, `error` equal to `message`, `leaves: null`:

| Code | Sentence |
| --- | --- |
| `category-exists` | This category already exists. |
| `category-in-use` | Past expenses already use this name. |
| `category-changed` | The categories have changed. Nothing was saved. |
| `expense-category-changed` | The categories have changed. Nothing was saved. Choose a category and save again. |

### Visible text

- Trip page: a row "Categories" in the "Trip" navigation for owner and members, after "Exchange rates", to `/trips/[token]/categories`.
- Screen heading "Categories". Each category is a list item; a trip's own has "Rename" and "Delete". With none of its own: "No custom categories yet. Add one from the record-expense page."
- Rename in place: field "Category name", "Save", "Cancel".
- "Add category" button below the list, opening the existing "Add category" window ("Category name", "Add", "Cancel").
- Delete window (`ConfirmDialog`): title "Delete this category?", text `"<name>" is deleted for everyone on this trip. Past expenses still show it.`, buttons "Delete for everyone" (tone `danger`) and "Cancel".
- Failures: a refusal shows its sentence, an unconfirmed request `UNREACHABLE_MESSAGE`; under the "Category name" field for add and rename, in the window for delete, and `category-changed` as a `role="alert"` notice on the screen that stays until the next add, rename or delete is sent.
- While an add, rename or delete is pending: "Save" or "Add" and its "Cancel" are disabled, Escape does not close the window, and the other category buttons are disabled.
- Screen load failure: heading "Categories" with `TripLoadState`'s text and "Retry".
- Record and edit forms: the category list starts "+ Add New", "Select a category", then one option per `categoryKey`: the offered names, spelled as D22 says. The edited expense's category, when no offered name has its key, is listed last. A held value whose key matches no listed option is emptied.

### Shared pieces

- `lib/tripCategories.ts` (pure and client; no storage, db or React): `DEFAULT_CATEGORIES` and `isDefaultCategoryName(name): boolean` (both moved from `lib/categories.ts`, which imports and re-exports them and keeps no copy of its own), `categoryKey(name): string`, `MAX_CATEGORY_LENGTH = 50`, `categoryNameProblem(name): string | null` (the one home of the blank and length rule, for route and screen); `fetchTripCategories(viewer)`, `addTripCategory(viewer, name, retryKey)`, `renameTripCategory(viewer, from, to)`, `deleteTripCategory(viewer, name)`, each a `TripResult<Category[]>` of defaults then the trip's own, with `REPLY_TIMEOUT_MS`.
- `lib/categoryRecord.ts` (server, client passed in; the only user of `.tripCategory.`): `listTripCategories(client, tripId): Promise<string[]>`; `storeCategoryNames(tx, tripId)`; `addCategory`, `renameCategory` and `deleteCategory`, each answering `{ ok: true } | { ok: false; reason: "category-exists" | "category-in-use" | "category-changed" }`; `checkExpenseCategory(tx, tripId, category, held: string | null): Promise<{ ok: true } | { ok: false; reason: "expense-category-changed" }>`, the one home of the removed-category rule.
- `lib/expenseRecord.ts`: one new read of the category names on a trip's expenses (oldest first, each saying whether the expense is live), and with it the rewrite of the spellings of one key.
- `lib/paymentRetry.ts`: `createRetryKeys(): { keyFor(id: string): string; forget(id: string): void; clear(): void }`; `createPaymentRetry` wraps it.
- `lib/expenseDraft.ts`: `categoryChoices(offered: string[], held: string, stored: string | null): { names: string[]; category: string }`, the one home of the form's option list and emptying rule (D22, "Visible text"); `stored` is the edited expense's category, null on the record form. The form lists and validates against its `names`.
- `hooks/useCategoryActions.ts`: `useCategoryActions({ viewer, setCategories, reload, reportFailure })` gives `add(name)`, `rename(from, to)`, `remove(name)`, each a `Promise<SaveOutcome>`. It checks `categoryNameProblem` before sending, holds the retry keys (D21), hands a success to `setCategories`, and on failure calls `reportFailure` first (handled: null message) and `reload` after `category-changed`. Every shared screen changes categories only through it.
- `components/CategoryManager.tsx` and `components/AddCategoryModal.tsx`: extended in place to take the list and the actions as props; an action answers a `SaveOutcome`, at once or as a promise. No storage call stays in either. They hold the pending state of "Visible text". The solo callers (`app/categories/page.tsx`, `components/ExpenseForm.tsx`) pass the `lib/categories.ts` functions with today's sentences.
- Reused: `useSharedTrip`, `TripLoadState`, `loadAll`, `withTripLock`, `requireTripMember`, `readBody`, `readText`, `refuse`, `ConfirmDialog`, `useSubmitOnce`, `ExpenseFields` and its `onAddCategory`, `TRIP_SCREENS`.

### Must not

No new dependency, environment variable or storage key. No file the design does not list under this slice's `Adds:`. No `categoryGroupNames`, dashboard or CSV work (next slice). No DOM moved by hand, no patched browser global, no module-level mutable state: the list, the open window and the notice live in React state.

## 4. Test rows

"T" is a new shared trip (`J` of `e2e/support/sharedTrips.ts`); "Ana" is its creator, "Ben" a joined member. "An expense under X" is `POST` by Ana, amount 1000 JPY, she pays and owes it. "List" is `GET …/categories`'s `categories`.

| ID | Scenario | Method | Start | Action | Expected |
| --- | --- | --- | --- | --- | --- |
| E2E-01 | Member adds a category | e2e | T with Ben; a second trip T2 | Ana lists; Ben posts `{name:" Ski pass ", retryKey:"k1"}`; Ana lists T and T2's creator lists T2 | first list `[]`; post 200 `["Ski pass"]`; Ana's `["Ski pass"]`; T2's `[]` |
| E2E-02 | Connection drops | e2e | T | post `{name:"Ski pass", retryKey:"k1"}` twice, then the same name with `"k2"` | 200, 200, each list `["Ski pass"]`; then 409 `category-exists` |
| E2E-03 | Name refused | e2e | T with "Ski pass" added | post names `"   "`, `" ski PASS "`, `"food"`, 51 × "a", then 50 × "a" (a fresh key each) | 400 "Enter a category name."; 409 "This category already exists." twice; 400 "Category names can be at most 50 characters."; 200; list is [50 × "a", "Ski pass"] |
| E2E-04 | Existing names | e2e | T with expenses under "Souvenirs", "souvenirs", "food" | list; read the database | `["Souvenirs"]`; no `TripCategory` row of T |
| E2E-05 | Rename | e2e | T with Ben; "Ski pass" added; two expenses under "Ski pass", one under "ski pass"; balances read | Ben patches `{from:"Ski pass", to:"Lift tickets"}` twice; read expenses, list, balances | 200 both, list `["Lift tickets"]`; all three expenses read "Lift tickets", `version` 0, no `editedByName`, amounts, payers and shares unchanged; balances equal to before |
| E2E-06 | Name refused | e2e | T with "Ski pass"; "Boat" added, an expense under it, "Boat" deleted | patch "Ski pass" to "Boat", then to "food"; patch `{from:"Nope",to:"Snow"}`; patch `{from:"Food",to:"Snow"}`; delete "Food"; list; rename "Ski pass" to "Lift tickets"; patch "Ski pass" to "Snow" | 409 `category-in-use`; 409 `category-exists`; 409 `category-changed`; 400; 400; list `["Ski pass"]`; 200; 409 `category-changed` and list `["Lift tickets"]` |
| E2E-07 | Delete | e2e | T with "Ski pass" added and an expense under it; "Boat" added with no expense and deleted | delete "Ski pass" twice; read the expense; post "ski pass" (new key); rename "ski pass" to "Boat"; delete "ski pass" | 200 `[]` both times; expense reads "Ski pass"; 200 `["ski pass"]`; 200 `["Boat"]`; 409 `category-changed` |
| E2E-08 | Rename | e2e | T with an expense under "ski pass" | patch to "Ski Pass" | 200 `["Ski Pass"]`; expense reads "Ski Pass" |
| E2E-09 | Removed person | e2e | T with "Ski pass"; Cara joined then removed | Cara's token: `GET`, `POST`, `PATCH`, `DELETE`; a `GET` with another trip's creator token; Ana lists | five 403 `not-a-member`, no body holds "Ski pass"; list `["Ski pass"]` |
| E2E-10 | Changed while recording | e2e | T; "Ski pass" added; expense E under it and F under "Food"; "Ski pass" deleted | post an expense under "Ski pass"; patch E's location; patch F's category to "Ski pass" | 409 `expense-category-changed`, expense count stays 2; 200 and E still "Ski pass"; 409 `expense-category-changed`, F still "Food" |
| E2E-11 | Changed while recording | e2e | T; "Ski pass" added, renamed to "Lift tickets" | post expenses under "Ski pass", "SKI PASS", "Lift tickets", "Paddle"; list | 409, 409, 201, 201; list `["Lift tickets","Paddle"]` |
| E2E-12 | Existing names | e2e | T with one expense under "Souvenirs" and no other write | patch its category to "Food"; list | list `["Souvenirs"]` |
| E2E-13 | Member adds | e2e | T with Ben, neither has added anything | Ana and Ben each open the trip page and follow "Categories" in the "Trip" navigation | `/trips/<token>/categories`, heading "Categories", six defaults without "Rename" or "Delete", text "No custom categories yet. Add one from the record-expense page." |
| E2E-14 | Member adds; name refused | e2e | Ana on the screen | "Add category", type "Ski pass", "Add"; open again, add "food", then "   " | "Ski pass" listed with "Rename" and "Delete", window closed; then "This category already exists." and "Enter a category name.", window stays, list unchanged |
| E2E-15 | Rename; name refused | e2e | screen with "Ski pass"; "Boat" deleted but on an expense | "Rename", type "Boat", "Save"; then "Lift tickets", "Save"; reload | "Past expenses already use this name." with the field still open; then "Lift tickets" listed, no "Ski pass", also after reload |
| E2E-16 | Delete | e2e | screen with "Ski pass" | "Delete"; "Cancel"; "Delete"; "Delete for everyone" | window title "Delete this category?" and text `"Ski pass" is deleted for everyone on this trip. Past expenses still show it.`; after "Cancel" still listed; after confirming, gone, also after reload |
| E2E-17 | Connection drops | e2e | Ana on the screen; the first `POST` reaches the server and its reply is dropped (`route.fetch`, then abort) | add "Ski pass"; then press "Add" again | window shows "Could not reach the server. Check your connection and try again." with "Ski pass" typed; second press closes it; "Ski pass" listed once; no "already exists" |
| E2E-18 | Changed by another | e2e | screen with "Ski pass"; Ben then renames it by API | "Delete", "Delete for everyone" | notice "The categories have changed. Nothing was saved.", window closed, "Lift tickets" listed, no "Ski pass"; server list `["Lift tickets"]` |
| E2E-19 | Removed person | e2e | three members, each on the screen with "Ski pass" listed; all then removed | one adds "Boat", one renames "Ski pass", one confirms its delete | each sees "You have been removed from this trip.", no "Ski pass" and no default list; server list `["Ski pass"]` |
| E2E-20 | Load failure | e2e | Ben's device; `GET …/categories` aborted | open the screen; unblock; "Retry" | "This trip could not be loaded. Could not reach the server. Check your internet connection and try again.", no list, the joined entry still stored; then the list shows without a reload |
| E2E-21 | Existing names | e2e | T with Ben, one expense of 1000 JPY under "Souvenirs", paid by Ana and split 500 / 500; Ben has settled 200 JPY to her; balances and expense read | on the screen, "Rename" "Souvenirs" to "Gifts" | "Souvenirs" was listed with "Rename" and "Delete"; then "Gifts"; the expense reads "Gifts" with amount, payer and shares as before; balances and settlement unchanged |
| E2E-22 | Member adds | e2e | T with Ben; Ben's device stores a solo list `["Device only"]` | Ana records: "+ Add New", "Ski pass", "Add", fills the rest, "Save expense"; Ben opens the expense, the record form and "Categories" | select holds "Ski pass" after "Add"; both see Category "Ski pass"; Ben's category options are exactly "+ Add New", "Select a category", Food, Transport, Accommodation, Shopping, Activities, Others, "Ski pass"; "Ski pass" on his screen |
| E2E-23 | Rename; delete | e2e | T with an expense E under "Ski pass" | Ben renames to "Lift tickets" by API; Ana opens the record form; Ben deletes "Lift tickets"; Ana opens the form anew, then E's editor, changes location only, "Save changes" | first form offers "Lift tickets" and not "Ski pass"; the new form offers neither; the editor holds and offers "Lift tickets"; saved, E still "Lift tickets" |
| E2E-24 | Changed while recording | e2e | Ana's record form filled, "Ski pass" chosen, location "Hanoi"; Ben then deletes it | "Save expense"; choose "Food"; "Save expense" | alert "The categories have changed. Nothing was saved. Choose a category and save again."; Category "" and not offering "Ski pass"; amount, date, payment method and "Hanoi" stay; no expense until the second save, which shows the expense under "Food" |
| E2E-25 | Changed while recording | e2e | "Ski pass" added; Ana editing a "Food" expense, chose "Ski pass", location "Hanoi"; Ben then renames it to "Lift tickets" | "Save changes"; Ben patches the location to "Hue" by API; choose "Lift tickets", "Save changes" | first: the same alert, editor open, "Hanoi" kept, Category "", "Lift tickets" offered; second: "This expense has changed. Nothing was saved.", stored location "Hue" |
| E2E-26 | Load failure | e2e | `GET …/categories` aborted | open the record form; unblock; "Retry" | "This trip could not be loaded." and "Retry", no form; then the form shows |
| E2E-27 | Existing names | e2e | T with an expense under "Souvenirs", then one, E, under "souvenirs" | open E's editor; change the location; "Save changes" | category options are exactly "+ Add New", "Select a category", Food, Transport, Accommodation, Shopping, Activities, Others, "souvenirs", which is selected; saved, E still reads "souvenirs" |
| E2E-28 | Member adds | e2e | Ana on the screen; she adds "Ski pass"; Ben then deletes it by API | "Add category", "Ski pass", "Add"; reload | "Ski pass" is listed, also after reload; server list `["Ski pass"]` |

## 8. Steps

### Step 1 — The server keeps a trip's categories

- **Tests:** E2E-01, E2E-02, E2E-03, E2E-04, E2E-05, E2E-06, E2E-07, E2E-08, E2E-09
- **Depends on:** none
- **Files:**
  - add `prisma/migrations/20261231010000_add_trip_categories/migration.sql`
  - change `prisma/schema.prisma`
  - add `lib/tripCategories.ts`
  - change `lib/categories.ts`
  - add `lib/categoryRecord.ts`
  - change `lib/expenseRecord.ts`
  - change `lib/tripErrors.ts`
  - add `app/api/trips/[id]/categories/route.ts`
  - add `e2e/keep-trip-categories.spec.ts`
- **Risk:** high — a migration that reaches production, a member-only route and a rewrite of stored expenses (impact.md safety facts 1 to 3).
- **Verify:**
  - `npx playwright test e2e/keep-trip-categories.spec.ts -g "E2E-0[1-9]:"` → 9 passed
  - `npx playwright test e2e/010-categories.spec.ts e2e/retire-solo-design.spec.ts --workers=1` → all passed
- **Stop-if:** an expense's category is written anywhere but `createExpense`, `updateExpense` and the rename's rewrite, all in `lib/expenseRecord.ts`, or balances read a category.
- **Notes:** the client functions of `lib/tripCategories.ts` arrive in Step 4. Generate the migration as the repo profile says.

### Step 2 — Saving an expense respects the trip's categories

- **Tests:** E2E-10, E2E-11, E2E-12
- **Depends on:** Step 1
- **Files:**
  - change `lib/categoryRecord.ts`
  - change `app/api/trips/[id]/expenses/route.ts`
  - change `app/api/trips/[id]/expenses/[expenseId]/route.ts`
  - change `e2e/keep-trip-categories.spec.ts`
- **Risk:** high — an edit must not lose a category name that has no row yet, and a request already stored must still answer 200 (safety fact 4).
- **Verify:**
  - `npx playwright test e2e/keep-trip-categories.spec.ts -g "E2E-1[0-2]:"` → 3 passed
  - `npx playwright test e2e/correct-shared-expenses.spec.ts e2e/record-several-payers.spec.ts e2e/record-shared-money-once.spec.ts --workers=1` → all passed
- **Stop-if:** the `PATCH` route answers "already stored" or the version check outside the trip lock.

### Step 3 — The category list and add window take their list and actions from the caller

- **Tests:** none
- **Depends on:** Step 2
- **Files:**
  - change `lib/types.ts`
  - change `components/CategoryManager.tsx`
  - change `components/AddCategoryModal.tsx`
  - change `app/categories/page.tsx`
  - change `components/ExpenseForm.tsx`
  - change `components/SharedExpenseEditor.tsx`
  - change `components/SharedExpenseForm.tsx`
  - change `components/SharedExpenseDetail.tsx`
- **Risk:** low — solo screens behave as before (D16).
- **Verify:**
  - `npm run typecheck` → no errors
  - `npx playwright test e2e/010-categories.spec.ts e2e/redesign.spec.ts e2e/correct-shared-expenses.spec.ts --workers=1` → all passed
- **Stop-if:** `CategoryManager` or `AddCategoryModal` has a caller other than `app/categories/page.tsx` and `components/ExpenseForm.tsx`.
- **Notes:** `SaveOutcome` moves to `lib/types.ts`, so the three shared components change their import only. Extend the two components in place and move the storage calls to their callers. `CategoryManager` closes a rename or delete whose outcome has a null message.

### Step 4 — Members add, rename and delete on the trip's "Categories" screen

- **Tests:** E2E-13, E2E-14, E2E-15, E2E-16, E2E-17, E2E-18, E2E-19, E2E-20, E2E-21, E2E-28
- **Depends on:** Step 3
- **Files:**
  - change `lib/tripCategories.ts`
  - change `lib/paymentRetry.ts`
  - change `lib/tripScreens.ts`
  - add `hooks/useCategoryActions.ts`
  - change `components/CategoryManager.tsx`
  - change `components/AddCategoryModal.tsx`
  - add `components/TripCategories.tsx`
  - add `app/trips/[token]/categories/page.tsx`
  - change `e2e/keep-trip-categories.spec.ts`
  - change `e2e/start-a-shared-trip.spec.ts`
- **Retires:**
  - replace `e2e/start-a-shared-trip.spec.ts` "E2E-21: the bottom bar acts on the trip on screen" — D20
  - replace `e2e/start-a-shared-trip.spec.ts` "E2E-46: finishing setup on the opening screen updates the bottom bar at once" — D20
- **Risk:** low — screens over guarded routes; removal and load failure come from `useSharedTrip`.
- **Verify:**
  - `npx playwright test e2e/keep-trip-categories.spec.ts -g "E2E-13:|E2E-14:|E2E-15:|E2E-16:|E2E-17:|E2E-18:|E2E-19:|E2E-20:|E2E-21:|E2E-28:"` → 10 passed
  - `npx playwright test e2e/010-categories.spec.ts e2e/redesign.spec.ts e2e/start-a-shared-trip.spec.ts e2e/022-settle-up-a-balance.spec.ts e2e/record-shared-money-once.spec.ts --workers=1` → all passed
- **Stop-if:** `TripLoadState` or `useSharedTrip` cannot show a removed member the removal for a failure passed to `reportFailure`.
- **Notes:** the two replaced tests keep every other assertion and look for no "Categories" link in the "Primary" navigation only. The screen turns `category-changed` into its own notice through the `reportFailure` it hands the hook.

### Step 5 — Recording and editing offer the trip's categories

- **Tests:** E2E-22, E2E-23, E2E-24, E2E-25, E2E-26, E2E-27
- **Depends on:** Step 4
- **Files:**
  - change `components/SharedExpenseEditor.tsx`
  - change `components/SharedExpenseForm.tsx`
  - change `components/SharedExpenseDetail.tsx`
  - change `components/Dialog.tsx`
  - change `components/ConfirmDialog.tsx`
  - change `lib/expenseDraft.ts`
  - change `e2e/keep-trip-categories.spec.ts`
  - change `e2e/020-attribute-an-expense-to-payer-and-split.spec.ts`
  - change `features/OVERVIEW.md`
  - change `REFERENCE.md`
- **Risk:** high — a re-save from an open editor must not overwrite another member's edit (D18, safety fact 5).
- **Verify:**
  - `npx playwright test e2e/keep-trip-categories.spec.ts -g "E2E-2[2-7]:"` → 6 passed
  - `npx playwright test e2e/020-attribute-an-expense-to-payer-and-split.spec.ts e2e/correct-shared-expenses.spec.ts e2e/keep-trip-access.spec.ts e2e/reliable-expense-entry.spec.ts e2e/show-members-by-name.spec.ts e2e/shared-money-acceptance.spec.ts --workers=1` → all passed
- **Stop-if:** `useSharedTrip.reload` puts a ready screen back to loading, which would unmount the typed form; or an open editor's `version` or compared fields follow a reload (E2E-25 cannot pass without overwriting).
- **Notes:** both forms load categories in their `loadAll` and pass `useCategoryActions`' `add` to the editor, which takes one `addCategory(name)`, mounts `AddCategoryModal` outside its `<form>` and chooses the trimmed name once saved. `categoryChoices` goes in `lib/expenseDraft.ts` beside `withoutGonePeople`. In `020`, `fillBaseExpenseFields` picks "Food" by name, since "+ Add New" now takes the first place. Amend: `features/OVERVIEW.md` §2, after "Default categories cannot be renamed or deleted.": "A shared trip has its own categories, which any member adds, renames and deletes for everyone; a deleted one stays on the expenses that use it." `REFERENCE.md`: the new route, modules, hook, screen and table, the changed props of `CategoryManager` and `AddCategoryModal`, and the four refusal codes.
