"use client";

import { useState, useSyncExternalStore } from "react";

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
