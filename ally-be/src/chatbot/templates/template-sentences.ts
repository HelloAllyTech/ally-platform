import type { SentenceDef } from '../sentences/sentence.types';

/**
 * TE1 phase 1 step 7: the rules each phase 1 template installs (PLAN-TE1-PHASE1 §1). Saved at
 * install through `SentencesService.save` (the same lints as the owner's screen), with
 * `origin.block = 'sentence:<key>'`. While `ASSISTANT_SENTENCES_ENABLED` is off they are saved
 * and shown as "Not on yet"; nothing a person sees changes.
 *
 * Not here, on purpose: care_team (its crisis line is fixed, never a rule); partners' "tell
 * staff" (needs a named staff member, phase 2); updates' "an update wins" (no registry sentence
 * yet: the gap is in CHUNK-TE1-NOTES).
 */
export const TEMPLATE_SENTENCES: Record<
  string,
  { key: string; def: SentenceDef }[]
> = {
  helpline: [
    {
      key: 'one_question',
      def: {
        when: { id: 'when.every_reply' },
        then: [{ id: 'then.limit_questions', settings: { n: 1 } }],
      },
    },
    {
      key: 'upset_support',
      def: {
        when: { id: 'when.person_upset' },
        then: [{ id: 'then.show_support' }],
      },
    },
    {
      key: 'outside_hours',
      def: {
        when: { id: 'when.outside_hours' },
        then: [{ id: 'then.say_hours_offer_callback' }],
      },
    },
    {
      key: 'never_diagnose',
      def: {
        when: { id: 'when.every_reply' },
        check: { id: 'check.never_diagnose' },
      },
    },
  ],
  carers: [
    {
      key: 'upset_support',
      def: {
        when: { id: 'when.person_upset' },
        then: [{ id: 'then.show_support' }],
      },
    },
  ],
  training: [
    {
      key: 'guides_only',
      def: {
        when: { id: 'when.every_reply' },
        check: { id: 'check.guides_only' },
      },
    },
  ],
  // RX1 H6: the sheet's "never an eligibility verdict" (TE1-TEMPLATE-SHEETS §11). Also checked in
  // code by ally-ai (`reply.eligibility`), which the engine asks for when this rule is on.
  services: [
    {
      key: 'no_eligibility_verdict',
      def: {
        when: { id: 'when.every_reply' },
        check: { id: 'check.no_eligibility_verdict' },
      },
    },
  ],
  // RX1 H6: the sheet's "Every reply → at most one question" (TE1-TEMPLATE-SHEETS §12) runs today.
  waitlist: [
    {
      key: 'one_question',
      def: {
        when: { id: 'when.every_reply' },
        then: [{ id: 'then.limit_questions', settings: { n: 1 } }],
      },
    },
  ],
  partners: [
    {
      key: 'figures_from_sources',
      def: {
        when: { id: 'when.every_reply' },
        check: { id: 'check.figures_from_sources' },
      },
    },
  ],
};

export const templateSentences = (templateId: string) =>
  TEMPLATE_SENTENCES[templateId] ?? [];
