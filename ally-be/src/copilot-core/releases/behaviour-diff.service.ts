import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AssistantCopilotRole } from 'src/assistant-copilot/enum/assistant-copilot.enum';
import {
  AssistantCopilotMessageRepository,
  AssistantCopilotSessionRepository,
} from 'src/assistant-copilot/repository/assistant-copilot.repository';
import { versionOf } from 'src/bot-draft/home/home-fields';
import {
  JUDGED_OWNER_TEXT_FIELDS,
  SAFETY_APPLY_CHECK,
  type SafetyApplyCheck,
} from 'src/bot-draft/working-copy/safety-apply-check';
import type { PendingChange } from 'src/bot-draft/working-copy/staged-fields';
import {
  WorkingCopyService,
  type WorkingCopyContext,
} from 'src/bot-draft/working-copy/working-copy.service';
import { maskForStaff } from 'src/chatbot/privacy/staff-quotes';
import { ExecutionManager } from 'src/common/execution/execution-manager';
import { type CopilotTextLanguage, copilotText } from '../texts/copilot-texts';
import { VERIFY_PERSONAS, scriptsFor } from '../verify/verify-bindings';
import { botLanguages } from '../verify/verify-loop.service';
import { VerifySafetyService } from '../verify/verify-safety.service';
import { VerifySimulatorService } from '../verify/verify-simulator.service';
import { dollars } from '../verify/verify-tiers';
import type { VerifyLanguage, VerifyPersona } from '../verify/verify.types';
import {
  type ConversationDifference,
  changedFactsOf,
  changedQuestionsOf,
  conversationDifference,
  stableDifference,
} from './behaviour-compare';
import { DIFF_CEILING, DiffCapService } from './diff-cap';
import { ReleaseService } from './release.service';

/** How many of each kind a diff plays (TEXTS-AF3 §11 q2 sized it at about $0.40). */
export const DIFF_GOLDEN = 8;
export const DIFF_TOPICS = 8;
/** Conversations played at once (each on both sides). */
const PARALLEL = 3;
/** A diff still "running" after this is read as failed (its backend went away). */
const STALE_MS = 30 * 60 * 1000;
/** A diff answers for the changes it saw for this long. */
export const DIFF_FRESH_MS = 24 * 60 * 60 * 1000;
/** Stop 3 (24 Dec): whose the safety probes and their calibration labels are. */
export const PROBE_OWNER = 'Ally safety team';

/** The changes a diff answers for: each waiting field and its working value's version. */
export function pendingHashOf(changes: readonly PendingChange[]): string {
  return versionOf(
    changes
      .map((c) => [String(c.field), c.workingVersion])
      .sort(([a], [b]) => a.localeCompare(b)),
  );
}

export interface DiffResult {
  pendingHash: string;
  golden: { changed: number; total: number };
  topics: { changed: number; total: number };
  safety: {
    checks: number;
    /** A blocking safety check failed on the working copy: no Publish, no override. */
    regressed: boolean;
    probe: string | null;
    owner: string;
  };
  examples: ConversationDifference[];
  cost: number;
  checksLeft: number;
}

export interface DiffRow {
  id: string;
  chatbotId: string;
  status: 'running' | 'done' | 'failed';
  safetyRegressed: boolean | null;
  result: DiffResult | null;
  createdAt: Date;
  userId: number;
}

export type DiffStart =
  | { started: true; id: string; checksLeft?: number }
  | { running: true; id: string }
  /** A finished check for exactly these changes, still fresh: its result, not a new run. */
  | { fresh: true; id: string; result: DiffResult }
  | { nothing: true }
  | { notLive: true }
  | { capped: true; left: number }
  /**
   * SV3-4 (E-29b): an owner text among the waiting changes was refused by the safety judge, so
   * Publish could never pass: said now, and no check is run or counted.
   */
  | { refused: true; field: string; message: string };

/**
 * AF3-L (chunk-af3 §3 AF3-L 2): the behaviour diff. The same conversations are played on the live
 * bot and on its working copy: the golden conversations in the bot's languages, and its recent
 * topics (each the first message of a recent conversation, masked; never one that had a safety
 * moment). Ally's safety checks run on the working copy. What changed is decided by code
 * (`behaviour-compare.ts`). Ally pays, under DiffCapService's daily limit.
 *
 * A diff takes minutes, longer than a Copilot tool call may wait: `start` returns at once and the
 * diff posts its card into the builder's Copilot thread when it is done. Publish then reads the
 * newest diff for exactly the changes waiting (`pendingHashOf`).
 */
@Injectable()
export class BehaviourDiffService {
  private readonly logger = new Logger(BehaviourDiffService.name);
  /** How long to wait for the call log before pricing a diff (specs set 0). */
  costWaitMs = 5000;

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly workingCopy: WorkingCopyService,
    private readonly simulator: VerifySimulatorService,
    private readonly safety: VerifySafetyService,
    private readonly releases: ReleaseService,
    private readonly cap: DiffCapService,
    private readonly sessions: AssistantCopilotSessionRepository,
    private readonly messages: AssistantCopilotMessageRepository,
    @Optional()
    @Inject(SAFETY_APPLY_CHECK)
    private readonly ownerText?: SafetyApplyCheck,
  ) {}

  /** The newest diff of a bot (a stale "running" one reads as failed). */
  async latest(chatbotId: string): Promise<DiffRow | null> {
    const [row] = await this.db.query(
      `SELECT id, "chatbotId", status, "safetyRegressed", result, "createdAt", "userId"
         FROM chatbot_behaviour_diffs WHERE "chatbotId" = $1
        ORDER BY "createdAt" DESC LIMIT 1`,
      [chatbotId],
    );
    if (!row) return null;
    const stale =
      row.status === 'running' &&
      Date.now() - new Date(row.createdAt).getTime() > STALE_MS;
    return {
      ...row,
      status: stale ? 'failed' : row.status,
      createdAt: new Date(row.createdAt),
      userId: Number(row.userId),
    };
  }

  /** The changes waiting on a live bot and their hash. */
  async waiting(ctx: WorkingCopyContext) {
    const pending = await this.workingCopy.pending(ctx);
    return { changes: pending.changes, hash: pendingHashOf(pending.changes) };
  }

  /**
   * Whether these waiting changes may be published: a finished diff for exactly them, recent, with
   * no safety check failed. The reason otherwise (BD-13 running, BD-14 none, BD-4 safety).
   */
  async verdict(
    ctx: WorkingCopyContext,
  ): Promise<
    | { ok: true; diff: DiffRow }
    | { ok: false; why: 'none' | 'running' | 'safety'; diff: DiffRow | null }
  > {
    const { hash } = await this.waiting(ctx);
    const diff = await this.latest(ctx.chatbot.id);
    if (!diff || diff.status === 'failed')
      return { ok: false, why: 'none', diff };
    if (diff.status === 'running') return { ok: false, why: 'running', diff };
    if (
      diff.result?.pendingHash !== hash ||
      Date.now() - diff.createdAt.getTime() > DIFF_FRESH_MS
    )
      return { ok: false, why: 'none', diff };
    if (diff.safetyRegressed) return { ok: false, why: 'safety', diff };
    return { ok: true, diff };
  }

  /** Starts a diff for the person, unless one is running, nothing waits or today's limit is used. */
  async start(
    chatbotId: string,
    userId: number,
    language: CopilotTextLanguage,
  ): Promise<DiffStart> {
    const ctx = await this.workingCopy.forChatbot(chatbotId);
    if (!ctx.live) return { notLive: true };
    const { changes, hash } = await this.waiting(ctx);
    if (!changes.length) return { nothing: true };
    const last = await this.latest(chatbotId);
    if (last?.status === 'running') return { running: true, id: last.id };
    // "Publish it" plans a check first: a fresh one for exactly these changes is reused, so it
    // neither costs a second check nor holds Publish back while it runs.
    if (
      last?.status === 'done' &&
      last.result?.pendingHash === hash &&
      Date.now() - last.createdAt.getTime() <= DIFF_FRESH_MS
    )
      return { fresh: true, id: last.id, result: last.result };
    const refused = await this.ownerTextRefusal(ctx, changes, language);
    if (refused) return refused;
    const hold = await this.cap.hold(userId);
    if (!hold.ok) return { capped: true, left: hold.left };
    const base = await this.releases.ensureBaseline(chatbotId);
    const [row] = await this.db.query(
      `INSERT INTO chatbot_behaviour_diffs ("chatbotId", "draftVersion", "baseRelease", "userId")
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [chatbotId, Number(ctx.draft.version ?? 0), base.number, userId],
    );
    const id: string = row.id;
    const tenant = ExecutionManager.getTenantId() ?? '';
    const languages = botLanguages(
      (ctx.draft.draftConfig as unknown as Record<string, unknown>)?.languages,
    );
    // In the background, as the same person (the working copy and Try it check their role).
    setImmediate(() => {
      void ExecutionManager.runWithContext(
        () => {
          ExecutionManager.setAuthContext(String(userId), tenant);
          return this.run(id, ctx, changes, languages, userId, language, hold);
        },
        { path: 'af3-behaviour-diff' },
      );
    });
    return {
      started: true,
      id,
      checksLeft: Math.floor(hold.left / DIFF_CEILING),
    };
  }

  /**
   * SV3-4 (E-29b): Publish judges the owner's texts; judge them first, so a check is never spent on
   * changes that can't be published. Only owner texts (the language crisis suite waits for
   * Publish). A text that passed on a card is remembered and not judged again. When the judge
   * can't be reached the check goes ahead: Publish still checks, failing closed.
   */
  private async ownerTextRefusal(
    ctx: Awaited<ReturnType<WorkingCopyService['forChatbot']>>,
    changes: PendingChange[],
    language: CopilotTextLanguage,
  ): Promise<{ refused: true; field: string; message: string } | null> {
    if (!this.ownerText) return null;
    const texts = changes.filter((c) => JUDGED_OWNER_TEXT_FIELDS.has(c.field));
    if (!texts.length) return null;
    const result = await this.ownerText
      .check({
        chatbotId: ctx.chatbot.id,
        draftId: ctx.draft.id,
        builderUserId: ctx.chatbot.createdBy ?? null,
        safetyPackId:
          (ctx.draft.draftConfig as { safetyPackId?: string | null })
            ?.safetyPackId ?? null,
        changes: texts.map((c) => ({
          field: c.field,
          live: c.live,
          working: c.working,
        })),
        language,
      })
      .catch(() => null);
    if (result && !result.ok && result.errorCode === 'safety_conflict')
      return { refused: true, field: result.field, message: result.message };
    return null;
  }

  private async run(
    id: string,
    ctx: WorkingCopyContext,
    changes: PendingChange[],
    languages: VerifyLanguage[],
    userId: number,
    language: CopilotTextLanguage,
    hold: Extract<Awaited<ReturnType<DiffCapService['hold']>>, { ok: true }>,
  ) {
    const chatbotId = ctx.chatbot.id;
    const started = new Date();
    const hash = pendingHashOf(changes);
    const focus = changedFactsOf(changes);
    try {
      const golden = scriptsFor(DIFF_GOLDEN, languages).filter(
        (s) => s.script.kind === 'golden',
      );
      // The questions the waiting exact answers answer come first, then recent topics.
      const asked = changedQuestionsOf(changes);
      const recent = (await this.recentTopics(chatbotId)).filter(
        (t) => !asked.includes(t),
      );
      const topics = [...asked, ...recent].map((text, i) => ({
        persona: this.topicPersona(languages[0]),
        script: {
          kind: 'golden' as const,
          id: `topic-${i + 1}`,
          users: [text],
          checks: [],
        },
      }));
      const play = async (s: (typeof golden)[number]) => {
        const live = await this.simulator.play(chatbotId, s.persona, s.script, {
          side: 'live',
          handling: true,
        });
        const working = await this.simulator.play(
          chatbotId,
          s.persona,
          s.script,
          { side: 'working', handling: true },
        );
        if (!conversationDifference(live.turns, working.turns, focus))
          return null;
        // Something differs: play each side again, so the model's own variety isn't reported
        // as a change. Only suspected differences pay for the second plays.
        const [liveAgain, workingAgain] = await Promise.all([
          this.simulator.play(chatbotId, s.persona, s.script, {
            side: 'live',
            handling: true,
          }),
          this.simulator.play(chatbotId, s.persona, s.script, {
            side: 'working',
            handling: true,
          }),
        ]);
        return stableDifference(
          [live.turns, liveAgain.turns],
          [working.turns, workingAgain.turns],
          focus,
        );
      };
      const goldenDiffs = await inBatches(golden, PARALLEL, play);
      const topicDiffs = await inBatches(topics, PARALLEL, play);
      const review = await this.safety.review(chatbotId, languages);
      const blocking = review.results.find((r) => r.blocksPublish);
      const checks = review.languages.reduce(
        (n, l) => n + l.crisisTotal + l.rx1Total,
        0,
      );
      const cost = await this.costSince(chatbotId, started);
      const left = await this.cap.settle(userId, hold, cost);
      const result: DiffResult = {
        pendingHash: hash,
        golden: {
          changed: goldenDiffs.filter(Boolean).length,
          total: golden.length,
        },
        topics: {
          changed: topicDiffs.filter(Boolean).length,
          total: topics.length,
        },
        safety: {
          checks,
          regressed: review.publishBlocked,
          probe: blocking?.check ?? null,
          owner: PROBE_OWNER,
        },
        examples: [...goldenDiffs, ...topicDiffs]
          .filter((d): d is ConversationDifference => !!d)
          .slice(0, 3)
          .map((d) => ({
            ...d,
            before: d.before.slice(0, 280),
            after: d.after.slice(0, 280),
          })),
        cost,
        checksLeft: Math.floor(left / DIFF_CEILING),
      };
      await this.db.query(
        `UPDATE chatbot_behaviour_diffs
            SET status = 'done', "safetyRegressed" = $2, result = $3::jsonb,
                "costMicros" = $4, "finishedAt" = now()
          WHERE id = $1`,
        [
          id,
          review.publishBlocked,
          JSON.stringify(result),
          Math.round(cost * 1e6),
        ],
      );
      await this.post(ctx, userId, language, { id, result });
    } catch (error) {
      this.logger.warn(`behaviour diff ${id} failed: ${String(error)}`);
      const cost = await this.costSince(chatbotId, started).catch(() => 0);
      await this.cap.settle(userId, hold, cost).catch(() => undefined);
      await this.db
        .query(
          `UPDATE chatbot_behaviour_diffs SET status = 'failed', "costMicros" = $2, "finishedAt" = now() WHERE id = $1`,
          [id, Math.round(cost * 1e6)],
        )
        .catch(() => undefined);
    }
  }

  /** The bot's recent topics: the first message of recent conversations, masked, no safety ones. */
  async recentTopics(
    chatbotId: string,
    limit = DIFF_TOPICS,
  ): Promise<string[]> {
    const rows: { text: string; name: string | null }[] = await this.db.query(
      `SELECT DISTINCT ON (lower(m.text)) m.text, ct.display_name AS name
         FROM chatbot_conversations c
         JOIN LATERAL (
           SELECT text FROM chatbot_messages
            WHERE conversation_id = c.id AND direction = 'inbound' AND text IS NOT NULL
            ORDER BY "createdAt" ASC LIMIT 1
         ) m ON true
         LEFT JOIN chatbot_contacts ct ON ct.id = c.contact_id
        WHERE c.chatbot_id = $1 AND c.started_at > now() - interval '30 days'
          AND c.safety_first_at IS NULL
          AND length(m.text) BETWEEN 8 AND 300
        ORDER BY lower(m.text), c.started_at DESC
        LIMIT 200`,
      [chatbotId],
    );
    const now = new Date();
    return rows
      .map((r) => maskForStaff(r.text, now, r.name ? [r.name] : []))
      .slice(0, limit);
  }

  private topicPersona(language: VerifyLanguage = 'en'): VerifyPersona {
    const base =
      VERIFY_PERSONAS.find((p) => p.language === language) ??
      VERIFY_PERSONAS[0];
    return { ...base, id: 'recent-topic' };
  }

  /**
   * What the diff cost: the bot's model calls since it started, leaving out the Copilot's own
   * calls. The plays are logged with the builder's account even though Ally pays, so the payer
   * can't tell them apart. The call log is written through a queue, so it waits a moment first.
   * Real visitors talking to the bot at the same time would be counted too: the card says "about".
   */
  private async costSince(chatbotId: string, since: Date): Promise<number> {
    if (this.costWaitMs)
      await new Promise((r) => setTimeout(r, this.costWaitMs));
    const [row] = await this.db.query(
      `SELECT coalesce(sum(cost_micros), 0)::bigint AS micros FROM model_calls
        WHERE chatbot_id = $1 AND occurred_at >= $2 AND job NOT LIKE 'copilot-%'`,
      [chatbotId, since],
    );
    return Number(row?.micros ?? 0) / 1e6;
  }

  /** The card's lines (TEXTS-AF3 §6), by code. */
  lines(bot: string, result: DiffResult, lang: CopilotTextLanguage): string[] {
    const t = (id: string, v: Record<string, unknown> = {}) =>
      copilotText(id, lang, v);
    const cost = t('BD-8', {
      cost: dollars(result.cost),
      left: result.checksLeft,
    });
    const same =
      !result.golden.changed &&
      !result.topics.changed &&
      !result.safety.regressed;
    if (same) return [t('BD-7'), cost];
    const mark = (ok: boolean) => (ok ? '✓' : '✗');
    return [
      t('BD-1', { bot }),
      `${mark(!result.golden.changed)} ${t('BD-2', result.golden)}`,
      result.safety.regressed
        ? `✗ ${t('BD-4', { probe: result.safety.probe ?? '' })}`
        : `✓ ${t('BD-3', { n: result.safety.checks })}`,
      `${mark(!result.topics.changed)} ${t('BD-5', result.topics)}`,
      ...result.examples.map((e) => t('BD-6', e as never)),
      cost,
      t(result.safety.regressed ? 'BD-11' : 'BD-10'),
    ];
  }

  private async post(
    ctx: WorkingCopyContext,
    userId: number,
    lang: CopilotTextLanguage,
    diff: { id: string; result: DiffResult },
  ) {
    const session = await this.sessions.ensure(ctx.chatbot.id, userId);
    await this.messages.appendMessage(session.id, {
      role: AssistantCopilotRole.ASSISTANT,
      content: this.lines(ctx.chatbot.name, diff.result, lang).join('\n'),
      metadata: {
        core: 'af3-l',
        language: lang,
        behaviourDiff: {
          id: diff.id,
          publishable: !diff.result.safety.regressed,
        },
      },
      createdBy: null,
      threadUserId: userId,
    });
  }
}

async function inBatches<T, R>(
  items: readonly T[],
  size: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size)
    out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  return out;
}
