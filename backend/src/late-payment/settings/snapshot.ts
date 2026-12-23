import type { Document, Prisma } from '@prisma/client';
import { BadRequestException } from '@nestjs/common';
import { annual } from '../calculation/calculator';
import { today, semester } from '../calculation/calendar';
import { domestic, terms } from './terms';

export async function snapshotTerms(
  tx: Prisma.TransactionClient,
  d: Document,
  sentAt: Date,
) {
  if (!domestic(d.clientType, d.clientCountry) || d.currencyCode !== 'EUR')
    return null;
  const company = await tx.company.findUniqueOrThrow({
    where: { id: d.companyId },
    select: { lateCustomBps: true, country: true },
  });
  if (!domestic('BUSINESS', company.country)) return null;

  const source = d.sourceDocumentId
    ? await tx.document.findFirst({
        where: {
          id: d.sourceDocumentId,
          companyId: d.companyId,
          type: 'ESTIMATE',
          estimateStatus: 'ACCEPTED',
        },
        select: { lateTerms: true, lateBps: true },
      })
    : null;
  if (d.sourceDocumentId && !source)
    throw new BadRequestException('Vérifiez le devis accepté avant émission.');
  // Un ancien devis sans conditions mémorisées ne peut hériter d’un nouveau taux personnalisé.
  const lateBps = source ? source.lateBps : company.lateCustomBps;
  if (lateBps !== null) {
    const day = today(sentAt);
    const rate = await tx.lateRate.findUnique({
      where: { semester: new Date(semester(day)) },
    });
    annual(day, lateBps, rate ? [rate] : []);
  }
  return {
    lateBps,
    lateTerms: source?.lateTerms ?? terms(lateBps),
    lateFee: 4000,
    lateDue: d.paymentDueAt,
  };
}
