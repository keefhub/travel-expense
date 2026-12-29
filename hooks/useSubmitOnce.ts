import { useRef, useState } from "react";

type SubmitOutcome = "done" | "again";

// Runs one task at a time. The ref closes the gate before React re-renders, so a
// second call in the same tick is ignored.
export function useSubmitOnce(): {
  pending: boolean;
  run: (task: () => SubmitOutcome | Promise<SubmitOutcome>) => void;
} {
  const closed = useRef(false);
  const [pending, setPending] = useState(false);

  async function attempt(task: () => SubmitOutcome | Promise<SubmitOutcome>) {
    let outcome: SubmitOutcome = "again";
    try {
      outcome = await task();
    } finally {
      if (outcome === "again") {
        closed.current = false;
        setPending(false);
      }
    }
  }

  function run(task: () => SubmitOutcome | Promise<SubmitOutcome>) {
    if (closed.current) return;
    closed.current = true;
    setPending(true);
    void attempt(task);
  }

  return { pending, run };
}
