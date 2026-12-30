import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { DICTATION_MAX_BYTES } from 'src/speech-to-text/clip-limits';
import { RoadmapDictationDto } from './roadmap-dictation.dto';
import { RoadmapDictationService } from './roadmap-dictation.service';

const VIEW = { permissions: [PERMISSIONS.VIEW_PRODUCT_ROADMAP] };

/** `POST roadmap/dictation`: the mic in the Product Hub's text boxes. The role check is in the service. */
@ApiTags('Roadmap v2')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller({ path: 'roadmap', version: '1' })
export class RoadmapDictationController {
  constructor(private readonly dictation: RoadmapDictationService) {}

  /** D9. Memory storage: the clip is a buffer for this request only, never stored. */
  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP, VIEW)
  @Post('dictation')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('audio', { limits: { fileSize: DICTATION_MAX_BYTES } }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary:
      'Dictation: one clip (max 2 minutes) to editable text. Audio is never stored.',
  })
  async dictate(
    @CurrentUser() user: TokenUser,
    @UploadedFile() audio: Express.Multer.File,
    @Body() dto: RoadmapDictationDto,
  ) {
    return this.dictation.dictate(user.id, {
      audio,
      durationMs: dto.durationMs,
      code: dto.code,
    });
  }
}
