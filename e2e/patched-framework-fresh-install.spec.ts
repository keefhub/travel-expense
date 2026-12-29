import { execFile, execFileSync, spawn } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

// docs/features/patched-framework-fresh-install: real commands in a copy of the repo that has no
// .env.local, no node_modules and no build output; then the app itself on the patched release.

const ROOT = path.resolve(__dirname, "..");
const MINUTES = 60_000;
const RELEASE = "16.5.3";
const REFUSAL =
  "DATABASE_URL is not set. Set it to the database address before running this command. No database was changed.";

// One worker, in order, so one install serves several tests; a failure does not skip the others.
test.describe.configure({ mode: "default", timeout: 10 * MINUTES });

const copies: string[] = [];
let installedCopy: string | undefined;

test.afterAll(() => {
  for (const copy of copies.splice(0)) rmSync(copy, { recursive: true, force: true });
  installedCopy = undefined;
});

/** Tracked files, plus untracked ones that are not ignored, in a new temporary folder. */
function freshCopy(): string {
  const copy = mkdtempSync(path.join(tmpdir(), "fresh-copy-"));
  copies.push(copy);
  const files = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
    cwd: ROOT,
    encoding: "utf8",
  })
    .split("\0")
    .filter((file) => file && existsSync(path.join(ROOT, file)));
  for (const file of files) {
    mkdirSync(path.dirname(path.join(copy, file)), { recursive: true });
    copyFileSync(path.join(ROOT, file), path.join(copy, file));
  }
  return copy;
}

/** This process's environment without the database address and without anything pointing back at the repo. */
function cleanEnv(databaseUrl?: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^(npm_package_|npm_lifecycle_|npm_config_local_prefix$|INIT_CWD$|DATABASE_URL$)/.test(key)) delete env[key];
  }
  env.PATH = (env.PATH ?? "")
    .split(path.delimiter)
    .filter((entry) => !entry.startsWith(ROOT))
    .join(path.delimiter);
  if (databaseUrl !== undefined) env.DATABASE_URL = databaseUrl;
  return env;
}

/** Runs a command in the copy; `output` is stdout and stderr together. */
function run(copy: string, command: string, args: string[], databaseUrl?: string) {
  return new Promise<{ code: number; output: string }>((resolve) => {
    execFile(
      command,
      args,
      { cwd: copy, env: cleanEnv(databaseUrl), maxBuffer: 20 * 1024 * 1024, timeout: 5 * MINUTES },
      (error, stdout, stderr) => {
        const code = error ? (typeof error.code === "number" ? error.code : 1) : 0;
        resolve({ code, output: `${stdout}${stderr}` });
      },
    );
  });
}

/**
 * A fresh copy with its packages installed. The install here is only setup, so it is given an address nothing
 * listens on: whether an install works without one is E2E-01's to prove.
 */
async function installed(): Promise<string> {
  if (installedCopy) return installedCopy;
  const copy = freshCopy();
  const install = await run(copy, "npm", ["ci"], "postgresql://u:p@127.0.0.1:1/x");
  expect(install.code, install.output).toBe(0);
  installedCopy = copy;
  return copy;
}

/** The release the running app reports about itself. */
function reportedRelease(page: Page): Promise<string | undefined> {
  return page.evaluate(() => (window as Window & { next?: { version?: string } }).next?.version);
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, () => {
      const address = probe.address();
      probe.close(() => {
        if (address && typeof address === "object") resolve(address.port);
        else reject(new Error("No free port."));
      });
    });
  });
}

/** `next start` on the copy's build, on a free port, with no database address. */
async function startBuiltApp(copy: string) {
  const port = await freePort();
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], {
    cwd: copy,
    env: cleanEnv(),
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  server.stdout.on("data", (chunk: Buffer) => (output += chunk.toString()));
  server.stderr.on("data", (chunk: Buffer) => (output += chunk.toString()));
  const exited = new Promise<void>((resolve) => server.once("exit", () => resolve()));
  const stop = async () => {
    if (server.pid !== undefined && server.exitCode === null && server.signalCode === null) {
      process.kill(-server.pid, "SIGKILL");
      await exited;
    }
  };
  const url = `http://localhost:${port}`;
  try {
    await expect(async () => {
      expect((await fetch(url)).status, output).toBe(200);
    }).toPass({ timeout: MINUTES });
  } catch (error) {
    await stop();
    throw error;
  }
  return { url, stop };
}

test("E2E-01: a fresh copy installs and typechecks with no database address", async () => {
  const copy = freshCopy();
  expect(existsSync(path.join(copy, ".env.local"))).toBe(false);
  expect(existsSync(path.join(copy, "node_modules"))).toBe(false);

  const install = await run(copy, "npm", ["ci"]);
  expect(install.code, install.output).toBe(0);
  const typecheck = await run(copy, "npm", ["run", "typecheck"]);
  expect(typecheck.code, typecheck.output).toBe(0);

  installedCopy = copy;
});

test("E2E-04: a database change is refused when no database address is set", async () => {
  const copy = await installed();
  expect(existsSync(path.join(copy, ".env.local"))).toBe(false);

  const deploy = await run(copy, "npx", ["prisma", "migrate", "deploy"]);

  expect(deploy.code, deploy.output).not.toBe(0);
  expect(deploy.output).toContain(REFUSAL);
  expect(deploy.output).not.toContain("Applying migration");
  expect(deploy.output).not.toContain('Datasource "db"');
});

test("E2E-05: a blank address is refused, and an address from .env.local is used", async () => {
  const copy = await installed();

  const blank = await run(copy, "npx", ["prisma", "migrate", "deploy"], "   ");
  expect(blank.code, blank.output).not.toBe(0);
  expect(blank.output).toContain(REFUSAL);

  const envFile = path.join(copy, ".env.local");
  writeFileSync(envFile, 'DATABASE_URL="postgresql://u:p@127.0.0.1:1/x"\n');
  try {
    const fromFile = await run(copy, "npx", ["prisma", "migrate", "deploy"]);
    expect(fromFile.code, fromFile.output).not.toBe(0);
    expect(fromFile.output).toContain("127.0.0.1:1");
    expect(fromFile.output).not.toContain(REFUSAL);
  } finally {
    rmSync(envFile, { force: true });
  }
});

test("E2E-02: the app builds and runs on the patched release with no database address", async ({ page }) => {
  const copy = await installed();
  expect(existsSync(path.join(copy, ".env.local"))).toBe(false);

  const build = await run(copy, "npm", ["run", "build"]);
  expect(build.code, build.output).toBe(0);

  const app = await startBuiltApp(copy);
  try {
    await page.addInitScript(() => {
      window.localStorage.setItem(
        "travel-expense:trip",
        JSON.stringify({ destinationCountry: "Japan", currency: "JPY", startDate: "2026-01-01", endDate: "2026-01-10" }),
      );
    });
    await page.goto(`${app.url}/`);

    await expect(page.getByRole("heading", { name: "Home", exact: true })).toBeVisible();
    await expect(page.getByText("Trip to Japan (2026-01-01 to 2026-01-10, 10 days)")).toBeVisible();
    expect(await reportedRelease(page)).toBe(RELEASE);
  } finally {
    await app.stop();
  }
});

test("E2E-03: lint passes on the patched lint rules", async () => {
  const copy = await installed();

  const lint = await run(copy, "npm", ["run", "lint"]);

  expect(lint.code, lint.output).toBe(0);
  const installedRules = JSON.parse(
    readFileSync(path.join(copy, "node_modules", "eslint-config-next", "package.json"), "utf8"),
  ) as { version: string };
  expect(installedRules.version).toBe(RELEASE);
});

/** A traveller's browser storage, keyed as the app keys it, including a shared trip made and joined now. */
async function savedBrowserData(request: APIRequestContext) {
  const created = await request.post("/api/trips", {
    data: { destinationCountry: "Italy", currency: "EUR", startDate: "2026-03-01", endDate: "2026-03-10" },
  });
  expect(created.ok(), await created.text()).toBe(true);
  const link = (await created.json()) as { id: string; shareToken: string };
  const joinedResponse = await request.post(`/api/join/${link.shareToken}`, { data: { name: "Sam" } });
  expect(joinedResponse.ok(), await joinedResponse.text()).toBe(true);
  const joined = (await joinedResponse.json()) as {
    participantId: string;
    participantToken: string;
    trip: Record<string, string>;
  };

  return {
    "travel-expense:trip": {
      destinationCountry: "Japan",
      currency: "JPY",
      startDate: "2026-01-01",
      endDate: "2026-01-10",
      budget: 100000,
    },
    "travel-expense:expenses": [
      {
        id: "saved-food",
        amount: 1200,
        currency: "JPY",
        category: "Food",
        date: "2026-01-02",
        paymentMethod: "Cash",
        location: "Tokyo",
      },
      {
        id: "saved-souvenirs",
        amount: 10,
        currency: "USD",
        category: "Souvenirs",
        date: "2026-01-03",
        paymentMethod: "Cash",
        location: "Tokyo",
      },
    ],
    "travel-expense:categories": [{ name: "Souvenirs", isDefault: false }],
    "travel-expense:exchange-rates": [{ currency: "USD", rate: 150 }],
    "travel-expense:joined-trips": [
      {
        tripId: link.id,
        shareToken: link.shareToken,
        participantId: joined.participantId,
        participantToken: joined.participantToken,
        participantName: "Sam",
        trip: joined.trip,
      },
    ],
  };
}

test("E2E-06: a traveller's saved data still loads after the upgrade", async ({ page, request }) => {
  const saved = await savedBrowserData(request);
  // Seeded once only: later page loads must read what the app left in storage.
  await page.addInitScript((data) => {
    if (window.sessionStorage.getItem("seeded")) return;
    for (const [key, value] of Object.entries(data)) window.localStorage.setItem(key, JSON.stringify(value));
    window.sessionStorage.setItem("seeded", "yes");
  }, saved);

  const expectHome = async () => {
    await expect(page.getByText("JPY 2700.00", { exact: true })).toBeVisible();
    await expect(page.getByText("Budget: JPY 100000.00")).toBeVisible();
    await expect(page.getByText("Remaining: JPY 97300.00")).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: "2026-01-02 · Food" })).toContainText("JPY 1200.00");
    await expect(page.getByRole("listitem").filter({ hasText: "2026-01-03 · Souvenirs" })).toContainText("USD 10.00");
  };

  await page.goto("/");
  await expectHome();

  await page.goto("/categories");
  await expect(page.getByRole("listitem").filter({ hasText: "Souvenirs" })).toBeVisible();

  await page.goto("/settings");
  await expect(page.getByLabel("Rate (1 USD = ? JPY)")).toHaveValue("150");

  await page.goto("/");
  await expectHome();
  await page.getByRole("button", { name: "Switch trip" }).click();
  await page.getByRole("link", { name: "Italy — Joined" }).click();
  await expect(page.getByRole("heading", { name: "Italy", exact: true })).toBeVisible();
  await expect(page.getByText("Joined as Sam.")).toBeVisible();

  expect(await reportedRelease(page)).toBe(RELEASE);
});

test("E2E-07 [guard]: no spec file skips, focuses or expects a failure", async () => {
  const specs = readdirSync(__dirname, { recursive: true, encoding: "utf8" }).filter((file) =>
    file.endsWith(".spec.ts"),
  );
  expect(specs.length).toBeGreaterThan(1);

  const forbidden = /\btest(?:\s*\.\s*\w+)*\s*\.\s*(?:skip|fixme|only|fail)\s*\(/;
  const offenders = specs.filter((file) => forbidden.test(readFileSync(path.join(__dirname, file), "utf8")));
  expect(offenders).toEqual([]);
});
