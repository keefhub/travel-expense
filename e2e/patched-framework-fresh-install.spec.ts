import { execFile, execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";

// docs/features/patched-framework-fresh-install: real commands in a copy of the repo that has no
// .env.local, no node_modules and no build output. No page, no server.

const ROOT = path.resolve(__dirname, "..");
const MINUTES = 60_000;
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
