import { Prisma } from '@prisma/client';
import { iso, today } from './calendar';
import type { Entry } from './calculator';
export const include = {
  lateEvents: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
  invoiceInstalmentPlan: {
    select: {
      providerScheduledId: true,
      reconciliationFailureCount: true,
      invoicePaymentInstalments: {
        select: {
          dueDate: true,
          providerPaymentId: true,
          manualRetryRequestedAt: true,
          amountInCents: true,
          effectiveDate: true,
          instalmentStatus: true,
          automaticRetryScheduled: true,
        },
        orderBy: { instalmentNumber: 'asc' },
      },
    },
  },
  contractStageInvoice: {
    select: {
      cancelledAt: true,
      plan: { select: { cancelledAt: true } },
      payment: {
        select: {
          status: true,
          chargeDate: true,
          manualSettlementAt: true,
          needsAccountingReview: true,
          manualRetryRequestedAt: true,
          automaticRetryScheduled: true,
        },
      },
    },
  },
  payByBankPayments: {
    select: {
      status: true,
      amountInCents: true,
      payByBankPaymentAttempts: {
        select: { effectiveDate: true, paymentStatus: true },
        orderBy: { id: 'asc' },
      },
    },
    orderBy: { id: 'asc' },
  },
} satisfies Prisma.DocumentInclude;
export type Invoice = Prisma.DocumentGetPayload<{ include: typeof include }>;
type PrincipalInput = Pick<
  Invoice,
  | 'invoiceStatus'
  | 'totalPrice'
  | 'deliveryState'
  | 'lateDue'
  | 'manualPaidAt'
  | 'contractStageInvoice'
  | 'invoiceInstalmentPlan'
  | 'payByBankPayments'
> & {
  lateEvents: Pick<
    Invoice['lateEvents'][number],
    'id' | 'action' | 'effectiveDay' | 'cents' | 'reference'
  >[];
};
export function principal(d: PrincipalInput, day: string) {
  const total = new Prisma.Decimal(d.totalPrice)
    .times(100)
    .toDecimalPlaces(0)
    .toNumber();
  const stage = d.contractStageInvoice;
  const items = d.invoiceInstalmentPlan?.invoicePaymentInstalments ?? [];
  let uncertain =
    d.invoiceStatus === 'PAYMENT_IN_PROGRESS' ||
    d.deliveryState !== 'DELIVERED';
  const entries: Entry[] = [];
  function paid(cents: number, date: Date | null, due?: Date) {
    if (!date || iso(date) > day) {
      uncertain = true;
      return;
    }
    entries.push({
      kind: 'Règlement',
      day: iso(date),
      applies: due && date < due ? iso(due) : undefined,
      cents: -cents,
    });
  }
  if (d.invoiceInstalmentPlan) {
    if (d.invoiceInstalmentPlan.reconciliationFailureCount > 0)
      uncertain = true;
    if (items.reduce((a, b) => a + b.amountInCents, 0) !== total)
      uncertain = true;
    for (const i of items) {
      entries.push({
        day: iso(i.dueDate),
        cents: i.amountInCents,
        kind: 'Échéance',
      });
      if (i.instalmentStatus === 'SUCCESS')
        paid(i.amountInCents, i.effectiveDate, i.dueDate);
      if (
        i.instalmentStatus === 'PAYMENT_IN_PROGRESS' ||
        i.automaticRetryScheduled ||
        i.manualRetryRequestedAt ||
        (d.invoiceInstalmentPlan.providerScheduledId &&
          !i.providerPaymentId &&
          iso(i.dueDate) < day) ||
        (i.providerPaymentId &&
          i.instalmentStatus === 'PENDING' &&
          iso(i.dueDate) < day)
      )
        uncertain = true;
    }
  } else entries.push({ day: iso(d.lateDue!), cents: total, kind: 'Échéance' });
  const payment = stage?.payment;
  if (payment) {
    if (
      payment.needsAccountingReview ||
      payment.manualRetryRequestedAt ||
      payment.automaticRetryScheduled ||
      !['FAILED', 'CANCELLED', 'SUCCESS'].includes(payment.status)
    )
      uncertain = true;
    if (payment.status === 'SUCCESS' && !payment.manualSettlementAt)
      paid(total, payment.chargeDate);
  }
  for (const p of d.payByBankPayments) {
    const successes = p.payByBankPaymentAttempts.filter(
      (a) => a.paymentStatus === 'SUCCESS',
    );
    if (
      p.status === 'PAYMENT_IN_PROGRESS' ||
      p.payByBankPaymentAttempts.some(
        (a) =>
          a.paymentStatus === 'PAYMENT_IN_PROGRESS' ||
          a.paymentStatus === 'PENDING' ||
          !a.paymentStatus,
      ) ||
      successes.length !== Number(p.status === 'SUCCESS')
    )
      uncertain = true;
    if (p.status === 'SUCCESS')
      paid(p.amountInCents, successes[0]?.effectiveDate ?? null);
  }
  const reversed = new Set(
    d.lateEvents.filter((e) => e.action === 'REVERSE').map((e) => e.reference),
  );
  for (const e of d.lateEvents) {
    if (!reversed.has(e.id) && ['CREDIT', 'PARTIAL'].includes(e.action))
      entries.push({
        day: e.effectiveDay,
        cents: -e.cents,
        kind: e.action === 'CREDIT' ? 'Avoir' : 'Règlement partiel',
      });
  }
  let remaining = total + entries.reduce((a, e) => a + Math.min(e.cents, 0), 0);
  if (d.invoiceStatus === 'PAID_MANUALLY' && remaining > 0) {
    const at = payment?.manualSettlementAt ?? d.manualPaidAt;
    if (!at) uncertain = true;
    else {
      entries.push({
        day: today(at),
        kind: 'Règlement manuel',
        cents: -remaining,
      });
      remaining = 0;
    }
  }
  if (remaining < 0 || (d.invoiceStatus === 'PAID' && remaining !== 0))
    uncertain = true;
  return {
    entries: entries.sort((a, b) => a.day.localeCompare(b.day)),
    remaining,
    total,
    uncertain,
  };
}
