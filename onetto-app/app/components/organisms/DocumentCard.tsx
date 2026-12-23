"use client";

import FeeIndicator from "../late-payment/FeeIndicator";
import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { Document } from "@/app/types";
import { formatCurrency, formatDate } from "@/shared/utils";
import InvoicePaymentDetails, { PaymentGauge } from "./InvoicePaymentDetails";
import { getInvoicePaymentSummary } from "./invoice-payment-summary";
import { formatRemainingEstimateInvoices, getRemainingEstimateInvoices } from "./remaining-estimate-invoices";
import { getUnpaidPaymentDaysOverdue } from "./invoice-overdue";

type StatusPresentation = { label: string; dotClassName: string };

type DocumentCardProps = {
  document: Document;
  isInvoice: boolean;
  checked: boolean;
  expanded: boolean;
  currentDate: string;
  status: StatusPresentation;
  issueLabel: string;
  contractLabel: string | null;
  paymentNote: string | null;
  actions: ReactNode;
  onCheck: () => void;
  onToggleDetails: () => void;
};

function getStatusTone(document: Document, isInvoice: boolean) {
  const status = isInvoice ? document.invoiceStatus : document.estimateStatus;
  if (["PAID", "PAID_MANUALLY", "ACCEPTED"].includes(status)) return "bg-ui-success-soft text-ui-success";
  if (["OVERDUE", "REJECTED"].includes(status)) return "bg-ui-danger-soft text-ui-danger";
  if (status === "PENDING") return "bg-ui-warning-soft text-ui-warning";
  return "bg-ui-primary-soft text-ui-primary";
}

function DocumentCardHeading({ document, issueLabel }: Pick<DocumentCardProps, "document" | "issueLabel">) {
  return (
    <div className="min-w-0 flex-1">
      <Link href={`/documents/${document.id}`} className="block break-words font-title text-sm font-semibold leading-tight tracking-tight text-ui-text underline decoration-ui-border underline-offset-4 hover:text-ui-primary focus-visible:outline-2 focus-visible:outline-ui-primary">
        {document.documentNumber ?? "Brouillon"}
      </Link>
      <p className="mt-1 truncate text-sm font-medium text-ui-text">{document.clientName}</p>
      <p className="text-xs text-ui-secondary">{document.clientType === "BUSINESS" ? "Entreprise" : "Particulier"} · {issueLabel}</p>
    </div>
  );
}

function DocumentCardAmount({ document, isInvoice, status, actions }: Pick<DocumentCardProps, "document" | "isInvoice" | "status" | "actions">) {
  return (
    <div className="flex shrink-0 flex-col items-end gap-1.5">
      <div className="flex items-start gap-1">
        <p className="whitespace-nowrap font-title text-base font-semibold text-ui-text sm:text-lg">{formatCurrency(document.totalPrice)}</p>
        {actions}
      </div>
      <span className={`inline-flex max-w-36 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold leading-tight ${getStatusTone(document, isInvoice)}`}>
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${status.dotClassName}`} aria-hidden="true" />
        {status.label}
      </span>
    </div>
  );
}

function DocumentCardMeta({ document, isInvoice, currentDate, contractLabel, paymentNote }: Pick<DocumentCardProps, "document" | "isInvoice" | "currentDate" | "contractLabel" | "paymentNote">) {
  const nextInstalment = isInvoice ? getInvoicePaymentSummary(document).nextInstalment : null;
  const remainingEstimateInvoices = isInvoice ? null : getRemainingEstimateInvoices(document);
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ui-secondary">
      <span>{isInvoice ? "Échéance le" : "Valable jusqu’au"} {formatDate(document.paymentDueAt)}</span>
      {document.invoicePaymentMode?.paymentMode === "INSTALMENTS" && (
        <span className="text-ui-primary">· {document.invoicePaymentMode.numberOfInstalments ? `Paiement en ${document.invoicePaymentMode.numberOfInstalments} fois` : "Paiement en plusieurs fois"}</span>
      )}
      {nextInstalment && (
        <span>
          · Prochaine : {formatDate(nextInstalment.dueDate)} ({nextInstalment.instalmentNumber}/{document.invoiceInstalmentPlan?.invoicePaymentInstalments.length})
          {getUnpaidPaymentDaysOverdue(nextInstalment.dueDate, currentDate, document.invoiceStatus === "DRAFT" ? "DRAFT" : nextInstalment.instalmentStatus) > 0 && <span className="ml-1 font-medium text-ui-danger">Échue</span>}
        </span>
      )}
      {contractLabel && <span className="font-medium text-ui-primary">· {contractLabel}</span>}
      {remainingEstimateInvoices !== null && (
        <span className="text-sm text-ui-secondary">
          · {formatRemainingEstimateInvoices(remainingEstimateInvoices)}
        </span>
      )}
      <FeeIndicator document={document} />
      {paymentNote && <span className="font-medium text-ui-danger">· {paymentNote}</span>}
    </div>
  );
}

function DocumentCardProgress({ document, expanded, onToggleDetails }: Pick<DocumentCardProps, "document" | "expanded" | "onToggleDetails">) {
  return (
    <div className="mt-3 flex flex-wrap items-end gap-3">
      <div className="min-w-32 flex-1"><PaymentGauge document={document} className="w-full" /></div>
      <button type="button" onClick={onToggleDetails} aria-label={`Voir le suivi du paiement de ${document.documentNumber ?? "ce brouillon"}`} aria-expanded={expanded} aria-controls={`document-payment-${document.id}`} className="inline-flex min-h-8 items-center gap-1 rounded-ui-control px-2 text-xs font-semibold text-ui-primary hover:bg-ui-primary-soft focus-visible:outline-2 focus-visible:outline-ui-primary">
        Suivi <ChevronRight className={`h-4 w-4 transition-transform ${expanded ? "rotate-90" : ""}`} aria-hidden="true" />
      </button>
    </div>
  );
}

export default function DocumentCard(props: DocumentCardProps) {
  const { document, isInvoice, checked, expanded, status, actions, onCheck, onToggleDetails } = props;
  return (
    <li className="min-w-0 rounded-ui-card border border-ui-border bg-ui-surface p-3.5 shadow-ui-card sm:p-4">
      <div className="flex min-w-0 items-start gap-2.5">
        <input type="checkbox" aria-label={`Sélectionner ${document.documentNumber ?? "ce document"}`} checked={checked} onChange={onCheck} className="mt-1 h-4 w-4 shrink-0 rounded border-ui-border accent-ui-primary" />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-start justify-between gap-2">
            <DocumentCardHeading document={document} issueLabel={props.issueLabel} />
            <DocumentCardAmount document={document} isInvoice={isInvoice} status={status} actions={actions} />
          </div>
          <DocumentCardMeta {...props} />
          {isInvoice && <DocumentCardProgress document={document} expanded={expanded} onToggleDetails={onToggleDetails} />}
          {isInvoice && expanded && (
            <div id={`document-payment-${document.id}`} className="mt-4">
              <InvoicePaymentDetails document={document} statusLabel={status.label} statusDotClassName={status.dotClassName} layout="embedded" onClose={onToggleDetails} />
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
