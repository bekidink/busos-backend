import { baseEnvSchema, internalCallsEnvSchema, loadEnv } from '@busos/common';
import { z } from 'zod';

export const SERVICE_NAME = 'data-ops-service';

export const env = loadEnv(
  baseEnvSchema.merge(internalCallsEnvSchema).extend({
    // Required (not just the optional peer URLs internalCallsEnvSchema declares) - data-ops
    // has nothing useful to do without both of its import/export targets reachable.
    NETWORK_URL: z.string().min(1),
    PRICING_URL: z.string().min(1),
    // How many of a preview's invalid rows to echo inline in the preview response, so staff see
    // what's wrong without paginating through GET /imports/:id. The full list is always in the
    // stored ImportRowResult rows regardless of this cap.
    PREVIEW_INVALID_ROWS_SAMPLE: z.coerce.number().int().positive().default(20),
  }),
);
