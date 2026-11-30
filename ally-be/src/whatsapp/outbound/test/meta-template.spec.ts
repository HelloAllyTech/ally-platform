import { recordedWebhook } from '../../test/fixtures/recorded';
import {
  fromMetaTemplate,
  MetaTemplate,
  parseTemplateStatusUpdates,
  sendComponents,
  statusFromMeta,
  toMetaCreate,
} from '../templates/meta-template';
import { templateProblems } from '../templates/template-limits';

describe('WA-B Meta template mapping', () => {
  const listed = recordedWebhook<{ data: MetaTemplate[] }>(
    'template-list',
  ).data;

  it('reads a listed template, its status and buttons', () => {
    const t = fromMetaTemplate(listed[0]);
    expect(t).toEqual({
      metaTemplateId: '594425479261596',
      status: 'approved',
      rejectedReason: null,
      content: {
        name: 'appointment_reminder',
        language: 'en',
        category: 'UTILITY',
        header: 'Reminder',
        body: 'Hi {{1}}, this is a reminder of your appointment on {{2}} at {{3}}.',
        bodyExamples: ['Priya', 'Tue 2 Dec', '4:00 pm'],
        buttons: ['Confirm', 'Change', 'Cancel'],
      },
    });
    expect(fromMetaTemplate(listed[1]).status).toBe('pending');
    const rejected = fromMetaTemplate(listed[2]);
    expect(rejected.status).toBe('rejected');
    expect(rejected.rejectedReason).toBe('INVALID_FORMAT');
    expect(rejected.content.category).toBe('MARKETING');
    expect(rejected.content.footer).toBe('Reply STOP to opt out');
  });

  it('round-trips a template to Meta’s create payload', () => {
    const { content } = fromMetaTemplate(listed[0]);
    expect(templateProblems(content)).toEqual([]);
    const payload = toMetaCreate(content);
    expect(payload).toEqual({
      name: 'appointment_reminder',
      language: 'en',
      category: 'UTILITY',
      components: listed[0].components,
    });
  });

  it('maps Meta’s status words', () => {
    expect(statusFromMeta('APPROVED')).toBe('approved');
    expect(statusFromMeta('REJECTED')).toBe('rejected');
    expect(statusFromMeta('PAUSED')).toBe('paused');
    expect(statusFromMeta('DISABLED')).toBe('disabled');
    expect(statusFromMeta('IN_APPEAL')).toBe('pending');
    expect(statusFromMeta(undefined)).toBe('pending');
  });

  it('reads the template-status webhook (approved, rejected with reason, paused)', () => {
    expect(
      parseTemplateStatusUpdates(recordedWebhook('template-status-approved')),
    ).toEqual([
      {
        wabaId: '102290129340398',
        metaTemplateId: '594425479261596',
        name: 'appointment_reminder',
        language: 'en',
        status: 'approved',
        event: 'APPROVED',
        reason: null,
      },
    ]);
    const [rejected] = parseTemplateStatusUpdates(
      recordedWebhook('template-status-rejected'),
    );
    expect(rejected).toMatchObject({
      status: 'rejected',
      reason: 'INVALID_FORMAT',
    });
    const [paused] = parseTemplateStatusUpdates(
      recordedWebhook('template-status-paused'),
    );
    expect(paused).toMatchObject({ status: 'paused', reason: null });
  });

  it('ignores message and status webhooks', () => {
    expect(
      parseTemplateStatusUpdates(recordedWebhook('status-failed')),
    ).toEqual([]);
    expect(
      parseTemplateStatusUpdates(recordedWebhook('voice-note-en')),
    ).toEqual([]);
    expect(parseTemplateStatusUpdates(null)).toEqual([]);
  });

  it('builds a send’s body values and button payloads', () => {
    expect(
      sendComponents(['Priya', 'Tue 2 Dec'], ['outbound:a', '', 'outbound:c']),
    ).toEqual([
      {
        type: 'body',
        parameters: [
          { type: 'text', text: 'Priya' },
          { type: 'text', text: 'Tue 2 Dec' },
        ],
      },
      {
        type: 'button',
        sub_type: 'quick_reply',
        index: '0',
        parameters: [{ type: 'payload', payload: 'outbound:a' }],
      },
      {
        type: 'button',
        sub_type: 'quick_reply',
        index: '2',
        parameters: [{ type: 'payload', payload: 'outbound:c' }],
      },
    ]);
    expect(sendComponents([])).toEqual([]);
  });
});
