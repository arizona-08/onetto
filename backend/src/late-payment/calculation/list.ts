import { BadRequestException } from '@nestjs/common';
import type { Document, Prisma } from '@prisma/client';
import { principal, include } from './principal';
import { today, iso } from './calendar';
import { calculate } from './calculator';

// Uniquement les mouvements utiles à l'assiette de la page, sans pièces ni notes.
export async function feeIndicators(
  tx: Prisma.TransactionClient,
  companyId: string,
  documents: Pick<
    Document,
    'id' | 'lateTerms' | 'lateDue' | 'type' | 'invoiceStatus'
  >[],
) {
  const day = today();
  const ids = documents
    .filter(
      (d) =>
        d.type === 'INVOICE' &&
        d.lateTerms &&
        d.lateDue &&
        iso(d.lateDue) < day &&
        d.invoiceStatus !== 'PAYMENT_IN_PROGRESS',
    )
    .map((d) => d.id);
  const totals = new Map<string, number>();
  if (!ids.length) return totals;
  const [invoices, rates] = await Promise.all([
    tx.document.findMany({
      where: {
        companyId,
        id: { in: ids },
        deliveryState: 'DELIVERED',
        clientType: 'BUSINESS',
        lateFee: 4000,
        sentAt: { not: null },
        invoiceStatus: { not: 'DRAFT' },
      },
      select: {
        id: true,
        invoiceStatus: true,
        deliveryState: true,
        totalPrice: true,
        manualPaidAt: true,
        lateDue: true,
        lateBps: true,
        ...include,
        lateEvents: {
          where: {
            action: {
              in: ['EXCLUDE', 'WAIVE', 'CREDIT', 'PARTIAL', 'REVERSE'],
            },
          },
          select: {
            id: true,
            reference: true,
            action: true,
            cents: true,
            effectiveDay: true,
          },
        },
      },
    }),
    tx.lateRate.findMany(),
  ]);
  for (const invoice of invoices) {
    if (
      invoice.contractStageInvoice?.cancelledAt ||
      invoice.contractStageInvoice?.plan.cancelledAt ||
      invoice.lateEvents.some(
        (e) => e.action === 'WAIVE' || e.action === 'EXCLUDE',
      )
    )
      continue;
    const base = principal(invoice, day);
    if (base.uncertain) continue;
    try {
      const result = calculate(base.entries, day, invoice.lateBps, rates, 4000);
      if (result.total) totals.set(invoice.id, result.total);
    } catch (error) {
      if (!(error instanceof BadRequestException)) throw error;
      // Le motif détaillé reste disponible dans le suivi.
    }
  }
  return totals;
}
