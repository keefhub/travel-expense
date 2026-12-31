// Runs before the router exists: see lib/historyGuard.ts.
import { noteMoveStart } from "@/lib/historyGuard";

export function onRouterTransitionStart(url: string): void {
  noteMoveStart(url);
}
