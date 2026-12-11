import { randomBytes } from 'node:crypto';

import { baseEnvSchema, loadEnv } from '@busos/common';
import { z } from 'zod';

export const SERVICE_NAME = 'file-storage-service';

// Generated once per process start so signed download URLs still work if the
// operator hasn't set FILE_SIGNED_URL_SECRET (local/dev only) - signatures
// won't validate across a restart or a second instance in that case.
const devGeneratedSignedUrlSecret = randomBytes(32).toString('hex');
if (!process.env.FILE_SIGNED_URL_SECRET) {
  // eslint-disable-next-line no-console
  console.warn(
    '[file-storage] FILE_SIGNED_URL_SECRET is not set - using a random secret generated for this process only. ' +
      'Set FILE_SIGNED_URL_SECRET in any environment where signed URLs must survive a restart or be verified by another instance.',
  );
}

export const env = loadEnv(
  baseEnvSchema.extend({
    STORAGE_ROOT: z.string().min(1).default('./data/files'),
    MAX_UPLOAD_BYTES: z.coerce.number().int().positive().default(10 * 1024 * 1024),
    /** HMAC secret for signed download URLs (GET /files/:id/signed-url). */
    FILE_SIGNED_URL_SECRET: z.string().min(16).default(devGeneratedSignedUrlSecret),
  }),
);
