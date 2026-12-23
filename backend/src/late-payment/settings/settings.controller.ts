import {
  Controller,
  Get,
  Put,
  Param,
  Body,
  Req,
  UseGuards,
  ForbiddenException,
} from '@nestjs/common';
import { AuthGuard } from 'src/auth/auth.guard';
import type { ExtendedRequest } from 'src/types/extended-request.types';
import { SettingsDto } from './dto/settings.dto';
import { SettingsService } from './settings.service';
@UseGuards(AuthGuard)
@Controller('api/late-payment/settings')
export class SettingsController {
  constructor(private service: SettingsService) {}
  @Get(':id') get(@Param('id') id: string, @Req() req: ExtendedRequest) {
    if (!req.user) throw new ForbiddenException();
    return this.service.settings(id, req.user.id);
  }
  @Put(':id') save(
    @Param('id') id: string,
    @Body() dto: SettingsDto,
    @Req() req: ExtendedRequest,
  ) {
    if (!req.user) throw new ForbiddenException();
    return this.service.settings(id, req.user.id, dto.bps);
  }
}
