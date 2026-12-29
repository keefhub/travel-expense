# A New Currency Never Reuses Old Money

```gherkin
Feature: A new currency never reuses old money
  As a traveller on a solo trip
  I want to be asked before a new country changes my trip's currency
  So that an old budget or exchange rate is never read as the new currency

  Scenario: Traveller confirms a country with another currency
    Given the trip is to "United States" with a budget of USD 2000.00
    And an expense of USD 50.00 and an expense of JPY 3000.00 are recorded
    And the exchange rate "1 JPY = 0.0067 USD" is saved
    When the traveller changes the destination country to "Japan", saves and confirms the currency change
    Then the trip currency should be JPY
    And no budget should be shown
    And the total spending should be JPY 3000.00, marked incomplete for a missing USD rate
    And the expenses should still read USD 50.00 and JPY 3000.00
    And the exchange rate for USD should be empty

  Scenario: Traveller is asked for the budget again in the new currency
    Given the trip is to "United States" with a budget of USD 2000.00
    When the traveller chooses "Japan" as the destination country
    Then the budget field should be empty and should ask for the budget in JPY
    And a budget of 300000 entered, saved and confirmed should show as JPY 300000.00

  Scenario: Traveller cancels the currency change
    Given the trip is to "United States" with a budget of USD 2000.00 and a saved JPY exchange rate
    And the traveller has chosen "Japan" and chosen to save
    When the traveller cancels the confirmation
    Then the saved trip should still be to "United States" with a budget of USD 2000.00
    And the JPY exchange rate should still be saved
    And these should be unchanged after a reload

  Scenario: Traveller changes to a country with the same currency
    Given the trip is to "France" with a budget of EUR 1500.00 and a saved USD exchange rate
    When the traveller changes the destination country to "Germany" and saves
    Then the traveller should not be asked to confirm
    And the budget should still be EUR 1500.00
    And the USD exchange rate should still be saved

  Scenario: The device cannot save a confirmed currency change
    Given the trip is to "United States" with a budget of USD 2000.00
    And the device refuses to save anything
    When the traveller changes the destination country to "Japan", saves and confirms the currency change
    Then the traveller should be told the data could not be saved
    And the trip should still be to "United States" with a budget of USD 2000.00
    And no amount should be shown in JPY that was entered in USD

  Scenario: A rate typed before the currency changed elsewhere is not saved
    Given the exchange rate screen is open asking for "1 EUR = ? USD"
    And the trip's country has since been changed to "Japan" in another tab
    When the traveller saves the rate 1.10 on the first screen
    Then the rate should not be saved
    And the traveller should be told the trip's currency has changed
```

## Assumptions

1. The confirmation appears only when the chosen country's currency differs from the saved trip's currency. It appears even if there is no budget, rate or expense to lose, so there is one behaviour. [auto]
2. The confirmation names the old and new currency and says that exchange rates will be cleared, that the old budget will not carry over, and that recorded expenses keep their own currency. [human: intent §2.4]
3. Confirming clears every saved exchange rate, including one entered for the new currency, because each was entered against the old trip currency. [human: intent §2.4]
4. Choosing a country with another currency empties the budget field at once. Choosing the saved currency again before saving puts the saved budget back. [auto]
5. The budget stays optional, so an empty field saves a trip with no budget. A zero, negative or non-numeric budget is refused as it is today, before any confirmation appears. [auto]
6. Cancelling, reloading or leaving while the confirmation is open saves nothing. After cancelling, the form keeps what the traveller chose. [auto]
7. The comparison is made with the trip as saved at the moment of saving, so a trip settings screen left open in another tab also asks first. [auto]
8. If saving fails part way, rates may be lost but an old rate or budget is never left beside the new currency. [auto]
9. Changing back to the earlier currency is another currency change. It asks again and brings back no rate or budget. [auto]
10. A creator who has shared the trip gets the same confirmation for the copy on their own device. Nothing about the shared trip changes for friends. [auto]
11. Trips, expenses and rates already saved on the device load as before, and nothing is cleared until a traveller confirms a change. [human: intent §5]
12. Duplicates and collisions: tapping confirm twice makes the change once. A country already saved from another tab with the same currency needs no second confirmation. [auto]
13. Offline and time: N/A — the change is saved on the device, so it works the same without a connection, no date is involved, and the confirmation waits until the traveller answers it. [auto]
14. Presentation and scale: the confirmation looks and behaves like the app's other confirmations, is readable and usable on a narrow phone screen, with a keyboard and with a screen reader, and reads the same however many expenses are recorded. [auto]

## Out of Scope

- Converting the old budget or old rates into the new currency
- Changing the currency or amount of a recorded expense
- Sending the creator's later trip edits to a shared trip, or locking a shared trip's currency (intent §3)
- A screen for a shared trip's exchange rates (intent §3)
- Undoing a confirmed currency change
- Repairing a budget or rate already relabelled by an earlier country change, which the app cannot detect

## Deferred

None.
