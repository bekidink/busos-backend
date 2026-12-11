import 'reflect-metadata';

import { bootstrapService } from '@busos/common';

import { AppModule } from './app.module.js';
import { env } from './config.js';

await bootstrapService(AppModule, {
  port: env.PORT,
  title: 'BusOS Procurement Service',
  description: 'Supplier registry and purchase-order lifecycle from requisition through goods receipt.',
});
