"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import type { SaveOutcome, Trip } from "@/lib/types";
import { getTrip } from "@/lib/storage";
import {
  deleteCategory,
  getAllCategories,
  renameCategory,
} from "@/lib/categories";
import CategoryManager from "@/components/CategoryManager";

type TripSnapshot = Trip | null | undefined;

function createTripStore() {
  let cached: TripSnapshot;
  let hasRead = false;

  return {
    subscribe(): () => void {
      return () => {};
    },
    getSnapshot(): TripSnapshot {
      if (!hasRead) {
        cached = getTrip();
        hasRead = true;
      }
      return cached;
    },
    getServerSnapshot(): TripSnapshot {
      return undefined;
    },
  };
}

// The manager over the device's own category list.
function SoloCategoryManager() {
  const [categories, setCategories] = useState(() => getAllCategories());

  function rename(from: string, to: string): SaveOutcome {
    const result = renameCategory(from, to);
    if (result.ok) {
      setCategories(getAllCategories());
      return { saved: true };
    }
    if (result.reason === "duplicate") {
      return { saved: false, message: "This category already exists." };
    }
    if (result.reason === "storage") {
      return { saved: false, message: result.error };
    }
    if (result.reason === "invalid") {
      return { saved: false, message: "Enter a category name." };
    }
    // "default" or "not-found" shouldn't normally happen — rename is only offered for
    // a custom category that was present in the list a moment ago — but could arise
    // from a concurrent change elsewhere (e.g. another tab deleting it mid-edit).
    return {
      saved: false,
      message: "This category could not be renamed. It may have been changed elsewhere.",
    };
  }

  function remove(name: string): SaveOutcome {
    const result = deleteCategory(name);
    if (result.ok) {
      setCategories(getAllCategories());
      return { saved: true };
    }
    return {
      saved: false,
      message:
        result.reason === "storage" ? result.error : "Could not delete this category.",
    };
  }

  return <CategoryManager categories={categories} rename={rename} remove={remove} />;
}

export default function CategoriesPage() {
  const router = useRouter();
  const [store] = useState(createTripStore);
  const trip = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);

  useEffect(() => {
    if (trip === null) {
      router.replace("/");
    }
  }, [trip, router]);

  if (trip === undefined || trip === null) {
    return null;
  }

  return <SoloCategoryManager />;
}
