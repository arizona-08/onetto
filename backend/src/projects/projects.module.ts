import { Module } from '@nestjs/common';
import { PrismaModule } from 'src/prisma/prisma.module';
import { DocumentModule } from 'src/documents/document.module';
import { ProjectAccessService } from './shared/project-access.service';
import { ProjectListingController } from './project-listing/project-listing.controller';
import { ProjectListingService } from './project-listing/project-listing.service';
import { ProjectDetailsController } from './project-details/project-details.controller';
import { ProjectDetailsService } from './project-details/project-details.service';
import { MilestonesController } from './milestones/milestones.controller';
import { MilestonesService } from './milestones/milestones.service';
import { MilestoneExecutionController } from './milestone-execution/milestone-execution.controller';
import { MilestoneExecutionService } from './milestone-execution/milestone-execution.service';
import { UserModule } from 'src/user/user.module';

@Module({
  imports: [PrismaModule, DocumentModule, UserModule],
  controllers: [
    ProjectListingController,
    ProjectDetailsController,
    MilestonesController,
    MilestoneExecutionController,
  ],
  providers: [
    ProjectAccessService,
    ProjectListingService,
    ProjectDetailsService,
    MilestonesService,
    MilestoneExecutionService,
  ],
})
export class ProjectsModule {}
