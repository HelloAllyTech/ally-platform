/** Notification `type` used for every reminder this evaluator sends. */
export const ENGAGEMENT_REMINDER_TYPE = 'ENGAGEMENT_REMINDER';

/**
 * Days of inactivity (no authenticated request touching `lastActiveAt`,
 * measured from `COALESCE(lastActiveAt, createdAt)`) before a learner is
 * considered disengaged and eligible for a reminder.
 */
export const INACTIVITY_DAYS_THRESHOLD = 7;

/**
 * Minimum days between reminders to the same learner, checked against their
 * own `in_app_notifications` history — this is what keeps a still-inactive
 * learner from getting nudged every single hourly tick.
 */
export const REMINDER_COOLDOWN_DAYS = 14;

export const REMINDER_TITLE = 'We miss you!';
export const REMINDER_BODY =
  "It's been a while since your last practice session. Pick up right where you left off — one roleplay is all it takes.";

/**
 * The first-practice reminder (OPP-0987): one nudge, ever, to a new learner who
 * signed up but hasn't finished a roleplay yet. Sent as an ENGAGEMENT_REMINDER
 * (so released apps already route its tap to Simulations), told apart by
 * `data.kind`. Only in tenants that turned engagement reminders on.
 */
export const FIRST_PRACTICE_REMINDER_KIND = 'FIRST_PRACTICE';

export const FIRST_PRACTICE_REMINDER_RULES = {
  /** Hours after signing up before the nudge. */
  afterSignupHours: 48,
  /**
   * Not for older accounts: past this the 7-day "we miss you" reminder takes
   * over, and turning the feature on must not message everyone who never
   * practised.
   */
  maxSignupAgeDays: INACTIVITY_DAYS_THRESHOLD,
  /** Daytime only, platform time, like course reminders and Guide outreach. */
  sendHourStart: 10,
  sendHourEnd: 19,
  timezone: 'Asia/Kolkata',
  /** Where the push/in-app tap lands; the app's hint for the Simulations tab. */
  screen: 'Simulations',
  /** Web path of the practice list (Learn's roleplays tab), for the email link. */
  webPath: '/learn?tab=simulations',
} as const;
