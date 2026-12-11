import 'reflect-metadata';

import { bootstrapService } from '@busos/common';

import { AppModule } from './app.module.js';
import { env } from './config.js';

await bootstrapService(AppModule, {
  port: env.PORT,
  title: 'BusOS Data-Ops Service',
  description: 'Bulk CSV import/export of route/stop and fare reference data for operators migrating onto BusOS.',
});
