import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AgentGatewayRegistry } from 'src/agent-gateway/agent-gateway.service';
import { AgentGatewayTokenService } from 'src/agent-gateway/agent-gateway-token.service';
import {
  AgentGatewayRefusal,
  AgentGatewayTool,
} from 'src/agent-gateway/agent-gateway.types';
import { LoggerService } from 'src/logger/logger.service';
import { PM_PIPELINE } from '../constants/pm-agent-pipeline.constants';
import { PmAgentShadowEvidence } from '../entity/pm-agent-shadow-evidence.entity';
import { PmAgentShadowRun } from '../entity/pm-agent-shadow-run.entity';
import { PmCardCategory, PmCardKind, PmLane } from '../enum/pm-agent.enum';
import { PmLaneToolsService } from '../lane/pm-lane-tools.service';
import { PmAgentPipelineStore } from '../pipeline/pm-agent-pipeline.store';
import {
  PmCandidate,
  PmEvidenceDraft,
  PmEvidenceRef,
} from '../pipeline/pm-pipeline.types';
import {
  PM_SHADOW_GATEWAY_AGENT,
  PM_SHADOW_GATE_TOOLS,
  PM_SHADOW_WRITE_TOOLS,
} from './pm-agent-shadow.constants';
import { PmAgentShadowPackerService } from './pm-agent-shadow-packer.service';
import {
  PM_SHADOW_LANE_TOOLS,
  PmAgentShadowService,
  PmShadowSubmit,
} from './pm-agent-shadow.service';
import {
  checkShadowCandidates,
  corpusWithoutRun,
  gateShadowCandidates,
} from './pm-shadow-gate';

const isObject = (value: unknown): value is Record<string, any> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/**
 * The shadow's tools on the shared agent gateway (agent `pm_agent_shadow`):
 *
 *  - the PM Agent lane tools, unchanged (PmLaneToolsService.execute), with their evidence
 *    going to `pm_agent_shadow_evidence` instead of `pm_agent_evidence`;
 *  - `pm_check_candidates`: the lane runner's per-candidate validation (for the repair round);
 *  - `pm_gate_candidates`: the pipeline's gate layers 1 and 2;
 *  - `submit_shadow_result` (the only write, to `pm_agent_shadow_runs`) and `renew_token`.
 *
 * Results are the TS tools' own fenced text, so both engines read the same thing (the fence is
 * the identity here: the lane tools fence and bound their own results, as in-process).
 */
@Injectable()
export class PmAgentShadowGatewayService implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(
    PmAgentShadowGatewayService.name,
  );

  constructor(
    private readonly registry: AgentGatewayRegistry,
    private readonly tokens: AgentGatewayTokenService,
    private readonly toolbox: PmLaneToolsService,
    private readonly store: PmAgentPipelineStore,
    private readonly packer: PmAgentShadowPackerService,
    private readonly shadow: PmAgentShadowService,
    @InjectRepository(PmAgentShadowEvidence)
    private readonly evidence: Repository<PmAgentShadowEvidence>,
    @InjectRepository(PmAgentShadowRun)
    private readonly shadows: Repository<PmAgentShadowRun>,
  ) {}

  onModuleInit(): void {
    this.registry.register({
      agent: PM_SHADOW_GATEWAY_AGENT,
      tools: this.gatewayTools(),
      isRunning: (runId) => this.shadow.isRunning(runId),
      fence: (value) => value,
      record: async (runId, call) => {
        if (call.outcome !== 'ok') {
          this.logger.info(
            `[PM_AGENT_SHADOW] ${runId} ${call.tool} ${call.outcome}: ${call.reason ?? ''}`,
          );
        }
      },
    });
  }

  gatewayTools(): AgentGatewayTool[] {
    const lane: AgentGatewayTool[] = PM_SHADOW_LANE_TOOLS.map((name) => ({
      name,
      kind: 'read',
      run: (input, ctx) => this.laneTool(name, input, ctx.runId),
    }));
    return [
      ...lane,
      {
        name: PM_SHADOW_GATE_TOOLS[0],
        kind: 'read',
        run: (input, ctx) => this.check(input, ctx.runId),
      },
      {
        name: PM_SHADOW_GATE_TOOLS[1],
        kind: 'read',
        run: (input, ctx) => this.gate(input, ctx.runId),
      },
      {
        name: PM_SHADOW_WRITE_TOOLS[0],
        kind: 'write',
        run: (input, ctx) =>
          this.shadow.finish(ctx.runId, input as unknown as PmShadowSubmit),
      },
      {
        name: PM_SHADOW_WRITE_TOOLS[1],
        kind: 'write',
        run: async (_input, ctx) => ({
          token: this.tokens.sign({
            agent: PM_SHADOW_GATEWAY_AGENT,
            runId: ctx.runId,
            tools: [
              ...PM_SHADOW_LANE_TOOLS,
              ...PM_SHADOW_GATE_TOOLS,
              ...PM_SHADOW_WRITE_TOOLS,
            ],
          }),
        }),
      },
    ];
  }

  /** Evidence goes to the shadow's own table, shaped as PmLaneToolsService.record shapes it. */
  sinkFor(shadowRunId: string) {
    return async (draft: PmEvidenceDraft): Promise<PmEvidenceRef> => {
      const serialised = JSON.stringify(draft.snapshot ?? null) ?? 'null';
      const excerpt = serialised.slice(
        0,
        PM_PIPELINE.CRITIC_EVIDENCE_MAX_CHARS,
      );
      const row = await this.evidence.save(
        this.evidence.create({
          shadowRunId,
          source: draft.source.slice(0, 32),
          kind: draft.kind.slice(0, 32),
          label: draft.label.slice(0, 200),
          excerpt,
        }),
      );
      return {
        id: row.id,
        source: draft.source,
        kind: draft.kind,
        label: draft.label.slice(0, 200),
        fetchedAt: row.fetchedAt ?? new Date(),
        excerpt,
      };
    };
  }

  async laneTool(
    name: string,
    input: Record<string, unknown>,
    shadowRunId: string,
  ): Promise<Record<string, unknown>> {
    const outcome = await this.toolbox.execute(name, input as never, {
      runId: shadowRunId,
      lane: PmLane.ANALYTICS,
      evidenceSink: this.sinkFor(shadowRunId),
    });
    return {
      ok: outcome.ok,
      modelResult: outcome.modelResult,
      evidence: outcome.evidence.map((ref) => ({
        id: ref.id,
        source: ref.source,
        kind: ref.kind,
        label: ref.label,
        fetchedAt: new Date(ref.fetchedAt).toISOString(),
        excerpt: ref.excerpt,
      })),
    };
  }

  private async runEvidence(
    shadowRunId: string,
  ): Promise<Map<string, PmEvidenceRef>> {
    const rows = await this.evidence.find({ where: { shadowRunId } });
    return new Map(
      rows.map((row) => [
        row.id,
        {
          id: row.id,
          source: row.source,
          kind: row.kind,
          label: row.label,
          fetchedAt: row.fetchedAt,
          excerpt: row.excerpt,
        },
      ]),
    );
  }

  async check(
    input: Record<string, unknown>,
    shadowRunId: string,
  ): Promise<Record<string, unknown>> {
    const lane = String(input.lane ?? '') as PmLane;
    if (!Object.values(PmLane).includes(lane)) {
      throw new AgentGatewayRefusal('unknown_lane');
    }
    const raw = Array.isArray(input.candidates) ? input.candidates : null;
    if (!raw) return { ok: false, error: 'candidates: must be an array' };
    const forced = isObject(input.forced)
      ? {
          category: input.forced.category as PmCardCategory | undefined,
          revisedFromCardId:
            (input.forced.revised_from_card_id as string | undefined) ?? null,
        }
      : undefined;
    const evidence = await this.runEvidence(shadowRunId);
    const max = Math.max(0, Math.min(10, Number(input.max_candidates) || 0));
    return checkShadowCandidates({
      lane,
      raw,
      maxCandidates: max,
      evidenceIds: new Set(evidence.keys()),
      forced,
    }) as unknown as Record<string, unknown>;
  }

  async gate(
    input: Record<string, unknown>,
    shadowRunId: string,
  ): Promise<Record<string, unknown>> {
    const list = Array.isArray(input.candidates) ? input.candidates : null;
    if (!list) return { ok: false, error: 'candidates: must be an array' };
    const candidates: PmCandidate[] = list.filter(isObject).map((c) => ({
      lane: String(c.lane ?? '') as PmLane,
      kind: String(c.kind ?? '') as PmCardKind,
      category: String(c.category ?? '') as PmCardCategory,
      payload: isObject(c.payload) ? c.payload : {},
      questionKey: c.questionKey ?? null,
      revisedFromCardId: c.revisedFromCardId ?? null,
      unblocks: c.unblocks === true,
    }));
    const row = await this.shadows.findOne({ where: { id: shadowRunId } });
    if (!row) throw new AgentGatewayRefusal('unknown_run');
    const [scope, evidence, tenantNames, productGoals, corpus] =
      await Promise.all([
        this.packer.scope(row.tsRunId),
        this.runEvidence(shadowRunId),
        this.store.tenantNames(),
        this.store.productGoalNames(),
        this.store.dedupeCorpus(),
      ]);
    return (await gateShadowCandidates({
      candidates,
      runEvidence: evidence,
      tenantNames,
      productGoals,
      corpus: corpusWithoutRun(
        corpus,
        new Set(scope.cardIds),
        new Set(scope.opportunityIds),
      ),
      isQuestionSuppressed: (key) => this.store.isQuestionSuppressed(key),
    })) as unknown as Record<string, unknown>;
  }
}
