import { ImageAssetService } from 'src/image-studio/service/image-asset.service';
import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { AppConfigService } from 'src/config/config.service';
import { S3Service } from 'src/aws/service/s3.service';
import { SuccessResponse } from 'src/common/type/common.type';
import {
  TRACK_MEDIA_ALLOWED_CONTENT_TYPES,
  TRACK_MEDIA_DURATION_LIMITS,
  TRACK_MEDIA_SIZE_LIMITS,
} from '../constants/track.constant';
import {
  DeleteTrackMediaDto,
  TrackMediaUploadRequestDto,
  TrackMediaUploadResponseDto,
} from '../dto/track-media-upload.dto';

const MB = 1024 * 1024;
const GB = 1024 * MB;

/** "1 GB" rather than "1024 MB" once a limit reaches a whole gigabyte. */
const formatSizeLimit = (bytes: number): string =>
  bytes >= GB && bytes % GB === 0
    ? `${bytes / GB} GB`
    : `${Math.round(bytes / MB)} MB`;

@Injectable()
export class TrackMediaService {
  constructor(
    private readonly configService: AppConfigService,
    private readonly s3Service: S3Service,
    @Optional() private readonly imageAssetService?: ImageAssetService,
  ) {}

  async getPresignedUploadUrl(
    dto: TrackMediaUploadRequestDto,
  ): Promise<TrackMediaUploadResponseDto> {
    const bucket = this.configService.s3.learnMediaPublicBucket;
    if (!bucket) {
      throw new Error(
        'S3 bucket name for learnMediaPublicBucket is not defined',
      );
    }

    const allowedTypes = TRACK_MEDIA_ALLOWED_CONTENT_TYPES[dto.kind];
    if (!allowedTypes.includes(dto.contentType)) {
      throw new BadRequestException('Invalid file type');
    }

    const sizeLimit = TRACK_MEDIA_SIZE_LIMITS[dto.kind];
    if (dto.fileSize > sizeLimit) {
      throw new BadRequestException(
        `File size must be less than ${formatSizeLimit(sizeLimit)}`,
      );
    }
    const durationLimit = TRACK_MEDIA_DURATION_LIMITS[dto.kind];
    if (
      durationLimit !== undefined &&
      dto.duration !== undefined &&
      dto.duration > durationLimit
    ) {
      throw new BadRequestException(
        `Video duration must be less than ${durationLimit / 60} minutes`,
      );
    }

    const sanitizedFileName = this.s3Service.sanitizeFileName(dto.fileName);
    const storageKey = `track-media/${dto.kind}/${Date.now()}-${sanitizedFileName}`;
    const presignedUrl = await this.s3Service.generatePresignedUrl({
      bucket,
      key: storageKey,
      operation: 'put',
      expiresIn: 600,
      contentType: dto.contentType,
    });

    const region = this.configService.aws.region;
    const publicUrl = `https://${bucket}.s3.${region}.amazonaws.com/${storageKey}`;
    return { presignedUrl, publicUrl };
  }

  async deleteMedia(dto: DeleteTrackMediaDto): Promise<SuccessResponse> {
    const bucket = this.configService.s3.learnMediaPublicBucket;
    if (!bucket) {
      throw new Error(
        'S3 bucket name for learnMediaPublicBucket is not defined',
      );
    }
    const urlPattern = /^https:\/\/[^.]+\.s3\.[^.]+\.amazonaws\.com\/(.+)$/;
    const match = dto.url.match(urlPattern);
    const storageKey = match ? match[1] : null;
    if (!storageKey || !storageKey.startsWith('track-media/')) {
      throw new BadRequestException('Invalid track media URL');
    }
    // Course Copilot images and copied components can share one file; keep
    // a file another record still shows (see ImageAssetService.isShared).
    if (await this.imageAssetService?.isShared(dto.url)) {
      return { success: true };
    }
    await this.s3Service.deleteObject({ bucket, key: storageKey });
    return { success: true };
  }
}
