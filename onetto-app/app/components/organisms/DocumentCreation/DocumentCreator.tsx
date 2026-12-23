"use client";
import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Client, DepositPlanInput, Document, DocumentDates, ServiceLineItem } from "@/app/types";
import {
  DocumentClientError,
  DocumentDateError,
  DocumentLineItemsError,
} from "@/shared/DocumentErrorsTypes";
import {
  verifyClient,
  verifyDates,
  verifyLineItems,
} from "@/shared/InvoiceValidation";
import {
  createDocument,
  sendDocumentToClient,
  updateDraftDocument,
} from "@/lib/documents/document";
import { getActiveCompanyPlanAccess } from "@/lib/companies/companies";
import { CheckCircle2, LoaderCircle, Send, X } from "lucide-react";
import DocumentForm from "./DocumentForm";
import DocumentPreview from "./DocumentPreview";
import { useToast } from "../../context/ToastContext";
import DocumentVersionSelector from "../../molecules/DocumentVersionSelector";
import GoCardlessReconnectModal from "../../molecules/GoCardlessReconnectModal";
import { isGoCardlessAccessTokenInactive } from "@/lib/gocardless/access-token";
import { useActiveCompany } from "../../context/ActiveCompanyContext";

function toDateInputValue(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function addCalendarWeeks(dateValue: string, weeks: number) {
  const [year, month, day] = dateValue.split("-").map(Number);
  return toDateInputValue(new Date(year, month - 1, day + weeks * 7));
}

function addCalendarMonths(dateValue: string, months: number) {
  const [year, month, day] = dateValue.split("-").map(Number);
  const targetMonth = month - 1 + months;
  const lastDay = new Date(year, targetMonth + 1, 0).getDate();
  return toDateInputValue(new Date(year, targetMonth, Math.min(day, lastDay)));
}

function buildInstalmentPreview(
  totalInCents: number,
  count: 2 | 3,
  firstDueDate: string,
) {
  if (!firstDueDate) return [];
  const base = Math.floor(totalInCents / count);
  const remainder = totalInCents % count;
  return Array.from({ length: count }, (_, index) => ({
    sequence: index + 1,
    amountInCents: base + (index < remainder ? 1 : 0),
    dueDate: addCalendarMonths(firstDueDate, index),
  }));
}

interface DocumentCreateProps {
  document?: Document;
  mode: "create" | "update";
  documentType?: "ESTIMATE" | "INVOICE";
  editorLayout?: boolean;
}

function DocumentCreator({
  document,
  mode,
  documentType = "ESTIMATE",
  editorLayout,
}: DocumentCreateProps) {
  const router = useRouter();
  const useEditorLayout = editorLayout ?? (mode === "create");
  const [client, setClient] = React.useState<Client | null>(null);
  const [lineItems, setLineItems] = React.useState<ServiceLineItem[]>([]);
  const operationNature = React.useMemo<"GOODS" | "SERVICES" | "MIXED">(() => {
    const itemTypes = new Set(
      lineItems.map((lineItem) => lineItem.itemType ?? "SERVICES"),
    );
    if (itemTypes.has("GOODS") && itemTypes.has("SERVICES")) return "MIXED";
    return itemTypes.has("GOODS") ? "GOODS" : "SERVICES";
  }, [lineItems]);
  const [documentDates, setDocumentDates] = React.useState<DocumentDates>(
    () => {
      const d = new Date();
      if (documentType === "INVOICE" || document?.type === "INVOICE") {
        return { dueDate: addCalendarWeeks(toDateInputValue(d), 1) };
      }
      // set to one month ahead, handling month overflow
      const month = d.getMonth();
      const year = d.getFullYear();
      const day = d.getDate();
      const nextMonth = month + 1;
      const dueDate = new Date(year, nextMonth, day);
      return {
        dueDate: dueDate.toISOString().split("T")[0],
      };
    },
  );
  const [paymentMode, setPaymentMode] = useState<"ONE_TIME" | "INSTALMENTS">(
    "ONE_TIME",
  );
  const [depositPlan, setDepositPlan] = useState<DepositPlanInput | null>(null);
  const [numberOfInstalments, setNumberOfInstalments] = useState<2 | 3>(2);
  const [firstDueDate, setFirstDueDate] = useState(() =>
    addCalendarMonths(toDateInputValue(new Date()), 1),
  );
  const [canUseInstalments, setCanUseInstalments] = useState(false);
  const [goCardlessReconnectCompanyId, setGoCardlessReconnectCompanyId] =
    useState<string | null>(null);

  useEffect(() => {
    async function loadPlanAccess() {
      const response = await getActiveCompanyPlanAccess();
      setCanUseInstalments(response.ok && response.data.features.instalments);
    }
    void loadPlanAccess();
  }, []);

  useEffect(() => {
    if (document) {
      setClient({
        id: document.id ?? "TEMP-ID",
        name: document.clientName,
        email: document.clientEmail,
        address: document.clientAddress,
        city: document.clientCity,
        postalCode: document.clientPostalCode,
        country: document.clientCountry,
        clientType: document.clientType === "BUSINESS" ? "BUSINESS" : "CLIENT",
        siren: document.clientSiren ?? undefined,
        vatNumber: document.clientVatNumber ?? undefined,
        electronicAddress: document.clientElectronicAddress ?? undefined,
        electronicAddressScheme:
          document.clientElectronicAddressScheme ?? undefined,
      });

      setLineItems(
        document.services
          ? document.services?.map((service) => ({
              id: service.id,
              description: service.description,
              taxRate: service.taxRate,
              unit: service.unit,
              quantity: service.quantity,
              unitPrice: service.unitPrice,
              itemType: service.itemType ?? "SERVICES",
            }))
          : [],
      );

      setDocumentDates({
        dueDate: document.paymentDueAt, // à adapter pour les devis avec document.toValidateAt
      });
      if (document.contractPaymentPlan) {
        setDepositPlan({
          deposits: document.contractPaymentPlan.stages
            .filter((stage) => stage.kind === "DEPOSIT")
            .map(({ percentage, triggerCondition }) => ({ percentage, triggerCondition })),
          balanceCondition: document.contractPaymentPlan.stages.find((stage) => stage.kind === "BALANCE")?.triggerCondition ?? "À la livraison",
        });
      } else {
        setDepositPlan(null);
      }
      setPaymentMode(document.invoicePaymentMode?.paymentMode ?? "ONE_TIME");
      if (
        document.invoicePaymentMode?.paymentMode === "INSTALMENTS"
      ) {
        setNumberOfInstalments(
          document.invoicePaymentMode.numberOfInstalments === 3 ? 3 : 2,
        );
        const savedFirstDueDate =
          document.invoicePaymentMode.firstDueDate ??
          document.invoiceInstalmentPlan?.startDate;

        if (savedFirstDueDate) {
          setFirstDueDate(toDateInputValue(new Date(savedFirstDueDate)));
        }
      }
    }
  }, [document]);

  const [documentClientErrors, setDocumentClientErrors] =
    useState<DocumentClientError | null>(null);
  const [documentLineItemsErrors, setDocumentLineItemsErrors] =
    useState<DocumentLineItemsError | null>(null);
  const [documentDatesErrors, setDocumentDatesErrors] =
    useState<DocumentDateError | null>(null);
  const [showSuccessToast, setShowSuccessToast] = useState(false);
  const [successToastType, setSuccessToastType] = useState<"draft" | "sent">(
    "draft",
  );
  const [isSending, setIsSending] = useState(false);
  const [isSent, setIsSent] = useState(false);
  const [issuedNumber, setIssuedNumber] = useState<string | null>(null);
  const { showToast } = useToast();
  const { activeCompany } = useActiveCompany();
  const isSendingBlocked = activeCompany?.hasRequiredAction === true;

  const isCreatingInvoice = mode === "create" && documentType === "INVOICE";
  const totalPriceInCents = Math.round(
    lineItems.reduce(
      (total, item) =>
        total + item.unitPrice * item.quantity * (1 + item.taxRate / 100),
      0,
    ) * 100,
  );
  const isInCreationEstimate =
    mode === "create"
      ? documentType === "ESTIMATE"
      : document?.type === "ESTIMATE";
  const isDraftEstimate =
    document &&
    document?.type === "ESTIMATE" &&
    document?.estimateStatus === "DRAFT";
  const isDraftInvoice =
    document &&
    document?.type === "INVOICE" &&
    document?.invoiceStatus === "DRAFT";
  const isInvoice = document?.type === "INVOICE";
  const isDirectDraftInvoice = Boolean(
    isDraftInvoice && document?.isFromEstimate === false,
  );
  const isEditable = document?.isEditable ?? true;
  const isInvoiceContentLocked = Boolean(isInvoice && !isDirectDraftInvoice);
  // `isEditable` originated from estimate-version handling. A draft invoice is
  // editable only for its due date, independently of that estimate-only flag.
  const canEditInvoiceDueDate = Boolean(isDraftInvoice);
  const canEditDocument = isInvoice
    ? isDirectDraftInvoice || canEditInvoiceDueDate
    : isEditable;
  const isFormComplete =
    verifyClient(client).ok &&
    verifyDates(documentDates).ok &&
    verifyLineItems(lineItems).ok &&
    (paymentMode !== "INSTALMENTS" || Boolean(firstDueDate));
  const isSendDisabled =
    !isFormComplete || isSending || isSent || !canEditDocument || isSendingBlocked;
  const isSaveDraftDisabled =
    !isFormComplete || isSending || isSent || !canEditDocument;
  const issuanceDate =
    isInvoice || isCreatingInvoice
      ? (document?.sentAt ?? new Date().toISOString())
      : (document?.createdAt ?? new Date().toISOString());

  React.useEffect(() => {
    if (!showSuccessToast) return;

    const timeout = window.setTimeout(() => setShowSuccessToast(false), 5000);
    return () => window.clearTimeout(timeout);
  }, [showSuccessToast]);

  function resetErrors() {
    setDocumentClientErrors(null);
    setDocumentLineItemsErrors(null);
    setDocumentDatesErrors(null);
  }

  async function saveDocument() {
    resetErrors();
    const checkDates = verifyDates(documentDates);
    const checkClient = verifyClient(client);
    const checkLineItems = verifyLineItems(lineItems);

    if (!checkClient.ok) {
      setDocumentClientErrors(checkClient.error);
      return null;
    }

    if (!checkDates.ok) {
      setDocumentDatesErrors(checkDates.error);
      return null;
    }

    if (!checkLineItems.ok) {
      setDocumentLineItemsErrors(checkLineItems.error);
      return null;
    }

    if (paymentMode === "INSTALMENTS" && !firstDueDate) {
      showToast("Veuillez renseigner la date de première échéance.", "error");
      return null;
    }

    const {
      name,
      email,
      address,
      city,
      postalCode,
      country,
      clientType,
      siren,
      vatNumber,
      electronicAddress,
      electronicAddressScheme,
    } = client as Client;
    const clientData = {
      name,
      email,
      address,
      city,
      postalCode,
      country,
      clientType,
      siren,
      vatNumber,
      electronicAddress,
      electronicAddressScheme,
    };

    let response;

    if (mode === "create") {
      response = await createDocument({
        type: documentType,
        client: clientData,
        operationNature,
        lineItems,
        documentDates,
        instalmentsDetails:
          paymentMode === "INSTALMENTS"
            ? { numberOfInstalments, firstDueDate }
            : undefined,
        depositPlan: documentType === "ESTIMATE" ? depositPlan ?? undefined : undefined,
      });
    } else {
      response = await updateDraftDocument(document?.id as string, {
        client: clientData,
        operationNature,
        lineItems,
        documentDates,
        instalmentsDetails:
          paymentMode === "INSTALMENTS"
            ? { numberOfInstalments, firstDueDate }
            : undefined,
        depositPlan: !isInvoice ? depositPlan ?? undefined : undefined,
      });
    }

    if (!response.ok) {
      showToast(
        "Impossible d’enregistrer le document. Veuillez réessayer.",
        "error",
      );
      return null;
    }

    if (!response.data.document) {
      showToast(
        "Le document a été enregistré, mais son envoi est impossible.",
        "error",
      );
      return null;
    }

    return response.data.document;
  }

  async function handleSaveDraft(e: React.MouseEvent<HTMLButtonElement>) {
    e.preventDefault();
    const savedDocument = await saveDocument();
    if (!savedDocument) return;

    setSuccessToastType("draft");
    setShowSuccessToast(true);
  }

  async function handleConfirmAndSend(e: React.MouseEvent<HTMLButtonElement>) {
    e.preventDefault();
    setIsSending(true);
    const savedDocument = await saveDocument();

    if (!savedDocument) {
      setIsSending(false);
      return;
    }

    const response = await sendDocumentToClient(savedDocument.id, undefined);
    setIsSending(false);

    if (!response.ok) {
      if (isGoCardlessAccessTokenInactive(response.error)) {
        setGoCardlessReconnectCompanyId(savedDocument.companyId);
        return;
      }
      showToast(
        "Le document est enregistré, mais l’envoi au client a échoué.",
        "error",
      );
      router.push(`/documents/${savedDocument.id}`);
      return;
    }

    setSuccessToastType("sent");
    setIssuedNumber(response.data.documentNumber);
    setIsSent(true);
    setShowSuccessToast(true);
  }

  return (
    <div className={useEditorLayout ? "document-editor flex w-full flex-col gap-5" : "relative mx-auto w-full max-w-6xl overflow-hidden rounded-md bg-white p-4"}>
      {!useEditorLayout && <div className="absolute top-0 left-0 w-full h-1 bg-primary opacity-75" />}

      {document && (
        <div className={useEditorLayout ? "flex flex-col gap-3 rounded-ui-card border border-ui-border bg-ui-surface p-4 shadow-ui-card empty:hidden sm:flex-row sm:items-center sm:justify-between" : "mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"}>
          <DocumentVersionSelector
            documentId={document.id}
            versionNumber={document.versionNumber}
            mode="edit"
          />
          {!isEditable && (
            <p className="text-sm font-medium text-zinc-500">
              Cette version est en lecture seule.
            </p>
          )}
        </div>
      )}

      <div className={useEditorLayout ? "grid min-w-0 gap-5 min-[1644px]:grid-cols-[minmax(0,1.22fr)_minmax(0,1fr)] min-[1644px]:items-start" : ""}>
      <div className="min-w-0 space-y-5">
      <fieldset disabled={!canEditDocument} className="min-w-0 space-y-5">
        {(isInvoice || isCreatingInvoice) && (
          <div data-document-section className={useEditorLayout ? "rounded-ui-card border border-ui-border bg-ui-surface p-5 shadow-ui-card" : "mx-auto mb-5 flex max-w-2xl flex-col gap-1"}>
            <p className="text-sm font-semibold text-zinc-700">
              Nature de l’opération
            </p>
            <p className="text-sm text-zinc-600">
              {operationNature === "MIXED"
                ? "Biens et services"
                : operationNature === "GOODS"
                  ? "Vente de biens"
                  : "Prestation de services"}{" "}
              <span className="text-zinc-400">
                (calculée à partir des lignes)
              </span>
            </p>
          </div>
        )}
        <DocumentForm
          onClientChange={setClient}
          onLineItemsChange={setLineItems}
          onDocumentDatesChange={setDocumentDates}
          errors={{
            documentDateErrors: documentDatesErrors as
              DocumentDateError | undefined,
            documentClientErrors: documentClientErrors as
              DocumentClientError | undefined,
            documentLineItemsErrors: documentLineItemsErrors as
              DocumentLineItemsError | undefined,
          }}
          client={client}
          lineItems={lineItems}
          documentDates={documentDates}
          showEstimatePayment={isInCreationEstimate && canEditDocument}
          depositPlan={depositPlan}
          onDepositPlanChange={setDepositPlan}
          totalAmountInCents={totalPriceInCents}
          canUseInstalments={canUseInstalments}
          showPaymentMode={isCreatingInvoice || isDraftInvoice}
          paymentMode={paymentMode}
          numberOfInstalments={numberOfInstalments}
          firstDueDate={firstDueDate}
          minFirstDueDate={toDateInputValue(new Date(issuanceDate))}
          instalments={buildInstalmentPreview(
            totalPriceInCents,
            numberOfInstalments,
            firstDueDate,
          )}
          onPaymentModeChange={setPaymentMode}
          onNumberOfInstalmentsChange={setNumberOfInstalments}
          onFirstDueDateChange={setFirstDueDate}
          lockInvoiceContent={isInvoiceContentLocked}
          editorLayout={useEditorLayout}
        />
      </fieldset>
      <div data-document-section className={useEditorLayout ? "rounded-ui-card border border-ui-border bg-ui-surface p-4 shadow-ui-card sm:p-5" : "mx-auto mt-12 w-full max-w-2xl"}>
        {isSendingBlocked && (
          <p
            role="alert"
            className="mb-3 rounded-md border border-primary/20 bg-primary/5 px-3 py-2 text-sm text-primary"
          >
            L’envoi de la facture est bloqué tant que toutes les actions
            requises pour l’entreprise active ne sont pas complétées.
            Rendez-vous dans « Mes entreprises » pour les finaliser.
          </p>
        )}
        <div className={useEditorLayout ? "flex flex-col-reverse items-stretch gap-3 sm:flex-row sm:items-center sm:justify-end" : "flex flex-col-reverse items-stretch justify-between gap-3 sm:flex-row-reverse sm:items-center"}>
          <button
            type="button"
            disabled={isSendDisabled}
            onClick={handleConfirmAndSend}
            className={`${useEditorLayout ? "flex min-h-10 items-center justify-center gap-2 rounded-ui-control bg-ui-primary px-4 py-2 font-semibold text-white transition-colors enabled:hover:bg-ui-primary-hover focus-visible:outline-2 focus-visible:outline-ui-primary sm:order-2" : "flex items-center justify-center gap-2 rounded-md bg-primary px-3 py-2 text-white"} ${isSendDisabled ? "cursor-not-allowed opacity-50" : ""}`}
          >
            {isSending ? (
              <>
                <LoaderCircle className="h-5 w-5 animate-spin" aria-hidden="true" />
                <span className="sr-only">Envoi en cours…</span>
              </>
            ) : (
              <>
                {(isInCreationEstimate || isDraftEstimate) &&
                  (isSent ? "Devis envoyé" : "Confirmer et envoyer le devis")}
                {(isDraftInvoice || isCreatingInvoice) &&
                  (isSent ? "Facture envoyée" : "Confirmer et envoyer la facture")}
                <Send className="h-4 w-4" aria-hidden="true" />
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isSaveDraftDisabled}
            className={`${useEditorLayout ? "min-h-10 rounded-ui-control border border-ui-border bg-ui-surface px-4 py-2 font-semibold text-ui-text transition-colors enabled:hover:bg-ui-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-primary sm:order-1" : "rounded-md border border-primary bg-white px-3 py-2 font-semibold text-primary transition-colors duration-150 enabled:hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"} ${isSaveDraftDisabled ? "cursor-not-allowed opacity-50" : ""}`}
            onClick={handleSaveDraft}
          >
            Enregistrer en tant que brouillon
          </button>
        </div>
      </div>

      </div>

      <DocumentPreview
        lateTerms={document?.lateTerms}
        type={
          (document?.type ?? documentType).toLocaleLowerCase() as
            "estimate" | "invoice"
        }
        client={client}
        lineItems={lineItems}
        documentDates={documentDates}
        creationDate={issuanceDate}
        documentNumber={issuedNumber ?? document?.documentNumber}
        paymentMode={paymentMode}
        numberOfInstalments={numberOfInstalments}
        depositPlan={depositPlan}
        editorLayout={useEditorLayout}
      />
      </div>

      {showSuccessToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex w-[calc(100%-2.5rem)] max-w-sm items-start gap-3 rounded-xl border border-emerald-400/40 bg-emerald-600 px-4 py-3.5 text-white animate-in slide-in-from-bottom-3 fade-in duration-300 sm:bottom-6 sm:right-6"
        >
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15 ring-1 ring-white/20">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          </span>

          <div className="min-w-0 flex-1">
            <p className="font-title text-sm font-semibold">
              {successToastType === "sent"
                ? isInvoice
                  ? "Facture envoyée"
                  : "Devis envoyé"
                : "Brouillon enregistré"}
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-emerald-50">
              {successToastType === "sent"
                ? `${isInvoice ? "La facture et son lien ont été envoyés au client." : "Le devis et son lien ont été envoyés au client."}`
                : "Le brouillon a bien été enregistré."}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowSuccessToast(false)}
            className="rounded-md p-1 text-emerald-50 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            aria-label="Fermer la notification"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
      {goCardlessReconnectCompanyId && (
        <GoCardlessReconnectModal
          companyId={goCardlessReconnectCompanyId}
          onClose={() => setGoCardlessReconnectCompanyId(null)}
        />
      )}
    </div>
  );
}

export default DocumentCreator;
