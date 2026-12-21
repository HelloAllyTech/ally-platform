import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  RoleplayLabBundle,
  RoleplayLabBundleStatus,
} from '../entity/roleplay-lab-bundle.entity';

/** A published roleplay, without its files: what the worker checks first. */
export interface PublishedRoleplay {
  roleplayId: string;
  code: string;
  package: string;
  version: number;
  sha256: string;
}

/**
 * The published roleplays written in the Build tab, for the voice worker
 * (ally-ai-learn app/core/roleplay_lab/bundles.py): the list, and one's files.
 * The worker fetches the files only when a version's hash is new to it.
 */
@Injectable()
export class RoleplayLabBundleService {
  constructor(
    @InjectRepository(RoleplayLabBundle)
    private readonly bundles: Repository<RoleplayLabBundle>,
  ) {}

  async published(): Promise<{ roleplays: PublishedRoleplay[] }> {
    const rows = await this.bundles.find({
      where: { status: RoleplayLabBundleStatus.PUBLISHED },
      select: {
        roleplayId: true,
        code: true,
        package: true,
        version: true,
        sha256: true,
      },
      order: { roleplayId: 'ASC' },
    });
    return {
      roleplays: rows.map(
        ({ roleplayId, code, package: pkg, version, sha256 }) => ({
          roleplayId,
          code,
          package: pkg,
          version,
          sha256,
        }),
      ),
    };
  }

  async publishedFiles(
    roleplayId: string,
  ): Promise<PublishedRoleplay & { files: RoleplayLabBundle['files'] }> {
    const row = await this.bundles.findOne({
      where: { roleplayId, status: RoleplayLabBundleStatus.PUBLISHED },
    });
    if (!row) throw new NotFoundException('No published roleplay by that id');
    return {
      roleplayId: row.roleplayId,
      code: row.code,
      package: row.package,
      version: row.version,
      sha256: row.sha256,
      files: row.files,
    };
  }
}
