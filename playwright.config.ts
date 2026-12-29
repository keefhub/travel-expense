import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

// The agents-assemble gate reads this report; unset everywhere else.
const jsonReport = process.env.VERIFY_PLAYWRIGHT_JSON;

// With DATABASE_URL on localhost (CI, or a throwaway Postgres), bring its schema up to date and let the Neon
// driver reach it. Any other database is left alone: migrations there are applied by hand.
const databaseUrl = process.env.DATABASE_URL ?? "";
const databaseHost = URL.canParse(databaseUrl) ? new URL(databaseUrl).hostname : null;
const localDatabase = databaseHost === "localhost" || databaseHost === "127.0.0.1";
const localPostgres = path.resolve(".github/cicd/local-postgres.mjs");

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: jsonReport ? [["list"], ["json", { outputFile: jsonReport }]] : "list",
  use: {
    baseURL: "http://localhost:3000",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: localDatabase ? "npx prisma migrate deploy && npm run dev" : "npm run dev",
    env: localDatabase
      ? { NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --import ${localPostgres}`.trim() }
      : {},
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
