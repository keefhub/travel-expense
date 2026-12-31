"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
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

// New data for a ready screen, or a change to the newest data.
type DataUpdate<T> = T | ((previous: T) => T);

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
  if (next.status === "out") forgetAfterExit(viewer);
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
    (next: DataUpdate<T>) =>
      setSnapshot((previous) => {
        if (previous.token !== token || previous.state.status !== "ready") {
          return previous;
        }
        const data =
          typeof next === "function"
            ? (next as (previous: T) => T)(previous.state.data)
            : next;
        return { token, state: { ...previous.state, data } };
      }),
    [token]
  );
  const state: SharedTripState<T> =
    snapshot.token === token ? snapshot.state : { status: "loading" };

  return { state, show, replaceData };
}

// Runs `read` at first, when it changes and on reload. `isNewest` turns false
// once a later read, or `overtake`, has made this one's answer stale, or the
// screen is gone. `overtake` and `watch` answer the same question for the
// caller's own read; `watch` leaves earlier reads standing. `read` must be
// stable.
export function useNewestRead(
  read: (isNewest: () => boolean) => Promise<void>
): {
  reload(): void;
  overtake(): () => boolean;
  watch(): () => boolean;
} {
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
  const watch = useCallback(() => {
    const current = latestRef.current;
    return () => current === latestRef.current;
  }, []);
  const overtake = useCallback(() => {
    latestRef.current += 1;
    return watch();
  }, [watch]);

  return { reload, overtake, watch };
}

// True from a refused write until a read answers. The ref is for replies held by
// a callback made before the refusal.
function useStaleFlag() {
  const [isStale, setStale] = useState(false);
  const staleRef = useRef(false);
  const markStale = useCallback((stale: boolean) => {
    staleRef.current = stale;
    setStale(stale);
  }, []);

  return { isStale, staleRef, markStale };
}

type KnownViewer = { token: string; viewer: TripViewer };

// Acts on a write's refusal for the viewer last read under this token.
function useReportFailure(
  token: string,
  viewerRef: RefObject<KnownViewer | null>,
  show: (state: SharedTripState<never>) => void,
  overtake: () => void
): (failure: TripFailure) => boolean {
  return useCallback(
    (failure: TripFailure): boolean => {
      const known = viewerRef.current;
      if (known === null || known.token !== token) return false;
      const handled = actOnRefusal(known.viewer, failure, show);
      if (handled) overtake();
      return handled;
    },
    [token, viewerRef, show, overtake]
  );
}

// Reads a ready screen again each time the person comes back to it, since
// someone else may have changed what they are allowed to do. A read that fails
// leaves the screen as it is.
function useRereadOnReturn<T>(
  state: SharedTripState<T>,
  load: (viewer: TripViewer) => Promise<TripResult<T>>,
  screen: {
    enabled: boolean;
    watch: () => () => boolean;
    show: (state: SharedTripState<never>) => void;
    replaceData: (next: T) => void;
  }
): void {
  const { enabled, watch, show, replaceData } = screen;
  const viewer = state.status === "ready" ? state.viewer : null;

  useEffect(() => {
    if (!enabled || viewer === null) return;
    async function reread(known: TripViewer) {
      if (document.visibilityState !== "visible") return;
      const isNewest = watch();
      const result = await load(known);
      if (!isNewest()) return;
      if (result.ok) replaceData(result.data);
      else actOnRefusal(known, result.failure, show);
    }
    const onReturn = () => void reread(viewer);
    document.addEventListener("visibilitychange", onReturn);
    return () => document.removeEventListener("visibilitychange", onReturn);
  }, [enabled, viewer, load, watch, show, replaceData]);
}

// The state of one screen of a shared trip. `load` must be stable.
export function useSharedTrip<T>(
  token: string,
  load: (viewer: TripViewer) => Promise<TripResult<T>>,
  // For a screen with controls only the owner has.
  { rereadOnReturn = false }: { rereadOnReturn?: boolean } = {}
): {
  state: SharedTripState<T>;
  reload(): void;
  reloadStale(): void;
  isStale: boolean;
  setData(next: DataUpdate<T>): void;
  reportFailure(failure: TripFailure): boolean;
  // Changes each time a read of the screen starts or answers.
  pageReadMark(): number;
} {
  const router = useRouter();
  const { state, show, replaceData } = useTokenState<T>(token);
  const viewerRef = useRef<KnownViewer | null>(null);
  const { isStale, staleRef, markStale } = useStaleFlag();
  const readMarkRef = useRef(0);
  const pageReadMark = useCallback(() => readMarkRef.current, []);

  const read = useCallback(
    async (isNewest: () => boolean) => {
      const viewer = resolveViewer(token);
      if (viewer === null) {
        router.replace("/");
        return;
      }
      viewerRef.current = { token, viewer };

      readMarkRef.current += 1;
      const result = await load(viewer);
      if (!isNewest()) return;
      readMarkRef.current += 1;
      markStale(false);

      if (result.ok) {
        show({ status: "ready", viewer, data: result.data });
      } else if (!actOnRefusal(viewer, result.failure, show)) {
        show({ status: "failed", kind: result.failure.kind });
      }
    },
    [token, load, router, show, markStale]
  );
  const { reload, overtake, watch } = useNewestRead(read);
  useRereadOnReturn(state, load, {
    enabled: rereadOnReturn,
    watch,
    show,
    replaceData,
  });

  // Nothing is written from what is on screen: the reload's answer replaces it.
  const reloadStale = useCallback(() => {
    markStale(true);
    reload();
  }, [markStale, reload]);

  const setData = useCallback(
    (next: DataUpdate<T>) => {
      if (viewerRef.current?.token !== token) return;
      overtake();
      replaceData(next);
      // A change overtakes the re-read after a refusal, so it starts again.
      if (staleRef.current) reload();
    },
    [token, overtake, replaceData, reload, staleRef]
  );

  const reportFailure = useReportFailure(token, viewerRef, show, overtake);

  return {
    state,
    reload,
    reloadStale,
    isStale,
    setData,
    reportFailure,
    pageReadMark,
  };
}
