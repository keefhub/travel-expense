# Categories That Belong To The Trip

```gherkin
Feature: Categories that belong to the trip
  As a member of a trip
  I want to add, rename and delete the trip's categories
  So that everyone records and reads expenses under the same names

  Scenario: Member adds a category and everyone can use it
    Given Ana and Ben are members of a trip that has no categories of its own
    When Ana adds the category "Ski pass" while recording an expense and saves the expense under it
    Then the expense should show the category "Ski pass" to Ana and to Ben
    And Ben should be offered "Ski pass" after the default categories when he records an expense
    And Ben should see "Ski pass" on the trip's "Categories" screen

  Scenario: Member renames a category that past expenses use
    Given the trip has the category "Ski pass" with two expenses recorded under it
    When Ben renames it to "Lift tickets"
    Then both expenses should show "Lift tickets" to every member
    And "Lift tickets" should be offered in place of "Ski pass"
    And the amounts, payers, splits and balances should read as before

  Scenario: Member deletes a category that past expenses use
    Given the trip has the category "Ski pass" with expenses recorded under it
    When Ben chooses "Delete" for "Ski pass" and confirms that it is deleted for everyone
    Then "Ski pass" should no longer be offered for new expenses
    And the past expenses should still show "Ski pass"
    And editing one of those expenses should keep "Ski pass" unless the member picks another category

  Scenario Outline: A category name that cannot be used is refused
    Given the trip has the category "Ski pass"
    And a deleted category "Boat" is still shown on a past expense
    When a member <action>
    Then the member should see "<message>"
    And the trip's categories should stay as they were

    Examples:
      | action                        | message                              |
      | adds a category of only spaces | Enter a category name.              |
      | adds " ski PASS "             | This category already exists.        |
      | adds "food"                   | This category already exists.        |
      | renames "Ski pass" to "Boat"  | Past expenses already use this name. |

  Scenario: Member tries again after the connection drops while adding a category
    Given Ana added "Ski pass" and the connection dropped before she heard back
    And she sees a plain message with "Ski pass" still typed
    When she tries again
    Then the trip should have "Ski pass" once
    And she should not be told that her own category already exists

  Scenario: Category is renamed or deleted while another member is recording an expense
    Given Ana has chosen "Ski pass" on an expense she has not saved
    And Ben has since renamed or deleted "Ski pass"
    When Ana saves the expense
    Then she should see "The categories have changed. Nothing was saved. Choose a category and save again."
    And everything else she typed should still be there
    And she should be offered the current categories

  Scenario: Trip that already has expenses under its own category names
    Given a trip recorded before this change has expenses under "Souvenirs", which is not a default category
    When a member opens the trip's "Categories" screen
    Then "Souvenirs" should be listed and can be renamed or deleted
    And every expense, split, settlement and balance should read as before

  Scenario: Person who is no longer a member tries to change the categories
    Given Cara was removed from the trip while its "Categories" screen was open on her phone
    When she adds, renames or deletes a category
    Then she should see "You have been removed from this trip."
    And the trip's categories should stay as they were
    And she should be shown none of the trip's categories
```

## Assumptions

1. Every member adds, renames and deletes categories, the founder and the owner included, with no extra right for the owner. [human: intent §2.4]
2. A deleted category stays on the expenses recorded under it and leaves the choices. [human: intent §2.4]
3. A renamed category shows its new name on every past expense of that trip, including expenses of people who have left, and does not mark them as edited. [auto]
4. The default categories are Food, Transport, Accommodation, Shopping, Activities and Others, and none of them can be renamed or deleted. [auto]
5. The "Categories" screen is opened from the trip's own page. A member can also add a category while recording or editing an expense, as in a solo trip. [auto]
6. Categories belong to one trip. A change in one trip does not affect another. [auto]
7. Names are compared without regard to capitals or surrounding spaces, and are saved without the surrounding spaces. [auto]
8. A new name is at most 50 characters. Longer names already on expenses are kept as they are. [auto]
9. Deleting asks for confirmation first and says the category is removed for everyone. [auto]
10. Adding the name of a deleted category brings it back, and the past expenses that show that name count as its expenses again. [auto]
11. Renaming to a name that past expenses still show from a deleted category is refused, because the two sets of expenses could not be separated afterwards. [auto]
12. Category names already on a shared trip's expenses become that trip's categories, whether or not the expense was recorded before the change reached the member's phone. [human: intent §8]
13. Existing names that differ only in capitals or surrounding spaces are listed as one category. Each expense reads as before until a member renames the category, which renames all of them. An existing name that matches a default in this way counts as the default. [auto]
14. The custom category list saved on a device is not copied into any shared trip. A solo trip keeps using it until solo mode is removed. [auto]
15. Sending the same add, rename or delete twice applies it once and reports success both times. [human: intent §5]
16. If two members change the same category, the first change stands. The second member sees that the categories have changed and the current list. [auto]
17. Another member's changes appear when a screen is opened or reloaded, not while it stays open. [auto]
18. A failed load shows a plain message with a way to try again, not an empty list, and keeps the person's access to the trip. [auto]
19. A trip with no categories of its own shows the six defaults and says that no custom categories have been added. [auto]

## Out of Scope

- Colours, icons or a custom order for categories
- Moving past expenses to another category in one action, or merging two categories
- A budget for each category
- Bringing a deleted category's old expenses under a different name
- A history of who added, renamed or deleted a category
- Using categories offline (intent §3)

## Deferred

- Totals by category on a dashboard — covered by `see-trip-dashboard-and-csv`
- Categories in the CSV download — covered by `see-trip-dashboard-and-csv`
- Removing the solo category screen and the device's category list — covered by `retire-solo-mode`
