"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import DamagedListNotice from "@/components/DamagedListNotice";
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
import { heldTrip } from "@/lib/deviceTrips";
import { createRetryKeys } from "@/lib/paymentRetry";
import {
  validateJoinName,
  resolveTripByToken,
  joinTrip,
  keptJoinKey,
  forgetJoinKey,
} from "@/lib/join";
import { isStillOn } from "@/lib/membership";
import {
  SAVE_ERROR_MESSAGE,
  isTripListDamaged,
  setAsideTripList,
} from "@/lib/storage";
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

export default function JoinTrip({ token }: { token: string }) {
  const router = useRouter();
  const [view, setView] = useState<ViewState>({ status: "loading" });
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isListDamaged, setListDamaged] = useState(false);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const { pending, run } = useSubmitOnce();
  const [retryKeys] = useState(createRetryKeys);
  const resolveLink = useCallback(
    async (isNewest: () => boolean) => {
      // A device that already holds this trip is sent to it, never joined again,
      // unless the server says it is no longer on it.
      const holds = await isStillOn(token);
      if (!isNewest()) return;
      if (holds) {
        router.replace(`/trips/${token}`);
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
        const stillHeld = await isStillOn(held.shareToken);
        if (!isNewest()) return;
        if (stillHeld) {
          router.replace(`/trips/${held.shareToken}`);
          return;
        }
      }

      setView({ status: "ready", trip });
    },
    [token, router]
  );
  const { reload } = useNewestRead(resolveLink);

  function join() {
    run(async () => {
      const validation = validateJoinName(name);
      if (validation.error) {
        setNameError(validation.error);
        setSubmitError(null);
        return "again";
      }

      setNameError(null);
      setSubmitError(null);
      // Asked before joining: this device could not remember it.
      const damaged = isTripListDamaged("joinedTrips");
      setListDamaged(damaged);
      if (damaged) return "again";

      // One key for this link in this tab: a join sent again, whatever the name
      // by then, is the same person.
      const key = keptJoinKey(token, () => retryKeys.keyFor(token));
      const result = await joinTrip(token, name, key);
      if (!result.ok) {
        setSubmitError(result.failure.message);
        return "again";
      }

      if (result.data.persisted) forgetJoinKey(token);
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

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    join();
  }

  function startNewList() {
    const { ok } = setAsideTripList("joinedTrips");
    setListDamaged(false);
    if (ok) return join();
    setSubmitError(SAVE_ERROR_MESSAGE);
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
          {isListDamaged && (
            <DamagedListNotice pending={pending} onStartNew={startNewList} />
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
