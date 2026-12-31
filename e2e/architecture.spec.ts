// The rules of the code itself: who may import, read or write what. These read files only: no page, no server.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import ts from "typescript";
import { STORAGE_KEYS } from "../lib/storage";

const ROOT = path.resolve(__dirname, "..");
const APP_CODE = ["app", "components", "hooks", "lib"];
const MIGRATIONS = "prisma/migrations";
const SKIPPED = new Set(["node_modules", ".next", ".git", "test-results", "playwright-report"]);

const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

function filesUnder(dir: string): string[] {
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
    else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument))
      add(node.argument.literal);
    else if (ts.isExternalModuleReference(node)) add(node.expression);
    else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        node.expression.getText() === "require")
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
    return local === null
      ? specifier
      : local.replace(/\.(tsx?|jsx?|mjs|cjs)$/, "").replace(/\/index$/, "");
  });
}

const isPackage = (imported: string, name: string) =>
  imported === name || imported.startsWith(`${name}/`);

/** The names of the functions the file calls directly. */
function callsIn(file: string): string[] {
  const names: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression))
      names.push(node.expression.text);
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
      handler =
        statement.declarationList.declarations.find((one) => one.name.getText() === method) ??
        handler;
    }
  }
  if (!handler) return null;

  const names: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression))
      names.push(node.expression.text);
    ts.forEachChild(node, visit);
  };
  visit(handler);
  return names;
}

/** Every file among `files` whose code, comments aside, matches `pattern`. */
const matching = (files: string[], pattern: RegExp) =>
  files.filter((file) => pattern.test(code(file)));

const outside = (files: string[], allowed: string[]) =>
  files.filter((file) => !allowed.includes(file));

/** Whether the file reads `navigator.share` or `navigator.canShare`, however it spells the access. */
function usesShareMenu(file: string): boolean {
  let used = false;
  const isNavigator = (node: ts.Expression) => /(^|\.)navigator[!)]*$/.test(node.getText());
  const isShare = (name: string) => name === "share" || name === "canShare";
  const visit = (node: ts.Node) => {
    if (ts.isPropertyAccessExpression(node)) {
      used ||= isNavigator(node.expression) && isShare(node.name.text);
    } else if (
      ts.isElementAccessExpression(node) &&
      ts.isStringLiteralLike(node.argumentExpression)
    ) {
      used ||= isNavigator(node.expression) && isShare(node.argumentExpression.text);
    } else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.InKeyword) {
      used ||=
        isNavigator(node.right) && ts.isStringLiteralLike(node.left) && isShare(node.left.text);
    } else if (
      ts.isVariableDeclaration(node) &&
      ts.isObjectBindingPattern(node.name) &&
      node.initializer
    ) {
      used ||=
        isNavigator(node.initializer) &&
        node.name.elements.some((element) =>
          isShare((element.propertyName ?? element.name).getText())
        );
    }
    ts.forEachChild(node, visit);
  };
  visit(parse(file));
  return used;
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

const appCode = () => sourcesUnder(...APP_CODE);
const clientSide = () => sourcesUnder("app", "components", "hooks").filter(isClientSide);

/** Each line "file imports module" for the imports `isForbidden` picks out. */
const importOffenders = (files: string[], isForbidden: (imported: string) => boolean) =>
  files.flatMap((file) =>
    importsOf(file)
      .filter(isForbidden)
      .map((imported) => `${file} imports ${imported}`)
  );

test("the database is reached only by the API routes", () => {
  const rootFiles = readdirSync(ROOT, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(tsx?|jsx?|mjs|cjs)$/.test(entry.name))
    .map((entry) => entry.name);
  const importers = [
    ...rootFiles,
    ...appCode(),
    ...sourcesUnder("e2e", "prisma", ".github"),
  ].filter((file) => importsOf(file).includes("lib/db"));

  expect(importers.length).toBeGreaterThan(0);
  expect(importers.filter((file) => !file.startsWith("app/api/"))).toEqual([]);
});

test("no page, component or hook imports a server module or calls fetch itself", () => {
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
  const files = clientSide();

  expect(files.length).toBeGreaterThan(0);
  expect(
    importOffenders(
      files,
      (imported) => serverOnly.includes(imported) || isPackage(imported, "@prisma/client")
    )
  ).toEqual([]);
  expect(matching(files, /\bfetch\s*(\?\.)?\(/)).toEqual([]);
});

test("the shared modules import neither React nor what belongs to the browser or the database", () => {
  const either = ["lib/storage", "react"];
  const neither = [...either, "lib/db"];
  const rules: [string[], string[]][] = [
    [
      [
        "tripErrors",
        "tripApi",
        "tripAccess",
        "tripLock",
        "tripLedger",
        "paymentRetry",
        "localDate",
      ],
      either,
    ],
    [
      [
        "money",
        "names",
        "tripScreens",
        "expenseDraft",
        "requestBody",
        "tripInput",
        "tripPeople",
        "expenseInput",
        "expenseRecord",
        "tripOwner",
        "tripCategories",
        "categoryRecord",
        "tripDashboard",
        "export",
        "download",
      ],
      neither,
    ],
  ];

  for (const [names, forbidden] of rules) {
    const files = names.map((name) => `lib/${name}.ts`);
    expect(
      importOffenders(files, (imported) => forbidden.some((name) => isPackage(imported, name)))
    ).toEqual([]);
  }
});

test("each of these is used only in the files that own it", () => {
  const routes = "app/api/trips/[id]";
  const rules: [what: string, pattern: RegExp, owners: string[], where?: string[]][] = [
    [
      "local storage",
      /\blocalStorage\s*(\?\.|\.|\[)/,
      ["lib/storage.ts", "lib/theme.ts", "app/layout.tsx"],
    ],
    ["raw SQL", /\$queryRaw|\$executeRaw|\bFOR\s+UPDATE\b/i, ["lib/tripLock.ts"]],
    ["the amount limit", /(?<!\d)9(?:[_,]?9){8}(?![_,]?\d)/, ["lib/expenses.ts"]],
    [
      "a request's JSON",
      /\brequest\s*\??\.\s*json\s*(\?\.)?\(/,
      [
        "app/api/trips/route.ts",
        "app/api/join/[token]/route.ts",
        `${routes}/expenses/route.ts`,
        `${routes}/expenses/[expenseId]/route.ts`,
        `${routes}/exchange-rates/route.ts`,
        `${routes}/settlements/route.ts`,
      ],
      ["app/api"],
    ],
    [
      "the created trips on a device",
      /\b(getCreatedTrips|saveCreatedTrips)\b/,
      ["lib/storage.ts", "lib/deviceTrips.ts"],
    ],
    ["removing the old link", /\bremoveSharedTripLink\b/, ["lib/storage.ts", "lib/deviceTrips.ts"]],
    ["removing old solo data", /\bremoveSoloData\b/, ["lib/storage.ts", "lib/oldTrip.ts"]],
    [
      "reading expenses",
      /\.\s*expense\s*\??\.\s*findMany\s*\(/,
      ["lib/tripLedger.ts", "lib/expenseRecord.ts"],
    ],
    [
      "settlement rows",
      /\.\s*settlement\s*\??\./,
      [
        "lib/tripLedger.ts",
        `${routes}/settlements/route.ts`,
        `${routes}/settlements/[settlementId]/undo/route.ts`,
      ],
      ["app", "lib"],
    ],
    ["category rows", /\.\s*tripCategory\s*\??\./, ["lib/categoryRecord.ts"]],
    ["the creator token", /\bcreatorToken\b/, ["app/api/trips/route.ts"], ["app/api"]],
    ["the creator header", /x-creator-token/i, ["lib/tripAccess.ts", "lib/tripApi.ts"]],
    [
      "whether the founder left",
      /\bfounderLeft\b/,
      ["lib/tripAccess.ts", "lib/tripPeople.ts", `${routes}/participants/[participantId]/route.ts`],
    ],
    [
      "file downloads",
      /\bcreateObjectURL\s*(\?\.)?\(/,
      ["lib/download.ts", "app/settings/page.tsx"],
    ],
  ];

  for (const [what, pattern, owners, where = APP_CODE] of rules) {
    const users = matching(sourcesUnder(...where), pattern);
    if (what !== "a request's JSON") expect(users.length, what).toBeGreaterThan(0);
    expect(outside(users, owners), what).toEqual([]);
  }

  const files = appCode();
  const currencyUsers = files.filter((file) =>
    stringsIn(file).some((text) => text === "KRW" || text === "VND")
  );
  expect(currencyUsers).toContain("lib/countries.ts");
  expect(outside(currencyUsers, ["lib/countries.ts", "lib/money.ts"])).toEqual([]);
  const qrUsers = files.filter((file) =>
    importsOf(file).some((imported) => isPackage(imported, "uqr"))
  );
  expect(qrUsers).toEqual(["components/QrCode.tsx"]);
  expect(files.filter(usesShareMenu)).toEqual(["lib/invite.ts"]);
});

test("every trip route checks who is asking, and the owner's routes check for the owner", () => {
  const guards = ["requireTripMember", "requireTripOwner"];
  const routes = ["app/api/trips/[id]", "app/api/join/membership"].map((dir) =>
    filesUnder(dir).filter((file) => path.posix.basename(file) === "route.ts")
  );
  expect(routes.map((found) => found.length > 0)).toEqual([true, true]);
  expect(
    routes.flat().filter((file) => !callsIn(file).some((name) => guards.includes(name)))
  ).toEqual([]);

  for (const [file, method] of [
    ["app/api/trips/[id]/route.ts", "PATCH"],
    ["app/api/trips/[id]/route.ts", "DELETE"],
    ["app/api/trips/[id]/regenerate/route.ts", "POST"],
    ["app/api/trips/[id]/unsettled/route.ts", "GET"],
  ]) {
    const calls = callsInHandler(file, method);
    expect(calls, `${method} ${file}`).toContain("requireTripOwner");
    expect(calls, `${method} ${file}`).not.toContain("requireTripMember");
  }
});

test("the storage keys of data already on people's devices do not change", () => {
  expect(STORAGE_KEYS).toStrictEqual({
    trip: "travel-expense:trip",
    expenses: "travel-expense:expenses",
    categories: "travel-expense:categories",
    exchangeRates: "travel-expense:exchange-rates",
    sharedTripLink: "travel-expense:shared-trip-link",
    joinedTrips: "travel-expense:joined-trips",
    createdTrips: "travel-expense:created-trips",
    replacedLinks: "travel-expense:replaced-links",
  });
});

test("migrations only add, so the code already live keeps working", () => {
  // One early migration filled its own new columns. It is merged, so it stays as it is.
  const backfill = "20260918160954_add_participant_id_snapshots";
  const allowed = [
    `${backfill}: UPDATE "Expense" SET "payerParticipantIdSnapshot" = "payerParticipantId" WHERE "payerParticipantId" IS NOT NULL`,
    `${backfill}: UPDATE "ExpenseShare" SET "participantIdSnapshot" = "participantId" WHERE "participantId" IS NOT NULL`,
  ];
  const folders = readdirSync(path.join(ROOT, MIGRATIONS), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  expect(folders.length).toBeGreaterThan(0);

  const offenders = folders.flatMap((folder) =>
    read(`${MIGRATIONS}/${folder}/migration.sql`)
      .replace(/--.*$|\/\*[\s\S]*?\*\//gm, " ")
      .split(";")
      .map((statement) => statement.trim())
      .filter(
        (statement) =>
          /^(DROP|DELETE|UPDATE|TRUNCATE)\b/i.test(statement) ||
          /\b(DROP\s+COLUMN|DROP\s+CONSTRAINT|ALTER\s+COLUMN|RENAME|SET\s+NOT\s+NULL)\b/i.test(
            statement
          )
      )
      .map((statement) => `${folder}: ${statement}`)
  );
  expect(offenders).toEqual(allowed);
});

test("the app has only the approved dependencies, and Next.js and its lint rules share one exact version", () => {
  const { dependencies, devDependencies } = JSON.parse(read("package.json")) as Record<
    "dependencies" | "devDependencies",
    Record<string, string>
  >;

  expect(Object.keys(dependencies).sort()).toEqual([
    "@neondatabase/serverless",
    "@prisma/adapter-neon",
    "@prisma/client",
    "next",
    "react",
    "react-dom",
    "uqr",
  ]);
  for (const name of ["next", "uqr"]) expect(dependencies[name], name).toMatch(/^\d+\.\d+\.\d+$/);
  expect(dependencies.next).toBe("16.5.3");
  expect(devDependencies["eslint-config-next"]).toBe(dependencies.next);
});

test("no test is skipped, focused or expected to fail", () => {
  const muted = /\b(?:test|describe)(?:\s*\.\s*\w+)*\s*\.\s*(?:skip|fixme|only|fail)\s*\(/;
  const specs = filesUnder("e2e").filter((file) => file.endsWith(".ts"));

  expect(specs.length).toBeGreaterThan(1);
  expect(specs.filter((file) => muted.test(read(file)))).toEqual([]);
});
