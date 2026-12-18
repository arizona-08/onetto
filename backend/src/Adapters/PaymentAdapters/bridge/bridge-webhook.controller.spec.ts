import { createHmac } from 'node:crypto';
import { BridgeWebhookController } from './bridge-webhook.controller';

describe('BridgeWebhookController', () => {
  const handler = { handleWebhook: jest.fn().mockResolvedValue(undefined) };
  const config = { get: jest.fn().mockReturnValue('bridge-secret') };
  const controller = new BridgeWebhookController(
    handler as never,
    config as never,
  );
  const event = {
    type: 'payment.transaction.updated',
    content: { status: 'succeeded' },
  };
  const rawBody = Buffer.from(JSON.stringify(event));

  beforeEach(() => {
    jest.clearAllMocks();
    config.get.mockReturnValue('bridge-secret');
  });

  it('accepte une signature v1 valide parmi plusieurs signatures', async () => {
    const signature = createHmac('sha256', 'bridge-secret')
      .update(rawBody)
      .digest('hex')
      .toUpperCase();
    await controller.handlePaymentTransactionAttempt({
      rawBody,
      body: event,
      headers: { 'bridgeapi-signature': `v2=bad,v1=${signature}` },
    } as never);
    expect(handler.handleWebhook).toHaveBeenCalledWith(event);
  });

  it('rejette les signatures invalides et les anciens schémas', async () => {
    await expect(
      controller.handlePaymentTransactionAttempt({
        rawBody,
        body: event,
        headers: { 'bridgeapi-signature': `v0=${'0'.repeat(64)}` },
      } as never),
    ).rejects.toMatchObject({ status: 401 });
    expect(handler.handleWebhook).not.toHaveBeenCalled();
  });

  it('refuse le traitement si le secret Bridge est absent', async () => {
    config.get.mockReturnValue(undefined);
    await expect(
      controller.handlePaymentTransactionAttempt({
        rawBody,
        body: event,
        headers: {},
      } as never),
    ).rejects.toMatchObject({ status: 503 });
    expect(handler.handleWebhook).not.toHaveBeenCalled();
  });
});
