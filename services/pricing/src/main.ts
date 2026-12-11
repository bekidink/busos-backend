import 'reflect-metadata';

import { bootstrapService } from '@busos/common';

import { AppModule } from './app.module.js';
import { env } from './config.js';

await bootstrapService(AppModule, {
  port: env.PORT,
  title: 'BusOS Pricing Service',
  description: 'Fare rules and promo codes; quotes a fare for Booking, falling back to the trip price when no rule exists.',
});
