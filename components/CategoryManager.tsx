"use client";

import { useState, type FormEvent } from "react";
import {
  getAllCategories,
  isDefaultCategoryName,
  renameCategory,
  deleteCategory,
} from "@/lib/categories";
import Field from "@/components/Field";

export default function CategoryManager() {
  const [categories, setCategories] = useState(() => getAllCategories());
  const [editingName, setEditingName] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const customCategoryCount = categories.filter(
    (c) => !isDefaultCategoryName(c.name)
  ).length;

  function startRename(name: string) {
    setEditingName(name);
    setRenameValue(name);
    setRenameError(null);
    setDeleteError(null);
  }

  function cancelRename() {
    setEditingName(null);
    setRenameError(null);
  }

  function handleRenameSubmit(e: FormEvent, oldName: string) {
    e.preventDefault();
    const result = renameCategory(oldName, renameValue);
    if (!result.ok) {
      if (result.reason === "duplicate") {
        setRenameError("This category already exists.");
      } else if (result.reason === "storage") {
        setRenameError(result.error);
      } else if (result.reason === "invalid") {
        setRenameError("Enter a category name.");
      } else {
        // "default" or "not-found" shouldn't normally happen — rename is only offered for
        // a custom category that was present in the list a moment ago — but could arise
        // from a concurrent change elsewhere (e.g. another tab deleting it mid-edit).
        setRenameError("This category could not be renamed. It may have been changed elsewhere.");
      }
      return;
    }
    setCategories(getAllCategories());
    setEditingName(null);
    setRenameError(null);
    setDeleteError(null);
  }

  function handleDelete(name: string) {
    const result = deleteCategory(name);
    if (!result.ok) {
      setDeleteError(
        result.reason === "storage" ? result.error : "Could not delete this category."
      );
      return;
    }
    setDeleteError(null);
    setRenameError(null);
    setCategories(getAllCategories());
  }

  return (
    <div className="page">
      <h1 className="page-title">Categories</h1>
      {deleteError && (
        <p role="alert" className="notice notice-danger">
          {deleteError}
        </p>
      )}
      <ul className="list-card">
        {categories.map((category) => {
          const isDefault = isDefaultCategoryName(category.name);
          const isEditing = editingName === category.name;

          if (isEditing) {
            return (
              <li key={category.name} className="p-4">
                <form
                  onSubmit={(e) => handleRenameSubmit(e, category.name)}
                  className="flex flex-col gap-3"
                >
                  <Field id={`rename-${category.name}`} label="Category name" error={renameError}>
                    {(control) => (
                      <input
                        {...control}
                        type="text"
                        autoComplete="off"
                        autoFocus
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                      />
                    )}
                  </Field>
                  <div className="flex gap-2">
                    <button type="submit" className="btn-primary">
                      Save
                    </button>
                    <button type="button" onClick={cancelRename} className="btn-text">
                      Cancel
                    </button>
                  </div>
                </form>
              </li>
            );
          }

          return (
            <li key={category.name} className="row py-1">
              <span className="min-w-0 break-words">{category.name}</span>
              {!isDefault && (
                <div className="-mr-2 flex shrink-0">
                  <button
                    type="button"
                    onClick={() => startRename(category.name)}
                    className="btn-text"
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(category.name)}
                    className="btn-text danger"
                  >
                    Delete
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {customCategoryCount === 0 && (
        <p className="empty-state">
          No custom categories yet. Add one from the record-expense page.
        </p>
      )}
    </div>
  );
}
