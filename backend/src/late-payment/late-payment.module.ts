import { JwtModule } from '@nestjs/jwt';
import { Module } from '@nestjs/common';
import { PrismaModule } from 'src/prisma/prisma.module';
import { MailModule } from 'src/mail/mail.module';
import { UserModule } from 'src/user/user.module';
import { ProjectAccessService } from 'src/projects/shared/project-access.service';
import { SettingsService } from './settings/settings.service';
import { SettingsController } from './settings/settings.controller';
import { PenaltyController } from './penalties/penalty.controller';
import { PenaltyService } from './penalties/penalty.service';
@Module({
  imports: [JwtModule, PrismaModule, MailModule, UserModule],
  controllers: [SettingsController, PenaltyController],
  providers: [SettingsService, PenaltyService, ProjectAccessService],
})
export class LatePaymentModule {}
