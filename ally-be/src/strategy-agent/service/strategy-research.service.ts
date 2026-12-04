import { Injectable } from '@nestjs/common';
import {
  STRATEGY_BUDGET,
  STRATEGY_TASK_IDS,
} from '../constants/strategy-agent.constants';
import { StrategyModelRole } from '../enum/strategy-agent.enum';
import { StrategyEvidence } from '../entity/strategy-evidence.entity';
import {
  cleanEvidence,
  EVIDENCE_TOOL,
  EVIDENCE_TOOL_NAME,
} from '../engine/strategy-schemas';
import { StrategyToolsService } from '../tools/strategy-tools.service';
import type { StrategyModelChoices } from '../type/strategy-agent.type';
import { fenceScrub } from '../util/strategy-fence.util';
import { StrategyRunLedger } from '../util/strategy-ledger';
import { StrategyEvidenceService } from './strategy-evidence.service';
import { StrategyLlmService, StrategyTarget } from './strategy-llm.service';

export interface StrategyResearchBrief {
  /** Questions to answer, most important first. */
  questions: string[];
  /** Extra context for the researcher (the model summary, what is known). */
  context?: string;
}

export interface StrategyResearchOutcome {
  evidence: StrategyEvidence[];
  /** Brief questions the research answered, with the evidence ids that support each. */
  answers: Array<{ question: string; answer: string; evidenceIds: string[] }>;
  status: string;
  activity: string[];
}

interface ResearchRunInput {
  brief: StrategyResearchBrief;
  ledger: StrategyRunLedger;
  runId: string | null;
  choices: StrategyModelChoices;
  cheaper: boolean;
  ownerUserId: number | null;
  maxIterations?: number;
}

/**
 * The research sub-agents (spec §5, §8). The internal researcher reads Ally's own sources through
 * the fenced tools; the web researcher uses the provider's web search for market facts. Both end
 * with submit_evidence, and what they submit is scrubbed and stored in the evidence ledger, so a
 * fact is found once and cited everywhere after.
 */
@Injectable()
export class StrategyResearchService {
  constructor(
    private readonly llm: StrategyLlmService,
    private readonly tools: StrategyToolsService,
    private readonly evidence: StrategyEvidenceService,
  ) {}

  async internal(input: ResearchRunInput): Promise<StrategyResearchOutcome> {
    const [system, target] = await Promise.all([
      this.llm.loadPrompt('strategy_agent_researcher'),
      this.llm.resolveTarget({
        role: StrategyModelRole.RESEARCHER,
        taskId: STRATEGY_TASK_IDS.RESEARCHER,
        promptCode: 'strategy_agent_researcher',
        choices: input.choices,
        cheaper: input.cheaper,
      }),
    ]);
    return this.loop({
      ...input,
      system,
      target,
      taskId: STRATEGY_TASK_IDS.RESEARCHER,
      promptCode: 'strategy_agent_researcher',
      tools: this.tools.definitions(),
      webSearchUses: 0,
      sourceFallback: 'manual',
    });
  }

  /** Market research on the web; null when no Anthropic key is configured here. */
  async web(
    input: ResearchRunInput & { searches?: number },
  ): Promise<StrategyResearchOutcome | null> {
    const target = this.llm.webResearchTarget(input.choices, input.cheaper);
    if (!target) return null;
    const searches = input.searches ?? 5;
    // The provider bills each search; reserve the whole allowance up front.
    if (!input.ledger.charge(searches * STRATEGY_BUDGET.WEB_SEARCH_USD)) {
      return { evidence: [], answers: [], status: 'budget', activity: [] };
    }
    const system = await this.llm.loadPrompt('strategy_agent_web_researcher');
    return this.loop({
      ...input,
      system,
      target,
      taskId: STRATEGY_TASK_IDS.WEB_RESEARCHER,
      promptCode: 'strategy_agent_web_researcher',
      tools: [],
      webSearchUses: searches,
      sourceFallback: 'web',
      maxIterations: input.maxIterations ?? 4,
    });
  }

  private async loop(
    input: ResearchRunInput & {
      system: string;
      target: StrategyTarget;
      taskId: string;
      promptCode: string;
      tools: ReturnType<StrategyToolsService['definitions']>;
      webSearchUses: number;
      sourceFallback: string;
    },
  ): Promise<StrategyResearchOutcome> {
    let submitted: { evidence: unknown; answers: unknown } | null = null;
    const activity: string[] = [];
    const questions = input.brief.questions.slice(0, 12);
    const user = [
      '<brief>',
      ...questions.map((q, i) => `${i + 1}. ${fenceScrub(q)}`),
      '</brief>',
      input.brief.context ? `\n<model>\n${input.brief.context}\n</model>` : '',
      `\nResearch these, then call ${EVIDENCE_TOOL_NAME} once.`,
    ].join('\n');
    const result = await this.llm.research({
      taskId: input.taskId,
      promptCode: input.promptCode,
      target: input.target,
      system: input.system,
      user,
      tools: [...input.tools, EVIDENCE_TOOL],
      execute: async (name, args) => {
        if (name === EVIDENCE_TOOL_NAME) {
          submitted = { evidence: args?.evidence, answers: args?.answers };
          return {
            modelResult: JSON.stringify({
              ok: true,
              recorded: true,
              note: 'Recorded. You are done.',
            }),
            summary: 'Recorded findings',
            ok: true,
          };
        }
        const outcome = await this.tools.execute(name, args, {
          userId: input.ownerUserId,
          runId: input.runId,
          charge: (usd) => input.ledger.charge(usd),
        });
        activity.push(`${this.tools.describe(name, args)}: ${outcome.summary}`);
        return outcome;
      },
      describe: (name, args) =>
        name === EVIDENCE_TOOL_NAME
          ? 'Recording findings'
          : this.tools.describe(name, args),
      ledger: input.ledger,
      runId: input.runId,
      webSearchUses: input.webSearchUses,
      maxIterations: input.maxIterations,
    });
    const got = submitted as { evidence: unknown; answers: unknown } | null;
    if (!got)
      return { evidence: [], answers: [], status: result.status, activity };
    const cleaned = cleanEvidence(got.evidence, input.sourceFallback);
    const stored = cleaned.length
      ? await this.evidence.add(cleaned, input.runId)
      : [];
    const idByRawIndex = new Map<number, string>();
    cleaned.forEach((item, j) => {
      if (stored[j]) idByRawIndex.set(item.rawIndex, stored[j].id);
    });
    const answers = (Array.isArray(got.answers) ? got.answers : [])
      .slice(0, 20)
      .map((a: any) => ({
        question: fenceScrub(String(a?.question ?? '')).slice(0, 400),
        answer: fenceScrub(String(a?.answer ?? '')).slice(0, 800),
        evidenceIds: (Array.isArray(a?.evidenceIndexes)
          ? a.evidenceIndexes
          : []
        )
          .map((i: unknown) => idByRawIndex.get(Number(i)))
          .filter(Boolean) as string[],
      }))
      .filter((a) => a.question && a.answer);
    return { evidence: stored, answers, status: result.status, activity };
  }
}
