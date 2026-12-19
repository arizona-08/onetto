jest.mock('./gocardless-oauth.service', () => ({
  GoCardlessOAuthService: class {},
}));

import { GoCardlessReconciliationService } from './gocardless-reconciliation.service';

describe('contract stage payment reconciliation', () => {
  const payment = {
    id: 'local-payment',
    status: 'UNCERTAIN',
    providerPaymentId: null,
    amountInCents: 5000,
    requestedAt: new Date('2026-12-19T10:00:00Z'),
    lastReconciledAt: null,
  };
  const stage = {
    payment,
    plan: {
      providerMandateId: 'MD1',
      estimate: {
        companyId: 'company-1',
        company: {
          ownerId: 'owner-1',
          status: 'ACTIVE',
          companyUsers: [],
          companyPaymentAccount: { providerAccountId: 'ORG1' },
        },
      },
    },
  };
  const prisma = {
    contractPaymentStage: { findUnique: jest.fn() },
    contractStagePayment: { update: jest.fn(), findUnique: jest.fn() },
  };
  const client = { payments: { all: jest.fn() } };
  const oauth = { getClientForCompany: jest.fn() };
  const handler = { handleWebhook: jest.fn() };
  const service = new GoCardlessReconciliationService(
    prisma as never,
    oauth as never,
    handler as never,
    {} as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.contractPaymentStage.findUnique.mockResolvedValue(stage);
    prisma.contractStagePayment.findUnique.mockResolvedValue({
      ...payment,
      providerPaymentId: 'PM1',
    });
    oauth.getClientForCompany.mockResolvedValue(client);
  });

  it('links an uncertain payment found by its mandate and stage metadata', async () => {
    client.payments.all.mockReturnValue([
      {
        id: 'PM1',
        amount: '5000',
        links: { mandate: 'MD1' },
        metadata: { contract_stage_id: 'stage-1' },
      },
    ]);

    await service.reconcileContractStage('stage-1', { id: 'owner-1' } as never);

    expect(client.payments.all).toHaveBeenCalledWith({
      mandate: 'MD1',
      created_at: { gte: '2026-12-19T09:59:00.000Z' },
    });
    expect(handler.handleWebhook).toHaveBeenCalledWith(
      expect.objectContaining({ links: { payment: 'PM1' } }),
    );
  });

  it('keeps an uncertain payment blocked when the provider has no match', async () => {
    client.payments.all.mockReturnValue([]);

    await expect(
      service.reconcileContractStage('stage-1', { id: 'owner-1' } as never),
    ).rejects.toThrow('reste bloqué');
    expect(prisma.contractStagePayment.update).toHaveBeenCalledWith({
      where: { id: 'local-payment' },
      data: { lastReconciledAt: expect.any(Date) as Date },
    });
    expect(handler.handleWebhook).not.toHaveBeenCalled();
  });
});
