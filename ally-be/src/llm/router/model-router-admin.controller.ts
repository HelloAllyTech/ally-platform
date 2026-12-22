import { FAILED_CALL_SQL, LIVE_CALL_SQL } from './model-call-sql';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { DataSource } from 'typeorm';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import {
  jobEditable,
  ModelRouterConfigService,
} from './model-router-config.service';
import { ModelRouterKeyService } from './model-router-key.service';
import { ModelRouterSettingsService } from './model-router-settings.service';
import { BUILDER_MODEL_ALLOWLIST } from './openrouter-model';
import { ROUTER_TABLE } from './router-table.constants';
import { routerStage } from './router-stages';
import { mayRoute, safetyAllyModel } from './recipe/safety-catalogue';
import { allyModelFor } from './recipe/ally-model';
import { retiresOn } from '../constants/model-retirement.constants';

export class SetJobModelsDto {
  @ApiPropertyOptional({
    nullable: true,
    description: 'Null: the code default',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  model?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Null: the code default',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  fallbackModel?: string | null;
}

export class SetJobOnDto {
  @ApiProperty() @IsBoolean() onOpenRouter!: boolean;
}

export class SetAllowlistDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(60)
  @IsString({ each: true })
  @MaxLength(120, { each: true })
  models!: string[];
}

export class SetKeyDto {
  @ApiProperty({ description: 'Write-only: never returned' })
  @IsString()
  @MaxLength(400)
  apiKey!: string;
}

export class SetEmergencyDto {
  @ApiProperty() @IsBoolean() sendAllDirect!: boolean;
}

const WINDOWS = { '1h': '1 hour', '24h': '24 hours', '7d': '7 days' } as const;
type LiveWindow = keyof typeof WINDOWS;

/**
 * MESH1: Assistants admin → Models & routing. Ally staff see what the router is doing and
 * change its job map, its model list, which jobs go through OpenRouter, the OpenRouter key and
 * the emergency switch. Gated like Pricing & costs (costs toggle and system access).
 *
 * Crisis and safety jobs are shown but never changed here. The key is write-only: no response
 * carries it, only its last 4 characters. Every change is logged with who made it.
 */
@ApiTags('Model router (Ally admin)')
@ApiBearerAuth()
@ApiSecurity('access-token')
@RequireFeatureToggle(FeatureToggleKey.MANAGE_COSTS)
@Controller('v1/admin/model-router')
export class ModelRouterAdminController {
  constructor(
    private readonly settings: ModelRouterSettingsService,
    private readonly config: ModelRouterConfigService,
    private readonly keys: ModelRouterKeyService,
    private readonly dataSource: DataSource,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Router status, the job map, the model list and the key status',
  })
  async overview() {
    const [config, table, jobsOn, allowlist, key, global, unavailable] =
      await Promise.all([
        this.config.config(),
        this.config.table(),
        this.config.jobsOn(),
        this.config.allowlist(),
        this.keys.status(),
        this.settings.global(),
        this.settings.unavailableModels(),
      ]);
    const code = new Map(ROUTER_TABLE.map((job) => [job.id, job]));
    return {
      status: {
        routerEnabled: this.settings.enabled(),
        key,
        sendAllDirect: global.sendAllDirect,
        sendAllDirectChangedBy: global.updatedBy ?? null,
        sendAllDirectChangedAt: global.updatedAt ?? null,
        jobsSource: config.jobsOn ? 'screen' : 'env',
        jobsChanged: config.jobsChanged,
      },
      jobs: table.map((job) => {
        const override = config.overrides.get(job.id);
        return {
          id: job.id,
          stage: routerStage(job.id),
          runtime: job.runtime,
          kind: job.kind,
          path: job.path,
          crisis: !!job.crisis,
          safety: !!job.safety,
          editable: jobEditable(job),
          // RO1 C: shown "Always direct", with no switch, unless the safety catalogue routes it.
          alwaysDirect: job.path !== 'openrouter' || !mayRoute(job.id),
          onOpenRouter:
            job.path === 'openrouter' && mayRoute(job.id) && jobsOn.has(job.id),
          model: job.model,
          fallbackModel: job.fallbackModel,
          codeModel: code.get(job.id)?.model ?? null,
          // FX20 H: the model Ally runs the job on today and its end date, on every row.
          runsOn: runsOn(job.id, job, table),
          retiresOn: retiresOn(runsOn(job.id, job, table)),
          codeFallbackModel: code.get(job.id)?.fallbackModel ?? null,
          changedBy: override?.setBy ?? null,
          changedAt: override?.setAt ?? null,
        };
      }),
      models: {
        list: allowlist,
        source: config.allowlist ? 'screen' : 'code',
        changed: config.allowlistChanged,
        codeList: BUILDER_MODEL_ALLOWLIST,
        expired: [...unavailable.expired],
        noStrictProvider: [...unavailable.noStrictProvider],
        // FX20 H: the end date of each listed model that has one.
        retiresOn: Object.fromEntries(
          allowlist.map((m) => [m, retiresOn(m)] as const).filter(([, d]) => d),
        ),
      },
    };
  }

  @Get('live')
  @ApiOperation({
    summary: 'Calls per job from the call log: counts, failures, time, cost',
  })
  async live(@Query('window') window: string = '24h') {
    const key: LiveWindow = window in WINDOWS ? (window as LiveWindow) : '24h';
    const span = WINDOWS[key];
    // RO1 F (M12-4): live traffic only, one row per job and route; a hedge's cancelled loser
    // is not a failure.
    const jobs: Array<Record<string, any>> = await this.dataSource.query(
      `SELECT job, route,
              count(*)::int AS calls,
              count(*) FILTER (WHERE ${FAILED_CALL_SQL})::int AS failed,
              count(*) FILTER (WHERE fallback_used)::int AS fallbacks,
              count(*) FILTER (WHERE route = 'openrouter')::int AS via_openrouter,
              count(*) FILTER (WHERE route IN ('emergency_direct', 'crisis_direct_fallback'))::int AS direct_rescues,
              percentile_disc(0.5) WITHIN GROUP (ORDER BY latency_ms) AS p50_ms,
              percentile_disc(0.95) WITHIN GROUP (ORDER BY latency_ms) AS p95_ms,
              coalesce(sum(cost_micros), 0)::bigint AS cost_micros,
              mode() WITHIN GROUP (ORDER BY coalesce(model_served, model_requested)) AS top_model,
              mode() WITHIN GROUP (ORDER BY provider_served) AS top_provider,
              max(occurred_at) AS last_call
         FROM model_calls
        WHERE occurred_at > now() - $1::interval AND ${LIVE_CALL_SQL}
        GROUP BY job, route ORDER BY calls DESC`,
      [span],
    );
    const errors: Array<Record<string, any>> = await this.dataSource.query(
      `SELECT job, error_code, count(*)::int AS calls, max(occurred_at) AS last_seen
         FROM model_calls
        WHERE occurred_at > now() - $1::interval AND ${FAILED_CALL_SQL}
          AND ${LIVE_CALL_SQL}
        GROUP BY job, error_code ORDER BY calls DESC LIMIT 20`,
      [span],
    );
    return {
      window: key,
      jobs: jobs.map((row) => ({
        job: row.job,
        route: row.route,
        calls: row.calls,
        failed: row.failed,
        fallbacks: row.fallbacks,
        viaOpenRouter: row.via_openrouter,
        directRescues: row.direct_rescues,
        p50Ms: row.p50_ms === null ? null : Number(row.p50_ms),
        p95Ms: row.p95_ms === null ? null : Number(row.p95_ms),
        costUsd: Number(row.cost_micros) / 1e6,
        topModel: row.top_model,
        topProvider: row.top_provider,
        lastCall: row.last_call,
      })),
      errors: errors.map((row) => ({
        job: row.job,
        errorCode: row.error_code,
        calls: row.calls,
        lastSeen: row.last_seen,
      })),
    };
  }

  @Put('jobs/:id/models')
  @ApiOperation({
    summary:
      "Set a job's standard and fallback model (not crisis or safety jobs)",
  })
  async setJobModels(
    @Param('id') id: string,
    @Body() body: SetJobModelsDto,
    @CurrentUser() user: TokenUser,
  ) {
    return this.config.setJobModels(id, body, user.id);
  }

  @Delete('jobs/:id/models')
  @ApiOperation({ summary: "Reset a job's models to the code default" })
  async resetJob(@Param('id') id: string, @CurrentUser() user: TokenUser) {
    return this.config.resetJob(id, user.id);
  }

  @Put('jobs/:id/route')
  @ApiOperation({ summary: 'Send a job through OpenRouter, or back to direct' })
  async setJobOn(
    @Param('id') id: string,
    @Body() body: SetJobOnDto,
    @CurrentUser() user: TokenUser,
  ) {
    const jobs = await this.config.setJobOn(id, body.onOpenRouter, user.id);
    return { jobsOn: [...jobs].sort() };
  }

  @Put('models')
  @ApiOperation({
    summary: 'Save the model list admins may map and builders may choose',
  })
  async setAllowlist(
    @Body() body: SetAllowlistDto,
    @CurrentUser() user: TokenUser,
  ) {
    return { list: await this.config.setAllowlist(body.models, user.id) };
  }

  @Put('key')
  @ApiOperation({ summary: 'Set or replace the OpenRouter key (write-only)' })
  async setKey(@Body() body: SetKeyDto, @CurrentUser() user: TokenUser) {
    return this.keys.set(body.apiKey, user.id);
  }

  @Delete('key')
  @ApiOperation({ summary: 'Remove the OpenRouter key set on the screen' })
  async removeKey(@CurrentUser() user: TokenUser) {
    return this.keys.remove(user.id);
  }

  @Post('key/test')
  @ApiOperation({
    summary: "Ask OpenRouter for the key's limit and what's left",
  })
  async testKey() {
    return this.keys.test();
  }

  @Patch('emergency')
  @ApiOperation({
    summary: 'Emergency switch: every Assistants call straight to its vendor',
  })
  async setEmergency(
    @Body() body: SetEmergencyDto,
    @CurrentUser() user: TokenUser,
  ) {
    const global = await this.settings.setSendAllDirect(
      body.sendAllDirect,
      user.id,
    );
    return {
      sendAllDirect: global.sendAllDirect,
      sendAllDirectChangedBy: global.updatedBy ?? null,
      sendAllDirectChangedAt: global.updatedAt ?? null,
    };
  }
}

/** FX20 H: the model a job runs on as Ally runs it (safety catalogue, mapping, code, registry). */
function runsOn(
  jobId: string,
  job: { model?: string | null; crisis?: boolean; safety?: boolean },
  table: ReadonlyArray<{ id: string; model?: string | null }>,
): string | null {
  const safety = job.crisis || job.safety ? safetyAllyModel(jobId) : null;
  return (
    safety ??
    allyModelFor(jobId, new Map(table.map((j) => [j.id, { model: j.model }])))
  );
}
