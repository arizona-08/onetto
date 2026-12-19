import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ContractPaymentService } from 'src/documents/contract-payments/contract-payment.service';
import type { User } from 'src/types/extended-request.types';
import { ProjectDetailsService } from '../project-details/project-details.service';

@Injectable()
export class MilestoneExecutionService {
  constructor(
    private readonly details: ProjectDetailsService,
    private readonly contracts: ContractPaymentService,
  ) {}

  async execute(
    projectId: string,
    stageId: string,
    user: User,
    acknowledgeUnpaidPrevious: boolean,
  ) {
    const project = await this.details.get(projectId, user);
    if (!project.canManage)
      throw new ForbiddenException('Vous ne pouvez pas facturer ce projet.');
    const stage = project.stages.find((item) => item.id === stageId);
    if (!stage) throw new NotFoundException('Étape introuvable.');
    if (!stage.completedAt)
      throw new BadRequestException(
        'Marquez cette étape comme terminée avant de la facturer.',
      );
    if (stage.earlierUnpaidInCents > 0 && !acknowledgeUnpaidPrevious) {
      throw new BadRequestException(
        'Confirmez explicitement la présence des acomptes précédents impayés.',
      );
    }
    if (!stage.canIssueAndCharge) {
      throw new BadRequestException(
        'Cette étape ne peut pas être facturée ou prélevée à nouveau.',
      );
    }
    return this.contracts.issueAndChargeStage(
      stageId,
      user,
      acknowledgeUnpaidPrevious,
    );
  }
}
