"use client";

import { useState } from "react";
import type { Project, ProjectStage } from "@/lib/projects/projects";
import { formatCurrency } from "@/shared/utils";

export default function ProjectExecutionDialog({ project, stage, busy, onClose, onConfirm }: {
  project: Project;
  stage: ProjectStage;
  busy: boolean;
  onClose: () => void;
  onConfirm: (acknowledge: boolean) => void;
}) {
  const [acknowledge, setAcknowledge] = useState(false);
  const hasUnpaid = (stage.earlierUnpaidInCents ?? 0) > 0;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="project-execution-title" className="max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-ui-card border border-ui-border bg-ui-surface p-5 shadow-ui-popover sm:p-7">
        <h2 id="project-execution-title" className="font-title text-lg font-semibold text-ui-text">Facturer et déclencher le paiement</h2>
        <p className="mt-2 text-sm text-ui-secondary">La facture sera émise puis une demande de prélèvement SEPA sera créée. L’encaissement sera confirmé plus tard par la banque.</p>
        <dl className="mt-5 space-y-3 rounded-xl bg-ui-subtle p-4 text-sm">
          <div className="flex justify-between gap-3"><dt>Projet</dt><dd className="text-right font-medium">{project.title}</dd></div>
          <div className="flex justify-between gap-3"><dt>Client</dt><dd className="text-right font-medium">{project.clientName}</dd></div>
          <div className="flex justify-between gap-3"><dt>Étape</dt><dd className="text-right font-medium">{stage.title} · {stage.percentage} %</dd></div>
          <div className="flex justify-between gap-3"><dt>Condition</dt><dd className="text-right font-medium">{stage.triggerCondition}</dd></div>
          <div className="flex justify-between gap-3"><dt>Facture</dt><dd className="text-right font-medium">{stage.kind === "BALANCE" ? "Facture de solde" : "Facture d’acompte"}</dd></div>
          <div className="flex justify-between gap-3"><dt>Montant TTC</dt><dd className="text-right font-semibold">{formatCurrency(stage.amountInCents / 100)}</dd></div>
          <div className="flex justify-between gap-3"><dt>Mandat</dt><dd className="text-right font-medium">{project.mandateStatus === "ACTIVE" ? "Actif" : "À vérifier avant prélèvement"}</dd></div>
        </dl>
        {hasUnpaid && <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <input type="checkbox" checked={acknowledge} onChange={(event) => setAcknowledge(event.target.checked)} className="mt-1 accent-ui-primary" />
          <span>Un acompte précédent de {formatCurrency((stage.earlierUnpaidInCents ?? 0) / 100)} n’est pas encore encaissé. Je confirme vouloir continuer.</span>
        </label>}
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} disabled={busy} className="min-h-11 rounded-ui-control border border-ui-border px-4 text-sm font-semibold text-ui-text disabled:opacity-50">Annuler</button>
          <button type="button" onClick={() => onConfirm(acknowledge)} disabled={busy || (hasUnpaid && !acknowledge)} className="min-h-11 rounded-ui-control bg-ui-primary px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">{busy ? "Traitement en cours…" : "Confirmer la facturation et le prélèvement"}</button>
        </div>
      </div>
    </div>
  );
}
