import { TokenUser } from 'src/auth/type/auth.types';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import { ExecutionManager } from 'src/common/execution/execution-manager';
import { AppConfigService } from 'src/config/config.service';
import { LlmUsageService } from 'src/analytics/service/llm-usage.service';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { COURSE_LAB_COURSE_BUILDER, renderPrompt } from 'src/prompt/contracts';
import {
  AgentLlmProviderFactory,
  normaliseAgentProvider,
  providerForModel,
} from 'src/llm-agent/service/agent-llm.factory';
import {
  AgentContentBlock,
  AgentMessage,
  AgentTurnResult,
} from 'src/llm-agent/type/agent-llm.type';
import {
  CourseLabBuild,
  CourseLabBuildStatus,
} from '../entity/course-lab-build.entity';
import {
  COURSE_LAB_BUILDER,
  COURSE_LAB_ITEM_TYPES,
} from '../constants/course-lab-builder.constants';
import {
  COURSE_LAB_TOOL_DEFINITIONS,
  CourseLabBuilderToolsService,
} from './course-lab-builder-tools.service';
import {
  CourseLabBuildSummary,
  CourseLabBuildView,
  CourseLabTurn,
} from '../type/course-lab-build.type';
import { trimHistory } from '../util/course-lab-history.util';

type ToolUse = Extract<AgentContentBlock, { type: 'tool_use' }>;

/** A one-line note the person sees for each tool the agent used, kept beside the turn. */
const TOOL_NOTE = '[[course-lab-tool]] ';

/**
 * Course Lab's Build tab: a person gives a brief and talks to an agent that
 * writes the course file, checks it and loads it as a draft. Each message from
 * the person starts one agent turn, run in the background (a tool loop of at
 * most `MAX_PASSES_PER_TURN` model passes); the page polls the build.
 *
 * Spend is capped per turn and per build. A turn left "working" by a restart
 * is marked failed when it is next read, so the person can carry on.
 */
@Injectable()
export class CourseLabBuildService {
  private readonly logger = LoggerService.getInstance(
    CourseLabBuildService.name,
  );
  private readonly builds: Repository<CourseLabBuild>;
  /** Builds whose turn is running in this process. */
  private readonly running = new Set<string>();

  constructor(
    dataSource: DataSource,
    private readonly tools: CourseLabBuilderToolsService,
    private readonly agentLlm: AgentLlmProviderFactory,
    private readonly prompts: PromptSharedService,
    private readonly llmUsage: LlmUsageService,
    private readonly config: AppConfigService,
  ) {
    this.builds = dataSource.getRepository(CourseLabBuild);
  }

  async list(): Promise<CourseLabBuildSummary[]> {
    const rows = await this.builds.find({
      order: { createdAt: 'DESC' },
      take: 100,
      select: [
        'id',
        'brief',
        'status',
        'trackId',
        'createdAt',
        'updatedAt',
        'file',
        'report',
      ],
    });
    return rows.map((b) => ({
      id: b.id,
      title: b.file?.title ?? null,
      brief: b.brief,
      status: b.status,
      trackId: b.trackId,
      ready: b.report?.ready ?? null,
      createdAt: b.createdAt,
      updatedAt: b.updatedAt,
    }));
  }

  async get(id: string): Promise<CourseLabBuildView> {
    const build = await this.find(id);
    return this.view(await this.settleStale(build));
  }

  async create(brief: string, user?: TokenUser): Promise<CourseLabBuildView> {
    const text = (brief ?? '').trim();
    if (text.length < COURSE_LAB_BUILDER.MIN_BRIEF_CHARS) {
      throw new BadRequestException(
        'Write a brief of a sentence or two: who the course is for and what they should be able to do.',
      );
    }
    if (text.length > COURSE_LAB_BUILDER.MAX_MESSAGE_CHARS) {
      throw new BadRequestException('The brief is too long.');
    }
    const build = await this.builds.save(
      this.builds.create({
        brief: text,
        createdBy: Number(ExecutionManager.getUserId()) || null,
        status: CourseLabBuildStatus.WORKING,
        messages: [{ role: 'user', content: `The brief:\n\n${text}` }],
      }),
    );
    this.startTurn(build.id, user);
    return this.view(build);
  }

  async say(
    id: string,
    message: string,
    user?: TokenUser,
  ): Promise<CourseLabBuildView> {
    const text = (message ?? '').trim();
    if (!text) throw new BadRequestException('Write a message first.');
    if (text.length > COURSE_LAB_BUILDER.MAX_MESSAGE_CHARS) {
      throw new BadRequestException('The message is too long.');
    }
    const build = await this.settleStale(await this.find(id));
    if (build.status === CourseLabBuildStatus.WORKING) {
      throw new ConflictException(
        'The builder is still working. Wait for it, or stop it first.',
      );
    }
    if (build.passes >= COURSE_LAB_BUILDER.MAX_PASSES_PER_BUILD) {
      throw new ConflictException(
        'This build has used its whole allowance. Start a new build, or carry on in the course builder.',
      );
    }
    build.messages = [...build.messages, { role: 'user', content: text }];
    build.status = CourseLabBuildStatus.WORKING;
    build.error = null;
    await this.builds.save(build);
    this.startTurn(build.id, user);
    return this.view(build);
  }

  async stop(id: string): Promise<CourseLabBuildView> {
    const build = await this.find(id);
    if (build.status === CourseLabBuildStatus.WORKING) {
      build.status = CourseLabBuildStatus.STOPPED;
      await this.builds.save(build);
    }
    return this.view(build);
  }

  private async find(id: string): Promise<CourseLabBuild> {
    const build = await this.builds.findOne({ where: { id } });
    if (!build) throw new NotFoundException('No such build');
    return build;
  }

  /** A turn this process isn't running, but that says it is working, died with a restart. */
  private async settleStale(build: CourseLabBuild): Promise<CourseLabBuild> {
    const stale =
      build.status === CourseLabBuildStatus.WORKING &&
      !this.running.has(build.id) &&
      Date.now() - new Date(build.updatedAt).getTime() >
        COURSE_LAB_BUILDER.STALE_AFTER_MS;
    if (!stale) return build;
    build.status = CourseLabBuildStatus.FAILED;
    build.error =
      'The builder stopped part-way (the server restarted). Send a message to carry on.';
    return this.builds.save(build);
  }

  /** Runs in the background; the request has already answered. */
  /** `user` is the person who sent the message; tools that act as them (cover images) need it. */
  private startTurn(id: string, user?: TokenUser): void {
    this.running.add(id);
    void this.runTurn(id, user)
      .catch(async (err) => {
        this.logger.error(
          `Course Lab build ${id} turn failed: ${(err as Error).message}`,
        );
        await this.builds
          .update(
            { id },
            {
              status: CourseLabBuildStatus.FAILED,
              error:
                `The builder hit an error: ${(err as Error).message}`.slice(
                  0,
                  900,
                ),
            },
          )
          .catch(() => undefined);
      })
      .finally(() => this.running.delete(id));
  }

  async runTurn(id: string, user?: TokenUser): Promise<void> {
    const target = await this.resolveModel();
    const provider = this.agentLlm.create(target.provider, target.model);
    const template =
      (await this.prompts.getPromptByCode(COURSE_LAB_COURSE_BUILDER.code)) ??
      '';
    const system = renderPrompt(COURSE_LAB_COURSE_BUILDER, template, {
      item_types: COURSE_LAB_ITEM_TYPES.join(', '),
    });

    for (let pass = 1; pass <= COURSE_LAB_BUILDER.MAX_PASSES_PER_TURN; pass++) {
      const build = await this.find(id);
      if (build.status !== CourseLabBuildStatus.WORKING) return; // stopped
      if (build.passes >= COURSE_LAB_BUILDER.MAX_PASSES_PER_BUILD) {
        await this.finishTurn(
          build,
          'This build has used its whole allowance, so I stopped here.',
        );
        return;
      }

      const turn = await this.pass(provider, target, system, build);
      const uses = turn.content.filter(
        (b): b is ToolUse => b.type === 'tool_use',
      );
      build.messages = [
        ...build.messages,
        { role: 'assistant', content: turn.content },
      ];
      build.passes += 1;
      build.model = target.model;
      build.inputTokens += turn.usage.inputTokens ?? 0;
      build.outputTokens += turn.usage.outputTokens ?? 0;

      if (uses.length === 0) {
        build.status = build.trackId
          ? CourseLabBuildStatus.LOADED
          : CourseLabBuildStatus.WAITING;
        await this.saveUnlessStopped(build);
        return;
      }

      const results: AgentContentBlock[] = [];
      for (const use of uses) {
        const outcome = await this.tools.run(build, use.name, use.input ?? {}, {
          user,
        });
        Object.assign(build, outcome.patch ?? {});
        results.push({
          type: 'tool_result',
          tool_use_id: use.id,
          content: outcome.result.slice(
            0,
            COURSE_LAB_BUILDER.MAX_TOOL_RESULT_CHARS,
          ),
          ...(outcome.isError ? { is_error: true } : {}),
        });
        results.push({ type: 'text', text: TOOL_NOTE + outcome.summary });
      }
      build.messages = [...build.messages, { role: 'user', content: results }];
      if (!(await this.saveUnlessStopped(build))) return;
    }

    const build = await this.find(id);
    await this.finishTurn(
      build,
      'I used every step this turn allows. Say "carry on" and I will continue from here.',
    );
  }

  /** Ends a turn with a note from the builder, and hands the move to the person. */
  private async finishTurn(build: CourseLabBuild, note: string): Promise<void> {
    build.messages = [...build.messages, { role: 'assistant', content: note }];
    build.status = build.trackId
      ? CourseLabBuildStatus.LOADED
      : CourseLabBuildStatus.WAITING;
    await this.saveUnlessStopped(build);
  }

  /** Saves the turn's progress, unless the person stopped the build meanwhile. */
  private async saveUnlessStopped(build: CourseLabBuild): Promise<boolean> {
    const now = await this.builds.findOne({
      where: { id: build.id },
      select: ['id', 'status'],
    });
    if (now?.status === CourseLabBuildStatus.STOPPED) {
      // Keep what the agent did, but not its status.
      await this.builds.save({
        ...build,
        status: CourseLabBuildStatus.STOPPED,
      });
      return false;
    }
    await this.builds.save(build);
    return true;
  }

  /**
   * What the model is sent: tool notes stripped (they are for the page), and
   * old copies of the course file and check report trimmed (`trimHistory`).
   */
  private forModel(messages: AgentMessage[]): AgentMessage[] {
    return trimHistory(messages).map((m) =>
      Array.isArray(m.content)
        ? {
            ...m,
            content: m.content.filter(
              (b) => !(b.type === 'text' && b.text.startsWith(TOOL_NOTE)),
            ),
          }
        : m,
    ) as AgentMessage[];
  }

  private async pass(
    provider: ReturnType<AgentLlmProviderFactory['create']>,
    target: { provider: string; model: string },
    system: string,
    build: CourseLabBuild,
  ): Promise<AgentTurnResult> {
    let turn: AgentTurnResult | null = null;
    for await (const event of provider.stream({
      model: target.model,
      maxTokens: COURSE_LAB_BUILDER.MAX_TOKENS,
      system: [{ text: system, cache: true }],
      messages: this.forModel(build.messages),
      tools: COURSE_LAB_TOOL_DEFINITIONS,
      timeoutMs: COURSE_LAB_BUILDER.PASS_TIMEOUT_MS,
    })) {
      if (event.type === 'final') turn = event.message;
    }
    if (!turn) throw new Error(`${target.model} returned no response.`);
    void this.llmUsage.record({
      provider: target.provider,
      model: target.model,
      task: LlmTask.COURSE_LAB_COURSE_BUILDER,
      promptTokens: turn.usage.inputTokens,
      completionTokens: turn.usage.outputTokens,
      totalTokens: turn.usage.inputTokens + turn.usage.outputTokens,
      cachedTokens: turn.usage.cachedTokens,
      cacheCreationTokens: turn.usage.cacheCreationTokens,
      metadata: {
        feature: 'course-lab',
        buildId: build.id,
        pass: build.passes + 1,
      },
    });
    return turn;
  }

  /** The Skills Store's model for the prompt, else the configured one, else the fallback. */
  private async resolveModel(): Promise<{ provider: string; model: string }> {
    const row = await this.prompts.getPromptLlmConfig(
      COURSE_LAB_COURSE_BUILDER.code,
    );
    const { model: configured, fallbackModel } = this.config.courseLabBuilder;
    const model = row.model?.trim() || configured;
    const provider =
      normaliseAgentProvider(row.provider) ?? providerForModel(model);
    if (provider && this.agentLlm.isConfigured(provider))
      return { provider, model };
    const fallbackProvider = providerForModel(fallbackModel);
    if (fallbackProvider && this.agentLlm.isConfigured(fallbackProvider)) {
      return { provider: fallbackProvider, model: fallbackModel };
    }
    throw new Error(
      `Neither ${model} nor ${fallbackModel} has a provider key here.`,
    );
  }

  /** What the page shows: the person's and builder's words, and one line per tool. */
  private view(build: CourseLabBuild): CourseLabBuildView {
    const turns: CourseLabTurn[] = [];
    build.messages.forEach((m, index) => {
      if (m.role === 'system') return;
      if (typeof m.content === 'string') {
        // The first message is the brief, shown on its own.
        if (index === 0) return;
        turns.push({
          who: m.role === 'user' ? 'person' : 'builder',
          text: m.content,
        });
        return;
      }
      for (const block of m.content) {
        if (block.type === 'text' && block.text.startsWith(TOOL_NOTE)) {
          turns.push({ who: 'tool', text: block.text.slice(TOOL_NOTE.length) });
        } else if (block.type === 'text' && block.text.trim()) {
          turns.push({
            who: m.role === 'user' ? 'person' : 'builder',
            text: block.text,
          });
        }
      }
    });
    return {
      id: build.id,
      brief: build.brief,
      status: build.status,
      title: build.file?.title ?? null,
      trackId: build.trackId,
      error: build.error,
      report: build.report,
      file: build.file,
      turns,
      model: build.model,
      inputTokens: build.inputTokens,
      outputTokens: build.outputTokens,
      passes: build.passes,
      maxPasses: COURSE_LAB_BUILDER.MAX_PASSES_PER_BUILD,
      createdAt: build.createdAt,
      updatedAt: build.updatedAt,
    };
  }
}
