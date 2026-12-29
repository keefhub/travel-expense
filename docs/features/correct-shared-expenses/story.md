# List, Edit And Delete Shared Expenses

```gherkin
Feature: List, edit and delete shared expenses
  As a member of a shared trip
  I want to see every expense and fix or remove a wrong one
  So that the records match what was spent

  Scenario: Member sees all the trip's expenses and opens one
    Given a shared trip has expenses dated "2026-03-01" and "2026-03-02"
    And two of them are dated "2026-03-02"
    When a member opens "Expenses" from the trip page
    Then every expense of the trip should be listed with its date, category, amount with currency code and payer
    And the newest date should come first
    And on "2026-03-02" the expense entered last should come first
    And opening any one of them should show its details

  Scenario: Member corrects the amount, category and date of an expense
    Given "Alex" recorded "USD 30.00" for "Food" on "2026-03-01", split evenly with "Blair"
    When "Blair" changes it to "USD 40.00" for "Transport" on "2026-03-02" and saves
    Then the details and the list should show "USD 40.00", "Transport" and "2026-03-02"
    And the balances should show "Blair" owing "Alex" "USD 20.00"
    And the details should show that "Blair" last edited it
    And the same should still show after a reload

  Scenario: Member deletes an expense after confirming
    Given a shared trip has an expense of "USD 30.00"
    When a member chooses "Delete expense" and confirms
    Then the expense should be gone from the list
    And the balances should no longer include it

  Scenario: Member cancels a delete
    Given a member has chosen "Delete expense"
    When the member cancels
    Then the expense should stay in the list and the balances unchanged

  Scenario: Trip with no expenses left
    Given a shared trip has no expenses, or its last one has been deleted
    When a member opens "Expenses"
    Then the member should see that there are no expenses yet
    And the member should be offered to record one

  Scenario: Yen expense split three ways is in whole yen
    Given a new shared trip in "JPY" has three members
    When a member records "JPY 1000" split evenly among all three
    Then the shares should be two of "JPY 333" and one of "JPY 334"
    And the balances should be in whole yen

  Scenario: Edit whose shares do not add up to the amount is refused
    Given an expense of "USD 30.00" has exact shares of "USD 15.00" and "USD 15.00"
    When a member changes the amount to "USD 40.00" without changing the shares and saves
    Then the member should see "The amounts must add up to the total."
    And what the member typed should be kept
    And the stored expense should be unchanged

  Scenario: Cents are refused for a currency that has none
    Given a member is editing an expense in "JPY"
    When the member enters an amount of "1000.50" and saves
    Then the member should be told that "JPY" amounts are whole numbers
    And the stored expense should be unchanged

  Scenario: Correcting details of an expense paid by someone who has left
    Given "Alex" paid an expense and has since left the trip
    When a member changes only its category and saves
    Then "Alex" should still be shown as the payer with the same share
    And the balances should be unchanged

  Scenario: Changing the amount of an expense that involves someone who has left
    Given "Alex" paid "USD 30.00", split evenly with "Blair", and has since left the trip
    When "Blair" changes the amount to "USD 40.00" and saves without choosing another payer
    Then "Alex" should still be shown as the payer
    And the share of "Alex" should still be "USD 15.00" and the share of "Blair" "USD 25.00"

  Scenario Outline: A change that would alter the share of someone who has left is refused
    Given an expense of "USD 30.00" has a share of "USD 15.00" for "Alex", who has left the trip
    When a member changes the <field> to "<value>" and saves
    Then the member should be told that the share of "Alex" stays at "USD 15.00"
    And the list, the details and the balances should still show the expense as "USD 30.00"

    Examples:
      | field    | value |
      | currency | EUR   |
      | amount   | 10.00 |

  Scenario: Two members edit the same expense
    Given two members have opened the same expense for editing
    And the first has saved a new amount
    When the second saves a different amount
    Then the second should be told that the expense has changed
    And the first member's amount should be kept

  Scenario: Member saves or deletes an expense that someone else has deleted
    Given a member has an expense open
    And another member has deleted it
    When the first member saves a change or confirms a delete
    Then the first member should be told that the expense has been deleted
    And it should stay out of the list and the balances

  Scenario Outline: A change sent twice is applied once
    Given a member's <change> reached the trip but the reply was lost
    When the member sends it again
    Then the change should be applied once
    And the member should see it as done, without an error

    Examples:
      | change            |
      | edit of an expense |
      | delete of an expense |

  Scenario: Edit cannot reach the trip
    Given a member has changed an expense
    When the save cannot reach the trip
    Then the member should see that it was not saved
    And what the member typed should be kept

  Scenario: Expense list cannot be loaded
    Given a member opens "Expenses" without a connection
    When the list cannot be loaded
    Then the member should see a plain message with a way to try again
    And the member should not be told that there are no expenses

  Scenario: Person who is not a member tries to see or change expenses
    Given a person has not joined the trip, or has been removed from it
    When they try to list, open, edit or delete its expenses
    Then they should be refused and shown no expense
    And nothing in the trip should change

  Scenario: Expenses recorded before this change read the same
    Given a shared trip in "USD" had expenses, splits, settlements and balances before this change
    When a member opens its list, an expense and the balances
    Then every amount, payer, share and balance should be as before
    And an expense nobody has edited should show no editor

  Scenario: Yen balances with fractions read the same as before
    Given before this change a shared trip in "JPY" split "JPY 1000" as "JPY 333.33", "JPY 333.33" and "JPY 333.34"
    When a member opens that expense and the balances after this change
    Then every share and balance should be the same as before, fractions included
    And changing only the category of that expense should leave the balances the same
```

## Assumptions

1. Any member, the creator included, may edit or delete any expense of the trip, whoever recorded or paid it. [human: intent §2.4]
2. The list shows newest dates first, and the newest entry first within a day. [human: intent §2.4]
3. The list shows every expense on one page, with no paging, search or filter, because a trip has at most a few hundred. [auto]
4. A single "Edit expense" action changes the amount, currency, category, date, payment method, location, description, payer and split. It replaces "Edit split". [auto]
5. Editing follows the same field rules as recording, including the amount limit and the warning for a date outside the trip. [auto]
6. An expense keeps its category when the editor's device does not offer it, unless the editor picks another. [auto]
7. Details show who last edited an expense, by their current name, or the stored name once they have left. No change log is kept. [auto]
8. A deleted expense is kept and hidden with who deleted it. No screen shows or restores it, and its old address says the expense was not found. [auto]
9. An edit is refused when the expense changed since it was opened. Sending the same edit again counts as saved. [auto]
10. A delete removes the expense even if someone edited it after it was opened, because the person confirmed removing that expense. [auto]
11. Editing or deleting an expense after a settlement is allowed without a warning. The balances are recalculated and may show money owed back. Every balance line keeps both names, even when no expense is left. [auto]
12. A payer who has left stays the payer through any edit, including a new amount, currency or split, unless the editor picks someone else. Only people still on the trip can be picked. [auto]
13. A share belonging to someone who has left is never changed or removed (hard constraint of `docs/requirements/safety-batch-intent.md` §5, still in force). On such an expense a member cannot edit or remove that share, lower the amount below the total of such shares (the other shares would have to be negative), or change the currency (the same number would become a different debt). Everything else stays editable. Deleting the whole expense stays allowed, as intent §2.4 says. [auto: orchestrator]
14. Records made from now on in JPY, KRW and VND are calculated in whole units, including amounts converted from another currency, with leftover units spread one each. Stored amounts are not rewritten and read as stored. [auto: orchestrator]
15. An existing record that holds a fraction, in its amount, a share or its converted value, keeps the calculation it has today, so existing balances read exactly the same (intent §2.5, §5). It moves to whole units only when someone changes its amount, currency or split. A balance that includes such a record can show fractions, and a payment can still match it exactly. [auto: orchestrator]
16. A new or changed amount or share in JPY, KRW or VND must be a whole number. An older fractional one stays until someone changes the money on that expense. Where the fixed share of someone who has left holds a fraction, the other shares may hold the fraction needed to add up to the amount, and the expense keeps today's calculation. [auto]
17. A deleted expense still counts as an expense for fixing the trip currency, so a past settlement is never shown under a new currency. [auto]

## Out of Scope

- Restoring a deleted expense, or a history of earlier values.
- Several payers on one expense, which is the `record-several-payers` slice.
- Settlement history and undo, which is the `undo-a-settlement` slice.
- Custom categories, a dashboard or export for shared trips (intent §3).
- Editing or deleting expenses of a solo trip.
- Percentage splits, receipts and notifications (intent §3).

## Deferred

- Search, filter and totals on the expense list — deferred until a trip's list is too long to read.
