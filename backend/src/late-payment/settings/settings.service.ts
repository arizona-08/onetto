import {
  Injectable,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { today, semester } from '../calculation/calendar';
import { annual } from '../calculation/calculator';
import { terms } from './terms';
@Injectable()
export class SettingsService {
  constructor(private db: PrismaService) {}
  async settings(id: string, userId: string, bps?: number | null) {
    const company = await this.db.company.findFirst({
      where: {
        id,
        OR: [
          { ownerId: userId },
          { companyUsers: { some: { userId, isHidden: false } } },
        ],
      },
      select: { ownerId: true, status: true, lateCustomBps: true },
    });
    if (!company) throw new ForbiddenException();
    const canManage = company.ownerId === userId && company.status === 'ACTIVE';
    const day = today();
    const rate = await this.db.lateRate.findUnique({
      where: { semester: new Date(semester(day)) },
    });
    if (bps !== undefined) {
      if (!canManage) throw new ForbiddenException();
      if (bps !== null) {
        if (!Number.isInteger(bps) || bps <= 0)
          throw new BadRequestException('Taux incorrect.');
        annual(day, bps, rate ? [rate] : []);
      }
      await this.db.company.update({
        where: { id, ownerId: userId, status: 'ACTIVE' },
        data: { lateCustomBps: bps },
      });
    }
    const custom = bps === undefined ? company.lateCustomBps : bps;
    return {
      canManage,
      custom,
      terms: terms(custom),
      minimum: rate ? rate.legalBps * 3 : null,
      indexed: rate ? rate.ecbBps + 1000 : null,
    };
  }
}
