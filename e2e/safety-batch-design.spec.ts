import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import ts from "typescript";
import { STORAGE_KEYS } from "../lib/storage";

// The Boundaries of docs/requirements/safety-batch-design.md. These read files only: no page, no server.

const ROOT = path.resolve(__dirname, "..");
const DESIGN = "docs/requirements/safety-batch-design.md";
const APP_CODE = ["app", "components", "hooks", "lib"];
const SKIPPED = new Set(["node_modules", ".next", ".git", "test-results", "playwright-report"]);

const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");
const exists = (file: string) => existsSync(path.join(ROOT, file));

function filesUnder(dir: string): string[] {
  if (!exists(dir)) return [];
  return readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const file = path.posix.join(dir, entry.name);
    if (entry.isDirectory()) return SKIPPED.has(entry.name) ? [] : filesUnder(file);
    return [file];
  });
}

const sourcesUnder = (...dirs: string[]) =>
  dirs.flatMap(filesUnder).filter((file) => /\.(tsx?|jsx?|mjs|cjs)$/.test(file));

const isClientSide = (file: string) =>
  file.startsWith("components/") ||
  file.startsWith("hooks/") ||
  (file.startsWith("app/") && !file.startsWith("app/api/"));

function parse(file: string): ts.SourceFile {
  return ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true);
}

/** The file's text with every comment blanked out. */
function code(file: string): string {
  const source = parse(file);
  const chars = source.text.split("");
  const visit = (node: ts.Node) => {
    const ranges = [
      ...(ts.getLeadingCommentRanges(source.text, node.pos) ?? []),
      ...(ts.getTrailingCommentRanges(source.text, node.end) ?? []),
    ];
    for (const range of ranges) chars.fill(" ", range.pos, range.end);
    node.getChildren(source).forEach(visit);
  };
  visit(source);
  return chars.join("");
}

/** What the file imports: a repo path without extension for a local module, else the package name. */
function importsOf(file: string): string[] {
  const specifiers: string[] = [];
  const add = (node: ts.Node | undefined) => {
    if (node && ts.isStringLiteralLike(node)) specifiers.push(node.text);
  };
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) add(node.moduleSpecifier);
    else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) add(node.argument.literal);
    else if (ts.isExternalModuleReference(node)) add(node.expression);
    else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword || node.expression.getText() === "require")
    ) {
      add(node.arguments[0]);
    }
    ts.forEachChild(node, visit);
  };
  visit(parse(file));
  return specifiers.map((specifier) => {
    const local = specifier.startsWith("@/")
      ? specifier.slice(2)
      : specifier.startsWith(".")
        ? path.posix.join(path.posix.dirname(file), specifier)
        : null;
    return local === null ? specifier : local.replace(/\.(tsx?|jsx?|mjs|cjs)$/, "").replace(/\/index$/, "");
  });
}

const isPackage = (imported: string, name: string) => imported === name || imported.startsWith(`${name}/`);

/** Every path the design lists under a slice's `Adds:`. */
function designAdds(): Set<string> {
  const adds = new Set<string>();
  let adding = false;
  for (const line of read(DESIGN).split("\n")) {
    const text = line.trim();
    if (text === "Adds:") adding = true;
    else if (adding) {
      const entry = /^- `([^`]+)`$/.exec(text);
      if (entry) adds.add(entry[1]);
      else adding = false;
    }
  }
  return adds;
}

test("DESIGN-B1: `lib/db.ts` is imported only by files under `app/api/`.", () => {
  const rootFiles = readdirSync(ROOT, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(tsx?|jsx?|mjs|cjs)$/.test(entry.name))
    .map((entry) => entry.name);
  const importers = [...rootFiles, ...sourcesUnder(...APP_CODE, "e2e", "prisma", "scripts", ".github")].filter(
    (file) => importsOf(file).includes("lib/db"),
  );

  expect(importers.length).toBeGreaterThan(0);
  expect(importers.filter((file) => !file.startsWith("app/api/"))).toEqual([]);
});

test("DESIGN-B2: No file under `components/` or `hooks/`, and no file under `app/` outside `app/api/`, imports `lib/db`, `@prisma/client`, `lib/tripAccess`, `lib/tripLock` or `lib/tripLedger`.", () => {
  const files = sourcesUnder("app", "components", "hooks").filter(isClientSide);
  const serverOnly = ["lib/db", "lib/tripAccess", "lib/tripLock", "lib/tripLedger"];

  const offenders = files.flatMap((file) =>
    importsOf(file)
      .filter((imported) => serverOnly.includes(imported) || isPackage(imported, "@prisma/client"))
      .map((imported) => `${file} imports ${imported}`),
  );

  expect(files.length).toBeGreaterThan(0);
  expect(offenders).toEqual([]);
});

test("DESIGN-B3: No file under `components/` or `hooks/`, and no file under `app/` outside `app/api/`, calls `fetch(`.", () => {
  const files = sourcesUnder("app", "components", "hooks").filter(isClientSide);

  expect(files.length).toBeGreaterThan(0);
  expect(files.filter((file) => /\bfetch\s*(\?\.)?\(/.test(code(file)))).toEqual([]);
});

test("DESIGN-B4: In `app/`, `components/`, `hooks/` and `lib/`, `localStorage.` is used only in `lib/storage.ts`, `lib/theme.ts` and `app/layout.tsx`, comments aside.", () => {
  const allowed = ["lib/storage.ts", "lib/theme.ts", "app/layout.tsx"];
  const users = sourcesUnder(...APP_CODE).filter((file) => /\blocalStorage\s*(\?\.|\.|\[)/.test(code(file)));

  expect(users).toContain("lib/storage.ts");
  expect(users.filter((file) => !allowed.includes(file))).toEqual([]);
});

test("DESIGN-B5: `STORAGE_KEYS` in `lib/storage.ts` holds exactly the seven keys `trip`, `expenses`, `categories`, `exchangeRates`, `sharedTripLink`, `joinedTrips` and `createdTrips`, with their present values.", () => {
  expect(STORAGE_KEYS).toStrictEqual({
    trip: "travel-expense:trip",
    expenses: "travel-expense:expenses",
    categories: "travel-expense:categories",
    exchangeRates: "travel-expense:exchange-rates",
    sharedTripLink: "travel-expense:shared-trip-link",
    joinedTrips: "travel-expense:joined-trips",
    createdTrips: "travel-expense:created-trips",
  });
});

test("DESIGN-B6: In `app/`, `components/`, `hooks/` and `lib/`, raw SQL (`$queryRaw`, `$executeRaw` or `FOR UPDATE`) appears only in `lib/tripLock.ts`.", () => {
  const lock = "lib/tripLock.ts";
  const files = sourcesUnder(...APP_CODE);

  expect(exists(lock) || designAdds().has(lock)).toBe(true);
  expect(files.length).toBeGreaterThan(0);
  expect(files.filter((file) => file !== lock && /\$queryRaw|\$executeRaw|\bFOR\s+UPDATE\b/i.test(code(file)))).toEqual(
    [],
  );
});

test("DESIGN-B7: The name `clearSharedTripLink` appears only in `lib/storage.ts`, `lib/trip.ts` and `app/trip/new/page.tsx` among the files of `app/`, `components/`, `hooks/` and `lib/`.", () => {
  const allowed = ["lib/storage.ts", "lib/trip.ts", "app/trip/new/page.tsx"];
  const users = sourcesUnder(...APP_CODE).filter((file) => /\bclearSharedTripLink\b/.test(read(file)));

  expect(users).toContain("lib/storage.ts");
  expect(users.filter((file) => !allowed.includes(file))).toEqual([]);
});

test("DESIGN-B8: Every `route.ts` under `app/api/trips/[id]/` and `app/api/join/membership/` names `x-creator-token`, `requireTripMember` or `requireTripCreator`.", () => {
  const routesUnder = (dir: string) => filesUnder(dir).filter((file) => path.posix.basename(file) === "route.ts");
  const tripRoutes = routesUnder("app/api/trips/[id]");
  const membershipRoutes = routesUnder("app/api/join/membership");

  expect(tripRoutes.length).toBeGreaterThan(0);
  if (membershipRoutes.length === 0) {
    expect([...designAdds()]).toContain("app/api/join/membership/[tripId]/route.ts");
  }
  expect(
    [...tripRoutes, ...membershipRoutes].filter(
      (file) => !/x-creator-token|\brequireTripMember\b|\brequireTripCreator\b/.test(code(file)),
    ),
  ).toEqual([]);
});

test("DESIGN-B9: In `app/`, `components/`, `hooks/` and `lib/`, the number 999999999, with or without `_` or `,` between its digits, appears only in `lib/expenses.ts`.", () => {
  const files = APP_CODE.flatMap(filesUnder).filter((file) => !file.endsWith(".ico"));
  const limit = /(?<!\d)9(?:[_,]?9){8}(?![_,]?\d)/;

  expect(files).toContain("lib/expenses.ts");
  expect(files.filter((file) => file !== "lib/expenses.ts" && limit.test(read(file)))).toEqual([]);
});

test("DESIGN-B10: `prisma/migrations/` holds the seven existing migration folders and at most one more, `20261229000000_add_settlement_retry_key`, whose SQL has no `DROP`, `DELETE`, `UPDATE`, `TRUNCATE`, `RENAME` or `SET NOT NULL`.", () => {
  const existing = [
    "20260916041447_init_trip",
    "20260917150532_add_participant",
    "20260917151200_add_participant_trip_index",
    "20260918144506_add_expense_and_expense_share",
    "20260918160954_add_participant_id_snapshots",
    "20260919050519_add_exchange_rate",
    "20260919124924_add_settlement",
  ];
  const added = "20261229000000_add_settlement_retry_key";
  const folders = readdirSync(path.join(ROOT, "prisma/migrations"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

  expect(folders.filter((folder) => folder !== added).sort()).toEqual(existing);
  if (folders.includes(added)) {
    const sql = read(`prisma/migrations/${added}/migration.sql`).replace(/--.*$|\/\*[\s\S]*?\*\//gm, " ");
    expect(sql).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|RENAME|SET\s+NOT\s+NULL)\b/i);
  } else {
    expect([...designAdds()]).toContain(`prisma/migrations/${added}/migration.sql`);
  }
});

test("DESIGN-B11: `package.json` names `next` and `eslint-config-next` at one same exact version, with no range sign.", () => {
  const manifest = JSON.parse(read("package.json")) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const all = { ...manifest.dependencies, ...manifest.devDependencies };

  expect(all["next"]).toMatch(/^\d+\.\d+\.\d+$/);
  expect(all["eslint-config-next"]).toBe(all["next"]);
});

test("DESIGN-B12: None of `lib/tripErrors.ts`, `lib/tripApi.ts`, `lib/tripAccess.ts`, `lib/tripLock.ts`, `lib/tripLedger.ts`, `lib/paymentRetry.ts` and `lib/localDate.ts`, where it exists, imports `lib/storage` or `react`.", () => {
  const modules = [
    "lib/tripErrors.ts",
    "lib/tripApi.ts",
    "lib/tripAccess.ts",
    "lib/tripLock.ts",
    "lib/tripLedger.ts",
    "lib/paymentRetry.ts",
    "lib/localDate.ts",
  ];
  const adds = designAdds();

  expect(modules.filter((file) => !exists(file) && !adds.has(file))).toEqual([]);
  expect(
    modules
      .filter(exists)
      .flatMap((file) =>
        importsOf(file)
          .filter((imported) => imported === "lib/storage" || isPackage(imported, "react"))
          .map((imported) => `${file} imports ${imported}`),
      ),
  ).toEqual([]);
});
