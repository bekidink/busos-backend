import { Inject, Injectable } from '@nestjs/common';
import { badRequest, INTERNAL_CLIENT } from '@busos/common';
import type { InternalClient } from '@busos/common';

import { env } from './config.js';

/** Calls file-storage only to confirm a fileId is real before attaching it as a stop's image. */
@Injectable()
export class PeersService {
  constructor(@Inject(INTERNAL_CLIENT) private readonly client: InternalClient) {}

  async confirmFileExists(fileId: string): Promise<void> {
    try {
      await this.client.get(`${env.FILE_STORAGE_URL}/api/v1/internal/files/${fileId}`);
    } catch {
      throw badRequest('file_unavailable', 'Could not find that file in the file storage service.');
    }
  }
}
