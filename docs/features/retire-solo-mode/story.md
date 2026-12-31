# One Kind Of Trip, Old Solo Data Handled Safely

```gherkin
Feature: One kind of trip, old solo data handled safely
  As a traveller
  I want to be offered only shared trips, and to download my old solo trip before choosing to erase it
  So that the app behaves one way and I lose none of my records

  Scenario: Returning traveller downloads an old solo trip
    Given the device holds an old solo trip with expenses of "JPY 1200" and "SGD 12.50"
    When the traveller opens the app and chooses "Download CSV" for the old trip
    Then a CSV file should download with both expenses, each under its own currency
    And the old trip should still be on the device
    And the traveller should not be offered any way to add to or change the old trip

  Scenario: New visitor is offered only a shared trip
    Given the device holds no trip
    When the visitor opens the app
    Then the visitor should see the setup form for a new shared trip
    And nothing about solo mode or an old trip should be shown

  Scenario: Traveller erases the old trip after confirming
    Given the device holds an old solo trip
    And the traveller has chosen "Erase old trip" and been warned that it cannot be recovered
    When the traveller confirms
    Then the old trip, its expenses, categories and exchange rates should be gone from the device
    And the old trip should not be offered again after a refresh

  Scenario: Old trip is kept when the traveller does not confirm
    Given the device holds an old solo trip
    When the traveller chooses "Erase old trip" and then cancels, leaves or refreshes instead of confirming
    Then the old trip should still be offered for download with every expense

  Scenario: Erasing the old trip keeps the traveller's shared trips
    Given the device holds an old solo trip, a trip the traveller created through its old share link, and a joined trip
    When the traveller erases the old trip and confirms
    Then both shared trips should still be listed and open
    And the traveller should still be able to manage the trip they created

  Scenario: Old records that cannot be read are not erased
    Given the device holds old solo expenses that are damaged and cannot be read
    When the traveller opens the app
    Then the traveller should be told the old trip cannot be read
    And the app should not offer to erase it
    And the traveller should still be able to use shared trips

  Scenario Outline: Traveller follows a saved address of a solo screen
    Given the device holds an old solo trip and a shared trip
    When the traveller opens the saved address of the old "<screen>" screen
    Then the traveller should be taken to the app's home
    And the old trip should still be offered for download

    Examples:
      | screen          |
      | add expense     |
      | expense details |
      | categories      |
      | edit trip       |
```

## Assumptions

1. Solo mode's screens go: its dashboard, expense forms and details, categories screen and navigation item, trip edit, exchange rate card, "Invite friends" for a solo trip and its entry in the trip switcher. The setup form for a new shared trip stays. [human: intent §4]
2. The old trip is offered when the app is opened at its home and on Settings, for as long as it is on the device. [auto]
3. The offer never blocks anything. Beside it the traveller can set up a new trip, open a shared trip or join one, and none of these touches the old data. [auto]
4. Downloading is not required before erasing. The confirmation is a separate step that says the old trip cannot be recovered. [human: intent §2.4]
5. The CSV has the same columns as today's solo export and holds expenses only. The confirmation says the budget, exchange rates and categories are erased and are not in the file. [auto]
6. The CSV shows text that looks like a spreadsheet formula as plain text, and shows yen, won and dong amounts in whole units. [human: intent §8]
7. An old trip with no expenses says there are none to download and can still be erased after confirmation. [auto]
8. "Erase old trip" replaces "Reset app data" and "Export expenses" on Settings. The theme choice stays there. [auto]
9. Erasing removes only old solo data. Saved accesses to shared trips stay, whether or not the server can be reached. [human: intent §5]
10. A trip shared earlier through its old link keeps that access and appears in the trip list as a shared trip. The device's solo records for it are offered and erased like any other old trip. [auto]
11. If any part of the old data cannot be read, the app keeps all of it and offers no erase. [auto]
12. If erasing fails, the app says so in a plain sentence, keeps offering the old trip and lets the traveller try again. [auto]
13. Confirming twice, or confirming in a second tab after the first has erased, ends the same way with the old trip gone. [auto]
14. A browser that blocks storage shows what a new visitor sees, and nothing is erased. [auto]
15. Invalid input is N/A, because the offer takes no typed input. Boundaries are N/A beyond assumptions 6 and 7, because nothing new is entered or calculated. [auto]
16. Offline and time are N/A. Offline use is a non-goal, so no trip works without a connection once solo mode is gone, and nothing here computes a date. [human: intent §3]
17. The offer and the confirmation follow the design system on phone and desktop and work by keyboard and screen reader. [auto]
18. Multi-actor and permissions are N/A beyond assumptions 9 and 13, because old solo data belongs to one device and is sent nowhere. [auto]
19. Tests that assert solo behaviour are removed or replaced. Other tests stay as they are. [human: intent §5]

## Out of Scope

- Moving an old solo trip into a shared trip, automatically or by hand
- Viewing or editing an old solo trip's expenses in the app
- Importing a downloaded CSV
- Offline use
- Recovering an erased old trip
- Copying a device's custom category list into shared trips

## Deferred

None.
