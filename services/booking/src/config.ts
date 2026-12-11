import { baseEnvSchema, internalCallsEnvSchema, loadEnv } from '@busos/common';
import { z } from 'zod';

export const SERVICE_NAME = 'booking-service';

export const env = loadEnv(
  baseEnvSchema.merge(internalCallsEnvSchema).extend({
    SCHEDULING_URL: z.string().min(1),
    INVENTORY_URL: z.string().min(1),
    PAYMENT_URL: z.string().min(1),
    PRICING_URL: z.string().min(1),
    APPROVALS_URL: z.string().min(1),
    BILLING_URL: z.string().min(1),
  }),
);
