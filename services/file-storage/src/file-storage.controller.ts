import { Body, Controller, Get, HttpStatus, Inject, Param, Patch, Post, Query, Req, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import {
  ACCESS_TOKEN_VERIFIER,
  type AccessTokenVerifier,
  AppError,
  type AuthUser,
  CurrentTenantId,
  CurrentUser,
  forbidden,
  Public,
  Roles,
} from '@busos/common';
import type { Request, Response } from 'express';

import { SetLegalHoldDto, SetRetentionDto } from './file-storage.dto.js';
import { FileStorageService } from './file-storage.service.js';

@ApiBearerAuth()
@ApiTags('file-storage')
@Controller('files')
export class FileStorageController {
  constructor(
    private readonly fileStorageService: FileStorageService,
    @Inject(ACCESS_TOKEN_VERIFIER) private readonly accessTokenVerifier: AccessTokenVerifier,
  ) {}

  @Get()
  list(@CurrentTenantId() tenantId: string, @Query('category') category?: string) {
    return this.fileStorageService.list(tenantId, category);
  }

  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file'))
  @Post()
  upload(
    @CurrentTenantId() tenantId: string,
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File,
    @Query('category') category = 'GENERAL',
  ) {
    return this.fileStorageService.upload(tenantId, file, category, user.userId);
  }

  // Registered before ':fileId' so it isn't swallowed as a fileId value.
  @Roles('OWNER', 'ADMIN')
  @Get('expired')
  listExpired(@CurrentTenantId() tenantId: string) {
    return this.fileStorageService.listExpired(tenantId);
  }

  @Get(':fileId')
  async getMetadata(@CurrentTenantId() tenantId: string, @CurrentUser() user: AuthUser, @Param('fileId') fileId: string) {
    const file = await this.fileStorageService.getMetadata(tenantId, fileId);
    await this.fileStorageService.logAccess(file.id, user.userId, 'VIEW');
    return file;
  }

  /**
   * Public (bypasses the global AuthGuard) so it can accept either a normal
   * bearer token (unchanged behavior, replicated manually below) OR a
   * short-lived signed token from GET /:fileId/signed-url, with no bearer
   * token attached - e.g. for a plain <a href> or an external system.
   */
  @Public()
  @Get(':fileId/download')
  async download(
    @Req() req: Request,
    @Param('fileId') fileId: string,
    @Query('token') token: string | undefined,
    @Query('expires') expires: string | undefined,
    @Res() res: Response,
  ) {
    const { file, accessedByUserId } = await this.resolveDownloadAccess(req, fileId, token, expires);
    this.fileStorageService.assertDownloadable(file);
    await this.fileStorageService.logAccess(file.id, accessedByUserId, 'DOWNLOAD');
    res.setHeader('content-type', file.mimeType);
    res.setHeader('content-disposition', `attachment; filename="${file.originalName}"`);
    this.fileStorageService.streamFor(file).pipe(res);
  }

  /** Same access rules as the direct download above; returns a link usable without a bearer token. */
  @Get(':fileId/signed-url')
  async getSignedUrl(@CurrentTenantId() tenantId: string, @Param('fileId') fileId: string) {
    const file = await this.fileStorageService.getMetadata(tenantId, fileId);
    const { token, expires } = this.fileStorageService.createSignedDownloadToken(file.id, file.tenantId);
    return { url: `/api/v1/files/${file.id}/download?token=${token}&expires=${expires}` };
  }

  @Roles('OWNER', 'ADMIN')
  @Get(':fileId/access-logs')
  listAccessLogs(@CurrentTenantId() tenantId: string, @Param('fileId') fileId: string) {
    return this.fileStorageService.listAccessLogs(tenantId, fileId);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch(':fileId/legal-hold')
  setLegalHold(@CurrentTenantId() tenantId: string, @Param('fileId') fileId: string, @Body() dto: SetLegalHoldDto) {
    return this.fileStorageService.setLegalHold(tenantId, fileId, dto.legalHold);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch(':fileId/retention')
  setRetention(@CurrentTenantId() tenantId: string, @Param('fileId') fileId: string, @Body() dto: SetRetentionDto) {
    return this.fileStorageService.setRetention(tenantId, fileId, dto.retentionExpiresAt);
  }

  /**
   * Replicates the global AuthGuard's bearer-token flow (this route is
   * @Public() so that guard never runs) when no signed token is supplied, so
   * the plain JWT-authenticated download path is unchanged for callers that
   * don't use signed URLs.
   */
  private async resolveDownloadAccess(req: Request, fileId: string, token?: string, expires?: string) {
    if (token && expires) {
      const file = await this.fileStorageService.getMetadataUnscoped(fileId);
      const expiresNum = Number(expires);
      if (!this.fileStorageService.verifySignedDownloadToken(file.id, file.tenantId, token, expiresNum)) {
        throw forbidden('Invalid or expired download link.');
      }
      return { file, accessedByUserId: null as string | null };
    }

    const [scheme, bearerToken] = (req.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !bearerToken) {
      throw new AppError(HttpStatus.UNAUTHORIZED, 'unauthorized', 'Missing bearer token');
    }

    let user: AuthUser;
    try {
      user = await this.accessTokenVerifier.verify(bearerToken);
    } catch {
      throw new AppError(HttpStatus.UNAUTHORIZED, 'unauthorized', 'Invalid or expired access token');
    }
    if (user.isGuest) {
      throw new AppError(HttpStatus.FORBIDDEN, 'forbidden', 'This action requires a staff account');
    }
    if (!user.tenantId) {
      throw forbidden('This action requires an active tenant membership.');
    }

    const file = await this.fileStorageService.getMetadata(user.tenantId, fileId);
    return { file, accessedByUserId: user.userId as string | null };
  }
}
