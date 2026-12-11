import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId } from '@busos/common';

import { LoyaltyAccountService } from './loyalty-account.service.js';
import { CreateLoyaltyAccountDto, EarnPointsDto, RedeemPointsDto } from './loyalty-account.dto.js';

@ApiBearerAuth()
@ApiTags('loyalty')
@Controller('loyalty/accounts')
export class LoyaltyAccountController {
  constructor(private readonly accountService: LoyaltyAccountService) {}

  @Post()
  findOrCreate(@CurrentTenantId() tenantId: string, @Body() dto: CreateLoyaltyAccountDto) {
    return this.accountService.findOrCreate(tenantId, dto);
  }

  @Get(':accountId')
  getAccount(@CurrentTenantId() tenantId: string, @Param('accountId') accountId: string) {
    return this.accountService.getAccount(tenantId, accountId);
  }

  @Get(':accountId/ledger')
  getLedger(@CurrentTenantId() tenantId: string, @Param('accountId') accountId: string) {
    return this.accountService.getLedger(tenantId, accountId);
  }

  @Post(':accountId/earn')
  earn(@CurrentTenantId() tenantId: string, @Param('accountId') accountId: string, @Body() dto: EarnPointsDto) {
    return this.accountService.earn(tenantId, accountId, dto);
  }

  @Post(':accountId/redeem')
  redeem(@CurrentTenantId() tenantId: string, @Param('accountId') accountId: string, @Body() dto: RedeemPointsDto) {
    return this.accountService.redeem(tenantId, accountId, dto);
  }

  @Post(':accountId/expire-due')
  expireDue(@CurrentTenantId() tenantId: string, @Param('accountId') accountId: string) {
    return this.accountService.expireDue(tenantId, accountId);
  }

  @Post(':accountId/reverse/:ledgerEntryId')
  reverse(
    @CurrentTenantId() tenantId: string,
    @Param('accountId') accountId: string,
    @Param('ledgerEntryId') ledgerEntryId: string,
  ) {
    return this.accountService.reverse(tenantId, accountId, ledgerEntryId);
  }
}
