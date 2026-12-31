import { Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  LessThan,
  LessThanOrEqual,
  Repository,
  SelectQueryBuilder,
} from 'typeorm';
import { maskEmail } from 'src/aws/service/ses.service';
import {
  EmailSendRecord,
  EmailSendRecorder,
} from 'src/aws/type/email-send-recorder';
import { SortOrder } from 'src/common/type/common.type';
import { AppConfigService } from 'src/config/config.service';
import { LoggerService } from 'src/logger/logger.service';
import { scheduledTaskRegistry } from 'src/scheduler/registry/scheduled-task.registry';
import {
  EMAIL_LOG_RETENTION_DAYS,
  EMAIL_PURPOSE_LABELS,
  EMAIL_STATUS_RANK,
  EmailStatus,
  UNMATCHED_EVENT_RETRY_MS,
} from '../constants/email-log.constants';
import {
  EmailLogDetailDto,
  EmailLogDto,
  EmailLogSortBy,
  EmailLogTypeDto,
  ListEmailLogsQueryDto,
  ListEmailLogsResponseDto,
} from '../dto/email-log.dto';
import { EmailLogEvent } from '../entity/email-log-event.entity';
import { EmailLog } from '../entity/email-log.entity';
import {
  ParsedSesEvent,
  recipientKey,
  scrubDetail,
} from '../util/ses-event.util';

const SORT_COLUMNS: Record<EmailLogSortBy, string> = {
  [EmailLogSortBy.SENT_AT]: 'log.createdAt',
  [EmailLogSortBy.UPDATED_AT]: 'log.statusAt',
  [EmailLogSortBy.RECIPIENT]: 'log.recipient',
  [EmailLogSortBy.TYPE]: 'log.purpose',
  [EmailLogSortBy.STATUS]: 'log.statusRank',
};

@Injectable()
export class EmailLogService implements EmailSendRecorder, OnModuleInit {
  private readonly logger = LoggerService.getInstance(EmailLogService.name);

  constructor(
    @InjectRepository(EmailLog)
    private readonly logs: Repository<EmailLog>,
    @InjectRepository(EmailLogEvent)
    private readonly events: Repository<EmailLogEvent>,
    private readonly dataSource: DataSource,
    private readonly config: AppConfigService,
  ) {}

  onModuleInit(): void {
    scheduledTaskRegistry.register('daily', 'email-log-retention', () =>
      this.deleteExpired(),
    );
  }

  /** Never throws: see {@link EmailSendRecorder}. */
  async record(send: EmailSendRecord): Promise<void> {
    try {
      const now = new Date();
      const status = send.error ? EmailStatus.FAILED : EmailStatus.SENT;
      const detail = scrubDetail(send.error);
      const rows = send.recipients.map((address) =>
        this.logs.create({
          messageId: send.messageId,
          recipient: (send.maskRecipients
            ? maskEmail(address)
            : address.trim().toLowerCase()
          ).slice(0, 320),
          recipientMasked: send.maskRecipients,
          recipientKey: send.messageId
            ? recipientKey(send.messageId, address)
            : null,
          subject: send.maskRecipients ? null : send.subject.slice(0, 500),
          purpose: send.purpose.slice(0, 100),
          status,
          statusRank: EMAIL_STATUS_RANK[status],
          statusAt: now,
          reasonCode: null,
          detail,
        }),
      );
      if (!rows.length) return;
      await this.dataSource.transaction(async (manager) => {
        const saved = await manager.save(EmailLog, rows);
        await manager.insert(
          EmailLogEvent,
          saved.map((row) => ({
            emailLogId: row.id,
            status,
            occurredAt: now,
            reasonCode: null,
            detail,
          })),
        );
      });
    } catch (error) {
      this.logger.error(
        `Could not log an email (purpose=${send.purpose}): ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }

  /**
   * Applies one delivery event. Safe to repeat and to run out of order.
   * Throws only for an event worth trying again.
   */
  async applyEvent(event: ParsedSesEvent): Promise<void> {
    const rows = await this.logs.findBy({ messageId: event.messageId });
    if (!rows.length) {
      if (Date.now() - event.occurredAt.getTime() < UNMATCHED_EVENT_RETRY_MS) {
        throw new Error('No email log row yet for this delivery event');
      }
      return;
    }

    const keys = new Set(
      event.recipients.map((address) => recipientKey(event.messageId, address)),
    );
    const named = rows.filter(
      (row) => row.recipientKey && keys.has(row.recipientKey),
    );
    // An event that names nobody is about them all. One that names an address
    // we don't recognise (a server may rewrite it) is safe only with one row.
    const targets =
      keys.size === 0 ? rows : named.length || rows.length > 1 ? named : rows;

    const { status, occurredAt, reasonCode, detail } = event;
    const statusRank = EMAIL_STATUS_RANK[status];
    await this.dataSource.transaction(async (manager) => {
      for (const { id } of targets) {
        await manager
          .createQueryBuilder()
          .insert()
          .into(EmailLogEvent)
          .values({ emailLogId: id, status, occurredAt, reasonCode, detail })
          .orIgnore()
          .execute();
        await manager.update(
          EmailLog,
          { id, statusRank: LessThanOrEqual(statusRank) },
          { status, statusRank, statusAt: occurredAt, reasonCode, detail },
        );
      }
    });
  }

  async list(query: ListEmailLogsQueryDto): Promise<ListEmailLogsResponseDto> {
    const page = this.filtered(query);
    if (query.statuses?.length) {
      page.andWhere('log.status IN (:...statuses)', {
        statuses: query.statuses,
      });
    }
    const order = query.sortOrder === SortOrder.ASC ? 'ASC' : 'DESC';
    const sortBy = query.sortBy ?? EmailLogSortBy.SENT_AT;
    page.orderBy(SORT_COLUMNS[sortBy], order);
    // Ties (a status shared by hundreds) read newest first, and pages never overlap.
    if (sortBy !== EmailLogSortBy.SENT_AT) {
      page.addOrderBy('log.createdAt', 'DESC');
    }
    page
      .addOrderBy('log.id', 'ASC')
      .limit(query.limit ?? 25)
      .offset(query.offset ?? 0);

    const [[rows, total], counted, purposes] = await Promise.all([
      page.getManyAndCount(),
      this.filtered(query)
        .select('log.status', 'status')
        .addSelect('COUNT(*)::int', 'count')
        .groupBy('log.status')
        .getRawMany<{ status: EmailStatus; count: number }>(),
      this.logs
        .createQueryBuilder('log')
        .select('DISTINCT log.purpose', 'purpose')
        .getRawMany<{ purpose: string }>(),
    ]);

    const counts = Object.fromEntries(
      Object.values(EmailStatus).map((status) => [status, 0]),
    ) as Record<EmailStatus, number>;
    for (const { status, count } of counted) counts[status] = count;

    return {
      data: rows.map((row) => this.toDto(row)),
      total,
      counts,
      types: purposes
        .map(({ purpose }) => this.type(purpose))
        .sort((a, b) => a.label.localeCompare(b.label)),
      deliveryTrackingConnected: Boolean(
        this.config.email.ses.configurationSet &&
        this.config.sqs.emailEvents.queueUrl,
      ),
    };
  }

  async get(id: string): Promise<EmailLogDetailDto> {
    const row = await this.logs.findOneBy({ id });
    if (!row) throw new NotFoundException('Email not found');
    const events = await this.events.find({
      where: { emailLogId: id },
      order: { occurredAt: 'ASC' },
    });
    return {
      ...this.toDto(row),
      messageId: row.messageId,
      events: events.map(({ status, occurredAt, reasonCode, detail }) => ({
        status,
        occurredAt,
        reasonCode,
        detail,
      })),
    };
  }

  async deleteExpired(now = new Date()): Promise<void> {
    const cutoff = new Date(now);
    cutoff.setUTCDate(cutoff.getUTCDate() - EMAIL_LOG_RETENTION_DAYS);
    const { affected } = await this.logs.delete({
      createdAt: LessThan(cutoff),
    });
    if (affected) this.logger.info(`Deleted ${affected} expired email logs`);
  }

  /** Every filter but status, which the per-status counts must ignore. */
  private filtered(query: ListEmailLogsQueryDto): SelectQueryBuilder<EmailLog> {
    const qb = this.logs.createQueryBuilder('log').where('TRUE');
    const search = query.search?.trim();
    if (search) {
      qb.andWhere(
        '(log.recipient ILIKE :search OR log.subject ILIKE :search)',
        {
          search: `%${search.replace(/[\\%_]/g, '\\$&')}%`,
        },
      );
    }
    if (query.type) {
      qb.andWhere('log.purpose = :purpose', { purpose: query.type });
    }
    if (query.dateFrom) {
      qb.andWhere('log.createdAt >= :from', { from: query.dateFrom });
    }
    if (query.dateTo) {
      qb.andWhere('log.createdAt <= :to', { to: query.dateTo });
    }
    return qb;
  }

  private type(purpose: string): EmailLogTypeDto {
    return { key: purpose, label: EMAIL_PURPOSE_LABELS[purpose] ?? purpose };
  }

  private toDto(row: EmailLog): EmailLogDto {
    return {
      id: row.id,
      recipient: row.recipient,
      recipientMasked: row.recipientMasked,
      subject: row.subject,
      type: this.type(row.purpose),
      status: row.status,
      reasonCode: row.reasonCode,
      sentAt: row.createdAt,
      updatedAt: row.statusAt,
    };
  }
}
