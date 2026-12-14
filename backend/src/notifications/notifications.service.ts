import { Injectable } from '@nestjs/common';
import { AppNotificationType, Prisma } from '@prisma/client';
import { MailService } from 'src/mail/mail.service';
import { PrismaService } from 'src/prisma/prisma.service';
import {
  LIST_PAGE_SIZE,
  listPage,
  listPagination,
  listQuery,
} from 'src/common/list-pagination';

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  async notifyCompany(input: {
    companyId: string;
    type: AppNotificationType;
    title: string;
    message: string;
    href?: string;
    deduplicationKey: string;
    metadata?: Prisma.InputJsonValue;
  }) {
    const company = await this.prisma.company.findUnique({
      where: { id: input.companyId },
      select: {
        status: true,
        owner: { select: { id: true, email: true } },
        companyUsers: {
          where: { role: 'ADMIN', isHidden: false },
          select: { user: { select: { id: true, email: true } } },
        },
      },
    });

    if (!company || company.status === 'CLOSED') {
      return;
    }

    const recipients = [
      company.owner,
      ...company.companyUsers.map(({ user }) => user),
    ].filter(
      (user, index, users) =>
        users.findIndex((candidate) => candidate.id === user.id) === index,
    );
    await Promise.all(
      recipients.map(async (user) => {
        const notification = await this.prisma.appNotification.upsert({
          where: {
            userId_deduplicationKey: {
              userId: user.id,
              deduplicationKey: input.deduplicationKey,
            },
          },
          create: {
            userId: user.id,
            companyId: input.companyId,
            type: input.type,
            title: input.title,
            message: input.message,
            href: input.href,
            deduplicationKey: input.deduplicationKey,
            metadata: input.metadata,
          },
          update: {},
        });

        if (notification.createdAt.getTime() + 1_000 < Date.now()) {
          return;
        }

        await this.mail.sendMail({
          to: user.email,
          ...this.mail.createAppNotificationMail(input),
        });
      }),
    );
  }

  async listForUser(userId: string, search?: string, requestedPage?: string) {
    const query = listQuery(search);
    const where: Prisma.AppNotificationWhereInput = {
      userId,
      ...(query
        ? {
            OR: [
              { title: { contains: query, mode: 'insensitive' } },
              { message: { contains: query, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const total = await this.prisma.appNotification.count({ where });
    const pagination = listPagination(total, listPage(requestedPage));
    const items = await this.prisma.appNotification.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (pagination.page - 1) * LIST_PAGE_SIZE,
      take: LIST_PAGE_SIZE,
    });
    return { items, pagination };
  }
  markRead(userId: string, notificationId: string) {
    return this.prisma.appNotification.updateMany({
      where: { id: notificationId, userId },
      data: { readAt: new Date() },
    });
  }
}
