// The rules for category names, shared by the server and the screens, and the
// client for a trip's categories. No storage, database or React here.
import type { TripViewer } from "@/lib/membership";
import {
  REPLY_TIMEOUT_MS,
  tripRequest,
  type TripResult,
} from "@/lib/tripApi";
import type { Category } from "@/lib/types";

const RAW_DEFAULT_CATEGORIES: Category[] = [
  { name: "Food", isDefault: true },
  { name: "Transport", isDefault: true },
  { name: "Accommodation", isDefault: true },
  { name: "Shopping", isDefault: true },
  { name: "Activities", isDefault: true },
  { name: "Others", isDefault: true },
];

export const DEFAULT_CATEGORIES: readonly Category[] = Object.freeze(
  RAW_DEFAULT_CATEGORIES.map((c) => Object.freeze(c))
);

export const MAX_CATEGORY_LENGTH = 50;

export function isDefaultCategoryName(name: string): boolean {
  return DEFAULT_CATEGORIES.some((c) => c.name.toLowerCase() === name.toLowerCase());
}

/** Two names with the same key are the same category. */
export function categoryKey(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * From each name given to the name it is totalled under: the listed spelling of
 * an offered category, else the first spelling given (so give the newest first).
 */
export function categoryGroupNames(
  names: string[],
  categories: Category[]
): Map<string, string> {
  const spellings = new Map(categories.map((c) => [categoryKey(c.name), c.name]));
  const groups = new Map<string, string>();
  for (const name of names) {
    const key = categoryKey(name);
    const group = spellings.get(key) ?? name;
    spellings.set(key, group);
    groups.set(name, group);
  }
  return groups;
}

/** Why `name` cannot be used for a category, as the sentence to show, or null. */
export function categoryNameProblem(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed === "") return "Enter a category name.";
  if (trimmed.length > MAX_CATEGORY_LENGTH) {
    return `Category names can be at most ${MAX_CATEGORY_LENGTH} characters.`;
  }
  return null;
}

type CategoryViewer = Pick<TripViewer, "tripId" | "auth">;

// The server answers with the trip's own names; the defaults go in front. Every
// write is time limited: sent again, it is applied once.
async function categoriesRequest(
  viewer: CategoryViewer,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  body?: Record<string, string>
): Promise<TripResult<Category[]>> {
  const result = await tripRequest<{ categories: string[] }>(
    `/api/trips/${viewer.tripId}/categories`,
    { method, auth: viewer.auth, body, timeoutMs: REPLY_TIMEOUT_MS }
  );
  if (!result.ok) return result;
  const own = result.data.categories.map((name) => ({ name, isDefault: false }));
  return { ok: true, data: [...DEFAULT_CATEGORIES, ...own] };
}

export function fetchTripCategories(
  viewer: CategoryViewer
): Promise<TripResult<Category[]>> {
  return categoriesRequest(viewer, "GET");
}

export function addTripCategory(
  viewer: CategoryViewer,
  name: string,
  retryKey: string
): Promise<TripResult<Category[]>> {
  return categoriesRequest(viewer, "POST", { name, retryKey });
}

export function renameTripCategory(
  viewer: CategoryViewer,
  from: string,
  to: string
): Promise<TripResult<Category[]>> {
  return categoriesRequest(viewer, "PATCH", { from, to });
}

export function deleteTripCategory(
  viewer: CategoryViewer,
  name: string
): Promise<TripResult<Category[]>> {
  return categoriesRequest(viewer, "DELETE", { name });
}
