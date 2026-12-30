"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { SaveOutcome, Trip } from "@/lib/types";
import { addCategory, getAllCategories } from "@/lib/categories";
import { localToday } from "@/lib/localDate";
import { getExpenses, saveExpenses } from "@/lib/storage";
import useUnsavedChangesWarning from "@/hooks/useUnsavedChangesWarning";
import { useSubmitOnce } from "@/hooks/useSubmitOnce";
import {
  getInitialExpenseFormValues,
  validateExpenseForm,
  submitExpense,
  EXPENSE_SAVED_FLAG_KEY,
  type ExpenseFormValues,
  type ExpenseValidationResult,
} from "@/lib/expenses";
import AddCategoryModal from "@/components/AddCategoryModal";
import ExpenseFields from "@/components/ExpenseFields";

export default function ExpenseForm({ trip }: { trip: Trip }) {
  const router = useRouter();
  const [values, setValues] = useState<ExpenseFormValues>(() =>
    getInitialExpenseFormValues(trip, localToday())
  );
  const [initialValues] = useState(values);
  const isDirty = JSON.stringify(values) !== JSON.stringify(initialValues);
  useUnsavedChangesWarning(isDirty);
  const [errors, setErrors] = useState<ExpenseValidationResult["errors"]>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const { pending, run } = useSubmitOnce();

  const [categories, setCategories] = useState(() => getAllCategories());
  const [showAddCategory, setShowAddCategory] = useState(false);
  const categoryNames = categories.map((c) => c.name);
  const dateWarning = validateExpenseForm(values, trip, categoryNames).warnings.date;

  function add(name: string): SaveOutcome {
    const result = addCategory(name);
    if (result.ok) return { saved: true };
    if (result.reason === "duplicate") {
      return { saved: false, message: "This category already exists." };
    }
    if (result.reason === "storage") {
      return { saved: false, message: result.error };
    }
    return { saved: false, message: "Enter a category name." };
  }

  function save(): "done" | "again" {
    const result = submitExpense(values, trip, categoryNames, {
      getExpenses,
      saveExpenses,
      generateId: () => crypto.randomUUID(),
    });
    if (result.status === "invalid") {
      setErrors(result.errors);
      setSaveError(null);
      return "again";
    }
    if (result.status === "storage-error") {
      setErrors({});
      setSaveError(result.error);
      return "again";
    }
    setErrors({});
    setSaveError(null);
    window.sessionStorage.setItem(EXPENSE_SAVED_FLAG_KEY, "1");
    router.push("/");
    return "done";
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    run(save);
  }

  return (
    <>
      <form onSubmit={handleSubmit} className="page">
        <h1 className="page-title">Record an expense</h1>

        <ExpenseFields
          values={values}
          onChange={setValues}
          errors={errors}
          dateWarning={dateWarning}
          categoryNames={categoryNames}
          onAddCategory={() => setShowAddCategory(true)}
        />

        {saveError && (
          <p role="alert" className="notice notice-danger">
            {saveError}
          </p>
        )}

        <button type="submit" className="btn-primary" disabled={pending}>
          Save expense
        </button>
      </form>

      {showAddCategory && (
        <AddCategoryModal
          add={add}
          onAdded={(name) => {
            setCategories(getAllCategories());
            setValues({ ...values, category: name });
            setShowAddCategory(false);
          }}
          onCancel={() => setShowAddCategory(false)}
        />
      )}
    </>
  );
}
