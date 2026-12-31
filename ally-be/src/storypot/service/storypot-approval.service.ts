import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import {
  StorypotCheckFindings,
  StorypotCheckRun,
} from '../entity/storypot-check-run.entity';
import { StorypotClaim } from '../entity/storypot-claim.entity';
import { StorypotMember } from '../entity/storypot-member.entity';
import { StorypotVideoEvent } from '../entity/storypot-video-event.entity';
import { StorypotVideo } from '../entity/storypot-video.entity';
import {
  blockedPhraseHits,
  hurriedScenes,
  numbersBackedBy,
  phraseOfRule,
  claimHash,
  sampleClaims,
  StrictTopic,
  strictProblems,
  topicsOf,
  videoLines,
} from '../storyboard/checks';
import { lengthProblem, oneSpaced, sameWords } from '../storyboard/script';
import type { Storyboard } from '../storyboard/types';
import { STORYPOT_ERROR } from '../storypot.constants';
import { privateDetailsReason } from '../util/private-details';
import { StorypotIngredientsService } from './storypot-ingredients.service';
import { StorypotRenderService } from './storypot-render.service';
import { StorypotSettingsService } from './storypot-settings.service';
import { StorypotVideosService } from './storypot-videos.service';
import { StorypotWriterService } from './storypot-writer.service';

export interface StorypotCheck {
  id: 'script' | 'facts' | 'read' | 'private' | 'safety';
  title: string;
  passed: boolean;
  detail: string;
  /** Scene numbers the detail is about, when it is about particular scenes. */
  scenes?: number[];
}

const hashOf = claimHash;

/**
 * Checks, claims and approval (rules 2, 3, 7, 8, 10).
 *
 * Code decides what blocks approval. Some checks are plain rules that run every time
 * (script unchanged, caption timing, private details, blocked phrases); claims and the
 * strict safety check come from Claude in live mode and from cautious rules in sample
 * mode, and are kept per version. Nobody but an Owner or Approver can approve, and the
 * agent has no way to call any of this.
 */
@Injectable()
export class StorypotApprovalService {
  constructor(
    @InjectRepository(StorypotClaim)
    private readonly claims: Repository<StorypotClaim>,
    @InjectRepository(StorypotCheckRun)
    private readonly runs: Repository<StorypotCheckRun>,
    @InjectRepository(StorypotVideoEvent)
    private readonly events: Repository<StorypotVideoEvent>,
    @InjectRepository(StorypotMember)
    private readonly members: Repository<StorypotMember>,
    private readonly videos: StorypotVideosService,
    private readonly ingredients: StorypotIngredientsService,
    private readonly settings: StorypotSettingsService,
    private readonly writer: StorypotWriterService,
    private readonly render: StorypotRenderService,
  ) {}

  private async strictTopics(): Promise<StrictTopic[]> {
    const { strictTopics } = await this.settings.get('safety_rules');
    return [
      ...(strictTopics.health ? (['health'] as const) : []),
      ...(strictTopics.mentalHealth ? (['mental_health'] as const) : []),
      ...(strictTopics.children ? (['children'] as const) : []),
    ];
  }

  /** Finds claims and safety problems in one version, once, and keeps what it found. */
  private async findings(
    tenantId: string,
    video: StorypotVideo,
    storyboard: Storyboard,
    userId: number | null,
    run: boolean,
  ): Promise<StorypotCheckFindings | null> {
    const mode = this.writer.mode();
    const kept = await this.runs.findOne({
      where: {
        tenantId,
        videoId: video.id,
        version: video.currentVersion,
        mode,
      },
    });
    if (kept) return kept.result;
    // Sample mode's rules cost nothing, so they run whenever asked. Claude runs only when
    // someone asks for the check or approves.
    if (mode === 'live' && !run) return null;

    const lines = videoLines(storyboard);
    const facts = await this.ingredients.usable(tenantId, [
      'knowledge',
      'data',
    ]);
    const factText = (f: (typeof facts)[number]) =>
      oneSpaced(
        `${f.title ?? ''}: ${f.text ?? ''}${f.source ? ` (source: ${f.source})` : ''}`,
      ).slice(0, 600);
    const rules = (await this.ingredients.usable(tenantId, ['rule']))
      .map((r) => oneSpaced(`${r.title ?? ''} ${r.text ?? ''}`))
      .filter(Boolean);
    const strict = await this.strictTopics();

    let result: StorypotCheckFindings;
    if (mode === 'sample') {
      result = {
        claims: sampleClaims(lines).map((text) => ({
          text,
          ingredientId:
            facts.find((f) => numbersBackedBy(text, factText(f)))?.id ?? null,
        })),
        safety: strictProblems(lines, strict).map((p) => ({
          sceneId: p.sceneId,
          problem: p.problem,
          blocks: true,
        })),
        topics: topicsOf(lines),
      };
    } else {
      const answer = await this.writer.check({
        tenantId,
        lines: lines.map((l) => `(${l.where}) ${l.text}`),
        facts: facts.map(factText),
        rules,
        strictTopics: strict,
      });
      const all = lines.map((l) => l.text.toLowerCase()).join('\n');
      result = {
        claims: answer.claims
          .map((c) => ({
            text: oneSpaced(String(c.text ?? '')).slice(0, 700),
            // Fact numbers start at 1. A number that names no fact supports nothing.
            ingredientId:
              Number.isInteger(c.supported_by) && c.supported_by
                ? (facts[c.supported_by - 1]?.id ?? null)
                : null,
          }))
          // Only claims that are really in the video: the model cannot add one of its own.
          .filter((c) => c.text && all.includes(c.text.toLowerCase())),
        safety: answer.safety.slice(0, 20).map((s) => ({
          sceneId: lines[s.line]?.sceneId ?? null,
          problem: oneSpaced(String(s.problem ?? '')).slice(0, 300),
          blocks: s.blocks !== false,
        })),
        topics: answer.topics.filter((t) =>
          ['health', 'mental_health', 'children'].includes(t),
        ),
      };
      // A video about a strict topic: anything the check noticed blocks, sure or not.
      if (result.topics.some((t) => strict.includes(t as StrictTopic))) {
        result.safety = result.safety.map((s) => ({ ...s, blocks: true }));
      }
    }
    await this.runs
      .createQueryBuilder()
      .insert()
      .values({
        tenantId,
        videoId: video.id,
        version: video.currentVersion,
        mode,
        result,
        createdBy: userId,
      })
      .orIgnore()
      .execute();
    return result;
  }

  /** Keeps a row for each claim in this version and returns them with who confirmed what. */
  private async syncClaims(
    tenantId: string,
    videoId: string,
    found: StorypotCheckFindings['claims'],
  ) {
    const wanted = new Map(found.map((c) => [hashOf(c.text), c]));
    if (!wanted.size) return [];
    const have = await this.claims.find({
      where: { tenantId, videoId, hash: In([...wanted.keys()]) },
    });
    const missing = [...wanted.entries()].filter(
      ([hash]) => !have.some((row) => row.hash === hash),
    );
    if (missing.length) {
      await this.claims
        .createQueryBuilder()
        .insert()
        .values(
          missing.map(([hash, claim]) => ({
            tenantId,
            videoId,
            hash,
            text: claim.text,
            status: claim.ingredientId
              ? ('supported' as const)
              : ('waiting' as const),
            ingredientId: claim.ingredientId,
          })),
        )
        .orIgnore()
        .execute();
    }
    const rows = await this.claims.find({
      where: { tenantId, videoId, hash: In([...wanted.keys()]) },
      order: { createdAt: 'ASC' },
    });
    const people = await this.names(
      tenantId,
      rows.map((r) => r.confirmedBy),
    );
    const titles = new Map(
      (await this.ingredients.usable(tenantId, ['knowledge', 'data'])).map(
        (i) => [i.id, i.title || 'An ingredient'],
      ),
    );
    return rows.map((row) => ({
      id: row.id,
      text: row.text,
      status: row.status,
      supportedBy: row.ingredientId
        ? (titles.get(row.ingredientId) ?? null)
        : null,
      confirmedBy: row.confirmedBy
        ? (people.get(row.confirmedBy) ?? null)
        : null,
      confirmedAt: row.confirmedAt ?? null,
    }));
  }

  private async names(tenantId: string, ids: (number | null | undefined)[]) {
    const wanted = [...new Set(ids.filter((n): n is number => !!n))];
    const rows = wanted.length
      ? await this.members.find({ where: { tenantId, userId: In(wanted) } })
      : [];
    return new Map(rows.map((m) => [m.userId, m.email.split('@')[0]]));
  }

  /**
   * The checks for a video's current version. `run`: also run the fact and safety check if
   * this version has not had it (in live mode that is a Claude call and costs credits).
   */
  async report(
    tenantId: string,
    videoId: string,
    userId: number | null,
    run = false,
  ) {
    const { video, storyboard } = await this.videos.current(tenantId, videoId);
    const lines = videoLines(storyboard);
    const sceneNumber = (sceneId: string | null) =>
      storyboard.scenes.findIndex((s) => s.id === sceneId) + 1;
    const found = await this.findings(tenantId, video, storyboard, userId, run);
    const claims = found
      ? await this.syncClaims(tenantId, videoId, found.claims)
      : [];
    const checks: StorypotCheck[] = [];

    // 1. Their own script, word for word.
    if (video.startKind === 'script' && video.originalScript) {
      const same = sameWords(
        storyboard.scenes.map((s) => s.narration).join(' '),
        video.originalScript,
      );
      checks.push({
        id: 'script',
        title: same ? 'Script unchanged' : 'Script changed by your team',
        passed: true,
        detail: same
          ? 'Every word is yours.'
          : 'The spoken words differ from the script you gave. Every change was made or accepted by someone on your team; the versions list shows each one.',
      });
    }

    // 2. Facts.
    const waiting = claims.filter((c) => c.status === 'waiting').length;
    checks.push({
      id: 'facts',
      title: !found
        ? 'Facts not checked yet'
        : waiting
          ? 'Facts need confirming'
          : 'Facts confirmed',
      passed: !!found && waiting === 0,
      detail: !found
        ? 'Run the check to find the facts in this video.'
        : waiting
          ? `${waiting} ${waiting === 1 ? 'fact needs' : 'facts need'} an Owner or Approver to say ${waiting === 1 ? 'it is' : 'they are'} true.`
          : claims.length
            ? `${claims.length} ${claims.length === 1 ? 'fact is' : 'facts are'} confirmed or backed by your ingredients.`
            : 'This video states no facts that need confirming.',
    });

    // 3. Easy to read, and the right length.
    const hurried = hurriedScenes(storyboard);
    const length = lengthProblem(
      storyboard.scenes.reduce((sum, s) => sum + s.durationMs, 0),
    );
    checks.push({
      id: 'read',
      title: 'Easy to read',
      passed: !hurried.length && !length,
      detail: length
        ? length.detail
        : hurried.length
          ? 'A caption is on screen for too short a time to read.'
          : 'Captions have enough time, and the video is 15 to 40 seconds long.',
      scenes: hurried.length ? hurried : undefined,
    });

    // 4. Private details. The reason never repeats the detail itself.
    const held = privateDetailsReason(lines.map((l) => l.text).join('\n'));
    checks.push({
      id: 'private',
      title: 'No private details',
      passed: !held,
      detail: held
        ? `${held.replace(/\.+$/, '')}. Videos are public, so take it out.`
        : 'No ID numbers, phone lists or personal records were found.',
    });

    // 5. Safe to share: Ally's blocked phrases, the organisation's own "never say" rules, and
    //    the stricter check for health, mental health and children.
    const staffRules = await this.settings.get('safety_rules');
    const ownPhrases = (await this.ingredients.usable(tenantId, ['rule']))
      .map((r) => phraseOfRule(`${r.title ?? ''} ${r.text ?? ''}`))
      .filter((p): p is string => !!p);
    const phraseHits = blockedPhraseHits(lines, [
      ...staffRules.blockedPhrases,
      ...ownPhrases,
    ]);
    const blocking = (found?.safety ?? []).filter((s) => s.blocks);
    const notes = (found?.safety ?? []).filter((s) => !s.blocks);
    const safetyScenes = [
      ...new Set(
        [
          ...phraseHits.map((h) => sceneNumber(h.sceneId)),
          ...blocking.map((s) => sceneNumber(s.sceneId)),
        ].filter((n) => n > 0),
      ),
    ].sort((a, b) => a - b);
    const strictAbout = (found?.topics ?? []).filter((t) =>
      ['health', 'mental_health', 'children'].includes(t),
    );
    checks.push({
      id: 'safety',
      title: !found ? 'Safety not checked yet' : 'Safe to share',
      passed: !!found && !phraseHits.length && !blocking.length,
      detail: phraseHits.length
        ? `It uses words that must not be used: ${[...new Set(phraseHits.map((h) => `"${h.phrase}"`))].join(', ')}.`
        : blocking.length
          ? blocking
              .map((s) => s.problem)
              .slice(0, 3)
              .join(' ')
          : !found
            ? 'Run the check before this video can be approved.'
            : notes.length
              ? `Nothing blocks this video. Worth a second look: ${notes[0].problem}`
              : strictAbout.length
                ? 'This video is about a sensitive subject and passed the stricter check.'
                : 'Nothing unsafe was found.',
      scenes: safetyScenes.length ? safetyScenes : undefined,
    });

    const lastAsk = await this.events.findOne({
      where: { tenantId, videoId, kind: 'changes_asked' },
      order: { createdAt: 'DESC' },
    });
    const askedBy = lastAsk
      ? await this.names(tenantId, [lastAsk.actorUserId])
      : new Map<number, string>();
    return {
      version: video.currentVersion,
      status: video.status,
      mode: this.writer.mode(),
      /** False until the fact and safety check has run on this version. */
      checked: !!found,
      checks,
      claims,
      canApprove: checks.every((c) => c.passed),
      /** The newest request for changes, while the video is still a draft. */
      changesAsked:
        lastAsk && video.status === 'draft'
          ? {
              note: lastAsk.note,
              version: lastAsk.version,
              by: lastAsk.actorUserId
                ? (askedBy.get(lastAsk.actorUserId) ?? null)
                : null,
              at: lastAsk.createdAt,
            }
          : null,
    };
  }

  /** An Owner or Approver says a claim is true. Who and when is kept. */
  async confirmClaim(
    tenantId: string,
    videoId: string,
    userId: number,
    claimId: string,
  ) {
    const { video } = await this.videos.current(tenantId, videoId);
    const claim = await this.claims.findOne({
      where: { id: claimId, tenantId, videoId },
    });
    if (!claim) throw new NotFoundException('That fact was not found.');
    if (claim.status === 'waiting') {
      await this.claims.update(
        { id: claim.id, tenantId, status: 'waiting' },
        { status: 'confirmed', confirmedBy: userId, confirmedAt: new Date() },
      );
      await this.events.insert({
        tenantId,
        videoId,
        version: video.currentVersion,
        kind: 'claim_confirmed',
        note: claim.text.slice(0, 700),
        actorUserId: userId,
      });
    }
    return this.report(tenantId, videoId, userId);
  }

  /** An Owner or Approver sends the video back with a note. Nothing else changes. */
  async askForChanges(
    tenantId: string,
    videoId: string,
    userId: number,
    note: string,
  ) {
    const text = oneSpaced(note ?? '').slice(0, 700);
    if (!text)
      throw new BadRequestException('Say what you would like changed.');
    const { video } = await this.videos.current(tenantId, videoId);
    await this.events.insert({
      tenantId,
      videoId,
      version: video.currentVersion,
      kind: 'changes_asked',
      note: text,
      actorUserId: userId,
    });
    return this.report(tenantId, videoId, userId);
  }

  /**
   * Approves the version on screen and asks for the final video. Refused while any check
   * fails or any claim is unanswered (rule 7). The voice is made first, because scene
   * lengths follow it and the checks must see the video as it will be made.
   */
  async approve(
    tenantId: string,
    videoId: string,
    userId: number,
    baseVersion: number,
  ) {
    let view = await this.videos.get(tenantId, videoId);
    if (view.currentVersion !== baseVersion) {
      throw new ConflictException({
        message:
          'This video changed while you were looking at it. Look at the newest version, then approve.',
        errorCode: STORYPOT_ERROR.versionMoved,
      });
    }
    // The checks first, on what the person saw. Then the voice, then the checks again on
    // the version that will be made (its words are the same; its timing may not be).
    const before = await this.report(tenantId, videoId, userId, true);
    if (!before.canApprove) throw this.locked(before);
    if (!view.voice.ready) {
      view = await this.videos.addVoice(tenantId, videoId, userId);
    }
    const report = await this.report(tenantId, videoId, userId, true);
    if (!report.canApprove) throw this.locked(report);

    await this.videos.markApproved(tenantId, videoId, userId, report.version);
    await this.events.insert({
      tenantId,
      videoId,
      version: report.version,
      kind: 'approved',
      actorUserId: userId,
    });
    // Approved is approved, whatever happens next. If the video cannot be started (no
    // credits, making paused) the person is told and can start it later.
    let finalError: string | null = null;
    try {
      await this.render.request(tenantId, userId, videoId, report.version);
    } catch (error) {
      if (!(error instanceof HttpException)) throw error;
      const body = error.getResponse();
      finalError =
        typeof body === 'string'
          ? body
          : String((body as { message?: string }).message ?? error.message);
    }
    return { video: await this.videos.get(tenantId, videoId), finalError };
  }

  private locked(report: { checks: StorypotCheck[] }): ConflictException {
    const failed = report.checks.filter((c) => !c.passed);
    return new ConflictException({
      message: `This video cannot be approved yet: ${failed.map((c) => c.title.toLowerCase()).join(', ')}.`,
      errorCode: STORYPOT_ERROR.checksFailed,
      checks: failed,
    });
  }
}
