import type { Invoice } from '../calculation/principal';
import { summary } from './summary';
import { PenaltyService } from './penalty.service';
import { ActionDto } from './dto/action.dto';
import { render } from '../statements/statement';

const rates = [
  { semester: new Date('2026-07-01'), ecbBps: 200, legalBps: 275 },
];
function invoice() {
  return {
    id: 'doc',
    companyId: 'co',
    type: 'INVOICE',
    documentNumber: 'F1',
    clientType: 'BUSINESS',
    clientCountry: 'France',
    clientName: 'Test',
    clientEmail: 'test@example.com',
    currencyCode: 'EUR',
    invoiceStatus: 'PENDING',
    deliveryState: 'DELIVERED',
    sentAt: new Date('2026-09-10'),
    lateTerms: '12 %',
    lateFee: 4000,
    lateBps: 1200,
    lateDue: new Date('2026-10-01'),
    totalPrice: '3650',
    payByBankPayments: [],
    lateEvents: [],
  } as unknown as Invoice;
}
function setup() {
  const d = invoice();
  const db = {
    $queryRaw: jest.fn(),
    document: {
      findFirst: jest.fn(({ where }: { where: { companyId: string } }) =>
        where.companyId === d.companyId ? d : null,
      ),
    },
    lateRate: { findMany: () => rates },
    company: { findUniqueOrThrow: () => ({ name: 'Société' }) },
    lateEvent: {
      create: jest.fn(({ data }: { data: Invoice['lateEvents'][number] }) =>
        d.lateEvents.push(data),
      ),
      update: jest.fn(),
    },
    $transaction(f: (tx: unknown) => unknown): unknown {
      return f(this);
    },
  };
  const mail = { sendPenaltyStatement: jest.fn() };
  const access = {
    activeCompany: jest
      .fn()
      .mockResolvedValue({ id: 'co', status: 'ACTIVE', canManage: true }),
  };
  const service = new PenaltyService(
    db as never,
    access as never,
    mail as never,
  );
  const get = () => summary(d, rates, true);
  const act = (action: ActionDto['action'], opts: Partial<ActionDto> = {}) =>
    service.act(d.id, { id: 'user' } as never, {
      action,
      confirmed: true,
      revision: get().revision,
      ...opts,
    });
  return { get, d, act, mail, access, db };
}
describe('Pénalités B2B', () => {
  beforeEach(() => {
    jest
      .useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] })
      .setSystemTime(new Date('2026-10-03T10:00Z'));
  });
  afterEach(() => {
    jest.useRealTimers();
  });
  it.each([
    { clientType: 'INDIVIDUAL' },
    { clientType: 'PUBLIC_BODY' },
    { clientCountry: 'Belgique' },
    { type: 'ESTIMATE' },
    { sentAt: null },
    { invoiceStatus: 'DRAFT' },
    { deliveryState: 'FAILED' },
    { lateTerms: null },
  ])('exclut %j', (patch) => {
    const { d, get } = setup();
    Object.assign(d, patch);
    expect(get().canClaim).toBe(false);
  });
  it('fige la réclamation, réclame le complément puis renonce', async () => {
    const { act, get, d } = setup();
    const revision = get().revision;
    await expect(act('CLAIM')).resolves.toMatchObject({
      claimed: 4240,
      additional: 0,
    });
    await expect(act('CLAIM', { revision })).rejects.toThrow(/modifiées/);
    jest.setSystemTime(new Date('2026-10-04T10:00Z'));
    expect(get().additional).toBe(120);
    await act('CLAIM');
    expect(get().claimed).toBe(4360);
    const payment = { day: get().day, cents: 100, revision: get().revision };
    await act('SETTLE', payment);
    await expect(act('SETTLE', payment)).rejects.toThrow();
    await expect(
      act('SETTLE', { day: get().day, cents: 4261 }),
    ).rejects.toThrow();
    await act('WAIVE');
    expect(get()).toMatchObject({
      closed: true,
      collected: 100,
      waived: 4260,
      outstanding: 0,
    });
    await expect(act('CLAIM')).rejects.toThrow();
    expect({ ...d, lateEvents: [] }).toEqual(invoice());
  });
  it('contrôle le solde à chaque date pour un règlement saisi après un complément', async () => {
    const { act, d, get } = setup();
    await act('CLAIM');
    jest.setSystemTime(new Date('2026-10-04T10:00Z'));
    await act('SETTLE', { day: get().day, cents: 100 });
    jest.setSystemTime(new Date('2026-10-05T10:00Z'));
    await act('CLAIM');
    await expect(
      act('SETTLE', { day: '2026-10-02', cents: 1 }),
    ).rejects.toThrow(/solde/);
    const payment = { day: '2026-10-03', cents: 4240 };
    await expect(act('SETTLE', payment)).rejects.toThrow(/2026-10-04/);
    await act('REVERSE', { reference: d.lateEvents[1].id });
    await expect(act('SETTLE', payment)).resolves.toMatchObject({
      collected: 4240,
      outstanding: 240,
    });
  });
  it('sépare le principal du règlement des frais', async () => {
    const { act, get, d } = setup();
    await act('CLAIM');
    await act('SETTLE', { day: get().day, cents: 4240 });
    expect(get()).toMatchObject({ outstanding: 0, remaining: 365000 });
    await act('REVERSE', { reference: d.lateEvents[1].id });
    expect(get().outstanding).toBe(4240);
  });
  it('réévalue un avoir, une correction et un règlement manuel', async () => {
    const { act, d, get } = setup();
    await act('CREDIT', { cents: 365000, day: '2026-10-01' });
    expect(get().total).toBe(0);
    await act('REVERSE', { reference: d.lateEvents[0].id });
    await act('PARTIAL', { cents: 182500, day: '2026-10-01' });
    d.manualPaidAt = new Date('2026-10-02');
    d.invoiceStatus = 'PAID_MANUALLY';
    expect(get()).toMatchObject({ remaining: 0, interest: 60, canClaim: true });
    await act('CLAIM');
    d.manualPaidAt = new Date('2026-10-01');
    expect(get().review).toBe(true);
  });
  it('bloque une tentative en cours et utilise la date effective après confirmation tardive', async () => {
    const { act, d, get } = setup();
    d.invoiceStatus = 'PAYMENT_IN_PROGRESS';
    expect(get().canClaim).toBe(false);
    d.invoiceStatus = 'PENDING';
    await act('CLAIM');
    d.invoiceStatus = 'PAID';
    d.payByBankPayments = [
      {
        status: 'SUCCESS',
        amountInCents: 365000,
        payByBankPaymentAttempts: [
          { paymentStatus: 'SUCCESS', effectiveDate: new Date('2026-10-01') },
        ],
      },
    ];
    expect(get()).toMatchObject({
      review: true,
      total: 0,
      canResendClaim: false,
    });
    expect(get()).toEqual(get());
  });
  it('ne prend que les échéances exigibles et un seul forfait', () => {
    const { get, d } = setup();
    d.invoiceInstalmentPlan = {
      reconciliationFailureCount: 0,
      providerScheduledId: null,
      invoicePaymentInstalments: [1, 2, 4].map((n) => ({
        dueDate: new Date('2026-10-0' + n),
        amountInCents: n === 4 ? 182500 : 91250,
        instalmentStatus: 'PENDING',
        providerPaymentId: null,
        manualRetryRequestedAt: null,
        effectiveDate: null,
        automaticRetryScheduled: false,
      })),
    };
    expect(get()).toMatchObject({ interest: 90, fee: 4000 });
  });
  it('refuse les accès hors entreprise et sans autorisation', async () => {
    const { act, d, access } = setup();
    expect(summary(d, rates, false).canClaim).toBe(false);
    access.activeCompany.mockResolvedValueOnce({ id: 'other' });
    await expect(act('CLAIM')).rejects.toThrow();
    access.activeCompany.mockRejectedValueOnce(Error('interdit'));
    await expect(act('CLAIM')).rejects.toThrow('interdit');
  });
  it('permet de renvoyer le même décompte après échec', async () => {
    const { act, d, get, mail, db } = setup();
    await act('CLAIM');
    const reference = d.lateEvents[0].id;
    mail.sendPenaltyStatement.mockRejectedValueOnce(Error());
    await expect(act('EMAIL', { reference })).rejects.toThrow(/Envoi/);
    expect(db.lateEvent.update).toHaveBeenCalled();
    await act('EMAIL', { reference });
    expect(mail.sendPenaltyStatement).toHaveBeenCalledTimes(2);
    expect(get().claimed).toBe(4240);
    expect((await render(['Test'])).toString('ascii', 0, 4)).toBe('%PDF');
  });

  it.each(['Acompte', 'Solde'])(
    '%s limité à la facture émise et non au contrat',
    (kind) => {
      const { d, get } = setup();
      d.contractStageInvoice = {
        cancelledAt: null,
        plan: { cancelledAt: null },
        payment: null,
      };
      d.totalPrice = kind === 'Acompte' ? 365 : 730;
      expect(get().interest).toBe(kind === 'Acompte' ? 24 : 48);
      d.sentAt = null;
      expect(get().canClaim).toBe(false);
    },
  );
  it('isole une reprise après échec et un paiement retourné', async () => {
    const { d, get, act } = setup();
    d.payByBankPayments = [
      {
        status: 'FAILED',
        amountInCents: 365000,
        payByBankPaymentAttempts: [
          { paymentStatus: 'FAILED', effectiveDate: null },
        ],
      },
    ];
    expect(get().interest).toBe(240);
    const p = d.payByBankPayments[0];
    p.status = 'SUCCESS';
    p.payByBankPaymentAttempts.push({
      paymentStatus: 'SUCCESS',
      effectiveDate: new Date('2026-10-02'),
    });
    d.invoiceStatus = 'PAID';
    expect(get().interest).toBe(120);
    await act('CLAIM');
    p.status = 'FAILED';
    p.payByBankPaymentAttempts[1].paymentStatus = 'FAILED';
    d.invoiceStatus = 'REJECTED';
    expect(get()).toMatchObject({ review: true, canClaim: false });
  });
  it('refuse toute action quand les conditions ont été exclues', async () => {
    const { act, get } = setup();
    await act('EXCLUDE');
    expect(get().canClaim).toBe(false);
    await expect(act('CLAIM')).rejects.toThrow();
  });
});
