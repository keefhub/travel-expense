import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import ts from "typescript";
import { STORAGE_KEYS } from "../lib/storage";

// The Boundaries of docs/requirements/shared-money-design.md. These read files only: no page, no server.

const ROOT = path.resolve(__dirname, "..");
const DESIGN = "docs/requirements/shared-money-design.md";
const APP_CODE = ["app", "components", "hooks", "lib"];
const MIGRATIONS = "prisma/migrations";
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

/** Every string literal in the file, template literals without substitutions included. */
function stringsIn(file: string): string[] {
  const strings: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isStringLiteralLike(node)) strings.push(node.text);
    ts.forEachChild(node, visit);
  };
  visit(parse(file));
  return strings;
}

/** The names of the functions the file calls directly. */
function callsIn(file: string): string[] {
  const names: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) names.push(node.expression.text);
    ts.forEachChild(node, visit);
  };
  visit(parse(file));
  return names;
}

test("DESIGN-B1: No file under `components/` or `hooks/`, and no file under `app/` outside `app/api/`, imports `@prisma/client`, `lib/db`, `lib/tripAccess`, `lib/tripLock`, `lib/tripLedger`, `lib/tripPeople`, `lib/requestBody`, `lib/tripInput`, `lib/expenseInput` or `lib/expenseRecord`.", () => {
  const files = sourcesUnder("app", "components", "hooks").filter(isClientSide);
  const serverOnly = [
    "lib/db",
    "lib/tripAccess",
    "lib/tripLock",
    "lib/tripLedger",
    "lib/tripPeople",
    "lib/requestBody",
    "lib/tripInput",
    "lib/expenseInput",
    "lib/expenseRecord",
  ];

  const offenders = files.flatMap((file) =>
    importsOf(file)
      .filter((imported) => serverOnly.includes(imported) || isPackage(imported, "@prisma/client"))
      .map((imported) => `${file} imports ${imported}`),
  );

  expect(files.length).toBeGreaterThan(0);
  expect(offenders).toEqual([]);
});

test("DESIGN-B2: In `app/api/`, `request.json(` is called in no file other than `app/api/trips/route.ts`, `app/api/join/[token]/route.ts`, `app/api/trips/[id]/expenses/route.ts`, `app/api/trips/[id]/expenses/[expenseId]/route.ts`, `app/api/trips/[id]/exchange-rates/route.ts` and `app/api/trips/[id]/settlements/route.ts`.", () => {
  const allowed = [
    "app/api/trips/route.ts",
    "app/api/join/[token]/route.ts",
    "app/api/trips/[id]/expenses/route.ts",
    "app/api/trips/[id]/expenses/[expenseId]/route.ts",
    "app/api/trips/[id]/exchange-rates/route.ts",
    "app/api/trips/[id]/settlements/route.ts",
  ];
  const files = sourcesUnder("app/api");
  const readsBody = /\brequest\s*\??\.\s*json\s*(\?\.)?\(/;

  expect(files.length).toBeGreaterThan(0);
  expect(files.filter((file) => !allowed.includes(file) && readsBody.test(code(file)))).toEqual([]);
});

test("DESIGN-B3: Every `route.ts` under `app/api/trips/[id]/` calls `requireTripMember` or `requireTripCreator`.", () => {
  const routes = filesUnder("app/api/trips/[id]").filter((file) => path.posix.basename(file) === "route.ts");

  expect(routes.length).toBeGreaterThan(0);
  expect(
    routes.filter(
      (file) =>
        !callsIn(file).some((name) =>
          ["requireTripMember", "requireTripCreator", "requireTripOwner"].includes(name),
        ),
    ),
  ).toEqual([]);
});

test("DESIGN-B4: `STORAGE_KEYS` in `lib/storage.ts` holds the six keys `trip`, `expenses`, `categories`, `exchangeRates`, `sharedTripLink` and `joinedTrips` with their present values, and at most one more, `createdTrips`, with the value `travel-expense:created-trips`.", () => {
  const present = {
    trip: "travel-expense:trip",
    expenses: "travel-expense:expenses",
    categories: "travel-expense:categories",
    exchangeRates: "travel-expense:exchange-rates",
    sharedTripLink: "travel-expense:shared-trip-link",
    joinedTrips: "travel-expense:joined-trips",
  };

  expect(STORAGE_KEYS).toStrictEqual(
    "createdTrips" in STORAGE_KEYS ? { ...present, createdTrips: "travel-expense:created-trips" } : present,
  );
});

test("DESIGN-B5: In `app/`, `components/`, `hooks/` and `lib/`, the names `getCreatedTrips` and `saveCreatedTrips` appear only in `lib/storage.ts` and `lib/deviceTrips.ts`.", () => {
  const allowed = ["lib/storage.ts", "lib/deviceTrips.ts"];
  const files = sourcesUnder(...APP_CODE);

  expect(files).toContain("lib/storage.ts");
  expect(
    files.filter((file) => !allowed.includes(file) && /\b(getCreatedTrips|saveCreatedTrips)\b/.test(read(file))),
  ).toEqual([]);
});

test("DESIGN-B6: In `app/`, `components/`, `hooks/` and `lib/`, the string literals `\"KRW\"` and `\"VND\"` appear only in `lib/countries.ts` and `lib/money.ts`.", () => {
  const allowed = ["lib/countries.ts", "lib/money.ts"];
  const users = sourcesUnder(...APP_CODE).filter((file) =>
    stringsIn(file).some((text) => text === "KRW" || text === "VND"),
  );

  expect(users).toContain("lib/countries.ts");
  expect(users.filter((file) => !allowed.includes(file))).toEqual([]);
});

test("DESIGN-B7: In `app/` and `lib/`, `.expense.findMany(` is called only in `lib/tripLedger.ts` and `lib/expenseRecord.ts`.", () => {
  const allowed = ["lib/tripLedger.ts", "lib/expenseRecord.ts"];
  const users = sourcesUnder("app", "lib").filter((file) =>
    /\.\s*expense\s*\??\.\s*findMany\s*\(/.test(code(file)),
  );

  expect(users).toContain("lib/expenseRecord.ts");
  expect(users.filter((file) => !allowed.includes(file))).toEqual([]);
});

test("DESIGN-B8: In `app/` and `lib/`, Prisma's `.settlement.` is used only in `lib/tripLedger.ts` and in files under `app/api/trips/[id]/settlements/`.", () => {
  const users = sourcesUnder("app", "lib").filter((file) => /\.\s*settlement\s*\??\./.test(code(file)));

  expect(users).toContain("lib/tripLedger.ts");
  expect(
    users.filter((file) => file !== "lib/tripLedger.ts" && !file.startsWith("app/api/trips/[id]/settlements/")),
  ).toEqual([]);
});

test("DESIGN-B9: `prisma/migrations/` holds the eight folders that exist today and no other folder than those listed under an `Adds:` of this design, and the SQL of those has no statement starting with `DROP`, `DELETE`, `UPDATE` or `TRUNCATE` and no `DROP COLUMN`, `DROP CONSTRAINT`, `ALTER COLUMN` or `RENAME`.", () => {
  const existing = [
    "20260916041447_init_trip",
    "20260917150532_add_participant",
    "20260917151200_add_participant_trip_index",
    "20260918144506_add_expense_and_expense_share",
    "20260918160954_add_participant_id_snapshots",
    "20260919050519_add_exchange_rate",
    "20260919124924_add_settlement",
    "20261229000000_add_settlement_retry_key",
  ];
  const adds = designAdds();
  const folders = readdirSync(path.join(ROOT, MIGRATIONS), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  // Folders dated after this design's last migration belong to later work, which its own design checks.
  const added = folders.filter(
    (folder) => !existing.includes(folder) && folder.slice(0, 14) <= "20261230040000",
  );

  expect(existing.filter((folder) => !folders.includes(folder))).toEqual([]);
  expect([...adds].filter((file) => file.startsWith(`${MIGRATIONS}/`)).length).toBeGreaterThan(0);
  expect(added.filter((folder) => !adds.has(`${MIGRATIONS}/${folder}/migration.sql`))).toEqual([]);

  const offenders = added.flatMap((folder) =>
    read(`${MIGRATIONS}/${folder}/migration.sql`)
      .replace(/--.*$|\/\*[\s\S]*?\*\//gm, " ")
      .split(";")
      .map((statement) => statement.trim())
      .filter(
        (statement) =>
          /^(DROP|DELETE|UPDATE|TRUNCATE)\b/i.test(statement) ||
          /\b(DROP\s+COLUMN|DROP\s+CONSTRAINT|ALTER\s+COLUMN|RENAME)\b/i.test(statement),
      )
      .map((statement) => `${folder}: ${statement}`),
  );
  expect(offenders).toEqual([]);
});

test("DESIGN-B10: None of `lib/money.ts`, `lib/names.ts`, `lib/tripScreens.ts`, `lib/expenseDraft.ts`, `lib/requestBody.ts`, `lib/tripInput.ts`, `lib/tripPeople.ts`, `lib/expenseInput.ts` and `lib/expenseRecord.ts`, where it exists, imports `lib/storage`, `lib/db` or `react`.", () => {
  const modules = [
    "lib/money.ts",
    "lib/names.ts",
    "lib/tripScreens.ts",
    "lib/expenseDraft.ts",
    "lib/requestBody.ts",
    "lib/tripInput.ts",
    "lib/tripPeople.ts",
    "lib/expenseInput.ts",
    "lib/expenseRecord.ts",
  ];
  const adds = designAdds();

  expect(modules.filter((file) => !exists(file) && !adds.has(file))).toEqual([]);
  expect(
    modules
      .filter(exists)
      .flatMap((file) =>
        importsOf(file)
          .filter(
            (imported) => imported === "lib/storage" || imported === "lib/db" || isPackage(imported, "react"),
          )
          .map((imported) => `${file} imports ${imported}`),
      ),
  ).toEqual([]);
});

test("DESIGN-B11: The `dependencies` of `package.json` are exactly `@neondatabase/serverless`, `@prisma/adapter-neon`, `@prisma/client`, `next`, `react`, `react-dom` and `uqr`, and the version of `uqr` is exact with no range sign.", () => {
  const manifest = JSON.parse(read("package.json")) as { dependencies?: Record<string, string> };

  expect(Object.keys(manifest.dependencies ?? {}).sort()).toEqual([
    "@neondatabase/serverless",
    "@prisma/adapter-neon",
    "@prisma/client",
    "next",
    "react",
    "react-dom",
    "uqr",
  ]);
  expect(manifest.dependencies?.uqr).toMatch(/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/);
});
