import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import {
  BasePaymentProviderInterface,
  CanCreateRecurringPaymentLinkInterface,
  CanCreateSubscriptionLinkInterface,
} from '../Interfaces/PaymentProvider.interface';
import { CreateRecurringPaymentLinkInput } from '../Types/InputTypes/CreateRecurringPaymentLinkInput.types';
import { PaymentLinkResponse } from '../Types/ResponseTypes/CreatePaymentLinkResponse.types';
import { CreatePaymentLinkInput } from '../Types/InputTypes/CreatePaymentLinkInput.types';
import { PaymentStatus } from '../PaymentStatus/PaymentStatus.types';
import { CreateSubscriptionLinkInput } from '../Types/InputTypes/CreateSubscriptionLinkInput.types';
import { GoCardlessCreatePaymentRequestInput } from './Interfaces/Requests/GoCardlessCreatePaymentRequestInput';
import { ConfigService } from '@nestjs/config';
import { GoCardlessOAuthService } from './gocardless-oauth.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { PlanAccessService } from 'src/plan-access/plan-access.service';
import { randomBytes } from 'crypto';

const supportedOpenBankingSchemes = new Set([
  'faster_payments',
  'sepa_credit_transfer',
  'sepa_instant_credit_transfer',
  'pay_to',
]);

@Injectable()
export class GoCardlessProviderService
  implements
    BasePaymentProviderInterface,
    CanCreateRecurringPaymentLinkInterface,
    CanCreateSubscriptionLinkInterface
{
  constructor(
    private readonly configService: ConfigService,
    private readonly gocardlessOAuthService: GoCardlessOAuthService,
    private readonly prismaService: PrismaService,
    private readonly planAccessService: PlanAccessService,
  ) {}

  private buildPrefilledCustomer(customer: CreatePaymentLinkInput['customer']) {
    return {
      email: customer.email,
      ...(customer.firstName ? { given_name: customer.firstName } : {}),
      ...(customer.lastName ? { family_name: customer.lastName } : {}),
      ...(customer.addressLine1
        ? { address_line1: customer.addressLine1 }
        : {}),
      ...(customer.city ? { city: customer.city } : {}),
      ...(customer.postalCode ? { postal_code: customer.postalCode } : {}),
      ...(customer.countryCode ? { country_code: customer.countryCode } : {}),
    };
  }

  async createBillingRequest(
    mode: 'ONE_TIME' | 'INSTALMENTS',
    companyId: string,
    input: GoCardlessCreatePaymentRequestInput,
  ) {
    try {
      const paymentRequest = input.payment_request;
      const amount = Math.round(paymentRequest?.amount as number);
      const currency = paymentRequest?.currency.toUpperCase();
      const description = paymentRequest?.description.trim();

      if (mode === 'ONE_TIME') {
        if (!Number.isSafeInteger(amount) || amount <= 0) {
          throw new BadRequestException(
            'Le montant GoCardless doit être un entier positif exprimé en centimes.',
          );
        }

        if (currency !== 'EUR') {
          throw new BadRequestException(
            'Les paiements GoCardless configurés ici doivent être en EUR.',
          );
        }

        if (!description) {
          throw new BadRequestException(
            'La description du paiement GoCardless est obligatoire.',
          );
        }

        if (
          !supportedOpenBankingSchemes.has(paymentRequest?.scheme as string)
        ) {
          throw new BadRequestException(
            'Le schéma de paiement GoCardless est invalide.',
          );
        }
      } else if (input.mandate_request?.scheme !== 'sepa_core') {
        throw new BadRequestException(
          'Les échéances GoCardless en EUR nécessitent un mandat SEPA Core.',
        );
      }

      const company = await this.prismaService.company.findUnique({
        where: { id: companyId },
        include: {
          companyPaymentAccount: true,
        },
      });

      if (!company) {
        throw new BadRequestException(
          "Aucune entreprise trouvée avec l'ID fourni.",
        );
      }

      if (!company.companyPaymentAccount) {
        throw new BadRequestException(
          'Aucun compte de paiement associé à cette entreprise.',
        );
      }

      await this.gocardlessOAuthService.assertCompanyAccessActive(companyId);
      const client =
        await this.gocardlessOAuthService.getClientForCompany(companyId);

      let billingRequest;

      if (mode === 'ONE_TIME') {
        billingRequest = await client.billingRequests.create({
          payment_request: {
            description,
            amount: amount.toString(),
            currency,
            scheme: input.payment_request?.scheme as string,
          },
        });
      } else if (mode === 'INSTALMENTS') {
        billingRequest = await client.billingRequests.create({
          mandate_request: {
            scheme: input.mandate_request?.scheme as string,
          },
        });
      }

      console.log(`Billing Request ${mode} Created:`, billingRequest);

      return billingRequest.id;
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }

      throw this.toBillingRequestCreationException(error);
    }
  }

  /**
   * The GoCardless SDK does not always populate `errors[0].metadata` (for
   * example, an inactive OAuth access token has no field metadata).  Extract
   * the stable API fields instead so both the server log and the user receive
   * the actual actionable error.
   */
  private toBillingRequestCreationException(
    error: unknown,
  ): BadRequestException {
    const source = error as {
      message?: unknown;
      code?: unknown;
      errorType?: unknown;
      requestId?: unknown;
      statusCode?: unknown;
      errors?: unknown;
      response?: { statusCode?: unknown };
    };
    const details = Array.isArray(source.errors)
      ? source.errors
          .map((item) => {
            if (!item || typeof item !== 'object') {
              return null;
            }

            const detail = item as {
              field?: unknown;
              message?: unknown;
              reason?: unknown;
            };
            const message =
              typeof detail.message === 'string'
                ? detail.message
                : typeof detail.reason === 'string'
                  ? detail.reason
                  : null;

            if (!message) {
              return null;
            }

            return typeof detail.field === 'string'
              ? `${detail.field}: ${message}`
              : message;
          })
          .filter((detail): detail is string => detail !== null)
      : [];
    const message =
      typeof source.message === 'string' && source.message.trim()
        ? source.message.trim()
        : 'Erreur inconnue renvoyée par GoCardless';
    const statusCode =
      typeof source.response?.statusCode === 'number'
        ? source.response.statusCode
        : typeof source.statusCode === 'number'
          ? source.statusCode
          : undefined;
    const code =
      typeof source.code === 'string' || typeof source.code === 'number'
        ? String(source.code)
        : undefined;
    const requestId =
      typeof source.requestId === 'string' ? source.requestId : undefined;

    console.error('[GoCardless] Échec de création de la demande de paiement', {
      statusCode,
      code,
      type: typeof source.errorType === 'string' ? source.errorType : undefined,
      message,
      details,
      requestId,
    });

    const diagnostic = [
      statusCode ? `HTTP ${statusCode}` : null,
      code ? `code ${code}` : null,
      message,
      ...details.filter((detail) => detail !== message),
    ]
      .filter((part): part is string => Boolean(part))
      .join(' — ');

    return new BadRequestException(
      `Impossible de créer le lien de paiement GoCardless : ${diagnostic}.`,
    );
  }

  async createPaymentLink(
    input: CreatePaymentLinkInput,
    paymentAccessToken: string,
  ): Promise<PaymentLinkResponse> {
    if (input.paymentMode === 'ONE_TIME') {
      return await this.createOneTimePaymentLink(input, paymentAccessToken);
    }

    return await this.createInstalmentsPaymentLink(input, paymentAccessToken);
  }

  async createOneTimePaymentLink(
    input: CreatePaymentLinkInput,
    paymentAccessToken: string,
  ): Promise<PaymentLinkResponse> {
    const billingRequestId = await this.createBillingRequest(
      'ONE_TIME',
      input.companyId,
      {
        payment_request: {
          description:
            input.description ?? 'Paiement pour la facture ' + input.invoiceId,
          amount: input.amount,
          currency: input.currency,
          scheme: 'sepa_credit_transfer',
        },
      },
    );

    const client = await this.gocardlessOAuthService.getClientForCompany(
      input.companyId,
    );

    const redirectUri =
      this.configService.get<string>('GOCARDLESS_REDIRECT_URI') || '';

    const billingRequestFlow = await client.billingRequestFlows.create({
      redirect_uri: redirectUri,
      exit_uri: redirectUri,
      prefilled_customer: this.buildPrefilledCustomer(input.customer),
      links: {
        billing_request: billingRequestId,
      },
    });

    console.log('Billing Request Flow:', billingRequestFlow);

    const flowExpiry = new Date(billingRequestFlow.expires_at ?? '');

    if (
      !billingRequestFlow.id ||
      !billingRequestFlow.authorisation_url ||
      !Number.isFinite(flowExpiry.getTime()) ||
      flowExpiry <= new Date()
    ) {
      throw new InternalServerErrorException(
        'GoCardless n’a pas fourni de lien de paiement valide.',
      );
    }

    const persistedPaymentLink =
      await this.prismaService.invoicePaymentLink.create({
        data: {
          invoiceId: input.invoiceId,
          url: billingRequestFlow.authorisation_url as string,
          provider: 'GOCARDLESS',
          providerReference: billingRequestId,
          providerFlowId: billingRequestFlow.id,
          providerFlowExpiresAt: flowExpiry,
        },
      });

    await this.prismaService.invoicePublicAccess.upsert({
      where: { invoiceId: input.invoiceId },
      create: {
        accessToken: paymentAccessToken,
        invoiceId: input.invoiceId,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days from now
        invoicePaymentLinkId: persistedPaymentLink.id,
      },
      update: {
        accessToken: paymentAccessToken,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        invoicePaymentLinkId: persistedPaymentLink.id,
      },
    });

    await this.prismaService.payByBankPayment.create({
      data: {
        invoiceId: input.invoiceId,
        providerReference: billingRequestId,
        amountInCents: input.amount,
        invoicePaymentLinkId: persistedPaymentLink.id,
        status: 'PENDING',
        provider: 'GOCARDLESS',
      },
    });

    return {
      url: billingRequestFlow.authorisation_url as string,
      paymentLinkId: billingRequestId,
    };
  }

  async getCurrentOneTimeFlow(
    invoiceId: string,
    options: { accessToken?: string; renewPublicAccess?: boolean } = {},
  ): Promise<{ url: string | null; accessToken: string; message?: string }> {
    return this.prismaService.$transaction(
      async (prisma) => {
        const rows = await prisma.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "InvoicePublicAccess" WHERE "invoiceId" = ${invoiceId} FOR UPDATE
      `;

        if (!rows.length) {
          throw new BadRequestException('Lien de paiement introuvable.');
        }

        const access = await prisma.invoicePublicAccess.findUnique({
          where: { invoiceId },
          include: {
            invoice: {
              select: {
                type: true,
                invoiceStatus: true,
                sentAt: true,
                companyId: true,
                clientEmail: true,
                clientName: true,
                clientAddress: true,
                clientCity: true,
                clientPostalCode: true,
                clientCountry: true,
                company: { select: { status: true } },
              },
            },
            invoicePaymentLink: {
              include: {
                payByBankPayments: {
                  include: { payByBankPaymentAttempts: true },
                },
              },
            },
          },
        });

        if (
          !access ||
          (options.accessToken && access.accessToken !== options.accessToken) ||
          (!options.renewPublicAccess && access.expiresAt <= new Date())
        ) {
          throw new BadRequestException(
            'Ce lien de paiement est invalide ou expiré.',
          );
        }

        const { invoice, invoicePaymentLink: link } = access;
        const unavailable = (message: string) => ({
          url: null,
          accessToken: access.accessToken,
          message,
        });

        if (
          invoice.type !== 'INVOICE' ||
          !invoice.sentAt ||
          !['PENDING', 'OVERDUE'].includes(invoice.invoiceStatus ?? '') ||
          invoice.company.status !== 'ACTIVE' ||
          link.provider !== 'GOCARDLESS' ||
          link.linkStatus !== 'VALID'
        ) {
          return unavailable(
            'Cette facture ne peut plus être réglée depuis ce lien.',
          );
        }

        if (
          link.payByBankPayments.some(
            (payment) =>
              ['PAYMENT_IN_PROGRESS', 'SUCCESS'].includes(payment.status) ||
              payment.payByBankPaymentAttempts.some((attempt) =>
                ['PENDING', 'PAYMENT_IN_PROGRESS', 'SUCCESS'].includes(
                  attempt.paymentStatus ?? '',
                ),
              ),
          )
        ) {
          return unavailable('Un paiement est déjà engagé pour cette facture.');
        }

        const client = await this.gocardlessOAuthService.getClientForCompany(
          invoice.companyId,
        );
        const request = await client.billingRequests.find(
          link.providerReference,
        );

        if (request.status !== 'pending') {
          return unavailable(
            'La demande de paiement GoCardless n’est plus disponible.',
          );
        }

        let url = link.url;

        if (
          !link.providerFlowExpiresAt ||
          link.providerFlowExpiresAt <= new Date() ||
          !url
        ) {
          const redirectUri =
            this.configService.get<string>('GOCARDLESS_REDIRECT_URI') || '';
          const flow = await client.billingRequestFlows.create(
            {
              redirect_uri: redirectUri,
              exit_uri: redirectUri,
              prefilled_customer: this.buildPrefilledCustomer({
                email: invoice.clientEmail,
                ...this.customerFromInvoice(invoice),
              }),
              links: { billing_request: link.providerReference },
            },
            `one-time-flow-${link.id}-${link.providerFlowId ?? 'initial'}`,
          );
          const expiry = new Date(flow.expires_at ?? '');

          if (
            !flow.id ||
            !flow.authorisation_url ||
            !Number.isFinite(expiry.getTime()) ||
            expiry <= new Date()
          ) {
            throw new InternalServerErrorException(
              'GoCardless n’a pas fourni de nouveau lien valide.',
            );
          }

          url = flow.authorisation_url;
          await prisma.invoicePaymentLink.update({
            where: { id: link.id },
            data: {
              url,
              providerFlowId: flow.id,
              providerFlowExpiresAt: expiry,
            },
          });
        }

        // Keep an existing valid Onetto link usable when merely resending its email.
        const accessToken =
          options.renewPublicAccess && access.expiresAt <= new Date()
            ? randomBytes(32).toString('hex')
            : access.accessToken;

        if (options.renewPublicAccess) {
          await prisma.invoicePublicAccess.update({
            where: { id: access.id },
            data: {
              accessToken,
              expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
            },
          });
        }

        return { url, accessToken };
      },
      { timeout: 30000 },
    );
  }

  async createInstalmentsPaymentLink(
    input: CreatePaymentLinkInput,
    paymentAccessToken: string,
  ): Promise<PaymentLinkResponse> {
    try {
      const client = await this.gocardlessOAuthService.getClientForCompany(
        input.companyId,
      );

      const billingRequestId = await this.createBillingRequest(
        'INSTALMENTS',
        input.companyId,
        {
          mandate_request: {
            scheme: 'sepa_core',
          },
        },
      );
      const existingBillingRequest =
        await client.billingRequests.find(billingRequestId);

      if (!existingBillingRequest) {
        throw new BadRequestException(
          "Aucune demande de facturation trouvée avec l'ID fourni.",
        );
      }

      const createdBillingRequestFlow = await client.billingRequestFlows.create(
        {
          redirect_uri:
            this.configService.get<string>('GOCARDLESS_REDIRECT_URI') || '',
          exit_uri:
            this.configService.get<string>('GOCARDLESS_REDIRECT_URI') || '',
          prefilled_customer: this.buildPrefilledCustomer(input.customer),
          links: {
            billing_request: billingRequestId,
          },
        },
      );

      const flowExpiry = new Date(
        createdBillingRequestFlow.expires_at as string,
      );

      if (
        !createdBillingRequestFlow.id ||
        !createdBillingRequestFlow.authorisation_url ||
        !Number.isFinite(flowExpiry.getTime()) ||
        flowExpiry <= new Date()
      ) {
        throw new InternalServerErrorException(
          'GoCardless n’a pas fourni de lien d’autorisation valide.',
        );
      }

      const persistedPaymentLink =
        await this.prismaService.invoicePaymentLink.create({
          data: {
            invoiceId: input.invoiceId,
            url: createdBillingRequestFlow.authorisation_url as string,
            provider: 'GOCARDLESS',
            providerReference: billingRequestId,
            providerFlowId: createdBillingRequestFlow.id,
            providerFlowExpiresAt: flowExpiry,
          },
        });

      await this.prismaService.invoicePublicAccess.upsert({
        where: { invoiceId: input.invoiceId },
        create: {
          accessToken: paymentAccessToken,
          invoiceId: input.invoiceId,
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          invoicePaymentLinkId: persistedPaymentLink.id,
        },
        update: {
          accessToken: paymentAccessToken,
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          invoicePaymentLinkId: persistedPaymentLink.id,
        },
      });

      return {
        url: createdBillingRequestFlow.authorisation_url as string,
        paymentLinkId: billingRequestId,
      };
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }

      console.error(
        "Une erreur est survenue lors d'un création de paiement avec plusieurs échéances",
        error,
      );
      throw new InternalServerErrorException(
        "Une erreur est survenue lors d'un création de paiement avec plusieurs échéances",
        error as Error,
      );
    }
  }

  async getCurrentInstalmentFlow(
    invoiceId: string,
    accessToken: string,
  ): Promise<{
    url: string | null;
    message?: string;
  }> {
    // The access row lock serialises clicks and token rotation across instances. A stable
    // idempotency key also makes a retry safe if GoCardless responds but the
    // transaction cannot commit.
    return this.prismaService.$transaction(
      async (prisma) => {
        const rows = await prisma.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "InvoicePublicAccess"
        WHERE "invoiceId" = ${invoiceId}
        FOR UPDATE
      `;

        if (!rows.length) {
          throw new BadRequestException('Ce lien de paiement est introuvable.');
        }

        const access = await prisma.invoicePublicAccess.findUnique({
          where: { invoiceId },
          include: {
            invoicePaymentLink: true,
            invoice: {
              include: {
                invoiceInstalmentPlan: {
                  include: {
                    invoicePaymentInstalments: {
                      select: { instalmentStatus: true },
                    },
                  },
                },
                company: { select: { status: true } },
              },
            },
          },
        });

        if (
          !access ||
          access.accessToken !== accessToken ||
          access.expiresAt <= new Date() ||
          access.invoice.type !== 'INVOICE' ||
          !access.invoice.sentAt
        ) {
          throw new BadRequestException(
            'Ce lien de paiement est invalide ou expiré.',
          );
        }

        const { invoicePaymentLink: link, invoice } = access;
        const plan = invoice.invoiceInstalmentPlan;

        if (
          !plan ||
          link.provider !== 'GOCARDLESS' ||
          invoice.company.status !== 'ACTIVE'
        ) {
          return { url: null };
        }

        const initialAuthorisation =
          link.providerReference === plan.providerReference;

        if (initialAuthorisation && plan.authorizationFailureReason) {
          return { url: null, message: plan.authorizationFailureReason };
        }

        if (
          (initialAuthorisation &&
            (plan.providerMandateId || plan.providerScheduledId)) ||
          invoice.invoiceStatus === 'PAID'
        ) {
          return {
            url: null,
            message: 'Le mandat de cette facture a déjà été autorisé.',
          };
        }

        if (initialAuthorisation && new Date() >= plan.authorizationDeadline) {
          return {
            url: null,
            message:
              'Les dates de prélèvement prévues ne permettent plus d’autoriser ce mandat. Contactez l’entreprise pour convenir d’un nouvel échéancier.',
          };
        }

        if (
          !initialAuthorisation &&
          !plan.invoicePaymentInstalments.some((instalment) =>
            ['FAILED', 'OVERDUE'].includes(instalment.instalmentStatus),
          )
        ) {
          return {
            url: null,
            message: 'Aucune nouvelle autorisation de mandat n’est nécessaire.',
          };
        }

        if (link.linkStatus !== 'VALID') {
          return {
            url: null,
            message:
              'Cette demande de paiement ne peut plus être autorisée. Contactez l’entreprise.',
          };
        }

        const client = await this.gocardlessOAuthService.getClientForCompany(
          invoice.companyId,
        );
        let billingRequest: { status?: string };

        try {
          billingRequest = await client.billingRequests.find(
            link.providerReference,
          );
        } catch (error) {
          const providerError = error as {
            statusCode?: number;
            response?: { statusCode?: number };
          };

          if (
            providerError.statusCode === 404 ||
            providerError.response?.statusCode === 404
          ) {
            return {
              url: null,
              message:
                'Cette demande d’autorisation n’existe plus chez GoCardless. Contactez l’entreprise pour recevoir un nouveau lien.',
            };
          }

          throw error;
        }

        if (
          billingRequest.status === 'fulfilled' ||
          billingRequest.status === 'fulfilling' ||
          billingRequest.status === 'ready_to_fulfil'
        ) {
          return {
            url: null,
            message:
              'Le mandat a déjà été autorisé et son traitement est en cours.',
          };
        }

        if (billingRequest.status === 'cancelled') {
          return {
            url: null,
            message:
              'Cette demande d’autorisation a été annulée. Contactez l’entreprise pour recevoir un nouveau lien.',
          };
        }

        if (billingRequest.status !== 'pending') {
          return {
            url: null,
            message:
              'Cette demande d’autorisation n’est pas disponible. Contactez l’entreprise.',
          };
        }

        if (
          link.providerFlowExpiresAt &&
          link.providerFlowExpiresAt > new Date() &&
          link.url
        ) {
          return { url: link.url };
        }

        const redirectUri =
          this.configService.get<string>('GOCARDLESS_REDIRECT_URI') || '';
        const flow = await client.billingRequestFlows.create(
          {
            redirect_uri: redirectUri,
            exit_uri: redirectUri,
            prefilled_customer: this.buildPrefilledCustomer({
              email: invoice.clientEmail,
              ...this.customerFromInvoice(invoice),
            }),
            links: { billing_request: link.providerReference },
          },
          `instalment-flow-${link.id}-${link.providerFlowId ?? 'initial'}`,
        );
        const expiry = new Date(flow.expires_at ?? '');

        if (
          !flow.authorisation_url ||
          !flow.id ||
          !Number.isFinite(expiry.getTime()) ||
          expiry <= new Date()
        ) {
          throw new InternalServerErrorException(
            'GoCardless n’a pas fourni de lien d’autorisation valide.',
          );
        }

        await prisma.invoicePaymentLink.update({
          where: { id: link.id },
          data: {
            url: flow.authorisation_url,
            providerFlowId: flow.id,
            providerFlowExpiresAt: expiry,
          },
        });
        return { url: flow.authorisation_url };
      },
      { timeout: 30000 },
    );
  }

  private customerFromInvoice(invoice: {
    clientName: string;
    clientAddress: string;
    clientCity: string;
    clientPostalCode: string;
    clientCountry: string;
  }) {
    const parts = invoice.clientName.trim().split(/\s+/);
    const country = invoice.clientCountry.trim().toUpperCase();
    return {
      firstName: parts[0] || undefined,
      lastName: parts.slice(1).join(' ') || undefined,
      addressLine1: invoice.clientAddress || undefined,
      city: invoice.clientCity || undefined,
      postalCode: invoice.clientPostalCode || undefined,
      countryCode:
        country === 'FRANCE'
          ? 'FR'
          : /^[A-Z]{2}$/.test(country)
            ? country
            : undefined,
    };
  }

  async createRecurringPaymentLink(
    input: CreateRecurringPaymentLinkInput,
    paymentAccessToken: string,
  ): Promise<PaymentLinkResponse> {
    return { url: '', paymentLinkId: '' };
  }

  async createSubscriptionLink(
    input: CreateSubscriptionLinkInput,
    paymentAccessToken: string,
  ): Promise<PaymentLinkResponse> {
    return { url: '', paymentLinkId: '' };
  }

  async cancelPaymentLink(paymentLinkId: string): Promise<void> {
    return;
  }

  async getPaymentLinkStatus(paymentLinkId: string): Promise<PaymentStatus> {
    return 'PENDING';
  }

  async getPaymentTransactionStatus(
    paymentTransactionId: string,
  ): Promise<string> {
    return 'PENDING';
  }

  async handleWebhook(webhook: any): Promise<void> {
    return;
  }
}
