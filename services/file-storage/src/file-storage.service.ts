import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { join, resolve } from 'node:path';

import { Injectable } from '@nestjs/common';
import { badRequest, conflict, forbidden, notFound } from '@busos/common';

import { env } from './config.js';
import { PrismaService } from './prisma.service.js';

/**
 * Standard EICAR antivirus test string. Any real AV engine (and this stub)
 * flags a file containing it as "infected" without it being actual malware -
 * it's the industry-standard way to test a scanning pipeline end to end.
 */
const EICAR_TEST_STRING =
  'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';

/** Signed download URLs are short-lived: 5 minutes from issuance. */
const SIGNED_URL_TTL_MS = 5 * 60 * 1000;

@Injectable()
export class FileStorageService {
  constructor(private readonly prisma: PrismaService) {}

  async upload(
    tenantId: string,
    file: { originalname: string; mimetype: string; size: number; buffer: Buffer },
    category: string,
    uploadedByUserId?: string,
  ) {
    if (file.size > env.MAX_UPLOAD_BYTES) {
      throw badRequest('file_too_large', `File exceeds the ${env.MAX_UPLOAD_BYTES} byte limit.`);
    }
    const id = randomUUID();
    const tenantDir = resolve(env.STORAGE_ROOT, tenantId);
    await mkdir(tenantDir, { recursive: true });
    const storagePath = join(tenantDir, `${id}-${file.originalname.replace(/[^\w.-]/g, '_')}`);
    await writeFile(storagePath, file.buffer);

    const created = await this.prisma.fileObject.create({
      data: {
        id,
        tenantId,
        category,
        originalName: file.originalname,
        mimeType: file.mimetype,
        sizeBytes: file.size,
        storagePath,
        uploadedByUserId,
        scanStatus: 'PENDING',
      },
    });

    // Malware scan "stub": a real deployment would hand the buffer to an AV
    // engine (ClamAV, a cloud scanning API, etc.) out-of-band and come back
    // to update the record asynchronously. This just checks for the EICAR
    // test string synchronously so the scan pipeline (PENDING -> CLEAN /
    // INFECTED, download blocked while INFECTED) is exercised end to end.
    const scanStatus = this.scanBuffer(file.buffer);
    return this.prisma.fileObject.update({
      where: { id: created.id },
      data: { scanStatus, scanCompletedAt: new Date() },
    });
  }

  /** Stub malware scan - see the comment on `upload()`. Not a real AV engine. */
  private scanBuffer(buffer: Buffer): 'CLEAN' | 'INFECTED' {
    return buffer.includes(EICAR_TEST_STRING) ? 'INFECTED' : 'CLEAN';
  }

  async getMetadata(tenantId: string, fileId: string) {
    const file = await this.prisma.fileObject.findFirst({ where: { id: fileId, tenantId } });
    if (!file) throw notFound('File');
    return file;
  }

  /** No tenant scoping - only used by internal callers who already resolved the file via its own (tenant-scoped) record. */
  async getMetadataUnscoped(fileId: string) {
    const file = await this.prisma.fileObject.findUnique({ where: { id: fileId } });
    if (!file) throw notFound('File');
    return file;
  }

  /** Blocks serving the bytes of a file the (stub) malware scan flagged as infected. */
  assertDownloadable(file: { scanStatus: string }) {
    if (file.scanStatus === 'INFECTED') {
      throw forbidden('This file failed malware scanning and cannot be downloaded.');
    }
  }

  streamFor(file: { storagePath: string }) {
    return createReadStream(file.storagePath);
  }

  list(tenantId: string, category?: string) {
    return this.prisma.fileObject.findMany({ where: { tenantId, category }, orderBy: { createdAt: 'desc' }, take: 200 });
  }

  /** Records one row every time a file is viewed or downloaded, for evidence-vault audit purposes. */
  logAccess(fileId: string, accessedByUserId: string | null, action: 'VIEW' | 'DOWNLOAD') {
    return this.prisma.fileAccessLog.create({ data: { fileId, accessedByUserId, action } });
  }

  async listAccessLogs(tenantId: string, fileId: string) {
    await this.getMetadata(tenantId, fileId); // tenant-scoped existence check
    return this.prisma.fileAccessLog.findMany({
      where: { fileId },
      orderBy: { accessedAt: 'desc' },
      take: 500,
    });
  }

  // ---- Signed download URLs ----------------------------------------------
  // The token signs `fileId:tenantId:expiresAtMs` with a server secret, so a
  // link can be handed to a browser <a href> or an external system without
  // it needing to attach a bearer token. The download route itself verifies
  // the signature, the expiry, and that the token names the file actually
  // being requested (see FileStorageController.resolveDownloadAccess).

  createSignedDownloadToken(fileId: string, tenantId: string) {
    const expires = Date.now() + SIGNED_URL_TTL_MS;
    return { token: this.signToken(fileId, tenantId, expires), expires };
  }

  verifySignedDownloadToken(fileId: string, tenantId: string, token: string, expires: number): boolean {
    if (!Number.isFinite(expires) || expires < Date.now()) return false;
    const expected = Buffer.from(this.signToken(fileId, tenantId, expires), 'hex');
    let given: Buffer;
    try {
      given = Buffer.from(token, 'hex');
    } catch {
      return false;
    }
    return expected.length === given.length && timingSafeEqual(expected, given);
  }

  private signToken(fileId: string, tenantId: string, expires: number): string {
    return createHmac('sha256', env.FILE_SIGNED_URL_SECRET).update(`${fileId}:${tenantId}:${expires}`).digest('hex');
  }

  // ---- Legal hold / retention ---------------------------------------------

  async setLegalHold(tenantId: string, fileId: string, legalHold: boolean) {
    await this.getMetadata(tenantId, fileId);
    return this.prisma.fileObject.update({ where: { id: fileId }, data: { legalHold } });
  }

  async setRetention(tenantId: string, fileId: string, retentionExpiresAt: string | null | undefined) {
    const file = await this.getMetadata(tenantId, fileId);
    if (file.legalHold) {
      throw conflict('legal_hold_active', 'This file is under legal hold and its retention cannot be changed.');
    }
    return this.prisma.fileObject.update({
      where: { id: fileId },
      data: { retentionExpiresAt: retentionExpiresAt ? new Date(retentionExpiresAt) : null },
    });
  }

  /** Admin-visibility listing only - this never deletes anything, even when retention has lapsed. */
  listExpired(tenantId: string) {
    return this.prisma.fileObject.findMany({
      where: { tenantId, legalHold: false, retentionExpiresAt: { lt: new Date() } },
      orderBy: { retentionExpiresAt: 'asc' },
      take: 500,
    });
  }
}
