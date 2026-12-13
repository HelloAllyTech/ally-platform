import { extractDocument } from '../../knowledge-base/extractor/index';
import { KbDocumentSourceType } from '../../knowledge-base/enum/knowledge-base.enum';
import { linePerFact } from '../../knowledge-base/service/kb-ingest.service';
import { chunkDocument } from '../../knowledge-base/util/chunker';
import { INTERNAL_TITLES } from '../../whatsapp/util/reply-composer';
import {
  OWNER_ANSWERS_TAG,
  OWNER_ANSWERS_TITLE,
  ownerAnswersText,
} from '../service/owner-answers-document';
import type { ExactAnswer } from '../../chatbot/exact-answers/exact-answer';

/**
 * RX1 B3: an owner's exact answers were matched only word for word, and never searchable, so
 * "parking hai kya clinic ke paas?" was declined although the owner had answered it. They are now
 * also a "Your answers" document the assistant searches: one passage per answer.
 */
const item = (over: Partial<ExactAnswer> = {}): ExactAnswer => ({
  id: 'ea_1',
  question: 'Is there parking near the clinic?',
  wordings: [],
  answers: {
    en: 'Yes. Two-wheelers park free in the lane behind the clinic; cars use the paid lot at Ganesh Plaza.',
  },
  on: true,
  ...over,
});

const ANSWERS = [
  item(),
  item({
    id: 'ea_2',
    question: 'Do you see children under 12?',
    wordings: ['bachon ko dekhte ho?', 'Do you treat kids?'],
    answers: {
      en: 'Yes, Dr Mehta sees children from age 6.\nBring their school report.',
      hi: 'हाँ, डॉ. मेहता 6 साल से बच्चों को देखती हैं।',
    },
  }),
  item({
    id: 'ea_3',
    question: 'Is there an elevator?',
    answers: { en: 'No, the clinic is on the first floor by the stairs' },
    on: false,
  }),
];

describe('RX1 B3: the owner’s exact answers as a searchable document', () => {
  it('writes each answer that is on as one line: its question, other wordings, then its English answer', () => {
    expect(ownerAnswersText(ANSWERS).split('\n')).toEqual([
      'Q: Is there parking near the clinic? A: Yes. Two-wheelers park free in the lane behind the clinic; cars use the paid lot at Ganesh Plaza.',
      'Q: Do you see children under 12? (Also asked: bachon ko dekhte ho? / Do you treat kids?) A: Yes, Dr Mehta sees children from age 6. Bring their school report.',
    ]);
  });

  it('ends every answer in a full stop, so no line is read as a heading', () => {
    const text = ownerAnswersText([
      item({ question: 'Lift', answers: { en: 'No lift' } }),
    ]);
    expect(text).toBe('Q: Lift A: No lift.');
  });

  it('is empty when no answer is on', () => {
    expect(ownerAnswersText([])).toBe('');
    expect(ownerAnswersText([ANSWERS[2]])).toBe('');
  });

  it('becomes one passage per answer, the question with its answer', async () => {
    const extracted = await extractDocument({
      sourceType: KbDocumentSourceType.PASTE,
      text: ownerAnswersText(ANSWERS),
    } as never);
    const chunks = chunkDocument(extracted, undefined, {
      headingsWithPassage: true,
      linePerFact: linePerFact({ tags: ['onboarding', OWNER_ANSWERS_TAG] }),
    });
    expect(chunks.map((c) => c.text)).toEqual([
      expect.stringMatching(/^Q: Is there parking near the clinic\? A: Yes\./),
      expect.stringMatching(/^Q: Do you see children under 12\?.* A: Yes, Dr/),
    ]);
  });

  it('is one of the setup’s own documents, never named as a source', () => {
    expect(INTERNAL_TITLES.test(OWNER_ANSWERS_TITLE)).toBe(true);
    // Only that title: an owner's own upload called "Your answers to FAQs" is still a source.
    expect(INTERNAL_TITLES.test('Your answers to FAQs')).toBe(false);
    expect(INTERNAL_TITLES.test('Owner notes')).toBe(true);
  });
});
