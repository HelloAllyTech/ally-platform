import { Module } from '@nestjs/common';
import { AwsModule } from 'src/aws/aws.module';
import { NotificationModule } from 'src/notification/notification.module';
import { EngagementReminderEvaluatorService } from './service/engagement-reminder-evaluator.service';
import { FirstPracticeReminderService } from './service/first-practice-reminder.service';
import { EngagementReminderSchedulerRegistrationService } from './service/engagement-reminder-scheduler-registration.service';

@Module({
  imports: [AwsModule, NotificationModule],
  providers: [
    EngagementReminderEvaluatorService,
    EngagementReminderSchedulerRegistrationService,
    FirstPracticeReminderService,
  ],
})
export class EngagementReminderModule {}
