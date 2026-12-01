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
import { ArchiveListService } from './archive-list.service';

@UseGuards(AuthGuard)
@Controller('api/archives')
export class ArchiveController {
  constructor(private readonly archives: ArchiveListService) {}

  @Get()
  list(
    @Req() req: ExtendedRequest,
    @Query('companyId') companyId?: string,
    @Query('q') query?: string,
    @Query('page') page?: string,
  ) {
    if (!req.user || !companyId)
      throw new UnauthorizedException('Entreprise non sélectionnée.');
    return this.archives.list(companyId, req.user.id, query, page);
  }
}
