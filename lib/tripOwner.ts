// Who owns a shared trip. Every screen and route decides by this.
import { TRIP_CREATOR_ID } from "@/lib/sharedExpenses";

type Owned = { ownerId?: string | null };

/** The owner's actor id; the creator while no other owner is recorded. */
export function ownerIdOf(trip: Owned): string {
  return trip.ownerId ?? TRIP_CREATOR_ID;
}

export function isOwner(viewerId: string, trip: Owned): boolean {
  return viewerId === ownerIdOf(trip);
}

/** The owner field of a reply, left out while the creator owns the trip. */
export function ownerFieldOf(trip: Owned): { ownerId?: string } {
  return trip.ownerId ? { ownerId: trip.ownerId } : {};
}
