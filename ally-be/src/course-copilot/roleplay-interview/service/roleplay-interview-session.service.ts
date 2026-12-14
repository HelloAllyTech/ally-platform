import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { In, IsNull, Not } from 'typeorm';
import { RoleplayInterviewSession } from '../../entity/roleplay-interview-session.entity';
import { RoleplayInterviewMessage } from '../../entity/roleplay-interview-message.entity';
import {
  RoleplayInterviewMessageRepository,
  RoleplayInterviewSessionRepository,
} from '../repository/roleplay-interview.repository';
import {
  RoleplayInterviewGeneration,
  RoleplayInterviewMessageRole,
  RoleplayInterviewMessageView,
  RoleplayInterviewSessionView,
  RoleplayInterviewStatus,
} from '../type/roleplay-interview.type';
import { RoleplayInterviewCharacterService } from './roleplay-interview-character.service';
import {
  composeGeneration,
  stillNeeded,
} from '../util/roleplay-interview-brief.util';
import {
  applyPlanStateEdits,
  describePlanStateEdit,
  PlanStateEdit,
} from '../util/roleplay-plan-state-edit.util';

/**
 * Session lifecycle and the non-streaming REST around it. The streamed turn
 * is RoleplayInterviewOrchestratorService's. A session is private to the
 * trainer who started it.
 */
@Injectable()
export class RoleplayInterviewSessionService {
  constructor(
    private readonly sessionRepository: RoleplayInterviewSessionRepository,
    private readonly messageRepository: RoleplayInterviewMessageRepository,
    private readonly characterService: RoleplayInterviewCharacterService,
  ) {}

  /** The caller's open interview for this roleplay (or unsaved one), else a new one. */
  async createOrResume(
    userId: number,
    tenantId: string | null,
    scenarioId?: number | null,
  ): Promise<RoleplayInterviewSessionView> {
    // A saved roleplay reopens its own interview, finished or not. A roleplay not saved yet only
    // picks up an interview still in progress: an approved one has already built its roleplay,
    // and handing it to the next new roleplay would show someone else's finished plan.
    const existing = await this.sessionRepository.findOne({
      where: {
        createdBy: userId,
        scenarioId: scenarioId ? scenarioId : IsNull(),
        status: scenarioId
          ? Not(RoleplayInterviewStatus.ABANDONED)
          : In([
              RoleplayInterviewStatus.INTERVIEWING,
              RoleplayInterviewStatus.PLAN_READY,
            ]),
      },
      order: { updatedAt: 'DESC' },
    });
    if (existing) return this.view(existing);
    const created = await this.sessionRepository.save(
      this.sessionRepository.create({
        createdBy: userId,
        tenantId: tenantId ?? null,
        scenarioId: scenarioId ?? null,
        status: RoleplayInterviewStatus.INTERVIEWING,
        brief: {},
        plan: null,
        planVersion: 0,
      }),
    );
    return this.view(created);
  }

  async getSession(
    sessionId: string,
    userId: number,
  ): Promise<RoleplayInterviewSession> {
    const session = await this.sessionRepository.findOne({
      where: { id: sessionId },
    });
    if (!session) {
      throw new NotFoundException('Roleplay interview session not found');
    }
    if (session.createdBy !== userId) {
      throw new ForbiddenException('Not your roleplay interview');
    }
    return session;
  }

  view(session: RoleplayInterviewSession): RoleplayInterviewSessionView {
    return {
      id: session.id,
      status: session.status,
      brief: session.brief ?? {},
      stillNeeded: stillNeeded(session.brief),
      plan: session.plan ?? null,
      planVersion: session.planVersion ?? 0,
      scenarioId: session.scenarioId ?? null,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
    };
  }

  messageView(message: RoleplayInterviewMessage): RoleplayInterviewMessageView {
    const meta = message.metadata ?? {};
    if (message.role === RoleplayInterviewMessageRole.USER) {
      return {
        seq: message.seq,
        role: message.role,
        content: meta.displayText ?? message.content ?? null,
      };
    }
    return {
      seq: message.seq,
      role: message.role,
      content: message.content ?? null,
      ...(Array.isArray(meta.questions) && meta.questions.length
        ? { questions: meta.questions }
        : {}),
      ...(meta.receipt ? { receipt: meta.receipt } : {}),
      ...(meta.plan ? { plan: meta.plan } : {}),
      ...(meta.errorMessage ? { error: meta.errorMessage } : {}),
    };
  }

  async getWithMessages(
    sessionId: string,
    userId: number,
  ): Promise<{
    session: RoleplayInterviewSessionView;
    messages: RoleplayInterviewMessageView[];
  }> {
    const session = await this.getSession(sessionId, userId);
    const messages = await this.messageRepository.listBySession(sessionId);
    return {
      session: this.view(session),
      messages: messages.map((message) => this.messageView(message)),
    };
  }

  /**
   * Approve the plan the trainer is looking at. 409 when there is no plan,
   * when it is not the latest version, or when the brief changed since it was
   * drafted (the session went back to INTERVIEWING). Re-approving the
   * approved version is allowed: the web may retry.
   */
  async approve(
    sessionId: string,
    userId: number,
    planVersion: number,
  ): Promise<{
    session: RoleplayInterviewSessionView;
    generation: RoleplayInterviewGeneration;
  }> {
    const session = await this.getSession(sessionId, userId);
    if (!session.plan) {
      throw new ConflictException('There is no plan to approve yet.');
    }
    if (planVersion !== session.planVersion) {
      throw new ConflictException(
        `This plan is out of date: the latest is version ${session.planVersion}.`,
      );
    }
    if (
      session.status !== RoleplayInterviewStatus.PLAN_READY &&
      session.status !== RoleplayInterviewStatus.APPROVED
    ) {
      throw new ConflictException(
        'The brief changed since this plan was drafted. Ask for an updated plan.',
      );
    }
    if (session.status !== RoleplayInterviewStatus.APPROVED) {
      session.status = RoleplayInterviewStatus.APPROVED;
      session.approvedAt = new Date();
      await this.sessionRepository.save(session);
    }
    return {
      session: this.view(session),
      generation: composeGeneration(session.brief ?? {}, session.plan),
    };
  }

  /**
   * The trainer's own edit of the plan's states on the plan card. Held to the ladder rules (400
   * with every problem, in plain words, when it breaks one); 409 when the plan is not the latest
   * or is already approved. Saves the edited plan as a new version, ready to approve — also when
   * the chat had marked the plan out of date — and writes the change into the chat, where the
   * agent reads it on the next turn.
   */
  async editPlanStates(
    sessionId: string,
    userId: number,
    planVersion: number,
    states: PlanStateEdit[],
  ): Promise<{
    session: RoleplayInterviewSessionView;
    message: RoleplayInterviewMessageView;
  }> {
    const session = await this.getSession(sessionId, userId);
    if (!session.plan) {
      throw new ConflictException('There is no plan to edit yet.');
    }
    if (planVersion !== session.planVersion) {
      throw new ConflictException(
        `This plan is out of date: the latest is version ${session.planVersion}.`,
      );
    }
    if (
      session.status !== RoleplayInterviewStatus.PLAN_READY &&
      session.status !== RoleplayInterviewStatus.INTERVIEWING
    ) {
      throw new ConflictException(
        'This plan is already approved. Edit the states in Studio instead.',
      );
    }
    const result = applyPlanStateEdits(session.plan, states);
    if (!result.ok) {
      throw new BadRequestException({
        message: 'These states break the plan rules.',
        errors: result.errors,
      });
    }
    const version = (session.planVersion ?? 0) + 1;
    const plan = { ...result.plan, version };
    session.plan = plan;
    session.planVersion = version;
    session.status = RoleplayInterviewStatus.PLAN_READY;
    await this.sessionRepository.save(session);
    const message = await this.messageRepository.appendMessage(sessionId, {
      role: RoleplayInterviewMessageRole.ASSISTANT,
      content: describePlanStateEdit(plan, result.movedMoments),
      metadata: { plan, stateEdit: true },
      createdBy: userId,
    });
    return { session: this.view(session), message: this.messageView(message) };
  }

  /** Link the session to the roleplay the trainer saved. */
  async linkScenario(
    sessionId: string,
    userId: number,
    scenarioId: number,
  ): Promise<RoleplayInterviewSessionView> {
    const session = await this.getSession(sessionId, userId);
    session.scenarioId = scenarioId;
    return this.view(await this.sessionRepository.save(session));
  }

  /**
   * The roleplay's new character into the Character Library (see
   * RoleplayInterviewCharacterService): made once the roleplay is generated, brought up to date
   * after a change to the character. Only for an approved plan; the view's brief.savedCharacter
   * names the library character.
   */
  async saveCharacter(
    sessionId: string,
    userId: number,
    values: Record<string, unknown>,
  ): Promise<RoleplayInterviewSessionView> {
    const session = await this.getSession(sessionId, userId);
    if (session.status !== RoleplayInterviewStatus.APPROVED) {
      throw new ConflictException(
        'The character is added to the library once the plan is approved.',
      );
    }
    const saved = await this.characterService.saveCharacter(session, values);
    if (!saved) return this.view(session);
    session.brief = { ...(session.brief ?? {}), savedCharacter: saved };
    return this.view(await this.sessionRepository.save(session));
  }

  /** Start over: the session stops being resumed. Idempotent. */
  async abandon(
    sessionId: string,
    userId: number,
  ): Promise<RoleplayInterviewSessionView> {
    const session = await this.getSession(sessionId, userId);
    if (session.status !== RoleplayInterviewStatus.ABANDONED) {
      session.status = RoleplayInterviewStatus.ABANDONED;
      await this.sessionRepository.save(session);
    }
    return this.view(session);
  }
}
