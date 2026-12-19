import { createHmac } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';

jest.mock('./gocardless-webhook.service', () => ({
  GoCardlessWebhookService: class GoCardlessWebhookService {},
}));

import { GoCardlessWebhookController } from './gocardless-webhook.controller';
import { GoCardlessWebhookService } from './gocardless-webhook.service';
import { GoCardlessWebhookVerifier } from './gocardless-webhook-verifier.service';

describe('GoCardlessWebhookController', () => {
  const handler = {
    redirectWebhookToHandler: jest.fn().mockResolvedValue(undefined),
  };
  const config = { get: jest.fn().mockReturnValue('webhook-secret') };
  const controller = new GoCardlessWebhookController(
    handler as never,
    new GoCardlessWebhookVerifier(config as never),
  );
  const body = Buffer.from(JSON.stringify({ events: [{ id: 'EV1' }] }));

  beforeEach(() => {
    jest.clearAllMocks();
    config.get.mockReturnValue('webhook-secret');
  });

  it('transmet uniquement les événements dont la signature est valide', async () => {
    const signature = createHmac('sha256', 'webhook-secret')
      .update(body)
      .digest('hex');
    await controller.handleWebhook({
      rawBody: body,
      headers: { 'webhook-signature': signature },
    } as never);
    expect(handler.redirectWebhookToHandler).toHaveBeenCalledWith({
      events: [{ id: 'EV1' }],
    });
  });

  it('rejette une signature invalide sans traiter les événements', async () => {
    await expect(
      controller.handleWebhook({
        rawBody: body,
        headers: { 'webhook-signature': 'bad' },
      } as never),
    ).rejects.toMatchObject({ status: 401 });
    expect(handler.redirectWebhookToHandler).not.toHaveBeenCalled();
  });

  it('refuse le traitement si le secret est absent', async () => {
    config.get.mockReturnValue(undefined);
    await expect(
      controller.handleWebhook({ rawBody: body, headers: {} } as never),
    ).rejects.toMatchObject({ status: 503 });
    expect(handler.redirectWebhookToHandler).not.toHaveBeenCalled();
  });

  it('vérifie la signature avec le corps HTTP brut avant tout traitement', async () => {
    const module = await Test.createTestingModule({
      controllers: [GoCardlessWebhookController],
      providers: [
        { provide: GoCardlessWebhookService, useValue: handler },
        GoCardlessWebhookVerifier,
        { provide: ConfigService, useValue: config },
      ],
    }).compile();
    const app: INestApplication = module.createNestApplication({
      rawBody: true,
    });
    await app.init();

    try {
      const signature = createHmac('sha256', 'webhook-secret')
        .update(body)
        .digest('hex');
      await request(app.getHttpServer())
        .post('/api/gocardless/webhooks')
        .set('Content-Type', 'application/json')
        .set('Webhook-Signature', signature)
        .send(body.toString())
        .expect(201);
      expect(handler.redirectWebhookToHandler).toHaveBeenCalledTimes(1);

      await request(app.getHttpServer())
        .post('/api/gocardless/webhooks')
        .set('Content-Type', 'application/json')
        .set('Webhook-Signature', signature)
        .send(JSON.stringify({ events: [{ id: 'EV2' }] }))
        .expect(401);
      expect(handler.redirectWebhookToHandler).toHaveBeenCalledTimes(1);
    } finally {
      await app.close();
    }
  });
});
