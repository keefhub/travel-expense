"use client";

import { use } from "react";
import SharedExpenseList from "@/components/SharedExpenseList";

export default function SharedExpensesPage(
  props: PageProps<"/trips/[token]/expenses">
) {
  const { token } = use(props.params);
  return <SharedExpenseList token={token} />;
}
