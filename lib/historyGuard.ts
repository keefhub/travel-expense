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

// Undefined in browsers without the Navigation API. Not in TypeScript's DOM
// types yet.
function navigationApi() {
  return (
    window as Window & {
      navigation?: EventTarget & { currentEntry: { index: number } | null };
    }
  ).navigation;
}

// Where this page stands in the tab's history; undefined for an entry the app
// did not write.
export function historyIndex(): number | undefined {
  return navigationApi()?.currentEntry?.index ?? placeOf(window.history.state);
}

// The move to another page started last, by a link or by code. The address
// changes only once the new page has been fetched.
let startedMove: { from: string; to: string } | null = null;

// Called as such a move starts, also one that ends in loading a new document.
export function noteMoveStart(url: string): void {
  const { href } = window.location;
  startedMove = { from: href, to: new URL(url, href).pathname };
  tellAfterStep();
}

// Whether this page is at `path` and no move away from it is under way.
export function isStayingAt(path: string): boolean {
  if (window.location.pathname !== path) return false;
  // Another address since the start means that the move has ended.
  if (startedMove?.from !== window.location.href) return true;
  return startedMove.to === path;
}

// The page is still shown, or shown again, after the move was given up.
function noteMoveEnd(): void {
  startedMove = null;
  tellAfterStep();
}

const afterStep = new Set<() => void>();

// Not before the router has seen the step.
function tellAfterStep(): void {
  window.setTimeout(() => afterStep.forEach((listener) => listener()));
}

if (typeof window !== "undefined") {
  numberEntries(window.history);
  window.addEventListener("popstate", (event) => {
    guard?.(event);
    tellAfterStep();
  });
  // Back to this page as it was left.
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) noteMoveEnd();
  });
  // The loading of a new document was stopped.
  navigationApi()?.addEventListener("navigateerror", noteMoveEnd);
}

// Runs `listener` after each Back or Forward, one that the guard stopped too,
// and after each start of a move to another page.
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
