import { Injectable, OnApplicationBootstrap, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AppConfigService } from '../../config/config.service';
import { LoggerService } from '../../logger/logger.service';
import { NotificationErrorType } from '../../notification/type/notification.error.type';
import { scheduledTaskRegistry } from '../../scheduler/registry/scheduled-task.registry';
import { AiTaskModelSource } from '../dto/ai-task.dto';
import {
  assessModels,
  catalogueFrom,
  ConfiguredModel,
  describeFinding,
  ModelFinding,
  modelIdOf,
} from '../util/model-shutdown.util';
import { AiTaskService } from './ai-task.service';

const OPENAI_MODELS_URL = 'https://api.openai.com/v1/models';
/** A start-up right after the daily run (or a crash loop) doesn't post the same alert again. */
const REALERT_AFTER_MS = 20 * 60 * 60 * 1000;

/**
 * A configured model that is shut down is never used silently (chunk CM1).
 *
 * At start-up and in the daily job, every model ally-be will send (each AI task this process
 * resolves, every Skills Store prompt's live model, every active LLM config) is checked against
 * OpenAI's model list. A model shutting down within 30 days, already shut down, or missing from the
 * list posts one alert to Ally's Slack channel; so does a check that can't run. ally-ai checks its
 * own settings the same way (`app/core/model_shutdown.py`).
 *
 * It only alerts. Nothing here changes a model, and nothing here can fail a request or start-up.
 */
@Injectable()
export class ModelShutdownService implements OnApplicationBootstrap {
  private readonly logger = LoggerService.getInstance(
    ModelShutdownService.name,
  );
  private lastAlertAt = Number.NEGATIVE_INFINITY;
  private lastAlertText = '';

  constructor(
    private readonly config: AppConfigService,
    private readonly aiTasks: AiTaskService,
    private readonly events: EventEmitter2,
    @Optional() @InjectDataSource() private readonly dataSource?: DataSource,
  ) {}

  onApplicationBootstrap(): void {
    scheduledTaskRegistry.register(
      'daily',
      'model-shutdown-check',
      async () => {
        await this.check();
      },
    );
    if (process.env.NODE_ENV === 'test') return;
    // In the background: start-up never waits for OpenAI.
    setTimeout(() => void this.check(), 30_000).unref?.();
  }

  /** Run once: alert on what needs moving. Never throws. Returns the findings (for tests). */
  async check(now = new Date()): Promise<ModelFinding[]> {
    let catalogue;
    try {
      catalogue = await this.fetchCatalogue();
    } catch (error) {
      this.alert(
        'Model shutdown check failed',
        `Could not read OpenAI's model list (${
          error instanceof Error ? error.message : 'unknown error'
        }); configured models were not checked`,
        now,
      );
      return [];
    }
    const findings = assessModels(
      await this.configuredModels(),
      catalogue,
      now,
    );
    if (findings.length) {
      this.alert(
        'Model shutting down',
        `Move these before their date: ${findings.map(describeFinding).join('; ')}`,
        now,
      );
    } else {
      this.logger.info(
        'Model shutdown check: every configured OpenAI model is current',
      );
    }
    return findings;
  }

  /** Everything ally-be will send. A source that can't be read is skipped and logged. */
  async configuredModels(): Promise<ConfiguredModel[]> {
    const out: ConfiguredModel[] = [];
    try {
      for (const task of await this.aiTasks.getTasks()) {
        // DOCUMENTED rows run in ally-ai or ally-ai-learn, which read their own env: ally-be can't
        // see their real value, and ally-ai checks its own.
        if (task.modelSource !== AiTaskModelSource.DEPLOYMENT) continue;
        const model = modelIdOf(task.effectiveModel);
        if (model) out.push({ where: `task ${task.id}`, model });
      }
    } catch (error) {
      this.logger.warn(
        `Model shutdown check: AI tasks unreadable: ${String(error)}`,
      );
    }
    if (!this.dataSource) return out;
    try {
      const prompts: Array<{ code: string; model: string }> =
        await this.dataSource.query(
          `SELECT p."promptCode" AS code, COALESCE(pv.model, p.model) AS model
           FROM prompts p
           LEFT JOIN prompts_versions pv
             ON pv."promptId" = p.id AND pv.version = p."currentVersion"
          WHERE p."isObsolete" = false AND COALESCE(pv.model, p.model) IS NOT NULL`,
        );
      for (const p of prompts)
        out.push({ where: `prompt ${p.code}`, model: p.model });
      const configs: Array<{ name: string; model: string }> =
        await this.dataSource.query(
          `SELECT name, config->>'model' AS model FROM llm_configs
          WHERE active = true AND config->>'model' IS NOT NULL`,
        );
      for (const c of configs)
        out.push({ where: `llm config ${c.name}`, model: c.model });
    } catch (error) {
      this.logger.warn(
        `Model shutdown check: model rows unreadable: ${String(error)}`,
      );
    }
    return out;
  }

  private async fetchCatalogue() {
    const apiKey = this.config.openai.apiKey;
    if (!apiKey) throw new Error('OPENAI_API_KEY is not set');
    const response = await fetch(OPENAI_MODELS_URL, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = (await response.json()) as {
      data?: Array<{ id: string; shutdown_date?: unknown }>;
    };
    return catalogueFrom(body.data ?? []);
  }

  private alert(type: string, message: string, now: Date): void {
    this.logger.error(`${type}: ${message}`);
    const repeat =
      message === this.lastAlertText &&
      now.getTime() - this.lastAlertAt < REALERT_AFTER_MS;
    if (repeat) return;
    this.lastAlertAt = now.getTime();
    this.lastAlertText = message;
    this.events.emit('exception', {
      statusCode: 500,
      timestamp: now.toISOString(),
      path: 'model-shutdown-check',
      message,
      type,
    } as NotificationErrorType);
  }
}
