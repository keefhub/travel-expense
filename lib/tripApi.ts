// The HTTP client for trip calls. It tells a confirmed refusal apart from a
// server that could not be asked, and never throws.
import {
  TRIP_ERRORS,
  type TripErrorCode,
  type TripFailureKind,
} from "@/lib/tripErrors";

export type ParticipantAuth =
  | { role: "creator"; token: string }
  | { role: "participant"; token: string };

export type TripFailure = {
  kind: TripFailureKind;
  message: string;
};

export type TripResult<T> =
  | { ok: true; data: T }
  | { ok: false; failure: TripFailure };

export const REPLY_TIMEOUT_MS = 10_000;

export const UNREACHABLE_MESSAGE =
  "Could not reach the server. Check your connection and try again.";

function unreachable(kind: "no-reply" | "server-error"): TripResult<never> {
  return { ok: false, failure: { kind, message: UNREACHABLE_MESSAGE } };
}

function isTripErrorCode(code: unknown): code is TripErrorCode {
  return typeof code === "string" && Object.hasOwn(TRIP_ERRORS, code);
}

export async function tripRequest<T>(
  path: string,
  options: {
    method?: string;
    auth?: ParticipantAuth;
    body?: unknown;
    timeoutMs?: number;
  } = {}
): Promise<TripResult<T>> {
  const { method, auth, body, timeoutMs } = options;

  const headers: Record<string, string> = {};
  if (auth !== undefined) {
    const header =
      auth.role === "creator" ? "x-creator-token" : "x-participant-token";
    headers[header] = auth.token;
  }
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let response: Response;
  let data: unknown;
  try {
    response = await fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      // Covers reading the body as well as waiting for the reply.
      signal:
        timeoutMs === undefined ? undefined : AbortSignal.timeout(timeoutMs),
    });
    data = await response.json();
  } catch (error) {
    // A SyntaxError means a reply arrived that could not be read.
    return unreachable(
      error instanceof SyntaxError ? "server-error" : "no-reply"
    );
  }

  if (response.ok) return { ok: true, data: data as T };

  const code = (data as { code?: unknown } | null)?.code;
  if (isTripErrorCode(code) && TRIP_ERRORS[code].status === response.status) {
    return {
      ok: false,
      failure: { kind: code, message: TRIP_ERRORS[code].message },
    };
  }

  return unreachable("server-error");
}
