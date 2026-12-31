# Intent: Finish the shared trip and retire solo mode

- **Slug:** `retire-solo`
- **Owner:** the repository owner
- **Status:** ready

## 1. Goal

Every trip is a shared trip with everything a solo trip had: its own categories, a dashboard and a CSV export. The trip
can be handed to another member or deleted, a friend can be invited by the phone's share menu or a QR code, and solo
mode is gone.

## 2. Business context

### 2.1 The problem today

A new shared trip has no dashboard, categories of its own or export, and no screen deletes it. The creator cannot hand
it on. Two kinds of trip make the app behave differently depending on how a trip was made.

### 2.2 Why now, and what success looks like

The group's money can now be recorded and corrected in a shared trip, so nothing keeps solo mode needed. Success is one
kind of trip, with nothing a traveller had before missing from it.

### 2.3 Users and their situation

Small groups of friends on their phones during and after a trip, on unreliable networks. No accounts.

### 2.4 Business rules

- Any member may add, rename and delete the trip's categories.
- Deleting a category keeps its name on past expenses and removes it from the choices.
- Every member sees the dashboard and may download the trip's expenses as CSV.
- Only the trip's owner hands the trip to another joined member, at once, with no acceptance step.
- The former owner stays as an ordinary member and may leave.
- Only the trip's owner deletes a trip. Deleting is permanent and first warns, naming any unsettled balances.
- Any member may share the invite link or show its QR code. Only the owner replaces the link.
- An old solo trip on a device is offered as a CSV download. It is erased only after a separate confirmation.
- A lost access cannot be recovered, the owner's included.

### 2.5 What happens when it goes wrong

A person is locked out of their trip, loses records on their phone, or finds another person's debts have become theirs.
A trip is deleted or handed over by someone who may not. None of these may happen.

## 3. Non-goals

- Live exchange-rate lookup.
- Percentage splits, receipts, import, real payments, notifications, accounts.
- Offline use.
- Automatically moving an old solo trip into a shared trip.
- Recovering a deleted trip.

## 4. Pre-approved decisions

| Kind | What is approved | Why it is needed, and what it changes | Alternatives ruled out, and why | Cost or risk accepted |
| --- | --- | --- | --- | --- |
| New dependency | One QR code library, pinned to an exact version, that draws on the device | To show the invite link as a QR code | A web QR service: it would send the invite link outside the app | One more package to keep up to date |
| New environment variable | None | | | |
| External service or provider | None | | | |
| Data store, sign-in or hosting change | Additive database migrations only | Ownership and trip categories need to be stored | Changing or removing existing columns: unsafe for the live app | Merging applies the migrations to production automatically |
| Other choice the agent would otherwise guess | Solo mode, its screens and its tests are removed | One kind of trip | Keeping solo trips viewable: two behaviours to maintain | An old solo trip can only be downloaded |

## 5. Hard constraints

- A stored access is never discarded unless the server confirms the trip or membership is gone, or the person removes it.
- A trip access saved in a browser before this change still works, including a single creator access.
- Handing a trip over changes who may manage it, never who paid, owes or did anything.
- A trip always has exactly one owner.
- A person who is not a member of a trip can neither read nor change anything in it.
- An existing trip's expenses, splits, settlements and balances read the same after the migrations as before.
- Old solo data is never erased without the person's confirmation.
- An action sent twice is applied once.
- The invite link is never sent to another company by the app; the share menu and QR code carry only the invite link.
- A money amount is never shown under a currency it was not entered in or converted to with a rate for that pair.
- A test is changed or removed only where it asserts a behaviour this intent changes.

## 6. Definition of done

- [ ] A member adds a category, records an expense with it, and every member sees it.
- [ ] A renamed category shows the new name on past expenses; a deleted one stays on them and leaves the choices.
- [ ] A member sees the trip's total, the budget left, the total by category and the recent expenses.
- [ ] A member downloads a CSV that holds every expense with who paid and who shares it.
- [ ] The owner hands the trip to a member, who can then edit trip details while the former owner cannot.
- [ ] The owner deletes the trip after a warning; every member is told it is gone and it leaves their device.
- [ ] A member shares the invite from the phone's share menu, or shows a QR code that holds the invite link.
- [ ] A new visitor and a returning one are never offered solo mode.
- [ ] A device with an old solo trip can download it as CSV, and erases it only after confirming.

## 7. Human-only items

- Merge the pull request.
- Scan the QR code with a real phone and try the share menu on a real phone.
- Check the migration workflow succeeded after merging.

## 8. Notes for the agent (optional)

- Six slices in this order, as the owner accepted: ownership; delete trip; trip categories; dashboard and CSV; share
  menu and QR code; retire solo mode. One pull request.
- "Creator" today means both authority and identity: an empty payer, share or settlement id and the creator marker in
  "who did it" mean the founder. Keep that meaning. Add who owns the trip as its own record; do not move tokens.
- Existing shared expenses may already carry custom category names from a device: keep them as trip categories.
- `/trip/new` creates shared trips and stays. A device may hold a solo trip together with an old shared-link access,
  which must survive the removal of solo data.
- The CSV must protect against spreadsheet formulas in text other people typed, and show whole units for yen, won, dong.
- If new behaviour makes an old test wrong, replace that test (owner, 2026-12-29: "If new implementation impacts old
  test cases, replace it").
- Share only the join address, never a page address of the trip.
- Inferred by the agent, not said by the owner: sections 2.1 to 2.3, the wording of section 6, and who sees the
  dashboard and CSV.
