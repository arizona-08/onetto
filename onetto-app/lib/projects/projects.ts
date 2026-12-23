import { apiClient } from "@/lib/api";
import type { PaginatedList } from "@/lib/paginated-list";

export type ProjectStatus = "ACTIVE" | "COMPLETED" | "CANCELLED";
export type ProjectStage = {
  id: string;
  sequence: number;
  kind: "DEPOSIT" | "BALANCE";
  title: string;
  triggerCondition: string;
  percentage: number;
  amountInCents: number;
  completedAt: string | null;
  cancelledAt: string | null;
  earlierUnpaidInCents?: number;
  canComplete?: boolean;
  canReopen?: boolean;
  canIssueAndCharge?: boolean;
  canRetry?: boolean;
  canReconcile?: boolean;
  invoice: null | {
    id: string;
    documentNumber: string | null;
    invoiceStatus: string;
    deliveryState: string;
    sentAt: string | null;
    lateTerms?: string | null;
    totalPrice: number;
  };
  payment: null | {
    id: string;
    status: string;
    providerPaymentId: string | null;
    chargeDate: string | null;
    requestedAt: string;
    failureReason: string | null;
    lastReconciledAt: string | null;
    automaticRetryScheduled: boolean;
    manualRetryRequestedAt: string | null;
    manualSettlementAt: string | null;
  };
};
export type Project = {
  id: string;
  title: string;
  createdAt: string;
  companyId: string;
  clientName: string;
  clientEmail: string;
  estimateId: string;
  estimateNumber: string | null;
  estimateVersion: number;
  status: ProjectStatus;
  workCompleted: boolean;
  completedStages: number;
  totalStages: number;
  workProgressPercent: number;
  totalInCents: number;
  invoicedInCents: number;
  collectedInCents: number;
  remainingToInvoiceInCents: number;
  remainingToCollectInCents: number;
  nextStage: number | null;
  mandateStatus: string;
  canManage?: boolean;
  stages: ProjectStage[];
};

export function getProjects(search: string, page: number, status: string, sort: string, signal?: AbortSignal) {
  const params = new URLSearchParams({ search, page: String(page), status, sort });
  return apiClient<PaginatedList<Project>>(`api/projects?${params}`, { signal });
}

export function getProject(id: string, signal?: AbortSignal) {
  return apiClient<Project>(`api/projects/${encodeURIComponent(id)}`, { signal });
}

export function renameProject(id: string, title: string) {
  return apiClient<{ id: string; title: string }>(`api/projects/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ title }),
  });
}

export function reopenProjectStage(projectId: string, stageId: string) {
  return apiClient<{ completedAt: null }>(`api/projects/${encodeURIComponent(projectId)}/stages/${encodeURIComponent(stageId)}/reopen`, { method: "POST" });
}

export function completeProjectStage(projectId: string, stageId: string) {
  return apiClient<{ completedAt: string }>(`api/projects/${encodeURIComponent(projectId)}/stages/${encodeURIComponent(stageId)}/complete`, { method: "POST" });
}

export function executeProjectStage(projectId: string, stageId: string, acknowledgeUnpaidPrevious: boolean) {
  return apiClient<{ invoiceId: string; providerPaymentId?: string }>(`api/projects/${encodeURIComponent(projectId)}/stages/${encodeURIComponent(stageId)}/execute`, {
    method: "POST",
    body: JSON.stringify({ acknowledgeUnpaidPrevious }),
  });
}

export function retryProjectStage(stageId: string) {
  return apiClient(`api/contracts/stages/${encodeURIComponent(stageId)}/retry`, { method: "POST" });
}

export function reconcileProjectStage(stageId: string) {
  return apiClient(`api/contracts/stages/${encodeURIComponent(stageId)}/reconcile`, { method: "POST" });
}
