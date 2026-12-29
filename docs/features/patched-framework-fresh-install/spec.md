# Patched Next.js And A Clean Fresh Install — Feature Specification

> Story: [story.md](story.md). Impact: [impact.md](impact.md). Design: docs/requirements/safety-batch-design.md.
> Version 2 · 2026-12-29

## 1. Scenarios

The story's Gherkin scenarios are the acceptance criteria. They are not copied here; each is named and given the
test rows that prove it.

| Scenario (story.md) | Test rows |
| --- | --- |
| Owner installs a fresh copy with no database address | E2E-01 |
| Owner builds and runs the app on the patched release | E2E-02, E2E-03 |
| A database change is refused when no database address is set | E2E-04, E2E-05 |
| Traveller's saved data still loads after the upgrade | E2E-06 |
| Existing behaviour is unchanged on the patched release | E2E-07 |

## 2. Decisions

- D1 — `next` and `eslint-config-next` move to exactly `16.5.3`; no other line of `package.json` changes, and the lock file changes only as that upgrade forces. [human: intent §4]
- D2 — With no address (unset, empty or only spaces, after `.env.local` is loaded) `prisma.config.ts` gives no `datasource`; no placeholder address is used. [auto]
- D3 — Prisma's own refusal names `datasource.url`, not the variable the owner sets, so the config itself refuses a command that needs a database, with the text in the Contract. [auto]
- D4 — "A command that needs a database" is one whose arguments include `migrate`, `db` or `studio`; `generate`, `validate` and `format` are never refused. This also refuses a schema-to-schema `migrate diff`, which nothing here runs without an address. [auto]
- D5 — The running app "reports" its release through `window.next.version`, which Next.js sets on every page; no version text is added to any screen. [auto]
- D6 — The fresh copy is proved by a Playwright spec that copies the repo's files (tracked, plus untracked and not ignored) to a temporary folder and runs the real commands there, so no `.env.local`, `node_modules` or build output leaks in. [auto]
- D7 — In CI only the "Lint, types and build" job loses the database address; the jobs that migrate and test keep it. [auto]
- D8 — The "Next.js 16.3.3" line of `memories/repo/travel-expense-context.md` is updated with `REFERENCE.md`, because `CLAUDE.md` asks for the core packet to be kept true. [auto]

## 3. Contract

### Database configuration (`prisma.config.ts`)

- The address is `process.env.DATABASE_URL`, read after `.env.local` is loaded as today, and trimmed.
- Not empty: `datasource.url` is that value.
- Empty: the config has no `datasource`. If the command needs a database (D4), loading the config throws an error
  whose message is exactly:
  `DATABASE_URL is not set. Set it to the database address before running this command. No database was changed.`
- `schema` and `migrations.path` are unchanged.

### Versions

`dependencies.next` is `"16.5.3"` and `devDependencies.eslint-config-next` is `"16.5.3"`, with no range sign.

### CI (`.github/workflows/cicd.yml`)

`DATABASE_URL` is no longer set for the whole workflow. The `migrations` and `e2e` jobs set it to the same
throwaway value as today; `verify`, `policy` and `gate` do not. The comment above it reads:
`# A throwaway Postgres inside each job that needs one. The verify job gets none, which proves a fresh copy installs and builds without a database address.`

### Visible text

No screen text changes.

### Shared pieces

None new and none reused: this slice adds no application code. The new test file is
`e2e/patched-framework-fresh-install.spec.ts`.

### Must not

No new dependency, environment variable, storage key, route or migration. No change to `lib/db.ts`,
`lib/storage.ts`, `playwright.config.ts` or any file under `app/`, `components/` or `lib/`. No existing test is
edited, skipped or removed.

## 4. Test rows

"Fresh copy" means D6's temporary folder, installed with `npm ci`. Commands there run with `DATABASE_URL` removed
from the environment unless the row says otherwise. One install may serve several rows. A test that installs or
builds needs a time limit of minutes, and the file's tests run in one worker, not in `serial` mode, so one failure
does not hide the others.

| ID | Scenario | Method | Start | Action | Expected |
| --- | --- | --- | --- | --- | --- |
| E2E-01 | Owner installs a fresh copy with no database address | e2e | A fresh copy not yet installed; `DATABASE_URL` unset; no `.env.local` | Run `npm ci`, then `npm run typecheck`, with nothing between them | Both exit with code 0 |
| E2E-02 | Owner builds and runs the app on the patched release | e2e | An installed fresh copy, no address; a browser whose `travel-expense:trip` is `{"destinationCountry":"Japan","currency":"JPY","startDate":"2026-01-01","endDate":"2026-01-10"}` | Run `npm run build`, start the result with `next start` on a free port, open `/` | Build exits 0; the page shows the heading "Home" and the text "Trip to Japan (2026-01-01 to 2026-01-10, 10 days)"; `window.next.version` is `16.5.3` |
| E2E-03 | Owner builds and runs the app on the patched release | e2e | An installed fresh copy, no address | Run `npm run lint` | Exit code 0; `node_modules/eslint-config-next/package.json` in the copy has version `16.5.3` |
| E2E-04 | A database change is refused when no database address is set | e2e | An installed fresh copy; `DATABASE_URL` unset; no `.env.local` | Run `npx prisma migrate deploy` | Non-zero exit; output (stdout and stderr together) contains the exact Contract message; output contains neither `Applying migration` nor `Datasource "db"` |
| E2E-05 | A database change is refused when no database address is set | e2e | An installed fresh copy | (a) Run `npx prisma migrate deploy` with `DATABASE_URL` set to three spaces; (b) then, with `DATABASE_URL` unset, write `.env.local` holding `DATABASE_URL="postgresql://u:p@127.0.0.1:1/x"`, run it again, and delete the file | (a) non-zero exit and output contains the Contract message; (b) non-zero exit, output contains `127.0.0.1:1` and does not contain the Contract message |
| E2E-06 | Traveller's saved data still loads after the upgrade | e2e | The test server. A shared trip `{Italy, EUR, 2026-03-01, 2026-03-10}` created by `POST /api/trips` and joined as "Sam" by `POST /api/join/<shareToken>`. Browser storage: `trip` = Japan, JPY, 2026-01-01 to 2026-01-10, budget 100000; `expenses` = 1200 JPY "Food" on 2026-01-02 and 10 USD "Souvenirs" on 2026-01-03, each with id, payment method "Cash" and location "Tokyo"; `categories` = `[{"name":"Souvenirs","isDefault":false}]`; `exchange-rates` = `[{"currency":"USD","rate":150}]`; `joined-trips` = the joined entry | Open `/`, then `/categories`, then `/settings`, then `/`, open "Switch trip" and follow "Italy — Joined" | `window.next.version` is `16.5.3`; `/` shows "JPY 2700.00", "Budget: JPY 100000.00", "Remaining: JPY 97300.00" and the expense rows "2026-01-02 · Food" with "JPY 1200.00" and "2026-01-03 · Souvenirs" with "USD 10.00"; `/categories` lists "Souvenirs"; `/settings` field "Rate (1 USD = ? JPY)" holds `150`; the joined trip opens with heading "Italy" and "Joined as Sam." |
| E2E-07 | Existing behaviour is unchanged on the patched release | e2e | The files under `e2e/` | `[guard]` Read every spec file | No call of `.skip(`, `.fixme(`, `.only(` or `.fail(` on `test` or `test.describe` |

## 8. Steps

### Step 1 — A fresh copy installs with no database address, and database commands refuse

- **Tests:** E2E-01, E2E-04, E2E-05
- **Depends on:** none
- **Files:**
  - change `prisma.config.ts`
  - change `.github/workflows/cicd.yml`
  - add `e2e/patched-framework-fresh-install.spec.ts`
  - change `REFERENCE.md`
- **Risk:** high — `prisma.config.ts` decides which database a migration command reaches.
- **Verify:**
  - `npx playwright test e2e/patched-framework-fresh-install.spec.ts -g "E2E-01|E2E-04|E2E-05" --workers=1` → 3 passed
- **Stop-if:** with the config above, `prisma generate` still fails without an address; or the thrown message does not reach the command's output; or the CLI's arguments are not visible to the config in `process.argv`.
- **Notes:** `REFERENCE.md`: in §2, the `prisma.config.ts` paragraph says the `datasource` is given only when an address is set and that database commands refuse without one; in the CI bullets, say that the lint and build job runs with no address.

### Step 2 — The app builds, lints and runs on Next.js 16.5.3 with saved data intact

- **Tests:** E2E-02, E2E-03, E2E-06, E2E-07
- **Depends on:** Step 1
- **Files:**
  - change `package.json`
  - change `package-lock.json`
  - change `e2e/patched-framework-fresh-install.spec.ts`
  - change `REFERENCE.md`
  - change `memories/repo/travel-expense-context.md`
  - change `AGENTS.md`
- **Risk:** high — changes the framework every screen and API route runs on (`package.json`).
- **Verify:**
  - `npx playwright test e2e/patched-framework-fresh-install.spec.ts -g "E2E-02|E2E-03|E2E-06|E2E-07" --workers=1` → 4 passed
  - `npx playwright test --workers=1` → every test passes, none skipped
  - manual: `git diff package.json` shows only the `next` and `eslint-config-next` lines changed
- **Stop-if:** `16.5.3` of either package cannot be installed; or the upgrade needs a change to any other line of `package.json`; or lint, type check, build or an existing test on 16.5.3 needs a change to a file not listed here (including `tsconfig.json`, `eslint.config.mjs` or `next.config.ts`); or `window.next.version` is not set.
- **Notes:** Read the upgrade notes under `node_modules/next/dist/docs/` after installing. `AGENTS.md` is committed only if `next dev` rewrote its managed block. `REFERENCE.md` §2 and the core packet name 16.5.3.
