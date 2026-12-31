"use client";

import { use } from "react";
import TripCategories from "@/components/TripCategories";

export default function TripCategoriesPage(
  props: PageProps<"/trips/[token]/categories">
) {
  const { token } = use(props.params);
  return <TripCategories token={token} />;
}
