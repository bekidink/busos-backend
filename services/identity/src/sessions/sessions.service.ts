import { Inject, Injectable } from '@nestjs/common';
import { forbidden, notFound, REDIS, revokedSessionKey, type AuthUser } from '@busos/common';
import type { Redis } from 'ioredis';

import { PrismaService } from '../prisma.service.js';

const SESSION_SELECT = {
  id: true,
  tenantId: true,
  userAgent: true,
  ipAddress: true,
  createdAt: true,
  lastSeenAt: true,
  expiresAt: true,
  revokedAt: true,
} as const;

/** Presents `userAgent` as `deviceInfo` for session-management UIs - same column, friendlier name. */
function toDeviceView<T extends { userAgent: string | null }>({ userAgent, ...rest }: T) {
  return { ...rest, deviceInfo: userAgent };
}

@Injectable()
export class SessionsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async listForUser(userId: string) {
    const sessions = await this.prisma.session.findMany({
      where: { userId },
      select: SESSION_SELECT,
      orderBy: { createdAt: 'desc' },
    });
    return sessions.map(toDeviceView);
  }

  /**
   * Revokes a session: the caller must own it, or be a tenant-less platform admin revoking
   * someone else's. Mirrors `AuthService.logout` (sets `revokedAt` + the Redis key the global
   * AuthGuard checks on every request), so an already-issued access token for this session is
   * rejected immediately rather than lingering until it naturally expires.
   */
  async revoke(sessionId: string, requester: AuthUser) {
    const session = await this.prisma.session.findUnique({ where: { id: sessionId } });
    if (!session) throw notFound('Session');

    const isOwner = session.userId === requester.userId;
    const isPlatformAdmin = requester.isSuperAdmin && !requester.tenantId;
    if (!isOwner && !isPlatformAdmin) {
      throw forbidden('You can only revoke your own sessions.');
    }

    if (!session.revokedAt) {
      await this.prisma.session.update({ where: { id: sessionId }, data: { revokedAt: new Date() } });
      const remainingMs = Math.max(session.expiresAt.getTime() - Date.now(), 0);
      await this.redis.set(revokedSessionKey(sessionId), '1', 'PX', Math.max(remainingMs, 1000));
    }

    return { ok: true };
  }
}
