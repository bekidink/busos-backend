import 'reflect-metadata';

import { bootstrapService } from '@busos/common';

import { AppModule } from './app.module.js';
import { env } from './config.js';

await bootstrapService(AppModule, {
  port: env.PORT,
  title: 'BusOS Risk Service',
  description: 'Internal reporting on booking/payment activity patterns for human review - never blocks or alters any other request.',
});
