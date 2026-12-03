import { Injectable } from '@nestjs/common';
import { And, IsNull, LessThan, MoreThanOrEqual, Not } from 'typeorm';

import { SESService } from 'src/aws/service/ses.service';
import dayjs, {
  BUSINESS_TIMEZONE,
  toBusinessDateString,
} from 'src/common/util/date.util';
import { RoadmapVotingAnalyticsService } from 'src/analytics/service/roadmap-voting-analytics.service';
import {
  DailyPair,
  RoadmapPairService,
} from 'src/product-roadmap/service/roadmap-pair.service';
import { AppConfigService } from 'src/config/config.service';
import { LoggerService } from 'src/logger/logger.service';
import { RedisService } from 'src/redis/service/redis.service';
import {
  RoadmapDigestFeedService,
  WeeklyIdeaNews,
} from 'src/product-planning/service/roadmap-digest-feed.service';

import { LOW_CONFIDENCE } from '../constants/product-update.constants';
import { ProductUpdateSourceStatus } from '../entity/product-update-source.entity';
import { ProductUpdate } from '../entity/product-update.entity';
import { ProductUpdateSourceRepository } from '../repository/product-update-source.repository';
import { ProductUpdateRepository } from '../repository/product-update.repository';
import { ProductUpdateLivenessService } from './product-update-liveness.service';
import { ProductUpdateRecipientsService } from './product-update-recipients.service';

/** Only updates this recent are reported; anything older (a backfill) is marked announced silently. */
const REPORT_WINDOW_MS = 36 * 60 * 60 * 1000;
/** The email skips Saturday and Sunday, so Monday's reaches back over the weekend. */
const WEEKEND_MS = 48 * 60 * 60 * 1000;

/** How far back a send reports: 36 hours, plus the weekend on a Monday (IST). */
export function reportWindowMs(now: Date): number {
  return dayjs(now).tz(BUSINESS_TIMEZONE).isoWeekday() === 1
    ? REPORT_WINDOW_MS + WEEKEND_MS
    : REPORT_WINDOW_MS;
}
const LAST_SENT_KEY = 'product-updates:digest:last-sent';

/** Email-safe design tokens: inline styles only, serif throughout. */
const FONT = "Georgia,'Times New Roman',Times,serif";
const INK = '#29261F';
const MUTED = '#6E6656';
const RULE = '#E3DBCE';
const ACCENT = '#8A4B14';
const linkStyle = `color:${ACCENT};text-decoration:underline`;

/** What a waiting deployable is called in an email a non-engineer reads. */
const DEPLOYABLE_LABELS: Record<string, string> = {
  'ally-be': 'backend',
  'ally-ai': 'AI service',
  'ally-ai-learn': 'voice agent',
  'ally-web:admin': 'admin console',
  'ally-web:helpline': 'web app',
  'ally-mobile': 'mobile store release',
};

const SURFACE_LABELS: Record<string, string> = {
  web_app: 'Web app',
  mobile_app: 'Mobile app',
  admin_console: 'Admin console',
  whatsapp: 'WhatsApp',
};

export type DigestOutcome =
  | 'disabled'
  | 'not-due'
  | 'weekend'
  | 'already-sent'
  | 'not-production'
  | 'nothing-to-report'
  | 'sent'
  | 'failed';

export type WeeklyIdeasOutcome =
  | 'not-due'
  | 'not-production'
  | 'already-sent'
  | { sent: number; skipped: number; failed: number };

/** A week, less a day of slack so a late tick never skips anyone. */
const WEEKLY_RESEND_AFTER_MS = 6 * 24 * 60 * 60 * 1000;

const STAGE_WORDS: Record<WeeklyIdeaNews['stage'], string> = {
  submitted: 'Submitted, waiting for review',
  accepted: 'Accepted',
  planning: 'Planning',
  building: 'Building',
  shipped: 'Shipped',
  declined: 'Not going ahead',
  closed: 'Closed',
};

/** One person the daily email goes to. Staff carry a userId and get their own pairs. */
export interface DigestRecipient {
  email: string;
  userId: number | null;
  name: string;
}

/** The part of the daily email that is the same for everyone. */
export interface DigestContent {
  /** "Ally product updates · Thu 3 Dec — 2 live, 1 waiting", before any picks. */
  subject: string;
  /** "Thu 3 Dec". */
  date: string;
  live: ProductUpdate[];
  waiting: ProductUpdate[];
  /** The update sections, in order. */
  sectionsHtml: string;
  footerHtml: string;
}

const SIZE_WORDS: Record<string, string> = {
  s: 'Small',
  m: 'Medium',
  l: 'Large',
  xl: 'Extra large',
  xxl: 'Huge',
};

/**
 * The team's daily email: what reached users today, what merged but is still
 * waiting on a release, and anything worth a second look.
 *
 * The public page is highlights; this is the detail and the reasoning behind
 * them — *Adapt stakeholder communication to their role and cadence*.
 * Sent once a day at a business-timezone hour, and only on a day with
 * something to say.
 */
@Injectable()
export class ProductUpdateDigestService {
  private readonly logger = LoggerService.getInstance(
    ProductUpdateDigestService.name,
  );

  constructor(
    private readonly updateRepository: ProductUpdateRepository,
    private readonly sourceRepository: ProductUpdateSourceRepository,
    private readonly liveness: ProductUpdateLivenessService,
    private readonly sesService: SESService,
    private readonly configService: AppConfigService,
    private readonly redisService: RedisService,
    private readonly roadmapVoting: RoadmapVotingAnalyticsService,
    private readonly roadmapFeed: RoadmapDigestFeedService,
    private readonly recipients: ProductUpdateRecipientsService,
    private readonly pairs: RoadmapPairService,
  ) {}

  // ── Your ideas this week (Roadmap v2, §4.14, §5.7b) ────────────────────────

  /**
   * The hourly tick's weekly half: on Monday, in the digest hour, each person
   * who turned "Your ideas this week" on gets one email about the ideas they
   * filed — only if something happened to one of them. Production only, like
   * the team digest. Nobody gets it without opting in: the preference is the
   * only way in, and it defaults to off.
   */
  async sendWeeklyIdeasIfDue(
    now: Date = new Date(),
  ): Promise<WeeklyIdeasOutcome> {
    const { digestHour, digestAllowed } = this.configService.productUpdates;
    const local = dayjs(now).tz(BUSINESS_TIMEZONE);
    if (local.isoWeekday() !== 1 || local.hour() !== digestHour) {
      return 'not-due';
    }
    if (!digestAllowed) return 'not-production';
    const lockKey = `roadmap:weekly-ideas:${toBusinessDateString(now)}`;
    if (!(await this.redisService.acquireLock(lockKey, 20 * 60 * 60))) {
      return 'already-sent';
    }

    const since = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const recipients = await this.roadmapFeed.recipients(
      new Date(now.getTime() - WEEKLY_RESEND_AFTER_MS),
    );
    let sent = 0;
    let skipped = 0;
    let failed = 0;
    for (const person of recipients) {
      try {
        const ideas = await this.roadmapFeed.ideasThisWeek(
          person.userId,
          since,
        );
        if (!ideas.length) {
          skipped += 1;
          continue;
        }
        const email = this.weeklyIdeasEmail(person.name, ideas, now);
        await this.sesService.sendEmail({
          from: this.configService.email.sourceEmail,
          to: [person.email],
          subject: email.subject,
          body: email.html,
          isHtml: true,
          purpose: 'roadmap weekly ideas digest',
        });
        await this.roadmapFeed.markSent(person.userId, now);
        sent += 1;
      } catch (error) {
        failed += 1;
        this.logger.error(
          `[ROADMAP] Weekly ideas digest failed for user ${person.userId}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
    return { sent, skipped, failed };
  }

  /** "Your ideas this week": the section, in the team digest's own chrome. */
  weeklyIdeasEmail(
    name: string,
    ideas: WeeklyIdeaNews[],
    now: Date,
  ): { subject: string; html: string } {
    const date = dayjs(now).tz(BUSINESS_TIMEZONE).format('ddd D MMM');
    const adminBase = this.configService.adminBaseUrl.replace(/\/$/, '');
    const ideaLink = (code: string) =>
      `${adminBase}/roadmap/i/${encodeURIComponent(code)}`;
    const shipped = ideas.filter((idea) => idea.shippedAt).length;
    const subject = `Your ideas this week · ${date}${
      shipped ? ` — ${shipped} shipped!` : ''
    }`;

    const body = section('Your ideas this week', ideas, '', (idea) => {
      const news = [
        idea.shippedAt
          ? `Shipped on ${dayjs(idea.shippedAt).tz(BUSINESS_TIMEZONE).format('D MMM')}!`
          : null,
        idea.reviewed === 'accepted' ? 'Accepted' : null,
        idea.reviewed === 'declined' ? 'Reviewed: not going ahead' : null,
        idea.comments
          ? `${idea.comments} new comment${idea.comments === 1 ? '' : 's'}`
          : null,
        idea.planUpdates
          ? `${idea.planUpdates} update${idea.planUpdates === 1 ? '' : 's'} on its plan`
          : null,
      ].filter((line): line is string => !!line);
      return `<div style="padding:14px 0;border-bottom:1px solid ${RULE}">
<p style="margin:0 0 2px;font-size:17px;line-height:1.35"><a href="${escapeHtml(ideaLink(idea.code))}" style="${linkStyle}">${escapeHtml(idea.code)}</a> · ${escapeHtml(idea.title)}</p>
<p style="margin:0;color:${MUTED};font-size:14px">${escapeHtml(STAGE_WORDS[idea.stage])} · ${escapeHtml(news.join(' · '))}</p>
</div>`;
    });

    const html = `<div style="background:#FAF7F1;padding:24px 12px;font-family:${FONT}">
<div style="font-family:${FONT};color:${INK};max-width:640px;margin:0 auto;background:#FFFFFF;border:1px solid ${RULE};border-radius:6px;padding:32px 36px;line-height:1.6">
<p style="margin:0 0 6px;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;color:${ACCENT}">Ally · Roadmap</p>
<h1 style="font-family:${FONT};font-size:26px;line-height:1.25;font-weight:normal;margin:0 0 6px">${escapeHtml(name ? `Hi ${name.split(' ')[0]}` : 'Hello')}</h1>
<p style="margin:0;color:${MUTED};font-size:15px">Here is what happened to the ideas you filed in the last seven days.</p>
${body}
<hr style="border:none;border-top:1px solid ${RULE};margin:32px 0 16px">
<p style="margin:0;color:${MUTED};font-size:13px;line-height:1.6">You get this because you turned on the weekly email in <a href="${escapeHtml(`${adminBase}/roadmap/queue?view=for-you`)}" style="${linkStyle}">Roadmap</a>. Turn it off there at any time.</p>
</div>
</div>`;
    return { subject, html };
  }

  /**
   * The hourly tick: sends once, in the configured business hour, Monday to Friday (IST), if
   * there is anything to report or anyone has pairs to answer.
   */
  async sendIfDue(now: Date = new Date()): Promise<DigestOutcome> {
    const { digestHour, digestAllowed } = this.configService.productUpdates;
    const local = dayjs(now).tz(BUSINESS_TIMEZONE);
    if (local.hour() !== digestHour) return 'not-due';
    // Weekdays only, by the business calendar. Monday's email covers the weekend (reportWindowMs).
    if (local.isoWeekday() >= 6) return 'weekend';
    const recipients = await this.digestRecipients();
    if (recipients.length === 0) return 'disabled';
    if (!digestAllowed) {
      // After the hour check, so this is one line a day, not one an hour.
      this.logger.warn(
        '[PRODUCT-UPDATES] Digest skipped: recipients are set but this is not the production database (*_prd).',
      );
      return 'not-production';
    }

    const lockKey = `product-updates:digest:${toBusinessDateString(now)}`;
    if (!(await this.redisService.acquireLock(lockKey, 20 * 60 * 60))) {
      return 'already-sent';
    }

    try {
      const outcome = await this.send(now, recipients);
      if (outcome === 'failed') await this.redisService.releaseLock(lockKey);
      return outcome;
    } catch (error) {
      await this.redisService.releaseLock(lockKey);
      throw error;
    }
  }

  /**
   * Who gets the email: everyone on the hand-kept list (Roadmap → Updates) and every staff
   * member who can vote on the roadmap, once each. Staff get their own pairs; a listed address
   * with no staff account gets the email without them.
   */
  async digestRecipients(): Promise<DigestRecipient[]> {
    const listed = await this.recipients.effective();
    let staff: Awaited<ReturnType<RoadmapPairService['eligibleStaff']>> = [];
    try {
      staff = await this.pairs.eligibleStaff();
    } catch (error) {
      this.logger.error(
        `[PRODUCT-UPDATES] Staff for the daily pairs could not be read; sending to the list only: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
    const staffByEmail = new Map(staff.map((person) => [person.email, person]));
    const byEmail = new Map<string, DigestRecipient>();
    for (const raw of listed) {
      const email = raw.trim().toLowerCase();
      const person = staffByEmail.get(email);
      byEmail.set(email, {
        email,
        userId: person?.userId ?? null,
        name: person?.name ?? '',
      });
    }
    for (const person of staff) {
      if (!byEmail.has(person.email)) {
        byEmail.set(person.email, {
          email: person.email,
          userId: person.userId,
          name: person.name,
        });
      }
    }
    return [...byEmail.values()];
  }

  /**
   * Builds and sends the day's email now, regardless of the hour: one message per person, the
   * same updates for everyone and each staff member's own pairs. Used by the hourly tick and by
   * tests.
   */
  async send(now: Date, to: DigestRecipient[]): Promise<DigestOutcome> {
    await this.silenceStale(now);
    const content = await this.build(now);

    // Pairs first, because on a day with no updates they are reason enough to send.
    const pairsByEmail = new Map<string, DailyPair[]>();
    for (const person of to) {
      if (person.userId === null) continue;
      try {
        const pairs = await this.pairs.pairsFor(person.userId, now);
        if (pairs.length) pairsByEmail.set(person.email, pairs);
      } catch (error) {
        this.logger.error(
          `[PRODUCT-UPDATES] Pairs skipped for user ${person.userId}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
    const hasUpdates = content.live.length + content.waiting.length > 0;
    if (!hasUpdates && pairsByEmail.size === 0) return 'nothing-to-report';

    const names = new Map(
      to
        .filter((person) => person.userId !== null && person.name)
        .map((person) => [person.userId as number, person.name]),
    );
    const stats = await this.roadmapVotesSection(now, names);

    let sent = 0;
    for (const person of to) {
      const email = this.render(
        content,
        stats,
        pairsByEmail.get(person.email) ?? [],
      );
      try {
        await this.sesService.sendEmail({
          from: this.configService.email.sourceEmail,
          to: [person.email],
          subject: email.subject,
          body: email.html,
          isHtml: true,
          purpose: 'product updates digest',
        });
        sent += 1;
      } catch (error) {
        this.logger.error(
          `[PRODUCT-UPDATES] Digest failed to send${
            person.userId !== null
              ? ` to user ${person.userId}`
              : ' to a listed address'
          }: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
    if (sent === 0) return 'failed';

    for (const update of content.live) {
      update.announcedAt = now;
      update.announcedLive = true;
    }
    for (const update of content.waiting) update.announcedAt = now;
    await this.updateRepository.save([...content.live, ...content.waiting]);
    await this.redisService.set(LAST_SENT_KEY, now.toISOString());
    return 'sent';
  }

  /** One person's email: the stats, their pairs, then the updates everyone gets. */
  render(
    content: DigestContent,
    stats: string,
    pairs: DailyPair[],
  ): { subject: string; html: string } {
    const adminBase = this.configService.adminBaseUrl.replace(/\/$/, '');
    const picks = pairs.length
      ? ` · ${pairs.length} pick${pairs.length === 1 ? '' : 's'} for you`
      : '';
    const sections = [
      stats,
      pairs.length ? pairsSection(pairs, adminBase) : '',
      content.sectionsHtml,
    ]
      .filter(Boolean)
      .join('\n');
    const html = `<div style="background:#FAF7F1;padding:24px 12px;font-family:${FONT}">
<div style="font-family:${FONT};color:${INK};max-width:640px;margin:0 auto;background:#FFFFFF;border:1px solid ${RULE};border-radius:6px;padding:32px 36px;line-height:1.6">
<p style="margin:0 0 6px;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;color:${ACCENT}">Ally · Product updates</p>
<h1 style="font-family:${FONT};font-size:26px;line-height:1.25;font-weight:normal;margin:0 0 6px">${escapeHtml(content.date)}</h1>
<p style="margin:0;color:${MUTED};font-size:15px">${content.live.length} live · ${content.waiting.length} waiting on a release${picks}</p>
<hr style="border:none;border-top:2px solid ${INK};margin:20px 0 0">
${sections}
<hr style="border:none;border-top:1px solid ${RULE};margin:32px 0 16px">
${content.footerHtml}
</div>
</div>`;
    return { subject: `${content.subject}${picks}`, html };
  }

  /**
   * Marks as announced everything too old to report. Without this the first
   * digest after a backfill would list seven weeks of updates as "live today".
   */
  private async silenceStale(now: Date): Promise<void> {
    const cutoff = new Date(now.getTime() - reportWindowMs(now));
    await this.updateRepository.update(
      { announcedLive: false, liveAt: And(Not(IsNull()), LessThan(cutoff)) },
      { announcedLive: true, announcedAt: now },
    );
    await this.updateRepository.update(
      {
        announcedAt: IsNull(),
        liveAt: IsNull(),
        lastMergedAt: LessThan(cutoff),
      },
      { announcedAt: now },
    );
  }

  /** The updates half of the email, the same for everyone. Empty sections say so. */
  async build(now: Date): Promise<DigestContent> {
    const cutoff = new Date(now.getTime() - reportWindowMs(now));
    const live = await this.updateRepository.find({
      where: { announcedLive: false, liveAt: MoreThanOrEqual(cutoff) },
      relations: { sources: true },
      order: { liveAt: 'ASC' },
    });
    const waiting = await this.updateRepository.find({
      where: {
        announcedAt: IsNull(),
        liveAt: IsNull(),
        lastMergedAt: MoreThanOrEqual(cutoff),
      },
      relations: { sources: true },
      order: { lastMergedAt: 'ASC' },
    });

    const lastSent = await this.redisService.get(LAST_SENT_KEY);
    const since = lastSent
      ? new Date(lastSent)
      : new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const noise = await this.sourceRepository.countNoiseSince(since);
    const counts = await this.sourceRepository.countByStatus();
    const backlog =
      counts[ProductUpdateSourceStatus.PENDING] +
      counts[ProductUpdateSourceStatus.ENRICHED];
    const pending = waiting.length
      ? await this.liveness.pendingDeployablesFor(
          waiting.map((update) => update.id),
        )
      : new Map<string, string[]>();

    const livePublic = live.filter(
      (update) => update.audience === 'public' && !update.hidden,
    );
    const liveInternal = live.filter((update) => !livePublic.includes(update));
    const worthALook = livePublic.filter(
      (update) => update.confidence < LOW_CONFIDENCE,
    );

    const date = dayjs(now).tz(BUSINESS_TIMEZONE).format('ddd D MMM');
    const subject = `Ally product updates · ${date} — ${live.length} live, ${waiting.length} waiting`;
    const adminBase = this.configService.adminBaseUrl.replace(/\/$/, '');
    const editLink = (update: ProductUpdate) =>
      `${adminBase}/product-updates?update=${encodeURIComponent(update.id)}`;

    const sections: string[] = [];
    sections.push(
      section(
        'Live for customers',
        livePublic,
        'Nothing new reached customers.',
        (update) => card(update, editLink(update), { showPublicSummary: true }),
      ),
    );
    if (worthALook.length) {
      sections.push(
        section(
          'Worth a second look',
          worthALook,
          '',
          (update) =>
            `<p style="margin:0 0 10px;font-size:15px;line-height:1.6"><a href="${editLink(update)}" style="${linkStyle}">${escapeHtml(update.title)}</a>, published automatically with low confidence (${Math.round(update.confidence * 100)}%). ${escapeHtml(update.decisionReason ?? '')}</p>`,
        ),
      );
    }
    sections.push(
      section(
        'Live for the team only',
        liveInternal,
        'Nothing internal went live.',
        (update) =>
          card(update, editLink(update), { showPublicSummary: false }),
      ),
    );
    sections.push(
      section(
        'Merged, waiting on a release',
        waiting,
        'Nothing waiting.',
        (update) =>
          card(update, editLink(update), {
            showPublicSummary: update.audience === 'public',
            waitingOn: (pending.get(update.id) ?? []).map(
              (deployable) => DEPLOYABLE_LABELS[deployable] ?? deployable,
            ),
          }),
      ),
    );

    const footerHtml = [
      noise
        ? `${noise} change(s) since the last digest were tests, docs, lint or version bumps.`
        : null,
      backlog
        ? `${backlog} merge(s) are still being read and grouped; they will appear in a later digest.`
        : null,
      `Public updates appear on the changelog as soon as they are live. Edit or hide any of them in <a href="${adminBase}/product-updates" style="${linkStyle}">Admin → Product updates</a>.`,
      `This email goes out at ${hourWords(this.configService.productUpdates.digestHour)} IST, Monday to Friday.`,
    ]
      .filter(Boolean)
      .map(
        (line) =>
          `<p style="margin:0 0 8px;color:${MUTED};font-size:13px;line-height:1.6">${line}</p>`,
      )
      .join('');

    return {
      subject,
      date,
      live,
      waiting,
      sectionsHtml: sections.join('\n'),
      footerHtml,
    };
  }

  /**
   * "Roadmap votes this month", by name — so the team sees who is shaping the
   * roadmap: each person's picks from the daily pairs ("12 of 15" answered) and
   * the votes they cast, the same vote figures as Analytics → Highlights →
   * Priority (AAQ-254), which reads the same service.
   *
   * People lead by picks, then votes, highest first, as recognition (*Social
   * Presence and Recognition in Crowdsourced Work*). Anyone who has neither
   * picked nor voted is left off, so nobody is ranked at the bottom of a table.
   *
   * First section of the email, but a rider on one that is going out anyway: it
   * never makes a digest send on its own, and a failure here drops the section
   * rather than the email.
   */
  private async roadmapVotesSection(
    now: Date,
    fallbackNames: Map<number, string> = new Map(),
  ): Promise<string> {
    try {
      const data = await this.roadmapVoting.getRoadmapVoting(now);
      let picks = new Map<number, { sent: number; picked: number }>();
      try {
        picks = await this.pairs.picksThisMonth(now);
      } catch (error) {
        this.logger.error(
          `[PRODUCT-UPDATES] Picks left out of the votes section: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
      const month = data.months.find((m) => m.partial);
      const anyPicks = [...picks.values()].some((p) => p.picked > 0);
      if ((!month || month.users.length === 0) && !anyPicks) return '';

      const nameOf = new Map(data.users.map((u) => [u.userId, u.name]));
      const name = (userId: number) =>
        nameOf.get(userId) || fallbackNames.get(userId) || `Admin #${userId}`;
      const votesOf = new Map((month?.users ?? []).map((u) => [u.userId, u]));
      const people = new Set<number>();
      for (const u of month?.users ?? []) if (u.votes > 0) people.add(u.userId);
      for (const [userId, p] of picks) if (p.picked > 0) people.add(userId);
      const picked = (userId: number) => picks.get(userId)?.picked ?? 0;
      const votes = (userId: number) => votesOf.get(userId)?.votes ?? 0;
      const ordered = [...people].sort(
        (a, b) =>
          picked(b) - picked(a) ||
          votes(b) - votes(a) ||
          name(a).localeCompare(name(b)),
      );

      const monthName = dayjs(now).tz(BUSINESS_TIMEZONE).format('MMMM');
      const th = (label: string, align: 'left' | 'right') =>
        `<th style="padding:0 ${align === 'left' ? '16px' : '0'} 6px ${align === 'left' ? '0' : '16px'};border-bottom:1px solid ${RULE};text-align:${align};font-size:12px;font-weight:normal;color:${MUTED}">${label}</th>`;
      const cell = (content: string, last = false) =>
        `<td style="padding:7px ${last ? '0' : '16px'} 7px 0;border-bottom:1px solid ${RULE};text-align:right;font-size:15px;font-variant-numeric:tabular-nums">${content}</td>`;
      const rows = ordered
        .map((userId) => {
          const p = picks.get(userId);
          const pickCell = p && p.sent > 0 ? `${p.picked} of ${p.sent}` : '—';
          const v = votesOf.get(userId);
          // Where this person's votes went, as a label rather than a number:
          // under a third on colleagues' ideas = mostly their own, over two
          // thirds = mostly colleagues'.
          let balance = '—';
          if (v && v.votes > 0) {
            const othersShare = (v.votesOnOthers ?? v.votes) / v.votes;
            balance =
              othersShare < 1 / 3
                ? 'Most votes to own ideas'
                : othersShare > 2 / 3
                  ? "Most votes to other people's ideas"
                  : 'Balanced';
          }
          return `<tr><td style="padding:7px 16px 7px 0;border-bottom:1px solid ${RULE};font-size:15px">${escapeHtml(name(userId))}</td>${cell(escapeHtml(pickCell))}${cell(votes(userId).toLocaleString('en-IN'))}${cell(escapeHtml(balance), true)}</tr>`;
        })
        .join('');
      const table = rows
        ? `<table style="border-collapse:collapse;width:100%;font-family:${FONT}"><tr>${th('Name', 'left')}${th('Pairs picked', 'right')}${th('Votes cast', 'right')}${th('Balance', 'right')}</tr>${rows}</table>`
        : `<p style="margin:0;color:${MUTED}">No picks or votes yet this month.</p>`;

      return `${heading(`Roadmap votes in ${monthName} so far:`)}
${table}`;
    } catch (error) {
      this.logger.error(
        `[PRODUCT-UPDATES] Roadmap votes section skipped: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return '';
    }
  }
}

/** 18 → "6pm", 9 → "9am", 0 → "12am". */
function hourWords(hour: number): string {
  if (hour === 0) return '12am';
  if (hour < 12) return `${hour}am`;
  if (hour === 12) return '12pm';
  return `${hour - 12}pm`;
}

/**
 * The daily pairs: "Which should we build first?", one row per pair, two idea cards each.
 *
 * Each whole card is one link to the admin app's pick page for that pair and idea, which
 * records the pick once the person is signed in (and sends them through login first when they
 * are not). Fluid without media queries — the email is inline styles only: two 314px cards
 * plus a 12px gap fill the 640px column side by side, and stack on a phone.
 */
function pairsSection(pairs: DailyPair[], adminBase: string): string {
  const pickLink = (pickId: string, ideaId: string) =>
    `${adminBase}/roadmap/pick/${encodeURIComponent(pickId)}/${encodeURIComponent(ideaId)}`;
  const ideaCard = (
    pair: DailyPair,
    idea: DailyPair['a'],
    side: 'left' | 'right',
  ) => {
    const gap = side === 'left' ? 'margin:0 12px 12px 0' : 'margin:0 0 12px 0';
    const summary = (idea.body ?? '').split('\n')[0].trim();
    const short =
      summary.length > 150 ? `${summary.slice(0, 147).trimEnd()}…` : summary;
    const meta = [
      idea.effort ? SIZE_WORDS[idea.effort] : null,
      idea.productGoal,
    ]
      .filter(Boolean)
      .join(' · ');
    return `<a href="${escapeHtml(pickLink(pair.pickId, idea.id))}" style="display:inline-block;vertical-align:top;width:100%;max-width:314px;${gap};font-size:16px;line-height:1.6;text-decoration:none;color:${INK}">
<div style="border:1px solid ${RULE};border-radius:6px;padding:16px 18px 14px;background:#FFFFFF">
<p style="margin:0 0 6px;font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:${ACCENT}">${escapeHtml(idea.displayCode)}</p>
<div style="min-height:142px">
<p style="margin:0 0 6px;font-size:17px;line-height:1.3;font-weight:bold;color:${INK}">${escapeHtml(idea.title)}</p>
${short ? `<p style="margin:0 0 10px;font-size:14px;line-height:1.5;color:#4A4538">${escapeHtml(short)}</p>` : ''}
</div>
<p style="margin:0 0 12px;font-size:12px;font-style:italic;color:${MUTED}">${escapeHtml(meta)}</p>
<p style="margin:0;padding-top:10px;border-top:1px solid ${RULE};font-size:14px;color:${ACCENT}">This one first &rarr;</p>
</div>
</a>`;
  };
  const rows = pairs
    .map(
      (
        pair,
        i,
      ) => `<div style="padding:16px 0 4px;${i < pairs.length - 1 ? `border-bottom:1px solid ${RULE}` : ''}">
<p style="margin:0 0 10px;font-size:13px;color:${MUTED}">${i + 1} of ${pairs.length}</p>
<div style="font-size:0;line-height:0">${ideaCard(pair, pair.a, 'left')}${ideaCard(pair, pair.b, 'right')}</div>
</div>`,
    )
    .join('\n');
  return `${heading('Which should we build first?')}
<p style="margin:12px 0 4px;font-size:15px;line-height:1.6">Tap one idea in each pair. It opens in Ally and counts as your pick. You get one pick per pair, and you can change it by tapping the other card.</p>
${rows}
<p style="margin:12px 0 0;color:${MUTED};font-size:13px;line-height:1.6">Everyone gets different pairs, and the same ideas come back in new pairings on other days. Together, the picks rank the roadmap.</p>`;
}

function heading(text: string): string {
  return `<h2 style="font-family:${FONT};font-size:13px;font-weight:normal;letter-spacing:0.12em;text-transform:uppercase;color:${MUTED};margin:32px 0 6px;padding-bottom:8px;border-bottom:1px solid ${RULE}">${escapeHtml(text)}</h2>`;
}

function section<T>(
  title: string,
  items: T[],
  empty: string,
  render: (item: T) => string,
): string {
  if (items.length === 0 && !empty) return '';
  const body = items.length
    ? items.map(render).join('\n')
    : `<p style="margin:12px 0 0;color:${MUTED};font-style:italic">${escapeHtml(empty)}</p>`;
  return `${heading(`${title}${items.length ? ` (${items.length})` : ''}`)}\n${body}`;
}

/** One update: no box, just a hairline above every entry after the heading's own rule. */
function card(
  update: ProductUpdate,
  editLink: string,
  options: { showPublicSummary: boolean; waitingOn?: string[] },
): string {
  const surfaces = update.surfaces
    .map((surface) => SURFACE_LABELS[surface] ?? surface)
    .join(', ');
  const meta = [capitalise(update.kind), surfaces, update.area]
    .filter(Boolean)
    .join(' · ');
  const notes = update.teamNotes
    .split('\n')
    .map((line) => line.replace(/^\s*[-*]\s*/, '').trim())
    .filter(Boolean)
    .map((line) => `<li style="margin:0 0 4px">${escapeHtml(line)}</li>`)
    .join('');
  const links = (update.sources ?? [])
    .map((source) => {
      const label =
        source.prNumber !== null
          ? `${source.repo}#${source.prNumber}`
          : `${source.repo} push`;
      return source.prUrl
        ? `<a href="${escapeHtml(source.prUrl)}" style="${linkStyle}">${escapeHtml(label)}</a>`
        : escapeHtml(label);
    })
    .join(' · ');
  return `<div style="padding:18px 0;border-bottom:1px solid ${RULE}">
<p style="margin:0 0 2px;font-size:18px;line-height:1.35;font-weight:bold">${escapeHtml(update.title)}</p>
<p style="margin:0 0 10px;color:${MUTED};font-size:13px;font-style:italic">${escapeHtml(meta)}${
    options.waitingOn?.length
      ? ` · waiting on the ${escapeHtml(options.waitingOn.join(' and '))}`
      : ''
  }</p>
${options.showPublicSummary ? `<p style="margin:0 0 10px;font-size:16px">${escapeHtml(update.summary)}</p>` : ''}
${notes ? `<ul style="margin:0 0 10px;padding-left:20px;font-size:14px;color:#4A4538">${notes}</ul>` : ''}
<p style="margin:0;font-size:13px;color:${MUTED}">${links}${links ? ' · ' : ''}<a href="${escapeHtml(editLink)}" style="${linkStyle}">Edit</a></p>
</div>`;
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
