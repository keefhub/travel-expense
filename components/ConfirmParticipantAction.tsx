import Dialog from "@/components/Dialog";

export default function ConfirmParticipantAction({
  actionLabel,
  participantName,
  onConfirm,
  onCancel,
}: {
  actionLabel: "Remove" | "Leave";
  participantName: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const message =
    actionLabel === "Remove"
      ? `Remove ${participantName} from the trip?`
      : "Leave this trip?";

  return (
    <Dialog title={message} onClose={onCancel}>
      <div className="flex flex-col gap-2">
        <button type="button" className="btn-danger" onClick={onConfirm}>
          {actionLabel}
        </button>
        <button type="button" className="btn-secondary" data-initial-focus onClick={onCancel}>
          Cancel
        </button>
      </div>
    </Dialog>
  );
}
