import 'reflect-metadata';

import { bootstrapService } from '@busos/common';

import { AppModule } from './app.module.js';
import { env } from './config.js';

await bootstrapService(AppModule, {
  port: env.PORT,
  title: 'BusOS Integration Service',
  description: 'Developer platform for external partners: partner API-key issuance/verification and outbound webhook delivery.',
});
