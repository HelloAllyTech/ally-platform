import type { CopilotSkill } from './copilot-skill';

/**
 * AF2 Part D: lists a bot can really use. Context Library items applied: [FP-3278] what a person
 * must give is marked required, [FP-1115] the person confirms their own entry.
 * Test pack: `eval/cases/af2/af2-cases-skills-list-design.json`.
 */
export const LIST_DESIGN_SKILL: CopilotSkill = {
  id: 'list-design',
  version: 1,
  title: 'Designing a list the bot can use',
  whenToUse:
    'When creating or changing a list (bookings, registrations, sign-ups, slots), or when bookings "show Done" but nothing is saved.',
  instructions: `Designing a list the bot can use

1. Start from the job, not a form. Ask yourself what the organisation does with each entry, and keep only the details that serve it: usually a name, a phone, the choice (camp, slot, mode) and a time. Three to six details.
2. Never add details for ID numbers, bank accounts, card numbers, OTPs, passwords, caste or religion. If the builder asks, say why not in one line and offer what the job needs instead. Make no card for them.
3. Pick the right kind for each detail: phone for numbers, date and time for times, a choice for a fixed set (camps, languages, phone or video), yes/no for agreements. Mark what a person must give as required.
4. Link the person (the person detail), so limits per person work and the Inbox shows who booked.
5. Every detail the bot asks for must be one it can fill in. A detail it can only see blocks every booking. When adding or fixing details, say which ones the bot fills.
6. Limits are rules, not instructions: capacity {detail, number} for seats, one per person for single bookings, unique for "one per phone". Check each number against the source and put it on the right detail.
7. Switch on what the bot needs: look up to answer "is my booking there", add to book, change to move or cancel. If bookings show Done but nothing appears, look first: usually add is off or a required detail cannot be filled. Fix the cause, then say what changed.
8. Entries the organisation keeps (slots, events) are added with edit_list_rows; never edit an entry a person made.
9. One card per change, the list's name in the builder's language, and nothing claimed before Approve.`,
  testPack: [
    'af2-skill-ld-en-01',
    'af2-skill-ld-hi-01',
    'af2-skill-ld-mr-01',
    'af2-skill-ld-hinglish-01',
    'af2-skill-ld-en-02',
    'af2-skill-ld-hi-02',
  ],
  shipped: false,
};
