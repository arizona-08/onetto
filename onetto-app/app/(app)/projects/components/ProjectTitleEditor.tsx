"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";

type ProjectTitleEditorProps = {
  title: string;
  canManage: boolean;
  busy: boolean;
  onSave: (title: string) => Promise<boolean>;
};

export default function ProjectTitleEditor({ title, canManage, busy, onSave }: ProjectTitleEditorProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title);
  const trimmedDraft = draft.trim();

  function cancel() {
    setDraft(title);
    setEditing(false);
  }

  if (!editing) {
    return (
      <div className="flex min-w-0 items-center gap-2">
        <h1 className="min-w-0 break-words font-title text-2xl font-semibold text-ui-text sm:text-3xl">{title}</h1>
        {canManage && (
          <button type="button" onClick={() => { setDraft(title); setEditing(true); }} disabled={busy} aria-label="Modifier le nom du projet" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-ui-control text-ui-secondary hover:bg-ui-primary-soft hover:text-ui-primary focus-visible:outline-2 focus-visible:outline-ui-primary disabled:opacity-50">
            <Pencil className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
    );
  }

  return (
    <form onSubmit={async (event) => { event.preventDefault(); if (await onSave(trimmedDraft)) setEditing(false); }} onKeyDown={(event) => { if (event.key === "Escape") cancel(); }} className="flex min-w-0 flex-wrap items-center gap-2">
      <label htmlFor="project-title" className="sr-only">Nom du projet</label>
      <input id="project-title" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={120} autoFocus className="min-h-10 min-w-0 flex-1 rounded-ui-control border border-ui-border bg-ui-surface px-3 text-base text-ui-text focus:border-ui-primary focus:outline-none" />
      <button type="submit" disabled={busy || !trimmedDraft || trimmedDraft === title} className="min-h-10 rounded-ui-control bg-ui-primary px-3 text-sm font-semibold text-white hover:bg-ui-primary-hover disabled:opacity-50">Enregistrer</button>
      <button type="button" onClick={cancel} disabled={busy} className="min-h-10 rounded-ui-control border border-ui-border bg-ui-surface px-3 text-sm font-medium text-ui-text hover:bg-ui-subtle disabled:opacity-50">Annuler</button>
    </form>
  );
}
