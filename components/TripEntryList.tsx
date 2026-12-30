import Link from "next/link";
import type { SwitcherEntry, TripRole } from "@/lib/tripSwitcher";

const ROLE_LABEL: Record<TripRole, string> = {
  created: "Created",
  joined: "Joined",
};

// The dash is for a screen reader; on screen, weight and colour separate the two.
export function EntryName({ entry }: { entry: SwitcherEntry }) {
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

/** The trips this device holds, one link each. `current` is the row marked as on screen. */
export default function TripEntryList({
  entries,
  current,
  onSelect,
}: {
  entries: SwitcherEntry[];
  current?: SwitcherEntry;
  onSelect?: () => void;
}) {
  return (
    <ul className="list-card">
      {entries.map((entry) => (
        <li key={entry.href}>
          <Link
            href={entry.href}
            onClick={onSelect}
            aria-current={entry === current ? "true" : undefined}
            className={`row ${entry === current ? "bg-(--accent-soft)" : ""}`}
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
  );
}
