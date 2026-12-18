import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InvalidSignatureError, parse } from 'gocardless-nodejs/webhooks';
import { GoCardlessWebhookDto } from './webhook-handlers/dtos/event.dto';

@Injectable()
export class GoCardlessWebhookVerifier {
  constructor(private readonly configService: ConfigService) {}

  parse(
    rawBody: Buffer | undefined,
    signature: string | string[] | undefined,
  ): GoCardlessWebhookDto {
    const secret = this.configService.get<string>(
      'GOCARDLESS_WEBHOOK_ENDPOINT_SECRET',
    );
    if (!secret) {
      throw new ServiceUnavailableException(
        'Webhook GoCardless non configuré.',
      );
    }
    if (!rawBody || typeof signature !== 'string' || !signature) {
      throw new UnauthorizedException('Signature GoCardless manquante.');
    }

    let events: GoCardlessWebhookDto['events'];
    try {
      events = parse(
        rawBody,
        secret,
        signature,
      ) as GoCardlessWebhookDto['events'];
    } catch (error) {
      if (
        error instanceof InvalidSignatureError ||
        (error as Error).name === 'InvalidSignatureError'
      ) {
        throw new UnauthorizedException('Signature GoCardless invalide.');
      }
      throw new BadRequestException('Webhook GoCardless invalide.');
    }
    if (!Array.isArray(events)) {
      throw new BadRequestException('Webhook GoCardless invalide.');
    }
    return { events };
  }
}
