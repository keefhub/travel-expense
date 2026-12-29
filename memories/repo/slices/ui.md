# Slice — [UI]

`components/*.tsx` — presentational and interactive client components. A component owning state or handlers is `'use client'`. Components call domain modules; they never touch `localStorage`.

## Design system (design.md governs look; a feature spec governs behavior)

Minimal, calm, mobile-first. Predictable over flashy. Touch targets ≥44px. No hover-only
affordances.

- **Color tokens** in `app/globals.css` (`@theme inline`), each a light/dark pair: `--background`,
  `--surface`, `--field`, `--foreground`, `--muted`, `--border`, `--border-strong`, `--accent` (teal,
  the only accent), `--accent-text`, `--accent-soft`, `--danger`, `--warning`, `--success`, `--panel*`.
  Use `bg-(--surface)` / `text-(--muted)`, never hardcoded hex or zinc literals.
- **Page** - `.page` wraps a one-column screen; its `h1` is `.page-title`, sections `.section-title`.
- **Surfaces** - `.card` for a group of fields or figures; `.list-card` with `.row` children for a
  list. No card inside a card.
- **Buttons** - `btn-primary` (one per form or area), `btn-secondary`, `btn-danger`, `btn-text`. Do not
  restyle buttons inline.
- **Forms** - `components/Field.tsx` around every control: it ties the label, hint and error to it.
- **Roles** - `role="alert"` for blocking errors, `role="status"` for the rest. A message about the
  whole form or screen also takes `.notice` with `notice-danger`, `notice-warning` or `notice-success`.
- **Dialogs** - `components/Dialog.tsx` only. It is a native modal, so it is always above the nav.
- **Typography** - Geist sans + Geist Mono; numbers (currency, dates, counts) use `font-mono`. Helper
  text is `.hint`.
- **Spacing/shape** - 14px corners on containers, 10px on controls, `rounded-full` only for pills.
- **Empty states** - `.empty-state` with a short plain sentence saying what to do next.
- **No icon library.** Text labels by default; don't add an icon package without asking.
- **Copy tone** — plain functional sentences, no filler verbs. **No em dash or en-dash-as-separator
  in UI copy** — use a period, comma, or hyphen. No fake-precise example numbers.
- **Motion** — `transition-colors`/`transition-transform` on hover/active/focus only. Nothing
  animates on load or scroll.

Anything a compiler cannot see is verified by a Playwright spec in `e2e/`, never a manual
checklist. `e2e/redesign.spec.ts` checks fit, touch targets, contrast and dialogs.
