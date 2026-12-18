import { parseKindAnswer, readKind } from '../front-door/hub-kind-reader';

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
