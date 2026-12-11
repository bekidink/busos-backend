import 'reflect-metadata';

import { bootstrapService } from '@busos/common';
import { IoAdapter } from '@nestjs/platform-socket.io';

import { AppModule } from './app.module.js';
import { env } from './config.js';

await bootstrapService(AppModule, {
  port: env.PORT,
  title: 'BusOS Notification Service',
  description: 'Consumes domain events, sends passenger/staff notifications, and pushes real-time management events over websockets.',
  // Socket.io attaches to this same HTTP server/port; see notifications.gateway.ts.
  configureApp: (app) => {
    app.useWebSocketAdapter(new IoAdapter(app));
  },
});
