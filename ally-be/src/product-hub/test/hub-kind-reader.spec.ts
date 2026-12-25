import { DEFAULT_DEFINITIONS } from '../decision-rules/definitions.rules';
import {
  DecisionHubKindReader,
  kindQuestion,
  parseKindAnswer,
  readKind,
} from '../front-door/hub-kind-reader';

describe("Home's one box: reading the decision model (12-18)", () => {
  const r = (p: Record<string, number>) => ({
    probabilities: p,
    model: 'typesafe/jev-1.14.0',
    error: null,
  });

  it('acts on a clear top kind only', () => {
    expect(readKind(r({ note: 0.9, question: 0.1 }), false)).toEqual({
      act: 'note',
      p: 0.9,
    });
    expect(readKind(r({ note: 0.55, question: 0.45 }), false)).toMatchObject({
      act: null,
      reason: 'unsure',
    });
  });

  it('files a bug only with the setting on', () => {
    expect(readKind(r({ broken: 0.9 }), false)).toMatchObject({
      act: null,
      reason: 'bugs_off',
    });
    expect(readKind(r({ broken: 0.9 }), true)).toMatchObject({ act: 'broken' });
  });

  it('no answer is never a guess', () => {
    expect(
      readKind({ probabilities: {}, model: null, error: 'x' }, true),
    ).toMatchObject({ act: null, reason: 'no_answer' });
  });

  it("parses OpenRouter's choice answer and ignores unknown labels", () => {
    expect(
      parseKindAnswer({
        model: 'typesafe/jev-1.14.0',
        answers: {
          kind: {
            type: 'choice',
            choice: 'note',
            probabilities: { note: 0.8, question: 0.2, poem: 0.5 },
          },
        },
      }),
    ).toEqual(r({ note: 0.8, question: 0.2 }));
    expect(parseKindAnswer({ answers: {} }).error).toBeTruthy();
    expect(parseKindAnswer(null).model).toBeNull();
  });
});

describe("Home's one box asks in Settings' words (12-25)", () => {
  const words = {
    ...DEFAULT_DEFINITIONS.words,
    bug: { is: 'A thing that broke.', isNot: 'A wish.' },
  };

  it('builds bug, idea and note from the definitions', () => {
    const { criteria } = kindQuestion(words);
    expect(criteria.broken).toContain('A thing that broke. It is not: A wish.');
    expect(criteria.note).toContain(words.note.is);
    expect(criteria.note).toContain(words.idea.is);
  });

  it('uses an edit from the next message, and the starting words if they cannot be read', async () => {
    const sent: string[] = [];
    const real = global.fetch;
    global.fetch = (async (_url: string, init: { body: string }) => {
      sent.push(JSON.parse(init.body).questions.kind.criteria.broken);
      return { ok: false, status: 500 };
    }) as never;
    const current = jest
      .fn()
      .mockResolvedValueOnce({ version: 5, text: '', words })
      .mockRejectedValueOnce(new Error('db'));
    const reader = new DecisionHubKindReader(
      { apiKey: async () => 'test', baseUrl: () => 'http://x' } as never,
      undefined,
      undefined,
      { current } as never,
    );
    try {
      await reader.read('It broke');
      await reader.read('It broke');
    } finally {
      global.fetch = real;
    }
    expect(sent[0]).toContain('A thing that broke.');
    expect(sent[1]).toContain(DEFAULT_DEFINITIONS.words.bug.is);
  });
});
