import { NotificationsService } from './notifications.service';

describe('NotificationsService listForUser', () => {
  const prisma = {
    appNotification: { count: jest.fn(), findMany: jest.fn() },
  };
  const service = new NotificationsService(prisma as never, {} as never);

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.appNotification.count.mockResolvedValue(12);
    prisma.appNotification.findMany.mockResolvedValue([
      { id: 'notification-1' },
    ]);
  });

  it('cherche sur le titre et le message et renvoie la page demandée', async () => {
    const result = await service.listForUser('user-1', '  paiement  ', '2');
    expect(result.pagination).toEqual({
      page: 2,
      pageSize: 10,
      total: 12,
      totalPages: 2,
    });
    expect(prisma.appNotification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: 'user-1',
          OR: [
            { title: { contains: 'paiement', mode: 'insensitive' } },
            { message: { contains: 'paiement', mode: 'insensitive' } },
          ],
        },
      }),
    );
    expect(prisma.appNotification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 10, take: 10 }),
    );
  });

  it('ramène une page trop éloignée sur la dernière page disponible', async () => {
    const result = await service.listForUser('user-1', '', '999');
    expect(result.pagination.page).toBe(2);
    expect(prisma.appNotification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 10 }),
    );
  });
});
