/** In-app notification type; its rows are also the record of what was sent. */
export const COURSE_REMINDER_TYPE = 'COURSE_REMINDER';

export const COURSE_REMINDER_RULES = {
  /** At most one course reminder per learner in this many days, whatever the course. */
  gapDays: 2,
  /** Someone who worked on the course this recently isn't reminded. */
  idleDays: 2,
  /** Don't pile on: Ally Guide's own nudges and the generic "we miss you" reminder. */
  otherReminderGapDays: 2,
  /** Sent only in the daytime, platform time (Guide outreach uses the same window). */
  sendHourStart: 10,
  sendHourEnd: 19,
  timezone: 'Asia/Kolkata',
} as const;

/** Notification types a course reminder steps aside for. */
export const OTHER_REMINDER_TYPES = [
  'ALLY_GUIDE_OUTREACH',
  'ENGAGEMENT_REMINDER',
];
