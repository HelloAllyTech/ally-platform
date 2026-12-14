import { parseJsonObjectLoosely } from '../loose-json.util';

describe('parseJsonObjectLoosely', () => {
  it('reads plain JSON as it is', () => {
    expect(parseJsonObjectLoosely(' {"f1": "a"} ')).toEqual({ f1: 'a' });
  });

  it('takes the first object when text or a second object follows it', () => {
    expect(
      parseJsonObjectLoosely('{"f1": "வணக்கம் {not a brace}"}\n{"f2": "x"}'),
    ).toEqual({ f1: 'வணக்கம் {not a brace}' });
    expect(
      parseJsonObjectLoosely('{"f1": "say \\"hi\\" }"}\nDone — 1 field.'),
    ).toEqual({ f1: 'say "hi" }' });
  });

  it('reads an object inside a markdown fence or after a sentence', () => {
    expect(
      parseJsonObjectLoosely('Here you go:\n```json\n{"f1": "a"}\n```'),
    ).toEqual({ f1: 'a' });
  });

  it('throws when there is no complete object', () => {
    expect(() => parseJsonObjectLoosely('{"f1": "a"')).toThrow();
    expect(() => parseJsonObjectLoosely('no json here')).toThrow();
  });
});
