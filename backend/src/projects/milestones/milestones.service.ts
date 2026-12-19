import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import type { User } from 'src/types/extended-request.types';
import { ProjectAccessService } from '../shared/project-access.service';

@Injectable()
export class MilestonesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
  ) {}

  async complete(projectId: string, stageId: string, user: User) {
    const company = await this.access.activeCompany(user, true);
    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "ContractPaymentStage" WHERE id = ${stageId} FOR UPDATE
      `;
      if (!locked.length) throw new NotFoundException('Étape introuvable.');

      const stage = await tx.contractPaymentStage.findFirst({
        where: {
          id: stageId,
          plan: { project: { id: projectId, companyId: company.id } },
        },
        include: {
          plan: {
            select: {
              acceptedAt: true,
              cancelledAt: true,
              project: { select: { cancelledAt: true } },
              estimate: { select: { estimateStatus: true } },
            },
          },
        },
      });
      if (!stage) throw new NotFoundException('Étape introuvable.');
      if (
        !stage.plan.acceptedAt ||
        stage.plan.cancelledAt ||
        stage.plan.project?.cancelledAt ||
        stage.plan.estimate.estimateStatus !== 'ACCEPTED' ||
        stage.cancelledAt
      ) {
        throw new ForbiddenException('Ce projet n’est plus actif.');
      }
      if (stage.completedAt)
        return { completedAt: stage.completedAt, alreadyCompleted: true };
      const preceding = await tx.contractPaymentStage.findFirst({
        where: {
          planId: stage.planId,
          sequence: { lt: stage.sequence },
          completedAt: null,
        },
        select: { id: true },
      });
      if (preceding)
        throw new BadRequestException(
          'Terminez d’abord les étapes précédentes.',
        );
      const completedAt = new Date();
      await tx.contractPaymentStage.update({
        where: { id: stageId },
        data: { completedAt, completedByUserId: user.id },
      });
      return { completedAt, alreadyCompleted: false };
    });
  }
}
