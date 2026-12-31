import { execFile, execFileSync, spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";

// Real commands in a copy of the repo that has no .env.local, no node_modules and no build output.

const ROOT = path.resolve(__dirname, "..");
const MINUTES = 60_000;
const REFUSAL =
  "DATABASE_URL is not set. Set it to the database address before running this command. No database was changed.";

const copies: string[] = [];

test.afterAll(() => {
  for (const copy of copies.splice(0)) rmSync(copy, { recursive: true, force: true });
});

/** Tracked files, plus untracked ones that are not ignored, in a new temporary folder. */
function freshCopy(): string {
  const copy = mkdtempSync(path.join(tmpdir(), "fresh-copy-"));
  copies.push(copy);
  const files = execFileSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    {
      cwd: ROOT,
      encoding: "utf8",
    }
  )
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
    if (/^(npm_package_|npm_lifecycle_|npm_config_local_prefix$|INIT_CWD$|DATABASE_URL$)/.test(key))
      delete env[key];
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
      }
    );
  });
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
  const server = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "-p", String(port)],
    {
      cwd: copy,
      env: cleanEnv(),
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    }
  );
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

/** A database change in the copy, which never gets as far as a database. */
const migrate = (copy: string, databaseUrl?: string) =>
  run(copy, "npx", ["prisma", "migrate", "deploy"], databaseUrl);

test("a fresh copy installs, refuses a database change without an address, builds and runs", async ({
  page,
}) => {
  test.setTimeout(10 * MINUTES);
  const copy = freshCopy();
  const envFile = path.join(copy, ".env.local");
  expect(existsSync(envFile)).toBe(false);
  expect(existsSync(path.join(copy, "node_modules"))).toBe(false);

  await test.step("installs with no database address", async () => {
    const install = await run(copy, "npm", ["ci"]);
    expect(install.code, install.output).toBe(0);
  });

  await test.step("typechecks with no database address", async () => {
    const typecheck = await run(copy, "npm", ["run", "typecheck"]);
    expect(typecheck.code, typecheck.output).toBe(0);
  });

  await test.step("refuses a database change with no address or a blank one", async () => {
    for (const address of [undefined, "   "]) {
      const refused = await migrate(copy, address);
      expect(refused.code, refused.output).not.toBe(0);
      expect(refused.output).toContain(REFUSAL);
      expect(refused.output).not.toContain("Applying migration");
      expect(refused.output).not.toContain('Datasource "db"');
    }
  });

  await test.step("uses the address in .env.local", async () => {
    writeFileSync(envFile, 'DATABASE_URL="postgresql://u:p@127.0.0.1:1/x"\n');
    const fromFile = await migrate(copy);
    rmSync(envFile);
    expect(fromFile.code, fromFile.output).not.toBe(0);
    expect(fromFile.output).toContain("127.0.0.1:1");
    expect(fromFile.output).not.toContain(REFUSAL);
  });

  await test.step("builds and runs with no database address", async () => {
    const build = await run(copy, "npm", ["run", "build"]);
    expect(build.code, build.output).toBe(0);
    const app = await startBuiltApp(copy);
    try {
      await page.goto(`${app.url}/`);
      await expect(page.getByLabel("Destination country")).toBeVisible();
      await expect(page.getByRole("button", { name: "Start tracking" })).toBeVisible();
    } finally {
      await app.stop();
    }
  });
});
