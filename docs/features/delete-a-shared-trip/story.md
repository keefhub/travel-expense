# Delete A Trip After A Warning

```gherkin
Feature: Delete a trip after a warning
  As the owner of a trip
  I want to delete it after being told what is still unsettled
  So that it is gone for everyone and no debt disappears without my knowing

  Scenario: The owner deletes a trip that was handed to them, and every member is told
    Given "Ben" started a trip with "Chen" as a member and handed it to "Ana"
    And everyone on the trip is settled up
    When "Ana" chooses "Delete trip" and confirms after reading that deleting is permanent and for everyone
    Then "Ana" should land on the home screen and the trip should be gone from her device
    And when "Ben" or "Chen" next opens the trip they should see "This trip is no longer available."
    And the trip should be gone from their devices, and their other trips should stay

  Scenario: The warning names the balances that are still unsettled
    Given a trip in "SGD" on which "Ben" owes "Ana" SGD 30.00 and "Chen" owes "Ana" SGD 12.50
    When the owner chooses "Delete trip"
    Then the warning should show "Ben owes Ana SGD 30.00" and "Chen owes Ana SGD 12.50"
    And the owner should still be able to confirm or cancel

  Scenario: The warning still names who owes what when a rate is missing
    Given a trip in "SGD" with no rate for "JPY"
    And from its expenses in "SGD" "Ben" owes "Ana" SGD 30.00
    And from its expenses in "JPY" "Chen" owes "Ana" JPY 1500
    When the owner chooses "Delete trip"
    Then the warning should show "Balances are incomplete. Missing a rate for JPY."
    And it should show "Ben owes Ana SGD 30.00" and "Chen owes Ana JPY 1500"
    And the yen debt should not be shown as an "SGD" amount
    And the owner should still be able to confirm or cancel

  Scenario: The owner cancels at the warning
    Given the owner has opened the delete warning
    When the owner chooses "Cancel"
    Then the trip, its expenses and everyone's access should be as before

  Scenario Outline: Someone who is not the owner cannot delete the trip
    Given <person>
    When they try to delete the trip
    Then <what they see>
    And the trip and its expenses should still be there for its members

    Examples:
      | person                                                          | what they see                                                        |
      | a member who is not the owner                                   | no "Delete trip" action should be offered                            |
      | a former owner who opened the warning before handing over       | the delete should be refused and their access to the trip should stay |
      | a person who is not a member of the trip                        | the delete should be refused and nothing about the trip shown        |

  Scenario: The server cannot be reached when the owner deletes
    Given the owner has opened the delete warning and has lost their connection
    When the owner confirms
    Then the owner should be told the server could not be reached, with a way to try again
    And the trip should stay on the owner's device

  Scenario: The owner confirms again after the reply to the first delete was lost
    Given the trip was deleted but the owner's device received no reply
    When the owner confirms the delete again
    Then the owner should see that the trip is no longer available, with no other error
    And the trip should be gone from the owner's device, and their other trips should stay
```

## Assumptions

1. The `hand-over-a-trip` slice is built first and settles who the owner is. It has no spec yet, so this story assumes a trip has one owner, who may be its founder or a member it was handed to. [auto]
2. Only the trip's owner deletes it. A founder who handed it over cannot. [human: intent §2.4]
3. Deleting is permanent. It removes the trip with its expenses, splits, settlements, rates, members and join link for everyone. [human: intent §2.4]
4. "Delete trip" is on the trip's own page and only the owner sees it. [auto]
5. One warning with "Delete trip" and "Cancel" is the whole confirmation. The owner types nothing. [auto]
6. Unsettled balances never block the delete. The warning names them, and when every needed rate is there they match the balances screen, in the trip currency. [human: intent §2.4]
7. With a missing rate the warning shows the balances screen's "Balances are incomplete" sentence and still names every person with an unsettled balance. Expenses in the trip currency or in a currency with a rate are totalled in the trip currency, with recorded settlements taken off. Each currency without a rate is totalled by itself, in that currency. Nothing is offset between these totals, so two people may appear in more than one line. The balances screen itself does not change. [auto]
8. The delete can be confirmed only once the balances have been read for the warning. If they cannot be read, the owner sees why and can retry. [auto]
9. The warning shows the balances as they were when it opened. A change made by someone else after that does not stop the delete. [auto]
10. A member is told the next time their device reaches the trip, by opening it or saving to it. Nothing is saved, and a join link to a deleted trip is no longer valid. [auto]
11. A device forgets the trip only when the server confirms it is gone. No reply and a server error keep the access. [human: intent §5]
12. Sending the delete twice deletes once. A second tap while the first is being sent does nothing. [human: intent §5]
13. Empty state: a trip with no expenses, or with everyone settled up, gets the warning with no balance list. [auto]
14. Boundaries: the warning lists every unsettled balance, since a trip has a handful of people. On a phone the list scrolls and both buttons stay reachable. It follows the dialog the app already uses for keyboard and screen reader use. [auto]
15. Invalid input: N/A, the owner types nothing. [auto]
16. Time: N/A, deleting depends on no date. [auto]

## Out of Scope

- Recovering a deleted trip (intent §3).
- Notifying members by message (intent §3).
- Deleting while offline (intent §3).
- A way for a member who is not the owner to ask for, approve or veto a delete.
- Old solo trips on the device. The `retire-solo-mode` slice handles them.

## Deferred

- Offering the CSV download inside the warning. The download arrives with `see-trip-dashboard-and-csv`, and the intent does not ask for it here.
