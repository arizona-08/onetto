import assert from "node:assert/strict";
import { test } from "node:test";
import { getInvoiceDaysOverdue, getUnpaidPaymentDaysOverdue } from "./invoice-overdue.ts";

test("l'échéance reste valable toute la journée en France", () => {
  const dueDate = "2026-12-11T00:00:00.000Z";
  assert.equal(getInvoiceDaysOverdue(dueDate, "2026-12-10T23:00:00.000Z"), 0);
  assert.equal(getInvoiceDaysOverdue(dueDate, "2026-12-11T22:59:59.000Z"), 0);
  assert.equal(getInvoiceDaysOverdue(dueDate, "2026-12-11T23:00:00.000Z"), 1);
});

test("le retard suit les jours calendaires même au changement d'heure", () => {
  const dueDate = "2026-03-28T00:00:00.000Z";
  assert.equal(getInvoiceDaysOverdue(dueDate, "2026-03-29T21:59:59.000Z"), 1);
  assert.equal(getInvoiceDaysOverdue(dueDate, "2026-03-29T22:00:00.000Z"), 2);
});

test("un paiement en cours reste en cours après l'échéance", () => {
  const dueDate = "2026-12-11T00:00:00.000Z";
  const currentDate = "2026-12-13T10:00:00.000Z";
  assert.equal(getUnpaidPaymentDaysOverdue(dueDate, currentDate, "PAYMENT_IN_PROGRESS"), 0);
  assert.equal(getUnpaidPaymentDaysOverdue(dueDate, currentDate, "PENDING"), 2);
  assert.equal(getUnpaidPaymentDaysOverdue(dueDate, currentDate, "FAILED"), 2);
  assert.equal(getUnpaidPaymentDaysOverdue(dueDate, currentDate, "PAID"), 0);
  assert.equal(getUnpaidPaymentDaysOverdue(dueDate, currentDate, "DRAFT"), 0);
});
