"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import NameField from "@/components/NameField";
import SharedTripHome from "@/components/SharedTripHome";
import SharedTripView from "@/components/SharedTripView";
import { PageSkeleton } from "@/components/Skeleton";
import TripLoadState from "@/components/TripLoadState";
import type {
  JoinedTrip,
  SharedTripDetails,
  SharedTripSummary,
} from "@/lib/types";
import { getTrip } from "@/lib/storage";
import { heldTrip, type HeldTrip } from "@/lib/deviceTrips";
import { validateJoinName, resolveTripByToken, joinTrip } from "@/lib/join";
import { resolveViewer } from "@/lib/membership";
import { useNewestRead, type SharedTripState } from "@/hooks/useSharedTrip";
import { useSubmitOnce } from "@/hooks/useSubmitOnce";
import { TRIP_ERRORS } from "@/lib/tripErrors";

type ViewState =
  | { status: "loading" }
  | { status: "invalid" }
  | Extract<SharedTripState<never>, { status: "failed" }>
  | { status: "ready"; trip: SharedTripSummary }
  | {
      status: "joined";
      joinedTrip: JoinedTrip;
      details: SharedTripDetails;
      persisted: boolean;
    };

// Where a device that already holds the trip is sent. The old single link with a
// solo trip opens the app's home.
function heldTripHref(held: HeldTrip): string {
  if (held.role === "creator" && held.source === "link" && getTrip() !== null) {
    return "/";
  }
  return `/trips/${held.shareToken}`;
}

export default function JoinTrip({ token }: { token: string }) {
  const router = useRouter();
  const [view, setView] = useState<ViewState>({ status: "loading" });
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const { pending, run } = useSubmitOnce();
  const resolveLink = useCallback(
    async (isNewest: () => boolean) => {
      // A device that already holds this trip is sent to it, never joined again.
      const viewer = resolveViewer(token);
      if (viewer !== null) {
        router.replace(
          heldTripHref(
            viewer.role === "creator"
              ? { role: "creator", shareToken: token, source: viewer.source }
              : { role: "participant", shareToken: token }
          )
        );
        return;
      }

      const result = await resolveTripByToken(token);
      if (!isNewest()) return;

      if (!result.ok) {
        const { kind } = result.failure;
        setView(
          kind === "link-invalid"
            ? { status: "invalid" }
            : { status: "failed", kind }
        );
        return;
      }

      // The same trip held under another link, the creator's or a member's.
      const trip = result.data;
      const held = heldTrip(trip.id);
      if (held !== null) {
        router.replace(heldTripHref(held));
        return;
      }

      setView({ status: "ready", trip });
    },
    [token, router]
  );
  const { reload } = useNewestRead(resolveLink);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    run(async () => {
      const validation = validateJoinName(name);
      if (validation.error) {
        setNameError(validation.error);
        setSubmitError(null);
        return "again";
      }

      setNameError(null);
      const result = await joinTrip(token, name);
      if (!result.ok) {
        setSubmitError(result.failure.message);
        return "again";
      }

      setView({
        status: "joined",
        joinedTrip: result.data.joined,
        details: result.data.details,
        persisted: result.data.persisted,
      });
      if (!result.data.persisted) {
        setStorageWarning(
          "This device could not remember that you joined. If you leave this page, use the link again to rejoin."
        );
      }
      return "done";
    });
  }

  if (view.status === "loading") {
    return <PageSkeleton />;
  }

  if (view.status === "invalid") {
    return (
      <div className="page">
        <h1 className="page-title">Join a trip</h1>
        <p role="alert" className="notice notice-danger">
          {TRIP_ERRORS["link-invalid"].message}
        </p>
      </div>
    );
  }

  if (view.status === "failed") {
    return (
      <TripLoadState
        heading="Join a trip"
        state={view}
        onRetry={reload}
      />
    );
  }

  if (view.status === "ready") {
    const { trip } = view;
    return (
      <div className="page">
        <h1 className="page-title">Join a trip</h1>
        <p>
          You are joining a trip to {trip.destinationCountry}, {trip.startDate}{" "}
          to {trip.endDate}.
        </p>
        <form onSubmit={handleSubmit} className="card flex flex-col gap-4">
          <NameField
            id="participantName"
            value={name}
            onChange={setName}
            error={nameError}
          />
          {submitError && (
            <p role="alert" className="notice notice-danger">
              {submitError}
            </p>
          )}
          <button
            type="submit"
            className="btn-primary"
            disabled={pending}
          >
            Join
          </button>
        </form>
      </div>
    );
  }

  // The trip's page reads the membership from this device.
  if (view.persisted) {
    return <SharedTripView token={view.joinedTrip.shareToken} />;
  }

  return (
    <SharedTripHome
      shareToken={view.joinedTrip.shareToken}
      trip={view.details}
      memberName={view.joinedTrip.participantName}
      // Someone who has only just joined cannot own the trip yet.
      isOwner={false}
      storageWarning={storageWarning}
    />
  );
}
