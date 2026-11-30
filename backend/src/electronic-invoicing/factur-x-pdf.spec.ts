import { FacturXService } from './factur-x.service';

describe('Factur-X PDF appearance', () => {
  it('envoie au convertisseur le PDF commun avec le logo de l’émetteur', async () => {
    const invoice = {
      id: 'invoice-1',
      type: 'INVOICE',
      documentNumber: '#FACT-2026-0036',
      sentAt: new Date('2026-11-25'),
      facturXArchiveKey: null,
      facturXContent: null,
      company: {
        id: 'company-1',
        logo: {
          s3Key: 'companies/company-1/logos/logo.svg',
          contentType: 'image/svg+xml',
        },
      },
      services: [],
      contractStageInvoice: null,
    };
    const pdfBytes = Buffer.from('%PDF-1.7\nOnetto presentation');
    const convertedBytes = Buffer.from('%PDF-1.7\nFactur-X');
    const prisma = {
      document: { findFirst: jest.fn().mockResolvedValue(invoice) },
    };
    const pdf = { generate: jest.fn().mockResolvedValue(pdfBytes) };
    const service = new FacturXService(
      prisma as never,
      pdf as never,
      {} as never,
      {} as never,
    );
    Reflect.set(service, 'toEn16931', jest.fn().mockReturnValue({}));
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(new Uint8Array(convertedBytes)));

    try {
      const result = await service.generate('invoice-1', {
        id: 'user-1',
      } as never);

      expect(result).toEqual(convertedBytes);
      expect(pdf.generate).toHaveBeenCalledWith(
        expect.objectContaining({ company: invoice.company }),
      );
      const form = fetchSpy.mock.calls[0]?.[1]?.body as FormData;
      const pdfPart = form.get('pdf');
      expect(pdfPart).toBeInstanceOf(Blob);
      expect(Buffer.from(await (pdfPart as Blob).arrayBuffer())).toEqual(
        pdfBytes,
      );
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
