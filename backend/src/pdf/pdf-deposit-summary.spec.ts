import PDFDocument from 'pdfkit';
import { PdfService } from './pdf.service';

const company = {
  name: 'Atelier',
  email: 'atelier@example.test',
  phoneNumber: '0102030405',
  siren: '123456789',
  address: '1 rue du Test',
  postalCode: '75001',
  city: 'Paris',
  country: 'France',
  vatNumber: 'FR123456789',
  IBAN: 'FR761234',
  BIC: 'ABCDFRPP',
};

function depositInvoice(sequence: number, count: 1 | 2) {
  const deposits =
    count === 1
      ? [{ kind: 'DEPOSIT', sequence: 1, percentage: 25, amountInCents: 29160 }]
      : [
          {
            kind: 'DEPOSIT',
            sequence: 1,
            percentage: 25,
            amountInCents: 29160,
          },
          {
            kind: 'DEPOSIT',
            sequence: 2,
            percentage: 30,
            amountInCents: 34992,
          },
        ];
  const current = deposits[sequence - 1];
  return {
    type: 'INVOICE',
    documentNumber: `#FACT-2026-000${sequence}`,
    createdAt: new Date('2026-11-25'),
    sentAt: new Date('2026-11-25'),
    paymentDueAt: new Date('2026-12-02'),
    clientName: 'Client',
    clientEmail: 'client@example.test',
    clientAddress: '2 rue du Test',
    clientPostalCode: '75002',
    clientCity: 'Paris',
    clientCountry: 'France',
    totalPrice: current.amountInCents / 100,
    totalPriceExcludingTax: current.amountInCents / 120,
    services: [
      {
        description: 'Prestation',
        quantity: 1,
        unit: 'forfait',
        unitPrice: current.amountInCents / 120,
        taxRate: 20,
        totalPrice: current.amountInCents / 100,
      },
    ],
    company,
    contractStageInvoice: {
      ...current,
      plan: {
        totalAmountInCents: 116640,
        estimate: {
          documentNumber: '#DEV-2026-0012',
          totalPriceExcludingTax: 972,
          services: [],
        },
        stages: [
          ...deposits.map((stage) => ({ ...stage, invoice: null })),
          {
            kind: 'BALANCE',
            sequence: count + 1,
            percentage: count === 1 ? 75 : 45,
            amountInCents: count === 1 ? 87480 : 52488,
            invoice: null,
          },
        ],
      },
    },
  };
}

function balanceInvoice(count: 1 | 2) {
  const invoice = depositInvoice(1, count);
  const balanceAmountInCents =
    116640 -
    invoice.contractStageInvoice.plan.stages
      .filter((stage) => stage.kind === 'DEPOSIT')
      .reduce((sum, stage) => sum + stage.amountInCents, 0);
  const percentage = count === 1 ? 75 : 45;
  return {
    ...invoice,
    totalPrice: balanceAmountInCents / 100,
    totalPriceExcludingTax: balanceAmountInCents / 120,
    contractStageInvoice: {
      kind: 'BALANCE',
      sequence: count + 1,
      percentage,
      amountInCents: balanceAmountInCents,
      plan: {
        ...invoice.contractStageInvoice.plan,
        estimate: {
          ...invoice.contractStageInvoice.plan.estimate,
          services: invoice.services,
        },
        stages: invoice.contractStageInvoice.plan.stages.map((stage) =>
          stage.kind === 'BALANCE'
            ? { ...stage, amountInCents: balanceAmountInCents }
            : {
                ...stage,
                invoice: { documentNumber: `#FACT-2026-000${stage.sequence}` },
              },
        ),
      },
    },
  };
}

describe('PdfService deposit presentation', () => {
  const service = new PdfService({ getCompanyLogo: jest.fn() } as never);

  it.each([
    [1, 2, '291,60'],
    [2, 2, '349,92'],
    [1, 1, '291,60'],
  ] as const)(
    'affiche l’acompte %i sur %i depuis le plan accepté',
    async (sequence, count, amount) => {
      const textSpy = jest.spyOn(PDFDocument.prototype, 'text');
      const rectSpy = jest.spyOn(PDFDocument.prototype, 'rect');
      try {
        const invoice = depositInvoice(sequence, count);
        const result = await service.generate(invoice as never);
        const labels = textSpy.mock.calls.map(([value]) => String(value));
        expect(result.subarray(0, 4).toString()).toBe('%PDF');
        expect(labels).toContain(
          `Facture d’acompte n° ${sequence}/${count} — ${invoice.contractStageInvoice.percentage} %`,
        );
        expect(labels).toContain('#DEV-2026-0012');
        expect(labels).toContain('1\u202f166,40\u00a0€');
        expect(labels).toContain('Acompte n° 1 — 25 %');
        expect(labels).toContain('291,60\u00a0€');
        if (count === 2) {
          expect(labels).toContain('Acompte n° 2 — 30 %');
          expect(labels).toContain('349,92\u00a0€');
        }
        expect(labels).toContain(`Solde — ${count === 1 ? 75 : 45} %`);
        expect(labels).toContain(
          count === 1 ? '874,80\u00a0€' : '524,88\u00a0€',
        );
        expect(labels).toContain(`${amount}\u00a0€`);
        expect(
          labels.filter((value) => value === 'Acompte n° 1 — 25 %'),
        ).toHaveLength(1);
        expect(labels).toContain('TOTAL DE L’ACOMPTE TTC');
        expect(
          rectSpy.mock.calls.some(([x, , width]) => x === 42 && width === 511),
        ).toBe(true);
        expect(invoice.totalPrice).toBe(
          invoice.contractStageInvoice.amountInCents / 100,
        );
      } finally {
        textSpy.mockRestore();
        rectSpy.mockRestore();
      }
    },
  );

  it('n’ajoute pas l’encart à une facture ordinaire', async () => {
    const textSpy = jest.spyOn(PDFDocument.prototype, 'text');
    try {
      const invoice = depositInvoice(1, 1);
      await service.generate({
        ...invoice,
        contractStageInvoice: null,
      } as never);
      const labels = textSpy.mock.calls.map(([value]) => String(value));
      expect(labels).not.toContain('Référence du devis');
      expect(labels).toContain('TOTAL TTC :');
    } finally {
      textSpy.mockRestore();
    }
  });

  it.each([1, 2] as const)(
    'rappelle chaque pourcentage et montant sur la facture de solde après %i acompte(s)',
    async (count) => {
      const textSpy = jest.spyOn(PDFDocument.prototype, 'text');
      try {
        const final = balanceInvoice(count);
        await service.generate(final as never);
        const labels = textSpy.mock.calls.map(([value]) => String(value));
        expect(labels).toContain('Référence du devis');
        expect(labels).toContain('#DEV-2026-0012');
        expect(labels).toContain('Montant total du devis TTC');
        expect(labels).toContain('1\u202f166,40\u00a0€');
        expect(labels).toContain('Acompte n° 1 — 25 %');
        expect(labels).toContain('291,60\u00a0€');
        if (count === 2) {
          expect(labels).toContain('Acompte n° 2 — 30 %');
          expect(labels).toContain('349,92\u00a0€');
        }
        expect(labels).toContain(
          `Solde — ${final.contractStageInvoice.percentage} %`,
        );
        expect(labels).toContain(
          new Intl.NumberFormat('fr-FR', {
            style: 'currency',
            currency: 'EUR',
          }).format(final.contractStageInvoice.amountInCents / 100),
        );
        expect(labels).toContain('Acomptes encaissés');
        expect(labels).toContain('Solde à payer');
        expect(labels).not.toContain('TOTAL DE L’ACOMPTE TTC');
      } finally {
        textSpy.mockRestore();
      }
    },
  );

  it('indique explicitement les données manquantes sans inventer de pourcentage', async () => {
    const textSpy = jest.spyOn(PDFDocument.prototype, 'text');
    try {
      const invoice = depositInvoice(1, 1);
      const incomplete = {
        ...invoice,
        contractStageInvoice: {
          ...invoice.contractStageInvoice,
          percentage: null,
          amountInCents: null,
          plan: {
            ...invoice.contractStageInvoice.plan,
            totalAmountInCents: null,
            estimate: {
              ...invoice.contractStageInvoice.plan.estimate,
              documentNumber: null,
            },
            stages: invoice.contractStageInvoice.plan.stages.map((stage) =>
              stage.kind === 'DEPOSIT'
                ? { ...stage, percentage: null, amountInCents: null }
                : stage,
            ),
          },
        },
      };
      await service.generate(incomplete as never);
      const labels = textSpy.mock.calls.map(([value]) => String(value));
      expect(labels).toContain('Facture d’acompte');
      expect(labels).not.toContain('Facture d’acompte n° 1/1 — null %');
      expect(labels.filter((value) => value === 'Non disponible')).toHaveLength(
        3,
      );
    } finally {
      textSpy.mockRestore();
    }
  });

  it('garde l’encart et les totaux sur une page lisible après de longues prestations', async () => {
    const addPageSpy = jest.spyOn(PDFDocument.prototype, 'addPage');
    const rectSpy = jest.spyOn(PDFDocument.prototype, 'rect');
    try {
      const invoice = depositInvoice(1, 2);
      const longInvoice = {
        ...invoice,
        services: Array.from({ length: 18 }, (_, index) => ({
          ...invoice.services[0],
          description: `Prestation ${index + 1} avec une description suffisamment longue pour occuper plusieurs lignes du tableau`,
        })),
        contractStageInvoice: {
          ...invoice.contractStageInvoice,
          plan: {
            ...invoice.contractStageInvoice.plan,
            estimate: {
              ...invoice.contractStageInvoice.plan.estimate,
              documentNumber: `#DEV-${'2026-REFERENCE-'.repeat(7)}`,
            },
          },
        },
      };
      const result = await service.generate(longInvoice as never);
      expect(result.subarray(0, 4).toString()).toBe('%PDF');
      expect(addPageSpy).toHaveBeenCalled();
      expect(
        result.toString('latin1').match(/\/Type \/Page\b/g)?.length,
      ).toBeGreaterThan(1);
      expect(
        rectSpy.mock.calls.some(
          ([x, , width, height]) => x === 42 && width === 511 && height > 90,
        ),
      ).toBe(true);
    } finally {
      addPageSpy.mockRestore();
      rectSpy.mockRestore();
    }
  });
});
