import 'reflect-metadata';

import { bootstrapService } from '@busos/common';

import { AppModule } from './app.module.js';
import { env } from './config.js';

await bootstrapService(AppModule, {
  port: env.PORT,
  title: 'BusOS Compliance Service',
  description: "The platform's immutable audit trail, built from the shared domain event stream.",
});
