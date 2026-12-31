// Shown when the list a new trip would go into cannot be read. The damaged text
// is only ever put aside when the person asks for it.
export default function DamagedListNotice({
  pending,
  onStartNew,
}: {
  pending: boolean;
  onStartNew: () => void;
}) {
  return (
    <>
      <p role="alert" className="notice notice-danger">
        The list of trips saved on this device is damaged, so this trip cannot be
        added to it. You can start a new list. The damaged list is kept on this
        device, but the app cannot open its trips.
      </p>
      <button
        type="button"
        className="btn-secondary"
        disabled={pending}
        onClick={onStartNew}
      >
        Start a new list
      </button>
    </>
  );
}
