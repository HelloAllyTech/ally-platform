import {
  forcedRunMode,
  loosensRunMode,
  ownRunMode,
  runModeOf,
  runModeReply,
} from '../run-mode';

const forced = (mode: string) => ({
  runModeForced: { mode, reason: 'r', by: 1, at: 'now' },
});

describe('Run mode (Good Bots phase 5)', () => {
  it('is normal until set, and reads anything unknown as normal', () => {
    expect(runModeOf(undefined)).toBe('normal');
    expect(runModeOf({ runMode: 'turbo' })).toBe('normal');
    expect(ownRunMode({ runMode: 'scripted_only' })).toBe('scripted_only');
  });

  it('runs in the safer of its own mode and the one Ally forced', () => {
    expect(runModeOf({ runMode: 'normal', ...forced('scripted_only') })).toBe(
      'scripted_only',
    );
    expect(
      runModeOf({ runMode: 'safety_only', ...forced('scripted_only') }),
    ).toBe('safety_only');
    // Ally never "forces" normal: that is lifting it.
    expect(forcedRunMode(forced('normal'))).toBeNull();
  });

  it('knows which changes make it less safe', () => {
    expect(
      loosensRunMode({ runMode: 'safety_only' }, { runMode: 'normal' }),
    ).toBe(true);
    expect(
      loosensRunMode({ runMode: 'safety_only' }, { runMode: 'scripted_only' }),
    ).toBe(true);
    expect(loosensRunMode({}, { runMode: 'safety_only' })).toBe(false);
    expect(loosensRunMode({ runMode: 'scripted_only' }, {})).toBe(true);
  });

  it('replies in Hindi, Hinglish or English, and safety only always carries help', () => {
    expect(
      runModeReply('scripted_only', { language: 'hi', resources: '' }),
    ).toMatch(/तय सवालों/);
    expect(
      runModeReply('safety_only', {
        language: 'hi-latn',
        resources: 'Tele-MANAS 14416',
      }),
    ).toBe(
      'Abhi main messages ka jawab nahi de sakta. Agar aapko sahayata chahiye, to kripya yahan sampark karein:\nTele-MANAS 14416',
    );
    expect(
      runModeReply('safety_only', { language: 'en', resources: ' ' }),
    ).toMatch(/local emergency number/);
  });
});
