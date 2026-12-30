import { Injectable } from '@nestjs/common';
import { GlobalSettingsRepository } from 'src/settings/repository/global-settings.repository';
import { LoggerService } from 'src/logger/logger.service';

/** The `global_settings` row that says who has chat courses. */
export const COURSE_CHAT_SETTINGS_NAME = 'course_chat';

/** Which experience a course opens in when a learner taps it. */
export type CourseChatOpensFirst = 'chat' | 'classic';

/** One organisation's access to chat courses. */
export interface CourseChatOrganisation {
  tenantId: string;
  /** Listed but paused: the organisation keeps its row and gets the step-by-step course. */
  on: boolean;
  /** Track ids chat is limited to; empty means every course. */
  courses: string[];
  /** The other experience stays one tap away either way. */
  opensFirst: CourseChatOpensFirst;
}

/**
 * Who has chat courses. Platform admins turn them on one organisation at a
 * time, so this fails CLOSED everywhere: a missing row, a malformed value, a
 * failed read or an organisation that is not listed all mean "the
 * step-by-step course", which is always there underneath.
 */
export interface CourseChatSettings {
  /** Master switch. Off sends every learner to the step-by-step course. */
  enabled: boolean;
  organisations: CourseChatOrganisation[];
}

/** What one organisation's learners get, for the course list and course page. */
export interface CourseChatAccess {
  enabled: boolean;
  opensFirst: CourseChatOpensFirst;
  /** Track ids chat is limited to; empty means every course. */
  courses: string[];
}

export const DEFAULT_COURSE_CHAT_SETTINGS: CourseChatSettings = {
  enabled: false,
  organisations: [],
};

/** How long a read is reused. A change takes effect within this window. */
export const COURSE_CHAT_SETTINGS_SNAPSHOT_MS = 30_000;

const NO_ACCESS: CourseChatAccess = {
  enabled: false,
  opensFirst: 'classic',
  courses: [],
};

/** Keep only well-formed values; anything else falls back to the (closed) default. */
export function normaliseCourseChatSettings(
  value: unknown,
): CourseChatSettings {
  const source = (value && typeof value === 'object' ? value : {}) as Record<
    string,
    unknown
  >;
  const byTenant = new Map<string, CourseChatOrganisation>();
  for (const raw of Array.isArray(source.organisations)
    ? source.organisations
    : []) {
    if (!raw || typeof raw !== 'object') continue;
    const row = raw as Record<string, unknown>;
    if (typeof row.tenantId !== 'string' || !row.tenantId) continue;
    byTenant.set(row.tenantId, {
      tenantId: row.tenantId,
      // A row that does not say is off: access is never granted by omission.
      on: row.on === true,
      courses: Array.isArray(row.courses)
        ? [
            ...new Set(
              row.courses.filter((v): v is string => typeof v === 'string'),
            ),
          ]
        : [],
      opensFirst: row.opensFirst === 'chat' ? 'chat' : 'classic',
    });
  }
  return {
    enabled: source.enabled === true,
    organisations: [...byTenant.values()],
  };
}

@Injectable()
export class CourseChatSettingsService {
  private readonly logger = LoggerService.getInstance(
    CourseChatSettingsService.name,
  );
  private cached: { value: CourseChatSettings; readAt: number } | null = null;

  constructor(
    private readonly globalSettingsRepository: GlobalSettingsRepository,
  ) {}

  /** The current settings, re-read at most every COURSE_CHAT_SETTINGS_SNAPSHOT_MS. */
  async settings(): Promise<CourseChatSettings> {
    if (
      this.cached &&
      Date.now() - this.cached.readAt < COURSE_CHAT_SETTINGS_SNAPSHOT_MS
    ) {
      return this.cached.value;
    }
    let value: CourseChatSettings;
    try {
      const row = await this.globalSettingsRepository.findOne({
        where: { name: COURSE_CHAT_SETTINGS_NAME },
      });
      value = normaliseCourseChatSettings(row?.value);
    } catch (error) {
      // Fail closed, but do not cache the failure: the next request retries.
      this.logger.warn(
        `Course chat settings unavailable; treating chat courses as off: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return { ...DEFAULT_COURSE_CHAT_SETTINGS };
    }
    this.cached = { value, readAt: Date.now() };
    return value;
  }

  /** What this organisation's learners get, in one answer for a whole list. */
  async accessFor(tenantId?: string | null): Promise<CourseChatAccess> {
    const s = await this.settings();
    if (!s.enabled || !tenantId) return { ...NO_ACCESS };
    const row = s.organisations.find((entry) => entry.tenantId === tenantId);
    if (!row?.on) return { ...NO_ACCESS };
    return { enabled: true, opensFirst: row.opensFirst, courses: row.courses };
  }

  /** Whether this course can be taken as a chat in this organisation. */
  async isAvailable(
    trackId: string,
    tenantId?: string | null,
  ): Promise<boolean> {
    const access = await this.accessFor(tenantId);
    return (
      access.enabled &&
      (access.courses.length === 0 || access.courses.includes(trackId))
    );
  }

  /** Merge a change over what is stored, so one field never blanks another. */
  async update(
    patch: Partial<CourseChatSettings>,
    userId: number,
  ): Promise<CourseChatSettings> {
    const existing = await this.globalSettingsRepository.findOne({
      where: { name: COURSE_CHAT_SETTINGS_NAME },
    });
    const merged = normaliseCourseChatSettings({
      ...normaliseCourseChatSettings(existing?.value),
      ...patch,
    });
    if (existing) {
      existing.value = merged;
      existing.updatedBy = userId;
      await this.globalSettingsRepository.save(existing);
    } else {
      await this.globalSettingsRepository.save(
        this.globalSettingsRepository.create({
          name: COURSE_CHAT_SETTINGS_NAME,
          value: merged,
          createdBy: userId,
          updatedBy: userId,
        }),
      );
    }
    this.logger.info(
      `Course chat settings changed by user ${userId}: ${JSON.stringify(merged)}`,
    );
    this.cached = { value: merged, readAt: Date.now() };
    return merged;
  }
}
