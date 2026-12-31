import { useEffect, useRef } from "react";
import { guardHistory, historyIndex, noteMoveStart } from "@/lib/historyGuard";

const DISCARD_QUESTION =
  "Leaving this page will discard your unsaved expense. Continue?";
// What is sent already cannot be taken back.
const SAVING_QUESTION =
  "Your expense is still being saved, and may be saved even if you leave. Leave this page?";

// Asks before Back or Forward leaves the page. What it stops, the router never
// sees.
function watchHistory(ask: () => boolean, onDiscard: () => void): () => void {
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
    if (ask()) {
      onDiscard();
      return;
    }
    event.stopImmediatePropagation();
    isReturning = true;
    // Without either place, the step is taken to have been Back. Never 0, which
    // would reload the page.
    const back = (index ?? NaN) - (historyIndex() ?? NaN);
    window.history.go(back || 1);
  });
}

// `links: false` leaves moves within the app alone and warns only on refresh
// or close. `saving` is true while the changes are being sent.
export default function useUnsavedChangesWarning(
  isDirty: boolean,
  { links = true, saving = false }: { links?: boolean; saving?: boolean } = {}
): void {
  // A ref, so that a save that ends while a step is being undone leaves the
  // listeners as they are.
  const questionRef = useRef(DISCARD_QUESTION);
  useEffect(() => {
    questionRef.current = saving ? SAVING_QUESTION : DISCARD_QUESTION;
  }, [saving]);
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

      const confirmed = window.confirm(questionRef.current);
      if (confirmed) {
        isDiscardingRef.current = true;
        window.location.assign(destination.href);
        // Not the router's move, so it has to be told here. Last, as starting it
        // may give up an earlier one.
        noteMoveStart(destination.href);
      }
    }

    document.addEventListener("click", handleClick, true);
    return () => document.removeEventListener("click", handleClick, true);
  }, [isDirty, links]);

  useEffect(() => {
    if (!isDirty || !links) return;
    // An entry from before the app was loaded reloads the page: not asked twice.
    return watchHistory(
      () => window.confirm(questionRef.current),
      () => {
        isDiscardingRef.current = true;
      }
    );
  }, [isDirty, links]);
}
