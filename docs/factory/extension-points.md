# Extension points

The app's extension points across goals: the tables, registries and shared modules a feature extends instead of
building its own. The design stage (agents-assemble `docs/factory/design-stage.md`) reads this before designing a goal
and adds a row for each point the goal creates, or reuses from code older than this map. A row is never removed or
rewritten by another goal's designer.

| Point | Where | How a feature extends it | Recorded by |
| --- | --- | --- | --- |
| Trip refusals | `lib/tripErrors.ts`, `TRIP_ERRORS` | Add a code to the `TripErrorCode` union and its row (status, server text, message shown, whether it proves the person is out); a missing row does not compile | `safety-batch` |
| Shared-trip screen | `hooks/useSharedTrip.ts` and `components/TripLoadState.tsx` | Pass a `load` function and render only the ready state; failure, "Retry", overtaken reads, removal and deletion come with it | `safety-batch` |
| Trip route guard | `lib/tripAccess.ts` | Call `requireTripMember` or `requireTripCreator` before anything else in a route under `app/api/trips/[id]/` | `safety-batch` |
| Record-once write | `lib/tripLock.ts` | Do the check and the write inside `withTripLock` | `safety-batch` |
| Confirmation panel | `components/ConfirmPanel.tsx` | Pass a title, the text that says what happens, and the button labels | `safety-batch` |
| Trip setup submit | `components/TripSetupForm.tsx`, the `submit` prop | Pass another submit function; the form keeps the fields, errors and saving state | `safety-batch` |
| Trip screens | `lib/tripScreens.ts`, `TRIP_SCREENS` | Add a screen to the `TripScreen` union and its row (path, label per role, null to hide it); a missing row does not compile, and the trip page lists every row | `shared-money` |
| Trip people | `lib/tripPeople.ts` | Store who did something as an actor id in a nullable column and show `actorName` of it; take every other person's name from `nameOf` | `shared-money` |
| Expense draft | `lib/expenseDraft.ts` and `components/SharedExpenseEditor.tsx` | Add a required field to `ExpenseDraft`; the functions that start a draft do not compile until they fill it, and recording and editing both get it | `shared-money` |
| Request bodies | `lib/requestBody.ts` | Call `readBody` and the field readers in a route, and keep the route's own error sentence | `shared-money` |
