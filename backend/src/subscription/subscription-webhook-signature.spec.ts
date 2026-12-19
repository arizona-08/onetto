import Stripe from 'stripe';
import { SubscriptionWebhookService } from './subscription-webhook.service';

describe('SubscriptionWebhookService webhook signature', () => {
  const config = {
    getOrThrow: () => 'sk_test_example',
    get: () => 'whsec_test',
  };
  const service = new SubscriptionWebhookService(
    {} as never,
    config as never,
    {} as never,
  );
  const rawBody = Buffer.from(JSON.stringify({ id: 'evt_1', type: 'ping' }));

  it('accepte un événement Stripe signé', () => {
    const signature = Stripe.webhooks.generateTestHeaderString({
      payload: rawBody.toString(),
      secret: 'whsec_test',
    });
    expect(service.verifyEvent(rawBody, signature).id).toBe('evt_1');
  });

  it('rejette un événement non signé', () => {
    expect(() => service.verifyEvent(rawBody, undefined)).toThrow(
      'Signature Stripe manquante.',
    );
  });

  it('refuse le traitement si le secret Stripe est absent', () => {
    const unconfigured = new SubscriptionWebhookService(
      {} as never,
      { getOrThrow: () => 'sk_test_example', get: () => undefined } as never,
      {} as never,
    );
    expect(() => unconfigured.verifyEvent(rawBody, 'signature')).toThrow(
      'Webhook Stripe non configuré.',
    );
  });
});
