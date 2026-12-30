/** The title of an expense screen, with the amount as its one large figure. */
/** `amount` is already written out, as its screen writes money. */
export function ExpenseHeading({ currency, amount }: { currency: string; amount: string }) {
  return (
    <div className="flex flex-col gap-1">
      <h1 className="text-sm font-medium text-(--muted)">Expense details</h1>
      <p className="font-mono text-4xl leading-tight font-semibold tracking-tighter break-words">
        <span className="text-xl font-medium tracking-normal text-(--muted)">{currency} </span>
        {amount}
      </p>
    </div>
  );
}

/** What was recorded, one labelled row each. */
export function FieldList({
  fields,
}: {
  fields: { label: string; value: string; mono?: boolean }[];
}) {
  return (
    <ul className="list-card">
      {fields.map((field) => (
        <li key={field.label} className="row items-baseline">
          <span className="shrink-0 text-sm text-(--muted)">{field.label}</span>
          <span className={`min-w-0 text-right break-words ${field.mono ? "font-mono" : ""}`}>
            {field.value}
          </span>
        </li>
      ))}
    </ul>
  );
}
