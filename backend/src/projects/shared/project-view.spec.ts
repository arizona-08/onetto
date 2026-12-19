import { projectView } from './project-view';

describe('projectView', () => {
  const base = {
    id: 'project-1',
    companyId: 'company-1',
    title: 'Cuisine',
    createdAt: new Date(),
    cancelledAt: null,
    plan: {
      totalAmountInCents: 10000,
      cancelledAt: null,
      mandateStatus: 'ACTIVE',
      estimate: {
        id: 'estimate-1',
        documentNumber: 'DEV-1',
        versionNumber: 2,
        clientName: 'Cliente',
        clientEmail: 'client@example.com',
        estimateStatus: 'ACCEPTED',
      },
      stages: [
        {
          id: 's1',
          sequence: 1,
          kind: 'DEPOSIT',
          percentage: 40,
          amountInCents: 4000,
          completedAt: new Date(),
          cancelledAt: null,
          invoice: {
            id: 'i1',
            invoiceStatus: 'PAID',
            documentNumber: 'FACT-1',
          },
          payment: { status: 'SUCCESS' },
        },
        {
          id: 's2',
          sequence: 2,
          kind: 'BALANCE',
          percentage: 60,
          amountInCents: 6000,
          completedAt: null,
          cancelledAt: null,
          invoice: null,
          payment: null,
        },
      ],
    },
  };

  it('separates work, issued invoices and collected payments', () => {
    const view = projectView(base as never);
    expect(view).toMatchObject({
      workProgressPercent: 40,
      completedStages: 1,
      invoicedInCents: 4000,
      collectedInCents: 4000,
      remainingToInvoiceInCents: 6000,
      remainingToCollectInCents: 6000,
      status: 'ACTIVE',
    });
  });

  it('keeps the project active when work is complete but the balance is unpaid', () => {
    const stages = base.plan.stages.map((stage) => ({
      ...stage,
      completedAt: new Date(),
    }));
    const view = projectView({
      ...base,
      plan: { ...base.plan, stages },
    } as never);
    expect(view.workCompleted).toBe(true);
    expect(view.status).toBe('ACTIVE');
  });
});
