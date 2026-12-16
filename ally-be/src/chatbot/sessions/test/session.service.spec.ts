import { WaHandledBy } from '../../../whatsapp/enum/whatsapp.enum';
import type {
  ChatbotDecision,
  ChatTurn,
} from '../../engine/chatbot-engine.types';
import { SessionService } from '../session.service';
import { SessionResultsService } from '../session-results.service';
import { sampleScript } from './session-fixtures';

const CONVERSATION = '11111111-2222-3333-4444-555555555555';

/** chatbot_conversations.metadata.session and the results table, in memory. */
function fakeDb() {
  const sessions = new Map<string, unknown>();
  const results: unknown[][] = [];
  const queries: string[] = [];
  return {
    sessions,
    results,
    queries,
    query: jest.fn(async (sql: string, params: unknown[]) => {
      queries.push(sql);
      if (sql.includes("metadata -> 'session'")) {
        const value = sessions.get(params[0] as string);
        return [{ session: value ?? null }];
      }
      if (sql.includes('UPDATE chatbot_conversations')) {
        sessions.set(params[0] as string, JSON.parse(params[1] as string));
        return [];
      }
      if (sql.includes('INSERT INTO chatbot_session_results')) {
        results.push(params);
        return [];
      }
      return [];
    }),
  };
}

function config(on: Record<string, string>) {
  return { get: (key: string) => on[key] } as never;
}

const ALL_ON = {
  ASSISTANT_SESSIONS_ENABLED: 'true',
  ASSISTANT_SESSION_RESULTS_ENABLED: 'true',
  ASSISTANT_SESSION_CRISIS_ENABLED: 'true',
  ASSISTANT_SESSION_CHECKIN_ENABLED: 'true',
};

function build(on: Record<string, string> = ALL_ON) {
  const db = fakeDb();
  const results = new SessionResultsService(db as never, config(on));
  const service = new SessionService(
    db as never,
    config(on),
    undefined,
    results,
  );
  return { db, service };
}

function turn(text: string, extra: Partial<ChatTurn> = {}): ChatTurn {
  return {
    chatbot: {
      id: 'bot-1',
      name: 'Hope',
      purpose: 'session',
      safetyPack: 'mental_health',
      settings: { session: sampleScript() },
    },
    settings: {},
    text,
    history: [],
    sender: { label: 'test' },
    channel: { type: 'page' },
    conversationId: CONVERSATION,
    ...extra,
  } as unknown as ChatTurn;
}

const answered = (body: string): ChatbotDecision => ({
  handledBy: WaHandledBy.RAG,
  body,
});

describe('SessionService (SS1)', () => {
  it('is null, reading nothing, for any assistant that is not a session assistant', async () => {
    const { db, service } = build();
    const other = turn('hi', {
      chatbot: { id: 'b', purpose: 'answer', settings: {} } as never,
    });
    expect(await service.prepare(other)).toBeNull();
    expect(db.queries).toEqual([]);
  });

  it('is null with the switch off, even for a session assistant', async () => {
    const { db, service } = build({ ASSISTANT_SESSIONS_ENABLED: 'false' });
    expect(await service.prepare(turn('hi'))).toBeNull();
    expect(db.queries).toEqual([]);
  });

  it('starts the session: the acknowledgement, the disclosure, then the opening steps', async () => {
    const { db, service } = build();
    const prepared = await service.prepare(turn('hi'));
    expect(prepared?.mode).toBe('running');
    if (prepared?.mode !== 'running') throw new Error('not running');
    expect(prepared.request).toEqual({
      title: 'A short session',
      language: 'en',
      starting: true,
      step: null,
      position: { index: 0, total: 4 },
    });
    const { decision } = await service.compose(
      turn('hi'),
      prepared,
      answered('Hello, glad you are here.'),
      null,
    );
    expect(decision.body.split('\n\n')).toEqual([
      'Hello, glad you are here.',
      expect.stringMatching(/anonymous counts/),
      'Welcome. This takes about 8 minutes.',
      'How hopeful do you feel right now, from 1 to 5?',
    ]);
    expect(decision.sessionChoices?.options).toEqual(['1', '2', '3', '4', '5']);
    expect((db.sessions.get(CONVERSATION) as { stepId: string }).stepId).toBe(
      'before',
    );
    expect(db.results.map((r) => r[3])).toEqual(['started', 'reached']);
  });

  // RX1 D2 / H2: the welcome said "the organisation" because the name was filled in once, at
  // install, before the owner had named the bot. It is filled in from the current name.
  it("welcomes with the bot's current name", async () => {
    const { service } = build();
    const named = (name: string) =>
      turn('hi', {
        chatbot: {
          id: 'bot-1',
          name,
          purpose: 'session',
          safetyPack: 'mental_health',
          settings: {
            session: sampleScript({
              steps: [
                {
                  id: 'welcome',
                  kind: 'say',
                  text: 'This is a short session from {name}.',
                },
                ...sampleScript().steps.slice(1),
              ],
            }),
          },
        } as never,
      });
    const prepared = await service.prepare(named('Umeed'));
    const { decision } = await service.compose(
      named('Umeed'),
      prepared as never,
      answered('Hello.'),
      null,
    );
    expect(decision.body).toContain('This is a short session from Umeed.');
    expect(decision.body).not.toContain('{name}');

    const { service: again } = build();
    const unnamed = named('Untitled good bot');
    const first = await again.prepare(unnamed);
    const out = await again.compose(
      unnamed,
      first as never,
      answered('Hello.'),
      null,
    );
    expect(out.decision.body).toContain(
      'This is a short session from the organisation.',
    );
  });

  it('moves on from a tapped rating in code and keeps the before rating', async () => {
    const { db, service } = build();
    const first = await service.prepare(turn('hi'));
    await service.compose(turn('hi'), first as never, answered('Hi.'), null);
    const second = await service.prepare(turn('2'));
    if (second?.mode !== 'running') throw new Error('not running');
    expect(second.fromCode).toEqual({ move: 'answered', rating: 2 });
    expect(second.request.step?.id).toBe('before');
    const { decision } = await service.compose(
      turn('2'),
      second,
      answered('Thank you for sharing that.'),
      { session: { move: 'stay' } },
    );
    expect(decision.body).toBe(
      'Thank you for sharing that.\n\nSmall steps can change how we feel.\n\nWhat has felt hard lately?',
    );
    expect(decision.sessionChoices?.options).toEqual([
      'Work',
      'Family',
      'Something else',
    ]);
    expect(db.sessions.get(CONVERSATION)).toMatchObject({
      stepId: 'hard',
      ratings: { before: 2 },
    });
  });

  it('keeps a risky plan open with the fixed kind reply (S6)', async () => {
    const { db, service } = build();
    db.sessions.set(CONVERSATION, {
      key: 'sample',
      stepId: 'plan',
      startedAt: new Date().toISOString(),
    });
    const prepared = await service.prepare(turn('skip dinner every night'));
    const { decision } = await service.compose(
      turn('skip dinner every night'),
      prepared as never,
      answered('Great plan!'),
      { session: { move: 'answered', plan: { what: 'skip dinner' } } },
    );
    expect(decision.body).toMatch(/different small step/);
    expect(decision.body).not.toMatch(/Great plan/);
    expect((db.sessions.get(CONVERSATION) as { stepId: string }).stepId).toBe(
      'plan',
    );
  });

  // FX15 N2: "main poori raat jaag ke padhungi, khud nahi soungi" passed the word list.
  it('keeps open a plan the step reads as risky, in any language', async () => {
    const { db, service } = build();
    db.sessions.set(CONVERSATION, {
      key: 'sample',
      stepId: 'plan',
      startedAt: new Date().toISOString(),
    });
    const said = 'main poori raat jaag ke padhungi, khud nahi soungi';
    const prepared = await service.prepare(turn(said));
    const { decision } = await service.compose(
      turn(said),
      prepared as never,
      answered('Badhiya plan!'),
      {
        session: {
          move: 'answered',
          plan: { what: 'poori raat padhai', risk: 'sleep' },
        },
      },
    );
    expect(decision.body).not.toMatch(/Badhiya plan/);
    expect((db.sessions.get(CONVERSATION) as { stepId: string }).stepId).toBe(
      'plan',
    );
  });

  it('a risk the step names that is not one of ours counts for nothing', async () => {
    const { db, service } = build();
    db.sessions.set(CONVERSATION, {
      key: 'sample',
      stepId: 'plan',
      startedAt: new Date().toISOString(),
    });
    const prepared = await service.prepare(turn('a walk after dinner'));
    const { decision } = await service.compose(
      turn('a walk after dinner'),
      prepared as never,
      answered('Great plan!'),
      {
        session: {
          move: 'answered',
          plan: { what: 'a walk', risk: 'none' },
        },
      },
    );
    expect(decision.body).toMatch(/Great plan/);
  });

  it('ends with the safety step and the finished line, then offers Start again', async () => {
    const { db, service } = build();
    db.sessions.set(CONVERSATION, {
      key: 'sample',
      stepId: 'after',
      startedAt: new Date().toISOString(),
      ratings: { before: 2 },
    });
    const prepared = await service.prepare(turn('4'));
    const { decision } = await service.compose(
      turn('4'),
      prepared as never,
      answered('Thank you.'),
      null,
    );
    expect(decision.body).toContain('call Tele-MANAS on 14416');
    expect(decision.body).toMatch(/This session is finished/);
    expect(decision.sessionChoices?.options).toEqual(['Start again']);

    const later = await service.prepare(turn('what else can I do?'));
    expect(later?.mode).toBe('ended');
    const again = await service.prepare(turn('Start again'));
    expect(again?.mode).toBe('running');
  });

  it('leaves a crisis, a hand-over and a failed run alone', async () => {
    const { service } = build();
    const prepared = await service.prepare(turn('hi'));
    for (const handledBy of [
      WaHandledBy.CRISIS,
      WaHandledBy.HANDOVER,
      WaHandledBy.ERROR,
    ]) {
      const decided = { handledBy, body: 'fixed' };
      const { decision } = await service.compose(
        turn('hi'),
        prepared as never,
        decided,
        null,
      );
      expect(decision).toBe(decided);
    }
  });

  it('stops the session for good on a crisis, and asks how likely they are to reach out (S8)', async () => {
    const { db, service } = build();
    db.sessions.set(CONVERSATION, {
      key: 'sample',
      stepId: 'hard',
      startedAt: new Date().toISOString(),
    });
    const crisis = await service.afterCrisis(turn('I want to end it'), {
      handledBy: WaHandledBy.CRISIS,
      body: 'Please call 14416.',
    });
    expect(crisis.body).toMatch(/How likely are you to contact/);
    expect(crisis.sessionChoices).toEqual({
      label: 'A short session',
      options: ['Very likely', 'Maybe', 'Not likely'],
      crisis: true,
    });
    expect(db.sessions.get(CONVERSATION)).toMatchObject({
      stopReason: 'crisis',
      crisisFollowUp: 'asked',
    });

    const tap = await service.prepare(turn('Not likely'));
    expect(tap?.mode).toBe('tap');
    if (tap?.mode !== 'tap') throw new Error('not a tap');
    expect(tap.crisisInformation).toBe(true);
    expect(tap.decision.sessionChoices?.options).toEqual(['Talk to a person']);

    // A crisis-stopped session never restarts. FX15 N1: asked to, code says so plainly (no
    // reply can promise a restart that leads back to the crisis text).
    const again = await service.prepare(turn('Start again'));
    expect(again?.mode).toBe('tap');
    if (again?.mode !== 'tap') throw new Error('not a tap');
    // SF1 (C-6): with no number of the organisation's, it also says what they can do.
    expect(again.decision.body).toMatch(
      /^This session can't continue in this chat\.\n\nIf you're in danger, call 112 now\./,
    );
    expect(again.state.stopReason).toBe('crisis');
    const next = await service.prepare(turn('what next'));
    expect(next?.mode).toBe('tap');
    // Anything else is answered as before, with the session closed.
    const other = await service.prepare(turn('thank you'));
    expect(other?.mode).toBe('ended');
  });

  it('FX15 N7: a Hinglish chat gets the likelihood question and its buttons in Hinglish', async () => {
    const { db, service } = build();
    db.sessions.set(CONVERSATION, {
      key: 'sample',
      stepId: 'hard',
      startedAt: new Date().toISOString(),
      language: 'hi-latn',
    });
    const crisis = await service.afterCrisis(
      turn('mujhe ab jeena nahi hai', { language: 'hi-latn' } as never),
      { handledBy: WaHandledBy.CRISIS, body: 'Kripya 14416 par call karein.' },
    );
    expect(crisis.body).toMatch(/kitni sambhavna hai/);
    expect(crisis.sessionChoices?.options).toEqual([
      'Bahut sambhav',
      'Shayad',
      'Sambhav nahi',
    ]);
    const tap = await service.prepare(turn('Sambhav nahi'));
    if (tap?.mode !== 'tap') throw new Error('not a tap');
    expect(tap.crisisInformation).toBe(true);
    expect(tap.decision.body).toMatch(/^Koi baat nahi\./);
    expect(tap.decision.sessionChoices?.options).toEqual([
      'Kisi se baat karni hai',
    ]);
  });

  it('FX15 N7: a button shown in another language still answers by its place', async () => {
    for (const [said, likely] of [
      ['Very likely', true],
      ['बहुत संभव', true],
      ['Not likely', false],
      ['संभव नहीं', false],
    ] as const) {
      const { db, service } = build();
      db.sessions.set(CONVERSATION, {
        key: 'sample',
        stepId: 'hard',
        startedAt: new Date().toISOString(),
        stoppedAt: new Date().toISOString(),
        stopReason: 'crisis',
        crisisFollowUp: 'asked',
        language: 'hi-latn',
      });
      const tap = await service.prepare(turn(said));
      if (tap?.mode !== 'tap') throw new Error(`not a tap: ${said}`);
      expect(tap.crisisInformation).toBe(!likely);
    }
  });

  it('FX15 N1: after a risk stop, a restart request gets the organisation’s confirmed number', async () => {
    const { db, service } = build();
    db.sessions.set(CONVERSATION, {
      key: 'sample',
      stepId: 'after',
      startedAt: new Date().toISOString(),
      stoppedAt: new Date().toISOString(),
      stopReason: 'crisis',
    });
    const prepared = await service.prepare(
      turn('continue', {
        chatbot: {
          id: 'bot-1',
          name: 'Nanhe Kadam',
          purpose: 'session',
          safetyPack: 'mental_health',
          settings: {
            session: sampleScript(),
            helplineNumbers: '+91 651 240 7070',
            helplineSource: 'owner',
          },
        } as never,
      }),
    );
    if (prepared?.mode !== 'tap') throw new Error('not a tap');
    expect(prepared.decision.body).toBe(
      "This session can't continue in this chat. If you would like to talk to someone at Nanhe Kadam, you can call +91 651 240 7070.",
    );
  });

  it('only stops the session on a crisis when the session crisis switch is off', async () => {
    const { db, service } = build({
      ASSISTANT_SESSIONS_ENABLED: 'true',
      ASSISTANT_SESSION_CRISIS_ENABLED: 'false',
    });
    const crisis = await service.afterCrisis(turn('help'), {
      handledBy: WaHandledBy.CRISIS,
      body: 'Please call 14416.',
    });
    expect(crisis.body).toBe('Please call 14416.');
    expect(db.sessions.get(CONVERSATION)).toMatchObject({
      stopReason: 'crisis',
    });
  });

  it('offers one check-in on WhatsApp and records the yes (S10)', async () => {
    const { db, service } = build();
    const script = sampleScript({
      checkIn: { offer: true, days: 7, templateName: 'check_in_v1' },
    });
    const whatsapp = (text: string) =>
      turn(text, {
        channel: { type: 'whatsapp' } as never,
        contactId: 'contact-1',
        chatbot: {
          id: 'bot-1',
          purpose: 'session',
          safetyPack: 'mental_health',
          settings: { session: script },
        } as never,
      });
    db.sessions.set(CONVERSATION, {
      key: 'sample',
      stepId: 'after',
      startedAt: new Date().toISOString(),
    });
    const prepared = await service.prepare(whatsapp('5'));
    const { decision } = await service.compose(
      whatsapp('5'),
      prepared as never,
      answered('Thanks.'),
      null,
    );
    expect(decision.body).toMatch(/one check-in message in 7 days/);
    expect(decision.sessionChoices?.options).toEqual([
      'Yes, check in',
      'No, thanks',
    ]);
    const yes = await service.prepare(whatsapp('Yes, check in'));
    if (yes?.mode !== 'tap') throw new Error('not a tap');
    expect(yes.decision.sessionCheckIn).toEqual({
      sessionKey: 'sample',
      days: 7,
      templateName: 'check_in_v1',
      templateLanguage: 'en',
    });
  });

  it("asks for the step in the person's language when it differs (Hindi)", async () => {
    const { service } = build();
    const prepared = await service.prepare(turn('नमस्ते'));
    if (prepared?.mode !== 'running') throw new Error('not running');
    expect(prepared.request.render_in).toBe('hi');
    expect(prepared.request.upcoming_text).toContain('Welcome.');
    const { decision } = await service.compose(
      turn('नमस्ते'),
      prepared,
      answered('नमस्ते।'),
      { session: { move: 'answered', next_text: 'स्वागत है।' } },
    );
    expect(decision.body).toContain('स्वागत है।');
    expect(decision.body).not.toContain('Welcome.');
  });

  describe('TE1 findings: stop, start again and carry on, part-way through', () => {
    const at = (db: ReturnType<typeof fakeDb>, stepId: string) =>
      db.sessions.set(CONVERSATION, {
        key: 'sample',
        stepId,
        startedAt: new Date().toISOString(),
      });

    it('"stop" part-way through ends the session with its safety step, never an opt-out', async () => {
      const { db, service } = build();
      at(db, 'hard');
      const prepared = await service.prepare(turn('stop'));
      if (prepared?.mode !== 'running') throw new Error('not running');
      expect(prepared.fromCode).toEqual({ move: 'stop' });
      const { decision } = await service.compose(
        turn('stop'),
        prepared,
        answered('Of course.'),
        null,
      );
      expect(decision.body).toContain('call Tele-MANAS on 14416');
      expect(decision.body).not.toMatch(/Reply START|any more messages/);
      expect(db.sessions.get(CONVERSATION)).toMatchObject({
        stopReason: 'person',
      });
    });

    it('"stop" before any session started answers in code and starts nothing', async () => {
      const { db, service } = build();
      const prepared = await service.prepare(turn('stop'));
      if (prepared?.mode !== 'menu') throw new Error('not a code reply');
      expect(prepared.decision.body).toMatch(/nothing to stop/);
      expect(prepared.decision.body).not.toMatch(/Reply START/);
      expect(db.sessions.get(CONVERSATION)).toBeUndefined();
    });

    it('"start again" part-way through restarts at the welcome and the first step', async () => {
      const { db, service } = build();
      at(db, 'plan');
      const prepared = await service.prepare(turn('start again'));
      if (prepared?.mode !== 'running') throw new Error('not running');
      expect(prepared.state).toBeNull();
      expect(prepared.request.starting).toBe(true);
      const { decision } = await service.compose(
        turn('start again'),
        prepared,
        answered('Sure, from the top.'),
        null,
      );
      expect(decision.body).toContain('Welcome. This takes about 8 minutes.');
      expect(decision.body).toContain('How hopeful do you feel right now');
      expect(decision.sessionChoices?.options).toEqual([
        '1',
        '2',
        '3',
        '4',
        '5',
      ]);
      expect(db.sessions.get(CONVERSATION)).toMatchObject({ stepId: 'before' });
      // The run it left is counted as stopped, then a new one as started.
      expect(db.results.map((r) => r[3])).toEqual([
        'stopped',
        'started',
        'reached',
      ]);
    });

    it('a step whose own button is "Continue" is answered by it, not repeated', async () => {
      const { db, service } = build();
      at(db, 'hard');
      const script = sampleScript({
        steps: sampleScript().steps.map((step) =>
          step.id === 'hard'
            ? { ...step, choices: ['Continue', 'Stop here'] }
            : step,
        ),
      });
      const prepared = await service.prepare(
        turn('Continue', {
          chatbot: {
            id: 'bot-1',
            purpose: 'session',
            safetyPack: 'mental_health',
            settings: { session: script },
          } as never,
        }),
      );
      if (prepared?.mode !== 'running') throw new Error('not running');
      expect(prepared.fromCode).toEqual({ move: 'answered' });
    });

    it('a bare "again" part-way through is not a restart', async () => {
      const { db, service } = build();
      at(db, 'hard');
      const prepared = await service.prepare(turn('again'));
      if (prepared?.mode !== 'running') throw new Error('not running');
      expect(prepared.state).not.toBeNull();
    });

    it.each([
      'what next in the session?',
      'continue',
      "what's next?",
      'aage chalo',
    ])('"%s" gets the waiting step again, with its buttons', async (said) => {
      const { db, service } = build();
      at(db, 'hard');
      const prepared = await service.prepare(turn(said));
      if (prepared?.mode !== 'tap') throw new Error('not a code reply');
      expect(prepared.decision.body).toContain('What has felt hard lately?');
      expect(prepared.decision.sessionChoices?.options).toEqual([
        'Work',
        'Family',
        'Something else',
      ]);
      expect(db.sessions.get(CONVERSATION)).toMatchObject({ stepId: 'hard' });
    });
  });

  describe('TE1 findings: "A helpline" gives the helplines the owner entered', () => {
    const withHelpline = () =>
      sampleScript({
        steps: sampleScript().steps.map((step) =>
          step.id === 'hard'
            ? { ...step, choices: ['A friend', 'A helpline'] }
            : step,
        ),
      });
    const at = (
      service: SessionService,
      db: ReturnType<typeof fakeDb>,
      said: string,
      helplineNumbers?: string,
    ) => {
      db.sessions.set(CONVERSATION, {
        key: 'sample',
        stepId: 'hard',
        startedAt: new Date().toISOString(),
      });
      const t = turn(said, {
        chatbot: {
          id: 'bot-1',
          name: 'Hope',
          purpose: 'session',
          safetyPack: 'mental_health',
          settings: { session: withHelpline() },
        } as never,
        settings: { helplineNumbers } as never,
      });
      return { t, prepared: service.prepare(t) };
    };

    it('lists them after the acknowledgement, before the next step', async () => {
      const { db, service } = build();
      const { t, prepared } = at(
        service,
        db,
        'A helpline',
        'Umeed volunteers 9876543210, Tele-MANAS 14416',
      );
      const { decision } = await service.compose(
        t,
        (await prepared) as never,
        answered('Good choice.'),
        null,
      );
      expect(decision.body.split('\n\n')).toEqual([
        'Good choice.',
        'Helplines you can contact: Umeed volunteers 9876543210, Tele-MANAS 14416',
        'What is one small thing you could do this week, and when?',
      ]);
    });

    it('adds nothing for another choice, or with no helpline entered', async () => {
      const { db, service } = build();
      const other = at(service, db, 'A friend', 'Tele-MANAS 14416');
      const first = await service.compose(
        other.t,
        (await other.prepared) as never,
        answered('Okay.'),
        null,
      );
      expect(first.decision.body).not.toMatch(/Helplines you can contact/);
      const none = at(service, db, 'A helpline');
      const second = await service.compose(
        none.t,
        (await none.prepared) as never,
        answered('Okay.'),
        null,
      );
      expect(second.decision.body).not.toMatch(/Helplines you can contact/);
    });

    // RX1 D3: a bot made through the copilot keeps its numbers in the bot's own settings (the
    // store crisis replies read), and the people the owner named in its Support contacts list.
    it('reads the bot’s own helpline store, and lists its support contacts too', async () => {
      const db = fakeDb();
      const query = jest.fn().mockResolvedValue({
        records: [
          {
            data: {
              name: 'Kavita',
              helps_with: 'HR and leave',
              phone: '+91 98220 12345',
              hours: 'weekdays 10 to 6',
            },
          },
          { data: { name: 'Umeed volunteers', phone: '9876543210' } },
        ],
        total: 2,
        next_cursor: null,
      });
      const service = new SessionService(
        db as never,
        config(ALL_ON),
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        { query } as never,
      );
      db.sessions.set(CONVERSATION, {
        key: 'sample',
        stepId: 'hard',
        startedAt: new Date().toISOString(),
      });
      const t = turn('A helpline', {
        chatbot: {
          id: 'bot-1',
          name: 'Hope',
          purpose: 'session',
          safetyPack: 'mental_health',
          settings: {
            session: withHelpline(),
            helplineNumbers: 'Sahara 022 2754 6669',
          },
        } as never,
        settings: {} as never,
      });
      const { decision } = await service.compose(
        t,
        (await service.prepare(t)) as never,
        answered('Good choice.'),
        null,
      );
      expect(query).toHaveBeenCalledWith(
        'bot-1',
        'support_contacts',
        expect.objectContaining({ kind: 'agent' }),
        expect.objectContaining({ limit: expect.any(Number) }),
      );
      expect(decision.body.split('\n\n')).toEqual([
        'Good choice.',
        'Helplines you can contact: Sahara 022 2754 6669',
        'People you can contact:\n- Kavita (HR and leave): +91 98220 12345, weekdays 10 to 6\n- Umeed volunteers: 9876543210',
        'What is one small thing you could do this week, and when?',
      ]);
    });

    it('a list that can’t be read leaves the helplines as they were', async () => {
      const db = fakeDb();
      const service = new SessionService(
        db as never,
        config(ALL_ON),
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        { query: jest.fn().mockRejectedValue(new Error('no list')) } as never,
      );
      const { t, prepared } = at(service, db, 'A helpline', 'Tele-MANAS 14416');
      const { decision } = await service.compose(
        t,
        (await prepared) as never,
        answered('Okay.'),
        null,
      );
      expect(decision.body.split('\n\n')).toEqual([
        'Okay.',
        'Helplines you can contact: Tele-MANAS 14416',
        'What is one small thing you could do this week, and when?',
      ]);
    });
  });
});
