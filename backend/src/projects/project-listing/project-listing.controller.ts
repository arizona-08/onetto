import {
  Controller,
  Get,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from 'src/auth/auth.guard';
import type { ExtendedRequest } from 'src/types/extended-request.types';
import { ListProjectsQueryDto } from './dto/list-projects-query.dto';
import { ProjectListingService } from './project-listing.service';

@UseGuards(AuthGuard)
@Controller('api/projects')
export class ProjectListingController {
  constructor(private readonly projects: ProjectListingService) {}

  @Get()
  list(@Req() request: ExtendedRequest, @Query() query: ListProjectsQueryDto) {
    if (!request.user) throw new UnauthorizedException('Non authentifié.');
    return this.projects.list(request.user, query);
  }
}
