import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AwsModule } from 'src/aws/aws.module';
import { NotificationModule } from 'src/notification/notification.module';
import { CourseReminderSetting } from './entity/course-reminder-setting.entity';
import { CourseReminderOptOut } from './entity/course-reminder-opt-out.entity';
import { CourseReminderService } from './service/course-reminder.service';
import { CourseReminderEvaluatorService } from './service/course-reminder-evaluator.service';
import { CourseReminderSchedulerRegistrationService } from './service/course-reminder-scheduler-registration.service';
import { CourseReminderController } from './controller/course-reminder.controller';

/** Per-course learner reminders an org admin turns on (OPP-1055). */
@Module({
  imports: [
    TypeOrmModule.forFeature([CourseReminderSetting, CourseReminderOptOut]),
    AwsModule,
    NotificationModule,
  ],
  controllers: [CourseReminderController],
  providers: [
    CourseReminderService,
    CourseReminderEvaluatorService,
    CourseReminderSchedulerRegistrationService,
  ],
})
export class CourseReminderModule {}
