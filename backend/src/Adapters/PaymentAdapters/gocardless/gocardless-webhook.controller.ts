import { Controller, Post, Req } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { GoCardlessWebhookVerifier } from './gocardless-webhook-verifier.service';
import { GoCardlessWebhookService } from './gocardless-webhook.service';

@Controller('api/gocardless/webhooks')
export class GoCardlessWebhookController {
  constructor(
    private readonly goCardlessWebhookService: GoCardlessWebhookService,
    private readonly verifier: GoCardlessWebhookVerifier,
  ) {}

  @Post()
  async handleWebhook(@Req() request: RawBodyRequest<Request>): Promise<void> {
    const webhook = this.verifier.parse(
      request.rawBody,
      request.headers['webhook-signature'],
    );
    await this.goCardlessWebhookService.redirectWebhookToHandler(webhook);
  }
}
