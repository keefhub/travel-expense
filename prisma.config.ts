import { config as loadEnv } from "dotenv";
import { defineConfig } from "prisma/config";

loadEnv({ path: ".env.local" });

const databaseUrl = process.env.DATABASE_URL?.trim();

// `npm ci` runs `prisma generate`, which needs no database, so only these commands require an address.
const DATABASE_COMMANDS = ["migrate", "db", "studio"];

if (!databaseUrl && process.argv.slice(2).some((arg) => DATABASE_COMMANDS.includes(arg))) {
  throw new Error(
    "DATABASE_URL is not set. Set it to the database address before running this command. No database was changed.",
  );
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  ...(databaseUrl ? { datasource: { url: databaseUrl } } : {}),
});
