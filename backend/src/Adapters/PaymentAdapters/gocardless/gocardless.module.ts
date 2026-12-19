import { Module } from '@nestjs/common';
import { GoCardlessWebhookController } from './gocardless-webhook.controller';
import { GoCardlessProviderService } from './gocardless-provider.service';
import { GoCardlessMandateWebhookHandler } from './webhook-handlers/gocardless-mandate-webhook.handler';
import { GoCardlessPaymentWebhookHandler } from './webhook-handlers/gocardless-payment-webhook.handler';
import { GoCardlessPayoutWebhookHandler } from './webhook-handlers/gocardless-payout-webhook.handler';
import { GoCardlessSubscriptionWebhookHandler } from './webhook-handlers/gocardless-subscription-webhook.handler';
import { PrismaModule } from 'src/prisma/prisma.module';
import { MailModule } from 'src/mail/mail.module';
import { GoCardlessOAuthController } from './gocardless-oauth.controller';
import { GoCardlessOAuthService } from './gocardless-oauth.service';
import { GoCardlessStatusMatcherService } from './gocardless-status-matcher.service';
import { GoCardlessInstalmentSchedulesWebhookHandler } from './webhook-handlers/gocardless-instalment-schedules-webhook.handler';
import { GoCardlessWebhookService } from './gocardless-webhook.service';
import { GoCardlessWebhookVerifier } from './gocardless-webhook-verifier.service';
import { GoCardlessBillingRequestWebhookHandler } from './webhook-handlers/gocardless-billing-request-webhook.handler';
import { InvoicePaymentStatusModule } from 'src/invoice-payments/invoice-payment-status.module';
import { PlanAccessModule } from 'src/plan-access/plan-access.module';
import { GoCardlessInstalmentRetryService } from './gocardless-instalment-retry.service';
import { GoCardlessConnectionHealthService } from './gocardless-connection-health.service';
import { UserModule } from 'src/user/user.module';
import { GoCardlessReconciliationService } from './gocardless-reconciliation.service';
import { NotificationsModule } from 'src/notifications/notifications.module';

@Module({
  imports: [
    PrismaModule,
    MailModule,
    InvoicePaymentStatusModule,
    PlanAccessModule,
    UserModule,
    NotificationsModule,
  ],
  controllers: [GoCardlessWebhookController, GoCardlessOAuthController],
  providers: [
    GoCardlessProviderService,
    GoCardlessMandateWebhookHandler,
    GoCardlessPaymentWebhookHandler,
    GoCardlessInstalmentSchedulesWebhookHandler,
    GoCardlessPayoutWebhookHandler,
    GoCardlessSubscriptionWebhookHandler,
    GoCardlessBillingRequestWebhookHandler,
    GoCardlessWebhookService,
    GoCardlessWebhookVerifier,
    GoCardlessOAuthService,
    GoCardlessStatusMatcherService,
    GoCardlessInstalmentRetryService,
    GoCardlessConnectionHealthService,
    GoCardlessReconciliationService,
  ],
  exports: [
    GoCardlessProviderService,
    GoCardlessInstalmentRetryService,
    GoCardlessReconciliationService,
    GoCardlessOAuthService,
  ],
})
export class GoCardlessModule {}
