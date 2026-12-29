/**
 * A single loading placeholder bar shaped like the content it stands in for.
 *
 * Deliberately static (no pulse/shimmer): design.md §7 bans looping animation, and a loop here
 * would be the one place in the app that violates its own motion rule for the sake of "looking
 * loaded." Compose a handful of these, sized to match the real layout, instead of a spinner.
 */
export default function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`rounded-lg bg-(--border) ${className}`}
    />
  );
}

/** Stands in for a one-column screen while its trip loads over the network. */
export function PageSkeleton() {
  return (
    <div className="page">
      <Skeleton className="h-8 w-44" />
      <Skeleton className="h-56 w-full rounded-[0.875rem]" />
    </div>
  );
}
