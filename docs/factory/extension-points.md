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
| Trip owner | `lib/tripOwner.ts`, and `requireTripOwner` in `lib/tripAccess.ts` (it replaces `requireTripCreator`) | Guard an owner's route with `requireTripOwner` and show its control where `isOwner` is true; the viewer's role says who they are, not what they may do | `retire-solo` |
| Confirmation dialog | `components/ConfirmDialog.tsx` | Pass a title, the text that says what happens, the label and the action; for a question asked over the screen, where `ConfirmPanel` stands in it. Both draw their inside with `ConfirmBody` of `components/ConfirmPanel.tsx`: change that, never copy it | `retire-solo` |
| Invite | `lib/invite.ts` and `components/InvitePanel.tsx` | Add an action that is handed the address just checked with the server; never build a join address from a stored token | `retire-solo` |
| Trip categories | `lib/tripCategories.ts` and `lib/categoryRecord.ts` | List with `fetchTripCategories`, match names with `categoryKey`, and change them only through `lib/categoryRecord.ts` | `retire-solo` |
| CSV files | `lib/export.ts` and `lib/download.ts` | Build rows and pass them to `csvOf`, which quotes and guards every cell, then to `downloadCsv` | `retire-solo` |
| Retry keys | `lib/paymentRetry.ts`, `createRetryKeys` | Take a key per thing being created, send it with the request, store it in the row, and clear it once answered | `retire-solo` |
