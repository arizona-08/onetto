import {
  Controller,
  Get,
  Post,
  Req,
  Res,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import type { Response } from 'express';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { WebhookTransactionDto } from './webhook-handlers/dtos/transaction.dto';
import { BridgeWebhookHandler } from './webhook-handlers/webhook.handler';

@Controller('api/bridge/webhooks')
export class BridgeWebhookController {
  constructor(
    private readonly bridgeWebhookHandler: BridgeWebhookHandler,
    private readonly configService: ConfigService,
  ) {}

  @Post('payment')
  async handlePaymentTransactionAttempt(
    @Req() request: RawBodyRequest<Request>,
  ) {
    const secret = this.configService.get<string>('BRIDGE_WEBHOOK_SECRET');
    if (!secret) {
      throw new ServiceUnavailableException('Webhook Bridge non configuré.');
    }

    const signature = request.headers['bridgeapi-signature'];
    if (!request.rawBody || typeof signature !== 'string') {
      throw new UnauthorizedException('Signature Bridge manquante.');
    }

    const expected = createHmac('sha256', secret)
      .update(request.rawBody)
      .digest();
    const valid = signature.split(',').some((part) => {
      const match = /^v1=([a-fA-F0-9]{64})$/.exec(part.trim());
      if (!match) return false;
      return timingSafeEqual(expected, Buffer.from(match[1], 'hex'));
    });
    if (!valid) {
      throw new UnauthorizedException('Signature Bridge invalide.');
    }

    await this.bridgeWebhookHandler.handleWebhook(
      request.body as WebhookTransactionDto,
    );

    return { message: 'Webhook received successfully' };
  }

  // temporary endpoint to redirect to the frontend callback URL
  @Get('payment/callback')
  paymentCallback(@Res() res: Response) {
    return res.redirect('http://localhost:3000/payment/callback');
  }
}
