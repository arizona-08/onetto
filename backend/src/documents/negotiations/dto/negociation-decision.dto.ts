import { IsIn } from 'class-validator';

export class NegociationDecisionDto {
  @IsIn(['ACCEPTED', 'REJECTED'])
  status: 'ACCEPTED' | 'REJECTED';
}
