# Payments And Splits Recorded Once And Complete

```gherkin
Feature: Payments and splits recorded once and complete
  As a member of a shared trip
  I want each payment and split change to be recorded once and keep everyone's share
  So that my friends and I pay each other the right amounts

  Scenario: A member edits a split that includes a person who has left
    Given an expense of SGD 30.00 is split as SGD 10.00 each between Ana, Ben and Chen
    And Chen has left the trip
    When Ana changes the split to divide the rest evenly and chooses "Save split"
    Then Chen's share should still be SGD 10.00
    And Ana's and Ben's shares should be SGD 10.00 each
    And what Chen owes on the balances view should not change

  Scenario: Two payments for the same balance are sent at the same moment
    Given Ben owes Ana SGD 20.00
    When Ana and Ben each settle SGD 20.00 of that balance at the same moment
    Then one payment of SGD 20.00 should be recorded
    And both should see "Everyone is settled up." and not a debt from Ana to Ben
    And the person whose payment was not recorded should be told the balance had already changed

  Scenario Outline: A payment is sent again after its reply was lost
    Given Ben owes Ana SGD 20.00
    And Ben settled SGD <paid> but the reply was lost and he saw an error
    When Ben settles SGD <paid> of the same balance again
    Then SGD <paid> should be recorded once
    And the balance Ben owes Ana should be SGD <left>

    Examples:
      | paid  | left  |
      | 20.00 | 0.00  |
      | 5.00  | 15.00 |

  Scenario: Two equal part payments made one after the other are both recorded
    Given Ben owes Ana SGD 20.00
    And Ben has settled SGD 5.00 and sees that SGD 15.00 is left
    When Ben settles another SGD 5.00
    Then the balance Ben owes Ana should be SGD 10.00

  Scenario: Two members change the same split at the same moment
    Given an expense of SGD 30.00 is split between Ana, Ben and Chen
    When Ana and Ben each save a different split of it at the same moment
    Then the expense should show one of the two splits, complete
    And its shares should add up to SGD 30.00

  Scenario: A person leaves while their share is being edited
    Given Ana is editing the split of an expense that includes Chen
    And Chen is removed from the trip before Ana saves
    When Ana chooses "Save split" with a different share for Chen
    Then nothing should be saved
    And Ana should be told the members have changed and asked to check the split
    And Chen's share should be shown unchanged

  Scenario: A person removed from the trip tries to record money
    Given Chen has a balance or an expense open on the trip
    And Chen has since been removed from the trip
    When Chen tries to settle the balance or save a split
    Then nothing should be recorded
    And Chen should see that he is no longer a member of the trip
```

## Assumptions

1. A payment or a split change is recorded once, however many times it is sent. [human: intent §2.4]
2. A payment counts as sent again when the same person settles the same amount of the same balance after an error, without leaving or reloading the balances screen. [auto]
3. After a reload, the balances screen shows what is already recorded, so a payment made from it is a new one. [auto]
4. A different amount entered after an error is a new payment, still limited to what is outstanding. [auto]
5. Two payments are never treated as one only because their amounts and times match, so two part payments that both fit within the balance are both recorded. [human: intent §4]
6. No payment is recorded for more than the balance outstanding when it arrives, including payments that arrive at the same moment. [human: intent §5]
7. A payment that no longer fits the balance records nothing, shows "This balance has changed. Nothing was recorded." and reloads the balances, instead of saying the server could not be reached. [auto]
8. Two quick taps on "Settle" or "Save split" record one payment or one change. [auto]
9. When two split changes to one expense arrive together, the later one replaces the earlier one as a whole, payer included, and neither person is warned. [auto]
10. A person who has left or been removed keeps their share at its stored amount. The split editor shows it with their name, and it cannot be changed or unticked. [human: intent §5]
11. What a departed person owes stays the same to the cent after a split edit, including on an expense in another currency. [human: intent §6]
12. An even or exact split divides only what is left after departed shares among current members, and exact amounts that do not add up to that remainder are refused. [auto]
13. When departed shares cover the whole amount, the payer can still be changed and saved with no current member in the split. [auto]
14. A departed payer is handled as today: a current member must be chosen as payer before "Save split" works, which changes who is owed and leaves departed shares as they were. [auto]
15. A person who left and joined again is a new member, so their earlier share stays fixed under the old membership. [auto]
16. Membership for a payment or a split change is judged by the rule from "Members keep their place in a trip", so a new share link removes nobody, and a person who is not a member changes nothing. [auto]
17. Payments and splits recorded before this change still count, and members who joined before it can still settle and edit. [human: intent §5]
18. Payments or splits that were already doubled or had lost a departed share are not repaired. [auto]
19. Empty and zero state needs no new screen: a cleared balance shows "Everyone is settled up." as it does today. [auto]
20. Invalid input needs no new rule: zero, negative, non-numeric and too-large settle amounts are refused as today. [auto]
21. Offline and time behaviour are unchanged: settling and saving a split need a connection, and a failed attempt keeps the balance or split as it was. [auto]
22. Presentation and scale: N/A beyond the fixed departed share and the two messages, because no screen or list is added. [auto]

## Out of Scope

- Settlement history or undo.
- Any change to who may settle a balance.
- Editing or deleting an expense other than its payer and split.
- Recording a new expense only once when it is sent again after a lost reply. The intent's rule covers payments and split changes.
- The solo expense form's double tap, which belongs to "Expense entry that records what was meant".
- Changing or moving a departed person's share to someone else.

## Deferred

- Warning a person that someone else changed the same split at the same moment. The expense stays complete either way, and the warning can wait until shared expense editing is built.
