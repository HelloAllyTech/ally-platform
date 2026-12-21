import {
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
  runRef,
} from '../constants/roleplay-lab.constants';
import { StartRoleplayLabSessionDto } from '../dto/roleplay-lab.dto';
import { RoleplayLabRunVoice } from '../entity/roleplay-lab-run.entity';
import {
  RoleplayLabDispatchVoice,
  RoleplayLabHandover,
  RoleplayLabIngredientCatalog,
  RoleplayLabPracticeCalls,
  RoleplayLabRoleplay,
  RoleplayLabRoleplayVoice,
  RoleplayLabSession,
  RoleplayLabTests,
} from '../type/roleplay-lab.types';
import { RoleplayLabRunService } from './roleplay-lab-run.service';
import {
  RoleplayLabVoiceService,
  checkedRoleplayId,
} from './roleplay-lab-voice.service';

/** The dispatch kind the roleplay worker routes on (app/worker.py). */
export const ROLEPLAY_LAB_KIND = 'roleplay_lab';
/** How long an unjoined Lab room lives before LiveKit closes it. */
export const ROLEPLAY_LAB_ROOM_EMPTY_TIMEOUT_S = 600;
/** One live Lab room per person: the newest replaces the last. */
export const ROLEPLAY_LAB_USER_ROOM_TTL_S = 2 * 60 * 60;
/** The language the voice catalog's Lab voices speak: a chosen voice is used only for it. */
export const ROLEPLAY_LAB_VOICE_LANGUAGE = 'en';

const userRoomKey = (userId: number) => `roleplay-lab:user:${userId}:room`;
const WORKER_UNREACHABLE =
  "The roleplay worker isn't reachable right now. Try again in a minute.";

/** A test case that did not pass, as the Lab's MCP lists it. */
export interface RoleplayLabCaseDigest {
  id: string;
  title: string;
  safety: boolean;
  /** Passing runs of runs; null when it has no result. */
  passes: number | null;
  runs: number | null;
  needed: number;
}

/**
 * A roleplay's test results in a few lines, for Claude Code: how many pass,
 * whether they are current, and each case that failed or has no result. Null
 * when the worker could not read them (or is too old to send them).
 */
export function testsDigest(tests: RoleplayLabTests | null | undefined): {
  passed: number;
  cases: number;
  runsPerCase: number;
  ranAt: string | null;
  version: string | null;
  current: boolean;
  failing: RoleplayLabCaseDigest[];
  notRun: RoleplayLabCaseDigest[];
} | null {
  if (!tests) return null;
  const items = Array.isArray(tests.items) ? tests.items : [];
  const digest = (item: RoleplayLabTests['items'][number]) => ({
    id: item.id,
    title: item.title,
    safety: !!item.safety,
    passes: item.result?.passes ?? null,
    runs: item.result?.runs ?? null,
    needed: item.needed,
  });
  return {
    passed: tests.passed,
    cases: tests.cases,
    runsPerCase: tests.runsPerCase,
    ranAt: tests.ranAt ?? null,
    version: tests.version ?? null,
    current: !!tests.current,
    failing: items.filter((i) => i.result && !i.result.passed).map(digest),
    notRun: tests.ranAt ? items.filter((i) => !i.result).map(digest) : [],
  };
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
 * A roleplay speaks with its code default voice unless staff chose another
 * (RoleplayLabVoiceService): then the dispatch carries that voice, and the run
 * records which one it spoke with either way.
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
    private readonly voices: RoleplayLabVoiceService,
  ) {}

  /** The catalog with each roleplay's run and feedback counts. */
  async catalogWithStats(): Promise<RoleplayLabRoleplay[]> {
    const roleplays = await this.catalog();
    const stats = await this.runs.statsByCode().catch((error) => {
      this.logger.warn(
        `Roleplay Lab run counts unavailable: ${(error as Error).message}`,
      );
      return new Map();
    });
    return roleplays.map((roleplay) => {
      const counted = roleplay.code ? stats.get(roleplay.code) : undefined;
      return {
        ...roleplay,
        runCount: counted?.runs ?? 0,
        feedbackCount: counted?.feedback ?? 0,
        commentCount: counted?.comments ?? 0,
      };
    });
  }

  /**
   * ally-ai-learn's roleplays, relayed as is: each manifest, its focus skills
   * spelled out and its test cases with their latest results (read-only).
   */
  async catalog(): Promise<RoleplayLabRoleplay[]> {
    try {
      const response = await this.ai.listRoleplayLabRoleplays();
      return Array.isArray(response?.roleplays) ? response.roleplays : [];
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

  /** A roleplay the worker serves, or a 404 (a 503 when the worker can't be reached). */
  async roleplay(roleplayId: string): Promise<RoleplayLabRoleplay> {
    const roleplay = (await this.catalog()).find((r) => r.id === roleplayId);
    if (!roleplay) {
      throw new NotFoundException(
        `No roleplay called '${roleplayId}' in the Lab`,
      );
    }
    return roleplay;
  }

  /**
   * Give a roleplay a voice from the catalog, or put it back to its code
   * default (null). The roleplay must be one the worker serves.
   */
  async setVoice(
    roleplayId: string,
    voiceId: string | null,
    userId: number,
  ): Promise<RoleplayLabRoleplayVoice> {
    await this.roleplay(checkedRoleplayId(roleplayId));
    return this.voices.set(roleplayId, voiceId, userId);
  }

  /** A roleplay's portrait, relayed from the worker; a 404 when it has none. */
  async portrait(
    roleplayId: string,
  ): Promise<{ bytes: Buffer; contentType: string }> {
    const id = checkedRoleplayId(roleplayId);
    let image: { bytes: Buffer; contentType: string } | null;
    try {
      image = await this.ai.getRoleplayLabPortrait(
        id,
        ROLEPLAY_LAB_LIMITS.PORTRAIT_BYTES_MAX,
      );
    } catch (error) {
      this.logger.warn(
        `Roleplay Lab portrait unavailable for ${id}: ${(error as Error).message}`,
      );
      throw new ServiceUnavailableException(WORKER_UNREACHABLE);
    }
    if (!image) throw new NotFoundException('This roleplay has no portrait.');
    return image;
  }

  /**
   * One whole call per practice player from the roleplay's release scorecard;
   * 404 until its scorecard has been run.
   */
  async practiceCalls(roleplayId: string): Promise<RoleplayLabPracticeCalls> {
    const id = checkedRoleplayId(roleplayId);
    try {
      return await this.ai.getRoleplayLabPracticeCalls(id);
    } catch (error) {
      if (error instanceof AiUpstreamError && error.upstreamStatus === 404) {
        throw new NotFoundException(
          "This roleplay's practice calls haven't been played yet.",
        );
      }
      this.logger.warn(
        `Roleplay Lab practice calls unavailable for ${id}: ${(error as Error).message}`,
      );
      throw new ServiceUnavailableException(WORKER_UNREACHABLE);
    }
  }

  /**
   * A roleplay as plain data, with the voice staff chose for it in the Lab
   * (a `scenario_voices` id) if any; 404 when the worker cannot hand it over.
   */
  async handover(
    roleplayId: string,
  ): Promise<RoleplayLabHandover & { chosenVoiceId: string | null }> {
    const id = checkedRoleplayId(roleplayId);
    let data: RoleplayLabHandover;
    try {
      data = await this.ai.getRoleplayLabHandover(id);
    } catch (error) {
      if (error instanceof AiUpstreamError && error.upstreamStatus === 404) {
        throw new NotFoundException(
          "This roleplay can't be turned into a normal roleplay.",
        );
      }
      this.logger.warn(
        `Roleplay Lab handover unavailable for ${id}: ${(error as Error).message}`,
      );
      throw new ServiceUnavailableException(WORKER_UNREACHABLE);
    }
    const chosenVoiceId = await this.voices.chosenVoiceId(id).catch(() => null);
    return { ...data, chosenVoiceId };
  }

  async startSession(
    user: TokenUser,
    input: StartRoleplayLabSessionDto,
  ): Promise<RoleplayLabSession> {
    const roleplay = await this.roleplay(input.roleplayId);
    const language = this.languageFor(roleplay, input.language);
    const chosen = await this.chosenVoice(roleplay, language);
    const roomName = `${ROLEPLAY_LAB_ROOM_PREFIX}${roleplay.id}-${randomBytes(4).toString('hex')}`;
    const run = await this.runs.begin({
      roleplay,
      userId: user.id,
      language,
      roomName,
      voice: runVoice(roleplay, chosen),
    });
    const ref = runRef(run.roleplayCode, run.runNumber);
    // Kept small: oversized dispatch metadata has broken worker joins before,
    // so the voice is only {id, name, provider, config}.
    const dispatch = {
      kind: ROLEPLAY_LAB_KIND,
      roleplayId: roleplay.id,
      language,
      runId: run.id,
      ...(chosen ? { voice: chosen } : {}),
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
   * The voice staff chose for the roleplay, when the session plays in the
   * catalog voices' language; null for the code default. Best effort: a voice
   * that can't be read never stops a session starting.
   */
  private async chosenVoice(
    roleplay: RoleplayLabRoleplay,
    language: string,
  ): Promise<RoleplayLabDispatchVoice | null> {
    if (language !== ROLEPLAY_LAB_VOICE_LANGUAGE) return null;
    try {
      return await this.voices.overrideFor(roleplay.id);
    } catch (error) {
      this.logger.warn(
        `Roleplay Lab: ${roleplay.id}'s chosen voice unavailable, playing the code default: ${(error as Error).message}`,
      );
      return null;
    }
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

/**
 * What a run records of its voice: the chosen one, or the code default as the
 * catalog names it; null when the catalog names none (an older worker).
 */
export function runVoice(
  roleplay: RoleplayLabRoleplay,
  chosen: RoleplayLabDispatchVoice | null,
): RoleplayLabRunVoice | null {
  if (chosen) {
    return {
      source: 'override',
      id: chosen.id,
      name: chosen.name,
      provider: chosen.provider,
    };
  }
  const fallback = roleplay.voice;
  if (!fallback?.name) return null;
  return {
    source: 'default',
    name: String(fallback.name).slice(0, 120),
    provider: String(fallback.provider ?? '').slice(0, 40),
  };
}
