# travel-expense: feature overview for factory runs

The product context lives in [features/OVERVIEW.md](../../features/OVERVIEW.md); read its sections 1 to 3 as this
file's sections 1 to 3. Only the points below are added here, because factory runs read this path.

## 1. Product Overview

See [features/OVERVIEW.md](../../features/OVERVIEW.md) section 1.

## 2. Confirmed Requirements

See [features/OVERVIEW.md](../../features/OVERVIEW.md) section 2, as amended by the decisions in
[the build order amendment](../../doc/requirements/2026-12-29-build-order-amendment.md). Where they differ, the
amendment wins.

Decisions later features inherit:

- Every new trip is created as a shared trip with its link ready, and adds to the trips already on the device.
  [human: intent §2.4]
- No screen deletes a shared trip. [human: intent §3]
- Only the two people involved or the trip creator may settle a balance or undo a settlement. An undone settlement stays
  visible in the history. [human: intent §2.4]
- A trip has exactly one owner. Only the owner hands it to another joined member, deletes it or replaces its link, and
  a handed-over trip leaves its former owner an ordinary member. Handing over never changes who paid, owes or did
  anything. Where earlier lines give the trip creator these powers, the owner holds them. [human: intent §2.4]
- The owner can delete a shared trip from the app. Deleting is permanent and first warns, naming any unsettled
  balances. This replaces the earlier line that no screen deletes a shared trip. [human: intent §2.4]
- Categories belong to the trip and any member may add, rename and delete them. A deleted category keeps its name on
  past expenses and leaves the choices. [human: intent §2.4]
- Solo mode is removed and every trip is a shared trip. An old solo trip on a device is offered as a CSV download and is
  erased only after a separate confirmation. This replaces the earlier lines that keep a solo trip in the browser.
  [human: intent §2.4]

## 3. Assumptions to Confirm

See [features/OVERVIEW.md](../../features/OVERVIEW.md) section 3.

## 4. Feature Index

Features 001 to 031 are indexed in [features/OVERVIEW.md](../../features/OVERVIEW.md) section 4. Work built by the
factory is listed here.

| Feature | Story |
| ------- | ----- |
| Patched Next.js and a clean fresh install | [patched-framework-fresh-install](patched-framework-fresh-install/story.md) |
| Members keep their place in a trip | [keep-trip-access](keep-trip-access/story.md) |
| Say what happens to friends before doing it | [warn-before-affecting-friends](warn-before-affecting-friends/story.md) |
| Payments and splits recorded once and complete | [record-shared-money-once](record-shared-money-once/story.md) |
| A new currency never reuses old money | [safe-country-change](safe-country-change/story.md) |
| Expense entry that records what was meant | [reliable-expense-entry](reliable-expense-entry/story.md) |
| Create a trip as a shared trip | [start-a-shared-trip](start-a-shared-trip/story.md) |
| The creator and members appear by name | [show-members-by-name](show-members-by-name/story.md) |
| Shared trip details and exchange rates | [keep-trip-details-current](keep-trip-details-current/story.md) |
| List, edit and delete shared expenses | [correct-shared-expenses](correct-shared-expenses/story.md) |
| Record a bill paid by several people | [record-several-payers](record-several-payers/story.md) |
| Settlement history and undo | [undo-a-settlement](undo-a-settlement/story.md) |
| Hand the trip to another member | [hand-over-a-trip](hand-over-a-trip/story.md) |
| Delete a trip after a warning | [delete-a-shared-trip](delete-a-shared-trip/story.md) |
| Categories that belong to the trip | [keep-trip-categories](keep-trip-categories/story.md) |
| Trip dashboard and CSV download | [see-trip-dashboard-and-csv](see-trip-dashboard-and-csv/story.md) |
| Invite from the share menu or a QR code | [invite-by-share-menu-or-qr](invite-by-share-menu-or-qr/story.md) |
| One kind of trip, old solo data handled safely | [retire-solo-mode](retire-solo-mode/story.md) |
