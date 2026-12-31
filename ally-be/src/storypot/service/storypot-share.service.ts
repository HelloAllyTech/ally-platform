import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { LoggerService } from 'src/logger/logger.service';
import { scheduledTaskRegistry } from 'src/scheduler/registry/scheduled-task.registry';
import { DataSource, In, Repository } from 'typeorm';
import { StorypotMember } from '../entity/storypot-member.entity';
import { StorypotRenderJob } from '../entity/storypot-render-job.entity';
import { StorypotSharePost } from '../entity/storypot-share-post.entity';
import { StorypotShare } from '../entity/storypot-share.entity';
import { StorypotSocialAccount } from '../entity/storypot-social-account.entity';
import { oneSpaced, splitSentences } from '../storyboard/script';
import {
  PLATFORM_NAMES,
  PublishResult,
  StorypotPlatform,
} from '../social/social-adapter';
import { storypotConfig } from '../storypot.config';
import { STORYPOT_ERROR } from '../storypot.constants';
import { privateDetailsReason } from '../util/private-details';
import { StorypotAccountsService } from './storypot-accounts.service';
import { StorypotIngredientsService } from './storypot-ingredients.service';
import { StorypotSettingsService } from './storypot-settings.service';
import { StorypotStorageService } from './storypot-storage.service';
import { StorypotVideosService } from './storypot-videos.service';
import { StorypotWriterService } from './storypot-writer.service';

/** A post that has been "posting" this long lost its server mid-post. Its outcome is unknown. */
const STUCK_MINUTES = 15;
const POSTS_PER_TICK = 5;
/** How long after an unanswered publish call before "the platform does not have it" is believed. */
const SETTLE_MS = 2 * 60_000;
const PUBLIC_LINK_MINUTES = 60;

export interface ConfirmShareInput {
  baseVersion: number;
  posts: { accountId: string; caption: string }[];
  /** ISO time. Missing: share now. */
  scheduledFor?: string;
}

/**
 * Sharing an approved, made video to an organisation's own accounts.
 *
 * - Nothing is posted until an Owner or Approver confirms the exact video, captions and
 *   accounts. The agent can suggest a caption; it cannot confirm, schedule or post.
 * - Each account is its own job. One failing does not stop the others.
 * - Never twice: a post whose outcome is not known is never tried again by itself. The
 *   platform is asked first; if it cannot say, a person decides.
 * - Any edit to the video cancels what has not gone out yet (done where versions are saved).
 * - Test mode is the default: unless Ally staff turned on real posting for a platform,
 *   nothing leaves Ally.
 */
@Injectable()
export class StorypotShareService implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(
    StorypotShareService.name,
  );
  private ticking = false;

  constructor(
    @InjectRepository(StorypotShare)
    private readonly shares: Repository<StorypotShare>,
    @InjectRepository(StorypotSharePost)
    private readonly posts: Repository<StorypotSharePost>,
    @InjectRepository(StorypotSocialAccount)
    private readonly accountRows: Repository<StorypotSocialAccount>,
    @InjectRepository(StorypotRenderJob)
    private readonly jobs: Repository<StorypotRenderJob>,
    @InjectRepository(StorypotMember)
    private readonly members: Repository<StorypotMember>,
    private readonly dataSource: DataSource,
    private readonly videos: StorypotVideosService,
    private readonly accounts: StorypotAccountsService,
    private readonly ingredients: StorypotIngredientsService,
    private readonly settings: StorypotSettingsService,
    private readonly storage: StorypotStorageService,
    private readonly writer: StorypotWriterService,
  ) {}

  onModuleInit(): void {
    scheduledTaskRegistry.register('1min', 'storypot-share-posts', () =>
      this.tick(),
    );
    scheduledTaskRegistry.register('hourly', 'storypot-token-refresh', () =>
      this.accounts.refreshDue(),
    );
  }

  // ---------------------------------------------------------------- reading

  /** The made video that would be shared: the newest one, and only if it is the approved version. */
  private async shareable(tenantId: string, videoId: string) {
    const view = await this.videos.get(tenantId, videoId);
    const approved =
      view.status === 'approved' &&
      view.approvedVersion === view.currentVersion;
    const job =
      approved && view.lastMade?.isCurrent
        ? await this.jobs.findOne({
            where: {
              tenantId,
              videoId,
              status: 'done',
              version: view.currentVersion,
            },
            order: { createdAt: 'DESC' },
          })
        : null;
    return {
      view,
      job,
      reason: !approved
        ? 'An Owner or Approver approves this version before it can be shared.'
        : !job
          ? 'The video is still being made. It can be shared when it is ready.'
          : null,
    };
  }

  /** What the sharing part of the page shows: accounts, whether it can be shared, and the record. */
  async view(tenantId: string, videoId: string) {
    const { reason } = await this.shareable(tenantId, videoId);
    const [list, shares] = await Promise.all([
      this.accounts.list(tenantId),
      this.shares.find({
        where: { tenantId, videoId },
        order: { confirmedAt: 'DESC' },
        take: 20,
      }),
    ]);
    const posts = shares.length
      ? await this.posts.find({
          where: { tenantId, shareId: In(shares.map((s) => s.id)) },
          order: { createdAt: 'ASC' },
        })
      : [];
    const accountIds = [...new Set(posts.map((p) => p.accountId))];
    const names = new Map(
      (accountIds.length
        ? await this.accountRows.find({
            where: { tenantId, id: In(accountIds) },
          })
        : []
      ).map((a) => [a.id, a.name]),
    );
    const people = [
      ...new Set(shares.map((s) => s.confirmedBy).filter(Boolean)),
    ];
    const who = new Map(
      (people.length
        ? await this.members.find({ where: { tenantId, userId: In(people) } })
        : []
      ).map((m) => [m.userId, m.email.split('@')[0]]),
    );
    return {
      canShare: !reason,
      reason,
      accounts: list.accounts,
      platforms: list.platforms,
      /** Who shared what, where and when. Newest first. */
      shares: shares.map((share) => ({
        id: share.id,
        version: share.version,
        status: share.status,
        scheduledFor: share.scheduledFor ?? null,
        confirmedBy: who.get(share.confirmedBy) ?? null,
        confirmedAt: share.confirmedAt,
        cancelReason: share.cancelReason ?? null,
        posts: posts
          .filter((p) => p.shareId === share.id)
          .map((p) => ({
            id: p.id,
            platform: p.platform,
            account: names.get(p.accountId) ?? 'An account',
            caption: p.caption,
            status: p.status,
            test: p.test,
            link: p.permalink ?? null,
            error: p.errorPlain ?? null,
            postedAt: p.postedAt ?? null,
          })),
      })),
    };
  }

  // --------------------------------------------------------------- captions

  /**
   * A suggested caption for each platform. A suggestion only: the person edits it, and
   * nothing is saved or posted here. The AI is told what the video says and nothing about
   * any account.
   */
  async suggest(
    tenantId: string,
    videoId: string,
    platforms: StorypotPlatform[],
  ) {
    const { video, storyboard } = await this.videos.current(tenantId, videoId);
    const lines = storyboard.scenes
      .map((s) => oneSpaced(s.narration ?? ''))
      .filter(Boolean);
    const wanted = [...new Set(platforms)].filter((p) => PLATFORM_NAMES[p]);
    if (!wanted.length) return { mode: this.writer.mode(), captions: {} };

    const captions: Partial<Record<StorypotPlatform, string>> = {};
    if (this.writer.mode() === 'sample') {
      // Sample mode: the video's own first and last sentences, nothing added.
      const sentences = splitSentences(lines.join(' '));
      const text = [...new Set([sentences[0], sentences[sentences.length - 1]])]
        .filter(Boolean)
        .join(' ');
      for (const platform of wanted) captions[platform] = text || video.title;
    } else {
      const theme = await this.ingredients.getTheme(tenantId);
      const rules = (await this.ingredients.usable(tenantId, ['rule']))
        .map((r) => oneSpaced(`${r.title ?? ''} ${r.text ?? ''}`))
        .filter(Boolean);
      const answer = await this.writer.shareCaptions({
        tenantId,
        title: video.title,
        lines,
        language: storyboard.language,
        tone: theme.tone ?? '',
        rules,
        platforms: wanted,
      });
      for (const caption of answer) {
        if (wanted.includes(caption.platform) && !captions[caption.platform]) {
          captions[caption.platform] = oneSpaced(caption.text).slice(
            0,
            this.accounts.realAdapter(caption.platform).captionLimit,
          );
        }
      }
    }
    return { mode: this.writer.mode(), captions };
  }

  // ------------------------------------------------------------- confirming

  /** An Owner or Approver confirms the exact video, captions and accounts. Only then can anything go out. */
  async confirm(
    tenantId: string,
    userId: number,
    videoId: string,
    input: ConfirmShareInput,
  ) {
    const switches = await this.settings.get('switches');
    if (switches.stopAll) {
      throw new ServiceUnavailableException({
        message: 'Ally has paused sharing for now. Please try again later.',
        errorCode: STORYPOT_ERROR.stopped,
      });
    }
    const { view, job, reason } = await this.shareable(tenantId, videoId);
    if (view.currentVersion !== input.baseVersion) {
      throw new ConflictException({
        message:
          'This video changed while you were looking at it. Look at the newest version first.',
        errorCode: STORYPOT_ERROR.versionMoved,
      });
    }
    if (reason || !job) throw new ConflictException(reason ?? 'Not ready.');

    if (!input.posts?.length) {
      throw new BadRequestException('Tick at least one account.');
    }
    const ids = input.posts.map((p) => p.accountId);
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('Each account can be ticked once.');
    }
    let scheduledFor: Date | null = null;
    if (input.scheduledFor) {
      scheduledFor = new Date(input.scheduledFor);
      const ms = scheduledFor.getTime();
      if (Number.isNaN(ms)) throw new BadRequestException('Choose a time.');
      if (ms < Date.now() + 60_000) {
        throw new BadRequestException(
          'Choose a time at least a minute from now.',
        );
      }
      if (ms > Date.now() + 90 * 86_400_000) {
        throw new BadRequestException('Choose a time in the next 90 days.');
      }
    }

    const rows: { account: StorypotSocialAccount; caption: string }[] = [];
    for (const post of input.posts) {
      const account = await this.accounts.owned(tenantId, post.accountId);
      if (account.needsReconnect) {
        throw new BadRequestException(
          `${account.name} needs connecting again before it can be shared to.`,
        );
      }
      const caption = String(post.caption ?? '').trim();
      const limit = this.accounts.realAdapter(account.platform).captionLimit;
      if (caption.length > limit) {
        throw new BadRequestException(
          `The caption for ${account.name} is too long. ${PLATFORM_NAMES[account.platform]} allows ${limit} characters.`,
        );
      }
      const held = privateDetailsReason(caption);
      if (held) {
        throw new BadRequestException(
          `The caption for ${account.name}: ${held.replace(/\.+$/, '')}. Posts are public, so take it out.`,
        );
      }
      rows.push({ account, caption });
    }

    try {
      await this.dataSource.transaction(async (manager) => {
        const share = await manager.save(
          manager.create(StorypotShare, {
            tenantId,
            videoId,
            version: view.currentVersion,
            renderJobId: job.id,
            scheduledFor,
            confirmedBy: userId,
          }),
        );
        await manager.save(
          rows.map(({ account, caption }) =>
            manager.create(StorypotSharePost, {
              tenantId,
              shareId: share.id,
              videoId,
              accountId: account.id,
              platform: account.platform,
              caption,
              test: true,
            }),
          ),
        );
      });
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw new ConflictException(
          'This video is already on its way to one of those accounts. Wait for it, or cancel it first.',
        );
      }
      throw error;
    }
    // "Share now" should not wait for the next minute's tick.
    if (!scheduledFor) void this.tick();
    return this.view(tenantId, videoId);
  }

  /** Cancels a share's posts that have not gone out. What was posted stays in the record. */
  async cancel(tenantId: string, userId: number, shareId: string) {
    const share = await this.shares.findOne({
      where: { id: shareId, tenantId },
    });
    if (!share) throw new NotFoundException('That share was not found.');
    await this.dataSource.transaction(async (manager) => {
      const stopped = await manager.update(
        StorypotSharePost,
        { tenantId, shareId, status: 'waiting' },
        { status: 'cancelled', errorPlain: 'Cancelled before it went out.' },
      );
      if (!stopped.affected) {
        throw new ConflictException(
          'Nothing in this share is still waiting to go out.',
        );
      }
      const left = await manager.count(StorypotSharePost, {
        where: {
          tenantId,
          shareId,
          status: In(['posting', 'posted', 'unknown', 'failed']),
        },
      });
      if (!left) {
        await manager.update(
          StorypotShare,
          { id: shareId, tenantId },
          {
            status: 'cancelled',
            cancelledBy: userId,
            cancelledAt: new Date(),
            cancelReason: 'person',
          },
        );
      }
    });
    return this.view(tenantId, share.videoId);
  }

  private async ownedPost(tenantId: string, postId: string) {
    const post = await this.posts.findOne({ where: { id: postId, tenantId } });
    if (!post) throw new NotFoundException('That post was not found.');
    return post;
  }

  /**
   * Try a failed post again. A failed post is one the platform refused, so nothing went
   * out. A post whose outcome is unknown is different: the platform is asked first.
   */
  async retry(tenantId: string, postId: string) {
    const post = await this.ownedPost(tenantId, postId);
    if (post.status === 'unknown') {
      const outcome = await this.ask(post);
      if (outcome === 'unknown') {
        throw new ConflictException(
          `${PLATFORM_NAMES[post.platform]} could not tell us whether this was posted. Please look at the account, then tell us.`,
        );
      }
      if (outcome === 'posted') return this.view(tenantId, post.videoId);
    } else if (post.status !== 'failed') {
      throw new ConflictException('Only a failed post can be tried again.');
    }
    const { view, reason } = await this.shareable(tenantId, post.videoId);
    const share = await this.shares.findOneOrFail({
      where: { id: post.shareId, tenantId },
    });
    if (reason || view.currentVersion !== share.version) {
      throw new ConflictException(
        'This video has changed since it was shared. Share the new version instead.',
      );
    }
    try {
      await this.posts.update(
        { id: post.id, tenantId, status: In(['failed', 'unknown']) },
        { status: 'waiting', errorPlain: null, handle: null },
      );
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw new ConflictException(
          'This video is already on its way to that account.',
        );
      }
      throw error;
    }
    void this.tick();
    return this.view(tenantId, post.videoId);
  }

  /** A person looked at the account and tells us what happened to a post we could not confirm. */
  async resolve(tenantId: string, postId: string, wasPosted: boolean) {
    const post = await this.ownedPost(tenantId, postId);
    if (post.status !== 'unknown') {
      throw new ConflictException('This post is not waiting for an answer.');
    }
    await this.posts.update(
      { id: post.id, tenantId, status: 'unknown' },
      wasPosted
        ? { status: 'posted', postedAt: new Date(), errorPlain: null }
        : {
            status: 'failed',
            errorPlain: 'It did not go out. You can try again.',
          },
    );
    return this.view(tenantId, post.videoId);
  }

  /** For Ally staff: posts that failed or whose outcome is unknown. No captions, no tokens. */
  async failedPosts() {
    const rows = await this.posts.find({
      where: { status: In(['failed', 'unknown']) },
      order: { updatedAt: 'DESC' },
      take: 100,
    });
    return rows.map((p) => ({
      id: p.id,
      tenantId: p.tenantId,
      videoId: p.videoId,
      platform: p.platform,
      status: p.status,
      test: p.test,
      attempts: p.attempts,
      reason: p.errorPlain ?? '',
      technical: p.errorTechnical ?? '',
      updatedAt: p.updatedAt,
    }));
  }

  // ----------------------------------------------------------------- posting

  /** A short-lived public address of a made video, for platforms that fetch the file themselves. */
  publicVideoUrl(job: StorypotRenderJob): string {
    const base = storypotConfig.publicApiUrl();
    const key = storypotConfig.tokenKey();
    if (!base || !key) throw new Error('No public address is set for videos.');
    const expires = Date.now() + PUBLIC_LINK_MINUTES * 60_000;
    const signature = createHmac('sha256', key)
      .update(`${job.id}.${expires}`)
      .digest('base64url');
    return `${base}/v1/storypot-public/videos/${job.id}?e=${expires}&s=${signature}`;
  }

  /** The file behind a signed public address. Wrong or expired signature: nothing. */
  async publicVideo(jobId: string, expires: string, signature: string) {
    const key = storypotConfig.tokenKey();
    const until = Number(expires);
    if (!key || !Number.isFinite(until) || until < Date.now()) return null;
    const expected = createHmac('sha256', key)
      .update(`${jobId}.${until}`)
      .digest();
    const given = Buffer.from(String(signature ?? ''), 'base64url');
    if (given.length !== expected.length || !timingSafeEqual(given, expected))
      return null;
    const job = await this.jobs.findOne({
      where: { id: jobId, status: 'done' },
    });
    if (!job?.outputKey) return null;
    return this.storage.get(job.tenantId, job.outputKey);
  }

  /**
   * Runs every minute, and at once after "Share now". Takes a few due posts with FOR UPDATE
   * SKIP LOCKED and sends each on its own: an error in one is caught and recorded, and the
   * next one still goes.
   */
  async tick(): Promise<void> {
    if (this.ticking) return;
    this.ticking = true;
    try {
      const switches = await this.settings.get('switches');
      if (switches.stopAll) return;
      await this.rescueStuck();
      await this.askAgain();
      const claimed = await this.dataSource.query(
        `UPDATE "storypot_share_posts"
            SET "status" = 'posting', "attempts" = "attempts" + 1, "claimed_at" = now(), "updated_at" = now()
          WHERE "id" IN (
            SELECT p."id" FROM "storypot_share_posts" p
              JOIN "storypot_shares" s ON s."id" = p."share_id"
             WHERE p."status" = 'waiting' AND s."status" = 'confirmed'
               AND (s."scheduled_for" IS NULL OR s."scheduled_for" <= now())
             ORDER BY p."created_at"
             FOR UPDATE OF p SKIP LOCKED
             LIMIT $1)
        RETURNING "id"`,
        [POSTS_PER_TICK],
      );
      const rows: { id: string }[] = Array.isArray(claimed[0])
        ? claimed[0]
        : claimed;
      for (const row of rows) {
        try {
          await this.send(row.id);
        } catch (error) {
          // Something broke after the post was claimed. We cannot know how far it got.
          this.logger.warn(
            `Storypot post ${row.id} broke mid-send: ${(error as Error).name}`,
          );
          await this.posts.update(
            { id: row.id, status: 'posting' },
            {
              status: 'unknown',
              errorPlain:
                'We could not tell whether this was posted. Check the account before trying again.',
              errorTechnical: String((error as Error).name).slice(0, 300),
            },
          );
        }
      }
    } finally {
      this.ticking = false;
    }
  }

  /** Posts left "posting" by a server that stopped: their outcome is unknown, so ask the platform. */
  private async rescueStuck(): Promise<void> {
    const stuck = await this.posts
      .createQueryBuilder('p')
      .where("p.status = 'posting' AND p.claimed_at < :old", {
        old: new Date(Date.now() - STUCK_MINUTES * 60_000),
      })
      .take(10)
      .getMany();
    for (const post of stuck) {
      await this.posts.update(
        { id: post.id, status: 'posting' },
        {
          status: 'unknown',
          errorPlain:
            'We could not tell whether this was posted. Check the account before trying again.',
        },
      );
      await this.ask({ ...post, status: 'unknown' }).catch(() => undefined);
    }
  }

  /** Unknown posts are asked about again, a few each minute, until the platform can say. */
  private async askAgain(): Promise<void> {
    const waiting = await this.posts
      .createQueryBuilder('p')
      .where("p.status = 'unknown' AND p.handle IS NOT NULL AND p.test = false")
      .andWhere('p.updated_at < :settled AND p.updated_at > :recent', {
        settled: new Date(Date.now() - SETTLE_MS),
        recent: new Date(Date.now() - 24 * 3_600_000),
      })
      .orderBy('p.updated_at', 'ASC')
      .take(5)
      .getMany();
    for (const post of waiting) {
      await this.ask(post).catch(() => undefined);
    }
  }

  /** Asks the platform about a post whose outcome is unknown, and records a definite answer. */
  private async ask(
    post: StorypotSharePost,
  ): Promise<'posted' | 'not_posted' | 'unknown'> {
    const account = await this.accountRows.findOne({
      where: { id: post.accountId, tenantId: post.tenantId },
    });
    if (!account || account.status !== 'active') return 'unknown';
    const { adapter, test } = await this.accounts.adapterFor(account);
    // In test mode nothing can have gone out.
    const tokens = test ? null : await this.accounts.tokens(account);
    if (!test && !tokens) return 'unknown';
    const answer = test
      ? ({ status: 'not_posted' } as const)
      : await adapter
          .check({
            tokens: tokens!,
            externalId: account.externalId,
            handle: post.handle ?? null,
          })
          .catch(() => ({ status: 'unknown' }) as const);
    if (answer.status === 'posted') {
      await this.posts.update(
        { id: post.id, tenantId: post.tenantId, status: 'unknown' },
        {
          status: 'posted',
          externalId: answer.externalId,
          permalink: answer.permalink,
          postedAt: new Date(),
          errorPlain: null,
        },
      );
    } else if (answer.status === 'not_posted') {
      // Straight after a timeout the platform may not show the post yet. "Not there" is
      // believed only once a couple of minutes have passed.
      if (
        !test &&
        Date.now() - new Date(post.updatedAt).getTime() < SETTLE_MS
      ) {
        return 'unknown';
      }
      await this.posts.update(
        { id: post.id, tenantId: post.tenantId, status: 'unknown' },
        {
          status: 'failed',
          errorPlain: 'It did not go out. You can try again.',
        },
      );
    }
    return answer.status;
  }

  /** Sends one claimed post. Every way out of here records what is known, and no more. */
  private async send(postId: string): Promise<void> {
    const post = await this.posts.findOneOrFail({ where: { id: postId } });
    const done = (values: Partial<StorypotSharePost>) =>
      this.posts.update({ id: post.id, status: 'posting' }, values);
    const refuse = (plain: string) =>
      done({ status: 'failed', errorPlain: plain.slice(0, 300) });

    const [share, account] = await Promise.all([
      this.shares.findOne({
        where: { id: post.shareId, tenantId: post.tenantId },
      }),
      this.accountRows.findOne({
        where: { id: post.accountId, tenantId: post.tenantId },
      }),
    ]);
    if (!share || share.status !== 'confirmed') {
      await done({
        status: 'cancelled',
        errorPlain: 'Cancelled before it went out.',
      });
      return;
    }
    if (!account || account.status !== 'active') {
      await refuse('The account was removed before this went out.');
      return;
    }
    if (account.needsReconnect) {
      await refuse(`${account.name} needs connecting again.`);
      return;
    }
    // Only the exact approved video the person confirmed.
    const { view, job } = await this.shareable(post.tenantId, post.videoId);
    if (
      !job ||
      job.id !== share.renderJobId ||
      view.currentVersion !== share.version
    ) {
      await done({
        status: 'cancelled',
        errorPlain:
          'The video changed after this was confirmed, so it was not posted.',
      });
      return;
    }

    const { adapter, test } = await this.accounts.adapterFor(account);
    const since = new Date(Date.now() - 86_400_000);
    const today = await this.posts
      .createQueryBuilder('p')
      .where(
        "p.account_id = :id AND p.status = 'posted' AND p.posted_at > :since",
        { id: account.id, since },
      )
      .getCount();
    if (today >= adapter.dailyLimit) {
      await refuse(
        `${account.name} has reached today's limit of ${adapter.dailyLimit} posts. Try again tomorrow.`,
      );
      return;
    }
    const tokens = test ? null : await this.accounts.tokens(account);
    if (!test && !tokens) {
      await this.accounts.markNeedsReconnect(account);
      await refuse(`${account.name} needs connecting again.`);
      return;
    }

    let result: PublishResult;
    try {
      result = await adapter.publish({
        tokens: tokens ?? { accessToken: '' },
        externalId: account.externalId,
        caption: post.caption,
        handle: post.handle ?? null,
        onHandle: async (handle) => {
          await this.posts.update(
            { id: post.id },
            { handle: handle.slice(0, 300) },
          );
        },
        video: {
          bytes: () => this.storage.get(job.tenantId, job.outputKey as string),
          publicUrl: async () => this.publicVideoUrl(job),
          durationMs: job.durationMs ?? 0,
        },
      });
    } catch (error) {
      // An adapter should never throw. If it did, we do not know how far it got.
      result = { status: 'unknown', technical: (error as Error).name };
    }

    if (result.status === 'posted') {
      await done({
        status: 'posted',
        test,
        externalId: result.externalId.slice(0, 200),
        permalink: result.permalink?.slice(0, 600) ?? null,
        postedAt: new Date(),
        errorPlain: null,
        errorTechnical: null,
      });
    } else if (result.status === 'failed') {
      if (result.reconnect) await this.accounts.markNeedsReconnect(account);
      await done({
        status: 'failed',
        test,
        errorPlain: result.plain.slice(0, 300),
        errorTechnical: result.technical.slice(0, 1000),
      });
    } else {
      await done({
        status: 'unknown',
        test,
        errorPlain:
          'We could not tell whether this was posted. Check the account before trying again.',
        errorTechnical: result.technical.slice(0, 1000),
      });
      await this.ask({
        ...post,
        status: 'unknown',
        updatedAt: new Date(),
      }).catch(() => undefined);
    }
  }
}
