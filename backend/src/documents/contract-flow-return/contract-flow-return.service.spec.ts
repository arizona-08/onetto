jest.mock('../contract-payments/contract-payment.service', () => ({
  ContractPaymentService: class {},
}));
jest.mock(
  'src/Adapters/PaymentAdapters/gocardless/gocardless-oauth.service',
  () => ({ GoCardlessOAuthService: class {} }),
);

import { ContractFlowReturnService } from './contract-flow-return.service';

describe('ContractFlowReturnService', () => {
  const plan = {
    id: 'plan-1',
    authorizationToken: 'authorization-1',
    acceptedAt: null,
    estimate: { id: 'estimate-1', companyId: 'company-1' },
  };
  const prisma = {
    contractPaymentPlan: { findFirst: jest.fn(), findUnique: jest.fn() },
    estimateNegociation: { findFirst: jest.fn() },
  };
  const client = { billingRequests: { find: jest.fn() } };
  const oauth = { getClientForCompany: jest.fn() };
  const contracts = { getMandateAuthorisation: jest.fn() };
  const service = new ContractFlowReturnService(
    prisma as never,
    oauth as never,
    contracts as never,
  );
  const input = {
    billingRequestId: 'BRQ1',
    billingRequestFlowId: 'BRF1',
    negotiationToken: 'negotiation-1',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.contractPaymentPlan.findFirst.mockResolvedValue(plan);
    prisma.contractPaymentPlan.findUnique.mockResolvedValue({
      acceptedAt: new Date(),
    });
    prisma.estimateNegociation.findFirst.mockResolvedValue({
      id: 'negotiation-record-1',
    });
    oauth.getClientForCompany.mockResolvedValue(client);
    client.billingRequests.find.mockResolvedValue({ status: 'fulfilled' });
  });

  it('accepts a quote only after the matching provider flow is fulfilled', async () => {
    await expect(service.complete(input)).resolves.toEqual({
      handled: true,
      accepted: true,
      matchedNegotiation: true,
    });
    expect(prisma.contractPaymentPlan.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { providerBillingRequestId: 'BRQ1', providerFlowId: 'BRF1' },
      }),
    );
    expect(contracts.getMandateAuthorisation).toHaveBeenCalledWith(
      'authorization-1',
    );
  });

  it('keeps the quote pending while GoCardless is still processing the flow', async () => {
    client.billingRequests.find.mockResolvedValue({ status: 'fulfilling' });
    await expect(service.complete(input)).resolves.toMatchObject({
      handled: true,
      accepted: false,
    });
    expect(contracts.getMandateAuthorisation).not.toHaveBeenCalled();
  });

  it('leaves unrelated payment callbacks untouched', async () => {
    prisma.contractPaymentPlan.findFirst.mockResolvedValue(null);
    await expect(service.complete(input)).resolves.toEqual({ handled: false });
    expect(oauth.getClientForCompany).not.toHaveBeenCalled();
  });

  it('does not disclose a negotiation token from provider identifiers alone', async () => {
    await expect(
      service.complete({
        billingRequestId: 'BRQ1',
        billingRequestFlowId: 'BRF1',
      }),
    ).resolves.toEqual({
      handled: true,
      accepted: true,
      matchedNegotiation: false,
    });
    expect(prisma.estimateNegociation.findFirst).not.toHaveBeenCalled();
  });

  it('does not reaccept an already accepted quote', async () => {
    prisma.contractPaymentPlan.findFirst.mockResolvedValue({
      ...plan,
      acceptedAt: new Date(),
    });
    await expect(service.complete(input)).resolves.toMatchObject({
      handled: true,
      accepted: true,
    });
    expect(contracts.getMandateAuthorisation).not.toHaveBeenCalled();
  });
});
