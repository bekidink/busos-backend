import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, Roles } from '@busos/common';

import { BrokerService } from './broker.service.js';
import { CreateBrokerDto } from './scheduling.dto.js';

@ApiBearerAuth()
@ApiTags('brokers')
@Controller('brokers')
export class BrokerController {
  constructor(private readonly brokerService: BrokerService) {}

  @Roles('OWNER', 'ADMIN')
  @Post()
  createBroker(@CurrentTenantId() tenantId: string, @Body() dto: CreateBrokerDto) {
    return this.brokerService.createBroker(tenantId, dto);
  }

  @Get()
  listBrokers(@CurrentTenantId() tenantId: string, @Query('active') active?: string) {
    return this.brokerService.listBrokers(tenantId, { active: active === undefined ? undefined : active === 'true' });
  }

  @Roles('OWNER', 'ADMIN')
  @Patch(':brokerId/deactivate')
  deactivateBroker(@CurrentTenantId() tenantId: string, @Param('brokerId') brokerId: string) {
    return this.brokerService.deactivateBroker(tenantId, brokerId);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch(':brokerId/reactivate')
  reactivateBroker(@CurrentTenantId() tenantId: string, @Param('brokerId') brokerId: string) {
    return this.brokerService.reactivateBroker(tenantId, brokerId);
  }

  @Roles('OWNER', 'ADMIN')
  @Get(':brokerId/ledger')
  getLedger(
    @CurrentTenantId() tenantId: string,
    @Param('brokerId') brokerId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.brokerService.getBrokerLedger(tenantId, brokerId, { from, to });
  }
}
