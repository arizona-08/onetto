jest.mock('src/documents/contract-payments/contract-payment.service', () => ({
  ContractPaymentService: class {},
}));

import { MilestoneExecutionService } from './milestone-execution.service';

describe('MilestoneExecutionService', () => {
  const details = { get: jest.fn() };
  const contracts = { issueAndChargeStage: jest.fn() };
  const service = new MilestoneExecutionService(
    details as never,
    contracts as never,
  );
  const user = { id: 'owner-1' } as never;
  const stage = {
    id: 'stage-2',
    completedAt: new Date(),
    earlierUnpaidInCents: 4000,
    canIssueAndCharge: true,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    details.get.mockResolvedValue({ canManage: true, stages: [stage] });
    contracts.issueAndChargeStage.mockResolvedValue({
      invoiceId: 'invoice-2',
      providerPaymentId: 'PM2',
    });
  });

  it('requires explicit acknowledgement of earlier unpaid deposits', async () => {
    await expect(
      service.execute('project-1', 'stage-2', user, false),
    ).rejects.toThrow('Confirmez explicitement');
    expect(contracts.issueAndChargeStage).not.toHaveBeenCalled();
  });

  it('orchestrates the existing invoice and payment service after confirmation', async () => {
    await expect(
      service.execute('project-1', 'stage-2', user, true),
    ).resolves.toMatchObject({ invoiceId: 'invoice-2' });
    expect(contracts.issueAndChargeStage).toHaveBeenCalledWith(
      'stage-2',
      user,
      true,
    );
  });

  it('does not issue a stage whose work is unfinished', async () => {
    details.get.mockResolvedValue({
      canManage: true,
      stages: [{ ...stage, completedAt: null }],
    });
    await expect(
      service.execute('project-1', 'stage-2', user, true),
    ).rejects.toThrow('Marquez cette étape');
    expect(contracts.issueAndChargeStage).not.toHaveBeenCalled();
  });
});
