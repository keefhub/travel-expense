# Invite From The Share Menu Or A QR Code — Impact

> Spec: [spec.md](spec.md). Date: 2026-12-30.

## Files

| Path | Class | Verified | Callers affected | Why |
| ---- | ----- | -------- | ---------------- | --- |
| `components/QrCode.tsx` | add | `git ls-files`, free | `ShareLinkPanel` | draws the code |
| `e2e/invite-by-share-menu-or-qr.spec.ts` | add | `ls e2e`, free | — | the test rows |
| `lib/invite.ts` | change | opened | `InvitePanel`, `ShareTripLink` (`git grep lib/invite`) | share menu; copy takes a pending token |
| `components/InvitePanel.tsx` | change | opened | `SharedTripView`, `ShareTripLink` | check before every use |
| `components/ShareLinkPanel.tsx` | change | opened | `InvitePanel`, `ShareTripLink` | share and code actions, one gate |
| `components/SharedTripView.tsx` | change | opened | `app/trips/[token]/page.tsx`, `JoinTrip` | the invite for every member |
| `package.json`, `package-lock.json` | change | opened | every install | `uqr` |
| `e2e/shared-money-design.spec.ts` | change | opened, DESIGN-B11 | — | D4 |
| `e2e/hand-over-a-trip.spec.ts` | change | opened, E2E-19 to E2E-23 | — | D13 |
| `e2e/support/sharedTrips.ts` | change | opened | many specs; additions only | shared helpers (share stub, delete trip) if a test needs them |
| `features/OVERVIEW.md`, `REFERENCE.md` | change | grep and opened lines | — | standing text |
| `components/ShareTripLink.tsx` | read-only | opened | `app/settings/page.tsx` | passes a string to `copyInviteLink`; no new props (D14) |
| `components/SharedTripHome.tsx` | read-only | opened | — | its `sharePanel` slot already takes a member's panel |
| `components/JoinTrip.tsx` | read-only | `git grep` | — | shows `SharedTripView` after joining; its own `SharedTripHome` (device could not save) has no invite, as today |
| `hooks/useSharedTrip.ts` | read-only | opened | — | `useNewestRead`, `reportFailure` reused |
| `app/api/trips/[id]/invite/route.ts` | don't-touch | `hand-over-a-trip.spec.ts` reads it as members | — | unchanged |
| `e2e/start-a-shared-trip.spec.ts` | read-only | opened: E2E-07, E2E-13 to E2E-35 | — | must keep passing; none asserts that a member has no invite, so the design's listed change there is not needed |

Older specs opened or searched, all to keep passing except the two retired tests:
`e2e/start-a-shared-trip.spec.ts`, `e2e/hand-over-a-trip.spec.ts`, `e2e/shared-money-design.spec.ts`,
`e2e/retire-solo-design.spec.ts` (B9, B10), `e2e/warn-before-affecting-friends.spec.ts` (its "Share link" absences
are the Settings card before sharing). Searched for invite text: `e2e/016-generate-shareable-trip-link.spec.ts`,
`e2e/safety-batch-acceptance.spec.ts`, `e2e/safety-batch-thermos-b1.spec.ts`, `e2e/shared-money-acceptance.spec.ts`,
`e2e/safety-batch-design.spec.ts` (only `next` versions).

Listed by `factory affected` and searched (not read in full) for matches of the new button names, button counts and
request records on a member's page, with nothing that contradicts a Decision; all must keep passing:
`e2e/009-dashboard-show-more.spec.ts`, `e2e/017-join-a-shared-trip-via-link.spec.ts`,
`e2e/018-switch-between-multiple-trips.spec.ts`, `e2e/correct-shared-expenses.spec.ts`,
`e2e/delete-a-shared-trip.spec.ts`, `e2e/keep-trip-access.spec.ts`, `e2e/keep-trip-categories.spec.ts`,
`e2e/keep-trip-details-current.spec.ts`, `e2e/patched-framework-fresh-install.spec.ts`, `e2e/redesign.spec.ts`,
`e2e/safe-country-change.spec.ts`, `e2e/see-trip-dashboard-and-csv.spec.ts`, `e2e/show-members-by-name.spec.ts`.

## Safety facts

| Change | Safety fact | Level reached (1–5) | Proof |
| ------ | ----------- | ------------------- | ----- |
| F1 `uqr` added | it has no dependencies and `encode` returns the squares | 1 — `unproven` | design § invite slice; the package is not installed; Step 1 Stop-if |
| F2 invite shown to members | the route gives the token to current members only, and a refusal removes the screen | 2 | `e2e/hand-over-a-trip.spec.ts:333` (members read it); `hooks/useSharedTrip.ts` `actOnRefusal` sets the `out` state, which `SharedTripView` renders without the panel; E2E-07, E2E-08 |
| F3 check before use | only one action runs at a time and the check overtakes older reads, so no older token replaces a newer one | 3 | `hooks/useSubmitOnce.ts` ref gate; `useNewestRead.overtake`; E2E-11, E2E-13 |
| `copyInviteLink` takes a pending token | the one other caller passes a string | 2 | `components/ShareTripLink.tsx` `onCopy={() => copyInviteLink(shownToken)}` |

**Risks**

- A phone browser drops the press during the check, so share or copy is refused. Likelihood low on a good network, cost: the person copies the text by hand. D7, D8; only a real phone can show it (intent §7).
- A member's trip page now makes one more request; if it fails, only the invite card shows the failure (`components/InvitePanel.tsx`). No older test aborts it for a member.
- `ClipboardItem` write instead of `writeText` could break older copy tests: they grant `clipboard-write`; none stubs `writeText` (searched `e2e/`). Step 2 Verify runs them.

**Cleared**

- No stored data changes: reading an invite writes nothing (`lib/invite.ts` `fetchInvite`).
- DESIGN-B10: `navigator.share` stays in `lib/invite.ts`, `uqr` in `QrCode.tsx`.

**Before merge**

- The older specs of Step 2's Verify, and E2E-04, E2E-05, E2E-07, E2E-12, E2E-15.
- Owner's item (intent §7): scan the code and use the share menu and "Copy link" on a real phone.
