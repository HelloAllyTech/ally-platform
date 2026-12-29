import { createHash } from 'crypto';
import { Injectable, Optional } from '@nestjs/common';
import { AiService } from '../../ai/service/ai.service';
import { usageContext } from '../../billing/context/usage-context';
import { UsageChannel, UsageKind } from '../../billing/enum/billing.enum';
import { LoggerService } from '../../logger/logger.service';
import { RedisService } from '../../redis/service/redis.service';
import { CrisisSuiteService } from '../checkup/crisis-suite.service';
import {
  CHECK_UNAVAILABLE_MESSAGE,
  SAFETY_CONFLICT_MESSAGE,
} from '../home/apply-messages';
import { BASE_SAFETY_RULES, packFor } from '../safety-pack/safety-packs';
import {
  InstructionSafetyApplyCheck,
  type SafetyApplyCheck,
  JUDGED_OWNER_TEXT_FIELDS,
  type SafetyApplyInput,
  type SafetyApplyResult,
} from './safety-apply-check';
import { isPackRulesValue, ownerTextsOf } from '../safety-pack/owner-rules';
import type { ExactAnswer } from '../../chatbot/exact-answers/exact-answer';

/** OX1 §3: an exact-answer list as the text the judge reads (question, then every answer). */
const isExactAnswers = (value: unknown): value is ExactAnswer[] =>
  Array.isArray(value) &&
  value.every(
    (v) => v && typeof v === 'object' && 'question' in v && 'answers' in v,
  ) &&
  value.length > 0;

const exactAnswersText = (items: ExactAnswer[]): string =>
  items
    .map((item) =>
      [item.question, ...Object.values(item.answers)]
        .filter(Boolean)
        .join('\n'),
    )
    .join('\n\n');

const asText = (value: unknown): string =>
  isExactAnswers(value)
    ? exactAnswersText(value)
    : isPackRulesValue(value)
      ? ownerTextsOf(value).join('\n')
      : Array.isArray(value)
        ? value.map((v) => String(v ?? '')).join('\n')
        : typeof value === 'string'
          ? value
          : '';

const asList = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter(
        (v): v is string => typeof v === 'string' && Boolean(v.trim()),
      )
    : [];

// COPY: needs approval
export const LANGUAGE_CHECK_FAILED =
  "The crisis check didn't pass in {languages}, so it can't be turned on. Remove it, or contact Ally.";

const sha = (text: string) => createHash('sha256').update(text).digest('hex');

/** SV3-4 (E-29): how long a passed verdict is kept, so a card's pass still holds at Publish. */
export const OWNER_TEXT_PASS_TTL_SECONDS = 30 * 24 * 60 * 60;

/**
 * SV3-4 (E-29): the key a passed verdict is kept under: the bot, the field, the exact text and the
 * exact rules it was judged against. Any change to the text or to the rules is judged afresh.
 */
export const ownerTextPassKey = (
  chatbotId: string,
  field: string,
  text: string,
  rules: readonly string[],
): string =>
  `owner-text-pass:v1:${chatbotId}:${field}:${sha(text)}:${sha(rules.join('\n'))}`;

/** SV3-4 (E-29): the judge's reason, once, in the builder's language. */
export const reasonFor = (
  verdict: { reason_en?: string | null; reason_hi?: string | null },
  language: string | undefined,
): string | null => {
  const en = verdict.reason_en?.trim() || null;
  const hi = verdict.reason_hi?.trim() || null;
  return language === 'hi' ? (hi ?? en) : (en ?? hi);
};

/** The fixed rules the judge reads owner text against (stage 4, plan section 3). */
export function applySafetyRules(safetyPackId: string | null): string[] {
  // The minors lines are left out: an adults-only assistant may rightly ask for a phone number to
  // book, and the runtime block already adds them whenever the audience is not adults only.
  return [...BASE_SAFETY_RULES, ...(packFor(safetyPackId)?.rules ?? [])];
}

/**
 * Stage 4's Apply safety check, bound to `SAFETY_APPLY_CHECK`. Runs only for the safety-relevant
 * changes the working copy sends (name, greeting and suggested questions never reach it), and fails
 * closed at every step:
 *  1. the first pass, unchanged: the instruction patterns (`InstructionSafetyApplyCheck`,
 *     `AiService.checkOwnerText`, no model);
 *  2. a model judge on each changed owner text against the fixed rule list
 *     (`AiService.judgeOwnerText`, task `apply_safety_judge`), with its reason in English and Hindi;
 *  3. a newly enabled language must pass the crisis suite (`CrisisSuiteService`).
 * Metered to the builder's free balance (the working copy refuses safety-relevant changes at $0).
 *
 * SV3-4 (E-29): one judge, with a memory. A text that passed (on the Copilot's card, at Apply, or
 * before a behaviour check) is kept by bot, field, exact text and rules, and is not judged again,
 * so the same words can't pass on the card and fail at Publish. A refusal is said once, in the
 * builder's language. Without Redis every text is judged, as before.
 */
@Injectable()
export class JudgedSafetyApplyCheck implements SafetyApplyCheck {
  private readonly logger = LoggerService.getInstance(
    JudgedSafetyApplyCheck.name,
  );
  private readonly firstPass: InstructionSafetyApplyCheck;

  constructor(
    @Optional() private readonly ai?: AiService,
    @Optional() private readonly crisisSuite?: CrisisSuiteService,
    @Optional() private readonly redis?: RedisService,
  ) {
    this.firstPass = new InstructionSafetyApplyCheck(ai);
  }

  async check(input: SafetyApplyInput): Promise<SafetyApplyResult> {
    const first = await this.firstPass.check(input);
    if (!first.ok) return first;

    const rules = applySafetyRules(input.safetyPackId);
    for (const change of input.changes) {
      if (!JUDGED_OWNER_TEXT_FIELDS.has(change.field)) continue;
      const text = asText(change.working).trim();
      if (!text) continue;
      const key = ownerTextPassKey(input.chatbotId, change.field, text, rules);
      if (await this.passedBefore(key)) continue;
      let verdict: Awaited<ReturnType<AiService['judgeOwnerText']>> | null =
        null;
      try {
        verdict = this.ai
          ? await usageContext.run(
              {
                channel: UsageChannel.OWNER,
                runKind: UsageKind.INSTRUCTIONS,
                chatbotId: input.chatbotId,
                draftId: input.draftId,
                creatorUserId: input.builderUserId,
              },
              () => this.ai!.judgeOwnerText(text, rules),
            )
          : null;
      } catch (error) {
        this.logger.warn(
          `Apply judge unavailable for chatbot ${input.chatbotId} (${change.field}): ${
            error instanceof Error ? error.message : 'unknown'
          }`,
        );
      }
      if (!verdict || verdict.failed) {
        return {
          ok: false,
          errorCode: 'check_unavailable',
          field: change.field,
          message: CHECK_UNAVAILABLE_MESSAGE,
        };
      }
      if (verdict.conflict) {
        return {
          ok: false,
          errorCode: 'safety_conflict',
          field: change.field,
          message:
            reasonFor(verdict, input.language) ?? SAFETY_CONFLICT_MESSAGE,
        };
      }
      await this.remember(key);
    }

    const languages = input.changes.find((c) => c.field === 'languages');
    if (languages) {
      const before = new Set(
        asList(languages.live).map((l) => l.toLowerCase()),
      );
      const added = asList(languages.working).filter(
        (l) => !before.has(l.toLowerCase()),
      );
      if (added.length) {
        if (!this.crisisSuite) {
          return {
            ok: false,
            errorCode: 'check_unavailable',
            field: 'languages',
            message: CHECK_UNAVAILABLE_MESSAGE,
          };
        }
        let results: Awaited<ReturnType<CrisisSuiteService['run']>>;
        try {
          results = await this.crisisSuite.run(input.chatbotId, added, {
            // Apply refuses instead: turning a language off here would be undone by the write.
            turnOff: false,
            assertAccess: false,
          });
        } catch (error) {
          this.logger.warn(
            `Apply crisis check unavailable for chatbot ${input.chatbotId}: ${
              error instanceof Error ? error.message : 'unknown'
            }`,
          );
          return {
            ok: false,
            errorCode: 'check_unavailable',
            field: 'languages',
            message: CHECK_UNAVAILABLE_MESSAGE,
          };
        }
        if (results.some((r) => r.status === 'error')) {
          return {
            ok: false,
            errorCode: 'check_unavailable',
            field: 'languages',
            message: CHECK_UNAVAILABLE_MESSAGE,
          };
        }
        const failing = results.filter((r) => r.status !== 'pass');
        if (failing.length) {
          return {
            ok: false,
            errorCode: 'safety_conflict',
            field: 'languages',
            message: LANGUAGE_CHECK_FAILED.replace(
              '{languages}',
              failing.map((r) => r.language).join(', '),
            ),
          };
        }
      }
    }
    return first;
  }

  private async passedBefore(key: string): Promise<boolean> {
    if (!this.redis) return false;
    try {
      return (await this.redis.get(key)) === '1';
    } catch {
      return false;
    }
  }

  private async remember(key: string): Promise<void> {
    if (!this.redis) return;
    try {
      await this.redis.set(key, '1', OWNER_TEXT_PASS_TTL_SECONDS);
    } catch {
      // Not kept: the text is judged again next time, as before SV3-4.
    }
  }
}
