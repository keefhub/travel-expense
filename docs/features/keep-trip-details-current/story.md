# Keep Shared Trip Details And Rates Current

```gherkin
Feature: Shared trip details and exchange rates
  As a member of a shared trip
  I want the trip's dates, budget and exchange rates to be right for everyone
  So that the group can trust the totals

  Scenario: Creator changes the dates and budget and a member sees them
    Given "Mei" created a shared trip to Japan from "2027-03-01" to "2027-03-05"
    And "Sam" has joined the trip
    When Mei changes the end date to "2027-03-08" and the budget to "JPY 200000" and saves
    Then Mei should see the trip running for 8 days with a budget of JPY 200000
    And when Sam opens the trip, Sam should see the same dates, number of days and budget

  Scenario: A member's exchange rate completes the balances
    Given a shared trip in JPY has a shared expense of "USD 30.00"
    And the balances are incomplete because there is no rate for USD
    When the member "Sam" saves a rate of "150" for 1 USD in JPY
    Then every member should see complete balances in JPY
    And every member should see that Sam set the USD rate

  Scenario: A member opens exchange rates before any other currency is used
    Given every expense on a shared trip is in the trip currency and no rate has been saved
    When a member opens the trip's exchange rates
    Then the member should see "No other currencies recorded yet."

  Scenario Outline: An invalid value is refused
    Given <who> is editing <screen> on a shared trip
    When <who> enters <value> and saves
    Then <who> should see a validation message and what they typed
    And members should see the trip unchanged

    Examples:
      | who         | screen             | value                              |
      | the creator | the trip details   | an end date before the start date  |
      | the creator | the trip details   | a budget of "0"                    |
      | a member    | the exchange rates | a rate of "0"                      |
      | a member    | the exchange rates | a rate that is not a number        |

  Scenario: Creator changes to a country with another currency before any expense exists
    Given a shared trip to Japan has no expenses, a budget of "JPY 200000" and a saved rate for USD
    When the creator changes the destination to Singapore and confirms the change of currency
    Then every member should see the trip currency as SGD
    And the old rate should be gone
    And the old budget should not appear as an SGD amount

  Scenario: The trip currency is fixed once an expense exists
    Given the creator has the trip details of a shared trip in JPY open
    And a member adds the first expense of the trip
    When the creator changes the destination to Singapore and saves
    Then the creator should be told that the trip currency cannot change once an expense exists
    And the trip should keep its destination, currency, budget and rates

  Scenario: A rate entered for a currency the trip no longer uses is not saved
    Given a member has the exchange rates of a shared trip in JPY open
    And the creator has since changed the trip currency to SGD
    When the member saves a rate for USD
    Then the member should be told the trip currency has changed and the rate was not saved
    And no member should see that number as a rate in SGD

  Scenario: Changing a rate after a settlement shows a warning
    Given a shared trip has a settlement and a rate of "150" for 1 USD in JPY
    When a member changes the USD rate to "140" and saves
    Then the member should be warned that the balances will be recalculated although a payment has been settled
    And the rate should stay "150" unless the member confirms the change

  Scenario: Details and rates saved before this change read the same
    Given a shared trip had dates, a budget and a USD rate saved before this change
    When a member opens the trip
    Then the member should see the same dates, budget, rate and balances as before
    And no name should be shown for who set them

  Scenario: A save that fails keeps the input and saving again records it once
    Given a member has typed a rate for USD on a shared trip
    And the trip cannot be reached
    When the member saves
    Then the member should see a plain message that the rate could not be saved, with the typed value still there
    And saving again once the trip can be reached should leave exactly one USD rate

  Scenario: A member cannot change the trip details
    Given "Sam" is a member of a shared trip and did not create it
    When Sam opens the trip
    Then Sam should see the destination, dates and budget with no way to change them
    And an attempt by Sam to change them anyway should be refused and the trip should stay as it was

  Scenario: Someone who is not a member can neither read nor change the trip
    Given a person has left or been removed from a shared trip
    When that person tries to open its details or rates, or to save a change to them
    Then they should not be shown any of the trip's details or rates
    And nothing on the trip should change
```

## Assumptions

1. Only the creator edits the destination, dates and budget, and the trip currency is fixed once an expense exists. [human: intent §2.4]
2. Any member, the creator included, may set or change a rate, and the app records who did it. [human: intent §2.4]
3. The shared trip page shows the server's destination, dates, number of days, budget and trip currency to every member. An older creator edits them there, and the device's local copy and private records stay as they are. [auto]
4. A destination change that changes the currency before any expense exists asks for confirmation, clears the shared rates and asks for the budget again. [auto]
5. An expense that has been recorded on the shared trip fixes the currency. Private records left on the creator's device do not. [auto]
6. After the first expense, the creator can still change the destination to a country with the same currency, and can still change the dates and budget. [auto]
7. Dates, budget and rates follow the same validation rules as trip setup and solo exchange rates, and a blank budget removes it. [auto]
8. The exchange rates list holds each currency used by a shared expense, other than the trip currency, and each currency with a saved rate. A trip has one rate per currency. [auto]
9. The app shows who last set each rate and who last edited the trip details, under the member's current name, with no change log. A person who has left keeps the name they had. [auto]
10. The rate warning appears when the trip has a settlement and the save would change or add a rate. Saving the value already stored changes nothing and shows no warning. [auto]
11. When two people save the same rate or details, the last save wins and the app shows who saved last. [auto]
12. Members see another person's change the next time the screen loads. Nothing updates live. [auto]
13. Unsaved input on these screens is lost on refresh or navigation, with no warning. [auto]
14. The screens work on a phone without sideways scrolling, and every field, message and warning is reachable by keyboard and announced to a screen reader. [auto]
15. This story needs the member names from `show-members-by-name`, including the creator's, to say who set a rate. [auto]
16. The story has more scenarios than the usual seven because the decomposition keeps trip details and rates in one slice. [auto]

## Out of Scope

- A dashboard, total spend or remaining budget for a shared trip (intent §3)
- Live exchange-rate lookup (intent §3)
- Changes to solo trip settings and solo exchange rates (intent §3)
- Deleting a shared trip or transferring its ownership (intent §3)
- Removing a saved rate
- The list, edit and delete of expenses, which belong to `correct-shared-expenses`

## Deferred

- A history of earlier rates and trip details — the last editor is enough for a small group
- Live updates on an open screen — reloading shows the current values
