import { ForbiddenException } from '@nestjs/common';
import {
  ExactAnswerDraftService,
  keepsFacts,
  parseDraft,
} from '../service/exact-answer-draft.service';

const input = {
  question: 'What are your Saturday timings?',
  answer:
    "We're open on Saturdays from 10 am to 2 pm. Call Dr Kulkarni on 98200 12345.",
  need: ['wordings', 'hi', 'hinglish'] as ('wordings' | 'hi' | 'hinglish')[],
};

describe('P4 drafts (OX1 E6, E8)', () => {
  it('keeps good drafts', () => {
    const out = parseDraft(
      JSON.stringify({
        wordings: [
          'Are you open on Saturday?',
          'शनिवार को कितने बजे तक खुले हैं?',
          'Saturday ko timing kya hai',
          'What are your Saturday timings?',
        ],
        answers: {
          hi: 'हम शनिवार को सुबह 10 से दोपहर 2 बजे तक खुले हैं। डॉ कुलकर्णी को 98200 12345 पर कॉल करें।',
          hinglish:
            'Hum Saturday ko 10 am se 2 pm tak khule hain. Dr Kulkarni ko 98200 12345 pe call karein.',
        },
      }),
      input,
    );
    expect(out.wordings).toEqual([
      'Are you open on Saturday?',
      'शनिवार को कितने बजे तक खुले हैं?',
      'Saturday ko timing kya hai',
    ]);
    expect(Object.keys(out.answers)).toEqual(['hi', 'hi-latn']);
    expect(out.dropped).toBe(0);
  });

  it('drops a wording with another day, and a translation that changes a number or name', () => {
    const out = parseDraft(
      JSON.stringify({
        wordings: [
          'Are you open on Sunday?',
          'Saturday ko 5 baje tak khule ho?',
        ],
        answers: {
          hi: 'हम शनिवार को सुबह 10 से दोपहर 3 बजे तक खुले हैं। 98200 12345',
          hinglish:
            'Hum Saturday ko 10 se 2 tak khule hain. Dr Joshi ko 98200 12345 pe call karein.',
        },
      }),
      input,
    );
    expect(out.wordings).toEqual([]);
    expect(out.answers).toEqual({});
    expect(out.dropped).toBe(4);
  });

  it('only what was asked for, and nothing from a broken reply', () => {
    const out = parseDraft(
      JSON.stringify({ wordings: ['Open on Saturday?'], answers: { hi: 'x' } }),
      { ...input, need: ['wordings'] },
    );
    expect(out.answers).toEqual({});
    expect(parseDraft('not json', input)).toEqual({
      wordings: [],
      answers: {},
      dropped: 0,
    });
  });

  it('treats 1,200 and 1200 as the same number', () => {
    expect(
      keepsFacts(
        'A session is Rs 1,200.',
        'एक सेशन 1200 रुपये का है।',
        'devanagari',
      ),
    ).toBe(true);
  });

  it('only someone who can build may ask, and nothing is saved', async () => {
    const llm = { complete: jest.fn() };
    const service = new ExactAnswerDraftService(
      {
        assertCan: jest.fn(async () => {
          throw new ForbiddenException(
            'You can view this chatbot but not change it.',
          );
        }),
      } as never,
      llm as never,
      { getPromptByCode: jest.fn() } as never,
      { record: jest.fn() } as never,
    );
    await expect(service.draft('bot', 7, input)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(llm.complete).not.toHaveBeenCalled();
  });

  it('runs P4 and returns the checked drafts', async () => {
    const llm = {
      complete: jest.fn(async () => ({
        text: '{"wordings":["Are you open on Saturday?"]}',
        provider: 'openai',
        model: 'm',
        usage: {},
      })),
    };
    const service = new ExactAnswerDraftService(
      {
        assertCan: jest.fn(async () => ({ chatbot: { createdBy: 1 } })),
      } as never,
      llm as never,
      {
        getPromptByCode: jest.fn(
          async () => '{{question}} {{answer}} {{need}}',
        ),
      } as never,
      { record: jest.fn(async () => undefined) } as never,
    );
    const out = await service.draft('bot', 5, { ...input, need: ['wordings'] });
    expect(out.wordings).toEqual(['Are you open on Saturday?']);
  });
});
