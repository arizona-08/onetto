import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from 'src/prisma/prisma.service';

const parisDate = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Paris',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Dates entered for estimates are stored at UTC midnight, without a time of day. */
export function estimateExpirationCutoff(now = new Date()): Date {
  const parts = Object.fromEntries(
    parisDate.formatToParts(now).map((part) => [part.type, Number(part.value)]),
  );
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
}

export async function expireUnansweredEstimate(
  prisma: PrismaService,
  negociationToken: string,
  now = new Date(),
): Promise<boolean> {
  const cutoff = estimateExpirationCutoff(now);

  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "EstimateNegociation" WHERE "negociationToken" = ${negociationToken} FOR UPDATE
    `;
    if (!locked.length) return false;

    const negotiation = await tx.estimateNegociation.findUnique({
      where: { negociationToken },
      select: {
        id: true,
        status: true,
        document: {
          select: {
            id: true,
            type: true,
            estimateStatus: true,
            paymentDueAt: true,
            contractPaymentPlan: { select: { acceptanceRequestedAt: true } },
          },
        },
      },
    });
    const estimate = negotiation?.document;
    if (
      negotiation?.status !== 'PENDING' ||
      estimate?.type !== 'ESTIMATE' ||
      estimate.estimateStatus !== 'SENT' ||
      estimate.paymentDueAt >= cutoff ||
      estimate.contractPaymentPlan?.acceptanceRequestedAt
    ) {
      return false;
    }

    await tx.document.update({
      where: { id: estimate.id },
      data: { estimateStatus: 'REJECTED' },
    });
    await tx.estimateNegociation.update({
      where: { id: negotiation.id },
      data: { status: 'REJECTED' },
    });
    return true;
  });
}

@Injectable()
export class EstimateExpirationService {
  constructor(private readonly prisma: PrismaService) {}

  @Cron('0 */5 * * * *', { timeZone: 'Europe/Paris' })
  async expireUnansweredEstimates(): Promise<void> {
    const now = new Date();
    const negotiations = await this.prisma.estimateNegociation.findMany({
      where: {
        status: 'PENDING',
        document: {
          type: 'ESTIMATE',
          estimateStatus: 'SENT',
          paymentDueAt: { lt: estimateExpirationCutoff(now) },
        },
      },
      select: { negociationToken: true },
    });

    for (const negotiation of negotiations) {
      await expireUnansweredEstimate(this.prisma, negotiation.negociationToken, now);
    }
  }
}
