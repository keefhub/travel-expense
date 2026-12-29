# Patched Next.js And A Clean Fresh Install — Impact

> Spec: [spec.md](spec.md). Date: 2026-12-29.

## Files

| Path | Class | Verified | Callers affected | Why |
| ---- | ----- | -------- | ---------------- | --- |
| `prisma.config.ts` | change | opened | Prisma CLI only: `postinstall`, `build`, `playwright.config.ts` web server (`migrate deploy`), CI | `env("DATABASE_URL")` stops `prisma generate` with no address |
| `package.json` | change | opened | every page, route and test | the upgrade |
| `package-lock.json` | change | listed | `npm ci` everywhere, Vercel | the upgrade |
| `.github/workflows/cicd.yml` | change | opened | the `verify`, `migrations`, `e2e` jobs | the workflow sets an address for every job, hiding the fault |
| `REFERENCE.md` | change | searched for `16.3`, `DATABASE_URL` | none | states the version and the config shape |
| `memories/repo/travel-expense-context.md` | change | opened | subagent packets | states 16.3.3 |
| `AGENTS.md` | change | opened | none | `next dev` may rewrite its managed block |
| `e2e/patched-framework-fresh-install.spec.ts` | add | `e2e/` listed; path is free | none | the new tests |
| `lib/db.ts` | read-only | opened; imported by the 11 API routes | none | reads the address itself; unchanged |
| `playwright.config.ts` | read-only | opened | none | a blank address is already treated as not local |
| `e2e/safety-batch-design.spec.ts` | read-only | opened | none | B11 already requires one exact version for both packages |
| `eslint.config.mjs`, `tsconfig.json`, `next.config.ts` | read-only | listed | none | expected unchanged; Step 2 stops if not |
| `.claude/skills/writing-plans/SKILL.md`, `.claude/skills/writing-plans/references/PLAN-TEMPLATES.md` | don't-touch | searched for `16.3` | none | pipeline skill text still names 16.3.3; outside this slice, left as is |
| `vercel.json`, `.github/cicd/local-postgres.mjs`, `.env.local.example` | don't-touch | opened or searched | none | deploy and test plumbing, unaffected |

## Safety facts

| Change | Safety fact | Level reached (1–5) | Proof |
| ------ | ----------- | ------------------- | ----- |
| Config with no `datasource` | A command that needs a database refuses rather than falling back to any address | 2 | `node_modules/prisma/build/cli.js:342`: the check throws "The `datasource.url` property is required in your Prisma config file when using …" when `datasource.url` is not a string |
| Config throws for database commands | The thrown text is shown, and `process.argv` holds the command words when the config loads | 2 | `node_modules/prisma/build/cli.js:5663`: a config-load failure message includes the thrown error, and the config loads inside the CLI process, so `process.argv` holds the command words. Not run; Step 1 Stop-if |
| Config with no `datasource` | `prisma generate` succeeds with no address | 1, unproven (running the CLI was not permitted in this session) | Step 1 Stop-if; E2E-01 |
| Build with no address | Importing `lib/db.ts` during the build opens no connection | 2 | `lib/db.ts:8`; `node_modules/@prisma/adapter-neon/dist/index.js:695`: the pool is created only in `connect()`. E2E-02 observes it |
| Upgrade to 16.5.3 | Lint, type check, build and the suite pass with no source change | 1, unproven (the release could not be read or installed here) | Step 2 Stop-if |
| Upgrade | Saved local data is read by app code only, which does not change | 3 | `lib/storage.ts` reads each key with `JSON.parse`; no file under `lib/` changes. E2E-06 observes it |

**Risks**

- A developer's migration command reaches no database because the address is blank: it now says so (D3, E2E-04, E2E-05). Low × low.
- `.env.local` stops being read before the address is checked, so a developer with an address is refused: E2E-05 (b). Low × medium.
- A new lint rule or type change in 16.5.3 fails on current code: medium × low; Step 2 Stop-if.
- 16.5.3 changes navigation or rendering behaviour that the suite does not cover: low × medium; the full suite in Step 2 and E2E-06.
- The fresh-copy tests need the package registry, GitHub (`agents-assemble`) and Google Fonts (`next build`, through `next/font/google` in `app/layout.tsx`) and take minutes: in an offline run they fail. Accepted (story assumption 10).
- Vercel builds run with the address set, so `generate && next build` there is unaffected (`package.json` `build`, `vercel.json`).

**Cleared**

- No test is currently skipped or focused: a search of `e2e/` for `test.skip|fixme|only|fail` found nothing.
- The CI `migrations` job's `--from-config-datasource` still gets an address (spec Contract, CI).

**Before merge**: an install, type check and build of a fresh copy with no address (E2E-01, E2E-02), and the whole suite (Step 2 Verify).
