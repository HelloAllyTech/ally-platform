import { Injectable, OnModuleInit } from '@nestjs/common';
import { scheduledTaskRegistry } from 'src/scheduler/registry/scheduled-task.registry';
import { EngagementReminderEvaluatorService } from './engagement-reminder-evaluator.service';
import { FirstPracticeReminderService } from './first-practice-reminder.service';

@Injectable()
export class EngagementReminderSchedulerRegistrationService implements OnModuleInit {
  constructor(
    private readonly evaluatorService: EngagementReminderEvaluatorService,
    private readonly firstPracticeService: FirstPracticeReminderService,
  ) {}

  onModuleInit(): void {
    scheduledTaskRegistry.register('hourly', 'engagement-reminder', () =>
      this.evaluatorService.evaluate(),
    );
    scheduledTaskRegistry.register(
      'hourly',
      'first-practice-reminder',
      async () => {
        await this.firstPracticeService.evaluate();
      },
    );
  }
}
