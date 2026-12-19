import { IsIn, IsOptional } from 'class-validator';

export class CreateDocumentVersionDto {
  @IsOptional()
  @IsIn(['ORIGINAL', 'CLIENT'])
  planChoice?: 'ORIGINAL' | 'CLIENT';
}
