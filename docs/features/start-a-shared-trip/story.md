# Create A Trip As A Shared Trip

```gherkin
Feature: Create a trip as a shared trip
  As a traveller
  I want every new trip to be shared with its link ready
  So that friends can join at once

  Scenario: A new traveller completes trip setup and lands on a shared trip
    Given I have no trip yet and I am on the trip setup screen
    When I choose "Japan" as the destination
    And I enter 2026-10-01 as the start date and 2026-10-10 as the end date
    And I enter a budget of 200000
    And I choose "Start tracking"
    Then I am on the page of my new shared trip
    And the page shows "Japan", both dates, 10 days, the currency JPY and a budget of JPY 200000
    And a link for friends to join is already shown with "Copy link"

  Scenario: Creating a trip without a budget
    Given I am on the trip setup screen with a valid destination and dates
    When I leave the budget blank and choose "Start tracking"
    Then my trip is created without a budget
    And the trip page shows no budget and no remaining budget

  Scenario Outline: Trip setup accepts boundary values
    Given I am on the trip setup screen with a supported destination
    When I enter <start date> as the start date and <end date> as the end date
    And I enter <budget> as the budget
    And I choose "Start tracking"
    Then my trip is created

    Examples:
      | start date | end date   | budget   |
      | 2026-10-01 | 2026-10-01 | 500      |
      | 2026-10-01 | 2026-10-10 | 99999999 |

  Scenario Outline: Invalid setup input is refused
    Given I am on the trip setup screen
    When I fill in the form with <field> set to <invalid value>
    And I choose "Start tracking"
    Then I see a validation message
    And no trip is created

    Examples:
      | field    | invalid value               |
      | end date | earlier than the start date |
      | budget   | zero                        |
      | budget   | a negative number           |
      | budget   | non-numeric text            |

  Scenario: Trip dates outside the ordinary range are accepted
    Given I am on the trip setup screen with a supported destination
    When I enter a start date in the past and an end date far in the future
    And I choose "Start tracking"
    Then my trip is created without any date-range warning

  Scenario: A new trip can have the same destination and dates as an existing one
    Given I already have a trip to "Japan" from 2026-10-01 to 2026-10-10
    When I create another trip with the same destination and dates
    Then it is created without any duplicate warning
    And both trips are listed when I switch trips

  Scenario: Double-tapping submit does not create two trips
    Given I am on the trip setup screen with valid input
    When I tap "Start tracking" twice in quick succession
    Then only one trip is created

  Scenario: A traveller who already has a shared trip creates another
    Given I created a shared trip to "Japan"
    When I choose "New trip" on its page and complete setup for "Thailand"
    Then I am on the page of the "Thailand" trip with its own link
    And I can switch to the "Japan" trip and still copy its link and manage its participants

  Scenario: A new trip does not delete a solo trip and its expenses
    Given I have a solo trip with recorded expenses on this device
    When I create a new trip
    Then I am not asked to delete anything
    And I can switch back to the solo trip and see all its expenses

  Scenario: A creator who shared a trip before this change keeps it
    Given I shared a trip before this change
    When I create a new trip
    Then I can switch back to the earlier trip as its creator
    And its link, participants, expenses and balances are as they were

  Scenario: The server refuses to create the trip
    Given I am on the trip setup screen with otherwise valid input
    When I choose "Start tracking" and the server refuses the trip
    Then I see a plain error message
    And no trip is created
    And what I entered is still in the form

  Scenario: The server cannot be reached when submitting trip setup
    Given I am on the trip setup screen with valid input and no connection
    When I choose "Start tracking"
    Then I see a plain message that the server could not be reached
    And no trip is created
    And what I entered is still in the form

  Scenario: The device cannot save access to a new trip
    Given this device does not allow the app to save anything
    When I submit valid trip setup
    Then I see a message that the trip could not be saved on this device
    And I am not taken to a trip I would lose on reload

  Scenario: Refreshing mid-form loses unsaved input
    Given I am on the trip setup screen with some fields filled in but not submitted
    When I refresh the page
    Then my entered input is gone
    And I see the standard browser refresh warning, not a custom one

  Scenario: Opening the app returns to a trip I created
    Given my only trip on this device is a shared trip I created
    When I close the app and open it again
    Then I am on that trip's page and not on the setup screen

  Scenario: A server problem on the trip page does not lose the creator's access
    Given I created a shared trip
    When its page cannot be loaded because the server has a problem
    Then I see "This trip could not be loaded." with "Retry"
    And once the server answers again, I am back on the trip as its creator

  Scenario: A new traveller adds an expense from the navigation
    Given I am on the page of a shared trip I created
    When I choose "Add Expense" in the navigation
    Then I am recording an expense for that shared trip

  Scenario: A new traveller opens Settings without a solo trip
    Given my only trip on this device is a shared trip
    When I choose "Settings" in the navigation
    Then I can change the theme and reset app data
    And I am not sent to the setup screen

  Scenario: The share link is usable on a narrow phone
    Given I have just created a trip on a narrow phone screen
    When I view the trip page
    Then the link is fully visible or clearly truncated and overlaps nothing
    And I can copy it with one tap

  Scenario: Resetting app data keeps access to shared trips
    Given I have two shared trips that I created on this device
    When I reset app data and confirm
    Then I can still open both as their creator

  Scenario: Someone who is not a member cannot see the trip's page
    Given a shared trip exists that this device neither created nor joined
    When I open the address of that trip's page
    Then I see none of its details, expenses or members
    And I am taken to the app's home screen
```

## Assumptions

1. Every new trip is created on the server as a shared trip with its link ready, and adds to the trips already on the device. [human: intent §2.4]
2. A new trip deletes nothing, so the "Delete and start new trip" confirmation is gone and existing tests of it change. [human: intent §2.4]
3. No screen deletes a shared trip after this feature. [human: intent §3]
4. Setup asks for destination, start date, end date and an optional budget, with the validation it has today. It asks for no trip name. [human: intent §8]
5. Creating a trip needs a connection. There is no offline path. [human: intent §8]
6. The share link exists from creation, so a new trip's creator has no "Invite friends" step. The creator keeps "Copy link", "Generate new link", "Manage participants" and "View balances" on the trip page, which also has "Add expense" and "New trip". [auto]
7. A device with a solo trip or an earlier creator access keeps it where it is. New creator accesses are stored beside it. [auto]
8. Opening the app with no local trip shows the most recently created shared trip, or a joined trip if none was created. With a local trip, "Home" shows it as it does today. [auto]
9. "Add Expense" and "Home" act on the shared trip being viewed. From a screen that shows no trip, they act on the trip that opening the app would show. [auto]
10. A new traveller gets no dashboard, export or custom categories, because none of these exists for a shared trip. "Categories" and "Export expenses" are offered only where there is a local trip to use them on. [human: intent §3]
11. The trip switcher lists every trip created or joined on the device, and shows dates so that two trips to one destination can be told apart. [auto]
12. Trips created in two tabs are both kept. The second tab no longer says that a trip is already set up. [auto]
13. If the server creates a trip but the reply is lost, or the device then fails to save the access, the traveller sees an error and may submit again. The unused empty trip stays on the server. [auto]
14. Reset app data deletes what it deletes today and keeps every created and joined shared trip. [auto]
15. The creator still appears as "Trip creator". Setup asks for no creator name until members are shown by name. [auto]
16. A creator who opens their own share link reaches that trip and does not join it again, for every trip they created. [auto]

## Out of Scope

- Editing the destination, dates or budget of a shared trip (`keep-trip-details-current`)
- Entering exchange rates for a shared trip (`keep-trip-details-current`)
- Names for the creator and name changes (`show-members-by-name`)
- Listing, editing or deleting shared expenses (`correct-shared-expenses`)
- Custom categories, a dashboard or export for shared trips
- Deleting a shared trip or transferring its ownership
- A QR code or share menu for the link
- Moving a solo trip to a shared one, or removing solo mode and its screens
- Creating a trip offline

## Deferred

None.
