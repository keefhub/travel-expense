import { useEffect, useRef } from "react";
import { guardHistory } from "@/lib/historyGuard";

const DISCARD_QUESTION =
  "Leaving this page will discard your unsaved expense. Continue?";

// Where this page stands in the tab's history; undefined where a browser does
// not say.
function historyIndex(): number | undefined {
  // Not in TypeScript's DOM types yet.
  const { navigation } = window as Window & {
    navigation?: { currentEntry: { index: number } | null };
  };
  return navigation?.currentEntry?.index;
}

// Asks before Back or Forward leaves the page. What it stops, the router never
// sees.
function watchHistory(onDiscard: () => void): () => void {
  const path = window.location.pathname;
  const index = historyIndex();
  // True while the step taken is being undone.
  let isReturning = false;

  return guardHistory((event) => {
    if (isReturning) {
      isReturning = false;
      event.stopImmediatePropagation();
      return;
    }
    if (window.location.pathname === path) return;
    if (window.confirm(DISCARD_QUESTION)) {
      onDiscard();
      return;
    }
    event.stopImmediatePropagation();
    isReturning = true;
    const now = historyIndex();
    // Without the index, the step is taken to have been Back.
    window.history.go(index === undefined || now === undefined ? 1 : index - now);
  });
}

// `links: false` leaves moves within the app alone and warns only on refresh
// or close.
export default function useUnsavedChangesWarning(
  isDirty: boolean,
  { links = true }: { links?: boolean } = {}
): void {
  const isDiscardingRef = useRef(false);

  useEffect(() => {
    if (!isDirty) return;

    function handleBeforeUnload(event: BeforeUnloadEvent) {
      if (isDiscardingRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  useEffect(() => {
    if (!isDirty || !links) return;

    function handleClick(event: MouseEvent) {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;

      const target = event.target;
      if (!(target instanceof Element)) return;

      const anchor = target.closest("a[href]");
      if (!anchor) return;

      if (anchor.hasAttribute("target") && anchor.getAttribute("target") !== "_self") return;
      if (anchor.hasAttribute("download")) return;

      const href = anchor.getAttribute("href");
      if (!href) return;

      const destination = new URL(href, window.location.href);
      if (destination.origin !== window.location.origin) return;
      if (destination.pathname === window.location.pathname) return;

      event.preventDefault();
      event.stopImmediatePropagation();

      const confirmed = window.confirm(DISCARD_QUESTION);
      if (confirmed) {
        isDiscardingRef.current = true;
        window.location.assign(destination.href);
      }
    }

    document.addEventListener("click", handleClick, true);
    return () => document.removeEventListener("click", handleClick, true);
  }, [isDirty, links]);

  useEffect(() => {
    if (!isDirty || !links) return;
    // An entry from before the app was loaded reloads the page: not asked twice.
    return watchHistory(() => {
      isDiscardingRef.current = true;
    });
  }, [isDirty, links]);
}
