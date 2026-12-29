"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import JoinedTripSummary from "@/components/JoinedTripSummary";
import TripLoadState from "@/components/TripLoadState";
import type { JoinedTrip, SharedTripSummary } from "@/lib/types";
import { getJoinedTrips, getSharedTripLink } from "@/lib/storage";
import {
  findJoinedTrip,
  validateJoinName,
  resolveTripByToken,
  joinTrip,
} from "@/lib/join";
import type { TripFailure } from "@/lib/tripApi";
import { TRIP_ERRORS } from "@/lib/tripErrors";

type ViewState =
  | { status: "loading" }
  | { status: "invalid" }
  | { status: "failed"; kind: TripFailure["kind"] }
  | { status: "ready"; trip: SharedTripSummary }
  | { status: "joined"; joinedTrip: JoinedTrip };

export default function JoinTrip({ token }: { token: string }) {
  const router = useRouter();
  const [view, setView] = useState<ViewState>({ status: "loading" });
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const inFlightRef = useRef(false);
  // Bumped by "Retry". Only the newest look-up of the link may change the screen.
  const [attempt, setAttempt] = useState(0);
  const latestRef = useRef(0);

  useEffect(() => {
    async function resolveLink() {
      const current = ++latestRef.current;

      // A device that already holds this trip is sent to it, never joined again.
      if (getSharedTripLink()?.shareToken === token) {
        router.replace("/");
        return;
      }
      if (findJoinedTrip(getJoinedTrips(), token) !== null) {
        router.replace(`/trips/${token}`);
        return;
      }

      const result = await resolveTripByToken(token);
      if (current !== latestRef.current) return;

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
      if (getSharedTripLink()?.tripId === trip.id) {
        router.replace("/");
        return;
      }
      const held = getJoinedTrips().find((entry) => entry.tripId === trip.id);
      if (held !== undefined) {
        router.replace(`/trips/${held.shareToken}`);
        return;
      }

      setView({ status: "ready", trip });
    }

    void resolveLink();
    return () => {
      latestRef.current += 1;
    };
  }, [token, router, attempt]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setIsPending(true);

    const validation = validateJoinName(name);
    if (validation.error) {
      setNameError(validation.error);
      setSubmitError(null);
      inFlightRef.current = false;
      setIsPending(false);
      return;
    }

    setNameError(null);
    try {
      const result = await joinTrip(token, name);
      if (result.ok) {
        setView({ status: "joined", joinedTrip: result.data.joined });
        if (!result.data.persisted) {
          setStorageWarning(
            "This device could not remember that you joined. If you leave this page, use the link again to rejoin."
          );
        }
      } else {
        setSubmitError(result.failure.message);
      }
    } finally {
      inFlightRef.current = false;
      setIsPending(false);
    }
  }

  if (view.status === "loading") {
    return null;
  }

  if (view.status === "invalid") {
    return (
      <div className="flex flex-col gap-4 p-4">
        <h1 className="text-xl font-semibold">Join a trip</h1>
        <p role="alert">{TRIP_ERRORS["link-invalid"].message}</p>
      </div>
    );
  }

  if (view.status === "failed") {
    return (
      <TripLoadState
        heading="Join a trip"
        state={view}
        onRetry={() => setAttempt((count) => count + 1)}
      />
    );
  }

  if (view.status === "ready") {
    const { trip } = view;
    return (
      <div className="flex flex-col gap-4 p-4">
        <h1 className="text-xl font-semibold">Join a trip</h1>
        <p>
          You are joining a trip to {trip.destinationCountry}, {trip.startDate}{" "}
          to {trip.endDate}.
        </p>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label htmlFor="participantName">Your name</label>
            <input
              id="participantName"
              type="text"
              maxLength={50}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          {nameError && <p role="alert">{nameError}</p>}
          {submitError && <p role="alert">{submitError}</p>}
          <button
            type="submit"
            className="btn-primary"
            disabled={isPending}
          >
            Join
          </button>
        </form>
      </div>
    );
  }

  return (
    <JoinedTripSummary
      joinedTrip={view.joinedTrip}
      storageWarning={storageWarning}
    />
  );
}
