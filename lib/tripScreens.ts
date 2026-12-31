// The screens a shared trip links to. A null label hides the link from them.
export type TripScreen = "expenses" | "balances" | "participants" | "rates" | "categories" | "edit";

export const TRIP_SCREENS: Record<
  TripScreen,
  {
    path: string;
    label: { owner: string | null; member: string | null };
  }
> = {
  expenses: {
    path: "expenses",
    label: { owner: "Expenses", member: "Expenses" },
  },
  balances: {
    path: "balances",
    label: { owner: "View balances", member: "View balances" },
  },
  participants: {
    path: "participants",
    label: { owner: "Manage participants", member: "View participants" },
  },
  rates: {
    path: "rates",
    label: { owner: "Exchange rates", member: "Exchange rates" },
  },
  categories: {
    path: "categories",
    label: { owner: "Categories", member: "Categories" },
  },
  edit: {
    path: "edit",
    label: { owner: "Edit trip details", member: null },
  },
};
