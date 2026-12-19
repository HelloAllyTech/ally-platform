import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { LlmModelTier } from 'src/llm/constants/llm-tier.constants';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { LoggerService } from 'src/logger/logger.service';
import { scheduledTaskRegistry } from 'src/scheduler/registry/scheduled-task.registry';
import {
  MANUAL_AI_TASK_IDS,
  MANUAL_SYNC_LIMITS,
} from '../constants/manual-agent.constants';
import {
  MANUAL_SYNC_EDITOR_PROMPT,
  MANUAL_SYNC_TRIAGE_PROMPT,
} from '../constants/manual-sync-prompts';
import { ManualPage } from '../entity/manual-page.entity';
import { ManualSettings } from '../entity/manual-settings.entity';
import { ManualSyncDraft } from '../entity/manual-sync-draft.entity';
import { ManualSyncEvent } from '../entity/manual-sync-event.entity';
import { buildDiffText } from '../util/manual-sync-diff.util';
import {
  ManualAgentCore,
  ManualLoopResult,
  ManualTarget,
} from './manual-agent-core';
import { ManualBudgetService } from './manual-budget.service';
import { ManualRunLedger } from './manual-run-ledger';
import { ManualScrubService } from './manual-scrub.service';
import { ManualSyncGithubService } from './manual-sync-github.service';
import { ManualSyncApplyService } from './manual-sync-apply.service';
import { ManualSyncQueueService } from './manual-sync-queue.service';
import {
  EDITOR_TOOL_DEFINITIONS,
  ManualSyncEditorTools,
} from './manual-sync-editor.tools';

export const MANUAL_SYNC_EDITOR_TASK = 'product-manual-sync-editor';

export type TriageVerdict = { userVisible: boolean; reason: string };

/** Reads the model's answer; anything unreadable counts as "yes" so a change is never skipped on a parse error. */
export function parseTriage(text: string): TriageVerdict {
  const match = /\{[\s\S]*\}/.exec(text ?? '');
  if (match) {
    try {
      const raw = JSON.parse(match[0]) as {
        user_visible?: unknown;
        reason?: unknown;
      };
      if (typeof raw.user_visible === 'boolean') {
        return {
          userVisible: raw.user_visible,
          reason: String(raw.reason ?? '').slice(0, 300),
        };
      }
    } catch {
      /* fall through */
    }
  }
  return {
    userVisible: true,
    reason: 'triage answer unreadable; treated as visible',
  };
}

/**
 * Chunk S3: for each queued commit, triage (cheap, no tools), then a diff-grounded editor that records the
 * edits it WOULD make as shadow drafts. It changes no page (applying arrives in S4) and runs only while the
 * manual agent is on and `sync_mode` is not 'off'. Spend is reserved before every call inside a per-tick cap
 * and counts toward the manual's one monthly budget.
 */
@Injectable()
export class ManualSyncEditorService implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(
    ManualSyncEditorService.name,
  );
  private running = false;

  constructor(
    private readonly core: ManualAgentCore,
    private readonly queue: ManualSyncQueueService,
    private readonly github: ManualSyncGithubService,
    private readonly budget: ManualBudgetService,
    private readonly scrub: ManualScrubService,
    @InjectRepository(ManualSettings)
    private readonly settings: Repository<ManualSettings>,
    @InjectRepository(ManualPage)
    private readonly pages: Repository<ManualPage>,
    @InjectRepository(ManualSyncEvent)
    private readonly events: Repository<ManualSyncEvent>,
    @InjectRepository(ManualSyncDraft)
    private readonly drafts: Repository<ManualSyncDraft>,
    private readonly apply: ManualSyncApplyService,
  ) {}

  onModuleInit(): void {
    scheduledTaskRegistry.register('5min', MANUAL_SYNC_EDITOR_TASK, () =>
      this.runSafely(),
    );
  }

  async runSafely(): Promise<void> {
    try {
      await this.tick();
    } catch (error) {
      this.logger.error(
        `[PRODUCT_MANUAL_SYNC] editor tick failed: ${(error as Error)?.message}`,
      );
    }
  }

  /** One scheduler tick. Returns how many commits were finished (done or skipped). */
  async tick(): Promise<number> {
    if (this.running || !this.github.configured) return 0;
    const row = await this.settings.findOne({ where: { id: 1 } });
    // The sync has its own switch (`sync_mode`); it does not depend on the weekly agent being on.
    if ((row?.syncMode ?? 'off') === 'off') return 0;
    this.running = true;
    try {
      await this.queue.releaseStuck();
      const snapshot = await this.budget.syncSnapshot();
      if (snapshot.exhausted) return 0;
      const cap = Math.min(
        this.budget.runCapUsd(snapshot),
        snapshot.monthlyBudgetUsd / MANUAL_SYNC_LIMITS.TICK_CAP_DIVISOR,
      );
      if (cap <= 0) return 0;
      const ledger = new ManualRunLedger(cap);
      const triageTarget = await this.core.resolveTarget(
        MANUAL_AI_TASK_IDS.SYNC_TRIAGE,
        LlmModelTier.FAST,
      );
      const editorTarget = await this.core.resolveTarget(
        MANUAL_AI_TASK_IDS.SYNC_EDITOR,
      );
      let finished = 0;
      for (let i = 0; i < MANUAL_SYNC_LIMITS.EVENTS_PER_TICK; i += 1) {
        const event = await this.queue.claimNext();
        if (!event) break;
        const outcome = await this.processEvent(
          event,
          ledger,
          triageTarget,
          editorTarget,
          row?.syncMode === 'live' ? 'live' : 'shadow',
        );
        if (outcome === 'finished') finished += 1;
        if (outcome === 'budget') break;
      }
      return finished;
    } finally {
      this.running = false;
    }
  }

  async processEvent(
    event: ManualSyncEvent,
    ledger: ManualRunLedger,
    triageTarget: ManualTarget,
    editorTarget: ManualTarget,
    mode: 'shadow' | 'live' = 'shadow',
  ): Promise<'finished' | 'budget' | 'failed'> {
    try {
      const { title, files } = await this.github.commitDiff(event.sha);
      const diffText = buildDiffText(files, MANUAL_SYNC_LIMITS.DIFF_MAX_CHARS);
      if (!diffText.trim()) {
        await this.events.update(event.id, {
          triage: { userVisible: false, reason: 'no readable diff' },
          triagedAt: new Date(),
        });
        await this.queue.complete(event.id, true);
        return 'finished';
      }

      // Triage.
      const triage = await this.drain(
        this.core.run({
          taskId: MANUAL_AI_TASK_IDS.SYNC_TRIAGE,
          usageTask: LlmTask.PRODUCT_MANUAL_SYNC_TRIAGE,
          target: triageTarget,
          system: [{ text: MANUAL_SYNC_TRIAGE_PROMPT }],
          messages: [
            {
              role: 'user',
              content: `Commit title: ${title}\n\nDiff:\n"""\n${diffText}\n"""`,
            },
          ],
          tools: [],
          maxIterations: 1,
          maxTokens: MANUAL_SYNC_LIMITS.TRIAGE_MAX_TOKENS,
          timeoutMs: MANUAL_SYNC_LIMITS.PASS_TIMEOUT_MS,
          execute: async () => ({ modelResult: '{}', summary: '', ok: false }),
          describe: (name) => name,
          metadata: { eventId: event.id, item: 'triage' },
          gate: ledger,
        }),
      );
      const stop = await this.stopFor(event, triage);
      if (stop) return stop;
      const verdict = parseTriage(triage.text);
      await this.events.update(event.id, {
        triage: verdict,
        triagedAt: new Date(),
      });
      if (!verdict.userVisible) {
        await this.queue.complete(event.id, true);
        return 'finished';
      }

      // Editor.
      const affected = event.affectedPages?.length
        ? await this.pages.find({
            where: { slug: In(event.affectedPages) },
            take: MANUAL_SYNC_LIMITS.PAGES_IN_PROMPT_MAX,
          })
        : [];
      const tools = new ManualSyncEditorTools(
        {
          getPage: (slug) =>
            this.pages.findOne({ where: { slug } }).then((p) => p ?? null),
          listPages: () =>
            this.pages
              .find({
                where: { kind: 'page' },
                select: ['slug', 'title', 'summary'],
              })
              .then((rows) =>
                rows.map((r) => ({
                  slug: r.slug,
                  title: r.title,
                  summary: r.summary,
                })),
              ),
          scrub: (text) => this.scrub.check(text),
        },
        diffText,
      );
      const editor = await this.drain(
        this.core.run({
          taskId: MANUAL_AI_TASK_IDS.SYNC_EDITOR,
          usageTask: LlmTask.PRODUCT_MANUAL_SYNC_EDITOR,
          target: editorTarget,
          system: [{ text: MANUAL_SYNC_EDITOR_PROMPT }],
          messages: [
            {
              role: 'user',
              content: this.renderEditorInput(title, diffText, affected, event),
            },
          ],
          tools: EDITOR_TOOL_DEFINITIONS,
          maxIterations: MANUAL_SYNC_LIMITS.EDITOR_ITERATIONS,
          maxTokens: MANUAL_SYNC_LIMITS.EDITOR_MAX_TOKENS,
          timeoutMs: MANUAL_SYNC_LIMITS.PASS_TIMEOUT_MS,
          execute: (name, input) => tools.execute(name, input),
          describe: (name, input) => tools.describe(name, input),
          metadata: { eventId: event.id, item: 'editor' },
          gate: ledger,
        }),
      );
      // Whatever the model managed to record before a stop is kept: a draft is checked when it is made.
      if (tools.drafts.length) {
        const saved = await this.drafts.save(
          tools.drafts.map((d) =>
            this.drafts.create({
              eventId: event.id,
              kind: d.kind,
              pageSlug: d.pageSlug,
              op: d.op,
              reason: d.reason,
              evidence: d.evidence,
              status: 'shadow',
            }),
          ),
        );
        // Live: each draft becomes a revision now (re-checked against the page as it is). A refusal is
        // recorded on the draft and never forced in; the commit is still done.
        if (mode === 'live') {
          for (const draft of saved) await this.apply.apply(draft.id);
        }
      }
      const editorStop = await this.stopFor(
        event,
        editor,
        tools.drafts.length > 0,
      );
      if (editorStop) return editorStop;
      await this.queue.complete(event.id);
      return 'finished';
    } catch (error) {
      await this.queue.fail(event.id, (error as Error)?.message ?? 'error');
      return 'failed';
    }
  }

  /** A loop that did not finish: the budget gives the event back untouched; a provider failure retries it. */
  private async stopFor(
    event: ManualSyncEvent,
    result: ManualLoopResult,
    hasWork = false,
  ): Promise<'budget' | 'failed' | null> {
    if (result.status === 'budget') {
      if (hasWork) return null;
      await this.queue.requeue(event.id);
      return 'budget';
    }
    if (result.status === 'provider_failed' || result.status === 'aborted') {
      if (hasWork) return null;
      await this.queue.fail(event.id, result.error ?? result.status);
      return 'failed';
    }
    return null;
  }

  private renderEditorInput(
    title: string,
    diffText: string,
    affected: ManualPage[],
    event: ManualSyncEvent,
  ): string {
    const pageBlocks = affected.map(
      (p) =>
        `--- Page "${p.slug}" (${p.title}; surfaces: ${(p.surfaces ?? []).join(', ') || 'not tagged'})\n` +
        p.body.slice(0, MANUAL_SYNC_LIMITS.PAGE_IN_PROMPT_MAX_CHARS),
    );
    return [
      `Commit: ${title}`,
      event.gapFiles?.length
        ? `User-facing files no page covers (a new page may be needed): ${event.gapFiles.slice(0, 20).join(', ')}`
        : '',
      affected.length
        ? `Pages whose code this commit touched:\n${pageBlocks.join('\n\n')}`
        : 'No page is anchored to the changed code. Use list_manual_pages to find the right page, or propose a new one.',
      `Diff:\n"""\n${diffText}\n"""`,
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  private async drain(
    loop: AsyncGenerator<unknown, ManualLoopResult>,
  ): Promise<ManualLoopResult> {
    for (;;) {
      const step = await loop.next();
      if (step.done) return step.value;
    }
  }
}
