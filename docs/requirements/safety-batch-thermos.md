# Thermos review: safety-batch

## Round 1

Reviewed: the branch against `origin/master` after the acceptance tests passed.

| Id | Finding | Class | Reason | Outcome |
| --- | --- | --- | --- | --- |
| B3 | `lib/trip.ts`: a first-run form left open in a second tab replaces a trip and keeps rates of another currency (D16 of `safe-country-change`) | blocking | Breaks a hard constraint; raised by the orchestrator from the list of narrowed decisions | fixed in 94d482c |
| Q3 | `hooks/useSharedTrip.ts`: the lock after a refusal is written in two screens | blocking | Duplicated logic | fixed in 6784207 |
| Q4 | `components/JoinTrip.tsx`: a second copy of the double-tap guard | blocking | Duplicated logic | fixed in d346da5 |
| - | `package.json`: the factory is installed from GitHub; unverified that `npm ci` works in CI without credentials | note | CI's `npm ci` passes on this branch | not a fault |
| - | `components/SharedExpenseForm.tsx`: a person removed while the form is open makes the save fail with a misleading message | note | Unchanged from before this goal; no wrong amount is stored | note |
| - | `playwright.config.ts`: `URL.parse` needs a newer Node than Next.js does | note | Factory setup | fixed by the orchestrator |
| - | `.claude/check-task.local.sh`: a renamed migration passes the check; new sensitive files are not listed | note | Factory setup | fixed by the orchestrator |
| - | `components/SharedTripView.tsx`: `accept` does not narrow the viewer's type | note | No effect on behaviour | note |
| - | `app/api/trips/[id]/expenses/route.ts`: its own copy of `ShareInput` | note | Fixed with Q4 | fixed in d346da5 |
| - | `lib/sharedTrip.ts`: a share for a replaced trip says "Could not reach the server" | note | Rare; the wording is imprecise, nothing is lost | note |
