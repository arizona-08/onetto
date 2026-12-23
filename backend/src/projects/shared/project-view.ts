import { Prisma } from '@prisma/client';

export const projectInclude = {
  plan: {
    select: {
      totalAmountInCents: true,
      cancelledAt: true,
      mandateStatus: true,
      providerMandateId: true,
      estimate: {
        select: {
          id: true,
          documentNumber: true,
          versionNumber: true,
          clientName: true,
          clientEmail: true,
          estimateStatus: true,
        },
      },
      stages: {
        orderBy: { sequence: 'asc' },
        include: {
          invoice: {
            select: {
              id: true,
              documentNumber: true,
              invoiceStatus: true,
              deliveryState: true,
              sentAt: true,
              lateTerms: true,
              totalPrice: true,
            },
          },
          payment: {
            select: {
              id: true,
              status: true,
              providerPaymentId: true,
              chargeDate: true,
              requestedAt: true,
              failureReason: true,
              lastReconciledAt: true,
              automaticRetryScheduled: true,
              manualRetryRequestedAt: true,
              manualSettlementAt: true,
            },
          },
        },
      },
    },
  },
} as const satisfies Prisma.ProjectInclude;

export type ProjectRecord = Prisma.ProjectGetPayload<{
  include: typeof projectInclude;
}>;

export function projectView(project: ProjectRecord) {
  const stages = project.plan.stages;
  const totalInCents = project.plan.totalAmountInCents;
  const completed = stages.filter((stage) => stage.completedAt);
  const invoicedInCents = stages.reduce(
    (sum, stage) =>
      sum +
      (stage.invoice && stage.invoice.invoiceStatus !== 'DRAFT'
        ? stage.amountInCents
        : 0),
    0,
  );
  const collectedInCents = stages.reduce(
    (sum, stage) =>
      sum +
      (stage.invoice &&
      ['PAID', 'PAID_MANUALLY'].includes(stage.invoice.invoiceStatus)
        ? stage.amountInCents
        : 0),
    0,
  );
  const cancelled = Boolean(
    project.cancelledAt ||
    project.plan.cancelledAt ||
    project.plan.estimate.estimateStatus !== 'ACCEPTED',
  );
  const fullyPaid = collectedInCents >= totalInCents;

  return {
    id: project.id,
    title: project.title,
    createdAt: project.createdAt,
    companyId: project.companyId,
    clientName: project.plan.estimate.clientName,
    clientEmail: project.plan.estimate.clientEmail,
    estimateId: project.plan.estimate.id,
    estimateNumber: project.plan.estimate.documentNumber,
    estimateVersion: project.plan.estimate.versionNumber,
    status: cancelled
      ? 'CANCELLED'
      : completed.length === stages.length && fullyPaid
        ? 'COMPLETED'
        : 'ACTIVE',
    workCompleted: completed.length === stages.length,
    completedStages: completed.length,
    totalStages: stages.length,
    workProgressPercent: completed.reduce(
      (sum, stage) => sum + stage.percentage,
      0,
    ),
    totalInCents,
    invoicedInCents,
    collectedInCents,
    remainingToInvoiceInCents: Math.max(0, totalInCents - invoicedInCents),
    remainingToCollectInCents: Math.max(0, totalInCents - collectedInCents),
    nextStage: stages.find((stage) => !stage.completedAt)?.sequence ?? null,
    mandateStatus: project.plan.mandateStatus,
    stages: stages.map((stage) => ({
      id: stage.id,
      sequence: stage.sequence,
      kind: stage.kind,
      title: stage.kind === 'BALANCE' ? 'Solde' : `Acompte ${stage.sequence}`,
      triggerCondition: stage.triggerCondition,
      percentage: stage.percentage,
      amountInCents: stage.amountInCents,
      completedAt: stage.completedAt,
      cancelledAt: stage.cancelledAt,
      invoice: stage.invoice,
      payment: stage.payment,
    })),
  };
}
