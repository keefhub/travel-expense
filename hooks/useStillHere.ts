import { useCallback, useEffect, useRef } from "react";
import { afterHistoryStep, isStayingAt } from "@/lib/historyGuard";

// Called when a request is sent, returns what moves the person on when the reply
// lands: a late reply must not move someone who has gone elsewhere, or is on the
// way there. On Back the address changes before the screen does, on a link only
// once the next page has been fetched, so all three are asked. With the screen
// still shown, the person may yet stay, as after "Cancel" on the question about
// leaving: the move waits until they do, and is dropped with the screen.
export function useStillHere(): () => (move: () => void) => void {
  const shownRef = useRef(false);
  const stopWaitingRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    shownRef.current = true;
    return () => {
      shownRef.current = false;
      stopWaitingRef.current?.();
      stopWaitingRef.current = null;
    };
  }, []);

  return useCallback(() => {
    const path = window.location.pathname;
    return (move) => {
      if (!shownRef.current) return;
      if (isStayingAt(path)) {
        move();
        return;
      }
      const stopWaiting = afterHistoryStep(() => {
        if (!isStayingAt(path)) return;
        stopWaiting();
        move();
      });
      stopWaitingRef.current = stopWaiting;
    };
  }, []);
}
