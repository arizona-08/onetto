export type Client = {
  id: string;
  name: string;
  email: string;
  address: string;
  city: string;
  postalCode: string;
  country: string;
  clientType: "BUSINESS" | "CLIENT";
  siren?: string;
  vatNumber?: string;
  electronicAddress?: string;
  electronicAddressScheme?: string;
};

export type Service = {
  id: string;
  name: string;
  description?: string;
  unitPrice: number;
  unit: string;
  taxRate: number;
  category: string;
  itemType: "GOODS" | "SERVICES";
};

export type ServiceLineItem = {
  description: string;
  quantity: number;
  taxRate: number;
  unitPrice: number;
  unit: string;
  itemType: "GOODS" | "SERVICES";
};

export type DocumentDates = {
  dueDate: string;
};

export type DepositPlanInput = {
  deposits: Array<{ percentage: number; triggerCondition: string }>;
  balanceCondition: string;
};

export type Document = {
  lateTerms?: string | null;
  lateTotal?: number;
  _count?: { lateEvents: number };
  id: string;
  companyId: string;
  documentNumber: string | null;
  deliveryState?: "NOT_STARTED" | "IN_PROGRESS" | "FAILED" | "UNCERTAIN" | "DELIVERED";
  versionNumber: number;
  isLastVersion: boolean;
  type: "INVOICE" | "ESTIMATE";
  isFromEstimate?: boolean | null;
  sourceDocumentId?: string;
  convertedDocuments?: Array<{ id: string }>;
  clientName: string;
  clientEmail: string;
  clientAddress: string;
  clientCity: string;
  clientCountry: string;
  clientPostalCode: string;
  clientType?: "BUSINESS" | "INDIVIDUAL" | "PUBLIC_BODY" | "FOREIGN" | null;
  clientSiren?: string | null;
  clientVatNumber?: string | null;
  clientElectronicAddress?: string | null;
  clientElectronicAddressScheme?: string | null;
  operationNature?: "GOODS" | "SERVICES" | "MIXED" | null;
  totalPriceExcludingTax: number;
  totalPrice: number;
  authorId: string;
  createdAt: string;
  sentAt?: string | null;
  paymentDueAt: string;
  invoiceStatus: InvoiceStatus;
  estimateStatus: EstimateStatus;
  services?: DocumentService[];
  urlDocumentPdf?: string;
  author: {
    id: string;
    firstname: string;
    lastname: string;
    email: string;
  };
  isChecked?: boolean;
  isEditable?: boolean;
  invoicePaymentMode?: {
    paymentMode: "ONE_TIME" | "INSTALMENTS";
    numberOfInstalments: number | null;
    firstDueDate?: string | null;
    paymentModeFrequency?: "WEEKLY" | "MONTHLY" | "YEARLY" | null;
  } | null;
  contractPaymentPlan?: {
    id: string;
    project?: { id: string } | null;
    authorizationToken?: string;
    totalAmountInCents: number;
    acceptedAt?: string | null;
    cancelledAt?: string | null;
    mandateStatus: string;
    acceptanceRequestedAt?: string | null;
    providerBillingRequestId?: string | null;
    providerMandateId?: string | null;
    stages: Array<{
      id: string;
      sequence: number;
      kind: "DEPOSIT" | "BALANCE";
      cancelledAt?: string | null;
      percentage: number;
      amountInCents: number;
      triggerCondition: string;
      invoiceId?: string | null;
      invoice?: {
        id: string;
        documentNumber: string | null;
        invoiceStatus: string;
        deliveryState?: "NOT_STARTED" | "IN_PROGRESS" | "FAILED" | "UNCERTAIN" | "DELIVERED";
        totalPrice: number;
        sentAt?: string | null;
      } | null;
      payment?: {
        status: string;
        providerPaymentId: string | null;
        chargeDate: string | null;
        failureReason: string | null;
        automaticRetryScheduled?: boolean;
        manualRetryRequestedAt?: string | null;
        manualSettlementAt?: string | null;
        needsAccountingReview?: boolean;
      } | null;
    }>;
  } | null;
  contractStageInvoice?: {
    id: string;
    kind: "DEPOSIT" | "BALANCE";
    sequence: number;
    percentage: number;
    amountInCents?: number;
    payment?: { providerPaymentId: string | null } | null;
    plan?: {
      mandateStatus: string;
      totalAmountInCents?: number;
      estimate?: { documentNumber: string | null };
      stages: Array<{
        kind: "DEPOSIT" | "BALANCE";
        sequence?: number;
        percentage?: number;
        amountInCents?: number;
      }>;
    };
  } | null;
  invoicePaymentLinks?: Array<{ provider: "GOCARDLESS" | "BRIDGE" }>;
  invoiceInstalmentPlan?: {
    startDate: string;
    numberOfInstalments: number;
    invoicePaymentInstalments: Array<{
      instalmentNumber: number;
      amountInCents: number;
      dueDate: string;
      instalmentStatus:
        | "PENDING"
        | "PAYMENT_IN_PROGRESS"
        | "SUCCESS"
        | "FAILED"
        | "OVERDUE";
      paidAt?: string | null;
    }>;
  } | null;
  electronicInvoiceTransmissions?: Array<{
    status: string;
    providerStatus?: string | null;
    providerInvoiceId?: string | null;
    submittedAt?: string | null;
    lastSyncedAt?: string | null;
    lastError?: string | null;
  }>;
};

export type InvoiceStatus =
  | "DRAFT"
  | "PENDING"
  | "PAYMENT_IN_PROGRESS"
  | "PAID"
  | "PAID_MANUALLY"
  | "OVERDUE"
  | "REJECTED"; // rejected payment by Bridge API, can ask to recreate another paymentLink
export type EstimateStatus =
  | "DRAFT"
  | "SENT"
  | "ACCEPTED"
  | "SUPERSEDED"
  | "REJECTED";

export type DocumentService = {
  id: string;
  documentId: string;
  description: string;
  quantity: number;
  taxRate: number;
  unitPrice: number;
  unit: string;
  wtPrice: number;
  totalPrice: number;
  itemType: "GOODS" | "SERVICES";
};

export type PublicPayment = {
  fees?: {
    claimed: number;
    received: number;
    outstanding: number;
    statements: string[][];
  };
  paymentLink: string | null;
  paymentMessage?: string;
  expiresAt: string;
  document: Pick<
    Document,
    | "documentNumber"
    | "clientName"
    | "totalPrice"
    | "totalPriceExcludingTax"
    | "paymentDueAt"
    | "services"
    | "invoicePaymentMode"
    | "invoiceInstalmentPlan"
  > & {
    company: {
      id: string;
      logoUpdatedAt?: string | null;
      name: string;
      email: string;
      address: string;
      postalCode: string;
      city: string;
      country: string;
    };
  };
};

export type PublicNegociation = {
  id: string;
  message: string;
  proposedTotalPrice: number;
  status: "PENDING" | "ACCEPTED" | "RENEGOCIATED" | "REJECTED";
  canNegotiate: boolean;
  proposedPaymentStages?: Array<{
    sequence: number;
    kind: "DEPOSIT" | "BALANCE";
    percentage: number;
    amountInCents: number;
    triggerCondition: string;
  }> | null;
  document: Pick<
    Document,
    | "id"
    | "documentNumber"
    | "type"
    | "clientName"
    | "clientEmail"
    | "clientAddress"
    | "clientCity"
    | "clientPostalCode"
    | "clientCountry"
    | "totalPrice"
    | "createdAt"
    | "sentAt"
    | "paymentDueAt"
    | "contractPaymentPlan"
    | "invoicePaymentMode"
  > & {
    totalPriceExcludingTax: number;
    services: DocumentService[];
    company: {
      id: string;
      logoUpdatedAt?: string | null;
      name: string;
      email: string;
      phoneNumber: string;
      siren: string;
      address: string;
      postalCode: string;
      city: string;
      country: string;
      subjectToVat: boolean;
      vatNumber: string | null;
    };
  };
};

export type DocumentNegociation = {
  id: string;
  negociationToken: string;
  message: string;
  status: "PENDING" | "ACCEPTED" | "RENEGOCIATED" | "REJECTED";
  createdAt: string;
  proposedPaymentStages?: Array<{
    sequence: number;
    kind: "DEPOSIT" | "BALANCE";
    percentage: number;
    amountInCents: number;
    triggerCondition: string;
  }> | null;
};

export type DocumentVersion = {
  id: string;
  versionNumber: number;
  estimateStatus: EstimateStatus;
  isEditable: boolean;
};
