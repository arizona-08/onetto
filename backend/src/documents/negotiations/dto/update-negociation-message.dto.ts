import { Type } from 'class-transformer';
import { IsArray, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import { DepositStageDto } from '../../document-management/dto/create-document.dto';

export class UpdateNegociationMessageDto {
  @IsString()
  @MaxLength(5000)
  message: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DepositStageDto)
  proposedDeposits?: DepositStageDto[];

  @IsOptional()
  @IsString()
  @MaxLength(500)
  proposedBalanceCondition?: string;
}
