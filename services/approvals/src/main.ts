import 'reflect-metadata';

import { bootstrapService } from '@busos/common';

import { AppModule } from './app.module.js';
import { env } from './config.js';

await bootstrapService(AppModule, {
  port: env.PORT,
  title: 'BusOS Approvals Service',
  description: "A small, reusable 'four-eyes' approval-request workflow for sensitive, high-value actions across the platform.",
});
