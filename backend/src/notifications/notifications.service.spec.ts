import { NotificationsService } from './notifications.service';

describe('NotificationsService.notifyCompany', () => {
  const input = {
    companyId: 'company-1',
    type: 'PAYMENT_SUBMITTED',
    title: 'Paiement en cours',
    message: 'Paiement soumis à la banque.',
    deduplicationKey: 'payment:invoice-1:submitted',
  } as const;

  function setup() {
    const owner = { id: 'owner', email: 'owner@example.com' };
    const createMany = jest.fn();
    const prisma = {
      company: {
        findUnique: jest.fn().mockResolvedValue({
          status: 'ACTIVE',
          owner,
          companyUsers: [{ user: owner }],
        }),
      },
      appNotification: { createMany },
    };
    const mail = { createAppNotificationMail: jest.fn(), sendMail: jest.fn() };
    const service = new NotificationsService(prisma as never, mail as never);
    return { service, createMany, mail };
  }

  it('envoie un seul e-mail pour deux appels concurrents avec la même clé', async () => {
    const { service, createMany, mail } = setup();
    createMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });

    await Promise.all([
      service.notifyCompany(input),
      service.notifyCompany(input),
    ]);

    expect(createMany).toHaveBeenCalledTimes(2);
    expect(createMany).toHaveBeenCalledWith({
      skipDuplicates: true,
      data: { ...input, userId: 'owner' },
    });
    expect(mail.sendMail).toHaveBeenCalledTimes(1);
    expect(mail.sendMail).toHaveBeenCalledWith({ to: 'owner@example.com' });
  });

  it('propage les erreurs de base de données', async () => {
    const { service, createMany, mail } = setup();
    createMany.mockRejectedValue(new Error('Connexion interrompue'));
    await expect(service.notifyCompany(input)).rejects.toThrow(
      'Connexion interrompue',
    );
    expect(mail.sendMail).not.toHaveBeenCalled();
  });
});
