import {
  Controller,
  Body,
  Get,
  Param,
  Patch,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from 'src/auth/auth.guard';
import type { ExtendedRequest } from 'src/types/extended-request.types';
import { ProjectDetailsService } from './project-details.service';
import { RenameProjectDto } from './dto/rename-project.dto';

@UseGuards(AuthGuard)
@Controller('api/projects')
export class ProjectDetailsController {
  constructor(private readonly projects: ProjectDetailsService) {}

  @Get(':projectId')
  get(@Param('projectId') projectId: string, @Req() request: ExtendedRequest) {
    if (!request.user) throw new UnauthorizedException('Non authentifié.');
    return this.projects.get(projectId, request.user);
  }

  @Patch(':projectId')
  rename(
    @Param('projectId') projectId: string,
    @Body() body: RenameProjectDto,
    @Req() request: ExtendedRequest,
  ) {
    if (!request.user) throw new UnauthorizedException('Non authentifié.');
    return this.projects.rename(projectId, body.title, request.user);
  }
}
