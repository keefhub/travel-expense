"use client";

import { useRouter } from "next/navigation";
import TripSetupForm from "@/components/TripSetupForm";
import { useStoredOnce } from "@/hooks/useStoredOnce";

// The setup form on any device: a new trip adds to the trips held.
export default function NewTripPage() {
  const router = useRouter();
  // Not before mounting, so nothing typed is lost to hydration.
  const mounted = useStoredOnce(() => true);

  if (!mounted) {
    return null;
  }

  return (
    <TripSetupForm
      onSaved={(access) => router.push(`/trips/${access.shareToken}`)}
    />
  );
}
