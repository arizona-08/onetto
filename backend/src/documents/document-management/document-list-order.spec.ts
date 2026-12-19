import { DocumentService } from './document.service';

jest.mock('src/Adapters/PaymentAdapters/payment.service', () => ({
  PaymentService: class {},
}));
jest.mock(
  'src/Adapters/PaymentAdapters/gocardless/gocardless-provider.service',
  () => ({ GoCardlessProviderService: class {} }),
);
jest.mock(
  'src/Adapters/PaymentAdapters/gocardless/gocardless-instalment-retry.service',
  () => ({ GoCardlessInstalmentRetryService: class {} }),
);

describe('document list order', () => {
  const prisma = {
    document: {
      count: jest.fn(),
      findMany: jest.fn(),
    },
  };
  const service = new DocumentService(
    prisma as never,
    {} as never,
    {} as never,
    {} as never,
    { get: () => '' } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    Object.assign(service, {
      getActiveCompanyId: jest.fn().mockResolvedValue('company-1'),
    });
    prisma.document.count.mockResolvedValue(12);
    prisma.document.findMany.mockResolvedValue([]);
  });

  it('orders issued invoices by issue time before paginating', async () => {
    await service.getDocumentsByUser({} as never, false, 'INVOICE', undefined, 2, 5);

    expect(prisma.document.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [
          { sentAt: { sort: 'desc', nulls: 'last' } },
          { createdAt: 'desc' },
          { id: 'desc' },
        ],
        skip: 5,
        take: 5,
      }),
    );
  });

  it('uses the same order when loading all documents for search', async () => {
    await service.getDocumentsByUser({} as never, false);

    expect(prisma.document.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [
          { sentAt: { sort: 'desc', nulls: 'last' } },
          { createdAt: 'desc' },
          { id: 'desc' },
        ],
      }),
    );
  });
});
