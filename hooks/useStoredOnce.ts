"use client";

import {
  createContext,
  createElement,
  useContext,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

const subscribeNever = () => () => {};
const readOnServer = () => undefined;

// What `read` returned, asked once: undefined on the server and at first paint.
export function useStoredOnce<T>(read: () => T): T | undefined {
  const [getSnapshot] = useState(() => {
    let cache: { value: T } | null = null;
    return () => (cache ??= { value: read() }).value;
  });
  return useSyncExternalStore<T | undefined>(
    subscribeNever,
    getSnapshot,
    readOnServer
  );
}

// Lets a page that saved to storage without changing the address tell the bottom
// bar. Only the solo setup on "/" needs it.
const SaveCountContext = createContext(0);
const AnnounceContext = createContext<() => void>(() => {});

export function StoredChangesProvider({ children }: { children: ReactNode }) {
  const [count, setCount] = useState(0);
  const [announce] = useState(() => () => setCount((previous) => previous + 1));

  return createElement(
    AnnounceContext,
    { value: announce },
    createElement(SaveCountContext, { value: count }, children)
  );
}

export function useAnnounceStoredChange(): () => void {
  return useContext(AnnounceContext);
}

// Re-renders the caller on each announcement.
export function useStoredChanges(): void {
  useContext(SaveCountContext);
}
