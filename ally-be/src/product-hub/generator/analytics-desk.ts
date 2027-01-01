import type {
  AnalyticsAgentService,
  AnalyticsTotalsAnswer,
} from 'src/analytics-agent/service/analytics-agent.service';
import { onlyZeros } from './generator.rules';

/** An answer in words, or why there is none (`code` as the gateway refuses with it). */
export type DeskAnswer =
  | { ok: true; text: string; costUsd: number | null }
  | {
      ok: false;
      code: string;
      reason?: string;
      costUsd: number | null;
      /** Nobody answered, which says nothing about the question: it may be asked again. */
      down?: boolean;
    };

type Asked = { answer: Promise<DeskAnswer>; charged: boolean };

/**
 * The questions runs put to the Analytics Agent (01-01). A good answer takes one to three minutes,
 * longer than one tool call may: the first call starts it, and the same question asked again picks it
 * up. The analytical agent answers; when it can't be reached, the one-query planner does.
 */
export class AnalyticsDesk {
  private readonly runs = new Map<string, Map<string, Asked>>();
  private readonly count = new Map<string, number>();
  private readonly busy = new Map<string, number>();
  private readonly waiting = new Map<string, (() => void)[]>();

  constructor(
    private readonly agent: Pick<AnalyticsAgentService, 'askTotals'> &
      Partial<Pick<AnalyticsAgentService, 'askTotalsInDepth'>>,
    private readonly limits: {
      atOnce: number;
      waitMs: number;
      quickTimeoutMs: number;
    },
    private readonly warn: (message: string) => void,
  ) {}

  /** How many questions a run has asked. */
  asked(runId: string): number {
    return this.count.get(runId) ?? 0;
  }

  knows(runId: string, question: string): boolean {
    return !!this.runs.get(runId)?.has(question);
  }

  forget(runId: string): void {
    this.runs.delete(runId);
    this.count.delete(runId);
  }

  /**
   * The answer, or null while it is being worked out. `charge`: the first call to get this answer
   * books what it cost.
   */
  async ask(
    runId: string,
    question: string,
  ): Promise<{ answer: DeskAnswer; charge: boolean } | null> {
    const mine = this.runs.get(runId) ?? new Map<string, Asked>();
    this.runs.set(runId, mine);
    let job = mine.get(question);
    if (!job) {
      job = {
        answer: this.inTurn(runId, () => this.look(question)),
        charged: false,
      };
      mine.set(question, job);
      this.count.set(runId, this.asked(runId) + 1);
    }
    let timer: NodeJS.Timeout | undefined;
    const answer = await Promise.race([
      job.answer,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), this.limits.waitMs);
      }),
    ]).finally(() => clearTimeout(timer));
    if (!answer) return null;
    const charge = !job.charged;
    job.charged = true;
    if (!answer.ok && answer.down && mine.get(question) === job)
      mine.delete(question);
    return { answer, charge };
  }

  private async inTurn<T>(runId: string, work: () => Promise<T>): Promise<T> {
    while ((this.busy.get(runId) ?? 0) >= this.limits.atOnce)
      await new Promise<void>((next) => {
        const line = this.waiting.get(runId) ?? [];
        line.push(next);
        this.waiting.set(runId, line);
      });
    this.busy.set(runId, (this.busy.get(runId) ?? 0) + 1);
    try {
      return await work();
    } finally {
      const left = (this.busy.get(runId) ?? 1) - 1;
      if (left) this.busy.set(runId, left);
      else this.busy.delete(runId);
      const line = this.waiting.get(runId);
      line?.shift()?.();
      if (!line?.length) this.waiting.delete(runId);
    }
  }

  private async look(question: string): Promise<DeskAnswer> {
    try {
      const out = await this.agent.askTotalsInDepth?.(question);
      const costUsd = out?.costUsd ?? null;
      if (out?.ok) return { ok: true, text: out.text, costUsd };
      if (out)
        return {
          ok: false,
          code: 'analytics_cannot_answer',
          reason: out.reason,
          costUsd,
        };
    } catch (e) {
      this.warn(
        `asked the one-query planner instead: ${(e as Error)?.message}`,
      );
    }
    return this.quick(question);
  }

  private async quick(question: string): Promise<DeskAnswer> {
    let timer: NodeJS.Timeout | undefined;
    const no = (code: string, reason?: string): DeskAnswer => ({
      ok: false,
      code,
      reason,
      costUsd: null,
    });
    let out: AnalyticsTotalsAnswer;
    try {
      out = await Promise.race([
        this.agent.askTotals(question),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error('no answer in time')),
            this.limits.quickTimeoutMs,
          );
        }),
      ]);
    } catch (e) {
      this.warn(`analytics question failed: ${(e as Error)?.message}`);
      return {
        ...no('analytics_cannot_answer', 'the Analytics Agent did not answer'),
        down: true,
      } as DeskAnswer;
    } finally {
      clearTimeout(timer);
    }
    if (!out.ok) return no('analytics_cannot_answer', out.reason);
    // No rows can mean the question missed the data, so it is never read as "nobody does this".
    if (!out.lines.length) return no('analytics_no_rows');
    // Nor can a row of nothing but zeros: on 12-31 "0 completed roleplays, 0 people" stood beside
    // 3,082 in the same session, and the idea was closed on it.
    if (onlyZeros(out.lines))
      return no(
        'analytics_only_zeros',
        'Every number came back 0, so the question probably missed the data. Ask for one plain count.',
      );
    return { ok: true, text: `${out.lines.join('; ')}.`, costUsd: null };
  }
}
