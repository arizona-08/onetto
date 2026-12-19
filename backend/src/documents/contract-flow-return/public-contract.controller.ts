import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ContractPaymentService } from '../contract-payments/contract-payment.service';
import { ContractFlowReturnService } from './contract-flow-return.service';
import { CompleteContractFlowDto } from './dto/complete-contract-flow.dto';

@Controller('api/public/contracts')
export class PublicContractController {
  constructor(
    private readonly contracts: ContractPaymentService,
    private readonly flowReturn: ContractFlowReturnService,
  ) {}

  @Post('flow-return')
  completeFlow(@Body() body: CompleteContractFlowDto) {
    return this.flowReturn.complete(body);
  }

  @Get(':token/mandate')
  getMandateLink(@Param('token') token: string) {
    return this.contracts.getMandateAuthorisation(token);
  }
}
