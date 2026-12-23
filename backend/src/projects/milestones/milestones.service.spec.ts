import { MilestonesService } from './milestones.service';

describe('MilestonesService', () => {
  const stage = {
    id: 'stage-2',
    planId: 'plan-1',
    sequence: 2,
    completedAt: null,
    cancelledAt: null,
    plan: {
      acceptedAt: new Date(),
      cancelledAt: null,
      project: { cancelledAt: null },
      estimate: { estimateStatus: 'ACCEPTED' },
    },
  };
  const tx = {
    $queryRaw: jest.fn(),
    contractPaymentStage: { findFirst: jest.fn(), update: jest.fn() },
  };
  const prisma = {
    $transaction: jest.fn((work: (client: typeof tx) => Promise<unknown>) =>
      work(tx),
    ),
  };
  const access = { activeCompany: jest.fn() };
  const service = new MilestonesService(prisma as never, access as never);
  const user = { id: 'owner-1', lastConnectedCompanyId: 'company-1' } as never;

  beforeEach(() => {
    jest.clearAllMocks();
    tx.contractPaymentStage.findFirst.mockReset();
    access.activeCompany.mockResolvedValue({
      id: 'company-1',
      status: 'ACTIVE',
      canManage: true,
    });
    tx.$queryRaw.mockResolvedValue([{ id: 'stage-2' }]);
    tx.contractPaymentStage.findFirst
      .mockResolvedValueOnce(stage)
      .mockResolvedValueOnce(null);
  });

  it('records completion after previous steps are complete', async () => {
    await expect(
      service.complete('project-1', 'stage-2', user),
    ).resolves.toMatchObject({ alreadyCompleted: false });
    expect(tx.contractPaymentStage.update).toHaveBeenCalledWith({
      where: { id: 'stage-2' },
      data: {
        completedAt: expect.any(Date) as Date,
        completedByUserId: 'owner-1',
      },
    });
  });

  it('rejects completing a stage before its predecessors', async () => {
    tx.contractPaymentStage.findFirst
      .mockReset()
      .mockResolvedValueOnce(stage)
      .mockResolvedValueOnce({ id: 'stage-1' });
    await expect(
      service.complete('project-1', 'stage-2', user),
    ).rejects.toThrow('étapes précédentes');
    expect(tx.contractPaymentStage.update).not.toHaveBeenCalled();
  });

  it('does not perform the transaction for a user without management access', async () => {
    access.activeCompany.mockRejectedValue(new Error('forbidden'));
    await expect(
      service.complete('project-1', 'stage-2', user),
    ).rejects.toThrow('forbidden');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('returns the original completion date on repeated requests', async () => {
    const completedAt = new Date('2026-12-19T10:00:00Z');
    tx.contractPaymentStage.findFirst
      .mockReset()
      .mockResolvedValueOnce({ ...stage, completedAt });
    await expect(
      service.complete('project-1', 'stage-2', user),
    ).resolves.toEqual({
      completedAt,
      alreadyCompleted: true,
    });
    expect(tx.contractPaymentStage.update).not.toHaveBeenCalled();
  });

  describe('reopen', () => {
    const finished = { ...stage, completedAt: new Date() };
    const reopen = () => service.reopen('project-1', 'stage-2', user);

    it('clears only the completion date and author', async () => {
      tx.contractPaymentStage.findFirst
        .mockReset()
        .mockResolvedValueOnce(finished)
        .mockResolvedValueOnce(null);
      await expect(reopen()).resolves.toEqual({ completedAt: null });
      expect(access.activeCompany).toHaveBeenCalledWith(user, true);
      expect(tx.contractPaymentStage.update).toHaveBeenCalledWith({
        where: { id: stage.id },
        data: { completedAt: null, completedByUserId: null },
      });
    });

    it('ignores repeated requests', async () => {
      await expect(reopen()).resolves.toEqual({ completedAt: null });
      expect(tx.contractPaymentStage.update).not.toHaveBeenCalled();
    });

    it.each([
      { invoiceId: 'invoice' },
      { payment: { id: 'payment' } },
      { cancelledAt: new Date() },
    ])('protects stages with %j', async (patch) => {
      tx.contractPaymentStage.findFirst
        .mockReset()
        .mockResolvedValueOnce({ ...finished, ...patch });
      await expect(reopen()).rejects.toThrow();
      expect(tx.contractPaymentStage.update).not.toHaveBeenCalled();
    });

    it('requires reopening later completed stages first', async () => {
      tx.contractPaymentStage.findFirst
        .mockReset()
        .mockResolvedValueOnce(finished)
        .mockResolvedValueOnce({ id: 'stage-3' });
      await expect(reopen()).rejects.toThrow('dernière étape');
      expect(tx.contractPaymentStage.update).not.toHaveBeenCalled();
    });

    it('denies users without management access', async () => {
      access.activeCompany.mockRejectedValueOnce(new Error('forbidden'));
      await expect(reopen()).rejects.toThrow('forbidden');
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });
});
