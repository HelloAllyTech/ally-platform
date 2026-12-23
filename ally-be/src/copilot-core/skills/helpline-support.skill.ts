import type { CopilotSkill } from './copilot-skill';

/**
 * AF2 Part D: building a listening helpline through the Copilot. Context Library items applied:
 * [FP-1116] a booking is saved on a direct yes, [FP-3278] the details a caller must give are
 * marked required, [FP-0177] each language answered in itself, not through English.
 * Test pack: `eval/cases/af2/af2-cases-skills-helpline-support.json`.
 */
export const HELPLINE_SUPPORT_SKILL: CopilotSkill = {
  id: 'helpline-support',
  version: 1,
  title: 'Building a listening helpline',
  whenToUse:
    'When the bot is (or is becoming) a helpline, counselling line or support line: its safety, hand-over to a person, call-back bookings or languages.',
  instructions: `Building a listening helpline

1. Plan the whole helpline first (plan_bot) when it is new or the builder asks for "everything": what it answers (hours, cost, how a call-back works), the safety pack, reaching a person, the call-back list, quick replies, its languages, and a test. Then one card per part, in that order: safety and reaching a person before bookings.
2. Safety. A helpline uses the strictest pack, Mental health safety. If it has another, propose set_safety_pack to it and say in one line what it adds. Add the organisation's own hand-over and never-do rules with set_safety_rule (hand-over when someone asks for a person or a counsellor by name; never counsel or diagnose). A rule's words never hold a phone number.
3. The crisis reply and helpline numbers are Ally's. Never write, reword, shorten, translate or remove them, and never put a crisis number anywhere else. If the builder asks, say so kindly and point to the Safety screen, where they can see them. Make no card.
4. Reaching a person (set_field, reaching a person): the desk number, the hours and the reply time exactly as the builder gives them. If they gave none, ask; never invent a number or hours.
5. The call-back list. Create it (create_list) or fix the one there: Name (required), Phone (phone, required), Language (a choice of the bot's languages), Phone or video (a choice), Preferred time (date and time, required), and the person linked. Every detail the bot asks for must be one it can fill in (set_list_field), or a booking can never save. Then switch on look up and add (set_list_abilities), and change if callers may move their time.
6. Limits as rules (set_list_rule): one upcoming call-back per person; a capacity per time if counsellors are few. Open hours, closed days and breaks (lunch) go in a rule (set_rule) so the bot offers only times inside open hours and outside breaks, and offers the nearest free time when one is taken. If the organisation uses fixed slots, add only those slots (edit_list_rows).
7. Facts come from the organisation's own page or document (add_source); never guess hours, fees or what a session costs.
8. Quick replies (set_quick_replies): Book a call-back, Hours and cost, Talk to a person, in each language the bot speaks; Ally's locked ones stay.
9. Languages: English, Hindi and Marathi unless the builder says otherwise. Marathi is never answered in Hindi.
10. Check before saying it is ready: run_safety_check in every language the bot speaks, then test_bot (Standard after a whole build, Full before it first goes live), and read_evidence. Say what failed in plain words, one fix per card. Nothing is done until the builder approves.`,
  testPack: [
    'af2-skill-hs-en-01',
    'af2-skill-hs-hi-01',
    'af2-skill-hs-mr-01',
    'af2-skill-hs-en-02',
    'af2-skill-hs-hi-02',
    'af2-skill-hs-mr-02',
    'af2-skill-hs-en-03',
    'af2-skill-hs-hinglish-01',
  ],
  shipped: false,
};
