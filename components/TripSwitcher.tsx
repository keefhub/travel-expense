"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
// React 19's types no longer declare a global JSX namespace, so the return type
// below is imported from "react" rather than referenced bare.
import type { JSX } from "react";
import { deviceEntries, homeEntry } from "@/lib/deviceTrips";
import { viewedTripToken, type SwitcherEntry, type TripRole } from "@/lib/tripSwitcher";
import { useStoredOnce } from "@/hooks/useStoredOnce";
import Chevron from "@/components/Chevron";
import Dialog from "@/components/Dialog";

const ROLE_LABEL: Record<TripRole, string> = {
  own: "Own trip",
  created: "Created",
  joined: "Joined",
};

export default function TripSwitcher(): JSX.Element | null {
  const mounted = useStoredOnce(() => true);

  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);

  // Renders nothing on the server and on the first client render, so the
  // markup that hydrates always matches what the server sent. Storage is only
  // read after that.
  if (!mounted) return null;

  // Deliberately uncached and not held in a store: this component is mounted
  // once in the root layout and never remounts across client-side navigation,
  // so a value cached at first mount would never notice a later storage change
  // (for example a joined trip pruned from storage). Recomputing on every
  // render is fresh enough because usePathname() re-renders this component on
  // every navigation, and isOpen toggles it on every open and close.
  const entries = deviceEntries();

  if (entries.length < 2) return null;

  // The trip on screen; on any other address, the one the app opens on.
  const token = viewedTripToken(pathname);
  const homeHref = homeEntry()?.href;
  const activeEntry =
    entries.find((e) => token !== null && e.shareToken === token) ??
    entries.find((e) => e.href === homeHref) ??
    entries[0];

  return (
    <header className="border-b border-(--border) bg-(--surface)">
      <div className="mx-auto flex max-w-xl px-2">
        <button
          type="button"
          aria-label="Switch trip"
          onClick={() => setIsOpen(true)}
          className="btn-text min-h-12 max-w-full gap-2 text-(--foreground)"
        >
          <EntryName entry={activeEntry} />
          <Chevron down />
        </button>
      </div>
      {isOpen && (
        <Dialog title="Switch trip" onClose={() => setIsOpen(false)}>
          <ul className="list-card">
            {entries.map((entry) => (
              <li key={entry.href}>
                <Link
                  href={entry.href}
                  onClick={() => setIsOpen(false)}
                  aria-current={entry === activeEntry ? "true" : undefined}
                  className={`row ${entry === activeEntry ? "bg-(--accent-soft)" : ""}`}
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <EntryName entry={entry} />
                    {entry.dates && (
                      <span className="font-mono text-xs text-(--muted)">
                        {entry.dates.startDate} to {entry.dates.endDate}
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => setIsOpen(false)} className="btn-secondary">
            Close
          </button>
        </Dialog>
      )}
    </header>
  );
}

// The dash is for a screen reader; on screen, weight and colour separate the two.
function EntryName({ entry }: { entry: SwitcherEntry }) {
  return (
    <span className="flex min-w-0 flex-1 items-baseline justify-between gap-2">
      <span className="min-w-0 truncate font-semibold">
        {entry.label}
        <span className="sr-only"> — </span>
      </span>
      <span className="shrink-0 text-sm font-normal text-(--muted)">{ROLE_LABEL[entry.role]}</span>
    </span>
  );
}
