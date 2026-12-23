import { ProjectDetailsService } from './project-details.service';

describe('ProjectDetailsService', () => {
  const project = {
    id: 'project-1',
    companyId: 'company-1',
    title: 'Cuisine',
    createdAt: new Date(),
    cancelledAt: null,
    plan: {
      totalAmountInCents: 10000,
      cancelledAt: null,
      mandateStatus: 'ACTIVE',
      estimate: {
        id: 'quote-1',
        documentNumber: 'DEV-1',
        versionNumber: 1,
        clientName: 'Cliente',
        clientEmail: 'client@example.com',
        estimateStatus: 'ACCEPTED',
      },
      stages: [
        {
          id: 'stage-1',
          sequence: 1,
          kind: 'DEPOSIT',
          percentage: 40,
          amountInCents: 4000,
          completedAt: new Date(),
          cancelledAt: null,
          triggerCondition: 'Début',
          invoice: null,
          payment: null,
        },
        {
          id: 'stage-2',
          sequence: 2,
          kind: 'BALANCE',
          percentage: 60,
          amountInCents: 6000,
          completedAt: new Date(),
          cancelledAt: null,
          triggerCondition: 'Livraison',
          invoice: null,
          payment: null,
        },
      ],
    },
  };
  const prisma = { project: { findFirst: jest.fn(), updateMany: jest.fn() } };
  const access = { activeCompany: jest.fn() };
  const service = new ProjectDetailsService(prisma as never, access as never);

  beforeEach(() => {
    jest.clearAllMocks();
    access.activeCompany.mockResolvedValue({
      id: 'company-1',
      status: 'ACTIVE',
      canManage: true,
    });
    prisma.project.findFirst.mockResolvedValue(project);
    prisma.project.updateMany.mockResolvedValue({ count: 1 });
  });

  it('does not offer the next payment before the previous invoice has been issued', async () => {
    const result = await service.get('project-1', { id: 'owner-1' } as never);
    expect(result.stages.map((stage) => stage.canReopen)).toEqual([
      false,
      true,
    ]);
    expect(result.stages[0].canIssueAndCharge).toBe(true);
    expect(result.stages[1].canIssueAndCharge).toBe(false);
  });

  it('does not offer the balance while the prior deposit is unpaid', async () => {
    prisma.project.findFirst.mockResolvedValue({
      ...project,
      plan: {
        ...project.plan,
        stages: [
          {
            ...project.plan.stages[0],
            invoice: { id: 'invoice-1', invoiceStatus: 'PENDING' },
          },
          project.plan.stages[1],
        ],
      },
    });
    const result = await service.get('project-1', { id: 'owner-1' } as never);
    expect(result.stages[1].earlierUnpaidInCents).toBe(4000);
    expect(result.stages[1].canIssueAndCharge).toBe(false);
  });

  it('isolates projects by the active company', async () => {
    await service.get('project-1', { id: 'owner-1' } as never);
    expect(prisma.project.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'project-1', companyId: 'company-1' },
      }),
    );
  });

  it('renames a project within the managed company', async () => {
    await expect(
      service.rename('project-1', '  Nouvelle cuisine  ', {
        id: 'owner-1',
      } as never),
    ).resolves.toEqual({ id: 'project-1', title: 'Nouvelle cuisine' });
    expect(access.activeCompany).toHaveBeenCalledWith({ id: 'owner-1' }, true);
    expect(prisma.project.updateMany).toHaveBeenCalledWith({
      where: { id: 'project-1', companyId: 'company-1' },
      data: { title: 'Nouvelle cuisine' },
    });
  });

  it('rejects a blank name and a project outside the active company', async () => {
    await expect(
      service.rename('project-1', '   ', { id: 'owner-1' } as never),
    ).rejects.toThrow(
      'Le nom du projet doit contenir entre 1 et 120 caractères.',
    );
    expect(prisma.project.updateMany).not.toHaveBeenCalled();

    prisma.project.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      service.rename('other-project', 'Cuisine', { id: 'owner-1' } as never),
    ).rejects.toThrow('Projet introuvable.');
  });
});
