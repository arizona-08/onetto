import { Controller, Post, Req } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { SubscriptionWebhookService } from './subscription-webhook.service';

@Controller('api/stripe/webhook')
export class SubscriptionWebhookController {
  constructor(
    private readonly subscriptionWebhookService: SubscriptionWebhookService,
  ) {}

  @Post()
  async handleStripeWebhook(@Req() request: RawBodyRequest<Request>) {
    const event = this.subscriptionWebhookService.verifyEvent(
      request.rawBody,
      request.headers['stripe-signature'],
    );
    await this.subscriptionWebhookService.handleWebhook(event);
  }
}
