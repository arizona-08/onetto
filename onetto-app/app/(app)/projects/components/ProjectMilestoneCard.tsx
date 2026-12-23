"use client";

import Fees from "@/app/components/late-payment/Fees";
import { useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import type { ProjectStage } from "@/lib/projects/projects";
import { formatCurrency, formatDate } from "@/shared/utils";

const paymentLabels: Record<string, string> = {
  RESERVED: "Prélèvement réservé",
  CREATING: "Prélèvement en préparation",
  UNCERTAIN: "Prélèvement à vérifier",
  PENDING: "Prélèvement demandé",
  IN_PROGRESS: "Prélèvement en cours",
  SUCCESS: "Paiement confirmé",
  FAILED: "Prélèvement échoué",
  CANCELLED: "Prélèvement annulé",
};

export default function ProjectMilestoneCard({ stage, busy, onComplete, onReopen, onExecute, onRetry, onReconcile }: {
  stage: ProjectStage;
  busy: boolean;
  onComplete: () => void;
  onReopen: () => void;
  onExecute: () => void;
  onRetry: () => void;
  onReconcile: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <article className="rounded-ui-card border border-ui-border bg-ui-surface p-4 shadow-ui-card sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${stage.completedAt ? "bg-green-50 text-green-700" : "bg-ui-primary-soft text-ui-primary"}`}>{stage.sequence}</span>
          <div className="min-w-0">
            <h3 className="font-title text-base font-semibold text-ui-text">{stage.title} · {stage.percentage} %</h3>
            <p className="mt-1 text-sm text-ui-secondary">{stage.triggerCondition}</p>
          </div>
        </div>
        <p className="font-title text-base font-semibold text-ui-text">{formatCurrency(stage.amountInCents / 100)}</p>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-ui-border pt-4 text-sm">
        <div className="space-y-1 text-ui-secondary">
          <p>Travaux : <span className="font-medium text-ui-text">{stage.completedAt ? `terminés le ${formatDate(stage.completedAt)}` : "à réaliser"}</span></p>
          <p>Facture : <span className="font-medium text-ui-text">{stage.invoice ? stage.invoice.documentNumber ?? "En préparation" : "à émettre"}</span></p>
          <p>Paiement : <span className="font-medium text-ui-text">{stage.payment ? paymentLabels[stage.payment.status] ?? "À vérifier" : "non demandé"}</span></p>
        </div>
        <button type="button" onClick={() => setExpanded(!expanded)} aria-expanded={expanded} className="inline-flex min-h-10 items-center gap-1 font-semibold text-ui-primary">{expanded ? "Masquer" : "Détails et actions"}<ChevronDown className={`h-4 w-4 transition-transform ${expanded ? "rotate-180" : ""}`} aria-hidden="true" /></button>
      </div>
      {expanded && <div className="mt-4 space-y-4 border-t border-ui-border pt-4 text-sm">
        <p className="text-ui-secondary">Condition contractuelle : {stage.triggerCondition}</p>
        {stage.invoice?.lateTerms && <Fees id={stage.invoice.id} />}
        {stage.invoice && <p>Facture : <Link className="font-semibold text-ui-primary hover:underline" href={`/documents/${stage.invoice.id}`}>{stage.invoice.documentNumber ?? "Voir la facture"}</Link>{stage.invoice.sentAt ? ` · émise le ${formatDate(stage.invoice.sentAt)}` : " · non émise"}</p>}
        {stage.payment && <div className="space-y-1 text-ui-secondary">
          <p>Prélèvement : {paymentLabels[stage.payment.status] ?? "À vérifier"}</p>
          {stage.payment.chargeDate && <p>Date prévue : {formatDate(stage.payment.chargeDate)}</p>}
          {stage.payment.failureReason && <p className="text-red-700">Motif : {stage.payment.failureReason}</p>}
          {stage.payment.lastReconciledAt && <p>Dernière vérification : {formatDate(stage.payment.lastReconciledAt)}</p>}
          {stage.payment.manualRetryRequestedAt && <p>Relance demandée le {formatDate(stage.payment.manualRetryRequestedAt)}</p>}
        </div>}
        {stage.earlierUnpaidInCents ? <p className="rounded-lg bg-amber-50 p-3 text-amber-900">Acompte précédent non encaissé : {formatCurrency(stage.earlierUnpaidInCents / 100)}</p> : null}
        <div className="flex flex-wrap gap-2">
          {stage.canComplete && <button type="button" disabled={busy} onClick={onComplete} className="min-h-10 rounded-ui-control border border-ui-border px-4 font-semibold text-ui-text disabled:opacity-50">Marquer comme terminée</button>}
          {stage.canReopen && (
            <button type="button" disabled={busy} onClick={onReopen} className="min-h-10 rounded-ui-control border border-ui-border px-4 font-semibold text-ui-text hover:bg-ui-subtle disabled:opacity-50">
              Rouvrir l’étape
            </button>
          )}
          {stage.canIssueAndCharge && <button type="button" disabled={busy} onClick={onExecute} className="min-h-10 rounded-ui-control bg-ui-primary px-4 font-semibold text-white disabled:opacity-50">{stage.invoice ? "Reprendre le prélèvement" : "Facturer et déclencher le paiement"}</button>}
          {stage.canRetry && <button type="button" disabled={busy} onClick={onRetry} className="min-h-10 rounded-ui-control border border-ui-border px-4 font-semibold text-ui-primary disabled:opacity-50">Réessayer le prélèvement</button>}
          {stage.canReconcile && <button type="button" disabled={busy} onClick={onReconcile} className="min-h-10 rounded-ui-control border border-ui-border px-4 font-semibold text-ui-primary disabled:opacity-50">Actualiser le statut</button>}
        </div>
      </div>}
    </article>
  );
}
