import ConfirmPanel from "@/components/ConfirmPanel";

export default function ResetAppDataConfirm({
  hasSoloTrip,
  shared,
  keepsCreatedTrips,
  hasJoinedTrips,
  error,
  onConfirm,
  onCancel,
}: {
  hasSoloTrip: boolean;
  shared: boolean;
  keepsCreatedTrips: boolean;
  hasJoinedTrips: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const deletesTrip = hasSoloTrip && !shared;
  const warning = !hasSoloTrip
    ? "Resetting deletes the expenses, exchange rates and your own categories on this device. This cannot be undone."
    : shared
      ? "Resetting deletes the expenses, exchange rates and your own categories on this device. Your shared trip stays, for you and for your friends. This cannot be undone."
      : "Resetting deletes your trip, expenses, categories, and exchange rates. This cannot be undone.";

  return (
    <ConfirmPanel
      title="Reset app data?"
      headingLevel={1}
      confirmLabel={deletesTrip ? "Delete all app data" : "Delete private data"}
      tone="danger"
      pending={false}
      error={error}
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      <p>{warning}</p>
      {keepsCreatedTrips && <p>Trips you created stay on this device.</p>}
      {hasJoinedTrips && <p>Trips you joined stay on this device.</p>}
    </ConfirmPanel>
  );
}
