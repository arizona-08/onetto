import { feeIndicators } from 'src/late-payment/calculation/list';
import { snapshotTerms } from 'src/late-payment/settings/snapshot';
import { publicStatements } from 'src/late-payment/statements/public-statements';
import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { CreateDocumentDto } from './dto/create-document.dto';
import { SendDocumentToClientDto } from './dto/send-document-to-client.dto';
import { REMINDER_RULES, User } from 'src/types/extended-request.types';
import { randomBytes, randomUUID } from 'crypto';
import { MailService } from 'src/mail/mail.service';
import { $Enums, Prisma } from '@prisma/client';
import { ConfigService } from '@nestjs/config';
import { CreatePaymentLinkInput } from 'src/Adapters/PaymentAdapters/Types/InputTypes/CreatePaymentLinkInput.types';
import { PaymentService } from 'src/Adapters/PaymentAdapters/payment.service';
import { PdfService } from 'src/pdf/pdf.service';
import { PlanAccessService } from 'src/plan-access/plan-access.service';
import { GoCardlessInstalmentRetryService } from 'src/Adapters/PaymentAdapters/gocardless/gocardless-instalment-retry.service';
import {
  buildInstalmentSchedule,
  parseDateOnly,
} from '../payment-links/instalment-plan.utils';
import { FacturXService } from 'src/electronic-invoicing/factur-x.service';
import { SuperPdpEreportingService } from 'src/electronic-invoicing/superpdp-ereporting.service';
import { SuperPdpB2bService } from 'src/electronic-invoicing/superpdp-b2b.service';
import { NotificationsService } from 'src/notifications/notifications.service';
import { S3StorageService } from 'src/storage/s3-storage.service';
import { GoCardlessProviderService } from 'src/Adapters/PaymentAdapters/gocardless/gocardless-provider.service';
import { customerDetailsFromDocument } from 'src/Adapters/PaymentAdapters/gocardless/gocardless-customer-prefill';
import { buildContractStages } from '../contract-plans/contract-payment-plan';
import type { DepositPlanDto } from './dto/create-document.dto';
import { assertValidDocumentLines } from './document-line-validation';
import {
  estimateExpirationCutoff,
  expireUnansweredEstimate,
} from '../negotiations/estimate-expiration.service';

@Injectable()
export class DocumentService {
  callbackUrl: string;

  constructor(
    private readonly prismaService: PrismaService,
    private readonly mailService: MailService,
    private readonly pdfService: PdfService,
    private readonly paymentService: PaymentService,
    private readonly configService: ConfigService,
    private readonly planAccessService: PlanAccessService,
    private readonly gocardlessInstalmentRetryService: GoCardlessInstalmentRetryService,
    private readonly facturXService: FacturXService,
    private readonly superPdpEreportingService: SuperPdpEreportingService,
    private readonly superPdpB2bService: SuperPdpB2bService,
    private readonly notifications: NotificationsService,
    private readonly storage: S3StorageService,
    private readonly gocardlessProvider: GoCardlessProviderService,
  ) {
    this.callbackUrl =
      this.configService.get<string>('BRIDGE_CALLBACK_URL') || '';
  }

  async createDocument(data: CreateDocumentDto, user: User) {
    try {
      const { lineItems, type = 'ESTIMATE', ...documentData } = data;
      assertValidDocumentLines(lineItems);
      const companyId = await this.getActiveCompanyId(user, true);

      if (data.instalmentsDetails) {
        await this.planAccessService.assertFeatureAvailable(
          companyId,
          'instalments',
        );
      }

      if (data.depositPlan && type !== 'ESTIMATE') {
        throw new BadRequestException(
          'Le plan d’acomptes est réservé aux devis.',
        );
      }

      if (data.depositPlan && data.instalmentsDetails) {
        throw new BadRequestException(
          'Choisissez soit des acomptes, soit un paiement en plusieurs fois.',
        );
      }

      const versionGroupId = randomUUID();

      const totalPriceExludingTax = lineItems.reduce((acc, item) => {
        const basePrice = item.unitPrice * item.quantity;
        return acc + basePrice;
      }, 0);

      const totalVatAmount = lineItems.reduce((acc, item) => {
        const basePrice = item.unitPrice * item.quantity;
        const taxAmount = basePrice * ((item.taxRate ? item.taxRate : 0) / 100);
        return acc + taxAmount;
      }, 0);

      const totalDocumentPrice = totalPriceExludingTax + totalVatAmount;

      const document = await this.prismaService.$transaction(async (prisma) => {
        const createdDocument = await prisma.document.create({
          data: {
            clientName: documentData.client.name,
            clientEmail: documentData.client.email,
            clientAddress: documentData.client.address,
            clientCity: documentData.client.city,
            clientCountry: documentData.client.country,
            clientPostalCode: documentData.client.postalCode,
            clientType:
              documentData.client.clientType === 'BUSINESS'
                ? 'BUSINESS'
                : 'INDIVIDUAL',
            clientSiren: documentData.client.siren,
            clientVatNumber: documentData.client.vatNumber,
            clientElectronicAddress: documentData.client.electronicAddress,
            clientElectronicAddressScheme:
              documentData.client.electronicAddressScheme,
            operationNature: this.getOperationNatureFromLineItems(lineItems),
            totalPriceExcludingTax: totalPriceExludingTax,
            totalPrice: totalDocumentPrice,
            versionGroupId,
            type,
            isFromEstimate: type === 'ESTIMATE',
            estimateStatus: 'DRAFT',
            invoiceStatus: 'DRAFT',
            companyId,
            paymentDueAt: new Date(data.documentDates.dueDate),
          },
        });

        for (const lineItem of lineItems) {
          const wtPrice = lineItem.unitPrice * lineItem.quantity;
          const totalPrice =
            wtPrice +
            (lineItem.taxRate ? (wtPrice * lineItem.taxRate) / 100 : 0);
          await prisma.documentService.create({
            data: {
              description: lineItem.description,
              quantity: lineItem.quantity,
              taxRate: lineItem.taxRate,
              unitPrice: lineItem.unitPrice,
              unit: lineItem.unit,
              itemType: lineItem.itemType ?? 'SERVICES',
              documentId: createdDocument.id,
              wtPrice,
              totalPrice,
            },
          });
        }

        if (type === 'INVOICE' || data.instalmentsDetails) {
          await this.syncInvoiceInstalmentPlan(
            prisma,
            createdDocument,
            data.instalmentsDetails,
          );
        }

        if (type === 'ESTIMATE' && data.depositPlan) {
          await this.syncContractPaymentPlan(
            prisma,
            createdDocument.id,
            totalDocumentPrice,
            data.depositPlan,
          );
        }

        return createdDocument;
      });

      return {
        message: `${type === 'INVOICE' ? 'Facture' : 'Devis'} créé avec succès.`,
        document,
      };
    } catch (error: unknown) {
      if (error instanceof HttpException) {
        throw error;
      }

      throw new InternalServerErrorException(
        'Une erreur est survenue lors de la création de la facture.',
      );
    }
  }

  async updateDraftDocument(
    documentId: string,
    data: CreateDocumentDto,
    user: User,
  ) {
    try {
      const { lineItems, ...documentData } = data;
      assertValidDocumentLines(lineItems);
      const companyId = await this.getActiveCompanyId(user, true);
      const document = await this.prismaService.document.findFirst({
        where: {
          id: documentId,
          companyId,
        },
        include: {
          services: true,
        },
      });

      if (!document) {
        throw new BadRequestException(
          "Document introuvable ou vous n'avez pas la permission d'y accéder.",
        );
      }

      if (data.depositPlan && document.type !== 'ESTIMATE') {
        throw new BadRequestException(
          'Le plan d’acomptes est réservé aux devis.',
        );
      }

      if (data.depositPlan && data.instalmentsDetails) {
        throw new BadRequestException(
          'Choisissez soit des acomptes, soit un paiement en plusieurs fois.',
        );
      }

      if (document.type === 'ESTIMATE' && document.estimateStatus !== 'DRAFT') {
        throw new BadRequestException(
          'Un devis déjà envoyé ne peut plus être modifié.',
        );
      }

      if (document.type === 'INVOICE' && document.isFromEstimate !== false) {
        if (document.invoiceStatus !== 'DRAFT') {
          throw new BadRequestException(
            'Une facture envoyée ne peut plus être modifiée.',
          );
        }

        const updatedDocument = await this.prismaService.$transaction(
          async (prisma) => {
            const updated = await prisma.document.update({
              where: { id: document.id },
              data: { paymentDueAt: new Date(data.documentDates.dueDate) },
            });
            await this.syncInvoiceInstalmentPlan(
              prisma,
              updated,
              data.instalmentsDetails,
            );
            return updated;
          },
        );

        return {
          message: "Date d'échéance de la facture mise à jour avec succès.",
          document: updatedDocument,
        };
      }

      const totalPriceExludingTax = lineItems.reduce((acc, item) => {
        const basePrice = item.unitPrice * item.quantity;
        return acc + basePrice;
      }, 0);

      const totalVatAmount = lineItems.reduce((acc, item) => {
        const basePrice = item.unitPrice * item.quantity;
        const taxAmount = basePrice * ((item.taxRate ? item.taxRate : 0) / 100);
        return acc + taxAmount;
      }, 0);

      const totalDocumentPrice = totalPriceExludingTax + totalVatAmount;
      const existingServiceIds = new Set(
        document.services.map((service) => service.id),
      );
      const submittedServiceIds = lineItems
        .map((lineItem) => lineItem.id)
        .filter((serviceId): serviceId is string => Boolean(serviceId));

      if (new Set(submittedServiceIds).size !== submittedServiceIds.length) {
        throw new BadRequestException(
          "Une ligne de service ne peut être envoyée qu'une seule fois.",
        );
      }

      if (
        submittedServiceIds.some(
          (serviceId) => !existingServiceIds.has(serviceId),
        )
      ) {
        throw new BadRequestException(
          'Une ou plusieurs lignes de service sont introuvables.',
        );
      }

      const serviceIdsToDelete = document.services
        .filter((service) => !submittedServiceIds.includes(service.id))
        .map((service) => service.id);

      const updatedDocument = await this.prismaService.$transaction(
        async (prisma) => {
          if (serviceIdsToDelete.length > 0) {
            await prisma.documentService.deleteMany({
              where: {
                documentId: document.id,
                id: { in: serviceIdsToDelete },
              },
            });
          }

          const updatedDocument = await prisma.document.update({
            where: { id: document.id },
            data: {
              clientName: documentData.client.name,
              clientEmail: documentData.client.email,
              clientAddress: documentData.client.address,
              clientCity: documentData.client.city,
              clientCountry: documentData.client.country,
              clientPostalCode: documentData.client.postalCode,
              clientType:
                documentData.client.clientType === 'BUSINESS'
                  ? 'BUSINESS'
                  : 'INDIVIDUAL',
              clientSiren: documentData.client.siren,
              clientVatNumber: documentData.client.vatNumber,
              clientElectronicAddress: documentData.client.electronicAddress,
              clientElectronicAddressScheme:
                documentData.client.electronicAddressScheme,
              operationNature: this.getOperationNatureFromLineItems(lineItems),
              totalPriceExcludingTax: totalPriceExludingTax,
              totalPrice: totalDocumentPrice,
              paymentDueAt: new Date(data.documentDates.dueDate),
            },
          });

          for (const lineItem of lineItems) {
            const wtPrice = lineItem.unitPrice * lineItem.quantity;
            const totalPrice =
              wtPrice +
              (lineItem.taxRate ? (wtPrice * lineItem.taxRate) / 100 : 0);
            const serviceData = {
              description: lineItem.description,
              quantity: lineItem.quantity,
              taxRate: lineItem.taxRate,
              unitPrice: lineItem.unitPrice,
              unit: lineItem.unit,
              itemType: lineItem.itemType ?? 'SERVICES',
              wtPrice,
              totalPrice,
            };

            if (lineItem.id) {
              await prisma.documentService.update({
                where: { id: lineItem.id },
                data: serviceData,
              });
            } else {
              await prisma.documentService.create({
                data: {
                  ...serviceData,
                  documentId: document.id,
                },
              });
            }
          }

          await this.syncInvoiceInstalmentPlan(
            prisma,
            updatedDocument,
            data.instalmentsDetails,
          );

          if (updatedDocument.type === 'ESTIMATE') {
            await this.syncContractPaymentPlan(
              prisma,
              updatedDocument.id,
              totalDocumentPrice,
              data.depositPlan,
            );
          }

          return updatedDocument;
        },
      );

      return {
        message: 'Document mis à jour avec succès.',
        document: updatedDocument,
      };
    } catch (error: unknown) {
      if (error instanceof HttpException) {
        throw error;
      }

      throw new InternalServerErrorException(
        'Une erreur est survenue lors de la mise à jour du document.',
      );
    }
  }

  // InvoicePaymentMode is linked to Document: on an estimate it stores the
  // proposed terms; the operational schedule exists only for a sent invoice.
  private async syncInvoiceInstalmentPlan(
    prisma: Prisma.TransactionClient,
    invoice: {
      id: string;
      companyId: string;
      totalPrice: number;
      createdAt: Date;
    },
    instalmentsDetails?: {
      numberOfInstalments: 2 | 3;
      firstDueDate: string;
    },
    sourceFrequency?: $Enums.PaymentModeFrequency | null,
  ) {
    if (!instalmentsDetails) {
      await prisma.invoicePaymentMode.upsert({
        where: { invoiceId: invoice.id },
        create: { invoiceId: invoice.id, paymentMode: 'ONE_TIME' },
        update: {
          paymentMode: 'ONE_TIME',
          paymentModeFrequency: null,
          numberOfInstalments: null,
          amountPerInstalmentInCents: null,
          firstDueDate: null,
        },
      });
      await prisma.invoiceInstalmentPlan.deleteMany({
        where: { invoiceId: invoice.id },
      });
      return;
    }

    await this.planAccessService.assertFeatureAvailable(
      invoice.companyId,
      'instalments',
    );

    const firstDueDate = parseDateOnly(instalmentsDetails.firstDueDate);

    if (Number.isNaN(firstDueDate.getTime())) {
      throw new BadRequestException(
        'La date de première échéance est invalide.',
      );
    }

    const frequency = sourceFrequency ?? 'MONTHLY';
    const totalAmountInCents = Math.round(invoice.totalPrice * 100);
    const amountPerInstalmentInCents = Math.floor(
      totalAmountInCents / instalmentsDetails.numberOfInstalments,
    );

    await prisma.invoicePaymentMode.upsert({
      where: { invoiceId: invoice.id },
      create: {
        invoiceId: invoice.id,
        paymentMode: 'INSTALMENTS',
        paymentModeFrequency: frequency,
        numberOfInstalments: instalmentsDetails.numberOfInstalments,
        amountPerInstalmentInCents,
        firstDueDate,
      },
      update: {
        paymentMode: 'INSTALMENTS',
        paymentModeFrequency: frequency,
        numberOfInstalments: instalmentsDetails.numberOfInstalments,
        amountPerInstalmentInCents,
        firstDueDate,
      },
    });

    // Drafts only retain the payment configuration. The business schedule is
    // created after the invoice email has been sent successfully.
    await prisma.invoiceInstalmentPlan.deleteMany({
      where: { invoiceId: invoice.id },
    });
  }

  private async syncContractPaymentPlan(
    prisma: Prisma.TransactionClient,
    estimateId: string,
    totalPrice: number,
    input?: DepositPlanDto,
  ) {
    const existing = await prisma.contractPaymentPlan.findUnique({
      where: { estimateId },
      select: { id: true, acceptedAt: true, acceptanceRequestedAt: true },
    });

    if (existing?.acceptedAt || existing?.acceptanceRequestedAt) {
      throw new BadRequestException(
        'Le plan en cours d’autorisation ou déjà accepté ne peut plus être modifié.',
      );
    }

    if (!input) {
      if (existing) {
        await prisma.contractPaymentStage.deleteMany({
          where: { planId: existing.id },
        });
        await prisma.contractPaymentPlan.delete({ where: { id: existing.id } });
      }

      return;
    }

    const totalAmountInCents = new Prisma.Decimal(totalPrice)
      .times(100)
      .toDecimalPlaces(0)
      .toNumber();
    const stages = buildContractStages(
      totalAmountInCents,
      input.deposits,
      input.balanceCondition,
    );
    const plan = existing
      ? await prisma.contractPaymentPlan.update({
          where: { id: existing.id },
          data: { totalAmountInCents },
        })
      : await prisma.contractPaymentPlan.create({
          data: { estimateId, totalAmountInCents },
        });

    if (existing) {
      await prisma.contractPaymentStage.deleteMany({
        where: { planId: plan.id },
      });
    }

    await prisma.contractPaymentStage.createMany({
      data: stages.map((stage) => ({
        ...stage,
        planId: plan.id,
      })),
    });
  }

  async convertEstimateToInvoice(documentId: string, user: User) {
    try {
      const companyId = await this.getActiveCompanyId(user, true);
      const document = await this.prismaService.document.findFirst({
        where: {
          id: documentId,
          companyId,
          type: 'ESTIMATE',
          estimateStatus: 'ACCEPTED',
        },
        include: {
          services: true,
          contractPaymentPlan: { select: { id: true } },
          invoicePaymentMode: true,
          convertedDocuments: {
            where: { type: 'INVOICE' },
            select: { id: true },
          },
        },
      });

      if (!document) {
        throw new BadRequestException(
          'Seul un devis accepté peut être transformé en facture.',
        );
      }

      if (document.contractPaymentPlan) {
        throw new BadRequestException(
          'Ce devis possède un plan d’acomptes. Utilisez les factures de jalon.',
        );
      }

      if (document.convertedDocuments.length > 0) {
        throw new BadRequestException(
          'Ce devis a déjà été transformé en facture.',
        );
      }

      assertValidDocumentLines(document.services);

      const estimatePaymentMode = document.invoicePaymentMode;

      if (
        estimatePaymentMode?.paymentMode === 'INSTALMENTS' &&
        (!estimatePaymentMode.firstDueDate ||
          (estimatePaymentMode.numberOfInstalments !== 2 &&
            estimatePaymentMode.numberOfInstalments !== 3))
      ) {
        throw new BadRequestException(
          'Les détails du paiement en plusieurs fois du devis sont incomplets.',
        );
      }

      const invoice = await this.prismaService.$transaction(async (prisma) => {
        const created = await prisma.document.create({
          data: {
            clientName: document.clientName,
            clientEmail: document.clientEmail,
            clientAddress: document.clientAddress,
            clientCity: document.clientCity,
            clientCountry: document.clientCountry,
            clientPostalCode: document.clientPostalCode,
            clientType: document.clientType,
            clientSiren: document.clientSiren,
            clientVatNumber: document.clientVatNumber,
            clientElectronicAddress: document.clientElectronicAddress,
            clientElectronicAddressScheme:
              document.clientElectronicAddressScheme,
            operationNature: document.operationNature,
            clientIsVatTaxable: document.clientIsVatTaxable,
            clientForeignIdentifier: document.clientForeignIdentifier,
            deliveryAddress: document.deliveryAddress,
            deliveryCity: document.deliveryCity,
            deliveryPostalCode: document.deliveryPostalCode,
            deliveryCountry: document.deliveryCountry,
            currencyCode: document.currencyCode,
            isVatExempt: document.isVatExempt,
            vatExemptionReason: document.vatExemptionReason,
            totalPriceExcludingTax: document.totalPriceExcludingTax,
            totalPrice: document.totalPrice,
            versionGroupId: randomUUID(),
            type: 'INVOICE',
            isFromEstimate: true,
            sourceDocumentId: document.id,
            lateTerms: document.lateTerms,
            estimateStatus: 'ACCEPTED',
            invoiceStatus: 'DRAFT',
            companyId,
            createdAt: new Date(),
            paymentDueAt: document.paymentDueAt,
          },
        });

        for (const service of document.services) {
          await prisma.documentService.create({
            data: {
              description: service.description,
              quantity: service.quantity,
              taxRate: service.taxRate,
              unitPrice: service.unitPrice,
              unit: service.unit,
              itemType: service.itemType,
              documentId: created.id,
              wtPrice: service.wtPrice,
              totalPrice: service.totalPrice,
            },
          });
        }

        await this.syncInvoiceInstalmentPlan(
          prisma,
          created,
          estimatePaymentMode?.paymentMode === 'INSTALMENTS' &&
            estimatePaymentMode.firstDueDate &&
            estimatePaymentMode.numberOfInstalments
            ? {
                numberOfInstalments: estimatePaymentMode.numberOfInstalments as
                  | 2
                  | 3,
                firstDueDate: estimatePaymentMode.firstDueDate
                  .toISOString()
                  .slice(0, 10),
              }
            : undefined,
          estimatePaymentMode?.paymentModeFrequency,
        );
        return created;
      });

      return {
        message: 'Devis converti en facture avec succès.',
        document: invoice,
      };
    } catch (error: unknown) {
      if (error instanceof HttpException) {
        throw error;
      }

      throw new InternalServerErrorException(
        'Une erreur est survenue lors de la conversion du devis en facture.',
      );
    }
  }

  async getDocumentsByUser(
    user: User,
    withServices: boolean = true,
    type?: 'INVOICE' | 'ESTIMATE',
    status?: string,
    page = 1,
    pageSize = 5,
  ) {
    try {
      const companyId = await this.getActiveCompanyId(user);
      const documentTypeFilter: Prisma.DocumentWhereInput = type
        ? {
            type,
            ...(type === 'ESTIMATE' ? { isLastVersion: true } : {}),
            ...(status
              ? type === 'INVOICE'
                ? {
                    invoiceStatus:
                      status === 'PAID'
                        ? { in: ['PAID', 'PAID_MANUALLY'] }
                        : (status as Prisma.EnumInvoiceStatusFilter),
                  }
                : { estimateStatus: status as Prisma.EnumEstimateStatusFilter }
              : {}),
          }
        : {
            OR: [
              { type: 'INVOICE' },
              { type: 'ESTIMATE', isLastVersion: true },
            ],
          };

      if (type) {
        const where = { companyId, ...documentTypeFilter };
        const total = await this.prismaService.document.count({ where });
        const totalPages = Math.max(1, Math.ceil(total / pageSize));
        const currentPage = Math.min(Math.max(1, page), totalPages);
        const documents = await this.prismaService.document.findMany({
          where,
          include: {
            _count: { select: { lateEvents: { where: { action: 'CLAIM' } } } },
            services: withServices,
            invoicePaymentMode: true,
            invoicePaymentLinks: {
              orderBy: { createdAt: 'desc' },
              take: 1,
              select: { provider: true },
            },
            invoiceInstalmentPlan: {
              include: {
                invoicePaymentInstalments: {
                  orderBy: { instalmentNumber: 'asc' },
                },
              },
            },
            contractStageInvoice: {
              select: {
                id: true,
                kind: true,
                sequence: true,
                percentage: true,
                payment: { select: { providerPaymentId: true } },
                plan: {
                  select: {
                    mandateStatus: true,
                    stages: { select: { kind: true } },
                  },
                },
              },
            },
            contractPaymentPlan: {
              select: {
                id: true,
                cancelledAt: true,
                stages: {
                  select: {
                    cancelledAt: true,
                    invoice: {
                      select: { invoiceStatus: true, deliveryState: true },
                    },
                  },
                },
              },
            },
            convertedDocuments: {
              where: { type: 'INVOICE' },
              select: { id: true },
            },
          },
          orderBy: [
            { sentAt: { sort: 'desc', nulls: 'last' } },
            { createdAt: 'desc' },
            { id: 'desc' },
          ],
          skip: (currentPage - 1) * pageSize,
          take: pageSize,
        });

        const fees = await feeIndicators(
          this.prismaService,
          companyId,
          documents,
        );
        return {
          documents: documents.map((d) => ({
            ...d,
            lateTotal: fees.get(d.id),
          })),
          pagination: {
            page: currentPage,
            pageSize,
            total,
            totalPages,
          },
        };
      }

      const documents = await this.prismaService.document.findMany({
        where: {
          companyId,
          ...documentTypeFilter,
        },
        orderBy: [
          { sentAt: { sort: 'desc', nulls: 'last' } },
          { createdAt: 'desc' },
          { id: 'desc' },
        ],
        include: {
          _count: { select: { lateEvents: { where: { action: 'CLAIM' } } } },
          services: withServices,
          invoicePaymentMode: true,
          invoicePaymentLinks: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: { provider: true },
          },
          invoiceInstalmentPlan: {
            include: {
              invoicePaymentInstalments: {
                orderBy: { instalmentNumber: 'asc' },
              },
            },
          },
          contractStageInvoice: {
            select: {
              id: true,
              kind: true,
              sequence: true,
              percentage: true,
              payment: { select: { providerPaymentId: true } },
              plan: {
                select: {
                  mandateStatus: true,
                  stages: { select: { kind: true } },
                },
              },
            },
          },
          contractPaymentPlan: {
            select: {
              id: true,
              cancelledAt: true,
              stages: {
                select: {
                  cancelledAt: true,
                  invoice: {
                    select: { invoiceStatus: true, deliveryState: true },
                  },
                },
              },
            },
          },
          convertedDocuments: {
            where: { type: 'INVOICE' },
            select: { id: true },
          },
        },
      });

      return {
        estimates: documents.filter((doc) => doc.type === 'ESTIMATE'),
        invoices: documents.filter((doc) => doc.type === 'INVOICE'),
      };
    } catch (error: any) {
      console.error('Error fetching Documents by user:', error);
      throw new InternalServerErrorException(
        "Une erreur est survenue lors de la récupération des factures de l'utilisateur.",
      );
    }
  }

  async getInvoiceStats(user: User) {
    const companyId = await this.getActiveCompanyId(user);
    const groupedStats = await this.prismaService.document.groupBy({
      by: ['invoiceStatus'],
      where: {
        companyId,
        type: 'INVOICE',
        invoiceStatus: {
          in: ['PAID', 'PAID_MANUALLY', 'PENDING', 'OVERDUE', 'DRAFT'],
        },
      },
      _count: { _all: true },
      _sum: { totalPrice: true },
    });

    const statsByStatus = new Map(
      groupedStats.map((stat) => [
        stat.invoiceStatus,
        {
          count: stat._count._all,
          totalAmount: stat._sum.totalPrice ?? 0,
        },
      ]),
    );

    const getStat = (...statuses: $Enums.InvoiceStatus[]) =>
      statuses.reduce(
        (total, status) => {
          const stat = statsByStatus.get(status);

          return {
            count: total.count + (stat?.count ?? 0),
            totalAmount: total.totalAmount + (stat?.totalAmount ?? 0),
          };
        },
        { count: 0, totalAmount: 0 },
      );

    return {
      paid: getStat('PAID', 'PAID_MANUALLY'),
      pending: getStat('PENDING'),
      overdue: getStat('OVERDUE'),
      draft: getStat('DRAFT'),
    };
  }

  async getDashboardSummary(user: User) {
    const companyId = await this.getActiveCompanyId(user);
    const [
      invoices,
      pendingEstimates,
      recentInvoices,
      recentActivity,
      estimates,
      reminderInvoices,
      monthlyInvoices,
    ] = await Promise.all([
      this.prismaService.document.findMany({
        where: { companyId, type: 'INVOICE' },
        select: { totalPrice: true, invoiceStatus: true },
      }),
      this.prismaService.document.count({
        where: { companyId, type: 'ESTIMATE', estimateStatus: 'SENT' },
      }),
      this.prismaService.document.findMany({
        where: { companyId, type: 'INVOICE' },
        orderBy: { createdAt: 'desc' },
        take: 3,
        select: {
          id: true,
          documentNumber: true,
          totalPrice: true,
          invoiceStatus: true,
          createdAt: true,
        },
      }),
      this.prismaService.document.findMany({
        where: { companyId },
        orderBy: { createdAt: 'desc' },
        take: 6,
        select: {
          id: true,
          type: true,
          documentNumber: true,
          invoiceStatus: true,
          estimateStatus: true,
          createdAt: true,
        },
      }),
      this.prismaService.document.findMany({
        where: { companyId, type: 'ESTIMATE', isLastVersion: true },
        select: { estimateStatus: true },
      }),
      this.prismaService.document.findMany({
        where: {
          companyId,
          type: 'INVOICE',
          invoiceStatus: { in: ['PENDING', 'OVERDUE', 'PAYMENT_IN_PROGRESS'] },
        },
        orderBy: { paymentDueAt: 'asc' },
        take: 3,
        select: {
          id: true,
          documentNumber: true,
          invoiceStatus: true,
          paymentDueAt: true,
        },
      }),
      this.prismaService.document.findMany({
        where: {
          companyId,
          type: 'INVOICE',
          invoiceStatus: { not: 'DRAFT' },
          createdAt: {
            gte: new Date(
              new Date().getFullYear(),
              new Date().getMonth() - 5,
              1,
            ),
          },
        },
        select: { totalPrice: true, createdAt: true },
      }),
    ]);

    const pendingEstimateList = await this.prismaService.document.findMany({
      where: { companyId, type: 'ESTIMATE', estimateStatus: 'SENT' },
      orderBy: { createdAt: 'desc' },
      take: 3,
      select: {
        id: true,
        documentNumber: true,
        totalPrice: true,
        createdAt: true,
      },
    });

    const collectedStatuses = new Set(['PAID', 'PAID_MANUALLY']);
    const outstandingStatuses = new Set([
      'PENDING',
      'PAYMENT_IN_PROGRESS',
      'PARTIALLY_PAID',
      'OVERDUE',
      'REJECTED',
    ]);
    const billed = invoices.filter(
      (invoice) => invoice.invoiceStatus !== 'DRAFT',
    );
    const collected = invoices.filter((invoice) =>
      collectedStatuses.has(invoice.invoiceStatus),
    );
    const outstanding = invoices.filter((invoice) =>
      outstandingStatuses.has(invoice.invoiceStatus),
    );

    const now = new Date();
    const revenueByMonth = Array.from({ length: 6 }, (_, index) => {
      const date = new Date(now.getFullYear(), now.getMonth() - 5 + index, 1);
      const key = `${date.getFullYear()}-${date.getMonth()}`;
      return {
        key,
        label: date.toLocaleDateString('fr-FR', { month: 'short' }),
        amount: 0,
      };
    });

    for (const invoice of monthlyInvoices) {
      const key = `${invoice.createdAt.getFullYear()}-${invoice.createdAt.getMonth()}`;
      const month = revenueByMonth.find((item) => item.key === key);

      if (month) {
        month.amount += invoice.totalPrice;
      }
    }

    const estimatesSent = estimates.filter(
      (estimate) => estimate.estimateStatus === 'SENT',
    ).length;
    const estimatesAccepted = estimates.filter(
      (estimate) => estimate.estimateStatus === 'ACCEPTED',
    ).length;
    const estimatesNegotiating = estimates.filter(
      (estimate) => estimate.estimateStatus === 'SUPERSEDED',
    ).length;
    const estimatesRejected = estimates.filter(
      (estimate) => estimate.estimateStatus === 'REJECTED',
    ).length;

    return {
      billedAmount: billed.reduce(
        (total, invoice) => total + invoice.totalPrice,
        0,
      ),
      collectedAmount: collected.reduce(
        (total, invoice) => total + invoice.totalPrice,
        0,
      ),
      outstandingAmount: outstanding.reduce(
        (total, invoice) => total + invoice.totalPrice,
        0,
      ),
      pendingInvoicesCount: invoices.filter(
        (invoice) => invoice.invoiceStatus === 'PENDING',
      ).length,
      overdueInvoicesCount: invoices.filter(
        (invoice) => invoice.invoiceStatus === 'OVERDUE',
      ).length,
      pendingEstimatesCount: pendingEstimates,
      recentInvoices,
      pendingEstimates: pendingEstimateList,
      recentActivity,
      starter: {
        revenueByMonth: revenueByMonth.map(({ label, amount }) => ({
          label,
          amount,
        })),
        commercialPerformance: {
          sent: estimatesSent,
          accepted: estimatesAccepted,
          negotiating: estimatesNegotiating,
          rejected: estimatesRejected,
          acceptanceRate:
            estimates.length === 0
              ? 0
              : Math.round((estimatesAccepted / estimates.length) * 100),
        },
        reminders: reminderInvoices,
      },
    };
  }

  async getAdvancedDashboard(user: User) {
    const companyId = await this.getActiveCompanyId(user);
    await this.planAccessService.assertFeatureAvailable(
      companyId,
      'advancedAnalytics',
    );

    const [invoices, estimates] = await Promise.all([
      this.prismaService.document.findMany({
        where: { companyId, type: 'INVOICE', invoiceStatus: { not: 'DRAFT' } },
        select: { totalPrice: true, invoiceStatus: true },
      }),
      this.prismaService.document.findMany({
        where: { companyId, type: 'ESTIMATE', isLastVersion: true },
        select: { estimateStatus: true },
      }),
    ]);

    const paidInvoices = invoices.filter((invoice) =>
      ['PAID', 'PAID_MANUALLY'].includes(invoice.invoiceStatus),
    );
    const acceptedEstimates = estimates.filter(
      (estimate) => estimate.estimateStatus === 'ACCEPTED',
    );

    return {
      averageInvoiceAmount:
        invoices.length === 0
          ? 0
          : invoices.reduce((total, invoice) => total + invoice.totalPrice, 0) /
            invoices.length,
      estimateAcceptanceRate:
        estimates.length === 0
          ? 0
          : acceptedEstimates.length / estimates.length,
      paidInvoicesCount: paidInvoices.length,
      invoicesCount: invoices.length,
    };
  }

  async getProDashboard(user: User) {
    const companyId = await this.getActiveCompanyId(user);
    await this.planAccessService.assertFeatureAvailable(
      companyId,
      'advancedAnalytics',
    );

    const since = new Date(
      new Date().getFullYear(),
      new Date().getMonth() - 5,
      1,
    );
    const [invoices, estimates] = await Promise.all([
      this.prismaService.document.findMany({
        where: { companyId, type: 'INVOICE', invoiceStatus: { not: 'DRAFT' } },
        select: {
          id: true,
          clientName: true,
          totalPrice: true,
          createdAt: true,
          paymentDueAt: true,
          invoiceStatus: true,
          sourceDocumentId: true,
          payByBankPayments: {
            select: { amountInCents: true, status: true, updatedAt: true },
          },
          invoiceInstalmentPlan: {
            select: {
              invoicePaymentInstalments: {
                select: {
                  amountInCents: true,
                  dueDate: true,
                  paidAt: true,
                  instalmentStatus: true,
                },
              },
            },
          },
        },
      }),
      this.prismaService.document.findMany({
        where: { companyId, type: 'ESTIMATE' },
        select: { estimateStatus: true },
      }),
    ]);

    const months = Array.from({ length: 6 }, (_, index) => {
      const date = new Date(
        new Date().getFullYear(),
        new Date().getMonth() - 5 + index,
        1,
      );
      return {
        key: `${date.getFullYear()}-${date.getMonth()}`,
        label: date.toLocaleDateString('fr-FR', { month: 'short' }),
        billed: 0,
        collected: 0,
      };
    });
    const byKey = new Map(months.map((month) => [month.key, month]));
    const clientTotals = new Map<string, number>();
    let payByBankAmount = 0;
    let instalmentAmount = 0;
    let twoInstalments = 0;
    let threePlusInstalments = 0;
    let paymentDelayDaysTotal = 0;
    let paymentDelayCount = 0;
    let upcomingInstalments = 0;
    let overdueInstalments = 0;
    const now = new Date();
    const forecast = new Map<string, number>();

    for (const invoice of invoices) {
      const month = byKey.get(
        `${invoice.createdAt.getFullYear()}-${invoice.createdAt.getMonth()}`,
      );

      if (month && invoice.createdAt >= since) {
        month.billed += invoice.totalPrice;
      }

      const paidPayments = invoice.payByBankPayments.filter(
        (payment) => payment.status === 'SUCCESS',
      );
      const paidInstalments =
        invoice.invoiceInstalmentPlan?.invoicePaymentInstalments.filter(
          (item) => item.instalmentStatus === 'SUCCESS',
        ) ?? [];
      const collectedAmount =
        paidPayments.reduce(
          (sum, payment) => sum + payment.amountInCents / 100,
          0,
        ) +
        paidInstalments.reduce(
          (sum, item) => sum + item.amountInCents / 100,
          0,
        );
      const paidDate = [
        ...paidPayments.map((payment) => payment.updatedAt),
        ...paidInstalments.flatMap((item) =>
          item.paidAt ? [item.paidAt] : [],
        ),
      ].sort((a, b) => b.getTime() - a.getTime())[0];

      if (paidDate) {
        const collectedMonth = byKey.get(
          `${paidDate.getFullYear()}-${paidDate.getMonth()}`,
        );

        if (collectedMonth && paidDate >= since) {
          collectedMonth.collected += collectedAmount;
        }

        paymentDelayDaysTotal += Math.max(
          0,
          Math.round(
            (paidDate.getTime() - invoice.createdAt.getTime()) / 86_400_000,
          ),
        );
        paymentDelayCount += 1;
      }

      if (['PAID', 'PAID_MANUALLY'].includes(invoice.invoiceStatus)) {
        clientTotals.set(
          invoice.clientName,
          (clientTotals.get(invoice.clientName) ?? 0) + invoice.totalPrice,
        );
      }

      if (invoice.invoiceInstalmentPlan) {
        instalmentAmount += invoice.totalPrice;
        const count =
          invoice.invoiceInstalmentPlan.invoicePaymentInstalments.length;

        if (count === 2) {
          twoInstalments += 1;
        }

        if (count >= 3) {
          threePlusInstalments += 1;
        }

        for (const instalment of invoice.invoiceInstalmentPlan
          .invoicePaymentInstalments) {
          if (instalment.instalmentStatus === 'SUCCESS') {
            continue;
          }

          if (instalment.dueDate < now) {
            overdueInstalments += 1;
          } else {
            upcomingInstalments += 1;
          }

          const key = `${instalment.dueDate.getFullYear()}-${String(instalment.dueDate.getMonth() + 1).padStart(2, '0')}`;
          forecast.set(
            key,
            (forecast.get(key) ?? 0) + instalment.amountInCents / 100,
          );
        }
      } else {
        payByBankAmount += invoice.totalPrice;

        if (!['PAID', 'PAID_MANUALLY'].includes(invoice.invoiceStatus)) {
          const key = `${invoice.paymentDueAt.getFullYear()}-${String(invoice.paymentDueAt.getMonth() + 1).padStart(2, '0')}`;
          forecast.set(key, (forecast.get(key) ?? 0) + invoice.totalPrice);
        }
      }
    }

    const acceptedEstimates = estimates.filter(
      (estimate) => estimate.estimateStatus === 'ACCEPTED',
    ).length;
    const convertedInvoices = invoices.filter(
      (invoice) => invoice.sourceDocumentId !== null,
    ).length;
    const totalPaymentAmount = payByBankAmount + instalmentAmount;

    return {
      revenueByMonth: months.map(({ label, billed, collected }) => ({
        label,
        billed,
        collected,
      })),
      cashflowForecast: [...forecast.entries()]
        .sort(([left], [right]) => left.localeCompare(right))
        .slice(0, 3)
        .map(([month, amount]) => ({
          month: new Date(`${month}-01T00:00:00`).toLocaleDateString('fr-FR', {
            month: 'long',
          }),
          amount,
        })),
      paymentDistribution: {
        payByBankPercent: totalPaymentAmount
          ? Math.round((payByBankAmount / totalPaymentAmount) * 100)
          : 0,
        instalmentsPercent: totalPaymentAmount
          ? Math.round((instalmentAmount / totalPaymentAmount) * 100)
          : 0,
        twoInstalments,
        threePlusInstalments,
      },
      performance: {
        acceptanceRate: estimates.length
          ? Math.round((acceptedEstimates / estimates.length) * 100)
          : 0,
        invoiceConversionRate: acceptedEstimates
          ? Math.round((convertedInvoices / acceptedEstimates) * 100)
          : 0,
        averageInvoiceAmount: invoices.length
          ? Math.round(
              invoices.reduce((sum, invoice) => sum + invoice.totalPrice, 0) /
                invoices.length,
            )
          : 0,
      },
      payments: {
        averageDelayDays: paymentDelayCount
          ? Math.round(paymentDelayDaysTotal / paymentDelayCount)
          : null,
        upcomingInstalments,
        overdueInstalments,
      },
      topClients: [...clientTotals.entries()]
        .sort(([, left], [, right]) => right - left)
        .slice(0, 3)
        .map(([name, amount]) => ({ name, amount })),
      alerts: {
        overdueInvoices: invoices.filter(
          (invoice) => invoice.invoiceStatus === 'OVERDUE',
        ).length,
        overdueInstalments,
        unansweredEstimates: estimates.filter(
          (estimate) => estimate.estimateStatus === 'SENT',
        ).length,
      },
    };
  }

  async getCashflowForecast(user: User) {
    const companyId = await this.getActiveCompanyId(user);
    await this.planAccessService.assertFeatureAvailable(
      companyId,
      'cashflowForecast',
    );

    const invoices = await this.prismaService.document.findMany({
      where: {
        companyId,
        type: 'INVOICE',
        invoiceStatus: {
          in: ['PENDING', 'PAYMENT_IN_PROGRESS', 'PARTIALLY_PAID', 'OVERDUE'],
        },
      },
      select: {
        totalPrice: true,
        paymentDueAt: true,
        invoiceInstalmentPlan: {
          select: {
            invoicePaymentInstalments: {
              where: { instalmentStatus: { not: 'SUCCESS' } },
              select: { amountInCents: true, dueDate: true },
            },
          },
        },
      },
    });

    const forecast = new Map<string, number>();

    for (const invoice of invoices) {
      const instalments =
        invoice.invoiceInstalmentPlan?.invoicePaymentInstalments ?? [];
      const entries = instalments.length
        ? instalments.map((instalment) => ({
            amountInCents: instalment.amountInCents,
            dueDate: instalment.dueDate,
          }))
        : [
            {
              amountInCents: Math.round(invoice.totalPrice * 100),
              dueDate: invoice.paymentDueAt,
            },
          ];

      for (const entry of entries) {
        const key = `${entry.dueDate.getUTCFullYear()}-${String(entry.dueDate.getUTCMonth() + 1).padStart(2, '0')}`;
        forecast.set(key, (forecast.get(key) ?? 0) + entry.amountInCents);
      }
    }

    return [...forecast.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([month, amountInCents]) => ({ month, amountInCents }));
  }

  async getDocumentById(
    documentId: string,
    user: User,
    withServices: boolean = true,
  ) {
    try {
      const companyId = await this.getActiveCompanyId(user);
      const document = await this.prismaService.document.findFirst({
        where: {
          id: documentId,
          companyId,
        },
        include: {
          services: withServices,
          invoicePaymentMode: true,
          invoicePaymentLinks: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: { provider: true },
          },
          contractPaymentPlan: {
            include: {
              project: { select: { id: true } },
              stages: {
                include: {
                  payment: true,
                  invoice: {
                    select: {
                      id: true,
                      documentNumber: true,
                      invoiceStatus: true,
                      totalPrice: true,
                      sentAt: true,
                    },
                  },
                },
                orderBy: { sequence: 'asc' },
              },
            },
          },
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
          invoiceInstalmentPlan: {
            include: {
              invoicePaymentInstalments: {
                orderBy: { instalmentNumber: 'asc' },
              },
            },
          },
          electronicInvoiceTransmissions: {
            where: { provider: 'SUPER_PDP', flow: 'B2B_FR' },
            select: {
              status: true,
              providerStatus: true,
              providerInvoiceId: true,
              submittedAt: true,
              lastSyncedAt: true,
              lastError: true,
            },
          },
          convertedDocuments: {
            where: { type: 'INVOICE' },
            select: { id: true },
          },
        },
      });

      if (!document) {
        throw new BadRequestException(
          "Document introuvable ou vous n'avez pas la permission d'y accéder.",
        );
      }

      const latestVersion = await this.prismaService.document.findFirst({
        where: {
          companyId,
          versionGroupId: document.versionGroupId ?? document.id,
          type: document.type,
        },
        orderBy: { versionNumber: 'desc' },
        select: { versionNumber: true },
      });

      return {
        ...document,
        isEditable:
          (document.type === 'ESTIMATE' &&
            document.estimateStatus === 'DRAFT' &&
            document.versionNumber === latestVersion?.versionNumber) ||
          (document.type === 'INVOICE' && document.invoiceStatus === 'DRAFT'),
      };
    } catch (error: unknown) {
      if (error instanceof HttpException) {
        throw error;
      }

      console.error('Error fetching document by ID:', error);
      throw new InternalServerErrorException(
        'Une erreur est survenue lors de la récupération du document.',
      );
    }
  }

  async generateDocumentPdf(documentId: string, user: User): Promise<Buffer> {
    const document = await this.getDocumentById(documentId, user, true);

    if (document.sentAt && document.urlDocumentPdf?.startsWith('companies/')) {
      return this.storage.getOperationalDocumentPdf(
        document.urlDocumentPdf,
        document.documentPdfSha256,
      );
    }

    const company = await this.getInvoiceCompany(document.companyId);
    const pdf = await this.pdfService.generate({
      ...document,
      company,
    });

    if (document.sentAt) {
      await this.storeDocumentPdf(document.id, document.companyId, pdf);
    }

    return pdf;
  }

  private async storeDocumentPdf(
    documentId: string,
    companyId: string,
    pdf: Buffer,
  ) {
    const stored = await this.storage.storeOperationalDocumentPdf({
      companyId,
      documentId,
      content: pdf,
    });
    await this.prismaService.document.update({
      where: { id: documentId },
      data: {
        urlDocumentPdf: stored.key,
        documentPdfSha256: stored.sha256,
        documentPdfStoredAt: stored.storedAt,
      },
    });
  }

  async getNegociationByToken(negociationToken: string) {
    await expireUnansweredEstimate(this.prismaService, negociationToken);
    const negociation = await this.prismaService.estimateNegociation.findUnique(
      {
        where: { negociationToken },
        select: {
          id: true,
          message: true,
          proposedTotalPrice: true,
          proposedPaymentStages: true,
          status: true,
          document: {
            select: {
              id: true,
              companyId: true,
              documentNumber: true,
              type: true,
              clientName: true,
              clientEmail: true,
              clientAddress: true,
              clientCity: true,
              clientPostalCode: true,
              clientCountry: true,
              totalPrice: true,
              totalPriceExcludingTax: true,
              createdAt: true,
              sentAt: true,
              paymentDueAt: true,
              invoicePaymentMode: {
                select: {
                  paymentMode: true,
                  numberOfInstalments: true,
                  firstDueDate: true,
                  paymentModeFrequency: true,
                },
              },
              services: {
                select: {
                  id: true,
                  description: true,
                  quantity: true,
                  unitPrice: true,
                  unit: true,
                  taxRate: true,
                  wtPrice: true,
                  totalPrice: true,
                },
              },
              contractPaymentPlan: {
                include: { stages: { orderBy: { sequence: 'asc' } } },
              },
              company: {
                select: {
                  id: true,
                  logoUpdatedAt: true,
                  status: true,
                  name: true,
                  email: true,
                  phoneNumber: true,
                  siren: true,
                  address: true,
                  postalCode: true,
                  city: true,
                  country: true,
                  subjectToVat: true,
                  vatNumber: true,
                },
              },
            },
          },
        },
      },
    );

    if (!negociation || negociation.document.company.status === 'CLOSED') {
      return null;
    }

    const access = await this.planAccessService.getCompanyAccess(
      negociation.document.companyId,
    );
    const { companyId: _companyId, ...document } = negociation.document;

    return {
      ...negociation,
      document,
      canNegotiate: access.features.negotiation,
    };
  }

  async renegociateByToken(
    negociationToken: string,
    message: string,
    proposedDeposits?: DepositPlanDto['deposits'],
    proposedBalanceCondition?: string,
  ) {
    await expireUnansweredEstimate(this.prismaService, negociationToken);
    const pendingNegociation =
      await this.prismaService.estimateNegociation.findFirst({
        where: {
          negociationToken,
          status: 'PENDING',
          document: {
            type: 'ESTIMATE',
            estimateStatus: 'SENT',
            isLastVersion: true,
            paymentDueAt: { gte: estimateExpirationCutoff() },
            company: { status: 'ACTIVE' },
          },
        },
        select: {
          document: {
            select: {
              companyId: true,
              totalPrice: true,
              contractPaymentPlan: {
                select: { id: true, acceptanceRequestedAt: true },
              },
            },
          },
        },
      });

    if (!pendingNegociation) {
      return null;
    }

    if (
      pendingNegociation.document.contractPaymentPlan?.acceptanceRequestedAt
    ) {
      throw new BadRequestException(
        'L’autorisation du mandat SEPA est déjà en cours pour ce devis.',
      );
    }

    await this.planAccessService.assertFeatureAvailable(
      pendingNegociation.document.companyId,
      'negotiation',
    );

    if (proposedDeposits && !pendingNegociation.document.contractPaymentPlan) {
      throw new BadRequestException(
        'Ce devis ne comporte pas de plan d’acomptes.',
      );
    }

    const proposedPaymentStages = proposedDeposits
      ? buildContractStages(
          new Prisma.Decimal(pendingNegociation.document.totalPrice)
            .times(100)
            .toDecimalPlaces(0)
            .toNumber(),
          proposedDeposits,
          proposedBalanceCondition,
        )
      : null;

    const result = await this.prismaService.$transaction(async (prisma) => {
      await prisma.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "EstimateNegociation" WHERE "negociationToken" = ${negociationToken} FOR UPDATE
      `;
      const negociation = await prisma.estimateNegociation.findFirst({
        where: {
          negociationToken,
          status: 'PENDING',
          document: {
            type: 'ESTIMATE',
            estimateStatus: 'SENT',
            paymentDueAt: { gte: estimateExpirationCutoff() },
            company: { status: 'ACTIVE' },
          },
        },
        select: { id: true, documentId: true },
      });

      if (!negociation) {
        return null;
      }

      const contract = await prisma.contractPaymentPlan.findUnique({
        where: { estimateId: negociation.documentId },
        select: { id: true, acceptanceRequestedAt: true },
      });

      if (contract?.acceptanceRequestedAt) {
        throw new BadRequestException(
          'L’autorisation du mandat SEPA est déjà en cours pour ce devis.',
        );
      }

      await prisma.estimateNegociation.update({
        where: { id: negociation.id },
        data: {
          message,
          status: 'RENEGOCIATED',
          proposedPaymentStages: proposedPaymentStages ?? Prisma.DbNull,
        },
      });
      await prisma.document.update({
        where: { id: negociation.documentId },
        data: { estimateStatus: 'SUPERSEDED' },
      });

      return { success: true, documentId: negociation.documentId };
    });

    if (result) {
      await this.notifications.notifyCompany({
        companyId: pendingNegociation.document.companyId,
        type: 'ESTIMATE_RENEGOTIATED',
        title: 'Devis renégocié',
        message: 'Un client a demandé une renégociation de devis.',
        href: `/documents/${result.documentId}`,
        deduplicationKey: `estimate:${result.documentId}:renegotiated`,
      });
    }

    return result;
  }

  async setNegociationStatus(
    negociationToken: string,
    status: 'ACCEPTED' | 'REJECTED',
  ) {
    await expireUnansweredEstimate(this.prismaService, negociationToken);
    const result = await this.prismaService.$transaction(async (prisma) => {
      await prisma.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "EstimateNegociation" WHERE "negociationToken" = ${negociationToken} FOR UPDATE
      `;
      const negociation = await prisma.estimateNegociation.findFirst({
        where: {
          negociationToken,
          status: 'PENDING',
          document: {
            type: 'ESTIMATE',
            estimateStatus: 'SENT',
            isLastVersion: true,
            paymentDueAt: { gte: estimateExpirationCutoff() },
            company: { status: 'ACTIVE' },
          },
        },
        select: { id: true, documentId: true },
      });

      if (!negociation) {
        return null;
      }

      const contract = await prisma.contractPaymentPlan.findUnique({
        where: { estimateId: negociation.documentId },
        select: { id: true, acceptanceRequestedAt: true },
      });

      if (status === 'ACCEPTED' && contract) {
        throw new BadRequestException(
          'Ce devis doit être accepté avec l’autorisation du mandat SEPA.',
        );
      }

      if (status === 'REJECTED' && contract?.acceptanceRequestedAt) {
        throw new BadRequestException(
          'L’autorisation du mandat SEPA est déjà en cours pour ce devis.',
        );
      }

      await prisma.estimateNegociation.update({
        where: { id: negociation.id },
        data: { status },
      });

      if (status === 'ACCEPTED' || status === 'REJECTED') {
        await prisma.document.update({
          where: { id: negociation.documentId },
          data: { estimateStatus: status },
        });
      }

      if (status === 'ACCEPTED') {
        await prisma.contractPaymentPlan.updateMany({
          where: { estimateId: negociation.documentId, acceptedAt: null },
          data: {
            acceptedAt: new Date(),
            authorizationExpiresAt: new Date(Date.now() + 30 * 86_400_000),
          },
        });
      }

      return { success: true, documentId: negociation.documentId };
    });

    if (result) {
      const negotiation =
        await this.prismaService.estimateNegociation.findUnique({
          where: { negociationToken },
          select: {
            document: { select: { companyId: true, documentNumber: true } },
          },
        });

      if (negotiation) {
        await this.notifications.notifyCompany({
          companyId: negotiation.document.companyId,
          type:
            status === 'ACCEPTED' ? 'ESTIMATE_ACCEPTED' : 'ESTIMATE_REJECTED',
          title: status === 'ACCEPTED' ? 'Devis accepté' : 'Devis refusé',
          message: `Le devis ${negotiation.document.documentNumber} a été ${status === 'ACCEPTED' ? 'accepté' : 'refusé'} par le client.`,
          href: `/documents/${result.documentId}`,
          deduplicationKey: `estimate:${result.documentId}:${status.toLowerCase()}`,
        });
      }
    }

    return result;
  }

  async startContractAcceptance(negociationToken: string) {
    await expireUnansweredEstimate(this.prismaService, negociationToken);
    return this.prismaService.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "EstimateNegociation" WHERE "negociationToken" = ${negociationToken} FOR UPDATE
      `;

      if (!locked.length) {
        throw new BadRequestException('Ce devis ne peut plus être accepté.');
      }

      const negotiation = await tx.estimateNegociation.findUnique({
        where: { negociationToken },
        select: {
          status: true,
          document: {
            select: {
              type: true,
              estimateStatus: true,
              paymentDueAt: true,
              isLastVersion: true,
              company: { select: { status: true } },
              contractPaymentPlan: {
                select: {
                  id: true,
                  authorizationToken: true,
                  cancelledAt: true,
                },
              },
            },
          },
        },
      });
      const estimate = negotiation?.document;
      const plan = estimate?.contractPaymentPlan;

      if (
        negotiation?.status !== 'PENDING' ||
        estimate?.type !== 'ESTIMATE' ||
        estimate.estimateStatus !== 'SENT' ||
        estimate.paymentDueAt < estimateExpirationCutoff() ||
        !estimate.isLastVersion ||
        estimate.company.status !== 'ACTIVE' ||
        !plan ||
        plan.cancelledAt
      ) {
        throw new BadRequestException('Ce devis ne peut plus être accepté.');
      }

      const requestedAt = new Date();
      await tx.contractPaymentPlan.updateMany({
        where: { id: plan.id, acceptanceRequestedAt: null, acceptedAt: null },
        data: {
          acceptanceRequestedAt: requestedAt,
          authorizationExpiresAt: new Date(
            requestedAt.getTime() + 30 * 86_400_000,
          ),
        },
      });
      return plan.authorizationToken;
    });
  }

  async getNegociationsByDocument(documentId: string, user: User) {
    const companyId = await this.getActiveCompanyId(user);

    return this.prismaService.estimateNegociation.findMany({
      where: { documentId, document: { companyId } },
      select: {
        id: true,
        negociationToken: true,
        message: true,
        status: true,
        createdAt: true,
        proposedPaymentStages: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getDocumentVersions(documentId: string, user: User) {
    const companyId = await this.getActiveCompanyId(user);
    const document = await this.prismaService.document.findFirst({
      where: { id: documentId, companyId },
      select: { versionGroupId: true, type: true },
    });

    if (!document) {
      throw new BadRequestException(
        "Document introuvable ou vous n'avez pas la permission d'y accéder.",
      );
    }

    const versions = await this.prismaService.document.findMany({
      where: {
        companyId,
        versionGroupId: document.versionGroupId ?? documentId,
        type: document.type,
      },
      select: {
        id: true,
        versionNumber: true,
        estimateStatus: true,
      },
      orderBy: { versionNumber: 'desc' },
    });
    const latestVersion = versions[0]?.versionNumber;

    return versions.map((version) => ({
      ...version,
      isEditable:
        document.type === 'ESTIMATE' &&
        version.estimateStatus === 'DRAFT' &&
        version.versionNumber === latestVersion,
    }));
  }

  async createNewDocumentVersion(
    documentId: string,
    user: User,
    planChoice?: 'ORIGINAL' | 'CLIENT',
  ) {
    if (planChoice && planChoice !== 'ORIGINAL' && planChoice !== 'CLIENT') {
      throw new BadRequestException(
        'Le choix du plan d’acomptes est invalide.',
      );
    }

    const companyId = await this.getActiveCompanyId(user, true);
    const sourceDocument = await this.prismaService.document.findFirst({
      where: {
        id: documentId,
        companyId,
        type: 'ESTIMATE',
        estimateStatus: 'SUPERSEDED',
        isLastVersion: true,
      },
      include: {
        services: true,
        invoicePaymentMode: true,
        contractPaymentPlan: {
          include: { stages: { orderBy: { sequence: 'asc' } } },
        },
      },
    });

    if (!sourceDocument || !sourceDocument.documentNumber) {
      throw new BadRequestException(
        'Seul un devis remplacé peut donner lieu à une nouvelle version.',
      );
    }

    assertValidDocumentLines(sourceDocument.services);

    return this.prismaService.$transaction(async (prisma) => {
      const latestVersion = await prisma.document.findFirst({
        where: {
          companyId,
          versionGroupId: sourceDocument.versionGroupId ?? sourceDocument.id,
          type: 'ESTIMATE',
        },
        orderBy: { versionNumber: 'desc' },
        select: { versionNumber: true },
      });

      if (planChoice && !sourceDocument.contractPaymentPlan) {
        throw new BadRequestException(
          'Ce devis ne comporte pas de plan d’acomptes.',
        );
      }

      let contractStages: ReturnType<typeof buildContractStages> | null = null;

      if (sourceDocument.contractPaymentPlan) {
        const negotiation = await prisma.estimateNegociation.findFirst({
          where: { documentId: sourceDocument.id, status: 'RENEGOCIATED' },
          orderBy: { createdAt: 'desc' },
          select: { proposedPaymentStages: true },
        });
        const proposed = negotiation?.proposedPaymentStages;
        const proposedStages =
          Array.isArray(proposed) && proposed.length > 0
            ? (proposed as Array<{
                kind: string;
                percentage: number;
                triggerCondition: string;
              }>)
            : null;
        const revisedStages =
          proposedStages &&
          (proposedStages.length !==
            sourceDocument.contractPaymentPlan.stages.length ||
            proposedStages.some((stage, index) => {
              const original =
                sourceDocument.contractPaymentPlan?.stages[index];
              return (
                stage.kind !== original?.kind ||
                stage.percentage !== original?.percentage ||
                stage.triggerCondition.trim() !==
                  original?.triggerCondition.trim()
              );
            }))
            ? proposedStages
            : null;

        if (revisedStages && !planChoice) {
          throw new BadRequestException(
            'Choisissez le plan d’acomptes du nouveau devis.',
          );
        }

        if (planChoice === 'CLIENT' && !revisedStages) {
          throw new BadRequestException(
            'Aucune proposition d’acomptes du client n’est disponible.',
          );
        }

        contractStages =
          planChoice === 'CLIENT' && revisedStages
            ? buildContractStages(
                sourceDocument.contractPaymentPlan.totalAmountInCents,
                revisedStages.filter((stage) => stage.kind === 'DEPOSIT'),
                revisedStages.find((stage) => stage.kind === 'BALANCE')
                  ?.triggerCondition,
              )
            : sourceDocument.contractPaymentPlan.stages.map((stage) => ({
                sequence: stage.sequence,
                kind: stage.kind,
                percentage: stage.percentage,
                amountInCents: stage.amountInCents,
                triggerCondition: stage.triggerCondition,
              }));
      }

      const document = await prisma.document.create({
        data: {
          companyId,
          type: 'ESTIMATE',
          versionGroupId: sourceDocument.versionGroupId ?? sourceDocument.id,
          versionNumber: (latestVersion?.versionNumber ?? 0) + 1,
          isLastVersion: true,
          clientName: sourceDocument.clientName,
          clientEmail: sourceDocument.clientEmail,
          clientAddress: sourceDocument.clientAddress,
          clientCity: sourceDocument.clientCity,
          clientPostalCode: sourceDocument.clientPostalCode,
          clientCountry: sourceDocument.clientCountry,
          clientType: sourceDocument.clientType,
          clientSiren: sourceDocument.clientSiren,
          clientVatNumber: sourceDocument.clientVatNumber,
          clientElectronicAddress: sourceDocument.clientElectronicAddress,
          clientElectronicAddressScheme:
            sourceDocument.clientElectronicAddressScheme,
          operationNature: sourceDocument.operationNature,
          clientIsVatTaxable: sourceDocument.clientIsVatTaxable,
          clientForeignIdentifier: sourceDocument.clientForeignIdentifier,
          deliveryAddress: sourceDocument.deliveryAddress,
          deliveryCity: sourceDocument.deliveryCity,
          deliveryPostalCode: sourceDocument.deliveryPostalCode,
          deliveryCountry: sourceDocument.deliveryCountry,
          currencyCode: sourceDocument.currencyCode,
          isVatExempt: sourceDocument.isVatExempt,
          vatExemptionReason: sourceDocument.vatExemptionReason,
          totalPriceExcludingTax: sourceDocument.totalPriceExcludingTax,
          totalPrice: sourceDocument.totalPrice,
          paymentDueAt: sourceDocument.paymentDueAt,
          estimateStatus: 'DRAFT',
          invoiceStatus: 'DRAFT',
        },
      });

      await prisma.document.update({
        where: { id: sourceDocument.id },
        data: { isLastVersion: false },
      });

      await prisma.documentService.createMany({
        data: sourceDocument.services.map((service) => ({
          documentId: document.id,
          description: service.description,
          quantity: service.quantity,
          unitPrice: service.unitPrice,
          unit: service.unit,
          itemType: service.itemType,
          taxRate: service.taxRate,
          wtPrice: service.wtPrice,
          totalPrice: service.totalPrice,
        })),
      });

      if (sourceDocument.invoicePaymentMode?.paymentMode === 'INSTALMENTS') {
        const sourcePaymentMode = sourceDocument.invoicePaymentMode;

        if (
          !sourcePaymentMode.firstDueDate ||
          (sourcePaymentMode.numberOfInstalments !== 2 &&
            sourcePaymentMode.numberOfInstalments !== 3)
        ) {
          throw new BadRequestException(
            'Les détails du paiement en plusieurs fois du devis sont incomplets.',
          );
        }

        await this.syncInvoiceInstalmentPlan(
          prisma,
          document,
          {
            numberOfInstalments: sourcePaymentMode.numberOfInstalments,
            firstDueDate: sourcePaymentMode.firstDueDate
              .toISOString()
              .slice(0, 10),
          },
          sourcePaymentMode.paymentModeFrequency,
        );
      }

      if (sourceDocument.contractPaymentPlan && contractStages) {
        await prisma.contractPaymentPlan.create({
          data: {
            estimateId: document.id,
            totalAmountInCents:
              sourceDocument.contractPaymentPlan.totalAmountInCents,
            stages: { create: contractStages },
          },
        });
      }

      return { document };
    });
  }

  private getOperationNatureFromLineItems(
    lineItems: Array<{ itemType?: 'GOODS' | 'SERVICES' }>,
  ): 'GOODS' | 'SERVICES' | 'MIXED' {
    const itemTypes = new Set(
      lineItems.map((lineItem) => lineItem.itemType ?? 'SERVICES'),
    );

    if (itemTypes.has('GOODS') && itemTypes.has('SERVICES')) {
      return 'MIXED';
    }

    return itemTypes.has('GOODS') ? 'GOODS' : 'SERVICES';
  }

  private async getActiveCompanyId(
    user: User,
    requireActive = false,
  ): Promise<string> {
    if (!user.lastConnectedCompanyId) {
      throw new BadRequestException(
        'Sélectionnez une entreprise avant de gérer des factures.',
      );
    }

    const isCompanyUser = await this.isCompanyUser(
      user.id,
      user.lastConnectedCompanyId,
    );

    if (!isCompanyUser) {
      throw new BadRequestException(
        'Entreprise active introuvable ou accès non autorisé.',
      );
    }

    if (requireActive) {
      const company = await this.prismaService.company.findUnique({
        where: { id: user.lastConnectedCompanyId },
        select: { status: true },
      });

      if (!company || company.status === 'CLOSED') {
        throw new BadRequestException(
          'Une entreprise fermée ne peut pas créer de factures.',
        );
      }
    }

    return user.lastConnectedCompanyId;
  }

  async massDeleteDocuments(documentIds: string[], user: User) {
    try {
      const companyId = await this.getActiveCompanyId(user);
      const issuedCount = await this.prismaService.document.count({
        where: {
          id: { in: documentIds },
          companyId,
          OR: [
            { documentNumber: { not: null } },
            { sentAt: { not: null } },
            { type: 'INVOICE', invoiceStatus: { not: 'DRAFT' } },
            { type: 'ESTIMATE', estimateStatus: { not: 'DRAFT' } },
          ],
        },
      });

      if (issuedCount) {
        throw new BadRequestException(
          'Un document émis ne peut pas être supprimé.',
        );
      }

      const protectedDocuments = await this.prismaService.document.count({
        where: {
          id: { in: documentIds },
          companyId,
          OR: [
            { contractPaymentPlan: { isNot: null } },
            { contractStageInvoice: { isNot: null } },
            { type: 'ESTIMATE', versionNumber: { gt: 1 } },
          ],
        },
      });

      if (protectedDocuments) {
        throw new BadRequestException(
          'Les documents contractuels et les versions de devis doivent être supprimés individuellement.',
        );
      }

      const deleteResult = await this.prismaService.document.deleteMany({
        where: {
          id: { in: documentIds },
          companyId,
          documentNumber: null,
          sentAt: null,
          OR: [
            { type: 'INVOICE', invoiceStatus: 'DRAFT' },
            { type: 'ESTIMATE', estimateStatus: 'DRAFT' },
          ],
        },
      });

      if (deleteResult.count === 0) {
        throw new BadRequestException(
          'Aucun document supprimé. Vérifiez les IDs fournis.',
        );
      }

      return {
        success: true,
        message: `${deleteResult.count} document(s) supprimé(s) avec succès.`, // dire que la suppssion inclu aussi les différentes versions des documents
      };
    } catch (error: unknown) {
      if (error instanceof HttpException) {
        throw error;
      }

      console.error('Error deleting documents:', error);
      throw new InternalServerErrorException(
        'Une erreur est survenue lors de la suppression des documents.',
      );
    }
  }

  async deleteDraftDocument(documentId: string, user: User) {
    try {
      const companyId = await this.getActiveCompanyId(user);
      const deleteResult = await this.prismaService.$transaction(async (tx) => {
        const draft = await tx.document.findFirst({
          where: {
            id: documentId,
            companyId,
            documentNumber: null,
            sentAt: null,
            OR: [
              { type: 'ESTIMATE', estimateStatus: 'DRAFT' },
              { type: 'INVOICE', invoiceStatus: 'DRAFT' },
            ],
          },
          include: { contractStageInvoice: true },
        });

        if (!draft || (draft.contractStageInvoice && draft.sentAt)) {
          return { count: 0 };
        }

        if (draft.contractStageInvoice) {
          await tx.contractPaymentStage.update({
            where: { id: draft.contractStageInvoice.id },
            data: { invoiceId: null },
          });
        }

        const deleted = await tx.document.deleteMany({
          where: {
            id: documentId,
            companyId,
            documentNumber: null,
            sentAt: null,
            OR: [
              { type: 'ESTIMATE', estimateStatus: 'DRAFT' },
              { type: 'INVOICE', invoiceStatus: 'DRAFT' },
            ],
          },
        });

        if (
          deleted.count &&
          draft.type === 'ESTIMATE' &&
          draft.versionNumber > 1
        ) {
          const previous = await tx.document.findFirst({
            where: {
              companyId,
              type: 'ESTIMATE',
              versionGroupId: draft.versionGroupId ?? draft.id,
              versionNumber: { lt: draft.versionNumber },
            },
            orderBy: { versionNumber: 'desc' },
            select: { id: true },
          });

          if (previous) {
            await tx.document.update({
              where: { id: previous.id },
              data: { isLastVersion: true },
            });
          }
        }

        return deleted;
      });

      if (deleteResult.count === 0) {
        throw new BadRequestException(
          'Seul un brouillon de votre entreprise active peut être supprimé.',
        );
      }

      return {
        success: true,
        message: 'Brouillon supprimé avec succès.',
      };
    } catch (error: unknown) {
      if (error instanceof HttpException) {
        throw error;
      }

      throw new InternalServerErrorException(
        'Une erreur est survenue lors de la suppression du brouillon.',
      );
    }
  }

  async sendDocumentToClient(
    documentId: string,
    user: User,
    sendData: SendDocumentToClientDto = {},
  ) {
    let deliveryClaimed = false;
    let mailAttempted = false;

    try {
      const document = await this.getDocumentById(documentId, user, true);

      if (!document) {
        throw new BadRequestException(
          "Document introuvable ou vous n'avez pas la permission d'y accéder.",
        );
      }

      const canSend = await this.isCompanyUser(user.id, document.companyId);

      if (!canSend) {
        throw new BadRequestException(
          "Vous n'avez pas la permission d'envoyer ce document.",
        );
      }

      const isDraft =
        document.type === 'INVOICE'
          ? document.invoiceStatus === 'DRAFT'
          : document.estimateStatus === 'DRAFT';

      if (!isDraft && document.deliveryState !== 'FAILED') {
        throw new ConflictException(
          'Ce document a déjà été émis ou son envoi doit être vérifié.',
        );
      }

      await this.assertCompanyCanSendDocuments(document.companyId);

      const isInvoice = document.type === 'INVOICE';
      const contractStage = document.contractStageInvoice;

      if (contractStage?.plan.cancelledAt || contractStage?.cancelledAt) {
        throw new BadRequestException(
          'Ce contrat est annulé. Aucune nouvelle facture de jalon ne peut être émise.',
        );
      }

      if (
        contractStage?.kind === 'BALANCE' &&
        contractStage.plan.stages.some(
          (stage) =>
            stage.kind === 'DEPOSIT' &&
            (!stage.invoice ||
              !['PAID', 'PAID_MANUALLY'].includes(stage.invoice.invoiceStatus)),
        )
      ) {
        throw new BadRequestException(
          'Les factures d’acompte doivent être encaissées avant l’émission de la facture finale.',
        );
      }

      const company = await this.getInvoiceCompany(document.companyId);
      const paymentDetails =
        isInvoice && !contractStage
          ? await this.getPaymentModeDetails(document.id)
          : null;
      const issued = await this.issueDocument(document);
      deliveryClaimed = true;
      const numberedDocument = { ...document, ...issued };

      const negociation = !isInvoice
        ? ((await this.prismaService.estimateNegociation.findFirst({
            where: { documentId: document.id, status: 'PENDING' },
          })) ??
          (await this.prismaService.estimateNegociation.create({
            data: {
              documentId: document.id,
              message: '',
              proposedTotalPrice: document.totalPrice,
              negociationToken: randomBytes(16).toString('hex'),
            },
          })))
        : null;
      const documentUrl = negociation
        ? `${process.env.FRONTEND_URL}/negociations?token=${negociation.negociationToken}`
        : null;

      const existingPaymentAccess =
        isInvoice && !contractStage
          ? await this.prismaService.invoicePublicAccess.findUnique({
              where: { invoiceId: document.id },
              select: {
                accessToken: true,
                expiresAt: true,
                invoicePaymentLink: { select: { linkStatus: true } },
              },
            })
          : null;
      const reusablePaymentLink =
        existingPaymentAccess &&
        existingPaymentAccess.expiresAt > new Date() &&
        existingPaymentAccess.invoicePaymentLink.linkStatus === 'VALID'
          ? `${process.env.FRONTEND_URL ?? 'http://localhost:3000'}/payment?token=${existingPaymentAccess.accessToken}`
          : null;
      const paymentLink =
        isInvoice && !contractStage
          ? (reusablePaymentLink ??
            (await this.createInvoicePaymentLink(
              paymentDetails!.paymentMode,
              numberedDocument,
              company!,
              user,
              paymentDetails!.instalmentsDetails,
            )))
          : undefined;

      const documentPdf = await this.pdfService.generate({
        ...numberedDocument,
        company,
      });

      if (isInvoice) {
        await this.facturXService.archive(document.id, user);
      }

      await this.storeDocumentPdf(document.id, document.companyId, documentPdf);

      if (isInvoice) {
        await this.markInvoiceAsDelivered(
          document.id,
          document.totalPrice,
          issued.sentAt!,
        );
      }

      const mailContent = contractStage
        ? this.mailService.createContractStageInvoiceMail({
            kind: contractStage.kind,
            clientName: document.clientName,
            documentNumber: numberedDocument.documentNumber,
            estimateNumber: contractStage.plan.estimate.documentNumber,
            totalPrice: document.totalPrice,
            paymentDueAt: document.paymentDueAt,
            companyName: company.name,
            companyEmail: company.email,
          })
        : isInvoice
          ? this.mailService.createInvoiceMail({
              clientName: document.clientName,
              documentNumber: numberedDocument.documentNumber,
              totalPrice: document.totalPrice,
              paymentDueAt: document.paymentDueAt,
              companyName: company.name,
              companyEmail: company.email,
              paymentLink: paymentLink!,
            })
          : this.mailService.createEstimateMail({
              clientName: document.clientName,
              documentNumber: numberedDocument.documentNumber,
              totalPrice: document.totalPrice,
              paymentDueAt: document.paymentDueAt,
              senderName: `${user.firstname} ${user.lastname}`,
              documentUrl: documentUrl!,
            });

      mailAttempted = true;
      await this.mailService.sendMail({
        to: document.clientEmail,
        ...mailContent,
        attachments: [
          this.createDocumentAttachment(
            document.id,
            numberedDocument.documentNumber,
            documentPdf,
            isInvoice ? 'facture' : 'devis',
          ),
        ],
      });

      await this.prismaService.document.update({
        where: { id: document.id },
        data: { deliveryState: 'DELIVERED' },
      });

      if (
        isInvoice &&
        document.clientType === 'INDIVIDUAL' &&
        ['FR', 'FRA', 'FRANCE'].includes(
          document.clientCountry.trim().toUpperCase(),
        ) &&
        this.configService.get<string>(
          'SUPERPDP_TRANSACTION_EREPORTING_ENABLED',
        ) === 'true'
      ) {
        try {
          await this.superPdpEreportingService.submitB2CTransaction({
            companyId: document.companyId,
            documentId: document.id,
            userId: user.id,
          });
        } catch (error) {
          console.error('E-reporting B2C automatique impossible:', error);
        }
      }

      if (isInvoice && document.clientType === 'BUSINESS') {
        try {
          await this.superPdpB2bService.send({
            companyId: document.companyId,
            documentId: document.id,
            user,
          });
        } catch (error) {
          // The invoice email has already been sent. The B2B transmission
          // service persists a retryable FAILED status when it could start;
          // never turn a temporary platform issue into a failed client send.
          console.error(
            'Transmission B2B SuperPDP automatique impossible:',
            error,
          );
        }
      }

      return {
        success: true,
        message: 'Document envoyé au client avec succès.',
        documentNumber: numberedDocument.documentNumber,
      };
    } catch (error: unknown) {
      if (deliveryClaimed) {
        await this.prismaService.document.updateMany({
          where: { id: documentId, deliveryState: 'IN_PROGRESS' },
          data: { deliveryState: mailAttempted ? 'UNCERTAIN' : 'FAILED' },
        });

        if (mailAttempted) {
          console.error('Résultat de l’envoi du document incertain:', error);
          throw new ConflictException(
            'L’envoi doit être vérifié avant toute nouvelle tentative.',
          );
        }
      }

      if (error instanceof HttpException) {
        throw error;
      }

      console.error('Error sending document to client:', error);
      throw new InternalServerErrorException(
        "Une erreur est survenue lors de l'envoi du document au client.",
      );
    }
  }

  private async issueDocument(document: {
    id: string;
    companyId: string;
    type: 'INVOICE' | 'ESTIMATE';
    versionNumber: number;
    versionGroupId: string | null;
  }): Promise<{
    documentNumber: string;
    sentAt: Date;
    lateTerms?: string | null;
  }> {
    return this.prismaService.$transaction(async (tx) => {
      const current = await tx.document.findUniqueOrThrow({
        where: { id: document.id },
      });

      if (
        current.deliveryState === 'FAILED' &&
        current.documentNumber &&
        current.sentAt
      ) {
        const claimed = await tx.document.updateMany({
          where: { id: current.id, deliveryState: 'FAILED' },
          data: { deliveryState: 'IN_PROGRESS' },
        });

        if (claimed.count !== 1) {
          throw new ConflictException('Un envoi est déjà en cours.');
        }

        return {
          documentNumber: current.documentNumber,
          lateTerms: current.lateTerms,
          sentAt: current.sentAt,
        };
      }

      if (
        current.documentNumber ||
        current.sentAt ||
        current.deliveryState !== 'NOT_STARTED' ||
        (current.type === 'INVOICE'
          ? current.invoiceStatus !== 'DRAFT'
          : current.estimateStatus !== 'DRAFT')
      ) {
        throw new ConflictException(
          'Ce document a déjà été émis ou son envoi doit être vérifié.',
        );
      }

      const year = new Date().getFullYear();
      let documentNumber: string | undefined;

      if (current.type === 'ESTIMATE' && current.versionNumber > 1) {
        const previous = await tx.document.findFirst({
          where: {
            companyId: current.companyId,
            type: 'ESTIMATE',
            versionGroupId: current.versionGroupId ?? current.id,
            versionNumber: { lt: current.versionNumber },
            documentNumber: { not: null },
          },
          orderBy: { versionNumber: 'desc' },
          select: { documentNumber: true },
        });
        documentNumber = previous?.documentNumber ?? undefined;

        if (!documentNumber) {
          throw new ConflictException(
            'La référence du devis précédent est introuvable.',
          );
        }
      } else {
        const counter = await tx.documentNumberCounter.upsert({
          where: {
            companyId_type_year: {
              companyId: current.companyId,
              type: current.type,
              year,
            },
          },
          create: {
            companyId: current.companyId,
            type: current.type,
            year,
            lastNumber: 1,
          },
          update: { lastNumber: { increment: 1 } },
          select: { lastNumber: true },
        });
        documentNumber = `#${current.type === 'INVOICE' ? 'FACT' : 'DEV'}-${year}-${String(counter.lastNumber).padStart(4, '0')}`;
      }

      const sentAt = new Date();

      if (current.versionNumber === 1 && sentAt.getFullYear() !== year) {
        throw new ConflictException(
          'Le changement d’année nécessite une nouvelle tentative d’émission.',
        );
      }

      const snapshot = await snapshotTerms(tx, current, sentAt);
      const lateTerms = snapshot?.lateTerms ?? null;

      const claimed = await tx.document.updateMany({
        where: {
          id: current.id,
          documentNumber: null,
          sentAt: null,
          deliveryState: 'NOT_STARTED',
          ...(current.type === 'INVOICE'
            ? { invoiceStatus: 'DRAFT' }
            : { estimateStatus: 'DRAFT' }),
        },
        data: {
          ...snapshot,
          documentNumber,
          sentAt,
          deliveryState: 'IN_PROGRESS',
          ...(current.type === 'INVOICE'
            ? { invoiceStatus: 'PENDING' }
            : { estimateStatus: 'SENT' }),
        },
      });

      if (claimed.count !== 1) {
        throw new ConflictException('Un envoi est déjà en cours.');
      }

      return { documentNumber, sentAt, lateTerms };
    });
  }

  async retryInvoicePayment(documentId: string, user: User) {
    try {
      const document = await this.getDocumentById(documentId, user, true);

      if (document?.contractStageInvoice) {
        throw new BadRequestException(
          'Relancez le prélèvement du jalon depuis le devis contractuel.',
        );
      }

      if (
        document.type !== 'INVOICE' ||
        document.invoiceStatus !== 'REJECTED'
      ) {
        throw new BadRequestException(
          'Seule une facture dont le paiement a été refusé peut être relancée.',
        );
      }

      const canRetryPayment = await this.isCompanyUser(
        user.id,
        document.companyId,
      );

      if (!canRetryPayment) {
        throw new BadRequestException(
          "Vous n'avez pas la permission de relancer ce paiement.",
        );
      }

      const { paymentMode, instalmentsDetails } =
        await this.getPaymentModeDetails(documentId);

      const company = await this.getInvoiceCompany(document.companyId);
      const paymentLink = await this.createInvoicePaymentLink(
        paymentMode,
        document,
        company,
        user,
        instalmentsDetails,
      );
      const invoicePdf = await this.pdfService.generate({
        ...document,
        company,
      });
      const mailContent = this.mailService.createInvoicePaymentRetryMail({
        clientName: document.clientName,
        documentNumber: document.documentNumber,
        totalPrice: document.totalPrice,
        paymentDueAt: document.paymentDueAt,
        companyName: company.name,
        companyEmail: company.email,
        paymentLink,
      });

      await this.mailService.sendMail({
        to: document.clientEmail,
        ...mailContent,
        attachments: [
          this.createDocumentAttachment(
            document.id,
            document.documentNumber,
            invoicePdf,
          ),
        ],
      });

      await this.prismaService.document.update({
        where: { id: document.id },
        data: { invoiceStatus: 'PENDING' },
      });

      return {
        success: true,
        message: 'Un nouveau lien de paiement a été envoyé au client.',
      };
    } catch (error: unknown) {
      if (error instanceof HttpException) {
        throw error;
      }

      console.error('Error retrying invoice payment:', error);
      throw new InternalServerErrorException(
        'Une erreur est survenue lors de la relance du paiement.',
      );
    }
  }

  async resendInvoicePaymentLink(documentId: string, user: User) {
    const document = await this.getDocumentById(documentId, user, true);

    if (
      document.type !== 'INVOICE' ||
      !document.sentAt ||
      !['PENDING', 'OVERDUE'].includes(document.invoiceStatus ?? '') ||
      document.contractStageInvoice
    ) {
      throw new BadRequestException(
        'Seule une facture en attente ou échue à paiement unique peut recevoir ce lien.',
      );
    }

    if (!(await this.isCompanyUser(user.id, document.companyId))) {
      throw new BadRequestException(
        "Vous n'avez pas la permission de renvoyer ce lien.",
      );
    }

    const { paymentMode } = await this.getPaymentModeDetails(documentId);

    if (paymentMode !== 'ONE_TIME') {
      throw new BadRequestException(
        'Utilisez le suivi des échéances pour cette facture.',
      );
    }

    const refreshed = await this.gocardlessProvider.getCurrentOneTimeFlow(
      documentId,
      { renewPublicAccess: true },
    );

    if (!refreshed.url) {
      throw new BadRequestException(
        refreshed.message ?? 'Le lien de paiement ne peut pas être renouvelé.',
      );
    }

    const company = await this.getInvoiceCompany(document.companyId);
    const frontendUrl =
      this.configService.get<string>('FRONTEND_URL') ?? 'http://localhost:3000';
    const paymentLink = `${frontendUrl}/payment?token=${refreshed.accessToken}`;
    const mailContent = this.mailService.createInvoicePaymentLinkResendMail({
      clientName: document.clientName,
      documentNumber: document.documentNumber,
      totalPrice: document.totalPrice,
      paymentDueAt: document.paymentDueAt,
      companyName: company.name,
      companyEmail: company.email,
      paymentLink,
    });
    const invoicePdf = await this.pdfService.generate({ ...document, company });
    await this.mailService.sendMail({
      to: document.clientEmail,
      ...mailContent,
      attachments: [
        this.createDocumentAttachment(
          document.id,
          document.documentNumber,
          invoicePdf,
        ),
      ],
    });
    return {
      success: true,
      message: 'Le lien de paiement a été renvoyé au client.',
    };
  }

  async resendInstalmentMandateAuthorisation(documentId: string, user: User) {
    const document = await this.getDocumentById(documentId, user, true);

    if (document.type !== 'INVOICE') {
      throw new BadRequestException('Cette action est réservée aux factures.');
    }

    const { paymentMode, instalmentsDetails } =
      await this.getPaymentModeDetails(documentId);

    if (paymentMode !== 'INSTALMENTS') {
      throw new BadRequestException(
        'Cette facture ne comporte pas de paiement en plusieurs fois.',
      );
    }

    if (
      !(await this.gocardlessInstalmentRetryService.requiresMandateReauthorisation(
        documentId,
        user,
      ))
    ) {
      throw new BadRequestException(
        'Aucune nouvelle autorisation de mandat n’est requise pour cette facture.',
      );
    }

    const company = await this.getInvoiceCompany(document.companyId);
    const paymentLink = await this.createInvoicePaymentLink(
      paymentMode,
      document,
      company,
      user,
      instalmentsDetails,
    );
    const mailContent = this.mailService.createInstalmentMandateRenewalMail({
      clientName: document.clientName,
      documentNumber: document.documentNumber,
      totalPrice: document.totalPrice,
      paymentDueAt: document.paymentDueAt,
      companyName: company.name,
      companyEmail: company.email,
      paymentLink,
    });
    await this.mailService.sendMail({
      to: document.clientEmail,
      ...mailContent,
    });

    return {
      success: true,
      message:
        'Une nouvelle autorisation de prélèvement a été envoyée au client.',
    };
  }

  async getPaymentModeDetails(documentId: string): Promise<{
    paymentMode: CreatePaymentLinkInput['paymentMode'];
    instalmentsDetails: CreatePaymentLinkInput['instalments_details'];
  }> {
    const paymentMode = await this.prismaService.invoicePaymentMode.findUnique({
      where: { invoiceId: documentId },
    });

    if (!paymentMode) {
      return { paymentMode: 'ONE_TIME', instalmentsDetails: undefined };
    }

    let instalmentsDetails: CreatePaymentLinkInput['instalments_details'];

    if (paymentMode.paymentMode === 'INSTALMENTS') {
      if (
        !paymentMode.paymentModeFrequency ||
        (paymentMode.numberOfInstalments !== 2 &&
          paymentMode.numberOfInstalments !== 3) ||
        !paymentMode.firstDueDate ||
        !paymentMode.amountPerInstalmentInCents
      ) {
        throw new BadRequestException(
          'Les détails des échéances de cette facture sont incomplets.',
        );
      }

      instalmentsDetails = {
        frequency: paymentMode.paymentModeFrequency,
        numberOfInstalments: paymentMode.numberOfInstalments,
        amountPerInstalmentInCents: paymentMode.amountPerInstalmentInCents,
      };
    }

    return {
      paymentMode: paymentMode.paymentMode,
      instalmentsDetails,
    };
  }

  async isCompanyUser(userId: string, companyId: string): Promise<boolean> {
    const companyUser = await this.prismaService.companyUser.findFirst({
      where: {
        userId,
        companyId,
        company: { status: 'ACTIVE' },
      },
    });

    return !!companyUser;
  }

  private async createInvoicePaymentLink(
    paymentMode: CreatePaymentLinkInput['paymentMode'],
    document: {
      id: string;
      documentNumber: string | null;
      totalPrice: number;
      clientName: string;
      clientType: $Enums.ElectronicInvoiceClientType | null;
      clientEmail: string;
      clientAddress: string;
      clientCity: string;
      clientPostalCode: string;
      clientCountry: string;
      paymentDueAt: Date;
    },
    company: { id: string; name: string; email: string; IBAN: string },
    user: User,
    instalmentsDetails: CreatePaymentLinkInput['instalments_details'],
  ): Promise<string> {
    if (paymentMode === 'INSTALMENTS') {
      await this.planAccessService.assertFeatureAvailable(
        company.id,
        'instalments',
      );
    }

    const paymentAccessToken = randomBytes(32).toString('hex');
    const paymentProvider = this.configService.get<'BRIDGE' | 'GOCARDLESS'>(
      'PAYMENT_PROVIDER',
    );

    if (!paymentProvider) {
      throw new InternalServerErrorException(
        "Le fournisseur de paiement n'est pas configuré.",
      );
    }

    const paymentLinkData: CreatePaymentLinkInput = {
      paymentMode,
      instalments_details: instalmentsDetails,
      description: `Paiement de la facture ${document.documentNumber} pour ${document.clientName}`,
      invoiceId: document.id,
      // Bridge expects an amount in euros, whereas GoCardless expects cents.
      amount:
        paymentProvider === 'GOCARDLESS'
          ? Math.round(document.totalPrice * 100)
          : document.totalPrice,
      currency: 'EUR',
      companyId: company.id,
      customer: {
        email: document.clientEmail,
        ...customerDetailsFromDocument(document),
      },
    };

    await this.paymentService.createPaymentLink(
      paymentProvider,
      paymentLinkData,
      paymentAccessToken,
    );

    const frontendUrl = process.env.FRONTEND_URL ?? 'http://localhost:3000';
    return `${frontendUrl}/payment?token=${paymentAccessToken}`;
  }

  async getPublicPaymentByToken(accessToken: string) {
    const publicAccess =
      await this.prismaService.invoicePublicAccess.findUnique({
        where: { accessToken: accessToken },
        include: {
          invoice: {
            select: {
              id: true,
              type: true,
              sentAt: true,
              documentNumber: true,
              paymentDueAt: true,
              totalPrice: true,
              totalPriceExcludingTax: true,
              lateEvents: {
                where: {
                  action: { in: ['CLAIM', 'REVERSE', 'SETTLE', 'WAIVE'] },
                },
                select: {
                  id: true,
                  statement: true,
                  reference: true,
                  cents: true,
                  action: true,
                },
                orderBy: { createdAt: 'asc' },
              },
              services: {
                select: {
                  id: true,
                  description: true,
                  quantity: true,
                  unit: true,
                  taxRate: true,
                  totalPrice: true,
                },
              },
              invoicePaymentMode: { select: { paymentMode: true } },
              invoiceInstalmentPlan: {
                select: {
                  invoicePaymentInstalments: {
                    select: {
                      instalmentNumber: true,
                      amountInCents: true,
                      dueDate: true,
                      instalmentStatus: true,
                    },
                    orderBy: { instalmentNumber: 'asc' },
                  },
                },
              },
              company: {
                select: {
                  id: true,
                  logoUpdatedAt: true,
                  status: true,
                  name: true,
                  email: true,
                  address: true,
                  postalCode: true,
                  city: true,
                  country: true,
                },
              },
            },
          },
          invoicePaymentLink: true,
        },
      });

    if (
      !publicAccess ||
      publicAccess.expiresAt < new Date() ||
      publicAccess.invoice.type !== 'INVOICE' ||
      !publicAccess.invoice.sentAt
    ) {
      throw new BadRequestException(
        'Ce lien de paiement est invalide ou expiré.',
      );
    }

    const instalmentFlow =
      publicAccess.invoice.invoicePaymentMode?.paymentMode === 'INSTALMENTS' &&
      publicAccess.invoice.company.status === 'ACTIVE' &&
      publicAccess.invoicePaymentLink.provider === 'GOCARDLESS'
        ? await this.gocardlessProvider.getCurrentInstalmentFlow(
            publicAccess.invoice.id,
            accessToken,
          )
        : null;

    const oneTimeFlow =
      publicAccess.invoice.invoicePaymentMode?.paymentMode !== 'INSTALMENTS' &&
      publicAccess.invoice.company.status === 'ACTIVE' &&
      publicAccess.invoicePaymentLink.provider === 'GOCARDLESS'
        ? await this.gocardlessProvider.getCurrentOneTimeFlow(
            publicAccess.invoice.id,
            { accessToken },
          )
        : null;

    const { lateEvents = [], ...invoice } = publicAccess.invoice;
    return {
      fees: publicStatements(lateEvents),
      paymentLink: instalmentFlow
        ? instalmentFlow.url
        : oneTimeFlow
          ? oneTimeFlow.url
          : publicAccess.invoice.company.status === 'ACTIVE' &&
              publicAccess.invoicePaymentLink.linkStatus === 'VALID'
            ? publicAccess.invoicePaymentLink.url
            : null,
      paymentMessage: instalmentFlow?.message ?? oneTimeFlow?.message,
      expiresAt: publicAccess.expiresAt,
      document: invoice,
    };
  }

  private async getInvoiceCompany(companyId: string) {
    const company = await this.prismaService.company.findUnique({
      where: { id: companyId },
      select: {
        id: true,
        name: true,
        email: true,
        phoneNumber: true,
        siren: true,
        address: true,
        postalCode: true,
        city: true,
        country: true,
        vatNumber: true,
        legalStatus: true,
        bank: true,
        IBAN: true,
        BIC: true,
        logo: { select: { s3Key: true, contentType: true } },
      },
    });

    if (!company) {
      throw new BadRequestException('Entreprise introuvable pour ce document.');
    }

    return company;
  }

  /** A draft is deliberately not concerned by this check: only publication is. */
  private async assertCompanyCanSendDocuments(companyId: string) {
    const company = await this.prismaService.company.findUnique({
      where: { id: companyId },
      select: {
        companyPaymentAccount: { select: { verificationStatus: true } },
        electronicInvoicingConnection: { select: { status: true } },
      },
    });

    if (!company?.companyPaymentAccount) {
      throw new BadRequestException(
        'L’envoi est impossible : créez et reliez d’abord le compte GoCardless de cette entreprise.',
      );
    }

    if (company.companyPaymentAccount.verificationStatus !== 'VERIFIED') {
      throw new BadRequestException(
        'L’envoi est impossible : le compte GoCardless de cette entreprise doit être vérifié.',
      );
    }

    if (company.electronicInvoicingConnection?.status !== 'ACTIVE') {
      throw new BadRequestException(
        'L’envoi est impossible : créez, reliez et vérifiez d’abord le compte SuperPDP de cette entreprise.',
      );
    }
  }

  private createDocumentAttachment(
    documentId: string,
    documentNumber: string | null,
    content: Buffer,
    kind: 'facture' | 'devis' = 'facture',
  ) {
    const safeNumber =
      documentNumber?.replace(/[^a-zA-Z0-9]/g, '') ?? documentId;

    return {
      filename: `${kind}-${safeNumber}.pdf`,
      content,
      contentType: 'application/pdf',
    };
  }

  private async markInvoiceAsDelivered(
    documentId: string,
    totalPrice: number,
    issuedAt?: Date,
  ) {
    await this.prismaService.$transaction(async (prisma) => {
      const paymentMode = await prisma.invoicePaymentMode.findUnique({
        where: { invoiceId: documentId },
      });

      if (paymentMode?.paymentMode === 'INSTALMENTS') {
        const existingPlan = await prisma.invoiceInstalmentPlan.findUnique({
          where: { invoiceId: documentId },
          select: { id: true },
        });

        if (existingPlan) {
          return;
        }

        const firstDueDate = paymentMode.firstDueDate;
        const numberOfInstalments = paymentMode.numberOfInstalments;
        const frequency = paymentMode.paymentModeFrequency;

        if (
          !firstDueDate ||
          (numberOfInstalments !== 2 && numberOfInstalments !== 3) ||
          !frequency
        ) {
          throw new BadRequestException(
            'Les détails des échéances de cette facture sont incomplets.',
          );
        }

        const paymentAccess = await prisma.invoicePublicAccess.findUnique({
          where: { invoiceId: documentId },
          include: { invoicePaymentLink: true },
        });

        if (!paymentAccess?.invoicePaymentLink) {
          throw new BadRequestException(
            'Le lien de paiement de cette facture est introuvable.',
          );
        }

        const totalAmountInCents = Math.round(totalPrice * 100);
        const schedule = buildInstalmentSchedule(
          totalAmountInCents,
          numberOfInstalments,
          firstDueDate,
          frequency,
        );
        const authorizationDeadline = new Date(
          firstDueDate.getTime() -
            REMINDER_RULES.INSTALMENT_AUTHORIZATION_LEAD_DAYS *
              24 *
              60 *
              60 *
              1000,
        );

        await prisma.invoiceInstalmentPlan.create({
          data: {
            invoiceId: documentId,
            totalAmountInCents,
            numberOfInstalments,
            amountPerInstalmentInCents: Math.floor(
              totalAmountInCents / numberOfInstalments,
            ),
            startDate: firstDueDate,
            authorizationDeadline,
            providerReference:
              paymentAccess.invoicePaymentLink.providerReference,
            invoicePaymentInstalments: {
              create: schedule.map((instalment) => ({
                instalmentNumber: instalment.sequence,
                amountInCents: instalment.amountInCents,
                dueDate: instalment.dueDate,
              })),
            },
          },
        });
      }

      await prisma.document.update({
        where: { id: documentId },
        data: { invoiceStatus: 'PENDING', sentAt: issuedAt ?? new Date() },
      });
    });
  }

  async manuallyMarkInvoiceAsPaid(documentId: string, user: User) {
    try {
      const activeCompanyId = await this.getActiveCompanyId(user, true);
      const isCompanyUser = await this.isCompanyUser(user.id, activeCompanyId);

      if (!isCompanyUser) {
        throw new BadRequestException(
          "Vous n'avez pas la permission de marquer cette facture comme payée.",
        );
      }

      const document = await this.prismaService.document.findUnique({
        where: { id: documentId, companyId: activeCompanyId },
        select: {
          type: true,
          invoiceStatus: true,
          invoicePaymentMode: { select: { paymentMode: true } },
          invoiceInstalmentPlan: { select: { id: true } },
          contractStageInvoice: { include: { payment: true } },
        },
      });

      if (!document) {
        throw new BadRequestException('Document introuvable.');
      }

      if (
        document.type !== 'INVOICE' ||
        document.invoicePaymentMode?.paymentMode === 'INSTALMENTS' ||
        document.invoiceInstalmentPlan
      ) {
        throw new BadRequestException(
          'Le paiement manuel de la facture est réservé aux paiements uniques.',
        );
      }

      if (document.contractStageInvoice?.payment) {
        throw new BadRequestException(
          'Un prélèvement GoCardless est déjà associé à cette facture. Vérifiez-le avant un règlement manuel.',
        );
      }

      const canBeMarkedAsPaid = document.invoiceStatus === 'PENDING';

      if (!canBeMarkedAsPaid) {
        throw new BadRequestException(
          'Seule une facture en attente peut être marquée comme payée manuellement.',
        );
      }

      await this.manuallyMarkInvoiceAs(
        'PAID_MANUALLY',
        documentId,
        activeCompanyId,
      );
      await this.superPdpEreportingService.syncCollectedPaymentsForInvoice(
        documentId,
      );

      return {
        success: true,
        message:
          'La facture a été marquée comme payée manuellement avec succès.',
      };
    } catch (error: unknown) {
      console.error('Error marking invoice as paid:', error);

      if (error instanceof HttpException) {
        throw error;
      }

      throw new InternalServerErrorException(
        'Une erreur est survenue lors de la mise à jour du statut de la facture.',
      );
    }
  }

  async manuallyMarkInvoiceAsPending(documentId: string, user: User) {
    try {
      const activeCompanyId = await this.getActiveCompanyId(user, true);
      const isCompanyUser = await this.isCompanyUser(user.id, activeCompanyId);

      if (!isCompanyUser) {
        throw new BadRequestException(
          "Vous n'avez pas la permission de marquer cette facture comme en attente.",
        );
      }

      const document = await this.prismaService.document.findUnique({
        where: { id: documentId, companyId: activeCompanyId },
        select: {
          type: true,
          invoiceStatus: true,
          invoicePaymentMode: { select: { paymentMode: true } },
          invoiceInstalmentPlan: { select: { id: true } },
        },
      });

      if (!document) {
        throw new BadRequestException('Document introuvable.');
      }

      if (
        document.type !== 'INVOICE' ||
        document.invoicePaymentMode?.paymentMode === 'INSTALMENTS' ||
        document.invoiceInstalmentPlan
      ) {
        throw new BadRequestException(
          'Le statut manuel de la facture est réservé aux paiements uniques.',
        );
      }

      if (document.invoiceStatus === 'PENDING') {
        throw new BadRequestException(
          'La facture est déjà marquée comme en attente.',
        );
      }

      const canBeMarkedAsPending = document.invoiceStatus === 'PAID_MANUALLY';

      if (!canBeMarkedAsPending) {
        throw new BadRequestException(
          'Seule une facture qui a été manuellement marquée comme payée peut être marquée comme en attente.',
        );
      }

      await this.manuallyMarkInvoiceAs('PENDING', documentId, activeCompanyId);

      return {
        success: true,
        message: 'La facture a été marquée comme étant en attente avec succès.',
      };
    } catch (error: unknown) {
      console.error('Error marking invoice as pending:', error);

      if (error instanceof HttpException) {
        throw error;
      }

      throw new InternalServerErrorException(
        'Une erreur est survenue lors de la mise à jour du statut de la facture.',
      );
    }
  }

  private async manuallyMarkInvoiceAs(
    status: $Enums.InvoiceStatus,
    documentId: string,
    activeCompanyId: string,
  ) {
    try {
      await this.prismaService.$transaction(async (prisma) => {
        const document = await prisma.document.findUnique({
          where: { id: documentId, companyId: activeCompanyId },
          select: { type: true, invoiceStatus: true },
        });

        if (!document) {
          throw new BadRequestException('Document introuvable.');
        }

        if (document.type !== 'INVOICE') {
          throw new BadRequestException(
            'Seule une facture peut être marquée avec un statut de paiement.',
          );
        }

        if (document.invoiceStatus === status) {
          throw new BadRequestException(
            `La facture est déjà marquée comme ${status}.`,
          );
        }

        await prisma.document.update({
          where: {
            id: documentId,
            companyId: activeCompanyId,
            invoiceStatus:
              status === 'PAID_MANUALLY' ? 'PENDING' : 'PAID_MANUALLY',
          },
          data: {
            invoiceStatus: status,
            manualPaidAt: status === 'PAID_MANUALLY' ? new Date() : null,
          },
        });
      });
    } catch (error: unknown) {
      console.error('Error manually marking invoice as:', error);

      if (error instanceof HttpException) {
        throw error;
      }

      throw new InternalServerErrorException(
        'Une erreur est survenue lors de la mise à jour du statut de la facture.',
      );
    }
  }
}
