import { finalizePendingContractAcceptance } from './contract-acceptance';

describe('finalizePendingContractAcceptance', () => {
  const tx = {
    $queryRaw: jest.fn(),
    contractPaymentPlan: { findUnique: jest.fn(), updateMany: jest.fn() },
    estimateNegociation: { findFirst: jest.fn(), updateMany: jest.fn() },
    document: { updateMany: jest.fn() },
    project: { upsert: jest.fn() },
  };
  const prisma = {
    $transaction: jest.fn((work: (client: typeof tx) => Promise<unknown>) =>
      work(tx),
    ),
  };
  const notifications = { notifyCompany: jest.fn() };

  const now = new Date('2026-03-05T12:00:00Z');
  afterEach(() => {
    jest.useRealTimers();
  });

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(now);
    jest.clearAllMocks();
    tx.$queryRaw.mockResolvedValue([{ id: 'negotiation-1' }]);
    tx.contractPaymentPlan.findUnique.mockResolvedValue({
      id: 'plan-1',
      estimateId: 'estimate-1',
      acceptanceRequestedAt: new Date(),
      acceptedAt: null,
      cancelledAt: null,
      providerBillingRequestId: 'BRQ1',
      providerMandateId: 'MD1',
      estimate: {
        companyId: 'company-1',
        documentNumber: 'DEV-1',
        estimateStatus: 'SENT',
        isLastVersion: true,
        company: { status: 'ACTIVE' },
      },
    });
    tx.estimateNegociation.findFirst.mockResolvedValue({ id: 'negotiation-1' });
    tx.contractPaymentPlan.updateMany.mockResolvedValue({ count: 1 });
    tx.document.updateMany.mockResolvedValue({ count: 1 });
    tx.estimateNegociation.updateMany.mockResolvedValue({ count: 1 });
  });

  it('accepts the estimate only after a mandate has been recorded', async () => {
    tx.contractPaymentPlan.findUnique
      .mockResolvedValueOnce({
        id: 'plan-1',
        estimateId: 'estimate-1',
        acceptanceRequestedAt: new Date(),
        acceptedAt: null,
        cancelledAt: null,
        providerBillingRequestId: 'BRQ1',
        providerMandateId: 'MD1',
        estimate: {
          companyId: 'company-1',
          documentNumber: 'DEV-1',
          estimateStatus: 'SENT',
          isLastVersion: true,
          company: { status: 'ACTIVE' },
        },
      })
      .mockResolvedValueOnce({
        acceptedAt: new Date(),
        cancelledAt: null,
        totalAmountInCents: 10000,
        stages: [
          {
            id: 'stage-1',
            kind: 'DEPOSIT',
            sequence: 1,
            percentage: 40,
            amountInCents: 4000,
          },
          {
            id: 'stage-2',
            kind: 'BALANCE',
            sequence: 2,
            percentage: 60,
            amountInCents: 6000,
          },
        ],
        estimate: {
          companyId: 'company-1',
          type: 'ESTIMATE',
          estimateStatus: 'ACCEPTED',
          documentNumber: 'DEV-1',
          clientName: 'Marie Dupont',
        },
      });
    await expect(
      finalizePendingContractAcceptance(
        prisma as never,
        notifications as never,
        'plan-1',
      ),
    ).resolves.toBe(true);
    expect(tx.contractPaymentPlan.updateMany).toHaveBeenCalledWith({
      where: { id: 'plan-1', acceptedAt: null, cancelledAt: null },
      data: { acceptedAt: now },
    });
    expect(tx.document.updateMany).toHaveBeenCalledWith({
      where: { id: 'estimate-1', estimateStatus: 'SENT' },
      data: { estimateStatus: 'ACCEPTED' },
    });
    expect(tx.estimateNegociation.updateMany).toHaveBeenCalledWith({
      where: { id: 'negotiation-1', status: 'PENDING' },
      data: { status: 'ACCEPTED' },
    });
    expect(notifications.notifyCompany).toHaveBeenCalledTimes(1);
    expect(tx.project.upsert).toHaveBeenCalledWith({
      where: { planId: 'plan-1' },
      create: {
        planId: 'plan-1',
        companyId: 'company-1',
        title: 'Projet pour Marie Dupont du 05/03/2026',
        createdAt: now,
      },
      update: {},
    });
  });

  it('keeps the estimate sent while the mandate is absent', async () => {
    tx.contractPaymentPlan.findUnique.mockResolvedValueOnce({
      id: 'plan-1',
      acceptanceRequestedAt: new Date(),
      acceptedAt: null,
      providerBillingRequestId: 'BRQ1',
      providerMandateId: null,
      estimate: {
        estimateStatus: 'SENT',
        isLastVersion: true,
        company: { status: 'ACTIVE' },
      },
    });
    await expect(
      finalizePendingContractAcceptance(
        prisma as never,
        notifications as never,
        'plan-1',
      ),
    ).resolves.toBe(false);
    expect(tx.document.updateMany).not.toHaveBeenCalled();
    expect(notifications.notifyCompany).not.toHaveBeenCalled();
  });

  it('does not accept a cancelled contract even after a late authorisation', async () => {
    tx.contractPaymentPlan.findUnique.mockResolvedValueOnce({
      id: 'plan-1',
      acceptanceRequestedAt: new Date(),
      acceptedAt: null,
      cancelledAt: new Date(),
      providerBillingRequestId: 'BRQ1',
      providerMandateId: 'MD1',
      estimate: {
        estimateStatus: 'SENT',
        isLastVersion: true,
        company: { status: 'ACTIVE' },
      },
    });
    await expect(
      finalizePendingContractAcceptance(
        prisma as never,
        notifications as never,
        'plan-1',
      ),
    ).resolves.toBe(false);
    expect(tx.document.updateMany).not.toHaveBeenCalled();
  });
});
