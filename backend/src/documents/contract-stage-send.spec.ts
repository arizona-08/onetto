import { ConflictException } from '@nestjs/common';
import { DocumentService } from './document.service';

jest.mock(
  'src/Adapters/PaymentAdapters/gocardless/gocardless-oauth.service',
  () => ({
    GoCardlessOAuthService: class {},
  }),
);

describe('contract stage invoice send claim', () => {
  const invoice = {
    id: 'invoice-1',
    companyId: 'company-1',
    type: 'INVOICE',
    invoiceStatus: 'DRAFT',
    sentAt: null,
    documentNumber: '#FACT-2099-0010',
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
  const prisma = { document: { updateMany: jest.fn() } };
  const mail = {
    createContractStageInvoiceMail: jest
      .fn()
      .mockReturnValue({ subject: 'Facture', text: 'Facture' }),
    sendMail: jest.fn(),
  };
  const pdf = { generate: jest.fn().mockResolvedValue(Buffer.from('%PDF')) };
  const facturX = { archive: jest.fn() };
  const company = { name: 'Artisan', email: 'artisan@example.com' };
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
    jest.spyOn(service, 'getDocumentById').mockResolvedValue(invoice as never);
    jest.spyOn(service, 'isCompanyUser').mockResolvedValue(true);
    Object.assign(service, {
      assertCompanyCanSendDocuments: jest.fn(),
      getInvoiceCompany: jest.fn().mockResolvedValue(company),
      storeDocumentPdf: jest.fn(),
      markInvoiceAsDelivered: jest.fn(),
    });
    prisma.document.updateMany.mockResolvedValue({ count: 1 });
    pdf.generate.mockResolvedValue(Buffer.from('%PDF'));
    mail.createContractStageInvoiceMail.mockReturnValue({
      subject: 'Facture',
      text: 'Facture',
    });
  });

  it('claims a draft before sending it', async () => {
    await service.sendDocumentToClient(invoice.id, { id: 'user-1' } as never);
    expect(prisma.document.updateMany).toHaveBeenCalledWith({
      where: { id: invoice.id, invoiceStatus: 'DRAFT', sentAt: null },
      data: { sentAt: expect.any(Date) as Date },
    });
    expect(mail.sendMail).toHaveBeenCalledTimes(1);
  });

  it('blocks a concurrent send when another request claimed the draft', async () => {
    prisma.document.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      service.sendDocumentToClient(invoice.id, { id: 'user-1' } as never),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(mail.sendMail).not.toHaveBeenCalled();
  });

  it('releases the claim if PDF generation fails before any email attempt', async () => {
    pdf.generate.mockRejectedValue(new Error('PDF failed'));
    const consoleError = jest.spyOn(console, 'error').mockImplementation();
    await expect(
      service.sendDocumentToClient(invoice.id, { id: 'user-1' } as never),
    ).rejects.toThrow();
    consoleError.mockRestore();
    expect(prisma.document.updateMany).toHaveBeenCalledTimes(2);
    expect(prisma.document.updateMany).toHaveBeenLastCalledWith({
      where: {
        id: invoice.id,
        invoiceStatus: 'DRAFT',
        sentAt: expect.any(Date) as Date,
      },
      data: { sentAt: null },
    });
    expect(mail.sendMail).not.toHaveBeenCalled();
  });

  it('keeps the claim when the email outcome is uncertain', async () => {
    mail.sendMail.mockRejectedValue(new Error('timeout'));
    const consoleError = jest.spyOn(console, 'error').mockImplementation();
    await expect(
      service.sendDocumentToClient(invoice.id, { id: 'user-1' } as never),
    ).rejects.toBeInstanceOf(ConflictException);
    consoleError.mockRestore();
    expect(prisma.document.updateMany).toHaveBeenCalledTimes(1);
  });
});
