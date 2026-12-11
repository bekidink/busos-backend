import { Inject, Logger } from '@nestjs/common';
import {
  type OnGatewayConnection,
  type OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { ACCESS_TOKEN_VERIFIER, type AccessTokenVerifier } from '@busos/common';
import type { Server, Socket } from 'socket.io';

/** Every connected client joins its tenant-wide room; if the token carries a userId it also joins a user-specific room. */
export const tenantRoom = (tenantId: string) => `tenant:${tenantId}`;
export const userRoom = (tenantId: string, userId: string) => `tenant:${tenantId}:user:${userId}`;

/**
 * Real-time push for management events (TRIP_DELAYED, BOOKING_CONFIRMED, etc). Clients authenticate
 * with the same Identity-issued access token used everywhere else in this codebase - passed either as
 * `auth: { token }` on the socket.io handshake (preferred) or as an `Authorization: Bearer <token>`
 * header. Socket.io attaches to the same HTTP server/port the Nest app already listens on (see
 * main.ts's `useWebSocketAdapter`). The `path` below is deliberately placed under the service's
 * already-routed `/api/v1/notifications` prefix (not socket.io's `/socket.io/` default) so the
 * gateway's existing path-prefix routing (packages/contracts/src/modules.ts) forwards the
 * handshake correctly whether a client connects via the gateway or directly to this service.
 */
@WebSocketGateway({ cors: { origin: true, credentials: true }, path: '/api/v1/notifications/socket.io/' })
export class NotificationsGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger('NotificationsGateway');

  @WebSocketServer()
  server!: Server;

  constructor(@Inject(ACCESS_TOKEN_VERIFIER) private readonly verifier: AccessTokenVerifier) {}

  async handleConnection(client: Socket) {
    try {
      const token = this.extractToken(client);
      const user = await this.verifier.verify(token);
      if (!user.tenantId) {
        throw new Error('Token has no tenant membership');
      }
      client.data.tenantId = user.tenantId;
      client.data.userId = user.userId;
      await client.join(tenantRoom(user.tenantId));
      await client.join(userRoom(user.tenantId, user.userId));
      this.logger.log(`connected: socket=${client.id} tenant=${user.tenantId} user=${user.userId}`);
    } catch (err) {
      this.logger.warn(`rejected connection ${client.id}: ${(err as Error).message}`);
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`disconnected: socket=${client.id}`);
  }

  /** Emits to a room and reports whether anyone was actually connected to receive it. */
  async emitToRoom(room: string, eventName: string, data: unknown): Promise<boolean> {
    const sockets = await this.server.in(room).fetchSockets();
    if (sockets.length === 0) return false;
    this.server.to(room).emit(eventName, data);
    return true;
  }

  private extractToken(client: Socket): string {
    const authToken = client.handshake.auth?.['token'];
    if (typeof authToken === 'string' && authToken) return authToken;

    const header = client.handshake.headers.authorization;
    if (typeof header === 'string') {
      const [scheme, token] = header.split(' ');
      if (scheme === 'Bearer' && token) return token;
    }

    const queryToken = client.handshake.query?.['token'];
    if (typeof queryToken === 'string' && queryToken) return queryToken;

    throw new Error('Missing access token');
  }
}
