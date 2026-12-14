import { asksAgain } from '../model-call-linker.service';

describe('MESH1 asked again', () => {
  it.each([
    ['What are your hours?', 'what are your hours', true],
    ['Do you have a doctor on Sunday?', 'do you have doctor on sunday', true],
    ['मुझे दवा कब लेनी है?', 'मुझे दवा कब लेनी है', true],
    ['Do you have a doctor on Sunday?', 'How much does it cost?', false],
    ['ok', 'ok thanks', false],
    ['yes', 'yes', true],
    ['', '', false],
  ])('%s → %s: %s', (a, b, expected) => {
    expect(asksAgain(a, b)).toBe(expected);
  });
});
