import ConfirmPanel from "@/components/ConfirmPanel";

export default function ResetAppDataConfirm({
  shared,
  hasJoinedTrips,
  error,
  onConfirm,
  onCancel,
}: {
  shared: boolean;
  hasJoinedTrips: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <ConfirmPanel
      title="Reset app data?"
      headingLevel={1}
      confirmLabel={shared ? "Delete private data" : "Delete all app data"}
      tone="danger"
      pending={false}
      error={error}
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      <p>
        {shared
          ? "Resetting deletes the expenses, exchange rates and your own categories on this device. Your shared trip stays, for you and for your friends. This cannot be undone."
          : "Resetting deletes your trip, expenses, categories, and exchange rates. This cannot be undone."}
      </p>
      {hasJoinedTrips && <p>Trips you joined stay on this device.</p>}
    </ConfirmPanel>
  );
}
