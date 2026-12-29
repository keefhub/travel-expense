# Members Keep Their Place In A Trip

```gherkin
Feature: Members keep their place in a trip
  As a friend who has joined a shared trip
  I want to stay in it until I am really removed or the trip is really deleted
  So that a bad connection or a new link never locks me out of the group's money

  Scenario: Member opens the trip after the creator makes a new link
    Given I joined a shared trip before this release
    And the creator has since chosen "Generate new link"
    When I open the trip from my trip list
    Then I see the trip as the same participant
    And I can still view participants, add an expense and view balances

  Scenario: Member who opens the new link is not added a second time
    Given I have joined a shared trip
    And the creator has since chosen "Generate new link"
    When I open the new link
    Then I am taken to the trip as my existing participant
    And the trip still lists me once, in my trip list and among its participants

  Scenario: An old link admits nobody new
    Given the creator has chosen "Generate new link"
    When someone who has not joined opens the old link
    Then they should see "This link isn't valid or the trip is no longer available."
    And they cannot join or see the trip

  Scenario Outline: A trip that cannot be checked is kept
    Given I have joined a shared trip
    And <problem>
    When I open the trip
    Then I see a plain message that the trip could not be loaded, with a "Retry" button
    And the trip stays in my trip list
    When the problem has passed and I choose "Retry"
    Then I see the trip as the same participant

    Examples:
      | problem                                |
      | the server reports an error            |
      | no reply arrives from the server       |
      | my device has no internet connection   |

  Scenario Outline: Member is told when they are really out
    Given I have joined a shared trip
    And <change>
    When I open the trip
    Then I should see "<message>"
    And the trip is gone from my trip list, also after a refresh
    And I cannot see or change anything in the trip

    Examples:
      | change                           | message                               |
      | the creator has removed me       | You have been removed from this trip. |
      | the trip has been deleted        | This trip is no longer available.     |

  Scenario: Member is removed while adding an expense
    Given I am filling in a new expense on a shared trip
    And the creator has removed me in the meantime
    When I choose "Save expense"
    Then I should see "You have been removed from this trip."
    And no expense is recorded
    And the trip is gone from my trip list

  Scenario: Creator opens their own link
    Given I am the creator of a shared trip
    When I open my own trip's current link
    Then I land on my own trip's home screen
    And I am not asked for a name
    And the trip gains no new participant
```

## Assumptions

1. Membership belongs to the person's place in the trip, not to the link they joined with, so a new link removes nobody. [human: intent §2.4]
2. A device forgets a trip only when the server confirms that the trip was deleted or the member was removed. An error, an unreadable reply, a lost connection or no reply keeps it. [human: intent §2.4]
3. A check that gets no reply within 10 seconds counts as failed and shows the "Retry" button. [auto]
4. A removed or deleted trip is noticed when the member next opens one of its screens or acts in it. The app does not check other trips in the background, so the trip stays in the list until then. [auto]
5. Being told of a removal or deletion works the same on every screen of the shared trip, including participants, balances and an expense's detail. [auto]
6. A removed person can join again as a new participant through the current link, because the app has no block list. [auto]
7. Someone who has not joined and opens a link while the server is failing sees the "Retry" button, not "This link isn't valid or the trip is no longer available." [auto]
8. The creator is recognised by their own device holding the trip's current link. An older link of their own shows the same invalid-link message as for anyone who has not joined, and adds nobody. [auto]
9. Trips and memberships already saved in a browser load without the person doing anything. [human: intent §5]

Edge-case sweep:

- Empty and zero state: the removed or deleted case covers it. If that trip was the only one, the home screen shows trip setup as on a first visit.
- Boundaries and precision: N/A, apart from the reply time limit in assumption 3, this feature takes no numbers or amounts.
- Invalid and malformed input: N/A, this feature adds nothing the person types.
- Duplicates and collisions: covered by the new-link and own-link scenarios.
- State and lifecycle conflicts: covered by the removal, deletion and new-link scenarios.
- Persistence failure: covered by the trip that cannot be checked. If the browser cannot save the removal of a trip, the next visit checks and tells the person again.
- Navigation and interruption: covered by the refresh step and by removal during a new expense.
- Offline and time: covered by the trip that cannot be checked.
- Presentation and scale: the new messages and the "Retry" button follow the existing design and are announced to screen readers. A trip has few members, so there is no list concern.
- Multi-actor and permissions: covered by the old-link, removal and own-link scenarios.

## Out of Scope

- Telling the creator what "New trip" and "Reset" do to friends, and keeping the creator's access when a delete fails. The `warn-before-affecting-friends` feature covers these.
- Accounts or sign-in.
- Restoring a membership that a device already forgot before this release.
- Changing who may remove a participant, or how a member leaves.
- Sending the creator's later trip edits to a shared trip.
- Letting people who joined first create their own trip, or changing which trip the navigation acts on.

## Deferred

- A block list that stops a removed person joining again. The intent does not ask for one, and the creator can make a new link.
- Checking every joined trip for removal when the app opens. Opening the trip is enough for a handful of trips.
