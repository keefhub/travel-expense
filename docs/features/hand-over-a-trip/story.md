# Hand The Trip To Another Member

```gherkin
Feature: Hand the trip to another member
  As the owner of a shared trip
  I want to hand the trip to a member who has joined it
  So that they can manage it and I stay on it as an ordinary member

  Scenario: The owner hands the trip to a member
    Given Ana owns a shared trip that Ben and Chloe have joined
    When Ana chooses "Make owner" beside Ben under "Manage participants" and confirms
    Then Ben should be shown as the only owner
    And Ben should be able to edit the trip details, remove people, generate a new link and settle a balance between two other people, without accepting anything
    And Ana should still be on the trip with none of those choices

  Scenario: The former owner leaves and their records keep their name
    Given Ana has handed the trip to Ben and has paid for an expense on it
    When Ana chooses "Leave" and confirms
    Then the trip should leave Ana's device and she should no longer be able to read or change it
    And the expense should still show that Ana paid it
    And Ben, as owner, should have no way to leave the trip

  Scenario: Nobody but the owner can hand the trip over
    Given Ana owns a shared trip that Ben and Chloe have joined
    When Chloe opens "View participants"
    Then she should have no choice to make anyone the owner
    And someone who is not on the trip should be able to neither read it nor change its owner

  Scenario: Handing over changes no money and no history
    Given a shared trip has expenses, splits, a settlement and outstanding balances
    When the owner hands the trip to a member
    Then every expense should show the same payer, sharers and amounts as before
    And the settlement history and every balance should read the same as before

  Scenario: The chosen member leaves before the owner confirms
    Given Ana has chosen "Make owner" beside Ben and has not yet confirmed
    And Ben has since left the trip
    When Ana confirms
    Then she should be told that the people on this trip have changed and nothing was saved
    And Ana should still be the owner

  Scenario: The former owner acts from a screen opened before the hand-over
    Given Ana has "Edit trip details" open on one phone
    And Ana has since handed the trip to Ben from another
    When Ana saves a change on the first phone
    Then she should be told that only the trip owner can do this
    And the trip details should be unchanged
    And the trip should stay on that phone

  Scenario: The reply to a hand-over is lost
    Given Ana has confirmed making Ben the owner and no reply has arrived
    When she is told the hand-over could not be confirmed and tries again
    Then Ben should be the only owner, with the trip handed over once
    And the trip should still be on Ana's device

  Scenario: A trip saved on a phone before this change keeps its owner
    Given Ana's phone holds a shared trip she created before this change, including one shared from an earlier solo trip
    When she opens it
    Then she should still be its owner and able to hand it over
    And its expenses, splits, settlements and balances should read as they did before
```

## Assumptions

1. Only a member currently on the trip can receive it. The person who created it counts while they are still on it, so it can be handed back to them. [auto]
2. The owner has no "Leave" and cannot be removed until they hand the trip over, so a trip always has exactly one owner. [auto]
3. With nobody else on the trip, "Make owner" is not shown and the participants screen says someone has to join first. [auto]
4. Every power the creator has today follows the owner: edit trip details, remove people, generate a new link, and settle or undo a payment between other people. Wording that says "trip creator" about authority now says "trip owner". [auto]
5. The participants list marks the owner as "Owner". The person who created the trip keeps their name and their records, and an unnamed one still reads "Trip creator". [auto]
6. The confirmation names the member. It says the change happens at once, only the new owner can hand the trip back, and nobody can manage the trip if that person has lost access on their phone. [auto]
7. A lost access is not recovered. No member can claim the trip from an owner who lost it. [human: intent §2.4]
8. The former owner who created the trip can leave, and the new owner can remove them, like any other member. They can come back only by joining with the invite link as a new person. [auto]
9. A new owner sees the trip's current share link, including when the link was replaced after they joined. [auto]
10. A new owner sees the owner's choices the next time their phone loads the trip. Nothing notifies them. [auto]
11. Handing over is not written into the trip's history and does not change who last edited the trip details. [auto]
12. Two members with the same name are listed as they are today, with no extra way to tell them apart. [auto]
13. Boundaries and precision: N/A, because hand-over has no amounts, dates or typed text. [auto]
14. Invalid input: N/A, because the owner picks a member from the list and types nothing. A choice that is no longer valid is covered under state conflicts. [auto]
15. Presentation: "Make owner" sits in the member's row beside "Remove", works on a phone and by keyboard, and adds no new screen. [auto]
16. Offline use: a hand-over needs a connection, and without one it reads as the unconfirmed case. [auto]

## Out of Scope

- Deleting a trip, which is the next slice
- Members sharing the invite link or showing a QR code, which is a later slice
- An acceptance step, a notification, or a way for the former owner to take the trip back
- More than one owner at a time
- Recovering a lost access
- Accounts or any other proof of who someone is

## Deferred

None.
