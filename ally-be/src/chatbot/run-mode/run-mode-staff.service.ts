import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  ChangeActor,
  ChangeArea,
  ChangeOrigin,
} from '../../assistant-copilot/enum/assistant-copilot.enum';
import {
  ASSISTANT_CHANGE,
  type AssistantChangeInput,
} from '../../assistant-copilot/type/change-event.type';
import { Chatbot } from '../entity/chatbot.entity';
import {
  forcedRunMode,
  ownRunMode,
  runModeOf,
  type RunMode,
  type RunModeForced,
} from './run-mode';

export interface StaffRunModeView {
  chatbotId: string;
  /** The mode the bot runs in now. */
  mode: RunMode;
  /** Its builder's own mode. */
  own: RunMode;
  /** What Ally forced, if anything. */
  forced: RunModeForced | null;
}

// COPY: needs approval
const NAMES: Record<RunMode, string> = {
  normal: 'normal',
  scripted_only: 'scripted only',
  safety_only: 'safety only',
};

/**
 * Good Bots phase 5: Ally staff force a good bot into a safer run mode, or lift it. Applies at
 * once on every channel; its builder sees why in the History and can't make it less safe.
 */
@Injectable()
export class RunModeStaffService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Optional() private readonly emitter?: EventEmitter2,
  ) {}

  async view(chatbotId: string): Promise<StaffRunModeView> {
    return this.viewOf(chatbotId, await this.settingsOf(chatbotId));
  }

  /** Force `mode` (scripted or safety only) with a reason, or lift it with null. */
  async force(
    chatbotId: string,
    mode: Exclude<RunMode, 'normal'> | null,
    reason: string,
    staffUserId: number,
  ): Promise<StaffRunModeView> {
    const before = await this.settingsOf(chatbotId);
    const forced: RunModeForced | null = mode
      ? {
          mode,
          reason: reason.trim(),
          by: staffUserId,
          at: new Date().toISOString(),
        }
      : null;
    await this.dataSource.query(
      forced
        ? `UPDATE chatbots SET settings = jsonb_set(COALESCE(settings, '{}'::jsonb), '{runModeForced}', $2::jsonb) WHERE id = $1`
        : `UPDATE chatbots SET settings = COALESCE(settings, '{}'::jsonb) - 'runModeForced' WHERE id = $1`,
      forced ? [chatbotId, JSON.stringify(forced)] : [chatbotId],
    );
    const after = { ...(before ?? {}), runModeForced: forced };
    this.tell(chatbotId, forcedRunMode(before), forced, reason.trim());
    return this.viewOf(chatbotId, after);
  }

  private async settingsOf(
    chatbotId: string,
  ): Promise<Chatbot['settings'] | null> {
    const rows: { settings: Chatbot['settings'] | null }[] =
      await this.dataSource.query(
        `SELECT settings FROM chatbots WHERE id = $1`,
        [chatbotId],
      );
    if (!rows.length) {
      throw new NotFoundException({
        errorCode: 'chatbot_not_found',
        message: 'No good bot with that id.',
      });
    }
    return rows[0].settings ?? null;
  }

  private viewOf(
    chatbotId: string,
    settings: Chatbot['settings'] | null,
  ): StaffRunModeView {
    return {
      chatbotId,
      mode: runModeOf(settings),
      own: ownRunMode(settings),
      forced: forcedRunMode(settings),
    };
  }

  /** The builder's History says what Ally did and why. */
  private tell(
    chatbotId: string,
    before: RunModeForced | null,
    after: RunModeForced | null,
    reason: string,
  ) {
    // COPY: needs approval
    const summary = after
      ? `Ally set this good bot to ${NAMES[after.mode]}: ${reason}`
      : `Ally lifted the ${NAMES[before?.mode ?? 'safety_only']} mode it had set${reason ? `: ${reason}` : '.'}`;
    const input: AssistantChangeInput = {
      chatbotId,
      area: ChangeArea.ACTIVITY,
      origin: ChangeOrigin.SYSTEM,
      actor: ChangeActor.SYSTEM,
      userId: null,
      field: 'run_mode_forced',
      label: 'Run mode set by Ally',
      summary,
      detail: {
        kind: 'run_mode_forced',
        before: before?.mode ?? null,
        after: after?.mode ?? null,
      },
    };
    this.emitter?.emit(ASSISTANT_CHANGE, input);
  }
}
