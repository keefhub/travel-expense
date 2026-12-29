# Record A Bill Paid By Several People

```gherkin
Feature: Record a bill paid by several people
  As a member of a shared trip
  I want to record what each person paid towards an expense
  So that each of them is credited for it

  Scenario: Member records a bill that two people paid
    Given "Alex", "Ben" and "Cara" are members of a shared trip in SGD
    And a member is recording an expense of SGD 90.00 split evenly among all three
    When the member saves it with "Several people paid", "Alex" SGD 60.00 and "Ben" SGD 30.00
    Then the expense should show that "Alex" paid SGD 60.00 and "Ben" paid SGD 30.00
    And the balances should show that "Cara" owes "Alex" SGD 30.00
    And "Ben" should neither owe nor be owed

  Scenario: One person is the payer unless the member says otherwise
    Given a member opens the form to record an expense on a shared trip
    When the member saves a valid expense without touching who paid
    Then the expense should show the member as the only payer of the whole amount
    And the member should not have been asked to type an amount paid

  Scenario Outline: Amounts paid that do not add up to the total are refused
    Given a member is recording an expense of SGD 90.00 that "Alex" and "Ben" paid
    When the member saves it with "Alex" SGD 60.00 and "Ben" SGD <ben>
    Then the member should see "The amounts paid must add up to SGD 90.00"
    And no expense should be recorded
    And the form should keep everything the member typed

    Examples:
      | ben   |
      | 20.00 |
      | 29.99 |
      | 30.01 |

  Scenario Outline: A payer without a usable amount is refused
    Given a member is recording an expense of SGD 90.00 with "Several people paid"
    When the member saves it with <entry>
    Then the member should see "<message>"
    And no expense should be recorded

    Examples:
      | entry                                        | message                                           |
      | "Alex" SGD 90.00 and "Ben" ticked but blank  | Enter an amount above zero for each person who paid |
      | "Alex" SGD 90.00 and "Ben" SGD 0.00          | Enter an amount above zero for each person who paid |
      | "Alex" SGD 100.00 and "Ben" SGD -10.00       | Enter an amount above zero for each person who paid |
      | nobody ticked as having paid                 | Choose at least one person who paid               |

  Scenario: The total changes and the amounts paid no longer match
    Given an expense of SGD 90.00 shows that "Alex" paid SGD 60.00 and "Ben" paid SGD 30.00
    When a member changes the total to SGD 100.00 and saves without changing the amounts paid
    Then the member should see "The amounts paid must add up to SGD 100.00"
    And the expense should still be SGD 90.00 with the same amounts paid

  Scenario: Member corrects who paid for a saved expense
    Given an expense of SGD 90.00 shows that "Alex" paid all of it
    When "Cara" changes it so that "Alex" paid SGD 50.00 and "Ben" paid SGD 40.00
    Then the expense should show those two amounts paid
    And the balances should credit "Alex" with SGD 50.00 and "Ben" with SGD 40.00 for it
    And the expense should show that "Cara" edited it

  Scenario: Several people pay in a currency other than the trip currency
    Given a shared trip in SGD has the exchange rate 1 MYR = SGD 0.30
    And "Alex" and "Ben" are its members
    When a member records MYR 100.00, "Alex" paid MYR 60.00 and "Ben" paid MYR 40.00, split evenly between them
    Then the expense should show the amounts paid in MYR
    And the balances should show that "Ben" owes "Alex" SGD 3.00

  Scenario: Changing the currency clears the amounts paid
    Given a shared trip in SGD has the exchange rate 1 MYR = SGD 0.30
    And a member is recording an expense of MYR 90.00 with "Alex" MYR 60.00 and "Ben" MYR 30.00 typed as paid
    When the member changes the expense's currency to SGD
    Then the amounts paid should be blank
    And neither 60.00 nor 30.00 should be shown as an amount paid in SGD

  Scenario: A removed member cannot see or change who paid
    Given "Ben" has an expense of a shared trip open for editing
    And "Ben" has since been removed from the trip
    When "Ben" saves a change to who paid
    Then "Ben" should be told he is no longer a member of the trip
    And the expense should keep the same payers and amounts paid
    And "Ben" should no longer be able to see who paid for any expense of the trip

  Scenario: Expenses recorded before several payers existed read the same
    Given a shared trip has expenses that each have one payer, with balances and settlements
    When a member opens those expenses and the balances after this change
    Then each expense should show the same single payer and amount as before
    And the balances and settlements should be the same as before
```

## Assumptions

1. The expense form offers one payer by default. Choosing "Several people paid" shows every current member, the creator included, with a box to tick and an amount to type, both on recording and on editing. [human: intent §2.4]
2. The amounts paid must add up to the total exactly, with no tolerance. [human: intent §5]
3. The amounts paid are independent of the split. A payer does not have to share the expense, and both split methods work with several payers. [auto]
4. The app fills in no amount paid and divides nothing automatically, because each amount is typed. [human: intent §2.4]
5. Ticking one person under "Several people paid" and giving them the whole total is allowed, and saves as an ordinary one-payer expense. [auto]
6. Going back to one payer drops the typed amounts, and that payer is credited with the whole total. [auto]
7. Changing the expense's currency clears the typed amounts paid, so a figure typed in one currency is never read as another. [auto]
8. In JPY, KRW and VND an amount paid must be a whole number. In other currencies it may have up to 2 decimal places. An older yen, won or dong expense whose stored total has a fraction can still have several payers: their amounts add up to the stored total, fraction included, so they may carry that fraction. [auto: orchestrator]
9. For an expense in another currency, the credits are converted at the trip's rate and add up to the converted total. Without a rate the balances are incomplete, as they are today. [auto]
10. What a person who has left paid stays as recorded, the same rule as for their share, because editing must never change or remove it (safety-batch-intent §5). On an expense they paid towards, a member cannot change their amount, untick them, hand their payment to someone else, lower the total below what departed payers paid, or change the currency, which would leave their figure under a currency it was not paid in. The other amounts make up the rest of the total. A person who has left cannot be chosen as a new payer. [auto: orchestrator]
11. Changing who paid after a settlement keeps the settlement in place, and the balances recalculate around it. [auto]
12. A save that fails or cannot reach the server shows a plain message and keeps what the member typed, amounts paid included. [auto]
13. Saving twice records or edits the expense once, and an edit of an expense that changed since it was opened is refused, both as for any other expense field. [human: intent §5]
14. Only members of the trip can see or change who paid. [human: intent §5]
15. With many members or long names, the list of payers grows down the page with no sideways scroll on a phone, and each amount box is named after its person for screen readers. [auto]
16. This story builds on the expense list, edit screen, "who edited" line and whole-unit calculation of `correct-shared-expenses`, which has no spec yet. [auto]

## Out of Scope

- Payers on solo trips, which have no payer or split fields.
- Percentage splits, receipts and real payments (intent §3).
- A payer who is not a member of the trip.
- Settlement history and undo, which `undo-a-settlement` covers.

## Deferred

None.
