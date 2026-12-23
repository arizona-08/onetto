"use client";

import FeeIndicator from "../late-payment/FeeIndicator";
import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import type { Document } from "@/app/types";
import { formatCurrency, formatDate } from "@/shared/utils";
import InvoicePaymentDetails, { PaymentGauge } from "./InvoicePaymentDetails";
import { getInvoicePaymentSummary } from "./invoice-payment-summary";
import { formatRemainingEstimateInvoices, getRemainingEstimateInvoices } from "./remaining-estimate-invoices";
import { getUnpaidPaymentDaysOverdue } from "./invoice-overdue";

type StatusPresentation = { label: string; dotClassName: string };

type DocumentTableViewProps = {
  documents: Document[];
  isInvoice: boolean;
  currentDate: string;
  selectedInvoiceId: string | null;
  allChecked: boolean;
  isChecked: (id: string) => boolean;
  onCheck: (id: string) => void;
  onCheckAll: () => void;
  onToggleDetails: (id: string) => void;
  issueLabel: (document: Document) => string;
  contractLabel: (document: Document) => string | null;
  paymentNote: (document: Document) => string | null;
  status: (document: Document) => StatusPresentation;
  actions: (document: Document) => ReactNode;
};

function DocumentTableRow({ document, props }: { document: Document; props: DocumentTableViewProps }) {
  const { isInvoice, currentDate, selectedInvoiceId } = props;
  const expanded = isInvoice && selectedInvoiceId === document.id;
  const payment = isInvoice ? getInvoicePaymentSummary(document) : null;
  const nextDueDate = payment?.nextInstalment?.dueDate
    ?? (isInvoice && !["PAID", "PAID_MANUALLY", "DRAFT"].includes(document.invoiceStatus) ? document.paymentDueAt : null);
  const presentation = props.status(document);
  const remainingEstimateInvoices = isInvoice ? null : getRemainingEstimateInvoices(document);

  return (
    <>
      <tr
        className={`border-t border-ui-border text-sm transition-colors ${isInvoice ? "cursor-pointer hover:bg-ui-subtle/50" : "hover:bg-ui-subtle/50"} ${expanded ? "bg-ui-primary-soft/40" : ""}`}
        onClick={isInvoice ? (event) => {
          if (!(event.target as HTMLElement).closest("a, button, input, select, textarea")) props.onToggleDetails(document.id);
        } : undefined}
      >
        <td className="px-4 py-4">
          <input type="checkbox" aria-label={`Sélectionner ${document.documentNumber ?? "ce document"}`} checked={props.isChecked(document.id)} onChange={() => props.onCheck(document.id)} className="h-4 w-4 rounded border-ui-border accent-ui-primary" />
        </td>
        <td className="px-4 py-4">
          <Link href={`/documents/${document.id}`} className="font-semibold text-ui-text underline decoration-ui-border underline-offset-4 hover:text-ui-primary focus-visible:outline-2 focus-visible:outline-ui-primary">
            {document.documentNumber ?? "Brouillon"}
          </Link>
          <p className="mt-0.5 text-xs text-ui-secondary">{props.issueLabel(document)}</p>
          {props.contractLabel(document) && <p className="text-xs font-medium text-ui-primary">{props.contractLabel(document)}</p>}
        </td>
        <td className="px-4 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ui-primary-soft text-xs font-semibold text-ui-primary" aria-hidden="true">
              {document.clientName.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}
            </span>
            <div className="min-w-0">
              <p className="font-medium text-ui-text">{document.clientName}</p>
              <p className="text-xs text-ui-secondary">{document.clientType === "BUSINESS" ? "Entreprise" : "Particulier"}</p>
            </div>
          </div>
        </td>
        <td className="px-4 py-4">
          <p className="whitespace-nowrap font-medium text-ui-text">{formatDate(document.paymentDueAt)}</p>
          <FeeIndicator document={document} />
          {props.paymentNote(document) && <p className="text-xs text-ui-danger">{props.paymentNote(document)}</p>}
        </td>
        <td className="whitespace-nowrap px-4 py-4 font-semibold text-ui-text">{formatCurrency(document.totalPrice)}</td>
        {isInvoice && <td className="px-4 py-4"><PaymentGauge document={document} /></td>}
        {isInvoice && (
          <td className="px-4 py-4">
            {nextDueDate ? (
              <>
                <p className="whitespace-nowrap font-medium text-ui-text">{formatDate(nextDueDate)}</p>
                {payment?.nextInstalment && <p className="text-xs text-ui-secondary">Échéance {payment.nextInstalment.instalmentNumber}/{payment.instalments?.length}</p>}
                {getUnpaidPaymentDaysOverdue(nextDueDate, currentDate, document.invoiceStatus === "DRAFT" ? "DRAFT" : payment?.nextInstalment?.instalmentStatus ?? document.invoiceStatus) > 0 && <p className="text-xs text-ui-danger">Échue</p>}
              </>
            ) : <span aria-label="Aucune échéance à venir">—</span>}
          </td>
        )}
        {!isInvoice && (
          <td className="whitespace-nowrap px-4 py-4 text-sm text-ui-secondary">
            {remainingEstimateInvoices === null ? "—" : (
              <span className="font-semibold">{formatRemainingEstimateInvoices(remainingEstimateInvoices)}</span>
            )}
          </td>
        )}
        <td className="px-4 py-4">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-ui-secondary">
            <span className={`h-2 w-2 rounded-full ${presentation.dotClassName}`} aria-hidden="true" />{presentation.label}
          </span>
        </td>
        <td className="px-4 py-4">
          <div className="flex items-center justify-end gap-1">
            {isInvoice && (
              <button type="button" onClick={() => props.onToggleDetails(document.id)} aria-label={`Voir le suivi du paiement de ${document.documentNumber ?? "ce brouillon"}`} aria-expanded={expanded} aria-controls={`table-payment-${document.id}`} className="inline-flex min-h-9 items-center gap-1 rounded-ui-control px-2 text-xs font-semibold text-ui-primary hover:bg-ui-primary-soft focus-visible:outline-2 focus-visible:outline-ui-primary">
                Suivi <ChevronDown className={`h-4 w-4 transition-transform ${expanded ? "rotate-180" : ""}`} aria-hidden="true" />
              </button>
            )}
            {props.actions(document)}
          </div>
        </td>
      </tr>
      {expanded && (
        <tr className="bg-ui-primary-soft/20">
          <td colSpan={9} className="px-4 pb-4 pt-1">
            <div id={`table-payment-${document.id}`}>
              <InvoicePaymentDetails document={document} statusLabel={presentation.label} statusDotClassName={presentation.dotClassName} layout="embedded" onClose={() => props.onToggleDetails(document.id)} />
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

export default function DocumentTableView(props: DocumentTableViewProps) {
  return (
    <div className="mt-3 hidden overflow-x-auto rounded-ui-card border border-ui-border bg-ui-surface shadow-ui-card min-[1450px]:block">
      <table className={`${props.isInvoice ? "min-w-[1100px]" : "min-w-[920px]"} w-full border-collapse text-left`}>
        <thead className="bg-ui-subtle text-xs uppercase tracking-wide text-ui-secondary">
          <tr>
            <th className="w-12 px-4 py-4"><input type="checkbox" aria-label="Sélectionner tous les documents de cette page" checked={props.allChecked} onChange={props.onCheckAll} className="h-4 w-4 rounded border-ui-border accent-ui-primary" /></th>
            <th className="px-4 py-4 font-semibold">{props.isInvoice ? "Facture" : "Devis"}</th>
            <th className="px-4 py-4 font-semibold">Client</th>
            <th className="px-4 py-4 font-semibold">{props.isInvoice ? "Date d’échéance" : "Valable jusqu’au"}</th>
            <th className="px-4 py-4 font-semibold">Montant</th>
            {props.isInvoice && <th className="px-4 py-4 font-semibold">Paiement</th>}
            {props.isInvoice && <th className="px-4 py-4 font-semibold">Prochaine échéance</th>}
            {!props.isInvoice && <th className="whitespace-nowrap px-4 py-4 font-semibold">Factures restantes</th>}
            <th className="px-4 py-4 font-semibold">Statut</th>
            <th className="px-4 py-4 text-right font-semibold">Action</th>
          </tr>
        </thead>
        <tbody>{props.documents.map((document) => <DocumentTableRow key={document.id} document={document} props={props} />)}</tbody>
      </table>
    </div>
  );
}
