// A trip's own categories. Any member reads and changes them.
import type { Prisma } from "@prisma/client";
import {
  addCategory,
  deleteCategory,
  listTripCategories,
  renameCategory,
  storeCategoryNames,
  type CategoryWrite,
} from "@/lib/categoryRecord";
import { db } from "@/lib/db";
import { isRetryKey, readBody, readText } from "@/lib/requestBody";
import { requireTripMember } from "@/lib/tripAccess";
import { categoryNameProblem, isDefaultCategoryName } from "@/lib/tripCategories";
import { refuse } from "@/lib/tripErrors";
import { withTripLock } from "@/lib/tripLock";

type Context = { params: Promise<{ id: string }> };

function invalid(error = "Invalid category data."): Response {
  return Response.json({ error }, { status: 400 });
}

async function listReply(
  client: Prisma.TransactionClient,
  tripId: string
): Promise<Response> {
  const categories = await listTripCategories(client, tripId);
  return Response.json({ categories }, { status: 200 });
}

// What a body asks for: the write to run, or the reply that refuses it.
type Change =
  | Response
  | ((tx: Prisma.TransactionClient, tripId: string) => Promise<CategoryWrite>);

// Reads the body, then applies its change for a member under the trip's lock.
async function write(
  request: Request,
  { params }: Context,
  read: (body: Record<string, unknown>) => Change
): Promise<Response> {
  const body = await readBody(request);
  if (body === null) return invalid();

  try {
    const { id } = await params;

    return await withTripLock(db, id, async (tx) => {
      const access = await requireTripMember(tx, request, id);
      if (!access.ok) return access.response;

      const change = read(body);
      if (change instanceof Response) return change;

      await storeCategoryNames(tx, id);
      const result = await change(tx, id);
      return result.ok ? listReply(tx, id) : refuse(result.reason);
    });
  } catch (error) {
    console.error(`${request.method} /api/trips/[id]/categories failed:`, error);
    return Response.json(
      { error: "Could not save the category." },
      { status: 500 }
    );
  }
}

export async function GET(
  request: Request,
  { params }: Context
): Promise<Response> {
  try {
    const { id } = await params;

    const access = await requireTripMember(db, request, id);
    if (!access.ok) return access.response;

    // One snapshot: a rename landing between the reads would list both names.
    return await db.$transaction((tx) => listReply(tx, id), {
      isolationLevel: "RepeatableRead",
    });
  } catch (error) {
    console.error("GET /api/trips/[id]/categories failed:", error);
    return Response.json(
      { error: "Could not load the categories." },
      { status: 500 }
    );
  }
}

export function POST(request: Request, context: Context): Promise<Response> {
  return write(request, context, ({ name, retryKey }) => {
    if (typeof name !== "string" || !isRetryKey(retryKey)) {
      return invalid();
    }
    const problem = categoryNameProblem(name);
    if (problem !== null) return invalid(problem);
    return (tx, tripId) => addCategory(tx, tripId, name, retryKey);
  });
}

export function PATCH(request: Request, context: Context): Promise<Response> {
  return write(request, context, (body) => {
    const from = readText(body.from);
    const { to } = body;
    if (from === null || isDefaultCategoryName(from) || typeof to !== "string") {
      return invalid();
    }
    const problem = categoryNameProblem(to);
    if (problem !== null) return invalid(problem);
    return (tx, tripId) => renameCategory(tx, tripId, from, to);
  });
}

export function DELETE(request: Request, context: Context): Promise<Response> {
  return write(request, context, (body) => {
    const name = readText(body.name);
    if (name === null || isDefaultCategoryName(name)) return invalid();
    return (tx, tripId) => deleteCategory(tx, tripId, name);
  });
}
