# Build order amendment: safety batch first, then shared-trip essentials

**Date:** 2026-12-29
**Status:** Order approved by the user on 2026-12-29. Nothing here is built yet.
**Amends:** the build positions in [2026-09-20-retire-v1-local-trips.md](2026-09-20-retire-v1-local-trips.md).
Its slices, scope and rejected splits still stand.

**Why:** a whole-application review found that shared trips can lose a member's access and show wrong
money, and that the retire-v1 plan has no slice for correcting an expense. Features built on top
would inherit both.

## Approved order

| Step | Work | Kind |
|---|---|---|
| 1 | Safety batch (below) | Bug fixes, no feature file |
| 2 | Shared foundations (below) | Refactor, no feature file |
| 3 | `023` Create a Trip as a Shared Trip | Feature file exists |
| 4 | `026` Manage Exchange Rates for a Shared Trip | Needs `/feature-discovery 026` |
| 5 | View, edit and delete a shared trip's expenses | New; needs `/feature-discovery`, takes the next free number |
| 6 | Settlement history and undo | New; needs `/feature-discovery`, takes the next free number |
| 7 | `024`, `025`, `027`, `028`, `029`, `030`, `031`, in that order | As in the retire-v1 breakdown |

`026` depends only on `023`, so moving it ahead of `024` and `025` breaks no dependency.
`031` also waits for steps 5 and 6.

## Step 1: safety batch

Commit each fix as `fix(safety): <item>`, so that `git log --oneline --grep="^fix(safety)"` shows
progress. Each behavior fix carries a Playwright spec.

1. A member keeps access after a server error or a new share link. Clear it only when the server
   confirms that the trip was deleted or the member was removed.
2. Changing a trip's country never reuses old exchange rates or the old budget under a new currency.
3. Simultaneous settlements, simultaneous split edits and retries never record twice.
4. Editing a split keeps a departed member's share.
5. "New trip" and "Reset" state their effect on a shared trip, and keep the creator's access until the
   server confirms a delete.
6. A creator opening their own link goes to their trip instead of joining it.
7. The default expense date is the user's local date.
8. Expense amounts have an upper limit, checked on client and server.
9. The solo expense form ignores a second tap on Save.
10. Before sharing, warn that existing expenses stay private and that the dashboard will not include
    shared ones.
11. Upgrade Next.js to a patched release.
12. `npm ci` works on a fresh clone without `DATABASE_URL`.
13. CI runs typecheck, lint, build and Playwright against a separate test database.

## Step 2: shared foundations

- One trip-membership check and one request parser for the API routes.
- One hook that resolves the viewer's role on a trip, and one API client that keeps the server's status
  and message.
- One money module (decision 8).
- Correct the stale "no backend" statements in `REFERENCE.md`, `README.md`,
  `.claude/repo-profile.md` and `memories/repo/`.

## Decisions for these steps

The user delegated these to the orchestrator. Each feature's edge-case sweep starts from them.

1. **Direction:** finish retiring v1. Do not build a merged solo and shared dashboard.
2. **Membership** is keyed on trip id and participant token. A new link does not remove members.
3. **Currency change:** solo trips confirm, clear rates and re-enter the budget. Shared trips lock the
   currency once an expense exists; other edits sync.
4. **Expense edit and delete:** any member may do it, and the app records who.
5. **Settling:** only the two parties or the trip creator, with history and undo.
6. **Exchange rates:** any member may edit. Warn when a settlement already exists.
7. **Leaving** with a balance shows a warning but is allowed.
8. **Money** is stored in whole minor units per currency (none for JPY, KRW, VND). Leftover units are
   spread one each.
9. **New trip** never deletes a shared trip. Deleting is a separate action (`029`).
10. **Same-day expenses** show newest first.
11. **Navigation** acts on the trip being viewed. People who joined first can create their own trip and
    open Settings.
12. **Creators** enter a name from `023` onward.
13. **Offline** covers an already loaded solo trip only, and ends when v1 retires.
14. **Settlement wording** is "simplified", not "minimum". The method stays.
15. **Money logic** is tested with the existing Playwright runner; no new test dependency.
