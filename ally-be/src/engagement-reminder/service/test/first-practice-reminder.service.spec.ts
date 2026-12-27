import { FirstPracticeReminderService } from '../first-practice-reminder.service';
import {
  ENGAGEMENT_REMINDER_TYPE,
  FIRST_PRACTICE_REMINDER_KIND,
} from '../../constant/engagement-reminder.constant';
import { buildFirstPracticeMessage } from '../../util/first-practice-message.util';

/** 2026-12-26 at the given hour, India time (UTC+5:30). */
const ist = (hour: number) =>
  new Date(Date.UTC(2026, 11, 26, hour, 0) - 330 * 60_000);

describe('FirstPracticeReminderService (OPP-0987)', () => {
  let dataSource: { query: jest.Mock };
  let ses: { sendEmail: jest.Mock };
  let notifications: { create: jest.Mock };
  let deviceTokens: { getTokensForUser: jest.Mock };
  let push: { sendDataMessage: jest.Mock };
  let service: FirstPracticeReminderService;

  const candidate = {
    userId: 7,
    tenantId: 'tenant-1',
    email: 'new@example.com',
    name: 'Asha',
  };

  beforeEach(() => {
    dataSource = { query: jest.fn().mockResolvedValue([candidate]) };
    ses = { sendEmail: jest.fn().mockResolvedValue(true) };
    notifications = { create: jest.fn().mockResolvedValue({}) };
    deviceTokens = { getTokensForUser: jest.fn().mockResolvedValue(['tok']) };
    push = { sendDataMessage: jest.fn().mockResolvedValue(undefined) };
    service = new FirstPracticeReminderService(
      dataSource as never,
      {
        app: { baseUrl: 'https://app.example.com' },
        email: { sourceEmail: 'ally@example.com' },
      } as never,
      ses as never,
      notifications as never,
      deviceTokens as never,
      push as never,
    );
  });

  it('sends nothing outside the daytime window', async () => {
    expect(await service.evaluate(ist(8))).toBe(0);
    expect(await service.evaluate(ist(21))).toBe(0);
    expect(dataSource.query).not.toHaveBeenCalled();
  });

  it('in the daytime: in-app (the one-time record), email and push, all opening practice', async () => {
    expect(await service.evaluate(ist(11))).toBe(1);

    expect(notifications.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 7,
        tenantId: 'tenant-1',
        type: ENGAGEMENT_REMINDER_TYPE,
        data: {
          kind: FIRST_PRACTICE_REMINDER_KIND,
          screen: 'Simulations',
          link: '/learn?tab=simulations',
        },
      }),
    );
    expect(ses.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'new@example.com',
        body: expect.stringContaining(
          'https://app.example.com/learn?tab=simulations',
        ),
      }),
    );
    expect(push.sendDataMessage).toHaveBeenCalledWith(
      ['tok'],
      expect.objectContaining({
        type: ENGAGEMENT_REMINDER_TYPE,
        screen: 'Simulations',
        data: { kind: FIRST_PRACTICE_REMINDER_KIND },
      }),
    );
  });

  it('asks only for opted-in tenants, the 48h–7d signup window, no finished roleplay and no earlier nudge', async () => {
    await service.evaluate(ist(11));
    const [sql, params] = dataSource.query.mock.calls[0];
    expect(sql).toContain("'remindersEnabled'");
    expect(sql).toContain("s.status = 'ENDED'");
    expect(sql).toContain("n.data->>'kind' = $4");
    expect(params).toEqual([
      48,
      7,
      ENGAGEMENT_REMINDER_TYPE,
      FIRST_PRACTICE_REMINDER_KIND,
    ]);
  });

  it('no email or push when the in-app record could not be written, so it is never sent twice', async () => {
    notifications.create.mockRejectedValueOnce(new Error('db down'));
    expect(await service.evaluate(ist(11))).toBe(0);
    expect(ses.sendEmail).not.toHaveBeenCalled();
    expect(push.sendDataMessage).not.toHaveBeenCalled();
  });

  it('a push failure still counts the reminder as sent', async () => {
    push.sendDataMessage.mockRejectedValueOnce(new Error('fcm'));
    expect(await service.evaluate(ist(11))).toBe(1);
  });

  it('no email for a learner without one', async () => {
    dataSource.query.mockResolvedValueOnce([{ ...candidate, email: null }]);
    expect(await service.evaluate(ist(11))).toBe(1);
    expect(ses.sendEmail).not.toHaveBeenCalled();
  });

  it('the email greets by name and falls back to "there"', () => {
    expect(
      buildFirstPracticeMessage({ name: ' Asha ', practiceLink: 'L' })
        .emailBody,
    ).toMatch(/^Hi Asha,/);
    expect(
      buildFirstPracticeMessage({ name: null, practiceLink: 'L' }).emailBody,
    ).toMatch(/^Hi there,/);
  });
});
