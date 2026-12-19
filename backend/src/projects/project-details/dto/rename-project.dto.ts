import { IsString, MaxLength } from 'class-validator';

export class RenameProjectDto {
  @IsString()
  @MaxLength(120)
  title: string;
}
