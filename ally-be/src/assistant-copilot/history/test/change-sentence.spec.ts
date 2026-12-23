import { CONFIG_FIELDS } from '../../config/config-fields';
import {
  ChangeActor,
  ChangeArea,
  ChangeOrigin,
  ChangeState,
} from '../../enum/assistant-copilot.enum';
import { LEVER_CATALOGUE } from '../../levers/lever-catalogue';
import {
  byLine,
  composeSummary,
  DESCRIBED_FIELDS,
  describeSummary,
  headlineOf,
  isSecretField,
  redactSecrets,
  stateClause,
  withoutState,
} from '../change-sentence';

const SETTING = ChangeArea.SETTING;
const say = (field: string, before: unknown, after: unknown) =>
  headlineOf({ area: SETTING, field, before, after }).text;

describe('History in plain words: each kind of value', () => {
  it('a choice, by its option labels', () => {
    expect(say('tone', 'friendly', 'warm')).toBe(
      'How it sounds: Friendly → Warm',
    );
    expect(say('accessMode', 'anyone', 'listed')).toBe(
      'Who can chat on WhatsApp: Anyone → Only people on its list',
    );
    expect(say('noAnswerMode', null, 'offer_person')).toBe(
      'When it doesn’t know: Reply with its own words → Offer a person',
    );
    expect(say('safetyPack', 'standard', 'mental_health')).toBe(
      'Safety pack: Facts only → Mental health',
    );
  });

  it('a merged lever’s stored part, as the lever reads it (model tier, reading preset)', () => {
    expect(say('model', null, { provider: 'openai', model: 'gpt-5.4' })).toBe(
      'AI model: Standard → Higher quality',
    );
    expect(
      say('retrieval', null, {
        topK: 12,
        maxPassages: 12,
        maxContextTokens: 4500,
      }),
    ).toBe('How much it reads: Balanced → Thorough');
    expect(
      say('model', null, { provider: 'x', model: 'y', temperature: 0.2 }),
    ).toBe('AI model: Standard → Custom, set by Ally');
  });

  it('a switch as Turned on / Turned off, with what it means', () => {
    expect(
      say(
        'memory',
        { on: true, neverStore: [] },
        { on: false, neverStore: [] },
      ),
    ).toBe('Turned off memory. People’s earlier chats are no longer used');
    expect(
      say(
        'memory',
        { on: false, neverStore: [] },
        { on: true, neverStore: [] },
      ),
    ).toBe('Turned on memory. It remembers people between chats');
    // A boolean lever with no field yet, from the catalogue's kind.
    expect(say('voice_replies', false, true)).toBe('Turned on voice replies');
  });

  it('a number with its unit', () => {
    expect(say('retentionDays', 30, 90)).toBe(
      'How long chats are kept: 30 → 90 days',
    );
    expect(say('waitBeforeNoOneAvailableMinutes', null, 1)).toBe(
      'Minutes before "no one is available": set to 1 minute',
    );
  });

  it('short text in full, long text as "edited" with short excerpts where it changed', () => {
    expect(say('name', 'Ally', 'Asha')).toBe('Name: “Ally” → “Asha”');
    expect(say('timeZone', '', 'Asia/Kolkata')).toBe(
      'Time zone: set to “Asia/Kolkata”',
    );
    expect(say('introduction', 'Hi there', 'Hello, how can I help?')).toBe(
      'Greeting edited: “Hi there” → “Hello, how can I help?”',
    );
    const long =
      'You are the front desk of a small clinic. Answer questions about opening hours, fees and parking. ';
    const out = say(
      'instructions',
      `${long}Be brief.`,
      `${long}Be warm and brief.`,
    );
    expect(out).toMatch(/^Instructions edited: “…/);
    expect(out).toContain('Be warm and brief.');
    expect(out.length).toBeLessThan(160);
  });

  it('a list as counts added and removed, naming a single item', () => {
    expect(say('avoidTopics', ['prices'], ['prices', 'politics'])).toBe(
      'Added a topic to avoid: “politics”',
    );
    expect(say('avoidTopics', ['a', 'b'], ['c', 'd', 'b'])).toBe(
      'Topics to avoid: 2 added, 1 removed',
    );
    const answer = (id: string, question: string) => ({
      id,
      question,
      wordings: [],
      answers: { en: 'Yes.' },
      on: true,
    });
    expect(
      say(
        'exactAnswers',
        [],
        [answer('1', 'A?'), answer('2', 'B?'), answer('3', 'C?')],
      ),
    ).toBe('Added 3 exact answers');
    expect(say('exactAnswers', [answer('1', 'Open on Sunday?')], [])).toBe(
      'Removed an exact answer: “Open on Sunday?”',
    );
    expect(
      say(
        'exactAnswers',
        [answer('1', 'Q?')],
        [{ ...answer('1', 'Q?'), on: false }],
      ),
    ).toBe('Changed an exact answer: “Q?”');
    expect(say('languages', ['en'], ['en', 'hi'])).toBe(
      'Added a language: Hindi',
    );
    expect(say('languages', ['en', 'hi'], ['hi', 'en'])).toBe(
      'Main language: English → Hindi',
    );
  });

  it('a value of several parts, part by part', () => {
    expect(
      say(
        'handover',
        {
          replyWithin: 'a few hours',
          emailAfterMinutes: 30,
          autoHandBackHours: 4,
        },
        { replyWithin: 'an hour', emailAfterMinutes: 60, autoHandBackHours: 9 },
      ),
    ).toBe(
      'Reaching a person: the team usually replies within “a few hours” → “an hour”; emails the team after 30 → 60 minutes',
    );
    expect(
      say(
        'widget',
        { position: 'right', showOnPhones: true },
        { position: 'left', showOnPhones: false },
      ),
    ).toBe(
      'Website chat bubble: position Right → Left; shows on phones turned off',
    );
  });

  it('a risk ladder rung with its level named apart from its step (RX1 E5)', () => {
    expect(
      say('riskLadder', null, [{ level: 'possible', step: 'ask_first' }]),
    ).toBe(
      'Risk ladder: A possible sign of risk: Default for its safety pack → Ask first',
    );
  });

  it('a collection, or a value it can’t read, as "changed", never JSON', () => {
    expect(say('people', null, [{ id: 1 }])).toBe('People changed');
    expect(say('pageLook', { a: 1 }, { a: 2 })).toBe('Chat page look changed');
    expect(say('someNewField', { a: 1 }, { a: 2 })).toBe(
      'Some new field changed',
    );
  });

  it('activities and knowledge in words', () => {
    const act = (field: string, before: unknown, after: unknown) =>
      headlineOf({ area: ChangeArea.ACTIVITY, field, before, after }).text;
    expect(act('status', 'draft', 'live')).toBe('Went live');
    expect(act('status', 'live', 'paused')).toBe(
      'Paused. People can’t chat with it until it’s resumed',
    );
    expect(act('status', 'paused', 'live')).toBe(
      'Resumed. People can chat with it again',
    );
    expect(act('audience', 'asha@example.org', null)).toBe(
      'Took “asha@example.org” off the list of who can chat',
    );
    expect(
      headlineOf({ area: ChangeArea.ACCESS, field: 'costLocked', after: true })
        .text,
    ).toBe('Locked the cost settings. Only Authors can change them');
    expect(
      headlineOf({
        area: ChangeArea.KNOWLEDGE,
        field: 'knowledge.chunk_added',
        after: { text: 'Parking is free after 6pm.' },
      }).text,
    ).toBe('Added a passage: “Parking is free after 6pm.”');
    expect(
      headlineOf({
        area: ChangeArea.KNOWLEDGE,
        field: 'fact',
        before: 'Open till 5',
        after: 'Open till 6',
      }).text,
    ).toBe('Corrected a detail: “Open till 5” → “Open till 6”');
  });
});

describe('History in plain words: secrets', () => {
  it('never says a secret field’s value, and hides it in before and after', () => {
    expect(isSecretField('apiKey')).toBe(true);
    expect(isSecretField('webhookSecret')).toBe(true);
    expect(isSecretField('retrieval')).toBe(false);
    const out = say('apiKey', 'sk-old-123', 'sk-new-456');
    expect(out).toBe('Api key changed. The value is hidden');
    expect(out).not.toMatch(/sk-/);
    expect(redactSecrets('apiKey', 'sk-new-456')).toBe('Hidden');
  });

  it('hides a secret part of any value, and only the secret part', () => {
    const before = { phone: '1', accessToken: 'tok-1', maxContextTokens: 2000 };
    const after = { phone: '2', accessToken: 'tok-2', maxContextTokens: 2000 };
    expect(redactSecrets('handover', after)).toEqual({
      phone: '2',
      accessToken: 'Hidden',
      maxContextTokens: 2000,
    });
    const out = say('handover', before, after);
    expect(out).not.toMatch(/tok-/);
    expect(out).toContain('access token changed. The value is hidden');
  });
});

describe('History in plain words: the sentence', () => {
  const tone = {
    area: SETTING,
    field: 'tone',
    label: 'How it sounds',
    before: 'friendly',
    after: 'warm',
  };

  it('ends with whether it is live, waiting, or never went live', () => {
    expect(composeSummary({ ...tone, state: ChangeState.LIVE })).toBe(
      'How it sounds: Friendly → Warm. Live now.',
    );
    // FX21 TA-4: never "Waiting to go live" on a bot that is live already.
    expect(composeSummary({ ...tone, state: ChangeState.WAITING })).toBe(
      'How it sounds: Friendly → Warm. Not published yet.',
    );
    expect(composeSummary({ ...tone, state: ChangeState.DISCARDED })).toBe(
      'How it sounds: Friendly → Warm. Never went live.',
    );
    // Nothing is live on a draft; an older change that was replaced went live, and isn't now.
    expect(
      composeSummary({ ...tone, state: ChangeState.LIVE, botLive: false }),
    ).toBe('How it sounds: Friendly → Warm.');
    expect(
      composeSummary({ ...tone, state: ChangeState.LIVE, superseded: true }),
    ).toBe('How it sounds: Friendly → Warm. Went live.');
    expect(
      stateClause({ area: ChangeArea.ACTIVITY, state: ChangeState.LIVE }),
    ).toBe('');
  });

  it('keeps Undo, Discard and Restore readable, said from the change they reverse', () => {
    // An Undo stores the reverse: its before is the change's after.
    expect(
      composeSummary({
        ...tone,
        before: 'warm',
        after: 'friendly',
        prefix: 'undo',
        state: ChangeState.LIVE,
      }),
    ).toBe('Undid: How it sounds: Friendly → Warm. Live now.');
    expect(
      composeSummary({
        ...tone,
        before: 'warm',
        after: 'friendly',
        prefix: 'discard',
        state: ChangeState.DISCARDED,
      }),
    ).toBe('Discarded: How it sounds: Friendly → Warm. Never went live.');
    expect(
      composeSummary({
        ...tone,
        prefix: 'restore',
        restoredFrom: '2026-12-01T10:00:00Z',
        state: ChangeState.LIVE,
      }),
    ).toBe(
      'Restored from 1 Dec 2026: How it sounds: Friendly → Warm. Live now.',
    );
  });

  it('keeps a writer’s own headline, and adds the state', () => {
    expect(
      composeSummary({
        area: ChangeArea.KNOWLEDGE,
        field: 'knowledge.chunk_moved',
        summary: 'Moved a passage to “Fees”',
        state: ChangeState.LIVE,
      }),
    ).toBe('Moved a passage to “Fees”. Live now.');
    expect(
      composeSummary({
        area: ChangeArea.ACCESS,
        field: 'supportAccess',
        summary: 'Ended support access to the copilot',
        state: ChangeState.LIVE,
      }),
    ).toBe('Ended support access to the copilot.');
  });

  it('says an old row again from its stored before and after; nothing is migrated', () => {
    const old = (summary: string, over: Record<string, unknown> = {}) =>
      composeSummary({ ...tone, summary, state: ChangeState.LIVE, ...over });
    expect(old('How it sounds updated')).toBe(
      'How it sounds: Friendly → Warm. Live now.',
    );
    expect(
      old('How it sounds changed, waiting to go live', {
        state: ChangeState.APPLIED,
      }),
    ).toBe('How it sounds: Friendly → Warm. Live now.');
    expect(
      old('Undid: How it sounds updated', {
        before: 'warm',
        after: 'friendly',
      }),
    ).toBe('Undid: How it sounds: Friendly → Warm. Live now.');
    expect(
      old('Discarded: How it sounds changed, waiting to go live', {
        before: 'warm',
        after: 'friendly',
        state: ChangeState.DISCARDED,
      }),
    ).toBe('Discarded: How it sounds: Friendly → Warm. Never went live.');
    expect(old('Restored How it sounds to its value from 2026-11-02')).toBe(
      'Restored from 2 Nov 2026: How it sounds: Friendly → Warm. Live now.',
    );
    expect(
      composeSummary({
        area: ChangeArea.ACTIVITY,
        field: 'status',
        label: 'status',
        before: 'live',
        after: 'paused',
        summary: 'status changed',
        state: ChangeState.LIVE,
      }),
    ).toBe('Paused. People can’t chat with it until it’s resumed.');
    expect(
      composeSummary({
        area: ChangeArea.KNOWLEDGE,
        field: 'knowledge.chunk_added',
        label: 'Passage',
        after: { text: 'Parking is free.' },
        summary: 'Added a passage, waiting to go live',
        state: ChangeState.APPLIED,
      }),
    ).toBe('Added a passage: “Parking is free.” Live now.');
    // A custom line it can't read again stays as it was.
    expect(old('Guided session reviewed and signed off')).toBe(
      'Guided session reviewed and signed off. Live now.',
    );
  });

  it('is the same sentence however many times it is said', () => {
    const inputs = [
      { ...tone, state: ChangeState.WAITING },
      { ...tone, prefix: 'undo' as const, state: ChangeState.LIVE },
      {
        ...tone,
        prefix: 'restore' as const,
        restoredFrom: '2026-12-01',
        state: ChangeState.LIVE,
      },
      {
        area: ChangeArea.KNOWLEDGE,
        field: 'knowledge.chunk_edited',
        before: { text: 'Open 9 to 5.' },
        after: { text: 'Open 9 to 6.' },
        summary: 'Edited a passage',
        state: ChangeState.LIVE,
      },
    ];
    for (const input of inputs) {
      const once = composeSummary(input);
      expect(composeSummary({ ...input, prefix: null, summary: once })).toBe(
        once,
      );
    }
  });

  it('says when the title already shows the whole before and after', () => {
    expect(describeSummary({ ...tone, state: ChangeState.LIVE }).complete).toBe(
      true,
    );
    expect(
      describeSummary({
        area: SETTING,
        field: 'ownerNotes',
        before: 'a '.repeat(60),
        after: 'b '.repeat(60),
        state: ChangeState.LIVE,
      }).complete,
    ).toBe(false);
  });

  it('drops the state for a change card, which shows it beside the words', () => {
    expect(
      withoutState('How it sounds: Friendly → Warm. Waiting to go live.'),
    ).toBe('How it sounds: Friendly → Warm');
    // FX21 TA-4: the new clause comes off the same way.
    expect(
      withoutState('How it sounds: Friendly → Warm. Not published yet.'),
    ).toBe('How it sounds: Friendly → Warm');
    expect(withoutState('Added a passage, waiting to go live')).toBe(
      'Added a passage',
    );
  });
});

describe('History in plain words: who did it', () => {
  const names = new Map([[7, 'Asha']]);
  it('names you, a co-owner, the copilot after an Approve, Ally and a template upgrade', () => {
    const by = (over: Partial<Parameters<typeof byLine>[0]>, viewer = 5) =>
      byLine(
        {
          actor: ChangeActor.PERSON,
          origin: ChangeOrigin.FORM,
          userId: 7,
          ...over,
        },
        names,
        viewer,
      );
    expect(by({ userId: 5 })).toBe('You');
    expect(by({})).toBe('Asha');
    expect(by({ origin: ChangeOrigin.COPILOT, userId: 5 })).toBe(
      'The copilot, after you approved it',
    );
    expect(
      by({ actor: ChangeActor.COPILOT, origin: ChangeOrigin.COPILOT }),
    ).toBe('The copilot, after Asha approved it');
    expect(
      by({
        actor: ChangeActor.SYSTEM,
        origin: ChangeOrigin.UPLOAD,
        userId: null,
      }),
    ).toBe('Ally');
    expect(by({ userId: 5, detail: { via: 'template_upgrade' } })).toBe(
      'A template upgrade, started by you',
    );
    expect(by({ userId: 99 })).toBe('Someone');
  });
});

describe('History in plain words: every lever is said in words (guard)', () => {
  const samples: [unknown, unknown][] = [
    ['old words', 'new words'],
    [null, 'something'],
    [1, 2],
    [true, false],
    [['a'], ['a', 'b']],
    [
      { a: 1, b: 'x' },
      { a: 2, b: 'y' },
    ],
    [null, { a: 1 }],
  ];
  const machineLike = (key: string) => /[_A-Z.]/.test(key);

  it('every registry field has words of its own', () => {
    const missing = CONFIG_FIELDS.map((f) => f.name).filter(
      (name) => !DESCRIBED_FIELDS.includes(name),
    );
    expect(missing).toEqual([]);
  });

  const keys = new Set<string>();
  for (const entry of LEVER_CATALOGUE) {
    keys.add(entry.key);
    const fields = entry.status.kind === 'planned' ? [] : entry.status.fields;
    fields.forEach((field) => keys.add(field));
  }
  for (const key of keys) {
    it(`says a change to ${key} without its raw key or JSON`, () => {
      for (const [before, after] of samples) {
        const text = composeSummary({
          area: SETTING,
          field: key,
          before,
          after,
          state: ChangeState.LIVE,
        });
        expect(text.length).toBeGreaterThan(10);
        if (machineLike(key)) expect(text).not.toContain(key);
        expect(text).not.toMatch(/[{}[\]]|\[object|undefined|NaN/);
        expect(text).not.toMatch(new RegExp(`^${key} updated`, 'i'));
      }
    });
  }
});
