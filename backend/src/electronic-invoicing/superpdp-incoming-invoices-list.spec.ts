import { SuperPdpIncomingInvoicesController } from './superpdp-incoming-invoices.controller';

describe('SuperPdpIncomingInvoicesController list', () => {
  const prisma = {
    company: { findFirst: jest.fn() },
    receivedElectronicInvoice: { count: jest.fn(), findMany: jest.fn() },
  };
  const controller = new SuperPdpIncomingInvoicesController(
    prisma as never,
    {} as never,
  );

  it('filtre les factures fournisseurs avant de paginer', async () => {
    prisma.company.findFirst.mockResolvedValue({ id: 'company-1' });
    prisma.receivedElectronicInvoice.count.mockResolvedValue(24);
    prisma.receivedElectronicInvoice.findMany.mockResolvedValue([
      { id: 'invoice-1' },
    ]);

    const result = await controller.list(
      'company-1',
      { user: { id: 'user-1' } } as never,
      'Tricatel',
      '2',
    );

    expect(result.pagination).toEqual({
      page: 2,
      pageSize: 10,
      total: 24,
      totalPages: 3,
    });
    expect(prisma.receivedElectronicInvoice.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 10,
        take: 10,
        where: {
          companyId: 'company-1',
          OR: [
            { supplierName: { contains: 'Tricatel', mode: 'insensitive' } },
            { invoiceNumber: { contains: 'Tricatel', mode: 'insensitive' } },
          ],
        },
      }),
    );
  });
});
