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
    return this.setCompletion(projectId, stageId, user, true);
  }

  reopen(projectId: string, stageId: string, user: User) {
    return this.setCompletion(projectId, stageId, user, false);
  }

  private async setCompletion(
    projectId: string,
    stageId: string,
    user: User,
    completed: boolean,
  ) {
    const company = await this.access.activeCompany(user, true);
    return this.prisma.$transaction(async (tx) => {
      // Sérialiser la réouverture et la validation de deux étapes voisines.
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT s.id FROM "ContractPaymentStage" s
        JOIN "Project" p ON p."planId" = s."planId"
        WHERE p.id = ${projectId} AND p."companyId" = ${company.id}
        ORDER BY s.sequence FOR UPDATE OF s
      `;
      if (!locked.length) throw new NotFoundException('Étape introuvable.');

      const stage = await tx.contractPaymentStage.findFirst({
        where: {
          id: stageId,
          plan: { project: { id: projectId, companyId: company.id } },
        },
        include: {
          payment: { select: { id: true } },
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
      if (!completed) {
        if (!stage.completedAt) return { completedAt: null };
        if (stage.invoiceId || stage.payment)
          throw new BadRequestException(
            'Une facture ou un prélèvement est déjà associé à cette étape.',
          );
        const later = await tx.contractPaymentStage.findFirst({
          where: {
            planId: stage.planId,
            sequence: { gt: stage.sequence },
            completedAt: { not: null },
          },
          select: { id: true },
        });
        if (later)
          throw new BadRequestException(
            'Rouvrez d’abord la dernière étape terminée.',
          );
        await tx.contractPaymentStage.update({
          where: { id: stageId },
          data: { completedAt: null, completedByUserId: null },
        });
        return { completedAt: null };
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
