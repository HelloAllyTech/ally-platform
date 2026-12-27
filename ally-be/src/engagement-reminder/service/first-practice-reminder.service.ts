import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import { AppConfigService } from 'src/config/config.service';
import { SESService } from 'src/aws/service/ses.service';
import { InAppNotificationService } from 'src/notification/service/in-app-notification.service';
import { DeviceTokenService } from 'src/notification/service/device-token.service';
import { PushService } from 'src/notification/service/push.service';
import {
  ENGAGEMENT_REMINDER_TYPE,
  FIRST_PRACTICE_REMINDER_KIND,
  FIRST_PRACTICE_REMINDER_RULES,
} from '../constant/engagement-reminder.constant';
import { buildFirstPracticeMessage } from '../util/first-practice-message.util';

export interface FirstPracticeCandidate {
  userId: number;
  tenantId: string;
  email: string | null;
  name: string | null;
}

/** The hour of day in platform time, for the daytime-only send window. */
export function firstPracticePlatformHour(now: Date): number {
  return Number(
    new Intl.DateTimeFormat('en-GB', {
      hour: 'numeric',
      hourCycle: 'h23',
      timeZone: FIRST_PRACTICE_REMINDER_RULES.timezone,
    }).format(now),
  );
}

/**
 * First-practice reminder (OPP-0987), checked hourly. A learner in a tenant with engagement
 * reminders on gets one, once, when they signed up 48 hours to 7 days ago and haven't finished
 * a roleplay. It opens their practice list: the one action that helps.
 *
 * The in-app notification is written first: it is what the learner sees in the bell and the
 * record that makes this a one-time message. Email and push are on top of it.
 */
@Injectable()
export class FirstPracticeReminderService {
  private static readonly logger = LoggerService.getInstance(
    FirstPracticeReminderService.name,
  );

  constructor(
    private readonly dataSource: DataSource,
    private readonly config: AppConfigService,
    private readonly ses: SESService,
    private readonly notifications: InAppNotificationService,
    private readonly deviceTokens: DeviceTokenService,
    private readonly push: PushService,
  ) {}

  async evaluate(now: Date = new Date()): Promise<number> {
    const hour = firstPracticePlatformHour(now);
    if (
      hour < FIRST_PRACTICE_REMINDER_RULES.sendHourStart ||
      hour >= FIRST_PRACTICE_REMINDER_RULES.sendHourEnd
    ) {
      return 0;
    }
    const candidates = await this.candidates();
    let sent = 0;
    for (const candidate of candidates) {
      if (await this.send(candidate)) sent++;
    }
    if (candidates.length) {
      FirstPracticeReminderService.logger.info(
        `First-practice reminders: ${sent}/${candidates.length} sent`,
      );
    }
    return sent;
  }

  /** New learners in opted-in tenants who haven't finished a roleplay and were never nudged. */
  async candidates(): Promise<FirstPracticeCandidate[]> {
    const rows = (await this.dataSource.query(
      `
      SELECT u.id AS "userId",
             u.tenant_id AS "tenantId",
             u.email AS email,
             u.name AS name
        FROM users u
        JOIN tenants t
          ON t.id::text = u.tenant_id
         AND t."deletedAt" IS NULL
         AND COALESCE(t.settings->'engagementReminder'->>'remindersEnabled', 'false') = 'true'
       WHERE u.status != 'SUSPENDED'
         AND u."createdAt" <= now() - make_interval(hours => $1)
         AND u."createdAt" > now() - make_interval(days => $2)
         AND EXISTS (
               SELECT 1 FROM user_groups ug
               JOIN groups g ON g.id = ug."groupId"
               WHERE ug."userId" = u.id AND g.name = 'LEARNER')
         AND NOT EXISTS (
               SELECT 1 FROM scenario_sessions s
               WHERE s."counselorId" = u.id AND s.status = 'ENDED')
         AND NOT EXISTS (
               SELECT 1 FROM in_app_notifications n
               WHERE n."userId" = u.id AND n.type = $3
                 AND n.data->>'kind' = $4)
       ORDER BY u.id
      `,
      [
        FIRST_PRACTICE_REMINDER_RULES.afterSignupHours,
        FIRST_PRACTICE_REMINDER_RULES.maxSignupAgeDays,
        ENGAGEMENT_REMINDER_TYPE,
        FIRST_PRACTICE_REMINDER_KIND,
      ],
    )) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      userId: Number(row.userId),
      tenantId: String(row.tenantId),
      email: (row.email as string | null) ?? null,
      name: (row.name as string | null) ?? null,
    }));
  }

  private async send(candidate: FirstPracticeCandidate): Promise<boolean> {
    const practiceLink = `${this.config.app.baseUrl ?? ''}${FIRST_PRACTICE_REMINDER_RULES.webPath}`;
    const message = buildFirstPracticeMessage({
      name: candidate.name,
      practiceLink,
    });
    try {
      await this.notifications.create({
        userId: candidate.userId,
        tenantId: candidate.tenantId,
        type: ENGAGEMENT_REMINDER_TYPE,
        title: message.title,
        body: message.body,
        data: {
          kind: FIRST_PRACTICE_REMINDER_KIND,
          screen: FIRST_PRACTICE_REMINDER_RULES.screen,
          link: FIRST_PRACTICE_REMINDER_RULES.webPath,
        },
      });
    } catch (error) {
      FirstPracticeReminderService.logger.error(
        `First-practice reminder for user ${candidate.userId} not recorded: ${(error as Error).message}`,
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
          purpose: 'first-practice reminder',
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
          type: ENGAGEMENT_REMINDER_TYPE,
          screen: FIRST_PRACTICE_REMINDER_RULES.screen,
          data: { kind: FIRST_PRACTICE_REMINDER_KIND },
        });
      }
    } catch (error) {
      FirstPracticeReminderService.logger.warn(
        `First-practice reminder push for user ${candidate.userId} failed: ${(error as Error).message}`,
      );
    }
    return true;
  }
}
