# Say What Happens To Friends Before Doing It — Impact

> Spec: [spec.md](spec.md). Date: 2026-12-29.

## Files

Callers were found with `git grep` for each export over `app`, `components`, `lib`, `hooks` and `e2e`.

| Path | Class | Verified | Callers affected | Why |
| ---- | ----- | -------- | ---------------- | --- |
| `components/ConfirmPanel.tsx` | add | `git ls-files components`: free; in the design's `Adds:` | the two confirm wrappers, `ShareTripLink` | shared panel |
| `hooks/useSubmitOnce.ts` | add | `git ls-files hooks`: free; in `Adds:` | `TripSetupForm`, `ShareTripLink` | second-tap guard |
| `lib/trip.ts` | change | opened | `app/trip/new/page.tsx` (`submitNewTrip`); `TripSetupForm`, `TripEditForm` use `submitTripSetup`, unchanged | wait for the delete |
| `lib/sharedTrip.ts` | change | opened | `app/trip/new/page.tsx`, `ShareTripLink` | delete reports; share never overwrites |
| `lib/storage.ts` | change | opened | `app/settings/page.tsx` (`resetAppData`) | Reset keeps links; export the storage sentence |
| `components/NewTripConfirm.tsx` | change | opened | `app/trip/new/page.tsx` | wrapper, shared text |
| `components/ResetAppDataConfirm.tsx` | change | opened | `app/settings/page.tsx` | wrapper, shared and joined text |
| `components/ShareTripLink.tsx` | change | opened | `app/settings/page.tsx`; e2e 016 | confirm step |
| `components/TripSetupForm.tsx` | change | opened | `app/page.tsx` (default submit), `app/trip/new/page.tsx` | async submit |
| `app/trip/new/page.tsx` | change | opened | `TripEditForm` links to it | told link, warning again |
| `app/settings/page.tsx` | change | opened | BottomNav | told link for Reset |
| `e2e/016-generate-shareable-trip-link.spec.ts` | change | opened | — | three tests gain the confirm step; one outdated comment corrected |
| `e2e/warn-before-affecting-friends.spec.ts` | add | `ls e2e`: free | — | this slice's rows |
| `features/013.reset-app-data.md` | change | opened | — | says Reset deletes all trip data |
| `features/016.generate-shareable-trip-link.md` | change | opened | — | sharing now has a confirm step |
| `REFERENCE.md` | change | `Grep` for the names above | — | file map |
| `lib/tripApi.ts` | read-only | opened | — | `tripRequest`, `REPLY_TIMEOUT_MS`, `UNREACHABLE_MESSAGE` |
| `lib/tripErrors.ts` | read-only | opened | — | `trip-gone` |
| `app/api/trips/[id]/route.ts`, `app/api/trips/route.ts` | read-only | opened | — | delete and create, unchanged |
| `app/page.tsx` | read-only | opened | — | where Reset lands |
| `e2e/safety-batch-design.spec.ts` | don't-touch | read (B7, B8, B10) | — | design boundaries |

## Safety facts

| Change | Safety fact | Level reached (1–5) | Proof |
| ------ | ----------- | ------------------- | ----- |
| `submitNewTrip` / `deleteSharedTrip` | Access is dropped only after a confirmed delete: `ok` needs a 2xx with a readable body; `trip-gone` needs the code with its 404; a timeout, thrown fetch or unreadable body is never either | 3 | `lib/tripApi.ts`, `tripRequest`: `response.ok` returns data; a code counts only when `TRIP_ERRORS[code].status === response.status`; the catch answers `no-reply` or `server-error`. Proved in the app by E2E-02 to E2E-06 |
| same | One caller each, so the signature change reaches nothing else | 2 | `git grep`: `app/trip/new/page.tsx:13-16,70-77` |
| same | A delete removes the friends' data with the trip | 2 | `prisma/schema.prisma:28,40,72,83` cascade on `Trip` |
| `resetAppData` | Reset never drops a token | 3 | only caller `app/settings/page.tsx:72`; after the change no statement removes `sharedTripLink` or `joinedTrips`; E2E-11, E2E-13 |
| `generateShareLink` | A stored creator token is never overwritten | 3 | only writers of the key are `generateShareLink` and `regenerateShareLink` in `lib/sharedTrip.ts`; the second spreads the link it was given, and saves only after the server accepted that link's creator token; the first re-reads before saving; E2E-19, E2E-20 |
| `TripSetupForm` async submit | First-run setup still works with a synchronous submit | 3 | `app/page.tsx:94` passes no `submit`; awaiting a plain value yields it |
| Reset keeping the trip | A kept trip opens the dashboard | 2 | `app/page.tsx`: any stored trip renders `Dashboard` |

**Risks**:

- A solo creator with a joined trip can no longer reach trip setup after Reset (`app/page.tsx` redirects to the first joined trip). Certain for that case; accepted by story assumption 5 and D5. E2E-13 shows it.
- The server deletes but the reply is lost: the device says nothing changed while friends already lost the trip. Unlikely; the next attempt gets `trip-gone` and completes (D2, E2E-06).
- The page is closed during the delete: the link stays stored; same recovery.
- Two tabs confirm a first share at the same moment: the second reply finds the stored link and keeps it; the extra server trip is orphaned and nobody holds its link. Unlikely, harmless (D14).
- A second dialog title containing "Invite friends" would break 016's section locator: the Contract forbids it.

**Cleared**: `TripEditForm` calls `submitTripSetup` directly, so it is unaffected. The only other specs naming New trip or Reset are the design boundaries and 016 (`Grep` over `e2e/`). `DELETE` already requires the creator token (`requireTripCreator`).

**Before merge**: a failed delete leaves access (E2E-02 to E2E-05); Reset leaves tokens (E2E-11); sharing does not overwrite a link (E2E-20).
