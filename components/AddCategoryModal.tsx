"use client";

import { useState, type FormEvent } from "react";
import { addCategory } from "@/lib/categories";
import Dialog from "@/components/Dialog";
import Field from "@/components/Field";

export default function AddCategoryModal({
  onAdded,
  onCancel,
}: {
  onAdded: (name: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const result = addCategory(name);
    if (!result.ok) {
      if (result.reason === "duplicate") {
        setError("This category already exists.");
      } else if (result.reason === "storage") {
        setError(result.error);
      } else {
        setError("Enter a category name.");
      }
      return;
    }
    onAdded(name.trim());
  }

  return (
    <Dialog title="Add category" onClose={onCancel}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Field id="newCategoryName" label="Category name" error={error}>
          {(control) => (
            <input
              {...control}
              type="text"
              autoComplete="off"
              data-initial-focus
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          )}
        </Field>
        <div className="flex flex-col gap-2">
          <button type="submit" className="btn-primary">
            Add
          </button>
          <button type="button" onClick={onCancel} className="btn-secondary">
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}
