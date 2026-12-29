"use client";

import { use } from "react";
import SharedTripEdit from "@/components/SharedTripEdit";

export default function SharedTripEditPage(
  props: PageProps<"/trips/[token]/edit">
) {
  const { token } = use(props.params);
  return <SharedTripEdit token={token} />;
}
