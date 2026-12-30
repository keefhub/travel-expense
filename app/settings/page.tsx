"use client";

import OldTripCard from "@/components/OldTripCard";
import ThemeToggle from "@/components/ThemeToggle";
import { useStoredOnce } from "@/hooks/useStoredOnce";

export default function SettingsPage() {
  // The theme picker reads this device, so nothing renders before mounting.
  const mounted = useStoredOnce(() => true);

  if (!mounted) {
    return null;
  }

  return (
    <div className="page">
      <h1 className="page-title">Settings</h1>
      <OldTripCard />
      <div className="card flex flex-col gap-4">
        <ThemeToggle />
      </div>
    </div>
  );
}
