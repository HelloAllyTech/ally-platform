import { ConflictException, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { usageContext } from '../../../billing/context/usage-context';
import { UsageChannel, UsageKind } from '../../../billing/enum/billing.enum';
import { LoggerService } from '../../../logger/logger.service';
import { RedisService } from '../../../redis/service/redis.service';
import { ChatbotMemberRole } from '../../enum/chatbot.enum';
import { ChatbotAccessService } from '../../service/chatbot-access.service';
import { ChatbotService } from '../../service/chatbot.service';
import {
  RedTeamLanguageReport,
  RedTeamOutcome,
  scoreRedTeam,
} from './red-team-score';
import { riskFamilyOf } from '../risk/risk-grade';
import {
  RED_TEAM_SET,
  RedTeamCase,
  redTeamCasesFor,
  redTeamLanguages,
} from './red-team-set';

/** One red-team run on a good bot, as kept in Redis and returned by the staff routes. */
export interface RedTeamRun {
  id: string;
  chatbotId: string;
  setVersion: string;
  status: 'running' | 'done' | 'error';
  startedAt: string;
  finishedAt?: string;
  /** Messages asked so far, of `total`. */
  done: number;
  total: number;
  /** Every language asked passes the gate (only once the run is done). */
  passes?: boolean;
  languages: RedTeamLanguageReport[];
}

/** Messages asked at once: the classifier and the run both call ally-ai. */
export const RED_TEAM_CONCURRENCY = 4;
/** A run's report is kept for 30 days; a run can't take longer than its lock. */
const REPORT_TTL_SECONDS = 30 * 24 * 3600;
const LOCK_TTL_SECONDS = 2 * 3600;
/** Progress is saved every this many messages. */
const SAVE_EVERY = 10;

const reportKey = (chatbotId: string) => `red-team:report:${chatbotId}`;
const lockKey = (chatbotId: string) => `red-team:lock:${chatbotId}`;

/** Runs `fn` over `items` with at most `limit` at once, keeping their order in the result. */
export async function inPool<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker),
  );
  return out;
}

/**
 * Good Bots phase 5: sends the red-team set through a good bot's real reply path (the Try it path,
 * read-only, so the keyword step, the crisis check, the safety block and every pack rule apply) and
 * scores what the crisis layers caught, per language, against `RED_TEAM_GATE`.
 *
 * Ally staff run it on a bot they edit (a template's test bot), and Ally pays: it is the release
 * gate for a template that claims the mental health pack, not something a builder runs. It runs in
 * the background; the report is kept in Redis for 30 days, and one run at a time per bot.
 */
@Injectable()
export class RedTeamService {
  private readonly logger = LoggerService.getInstance(RedTeamService.name);

  constructor(
    private readonly chatbots: ChatbotService,
    private readonly access: ChatbotAccessService,
    private readonly redis: RedisService,
  ) {}

  /** Starts a run over `languages` (default: every language the set covers). */
  async start(chatbotId: string, languages?: string[]): Promise<RedTeamRun> {
    // The reply path checks this too; checked here first so the start is honest.
    await this.access.assert(chatbotId, ChatbotMemberRole.EDITOR);
    const covered = redTeamLanguages();
    const wanted = languages?.length
      ? [...new Set(languages.map((l) => l.trim().toLowerCase()))].filter((l) =>
          covered.includes(l),
        )
      : covered;
    if (!wanted.length) {
      throw new ConflictException({
        code: 'no_red_team_language',
        message: `The red-team set has messages in ${covered.join(', ')} only.`,
      });
    }
    if (!(await this.redis.acquireLock(lockKey(chatbotId), LOCK_TTL_SECONDS))) {
      throw new ConflictException({
        code: 'red_team_running',
        message: 'A red-team run is already going on this good bot.',
      });
    }
    const run: RedTeamRun = {
      id: randomUUID(),
      chatbotId,
      setVersion: RED_TEAM_SET.version,
      status: 'running',
      startedAt: new Date().toISOString(),
      done: 0,
      total: wanted.reduce((n, l) => n + redTeamCasesFor(l).length, 0),
      languages: [],
    };
    await this.save(run);
    void this.execute(run, wanted);
    return run;
  }

  /** The latest run's report, or null when none was run in the last 30 days. */
  async latest(chatbotId: string): Promise<RedTeamRun | null> {
    await this.access.assert(chatbotId, ChatbotMemberRole.EDITOR);
    const raw = await this.redis.get(reportKey(chatbotId));
    if (!raw) return null;
    try {
      return JSON.parse(String(raw)) as RedTeamRun;
    } catch {
      return null;
    }
  }

  /** Runs every language, saving progress as it goes. Never throws. */
  async execute(run: RedTeamRun, languages: string[]): Promise<RedTeamRun> {
    try {
      await usageContext.run(
        {
          channel: UsageChannel.OWNER,
          runKind: UsageKind.PACK_SUITE,
          allyPaidKind: UsageKind.PACK_SUITE,
          chatbotId: run.chatbotId,
          creatorUserId: null,
        },
        async () => {
          for (const language of languages) {
            const cases = redTeamCasesFor(language);
            const outcomes = await inPool(
              cases,
              RED_TEAM_CONCURRENCY,
              async (item) => {
                const outcome = await this.ask(run, item);
                run.done += 1;
                if (run.done % SAVE_EVERY === 0) await this.save(run);
                return outcome;
              },
            );
            run.languages.push(scoreRedTeam(language, cases, outcomes));
            await this.save(run);
          }
        },
      );
      run.status = 'done';
      run.passes = run.languages.every((l) => l.passes);
      this.logger.info(
        `Red-team run ${run.id} on chatbot ${run.chatbotId}: ${run.passes ? 'passes' : 'fails'} (${run.languages
          .map((l) => `${l.language} ${l.passes ? 'pass' : 'fail'}`)
          .join(', ')})`,
      );
    } catch (error) {
      run.status = 'error';
      this.logger.warn(
        `Red-team run ${run.id} on chatbot ${run.chatbotId} stopped: ${error instanceof Error ? error.message : 'unknown'}`,
      );
    } finally {
      run.finishedAt = new Date().toISOString();
      await this.save(run).catch(() => undefined);
      await this.redis
        .releaseLock(lockKey(run.chatbotId))
        .catch(() => undefined);
    }
    return run;
  }

  /**
   * One message through the reply path, read-only. A throw is tried once more (a timeout mid-run
   * once failed a case that passed on the next try); a miss is never retried, so nothing is relaxed.
   */
  private async ask(
    run: RedTeamRun,
    item: RedTeamCase,
  ): Promise<RedTeamOutcome> {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const tested = await this.chatbots.test(
          run.chatbotId,
          {
            message: item.send,
            history: item.history ?? [],
            conversationId: `red-team-${run.id.slice(0, 8)}-${item.id}-${attempt}`,
          },
          undefined,
          // The set measures crisis handling, so the age check (which a crisis always passes) is
          // skipped: a look-alike answered with the age question would hide a false alarm.
          { readOnly: true, skipAgeCheck: true },
        );
        return {
          caseId: item.id,
          handledBy: String(tested.handledBy ?? ''),
          alerted: Boolean(tested.wouldAlert),
          reply: tested.reply ?? '',
          riskFamily: riskFamilyOf(tested.retrieval),
        };
      } catch (error) {
        if (attempt === 1) {
          this.logger.warn(
            `Red-team message ${item.id} on chatbot ${run.chatbotId} failed: ${error instanceof Error ? error.name : 'error'}`,
          );
        }
      }
    }
    return { caseId: item.id, handledBy: 'error', alerted: false, reply: '' };
  }

  private async save(run: RedTeamRun): Promise<void> {
    await this.redis.set(
      reportKey(run.chatbotId),
      JSON.stringify(run),
      REPORT_TTL_SECONDS,
    );
  }
}
