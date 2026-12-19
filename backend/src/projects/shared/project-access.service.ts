import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import type { User } from 'src/types/extended-request.types';

@Injectable()
export class ProjectAccessService {
  constructor(private readonly prisma: PrismaService) {}

  async activeCompany(user: User, manage = false) {
    const companyId = user.lastConnectedCompanyId;
    if (!companyId) {
      throw new NotFoundException('Sélectionnez une entreprise.');
    }
    const company = await this.prisma.company.findFirst({
      where: {
        id: companyId,
        OR: [
          { ownerId: user.id },
          {
            companyUsers: {
              some: {
                userId: user.id,
                isHidden: false,
                ...(manage ? { role: 'ADMIN' } : {}),
              },
            },
          },
        ],
      },
      select: {
        id: true,
        status: true,
        ownerId: true,
        companyUsers: {
          where: { userId: user.id, role: 'ADMIN', isHidden: false },
          select: { id: true },
          take: 1,
        },
      },
    });
    if (!company) throw new ForbiddenException('Entreprise inaccessible.');
    if (manage && company.status !== 'ACTIVE') {
      throw new ForbiddenException('Cette entreprise est fermée.');
    }
    return {
      id: company.id,
      status: company.status,
      canManage: company.ownerId === user.id || company.companyUsers.length > 0,
    };
  }
}
