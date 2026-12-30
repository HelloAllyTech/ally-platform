import { DataSource } from 'typeorm';
import { EmailSendRecord } from 'src/aws/type/email-send-recorder';
import { SortOrder } from 'src/common/type/common.type';
import { AppConfigService } from 'src/config/config.service';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from 'src/whatsapp/shared-store/test/shared-store.pg';
import { EmailStatus } from '../../constants/email-log.constants';
import { EmailLogSortBy } from '../../dto/email-log.dto';
import { EmailLogEvent } from '../../entity/email-log-event.entity';
import { EmailLog } from '../../entity/email-log.entity';
import { ParsedSesEvent } from '../../util/ses-event.util';
import { EmailLogService } from '../email-log.service';

describePg('EmailLogService (Postgres)', () => {
  let db: DataSource;
  let service: EmailLogService;
  const config = {
    email: { ses: {} as { configurationSet?: string } },
    sqs: { emailEvents: {} as { queueUrl?: string } },
  };

  const send = (over: Partial<EmailSendRecord> = {}) =>
    service.record({
      messageId: 'm-1',
      recipients: ['Asha.R@acme.test'],
      subject: 'Your Acme sign-in code',
      purpose: 'login OTP',
      maskRecipients: false,
      ...over,
    });
  const event = (over: Partial<ParsedSesEvent> = {}) =>
    service.applyEvent({
      messageId: 'm-1',
      status: EmailStatus.DELIVERED,
      occurredAt: new Date(),
      recipients: [],
      reasonCode: null,
      detail: null,
      ...over,
    });

  beforeAll(async () => {
    db = await openTestDataSource([EmailLog, EmailLogEvent]);
    service = new EmailLogService(
      db.getRepository(EmailLog),
      db.getRepository(EmailLogEvent),
      db,
      config as unknown as AppConfigService,
    );
  });
  beforeEach(() => db.query('TRUNCATE email_logs CASCADE'));
  afterAll(async () => {
    await db.query('TRUNCATE email_logs CASCADE');
    await closeTestDataSource(db);
  });

  it('follows an email from sent to delivered, with its history', async () => {
    await send();
    await event({ detail: '250 OK' });

    const { data, total, counts } = await service.list({});
    expect(total).toBe(1);
    expect(data[0]).toMatchObject({
      recipient: 'asha.r@acme.test',
      type: { key: 'login OTP', label: 'Sign-in code' },
      status: EmailStatus.DELIVERED,
    });
    expect(counts).toMatchObject({ delivered: 1, sent: 0, bounced: 0 });
    const detail = await service.get(data[0].id);
    expect(detail.events.map((e) => e.status)).toEqual(['sent', 'delivered']);
  });

  it('never goes backwards, and records a repeated event once', async () => {
    await send();
    const occurredAt = new Date();
    await event({ occurredAt });
    await event({ occurredAt });
    await event({ status: EmailStatus.DELAYED, occurredAt });

    const { data } = await service.list({});
    expect(data[0].status).toBe(EmailStatus.DELIVERED);
    expect((await service.get(data[0].id)).events).toHaveLength(3);

    await event({ status: EmailStatus.BOUNCED });
    expect((await service.list({})).data[0].status).toBe(EmailStatus.BOUNCED);
  });

  it('updates only the recipient the event names', async () => {
    await send({ recipients: ['a@x.test', 'b@x.test'], maskRecipients: true });
    await event({ status: EmailStatus.BOUNCED, recipients: ['b@x.test'] });

    const { data, counts } = await service.list({});
    expect(counts).toMatchObject({ sent: 1, bounced: 1 });
    // Masked: neither the address nor the subject is kept anywhere.
    expect(data.every((row) => row.recipient === '***@x.test')).toBe(true);
    expect(data.every((row) => row.subject === null)).toBe(true);
  });

  it('retries an event that beat its row, and drops an old stranger', async () => {
    await expect(event()).rejects.toThrow('No email log row yet');
    await expect(
      event({ occurredAt: new Date(Date.now() - 60 * 60 * 1000) }),
    ).resolves.toBeUndefined();
  });

  it('logs a failed send with its reason', async () => {
    await send({ messageId: null, error: 'Throttled for a@x.test' });
    const { data } = await service.list({});
    expect(data[0].status).toBe(EmailStatus.FAILED);
    expect((await service.get(data[0].id)).events[0].detail).toBe(
      'Throttled for [address]',
    );
  });

  it('searches, filters, sorts and pages; counts ignore the status filter', async () => {
    await send({ messageId: 'm-1', recipients: ['c_1@acme.test'] });
    await send({ messageId: 'm-2', recipients: ['cx1@acme.test'] });
    await send({
      messageId: 'm-3',
      recipients: ['a@other.test'],
      subject: 'Course due',
      purpose: 'course reminder',
    });
    await event({ messageId: 'm-2' });
    const recipients = async (q: Parameters<typeof service.list>[0]) =>
      (await service.list(q)).data.map((row) => row.recipient);

    expect(await recipients({ search: 'ACME.test' })).toHaveLength(2);
    // "_" is a letter here, not a wildcard.
    expect(await recipients({ search: 'c_1@' })).toEqual(['c_1@acme.test']);
    expect(await recipients({ search: 'course due' })).toEqual([
      'a@other.test',
    ]);
    expect(await recipients({ type: 'course reminder' })).toEqual([
      'a@other.test',
    ]);
    expect(
      await recipients({
        sortBy: EmailLogSortBy.RECIPIENT,
        sortOrder: SortOrder.ASC,
        limit: 1,
      }),
    ).toEqual(['a@other.test']);
    expect((await recipients({ sortBy: EmailLogSortBy.STATUS }))[0]).toBe(
      'cx1@acme.test',
    );
    expect(
      await recipients({ dateFrom: new Date(Date.now() + 1000).toISOString() }),
    ).toEqual([]);

    const filtered = await service.list({ statuses: [EmailStatus.DELIVERED] });
    expect(filtered.total).toBe(1);
    expect(filtered.counts).toMatchObject({ sent: 2, delivered: 1 });
    expect(filtered.types.map((t) => t.label)).toEqual([
      'Course reminder',
      'Sign-in code',
    ]);
  });

  it('deletes emails past the retention period, history included', async () => {
    await send();
    await send({ messageId: 'm-2' });
    await db.query(
      `UPDATE email_logs SET "createdAt" = now() - interval '91 days' WHERE "messageId" = 'm-1'`,
    );
    await service.deleteExpired();
    expect((await service.list({})).total).toBe(1);
    expect(await db.getRepository(EmailLogEvent).count()).toBe(1);
  });

  it('says whether delivery tracking is connected', async () => {
    expect((await service.list({})).deliveryTrackingConnected).toBe(false);
    config.email.ses.configurationSet = 'set';
    config.sqs.emailEvents.queueUrl = 'queue';
    expect((await service.list({})).deliveryTrackingConnected).toBe(true);
  });
});
