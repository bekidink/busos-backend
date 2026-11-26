import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentTenantId, Roles } from '@busos/common';

import { SalesService } from './sales.service.js';
import { CreateAgentDto, CreateBrokerDto } from './sales.dto.js';

@ApiBearerAuth()
@ApiTags('sales')
@Controller()
export class SalesController {
  constructor(private readonly salesService: SalesService) {}

  @Roles('OWNER', 'ADMIN')
  @Post('brokers')
  createBroker(@CurrentTenantId() tenantId: string, @Body() dto: CreateBrokerDto) {
    return this.salesService.createBroker(tenantId, dto);
  }

  @Get('brokers')
  listBrokers(@CurrentTenantId() tenantId: string, @Query('active') active?: string) {
    return this.salesService.listBrokers(tenantId, { active: active === undefined ? undefined : active === 'true' });
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('brokers/:brokerId/deactivate')
  deactivateBroker(@CurrentTenantId() tenantId: string, @Param('brokerId') brokerId: string) {
    return this.salesService.setBrokerActive(tenantId, brokerId, false);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('brokers/:brokerId/reactivate')
  reactivateBroker(@CurrentTenantId() tenantId: string, @Param('brokerId') brokerId: string) {
    return this.salesService.setBrokerActive(tenantId, brokerId, true);
  }

  @Roles('OWNER', 'ADMIN')
  @Get('brokers/:brokerId/ledger')
  getBrokerLedger(
    @CurrentTenantId() tenantId: string,
    @Param('brokerId') brokerId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.salesService.getBrokerLedger(tenantId, brokerId, { from, to });
  }

  @Roles('OWNER', 'ADMIN')
  @Post('agents')
  createAgent(@CurrentTenantId() tenantId: string, @Body() dto: CreateAgentDto) {
    return this.salesService.createAgent(tenantId, dto);
  }

  @Get('agents')
  listAgents(@CurrentTenantId() tenantId: string, @Query('active') active?: string) {
    return this.salesService.listAgents(tenantId, { active: active === undefined ? undefined : active === 'true' });
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('agents/:agentId/deactivate')
  deactivateAgent(@CurrentTenantId() tenantId: string, @Param('agentId') agentId: string) {
    return this.salesService.setAgentActive(tenantId, agentId, false);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch('agents/:agentId/reactivate')
  reactivateAgent(@CurrentTenantId() tenantId: string, @Param('agentId') agentId: string) {
    return this.salesService.setAgentActive(tenantId, agentId, true);
  }

  @Roles('OWNER', 'ADMIN')
  @Get('agents/:agentId/ledger')
  getAgentLedger(
    @CurrentTenantId() tenantId: string,
    @Param('agentId') agentId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.salesService.getAgentLedger(tenantId, agentId, { from, to });
  }
}
