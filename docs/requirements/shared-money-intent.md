# Intent: Make a shared trip the place where the group's money is recorded and corrected

- **Slug:** `shared-money`
- **Owner:** the repository owner
- **Status:** ready

## 1. Goal

A traveller creates a trip that friends can join from the start, and the group can see every expense, correct or remove
it, record that several people paid for it, and undo a settlement made by mistake. Today a shared trip can take an
expense but cannot show the list of them or fix a wrong one.

## 2. Business context

### 2.1 The problem today

A shared trip has no list of expenses, so members see balances without seeing what is behind them. A wrong amount cannot
be corrected or removed, and a settlement cannot be undone. A bill two friends paid together cannot be recorded.

### 2.2 Why now, and what success looks like

The safety fixes are in place, and everything else planned for shared trips builds on this. Success is that a group can
run a whole trip's money in one shared trip and fix every mistake inside the app.

### 2.3 Users and their situation

Small groups of friends on their phones during and after a trip, on unreliable networks. The creator and the people who
joined by link. No accounts.

### 2.4 Business rules

- Every new trip is created as a shared trip with its link ready, and adds to the trips already on the device.
- The creator has a name and appears among the members like anyone else.
- A member may change their own display name only. Past expenses show the new name. A person who has left keeps the old one.
- Any member may edit or delete any expense and set exchange rates, and the app records who did it.
- Only the trip creator edits the destination, dates and budget. The trip currency is fixed once an expense exists.
- Changing a rate after a settlement exists shows a warning.
- An expense may have several payers, each with a typed amount. The amounts add up to the total. One payer is the default.
- Only the two people involved or the trip creator may settle a balance or undo a settlement. An undone settlement stays
  visible in the history.
- The expense list shows newest dates first, and the newest entry first within a day.
- Money is calculated in whole units of its currency: yen, won and dong have no cents.

### 2.5 What happens when it goes wrong

Friends pay each other the wrong amount, or lose a record they cannot rebuild. Someone locked out of a trip stays locked
out. Money already recorded must read the same after this work as before it.

## 3. Non-goals

- Custom categories, a dashboard or export for shared trips.
- Deleting a shared trip, or transferring its ownership.
- QR code or share menu for the link.
- Moving old solo trips to shared ones, or removing solo mode and its screens.
- Live exchange-rate lookup.
- Percentage splits, receipts, import, real payments, notifications, accounts.

## 4. Pre-approved decisions

| Kind | What is approved | Why it is needed, and what it changes | Alternatives ruled out, and why | Cost or risk accepted |
| --- | --- | --- | --- | --- |
| New dependency | None | | | |
| New environment variable | None | | | |
| External service or provider | None | | | |
| Data store, sign-in or hosting change | Additive database migrations only | The creator as a member, several payers, settlement history and who changed what all need to be stored | Changing or removing existing columns: unsafe for the live app | The owner applies the migrations to production before merging |
| Other choice the agent would otherwise guess | Stored amounts keep their present form; whole-unit handling is done in calculation | Existing data is not converted | Converting stored amounts to minor units: riskier for existing data | Departs from decision 8 of the build order amendment |

## 5. Hard constraints

- A stored creator or participant access is never discarded unless the server confirms the trip or membership is gone.
- A trip access already saved in a browser still works, including a single creator access saved before this change.
- An existing shared trip, its expenses, splits, settlements and balances read the same after the migrations as before.
- A person who is not a member of a trip can neither read nor change anything in it.
- The payers' amounts and the shares of an expense each add up to its amount.
- A payment, an edit or an undo sent twice is applied once.
- A money amount is never shown under a currency it was not entered in or converted to with a rate for that pair.
- Every existing end-to-end test still passes. A test is changed only where it asserts a behaviour this intent changes.

## 6. Definition of done

- [ ] A new user completes trip setup and lands on a shared trip with a link ready to copy.
- [ ] A user who already has a trip creates another, and can switch between both.
- [ ] A member changes their name, and the members list and past expenses show the new name.
- [ ] The creator changes the dates and budget, and a member sees the change. A member cannot change them.
- [ ] A member enters an exchange rate, and balances that were incomplete for that currency become complete.
- [ ] A member opens a list of all the trip's expenses and opens any one of them.
- [ ] A member edits the amount, category or date of an expense, and the list and balances show the new values and who edited it.
- [ ] A member deletes an expense after confirming, and it leaves the list and the balances.
- [ ] An expense paid by two people is recorded, and the balances credit each for what they paid.
- [ ] Payer amounts that do not add up to the total are refused with a plain message.
- [ ] One of the two people involved undoes a settlement, the balance returns, and the history shows it as undone.
- [ ] A third member cannot settle or undo a settlement between two others.
- [ ] A yen expense split three ways shows whole yen that add up to the total.

## 7. Human-only items

- Apply the new database migrations to production (`npx prisma migrate deploy`) before merging.
- Confirm the earlier settlement retry-key migration was applied to production.
- Merge the pull request.

## 8. Notes for the agent (optional)

- Six slices, as the owner accepted them: create a shared trip (`features/023.create-a-trip-as-a-shared-trip.md`, whose
  scenarios and out-of-scope list apply); creator as member and name changes; trip details and exchange rates; expense
  list, edit and delete with one money module; several payers; settlement history and undo.
- The creator is stored today as "no participant". Give the creator a real member record in the second slice without
  changing what past records mean.
- Extract one request parser where the slices touch the API routes, and correct the stale "no backend" statements in
  `README.md` and `REFERENCE.md`.
- Name shared helpers and shared test helpers in the design: earlier reviews found duplicated logic.
- Inferred by the agent, not said by the owner: sections 2.1 to 2.3, the wording of section 6, the trip-details,
  rate-warning, ordering and whole-unit rules (from the approved build order amendment) and the name-change rule.
- For the next goal, not this one (owner, 2026-12-29): custom categories; ownership transfer and trip deletion;
  dashboard and CSV export; share menu and QR code, with one exact-version QR library approved that draws on the device;
  retiring solo mode. Nobody has a solo trip that must be moved, so there is no automatic migration: offer only a CSV
  download of an old trip.
