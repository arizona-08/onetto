import type { Document } from "@/app/types";

export function getRemainingEstimateInvoices(document: Document): number | null {
  const plan = document.type === "ESTIMATE" ? document.contractPaymentPlan : null;
  if (!plan || plan.cancelledAt) return null;
  const stages = plan.stages?.filter((stage) => !stage.cancelledAt);
  if (!stages?.length) return null;

  return stages.filter((stage) =>
    !stage.invoice || stage.invoice.invoiceStatus === "DRAFT" || stage.invoice.deliveryState !== "DELIVERED"
  ).length;
}

export function formatRemainingEstimateInvoices(count: number): string {
  return `${count} facture${count > 1 ? "s" : ""} restante${count > 1 ? "s" : ""}`;
}
