import { Controller, Get, Param, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Internal } from '@busos/common';
import type { Response } from 'express';

import { FileStorageService } from './file-storage.service.js';

@ApiExcludeController()
@Controller('internal')
export class InternalController {
  constructor(private readonly fileStorageService: FileStorageService) {}

  @Internal('kyc', 'support', 'fleet', 'network')
  @Get('files/:fileId')
  getMetadata(@Param('fileId') fileId: string) {
    return this.fileStorageService.getMetadataUnscoped(fileId);
  }

  @Internal('kyc', 'support', 'fleet', 'network')
  @Get('files/:fileId/download')
  async download(@Param('fileId') fileId: string, @Res() res: Response) {
    const file = await this.fileStorageService.getMetadataUnscoped(fileId);
    this.fileStorageService.assertDownloadable(file);
    await this.fileStorageService.logAccess(file.id, null, 'DOWNLOAD');
    res.setHeader('content-type', file.mimeType);
    this.fileStorageService.streamFor(file).pipe(res);
  }
}
