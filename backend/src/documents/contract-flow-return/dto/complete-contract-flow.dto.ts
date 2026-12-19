import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CompleteContractFlowDto {
  @IsString()
  @IsNotEmpty()
  billingRequestId: string;

  @IsString()
  @IsNotEmpty()
  billingRequestFlowId: string;

  @IsOptional()
  @IsString()
  negotiationToken?: string;
}
