# Design System

The visual/interaction reference for this app. Read this before implementing or touching any UI in
a `features/NNN.*.md` feature — alongside [REFERENCE.md](REFERENCE.md) and
[features/OVERVIEW.md](features/OVERVIEW.md) §1–3. This file governs _how things look and behave_;
it never overrides a feature spec's functional scenarios.

## 0. Where this comes from

Derived from the `design-taste-frontend` skill (`.agents/skills/design-taste-frontend/SKILL.md`),
adapted for this project. That skill is written for landing pages, portfolios, and marketing sites,
and its own §13 explicitly puts **dashboards, dense product UI, and multi-step forms out of scope**
— which is most of what this app is (a setup form, an expense form, a dashboard, settings). So this
file keeps only the parts of that skill that generalize to a small utility app — typography and
color discipline, form/state patterns, accessibility rules, dark-mode protocol, and the anti-AI-tell
copy rules — and drops everything landing-page-specific: heroes, marquees, bento grids, GSAP
scroll-hijacking, testimonials, the Motion/GSAP/icon-library defaults, and the redesign protocol.
Per [REFERENCE.md](REFERENCE.md) §2, this app has **zero UI/animation/icon dependencies** and adds
none without asking first — that constraint overrides any stack default the source skill assumes.

## 1. Principles

- **Minimal.** Confirmed requirement (OVERVIEW.md §2): "the app uses a minimal design style." When
  in doubt, remove an element rather than add one.
- **Calm, not expressive.** This is a personal finance tool used mid-trip, often one-handed, often
  in a hurry. Predictability beats visual flair.
- **Mobile-first.** Every screen is designed for a phone viewport first, then checked at `md`/`lg`.
  Touch targets ≥ 44px. No hover-only affordances.
- **Data speaks plainly.** Currency, dates, and totals are the content. Typography and spacing exist
  to make them scannable, not to decorate them.

### Dial reading (see source skill §1 for the scale)

| Dial               | Value | Why |
| ------------------ | ----- | --- |
| `DESIGN_VARIANCE`  | **3** | Predictable layout, with one strong block of colour (the trip total) so the app has a face of its own. |
| `MOTION_INTENSITY` | **2** | CSS `:active`/`:focus` transitions only. No scroll-triggered animation, no entrance choreography. |
| `VISUAL_DENSITY`   | **4** | "Daily App" band: standard mobile spacing, comfortable tap targets, not gallery-airy and not cockpit-dense. |

Do not raise these dials for a feature without a reason tied to that feature's own spec.

## 2. Color

Tailwind v4 is CSS-first in this repo (no `tailwind.config.js`) — tokens are CSS custom properties
declared in [app/globals.css](app/globals.css) and mapped in `@theme inline`. Extend that same block;
don't hardcode hex values in components.

| Token | Light | Dark | Used for |
| --- | --- | --- | --- |
| `--background` | `#f2f5f4` | `#0c1312` | page canvas |
| `--surface` | `#ffffff` | `#151e1c` | cards, navigation, dialogs |
| `--field` | `#f7f9f8` | `#1b2624` | inputs |
| `--foreground` | `#14211f` | `#e7efed` | primary text |
| `--muted` | `#556560` | `#9cafaa` | secondary text |
| `--border` | `#dce4e2` | `#263330` | dividers, card edges (decorative) |
| `--border-strong` | `#7c8b87` | `#677a75` | edges of inputs and outline buttons (3:1) |
| `--accent` | `#0f766e` | `#4cc7b7` | primary fill, focus ring, chosen marker |
| `--accent-text` | `#0f6b64` | `#5fd0c1` | accent as text |
| `--accent-soft` | `#dcefec` | `#17332f` | background of the chosen item |
| `--accent-foreground` | `#ffffff` | `#05201c` | text on `--accent` |
| `--danger` / `--danger-foreground` | `#c42b2b` / `#ffffff` | `#ff8f8a` / `#2a0605` | errors, over budget, destructive buttons |
| `--warning` | `#9a5b00` | `#f2bd5c` | missing rate, date outside the trip |
| `--success` | `#1c7a3e` | `#6fd394` | saved, copied |
| `--panel` (`-foreground`, `-muted`, `-warning`) | `#0c4a45` | `#123f3a` | the trip-total panel only |

Each token is one `light-dark()` pair; `color-scheme` picks the half. The lowest measured contrast is
4.8:1 for text and 3.2:1 for control edges. `e2e/redesign.spec.ts` checks every pair in both themes.

Rules:

- **One accent color** (teal). It marks primary buttons, the active bottom-nav item, links, and
  focus rings — nothing else competes with it. Do not introduce a second brand color.
- **Every text token passes 4.5:1** on the page, a card and a field, in both themes. The earlier
  primary button (white on `#0d9488`) measured 3.7:1 and failed; the accent is now deep enough to
  carry white text. `--warning` and `--success` work as text, so they have no `-text` variant.
- **The greys carry a trace of the accent hue.** Do not mix in plain zinc or slate greys.
- **The panel is used once.** `--panel` belongs to the trip total. A second panel would compete with it.
- **No pure black/white.** Already respected (`#0a0a0a` / `#ffffff`-on-`#171717` text) — keep it that
  way.
- **No AI-purple/blue-glow gradients, no neon outer glows.** Flat fills and hairline borders only.
- Semantic colors (`danger`/`warning`/`success`) are reserved for their meaning (over-budget, missing
  rate, saved) — never used decoratively.
- Every new component uses these tokens (`bg-[var(--surface)]`, or add matching `@theme inline`
  entries so plain utilities like `bg-surface` work) instead of ad hoc `zinc-600`/`black/[.08]`
  literals, so a future theme change is a one-file edit.
- **Category chart colors are a single-hue ramp, not a rainbow.** A category pie/legend (e.g. the
  dashboard's spending-by-category chart) varies only the *lightness* of the accent hue (~173°)
  across segments. An arbitrary hue-per-segment rainbow (`hsl(i * 360 / n, ...)`) reads as a second
  and third and fourth brand color and violates the one-accent-color rule above; category names are
  already in the legend text, so color only needs to be distinguishable, not identifying on its own.
  The ramp starts lighter in the dark theme, and a sliver of card colour separates the segments.

## 3. Typography

- **Font:** Geist (sans) + Geist Mono, already wired via `next/font/google` in
  [app/layout.tsx](app/layout.tsx). Do not add another font or reach for Inter/serif — the skill's
  own override path for Inter ("neutral/standard feel") is already satisfied by Geist, and serif is
  explicitly wrong for a utility app.
- **Numbers get mono.** Every currency amount, date, and the trip-days count renders in
  `font-mono` (tabular figures, easier to scan and compare at a glance). Body text and labels stay
  `font-sans`.
- **Scale:** `.page-title` 26px/650, `.section-title` 17px/600, body 16px, labels 15px/500, `.hint`
  13px muted. The one large figure of a screen (the trip total, an expense's amount) is `text-4xl`
  mono with its currency code smaller beside it; nothing else is that size.
- **Fields are 16px**, so a phone does not zoom the page when one takes focus.
- **Currency format is fixed by the spec:** always `CODE amount`, e.g. `SGD 12.50` (OVERVIEW.md §2).
  Never a bare symbol, never amount-then-code.

## 4. Spacing & shape

- **Corners:** 14px for containers (cards, lists, the panel, dialogs), 10px for controls and notices,
  `rounded-full` only for the navigation's items and the budget bar.
- **Spacing scale:** `gap-2`/`gap-4` inside components, 20px between a page's blocks, 16px page
  gutters.
- **Width:** every screen is one column of 36rem (`.page`). The dashboard alone widens from `lg`, with
  the totals beside the transactions. A form never stretches because a desktop has room.
- **Cards group, rows list.** `.card` holds a group of fields or figures. `.list-card` holds `.row`s
  divided by hairlines. Never a card inside a card, and never one card per row.
- **No drop shadows**, except on a dialog, which really is above the page.

## 5. Icons & imagery

- **No icon library is installed and none should be added without asking the user first**
  (REFERENCE.md §2: "raise adding a dependency with the user first; do not silently add packages").
- Default to **text labels**, exactly as `BottomNav` already does ("Home", "Add Expense",
  "Categories", "Settings") — no icon needed for a 4-item nav.
- **The chevron is the only glyph** (`components/Chevron.tsx`): it marks a row that opens a screen, or a
  button that opens a list. If a screen seems to need more, ask the user whether to add a small icon
  package instead of accumulating hand-drawn SVGs.
- **No photography, no illustration, no placeholder images.** There is no marketing surface in this
  app that needs a hero image or stock photo — every screen is data and a form.

## 6. Components & interaction states

- **Navigation:** along the bottom on a phone, along the top from `md`. The current item sits on
  `--accent-soft`; "Add Expense" is filled, because it is what the app is opened for.
- **Forms:** every control goes in `components/Field.tsx`: label above, one message below (error, else
  warning, else hint), tied to the control for a screen reader. No placeholder-as-label.
- **Notices:** a message about the whole form or screen is a `.notice` (`notice-danger`,
  `notice-warning`, `notice-success`). A field's own error is plain danger text under the field.
- **Dialogs:** `components/Dialog.tsx` only. A sheet from the bottom on a phone, a window above that.
  Escape does what "Cancel" does; a press outside does nothing, so typed text is not lost. A
  destructive dialog starts with focus on "Cancel". A warning that replaces a whole screen is
  `ConfirmPanel`.
- **Buttons:** one `.btn-primary` per form or area, `.btn-secondary` for the rest, `.btn-danger` only to
  confirm something destructive, `.btn-text` for rarely used actions (rename, remove, show more).
  Every clickable action uses one of them, never a bare `<button>`. All are at least 44px tall, take a
  light wash on hover and `scale(0.98)` on press.
- **Links:** inline navigational text (`Edit trip`, `Back to home`) uses the `.link` utility
  (`app/globals.css`): `color: var(--accent-text)`, underline, `text-underline-offset`. Never bare
  `<Link>`/`<a>` text left to inherit the browser's default blue-and-underline, which clashes with
  the accent system.
- **Loading:** a skeleton shaped like the real content (e.g. gray bars where the dashboard's totals
  will render), not a generic spinner, for anything that reads from `localStorage` after mount and
  would otherwise paint blank on a cold server-rendered load. Build it from `components/Skeleton.tsx`
  (a static `bg-[var(--border)]` block) — no pulse/shimmer loop, since §7 bans looping animation.
  Used by the home dashboard (`DashboardSkeleton`) and by every shared-trip screen while it loads over
  the network (`PageSkeleton`).
- **Empty states:** every list (no expenses yet, no custom categories yet) gets a short, plain
  sentence in an `.empty-state` panel saying what to do next — not just a blank area.
- **Errors:** storage failures surface inline, in plain language, per `lib/storage.ts`'s
  `SaveResult` contract (feature 012) — never a raw exception message.
- **Focus states:** visible focus ring using `--accent` on every interactive element; this is a
  form-heavy app navigated by keyboard as often as by touch.

## 7. Motion

- CSS `transition-colors`/`transition-transform` only, on hover/active/focus states. Nothing animates
  on load, on scroll, or in a loop.
- Anything above trivial (e.g. a future toast or a sheet transition) must respect
  `prefers-reduced-motion` and degrade to an instant state change.
- No scroll listeners, no parallax, no GSAP/Motion — none of that is installed, and this app has no
  surface that would justify adding it.

## 8. Copy tone

- Plain, functional sentences. No filler verbs ("elevate", "seamless", "unleash").
- No em-dash (`—`) or en-dash-as-separator anywhere in UI copy — use a period, comma, or hyphen.
- No fake-precise numbers in placeholder/example copy; if a number is illustrative, label it as such.
- Error and empty-state copy says what happened and what to do next, in one short sentence.

## 9. The redesign (2026-12-29)

Done with the `redesign-existing-projects` skill of agents-assemble, using its `calm-ui-system` rules
for app screens. What it kept: every route, label, message, field and field order, the teal accent,
Geist, and the no-dependency rule. What it changed and why:

| Before | After |
| --- | --- |
| Everything the same weight on a white page | A tinted canvas, white cards, and one deep teal panel for the trip total |
| White on teal buttons at 3.7:1, 38px fields, 20 to 24px links | All text at 4.5:1 or more, every control 44px or more |
| Budget as two lines of text | A bar, with what is left first |
| Four hand-built overlays with no Escape, focus handling or name | One native dialog |
| A joined trip as four bare links | "Add expense" leading, then a list |
| Shared screens blank while loading | A skeleton |
| Expense and trip forms written out twice | Shared field components |
| A phone layout with a bottom bar on a desktop | Navigation on top, dashboard in two columns |
