import { useCallback, useEffect, useRef } from "react";

// Called when a request is sent, returns what tells whether the person is still
// on that screen: a late reply must not move someone who has gone elsewhere. The
// address changes before the screen does, so both are asked.
export function useStillHere(): () => () => boolean {
  const shownRef = useRef(false);
  useEffect(() => {
    shownRef.current = true;
    return () => {
      shownRef.current = false;
    };
  }, []);

  return useCallback(() => {
    const path = window.location.pathname;
    return () => shownRef.current && window.location.pathname === path;
  }, []);
}
