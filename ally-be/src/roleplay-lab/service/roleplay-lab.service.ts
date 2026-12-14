import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { AiUpstreamError } from 'src/ai/exception/ai-upstream.exception';
import { AiService } from 'src/ai/service/ai.service';
import { TokenUser } from 'src/auth/type/auth.types';
import { AppConfigService } from 'src/config/config.service';
import { ROLEPLAY_LAB_ROOM_PREFIX } from 'src/livekit/constants/livekit.constants';
import { LiveKitService } from 'src/livekit/service/livekit.service';
import { LoggerService } from 'src/logger/logger.service';
import { RedisService } from 'src/redis/service/redis.service';
import {
  ROLEPLAY_LAB_LIMITS,
  ROLEPLAY_LAB_PRACTICE_ROOM_PREFIX,
  runRef,
} from '../constants/roleplay-lab.constants';
import {
  StartRoleplayLabPracticeRunsDto,
  StartRoleplayLabSessionDto,
} from '../dto/roleplay-lab.dto';
import {
  RoleplayLabCatalog,
  RoleplayLabIngredientCatalog,
  RoleplayLabPracticePlayer,
  RoleplayLabPracticeRunsStarted,
  RoleplayLabRoleplay,
  RoleplayLabSession,
} from '../type/roleplay-lab.types';
import { RoleplayLabRunService } from './roleplay-lab-run.service';

/** The dispatch kind the roleplay worker routes on (app/worker.py). */
export const ROLEPLAY_LAB_KIND = 'roleplay_lab';
/** How long an unjoined Lab room lives before LiveKit closes it. */
export const ROLEPLAY_LAB_ROOM_EMPTY_TIMEOUT_S = 600;
/** One live Lab room per person: the newest replaces the last. */
export const ROLEPLAY_LAB_USER_ROOM_TTL_S = 2 * 60 * 60;

const userRoomKey = (userId: number) => `roleplay-lab:user:${userId}:room`;
const WORKER_UNREACHABLE =
  "The roleplay worker isn't reachable right now. Try again in a minute.";
const PRACTICE_REFUSED =
  "The roleplay worker didn't start the practice runs. Try again in a minute.";

/** Midnight UTC at the start of `now`'s day: the practice runs' daily limit resets then. */
export function startOfUtcDay(now: Date): Date {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
}

/**
 * The worker's practice players, each with a key, name and style that are
 * strings; anything else is dropped. An older worker sends none: [].
 */
export function cleanPracticePlayers(
  raw: unknown,
): RoleplayLabPracticePlayer[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (p): p is RoleplayLabPracticePlayer =>
        !!p &&
        typeof p === 'object' &&
        typeof p.key === 'string' &&
        typeof p.name === 'string' &&
        typeof p.style === 'string',
    )
    .map(({ key, name, style }) => ({ key, name, style }));
}

/**
 * The Roleplay Lab: play a roleplay written as code (ally-ai-learn
 * `app/roleplays/`) by voice, from the admin Roleplay Lab tab.
 *
 * ally-be opens the door: it reads the catalog from ally-ai-learn, records a
 * run (`LAB-001-R12`), makes a `lab-` room, dispatches the roleplay worker into
 * it with the Lab's payload and the run's id, and hands the tab a token. The
 * session itself — agents, activity log, report — runs in the worker and
 * reaches the tab over LiveKit; the worker sends the run's log back when it
 * ends (RoleplayLabRunService). Staff feedback is stored on the run.
 *
 * Practice runs are the same runs played by AI counselors (the worker's
 * practice players), by text and in the background: no room, no token. ally-be
 * records them, the worker plays them, and their logs come back the same way.
 */
@Injectable()
export class RoleplayLabService {
  private readonly logger = LoggerService.getInstance(RoleplayLabService.name);

  constructor(
    private readonly ai: AiService,
    private readonly livekit: LiveKitService,
    private readonly redis: RedisService,
    private readonly config: AppConfigService,
    private readonly runs: RoleplayLabRunService,
  ) {}

  /** The catalog with each roleplay's run and feedback counts, and the practice players. */
  async catalogWithStats(): Promise<RoleplayLabCatalog> {
    const { roleplays, practicePlayers } = await this.fetchCatalog();
    const stats = await this.runs.statsByCode().catch((error) => {
      this.logger.warn(
        `Roleplay Lab run counts unavailable: ${(error as Error).message}`,
      );
      return new Map();
    });
    return {
      roleplays: roleplays.map((roleplay) => {
        const counted = roleplay.code ? stats.get(roleplay.code) : undefined;
        return {
          ...roleplay,
          runCount: counted?.runs ?? 0,
          feedbackCount: counted?.feedback ?? 0,
          commentCount: counted?.comments ?? 0,
        };
      }),
      practicePlayers,
    };
  }

  async catalog(): Promise<RoleplayLabRoleplay[]> {
    return (await this.fetchCatalog()).roleplays;
  }

  private async fetchCatalog(): Promise<RoleplayLabCatalog> {
    try {
      const response = await this.ai.listRoleplayLabRoleplays();
      return {
        roleplays: Array.isArray(response?.roleplays) ? response.roleplays : [],
        practicePlayers: cleanPracticePlayers(response?.practicePlayers),
      };
    } catch (error) {
      this.logger.warn(
        `Roleplay Lab catalog unavailable: ${(error as Error).message}`,
      );
      throw new ServiceUnavailableException(WORKER_UNREACHABLE);
    }
  }

  /** The shared ingredients roleplays are built from, relayed as is. */
  async ingredients(): Promise<RoleplayLabIngredientCatalog> {
    try {
      const response = await this.ai.listRoleplayLabIngredients();
      return {
        groups: Array.isArray(response?.groups) ? response.groups : [],
        ingredients: Array.isArray(response?.ingredients)
          ? response.ingredients
          : [],
      };
    } catch (error) {
      this.logger.warn(
        `Roleplay Lab ingredients unavailable: ${(error as Error).message}`,
      );
      throw new ServiceUnavailableException(WORKER_UNREACHABLE);
    }
  }

  async startSession(
    user: TokenUser,
    input: StartRoleplayLabSessionDto,
  ): Promise<RoleplayLabSession> {
    const roleplay = (await this.catalog()).find(
      (r) => r.id === input.roleplayId,
    );
    if (!roleplay) {
      throw new NotFoundException(
        `No roleplay called '${input.roleplayId}' in the Lab`,
      );
    }
    const language = this.languageFor(roleplay, input.language);
    const roomName = `${ROLEPLAY_LAB_ROOM_PREFIX}${roleplay.id}-${randomBytes(4).toString('hex')}`;
    const run = await this.runs.begin({
      roleplay,
      userId: user.id,
      language,
      roomName,
    });
    const ref = runRef(run.roleplayCode, run.runNumber);
    const dispatch = {
      kind: ROLEPLAY_LAB_KIND,
      roleplayId: roleplay.id,
      language,
      runId: run.id,
    };

    try {
      await this.closePreviousRoom(user.id);
      await this.livekit.createRoom({
        name: roomName,
        ttl: ROLEPLAY_LAB_ROOM_EMPTY_TIMEOUT_S,
        maxParticipants: 2,
        // The same payload as the dispatch (the local worker auto-joins and
        // reads it from here), plus the environment the webhook filter checks.
        metadata: {
          ...dispatch,
          environment: this.config.livekit.environment,
        },
      });
      const access = await this.livekit.generateAccessToken({
        roomName,
        participantIdentity: `lab-${user.id}`,
        participantName: 'player',
      });
      await this.livekit.agentDispatch(
        roomName,
        this.config.livekit.agentName,
        JSON.stringify(dispatch),
      );
      await this.redis.set(
        userRoomKey(user.id),
        roomName,
        ROLEPLAY_LAB_USER_ROOM_TTL_S,
      );
      this.logger.info(
        `Roleplay Lab: ${ref} (${roleplay.id}@${roleplay.version}) for user ${user.id} in ${roomName}`,
      );
      return {
        token: access.token,
        roomName: access.roomName,
        serverUrl: access.serverUrl ?? '',
        language,
        roleplay,
        runId: run.id,
        runRef: ref,
      };
    } catch (error) {
      // Nobody can play a run whose room never opened: don't list it.
      await this.runs.discard(run.id);
      throw error;
    }
  }

  /**
   * Start practice runs: each player plays the roleplay `runsEach` times, by
   * text, in the background. Every run is recorded first (so the worker can
   * send its log), then the worker is asked once for all of them; if it
   * refuses or can't be reached, none of them is kept.
   */
  async startPracticeRuns(
    user: TokenUser,
    input: StartRoleplayLabPracticeRunsDto,
  ): Promise<RoleplayLabPracticeRunsStarted> {
    const limits = ROLEPLAY_LAB_LIMITS;
    const { roleplays, practicePlayers } = await this.fetchCatalog();
    const roleplay = roleplays.find((r) => r.id === input.roleplayId);
    if (!roleplay) {
      throw new NotFoundException(
        `No roleplay called '${input.roleplayId}' in the Lab`,
      );
    }
    const known = practicePlayers.map((p) => p.key);
    const players = [...new Set(input.players)];
    const unknown = players.filter((key) => !known.includes(key));
    if (unknown.length) {
      throw new BadRequestException(
        known.length
          ? `No practice player called ${unknown.map((k) => `'${k}'`).join(', ')}. The players are ${known.join(', ')}.`
          : 'The roleplay worker has no practice players yet.',
      );
    }
    const wanted = players.length * input.runsEach;
    if (wanted > limits.PRACTICE_RUNS_PER_REQUEST_MAX) {
      throw new BadRequestException(
        `Start at most ${limits.PRACTICE_RUNS_PER_REQUEST_MAX} practice runs at a time.`,
      );
    }
    const usedBefore = await this.runs.practiceRunsStartedSince(
      startOfUtcDay(new Date()),
    );
    const left = Math.max(0, limits.PRACTICE_RUNS_PER_DAY - usedBefore);
    if (wanted > left) {
      throw new HttpException(
        left
          ? `Only ${left} more practice ${left === 1 ? 'run' : 'runs'} can start today (the Lab's limit is ${limits.PRACTICE_RUNS_PER_DAY} a day). Ask for fewer, or try again tomorrow.`
          : `The Lab has started its ${limits.PRACTICE_RUNS_PER_DAY} practice runs for today. Try again tomorrow.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const turns = input.turns ?? limits.PRACTICE_TURNS_DEFAULT;
    const language = this.languageFor(roleplay);
    const started: Array<{
      runId: string;
      runRef: string;
      player: string;
      roomName: string;
    }> = [];
    const discardAll = () =>
      Promise.all(started.map((run) => this.runs.discard(run.runId)));
    try {
      for (const player of players) {
        for (let i = 0; i < input.runsEach; i += 1) {
          const roomName = `${ROLEPLAY_LAB_PRACTICE_ROOM_PREFIX}${roleplay.id}-${randomBytes(4).toString('hex')}`;
          const run = await this.runs.begin({
            roleplay,
            userId: user.id,
            language,
            roomName,
            practicePlayer: player,
          });
          started.push({
            runId: run.id,
            runRef: runRef(run.roleplayCode, run.runNumber),
            player,
            roomName,
          });
        }
      }
    } catch (error) {
      await discardAll();
      throw error;
    }

    try {
      await this.ai.startRoleplayLabPracticeRuns({
        runs: started.map((run) => ({
          runId: run.runId,
          roomName: run.roomName,
          roleplayId: roleplay.id,
          player: run.player,
          turns,
          language,
        })),
      });
    } catch (error) {
      // Runs nobody will play must not be listed, nor count against today's limit.
      await discardAll();
      const failure = error instanceof AiUpstreamError ? error : null;
      this.logger.warn(
        `Roleplay Lab practice runs not started: ${(error as Error).message}`,
      );
      throw new ServiceUnavailableException(
        failure?.upstreamDetail ||
          (failure?.upstreamStatus ? PRACTICE_REFUSED : WORKER_UNREACHABLE),
      );
    }

    this.logger.info(
      `Roleplay Lab: ${started.length} practice runs of ${roleplay.id}@${roleplay.version} ` +
        `(${players.join(', ')}) for user ${user.id}`,
    );
    return {
      runs: started.map(({ runId, runRef: ref, player }) => ({
        runId,
        runRef: ref,
        player,
      })),
      usedToday: usedBefore + started.length,
      dailyLimit: limits.PRACTICE_RUNS_PER_DAY,
    };
  }

  /** The asked language if the roleplay speaks it, else its default. */
  private languageFor(roleplay: RoleplayLabRoleplay, asked?: string): string {
    const base = (asked ?? '').split('-')[0].toLowerCase();
    return roleplay.languages.includes(base) ? base : roleplay.languages[0];
  }

  /** Best effort: a stale room must never stop a new session starting. */
  private async closePreviousRoom(userId: number): Promise<void> {
    try {
      const previous = await this.redis.get(userRoomKey(userId));
      if (previous?.startsWith(ROLEPLAY_LAB_ROOM_PREFIX)) {
        await this.livekit.deleteRoom(previous);
      }
    } catch {
      // Already gone (the usual case) or LiveKit refused: nothing to do.
    }
  }
}
