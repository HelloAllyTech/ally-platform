import { COURSE_REMINDER_RULES } from '../constant/course-reminder.constant';

export interface CourseReminderFacts {
  name: string | null;
  courseTitle: string;
  dueAt: Date | null;
  completedItems: number;
  totalItems: number;
  now: Date;
  courseLink: string;
  /** Turns off reminders for this course only; email only. */
  stopLink: string;
}

export interface CourseReminderMessage {
  /** In-app and push. */
  title: string;
  body: string;
  /** Email. */
  subject: string;
  emailBody: string;
}

/** The hour of day in platform time, for the daytime-only send window. */
export function platformHour(now: Date): number {
  return Number(
    new Intl.DateTimeFormat('en-GB', {
      hour: 'numeric',
      hourCycle: 'h23',
      timeZone: COURSE_REMINDER_RULES.timezone,
    }).format(now),
  );
}

/** "31 Jan 2027", in platform time, so a due date never shows as the day before. */
export function formatDueDate(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: COURSE_REMINDER_RULES.timezone,
  }).format(date);
}

/**
 * The reminder's words (OPP-1055). Three cases: no due date, due date ahead, and overdue, which
 * keeps reminding but says so plainly. Every message ends with the one action that helps, a
 * link straight back into the course [FP-1300].
 */
export function buildCourseReminderMessage(
  facts: CourseReminderFacts,
): CourseReminderMessage {
  const course = `“${facts.courseTitle}”`;
  const overdue = !!facts.dueAt && facts.dueAt.getTime() < facts.now.getTime();
  const due = facts.dueAt ? formatDueDate(facts.dueAt) : null;

  const title = overdue
    ? `${facts.courseTitle} is overdue`
    : `Continue ${facts.courseTitle}`;

  let body: string;
  if (overdue) {
    body = `${course} was due on ${due}. You can still finish it: pick up where you left off.`;
  } else if (due) {
    body = `Your organisation would like you to finish ${course} by ${due}. Pick up where you left off.`;
  } else {
    body = `You've started ${course}. Pick up where you left off when you have a few minutes.`;
  }

  const progress =
    facts.totalItems > 0
      ? `You've finished ${Math.min(facts.completedItems, facts.totalItems)} of ${facts.totalItems} parts so far.`
      : null;

  const emailBody = [
    `Hi ${facts.name?.trim() || 'there'},`,
    '',
    body,
    ...(progress ? ['', progress] : []),
    '',
    `Continue the course: ${facts.courseLink}`,
    '',
    `Don't want reminders about this course? Turn them off: ${facts.stopLink}`,
  ].join('\n');

  return {
    title,
    body,
    subject: overdue
      ? `Reminder: ${facts.courseTitle} is overdue`
      : `Reminder: continue ${facts.courseTitle}`,
    emailBody,
  };
}
