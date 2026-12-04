import { BadRequestException } from '@nestjs/common';
import { CompaniesService } from './companies.service';

describe('catalogue des services : prix et TVA', () => {
  const prisma = {
    companyService: {
      create: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
    },
  };
  const service = new CompaniesService(
    prisma as never,
    {} as never,
    {} as never,
  );
  const validService = {
    name: 'Prestation',
    description: 'Conseil',
    unitPrice: 100,
    unit: 'heure',
    taxRate: 20,
    category: 'Conseil',
    itemType: 'SERVICES' as const,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    Object.assign(service, {
      getActiveCompanyIdForUser: jest.fn().mockResolvedValue('company-1'),
      ensureCompanyCatalogIsEditable: jest.fn(),
    });
    prisma.companyService.findFirst.mockResolvedValue({
      id: 'service-1',
      companyId: 'company-1',
      ...validService,
    });
  });

  it.each([
    ['prix unitaire', { unitPrice: -1 }],
    ['TVA', { taxRate: -1 }],
  ])('refuse la création avec %s négatif', async (_label, invalidValue) => {
    await expect(
      service.createActiveCompanyService('user-1', {
        ...validService,
        ...invalidValue,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.companyService.create).not.toHaveBeenCalled();
  });

  it.each([
    ['prix unitaire', { unitPrice: -0.01 }],
    ['TVA', { taxRate: -0.01 }],
  ])('refuse la modification avec %s négatif', async (_label, invalidValue) => {
    await expect(
      service.updateActiveCompanyService('user-1', 'service-1', invalidValue),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.companyService.update).not.toHaveBeenCalled();
  });
});
