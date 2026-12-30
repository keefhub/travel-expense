"use client";

import { useState, type FormEvent } from "react";
import NameField from "@/components/NameField";
import { useSubmitOnce } from "@/hooks/useSubmitOnce";
import { nameProblem } from "@/lib/names";
import { renameParticipant } from "@/lib/participants";
import type { ParticipantAuth, TripFailure } from "@/lib/tripApi";

export interface NameChange {
  tripId: string;
  participantId: string; // the viewer's own; the creator's is TRIP_CREATOR_ID
  auth: ParticipantAuth;
  initialName: string;
  reportFailure(failure: TripFailure): boolean;
  onSaved(name: string): void;
}

export default function ChangeNameForm({
  tripId,
  participantId,
  auth,
  initialName,
  reportFailure,
  onSaved,
  onCancel,
}: NameChange & { onCancel(): void }) {
  const [name, setName] = useState(initialName);
  const [nameError, setNameError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const { pending, run } = useSubmitOnce();

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    run(async () => {
      const problem = nameProblem(name);
      setNameError(problem);
      setSaveError(null);
      if (problem !== null) return "again";

      const result = await renameParticipant(tripId, participantId, name, auth);
      if (!result.ok) {
        if (!reportFailure(result.failure)) {
          setSaveError(
            `Your name could not be changed. ${result.failure.message}`
          );
        }
        return "again";
      }

      onSaved(result.data.name);
      return "done";
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex basis-full flex-col gap-2 py-2">
      <NameField
        id="changeName"
        value={name}
        onChange={setName}
        error={nameError}
        autoFocus
      />
      {saveError && (
        <p role="alert" className="notice notice-danger">
          {saveError}
        </p>
      )}
      <button type="submit" className="btn-primary" disabled={pending}>
        Save name
      </button>
      <button
        type="button"
        className="btn-secondary"
        onClick={onCancel}
        disabled={pending}
      >
        Cancel
      </button>
    </form>
  );
}
