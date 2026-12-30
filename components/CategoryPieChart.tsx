import type { CategoryTotal } from "@/lib/currency";

// A single-hue (accent teal, ~173°) lightness ramp, not a hue-per-segment rainbow: see
// design.md §2 "Category chart colors" — an arbitrary hue per segment reads as extra brand
// colors competing with the one-accent system. Category names are already in the legend text,
// so the ramp only needs to be distinguishable, not independently identifying.
function getCategoryColor(index: number, total: number): string {
  const steps = Math.max(total, 1);
  const step = steps === 1 ? 0.3 : index / (steps - 1);
  // Lighter in the dark theme, so the first segment does not sink into the card.
  return `light-dark(hsl(173 50% ${24 + step * 42}%), hsl(173 42% ${38 + step * 44}%))`;
}

// `amountText` is listed under the name. Entries that have it stay listed,
// with no ring, when the amounts add to zero.
export type CategoryEntry = CategoryTotal & { amountText?: string };

type Segment = {
  category: string;
  amountText?: string;
  percent: number;
  start: number;
  end: number;
  color: string;
};

// The amount takes its own line: beside the ring on a phone there is no room
// for it next to the name.
function CategoryLegend({ segments }: { segments: Segment[] }) {
  return (
    <ul className="flex min-w-0 flex-1 flex-col gap-1.5">
      {segments.map((s) => {
        const hasAmount = s.amountText !== undefined;
        return (
          <li key={s.category} className="flex items-baseline gap-2 text-sm">
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 shrink-0 rounded-xs"
              style={{ backgroundColor: s.color }}
            />
            <span
              className={`flex min-w-0 flex-1 ${hasAmount ? "flex-col" : "justify-between gap-2"}`}
            >
              <span className="min-w-0 break-words">
                {s.category}
                <span className="sr-only">: </span>
              </span>
              <span
                className={`flex gap-x-2 font-mono ${hasAmount ? "min-w-0 flex-wrap" : "shrink-0"}`}
              >
                {hasAmount && (
                  <>
                    <span className="min-w-0 break-all">{s.amountText}</span>
                    <span className="sr-only">, </span>
                  </>
                )}
                <span className="text-(--muted)">{s.percent.toFixed(0)}%</span>
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export default function CategoryPieChart({
  categoryTotals,
}: {
  categoryTotals: CategoryEntry[];
}) {
  const total = categoryTotals.reduce((sum, c) => sum + c.amount, 0);
  const hasRing = total > 0;
  if (!hasRing && !categoryTotals.some((c) => c.amountText !== undefined)) {
    return null;
  }

  const segments = categoryTotals.reduce<Segment[]>((acc, c, index) => {
    const percent = hasRing ? (c.amount / total) * 100 : 0;
    const start = acc.length > 0 ? acc[acc.length - 1].end : 0;
    acc.push({
      category: c.category,
      amountText: c.amountText,
      percent,
      start,
      end: start + percent,
      color: getCategoryColor(index, categoryTotals.length),
    });
    return acc;
  }, []);

  // A sliver of card colour after each segment keeps neighbouring shades apart.
  const gap = segments.length > 1 ? 0.6 : 0;
  const gradient = segments
    .map((s) => {
      const edge = Math.max(s.end - gap, s.start);
      return `${s.color} ${s.start}% ${edge}%, var(--surface) ${edge}% ${s.end}%`;
    })
    .join(", ");
  const summary = segments.map((s) => `${s.category} ${s.percent.toFixed(0)}%`).join(", ");

  return (
    <div className="flex items-center gap-5">
      {hasRing && (
        <div
          role="img"
          aria-label={`Spending by category: ${summary}`}
          className="grid h-28 w-28 shrink-0 place-items-center rounded-full"
          style={{ background: `conic-gradient(${gradient})` }}
        >
          <div className="h-14 w-14 rounded-full bg-(--surface)" />
        </div>
      )}
      <CategoryLegend segments={segments} />
    </div>
  );
}
