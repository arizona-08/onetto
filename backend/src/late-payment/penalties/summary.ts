import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { calculate, Rate } from '../calculation/calculator';
import { iso, today } from '../calculation/calendar';
import { Invoice, principal } from '../calculation/principal';
import { domestic } from '../settings/terms';

export function summary(d: Invoice, rates: Rate[], manage: boolean) {
  const events = d.lateEvents;
  const waiver = events.find((e) => e.action === 'WAIVE');
  const day = today();
  const asOf = waiver?.effectiveDay ?? day;
  const excluded =
    events.some((e) => e.action === 'EXCLUDE') ||
    !!d.contractStageInvoice?.cancelledAt ||
    !!d.contractStageInvoice?.plan.cancelledAt;
  const eligible =
    d.type === 'INVOICE' &&
    domestic(d.clientType, d.clientCountry) &&
    d.invoiceStatus !== 'DRAFT' &&
    d.deliveryState === 'DELIVERED' &&
    d.sentAt &&
    d.lateTerms &&
    d.lateDue &&
    d.lateFee === 4000 &&
    d.currencyCode === 'EUR';
  const base = eligible
    ? principal(d, day)
    : { remaining: 0, total: 0, entries: [], uncertain: true };
  let reason = !eligible
    ? 'Conditions absentes ou facture hors périmètre.'
    : excluded
      ? 'Facture exclue des réclamations.'
      : base.uncertain
        ? d.invoiceStatus === 'PAYMENT_IN_PROGRESS'
          ? 'Paiement en cours. Calcul suspendu jusqu’à confirmation.'
          : 'Paiement ou date de règlement à vérifier.'
        : '';
  let calc: ReturnType<typeof calculate> = {
    periods: [],
    days: 0,
    total: 0,
    fee: 0,
    interest: 0,
  };
  if (eligible && !excluded && !base.uncertain) {
    try {
      calc = calculate(base.entries, asOf, d.lateBps, rates, 4000);
    } catch (e) {
      if (!(e instanceof BadRequestException)) throw e;
      reason = e.message;
    }
  }
  const claimed = events.reduce(
    (a, e) => a + (e.action === 'CLAIM' ? e.cents : 0),
    0,
  );
  const cancelled = new Set(
    events.filter((e) => e.action === 'REVERSE').map((e) => e.reference),
  );
  const collected = events.reduce(
    (a, e) => a + (e.action === 'SETTLE' && !cancelled.has(e.id) ? e.cents : 0),
    0,
  );
  const review =
    claimed > 0 &&
    (!!reason ||
      claimed > calc.total ||
      events.some(
        (e) =>
          e.action === 'CLAIM' && calculatePast(e.effectiveDay, e.statement),
      ));
  function calculatePast(date: string, statement: unknown) {
    try {
      return (
        calculate(base.entries, date, d.lateBps, rates, 4000).total !==
        (statement as { total: number }).total
      );
    } catch {
      return true;
    }
  }
  const blocked = !!reason || review || !!waiver;
  const additional = blocked ? 0 : Math.max(0, calc.total - claimed);
  const outstanding = waiver ? 0 : claimed - collected;
  const revision = createHash('sha256')
    .update(
      JSON.stringify([
        d.id,
        d.clientName,
        d.documentNumber,
        d.invoiceStatus,
        d.clientEmail,
        base,
        day,
        calc,
        reason,
        events.map((e) => e.id),
      ]),
    )
    .digest('hex');
  return {
    ...calc,
    asOf,
    state: waiver
      ? 'Abandonnées'
      : review
        ? 'À régulariser'
        : reason
          ? 'À vérifier'
          : outstanding > 0
            ? collected
              ? 'Partiellement réglées'
              : 'Réclamées'
            : additional
              ? 'À réclamer'
              : claimed
                ? 'Réglées'
                : 'Aucuns frais',
    day,
    revision,
    reason,
    review,
    additional,
    outstanding,
    claimed,
    collected,
    waived: waiver?.cents ?? 0,
    closed: !!waiver,
    client: d.clientName,
    number: d.documentNumber,
    due: d.lateDue ? iso(d.lateDue) : null,
    initial: base.total,
    remaining: base.remaining,
    entries: base.entries,
    history: events.map(
      ({
        id,
        action,
        cents,
        effectiveDay,
        note,
        method,
        reference,
        actorId,
        createdAt,
      }) => ({
        id,
        action,
        cents,
        effectiveDay,
        note,
        method,
        reference,
        actorId,
        createdAt,
        reversible:
          manage &&
          !!eligible &&
          !waiver &&
          !cancelled.has(id) &&
          ['PARTIAL', 'CREDIT', 'SETTLE'].includes(action),
      }),
    ),
    canClaim: manage && additional > 0,
    canWaive:
      !reason &&
      !review &&
      manage &&
      !!eligible &&
      !waiver &&
      (claimed > collected || calc.total > collected || base.remaining > 0),
    canRegisterPayment: manage && outstanding > 0 && !blocked,
    canDownloadStatement: claimed > 0,
    canResendClaim: manage && outstanding > 0 && !blocked,
    canAdjust:
      manage &&
      !!eligible &&
      !excluded &&
      !waiver &&
      base.remaining > 0 &&
      !base.uncertain,
    canExclude: manage && !!eligible && !excluded && !waiver,
  };
}
export type Summary = ReturnType<typeof summary>;
