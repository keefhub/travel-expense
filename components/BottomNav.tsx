"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { homeEntry } from "@/lib/deviceTrips";
import { getTrip } from "@/lib/storage";
import { viewedTripToken } from "@/lib/tripSwitcher";
import { useStoredChanges, useStoredOnce } from "@/hooks/useStoredOnce";

// A bar along the bottom on a phone, where a thumb reaches it, and along the top above `md`.
// app/layout.tsx leaves the matching space.
export default function BottomNav() {
  const pathname = usePathname();
  const mounted = useStoredOnce(() => true);
  useStoredChanges();

  // Storage is read on each render once mounted: this bar never remounts.
  const hasSoloTrip = mounted === true && getTrip() !== null;
  const viewed = viewedTripToken(pathname);
  const home = mounted === true ? homeEntry() : null;
  // "Home" and "Add Expense" act on the trip on screen, else on the one the app
  // opens on. The solo trip's home is "/".
  const tripPath =
    viewed !== null
      ? `/trips/${viewed}`
      : home !== null && home.href !== "/"
        ? home.href
        : null;
  const items = [
    { href: tripPath ?? "/", label: "Home" },
    { href: `${tripPath ?? ""}/expenses/new`, label: "Add Expense" },
    ...(hasSoloTrip ? [{ href: "/categories", label: "Categories" }] : []),
    { href: "/settings", label: "Settings" },
  ];

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-(--border) bg-(--surface) pb-[env(safe-area-inset-bottom)] md:top-0 md:bottom-auto md:border-t-0 md:border-b md:pb-0"
    >
      <ul className="mx-auto flex max-w-xl items-center justify-between gap-1 px-2 md:justify-center md:gap-2">
        {items.map((item) => {
          const isActive = pathname === item.href;
          return (
            <li key={item.label}>
              <Link
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className="group flex min-h-15 items-center text-sm focus-visible:outline-none"
              >
                <span
                  className={`rounded-full px-3 py-2 whitespace-nowrap group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-(--accent) ${
                    isActive
                      ? "bg-(--accent-soft) font-semibold text-(--accent-text)"
                      : item.label === "Add Expense"
                        ? "bg-(--accent) font-semibold text-(--accent-foreground)"
                        : "font-medium text-(--muted) group-hover:text-(--foreground)"
                  }`}
                >
                  {item.label}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
