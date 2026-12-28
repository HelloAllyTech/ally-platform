import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import { AppConfigService } from 'src/config/config.service';
import { SESService } from 'src/aws/service/ses.service';
import { InAppNotificationService } from 'src/notification/service/in-app-notification.service';
import { DeviceTokenService } from 'src/notification/service/device-token.service';
import { PushService } from 'src/notification/service/push.service';
import {
  COURSE_REMINDER_RULES,
  COURSE_REMINDER_TYPE,
  OTHER_REMINDER_TYPES,
} from '../constant/course-reminder.constant';
import {
  buildCourseReminderMessage,
  platformHour,
} from '../util/course-reminder-message.util';
import { CourseReminderService } from './course-reminder.service';

export interface CourseReminderCandidate {
  userId: number;
  tenantId: string;
  trackId: string;
  courseTitle: string;
  totalItems: number;
  completedItems: number;
  dueAt: Date | null;
  email: string | null;
  name: string | null;
}

/**
 * Course reminders (OPP-1055), checked hourly. A learner gets one when an org admin turned
 * reminders on for a course they started and haven't finished, and they haven't worked on it
 * for two days. At most one course reminder per learner every two days (the most urgent course
 * first), never within two days of Ally Guide's own nudge or the generic engagement reminder,
 * only in the daytime, and never after they turned that course's reminders off. Reminders carry
 * on after the due date, worded as overdue.
 *
 * The in-app notification is written first: it is both what the learner sees in the bell and
 * the record the two-day gap is counted from. Email and push are on top of it.
 */
@Injectable()
export class CourseReminderEvaluatorService {
  private static readonly logger = LoggerService.getInstance(
    CourseReminderEvaluatorService.name,
  );

  constructor(
    private readonly dataSource: DataSource,
    private readonly config: AppConfigService,
    private readonly ses: SESService,
    private readonly notifications: InAppNotificationService,
    private readonly deviceTokens: DeviceTokenService,
    private readonly push: PushService,
    private readonly reminders: CourseReminderService,
  ) {}

  async evaluate(now: Date = new Date()): Promise<number> {
    const hour = platformHour(now);
    if (
      hour < COURSE_REMINDER_RULES.sendHourStart ||
      hour >= COURSE_REMINDER_RULES.sendHourEnd
    ) {
      return 0;
    }
    const candidates = await this.candidates();
    let sent = 0;
    for (const candidate of candidates) {
      if (await this.send(candidate, now)) sent++;
    }
    if (candidates.length) {
      CourseReminderEvaluatorService.logger.info(
        `Course reminders: ${sent}/${candidates.length} sent`,
      );
    }
    return sent;
  }

  /** One row per learner: their most urgent course that is due a reminder. */
  async candidates(): Promise<CourseReminderCandidate[]> {
    const rows = (await this.dataSource.query(
      `
      SELECT DISTINCT ON (te."userId")
             te."userId" AS "userId",
             s."tenantId"::text AS "tenantId",
             s."trackId" AS "trackId",
             t.title AS "courseTitle",
             COALESCE(t."totalItems", 0)::int AS "totalItems",
             COALESCE(te."completedItems", 0)::int AS "completedItems",
             s."dueAt" AS "dueAt",
             u.email AS email,
             u.name AS name
        FROM course_reminder_settings s
        JOIN track_tenants tt
          ON tt."trackId" = s."trackId" AND tt."tenantId" = s."tenantId" AND tt."deletedAt" IS NULL
        JOIN tracks t
          ON t.id = s."trackId" AND t."deletedAt" IS NULL AND t.status = 'ACTIVE'
        JOIN track_enrollments te
          ON te."trackId" = s."trackId" AND te."deletedAt" IS NULL AND te."completedAt" IS NULL
        JOIN users u
          ON u.id = te."userId" AND u.tenant_id::text = s."tenantId"::text AND u.status != 'SUSPENDED'
       WHERE s.enabled
         AND COALESCE(te."lastActivityAt", te."startedAt", te."createdAt") < now() - make_interval(days => $1)
         AND EXISTS (
               SELECT 1 FROM user_groups ug
               JOIN groups g ON g.id = ug."groupId"
               WHERE ug."userId" = u.id AND g.name = 'LEARNER')
         AND NOT EXISTS (
               SELECT 1 FROM course_reminder_opt_outs o
               WHERE o."userId" = te."userId" AND o."trackId" = te."trackId")
         AND NOT EXISTS (
               SELECT 1 FROM in_app_notifications n
               WHERE n."userId" = te."userId" AND n.type = $2
                 AND n."createdAt" > now() - make_interval(days => $3))
         AND NOT EXISTS (
               SELECT 1 FROM in_app_notifications n
               WHERE n."userId" = te."userId" AND n.type = ANY($4::text[])
                 AND n."createdAt" > now() - make_interval(days => $5))
       ORDER BY te."userId", s."dueAt" ASC NULLS LAST,
                COALESCE(te."lastActivityAt", te."startedAt", te."createdAt") ASC
      `,
      [
        COURSE_REMINDER_RULES.idleDays,
        COURSE_REMINDER_TYPE,
        COURSE_REMINDER_RULES.gapDays,
        OTHER_REMINDER_TYPES,
        COURSE_REMINDER_RULES.otherReminderGapDays,
      ],
    )) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      userId: Number(row.userId),
      tenantId: String(row.tenantId),
      trackId: String(row.trackId),
      courseTitle: String(row.courseTitle ?? ''),
      totalItems: Number(row.totalItems ?? 0),
      completedItems: Number(row.completedItems ?? 0),
      dueAt: row.dueAt ? new Date(row.dueAt as string) : null,
      email: (row.email as string | null) ?? null,
      name: (row.name as string | null) ?? null,
    }));
  }

  private async send(
    candidate: CourseReminderCandidate,
    now: Date,
  ): Promise<boolean> {
    const courseLink = `${this.config.app.baseUrl ?? ''}/track/${candidate.trackId}`;
    const message = buildCourseReminderMessage({
      name: candidate.name,
      courseTitle: candidate.courseTitle,
      dueAt: candidate.dueAt,
      completedItems: candidate.completedItems,
      totalItems: candidate.totalItems,
      now,
      courseLink,
      stopLink: this.reminders.stopLink(candidate.userId, candidate.trackId),
    });
    try {
      await this.notifications.create({
        userId: candidate.userId,
        tenantId: candidate.tenantId,
        type: COURSE_REMINDER_TYPE,
        title: message.title,
        body: message.body,
        data: {
          trackId: candidate.trackId,
          link: `/track/${candidate.trackId}`,
        },
      });
    } catch (error) {
      CourseReminderEvaluatorService.logger.error(
        `Course reminder for user ${candidate.userId} not recorded: ${(error as Error).message}`,
      );
      return false;
    }

    if (candidate.email) {
      await this.ses
        .sendEmail({
          from: this.config.email?.sourceEmail,
          to: candidate.email,
          subject: message.subject,
          body: message.emailBody,
          isHtml: false,
          purpose: 'course reminder',
          // A run can be hundreds of learners; an SES outage must not post one alert each.
          alertOnFailure: false,
        })
        .catch(() => false);
    }

    try {
      const tokens = await this.deviceTokens.getTokensForUser(candidate.userId);
      if (tokens.length) {
        await this.push.sendDataMessage(tokens, {
          title: message.title,
          body: message.body,
          type: COURSE_REMINDER_TYPE,
          data: { trackId: candidate.trackId },
        });
      }
    } catch (error) {
      CourseReminderEvaluatorService.logger.warn(
        `Course reminder push for user ${candidate.userId} failed: ${(error as Error).message}`,
      );
    }
    return true;
  }
}
