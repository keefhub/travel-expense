# Intent: Stop shared trips losing people's access and showing wrong money

- **Slug:** `safety-batch`
- **Owner:** the repository owner
- **Status:** ready

## 1. Goal

A traveller can trust the app with a group's money: nobody loses their place in a trip by accident, no amount is
silently shown under the wrong currency, nothing is recorded twice, and an action that affects friends says so first.
These are fixes to what exists, wanted before anything new is built on top.

## 2. Business context

### 2.1 The problem today

A member can be locked out of a trip for good by one server error or by the creator making a new link. Changing the trip's
country relabels old amounts and the old budget with the new currency. Two people settling, or changing a split, at the
same moment record both. Editing a split drops the share of someone who has left. "New trip" and "Reset" affect friends
without saying so. There is no undo for any of this.

### 2.2 Why now, and what success looks like

The next features are built on shared trips and would inherit these faults. Success is that each situation above can be
acted out in the app and ends with the right people, the right amounts and one record.

### 2.3 Users and their situation

Small groups of friends on their phones during a trip, on unreliable networks, tapping twice when nothing seems to happen.
The trip creator and the people who joined by link are both affected, and so are friends who are not looking at the app.

### 2.4 Business rules

- Being a member of a trip does not depend on which link is current. A new link stops new people using the old one; it
  removes nobody.
- A member's access is forgotten only when the server confirms that the trip was deleted or the member was removed.
- Changing a solo trip's country to one with another currency needs a confirmation, clears its exchange rates and asks for
  the budget again. A change that keeps the currency keeps both.
- A payment or a split change is recorded once, however many times it is sent.
- The share of a person who has left is kept when a split is edited.
- A creator's access to a shared trip is kept until the server confirms the trip is deleted.
- An expense's date starts as today where the user is.
- An expense amount has an upper limit, the same on the device and on the server.
- Sharing a trip tells the creator first that expenses already recorded stay private to them, and that their dashboard
  will not include shared ones.

### 2.5 What happens when it goes wrong

A locked-out person's debts stay with an identity nobody can use. A wrong total or a doubled payment makes friends pay each
other the wrong amount. A trip deleted or abandoned as a side effect takes everyone's record with it. None of these may
happen again.

## 3. Non-goals

- A merged dashboard for solo and shared expenses.
- Uploading a solo trip's earlier expenses when it is shared.
- A screen for a shared trip's exchange rates (feature 026).
- Editing or deleting an expense, other than its existing payer and split editing.
- Settlement history or undo, or a change to who may settle.
- Sending the creator's later trip edits to a shared trip, or locking a shared trip's currency.
- Changing how amounts are stored, or restructuring the API routes and screens beyond what a fix needs.
- Letting people who joined first create their own trip, or changing which trip the navigation acts on.
- Accounts or sign-in.

## 4. Pre-approved decisions

| Kind | What is approved | Why it is needed, and what it changes | Alternatives ruled out, and why | Cost or risk accepted |
| --- | --- | --- | --- | --- |
| New dependency | None | | | |
| New environment variable | None | | | |
| External service or provider | None | | | |
| Data store, sign-in or hosting change | One additive database migration, only if recording a payment once needs a stored retry key | A repeated request can only be recognised if the first one left a mark | Recognising repeats by amount and time: two real payments can be equal | The owner applies the migration before the merge |
| Other choice the agent would otherwise guess | Upgrade Next.js and its lint configuration from 16.3.3 to 16.5.3, exact versions, and nothing else that this does not force | The installed release has published security advisories | Staying on it, or a new major version | A framework update can change behaviour; the whole test suite must pass |

Source: the owner approved this list of fixes on 2026-12-29
([build order amendment](../../doc/requirements/2026-12-29-build-order-amendment.md), step 1), left open choices to the
orchestrator, and then asked for the changes to be shipped with the factory.

## 5. Hard constraints

- A stored creator or participant access is never discarded after an error, a timeout, a lost connection or a new link.
- An amount, rate or budget entered for one currency is never shown under another.
- Sending the same payment twice, or at the same moment, never records more than the outstanding balance.
- After any split change, the shares of an expense add up to its amount.
- Editing a split never changes or removes the share of a person who has left.
- A shared trip is never deleted or abandoned without the creator having been told, before confirming, that friends lose
  or keep it.
- A device or person who is not a member of a trip still cannot read or change it.
- Trips, expenses and memberships already saved in a browser still load.
- Every existing end-to-end test still passes. A test is changed only where it asserts a behaviour this intent changes.

## 6. Definition of done

- [ ] A member whose trip fails to load because of a server error sees a retry, still has the trip in their list, and opens it once the server recovers.
- [ ] A member opens the trip normally after the creator makes a new link, and the old link no longer lets anyone new join.
- [ ] A member who was removed, or whose trip was deleted, is told so and the trip leaves their list.
- [ ] Changing a solo trip's country to one with another currency asks for confirmation, and afterwards the old exchange rates and budget are gone and old expenses show as needing a rate.
- [ ] Cancelling that confirmation changes nothing.
- [ ] Two payments for the same balance sent at the same moment leave one payment recorded and the balance at zero, not reversed.
- [ ] A payment sent again after its reply was lost is recorded once.
- [ ] Two split changes to one expense at the same moment leave one complete split that adds up to the expense.
- [ ] Editing the split of an expense that includes a person who has left keeps that person's share and what they owe.
- [ ] "New trip" and "Reset" tell the creator of a shared trip what happens to it for friends before they confirm.
- [ ] If deleting the shared trip fails, the creator is told, and still has access to it.
- [ ] A creator who opens their own share link lands on their own trip and is not added as a participant.
- [ ] At 07:00 in Singapore, a new expense, solo or shared, starts with that day's date.
- [ ] An amount above the limit is refused with a plain message on the solo form, on the shared form and by the server.
- [ ] Tapping Save twice quickly on the solo expense form records one expense.
- [ ] Before a trip is shared for the first time, the creator reads that recorded expenses stay private and that the dashboard will not include shared ones, and can cancel.
- [ ] The app builds and runs on Next.js 16.5.3.
- [ ] Installing the project on a fresh copy works without a database address being set.

## 7. Human-only items

- Apply the new database migration to production (`npx prisma migrate deploy`) before merging, if this work adds one.
- Merge the pull request.
- Require the `CI passed` check for `master` in the repository rules.

## 8. Notes for the agent (optional)

- Inferred by the agent, not said by the owner: sections 2.1 to 2.3, the wording of section 6, and the non-goals, which
  are the later steps of the same approved order.
- The amount limit is the agent's choice: 999,999,999 in any currency, so that yen, won and dong amounts fit.
- Suggested grouping: the framework upgrade with the fresh install first, since every later slice is then tested on it;
  then keeping access (membership, own link, New trip and Reset, the sharing notice); then recording once and correct
  splits; then currency change and solo expense entry.
- The upgrade and the fresh install are maintenance. They are part of this goal because the owner approved them in the
  same list; prove them with tests that run commands or read the served version, not with screens.
- For payments and split changes, prefer a lock on the trip row inside one database transaction. The Neon driver in use
  supports interactive transactions.
- Existing tests that expect a new link to put members out (features 016 to 018) assert the behaviour this intent changes.
