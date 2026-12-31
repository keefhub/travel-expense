import { useCallback, useEffect, useRef } from "react";
import { afterHistoryStep } from "@/lib/historyGuard";

// Called when a request is sent, returns what moves the person on when the reply
// lands: a late reply must not move someone who has gone elsewhere. The address
// changes before the screen does, so both are asked. With the screen still shown
// under another address, the person may yet stay, as after "Cancel" on the
// question about leaving: the move waits until the address is back, and is
// dropped with the screen.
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
      if (window.location.pathname === path) {
        move();
        return;
      }
      const stopWaiting = afterHistoryStep(() => {
        if (window.location.pathname !== path) return;
        stopWaiting();
        move();
      });
      stopWaitingRef.current = stopWaiting;
    };
  }, []);
}
