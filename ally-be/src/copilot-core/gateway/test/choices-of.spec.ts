import { choicesOf } from '../copilot-gateway.service';

describe('AF1 gateway: a setting with fixed choices', () => {
  it('reads a hint of one-word choices as the whole list', () => {
    expect(choicesOf('warm | friendly | professional | formal')).toEqual([
      'warm',
      'friendly',
      'professional',
      'formal',
    ]);
  });

  it('reads any other hint as free text', () => {
    expect(choicesOf('plain text; checked for safety on save')).toBeNull();
    expect(choicesOf(undefined)).toBeNull();
    expect(
      choicesOf('array of language codes, e.g. ["en","hi"] | anything'),
    ).toBeNull();
  });
});
