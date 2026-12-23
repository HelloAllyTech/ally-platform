/**
 * Good Bots phase 5: the follow-ups preview beside the Follow-ups setting.
 *
 * COPY: needs approval (every string in this file). The rules mirror what ally-be does: a change
 * there changes what this says (`chatbot/follow-ups/follow-ups.ts`).
 */
// COPY: needs approval
export const FOLLOW_UPS_COPY = {
  label: "Preview: what a person gets",
  hint: "On WhatsApp, after a guided session. Nothing is sent from here.",
  off: "Follow-ups are off, so nobody gets a check-in after a session. Turn on “Check in after a session” to send one the next day.",
  languages: "Language of the preview",
  languageNames: { en: "English", hi: "Hindi", "hi-latn": "Hinglish", mr: "Marathi" },
  checkIn: "Check-in {n}: {delay} after the session ends",
  hours: { one: "1 hour", other: "{n} hours" },
  fallback: "No {wanted} text yet, so people writing in {wanted} get the {used} one.",
  noText: "This check-in has no text yet.",
  example: "If a session ends at",
  sendsAt: {
    0: "Sent the same day at {at}.",
    1: "Sent the next day at {at}.",
    other: "Sent {day} days later at {at}.",
  },
  moved: "Held back by quiet hours until then.",
  how: {
    text: "Inside WhatsApp's 24-hour window, so it goes as written.",
    template:
      "Outside WhatsApp's 24-hour window, so it goes as the approved template “{name}”, which Meta charges for, and only to people who agreed to messages.",
    skipped:
      "Outside WhatsApp's 24-hour window and there's no approved template, so it is not sent.",
  },
  rules: "When check-ins go out",
  rule: {
    after:
      "Only after a guided session that finishes on WhatsApp: never after one the person stopped, a crisis reply or a hand-over to a person.",
    skip: "Not sent if the person has written since, opted out, was flagged at risk, or is talking to a person.",
    quiet: "Never during quiet hours, {start} to {end}: it waits until they end.",
    quietBot:
      "Never during the good bot's WhatsApp quiet hours, {start} to {end}: it waits until they end.",
    night: "Never from 22:00 to 07:00 (night mode).",
    zone: "Times are in the good bot's time zone.",
    more: "The form edits the first check-in. Ask the copilot to add more, up to {n}.",
  },
} as const;
