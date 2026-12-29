// The screens a shared trip links to. A null label hides the link from that role.
export type TripScreen = "balances" | "participants";

export const TRIP_SCREENS: Record<
  TripScreen,
  {
    path: string;
    label: { creator: string | null; participant: string | null };
  }
> = {
  balances: {
    path: "balances",
    label: { creator: "View balances", participant: "View balances" },
  },
  participants: {
    path: "participants",
    label: { creator: "Manage participants", participant: "View participants" },
  },
};
