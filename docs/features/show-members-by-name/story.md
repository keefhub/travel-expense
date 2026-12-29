# The Creator And Members Appear By Name

```gherkin
Feature: The creator and members appear by name
  As a member of a shared trip
  I want everyone, me included, to appear under the name they chose
  So that I know who paid and who owes

  Scenario: A member changes their name and it shows on past records
    Given I joined a shared trip as "Ben"
    And the trip has an expense that "Ben" paid and shares, leaving a balance for "Ben"
    When I change my name to "Benji" on the participants screen
    Then the participants screen should list me as "Benji"
    And the past expense should show "Benji" as payer and in the split
    And the balances should name "Benji" with the same amounts as before
    And another member who opens the trip should see "Benji"

  Scenario: A new trip's creator appears under the name entered at setup
    Given I am on the travel setup screen
    When I enter "Amira" as my name with valid trip details and create the trip
    Then the participants screen should list "Amira", marked as the trip creator
    And a new expense should offer "Amira" as payer and in the split

  Scenario: The creator of an older trip sets a name for the first time
    Given I created a shared trip before names were asked of creators
    And it has expenses and settlements that name "Trip creator"
    When I set my name to "Amira" on the participants screen
    Then those expenses and balances should show "Amira" instead of "Trip creator"
    And every amount, split, settlement and balance should be the same as before

  Scenario Outline: A trip is not created without a creator name
    Given I am on the travel setup screen with valid trip details
    When I create the trip with <name> as my name
    Then I should see a message asking me to enter my name
    And no trip should be created
    And the details I entered should still be in the form

    Examples:
      | name        |
      | nothing     |
      | only spaces |

  Scenario Outline: A name change that cannot be saved leaves the old name
    Given I am a member of a shared trip under the name "Ben"
    When I try to save <attempt>
    Then I should see <message>
    And everyone should still see me as "Ben"

    Examples:
      | attempt                                     | message                                     |
      | a blank name                                | a message asking me to enter my name        |
      | a name of only spaces                       | a message asking me to enter my name        |
      | "Benji" while the app cannot reach the trip | a message that the change could not be made |

  Scenario: Nobody can change another person's name
    Given a shared trip has the creator "Amira" and the members "Ben" and "Chen"
    When any one of them opens the participants screen
    Then they should be offered a name change for themselves only
    And an attempt by one of them to rename another should be refused

  Scenario: A person who has left keeps the name they had
    Given "Ben" changed their name to "Benji" and later left the trip
    And past expenses include them
    When a member opens those expenses and the balances
    Then they should still be shown as "Benji"
    And they should not be listed among the participants

  Scenario: Someone who is not a member can neither see nor change names
    Given I never joined a shared trip, or I was removed from it
    When I try to see its participants or change a name on it
    Then I should be refused
    And I should see no participant's name
    And every name on the trip should be unchanged
```

## Assumptions

1. The creator has a name, appears among the participants like anyone else and stays marked as the creator. [human: intent §2.4]
2. A member may change their own display name only, so the trip creator cannot rename anyone else. [human: intent §2.4]
3. Past expenses show a current member's new name as payer and in the split, and a person who has left keeps the old name. [human: intent §2.4]
4. The name a departed person keeps is the last one they had when they left, including on expenses recorded before an earlier rename. [auto]
5. Travel setup requires the creator's name, and the field starts empty even when the device already has other trips. [auto]
6. A creator of an older trip shows as "Trip creator" until they set a name, and nothing forces them to set one. [auto]
7. Every name follows the rules for joining: surrounding spaces are dropped, the field stops at 50 characters and two people may use the same name. [auto]
8. Each person's expenses, splits and balances stay their own when two people share a name or swap names. [auto]
9. People change their name on the participants screen, and their own device uses the new name wherever it says who they joined as. [auto]
10. Saving the same name again, or sending one change twice, leaves one person under that name. [auto]
11. Other members see a new name the next time their screen loads the trip. [auto]
12. The creator still cannot leave or be removed, although they are listed like other participants. [auto]
13. Changing a name needs a connection, and a change that fails is not queued for later. [auto]
14. When two devices hold the creator's access, the later name change wins. [auto]
15. Names add nothing to how a trip is saved in the browser for older app versions to misread, and a trip saved before this change opens as before. [human: intent §5]
16. Time zones and dates do not affect this feature, because a name carries neither. [auto]
17. On a phone a long name wraps without sideways scrolling, and a handful of participants show in one list without pages. The name change works by keyboard and screen reader, and its messages are read out. [auto]

## Out of Scope

- Names on solo trips, which have no members
- Renaming another person, by the creator or anyone else
- Pictures, nicknames per trip viewer or accounts
- Transferring ownership of a trip
- A record of earlier names or of when a name changed

## Deferred

- Suggesting the name used on another trip at setup or when joining — deferred because it saves only a few keystrokes
