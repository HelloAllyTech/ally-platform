export interface FirstPracticeFacts {
  name: string | null;
  practiceLink: string;
}

export interface FirstPracticeMessage {
  /** In-app and push. */
  title: string;
  body: string;
  /** Email. */
  subject: string;
  emailBody: string;
}

/**
 * The first-practice reminder's words (OPP-0987): a gentle nudge with one action, the link
 * to their practice list. No pressure or false urgency [FP-1372].
 */
export function buildFirstPracticeMessage(
  facts: FirstPracticeFacts,
): FirstPracticeMessage {
  const title = 'Ready for your first practice?';
  const body =
    'Pick a roleplay and have your first practice conversation. You can try it again as often as you like.';
  const emailBody = [
    `Hi ${facts.name?.trim() || 'there'},`,
    '',
    body,
    '',
    `Start practising: ${facts.practiceLink}`,
  ].join('\n');
  return {
    title,
    body,
    subject: 'Your first practice is waiting',
    emailBody,
  };
}
