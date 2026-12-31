import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { S3Service } from 'src/aws/service/s3.service';
import { storypotConfig } from '../storypot.config';

/**
 * Where Storypot keeps an organisation's files. A bucket when one is configured, else this
 * machine's disk (local development). Keys always start with the organisation's ID, and
 * reading checks that prefix, so one organisation's key can never open another's file.
 */
@Injectable()
export class StorypotStorageService {
  constructor(private readonly s3: S3Service) {}

  usesLocalDisk(): boolean {
    return !storypotConfig.bucket();
  }

  newKey(tenantId: string, folder: string, extension: string): string {
    return `storypot/${tenantId}/${folder}/${randomUUID()}.${extension}`;
  }

  private assertOwned(tenantId: string, key: string): void {
    if (!key.startsWith(`storypot/${tenantId}/`) || key.includes('..')) {
      throw new Error('File does not belong to this organisation');
    }
  }

  private localPath(key: string): string {
    return path.join(storypotConfig.localDir(), key);
  }

  async put(
    tenantId: string,
    key: string,
    body: Buffer,
    contentType: string,
  ): Promise<void> {
    this.assertOwned(tenantId, key);
    const bucket = storypotConfig.bucket();
    if (bucket) {
      await this.s3.uploadStream({
        Bucket: bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      });
      return;
    }
    const file = this.localPath(key);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, body);
  }

  async get(tenantId: string, key: string): Promise<Buffer> {
    this.assertOwned(tenantId, key);
    const bucket = storypotConfig.bucket();
    if (bucket) return this.s3.getObjectBuffer({ bucket, key });
    return fs.readFile(this.localPath(key));
  }

  async remove(tenantId: string, key: string): Promise<void> {
    this.assertOwned(tenantId, key);
    const bucket = storypotConfig.bucket();
    if (bucket) {
      await this.s3.deleteObject({ bucket, key });
      return;
    }
    await fs.rm(this.localPath(key), { force: true });
  }
}
