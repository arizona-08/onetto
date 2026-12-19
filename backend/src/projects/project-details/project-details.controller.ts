import {
  Controller,
  Get,
  Param,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from 'src/auth/auth.guard';
import type { ExtendedRequest } from 'src/types/extended-request.types';
import { ProjectDetailsService } from './project-details.service';

@UseGuards(AuthGuard)
@Controller('api/projects')
export class ProjectDetailsController {
  constructor(private readonly projects: ProjectDetailsService) {}

  @Get(':projectId')
  get(@Param('projectId') projectId: string, @Req() request: ExtendedRequest) {
    if (!request.user) throw new UnauthorizedException('Non authentifié.');
    return this.projects.get(projectId, request.user);
  }
}
