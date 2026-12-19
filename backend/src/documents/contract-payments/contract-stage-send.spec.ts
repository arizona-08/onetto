import { ConflictException } from '@nestjs/common';
import { DocumentService } from '../document-management/document.service';

jest.mock(
  'src/Adapters/PaymentAdapters/gocardless/gocardless-oauth.service',
  () => ({ GoCardlessOAuthService: class {} }),
);

describe('numbering and delivery of a contract stage invoice', () => {
  const invoice = {
    id: 'invoice-1',
    companyId: 'company-1',
    type: 'INVOICE',
    invoiceStatus: 'DRAFT',
    estimateStatus: 'ACCEPTED',
    sentAt: null,
    deliveryState: 'NOT_STARTED',
    documentNumber: null,
    versionNumber: 1,
    versionGroupId: 'group-1',
    clientName: 'Client',
    clientEmail: 'client@example.com',
    clientCountry: 'France',
    clientType: 'INDIVIDUAL',
    totalPrice: 30,
    paymentDueAt: new Date('2099-01-10'),
    contractStageInvoice: {
      kind: 'DEPOSIT',
      cancelledAt: null,
      plan: {
        cancelledAt: null,
        estimate: { documentNumber: '#DEV-2099-0001' },
        stages: [],
      },
    },
  };
  const prisma = {
    document: {
      findUniqueOrThrow: jest.fn(),
      updateMany: jest.fn(),
      update: jest.fn(),
    },
    documentNumberCounter: { upsert: jest.fn() },
    estimateNegociation: { findFirst: jest.fn(), create: jest.fn() },
    $transaction: jest.fn(),
  };
  const mail = {
    createContractStageInvoiceMail: jest
      .fn()
      .mockReturnValue({ subject: 'Facture', text: 'Facture' }),
    createEstimateMail: jest
      .fn()
      .mockReturnValue({ subject: 'Devis', text: 'Devis' }),
    sendMail: jest.fn(),
  };
  const pdf = { generate: jest.fn().mockResolvedValue(Buffer.from('%PDF')) };
  const facturX = { archive: jest.fn() };
  const service = new DocumentService(
    prisma as never,
    mail as never,
    pdf as never,
    {} as never,
    { get: jest.fn(() => 'false') } as never,
    {} as never,
    {} as never,
    facturX as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation(async (callback) =>
      callback(prisma),
    );
    prisma.document.findUniqueOrThrow.mockResolvedValue(invoice);
    prisma.document.updateMany.mockResolvedValue({ count: 1 });
    prisma.documentNumberCounter.upsert.mockResolvedValue({ lastNumber: 1 });
    prisma.estimateNegociation.findFirst.mockResolvedValue(null);
    prisma.estimateNegociation.create.mockResolvedValue({
      negociationToken: 'negociation-token',
    });
    jest.spyOn(service, 'getDocumentById').mockResolvedValue(invoice as never);
    jest.spyOn(service, 'isCompanyUser').mockResolvedValue(true);
    Object.assign(service, {
      assertCompanyCanSendDocuments: jest.fn(),
      getInvoiceCompany: jest
        .fn()
        .mockResolvedValue({ name: 'Artisan', email: 'artisan@example.com' }),
      storeDocumentPdf: jest.fn(),
      markInvoiceAsDelivered: jest.fn(),
    });
  });

  it('attributes the definitive number before generating the PDF and email', async () => {
    await service.sendDocumentToClient(invoice.id, { id: 'user-1' } as never);
    expect(prisma.documentNumberCounter.upsert).toHaveBeenCalledTimes(1);
    expect(prisma.document.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          documentNumber: null,
          invoiceStatus: 'DRAFT',
        }),
        data: expect.objectContaining({
          documentNumber: expect.stringMatching(/^#FACT-\d{4}-0001$/),
          invoiceStatus: 'PENDING',
        }),
      }),
    );
    expect(pdf.generate).toHaveBeenCalledWith(
      expect.objectContaining({
        documentNumber: expect.stringMatching(/^#FACT-\d{4}-0001$/),
      }),
    );
    expect(mail.sendMail).toHaveBeenCalledTimes(1);
  });

  it('archives and attaches the issued estimate PDF to the client email', async () => {
    const estimate = {
      ...invoice,
      id: 'estimate-1',
      type: 'ESTIMATE',
      estimateStatus: 'DRAFT',
      contractStageInvoice: null,
    };
    const pdfBuffer = Buffer.from('%PDF-estimate');
    prisma.document.findUniqueOrThrow.mockResolvedValue(estimate);
    jest.spyOn(service, 'getDocumentById').mockResolvedValue(estimate as never);
    pdf.generate.mockResolvedValueOnce(pdfBuffer);

    await service.sendDocumentToClient(estimate.id, { id: 'user-1' } as never);

    expect(pdf.generate).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'ESTIMATE',
        documentNumber: expect.stringMatching(/^#DEV-\d{4}-0001$/),
        company: expect.objectContaining({ name: 'Artisan' }),
      }),
    );
    expect(service['storeDocumentPdf']).toHaveBeenCalledWith(
      estimate.id,
      estimate.companyId,
      pdfBuffer,
    );
    expect(mail.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: estimate.clientEmail,
        attachments: [
          expect.objectContaining({
            filename: expect.stringMatching(/^devis-DEV\d{4}0001\.pdf$/),
            content: pdfBuffer,
            contentType: 'application/pdf',
          }),
        ],
      }),
    );
    expect(facturX.archive).not.toHaveBeenCalled();
  });

  it('rolls back the counter when the issue claim loses a race', async () => {
    prisma.document.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(
      service.sendDocumentToClient(invoice.id, { id: 'user-1' } as never),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(mail.sendMail).not.toHaveBeenCalled();
  });

  it('keeps the number and permits a retry when PDF generation fails', async () => {
    pdf.generate.mockRejectedValueOnce(new Error('PDF failed'));
    const consoleError = jest.spyOn(console, 'error').mockImplementation();
    await expect(
      service.sendDocumentToClient(invoice.id, { id: 'user-1' } as never),
    ).rejects.toThrow();
    consoleError.mockRestore();
    expect(prisma.document.updateMany).toHaveBeenLastCalledWith({
      where: { id: invoice.id, deliveryState: 'IN_PROGRESS' },
      data: { deliveryState: 'FAILED' },
    });
    expect(mail.sendMail).not.toHaveBeenCalled();
  });

  it('marks an uncertain email outcome without renumbering', async () => {
    mail.sendMail.mockRejectedValueOnce(new Error('timeout'));
    const consoleError = jest.spyOn(console, 'error').mockImplementation();
    await expect(
      service.sendDocumentToClient(invoice.id, { id: 'user-1' } as never),
    ).rejects.toBeInstanceOf(ConflictException);
    consoleError.mockRestore();
    expect(prisma.document.updateMany).toHaveBeenLastCalledWith({
      where: { id: invoice.id, deliveryState: 'IN_PROGRESS' },
      data: { deliveryState: 'UNCERTAIN' },
    });
  });
});
