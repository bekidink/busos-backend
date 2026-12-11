import 'reflect-metadata';

import { bootstrapService } from '@busos/common';

import { AppModule } from './app.module.js';
import { env } from './config.js';

await bootstrapService(AppModule, {
  port: env.PORT,
  title: 'BusOS Parcel Service',
  description: "Small-package shipments riding on a trip's own capacity.",
});
