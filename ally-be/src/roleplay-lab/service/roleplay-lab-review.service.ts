import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { TokenUser } from 'src/auth/type/auth.types';
import { RoleplayLabSignoff } from 'src/roleplay-lab-release/entity/roleplay-lab-signoff.entity';
import { DataSource, Repository } from 'typeorm';
import { BundleFile } from '../entity/roleplay-lab-build.entity';
import {
  RoleplayLabReview,
  RoleplayLabReviewStatus,
} from '../entity/roleplay-lab-review.entity';
import { isFailureKind } from '../wisdom/wisdom';
import { RoleplayLabFailureService } from '../wisdom/service/roleplay-lab-failure.service';
import { RoleplayLabBuildService } from './roleplay-lab-build.service';

/** Reviews decided recently, shown under the waiting ones. */
const RECENT_DECIDED = 30;
/** A reason the builder can act on: more than a word, less than an essay. */
export const REASON_MIN = 10;
export const REASON_MAX = 2000;

/** One line of a call. */
export interface ReviewLine {
  speaker: string;
  text: string;
}

/** A review as the queue lists it. */
export interface ReviewSummary {
  id: string;
  buildId: string;
  roleplayId: string;
  code: string;
  title: string;
  status: RoleplayLabReviewStatus;
  costUsd: number;
  submittedBy: string;
  submittedAt: Date;
  decidedBy: string | null;
  decidedAt: Date | null;
  reason: string | null;
  bundleVersion: number | null;
  tests: { passed: number; total: number; failing: string[] } | null;
  scorecard: { passed: boolean; gap: number; gapNeeded: number } | null;
  portrait: string | null;
}

/** A review with what the reviewer reads before deciding. */
export interface ReviewDetail extends ReviewSummary {
  checkReport: string | null;
  persona: string | null;
  cases: {
    id: string;
    title: string | null;
    passes: number;
    runs: number;
    needed: number;
    passed: boolean;
    failures: string[];
    lines: ReviewLine[];
  }[];
  players: {
    player: string;
    name: string;
    role: string;
    average: number;
    example: { score: number; lines: ReviewLine[] } | null;
  }[];
}

/**
 * The Lab's review queue. A build's roleplay waits here with its files frozen
 * as they passed the builder's check (RoleplayLabBuildService.submit). Anyone
 * with Lab access may decide, their own builds included: approving publishes
 * those files and signs off their story version, so the roleplay is ready to
 * send to organizations in Releases; sending it back reopens the build, passes
 * the reason to its agent and records it as a failure in the wisdom store, so
 * later builds learn from it.
 */
@Injectable()
export class RoleplayLabReviewService {
  private readonly logger = new Logger(RoleplayLabReviewService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly builds: RoleplayLabBuildService,
    private readonly failures: RoleplayLabFailureService,
    @InjectRepository(RoleplayLabReview)
    private readonly reviews: Repository<RoleplayLabReview>,
  ) {}

  /** Waiting reviews, oldest first, then the latest decided ones. */
  async list(): Promise<{
    waiting: ReviewSummary[];
    decided: ReviewSummary[];
  }> {
    const [waiting, decided] = await Promise.all([
      this.reviews.find({
        where: { status: RoleplayLabReviewStatus.WAITING },
        order: { submittedAt: 'ASC' },
      }),
      this.reviews
        .createQueryBuilder('review')
        .where('review.status != :waiting', {
          waiting: RoleplayLabReviewStatus.WAITING,
        })
        .orderBy('review.decided_at', 'DESC')
        .take(RECENT_DECIDED)
        .getMany(),
    ]);
    return {
      waiting: waiting.map(reviewSummary),
      decided: decided.map(reviewSummary),
    };
  }

  async get(id: string): Promise<ReviewDetail> {
    return reviewDetail(await this.find(id));
  }

  /**
   * Publish the frozen files and sign off their story version. The builder's
   * check passed on exactly these files, which is what the sign-off rule asks;
   * a roleplay with no story stamp is published unsigned, for Releases to
   * sign.
   */
  async approve(
    user: TokenUser,
    id: string,
  ): Promise<{ roleplayId: string; code: string; version: number }> {
    const version = await this.dataSource.transaction(async (manager) => {
      const review = await manager.getRepository(RoleplayLabReview).findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!review) throw new NotFoundException('No such review');
      waitingOrConflict(review);
      const published = await this.builds.publishPacked(
        manager,
        user.id,
        review.buildId,
        {
          roleplayId: review.roleplayId,
          code: review.code,
          package: review.package,
          files: review.files,
          sha256: review.sha256,
          sizeBytes: review.sizeBytes,
          checkReport: review.checkReport,
        },
      );
      const stamp = storyStamp(review.files);
      if (stamp) {
        await manager.getRepository(RoleplayLabSignoff).insert({
          roleplayId: review.roleplayId,
          roleplayCode: review.code,
          version: stamp.version,
          storyVersion: stamp.storyVersion,
          storyFingerprint: stamp.fingerprint,
          note: 'Approved in the review queue',
          signedBy: user.id,
        });
      }
      await manager.getRepository(RoleplayLabReview).update(
        { id },
        {
          status: RoleplayLabReviewStatus.APPROVED,
          decidedByUserId: user.id,
          decidedBy: user.username,
          decidedAt: new Date(),
          bundleVersion: published,
        },
      );
      return published;
    });
    this.logger.log(
      `Roleplay Lab: review ${id} approved by user ${user.id} (v${version})`,
    );
    const review = await this.find(id);
    return { roleplayId: review.roleplayId, code: review.code, version };
  }

  /**
   * Send it back: the build opens again and its agent gets the reason; the
   * reason is kept on the review and as a failure (`source` review) in the
   * wisdom store.
   */
  async reject(
    user: TokenUser,
    id: string,
    input: { reason: string; kind?: string },
  ): Promise<{ messageSent: boolean; failure: string | null }> {
    const reason = input.reason?.trim() ?? '';
    if (reason.length < REASON_MIN || reason.length > REASON_MAX) {
      throw new BadRequestException(
        `Say what to change, in ${REASON_MIN} to ${REASON_MAX} characters.`,
      );
    }
    const kind = isFailureKind(input.kind) ? input.kind : 'other';
    const review = await this.dataSource.transaction(async (manager) => {
      const row = await manager.getRepository(RoleplayLabReview).findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!row) throw new NotFoundException('No such review');
      waitingOrConflict(row);
      await manager.getRepository(RoleplayLabReview).update(
        { id },
        {
          status: RoleplayLabReviewStatus.REJECTED,
          decidedByUserId: user.id,
          decidedBy: user.username,
          decidedAt: new Date(),
          reason,
          failureKind: kind,
        },
      );
      return row;
    });
    const messageSent = await this.builds.sendBack(
      review.buildId,
      user,
      reason,
    );
    let failure: string | null = null;
    try {
      const recorded = await this.failures.record(
        {
          kind,
          source: 'review',
          sourceRef: review.id,
          roleplayCode: review.code,
          roleplayVersion: storyStamp(review.files)?.version ?? null,
          detail: reason,
        },
        { userId: user.id, keyId: null },
      );
      failure = recorded.ref;
    } catch (error) {
      this.logger.warn(
        `Roleplay Lab: review ${id}'s reason not recorded as a failure: ${(error as Error).message}`,
      );
    }
    this.logger.log(
      `Roleplay Lab: review ${id} sent back by user ${user.id} (${kind})`,
    );
    return { messageSent, failure };
  }

  private async find(id: string): Promise<RoleplayLabReview> {
    const row = /^[0-9a-f-]{36}$/.test(id)
      ? await this.reviews.findOne({ where: { id } })
      : null;
    if (!row) throw new NotFoundException('No such review');
    return row;
  }
}

const waitingOrConflict = (review: RoleplayLabReview): void => {
  if (review.status !== RoleplayLabReviewStatus.WAITING) {
    throw new ConflictException(
      `This roleplay was already ${review.status === RoleplayLabReviewStatus.APPROVED ? 'approved' : 'sent back'}${review.decidedBy ? ` by ${review.decidedBy}` : ''}.`,
    );
  }
};

// -- reading the frozen files -------------------------------------------------

const textOf = (
  files: Record<string, BundleFile>,
  path: string,
): string | null => files[path]?.text ?? null;

const jsonOf = <T>(
  files: Record<string, BundleFile>,
  path: string,
): T | null => {
  const text = textOf(files, path);
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
};

interface TestsFile {
  cases?: {
    id: string;
    runs: number;
    passes: number;
    needed: number;
    passed: boolean;
    failures?: string[];
    sample?: { lines?: ReviewLine[] } | null;
  }[];
}

interface ScorecardFile {
  passed?: boolean;
  gap?: number;
  gapNeeded?: number;
  players?: {
    player: string;
    name: string;
    role: string;
    average: number;
    example?: { score: number; lines: ReviewLine[] } | null;
  }[];
}

/** The story stamp a sign-off holds for, and the roleplay's full version. */
export const storyStamp = (
  files: Record<string, BundleFile>,
): { version: string; storyVersion: string; fingerprint: string } | null => {
  const story = jsonOf<{ storyVersion?: string; fingerprint?: string }>(
    files,
    'STORY.json',
  );
  const version = /\bversion="(\d+\.\d+\.\d+)"/.exec(
    textOf(files, 'roleplay.py') ?? '',
  )?.[1];
  if (!story?.storyVersion || !story.fingerprint || !version) return null;
  return {
    version,
    storyVersion: story.storyVersion,
    fingerprint: story.fingerprint,
  };
};

/** Each case's title, from cases.py (`id="LAB-011-T01", title="…"`). */
export const caseTitles = (source: string | null): Map<string, string> => {
  const titles = new Map<string, string>();
  const pattern =
    /id="(LAB-\d+-[A-Z]+\d+)",\s*title=(?:"((?:[^"\\]|\\.)*)"|\(\s*((?:"(?:[^"\\]|\\.)*"\s*)+)\))/g;
  for (const match of (source ?? '').matchAll(pattern)) {
    const title =
      match[2] ??
      [...(match[3] ?? '').matchAll(/"((?:[^"\\]|\\.)*)"/g)]
        .map((part) => part[1])
        .join('');
    titles.set(match[1], title.replace(/\\(["\\])/g, '$1'));
  }
  return titles;
};

const testsSummary = (
  files: Record<string, BundleFile>,
): ReviewSummary['tests'] => {
  const tests = jsonOf<TestsFile>(files, 'TESTS.json');
  if (!tests?.cases) return null;
  return {
    passed: tests.cases.filter((c) => c.passed).length,
    total: tests.cases.length,
    failing: tests.cases.filter((c) => !c.passed).map((c) => c.id),
  };
};

const scorecardSummary = (
  files: Record<string, BundleFile>,
): ReviewSummary['scorecard'] => {
  const card = jsonOf<ScorecardFile>(files, 'SCORECARD.json');
  if (!card || typeof card.gap !== 'number') return null;
  return {
    passed: Boolean(card.passed),
    gap: card.gap,
    gapNeeded: card.gapNeeded ?? 25,
  };
};

const portraitOf = (files: Record<string, BundleFile>): string | null => {
  const data = files['portrait.webp']?.base64;
  return data ? `data:image/webp;base64,${data}` : null;
};

export const reviewSummary = (row: RoleplayLabReview): ReviewSummary => ({
  id: row.id,
  buildId: row.buildId,
  roleplayId: row.roleplayId,
  code: row.code,
  title: row.title,
  status: row.status,
  costUsd: Number(row.costUsd),
  submittedBy: row.submittedBy,
  submittedAt: row.submittedAt,
  decidedBy: row.decidedBy,
  decidedAt: row.decidedAt,
  reason: row.reason,
  bundleVersion: row.bundleVersion,
  tests: testsSummary(row.files),
  scorecard: scorecardSummary(row.files),
  portrait: null,
});

export const reviewDetail = (row: RoleplayLabReview): ReviewDetail => {
  const files = row.files;
  const titles = caseTitles(textOf(files, 'cases.py'));
  const tests = jsonOf<TestsFile>(files, 'TESTS.json');
  const card = jsonOf<ScorecardFile>(files, 'SCORECARD.json');
  return {
    ...reviewSummary(row),
    portrait: portraitOf(files),
    checkReport: row.checkReport,
    persona: textOf(files, 'persona.md'),
    cases: (tests?.cases ?? []).map((c) => ({
      id: c.id,
      title: titles.get(c.id) ?? null,
      passes: c.passes,
      runs: c.runs,
      needed: c.needed,
      passed: c.passed,
      failures: c.failures ?? [],
      lines: c.sample?.lines ?? [],
    })),
    players: (card?.players ?? []).map((p) => ({
      player: p.player,
      name: p.name,
      role: p.role,
      average: p.average,
      example: p.example ?? null,
    })),
  };
};
