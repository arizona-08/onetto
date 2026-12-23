import { ensureProjectForAcceptedPlan } from './project-creation.service';

describe('ensureProjectForAcceptedPlan', () => {
  const plan = {
    acceptedAt: new Date(),
    cancelledAt: null,
    totalAmountInCents: 10000,
    stages: [
      {
        id: 's1',
        sequence: 1,
        kind: 'DEPOSIT',
        percentage: 40,
        amountInCents: 4000,
      },
      {
        id: 's2',
        sequence: 2,
        kind: 'BALANCE',
        percentage: 60,
        amountInCents: 6000,
      },
    ],
    estimate: {
      companyId: 'company-1',
      type: 'ESTIMATE',
      estimateStatus: 'ACCEPTED',
      clientName: '  Marie Dupont  ',
      services: [{ description: 'Rénovation d’une cuisine' }],
    },
  };
  const tx = {
    contractPaymentPlan: { findUnique: jest.fn() },
    project: { upsert: jest.fn() },
  };

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-03-04T23:30:00Z'));
    jest.clearAllMocks();
    tx.contractPaymentPlan.findUnique.mockResolvedValue(plan);
    tx.project.upsert.mockResolvedValue({ id: 'project-1' });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('creates exactly one project per accepted plan via a unique upsert', async () => {
    await ensureProjectForAcceptedPlan(tx as never, 'plan-1');
    await ensureProjectForAcceptedPlan(tx as never, 'plan-1');
    expect(tx.project.upsert).toHaveBeenCalledTimes(2);
    expect(tx.project.upsert).toHaveBeenCalledWith({
      where: { planId: 'plan-1' },
      create: {
        planId: 'plan-1',
        companyId: 'company-1',
        title: 'Projet pour Marie Dupont du 05/03/2026',
        createdAt: new Date('2026-03-04T23:30:00Z'),
      },
      update: {},
    });
  });

  it('accepts two deposits and a balance without changing their amounts', async () => {
    tx.contractPaymentPlan.findUnique.mockResolvedValue({
      ...plan,
      stages: [
        {
          id: 's1',
          sequence: 1,
          kind: 'DEPOSIT',
          percentage: 25,
          amountInCents: 2500,
        },
        {
          id: 's2',
          sequence: 2,
          kind: 'DEPOSIT',
          percentage: 25,
          amountInCents: 2500,
        },
        {
          id: 's3',
          sequence: 3,
          kind: 'BALANCE',
          percentage: 50,
          amountInCents: 5000,
        },
      ],
    });
    await expect(
      ensureProjectForAcceptedPlan(tx as never, 'plan-1'),
    ).resolves.toEqual({ id: 'project-1' });
  });

  it('does not create a project before acceptance', async () => {
    tx.contractPaymentPlan.findUnique.mockResolvedValue({
      ...plan,
      acceptedAt: null,
    });
    await expect(
      ensureProjectForAcceptedPlan(tx as never, 'plan-1'),
    ).rejects.toThrow();
    expect(tx.project.upsert).not.toHaveBeenCalled();
  });

  it('rejects incoherent contract totals', async () => {
    tx.contractPaymentPlan.findUnique.mockResolvedValue({
      ...plan,
      totalAmountInCents: 10001,
    });
    await expect(
      ensureProjectForAcceptedPlan(tx as never, 'plan-1'),
    ).rejects.toThrow();
    expect(tx.project.upsert).not.toHaveBeenCalled();
  });
});
