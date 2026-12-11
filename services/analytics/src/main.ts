import 'reflect-metadata';

import { bootstrapService } from '@busos/common';

import { AppModule } from './app.module.js';
import { env } from './config.js';

await bootstrapService(AppModule, {
  port: env.PORT,
  title: 'BusOS Analytics Service',
  description:
    'Lightweight v1 operational-reporting layer: composes a few existing services’ internal endpoints into cross-domain dashboards on demand.',
});
