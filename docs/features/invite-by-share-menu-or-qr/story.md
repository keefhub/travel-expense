# Invite From The Share Menu Or A QR Code

```gherkin
Feature: Invite friends from the share menu or a QR code
  As a member of a trip
  I want to send the invite from my phone's share menu or show it as a QR code
  So that a friend can join without me copying and pasting a link

  Scenario: Member sends the invite from the phone's share menu
    Given a member has a trip open on a phone that has a share menu
    When the member chooses "Share invite"
    Then the phone's share menu should open holding the trip's invite link and nothing else
    And a friend who opens that link should be asked for their name to join the trip

  Scenario: Member shows the invite as a QR code
    Given a member has a trip open
    When the member chooses "Show QR code"
    Then a QR code holding exactly the trip's invite link should appear
    And the invite link should not be sent to any other company to draw it

  Scenario: Phone without a share menu still lets the member copy the invite
    Given a member has a trip open in a browser that has no share menu
    When the member looks at the invite
    Then "Share invite" should not be offered
    And the member should be able to copy the invite link and show its QR code

  Scenario: Member gets the current invite after the owner replaced the link
    Given a friend joined a trip through an invite link
    And the owner has since replaced that link
    When the friend chooses "Show QR code"
    Then the QR code should hold the new invite link
    And the replaced link should appear nowhere in the invite

  Scenario: Nothing is shared when the current invite cannot be checked
    Given a member has a trip open
    And the network has since dropped
    When the member chooses "Share invite"
    Then the member should see a sentence saying the invite could not be loaded, with a way to try again
    And no share menu, link or QR code should be offered in the meantime

  Scenario: Person removed from the trip cannot get the invite
    Given a member has a trip open
    And the owner has since removed that member
    When the member chooses "Share invite"
    Then the member should see "You have been removed from this trip."
    And no invite link or QR code should be shown

  Scenario: Member who is not the owner cannot replace the link
    Given a member who is not the owner has a trip open
    When the member looks at the invite
    Then the member should be able to share it, copy it and show its QR code
    And "Generate new link" should not be offered
```

## Assumptions

1. Every current member sees the invite on the trip's page, including the owner and a founder who has handed the trip over. [human: intent §2.4]
2. The share menu and the QR code carry only the address a friend uses to join, never the address of a trip page. They add no title, message, trip name or person's name. [human: intent §8]
3. The app draws the QR code on the device with the one approved QR code library. [human: intent §4]
4. "Copy link" stays for every member, next to "Share invite" and "Show QR code". [auto]
5. A browser without a share menu does not show "Share invite". If the share menu fails to open, the member sees a plain sentence asking them to copy the link. [auto]
6. Closing the share menu without sending shows no message and changes nothing. [auto]
7. The app checks the current invite with the trip before it shows, shares, copies or encodes a link, so a member holding a replaced link gets the current one. [auto]
8. The QR code holds the link as it was when the member opened it. A code left on screen does not change if the owner replaces the link, and a friend who scans the old one is told the link is not valid. [auto]
9. Only the owner is offered "Generate new link". After a replacement, the owner's share menu and QR code use the new link at once. [human: intent §2.4]
10. The ownership rule, including who counts as a current member, comes from the hand-over feature. [auto]
11. A person removed from the trip, or a trip that has been deleted, is handled the way the other trip screens handle it, and the invite is not shown. [auto]
12. The QR code appears on the trip's own page, can be closed, is large enough to scan across a table on a phone, and stays dark on light in the dark theme. [auto]
13. The QR code has a text label for screen readers, and the invite link stays readable as text for anyone who cannot scan. [auto]
14. Choosing "Share invite" twice quickly opens one share menu. [auto]
15. Empty and zero state: N/A — every shared trip is stored with an invite link, so there is no invite without one to show. [auto]
16. Boundaries and precision: N/A — the invite counts, rounds and limits nothing, and the app builds the link itself. [auto]
17. Invalid input: N/A — the member types nothing to share, copy or show the invite. [auto]

## Out of Scope

- Scanning a QR code inside the app. A friend scans with their phone's camera.
- Sending the invite from the app by email, text message or notification (intent §3).
- Offline use, including showing an invite that cannot be checked (intent §3).
- Invite links that expire, work once, or are different for each friend.
- Changing what joining does, including what happens when someone who already holds the trip opens the link.
- Removing solo mode's own "Invite friends" card. That belongs to retiring solo mode.

## Deferred

- Saving or printing the QR code as an image. Deferred because a friend nearby can scan the screen and a friend far away can be sent the link.
