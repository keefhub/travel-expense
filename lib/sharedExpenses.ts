import type {
  ParticipantSummary,
  SharedExpense,
  SharedExpenseShare,
} from "@/lib/types";
import {
  REPLY_TIMEOUT_MS,
  tripRequest,
  type ParticipantAuth,
  type TripResult,
} from "@/lib/tripApi";

export const TRIP_CREATOR_ID = "__creator__";
// Never collides with a Prisma cuid. Represents the trip creator (who has no
// Participant row) in the attribution UI and domain layer. Converted to/from `null`
// only inside the fetch wrappers below — nowhere else in this module.

export interface AttributionOption {
  id: string; // TRIP_CREATOR_ID, or a real Participant.id
  name: string;
}

export type SplitMethod = "even" | "exact";

export function buildAttributionOptions(
  participants: ParticipantSummary[]
): AttributionOption[] {
  return [
    { id: TRIP_CREATOR_ID, name: "Trip creator" },
    ...participants.map((p) => ({ id: p.id, name: p.name })),
  ];
}

export function calculateEvenSplit(
  totalAmount: number,
  selectedIds: string[]
): Record<string, number> {
  if (selectedIds.length === 0) return {};
  const totalCents = Math.round(totalAmount * 100);
  const n = selectedIds.length;
  const baseCents = Math.floor(totalCents / n);
  const remainderCents = totalCents - baseCents * n;
  const result: Record<string, number> = {};
  selectedIds.forEach((id, index) => {
    const cents =
      index === selectedIds.length - 1 ? baseCents + remainderCents : baseCents;
    result[id] = cents / 100;
  });
  return result;
}

export interface ExactSplitValidation {
  valid: boolean;
  error?: string;
}

export function validateExactSplit(
  totalAmount: number,
  amounts: Record<string, string>,
  selectedIds: string[]
): ExactSplitValidation {
  for (const id of selectedIds) {
    const raw = amounts[id];
    if (
      raw === undefined ||
      raw.trim() === "" ||
      !Number.isFinite(Number(raw.trim())) ||
      Number(raw.trim()) < 0
    ) {
      return {
        valid: false,
        error: "Enter an amount for every selected participant.",
      };
    }
  }

  const sumCents = selectedIds.reduce(
    (sum, id) => sum + Math.round(Number(amounts[id].trim()) * 100),
    0
  );
  const totalCents = Math.round(totalAmount * 100);

  if (sumCents !== totalCents) {
    return { valid: false, error: "The amounts must add up to the total." };
  }

  return { valid: true };
}

export function validateAttribution(
  selectedIds: string[],
  splitMethod: SplitMethod,
  totalAmount: number,
  exactAmounts: Record<string, string>
): { errors: { split?: string } } {
  if (selectedIds.length === 0) {
    return {
      errors: { split: "Select at least one participant for the split." },
    };
  }

  if (splitMethod === "exact") {
    const result = validateExactSplit(totalAmount, exactAmounts, selectedIds);
    if (!result.valid) {
      return { errors: { split: result.error } };
    }
  }

  return { errors: {} };
}

// Structurally identical to the plan's `{ participantId: string | null; amount: number }`
// (a `SharedExpenseShare` without the server-supplied `name` snapshot), expressed via
// Pick so the input shape stays tied to the shared type.
type ShareInput = Pick<SharedExpenseShare, "participantId" | "amount">;

export function toSharesPayload(
  selectedIds: string[],
  splitMethod: SplitMethod,
  totalAmount: number,
  exactAmounts: Record<string, string>
): ShareInput[] {
  const amounts =
    splitMethod === "even"
      ? calculateEvenSplit(totalAmount, selectedIds)
      : Object.fromEntries(
          selectedIds.map((id) => [id, Number(exactAmounts[id].trim())])
        );

  return selectedIds.map((id) => ({
    participantId: id === TRIP_CREATOR_ID ? null : id,
    amount: amounts[id],
  }));
}

export interface CreateSharedExpensePayload {
  amount: number;
  currency: string;
  category: string;
  date: string;
  paymentMethod: string;
  location: string;
  description?: string;
  payerParticipantId: string | null;
  shares: ShareInput[];
}

async function expenseRequest(
  path: string,
  options: Parameters<typeof tripRequest>[1]
): Promise<TripResult<SharedExpense>> {
  const result = await tripRequest<{ expense: SharedExpense }>(path, options);
  if (!result.ok) return result;
  return { ok: true, data: result.data.expense };
}

export async function createSharedExpense(
  tripId: string,
  payload: CreateSharedExpensePayload,
  auth: ParticipantAuth
): Promise<TripResult<SharedExpense>> {
  return expenseRequest(`/api/trips/${tripId}/expenses`, {
    method: "POST",
    auth,
    body: payload,
  });
}

export async function getSharedExpense(
  tripId: string,
  expenseId: string,
  auth: ParticipantAuth
): Promise<TripResult<SharedExpense>> {
  return expenseRequest(`/api/trips/${tripId}/expenses/${expenseId}`, {
    auth,
    timeoutMs: REPLY_TIMEOUT_MS,
  });
}

export async function updateSharedExpenseAttribution(
  tripId: string,
  expenseId: string,
  payerParticipantId: string | null,
  shares: ShareInput[],
  auth: ParticipantAuth
): Promise<TripResult<SharedExpense>> {
  return expenseRequest(`/api/trips/${tripId}/expenses/${expenseId}`, {
    method: "PATCH",
    auth,
    body: { payerParticipantId, shares },
  });
}
