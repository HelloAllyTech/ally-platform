import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Response } from 'express';
import { StorypotWorkerGuard } from '../guard/storypot-worker.guard';
import { StorypotRenderService } from '../service/storypot-render.service';

interface WorkerRequest {
  storypotWorkerId: string;
}

/**
 * The Storypot worker's only door into Ally. The worker holds no database or storage
 * credentials: it asks here for a job, fetches only the files that job names, says it is
 * still alive, and hands back the finished video. Every route needs the worker's secret.
 */
@ApiExcludeController()
@Controller('v1/storypot-worker')
@UseGuards(StorypotWorkerGuard)
export class StorypotWorkerController {
  constructor(private readonly render: StorypotRenderService) {}

  /** The next job, or `{ job: null }` when there is nothing to do. */
  @Post('claim')
  @HttpCode(200)
  async claim(@Req() req: WorkerRequest) {
    return { job: await this.render.claim(req.storypotWorkerId) };
  }

  @Post('jobs/:id/heartbeat')
  @HttpCode(200)
  heartbeat(
    @Req() req: WorkerRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { progress?: number },
  ) {
    return this.render.heartbeat(
      id,
      req.storypotWorkerId,
      Number(body?.progress) || 0,
    );
  }

  @Get('jobs/:id/files/:kind/:fileId')
  async file(
    @Req() req: WorkerRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('kind') kind: string,
    @Param('fileId', ParseUUIDPipe) fileId: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (kind !== 'picture' && kind !== 'voice') throw new BadRequestException();
    const file = await this.render.jobFile(
      id,
      req.storypotWorkerId,
      kind,
      fileId,
    );
    res.setHeader('Content-Type', file.mime);
    return new StreamableFile(file.body);
  }

  @Post('jobs/:id/done')
  @HttpCode(200)
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 150 * 1024 * 1024 } }),
  )
  done(
    @Req() req: WorkerRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: { durationMs?: string },
  ) {
    if (!file?.buffer) throw new BadRequestException('No video was sent.');
    return this.render.finish(
      id,
      req.storypotWorkerId,
      file.buffer,
      Number(body?.durationMs) || 0,
    );
  }

  @Post('jobs/:id/failed')
  @HttpCode(200)
  failed(
    @Req() req: WorkerRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { reason?: string },
  ) {
    return this.render.fail(
      id,
      req.storypotWorkerId,
      String(body?.reason ?? ''),
    );
  }
}
