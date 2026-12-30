import {
  EmailReasonCode,
  EmailStatus,
} from '../../constants/email-log.constants';
import { parseSesEvent, recipientKey, scrubDetail } from '../ses-event.util';

const mail = { messageId: 'm-1', timestamp: '2026-12-30T05:03:11.000Z' };
const bounce = (
  bounceSubType: string,
  bounceType = 'Permanent',
  recipient: object = {},
) =>
  parseSesEvent(
    JSON.stringify({
      eventType: 'Bounce',
      mail,
      bounce: {
        timestamp: '2026-12-30T05:03:20.000Z',
        bounceType,
        bounceSubType,
        bouncedRecipients: [{ emailAddress: 'a@x.in', ...recipient }],
      },
    }),
  );

describe('parseSesEvent', () => {
  const delivery = {
    eventType: 'Delivery',
    mail,
    delivery: {
      timestamp: '2026-12-30T05:03:12.500Z',
      recipients: ['a@x.in'],
      smtpResponse: '250 2.0.0 OK',
    },
  };
  const parsed = {
    messageId: 'm-1',
    status: EmailStatus.DELIVERED,
    occurredAt: new Date('2026-12-30T05:03:12.500Z'),
    recipients: ['a@x.in'],
    reasonCode: null,
    detail: '250 2.0.0 OK',
  };

  it('reads an event inside an SNS envelope, and a bare one', () => {
    expect(
      parseSesEvent(JSON.stringify({ Message: JSON.stringify(delivery) })),
    ).toEqual(parsed);
    expect(parseSesEvent(JSON.stringify(delivery))).toEqual(parsed);
  });

  it.each([
    ['not JSON', 'hello'],
    ['JSON null', 'null'],
    [
      'the SNS test message',
      JSON.stringify({ Message: 'Successfully validated SNS topic' }),
    ],
    ['a Send event', JSON.stringify({ eventType: 'Send', mail })],
    ['no message id', JSON.stringify({ eventType: 'Delivery', mail: {} })],
  ])('ignores %s', (_name, body) => {
    expect(parseSesEvent(body)).toBeNull();
  });

  it.each([
    ['Suppressed', EmailReasonCode.SUPPRESSED],
    ['OnAccountSuppressionList', EmailReasonCode.SUPPRESSED],
    ['NoEmail', EmailReasonCode.ADDRESS_NOT_FOUND],
    ['MailboxFull', EmailReasonCode.MAILBOX_FULL],
    ['ContentRejected', EmailReasonCode.CONTENT_REJECTED],
    ['General', null],
  ])('explains a %s bounce', (subType, reason) => {
    expect(bounce(subType)?.reasonCode).toBe(reason);
  });

  it('tells a policy block from a missing address by the server reply', () => {
    expect(
      bounce('General', 'Permanent', {
        diagnosticCode: 'smtp; 550 5.7.1 Message rejected by policy',
      })?.reasonCode,
    ).toBe(EmailReasonCode.BLOCKED);
    expect(
      bounce('General', 'Permanent', {
        diagnosticCode: 'smtp; 550-5.1.1 The account does not exist',
      })?.reasonCode,
    ).toBe(EmailReasonCode.ADDRESS_NOT_FOUND);
  });

  it('reads a delay, a complaint and a reject', () => {
    expect(
      parseSesEvent(
        JSON.stringify({
          eventType: 'DeliveryDelay',
          mail,
          deliveryDelay: {
            delayType: 'MailboxFull',
            delayedRecipients: [{ emailAddress: 'a@x.in' }],
          },
        }),
      ),
    ).toMatchObject({
      status: EmailStatus.DELAYED,
      reasonCode: EmailReasonCode.MAILBOX_FULL,
    });
    expect(
      parseSesEvent(
        JSON.stringify({
          eventType: 'Complaint',
          mail,
          complaint: { complainedRecipients: [{ emailAddress: 'a@x.in' }] },
        }),
      ),
    ).toMatchObject({ status: EmailStatus.COMPLAINED, recipients: ['a@x.in'] });
    expect(
      parseSesEvent(
        JSON.stringify({
          eventType: 'Reject',
          mail,
          reject: { reason: 'Bad content' },
        }),
      ),
    ).toMatchObject({ status: EmailStatus.REJECTED, recipients: [] });
  });
});

it('keeps addresses out of the detail text', () => {
  expect(scrubDetail('550 <a.b@x.in>: user a.b@x.in unknown')).toBe(
    '550 <[address]>: user [address] unknown',
  );
  expect(scrubDetail('  ')).toBeNull();
});

it('keys a recipient per message, whatever the letter case', () => {
  expect(recipientKey('m', 'A@x.in ')).toBe(recipientKey('m', 'a@x.in'));
  expect(recipientKey('m', 'a@x.in')).not.toBe(recipientKey('n', 'a@x.in'));
});
