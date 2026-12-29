"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export const NAV_ITEMS = [
  { href: "/", label: "Home" },
  { href: "/expenses/new", label: "Add Expense" },
  { href: "/categories", label: "Categories" },
  { href: "/settings", label: "Settings" },
] as const;

// A bar along the bottom on a phone, where a thumb reaches it, and along the top above `md`.
// app/layout.tsx leaves the matching space.
export default function BottomNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-(--border) bg-(--surface) pb-[env(safe-area-inset-bottom)] md:top-0 md:bottom-auto md:border-t-0 md:border-b md:pb-0"
    >
      <ul className="mx-auto flex max-w-xl items-center justify-between gap-1 px-2 md:justify-center md:gap-2">
        {NAV_ITEMS.map((item) => {
          const isActive = pathname === item.href;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className="group flex min-h-15 items-center text-sm focus-visible:outline-none"
              >
                <span
                  className={`rounded-full px-3 py-2 whitespace-nowrap group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-(--accent) ${
                    isActive
                      ? "bg-(--accent-soft) font-semibold text-(--accent-text)"
                      : item.href === "/expenses/new"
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
