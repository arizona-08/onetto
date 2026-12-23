import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PdfService } from 'src/pdf/pdf.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { S3StorageService } from 'src/storage/s3-storage.service';
import { ElectronicInvoiceValidationService } from './electronic-invoice-validation.service';
import type { User } from 'src/types/extended-request.types';

@Injectable()
export class FacturXService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pdf: PdfService,
    private readonly storage: S3StorageService,
    private readonly validator: ElectronicInvoiceValidationService,
  ) {}

  async generate(documentId: string, user: User): Promise<Buffer> {
    const document = await this.prisma.document.findFirst({
      where: {
        id: documentId,
        type: 'INVOICE',
        company: {
          status: 'ACTIVE',
          OR: [
            { ownerId: user.id },
            { companyUsers: { some: { userId: user.id } } },
          ],
        },
      },
      include: {
        company: { include: { logo: true } },
        services: true,
        contractStageInvoice: {
          include: {
            plan: {
              include: {
                estimate: { include: { services: true } },
                stages: { include: { invoice: true } },
              },
            },
          },
        },
      },
    });

    if (!document) {
      throw new NotFoundException('Facture introuvable ou accès non autorisé.');
    }

    if (!document.documentNumber) {
      throw new BadRequestException('La facture doit avoir un numéro.');
    }

    if (document.contractStageInvoice && !document.sentAt) {
      throw new BadRequestException(
        'La facture de jalon doit être émise avant la génération du Factur-X.',
      );
    }

    if (document.facturXArchiveKey) {
      return this.storage.getArchivedFacturX(
        document.facturXArchiveKey,
        document.facturXContentSha256,
      );
    }

    // Compatibility during the one-off migration: an old archive remains
    // readable until the S3 copy has been verified and its DB content cleared.
    if (document.facturXContent) {
      return Buffer.from(document.facturXContent);
    }

    const enInvoice = this.toEn16931(document);
    const pdf = await this.pdf.generate({
      ...document,
      company: document.company,
    });
    const form = new FormData();
    form.append(
      'invoice',
      new Blob([JSON.stringify(enInvoice)], { type: 'application/json' }),
      'invoice.json',
    );
    const pdfBytes = pdf.buffer.slice(
      pdf.byteOffset,
      pdf.byteOffset + pdf.byteLength,
    ) as ArrayBuffer;
    form.append(
      'pdf',
      new Blob([pdfBytes], { type: 'application/pdf' }),
      `facture-${document.documentNumber}.pdf`,
    );
    let response: Response;

    try {
      response = await fetch(
        'https://api.superpdp.tech/v1.beta/invoices/convert?from=en16931&to=factur-x',
        { method: 'POST', body: form },
      );
    } catch {
      throw new BadGatewayException(
        'Le convertisseur Factur-X SuperPDP est indisponible.',
      );
    }

    if (!response.ok) {
      const details = (await response.text()).slice(0, 1500);
      throw this.facturXRejection(document.id, response.status, details);
    }

    return Buffer.from(await response.arrayBuffer());
  }

  async archive(documentId: string, user: User): Promise<Buffer> {
    const document = await this.findInvoice(documentId, user);

    if (document.facturXArchiveKey) {
      return this.storage.getArchivedFacturX(
        document.facturXArchiveKey,
        document.facturXContentSha256,
      );
    }

    const file = document.facturXContent
      ? Buffer.from(document.facturXContent)
      : await this.generate(documentId, user);
    await this.persistArchive(document.id, document.companyId, file);
    return file;
  }

  /**
   * The Factur-X archive uses the French CIUS. Peppol endpoints commonly
   * expect the Peppol BIS Billing 3.0 profile instead, so produce UBL from
   * the same invoice data with Peppol's BT-23/BT-24 profile identifiers.
   */
  async generatePeppolUbl(documentId: string, user: User): Promise<Buffer> {
    const document = await this.prisma.document.findFirst({
      where: {
        id: documentId,
        type: 'INVOICE',
        company: {
          status: 'ACTIVE',
          OR: [
            { ownerId: user.id },
            { companyUsers: { some: { userId: user.id } } },
          ],
        },
      },
      include: {
        company: true,
        services: true,
        contractStageInvoice: {
          include: {
            plan: {
              include: {
                estimate: { include: { services: true } },
                stages: { include: { invoice: true } },
              },
            },
          },
        },
      },
    });

    if (!document) {
      throw new NotFoundException('Facture introuvable ou accès non autorisé.');
    }

    if (!document.documentNumber) {
      throw new BadRequestException('La facture doit avoir un numéro.');
    }

    if (document.contractStageInvoice && !document.sentAt) {
      throw new BadRequestException(
        'La facture de jalon doit être émise avant la génération du Factur-X.',
      );
    }

    let response: Response;

    try {
      response = await fetch(
        'https://api.superpdp.tech/v1.beta/invoices/convert?from=en16931&to=ubl',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/xml',
          },
          body: JSON.stringify(this.toEn16931(document, 'peppol')),
        },
      );
    } catch {
      throw new BadGatewayException(
        'Le convertisseur UBL Peppol SuperPDP est indisponible.',
      );
    }

    if (!response.ok) {
      const details = (await response.text()).slice(0, 1500);
      console.error('[SuperPDP] UBL Peppol conversion rejected', {
        documentId: document.id,
        status: response.status,
        details,
      });
      throw new BadGatewayException(
        'Impossible de préparer la facture électronique. Vérifiez les données de facturation et du point de réception du client.',
      );
    }

    const ubl = Buffer.from(await response.arrayBuffer());

    if (!ubl.length) {
      throw new BadGatewayException(
        `SuperPDP a retourné un UBL vide pour la facture ${document.documentNumber}.`,
      );
    }

    return ubl;
  }

  /**
   * Used only before SuperPDP has accepted an outgoing invoice. This lets us
   * repair a technical archive after a failed pre-submission validation while
   * still keeping the archive immutable once a provider invoice exists.
   */
  async regenerateForFailedB2BTransmission(
    documentId: string,
    user: User,
  ): Promise<Buffer> {
    const document = await this.prisma.document.findFirst({
      where: {
        id: documentId,
        type: 'INVOICE',
        company: {
          status: 'ACTIVE',
          OR: [
            { ownerId: user.id },
            { companyUsers: { some: { userId: user.id } } },
          ],
        },
      },
      include: {
        company: { include: { logo: true } },
        services: true,
        contractStageInvoice: {
          include: {
            plan: {
              include: {
                estimate: { include: { services: true } },
                stages: { include: { invoice: true } },
              },
            },
          },
        },
      },
    });

    if (!document) {
      throw new NotFoundException('Facture introuvable ou accès non autorisé.');
    }

    if (!document.documentNumber) {
      throw new BadRequestException('La facture doit avoir un numéro.');
    }

    if (document.contractStageInvoice && !document.sentAt) {
      throw new BadRequestException(
        'La facture de jalon doit être émise avant la génération du Factur-X.',
      );
    }

    const enInvoice = this.toEn16931(document);
    const pdf = await this.pdf.generate({
      ...document,
      company: document.company,
    });
    const form = new FormData();
    form.append(
      'invoice',
      new Blob([JSON.stringify(enInvoice)], { type: 'application/json' }),
      'invoice.json',
    );
    const pdfBytes = pdf.buffer.slice(
      pdf.byteOffset,
      pdf.byteOffset + pdf.byteLength,
    ) as ArrayBuffer;
    form.append(
      'pdf',
      new Blob([pdfBytes], { type: 'application/pdf' }),
      `facture-${document.documentNumber}.pdf`,
    );
    let response: Response;

    try {
      response = await fetch(
        'https://api.superpdp.tech/v1.beta/invoices/convert?from=en16931&to=factur-x',
        { method: 'POST', body: form },
      );
    } catch {
      throw new BadGatewayException(
        'Le convertisseur Factur-X SuperPDP est indisponible.',
      );
    }

    if (!response.ok) {
      throw this.facturXRejection(
        document.id,
        response.status,
        (await response.text()).slice(0, 1500),
      );
    }

    const file = Buffer.from(await response.arrayBuffer());
    await this.persistArchive(document.id, document.companyId, file);
    return file;
  }

  private async findInvoice(documentId: string, user: User) {
    const document = await this.prisma.document.findFirst({
      where: {
        id: documentId,
        type: 'INVOICE',
        company: {
          status: 'ACTIVE',
          OR: [
            { ownerId: user.id },
            { companyUsers: { some: { userId: user.id } } },
          ],
        },
      },
      select: {
        id: true,
        companyId: true,
        facturXArchiveKey: true,
        facturXContentSha256: true,
        facturXContent: true,
      },
    });

    if (!document) {
      throw new NotFoundException('Facture introuvable ou accès non autorisé.');
    }

    return document;
  }

  private async persistArchive(
    documentId: string,
    companyId: string,
    file: Buffer,
  ) {
    this.validator.validateFacturXPdf(file);
    const archive = await this.storage.archiveFacturX({
      companyId,
      documentId,
      content: file,
    });
    // The DB byte payload is cleared only after S3 has accepted and re-read
    // the object with the matching SHA-256 checksum.
    await this.prisma.document.update({
      where: { id: documentId },
      data: {
        facturXArchiveKey: archive.key,
        facturXContentSha256: archive.sha256,
        facturXArchiveVersion: archive.objectVersionId,
        facturXEvidenceKey: archive.evidenceKey,
        facturXGeneratedAt: new Date(),
        facturXArchivedAt: archive.archivedAt,
        facturXContent: null,
      },
    });
  }

  private facturXRejection(
    documentId: string,
    status: number,
    details: string,
  ) {
    console.error('[SuperPDP] Factur-X conversion rejected', {
      documentId,
      status,
      details,
    });
    return new BadGatewayException(
      'Impossible de générer le Factur-X. Vérifiez les coordonnées, le numéro de TVA et l’adresse du client, ainsi que les montants et taux de TVA de la facture.',
    );
  }

  private toEn16931(
    document: any,
    profile: 'factur-x' | 'peppol' = 'factur-x',
  ) {
    const stage = document.contractStageInvoice;
    const isFinal = stage?.kind === 'BALANCE';
    const estimate = stage?.plan?.estimate;
    const priorInvoices = isFinal
      ? stage.plan.stages
          .filter((item: any) => item.kind === 'DEPOSIT')
          .map((item: any) => item.invoice)
      : [];

    if (
      isFinal &&
      (priorInvoices.some(
        (invoice: any) =>
          !invoice ||
          !['PAID', 'PAID_MANUALLY'].includes(invoice.invoiceStatus),
      ) ||
        priorInvoices.reduce(
          (sum: number, invoice: any) =>
            sum + Math.round(invoice.totalPrice * 100),
          0,
        ) +
          Math.round(document.totalPrice * 100) !==
          stage.plan.totalAmountInCents)
    ) {
      throw new BadRequestException(
        'La facture finale exige des acomptes encaissés et un solde exact.',
      );
    }

    const amountDue = document.totalPrice;

    if (isFinal) {
      document = {
        ...document,
        services: estimate.services,
        totalPrice: stage.plan.totalAmountInCents / 100,
        totalPriceExcludingTax: estimate.totalPriceExcludingTax,
      };
    }

    const money = (value: number) => Number(value).toFixed(2);
    // `#` is useful in the Onetto display number but is forbidden by the
    // French Factur-X identifier rules used by SuperPDP.
    const compliantInvoiceNumber = String(document.documentNumber).replace(
      /[^A-Za-z0-9+\-./]/gu,
      '',
    );
    const { lateTerms } = document as { lateTerms?: string | null };
    const paymentDueDate = document.paymentDueAt.toISOString().slice(0, 10);
    const issueDate =
      document.sentAt?.toISOString().slice(0, 10) ??
      document.createdAt.toISOString().slice(0, 10);
    const deliveryAddress = {
      address: document.deliveryAddress || document.clientAddress,
      city: document.deliveryCity || document.clientCity,
      postalCode: document.deliveryPostalCode || document.clientPostalCode,
      country: document.deliveryCountry || document.clientCountry,
    };
    const vat = new Map<number, { taxable: number; tax: number }>();
    const lines = document.services.map((line: any, index: number) => {
      const rate = Number(line.taxRate ?? 0);
      const net = Number(line.unitPrice) * Number(line.quantity);
      const group = vat.get(rate) ?? { taxable: 0, tax: 0 };
      group.taxable += net;
      group.tax += (net * rate) / 100;
      vat.set(rate, group);
      return {
        identifier: String(index + 1),
        invoiced_quantity: String(line.quantity),
        invoiced_quantity_code: 'C62',
        net_amount: money(net),
        price_details: {
          item_net_price: money(line.unitPrice),
          item_price_base_quantity: '1',
          quantity_unit_code: 'C62',
        },
        item_information: { name: line.description },
        vat_information: {
          invoiced_item_vat_category_code: rate ? 'S' : 'Z',
          invoiced_item_vat_rate: money(rate),
        },
      };
    });
    const totalVat =
      Number(document.totalPrice) - Number(document.totalPriceExcludingTax);
    const address = (party: any) => ({
      address_line1: party.address,
      city: party.city,
      post_code: party.postalCode,
      country_code: party.country === 'France' ? 'FR' : party.country,
    });
    const electronicScheme =
      document.company.electronicAddressScheme === 'SIREN'
        ? '0002'
        : document.company.electronicAddressScheme === 'SIRET'
          ? '0009'
          : document.company.electronicAddressScheme;
    const sellerElectronicAddress =
      document.company.electronicAddressScheme === 'PEPPOL'
        ? document.company.electronicAddress?.match(/^(\d{4}):(.+)$/u)
        : null;

    if (
      document.company.electronicAddressScheme === 'PEPPOL' &&
      !sellerElectronicAddress
    ) {
      throw new BadRequestException(
        'L’adresse Peppol du vendeur doit contenir le schéma et l’identifiant, par exemple 0225:123456789.',
      );
    }

    // `0225` is the Peppol participant scheme used to discover a receiving
    // endpoint. The buyer electronic address (BT-49) is the delivery address:
    // it must therefore keep the selected Peppol endpoint. The SIREN is a
    // distinct legal-registration identifier (BT-47), encoded with `0002`.
    const inferredBuyerSiren =
      document.clientSiren ??
      document.clientElectronicAddress?.match(/^(\d{9})_/u)?.[1];
    const peppolRoutingIdentifier = document.clientElectronicAddress
      ? document.clientElectronicAddressScheme === '0225'
        ? { value: document.clientElectronicAddress, scheme: '0225' }
        : /^(\d{9})_/u.test(document.clientElectronicAddress)
          ? { value: document.clientElectronicAddress, scheme: '0225' }
          : undefined
      : undefined;
    const buyerElectronicAddress =
      document.clientType === 'BUSINESS' && peppolRoutingIdentifier
        ? peppolRoutingIdentifier
        : document.clientElectronicAddress &&
            document.clientElectronicAddressScheme
          ? {
              value: document.clientElectronicAddress,
              scheme: document.clientElectronicAddressScheme,
            }
          : undefined;
    // B2C invoices are outside French B2B e-invoicing. BT-49 is still
    // required by the Factur-X converter and may use the buyer's email (EM).
    const individualBuyerAddress =
      document.clientType === 'INDIVIDUAL' && document.clientEmail
        ? { value: document.clientEmail, scheme: 'EM' }
        : undefined;
    const invoiceBuyerAddress =
      document.clientType === 'BUSINESS'
        ? buyerElectronicAddress
        : individualBuyerAddress;
    return {
      number: compliantInvoiceNumber,
      issue_date: issueDate,
      type_code: stage?.kind === 'DEPOSIT' ? 386 : 380,
      currency_code: document.currencyCode ?? 'EUR',
      // Peppol requires a buyer-side routing reference (BT-10) or a buyer
      // purchase order (BT-13). Onetto has no dedicated BT-10 field yet, so
      // use a stable technical reference for the transport document.
      ...(profile === 'peppol'
        ? { buyer_reference: `ONETTO-${compliantInvoiceNumber}` }
        : {}),
      process_control: {
        specification_identifier:
          profile === 'peppol'
            ? 'urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0'
            : 'urn:cen.eu:en16931:2017',
        business_process_type:
          profile === 'peppol'
            ? 'urn:fdc:peppol.eu:2017:poacc:billing:01:1.0'
            : isFinal
              ? document.operationNature === 'GOODS'
                ? 'B4'
                : document.operationNature === 'MIXED'
                  ? 'M4'
                  : 'S4'
              : this.getBusinessProcessType(document.operationNature),
      },
      seller: {
        name: document.company.name,
        electronic_address: {
          value: sellerElectronicAddress
            ? sellerElectronicAddress[2]
            : document.company.electronicAddress,
          scheme: sellerElectronicAddress
            ? sellerElectronicAddress[1]
            : electronicScheme,
        },
        postal_address: address(document.company),
        legal_registration_identifier: {
          value: document.company.siren,
          scheme: '0002',
        },
        ...(document.company.subjectToVat && document.company.vatNumber
          ? { vat_identifier: document.company.vatNumber }
          : {}),
      },
      buyer: {
        name: document.clientName,
        postal_address: address({
          address: document.clientAddress,
          city: document.clientCity,
          postalCode: document.clientPostalCode,
          country: document.clientCountry,
        }),
        ...(invoiceBuyerAddress
          ? { electronic_address: invoiceBuyerAddress }
          : {}),
        ...(document.clientType === 'BUSINESS' && inferredBuyerSiren
          ? {
              legal_registration_identifier: {
                value: inferredBuyerSiren,
                scheme: '0002',
              },
            }
          : {}),
        ...(document.clientType === 'BUSINESS' && document.clientVatNumber
          ? { vat_identifier: document.clientVatNumber }
          : {}),
      },
      // A delivery group must not be emitted empty. When no separate place is
      // provided, the buyer's invoicing address is the delivery location and
      // the invoice issue date is the default supply date.
      delivery_information: {
        deliver_to_name: document.clientName,
        delivery_date: issueDate,
      },
      deliver_to_address: address(deliveryAddress),
      totals: {
        sum_invoice_lines_amount: money(document.totalPriceExcludingTax),
        total_without_vat: money(document.totalPriceExcludingTax),
        total_with_vat: money(document.totalPrice),
        amount_due_for_payment: money(amountDue),
        ...(isFinal
          ? { paid_amount: money(document.totalPrice - amountDue) }
          : {}),
        total_vat_amount: {
          value: money(totalVat),
          currency_code: document.currencyCode ?? 'EUR',
        },
      },
      vat_break_down: [...vat.entries()].map(([rate, item]) => ({
        vat_category_code: rate ? 'S' : 'Z',
        vat_category_rate: money(rate),
        vat_category_taxable_amount: money(item.taxable),
        vat_category_tax_amount: money(item.tax),
      })),
      lines,
      ...(stage
        ? {
            sales_order_reference: String(
              estimate.documentNumber ?? '',
            ).replace(/[^A-Za-z0-9+\-./]/gu, ''),
          }
        : {}),
      ...(isFinal
        ? {
            preceding_invoice_references: priorInvoices.map((invoice: any) => ({
              reference: String(invoice.documentNumber ?? '').replace(
                /[^A-Za-z0-9+\-./]/gu,
                '',
              ),
              issue_date: (invoice.sentAt ?? invoice.createdAt)
                .toISOString()
                .slice(0, 10),
              ...(profile === 'peppol'
                ? { preceding_invoice_type_code: 386 }
                : {}),
            })),
          }
        : {}),
      notes:
        profile === 'peppol'
          ? [
              {
                note: lateTerms
                  ? `Paiement à échéance le ${paymentDueDate}. ${lateTerms}`
                  : `Paiement à échéance le ${paymentDueDate}. Pénalités de retard : taux de refinancement de la BCE majoré de 10 points. Pas d’escompte pour paiement anticipé.`,
              },
            ]
          : [
              {
                subject_code: 'PMT',
                note: `Paiement à échéance le ${paymentDueDate}.`,
              },
              {
                subject_code: 'PMD',
                note:
                  lateTerms?.replace(' Pas d’escompte pour paiement anticipé.', '') ??
                  'En cas de retard de paiement, des pénalités sont exigibles au taux de refinancement de la BCE majoré de 10 points.',
              },
              {
                subject_code: 'AAB',
                note: 'Pas d’escompte pour paiement anticipé.',
              },
            ],
      payment_due_date: paymentDueDate,
      payment_terms: 'Paiement à échéance.',
    };
  }

  private getBusinessProcessType(
    operationNature: string | null,
  ): 'B1' | 'S1' | 'M1' {
    if (operationNature === 'GOODS') {
      return 'B1';
    }

    if (operationNature === 'MIXED') {
      return 'M1';
    }

    return 'S1';
  }
}
