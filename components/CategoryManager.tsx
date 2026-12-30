"use client";

import { useState, type FormEvent } from "react";
import { isDefaultCategoryName } from "@/lib/tripCategories";
import type { Category, SaveOutcome } from "@/lib/types";
import { useSubmitOnce } from "@/hooks/useSubmitOnce";
import AddCategoryModal from "@/components/AddCategoryModal";
import ConfirmDialog from "@/components/ConfirmDialog";
import Field from "@/components/Field";

type CategoryManagerProps = {
  categories: Category[];
  rename: (from: string, to: string) => SaveOutcome | Promise<SaveOutcome>;
  remove: (name: string) => SaveOutcome | Promise<SaveOutcome>;
  // Given when the screen adds categories itself: adds the "Add category" button.
  add?: (name: string) => SaveOutcome | Promise<SaveOutcome>;
  // Given when a delete is for everyone on a trip: asks before it.
  confirmDelete?: boolean;
  // What the screen has to say above the list.
  notice?: string | null;
};

export default function CategoryManager({
  categories,
  rename,
  remove,
  add,
  confirmDelete,
  notice,
}: CategoryManagerProps) {
  const [editingName, setEditingName] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);
  const [deletingName, setDeletingName] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const { pending, run } = useSubmitOnce();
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
    run(async (): Promise<"again"> => {
      setRenameError(null);
      const outcome = await rename(oldName, renameValue);
      if (!outcome.saved && outcome.message !== null) {
        setRenameError(outcome.message);
        return "again";
      }
      setEditingName(null);
      if (outcome.saved) setDeleteError(null);
      return "again";
    });
  }

  function handleDelete(name: string) {
    run(async (): Promise<"again"> => {
      setDeleteError(null);
      const outcome = await remove(name);
      if (!outcome.saved && outcome.message !== null) {
        setDeleteError(outcome.message);
        return "again";
      }
      setDeletingName(null);
      if (outcome.saved) setRenameError(null);
      return "again";
    });
  }

  function askDelete(name: string) {
    setDeleteError(null);
    setDeletingName(name);
  }

  function cancelDelete() {
    setDeletingName(null);
    setDeleteError(null);
  }

  return (
    <div className="page">
      <h1 className="page-title">Categories</h1>
      {notice && (
        <p role="alert" className="notice notice-danger">
          {notice}
        </p>
      )}
      {!confirmDelete && deleteError && (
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
                    <button type="submit" className="btn-primary" disabled={pending}>
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={cancelRename}
                      disabled={pending}
                      className="btn-text"
                    >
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
                    disabled={pending}
                    className="btn-text"
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      confirmDelete
                        ? askDelete(category.name)
                        : handleDelete(category.name)
                    }
                    disabled={pending}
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
      {add && (
        <button
          type="button"
          onClick={() => setAdding(true)}
          disabled={pending}
          className="btn-secondary"
        >
          Add category
        </button>
      )}
      {add && adding && (
        <AddCategoryModal
          add={add}
          onAdded={() => {
            setRenameError(null);
            setDeleteError(null);
            setAdding(false);
          }}
          onCancel={() => setAdding(false)}
        />
      )}
      {deletingName !== null && (
        <ConfirmDialog
          title="Delete this category?"
          confirmLabel="Delete for everyone"
          tone="danger"
          pending={pending}
          error={deleteError}
          onConfirm={() => handleDelete(deletingName)}
          onCancel={cancelDelete}
        >
          <p>
            &quot;{deletingName}&quot; is deleted for everyone on this trip. Past
            expenses still show it.
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}
