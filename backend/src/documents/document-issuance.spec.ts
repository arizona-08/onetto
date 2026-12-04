import { ConflictException } from '@nestjs/common';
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

describe('definitive document numbering', () => {
  const document = {
    id: 'document-1',
    companyId: 'company-1',
    type: 'INVOICE' as const,
    invoiceStatus: 'DRAFT',
    estimateStatus: 'DRAFT',
    deliveryState: 'NOT_STARTED',
    documentNumber: null,
    sentAt: null,
    versionNumber: 1,
    versionGroupId: 'group-1',
  };
  const tx = {
    document: {
      findUniqueOrThrow: jest.fn(),
      findFirst: jest.fn(),
      updateMany: jest.fn(),
      deleteMany: jest.fn(),
      update: jest.fn(),
    },
    documentNumberCounter: { upsert: jest.fn() },
  };
  const prisma = { $transaction: jest.fn() };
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
  const issue = (
    current: Pick<
      typeof document,
      'id' | 'companyId' | 'type' | 'versionNumber' | 'versionGroupId'
    >,
  ) => service['issueDocument'](current);

  beforeEach(() => {
    jest.clearAllMocks();
    tx.document.findUniqueOrThrow.mockResolvedValue(document);
    tx.document.updateMany.mockResolvedValue({ count: 1 });
    tx.documentNumberCounter.upsert.mockResolvedValue({ lastNumber: 1 });
    prisma.$transaction.mockImplementation(async (callback) => callback(tx));
  });

  it('numbers the first invoice in the company-year series inside the issue transaction', async () => {
    const result = await issue(document);
    expect(result.documentNumber).toMatch(/^#FACT-\d{4}-0001$/);
    expect(tx.documentNumberCounter.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          companyId_type_year: expect.objectContaining({
            companyId: 'company-1',
            type: 'INVOICE',
          }),
        },
        update: { lastNumber: { increment: 1 } },
      }),
    );
    expect(tx.document.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          documentNumber: result.documentNumber,
          invoiceStatus: 'PENDING',
          sentAt: result.sentAt,
        }),
      }),
    );
  });

  it('uses an independent estimate counter', async () => {
    tx.document.findUniqueOrThrow.mockResolvedValueOnce({
      ...document,
      type: 'ESTIMATE',
    });
    const result = await issue({ ...document, type: 'ESTIMATE' });
    expect(result.documentNumber).toMatch(/^#DEV-\d{4}-0001$/);
    expect(tx.documentNumberCounter.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          companyId_type_year: expect.objectContaining({ type: 'ESTIMATE' }),
        },
      }),
    );
  });

  it('reuses the issued reference for a revised estimate without consuming another number', async () => {
    const revised = { ...document, type: 'ESTIMATE', versionNumber: 2 };
    tx.document.findUniqueOrThrow.mockResolvedValueOnce(revised);
    tx.document.findFirst.mockResolvedValueOnce({
      documentNumber: '#DEV-2026-0012',
    });
    const result = await issue({
      ...document,
      type: 'ESTIMATE',
      versionNumber: 2,
    });
    expect(result.documentNumber).toBe('#DEV-2026-0012');
    expect(tx.documentNumberCounter.upsert).not.toHaveBeenCalled();
  });

  it('retries a failed delivery with the original number', async () => {
    tx.document.findUniqueOrThrow.mockResolvedValueOnce({
      ...document,
      invoiceStatus: 'PENDING',
      deliveryState: 'FAILED',
      documentNumber: '#FACT-2026-0003',
      sentAt: new Date('2026-12-01'),
    });
    const result = await issue(document);
    expect(result.documentNumber).toBe('#FACT-2026-0003');
    expect(tx.documentNumberCounter.upsert).not.toHaveBeenCalled();
  });

  it('rejects a second issue claim, rolling back the transaction and counter increment', async () => {
    tx.document.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(issue(document)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.documentNumberCounter.upsert).toHaveBeenCalledTimes(1);
  });

  it('deletes an unnumbered revised draft and restores the previous estimate version', async () => {
    Object.assign(service, {
      getActiveCompanyId: jest.fn().mockResolvedValue('company-1'),
    });
    tx.document.findFirst
      .mockResolvedValueOnce({
        ...document,
        type: 'ESTIMATE',
        versionNumber: 2,
        contractStageInvoice: null,
      })
      .mockResolvedValueOnce({ id: 'previous-estimate' });
    tx.document.deleteMany.mockResolvedValueOnce({ count: 1 });

    await service.deleteDraftDocument('document-1', {} as never);

    expect(tx.document.deleteMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        documentNumber: null,
        sentAt: null,
      }),
    });
    expect(tx.document.update).toHaveBeenCalledWith({
      where: { id: 'previous-estimate' },
      data: { isLastVersion: true },
    });
    expect(tx.documentNumberCounter.upsert).not.toHaveBeenCalled();
  });
});
