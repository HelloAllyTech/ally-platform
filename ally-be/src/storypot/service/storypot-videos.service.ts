import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { StorypotMember } from '../entity/storypot-member.entity';
import { StorypotRenderJob } from '../entity/storypot-render-job.entity';
import { StorypotSuggestion } from '../entity/storypot-suggestion.entity';
import { StorypotVideoVersion } from '../entity/storypot-video-version.entity';
import { StorypotVideo } from '../entity/storypot-video.entity';
import { StorypotClaim } from '../entity/storypot-claim.entity';
import {
  applyChanges,
  describeChanges,
  sceneLine,
} from '../storyboard/chat-change';
import { captionMs, claimHash } from '../storyboard/checks';
import type { WriteKind } from '../storyboard/sample-writer';
import { buildStoryboard, titleFrom } from '../storyboard/scene-plan';
import {
  lengthProblem,
  oneSpaced,
  sameWords,
  speakingMs,
  splitSentences,
} from '../storyboard/script';
import type { Scene, Storyboard } from '../storyboard/types';
import { validateStoryboard } from '../storyboard/validate';
import {
  STORYPOT_ERROR,
  STORYPOT_LIMITS,
  STORYPOT_SCRIPT_LIMITS,
  StorypotVersionSource,
} from '../storypot.constants';
import { extractText } from '../util/extract-text';
import {
  STORYPOT_DOCUMENT_TYPES,
  maxBytesFor,
  sniffFileType,
} from '../util/file-check';
import { privateDetailsReason } from '../util/private-details';
import { StorypotIngredientsService } from './storypot-ingredients.service';
import { StorypotSettingsService } from './storypot-settings.service';
import {
  StorypotVoiceService,
  VOICE_LEAD_MS,
  VOICE_TAIL_MS,
} from './storypot-voice.service';
import { StorypotWriterService } from './storypot-writer.service';

const INGREDIENT_SRC = /^ingredient:([0-9a-f-]{36})$/;
const VERSIONS_SHOWN = 30;

const totalMs = (storyboard: Storyboard): number =>
  storyboard.scenes.reduce((sum, scene) => sum + scene.durationMs, 0);

export interface StartFromBriefInput {
  startKind: 'idea' | 'template';
  template?: 'invitation' | 'thank_you' | 'explainer';
  brief?: string;
  answers?: { question: string; answer: string }[];
  language?: 'en' | 'hi';
  style?: 'paper' | 'blocks';
}

/** After this many answers the writer must write with what it has, or say it cannot. */
const MAX_ANSWERS = 6;
const MAX_FACTS = 30;

export interface StartFromScriptInput {
  script: string;
  title?: string;
  language?: 'en' | 'hi';
  style?: 'paper' | 'blocks';
}

/**
 * An organisation's videos. A video's content lives in numbered versions that are written once
 * and never changed. `addVersion` is the ONE way a storyboard is saved: the form uses it, an
 * accepted suggestion uses it, undo and roll-back use it, and the chat will use it too
 * (rule 6). Every query here filters by the organisation (rule 1).
 */
@Injectable()
export class StorypotVideosService {
  constructor(
    @InjectRepository(StorypotVideo)
    private readonly videos: Repository<StorypotVideo>,
    @InjectRepository(StorypotVideoVersion)
    private readonly versions: Repository<StorypotVideoVersion>,
    @InjectRepository(StorypotSuggestion)
    private readonly suggestions: Repository<StorypotSuggestion>,
    @InjectRepository(StorypotMember)
    private readonly members: Repository<StorypotMember>,
    @InjectRepository(StorypotRenderJob)
    private readonly renderJobs: Repository<StorypotRenderJob>,
    private readonly dataSource: DataSource,
    private readonly ingredients: StorypotIngredientsService,
    private readonly settings: StorypotSettingsService,
    private readonly writer: StorypotWriterService,
    private readonly voice: StorypotVoiceService,
  ) {}

  // ---------------------------------------------------------------- reading

  async list(tenantId: string) {
    const rows = await this.videos.find({
      where: { tenantId },
      order: { updatedAt: 'DESC' },
      take: STORYPOT_SCRIPT_LIMITS.videosPerOrganisation,
    });
    return rows.map((video) => ({
      id: video.id,
      title: video.title,
      status: video.status,
      startKind: video.startKind,
      language: video.language,
      style: video.style,
      currentVersion: video.currentVersion,
      updatedAt: video.updatedAt,
    }));
  }

  private async owned(tenantId: string, id: string): Promise<StorypotVideo> {
    const video = await this.videos.findOne({ where: { id, tenantId } });
    if (!video) throw new NotFoundException('That video was not found.');
    return video;
  }

  private async versionOf(tenantId: string, videoId: string, version: number) {
    const row = await this.versions.findOne({
      where: { tenantId, videoId, version },
    });
    if (!row) throw new NotFoundException('That version was not found.');
    return row;
  }

  async get(tenantId: string, id: string) {
    const video = await this.owned(tenantId, id);
    const [current, recent, waiting, lastJob, lastMade, theme, prices] =
      await Promise.all([
        this.versionOf(tenantId, id, video.currentVersion),
        this.versions.find({
          where: { tenantId, videoId: id },
          order: { version: 'DESC' },
          take: VERSIONS_SHOWN,
          select: [
            'version',
            'note',
            'source',
            'sameAsVersion',
            'createdBy',
            'createdAt',
          ],
        }),
        this.suggestions.find({
          where: { tenantId, videoId: id, status: 'waiting' },
          order: { createdAt: 'ASC' },
        }),
        this.renderJobs.findOne({
          where: { tenantId, videoId: id },
          order: { createdAt: 'DESC' },
          select: [
            'id',
            'status',
            'progress',
            'version',
            'sampleVoice',
            'durationMs',
            'finishedAt',
          ],
        }),
        this.renderJobs.findOne({
          where: { tenantId, videoId: id, status: 'done' },
          order: { createdAt: 'DESC' },
          select: ['id', 'version', 'sampleVoice'],
        }),
        this.ingredients.getTheme(tenantId),
        this.settings.get('prices'),
      ]);
    const voice = await this.voice.status(
      tenantId,
      current.storyboard,
      theme.voice,
    );
    const authorIds = [
      ...new Set(
        recent.map((v) => v.createdBy).filter((n): n is number => !!n),
      ),
    ];
    const authors = authorIds.length
      ? await this.members.find({ where: { tenantId, userId: In(authorIds) } })
      : [];
    const nameOf = new Map(
      authors.map((m) => [m.userId, m.email.split('@')[0]]),
    );
    const length = lengthProblem(totalMs(current.storyboard));

    return {
      id: video.id,
      title: video.title,
      status: video.status,
      startKind: video.startKind,
      language: video.language,
      style: video.style,
      /** Their own script, exactly as they gave it. */
      originalScript: video.originalScript ?? null,
      aiMode: video.aiMode,
      currentVersion: video.currentVersion,
      approvedVersion: video.approvedVersion ?? null,
      storyboard: current.storyboard,
      seconds: Math.round(totalMs(current.storyboard) / 100) / 10,
      problems: length
        ? [{ sceneId: null, problem: length.problem, detail: length.detail }]
        : [],
      canUndo: current.sameAsVersion > 1,
      /** The spoken voice: which clip plays in which scene, and whether any is missing. */
      voice,
      /** Credits one final video takes. Shown before anyone asks for it (rule 14). */
      finalCost: prices.finalVideo,
      /** The newest final video asked for, if any. `isCurrent`: it shows this version. */
      final: lastJob
        ? {
            id: lastJob.id,
            status: lastJob.status,
            progress: lastJob.progress,
            version: lastJob.version,
            isCurrent: lastJob.version === video.currentVersion,
            sampleVoice: lastJob.sampleVoice,
            seconds: lastJob.durationMs
              ? Math.round(lastJob.durationMs / 100) / 10
              : null,
            finishedAt: lastJob.finishedAt ?? null,
          }
        : null,
      /** The newest final video that was made and can be downloaded. */
      lastMade: lastMade
        ? {
            version: lastMade.version,
            isCurrent: lastMade.version === video.currentVersion,
            sampleVoice: lastMade.sampleVoice,
          }
        : null,
      suggestions: waiting.map((s) => ({
        id: s.id,
        sceneId: s.sceneId,
        before: s.before,
        after: s.after,
        reason: s.reason,
      })),
      versions: recent.map((v) => ({
        version: v.version,
        note: v.note,
        source: v.source,
        by: v.createdBy ? (nameOf.get(v.createdBy) ?? null) : null,
        createdAt: v.createdAt,
      })),
      updatedAt: video.updatedAt,
    };
  }

  // --------------------------------------------------------------- starting

  /** The words out of an uploaded script file, for the person to see before they start. */
  async readScriptFile(buffer: Buffer): Promise<{ text: string }> {
    const type = sniffFileType(buffer);
    if (!type || !STORYPOT_DOCUMENT_TYPES.includes(type)) {
      throw new UnsupportedMediaTypeException(
        'Use a Word (.docx), PDF or plain text file.',
      );
    }
    if (buffer.length > maxBytesFor(type)) {
      throw new PayloadTooLargeException(
        `That file is too big. The limit is ${Math.round(STORYPOT_LIMITS.documentBytes / (1024 * 1024))} MB.`,
      );
    }
    let text: string;
    try {
      text = (await extractText(buffer, type)).trim();
    } catch {
      throw new BadRequestException(
        'We could not read the words in that file.',
      );
    }
    if (!text) throw new BadRequestException('We found no words in that file.');
    if (text.length > STORYPOT_SCRIPT_LIMITS.scriptChars) {
      throw new BadRequestException(
        'That file is much longer than a 40 second script (about 100 words). Paste just the script instead.',
      );
    }
    return { text };
  }

  /**
   * Way A: the organisation's own script. Their words are kept exactly: code cuts the script
   * into sentences, the agent (or sample mode) only proposes how each scene looks, and code
   * checks that the scenes still say word for word what was written before saving.
   */
  async startFromScript(
    tenantId: string,
    userId: number,
    input: StartFromScriptInput,
  ) {
    const script = (input.script ?? '').trim();
    if (!script)
      throw new BadRequestException('Paste or upload your script first.');
    if (script.length > STORYPOT_SCRIPT_LIMITS.scriptChars) {
      throw new BadRequestException(
        'That script is much longer than a 40 second video can hold (about 100 words). Please shorten it.',
      );
    }
    const held = privateDetailsReason(script);
    if (held) {
      throw new BadRequestException(
        `${held.replace(/\.+$/, '')}. Videos are public, so please take private details out of the script.`,
      );
    }
    if (
      (await this.videos.count({ where: { tenantId } })) >=
      STORYPOT_SCRIPT_LIMITS.videosPerOrganisation
    ) {
      throw new BadRequestException(
        'Your organisation has reached the limit on videos.',
      );
    }
    const sentences = splitSentences(script);
    if (!sentences.length)
      throw new BadRequestException('We found no words in that script.');

    const theme = await this.ingredients.getTheme(tenantId);
    const styles = await this.settings.get('styles');
    const wanted = input.style ?? theme.style ?? 'paper';
    const style =
      styles.find((s) => s.id === wanted && s.enabled)?.id ??
      styles.find((s) => s.enabled)?.id;
    if (!style)
      throw new BadRequestException(
        'No video style is switched on right now. Please tell Ally.',
      );
    const language = input.language === 'hi' ? 'hi' : 'en';

    const [rules, images] = await Promise.all([
      this.ingredients.usable(tenantId, ['rule']),
      this.ingredients.usable(tenantId, ['image']),
    ]);
    const answer = await this.writer.planScenes({
      tenantId,
      sentences,
      language,
      style,
      tone: theme.tone ?? '',
      rules: rules
        .map((r) => oneSpaced(`${r.title ?? ''} ${r.text ?? ''}`))
        .filter(Boolean),
      images: images.map((i) => ({
        id: i.id,
        title: i.title ?? i.fileName ?? 'Picture',
      })),
    });

    const storyboard = buildStoryboard({
      title: input.title?.trim() || titleFrom(sentences[0]),
      style,
      language,
      colors: theme.colors,
      sentences,
      plans: answer.plans,
      images: new Map(images.map((i) => [i.id, i.title ?? 'Picture'])),
      ownWords: true,
    });
    if (!storyboard) {
      // The answer did not use every sentence once and in order. Nothing is saved.
      throw new ServiceUnavailableException({
        message:
          "The scenes that came back didn't match your script, so we didn't use them. Nothing you wrote was lost. Please try again.",
        errorCode: STORYPOT_ERROR.aiFailed,
      });
    }
    const checked = this.prepare(storyboard);
    if (
      !sameWords(
        checked.scenes.map((scene) => scene.narration).join(' '),
        script,
      )
    ) {
      throw new InternalServerErrorException(
        'The scenes did not keep the script word for word.',
      );
    }

    const videoId = await this.dataSource.transaction(async (manager) => {
      const video = await manager.save(
        manager.create(StorypotVideo, {
          tenantId,
          title: checked.title,
          startKind: 'script',
          language,
          style,
          originalScript: script,
          status: 'draft',
          currentVersion: 1,
          aiMode: answer.mode,
          createdBy: userId,
        }),
      );
      await manager.save(
        manager.create(StorypotVideoVersion, {
          tenantId,
          videoId: video.id,
          version: 1,
          storyboard: checked,
          note: 'Scenes made from your script',
          source: 'start',
          sameAsVersion: 1,
          createdBy: userId,
        }),
      );
      const rows = answer.suggestions
        .slice(0, 3)
        .map((s) => {
          const before = sentences[s.sentence];
          const after = oneSpaced(String(s.after ?? '')).slice(0, 600);
          const scene = checked.scenes.find(
            (sc) => before && sc.narration.includes(before),
          );
          if (!before || !after || after === before || !scene) return null;
          return manager.create(StorypotSuggestion, {
            tenantId,
            videoId: video.id,
            sceneId: scene.id,
            before,
            after,
            reason: oneSpaced(String(s.reason ?? '')).slice(0, 300),
          });
        })
        .filter((row): row is StorypotSuggestion => row !== null);
      if (rows.length) await manager.save(rows);
      return video.id;
    });
    return this.get(tenantId, videoId);
  }

  /**
   * Ways B and C: a script written from one sentence or a template, out of the
   * organisation's ingredients. Returns `{ questions }` when something only the organisation
   * knows is missing (nothing is saved yet), otherwise the new video.
   *
   * Every fact the writer uses is tied to the ingredient it came from and saved as a
   * supported claim. A sentence with a fact that has no ingredient behind it (a time or a
   * place the person typed in an answer, say) is found by the checks and waits for an Owner
   * or Approver to confirm it.
   */
  async startFromBrief(
    tenantId: string,
    userId: number,
    input: StartFromBriefInput,
  ) {
    const brief = oneSpaced(input.brief ?? '');
    const answers = (input.answers ?? [])
      .map((a) => ({
        question: oneSpaced(a.question ?? '').slice(0, 200),
        answer: oneSpaced(a.answer ?? '').slice(0, 400),
      }))
      .filter((a) => a.question && a.answer)
      .slice(0, MAX_ANSWERS);
    let kind: WriteKind = 'idea';
    if (input.startKind === 'template') {
      const templates = await this.settings.get('templates');
      const template = templates.find(
        (t) => t.id === input.template && t.enabled,
      );
      if (!template) {
        throw new BadRequestException(
          'That template is not switched on right now. Choose another.',
        );
      }
      kind = template.id as WriteKind;
    } else if (brief.split(' ').length < 3) {
      throw new BadRequestException(
        'Say what the video is about in one sentence.',
      );
    }
    const held = privateDetailsReason(
      [brief, ...answers.map((a) => a.answer)].join(' '),
    );
    if (held) {
      throw new BadRequestException(
        `${held.replace(/\.+$/, '')}. Videos are public, so please leave private details out.`,
      );
    }
    if (
      (await this.videos.count({ where: { tenantId } })) >=
      STORYPOT_SCRIPT_LIMITS.videosPerOrganisation
    ) {
      throw new BadRequestException(
        'Your organisation has reached the limit on videos.',
      );
    }

    const theme = await this.ingredients.getTheme(tenantId);
    const styles = await this.settings.get('styles');
    const wanted = input.style ?? theme.style ?? 'paper';
    const style =
      styles.find((s) => s.id === wanted && s.enabled)?.id ??
      styles.find((s) => s.enabled)?.id;
    if (!style)
      throw new BadRequestException(
        'No video style is switched on right now. Please tell Ally.',
      );
    const language = input.language === 'hi' ? 'hi' : 'en';

    const [known, rules, images] = await Promise.all([
      this.ingredients.usable(tenantId, ['knowledge', 'data']),
      this.ingredients.usable(tenantId, ['rule']),
      this.ingredients.usable(tenantId, ['image']),
    ]);
    // Only ready ingredients, each as one line that names where it came from. What the
    // organisation typed itself comes before what was read from its website: when there is
    // more than the writer can be given, its own notes and data are what is kept.
    const rank = (i: (typeof known)[number]) =>
      i.websiteReadId ? 2 : i.kind === 'data' ? 0 : 1;
    const facts = [...known]
      .sort((a, b) => rank(a) - rank(b))
      .map((i) => ({
        ingredientId: i.id,
        text: oneSpaced(i.text ?? '').slice(0, 600),
        ...(i.source ? { source: oneSpaced(i.source).slice(0, 120) } : {}),
      }))
      .filter((f) => f.text)
      .slice(0, MAX_FACTS);

    const answer = await this.writer.writeScript({
      tenantId,
      kind,
      brief: brief.slice(0, STORYPOT_SCRIPT_LIMITS.ideaChars),
      answers,
      language,
      style,
      tone: theme.tone ?? '',
      facts,
      rules: rules
        .map((r) => oneSpaced(`${r.title ?? ''} ${r.text ?? ''}`))
        .filter(Boolean),
      images: images.map((i) => ({
        id: i.id,
        title: i.title ?? i.fileName ?? 'Picture',
      })),
    });

    if (answer.questions.length) {
      if (answers.length >= MAX_ANSWERS) {
        throw new BadRequestException(
          'We still could not write this from what we have. Add more to your ingredients, or start from your own script.',
        );
      }
      return { questions: answer.questions.slice(0, 3), mode: answer.mode };
    }

    const sentences = answer.sentences.map((s) => s.text).filter(Boolean);
    const storyboard = sentences.length
      ? buildStoryboard({
          title: (answer.title || titleFrom(sentences[0])).slice(
            0,
            STORYPOT_LIMITS.titleChars,
          ),
          style,
          language,
          colors: theme.colors,
          sentences,
          plans: answer.plans,
          images: new Map(images.map((i) => [i.id, i.title ?? 'Picture'])),
          // Words on screen may say nothing the script does not say.
          ownWords: true,
        })
      : null;
    if (!storyboard || sentences.length !== answer.sentences.length) {
      throw new ServiceUnavailableException({
        message:
          "The script that came back didn't hold together, so we didn't use it. What you typed is still here. Please try again.",
        errorCode: STORYPOT_ERROR.aiFailed,
      });
    }
    const checked = this.prepare(storyboard);
    const script = sentences.join(' ');
    const heldScript = privateDetailsReason(script);
    if (heldScript) {
      throw new ServiceUnavailableException({
        message:
          'The script that came back seemed to hold private details, so we did not use it. Please try again.',
        errorCode: STORYPOT_ERROR.aiFailed,
      });
    }

    const videoId = await this.dataSource.transaction(async (manager) => {
      const video = await manager.save(
        manager.create(StorypotVideo, {
          tenantId,
          title: checked.title,
          startKind: input.startKind,
          language,
          style,
          // Not the organisation's own script: the agent wrote it, so it may be reworded.
          originalScript: null,
          status: 'draft',
          currentVersion: 1,
          aiMode: answer.mode,
          createdBy: userId,
        }),
      );
      await manager.save(
        manager.create(StorypotVideoVersion, {
          tenantId,
          videoId: video.id,
          version: 1,
          storyboard: checked,
          note:
            input.startKind === 'idea'
              ? 'Script written from your idea'
              : 'Script written from a template',
          source: 'start',
          sameAsVersion: 1,
          createdBy: userId,
        }),
      );
      // Rule 3: each fact the writer used, tied to the ingredient it came from.
      const linked = answer.sentences
        .filter((s) => s.fact !== undefined && facts[s.fact])
        .map((s) =>
          manager.create(StorypotClaim, {
            tenantId,
            videoId: video.id,
            hash: claimHash(s.text),
            text: s.text.slice(0, 700),
            status: 'supported',
            ingredientId: facts[s.fact as number].ingredientId,
          }),
        );
      if (linked.length) {
        await manager
          .createQueryBuilder()
          .insert()
          .into(StorypotClaim)
          .values(linked)
          .orIgnore()
          .execute();
      }
      return video.id;
    });
    return { video: await this.get(tenantId, videoId) };
  }

  /** What the start screen offers: the templates and styles staff have switched on. */
  async startOptions() {
    const [templates, styles] = await Promise.all([
      this.settings.get('templates'),
      this.settings.get('styles'),
    ]);
    return {
      templates: templates
        .filter((t) => t.enabled)
        .map((t) => ({ id: t.id, name: t.name })),
      styles: styles
        .filter((s) => s.enabled)
        .map((s) => ({ id: s.id, name: s.name })),
    };
  }

  // ----------------------------------------------------------------- saving

  /**
   * Checks a storyboard and settles what code decides: each scene lasts as long as its voice
   * (or, before the voice is made, as long as its words should take to say) and as long as its
   * caption takes to read. Throws a plain list of what is wrong when it is not a storyboard.
   */
  private prepare(
    input: unknown,
    voiceMs: Map<string, number> = new Map(),
  ): Storyboard {
    const first = validateStoryboard(input, { draft: true });
    if (!first.ok) {
      throw new BadRequestException({
        message: 'That storyboard has something we cannot save.',
        errors: first.errors.slice(0, 20),
      });
    }
    const storyboard = structuredClone(first.storyboard);
    storyboard.scenes = storyboard.scenes.map(
      (scene): Scene => ({
        ...scene,
        durationMs: Math.max(
          voiceMs.has(scene.id)
            ? VOICE_LEAD_MS + (voiceMs.get(scene.id) as number) + VOICE_TAIL_MS
            : scene.narration?.trim()
              ? speakingMs(scene.narration, storyboard.language)
              : scene.durationMs,
          2500,
          captionMs(scene.caption),
        ),
      }),
    );
    const second = validateStoryboard(storyboard, { draft: true });
    if (!second.ok) {
      throw new BadRequestException({
        message: 'That storyboard has something we cannot save.',
        errors: second.errors.slice(0, 20),
      });
    }
    return second.storyboard;
  }

  /** Pictures in a storyboard must be the organisation's own ready image ingredients. */
  private async checkPictures(tenantId: string, storyboard: Storyboard) {
    const ids = storyboard.scenes.flatMap((scene) => {
      if (scene.type !== 'image') return [];
      const match = INGREDIENT_SRC.exec(scene.src);
      if (!match)
        throw new BadRequestException(
          'Choose a picture from your ingredients.',
        );
      return [match[1]];
    });
    if (!ids.length) return;
    const mine = new Set(
      (await this.ingredients.usable(tenantId, ['image'])).map((i) => i.id),
    );
    if (ids.some((id) => !mine.has(id))) {
      throw new BadRequestException(
        'One of the pictures is not in your ingredients any more.',
      );
    }
  }

  /** The one way a storyboard is saved. Always a new numbered version; nothing is overwritten. */
  private async addVersion(
    tenantId: string,
    videoId: string,
    userId: number,
    change: {
      baseVersion?: number;
      source: StorypotVersionSource;
      note: string;
      make: (
        current: StorypotVideoVersion,
        manager: EntityManager,
      ) => Promise<{ storyboard: Storyboard; sameAsVersion?: number }>;
    },
  ) {
    await this.dataSource.transaction(async (manager) => {
      const video = await manager.findOne(StorypotVideo, {
        where: { id: videoId, tenantId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!video) throw new NotFoundException('That video was not found.');
      if (
        change.baseVersion !== undefined &&
        change.baseVersion !== video.currentVersion
      ) {
        throw new ConflictException({
          message:
            'Someone else changed this video while you were editing. Load the newest version, then make your change again.',
          errorCode: STORYPOT_ERROR.versionMoved,
        });
      }
      const current = await manager.findOneOrFail(StorypotVideoVersion, {
        where: { tenantId, videoId, version: video.currentVersion },
      });
      const made = await change.make(current, manager);
      const theme = await this.ingredients.getTheme(tenantId);
      const clips = await this.voice.forScenes(
        tenantId,
        made.storyboard,
        theme.voice,
      );
      const storyboard = this.prepare(
        made.storyboard,
        new Map(clips.map((c) => [c.sceneId, c.durationMs])),
      );
      await this.checkPictures(tenantId, storyboard);
      if (JSON.stringify(storyboard) === JSON.stringify(current.storyboard))
        return; // nothing changed

      const version = video.currentVersion + 1;
      await manager.save(
        manager.create(StorypotVideoVersion, {
          tenantId,
          videoId,
          version,
          storyboard,
          note: change.note.slice(0, 300),
          source: change.source,
          sameAsVersion: made.sameAsVersion ?? version,
          createdBy: userId,
        }),
      );
      video.currentVersion = version;
      video.title = storyboard.title;
      video.style = storyboard.style;
      video.language = storyboard.language;
      // Any edit after approval needs a new approval (rule 7). The approved version's own row
      // is untouched: it stays exactly as it was approved.
      if (video.status === 'approved') {
        video.status = 'draft';
        video.approvedVersion = null;
        video.approvedBy = null;
        video.approvedAt = null;
      }
      await manager.save(video);

      // Any edit after confirming cancels the posts that have not gone out yet. A post that
      // is going out this second finishes: its video was the approved one when it started.
      await manager.query(
        `UPDATE "storypot_share_posts"
            SET "status" = 'cancelled', "updated_at" = now(),
                "error_plain" = 'The video was changed after this was confirmed, so it was not posted.'
          WHERE "tenant_id" = $1 AND "video_id" = $2 AND "status" = 'waiting'`,
        [tenantId, videoId],
      );
      await manager.query(
        `UPDATE "storypot_shares" s
            SET "status" = 'cancelled', "cancelled_at" = now(), "cancel_reason" = 'video_edited'
          WHERE s."tenant_id" = $1 AND s."video_id" = $2 AND s."status" = 'confirmed'
            AND NOT EXISTS (
              SELECT 1 FROM "storypot_share_posts" p
               WHERE p."share_id" = s."id" AND p."status" <> 'cancelled')`,
        [tenantId, videoId],
      );

      // A waiting suggestion whose words are no longer in its scene has nothing left to change.
      const waiting = await manager.find(StorypotSuggestion, {
        where: { tenantId, videoId, status: 'waiting' },
      });
      const stale = waiting.filter(
        (s) =>
          !storyboard.scenes
            .find((scene) => scene.id === s.sceneId)
            ?.narration.includes(s.before),
      );
      if (stale.length) {
        await manager.update(
          StorypotSuggestion,
          { id: In(stale.map((s) => s.id)), tenantId },
          { status: 'outdated' },
        );
      }
    });
    return this.get(tenantId, videoId);
  }

  /** The form editor's save. The chat will call the same thing with source `chat`. */
  save(
    tenantId: string,
    videoId: string,
    userId: number,
    input: {
      storyboard: unknown;
      baseVersion: number;
      note?: string;
      via?: 'chat';
    },
  ) {
    // The form and an accepted chat proposal are saved the same way; only the label differs.
    return this.addVersion(tenantId, videoId, userId, {
      baseVersion: input.baseVersion,
      source: input.via === 'chat' ? 'chat' : 'form',
      note:
        input.note?.trim() ||
        (input.via === 'chat' ? 'Changed in the chat' : 'Edited in the form'),
      make: async () => ({ storyboard: input.storyboard as Storyboard }),
    });
  }

  /**
   * A change asked for in the chat. Returns the agent's reply and, when it named changes
   * that hold together, a proposal: the whole storyboard as it would be and what differs,
   * before and after. NOTHING IS SAVED HERE. The person accepts by saving the proposal
   * through `save`, the same path as the form, and can undo it like any other change. The
   * agent cannot approve, spend credits or share: it has no way to reach those.
   */
  async proposeChange(
    tenantId: string,
    videoId: string,
    input: { message: string; baseVersion: number },
  ) {
    const message = oneSpaced(input.message ?? '').slice(0, 600);
    if (!message) throw new BadRequestException('Say what you want to change.');
    const video = await this.owned(tenantId, videoId);
    if (video.currentVersion !== input.baseVersion) {
      throw new ConflictException({
        message:
          'This video changed while you were typing. Look at the newest version, then ask again.',
        errorCode: STORYPOT_ERROR.versionMoved,
      });
    }
    const current = await this.versionOf(
      tenantId,
      videoId,
      video.currentVersion,
    );
    const pictures = await this.ingredients.usable(tenantId, ['image']);
    const images = new Map(pictures.map((i) => [i.id, i.title ?? 'Picture']));

    const answer = await this.writer.chatChange({
      tenantId,
      storyboard: current.storyboard,
      sceneLines: current.storyboard.scenes.map((s) => sceneLine(s, images)),
      request: message,
      ownScript: video.startKind === 'script',
      images: pictures.map((i) => ({
        id: i.id,
        title: i.title ?? i.fileName ?? 'Picture',
      })),
    });
    const none = (reply: string) => ({
      mode: answer.mode,
      reply,
      proposal: null,
    });
    if (!answer.changes.length) {
      return none(answer.reply || 'I could not find a change to make.');
    }
    const applied = applyChanges(current.storyboard, answer.changes, images);
    if ('problem' in applied) return none(applied.problem);

    let proposed: Storyboard;
    try {
      proposed = this.prepare(applied.storyboard);
      await this.checkPictures(tenantId, proposed);
    } catch {
      return none(
        'That change would not make a storyboard we can save, so nothing was proposed. Try asking another way, or use the form.',
      );
    }
    // Lengths that only followed the estimate are not a change the person asked for.
    const lines = describeChanges(current.storyboard, proposed, images);
    if (!lines.length) return none('That would change nothing.');
    const held = privateDetailsReason(
      proposed.scenes.map((s) => `${s.narration} ${s.caption}`).join(' '),
    );
    if (held) {
      return none(
        `${held.replace(/\.+$/, '')}. Videos are public, so that was not proposed.`,
      );
    }
    return {
      mode: answer.mode,
      reply: answer.reply || 'Here is what I would change.',
      proposal: {
        baseVersion: video.currentVersion,
        storyboard: proposed,
        lines,
      },
    };
  }

  /**
   * Makes the voice for every scene that has none, then lets each scene's length follow it.
   * The words and pictures do not change, so undo still steps over this version.
   */
  async addVoice(tenantId: string, videoId: string, userId: number) {
    const video = await this.owned(tenantId, videoId);
    const current = await this.versionOf(
      tenantId,
      videoId,
      video.currentVersion,
    );
    const theme = await this.ingredients.getTheme(tenantId);
    await this.voice.make(tenantId, userId, current.storyboard, theme.voice);
    return this.addVersion(tenantId, videoId, userId, {
      baseVersion: video.currentVersion,
      source: 'voice',
      note: 'Scene lengths now follow the voice',
      make: async (now) => ({
        storyboard: now.storyboard,
        sameAsVersion: now.sameAsVersion,
      }),
    });
  }

  /**
   * Marks one exact version approved. Only the approval service calls this, after every
   * check has passed. The version row itself is not touched: it stays as it was approved.
   */
  async markApproved(
    tenantId: string,
    videoId: string,
    userId: number,
    version: number,
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const video = await manager.findOne(StorypotVideo, {
        where: { id: videoId, tenantId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!video) throw new NotFoundException('That video was not found.');
      if (video.currentVersion !== version) {
        throw new ConflictException({
          message:
            'This video changed while it was being checked. Look at the newest version, then approve again.',
          errorCode: STORYPOT_ERROR.versionMoved,
        });
      }
      video.status = 'approved';
      video.approvedVersion = version;
      video.approvedBy = userId;
      video.approvedAt = new Date();
      await manager.save(video);
    });
  }

  /** The video row and its current version, for services that check or share it. */
  async current(tenantId: string, videoId: string) {
    const video = await this.owned(tenantId, videoId);
    const version = await this.versionOf(
      tenantId,
      videoId,
      video.currentVersion,
    );
    return { video, storyboard: version.storyboard };
  }

  /** One voice clip's sound, only if it plays in this organisation's video. */
  async voiceFile(tenantId: string, videoId: string, clipId: string) {
    await this.owned(tenantId, videoId);
    const body = await this.voice.file(tenantId, clipId);
    if (!body) throw new NotFoundException('That sound was not found.');
    return body;
  }

  /** Steps back one change. Undo is itself a new version, so nothing is ever lost. */
  undo(tenantId: string, videoId: string, userId: number) {
    let target = 0;
    return this.addVersion(tenantId, videoId, userId, {
      source: 'undo',
      get note() {
        return `Undid the last change (back to version ${target})`;
      },
      make: async (current, manager) => {
        target = current.sameAsVersion - 1;
        if (target < 1)
          throw new BadRequestException('There is nothing to undo.');
        const earlier = await manager.findOneOrFail(StorypotVideoVersion, {
          where: { tenantId, videoId, version: target },
        });
        return {
          storyboard: earlier.storyboard,
          sameAsVersion: earlier.sameAsVersion,
        };
      },
    });
  }

  /** Rolls back to any earlier version, as a new version. */
  restore(tenantId: string, videoId: string, userId: number, version: number) {
    return this.addVersion(tenantId, videoId, userId, {
      source: 'restore',
      note: `Went back to version ${version}`,
      make: async (_current, manager) => {
        const earlier = await manager.findOne(StorypotVideoVersion, {
          where: { tenantId, videoId, version },
        });
        if (!earlier)
          throw new NotFoundException('That version was not found.');
        return {
          storyboard: earlier.storyboard,
          sameAsVersion: earlier.sameAsVersion,
        };
      },
    });
  }

  /** One earlier version's storyboard, to look at before going back to it. */
  async version(tenantId: string, videoId: string, version: number) {
    await this.owned(tenantId, videoId);
    const row = await this.versionOf(tenantId, videoId, version);
    return {
      version: row.version,
      note: row.note,
      storyboard: row.storyboard,
      createdAt: row.createdAt,
    };
  }

  // ------------------------------------------------------------ suggestions

  /** Accepting changes the words; declining changes nothing. Either way, who and when is kept. */
  async decideSuggestion(
    tenantId: string,
    videoId: string,
    userId: number,
    suggestionId: string,
    accept: boolean,
  ) {
    const suggestion = await this.suggestions.findOne({
      where: { id: suggestionId, tenantId, videoId },
    });
    if (!suggestion)
      throw new NotFoundException('That suggestion was not found.');
    if (suggestion.status !== 'waiting') {
      throw new ConflictException('That suggestion has already been answered.');
    }
    const decided = { decidedBy: userId, decidedAt: new Date() };
    if (!accept) {
      await this.suggestions.update(
        { id: suggestion.id, tenantId },
        { status: 'declined', ...decided },
      );
      return this.get(tenantId, videoId);
    }
    const view = await this.addVersion(tenantId, videoId, userId, {
      source: 'suggestion',
      note: 'Accepted a suggested wording',
      make: async (current) => {
        const storyboard = structuredClone(current.storyboard);
        const scene = storyboard.scenes.find(
          (s) => s.id === suggestion.sceneId,
        );
        if (!scene || !scene.narration.includes(suggestion.before)) {
          throw new ConflictException(
            'Those words have changed since this was suggested.',
          );
        }
        scene.narration = scene.narration.replace(
          suggestion.before,
          suggestion.after,
        );
        return { storyboard };
      },
    });
    await this.suggestions.update(
      { id: suggestion.id, tenantId },
      { status: 'accepted', ...decided },
    );
    return {
      ...view,
      suggestions: view.suggestions.filter((s) => s.id !== suggestion.id),
    };
  }
}
