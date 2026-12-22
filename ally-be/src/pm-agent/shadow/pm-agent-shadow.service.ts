import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import axios from 'axios';
import { LessThan, MoreThan, Repository } from 'typeorm';
import { AgentGatewayTokenService } from 'src/agent-gateway/agent-gateway-token.service';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { AppConfigService } from 'src/config/config.service';
import { LoggerService } from 'src/logger/logger.service';
import { PmAgentRun } from '../entity/pm-agent-run.entity';
import {
  PmAgentShadowRun,
  PmShadowStatus,
} from '../entity/pm-agent-shadow-run.entity';
import { PmRunStatus } from '../enum/pm-agent.enum';
import {
  PM_SHADOW,
  PM_SHADOW_AI_PATH,
  PM_SHADOW_GATE_TOOLS,
  PM_SHADOW_GATEWAY_AGENT,
  PM_SHADOW_WRITE_TOOLS,
  PM_PORT_NOTE_REF,
} from './pm-agent-shadow.constants';
import { PM_LANES } from '../lane/pm-lane-definitions';
import { returnedRows } from 'src/product-hub/front-door/hub-events';
import { pmFilingNote } from 'src/product-hub/generator/generator.rules';
import { PmAgentShadowPackerService } from './pm-agent-shadow-packer.service';
import {
  compareFindings,
  PmShadowFinding,
  toFinding,
} from './pm-shadow-compare';

/** Every lane tool any lane may be given (the token lists exactly these plus the gate's). */
export const PM_SHADOW_LANE_TOOLS: string[] = [
  ...new Set(Object.values(PM_LANES).flatMap((lane) => [...lane.tools])),
];

export interface PmShadowSubmit {
  spentUsd: number;
  findings: Array<{
    kind: string;
    category: string;
    lane?: string | null;
    payload: Record<string, any>;
    rank?: number;
    evidenceSources?: string[];
  }>;
  log: Record<string, unknown>;
  /** finished | budget_spent | failed, from the graph. */
  status: string;
  error?: string | null;
}

/**
 * The PM Agent's shadow (chunk 13g G2): after each finished TypeScript run, the same inputs go
 * to the LangGraph port in ally-ai, and both outputs and their comparison are stored here.
 *
 * Off unless `PM_AGENT_SHADOW_ENABLED=true` and someone holds PRODUCT_HUB (chunk 13g: with the
 * Hub off nothing of this chunk runs). It never touches the TS run: it starts only after
 * that run has finished, reads through the gateway, files nothing, and writes only
 * `pm_agent_shadow_*`. A failed shadow is recorded and never retried (the inputs would drift).
 */
@Injectable()
export class PmAgentShadowService {
  private readonly logger = LoggerService.getInstance(
    PmAgentShadowService.name,
  );
  private ticking = false;

  constructor(
    private readonly config: AppConfigService,
    private readonly tokens: AgentGatewayTokenService,
    private readonly packer: PmAgentShadowPackerService,
    @InjectRepository(PmAgentShadowRun)
    private readonly shadows: Repository<PmAgentShadowRun>,
    @InjectRepository(PmAgentRun)
    private readonly runs: Repository<PmAgentRun>,
    private readonly toggles: FeatureToggleService,
  ) {}

  get enabled(): boolean {
    return this.config.pmAgentShadowEnabled;
  }

  @Cron(PM_SHADOW.CRON)
  async tick(): Promise<void> {
    // G6: primary port runs also need their stale sweep, with the shadow setting off.
    if ((!this.enabled && !this.config.pmAgentPortPrimary) || this.ticking)
      return;
    this.ticking = true;
    try {
      const holders = await this.toggles
        .listEnabledHolderIds(FeatureToggleKey.PRODUCT_HUB)
        .catch(() => [] as number[]);
      if (!holders.length) return;
      await this.failStale();
      if (!this.enabled) return;
      const run = await this.nextRun();
      if (run) await this.start(run);
    } catch (error) {
      this.logger.error(
        `[PM_AGENT_SHADOW] Tick failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      this.ticking = false;
    }
  }

  /** The newest finished TS run that ran at least one lane and has no shadow yet. */
  async nextRun(now: Date = new Date()): Promise<PmAgentRun | null> {
    const recent = await this.runs.find({
      where: {
        status: PmRunStatus.COMPLETED,
        finishedAt: MoreThan(
          new Date(now.getTime() - PM_SHADOW.MAX_RUN_AGE_MS),
        ),
      },
      order: { finishedAt: 'DESC' },
      take: 5,
    });
    for (const run of recent) {
      // A run handed to the port (G6) is the port's own run, never a shadow.
      if ((run.lanes as any)?.handedOffToPort) continue;
      const lanes = (run.lanes as any)?.lanes ?? {};
      const revisions = (run.lanes as any)?.revisions ?? {};
      if (!Object.keys(lanes).length && !Object.keys(revisions).length)
        continue;
      if (await this.shadows.exist({ where: { tsRunId: run.id } })) continue;
      return run;
    }
    return null;
  }

  /** Claim (unique tsRunId), pack and hand to ally-ai. Returns the shadow id, or null. */
  async start(
    run: PmAgentRun,
    options: { primary?: boolean } = {},
  ): Promise<string | null> {
    // G6: a primary run (the TS run handed its lanes over) needs PM_AGENT_PORT_PRIMARY, not the
    // shadow setting; it has no TS findings to compare, and its recommendations become Hub notes.
    const primary = Boolean(options.primary);
    if (primary ? !this.config.pmAgentPortPrimary : !this.enabled) return null;
    const capUsd = Math.min(
      PM_SHADOW.MAX_CAP_USD,
      Number(run.reservedUsd) || 0,
    );
    const claimed: { id: string }[] = await this.shadows.query(
      `INSERT INTO "pm_agent_shadow_runs" ("tsRunId", "capUsd", "tsSpentUsd", "inputs")
       VALUES ($1::uuid, $2, $3, $4::jsonb) ON CONFLICT ("tsRunId") DO NOTHING RETURNING id`,
      [
        run.id,
        capUsd.toFixed(4),
        Number(run.spentUsd || 0).toFixed(4),
        // G6: a primary run is marked at the claim, so the budget counts it from the start.
        primary ? JSON.stringify({ primary: true }) : null,
      ],
    );
    const id = claimed?.[0]?.id;
    if (!id) return null;
    try {
      const scope = await this.packer.scope(run.id);
      const tsFindings = primary ? [] : await this.packer.tsFindings(run.id);
      const { body, summary } = await this.packer.pack({
        shadowRunId: id,
        run,
        scope,
        gatewayUrl: this.tokens.gatewayUrl(),
        token: this.tokens.sign({
          agent: PM_SHADOW_GATEWAY_AGENT,
          runId: id,
          tools: [
            ...PM_SHADOW_LANE_TOOLS,
            ...PM_SHADOW_GATE_TOOLS,
            ...PM_SHADOW_WRITE_TOOLS,
          ],
        }),
        capUsd,
      });
      await this.shadows.update(id, {
        inputs: (primary ? { ...summary, primary: true } : summary) as never,
        tsFindings: tsFindings as never,
      });
      const { apiUrl, outboundApiKey } = this.config.ai;
      await axios.post(`${apiUrl}${PM_SHADOW_AI_PATH}`, body, {
        headers: { 'x-api-key': outboundApiKey },
        timeout: PM_SHADOW.POST_TIMEOUT_MS,
      });
      this.logger.info(
        `[PM_AGENT_SHADOW] Started ${primary ? 'primary' : 'shadow'} ${id} for TS run ${run.id}`,
      );
      return id;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.fail(id, `could not start: ${message}`);
      return null;
    }
  }

  async isRunning(id: string): Promise<boolean> {
    return this.shadows.exist({
      where: { id, status: PmShadowStatus.RUNNING },
    });
  }

  /** The graph's one result (gateway `submit_shadow_result`): store it and compare. */
  async finish(
    id: string,
    result: PmShadowSubmit,
  ): Promise<Record<string, unknown>> {
    const row = await this.shadows.findOne({ where: { id } });
    if (!row || row.status !== PmShadowStatus.RUNNING) {
      return { ok: false, error: 'This shadow run is not running.' };
    }
    const shadowFindings: PmShadowFinding[] = (result.findings ?? []).map(
      (f, index) =>
        toFinding(`s${index + 1}`, f.kind, f.category, f.payload, {
          lane: f.lane ?? null,
          evidenceSources: f.evidenceSources,
        }),
    );
    const tsFindings = (row.tsFindings ?? []) as unknown as PmShadowFinding[];
    const spent = Math.max(0, Number(result.spentUsd) || 0);
    const comparison = compareFindings(tsFindings, shadowFindings, {
      tsUsd: Number(row.tsSpentUsd) || 0,
      shadowUsd: spent,
    });
    const failed = result.status === 'failed';
    await this.shadows.update(id, {
      status: failed ? PmShadowStatus.FAILED : PmShadowStatus.FINISHED,
      finishedAt: new Date(),
      shadowSpentUsd: spent.toFixed(4),
      shadowFindings: (result.findings ?? []) as never,
      shadowLog: { ...(result.log ?? {}), status: result.status } as never,
      comparison: comparison as never,
      error: result.error ? String(result.error).slice(0, 2000) : null,
    });
    const notes =
      !failed && (row.inputs as any)?.primary === true
        ? await this.copyToHub(id, result.findings ?? [])
        : 0;
    return {
      ok: true,
      matched: comparison.counts.matched,
      ...(notes ? { notes } : {}),
    };
  }

  /**
   * G6: a primary run's recommendations reach the Hub as notes with source `pm_agent`, in the
   * words G3 uses for TS filings (`pmFilingNote`), once each (`sourceRef` unique). Questions are
   * not copied, as G3 copies only filed recommendations. Never throws: the run is already stored.
   */
  async copyToHub(
    id: string,
    findings: PmShadowSubmit['findings'],
  ): Promise<number> {
    let n = 0;
    for (const [index, f] of findings.entries()) {
      if (f.kind !== 'recommendation') continue;
      const payload = (f.payload ?? {}) as Record<string, unknown>;
      const title = typeof payload.title === 'string' ? payload.title : '';
      if (!title.trim()) continue;
      try {
        const out = await this.shadows.query(
          `INSERT INTO "product_hub_notes" ("source", "authorUserId", "body", "input", "sourceRef")
           VALUES ('pm_agent', NULL, $1, 'typed', $2)
           ON CONFLICT ("sourceRef") WHERE "sourceRef" IS NOT NULL DO NOTHING
           RETURNING "id"`,
          [
            pmFilingNote({ title, payload }),
            `${PM_PORT_NOTE_REF}${id}:${index + 1}`,
          ],
        );
        if (returnedRows(out).length) n += 1;
      } catch (error) {
        this.logger.warn(
          `[PM_AGENT_SHADOW] Could not copy finding ${index + 1} of ${id} to the Hub: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
    return n;
  }

  async fail(id: string, error: string): Promise<void> {
    await this.shadows
      .update(
        { id, status: PmShadowStatus.RUNNING },
        {
          status: PmShadowStatus.FAILED,
          finishedAt: new Date(),
          error: error.slice(0, 2000),
        },
      )
      .catch(() => undefined);
  }

  async failStale(now: Date = new Date()): Promise<number> {
    const result = await this.shadows.update(
      {
        status: PmShadowStatus.RUNNING,
        startedAt: LessThan(new Date(now.getTime() - PM_SHADOW.STALE_MS)),
      },
      {
        status: PmShadowStatus.FAILED,
        finishedAt: now,
        error: 'stale: no result from ally-ai',
      },
    );
    return result.affected ?? 0;
  }
}
