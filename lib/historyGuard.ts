// The one listener for Back and Forward that may stop the router. Listeners of
// `window` run in the order they were added, so this one has to be added before
// the router's: instrumentation-client.ts imports it, ahead of hydration.

type Guard = (event: PopStateEvent) => void;

let guard: Guard | null = null;

if (typeof window !== "undefined") {
  window.addEventListener("popstate", (event) => guard?.(event));
}

// One screen guards at a time. Returns what takes the guard away again.
export function guardHistory(next: Guard): () => void {
  guard = next;
  return () => {
    if (guard === next) guard = null;
  };
}
