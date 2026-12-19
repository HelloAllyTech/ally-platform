import {
  BadRequestException,
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Public } from 'src/auth/decorators/auth.metadata';
import { AppConfigService } from 'src/config/config.service';
import {
  MANUAL_SYNC_BRANCH_REF,
  MANUAL_SYNC_SIGNATURE_HEADER,
} from '../constants/manual-sync.constants';
import { ManualSyncQueueService } from '../service/manual-sync-queue.service';
import {
  verifySyncSignature,
  withinReplayWindow,
} from '../util/manual-sync-signature.util';

const SHA_RE = /^[0-9a-f]{40}$/;

/**
 * Merge notification from CI. Open to the world at the auth layer (`@Public()`), so everything is
 * checked here: an HMAC of the raw body, a replay window, the branch, the repo and the sha shape.
 * The body carries a commit sha only. Nothing from the manual ever travels this way.
 */
@ApiTags('Product Manual sync')
@Controller({ path: 'product-manual/sync', version: '1' })
export class ManualSyncController {
  constructor(
    private readonly config: AppConfigService,
    private readonly queue: ManualSyncQueueService,
  ) {}

  @Post('notify')
  @Public()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'CI tells the manual a commit reached master (signed)',
  })
  async notify(
    @Req() req: Request & { rawBody?: Buffer },
    @Headers(MANUAL_SYNC_SIGNATURE_HEADER) signature: string | undefined,
    @Body()
    body: { repo?: unknown; sha?: unknown; ref?: unknown; timestamp?: unknown },
  ): Promise<{ queued: boolean }> {
    if (
      !verifySyncSignature(req.rawBody, signature, this.config.manualSyncSecret)
    ) {
      throw new UnauthorizedException('Bad signature');
    }
    if (!withinReplayWindow(body?.timestamp)) {
      throw new UnauthorizedException('Stale notification');
    }
    if (body.ref !== MANUAL_SYNC_BRANCH_REF) {
      // Not master: nothing for the manual. Accepted so the sender does not retry.
      return { queued: false };
    }
    if (body.repo !== this.config.githubMonorepo) {
      throw new BadRequestException('Unknown repo');
    }
    if (typeof body.sha !== 'string' || !SHA_RE.test(body.sha)) {
      throw new BadRequestException('Bad sha');
    }
    return { queued: await this.queue.enqueue(body.repo, body.sha, 'push') };
  }
}
