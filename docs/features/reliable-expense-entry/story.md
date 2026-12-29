# Expense Entry That Records What Was Meant

```gherkin
Feature: Expense entry that records what was meant
  As a traveller recording an expense on my phone
  I want the form to start on today's date, refuse an absurd amount and save only once
  So that the trip's record matches what I actually spent

  Scenario Outline: A new expense starts with today's date where the traveller is
    Given the traveller is on a <kind> trip
    And the local time in <place> is <time> on 15 March 2027
    When the traveller opens "Record an expense"
    Then the "Date" field should show 15 March 2027

    Examples:
      | kind   | place     | time  |
      | solo   | Singapore | 07:00 |
      | shared | Singapore | 07:00 |
      | solo   | New York  | 21:00 |
      | shared | New York  | 21:00 |

  Scenario Outline: An amount above the limit is refused
    Given the traveller has filled in a new expense on a <kind> trip with the amount "<amount>"
    When the traveller taps "Save expense"
    Then the traveller should see "Enter an amount of 999,999,999 or less."
    And no expense should be recorded
    And everything the traveller typed should still be in the form

    Examples:
      | kind   | amount       |
      | solo   | 1000000000   |
      | solo   | 999999999.01 |
      | shared | 1000000000   |
      | shared | 999999999.01 |

  Scenario Outline: An amount exactly at the limit is accepted
    Given the traveller has filled in a new expense on a <kind> trip with the amount "999999999" in "VND"
    When the traveller taps "Save expense"
    Then the expense should be recorded as VND 999,999,999

    Examples:
      | kind   |
      | solo   |
      | shared |

  Scenario: The shared trip refuses an amount above the limit that did not come through the form
    Given a member of a shared trip
    When an expense of USD 1,000,000,000 is sent to the trip without using the form
    Then it should be refused with "Enter an amount of 999,999,999 or less."
    And the other members should see no new expense

  Scenario Outline: Tapping "Save expense" twice records one expense
    Given the traveller has filled in a new expense on a <kind> trip
    When the traveller taps "Save expense" twice in quick succession
    Then the trip should show that expense exactly once

    Examples:
      | kind   |
      | solo   |
      | shared |

  Scenario: Traveller saves again after the device could not store the expense
    Given the traveller tapped "Save expense" on a solo trip and was told it could not be saved
    And the device can store data again
    When the traveller taps "Save expense" again
    Then the trip should show that expense exactly once

  Scenario: An expense already saved above the limit is still there
    Given the traveller's device holds a solo expense of USD 2,000,000,000 recorded before the limit existed
    When the traveller opens the app
    Then that expense should still be listed with its amount unchanged
```

## Assumptions

1. A new expense on a solo or shared trip starts with the calendar date on the traveller's device. [human: intent §2.4]
2. Expense amounts have an upper limit, and the device and the server apply the same one. [human: intent §2.4]
3. The limit is 999,999,999 in every currency, and that exact amount is accepted. [auto]
4. The refusal reads "Enter an amount of 999,999,999 or less." on both forms and from the server. [auto]
5. The date is set when the form opens. A form left open past midnight keeps the date it shows. [auto]
6. The traveller can still change the date, and the existing warning for a date outside the trip stays as it is. [auto]
7. Opening the form and changing nothing raises no unsaved-expense warning. [auto]
8. A second tap is ignored only for the save in progress. Two identical expenses entered one after the other are both recorded. [auto]
9. Expenses already stored above the limit are left as they are, on the device and on shared trips. [auto]
10. Empty and zero state: a blank amount is still refused with "Enter an amount.", and zero with "Enter an amount greater than 0.". A trip with no expenses yet needs nothing new. [auto]
11. Presentation and scale: the limit message appears under the "Amount" field and is announced to screen readers, like the other amount messages. This adds no new layout, list or motion. [auto]

## Out of Scope

- A merged dashboard for solo and shared expenses
- Uploading a solo trip's earlier expenses when it is shared
- A screen for a shared trip's exchange rates
- Editing or deleting an expense, other than its existing payer and split editing
- Settlement history or undo, or a change to who may settle
- Sending the creator's later trip edits to a shared trip, or locking a shared trip's currency
- Changing how amounts are stored, or restructuring the API routes and screens beyond what this fix needs
- Letting people who joined first create their own trip, or changing which trip the navigation acts on
- Accounts or sign-in
- An upper limit on the budget, exchange rates or payments
- Recognising an expense that is sent again after its reply was lost. The intent asks for that on payments and split changes only.

## Deferred

None.
