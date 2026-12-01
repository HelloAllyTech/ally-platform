import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from 'src/auth/decorators/auth.metadata';
import { RateLimit } from 'src/rate-limit/decorator/rate-limit.decorator';
import { CreateHandbookFeedbackDto } from '../dto/handbook-public.dto';
import { HandbookPublicService } from '../service/handbook-public.service';
import {
  PublicChapter,
  PublicFrontDoor,
  PublicSearchHit,
  PublicSitemap,
  PublicTree,
  PublicUnavailable,
} from '../type/handbook-public.types';

/** Per client address. Reads are cheap and cacheable; search and feedback are not. */
export const HANDBOOK_PUBLIC_RATE_LIMITS = {
  read: {
    LIMIT: 120,
    TTL_MS: 60_000,
    MESSAGE: 'Too many requests. Please slow down.', // COPY: needs approval
  },
  search: {
    LIMIT: 30,
    TTL_MS: 60_000,
    MESSAGE: 'Too many searches. Please wait a moment.', // COPY: needs approval
  },
  feedback: {
    LIMIT: 20,
    TTL_MS: 60_000,
    MESSAGE:
      'Thanks, but that is a lot of notes at once. Please try again shortly.', // COPY: needs approval
  },
} as const;

const limited = (kind: keyof typeof HANDBOOK_PUBLIC_RATE_LIMITS) =>
  RateLimit({
    key: 'ip',
    limit: HANDBOOK_PUBLIC_RATE_LIMITS[kind].LIMIT,
    ttl: HANDBOOK_PUBLIC_RATE_LIMITS[kind].TTL_MS,
    errorMessage: HANDBOOK_PUBLIC_RATE_LIMITS[kind].MESSAGE,
  });

/**
 * The public handbook reader's API (plans/book-ai/CONTRACT.md, "Public API"). No login, so every
 * route is rate limited by client address, and every route answers 404 until the book is live.
 *
 * It returns only allow-listed shapes (`handbook-public.types.ts`): nothing admin-only, nothing
 * from a source document. The client address is used by the throttler to count requests and is
 * never read here or stored.
 */
@ApiTags('Handbook — public')
@Public()
@Controller({ path: 'public/books/:slug', version: '1' })
export class HandbookPublicController {
  constructor(private readonly service: HandbookPublicService) {}

  @limited('read')
  @Get()
  @ApiOperation({
    summary: 'The front door: start path, sections, what is new',
  })
  frontDoor(@Param('slug') slug: string): Promise<PublicFrontDoor> {
    return this.service.frontDoor(slug);
  }

  @limited('read')
  @Get('tree')
  @ApiOperation({
    summary: 'The published table of contents (ETag, 60s cache)',
  })
  async tree(
    @Param('slug') slug: string,
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PublicTree | undefined> {
    const result = await this.service.tree(slug, ifNoneMatch);
    res.setHeader('ETag', result.etag);
    res.setHeader('Cache-Control', 'public, max-age=60');
    if (result.notModified) {
      res.status(HttpStatus.NOT_MODIFIED);
      return undefined;
    }
    return result.body;
  }

  @limited('search')
  @Get('search')
  @ApiOperation({ summary: 'Full-text search over the published chapters' })
  search(
    @Param('slug') slug: string,
    @Query('q') q?: string,
    @Query('limit') limit?: string,
  ): Promise<{ results: PublicSearchHit[] }> {
    return this.service.search(slug, q, limit);
  }

  @limited('read')
  @Get('sitemap')
  @ApiOperation({
    summary: 'Published, visible paths with last-modified dates',
  })
  sitemap(@Param('slug') slug: string): Promise<PublicSitemap> {
    return this.service.sitemap(slug);
  }

  @limited('read')
  @Get('chapters/*path')
  @ApiOperation({ summary: 'One chapter by its path (old paths redirect)' })
  chapter(
    @Param('slug') slug: string,
    @Param('path') path: string | string[],
  ): Promise<PublicChapter | PublicUnavailable> {
    return this.service.chapter(slug, path);
  }

  @limited('feedback')
  @Post('feedback')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "A reader's note on a chapter (anonymous)" })
  async feedback(
    @Param('slug') slug: string,
    @Body() dto: CreateHandbookFeedbackDto,
  ): Promise<void> {
    await this.service.submitFeedback(slug, dto);
  }
}
