import {
  cleanDefinitions,
  DEFAULT_DEFINITIONS,
  definitionsText,
  fitRemark,
  withDefinitions,
} from '../decision-rules/definitions.rules';
import {
  readWriter,
  type WriterCheck,
} from '../interview/short-interview.rules';

describe('What the Hub means by its words (12-23)', () => {
  const d = DEFAULT_DEFINITIONS;

  it('starts with no examples, and what it starts with can be saved', () => {
    expect(d.examples).toEqual([]);
    expect(cleanDefinitions(d)).toEqual(d);
  });

  it('refuses a missing half, no points, and an example without a reason', () => {
    const bug = { is: 'Broken.', isNot: ' ' };
    expect(() =>
      cleanDefinitions({ ...d, words: { ...d.words, bug } }),
    ).toThrow(/What Bug is not can't be empty/);
    expect(() => cleanDefinitions({ ...d, good: [' '] })).toThrow(
      /at least one thing/,
    );
    expect(() =>
      cleanDefinitions({
        ...d,
        examples: [{ text: 'x', good: true, why: '' }],
      }),
    ).toThrow(/reason for an example/);
  });

  it('gives each agent only what its job needs', () => {
    const words = definitionsText(d, 'words');
    expect(words).toContain('- Note:');
    expect(words).not.toContain('Too big when');
    const one = definitionsText(d, 'opportunity');
    expect(one).not.toContain('- Note:');
    expect(one).toContain('- Opportunity:');
    expect(one).toContain(`Too small when: ${d.tooSmall}`);
    const all = definitionsText(
      { ...d, examples: [{ text: 'A', good: false, why: 'B' }] },
      'all',
    );
    expect(all).toContain('- Theme:');
    expect(all).toContain('- Not good: "A" Why: B');
  });

  it('goes in front of the instructions, or leaves them alone', () => {
    expect(withDefinitions('D', 'S')).toBe('D\n\n---\n\nS');
    expect(withDefinitions(null, 'S')).toBe('S');
  });

  it('a remark needs a known misfit and a reason', () => {
    expect(fitRemark('too_small', 'Because one click fixes it.')).toBe(
      'This looks too small, because one click fixes it.',
    );
    expect(fitRemark('good', 'x')).toBeNull();
    expect(fitRemark('too_big', ' ')).toBeNull();
    expect(fitRemark('toString', 'x')).toBeNull();
  });

  it("reads the remark beside the writer's parts, and nothing from an older answer", () => {
    const check = { id: 'P1', label: 'L', criterionKey: 'k' } as WriterCheck;
    const parts = [{ key: 'P1', answer: 'Yes.', sources: [] }];
    const read = (over: object) =>
      readWriter(JSON.stringify({ parts, ...over }), [check], []);
    expect(
      read({ fit: 'too_big', fitWhy: 'It is two problems.' })?.remark,
    ).toBe('This looks too big, because it is two problems.');
    expect(read({})?.remark).toBeNull();
    expect(read({ fit: 'too_big', fitWhy: 'x' })?.parts).toHaveLength(1);
  });
});
