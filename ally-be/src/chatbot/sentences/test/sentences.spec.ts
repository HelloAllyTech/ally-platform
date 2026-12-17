import { WaHandledBy } from '../../../whatsapp/enum/whatsapp.enum';
import { PERSON_LINES } from '../../blueprint/person-lines';
import { COUNTER_ENFORCED } from '../counter-bar';
import { hoursProblem, isOutsideHours } from '../hours';
import { counterNote, lintSentence } from '../lints';
import { countQuestions, keepQuestions } from '../question-counter';
import { NO_CRISIS_WHEN, THENS, WHENS } from '../registry';
import type { Sentence, SentenceDef } from '../sentence.types';
import { directivesBlock, steer, type TurnFacts } from '../steer';
import { SteeringService } from '../steering.service';
import { planText, ruleText } from '../words';

const rule = (
  key: string,
  def: SentenceDef,
  extra: Partial<Sentence> = {},
): Sentence => ({
  key,
  scope: { bot: true },
  def,
  hard: false,
  on: true,
  position: 0,
  mode: 'live',
  ...extra,
});

const oneQuestion: SentenceDef = {
  when: { id: 'when.every_reply' },
  then: [{ id: 'then.limit_questions', settings: { n: 1 } }],
};

const facts = (over: Partial<TurnFacts> = {}): TurnFacts => ({
  outsideHours: false,
  upset: false,
  questionsLastReply: 0,
  ctx: { now: new Date('2026-12-10T10:00:00Z') },
  ...over,
});

const perPerson = { privacy: 'per_person' as const, others: [] };

describe('TE1 sentences: the registry', () => {
  it('no when can name the at-risk decision (ENGINE-SPEC §11)', () => {
    expect(NO_CRISIS_WHEN).toBe(true);
    for (const w of WHENS) expect(w.id).not.toMatch(/crisis|risk|suicid|harm/);
  });

  it('only the three kinds that replace a reply are marked so', () => {
    expect(THENS.filter((t) => t.replaces).map((t) => t.id)).toEqual([
      'then.end_politely',
      'then.hand_over',
      'then.pause_kindly',
    ]);
  });
});

describe('TE1 sentences: save checks (§11 safety boundary, A.1, A.6)', () => {
  it('1. refuses a when that names a crisis', () => {
    const lints = lintSentence(
      {
        when: { id: 'when.someone_at_risk' },
        then: [{ id: 'then.hand_over' }],
      },
      perPerson,
    );
    expect(lints.map((l) => l.code)).toEqual(['crisis_protected']);
  });

  it('2. refuses a crisis hidden in a setting or a condition', () => {
    expect(
      lintSentence(
        {
          when: { id: 'when.every_reply' },
          only_if: { column: 'risk_level', op: 'is_set' } as never,
          then: [{ id: 'then.offer_else' }],
        },
        perPerson,
      )[0].code,
    ).toBe('crisis_protected');
  });

  it('3. refuses an unknown when or then (nothing outside the registry, so no STOP or consent override)', () => {
    expect(
      lintSentence(
        {
          when: { id: 'when.stop_received' },
          then: [{ id: 'then.offer_else' }],
        },
        perPerson,
      )[0].code,
    ).toBe('unknown');
    expect(
      lintSentence(
        {
          when: { id: 'when.every_reply' },
          then: [{ id: 'then.skip_consent' }],
        },
        perPerson,
      ).map((l) => l.code),
    ).toContain('unknown');
  });

  it('4. after "upset", only protective thens (A.1)', () => {
    const bad = lintSentence(
      {
        when: { id: 'when.person_upset' },
        then: [{ id: 'then.offer_else' }],
      },
      perPerson,
    );
    expect(bad.map((l) => l.code)).toContain('upset_protective_only');
    const good = lintSentence(
      {
        when: { id: 'when.person_upset' },
        then: [{ id: 'then.show_support' }, { id: 'then.pause_kindly' }],
      },
      perPerson,
    );
    expect(good).toEqual([]);
  });

  it('5. anonymous stays anonymous: no telling who, no saving answers (A.6)', () => {
    const anon = { privacy: 'anonymous' as const, others: [] };
    const tells = lintSentence(
      {
        when: { id: 'when.person_upset' },
        then: [{ id: 'then.tell_staff', settings: { staff: 'u1' } }],
      },
      anon,
    );
    expect(tells.map((l) => l.code)).toContain('anonymous_reveals');
    expect(
      lintSentence(
        {
          when: { id: 'when.questions_asked', settings: { n: 3 } },
          then: [{ id: 'then.hand_over' }],
        },
        anon,
      ).map((l) => l.code),
    ).toContain('anonymous_reveals');
    // Telling staff without who it was is allowed.
    expect(
      lintSentence(
        {
          when: { id: 'when.message_arrives' },
          then: [
            {
              id: 'then.tell_staff',
              settings: { staff: 'u1', with_identity: false },
            },
          ],
        },
        anon,
      ),
    ).toEqual([]);
  });

  it('6. a rule ends the reply only one way', () => {
    expect(
      lintSentence(
        {
          when: { id: 'when.message_arrives' },
          then: [{ id: 'then.pause_kindly' }, { id: 'then.hand_over' }],
        },
        perPerson,
      ).map((l) => l.code),
    ).toContain('collision');
  });

  it('asks for missing blanks and refuses a clock when in phase 1', () => {
    expect(
      lintSentence(
        {
          when: { id: 'when.every_reply' },
          then: [{ id: 'then.limit_questions' }],
        },
        perPerson,
      )[0],
    ).toMatchObject({ code: 'missing', message: 'Fill in [n] first.' });
  });

  it('finds a limit that makes another rule unreachable, with a one-tap fix', () => {
    const lints = lintSentence(
      {
        when: { id: 'when.questions_asked', settings: { n: 3 } },
        then: [{ id: 'then.offer_callback' }],
      },
      { ...perPerson, others: [rule('one_q', oneQuestion)] },
    );
    expect(lints[0]).toMatchObject({ code: 'conflict_limit', level: 'ask' });
    expect(lints[0].fix?.label).toBe('Change to 1');
  });

  it('asks which wins when two rules do opposite things at once', () => {
    const lints = lintSentence(
      {
        when: { id: 'when.outside_hours' },
        then: [{ id: 'then.end_politely' }],
      },
      {
        ...perPerson,
        others: [
          rule('hours', {
            when: { id: 'when.outside_hours' },
            then: [{ id: 'then.say_hours_offer_callback' }],
          }),
        ],
      },
    );
    expect(lints.map((l) => l.code)).toEqual(['collision']);
  });
});

describe('TE1 sentences: owner words', () => {
  it('says a rule from its blanks', () => {
    expect(ruleText(oneQuestion)).toBe(
      'Every reply: ask at most 1 question(s).',
    );
    expect(planText(oneQuestion)).toBe('It asks one question at a time.');
    expect(
      ruleText({
        when: { id: 'when.outside_hours' },
        then: [{ id: 'then.say_hours_offer_callback' }],
      }),
    ).toBe(
      'When a message comes outside your hours, then say when you open, and offer a call back.',
    );
    expect(
      ruleText(
        {
          when: { id: 'when.row_added', settings: { list: 'bookings' } },
          then: [{ id: 'then.tell_staff', settings: { staff: 'u1' } }],
        },
        { list: () => 'Bookings', staff: () => 'Asha' },
      ),
    ).toBe('When a new entry is added to Bookings, then tell Asha.');
    expect(
      planText({
        when: { id: 'when.every_reply' },
        check: { id: 'check.never_diagnose' },
      }),
    ).toBe('It never diagnoses or names a condition.');
  });

  it('notes where the question limit is only asked for', () => {
    expect(counterNote([], [])).toBe('Enforced in every language it speaks.');
    expect(counterNote([], ['English', 'Hindi'])).toBe(
      "Asked for, not yet checked: Ally can't yet count questions reliably in English and Hindi.",
    );
  });
});

describe('TE1 sentences: opening hours', () => {
  const hours = {
    zone: 'Asia/Kolkata',
    days: { thu: [['09:00', '18:00']] as [string, string][] },
  };
  it('reads them in the bot’s zone', () => {
    // 10:00 UTC on Thu 10 Dec 2026 is 15:30 in Kolkata.
    expect(isOutsideHours(hours, new Date('2026-12-10T10:00:00Z'))).toBe(false);
    expect(isOutsideHours(hours, new Date('2026-12-10T13:00:00Z'))).toBe(true);
    expect(isOutsideHours(hours, new Date('2026-12-11T05:00:00Z'))).toBe(true);
  });
  it('a bot without hours is never outside them; bad hours are refused', () => {
    expect(isOutsideHours(undefined, new Date())).toBe(false);
    expect(hoursProblem({ zone: 'Mars/Base', days: {} })).toMatch(/time zone/);
    expect(
      hoursProblem({
        zone: 'Asia/Kolkata',
        days: { thu: [['18:00', '09:00']] },
      }),
    ).toMatch(/later/);
  });
});

describe('TE1 sentences: the question counter', () => {
  it('counts marks, unmarked asks and skips quotes and links', () => {
    expect(countQuestions('What is your name? And your age?')).toBe(2);
    expect(countQuestions('Please tell me your phone number.')).toBe(1);
    expect(countQuestions('आप कब आना चाहेंगे?')).toBe(1);
    expect(countQuestions('Kya aap kal aa sakte hain')).toBe(1);
    expect(countQuestions('See https://x.org/?q=1 for details.')).toBe(0);
    expect(countQuestions('He asked "can I come?" and we said yes.')).toBe(0);
  });
  it('keeps the first questions only', () => {
    expect(keepQuestions('Thanks. What is your name? And your age?', 1)).toBe(
      'Thanks. What is your name?',
    );
  });
});

describe('TE1 sentences: steer()', () => {
  it('fires by when, in priority order, and takes the tightest limit', () => {
    const s = steer(
      [
        rule(
          'b',
          {
            ...oneQuestion,
            then: [{ id: 'then.limit_questions', settings: { n: 2 } }],
          },
          { position: 1 },
        ),
        rule('a', oneQuestion, { position: 0 }),
        rule('hours', {
          when: { id: 'when.outside_hours' },
          then: [{ id: 'then.say_hours_offer_callback' }],
        }),
      ],
      facts(),
    );
    expect(s.fired).toEqual(['a', 'b']);
    expect(s.maxQuestions).toBe(1);
    expect(directivesBlock(s)).toContain(
      'Ask at most one question in this reply, and only at the end.',
    );
    // FX15 B-C8: name and phone in one sentence was two questions the counter never saw.
    expect(directivesBlock(s)).toContain(
      'Each detail you ask for counts as a question: ask for one (their name), wait for it, then the next.',
    );
  });

  it('at most one rule replaces the reply: the first', () => {
    const s = steer(
      [
        rule(
          'p',
          {
            when: { id: 'when.message_arrives' },
            then: [{ id: 'then.pause_kindly' }],
          },
          { position: 0 },
        ),
        rule(
          'h',
          {
            when: { id: 'when.message_arrives' },
            then: [{ id: 'then.hand_over' }],
          },
          { position: 1 },
        ),
      ],
      facts(),
    );
    expect(s.replace).toEqual({ then: 'then.pause_kindly', sentence: 'p' });
  });

  it('end politely steers the run with an instruction', () => {
    const s = steer(
      [
        rule('e', {
          when: { id: 'when.message_arrives' },
          then: [{ id: 'then.end_politely' }],
        }),
      ],
      facts(),
    );
    expect(s.replace?.then).toBe('then.end_politely');
    expect(s.directives[0]).toMatch(/End the conversation politely/);
  });

  it('stop offers wins over offers in the same turn', () => {
    const s = steer(
      [
        rule('up', {
          when: { id: 'when.person_upset' },
          then: [{ id: 'then.stop_offers' }],
        }),
        rule('cb', {
          when: { id: 'when.message_arrives' },
          then: [{ id: 'then.offer_callback' }],
        }),
      ],
      facts({ upset: true }),
    );
    expect(s.offerCallback).toBe(false);
    expect(s.directives).toEqual(['Make no offers in this reply.']);
  });

  it('upset: a saved non-protective then never runs (A.1, belt and braces)', () => {
    const s = steer(
      [
        rule('x', {
          when: { id: 'when.message_arrives' },
          then: [{ id: 'then.offer_else' }],
        }),
      ],
      facts({ upset: true }),
    );
    expect(s.directives).toEqual([]);
  });

  it('RX1 J4: upset, a call back is never volunteered, from any rule (decision 5)', () => {
    const s = steer(
      [
        rule('up', {
          when: { id: 'when.person_upset' },
          then: [{ id: 'then.show_support' }, { id: 'then.offer_callback' }],
        }),
        rule('every', {
          when: { id: 'when.every_reply' },
          then: [{ id: 'then.offer_callback' }],
        }),
        rule('hours', {
          when: { id: 'when.every_reply' },
          then: [{ id: 'then.say_hours_offer_callback' }],
        }),
      ],
      facts({ upset: true }),
    );
    expect(s.offerCallback).toBe(false);
    expect(s.supportFirst).toBe(true);
    expect(s.directives.join(' ')).not.toMatch(/call back/i);
  });

  it("RX1 J4: a calm turn still gets the owner's call-back rule", () => {
    const s = steer(
      [
        rule('every', {
          when: { id: 'when.every_reply' },
          then: [{ id: 'then.offer_callback' }],
        }),
      ],
      facts(),
    );
    expect(s.offerCallback).toBe(true);
  });

  it('RX1 J4: an upset rule can no longer be saved with "offer a call back"', () => {
    const lints = lintSentence(
      {
        when: { id: 'when.person_upset' },
        then: [{ id: 'then.offer_callback' }],
      },
      perPerson,
    );
    expect(lints.map((l) => l.code)).toContain('upset_protective_only');
    expect(
      lints.find((l) => l.code === 'upset_protective_only')?.message,
    ).not.toMatch(/call back/);
  });

  it('a rule switched off, logging only, or for a write does not fire in a turn', () => {
    const s = steer(
      [
        rule('off', oneQuestion, { on: false }),
        rule('log', oneQuestion, { mode: 'log_only' }),
        rule('row', {
          when: { id: 'when.row_added', settings: { list: 'bookings' } },
          then: [{ id: 'then.offer_else' }],
        }),
      ],
      facts(),
    );
    expect(s.fired).toEqual([]);
    expect(directivesBlock(s)).toBeNull();
  });

  it('questions asked reaches n counts the last reply', () => {
    const r = rule('q', {
      when: { id: 'when.questions_asked', settings: { n: 2 } },
      then: [{ id: 'then.explain_again' }],
    });
    expect(steer([r], facts({ questionsLastReply: 1 })).fired).toEqual([]);
    expect(steer([r], facts({ questionsLastReply: 2 })).fired).toEqual(['q']);
  });
});

describe('TE1 sentences: SteeringService', () => {
  const config = (on: boolean) => ({ get: () => (on ? 'true' : undefined) });
  const ds = { query: jest.fn().mockResolvedValue([]) };
  const make = (rules: Sentence[], on = true) =>
    new SteeringService(
      ds as never,
      { list: jest.fn().mockResolvedValue(rules) } as never,
      config(on) as never,
    );
  const turn = {
    chatbot: { id: 'bot1', settings: {} },
    settings: {},
    text: 'hello there',
    history: [],
    conversationId: 'c1',
  } as never;
  const answer = { body: 'Sure. What is your name? And your age?' } as never;

  beforeEach(() => ds.query.mockClear());

  it('switched off: before() is null, so the engine runs as today', async () => {
    expect(await make([rule('a', oneQuestion)], false).before(turn)).toBeNull();
  });

  it('no rules: null', async () => {
    expect(await make([]).before(turn)).toBeNull();
  });

  it('never touches a crisis, safeguarding or upset reply', async () => {
    const svc = make([
      rule('p', {
        when: { id: 'when.message_arrives' },
        then: [{ id: 'then.pause_kindly' }],
      }),
    ]);
    const steered = await svc.before(turn);
    for (const d of [
      { body: 'crisis', crisis: true },
      { body: 'crisis', handledBy: WaHandledBy.CRISIS },
      { body: 'safe', safeguarding: true },
      { body: 'upset', upset: true },
      { body: 'tap', tapDone: true },
    ]) {
      expect(await svc.after(turn, d as never, steered)).toBe(d);
    }
  });

  it('pause kindly replaces the body with the fixed line', async () => {
    const svc = make([
      rule('p', {
        when: { id: 'when.message_arrives' },
        then: [{ id: 'then.pause_kindly' }],
      }),
    ]);
    const out = await svc.after(turn, answer, await svc.before(turn));
    expect(out.body).toBe(PERSON_LINES['person.pause.kind'].en);
  });

  it('hand over keeps the answer and adds the hand-over line', async () => {
    const svc = make([
      rule('h', {
        when: { id: 'when.message_arrives' },
        then: [{ id: 'then.hand_over' }],
      }),
    ]);
    const out = await svc.after(turn, answer, await svc.before(turn));
    expect(out.handledBy).toBe(WaHandledBy.HANDOVER);
    expect(out.handover).toBe('assistant');
    expect(out.body.startsWith('Sure. What is your name?')).toBe(true);
  });

  it('cuts extra questions only where the counter meets its bar', async () => {
    const svc = make([rule('a', oneQuestion)]);
    const steered = await svc.before(turn);
    expect((await svc.after(turn, answer, steered)).body).toBe(
      (answer as { body: string }).body,
    );
    const saved = COUNTER_ENFORCED.en;
    COUNTER_ENFORCED.en = true;
    try {
      expect((await svc.after(turn, answer, steered)).body).toBe(
        'Sure. What is your name?',
      );
    } finally {
      COUNTER_ENFORCED.en = saved;
    }
  });

  // RX1 H4: the outside-hours rule read `settings.hours`, which nothing writes; the hand-over's
  // opening hours are what owners set (and what setup's hours answer fills).
  it('outside the hand-over opening hours, the outside-hours rule fires', async () => {
    const svc = make([
      rule('o', {
        when: { id: 'when.outside_hours' },
        then: [{ id: 'then.pause_kindly' }],
      }),
    ]);
    const withHours = {
      ...(turn as object),
      chatbot: {
        id: 'bot1',
        settings: {
          handover: {
            hours: {
              timeZone: 'Asia/Kolkata',
              days: [1, 2, 3, 4, 5],
              from: '10:00',
              to: '18:00',
            },
          },
        },
      },
    } as never;
    // Saturday 12 Dec 2026, noon in Kolkata.
    const saturday = await svc.before(
      withHours,
      new Date('2026-12-12T06:30:00Z'),
    );
    expect(saturday?.steering.fired).toEqual(['o']);
    // Friday 11 Dec 2026, noon in Kolkata.
    const friday = await svc.before(
      withHours,
      new Date('2026-12-11T06:30:00Z'),
    );
    expect(friday?.steering.fired).toEqual([]);
  });

  it('remembers an upset verdict for the next turn', async () => {
    const svc = make([rule('a', oneQuestion)]);
    await svc.after(
      turn,
      { body: 'x', upset: true } as never,
      await svc.before(turn),
    );
    expect(ds.query.mock.calls.some(([sql]) => /upset_at/.test(sql))).toBe(
      true,
    );
  });
});
