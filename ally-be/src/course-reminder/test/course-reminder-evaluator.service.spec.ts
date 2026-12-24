import { CourseReminderEvaluatorService } from '../service/course-reminder-evaluator.service';
import { COURSE_REMINDER_TYPE } from '../constant/course-reminder.constant';

describe('CourseReminderEvaluatorService (OPP-1055)', () => {
  const row = {
    userId: 7,
    tenantId: 'tenant-1',
    trackId: 'track-1',
    courseTitle: 'Active listening',
    totalItems: 8,
    completedItems: 2,
    dueAt: null,
    email: 'learner@example.com',
    name: 'Asha',
  };
  const DAYTIME = new Date('2027-01-10T06:00:00Z'); // 11:30 in India
  const NIGHT = new Date('2027-01-10T18:00:00Z'); // 23:30 in India

  let dataSource: { query: jest.Mock };
  let ses: { sendEmail: jest.Mock };
  let notifications: { create: jest.Mock };
  let deviceTokens: { getTokensForUser: jest.Mock };
  let push: { sendDataMessage: jest.Mock };
  let service: CourseReminderEvaluatorService;

  beforeEach(() => {
    dataSource = { query: jest.fn().mockResolvedValue([row]) };
    ses = { sendEmail: jest.fn().mockResolvedValue(true) };
    notifications = { create: jest.fn().mockResolvedValue({}) };
    deviceTokens = { getTokensForUser: jest.fn().mockResolvedValue(['tok']) };
    push = { sendDataMessage: jest.fn().mockResolvedValue(undefined) };
    service = new CourseReminderEvaluatorService(
      dataSource as never,
      {
        app: { baseUrl: 'https://app.example' },
        email: { sourceEmail: 'from@example.com' },
      } as never,
      ses as never,
      notifications as never,
      deviceTokens as never,
      push as never,
      { stopLink: () => 'https://api.example/stop' } as never,
    );
  });

  it('sends nothing at night', async () => {
    expect(await service.evaluate(NIGHT)).toBe(0);
    expect(dataSource.query).not.toHaveBeenCalled();
  });

  it('records the in-app reminder, then emails and pushes', async () => {
    expect(await service.evaluate(DAYTIME)).toBe(1);
    expect(notifications.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 7,
        tenantId: 'tenant-1',
        type: COURSE_REMINDER_TYPE,
        title: 'Continue Active listening',
        data: { trackId: 'track-1', link: '/track/track-1' },
      }),
    );
    expect(ses.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'learner@example.com',
        subject: 'Reminder: continue Active listening',
        alertOnFailure: false,
        body: expect.stringContaining('https://app.example/track/track-1'),
      }),
    );
    expect(push.sendDataMessage).toHaveBeenCalledWith(
      ['tok'],
      expect.objectContaining({
        type: COURSE_REMINDER_TYPE,
        data: { trackId: 'track-1' },
      }),
    );
  });

  it('a learner without an email still gets the in-app reminder', async () => {
    dataSource.query.mockResolvedValue([{ ...row, email: null }]);
    expect(await service.evaluate(DAYTIME)).toBe(1);
    expect(ses.sendEmail).not.toHaveBeenCalled();
  });

  it('if the reminder cannot be recorded, nothing else is sent', async () => {
    notifications.create.mockRejectedValue(new Error('db down'));
    expect(await service.evaluate(DAYTIME)).toBe(0);
    expect(ses.sendEmail).not.toHaveBeenCalled();
    expect(push.sendDataMessage).not.toHaveBeenCalled();
  });

  it('a failed email or push does not stop the run', async () => {
    dataSource.query.mockResolvedValue([row, { ...row, userId: 8 }]);
    ses.sendEmail.mockRejectedValue(new Error('ses'));
    push.sendDataMessage.mockRejectedValue(new Error('fcm'));
    expect(await service.evaluate(DAYTIME)).toBe(2);
  });
});
