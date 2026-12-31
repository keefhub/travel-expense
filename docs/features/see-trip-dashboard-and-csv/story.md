# Trip Dashboard And CSV Download

```gherkin
Feature: Trip dashboard and CSV download
  As a member of a trip
  I want to see where the trip's money went and download every expense
  So that I can follow the budget and keep the records in a spreadsheet

  Scenario: A member sees the trip's total, budget left, categories and recent expenses
    Given a trip in SGD with a budget of SGD 1000.00
    And the exchange rate for JPY is saved as SGD 0.009
    And the trip has a category "Food"
    And the members have recorded six expenses on six different dates:
      | category      | amount    |
      | Food          | SGD 10.00 |
      | food          | SGD 60.00 |
      | Transport     | SGD 20.00 |
      | Accommodation | JPY 10000 |
      | Transport     | SGD 30.00 |
      | Food          | SGD 40.00 |
    When a member who joined by the invite link opens the trip's page
    Then "Total spending" should show SGD 250.00
    And "Budget" should show SGD 750.00 remaining out of SGD 1000.00
    And "Spending by category" should show Food SGD 110.00, Accommodation SGD 90.00 and Transport SGD 50.00
    And "Recent transactions" should show the five expenses with the latest dates, newest first

  Scenario: A member opens a trip that has no expenses yet
    Given a trip in SGD with a budget of SGD 1000.00 and no expenses
    When a member opens the trip's page
    Then "Total spending" should show SGD 0.00 with SGD 1000.00 remaining
    And "Recent transactions" should say "No expenses recorded yet."
    And choosing "Export expenses" should say "This trip has no expenses to export." and download no file

  Scenario: An expense in a currency with no rate is left out of the figures, which say they are incomplete
    Given a trip in SGD with a budget of SGD 1000.00
    And a Food expense of SGD 50.00
    And a Transport expense of USD 20.00 with no saved rate for USD
    When a member opens the trip's page
    Then "Total spending" should show SGD 50.00, marked incomplete
    And "Budget" should show SGD 950.00 remaining out of SGD 1000.00, marked incomplete
    And "Spending by category" should show Food SGD 50.00, marked incomplete
    And the page should say a rate for USD is missing
    And the amounts spent should be listed as SGD 50.00 and USD 20.00
    And both expenses should still appear under "Recent transactions" in their own currencies

  Scenario: A member downloads every expense with who paid and who shares it
    Given a trip with an expense of SGD 100.00 paid by Aisha (SGD 60.00) and Ben (SGD 40.00)
    And that expense is split among Aisha SGD 33.33, Ben SGD 33.33 and Cara SGD 33.34
    And an expense of JPY 1200 paid by Cara and split among Cara alone
    When a member chooses "Export expenses"
    Then a file named "expenses.csv" should download with a header row and two expense rows
    And each row should hold the date, category, currency, amount, payment method, location and description
    And the SGD row should name Aisha and Ben with what each paid, and Aisha, Ben and Cara with each share
    And the yen amounts should read "1200", with no decimals

  Scenario Outline: Text another member typed cannot run as a formula in the spreadsheet
    Given an expense whose location is "<typed>"
    When a member chooses "Export expenses"
    Then the file should hold the location as "<held>", which a spreadsheet shows as text

    Examples:
      | typed         | held           |
      | =SUM(A1:A9)   | '=SUM(A1:A9)   |
      | +65 9000 0000 | '+65 9000 0000 |
      | -airport      | '-airport      |
      | @hotel        | '@hotel        |

  Scenario: A person who is not a member sees no figures and gets no file
    Given a person who has been removed from a trip
    When they open the trip's page from their old address
    Then they should see none of the trip's totals, categories or expenses
    And they should be offered no "Export expenses" action

  Scenario: The expenses cannot be fetched on a poor connection
    Given a member has the trip's page open with its figures showing
    And the connection has dropped
    When they choose "Export expenses"
    Then they should see a plain sentence saying the download did not work and to try again
    And no file should download
    And the figures already on the page should stay
```

## Assumptions

1. The dashboard and "Export expenses" are on the trip's own page, with no new navigation item. The page keeps its trip details, "Add expense" and links to the other trip screens. [auto]
2. The owner and every other member see the same dashboard and may download the same file. [human: intent §2.4]
3. "Total spending" counts every expense of the trip once. Settlements and undone settlements are not spending and do not change it. [auto]
4. Each expense is converted with the trip's saved rate and rounded to the smallest unit the trip currency shows before it is added, so the category figures add up to the total. Yen, won and dong totals show whole units. [auto]
5. When a needed rate is missing, the total, the remaining budget and the category figures still show, worked out from the amounts that can be converted. Each is marked incomplete in words, and the page names every currency that needs a rate. The unconverted amounts appear only under their own currency. A category with nothing convertible has no figure, and if nothing converts, the total is zero and marked incomplete. [auto]
6. A trip with no budget shows no "Budget" section. Spending over the budget shows a negative remaining amount that is marked by more than colour. [auto]
7. "Recent transactions" starts at the latest five by expense date, orders same-day expenses as the "Expenses" screen does, and keeps "Show more" and "Show less". Choosing one opens that expense. [auto]
8. "Spending by category" groups by trip category, matching names as `keep-trip-categories` does: names that differ only in capitals or spaces are one category, shown under the trip category's name, while each expense reads as it was recorded. A renamed category appears under its new name. A deleted one keeps its own entry, matched the same way. Every category is named with its amount in text beside the chart. [auto]
9. Figures are as of when the page was opened. Reopening or reloading the page shows what others have recorded since. A failed load shows the existing plain message with a way to retry, never zero figures. [auto]
10. The file holds what the trip has at the moment of the download, newest expense date first, one row per expense. [auto]
11. The file's columns are Date, Category, Currency, Amount, Payment Method, Location, Description, Paid by and Split among. Amounts stay in the currency each expense was entered in, with no converted column. [auto]
12. Several people under "Paid by" or "Split among" share one cell, each with their amount. People are named as the "Expenses" screen names them, including those who have left. Two members with the same name appear as two entries. [auto]
13. Any typed text that begins with `=`, `+`, `-`, `@`, a tab or a line break is held with a leading apostrophe. This covers category, payment method, location, description and member names. [human: intent §8]
14. Commas, quotes, line breaks and non-English characters in typed text arrive unchanged in a spreadsheet. [auto]
15. Yen, won and dong amounts show as whole numbers. A fraction already stored for one of them keeps its two decimals. [human: intent §8]
16. A deleted trip is handled as `delete-a-shared-trip` describes, and shows no dashboard or download. [auto]

## Out of Scope

- Live exchange-rate lookup.
- Importing expenses, receipts, percentage splits and notifications.
- Using the dashboard or the download offline.
- Balances and settlement history in the CSV file. They stay on the balances screen.
- Removing the solo dashboard and solo export, which belongs to `retire-solo-mode`.
- Downloading an old solo trip, which also belongs to `retire-solo-mode`.

## Deferred

- Filtering the dashboard or the file by date, category or member — nothing asks for it and a trip has at most a few hundred expenses.
- Spending per member on the dashboard — the intent asks for total, budget left, category and recent expenses only.
