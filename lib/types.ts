export interface Trip {
  destinationCountry: string;
  currency: string;
  startDate: string;
  endDate: string;
  budget?: number;
}

export interface Category {
  name: string;
  isDefault: boolean;
}

// How a save ended. `message` is the failure to show under the fields; null means
// the screen has already dealt with it.
export type SaveOutcome =
  | { saved: true }
  | { saved: false; message: string | null };

export interface Expense {
  id: string;
  amount: number;
  currency: string;
  category: string;
  date: string;
  paymentMethod: string;
  location: string;
  description?: string;
}

export interface ExchangeRate {
  currency: string;
  rate: number;
}

export interface SharedTripLink {
  tripId: string;
  shareToken: string;
  creatorToken: string;
}

export interface SharedTripSummary {
  id: string;
  destinationCountry: string;
  currency: string;
  startDate: string;
  endDate: string;
}

// What a member of a trip is told about it.
export type SharedTripDetails = SharedTripSummary & {
  budget?: number;
  editedByName?: string;
  ownerId?: string; // a participant id; left out while the creator owns the trip
};

export type CreatedTrip = SharedTripLink & { trip: SharedTripSummary };

export interface JoinedTrip {
  tripId: string;
  shareToken: string;
  participantId: string;
  participantToken: string;
  participantName: string;
  trip: SharedTripSummary;
}

export interface ParticipantSummary {
  id: string;
  name: string;
}

// Everyone on a trip. `participants` never holds the creator.
export interface TripMembers {
  participants: ParticipantSummary[];
  creatorName: string | null; // null = the creator has not given a name
  ownerId?: string; // a participant id; left out while the creator owns the trip
  creatorLeft?: true; // left out while the creator is on the trip
}

export interface SharedExpenseShare {
  participantId: string | null; // null = the trip creator
  name: string; // snapshot at attribution time; survives participant removal
  amount: number;
}

export interface SharedExpense {
  id: string;
  tripId: string;
  amount: number;
  currency: string;
  category: string;
  date: string; // "YYYY-MM-DD"
  paymentMethod: string;
  location: string;
  description?: string;
  payerParticipantId: string | null; // null = the trip creator
  payerName: string; // snapshot, same rationale as SharedExpenseShare.name
  // Who paid what, at least one; payerParticipantId and payerName are the first.
  payers: SharedExpenseShare[];
  shares: SharedExpenseShare[];
  version: number;
  evenSplit: boolean;
  editedByName?: string; // left out when never edited
}

export interface SharedExchangeRate {
  id: string;
  tripId: string;
  currency: string;
  rate: number;
}

// One currency of a trip's rate list. `rate` is null when none is saved.
export type TripRate = {
  currency: string;
  rate: number | null;
  setByName?: string;
};

export type TripRates = { tripCurrency: string; rates: TripRate[] };

export interface BalanceLine {
  fromId: string; // TRIP_CREATOR_ID (from lib/sharedExpenses.ts) or a Participant id
  fromName: string;
  toId: string;
  toName: string;
  amount: number; // trip-currency, rounded to 2 decimal places
}

// One entry of a shared trip's settlement history.
export interface SharedSettlement {
  id: string;
  fromId: string; // TRIP_CREATOR_ID or a participant id, as in BalanceLine
  fromName: string;
  toId: string;
  toName: string;
  amount: number; // trip currency, as stored
  recordedAt: string; // ISO 8601 instant (the row's createdAt)
  recordedByName?: string; // left out when not recorded
  undoneAt?: string; // ISO 8601 instant; left out unless undone
  undoneByName?: string; // present exactly when undoneAt is
}

// What is owed within one currency of a trip.
export type UnsettledTotals = { currency: string; lines: BalanceLine[] };
export type TripUnsettled = {
  missingCurrencies: string[];
  totals: UnsettledTotals[];
};

export interface TripBalancesResult {
  lines: BalanceLine[];
  isComplete: boolean;
  missingCurrencies: string[]; // non-trip currencies used in expenses with no rate on file
}
