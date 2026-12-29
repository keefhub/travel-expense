import ConfirmPanel from "@/components/ConfirmPanel";

export default function NewTripConfirm({
  shared,
  onConfirm,
  onCancel,
}: {
  shared: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <ConfirmPanel
      title="Start a new trip?"
      headingLevel={1}
      confirmLabel="Delete and start new trip"
      tone="danger"
      pending={false}
      error={null}
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      <p>
        Starting a new trip deletes your current trip, its expenses, and its exchange rates.{" "}
        {shared && "Your shared trip and its expenses will be deleted for every friend in it. "}
        This cannot be undone.
      </p>
    </ConfirmPanel>
  );
}
