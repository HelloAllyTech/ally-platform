import {
  buildCourseReminderMessage,
  formatDueDate,
  platformHour,
} from '../util/course-reminder-message.util';

const base = {
  name: 'Asha',
  courseTitle: 'Active listening',
  completedItems: 3,
  totalItems: 8,
  now: new Date('2027-01-10T06:00:00Z'),
  courseLink: 'https://app.example/track/t1',
  stopLink: 'https://api.example/stop?x',
};

describe('buildCourseReminderMessage (OPP-1055)', () => {
  it('no due date: a plain nudge back into the course', () => {
    const m = buildCourseReminderMessage({ ...base, dueAt: null });
    expect(m.title).toBe('Continue Active listening');
    expect(m.body).toContain("You've started “Active listening”");
    expect(m.emailBody).toContain('Hi Asha,');
    expect(m.emailBody).toContain("You've finished 3 of 8 parts so far.");
    expect(m.emailBody).toContain(
      'Continue the course: https://app.example/track/t1',
    );
    expect(m.emailBody).toContain('Turn them off: https://api.example/stop?x');
  });

  it('due date ahead: says when', () => {
    const m = buildCourseReminderMessage({
      ...base,
      dueAt: new Date('2027-01-31T18:29:00Z'),
    });
    expect(m.body).toContain('by 31 Jan 2027');
    expect(m.subject).toBe('Reminder: continue Active listening');
  });

  it('past the due date: keeps reminding, worded as overdue', () => {
    const m = buildCourseReminderMessage({
      ...base,
      dueAt: new Date('2027-01-05T00:00:00Z'),
    });
    expect(m.title).toBe('Active listening is overdue');
    expect(m.body).toContain('was due on 5 Jan 2027');
    expect(m.subject).toBe('Reminder: Active listening is overdue');
  });

  it('no name and no item count: still reads well', () => {
    const m = buildCourseReminderMessage({
      ...base,
      name: ' ',
      totalItems: 0,
      dueAt: null,
    });
    expect(m.emailBody.startsWith('Hi there,')).toBe(true);
    expect(m.emailBody).not.toContain('parts so far');
  });

  it('dates and hours are in platform time', () => {
    // 18:45 UTC on the 31st is already 1 Feb in India.
    expect(formatDueDate(new Date('2027-01-31T18:45:00Z'))).toBe('1 Feb 2027');
    expect(platformHour(new Date('2027-01-10T04:30:00Z'))).toBe(10);
  });
});
