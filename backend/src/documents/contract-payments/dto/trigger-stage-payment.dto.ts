import { IsBoolean } from 'class-validator';

export class TriggerStagePaymentDto {
  @IsBoolean()
  acknowledgeUnpaidPrevious: boolean;
}
