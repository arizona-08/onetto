import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import type { User } from 'src/types/extended-request.types';
import { ProjectAccessService } from '../shared/project-access.service';
import { projectInclude, projectView } from '../shared/project-view';

@Injectable()
export class ProjectDetailsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
  ) {}

  async rename(projectId: string, title: string, user: User) {
    const company = await this.access.activeCompany(user, true);
    const trimmedTitle = title?.trim();
    if (!trimmedTitle || trimmedTitle.length > 120) {
      throw new BadRequestException(
        'Le nom du projet doit contenir entre 1 et 120 caractères.',
      );
    }

    const updated = await this.prisma.project.updateMany({
      where: { id: projectId, companyId: company.id },
      data: { title: trimmedTitle },
    });
    if (updated.count !== 1) throw new NotFoundException('Projet introuvable.');
    return { id: projectId, title: trimmedTitle };
  }

  async get(projectId: string, user: User) {
    const company = await this.access.activeCompany(user);
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, companyId: company.id },
      include: projectInclude,
    });
    if (!project) throw new NotFoundException('Projet introuvable.');

    const view = projectView(project);
    return {
      ...view,
      canManage: company.canManage && company.status === 'ACTIVE',
      stages: view.stages.map((stage, index) => {
        const earlierStages = view.stages.slice(0, index);
        const earlierUnpaidInCents = earlierStages.reduce(
          (sum, previous) =>
            sum +
            (previous.invoice &&
            !['PAID', 'PAID_MANUALLY'].includes(previous.invoice.invoiceStatus)
              ? previous.amountInCents
              : 0),
          0,
        );
        return {
          ...stage,
          earlierUnpaidInCents,
          canComplete:
            company.canManage &&
            company.status === 'ACTIVE' &&
            view.status === 'ACTIVE' &&
            !stage.completedAt &&
            !stage.cancelledAt &&
            earlierStages.every((previous) => previous.completedAt),
          canReopen:
            company.canManage &&
            company.status === 'ACTIVE' &&
            view.status === 'ACTIVE' &&
            Boolean(stage.completedAt) &&
            !stage.cancelledAt &&
            !stage.invoice &&
            !stage.payment &&
            !view.stages.slice(index + 1).some((next) => next.completedAt),
          canIssueAndCharge:
            company.canManage &&
            company.status === 'ACTIVE' &&
            view.status === 'ACTIVE' &&
            Boolean(stage.completedAt) &&
            !stage.cancelledAt &&
            !stage.payment &&
            !['REVOKED', 'FAILED'].includes(project.plan.mandateStatus) &&
            earlierStages.every(
              (previous) =>
                previous.invoice && previous.invoice.invoiceStatus !== 'DRAFT',
            ) &&
            (stage.kind !== 'BALANCE' || earlierUnpaidInCents === 0) &&
            (!stage.invoice ||
              stage.invoice.invoiceStatus === 'DRAFT' ||
              (stage.invoice.invoiceStatus === 'PENDING' &&
                ['DELIVERED', 'FAILED'].includes(stage.invoice.deliveryState))),
          canRetry:
            company.canManage &&
            company.status === 'ACTIVE' &&
            stage.payment?.status === 'FAILED' &&
            stage.invoice?.invoiceStatus === 'REJECTED' &&
            project.plan.mandateStatus === 'ACTIVE' &&
            !stage.payment.automaticRetryScheduled &&
            !stage.payment.manualRetryRequestedAt &&
            Boolean(stage.payment.providerPaymentId),
          canReconcile:
            company.canManage &&
            Boolean(
              stage.payment?.providerPaymentId ||
              stage.payment?.status === 'UNCERTAIN',
            ),
        };
      }),
    };
  }
}
