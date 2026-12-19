import {
  estimateExpirationCutoff,
  expireUnansweredEstimate,
} from './estimate-expiration.service';

describe('Expiration des devis', () => {
  const now = new Date('2026-12-12T10:00:00.000Z');

  function createPrisma(input: {
    dueDate: string;
    status?: 'PENDING' | 'RENEGOCIATED';
    estimateStatus?: 'SENT' | 'SUPERSEDED';
    acceptanceRequestedAt?: Date | null;
  }) {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'negotiation-1' }]),
      estimateNegociation: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'negotiation-1',
          status: input.status ?? 'PENDING',
          document: {
            id: 'estimate-1',
            type: 'ESTIMATE',
            estimateStatus: input.estimateStatus ?? 'SENT',
            paymentDueAt: new Date(input.dueDate),
            contractPaymentPlan: input.acceptanceRequestedAt
              ? { acceptanceRequestedAt: input.acceptanceRequestedAt }
              : null,
          },
        }),
        update: jest.fn(),
      },
      document: { update: jest.fn() },
    };
    const prisma = { $transaction: jest.fn((callback) => callback(tx)) };
    return { prisma, tx };
  }

  it('n’expire pas un devis durant toute sa date limite', async () => {
    const { prisma, tx } = createPrisma({ dueDate: '2026-12-12' });
    expect(await expireUnansweredEstimate(prisma as never, 'token', now)).toBe(false);
    expect(tx.document.update).not.toHaveBeenCalled();
  });

  it('refuse le devis sans réponse dès le lendemain', async () => {
    const { prisma, tx } = createPrisma({ dueDate: '2026-12-11' });
    expect(await expireUnansweredEstimate(prisma as never, 'token', now)).toBe(true);
    expect(tx.document.update).toHaveBeenCalledWith({
      where: { id: 'estimate-1' },
      data: { estimateStatus: 'REJECTED' },
    });
    expect(tx.estimateNegociation.update).toHaveBeenCalledWith({
      where: { id: 'negotiation-1' },
      data: { status: 'REJECTED' },
    });
  });

  it('préserve une renégociation et une acceptation SEPA déjà engagée', async () => {
    for (const input of [
      { dueDate: '2026-12-11', status: 'RENEGOCIATED' as const, estimateStatus: 'SUPERSEDED' as const },
      { dueDate: '2026-12-11', acceptanceRequestedAt: new Date('2026-12-11T12:00:00Z') },
    ]) {
      const { prisma, tx } = createPrisma(input);
      expect(await expireUnansweredEstimate(prisma as never, 'token', now)).toBe(false);
      expect(tx.document.update).not.toHaveBeenCalled();
    }
  });

  it('utilise le jour calendaire de Paris aux changements d’heure', () => {
    expect(estimateExpirationCutoff(new Date('2026-03-28T22:59:59Z')).toISOString()).toBe('2026-03-28T00:00:00.000Z');
    expect(estimateExpirationCutoff(new Date('2026-03-28T23:00:00Z')).toISOString()).toBe('2026-03-29T00:00:00.000Z');
  });
});
