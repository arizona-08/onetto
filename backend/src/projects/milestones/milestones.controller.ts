import {
  Controller,
  Param,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from 'src/auth/auth.guard';
import type { ExtendedRequest } from 'src/types/extended-request.types';
import { MilestonesService } from './milestones.service';

@UseGuards(AuthGuard)
@Controller('api/projects/:projectId/stages')
export class MilestonesController {
  constructor(private readonly milestones: MilestonesService) {}

  @Post(':stageId/complete')
  complete(
    @Param('projectId') projectId: string,
    @Param('stageId') stageId: string,
    @Req() request: ExtendedRequest,
  ) {
    if (!request.user) throw new UnauthorizedException('Non authentifié.');
    return this.milestones.complete(projectId, stageId, request.user);
  }

  @Post(':stageId/reopen')
  reopen(
    @Param('projectId') projectId: string,
    @Param('stageId') stageId: string,
    @Req() request: ExtendedRequest,
  ) {
    if (!request.user) throw new UnauthorizedException('Non authentifié.');
    return this.milestones.reopen(projectId, stageId, request.user);
  }
}
