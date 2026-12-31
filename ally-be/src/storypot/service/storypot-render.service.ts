import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LoggerService } from 'src/logger/logger.service';
import { DataSource, In, Repository } from 'typeorm';
import {
  StorypotRenderJob,
  StorypotRenderPayload,
} from '../entity/storypot-render-job.entity';
import { validateStoryboard } from '../storyboard/validate';
import { STORYPOT_ERROR } from '../storypot.constants';
import {
  NotEnoughCreditsError,
  StorypotCreditsService,
} from './storypot-credits.service';
import { StorypotIngredientsService } from './storypot-ingredients.service';
import { StorypotSettingsService } from './storypot-settings.service';
import { StorypotStorageService } from './storypot-storage.service';
import { StorypotVideosService } from './storypot-videos.service';
import { StorypotVoiceService, VOICE_LEAD_MS } from './storypot-voice.service';

const MAX_ATTEMPTS = 2;
/** A job whose worker has said nothing for this long is taken to have died. */
const STALE_SECONDS = 90;
const INGREDIENT_SRC = /^ingredient:([0-9a-f-]{36})$/;
const MAX_VIDEO_BYTES = 150 * 1024 * 1024;

/**
 * The queue of final videos. ally-be only keeps the queue: a job is a row in Postgres that
 * the Storypot worker claims with FOR UPDATE SKIP LOCKED, and the drawing happens in the
 * worker, never here (rule 13). Credits are held when a video is asked for, used up when it
 * is made and returned when it fails (rule 14).
 */
@Injectable()
export class StorypotRenderService {
  private readonly logger = LoggerService.getInstance(
    StorypotRenderService.name,
  );

  constructor(
    @InjectRepository(StorypotRenderJob)
    private readonly jobs: Repository<StorypotRenderJob>,
    private readonly dataSource: DataSource,
    private readonly videos: StorypotVideosService,
    private readonly voice: StorypotVoiceService,
    private readonly ingredients: StorypotIngredientsService,
    private readonly credits: StorypotCreditsService,
    private readonly settings: StorypotSettingsService,
    private readonly storage: StorypotStorageService,
  ) {}

  private async assertRunning(): Promise<void> {
    const switches = await this.settings.get('switches');
    if (switches.stopAll || !switches.rendering) {
      throw new ServiceUnavailableException({
        message:
          'Ally has paused video making for now. Your work is saved. Please try again later.',
        errorCode: STORYPOT_ERROR.stopped,
      });
    }
  }

  /**
   * Puts the current version of a video in the queue. Checks the whole video first (length,
   * every field), makes any missing voice, then holds the credits. If anything here fails,
   * no credits are held.
   */
  async request(
    tenantId: string,
    userId: number,
    videoId: string,
    baseVersion: number,
  ) {
    await this.assertRunning();
    const view = await this.videos.get(tenantId, videoId);
    if (view.currentVersion !== baseVersion) {
      throw new ConflictException({
        message:
          'This video changed while you were looking at it. Load the newest version first.',
        errorCode: STORYPOT_ERROR.versionMoved,
      });
    }
    if (view.final && ['waiting', 'working'].includes(view.final.status)) {
      throw new ConflictException('This video is already being made.');
    }

    // Only the exact version an Owner or Approver approved is ever made (rules 7 and 8).
    if (
      view.status !== 'approved' ||
      view.approvedVersion !== view.currentVersion
    ) {
      throw new ConflictException({
        message:
          'This version has not been approved. An Owner or Approver approves it first.',
        errorCode: STORYPOT_ERROR.notApproved,
      });
    }
    if (!view.voice.ready) {
      throw new ConflictException(
        'This video has no voice yet. Approve it again to add the voice.',
      );
    }
    const checked = validateStoryboard(view.storyboard);
    if (!checked.ok) {
      throw new BadRequestException({
        message:
          'This video is not ready to be made yet. Fix what is listed, then try again.',
        errors: checked.errors.slice(0, 20),
      });
    }
    const storyboard = checked.storyboard;

    const pictures = storyboard.scenes.flatMap((scene) => {
      const match =
        scene.type === 'image' ? INGREDIENT_SRC.exec(scene.src) : null;
      return match ? [match[1]] : [];
    });
    const theme = await this.ingredients.getTheme(tenantId);
    let at = 0;
    const clipOf = new Map(view.voice.clips.map((c) => [c.sceneId, c.clipId]));
    const voice: StorypotRenderPayload['voice'] = [];
    for (const scene of storyboard.scenes) {
      const clipId = clipOf.get(scene.id);
      if (clipId)
        voice.push({ sceneId: scene.id, clipId, startMs: at + VOICE_LEAD_MS });
      at += scene.durationMs;
    }
    const payload: StorypotRenderPayload = {
      storyboard,
      pictures: [...new Set(pictures)],
      voice,
      music: theme.music !== 'none',
    };

    const { finalVideo } = await this.settings.get('prices');
    try {
      await this.credits.reserve(tenantId, finalVideo, videoId, userId);
    } catch (error) {
      if (error instanceof NotEnoughCreditsError) {
        throw new HttpException(
          {
            message: `Making this video takes ${finalVideo} credits and your organisation has fewer than that. Ask Ally for more credits.`,
            errorCode: STORYPOT_ERROR.notEnoughCredits,
          },
          402,
        );
      }
      throw error;
    }
    try {
      await this.jobs.insert({
        tenantId,
        videoId,
        version: view.currentVersion,
        payload,
        creditsHeld: finalVideo,
        sampleVoice: view.voice.mode === 'sample',
        requestedBy: userId,
      });
    } catch (error) {
      // Lost a race with another request for the same video: give the credits straight back.
      await this.credits.release(tenantId, finalVideo, videoId);
      if ((error as { code?: string }).code === '23505') {
        throw new ConflictException('This video is already being made.');
      }
      throw error;
    }
    return this.videos.get(tenantId, videoId);
  }

  /** The finished MP4 of a video's newest made version. */
  async finalFile(tenantId: string, videoId: string) {
    const job = await this.jobs.findOne({
      where: { tenantId, videoId, status: 'done' },
      order: { createdAt: 'DESC' },
    });
    if (!job?.outputKey)
      throw new NotFoundException('This video has not been made yet.');
    return {
      body: await this.storage.get(tenantId, job.outputKey),
      version: job.version,
    };
  }

  // ------------------------------------------------------------- the worker

  /** Jobs whose worker went quiet on their last attempt: failed, credits returned. */
  private async sweep(): Promise<void> {
    const dead: {
      id: string;
      tenant_id: string;
      video_id: string;
      credits_held: number;
    }[] = await this.dataSource
      .query(
        `UPDATE "storypot_render_jobs"
              SET "status" = 'failed', "finished_at" = now(),
                  "error" = COALESCE("error", 'The worker stopped answering twice.')
            WHERE "status" = 'working' AND "attempts" >= $1
              AND "heartbeat_at" < now() - make_interval(secs => $2)
        RETURNING "id", "tenant_id", "video_id", "credits_held"`,
        [MAX_ATTEMPTS, STALE_SECONDS],
      )
      .then((result) => (Array.isArray(result[0]) ? result[0] : result));
    for (const job of dead) {
      await this.credits.release(job.tenant_id, job.credits_held, job.video_id);
    }
  }

  /**
   * Hands the oldest job that needs a worker to this one. FOR UPDATE SKIP LOCKED means two
   * workers asking at once never get the same job. A job whose worker went quiet is handed
   * out again, up to two attempts in all.
   */
  async claim(workerId: string) {
    const switches = await this.settings.get('switches');
    if (switches.stopAll || !switches.rendering) return null;
    await this.sweep();
    const result = await this.dataSource.query(
      `UPDATE "storypot_render_jobs"
          SET "status" = 'working', "attempts" = "attempts" + 1, "worker_id" = $1,
              "claimed_at" = now(), "heartbeat_at" = now(), "progress" = 0
        WHERE "id" = (
          SELECT "id" FROM "storypot_render_jobs"
           WHERE "attempts" < $2
             AND ("status" = 'waiting'
                  OR ("status" = 'working'
                      AND "heartbeat_at" < now() - make_interval(secs => $3)))
           ORDER BY "created_at"
           FOR UPDATE SKIP LOCKED
           LIMIT 1)
      RETURNING "id"`,
      [workerId, MAX_ATTEMPTS, STALE_SECONDS],
    );
    const rows = Array.isArray(result[0]) ? result[0] : result;
    const id = rows[0]?.id as string | undefined;
    if (!id) return null;
    const job = await this.jobs.findOneOrFail({ where: { id } });
    return {
      id: job.id,
      attempt: job.attempts,
      storyboard: job.payload.storyboard,
      pictures: job.payload.pictures,
      voice: job.payload.voice,
      music: job.payload.music,
      sampleVoice: job.sampleVoice,
    };
  }

  /** The job, only if this worker is the one working on it right now. */
  private async mine(jobId: string, workerId: string) {
    const job = await this.jobs.findOne({
      where: { id: jobId, workerId, status: 'working' },
    });
    if (!job) throw new ConflictException('This job is not yours any more.');
    return job;
  }

  async heartbeat(jobId: string, workerId: string, progress: number) {
    const done = await this.jobs.update(
      { id: jobId, workerId, status: 'working' },
      {
        heartbeatAt: () => 'now()',
        progress: Math.max(0, Math.min(100, Math.round(progress) || 0)),
      },
    );
    if (!done.affected)
      throw new ConflictException('This job is not yours any more.');
    const switches = await this.settings.get('switches');
    return { stop: switches.stopAll || !switches.rendering };
  }

  /** A picture or a voice clip the job names. Nothing else can be fetched through a job. */
  async jobFile(
    jobId: string,
    workerId: string,
    kind: 'picture' | 'voice',
    fileId: string,
  ): Promise<{ body: Buffer; mime: string }> {
    const job = await this.mine(jobId, workerId);
    if (kind === 'picture' && job.payload.pictures.includes(fileId)) {
      const file = await this.ingredients.file(job.tenantId, fileId);
      return { body: file.body, mime: file.mime };
    }
    if (
      kind === 'voice' &&
      job.payload.voice.some((v) => v.clipId === fileId)
    ) {
      const body = await this.voice.file(job.tenantId, fileId);
      if (body) return { body, mime: 'audio/wav' };
    }
    throw new NotFoundException('That file is not part of this job.');
  }

  /** The worker made the video: keep the file, mark the job done, use up the held credits. */
  async finish(
    jobId: string,
    workerId: string,
    mp4: Buffer,
    durationMs: number,
  ) {
    const job = await this.mine(jobId, workerId);
    if (
      mp4.length < 1024 ||
      mp4.length > MAX_VIDEO_BYTES ||
      mp4.toString('latin1', 4, 8) !== 'ftyp'
    ) {
      throw new BadRequestException('That is not an MP4 video.');
    }
    const key = this.storage.newKey(job.tenantId, 'videos', 'mp4');
    await this.storage.put(job.tenantId, key, mp4, 'video/mp4');
    const done = await this.jobs.update(
      { id: jobId, workerId, status: 'working' },
      {
        status: 'done',
        progress: 100,
        outputKey: key,
        outputBytes: mp4.length,
        durationMs: Math.round(durationMs) || null,
        error: null,
        finishedAt: () => 'now()',
      },
    );
    if (!done.affected) {
      await this.storage.remove(job.tenantId, key);
      throw new ConflictException('This job is not yours any more.');
    }
    await this.credits.spend(job.tenantId, job.creditsHeld, job.videoId);
    return { ok: true };
  }

  /** The worker could not make the video. First time: back in the queue. Second: failed. */
  async fail(jobId: string, workerId: string, reason: string) {
    const job = await this.mine(jobId, workerId);
    const error = String(reason || 'No reason given').slice(0, 2000);
    const last = job.attempts >= MAX_ATTEMPTS;
    const done = await this.jobs.update(
      { id: jobId, workerId, status: 'working' },
      last
        ? { status: 'failed', error, finishedAt: () => 'now()' }
        : { status: 'waiting', error, workerId: null },
    );
    if (!done.affected)
      throw new ConflictException('This job is not yours any more.');
    this.logger.warn(
      `Storypot render ${jobId} failed (attempt ${job.attempts} of ${MAX_ATTEMPTS})`,
    );
    if (last)
      await this.credits.release(job.tenantId, job.creditsHeld, job.videoId);
    return { retry: !last };
  }

  // ------------------------------------------------------------------ staff

  /** Failed jobs across organisations: status only, never the script or the video. */
  async failedJobs() {
    const rows = await this.jobs.find({
      where: { status: In(['failed']) },
      order: { finishedAt: 'DESC' },
      take: 100,
      select: [
        'id',
        'tenantId',
        'videoId',
        'version',
        'attempts',
        'error',
        'creditsHeld',
        'createdAt',
        'finishedAt',
      ],
    });
    return rows.map((job) => ({
      id: job.id,
      tenantId: job.tenantId,
      videoId: job.videoId,
      version: job.version,
      attempts: job.attempts,
      error: job.error ?? '',
      creditsReturned: job.creditsHeld,
      createdAt: job.createdAt,
      finishedAt: job.finishedAt ?? null,
    }));
  }
}
