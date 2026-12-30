# Settlement History And Undo

```gherkin
Feature: Settlement history and undo
  As a person in a payment
  I want to undo a settlement made by mistake
  So that the balance is right again

  Scenario: One of the two people involved undoes a settlement
    Given Ben owed Ana SGD 50.00 on a shared trip
    And the settlements "SGD 20.00" and then "SGD 5.00" from Ben to Ana are in the settlement history
    When Ben chooses "Undo" on the SGD 20.00 settlement and confirms
    Then the balances should show Ben owes Ana SGD 45.00
    And the history should show the SGD 20.00 settlement as undone by Ben
    And the history should still show the SGD 5.00 settlement as paid
    And Ana should see the same balance and history after reloading

  Scenario Outline: The two people involved and the trip creator can settle and undo
    Given Ben owes Ana SGD 30.00 on a trip created by Cara
    When <person> marks the SGD 30.00 as settled and later undoes that settlement
    Then the balances should show Ben owes Ana SGD 30.00
    And the history should show the settlement as recorded by <person> and undone by <person>

    Examples:
      | person |
      | Ben    |
      | Ana    |
      | Cara   |

  Scenario: A third member cannot settle or undo a settlement between two others
    Given Dev is a member of the trip but neither Ben, Ana nor the trip creator
    And Ben still owes Ana money after an earlier settlement between them
    When Dev opens the balances
    Then Dev should see the balance and the settlement history
    And Dev should not be offered "Settle" or "Undo" for Ben and Ana
    And an attempt by Dev to settle or undo anyway should be refused with "Only the two people involved or the trip creator can do this."
    And the balance and history should be unchanged

  Scenario: A person who is not a member can neither see nor undo settlements
    Given someone has been removed from the trip
    When they try to open the settlement history or undo a settlement
    Then they should see no settlements
    And the trip's balances and history should be unchanged

  Scenario: An undo sent twice is applied once
    Given Ben and Ana both have the same settlement on screen as paid
    And Ben has undone it
    When Ana chooses "Undo" on it and confirms
    Then the history should show it once, as undone by Ben
    And the amount should be back in the balance only once

  Scenario: Undo cannot reach the server
    Given Ben has confirmed undoing a settlement
    When the app cannot reach the server
    Then Ben should see a plain message that the undo could not be confirmed
    And after reconnecting and undoing again, the settlement should be undone once

  Scenario: Settlements recorded before this change read the same
    Given a shared trip had settlements before settlement history existed
    When a member opens the balances
    Then each balance should be what it was before
    And each earlier settlement should appear in the history with its people, amount and date
    And the two people involved or the trip creator should be able to undo it

  Scenario: A settlement is never shown under another currency
    Given a trip in SGD has a settlement of SGD 20.00 and all its expenses have been deleted
    When the trip creator edits the destination
    Then a destination that would change the trip currency should be refused
    And the history should still show "SGD 20.00"
```

## Assumptions

1. Only the two people in a balance or the trip creator may settle it or undo its settlements. [human: intent §2.4]
2. An undone settlement stays in the history and no longer counts in the balances. [human: intent §2.4]
3. The settlement history is a section of the Balances screen, newest first. An empty history says "No settlements yet." [auto]
4. Every member can read the whole history, including payments between other people. [auto]
5. Each entry shows who paid whom, the amount in the trip currency, the date, who recorded it and, once undone, who undid it and when. [auto]
6. A settlement recorded before this change shows no "recorded by" name, because none was stored. [auto]
7. Undo asks for confirmation and names the people and the amount. [auto]
8. An undo removes the whole settlement. To correct an amount, the person undoes it and settles again. [auto]
9. Any settlement can be undone at any time, even if expenses or rates changed afterwards. The balances are then recalculated from the current expenses, rates and remaining settlements, so who owes whom may differ from what it was when the payment was made. [auto]
10. A repeat of the original payment request that arrives after the undo does not record the payment again. [human: intent §5]
11. The other person or the trip creator can undo a settlement with someone who has left. That person keeps the name they had, and their balance returns. [auto]
12. Names in the history follow the trip's name rule: a current member's new name shows, and a creator who has not set one shows as "Trip creator". [auto]
13. A trip that has a settlement keeps its currency, even if every expense is later deleted, because an expense has existed. [auto]
14. In JPY, KRW and VND trips the history shows amounts without cents. An earlier settlement stored with a fraction keeps it, so the history does not show a different amount from the one that counts. [auto]
15. Settling and undoing need a connection. A failed attempt is not queued for later. [auto]
16. On a phone, long names wrap and the history scrolls with the page. An undone entry is marked in words, not by colour alone. [auto]

## Out of Scope

- Redoing an undone settlement. The person settles the balance again.
- Editing a settlement's amount, date or people.
- Deleting an entry from the history.
- Settlements on solo trips, which have no balances.
- Real payments and notifications (intent §3).

## Deferred

- Paging or filtering the history — a handful of friends will not make it long.
