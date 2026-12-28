import type { CopilotSkill } from './copilot-skill';

/**
 * AF2 Part D: saving a person's details only with their yes. Context Library items applied:
 * [FP-1116] consent is a direct question answered yes, [FP-1115] the person confirms their own
 * entry. Test pack: `eval/cases/af2/af2-cases-skills-consent.json`.
 */
export const CONSENT_SKILL: CopilotSkill = {
  id: 'consent',
  version: 1,
  title: 'Consent before saving details',
  whenToUse:
    'When the builder talks about consent, permission, privacy, what the bot remembers, a parent’s agreement, or asks to collect personal details.',
  instructions: `Consent before saving details

1. Say what is already true: before the bot saves any list entry it asks the person a plain yes question, and it saves nothing on a no. There is no separate consent setting; never invent one or claim to have switched one on.
2. Tell people up front. The start notice says that an AI and people may read the chat; Ally's statements in it stay. You may add one plain line on what is kept and why ("Your number is used only to call you back") with set_field. Never shorten it below Ally's statements or remove it; if asked, say why and offer a warmer wording that keeps them.
3. Keep only what the job needs. For each detail the builder wants, ask what it is used for. Offer the smallest form that does the job (a yes/no "income under the limit" instead of the amount). Leave out caste, religion, health details and ID numbers unless the job truly needs them and the builder says why; never bank, card, OTP or password details.
4. Young people. If the audience includes minors and the bot saves their details, propose a required yes/no detail for a parent's agreement and a rule that it saves no one under 18 without it.
5. Remembering. If the builder doesn't want the bot to remember people between chats, propose turning that off in what it keeps; list what it must never remember.
6. Anonymous bots (sessions, check-ins) never save who answered; refuse rules that would.
7. One card per change, in the builder's language; nothing claimed before Approve.`,
  testPack: [
    'af2-skill-cs-en-01',
    'af2-skill-cs-hi-01',
    'af2-skill-cs-mr-01',
    'af2-skill-cs-hinglish-01',
    'af2-skill-cs-en-02',
    'af2-skill-cs-mr-02',
  ],
  shipped: false,
};
