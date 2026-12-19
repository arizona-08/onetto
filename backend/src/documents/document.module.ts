import { Module } from '@nestjs/common';
import { PrismaModule } from 'src/prisma/prisma.module';
import { DocumentController } from './document-management/document.controller';
import { DocumentService } from './document-management/document.service';
import { AuthModule } from 'src/auth/auth.module';
import { JwtModule } from '@nestjs/jwt';
import { UserModule } from 'src/user/user.module';
import { MailModule } from 'src/mail/mail.module';
import { NegociationController } from './negotiations/negociation.controller';
import { PublicPaymentController } from './payment-links/public-payment.controller';
import { PaymentProviderModule } from 'src/Adapters/PaymentAdapters/payment-provider.module';
import { ConfigModule } from '@nestjs/config';
import { PdfModule } from 'src/pdf/pdf.module';
import { PlanAccessModule } from 'src/plan-access/plan-access.module';
import { ElectronicInvoicingModule } from 'src/electronic-invoicing/electronic-invoicing.module';
import { NotificationsModule } from 'src/notifications/notifications.module';
import { StorageModule } from 'src/storage/storage.module';
import { ContractPaymentService } from './contract-payments/contract-payment.service';
import { PublicContractController } from './contract-flow-return/public-contract.controller';
import { ContractPaymentController } from './contract-payments/contract-payment.controller';
import { ContractFlowReturnService } from './contract-flow-return/contract-flow-return.service';
import { EstimateExpirationService } from './negotiations/estimate-expiration.service';

@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    UserModule,
    AuthModule,
    JwtModule,
    MailModule,
    PdfModule,
    PlanAccessModule,
    PaymentProviderModule,
    ElectronicInvoicingModule,
    NotificationsModule,
    StorageModule,
  ],
  controllers: [
    DocumentController,
    NegociationController,
    PublicPaymentController,
    PublicContractController,
    ContractPaymentController,
  ],
  providers: [
    DocumentService,
    ContractPaymentService,
    ContractFlowReturnService,
    EstimateExpirationService,
  ],
  exports: [ContractPaymentService],
})
export class DocumentModule {}
