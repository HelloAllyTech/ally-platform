import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { randomBytes } from 'crypto';
import { Repository } from 'typeorm';
import { CohortContentType } from 'src/cohort/constants/cohort.constants';
import { ScenarioCohortRestriction } from 'src/cohort/entity/scenario-cohort-restriction.entity';
import { CohortVisibilityService } from 'src/cohort/service/cohort-visibility.service';
import { ExecutionManager } from 'src/common/execution/execution-manager';
import { AppConfigService } from 'src/config/config.service';
import { ScenarioSessions } from 'src/learn/entity/scenario-sessions.entity';
import { ScenarioTenants } from 'src/learn/entity/scenario-tenants.entity';
import { Scenarios } from 'src/learn/entity/scenarios.entity';
import { ScenarioEngine } from 'src/learn/enum/scenario-engine.enum';
import { ScenarioSessionStatus } from 'src/learn/enum/scenario-session-status.enum';
import { ScenarioSessionService } from 'src/learn/service/scenario-session.service';
import { ScenarioStatus } from 'src/learn/type/scenario.type';
import { ROLEPLAY_LAB_ROOM_PREFIX } from 'src/livekit/constants/livekit.constants';
import { LiveKitService } from 'src/livekit/service/livekit.service';
import { LoggerService } from 'src/logger/logger.service';
import { RoleplayLabRun } from 'src/roleplay-lab/entity/roleplay-lab-run.entity';
import {
  ROLEPLAY_LAB_RUN_LOGGED,
  RoleplayLabRunService,
} from 'src/roleplay-lab/service/roleplay-lab-run.service';
import {
  ROLEPLAY_LAB_KIND,
  RoleplayLabService,
  runVoice,
} from 'src/roleplay-lab/service/roleplay-lab.service';
import { RoleplayLabVoiceService } from 'src/roleplay-lab/service/roleplay-lab-voice.service';
import type { RoleplayLabRoleplay } from 'src/roleplay-lab/type/roleplay-lab.types';
import { RoleplayLabReleaseAudience } from '../entity/roleplay-lab-release-audience.entity';
import { RoleplayLabRelease } from '../entity/roleplay-lab-release.entity';
import {
  LabFocusSkillBrief,
  LabPlayState,
  LabRoleplayDigest,
} from '../type/roleplay-lab-release.types';
import {
  LAB_SAFETY_CAP,
  LabSkillResult,
  labScore,
  pausedSeconds,
} from './lab-score';
import {
  RoleplayLabAvailabilityService,
  playStateOf,
} from './roleplay-lab-availability.service';
import { countLabLearnerTurns } from 'src/track/util/roleplay-gate.util';
import { DebriefSessionInputService } from 'src/debrief/service/debrief-session-input.service';
import type { SuppliedSkill } from 'src/debrief/util/debrief-session-source.util';
import {
  labDebriefInput,
  labDebriefOn,
  labDebriefSkillsFromCatalog,
  labDebriefSkillsFromReport,
} from './lab-debrief-input';

/** How long an unjoined counselor room lives before LiveKit closes it. */
export const LAB_COUNSELOR_ROOM_EMPTY_TIMEOUT_S = 600;
/** English only, as the roleplays are today. */
export const LAB_COUNSELOR_LANGUAGE = 'en';
/** The worker's end reasons for a call nobody joined, and for one that broke. */
const NO_LEARNER_REASONS = new Set(['roleplay_lab_no_learner']);
const TECHNICAL_REASONS = new Set(['roleplay_lab_failed']);

const PAUSED_MESSAGE = 'This roleplay is being updated. Try again later.';

/** Where a counselor starts a Lab roleplay from (as for a Simulation). */
/** The course, path or case item a Lab roleplay is opened from, if any. */
export interface LabContainer {
  trackItemProgressId?: string;
  caseSessionItemId?: string;
  scenarioPathSessionItemId?: string;
}

export interface LabStartInput extends LabContainer {
  platform?: string;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const hasContainer = (c: LabContainer): boolean =>
  !!(
    c.trackItemProgressId ||
    c.caseSessionItemId ||
    c.scenarioPathSessionItemId
  );

/** The join screen: what the call is about. Never the persona or the cases. */
export interface LabRoleplayBrief {
  scenarioId: number;
  code: string | null;
  title: string;
  summary: string;
  setting: string;
  focusSkills: LabFocusSkillBrief[];
  playState: LabPlayState;
  /** Whether `GET /v1/learn/lab-roleplays/:id/portrait` has a picture. */
  portrait: boolean;
  /** The live coach is on at the start; the counselor can turn it off. */
  coach: { onAtStart: boolean };
}

export interface LabCounselorSession {
  scenarioSessionId: string;
  token: string;
  roomName: string;
  serverUrl: string;
  roleplay: LabRoleplayBrief;
}

/** The results screen of a counselor's call. */
export interface LabCounselorResult {
  scenarioSessionId: string;
  scenarioId: number;
  trackItemProgressId: string | null;
  caseSessionItemId: string | null;
  scenarioPathSessionItemId: string | null;
  title: string;
  /** pending: the call's report has not arrived yet. abandoned: nobody joined. */
  status: 'pending' | 'ready' | 'abandoned';
  score: number | null;
  /** True when a missed safety step capped the score at 49. */
  capped: boolean;
  cap: number;
  /** Why the score is what it is, in a sentence, when capped. */
  capReason: string | null;
  safety: { asked: boolean; line: string | null };
  skills: LabSkillResult[];
  transcript: Array<{
    seq: number;
    t: number;
    speaker: 'you' | 'character';
    text: string;
  }>;
  coachNotes: Array<{ t: number; turn: number | null; text: string }>;
  durationS: number | null;
  /**
   * Whether this roleplay gives a debrief (its `metadata.feedbackTabs.debrief`,
   * on unless switched off). The screen reads it from
   * `GET /v1/debriefs/sessions/:sessionId` (the debrief engine's own view).
   */
  debrief: boolean;
  /**
   * A course assessment whose trainer withheld results: no score, levels,
   * safety line, coach notes or debrief, only the transcript.
   */
  resultsHidden?: boolean;
}

/**
 * Released Lab roleplays for counselors: the join brief, starting a call, its
 * results, and — when the worker's run log arrives — the score and the end of
 * the counselor's scenario session.
 *
 * Every call is also a Lab run (`audience = counselor`, with its organization
 * and session), so staff see it in full in the Lab. Counselors only ever get
 * the brief, captions, coach notes, pause/resume and their own results.
 */
@Injectable()
export class RoleplayLabCounselorService {
  private readonly logger = LoggerService.getInstance(
    RoleplayLabCounselorService.name,
  );

  constructor(
    private readonly availability: RoleplayLabAvailabilityService,
    private readonly sessions: ScenarioSessionService,
    private readonly runService: RoleplayLabRunService,
    private readonly livekit: LiveKitService,
    private readonly config: AppConfigService,
    private readonly cohortVisibility: CohortVisibilityService,
    private readonly lab: RoleplayLabService,
    private readonly voices: RoleplayLabVoiceService,
    @InjectRepository(Scenarios)
    private readonly scenarios: Repository<Scenarios>,
    @InjectRepository(RoleplayLabRelease)
    private readonly releases: Repository<RoleplayLabRelease>,
    @InjectRepository(ScenarioTenants)
    private readonly scenarioTenants: Repository<ScenarioTenants>,
    @InjectRepository(RoleplayLabReleaseAudience)
    private readonly audiences: Repository<RoleplayLabReleaseAudience>,
    @InjectRepository(ScenarioCohortRestriction)
    private readonly restrictions: Repository<ScenarioCohortRestriction>,
    @InjectRepository(ScenarioSessions)
    private readonly scenarioSessions: Repository<ScenarioSessions>,
    @InjectRepository(RoleplayLabRun)
    private readonly runs: Repository<RoleplayLabRun>,
    private readonly debriefInput: DebriefSessionInputService,
  ) {}

  /**
   * The join screen's brief. 404 for anything this counselor may not see: a
   * roleplay of the standalone list, or one inside their course, path or case.
   */
  async brief(
    userId: number,
    scenarioId: number,
    container: LabContainer = {},
  ): Promise<LabRoleplayBrief> {
    const tenantId = requireTenant();
    const { scenario, release } = await this.requireReleased(scenarioId);
    await this.assertMaySee(tenantId, scenarioId, userId, container);
    const digests = await this.availability.digests();
    const digest = digests
      ? (digests.get(release.roleplayId) ?? null)
      : undefined;
    return briefOf(scenario, release, digest);
  }

  /**
   * Start a call: the same checks as a Simulation (capacity, container or
   * organization and group, one active session, credits), plus the Lab's own —
   * offered and visible here, and every test case passing on the current code.
   */
  async start(
    userId: number,
    scenarioId: number,
    input: LabStartInput,
  ): Promise<LabCounselorSession> {
    const tenantId = requireTenant();
    const { scenario, release } = await this.requireReleased(scenarioId);
    await this.assertMaySee(tenantId, scenarioId, userId, input);
    const digests = await this.availability.digests({ fresh: true });
    if (!digests) {
      throw new ServiceUnavailableException(
        "Roleplays can't be started right now. Try again in a minute.",
      );
    }
    const digest = digests.get(release.roleplayId) ?? null;
    if (!digest || !digest.gate.ok) {
      throw new ConflictException(PAUSED_MESSAGE);
    }
    await this.sessions.validateLabRoleplayStart(userId, scenarioId, {
      scenarioId,
      trackItemProgressId: input.trackItemProgressId,
      caseSessionItemId: input.caseSessionItemId,
      scenarioPathSessionItemId: input.scenarioPathSessionItemId,
    } as never);

    const roomName = `${ROLEPLAY_LAB_ROOM_PREFIX}${release.roleplayId}-${randomBytes(4).toString('hex')}`;
    const session = await this.sessions.createLabRoleplaySession(userId, {
      scenarioId,
      roomName,
      roleplayId: release.roleplayId,
      roleplayVersion: digest.version,
      trackItemProgressId: input.trackItemProgressId,
      caseSessionItemId: input.caseSessionItemId,
      scenarioPathSessionItemId: input.scenarioPathSessionItemId,
      platform: input.platform,
    });
    // The voice staff chose for it in the Lab, as for a staff run. A chosen
    // catalog voice speaks English, which is all counselors play today.
    const chosen = await this.voices.overrideFor(digest.id).catch(() => null);
    let runId: string | null = null;
    try {
      const run = await this.runService.begin({
        roleplay: {
          id: digest.id,
          code: digest.code ?? undefined,
          version: digest.version,
          title: digest.title,
        } as RoleplayLabRoleplay,
        userId,
        language: LAB_COUNSELOR_LANGUAGE,
        roomName,
        voice: runVoice(
          { voice: digest.voice ?? undefined } as RoleplayLabRoleplay,
          chosen,
        ),
        counselor: { tenantId, scenarioSessionId: session.id },
      });
      runId = run.id;
      // `audience: counselor` makes the worker keep the character's inner
      // state off this room: it never reaches the counselor's device.
      const dispatch = {
        kind: ROLEPLAY_LAB_KIND,
        roleplayId: digest.id,
        language: LAB_COUNSELOR_LANGUAGE,
        runId: run.id,
        audience: 'counselor',
        ...(chosen ? { voice: chosen } : {}),
      };
      await this.livekit.createRoom({
        name: roomName,
        ttl: LAB_COUNSELOR_ROOM_EMPTY_TIMEOUT_S,
        maxParticipants: 2,
        metadata: { ...dispatch, environment: this.config.livekit.environment },
      });
      const access = await this.livekit.generateAccessToken({
        roomName,
        participantIdentity: `lab-c-${userId}`,
        participantName: 'player',
      });
      await this.livekit.agentDispatch(
        roomName,
        this.config.livekit.agentName,
        JSON.stringify(dispatch),
      );
      this.logger.info(
        `Roleplay Lab: counselor call for scenario ${scenarioId} (${digest.code ?? digest.id}) in ${roomName}`,
      );
      return {
        scenarioSessionId: session.id,
        token: access.token,
        roomName: access.roomName,
        serverUrl: access.serverUrl ?? '',
        roleplay: briefOf(scenario, release, digest),
      };
    } catch (error) {
      if (runId) await this.runService.discard(runId);
      await this.sessions.discardLabRoleplaySession(session.id);
      throw error;
    }
  }

  /**
   * The roleplay's portrait, for the join and call screens: the same image
   * staff see, only for a counselor who may see the roleplay.
   */
  async portrait(
    userId: number,
    scenarioId: number,
    container: LabContainer = {},
  ): Promise<{ bytes: Buffer; contentType: string }> {
    const tenantId = requireTenant();
    const { release } = await this.requireReleased(scenarioId);
    await this.assertMaySee(tenantId, scenarioId, userId, container);
    return this.lab.portrait(release.roleplayId);
  }

  /** A counselor's own call results. Never another counselor's or organization's. */
  async result(
    userId: number,
    scenarioSessionId: string,
  ): Promise<LabCounselorResult> {
    const tenantId = requireTenant();
    const session = await this.scenarioSessions.findOne({
      where: { id: scenarioSessionId, counselorId: userId, tenantId },
    });
    if (!session || !session.metadata?.labRoleplay) {
      throw new NotFoundException('Session not found');
    }
    const [run, scenario] = await Promise.all([
      this.runs.findOne({ where: { scenarioSessionId: session.id, tenantId } }),
      this.scenarios.findOne({
        where: { id: session.scenarioId },
        select: ['id', 'title', 'metadata'],
      }),
    ]);
    const base = {
      scenarioSessionId: session.id,
      scenarioId: session.scenarioId,
      // The course, case or pathway item it was played as, so "Play again" counts for it too.
      trackItemProgressId: session.trackItemProgressId ?? null,
      caseSessionItemId: session.caseSessionItemId ?? null,
      scenarioPathSessionItemId: session.scenarioPathSessionItemId ?? null,
      title: scenario?.title ?? '',
      cap: LAB_SAFETY_CAP,
      debrief: labDebriefOn(scenario?.metadata),
    };
    if (!run?.logReceivedAt) {
      return {
        ...base,
        status:
          session.status === ScenarioSessionStatus.ABANDONED
            ? 'abandoned'
            : 'pending',
        score: null,
        capped: false,
        capReason: null,
        safety: { asked: false, line: null },
        skills: [],
        transcript: [],
        coachNotes: [],
        durationS: null,
      };
    }
    const scored = labScore(run.report);
    const joined = !NO_LEARNER_REASONS.has(run.endReason ?? '');
    const transcript = (run.transcript ?? []).map((l) => ({
      seq: l.seq,
      t: l.t,
      speaker:
        l.speaker === 'player' ? ('you' as const) : ('character' as const),
      text: l.text,
    }));
    // A course assessment whose trainer withheld results: as for a Simulation,
    // no score and no evaluation, only the learner's own conversation.
    if (
      await this.sessions.isAssessmentResultHidden(
        session.id,
        userId,
        session.counselorId,
        session.trackItemProgressId ?? null,
      )
    ) {
      return {
        ...base,
        debrief: false,
        resultsHidden: true,
        status: joined ? 'ready' : 'abandoned',
        score: null,
        capped: false,
        capReason: null,
        safety: { asked: false, line: null },
        skills: [],
        transcript,
        coachNotes: [],
        durationS: run.durationS ?? null,
      };
    }
    return {
      ...base,
      status: joined ? 'ready' : 'abandoned',
      // The session's score is the learner's (it is what Courses read).
      score: typeof session.score === 'number' ? session.score : scored.score,
      capped: scored.capped,
      capReason: scored.capped
        ? `You didn't ask about safety in this call, so the score is capped at ${LAB_SAFETY_CAP}. Your levels would have scored ${scored.uncapped}.`
        : null,
      safety: { asked: scored.safetyAsked, line: scored.safetyLine },
      skills: scored.skills,
      transcript,
      // Only the coach's notes: never the character's inner state.
      coachNotes: (run.activity ?? [])
        .filter((e) => e.agent === 'coach' && e.kind === 'note')
        .map((e) => ({
          t: e.t,
          turn:
            typeof e.data?.turn === 'number' ? (e.data.turn as number) : null,
          text: e.text,
        })),
      durationS: run.durationS ?? null,
    };
  }

  /**
   * The worker's log for a counselor run arrived: score it from its report
   * and end the counselor's scenario session (progression, credits, events).
   */
  @OnEvent(ROLEPLAY_LAB_RUN_LOGGED, { async: true, promisify: true })
  async onRunLogged(payload: { runId: string }): Promise<void> {
    try {
      const run = await this.runs.findOne({ where: { id: payload.runId } });
      if (
        !run ||
        run.audience !== 'counselor' ||
        !run.scenarioSessionId ||
        !run.tenantId
      ) {
        return;
      }
      const scored = labScore(run.report);
      const durationS = Math.max(0, run.durationS ?? 0);
      const activeS = Math.max(
        0,
        durationS - pausedSeconds(run.activity, durationS),
      );
      const reason = run.endReason ?? '';
      const joined = !NO_LEARNER_REASONS.has(reason);
      // The debrief's input goes first, so the completion event finds it (never too short).
      if (joined) await this.sendToDebrief(run);
      const won = await this.sessions.finishLabRoleplaySession({
        scenarioSessionId: run.scenarioSessionId,
        tenantId: run.tenantId,
        score: scored.score,
        endedAt: run.endedAt ?? new Date(),
        activeMs: activeS * 1000,
        joined,
        technical: TECHNICAL_REASONS.has(reason),
        learnerTurns: countLabLearnerTurns(run.transcript),
        labResult: {
          runId: run.id,
          score: scored.score,
          uncapped: scored.uncapped,
          capped: scored.capped,
          safetyAsked: scored.safetyAsked,
          levels: scored.skills.map((s) => ({
            skill: s.skill,
            level: s.level,
          })),
        },
      });
      this.logger.info(
        `Roleplay Lab: counselor run ${run.id} ${won ? 'ended its session' : 'found its session already ended'} (score ${scored.score ?? 'none'}${scored.capped ? ', capped' : ''})`,
      );
    } catch (error) {
      this.logger.error(
        `Roleplay Lab: scoring counselor run ${payload.runId} failed: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Send the call to the debrief engine (decision 1): the transcript from the
   * run log, the language and the focus skills, through the debrief module's
   * entry point. Not when the roleplay's debrief is off (decision 4). Never
   * stops the session from ending: a failure is logged (no call text) and the
   * learner view then says the session was too short or not available.
   */
  async sendToDebrief(run: RoleplayLabRun): Promise<void> {
    if (!run.scenarioSessionId || !run.tenantId) return;
    try {
      const session = await this.scenarioSessions.findOne({
        where: { id: run.scenarioSessionId, tenantId: run.tenantId },
        select: ['id', 'scenarioId'],
      });
      if (!session) return;
      const scenario = await this.scenarios.findOne({
        where: { id: session.scenarioId },
        select: ['id', 'metadata'],
      });
      if (!labDebriefOn(scenario?.metadata)) return;
      const result = await this.debriefInput.submit(
        run.scenarioSessionId,
        run.tenantId,
        labDebriefInput({
          language: run.language,
          transcript: run.transcript,
          skills: await this.debriefSkills(run),
        }),
      );
      this.logger.info(
        `Roleplay Lab: counselor run ${run.id} sent to the debrief (${result.stored ? 'stored' : 'already sent'}, ${result.learnerTurns} counselor turns)`,
      );
    } catch (error) {
      this.logger.error(
        `Roleplay Lab: sending counselor run ${run.id} to the debrief failed: ${(error as Error).message}`,
      );
    }
  }

  /**
   * The call's focus skills with what good and poor look like: the skill
   * library's words from the worker's catalog, else (worker unreachable) the
   * words the call's own report carries.
   */
  private async debriefSkills(run: RoleplayLabRun): Promise<SuppliedSkill[]> {
    try {
      const roleplay = await this.lab.roleplay(run.roleplayId);
      const skills = labDebriefSkillsFromCatalog(
        roleplay.focusSkills ?? [],
        run.report,
      );
      if (skills.length) return skills;
    } catch (error) {
      this.logger.warn(
        `Roleplay Lab: focus skills for run ${run.id} read from its report (catalog unavailable: ${(error as Error).message})`,
      );
    }
    return labDebriefSkillsFromReport(run.report);
  }

  // -- internals ---------------------------------------------------------------

  private async requireReleased(
    scenarioId: number,
  ): Promise<{ scenario: Scenarios; release: RoleplayLabRelease }> {
    const [scenario, release] = await Promise.all([
      this.scenarios.findOne({ where: { id: scenarioId } }),
      this.releases.findOne({ where: { scenarioId } }),
    ]);
    if (
      !scenario ||
      scenario.engine !== ScenarioEngine.ROLEPLAY_LAB ||
      !release ||
      release.status !== 'released' ||
      scenario.status !== ScenarioStatus.ACTIVE
    ) {
      throw new NotFoundException('Simulation not found');
    }
    return { scenario, release };
  }

  /**
   * Who may open a Lab roleplay. Inside a course, path or case: that container
   * admits its own items, as for a Simulation, so the roleplay need not be
   * offered to the organization on its own (the course was). The container
   * must be this counselor's and hold this roleplay. Otherwise: offered to the
   * organization and visible to the counselor's group (or everyone).
   */
  private async assertMaySee(
    tenantId: string,
    scenarioId: number,
    userId: number,
    container: LabContainer,
  ): Promise<void> {
    if (hasContainer(container)) {
      if (!(await this.containerHolds(userId, scenarioId, container))) {
        throw new NotFoundException('Simulation not found');
      }
      return;
    }
    await this.assertOffered(tenantId, scenarioId);
    if (!(await this.visibleToCounselor(tenantId, scenarioId, userId))) {
      throw new NotFoundException('Simulation not found');
    }
  }

  /** Whether the counselor's course, path or case item is this roleplay. */
  private async containerHolds(
    userId: number,
    scenarioId: number,
    container: LabContainer,
  ): Promise<boolean> {
    const [sql, id] = container.trackItemProgressId
      ? [
          `SELECT 1 FROM track_item_progress p
             JOIN track_items i ON i.id = p."trackItemId" AND i."deletedAt" IS NULL
            WHERE p.id = $1::uuid AND p."userId" = $2 AND p."deletedAt" IS NULL
              AND i."scenarioId" = $3
            LIMIT 1`,
          container.trackItemProgressId,
        ]
      : container.caseSessionItemId
        ? [
            `SELECT 1 FROM case_session_items si
               JOIN case_items i ON i.id = si."caseItemId" AND i."deletedAt" IS NULL
              WHERE si.id = $1::uuid AND si."userId" = $2 AND si."deletedAt" IS NULL
                AND i."scenarioId" = $3
              LIMIT 1`,
            container.caseSessionItemId,
          ]
        : [
            `SELECT 1 FROM scenario_path_session_items si
               JOIN scenario_path_items i ON i.id = si."scenarioPathItemId" AND i."deletedAt" IS NULL
              WHERE si.id = $1::uuid AND si."userId" = $2 AND si."deletedAt" IS NULL
                AND i."scenarioId" = $3
              LIMIT 1`,
            container.scenarioPathSessionItemId,
          ];
    if (!id || !UUID_PATTERN.test(id)) return false;
    const rows: unknown[] = await this.scenarioSessions.query(sql, [
      id,
      userId,
      scenarioId,
    ]);
    return rows.length > 0;
  }

  private async assertOffered(
    tenantId: string,
    scenarioId: number,
  ): Promise<void> {
    const offered = await this.scenarioTenants.findOne({
      where: { tenantId, scenarioId },
    });
    if (!offered) throw new NotFoundException('Simulation not found');
  }

  /**
   * Decision 5: picked groups decide (a counselor in one of them sees it);
   * with no groups, only an "everyone" row lets anyone see it.
   */
  async visibleToCounselor(
    tenantId: string,
    scenarioId: number,
    userId: number,
  ): Promise<boolean> {
    const restricted = await this.restrictions.count({
      where: { tenantId, scenarioId },
    });
    if (restricted > 0) {
      return this.cohortVisibility.canAccess({
        contentType: CohortContentType.SCENARIO,
        contentId: String(scenarioId),
        tenantId,
        userId,
      });
    }
    const everyone = await this.audiences.count({
      where: { tenantId, scenarioId },
    });
    return everyone > 0;
  }
}

function requireTenant(): string {
  const tenantId = ExecutionManager.getTenantId();
  if (!tenantId) throw new BadRequestException('Tenant ID is required');
  return tenantId;
}

function briefOf(
  scenario: Scenarios,
  release: RoleplayLabRelease,
  digest: LabRoleplayDigest | null | undefined,
): LabRoleplayBrief {
  return {
    scenarioId: scenario.id,
    code: release.roleplayCode,
    title: digest?.title ?? scenario.title ?? '',
    summary: digest?.summary ?? scenario.description ?? '',
    setting: digest?.setting ?? 'phone',
    focusSkills: digest?.focusSkills ?? [],
    playState: playStateOf(digest),
    portrait: !!digest?.portrait,
    coach: { onAtStart: true },
  };
}
