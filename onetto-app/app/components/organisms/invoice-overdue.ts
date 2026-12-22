const dayInMilliseconds = 24 * 60 * 60 * 1000;

const parisDateFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "Europe/Paris",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function getInvoiceDaysOverdue(dueDate: string, currentDate: string): number {
  const [year, month, day] = dueDate.slice(0, 10).split("-").map(Number);
  const today = Object.fromEntries(
    parisDateFormatter
      .formatToParts(new Date(currentDate))
      .map((part) => [part.type, Number(part.value)]),
  );

  const dueDay = Date.UTC(year, month - 1, day);
  const currentDay = Date.UTC(today.year, today.month - 1, today.day);
  return Math.max(0, Math.round((currentDay - dueDay) / dayInMilliseconds));
}

export function getUnpaidPaymentDaysOverdue(
  dueDate: string,
  currentDate: string,
  paymentStatus: string,
): number {
  if (["DRAFT", "SUCCESS", "PAID", "PAID_MANUALLY", "PAYMENT_IN_PROGRESS"].includes(paymentStatus)) {
    return 0;
  }
  return getInvoiceDaysOverdue(dueDate, currentDate);
}
