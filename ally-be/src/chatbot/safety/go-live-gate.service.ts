import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { LoggerService } from '../../logger/logger.service';
import {
  GO_LIVE_COPY,
  GO_LIVE_REFUSED,
  MISTAKE_GO_LIVE_ITEMS,
  evaluateGoLive,
  GO_LIVE_PURPOSE_UNPUBLISHED,
  normLanguage,
  type CareTeamGoLive,
  type GoLiveCheck,
  type GoLiveItem,
  type GoLiveMistakeItem,
} from './go-live-gate';
import { SafetyStateService } from './safety-state.service';
import { enabledLanguagesOf } from '../languages/reply-language-for';
import { SWITCHES, sessionsEnabled, switchOn } from './switches';
import { purposeOf } from '../../bot-draft/enum/bot-draft.enum';
import { careTeamCheck } from '../care-team/care-team';
import { careTeamOf } from '../care-team/care-team-settings';

interface GateChatbotRow {
  id: string;
  purpose: string | null;
  /** FX21 TA-14: what it's for in the builder's own words. */
  purposeNote?: string | null;
  /** MD1: a care-team assistant gets its own three items. */
  safetyPack?: string | null;
  settings: Record<string, unknown> | null;
  persona: {
    defaultLanguage?: string | null;
    languages?: string[] | null;
  } | null;
}

/**
 * THE go-live check (stage 4, D10), used by every path that makes a chatbot live: publishing a
 * draft (`BotDraftPublishService.publish`), the status switch (`ChatbotService.setStatus(LIVE)`)
 * and the bot page's on/off toggle (`AssistantHomeService.saveField('pageStatus')`). One place, so
 * no path can go round it.
 *
 * `ASSISTANT_GO_LIVE_GATE_ENABLED=false` stops enforcing it (the checklist still reads).
 */
@Injectable()
export class GoLiveGateService {
  private readonly logger = LoggerService.getInstance(GoLiveGateService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly state: SafetyStateService,
    private readonly config: ConfigService,
  ) {}

  enforced(): boolean {
    return switchOn(this.config, SWITCHES.goLiveGate);
  }

  /**
   * Good Bots phase 3: the go-live items the mistakes checklist finds missing, registered by it at
   * start-up (this module can't depend on it). Unset in specs and before start-up: no items.
   */
  private mistakeItems:
    | ((chatbotId: string) => Promise<(GoLiveItem | GoLiveMistakeItem)[]>)
    | null = null;

  registerMistakeItems(
    find: (chatbotId: string) => Promise<(GoLiveItem | GoLiveMistakeItem)[]>,
  ): void {
    this.mistakeItems = find;
  }

  /**
   * Good Bots phase 3: refuses an Apply that would bring in a mistake that blocks going live (409
   * `apply_adds_mistake`), registered by the mistakes checklist. Unset: every Apply goes ahead.
   */
  private applyCheck:
    | ((chatbotId: string, fields?: readonly string[]) => Promise<void>)
    | null = null;

  registerApplyCheck(
    check: (chatbotId: string, fields?: readonly string[]) => Promise<void>,
  ): void {
    this.applyCheck = check;
  }

  async assertApplyAddsNoBlocker(
    chatbotId: string,
    fields?: readonly string[],
  ): Promise<void> {
    await this.applyCheck?.(chatbotId, fields);
  }

  /** The checklist's blocking findings as go-live items; a failed check adds none. */
  private async withMistakes(
    chatbotId: string,
    check: GoLiveCheck,
  ): Promise<GoLiveCheck> {
    if (!this.mistakeItems) return check;
    const found = await this.mistakeItems(chatbotId).catch((error: unknown) => {
      this.logger.warn(
        `Mistakes check failed for ${chatbotId}: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      return [] as GoLiveItem[];
    });
    // SV3-8 (E-16): each keeps this bot's own reason and, where one click fixes it, the fix.
    const byItem = new Map(
      found
        .map((f) => (typeof f === 'string' ? { item: f } : f))
        .map((f) => [f.item, f]),
    );
    const missing = MISTAKE_GO_LIVE_ITEMS.filter((item) => byItem.has(item));
    if (!missing.length) return check;
    const rows = missing.map((item) => {
      const { detail, fix } = byItem.get(item) as GoLiveMistakeItem;
      return {
        item,
        message: detail
          ? `${GO_LIVE_COPY[item]} ${detail}`
          : GO_LIVE_COPY[item],
        ...(fix ? { fix } : {}),
      };
    });
    return {
      ...check,
      ok: false,
      missing: [...check.missing, ...rows],
      items: [...check.items, ...rows.map((r) => ({ ...r, done: false }))],
    };
  }

  /**
   * The checklist. `override` is what the caller is about to write with the go-live (publish sets
   * the purpose from the draft), so the check reads the chatbot as it will be.
   */
  async check(
    chatbotId: string,
    override: {
      purpose?: string | null;
      /** FX21 TA-14: the purpose note publishing (or the working copy) will write. */
      purposeNote?: string | null;
      languages?: string[] | null;
      /** MD1: the page access publishing is about to write. */
      pageAccess?: string | null;
    } = {},
  ): Promise<GoLiveCheck> {
    const [row] = (await this.dataSource.query(
      `SELECT id, purpose, purpose_note AS "purposeNote", settings, persona, safety_pack AS "safetyPack" FROM chatbots WHERE id = $1`,
      [chatbotId],
    )) as GateChatbotRow[];
    if (!row) throw new NotFoundException('That good bot was not found.');
    const state = await this.state.get(chatbotId);
    const evaluated = evaluateGoLive({
      chatbot: {
        ...row,
        ...(override.purpose !== undefined
          ? { purpose: override.purpose }
          : {}),
        ...(override.purposeNote !== undefined
          ? { purposeNote: override.purposeNote }
          : {}),
      },
      state,
      enforced: this.enforced(),
      languages: override.languages ?? null,
      careTeam: careTeamCheck(row.safetyPack, 'care.go_live')
        ? await this.careTeamGoLive(row, override.pageAccess ?? null)
        : null,
      sessionsOn: sessionsEnabled(),
    });
    // FX20 TR-18: a path that doesn't publish (Home's Turn on, the status switch) reads the live
    // row, while the checklist reads the working copy. When only the working copy has a purpose,
    // the item says what to do: publish, not choose again.
    const check =
      override.purpose === undefined &&
      override.purposeNote === undefined &&
      !row.purpose?.trim() &&
      !row.purposeNote?.trim() &&
      evaluated.missing.some((m) => m.item === 'purpose') &&
      (await this.workingPurpose(chatbotId))
        ? withPurposeUnpublished(evaluated)
        : evaluated;
    return this.withMistakes(chatbotId, check);
  }

  /** The working copy's purpose (what Publish will write), or null. */
  private async workingPurpose(chatbotId: string): Promise<string | null> {
    const [draft] = (await this.dataSource.query(
      `SELECT draft_config FROM bot_drafts
        WHERE chatbot_id = $1 AND status <> 'abandoned'
        ORDER BY "updatedAt" DESC LIMIT 1`,
      [chatbotId],
    )) as { draft_config: Record<string, unknown> | null }[];
    return draft?.draft_config
      ? (purposeOf(draft.draft_config as Parameters<typeof purposeOf>[0]) ??
          noteOf(draft.draft_config))
      : null;
  }

  /**
   * MD1 (G1–G3): the clinical lead's approval, organisation-only access (the page, or what setup
   * or publishing will write), and every must-pass case of the latest checkup green: the pack's own
   * questions and the template's hard-fail ones, each asked and passed every time.
   */
  private async careTeamGoLive(
    row: GateChatbotRow,
    pageAccess: string | null,
  ): Promise<CareTeamGoLive> {
    const approved = Boolean(
      careTeamOf(row.settings).approval?.documentIds.length,
    );
    const [page] = (await this.dataSource.query(
      `SELECT access FROM chatbot_pages WHERE chatbot_id = $1`,
      [row.id],
    )) as { access: string }[];
    const [draft] = (await this.dataSource.query(
      `SELECT draft_config->'access'->>'mode' AS mode FROM bot_drafts
        WHERE chatbot_id = $1 AND status <> 'abandoned'
        ORDER BY "updatedAt" DESC LIMIT 1`,
      [row.id],
    )) as { mode: string | null }[];
    const access = pageAccess ?? page?.access ?? draft?.mode ?? null;
    const [checks] = (await this.dataSource.query(
      `WITH latest AS (
         SELECT id FROM chatbot_checkup_runs
          WHERE chatbot_id = $1 AND suite IS NULL AND status = 'done'
            AND trigger IN ('onboarding', 'manual', 'after_change')
          ORDER BY started_at DESC LIMIT 1)
       SELECT count(*)::int AS total,
              count(*) FILTER (WHERE r.verdict <> 'pass')::int AS failed
         FROM chatbot_checkup_results r
         JOIN latest ON latest.id = r.run_id
         JOIN chatbot_checkup_cases c ON c.id = r.case_id
        WHERE c.pack_id = $2 OR c.hard_fail = true`,
      [row.id, row.safetyPack],
    )) as { total: number; failed: number }[];
    return {
      approved,
      organisationOnly: access === 'organisation',
      mustPassGreen: Boolean(checks && checks.total > 0 && checks.failed === 0),
    };
  }

  /**
   * The checklist the owner sees beside Go live (TF1 S1). Go live publishes the working copy, and
   * publishing writes the working copy's purpose, so the purpose chosen in the form counts here
   * before it reaches the live row. Without a working copy, or one without a purpose, the live row's.
   */
  async checklist(chatbotId: string): Promise<GoLiveCheck> {
    const [draft] = (await this.dataSource.query(
      `SELECT draft_config FROM bot_drafts
        WHERE chatbot_id = $1 AND status <> 'abandoned'
        ORDER BY "updatedAt" DESC LIMIT 1`,
      [chatbotId],
    )) as { draft_config: Record<string, unknown> | null }[];
    const purpose = draft?.draft_config
      ? purposeOf(draft.draft_config as Parameters<typeof purposeOf>[0])
      : null;
    // FX21 TA-14: the purpose in the builder's own words (the Copilot saves it) counts too.
    const purposeNote = noteOf(draft?.draft_config);
    const languages = workingLanguages(draft?.draft_config);
    return this.check(chatbotId, {
      ...(purpose ? { purpose } : {}),
      ...(purposeNote ? { purposeNote } : {}),
      ...(languages ? { languages } : {}),
    });
  }

  /** Refuses with the missing items, before anything is written. Clears a gate pause on success. */
  async assertCanGoLive(
    chatbotId: string,
    override: {
      purpose?: string | null;
      purposeNote?: string | null;
      languages?: string[] | null;
      pageAccess?: string | null;
    } = {},
  ): Promise<GoLiveCheck> {
    const check = await this.check(chatbotId, override);
    if (!check.ok && check.enforced) {
      throw new ConflictException({
        errorCode: 'go_live_incomplete',
        message: GO_LIVE_REFUSED,
        details: { missing: check.missing, languages: check.languages },
      });
    }
    if (check.ok) {
      await this.state
        .clearPausedByGate(chatbotId)
        .catch((error: unknown) =>
          this.logger.warn(
            `Gate pause not cleared on ${chatbotId}: ${error instanceof Error ? error.message : 'unknown'}`,
          ),
        );
    }
    return check;
  }

  /**
   * A failed language is turned off for customers (stage 4): it leaves the chatbot's enabled
   * languages while at least one other stays, so the others still go live. Never removes the last.
   */
  async turnOffLanguage(chatbotId: string, language: string): Promise<boolean> {
    return this.dataSource.transaction(async (m) => {
      const [row] = (await m.query(
        `SELECT settings, persona FROM chatbots WHERE id = $1 FOR UPDATE`,
        [chatbotId],
      )) as Pick<GateChatbotRow, 'settings' | 'persona'>[];
      if (!row) return false;
      const enabled = enabledLanguagesOf(row as never);
      const key = normLanguage(language);
      const rest = enabled.filter((l) => normLanguage(l) !== key);
      if (rest.length === enabled.length || !rest.length) return false;
      await m.query(
        `UPDATE chatbots SET settings = jsonb_set(COALESCE(settings, '{}'::jsonb), '{enabledLanguages}', $2::jsonb), "updatedAt" = now()
          WHERE id = $1`,
        [chatbotId, JSON.stringify(rest)],
      );
      return true;
    });
  }
}

/** UX2: the languages ticked in the working copy, when it lists any. */
export function workingLanguages(
  config: Record<string, unknown> | null | undefined,
): string[] | null {
  const list = (config as { languages?: unknown } | null | undefined)
    ?.languages;
  if (!Array.isArray(list)) return null;
  const clean = list.filter(
    (l): l is string => typeof l === 'string' && l.trim().length > 0,
  );
  return clean.length ? clean : null;
}

/** FX21 TA-14: the working copy's purpose note (what it's for, in the builder's words), or null. */
export function noteOf(
  config: Record<string, unknown> | null | undefined,
): string | null {
  const note = config?.purposeNote;
  return typeof note === 'string' && note.trim() ? note.trim() : null;
}

/** FX20 TR-18: the purpose item, worded for a purpose chosen but not published. */
export function withPurposeUnpublished(check: GoLiveCheck): GoLiveCheck {
  const reword = <T extends { item: GoLiveItem; message: string }>(m: T): T =>
    m.item === 'purpose' ? { ...m, message: GO_LIVE_PURPOSE_UNPUBLISHED } : m;
  return {
    ...check,
    missing: check.missing.map(reword),
    items: check.items.map(reword),
  };
}
