import { UnauthorizedException } from '@nestjs/common';
import { ArchiveListService } from './archive-list.service';

describe('ArchiveListService', () => {
  const prisma = {
    company: { findFirst: jest.fn() },
    document: { count: jest.fn() },
    receivedElectronicInvoice: { count: jest.fn() },
    $queryRaw: jest.fn(),
  };
  const service = new ArchiveListService(prisma as never);

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.company.findFirst.mockResolvedValue({ id: 'company-1' });
    prisma.document.count.mockResolvedValue(13);
    prisma.receivedElectronicInvoice.count.mockResolvedValue(8);
    prisma.$queryRaw.mockResolvedValue([{ id: 'archive-1' }]);
  });

  it('pagine la réunion des deux sources après filtrage, sans plafond de 100 archives', async () => {
    const result = await service.list(
      'company-1',
      'user-1',
      '  facture  ',
      '2',
    );

    expect(result.pagination).toEqual({
      page: 2,
      pageSize: 10,
      total: 21,
      totalPages: 3,
    });
    expect(result.items).toEqual([{ id: 'archive-1' }]);
    const issuedCalls = prisma.document.count.mock.calls as unknown as Array<
      [{ where: { OR: Array<{ documentNumber: { contains: string } }> } }]
    >;
    const receivedCalls = prisma.receivedElectronicInvoice.count.mock
      .calls as unknown as Array<
      [{ where: { OR: Array<{ invoiceNumber: { contains: string } }> } }]
    >;
    const rawCalls = prisma.$queryRaw.mock.calls as unknown as Array<
      [{ values: unknown[] }]
    >;
    expect(issuedCalls[0][0].where.OR[0].documentNumber.contains).toBe(
      'facture',
    );
    expect(receivedCalls[0][0].where.OR[0].invoiceNumber.contains).toBe(
      'facture',
    );
    expect(rawCalls[0][0].values).toContain(10); // Offset for page 2.
    expect(rawCalls[0][0].values).toContain('facture');
  });

  it('refuse la liste avant toute lecture si l’entreprise est inaccessible', async () => {
    prisma.company.findFirst.mockResolvedValue(null);
    await expect(service.list('company-1', 'user-1')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(prisma.document.count).not.toHaveBeenCalled();
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });
});
