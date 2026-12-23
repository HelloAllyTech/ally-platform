import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { S3Service } from 'src/aws/service/s3.service';
import { AppConfigService } from 'src/config/config.service';
import { Scenarios } from 'src/learn/entity/scenarios.entity';
import { LoggerService } from 'src/logger/logger.service';
import { RoleplayLabService } from 'src/roleplay-lab/service/roleplay-lab.service';

/** Where a released Lab roleplay's cover goes in the public media bucket. */
export const LAB_COVER_PREFIX = 'roleplay-lab/covers';

const EXTENSIONS: Record<string, string> = {
  'image/webp': 'webp',
  'image/png': 'png',
  'image/jpeg': 'jpg',
};

/**
 * A released Lab roleplay's row in Studio only lists it, so it had no cover: the
 * roleplay list, courses and the learner catalog showed "Image not available".
 * Its cover is the Lab's portrait, copied to the public media bucket each time it
 * is sent (a new version may bring a new portrait).
 */
@Injectable()
export class RoleplayLabCoverService {
  private readonly logger = LoggerService.getInstance(
    RoleplayLabCoverService.name,
  );

  constructor(
    private readonly lab: RoleplayLabService,
    private readonly s3: S3Service,
    private readonly config: AppConfigService,
    @InjectRepository(Scenarios)
    private readonly scenarios: Repository<Scenarios>,
  ) {}

  /**
   * Sets the scenario's cover to the roleplay's portrait. Never throws: a roleplay
   * with no portrait, or a worker or bucket that can't be reached, keeps its cover
   * as it was, and sending it still succeeds.
   */
  async sync(
    scenarioId: number,
    roleplayId: string,
    version: string | null,
  ): Promise<string | null> {
    const bucket = this.config.s3.learnMediaPublicBucket;
    if (!bucket) return null;
    try {
      const image = await this.lab.portrait(roleplayId);
      const extension = EXTENSIONS[image.contentType] ?? 'webp';
      const name = this.s3.sanitizeFileName(
        `${roleplayId}-${version ?? 'v'}`.toLowerCase(),
        80,
      );
      const key = `${LAB_COVER_PREFIX}/${Date.now()}-${name}.${extension}`;
      await this.s3.uploadStream({
        Bucket: bucket,
        Key: key,
        Body: image.bytes,
        ContentType: image.contentType,
      });
      const url = this.s3.publicObjectUrl(
        bucket,
        key,
        this.config.aws.region ?? undefined,
      );
      await this.scenarios.update(scenarioId, { coverImageUrl: url });
      return url;
    } catch (error) {
      this.logger.warn(
        `Roleplay Lab: no cover for ${roleplayId} (scenario ${scenarioId}): ${(error as Error).message}`,
      );
      return null;
    }
  }
}
