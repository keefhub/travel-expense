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

// Runs one send at a time, as `useSubmitOnce` does.
type Run = ReturnType<typeof useSubmitOnce>["run"];

// The row being renamed and why its rename failed.
function useRenaming(rename: CategoryManagerProps["rename"], run: Run) {
  const [editingName, setEditingName] = useState<string | null>(null);
  const [renameError, setRenameError] = useState<string | null>(null);

  function startRename(name: string) {
    setEditingName(name);
    setRenameError(null);
  }

  function cancelRename() {
    setEditingName(null);
    setRenameError(null);
  }

  function submitRename(from: string, to: string, onSaved: () => void) {
    run(async (): Promise<"again"> => {
      setRenameError(null);
      const outcome = await rename(from, to);
      if (!outcome.saved && outcome.message !== null) {
        setRenameError(outcome.message);
        return "again";
      }
      setEditingName(null);
      if (outcome.saved) onSaved();
      return "again";
    });
  }

  return {
    editingName,
    renameError,
    startRename,
    cancelRename,
    submitRename,
    clearRenameError: () => setRenameError(null),
  };
}

// The delete being asked about and why it failed.
function useDeleting(remove: CategoryManagerProps["remove"], run: Run) {
  const [deletingName, setDeletingName] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  function sendDelete(name: string, onSaved: () => void) {
    run(async (): Promise<"again"> => {
      setDeleteError(null);
      const outcome = await remove(name);
      if (!outcome.saved && outcome.message !== null) {
        setDeleteError(outcome.message);
        return "again";
      }
      setDeletingName(null);
      if (outcome.saved) onSaved();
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

  return {
    deletingName,
    deleteError,
    sendDelete,
    askDelete,
    cancelDelete,
    clearDeleteError: () => setDeleteError(null),
  };
}

// Renaming and deleting together: one send at a time, and each clears the
// other's old error.
function useCategoryEditing({
  rename,
  remove,
}: Pick<CategoryManagerProps, "rename" | "remove">) {
  const { pending, run } = useSubmitOnce();
  const renaming = useRenaming(rename, run);
  const deleting = useDeleting(remove, run);

  return {
    ...renaming,
    ...deleting,
    pending,
    startRename(name: string) {
      renaming.startRename(name);
      deleting.clearDeleteError();
    },
    submitRename: (from: string, to: string) =>
      renaming.submitRename(from, to, deleting.clearDeleteError),
    sendDelete: (name: string) =>
      deleting.sendDelete(name, renaming.clearRenameError),
    clearErrors() {
      renaming.clearRenameError();
      deleting.clearDeleteError();
    },
  };
}

// A category's name, edited in place of its row.
function RenameRow({
  name,
  error,
  pending,
  onSave,
  onCancel,
}: {
  name: string;
  error: string | null;
  pending: boolean;
  onSave: (value: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(name);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    onSave(value);
  }

  return (
    <li className="p-4">
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <Field id={`rename-${name}`} label="Category name" error={error}>
          {(control) => (
            <input
              {...control}
              type="text"
              autoComplete="off"
              autoFocus
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          )}
        </Field>
        <div className="flex gap-2">
          <button type="submit" className="btn-primary" disabled={pending}>
            Save
          </button>
          <button
            type="button"
            onClick={onCancel}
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

// One category, with "Rename" and "Delete" unless it is a default.
function CategoryRow({
  name,
  pending,
  onRename,
  onDelete,
}: {
  name: string;
  pending: boolean;
  onRename: () => void;
  onDelete: () => void;
}) {
  return (
    <li className="row py-1">
      <span className="min-w-0 break-words">{name}</span>
      {!isDefaultCategoryName(name) && (
        <div className="-mr-2 flex shrink-0">
          <button
            type="button"
            onClick={onRename}
            disabled={pending}
            className="btn-text"
          >
            Rename
          </button>
          <button
            type="button"
            onClick={onDelete}
            disabled={pending}
            className="btn-text danger"
          >
            Delete
          </button>
        </div>
      )}
    </li>
  );
}

// The "Add category" button and the window it opens.
function AddCategory({
  add,
  pending,
  onAdded,
}: {
  add: NonNullable<CategoryManagerProps["add"]>;
  pending: boolean;
  onAdded: () => void;
}) {
  const [adding, setAdding] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setAdding(true)}
        disabled={pending}
        className="btn-secondary"
      >
        Add category
      </button>
      {adding && (
        <AddCategoryModal
          add={add}
          onAdded={() => {
            onAdded();
            setAdding(false);
          }}
          onCancel={() => setAdding(false)}
        />
      )}
    </>
  );
}

// Each category as its row, or as its rename form.
function CategoryList({
  categories,
  editing,
  confirmDelete,
}: {
  categories: Category[];
  editing: ReturnType<typeof useCategoryEditing>;
  confirmDelete?: boolean;
}) {
  const { pending } = editing;

  return (
    <ul className="list-card">
      {categories.map(({ name }) =>
        editing.editingName === name ? (
          <RenameRow
            key={name}
            name={name}
            error={editing.renameError}
            pending={pending}
            onSave={(value) => editing.submitRename(name, value)}
            onCancel={editing.cancelRename}
          />
        ) : (
          <CategoryRow
            key={name}
            name={name}
            pending={pending}
            onRename={() => editing.startRename(name)}
            onDelete={() =>
              confirmDelete ? editing.askDelete(name) : editing.sendDelete(name)
            }
          />
        )
      )}
    </ul>
  );
}

// Asks before a delete that is for everyone on the trip.
function DeleteCategoryDialog({
  name,
  pending,
  error,
  onConfirm,
  onCancel,
}: {
  name: string;
  pending: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <ConfirmDialog
      title="Delete this category?"
      confirmLabel="Delete for everyone"
      tone="danger"
      pending={pending}
      error={error}
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      <p>
        &quot;{name}&quot; is deleted for everyone on this trip. Past expenses
        still show it.
      </p>
    </ConfirmDialog>
  );
}

export default function CategoryManager({
  categories,
  rename,
  remove,
  add,
  confirmDelete,
  notice,
}: CategoryManagerProps) {
  const editing = useCategoryEditing({ rename, remove });
  const { pending, deletingName, deleteError } = editing;
  const customCategoryCount = categories.filter(
    (c) => !isDefaultCategoryName(c.name)
  ).length;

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
      <CategoryList
        categories={categories}
        editing={editing}
        confirmDelete={confirmDelete}
      />
      {customCategoryCount === 0 && (
        <p className="empty-state">
          No custom categories yet. Add one from the record-expense page.
        </p>
      )}
      {add && (
        <AddCategory
          add={add}
          pending={pending}
          onAdded={editing.clearErrors}
        />
      )}
      {deletingName !== null && (
        <DeleteCategoryDialog
          name={deletingName}
          pending={pending}
          error={deleteError}
          onConfirm={() => editing.sendDelete(deletingName)}
          onCancel={editing.cancelDelete}
        />
      )}
    </div>
  );
}
