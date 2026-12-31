"use client";

import { useRef, useState } from "react";
import type { TripViewer } from "@/lib/membership";
import { createRetryKeys } from "@/lib/paymentRetry";
import type { TripFailure, TripResult } from "@/lib/tripApi";
import {
  addTripCategory,
  categoryNameProblem,
  deleteTripCategory,
  fetchTripCategories,
  renameTripCategory,
} from "@/lib/tripCategories";
import { isUnconfirmed } from "@/lib/tripErrors";
import type { Category, SaveOutcome } from "@/lib/types";

// The one way a shared screen changes a trip's categories.
export function useCategoryActions({
  viewer,
  setCategories,
  reload,
  reportFailure,
  pageReadMark = () => 0,
}: {
  viewer: TripViewer;
  setCategories: (categories: Category[]) => void;
  reload: () => void;
  // True when the screen has dealt with the failure.
  reportFailure: (failure: TripFailure) => boolean;
  // A re-read older than the screen's own read is ignored.
  pageReadMark?: () => number;
}): {
  add(name: string): Promise<SaveOutcome>;
  rename(from: string, to: string): Promise<SaveOutcome>;
  remove(name: string): Promise<SaveOutcome>;
  // Reads the categories again, without loading the screen again.
  refresh(): Promise<void>;
} {
  // One key per typed name, kept until the server has answered its add.
  const [retryKeys] = useState(createRetryKeys);
  // Bumped by each re-read and stored change: an older re-read is ignored.
  const newestRef = useRef(0);

  async function refresh(): Promise<void> {
    const current = ++newestRef.current;
    const mark = pageReadMark();
    const result = await fetchTripCategories(viewer);
    if (current !== newestRef.current || mark !== pageReadMark()) return;
    if (result.ok) setCategories(result.data);
    // Acts on a confirmed refusal only; any other failure changes nothing.
    else reportFailure(result.failure);
  }

  // `reread` is how the screen catches up when the server says it is behind.
  function outcomeOf(
    result: TripResult<Category[]>,
    reread: () => void = reload
  ): SaveOutcome {
    if (result.ok) {
      newestRef.current += 1;
      setCategories(result.data);
      return { saved: true };
    }
    const { failure } = result;
    const handled = reportFailure(failure);
    if (failure.kind === "category-changed") reread();
    // Someone else added the name: show it.
    if (failure.kind === "category-exists") void refresh();
    return { saved: false, message: handled ? null : failure.message };
  }

  // After a confirmed rename or delete, an earlier add is a different add.
  function afterChange(result: TripResult<Category[]>): SaveOutcome {
    if (result.ok) retryKeys.clear();
    return outcomeOf(result);
  }

  return {
    async add(name) {
      const problem = categoryNameProblem(name);
      if (problem !== null) return { saved: false, message: problem };

      const result = await addTripCategory(viewer, name, retryKeys.keyFor(name));
      if (result.ok || !isUnconfirmed(result.failure)) retryKeys.forget(name);
      // Only the categories are read again: the form around the add keeps what
      // was typed even if that read fails.
      return outcomeOf(result, () => void refresh());
    },
    async rename(from, to) {
      const problem = categoryNameProblem(to);
      if (problem !== null) return { saved: false, message: problem };

      return afterChange(await renameTripCategory(viewer, from, to));
    },
    async remove(name) {
      return afterChange(await deleteTripCategory(viewer, name));
    },
    refresh,
  };
}
