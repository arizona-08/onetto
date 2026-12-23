import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  StreamableFile,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from 'src/auth/auth.guard';
import type { ExtendedRequest } from 'src/types/extended-request.types';
import { ActionDto } from './dto/action.dto';
import { PenaltyService } from './penalty.service';
@UseGuards(AuthGuard)
@Controller('api/late-payment/invoices/:id')
export class PenaltyController {
  constructor(private service: PenaltyService) {}
  @Get() get(@Param('id') id: string, @Req() r: ExtendedRequest) {
    if (!r.user) throw new UnauthorizedException();
    return this.service.get(id, r.user);
  }
  @Post() act(
    @Param('id') id: string,
    @Req() r: ExtendedRequest,
    @Body() dto: ActionDto,
  ) {
    if (!r.user) throw new UnauthorizedException();
    return this.service.act(id, r.user, dto);
  }
  @Get(':ref') async download(
    @Param('id') id: string,
    @Param('ref') ref: string,
    @Req() r: ExtendedRequest,
  ) {
    if (!r.user) throw new UnauthorizedException();
    return new StreamableFile(await this.service.download(id, ref, r.user), {
      type: 'application/pdf',
      disposition: 'attachment; filename="decompte.pdf"',
    });
  }
}
