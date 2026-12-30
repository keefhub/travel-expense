// The one rule for a person's name, for the server and the browser.

export const MAX_NAME_LENGTH = 50;

// Shown for a trip creator who has not given a name.
export const UNNAMED_CREATOR = "Trip creator";

export const NAME_REQUIRED = "Enter your name.";

/** The name trimmed and cut to length, or null when it is blank or not text. */
export function cleanName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed.slice(0, MAX_NAME_LENGTH);
}

export function nameProblem(value: string): string | null {
  return cleanName(value) === null ? NAME_REQUIRED : null;
}
