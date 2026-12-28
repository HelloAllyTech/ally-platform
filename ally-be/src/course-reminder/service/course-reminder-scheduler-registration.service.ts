import { Injectable, OnModuleInit } from '@nestjs/common';
import { scheduledTaskRegistry } from 'src/scheduler/registry/scheduled-task.registry';
import { CourseReminderEvaluatorService } from './course-reminder-evaluator.service';

@Injectable()
export class CourseReminderSchedulerRegistrationService implements OnModuleInit {
  constructor(private readonly evaluator: CourseReminderEvaluatorService) {}

  onModuleInit(): void {
    scheduledTaskRegistry.register('hourly', 'course-reminder', async () => {
      await this.evaluator.evaluate();
    });
  }
}
