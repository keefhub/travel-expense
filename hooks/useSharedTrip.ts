"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  forgetAfterExit,
  resolveViewer,
  type TripViewer,
} from "@/lib/membership";
import { leavesTrip, type TripExit } from "@/lib/tripErrors";
import type { TripFailure, TripResult } from "@/lib/tripApi";

export type SharedTripState<T> =
  | { status: "loading" }
  | { status: "failed"; kind: TripFailure["kind"] }
  | { status: "out"; reason: TripExit }
  | { status: "ready"; viewer: TripViewer; data: T };

// What a confirmed refusal does to the screen, or null when the failure says
// nothing about whether this device still belongs to the trip.
function stateAfterRefusal(
  role: TripViewer["role"],
  failure: TripFailure
): SharedTripState<never> | null {
  const reason = leavesTrip(failure);
  if (reason === null) return null;
  // A creator who left is refused as `creator-left`, so `not-a-member` for one
  // is a server fault.
  if (role === "creator" && failure.kind === "not-a-member") {
    return { status: "failed", kind: "server-error" };
  }
  return { status: "out", reason };
}

// Shows a confirmed refusal and forgets what it proves is gone. False when the
// failure is not one.
function actOnRefusal(
  viewer: TripViewer,
  failure: TripFailure,
  show: (state: SharedTripState<never>) => void
): boolean {
  const next = stateAfterRefusal(viewer.role, failure);
  if (next === null) return false;
  if (next.status === "out") forgetAfterExit(viewer, next.reason);
  show(next);
  return true;
}

// The screen's state, kept with its token so one trip's state is never shown for
// another.
function useTokenState<T>(token: string) {
  const [snapshot, setSnapshot] = useState<{
    token: string;
    state: SharedTripState<T>;
  }>({ token, state: { status: "loading" } });

  const show = useCallback(
    (state: SharedTripState<T>) => setSnapshot({ token, state }),
    [token]
  );
  const replaceData = useCallback(
    (data: T) =>
      setSnapshot((previous) =>
        previous.token === token && previous.state.status === "ready"
          ? { token, state: { ...previous.state, data } }
          : previous
      ),
    [token]
  );
  const state: SharedTripState<T> =
    snapshot.token === token ? snapshot.state : { status: "loading" };

  return { state, show, replaceData };
}

// Runs `read` at first, when it changes and on reload. `isNewest` turns false
// once a later read, or `overtake`, has made this one's answer stale. `read` must
// be stable.
export function useNewestRead(
  read: (isNewest: () => boolean) => Promise<void>
): { reload(): void; overtake(): void } {
  // Bumped to read again.
  const [attempt, setAttempt] = useState(0);
  // Counts reads and write answers: only the newest read may change anything.
  const latestRef = useRef(0);

  useEffect(() => {
    const current = ++latestRef.current;
    void read(() => current === latestRef.current);
    return () => {
      latestRef.current += 1;
    };
  }, [read, attempt]);

  const reload = useCallback(() => setAttempt((count) => count + 1), []);
  const overtake = useCallback(() => {
    latestRef.current += 1;
  }, []);

  return { reload, overtake };
}

// The state of one screen of a shared trip. `load` and `accept` must be stable.
export function useSharedTrip<T>(
  token: string,
  load: (viewer: TripViewer) => Promise<TripResult<T>>,
  accept?: (viewer: TripViewer) => boolean
): {
  state: SharedTripState<T>;
  reload(): void;
  reloadStale(): void;
  isStale: boolean;
  setData(data: T): void;
  reportFailure(failure: TripFailure): boolean;
} {
  const router = useRouter();
  const { state, show, replaceData } = useTokenState<T>(token);
  const viewerRef = useRef<{ token: string; viewer: TripViewer } | null>(null);

  const read = useCallback(
    async (isNewest: () => boolean) => {
      const viewer = resolveViewer(token);
      if (viewer === null || (accept !== undefined && !accept(viewer))) {
        router.replace("/");
        return;
      }
      viewerRef.current = { token, viewer };

      const result = await load(viewer);
      if (!isNewest()) return;

      if (result.ok) {
        show({ status: "ready", viewer, data: result.data });
      } else if (!actOnRefusal(viewer, result.failure, show)) {
        show({ status: "failed", kind: result.failure.kind });
      }
    },
    [token, load, accept, router, show]
  );
  const { reload, overtake } = useNewestRead(read);

  // What was on screen at a refused write. Nothing is written from it: the
  // reload's answer replaces it.
  const [staleData, setStaleData] = useState<T | null>(null);
  const data = state.status === "ready" ? state.data : null;
  const isStale = data !== null && data === staleData;
  const reloadStale = useCallback(() => {
    setStaleData(() => data);
    reload();
  }, [data, reload]);

  const setData = useCallback(
    (data: T) => {
      if (viewerRef.current?.token !== token) return;
      overtake();
      replaceData(data);
    },
    [token, overtake, replaceData]
  );

  const reportFailure = useCallback(
    (failure: TripFailure): boolean => {
      const known = viewerRef.current;
      if (known === null || known.token !== token) return false;
      const handled = actOnRefusal(known.viewer, failure, show);
      if (handled) overtake();
      return handled;
    },
    [token, show, overtake]
  );

  return { state, reload, reloadStale, isStale, setData, reportFailure };
}
