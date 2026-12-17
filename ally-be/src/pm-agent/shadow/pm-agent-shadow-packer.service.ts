import { Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { modelPrices } from 'src/debrief/util/debrief-budget.util';
import { AgentSystemBlock } from 'src/llm-agent/type/agent-llm.type';
import {
  PM_PIPELINE,
  PM_BANDIT,
  PM_QUESTIONS,
  PM_CRITIC_SUBMIT_TOOL,
} from '../constants/pm-agent-pipeline.constants';
import { PmAgentCard } from '../entity/pm-agent-card.entity';
import { PmAgentFeedback } from '../entity/pm-agent-feedback.entity';
import { PmAgentRun } from '../entity/pm-agent-run.entity';
import {
  PmCardCategory,
  PmCardKind,
  PmLane,
  PmMemoryKind,
} from '../enum/pm-agent.enum';
import { PM_ROADMAP_READINESS_IDS, PM_CRITIC_RUBRIC } from '../gate/pm-critic';
import { metricCatalogBlock } from '../impact/metric-catalog';
import { submitCandidatesTool } from '../lane/pm-candidate';
import { PM_LANES } from '../lane/pm-lane-definitions';
import { PmLaneToolsService } from '../lane/pm-lane-tools.service';
import {
  exemplarBlock,
  memoryBlock,
  pickExemplars,
  sharedContextBlock,
  topMemory,
} from '../learning/pm-context';
import {
  computeLearnedStats,
  effectiveCategoryWeights,
} from '../learning/pm-lane-selector';
import {
  isActiveLesson,
  lessonCategoriesFor,
  lessonsBlock,
  topLessons,
} from '../lessons/pm-lessons-context';
import { PmAgentContextService } from '../pipeline/pm-agent-context.service';
import { PmAgentLlmService } from '../pipeline/pm-agent-llm.service';
import { PmAgentPipelineStore } from '../pipeline/pm-agent-pipeline.store';
import { fence } from '../util/fence.util';
import { istDate } from '../util/ist.util';
import {
  PM_SHADOW,
  PM_SHADOW_MODELS,
  PM_SHADOW_TASK_IDS,
} from './pm-agent-shadow.constants';
import { PmShadowFinding, toFinding } from './pm-shadow-compare';
import { digestWithoutCodes } from './pm-shadow-gate';

const joinBlocks = (blocks: AgentSystemBlock[]) =>
  blocks
    .map((block) => block.text)
    .filter(Boolean)
    .join('\n\n');

/** What the shadow knows about the TS run it shadows (and what the gateway gate needs). */
export interface PmShadowRunScope {
  tsRunId: string;
  cardIds: string[];
  opportunityIds: string[];
  opportunityCodes: string[];
}

/** The request body ally-ai's `POST /product-pm-agent/shadow-runs` takes (schemas.py). */
export interface PmShadowRequest {
  run_id: string;
  ts_run_id: string;
  gateway_url: string;
  token: string;
  cap_usd: number;
  prices: Record<string, { input_per_m: number; output_per_m: number }>;
  models: Record<
    'lane' | 'critic',
    { model: string; backup_model: string | null }
  >;
  limits: Record<string, number>;
  lanes: Array<Record<string, unknown>>;
  critic: Record<string, unknown>;
  rank: {
    slots: number;
    max_questions: number;
    category_weights: Record<string, number>;
  };
}

/**
 * Packs the inputs of one shadow run from one finished TS run, with the TS pipeline's own
 * functions (pipeline/pm-run-pipeline.ts `execute`, `laneSystem`, `laneBrief`): the same
 * prompts (Skills Store rows, resolved here), the same shared block, memory facts, lessons,
 * exemplars and metric catalog, the lanes the TS run actually ran with its degradation's
 * candidates per lane, the same critic text and the same ranking inputs. Nothing is written.
 *
 * Known drift, recorded in the notes: memory and decisions can change between the TS run and
 * this pack (minutes), and the Roadmap now holds what the TS run filed, so those entries are
 * taken out of the digest (and of the gate's corpus) by code.
 */
@Injectable()
export class PmAgentShadowPackerService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly store: PmAgentPipelineStore,
    private readonly context: PmAgentContextService,
    private readonly llm: PmAgentLlmService,
    private readonly toolbox: PmLaneToolsService,
  ) {}

  /** The TS run's own cards and the Roadmap entries they filed. */
  async scope(tsRunId: string): Promise<PmShadowRunScope> {
    const cards = await this.dataSource
      .getRepository(PmAgentCard)
      .find({ where: { runId: tsRunId } });
    const opportunityIds = cards
      .map((card) => card.roadmapOpportunityId)
      .filter((id): id is string => Boolean(id));
    const codes: { code: string | null }[] = opportunityIds.length
      ? await this.dataSource.query(
          `SELECT code FROM roadmap_opportunities WHERE id = ANY($1::uuid[])`,
          [opportunityIds],
        )
      : [];
    return {
      tsRunId,
      cardIds: cards.map((card) => card.id),
      opportunityIds,
      opportunityCodes: codes
        .map((row) => row.code)
        .filter((code): code is string => Boolean(code)),
    };
  }

  /** The TS run's findings: every card it created, in rank order. */
  async tsFindings(tsRunId: string): Promise<PmShadowFinding[]> {
    const cards = await this.dataSource.getRepository(PmAgentCard).find({
      where: { runId: tsRunId },
      order: { rank: 'DESC', createdAt: 'ASC' },
    });
    return cards.map((card) =>
      toFinding(card.id, card.kind, card.category, card.payload),
    );
  }

  async pack(input: {
    shadowRunId: string;
    run: PmAgentRun;
    scope: PmShadowRunScope;
    gatewayUrl: string;
    token: string;
    capUsd: number;
  }): Promise<{ body: PmShadowRequest; summary: Record<string, unknown> }> {
    const { run, scope } = input;
    const now = new Date();
    const log = (run.lanes ?? {}) as Record<string, any>;
    const settings = await this.store.getSettings();
    const [outcomeRows, memory, shared, occupancy] = await Promise.all([
      this.store.outcomeRows(PM_BANDIT.LOOKBACK_DAYS),
      this.store.activeMemory(),
      this.context.sharedContext(settings),
      this.store.countQueueOccupancy(),
    ]);
    const sharedBlock = sharedContextBlock({
      ...shared,
      roadmap: digestWithoutCodes(
        shared.roadmap,
        new Set(scope.opportunityCodes),
      ),
    });
    const facts = memory.filter(
      (m) => m.kind === PmMemoryKind.FACT && m.active,
    );
    const lessons = memory.filter((m) => isActiveLesson(m, now));
    const stats = computeLearnedStats(outcomeRows, now);

    // The slots the TS run had: what is free now, plus what its own cards took.
    const ownOpen = scope.cardIds.length;
    const freeAtStart = Math.max(
      0,
      Math.min(settings.queueCap, settings.queueCap - occupancy + ownOpen),
    );
    const candidatesPerLane = Number(
      log.degrade?.candidatesPerLane ?? PM_PIPELINE.MAX_CANDIDATES_PER_LANE,
    );

    const laneSystem = async (lane: PmLane) => {
      const definition = PM_LANES[lane];
      const prompt = await this.llm.loadPrompt(definition.promptCode);
      return {
        version: prompt.version,
        system: joinBlocks([
          { text: prompt.text },
          sharedBlock,
          {
            text: [
              memoryBlock(topMemory(facts, definition.topic, now)),
              lessonsBlock(
                topLessons(lessons, now, {
                  lane,
                  categories: lessonCategoriesFor(lane),
                }),
              ),
              exemplarBlock(pickExemplars(outcomeRows, definition.topic)),
              metricCatalogBlock(),
            ].join('\n\n'),
          },
        ]),
      };
    };
    const laneBrief = (lane: PmLane, maxCandidates: number) => {
      const solid = facts.length >= PM_QUESTIONS.SOLID_MEMORY_FACTS;
      return [
        `Lane: ${lane}. Today (IST): ${istDate(new Date(run.startedAt))}.`,
        `The review queue has ${freeAtStart} free slot(s); propose at most ${maxCandidates} candidate(s).`,
        solid
          ? 'Memory holds enough context: prefer recommendations; at most about one in three candidates may be a question.'
          : 'Memory is still thin: where a decision depends on knowledge no tool can retrieve, a question is the right candidate.',
        'Research with the tools first, then call submit_candidates once. An empty list is a valid answer.',
      ].join('\n');
    };
    const lanePack = async (
      lane: PmLane,
      maxCandidates: number,
      userMessage: string,
      forced: { category: string; revised_from_card_id: string } | null,
    ) => {
      const definition = PM_LANES[lane];
      const { system, version } = await laneSystem(lane);
      const submit = submitCandidatesTool(maxCandidates);
      return {
        lane,
        task_id: PM_SHADOW_TASK_IDS.LANE,
        ts_task_id: definition.taskId,
        prompt_code: definition.promptCode,
        prompt_version: version,
        system,
        user_message: userMessage,
        tools: await this.toolbox.definitions(definition.tools),
        submit_tool: {
          name: submit.name,
          description: submit.description,
          input_schema: submit.input_schema,
        },
        max_candidates: maxCandidates,
        forced,
      };
    };

    // The lanes the TS run actually ran (its log), in its order; revisions first, read-only.
    const ranLanes = Object.keys(log.lanes ?? {}).filter((lane) =>
      Object.values(PmLane).includes(lane as PmLane),
    ) as PmLane[];
    const revisionIds = Object.entries(log.revisions ?? {})
      .filter(
        ([, entry]: [string, any]) =>
          entry?.outcome && !['cancelled', 'taken'].includes(entry.outcome),
      )
      .map(([id]) => id);
    const feedbackRows = revisionIds.length
      ? await this.dataSource
          .getRepository(PmAgentFeedback)
          .find({ where: { id: In(revisionIds) } })
      : [];
    const feedbackCards = feedbackRows.length
      ? await this.dataSource
          .getRepository(PmAgentCard)
          .find({ where: { id: In(feedbackRows.map((f) => f.cardId)) } })
      : [];

    const lanes: Array<Record<string, unknown>> = [];
    for (const row of feedbackRows) {
      const card = feedbackCards.find((c) => c.id === row.cardId);
      if (!card) continue;
      lanes.push(
        await lanePack(
          PmLane.REVISIONS,
          1,
          [
            'Revise the card below so it addresses the admin feedback. Re-fetch the evidence you',
            'need with the tools: only evidence ids returned in THIS run may be cited. Submit',
            'exactly one candidate (a recommendation, or a question if the feedback cannot be',
            'addressed without knowledge you cannot retrieve).',
            '',
            `## The original card (${card.kind}, ${card.category})`,
            '```json',
            JSON.stringify(card.payload ?? {}, null, 1).slice(0, 6000),
            '```',
            '',
            '## The admin feedback',
            fence(
              'admin_feedback',
              { chips: (row.chips ?? []).join(',') },
              row.text,
              2000,
            ),
          ].join('\n'),
          { category: card.category, revised_from_card_id: card.id },
        ),
      );
    }
    for (const lane of ranLanes) {
      if (lane === PmLane.REVISIONS) continue;
      lanes.push(
        await lanePack(
          lane,
          candidatesPerLane,
          laneBrief(lane, candidatesPerLane),
          null,
        ),
      );
    }

    const criticPrompt = await this.llm.loadPrompt('pm_agent_critic');
    const memoryText = [
      memoryBlock(
        topMemory(facts, 'scope risk decision strategy rejected', now),
      ),
      lessonsBlock(topLessons(lessons, now)),
    ]
      .filter(Boolean)
      .join('\n\n');
    const weights = effectiveCategoryWeights(settings.categoryWeights, stats);
    const slots = freeAtStart;
    const maxQuestions =
      facts.length >= PM_QUESTIONS.SOLID_MEMORY_FACTS
        ? Math.max(1, Math.floor(slots * PM_QUESTIONS.MAX_SHARE_WHEN_SOLID))
        : slots;

    const body: PmShadowRequest = {
      run_id: input.shadowRunId,
      ts_run_id: run.id,
      gateway_url: input.gatewayUrl,
      token: input.token,
      cap_usd: input.capUsd,
      prices: modelPrices(Object.values(PM_SHADOW_MODELS)),
      models: {
        lane: {
          model: PM_SHADOW_MODELS.LANE,
          backup_model: PM_SHADOW_MODELS.BACKUP,
        },
        critic: {
          model: PM_SHADOW_MODELS.CRITIC,
          backup_model: PM_SHADOW_MODELS.BACKUP,
        },
      },
      limits: {
        max_passes: PM_PIPELINE.MAX_PASSES,
        max_tool_calls_per_pass: PM_PIPELINE.MAX_TOOL_CALLS_PER_PASS,
        lane_max_tokens: PM_PIPELINE.LANE_MAX_TOKENS,
        submit_max_tokens: PM_PIPELINE.SUBMIT_MAX_TOKENS,
        critic_max_tokens: PM_PIPELINE.CRITIC_MAX_TOKENS,
        lane_timeout_s: PM_PIPELINE.LANE_TIMEOUT_MS / 1000,
        run_timeout_s: PM_PIPELINE.RUN_TIMEOUT_MS / 1000,
        call_timeout_s: PM_PIPELINE.CALL_TIMEOUT_MS / 1000,
        critic_share: PM_PIPELINE.CRITIC_SHARE,
        lane_max_share: PM_PIPELINE.LANE_MAX_SHARE,
        critic_max_candidates: 12,
        critic_evidence_max_chars: PM_PIPELINE.CRITIC_EVIDENCE_MAX_CHARS,
      },
      lanes,
      critic: {
        task_id: PM_SHADOW_TASK_IDS.CRITIC,
        ts_task_id: 'pm-agent-critic',
        prompt_code: 'pm_agent_critic',
        prompt_version: criticPrompt.version,
        system: joinBlocks([
          { text: criticPrompt.text },
          sharedBlock,
          { text: memoryText },
        ]),
        submit_tool_name: PM_CRITIC_SUBMIT_TOOL,
        readiness_ids: PM_ROADMAP_READINESS_IDS,
        rubric: [...PM_CRITIC_RUBRIC],
        categories: Object.values(PmCardCategory),
        kinds: Object.values(PmCardKind),
      },
      rank: { slots, max_questions: maxQuestions, category_weights: weights },
    };
    return {
      body,
      summary: {
        lanes: lanes.map((lane) => lane.lane),
        revisions: feedbackRows.length,
        candidatesPerLane,
        slots,
        maxQuestions,
        facts: facts.length,
        lessons: lessons.length,
        excludedOpportunityCodes: scope.opportunityCodes,
        promptVersions: Object.fromEntries(
          lanes.map((lane) => [
            lane.prompt_code as string,
            lane.prompt_version,
          ]),
        ),
        maxCapUsd: PM_SHADOW.MAX_CAP_USD,
      },
    };
  }
}
