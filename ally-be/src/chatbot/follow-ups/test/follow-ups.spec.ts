import { WaHandledBy } from '../../../whatsapp/enum/whatsapp.enum';
import {
  addsATemplate,
  checkInIdOfKey,
  DEFAULT_CHECK_IN,
  DEFAULT_CHECK_IN_TEXT,
  endsASessionForFollowUp,
  FOLLOW_UPS_LIMITS,
  followUpKey,
  followUpQuietHours,
  followUpsOf,
  followUpsPreview,
  followUpsProblem,
  followUpStillSet,
  followUpText,
  NIGHT_HOURS,
} from '../follow-ups';

const valid = (over: Record<string, unknown> = {}) => ({
  checkIns: [{ ...DEFAULT_CHECK_IN }],
  nightMode: true,
  ...over,
});
const withCheckIn = (over: Record<string, unknown>) =>
  valid({ checkIns: [{ ...DEFAULT_CHECK_IN, ...over }] });

describe('Follow-ups: what can be stored (Good Bots phase 5)', () => {
  it('takes the next-day default, quiet hours and up to three check-ins', () => {
    expect(followUpsProblem(valid())).toBeNull();
    expect(followUpsProblem(null)).toBeNull();
    expect(
      followUpsProblem(
        valid({
          quietHours: { start: '22:30', end: '07:00' },
          nightMode: false,
          checkIns: [
            { ...DEFAULT_CHECK_IN },
            {
              id: 'three-days',
              after: 'session',
              delayHours: 72,
              text: { hi: 'तीन दिन हो गए, कैसा चल रहा है?' },
              templateName: 'check_in_later',
              templateLanguage: 'hi',
            },
          ],
        }),
      ),
    ).toBeNull();
    // Every default text is within the limit.
    for (const text of Object.values(DEFAULT_CHECK_IN_TEXT)) {
      expect(text.length).toBeLessThanOrEqual(FOLLOW_UPS_LIMITS.textChars);
    }
  });

  it.each([
    ['not a record', 'on', /checkIns/],
    ['an unknown part', valid({ every: 'day' }), /no part called every/],
    ['no check-in', valid({ checkIns: [] }), /at least one check-in/],
    [
      'four check-ins',
      valid({
        checkIns: [1, 2, 3, 4].map((h) => ({
          ...DEFAULT_CHECK_IN,
          id: `c${h}`,
          delayHours: h,
        })),
      }),
      /at most 3/,
    ],
    ['a delay of 0 hours', withCheckIn({ delayHours: 0 }), /from 1 to 72/],
    ['a delay of 73 hours', withCheckIn({ delayHours: 73 }), /from 1 to 72/],
    ['half an hour', withCheckIn({ delayHours: 1.5 }), /whole number/],
    [
      'after a booking',
      withCheckIn({ after: 'booking' }),
      /after is "session"/,
    ],
    ['no text', withCheckIn({ text: {} }), /at least one language/],
    ['an empty text', withCheckIn({ text: { en: '  ' } }), /can't be empty/],
    ['a French text', withCheckIn({ text: { fr: 'Salut' } }), /not fr/],
    [
      'a text over 1024 characters',
      withCheckIn({ text: { en: 'a'.repeat(1025) } }),
      /at most 1024/,
    ],
    ['a bad id', withCheckIn({ id: 'Next Day' }), /id of up to 32/],
    [
      'a template name Meta would refuse',
      withCheckIn({ templateName: 'Check In!' }),
      /Meta template name/,
    ],
    [
      'a template language with no template',
      withCheckIn({ templateLanguage: 'hi' }),
      /no template/,
    ],
    [
      'two check-ins with one id',
      valid({
        checkIns: [
          { ...DEFAULT_CHECK_IN },
          { ...DEFAULT_CHECK_IN, delayHours: 48 },
        ],
      }),
      /its own id/,
    ],
    [
      'two check-ins at the same time',
      valid({
        checkIns: [{ ...DEFAULT_CHECK_IN }, { ...DEFAULT_CHECK_IN, id: 'b' }],
      }),
      /same time/,
    ],
    [
      'quiet hours in words',
      valid({ quietHours: { start: '9 pm', end: '8 am' } }),
      /HH:MM/,
    ],
    [
      'quiet hours with no end',
      valid({ quietHours: { start: '21:00' } }),
      /HH:MM/,
    ],
    ['night mode as a word', valid({ nightMode: 'on' }), /true\) or off/],
  ])('refuses %s', (_what, value, message) => {
    expect(followUpsProblem(value)).toMatch(message);
  });

  it('reads an unreadable stored value as off', () => {
    expect(followUpsOf({ followUps: valid() })).toEqual(valid());
    expect(followUpsOf({ followUps: { checkIns: [{ id: 'x' }] } })).toBeNull();
    expect(followUpsOf({})).toBeNull();
    expect(followUpsOf(null)).toBeNull();
  });
});

describe('Follow-ups: when and what', () => {
  const ended = (move: string, handledBy: string = WaHandledBy.RAG) => ({
    handledBy,
    retrievalMeta: { session: { key: 'k', step: 's', move, ended: true } },
  });

  it('follows a session that finished, never one the person stopped or a crisis', () => {
    expect(endsASessionForFollowUp(ended('answered'))).toBe(true);
    expect(endsASessionForFollowUp(ended('skip'))).toBe(true);
    expect(endsASessionForFollowUp(ended('stop'))).toBe(false);
    expect(endsASessionForFollowUp(ended('answered', WaHandledBy.CRISIS))).toBe(
      false,
    );
    expect(
      endsASessionForFollowUp(ended('answered', WaHandledBy.HANDOVER)),
    ).toBe(false);
    expect(
      endsASessionForFollowUp({ ...ended('answered'), blocked: true }),
    ).toBe(false);
    expect(
      endsASessionForFollowUp({
        handledBy: WaHandledBy.RAG,
        retrievalMeta: { session: { key: 'k', step: 's', move: 'answered' } },
      }),
    ).toBe(false);
    expect(endsASessionForFollowUp({ handledBy: WaHandledBy.RAG })).toBe(false);
  });

  it('writes in the person’s language, else English, else what there is', () => {
    expect(followUpText(DEFAULT_CHECK_IN, 'hi-latn')).toBe(
      DEFAULT_CHECK_IN_TEXT['hi-latn'],
    );
    expect(followUpText({ text: { en: ' Hello ' } }, 'hi')).toBe('Hello');
    expect(followUpText({ text: { hi: 'नमस्ते' } }, 'en')).toBe('नमस्ते');
  });

  it('keys each send by the message that ended the session and the check-in', () => {
    const key = followUpKey('3f1c-msg', 'next_day');
    expect(key).toBe('bot_check_in:3f1c-msg:next_day');
    expect(checkInIdOfKey(key)).toBe('next_day');
    expect(checkInIdOfKey('callback:entry-1')).toBeNull();
    expect(followUpStillSet({ followUps: valid() }, key)).toBe(true);
    expect(
      followUpStillSet(
        { followUps: valid() },
        followUpKey('3f1c-msg', 'removed'),
      ),
    ).toBe(false);
    expect(followUpStillSet({}, key)).toBe(false);
  });

  it('waits out its own quiet hours, else the bot’s, then night mode’s', () => {
    const own = { start: '22:30', end: '06:30' };
    expect(
      followUpQuietHours({ followUps: valid({ quietHours: own }) }),
    ).toEqual([own, NIGHT_HOURS]);
    const bots = { start: '20:00', end: '09:00' };
    expect(
      followUpQuietHours({
        followUps: valid(),
        outbound: { quietHours: bots },
      }),
    ).toEqual([bots, NIGHT_HOURS]);
    // Unset everywhere: the engine's own default (9 pm to 8 am). Night mode off: no night window.
    expect(
      followUpQuietHours({ followUps: valid({ nightMode: false }) }),
    ).toEqual([undefined]);
  });

  it('shows Try it what a session’s end would queue, and nothing otherwise', () => {
    const settings = {
      followUps: withCheckIn({ templateName: 'check_in_tomorrow' }),
    };
    expect(followUpsPreview(settings, ended('answered'), 'hi')).toEqual([
      {
        id: 'next_day',
        afterHours: 24,
        text: DEFAULT_CHECK_IN_TEXT.hi,
        templateName: 'check_in_tomorrow',
      },
    ]);
    expect(followUpsPreview(settings, ended('stop'), 'en')).toEqual([]);
    expect(followUpsPreview({}, ended('answered'), 'en')).toEqual([]);
  });

  it('notes a cost only when a change adds a template', () => {
    const plain = valid();
    const templated = withCheckIn({ templateName: 'check_in_tomorrow' });
    expect(addsATemplate(null, templated)).toBe(true);
    expect(addsATemplate(plain, templated)).toBe(true);
    expect(addsATemplate(templated, templated)).toBe(false);
    expect(addsATemplate(templated, plain)).toBe(false);
    expect(addsATemplate(null, plain)).toBe(false);
  });
});
