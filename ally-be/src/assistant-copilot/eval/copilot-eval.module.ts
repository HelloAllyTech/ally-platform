import { CopilotCoreSharedModule } from 'src/copilot-core/copilot-core-shared.module';
import { Injectable, Module, OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LlmUsageModule } from 'src/analytics/llm-usage.module';
import { LlmAgentModule } from 'src/llm-agent/llm-agent.module';
import { PromptModule } from 'src/prompt/prompt.module';
import { scheduledTaskRegistry } from 'src/scheduler/registry/scheduled-task.registry';
import { CopilotEvalHoldoutCase } from '../entity/copilot-eval-holdout-case.entity';
import { CopilotEvalRun } from '../entity/copilot-eval-run.entity';
import { CopilotEvalSuite } from '../entity/copilot-eval-suite.entity';
import { CopilotEvalController } from './controller/copilot-eval.controller';
import { CopilotEvalSandboxFactory } from './sandbox/copilot-eval-sandbox.factory';
import { CopilotEvalHoldoutService } from './service/copilot-eval-holdout.service';
import { CopilotEvalRunnerService } from './service/copilot-eval-runner.service';
import { CopilotEvalService } from './service/copilot-eval.service';

/** Suites run in-process; a deploy kills them. This picks a silent one up on whichever task runs it. */
@Injectable()
export class CopilotEvalSchedulerRegistration implements OnModuleInit {
  constructor(private readonly evals: CopilotEvalService) {}

  onModuleInit(): void {
    scheduledTaskRegistry.register('5min', 'copilot-eval-resume', () =>
      this.evals.resumeStalled(),
    );
  }
}

/**
 * The good bot copilot's evaluation set (Good Bots phase 2). Self-contained: the sandbox builds
 * its own copilot over in-memory stores, so nothing here needs the copilot module's providers.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      CopilotEvalSuite,
      CopilotEvalRun,
      CopilotEvalHoldoutCase,
    ]),
    LlmAgentModule,
    LlmUsageModule,
    PromptModule,
    // AF1: the new core's relay and its eval sandboxes (used while MANAGER_ENABLED is on).
    CopilotCoreSharedModule,
  ],
  controllers: [CopilotEvalController],
  providers: [
    CopilotEvalSandboxFactory,
    CopilotEvalRunnerService,
    CopilotEvalHoldoutService,
    CopilotEvalService,
    CopilotEvalSchedulerRegistration,
  ],
  exports: [CopilotEvalService],
})
export class CopilotEvalModule {}
