# Say What Happens To Friends Before Doing It

```gherkin
Feature: Say what happens to friends before doing it
  As a trip creator
  I want to be told how sharing, starting a new trip and resetting affect my friends before I confirm
  So that I never cost them the trip, or myself my access to it, without knowing

  Scenario: Creator reads what stays private before sharing a trip for the first time
    Given the creator has a trip that has never been shared
    When the creator chooses "Invite friends"
    Then the creator should read that expenses already recorded stay private to them
    And should read that their dashboard will not include shared expenses
    And no link should be created until the creator confirms
    And confirming should show the trip's share link

  Scenario: Creator cancels before sharing
    Given the creator is reading the notice shown before the first share
    When the creator chooses "Cancel"
    Then the trip should remain unshared, also after a reload
    And the creator's recorded expenses should be unchanged

  Scenario: Starting a new trip deletes the shared trip only after the creator is told
    Given the creator has a shared trip that a friend has joined
    When the creator chooses to start a new trip
    Then the creator should read that the shared trip and its expenses will be deleted for every friend in it
    And the friend should still be able to open the trip while the creator has not confirmed
    And after the creator completes the new trip, the old trip and its share link should be gone for the creator
    And the friend opening the old trip should be told it was deleted

  Scenario: Reset clears private data and keeps the shared trip
    Given the creator has a shared trip that a friend has joined
    And the creator has private expenses, exchange rates and their own categories on this device
    And the creator has also joined another friend's trip on this device
    When the creator chooses to reset app data
    Then the warning should say that the shared trip stays for the creator and for friends
    And should say that trips they joined stay on this device
    And after confirming, the private expenses, exchange rates and own categories should be gone
    And the creator should still be able to open and manage the shared trip, also after a reload
    And the friend should still see the shared trip and its expenses
    And the trip the creator joined should still open

  Scenario Outline: A shared trip that cannot be deleted is kept
    Given the creator has a shared trip that a friend has joined
    And the server cannot delete it because <problem>
    When the creator confirms and completes starting a new trip
    Then the creator should be told the shared trip could not be deleted and that nothing was changed
    And the creator's trip, expenses, exchange rates and categories should be as before, also after a reload
    And the creator should still be able to manage the shared trip
    And trying again once the server works should complete the new trip

    Examples:
      | problem                   |
      | the server reports error  |
      | the connection is lost    |
      | the server does not reply |

  Scenario: A shared trip that is already gone does not block a new trip
    Given the creator's shared trip no longer exists on the server
    When the creator confirms and completes starting a new trip
    Then the new trip should be created as it is after a successful delete
```

## Assumptions

1. New trip deletes a shared trip for everyone in it, and the warning says so before the creator confirms. [auto]
2. The creator keeps their access to a shared trip, and everything else on the device, until the server confirms the trip is deleted or says it is already gone. Any other reply, including a refusal, counts as a failed delete. [human: intent §2.4]
3. Reset never deletes a shared trip. For a creator with one, it clears only the private data on this device: expenses, exchange rates and the creator's own categories. The trip itself, with its country, dates, budget and share link, stays. The warning says the shared trip stays for the creator and for friends. [auto]
4. A creator with no shared trip gets Reset as it works today, apart from joined trips (assumption 5). [auto]
5. Reset keeps this device's joined memberships, and its warning mentions them only when there are any. [auto]
6. The notice about private expenses appears before every first share, including when no expense is recorded yet. After a cancelled or failed share it appears again. It does not appear for a trip that already has a link. [auto]
7. A trip counts as shared once it has a link, even if nobody has joined. [auto]
8. A solo trip's New trip and Reset warnings do not mention a shared trip, and both actions work without the server, as today. [auto]
9. Reset needs no server for any creator, so it also works offline for one with a shared trip. [auto]
10. As today, New trip deletes nothing until the new trip is saved, so leaving the setup form keeps the shared trip. A failed delete keeps what the creator typed in the form. [auto]
11. While a delete is waiting for the server, the confirm button shows that it is working and ignores further taps. [auto]
12. A delete that gets no reply ends in the failure message after a limited wait, so the screen never stays busy for good. [auto]
13. If the trip was shared in another tab after a solo warning appeared, confirming deletes and clears nothing and shows the shared-trip warning instead. [auto]
14. These confirmations follow the design system on phone and desktop. The warnings and failure messages are announced to screen readers and do not rely on colour alone. [auto]
15. N/A for invalid input: none of these steps adds a field to type into. [auto]
16. N/A for boundaries and precision, apart from the reply time limit in assumption 12: no amount, count or date range changes here. [auto]
17. A friend being told that the trip was deleted, and the trip leaving their list, comes from `keep-trip-access`. This story assumes it is built. [auto]

## Out of Scope

- A merged dashboard for solo and shared expenses
- Uploading a solo trip's earlier expenses when it is shared
- Starting a new trip while keeping the shared trip alive for friends
- Deleting a shared trip through Reset
- A separate "delete shared trip" action
- Undoing a deleted trip
- Sending the creator's later trip edits to a shared trip
- Recovering access that a device already lost

## Deferred

- Keeping a shared trip when the creator starts a new one: amendment decision 9 and feature 029 cover it, and the owner should confirm at review that "friends lose it" holds until then
