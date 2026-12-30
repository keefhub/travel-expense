// The rules for category names, shared by the server and the screens. No
// storage, database or React here.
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

/** Why `name` cannot be used for a category, as the sentence to show, or null. */
export function categoryNameProblem(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed === "") return "Enter a category name.";
  if (trimmed.length > MAX_CATEGORY_LENGTH) {
    return `Category names can be at most ${MAX_CATEGORY_LENGTH} characters.`;
  }
  return null;
}
