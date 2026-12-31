"use client";

import { useState } from "react";
import CategoryManager from "@/components/CategoryManager";
import TripLoadState from "@/components/TripLoadState";
import { useCategoryActions } from "@/hooks/useCategoryActions";
import { useSharedTrip } from "@/hooks/useSharedTrip";
import type { TripViewer } from "@/lib/membership";
import type { TripFailure } from "@/lib/tripApi";
import { categoryNameProblem, fetchTripCategories } from "@/lib/tripCategories";
import type { Category } from "@/lib/types";

type CategoryListProps = {
  viewer: TripViewer;
  categories: Category[];
  setCategories: (categories: Category[]) => void;
  reload: () => void;
  reportFailure: (failure: TripFailure) => boolean;
  pageReadMark: () => number;
  notice: string | null;
  showNotice: (notice: string | null) => void;
};

function CategoryList({
  viewer,
  categories,
  setCategories,
  reload,
  reportFailure,
  pageReadMark,
  notice,
  showNotice,
}: CategoryListProps) {
  const actions = useCategoryActions({
    viewer,
    setCategories,
    reload,
    pageReadMark,
    reportFailure: (failure) => {
      if (failure.kind !== "category-changed") return reportFailure(failure);
      showNotice(failure.message);
      return true;
    },
  });

  // The notice stays until something is sent; an unusable name never is.
  function clearNoticeFor(name: string) {
    if (categoryNameProblem(name) === null) showNotice(null);
  }

  return (
    <CategoryManager
      categories={categories}
      add={(name) => {
        clearNoticeFor(name);
        return actions.add(name);
      }}
      rename={(from, to) => {
        clearNoticeFor(to);
        return actions.rename(from, to);
      }}
      remove={(name) => {
        showNotice(null);
        return actions.remove(name);
      }}
      notice={notice}
    />
  );
}

// The screen where any member of a shared trip manages its categories.
export default function TripCategories({ token }: { token: string }) {
  const { state, reload, setData, reportFailure, pageReadMark } = useSharedTrip(
    token,
    fetchTripCategories
  );
  const [notice, setNotice] = useState<string | null>(null);

  if (state.status !== "ready") {
    return <TripLoadState heading="Categories" state={state} onRetry={reload} />;
  }

  return (
    <CategoryList
      viewer={state.viewer}
      categories={state.data}
      setCategories={setData}
      reload={reload}
      reportFailure={reportFailure}
      pageReadMark={pageReadMark}
      notice={notice}
      showNotice={setNotice}
    />
  );
}
