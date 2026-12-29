# Expense Entry That Records What Was Meant — Feature Specification

> Story: [story.md](story.md). Impact: [impact.md](impact.md). Design: docs/requirements/safety-batch-design.md.
> Version 2 · 2026-12-29

## 1. Scenarios

The story's Gherkin scenarios are the acceptance criteria. They are not copied here; each is named and given the
test rows that prove it.

| Scenario (story.md) | Test rows |
| --- | --- |
| A new expense starts with today's date where the traveller is | E2E-01, E2E-02, E2E-03, E2E-04, E2E-05 |
| An amount above the limit is refused | E2E-07, E2E-08 |
| An amount exactly at the limit is accepted | E2E-07, E2E-08 |
| The shared trip refuses an amount above the limit that did not come through the form | E2E-09 |
| Tapping "Save expense" twice records one expense | E2E-11, E2E-12 |
| Traveller saves again after the device could not store the expense | E2E-13 |
| An expense already saved above the limit is still there | E2E-10 |

## 2. Decisions

The story's Assumptions 1 to 11 stand and are not repeated.

- D1 — "Recorded as VND 999,999,999" means the stored amount is 999999999 in VND; screens keep their present amount format (`VND 999999999.00`), because no scenario asks for a new one. [auto]
- D2 — The limit is checked after "greater than 0"; a blank, non-numeric, zero or negative amount keeps its present message. [auto]
- D3 — The server answers an amount above the limit with 400 and the code `expense-amount-too-large`, after the membership check and its existing amount check and before the other fields. [auto]
- D4 — "Save expense" is disabled while a save is in progress and, after a successful save, until the next page replaces the form; its label does not change. [auto]
- D5 — A refused, failed or thrown save opens the button again, with everything typed still in the form. [auto]
- D6 — Stored expenses are never checked against the limit, and changing a shared expense's payer or split does not apply it (story Assumption 9). [auto]

## 3. Contract

### Data

No stored shape, key or table changes.

### Shared pieces

- **New `lib/localDate.ts`:** `localToday(now?: Date): string` answers `YYYY-MM-DD` from the device's local year, month and day, zero-padded. No imports.
- **`lib/expenses.ts`:**
  - adds `MAX_EXPENSE_AMOUNT` (999999999) and `EXPENSE_LIMIT_MESSAGE`, the text built from that number;
  - `validateExpenseForm` is the one place the forms learn the limit: an amount greater than `MAX_EXPENSE_AMOUNT` sets `errors.amount = EXPENSE_LIMIT_MESSAGE`; an amount equal to it is valid;
  - `getInitialExpenseFormValues(trip: Pick<Trip, "currency">, today: string)` keeps its result and gives the starting values of both forms.
- **`lib/tripErrors.ts`:** code `expense-amount-too-large`: status 400, `error` and `message` both `EXPENSE_LIMIT_MESSAGE`, `leaves: null`.
- Runtime imports from `lib/tripErrors.ts` to `lib/expenses.ts`, and from there to `lib/countries.ts`, are relative.
- **Reused:** `useSubmitOnce()` (`hooks/useSubmitOnce.ts`), `refuse(code)` (`lib/tripErrors.ts`), `submitExpense`, `createSharedExpense`, `useUnsavedChangesWarning`.
- **Both forms** (`components/ExpenseForm.tsx`, `components/SharedExpenseForm.tsx`) take the first date from `localToday()`, once, when the form opens, and save through `useSubmitOnce`: the task answers `"done"` after a successful save and `"again"` otherwise. The shared form's own `submittingRef` and `isSubmitting` are removed; the button is `disabled={pending}` on both.

### Routes

`POST /api/trips/[id]/expenses` (member or creator, as today): an `amount` greater than `MAX_EXPENSE_AMOUNT` answers `refuse("expense-amount-too-large")`, status 400, body `{ "error": "Enter an amount of 999,999,999 or less.", "code": "expense-amount-too-large" }`, and writes nothing. Every other answer is unchanged.

### Visible text

- "Enter an amount of 999,999,999 or less." — under "Amount" on both forms, in the existing `role="alert"` paragraph.

### Must not

- No new route, dependency, stored field or migration; no change to the `[expenseId]` route, to budgets, rates or payments.
- The number appears in `app/`, `components/`, `hooks/` and `lib/` only in `lib/expenses.ts` (design B9), comments included. No `max` attribute or `type="number"` on the amount field.
- Neither form builds a date with `toISOString`, and the shared form builds no starting values of its own.
- No hand-written guard beside `useSubmitOnce`, no module-level flag, no DOM edit or patched browser global to block a second tap.

## 4. Test rows

"Solo trip" is a local trip (Singapore, SGD, 2027-03-01 to 2027-03-31) seeded in the browser. "Shared trip" is one with the same values created on the server, with member Ana, opened on Ana's device. "Filled" means category Food, payment method Cash, location "Hanoi", and the amount and currency named.

| ID | Scenario | Method | Start | Action | Expected |
| --- | --- | --- | --- | --- | --- |
| E2E-01 | A new expense starts with today's date where the traveller is | e2e | Solo trip; browser zone Asia/Singapore, clock at 2027-03-15T07:00:00+08:00 | Open "Record an expense" | "Date" has value `2027-03-15` |
| E2E-02 | A new expense starts with today's date where the traveller is | e2e | Shared trip; zone Asia/Singapore, clock at 2027-03-15T07:00:00+08:00 | Open "Record an expense"; without typing, follow the bottom bar link "Home" | "Date" has value `2027-03-15`; leaving the untouched form shows no dialog |
| E2E-03 | A new expense starts with today's date where the traveller is | e2e | Solo trip; zone America/New_York, clock at 2027-03-15T21:00:00-04:00 | Open "Record an expense" | "Date" has value `2027-03-15` |
| E2E-04 | A new expense starts with today's date where the traveller is | e2e | Shared trip; zone America/New_York, clock at 2027-03-15T21:00:00-04:00 | Open "Record an expense" | "Date" has value `2027-03-15` |
| E2E-05 | A new expense starts with today's date where the traveller is | e2e | `[guard]` Solo trip; zone Asia/Singapore, clock at 2027-03-15T23:59:00+08:00, "Record an expense" open | Without typing, follow the bottom bar link to the home page; open the form again, move the clock to 2027-03-16T00:01:00+08:00 and type "5" in "Amount" | Leaving the untouched form shows no dialog; after typing, "Date" still has value `2027-03-15` |
| E2E-07 | An amount above the limit is refused | e2e | Solo trip; form filled with `1000000000` VND, description "Boat" | Tap "Save expense"; change the amount to `999999999.01` and tap again; change it to `999999999` and tap again | After each of the first two taps: "Enter an amount of 999,999,999 or less.", the form stays with amount, VND, Food, Cash, "Hanoi" and "Boat", and no expense is stored. After the third: the home page lists `VND 999999999.00`, and exactly one expense is stored, amount 999999999, currency VND |
| E2E-08 | An amount above the limit is refused | e2e | Shared trip; form filled with `1000000000` VND, description "Boat" | Tap "Save expense"; change the amount to `999999999.01` and tap again; change it to `999999999` and tap again | After each of the first two taps: "Enter an amount of 999,999,999 or less.", the typed values are still there and no expense request was sent. After the third: "Expense details" shows `VND 999999999.00` |
| E2E-09 | The shared trip refuses an amount above the limit that did not come through the form | e2e | Shared trip, no expenses | As Ana, send `POST /api/trips/<id>/expenses`, currency USD, payer Ana, one share for the creator equal to the amount: amount 1000000000, then 999999999.01, then 999999999 | The first two answer 400 `{ "error": "Enter an amount of 999,999,999 or less.", "code": "expense-amount-too-large" }`, and after them the creator's `GET /api/trips/<id>/balances` answers `balances` equal to `{ "lines": [], "isComplete": true, "missingCurrencies": [] }` (a stored USD expense would list `USD` as missing); the third answers 201 |
| E2E-10 | An expense already saved above the limit is still there | e2e | `[guard]` Solo trip with one stored expense of USD 2000000000 | Open the home page | The expense is listed as `USD 2000000000.00` and the stored amount is still 2000000000 |
| E2E-11 | Tapping "Save expense" twice records one expense | e2e | Solo trip; form filled with `30` SGD | Click "Save expense" twice within one script turn | The home page is shown and exactly one expense is stored |
| E2E-12 | Tapping "Save expense" twice records one expense | e2e | Shared trip; form filled with `30` SGD, even split of creator and Ana, payer Ana; the request for the next page is held unanswered | Click "Save expense" twice within one script turn; once the expense request has answered, click it once more; then release the held request | While held, "Save expense" is disabled; exactly one expense request was sent; "Expense details" appears; the creator's balances show one line of 15 |
| E2E-13 | Traveller saves again after the device could not store the expense | e2e | Solo trip; form filled with `30` SGD; writing the expenses key in local storage throws | Tap "Save expense"; then let writes work again and click "Save expense" twice within one script turn | After the first tap the alert "Your data could not be saved. Local storage may be full or unavailable." and the form keeps `30`; after the next, the home page and exactly one stored expense |

## 8. Steps

### Step 1 — A new expense starts on the device's own date

- **Tests:** E2E-01, E2E-02, E2E-03, E2E-04, E2E-05
- **Depends on:** none
- **Files:**
  - add `lib/localDate.ts`
  - change `lib/expenses.ts`
  - change `components/ExpenseForm.tsx`
  - change `components/SharedExpenseForm.tsx`
  - add `e2e/reliable-expense-entry.spec.ts`
- **Risk:** low — only the first value of one field changes
- **Verify:**
  - `npx playwright test e2e/reliable-expense-entry.spec.ts -g "E2E-01|E2E-02|E2E-03|E2E-04|E2E-05"` → 5 passed
- **Stop-if:** an untouched form on the solo or shared screen counts as unsaved after the starting values come from `getInitialExpenseFormValues`

### Step 2 — An amount above the limit is refused by both forms and the server

- **Tests:** E2E-07, E2E-08, E2E-09, E2E-10
- **Depends on:** Step 1
- **Files:**
  - change `lib/expenses.ts`
  - change `lib/tripErrors.ts`
  - change `app/api/trips/[id]/expenses/route.ts`
  - change `e2e/reliable-expense-entry.spec.ts`
- **Risk:** high — a rule about what may be written to a shared trip; implements "Stored expenses are never re-validated" of impact.md
- **Verify:**
  - `npx playwright test e2e/reliable-expense-entry.spec.ts -g "E2E-07|E2E-08|E2E-09|E2E-10"` → 4 passed
  - `npx playwright test e2e/safety-batch-design.spec.ts` → all passed
- **Stop-if:** `validateExpenseForm` turns out to run on an expense already stored
- **Notes:** the forms need no change here: both already show `errors.amount`.

### Step 3 — One save per tap, on both forms

- **Tests:** E2E-11, E2E-12, E2E-13
- **Depends on:** Step 2
- **Files:**
  - change `components/ExpenseForm.tsx`
  - change `components/SharedExpenseForm.tsx`
  - change `e2e/reliable-expense-entry.spec.ts`
  - change `REFERENCE.md`
- **Risk:** low — uses the existing guard; the risk is a button that stays closed, which E2E-07, E2E-08 and E2E-13 catch
- **Verify:**
  - `npx playwright test e2e/reliable-expense-entry.spec.ts -g "E2E-11|E2E-12|E2E-13"` → 3 passed
  - `npx playwright test e2e/reliable-expense-entry.spec.ts e2e/020-attribute-an-expense-to-payer-and-split.spec.ts e2e/keep-trip-access.spec.ts --workers=1` → all passed
- **Stop-if:** `useSubmitOnce` reopens after a task that answered `"done"`
- **Notes:** `REFERENCE.md` gains `lib/localDate.ts`, the limit and its refusal code, and both forms' use of `localToday` and `useSubmitOnce`, in the lines that describe those files.

### Step 4 — thermos fix (Q4): One double-tap guard on the join screen, and one share input type

- **Tests:** none
- **Depends on:** Step 3
- **Files:**
  - change `components/JoinTrip.tsx`
  - change `app/api/trips/[id]/expenses/route.ts`
  - change `REFERENCE.md`
- **Risk:** high — the guard stops a double tap from joining a member twice.
- **Verify:**
  - `npm run typecheck` → passes
  - `npm run lint:new` → passes
  - `npx playwright test e2e/reliable-expense-entry.spec.ts e2e/017-join-a-shared-trip-via-link.spec.ts e2e/keep-trip-access.spec.ts --workers=1` → all passed
  - `npx playwright test e2e/018-switch-between-multiple-trips.spec.ts e2e/020-attribute-an-expense-to-payer-and-split.spec.ts e2e/record-shared-money-once.spec.ts e2e/safety-batch-design.spec.ts e2e/safety-batch-acceptance.spec.ts --workers=1` → all passed
- **Stop-if:** an existing test needs a change to pass.
- **Notes:** A move with no change of behaviour: what the join screen shows, disables and sends, and what the route answers, stay exactly the same. Reuses `useSubmitOnce` (`hooks/useSubmitOnce.ts`, unchanged) and the `ShareInput` type exported by `lib/sharedExpenses.ts`; no new file. The route's share-shape checks are not part of this Step.
- **Done when:**
  - `components/JoinTrip.tsx` imports `useSubmitOnce` from `@/hooks/useSubmitOnce` and takes `pending` and `run` from it.
  - `components/JoinTrip.tsx` has no `inFlightRef`, `isPending` or `setIsPending`, imports no `useRef`, and holds no other ref or state of its own that blocks a second submit.
  - `handleSubmit` calls `preventDefault()` and then does its work inside the task given to `run`: the task answers `"again"` after a name validation error and after a failed join, and `"done"` after a successful join; it has no `try`/`finally` that reopens the button, because the hook reopens on a throw.
  - The "Join" button has `disabled={pending}`.
  - `app/api/trips/[id]/expenses/route.ts` declares no `ShareInput` type and imports it from `@/lib/sharedExpenses` as a type-only import.
  - In `REFERENCE.md`, the `JoinTrip.tsx` entry says its double-tap guard is `useSubmitOnce`, not a `useRef` guard.

## Version history

| Version | Date | Change |
| --- | --- | --- |
| 1 | 2026-12-29 | First version |
| 2 | 2026-12-29 | Review: E2E-09 observes that no refused expense was stored; E2E-02 checks the untouched shared form |
| 3 | 2026-12-29 | Step 4 added: thermos fix Q4 (no earlier rule, test row, decision or Step changed) |
