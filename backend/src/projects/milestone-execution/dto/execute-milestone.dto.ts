import { IsBoolean } from 'class-validator';

export class ExecuteMilestoneDto {
  @IsBoolean()
  acknowledgeUnpaidPrevious = false;
}
