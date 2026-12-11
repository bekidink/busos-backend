import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles, type AuthUser } from '@busos/common';

import { ActivityRuleService } from './activity-rule.service.js';
import { CreateActivityRuleDto, UpdateActivityRuleDto } from './activity-rule.dto.js';

@ApiBearerAuth()
@ApiTags('activity-rules')
@Controller('activity-rules')
export class ActivityRuleController {
  constructor(private readonly rules: ActivityRuleService) {}

  @Roles('OWNER', 'ADMIN')
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateActivityRuleDto) {
    return this.rules.create(this.rules.scopeFor(user), dto);
  }

  @Roles('OWNER', 'ADMIN')
  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.rules.list(this.rules.scopeFor(user));
  }

  @Roles('OWNER', 'ADMIN')
  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateActivityRuleDto) {
    return this.rules.update(this.rules.scopeFor(user), id, dto);
  }
}
