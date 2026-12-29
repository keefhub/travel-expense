// The local database, for specs that read or write what the API cannot.
import path from "node:path";
import { pathToFileURL } from "node:url";
import { expect } from "@playwright/test";
import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaClient } from "@prisma/client";

/** A client for DATABASE_URL, which must be a local one. The caller disconnects it. */
export async function localDatabase(): Promise<PrismaClient> {
  const connectionString = process.env.DATABASE_URL ?? "";
  const host = URL.parse(connectionString)?.hostname;
  expect(
    host === "localhost" || host === "127.0.0.1",
    "DATABASE_URL must be on localhost or 127.0.0.1"
  ).toBe(true);
  await import(pathToFileURL(path.resolve(".github/cicd/local-postgres.mjs")).href);
  return new PrismaClient({ adapter: new PrismaNeon({ connectionString }) });
}
