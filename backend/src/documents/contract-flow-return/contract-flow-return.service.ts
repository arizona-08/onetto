import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { GoCardlessOAuthService } from 'src/Adapters/PaymentAdapters/gocardless/gocardless-oauth.service';
import { ContractPaymentService } from '../contract-payments/contract-payment.service';
import { CompleteContractFlowDto } from './dto/complete-contract-flow.dto';

@Injectable()
export class ContractFlowReturnService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly oauth: GoCardlessOAuthService,
    private readonly contracts: ContractPaymentService,
  ) {}

  async complete(input: CompleteContractFlowDto) {
    const plan = await this.prisma.contractPaymentPlan.findFirst({
      where: {
        providerBillingRequestId: input.billingRequestId,
        providerFlowId: input.billingRequestFlowId,
      },
      select: {
        id: true,
        authorizationToken: true,
        acceptedAt: true,
        estimate: { select: { id: true, companyId: true } },
      },
    });

    if (!plan) return { handled: false };

    const negotiation = input.negotiationToken
      ? await this.prisma.estimateNegociation.findFirst({
          where: {
            documentId: plan.estimate.id,
            negociationToken: input.negotiationToken,
            status: { in: ['PENDING', 'ACCEPTED'] },
          },
          select: { id: true },
        })
      : null;
    const matchedNegotiation = Boolean(negotiation);
    if (plan.acceptedAt) {
      return { handled: true, accepted: true, matchedNegotiation };
    }

    const client = await this.oauth.getClientForCompany(
      plan.estimate.companyId,
    );
    const request = await client.billingRequests.find(input.billingRequestId);
    if (request.status !== 'fulfilled') {
      return { handled: true, accepted: false, matchedNegotiation };
    }

    await this.contracts.getMandateAuthorisation(plan.authorizationToken);
    const acceptedPlan = await this.prisma.contractPaymentPlan.findUnique({
      where: { id: plan.id },
      select: { acceptedAt: true },
    });

    return {
      handled: true,
      accepted: Boolean(acceptedPlan?.acceptedAt),
      matchedNegotiation,
    };
  }
}
