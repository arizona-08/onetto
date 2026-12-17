"use client";

import { Ellipsis, Eye, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { FormEvent, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { apiClient } from "@/lib/api";
import { useToast } from "@/app/components/context/ToastContext";
import AdminDangerConfirmDialog from "./AdminDangerConfirmDialog";

type EditField = {
  name: string;
  label: string;
  value: string | number;
  type?: "text" | "email" | "number";
  required?: boolean;
  options?: Array<{ value: string; label: string }>;
};

type Action = {
  title: string;
  description: string;
  endpoint: string;
  method: "PATCH" | "DELETE";
  confirmationWord: string;
  successMessage: string;
  body?: Record<string, string>;
};

type Edit = {
  title: string;
  description?: string;
  endpoint: string;
  fields: EditField[];
  successMessage: string;
};

function getErrorMessage(error: { message: string | string[] }) {
  return Array.isArray(error.message) ? error.message.join(" ") : error.message;
}

function EditDialog({
  edit,
  isSubmitting,
  error,
  onSubmit,
  onClose,
}: {
  edit: Edit;
  isSubmitting: boolean;
  error: string | null;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!isSubmitting) onClose();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-zinc-200 bg-white p-4 text-zinc-900 shadow-xl backdrop:bg-zinc-950/40 sm:p-6"
    >
      <h3 id={titleId} className="font-title text-lg font-semibold">
        {edit.title}
      </h3>
      {edit.description && (
        <p className="mt-2 text-sm leading-6 text-zinc-600">
          {edit.description}
        </p>
      )}
      <form onSubmit={onSubmit} className="mt-5 space-y-4">
        {edit.fields.map((field) => (
          <label
            key={field.name}
            className="block text-sm font-medium text-zinc-800"
          >
            {field.label}
            {field.options ? (
              <select
                name={field.name}
                defaultValue={field.value}
                className="mt-2 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2.5 outline-none focus:border-primary"
              >
                {field.options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                name={field.name}
                type={field.type ?? "text"}
                defaultValue={field.value}
                required={field.required}
                min={field.type === "number" ? 0 : undefined}
                step={field.type === "number" ? "any" : undefined}
                className="mt-2 w-full rounded-lg border border-zinc-300 px-3 py-2.5 outline-none focus:border-primary"
              />
            )}
          </label>
        ))}
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="w-full rounded-lg border border-zinc-300 px-4 py-2 text-sm font-semibold text-zinc-700 disabled:opacity-50 sm:w-auto"
          >
            Annuler
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 sm:w-auto"
          >
            {isSubmitting ? "Enregistrement…" : "Enregistrer"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export default function AdminRowActions({
  edit,
  danger,
  restore,
  presentation = "inline",
  viewHref,
  viewLabel = "Voir le détail",
  dangerLabel = "Désactiver",
  restoreLabel = "Réactiver",
  menuLabel = "Actions",
}: {
  edit?: Edit;
  danger?: Action;
  restore?: Action;
  presentation?: "inline" | "menu";
  viewHref?: string;
  viewLabel?: string;
  dangerLabel?: string;
  restoreLabel?: string;
  menuLabel?: string;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [mode, setMode] = useState<"edit" | "danger" | "restore" | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selectedAction = mode === "restore" ? restore : danger;
  const menuRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    if (presentation !== "menu") return;

    function closeOnOutsideClick(event: MouseEvent) {
      if (!menuRef.current?.contains(event.target as Node)) {
        menuRef.current?.removeAttribute("open");
      }
    }

    document.addEventListener("mousedown", closeOnOutsideClick);
    return () => document.removeEventListener("mousedown", closeOnOutsideClick);
  }, [presentation]);

  function open(nextMode: "edit" | "danger" | "restore") {
    menuRef.current?.removeAttribute("open");
    setError(null);
    setMode(nextMode);
  }

  async function submitEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!edit) return;
    setIsSubmitting(true);
    setError(null);
    const formData = new FormData(event.currentTarget);
    const body = Object.fromEntries(
      edit.fields.map((field) => {
        const value = formData.get(field.name);
        return [
          field.name,
          field.type === "number" ? Number(value) : String(value ?? ""),
        ];
      }),
    );
    const response = await apiClient(edit.endpoint, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
    setIsSubmitting(false);
    if (!response.ok) {
      setError(getErrorMessage(response.error));
      return;
    }
    setMode(null);
    showToast(edit.successMessage, "success");
    router.refresh();
  }

  async function submitAction() {
    if (!selectedAction) return;
    setIsSubmitting(true);
    setError(null);
    const response = await apiClient(selectedAction.endpoint, {
      method: selectedAction.method,
      ...(selectedAction.body
        ? { body: JSON.stringify(selectedAction.body) }
        : {}),
    });
    setIsSubmitting(false);
    if (!response.ok) {
      setError(getErrorMessage(response.error));
      return;
    }
    setMode(null);
    showToast(selectedAction.successMessage, "success");
    router.refresh();
  }

  return (
    <div className="flex items-center justify-end gap-1">
      {presentation === "menu" && (viewHref || edit || danger || restore) && (
        <details
          ref={menuRef}
          className="relative"
          onKeyDown={(event) => {
            if (event.key === "Escape" && menuRef.current?.open) {
              menuRef.current.open = false;
              menuRef.current.querySelector("summary")?.focus();
            }
          }}
        >
          <summary
            aria-label={menuLabel}
            className="flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-ui-control border border-ui-border text-ui-secondary transition hover:bg-ui-subtle hover:text-ui-primary focus-visible:outline-2 focus-visible:outline-ui-primary [&::-webkit-details-marker]:hidden"
          >
            <Ellipsis aria-hidden="true" className="h-5 w-5" />
          </summary>
          <div className="absolute right-0 top-full z-30 mt-2 w-52 rounded-ui-card border border-ui-border bg-ui-surface p-1.5 shadow-lg">
            {viewHref && (
              <Link href={viewHref} className="flex w-full items-center gap-2 rounded-ui-control px-3 py-2 text-left text-sm text-ui-text hover:bg-ui-subtle focus-visible:outline-2 focus-visible:outline-ui-primary">
                <Eye aria-hidden="true" className="h-4 w-4" />
                {viewLabel}
              </Link>
            )}
            {edit && (
              <button type="button" onClick={() => open("edit")} className="flex w-full items-center gap-2 rounded-ui-control px-3 py-2 text-left text-sm text-ui-text hover:bg-ui-subtle focus-visible:outline-2 focus-visible:outline-ui-primary">
                <Pencil aria-hidden="true" className="h-4 w-4" />
                Modifier
              </button>
            )}
            {danger && (
              <button type="button" onClick={() => open("danger")} className="flex w-full items-center gap-2 rounded-ui-control px-3 py-2 text-left text-sm text-ui-danger hover:bg-ui-danger-soft focus-visible:outline-2 focus-visible:outline-ui-danger">
                <Trash2 aria-hidden="true" className="h-4 w-4" />
                {dangerLabel}
              </button>
            )}
            {restore && (
              <button type="button" onClick={() => open("restore")} className="flex w-full items-center gap-2 rounded-ui-control px-3 py-2 text-left text-sm text-ui-text hover:bg-ui-subtle focus-visible:outline-2 focus-visible:outline-ui-primary">
                <RotateCcw aria-hidden="true" className="h-4 w-4" />
                {restoreLabel}
              </button>
            )}
          </div>
        </details>
      )}
      {presentation === "inline" && edit && (
        <button
          type="button"
          onClick={() => open("edit")}
          aria-label={edit.title}
          title={edit.title}
          className="rounded-md p-2 text-zinc-600 hover:bg-zinc-100 hover:text-primary"
        >
          <Pencil aria-hidden="true" className="h-4 w-4" />
        </button>
      )}
      {presentation === "inline" && danger && (
        <button
          type="button"
          onClick={() => open("danger")}
          aria-label={danger.title}
          title={danger.title}
          className="rounded-md p-2 text-zinc-600 hover:bg-red-50 hover:text-red-700"
        >
          <Trash2 aria-hidden="true" className="h-4 w-4" />
        </button>
      )}
      {presentation === "inline" && restore && (
        <button
          type="button"
          onClick={() => open("restore")}
          aria-label={restore.title}
          title={restore.title}
          className="rounded-md p-2 text-zinc-600 hover:bg-zinc-100 hover:text-primary"
        >
          <RotateCcw aria-hidden="true" className="h-4 w-4" />
        </button>
      )}
      {mode === "edit" && edit && (
        <EditDialog
          edit={edit}
          isSubmitting={isSubmitting}
          error={error}
          onSubmit={submitEdit}
          onClose={() => setMode(null)}
        />
      )}
      {(mode === "danger" || mode === "restore") && selectedAction && (
        <AdminDangerConfirmDialog
          title={selectedAction.title}
          description={selectedAction.description}
          confirmationWord={selectedAction.confirmationWord}
          actionLabel={mode === "restore" ? "Réactiver" : "Confirmer"}
          tone={mode === "restore" ? "neutral" : "danger"}
          isSubmitting={isSubmitting}
          error={error}
          onConfirm={submitAction}
          onClose={() => setMode(null)}
        />
      )}
    </div>
  );
}
