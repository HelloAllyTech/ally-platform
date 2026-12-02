import { buildModeOf, mergeOnboarding } from '../onboarding-state';
import { OnboardingMetricsService } from '../onboarding-metrics.service';

/** UX3 Part 2: the onboarding's place survives a reload; its timings are set once. */
describe('mergeOnboarding', () => {
  const t0 = new Date('2026-12-01T10:00:00Z');
  const t1 = new Date('2026-12-01T10:03:00Z');

  it('starts on the first change and records each screen the first time it is reached', () => {
    const a = mergeOnboarding(null, { group: 'services', screen: 2 }, t0);
    expect(a).toMatchObject({
      screen: 2,
      group: 'services',
      startedAt: t0.toISOString(),
      reached: { '1': t0.toISOString(), '2': t0.toISOString() },
    });
    // Back to 1 and forward again: 2's first time stays.
    const b = mergeOnboarding(
      mergeOnboarding(a, { screen: 1 }, t1),
      { screen: 2 },
      t1,
    );
    expect(b.screen).toBe(2);
    expect(b.reached?.['2']).toBe(t0.toISOString());
  });

  it('keeps the answers and sets first answer and on only once', () => {
    let s = mergeOnboarding(null, { answers: { hours: '7 pm' } }, t0);
    s = mergeOnboarding(s, { event: 'first_answer' }, t0);
    s = mergeOnboarding(s, { event: 'first_answer', ease: 5 }, t1);
    s = mergeOnboarding(s, { event: 'live' }, t1);
    expect(s).toMatchObject({
      answers: { hours: '7 pm' },
      firstAnswerAt: t0.toISOString(),
      liveAt: t1.toISOString(),
      ease: 5,
    });
  });
});

describe('OnboardingMetricsService', () => {
  it('counts where people stop, the median minutes and the ease average', async () => {
    const at = (m: number) =>
      new Date(Date.UTC(2026, 11, 1, 10, m)).toISOString();
    const rows = [
      {
        onboarding: {
          startedAt: at(0),
          reached: { '1': at(0), '2': at(1), '5': at(4), '7': at(8) },
          firstAnswerAt: at(4),
          liveAt: at(8),
          ease: 5,
        },
      },
      {
        onboarding: {
          startedAt: at(0),
          reached: { '1': at(0), '2': at(1) },
          ease: null,
        },
      },
      {
        onboarding: {
          startedAt: at(0),
          reached: { '1': at(0), '2': at(2), '5': at(6) },
          firstAnswerAt: at(6),
          ease: 3,
        },
      },
    ];
    const service = new OnboardingMetricsService({
      query: jest.fn(async () => rows),
    } as never);
    const m = await service.summary(30);
    expect(m).toMatchObject({
      days: 30,
      started: 3,
      reached: [3, 3, 0, 0, 2, 0, 1],
      firstAnswer: 2,
      live: 1,
      minutesToFirstAnswer: 5,
      minutesToLive: 8,
      easeAverage: 4,
      easeAnswers: 2,
    });
  });
});

describe('buildModeOf', () => {
  it('opens the form for an assistant the onboarding set up; a remembered mode wins', () => {
    expect(buildModeOf({ onboarding: { screen: 7, installed: true } })).toBe(
      'form',
    );
    expect(buildModeOf({ onboarding: { screen: 2 } })).toBeNull();
    expect(buildModeOf({})).toBeNull();
    expect(
      buildModeOf({
        buildMode: 'copilot',
        onboarding: { screen: 7, installed: true },
      }),
    ).toBe('copilot');
  });
});
