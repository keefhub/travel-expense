// The screens a shared trip links to. A null label hides the link from that role.
export type TripScreen = "expenses" | "balances" | "participants" | "rates" | "edit";

export const TRIP_SCREENS: Record<
  TripScreen,
  {
    path: string;
    label: { creator: string | null; participant: string | null };
  }
> = {
  expenses: {
    path: "expenses",
    label: { creator: "Expenses", participant: "Expenses" },
  },
  balances: {
    path: "balances",
    label: { creator: "View balances", participant: "View balances" },
  },
  participants: {
    path: "participants",
    label: { creator: "Manage participants", participant: "View participants" },
  },
  rates: {
    path: "rates",
    label: { creator: "Exchange rates", participant: "Exchange rates" },
  },
  edit: {
    path: "edit",
    label: { creator: "Edit trip details", participant: null },
  },
};
