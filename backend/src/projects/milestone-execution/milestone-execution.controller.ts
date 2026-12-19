import {
  Body,
  Controller,
  Param,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from 'src/auth/auth.guard';
import type { ExtendedRequest } from 'src/types/extended-request.types';
import { ExecuteMilestoneDto } from './dto/execute-milestone.dto';
import { MilestoneExecutionService } from './milestone-execution.service';

@UseGuards(AuthGuard)
@Controller('api/projects/:projectId/stages')
export class MilestoneExecutionController {
  constructor(private readonly execution: MilestoneExecutionService) {}

  @Post(':stageId/execute')
  execute(
    @Param('projectId') projectId: string,
    @Param('stageId') stageId: string,
    @Body() body: ExecuteMilestoneDto,
    @Req() request: ExtendedRequest,
  ) {
    if (!request.user) throw new UnauthorizedException('Non authentifié.');
    return this.execution.execute(
      projectId,
      stageId,
      request.user,
      body.acknowledgeUnpaidPrevious,
    );
  }
}
