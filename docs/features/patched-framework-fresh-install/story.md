# Patched Next.js And A Clean Fresh Install

```gherkin
Feature: Patched Next.js and a clean fresh install
  As the owner of the app
  I want it to run on a patched release and to install on a fresh copy with no database address
  So that travellers are not exposed to published security faults and the next fixes start from a working copy

  Scenario: Owner installs a fresh copy with no database address
    Given a fresh copy of the project with no database address set
    When the owner installs the project
    Then the installation should succeed
    And the project should pass its type check without any further setup step

  Scenario: Owner builds and runs the app on the patched release
    Given a fresh copy of the project installed with no database address set
    When the owner builds the app and starts it
    Then the app should open on the dashboard
    And the running app should report Next.js 16.5.3
    And the lint check should pass using the 16.5.3 lint rules

  Scenario: A database change is refused when no database address is set
    Given a fresh copy of the project with no database address set
    When the owner asks to apply the database changes
    Then the command should fail and say that the database address is missing
    And no database should be changed

  Scenario: Traveller's saved data still loads after the upgrade
    Given a browser holds a trip, expenses, categories, exchange rates and a joined shared trip saved before the upgrade
    When the traveller opens the upgraded app
    Then the trip, expenses, categories and exchange rates should show as they did before
    And the joined shared trip should still be listed and should open

  Scenario: Existing behaviour is unchanged on the patched release
    Given the end-to-end tests that passed before the upgrade
    When they are run against the upgraded app
    Then every one of them should pass
    And none of them should have been removed, skipped or loosened
```

## Assumptions

1. Next.js and its lint configuration move from 16.3.3 to exactly 16.5.3, and no other package changes unless that upgrade forces it. [human: intent §4]
2. A database address that is set but blank counts as not set. [auto]
3. Installing, building and type checking work without a database address. Commands that read or change a database still require one, and no placeholder address stands in for it. [auto]
4. The upgrade and the fresh install are proved by running commands and reading the version the running app reports, not by new screens. [human: intent §8]
5. Empty and zero state is the fresh copy with no database address, covered by the first two scenarios. A copy with no saved traveller data is covered by the existing end-to-end tests. [auto]
6. Boundaries and precision: N/A, because this slice adds no number, text field or list. [auto]
7. Invalid and malformed input: N/A for travellers, because no form changes. A wrong database address behaves as it does today. [auto]
8. Duplicates and collisions: N/A, because installing or building twice creates no record. [auto]
9. State and lifecycle conflicts, and persistence failure, are limited to saved data loading after the upgrade and database commands with no address. [auto]
10. Navigation and interruption, and offline and time: N/A, because this slice changes no flow and computes no date. Installing still needs a network to download packages. [auto]
11. Presentation and scale: N/A, because nothing visible is meant to change. [auto]
12. Multi-actor and permissions: no permission rule changes, and the existing end-to-end tests are the check that non-members are still refused. [auto]

## Out of Scope

- A new major version of Next.js, or upgrades to other packages that the Next.js upgrade does not force
- Running the app's shared-trip features without a database
- Accounts or sign-in

## Deferred

None.
