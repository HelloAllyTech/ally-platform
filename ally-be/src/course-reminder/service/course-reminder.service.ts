import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHmac, timingSafeEqual } from 'crypto';
import { DataSource, Repository } from 'typeorm';
import { AppConfigService } from 'src/config/config.service';
import { CourseReminderSetting } from '../entity/course-reminder-setting.entity';
import { CourseReminderOptOut } from '../entity/course-reminder-opt-out.entity';
import {
  CourseReminderSettingView,
  MyCourseReminderView,
  UpdateCourseReminderDto,
} from '../dto/course-reminder.dto';

/** Org admins' per-course settings and learners' per-course opt-outs (OPP-1055). */
@Injectable()
export class CourseReminderService {
  constructor(
    @InjectRepository(CourseReminderSetting)
    private readonly settings: Repository<CourseReminderSetting>,
    @InjectRepository(CourseReminderOptOut)
    private readonly optOuts: Repository<CourseReminderOptOut>,
    private readonly dataSource: DataSource,
    private readonly config: AppConfigService,
  ) {}

  async listForTenant(tenantId: string): Promise<CourseReminderSettingView[]> {
    const rows = await this.settings.find({ where: { tenantId } });
    return rows.map((row) => this.view(row));
  }

  async updateForTenant(
    tenantId: string,
    trackId: string,
    dto: UpdateCourseReminderDto,
    userId: number | null,
  ): Promise<CourseReminderSettingView> {
    const assigned = (await this.dataSource.query(
      `SELECT 1 FROM "track_tenants" WHERE "trackId" = $1 AND "tenantId"::text = $2 AND "deletedAt" IS NULL LIMIT 1`,
      [trackId, tenantId],
    )) as unknown[];
    if (!assigned.length) {
      throw new NotFoundException(
        'This course is not assigned to your organisation',
      );
    }
    let dueAt: Date | null | undefined;
    if (dto.dueAt === null) dueAt = null;
    else if (dto.dueAt !== undefined) {
      dueAt = new Date(dto.dueAt);
      if (Number.isNaN(dueAt.getTime())) {
        throw new BadRequestException('dueAt is not a valid date');
      }
    }
    const existing = await this.settings.findOne({
      where: { tenantId, trackId },
    });
    const saved = await this.settings.save({
      ...(existing ?? { tenantId, trackId, dueAt: null }),
      enabled: dto.enabled,
      ...(dueAt !== undefined ? { dueAt } : {}),
      updatedBy: userId,
    } as CourseReminderSetting);
    return this.view(saved);
  }

  async mine(
    userId: number,
    tenantId: string,
    trackId: string,
  ): Promise<MyCourseReminderView> {
    const [setting, optOut] = await Promise.all([
      this.settings.findOne({ where: { tenantId, trackId } }),
      this.optOuts.findOne({ where: { userId, trackId } }),
    ]);
    return {
      enabled: !!setting?.enabled,
      dueAt: setting?.dueAt ? setting.dueAt.toISOString() : null,
      optedOut: !!optOut,
    };
  }

  async setOptOut(
    userId: number,
    trackId: string,
    optedOut: boolean,
  ): Promise<void> {
    if (optedOut) {
      await this.optOuts
        .createQueryBuilder()
        .insert()
        .values({ userId, trackId })
        .orIgnore()
        .execute();
    } else {
      await this.optOuts.delete({ userId, trackId });
    }
  }

  // ── The signed "turn off reminders for this course" link in each email ──

  private signature(userId: number, trackId: string): string {
    return createHmac(
      'sha256',
      `ally-course-reminder:${this.config.jwt.accessToken.secret ?? ''}`,
    )
      .update(`${userId}:${trackId}`)
      .digest('base64url');
  }

  stopLink(userId: number, trackId: string): string {
    const query = new URLSearchParams({
      u: String(userId),
      c: trackId,
      s: this.signature(userId, trackId),
    });
    return `${this.config.publicApiBaseUrl}/api/v1/course-reminders/public/stop?${query.toString()}`;
  }

  /** From the email link: no sign-in needed, the signature is the proof. */
  async stopFromLink(input: {
    u: string;
    c: string;
    s: string;
  }): Promise<boolean> {
    const userId = Number(input.u);
    if (!Number.isInteger(userId) || !input.c || !input.s) return false;
    const expected = Buffer.from(this.signature(userId, input.c));
    const given = Buffer.from(input.s);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
      return false;
    }
    await this.setOptOut(userId, input.c, true);
    return true;
  }

  private view(row: CourseReminderSetting): CourseReminderSettingView {
    return {
      trackId: row.trackId,
      enabled: row.enabled,
      dueAt: row.dueAt ? new Date(row.dueAt).toISOString() : null,
    };
  }
}
