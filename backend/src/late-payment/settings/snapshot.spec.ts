import type { Document, Prisma } from '@prisma/client';
import { snapshotTerms } from './snapshot';
import { terms } from './terms';

const doc = {
  companyId: 'a',
  clientType: 'BUSINESS',
  clientCountry: 'France',
  paymentDueAt: new Date('2026-11-01'),
  currencyCode: 'EUR',
} as Document;
const date = new Date('2026-10-01');
const tx = {
  company: {
    findUniqueOrThrow: () => ({ country: 'FR', lateCustomBps: 1400 }),
  },
  document: { findFirst: () => ({ lateBps: 1000, lateTerms: terms(1000) }) },
  lateRate: {
    findUnique: () => ({
      semester: new Date('2026-07-01'),
      legalBps: 275,
      ecbBps: 240,
    }),
  },
} as unknown as Prisma.TransactionClient;
it('fige les conditions du devis accepté, même après modification des réglages', async () => {
  expect(await snapshotTerms(tx, doc, date)).toMatchObject({
    lateBps: 1400,
    lateDue: doc.paymentDueAt,
    lateFee: 4000,
  });
  const snapshot = await snapshotTerms(
    tx,
    { ...doc, sourceDocumentId: 'devis' },
    date,
  );
  expect(snapshot?.lateTerms).toContain('10,00 %');
  expect(snapshot?.lateBps).toBe(1000);
});
it('exclut les organismes publics et les particuliers à l’émission', async () => {
  for (const clientType of ['INDIVIDUAL', 'PUBLIC_BODY'] as const)
    expect(await snapshotTerms(tx, { ...doc, clientType }, date)).toBeNull();
});
