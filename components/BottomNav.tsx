"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { homeEntry } from "@/lib/deviceTrips";
import { readOldTrip } from "@/lib/oldTrip";
import { viewedTripToken } from "@/lib/tripSwitcher";
import { useStoredOnce } from "@/hooks/useStoredOnce";

// A bar along the bottom on a phone, where a thumb reaches it, and along the top above `md`.
// app/layout.tsx leaves the matching space.
export default function BottomNav() {
  const pathname = usePathname();
  const mounted = useStoredOnce(() => true);

  // Storage is read on each render once mounted: this bar never remounts.
  const viewed = viewedTripToken(pathname);
  const home = mounted === true ? homeEntry() : null;
  const hasOldTrip = mounted === true && readOldTrip().status !== "none";
  // "Home" and "Add Expense" act on the trip on screen, else on the one the app
  // opens on. While an old trip exists, "Home" leads to "/", which offers it.
  const viewedPath = viewed !== null ? `/trips/${viewed}` : null;
  const tripPath = viewedPath ?? home?.href ?? null;
  const items = [
    { href: viewedPath ?? (hasOldTrip ? "/" : (home?.href ?? "/")), label: "Home" },
    { href: tripPath !== null ? `${tripPath}/expenses/new` : "/", label: "Add Expense" },
    { href: "/settings", label: "Settings" },
  ];

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-(--border) bg-(--surface) pb-[env(safe-area-inset-bottom)] md:top-0 md:bottom-auto md:border-t-0 md:border-b md:pb-0"
    >
      <ul className="mx-auto flex max-w-xl items-center justify-between gap-1 px-2 md:justify-center md:gap-2">
        {items.map((item) => {
          // With no trip held, "Add Expense" leads to "/" but only "Home" is it.
          const isActive =
            pathname === item.href && !(item.label === "Add Expense" && item.href === "/");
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
