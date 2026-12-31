// Server only: a trip's own categories. Every write expects to run under the
// trip's lock, after `storeCategoryNames`.
import type { Prisma } from "@prisma/client";
import { findCategoryUses, rewriteCategory } from "@/lib/expenseRecord";
import {
  MAX_CATEGORY_LENGTH,
  categoryKey,
  isDefaultCategoryName,
} from "@/lib/tripCategories";

export type CategoryWrite =
  | { ok: true }
  | {
      ok: false;
      reason: "category-exists" | "category-in-use" | "category-changed";
    };

const DONE: CategoryWrite = { ok: true };
const EXISTS: CategoryWrite = { ok: false, reason: "category-exists" };
const IN_USE: CategoryWrite = { ok: false, reason: "category-in-use" };
const CHANGED: CategoryWrite = { ok: false, reason: "category-changed" };

function findRow(
  client: Prisma.TransactionClient,
  tripId: string,
  key: string
) {
  return client.tripCategory.findUnique({
    where: { tripId_key: { tripId, key } },
  });
}

// The names on the trip's expenses that have no row and are no default, each
// under its oldest spelling. One over the length limit is left out: it could be
// too long to index.
function rowlessNames(
  uses: { category: string }[],
  rows: { key: string }[]
): { name: string; key: string }[] {
  const known = new Set(rows.map((row) => row.key));
  const found: { name: string; key: string }[] = [];
  for (const { category } of uses) {
    const name = category.trim();
    const key = categoryKey(category);
    if (key === "" || name.length > MAX_CATEGORY_LENGTH) continue;
    if (known.has(key) || isDefaultCategoryName(name)) continue;
    known.add(key);
    found.push({ name, key });
  }
  return found;
}

/** The names the trip offers besides the defaults, ordered by key. Writes nothing. */
export async function listTripCategories(
  client: Prisma.TransactionClient,
  tripId: string
): Promise<string[]> {
  const rows = await client.tripCategory.findMany({ where: { tripId } });
  const uses = await findCategoryUses(client, tripId);
  return [...rows.filter((row) => !row.removed), ...rowlessNames(uses, rows)]
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((category) => category.name);
}

/** Gives every name that is only on expenses a row of its own. */
export async function storeCategoryNames(
  tx: Prisma.TransactionClient,
  tripId: string
): Promise<void> {
  const rows = await tx.tripCategory.findMany({
    where: { tripId },
    select: { key: true },
  });
  const found = rowlessNames(await findCategoryUses(tx, tripId), rows);
  if (found.length === 0) return;
  await tx.tripCategory.createMany({
    data: found.map((category) => ({ tripId, ...category })),
  });
}

export async function addCategory(
  tx: Prisma.TransactionClient,
  tripId: string,
  name: string,
  retryKey: string
): Promise<CategoryWrite> {
  const trimmed = name.trim();
  const key = categoryKey(name);

  // Sent again: it was applied the first time. Done only if the name is still
  // listed: someone may have deleted or renamed it since.
  const applied = await tx.tripCategory.findFirst({
    where: { tripId, addKey: retryKey },
  });
  if (applied !== null) {
    return !applied.removed && applied.key === key ? DONE : CHANGED;
  }

  if (isDefaultCategoryName(trimmed)) return EXISTS;

  const row = await findRow(tx, tripId, key);
  if (row === null) {
    await tx.tripCategory.create({
      data: { tripId, name: trimmed, key, addKey: retryKey },
    });
    return DONE;
  }
  if (!row.removed) return EXISTS;

  await tx.tripCategory.update({
    where: { id: row.id },
    data: { name: trimmed, addKey: retryKey, removed: false, renamedTo: null },
  });
  return DONE;
}

export async function renameCategory(
  tx: Prisma.TransactionClient,
  tripId: string,
  from: string,
  to: string
): Promise<CategoryWrite> {
  const fromKey = categoryKey(from);
  const toKey = categoryKey(to);
  const name = to.trim();

  const row = await findRow(tx, tripId, fromKey);
  if (row?.removed && row.renamedTo === toKey) return DONE;
  if (row === null || row.removed) return CHANGED;

  if (toKey === fromKey) {
    await tx.tripCategory.update({ where: { id: row.id }, data: { name } });
  } else {
    if (isDefaultCategoryName(name)) return EXISTS;

    const target = await findRow(tx, tripId, toKey);
    if (target !== null) {
      if (!target.removed) return EXISTS;
      const uses = await findCategoryUses(tx, tripId);
      if (uses.some((u) => u.live && categoryKey(u.category) === toKey)) {
        return IN_USE;
      }
      await tx.tripCategory.delete({ where: { id: target.id } });
    }

    await tx.tripCategory.update({
      where: { id: row.id },
      data: { name, key: toKey },
    });
    // The old name stays behind, so that it is not offered again.
    await tx.tripCategory.create({
      data: {
        tripId,
        name: row.name,
        key: fromKey,
        removed: true,
        renamedTo: toKey,
      },
    });
  }

  await rewriteCategory(tx, tripId, fromKey, name);
  return DONE;
}

export async function deleteCategory(
  tx: Prisma.TransactionClient,
  tripId: string,
  name: string
): Promise<CategoryWrite> {
  const row = await findRow(tx, tripId, categoryKey(name));
  if (row === null) return CHANGED;
  if (row.removed) return row.renamedTo === null ? DONE : CHANGED;

  await tx.tripCategory.update({
    where: { id: row.id },
    data: { removed: true },
  });
  return DONE;
}

/**
 * Whether an expense may be saved under `category`. A removed one is refused,
 * unless the expense being edited already holds it (`held`).
 */
export async function checkExpenseCategory(
  tx: Prisma.TransactionClient,
  tripId: string,
  category: string,
  held: string | null
): Promise<{ ok: true } | { ok: false; reason: "expense-category-changed" }> {
  const key = categoryKey(category);
  if (held !== null && categoryKey(held) === key) return { ok: true };

  const row = await findRow(tx, tripId, key);
  return row?.removed
    ? { ok: false, reason: "expense-category-changed" }
    : { ok: true };
}
