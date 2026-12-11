import { Controller, Delete, Get, Param } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '@busos/common';

import { SessionsService } from './sessions.service.js';

@ApiBearerAuth()
@ApiTags('sessions')
@Controller('sessions')
export class SessionsController {
  constructor(private readonly sessionsService: SessionsService) {}

  /** The caller's own device/session list. */
  @Get('me')
  listMine(@CurrentUser() user: AuthUser) {
    return this.sessionsService.listForUser(user.userId);
  }

  /** Revoke a session: the caller must own it, or be a tenant-less platform admin. */
  @Delete(':sessionId')
  revoke(@CurrentUser() user: AuthUser, @Param('sessionId') sessionId: string) {
    return this.sessionsService.revoke(sessionId, user);
  }
}
