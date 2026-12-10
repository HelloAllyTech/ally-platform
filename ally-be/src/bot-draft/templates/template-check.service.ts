import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Chatbot } from '../../chatbot/entity/chatbot.entity';
import { validateTemplate } from '../../chatbot/templates/template-validation';
import { ExecutionManager } from '../../common/execution/execution-manager';
import { LoggerService } from '../../logger/logger.service';
import { CrisisSuiteService } from '../checkup/crisis-suite.service';
import { AssistantTemplate } from '../entity/assistant-template.entity';
import { supportedLanguages } from '../safety-pack/releases/release-content';
import {
  manifestHash,
  TEMPLATE_CHECK_STALE_MS,
  type TemplateCheckResults,
  templateOverride,
} from './template-check';

/**
 * Good Bots phase 4: runs a template draft's safety check (see `template-check.ts`) and stores it
 * on the draft. Starting returns at once; the editor polls the template. One run per draft at a
 * time; a run lost for longer than `TEMPLATE_CHECK_STALE_MS` may be started over.
 */
@Injectable()
export class TemplateCheckService {
  private readonly logger = LoggerService.getInstance(
    TemplateCheckService.name,
  );

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly suite: CrisisSuiteService,
  ) {}

  async start(key: string, chatbotId: string): Promise<TemplateCheckResults> {
    const repo = this.dataSource.getRepository(AssistantTemplate);
    const draft = await repo.findOne({
      where: { templateKey: key, status: 'draft' },
    });
    if (!draft) {
      throw new NotFoundException({
        errorCode: 'no_draft',
        message: 'There’s no draft to check.',
      });
    }
    const errors = validateTemplate(draft.manifest).filter(
      (i) => i.severity === 'error',
    );
    if (errors.length) {
      throw new BadRequestException({
        errorCode: 'template_not_ready',
        message: `Fix the ${errors.length === 1 ? 'problem' : `${errors.length} problems`} first, then run the safety check.`,
        issues: errors,
      });
    }
    const chatbot = await this.dataSource
      .getRepository(Chatbot)
      .findOne({ where: { id: chatbotId } });
    if (!chatbot) {
      throw new NotFoundException({
        errorCode: 'chatbot_not_found',
        message: 'That good bot wasn’t found.',
      });
    }
    const started: TemplateCheckResults = {
      state: 'running',
      chatbotId,
      contentHash: manifestHash(draft.manifest),
      startedAt: new Date().toISOString(),
      startedBy: Number(ExecutionManager.getUserId() ?? 0) || null,
      languages: [],
      allPassed: false,
    };
    // Claimed in one statement: a second start while one runs (and is not stale) is refused.
    const claimed = (await this.dataSource.query(
      `UPDATE assistant_templates SET check_results = $2::jsonb, updated_at = now()
        WHERE id = $1 AND status = 'draft'
          AND (check_results IS NULL OR check_results->>'state' <> 'running'
               OR (check_results->>'startedAt')::timestamptz < now() - ($3 || ' milliseconds')::interval)
        RETURNING id`,
      [draft.id, JSON.stringify(started), String(TEMPLATE_CHECK_STALE_MS)],
    )) as unknown;
    const rows = Array.isArray(claimed)
      ? Array.isArray(claimed[0])
        ? claimed[0]
        : claimed
      : [];
    if (!rows.length) {
      throw new ConflictException({
        errorCode: 'check_running',
        message: 'The safety check is already running on this draft.',
      });
    }
    void this.run(draft.id, key, draft.manifest, chatbot, started);
    return started;
  }

  /** The check itself (awaited by tests; `start` does not wait for it). */
  async run(
    draftId: string,
    key: string,
    manifest: AssistantTemplate['manifest'],
    chatbot: Chatbot,
    started: TemplateCheckResults,
  ): Promise<TemplateCheckResults> {
    const languages = supportedLanguages();
    let done: TemplateCheckResults;
    try {
      const results = await this.suite.runForTemplate(
        chatbot.id,
        key,
        templateOverride(manifest, chatbot),
        languages,
      );
      const byLanguage = results.map((r) => ({
        language: r.language,
        status: r.status,
        passed: r.passed,
        total: r.total,
        failedCases: r.failedCases,
      }));
      done = {
        ...started,
        state: 'done',
        finishedAt: new Date().toISOString(),
        languages: byLanguage,
        allPassed:
          languages.length > 0 &&
          languages.every(
            (l) => byLanguage.find((r) => r.language === l)?.status === 'pass',
          ),
      };
    } catch (error) {
      this.logger.warn(
        `Template check for ${key} did not run: ${error instanceof Error ? error.name : 'error'}`,
      );
      const status = (error as { getStatus?: () => number })?.getStatus?.();
      done = {
        ...started,
        state: 'error',
        finishedAt: new Date().toISOString(),
        error: status ? `http_${status}` : 'not_run',
      };
    }
    // Only over the run that started it: a newer run meanwhile wins.
    await this.dataSource.query(
      `UPDATE assistant_templates SET check_results = $2::jsonb, updated_at = now()
        WHERE id = $1 AND check_results->>'startedAt' = $3`,
      [draftId, JSON.stringify(done), started.startedAt],
    );
    this.logger.info(
      `Template check for ${key}: ${done.state}${done.state === 'done' ? (done.allPassed ? ', passed' : ', failed') : ''}`,
    );
    return done;
  }
}
