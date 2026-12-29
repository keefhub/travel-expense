"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  forgetMembership,
  resolveViewer,
  type TripViewer,
} from "@/lib/membership";
import { TRIP_ERRORS } from "@/lib/tripErrors";
import type { TripFailure, TripResult } from "@/lib/tripApi";

export type SharedTripState<T> =
  | { status: "loading" }
  | { status: "failed"; kind: TripFailure["kind"] }
  | { status: "out"; reason: "removed" | "deleted" }
  | { status: "ready"; viewer: TripViewer; data: T };

// The state of one screen of a shared trip. `load` and `accept` must be stable.
export function useSharedTrip<T>(
  token: string,
  load: (viewer: TripViewer) => Promise<TripResult<T>>,
  accept?: (viewer: TripViewer) => boolean
): {
  state: SharedTripState<T>;
  reload(): void;
  setData(data: T): void;
  reportFailure(failure: TripFailure): boolean;
} {
  const router = useRouter();
  // Kept with its token, so one trip's state is never shown for another.
  const [snapshot, setSnapshot] = useState<{
    token: string;
    state: SharedTripState<T>;
  }>({ token, state: { status: "loading" } });
  // Bumped to read again.
  const [attempt, setAttempt] = useState(0);
  // Counts reads and write answers: only the newest read may change anything.
  const latestRef = useRef(0);
  const viewerRef = useRef<{ token: string; viewer: TripViewer } | null>(null);

  // Acts on a confirmed refusal. False when the failure says nothing about
  // whether this device still belongs to the trip.
  const leave = useCallback(
    (viewer: TripViewer, failure: TripFailure): boolean => {
      const { kind } = failure;
      if (kind === "no-reply" || kind === "server-error") return false;
      const { leaves } = TRIP_ERRORS[kind];
      if (leaves === null) return false;

      if (viewer.role === "participant") {
        forgetMembership(viewer.tripId, viewer.auth.token);
        setSnapshot({ token, state: { status: "out", reason: leaves } });
      } else if (leaves === "deleted") {
        setSnapshot({ token, state: { status: "out", reason: leaves } });
      } else {
        // A creator is never "removed": treat it as a server fault.
        setSnapshot({
          token,
          state: { status: "failed", kind: "server-error" },
        });
      }
      return true;
    },
    [token]
  );

  useEffect(() => {
    async function read() {
      const current = ++latestRef.current;
      const viewer = resolveViewer(token);
      if (viewer === null || (accept !== undefined && !accept(viewer))) {
        router.replace("/");
        return;
      }
      viewerRef.current = { token, viewer };

      const result = await load(viewer);
      if (current !== latestRef.current) return;

      if (result.ok) {
        setSnapshot({
          token,
          state: { status: "ready", viewer, data: result.data },
        });
      } else if (!leave(viewer, result.failure)) {
        setSnapshot({
          token,
          state: { status: "failed", kind: result.failure.kind },
        });
      }
    }

    void read();
    return () => {
      latestRef.current += 1;
    };
  }, [token, load, accept, router, leave, attempt]);

  const reload = useCallback(() => setAttempt((count) => count + 1), []);

  const setData = useCallback(
    (data: T) => {
      if (viewerRef.current?.token !== token) return;
      latestRef.current += 1;
      setSnapshot((previous) =>
        previous.token === token && previous.state.status === "ready"
          ? { token, state: { ...previous.state, data } }
          : previous
      );
    },
    [token]
  );

  const reportFailure = useCallback(
    (failure: TripFailure): boolean => {
      const known = viewerRef.current;
      if (known === null || known.token !== token) return false;
      const handled = leave(known.viewer, failure);
      if (handled) latestRef.current += 1;
      return handled;
    },
    [token, leave]
  );

  const state: SharedTripState<T> =
    snapshot.token === token ? snapshot.state : { status: "loading" };

  return { state, reload, setData, reportFailure };
}
