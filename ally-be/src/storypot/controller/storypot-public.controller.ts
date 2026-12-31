import {
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Response } from 'express';
import { StorypotShareService } from '../service/storypot-share.service';

/**
 * The one Storypot route with no sign-in: a finished video behind a signed address that
 * lasts an hour. Some platforms fetch the video themselves instead of taking an upload, and
 * this is what they are given. It is made only while a real post is going out. A wrong or
 * expired signature gets the same "not found" as a video that does not exist.
 */
@ApiExcludeController()
@Controller('v1/storypot-public')
export class StorypotPublicController {
  constructor(private readonly sharing: StorypotShareService) {}

  @Get('videos/:jobId')
  async video(
    @Param('jobId', ParseUUIDPipe) jobId: string,
    @Query('e') expires: string,
    @Query('s') signature: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.sharing.publicVideo(jobId, expires, signature);
    if (!file) throw new NotFoundException();
    res.set({
      'Content-Type': 'video/mp4',
      'Content-Length': String(file.length),
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex',
    });
    return new StreamableFile(file);
  }
}
