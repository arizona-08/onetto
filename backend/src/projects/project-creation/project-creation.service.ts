import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/** Called inside the transaction that accepts the exact estimate version. */
export async function ensureProjectForAcceptedPlan(
  tx: Prisma.TransactionClient,
  planId: string,
) {
  const plan = await tx.contractPaymentPlan.findUnique({
    where: { id: planId },
    select: {
      acceptedAt: true,
      cancelledAt: true,
      totalAmountInCents: true,
      stages: {
        select: {
          id: true,
          kind: true,
          sequence: true,
          amountInCents: true,
          percentage: true,
        },
        orderBy: { sequence: 'asc' },
      },
      estimate: {
        select: {
          companyId: true,
          type: true,
          estimateStatus: true,
          clientName: true,
        },
      },
    },
  });

  if (
    !plan?.acceptedAt ||
    plan.cancelledAt ||
    plan.estimate.type !== 'ESTIMATE' ||
    plan.estimate.estimateStatus !== 'ACCEPTED' ||
    ![2, 3].includes(plan.stages.length) ||
    plan.stages.filter((stage) => stage.kind === 'BALANCE').length !== 1 ||
    plan.stages.at(-1)?.kind !== 'BALANCE' ||
    plan.stages.some(
      (stage, index) =>
        stage.sequence !== index + 1 ||
        (index < plan.stages.length - 1 && stage.kind !== 'DEPOSIT'),
    ) ||
    plan.stages.reduce((sum, stage) => sum + stage.percentage, 0) !== 100 ||
    plan.stages.reduce((sum, stage) => sum + stage.amountInCents, 0) !==
      plan.totalAmountInCents
  ) {
    throw new BadRequestException('Ce devis ne peut pas créer de projet.');
  }

  const createdAt = new Date();
  const day = createdAt.toLocaleDateString('fr-FR', {
    timeZone: 'Europe/Paris',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const title = `Projet pour ${plan.estimate.clientName.trim()} du ${day}`;

  return tx.project.upsert({
    where: { planId },
    create: { planId, companyId: plan.estimate.companyId, title, createdAt },
    update: {},
  });
}
