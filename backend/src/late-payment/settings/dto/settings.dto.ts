import { IsInt, Min, Max, ValidateIf } from 'class-validator';
export class SettingsDto {
  @ValidateIf((_, v) => v !== null) @IsInt() @Min(1) @Max(2147483647) bps:
    | number
    | null;
}
