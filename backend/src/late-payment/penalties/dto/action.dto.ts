import {
  IsIn,
  IsString,
  Matches,
  IsOptional,
  IsInt,
  Min,
  Max,
  MaxLength,
  IsBoolean,
  IsDateString,
} from 'class-validator';
import type { LateAction } from '@prisma/client';
export class ActionDto {
  @IsIn([
    'CLAIM',
    'WAIVE',
    'SETTLE',
    'REVERSE',
    'PARTIAL',
    'CREDIT',
    'EXCLUDE',
    'EMAIL',
  ])
  action: LateAction;
  @Matches(/^[a-f0-9]{64}$/) revision: string;
  @IsBoolean() confirmed: boolean;
  @IsOptional() @IsInt() @Min(1) @Max(2147483647) cents?: number;
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  day?: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
  @IsOptional() @IsString() @MaxLength(80) method?: string;
  @IsOptional() @IsString() @MaxLength(80) reference?: string;
}
