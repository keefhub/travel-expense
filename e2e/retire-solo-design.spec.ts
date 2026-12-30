import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import ts from "typescript";
import { STORAGE_KEYS } from "../lib/storage";

// The Boundaries of docs/requirements/retire-solo-design.md. These read files only: no page, no server.

const ROOT = path.resolve(__dirname, "..");
const DESIGN = "docs/requirements/retire-solo-design.md";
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

/** The names of the functions called anywhere inside the file's exported `method` handler, or null without one. */
function callsInHandler(file: string, method: string): string[] | null {
  let handler: ts.Node | undefined;
  for (const statement of parse(file).statements) {
    const exported =
      ts.canHaveModifiers(statement) &&
      ts.getModifiers(statement)?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword);
    if (!exported) continue;
    if (ts.isFunctionDeclaration(statement) && statement.name?.text === method) handler = statement;
    if (ts.isVariableStatement(statement)) {
      handler = statement.declarationList.declarations.find((one) => one.name.getText() === method) ?? handler;
    }
  }
  if (!handler) return null;

  const names: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) names.push(node.expression.text);
    ts.forEachChild(node, visit);
  };
  visit(handler);
  return names;
}

/** Every file among `files` whose code, comments aside, matches `pattern`. */
const matching = (files: string[], pattern: RegExp) => files.filter((file) => pattern.test(code(file)));

const outside = (files: string[], allowed: string[]) => files.filter((file) => !allowed.includes(file));

/** Whether the file reads `navigator.share` or `navigator.canShare`, however it spells the access. */
function usesShareMenu(file: string): boolean {
  let used = false;
  const isNavigator = (node: ts.Expression) => /(^|\.)navigator[!)]*$/.test(node.getText());
  const isShare = (name: string) => name === "share" || name === "canShare";
  const visit = (node: ts.Node) => {
    if (ts.isPropertyAccessExpression(node)) {
      used ||= isNavigator(node.expression) && isShare(node.name.text);
    } else if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression)) {
      used ||= isNavigator(node.expression) && isShare(node.argumentExpression.text);
    } else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.InKeyword) {
      used ||= isNavigator(node.right) && ts.isStringLiteralLike(node.left) && isShare(node.left.text);
    } else if (ts.isVariableDeclaration(node) && ts.isObjectBindingPattern(node.name) && node.initializer) {
      used ||=
        isNavigator(node.initializer) &&
        node.name.elements.some((element) => isShare((element.propertyName ?? element.name).getText()));
    }
    ts.forEachChild(node, visit);
  };
  visit(parse(file));
  return used;
}

test("DESIGN-B1: No file under `components/` or `hooks/`, and no file under `app/` outside `app/api/`, imports `@prisma/client`, `lib/db`, `lib/tripAccess`, `lib/tripLock`, `lib/tripLedger`, `lib/tripPeople`, `lib/requestBody`, `lib/tripInput`, `lib/expenseInput`, `lib/expenseRecord` or `lib/categoryRecord`.", () => {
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
    "lib/categoryRecord",
  ];

  const offenders = files.flatMap((file) =>
    importsOf(file)
      .filter((imported) => serverOnly.includes(imported) || isPackage(imported, "@prisma/client"))
      .map((imported) => `${file} imports ${imported}`),
  );

  expect(files.length).toBeGreaterThan(0);
  expect(offenders).toEqual([]);
});

test("DESIGN-B2: Every `route.ts` under `app/api/trips/[id]/` and `app/api/join/membership/` calls `requireTripMember`, `requireTripCreator` or `requireTripOwner`.", () => {
  const guards = ["requireTripMember", "requireTripCreator", "requireTripOwner"];
  const routes = ["app/api/trips/[id]", "app/api/join/membership"].map((dir) =>
    filesUnder(dir).filter((file) => path.posix.basename(file) === "route.ts"),
  );

  expect(routes.map((found) => found.length > 0)).toEqual([true, true]);
  expect(routes.flat().filter((file) => !callsIn(file).some((name) => guards.includes(name)))).toEqual([]);
});

test("DESIGN-B3: In `app/api/`, the name `creatorToken` appears only in `app/api/trips/route.ts`, and in `app/` and `lib/` the string `x-creator-token` appears only in `lib/tripAccess.ts` and `lib/tripApi.ts`.", () => {
  const tokenUsers = matching(sourcesUnder("app/api"), /\bcreatorToken\b/);
  const headerUsers = matching(sourcesUnder("app", "lib"), /x-creator-token/i);

  expect(tokenUsers).toContain("app/api/trips/route.ts");
  expect(outside(tokenUsers, ["app/api/trips/route.ts"])).toEqual([]);
  expect(headerUsers).toContain("lib/tripAccess.ts");
  expect(outside(headerUsers, ["lib/tripAccess.ts", "lib/tripApi.ts"])).toEqual([]);
});

test("DESIGN-B4: In `app/`, `components/`, `hooks/` and `lib/`, the name `founderLeft` appears only in `lib/tripAccess.ts`, `lib/tripPeople.ts` and `app/api/trips/[id]/participants/[participantId]/route.ts`.", () => {
  const allowed = [
    "lib/tripAccess.ts",
    "lib/tripPeople.ts",
    "app/api/trips/[id]/participants/[participantId]/route.ts",
  ];
  const files = sourcesUnder(...APP_CODE);

  expect(files).toEqual(expect.arrayContaining(allowed));
  expect(outside(matching(files, /\bfounderLeft\b/), allowed)).toEqual([]);
});

test("DESIGN-B5: In `app/` and `lib/`, Prisma's `.tripCategory.` is used only in `lib/categoryRecord.ts`.", () => {
  const files = sourcesUnder("app", "lib");

  expect(files.length).toBeGreaterThan(0);
  expect(outside(matching(files, /\.\s*tripCategory\s*\??\./), ["lib/categoryRecord.ts"])).toEqual([]);
});

test("DESIGN-B6: `STORAGE_KEYS` in `lib/storage.ts` holds exactly the seven keys `trip`, `expenses`, `categories`, `exchangeRates`, `sharedTripLink`, `joinedTrips` and `createdTrips`, with their present values.", () => {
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

test("DESIGN-B7: In `app/`, `components/`, `hooks/` and `lib/`, the name `removeSharedTripLink` appears only in `lib/storage.ts` and `lib/deviceTrips.ts`, and the name `removeSoloData` only in `lib/storage.ts` and `lib/oldTrip.ts`.", () => {
  const files = sourcesUnder(...APP_CODE);

  expect(files).toContain("lib/storage.ts");
  expect(
    outside(matching(files, /\bremoveSharedTripLink\b/), ["lib/storage.ts", "lib/deviceTrips.ts"]),
  ).toEqual([]);
  expect(outside(matching(files, /\bremoveSoloData\b/), ["lib/storage.ts", "lib/oldTrip.ts"])).toEqual([]);
});

test("DESIGN-B8: `prisma/migrations/` holds the thirteen folders that exist today and no other folder than those listed under an `Adds:` of this design, and the SQL of those has no statement starting with `DROP`, `DELETE`, `UPDATE` or `TRUNCATE` and no `DROP COLUMN`, `DROP CONSTRAINT`, `ALTER COLUMN` or `RENAME`.", () => {
  const existing = [
    "20260916041447_init_trip",
    "20260917150532_add_participant",
    "20260917151200_add_participant_trip_index",
    "20260918144506_add_expense_and_expense_share",
    "20260918160954_add_participant_id_snapshots",
    "20260919050519_add_exchange_rate",
    "20260919124924_add_settlement",
    "20261229000000_add_settlement_retry_key",
    "20261230000000_add_member_names",
    "20261230010000_add_trip_editors",
    "20261230020000_add_expense_corrections",
    "20261230030000_add_expense_payers",
    "20261230040000_add_settlement_history",
  ];
  const adds = designAdds();
  const folders = readdirSync(path.join(ROOT, MIGRATIONS), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  const added = folders.filter((folder) => !existing.includes(folder));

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

test("DESIGN-B9: The `dependencies` of `package.json` are `@neondatabase/serverless`, `@prisma/adapter-neon`, `@prisma/client`, `next`, `react` and `react-dom`, and at most one more, `uqr`, whose version is exact with no range sign.", () => {
  const present = [
    "@neondatabase/serverless",
    "@prisma/adapter-neon",
    "@prisma/client",
    "next",
    "react",
    "react-dom",
  ];
  const manifest = JSON.parse(read("package.json")) as { dependencies?: Record<string, string> };
  const dependencies = manifest.dependencies ?? {};

  expect(Object.keys(dependencies).sort()).toEqual("uqr" in dependencies ? [...present, "uqr"] : present);
  if ("uqr" in dependencies) expect(dependencies.uqr).toMatch(/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/);
});

test("DESIGN-B10: In `app/`, `components/`, `hooks/` and `lib/`, the package `uqr` is imported only by `components/QrCode.tsx`, and `navigator.share` and `navigator.canShare` are used only in `lib/invite.ts`.", () => {
  const files = sourcesUnder(...APP_CODE);
  const qrUsers = files.filter((file) => importsOf(file).some((imported) => isPackage(imported, "uqr")));

  expect(files.length).toBeGreaterThan(0);
  expect(outside(qrUsers, ["components/QrCode.tsx"])).toEqual([]);
  expect(outside(files.filter(usesShareMenu), ["lib/invite.ts"])).toEqual([]);
});

test("DESIGN-B11: None of `lib/tripOwner.ts`, `lib/tripCategories.ts`, `lib/categoryRecord.ts`, `lib/tripDashboard.ts`, `lib/export.ts` and `lib/download.ts`, where it exists, imports `lib/storage`, `lib/db` or `react`.", () => {
  const modules = [
    "lib/tripOwner.ts",
    "lib/tripCategories.ts",
    "lib/categoryRecord.ts",
    "lib/tripDashboard.ts",
    "lib/export.ts",
    "lib/download.ts",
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

test("DESIGN-B12: In `app/`, `components/`, `hooks/` and `lib/`, `createObjectURL(` is called only in `lib/download.ts` and `app/settings/page.tsx`.", () => {
  const files = sourcesUnder(...APP_CODE);
  const users = matching(files, /\bcreateObjectURL\s*(\?\.)?\(/);

  expect(users.length).toBeGreaterThan(0);
  expect(outside(users, ["lib/download.ts", "app/settings/page.tsx"])).toEqual([]);
});

test("DESIGN-B13: Where `components/Dashboard.tsx` does not exist, none of `components/ExpenseForm.tsx`, `components/ExchangeRateForm.tsx`, `components/ShareTripLink.tsx`, `components/ResetAppDataConfirm.tsx`, `lib/categories.ts`, `app/categories/page.tsx`, `app/expenses/new/page.tsx`, `app/expenses/[id]/page.tsx` and `app/trip/edit/page.tsx` exists.", () => {
  const solo = [
    "components/ExpenseForm.tsx",
    "components/ExchangeRateForm.tsx",
    "components/ShareTripLink.tsx",
    "components/ResetAppDataConfirm.tsx",
    "lib/categories.ts",
    "app/categories/page.tsx",
    "app/expenses/new/page.tsx",
    "app/expenses/[id]/page.tsx",
    "app/trip/edit/page.tsx",
  ];

  expect(exists("components")).toBe(true);
  expect(exists("components/Dashboard.tsx") ? [] : solo.filter(exists)).toEqual([]);
});

test("DESIGN-B14: `PATCH` and `DELETE` in `app/api/trips/[id]/route.ts`, `POST` in `app/api/trips/[id]/regenerate/route.ts` and, where the file exists, `GET` in `app/api/trips/[id]/unsettled/route.ts` each call `requireTripCreator` or `requireTripOwner` and not `requireTripMember`; and where `lib/tripOwner.ts` exists, no file under `app/` or `lib/` contains the name `requireTripCreator`.", () => {
  const unsettled = "app/api/trips/[id]/unsettled/route.ts";
  const handlers = [
    { file: "app/api/trips/[id]/route.ts", method: "PATCH" },
    { file: "app/api/trips/[id]/route.ts", method: "DELETE" },
    { file: "app/api/trips/[id]/regenerate/route.ts", method: "POST" },
    ...(exists(unsettled) ? [{ file: unsettled, method: "GET" }] : []),
  ];

  const offenders = handlers.filter(({ file, method }) => {
    const calls = callsInHandler(file, method);
    return (
      calls === null ||
      !calls.some((name) => name === "requireTripCreator" || name === "requireTripOwner") ||
      calls.includes("requireTripMember")
    );
  });
  const creatorGuardUsers = exists("lib/tripOwner.ts")
    ? matching(sourcesUnder("app", "lib"), /\brequireTripCreator\b/)
    : [];

  expect(offenders).toEqual([]);
  expect(creatorGuardUsers).toEqual([]);
});

test("DESIGN-B15: `components/ConfirmDialog.tsx`, where it exists, imports `components/ConfirmPanel` and `components/Dialog` and contains no `<button`, and `components/ConfirmParticipantAction.tsx` does not exist beside it.", () => {
  const dialog = "components/ConfirmDialog.tsx";
  const found = [dialog].filter(exists);

  expect(exists("components")).toBe(true);
  expect(
    found.flatMap((file) =>
      ["components/ConfirmPanel", "components/Dialog"].filter((needed) => !importsOf(file).includes(needed)),
    ),
  ).toEqual([]);
  expect(matching(found, /<button\b/)).toEqual([]);
  expect(found.length > 0 && exists("components/ConfirmParticipantAction.tsx")).toBe(false);
});
