"use client";

import { use } from "react";
import SharedExchangeRates from "@/components/SharedExchangeRates";

export default function SharedExchangeRatesPage(
  props: PageProps<"/trips/[token]/rates">
) {
  const { token } = use(props.params);
  return <SharedExchangeRates token={token} />;
}
