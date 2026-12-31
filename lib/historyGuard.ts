// The one listener for Back and Forward that may stop the router. Listeners of
// `window` run in the order they were added, so this one has to be added before
// the router's: instrumentation-client.ts imports it, ahead of hydration.

type Guard = (event: PopStateEvent) => void;

let guard: Guard | null = null;

// Where an entry stands among those of this app, kept in the entry itself for
// browsers without the Navigation API. The router writes the rest of the state.
const PLACE = "travelExpensePlace";

function placeOf(state: unknown): number | undefined {
  const place = (state as Record<string, unknown> | null)?.[PLACE];
  return typeof place === "number" ? place : undefined;
}

// Also wrapped before the router, which calls what it finds here.
function numberEntries(history: History): void {
  const push = history.pushState.bind(history);
  const replace = history.replaceState.bind(history);
  const at = (state: object | null, place: number) => ({
    ...state,
    [PLACE]: place,
  });
  history.pushState = (state, unused, url) =>
    push(at(state, (placeOf(history.state) ?? 0) + 1), unused, url);
  history.replaceState = (state, unused, url) =>
    replace(at(state, placeOf(history.state) ?? 0), unused, url);
}

// Where this page stands in the tab's history; undefined for an entry the app
// did not write.
export function historyIndex(): number | undefined {
  // Not in TypeScript's DOM types yet.
  const { navigation } = window as Window & {
    navigation?: { currentEntry: { index: number } | null };
  };
  return navigation?.currentEntry?.index ?? placeOf(window.history.state);
}

const afterStep = new Set<() => void>();

if (typeof window !== "undefined") {
  numberEntries(window.history);
  window.addEventListener("popstate", (event) => {
    guard?.(event);
    // Not before the router has seen the step.
    window.setTimeout(() => afterStep.forEach((listener) => listener()));
  });
}

// Runs `listener` after each Back or Forward, one that the guard stopped too.
// Returns what ends that.
export function afterHistoryStep(listener: () => void): () => void {
  afterStep.add(listener);
  return () => {
    afterStep.delete(listener);
  };
}

// One screen guards at a time. Returns what takes the guard away again.
export function guardHistory(next: Guard): () => void {
  guard = next;
  return () => {
    if (guard === next) guard = null;
  };
}
